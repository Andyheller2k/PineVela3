import XCTest
@testable import PineVelaNativeCore

private final class MemoryVault: SessionVault {
    private let lock = NSLock()
    private var data: Data?
    var failWrite = false
    var failRead = false
    var didWrite: (() -> Void)?
    init(_ data: Data? = nil) { self.data = data }
    func read() throws -> Data? { lock.lock(); defer { lock.unlock() }; if failRead { throw NativeTransportError.storage }; return data }
    func write(_ data: Data) throws {
        lock.lock()
        if failWrite { lock.unlock(); throw NativeTransportError.storage }
        self.data = data; let notify = didWrite; lock.unlock(); notify?()
    }
}

private final class FixtureProtocol: URLProtocol {
    static var handler: ((FixtureProtocol) -> Void)?
    private let lock = NSLock()
    private var stopped = false
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() { Self.handler?(self) }
    override func stopLoading() { lock.lock(); stopped = true; lock.unlock() }
    func beginStreaming(headers: [String: String]) {
        let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(repeating: 32, count: 16384))
    }
    func breakStream() { client?.urlProtocol(self, didFailWithError: URLError(.networkConnectionLost)) }
    func respond(_ status: Int = 200, headers: [String: String] = [:], data: Data = Data("{}".utf8), failure: Bool = false) {
        lock.lock(); defer { lock.unlock() }; guard !stopped else { return }
        let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        // Let URLSession process its response disposition before a simulated
        // network failure. A synchronous error can discard undelivered headers.
        DispatchQueue.global().asyncAfter(deadline: .now() + 0.05) { [self] in
            lock.lock(); defer { lock.unlock() }; guard !stopped else { return }
            if !data.isEmpty { client?.urlProtocol(self, didLoad: data) }
            if failure { client?.urlProtocol(self, didFailWithError: URLError(.networkConnectionLost)) }
            else { client?.urlProtocolDidFinishLoading(self) }
        }
    }
}

final class TransportTests: XCTestCase {
    private var clients = [NativeTransportClient]()
    override func tearDown() { clients.forEach { $0.shutdown() }; clients = []; FixtureProtocol.handler = nil; super.tearDown() }
    private func client(_ vault: MemoryVault = MemoryVault()) throws -> NativeTransportClient {
        let configuration = NativeTransportClient.privateConfiguration()
        configuration.protocolClasses = [FixtureProtocol.self]
        let value = try NativeTransportClient(vault: vault, configuration: configuration)
        clients.append(value); return value
    }
    private func call(_ client: NativeTransportClient, _ path: String = "/api/auth/me", method: String = "GET", id: String = UUID().uuidString) throws -> Result<NativeAPIReply, NativeTransportError> {
        let request = try NativeAPIRequest(id: id, path: path, method: method)
        let done = expectation(description: "Native response")
        var result: Result<NativeAPIReply, NativeTransportError>!
        client.submit(request) { result = $0; done.fulfill() }
        wait(for: [done], timeout: 5); return result
    }
    private func sessionData() throws -> Data {
        try JSONEncoder().encode([PrivateCookie(name: "pv_sb_access", value: "synthetic-access", expires: Date().addingTimeInterval(3600)), PrivateCookie(name: "pv_sb_refresh", value: "synthetic-refresh", expires: Date().addingTimeInterval(3600))])
    }
    private func fixtureBody(_ request: URLRequest) -> Data {
        if let body = request.httpBody { return body }
        guard let stream = request.httpBodyStream else { XCTFail("Missing private request body"); return Data() }
        stream.open(); defer { stream.close() }
        var data = Data(), bytes = [UInt8](repeating: 0, count: 4096)
        while data.count <= 24 * 1024 {
            let count = stream.read(&bytes, maxLength: bytes.count)
            if count <= 0 { break }
            data.append(contentsOf: bytes.prefix(count))
        }
        return data
    }
    private func googleStartData(_ extra: [String: Any] = [:]) throws -> Data {
        let formatter = ISO8601DateFormatter(); formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        var value: [String: Any] = ["flowId": String(repeating: "f", count: 43), "nonce": String(repeating: "a", count: 64), "serverClientId": NativeGooglePolicy.serverClientID, "expiresAt": formatter.string(from: Date().addingTimeInterval(299))]
        value.merge(extra) { _, next in next }
        return try JSONSerialization.data(withJSONObject: value)
    }
    private var googleCookies: String {
        "pv_sb_access=synthetic-google-access; Path=/; Secure; HttpOnly; Max-Age=3600, pv_sb_refresh=synthetic-google-refresh; Path=/; Secure; HttpOnly; Max-Age=3600"
    }
    private var googleBody: Data { Data(#"{"authenticated":true,"redirectTo":"/user/dashboard"}"#.utf8) }
    private func beginGoogle(_ transport: NativeTransportClient) throws -> NativeGoogleChallenge {
        let done = expectation(description: "Google challenge")
        var result: Result<NativeGoogleChallenge, NativeTransportError>!
        transport.beginGoogle(mode: "login", termsVersion: nil) { result = $0; done.fulfill() }
        wait(for: [done], timeout: 5); return try result.get()
    }
    private func finishGoogle(_ transport: NativeTransportClient, _ challenge: NativeGoogleChallenge) -> Result<NativeGoogleResult, NativeTransportError> {
        let done = expectation(description: "Google completion")
        var result: Result<NativeGoogleResult, NativeTransportError>!
        transport.completeGoogle(challenge, idToken: "synthetic.provider.signature") { result = $0; done.fulfill() }
        wait(for: [done], timeout: 5); return result
    }
    private func googlePending(_ transport: NativeTransportClient, acknowledge: Bool = false) throws -> Bool {
        let done = expectation(description: "Google identity gate")
        var result: Result<Bool, NativeTransportError>!
        transport.googleStatus(acknowledge: acknowledge) { result = $0; done.fulfill() }
        wait(for: [done], timeout: 5); return try result.get()
    }
    func testGooglePrivateProofAndFreshPairCommitWaitForAccountUnmountAcknowledgement() throws {
        XCTAssertEqual(NativeGooglePolicy.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
        let vault = MemoryVault(try sessionData()), transport = try client(vault)
        var challengeHash = ""
        let start = try googleStartData(), cookies = googleCookies, body = googleBody
        FixtureProtocol.handler = { fixture in
            XCTAssertEqual(fixture.request.value(forHTTPHeaderField: "X-PineVela-Native"), "ios")
            if fixture.request.url!.path.hasSuffix("/start") {
                let request = try! JSONSerialization.jsonObject(with: self.fixtureBody(fixture.request)) as! [String: Any]
                XCTAssertEqual(Set(request.keys), ["mode", "client", "challenge"])
                XCTAssertEqual(request["client"] as? String, "ios")
                challengeHash = request["challenge"] as! String
                XCTAssertEqual(challengeHash.count, 43)
                fixture.respond(headers: ["Content-Type": "application/json"], data: start)
            } else {
                let request = try! JSONSerialization.jsonObject(with: self.fixtureBody(fixture.request)) as! [String: Any]
                XCTAssertEqual(Set(request.keys), ["flowId", "verifier", "idToken"])
                XCTAssertEqual(NativeGooglePolicy.challenge(request["verifier"] as! String), challengeHash)
                XCTAssertEqual(request["idToken"] as? String, "synthetic.provider.signature")
                fixture.respond(headers: ["Content-Type": "application/json", "Set-Cookie": cookies], data: body)
            }
        }
        let challenge = try beginGoogle(transport)
        XCTAssertEqual(challenge.nonce, String(repeating: "a", count: 64))
        XCTAssertTrue(try googlePending(transport, acknowledge: true), "Early acknowledgement cannot open a provider flow")
        if case .success = try call(transport) { XCTFail("Old account work escaped the identity gate") }
        XCTAssertEqual(try finishGoogle(transport, challenge).get().redirectTo, "/user/dashboard")
        XCTAssertTrue(try googlePending(transport))
        if case .success = try call(transport) { XCTFail("New account became visible before the old DOM unmounted") }
        XCTAssertTrue(try PrivateCookieJar(vault.read()).header().contains("synthetic-google-access"))
        XCTAssertFalse(try PrivateCookieJar(vault.read()).header().contains("pv_sb_access=synthetic-access;"))
        if case .success = finishGoogle(transport, challenge) { XCTFail("Provider completion replayed") }
        XCTAssertFalse(try googlePending(transport, acknowledge: true))
        FixtureProtocol.handler = { fixture in
            XCTAssertTrue((fixture.request.value(forHTTPHeaderField: "Cookie") ?? "").contains("synthetic-google-refresh"))
            fixture.respond()
        }
        XCTAssertEqual(try call(transport).get().status, 200)
    }
    func testGoogleNeverCommitsPartialFailedUntrustedOrTruncatedExchange() throws {
        let cookies = googleCookies, valid = googleBody
        let cases: [(Int, [String: String], Data, Bool)] = [
            (401, ["Content-Type": "application/json", "Set-Cookie": cookies], valid, false),
            (200, ["Content-Type": "application/json", "Set-Cookie": "pv_sb_access=partial; Path=/; Secure; HttpOnly; Max-Age=3600"], valid, false),
            (200, ["Content-Type": "application/json", "Set-Cookie": cookies.replacingOccurrences(of: "; HttpOnly", with: "")], valid, false),
            (200, ["Content-Type": "application/json", "Set-Cookie": cookies], Data(#"{"authenticated":false,"redirectTo":"/user/dashboard"}"#.utf8), false),
            (200, ["Content-Type": "application/json", "Set-Cookie": cookies], Data(#"{"authenticated":1,"redirectTo":"/user/dashboard"}"#.utf8), false),
            (200, ["Content-Type": "application/json", "Set-Cookie": cookies], Data(#"{"authenticated":true,"redirectTo":"https://foreign.invalid"}"#.utf8), false),
            (200, ["Content-Type": "application/json", "Set-Cookie": cookies], Data(#"{"authenticated":true,"redirectTo":"/user/dashboard","token":"never-forward"}"#.utf8), false),
            (200, ["Content-Type": "text/html", "Set-Cookie": cookies], valid, false),
            (200, ["Content-Type": "application/json", "Set-Cookie": cookies], Data(repeating: 32, count: 1025), false),
            (200, ["Content-Type": "application/json", "Set-Cookie": cookies], valid, true),
            (302, ["Location": "https://foreign.invalid", "Set-Cookie": cookies], valid, false)
        ]
        for (index, item) in cases.enumerated() {
            let vault = MemoryVault(try sessionData()), transport = try client(vault), start = try googleStartData()
            FixtureProtocol.handler = { fixture in
                if fixture.request.url!.path.hasSuffix("/start") { fixture.respond(data: start) }
                else { fixture.respond(item.0, headers: item.1, data: item.2, failure: item.3) }
            }
            let challenge = try beginGoogle(transport)
            if case .success = finishGoogle(transport, challenge) { XCTFail("Invalid exchange succeeded: case \(index)") }
            XCTAssertEqual(try PrivateCookieJar(vault.read()).header(), "pv_sb_access=synthetic-access; pv_sb_refresh=synthetic-refresh", "case \(index)")
            XCTAssertFalse(try googlePending(transport))
        }
    }
    func testGoogleStartRejectsWrongAudienceNonceExpiryAndExtraFields() throws {
        for extra: [String: Any] in [["serverClientId": "foreign.apps.googleusercontent.com"], ["nonce": "invalid"], ["expiresAt": "2000-01-01T00:00:00.000Z"], ["expiresAt": "2099-01-01T00:00:00.000Z"], ["idToken": "never-forward"]] {
            let vault = MemoryVault(try sessionData()), transport = try client(vault), data = try googleStartData(extra)
            FixtureProtocol.handler = { $0.respond(headers: ["Set-Cookie": self.googleCookies], data: data) }
            XCTAssertThrowsError(try beginGoogle(transport))
            XCTAssertFalse(try googlePending(transport))
            XCTAssertFalse(try PrivateCookieJar(vault.read()).header().contains("google"))
        }
    }
    func testGoogleOldProviderReturnCannotUndoLogoutOrNewCredentialIntent() throws {
        for nextPath in ["/api/auth/logout", "/api/auth/login"] {
            let vault = MemoryVault(try sessionData()), transport = try client(vault), start = try googleStartData()
            var completes = 0
            FixtureProtocol.handler = { fixture in
                if fixture.request.url!.path.hasSuffix("/start") { fixture.respond(data: start) }
                else if fixture.request.url!.path.hasSuffix("/complete") { completes += 1; fixture.respond() }
                else { fixture.respond(204, data: Data()) }
            }
            let challenge = try beginGoogle(transport)
            XCTAssertEqual(try call(transport, nextPath, method: "POST").get().status, 204)
            if case .success = finishGoogle(transport, challenge) { XCTFail("Old Google flow survived the newer identity intent") }
            XCTAssertEqual(completes, 0)
            XCTAssertFalse(try googlePending(transport))
            if nextPath.hasSuffix("logout") { XCTAssertEqual(try PrivateCookieJar(vault.read()).header(), "") }
        }
    }
    func testGoogleInFlightExchangeIsCancelledBeforeLogoutAndLateCookiesCannotReappear() throws {
        let vault = MemoryVault(try sessionData()), transport = try client(vault), start = try googleStartData()
        let entered = expectation(description: "Google exchange started"), cancelled = expectation(description: "Superseded exchange rejected")
        var late: FixtureProtocol?
        FixtureProtocol.handler = { fixture in
            if fixture.request.url!.path.hasSuffix("/start") { fixture.respond(data: start) }
            else if fixture.request.url!.path.hasSuffix("/complete") { late = fixture; entered.fulfill() }
            else { fixture.respond(204, data: Data()) }
        }
        let challenge = try beginGoogle(transport)
        transport.completeGoogle(challenge, idToken: "synthetic.provider.signature") { result in
            if case .success = result { XCTFail("Superseded Google exchange succeeded") }
            cancelled.fulfill()
        }
        wait(for: [entered], timeout: 5)
        XCTAssertEqual(try call(transport, "/api/auth/logout", method: "POST").get().status, 204)
        wait(for: [cancelled], timeout: 5)
        late?.respond(headers: ["Content-Type": "application/json", "Set-Cookie": googleCookies], data: googleBody)
        XCTAssertEqual(try PrivateCookieJar(vault.read()).header(), "")
        XCTAssertFalse(try googlePending(transport))
    }
    func testGoogleCommitFailsClosedWhenSecureStorageCannotSaveBothCookies() throws {
        let vault = MemoryVault(try sessionData()), transport = try client(vault), start = try googleStartData(), cookies = googleCookies, body = googleBody
        FixtureProtocol.handler = { fixture in
            if fixture.request.url!.path.hasSuffix("/start") { fixture.respond(data: start) }
            else { fixture.respond(headers: ["Content-Type": "application/json", "Set-Cookie": cookies], data: body) }
        }
        let challenge = try beginGoogle(transport); vault.failWrite = true
        if case .success = finishGoogle(transport, challenge) { XCTFail("Unsaved Google session reported success") }
        if case .success = try call(transport) { XCTFail("Requests continued after secure storage failed") }
        XCTAssertFalse(try PrivateCookieJar(vault.read()).header().contains("google"))
    }
    func testStrictPolicyAndPrivateHeaders() throws {
        for path in ["https://foreign.invalid/api/me", "//foreign.invalid/api/me", "/api/../admin", "/api/auth%2Fme", "/api/%252e", "/api/auth/me#token", "/api//admin", "/api/a\\b", "/api/auth/me?bad=%zz"] {
            XCTAssertThrowsError(try NativeAPIRequest(id: "test", path: path), path)
        }
        for path in ["/api/auth/mobile/exchange", "/api/AUTH/MOBILE/google/native/complete/", "/api/auth/mobile"] { XCTAssertThrowsError(try NativeAPIRequest(id: "test", path: path)) }
        for header in ["Cookie", "Authorization", "Origin", "Host", "X-PineVela-Native", "X-Unrecognized"] {
            XCTAssertThrowsError(try NativeAPIRequest(id: "test", path: "/api/auth/me", headers: [header: "bad"]))
        }
        XCTAssertThrowsError(try NativeAPIRequest(id: "test", path: "/api/auth/me", headers: ["Accept": "bad\r\nCookie: leak"]))
        XCTAssertThrowsError(try NativeAPIRequest(id: "test", path: "/api/auth/me", bodyBase64: "eA=="))
        XCTAssertThrowsError(try NativeAPIRequest(id: "test", path: "/api/auth/login", method: "POST", bodyBase64: "eA"))
        XCTAssertEqual(try NativeAPIRequest(id: "test", path: "/api/rooms?year=2026%2F2027").path, "/api/rooms?year=2026%2F2027")
        XCTAssertTrue(TransportPolicy.isCredential("/api/AUTH/LOGIN///?a=1", method: "POST"))
        XCTAssertEqual(try NativeAPIRequest(id: "case", path: "/api/AUTH/LOGOUT/", method: "POST").path, "/api/AUTH/LOGOUT/")
        XCTAssertTrue(TransportPolicy.isLogout("/api/AUTH/LOGOUT/?a=1", method: "POST"))
        XCTAssertTrue(TransportPolicy.isMedia("/api/media/00000000-0000-0000-0000-000000000000?size=thumb"))
        XCTAssertFalse(TransportPolicy.isMedia("/api/media/00000000-0000-0000-0000-000000000000?size=original"))
        let config = NativeTransportClient.privateConfiguration()
        XCTAssertNil(config.httpCookieStorage); XCTAssertNil(config.urlCache); XCTAssertNil(config.urlCredentialStorage); XCTAssertFalse(config.httpShouldSetCookies)
    }
    func testCookieValidationAndDeletion() throws {
        let now = Date()
        var jar = try PrivateCookieJar(nil)
        func merge(_ cookies: String) throws {
            _ = try jar.merge(HTTPURLResponse(url: URL(string: TransportPolicy.origin + "/api/auth/me")!, statusCode: 200, httpVersion: nil, headerFields: ["Set-Cookie": cookies])!, now: now)
        }
        for invalid in ["pv_sb_access=bad; Path=/; HttpOnly", "pv_sb_access=bad; Path=/; Secure", "pv_sb_access=bad; Path=/api; Secure; HttpOnly", "pv_sb_access=bad; Domain=foreign.invalid; Path=/; Secure; HttpOnly", "unknown=bad; Path=/; Secure; HttpOnly"] { try merge(invalid) }
        XCTAssertEqual(jar.header(now: now), "")
        try merge("pv_sb_access=synthetic-new; Path=/; Secure; HttpOnly; Max-Age=3600, pv_sb_refresh=synthetic-refresh; Path=/; Secure; HttpOnly; Max-Age=3600")
        XCTAssertEqual(jar.cookies.count, 2, "Foundation must parse both combined response cookie fields")
        XCTAssertTrue(jar.header(now: now).contains("pv_sb_access=synthetic-new"))
        try merge("pv_sb_access=; Path=/; Secure; HttpOnly; Max-Age=0")
        XCTAssertFalse(jar.header(now: now).contains("pv_sb_access="))
        XCTAssertTrue(jar.header(now: now).contains("pv_sb_refresh="))
        XCTAssertThrowsError(try PrivateCookieJar(Data("corrupt".utf8)))
    }
    func testRealSessionHeadersAndFilteredReply() throws {
        let vault = MemoryVault(try sessionData()), transport = try client(vault)
        FixtureProtocol.handler = { fixture in
            XCTAssertEqual(fixture.request.url?.host, "pinevela.app")
            XCTAssertEqual(fixture.request.value(forHTTPHeaderField: "Origin"), TransportPolicy.origin)
            XCTAssertEqual(fixture.request.value(forHTTPHeaderField: "X-PineVela-Native"), "ios")
            XCTAssertTrue((fixture.request.value(forHTTPHeaderField: "Cookie") ?? "").contains("synthetic-access"))
            fixture.respond(headers: ["Content-Type": "application/json", "Set-Cookie": "pv_sb_access=synthetic-rotated; Path=/; HttpOnly; Secure; Max-Age=3600", "Authorization": "never-expose", "Location": "https://foreign.invalid/token", "X-Private": "hidden"])
        }
        let reply = try call(transport).get()
        XCTAssertEqual(reply.status, 200); XCTAssertEqual(reply.headers["cache-control"], "private, no-store")
        XCTAssertNil(reply.headers["set-cookie"]); XCTAssertNil(reply.headers["authorization"]); XCTAssertNil(reply.headers["location"]); XCTAssertNil(reply.headers["x-private"])
        XCTAssertTrue(try PrivateCookieJar(vault.read()).header().contains("synthetic-rotated"))
        // A new client restores only from the private persisted jar.
        let restored = try client(vault)
        FixtureProtocol.handler = { fixture in
            XCTAssertTrue((fixture.request.value(forHTTPHeaderField: "Cookie") ?? "").contains("synthetic-rotated")); fixture.respond()
        }
        XCTAssertEqual(try call(restored).get().status, 200)
    }
    func testRedirectNeverCommitsCookiesOrExposesLocation() throws {
        let vault = MemoryVault(), transport = try client(vault)
        FixtureProtocol.handler = { $0.respond(302, headers: ["Location": "https://foreign.invalid/secret", "Set-Cookie": "pv_sb_access=bad; Path=/; Secure; HttpOnly"]) }
        switch try call(transport) { case .success: XCTFail("Redirect succeeded"); case .failure(let error): XCTAssertEqual(error.code, "REDIRECT_BLOCKED") }
        XCTAssertNil(try vault.read())
    }
    func testRefreshSurvivesNetworkFailureAfterAcceptedHeaders() throws {
        let vault = MemoryVault(), transport = try client(vault)
        let persisted = expectation(description: "Cookie rotation accepted and persisted before body failure")
        let completed = expectation(description: "Truncated body rejected")
        vault.didWrite = { persisted.fulfill() }
        var stream: FixtureProtocol?
        FixtureProtocol.handler = { fixture in
            stream = fixture
            fixture.beginStreaming(headers: ["Content-Type": "application/json", "Content-Length": "1048576", "Set-Cookie": "pv_sb_access=synthetic-rotation; Path=/; Secure; HttpOnly; Max-Age=3600"])
        }
        transport.submit(try NativeAPIRequest(id: "broken-stream", path: "/api/auth/me")) { result in
            if case .success = result { XCTFail("Truncated response succeeded") }
            completed.fulfill()
        }
        wait(for: [persisted], timeout: 5)
        XCTAssertTrue(try PrivateCookieJar(vault.read()).header().contains("synthetic-rotation"))
        stream?.breakStream()
        wait(for: [completed], timeout: 5)
        XCTAssertTrue(try PrivateCookieJar(vault.read()).header().contains("synthetic-rotation"), "An error after accepted headers cannot undo the refresh")
    }
    func testRefreshSurvivesOversizedBody() throws {
        let vault = MemoryVault(), transport = try client(vault)
        FixtureProtocol.handler = { fixture in
            fixture.respond(headers: ["Set-Cookie": "pv_sb_access=synthetic-rotation; Path=/; Secure; HttpOnly; Max-Age=3600"], data: Data(repeating: 65, count: TransportPolicy.responseLimit + 1))
        }
        switch try call(transport) { case .success: XCTFail("Oversized body succeeded"); case .failure(let error): XCTAssertEqual(error.code, "RESPONSE_TOO_LARGE") }
        XCTAssertTrue(try PrivateCookieJar(vault.read()).header().contains("synthetic-rotation"))
    }
    func testFailedLogoutRetainsSessionSuccessfulLogoutClearsIt() throws {
        let vault = MemoryVault(try sessionData()), transport = try client(vault)
        FixtureProtocol.handler = { $0.respond(503) }
        XCTAssertEqual(try call(transport, "/api/auth/logout", method: "POST").get().status, 503)
        XCTAssertTrue(try PrivateCookieJar(vault.read()).header().contains("synthetic-refresh"))
        FixtureProtocol.handler = { fixture in
            XCTAssertTrue((fixture.request.value(forHTTPHeaderField: "Cookie") ?? "").contains("synthetic-refresh"))
            fixture.respond(204, data: Data())
        }
        XCTAssertEqual(try call(transport, "/api/AUTH/LOGOUT/", method: "POST").get().status, 204)
        XCTAssertEqual(try PrivateCookieJar(vault.read()).header(), "")
    }
    func testLogoutPreemptsSlowRequestAndQueuedAccountWork() throws {
        let transport = try client(MemoryVault(try sessionData()))
        let started = expectation(description: "Slow request admitted")
        let cancelled = expectation(description: "Old work cancelled"), loggedOut = expectation(description: "Priority logout completed")
        FixtureProtocol.handler = { fixture in
            if fixture.request.url!.path == "/api/slow" { started.fulfill() }
            else { XCTAssertEqual(fixture.request.url!.path, "/api/auth/logout"); fixture.respond(204, data: Data()) }
        }
        transport.submit(try NativeAPIRequest(id: "slow", path: "/api/slow")) { result in
            switch result { case .success: XCTFail("Stale request completed"); case .failure(let error): XCTAssertEqual(error.code, "CANCELLED") }; cancelled.fulfill()
        }
        wait(for: [started], timeout: 5)
        transport.submit(try NativeAPIRequest(id: "logout", path: "/api/auth/logout", method: "POST")) { result in
            XCTAssertEqual(try? result.get().status, 204); loggedOut.fulfill()
        }
        wait(for: [cancelled, loggedOut], timeout: 5)
    }
    func testDuplicateIDAndCancellation() throws {
        let transport = try client(), started = expectation(description: "Started"), cancelled = expectation(description: "Cancelled")
        FixtureProtocol.handler = { _ in started.fulfill() }
        transport.submit(try NativeAPIRequest(id: "same", path: "/api/slow")) { result in
            if case .failure(let error) = result { XCTAssertEqual(error.code, "CANCELLED") } else { XCTFail("Cancelled work succeeded") }; cancelled.fulfill()
        }
        wait(for: [started], timeout: 5)
        switch try call(transport, id: "same") { case .failure(let error): XCTAssertEqual(error.code, "INVALID_REQUEST"); case .success: XCTFail("Duplicate accepted") }
        transport.cancel("same"); wait(for: [cancelled], timeout: 5)
    }
    func testSecureStorageFailureNeverFallsBackToAnUnprotectedJar() throws {
        let unreadable = MemoryVault(); unreadable.failRead = true
        XCTAssertThrowsError(try client(unreadable))
        let vault = MemoryVault(); vault.failWrite = true
        let transport = try client(vault)
        FixtureProtocol.handler = { $0.respond(headers: ["Set-Cookie": "pv_sb_access=synthetic-value; Path=/; Secure; HttpOnly; Max-Age=3600"]) }
        for _ in 0..<2 {
            switch try call(transport) { case .failure(let error): XCTAssertEqual(error.code, "SECURE_STORAGE_UNAVAILABLE"); case .success: XCTFail("Storage failure ignored") }
        }
        XCTAssertNil(try vault.read())
    }
}
