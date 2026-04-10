import Foundation
import UIKit
import TensorFlowLite

public class FaceAntiSpoofing {
    private static let modelFileName = "FaceAntiSpoofing"
    private static let modelFileType = "tflite"
    private static let imageWidth = 256
    private static let imageHeight = 256
    private static let laplaceThreshold = 50

    public static let threshold: Float = 0.5
    public static let laplacianThreshold = 0

    private var interpreter: Interpreter?

    public init() throws {
        let modelPath = Tools.filePathForResourceName(name: FaceAntiSpoofing.modelFileName, extension: FaceAntiSpoofing.modelFileType)
        var options = Interpreter.Options()
        options.threadCount = 4
        interpreter = try Interpreter(modelPath: modelPath, options: options)
        try interpreter?.allocateTensors()
    }

    public func antiSpoofing(image: UIImage) -> Float {
        guard let interpreter = interpreter else {
            return 0
        }

        let size = CGSize(width: CGFloat(Self.imageWidth), height: CGFloat(Self.imageHeight))
        guard let imageScale = Tools.scaleImage(image: image, toSize: size),
              let data = processData(image: imageScale) else {
            return 0
        }

        do {
            try interpreter.copy(data, toInputAt: 0)
            try interpreter.invoke()

            // Get output tensors
            let output0 = try interpreter.output(at: 0)
            let output1 = try interpreter.output(at: 1)

            // Convert Data to [Float] array
            let clss_pred = output0.data.withUnsafeBytes {
                Array(UnsafeBufferPointer<Float>(
                    start: $0.baseAddress?.assumingMemoryBound(to: Float.self),
                    count: output0.data.count / MemoryLayout<Float>.size
                ))
            }

            let leaf_node_mask = output1.data.withUnsafeBytes {
                Array(UnsafeBufferPointer<Float>(
                    start: $0.baseAddress?.assumingMemoryBound(to: Float.self),
                    count: output1.data.count / MemoryLayout<Float>.size
                ))
            }

            var score: Float = 0
            for i in 0..<8 {
                score += abs(clss_pred[i]) * leaf_node_mask[i]
            }

            return score
        } catch {
            print("Error running inference: \(error)")
            return 0
        }
    }

    private func processData(image: UIImage) -> Data? {
        guard let image_data = Tools.convertUIImageToBitmapRGBA8(image: image) else {
            return nil
        }

        let input_std: Float = 255.0
        var floats = [Float](repeating: 0, count: Self.imageWidth * Self.imageHeight * 3)

        var k = 0
        let size = Self.imageWidth * Self.imageHeight * 4
        for j in 0..<size {
            if j % 4 == 3 {
                continue
            }
            floats[k] = Float(image_data[j]) / input_std
            k += 1
        }
        image_data.deallocate()

        return Data(bytes: floats, count: MemoryLayout<Float>.stride * floats.count)
    }

    public func laplacian(image: UIImage) -> Int {
        let size = CGSize(width: CGFloat(Self.imageWidth), height: CGFloat(Self.imageHeight))
        guard let imageScale = Tools.scaleImage(image: image, toSize: size),
              let image_data = Tools.convertUIImageToBitmapGray(image: imageScale) else {
            return 0
        }

        let laplace: [[Int]] = [[0, 1, 0], [1, -4, 1], [0, 1, 0]]
        let laplaceSize = 3

        var score = 0
        for x in 0..<(Self.imageHeight - laplaceSize + 1) {
            for y in 0..<(Self.imageWidth - laplaceSize + 1) {
                var result = 0
                for i in 0..<laplaceSize {
                    for j in 0..<laplaceSize {
                        result += (Int(image_data[(x + i) * Self.imageWidth + y + j]) & 0xFF) * laplace[i][j]
                    }
                }
                if result > Self.laplaceThreshold {
                    score += 1
                }
            }
        }
        image_data.deallocate()

        return score
    }
}
