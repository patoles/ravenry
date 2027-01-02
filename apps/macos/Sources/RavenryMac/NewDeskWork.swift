// A task open in the middle of the new Desk when it has no conversation to show: what it is, what was checked and how,
// its steps, where it runs, and every button the Desk before had for it (Accept, Start, Check now, Reopen, Roll back,
// Remove its copy). Its proof opened whole is DeskProofs.swift's, in the new scale and words (`nd.desk.proof*`).

import AppKit

extension DeskView {
    func ndWorkDetail(_ st: HubState, _ w: HubWork) -> Box {
        let agent = (w.liveSessions.last ?? w.sessions.last)?["assistant"] as? String
        var items: [NSView?] = [ndChatHead(w.title, project: w.projectName, agent: agent, branch: w.worktreeBranch, copy: nil, x: nil, menu: nil)]
        // Its conversation is open too: back to it.
        if let k = workChatKey(st, w) {
            let b = ndLink(t("nd.backToChat"), key: "tabChat") { [weak self] in self?.log.append("work chat \(w.id) \(k)"); self?.tabChosen = .chat; self?.openChat(k) }
            items.append(hstack([Icon("left", "link", size: 12), b, spring()], spacing: 4))
        }
        items.append(ND.rule())
        if let wo = w.waitsOn { items.append(DeskView.note(t("nd.waitsFor", ["what": wo.title]), 14)) }
        if let r = w.result, let title = r["title"] as? String {
            items.append(DeskView.question(title))
            if let l = r["line"] as? String, !l.isEmpty { items.append(DeskView.note(l, 14)) }
        } else if let o = w.outcome, o != w.title { items.append(DeskView.note(o, 14)) }
        func head(_ s: String) -> NSView { hstack([ND.strong(s), spring()], spacing: 0) }
        let begun = !DeskView.unstarted(w)
        if !w.checks.isEmpty { items.append(head(t(begun && w.state != "moving" ? "nd.whatChecked" : "nd.toCheck"))); items.append(ndChecks(w, open: true)) }
        if !w.limits.isEmpty {
            items.append(head(t("nd.limits")))
            for l in w.limits { items.append(DeskView.note(l, 14)) }
        }
        if !w.steps.isEmpty { items.append(head(t("nd.steps"))); items.append(ndSteps(w, open: true)) }
        // What the hub knows of it: what it does, where it runs, what Accept did, its checker.
        var now: [NSView?] = [!w.line.isEmpty && w.state != "ready" ? DeskView.note(w.line, 12) : nil]
        if w.ownWorktree != nil { now += worktreeLines(w) } else if let b = w.worktreeBranch { now.append(DeskView.note(t("desk.worktree", ["branch": b]), 12)) }
        if let line = checkerLine(w) { now.append(line) }
        else if let ck = w.checker, ["done", "over", "stopped", "failed"].contains(ck["state"] as? String ?? "") {
            now.append(DeskView.note(t("desk.checkerLastRun", ["min": "\((ck["minutes"] as? NSNumber)?.intValue ?? 0)", "tokens": DeskView.tok(ck["tokens"]), "model": ck["modelName"] as? String ?? ""]) + ((ck["error"] as? String).map { ". \($0)" } ?? ""), 12))
        }
        items.append(begun ? w.startedAt.map { ND.small(t("desk.started", ["time": When.clock($0)])) } : ND.small(madeWords(w)))
        items += now
        if let c = confirmBox(w) { items.append(c) }
        var foot: [NSView?] = []
        if !begun { foot.append(startButton(w)) }
        else if w.state == "accepted" { foot += [ND.fix(ND.small(t(w.autoDone ? "desk.doneAt" : "desk.acceptedAt", ["time": When.clock(w.acceptedAt)]))), undoButton(w)] }
        else { foot += [acceptButton(w), removeButton(w)] }
        if st.checkerOn, w.state != "accepted", !w.checking, begun {
            let b = DK.button(t("desk.checkNow"), .normal, big: false) { [weak self] in self?.checkNow(w) }
            b.toolTip = t("desk.checkNowTip")
            b.isEnabled = !busy.contains("check:\(w.id)")
            buttons["checkNow:\(w.id)"] = b
            foot.append(b)
        }
        items.append(hstack(foot + [spring()], spacing: 8))
        if begun, w.state != "accepted", !DeskView.canAccept(w) { items.append(DeskView.note(DeskView.notYet(w), 12)) }
        items.append(failureBand("work:\(w.id)"))
        // Longer than the window: what is under the head scrolls.
        let body = DeskCallsScroll(Array(items.dropFirst()).compactMap { $0 }, spacing: 12, key: "ndwork:\(w.id)")
        let b = DK.card([items[0], body, DK.filler()], spacing: 12, fill: "sheet", ring: "sheet-ring", radius: 14, pad: 16)
        body.cap(in: b, share: 0.9)
        b.setAccessibilityLabel(t("desk.detailA11y"))
        return b
    }

    /// Its steps as they went: done, passed over or open, what each came to; opened, each one's question and proofs.
    func ndSteps(_ w: HubWork, open: Bool) -> NSView {
        vstack(w.steps.map { s -> NSView in
            let skip = s["state"] as? String != "done"
            var col: [NSView?] = [DeskView.accText(DeskView.nbsp(s["name"] as? String ?? ""), 14, skip ? "tx3" : "tx", .regular)]
            if let r = s["res"] as? String, !r.isEmpty { col.append(DeskView.accText(DeskView.nbsp(r), 12, "tx2")) }
            if open { col.append(accSub(s)) }
            let line = hstack([AccMark.of(s), vstack(col, spacing: 4)], spacing: 12)
            line.alignment = .top
            return line
        }, spacing: 8)
    }
}
