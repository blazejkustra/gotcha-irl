import CoreGraphics
import Foundation

/// Packs every scan photo, cut out by its mask, into one RGBA8 file at training size for the phone trainer.
enum TrainingImages {
  struct Packed {
    let url: URL
    let width: Int
    let height: Int
    let count: Int
  }

  enum Failure: LocalizedError {
    case empty
    case unreadable(String)

    var errorDescription: String? {
      switch self {
      case .empty: return "The scan has no photos."
      case .unreadable(let path): return "Couldn't read \(path)."
      }
    }
  }

  static func pack(bundle: URL, width: Int) throws -> Packed {
    let frames = try BundleFiles.readTransforms(bundle).frames
    guard let first = frames.first else { throw Failure.empty }
    let height = Int((Double(first.h) * Double(width) / Double(first.w)).rounded())
    let output = bundle.appendingPathComponent("train-\(width).rgba")
    let packed = Packed(url: output, width: width, height: height, count: frames.count)
    let expectedBytes = width * height * 4 * frames.count
    if let size = try? output.resourceValues(forKeys: [.fileSizeKey]).fileSize, size == expectedBytes { return packed }

    var data = Data(capacity: expectedBytes)
    for frame in frames {
      guard let photo = BundleFiles.loadImage(bundle.appendingPathComponent(frame.file_path)) else {
        throw Failure.unreadable(frame.file_path)
      }
      var pixels = draw(photo, width: width, height: height, gray: false)
      let stem = ((frame.file_path as NSString).lastPathComponent as NSString).deletingPathExtension
      if let mask = BundleFiles.loadImage(bundle.appendingPathComponent("masks/\(stem).png")) {
        let alpha = draw(mask, width: width, height: height, gray: true)
        for index in 0..<(width * height) { pixels[index * 4 + 3] = alpha[index] }
      }
      data.append(contentsOf: pixels)
    }
    try data.write(to: output, options: .atomic)
    return packed
  }

  private static func draw(_ image: CGImage, width: Int, height: Int, gray: Bool) -> [UInt8] {
    let channels = gray ? 1 : 4
    var pixels = [UInt8](repeating: 255, count: width * height * channels)
    pixels.withUnsafeMutableBytes { buffer in
      let context = CGContext(
        data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * channels,
        space: gray ? CGColorSpaceCreateDeviceGray() : CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: gray ? CGImageAlphaInfo.none.rawValue : CGImageAlphaInfo.noneSkipLast.rawValue
      )
      context?.interpolationQuality = .high
      context?.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    }
    return pixels
  }
}
