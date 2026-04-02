import Foundation
import UIKit

public class Align {
    public static func faceAlign(image: UIImage, landmark: [CGPoint]) -> UIImage {
        let xLeftEye = landmark[0].x
        let yLeftEye = landmark[0].y
        let xRightEye = landmark[1].x
        let yRightEye = landmark[1].y

        let dx = xRightEye - xLeftEye
        let dy = yRightEye - yLeftEye
        let angle = atan2(dy, dx) * 180.0 / .pi

        let rotatedImage = image.rotated(by: -angle)

        return rotatedImage
    }
}

extension UIImage {
    func rotated(by degrees: CGFloat) -> UIImage {
        let radians = degrees * .pi / 180.0

        let rotatedSize = CGRect(origin: .zero, size: size)
            .applying(CGAffineTransform(rotationAngle: radians))
            .integral.size

        UIGraphicsBeginImageContext(rotatedSize)
        defer { UIGraphicsEndImageContext() }

        if let context = UIGraphicsGetCurrentContext() {
            let origin = CGPoint(x: rotatedSize.width / 2.0, y: rotatedSize.height / 2.0)
            context.translateBy(x: origin.x, y: origin.y)
            context.rotate(by: radians)
            draw(in: CGRect(x: -size.width / 2.0, y: -size.height / 2.0, width: size.width, height: size.height))
        }

        return UIGraphicsGetImageFromCurrentImageContext() ?? self
    }
}
