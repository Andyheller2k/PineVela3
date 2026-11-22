import Foundation
import CoreFoundation
import CryptoKit
import Security

// These types never cross the Capacitor bridge. The app receives only the
// provider challenge; the private transport retains the verifier and flow ID.
public struct NativeGoogleChallenge {
    let attemptID: UUID
    public let nonce: String
    public let serverClientID: String
    public let expires: Date
}

public struct NativeGoogleResult {
    public let redirectTo: String
}

enum NativeGoogleOperation { case start, complete }

final class NativeGoogleState {
    enum Phase { case starting, provider, completing, committed }
    let id = UUID()
    let verifier: String
    var flowID: String?
    var expires = Date().addingTimeInterval(300)
    var phase = Phase.starting
    var deadline: DispatchWorkItem?
    init() throws { verifier = try NativeGooglePolicy.random() }
}

public enum NativeGooglePolicy {
    // Public OAuth identifiers for the existing PineVela project, not secrets.
    public static let iosClientID = "545083067226-jfd8rd2rrm31npu1ajagfrvc9lp2dvc9.apps.googleusercontent.com"
    public static let serverClientID = "545083067226-n5b90t9d6087bclurtr1n1qf0ck3ot96.apps.googleusercontent.com"
    public static let callbackScheme = "com.googleusercontent.apps.545083067226-jfd8rd2rrm31npu1ajagfrvc9lp2dvc9"
    static let destinations: Set<String> = ["/user/dashboard", "/student/dashboard", "/digital-market", "/digital-market/onboard", "/manager/dashboard", "/staff/dashboard", "/field-officer", "/admin/dashboard", "/customer-service"]
    static let invalid = NativeTransportError("NATIVE_GOOGLE_INVALID", "Google sign-in could not be verified. Start again from PineVela.")
    static let expired = NativeTransportError("NATIVE_GOOGLE_EXPIRED", "Google sign-in expired. Start again from PineVela.")

    static func random() throws -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { throw NativeTransportError.storage }
        return base64url(Data(bytes))
    }
    static func base64url(_ bytes: Data) -> String {
        bytes.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
    static func challenge(_ verifier: String) -> String { base64url(Data(SHA256.hash(data: Data(verifier.utf8)))) }
    static func object(_ data: Data, fields: Set<String>) throws -> [String: Any] {
        guard data.count <= 1024, let value = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              Set(value.keys) == fields else { throw invalid }
        return value
    }
    static func started(_ data: Data, state: NativeGoogleState, now: Date = Date()) throws -> NativeGoogleChallenge {
        let value = try object(data, fields: ["flowId", "nonce", "serverClientId", "expiresAt"])
        guard let flowID = value["flowId"] as? String, TransportPolicy.matches(flowID, "^[A-Za-z0-9_-]{43}$"),
              let nonce = value["nonce"] as? String, TransportPolicy.matches(nonce, "^[a-f0-9]{64}$"),
              value["serverClientId"] as? String == serverClientID,
              let expiry = value["expiresAt"] as? String, expiry.utf8.count <= 40 else { throw invalid }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let expires = formatter.date(from: expiry), expires > now, expires <= now.addingTimeInterval(305) else { throw expired }
        state.flowID = flowID; state.expires = expires; state.phase = .provider
        return NativeGoogleChallenge(attemptID: state.id, nonce: nonce, serverClientID: serverClientID, expires: expires)
    }
    static func completed(_ data: Data) throws -> NativeGoogleResult {
        let value = try object(data, fields: ["authenticated", "redirectTo"])
        guard let authenticated = value["authenticated"] as? NSNumber,
              CFGetTypeID(authenticated) == CFBooleanGetTypeID(), authenticated.boolValue,
              let redirect = value["redirectTo"] as? String, destinations.contains(redirect) else { throw invalid }
        return NativeGoogleResult(redirectTo: redirect)
    }
    static func failure(_ reply: NativeAPIReply) -> NativeTransportError {
        // Never echo provider details, tokens or arbitrary response text to JS.
        let value = reply.body.count <= 1024 ? (try? JSONSerialization.jsonObject(with: reply.body) as? [String: Any]) : nil
        let code = value?["code"] as? String ?? ""
        let messages = [
            "portal_pin_required": "Use your portal email and PIN to sign in to this account.",
            "google_profile_missing": "No PineVela account was found. Use the signup page to create one.",
            "google_primary_closed": "This PineVela account is closed. Use the existing account recovery flow.",
            "account_choice_required": "Use the account form to choose the correct PineVela portal.",
            "account_banned": "This PineVela account cannot sign in. Contact PineVela support.",
            "platform_maintenance": "PineVela is temporarily unavailable. Please try again later.",
            "native_google_expired": "Google sign-in expired. Start again from PineVela.",
            "terms_acceptance_required": "Accept the current Terms before signing up.",
            "terms_version_changed": "The Terms have changed. Review them before signing up."
        ]
        if let message = messages[code] { return NativeTransportError(code, message) }
        if reply.status == 429 { return NativeTransportError("NATIVE_GOOGLE_BUSY", "Google sign-in is busy. Please try again shortly.") }
        if reply.status >= 500 { return NativeTransportError("NATIVE_GOOGLE_UNAVAILABLE", "Google sign-in is temporarily unavailable. Please try again.") }
        return invalid
    }
}
