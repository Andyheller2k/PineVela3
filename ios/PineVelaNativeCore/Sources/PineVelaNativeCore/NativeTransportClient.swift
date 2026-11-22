import Foundation

/// All state, admission decisions and URLSession delegate callbacks share one
/// serial queue. Only one ordinary request can rotate cookies at a time.
public final class NativeTransportClient: NSObject, URLSessionDataDelegate {
    public typealias Completion = (Result<NativeAPIReply, NativeTransportError>) -> Void
    private final class Work {
        let request: NativeAPIRequest
        let epoch: UInt64
        let completion: Completion
        var task: URLSessionDataTask?
        var response: HTTPURLResponse?
        var data = Data()
        var cancelled = false
        var error: NativeTransportError?
        var settled = false
        var deadline: DispatchWorkItem?
        init(_ request: NativeAPIRequest, epoch: UInt64, completion: @escaping Completion) {
            self.request = request; self.epoch = epoch; self.completion = completion
        }
        func finish(_ result: Result<NativeAPIReply, NativeTransportError>) {
            guard !settled else { return }; settled = true
            deadline?.cancel(); completion(result)
        }
    }
    private let queue = DispatchQueue(label: "app.pinevela.mobile.private-api")
    private let vault: SessionVault
    private var jar: PrivateCookieJar
    private var healthy = true
    private var epoch: UInt64 = 0
    private var closing = false
    private var stopped = false
    private var google: NativeGoogleState?
    private var active: Work?
    private var waiting = [Work]()
    private var bytes = 0
    private var session: URLSession!

    public static func live() throws -> NativeTransportClient {
        try NativeTransportClient(vault: KeychainSessionVault(), configuration: privateConfiguration())
    }
    // No origin/configuration override is exposed through the JS bridge.
    init(vault: SessionVault, configuration: URLSessionConfiguration) throws {
        self.vault = vault
        do { jar = try PrivateCookieJar(vault.read()) } catch { throw NativeTransportError.storage }
        super.init()
        let delegates = OperationQueue()
        delegates.maxConcurrentOperationCount = 1
        delegates.underlyingQueue = queue
        session = URLSession(configuration: configuration, delegate: self, delegateQueue: delegates)
    }
    static func privateConfiguration() -> URLSessionConfiguration {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.httpCookieAcceptPolicy = .never
        configuration.urlCredentialStorage = nil
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = 30
        configuration.timeoutIntervalForResource = 45
        configuration.waitsForConnectivity = false
        configuration.tlsMinimumSupportedProtocolVersion = .TLSv12
        return configuration
    }
    public func submit(_ request: NativeAPIRequest, completion: @escaping Completion) {
        queue.async { self.admit(request, completion: completion) }
    }
    public func beginGoogle(mode: String, termsVersion: String?, completion: @escaping (Result<NativeGoogleChallenge, NativeTransportError>) -> Void) {
        queue.async {
            guard !self.stopped, self.healthy else { completion(.failure(.storage)); return }
            guard !self.closing, self.google == nil else { completion(.failure(.busy)); return }
            guard mode == "login" && termsVersion == nil || mode == "signup" && termsVersion.map({ TransportPolicy.matches($0, "^[0-9]{4}-[0-9]{2}-[0-9]{2}$") }) == true else {
                completion(.failure(.invalid)); return
            }
            do {
                let state = try NativeGoogleState()
                self.invalidate(); self.google = state
                let deadline = DispatchWorkItem { [weak self, weak state] in
                    guard let self = self, let state = state, self.google === state, state.phase != .committed else { return }
                    self.invalidate()
                }
                state.deadline = deadline
                self.queue.asyncAfter(deadline: .now() + 300, execute: deadline)
                var body: [String: Any] = ["mode": mode, "client": "ios", "challenge": NativeGooglePolicy.challenge(state.verifier)]
                if let version = termsVersion { body["termsAcceptance"] = ["accepted": true, "version": version] }
                try self.googleWork(.start, state: state, body: body) { result in
                    do {
                        let reply = try result.get()
                        guard reply.status == 200 else { throw NativeGooglePolicy.failure(reply) }
                        completion(.success(try NativeGooglePolicy.started(reply.body, state: state)))
                    } catch {
                        if self.google === state { state.deadline?.cancel(); self.google = nil }
                        completion(.failure((error as? NativeTransportError) ?? NativeGooglePolicy.invalid))
                    }
                }
            } catch {
                self.google?.deadline?.cancel(); self.google = nil
                completion(.failure((error as? NativeTransportError) ?? .storage))
            }
        }
    }
    public func completeGoogle(_ challenge: NativeGoogleChallenge, idToken: String, completion: @escaping (Result<NativeGoogleResult, NativeTransportError>) -> Void) {
        queue.async {
            guard let state = self.google, state.id == challenge.attemptID, state.phase == .provider else {
                completion(.failure(.cancelled)); return
            }
            do {
                guard state.expires > Date(), let flowID = state.flowID else { throw NativeGooglePolicy.expired }
                guard idToken.utf8.count <= 20 * 1024, TransportPolicy.matches(idToken, "^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$") else { throw NativeGooglePolicy.invalid }
                state.phase = .completing
                try self.googleWork(.complete, state: state, body: ["flowId": flowID, "verifier": state.verifier, "idToken": idToken]) { result in
                    do {
                        let reply = try result.get()
                        guard reply.status == 200 else { throw NativeGooglePolicy.failure(reply) }
                        completion(.success(try NativeGooglePolicy.completed(reply.body)))
                    } catch {
                        if self.google === state { state.deadline?.cancel(); self.google = nil }
                        completion(.failure((error as? NativeTransportError) ?? NativeGooglePolicy.invalid))
                    }
                }
            } catch {
                state.deadline?.cancel(); self.google = nil
                completion(.failure((error as? NativeTransportError) ?? NativeGooglePolicy.invalid))
            }
        }
    }
    public func cancelGoogle(_ challenge: NativeGoogleChallenge, completion: @escaping () -> Void) {
        queue.async {
            if let state = self.google, state.id == challenge.attemptID, state.phase != .committed { self.invalidate() }
            completion()
        }
    }
    public func googleStatus(acknowledge: Bool = false, completion: @escaping (Result<Bool, NativeTransportError>) -> Void) {
        queue.async {
            guard !self.stopped, self.healthy else { completion(.failure(.storage)); return }
            // Bootstrap first unmounts the previous account, then acknowledges
            // the verified private session before issuing any account requests.
            if acknowledge, self.google?.phase == .committed { self.google = nil }
            completion(.success(self.google != nil))
        }
    }
    private func googleWork(_ operation: NativeGoogleOperation, state: NativeGoogleState, body: [String: Any], completion: @escaping Completion) throws {
        guard google === state, !stopped, healthy, !closing, active == nil else { throw NativeTransportError.cancelled }
        let work = Work(try NativeAPIRequest(google: operation, body: body), epoch: epoch, completion: completion)
        bytes += work.request.body.count
        start(work)
    }
    public func cancel(_ id: String) {
        queue.async {
            if let current = self.active, current.request.id == id {
                current.cancelled = true; current.task?.cancel()
            }
            if let index = self.waiting.firstIndex(where: { $0.request.id == id }) {
                let work = self.waiting.remove(at: index)
                self.bytes -= work.request.body.count
                work.finish(.failure(.cancelled))
            }
        }
    }
    public func shutdown() {
        queue.async {
            self.stopped = true; self.invalidate()
            self.session.invalidateAndCancel()
        }
    }
    private func admit(_ request: NativeAPIRequest, completion: @escaping Completion) {
        guard !stopped, healthy else { completion(.failure(.storage)); return }
        guard request.googleOperation == nil else { completion(.failure(.invalid)); return }
        guard !closing else { completion(.failure(.busy)); return }
        guard active?.request.id != request.id, !waiting.contains(where: { $0.request.id == request.id }) else { completion(.failure(.invalid)); return }
        let logout = TransportPolicy.isLogout(request.path, method: request.method)
        let credential = TransportPolicy.isCredential(request.path, method: request.method)
        guard google == nil || credential || logout else { completion(.failure(.busy)); return }
        // A new identity intent invalidates older work at admission, before it
        // waits for network I/O. Logout has priority over uploads and reads.
        if credential || logout { invalidate() }
        guard waiting.count < 16, bytes + request.body.count <= 32 * 1024 * 1024 else { completion(.failure(.busy)); return }
        let work = Work(request, epoch: epoch, completion: completion)
        bytes += request.body.count
        if logout { closing = true; start(work); return }
        if active == nil { start(work) }
        else {
            waiting.append(work)
            let deadline = DispatchWorkItem { [weak self, weak work] in
                guard let self = self, let work = work,
                      let index = self.waiting.firstIndex(where: { $0 === work }) else { return }
                self.waiting.remove(at: index); self.bytes -= work.request.body.count
                work.finish(.failure(.busy))
            }
            work.deadline = deadline
            queue.asyncAfter(deadline: .now() + 10, execute: deadline)
        }
    }
    private func invalidate() {
        epoch &+= 1
        google?.deadline?.cancel(); google = nil
        let old = waiting; waiting.removeAll()
        for work in old { bytes -= work.request.body.count; work.finish(.failure(.cancelled)) }
        if let work = active {
            active = nil; bytes -= work.request.body.count
            work.cancelled = true; work.task?.cancel(); work.finish(.failure(.cancelled))
        }
    }
    private func start(_ work: Work) {
        work.deadline?.cancel()
        active = work
        guard healthy, let url = URL(string: TransportPolicy.origin + work.request.path) else { complete(work, .failure(.storage)); return }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        request.httpMethod = work.request.method
        request.httpShouldHandleCookies = false
        for (key, value) in work.request.headers where key != "x-pinevela-session" { request.setValue(value, forHTTPHeaderField: key) }
        if !["GET", "HEAD"].contains(work.request.method) {
            request.httpBody = work.request.body
            if request.value(forHTTPHeaderField: "Content-Type") == nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        }
        request.setValue(TransportPolicy.origin, forHTTPHeaderField: "Origin")
        request.setValue("cookie", forHTTPHeaderField: "X-PineVela-Session")
        request.setValue("ios", forHTTPHeaderField: "X-PineVela-Native")
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        let cookies = jar.header()
        if !cookies.isEmpty { request.setValue(cookies, forHTTPHeaderField: "Cookie") }
        let task = session.dataTask(with: request)
        work.task = task
        task.resume()
    }
    private func current(_ task: URLSessionTask) -> Work? {
        guard let work = active, work.task === task, work.epoch == epoch, !work.settled else { return nil }
        return work
    }
    private func persist(_ next: PrivateCookieJar) throws {
        do { try vault.write(next.encoded()); jar = next }
        catch { healthy = false; throw NativeTransportError.storage }
    }
    private func complete(_ work: Work, _ result: Result<NativeAPIReply, NativeTransportError>) {
        guard active === work else { return }
        active = nil; bytes -= work.request.body.count
        if TransportPolicy.isLogout(work.request.path, method: work.request.method) { closing = false }
        work.finish(result)
        if !waiting.isEmpty { start(waiting.removeFirst()) }
    }
    public func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                           completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard let work = current(dataTask), let response = response as? HTTPURLResponse,
              response.url == dataTask.originalRequest?.url, (200...599).contains(response.statusCode) else { completionHandler(.cancel); return }
        if (300...399).contains(response.statusCode) {
            work.error = NativeTransportError("REDIRECT_BLOCKED", "The API attempted an unsupported redirect.")
            completionHandler(.cancel); return
        }
        work.response = response
        do {
            // Persist verified refresh headers before examining a possibly
            // truncated/oversized body. A cancellation cannot undo this update.
            if work.request.googleOperation == nil && !TransportPolicy.isLogout(work.request.path, method: work.request.method) {
                var next = jar
                if try next.merge(response) { try persist(next) }
            }
            let limit = responseLimit(work)
            guard response.expectedContentLength <= Int64(limit) else { throw NativeTransportError("RESPONSE_TOO_LARGE", "The API response is too large.") }
            completionHandler(.allow)
        } catch {
            work.error = (error as? NativeTransportError) ?? .network
            completionHandler(.cancel)
        }
    }
    public func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard let work = current(dataTask), !work.cancelled else { return }
        let limit = responseLimit(work)
        guard work.data.count + data.count <= limit else {
            work.error = NativeTransportError("RESPONSE_TOO_LARGE", "The API response is too large.")
            dataTask.cancel(); return
        }
        work.data.append(data)
    }
    public func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let work = current(task) else { return }
        if let failure = work.error { complete(work, .failure(failure)); return }
        if work.cancelled { complete(work, .failure(.cancelled)); return }
        guard error == nil, let response = work.response else { complete(work, .failure(.network)); return }
        do {
            if work.request.googleOperation == .complete, response.statusCode == 200 {
                guard let state = google, state.phase == .completing, state.expires > Date(),
                      response.mimeType == "application/json" else { throw NativeGooglePolicy.invalid }
                _ = try NativeGooglePolicy.completed(work.data)
                // A provider exchange replaces the identity. Never merge it
                // into old cookies, and never persist headers before the full
                // successful body and a fresh complete cookie pair are valid.
                var next = try PrivateCookieJar(nil)
                guard try next.merge(response), next.cookies.count == 2,
                      Set(next.cookies.map(\.name)) == PrivateCookie.names,
                      next.cookies.allSatisfy({ !$0.value.isEmpty && $0.expires > Date() }) else { throw NativeGooglePolicy.invalid }
                try persist(next)
                state.phase = .committed; state.deadline?.cancel()
            }
            if TransportPolicy.isLogout(work.request.path, method: work.request.method), (200...299).contains(response.statusCode) {
                // A complete successful server reply is the revocation receipt.
                // Network failure leaves the existing jar available for retry.
                var next = jar; next.clear(); try persist(next); epoch &+= 1
            }
            var headers = [String: String]()
            for (key, value) in response.allHeaderFields {
                if let key = key as? String, let value = value as? String, TransportPolicy.responseHeaders.contains(key.lowercased()) { headers[key.lowercased()] = value }
            }
            headers["cache-control"] = "private, no-store"
            complete(work, .success(NativeAPIReply(status: response.statusCode, headers: headers, body: work.data)))
        } catch { complete(work, .failure((error as? NativeTransportError) ?? .storage)) }
    }
    private func responseLimit(_ work: Work) -> Int {
        if work.request.googleOperation != nil { return 1024 }
        return work.request.path.hasPrefix("/api/media/") ? TransportPolicy.mediaLimit : TransportPolicy.responseLimit
    }
    public func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                           newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        if let work = current(task) { work.error = NativeTransportError("REDIRECT_BLOCKED", "The API attempted an unsupported redirect.") }
        completionHandler(nil)
    }
    public func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                           completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        // System TLS trust is mandatory; no custom CA or challenge bypass.
        if challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust { completionHandler(.performDefaultHandling, nil) }
        else { completionHandler(.cancelAuthenticationChallenge, nil) }
    }
}
