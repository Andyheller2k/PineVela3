import Capacitor
import UIKit
import WebKit
import PineVelaNativeCore

/// WK message handlers are visible to subframes even when the injected JS is
/// main-frame-only. Check the actual frame before forwarding any bridge call.
final class PineVelaBridgeGate: NSObject, WKScriptMessageHandler {
    private weak var destination: WKScriptMessageHandler?
    init(destination: WKScriptMessageHandler) { self.destination = destination }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        let frame = message.frameInfo
        guard frame.isMainFrame, frame.securityOrigin.protocol == "capacitor",
              frame.securityOrigin.host == "localhost", frame.securityOrigin.port == 0,
              let url = frame.request.url, TransportPolicy.localDocument(url),
              !url.path.hasPrefix("/api/"), !url.path.hasPrefix("/_capacitor_"),
              let body = message.body as? [String: Any], body["type"] as? String == "message",
              let plugin = body["pluginId"] as? String,
              ["PineVelaTransport", "PineVelaAppearance", "SystemBars", "PushNotifications"].contains(plugin) else { return }
        destination?.userContentController(userContentController, didReceive: message)
    }
}

/// Keep bundled assets on Capacitor's handler. The sole authenticated resource
/// channel is a validated, bounded image GET. API documents and the generic
/// Capacitor HTTP proxy can never execute at the privileged local origin.
final class PineVelaAssetHandler: NSObject, WKURLSchemeHandler {
    private let bundled: WKURLSchemeHandler
    private let client: Result<NativeTransportClient, Error>
    private var media = [ObjectIdentifier: String]()
    init(bundled: WKURLSchemeHandler, client: Result<NativeTransportClient, Error>) { self.bundled = bundled; self.client = client }
    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url, TransportPolicy.localDocument(url),
              !url.path.hasPrefix("/_capacitor_") else { deny(urlSchemeTask); return }
        guard url.path.hasPrefix("/api/") else { bundled.webView(webView, start: urlSchemeTask); return }
        let path = url.path + (url.query.map { "?" + $0 } ?? "")
        guard urlSchemeTask.request.httpMethod == "GET", url.fragment == nil, TransportPolicy.isMedia(path),
              let main = urlSchemeTask.request.mainDocumentURL, TransportPolicy.localDocument(main),
              let request = try? NativeAPIRequest(id: UUID().uuidString, path: path), let transport = try? client.get() else { deny(urlSchemeTask); return }
        let key = ObjectIdentifier(urlSchemeTask as AnyObject)
        media[key] = request.id
        transport.submit(request) { [weak self] result in
            DispatchQueue.main.async {
                guard let self = self, self.media.removeValue(forKey: key) != nil else { return }
                guard case .success(let reply) = result, reply.status == 200,
                      ["image/png", "image/webp"].contains(reply.headers["content-type"] ?? ""),
                      reply.body.count <= TransportPolicy.mediaLimit else { self.deny(urlSchemeTask); return }
                let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: [
                    "Content-Type": reply.headers["content-type"]!, "Cache-Control": "private, no-store",
                    "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'"
                ])!
                urlSchemeTask.didReceive(response); urlSchemeTask.didReceive(reply.body); urlSchemeTask.didFinish()
            }
        }
    }
    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        let key = ObjectIdentifier(urlSchemeTask as AnyObject)
        if let id = media.removeValue(forKey: key) { (try? client.get())?.cancel(id) }
        else if let url = urlSchemeTask.request.url, !url.path.hasPrefix("/api/") { bundled.webView(webView, stop: urlSchemeTask) }
    }
    private func deny(_ task: WKURLSchemeTask) { task.didFailWithError(URLError(.noPermissionsToReadFile)) }
}

/// Forward normal WebKit lifecycle events to Capacitor while owning navigation
/// and permission decisions. No remote document may replace the bundled app.
final class PineVelaNavigationGate: NSObject, WKNavigationDelegate {
    private let destination: WKNavigationDelegate
    init(destination: WKNavigationDelegate) { self.destination = destination }
    override func responds(to selector: Selector!) -> Bool { super.responds(to: selector) || destination.responds(to: selector) }
    override func forwardingTarget(for selector: Selector!) -> Any? { destination.responds(to: selector) ? destination : super.forwardingTarget(for: selector) }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        let main = navigationAction.targetFrame == nil || navigationAction.targetFrame?.isMainFrame == true
        if TransportPolicy.localDocument(url) && !url.path.hasPrefix("/api/") && !url.path.hasPrefix("/_capacitor_") { decisionHandler(.allow); return }
        if !main && TransportPolicy.captchaFrame(url) { decisionHandler(.allow); return }
        decisionHandler(.cancel)
        if main && navigationAction.navigationType == .linkActivated, let external = TransportPolicy.externalURL(url.absoluteString) {
            UIApplication.shared.open(external, options: [:])
        }
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard let url = navigationResponse.response.url else { decisionHandler(.cancel); return }
        if navigationResponse.isForMainFrame { decisionHandler(TransportPolicy.localDocument(url) ? .allow : .cancel) }
        else { decisionHandler(TransportPolicy.localDocument(url) || TransportPolicy.captchaFrame(url) ? .allow : .cancel) }
    }
}
