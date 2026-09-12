import Foundation
import UIKit

public class Align {
    /// Rotates the image so the eye landmarks sit on a horizontal line.
    public static func faceAlign(image: UIImage, landmark: [CGPoint]) -> UIImage {
        guard landmark.count >= 2 else { return image }

        let dx = landmark[1].x - landmark[0].x
        let dy = landmark[1].y - landmark[0].y
        let angle = atan2(dy, dx) * 180.0 / .pi

        // Nothing to gain from re-rendering an image that is already level.
        guard abs(angle) > 0.01 else { return image }

        return image.rotated(by: -angle)
    }
}

extension UIImage {
    func rotated(by degrees: CGFloat) -> UIImage {
        let radians = degrees * .pi / 180.0

        let rotatedSize = CGRect(origin: .zero, size: size)
            .applying(CGAffineTransform(rotationAngle: radians))
            .integral.size

        guard rotatedSize.width >= 1, rotatedSize.height >= 1 else { return self }

        // Pinned to scale 1 so that pixel coordinates coming back from MTCNN
        // match the points the rest of the pipeline works in.
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1.0
        format.opaque = false

        return UIGraphicsImageRenderer(size: rotatedSize, format: format).image { context in
            let cgContext = context.cgContext
            cgContext.translateBy(x: rotatedSize.width / 2.0, y: rotatedSize.height / 2.0)
            cgContext.rotate(by: radians)
            draw(in: CGRect(
                x: -size.width / 2.0,
                y: -size.height / 2.0,
                width: size.width,
                height: size.height
            ))
        }
    }
}
