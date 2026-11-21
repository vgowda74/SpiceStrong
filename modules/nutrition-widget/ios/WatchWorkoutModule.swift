import ExpoModulesCore
import Foundation
import WatchConnectivity
import HealthKit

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

    AsyncFunction("publishExerciseImage") { (path: String, exerciseId: String) -> Bool in
      self.bridge.publishExerciseImage(path, exerciseId: exerciseId)
    }

    AsyncFunction("startWatchWorkout") { () async -> Bool in
      await self.bridge.startWatchWorkout()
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
  private let processedKey = "spicestrong.watch.workout.processedCommands"
  private let processedLimit = 1024
  private let lock = NSLock()
  private let healthStore = HKHealthStore()
  private var latestSnapshot: [String: Any]?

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
    lock.lock()
    latestSnapshot = safeSnapshot
    lock.unlock()
    return publishLatestSnapshot()
  }

  private func publishLatestSnapshot() -> Bool {
    lock.lock()
    let snapshot = latestSnapshot
    lock.unlock()
    guard let snapshot, WCSession.default.activationState == .activated else { return false }
    do { try WCSession.default.updateApplicationContext(["workoutSnapshot": snapshot]); return true }
    catch { return false }
  }

  func publishExerciseImage(_ path: String, exerciseId: String) -> Bool {
    guard WCSession.isSupported(), !exerciseId.isEmpty, exerciseId.count <= 128,
          let url = URL(string: path), url.isFileURL,
          let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return false }
    let file = url.standardizedFileURL.resolvingSymlinksInPath()
    let cachePath = cache.standardizedFileURL.resolvingSymlinksInPath().path + "/"
    guard file.path.hasPrefix(cachePath), file.pathExtension.lowercased() == "jpg",
          let attributes = try? FileManager.default.attributesOfItem(atPath: file.path),
          let size = attributes[.size] as? NSNumber, size.intValue > 0, size.intValue <= 2_000_000 else { return false }
    let session = WCSession.default
    guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return false }
    // Artwork has its own transfer so snapshots stay small and available immediately.
    // The cache file remains available while WatchConnectivity queues its copy.
    for transfer in session.outstandingFileTransfers {
      guard transfer.file.metadata?["kind"] as? String == "workoutExerciseImage",
            transfer.file.metadata?["exerciseId"] as? String == exerciseId else { continue }
      if transfer.file.fileURL.standardizedFileURL == file { return true }
      transfer.cancel()
    }
    session.transferFile(file, metadata: ["kind": "workoutExerciseImage", "exerciseId": exerciseId])
    return true
  }

  func startWatchWorkout() async -> Bool {
    guard WCSession.isSupported(), HKHealthStore.isHealthDataAvailable() else { return false }
    let session = WCSession.default
    for _ in 0..<6 {
      if session.activationState == .activated { break }
      try? await Task.sleep(nanoseconds: 500_000_000)
    }
    // A closed Watch app need not be reachable for HealthKit to launch it.
    guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return false }
    _ = publishLatestSnapshot()
    let configuration = HKWorkoutConfiguration()
    configuration.activityType = .traditionalStrengthTraining
    configuration.locationType = .indoor
    return await withCheckedContinuation { continuation in
      healthStore.startWatchApp(with: configuration) { success, _ in
        continuation.resume(returning: success)
      }
    }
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
    // A coalesced sensor reading may have disappeared since JS read the queue.
    guard let command = commands.first(where: { ($0["id"] as? String) == commandId }) else { return }
    UserDefaults.standard.set(commands.filter { ($0["id"] as? String) != commandId }, forKey: queueKey)
    // Live sensor traffic must not evict the durable action deduplication history.
    guard command["type"] as? String != "heartRate" else { return }
    // Immediate messages and background user-info deliveries carry the same ID.
    // Remember acknowledged IDs too, so a late background copy cannot re-log a set.
    var processed = UserDefaults.standard.stringArray(forKey: processedKey) ?? []
    processed.removeAll { $0 == commandId }
    processed.append(commandId)
    UserDefaults.standard.set(Array(processed.suffix(processedLimit)), forKey: processedKey)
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
    guard let id = command["id"] as? String, !id.isEmpty, id.count <= 128 else { return }
    lock.lock(); defer { lock.unlock() }
    var commands = UserDefaults.standard.array(forKey: queueKey) as? [[String: Any]] ?? []
    if command["type"] as? String == "heartRate" {
      guard let sessionId = command["sessionId"] as? String, !sessionId.isEmpty else { return }
      commands.removeAll { $0["type"] as? String == "heartRate" && $0["sessionId"] as? String == sessionId }
      commands.append(command)
      UserDefaults.standard.set(commands, forKey: queueKey)
      return
    }
    let processed = UserDefaults.standard.stringArray(forKey: processedKey) ?? []
    if processed.contains(id) {
      // Retrying an acknowledged action is safe and re-sends its latest receipt.
      DispatchQueue.global().async { _ = self.publishLatestSnapshot() }
      return
    }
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
  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    if activationState == .activated { _ = publishLatestSnapshot() }
  }
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) {
    if session.delegate === self { session.activate() }
  }
}
