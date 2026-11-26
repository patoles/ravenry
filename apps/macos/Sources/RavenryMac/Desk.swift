// The Desk (docs/DIRECTION.md, phase 1): the pieces of work, not the
// sessions, over the whole window. Its layout is the approved pictures'
// (the desk2 round: desk2-0-all-projects, desk2-1-desk-trace-folded); its
// colours, type, cards and buttons are Ravenry's.
//
// - All projects (the home): a top bar (the switcher, the model the work
//   runs on, "N calls wait for you", New work), the projects as filters
//   with their status and Talk as a placeholder, then Your calls (answered
//   here, through the checkpoint answer path every card uses), Ready to
//   accept (Accept), Moving (one line each, with its model), Accepted today,
//   and Trace folded at the bottom. A piece of work or a call selected opens
//   its detail beside the list (intent, done-when, the call, proof, Open the
//   work); a piece of work that waits on another says so in a chip.
// - One project: its pieces of work grouped (Needs you, Moving, Accepted
//   today) and the one selected whole: its outcome, done-when checks with
//   their proof, limits, the Now line, Accept, its calls, Trace folded.
// - Trace opens the piece of work's real panes: the board as it is today,
//   with "Back to the work" under the tabs (Board.openTrace).
//
// - Live sessions (the desk3 picture A): a session of no piece of work is
//   folded into the sections, once: working, under Moving with a dashed
//   "no done-when" tag; waiting on the person in its chat, under Your calls
//   ("asked in its chat", Open its chat); recently idle, under Idle; idle for
//   days, folded into one line. Selected, its detail says what it is, its
//   Now line, why it cannot be accepted, and offers a done-when: the checks
//   the person writes, then Make it a piece of work. The projects column
//   takes each project's status from its work and its sessions (calls,
//   waiting, ready, working, then Idle with how long, then Quiet).
//
// The Desk decides nothing: it reads state.works, state.desk and
// state.checkpoints (hub/server/works.mjs) and posts the person's answers,
// Accept, Reopen and Make it a piece of work.

import AppKit

/// What the Desk needs from the board.
struct DeskHost {
    var hub: HubClient
    /// Today's board in front (the Desk goes).
    var toBoard: () -> Void
    /// Trace opened: a piece of work's panes (nil: the board as it is).
    var trace: (HubWork?) -> Void
    /// A pick's pictures side by side (the board's picker).
    var openPicker: (String) -> Void
    /// A session on the board ("<project>/<surface>").
    var openSession: (String) -> Void
    var toast: (String) -> Void
    /// The context a checkpoint card needs (a secret, a drive: drawn as the panel draws them).
    var cardCtx: () -> CardCtx?
    /// New work (NewWork.swift).
    var newWork: (String?) -> Void
}

// MARK: small pieces in Ravenry's style (the pictures' D2)

enum DK {
    static func caps(_ s: String, _ color: String = "tx2") -> NSTextField {
        let l = label(s.uppercased(), Fonts.pt(11.5, .semibold), color)
        l.attributedStringValue = NSAttributedString(string: s.uppercased(), attributes: [.font: Fonts.pt(11.5, .semibold), .foregroundColor: Design.color(color), .kern: 0.8])
        return l
    }
    static func text(_ s: String, _ size: CGFloat = 14, _ color: String = "tx", _ w: NSFont.Weight = .regular) -> CappedText {
        let c = wrap(s, Fonts.pt(size, w), color)
        c.setContentHuggingPriority(.required, for: .vertical)
        return c
    }
    static func card(_ views: [NSView?], spacing: CGFloat = 14, fill: String? = "sheet", ring: String? = "sheet-ring", ringWidth: CGFloat = 1, radius: CGFloat = 14, pad: CGFloat = 20) -> Box {
        let b = boxed(vstack(views, spacing: spacing), fill: fill, ring: ring, radius: radius, insets: NSEdgeInsets(top: pad, left: pad, bottom: pad, right: pad))
        b.ringWidth = ringWidth
        return b
    }
    final class Filler: Flipped { override var intrinsicContentSize: NSSize { NSSize(width: NSView.noIntrinsicMetric, height: 0) } }
    static func filler() -> NSView {
        let f = Filler()
        f.translatesAutoresizingMaskIntoConstraints = false
        f.setContentHuggingPriority(.init(1), for: .vertical)
        f.setContentCompressionResistancePriority(.init(1), for: .vertical)
        return f
    }
    static func row(_ views: [NSView], spacing: CGFloat = 16) -> NSStackView {
        let s = hstack(views, spacing: spacing)
        s.alignment = .top
        s.distribution = .fillEqually
        s.setHuggingPriority(.required, for: .vertical)
        return s
    }
    static func dot(_ c: String, _ side: CGFloat = 8) -> Box {
        let d = Box(fill: c, radius: side / 2)
        d.translatesAutoresizingMaskIntoConstraints = false
        d.widthAnchor.constraint(equalToConstant: side).isActive = true
        d.heightAnchor.constraint(equalToConstant: side).isActive = true
        return d
    }
    /// A done-when check: its mark (proven, open, unproven, taken out, added) and its words.
    static func check(_ c: [String: Any], size: CGFloat = 14, proofs: Bool = false) -> NSView {
        let st = c["state"] as? String ?? "open"
        let (m, col): (String, String) = st == "proven" ? ("✓", "ok") : st == "unproven" ? ("!", "you") : st == "removed" ? ("×", "tx3") : st == "added" ? ("+", "tx3") : ("○", "you")
        let mark = fixedLabel(m, Fonts.pt(size, .bold), col)
        var lines: [NSView?] = [text(c["text"] as? String ?? "", size, st == "removed" || st == "added" ? "tx3" : "tx")]
        if st == "removed" { lines.append(text(t("desk.checkRemoved"), size - 2, "tx3")) }
        if st == "added" { lines.append(text(t("desk.checkAdded"), size - 2, "tx3")) }
        if st == "unproven" { lines.append(text(t("desk.checkNoProof"), size - 2, "you")) }
        if proofs { for p in c["proofs"] as? [[String: Any]] ?? [] { lines.append(text(t("desk.proof", ["text": p["text"] as? String ?? ""]), size - 1.5, "tx2")) } }
        let r = hstack([mark, vstack(lines, spacing: 3)], spacing: 10)
        r.alignment = .top
        return r
    }
    static func button(_ s: String, _ kind: RButton.Kind = .normal, big: Bool = true, run: (() -> Void)? = nil) -> RButton {
        let b = RButton(s, kind, run: run)
        if big { b.titleSize = 13.5; b.heightAnchor.constraint(equalToConstant: 38).isActive = true }
        return b
    }
    static func pill(_ views: [NSView?], fill: String?, ring: String? = nil) -> Box {
        let b = boxed(hstack(views, spacing: 8), fill: fill, ring: ring, radius: 17, insets: NSEdgeInsets(top: 8, left: 14, bottom: 8, right: 14))
        b.ringWidth = 1.5
        b.setContentHuggingPriority(.required, for: .horizontal)
        return b
    }
    /// A project's name as a tag on a piece of work.
    static func tag(_ s: String) -> NSView {
        let b = boxed(fixedLabel(s, Fonts.pt(11.5, .medium), "tx2"), fill: "card2", radius: 5, insets: NSEdgeInsets(top: 2, left: 7, bottom: 2, right: 7))
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(.required, for: .horizontal)
        return b
    }
    /// "waits on <work>": a piece of work that waits on another.
    static func waitsChip(_ title: String) -> NSView {
        let b = boxed(hstack([Icon("clock", "wait", size: 11), fixedLabel(t("desk.waitsOn", ["title": title]), Fonts.pt(11.5, .medium), "wait")], spacing: 4),
                      fill: nil, ring: "wait", radius: 5, insets: NSEdgeInsets(top: 2, left: 6, bottom: 2, right: 7))
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(.init(700), for: .horizontal)
        b.setAccessibilityElement(true)
        b.setAccessibilityLabel(t("desk.waitsOn", ["title": title]))
        return b
    }
    /// A meter (4 high, rounded).
    final class Meter: NSView {
        let pct: CGFloat, color: String
        init(_ pct: CGFloat, _ color: String, width: CGFloat? = nil) {
            self.pct = pct; self.color = color
            super.init(frame: .zero)
            translatesAutoresizingMaskIntoConstraints = false
            heightAnchor.constraint(equalToConstant: 4).isActive = true
            if let w = width { widthAnchor.constraint(equalToConstant: w).isActive = true }
        }
        required init?(coder: NSCoder) { fatalError() }
        override var isFlipped: Bool { true }
        override func draw(_ r: NSRect) {
            effectiveAppearance.performAsCurrentDrawingAppearance {
                Design.color("card2").setFill(); NSBezierPath(roundedRect: bounds, xRadius: 2, yRadius: 2).fill()
                Design.color(color).setFill(); NSBezierPath(roundedRect: NSRect(x: 0, y: 0, width: bounds.width * max(0, min(100, pct)) / 100, height: bounds.height), xRadius: 2, yRadius: 2).fill()
            }
        }
    }
    static func head(_ title: String, _ color: String, _ n: Int) -> NSView {
        let h = hstack([label(title, Fonts.pt(17, .bold)), fixedLabel("· \(n)", Fonts.pt(17, .bold), color), spring()], spacing: 6)
        h.setAccessibilityElement(true)
        h.setAccessibilityLabel("\(title), \(n)")
        return h
    }
    static func colorOf(_ state: String) -> String {
        switch state { case "you": return "you"; case "ready", "accepted": return "ok"; default: return "work" }
    }
    /// A dashed tag: what a session lacks ("no done-when"), or that a call is a session's: lighter than a project's tag.
    static func dashTag(_ s: String) -> NSView {
        let v = DeskDashTag(s)
        v.setContentHuggingPriority(.required, for: .horizontal)
        v.setContentCompressionResistancePriority(.required, for: .horizontal)
        return v
    }
    static func small(_ s: String, _ c: String = "tx2", _ size: CGFloat = 12, _ w: NSFont.Weight = .regular) -> NSTextField { fixedLabel(s, Fonts.pt(size, w), c) }
    /// "22 min ago", "just now".
    static func ago(_ iso: String?) -> String {
        let a = When.ago(iso)
        return a == "now" ? t("desk.justNow") : t("desk.agoShort", ["time": a])
    }
    /// "41 min", "3 hours", "2 days": for a sentence.
    static func longAgo(_ iso: String?) -> String {
        guard let d = When.date(iso) else { return "" }
        let m = max(0, Int(When.now().timeIntervalSince(d) / 60))
        if m < 1 { return "1 min" }
        if m < 60 { return "\(m) min" }
        let h = m / 60
        if h < 24 { return h == 1 ? "1 hour" : "\(h) hours" }
        return h / 24 == 1 ? "1 day" : "\(h / 24) days"
    }
}

/// A dashed tag, drawn with a 3/2.5 dash in the third text colour.
final class DeskDashTag: NSView {
    let text: String
    init(_ s: String) {
        text = s
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        let l = fixedLabel(s, Fonts.pt(11.5, .medium), "tx3")
        l.translatesAutoresizingMaskIntoConstraints = false
        addSubview(l)
        NSLayoutConstraint.activate([l.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 7), l.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -7),
                                     l.topAnchor.constraint(equalTo: topAnchor, constant: 2), l.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -2)])
        setAccessibilityElement(true)
        setAccessibilityLabel(s)
    }
    required init?(coder: NSCoder) { fatalError() }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let p = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.75, dy: 0.75), xRadius: 5, yRadius: 5)
            p.lineWidth = 1
            let dash: [CGFloat] = [3, 2.5]
            p.setLineDash(dash, count: 2, phase: 0)
            Design.color("tx3").setStroke()
            p.stroke()
        }
    }
}

/// A one-line field that tells each change and its Return (a call's own words).
final class DeskField: NSTextField, NSTextFieldDelegate {
    var onChange: ((String) -> Void)?
    var onSubmit: ((String) -> Void)?
    init(_ placeholder: String, value: String = "") {
        super.init(frame: .zero)
        placeholderString = placeholder
        stringValue = value
        isBordered = false
        drawsBackground = false
        focusRingType = .none
        font = Fonts.pt(13.5)
        textColor = Design.color("tx")
        delegate = self
        translatesAutoresizingMaskIntoConstraints = false
        cell?.usesSingleLineMode = true
        cell?.isScrollable = true
    }
    required init?(coder: NSCoder) { fatalError() }
    func controlTextDidChange(_ n: Notification) { onChange?(stringValue) }
    func control(_ c: NSControl, textView: NSTextView, doCommandBy sel: Selector) -> Bool {
        if sel == #selector(NSResponder.insertNewline(_:)) {
            let v = stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            if !v.isEmpty { onSubmit?(v) }
            return true
        }
        return false
    }
    /// In its ringed box, as the board's fields are.
    func boxedField() -> Box {
        let b = boxed(self, fill: "input", ring: "sep", radius: 8, insets: NSEdgeInsets(top: 8, left: 11, bottom: 8, right: 11))
        b.ringsOnFocus = true
        return b
    }
}

/// A row that opens what it stands for on a press (a piece of work, a project, a call).
final class DeskPress: Box {
    var onPress: (() -> Void)?
    var key = ""
    override func mouseDown(with e: NSEvent) {}
    override func mouseUp(with e: NSEvent) {
        if bounds.contains(convert(e.locationInWindow, from: nil)) { onPress?() }
    }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .pointingHand) }
    override func accessibilityPerformPress() -> Bool { onPress?(); return true }
    func press() { onPress?() }
}

// MARK: the Desk

final class DeskView: Box {
    var host: DeskHost?
    /// The project it shows (nil: all projects).
    private(set) var scope: String?
    /// The piece of work selected: its detail beside the list (all projects), or whole (one project).
    private(set) var selected: String?
    /// A call of a session of no piece of work, selected (all projects).
    private(set) var selectedCall: String?
    /// A live session of no piece of work, selected (all projects): "<project>/<surface>".
    private(set) var selectedSession: String?
    /// The sessions idle for days, shown (else one line).
    private(set) var showStale = false
    /// The done-when checks the person writes for a session, by session (kept across a new state).
    private var checkDrafts: [String: [String]] = [:]
    /// The sessions whose checks are being edited.
    private var editingChecks: Set<String> = []
    /// Sessions being made pieces of work now, and the piece of work made, to select once the hub lists it.
    private var making: Set<String> = []
    private var pendingWork: String?
    private let top = Box(fill: "sheet")
    /// The projects column, the main column and Talk below the column (read by the self-test).
    let nav = StackScroll(spacing: 18, insets: NSEdgeInsetsZero)
    let main = StackScroll(spacing: 14, insets: NSEdgeInsets(top: 0, left: 0, bottom: 8, right: 0))
    private let traceBar = DeskPress(fill: "term-bg", ring: "sheet-ring", radius: 16)
    let talk = Box()
    private var detail: Box?
    private var signature = ""
    /// What the person typed in a call's field, by call (kept across a new state).
    private var drafts: [String: String] = [:]
    /// The calls being answered now.
    private var busy: Set<String> = []
    private var focusedCall: String?
    /// For the self-test: buttons and rows by name.
    private(set) var buttons: [String: RButton] = [:]
    private(set) var rows: [String: DeskPress] = [:]
    private(set) var fields: [String: DeskField] = [:]
    /// What it last did, for the self-test.
    private(set) var log: [String] = []
    /// The checkpoint cards built for a secret or a drive, kept per call as the panel keeps them.
    private var cardUI: [String: CardUI] = [:]
    static let barH: CGFloat = 64, pad: CGFloat = 28

    init() {
        super.init(fill: "win")
        for v in [top, nav, main, traceBar, talk] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = true; addSubview(v) }
        for sc in [nav, main] { sc.hasVerticalScroller = true }
        let line = Box(fill: "sep")
        line.frame = NSRect(x: 0, y: DeskView.barH - 1, width: 6000, height: 1)
        top.addSubview(line)
        traceBar.appearance = NSAppearance(named: .darkAqua)
        traceBar.setAccessibilityRole(.button)
        setAccessibilityRole(.group)
        setAccessibilityLabel(t("desk.title"))
    }
    required init?(coder: NSCoder) { fatalError() }

    override var acceptsFirstResponder: Bool { true }

    private var detailShown: Bool { scope == nil && (selected != nil || selectedCall != nil || selectedSession != nil) }

    override func layout() {
        super.layout()
        let W = bounds.width, H = bounds.height, p = DeskView.pad, y0 = DeskView.barH + 24
        top.frame = NSRect(x: 0, y: 0, width: W, height: DeskView.barH)
        let nw: CGFloat = scope == nil ? 260 : 300
        let talkH: CGFloat = scope == nil ? 46 : 0
        talk.isHidden = scope != nil
        if scope == nil { talk.frame = NSRect(x: p + 4, y: H - p - talkH, width: nw, height: talkH) }
        nav.frame = NSRect(x: p + 4, y: y0, width: nw, height: max(10, H - y0 - p - (talkH > 0 ? talkH + 12 : 0)))
        let dw: CGFloat = detailShown ? 356 : 0
        if let d = detail { d.frame = NSRect(x: W - dw - 24, y: DeskView.barH + 20, width: dw, height: max(10, H - DeskView.barH - 44)) }
        let x0 = p + 4 + nw + p
        // Beside the detail: 20 between them; else to the right margin.
        let mw = max(200, dw > 0 ? W - 24 - dw - 20 - x0 : W - x0 - p - 4)
        traceBar.frame = NSRect(x: x0, y: H - p - 54, width: mw, height: 54)
        main.frame = NSRect(x: x0, y: y0, width: mw, height: max(10, traceBar.frame.minY - 18 - y0))
    }

    // MARK: what it shows

    func show(project: String?, work: String? = nil) {
        scope = project
        selected = work
        selectedCall = nil
        selectedSession = nil
        signature = ""
        log.append("scope \(project ?? "all")\(work.map { " work \($0)" } ?? "")")
        update(host?.hub.state)
    }

    func select(work: String?) {
        selected = work
        selectedCall = nil
        selectedSession = nil
        signature = ""
        log.append("select \(work ?? "none")")
        update(host?.hub.state)
    }

    func select(call: String?) {
        selectedCall = call
        selected = nil
        selectedSession = nil
        signature = ""
        log.append("select call \(call ?? "none")")
        update(host?.hub.state)
    }

    /// A live session of no piece of work: its detail beside the list (all projects).
    func select(session key: String?) {
        if scope != nil { scope = nil }
        selectedSession = key
        selected = nil
        selectedCall = nil
        signature = ""
        log.append("select session \(key ?? "none")")
        update(host?.hub.state)
    }

    /// The sessions idle for days: listed, or folded into one line.
    func toggleStale() {
        showStale.toggle()
        signature = ""
        log.append("idle for days \(showStale ? "shown" : "folded")")
        update(host?.hub.state)
    }

    /// Esc: the detail closes, else back to all projects. False: nothing to do.
    func escape() -> Bool {
        if detailShown { selected = nil; selectedCall = nil; selectedSession = nil; signature = ""; update(host?.hub.state); log.append("esc: detail"); return true }
        if scope != nil { show(project: nil); log.append("esc: all projects"); return true }
        return false
    }

    /// The open checkpoints the Desk shows (every kind, on this machine or another).
    static func openCalls(_ st: HubState) -> [[String: Any]] {
        st.checkpoints.filter { ($0["state"] as? String) == "open" }.sorted { ($0["created_at"] as? String ?? "") < ($1["created_at"] as? String ?? "") }
    }

    /// The pieces of work it shows: all, or the project's; accepted ones only today's.
    private func shown(_ st: HubState) -> [HubWork] {
        st.works.filter { w in (scope == nil || w.project == scope) && (w.state != "accepted" || When.date(w.acceptedAt).map { Calendar.current.isDateInToday($0) } ?? false) }
    }

    func update(_ st: HubState?) {
        guard let st else { return }
        let calls = DeskView.openCalls(st).filter { scope == nil || $0["projectId"] as? String == scope }
        let ws = shown(st)
        let ds = st.deskSessions.filter { scope == nil || $0.project == scope }
        // A session just made a piece of work: that work selected once the hub lists it.
        if let pw = pendingWork, st.work(pw) != nil { selected = pw; selectedSession = nil; selectedCall = nil; pendingWork = nil; log.append("made \(pw): selected") }
        if let k = selectedSession, st.deskSession(k) == nil, pendingWork == nil { selectedSession = nil }
        // The selected one may have left (accepted yesterday, its plan gone): the first, in one project.
        if let s = selected, st.work(s) == nil { selected = nil }
        if scope != nil, selected == nil { selected = ws.first?.id }
        if let c = selectedCall, !calls.contains(where: { $0["id"] as? String == c }) { selectedCall = nil }
        let sigObj: [String: Any] = ["w": ws.map(\.raw), "c": calls.map { ["id": $0["id"] ?? "", "s": $0["state"] ?? "", "w": $0["workId"] ?? "", "v": (($0["variants"] as? [Any]) ?? []).count, "h": ($0["words"] as? [String: Any])?["head"] ?? ""] },
                                      "s": scope ?? "", "sel": selected ?? "", "call": selectedCall ?? "", "b": busy.sorted(), "p": st.projects.map(\.id),
                                      "d": ds.map(\.raw), "ds": st.deskStatus, "ss": selectedSession ?? "", "st": showStale, "ed": editingChecks.sorted(), "mk": making.sorted(),
                                      "ck": checkDrafts.mapValues { $0.count }]
        let sig = (try? JSONSerialization.data(withJSONObject: sigObj, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? UUID().uuidString
        guard sig != signature else { return }
        signature = sig
        // The call with the keyboard keeps it when the Desk is drawn again.
        if let fe = window?.firstResponder as? NSTextView, let f = (fe.delegate as AnyObject?) as? DeskField, let k = fields.first(where: { $0.value === f })?.key { focusedCall = k } else { focusedCall = nil }
        buttons = [:]; rows = [:]; fields = [:]
        buildTop(st, ws, calls, ds)
        if scope == nil { buildTalk() }
        nav.set(scope == nil ? navAll(st, ws, calls, ds) : navProject(st, ws, ds))
        main.set(scope == nil ? mainAll(st, ws, calls, ds) : mainProject(st, ws, calls))
        buildTrace(st, ws)
        detail?.removeFromSuperview()
        detail = nil
        if detailShown, let d = detailView(st, calls) { detail = d; d.translatesAutoresizingMaskIntoConstraints = true; addSubview(d) }
        needsLayout = true
        layoutSubtreeIfNeeded()
        if let k = wantFocus ?? focusedCall, let f = fields[k] { window?.makeFirstResponder(f); f.currentEditor()?.selectedRange = NSRange(location: f.stringValue.utf16.count, length: 0) }
        wantFocus = nil
    }

    /// A field to give the keyboard to after the next build (a new check line).
    private var wantFocus: String?

    // MARK: the top bar

    private func buildTop(_ st: HubState, _ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession]) {
        top.subviews.filter { !($0 is Box && $0.frame.height == 1) }.forEach { $0.removeFromSuperview() }
        let p = scope.flatMap { st.project($0) }
        // The switcher: All projects, or the project, with every project to pick.
        let switcher = DeskPress(radius: 8)
        let sl = hstack([fixedLabel(p?.name ?? t("desk.allProjects"), Fonts.pt(18, .bold)), Icon("down", "tx2", size: 13)], spacing: 10, insets: NSEdgeInsets(top: 4, left: 4, bottom: 4, right: 6))
        sl.translatesAutoresizingMaskIntoConstraints = false
        switcher.addSubview(sl)
        NSLayoutConstraint.activate([sl.leadingAnchor.constraint(equalTo: switcher.leadingAnchor), sl.trailingAnchor.constraint(equalTo: switcher.trailingAnchor), sl.topAnchor.constraint(equalTo: switcher.topAnchor), sl.bottomAnchor.constraint(equalTo: switcher.bottomAnchor)])
        switcher.onPress = { [weak self] in self?.switchMenu(st) }
        switcher.setAccessibilityRole(.popUpButton)
        switcher.setAccessibilityLabel(t("desk.switcherA11y", ["name": p?.name ?? t("desk.allProjects")]))
        rows["switcher"] = switcher
        var lead: [NSView?] = [Icon("logo", "tx", size: 20), switcher]
        if let goal = (p?.brief?["goal"] as? String).flatMap({ $0.isEmpty ? nil : $0 }) { lead.append(yields(label(goal, Fonts.pt(13.5, .medium), "tx2"))) }
        // The model the moving work runs on, the most of it.
        let models = ws.filter { $0.state != "accepted" }.compactMap(\.modelShort) + ds.filter { $0.group == "moving" }.compactMap(\.modelName)
        let model = Dictionary(grouping: models, by: { $0 }).max { $0.value.count < $1.value.count }?.key
        var trail: [NSView?] = []
        if let m = model {
            let w = NSMutableAttributedString(string: t("desk.workersOn") + " ", attributes: [.font: Fonts.pt(13), .foregroundColor: Design.color("tx2")])
            w.append(NSAttributedString(string: m, attributes: [.font: Fonts.pt(13, .semibold), .foregroundColor: Design.color("tx")]))
            let l = label("", Fonts.pt(13)); l.attributedStringValue = w
            l.setContentCompressionResistancePriority(.required, for: .horizontal)
            trail.append(DK.pill([l], fill: "card", ring: "sep"))
        }
        // The sessions at work (a piece of work's too), then all that waits: calls, plan gates, questions in a chat.
        let working = workingCount(st)
        if working > 0 { trail.append(DK.pill([DK.dot("work", 9), fixedLabel(t("desk.nWorking", ["n": "\(working)"]), Fonts.pt(13, .semibold), "tx")], fill: "card", ring: "sep")) }
        let n = waitCount(ws, calls, ds)
        if n > 0 { trail.append(DK.pill([DK.dot("you"), fixedLabel(t(n == 1 ? "desk.oneWaits" : "desk.nWait", ["n": "\(n)"]), Fonts.pt(13, .semibold), "you")], fill: "you-t")) }
        let board = DK.button(t("desk.toBoard"), .normal) { [weak self] in self?.host?.toBoard() }
        board.toolTip = t("desk.toBoardTip")
        buttons["board"] = board
        let new = DK.button("+  " + t("desk.newWork"), .primary) { [weak self] in self?.host?.newWork(self?.scope) }
        buttons["newWork"] = new
        trail += [board, new]
        let h = hstack(lead + [spring() as NSView?] + trail, spacing: 14, insets: NSEdgeInsets(top: 0, left: Design.stripLead + 8, bottom: 0, right: 28))
        h.translatesAutoresizingMaskIntoConstraints = false
        top.addSubview(h)
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: top.leadingAnchor), h.trailingAnchor.constraint(equalTo: top.trailingAnchor), h.centerYAnchor.constraint(equalTo: top.centerYAnchor)])
    }

    /// What waits for the person: open calls, plan gates, and questions asked in a session's chat.
    private func waitCount(_ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession]) -> Int {
        calls.count + ws.filter { $0.gate != nil }.count + ds.filter { $0.group == "calls" }.count
    }

    /// The sessions working now, in the projects shown: a piece of work's and the others.
    private func workingCount(_ st: HubState) -> Int {
        st.projects.filter { scope == nil || $0.id == scope }.flatMap(\.sessions).filter { $0.state == "working" && $0.program == nil && !$0.handed }.count
    }

    private func switchMenu(_ st: HubState) {
        let m = switcherMenu(st)
        if let b = rows["switcher"] { m.popUp(positioning: nil, at: NSPoint(x: 0, y: b.bounds.height + 4), in: b) }
    }

    /// All projects, then every project the hub knows, as the sidebar lists them: work can start in any.
    func switcherMenu(_ st: HubState) -> NSMenu {
        let m = NSMenu()
        m.addItem(MenuAction.item(t("desk.allProjects")) { [weak self] in self?.show(project: nil) })
        m.addItem(.separator())
        for p in st.projects { m.addItem(MenuAction.item(p.name) { [weak self] in self?.show(project: p.id) }) }
        return m
    }

    private func buildTalk() {
        talk.subviews.forEach { $0.removeFromSuperview() }
        let b = boxed(hstack([Icon("ask", "tx3", size: 15), label(t("desk.talk"), Fonts.pt(14, .semibold), "tx2"), spring(), fixedLabel(t("desk.talkLater"), Fonts.pt(12.5), "tx3")], spacing: 10),
                      fill: "sheet", ring: "sheet-ring", radius: 10, insets: NSEdgeInsets(top: 12, left: 12, bottom: 12, right: 12))
        b.toolTip = t("desk.talkTip")
        b.translatesAutoresizingMaskIntoConstraints = false
        talk.addSubview(b)
        NSLayoutConstraint.activate([b.leadingAnchor.constraint(equalTo: talk.leadingAnchor), b.trailingAnchor.constraint(equalTo: talk.trailingAnchor), b.topAnchor.constraint(equalTo: talk.topAnchor), b.bottomAnchor.constraint(equalTo: talk.bottomAnchor)])
    }

    // MARK: all projects: the filters

    /// A project's status on the Desk, from the hub (state.desk: its work and its sessions): its words, colour,
    /// rank (0 calls, 1 waiting, 2 ready, 3 working, 4 moving, 5 idle, 6 quiet) and, idle, since when.
    /// An older hub sends no desk: its calls, else ready, moving, quiet, as before.
    private func status(_ st: HubState, _ pid: String, _ ws: [HubWork], _ calls: [[String: Any]]) -> (words: String, color: String, rank: Int, since: String?) {
        if st.desk {
            let x = st.deskStatus[pid] ?? [:]
            let n = (x["n"] as? NSNumber)?.intValue ?? 0
            let since = x["idleSince"] as? String
            switch x["kind"] as? String ?? "quiet" {
            case "calls": return (t(n == 1 ? "desk.oneCall" : "desk.nCalls", ["n": "\(n)"]), "you", 0, nil)
            case "waiting": return (t("desk.waiting"), "you", 1, nil)
            case "ready": return (t("desk.readyToAccept").lowercased(), "ok", 2, nil)
            case "working": return (n > 1 ? t("desk.nWorking", ["n": "\(n)"]) : t("desk.working"), "work", 3, nil)
            case "moving": return (t("desk.moving").lowercased(), "work", 4, nil)
            case "idle":
                let w = since.map { t("desk.idleFor", ["time": When.ago($0) == "now" ? t("desk.justNow") : When.ago($0)]) } ?? t("desk.idleShort")
                return (w, (x["days"] as? Bool ?? true) ? "tx3" : "tx2", 5, since)
            default: return ("", "tx3", 6, nil)
            }
        }
        let mine = ws.filter { $0.project == pid }
        let n = calls.filter { $0["projectId"] as? String == pid }.count + mine.filter { $0.gate != nil }.count
        if n > 0 { return (t(n == 1 ? "desk.oneCall" : "desk.nCalls", ["n": "\(n)"]), "you", 0, nil) }
        if mine.contains(where: { $0.state == "ready" }) { return (t("desk.readyToAccept").lowercased(), "ok", 2, nil) }
        if mine.contains(where: { $0.state == "moving" }) { return (t("desk.moving").lowercased(), "work", 4, nil) }
        return ("", "tx3", 6, nil)
    }

    private func navAll(_ st: HubState, _ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession]) -> [NSView] {
        func row(_ key: String, _ name: String, _ dot: String?, _ status: String, _ statusC: String, selected: Bool, icon: Bool = false, compact: Bool = false, a11y: String? = nil) -> NSView {
            let r = DeskPress(fill: selected ? "card" : nil, ring: selected ? "tx3" : nil, radius: 10)
            let pad: CGFloat = compact ? 5 : 10
            let line = hstack([icon ? Icon("logo", "tx", size: 15) : dot.map { DK.dot($0, compact ? 6 : 8) }, yields(label(name, Fonts.pt(compact ? 13 : 14, selected || icon ? .semibold : .regular), compact ? "tx2" : "tx")),
                               status.isEmpty ? nil : fixedLabel(status, Fonts.pt(compact ? 12 : 12.5, .medium), statusC)],
                              spacing: 10, insets: NSEdgeInsets(top: pad, left: 12, bottom: pad, right: 12))
            r.addSubview(line)
            line.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([line.leadingAnchor.constraint(equalTo: r.leadingAnchor), line.trailingAnchor.constraint(equalTo: r.trailingAnchor), line.topAnchor.constraint(equalTo: r.topAnchor), line.bottomAnchor.constraint(equalTo: r.bottomAnchor)])
            r.key = key
            r.setAccessibilityLabel(a11y ?? "\(name), \(status)")
            rows[key] = r
            return r
        }
        let n = waitCount(ws, calls, ds)
        let all = row("project:all", t("desk.allProjects"), nil, n > 0 ? t("desk.nWaitShort", ["n": "\(n)"]) : "", "you", selected: true, icon: true)
        // Every project the hub knows: those with something on first (calls, waiting, ready, working, moving), the most first;
        // then Idle, the most recent first, smaller; then Quiet (nothing runs at all), by name.
        let list = st.projects.map { p in (p, status(st, p.id, ws, calls)) }
        let count = { (id: String) in (st.deskStatus[id]?["n"] as? NSNumber)?.intValue ?? 0 }
        let active = list.filter { $0.1.rank < 5 }.sorted { a, b in
            a.1.rank != b.1.rank ? a.1.rank < b.1.rank : count(a.0.id) != count(b.0.id) ? count(a.0.id) > count(b.0.id) : a.0.name.localizedStandardCompare(b.0.name) == .orderedAscending
        }
        let idle = list.filter { $0.1.rank == 5 }.sorted { a, b in (a.1.since ?? "") != (b.1.since ?? "") ? (a.1.since ?? "") > (b.1.since ?? "") : a.0.name < b.0.name }
        let quiet = list.filter { $0.1.rank >= 6 }.sorted { $0.0.name.localizedStandardCompare($1.0.name) == .orderedAscending }
        func prow(_ p: HubProject, _ s: (words: String, color: String, rank: Int, since: String?)) -> NSView {
            let v: NSView
            switch s.rank {
            case 5: v = row("project:\(p.id)", p.name, "idle", s.words, s.color, selected: false, compact: true)
            case 6...: v = row("project:\(p.id)", p.name, nil, "", "tx3", selected: false, compact: true, a11y: "\(p.name), \(t("desk.quiet"))")
            default: v = row("project:\(p.id)", p.name, s.color, s.words, s.color, selected: false)
            }
            (v as? DeskPress)?.onPress = { [weak self] in self?.show(project: p.id) }
            return v
        }
        var out: [NSView] = [vstack([DK.caps(t("desk.projects")), all], spacing: 8)]
        if !active.isEmpty { out.append(vstack(active.map { prow($0.0, $0.1) }, spacing: 2)) }
        if !idle.isEmpty { out.append(vstack([DK.caps(t("desk.idle"), "tx3") as NSView?] + idle.map { prow($0.0, $0.1) as NSView? }, spacing: 1)) }
        // Below the ones with something on: a Quiet label, when there are others.
        if !quiet.isEmpty {
            let qrows = vstack(quiet.map { prow($0.0, $0.1) }, spacing: 1)
            out.append(active.isEmpty && idle.isEmpty ? qrows : vstack([DK.caps(t("desk.quiet"), "tx3"), qrows], spacing: 8))
        }
        out.append(DK.text(t("desk.projectsNote"), 12.5, "tx3"))
        return out
    }

    // MARK: all projects: the column

    private func mainAll(_ st: HubState, _ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession]) -> [NSView] {
        var out: [NSView] = []
        let gates = ws.filter { $0.gate != nil }
        // A session waiting on the person in its chat (no card): its own card, the width of the column, below the others.
        let chat = ds.filter { $0.group == "calls" }
        let nCalls = calls.count + gates.count + chat.count
        if nCalls > 0 {
            out.append(DK.head(t("desk.yourCalls"), "you", nCalls))
            if !calls.isEmpty || !gates.isEmpty { out.append(callsGrid(st, calls, gates)) }
            for c in chat { out.append(chatCard(c)) }
        } else {
            out.append(DK.head(t("desk.yourCalls"), "tx3", 0))
            out.append(DK.text(t("desk.noCalls"), 13.5, "tx3"))
        }
        let ready = ws.filter { $0.state == "ready" }
        if !ready.isEmpty {
            out.append(DK.head(t("desk.readyToAccept"), "ok", ready.count))
            var cells = ready.map { readyCard($0) }
            if cells.count % 2 == 1 { cells.append(NSView()) }
            var i = 0
            while i < cells.count { out.append(DK.row([cells[i], cells[i + 1]], spacing: 12)); i += 2 }
        }
        // Moving: the pieces of work, then the sessions at work with no done-when, the longest at work first.
        let moving = ws.filter { $0.state == "moving" || ($0.state == "you" && $0.callCount == 0) }
        let busyS = ds.filter { $0.group == "moving" }
        if !moving.isEmpty || !busyS.isEmpty {
            out.append(DK.head(t("desk.moving"), "work", moving.count + busyS.count))
            out.append(DK.card(moving.map { movingLine($0) } + busyS.map { sessionLine($0) }, spacing: 8, radius: 14, pad: 12))
        }
        let acc = ws.filter { $0.state == "accepted" }
        if !acc.isEmpty {
            out.append(DK.head(t("desk.acceptedToday"), "ok", acc.count))
            out.append(buttonRow(acc.map { w in
                let r = DeskPress()
                let h = hstack([fixedLabel("✓", Fonts.pt(13, .bold), "ok"), fixedLabel(w.title, Fonts.pt(13), "tx2"), DK.tag(w.projectName)], spacing: 7)
                r.addSubview(h)
                h.translatesAutoresizingMaskIntoConstraints = false
                NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: r.leadingAnchor), h.trailingAnchor.constraint(equalTo: r.trailingAnchor), h.topAnchor.constraint(equalTo: r.topAnchor), h.bottomAnchor.constraint(equalTo: r.bottomAnchor)])
                r.onPress = { [weak self] in self?.select(work: w.id) }
                r.key = "work:\(w.id)"
                r.setAccessibilityLabel(t("desk.acceptedA11y", ["title": w.title]))
                rows["accepted:\(w.id)"] = r
                return r
            }, spacing: 20))
        }
        // Idle: the sessions that finished a turn lately, then the ones idle for days in one line (Show lists them).
        let idle = ds.filter { $0.group == "idle" }, stale = ds.filter { $0.group == "stale" }
        if !idle.isEmpty || !stale.isEmpty {
            out.append(DK.head(t("desk.idle"), "tx3", idle.isEmpty ? stale.count : idle.count))
            var lines: [NSView?] = idle.map { sessionLine($0) }
            if !stale.isEmpty {
                var names: [String] = []
                for x in stale where !names.contains(x.projectName) { names.append(x.projectName) }
                let shownNames = names.prefix(3).joined(separator: ", ")
                let list = names.count > 3 ? t("desk.andMore", ["list": shownNames, "n": "\(names.count - 3)"]) : shownNames
                let more = RButton(showStale ? t("desk.hide") : t("desk.show"), .link) { [weak self] in self?.toggleStale() }.sizedText(12.5)
                buttons["staleToggle"] = more
                let fold = hstack([Icon("clock", "tx3", size: 13), yields(label(t(stale.count == 1 ? "desk.idleFoldOne" : "desk.idleFoldN", ["n": "\(stale.count)", "list": list]), Fonts.pt(12.5), "tx3")), more], spacing: 8,
                                  insets: NSEdgeInsets(top: 2, left: 6, bottom: 2, right: 6))
                fold.setAccessibilityElement(true)
                fold.setAccessibilityLabel(t(stale.count == 1 ? "desk.idleFoldOne" : "desk.idleFoldN", ["n": "\(stale.count)", "list": list]))
                rows["staleFold"] = nil
                if showStale { lines += stale.map { sessionLine($0) } }
                lines.append(fold)
            }
            out.append(DK.card(lines, spacing: 8, fill: nil, ring: "sheet-ring", radius: 14, pad: 12))
        }
        if ws.isEmpty && calls.isEmpty && ds.isEmpty {
            out.append(DK.card([label(t("desk.emptyHead"), Fonts.pt(16, .semibold)), DK.text(t("desk.emptyText"), 13.5, "tx2"),
                                hstack([DK.button("+  " + t("desk.newWork"), .primary) { [weak self] in self?.host?.newWork(nil) }, spring()], spacing: 0)], spacing: 10, radius: 14, pad: 18))
        }
        return out
    }

    /// Your calls: a pick wide on the left, the others stacked beside it; without a pick, two columns.
    private func callsGrid(_ st: HubState, _ calls: [[String: Any]], _ gates: [HubWork]) -> NSView {
        var cards: [(wide: Bool, view: NSView)] = calls.map { cp in ((cp["kind"] as? String) == "pick", callCard(st, cp)) }
        cards += gates.map { (false, gateCard($0)) }
        let wide = cards.filter(\.wide).map(\.view), rest = cards.filter { !$0.wide }.map(\.view)
        if !wide.isEmpty && !rest.isEmpty {
            let l = vstack(wide, spacing: 12), r = vstack(rest, spacing: 12)
            let h = hstack([l, r], spacing: 12)
            h.alignment = .top
            h.distribution = .fill
            r.setHuggingPriority(.init(1), for: .horizontal)
            l.widthAnchor.constraint(equalTo: r.widthAnchor, multiplier: 1.35).isActive = true
            return h
        }
        let list = wide.isEmpty ? rest : wide
        if list.count == 1 { return list[0] }
        var left: [NSView] = [], right: [NSView] = []
        for (i, v) in list.enumerated() { if i % 2 == 0 { left.append(v) } else { right.append(v) } }
        let h = hstack([vstack(left, spacing: 12), vstack(right, spacing: 12)], spacing: 12)
        h.alignment = .top
        h.distribution = .fillEqually
        return h
    }

    private func projectName(_ st: HubState, _ id: String?) -> String? {
        guard let id else { return nil }
        return st.project(id)?.name ?? id
    }

    /// One call, answered here: an ask, an approval or a pick in the Desk's words; a secret or a drive as the panel's card draws it.
    private func callCard(_ st: HubState, _ cp: [String: Any]) -> NSView {
        let id = cp["id"] as? String ?? ""
        let w = cp["words"] as? [String: Any] ?? [:]
        let kind = cp["kind"] as? String ?? "ask"
        let workId = cp["workId"] as? String
        let work = st.work(workId)
        let when = When.clock(cp["created_at"] as? String)
        let headQ = (w["head"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? cp["title"] as? String ?? ""
        let pname = projectName(st, cp["projectId"] as? String) ?? (cp["paneName"] as? String) ?? t("desk.noProject")
        // Asked by a session of no piece of work: a dashed "session" tag, and the session it came from.
        let fromSession: String? = work == nil ? (cp["projectId"] as? String).flatMap { pid in (cp["surfaceId"] as? String).flatMap { st.find("\(pid)/\($0)")?.session.topic } } : nil
        let tagRow: (NSView) -> NSView = { meta in hstack([DK.tag(pname), fromSession != nil ? DK.dashTag(t("desk.sessionTag")) : nil, spring(), meta], spacing: 8) }
        let meta = fixedLabel(work != nil && work!.checks.contains(where: { ($0["state"] as? String) != "proven" }) ? t("desk.blocksDoneWhen", ["time": when]) : when, Fonts.pt(12), "tx2")
        var items: [NSView?] = []
        let isBusy = busy.contains(id)
        switch kind {
        case "ask":
            items.append(tagRow(meta))
            items.append(DK.text(headQ, 14.5, "tx", .semibold))
            if let b = w["body"] as? String, !b.isEmpty { items.append(DK.text(b, 13, "tx2")) }
            let opts = cp["options"] as? [String] ?? []
            if !opts.isEmpty {
                items.append(buttonRow(opts.enumerated().map { n, o in
                    let b = DK.button(o, .normal, big: false) { [weak self] in self?.answer(id, ["choice": n], said: o) }
                    b.isEnabled = !isBusy
                    buttons["call:\(id):\(n)"] = b
                    return b
                }, spacing: 8))
            }
            if (cp["free_text"] as? Bool ?? true) || opts.isEmpty { items.append(field(id, t("desk.sayInWords")) { [weak self] s in self?.answer(id, ["text": String(s.prefix(4096))], said: s) }) }
        case "approve":
            items.append(tagRow(meta))
            items.append(DK.text(headQ, 14.5, "tx", .semibold))
            if let b = w["body"] as? String, !b.isEmpty { items.append(DK.text(b, 13, "tx2")) }
            if let c = cp["command"] as? String { items.append(boxed(label(c, Fonts.mono(12), "tx", lines: 3, select: true), fill: "input", ring: "sep", radius: 7, insets: NSEdgeInsets(top: 7, left: 10, bottom: 7, right: 10))) }
            for x in w["warnings"] as? [[String: Any]] ?? [] { items.append(DK.text("\(x["label"] as? String ?? ""): \(x["text"] as? String ?? "")", 12.5, "you")) }
            let deny = DK.button(t("desk.deny"), .normal, big: false) { [weak self] in self?.answer(id, ["decline": true], said: t("desk.deny")) }
            let ok = DK.button(t("desk.approve"), .primary, big: false) { [weak self] in self?.answer(id, ["approve": true], said: t("desk.approve")) }
            deny.isEnabled = !isBusy; ok.isEnabled = !isBusy
            buttons["call:\(id):deny"] = deny; buttons["call:\(id):approve"] = ok
            items.append(hstack([fromSession.map { DK.small(t("desk.from") + " " + $0, "tx3", 12.5) }, spring(), deny, ok], spacing: 8))
        case "pick":
            items.append(hstack([DK.tag(pname), label(headQ, Fonts.pt(14.5, .semibold)), spring(), meta], spacing: 8))
            let vs = cp["variants"] as? [[String: Any]] ?? []
            let names = w["variants"] as? [[String: Any]] ?? []
            var tiles: [NSView] = []
            for (n, v) in vs.enumerated() {
                let letter = n < names.count ? names[n]["letter"] as? String ?? "\(n + 1)" : "\(n + 1)"
                let name = v["label"] as? String ?? ""
                let img = CoverImage()
                img.radius = 8
                img.fillColor = Design.color("card2")
                img.translatesAutoresizingMaskIntoConstraints = false
                img.heightAnchor.constraint(equalTo: img.widthAnchor, multiplier: 10.0 / 16).isActive = true
                img.image = host?.hub.picture("/api/checkpoints/\(id)/variants/\(n)?as=png") { [weak img] i in img?.image = i }
                img.toolTip = t("pick.lookTip", ["name": name])
                img.onClick = { [weak self] in self?.host?.openPicker(id) }
                let pickB = DK.button(t("desk.pickIt", ["letter": letter]), .primary, big: false) { [weak self] in
                    var p: [String: Any] = ["label": name]
                    if let note = self?.drafts[id]?.trimmingCharacters(in: .whitespacesAndNewlines), !note.isEmpty { p["note"] = String(note.prefix(4000)) }
                    self?.answer(id, ["pick": p], said: "\(letter) · \(name)")
                }
                pickB.isEnabled = !isBusy
                buttons["call:\(id):pick:\(n)"] = pickB
                tiles.append(DK.card([hstack([label("\(letter) · \(name)", Fonts.pt(13, .semibold)), spring(), pickB], spacing: 6), img], spacing: 8, fill: "card", ring: "sep", radius: 12, pad: 10))
            }
            var trs: [NSView] = []
            var i = 0
            while i < tiles.count { trs.append(DK.row([tiles[i], i + 1 < tiles.count ? tiles[i + 1] : NSView()], spacing: 10)); i += 2 }
            items.append(vstack(trs, spacing: 10))
            items.append(field(id, t("desk.pickNote"), submit: nil))
            let side = RButton(t("desk.sideBySide"), .link) { [weak self] in self?.host?.openPicker(id) }
            buttons["call:\(id):side"] = side
            items.append(hstack([side, spring()], spacing: 0))
        default:
            // A secret, a drive, anything else: the panel's own card, which answers them as it does there.
            items.append(tagRow(meta))
            if let ctx = host?.cardCtx() ?? nil {
                let u = cardUI[id] ?? CardUI()
                cardUI[id] = u
                let c = CheckpointCard(cp, ui: u, ctx: ctx, key: id)
                c.fill = nil; c.ring = nil
                items.append(c)
            }
        }
        if let wk = work { items.append(hstack([fixedLabel(t("desk.forWork"), Fonts.pt(12), "tx3"), RButton(wk.title, .link) { [weak self] in self?.select(work: wk.id) }.sizedText(12), spring()], spacing: 4)) }
        else if let f = fromSession, kind != "approve" { items.append(hstack([DK.small(t("desk.from") + " " + f, "tx3", 12.5), spring()], spacing: 0)) }
        if isBusy { items.append(fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3")) }
        let c = DK.card(items + [DK.filler()], spacing: 10, fill: "sheet", ring: "you", ringWidth: 1.5, radius: 14, pad: 14)
        c.setAccessibilityElement(false)
        return pressable(c, key: "call:\(id)") { [weak self] in
            if let wk = work { self?.select(work: wk.id) } else { self?.select(call: id) }
        }
    }

    /// A piece of work at its plan's gate: its choices and its own words (POST /api/works/answer).
    private func gateCard(_ wk: HubWork) -> NSView {
        let g = wk.gate ?? [:]
        let key = "gate:\(wk.id)"
        let isBusy = busy.contains(key)
        var items: [NSView?] = [hstack([DK.tag(wk.projectName), spring(), fixedLabel(t("desk.planGate"), Fonts.pt(12), "tx2")], spacing: 8),
                                DK.text(g["question"] as? String ?? "", 14.5, "tx", .semibold)]
        if g["fileOnly"] != nil && !(g["fileOnly"] is NSNull) {
            items.append(DK.text(t("desk.gateFileOnly"), 12.5, "you"))
            let open = DK.button(t("desk.openPlan"), .normal, big: false) { [weak self] in self?.host?.openSession("plan:\(wk.project)") }
            items.append(hstack([open, spring()], spacing: 0))
        } else {
            let choices = g["choices"] as? [String] ?? []
            if !choices.isEmpty {
                items.append(buttonRow(choices.enumerated().map { n, o in
                    let b = DK.button(o, n == 0 ? .primary : .normal, big: false) { [weak self] in self?.answerGate(wk, ["choice": o], said: o) }
                    b.isEnabled = !isBusy
                    buttons["\(key):\(n)"] = b
                    return b
                }, spacing: 8))
            }
            items.append(field(key, t("desk.sayInWords")) { [weak self] s in self?.answerGate(wk, ["text": s], said: s) })
        }
        items.append(hstack([fixedLabel(t("desk.forWork"), Fonts.pt(12), "tx3"), RButton(wk.title, .link) { [weak self] in self?.select(work: wk.id) }.sizedText(12), spring()], spacing: 4))
        let c = DK.card(items + [DK.filler()], spacing: 10, fill: "sheet", ring: "you", ringWidth: 1.5, radius: 14, pad: 14)
        return pressable(c, key: key) { [weak self] in self?.select(work: wk.id) }
    }

    private func field(_ key: String, _ placeholder: String, submit: ((String) -> Void)?) -> NSView {
        let f = DeskField(placeholder, value: drafts[key] ?? "")
        f.onChange = { [weak self] s in self?.drafts[key] = s }
        f.onSubmit = submit
        fields[key] = f
        return f.boxedField()
    }

    /// A card that selects what it stands for on a press outside its buttons.
    private func pressable(_ v: NSView, key: String, _ run: @escaping () -> Void) -> NSView {
        let p = DeskPress()
        p.addSubview(v)
        v.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([v.leadingAnchor.constraint(equalTo: p.leadingAnchor), v.trailingAnchor.constraint(equalTo: p.trailingAnchor), v.topAnchor.constraint(equalTo: p.topAnchor), v.bottomAnchor.constraint(equalTo: p.bottomAnchor)])
        p.onPress = run
        p.key = key
        rows[key] = p
        return p
    }

    private func readyCard(_ w: HubWork) -> NSView {
        let accept = acceptButton(w)
        var sub: [NSView?] = [DK.tag(w.projectName), fixedLabel(w.total > 0 ? t("desk.proven", ["n": "\(w.proven)", "of": "\(w.total)"]) : t("desk.stepsDone"), Fonts.pt(12.5), "ok")]
        if let wo = w.waitsOn { sub.append(DK.waitsChip(wo.title)) }
        sub.append(spring())
        let b = boxed(hstack([DK.dot("ok"), vstack([label(w.title, Fonts.pt(14, .semibold)), hstack(sub, spacing: 8)], spacing: 6), spring(), accept], spacing: 10),
                      fill: "sheet", ring: selected == w.id ? "tx3" : "sheet-ring", radius: 14, insets: NSEdgeInsets(top: 12, left: 14, bottom: 12, right: 14))
        return pressable(b, key: "work:\(w.id)") { [weak self] in self?.select(work: w.id) }
    }

    /// A piece of work in Moving: its proof so far, its Now line, how long since it started, its model.
    private func movingLine(_ w: HubWork) -> NSView {
        var items: [NSView?] = [DK.dot(w.state == "you" ? "you" : "work"), fixedLabel(w.title, Fonts.pt(13.5, .semibold), "tx"), DK.tag(w.projectName)]
        if w.total > 0 { items.append(DK.small(t("desk.proven", ["n": "\(w.proven)", "of": "\(w.total)"]), "ok", 12.5, .medium)) }
        // One that waits on another: the chip says why it is not moving, in place of its Now line.
        if let wo = w.waitsOn { items.append(DK.waitsChip(wo.title)); items.append(spring()) } else { items.append(yields(label(w.line, Fonts.pt(13), "tx2"))) }
        if let at = w.startedAt { items.append(DK.small(When.ago(at), "tx3", 12)) }
        let m = w.raw["model"] as? [String: Any]
        items.append(fixedLabel((m?["short"] as? String) ?? w.modelShort ?? "", Fonts.pt(12, .semibold), "tx3"))
        let h = hstack(items, spacing: 10)
        let r = boxed(h, fill: selected == w.id ? "card" : nil, radius: 8, insets: NSEdgeInsets(top: 5, left: 6, bottom: 5, right: 6))
        return pressable(r, key: "work:\(w.id)") { [weak self] in self?.select(work: w.id) }
    }

    /// A live session of no piece of work, as a line (Moving, Idle): its title, project, "no done-when", what it does
    /// or last said, how long, its model.
    private func sessionLine(_ x: HubDeskSession) -> NSView {
        let busy = x.group == "moving"
        var items: [NSView?] = [DK.dot(busy ? "work" : "idle"), fixedLabel(x.title, Fonts.pt(13.5, .semibold), busy ? "tx" : "tx2"), DK.tag(x.projectName), DK.dashTag(t("desk.noDoneWhen"))]
        items.append(yields(label(x.now, Fonts.pt(13), busy ? "tx2" : "tx3")))
        if x.since != nil { items.append(DK.small(busy ? When.ago(x.since) : DK.ago(x.since), "tx3", 12)) }
        if busy { items.append(fixedLabel(x.modelShort ?? "", Fonts.pt(12, .semibold), "tx3")) }
        let h = hstack(items, spacing: 10)
        let r = boxed(h, fill: selectedSession == x.key ? "card" : nil, radius: 8, insets: NSEdgeInsets(top: 5, left: 6, bottom: 5, right: 6))
        let p = pressable(r, key: "session:\(x.key)") { [weak self] in self?.select(session: x.key) }
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel(t("desk.sessionRowA11y", ["title": x.title, "project": x.projectName, "now": x.now]))
        return p
    }

    /// A session waiting on the person in its chat, with no card: what it asked (its last message's question, else
    /// what waits: a choice open in its tab, a reply half typed), and Open its chat.
    private func chatCard(_ x: HubDeskSession) -> NSView {
        let when: String
        switch x.ask {
        case "dialog": when = t("desk.choiceInTab", ["ago": DK.ago(x.since)])
        case "draft": when = t("desk.draftInPrompt")
        default: when = t("desk.askedInChat", ["ago": DK.ago(x.since)])
        }
        let words = x.question ?? x.waitsWith ?? x.now
        let open = DK.button(t("desk.openItsChat"), .normal, big: false) { [weak self] in self?.log.append("open chat \(x.key)"); self?.host?.openSession(x.key) }
        buttons["chat:\(x.key)"] = open
        let c = DK.card([hstack([DK.tag(x.projectName), DK.dashTag(t("desk.sessionTag")), DK.small(when, "you", 12, .medium), spring()], spacing: 8),
                         hstack([yields(label(words, Fonts.pt(14.5, .semibold), "tx", lines: 3)), open], spacing: 10)],
                        spacing: 8, fill: "sheet", ring: "you", ringWidth: 1.5, radius: 14, pad: 14)
        return pressable(c, key: "chat:\(x.key)") { [weak self] in self?.select(session: x.key) }
    }

    // MARK: the detail beside the list

    private func detailView(_ st: HubState, _ calls: [[String: Any]]) -> Box? {
        let close = RButton(t("desk.closeDetail"), .icon, small: true, icon: "close") { [weak self] in self?.select(work: nil) }
        buttons["detailClose"] = close
        var items: [NSView?] = []
        if let w = st.work(selected) {
            var head: [NSView?] = [DK.tag(w.projectName), spring()]
            if let m = w.modelShort { head.append(hstack([DK.dot(w.working ? "work" : "tx3"), fixedLabel(m, Fonts.pt(12.5, .semibold), "tx2")], spacing: 6)) }
            head.append(close)
            items.append(hstack(head, spacing: 6))
            items.append(DK.text(w.title, 17, "tx", .bold))
            if let wo = w.waitsOn { items.append(hstack([DK.waitsChip(wo.title), spring()], spacing: 0)) }
            if let o = w.outcome, o != w.title { items.append(DK.text(o, 13, "tx2")) }
            items.append(DK.caps(t("desk.intentDoneWhen")))
            let checks = w.checks
            if checks.isEmpty { items.append(DK.text(t("desk.noChecks"), 12.5, "tx3")) }
            for c in checks { items.append(DK.check(c, size: 12.5)) }
            let myCalls = calls.filter { $0["workId"] as? String == w.id }
            if !myCalls.isEmpty || w.gate != nil {
                items.append(DK.caps(t(myCalls.count + (w.gate != nil ? 1 : 0) == 1 ? "desk.yourCall" : "desk.yourCallsCaps"), "you"))
                for cp in myCalls { items.append(DK.text((cp["words"] as? [String: Any])?["head"] as? String ?? cp["title"] as? String ?? "", 13.5, "tx", .semibold)) }
                if let g = w.gate { items.append(DK.text(g["question"] as? String ?? "", 13.5, "tx", .semibold)) }
            }
            let proofs = checks.flatMap { c in (c["proofs"] as? [[String: Any]] ?? []).map { $0["text"] as? String ?? "" } }
            if !proofs.isEmpty {
                items.append(DK.caps(t("desk.proofCaps")))
                for p in proofs { items.append(DK.text(p, 12, "tx2")) }
            }
            items.append(DK.text(w.line, 12.5, "tx2"))
            items.append(DK.filler())
            let open = DK.button(t("desk.openWork"), .normal, big: false) { [weak self] in self?.show(project: w.project, work: w.id) }
            buttons["openWork"] = open
            var foot: [NSView?] = [open]
            if w.state == "accepted" {
                let re = DK.button(t("desk.reopen"), .normal, big: false) { [weak self] in self?.reopen(w) }
                buttons["reopen:\(w.id)"] = re
                foot.append(re)
            } else { foot.append(acceptButton(w)) }
            foot += [spring(), fixedLabel(t(w.sessions.count == 1 ? "desk.traceOne" : "desk.traceN", ["n": "\(w.sessions.count)"]), Fonts.pt(12), "tx3")]
            items.append(hstack(foot, spacing: 8))
        } else if let x = st.deskSession(selectedSession) {
            return sessionDetail(st, x, close: close)
        } else if let id = selectedCall, let cp = calls.first(where: { $0["id"] as? String == id }) {
            items.append(hstack([DK.tag(projectName(st, cp["projectId"] as? String) ?? (cp["paneName"] as? String) ?? t("desk.noProject")), spring(), close], spacing: 6))
            items.append(DK.text((cp["words"] as? [String: Any])?["head"] as? String ?? cp["title"] as? String ?? "", 16, "tx", .bold))
            items.append(DK.text(t("desk.callNoWork"), 13, "tx2"))
            items.append(DK.filler())
            if let pid = cp["projectId"] as? String, let sf = cp["surfaceId"] as? String {
                let open = DK.button(t("desk.openSession"), .normal, big: false) { [weak self] in self?.host?.openSession("\(pid)/\(sf)") }
                buttons["openSession"] = open
                items.append(hstack([open, spring()], spacing: 0))
            }
        } else { return nil }
        let b = DK.card(items, spacing: 9, fill: "sheet", ring: "tx3", radius: 16, pad: 18)
        b.layer?.masksToBounds = false
        b.layer?.shadowColor = NSColor.black.cgColor
        b.layer?.shadowOpacity = 0.45
        b.layer?.shadowRadius = 24
        b.setAccessibilityLabel(t("desk.detailA11y"))
        return b
    }

    /// A live session of no piece of work in detail: what it is, what it does now, why it cannot be accepted,
    /// a done-when to give it (the person's checks, then Make it a piece of work), its context, Open its session.
    private func sessionDetail(_ st: HubState, _ x: HubDeskSession, close: RButton) -> Box {
        var items: [NSView?] = []
        let busy = x.group == "moving"
        var head: [NSView?] = [DK.tag(x.projectName), DK.dashTag(t("desk.sessionTag")), spring()]
        if let m = x.modelName ?? x.modelShort { head.append(hstack([DK.dot(busy ? "work" : "tx3"), DK.small(m, "tx2", 12.5, .semibold)], spacing: 6)) }
        head.append(close)
        items.append(hstack(head, spacing: 6))
        items.append(DK.text(x.title, 17, "tx", .bold))
        var what = t("desk.sessionWhat", ["project": x.projectName])
        if let o = x.origin, let topic = o.topic, !topic.isEmpty { what += " " + t("desk.sessionOrigin", ["topic": topic, "ago": o.at.map { "\(DK.longAgo($0)) ago" } ?? ""]).replacingOccurrences(of: " .", with: ".") }
        items.append(DK.text(what, 13, "tx2"))
        items.append(DK.caps(t("desk.now")))
        // Its words, as a sentence, then how long.
        func sentence(_ s: String) -> String { let v = s.trimmingCharacters(in: .whitespaces); return v.isEmpty || ".!?:".contains(v.last!) ? v : v + "." }
        var now: String
        switch x.group {
        case "moving": now = sentence(x.now) + (x.since != nil ? " " + t("desk.workingFor", ["time": DK.longAgo(x.since)]) : "")
        case "calls": now = sentence(x.question ?? x.waitsWith ?? x.now) + (x.since != nil ? " " + t("desk.askedAgo", ["ago": DK.ago(x.since)]) : "")
        default: now = sentence(x.now) + (x.since != nil ? " " + t("desk.idleForLong", ["time": DK.longAgo(x.since)]) : "")
        }
        now = now.trimmingCharacters(in: .whitespaces)
        items.append(DK.text(now, 13, "tx"))
        items.append(DK.caps(t("desk.doneWhen")))
        items.append(DK.text(t("desk.sessionNoDoneWhen"), 12.5, "tx3"))
        items.append(doneWhenBox(x))
        if let pct = x.contextPct {
            items.append(DK.caps(t("desk.contextCaps")))
            let words = x.contextLine.map { t("desk.contextLine", ["pct": "\(pct)", "line": "\($0)"]) } ?? t("desk.contextOnly", ["pct": "\(pct)"])
            items.append(hstack([DK.Meter(CGFloat(pct), "tx2", width: 140), DK.small(words, "tx2"), spring()], spacing: 8))
        }
        items.append(DK.filler())
        let open = DK.button(t("desk.openSession"), .normal, big: false) { [weak self] in self?.log.append("open session \(x.key)"); self?.host?.openSession(x.key) }
        buttons["openSession"] = open
        items.append(hstack([open, spring(), DK.small(t("desk.traceOne"), "tx3")], spacing: 8))
        let b = DK.card(items, spacing: 12, fill: "sheet", ring: "tx3", radius: 16, pad: 20)
        b.layer?.masksToBounds = false
        b.layer?.shadowColor = NSColor.black.cgColor
        b.layer?.shadowOpacity = 0.45
        b.layer?.shadowRadius = 24
        b.setAccessibilityLabel(t("desk.sessionDetailA11y"))
        return b
    }

    /// Give it a done-when: the checks as lines (Edit to change them), or as fields while written; Make it a piece of
    /// work sends them (POST /api/works/make). Pre-filled only with what the hub holds for it, else empty.
    private func doneWhenBox(_ x: HubDeskSession) -> NSView {
        let key = x.key
        let have = (checkDrafts[key] ?? x.checks).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        let editing = editingChecks.contains(key) || have.isEmpty
        var box: [NSView?] = [hstack([Icon("plus", "work", size: 13), DK.small(t("desk.giveDoneWhen"), "tx", 13, .semibold), spring(), DK.small(t("desk.oneCheckALine"), "tx3")], spacing: 7)]
        if editing {
            // Written from empty: it stays in fields until Done.
            editingChecks.insert(key)
            let lines = have + [""]
            checkDrafts[key] = lines
            for (i, l) in lines.enumerated() {
                let fk = "check:\(key):\(i)"
                let f = DeskField(t(i == 0 ? "desk.checkPlaceholder" : "desk.anotherCheck"), value: l)
                f.font = Fonts.pt(12.5)
                f.onChange = { [weak self] v in self?.setCheck(key, i, v) }
                f.onSubmit = { [weak self] v in
                    guard let self else { return }
                    self.setCheck(key, i, v)
                    self.wantFocus = "check:\(key):\(i + 1)"
                    self.signature = ""
                    self.update(self.host?.hub.state)
                }
                fields[fk] = f
                let mark = fixedLabel("○", Fonts.pt(12.5, .bold), "you")
                box.append(hstack([mark, f.boxedField()], spacing: 8))
            }
        } else {
            for l in have { box.append(DK.check(["state": "open", "text": l], size: 12.5)) }
        }
        let isMaking = making.contains(key)
        let make = DK.button(t("desk.makeWork"), .primary, big: false) { [weak self] in self?.makeWork(x) }
        make.isEnabled = !have.isEmpty && !isMaking
        make.toolTip = t("desk.makeWorkTip")
        buttons["make:\(key)"] = make
        let edit = DK.button(editing ? t("desk.doneEditing") : t("desk.edit"), .normal, big: false) { [weak self] in
            guard let self else { return }
            if editing { if !(self.checkDrafts[key] ?? []).allSatisfy({ $0.trimmingCharacters(in: .whitespaces).isEmpty }) { self.editingChecks.remove(key) } } else { self.editingChecks.insert(key); self.wantFocus = "check:\(key):\(have.count)" }
            self.signature = ""
            self.update(self.host?.hub.state)
        }
        buttons["editChecks:\(key)"] = edit
        box.append(hstack([make, edit, spring()], spacing: 8))
        if isMaking { box.append(DK.small(t("desk.making"), "tx3")) }
        return DK.card(box, spacing: 10, fill: "card", ring: "sep", radius: 12, pad: 12)
    }

    /// A check line written: kept by session, and Make it a piece of work active once one says something.
    private func setCheck(_ key: String, _ i: Int, _ v: String) {
        var l = checkDrafts[key] ?? []
        while l.count <= i { l.append("") }
        l[i] = v
        checkDrafts[key] = l
        let any = l.contains { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
        buttons["make:\(key)"]?.isEnabled = any && !making.contains(key)
    }

    /// For the self-test: check lines typed as the person would.
    func writeChecks(_ key: String, _ lines: [String]) {
        checkDrafts[key] = lines
        editingChecks.remove(key)
        signature = ""
        update(host?.hub.state)
    }

    /// Make it a piece of work: the checks written, frozen by the hub now, this session under it (person-only).
    func makeWork(_ x: HubDeskSession) {
        let checks = (checkDrafts[x.key] ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        guard let h = host, !making.contains(x.key) else { return }
        guard !checks.isEmpty else { host?.toast(t("desk.makeNeedsCheck")); return }
        making.insert(x.key)
        log.append("make \(x.key): \(checks.count) checks")
        signature = ""
        update(h.hub.state)
        h.hub.post("/api/works/make", ["projectId": x.project, "surfaceId": x.surfaceId, "checks": checks, "title": x.title]) { [weak self] code, j in
            guard let self else { return }
            self.making.remove(x.key)
            if code == 200, let id = j["workId"] as? String {
                self.log.append("made \(x.key) -> \(id)")
                self.checkDrafts[x.key] = nil
                self.editingChecks.remove(x.key)
                self.pendingWork = id
                self.host?.toast(t("desk.madeToast", ["title": j["title"] as? String ?? x.title]))
            } else {
                let e = j["error"] as? String ?? "\(code)"
                self.log.append("make \(x.key) refused \(code): \(e)")
                self.host?.toast(e)
            }
            self.signature = ""
            self.update(self.host?.hub.state)
        }
    }

    // MARK: one project

    private func navProject(_ st: HubState, _ ws: [HubWork], _ ds: [HubDeskSession]) -> [NSView] {
        func card(_ w: HubWork, _ sub: [NSView?]) -> NSView {
            let sel = w.id == selected
            let c = DK.card([label(w.title, Fonts.pt(14, .semibold)) as NSView?] + sub, spacing: 7, fill: sel ? "card" : "sheet", ring: sel ? "tx2" : "sheet-ring", ringWidth: sel ? 1.5 : 1, radius: 12, pad: 14)
            return pressable(c, key: "work:\(w.id)") { [weak self] in self?.select(work: w.id) }
        }
        func group(_ name: String, _ color: String, _ items: [NSView]) -> NSView { vstack([DK.caps(name, color) as NSView?] + items.map { $0 as NSView? }, spacing: 8) }
        var out: [NSView] = []
        let needs = ws.filter { $0.state == "you" || $0.state == "ready" }
        if !needs.isEmpty {
            out.append(group(t("desk.needsYou"), "you", needs.map { w in
                if w.state == "ready" {
                    return card(w, [hstack([fixedLabel(t("desk.readyToAccept"), Fonts.pt(12.5, .semibold), "ok"), fixedLabel("· " + t(w.total == 1 ? "desk.oneProof" : "desk.nProofs", ["n": "\(w.proven)"]), Fonts.pt(12.5), "tx2"), spring()], spacing: 4)])
                }
                let n = w.callCount
                var sub: [NSView?] = [hstack([n > 0 ? fixedLabel(t(n == 1 ? "desk.oneCall" : "desk.nCalls", ["n": "\(n)"]), Fonts.pt(12.5, .semibold), "you") : nil,
                                              w.total > 0 ? fixedLabel(t("desk.metOf", ["n": "\(w.proven)", "of": "\(w.total)"]), Fonts.pt(12.5), "tx2") : nil, spring()], spacing: 10)]
                if w.total > 0 { sub.append(DK.Meter(CGFloat(w.proven) * 100 / CGFloat(max(1, w.total)), "ok")) }
                if let wo = w.waitsOn { sub.append(hstack([DK.waitsChip(wo.title), spring()], spacing: 0)) }
                return card(w, sub)
            }))
        }
        let moving = ws.filter { $0.state == "moving" }
        if !moving.isEmpty {
            out.append(group(t("desk.moving"), "work", moving.map { w in
                var sub: [NSView?] = [label(w.line, Fonts.pt(12.5), "tx2", lines: 2)]
                if let wo = w.waitsOn { sub.append(hstack([DK.waitsChip(wo.title), spring()], spacing: 0)) }
                return card(w, sub)
            }))
        }
        let acc = ws.filter { $0.state == "accepted" }
        if !acc.isEmpty {
            out.append(group(t("desk.acceptedToday"), "ok", [vstack(acc.map { w in
                let r = DeskPress()
                let l = label("\(w.title) · \(When.clock(w.acceptedAt))", Fonts.pt(13.5), w.id == selected ? "tx" : "tx2")
                r.addSubview(l)
                l.translatesAutoresizingMaskIntoConstraints = false
                NSLayoutConstraint.activate([l.leadingAnchor.constraint(equalTo: r.leadingAnchor), l.trailingAnchor.constraint(equalTo: r.trailingAnchor), l.topAnchor.constraint(equalTo: r.topAnchor), l.bottomAnchor.constraint(equalTo: r.bottomAnchor)])
                r.onPress = { [weak self] in self?.select(work: w.id) }
                rows["work:\(w.id)"] = r
                return r
            }, spacing: 4, insets: NSEdgeInsets(top: 2, left: 14, bottom: 2, right: 14))]))
        }
        // Its live sessions of no piece of work: each opens its detail on All projects.
        let live = ds.filter { $0.group != "card" }
        if !live.isEmpty {
            out.append(group(t("desk.sessionsCaps"), "tx2", live.map { x in
                let c = DK.card([label(x.title, Fonts.pt(14, .semibold)) as NSView?, hstack([DK.dashTag(t("desk.noDoneWhen")), spring()], spacing: 0), label(x.now, Fonts.pt(12.5), "tx2", lines: 2)],
                                spacing: 7, fill: "sheet", ring: "sheet-ring", radius: 12, pad: 14)
                return pressable(c, key: "session:\(x.key)") { [weak self] in self?.select(session: x.key) }
            }))
        }
        if out.isEmpty { out.append(DK.text(t("desk.projectEmpty"), 13, "tx3")) }
        out.append(DK.card([DK.text(t("desk.projectNote"), 12.5, "tx3")], fill: nil, ring: "sep", radius: 12, pad: 14))
        return out
    }

    private func mainProject(_ st: HubState, _ ws: [HubWork], _ calls: [[String: Any]]) -> [NSView] {
        var out: [NSView] = []
        guard let w = st.work(selected) else {
            out.append(DK.card([label(t("desk.projectNoWork"), Fonts.pt(16, .semibold)), DK.text(t("desk.emptyText"), 13.5, "tx2"),
                                hstack([DK.button("+  " + t("desk.newWork"), .primary) { [weak self] in self?.host?.newWork(self?.scope) }, spring()], spacing: 0)], spacing: 10, radius: 14, pad: 18))
            let loose = calls.filter { $0["workId"] as? String == nil || $0["workId"] is NSNull }
            if !loose.isEmpty { out.append(DK.head(t("desk.otherCalls"), "you", loose.count)); out.append(callsGrid(st, loose, [])) }
            return out
        }
        // Intent: the outcome, the done-when checks (with their proof) and the limits, the Now line.
        let started = w.startedAt.map { t(w.how == "adopted" ? "desk.startedAdopted" : "desk.started", ["time": When.clock($0)]) } ?? ""
        var headItems: [NSView?] = [label(w.title, Fonts.pt(26, .bold)), fixedLabel(started, Fonts.pt(12.5), "tx2")]
        if let wo = w.waitsOn { headItems.append(DK.waitsChip(wo.title)) }
        headItems.append(spring())
        if w.state == "accepted" {
            headItems.append(fixedLabel(t("desk.acceptedAt", ["time": When.clock(w.acceptedAt)]), Fonts.pt(13, .semibold), "ok"))
            let re = DK.button(t("desk.reopen"), .normal, big: false) { [weak self] in self?.reopen(w) }
            buttons["reopen:\(w.id)"] = re
            headItems.append(re)
        } else {
            headItems.append(acceptButton(w))
        }
        let head = hstack(headItems, spacing: 12)
        head.alignment = .firstBaseline
        var doneCol: [NSView?] = [DK.caps(t("desk.doneWhen"))]
        if w.checks.isEmpty { doneCol.append(DK.text(t("desk.noChecks"), 13, "tx3")) }
        for c in w.checks { doneCol.append(DK.check(c, proofs: true)) }
        let done = vstack(doneCol, spacing: 9)
        var columns: [NSView] = [done]
        if !w.limits.isEmpty { columns.append(vstack([DK.caps(t("desk.limits")) as NSView?] + w.limits.map { DK.text($0) as NSView? } + [DK.filler()], spacing: 9)) }
        let nowLine = boxed(hstack([DK.dot(DK.colorOf(w.state), 9), fixedLabel(t("desk.now"), Fonts.pt(14, .semibold), DK.colorOf(w.state)), yields(label(w.line, Fonts.pt(14), "tx"))], spacing: 10),
                            fill: w.state == "you" ? "you-t" : w.state == "moving" ? "work-t" : "ok-t", radius: 10, insets: NSEdgeInsets(top: 12, left: 14, bottom: 12, right: 14))
        var intent: [NSView?] = [head]
        if let o = w.outcome { intent.append(DK.text(o, 16.5)) }
        intent.append(columns.count > 1 ? DK.row(columns, spacing: 20) : done)
        intent.append(nowLine)
        if let b = w.worktreeBranch { intent.append(fixedLabel(t("desk.worktree", ["branch": b]), Fonts.pt(12), "tx3")) }
        out.append(DK.card(intent, spacing: 16, radius: 16, pad: 24))
        // Its calls: its open checkpoints and its gate.
        let mine = calls.filter { $0["workId"] as? String == w.id }
        let n = mine.count + (w.gate != nil ? 1 : 0)
        if n > 0 {
            out.append(DK.head(t("desk.yourCalls"), "you", n))
            out.append(callsGrid(st, mine, w.gate != nil ? [w] : []))
        }
        let loose = calls.filter { $0["workId"] as? String == nil || $0["workId"] is NSNull }
        if !loose.isEmpty {
            out.append(DK.head(t("desk.otherCalls"), "you", loose.count))
            out.append(callsGrid(st, loose, []))
        }
        return out
    }

    // MARK: Trace, folded

    private func buildTrace(_ st: HubState, _ ws: [HubWork]) {
        traceBar.subviews.forEach { $0.removeFromSuperview() }
        let words: String
        var target: HubWork?
        if scope != nil, let w = st.work(selected) {
            target = w
            var parts = [t(w.sessions.count == 1 ? "desk.oneSession" : "desk.nSessions", ["n": "\(w.sessions.count)"])]
            if let m = w.modelShort { parts.append(m) }
            if let c = w.contextPct { parts.append(t("desk.context", ["pct": "\(c)"])) }
            if let b = w.worktreeBranch { parts.append(b) }
            words = parts.joined(separator: " · ")
        } else {
            let live = st.projects.flatMap(\.sessions).filter { $0.state != "handed" && $0.program == nil }
            let working = live.filter { $0.state == "working" }.count
            let projects = Set(st.projects.filter { p in p.sessions.contains { $0.state != "handed" } }.map(\.id)).count
            words = [t("desk.nWorking", ["n": "\(working)"]), t(live.count == 1 ? "desk.oneSession" : "desk.nSessions", ["n": "\(live.count)"]), t(projects == 1 ? "desk.oneProject" : "desk.nProjects", ["n": "\(projects)"])].joined(separator: " · ")
            target = st.work(selected)
        }
        let h = hstack([Icon("shell", "tx2", size: 17), label(t("desk.trace"), Fonts.pt(14, .semibold)), yields(label(words, Fonts.pt(13.5), "tx2")),
                        fixedLabel(t("desk.showBlackBox"), Fonts.pt(13.5), "tx2"), Icon("up", "tx2", size: 13)], spacing: 12)
        h.translatesAutoresizingMaskIntoConstraints = false
        traceBar.addSubview(h)
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: traceBar.leadingAnchor, constant: 20), h.trailingAnchor.constraint(equalTo: traceBar.trailingAnchor, constant: -20),
                                     h.centerYAnchor.constraint(equalTo: traceBar.centerYAnchor)])
        traceBar.key = "trace"
        traceBar.setAccessibilityLabel(t("desk.traceA11y", ["words": words]))
        traceBar.onPress = { [weak self] in self?.log.append("trace \(target?.id ?? "all")"); self?.host?.trace(target) }
        rows["trace"] = traceBar
    }

    // MARK: what the person did

    private func answer(_ id: String, _ reply: [String: Any], said: String) {
        guard let h = host, !busy.contains(id) else { return }
        busy.insert(id)
        log.append("answer \(id): \(said)")
        update(h.hub.state)
        h.hub.answerCheckpoint(id, reply) { [weak self] ok, error in
            guard let self else { return }
            self.busy.remove(id)
            if ok { self.drafts[id] = nil; self.log.append("answered \(id)") } else { self.log.append("answer \(id) refused: \(error ?? "")"); self.host?.toast(error ?? t("desk.notSent")) }
            self.signature = ""
            self.update(self.host?.hub.state)
        }
    }

    private func answerGate(_ w: HubWork, _ reply: [String: Any], said: String) {
        let key = "gate:\(w.id)"
        guard let h = host, !busy.contains(key) else { return }
        busy.insert(key)
        log.append("answer \(key): \(said)")
        update(h.hub.state)
        var body = reply
        body["id"] = w.id
        h.hub.post("/api/works/answer", body) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(key)
            if code == 200 { self.drafts[key] = nil; self.log.append("answered \(key)") } else { self.host?.toast(j["error"] as? String ?? "\(code)"); self.log.append("answer \(key) refused: \(code)") }
            self.signature = ""
            self.update(self.host?.hub.state)
        }
    }

    /// Accept, wherever it shows (Ready to accept, the detail, one project): blue and active once every
    /// frozen done-when check is proven and no session of it works; else dimmed, its tooltip saying what is
    /// not proven yet. The hub refuses an Accept while unproven all the same (POST /api/works/accept).
    private func acceptButton(_ w: HubWork) -> RButton {
        let ok = DeskView.canAccept(w)
        let b = DK.button(t("desk.accept"), ok ? .primary : .normal, big: false) { [weak self] in self?.accept(w) }
        b.isEnabled = ok
        b.toolTip = ok ? t("desk.acceptTip") : DeskView.notYet(w)
        b.setAccessibilityHelp(b.toolTip)
        buttons["accept:\(w.id)"] = b
        return b
    }

    static func canAccept(_ w: HubWork) -> Bool { w.state != "accepted" && w.allProven && !w.working }

    /// Why Accept is not active yet: the frozen checks not proven, else a session still working, else steps left.
    static func notYet(_ w: HubWork) -> String {
        let left = w.checks.filter { ($0["frozen"] as? Bool ?? true) && ($0["state"] as? String) != "proven" }.map { $0["text"] as? String ?? "" }
        if !left.isEmpty { return t(left.count == 1 ? "desk.notProvenOne" : "desk.notProvenN", ["n": "\(left.count)", "list": left.joined(separator: "; ")]) }
        if w.working { return t("desk.acceptWorking") }
        return t("desk.acceptStepsLeft")
    }

    /// Accept: the hub refuses it, in its words, until every frozen done-when check is proven.
    func accept(_ w: HubWork) {
        guard let h = host else { return }
        log.append("accept \(w.id)")
        h.hub.post("/api/works/accept", ["id": w.id]) { [weak self] code, j in
            guard let self else { return }
            if code == 200 { self.log.append("accepted \(w.id)"); self.host?.toast(t("desk.acceptedToast", ["title": w.title])) }
            else { let e = j["error"] as? String ?? "\(code)"; self.log.append("accept \(w.id) refused \(code): \(e)"); self.host?.toast(e) }
        }
    }

    func reopen(_ w: HubWork) {
        guard let h = host else { return }
        log.append("reopen \(w.id)")
        h.hub.post("/api/works/reopen", ["id": w.id]) { [weak self] code, j in
            if code == 200 { self?.log.append("reopened \(w.id)") } else { self?.host?.toast(j["error"] as? String ?? "\(code)") }
        }
    }
}

extension RButton {
    /// Its words at a size (a link inside a line of text).
    func sizedText(_ s: CGFloat) -> RButton { titleSize = s; return self }
}

/// "Back to the work" across the sheet under the tabs while Trace shows a piece of work's panes.
final class TraceBackBar: Box {
    static let height: CGFloat = 36
    let back: RButton
    init(title: String?, onBack: @escaping () -> Void) {
        back = RButton(title == nil ? t("desk.backToDesk") : t("desk.backToWork"), .link, run: onBack)
        super.init(fill: "work-t")
        back.titleSize = 13
        let key = KeyMap.shared.stroke("toggleDesk")?.symbols ?? ""
        let h = hstack([Icon("left", "work", size: 13), back, title.map { yields(label("· \($0)", Fonts.pt(13), "tx2")) }, spring(),
                        key.isEmpty ? nil : fixedLabel(t("desk.keyHint", ["key": key]), Fonts.pt(12), "tx3")], spacing: 6, insets: NSEdgeInsets(top: 0, left: 14, bottom: 0, right: 14))
        h.translatesAutoresizingMaskIntoConstraints = false
        addSubview(h)
        let line = Box(fill: "sep")
        line.translatesAutoresizingMaskIntoConstraints = false
        addSubview(line)
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: leadingAnchor), h.trailingAnchor.constraint(equalTo: trailingAnchor), h.centerYAnchor.constraint(equalTo: centerYAnchor),
                                     line.leadingAnchor.constraint(equalTo: leadingAnchor), line.trailingAnchor.constraint(equalTo: trailingAnchor), line.bottomAnchor.constraint(equalTo: bottomAnchor), line.heightAnchor.constraint(equalToConstant: 1)])
        setAccessibilityRole(.group)
        setAccessibilityLabel(t("desk.backToWork"))
    }
    required init?(coder: NSCoder) { fatalError() }
}
