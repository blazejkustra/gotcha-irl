import CoreGraphics
import Foundation
import ImageIO
import simd
import UniformTypeIdentifiers

/// A capture on disk, in the nerfstudio layout that splat trainers read: `transforms.json`,
/// `images/`, `masks/`, `raw-points.ply` (ARKit feature points) and `points.ply` (the object only).
struct BundleFrame: Codable {
  var file_path: String
  var transform_matrix: [[Float]]
  var fl_x: Float
  var fl_y: Float
  var cx: Float
  var cy: Float
  var w: Int
  var h: Int

  var pose: simd_float4x4 {
    simd_float4x4(columns: (
      SIMD4(transform_matrix[0][0], transform_matrix[1][0], transform_matrix[2][0], transform_matrix[3][0]),
      SIMD4(transform_matrix[0][1], transform_matrix[1][1], transform_matrix[2][1], transform_matrix[3][1]),
      SIMD4(transform_matrix[0][2], transform_matrix[1][2], transform_matrix[2][2], transform_matrix[3][2]),
      SIMD4(transform_matrix[0][3], transform_matrix[1][3], transform_matrix[2][3], transform_matrix[3][3])
    ))
  }

  static func rows(_ pose: simd_float4x4) -> [[Float]] {
    (0..<4).map { row in (0..<4).map { column in pose[column][row] } }
  }

  func project(_ point: SIMD3<Float>) -> SIMD2<Float>? {
    guard let pixel = OrbitMath.project(point, pose: pose, fx: fl_x, fy: fl_y, cx: cx, cy: cy),
          pixel.x >= 0, pixel.y >= 0, pixel.x < Float(w), pixel.y < Float(h) else { return nil }
    return pixel
  }
}

struct BundleOrbit: Codable {
  var center: [Float]
  var radius: Float
  var keptPoints: Int
}

struct BundleInfo: Codable {
  var version: Int
  var source: String
  var orbit: BundleOrbit?
}

struct BundleTransforms: Codable {
  var camera_model = "PINHOLE"
  var frames: [BundleFrame]
  var ply_file_path: String?
  var gotcha: BundleInfo
}

struct ColoredPoint {
  var position: SIMD3<Float>
  var color: SIMD3<UInt8>
}

enum BundleFiles {
  static func readTransforms(_ bundle: URL) throws -> BundleTransforms {
    try JSONDecoder().decode(BundleTransforms.self, from: Data(contentsOf: bundle.appendingPathComponent("transforms.json")))
  }

  static func writeTransforms(_ transforms: BundleTransforms, to bundle: URL) throws {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
    try encoder.encode(transforms).write(to: bundle.appendingPathComponent("transforms.json"), options: .atomic)
  }

  static func writePoints(_ positions: [SIMD3<Float>], to url: URL) throws {
    var data = Data("ply\nformat binary_little_endian 1.0\nelement vertex \(positions.count)\nproperty float x\nproperty float y\nproperty float z\nend_header\n".utf8)
    for position in positions {
      withUnsafeBytes(of: position.x) { data.append(contentsOf: $0) }
      withUnsafeBytes(of: position.y) { data.append(contentsOf: $0) }
      withUnsafeBytes(of: position.z) { data.append(contentsOf: $0) }
    }
    try data.write(to: url, options: .atomic)
  }

  static func writeColoredPoints(_ points: [ColoredPoint], to url: URL) throws {
    var data = Data("ply\nformat binary_little_endian 1.0\nelement vertex \(points.count)\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n".utf8)
    for point in points {
      for value in [point.position.x, point.position.y, point.position.z] {
        withUnsafeBytes(of: value) { data.append(contentsOf: $0) }
      }
      data.append(contentsOf: [point.color.x, point.color.y, point.color.z])
    }
    try data.write(to: url, options: .atomic)
  }

  /// Reads the xyz floats of a binary PLY whose first three properties are x, y, z floats.
  static func readPositions(_ url: URL) throws -> [SIMD3<Float>] {
    let data = try Data(contentsOf: url)
    guard let headerEnd = data.range(of: Data("end_header\n".utf8)) else { return [] }
    let header = String(decoding: data[..<headerEnd.lowerBound], as: UTF8.self)
    let count = header.split(separator: "\n").compactMap { line -> Int? in
      let parts = line.split(separator: " ")
      return parts.count == 3 && parts[0] == "element" && parts[1] == "vertex" ? Int(parts[2]) : nil
    }.first ?? 0
    let stride = header.split(separator: "\n").filter { $0.hasPrefix("property float") }.count * 4
    let body = data[headerEnd.upperBound...]
    return body.withUnsafeBytes { raw in
      (0..<count).map { index in
        let base = index * stride
        return SIMD3(
          raw.loadUnaligned(fromByteOffset: base, as: Float.self),
          raw.loadUnaligned(fromByteOffset: base + 4, as: Float.self),
          raw.loadUnaligned(fromByteOffset: base + 8, as: Float.self)
        )
      }
    }
  }

  static func loadImage(_ url: URL) -> CGImage? {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
    return CGImageSourceCreateImageAtIndex(source, 0, nil)
  }

  static func writeImage(_ image: CGImage, to url: URL, type: UTType, quality: Double = 0.9) throws {
    guard let destination = CGImageDestinationCreateWithURL(url as CFURL, type.identifier as CFString, 1, nil) else {
      throw CocoaError(.fileWriteUnknown)
    }
    CGImageDestinationAddImage(destination, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
    guard CGImageDestinationFinalize(destination) else { throw CocoaError(.fileWriteUnknown) }
  }
}
