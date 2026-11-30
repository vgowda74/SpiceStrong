import SwiftUI
import WatchConnectivity
import HealthKit
import WatchKit
import AVFoundation

@main
struct SpiceStrongWatchApp: App {
  @WKApplicationDelegateAdaptor(WatchWorkoutAppDelegate.self) private var delegate
  var body: some Scene { WindowGroup { WatchWorkoutView().environmentObject(delegate.model) } }
}

@MainActor
final class WatchWorkoutAppDelegate: NSObject, WKApplicationDelegate {
  let model = WatchWorkoutModel()

  nonisolated func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
    Task { @MainActor in
      // The initial snapshot and this launch callback can race. Both use the
      // same model and its guarded sensor startup, never a second WCSession.
      if model.active { await model.startHealthWorkout(age: model.snapshot["age"] as? Int) }
    }
  }
}

@MainActor
final class WatchWorkoutModel: NSObject, ObservableObject, WCSessionDelegate, AVSpeechSynthesizerDelegate {
  @Published var snapshot: [String: Any] = [:]
  @Published var status = "Open a workout on your iPhone"
  @Published var pendingActionId: String?
  @Published var actionError = ""
  @Published var heartRate: Double?
  @Published var heartRateAt: Date?
  @Published var finishingWorkout = false
  @Published private(set) var dictatingSet = false
  @Published private(set) var voiceLevel: Double = 0
  private var voiceRecorder: AVAudioRecorder?
  private var voiceRecordingURL: URL?
  private var voiceRecordingDraft: WatchSetEntryDraft?
  private var voiceRecordingToken: UUID?
  private var voiceMeterTimer: Timer?
  private var voiceLimitTimer: Timer?
  @Published private(set) var setEntry: WatchSetEntryDraft?
  @Published private var imagePaths: [String: String] = [:]
  private var recorder: WatchHealthRecorder?
  private var recorderSessionId: String?
  private var recorderAge: Int?
  private var recorderVideoMode = false
  private var startingHealthWorkout = false
  private var lastHeartRateSent = Date.distantPast
  private var pendingCommand: [String: Any]?
  private var pendingSince: Date?
  @Published private var stoppedVideoSessions: [String: Double] = [:]
  @Published private var runningJournals: [String: [[String: Any]]] = [:]
  private var runningTimer: Timer?
  private let runningSpeech = AVSpeechSynthesizer()
  private var runningCue = ""
  private var announcedRunningId: String?

  override init() {
    super.init()
    runningSpeech.delegate = self
    imagePaths = UserDefaults.standard.dictionary(forKey: "workoutExerciseImages") as? [String: String] ?? [:]
    stoppedVideoSessions = UserDefaults.standard.dictionary(forKey: "stoppedVideoWorkoutSessions") as? [String: Double] ?? [:]
    runningJournals = UserDefaults.standard.dictionary(forKey: "runningWorkoutJournals") as? [String: [[String: Any]]] ?? [:]
    if let saved = UserDefaults.standard.dictionary(forKey: "runningWorkoutSnapshot") { snapshot = saved }
    guard WCSession.isSupported() else { status = "Watch connection unavailable"; return }
    WCSession.default.delegate = self
    WCSession.default.activate()
    runningTimer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
      Task { @MainActor in self?.tickRunning() }
    }
  }

  var active: Bool { snapshot["status"] as? String == "active" }
  var videoMode: Bool { snapshot["mode"] as? String == "video" }
  var runningMode: Bool { snapshot["mode"] as? String == "running" }
  var runningEvents: [[String: Any]] { runningJournals[snapshot["sessionId"] as? String ?? ""] ?? [] }
  var runningPhase: String { runningControl.phase }
  private var runningControl: (phase: String, since: Double, target: Double, deadline: Double, end: Double) {
    let start = snapshot["startedAt"] as? Double ?? Date().timeIntervalSince1970 * 1000
    let run = snapshot["runSeconds"] as? Double ?? 60
    let walk = snapshot["walkSeconds"] as? Double ?? 90
    var phase = "run"; var since = start; var target = run
    for event in runningEvents {
      let next = event["phase"] as? String ?? "run"
      if next != phase { phase = next; since = event["at"] as? Double ?? since; target = phase == "walk" ? walk : run }
      if let override = event["targetSeconds"] as? Double, override.isFinite, override >= 15, override <= 3600 { target = override }
    }
    let end = start + (snapshot["targetMinutes"] as? Double ?? 30) * 60_000
    return (phase, since, target, min(end, since + target * 1000), end)
  }
  var runningEnded: Bool { !active || runningPhase == "finish" }
  func runningElapsed(at date: Date, total: Bool = false) -> Int {
    let start = snapshot["startedAt"] as? Double ?? date.timeIntervalSince1970 * 1000
    let since = total ? start : runningControl.since
    let end = runningPhase == "finish" ? (runningEvents.last?["at"] as? Double ?? start) : date.timeIntervalSince1970 * 1000
    return Int(max(0, min(604_800, (end - since) / 1000)))
  }
  func runningRemaining(at date: Date) -> Int {
    Int(max(0, ceil((runningControl.deadline - date.timeIntervalSince1970 * 1000) / 1000)))
  }
  private func speakRunning(_ message: String) {
    WKInterfaceDevice.current().play(.notification)
    try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
    try? AVAudioSession.sharedInstance().setActive(true)
    runningSpeech.stopSpeaking(at: .immediate)
    let utterance = AVSpeechUtterance(string: message)
    utterance.voice = AVSpeechSynthesisVoice(language: "en-US")
    runningSpeech.speak(utterance)
  }
  nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
    Task { @MainActor in
      if !runningSpeech.isSpeaking { try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation]) }
    }
  }
  private func tickRunning() {
    guard runningMode, !runningEnded, snapshot["controller"] as? String == "watch", let id = snapshot["sessionId"] as? String,
          let start = snapshot["startedAt"] as? Double else { return }
    let now = Date().timeIntervalSince1970 * 1000
    var latestPhase: String?
    for _ in 0..<500 {
      let control = runningControl
      if control.phase == "finish" || control.deadline > now { break }
      let next = control.deadline >= control.end ? "finish" : control.phase == "run" ? "walk" : "run"
      mergeRunning([["id": "\(id):\(Int64(control.deadline)):\(next)", "at": control.deadline, "phase": next]], sessionId: id, start: start)
      latestPhase = next
    }
    if let phase = latestPhase {
      send("runningUpdate", fields: ["runningEvents": runningEvents])
      speakRunning(phase == "finish" ? "Session complete. Time to cool down." : phase == "run" ? "Start running." : "Walk and recover.")
      if phase == "finish" { finishHealthWorkout() }
      return
    }
    let left = runningRemaining(at: Date())
    let key = "\(runningControl.since):\(runningControl.target):\(left)"
    if [10, 3, 2, 1].contains(left), key != runningCue {
      runningCue = key; speakRunning(left == 10 ? "Ten seconds left." : String(left))
    }
  }
  func extendRunning() {
    guard runningMode, !runningEnded, runningPhase == "run", let id = snapshot["sessionId"] as? String,
          let start = snapshot["startedAt"] as? Double else { return }
    snapshot["controller"] = "watch"
    UserDefaults.standard.set(snapshot, forKey: "runningWorkoutSnapshot")
    mergeRunning([["id": UUID().uuidString, "at": floor(Date().timeIntervalSince1970 * 1000), "phase": "run",
      "targetSeconds": min(3600, runningControl.target + 60)]], sessionId: id, start: start)
    send("runningUpdate", fields: ["runningEvents": runningEvents])
  }
  private func mergeRunning(_ incoming: [[String: Any]], sessionId: String, start: Double) {
    var byId: [String: [String: Any]] = [:]
    for event in (runningJournals[sessionId] ?? []) + incoming {
      guard let id = event["id"] as? String, let at = event["at"] as? Double, at.isFinite,
            at >= start, at <= Date().timeIntervalSince1970 * 1000 + 60_000,
            ["run", "walk", "finish"].contains(event["phase"] as? String ?? "") else { continue }
      if byId[id] == nil { byId[id] = event }
    }
    let sorted = byId.values.sorted { left, right in
      let a = left["at"] as? Double ?? 0; let b = right["at"] as? Double ?? 0
      return a == b ? (left["id"] as? String ?? "") < (right["id"] as? String ?? "") : a < b
    }
    var result: [[String: Any]] = []
    for event in sorted {
      result.append(event)
      if event["phase"] as? String == "finish" { break }
    }
    runningJournals[sessionId] = result
    if runningJournals.count > 32,
       let oldest = runningJournals.filter({ $0.key != sessionId }).min(by: {
         ($0.value.last?["at"] as? Double ?? 0) < ($1.value.last?["at"] as? Double ?? 0)
       })?.key { runningJournals.removeValue(forKey: oldest) }
    UserDefaults.standard.set(runningJournals, forKey: "runningWorkoutJournals")
  }
  func changeRunningPhase(_ phase: String) {
    guard runningMode, !runningEnded, let id = snapshot["sessionId"] as? String,
          let start = snapshot["startedAt"] as? Double, ["run", "walk", "finish"].contains(phase) else { return }
    snapshot["controller"] = "watch"
    UserDefaults.standard.set(snapshot, forKey: "runningWorkoutSnapshot")
    mergeRunning([["id": UUID().uuidString, "at": floor(Date().timeIntervalSince1970 * 1000), "phase": phase]], sessionId: id, start: start)
    send("runningUpdate", fields: ["runningEvents": runningEvents])
    speakRunning(phase == "finish" ? "Session complete. Time to cool down." : phase == "run" ? "Start running." : "Walk and recover.")
    if phase == "finish" { finishHealthWorkout() }
  }
  var videoTitle: String { snapshot["videoTitle"] as? String ?? "Video workout" }
  var videoTrackingEnded: Bool {
    !active || stoppedVideoSessions[snapshot["sessionId"] as? String ?? ""] != nil
  }
  private var shouldRecord: Bool { active && (!videoMode || !videoTrackingEnded) && (!runningMode || !runningEnded) }
  private var activityType: HKWorkoutActivityType {
    if runningMode { return .running }
    guard videoMode else { return .traditionalStrengthTraining }
    switch snapshot["activityType"] as? String {
    case "yoga": return .yoga
    case "mindAndBody": return .mindAndBody
    default: return .other
    }
  }
  var exerciseName: String { snapshot["exerciseName"] as? String ?? "Workout" }
  var exerciseId: String { snapshot["exerciseId"] as? String ?? "" }
  var setId: String { snapshot["setId"] as? String ?? "" }
  var setNumber: Int { snapshot["setNumber"] as? Int ?? 1 }
  var setCount: Int { snapshot["setCount"] as? Int ?? 1 }
  var stage: String { snapshot["stage"] as? String ?? "strength" }
  var interpretingSet: Bool { pendingCommand?["dictatingSet"] as? Bool == true }
  var guidedMovement: Bool { snapshot["guidedMovement"] as? Bool ?? false }
  var movementPaused: Bool { snapshot["movementPaused"] as? Bool ?? false }
  func movementRemaining(at date: Date) -> Int {
    if let paused = snapshot["movementPausedSeconds"] as? Int { return max(0, paused) }
    if let until = snapshot["movementUntil"] as? Double {
      return max(0, Int(ceil(until / 1000 - date.timeIntervalSince1970)))
    }
    return snapshot["movementSeconds"] as? Int ?? 0
  }
  var canFinish: Bool { snapshot["canFinish"] as? Bool ?? false }
  var awaitingLog: Bool { snapshot["awaitingLog"] as? Bool ?? false }
  var muscle: String { snapshot["muscle"] as? String ?? "" }
  var completedSetNumbers: [Int] { snapshot["completedSetNumbers"] as? [Int] ?? [] }
  var restPausedSeconds: Int? { snapshot["restPausedSeconds"] as? Int }
  var imageURL: URL? {
    guard let name = imagePaths[exerciseId] else { return nil }
    return FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
      .appendingPathComponent("WorkoutImages").appendingPathComponent(name)
  }
  func restRemaining(at date: Date) -> Int {
    if let paused = restPausedSeconds { return paused }
    guard let until = snapshot["restUntil"] as? Double else { return 0 }
    return max(0, Int(ceil(until / 1000 - date.timeIntervalSince1970)))
  }
  func currentHeartRate(at date: Date) -> Int? {
    guard let heartRate, let heartRateAt, date.timeIntervalSince(heartRateAt) <= 30 else { return nil }
    return Int(heartRate.rounded())
  }
  func videoElapsed(at date: Date) -> Int {
    guard let startedAt = snapshot["startedAt"] as? Double, startedAt.isFinite else { return 0 }
    let stoppedAt = stoppedVideoSessions[snapshot["sessionId"] as? String ?? ""]
    let until = stoppedAt ?? date.timeIntervalSince1970 * 1000
    return Int(min(604_800, max(0, (until - startedAt) / 1000)))
  }
  private func stopVideoSession(_ sessionId: String) {
    guard !sessionId.isEmpty, stoppedVideoSessions[sessionId] == nil else { return }
    stoppedVideoSessions[sessionId] = Date().timeIntervalSince1970 * 1000
    while stoppedVideoSessions.count > 32,
          let oldest = stoppedVideoSessions.min(by: { $0.value < $1.value })?.key {
      stoppedVideoSessions.removeValue(forKey: oldest)
    }
    // A stale active application context after a Watch relaunch must not start
    // the same workout again while its End command is waiting for the phone.
    UserDefaults.standard.set(stoppedVideoSessions, forKey: "stoppedVideoWorkoutSessions")
  }
  func connectionNeedsRetry(at date: Date) -> Bool {
    pendingActionId != nil && date.timeIntervalSince(pendingSince ?? date) >= (interpretingSet ? 45 : 8)
  }

  nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    Task { @MainActor in
      receiveContext(session.receivedApplicationContext)
    }
  }
  nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
    Task { @MainActor in receiveContext(context) }
  }
  private func receiveContext(_ context: [String: Any]) {
    if let requestId = context["watchCapabilityRequest"] as? String {
      let capabilities: [String: Any] = ["watchCapabilities": ["videoTracking": true, "running": true, "requestId": requestId]]
      let connection = WCSession.default
      if connection.activationState == .activated {
        try? connection.updateApplicationContext(capabilities)
        if connection.isReachable { connection.sendMessage(capabilities, replyHandler: nil, errorHandler: { _ in }) }
      }
    }
    if let next = context["workoutSnapshot"] as? [String: Any] { apply(next) }
  }
  private func apply(_ next: [String: Any]) {
    if next["mode"] as? String == "running" {
      guard let start = next["startedAt"] as? Double, start.isFinite,
            let minutes = next["targetMinutes"] as? Double, minutes > 0, minutes <= 60,
            let run = next["runSeconds"] as? Double, run >= 15, run <= 1800,
            let walk = next["walkSeconds"] as? Double, walk >= 15, walk <= 600 else { return }
    }
    if next["mode"] as? String == "video" {
      guard let id = next["sessionId"] as? String, id.hasPrefix("video:"),
            let startedAt = next["startedAt"] as? Double, startedAt.isFinite,
            ["active", "ended"].contains(next["status"] as? String ?? "") else { return }
    }
    let oldSession = snapshot["sessionId"] as? String
    let oldController = snapshot["controller"] as? String
    let oldRunningPhase = runningMode ? runningPhase : nil
    let wasActive = active
    let wasVideo = videoMode
    let oldSet = setId
    let oldExercise = exerciseId
    snapshot = next
    if runningMode, let id = next["sessionId"] as? String, let start = next["startedAt"] as? Double {
      mergeRunning(next["runningEvents"] as? [[String: Any]] ?? [], sessionId: id, start: start)
      UserDefaults.standard.set(next, forKey: "runningWorkoutSnapshot")
      if recorderSessionId == id, let age = next["age"] as? Int { recorderAge = age }
      if next["controller"] as? String == "watch", oldController != "watch" || oldSession != id || oldRunningPhase != runningPhase {
        if !runningEnded { speakRunning(runningPhase == "run" ? "Start running." : "Walk and recover.") }
        else if runningPhase == "finish", oldRunningPhase != "finish" { speakRunning("Session complete. Time to cool down.") }
      } else if oldController == "watch", next["controller"] as? String == "phone" {
        runningSpeech.stopSpeaking(at: .immediate)
      }
      if announcedRunningId != id {
        announcedRunningId = id
        send("runningUpdate", fields: ["runningEvents": runningEvents])
      }
    } else { UserDefaults.standard.removeObject(forKey: "runningWorkoutSnapshot") }
    if wasVideo, wasActive, let oldSession, oldSession != next["sessionId"] as? String { stopVideoSession(oldSession) }
    if videoMode, !active, let sessionId = next["sessionId"] as? String { stopVideoSession(sessionId) }
    if videoMode, !active, pendingCommand?["type"] as? String == "finish",
       pendingCommand?["sessionId"] as? String == next["sessionId"] as? String {
      // The phone may publish the saved terminal state without an action
      // receipt (for example after reconnecting). That confirms End tracking.
      pendingActionId = nil; pendingCommand = nil; pendingSince = nil; actionError = ""
    } else if let receipt = next["actionReceipt"] as? [String: Any], receipt["id"] as? String == pendingActionId {
      let savedSet = pendingCommand?["type"] as? String == "logSet"
      actionError = receipt["error"] as? String ?? ""
      pendingActionId = nil
      pendingCommand = nil
      pendingSince = nil
      if actionError.isEmpty {
        if let proposal = receipt["setDraft"] as? [String: Any], var draft = setEntry,
           proposal["exerciseId"] as? String == draft.exerciseId,
           proposal["setId"] as? String == draft.setId,
           snapshot["sessionId"] as? String == draft.sessionId {
          if let reps = proposal["reps"] as? NSNumber { draft.reps = min(1000, max(1, reps.doubleValue.rounded())) }
          if let seconds = proposal["seconds"] as? NSNumber { draft.seconds = min(7200, max(1, seconds.doubleValue.rounded())) }
          if draft.tracksWeight, let weight = proposal["weight"] as? NSNumber {
            draft.weight = min(2000, max(0, weight.doubleValue.rounded()))
          }
          setEntry = draft
        }
        if savedSet { setEntry = nil }
        WKInterfaceDevice.current().play(.success)
      }
    } else if oldSession != next["sessionId"] as? String || oldSet != setId || oldExercise != exerciseId {
      pendingActionId = nil
      pendingCommand = nil
      pendingSince = nil
      actionError = ""
    }
    if oldSession != next["sessionId"] as? String || oldSet != setId || oldExercise != exerciseId
      || !active || awaitingLog || canFinish || restRemaining(at: Date()) > 0 {
      stopSetRecording(send: false)
      setEntry = nil
    }
    if shouldRecord, oldSession != next["sessionId"] as? String || (runningMode && recorder == nil) {
      Task { await startHealthWorkout(age: next["age"] as? Int) }
    }
    if next["status"] as? String != "active" {
      status = videoMode ? "Tracking ended" : "Workout complete"
      if wasActive && (recorder != nil || videoMode) { finishHealthWorkout(finishPhoneWorkout: false) }
    }
    else { status = videoMode && videoTrackingEnded ? "Tracking ended" : "Connected to iPhone" }
    if runningMode && runningEnded && recorder != nil { finishHealthWorkout(finishPhoneWorkout: false) }
  }

  @discardableResult
  func send(_ type: String, fields: [String: Any] = [:], sessionId: String? = nil) -> String {
    var command = fields
    command["id"] = UUID().uuidString
    command["type"] = type
    command["sessionId"] = sessionId ?? snapshot["sessionId"] as? String ?? ""
    if let id = command["sessionId"] as? String, let events = runningJournals[id] { command["runningEvents"] = events }
    if type == "runningUpdate" { command["watchControls"] = snapshot["controller"] as? String == "watch" }
    if type == "finish" || type == "healthSummary",
       let id = command["sessionId"] as? String, id.hasPrefix("video:"), let endedAt = stoppedVideoSessions[id] {
      command["endedAt"] = endedAt
    }
    deliver(command)
    return command["id"] as! String
  }

  private func deliver(_ command: [String: Any]) {
    let session = WCSession.default
    if session.isReachable { session.sendMessage(command, replyHandler: nil) }
    session.transferUserInfo(command)
  }

  func performAction(_ type: String, fields: [String: Any] = [:]) {
    guard pendingActionId == nil else { return }
    actionError = ""
    var command = fields
    command["id"] = UUID().uuidString
    command["type"] = type
    command["sessionId"] = snapshot["sessionId"] as? String ?? ""
    if type == "finish" || type == "healthSummary",
       let id = command["sessionId"] as? String, id.hasPrefix("video:"), let endedAt = stoppedVideoSessions[id] {
      command["endedAt"] = endedAt
    }
    pendingCommand = command
    pendingActionId = command["id"] as? String
    pendingSince = Date()
    deliver(command)
  }

  func retryPendingAction() {
    guard let pendingCommand else { return }
    pendingSince = Date()
    // Retain the original ID: retransmission must never complete another set.
    deliver(pendingCommand)
    objectWillChange.send()
  }

  func completeCurrentSet() {
    guard active, pendingActionId == nil, !awaitingLog, !canFinish, restRemaining(at: Date()) == 0 else { return }
    guard stage == "strength" else {
      performAction("completeActivity", fields: ["exerciseId": exerciseId, "setId": setId])
      return
    }
    guard let sessionId = snapshot["sessionId"] as? String, !sessionId.isEmpty,
          !exerciseId.isEmpty, !setId.isEmpty else { return }
    let plannedReps = (snapshot["reps"] as? NSNumber)?.doubleValue ?? 8
    let plannedSeconds = (snapshot["seconds"] as? NSNumber)?.doubleValue ?? 30
    let plannedWeight = (snapshot["weight"] as? NSNumber)?.doubleValue ?? 0
    actionError = ""
    setEntry = WatchSetEntryDraft(sessionId: sessionId, exerciseId: exerciseId, setId: setId,
      setNumber: setNumber, exerciseName: exerciseName,
      timed: snapshot["timed"] as? Bool ?? false,
      tracksWeight: snapshot["tracksWeight"] as? Bool ?? false,
      unit: snapshot["unit"] as? String == "kg" ? "kg" : "lb",
      basis: snapshot["basis"] as? String ?? "unspecified",
      reps: plannedReps.isFinite ? min(1000, max(1, plannedReps.rounded())) : 8,
      seconds: plannedSeconds.isFinite ? min(7200, max(1, plannedSeconds.rounded())) : 30,
      weight: plannedWeight.isFinite ? min(2000, max(0, plannedWeight.rounded())) : 0)
  }

  func updateSetEntry(_ update: (inout WatchSetEntryDraft) -> Void) {
    guard !dictatingSet, pendingActionId == nil, var draft = setEntry else { return }
    update(&draft)
    setEntry = draft
    actionError = ""
  }

  func cancelSetEntry() {
    guard pendingActionId == nil else { return }
    stopSetRecording(send: false)
    setEntry = nil
    actionError = ""
  }

  func dictateCurrentSet() {
    if dictatingSet { stopSetRecording(send: true); return }
    guard pendingActionId == nil, let draft = setEntry, active,
          snapshot["sessionId"] as? String == draft.sessionId,
          exerciseId == draft.exerciseId, setId == draft.setId else { return }
    let token = UUID()
    voiceRecordingToken = token
    voiceRecordingDraft = draft
    dictatingSet = true
    actionError = ""
    runningSpeech.stopSpeaking(at: .immediate)
    AVAudioSession.sharedInstance().requestRecordPermission { [weak self] allowed in
      Task { @MainActor in
        guard let self, self.voiceRecordingToken == token else { return }
        guard allowed else {
          self.stopSetRecording(send: false)
          self.actionError = "Allow microphone access in Watch Settings to record."
          return
        }
        guard self.active, self.setEntry?.sessionId == draft.sessionId,
              self.setEntry?.exerciseId == draft.exerciseId, self.setEntry?.setId == draft.setId else {
          self.stopSetRecording(send: false); return
        }
        do {
          let audio = AVAudioSession.sharedInstance()
          try audio.setCategory(.record, mode: .default, options: [])
          try audio.setActive(true)
          let url = FileManager.default.temporaryDirectory.appendingPathComponent("set-\(token.uuidString).m4a")
          self.voiceRecordingURL = url
          let recording = try AVAudioRecorder(url: url, settings: [
            AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 16_000,
            AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 16_000,
            AVEncoderAudioQualityKey: AVAudioQuality.low.rawValue
          ])
          recording.isMeteringEnabled = true
          self.voiceRecorder = recording
          guard recording.prepareToRecord(), recording.record() else {
            self.stopSetRecording(send: false)
            self.actionError = "Recording could not start. Tap the mic to try again."
            return
          }
          self.voiceMeterTimer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
            Task { @MainActor in
              guard let self, self.voiceRecordingToken == token, let recording = self.voiceRecorder else { return }
              recording.updateMeters()
              self.voiceLevel = min(1, max(0, pow(10, Double(recording.averagePower(forChannel: 0)) / 30)))
            }
          }
          // A hard limit avoids accidentally leaving the microphone running.
          self.voiceLimitTimer = Timer.scheduledTimer(withTimeInterval: 10, repeats: false) { [weak self] _ in
            Task { @MainActor in
              guard let self, self.voiceRecordingToken == token else { return }
              self.stopSetRecording(send: true)
            }
          }
        } catch {
          self.stopSetRecording(send: false)
          self.actionError = "Recording failed. Please try again."
        }
      }
    }
  }

  func stopSetRecording(send: Bool) {
    guard voiceRecordingToken != nil else { return }
    let draft = voiceRecordingDraft
    let url = voiceRecordingURL
    let duration = voiceRecorder?.currentTime ?? 0
    voiceRecorder?.stop()
    voiceRecorder = nil
    voiceMeterTimer?.invalidate(); voiceMeterTimer = nil
    voiceLimitTimer?.invalidate(); voiceLimitTimer = nil
    voiceRecordingToken = nil; voiceRecordingURL = nil; voiceRecordingDraft = nil
    voiceLevel = 0; dictatingSet = false
    try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
    defer { if let url { try? FileManager.default.removeItem(at: url) } }
    guard send, let draft, let url, self.active,
          setEntry?.sessionId == draft.sessionId, setEntry?.exerciseId == draft.exerciseId,
          setEntry?.setId == draft.setId, snapshot["sessionId"] as? String == draft.sessionId,
          exerciseId == draft.exerciseId, setId == draft.setId else { return }
    guard duration >= 0.3, let data = try? Data(contentsOf: url), !data.isEmpty, data.count <= 40_000 else {
      actionError = "Record a short phrase, such as 12 reps at 20 pounds."
      return
    }
    performAction("voiceNote", fields: ["exerciseId": draft.exerciseId, "setId": draft.setId,
      "audioBase64": data.base64EncodedString(), "dictatingSet": true, "unit": draft.unit, "basis": draft.basis])
  }

  func saveSetEntry() {
    guard let draft = setEntry, !dictatingSet, pendingActionId == nil, draft.isValid,
          active, !awaitingLog, !canFinish, restRemaining(at: Date()) == 0,
          snapshot["sessionId"] as? String == draft.sessionId,
          exerciseId == draft.exerciseId, setId == draft.setId else { return }
    var fields: [String: Any] = ["exerciseId": draft.exerciseId, "setId": draft.setId]
    if draft.timed { fields["seconds"] = Int(draft.seconds) }
    else { fields["reps"] = Int(draft.reps) }
    if draft.tracksWeight {
      fields["weight"] = draft.weight
      fields["unit"] = draft.unit
      fields["basis"] = draft.basis
    }
    performAction("logSet", fields: fields)
  }

  func startHealthWorkout(age: Int?) async {
    guard !startingHealthWorkout && !finishingWorkout else { return }
    let sessionId = snapshot["sessionId"] as? String ?? ""
    guard shouldRecord, !sessionId.isEmpty else { return }
    let nextActivityType = activityType
    let nextVideoMode = videoMode
    let nextRunningMode = runningMode
    startingHealthWorkout = true
    defer {
      startingHealthWorkout = false
      if shouldRecord, snapshot["sessionId"] as? String != sessionId {
        Task { await startHealthWorkout(age: snapshot["age"] as? Int) }
      }
    }
    if let previous = recorder {
      if recorderSessionId == sessionId { return }
      let previousSessionId = recorderSessionId
      let previousAge = recorderAge
      recorder = nil
      recorderSessionId = nil
      recorderAge = nil
      recorderVideoMode = false
      let summary = await previous.finish(age: previousAge)
      if let previousSessionId { send("healthSummary", fields: summary ?? [:], sessionId: previousSessionId) }
      guard shouldRecord, snapshot["sessionId"] as? String == sessionId else { return }
    }
    heartRate = nil
    heartRateAt = nil
    lastHeartRateSent = .distantPast
    let recorder = WatchHealthRecorder()
    recorder.onHeartRate = { [weak self] bpm, date in
      Task { @MainActor in
        guard let self, self.shouldRecord, self.snapshot["sessionId"] as? String == sessionId else { return }
        self.heartRate = bpm
        self.heartRateAt = date
        let connection = WCSession.default
        guard date.timeIntervalSince(self.lastHeartRateSent) >= 5, connection.isReachable else { return }
        self.lastHeartRateSent = date
        // Live readings are ephemeral; do not queue stale sensor samples for later delivery.
        connection.sendMessage(["id": UUID().uuidString, "type": "heartRate", "sessionId": sessionId,
          "heartRate": bpm, "capturedAt": date.timeIntervalSince1970 * 1000], replyHandler: nil, errorHandler: { _ in })
      }
    }
    do {
      try await recorder.start(activityType: nextActivityType)
      guard shouldRecord, snapshot["sessionId"] as? String == sessionId else {
        let summary = await recorder.finish(age: age)
        if nextVideoMode || nextRunningMode { send("healthSummary", fields: summary ?? [:], sessionId: sessionId) }
        return
      }
      self.recorder = recorder
      recorderSessionId = sessionId
      recorderAge = age
      recorderVideoMode = nextVideoMode
      status = "Workout sensors active"
    } catch {
      if shouldRecord, snapshot["sessionId"] as? String == sessionId { status = "Allow Health access to capture heart rate" }
    }
  }

  func finishHealthWorkout(finishPhoneWorkout: Bool = true) {
    guard !finishingWorkout else { return }
    let finishingSessionId = recorderSessionId ?? snapshot["sessionId"] as? String ?? ""
    let finishingVideo = recorder != nil ? recorderVideoMode : videoMode
    if finishingVideo {
      stopVideoSession(finishingSessionId)
      status = "Tracking ended"
    }
    guard let recorder else {
      if runningJournals[finishingSessionId] != nil { send("healthSummary", sessionId: finishingSessionId) }
      else if finishPhoneWorkout { performAction("finish") }
      else if finishingVideo { send("healthSummary", sessionId: finishingSessionId) }
      return
    }
    finishingWorkout = true
    let finishingAge = recorderAge
    Task {
      let end = runningJournals[finishingSessionId]?.first(where: { $0["phase"] as? String == "finish" })?["at"] as? Double
      let summary = await recorder.finish(age: finishingAge, end: end.map { Date(timeIntervalSince1970: $0 / 1000) })
      if runningJournals[finishingSessionId] != nil {
        send("healthSummary", fields: summary ?? [:], sessionId: finishingSessionId)
      } else if finishPhoneWorkout && snapshot["sessionId"] as? String == finishingSessionId {
        performAction("finish", fields: summary ?? [:])
      } else { send("healthSummary", fields: summary ?? [:], sessionId: finishingSessionId) }
      if self.recorder === recorder {
        self.recorder = nil; recorderSessionId = nil; recorderAge = nil; recorderVideoMode = false
      }
      self.finishingWorkout = false
      if shouldRecord, snapshot["sessionId"] as? String != finishingSessionId {
        await startHealthWorkout(age: snapshot["age"] as? Int)
      }
    }
  }

  nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
    Task { @MainActor in
      receiveContext(message)
      replyHandler(["received": true])
    }
  }

  nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    Task { @MainActor in receiveContext(message) }
  }

  nonisolated func session(_ session: WCSession, didReceive file: WCSessionFile) {
    guard file.metadata?["kind"] as? String == "workoutExerciseImage",
          let exerciseId = file.metadata?["exerciseId"] as? String else { return }
    // Copy synchronously: WatchConnectivity removes its temporary file after this callback.
    do {
      let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("WorkoutImages", isDirectory: true)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      let name = UUID().uuidString + ".jpg"
      try FileManager.default.copyItem(at: file.fileURL, to: folder.appendingPathComponent(name))
      Task { @MainActor in
        if let old = imagePaths[exerciseId] { try? FileManager.default.removeItem(at: folder.appendingPathComponent(old)) }
        imagePaths[exerciseId] = name
        while imagePaths.count > 20, let key = imagePaths.keys.first(where: { $0 != self.exerciseId }) {
          if let old = imagePaths.removeValue(forKey: key) { try? FileManager.default.removeItem(at: folder.appendingPathComponent(old)) }
        }
        UserDefaults.standard.set(imagePaths, forKey: "workoutExerciseImages")
      }
    } catch { /* Exercise controls remain available while artwork is unavailable. */ }
  }
}

struct WatchSetEntryDraft {
  let sessionId: String
  let exerciseId: String
  let setId: String
  let setNumber: Int
  let exerciseName: String
  let timed: Bool
  let tracksWeight: Bool
  let unit: String
  let basis: String
  var reps: Double
  var seconds: Double
  var weight: Double

  var isValid: Bool {
    let effort = timed ? seconds : reps
    return effort.isFinite && effort.rounded() == effort && effort >= 1 && effort <= (timed ? 7200 : 1000)
      && (!tracksWeight || weight.isFinite && weight > 0 && weight <= 2000)
  }
}

struct WatchWorkoutView: View {
  @EnvironmentObject private var model: WatchWorkoutModel
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize
  var body: some View {
    GeometryReader { geometry in
      TimelineView(.periodic(from: .now, by: 1)) { context in
        let compact = geometry.size.height < 190 || geometry.size.width < 150 || dynamicTypeSize.isAccessibilitySize
          || (!model.actionError.isEmpty && geometry.size.height < 220)
        let tight = geometry.size.height < 150
        let buttonHeight: CGFloat = tight ? 32 : compact ? 36 : 40
        VStack(spacing: compact ? 2 : 3) {
          if model.active || model.runningMode || model.videoMode {
            heartRateBadge(at: context.date, prominent: true, compact: compact)
              .frame(maxWidth: .infinity, alignment: .center)
          }
          if model.runningMode {
            Text(model.runningEnded ? "Run finished" : model.runningPhase == "walk" ? "Walk / Recover" : "Running")
              .font(.system(size: compact ? 14 : 18, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
            Text(clock(model.runningEnded ? model.runningElapsed(at: context.date, total: true) : model.runningRemaining(at: context.date)))
              .font(.system(size: compact ? 28 : 36, weight: .bold, design: .rounded)).monospacedDigit()
            if !model.runningEnded {
              Text("Total \(clock(model.runningElapsed(at: context.date, total: true)))")
                .font(.system(size: 11)).foregroundStyle(.secondary)
              Button { model.changeRunningPhase(model.runningPhase == "run" ? "walk" : "run") } label: {
                actionLabel(model.runningPhase == "run" ? "Walk / Recover" : "Run again", height: buttonHeight, compact: compact)
              }.buttonStyle(.plain)
              HStack {
                if model.runningPhase == "run" {
                  Button { model.extendRunning() } label: { Text("+1 min").font(.system(size: 13)).frame(minHeight: 32) }.buttonStyle(.plain)
                }
                Spacer(minLength: 4)
                Button { model.changeRunningPhase("finish") } label: {
                  Text("Finish").font(.system(size: 14, weight: .semibold)).frame(minHeight: 32)
                }.buttonStyle(.plain).foregroundStyle(.red)
              }
            } else {
              Text("Feedback and summary on iPhone").font(.system(size: 12)).multilineTextAlignment(.center)
            }
          } else if model.videoMode {
            videoTrackingView(at: context.date, compact: compact, tight: tight, buttonHeight: buttonHeight)
          } else if model.active {
            if let entry = model.setEntry {
              WatchSetEntryView(entry: entry, compact: compact, tight: tight)
                .id("\(entry.sessionId):\(entry.exerciseId):\(entry.setId)")
            } else if model.canFinish {
              Spacer(minLength: 0)
              Image(systemName: "checkmark.circle.fill").font(.system(size: compact ? 24 : 30)).foregroundStyle(.green)
              Text("All exercises saved").font(.system(size: compact ? 13 : 16, weight: .semibold))
                .lineLimit(2).minimumScaleFactor(0.8).multilineTextAlignment(.center)
              Spacer(minLength: 0)
              Button { model.finishHealthWorkout() } label: {
                actionLabel("Finish workout", height: buttonHeight, compact: compact)
              }.buttonStyle(.plain)
                .disabled(model.finishingWorkout || model.pendingActionId != nil)
            } else if model.awaitingLog {
              Spacer(minLength: 0)
              Image(systemName: "iphone").font(.system(size: compact ? 24 : 30)).foregroundStyle(.orange)
              Text("Sets completed").font(.system(size: compact ? 13 : 16, weight: .semibold))
                .lineLimit(1).minimumScaleFactor(0.8)
              Text("Enter reps and weight on your iPhone to continue.")
                .font(.system(size: compact ? 11 : 12)).lineLimit(3).minimumScaleFactor(0.8).multilineTextAlignment(.center)
              Spacer(minLength: 0)
            } else if model.exerciseId.isEmpty {
              Spacer(minLength: 0)
              Text("Choose an exercise on your iPhone to begin.").font(.system(size: compact ? 11 : 12))
                .lineLimit(3).minimumScaleFactor(0.8).multilineTextAlignment(.center)
              Spacer(minLength: 0)
            } else if model.restRemaining(at: context.date) > 0 {
              if compact {
                HStack(spacing: 6) {
                  Text(model.restPausedSeconds == nil ? "Rest" : "Rest paused")
                    .font(.system(size: 12, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
                  Spacer(minLength: 0)
                  Text(clock(model.restRemaining(at: context.date)))
                    .font(.system(size: tight ? 24 : 28, weight: .semibold, design: .rounded)).monospacedDigit()
                    .minimumScaleFactor(0.7).lineLimit(1)
                }.frame(height: tight ? 30 : 34)
              } else {
                Text(model.restPausedSeconds == nil ? "Rest" : "Rest paused")
                  .font(.system(size: 15, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
                Spacer(minLength: 0)
                Text(clock(model.restRemaining(at: context.date)))
                  .font(.system(size: 40, weight: .semibold, design: .rounded)).monospacedDigit()
                  .minimumScaleFactor(0.7).lineLimit(1)
                Spacer(minLength: 0)
              }
              HStack(spacing: compact ? 6 : 8) {
                Button { model.performAction("adjustRest", fields: ["restDeltaSeconds": -15]) } label: {
                  actionLabel("−15s", height: compact ? 30 : 34, compact: compact, primary: false)
                }.accessibilityLabel("Decrease rest by 15 seconds")
                Button { model.performAction("adjustRest", fields: ["restDeltaSeconds": 15]) } label: {
                  actionLabel("+15s", height: compact ? 30 : 34, compact: compact, primary: false)
                }.accessibilityLabel("Increase rest by 15 seconds")
              }.buttonStyle(.plain).disabled(model.pendingActionId != nil)
              Button { model.performAction("skipRest") } label: {
                actionLabel("Skip rest", height: buttonHeight, compact: compact)
              }.buttonStyle(.plain).disabled(model.pendingActionId != nil)
            } else {
              exerciseArtwork
                .frame(maxWidth: .infinity)
                .frame(minHeight: tight ? 24 : 40, maxHeight: .infinity)
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .accessibilityLabel("\(model.exerciseName) exercise image")
              Text(model.exerciseName).font(.system(size: compact ? 12 : 14, weight: .bold))
                .lineLimit(1).minimumScaleFactor(0.65).multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
              if model.stage == "strength" {
                Text("Set \(model.setNumber) of \(model.setCount) · \(model.completedSetNumbers.count) done")
                  .font(.system(size: compact ? 10 : 11)).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
              }
              if model.guidedMovement {
                Text("\(clock(model.movementRemaining(at: context.date)))\(model.movementPaused ? " · Paused" : "")")
                  .font(.system(size: compact ? 11 : 12, weight: .semibold, design: .rounded))
                  .monospacedDigit().lineLimit(1).minimumScaleFactor(0.8)
                HStack(spacing: 6) {
                  Button {
                    model.performAction(model.movementPaused ? "resumeMovement" : "pauseMovement", fields: ["exerciseId": model.exerciseId])
                  } label: {
                    actionLabel(model.movementPaused ? "Resume" : "Pause", height: buttonHeight, compact: compact)
                  }
                  Button { model.performAction("skipMovement", fields: ["exerciseId": model.exerciseId]) } label: {
                    actionLabel("Skip", height: buttonHeight, compact: compact, primary: false)
                  }.accessibilityLabel("Skip current movement")
                }.buttonStyle(.plain).disabled(model.pendingActionId != nil)
              } else {
              Button {
                model.completeCurrentSet()
              } label: {
                Text(model.pendingActionId == nil
                  ? (model.stage == "strength" ? "Set \(model.setNumber) completed" : "Activity completed")
                  : "Saving…")
                  .font(.system(size: compact ? 12 : 14, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
                  .frame(maxWidth: .infinity).frame(height: buttonHeight)
                  .background(.orange, in: RoundedRectangle(cornerRadius: 12))
                  .foregroundStyle(.white)
              }.buttonStyle(.plain).disabled(model.pendingActionId != nil)
              }
            }
            if !model.actionError.isEmpty && model.setEntry == nil {
              Text(model.actionError).font(.system(size: 10)).foregroundStyle(.red)
                .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8)
                .frame(height: compact ? 20 : 24)
            }
          } else {
            Spacer(minLength: 0)
            Image(systemName: "iphone.and.arrow.forward").font(.system(size: compact ? 23 : 28))
            Text("Start or resume a workout on your iPhone.").font(.system(size: compact ? 11 : 12))
              .lineLimit(3).minimumScaleFactor(0.8).multilineTextAlignment(.center)
            Spacer(minLength: 0)
          }
        }.padding(.horizontal, 4).padding(.vertical, 2).frame(maxWidth: .infinity, maxHeight: .infinity)
          .overlay {
            if model.connectionNeedsRetry(at: context.date) {
              VStack(spacing: compact ? 6 : 10) {
                Text("Keep the workout open on your iPhone.").font(.system(size: compact ? 11 : 12))
                  .lineLimit(3).minimumScaleFactor(0.8).multilineTextAlignment(.center)
                Button { model.retryPendingAction() } label: {
                  actionLabel("Retry connection", height: buttonHeight, compact: compact)
                }.buttonStyle(.plain)
              }.padding(6).frame(maxWidth: .infinity, maxHeight: .infinity).background(.black)
            }
          }
      }
    }
  }

  private func actionLabel(_ title: String, height: CGFloat, compact: Bool, primary: Bool = true) -> some View {
    Text(title).font(.system(size: compact ? 12 : 14, weight: .semibold))
      .lineLimit(1).minimumScaleFactor(0.75).frame(maxWidth: .infinity).frame(height: height)
      .background(primary ? Color.orange : Color.gray.opacity(0.25), in: RoundedRectangle(cornerRadius: 10))
      .foregroundStyle(.white).contentShape(RoundedRectangle(cornerRadius: 10))
  }

  private func videoTrackingView(at date: Date, compact: Bool, tight: Bool, buttonHeight: CGFloat) -> some View {
    VStack(spacing: compact ? 2 : 3) {
      Text(model.videoTitle).font(.system(size: compact ? 12 : 15, weight: .bold))
        .lineLimit(tight || (compact && !model.actionError.isEmpty) ? 1 : 2)
        .minimumScaleFactor(0.75).multilineTextAlignment(.center)
      if !compact { Spacer(minLength: 0) }
      Text(clock(model.videoElapsed(at: date)))
        .font(.system(size: tight ? 24 : compact ? 27 : 34, weight: .semibold, design: .rounded)).monospacedDigit()
        .lineLimit(1).minimumScaleFactor(0.75)
        .accessibilityLabel("Tracking time \(clock(model.videoElapsed(at: date)))")
      if !compact || (!tight && model.actionError.isEmpty) || model.videoTrackingEnded {
        Text(model.videoTrackingEnded ? "Tracking ended"
          : model.status == "Allow Health access to capture heart rate" ? "Allow Health access on Watch" : "Watch heart rate")
          .font(.system(size: compact ? 9 : 11)).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
      }
      if !compact { Spacer(minLength: 0) }
      if !model.videoTrackingEnded {
        Button { model.finishHealthWorkout() } label: {
          actionLabel("End tracking", height: buttonHeight, compact: compact)
        }.buttonStyle(.plain)
          .disabled(model.finishingWorkout || model.pendingActionId != nil)
      } else {
        Text(model.finishingWorkout || model.pendingActionId != nil ? "Syncing with iPhone…" : "Mark the video completed on your iPhone.")
          .font(.system(size: compact ? 10 : 11)).lineLimit(2).minimumScaleFactor(0.8)
          .multilineTextAlignment(.center).foregroundStyle(.secondary)
      }
      if !model.actionError.isEmpty {
        Text(model.actionError).font(.system(size: 10)).foregroundStyle(.red)
          .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8).frame(height: compact ? 20 : 24)
      }
    }.frame(maxWidth: .infinity, maxHeight: .infinity)
  }

  private func heartRateBadge(at date: Date, prominent: Bool, compact: Bool) -> some View {
    let bpm = model.currentHeartRate(at: date)
    return HStack(spacing: 4) {
      Image(systemName: "heart.fill")
        .font(.system(size: prominent ? (compact ? 18 : 22) : (compact ? 11 : 13))).foregroundStyle(.red)
      Text(bpm.map { String($0) } ?? "—")
        .font(.system(size: prominent ? (compact ? 26 : 30) : (compact ? 12 : 15), weight: .bold, design: .rounded))
        .monospacedDigit().lineLimit(1).minimumScaleFactor(0.8).foregroundStyle(.white)
    }
    .padding(.horizontal, prominent ? 6 : 4).padding(.vertical, prominent ? 2 : 0)
    .background(Color.black.opacity(prominent ? 0.75 : 0), in: RoundedRectangle(cornerRadius: 8))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(bpm.map { "\($0) beats per minute" } ?? "Heart rate unavailable")
  }

  @ViewBuilder private var exerciseArtwork: some View {
    if let url = model.imageURL, let image = UIImage(contentsOfFile: url.path) {
      Image(uiImage: image).resizable().scaledToFit()
    } else {
      Image(systemName: "figure.strengthtraining.traditional")
        .resizable().scaledToFit().foregroundStyle(.orange)
    }
  }

  private func clock(_ seconds: Int) -> String {
    String(format: "%d:%02d", seconds / 60, seconds % 60)
  }
}

struct WatchSetEntryView: View {
  @EnvironmentObject private var model: WatchWorkoutModel
  @Environment(\.scenePhase) private var scenePhase
  let entry: WatchSetEntryDraft
  let compact: Bool
  let tight: Bool

  private var saving: Bool { model.pendingActionId != nil || model.dictatingSet }
  private var effort: Binding<Double> {
    Binding(get: { entry.timed ? model.setEntry?.seconds ?? entry.seconds : model.setEntry?.reps ?? entry.reps },
      set: { value in model.updateSetEntry { draft in
        if draft.timed { draft.seconds = min(7200, max(1, value.rounded())) }
        else { draft.reps = min(1000, max(1, value.rounded())) }
      } })
  }
  private var weight: Binding<Double> {
    Binding(get: { model.setEntry?.weight ?? entry.weight },
      set: { value in model.updateSetEntry { $0.weight = min(2000, max(0, value)) } })
  }

  var body: some View {
    VStack(spacing: compact ? 2 : 4) {
      Text(entry.exerciseName).font(.system(size: compact ? 12 : 13, weight: .semibold))
        .lineLimit(1).minimumScaleFactor(0.7)
      if !tight {
        Text("Set \(entry.setNumber)").font(.system(size: compact ? 10 : 11)).foregroundStyle(.secondary)
          .lineLimit(1).minimumScaleFactor(0.8)
      }
      HStack(spacing: 6) {
        WatchSetNumberField(title: entry.timed ? "Seconds" : "Reps", unit: entry.timed ? "sec" : "reps",
          value: effort, limits: 1...(entry.timed ? 7200 : 1000), step: 1, initiallyFocused: true, disabled: saving,
          compact: compact, height: tight ? 44 : compact ? 48 : 58)
        if entry.tracksWeight {
          WatchSetNumberField(title: "Weight", unit: entry.unit, value: weight,
            limits: 0...2000, step: 1, initiallyFocused: false, disabled: saving,
            compact: compact, height: tight ? 44 : compact ? 48 : 58)
        }
      }
      if !model.actionError.isEmpty {
        Text(model.actionError).font(.system(size: 10)).foregroundStyle(.red)
          .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8).frame(height: compact ? 20 : 24)
      } else if !tight {
        Text(entry.tracksWeight && entry.weight <= 0 ? "Set weight · swipe ↑↓" : "Swipe ↑↓ · turn Crown")
          .font(.system(size: 9)).foregroundStyle(entry.tracksWeight && entry.weight <= 0 ? Color.orange : Color.secondary)
          .lineLimit(1).minimumScaleFactor(0.8)
      }
      Spacer(minLength: 0)
      HStack(spacing: 6) {
        Button { model.dictateCurrentSet() } label: {
          Group {
            if model.dictatingSet {
              VStack(spacing: 3) {
                Image(systemName: "stop.fill").font(.system(size: 10, weight: .bold))
                HStack(alignment: .center, spacing: 3) {
                  ForEach(0..<5, id: \.self) { index in
                    RoundedRectangle(cornerRadius: 2)
                      .frame(width: 3, height: CGFloat(3 + model.voiceLevel * [9.0, 18.0, 23.0, 16.0, 10.0][index]))
                  }
                }.frame(height: 26).animation(.linear(duration: 0.1), value: model.voiceLevel)
              }
            } else {
              Image(systemName: "mic.fill").font(.system(size: tight ? 23 : 26, weight: .semibold))
            }
          }
          .frame(width: tight ? 52 : 56, height: tight ? 48 : 52)
          .foregroundStyle(model.dictatingSet ? Color.red : Color.orange)
          .background(model.dictatingSet ? Color.red.opacity(0.2) : Color.orange.opacity(0.22),
            in: RoundedRectangle(cornerRadius: model.dictatingSet ? 12 : 28))
        }.buttonStyle(.plain).disabled(model.pendingActionId != nil)
          .accessibilityLabel(model.dictatingSet ? "Stop recording and fill repetitions and weight" : "Record repetitions and weight")
          .accessibilityHint(model.dictatingSet ? "Tap again to stop. Then review values before saving." : "Tap to record on this screen.")
      Button { model.saveSetEntry() } label: {
          Text(model.dictatingSet ? "Recording…" : model.interpretingSet ? "Converting…" : saving ? "Saving…" : "Save set").font(.system(size: 13, weight: .semibold))
            .lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity).frame(height: tight ? 44 : 48)
            .background(.orange, in: RoundedRectangle(cornerRadius: 10)).foregroundStyle(.white)
      }.buttonStyle(.plain).disabled(saving || !entry.isValid).opacity(entry.isValid ? 1 : 0.45)
      }
    }.frame(maxWidth: .infinity, maxHeight: .infinity)
      .onDisappear { model.stopSetRecording(send: false) }
      .onChange(of: scenePhase) { phase in
        if phase == .background { model.stopSetRecording(send: false) }
      }
  }
}

/// A whole-number wheel with an absolute Crown position, avoiding accumulated
/// delta drift when focus changes or touch and Crown input are mixed.
struct WatchSetNumberField: View {
  let title: String
  let unit: String
  @Binding var value: Double
  let limits: ClosedRange<Double>
  let step: Double
  let initiallyFocused: Bool
  let disabled: Bool
  let compact: Bool
  let height: CGFloat
  @FocusState private var focused: Bool
  @State private var crownTicks = 0.0
  @State private var dragStart: Double?

  private func formatted(_ number: Double) -> String {
    let formatter = NumberFormatter()
    formatter.maximumFractionDigits = 0
    formatter.minimumFractionDigits = 0
    return formatter.string(from: NSNumber(value: number)) ?? String(number)
  }

  private var formattedValue: String { formatted(value) }
  private var tightWheel: Bool { height <= 44 }
  private var neighborHeight: CGFloat { tightWheel ? 8 : compact ? 9 : 11 }
  private var selectedHeight: CGFloat { tightWheel ? 16 : compact ? 18 : 22 }

  private func neighbor(_ offset: Double) -> Double? {
    let next = value + offset * step
    return next.isFinite && limits.contains(next) ? next : nil
  }

  private func setValue(_ next: Double) {
    guard !disabled, next.isFinite else { return }
    let bounded = min(limits.upperBound, max(limits.lowerBound, (next / step).rounded() * step))
    if bounded != value { value = bounded }
    if crownTicks != bounded { crownTicks = bounded }
  }

  // Keep the modifier groups separate so Swift can type-check each opaque view
  // independently instead of solving one large gesture/focus/accessibility type.
  private func neighborRow(_ offset: Double) -> some View {
    Text(neighbor(offset).map { formatted($0) } ?? " ")
      .font(.system(size: tightWheel ? 9 : compact ? 10 : 12, weight: .medium, design: .rounded))
      .monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
      .foregroundStyle(Color.white.opacity(0.75))
      .scaleEffect(0.88)
      .frame(maxWidth: .infinity).frame(height: neighborHeight)
  }

  private var numberWheel: some View {
    VStack(spacing: 0) {
      neighborRow(-1)
      Text(formattedValue)
        .font(.system(size: tightWheel ? 15 : compact ? 17 : 21, weight: .semibold, design: .rounded))
        .monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity).frame(height: selectedHeight)
      neighborRow(1)
    }
    .background {
      RoundedRectangle(cornerRadius: 6)
        .fill(focused ? Color.orange.opacity(0.22) : Color.white.opacity(0.09))
        .frame(height: selectedHeight)
    }
    .overlay(alignment: .trailing) {
      VStack(spacing: 0) {
        Image(systemName: "chevron.up")
        Spacer(minLength: 0)
        Image(systemName: "chevron.down")
      }
      .font(.system(size: 9, weight: .bold))
      .foregroundStyle(focused ? Color.orange : Color.white.opacity(0.55))
      .padding(.vertical, 3).padding(.trailing, 3)
      .allowsHitTesting(false)
    }
  }

  private var fieldContents: some View {
    VStack(spacing: 1) {
      Text(title == "Reps" ? title : "\(title) · \(unit)")
        .font(.system(size: tightWheel ? 8 : compact ? 9 : 10)).foregroundStyle(.secondary)
        .lineLimit(1).minimumScaleFactor(0.7)
        .frame(height: tightWheel ? 9 : 11)
      numberWheel
    }
    .padding(.horizontal, 4)
  }

  private var fieldSurface: some View {
    let fill: Color = focused ? Color.orange.opacity(0.15) : Color.gray.opacity(0.16)
    let outline: Color = focused ? Color.orange : Color.gray.opacity(0.4)
    let outlineWidth: CGFloat = focused ? 2 : 1
    return fieldContents
      .frame(maxWidth: .infinity).frame(height: height)
      .background(fill, in: RoundedRectangle(cornerRadius: 10))
      .overlay {
        RoundedRectangle(cornerRadius: 10).stroke(outline, lineWidth: outlineWidth)
      }
      .contentShape(RoundedRectangle(cornerRadius: 10))
  }

  private var crownInput: some View {
    fieldSurface
      .focusable(!disabled)
      .focused($focused)
      .digitalCrownRotation($crownTicks, from: limits.lowerBound, through: limits.upperBound, by: step,
        sensitivity: .low, isContinuous: false, isHapticFeedbackEnabled: true)
      .onChange(of: crownTicks) { _, next in crownChanged(next) }
      .onChange(of: focused) { _, selected in focusChanged(selected) }
      .onChange(of: value) { _, next in
        if focused && crownTicks != next { crownTicks = next }
      }
  }

  private var adjustmentGesture: some Gesture {
    DragGesture(minimumDistance: 8)
      .onChanged { gesture in dragChanged(gesture) }
      .onEnded { _ in dragStart = nil }
  }

  private var interactiveField: some View {
    crownInput
      .onTapGesture { if !disabled { focused = true } }
      .gesture(adjustmentGesture)
      .onAppear { crownTicks = value; if initiallyFocused && !disabled { focused = true } }
  }

  var body: some View {
    interactiveField
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(Text(title))
      .accessibilityValue(Text("\(formattedValue) \(unit)"))
      .accessibilityHint(Text("Swipe up or down, or turn the Digital Crown, to adjust"))
      .accessibilityAdjustableAction { direction in adjustForAccessibility(direction) }
      .opacity(disabled ? 0.45 : 1)
  }

  private func crownChanged(_ next: Double) {
    if focused && !disabled { setValue(next) }
  }

  private func focusChanged(_ selected: Bool) {
    if selected { crownTicks = value }
  }

  private func dragChanged(_ gesture: DragGesture.Value) {
    guard !disabled else { return }
    focused = true
    if dragStart == nil { dragStart = value }
    let steps: Double = (-Double(gesture.translation.height) / 24.0).rounded(.towardZero)
    setValue((dragStart ?? value) + steps * step)
  }

  private func adjustForAccessibility(_ direction: AccessibilityAdjustmentDirection) {
    switch direction {
    case .increment: setValue(value + step)
    case .decrement: setValue(value - step)
    @unknown default: break
    }
  }
}

final class WatchHealthRecorder: NSObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
  private let store = HKHealthStore()
  private var session: HKWorkoutSession?
  private var builder: HKLiveWorkoutBuilder?
  var onHeartRate: ((Double, Date) -> Void)?

  func start(activityType: HKWorkoutActivityType = .traditionalStrengthTraining) async throws {
    guard HKHealthStore.isHealthDataAvailable(),
          let heart = HKObjectType.quantityType(forIdentifier: .heartRate),
          let energy = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) else { throw WatchHealthError.unavailable }
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      store.requestAuthorization(toShare: [HKObjectType.workoutType(), energy], read: [heart, energy]) { success, error in
        if let error { continuation.resume(throwing: error); return }
        guard success else { continuation.resume(throwing: WatchHealthError.permission); return }
        continuation.resume()
      }
    }
    let configuration = HKWorkoutConfiguration()
    configuration.activityType = activityType
    configuration.locationType = activityType == .running ? .unknown : .indoor
    let workout = try HKWorkoutSession(healthStore: store, configuration: configuration)
    let liveBuilder = workout.associatedWorkoutBuilder()
    liveBuilder.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: configuration)
    workout.delegate = self
    liveBuilder.delegate = self
    session = workout
    builder = liveBuilder
    let now = Date()
    workout.startActivity(with: now)
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      liveBuilder.beginCollection(withStart: now) { success, error in
        if let error { continuation.resume(throwing: error) }
        else if success { continuation.resume() }
        else { continuation.resume(throwing: WatchHealthError.unavailable) }
      }
    }
  }

  func finish(age: Int?, end: Date? = nil) async -> [String: Any]? {
    guard let session, let builder else { return nil }
    let endedAt = max(builder.startDate ?? Date(), min(end ?? Date(), Date()))
    session.end()
    do {
      try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
        builder.endCollection(withEnd: endedAt) { success, error in
          if let error { continuation.resume(throwing: error) }
          else if success { continuation.resume() }
          else { continuation.resume(throwing: WatchHealthError.unavailable) }
        }
      }
      let workout = try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<HKWorkout?, Error>) in
        builder.finishWorkout { workout, error in
          if let error { continuation.resume(throwing: error) } else { continuation.resume(returning: workout) }
        }
      }
      var summary = await heartRateSummary(start: builder.startDate ?? endedAt, end: endedAt, age: age) ?? [:]
      if let activeEnergy = workout?.totalEnergyBurned?.doubleValue(for: .kilocalorie()) {
        summary["activeCalories"] = activeEnergy
      }
      return summary.isEmpty ? nil : summary
    } catch { return nil }
  }

  private func heartRateSummary(start: Date, end: Date, age: Int?) async -> [String: Any]? {
    guard let type = HKObjectType.quantityType(forIdentifier: .heartRate) else { return nil }
    let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
    let samples: [HKQuantitySample] = await withCheckedContinuation { continuation in
      let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: HKObjectQueryNoLimit,
        sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]) { _, values, _ in
        continuation.resume(returning: values as? [HKQuantitySample] ?? [])
      }
      store.execute(query)
    }
    guard !samples.isEmpty else { return nil }
    let bpm = samples.map { $0.quantity.doubleValue(for: HKUnit.count().unitDivided(by: .minute())) }
    var result: [String: Any] = ["averageHeartRate": Int((bpm.reduce(0, +) / Double(bpm.count)).rounded()), "maxHeartRate": Int((bpm.max() ?? 0).rounded())]
    if let age, age > 0, age < 120 {
      let maxHR = max(100, 220 - age)
      var zoneSeconds = Array(repeating: 0, count: 5)
      for index in samples.indices {
        let next = index + 1 < samples.count ? samples[index + 1].startDate : end
        let seconds = max(0, min(30, next.timeIntervalSince(samples[index].startDate)))
        let percent = bpm[index] / Double(maxHR)
        let zone = min(4, max(0, Int((percent - 0.5) * 10)))
        if percent >= 0.5 && percent <= 1.5 { zoneSeconds[zone] += Int(seconds.rounded()) }
      }
      result["estimatedMaxHeartRate"] = maxHR
      result["heartRateZoneMinutes"] = zoneSeconds.map { Double($0) / 60 }
    }
    return result
  }

  func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
                      from fromState: HKWorkoutSessionState, date: Date) {}
  func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {}
  func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
  func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
    guard let heart = HKObjectType.quantityType(forIdentifier: .heartRate), collectedTypes.contains(heart),
          let statistics = workoutBuilder.statistics(for: heart),
          let quantity = statistics.mostRecentQuantity() else { return }
    let bpm = quantity.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))
    guard bpm.isFinite, bpm >= 20, bpm <= 300 else { return }
    onHeartRate?(bpm, statistics.mostRecentQuantityDateInterval()?.end ?? Date())
  }
}

enum WatchHealthError: Error { case unavailable, permission }
