// swift-tools-version: 5.7
import PackageDescription

let package = Package(
    name: "PineVelaNativeCore",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "PineVelaNativeCore", targets: ["PineVelaNativeCore"])],
    targets: [
        .target(name: "PineVelaNativeCore"),
        .testTarget(name: "PineVelaNativeCoreTests", dependencies: ["PineVelaNativeCore"])
    ]
)
