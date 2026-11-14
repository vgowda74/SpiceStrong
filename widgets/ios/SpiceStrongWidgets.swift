import SwiftUI
import WidgetKit
import ActivityKit
import UIKit

private let trackerURL = URL(string: "spicestrong://screens/MealPlanScreen")!
private let chili = Color(red: 0.65, green: 0.11, blue: 0.14)

// The transparent spaces between the weight plates keep the mark legible
// when the Lock Screen renders the artwork in a single color.
private struct WidgetBrandMark: View {
  private static let weights = Path { path in
    var plates = Path()
    for rect in [
      CGRect(x: -17, y: -3.5, width: 5, height: 7),
      CGRect(x: -12, y: -8, width: 4, height: 16),
      CGRect(x: -8, y: -13, width: 5.5, height: 26),
      CGRect(x: 0, y: -16, width: 10, height: 32),
    ] {
      plates.addRoundedRect(in: rect, cornerSize: CGSize(width: 2, height: 3))
    }
    let left = CGAffineTransform(translationX: 18, y: 67).rotated(by: -.pi / 12)
    let right = CGAffineTransform(translationX: 85, y: 49).rotated(by: -.pi / 12)
      .scaledBy(x: -0.85, y: 0.85)
    path.addPath(plates, transform: left)
    path.addPath(plates, transform: right)
  }

  private static let pepper = Path { path in
    path.move(to: CGPoint(x: 27, y: 58))
    path.addCurve(to: CGPoint(x: 53, y: 45), control1: CGPoint(x: 43, y: 64), control2: CGPoint(x: 49, y: 57))
    path.addCurve(to: CGPoint(x: 65, y: 33), control1: CGPoint(x: 56, y: 36), control2: CGPoint(x: 59, y: 32))
    path.addCurve(to: CGPoint(x: 79, y: 42), control1: CGPoint(x: 73, y: 32), control2: CGPoint(x: 78, y: 35))
    path.addCurve(to: CGPoint(x: 61, y: 70), control1: CGPoint(x: 82, y: 52), control2: CGPoint(x: 73, y: 65))
    path.addCurve(to: CGPoint(x: 30, y: 73), control1: CGPoint(x: 50, y: 78), control2: CGPoint(x: 38, y: 76))
    path.closeSubpath()
  }

  private static let stem = Path { path in
    path.move(to: CGPoint(x: 60, y: 35))
    path.addQuadCurve(to: CGPoint(x: 66, y: 31), control: CGPoint(x: 60, y: 32))
    path.addCurve(to: CGPoint(x: 69, y: 22), control1: CGPoint(x: 73, y: 29), control2: CGPoint(x: 73, y: 25))
    path.addQuadCurve(to: CGPoint(x: 64, y: 22), control: CGPoint(x: 68, y: 20.5))
    path.addQuadCurve(to: CGPoint(x: 64, y: 18.5), control: CGPoint(x: 62, y: 21))
    path.addCurve(to: CGPoint(x: 75, y: 27), control1: CGPoint(x: 71, y: 16), control2: CGPoint(x: 74, y: 20))
    path.addQuadCurve(to: CGPoint(x: 79, y: 39), control: CGPoint(x: 75, y: 34))
    path.addQuadCurve(to: CGPoint(x: 73, y: 36.5), control: CGPoint(x: 78, y: 42))
    path.addQuadCurve(to: CGPoint(x: 68, y: 36.5), control: CGPoint(x: 71, y: 35))
    path.addQuadCurve(to: CGPoint(x: 60, y: 35), control: CGPoint(x: 66, y: 33))
    path.closeSubpath()
  }

  var body: some View {
    GeometryReader { geometry in
      let scale = CGAffineTransform(scaleX: geometry.size.width / 100, y: geometry.size.height / 100)
      ZStack {
        Self.pepper.applying(scale).fill(Color(red: 0.93, green: 0.16, blue: 0.16))
        Self.weights.applying(scale).fill(.primary)
        Self.stem.applying(scale).fill(Color(red: 0.30, green: 0.62, blue: 0.14))
      }
    }
  }
}

struct WidgetBrand: View {
  var body: some View {
    HStack(spacing: 4) {
      WidgetBrandMark()
        .frame(width: 23, height: 23)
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
