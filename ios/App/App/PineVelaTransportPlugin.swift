import Capacitor
import UIKit
import PineVelaNativeCore
import GoogleSignIn

@objc(PineVelaTransportPlugin)
public final class PineVelaTransportPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PineVelaTransportPlugin"
    public let jsName = "PineVelaTransport"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "beginAuth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resumeAuth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pushInstallation", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPushEnabled", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openExternal", returnType: CAPPluginReturnPromise)
    ]
    private let client: Result<NativeTransportClient, Error>
    private let pushStore = PushInstallationStore()
    private var googleBusy = false
    private static var googleProviderActive = false

    static func isGoogleReturn(_ url: URL) -> Bool { url.scheme == NativeGooglePolicy.callbackScheme }
    static func handleGoogleReturn(_ url: URL) -> Bool {
        guard googleProviderActive, isGoogleReturn(url), url.user == nil, url.password == nil,
              url.absoluteString.utf8.count <= 16384 else { return false }
        return GIDSignIn.sharedInstance.handle(url)
    }
    init(client: Result<NativeTransportClient, Error>) { self.client = client; super.init() }

    @objc func request(_ call: CAPPluginCall) {
        do {
            let headers = call.getObject("headers") ?? [:]
            guard let typedHeaders = headers as? [String: String],
                  let id = call.getString("requestId"), let path = call.getString("path") else {
                call.reject("Invalid native API request.", "INVALID_REQUEST"); return
            }
            let request = try NativeAPIRequest(id: id, path: path, method: call.getString("method") ?? "GET",
                                               headers: typedHeaders, bodyBase64: call.getString("bodyBase64") ?? "")
            try client.get().submit(request) { result in
                switch result {
                case .success(let reply): call.resolve(["status": reply.status, "headers": reply.headers, "bodyBase64": reply.body.base64EncodedString()])
                case .failure(let error): call.reject(error.localizedDescription, error.code)
                }
            }
        } catch let error as NativeTransportError { call.reject(error.localizedDescription, error.code) }
        catch { call.reject("Secure session storage is unavailable. Close and reopen PineVela.", "SECURE_STORAGE_UNAVAILABLE") }
    }
    @objc func cancel(_ call: CAPPluginCall) {
        if let id = call.getString("requestId"), let client = try? client.get() { client.cancel(id) }
        call.resolve()
    }
    @objc func pushInstallation(_ call: CAPPluginCall) {
        do {
            guard let environment = Bundle.main.object(forInfoDictionaryKey: "PineVelaAPNsEnvironment") as? String,
                  ["development", "production"].contains(environment) else {
                call.reject("iPhone notifications are not configured.", "PUSH_NOT_CONFIGURED"); return
            }
            let state = try pushStore.state(create: call.getBool("create") ?? false)
            var result: [String: Any] = ["environment": environment, "installation": NSNull()]
            if let state = state { result["installation"] = ["id": state.id, "secret": state.secret, "enabled": state.enabled] }
            call.resolve(result)
        } catch { call.reject("Secure notification storage is unavailable. Close and reopen PineVela.", "SECURE_STORAGE_UNAVAILABLE") }
    }
    @objc func setPushEnabled(_ call: CAPPluginCall) {
        guard let enabled = call.getBool("enabled") else { call.reject("Invalid notification preference.", "INVALID_REQUEST"); return }
        do { _ = try pushStore.setEnabled(enabled); call.resolve() }
        catch { call.reject("Secure notification storage is unavailable. Close and reopen PineVela.", "SECURE_STORAGE_UNAVAILABLE") }
    }
    @objc func beginAuth(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.beginGoogle(call) }
    }
    private func beginGoogle(_ call: CAPPluginCall) {
        guard let mode = call.getString("mode"), ["login", "signup"].contains(mode), call.getString("provider") == "google" else {
            call.reject("Use the account form to sign in.", "INVALID_REQUEST"); return
        }
        var termsVersion: String?
        if mode == "signup" {
            guard let terms = call.getObject("termsAcceptance"), Set(terms.keys) == ["accepted", "version"],
                  terms["accepted"] as? Bool == true, let version = terms["version"] as? String else {
                call.reject("Accept the current Terms before signing up.", "TERMS_REQUIRED"); return
            }
            termsVersion = version
        } else if call.getObject("termsAcceptance") != nil {
            call.reject("Invalid sign-in request.", "INVALID_REQUEST"); return
        }
        guard !googleBusy, !Self.googleProviderActive else {
            call.reject("Finish or cancel the current Google sign-in first.", "BUSY"); return
        }
        guard Bundle.main.object(forInfoDictionaryKey: "GIDClientID") as? String == NativeGooglePolicy.iosClientID,
              Bundle.main.object(forInfoDictionaryKey: "GIDServerClientID") as? String == NativeGooglePolicy.serverClientID,
              let presenter = bridge?.viewController, presenter.viewIfLoaded?.window != nil else {
            call.reject("Google sign-in is unavailable. Close and reopen PineVela.", "GOOGLE_NOT_CONFIGURED"); return
        }
        do {
            let transport = try client.get()
            googleBusy = true
            transport.beginGoogle(mode: mode, termsVersion: termsVersion) { result in
                DispatchQueue.main.async {
                    switch result {
                    case .failure(let error): self.googleBusy = false; call.reject(error.localizedDescription, error.code)
                    case .success(let challenge):
                        GIDSignIn.sharedInstance.signOut()
                        GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: NativeGooglePolicy.iosClientID, serverClientID: challenge.serverClientID)
                        Self.googleProviderActive = true
                        GIDSignIn.sharedInstance.signIn(withPresenting: presenter, hint: nil, additionalScopes: nil, nonce: challenge.nonce) { result, error in
                            Self.googleProviderActive = false
                            let token = result?.user.idToken?.tokenString
                            // PineVela's private session owns restoration. Do
                            // not retain a second Google refresh session or
                            // restore cached Google tokens on app launch.
                            GIDSignIn.sharedInstance.signOut()
                            guard error == nil, let token = token else {
                                transport.cancelGoogle(challenge) {
                                    DispatchQueue.main.async {
                                        self.googleBusy = false
                                        let cancelled = (error as NSError?)?.domain == kGIDSignInErrorDomain && (error as NSError?)?.code == -5
                                        call.reject(cancelled ? "Google sign-in was cancelled." : "Google sign-in could not finish. Please try again.", cancelled ? "CANCELLED" : "GOOGLE_SIGN_IN_FAILED")
                                    }
                                }
                                return
                            }
                            transport.completeGoogle(challenge, idToken: token) { completion in
                                DispatchQueue.main.async {
                                    self.googleBusy = false
                                    switch completion {
                                    case .failure(let error): call.reject(error.localizedDescription, error.code)
                                    case .success(let verified):
                                        // Only the private transport can reach
                                        // this point after validating the full
                                        // server reply and saving both cookies.
                                        self.notifyListeners("authComplete", data: ["redirectTo": verified.redirectTo], retainUntilConsumed: true)
                                        call.resolve(["pending": false, "authenticated": true, "redirectTo": verified.redirectTo])
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } catch { call.reject("Secure session storage is unavailable. Close and reopen PineVela.", "SECURE_STORAGE_UNAVAILABLE") }
    }
    @objc func resumeAuth(_ call: CAPPluginCall) { status(call, acknowledge: call.getBool("acknowledge") ?? false) }
    @objc func getStatus(_ call: CAPPluginCall) { status(call, acknowledge: false) }
    private func status(_ call: CAPPluginCall, acknowledge: Bool) {
        do {
            try client.get().googleStatus(acknowledge: acknowledge) { result in
                switch result {
                case .success(let pending): call.resolve(["pending": pending])
                case .failure(let error): call.reject(error.localizedDescription, error.code)
                }
            }
        } catch { call.reject("Secure session storage is unavailable. Close and reopen PineVela.", "SECURE_STORAGE_UNAVAILABLE") }
    }
    @objc func openExternal(_ call: CAPPluginCall) {
        guard let value = call.getString("url"), let url = TransportPolicy.externalURL(value) else {
            call.reject("Invalid external link.", "INVALID_REQUEST"); return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened { call.resolve() } else { call.reject("Unable to open this link on your device.", "LINK_UNAVAILABLE") }
            }
        }
    }
}
