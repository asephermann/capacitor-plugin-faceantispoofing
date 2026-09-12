import Foundation
import UIKit
import TensorFlowLite

public class MTCNN {
    private static let pnetModelFileName = "pnet"
    private static let rnetModelFileName = "rnet"
    private static let onetModelFileName = "onet"
    private static let modelFileType = "tflite"

    private static let factor: CGFloat = 0.709
    private static let pNetThreshold: Float = 0.6
    private static let rNetThreshold: Float = 0.7
    private static let oNetThreshold: Float = 0.7

    private let pnetInterpreter: Interpreter
    private let rnetInterpreter: Interpreter
    private let onetInterpreter: Interpreter

    public init() throws {
        var options = Interpreter.Options()
        options.threadCount = 4

        let pnetPath = try Tools.filePathForResourceName(name: Self.pnetModelFileName, extension: Self.modelFileType)
        let rnetPath = try Tools.filePathForResourceName(name: Self.rnetModelFileName, extension: Self.modelFileType)
        let onetPath = try Tools.filePathForResourceName(name: Self.onetModelFileName, extension: Self.modelFileType)

        pnetInterpreter = try Interpreter(modelPath: pnetPath, options: options)
        rnetInterpreter = try Interpreter(modelPath: rnetPath, options: options)
        onetInterpreter = try Interpreter(modelPath: onetPath, options: options)
    }

    /// Runs the P-Net -> R-Net -> O-Net cascade.
    ///
    /// Throws on inference failure rather than returning the unfiltered
    /// candidates: returning them meant a failed refinement stage produced
    /// thousands of low-confidence boxes that the caller treated as real
    /// detections.
    public func detectFaces(image: UIImage, minFaceSize: CGFloat) throws -> [Box] {
        var boxes = try pNet(image: image, minSize: max(1, minFaceSize))
        if boxes.isEmpty { return boxes }
        squareLimit(boxes: &boxes, w: Int(image.size.width), h: Int(image.size.height))

        boxes = try rNet(image: image, boxes: boxes)
        if boxes.isEmpty { return boxes }
        squareLimit(boxes: &boxes, w: Int(image.size.width), h: Int(image.size.height))

        return try oNet(image: image, boxes: boxes)
    }

    private func squareLimit(boxes: inout [Box], w: Int, h: Int) {
        for i in 0..<boxes.count {
            boxes[i].toSquareShape()
            boxes[i].limitSquare(w: w, h: h)
        }
    }

    // MARK: - PNet

    private func pNet(image: UIImage, minSize: CGFloat) throws -> [Box] {
        let whMin = min(image.size.width, image.size.height)
        var currentFaceSize = minSize
        var totalBoxes: [Box] = []

        while currentFaceSize <= whMin {
            let scale = 12.0 / currentFaceSize
            defer { currentFaceSize /= Self.factor }

            guard let img = Tools.scaleImage(image: image, toScale: scale), let cg = img.cgImage else {
                continue
            }

            let w = cg.width
            let h = cg.height

            let outW = Int(ceil(CGFloat(w) * 0.5 - 5) + 0.5)
            let outH = Int(ceil(CGFloat(h) * 0.5 - 5) + 0.5)
            guard outW > 0, outH > 0 else { continue }

            let (prob1, conv4_2) = try pNetForward(image: img, w: w, h: h, outW: outW, outH: outH)

            var curBoxes: [Box] = []
            generateBoxes(prob1: prob1, conv4_2: conv4_2, scale: scale, boxes: &curBoxes)

            nms(boxes: &curBoxes, threshold: 0.5, method: "Union")
            totalBoxes.append(contentsOf: curBoxes.filter { !$0.deleted })
        }

        nms(boxes: &totalBoxes, threshold: 0.7, method: "Union")
        boundingBoxRegression(boxes: &totalBoxes)

        return updateBoxes(boxes: totalBoxes)
    }

    private func pNetForward(image: UIImage, w: Int, h: Int, outW: Int, outH: Int) throws -> ([[Float]], [[Float]]) {
        guard let normalized = normalizeImage(image: image, w: w, h: h) else {
            throw FaceAntiSpoofingError.imageProcessingFailed
        }
        let transposed = transpose(data: normalized, h: h, w: w, c: 3)
        let inputData = Data(bytes: transposed, count: w * h * 3 * MemoryLayout<Float>.size)

        do {
            try pnetInterpreter.resizeInput(at: 0, to: [1, w, h, 3])
            try pnetInterpreter.allocateTensors()
            try pnetInterpreter.copy(inputData, toInputAt: 0)
            try pnetInterpreter.invoke()

            let prob1Data = floats(from: try pnetInterpreter.output(at: 0))
            let conv4_2Data = floats(from: try pnetInterpreter.output(at: 1))

            guard prob1Data.count >= outW * outH * 2, conv4_2Data.count >= outW * outH * 4 else {
                throw FaceAntiSpoofingError.inferenceFailed(
                    "PNet output smaller than expected for \(outW)x\(outH)."
                )
            }

            // PNet emits [1, outW, outH, C]; generateBoxes wants rows indexed
            // by outH, so the width/height axes are swapped while keeping each
            // pixel's channels together.
            let prob1 = swapSpatialAxes(data: prob1Data, dim0: outW, dim1: outH, channels: 2)
            let conv4_2 = swapSpatialAxes(data: conv4_2Data, dim0: outW, dim1: outH, channels: 4)
            return (prob1, conv4_2)
        } catch let error as FaceAntiSpoofingError {
            throw error
        } catch {
            throw FaceAntiSpoofingError.inferenceFailed("PNet: \(error.localizedDescription)")
        }
    }

    private func generateBoxes(prob1: [[Float]], conv4_2: [[Float]], scale: CGFloat, boxes: inout [Box]) {
        let h = prob1.count
        guard h > 0 else { return }
        let w = prob1[0].count / 2

        for y in 0..<h {
            for x in 0..<w {
                let score = prob1[y][x * 2 + 1]
                if score > Self.pNetThreshold {
                    let box = Box()
                    box.score = score
                    box.box[0] = Int(round(CGFloat(x * 2) / scale))
                    box.box[1] = Int(round(CGFloat(y * 2) / scale))
                    box.box[2] = Int(round(CGFloat(x * 2 + 11) / scale))
                    box.box[3] = Int(round(CGFloat(y * 2 + 11) / scale))
                    for i in 0..<4 {
                        box.bbr[i] = conv4_2[y][x * 4 + i]
                    }
                    boxes.append(box)
                }
            }
        }
    }

    // MARK: - Refinement stages

    /// Crops every box to `size`, dropping any that falls outside the image.
    /// Returns the tensors paired with the index of the box they came from, so
    /// outputs are never matched to the wrong box — previously the crop list
    /// could be shorter than the box list, which read past the end of the array.
    private func buildBatch(image: UIImage, boxes: [Box], size: Int) -> [(index: Int, data: [Float])] {
        var batch: [(index: Int, data: [Float])] = []
        for i in 0..<boxes.count {
            guard let cropped = crop(image: image, with: boxes[i], andScale: size),
                  let normalized = normalizeImage(image: cropped, w: size, h: size) else {
                // Out of frame: it cannot be evaluated, so it cannot be trusted.
                boxes[i].deleted = true
                continue
            }
            batch.append((i, transpose(data: normalized, h: size, w: size, c: 3)))
        }
        return batch
    }

    private func rNet(image: UIImage, boxes: [Box]) throws -> [Box] {
        let batch = buildBatch(image: image, boxes: boxes, size: 24)
        if batch.isEmpty { return [] }

        do {
            try rnetInterpreter.allocateTensors()
            for item in batch {
                let inputData = Data(bytes: item.data, count: 24 * 24 * 3 * MemoryLayout<Float>.size)
                try rnetInterpreter.copy(inputData, toInputAt: 0)
                try rnetInterpreter.invoke()

                let prob = floats(from: try rnetInterpreter.output(at: 0))
                let conv5_2 = floats(from: try rnetInterpreter.output(at: 1))
                guard prob.count >= 2, conv5_2.count >= 4 else {
                    throw FaceAntiSpoofingError.inferenceFailed("RNet output shape mismatch.")
                }

                let box = boxes[item.index]
                box.score = prob[1]
                for j in 0..<4 { box.bbr[j] = conv5_2[j] }
                if box.score < Self.rNetThreshold { box.deleted = true }
            }
        } catch let error as FaceAntiSpoofingError {
            throw error
        } catch {
            throw FaceAntiSpoofingError.inferenceFailed("RNet: \(error.localizedDescription)")
        }

        var result = boxes
        nms(boxes: &result, threshold: 0.7, method: "Union")
        boundingBoxRegression(boxes: &result)
        return updateBoxes(boxes: result)
    }

    private func oNet(image: UIImage, boxes: [Box]) throws -> [Box] {
        let batch = buildBatch(image: image, boxes: boxes, size: 48)
        if batch.isEmpty { return [] }

        do {
            try onetInterpreter.allocateTensors()
            for item in batch {
                let inputData = Data(bytes: item.data, count: 48 * 48 * 3 * MemoryLayout<Float>.size)
                try onetInterpreter.copy(inputData, toInputAt: 0)
                try onetInterpreter.invoke()

                let prob = floats(from: try onetInterpreter.output(at: 0))
                let conv6_2 = floats(from: try onetInterpreter.output(at: 1))
                let conv6_3 = floats(from: try onetInterpreter.output(at: 2))
                guard prob.count >= 2, conv6_2.count >= 4, conv6_3.count >= 10 else {
                    throw FaceAntiSpoofingError.inferenceFailed("ONet output shape mismatch.")
                }

                let box = boxes[item.index]
                box.score = prob[1]
                for j in 0..<4 { box.bbr[j] = conv6_2[j] }
                for j in 0..<5 {
                    let x = Int(round(CGFloat(box.left()) + CGFloat(conv6_3[j]) * CGFloat(box.width())))
                    let y = Int(round(CGFloat(box.top()) + CGFloat(conv6_3[j + 5]) * CGFloat(box.height())))
                    box.landmark[j] = CGPoint(x: x, y: y)
                }
                if box.score < Self.oNetThreshold { box.deleted = true }
            }
        } catch let error as FaceAntiSpoofingError {
            throw error
        } catch {
            throw FaceAntiSpoofingError.inferenceFailed("ONet: \(error.localizedDescription)")
        }

        var result = boxes
        boundingBoxRegression(boxes: &result)
        nms(boxes: &result, threshold: 0.7, method: "Min")
        return updateBoxes(boxes: result)
    }

    // MARK: - Utility functions

    private func floats(from tensor: Tensor) -> [Float] {
        return tensor.data.withUnsafeBytes { raw in
            guard let base = raw.baseAddress else { return [] }
            return Array(UnsafeBufferPointer<Float>(
                start: base.assumingMemoryBound(to: Float.self),
                count: raw.count / MemoryLayout<Float>.size
            ))
        }
    }

    private func nms(boxes: inout [Box], threshold: Float, method: String) {
        guard boxes.count > 1 else { return }
        for i in 0..<(boxes.count - 1) {
            let box = boxes[i]
            if box.deleted { continue }
            for j in (i + 1)..<boxes.count {
                let box2 = boxes[j]
                if box2.deleted { continue }

                let x1 = max(box.box[0], box2.box[0])
                let y1 = max(box.box[1], box2.box[1])
                let x2 = min(box.box[2], box2.box[2])
                let y2 = min(box.box[3], box2.box[3])
                if x2 < x1 || y2 < y1 { continue }

                let areaIoU = (x2 - x1 + 1) * (y2 - y1 + 1)
                var iou: Float = 0
                if method == "Union" {
                    let denominator = box.area() + box2.area() - areaIoU
                    guard denominator != 0 else { continue }
                    iou = Float(areaIoU) / Float(denominator)
                } else if method == "Min" {
                    let denominator = min(box.area(), box2.area())
                    guard denominator != 0 else { continue }
                    iou = Float(areaIoU) / Float(denominator)
                }

                if iou >= threshold {
                    if box.score > box2.score {
                        box2.deleted = true
                    } else {
                        box.deleted = true
                    }
                }
            }
        }
    }

    private func boundingBoxRegression(boxes: inout [Box]) {
        for i in 0..<boxes.count {
            boxes[i].calibrate()
        }
    }

    private func updateBoxes(boxes: [Box]) -> [Box] {
        return boxes.filter { !$0.deleted }
    }

    private func crop(image: UIImage, with box: Box, andScale size: Int) -> UIImage? {
        guard let cropped = Tools.cropImage(image: image, toRect: box.transform2Rect()) else { return nil }
        return Tools.scaleImage(image: cropped, toSize: CGSize(width: size, height: size))
    }

    /// MTCNN preprocessing: (p - 127.5) / 128 for each of R, G and B.
    ///
    /// The previous implementation read a single byte and then shifted it by 16
    /// and 8 bits, which is always zero, and wrote only that value. Every input
    /// tensor was therefore the constant -0.996 and the cascade never saw the
    /// image at all.
    private func normalizeImage(image: UIImage, w: Int, h: Int) -> [Float]? {
        guard let cg = image.cgImage, cg.width == w, cg.height == h,
              let buffer = Tools.convertUIImageToBitmapRGBA8(image: image) else {
            return nil
        }
        defer { buffer.deallocate() }

        let inputMean: Float = 127.5
        let inputStd: Float = 128.0
        let pixelCount = w * h
        var floats = [Float](repeating: 0, count: pixelCount * 3)

        for p in 0..<pixelCount {
            let offset = p * 4
            floats[p * 3 + 0] = (Float(buffer[offset + 0]) - inputMean) / inputStd
            floats[p * 3 + 1] = (Float(buffer[offset + 1]) - inputMean) / inputStd
            floats[p * 3 + 2] = (Float(buffer[offset + 2]) - inputMean) / inputStd
        }

        return floats
    }

    private func transpose(data: [Float], h: Int, w: Int, c: Int) -> [Float] {
        var result = [Float](repeating: 0, count: w * h * c)
        for i in 0..<h {
            for j in 0..<w {
                for z in 0..<c {
                    result[(j * h + i) * c + z] = data[(i * w + j) * c + z]
                }
            }
        }
        return result
    }

    /// Turns a flat `[dim0][dim1][channels]` tensor into rows indexed by
    /// `dim1`, so `result[b][a * channels + k]` is the value at
    /// `(a, b, k)`. A plain 2D transpose is wrong here: it would split each
    /// pixel's interleaved channels apart, and it also allocated the result
    /// with the row and column counts swapped, which crashed whenever the
    /// tensor was wider than it was tall.
    private func swapSpatialAxes(data: [Float], dim0: Int, dim1: Int, channels: Int) -> [[Float]] {
        var result = [[Float]](repeating: [Float](repeating: 0, count: dim0 * channels), count: dim1)
        for a in 0..<dim0 {
            for b in 0..<dim1 {
                let source = (a * dim1 + b) * channels
                for k in 0..<channels {
                    result[b][a * channels + k] = data[source + k]
                }
            }
        }
        return result
    }
}
