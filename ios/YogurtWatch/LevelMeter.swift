import SwiftUI
#if !os(watchOS)
import YogurtKit
#endif

/// desktop's five-bar meter: quick to rise, gentle to fall, three still dots while paused.
struct LevelMeter: View {
    /// read each frame, so the level never goes through the view's state
    let level: () -> Double
    let still: Bool
    let color: Color
    @State private var wave = WaveBox()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private let weights: [Double] = [0.5, 0.75, 1, 0.75, 0.5]
    private let bar: CGFloat = 4
    private let gap: CGFloat = 4

    var body: some View {
        TimelineView(.animation(minimumInterval: reduceMotion ? 0.1 : nil, paused: still)) { context in
            Canvas { ctx, size in
                let level = wave.step(to: still ? 0 : self.level(), at: context.date, instant: reduceMotion)
                let heights = still ? [0.0, 0, 0] : weights.map { $0 * level }
                let alpha = still ? 0.5 : 0.45 + 0.55 * level
                let width = CGFloat(heights.count) * bar + CGFloat(heights.count - 1) * gap
                for (i, v) in heights.enumerated() {
                    let h = bar + CGFloat(v) * (size.height - bar)
                    let rect = CGRect(x: (size.width - width) / 2 + CGFloat(i) * (bar + gap), y: (size.height - h) / 2, width: bar, height: h)
                    ctx.fill(Path(roundedRect: rect, cornerRadius: bar / 2), with: .color(color.opacity(alpha)))
                }
            }
        }
        .frame(width: 5 * bar + 4 * gap + 8)
        .accessibilityHidden(true)
    }
}

/// The meter's smoothing, kept across frames without redrawing the view.
final class WaveBox {
    private var wave = Wave()
    private var last: Date?

    func step(to target: Double, at now: Date, instant: Bool) -> Double {
        wave.target = target
        let dt = min(100, (last.map { now.timeIntervalSince($0) } ?? 0) * 1000)
        last = now
        if instant { wave.step(10_000) } else { wave.step(dt) }
        return wave.level
    }
}

