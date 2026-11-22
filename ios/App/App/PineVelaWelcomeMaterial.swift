import UIKit
import WebKit

/// Native material behind the existing WebView welcome card. Text, links,
/// geometry and navigation remain in React; this view never receives touches.
@MainActor
final class PineVelaWelcomeMaterial {
    private let container: UIView
    private weak var webView: WKWebView?
    private let artwork = UIView()
    private let image = UIImageView()
    let surface = UIVisualEffectView()
    private(set) var mode = "web"
    private var active = false
    private var theme = "light"

    init(container: UIView, webView: WKWebView) {
        self.container = container; self.webView = webView
        // Use the exact Vite-bundled source artwork; never accept a file path,
        // URL, image bytes or account data from JavaScript.
        if let directory = Bundle.main.resourceURL?.appendingPathComponent("public/assets"),
           let files = try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil),
           let file = files.first(where: { $0.lastPathComponent.hasPrefix("landing-welcome-transparent-") && $0.pathExtension == "png" }) {
            image.image = UIImage(contentsOfFile: file.path)
        }
        artwork.clipsToBounds = true
        artwork.addSubview(image)
        for view in [artwork, surface] {
            view.isUserInteractionEnabled = false; view.accessibilityElementsHidden = true
            container.insertSubview(view, belowSubview: webView); view.isHidden = true
        }
        surface.layer.cornerRadius = 28
        surface.layer.cornerCurve = .continuous
        surface.clipsToBounds = true
    }
    func updateTheme(_ theme: String) {
        self.theme = theme
        if active { configureAccessibility() }
    }
    func configureAccessibility(reducedTransparency: Bool = UIAccessibility.isReduceTransparencyEnabled,
                                increasedContrast: Bool = UIAccessibility.isDarkerSystemColorsEnabled) {
        let canvas: UIColor = theme == "dark" ? UIColor(red: 0, green: 29.0 / 255.0, blue: 61.0 / 255.0, alpha: 1) : .white
        surface.contentView.backgroundColor = .clear
        if reducedTransparency || increasedContrast {
            surface.effect = nil; surface.backgroundColor = canvas; mode = "solid"
        } else if #available(iOS 26.0, *) {
            let glass = UIGlassEffect(style: .regular)
            glass.isInteractive = false
            glass.tintColor = canvas.withAlphaComponent(theme == "dark" ? 0.55 : 0.28)
            surface.effect = glass; surface.backgroundColor = .clear; mode = "liquid-glass"
        } else {
            surface.effect = UIBlurEffect(style: .systemMaterial)
            surface.backgroundColor = .clear
            surface.contentView.backgroundColor = canvas.withAlphaComponent(theme == "dark" ? 0.65 : 0.50)
            mode = "blur"
        }
    }
    func hide() -> String {
        active = false; mode = "web"; artwork.isHidden = true; surface.isHidden = true
        webView?.backgroundColor = container.backgroundColor
        webView?.scrollView.backgroundColor = container.backgroundColor
        return mode
    }
    func apply(viewport: CGSize, panel: CGRect, artwork frame: CGRect) -> String {
        guard let webView = webView, image.image != nil, viewport.width > 0, viewport.height > 0 else { return hide() }
        // WebKit's contained viewport may exclude native safe areas. Only hand
        // over when its measured dimensions map exactly to a known native rect.
        let contained = webView.bounds.inset(by: webView.scrollView.adjustedContentInset)
        guard let area = [contained, webView.bounds].first(where: { abs($0.width - viewport.width) < 2 && abs($0.height - viewport.height) < 2 }) else { return hide() }
        let offset = webView.convert(area.origin, to: container)
        func mapped(_ rect: CGRect) -> CGRect { rect.offsetBy(dx: offset.x, dy: offset.y) }
        guard panel.width >= 160, panel.height >= 100, panel.intersects(CGRect(origin: .zero, size: viewport)) else { return hide() }
        artwork.frame = mapped(frame)
        if let bitmap = image.image {
            let scale = max(frame.width / bitmap.size.width, frame.height / bitmap.size.height)
            let size = CGSize(width: bitmap.size.width * scale, height: bitmap.size.height * scale)
            // Match CSS object-fit: cover; object-position: 38% top.
            image.frame = CGRect(x: (frame.width - size.width) * 0.38, y: 0, width: size.width, height: size.height)
        }
        surface.frame = mapped(panel)
        active = true; configureAccessibility()
        artwork.isHidden = false; surface.isHidden = false
        webView.backgroundColor = .clear; webView.scrollView.backgroundColor = .clear
        return mode
    }
}
