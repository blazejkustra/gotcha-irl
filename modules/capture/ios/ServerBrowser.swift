import dnssd
import Foundation
import Network

/// Finds Gotcha IRL reconstruction servers advertised over Bonjour on the local network, and tells
/// whether iOS blocked the search because Local Network access is off.
final class ServerBrowser: NSObject, NetServiceDelegate {
  static let serviceType = "_gotchairl._tcp"

  private let browser = NWBrowser(for: .bonjour(type: serviceType, domain: "local."), using: NWParameters())
  private var services: [NetService] = []
  private var found: [String: [String: String]] = [:]
  private var denied = false
  private var completion: (([String: Any]) -> Void)?

  func find(timeout: TimeInterval, completion: @escaping ([String: Any]) -> Void) {
    self.completion = completion
    browser.stateUpdateHandler = { [weak self] state in self?.update(state) }
    browser.browseResultsChangedHandler = { [weak self] results, _ in results.forEach { self?.resolve($0.endpoint) } }
    browser.start(queue: .main)
    DispatchQueue.main.asyncAfter(deadline: .now() + timeout) { self.finish() }
  }

  private func update(_ state: NWBrowser.State) {
    switch state {
    case .waiting(let error), .failed(let error):
      denied = error == .dns(DNSServiceErrorType(kDNSServiceErr_PolicyDenied))
    case .ready:
      denied = false
    default:
      break
    }
  }

  private func resolve(_ endpoint: NWEndpoint) {
    guard case let .service(name, type, domain, _) = endpoint,
          !services.contains(where: { $0.name == name }) else { return }
    let service = NetService(domain: domain, type: type, name: name)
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
    browser.cancel()
    services.forEach { $0.stop() }
    let servers = found.values.sorted { ($0["name"] ?? "") < ($1["name"] ?? "") }
    completion?(["servers": servers, "localNetworkDenied": denied && servers.isEmpty])
    completion = nil
  }
}
