import CoreVideo
import simd

/// Decides which camera frames become training photos: sharp, steady, and seen from a new angle.
struct KeyframeSelector {
  static let maxKeyframes = 150
  static let minViewChangeDegrees: Float = 3.5
  static let minMoveMeters: Float = 0.06
  static let maxTurnDegreesPerSecond: Float = 45
  static let maxMoveMetersPerSecond: Float = 0.5
  static let sharpnessShare: Float = 0.55

  private(set) var poses: [simd_float4x4] = []
  private var sharpnessHistory: [Float] = []
  private var previous: (pose: simd_float4x4, time: Double)?

  var count: Int { poses.count }

  mutating func reset() {
    poses = []
    sharpnessHistory = []
    previous = nil
  }

  /// Turn and move speed since the last frame, in degrees and meters per second.
  mutating func motion(pose: simd_float4x4, time: Double) -> (turn: Float, move: Float) {
    defer { previous = (pose, time) }
    guard let previous, time > previous.time else { return (0, 0) }
    let seconds = Float(time - previous.time)
    let turn = Self.angleDegrees(OrbitMath.forward(previous.pose), OrbitMath.forward(pose)) / seconds
    let move = simd_distance(OrbitMath.position(previous.pose), OrbitMath.position(pose)) / seconds
    return (turn, move)
  }

  func isNewView(_ pose: simd_float4x4) -> Bool {
    guard poses.count < Self.maxKeyframes else { return false }
    let forward = OrbitMath.forward(pose)
    let position = OrbitMath.position(pose)
    return poses.allSatisfy { kept in
      Self.angleDegrees(OrbitMath.forward(kept), forward) >= Self.minViewChangeDegrees
        || simd_distance(OrbitMath.position(kept), position) >= Self.minMoveMeters
    }
  }

  func isSteady(turn: Float, move: Float) -> Bool {
    turn <= Self.maxTurnDegreesPerSecond && move <= Self.maxMoveMetersPerSecond
  }

  mutating func isSharp(_ sharpness: Float) -> Bool {
    sharpnessHistory.append(sharpness)
    if sharpnessHistory.count > 60 { sharpnessHistory.removeFirst() }
    return sharpness >= OrbitMath.median(sharpnessHistory) * Self.sharpnessShare
  }

  mutating func keep(_ pose: simd_float4x4) {
    poses.append(pose)
  }

  static func angleDegrees(_ a: SIMD3<Float>, _ b: SIMD3<Float>) -> Float {
    acos(min(1, max(-1, simd_dot(simd_normalize(a), simd_normalize(b))))) * 180 / .pi
  }

  /// Mean absolute horizontal and vertical gradient of the luma plane's centre, sampled sparsely.
  static func sharpness(of buffer: CVPixelBuffer) -> Float {
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    guard CVPixelBufferGetPlaneCount(buffer) > 0, let base = CVPixelBufferGetBaseAddressOfPlane(buffer, 0) else { return 0 }
    let width = CVPixelBufferGetWidthOfPlane(buffer, 0)
    let height = CVPixelBufferGetHeightOfPlane(buffer, 0)
    let rowBytes = CVPixelBufferGetBytesPerRowOfPlane(buffer, 0)
    let luma = base.assumingMemoryBound(to: UInt8.self)
    let x0 = width / 4, x1 = width * 3 / 4 - 1
    let y0 = height / 4, y1 = height * 3 / 4 - 1
    var total = 0
    var samples = 0
    for y in stride(from: y0, to: y1, by: 3) {
      for x in stride(from: x0, to: x1, by: 3) {
        let center = Int(luma[y * rowBytes + x])
        total += abs(center - Int(luma[y * rowBytes + x + 1])) + abs(center - Int(luma[(y + 1) * rowBytes + x]))
        samples += 1
      }
    }
    return samples > 0 ? Float(total) / Float(samples) : 0
  }
}
