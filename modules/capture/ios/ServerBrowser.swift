import Foundation

/// Finds Gotcha IRL reconstruction servers advertised over Bonjour on the local network.
final class ServerBrowser: NSObject, NetServiceBrowserDelegate, NetServiceDelegate {
  static let serviceType = "_gotchairl._tcp."

  private let browser = NetServiceBrowser()
  private var services: [NetService] = []
  private var found: [String: [String: String]] = [:]
  private var completion: (([[String: String]]) -> Void)?

  func find(timeout: TimeInterval, completion: @escaping ([[String: String]]) -> Void) {
    self.completion = completion
    browser.delegate = self
    browser.searchForServices(ofType: Self.serviceType, inDomain: "local.")
    DispatchQueue.main.asyncAfter(deadline: .now() + timeout) { self.finish() }
  }

  func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
    services.append(service)
    service.delegate = self
    service.resolve(withTimeout: 3)
  }

  func netServiceDidResolveAddress(_ sender: NetService) {
    guard let host = sender.hostName, sender.port > 0 else { return }
    let trimmed = host.hasSuffix(".") ? String(host.dropLast()) : host
    found[sender.name] = ["name": sender.name, "url": "http://\(trimmed):\(sender.port)"]
  }

  private func finish() {
    browser.stop()
    services.forEach { $0.stop() }
    completion?(found.values.sorted { ($0["name"] ?? "") < ($1["name"] ?? "") })
    completion = nil
  }
}
