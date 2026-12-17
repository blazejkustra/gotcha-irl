import Foundation

guard CommandLine.arguments.count == 2 else {
  print("usage: isolate <bundle-dir>")
  exit(2)
}
let bundle = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let started = Date()
do {
  let orbit = try ObjectIsolation.run(bundle: bundle)
  print(String(format: "center %@ radius %.3f, kept %d points, %.1f s", orbit.center.description, orbit.radius, orbit.keptPoints, Date().timeIntervalSince(started)))
} catch {
  print("failed: \(error.localizedDescription)")
  exit(1)
}
