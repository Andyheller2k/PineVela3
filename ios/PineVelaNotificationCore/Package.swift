// swift-tools-version: 5.7
import PackageDescription

let package = Package(
    name: "PineVelaNotificationCore",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "PineVelaNotificationCore", targets: ["PineVelaNotificationCore"])],
    targets: [
        .target(name: "PineVelaNotificationCore"),
        .testTarget(name: "PineVelaNotificationCoreTests", dependencies: ["PineVelaNotificationCore"])
    ]
)
