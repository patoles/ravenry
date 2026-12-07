// The restart as one of Your calls (the restart picture C): the sessions a
// restart stopped are something to decide, so while the hub offers them
// (state.restart, hub/server/restart.mjs cardView and its `call`) they are
// the first of Your calls, in the Desk's call shell: "Restart" in blue with
// its arrow, how many stopped and how long it waited, the question, what
// stopped on one line ("paper-boat (mid-turn), notes-app, ..."), Resume all
// N, Review and Dismiss. Review opens the whole card (RestartCard.swift, a
// row per session with Resume, Show and the mid-turn note) in the panel.
// Answered, here or anywhere, the call is its answered line at the top of
// Your calls: "Resuming 2 of 4", then "All 4 back", with Review, until the
// hub clears the card a minute after.

import AppKit

extension DeskView {
    /// The restart call's key (its card, its selection, its failure band, its busy mark).
    static let restartKey = "restart"

    /// The hub's card after a restart, while it has sessions on it.
    static func restartState(_ st: HubState) -> [String: Any]? {
        guard let c = st.raw["restart"] as? [String: Any], let rows = c["rows"] as? [[String: Any]], !rows.isEmpty else { return nil }
        return c
    }

    /// The call's words (the hub's `call`; an older hub's card said in the same words here).
    static func restartWords(_ c: [String: Any]) -> [String: Any] {
        if let w = c["call"] as? [String: Any] { return w }
        let rows = c["rows"] as? [[String: Any]] ?? []
        let left = rows.filter { $0["state"] as? String != "back" }
        let n = left.count, all = rows.count, back = all - n
        let name = { (r: [String: Any]) -> String in
            let p = r["project"] as? String ?? ""
            return r["midTurn"] as? Bool == true ? t("restart.callMidTurn", ["project": p]) : p
        }
        let phase = c["phase"] as? String ?? "offer"
        var answered: Any = NSNull()
        if phase == "done" { answered = all == 1 ? t("restart.callAllBackOne") : t("restart.callAllBack", ["n": "\(all)"]) }
        else if phase == "resuming" { answered = t("restart.callResuming", ["i": "\(min(all, back + 1))", "n": "\(all)"]) }
        return ["kind": t("restart.callKind"), "stopped": n == 1 ? t("restart.callStoppedOne") : t("restart.callStopped", ["n": "\(n)"]),
                "question": t(n == 1 ? "restart.callQuestionOne" : "restart.callQuestion"), "list": left.map(name).joined(separator: ", "),
                "listAll": rows.map(name).joined(separator: ", "), "left": n,
                "resumeAll": n == 1 ? t("restart.resumeOne") : t("restart.resumeAll", ["n": "\(n)"]), "review": t("restart.review"), "dismiss": t("restart.dismiss"),
                "answered": answered,
                "answeredLead": t("notice.answered")]
    }

    /// The call while the hub offers it: a session not back, none resuming.
    static func restartCall(_ st: HubState) -> [String: Any]? {
        guard let c = restartState(st), (c["phase"] as? String ?? "offer") == "offer" else { return nil }
        let w = restartWords(c)
        return (w["left"] as? NSNumber)?.intValue ?? 0 > 0 ? w : nil
    }

    /// Its answered line's words while they resume or once all are back.
    static func restartAnswered(_ st: HubState) -> [String: Any]? {
        guard let c = restartState(st), ["resuming", "done"].contains(c["phase"] as? String ?? "") else { return nil }
        let w = restartWords(c)
        return (w["answered"] as? String).map { _ in w }
    }

    /// The call's card: the Desk's call shell, its lead in blue, its ring blue.
    func restartCallCard(_ st: HubState, _ c: [String: Any], _ w: [String: Any]) -> NSView {
        let s = { (k: String) in w[k] as? String ?? "" }
        let key = DeskView.restartKey
        var h = CallHead(kind: "restart.callKind", mark: "restart", work: nil, alone: false, at: c["restartedAt"] as? String, project: s("question"), title: s("list"))
        h.said = s("kind")
        h.color = "work"
        h.parts = [s("stopped")]
        h.partsColor = "tx"
        h.ring = "work"
        let sending = busy.contains(key)
        let all = DK.button(s("resumeAll"), .primary, big: false) { [weak self] in self?.restartAct("resume", nil) }
        all.isEnabled = !sending
        all.setAccessibilityLabel(s("resumeAll"))
        buttons["restart:all"] = all
        let review = DK.button(s("review"), .normal, big: false) { [weak self] in self?.restartReview() }
        buttons["restart:review"] = review
        let dismiss = DK.button(s("dismiss"), .normal, big: false) { [weak self] in self?.restartAct("dismiss", nil) }
        dismiss.isEnabled = !sending
        buttons["restart:dismiss"] = dismiss
        let v = callShell(h, [hstack([all, review, dismiss, spring()], spacing: 8)], key: key) { [weak self] in self?.restartReview() }
        v.setAccessibilityLabel(t("restart.callA11y", ["stopped": s("stopped"), "question": s("question"), "list": s("list")]))
        return v
    }

    /// Its answered line (the notifications picture A's shape): "Answered · Restart", what it does now in large
    /// ("Resuming 2 of 4" with the spinner, then "All 4 back" with its check), every session on one line under it,
    /// Review at its right; ringed blue while they resume, green once all are back.
    func restartLine(_ c: [String: Any], _ w: [String: Any]) -> NSView {
        let done = c["phase"] as? String == "done"
        let s = { (k: String) in w[k] as? String ?? "" }
        let mark: NSView
        if done { mark = Icon("check", "ok", size: 13) } else {
            let sp = RestartSpin(size: 13) { Design.color("work") }
            sp.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([sp.widthAnchor.constraint(equalToConstant: 13), sp.heightAnchor.constraint(equalToConstant: 13)])
            mark = sp
        }
        let tint = done ? "ok" : "work"
        let lead = hstack([mark, fixedLabel(s("answeredLead"), Fonts.pt(13, .semibold), tint), fixedLabel("·", Fonts.pt(13), "tx3"),
                           DeskMark("restart", "work", size: 13), fixedLabel(s("kind"), Fonts.pt(13, .semibold), "tx"), spring()], spacing: 6)
        let body = vstack([lead, label(s("answered"), Fonts.pt(15, .semibold), "tx", lines: 1), label(s("listAll"), Fonts.pt(13), "tx2", lines: 2)], spacing: 4)
        lead.translatesAutoresizingMaskIntoConstraints = false
        lead.widthAnchor.constraint(equalTo: body.widthAnchor).isActive = true
        body.setContentHuggingPriority(.init(1), for: .horizontal)
        let review = RButton(s("review"), .link) { [weak self] in self?.restartReview() }
        buttons["restart:lineReview"] = review
        let row = hstack([body, review], spacing: 14)
        row.distribution = .fill
        row.alignment = .centerY
        let col = vstack([row, failureBand(DeskView.restartKey)], spacing: 10)
        row.widthAnchor.constraint(equalTo: col.widthAnchor).isActive = true
        // Its room inside the ring held by the box (a stack's own insets were dropped by the column's layout).
        let b = boxed(col, fill: "sheet", ring: tint, radius: 14, insets: NSEdgeInsets(top: 14, left: 16, bottom: 14, right: 16))
        b.layer?.masksToBounds = true
        b.setAccessibilityElement(true)
        b.setAccessibilityRole(.group)
        b.setAccessibilityLabel([s("answeredLead"), s("kind"), s("answered"), s("listAll")].joined(separator: ". "))
        let p = DeskPress()
        p.addSubview(b)
        b.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([b.leadingAnchor.constraint(equalTo: p.leadingAnchor), b.trailingAnchor.constraint(equalTo: p.trailingAnchor), b.topAnchor.constraint(equalTo: p.topAnchor), b.bottomAnchor.constraint(equalTo: p.bottomAnchor)])
        p.key = "restart:line"
        p.onPress = { [weak self] in self?.restartReview() }
        rows[p.key] = p
        return p
    }

    /// The whole card in the panel as shown (Review), if it is (the self-test reads it).
    var restartFull: RestartCard? {
        func find(_ v: NSView) -> RestartCard? {
            if let c = v as? RestartCard, c.window != nil, !c.isHiddenOrHasHiddenAncestor { return c }
            for s in v.subviews { if let c = find(s) { return c } }
            return nil
        }
        return find(self)
    }

    /// Review: the whole card in the panel beside the column.
    func restartReview() { select(call: DeskView.restartKey) }

    /// The panel's restart card: a row per session (Resume, Back with Show, Resuming..., Next, the mid-turn note),
    /// Resume all and Dismiss, as the hub sends it.
    func restartPanelItems(_ st: HubState, _ c: [String: Any], close: RButton) -> (head: NSView, body: DeskCallsScroll) {
        let w = DeskView.restartWords(c)
        let head = hstack([DeskMark("restart", "work", size: 17), yields(label(w["kind"] as? String ?? "", Fonts.pt(19, .bold), "tx")), spring(), close], spacing: 8)
        // A card of its own each time the panel is built (a part built again beside the one shown, RAVENRY_MAC_PARTS_CHECK,
        // takes no view from it), its clicks to the board.
        let card = RestartCard()
        card.onResume = { [weak self] sid in self?.restartAct("resume", sid.map { ["sessionId": $0] }) }
        card.onDismiss = { [weak self] in self?.restartAct("dismiss", nil) }
        card.onShow = { [weak self] r in self?.restartAct("show", r) }
        card.set(c)
        return (head, DeskCallsScroll([card], spacing: 9, key: "call:\(DeskView.restartKey)"))
    }

    /// An action of the call or of its card in the panel, through the board (Board.swift restartResume and the
    /// others); one the hub refused is the red band at the call's foot, with Try again.
    func restartAct(_ act: String, _ row: [String: Any]?) {
        let key = DeskView.restartKey
        if act != "show" { busy.insert(key); signature = ""; update(current) }
        Notices.shared.clearFailure(key)
        log.append("restart \(act)\(row.flatMap { $0["project"] as? String }.map { " \($0)" } ?? "")")
        host?.restart(act, row) { [weak self] ok, error in
            guard let self else { return }
            self.busy.remove(key)
            if !ok { self.failed(key, error ?? t("restart.failed"), retry: { [weak self] in self?.restartAct(act, row) }) }
            self.signature = ""
            self.update(self.current)
        }
    }
}
