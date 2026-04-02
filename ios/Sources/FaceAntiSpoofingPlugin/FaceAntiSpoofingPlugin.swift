import Foundation
import Capacitor

/**
 * Please read the Capacitor iOS Plugin Development Guide
 * here: https://capacitorjs.com/docs/plugins/ios
 */
@objc(FaceAntiSpoofingPlugin)
public class FaceAntiSpoofingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FaceAntiSpoofingPlugin"
    public let jsName = "FaceAntiSpoofing"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "echo", returnType: CAPPluginReturnPromise)
    ]
    private let implementation = FaceAntiSpoofing()

    @objc func echo(_ call: CAPPluginCall) {
        let value = call.getString("value") ?? ""
        call.resolve([
            "value": implementation.echo(value)
        ])
    }
}
