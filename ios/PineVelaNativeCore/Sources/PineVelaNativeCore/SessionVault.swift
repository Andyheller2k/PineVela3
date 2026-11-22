import Foundation
import Security

protocol SessionVault {
    func read() throws -> Data?
    func write(_ data: Data) throws
}

// The default item is reserved for the two private session cookies. Push uses
// a separate fixed identity. Neither item synchronizes or enters a WebView jar.
struct KeychainSessionVault: SessionVault {
    private let identity: [String: Any]
    init(service: String = "app.pinevela.mobile.session.v1", account: String = "private-api-cookies") {
        identity = [kSecClass as String: kSecClassGenericPassword,
                    kSecAttrService as String: service, kSecAttrAccount as String: account,
                    kSecAttrSynchronizable as String: false]
    }
    func read() throws -> Data? {
        var query = identity
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else { throw NativeTransportError.storage }
        return data
    }
    func write(_ data: Data) throws {
        let attributes: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let status = SecItemUpdate(identity as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            let creation = identity.merging(attributes) { _, new in new }
            guard SecItemAdd(creation as CFDictionary, nil) == errSecSuccess else { throw NativeTransportError.storage }
        } else if status != errSecSuccess { throw NativeTransportError.storage }
    }
}

struct PrivateCookie: Codable, Equatable {
    let name: String
    let value: String
    let expires: Date
    static let names: Set<String> = ["pv_sb_access", "pv_sb_refresh"]
    var valid: Bool {
        Self.names.contains(name) && value.utf8.count <= 18000 && value.unicodeScalars.allSatisfy {
            (33...43).contains($0.value) || (45...58).contains($0.value) || (60...126).contains($0.value)
        }
    }
}

struct PrivateCookieJar {
    private(set) var cookies: [PrivateCookie]
    init(_ data: Data?) throws {
        guard let data = data else { cookies = []; return }
        guard data.count <= 50000, let values = try? JSONDecoder().decode([PrivateCookie].self, from: data),
              values.count <= 2, values.allSatisfy({ $0.valid }), Set(values.map(\.name)).count == values.count else { throw NativeTransportError.storage }
        cookies = values
    }
    func encoded() throws -> Data { try JSONEncoder().encode(cookies) }
    func header(now: Date = Date()) -> String {
        cookies.filter { $0.expires > now && $0.valid }.sorted { $0.name < $1.name }.map { "\($0.name)=\($0.value)" }.joined(separator: "; ")
    }
    mutating func clear() { cookies = [] }
    mutating func merge(_ response: HTTPURLResponse, now: Date = Date()) throws -> Bool {
        guard let url = response.url, url.scheme == "https", url.host == "pinevela.app", url.port == nil else { throw NativeTransportError.network }
        let fields = response.allHeaderFields.reduce(into: [String: String]()) { result, pair in
            if let key = pair.key as? String, let value = pair.value as? String { result[key] = value }
        }
        var next = Dictionary(uniqueKeysWithValues: cookies.filter { $0.expires > now }.map { ($0.name, $0) })
        var changed = false
        for cookie in HTTPCookie.cookies(withResponseHeaderFields: fields, for: url) {
            let domain = cookie.domain.hasPrefix(".") ? String(cookie.domain.dropFirst()) : cookie.domain
            let value = PrivateCookie(name: cookie.name, value: cookie.value, expires: min(cookie.expiresDate ?? now.addingTimeInterval(604800), now.addingTimeInterval(604800)))
            guard PrivateCookie.names.contains(cookie.name), cookie.isSecure, cookie.isHTTPOnly,
                  domain == "pinevela.app", cookie.path == "/", value.valid else { continue }
            changed = true
            if value.expires <= now || cookie.value.isEmpty { next.removeValue(forKey: cookie.name) }
            else { next[cookie.name] = value }
        }
        if changed { cookies = next.values.sorted { $0.name < $1.name } }
        return changed
    }
}
