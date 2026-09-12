import Foundation
import Capacitor
import UIKit

/**
 * Face Anti-Spoofing Plugin for Capacitor
 * Provides passive liveness detection using TensorFlow Lite.
 */
@objc(FaceAntiSpoofingPlugin)
public class FaceAntiSpoofingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FaceAntiSpoofingPlugin"
    public let jsName = "FaceAntiSpoofing"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "detect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise)
    ]

    private var faceAntiSpoofing: FaceAntiSpoofing?
    private var mtcnn: MTCNN?

    /// Why the last load attempt failed, surfaced to JS instead of only printed.
    private var loadError: String?

    override public func load() {
        _ = loadModels()
    }

    /// Loads both models, keeping the failure reason. Safe to call again: a
    /// failed load leaves the properties nil so the next detect() can retry.
    @discardableResult
    private func loadModels() -> Bool {
        if faceAntiSpoofing != nil && mtcnn != nil {
            return true
        }
        do {
            faceAntiSpoofing = try FaceAntiSpoofing()
            mtcnn = try MTCNN()
            loadError = nil
            return true
        } catch {
            faceAntiSpoofing = nil
            mtcnn = nil
            loadError = error.localizedDescription
            CAPLog.print("[FaceAntiSpoofing] Failed to load models: \(error)")
            return false
        }
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        let ok = loadModels()
        call.resolve([
            "available": ok,
            "message": ok ? "" : "Failed to load models: \(loadError ?? "unknown error")"
        ])
    }

    @objc func detect(_ call: CAPPluginCall) {
        guard let image = call.getString("image"), !image.isEmpty else {
            call.reject("Image data is required")
            return
        }

        guard loadModels(), let fas = faceAntiSpoofing, let mtcnn = mtcnn else {
            call.reject("Models not loaded: \(loadError ?? "unknown error")")
            return
        }

        let threshold = Float(call.getDouble("threshold") ?? Double(FaceAntiSpoofing.threshold))
        let laplacianThreshold = call.getInt("laplacianThreshold") ?? FaceAntiSpoofing.laplacianThreshold
        let rejectMultipleFaces = call.getBool("rejectMultipleFaces") ?? false

        guard let uiImage = decodeImage(from: image) else {
            call.reject("Failed to decode image")
            return
        }

        do {
            let result = try performAntiSpoofing(
                on: uiImage,
                fas: fas,
                mtcnn: mtcnn,
                threshold: threshold,
                laplacianThreshold: laplacianThreshold,
                rejectMultipleFaces: rejectMultipleFaces
            )
            call.resolve(result.toDictionary())
        } catch {
            call.reject("Error during detection: \(error.localizedDescription)")
        }
    }

    private func decodeImage(from imageData: String) -> UIImage? {
        var image: UIImage?

        if imageData.hasPrefix("data:image/") {
            if let commaIndex = imageData.range(of: ",")?.upperBound,
               let decoded = Data(base64Encoded: String(imageData[commaIndex...])) {
                image = UIImage(data: decoded)
            }
        } else if imageData.hasPrefix("file://") {
            let url = URL(fileURLWithPath: URL(string: imageData)?.path ?? String(imageData.dropFirst(7)))
            if let decoded = try? Data(contentsOf: url) {
                image = UIImage(data: decoded)
            }
        } else if imageData.hasPrefix("/") {
            // Absolute paths were Android-only; accepted here too so the same
            // JS works on both platforms.
            if let decoded = try? Data(contentsOf: URL(fileURLWithPath: imageData)) {
                image = UIImage(data: decoded)
            }
        } else if let decoded = Data(base64Encoded: imageData) {
            image = UIImage(data: decoded)
        }

        // Everything downstream works in pixel coordinates, so normalise any
        // orientation metadata away up front.
        return image.flatMap(normalizeOrientation)
    }

    private func normalizeOrientation(_ image: UIImage) -> UIImage? {
        guard image.imageOrientation != .up || image.scale != 1.0 else { return image }
        return Tools.scaleImage(
            image: image,
            toSize: CGSize(
                width: image.size.width * image.scale,
                height: image.size.height * image.scale
            )
        )
    }

    private func performAntiSpoofing(
        on image: UIImage,
        fas: FaceAntiSpoofing,
        mtcnn: MTCNN,
        threshold: Float,
        laplacianThreshold: Int,
        rejectMultipleFaces: Bool
    ) throws -> DetectionResult {
        // First pass: find a face so we know how to rotate the image upright.
        let boxes = try mtcnn.detectFaces(image: image, minFaceSize: image.size.width / 8)
        guard let first = bestBox(boxes) else {
            return .noFace()
        }

        // Second pass: rotation moved every landmark, so the box has to be
        // recomputed against the aligned image before cropping.
        let aligned = Align.faceAlign(image: image, landmark: first.landmark)
        let alignedBoxes = try mtcnn.detectFaces(image: aligned, minFaceSize: aligned.size.width / 8)
        guard let box = bestBox(alignedBoxes) else {
            return .noFace()
        }
        if rejectMultipleFaces && alignedBoxes.count > 1 {
            return .multipleFaces(alignedBoxes.count)
        }

        let faceCount = alignedBoxes.count
        box.toSquareShape()
        box.limitSquare(w: Int(aligned.size.width), h: Int(aligned.size.height))

        guard let croppedImage = Tools.cropImage(image: aligned, toRect: box.transform2Rect()) else {
            return .outOfFrame(faceCount)
        }

        let laplace = fas.laplacian(image: croppedImage)
        if laplace < laplacianThreshold {
            return .blurry(laplace: laplace, threshold: laplacianThreshold, faceCount: faceCount)
        }

        let score = try fas.antiSpoofing(image: croppedImage)
        return .classified(score: score, threshold: threshold, faceCount: faceCount)
    }

    /// Picks the most confident detection. The array is ordered by the scale
    /// pyramid, not by score, so taking the first element could return a
    /// bystander's face instead of the subject's.
    private func bestBox(_ boxes: [Box]) -> Box? {
        return boxes.max(by: { $0.score < $1.score })
    }

    private struct DetectionResult {
        var error = false
        var liveness = false
        var score: Float = 0
        var threshold: Float = 0
        var message = ""
        var reason = ""
        var faceCount = 0

        static func noFace() -> DetectionResult {
            var r = DetectionResult()
            r.error = true
            r.reason = "no-face"
            r.message = "No faces detected"
            return r
        }

        static func multipleFaces(_ faceCount: Int) -> DetectionResult {
            var r = DetectionResult()
            r.error = true
            r.reason = "multiple-faces"
            r.faceCount = faceCount
            r.message = "Multiple faces detected. Please make sure only one person is in frame."
            return r
        }

        static func outOfFrame(_ faceCount: Int) -> DetectionResult {
            var r = DetectionResult()
            r.error = true
            r.reason = "out-of-frame"
            r.faceCount = faceCount
            r.message = "Face is outside the frame. Please center your face and try again."
            return r
        }

        static func blurry(laplace: Int, threshold: Int, faceCount: Int) -> DetectionResult {
            var r = DetectionResult()
            r.score = Float(laplace)
            r.threshold = Float(threshold)
            r.reason = "blurry"
            r.faceCount = faceCount
            r.message = "Image is too blurry. Please try again in better light."
            return r
        }

        static func classified(score: Float, threshold: Float, faceCount: Int) -> DetectionResult {
            var r = DetectionResult()
            r.score = score
            r.threshold = threshold
            r.faceCount = faceCount
            // Low score means real: the model outputs a spoof confidence.
            r.liveness = score < threshold
            r.reason = r.liveness ? "live" : "spoof"
            r.message = r.liveness ? "" : "Sorry, we can't find a face or indicate that the photo is real."
            return r
        }

        func toDictionary() -> [String: Any] {
            return [
                "error": error,
                "liveness": liveness,
                "score": "\(score)",
                "threshold": "\(threshold)",
                "message": message,
                "scoreValue": score,
                "thresholdValue": threshold,
                "reason": reason,
                "faceCount": faceCount
            ]
        }
    }
}
