// The middle of the new Desk (the pictures A2, A7, A8): the box first, then only what works, each with its step and the
// last thing it did, then Pick up where you left off and Done, folded while something works. With a conversation open
// (A5) the box stays over it, one line high, and the past conversations fold under it.

import AppKit

extension DeskView {
    /// Something works: a task under way, one being checked, one waiting on someone else.
    func ndWorks(_ st: HubState, _ ws: [HubWork], _ ds: [HubDeskSession]) -> Bool {
        !ndMoving(st, ws).isEmpty || ds.contains { $0.group == "moving" && !$0.inWork } || ws.contains { $0.checking || $0.sentBack } || !ndTalkWorking(st).isEmpty
    }

    /// A task under way that nothing works on now: under Pick up where you left off, never under Working.
    private func rests(_ w: HubWork) -> Bool { !w.working && w.state == "moving" && w.liveSessions.isEmpty && !w.checking && !w.sentBack && w.waitsOn == nil && w.raw["stream"] as? [String: Any] == nil }
    func ndMoving(_ st: HubState, _ ws: [HubWork]) -> [HubWork] { DeskView.plans(st, ws).filter { !rests($0) } }
    func ndResting(_ st: HubState, _ ws: [HubWork]) -> [HubWork] { DeskView.plans(st, ws).filter(rests) + DeskView.plans(st, ws, ["idle", "stale"]) }

    func ndMain(_ st: HubState, _ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession]) -> [NSView] {
        ndFetchPast()
        ndTalkHome()
        nd.wait.set(ndRight(st, ws, calls, ds), layout: false)
        pinHeads = []
        let waits = nd.shown, works = ndWorks(st, ws, ds)
        nd.foot.subviews.forEach { $0.removeFromSuperview() }
        defer { nd.boxFull = !detailShown && (nd.boxOpen || (waits.isEmpty && !works)) }
        // The box: whole while nothing else asks for the room, else one line that a press opens.
        let full = !detailShown && (nd.boxOpen || (waits.isEmpty && !works))
        if detailShown {
            let f = ndUnder(st)
            f.translatesAutoresizingMaskIntoConstraints = true
            nd.foot.addSubview(f)
            return [part("nd:boxLine", "\(ndRail)") { ndBoxLine() }]
        }
        // It has the keyboard as it appears, unless words are being typed elsewhere.
        if full, !nd.boxFull, !Typing.now, !(window?.firstResponder is NSText) { wantFocus = "nd:box" }
        var out: [NSView] = full ? ndBox(st) : [part("nd:boxLine", "\(ndRail)") { ndBoxLine() }]
        let gap: CGFloat = ndRail ? 8 : 12
        if works || !waits.isEmpty {
            out.append(ND.space(full ? 24 : ndRail ? 8 : 16))
            let cards = ndWorking(st, ws, ds, calm: !waits.isEmpty)
            out.append(part("nd:workHead", "\(cards.count)") { ndHead(t("nd.working"), cards.isEmpty ? nil : cards.count) })
            out.append(ND.space(ndRail ? 8 : 12))
            if cards.isEmpty {
                let n = waits.count
                out.append(part("nd:workNone", "\(n)") { ndEmpty(t("nd.nothingNow"), t(n == 1 ? "nd.oneWaits" : "nd.nWait", ["n": ND.number(n)])) })
            }
            for (i, c) in cards.enumerated() { if i > 0 { out.append(ND.space(gap)) }; out.append(c) }
        }
        let others = ndOthers(st)
        if !others.isEmpty { out.append(ND.space(works || !waits.isEmpty ? gap : 24)) }
        for (i, v) in others.enumerated() { if i > 0 { out.append(ND.space(8)) }; out.append(v) }
        let past = ndPastRows(st)
        let all = nd.past.count(shown: past.count)
        let folded = works || (full && nd.talks.options)
        let fresh = past.filter { $0["stopped"] as? String == t("nd.isAnswered") }.count
        if folded {
            // Folded to their counts under what works, or under the box's options.
            out.append(ND.space(ndRail ? 8 : 16))
            out.append(part("nd:pastFold", "\(all)|\(nd.pastOpen)|\(nd.past.ready)|\(fresh)") {
                ndFold("nd:past", t("nd.pickUp"), ndPastCount(all) + (fresh > 0 ? ", \(t("nd.nAnswered", ["n": "\(fresh)"]))" : ""), open: nd.pastOpen) { [weak self] in
                    guard let self else { return }
                    self.nd.pastOpen.toggle(); self.nd.reveal = nil
                    self.log.append("past \(self.nd.pastOpen ? "open" : "folded")")
                    self.ndAgain()
                }
            })
            if nd.pastOpen { out.append(ND.space(8)); out += ndPastList(st, past, most: nd.pastAll ? .max : 5, calm: !waits.isEmpty) }
            if works {
            out.append(ND.space(ndRail ? 8 : 16))
            let done = ws.filter { $0.state == "accepted" }.count
            out.append(part("nd:doneFold", "\(done)|\(nd.doneOpen)") {
                ndFold("nd:doneFold", t("nd.done"), done == 0 ? t("nd.doneNone") : t(done == 1 ? "nd.doneOne" : "nd.doneN", ["n": "\(done)"]), open: nd.doneOpen) { [weak self] in
                    guard let self else { return }
                    self.nd.doneOpen.toggle()
                    self.log.append("done \(self.nd.doneOpen ? "open" : "folded")")
                    self.ndAgain()
                }
            })
            if nd.doneOpen { out.append(ND.space(8)); out += ndDone(ws) }
            }
        } else {
            out.append(ND.space(24))
            let most = nd.pastAll ? Int.max : waits.isEmpty ? 5 : 3
            out.append(part("nd:pastHead", "\(all)|\(most)|\(waits.isEmpty)|\(past.count)") {
                let see: RButton? = all > min(most, past.count) || nd.pastAll ? ndLink(nd.pastAll ? t("nd.seeFewer") : t("nd.seeAll", ["n": "\(all)"]), key: "nd:seeAll") { [weak self] in
                    guard let self else { return }
                    self.nd.pastAll.toggle()
                    self.log.append("past \(self.nd.pastAll ? "all" : "few")")
                    self.ndAgain()
                } : nil
                if !waits.isEmpty { see?.titleColor = "tx2" }
                return ndHead(t("nd.pickUp"), nil, right: see)
            })
            out.append(ND.space(12))
            out += ndPastList(st, past, most: most, calm: !waits.isEmpty)
        }
        return out
    }

    /// Under an open conversation: that it is the same one, and the past list folded.
    private func ndUnder(_ st: HubState) -> NSView {
        let chatOpen = (selectedSession != nil && panelTab == .chat) || nd.pastShown != nil
        let n = nd.past.count(shown: ndPastRows(st).count)
        let fold = ndFold("nd:past", t("nd.pickUp"), ndPastCount(n), open: false) { [weak self] in
            guard let self else { return }
            self.nd.pastOpen = true
            self.log.append("past open, conversation closed")
            self.ndClose()
        }
        return vstack([chatOpen ? ND.small(t("nd.same")) : nil, fold], spacing: 16)
    }

    /// The conversation or the task open in the middle closes: the Desk as it was.
    func ndClose() {
        nd.pastShown = nil
        nd.talks.open = nil; nd.talks.one = nil; nd.talks.card = nil
        nd.chat?.active = false
        select(work: nil)
    }

    // MARK: the box

    /// The box while something else has the room: one line, a press opens it whole.
    func ndBoxLine() -> NSView {
        let p = ndLine([ND.text(t("nd.boxElse"), "tx2"), spring(), ND.fix(ND.small(t("nd.boxNew")))], key: "nd:box", height: 48, fill: "sheet", a11y: "\(t("nd.boxElse")) \(t("nd.boxNew"))") { [weak self] in self?.ndOpenBox() }
        p.ring = "nd-boxring"; p.ringWidth = 1.5
        return p
    }

    func ndOpenBox() {
        log.append("box open")
        nd.boxOpen = true
        nd.pastShown = nil
        nd.talks.open = nil; nd.talks.one = nil; nd.talks.card = nil
        workChosen(nil)
        wantFocus = "nd:box"
        column.contentView.scroll(to: .zero)
        update(current)
    }

    /// The box whole (A2): the question over it, the words, the projects as buttons, Send.
    private func ndBox(_ st: HubState) -> [NSView] {
        let names = ndBoxProjects(st), picked = ndBoxPicked(st)
        let sig = DeskView.sigOf([names.map { [$0.id, $0.name] }, picked ?? "", nd.boxNone, nd.boxOpen, ndRail, "\(draftGen["nd:box"] ?? 0)", ndOptionsSig(), (DeskAttach.picks["nd:box"] ?? []).map(\.id)])
        let box = part("nd:box", sig) { () -> NSView in
            let f = DeskWrapField(t("nd.boxPh"), value: drafts["nd:box"] ?? "")
            f.font = NSFont.systemFont(ofSize: 14)
            f.placeholderAttributedString = NSAttributedString(string: t("nd.boxPh"), attributes: [.font: NSFont.systemFont(ofSize: 14), .foregroundColor: Design.color("tx3")])
            fields["nd:box"] = f
            let send = ndSend("nd:boxSend") { [weak self] in self?.ndSay() }
            let has = { (s: String) in !s.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
            ndLight(send, !nd.talks.busy.contains("box") && (has(f.stringValue) || !(DeskAttach.picks["nd:box"] ?? []).isEmpty))
            f.onChange = { [weak self, weak send] v in
                self?.typed { self?.drafts["nd:box"] = v }
                self?.ndBoxTyped(v)
                if let send { self?.ndLight(send, self?.nd.talks.busy.contains("box") != true && (has(v) || !(DeskAttach.picks["nd:box"] ?? []).isEmpty)) }
            }
            f.onSubmit = { [weak self] _ in self?.ndSay() }
            let room = Flipped()
            room.translatesAutoresizingMaskIntoConstraints = false
            room.addSubview(f)
            NSLayoutConstraint.activate([f.leadingAnchor.constraint(equalTo: room.leadingAnchor, constant: 0), f.trailingAnchor.constraint(equalTo: room.trailingAnchor), f.topAnchor.constraint(equalTo: room.topAnchor),
                                         f.bottomAnchor.constraint(lessThanOrEqualTo: room.bottomAnchor), room.heightAnchor.constraint(greaterThanOrEqualToConstant: nd.talks.options && nd.talks.new ? 18 : 48)])
            DeskAttach.boxes["nd:box"] = DeskPicksPlace(room, f)
            if let strip = picksStrip("nd:box") { DeskAttach.putOver(strip, in: room, field: f) }
            // Up to four, each its button; more of them, the last three used and the rest under More.
            let most = names.count > 4 ? 3 : 4
            var chips: [NSView?] = names.prefix(most).map { p in
                ndChip(p.name, on: picked == p.id, key: "nd:chip:\(p.id)") { [weak self] in self?.ndPickProject(p.id) }
            }
            // One picked from the list past the first three keeps its own button.
            if let id = picked, !names.prefix(most).contains(where: { $0.id == id }), let p = names.first(where: { $0.id == id }) { chips.append(ndChip(p.name, on: true, key: "nd:chip:\(id)") {}) }
            if names.count > most { chips.append(ndChip(t("nd.more"), on: false, icon: "down", key: "nd:more") { [weak self] in self?.ndProjects() }) }
            let new = ndQuiet(t("nd.newProject"), icon: "plus", on: nd.talks.new, key: "nd:boxNew") { [weak self] in self?.ndNewProject() }
            let none = ndQuiet(t("nd.noProject"), icon: nil, on: nd.boxNone && !nd.talks.new, key: "nd:none") { [weak self] in self?.nd.talks.new = false; self?.nd.boxNone = true; self?.nd.boxProject = nil; self?.log.append("box no project"); self?.ndAgain() }
            let row = buttonRow(chips + [new, none], spacing: 8)
            let foot = ndBoxFoot(f, send: send)
            let b = NDFocusBox(fill: "sheet", ring: "nd-boxring", radius: 14)
            b.translatesAutoresizingMaskIntoConstraints = false
            b.ringWidth = 1.5
            b.field = f
            let col = vstack([room, row, ND.rule()] + (nd.talks.options ? [ndBoxOptions(st), ND.rule()] : []) + [foot], spacing: 16)
            b.addSubview(col)
            NSLayoutConstraint.activate([col.leadingAnchor.constraint(equalTo: b.leadingAnchor, constant: 16), col.trailingAnchor.constraint(equalTo: b.trailingAnchor, constant: -16),
                                         col.topAnchor.constraint(equalTo: b.topAnchor, constant: 16), col.bottomAnchor.constraint(equalTo: b.bottomAnchor, constant: -16)])
            let well = DeskDropRow(b)
            well.onItems = { [weak self] items in self?.ndAttach("nd:box", items) }
            return well
        }
        let err = nd.talks.errors["box"]
        return [part("nd:boxTitle", "") { ND.slot(hstack([ND.title(t("nd.boxTitle")), spring()], spacing: 0), 48) }, ND.space(ndRail ? 8 : 16), box, ND.space(8),
                part("nd:boxUnder", err ?? "") { ND.small(err ?? t("nd.boxUnder"), err != nil ? "bad" : "tx2") }]
    }

    /// The projects as the box offers them: the last used first.
    func ndBoxProjects(_ st: HubState) -> [(id: String, name: String, at: String?)] {
        st.projects.map { p in (p.id, p.name, ndProjectAt(st, p.id)) }.enumerated().sorted { a, b in
            let x = When.date(a.element.2) ?? .distantPast, y = When.date(b.element.2) ?? .distantPast
            return x != y ? x > y : a.offset < b.offset
        }.map { ($0.element.0, $0.element.1, $0.element.2) }
    }

    /// The one it is about: the one pressed, else the last used; none once No project is.
    func ndBoxPicked(_ st: HubState) -> String? {
        nd.boxNone || nd.talks.new ? nil : nd.boxProject.flatMap { st.project($0)?.id } ?? ndBoxProjects(st).first?.id
    }

    func ndPickProject(_ id: String) {
        nd.boxNone = false
        nd.talks.new = false
        nd.boxProject = id
        log.append("box project \(nd.boxProject ?? "none")")
        wantFocus = "nd:box"
        ndAgain()
    }

    /// New project, from the box or the sidebar: the box itself, its options open on the new one.
    func ndNewProject() {
        nd.talks.new = true; nd.talks.options = true; nd.boxNone = false
        log.append("box new project")
        if nd.boxFull, ndHere, !detailShown { wantFocus = "nd:box"; ndAgain() } else {
            if framed { host?.unframe() }
            if page != nil || scope != nil || talkShown { show(project: nil) }
            ndOpenBox()
        }
    }

    func ndSend(_ key: String, _ run: @escaping () -> Void) -> RButton {
        let b = RButton(t("nd.send"), .primary, run: run).sizedText(14)
        b.titleWeight = .semibold
        b.heightAnchor.constraint(equalToConstant: 36).isActive = true
        b.widthAnchor.constraint(greaterThanOrEqualToConstant: 66).isActive = true
        buttons[key] = b
        return b
    }
    /// Send grey while there is nothing to send, blue once there is.
    func ndLight(_ b: RButton, _ on: Bool) {
        b.isEnabled = on
        b.solid = on ? nil : "nd-press"
        b.titleColor = on ? nil : "tx3"
    }

    func ndChip(_ s: String, on: Bool, icon: String? = nil, key: String, _ run: @escaping () -> Void) -> DeskPress {
        let p = ndOpens(hstack([ND.fix(ND.strong(s)), icon.map { Icon($0, "tx", size: 12) }], spacing: 8), key: key, fill: on ? "nd-chip" : "card2", ring: on ? "work" : nil, radius: 16,
                        insets: NSEdgeInsets(top: 0, left: 12, bottom: 0, right: 12), hover: on ? "nd-chip" : "nd-tile", a11y: s, run)
        p.ringWidth = 1.5
        p.heightAnchor.constraint(equalToConstant: 32).isActive = true
        p.setAccessibilityRole(.radioButton)
        p.setAccessibilityValue(on)
        p.setContentHuggingPriority(.required, for: .horizontal)
        return p
    }
    func ndQuiet(_ s: String, icon: String?, on: Bool = false, key: String, _ run: @escaping () -> Void) -> DeskPress {
        let p = ndOpens(hstack([icon.map { Icon($0, "tx2", size: 13) }, ND.fix(ND.strong(s, on ? "tx" : "tx2"))], spacing: 4), key: key, fill: on ? "nd-chip" : nil, ring: on ? "work" : nil, radius: 16,
                        insets: NSEdgeInsets(top: 0, left: on ? 12 : 4, bottom: 0, right: on ? 12 : 4), hover: on ? "nd-chip" : "card2", a11y: s, run)
        p.ringWidth = 1.5
        p.heightAnchor.constraint(equalToConstant: 32).isActive = true
        return p
    }

    /// More: every other project, with a search, under its button.
    func ndProjects() {
        guard let st = current, let from = rows["nd:more"] else { return }
        let list = ndBoxProjects(st).dropFirst(3)
        let m = NDMenu(list.map { ($0.id, $0.name, ND.age($0.at)) }) { [weak self] id in self?.nd.boxProject = nil; self?.ndPickProject(id) }
        log.append("box more")
        m.open(in: self, under: from)
    }

    // MARK: what works

    /// Each thing at work as its card, in the Desk's order.
    func ndWorking(_ st: HubState, _ ws: [HubWork], _ ds: [HubDeskSession], calm: Bool) -> [NSView] {
        let moving = ndMoving(st, ws), busyS = ds.filter { $0.group == "moving" && !$0.inWork }
        let merged = DeskView.mergeDriven(moving, busyS)
        var out: [NSView] = []
        for r in ndTalkWorking(st) {
            let id = r["id"] as? String ?? ""
            out.append(part("nd:talk:\(id)", DeskView.sigOf([r, calm]) + partCtx([id], sel: false)) { ndTalkCardRow(r, calm: calm) })
        }
        func work(_ w: HubWork, _ also: [HubWork]?, _ say: String? = nil) {
            let x = workChatKey(st, w).flatMap { anySession(st, $0) }
            out.append(part("nd:work:\(w.id)", DeskView.sigOf([w.raw, x?.raw ?? NSNull(), (also ?? []).map(\.raw), calm, say ?? "", ndTalkOf(st, work: w.id)?["title"] ?? "", x.flatMap { ndBranch(st, $0) } ?? "", x.flatMap { st.find($0.key)?.session.assistant } ?? ""]) + partCtx([w.id, x?.key ?? ""], sel: false)) { ndWorkCard(st, w, x, also: also, calm: calm, say: say) })
        }
        for k in DeskView.workingOrder(merged.rows, busyS) {
            if let w = merged.rows.first(where: { "work:\($0.id)" == k }) { work(w, merged.also[k]) }
            else if let x = busyS.first(where: { "session:\($0.key)" == k }) {
                out.append(part("nd:session:\(x.key)", DeskView.sigOf([x.raw, (merged.also[k] ?? []).map(\.raw), calm, ndBranch(st, x) ?? ""]) + partCtx([x.key], sel: false)) { ndSessionCard(st, x, also: merged.also[k], calm: calm) })
            }
        }
        for w in ws where w.checking { work(w, nil, w.line) }
        for w in ws where w.sentBack { work(w, nil, t("nd.sentBack")) }
        return out
    }

    /// What waits on somebody else: nothing works there, so a quiet line each under what does, never counted.
    private func ndOthers(_ st: HubState) -> [NSView] {
        st.deskWaits.map { d in
            let key = d["key"] as? String, pid = d["project"] as? String ?? "", on = (d["waitingOn"] as? String).flatMap { $0.isEmpty ? nil : $0 }, at = ND.ago(d["since"] as? String)
            return part("nd:waits:\(key ?? pid)", DeskView.sigOf([d, at])) {
                let title = d["title"] as? String ?? pid, words = on.map { t("nd.waitsFor", ["what": $0]) } ?? t("nd.waitsOther")
                return ndLine([yields(ND.strong(title), fill: false), yields(ND.small(words), fill: false), spring(), ND.fix(ND.small(at)), Icon("chevron", "tx3", size: 12)], key: "wait:\(key ?? pid)", height: 48, fill: "sheet", a11y: [title, words, at].joined(separator: ", ")) { [weak self] in
                    guard let self else { return }
                    if let k = key, let x = st.deskSession(k), self.detailsWork(st, x) == nil { self.openChat(k) } else if let wk = d["work"] as? String, let w = st.work(wk) { self.ndOpen(work: w) } else { self.ndFolder(pid, true) }
                }
            }
        }
    }

    /// The branch a conversation works on, when it has its own.
    func ndBranch(_ st: HubState, _ x: HubDeskSession) -> String? {
        let s = st.find(x.key)?.session
        if let b = (s?.raw["worktree"] as? [String: Any])?["branch"] as? String, !b.isEmpty { return b }
        if let b = s?.raw["branch"] as? String, !b.isEmpty { return b }
        guard let id = s?.sessionId else { return nil }
        return (nd.past.rows.first { $0["sessionId"] as? String == id }?["branch"] as? String).flatMap { $0.isEmpty ? nil : $0 }
    }

    private func ndWorkCard(_ st: HubState, _ w: HubWork, _ x: HubDeskSession?, also: [HubWork]?, calm: Bool, say: String?) -> NSView {
        let plan = w.raw["plan"] as? [String: Any], total = (plan?["total"] as? NSNumber)?.intValue ?? 0, cur = (plan?["current"] as? NSNumber)?.intValue ?? 0
        let agent = x.flatMap { st.find($0.key)?.session.assistant } ?? (w.liveSessions.last ?? w.sessions.last)?["assistant"] as? String
        let branch = w.worktreeBranch ?? x.flatMap { ndBranch(st, $0) }
        var did = x.flatMap { ndDid($0, w.title) }, at = x?.nowAt ?? x?.since, extra: [NSView?] = [], line = say ?? w.waitsOn.map { t("nd.waitsFor", ["what": $0.title]) } ?? w.line
        if let s = w.raw["stream"] as? [String: Any] {
            if (s["drive"] as? String) == "terminal" {
                // Taken over in its terminal: it goes on once it is given back.
                line = s["signingIn"] as? Bool == true ? t("desk.signingIn") : t("nd.tookOver")
                did = nil; at = s["since"] as? String
                let back = RButton(t("nd.giveBack"), .normal, small: true) { [weak self] in self?.streamAct(w, "handback") }
                back.isEnabled = !busy.contains("stream:\(w.id)")
                buttons["stream:\(w.id)"] = back
                extra.append(hstack([back, spring()], spacing: 0))
            } else if let e = s["error"] as? String, !e.isEmpty { extra.append(ND.small(e, "bad")) }
            else if let n = s["now"] as? [String: Any] {
                let verb = n["verb"] as? String ?? "", code = n["code"] as? String ?? "", text = n["text"] as? String ?? ""
                did = !verb.isEmpty && !code.isEmpty ? "\(verb) `\(code)`" : text.isEmpty ? did : text
                at = n["at"] as? String ?? at
            }
        }
        if let x { extra += ndExtras(x) }
        if let l = alsoLines(also, inset: 0) { extra.append(l) }
        return ndCard(key: "work:\(w.id)", title: ndTalkOf(st, work: w.id)?["title"] as? String ?? w.title, project: w.projectName, agent: agent, branch: branch, steps: total > 1 ? (total, max(1, cur)) : nil, calm: calm, line: line, did: did, at: at, extra: extra,
                      bg: x.flatMap { x in x.nowBg.map { bgLine($0, x) } }, machine: x?.machine, kind: x?.machineKind, away: x?.away) { [weak self] in self?.ndOpen(work: w) }
    }

    private func ndSessionCard(_ st: HubState, _ x: HubDeskSession, also: [HubWork]?, calm: Bool) -> NSView {
        var extra = ndExtras(x)
        if let l = alsoLines(also, inset: 0) { extra.append(l) }
        let now = nowWords(x), same = now.trimmingCharacters(in: .whitespaces).lowercased() == x.title.trimmingCharacters(in: .whitespaces).lowercased()
        let tool = x.nowTool
        return ndCard(key: "session:\(x.key)", title: x.title, project: x.projectName, agent: st.find(x.key)?.session.assistant, branch: ndBranch(st, x), steps: nil, calm: calm, line: same ? t("nd.atWork") : now,
                      did: tool, at: x.nowAt ?? x.since, extra: extra, bg: x.nowBg.map { bgLine($0, x) }, machine: x.machine, kind: x.machineKind, away: x.away) { [weak self] in self?.openChat(x.key) }
    }

    /// The last thing it did, never its title nor its step again.
    private func ndDid(_ x: HubDeskSession, _ title: String) -> String? {
        let s = x.nowTool ?? x.now, w = s.trimmingCharacters(in: .whitespaces)
        return w.isEmpty || w.lowercased() == title.lowercased() ? nil : w
    }

    /// What a working row carried under it: its commits, what comes next for the person, the agents it started, its
    /// computer away with Wait and Try again.
    private func ndExtras(_ x: HubDeskSession) -> [NSView?] {
        var out: [NSView?] = []
        if let list = bgList(x) { out.append(list) }
        if x.commits > 0 { out.append(ND.small(t(x.commits == 1 ? "nd.oneSave" : "nd.nSaves", ["n": "\(x.commits)"]))) }
        if let n = x.next { out.append(ND.small(t("nd.thenYou", ["next": n]))) }
        if let a = x.away { out.append(hstack([awayActs(x, a, place: "row:"), spring()], spacing: 0)) }
        return out
    }

    /// The small line under a title: its project, its agent, its branch.
    func ndMeta(_ project: String, agent: String?, branch: String?, machine: String? = nil, kind: String? = nil, away: DeskAway? = nil) -> NSView {
        let mark: NSView? = NDFirst.order.contains(agent ?? "") ? Icon("agent-\(agent!)", "tx", size: 12) : nil
        let name = ND.agentName(agent).map { ND.fix(ND.small($0)) }
        let b = branch.map { hstack([Icon("branch", "tx2", size: 12), yields(ND.mono($0), fill: false)], spacing: 4) }
        return hstack([ND.fix(ND.small(project)), name.map { hstack([mark, $0], spacing: 4) }, b, machine.map { DK.machineTag($0, kind: kind, away: away) }, spring()], spacing: 8)
    }

    /// A task at work (A8): its name, where it is, its steps, the step it is at, the last thing it did.
    func ndCard(key: String, title: String, project: String, agent: String?, branch: String?, steps: (n: Int, at: Int)?, calm: Bool, line: String, did: String?, at: String?, extra: [NSView?],
                        bg: NSView? = nil, machine: String? = nil, kind: String? = nil, away: DeskAway? = nil, _ run: @escaping () -> Void) -> NSView {
        let head = vstack([hstack([yields(ND.strong(title)), Icon("chevron", "tx3", size: 12)], spacing: 8), ndMeta(project, agent: agent, branch: branch, machine: machine, kind: kind, away: away)], spacing: 4)
        let ago = at.flatMap { When.date($0) }.map { _ in NDAgo(at!) }
        let l = ND.text(away.map { DK.awayHead($0) } ?? line, away?.tint ?? "tx")
        // The step, then under it what was done last; with no step to say, what it does and since when.
        let last: NSView? = bg ?? did.map { hstack([yields(ND.did($0), fill: false), ago, spring()], spacing: 8) }
        let said = vstack([did == nil && bg == nil ? hstack([yields(l, fill: false), ago, spring()], spacing: 8) : yields(l, fill: false), last], spacing: 1)
        let bars = steps.map { NDSteps($0.n, at: $0.at, calm: calm) }
        let col = vstack([head, bars, said] + extra, spacing: 12)
        if let bars { col.setCustomSpacing(8, after: bars) }
        let p = ndOpens(col, key: key, insets: NSEdgeInsets(top: 16, left: 16, bottom: 16, right: 16), a11y: [title, project, line].joined(separator: ", "), run)
        return p
    }

    // MARK: the conversation open in the middle (A5)

    /// What stands over and under the chat in its card: its name, where it runs, what it does now; then the question it
    /// waits on and the box.
    func ndChatParts(_ st: HubState, _ x: HubDeskSession, _ c: DeskChat, calls: NSView?, asks: Bool, steering: NSView?, busy isBusy: Bool) -> (above: [NSView?], below: [NSView?]) {
        let s = st.find(x.key)?.session
        let past = nd.past.rows.first { $0["sessionId"] as? String == s?.sessionId && s?.sessionId != nil }
        c.agent = (s?.assistant, x.modelName)
        c.onLaid = { [weak self] in self?.needsLayout = true }
        var above: [NSView?] = [ndChatHead(x.title, project: x.projectName, agent: s?.assistant, branch: ndBranch(st, x), copy: past.flatMap { $0["copy"] as? Bool == true ? $0["folderShort"] as? String : nil }, x: x, menu: sessionMenuButton(st, x))]
        // What it does now, or where it is.
        var now: [NSView?] = []
        if sessionEnded(st, x.key) { now = [yields(ND.small(t("nd.ended")))] }
        else if let a = x.away { now = [Icon(a.mark, a.tint, size: 12), yields(ND.small(DK.awayHead(a), a.tint))] }
        else if x.group == "moving" { now = [DK.live(7), x.nowBg.map { bgLine($0, x, place: "chat:") } ?? yields(ND.did(nowWords(x))), (x.nowAt ?? x.since).map { NDAgo($0) }] }
        else if x.group == "wait" { now = [yields(ND.small(nowSentence(x)))] }
        if !now.isEmpty { above.append(hstack(now, spacing: 8)) }
        if x.group == "moving", x.away == nil, let l = bgList(x, place: "chat:") { above.append(l) }
        above.append(ND.rule())
        // The question takes the reply box's place (A6): one place to type. What was typed in it is kept (drafts) and is
        // there again once the question is answered.
        if asks { return (above, [calls]) }
        if let steering { return (above, [calls, steering]) }
        let key = "say:\(x.key)"
        let box = sayBox(key, x.away.map { t("desk.awayBox", ["machine": $0.machine]) } ?? t("nd.sayNext"), arrow: false) { [weak self] s in self?.sayTo(x, key: key, s) }
        let send = ndSend("send:\(x.key)") { [weak self] in
            guard let f = self?.fields[key] else { return }
            let v = f.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            if !v.isEmpty || f.sendEmpty?() == true { f.onSubmit?(v) } else { f.onEmpty?() }
        }
        let has = { [weak self] () -> Bool in self?.fields[key].map { !$0.stringValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || $0.sendEmpty?() == true } ?? false }
        ndLight(send, !isBusy && has())
        if let f = fields[key] {
            ndQuietPh(f, x.away.map { t("desk.awayBox", ["machine": $0.machine]) } ?? t("nd.sayNext"))
            let was = f.onChange
            f.onChange = { [weak self, weak send] v in was?(v); if let send { self?.ndLight(send, !isBusy && has()) } }
        }
        var foot: [NSView?] = [ND.small(isBusy ? t("desk.sending") : x.group == "moving" ? t("nd.readsNext") : [ND.agentName(s?.assistant), x.modelName].compactMap { $0 }.joined(separator: ", ")), spring()]
        if x.group != "moving", !isBusy, NDFirst.order.contains(s?.assistant ?? "") { foot.insert(Icon("agent-\(s!.assistant!)", "tx", size: 16), at: 0) }
        if x.group == "moving", x.canStop, x.away == nil {
            let stop = RButton(t("desk.stopNow"), .normal) { [weak self] in self?.stopSession(x) }.sizedText(14)
            stop.toolTip = t("desk.stopNowTip")
            stop.isEnabled = !isBusy
            buttons["stop:\(x.key)"] = stop
            foot.append(stop)
        }
        foot.append(send)
        let place = x.machine.map { ND.small(t(x.away != nil ? "desk.awayBoxUnder" : "desk.picturesGoTo", ["machine": $0])) }
        return (above, [calls, attachRow(x, box: box, foot: foot), place])
    }

    /// The head of an open conversation: its name and what folds it back, its project, its agent, its branch, its own
    /// copy's folder.
    func ndChatHead(_ title: String, project: String, agent: String?, branch: String?, copy: String?, x: HubDeskSession?, menu: NSView?) -> NSView {
        let up = RButton(t("nd.close"), .icon, small: true, icon: "up") { [weak self] in self?.ndClose() }
        buttons["detailClose"] = up
        let own: NSView? = copy.map { f in hstack([ND.fix(ND.small(t("nd.ownCopy"))), yields(ND.mono(f), fill: false), spring()], spacing: 4) }
        return vstack([hstack([yields(ND.strong(title)), menu, up], spacing: 4), ndMeta(project, agent: agent, branch: branch, machine: x?.machine, kind: x?.machineKind, away: x?.away), own], spacing: 4)
    }
}

extension ND {
    /// "Three", for a sentence; a figure past ten.
    static func number(_ n: Int) -> String {
        let w = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"]
        return n > 0 && n < w.count ? w[n] : "\(n)"
    }
}

/// A box lit while its field has the keyboard: a blue ring and a soft halo round it (A2, A5).
final class NDFocusBox: Box {
    weak var field: NSTextField? { didSet { ringsOnFocus = true } }
    var halo = true
    override func updateLayer() {
        super.updateLayer()
        guard let l = layer else { return }
        l.masksToBounds = false
        effectiveAppearance.performAsCurrentDrawingAppearance {
            l.shadowOpacity = ring == "work" && halo ? 1 : 0
            l.shadowColor = Design.color("nd-halo").cgColor
        }
        l.shadowOffset = .zero
        l.shadowRadius = 0
        l.shadowPath = CGPath(roundedRect: bounds.insetBy(dx: -4, dy: -4), cornerWidth: radius + 4, cornerHeight: radius + 4, transform: nil)
    }
    override func layout() { super.layout(); needsDisplay = true }
    override func mouseDown(with e: NSEvent) { if let f = field ?? DeskPress.typedIn(self) { window?.makeFirstResponder(f) } }
    override func mouseUp(with e: NSEvent) {}
}

/// The list of projects under More (A2): a search, then each with how long since it moved. Esc or a press outside closes it.
final class NDMenu: Flipped, NSTextFieldDelegate {
    private let items: [(id: String, name: String, at: String)]
    private let pick: (String) -> Void
    private let card = Box(fill: "nd-menu", ring: "nd-boxring", radius: 12)
    let search = DeskField(t("nd.find"))
    private let list = StackScroll(spacing: 0, insets: NSEdgeInsetsZero)
    private(set) var rows: [DeskPress] = []
    private var at = 0
    private weak var back: NSResponder?
    init(_ items: [(id: String, name: String, at: String)], pick: @escaping (String) -> Void) {
        self.items = items; self.pick = pick
        super.init(frame: .zero)
        addSubview(card)
        card.layer?.shadowColor = NSColor.black.cgColor
        let well = Box(fill: "nd-field", radius: 8)
        well.translatesAutoresizingMaskIntoConstraints = true
        search.font = NSFont.systemFont(ofSize: 14)
        let l = hstack([Icon("search", "tx2", size: 14), search], spacing: 8, insets: NSEdgeInsets(top: 0, left: 12, bottom: 0, right: 8))
        well.addSubview(l)
        NSLayoutConstraint.activate([l.leadingAnchor.constraint(equalTo: well.leadingAnchor), l.trailingAnchor.constraint(equalTo: well.trailingAnchor), l.centerYAnchor.constraint(equalTo: well.centerYAnchor)])
        well.frame = NSRect(x: 8, y: 8, width: 232, height: 32)
        card.addSubview(well)
        list.translatesAutoresizingMaskIntoConstraints = true
        card.addSubview(list)
        search.onChange = { [weak self] _ in self?.at = 0; self?.fillIn() }
        search.onSubmit = { [weak self] _ in self?.take() }
        search.onEmpty = { [weak self] in self?.take() }
        setAccessibilityRole(.list)
        setAccessibilityLabel(t("nd.find"))
    }
    required init?(coder: NSCoder) { fatalError() }
    private var found: [(id: String, name: String, at: String)] {
        let q = search.stringValue.trimmingCharacters(in: .whitespaces)
        return q.isEmpty ? items : items.filter { $0.name.localizedCaseInsensitiveContains(q) }
    }
    private func take() { if at < found.count { let id = found[at].id; close(); pick(id) } }
    private func fillIn() {
        rows = found.enumerated().map { i, p in
            let r = DeskPress(fill: i == at ? "card2" : nil, radius: 8)
            let l = hstack([yields(ND.strong(p.name)), ND.fix(ND.small(p.at))], spacing: 8)
            r.addSubview(l)
            NSLayoutConstraint.activate([l.leadingAnchor.constraint(equalTo: r.leadingAnchor, constant: 8), l.trailingAnchor.constraint(equalTo: r.trailingAnchor, constant: -8), l.centerYAnchor.constraint(equalTo: r.centerYAnchor),
                                         r.heightAnchor.constraint(equalToConstant: 32)])
            r.restFill = i == at ? "card2" : nil
            r.hoverFill = "card2"
            r.key = "nd:pick:\(p.id)"
            r.setAccessibilityLabel(p.name)
            r.onPress = { [weak self] in self?.close(); self?.pick(p.id) }
            return r
        }
        list.set(rows.isEmpty ? [ND.slot(ND.small("  " + t("nd.noneFound")), 32)] : rows)
        let h = CGFloat(min(9, max(1, rows.count))) * 32
        list.frame = NSRect(x: 8, y: 44, width: 232, height: h)
        card.frame.size = NSSize(width: 248, height: 44 + h + 8)
    }
    func open(in desk: DeskView, under v: NSView) {
        frame = desk.bounds
        autoresizingMask = [.width, .height]
        fillIn()
        let r = v.convert(v.bounds, to: desk)
        let y = r.maxY + 8 + card.frame.height > desk.bounds.height ? max(8, desk.bounds.height - card.frame.height - 8) : r.maxY + 8
        card.frame.origin = NSPoint(x: min(r.minX - 20, desk.bounds.width - 256), y: y)
        back = desk.window?.firstResponder
        desk.addSubview(self)
        desk.nd.menu = self
        window?.makeFirstResponder(search)
    }
    func close() {
        if (superview as? DeskView)?.nd.menu === self { (superview as? DeskView)?.nd.menu = nil }
        removeFromSuperview()
    }
    override func mouseDown(with e: NSEvent) { if !card.frame.contains(convert(e.locationInWindow, from: nil)) { close() } }
    override func cancelOperation(_ s: Any?) { close() }
    func move(_ d: Int) { at = max(0, min(found.count - 1, at + d)); fillIn(); if at < rows.count { list.layoutSubtreeIfNeeded(); rows[at].scrollToVisible(rows[at].bounds) } }
}
