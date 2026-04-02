import Foundation
import Capacitor
import UIKit

/**
 * Face Anti-Spoofing Plugin for Capacitor
 * Provides passive liveness detection using TensorFlow Lite
 */
@objc(FaceAntiSpoofingPlugin)
public class FaceAntiSpoofingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FaceAntiSpoofingPlugin"
    public let jsName = "FaceAntiSpoofing"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "detect", returnType: CAPPluginReturnPromise)
    ]

    private var faceAntiSpoofing: FaceAntiSpoofing?
    private var mtcnn: MTCNN?

    override public func load() {
        do {
            faceAntiSpoofing = try FaceAntiSpoofing()
            mtcnn = try MTCNN()
            print("[FaceAntiSpoofing] Models loaded successfully")
        } catch {
            print("[FaceAntiSpoofing] Failed to load models: \(error)")
        }
    }

    @objc func detect(_ call: CAPPluginCall) {
        guard let image = call.getString("image"), !image.isEmpty else {
            call.reject("Image data is required")
            return
        }

        guard let fas = faceAntiSpoofing, let mtcnn = mtcnn else {
            call.reject("Models not loaded. Please ensure the plugin is properly initialized.")
            return
        }

        do {
            guard let uiImage = decodeImage(from: image) else {
                call.reject("Failed to decode image")
                return
            }

            let result = performAntiSpoofing(on: uiImage, fas: fas, mtcnn: mtcnn)
            call.resolve(resultToJSObject(result))
        } catch {
            call.reject("Error during detection: \(error.localizedDescription)")
        }
    }

    private func decodeImage(from imageData: String) -> UIImage? {
        // Check if it's a base64 string with data URI prefix
        if imageData.hasPrefix("data:image/") {
            if let commaIndex = imageData.range(of: ",")?.upperBound {
                let base64String = String(imageData[commaIndex...])
                if let imageData = Data(base64Encoded: base64String) {
                    return UIImage(data: imageData)
                }
            }
        } else if imageData.hasPrefix("file://") {
            let filePath = String(imageData.dropFirst(7))
            let url = URL(fileURLWithPath: filePath)
            if let imageData = try? Data(contentsOf: url) {
                return UIImage(data: imageData)
            }
        } else {
            // Try as raw base64
            if let imageData = Data(base64Encoded: imageData) {
                return UIImage(data: imageData)
            }
        }
        return nil
    }

    private func performAntiSpoofing(on image: UIImage, fas: FaceAntiSpoofing, mtcnn: MTCNN) -> DetectionResult {
        var result = DetectionResult()

        let boxes = mtcnn.detectFaces(image: image, minFaceSize: image.size.width / 8)

        if boxes.isEmpty {
            result.error = true
            result.message = "No faces detected"
            return result
        }

        guard let box1 = boxes.first else {
            result.error = true
            result.message = "No faces detected"
            return result
        }

        let alignedImage = Align.faceAlign(image: image, landmark: box1.landmark)
        let boxes2 = mtcnn.detectFaces(image: alignedImage, minFaceSize: alignedImage.size.width / 8)

        if boxes2.isEmpty {
            result.error = true
            result.message = "No faces detected"
            return result
        }

        guard let box2 = boxes2.first else {
            result.error = true
            result.message = "No faces detected"
            return result
        }

        var box = box2
        box.toSquareShape()
        box.limitSquare(w: Int(alignedImage.size.width), h: Int(alignedImage.size.height))

        let rect = box.transform2Rect()
        guard let croppedImage = Tools.cropImage(image: alignedImage, toRect: rect) else {
            result.error = true
            result.message = "Failed to crop image"
            return result
        }

        let laplace = fas.laplacian(image: croppedImage)

        if laplace < FaceAntiSpoofing.laplacianThreshold {
            result.error = false
            result.score = "\(laplace)"
            result.threshold = "\(FaceAntiSpoofing.laplacianThreshold)"
            result.liveness = false
            result.message = ""
        } else {
            let score = fas.antiSpoofing(image: croppedImage)
            if score < FaceAntiSpoofing.threshold {
                result.error = false
                result.score = "\(score)"
                result.threshold = "\(FaceAntiSpoofing.threshold)"
                result.liveness = true
                result.message = ""
            } else {
                result.error = false
                result.score = "\(score)"
                result.threshold = "\(FaceAntiSpoofing.threshold)"
                result.liveness = false
                result.message = "Sorry, we can't find a face or indicate that the photo is real."
            }
        }

        return result
    }

    private func resultToJSObject(_ result: DetectionResult) -> [String: Any] {
        return [
            "error": result.error,
            "liveness": result.liveness,
            "score": result.score,
            "threshold": result.threshold,
            "message": result.message
        ]
    }

    private struct DetectionResult {
        var error = false
        var liveness = false
        var score = "0"
        var threshold = "0"
        var message = ""
    }
}
