import SwiftUI
import WatchConnectivity
import HealthKit
import WatchKit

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
final class WatchWorkoutModel: NSObject, ObservableObject, WCSessionDelegate {
  @Published var snapshot: [String: Any] = [:]
  @Published var status = "Open a workout on your iPhone"
  @Published var pendingActionId: String?
  @Published var actionError = ""
  @Published var heartRate: Double?
  @Published var heartRateAt: Date?
  @Published var finishingWorkout = false
  @Published private var imagePaths: [String: String] = [:]
  private var recorder: WatchHealthRecorder?
  private var recorderSessionId: String?
  private var startingHealthWorkout = false
  private var lastHeartRateSent = Date.distantPast
  private var pendingCommand: [String: Any]?
  private var pendingSince: Date?

  override init() {
    super.init()
    imagePaths = UserDefaults.standard.dictionary(forKey: "workoutExerciseImages") as? [String: String] ?? [:]
    guard WCSession.isSupported() else { status = "Watch connection unavailable"; return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  var active: Bool { snapshot["status"] as? String == "active" }
  var exerciseName: String { snapshot["exerciseName"] as? String ?? "Workout" }
  var exerciseId: String { snapshot["exerciseId"] as? String ?? "" }
  var setId: String { snapshot["setId"] as? String ?? "" }
  var setNumber: Int { snapshot["setNumber"] as? Int ?? 1 }
  var setCount: Int { snapshot["setCount"] as? Int ?? 1 }
  var stage: String { snapshot["stage"] as? String ?? "strength" }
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
  func connectionNeedsRetry(at date: Date) -> Bool {
    pendingActionId != nil && date.timeIntervalSince(pendingSince ?? date) >= 8
  }

  nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    Task { @MainActor in
      if let context = session.receivedApplicationContext["workoutSnapshot"] as? [String: Any] { apply(context) }
    }
  }
  nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
    Task { @MainActor in if let next = context["workoutSnapshot"] as? [String: Any] { apply(next) } }
  }
  private func apply(_ next: [String: Any]) {
    let oldSession = snapshot["sessionId"] as? String
    let wasActive = active
    let oldSet = setId
    let oldExercise = exerciseId
    snapshot = next
    if let receipt = next["actionReceipt"] as? [String: Any], receipt["id"] as? String == pendingActionId {
      actionError = receipt["error"] as? String ?? ""
      pendingActionId = nil
      pendingCommand = nil
      pendingSince = nil
      if actionError.isEmpty { WKInterfaceDevice.current().play(.success) }
    } else if oldSession != next["sessionId"] as? String || oldSet != setId || oldExercise != exerciseId {
      pendingActionId = nil
      pendingCommand = nil
      pendingSince = nil
      actionError = ""
    }
    if next["status"] as? String == "active", oldSession != next["sessionId"] as? String {
      Task { await startHealthWorkout(age: next["age"] as? Int) }
    }
    if next["status"] as? String != "active" {
      status = "Workout complete"
      if wasActive && recorder != nil { finishHealthWorkout(finishPhoneWorkout: false) }
    }
    else { status = "Connected to iPhone" }
  }

  @discardableResult
  func send(_ type: String, fields: [String: Any] = [:], sessionId: String? = nil) -> String {
    var command = fields
    command["id"] = UUID().uuidString
    command["type"] = type
    command["sessionId"] = sessionId ?? snapshot["sessionId"] as? String ?? ""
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
    guard !awaitingLog && !canFinish else { return }
    performAction(stage == "strength" ? "completeSet" : "completeActivity",
      fields: ["exerciseId": exerciseId, "setId": setId])
  }

  func startHealthWorkout(age: Int?) async {
    guard !startingHealthWorkout && !finishingWorkout else { return }
    let sessionId = snapshot["sessionId"] as? String ?? ""
    guard active, !sessionId.isEmpty else { return }
    startingHealthWorkout = true
    defer {
      startingHealthWorkout = false
      if active, snapshot["sessionId"] as? String != sessionId {
        Task { await startHealthWorkout(age: snapshot["age"] as? Int) }
      }
    }
    if let previous = recorder {
      if recorderSessionId == sessionId { return }
      recorder = nil
      recorderSessionId = nil
      _ = await previous.finish(age: nil)
      guard active, snapshot["sessionId"] as? String == sessionId else { return }
    }
    heartRate = nil
    heartRateAt = nil
    lastHeartRateSent = .distantPast
    let recorder = WatchHealthRecorder()
    recorder.onHeartRate = { [weak self] bpm, date in
      Task { @MainActor in
        guard let self, self.active, self.snapshot["sessionId"] as? String == sessionId else { return }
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
      try await recorder.start()
      guard active, snapshot["sessionId"] as? String == sessionId else {
        _ = await recorder.finish(age: age)
        return
      }
      self.recorder = recorder
      recorderSessionId = sessionId
      status = "Workout sensors active"
    } catch { status = "Allow Health access to capture heart rate" }
  }

  func finishHealthWorkout(finishPhoneWorkout: Bool = true) {
    guard !finishingWorkout else { return }
    guard let recorder else {
      if finishPhoneWorkout { performAction("finish") }
      return
    }
    finishingWorkout = true
    let finishingSessionId = recorderSessionId ?? snapshot["sessionId"] as? String ?? ""
    let finishingAge = snapshot["age"] as? Int
    Task {
      let summary = await recorder.finish(age: finishingAge)
      if finishPhoneWorkout && snapshot["sessionId"] as? String == finishingSessionId {
        performAction("finish", fields: summary ?? [:])
      } else { send("healthSummary", fields: summary ?? [:], sessionId: finishingSessionId) }
      if self.recorder === recorder { self.recorder = nil; recorderSessionId = nil }
      self.finishingWorkout = false
      if active, snapshot["sessionId"] as? String != finishingSessionId {
        await startHealthWorkout(age: snapshot["age"] as? Int)
      }
    }
  }

  nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
    Task { @MainActor in
      if let next = message["workoutSnapshot"] as? [String: Any] { apply(next) }
      replyHandler(["received": true])
    }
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

struct WatchWorkoutView: View {
  @EnvironmentObject private var model: WatchWorkoutModel
  var body: some View {
    GeometryReader { geometry in
      TimelineView(.periodic(from: .now, by: 1)) { context in
        VStack(spacing: 3) {
          if model.active {
            HStack(spacing: 4) {
              Image(systemName: "heart.fill").foregroundStyle(.red)
              Text(model.currentHeartRate(at: context.date).map { "\($0) BPM" } ?? "— BPM")
                .monospacedDigit()
            }.font(.caption2)
            if model.canFinish {
              Spacer(minLength: 0)
              Image(systemName: "checkmark.circle.fill").font(.largeTitle).foregroundStyle(.green)
              Text("All exercises saved").font(.headline).multilineTextAlignment(.center)
              Spacer(minLength: 0)
              Button("Finish workout") { model.finishHealthWorkout() }
                .buttonStyle(.borderedProminent).tint(.orange)
                .disabled(model.finishingWorkout || model.pendingActionId != nil)
            } else if model.awaitingLog {
              Spacer(minLength: 0)
              Image(systemName: "iphone").font(.largeTitle).foregroundStyle(.orange)
              Text("Sets completed").font(.headline)
              Text("Enter reps and weight on your iPhone to continue.")
                .font(.caption).multilineTextAlignment(.center)
              Spacer(minLength: 0)
            } else if model.exerciseId.isEmpty {
              Spacer(minLength: 0)
              Text("Choose an exercise on your iPhone to begin.").font(.caption).multilineTextAlignment(.center)
              Spacer(minLength: 0)
            } else if model.restRemaining(at: context.date) > 0 {
              Text(model.restPausedSeconds == nil ? "Rest" : "Rest paused").font(.headline)
              Spacer(minLength: 0)
              Text(clock(model.restRemaining(at: context.date)))
                .font(.system(size: 42, weight: .semibold, design: .rounded)).monospacedDigit()
                .minimumScaleFactor(0.7).lineLimit(1)
              Spacer(minLength: 0)
              HStack(spacing: 12) {
                Button { model.performAction("adjustRest", fields: ["restDeltaSeconds": -15]) } label: {
                  Text("−15s").font(.caption).frame(maxWidth: .infinity)
                }.accessibilityLabel("Decrease rest by 15 seconds")
                Button { model.performAction("adjustRest", fields: ["restDeltaSeconds": 15]) } label: {
                  Text("+15s").font(.caption).frame(maxWidth: .infinity)
                }.accessibilityLabel("Increase rest by 15 seconds")
              }.buttonStyle(.bordered).disabled(model.pendingActionId != nil)
              Button("Skip rest") { model.performAction("skipRest") }
                .buttonStyle(.borderedProminent).tint(.orange).disabled(model.pendingActionId != nil)
            } else {
              exerciseArtwork
                .frame(maxWidth: .infinity)
                .frame(height: min(76, max(32, geometry.size.height * 0.24)))
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .accessibilityLabel("\(model.exerciseName) exercise image")
              Text(model.exerciseName).font(.system(size: 15, weight: .bold))
                .lineLimit(2).minimumScaleFactor(0.7).multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
              if !model.muscle.isEmpty {
                Text(model.muscle).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
              }
              Spacer(minLength: 0)
              if model.stage == "strength" {
                Text("Set \(model.setNumber) of \(model.setCount) · \(model.completedSetNumbers.count) done")
                  .font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
              }
              Button {
                model.completeCurrentSet()
              } label: {
                Text(model.pendingActionId == nil
                  ? (model.stage == "strength" ? "Set \(model.setNumber) completed" : "Activity completed")
                  : "Saving…")
                  .font(.system(size: 14, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
                  .frame(maxWidth: .infinity, minHeight: 36)
                  .background(.orange, in: RoundedRectangle(cornerRadius: 12))
                  .foregroundStyle(.white)
              }.buttonStyle(.plain).disabled(model.pendingActionId != nil)
            }
            if !model.actionError.isEmpty {
              Text(model.actionError).font(.system(size: 10)).foregroundStyle(.red)
                .multilineTextAlignment(.center).lineLimit(3).minimumScaleFactor(0.8)
            }
          } else {
            Spacer(minLength: 0)
            Image(systemName: "iphone.and.arrow.forward").font(.title2)
            Text("Start or resume a workout on your iPhone.").font(.caption).multilineTextAlignment(.center)
            Spacer(minLength: 0)
          }
        }.padding(.horizontal, 4).padding(.vertical, 2).frame(maxWidth: .infinity, maxHeight: .infinity)
          .overlay {
            if model.connectionNeedsRetry(at: context.date) {
              VStack(spacing: 12) {
                Text("Keep the workout open on your iPhone.").font(.caption).multilineTextAlignment(.center)
                Button("Retry connection") { model.retryPendingAction() }
                  .buttonStyle(.borderedProminent).tint(.orange)
              }.padding(8).frame(maxWidth: .infinity, maxHeight: .infinity).background(.black)
            }
          }
      }
    }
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

final class WatchHealthRecorder: NSObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
  private let store = HKHealthStore()
  private var session: HKWorkoutSession?
  private var builder: HKLiveWorkoutBuilder?
  var onHeartRate: ((Double, Date) -> Void)?

  func start() async throws {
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
    configuration.activityType = .traditionalStrengthTraining
    configuration.locationType = .indoor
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

  func finish(age: Int?) async -> [String: Any]? {
    guard let session, let builder else { return nil }
    let endedAt = Date()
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
