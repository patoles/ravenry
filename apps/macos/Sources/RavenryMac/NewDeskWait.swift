// The right of the new Desk (the pictures A7, A8 and A8b): what waits for the person, one open at a time, the longest
// waiting first; the others one line each (whose project, what it needs, how long). A press opens one in its place and
// folds the one that was open in its own; the order never changes, a new one goes last. Under them what is ready to
// start (not waiting, not counted), and on a quiet day what is done.
//
// Each card's answers are the Desk's own (Desk.swift callBody, gateCard, backCard, draftCard, chatCard; DeskProofs,
// DeskRestart, DeskAccept): here only their place and their frame (ndShell).

import AppKit

/// One thing that waits for the person.
struct NDWait {
    let key: String
    let project: String, pid: String
    let need: String
    let at: String?
    /// What its card is drawn from (nil: drawn each time, it keeps its own state), and the ids it is about.
    let data: Any?
    let ids: [String]
    /// The conversation whose end shows this same question while it is open.
    let chat: String?
    let seen: DeskSeenCall?
    let card: () -> NSView
}

extension DeskView {
    /// Said for information, nothing waits on it: an agent's version Ravenry was not tried on. Its line is at the
    /// column's foot, never under Waiting for you and never counted.
    static func ndNote(_ cp: [String: Any]) -> Bool { (cp["call"] as? [String: Any])?["type"] as? String == "untested" }
    /// Those lines: a press opens one in its place, with its answers.
    private func ndNotes(_ st: HubState, _ calls: [[String: Any]], _ gap: CGFloat) -> [NSView] {
        var out: [NSView] = []
        for cp in calls where DeskView.ndNote(cp) {
            guard let id = cp["id"] as? String else { continue }
            out.append(ND.space(out.isEmpty ? 24 : gap))
            if nd.note == id { out.append(part("card:note:\(id)", DeskView.sigOf([cp]) + partCtx([id])) { callCard(st, cp) }); continue }
            let words = ((cp["words"] as? [String: Any])?["call"] as? [String: Any])?["title"] as? String ?? (cp["words"] as? [String: Any])?["title"] as? String ?? cp["title"] as? String ?? ""
            out.append(part("nd:note:\(id)", words + partCtx([])) {
                ndLine([DeskMark("info", "tx3", size: 14), yields(ND.small(words)), Icon("chevron", "tx3", size: 12)], key: "note:\(id)", height: ndRail ? 36 : 40, fill: nil, a11y: words) { [weak self] in self?.nd.note = id; self?.ndAgain() }
            })
        }
        return out
    }
    /// What was just answered here, the last one only, and not in the conversation that is open: there it shows by itself.
    private func ndAnswered(_ st: HubState) -> [NSView] {
        let open = detailShown ? nd.talks.open.flatMap { ndTalkRow(st, $0) } : nil
        let key = open.flatMap { r in (r["surfaceId"] as? String).map { "\(talkPid(r))/\($0)" } } ?? (detailShown ? selectedSession : nil)
        let sid = key.flatMap { st.find($0)?.session.sessionId }, task = st.work(open?["work"] as? String)?.title
        func here(_ a: Notices.Answered) -> Bool { a.session != nil && a.session == sid || open != nil && a.projectId == open.map { talkPid($0) } && a.title == task }
        let a = Notices.shared.answered.values.filter { a in !DeskView.openCalls(st).contains { $0["id"] as? String == a.id } }.sorted { $0.at > $1.at }
            // Its task is checked since: nothing of it is left to say.
            .filter { a in !st.works.contains { $0.state == "accepted" && $0.project == a.projectId && $0.title == a.title } }
            .first { !here($0) || ($0.decision?.until ?? .distantPast) > When.now() }
        return a.map { [answeredLine($0)] } ?? []
    }

    /// What waits for the person, in the order of the page.
    func ndWaits(_ st: HubState, _ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession]) -> [NDWait] {
        var out: [NDWait] = []
        let raw = { (w: HubWork?) -> Any in w?.raw ?? NSNull() }
        for cp in calls where !DeskView.ndNote(cp) {
            let id = cp["id"] as? String ?? "", kind = cp["kind"] as? String ?? "ask", pid = cp["projectId"] as? String ?? ""
            let sk = (cp["projectId"] as? String).flatMap { p in (cp["surfaceId"] as? String).map { "\(p)/\($0)" } }
            let plain = ["ask", "approve", "permission", "call", "pick"].contains(kind)
            let s = seenCall(st, cp)
            let need: String
            switch kind {
            case "pick": need = "nd.needPick"
            case "approve": need = "nd.needCommand"
            case "permission": need = ((cp["permission"] as? [String: Any])?["command"] as? String).map { !$0.isEmpty } == false ? "nd.needAllow" : "nd.needCommand"
            case "call": need = "nd.needChoose"
            case "secret": need = "nd.needSecret"
            case "drive": need = "nd.needHand"
            default: need = "nd.needAnswer"
            }
            out.append(NDWait(key: s.mac, project: projectName(st, cp["projectId"] as? String) ?? (cp["paneName"] as? String) ?? t("desk.noProject"), pid: pid, need: t(need), at: s.at,
                              data: plain ? [cp, raw(st.work(cp["workId"] as? String)), (sk.flatMap { st.find($0)?.session.raw } as Any?) ?? NSNull()] : nil, ids: [id, sk ?? ""], chat: sk, seen: s) { [unowned self] in self.callCard(st, cp) })
        }
        for g in ws where g.gate != nil {
            let s = seenCall(gate: g)
            out.append(NDWait(key: s.mac, project: g.projectName, pid: g.project, need: t(DeskView.fileOnly(g) != nil ? "nd.needConfirm" : "nd.needAnswer"), at: s.at, data: [g.raw], ids: [g.id], chat: workChatKey(st, g), seen: s) { [unowned self] in self.gateCard(g) })
        }
        for w in ws { for a in w.asks {
            let s = seenCall(hand: w, a)
            out.append(NDWait(key: s.mac, project: w.projectName, pid: w.project, need: t("nd.needCheck"), at: s.at, data: [w.raw, a], ids: [w.id], chat: nil, seen: s) { [unowned self] in self.handCard(w, a) })
        } }
        for w in ws { for x in w.backCalls {
            let s = seenCall(back: w, x)
            out.append(NDWait(key: s.mac, project: w.projectName, pid: w.project, need: t("nd.needChoose"), at: s.at, data: [w.raw, x], ids: [w.id], chat: nil, seen: s) { [unowned self] in self.backCallCard(w, x) })
        } }
        // A conversation that only answered asks nothing (ndNews): no card, no count. A plain program stopped at a question does.
        for c in ds where ["calls", "draft"].contains(c.group) || (c.group == "back" && c.program) {
            let s = seenCall(st, session: c)
            let mine = calls.filter { $0["projectId"] as? String == c.project && $0["surfaceId"] as? String == c.surfaceId }
            let need = c.group == "draft" ? "nd.needSend" : "nd.needAnswer"
            out.append(NDWait(key: s.mac, project: c.projectName, pid: c.project, need: t(need), at: s.at, data: [c.raw, raw(c.work.flatMap { st.work($0) }), mine], ids: [c.key, c.work ?? ""],
                              chat: c.group == "draft" || c.program ? nil : c.key, seen: s) { [unowned self] in c.group == "back" ? self.backCard(st, c) : c.group == "draft" ? self.draftCard(st, c) : self.chatCard(st, c) })
        }
        for w in ws where w.state == "ready" {
            out.append(NDWait(key: "work:\(w.id)", project: w.projectName, pid: w.project, need: t("nd.needCheck"), at: w.raw["readyAt"] as? String ?? (w.raw["plan"] as? [String: Any])?["lastAt"] as? String ?? w.activeAt,
                              data: [w.raw, Notices.shared.finishedWords(w.id) != nil], ids: [w.id], chat: nil, seen: nil) { [unowned self] in self.ndResult(st, w) })
        }
        if let w = DeskView.restartCall(st), let c = DeskView.restartState(st) {
            out.append(NDWait(key: DeskView.restartKey, project: t("nd.restartName"), pid: "", need: t("nd.needRestart"), at: c["restartedAt"] as? String, data: [c, w], ids: [DeskView.restartKey], chat: nil, seen: nil) { [unowned self] in self.restartCallCard(st, c, w) })
        }
        // The places: what was here keeps its own; what came goes after, the longest waiting first, one with no time last.
        let byKey = Dictionary(out.map { ($0.key, $0) }, uniquingKeysWith: { a, _ in a })
        let first = nd.order.isEmpty
        let new = out.filter { !nd.order.contains($0.key) }.enumerated().sorted { a, b in
            switch (When.date(a.element.at), When.date(b.element.at)) {
            case let (x?, y?): return x != y ? x < y : a.offset < b.offset
            case (.some, nil): return true
            case (nil, .some): return false
            default: return a.offset < b.offset
            }
        }.map(\.element.key)
        var placed: Set<String> = []
        nd.order = (nd.order.filter { byKey[$0] != nil } + new).filter { placed.insert($0).inserted }
        if !first { nd.fresh.formUnion(new) }
        nd.fresh = nd.fresh.filter { byKey[$0] != nil }
        return nd.order.compactMap { byKey[$0] }
    }

    /// Its question is at the end of the conversation open in the middle: shown there and nowhere else.
    func ndInChat(_ w: NDWait) -> Bool {
        guard detailShown else { return false }
        if ndTalkOwns(w) { return true }
        if let c = selectedCall, w.key == "call:\(c)" || w.key == c { return true }
        if w.key == selected.map({ "work:\($0)" }) { return true }
        guard let k = selectedSession, panelTab == .chat, w.chat == k else { return false }
        return true
    }

    /// The conversation open in the middle waits on the person: its question at its end, or a call open alone there.
    func ndAsksHere(_ st: HubState) -> String? {
        guard ndHere, detailShown else { return nil }
        if let c = selectedCall { return c }
        if selected == nil, selectedSession == nil, let id = nd.talks.open, let r = ndTalkRow(st, id) { return ndTalkWait(r, ndWaits(st, shown(st, nil), DeskView.openCalls(st), st.deskSessions)) != nil ? "talk:\(id)" : nil }
        guard selected == nil, panelTab == .chat, let k = selectedSession, let x = anySession(st, k) else { return nil }
        if x.group == "calls" { return k }
        if DeskView.openCalls(st).contains(where: { !DeskView.ndNote($0) && $0["projectId"] as? String == x.project && $0["surfaceId"] as? String == x.surfaceId }) { return k }
        return st.works.contains { w in w.gate != nil && w.project == x.project && w.liveSessions.contains { $0["surfaceId"] as? String == x.surfaceId } } ? k : nil
    }
    /// Its question folded to a line: one at the right is open in its stead.
    func ndAsksFolded(_ st: HubState) -> Bool {
        guard let k = ndAsksHere(st), let a = nd.aside, a.chat == k else { return false }
        return ndWaits(st, shown(st, nil), DeskView.openCalls(st), st.deskSessions).contains { $0.key == a.key && !ndInChat($0) }
    }
    /// That line: a press opens the question again and folds the one at the right.
    func ndAsksLine() -> NSView {
        let p = ndLine([DeskMark("ask", "tx2", size: 16), yields(ND.text(t("nd.waitsYours"), "tx2")), Icon("down", "tx2", size: 12)], key: "nd:asksHere", height: 48, fill: "nd-field", a11y: t("nd.waitsYours")) { [weak self] in
            guard let self else { return }
            self.log.append("question here again")
            self.nd.aside = nil
            self.ndAgain()
        }
        p.setAccessibilityExpanded(false)
        return p
    }

    /// The column at the right, top to bottom.
    func ndRight(_ st: HubState, _ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession]) -> [NSView] {
        let waits = ndWaits(st, ws, calls, ds)
        nd.shown = waits
        let here = waits.filter { !ndInChat($0) }
        // The one open: the one pressed while it waits, else the one that waited longest; it stays open until it goes.
        // With the question of the conversation in the middle open, all of them are lines, until one is pressed.
        let asks = ndAsksHere(st)
        if nd.aside != nil, nd.aside?.chat != asks || !here.contains(where: { $0.key == nd.aside?.key }) { nd.aside = nil }
        if asks != nil { nd.open = nd.aside?.key }
        else if nd.open == nil || !here.contains(where: { $0.key == nd.open }) { nd.open = here.first?.key }
        seenCalls = [:]
        var out: [NSView] = []
        let gap: CGFloat = ndRail ? 4 : 8
        let n = here.isEmpty ? nil : here.count
        // One is in the conversation in the middle: these are the others.
        let also = n != nil && here.count < waits.count
        out.append(part("nd:waitHead", "\(n ?? 0)|\(also)") { ND.slot(ndHead(t(also ? "nd.alsoWaiting" : "nd.waiting"), n), 48) })
        out.append(ND.space(ndRail ? 8 : 16))
        // What was just answered here, with its Undo while it lasts; the sessions coming back after a restart.
        var said = ndAnswered(st)
        if DeskView.restartCall(st) == nil, let w = DeskView.restartAnswered(st), let c = DeskView.restartState(st) {
            said.insert(part("restart:line", DeskView.sigOf([c, w]) + partCtx([DeskView.restartKey])) { restartLine(c, w) }, at: 0)
        }
        for v in said { out.append(v); out.append(ND.space(gap)) }
        if here.isEmpty {
            // With a plan in the conversation, its phone is for later: the line alone (A3d).
            let quiet = nd.talks.open != nil && nd.talks.one?["plan"] is [String: Any]
            out.append(part("nd:waitNone", "\(waits.isEmpty)|\(quiet)") {
                if !waits.isEmpty { return ndEmpty(t("nd.nothingElse"), "") }
                if quiet { return ndEmpty(t("nd.nothingYet"), t("nd.waitEmptyShort")) }
                let phone = ndLink(t("nd.connectPhone"), key: "nd:phone") { [weak self] in self?.log.append("nd phone"); self?.host?.phone() }
                return ndEmpty(t("nd.nothingYet"), t("nd.waitEmpty"), under: hstack([Icon("phone", "link", size: 16), phone, spring()], spacing: 8))
            })
        }
        callOrder = here.map { ($0.key, When.date($0.at)) }
        for (i, w) in here.enumerated() {
            if i > 0 { out.append(ND.space(gap)) }
            if let s = w.seen { seenCalls[w.key] = s }
            if w.key == nd.open {
                let ids = w.ids + [w.key]
                out.append(w.data.map { part("card:\(w.key)", DeskView.sigOf($0) + partCtx(ids), w.card) } ?? w.card())
            } else {
                out.append(part("nd:line:\(w.key)", DeskView.sigOf([w.project, w.need, ND.waited(w.at)]) + partCtx([])) { ndWaitLine(w) })
            }
        }
        // A plan written, not started: the person's whenever they like.
        let talks = ndTalkPlans(st)
        let plans = ws.filter { DeskView.unstarted($0) && $0.id != selected && ndTalkOf(st, work: $0.id) == nil }.sorted { (When.date($0.startedAt ?? $0.raw["createdAt"] as? String) ?? .distantPast) < (When.date($1.startedAt ?? $1.raw["createdAt"] as? String) ?? .distantPast) }
        if !plans.isEmpty || !talks.isEmpty {
            out.append(ND.space(ndRail ? 12 : 16))
            out.append(part("nd:readyHead", "") { hstack([ND.text(t("nd.readyToStart"), "tx2"), spring()], spacing: 0) })
            out.append(ND.space(8))
            for (i, r) in talks.enumerated() {
                let id = r["id"] as? String ?? "", name = DeskView.ndTalkProject(r), at = r["since"] as? String
                if i > 0 { out.append(ND.space(gap)) }
                out.append(part("nd:planTalk:\(id)", DeskView.sigOf([name, r["title"] ?? "", ND.waited(at)]) + partCtx([])) {
                    ndLine([ND.fix(ND.strong(name)), yields(ND.text(t("nd.readPlan"), "tx2")), ND.fix(ND.small(ND.waited(at))), Icon("chevron", "tx3", size: 12)], key: "plan:\(id)", height: ndRail ? 36 : 40, fill: "sheet",
                           a11y: [name, t("nd.readPlan"), r["title"] as? String ?? ""].joined(separator: ", ")) { [weak self] in self?.ndOpenTalk(id) }
                })
            }
            for (i, w) in plans.enumerated() {
                if i > 0 || !talks.isEmpty { out.append(ND.space(gap)) }
                let at = w.startedAt ?? w.raw["createdAt"] as? String
                out.append(part("nd:plan:\(w.id)", DeskView.sigOf([w.projectName, w.title, ND.waited(at)]) + partCtx([])) {
                    ndLine([ND.fix(ND.strong(w.projectName)), yields(ND.text(t("nd.readPlan"), "tx2")), ND.fix(ND.small(ND.waited(at))), Icon("chevron", "tx3", size: 12)], key: "work:\(w.id)", height: ndRail ? 36 : 40, fill: "sheet",
                           a11y: [w.projectName, t("nd.readPlan"), w.title].joined(separator: ", ")) { [weak self] in self?.select(work: w.id) }
                })
            }
        }
        // The open conversation's own: what was decided in it, what is still open.
        let side = ndTalkSide(gap)
        out += side
        // A quiet day: what is done stands here; busy, folded in the middle (ndMain), but for the open conversation.
        if !ndWorks(st, ws, ds) || nd.talks.open != nil {
            out.append(ND.space(24))
            out.append(part("nd:doneHead", "") { ndHead(t("nd.done"), nil) })
            out.append(ND.space(12))
            out += ndDone(ws)
        }
        out += ndNotes(st, calls, gap)
        return out
    }

    /// A line of what waits: whose project, what it needs, how long; a press opens it in its place.
    func ndWaitLine(_ w: NDWait) -> DeskPress {
        ndLine([ND.fix(ND.strong(w.project)), yields(ND.text(w.need, "tx2")), ND.fix(ND.small(ND.waited(w.at))), Icon("chevron", "tx3", size: 12)], key: "line:\(w.key)", height: ndRail ? 36 : 40, fill: "sheet",
               a11y: [w.project, w.need, ND.waited(w.at)].joined(separator: ", ")) { [weak self] in
            guard let self else { return }
            self.log.append("wait open \(w.key)")
            self.nd.open = w.key
            if let st = self.current, let c = self.ndAsksHere(st) {
                // A call open alone in the middle goes back to its line; a conversation stays, its question folded.
                if self.selectedCall != nil { self.workChosen(nil) } else { self.nd.aside = (c, w.key) }
            }
            self.nd.fresh.remove(w.key)
            self.nd.reveal = w.key
            self.ndAgain()
        }
    }

    /// The band's words: what the agent did that waits for the person.
    static func ndBand(_ h: CallHead) -> String {
        // What stopped it, in its own words ("Claude Code is signed out").
        if let s = h.said, h.mark != "shield", h.mark != "restart", !s.hasSuffix(" asks") { return s }
        switch h.kind {
        case "pdesk.kindApprove": return t("nd.bandCommand")
        case "desk.backToYou": return t("nd.bandReplied")
        case "pdesk.kindDraft": return t("nd.bandDraft")
        case "pdesk.kindHand", "pdesk.kindUnproven": return t("nd.bandCheck")
        case "pdesk.kindFailed": return t("nd.bandFailed")
        case "restart.callKind": return t("nd.bandRestart")
        default: return t(h.mark == "shield" ? "nd.bandCommand" : "nd.bandQuestion")
        }
    }

    /// The frame of every card that asks (A7): the band in the asking colour with how long it waited, the project and
    /// the task it is for, then what it asks and its answers. At the end of its own conversation, without the project,
    /// the task and the wait, all said over it.
    func ndShell(_ h: CallHead, _ body: [NSView?], key: String, press: @escaping () -> Void) -> NSView {
        let inChat = drawingPanel
        let row = hstack([DeskMark(["ask", "pick", "gate"].contains(h.mark) ? "ask" : h.mark, "you", size: 17), yields(ND.strong(DeskView.ndBand(h), "you")), inChat ? nil : ND.fix(ND.small(ND.waited(h.at)))], spacing: 8,
                         insets: NSEdgeInsets(top: 0, left: 16, bottom: 0, right: 16))
        let band = boxed(row, fill: "you-t", radius: 0, insets: NSEdgeInsetsZero)
        row.heightAnchor.constraint(equalToConstant: 36).isActive = true
        var head: [NSView?] = []
        if !inChat {
            head.append(hstack([h.machine.map { hstack([ND.strong(h.project), DK.machineTag($0, kind: h.machineKind, away: h.away)], spacing: 8) } ?? (h.project.count > 40 ? DeskView.accText(h.project, 14, "tx", .semibold) as NSView : ND.strong(h.project)), spring(), Icon("chevron", "tx3", size: 12)], spacing: 8))
            if let tt = DK.ownTitle(h.project, h.title) { head.append(yields(ND.text(tt, "tx2"), fill: false)) }
        }
        if let a = h.away { head.append(hstack([Icon(a.mark, a.tint, size: 12), yields(ND.small(DK.awayHead(a), a.tint)), spring()], spacing: 4)) }
        let items = body.compactMap { $0 }
        let top = head.isEmpty ? nil : vstack(head, spacing: 1)
        let inner = vstack([top] + items, spacing: 12, insets: NSEdgeInsets(top: 16, left: 16, bottom: 16, right: 16))
        if let top { inner.setCustomSpacing(8, after: top) }
        // The person's own words sit with the answers, 8 under them.
        for (a, b) in zip(items, items.dropFirst()) where (a as? DeskKeyGrid)?.items.first is DeskKeyRow && (b as? DeskSayBox)?.own == true { inner.setCustomSpacing(8, after: a) }
        let bad = failureBand(key)
        if bad != nil { rows["band:\(key)"] = DeskPress() }
        let col = vstack([band, inner, bad], spacing: 0)
        let p = ndOpens(col, key: inChat ? "panel:\(key)" : key, ring: bad != nil ? "bad" : "nd-you-l", insets: NSEdgeInsetsZero, hover: inChat ? "sheet" : "card",
                        a11y: [DeskView.ndBand(h), h.project, h.title ?? ""].filter { !$0.isEmpty }.joined(separator: ", ")) { [weak self] in self?.seenTouched(key); press() }
        p.key = key
        p.opens = !inChat
        p.layer?.masksToBounds = true
        p.setAccessibilityElement(false)
        return p
    }

    /// A task's conversation, else what there is to read of it: what its card opens.
    func ndOpen(work w: HubWork) {
        if let st = current, let id = ndTalkOf(st, work: w.id)?["id"] as? String { ndOpenTalk(id); return }
        if let st = current, let k = workChatKey(st, w) { log.append("open \(w.id) on \(k)"); openChat(k) } else { select(work: w.id) }
    }

    /// A finished task to check: what it came to, what it was to come to with what proves it, its steps, Accept.
    func ndResult(_ st: HubState, _ w: HubWork) -> NSView {
        let open = accOpen.contains(w.id)
        var items: [NSView?] = []
        if let r = w.result, let title = r["title"] as? String {
            items.append(DeskView.question(title))
            if let l = r["line"] as? String, !l.isEmpty { items.append(DeskView.note(l, 14)) }
        } else { items.append(DeskView.question(t("nd.isItRight"))) ; if let o = w.outcome, !o.isEmpty { items.append(DeskView.note(o, 14)) } }
        if w.checks.contains(where: { $0["frozen"] as? Bool ?? true }) { items.append(ndChecks(w, open: open)) }
        if !w.steps.isEmpty {
            items.append(ndSteps(w, open: open))
        }
        if !w.steps.isEmpty || !frozenChecks(w).isEmpty {
            items.append(hstack([ndLink(t(open ? "nd.hideChecked" : "nd.seeChecked"), key: "accOpen:\(w.id)") { [weak self] in self?.toggleAcc(w.id) }, Icon(open ? "up" : "down", "link", size: 12), spring()], spacing: 4))
        }
        items.append(runsIn(w).map { DeskView.accText($0, 12, "tx2") })
        items.append(refusedWords(w, ["accept"]).map { DeskView.accText($0, 12, "bad") })
        if let wo = w.waitsOn { items.append(DeskView.note(t("nd.waitsFor", ["what": wo.title]), 12)) }
        let ok = acceptButton(w)
        items.append(hstack([ok, spring()], spacing: 8))
        if !DeskView.canAccept(w) { items.append(DeskView.note(DeskView.notYet(w), 12)) }
        let at = w.raw["readyAt"] as? String ?? (w.raw["plan"] as? [String: Any])?["lastAt"] as? String ?? w.activeAt
        var h = CallHead(kind: "nd.finished", mark: "check", work: w, alone: false, at: at, project: w.projectName, title: w.title)
        h.said = t("nd.bandFinished")
        return ndShell(h, items, key: "work:\(w.id)") { [weak self] in self?.ndOpen(work: w) }
    }

    /// What was checked: a line each, a tick and its words; what is not proven says how it stands. Its pictures as
    /// pictures. Opened: how each was checked and by whom. A press on a line opens its proof whole.
    func ndChecks(_ w: HubWork, open: Bool) -> NSView {
        var list: [NSView?] = []
        for (i, c) in frozenChecks(w).enumerated() {
            let lk = DeskProof.look(c), key = c["key"] as? String ?? "", text = c["text"] as? String ?? ""
            let ok = lk.state == "proven"
            let mark: NSView = lk.state == "checking" ? DeskSpin() : ok ? Icon("check", "ok", size: 14) : lk.state == "failed" ? Icon("close", "bad", size: 14) : DK.dot("tx3", 8)
            var col: [NSView?] = [DeskView.accText(DeskView.nbsp(text), 14, lk.state == "dropped" ? "tx3" : "tx", .regular)]
            if !ok { col.append(ND.small(t("nd.check.\(lk.state)"), lk.state == "failed" ? "bad" : "tx2")) }
            if let p = lk.pictures {
                col.append(hstack((0..<min(p.n, 3)).map { n -> NSView in
                    let th = DeskThumb(height: 72, maxWidth: 112, ring: "sheet-ring", ringWidth: 1)
                    let u = "/api/works/proof/picture?id=\(p.id)&n=\(n)"
                    if let img = host?.hub.picture(u, { [weak th] img in if let img { th?.image = img } else { th?.failed = true } }) { th.image = img }
                    th.onPress = { [weak self, weak th] in if let img = th?.image { self?.showPicture(img, whole: u) } }
                    th.setAccessibilityLabel(text)
                    return th
                } + [spring()], spacing: 8))
            }
            if open {
                var how: [String] = [t("nd.how.\((c["proof"] as? [String: Any])?["kind"] as? String ?? "none")")]
                if let ts = lk.tests { how.append(ts.after == 0 ? t("nd.testsPass") : t(ts.after == 1 ? "nd.testFails" : "nd.testsFail", ["n": "\(ts.after)"])) }
                else if let n = (c["proof"] as? [String: Any])?["number"] as? [String: Any] { how.append(DeskProof.value(n)) }
                if let at = (c["proof"] as? [String: Any])?["at"] as? String { how.append(When.clock(at)) }
                col.append(DeskView.accText(how.filter { !$0.isEmpty }.joined(separator: ", "), 12, "tx2"))
                for l in (c["proofs"] as? [[String: Any]] ?? []).compactMap({ $0["text"] as? String }) where !l.isEmpty { col.append(DeskView.accText(DeskView.nbsp(l), 12, "tx2")) }
            }
            let row = hstack([vstack([mark], spacing: 0, insets: NSEdgeInsets(top: 2, left: 0, bottom: 0, right: 0)), vstack(col, spacing: 4), spring(), Icon("chevron", "tx3", size: 12)], spacing: 12)
            row.alignment = .top
            let p = ndOpens(row, key: "proof:\(w.id):\(i)", fill: "card2", ring: nil, radius: 10, insets: NSEdgeInsets(top: 8, left: 12, bottom: 8, right: 12), hover: "nd-tile", a11y: [text, DeskProof.stateWord(lk.state)].joined(separator: ", ")) { [weak self] in self?.openProof(w, key) }
            list.append(p)
        }
        if open, let by = proofByLine(w) { list.append(by) }
        return vstack(list, spacing: 4)
    }

    /// What was checked today, one line each; a press opens what it came to.
    func ndDone(_ ws: [HubWork]) -> [NSView] {
        let acc = ws.filter { $0.state == "accepted" }
        if acc.isEmpty { return {
            // Some were, before today: each project's page has them.
            let before = current?.works.contains { $0.state == "accepted" } == true
            return [part("nd:doneNone", "\(before)") { ndEmpty(t(before ? "nd.doneNotToday" : "nd.nothingYet"), t(before ? "nd.doneBefore" : "nd.doneEmpty")) }]
        }() }
        return [part("nd:done", DeskView.sigOf(acc.map(\.raw)) + partCtx(acc.map(\.id))) {
            var list: [NSView?] = []
            for (i, w) in acc.enumerated() {
                if i > 0 { list.append(ND.rule()) }
                let name = vstack([yields(ND.text(w.title)), yields(ND.small([w.projectName, When.clock(w.acceptedAt)].filter { !$0.isEmpty }.joined(separator: "  ")))], spacing: 1)
                let undo: NSView? = w.autoDone && accOpen.contains(w.id) ? doneLine(w) : nil
                let p = ndOpens(vstack([hstack([Icon("check", "tx2", size: 14), name, spring(), Icon("chevron", "tx3", size: 12)], spacing: 12), undo], spacing: 8), key: w.autoDone ? "work:\(w.id)" : "accepted:\(w.id)", fill: nil, ring: nil, radius: 0,
                                insets: NSEdgeInsets(top: 8, left: 16, bottom: 8, right: 16), a11y: "\(w.title), \(w.projectName)") { [weak self] in self?.select(work: w.id) }
                list.append(p)
            }
            let b = boxed(vstack(list, spacing: 0), fill: "sheet", ring: "sheet-ring", radius: 14, insets: NSEdgeInsetsZero)
            b.layer?.masksToBounds = true
            return b
        }]
    }

    /// A link in the text's size.
    func ndLink(_ s: String, key: String, _ run: @escaping () -> Void) -> RButton {
        let b = RButton(s, .link, run: run).sizedText(14)
        b.titleWeight = .semibold
        buttons[key] = b
        return b
    }

    // MARK: in sight

    /// After a build: the one just opened in sight; what came under the window's foot said by a button that goes to it.
    func ndAfterBuild() {
        let sc = nd.wait
        if let k = nd.reveal, let v = rows[k], let doc = sc.documentView, v.isDescendant(of: doc) {
            nd.reveal = nil
            let f = v.convert(v.bounds, to: doc), vis = sc.documentVisibleRect
            if f.minY < vis.minY || f.maxY > vis.maxY {
                let y = f.height > vis.height || f.minY < vis.minY ? f.minY - 16 : f.maxY - vis.height + 24
                sc.contentView.scroll(to: NSPoint(x: 0, y: max(0, min(y, doc.frame.height - vis.height))))
                sc.reflectScrolledClipView(sc.contentView)
            }
        }
        ndMorePlace()
    }

    /// The ones that came and are under the window's foot, never looked at.
    var ndBelow: [String] {
        let sc = nd.wait
        guard let doc = sc.documentView else { return [] }
        let vis = sc.documentVisibleRect
        return nd.order.filter { k in
            guard nd.fresh.contains(k), let v = rows["line:\(k)"] ?? rows[k], v.isDescendant(of: doc) else { return false }
            let f = v.convert(v.bounds, to: doc)
            if f.midY < vis.maxY { nd.fresh.remove(k); return false }
            return true
        }
    }

    func ndMorePlace() {
        let m = nd.more
        if m.superview == nil {
            m.translatesAutoresizingMaskIntoConstraints = true
            addSubview(m)
            nd.wait.contentView.postsBoundsChangedNotifications = true
            NotificationCenter.default.addObserver(forName: NSView.boundsDidChangeNotification, object: nd.wait.contentView, queue: .main) { [weak self] _ in self?.ndMorePlace() }
        }
        let below = ndHere ? ndBelow : []
        guard let k = below.first else { m.isHidden = true; return }
        let words = t(below.count == 1 ? "nd.oneBelow" : "nd.nBelow", ["n": "\(below.count)"])
        m.subviews.forEach { $0.removeFromSuperview() }
        let l = hstack([ND.fix(ND.strong(words)), Icon("down", "tx2", size: 12)], spacing: 8)
        m.addSubview(l)
        let w = ceil(l.fittingSize.width) + 32, f = nd.wait.frame
        m.frame = NSRect(x: f.midX - w / 2, y: f.maxY - 48, width: w, height: 32)
        NSLayoutConstraint.activate([l.centerXAnchor.constraint(equalTo: m.centerXAnchor), l.centerYAnchor.constraint(equalTo: m.centerYAnchor)])
        m.setAccessibilityLabel(words)
        m.onPress = { [weak self] in
            guard let self, let v = self.rows["line:\(k)"] ?? self.rows[k] else { return }
            self.nd.fresh.subtract(below)
            v.scrollToVisible(v.bounds.insetBy(dx: 0, dy: -24))
            self.ndMorePlace()
        }
        rows["nd:below"] = m
        m.isHidden = false
    }

    /// An agent that only answered, and nobody has read it yet: the sidebar says so, never in orange, never counted.
    func ndNews(_ st: HubState, _ x: HubDeskSession) -> Bool {
        guard x.group == "back", !x.program, !(ndHere && detailShown && selectedSession == x.key) else { return false }
        let s = seenCall(st, session: x)
        return (st.raw["deskSeen"] as? [String: Any])?[s.key] as? String != s.mark && seenSent[s.key] != s.mark
    }
    /// The same of a conversation of Ravenry's: its answer, or what its work said as it stopped.
    func ndNews(_ st: HubState, talk r: [String: Any]) -> Bool {
        guard let id = r["id"] as? String, id != nd.talks.open else { return false }
        if r["unread"] as? Bool == true { return seenSent["talk:\(id)"] != r["at"] as? String }
        guard (r["waiting"] as? [String: Any])?["kind"] as? String == "reply", let sf = r["surfaceId"] as? String, let x = st.deskSessions.first(where: { $0.key == "\(talkPid(r))/\(sf)" }) else { return false }
        return ndNews(st, x)
    }
    /// The conversation open in the middle is being read: told seen, here and on the phone.
    private func ndReadHere(_ st: HubState) {
        var key = panelTab == .chat ? selectedSession : nil
        if selected == nil, selectedSession == nil, selectedCall == nil, let id = nd.talks.open, let r = ndTalkRow(st, id) {
            if r["unread"] as? Bool == true, let at = r["at"] as? String, seenSent["talk:\(id)"] != at {
                seenSent["talk:\(id)"] = at
                log.append("read talk:\(id)")
                host?.hub.postSeen(["key": "talk:\(id)", "mark": at, "device": "mac"]) { [weak self] code in
                    // Not taken (the hub is away): told again in a while, not at every look.
                    if code != 200 { DispatchQueue.main.asyncAfter(deadline: .now() + 10) { if self?.seenSent["talk:\(id)"] == at { self?.seenSent["talk:\(id)"] = nil } } }
                }
            }
            key = (r["surfaceId"] as? String).map { "\(talkPid(r))/\($0)" }
        }
        guard let k = key, let x = st.deskSessions.first(where: { $0.key == k }), x.group == "back", !x.program else { return }
        let s = seenCall(st, session: x)
        if (st.raw["deskSeen"] as? [String: Any])?[s.key] as? String != s.mark, seenSent[s.key] != s.mark { seenNow(s) }
    }

    /// The open card looked at for a second is told seen, as on the Desk before (the phone stops ringing for it).
    func ndSeenTick(now: Date) {
        if detailShown, let st = current { ndReadHere(st) }
        guard let k = nd.open, let s = seenCalls[k], let doc = nd.wait.documentView, let v = rows[k], v.window != nil, v.isDescendant(of: doc), !seenHeld.contains(s.key) else { return }
        let f = v.convert(v.bounds, to: doc), i = f.intersection(nd.wait.documentVisibleRect)
        guard !i.isNull, i.height >= DeskView.seenMost * min(f.height, nd.wait.documentVisibleRect.height) else { seenDwell[k] = nil; return }
        if let t0 = seenDwell[k] { if now.timeIntervalSince(t0) >= DeskView.seenMs { seenDwell[k] = nil; seenNow(s) } } else { seenDwell[k] = now }
    }
}
