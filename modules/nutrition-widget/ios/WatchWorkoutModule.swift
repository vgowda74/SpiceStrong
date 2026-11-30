import ExpoModulesCore
import Foundation
import WatchConnectivity
import HealthKit
import Speech

public final class WatchWorkoutModule: Module {
  // Expo's BaseModule is a pure Swift class. Objective-C delegates must live
  // on a separately retained NSObject rather than on the module itself.
  private let bridge = WatchWorkoutBridge()

  public func definition() -> ModuleDefinition {
    Name("WatchWorkout")
    OnCreate { self.bridge.activate() }
    OnDestroy { self.bridge.deactivate() }

    AsyncFunction("status") { () -> [String: Bool] in
      self.bridge.status()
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
    AsyncFunction("transcribeSetAudio") { (base64: String) async throws -> String in
      try await self.bridge.transcribeSetAudio(base64)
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
  private let publicationQueue = DispatchQueue(label: "com.spicestrong.watch.snapshot-publication")
  private let healthStore = HKHealthStore()
  private var latestSnapshot: [String: Any]?
  private var capabilityWatchDirectory: String?
  private var capabilityRequestId = UUID().uuidString
  private var videoTrackingSupported = false
  private var runningSupported = false

  func status() -> [String: Bool] {
    guard WCSession.isSupported() else {
      return ["supported": false, "paired": false, "installed": false, "reachable": false, "videoTrackingSupported": false]
    }
    let session = WCSession.default
    refreshWatchIdentity(session)
    _ = publishLatestSnapshot()
    lock.lock()
    let supportsVideo = videoTrackingSupported
    let supportsRunning = runningSupported
    lock.unlock()
    return ["supported": true, "paired": session.isPaired, "installed": session.isWatchAppInstalled,
            "reachable": session.isReachable, "videoTrackingSupported": supportsVideo, "runningSupported": supportsRunning]
  }

  private func refreshWatchIdentity(_ session: WCSession, forceReset: Bool = false) {
    // watchDirectoryURL is specific to the currently paired Watch. Never reuse
    // a previous Watch's advertised features after switching/unpairing devices.
    let directory = session.isPaired ? session.watchDirectoryURL?.path : nil
    lock.lock(); defer { lock.unlock() }
    if forceReset || capabilityWatchDirectory != directory {
      // Installation/reachability callbacks can concern the same Watch. Keep
      // that workout, but withhold video until the new nonce is confirmed.
      if capabilityWatchDirectory != nil && capabilityWatchDirectory != directory { latestSnapshot = nil }
      capabilityWatchDirectory = directory
      capabilityRequestId = UUID().uuidString
      videoTrackingSupported = false
      runningSupported = false
    }
    if directory == nil || !session.isWatchAppInstalled { videoTrackingSupported = false; runningSupported = false }
  }

  func activate() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    // The default session is shared. Do not replace another feature's delegate.
    guard session.delegate == nil || session.delegate === self else { return }
    session.delegate = self
    refreshWatchIdentity(session)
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
    refreshWatchIdentity(WCSession.default)
    lock.lock()
    if safeSnapshot["mode"] as? String == "running" && !runningSupported {
      // Let an already negotiated run stop even while capabilities reconnect.
      guard safeSnapshot["status"] as? String != "active",
            latestSnapshot?["mode"] as? String == "running",
            safeSnapshot["sessionId"] as? String == latestSnapshot?["sessionId"] as? String else { lock.unlock(); return false }
    }
    if safeSnapshot["mode"] as? String == "video" && !videoTrackingSupported {
      // A previously negotiated session may still need its terminal snapshot;
      // never authorize a new video session for an unknown/older Watch.
      guard safeSnapshot["status"] as? String == "ended",
            latestSnapshot?["mode"] as? String == "video",
            safeSnapshot["sessionId"] as? String == latestSnapshot?["sessionId"] as? String else { lock.unlock(); return false }
    }
    if safeSnapshot["status"] as? String != "active",
       let currentId = latestSnapshot?["sessionId"] as? String,
       let nextId = safeSnapshot["sessionId"] as? String, currentId != nextId { lock.unlock(); return false }
    latestSnapshot = safeSnapshot
    lock.unlock()
    // Acceptance means this snapshot owns the queued context, even when the
    // connection is temporarily unavailable. A later terminal snapshot must be
    // able to release that same session instead of rolling its JS lease back.
    _ = publishLatestSnapshot()
    return true
  }

  private func publishLatestSnapshot() -> Bool {
    // Capability replies and action retries can publish on different queues.
    // Read the newest snapshot inside the same serial section as the native
    // context write so an older callback cannot overwrite a newer workout.
    publicationQueue.sync {
      guard WCSession.isSupported() else { return false }
      let session = WCSession.default
      refreshWatchIdentity(session)
      lock.lock()
      let snapshot = latestSnapshot
      let requestId = capabilityRequestId
      let supportsVideo = videoTrackingSupported
      let supportsRunning = runningSupported
      lock.unlock()
      guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return false }
      var context: [String: Any] = ["watchCapabilityRequest": requestId]
      if let snapshot,
         (snapshot["mode"] as? String != "running" || supportsRunning || snapshot["status"] as? String != "active"),
         (snapshot["mode"] as? String != "video" || supportsVideo || snapshot["status"] as? String == "ended") {
        context["workoutSnapshot"] = snapshot
      }
      do {
        try session.updateApplicationContext(context)
        if session.isReachable { session.sendMessage(["watchCapabilityRequest": requestId], replyHandler: nil, errorHandler: { _ in }) }
        return true
      }
      catch { return false }
    }
  }

  private func receiveCapabilities(_ message: [String: Any]) -> Bool {
    guard let capabilities = message["watchCapabilities"] as? [String: Any] else { return false }
    let session = WCSession.default
    refreshWatchIdentity(session)
    lock.lock()
    guard session.isPaired, session.isWatchAppInstalled, capabilityWatchDirectory != nil,
          capabilities["requestId"] as? String == capabilityRequestId else { lock.unlock(); return true }
    let supported = capabilities["videoTracking"] as? Bool == true
    let running = capabilities["running"] as? Bool == true
    let changed = supported != videoTrackingSupported || running != runningSupported
    videoTrackingSupported = supported
    runningSupported = running
    lock.unlock()
    if changed { _ = publishLatestSnapshot() }
    return true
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
    refreshWatchIdentity(session)
    lock.lock()
    let snapshot = latestSnapshot
    let supportsVideo = videoTrackingSupported
    let supportsRunning = runningSupported
    lock.unlock()
    guard let snapshot, snapshot["status"] as? String == "active" else { return false }
    if snapshot["mode"] as? String == "video" && !supportsVideo { return false }
    if snapshot["mode"] as? String == "running" && !supportsRunning { return false }
    _ = publishLatestSnapshot()
    let configuration = HKWorkoutConfiguration()
    if snapshot["mode"] as? String == "running" { configuration.activityType = .running }
    else if snapshot["mode"] as? String == "video" {
      switch snapshot["activityType"] as? String {
      case "yoga": configuration.activityType = .yoga
      case "mindAndBody": configuration.activityType = .mindAndBody
      default: configuration.activityType = .other
      }
    } else { configuration.activityType = .traditionalStrengthTraining }
    configuration.locationType = snapshot["mode"] as? String == "running" ? .unknown : .indoor
    return await withCheckedContinuation { continuation in
      healthStore.startWatchApp(with: configuration) { success, _ in
        continuation.resume(returning: success)
      }
    }
  }

  func transcribeSetAudio(_ base64: String) async throws -> String {
    guard base64.count <= 60_000, let data = Data(base64Encoded: base64), !data.isEmpty, data.count <= 40_000 else {
      throw NSError(domain: "WatchWorkout", code: 1, userInfo: [NSLocalizedDescriptionKey: "Try a shorter voice recording."])
    }
    let permission = await withCheckedContinuation { (continuation: CheckedContinuation<SFSpeechRecognizerAuthorizationStatus, Never>) in
      DispatchQueue.main.async {
        SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
      }
    }
    guard permission == .authorized else {
      throw NSError(domain: "WatchWorkout", code: 2, userInfo: [NSLocalizedDescriptionKey: "Allow Speech Recognition for SpiceStrong in iPhone Settings, then try again."])
    }
    let file = FileManager.default.temporaryDirectory.appendingPathComponent("watch-set-\(UUID().uuidString).m4a")
    try data.write(to: file, options: .atomic)
    defer { try? FileManager.default.removeItem(at: file) }
    return try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<String, Error>) in
      DispatchQueue.main.async {
        let locale = Locale(identifier: Locale.preferredLanguages.first ?? "en-US")
        guard let recognizer = SFSpeechRecognizer(locale: locale) ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US")), recognizer.isAvailable else {
          continuation.resume(throwing: NSError(domain: "WatchWorkout", code: 3, userInfo: [NSLocalizedDescriptionKey: "Speech recognition is unavailable. Try again shortly."]))
          return
        }
        recognizer.queue = .main
        let request = SFSpeechURLRecognitionRequest(url: file)
        request.shouldReportPartialResults = false
        request.taskHint = .dictation
        var task: SFSpeechRecognitionTask?
        var finished = false
        let finish: (String?, Error?) -> Void = { text, error in
          guard !finished else { return }
          finished = true
          task?.cancel()
          if let text, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { continuation.resume(returning: text) }
          else { continuation.resume(throwing: error ?? NSError(domain: "WatchWorkout", code: 4, userInfo: [NSLocalizedDescriptionKey: "No speech was recognized. Try saying 12 reps at 20 pounds."])) }
        }
        task = recognizer.recognitionTask(with: request) { result, error in
          DispatchQueue.main.async {
            if let error { finish(nil, error) }
            else if let result, result.isFinal { finish(result.bestTranscription.formattedString, nil) }
          }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) {
          _ = recognizer // Retain the recognizer until completion or timeout.
          finish(nil, NSError(domain: "WatchWorkout", code: 5, userInfo: [NSLocalizedDescriptionKey: "Speech recognition took too long. Try again."]))
        }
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
    if !receiveCapabilities(message) { enqueue(message) }
  }
  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    _ = receiveCapabilities(applicationContext)
  }
  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    if !receiveCapabilities(userInfo) { enqueue(userInfo) }
  }
  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    refreshWatchIdentity(session)
    if activationState == .activated { _ = publishLatestSnapshot() }
  }
  func sessionWatchStateDidChange(_ session: WCSession) {
    refreshWatchIdentity(session, forceReset: true)
    _ = publishLatestSnapshot()
  }
  func sessionDidBecomeInactive(_ session: WCSession) { refreshWatchIdentity(session, forceReset: true) }
  func sessionDidDeactivate(_ session: WCSession) {
    refreshWatchIdentity(session, forceReset: true)
    if session.delegate === self { session.activate() }
  }
}
