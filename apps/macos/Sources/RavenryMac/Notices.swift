// Notices said by the thing they are about (docs/NOTIFICATIONS.md, the
// notifications picture A): nothing floats over the content. Five places:
//
//   mine       what the person just did: the element says it (a call's card
//              becomes its answered line, a box says Sent under it, the
//              button pressed shows its word with a check), and the day's
//              Activity keeps the line ("by you")
//   nudge      under the box it is about, in red, until he types
//   failed     a red band on the card, row or box where it failed, with Try
//              again and Open it; with no row of its own, at its page's head
//              (in the page, pushing it down); until it is resolved
//   undo       on the element's changed line, "Undo 0:48" and a draining edge
//   elsewhere  "Updates · N" at the Desk's head, opening the day's Activity
//              in the Desk's place (the picture C's timeline)
//
// One store for the app: every window's Desk and pages draw from it, each
// drawing what is keyed to its own elements. The day's lines are kept in
// <data>/activity-<day>.json (their actions are not: a line read back has
// none).

import AppKit

final class Notices {
    static let shared = Notices()

    enum Kind: String { case mine, elsewhere, failed, undo }
    struct Act { let title: String; let run: () -> Void }

    /// One line of the day's Activity.
    final class Line {
        let id: String
        var at: Date
        var kind: Kind
        var text: String
        var detail: String?
        var acts: [Act]
        /// What it is about: a newer line with the same key replaces it (a session's question, the decisions).
        var key: String?
        /// Looked at (Activity opened since it came).
        var seen: Bool
        /// Over: its question answered, its error resolved.
        var resolved = false
        var undoUntil: Date?
        var undoneAt: Date?
        /// Its dot: "bad", "ok", "work", "tx3".
        var mark: String
        /// The same thing said again within ten minutes: one line, "x2", at the latest time.
        var times = 1
        init(id: String, at: Date, kind: Kind, text: String, detail: String?, acts: [Act], key: String?, seen: Bool, mark: String) {
            self.id = id; self.at = at; self.kind = kind; self.text = text; self.detail = detail; self.acts = acts; self.key = key; self.seen = seen; self.mark = mark
        }
        var needsAction: Bool { !resolved && (kind == .failed || (kind == .elsewhere && !acts.isEmpty && undoUntil == nil)) }
        var undoable: Bool { undoneAt == nil && (undoUntil.map { $0 > When.now() } ?? false) }
    }

    /// An action that failed, on its element (by the element's key: "call:<id>", a box's key, "page:<view>").
    struct Failure {
        var head: String
        var text: String
        var retry: (() -> Void)?
        var open: (() -> Void)?
        var at: Date
        var line: String
    }

    /// A call answered on this Desk: its answered line for its minute (the picture A), the decision an agent saved from
    /// it with Undo.
    struct Answered {
        let id: String
        let project: String
        let projectId: String?
        let session: String?
        let title: String
        let said: String
        let picked: Bool
        let at: Date
        var decision: Decision?
        var line: String
    }
    struct Decision {
        var ids: [String]
        var scope: String?
        var quote: String
        var until: Date?
        var undoneAt: Date?
        var undo: (() -> Void)?
        var show: (() -> Void)?
    }

    /// A line at the head of a page (an error with no row of its own, an undo of something the page did).
    struct Band {
        var kind: Kind
        var head: String
        var text: String
        var acts: [Act]
        var undoUntil: Date?
        var at: Date
        var line: String
    }

    private(set) var lines: [Line] = []
    private(set) var failures: [String: Failure] = [:]
    private(set) var nudges: [String: String] = [:]
    private(set) var flashes: [String: (word: String, until: Date)] = [:]
    private(set) var answered: [String: Answered] = [:]
    private(set) var bands: [String: Band] = [:]
    /// When each piece of work seen ready to accept really finished, as the hub says it (`readyAt`: its plan's last
    /// time, its checks' last proof), never when this app first saw it (its row says "finished N min ago").
    private(set) var readySince: [String: Date] = [:]
    /// What Activity shows: "all", "needs" (needs action) or "undo" (undoable).
    var filter = "all"
    /// Bumped at every change: the Desk's signature and the pages' redraws read it.
    private(set) var rev = 0
    private var watchers: [(AnyObject?, () -> Void)] = []
    private var tick: Timer?
    private var n = 0
    /// The day's file (nil: nothing kept, the self-test's offscreen app with no data folder).
    var file: URL?
    private var day = Notices.dayKey(When.now())

    /// How long the answered line stays without a decision to undo, and a box's Sent, a button's word.
    static let answeredFor: TimeInterval = 60
    static let flashFor: TimeInterval = 2.5

    init() {}

    // MARK: watching

    /// `f` runs after each change while `owner` lives.
    func watch(_ owner: AnyObject, _ f: @escaping () -> Void) {
        watchers.removeAll { $0.0 == nil }
        watchers.append((owner, f))
    }
    private func changed() {
        rev += 1
        save()
        for (o, f) in watchers where o != nil { f() }
        startTick()
    }
    /// A clock while something counts down or ends by itself (an undo's minute, a flash, an answered line).
    private func startTick() {
        let live = !flashes.isEmpty || !answered.isEmpty || bands.values.contains { $0.undoUntil != nil }
        if live, tick == nil {
            tick = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.expire() }
        } else if !live { tick?.invalidate(); tick = nil }
    }
    /// What ended by itself goes (a flash, an answered line after its minute and a few seconds to read the kept words).
    func expire() {
        let now = When.now()
        var any = false
        for (k, f) in flashes where f.until <= now { flashes[k] = nil; any = true }
        for (k, a) in answered {
            let end = max(a.at.addingTimeInterval(Notices.answeredFor), a.decision?.until ?? .distantPast).addingTimeInterval(a.decision != nil ? 6 : 0)
            if end <= now { answered[k] = nil; any = true }
        }
        for (k, b) in bands where (b.undoUntil.map { $0.addingTimeInterval(6) <= now } ?? false) { bands[k] = nil; any = true }
        // A new day: yesterday's lines are in their own file.
        let d = Notices.dayKey(now)
        if d != day { day = d; lines.removeAll(); any = true }
        if any { changed() } else { startTick() }
    }

    // MARK: the day's lines

    @discardableResult
    func add(_ kind: Kind, _ text: String, detail: String? = nil, acts: [Act] = [], key: String? = nil, mark: String? = nil, undoUntil: Date? = nil, seen: Bool? = nil) -> Line {
        // The same again (an error after Try again, the same reply sent twice): its line counts it, at the newest time.
        if let i = lines.firstIndex(where: { $0.kind == kind && $0.text == text && $0.detail == detail && When.now().timeIntervalSince($0.at) < 600 && $0.undoneAt == nil }) {
            let l = lines.remove(at: i)
            l.times += 1
            l.at = When.now()
            l.resolved = false
            if !acts.isEmpty { l.acts = acts }
            if let k = key { l.key = k }
            if kind == .elsewhere { l.seen = false }
            lines.insert(l, at: 0)
            changed()
            return l
        }
        n += 1
        let l = Line(id: "n\(Int(When.now().timeIntervalSince1970))-\(n)", at: When.now(), kind: kind, text: text, detail: detail, acts: acts, key: key,
                     seen: seen ?? (kind != .elsewhere && kind != .failed), mark: mark ?? (kind == .failed ? "bad" : kind == .mine ? "ok" : kind == .undo ? "ok" : "work"))
        l.undoUntil = undoUntil
        if let k = key, let i = lines.firstIndex(where: { $0.key == k && !$0.resolved }) { lines.remove(at: i) }
        lines.insert(l, at: 0)
        if lines.count > 400 { lines.removeLast(lines.count - 400) }
        changed()
        return l
    }
    /// The line about `key` is over (its question answered, its error fixed): it leaves New.
    func resolve(key: String) {
        var any = false
        for l in lines where l.key == key && !l.resolved { l.resolved = true; l.seen = true; any = true }
        if any { changed() }
    }
    func line(key: String) -> Line? { lines.first { $0.key == key && !$0.resolved } }
    /// What waits in Updates (its "· N"): the new ones from elsewhere, and what still needs an action (an error, a
    /// question, an update to restart into).
    var waitingCount: Int { lines.filter { !$0.resolved && (($0.kind == .elsewhere && (!$0.seen || $0.needsAction)) || $0.kind == .failed) }.count }
    /// The new ones from elsewhere (Updates' blue dot).
    var newCount: Int { lines.filter { ($0.kind == .elsewhere || ($0.kind == .failed && $0.key?.hasPrefix("x:") == true)) && !$0.seen && !$0.resolved }.count }
    /// Activity opened: every line seen.
    func markSeen() {
        guard lines.contains(where: { !$0.seen }) else { return }
        for l in lines { l.seen = true }
        changed()
    }
    /// A line's Undo pressed and done.
    func undone(_ l: Line, words: String? = nil) {
        l.undoneAt = When.now()
        if let w = words { l.detail = w }
        changed()
    }

    // MARK: in place

    func fail(_ key: String, head: String, text: String, retry: (() -> Void)? = nil, open: (() -> Void)? = nil) {
        // Its Activity line with the same actions as its band (the picture C's timeline: an error with Try again).
        var acts: [Act] = []
        if let r = retry { acts.append(.init(title: t("notice.tryAgain"), run: r)) }
        if let o = open { acts.append(.init(title: t("notice.openIt"), run: o)) }
        let l = add(.failed, head.isEmpty ? text : head, detail: head.isEmpty ? nil : text, acts: acts, key: "f:\(key)", seen: true)
        failures[key] = Failure(head: head, text: text, retry: retry, open: open, at: When.now(), line: l.id)
        changed()
    }
    func clearFailure(_ key: String) {
        guard failures.removeValue(forKey: key) != nil else { return }
        resolve(key: "f:\(key)")
        changed()
    }
    func nudge(_ key: String, _ text: String) {
        nudges[key] = text
        changed()
    }
    func clearNudge(_ key: String) { if nudges.removeValue(forKey: key) != nil { changed() } }
    func flash(_ key: String, _ word: String) {
        flashes[key] = (word, When.now().addingTimeInterval(Notices.flashFor))
        changed()
    }
    func flashWord(_ key: String) -> String? { flashes[key].flatMap { $0.until > When.now() ? $0.word : nil } }

    func answer(_ a: Answered) {
        answered[a.id] = a
        changed()
    }
    /// An answered call's line goes at once (its card is back: the answer did not reach it), and its Activity line with it.
    func unanswer(_ id: String) {
        guard let a = answered.removeValue(forKey: id) else { return }
        if let i = lines.firstIndex(where: { $0.id == a.line }) { lines.remove(at: i) }
        changed()
    }
    /// The answered line a decision an agent saved belongs to: the newest answered here within 10 minutes, of its
    /// session, else of its project.
    /// A decision that names its session goes only on a card of that session (never on another question of its project).
    func answeredFor(project: String?, session: String?) -> String? {
        let recent = answered.values.filter { When.now().timeIntervalSince($0.at) < 600 }.sorted { $0.at > $1.at }
        if let s = session { return recent.first(where: { $0.session == s })?.id }
        if let p = project, let a = recent.first(where: { $0.projectId == p }) { return a.id }
        return nil
    }
    func setDecision(_ id: String, _ d: Decision) {
        guard var a = answered[id] else { return }
        a.decision = d
        answered[id] = a
        changed()
    }
    func decisionUndone(_ id: String) {
        guard var a = answered[id], var d = a.decision else { return }
        d.undoneAt = When.now()
        a.decision = d
        answered[id] = a
        changed()
    }

    func band(_ key: String, _ b: Band) {
        bands[key] = b
        changed()
    }
    func clearBand(_ key: String) { if bands.removeValue(forKey: key) != nil { resolve(key: "f:\(key)"); changed() } }

    /// The pieces of work ready now, each with when it really finished (the hub's `readyAt`; none: long ago). Returns
    /// the ones newly ready that finished within the 15 minutes (their "finished" line in Updates): one seen ready
    /// again after a hub restart, or once its session moved on, finished long before and says nothing (2026-12-13:
    /// a plan finished at 11:32 said "finished just now" after the 15:17 update).
    func ready(_ works: [String: Date?], first: Bool) -> [String] {
        var fresh: [String] = []
        for (id, at) in works {
            let was = readySince[id]
            readySince[id] = at ?? .distantPast
            if was == nil, !first, let at, When.now().timeIntervalSince(at) < 15 * 60 { fresh.append(id) }
        }
        for id in readySince.keys where works[id] == nil { readySince[id] = nil }
        return fresh.sorted()
    }
    /// The pieces of work seen ready (their rows may say "finished N min ago").
    var readySinceKeys: [String] { Array(readySince.keys) }
    /// "finished 1 min ago" while it is fresh (15 minutes).
    func finishedWords(_ id: String) -> String? {
        guard let d = readySince[id], d != .distantPast else { return nil }
        let s = max(0, When.now().timeIntervalSince(d))
        guard s < 15 * 60 else { return nil }
        let m = Int(s / 60)
        return t("notice.finishedAgo", ["ago": m < 1 ? t("notice.justNow") : "\(m) min ago"])
    }

    /// Every word showing now somewhere (the self-test's view of what is said): bands, failures, nudges, flashes,
    /// answered lines and the new lines of Updates.
    var showing: [String] {
        var out: [String] = []
        out += bands.values.sorted { $0.at < $1.at }.map { [$0.head, $0.text].filter { !$0.isEmpty }.joined(separator: " ") }
        out += failures.values.sorted { $0.at < $1.at }.map { [$0.head, $0.text].filter { !$0.isEmpty }.joined(separator: " ") }
        out += nudges.values.sorted()
        out += lines.filter { !$0.resolved && ($0.kind == .elsewhere || $0.kind == .undo) && ($0.undoUntil == nil || $0.undoable || !$0.seen) }.reversed().map(\.text)
        return out
    }

    /// Forgets everything (the self-test, between its screens).
    func clear() {
        lines.removeAll(); failures.removeAll(); nudges.removeAll(); flashes.removeAll(); answered.removeAll(); bands.removeAll()
        changed()
    }

    // MARK: the day's file

    static func dayKey(_ d: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
    /// <data>/activity-<day>.json, read once at launch.
    func open(dir: URL?) {
        guard let dir else { return }
        file = dir.appendingPathComponent("activity-\(day).json")
        guard let f = file, let d = try? Data(contentsOf: f), let a = (try? JSONSerialization.jsonObject(with: d)) as? [[String: Any]] else { return }
        for o in a {
            guard let id = o["id"] as? String, let text = o["text"] as? String, let at = When.date(o["at"] as? String), let k = Kind(rawValue: o["kind"] as? String ?? "") else { continue }
            let l = Line(id: id, at: at, kind: k, text: text, detail: o["detail"] as? String, acts: [], key: o["key"] as? String, seen: true, mark: o["mark"] as? String ?? "tx3")
            l.resolved = true
            l.undoneAt = When.date(o["undone"] as? String)
            lines.append(l)
        }
    }
    private func save() {
        guard let f = file else { return }
        let iso = ISO8601DateFormatter()
        let a: [[String: Any]] = lines.prefix(300).map { l in
            var o: [String: Any] = ["id": l.id, "at": iso.string(from: l.at), "kind": l.kind.rawValue, "text": l.text, "mark": l.mark]
            if let d = l.detail { o["detail"] = d }
            if let k = l.key { o["key"] = k }
            if let u = l.undoneAt { o["undone"] = iso.string(from: u) }
            return o
        }
        guard let d = try? JSONSerialization.data(withJSONObject: a) else { return }
        try? FileManager.default.createDirectory(at: f.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? d.write(to: f, options: .atomic)
    }
}

// MARK: the views the notices are drawn with

/// "0:48": the time left of an undo's minute.
func undoLeft(_ until: Date) -> String {
    let s = max(0, Int(ceil(until.timeIntervalSince(When.now()))))
    return "\(s / 60):" + String(format: "%02d", s % 60)
}

/// The Undo button with its time left, counting down on its own ("Undo 0:48"; the picture A).
final class UndoButton: RButton {
    let until: Date
    private var timer: Timer?
    init(until: Date, title: String = t("notice.undo"), run: @escaping () -> Void) {
        self.until = until
        super.init(title, .normal, small: true, run: run)
        lead = "undo"
        refresh()
    }
    required init?(coder: NSCoder) { fatalError() }
    private func refresh() {
        let w = "\(t("notice.undo"))  \(undoLeft(until))"
        let a = NSMutableAttributedString(string: t("notice.undo"), attributes: [.font: Fonts.pt(12.5, .semibold), .foregroundColor: Design.color("btn-tx")])
        a.append(NSAttributedString(string: "  " + undoLeft(until), attributes: [.font: NSFont.monospacedDigitSystemFont(ofSize: 11.5, weight: .regular), .foregroundColor: Design.color("tx3")]))
        title = w
        attributedTitle = a
        setAccessibilityLabel(w)
        invalidateIntrinsicContentSize()
    }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        timer?.invalidate(); timer = nil
        if window != nil { timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.refresh() } }
    }
}

/// The green edge under an undoable line, draining over its minute (the picture A).
final class DrainEdge: Flipped {
    let from: Date, until: Date
    var color = "ok"
    private var timer: Timer?
    init(from: Date, until: Date) {
        self.from = from; self.until = until
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        heightAnchor.constraint(equalToConstant: 3).isActive = true
        setAccessibilityElement(false)
    }
    required init?(coder: NSCoder) { fatalError() }
    var left: CGFloat {
        let all = max(1, until.timeIntervalSince(from))
        return CGFloat(max(0, min(1, until.timeIntervalSince(When.now()) / all)))
    }
    override func draw(_ r: NSRect) {
        Design.color(color).setFill()
        NSBezierPath(roundedRect: NSRect(x: 0, y: 0, width: bounds.width * left, height: bounds.height), xRadius: 1.5, yRadius: 1.5).fill()
    }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        timer?.invalidate(); timer = nil
        if window != nil { timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in self?.needsDisplay = true } }
    }
}

/// A notice's band: an error (red tint, its warning mark, its head in red and its words, Try again and Open it),
/// or an undoable line (its words, Undo with its time, the draining edge). In the flow of what it is on, never over it.
final class NoticeBand: Box {
    private(set) var buttons: [String: RButton] = [:]
    let words: String
    init(kind: Notices.Kind, head: String, text: String, acts: [Notices.Act], undoUntil: Date? = nil, from: Date? = nil, width: CGFloat? = nil, lines: Int = 3, dismiss: (() -> Void)? = nil) {
        words = [head, text].filter { !$0.isEmpty }.joined(separator: " ")
        let bad = kind == .failed
        super.init(fill: bad ? "bad-t" : "ok-t", ring: nil, radius: 0)
        translatesAutoresizingMaskIntoConstraints = false
        let mark = Icon(bad ? "warn" : "check", bad ? "bad" : "ok", size: 15)
        let say = NSMutableAttributedString()
        if !head.isEmpty { say.append(NSAttributedString(string: head + (text.isEmpty ? "" : " "), attributes: [.font: Fonts.pt(13, .semibold), .foregroundColor: Design.color(bad ? "bad" : "ok")])) }
        if !text.isEmpty { say.append(NSAttributedString(string: text, attributes: [.font: Fonts.pt(13), .foregroundColor: Design.color("tx")])) }
        let l = NSTextField(labelWithAttributedString: say)
        l.lineBreakMode = lines == 1 ? .byTruncatingTail : .byWordWrapping
        l.maximumNumberOfLines = lines
        l.cell?.wraps = lines != 1
        if lines == 1 { l.toolTip = words }
        l.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        l.setContentHuggingPriority(.defaultLow, for: .horizontal)
        if let w = width { l.preferredMaxLayoutWidth = max(100, w - 220) }
        var right: [NSView] = []
        for a in acts {
            let b: RButton
            if a.title == t("notice.undo"), let u = undoUntil { b = UndoButton(until: u, run: a.run) } else {
                b = RButton(a.title, .normal, small: true, run: a.run)
                if bad && a.title == t("notice.tryAgain") { b.titleColor = "bad" }
            }
            buttons[a.title] = b
            right.append(b)
        }
        if let d = dismiss {
            let x = RButton(t("toast.dismiss"), .ghost, small: true, run: d)
            buttons["dismiss"] = x
            right.append(x)
        }
        let row = hstack([mark, l, spring()] + right, spacing: 10, insets: NSEdgeInsets(top: 10, left: 16, bottom: 10, right: 12))
        row.alignment = .centerY
        row.translatesAutoresizingMaskIntoConstraints = false
        addSubview(row)
        var cs = [row.leadingAnchor.constraint(equalTo: leadingAnchor), row.trailingAnchor.constraint(equalTo: trailingAnchor), row.topAnchor.constraint(equalTo: topAnchor)]
        if let u = undoUntil, let f = from {
            let e = DrainEdge(from: f, until: u)
            addSubview(e)
            cs += [e.leadingAnchor.constraint(equalTo: leadingAnchor), e.trailingAnchor.constraint(equalTo: trailingAnchor), e.topAnchor.constraint(equalTo: row.bottomAnchor), e.bottomAnchor.constraint(equalTo: bottomAnchor)]
        } else { cs.append(row.bottomAnchor.constraint(equalTo: bottomAnchor)) }
        NSLayoutConstraint.activate(cs)
        setAccessibilityElement(true)
        setAccessibilityRole(.group)
        setAccessibilityLabel(words)
    }
    required init?(coder: NSCoder) { fatalError() }
}

extension RButton {
    /// The button pressed last and when (a confirmation is said by it: its word with a check, Notices' flash).
    static weak var lastPressed: RButton?
    static var lastPressedAt = Date.distantPast
    /// Its words for a moment ("Copied", "Sent") with a check, in --ok, then its own again.
    func flashWord(_ word: String) {
        guard iconView == nil else { return }
        let was = title, wasColor = titleColor, wasLead = lead
        titleColor = "ok"
        lead = "check"
        setTitle(word)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            guard let self, self.title == word else { return }
            self.titleColor = wasColor
            self.lead = wasLead
            self.setTitle(was)
        }
    }
}
