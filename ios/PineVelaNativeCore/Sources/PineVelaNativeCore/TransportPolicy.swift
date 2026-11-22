import Foundation

public struct NativeTransportError: Error, LocalizedError {
    public let code: String
    public var errorDescription: String? { message }
    private let message: String
    init(_ code: String, _ message: String) { self.code = code; self.message = message }
    static let invalid = NativeTransportError("INVALID_REQUEST", "Invalid native API request.")
    static let cancelled = NativeTransportError("CANCELLED", "Request cancelled or superseded.")
    static let storage = NativeTransportError("SECURE_STORAGE_UNAVAILABLE", "Secure session storage is unavailable. Close and reopen PineVela.")
    static let network = NativeTransportError("TRANSPORT_ERROR", "Unable to complete the secure API request.")
    static let busy = NativeTransportError("BUSY", "The secure request queue is busy. Please retry.")
}

public enum TransportPolicy {
    public static let origin = "https://pinevela.app"
    public static let responseLimit = 8 * 1024 * 1024
    public static let mediaLimit = 6 * 1024 * 1024
    fileprivate static let requestHeaders: Set<String> = ["accept", "content-type", "if-none-match", "x-pinevela-manager-key", "x-pinevela-profile-context", "x-pinevela-account-context", "x-pinevela-ai-provider", "x-pinevela-session", "x-pinevela-push-installation", "x-pinevela-push-key"]
    static let responseHeaders: Set<String> = ["content-type", "cache-control", "content-language", "retry-after", "etag", "last-modified", "x-content-type-options"]

    static func matches(_ value: String, _ expression: String) -> Bool {
        value.range(of: expression, options: .regularExpression) != nil
    }
    public static func path(_ value: String) throws -> String {
        guard value.utf8.count <= 8192, value.hasPrefix("/api/"),
              !value.unicodeScalars.contains(where: { $0.value <= 32 || $0.value == 127 }),
              !value.contains("\\"), !value.contains("#") else { throw NativeTransportError.invalid }
        let rawPath = value.components(separatedBy: "?")[0]
        guard matches(rawPath, "^/api/[A-Za-z0-9/_~.\\-]*$"), !rawPath.contains("//"),
              !rawPath.components(separatedBy: "/").contains(where: { $0 == "." || $0 == ".." }),
              let url = URL(string: origin + value), url.scheme == "https", url.host == "pinevela.app",
              url.port == nil, url.user == nil, url.password == nil, url.fragment == nil,
              URLComponents(url: url, resolvingAgainstBaseURL: false)?.percentEncodedPath == rawPath else { throw NativeTransportError.invalid }
        // Reject malformed percent escapes even in query values; do not decode or normalize them.
        guard !matches(value, "%(?![A-Fa-f0-9]{2})") else { throw NativeTransportError.invalid }
        return value
    }
    public static func operation(_ path: String) -> String {
        var result = path.components(separatedBy: "?")[0].lowercased()
        while result.hasSuffix("/") { result.removeLast() }
        return result
    }
    public static func isCredential(_ path: String, method: String) -> Bool {
        method == "POST" && ["/api/auth/login", "/api/auth/register-unified", "/api/auth/verify-unified", "/api/auth/primary-reentry", "/api/auth/primary-reentry/verify", "/api/digital-market/login", "/api/auth/verification-team-login", "/api/verification-teams/login"].contains(operation(path))
    }
    public static func isLogout(_ path: String, method: String) -> Bool { method == "POST" && operation(path) == "/api/auth/logout" }
    public static func bodyLimit(_ path: String) -> Int {
        let clean = operation(path)
        if matches(clean, "^/api/storage/upload-(hostel|market|inspection|maintenance|repair)-image$") { return 28 * 1024 * 1024 }
        if ["/api/storage/upload-profile-image", "/api/storage/upload-admin-profile"].contains(clean) { return 7 * 1024 * 1024 }
        return 1024 * 1024
    }
    public static func isMedia(_ path: String) -> Bool {
        matches(path, "^/api/media/[A-Fa-f0-9]{8}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{12}(?:\\?size=(?:card|thumb))?$")
    }
    public static func localDocument(_ url: URL) -> Bool {
        url.scheme == "capacitor" && url.host == "localhost" && url.port == nil && url.user == nil && url.password == nil
    }
    public static func externalURL(_ value: String) -> URL? {
        guard value.utf8.count <= 8192,
              !value.unicodeScalars.contains(where: { $0.value < 32 || $0.value == 127 }) else { return nil }
        if value.lowercased().hasPrefix("tel:") {
            guard let number = String(value.dropFirst(4)).removingPercentEncoding,
                  !number.unicodeScalars.contains(where: { $0.value < 32 || $0.value == 127 }),
                  matches(number, "^[+0-9(). -]+$") else { return nil }
            let digits = number.filter { !"(). -".contains($0) }
            guard matches(digits, "^\\+?[0-9]{5,15}$") else { return nil }
            return URL(string: "tel:" + digits)
        }
        if value.lowercased().hasPrefix("mailto:") {
            // Existing contact actions address one person, without mail headers
            // or attachments. Decode once before checking the recipient.
            let raw = String(value.dropFirst(7))
            guard !raw.contains("?"), !raw.contains("#"),
                  let address = raw.removingPercentEncoding, address.utf8.count <= 254,
                  !address.unicodeScalars.contains(where: { $0.value <= 32 || $0.value == 127 }),
                  matches(address, "^[A-Za-z0-9.!#$&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+$") else { return nil }
            let parts = address.components(separatedBy: "@"), local = parts[0], domain = parts[1]
            let labels = domain.components(separatedBy: ".")
            guard local.utf8.count <= 64, !local.hasPrefix("."), !local.hasSuffix("."), !local.contains(".."),
                  labels.count >= 2, labels.allSatisfy({ matches($0, "^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$") }) else { return nil }
            guard let url = URL(string: "mailto:" + raw), url.host == nil, url.user == nil,
                  url.password == nil, url.port == nil, url.query == nil, url.fragment == nil else { return nil }
            return url
        }
        guard !value.contains(" "),
              let url = URL(string: value), url.scheme == "https", url.host != nil,
              url.user == nil, url.password == nil, url.port == nil else { return nil }
        return url
    }
    public static func captchaFrame(_ url: URL) -> Bool {
        if ["about:blank", "about:srcdoc"].contains(url.absoluteString) { return true }
        guard url.scheme == "https", url.port == nil, url.user == nil, url.password == nil else { return false }
        if url.host == "challenges.cloudflare.com" { return true }
        return url.host == "pinevela.app" && url.path == "/api/auth/mobile/captcha" && url.query == nil && url.fragment == nil
    }
}

public struct NativeAPIRequest {
    public let id: String
    public let path: String
    public let method: String
    public let headers: [String: String]
    public let body: Data
    let googleOperation: NativeGoogleOperation?
    // Only native code can construct these fixed provider exchanges. The
    // public/JavaScript request initializer continues to reject /auth/mobile.
    init(google operation: NativeGoogleOperation, body: [String: Any]) throws {
        self.id = UUID().uuidString
        self.path = "/api/auth/mobile/google/native/" + (operation == .start ? "start" : "complete")
        self.method = "POST"
        self.headers = ["content-type": "application/json", "accept": "application/json"]
        self.body = try JSONSerialization.data(withJSONObject: body)
        self.googleOperation = operation
        guard self.body.count <= 24 * 1024 else { throw NativeGooglePolicy.invalid }
    }
    public init(id: String, path: String, method: String = "GET", headers: [String: String] = [:], bodyBase64: String = "") throws {
        self.path = try TransportPolicy.path(path)
        let operation = TransportPolicy.operation(path)
        guard operation != "/api/auth/mobile", !operation.hasPrefix("/api/auth/mobile/"),
              TransportPolicy.matches(id, "^[A-Za-z0-9_-]{1,128}$"),
              ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].contains(method.uppercased()),
              headers.count <= 16, bodyBase64.utf8.count <= ((TransportPolicy.bodyLimit(path) + 2) / 3) * 4,
              let body = Data(base64Encoded: bodyBase64), body.base64EncodedString() == bodyBase64,
              body.count <= TransportPolicy.bodyLimit(path) else { throw NativeTransportError.invalid }
        self.id = id; self.method = method.uppercased(); self.body = body; self.googleOperation = nil
        guard !["GET", "HEAD"].contains(self.method) || body.isEmpty else { throw NativeTransportError.invalid }
        var normalized = [String: String]()
        for (key, value) in headers {
            let name = key.lowercased()
            guard TransportPolicy.requestHeaders.contains(name), normalized[name] == nil,
                  value.utf8.count <= 8192, !value.unicodeScalars.contains(where: { $0.value <= 31 || $0.value == 127 }) else { throw NativeTransportError.invalid }
            normalized[name] = value
        }
        self.headers = normalized
    }
}

public struct NativeAPIReply {
    public let status: Int
    public let headers: [String: String]
    public let body: Data
}
