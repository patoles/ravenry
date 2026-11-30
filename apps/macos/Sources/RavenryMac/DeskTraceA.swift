// Trace for a worker on cards (docs/WORKERS.md section 6, the trace picture A, the Mac's half): the Desk's folded
// Trace bar opens in place, at the foot of the main column, as a dark panel: its head (Trace, the pieces of work
// running as tabs, the cards chip "cards drive", Open in terminal, Hide), what it did this turn on the left (its
// calls, with your answers among them: "Asked: ... you allowed", "You steered: ..."), and its live log on the right
// (one line each: the time, You, Run, Read, Said, Asks, a run's output under it, the call running now lit with its
// seconds). Both come from the runner's trace.jsonl (GET /api/desk/trace: `turn`, `turnCalls`, `log`), read again
// every 1.5 s while it shows. A terminal session keeps today's Trace (its panes, the board as it is).

import AppKit

/// One tab of the head: a piece of work running, by its project's name.
struct TraceTab { let id: String; let name: String; let on: Bool }

final class DeskTraceA: Box {
    /// Pressed: a tab (its work id), Open in terminal, Hide.
    var onTab: ((String) -> Void)?
    var onTerminal: (() -> Void)?
    var onHide: (() -> Void)?
    /// For the self-test: what it drew last.
    private(set) var leftRows: [String] = []
    private(set) var logLines: [String] = []
    private(set) var turnWords = ""
    /// Open in terminal (its words) and Hide, pressable (the self-test presses them).
    private(set) var terminalTitle: String?
    private(set) var terminalPress: DeskPress?
    private(set) var hidePress: DeskPress?
    /// Its plan's window in the head ("2% of its 30-day limit"), for the self-test.
    private(set) var usageLabel: NSTextField?
    private let leftScroll = StackScroll(spacing: 0, insets: NSEdgeInsetsZero)
    private let logScroll = StackScroll(spacing: 3, insets: NSEdgeInsets(top: 16, left: 0, bottom: 16, right: 0))
    private let head = NSStackView()
    private let leftHead = NSStackView()
    private let leftPane = Box(fill: "card")
    private let sep = Box(fill: "sep")
    private var lastLog = ""

    init() {
        super.init(fill: "term-bg")
        ring = "sheet-ring"
        radius = 16
        appearance = NSAppearance(named: .darkAqua)
        for v in [head, leftPane, logScroll, sep] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = true; addSubview(v) }
        leftPane.addSubview(leftHead)
        leftPane.addSubview(leftScroll)
        leftHead.translatesAutoresizingMaskIntoConstraints = true
        leftScroll.translatesAutoresizingMaskIntoConstraints = true
        setAccessibilityRole(.group)
    }
    required init?(coder: NSCoder) { fatalError() }

    override func layout() {
        super.layout()
        let W = bounds.width, H = bounds.height, hh: CGFloat = 64
        head.frame = NSRect(x: 18, y: 0, width: W - 36, height: hh)
        sep.frame = NSRect(x: 0, y: hh, width: W, height: 1)
        // What it did, about 44% of the width (the picture's left half), its live log beside it.
        let lw = max(280, min(W * 0.42, W - 420))
        leftPane.frame = NSRect(x: 1, y: hh + 1, width: lw, height: max(10, H - hh - 2))
        leftHead.frame = NSRect(x: 22, y: 14, width: lw - 44, height: 24)
        leftScroll.frame = NSRect(x: 22, y: 46, width: lw - 44, height: max(10, leftPane.frame.height - 58))
        logScroll.frame = NSRect(x: lw + 20, y: hh + 1, width: max(10, W - lw - 21), height: max(10, H - hh - 2))
    }

    /// Draws it from the hub's answer (GET /api/desk/trace) and the tabs; `working`: a turn moves (asks before Open in terminal).
    func show(_ j: [String: Any], tabs: [TraceTab], cards: Bool) {
        // Its plan's window, from its stream (Claude Code's rate limit, Codex's): "2% of its 30-day limit".
        let usage = ((j["stream"] as? [String: Any])?["usage"] as? [String: Any])?["words"] as? String
        drawHead(tabs, cards: cards, usage: usage)
        drawLeft(j)
        drawLog(j)
        needsLayout = true
    }

    // MARK: the head

    private func drawHead(_ tabs: [TraceTab], cards: Bool, usage: String? = nil) {
        head.arrangedSubviews.forEach { head.removeArrangedSubview($0); $0.removeFromSuperview() }
        head.orientation = .horizontal
        head.alignment = .centerY
        head.spacing = 10
        head.addArrangedSubview(Icon("shell", "tx2", size: 17))
        head.addArrangedSubview(fixedLabel(t("desk.trace"), Fonts.pt(15, .semibold), "tx"))
        for tb in tabs {
            let l = fixedLabel(tb.name, Fonts.pt(14.5), tb.on ? "tx" : "tx2")
            let b = DeskPress(fill: tb.on ? "card2" : nil, ring: nil, radius: 8)
            let row = hstack([l], spacing: 0, insets: NSEdgeInsets(top: 5, left: 12, bottom: 5, right: 12))
            row.translatesAutoresizingMaskIntoConstraints = false
            b.addSubview(row)
            NSLayoutConstraint.activate([row.leadingAnchor.constraint(equalTo: b.leadingAnchor), row.trailingAnchor.constraint(equalTo: b.trailingAnchor), row.topAnchor.constraint(equalTo: b.topAnchor), row.bottomAnchor.constraint(equalTo: b.bottomAnchor)])
            b.translatesAutoresizingMaskIntoConstraints = false
            b.key = "traceTab:\(tb.id)"
            b.onPress = { [weak self] in self?.onTab?(tb.id) }
            b.setAccessibilityRole(.radioButton)
            b.setAccessibilityLabel(tb.name)
            b.setAccessibilityValue(tb.on)
            head.addArrangedSubview(b)
        }
        head.addArrangedSubview(spring())
        if let usage, !usage.isEmpty {
            let u = fixedLabel(usage, Fonts.pt(13).withTabularDigits, "tx3")
            u.setAccessibilityLabel(usage)
            usageLabel = u
            head.addArrangedSubview(u)
        } else { usageLabel = nil }
        if cards {
            let words = fixedLabel(t("desk.traceCardsDrive"), Fonts.pt(13, .bold), "work")
            let chip = boxed(hstack([DeskMark("cards", "work", size: 13), words], spacing: 5), fill: "work-t", radius: 6, insets: NSEdgeInsets(top: 4, left: 8, bottom: 4, right: 9))
            chip.setContentHuggingPriority(.required, for: .horizontal)
            chip.setAccessibilityElement(true)
            chip.setAccessibilityLabel(words.stringValue)
            head.addArrangedSubview(chip)
            // Open in terminal: its mark inside the button, as the picture has it.
            let openWords = t("desk.openInTerminal")
            let open = pressBox([DeskMark("term", "tx", size: 14), fixedLabel(openWords, Fonts.pt(14.5, .medium), "tx")], fill: "card2", insets: NSEdgeInsets(top: 9, left: 12, bottom: 9, right: 14)) { [weak self] in self?.onTerminal?() }
            open.setAccessibilityRole(.button)
            open.setAccessibilityLabel(openWords)
            terminalTitle = openWords
            terminalPress = open
            head.addArrangedSubview(open)
        } else { terminalTitle = nil; terminalPress = nil }
        let hide = pressBox([fixedLabel(t("desk.traceHide"), Fonts.pt(14), "tx2"), fixedLabel("⌄", Fonts.pt(13), "tx2")], fill: nil, insets: NSEdgeInsets(top: 6, left: 6, bottom: 6, right: 4)) { [weak self] in self?.onHide?() }
        hide.setAccessibilityRole(.button)
        hide.setAccessibilityLabel(t("desk.traceHide"))
        hidePress = hide
        head.addArrangedSubview(hide)
    }

    /// A pressable box around its words (a button of the head).
    private func pressBox(_ items: [NSView], fill: String?, insets: NSEdgeInsets, run: @escaping () -> Void) -> DeskPress {
        let b = DeskPress(fill: fill, ring: nil, radius: 9)
        let row = hstack(items, spacing: 7, insets: insets)
        row.translatesAutoresizingMaskIntoConstraints = false
        b.addSubview(row)
        NSLayoutConstraint.activate([row.leadingAnchor.constraint(equalTo: b.leadingAnchor), row.trailingAnchor.constraint(equalTo: b.trailingAnchor), row.topAnchor.constraint(equalTo: b.topAnchor), row.bottomAnchor.constraint(equalTo: b.bottomAnchor)])
        b.translatesAutoresizingMaskIntoConstraints = false
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.onPress = run
        return b
    }

    // MARK: what it did this turn

    private func drawLeft(_ j: [String: Any]) {
        leftHead.arrangedSubviews.forEach { leftHead.removeArrangedSubview($0); $0.removeFromSuperview() }
        leftHead.orientation = .horizontal
        leftHead.alignment = .centerY
        let cap = fixedLabel(t("desk.traceWhatItDid").uppercased(), Fonts.pt(12, .bold), "tx3")
        cap.attributedStringValue = NSAttributedString(string: cap.stringValue, attributes: [.font: Fonts.pt(12, .bold), .foregroundColor: Design.color("tx3"), .kern: 1.2])
        let n = (j["turnCalls"] as? NSNumber)?.intValue ?? 0
        turnWords = t(n == 1 ? "desk.traceThisTurnOne" : "desk.traceThisTurn", ["n": "\(n)"])
        leftHead.addArrangedSubview(cap)
        leftHead.addArrangedSubview(spring())
        leftHead.addArrangedSubview(fixedLabel(turnWords, Fonts.pt(12.5), "tx3"))
        let calls = (j["turn"] as? [[String: Any]] ?? []).filter { ($0["kind"] as? String) != nil }
        var rows: [NSView] = []
        leftRows = []
        for (i, c) in calls.enumerated() {
            let (mark, tint, words, res, resColor, mono) = DeskTraceA.callWords(c)
            leftRows.append([words, res].filter { !$0.isEmpty }.joined(separator: "  "))
            // In the picture's words: plain type, the command as written.
            _ = mono
            let text = NSMutableAttributedString(string: words, attributes: [.font: Fonts.pt(14), .foregroundColor: Design.color("tx")])
            if !res.isEmpty { text.append(NSAttributedString(string: "  \(res)", attributes: [.font: Fonts.pt(14), .foregroundColor: Design.color(resColor)])) }
            let l = label(text.string, Fonts.pt(14), "tx", lines: 2)
            l.attributedStringValue = text
            l.lineBreakMode = .byTruncatingTail
            let icon: NSView = tint == "you"
                ? boxed(DeskMark(mark, "you", size: 13), fill: "you-t", radius: 5, insets: NSEdgeInsets(top: 3, left: 3, bottom: 3, right: 3))
                : tint == "wait" ? boxed(DeskMark(mark, "wait", size: 13), fill: "wait-t", radius: 5, insets: NSEdgeInsets(top: 3, left: 3, bottom: 3, right: 3)) : DeskMark(mark, tint, size: 15)
            let r = hstack([icon, yields(l), spring()], spacing: 12, insets: NSEdgeInsets(top: 13, left: 16, bottom: 13, right: 14))
            r.setAccessibilityElement(true)
            r.setAccessibilityLabel(text.string)
            rows.append(r)
            if i < calls.count - 1 { let s = Box(fill: "sep"); s.heightAnchor.constraint(equalToConstant: 1).isActive = true; rows.append(s) }
        }
        if rows.isEmpty { rows = [hstack([label(t("desk.traceNothing"), Fonts.pt(13.5), "tx3")], spacing: 0, insets: NSEdgeInsets(top: 14, left: 16, bottom: 14, right: 14))] }
        let box = boxed(vstack(rows, spacing: 0), fill: "term-bg", ring: "sheet-ring", radius: 12, insets: NSEdgeInsetsZero)
        leftScroll.set([box])
    }

    /// One call as the left column says it: its mark, the mark's tint, its words, its result and the result's colour.
    static func callWords(_ c: [String: Any]) -> (String, String, String, String, String, Bool) {
        let kind = c["kind"] as? String ?? ""
        let arg = c["arg"] as? String ?? ""
        let res = c["res"] as? [String: Any] ?? [:]
        let mono = c["mono"] as? Bool ?? false
        switch kind {
        case "steer": return ("steer", "you", t("ptrace.steered", ["words": arg]), "", "tx", false)
        case "asked":
            let q = c["question"] as? Bool == true
            var r = "", col = "you"
            if let a = res["allowed"] as? String { r = t(a == "session" ? "ptrace.youAllowedSession" : a == "edited" ? "ptrace.youAllowedEdited" : "ptrace.youAllowed") }
            else if res["refused"] != nil { r = t("ptrace.youRefused") }
            else if let a = res["answered"] as? String { r = t("ptrace.youAnswered", ["answer": a]) }
            else if res["answered"] != nil { r = t("ptrace.youAnsweredPlain") }
            else if res["secret"] != nil { r = t("ptrace.youSentSecret") }
            else if res["withdrawn"] != nil { r = t("ptrace.withdrawn"); col = "tx3" }
            else { r = t("ptrace.waitsForYou") }
            return (q ? "ask" : "shield", "wait", t("ptrace.asked", ["what": arg]), r, col, false)
        default:
            let mark = kind == "read" ? "doc" : kind == "edit" ? "pencil" : kind == "commit" ? "check" : kind == "search" ? "doc" : "term"
            var r = "", col = "tx3"
            if let n = (res["failed"] as? NSNumber)?.intValue { r = t("desk.traceFailed", ["n": "\(n)"]); col = "bad" }
            else if res["failed"] as? Bool == true { r = t("desk.traceFailed", ["n": "1"]).replacingOccurrences(of: "1 ", with: ""); col = "bad" }
            else if let n = (res["passed"] as? NSNumber)?.intValue { r = t("desk.tracePassed", ["n": "\(n)"]); col = "ok" }
            else if res["running"] as? Bool == true { r = DeskTraceA.ago(c["at"] as? String); col = "work" }
            else if res["stopped"] != nil { r = t("ptrace.stopped") }
            else if let s = res["text"] as? String, kind == "run" { r = s; col = "ok" }
            return (mark, "tx2", arg, r, col, mono || kind == "run")
        }
    }

    /// "18 s", "2 min": how long a call has run.
    static func ago(_ at: String?) -> String {
        guard let at, let d = When.date(at) else { return "" }
        let s = max(0, Int(When.now().timeIntervalSince(d)))
        return s < 60 ? "\(s) s" : "\(s / 60) min"
    }

    // MARK: its live log

    private func drawLog(_ j: [String: Any]) {
        let lines = Array((j["log"] as? [[String: Any]] ?? []).suffix(160))
        let sig = (try? JSONSerialization.data(withJSONObject: lines, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? ""
        let running = lines.contains { $0["running"] as? Bool == true }
        // The same lines: only the running call's seconds move.
        if sig == lastLog && !running { return }
        let atEnd = logScroll.contentView.bounds.maxY >= (logScroll.documentView?.frame.height ?? 0) - 24
        lastLog = sig
        let f = DateFormatter(); f.dateFormat = "HH:mm:ss"
        let mono = NSFont.monospacedSystemFont(ofSize: 13.5, weight: .regular)
        let monoB = NSFont.monospacedSystemFont(ofSize: 13.5, weight: .bold)
        var views: [NSView] = []
        logLines = []
        for l in lines {
            let kind = l["kind"] as? String ?? ""
            let cls = l["cls"] as? String ?? ""
            let at = (l["at"] as? String).flatMap { When.date($0) }.map { f.string(from: $0) } ?? ""
            // The call running now, lit with its seconds, wherever it is (words steered in come after it).
            let live = l["running"] as? Bool == true
            let tint = DeskTraceA.logTint(kind: kind, cls: cls)
            let m = NSMutableAttributedString()
            m.append(NSAttributedString(string: kind, attributes: [.font: monoB, .foregroundColor: Design.color(tint)]))
            var text = l["text"] as? String ?? ""
            if let by = l["by"] as? String, kind == "Sent" { text = "(\(t("desk.traceSent", ["who": by]))) \(text)" }
            let textColor = kind.isEmpty ? (cls == "bad" ? "bad" : cls == "ok" ? "ok" : "tx2") : "tx"
            let body = NSMutableAttributedString(string: text, attributes: [.font: mono, .foregroundColor: Design.color(textColor)])
            if live { body.append(NSAttributedString(string: "  " + t("desk.traceRunning", ["time": DeskTraceA.ago(l["at"] as? String)]), attributes: [.font: mono, .foregroundColor: Design.color("work")])) }
            let time = fixedLabel(at, mono, "tx3")
            let k = fixedLabel(kind, monoB, tint)
            k.attributedStringValue = m
            k.widthAnchor.constraint(equalToConstant: 64).isActive = true
            let b = label(body.string, mono, "tx", lines: 6)
            b.attributedStringValue = body
            let row = hstack([time, k, yields(b)], spacing: 14, insets: NSEdgeInsets(top: 2, left: 20, bottom: 2, right: 20))
            row.alignment = .top
            logLines.append([at, kind, body.string].filter { !$0.isEmpty }.joined(separator: " "))
            views.append(live ? boxed(row, fill: "work-t", radius: 0, insets: NSEdgeInsets(top: 3, left: 0, bottom: 3, right: 0)) : row)
        }
        logScroll.set(views)
        // Kept at its newest line while it was there (a person scrolled up reads on undisturbed).
        if atEnd || lines.count <= 2 {
            logScroll.layoutSubtreeIfNeeded()
            let h = logScroll.documentView?.frame.height ?? 0
            logScroll.contentView.scroll(to: NSPoint(x: 0, y: max(0, h - logScroll.contentView.bounds.height)))
            logScroll.reflectScrolledClipView(logScroll.contentView)
        }
    }

    /// The colour of a log line's kind: You orange, Run blue, Said purple, Asks orange, the rest white.
    static func logTint(kind: String, cls: String) -> String {
        switch kind {
        case "You", "Sent", "Asks": return "you"
        case "Run": return "work"
        case "Said": return "wait"
        case "Stop": return "tx3"
        default: return "tx"
        }
    }
}
