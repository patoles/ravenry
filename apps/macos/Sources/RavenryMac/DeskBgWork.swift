// A session waiting on the agents or commands it started in the background (hub/server/nowline.mjs bgOf; the Desk
// row's `nowBg`, the chat's live item's `bg`, the project page's `bg`). Its Now line said only "Waiting for 5
// background agents to finish" (2026-12-01: "this bring no useful info"); now it says what they do and how far along:
// "5 agents working: Fix image paste on the Mac, Build notifications A, +3", or "3 of 5 agents done · ...", its
// words cut by whole names to the room it has (BgFitLabel). Pressed (or its chevron), the list opens in place under
// it, never a pop-up: each one's words, running for N min, done N min ago, stopped; a done one opens its result in
// the chat (the session's reply after it reported).

import AppKit

/// A session's background work as the hub says it.
struct BgWork {
    struct Item { let id: String; let what: String; let state: String; let at: String?; let endAt: String?; let resultAt: String?; var lastAt: String? = nil }
    /// The line's opening ("2 of 5 agents done · "), then the names of the ones at work, the newest first.
    let head: String
    /// The same where room is short ("2 of 5 done · ").
    let short: String
    let names: [String]
    let items: [Item]
    let total: Int
    let done: Int

    init?(_ raw: Any?) {
        guard let r = raw as? [String: Any], let head = r["head"] as? String, let names = r["names"] as? [String], !names.isEmpty else { return nil }
        self.head = head
        short = r["short"] as? String ?? head
        self.names = names
        items = (r["items"] as? [[String: Any]] ?? []).compactMap { x in
            guard let what = x["what"] as? String, let st = x["state"] as? String else { return nil }
            return Item(id: x["id"] as? String ?? what, what: what, state: st, at: x["at"] as? String, endAt: x["endAt"] as? String, resultAt: x["resultAt"] as? String, lastAt: x["lastAt"] as? String)
        }
        total = (r["total"] as? NSNumber)?.intValue ?? items.count
        done = (r["done"] as? NSNumber)?.intValue ?? 0
    }

    /// The line with the first `k` names, "+N" for the rest; `short`: with the short head.
    func line(_ k: Int, short s: Bool = false) -> String {
        let n = names.count, k = max(1, min(k, n))
        return (s ? short : head) + names.prefix(k).joined(separator: ", ") + (k < n ? ", +\(n - k)" : "")
    }
    /// What the line may say, the most first: every name with its head, fewer, then the short head's.
    var tries: [String] {
        let ks = Array(stride(from: names.count, through: 1, by: -1))
        return ks.map { line($0) } + (short == head ? [] : ks.map { line($0, short: true) })
    }
}

extension HubDeskSession {
    /// The background work it waits on (Moving only).
    var nowBg: BgWork? { BgWork(raw["nowBg"]) }
}

/// The line's words cut by whole names to its width: its head, as many names as fit, then "+N"; one name at the least
/// (cut short by its ellipsis), never only the count. As wide as its whole words want, the first to give up room.
final class BgFitLabel: NSTextField {
    let bg: BgWork
    private var fittedFor: CGFloat = -1

    init(_ bg: BgWork, font: NSFont, color: String) {
        self.bg = bg
        super.init(frame: .zero)
        isEditable = false; isSelectable = false; isBordered = false; isBezeled = false; drawsBackground = false
        self.font = font
        textColor = Design.color(color)
        maximumNumberOfLines = 1
        lineBreakMode = .byTruncatingTail
        cell?.truncatesLastVisibleLine = true
        cell?.usesSingleLineMode = true
        stringValue = bg.line(bg.names.count)
        toolTip = stringValue
        translatesAutoresizingMaskIntoConstraints = false
        setContentCompressionResistancePriority(.init(200), for: .horizontal)
        setContentHuggingPriority(.init(2), for: .horizontal)
        setContentHuggingPriority(.defaultHigh, for: .vertical)
        heightAnchor.constraint(greaterThanOrEqualToConstant: ceil(font.pointSize * 1.4)).isActive = true
    }
    required init?(coder: NSCoder) { fatalError() }

    private func width(_ s: String) -> CGFloat { ceil((s as NSString).size(withAttributes: [.font: font ?? Fonts.pt(13)]).width) + 5 }
    /// Its whole words' width, whatever it shows now: the line never shrinks itself by its own cut.
    override var intrinsicContentSize: NSSize { NSSize(width: width(bg.line(bg.names.count)), height: super.intrinsicContentSize.height) }
    override func setFrameSize(_ s: NSSize) { super.setFrameSize(s); refit() }

    /// The words that fit its width now.
    func refit() {
        let w = bounds.width
        guard w > 0, w != fittedFor else { return }
        fittedFor = w
        let tries = bg.tries
        let pick = tries.first { width($0) <= w } ?? tries.last ?? bg.line(1)
        if stringValue != pick { stringValue = pick }
    }
}

enum BgWorkView {
    /// The lines whose list is open, by the session's key ("pid/sf").
    static var open = Set<String>()

    /// The line with its chevron, pressable on its own (inside a row that opens something else): it opens or closes
    /// the list. `onToggle` draws the place again.
    static func line(_ bg: BgWork, key: String, size: CGFloat = 13, weight: NSFont.Weight = .medium, color: String = "tx", onToggle: @escaping () -> Void) -> DeskPress {
        let on = open.contains(key)
        let words = BgFitLabel(bg, font: Fonts.pt(size, weight), color: color)
        let chev = Icon(on ? "up" : "down", "work", size: max(9, size - 3))
        let h = hstack([words, chev], spacing: 5)
        h.alignment = .centerY
        let p = DeskPress()
        p.addSubview(h)
        h.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: p.leadingAnchor), h.trailingAnchor.constraint(equalTo: p.trailingAnchor),
                                     h.topAnchor.constraint(equalTo: p.topAnchor), h.bottomAnchor.constraint(equalTo: p.bottomAnchor)])
        p.setContentCompressionResistancePriority(.init(200), for: .horizontal)
        p.setContentHuggingPriority(.init(2), for: .horizontal)
        p.key = "bg:\(key)"
        p.onPress = {
            if open.contains(key) { open.remove(key) } else { open.insert(key) }
            onToggle()
        }
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel(words.stringValue)
        p.setAccessibilityHelp(t(on ? "desk.bgHideA11y" : "desk.bgShowA11y"))
        p.toolTip = t(on ? "desk.bgHideA11y" : "desk.bgShowA11y")
        return p
    }

    /// How one is doing, in words: "running for 12 min", "done 3 min ago", "stopped".
    static func status(_ x: BgWork.Item) -> String {
        let fresh = { (iso: String?) -> Bool in (When.date(iso).map { When.now().timeIntervalSince($0) < 60 }) ?? false }
        switch x.state {
        case "running": return fresh(x.at) ? t("desk.bgRunningNow") : t("desk.bgRunning", ["time": DK.longAgo(x.at)])
        case "waiting": return t("desk.bgWaiting", ["time": DK.longAgo(x.at)])
        case "done": return fresh(x.endAt) ? t("desk.bgDoneNow") : t("desk.bgDone", ["time": DK.longAgo(x.endAt)])
        case "stopped": return t("desk.bgStopped")
        case "failed": return t("desk.bgFailed")
        // At work with no sign for an hour, its end never heard (hub/server/nowline.mjs QUIET_MS).
        case "quiet": return t("desk.bgQuiet", ["time": DK.longAgo(x.lastAt)])
        default: return ""
        }
    }

    /// The list under the line: the newest first, each one's words wrapping, how it is doing at the right; a done one
    /// pressable, its result in the chat (`onResult`). `rows`: each pressable row by "bgResult:<key>:<id>".
    static func list(_ bg: BgWork, key: String, rows: inout [String: DeskPress], onResult: @escaping (BgWork.Item) -> Void) -> NSView {
        var lines: [NSView?] = []
        for x in bg.items {
            let dotColor = x.state == "done" ? "ok" : x.state == "failed" ? "bad" : x.state == "stopped" || x.state == "quiet" ? "tx3" : "work"
            let dot = DK.dot(dotColor, 7)
            let what = wrap(x.what, Fonts.pt(12.5), x.state == "stopped" || x.state == "failed" || x.state == "quiet" ? "tx2" : "tx")
            what.setContentCompressionResistancePriority(.init(200), for: .horizontal)
            var right: [NSView?] = [DK.small(status(x), x.state == "running" || x.state == "waiting" ? "work" : "tx2", 12)]
            if x.state == "done" { right.append(DK.small(t("desk.bgResult"), "work", 12, .semibold)) }
            let r = hstack([dot, what, spring(), hstack(right, spacing: 8)], spacing: 8)
            r.alignment = .centerY
            dot.setContentHuggingPriority(.required, for: .horizontal)
            if x.state == "done" {
                let p = DeskPress(radius: 6)
                p.addSubview(r)
                r.translatesAutoresizingMaskIntoConstraints = false
                NSLayoutConstraint.activate([r.leadingAnchor.constraint(equalTo: p.leadingAnchor, constant: 2), r.trailingAnchor.constraint(equalTo: p.trailingAnchor, constant: -2),
                                             r.topAnchor.constraint(equalTo: p.topAnchor, constant: 3), r.bottomAnchor.constraint(equalTo: p.bottomAnchor, constant: -3)])
                p.key = "bgResult:\(key):\(x.id)"
                p.onPress = { onResult(x) }
                p.setAccessibilityRole(.button)
                p.setAccessibilityLabel(t("desk.bgResultA11y", ["what": x.what]))
                rows[p.key] = p
                lines.append(p)
            } else {
                r.setAccessibilityElement(true)
                r.setAccessibilityLabel("\(x.what), \(status(x))")
                lines.append(vstack([r], insets: NSEdgeInsets(top: 3, left: 2, bottom: 3, right: 2)))
            }
        }
        let sep = Box(fill: "sep")
        sep.translatesAutoresizingMaskIntoConstraints = false
        sep.heightAnchor.constraint(equalToConstant: 1).isActive = true
        let v = vstack([sep] + lines, spacing: 1, insets: NSEdgeInsets(top: 2, left: 0, bottom: 2, right: 0))
        v.alignment = .leading
        for l in v.arrangedSubviews { l.widthAnchor.constraint(equalTo: v.widthAnchor).isActive = true }
        v.setAccessibilityElement(true)
        v.setAccessibilityRole(.list)
        v.setAccessibilityLabel(bg.line(bg.names.count))
        return v
    }
}

extension DeskView {
    /// A working session's line when it waits on its background work: pressed, its list opens in place.
    func bgLine(_ bg: BgWork, _ x: HubDeskSession, size: CGFloat = 13, weight: NSFont.Weight = .medium, place: String = "") -> NSView {
        let p = BgWorkView.line(bg, key: place + x.key, size: size, weight: weight) { [weak self] in
            guard let self else { return }
            self.log.append("bg \(BgWorkView.open.contains(place + x.key) ? "open" : "close") \(place + x.key)")
            self.signature = ""
            self.update(self.current)
        }
        rows[p.key] = p
        return p
    }

    /// Its list, when its line is open: a done one opens its chat at the reply written once it reported.
    func bgList(_ x: HubDeskSession, place: String = "") -> NSView? {
        guard let bg = x.nowBg, BgWorkView.open.contains(place + x.key) else { return nil }
        var got: [String: DeskPress] = [:]
        let v = BgWorkView.list(bg, key: place + x.key, rows: &got) { [weak self] item in
            self?.log.append("bg result \(x.key) \(item.id)")
            self?.openChat(x.key, after: item.resultAt ?? item.endAt)
        }
        for (k, p) in got { rows[k] = p }
        return v
    }

    /// Open its chat at the first reply written after `after` (an agent's result), else at its foot.
    func openChat(_ key: String, after: String?) {
        openChat(key)
        if let a = after { chat?.showAfter(a) }
    }
}

extension DeskView {
    /// The project page's line for a session waiting on its background work (a piece of work's card, a Sessions row).
    func ppBgLine(_ bg: BgWork, key: String, color: String = "work") -> NSView {
        let p = BgWorkView.line(bg, key: key, size: 13, weight: .medium, color: color) { [weak self] in
            guard let self else { return }
            self.log.append("bg \(BgWorkView.open.contains(key) ? "open" : "close") \(key)")
            self.signature = ""
            self.update(self.current)
        }
        rows[p.key] = p
        return p
    }

    /// Its list on the project page, when open: a done one opens the session's chat at its result.
    func ppBgList(_ bg: BgWork, key: String, session: String) -> NSView? {
        guard BgWorkView.open.contains(key) else { return nil }
        var got: [String: DeskPress] = [:]
        let v = BgWorkView.list(bg, key: key, rows: &got) { [weak self] item in
            self?.log.append("bg result \(session) \(item.id)")
            self?.openChat(session, after: item.resultAt ?? item.endAt)
        }
        for (k, p) in got { rows[k] = p }
        return v
    }
}
