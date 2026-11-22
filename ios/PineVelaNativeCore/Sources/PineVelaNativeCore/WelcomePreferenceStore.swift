import Foundation
import CryptoKit

/// Device presentation history only. These markers grant no session or access.
/// Keep raw account identifiers and credentials out of UserDefaults.
public struct WelcomePreferenceStore {
    static let storageKey = "pinevela.presentation.welcome.v1"
    static let capacity = 128
    private let defaults: UserDefaults

    public init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    private func digest(_ accountID: String) throws -> String {
        guard accountID.utf8.count == 36, let uuid = UUID(uuidString: accountID),
              uuid.uuidString.lowercased() == accountID.lowercased() else {
            throw NativeTransportError("INVALID_PREFERENCE", "Invalid welcome preference.")
        }
        return SHA256.hash(data: Data(uuid.uuidString.lowercased().utf8)).map { String(format: "%02x", $0) }.joined()
    }

    private var markers: [String] {
        let saved = defaults.stringArray(forKey: Self.storageKey) ?? []
        return Array(saved.suffix(Self.capacity).filter { value in
            value.utf8.count == 64 && value.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
        }.suffix(Self.capacity))
    }

    public func seen(accountID: String) throws -> Bool {
        markers.contains(try digest(accountID))
    }

    public func markSeen(accountID: String) throws {
        let key = try digest(accountID)
        var next = markers.filter { $0 != key }
        next.append(key)
        defaults.set(Array(next.suffix(Self.capacity)), forKey: Self.storageKey)
    }
}
