import Foundation
import ImageIO

public enum NotificationImagePolicy {
    public static let maximumBytes = 500_000

    public static func url(_ value: Any?) -> URL? {
        // Only the existing public discovery thumbnail endpoint. No signed
        // media URLs, queries, redirects, alternate hosts or account APIs.
        guard let value = value as? String,
              value.range(of: "^https://pinevela\\.app/api/device-push/images/(listing|residence)/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\\.jpg$", options: .regularExpression) != nil,
              !value.contains("\n"), !value.contains("\r") else { return nil }
        return URL(string: value)
    }

    static func accepts(_ response: URLResponse, for url: URL) -> Bool {
        guard let response = response as? HTTPURLResponse,
              response.url == url, response.statusCode == 200,
              response.mimeType?.lowercased() == "image/jpeg" else { return false }
        return response.expectedContentLength == NSURLSessionTransferSizeUnknown
            || (1...maximumBytes).contains(Int(response.expectedContentLength))
    }

    static func jpeg(_ data: Data) -> Bool {
        guard !data.isEmpty, data.count <= maximumBytes,
              let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary),
              CGImageSourceGetType(source) as String? == "public.jpeg",
              CGImageSourceGetCount(source) == 1,
              CGImageSourceGetStatus(source) == .statusComplete,
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = properties[kCGImagePropertyPixelWidth] as? Int,
              let height = properties[kCGImagePropertyPixelHeight] as? Int,
              (1...640).contains(width), (1...400).contains(height),
              CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCache: false] as CFDictionary) != nil else { return false }
        return true
    }
}

protocol NotificationImageLoading: AnyObject {
    func load(_ url: URL, completion: @escaping (Data?) -> Void)
    func cancel()
}

/// A single anonymous, bounded request, isolated from the app's private transport.
final class NotificationImageLoader: NSObject, NotificationImageLoading, URLSessionDataDelegate {
    private let lock = NSLock()
    private let protocols: [AnyClass]?
    private var session: URLSession?
    private var task: URLSessionDataTask?
    private var expectedURL: URL?
    private var bytes = Data()
    private var handler: ((Data?) -> Void)?
    private var started = false
    private var finished = false

    init(protocols: [AnyClass]? = nil) { self.protocols = protocols }

    func load(_ url: URL, completion: @escaping (Data?) -> Void) {
        lock.lock()
        guard !started, !finished, NotificationImagePolicy.url(url.absoluteString) == url else {
            lock.unlock(); completion(nil); return
        }
        started = true; expectedURL = url; handler = completion
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpShouldSetCookies = false
        configuration.httpCookieStorage = nil
        configuration.urlCredentialStorage = nil
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = 10
        configuration.timeoutIntervalForResource = 12
        configuration.httpMaximumConnectionsPerHost = 1
        if let protocols = protocols { configuration.protocolClasses = protocols }
        let queue = OperationQueue(); queue.maxConcurrentOperationCount = 1
        let session = URLSession(configuration: configuration, delegate: self, delegateQueue: queue)
        self.session = session
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        request.httpShouldHandleCookies = false
        request.setValue("image/jpeg", forHTTPHeaderField: "Accept")
        let task = session.dataTask(with: request); self.task = task
        lock.unlock()
        task.resume()
    }

    private func finish(_ result: Data?) {
        lock.lock()
        guard !finished else { lock.unlock(); return }
        finished = true
        let callback = handler, session = self.session
        handler = nil; task = nil; self.session = nil; bytes.removeAll()
        lock.unlock()
        session?.invalidateAndCancel()
        callback?(result)
    }

    func cancel() { finish(nil) }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil); finish(nil)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        // Normal platform TLS trust, without saved credentials or HTTP auth.
        completionHandler(challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust
                          ? .performDefaultHandling : .cancelAuthenticationChallenge, nil)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        lock.lock()
        let allowed = !finished && expectedURL.map { NotificationImagePolicy.accepts(response, for: $0) } == true
        lock.unlock()
        completionHandler(allowed ? .allow : .cancel)
        if !allowed { finish(nil) }
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        lock.lock()
        guard !finished else { lock.unlock(); return }
        let allowed = data.count <= NotificationImagePolicy.maximumBytes - bytes.count
        if allowed { bytes.append(data) }
        lock.unlock()
        if !allowed { finish(nil) }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        lock.lock()
        let data = bytes, active = !finished
        lock.unlock()
        guard active else { return }
        finish(error == nil && NotificationImagePolicy.jpeg(data) ? data : nil)
    }
}
