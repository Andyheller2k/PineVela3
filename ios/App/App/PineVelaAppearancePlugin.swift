import UIKit
import Capacitor
import PineVelaNativeCore

@objc(PineVelaAppearancePlugin)
public final class PineVelaAppearancePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PineVelaAppearancePlugin"
    public let jsName = "PineVelaAppearance"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getWelcomeSeen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWelcomeSeen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setAppearance", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWelcomeMaterial", returnType: CAPPluginReturnPromise)
    ]
    private var observers: [NSObjectProtocol] = []
    private let welcomePreferences = WelcomePreferenceStore()

    @objc func getWelcomeSeen(_ call: CAPPluginCall) {
        welcomePreference(call, mark: false)
    }

    @objc func setWelcomeSeen(_ call: CAPPluginCall) {
        welcomePreference(call, mark: true)
    }

    private func welcomePreference(_ call: CAPPluginCall, mark: Bool) {
        guard let accountID = call.getString("accountId") else {
            call.reject("Invalid welcome preference.", "INVALID_PREFERENCE"); return
        }
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { call.reject("Welcome preference is unavailable.", "PREFERENCE_UNAVAILABLE"); return }
            do {
                if mark { try self.welcomePreferences.markSeen(accountID: accountID); call.resolve() }
                else { call.resolve(["seen": try self.welcomePreferences.seen(accountID: accountID)]) }
            } catch { call.reject("Invalid welcome preference.", "INVALID_PREFERENCE") }
        }
    }

    public override func load() {
        let notifications: [Notification.Name] = [
            UIAccessibility.reduceTransparencyStatusDidChangeNotification,
            UIAccessibility.reduceMotionStatusDidChangeNotification,
            UIAccessibility.darkerSystemColorsStatusDidChangeNotification
        ]
        for name in notifications {
            observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                guard let self = self else { return }
                (self.bridge?.viewController as? PineVelaViewController)?.welcomeMaterial?.configureAccessibility()
                self.notifyListeners("accessibilityChanged", data: self.accessibilityState())
            })
        }
    }

    deinit {
        for observer in observers { NotificationCenter.default.removeObserver(observer) }
    }

    @objc func setAppearance(_ call: CAPPluginCall) {
        guard let theme = call.getString("theme"), ["light", "dark"].contains(theme),
              let preference = call.getString("preference"), ["system", "light", "dark"].contains(preference),
              call.getBool("bottomNavigation") != nil else {
            call.reject("Invalid application appearance.", "INVALID_APPEARANCE")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let controller = self.bridge?.viewController as? PineVelaViewController else {
                call.reject("Application appearance is unavailable.", "APPEARANCE_UNAVAILABLE")
                return
            }
            // This preference contains no account data or session credentials.
            UserDefaults.standard.set(preference, forKey: PineVelaViewController.appearancePreferenceKey)
            controller.applyAppearance(theme: theme, preference: preference)
            call.resolve(self.accessibilityState())
        }
    }

    @objc func setWelcomeMaterial(_ call: CAPPluginCall) {
        guard let visible = call.getBool("visible") else { call.reject("Invalid material geometry.", "INVALID_APPEARANCE"); return }
        func number(_ value: Any?) -> CGFloat? {
            guard let value = value as? NSNumber, value.doubleValue.isFinite, abs(value.doubleValue) <= 20000 else { return nil }
            return CGFloat(value.doubleValue)
        }
        func rect(_ value: JSObject?) -> CGRect? {
            guard let value = value, value.count == 4, let x = number(value["x"]), let y = number(value["y"]),
                  let width = number(value["width"]), let height = number(value["height"]),
                  width > 0, height > 0, width <= 10000, height <= 10000 else { return nil }
            return CGRect(x: x, y: y, width: width, height: height)
        }
        let width = number(call.options["viewportWidth"]), height = number(call.options["viewportHeight"])
        let panel = rect(call.getObject("panel")), artwork = rect(call.getObject("artwork"))
        guard !visible || (width != nil && height != nil && panel != nil && artwork != nil) else { call.reject("Invalid material geometry.", "INVALID_APPEARANCE"); return }
        DispatchQueue.main.async { [weak self] in
            guard let material = (self?.bridge?.viewController as? PineVelaViewController)?.welcomeMaterial else { call.resolve(["mode": "web"]); return }
            let mode = visible ? material.apply(viewport: CGSize(width: width!, height: height!), panel: panel!, artwork: artwork!) : material.hide()
            call.resolve(["mode": mode])
        }
    }

    private func accessibilityState() -> JSObject {
        return [
            "reducedTransparency": UIAccessibility.isReduceTransparencyEnabled,
            "reducedMotion": UIAccessibility.isReduceMotionEnabled,
            "increasedContrast": UIAccessibility.isDarkerSystemColorsEnabled
        ]
    }
}
