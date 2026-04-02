import Foundation
import UIKit

public class Box {
    public var box = [Int](repeating: 0, count: 4)
    public var score: Float = 0
    public var bbr = [Float](repeating: 0, count: 4)
    public var deleted = false
    public var landmark = [CGPoint](repeating: CGPoint.zero, count: 5)

    public func left() -> Int {
        return box[0]
    }

    public func right() -> Int {
        return box[2]
    }

    public func top() -> Int {
        return box[1]
    }

    public func bottom() -> Int {
        return box[3]
    }

    public func width() -> Int {
        return box[2] - box[0] + 1
    }

    public func height() -> Int {
        return box[3] - box[1] + 1
    }

    public func transform2Rect() -> CGRect {
        return CGRect(x: box[0], y: box[1], width: width(), height: height())
    }

    public func area() -> Int {
        return width() * height()
    }

    public func calibrate() {
        let w = width()
        let h = height()
        box[0] = Int(round(Double(box[0] + Int(bbr[0] * Float(w)))))
        box[1] = Int(round(Double(box[1] + Int(bbr[1] * Float(h)))))
        box[2] = Int(round(Double(box[2] + Int(bbr[2] * Float(w)))))
        box[3] = Int(round(Double(box[3] + Int(bbr[3] * Float(h)))))
    }

    public func toSquareShape() {
        let w = width()
        let h = height()
        let maxSide = max(w, h)
        box[2] = box[0] + maxSide - 1
        box[3] = box[1] + maxSide - 1
    }

    public func limitSquare(w: Int, h: Int) {
        if box[0] < 0 { box[0] = 0 }
        if box[1] < 0 { box[1] = 0 }
        if box[2] >= w { box[2] = w - 1 }
        if box[3] >= h { box[3] = h - 1 }
    }

    public func transbound(w: Int, h: Int) -> Bool {
        return box[0] < 0 || box[1] < 0 || box[2] >= w || box[3] >= h
    }
}
