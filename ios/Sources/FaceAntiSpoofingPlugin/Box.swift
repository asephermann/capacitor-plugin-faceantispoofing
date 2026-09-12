import Foundation
import UIKit

public class Box {
    public var box = [Int](repeating: 0, count: 4)
    public var score: Float = 0
    public var bbr = [Float](repeating: 0, count: 4)
    public var deleted = false
    public var landmark = [CGPoint](repeating: .zero, count: 5)

    public init() {}

    public func left() -> Int { return box[0] }
    public func right() -> Int { return box[2] }
    public func top() -> Int { return box[1] }
    public func bottom() -> Int { return box[3] }

    public func width() -> Int { return box[2] - box[0] + 1 }
    public func height() -> Int { return box[3] - box[1] + 1 }

    public func transform2Rect() -> CGRect {
        return CGRect(x: box[0], y: box[1], width: width(), height: height())
    }

    public func area() -> Int { return width() * height() }

    /// Applies bounding box regression.
    ///
    /// The offset is rounded once, at the end. Truncating the offset first
    /// (`Int(bbr[0] * Float(w))`) biased every box towards zero and drifted
    /// away from the Android implementation.
    public func calibrate() {
        let w = Float(width())
        let h = Float(height())
        box[0] = Int(round(Float(box[0]) + bbr[0] * w))
        box[1] = Int(round(Float(box[1]) + bbr[1] * h))
        box[2] = Int(round(Float(box[2]) + bbr[2] * w))
        box[3] = Int(round(Float(box[3]) + bbr[3] * h))
    }

    public func toSquareShape() {
        let maxSide = max(width(), height())
        box[2] = box[0] + maxSide - 1
        box[3] = box[1] + maxSide - 1
    }

    /// Clamps the box inside a w x h image. Both corners are clamped: clamping
    /// only the far corner leaves box[0] > box[2] for boxes that regression
    /// pushed past the right edge, producing a negative-width crop.
    public func limitSquare(w: Int, h: Int) {
        guard w > 0, h > 0 else { return }
        if box[0] < 0 { box[0] = 0 }
        if box[1] < 0 { box[1] = 0 }
        if box[0] > w - 1 { box[0] = w - 1 }
        if box[1] > h - 1 { box[1] = h - 1 }
        if box[2] >= w { box[2] = w - 1 }
        if box[3] >= h { box[3] = h - 1 }
        if box[2] < box[0] { box[2] = box[0] }
        if box[3] < box[1] { box[3] = box[1] }
    }
}
