import AVFoundation
import ExpoModulesCore

public class GotchaCaptureModule: Module {
  private var browsers: [ServerBrowser] = []

  public func definition() -> ModuleDefinition {
    Name("GotchaCapture")

    Events("onCaptureUpdate", "onIsolationProgress")

    OnCreate {
      CaptureSession.shared.onUpdate = { [weak self] update in
        self?.sendEvent("onCaptureUpdate", update.body.compactMapValues { $0 })
      }
    }

    Function("isSupported") {
      CaptureSession.isSupported
    }

    AsyncFunction("requestCameraAccess") { () async -> Bool in
      await AVCaptureDevice.requestAccess(for: .video)
    }

    AsyncFunction("start") { (bundleUri: URL) in
      try CaptureSession.shared.start(bundle: bundleUri)
    }

    AsyncFunction("finish") { () -> [String: Int] in
      let result = try CaptureSession.shared.finish()
      return ["keyframes": result.keyframes, "points": result.points]
    }

    AsyncFunction("cancel") {
      CaptureSession.shared.cancel()
    }

    AsyncFunction("isolate") { (bundleUri: URL) async throws -> [String: Any] in
      let orbit = try await Task.detached(priority: .userInitiated) {
        try ObjectIsolation.run(bundle: bundleUri) { [weak self] fraction in
          self?.sendEvent("onIsolationProgress", ["fraction": fraction])
        }
      }.value
      return ["center": orbit.center, "radius": orbit.radius, "keptPoints": orbit.keptPoints]
    }

    AsyncFunction("packTrainingImages") { (bundleUri: URL, width: Int) async throws -> [String: Any] in
      let packed = try await Task.detached(priority: .userInitiated) {
        try TrainingImages.pack(bundle: bundleUri, width: width)
      }.value
      return ["uri": packed.url.absoluteString, "width": packed.width, "height": packed.height, "count": packed.count]
    }

    AsyncFunction("findServers") { (timeoutMs: Double, promise: Promise) in
      let browser = ServerBrowser()
      browsers.append(browser)
      browser.find(timeout: timeoutMs / 1000) { [weak self] servers in
        self?.browsers.removeAll { $0 === browser }
        promise.resolve(servers)
      }
    }.runOnQueue(.main)

    View(CaptureView.self) {}
  }
}
