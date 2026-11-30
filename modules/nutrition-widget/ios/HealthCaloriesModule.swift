import ExpoModulesCore
import HealthKit

public class HealthCaloriesModule: Module {
  private let healthStore = HKHealthStore()

  public func definition() -> ModuleDefinition {
    Name("HealthCalories")

    AsyncFunction("isAvailable") { () -> Bool in
      return HKHealthStore.isHealthDataAvailable()
    }

    AsyncFunction("requestReadAccess") { () async throws -> Bool in
      guard HKHealthStore.isHealthDataAvailable(),
            let energy = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) else { return false }
      // Completion indicates the permission sheet finished, not that read access
      // was granted. HealthKit deliberately does not disclose read denial.
      return try await withCheckedThrowingContinuation { continuation in
        self.healthStore.requestAuthorization(toShare: [], read: [energy]) { completed, error in
          if let error = error { continuation.resume(throwing: error) }
          else { continuation.resume(returning: completed) }
        }
      }
    }

    AsyncFunction("readActiveCalories") { (startMs: Double, endMs: Double) async throws -> Double? in
      guard HKHealthStore.isHealthDataAvailable(),
            let energy = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned),
            startMs.isFinite, endMs.isFinite, endMs > startMs else { return nil }
      let predicate = HKQuery.predicateForSamples(
        withStart: Date(timeIntervalSince1970: startMs / 1000),
        end: Date(timeIntervalSince1970: endMs / 1000), options: .strictStartDate)
      return try await withCheckedThrowingContinuation { continuation in
        let query = HKStatisticsQuery(quantityType: energy, quantitySamplePredicate: predicate, options: .cumulativeSum) { _, statistics, error in
          if let error = error {
            let healthError = error as NSError
            if healthError.domain == HKErrorDomain && healthError.code == HKError.Code.errorNoData.rawValue {
              continuation.resume(returning: nil)
            } else {
              continuation.resume(throwing: error)
            }
            return
          }
          // No accessible samples is unknown, never a fabricated zero.
          continuation.resume(returning: statistics?.sumQuantity()?.doubleValue(for: .kilocalorie()))
        }
        self.healthStore.execute(query)
      }
    }
    AsyncFunction("requestStepReadAccess") { () async throws -> Bool in
      guard HKHealthStore.isHealthDataAvailable(),
            let steps = HKObjectType.quantityType(forIdentifier: .stepCount) else { return false }
      return try await withCheckedThrowingContinuation { continuation in
        self.healthStore.requestAuthorization(toShare: [], read: [steps]) { completed, error in
          if let error = error { continuation.resume(throwing: error) }
          else { continuation.resume(returning: completed) }
        }
      }
    }
    AsyncFunction("readSteps") { (startMs: Double, endMs: Double) async throws -> Double? in
      guard HKHealthStore.isHealthDataAvailable(),
            let steps = HKObjectType.quantityType(forIdentifier: .stepCount),
            startMs.isFinite, endMs.isFinite, endMs > startMs else { return nil }
      let predicate = HKQuery.predicateForSamples(
        withStart: Date(timeIntervalSince1970: startMs / 1000),
        end: Date(timeIntervalSince1970: endMs / 1000), options: .strictStartDate)
      return try await withCheckedThrowingContinuation { continuation in
        let query = HKStatisticsQuery(quantityType: steps, quantitySamplePredicate: predicate, options: .cumulativeSum) { _, statistics, error in
          if let error = error {
            let healthError = error as NSError
            if healthError.domain == HKErrorDomain && healthError.code == HKError.Code.errorNoData.rawValue {
              continuation.resume(returning: nil)
            } else {
              continuation.resume(throwing: error)
            }
            return
          }
          continuation.resume(returning: statistics?.sumQuantity()?.doubleValue(for: .count()))
        }
        self.healthStore.execute(query)
      }
    }

    AsyncFunction("requestSleepReadAccess") { () async throws -> Bool in
      guard HKHealthStore.isHealthDataAvailable(),
            let sleep = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) else { return false }
      return try await withCheckedThrowingContinuation { continuation in
        self.healthStore.requestAuthorization(toShare: [], read: [sleep]) { completed, error in
          if let error = error { continuation.resume(throwing: error) }
          else { continuation.resume(returning: completed) }
        }
      }
    }

    AsyncFunction("readSleepDuration") { (startMs: Double, endMs: Double) async throws -> Double? in
      guard HKHealthStore.isHealthDataAvailable(),
            let sleep = HKObjectType.categoryType(forIdentifier: .sleepAnalysis),
            startMs.isFinite, endMs.isFinite, endMs > startMs else { return nil }
      let startDate = Date(timeIntervalSince1970: startMs / 1000)
      let endDate = Date(timeIntervalSince1970: endMs / 1000)
      let predicate = HKQuery.predicateForSamples(withStart: startDate, end: endDate, options: [])
      return try await withCheckedThrowingContinuation { continuation in
        let query = HKSampleQuery(sampleType: sleep, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, error in
          if let error = error {
            let healthError = error as NSError
            if healthError.domain == HKErrorDomain && healthError.code == HKError.Code.errorNoData.rawValue {
              continuation.resume(returning: nil)
            } else {
              continuation.resume(throwing: error)
            }
            return
          }
          let intervals = (samples as? [HKCategorySample] ?? []).compactMap { sample -> (TimeInterval, TimeInterval)? in
            guard self.isAsleep(sample.value) else { return nil }
            let clippedStart = max(startDate.timeIntervalSince1970, sample.startDate.timeIntervalSince1970)
            let clippedEnd = min(endDate.timeIntervalSince1970, sample.endDate.timeIntervalSince1970)
            return clippedEnd > clippedStart ? (clippedStart, clippedEnd) : nil
          }.sorted { $0.0 < $1.0 }

          // Merge overlapping samples from multiple Health sources to avoid double-counting.
          var total: TimeInterval = 0
          var merged: (TimeInterval, TimeInterval)?
          for interval in intervals {
            if let current = merged, interval.0 <= current.1 {
              merged = (current.0, max(current.1, interval.1))
            } else {
              if let current = merged { total += current.1 - current.0 }
              merged = interval
            }
          }
          if let current = merged { total += current.1 - current.0 }
          continuation.resume(returning: total > 0 ? total / 60 : nil)
        }
        self.healthStore.execute(query)
      }
    }
  }

  private func isAsleep(_ value: Int) -> Bool {
    if value == HKCategoryValueSleepAnalysis.asleep.rawValue { return true }
    if #available(iOS 16.0, *) {
      return value == HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue
        || value == HKCategoryValueSleepAnalysis.asleepCore.rawValue
        || value == HKCategoryValueSleepAnalysis.asleepDeep.rawValue
        || value == HKCategoryValueSleepAnalysis.asleepREM.rawValue
    }
    return false
  }
}
