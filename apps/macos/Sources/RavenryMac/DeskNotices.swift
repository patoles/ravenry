// The Desk's notices (docs/NOTIFICATIONS.md, the notifications picture A):
// a call answered becomes its answered line at the top of Your calls (with
// Undo for the decision an agent saved from it, the green edge draining);
// an action that failed is a red band on its card, row or box with Try
// again; a box says Sent under it; "Updates · N" at the Desk's head opens
// the day's Activity in the Desk's place (the picture C's timeline).

import AppKit

extension DeskView {
    // MARK: saying

    /// Mine: said by the board (the button pressed says its word; Activity keeps the line); `flash`: the box or row that
    /// says `word` under it for a moment ("Sent").
    func said(_ text: String, flash key: String? = nil, word: String? = nil) {
        host?.toast(text)
        if let k = key { Notices.shared.flash(k, word ?? Board.shortWord(text)) }
    }

    /// An action on one of the Desk's elements failed: its band on that element (by its key: "call:<id>", "work:<id>",
    /// a box's key), its head in red, Try again when the same action can run again, Open it when there is somewhere to
    /// look. It stays until Try again works or the element goes.
    func failed(_ key: String, _ text: String, head: String = "", retry: (() -> Void)? = nil, open: (() -> Void)? = nil) {
        log.append("failed \(key): \(text)")
        Board.lastFront?.log.append("notice \([head, text].filter { !$0.isEmpty }.joined(separator: " "))")
        Notices.shared.fail(key, head: head, text: text, retry: retry.map { r in { Notices.shared.clearFailure(key); r() } }, open: open)
    }

    /// A nudge under its box ("Type something first"), until something is typed in it.
    func nudge(_ key: String, _ text: String) {
        log.append("nudge \(key): \(text)")
        Board.lastFront?.log.append("notice \(text)")
        Notices.shared.nudge(key, text)
        if let f = fields[key] { window?.makeFirstResponder(f) }
    }

    /// What the notices change on the Desk (its signature reads it): the bands, nudges and flashes on its elements, the
    /// answered lines, Updates' count, Activity when it is shown.
    var noticeSig: String {
        let n = Notices.shared
        var parts: [String] = []
        parts += n.failures.keys.sorted().map { "f\($0)" }
        parts += n.nudges.keys.sorted().map { "n\($0)" }
        parts += n.flashes.keys.sorted().map { "s\($0)" }
        parts += n.answered.values.sorted { $0.at < $1.at }.map { "a\($0.id)|\($0.decision?.ids.count ?? -1)|\($0.decision?.undoneAt != nil)|\(($0.decision?.until ?? .distantPast) > When.now())" }
        parts += n.bands.keys.sorted().map { "b\($0)" }
        parts.append("u\(n.newCount)|\(n.waitingCount)")
        parts += n.readySince.keys.sorted().map { "r\($0)|\(n.finishedWords($0) != nil)" }
        if page == "activity" { parts.append("l\(n.lines.count)|\(n.lines.filter { $0.undoneAt != nil || $0.resolved }.count)|\(n.filter)|\(n.rev)") }
        return parts.joined(separator: ",")
    }

    // MARK: on the Desk's elements

    /// The band of a failure on `key` (a call's card draws it at its foot, inside its ring).
    func failureBand(_ key: String) -> NSView? {
        guard let f = Notices.shared.failures[key] else { return nil }
        var acts: [Notices.Act] = []
        if let r = f.retry { acts.append(.init(title: t("notice.tryAgain"), run: r)) }
        if let o = f.open { acts.append(.init(title: t("notice.openIt"), run: o)) }
        let b = NoticeBand(kind: .failed, head: f.head, text: f.text, acts: acts, dismiss: f.retry == nil && f.open == nil ? { Notices.shared.clearFailure(key) } : nil)
        for (k, v) in b.buttons { buttons["notice:\(key):\(k)"] = v }
        return b
    }

    /// After a build: each failure, nudge and flash under the element it is about (the row's or the box's place in its
    /// column), in the flow. A failure whose element is gone goes to the Desk's head band.
    func placeNotices() -> [String] {
        let n = Notices.shared
        var orphans: [String] = []
        // A call's card (and a gate's, a check's) draws its own at its foot (callShell): marked "band:<key>".
        for (k, _) in n.failures where !k.hasPrefix("call:") && !k.hasPrefix("answered:") && rows["band:\(k)"] == nil {
            guard let a = anchor(k), let b = failureBand(k) else { orphans.append(k); continue }
            (b as? Box)?.radius = 10
            insert(b, after: a)
        }
        for (k, text) in n.nudges {
            guard let a = anchor(k) else { continue }
            // Typing in its box ends it.
            if let f = fields[k] { let was = f.onChange; f.onChange = { v in was?(v); if !v.trimmingCharacters(in: .whitespaces).isEmpty { Notices.shared.clearNudge(k) } } }
            let l = label(text, Fonts.pt(12.5, .medium), "bad", lines: 2)
            l.setAccessibilityLabel(text)
            insert(hstack([Icon("warn", "bad", size: 13), l, spring()], spacing: 6, insets: NSEdgeInsets(top: 0, left: 4, bottom: 0, right: 4)), after: a, under: true)
        }
        for (k, _) in n.flashes {
            guard let w = n.flashWord(k), let a = anchor(k) else { continue }
            let v = hstack([Icon("check", "ok", size: 13), fixedLabel(w, Fonts.pt(12.5, .medium), "ok"), spring()], spacing: 5, insets: NSEdgeInsets(top: 0, left: 4, bottom: 0, right: 4))
            v.setAccessibilityElement(true)
            v.setAccessibilityLabel(w)
            insert(v, after: a)
        }
        return orphans
    }

    /// The view a key names on the Desk now: its row, else its box.
    private func anchor(_ k: String) -> NSView? {
        if let r = rows[k], r.window != nil || r.superview != nil { return r }
        if let f = fields[k] {
            var v: NSView = f
            while let s = v.superview, !(s is NSStackView) { v = s }
            return v
        }
        return nil
    }

    /// `v` right under `a`: after the arranged view of the nearest stack that holds `a`; `under`, of the nearest column
    /// (a vertical stack) when there is one. A session chat's box sits in a row with its photo button (attachRow): its
    /// nudge put in that row went beside the box and squeezed it to a sliver (2026-12-04, flow chat-long-paste).
    private func insert(_ v: NSView, after a: NSView, under: Bool = false) {
        var column = false
        if under {
            var c: NSView = a
            while let s = c.superview { if let st = s as? NSStackView, st.orientation == .vertical, st.arrangedSubviews.contains(c) { column = true; break }; c = s }
        }
        var child: NSView = a
        while let s = child.superview {
            if let st = s as? NSStackView, !column || st.orientation == .vertical, let i = st.arrangedSubviews.firstIndex(of: child) {
                st.insertArrangedSubview(v, at: i + 1)
                placedNotices.append(v)
                if st.orientation == .vertical { v.widthAnchor.constraint(equalTo: st.widthAnchor, constant: -(st.edgeInsets.left + st.edgeInsets.right)).isActive = true }
                return
            }
            child = s
        }
    }

    // MARK: Your calls' head: Updates

    /// "Your calls · 4" with "Updates · 2" at its right (the picture A); Updates opens Activity in the Desk's place.
    func callsHead(_ head: NSView) -> NSView {
        let b = DeskUpdatesButton(n: Notices.shared.waitingCount, new: Notices.shared.newCount > 0) { [weak self] in self?.showActivity() }
        buttons["updates"] = b
        // Clear of the column's scroller at its right edge, at every width.
        let row = hstack([head, b], spacing: 12, insets: NSEdgeInsets(top: 0, left: 0, bottom: 0, right: 18))
        row.alignment = .centerY
        return row
    }

    /// Activity, in the Desk's place (the picture C's timeline); every line seen.
    func showActivity() {
        log.append("activity")
        // Its lines seen in the same build that shows it: one build for the press, not a second for the seen marks (the
        // flow check of 0.1.126: Updates in 164 to 186 ms, two builds).
        holdBuilds { showPage("activity"); Notices.shared.markSeen() }
    }

    // MARK: the answered lines

    /// The calls answered here lately, newest first, each its answered line (the picture A).
    func answeredLines(_ st: HubState) -> [NSView] {
        Notices.shared.answered.values.filter { a in !DeskView.openCalls(st).contains { $0["id"] as? String == a.id } }
            .sorted { $0.at > $1.at }.map { answeredLine($0) }
    }

    func answeredLine(_ a: Notices.Answered) -> NSView {
        let d = a.decision
        let live = d.flatMap { $0.until }.map { $0 > When.now() } ?? false
        let undone = d?.undoneAt != nil
        let lead = hstack([Icon(undone ? "undo" : "check", undone ? "tx2" : "ok", size: 13),
                           fixedLabel(t(undone ? "notice.undone" : "notice.answered"), Fonts.pt(13, .semibold), undone ? "tx2" : "ok"),
                           fixedLabel("·", Fonts.pt(13), "tx3"), fixedLabel(a.project, Fonts.pt(13, .semibold), "tx"),
                           yields(label([a.title, DeskView.agoWords(a.at)].filter { !$0.isEmpty }.joined(separator: " · "), Fonts.pt(13), "tx3"), fill: false), spring()], spacing: 6)
        let said = a.picked ? t("notice.youPicked", ["said": a.said.replacingOccurrences(of: " · ", with: ": ")]) : t("notice.youAnswered", ["said": a.said])
        let scope = d?.scope
        let sub: String
        if undone { sub = t("dec.undone") }
        else if let d, live { sub = scope.map { t("notice.decisionOn", ["scope": $0]) } ?? t("notice.decisionQuote", ["quote": Board.short(d.quote, 60)]) }
        else if d != nil { sub = scope.map { t("notice.decisionKept", ["scope": $0]) } ?? t("dec.undoOver") }
        else { sub = t("notice.sentOn") }
        let body = vstack([lead, label(said, Fonts.pt(15, .semibold), undone ? "tx2" : "tx", lines: 2), label(sub, Fonts.pt(13), "tx2", lines: 2)], spacing: 4)
        // Its lead line as wide as the words under it (the same: a leading column leaves it at its fitting width).
        lead.translatesAutoresizingMaskIntoConstraints = false
        lead.widthAnchor.constraint(equalTo: body.widthAnchor, constant: -(body.edgeInsets.left + body.edgeInsets.right)).isActive = true
        var right: NSView? = nil
        if let d, live, !undone, let u = d.until, let run = d.undo {
            let b = UndoButton(until: u) { run() }
            buttons["undo:\(a.id)"] = b
            right = b
        } else if d != nil, !undone, let show = d?.show {
            let b = RButton(t("notice.inRules"), .link) { show() }
            buttons["inRules:\(a.id)"] = b
            right = b
        }
        // The words take the row's free width (Undo or In Rules at its right), not a spring beside them.
        body.setContentHuggingPriority(.init(1), for: .horizontal)
        let row = hstack([body, right], spacing: 14, insets: NSEdgeInsets(top: 14, left: 16, bottom: 14, right: 16))
        // Filled, not by gravity: the words stretch to the room the button leaves (a gravity row kept them at their
        // fitting width, which its hug narrowed past the title's yield).
        row.distribution = .fill
        row.alignment = .centerY
        var parts: [NSView] = [row]
        if let f = Notices.shared.failures["answered:\(a.id)"] { parts.append(NoticeBand(kind: .failed, head: f.head, text: f.text, acts: [])) }
        if let d, live, !undone, let u = d.until { parts.append(DrainEdge(from: a.at, until: u)) }
        let col = vstack(parts, spacing: 0)
        // The row as wide as its box: a leading column leaves it at its fitting width, where the stack's hug outranks
        // the title's yield ("Claude Code, Opus 5.5 · just now" squeezed to 4 pt beside the box's empty room).
        row.widthAnchor.constraint(equalTo: col.widthAnchor).isActive = true
        let b = boxed(col, fill: "sheet", ring: undone || DeskView.newDesk ? "sheet-ring" : "ok", radius: 14, insets: NSEdgeInsetsZero)
        b.layer?.masksToBounds = true
        b.setAccessibilityElement(true)
        b.setAccessibilityRole(.group)
        b.setAccessibilityLabel([t(undone ? "notice.undone" : "notice.answered"), a.project, said, sub].joined(separator: ". "))
        let p = DeskPress()
        p.addSubview(b)
        b.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([b.leadingAnchor.constraint(equalTo: p.leadingAnchor), b.trailingAnchor.constraint(equalTo: p.trailingAnchor), b.topAnchor.constraint(equalTo: p.topAnchor), b.bottomAnchor.constraint(equalTo: p.bottomAnchor)])
        p.key = "answered:\(a.id)"
        rows[p.key] = p
        return p
    }

    /// The call answered from this Desk: its answered line in its card's place for its minute.
    @discardableResult
    func noteAnswered(_ id: String, said: String, picked: Bool) -> Bool {
        guard let st = current, let cp = st.checkpoints.first(where: { $0["id"] as? String == id }) else { return false }
        let h = callHead(st, cp)
        let pid = cp["projectId"] as? String
        let sid = pid.flatMap { p in (cp["surfaceId"] as? String).flatMap { st.find("\(p)/\($0)")?.session.sessionId } }
        let w = cp["words"] as? [String: Any] ?? [:]
        let q = InlineMd.plain(((w["head"] as? String) ?? (cp["title"] as? String) ?? "").replacingOccurrences(of: "\n", with: " "))
        let title = h.title ?? (q.count > 60 ? String(q.prefix(59)) + "..." : q)
        Board.lastFront?.answeredHere.insert(id)
        let words = picked ? t("notice.youPicked", ["said": said.replacingOccurrences(of: " · ", with: ": ")]) : t("notice.youAnswered", ["said": said])
        let l = Notices.shared.add(.mine, words, detail: [h.project, title].filter { !$0.isEmpty }.joined(separator: " · "), key: "answered:\(id)")
        Notices.shared.answer(.init(id: id, project: h.project, projectId: pid, session: sid, title: title, said: said, picked: picked, at: When.now(), decision: nil, line: l.id))
        Board.lastFront?.log.append("notice \(words)")
        return true
    }

    /// "just now", "3 min": how long ago a notice's moment was.
    static func agoWords(_ d: Date) -> String {
        let s = When.now().timeIntervalSince(d)
        return s < 60 ? t("notice.justNow") : "\(Int(s / 60)) min"
    }

    // MARK: the head band (an error or undo with no row of its own, on the Desk's own page)

    func deskBand(extra: [String]) -> NSView? {
        let n = Notices.shared
        let key = "view:\(ObjectIdentifier(pageView ?? self).hashValue)"
        var views: [NSView] = []
        if let b = n.bands[key] {
            let band = NoticeBand(kind: b.kind, head: b.head, text: b.text, acts: b.acts, undoUntil: b.undoUntil, from: b.at) { n.clearBand(key); n.resolve(key: "f:\(key)") }
            band.radius = 10
            for (k, v) in band.buttons { buttons["notice:band:\(k)"] = v }
            views.append(band)
        }
        for k in extra { if let b = failureBand(k) as? Box { b.radius = 10; views.append(b) } }
        return views.isEmpty ? nil : vstack(views, spacing: 8)
    }

    // MARK: Activity (the picture C's timeline, in the Desk's place)

    func activityPage(_ st: HubState) -> [NSView] {
        let n = Notices.shared
        var out: [NSView] = []
        // Back to the Desk as every view the Desk opens says it ("‹ Desk", Cmd+[ too; the trace picture A's head).
        let back = RButton("‹  " + t("nav.desk"), .normal) { [weak self] in self?.pageBack() }
        back.toolTip = t("desk.backTo", ["name": t("nav.desk")]) + "  ⌘["
        back.setAccessibilityLabel(t("activity.back"))
        buttons["activityBack"] = back
        out.append(hstack([back, spring()], spacing: 0))
        let all = n.lines
        let needs = all.filter(\.needsAction), undo = all.filter(\.undoable)
        let seg = { [weak self] (key: String, words: String, count: Int) -> NSView in
            let b = RButton("\(words)  \(count)", n.filter == key ? .normal : .ghost, small: true) { n.filter = key; self?.signature = ""; self?.update(self?.current) }
            b.on = n.filter == key
            self?.buttons["activity:\(key)"] = b
            return b
        }
        let title = vstack([label(t("activity.title"), Fonts.pt(22, .bold)), label(t("activity.sub"), Fonts.pt(13), "tx2", lines: 2)], spacing: 4)
        let head = hstack([title, spring(), seg("all", t("activity.all"), all.count), seg("needs", t("activity.needsAction"), needs.count), seg("undo", t("activity.undoable"), undo.count)], spacing: 8)
        head.alignment = .centerY
        out.append(head)
        let shown = n.filter == "needs" ? needs : n.filter == "undo" ? undo : all
        if shown.isEmpty {
            out.append(DK.card([DK.text(t("activity.empty"), 13.5, "tx3")], spacing: 8, radius: 14, pad: 18))
            return out
        }
        let cut = When.now().addingTimeInterval(-15 * 60)
        let now = shown.filter { $0.at >= cut || ($0.needsAction) }, earlier = shown.filter { !($0.at >= cut || $0.needsAction) }
        var rowsV: [NSView] = []
        if !now.isEmpty { rowsV.append(DK.caps(t("activity.now"), "tx3")); rowsV += now.map { activityRow($0) } }
        if !earlier.isEmpty { rowsV.append(DK.caps(t("activity.earlier"), "tx3")); rowsV += earlier.map { activityRow($0) } }
        out.append(DK.card(rowsV, spacing: 12, radius: 14, pad: 18))
        return out
    }

    private func activityRow(_ l: Notices.Line) -> NSView {
        let undone = l.undoneAt != nil
        let titleAttr = NSMutableAttributedString(string: l.text, attributes: [.font: Fonts.pt(14, .semibold), .foregroundColor: Design.color(undone || l.resolved && l.kind != .mine ? "tx3" : "tx"),
                                                                                .strikethroughStyle: undone ? NSUnderlineStyle.single.rawValue : 0])
        if l.times > 1 { titleAttr.append(NSAttributedString(string: "  x\(l.times)", attributes: [.font: Fonts.pt(13, .medium), .foregroundColor: Design.color("tx3")])) }
        let tl = NSTextField(labelWithAttributedString: titleAttr)
        tl.lineBreakMode = .byWordWrapping
        tl.maximumNumberOfLines = 0
        tl.cell?.wraps = true
        // Whole, wrapped past its width: never cut.
        tl.setContentCompressionResistancePriority(.defaultHigh, for: .horizontal)
        let detail = l.detail.flatMap { $0.isEmpty ? nil : label($0, Fonts.pt(12.5), "tx2", lines: 2) }
        let f = DateFormatter()
        f.dateFormat = "HH:mm"
        var acts: [NSView] = []
        if !undone, !l.resolved || l.undoable {
            for a in l.acts {
                let b: RButton
                if a.title == t("notice.undo"), let u = l.undoUntil {
                    guard u > When.now() else { continue }
                    b = UndoButton(until: u, run: a.run)
                } else {
                    b = RButton(a.title, .normal, small: true, run: a.run)
                    if l.kind == .failed && a.title == t("notice.tryAgain") { b.titleColor = "bad" }
                }
                buttons["activity:\(l.id):\(a.title)"] = b
                acts.append(b)
            }
        }
        let words = vstack([tl, detail], spacing: 2)
        words.alignment = .leading
        words.setContentHuggingPriority(.defaultLow, for: .horizontal)
        tl.preferredMaxLayoutWidth = 720
        let row = hstack([DK.dot(l.mark), fixedLabel(f.string(from: l.at), NSFont.monospacedDigitSystemFont(ofSize: 12, weight: .regular), "tx3"), words, spring()] + acts, spacing: 12)
        row.alignment = .top
        row.setAccessibilityElement(true)
        row.setAccessibilityLabel([f.string(from: l.at), l.text, l.detail ?? ""].filter { !$0.isEmpty }.joined(separator: ", "))
        return row
    }
}

/// "Updates · 2" with its chevron (the picture A): N what waits there; its blue dot while something in it is new.
final class DeskUpdatesButton: RButton {
    init(n: Int, new: Bool, run: @escaping () -> Void) {
        super.init(n > 0 ? "\(t("notice.updates"))  · \(n)" : t("notice.updates"), .normal, small: true, run: run)
        setAccessibilityLabel(new ? t("notice.updatesA11y", ["n": "\(n)"]) : n > 0 ? "\(t("notice.updates")) · \(n)" : t("notice.updates"))
        let a = NSMutableAttributedString()
        if new { a.append(NSAttributedString(string: "●  ", attributes: [.font: Fonts.pt(9), .foregroundColor: Design.color("work"), .baselineOffset: 1.5])) }
        a.append(NSAttributedString(string: t("notice.updates"), attributes: [.font: Fonts.pt(13, .medium), .foregroundColor: Design.color("tx")]))
        if n > 0 { a.append(NSAttributedString(string: "  · \(n)", attributes: [.font: Fonts.pt(13, .bold), .foregroundColor: Design.color("tx")])) }
        a.append(NSAttributedString(string: "  ⌄", attributes: [.font: Fonts.pt(12), .foregroundColor: Design.color("tx2")]))
        attributedTitle = a
        invalidateIntrinsicContentSize()
    }
    required init?(coder: NSCoder) { fatalError() }
}
