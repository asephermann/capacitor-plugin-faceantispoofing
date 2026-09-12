import Foundation
import UIKit
import TensorFlowLite

public class FaceAntiSpoofing {
    private static let modelFileName = "FaceAntiSpoofing"
    private static let modelFileType = "tflite"
    private static let imageWidth = 256
    private static let imageHeight = 256

    /// Laplacian response above which a pixel counts as "sharp".
    private static let laplaceThreshold = 50

    /// Scores below this are treated as a real face. Overridable per call.
    public static let threshold: Float = 0.5

    /// Default minimum sharpness. Zero disables the check, matching the
    /// historical behaviour — `laplacian` can never return less than zero.
    public static let laplacianThreshold = 0

    private let interpreter: Interpreter

    public init() throws {
        let modelPath = try Tools.filePathForResourceName(
            name: FaceAntiSpoofing.modelFileName,
            extension: FaceAntiSpoofing.modelFileType
        )
        var options = Interpreter.Options()
        options.threadCount = 4
        interpreter = try Interpreter(modelPath: modelPath, options: options)
        try interpreter.allocateTensors()
    }

    /// Returns the spoof score. Throws instead of returning 0 on failure:
    /// 0 is below every sensible threshold, so a swallowed error used to be
    /// reported to the caller as a confirmed live face.
    public func antiSpoofing(image: UIImage) throws -> Float {
        let size = CGSize(width: CGFloat(Self.imageWidth), height: CGFloat(Self.imageHeight))
        guard let imageScale = Tools.scaleImage(image: image, toSize: size),
              let data = processData(image: imageScale) else {
            throw FaceAntiSpoofingError.imageProcessingFailed
        }

        do {
            try interpreter.copy(data, toInputAt: 0)
            try interpreter.invoke()

            let clssPred = try floats(from: interpreter.output(at: 0))
            let leafNodeMask = try floats(from: interpreter.output(at: 1))

            guard clssPred.count >= 8, leafNodeMask.count >= 8 else {
                throw FaceAntiSpoofingError.inferenceFailed(
                    "Unexpected output shape: \(clssPred.count)/\(leafNodeMask.count), expected 8/8. "
                        + "The model file does not match this plugin version."
                )
            }

            var score: Float = 0
            for i in 0..<8 {
                score += abs(clssPred[i]) * leafNodeMask[i]
            }
            return score
        } catch let error as FaceAntiSpoofingError {
            throw error
        } catch {
            throw FaceAntiSpoofingError.inferenceFailed(error.localizedDescription)
        }
    }

    private func floats(from tensor: Tensor) -> [Float] {
        return tensor.data.withUnsafeBytes { raw in
            guard let base = raw.baseAddress else { return [] }
            return Array(UnsafeBufferPointer<Float>(
                start: base.assumingMemoryBound(to: Float.self),
                count: raw.count / MemoryLayout<Float>.size
            ))
        }
    }

    /// Scales pixels to 0..1. Deliberately different from MTCNN's
    /// (p - 127.5) / 128 — the two models were trained with different
    /// preprocessing.
    private func processData(image: UIImage) -> Data? {
        guard let buffer = Tools.convertUIImageToBitmapRGBA8(image: image) else {
            return nil
        }
        defer { buffer.deallocate() }

        let inputStd: Float = 255.0
        let pixelCount = Self.imageWidth * Self.imageHeight
        var floats = [Float](repeating: 0, count: pixelCount * 3)

        for p in 0..<pixelCount {
            let offset = p * 4
            floats[p * 3 + 0] = Float(buffer[offset + 0]) / inputStd
            floats[p * 3 + 1] = Float(buffer[offset + 1]) / inputStd
            floats[p * 3 + 2] = Float(buffer[offset + 2]) / inputStd
        }

        return Data(bytes: floats, count: MemoryLayout<Float>.stride * floats.count)
    }

    /// Counts pixels responding strongly to a 3x3 Laplacian kernel. Higher
    /// means sharper, so a value below the caller's threshold means the image
    /// is too blurry to classify.
    public func laplacian(image: UIImage) -> Int {
        let size = CGSize(width: CGFloat(Self.imageWidth), height: CGFloat(Self.imageHeight))
        guard let imageScale = Tools.scaleImage(image: image, toSize: size),
              let buffer = Tools.convertUIImageToBitmapGray(image: imageScale) else {
            return 0
        }
        defer { buffer.deallocate() }

        let laplace: [[Int]] = [[0, 1, 0], [1, -4, 1], [0, 1, 0]]
        let laplaceSize = 3

        var score = 0
        for x in 0..<(Self.imageHeight - laplaceSize + 1) {
            for y in 0..<(Self.imageWidth - laplaceSize + 1) {
                var result = 0
                for i in 0..<laplaceSize {
                    for j in 0..<laplaceSize {
                        result += Int(buffer[(x + i) * Self.imageWidth + y + j]) * laplace[i][j]
                    }
                }
                if result > Self.laplaceThreshold {
                    score += 1
                }
            }
        }
        return score
    }
}
