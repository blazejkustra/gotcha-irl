import ARKit
import CoreImage
import Foundation
import UniformTypeIdentifiers

struct CaptureUpdate {
  var tracking: String
  var trackingReason: String?
  var keyframes: Int
  var azimuth: Float?
  var turnSpeed: Float
  var moveSpeed: Float
  var sharpness: Float
  var dark: Bool
  var hot: Bool

  var body: [String: Any?] {
    [
      "tracking": tracking, "trackingReason": trackingReason, "keyframes": keyframes, "azimuth": azimuth,
      "turnSpeed": turnSpeed, "moveSpeed": moveSpeed, "sharpness": sharpness, "dark": dark,
      "hot": hot,
    ]
  }
}

struct CaptureResult {
  var keyframes: Int
  var points: Int
}

enum CaptureError: LocalizedError {
  case unsupported
  case notRecording
  case tooFewPhotos(Int)

  var errorDescription: String? {
    switch self {
    case .unsupported: return "This device can't track the camera in 3D."
    case .notRecording: return "No scan is being recorded."
    case .tooFewPhotos(let count): return "Only \(count) sharp photos were taken. Walk a slower, fuller circle."
    }
  }
}

/// Runs ARKit world tracking (no LiDAR), saves well-spread sharp keyframes with their poses and
/// intrinsics, and collects ARKit's feature points for the object isolation step.
final class CaptureSession: NSObject, ARSessionDelegate {
  static let shared = CaptureSession()
  static let photoLongEdge: CGFloat = 1280
  static let minKeyframes = 40
  static let maxFeaturePoints = 200_000
  static let darkAmbientIntensity: CGFloat = 250

  let session = ARSession()
  var onUpdate: ((CaptureUpdate) -> Void)?

  private let queue = DispatchQueue(label: "app.gotchairl.capture")
  private let writer = DispatchQueue(label: "app.gotchairl.capture.writer")
  private let context = CIContext(options: [.useSoftwareRenderer: false])
  private var selector = KeyframeSelector()
  private var bundle: URL?
  private var frames: [BundleFrame] = []
  private var featurePoints: [UInt64: SIMD3<Float>] = [:]
  private var lastUpdate: Double = 0
  private var running = false

  static var isSupported: Bool { ARWorldTrackingConfiguration.isSupported }

  override private init() {
    super.init()
    session.delegate = self
    session.delegateQueue = queue
  }

  func run() {
    guard Self.isSupported else { return }
    let configuration = ARWorldTrackingConfiguration()
    configuration.isAutoFocusEnabled = true
    configuration.isLightEstimationEnabled = true
    if let format = ARWorldTrackingConfiguration.supportedVideoFormats.first(where: { $0.imageResolution.width == 1920 }) {
      configuration.videoFormat = format
    }
    session.run(configuration, options: [.resetTracking, .removeExistingAnchors])
    running = true
  }

  func pause() {
    session.pause()
    running = false
    queue.async { self.bundle = nil }
  }

  func start(bundle url: URL) throws {
    guard Self.isSupported else { throw CaptureError.unsupported }
    try FileManager.default.createDirectory(at: url.appendingPathComponent("images"), withIntermediateDirectories: true)
    if !running { run() }
    queue.sync {
      selector.reset()
      frames = []
      featurePoints = [:]
      bundle = url
    }
  }

  func finish() throws -> CaptureResult {
    let (url, frames, points) = queue.sync { () -> (URL?, [BundleFrame], [SIMD3<Float>]) in
      defer { bundle = nil }
      return (bundle, self.frames, Array(featurePoints.values))
    }
    guard let url else { throw CaptureError.notRecording }
    writer.sync {}
    let kept = frames.filter { FileManager.default.fileExists(atPath: url.appendingPathComponent($0.file_path).path) }
    guard kept.count >= Self.minKeyframes else { throw CaptureError.tooFewPhotos(kept.count) }
    let transforms = BundleTransforms(frames: kept, ply_file_path: nil, gotcha: BundleInfo(version: 1, source: "arkit", orbit: nil))
    try BundleFiles.writeTransforms(transforms, to: url)
    try BundleFiles.writePoints(points, to: url.appendingPathComponent("raw-points.ply"))
    return CaptureResult(keyframes: kept.count, points: points.count)
  }

  func cancel() {
    queue.sync { bundle = nil }
  }

  func session(_ session: ARSession, didUpdate frame: ARFrame) {
    let pose = frame.camera.transform
    let (turn, move) = selector.motion(pose: pose, time: frame.timestamp)
    let tracking = Self.describe(frame.camera.trackingState)
    let dark = (frame.lightEstimate?.ambientIntensity ?? 1000) < Self.darkAmbientIntensity
    var sharpness: Float = 0

    if bundle != nil, tracking.state == "normal" {
      collectFeaturePoints(frame)
      if selector.isNewView(pose), selector.isSteady(turn: turn, move: move) {
        sharpness = KeyframeSelector.sharpness(of: frame.capturedImage)
        if selector.isSharp(sharpness) { saveKeyframe(frame) }
      }
    }

    guard frame.timestamp - lastUpdate >= 0.1 else { return }
    lastUpdate = frame.timestamp
    let update = CaptureUpdate(
      tracking: tracking.state, trackingReason: tracking.reason, keyframes: selector.count, azimuth: currentAzimuth(pose),
      turnSpeed: turn, moveSpeed: move, sharpness: sharpness, dark: dark,
      hot: ProcessInfo.processInfo.thermalState.rawValue >= ProcessInfo.ThermalState.serious.rawValue
    )
    DispatchQueue.main.async { self.onUpdate?(update) }
  }

  func sessionShouldAttemptRelocalization(_ session: ARSession) -> Bool {
    true
  }

  private func currentAzimuth(_ pose: simd_float4x4) -> Float? {
    let recent = selector.poses.suffix(40)
    guard recent.count >= 6,
          let center = OrbitMath.focusPoint(origins: recent.map(OrbitMath.position), directions: recent.map(OrbitMath.forward))
    else { return nil }
    return OrbitMath.azimuth(camera: OrbitMath.position(pose), center: center)
  }

  private func collectFeaturePoints(_ frame: ARFrame) {
    guard let cloud = frame.rawFeaturePoints, featurePoints.count < Self.maxFeaturePoints else { return }
    for (identifier, point) in zip(cloud.identifiers, cloud.points) {
      featurePoints[identifier] = point
    }
  }

  private func saveKeyframe(_ frame: ARFrame) {
    guard let bundle else { return }
    let index = selector.count + 1
    let resolution = frame.camera.imageResolution
    let scale = Self.photoLongEdge / max(resolution.width, resolution.height)
    let image = CIImage(cvPixelBuffer: frame.capturedImage).transformed(by: CGAffineTransform(scaleX: scale, y: scale))
    guard let picture = context.createCGImage(image, from: image.extent.integral) else { return }
    let name = String(format: "images/frame-%03d.jpg", index)
    let intrinsics = frame.camera.intrinsics
    frames.append(BundleFrame(
      file_path: name,
      transform_matrix: BundleFrame.rows(frame.camera.transform),
      fl_x: intrinsics[0][0] * Float(scale), fl_y: intrinsics[1][1] * Float(scale),
      cx: intrinsics[2][0] * Float(scale), cy: intrinsics[2][1] * Float(scale),
      w: picture.width, h: picture.height
    ))
    selector.keep(frame.camera.transform)
    let url = bundle.appendingPathComponent(name)
    writer.async { try? BundleFiles.writeImage(picture, to: url, type: .jpeg, quality: 0.85) }
  }

  static func describe(_ state: ARCamera.TrackingState) -> (state: String, reason: String?) {
    switch state {
    case .normal: return ("normal", nil)
    case .notAvailable: return ("notAvailable", nil)
    case .limited(let reason):
      switch reason {
      case .excessiveMotion: return ("limited", "excessiveMotion")
      case .insufficientFeatures: return ("limited", "insufficientFeatures")
      case .initializing: return ("limited", "initializing")
      case .relocalizing: return ("limited", "relocalizing")
      @unknown default: return ("limited", nil)
      }
    }
  }
}
