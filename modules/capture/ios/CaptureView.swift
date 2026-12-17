import ARKit
import ExpoModulesCore
import SceneKit

/// Live camera preview for the shared capture session. Starts tracking while it is on screen.
final class CaptureView: ExpoView {
  private let preview = ARSCNView()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    preview.session = CaptureSession.shared.session
    preview.automaticallyUpdatesLighting = false
    preview.rendersCameraGrain = false
    preview.scene = SCNScene()
    addSubview(preview)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    preview.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      CaptureSession.shared.run()
    } else {
      CaptureSession.shared.pause()
    }
  }
}
