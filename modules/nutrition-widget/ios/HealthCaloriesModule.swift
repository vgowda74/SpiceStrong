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
          if let error = error { continuation.resume(throwing: error); return }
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
          if let error = error { continuation.resume(throwing: error); return }
          continuation.resume(returning: statistics?.sumQuantity()?.doubleValue(for: .count()))
        }
        self.healthStore.execute(query)
      }
    }
  }
}
