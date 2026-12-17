import simd

/// Camera poses use ARKit's convention: camera-to-world, camera looks down -Z, +Y is up.
enum OrbitMath {
  static func position(_ pose: simd_float4x4) -> SIMD3<Float> {
    SIMD3(pose.columns.3.x, pose.columns.3.y, pose.columns.3.z)
  }

  static func forward(_ pose: simd_float4x4) -> SIMD3<Float> {
    -simd_normalize(SIMD3(pose.columns.2.x, pose.columns.2.y, pose.columns.2.z))
  }

  /// The point closest, in the least-squares sense, to every camera's line of sight.
  static func focusPoint(origins: [SIMD3<Float>], directions: [SIMD3<Float>]) -> SIMD3<Float>? {
    var matrix = simd_float3x3()
    var vector = SIMD3<Float>(repeating: 0)
    for (origin, direction) in zip(origins, directions) {
      let d = simd_normalize(direction)
      let projector = matrix_identity_float3x3 - simd_float3x3(columns: (d * d.x, d * d.y, d * d.z))
      matrix += projector
      vector += projector * origin
    }
    guard origins.count >= 2, abs(matrix.determinant) > 1e-6 else { return nil }
    return matrix.inverse * vector
  }

  static func median(_ values: [Float]) -> Float {
    let sorted = values.sorted()
    return sorted.isEmpty ? 0 : sorted[sorted.count / 2]
  }

  /// Azimuth of the camera around the vertical axis through the centre, in degrees 0..<360.
  static func azimuth(camera: SIMD3<Float>, center: SIMD3<Float>) -> Float {
    let degrees = atan2(camera.x - center.x, camera.z - center.z) * 180 / .pi
    return degrees < 0 ? degrees + 360 : degrees
  }

  /// Pixel position of a world point, or nil when it is behind the camera.
  static func project(_ point: SIMD3<Float>, pose: simd_float4x4, fx: Float, fy: Float, cx: Float, cy: Float) -> SIMD2<Float>? {
    let local = pose.inverse * SIMD4(point, 1)
    guard local.z < -1e-4 else { return nil }
    return SIMD2(fx * local.x / -local.z + cx, fy * -local.y / -local.z + cy)
  }
}
