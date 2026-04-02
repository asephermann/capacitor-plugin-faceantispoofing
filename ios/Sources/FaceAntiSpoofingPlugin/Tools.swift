import Foundation
import UIKit

public class Tools {
    public static func filePathForResourceName(name: String, extension ext: String) -> String {
        let bundle = Bundle(for: FaceAntiSpoofingPlugin.self)
        guard let resourcePath = bundle.path(forResource: name, ofType: ext) else {
            fatalError("Resource not found: \(name).\(ext)")
        }
        return resourcePath
    }

    public static func convertUIImageToBitmapRGBA8(image: UIImage) -> UnsafeMutablePointer<UInt8>? {
        guard let cgImage = image.cgImage else {
            return nil
        }

        let width = cgImage.width
        let height = cgImage.height
        let bitsPerComponent = 8
        let bytesPerRow = width * 4
        let colorSpace = CGColorSpaceCreateDeviceRGB()

        var bitmapInfo = CGImageAlphaInfo.premultipliedLast.rawValue
        bitmapInfo |= CGBitmapInfo.byteOrder32Big.rawValue

        guard let context = CGContext(
            data: nil,
            width: width,
            height: height,
            bitsPerComponent: bitsPerComponent,
            bytesPerRow: bytesPerRow,
            space: colorSpace,
            bitmapInfo: bitmapInfo
        ) else {
            return nil
        }

        context.draw(cgImage, in: CGRect(x: 0, y: 0, width: width, height: height))

        guard let data = context.data else {
            return nil
        }

        return data.bindMemory(to: UInt8.self, capacity: width * height * 4)
    }

    public static func convertUIImageToBitmapGray(image: UIImage) -> UnsafeMutablePointer<UInt8>? {
        guard let cgImage = image.cgImage else {
            return nil
        }

        let width = cgImage.width
        let height = cgImage.height
        let bitsPerComponent = 8
        let bytesPerRow = width
        let colorSpace = CGColorSpaceCreateDeviceGray()

        guard let context = CGContext(
            data: nil,
            width: width,
            height: height,
            bitsPerComponent: bitsPerComponent,
            bytesPerRow: bytesPerRow,
            space: colorSpace,
            bitmapInfo: 0
        ) else {
            return nil
        }

        let rect = CGRect(x: 0, y: 0, width: width, height: height)
        context.draw(cgImage, in: rect)

        guard let data = context.data else {
            return nil
        }

        let ptr = data.bindMemory(to: UInt8.self, capacity: width * height)
        let result = UnsafeMutablePointer<UInt8>.allocate(capacity: width * height)
        memcpy(result, ptr, width * height)

        return result
    }

    public static func scaleImage(image: UIImage, toSize size: CGSize) -> UIImage? {
        UIGraphicsBeginImageContextWithOptions(size, false, 1.0)
        defer { UIGraphicsEndImageContext() }
        image.draw(in: CGRect(origin: .zero, size: size))
        return UIGraphicsGetImageFromCurrentImageContext()
    }

    public static func scaleImage(image: UIImage, toScale scale: CGFloat) -> UIImage? {
        let newSize = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        return scaleImage(image: image, toSize: newSize)
    }

    public static func cropImage(image: UIImage, toRect rect: CGRect) -> UIImage? {
        guard let cgImage = image.cgImage?.cropping(to: rect) else {
            return nil
        }
        return UIImage(cgImage: cgImage)
    }
}
