// The plan usage meter on the Mac (the plan usage picture A): a chip in the Desk's header beside "Workers on ...",
// the tightest window across assistants ("62% Claude Code, week") with its bar; a press opens a popover with each
// assistant's windows, their resets and when each was read (hub/server/planusage.mjs `usage`, real numbers only).
// Nothing known: "Plan usage" with a dashed bar. Not drawn when the hub sends none (only OpenCode or Antigravity CLI).

import AppKit

/// A window's bar: its share in blue (orange from 80%), or dashed when no number is known.
final class DeskUsageBar: NSView {
    let percent: Int?
    init(_ percent: Int?, width: CGFloat) {
        self.percent = percent
        super.init(frame: NSRect(x: 0, y: 0, width: width, height: 6))
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: width).isActive = true
        heightAnchor.constraint(equalToConstant: 6).isActive = true
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let b = bounds
            guard let p = percent else {
                let path = NSBezierPath(roundedRect: b.insetBy(dx: 0.5, dy: 0.5), xRadius: 3, yRadius: 3)
                path.setLineDash([3, 2], count: 2, phase: 0)
                path.lineWidth = 1
                Design.color("tx3").withAlphaComponent(0.7).setStroke()
                path.stroke()
                return
            }
            Design.color("card2").setFill()
            NSBezierPath(roundedRect: b, xRadius: 3, yRadius: 3).fill()
            let w = max(p > 0 ? 6 : 0, b.width * CGFloat(min(100, max(0, p))) / 100)
            guard w > 0 else { return }
            Design.color(p >= 80 ? "you" : "work").setFill()
            NSBezierPath(roundedRect: NSRect(x: 0, y: 0, width: w, height: b.height), xRadius: 3, yRadius: 3).fill()
        }
    }
    override func hitTest(_ p: NSPoint) -> NSView? { nil }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

/// The gauge the chip leads with (the picture's: an arc and its needle).
final class DeskGauge: NSView {
    init() {
        super.init(frame: NSRect(x: 0, y: 0, width: 14, height: 14))
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: 14).isActive = true
        heightAnchor.constraint(equalToConstant: 14).isActive = true
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let k = bounds.width / 20
            let arc = NSBezierPath()
            arc.appendArc(withCenter: NSPoint(x: 10 * k, y: 14 * k), radius: 6.5 * k, startAngle: 180, endAngle: 0, clockwise: false)
            arc.move(to: NSPoint(x: 10 * k, y: 14 * k)); arc.line(to: NSPoint(x: 13 * k, y: 10 * k))
            arc.lineWidth = 1.9 * k
            arc.lineCapStyle = .round
            Design.color("tx2").setStroke()
            arc.stroke()
        }
    }
    override func hitTest(_ p: NSPoint) -> NSView? { nil }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

enum DeskUsage {
    /// A time in the person's own clock: "14:40" today, "Wed 05:00" within the week, else "12 Dec".
    static func when(_ iso: String?, now: Date = When.now()) -> String? {
        guard let d = When.date(iso) else { return nil }
        let cal = Calendar.current
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_GB")
        if cal.isDate(d, inSameDayAs: now) { f.dateFormat = "HH:mm" }
        else if abs(d.timeIntervalSince(now)) < 6.5 * 86400 { f.dateFormat = "EEE HH:mm" }
        else { f.dateFormat = "d MMM" }
        return f.string(from: d)
    }

    /// "read 10:52, chord-lab" (its project when the reading came from one), in the hub's words.
    static func readWords(_ u: [String: Any], _ a: [String: Any]) -> String? {
        guard let at = when(a["at"] as? String) else { return nil }
        if let p = a["project"] as? String, !p.isEmpty { return (u["readIn"] as? String ?? "read {time}, {project}").replacingOccurrences(of: "{time}", with: at).replacingOccurrences(of: "{project}", with: p) }
        return (u["read"] as? String ?? "read {time}").replacingOccurrences(of: "{time}", with: at)
    }

    /// The chip's words: "62%" and "Claude Code, week"; or "Plan usage" when nothing is known.
    static func chipWords(_ u: [String: Any]) -> (percent: Int?, words: String) {
        if let tt = u["tightest"] as? [String: Any], let p = tt["percent"] as? Int {
            return (p, "\(tt["name"] as? String ?? ""), \(tt["short"] as? String ?? "")")
        }
        return (nil, (u["empty"] as? [String: Any])?["chip"] as? String ?? "Plan usage")
    }

    /// The popover's page: its title and line, then each assistant: its name, plan and when read; each window with its
    /// bar, percent and reset; or its words when it gives no number.
    static func page(_ u: [String: Any], width: CGFloat = 440) -> NSView {
        let inner = width - 32
        var rows: [NSView?] = [
            fixedLabel(u["title"] as? String ?? "Plan usage", Fonts.pt(15, .bold), "tx"),
            label(u["sub"] as? String ?? "", Fonts.pt(12.5), "tx3"),
        ]
        if let e = u["empty"] as? [String: Any], let why = e["why"] as? String {
            rows.append(rule(inner))
            let w = wrap(why, Fonts.pt(13), "tx3"); w.widthAnchor.constraint(equalToConstant: inner).isActive = true
            rows.append(w)
        }
        // The windows' words in one column as wide as the widest ("Weekly, Fable", a model's own week), never cut.
        let allWins = (u["assistants"] as? [[String: Any]] ?? []).flatMap { $0["windows"] as? [[String: Any]] ?? [] }
        let labW = min(inner - 44 - 20 - 60, max(118, allWins.map { ceil(fixedLabel($0["label"] as? String ?? "", Fonts.pt(13), "tx2").fittingSize.width) }.max() ?? 0))
        for a in u["assistants"] as? [[String: Any]] ?? [] {
            rows.append(rule(inner))
            let name = a["name"] as? String ?? ""
            var head: [NSView?] = [fixedLabel(name, Fonts.pt(14, .bold), "tx")]
            if let plan = a["plan"] as? String { head.append(fixedLabel(plan, Fonts.pt(12.5, .medium), "tx3")) }
            head.append(spring())
            if let r = readWords(u, a) { head.append(fixedLabel(r, Fonts.pt(12, .medium), "tx3")) }
            let h = hstack(head, spacing: 8)
            h.alignment = .firstBaseline
            h.widthAnchor.constraint(equalToConstant: inner).isActive = true
            rows.append(h)
            if let none = a["none"] as? String {
                let w = wrap(none, Fonts.pt(13), "tx3"); w.widthAnchor.constraint(equalToConstant: inner).isActive = true
                rows.append(w)
                continue
            }
            for w in a["windows"] as? [[String: Any]] ?? [] {
                let p = w["percent"] as? Int ?? 0
                let lab = fixedLabel(w["label"] as? String ?? "", Fonts.pt(13), "tx2")
                lab.widthAnchor.constraint(equalToConstant: labW).isActive = true
                let pc = fixedLabel("\(p)%", NSFont.monospacedDigitSystemFont(ofSize: 13, weight: .bold), "tx")
                pc.alignment = .right
                pc.widthAnchor.constraint(equalToConstant: 44).isActive = true
                let line = hstack([lab, DeskUsageBar(p, width: inner - labW - 44 - 20), pc], spacing: 10)
                line.widthAnchor.constraint(equalToConstant: inner).isActive = true
                rows.append(line)
                if let r = when(w["resetsAt"] as? String) {
                    let rs = fixedLabel((u["resets"] as? String ?? "resets {when}").replacingOccurrences(of: "{when}", with: r), Fonts.pt(12), "tx3")
                    rows.append(hstack([NSView.fixed(labW + 10), rs], spacing: 0))
                }
            }
        }
        let v = vstack(rows, spacing: 8, insets: NSEdgeInsets(top: 14, left: 16, bottom: 14, right: 16))
        v.alignment = .leading
        v.widthAnchor.constraint(equalToConstant: width).isActive = true
        return v
    }

    private static func rule(_ w: CGFloat) -> NSView {
        let b = Box(fill: "sep")
        b.translatesAutoresizingMaskIntoConstraints = false
        b.heightAnchor.constraint(equalToConstant: 1).isActive = true
        b.widthAnchor.constraint(equalToConstant: w).isActive = true
        return b
    }
}

extension NSView {
    /// An empty view of a fixed width (a row's indent).
    static func fixed(_ w: CGFloat) -> NSView {
        let v = NSView()
        v.translatesAutoresizingMaskIntoConstraints = false
        v.widthAnchor.constraint(equalToConstant: w).isActive = true
        v.heightAnchor.constraint(equalToConstant: 1).isActive = true
        return v
    }
}

/// A header part that gives way whole (the plan usage chip): it asks for its full width and is the first to give
/// it up; with less than that, it goes out of sight whole, never cut inside, and comes back once there is room.
final class DeskGiveWay: NSView {
    let inner: NSView
    init(_ inner: NSView) {
        self.inner = inner
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        inner.translatesAutoresizingMaskIntoConstraints = true
        addSubview(inner)
        setContentCompressionResistancePriority(.init(150), for: .horizontal)
        setContentHuggingPriority(.required, for: .horizontal)
    }
    required init?(coder: NSCoder) { fatalError() }
    private var full: NSSize { inner.fittingSize }
    override var intrinsicContentSize: NSSize { full }
    override func layout() {
        super.layout()
        let f = full
        inner.frame = NSRect(x: 0, y: ((bounds.height - f.height) / 2).rounded(), width: f.width, height: f.height)
        inner.isHidden = bounds.width + 0.5 < f.width
    }
    override func hitTest(_ p: NSPoint) -> NSView? { inner.isHidden ? nil : super.hitTest(p) }
}
