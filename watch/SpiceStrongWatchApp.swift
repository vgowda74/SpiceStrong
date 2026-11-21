import SwiftUI
import WatchConnectivity
import HealthKit

@main
struct SpiceStrongWatchApp: App {
  @StateObject private var model = WatchWorkoutModel()
  var body: some Scene { WindowGroup { WatchWorkoutView().environmentObject(model) } }
}

@MainActor
final class WatchWorkoutModel: NSObject, ObservableObject, WCSessionDelegate {
  @Published var snapshot: [String: Any] = [:]
  @Published var reps = 8
  @Published var seconds = 30
  @Published var weight = 0.0
  @Published var voiceText = ""
  @Published var status = "Open a workout on your iPhone"
  private var recorder: WatchHealthRecorder?

  override init() {
    super.init()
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
  var unit: String { snapshot["unit"] as? String ?? "lb" }
  var stage: String { snapshot["stage"] as? String ?? "strength" }
  var tracksWeight: Bool { snapshot["tracksWeight"] as? Bool ?? true }
  var isTimed: Bool { snapshot["timed"] as? Bool ?? false }
  var canFinish: Bool { snapshot["canFinish"] as? Bool ?? false }
  var voiceReview: [String: Any]? { snapshot["voiceReview"] as? [String: Any] }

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
    snapshot = next
    if let plannedReps = next["reps"] as? Int { reps = plannedReps }
    if let plannedSeconds = next["seconds"] as? Int { seconds = plannedSeconds }
    if let plannedWeight = next["weight"] as? Double { weight = plannedWeight }
    if next["status"] as? String == "active", oldSession != next["sessionId"] as? String {
      Task { await startHealthWorkout(age: next["age"] as? Int) }
    }
    if next["status"] as? String != "active" {
      status = "Workout complete"
      if wasActive && recorder != nil { finishHealthWorkout(finishPhoneWorkout: false) }
    }
    else { status = "Connected to iPhone" }
  }

  func send(_ type: String, fields: [String: Any] = [:]) {
    var command = fields
    command["id"] = UUID().uuidString
    command["type"] = type
    command["sessionId"] = snapshot["sessionId"] as? String ?? ""
    let session = WCSession.default
    if session.isReachable { session.sendMessage(command, replyHandler: nil) }
    session.transferUserInfo(command)
  }

  func startHealthWorkout(age: Int?) async {
    let recorder = WatchHealthRecorder()
    do {
      try await recorder.start()
      self.recorder = recorder
      status = "Workout sensors active"
    } catch { status = "Allow Health access to capture heart rate" }
  }

  func finishHealthWorkout(finishPhoneWorkout: Bool = true) {
    guard let recorder else { send("finish"); return }
    Task {
      let summary = await recorder.finish(age: snapshot["age"] as? Int)
      send(finishPhoneWorkout ? "finish" : "healthSummary", fields: summary ?? [:])
      self.recorder = nil
    }
  }

  func submitSet() {
    var fields: [String: Any] = ["exerciseId": exerciseId, "setId": setId]
    if isTimed { fields["seconds"] = seconds } else { fields["reps"] = reps }
    if tracksWeight { fields["weight"] = weight; fields["unit"] = unit; fields["basis"] = snapshot["basis"] as? String ?? "unspecified" }
    send("logSet", fields: fields)
  }

  nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
    Task { @MainActor in
      if let next = message["workoutSnapshot"] as? [String: Any] { apply(next) }
      replyHandler(["received": true])
    }
  }
}

struct WatchWorkoutView: View {
  @EnvironmentObject private var model: WatchWorkoutModel
  var body: some View {
    ScrollView {
      VStack(spacing: 8) {
        Text(model.status).font(.caption2).foregroundStyle(.secondary)
        if let review = model.voiceReview {
          let rows = review["rows"] as? [[String: Any]] ?? []
          Text("Review dictated sets").font(.headline)
          ForEach(Array(rows.enumerated()), id: \.offset) { index, row in
            Text("Set \(row["setNumber"] as? Int ?? index + 1): \(row["reps"] as? Int ?? 0) reps · \(row["weight"] as? Double ?? 0, specifier: "%.1f") \(row["unit"] as? String ?? model.unit)")
              .font(.caption2).multilineTextAlignment(.center)
          }
          Button("Confirm and log", systemImage: "checkmark.circle.fill") {
            model.send("confirmVoiceDraft", fields: ["reviewId": review["id"] as? String ?? ""])
          }.tint(.orange)
          Button("Discard", systemImage: "xmark") { model.send("discardVoiceDraft") }
        } else if model.active {
          Text(model.exerciseName).font(.headline).multilineTextAlignment(.center)
          Text(model.stage == "strength" ? "Set \(model.setNumber) of \(model.setCount)" : model.stage.capitalized)
            .font(.caption)
          if model.stage == "strength" {
            if model.isTimed { Stepper("Hold: \(model.seconds)s", value: $model.seconds, in: 1...7200, step: 5) }
            else { Stepper("Reps: \(model.reps)", value: $model.reps, in: 0...100) }
            if model.tracksWeight { Stepper("Weight: \(model.weight, specifier: "%.1f") \(model.unit)", value: $model.weight, in: 0...1500, step: 2.5) }
            Button("Complete Set", systemImage: "checkmark.circle.fill") { model.submitSet() }.tint(.orange)
          } else {
            Button("Complete Activity", systemImage: "checkmark.circle.fill") { model.send("completeActivity", fields: ["exerciseId": model.exerciseId]) }.tint(.orange)
          }
          TextField("Dictate a workout note", text: $model.voiceText, axis: .vertical)
          Button("Send note", systemImage: "mic") {
            guard !model.voiceText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
            model.send("voiceNote", fields: ["exerciseId": model.exerciseId, "transcript": model.voiceText])
            model.voiceText = ""
          }
          Button("Skip rest", systemImage: "forward.fill") { model.send("skipRest") }
          if model.canFinish { Button("Finish workout", systemImage: "stop.circle") { model.finishHealthWorkout() }.tint(.red) }
        } else {
          Text("Start or resume a workout on your iPhone to control it here.").font(.caption).multilineTextAlignment(.center)
        }
      }.padding(.horizontal, 6)
    }
  }
}

final class WatchHealthRecorder: NSObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
  private let store = HKHealthStore()
  private var session: HKWorkoutSession?
  private var builder: HKLiveWorkoutBuilder?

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
  func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {}
}

enum WatchHealthError: Error { case unavailable, permission }
