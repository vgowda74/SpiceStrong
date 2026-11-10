import Foundation
import ActivityKit

struct NutritionSnapshot: Codable, Hashable {
  var day: String
  var updatedAt: Double
  var expiresAt: Double
  var calories: Double
  var proteinG: Double
  var carbsG: Double
  var fatG: Double
  var calorieGoal: Double
  var proteinGoal: Double
  var carbsGoal: Double
  var fatGoal: Double

  static let group = "group.group.com.spicestrong.app"
  static let key = "nutritionSnapshot"
  static func empty(at date: Date = Date()) -> NutritionSnapshot {
    let end = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: date))!
    return NutritionSnapshot(day: "", updatedAt: date.timeIntervalSince1970, expiresAt: end.timeIntervalSince1970,
      calories: 0, proteinG: 0, carbsG: 0, fatG: 0, calorieGoal: 2000, proteinGoal: 120, carbsGoal: 150, fatGoal: 80)
  }
  var expired: Bool { Date().timeIntervalSince1970 >= expiresAt }
  func forNewDay(at date: Date) -> NutritionSnapshot {
    var next = self
    next.day = ""
    next.calories = 0; next.proteinG = 0; next.carbsG = 0; next.fatG = 0
    next.updatedAt = date.timeIntervalSince1970
    next.expiresAt = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: date))!.timeIntervalSince1970
    return next
  }
}

@available(iOS 16.2, *)
struct NutritionActivityAttributes: ActivityAttributes {
  typealias ContentState = NutritionSnapshot
  var day: String
}
