import CoreGraphics
import CoreVideo
import Foundation
import simd
import UniformTypeIdentifiers
import Vision

enum IsolationError: LocalizedError {
  case notEnoughFrames
  case noCenter

  var errorDescription: String? {
    switch self {
    case .notEnoughFrames: return "The scan has too few photos."
    case .noCenter: return "Couldn't find the object the scan circles. Keep it in the middle of the screen."
    }
  }
}

struct GrayMask {
  let width: Int
  let height: Int
  var values: [UInt8]

  func covers(_ pixel: SIMD2<Float>, imageWidth: Int, imageHeight: Int) -> Bool {
    let x = min(width - 1, max(0, Int(pixel.x / Float(imageWidth) * Float(width))))
    let y = min(height - 1, max(0, Int(pixel.y / Float(imageHeight) * Float(height))))
    return values[y * width + x] > 127
  }

  func downsampled(by factor: Int) -> GrayMask {
    let smallWidth = max(1, width / factor)
    let smallHeight = max(1, height / factor)
    var small = [UInt8](repeating: 0, count: smallWidth * smallHeight)
    for y in 0..<smallHeight {
      for x in 0..<smallWidth {
        small[y * smallWidth + x] = values[min(height - 1, y * factor) * width + min(width - 1, x * factor)]
      }
    }
    return GrayMask(width: smallWidth, height: smallHeight, values: small)
  }

  func cgImage() -> CGImage? {
    let provider = CGDataProvider(data: Data(values) as CFData)
    return provider.flatMap {
      CGImage(
        width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: width,
        space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue),
        provider: $0, decode: nil, shouldInterpolate: false, intent: .defaultIntent
      )
    }
  }

  static func load(_ url: URL) -> GrayMask? {
    guard let image = BundleFiles.loadImage(url) else { return nil }
    var values = [UInt8](repeating: 0, count: image.width * image.height)
    let drawn = values.withUnsafeMutableBytes { buffer -> Bool in
      guard let context = CGContext(
        data: buffer.baseAddress, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: image.width,
        space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue
      ) else { return false }
      context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
      return true
    }
    return drawn ? GrayMask(width: image.width, height: image.height, values: values) : nil
  }

  static func disk(width: Int, height: Int, center: SIMD2<Float>, radius: Float) -> GrayMask {
    var values = [UInt8](repeating: 0, count: width * height)
    for y in 0..<height {
      for x in 0..<width where simd_distance(SIMD2(Float(x), Float(y)), center) <= radius {
        values[y * width + x] = 255
      }
    }
    return GrayMask(width: width, height: height, values: values)
  }
}

/// Keeps only the object the user circled: crops ARKit's feature points to the space the cameras
/// look at, and masks every photo with Vision's foreground segmentation, picking the instance the
/// cropped points land on.
enum ObjectIsolation {
  static let radiusShare: Float = 0.45
  static let maskAgreement: Float = 0.6
  static let maxPoints = 20_000

  static func orbit(frames: [BundleFrame]) throws -> (center: SIMD3<Float>, radius: Float) {
    guard frames.count >= 3 else { throw IsolationError.notEnoughFrames }
    let poses = frames.map(\.pose)
    guard let center = OrbitMath.focusPoint(origins: poses.map(OrbitMath.position), directions: poses.map(OrbitMath.forward)) else {
      throw IsolationError.noCenter
    }
    let distance = OrbitMath.median(poses.map { simd_distance(OrbitMath.position($0), center) })
    return (center, distance * radiusShare)
  }

  static func run(bundle: URL, progress: (Double) -> Void = { _ in }) throws -> BundleOrbit {
    var transforms = try BundleFiles.readTransforms(bundle)
    let (center, radius) = try orbit(frames: transforms.frames)
    let raw = (try? BundleFiles.readPositions(bundle.appendingPathComponent("raw-points.ply"))) ?? []
    let candidates = raw.filter { simd_distance($0, center) <= radius }
    let masksDir = bundle.appendingPathComponent("masks")
    try FileManager.default.createDirectory(at: masksDir, withIntermediateDirectories: true)

    var masks: [GrayMask?] = []
    var images: [CGImage?] = []
    for (index, frame) in transforms.frames.enumerated() {
      let image = BundleFiles.loadImage(bundle.appendingPathComponent(frame.file_path))
      let maskURL = masksDir.appendingPathComponent(URL(fileURLWithPath: frame.file_path).deletingPathExtension().lastPathComponent + ".png")
      let saved = GrayMask.load(maskURL)
      let mask = saved ?? image.flatMap { foregroundMask(for: $0, frame: frame, center: center, radius: radius, points: candidates) }
      if saved == nil, let mask, let picture = mask.cgImage() {
        try BundleFiles.writeImage(picture, to: maskURL, type: .png)
      }
      masks.append(mask?.downsampled(by: 8))
      images.append(index % 8 == 0 ? image : nil)
      progress(Double(index + 1) / Double(transforms.frames.count) * 0.95)
    }

    let kept = consistentPoints(candidates, frames: transforms.frames, masks: masks)
    let colored = kept.prefix(maxPoints).map { ColoredPoint(position: $0, color: color(of: $0, frames: transforms.frames, images: images)) }
    try BundleFiles.writeColoredPoints(Array(colored), to: bundle.appendingPathComponent("points.ply"))
    let orbit = BundleOrbit(center: [center.x, center.y, center.z], radius: radius, keptPoints: colored.count)
    transforms.ply_file_path = "points.ply"
    transforms.gotcha.orbit = orbit
    try BundleFiles.writeTransforms(transforms, to: bundle)
    progress(1)
    return orbit
  }

  static func sphereDisk(frame: BundleFrame, center: SIMD3<Float>, radius: Float, width: Int, height: Int) -> GrayMask? {
    guard let pixel = OrbitMath.project(center, pose: frame.pose, fx: frame.fl_x, fy: frame.fl_y, cx: frame.cx, cy: frame.cy) else { return nil }
    let depth = simd_distance(OrbitMath.position(frame.pose), center)
    let scale = Float(width) / Float(frame.w)
    return GrayMask.disk(width: width, height: height, center: pixel * scale, radius: frame.fl_x * radius / max(depth, 1e-3) * scale)
  }

  static func foregroundMask(for image: CGImage, frame: BundleFrame, center: SIMD3<Float>, radius: Float, points: [SIMD3<Float>]) -> GrayMask? {
    let fallback = sphereDisk(frame: frame, center: center, radius: radius * 0.6, width: frame.w, height: frame.h)
    let request = VNGenerateForegroundInstanceMaskRequest()
    let handler = VNImageRequestHandler(cgImage: image)
    guard (try? handler.perform([request])) != nil, let observation = request.results?.first else { return fallback }
    let labels = observation.instanceMask
    let votes = instanceVotes(labels: labels, frame: frame, center: center, points: points)
    guard let best = votes.max(by: { $0.value < $1.value }), best.value > 0 else { return fallback }
    let chosen = IndexSet(votes.filter { Float($0.value) >= Float(best.value) * 0.3 }.map(\.key))
    guard let scaled = try? observation.generateScaledMaskForImage(forInstances: chosen, from: handler) else { return fallback }
    return grayMask(from: scaled)
  }

  private static func instanceVotes(labels: CVPixelBuffer, frame: BundleFrame, center: SIMD3<Float>, points: [SIMD3<Float>]) -> [Int: Int] {
    CVPixelBufferLockBaseAddress(labels, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(labels, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(labels) else { return [:] }
    let width = CVPixelBufferGetWidth(labels)
    let height = CVPixelBufferGetHeight(labels)
    let rowBytes = CVPixelBufferGetBytesPerRow(labels)
    var votes: [Int: Int] = [:]
    let targets = points.isEmpty ? [center] : points + [center]
    for point in targets {
      guard let pixel = frame.project(point) else { continue }
      let x = min(width - 1, Int(pixel.x / Float(frame.w) * Float(width)))
      let y = min(height - 1, Int(pixel.y / Float(frame.h) * Float(height)))
      let label = Int(base.load(fromByteOffset: y * rowBytes + x, as: UInt8.self))
      if label > 0 { votes[label, default: 0] += 1 }
    }
    return votes
  }

  private static func grayMask(from buffer: CVPixelBuffer) -> GrayMask? {
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(buffer) else { return nil }
    let width = CVPixelBufferGetWidth(buffer)
    let height = CVPixelBufferGetHeight(buffer)
    let rowBytes = CVPixelBufferGetBytesPerRow(buffer)
    var values = [UInt8](repeating: 0, count: width * height)
    for y in 0..<height {
      let row = base.advanced(by: y * rowBytes).assumingMemoryBound(to: Float32.self)
      for x in 0..<width {
        values[y * width + x] = UInt8(min(max(row[x], 0), 1) * 255)
      }
    }
    return GrayMask(width: width, height: height, values: values)
  }

  /// Keeps the points that land on the object's mask in most photos that see them.
  static func consistentPoints(_ points: [SIMD3<Float>], frames: [BundleFrame], masks: [GrayMask?]) -> [SIMD3<Float>] {
    points.filter { point in
      var seen = 0
      var inside = 0
      for (frame, mask) in zip(frames, masks) {
        guard let mask, let pixel = frame.project(point) else { continue }
        seen += 1
        if mask.covers(pixel, imageWidth: frame.w, imageHeight: frame.h) { inside += 1 }
      }
      return seen > 0 && Float(inside) / Float(seen) >= maskAgreement
    }
  }

  private static func color(of point: SIMD3<Float>, frames: [BundleFrame], images: [CGImage?]) -> SIMD3<UInt8> {
    for (frame, image) in zip(frames, images) {
      guard let image, let pixel = frame.project(point), let rgb = PixelReader.rgb(image, at: pixel, frame: frame) else { continue }
      return rgb
    }
    return SIMD3(128, 128, 128)
  }
}

enum PixelReader {
  static func rgb(_ image: CGImage, at pixel: SIMD2<Float>, frame: BundleFrame) -> SIMD3<UInt8>? {
    let x = Int(pixel.x / Float(frame.w) * Float(image.width))
    let y = Int(pixel.y / Float(frame.h) * Float(image.height))
    guard let cropped = image.cropping(to: CGRect(x: x, y: y, width: 1, height: 1)) else { return nil }
    var bytes = [UInt8](repeating: 0, count: 4)
    let drawn = bytes.withUnsafeMutableBytes { buffer -> Bool in
      guard let context = CGContext(
        data: buffer.baseAddress, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
      ) else { return false }
      context.draw(cropped, in: CGRect(x: 0, y: 0, width: 1, height: 1))
      return true
    }
    return drawn ? SIMD3(bytes[0], bytes[1], bytes[2]) : nil
  }
}
