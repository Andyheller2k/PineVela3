import UIKit
import Capacitor
import WebKit
import PineVelaNativeCore

final class PineVelaViewController: CAPBridgeViewController {
    static let appearancePreferenceKey = "pinevela.appearance.preference"

    private let secureTransport: Result<NativeTransportClient, Error> = Result { try NativeTransportClient.live() }
    private var messageGate: PineVelaBridgeGate?
    private var navigationGate: PineVelaNavigationGate?
    private var assetGate: PineVelaAssetHandler?
    private(set) var welcomeMaterial: PineVelaWelcomeMaterial?

    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let configuration = super.webViewConfiguration(for: instanceConfiguration)
        configuration.websiteDataStore = .nonPersistent()
        return configuration
    }
    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        guard let bundled = configuration.urlSchemeHandler(forURLScheme: "capacitor") else {
            preconditionFailure("The bundled application scheme handler is unavailable.")
        }
        // Capacitor has already registered its handler. WebKit rejects replacing
        // it, even after setting nil. Build a fresh configuration with the same
        // public settings and register our protected wrapper exactly once.
        let isolated = WKWebViewConfiguration()
        isolated.processPool = configuration.processPool
        isolated.preferences = configuration.preferences
        isolated.userContentController = configuration.userContentController
        isolated.websiteDataStore = configuration.websiteDataStore
        isolated.defaultWebpagePreferences = configuration.defaultWebpagePreferences
        isolated.applicationNameForUserAgent = configuration.applicationNameForUserAgent
        isolated.allowsInlineMediaPlayback = configuration.allowsInlineMediaPlayback
        isolated.allowsAirPlayForMediaPlayback = configuration.allowsAirPlayForMediaPlayback
        isolated.allowsPictureInPictureMediaPlayback = configuration.allowsPictureInPictureMediaPlayback
        isolated.mediaTypesRequiringUserActionForPlayback = configuration.mediaTypesRequiringUserActionForPlayback
        isolated.suppressesIncrementalRendering = configuration.suppressesIncrementalRendering
        isolated.ignoresViewportScaleLimits = configuration.ignoresViewportScaleLimits
        isolated.selectionGranularity = configuration.selectionGranularity
        isolated.dataDetectorTypes = configuration.dataDetectorTypes
        isolated.limitsNavigationsToAppBoundDomains = configuration.limitsNavigationsToAppBoundDomains
        isolated.upgradeKnownHostsToHTTPS = configuration.upgradeKnownHostsToHTTPS
        let gate = PineVelaAssetHandler(bundled: bundled, client: secureTransport)
        isolated.setURLSchemeHandler(gate, forURLScheme: "capacitor")
        assetGate = gate
        let webView = super.webView(with: frame, configuration: isolated)
        webView.isOpaque = false
        return webView
    }
    override func capacitorDidLoad() {
        if let webView = webView {
            let container = UIView(frame: webView.frame)
            webView.removeFromSuperview()
            view = container
            webView.translatesAutoresizingMaskIntoConstraints = false
            // Keep the entire document between UIKit's system safe areas.
            // SystemBars' insetsHandling option is Android-only in Capacitor
            // 8.5; stacking scroll insets here would apply the inset twice.
            webView.scrollView.contentInsetAdjustmentBehavior = .never
            container.addSubview(webView)
            let safe = container.safeAreaLayoutGuide
            NSLayoutConstraint.activate([
                webView.topAnchor.constraint(equalTo: safe.topAnchor),
                webView.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
                webView.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
                webView.trailingAnchor.constraint(equalTo: safe.trailingAnchor)
            ])
            welcomeMaterial = PineVelaWelcomeMaterial(container: container, webView: webView)
        }
        if let bridge = bridge as? CapacitorBridge, let webView = webView {
            let gate = PineVelaBridgeGate(destination: bridge.webViewDelegationHandler)
            webView.configuration.userContentController.removeScriptMessageHandler(forName: "bridge")
            webView.configuration.userContentController.add(gate, name: "bridge")
            messageGate = gate
            if let original = webView.navigationDelegate {
                let navigation = PineVelaNavigationGate(destination: original)
                webView.navigationDelegate = navigation
                navigationGate = navigation
            }
        }
        bridge?.registerPluginInstance(PineVelaTransportPlugin(client: secureTransport))
        bridge?.registerPluginInstance(PineVelaAppearancePlugin())
        let saved = UserDefaults.standard.string(forKey: Self.appearancePreferenceKey) ?? "system"
        let preference = ["system", "light", "dark"].contains(saved) ? saved : "system"
        // The WebView is ephemeral. Restore only this validated, non-secret
        // appearance choice before the bundled app initializes its providers.
        webView?.configuration.userContentController.addUserScript(WKUserScript(
            source: "window.__pinevelaAppearancePreference = '\(preference)';",
            injectionTime: .atDocumentStart, forMainFrameOnly: true
        ))
        let dark = preference == "dark" || (preference == "system" && traitCollection.userInterfaceStyle == .dark)
        applyAppearance(theme: dark ? "dark" : "light", preference: preference)
    }

    deinit { (try? secureTransport.get())?.shutdown() }

    func applyAppearance(theme: String, preference: String) {
        overrideUserInterfaceStyle = preference == "system" ? .unspecified : (preference == "dark" ? .dark : .light)
        let canvas = theme == "dark" ? UIColor(red: 0, green: 29.0 / 255.0, blue: 61.0 / 255.0, alpha: 1) : .white
        view.backgroundColor = canvas
        welcomeMaterial?.updateTheme(theme)
        let webCanvas: UIColor = welcomeMaterial?.mode != "web" && welcomeMaterial != nil ? .clear : canvas
        webView?.backgroundColor = webCanvas
        webView?.scrollView.backgroundColor = webCanvas
        setStatusBarStyle(theme == "dark" ? .lightContent : .darkContent)
        // Container constraints own system safe areas; WebKit owns keyboard behavior.
    }
}
