import SwiftUI
import WidgetKit
import ActivityKit
import UIKit

private let trackerURL = URL(string: "spicestrong://screens/MealPlanScreen")!
private let chili = Color(red: 0.65, green: 0.11, blue: 0.14)

struct WidgetBrand: View {
  private var brandImage: Image {
    // Decode the extension's asset explicitly so WidgetKit receives the logo
    // pixels rather than treating the named image as a tinted symbol.
    if let image = UIImage(named: "BrandLogo", in: .main, compatibleWith: nil) {
      return Image(uiImage: image.withRenderingMode(.alwaysOriginal))
        .renderingMode(.original)
    }
    return Image(systemName: "flame.fill").renderingMode(.original)
  }

  @ViewBuilder
  private var logo: some View {
    if #available(iOS 18.0, *) {
      brandImage.resizable().widgetAccentedRenderingMode(.fullColor)
        .scaledToFit()
    } else {
      brandImage.resizable().scaledToFit()
    }
  }

  var body: some View {
    HStack(spacing: 4) {
      logo.frame(width: 23, height: 23)
        // Match the in-app logo crop: remove the source image's white matte.
        .scaleEffect(1.4)
        .clipShape(RoundedRectangle(cornerRadius: 23 * 0.28))
        .widgetAccentable(false)
        .unredacted()
        .accessibilityHidden(true)
      (Text("Spice").foregroundColor(chili) + Text("Strong").foregroundColor(.gray))
        .font(.system(size: 13, weight: .bold))
    }
  }
}

struct MacroRing: View {
  var value: Double
  var goal: Double
  var label: String
  var symbol: String
  var color: Color
  var compact = false
  private var remaining: Int { Int(abs(goal - value).rounded()) }
  var body: some View {
    VStack(spacing: 4) {
      ZStack {
        Circle().stroke(color.opacity(0.15), lineWidth: 5)
        Circle().trim(from: 0, to: min(1, max(0, value / max(1, goal))))
          .stroke(color, style: StrokeStyle(lineWidth: 5, lineCap: .round))
          .rotationEffect(.degrees(-90))
        Image(systemName: symbol).font(.system(size: compact ? 12 : 15, weight: .semibold)).foregroundColor(color)
      }.frame(width: compact ? 29 : 39, height: compact ? 29 : 39)
      Text("\(remaining)\(label == "Calories" ? "" : "g")").font(.system(size: compact ? 16 : 20, weight: .bold)).minimumScaleFactor(0.7)
      Text("\(label) \(value > goal ? "over" : "left")")
        .font(.system(size: 9, weight: .medium)).foregroundColor(.secondary).lineLimit(1).minimumScaleFactor(0.7)
    }.frame(maxWidth: .infinity)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(label): \(value > goal ? Int((value - goal).rounded()) : remaining) \(value > goal ? "over goal" : "remaining")")
  }
}

struct NutritionPanel: View {
  var snapshot: NutritionSnapshot
  var compact = false
  var expired = false
  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack {
        Text(expired ? "Open app to refresh" : "Today").font(.caption.weight(.semibold)).foregroundColor(.secondary)
        Spacer()
        WidgetBrand()
      }
      if expired {
        Text("Your nutrition summary needs a refresh.").font(.subheadline)
      } else {
        HStack(alignment: .top, spacing: 8) {
          MacroRing(value: snapshot.calories, goal: snapshot.calorieGoal, label: "Calories", symbol: "flame.fill", color: .primary, compact: compact)
          MacroRing(value: snapshot.proteinG, goal: snapshot.proteinGoal, label: "Protein", symbol: "bolt.fill", color: .pink, compact: compact)
          MacroRing(value: snapshot.carbsG, goal: snapshot.carbsGoal, label: "Carbs", symbol: "leaf.fill", color: .orange, compact: compact)
          MacroRing(value: snapshot.fatG, goal: snapshot.fatGoal, label: "Fat", symbol: "drop.fill", color: .blue, compact: compact)
        }
      }
    }.padding(14)
  }
}

struct NutritionEntry: TimelineEntry {
  let date: Date
  let snapshot: NutritionSnapshot
}

struct NutritionProvider: TimelineProvider {
  func placeholder(in context: Context) -> NutritionEntry {
    NutritionEntry(date: Date(), snapshot: .empty())
  }
  func getSnapshot(in context: Context, completion: @escaping (NutritionEntry) -> Void) {
    completion(NutritionEntry(date: Date(), snapshot: read()))
  }
  private func read() -> NutritionSnapshot {
    guard let data = UserDefaults(suiteName: NutritionSnapshot.group)?.data(forKey: NutritionSnapshot.key),
      let snapshot = try? JSONDecoder().decode(NutritionSnapshot.self, from: data) else { return .empty() }
    return snapshot.expired ? snapshot.forNewDay(at: Date()) : snapshot
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<NutritionEntry>) -> Void) {
    let now = Date()
    let snapshot = read()
    let midnight = Date(timeIntervalSince1970: snapshot.expiresAt)
    let nextDay = snapshot.forNewDay(at: midnight)
    completion(Timeline(entries: [NutritionEntry(date: now, snapshot: snapshot), NutritionEntry(date: midnight, snapshot: nextDay)],
      policy: .after(midnight.addingTimeInterval(60))))
  }
}

struct NutritionWidgetView: View {
  @Environment(\.widgetFamily) var family
  var entry: NutritionEntry
  var panel: some View {
    Group {
      if family == .systemSmall {
        VStack(spacing: 8) {
          WidgetBrand()
          MacroRing(value: entry.snapshot.calories, goal: entry.snapshot.calorieGoal, label: "Calories", symbol: "flame.fill", color: .primary)
        }.padding(10)
      } else {
        NutritionPanel(snapshot: entry.snapshot, compact: true)
      }
    }.widgetURL(trackerURL)
  }
  var body: some View {
    if #available(iOS 17.0, *) {
      panel.containerBackground(.background, for: .widget)
    } else {
      panel.background(Color(UIColor.systemBackground))
    }
  }
}

struct SpiceStrongNutritionWidget: Widget {
  let kind = "SpiceStrongNutrition"
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: NutritionProvider()) { entry in NutritionWidgetView(entry: entry) }
      .configurationDisplayName("SpiceStrong Nutrition")
      .description("Today's calories and macros remaining. Tap to open Cal Tracker.")
      .supportedFamilies([.systemSmall, .systemMedium])
  }
}

@available(iOS 16.2, *)
struct SpiceStrongLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: NutritionActivityAttributes.self) { context in
      NutritionPanel(snapshot: context.state, expired: context.isStale || context.state.expired)
        .activityBackgroundTint(Color(UIColor.systemBackground))
        .activitySystemActionForegroundColor(.primary)
        .widgetURL(trackerURL)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.center) {
          NutritionPanel(snapshot: context.state, compact: true, expired: context.isStale || context.state.expired)
        }
      } compactLeading: {
        Image(systemName: "flame.fill").foregroundColor(.red)
      } compactTrailing: {
        if context.isStale || context.state.expired { Text("—") }
        else { Text("\(Int(max(0, context.state.calorieGoal - context.state.calories).rounded()))").font(.caption.bold()) }
      } minimal: {
        Image(systemName: "flame.fill").foregroundColor(.red)
      }.widgetURL(trackerURL)
    }
  }
}

@main
struct SpiceStrongWidgets: WidgetBundle {
  var body: some Widget {
    SpiceStrongNutritionWidget()
    SpiceStrongLiveActivity()
  }
}
