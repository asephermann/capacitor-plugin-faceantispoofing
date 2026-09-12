// swift-tools-version: 5.9
import PackageDescription

// NOTE: TensorFlow does not publish an official Swift Package, so the
// TensorFlowLite dependency is only wired up through CocoaPods (see
// CapacitorPluginFaceantispoofing.podspec). CocoaPods is therefore the
// supported integration route for iOS; building this target through SwiftPM
// alone will not resolve `import TensorFlowLite`.
let package = Package(
    name: "CapacitorPluginFaceantispoofing",
    platforms: [.iOS(.v15)],
    products: [
        .library(
            name: "CapacitorPluginFaceantispoofing",
            targets: ["FaceAntiSpoofingPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0")
    ],
    targets: [
        .target(
            name: "FaceAntiSpoofingPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm")
            ],
            path: "ios/Sources/FaceAntiSpoofingPlugin",
            // Without this the .tflite files are not bundled at all, and every
            // model lookup fails at runtime.
            resources: [
                .copy("FaceAntiSpoofing.tflite"),
                .copy("pnet.tflite"),
                .copy("rnet.tflite"),
                .copy("onet.tflite")
            ]),
        .testTarget(
            name: "FaceAntiSpoofingPluginTests",
            dependencies: ["FaceAntiSpoofingPlugin"],
            path: "ios/Tests/FaceAntiSpoofingPluginTests")
    ]
)
