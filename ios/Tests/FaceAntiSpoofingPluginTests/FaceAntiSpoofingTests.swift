import XCTest
import UIKit
@testable import FaceAntiSpoofingPlugin

final class BoxTests: XCTestCase {
    func testLimitSquareClampsBothCorners() {
        let box = Box()
        // Bounding box regression can push a box entirely past the right edge.
        box.box = [120, 130, 200, 210]
        box.limitSquare(w: 100, h: 100)

        XCTAssertGreaterThanOrEqual(box.box[0], 0)
        XCTAssertGreaterThanOrEqual(box.box[1], 0)
        XCTAssertLessThanOrEqual(box.box[2], 99)
        XCTAssertLessThanOrEqual(box.box[3], 99)
        XCTAssertGreaterThanOrEqual(box.box[2], box.box[0], "right must not fall left of left")
        XCTAssertGreaterThanOrEqual(box.box[3], box.box[1], "bottom must not rise above top")
        XCTAssertGreaterThan(box.width(), 0)
        XCTAssertGreaterThan(box.height(), 0)
    }

    func testLimitSquareLeavesInteriorBoxAlone() {
        let box = Box()
        box.box = [10, 20, 40, 50]
        box.limitSquare(w: 100, h: 100)
        XCTAssertEqual(box.box, [10, 20, 40, 50])
    }

    func testToSquareShapeUsesLongestSide() {
        let box = Box()
        box.box = [0, 0, 9, 19] // 10 x 20
        box.toSquareShape()
        XCTAssertEqual(box.width(), 20)
        XCTAssertEqual(box.height(), 20)
    }

    func testCalibrateRoundsInsteadOfTruncating() {
        let box = Box()
        box.box = [0, 0, 9, 9] // 10 x 10
        box.bbr = [0.19, 0.19, 0.0, 0.0] // offset 1.9 -> 2, not 1
        box.calibrate()
        XCTAssertEqual(box.box[0], 2)
        XCTAssertEqual(box.box[1], 2)
    }
}

final class ToolsTests: XCTestCase {
    private func solidImage(width: Int, height: Int, color: UIColor) -> UIImage {
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1.0
        return UIGraphicsImageRenderer(size: CGSize(width: width, height: height), format: format).image { ctx in
            color.setFill()
            ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
        }
    }

    func testRGBA8BufferSurvivesTheContextItCameFrom() {
        let image = solidImage(width: 4, height: 4, color: .red)
        guard let buffer = Tools.convertUIImageToBitmapRGBA8(image: image) else {
            return XCTFail("expected a bitmap buffer")
        }
        defer { buffer.deallocate() }

        // Red, opaque: R=255, G=0, B=0, A=255 for every pixel.
        for pixel in 0..<16 {
            XCTAssertEqual(buffer[pixel * 4 + 0], 255)
            XCTAssertEqual(buffer[pixel * 4 + 1], 0)
            XCTAssertEqual(buffer[pixel * 4 + 2], 0)
        }
    }

    func testCropRejectsRectOutsideTheImage() {
        let image = solidImage(width: 10, height: 10, color: .green)
        XCTAssertNil(Tools.cropImage(image: image, toRect: CGRect(x: 50, y: 50, width: 10, height: 10)))
        XCTAssertNil(Tools.cropImage(image: image, toRect: CGRect(x: 0, y: 0, width: 0, height: 0)))
        XCTAssertNotNil(Tools.cropImage(image: image, toRect: CGRect(x: 1, y: 1, width: 4, height: 4)))
    }

    func testMissingResourceThrowsInsteadOfCrashing() {
        XCTAssertThrowsError(try Tools.filePathForResourceName(name: "definitely-not-here", extension: "tflite"))
    }
}

final class LaplacianTests: XCTestCase {
    /// A flat image has no edges, so the sharpness score must be zero. This is
    /// the floor that any blur threshold has to be calibrated against.
    func testFlatImageScoresZero() throws {
        let fas: FaceAntiSpoofing
        do {
            fas = try FaceAntiSpoofing()
        } catch {
            throw XCTSkip("Model resources are not available in this test bundle: \(error)")
        }

        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1.0
        let flat = UIGraphicsImageRenderer(size: CGSize(width: 256, height: 256), format: format).image { ctx in
            UIColor.gray.setFill()
            ctx.fill(CGRect(x: 0, y: 0, width: 256, height: 256))
        }

        XCTAssertEqual(fas.laplacian(image: flat), 0)
    }
}
