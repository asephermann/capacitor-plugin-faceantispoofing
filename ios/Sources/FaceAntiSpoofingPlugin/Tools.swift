import Foundation
import UIKit

public enum FaceAntiSpoofingError: LocalizedError {
    case resourceNotFound(String)
    case imageProcessingFailed
    case inferenceFailed(String)

    public var errorDescription: String? {
        switch self {
        case .resourceNotFound(let name):
            return "Model file \(name) is missing from the app bundle."
        case .imageProcessingFailed:
            return "The image could not be prepared for inference."
        case .inferenceFailed(let detail):
            return "Inference failed: \(detail)"
        }
    }
}

public class Tools {
    /// Resolves a bundled model file.
    ///
    /// The models can arrive through three different packaging routes, so all
    /// of them are searched: SwiftPM resources, the CocoaPods
    /// `resource_bundles` bundle, and the framework/app bundle itself. This
    /// throws rather than calling `fatalError`, so a packaging mistake surfaces
    /// as a rejected call instead of killing the host app.
    public static func filePathForResourceName(name: String, extension ext: String) throws -> String {
        for bundle in candidateBundles() {
            if let path = bundle.path(forResource: name, ofType: ext) {
                return path
            }
        }
        throw FaceAntiSpoofingError.resourceNotFound("\(name).\(ext)")
    }

    private static func candidateBundles() -> [Bundle] {
        var bundles: [Bundle] = []

        #if SWIFT_PACKAGE
        bundles.append(Bundle.module)
        #endif

        let host = Bundle(for: FaceAntiSpoofingPlugin.self)
        bundles.append(host)

        let resourceBundleName = "CapacitorPluginFaceantispoofing"
        for container in [host, Bundle.main] {
            if let url = container.url(forResource: resourceBundleName, withExtension: "bundle"),
               let bundle = Bundle(url: url) {
                bundles.append(bundle)
            }
        }

        bundles.append(Bundle.main)
        return bundles
    }

    /// Returns a caller-owned RGBA8 buffer of `width * height * 4` bytes.
    ///
    /// The buffer is copied out of the CGContext: returning the context's own
    /// pointer hands back memory that is freed as soon as the context goes out
    /// of scope.
    public static func convertUIImageToBitmapRGBA8(image: UIImage) -> UnsafeMutablePointer<UInt8>? {
        guard let cgImage = image.cgImage else {
            return nil
        }

        let width = cgImage.width
        let height = cgImage.height
        let bytesPerRow = width * 4

        var bitmapInfo = CGImageAlphaInfo.premultipliedLast.rawValue
        bitmapInfo |= CGBitmapInfo.byteOrder32Big.rawValue

        guard let context = CGContext(
            data: nil,
            width: width,
            height: height,
            bitsPerComponent: 8,
            bytesPerRow: bytesPerRow,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: bitmapInfo
        ) else {
            return nil
        }

        context.draw(cgImage, in: CGRect(x: 0, y: 0, width: width, height: height))

        guard let data = context.data else {
            return nil
        }

        let count = width * height * 4
        let result = UnsafeMutablePointer<UInt8>.allocate(capacity: count)
        memcpy(result, data, count)
        return result
    }

    /// Returns a caller-owned 8-bit grayscale buffer of `width * height` bytes.
    public static func convertUIImageToBitmapGray(image: UIImage) -> UnsafeMutablePointer<UInt8>? {
        guard let cgImage = image.cgImage else {
            return nil
        }

        let width = cgImage.width
        let height = cgImage.height

        guard let context = CGContext(
            data: nil,
            width: width,
            height: height,
            bitsPerComponent: 8,
            bytesPerRow: width,
            space: CGColorSpaceCreateDeviceGray(),
            bitmapInfo: 0
        ) else {
            return nil
        }

        context.draw(cgImage, in: CGRect(x: 0, y: 0, width: width, height: height))

        guard let data = context.data else {
            return nil
        }

        let count = width * height
        let result = UnsafeMutablePointer<UInt8>.allocate(capacity: count)
        memcpy(result, data, count)
        return result
    }

    public static func scaleImage(image: UIImage, toSize size: CGSize) -> UIImage? {
        guard size.width >= 1, size.height >= 1 else { return nil }
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1.0
        format.opaque = false
        let renderer = UIGraphicsImageRenderer(size: size, format: format)
        return renderer.image { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
    }

    public static func scaleImage(image: UIImage, toScale scale: CGFloat) -> UIImage? {
        let newSize = CGSize(
            width: (image.size.width * scale).rounded(),
            height: (image.size.height * scale).rounded()
        )
        return scaleImage(image: image, toSize: newSize)
    }

    /// Crops in pixel coordinates, rejecting rects that fall outside the image.
    /// `cgImage.cropping(to:)` silently returns nil for those, which used to be
    /// mistaken for a successful empty crop.
    public static func cropImage(image: UIImage, toRect rect: CGRect) -> UIImage? {
        guard let cgImage = image.cgImage else { return nil }
        let bounds = CGRect(x: 0, y: 0, width: cgImage.width, height: cgImage.height)
        let clamped = rect.integral.intersection(bounds)
        guard !clamped.isNull, clamped.width >= 1, clamped.height >= 1 else { return nil }
        guard let cropped = cgImage.cropping(to: clamped) else { return nil }
        return UIImage(cgImage: cropped)
    }
}
