import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = PineVelaViewController()
        window?.makeKeyAndVisible()

        // A cold OAuth URL cannot reconstruct an unfinished native proof.
        // Never forward Google return codes into Capacitor/JavaScript.
        if connectionOptions.urlContexts.contains(where: { PineVelaTransportPlugin.isGoogleReturn($0.url) }) {
            NotificationCenter.default.post(name: .capacitorSceneWillConnect, object: scene)
            let remaining = connectionOptions.urlContexts.filter { !PineVelaTransportPlugin.isGoogleReturn($0.url) }
            var observer: NSObjectProtocol?
            observer = NotificationCenter.default.addObserver(forName: .capacitorViewDidAppear, object: nil, queue: .main) { _ in
                if let observer = observer { NotificationCenter.default.removeObserver(observer) }
                if !remaining.isEmpty { SceneDelegateProxy.shared.scene(scene, openURLContexts: remaining) }
                for activity in connectionOptions.userActivities { SceneDelegateProxy.shared.scene(scene, continue: activity) }
            }
        } else {
            SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        let remaining = URLContexts.filter { context in
            guard PineVelaTransportPlugin.isGoogleReturn(context.url) else { return true }
            _ = PineVelaTransportPlugin.handleGoogleReturn(context.url)
            return false
        }
        if !remaining.isEmpty { SceneDelegateProxy.shared.scene(scene, openURLContexts: remaining) }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
