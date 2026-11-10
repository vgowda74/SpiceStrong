import ExpoModulesCore
import WidgetKit
import ActivityKit

public class NutritionWidgetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NutritionWidget")

    AsyncFunction("publish") { (json: String) in
      let data = Data(json.utf8)
      let snapshot = try JSONDecoder().decode(NutritionSnapshot.self, from: data)
      guard let store = UserDefaults(suiteName: NutritionSnapshot.group) else {
        throw NSError(domain: "NutritionWidget", code: 1, userInfo: [NSLocalizedDescriptionKey: "Widget shared storage is unavailable."])
      }
      store.set(data, forKey: NutritionSnapshot.key)
      WidgetCenter.shared.reloadTimelines(ofKind: "SpiceStrongNutrition")
      if #available(iOS 16.2, *) {
        for activity in Activity<NutritionActivityAttributes>.activities {
          if activity.attributes.day != snapshot.day || snapshot.expired {
            await activity.end(nil, dismissalPolicy: .immediate)
          } else {
            await activity.update(ActivityContent(state: snapshot, staleDate: Date(timeIntervalSince1970: snapshot.expiresAt)))
          }
        }
      }
    }

    AsyncFunction("status") { () -> String in
      guard #available(iOS 16.2, *) else { return "unsupported" }
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return "disabled" }
      return Activity<NutritionActivityAttributes>.activities.contains {
        $0.activityState == .active || $0.activityState == .stale
      } ? "active" : "inactive"
    }

    AsyncFunction("start") { (json: String) -> String in
      guard #available(iOS 16.2, *) else { return "unsupported" }
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return "disabled" }
      let snapshot = try JSONDecoder().decode(NutritionSnapshot.self, from: Data(json.utf8))
      guard !snapshot.expired else { return "expired" }
      for activity in Activity<NutritionActivityAttributes>.activities {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
      return try await MainActor.run {
        let activity = try Activity.request(attributes: NutritionActivityAttributes(day: snapshot.day),
          content: ActivityContent(state: snapshot, staleDate: Date(timeIntervalSince1970: snapshot.expiresAt)), pushType: nil)
        return activity.id
      }
    }

    AsyncFunction("stop") {
      if #available(iOS 16.2, *) {
        for activity in Activity<NutritionActivityAttributes>.activities {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
      }
    }
  }
}
