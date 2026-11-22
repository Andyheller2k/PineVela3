import Foundation
import Security

/// A notification installation capability, separate from account credentials.
/// Its Keychain item is device-only and never uses the ephemeral WebView store.
public struct PushInstallation: Codable, Equatable {
    public let id: String
    public let secret: String
    public let enabled: Bool
    var valid: Bool {
        UUID(uuidString: id)?.uuidString.lowercased() == id &&
        secret.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil
    }
}

public final class PushInstallationStore {
    private let vault: SessionVault
    private let lock = NSLock()
    public init() {
        vault = KeychainSessionVault(service: "app.pinevela.mobile.push.v1", account: "notification-installation")
    }
    init(vault: SessionVault) { self.vault = vault }
    private func read() throws -> PushInstallation? {
        guard let data = try vault.read() else { return nil }
        guard data.count <= 2048, let value = try? JSONDecoder().decode(PushInstallation.self, from: data), value.valid else {
            throw NativeTransportError.storage
        }
        return value
    }
    public func state(create: Bool = false) throws -> PushInstallation? {
        lock.lock(); defer { lock.unlock() }
        if let saved = try read() { return saved }
        guard create else { return nil }
        var bytes = [UInt8](repeating: 0, count: 32)
        let status = bytes.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, $0.count, $0.baseAddress!) }
        guard status == errSecSuccess else { throw NativeTransportError.storage }
        let secret = Data(bytes).base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
        let value = PushInstallation(id: UUID().uuidString.lowercased(), secret: secret, enabled: false)
        try vault.write(JSONEncoder().encode(value))
        return value
    }
    public func setEnabled(_ enabled: Bool) throws -> PushInstallation {
        lock.lock(); defer { lock.unlock() }
        guard let saved = try read() else { throw NativeTransportError.storage }
        let next = PushInstallation(id: saved.id, secret: saved.secret, enabled: enabled)
        try vault.write(JSONEncoder().encode(next))
        return next
    }
}
