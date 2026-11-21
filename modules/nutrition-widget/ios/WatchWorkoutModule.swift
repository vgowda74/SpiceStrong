import ExpoModulesCore
import Foundation
import WatchConnectivity

public final class WatchWorkoutModule: Module {
  // Expo's BaseModule is a pure Swift class. Objective-C delegates must live
  // on a separately retained NSObject rather than on the module itself.
  private let bridge = WatchWorkoutBridge()

  public func definition() -> ModuleDefinition {
    Name("WatchWorkout")
    OnCreate { self.bridge.activate() }
    OnDestroy { self.bridge.deactivate() }

    AsyncFunction("status") { () -> [String: Bool] in
      guard WCSession.isSupported() else { return ["supported": false, "paired": false, "installed": false] }
      let session = WCSession.default
      return ["supported": true, "paired": session.isPaired, "installed": session.isWatchAppInstalled,
              "reachable": session.isReachable]
    }

    AsyncFunction("publishSnapshot") { (json: String) throws -> Bool in
      try self.bridge.publishSnapshot(json)
    }

    AsyncFunction("pendingCommands") { () -> String in
      self.bridge.pendingCommands()
    }

    AsyncFunction("acknowledgeCommand") { (commandId: String) in
      self.bridge.acknowledgeCommand(commandId)
    }
  }
}

private final class WatchWorkoutBridge: NSObject, WCSessionDelegate {
  private let queueKey = "spicestrong.watch.workout.commands"
  private let lock = NSLock()

  func activate() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    // The default session is shared. Do not replace another feature's delegate.
    guard session.delegate == nil || session.delegate === self else { return }
    session.delegate = self
    session.activate()
  }

  func deactivate() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    if session.delegate === self { session.delegate = nil }
  }

  func publishSnapshot(_ json: String) throws -> Bool {
    guard WCSession.isSupported(), let data = json.data(using: .utf8),
          let snapshot = try JSONSerialization.jsonObject(with: data) as? [String: Any],
          let safeSnapshot = Self.propertyListSafe(snapshot) as? [String: Any] else { return false }
    do { try WCSession.default.updateApplicationContext(["workoutSnapshot": safeSnapshot]); return true }
    catch { return false }
  }

  func pendingCommands() -> String {
    lock.lock(); defer { lock.unlock() }
    let commands = UserDefaults.standard.array(forKey: queueKey) as? [[String: Any]] ?? []
    guard let data = try? JSONSerialization.data(withJSONObject: commands),
          let json = String(data: data, encoding: .utf8) else { return "[]" }
    return json
  }

  func acknowledgeCommand(_ commandId: String) {
    lock.lock(); defer { lock.unlock() }
    let commands = UserDefaults.standard.array(forKey: queueKey) as? [[String: Any]] ?? []
    UserDefaults.standard.set(commands.filter { ($0["id"] as? String) != commandId }, forKey: queueKey)
  }

  private static func propertyListSafe(_ value: Any) -> Any? {
    if value is NSNull { return nil }
    if let dictionary = value as? [String: Any] {
      return dictionary.reduce(into: [String: Any]()) { result, item in
        if let safe = propertyListSafe(item.value) { result[item.key] = safe }
      }
    }
    if let array = value as? [Any] { return array.compactMap(propertyListSafe) }
    return value
  }

  private func enqueue(_ command: [String: Any]) {
    guard let id = command["id"] as? String else { return }
    lock.lock(); defer { lock.unlock() }
    var commands = UserDefaults.standard.array(forKey: queueKey) as? [[String: Any]] ?? []
    guard !commands.contains(where: { ($0["id"] as? String) == id }) else { return }
    commands.append(command)
    UserDefaults.standard.set(commands, forKey: queueKey)
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    enqueue(message)
  }
  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    enqueue(userInfo)
  }
  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) {
    if session.delegate === self { session.activate() }
  }
}
