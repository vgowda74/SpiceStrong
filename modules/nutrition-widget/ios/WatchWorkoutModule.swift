import ExpoModulesCore
import WatchConnectivity

public final class WatchWorkoutModule: Module, WCSessionDelegate {
  private let queueKey = "spicestrong.watch.workout.commands"
  private let lock = NSLock()

  public func definition() -> ModuleDefinition {
    Name("WatchWorkout")
    OnCreate { self.activate() }

    AsyncFunction("status") { () -> [String: Bool] in
      guard WCSession.isSupported() else { return ["supported": false, "paired": false, "installed": false] }
      let session = WCSession.default
      return ["supported": true, "paired": session.isPaired, "installed": session.isWatchAppInstalled,
              "reachable": session.isReachable]
    }

    AsyncFunction("publishSnapshot") { (json: String) throws -> Bool in
      guard WCSession.isSupported(), let data = json.data(using: .utf8),
            let snapshot = try JSONSerialization.jsonObject(with: data) as? [String: Any],
            let safeSnapshot = Self.propertyListSafe(snapshot) as? [String: Any] else { return false }
      do { try WCSession.default.updateApplicationContext(["workoutSnapshot": safeSnapshot]); return true }
      catch { return false }
    }

    AsyncFunction("pendingCommands") { () -> String in
      self.lock.lock(); defer { self.lock.unlock() }
      let commands = UserDefaults.standard.array(forKey: self.queueKey) as? [[String: Any]] ?? []
      guard let data = try? JSONSerialization.data(withJSONObject: commands),
            let json = String(data: data, encoding: .utf8) else { return "[]" }
      return json
    }

    AsyncFunction("acknowledgeCommand") { (commandId: String) in
      self.lock.lock(); defer { self.lock.unlock() }
      let commands = UserDefaults.standard.array(forKey: self.queueKey) as? [[String: Any]] ?? []
      UserDefaults.standard.set(commands.filter { ($0["id"] as? String) != commandId }, forKey: self.queueKey)
    }
  }

  private func activate() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    session.delegate = self
    session.activate()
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

  public func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    enqueue(message)
  }
  public func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    enqueue(userInfo)
  }
  public func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}
  public func sessionDidBecomeInactive(_ session: WCSession) {}
  public func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}
