// Pick up where you left off (the pictures A2 and A5): the past conversations of Claude Code and Codex on this Mac, every
// project together, each with its project, when it last moved and its branch. Continue goes on with the same one in the
// same folder, its own copy of the project included; Move here brings one still open in another terminal. A press on a
// line opens it to read, and Continue is at its foot. hub/docs/SESSIONS.md, Past conversations.

import AppKit

/// The past conversations as last read.
struct PastList {
    /// Read again at the next draw (projects just added).
    mutating func forget() { at = .distantPast }
    var rows: [[String: Any]] = []
    var ready = false, reading = false, asked = false
    var recent = 0, total = 0
    /// The ones before the last two weeks listed too.
    var older = false
    var at = Date.distantPast
    var error: String?
    var sig: String { "\(ready)|\(reading)|\(recent)|\(total)|\(older)|\(error ?? "")|" + DeskView.sigOf(rows.map { [$0["sessionId"] ?? "", $0["lastAt"] ?? "", $0["state"] ?? "", $0["title"] ?? "", $0["project"] ?? NSNull()] }) }
    /// How many it says: the hub's count, less the ones shown elsewhere.
    func count(shown: Int) -> Int { max(shown, (older ? total : recent) - (rows.count - shown)) }
}

extension DeskView {
    private var ndPastPath: String { "/api/conversations?" + (nd.past.older ? "" : "recent=1&") + "limit=200" }

    /// Reads them when they are a minute old, and again in a moment while the hub reads the history.
    func ndFetchPast(now: Bool = false) {
        guard let hub = host?.hub, !nd.past.asked, now || When.now().timeIntervalSince(nd.past.at) > 60 || nd.past.reading else { return }
        nd.past.asked = true
        let path = ndPastPath
        hub.get(path) { [weak self] code, j in
            guard let self else { return }
            self.nd.past.asked = false
            self.nd.past.at = When.now()
            if code == 200, let rows = j["conversations"] as? [[String: Any]] ?? j["items"] as? [[String: Any]] {
                self.nd.past.rows = rows
                self.nd.past.ready = j["ready"] as? Bool ?? true
                self.nd.past.reading = j["reading"] as? Bool ?? false
                self.nd.past.recent = (j["recent"] as? NSNumber)?.intValue ?? rows.count
                self.nd.past.total = (j["total"] as? NSNumber)?.intValue ?? rows.count
                self.nd.past.error = nil
            } else { self.nd.past.error = j["error"] as? String ?? "\(code)"; self.nd.past.reading = false }
            self.log.append("past read \(code) \(self.nd.past.rows.count)")
            if path != self.ndPastPath { self.ndFetchPast(now: true) } else if self.nd.past.reading { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in self?.ndFetchPast(now: true) } }
            self.update(self.current)
        }
    }

    /// The ones to pick up: not the one open in the middle, none that works or waits for the person now.
    func ndPastRows(_ st: HubState) -> [[String: Any]] {
        var busyIds: Set<String> = []
        // A conversation of Ravenry's stands for its own work's: not listed twice.
        for r in ndTalkRows(st) {
            if let sf = r["surfaceId"] as? String, let id = st.find("\(talkPid(r))/\(sf)")?.session.sessionId { busyIds.insert(id) }
            for s in st.work(r["work"] as? String)?.sessions ?? [] { if let id = s["sessionId"] as? String { busyIds.insert(id) } }
        }
        // One handed on to another goes on there, under the same name: that one is listed.
        for p in st.projects { for s in p.sessions where s.handed { if let id = s.sessionId { busyIds.insert(id) } } }
        for x in st.deskSessions where !["idle", "stale"].contains(x.group) && !(x.group == "back" && !x.program) || x.key == selectedSession { if let id = st.find(x.key)?.session.sessionId { busyIds.insert(id) } }
        if let k = selectedSession, let id = st.find(k)?.session.sessionId { busyIds.insert(id) }
        if let p = nd.pastShown { busyIds.insert(p) }
        let tasks = ndWorkPast(st)
        for w in tasks { for s in st.work((w["sessionId"] as? String).map { String($0.dropFirst(5)) })?.sessions ?? [] { if let id = s["sessionId"] as? String { busyIds.insert(id) } } }
        // Answered and not read yet: said on its row.
        let news = Set(st.deskSessions.filter { ndNews(st, $0) }.compactMap { st.find($0.key)?.session.sessionId })
        let rows = nd.past.rows.filter { !busyIds.contains($0["sessionId"] as? String ?? "") }.map { r in news.contains(r["sessionId"] as? String ?? "") ? r.merging(["stopped": t("nd.isAnswered")]) { $1 } : r }, talks = ndTalkPast(st) + tasks
        if talks.isEmpty { return rows }
        return (talks + rows).enumerated().sorted { a, b in
            let x = When.date(a.element["lastAt"] as? String) ?? .distantPast, y = When.date(b.element["lastAt"] as? String) ?? .distantPast
            return x != y ? x > y : a.offset < b.offset
        }.map(\.element)
    }

    /// The tasks begun that nothing works on now, where each stopped; a press opens the task.
    private func ndWorkPast(_ st: HubState) -> [[String: Any]] {
        // At rest, or its agent only answered (nothing asked: no card of it waits).
        let back = st.works.filter { w in st.deskPlans[w.id] == "you" && w.state == "moving" && !st.deskSessions.contains { $0.work == w.id && $0.group != "back" } && st.deskSessions.contains { $0.work == w.id && $0.group == "back" } }
        return (ndResting(st, st.works) + back).filter { ndTalkOf(st, work: $0.id) == nil && $0.id != selected }.map { w in
            let p = w.raw["plan"] as? [String: Any], n = (p?["current"] as? NSNumber)?.intValue ?? 0, of = (p?["total"] as? NSNumber)?.intValue ?? 0
            return ["sessionId": "work:\(w.id)", "assistant": (w.sessions.last)?["assistant"] as? String ?? "", "title": w.title, "branch": w.worktreeBranch ?? NSNull(), "lastAt": w.activeAt ?? "", "state": "task",
                    "project": ["id": w.project, "name": w.projectName], "stopped": back.contains { $0.id == w.id } && st.deskSessions.contains { $0.work == w.id && ndNews(st, $0) } ? t("nd.isAnswered") : n > 0 && of > 1 ? t("nd.stoppedAt", ["n": "\(n)", "of": "\(of)"]) : ""]
        }
    }

    func ndPastCount(_ n: Int) -> String {
        if !nd.past.ready, nd.past.error == nil { return t("nd.pastReading") }
        return n == 0 ? t("nd.pastNone") : t(nd.past.older ? (n == 1 ? "nd.pastOneAll" : "nd.pastNAll") : n == 1 ? "nd.pastOne" : "nd.pastN", ["n": "\(n)"])
    }

    /// Their card: a row each, and at the end of the whole list the older ones.
    func ndPastList(_ st: HubState, _ rows: [[String: Any]], most: Int, calm: Bool) -> [NSView] {
        if rows.isEmpty {
            return [part("nd:pastNone", "\(nd.past.ready)|\(nd.past.error ?? "")|\(nd.past.total)") {
                nd.past.error != nil ? ndEmpty(t("nd.pastError"), nd.past.error ?? "") : !nd.past.ready ? ndEmpty(t("nd.pastReading"), "") : ndEmpty(t("nd.nothingYet"), t("nd.pastEmpty"))
            }]
        }
        let few = Array(rows.prefix(most))
        let data = few.map { r -> [Any] in
            let id = r["sessionId"] as? String ?? ""
            return [id, r["title"] ?? "", r["state"] ?? "", r["branch"] ?? "", ND.ago(r["lastAt"] as? String), r["project"] ?? NSNull(), nd.errors[id] ?? "", nd.going?.id == id, r["openIn"] ?? NSNull(), r["stopped"] ?? ""]
        }
        let older = most > rows.count && !nd.past.older && nd.past.total > nd.past.recent
        let more = !nd.pastAll && most < rows.count && ndWorks(st, shown(st, nil), st.deskSessions)
        return [part("nd:pastList", DeskView.sigOf([data, older, more, calm, nd.past.total])) {
            var list: [NSView?] = []
            for (i, r) in few.enumerated() { if i > 0 { list.append(ND.rule()) }; list.append(ndPastRow(r)) }
            if more || older {
                let b = ndLink(more ? t("nd.seeAll", ["n": "\(nd.past.count(shown: rows.count))"]) : t("nd.seeOlder", ["n": "\(nd.past.total - nd.past.recent)"]), key: "nd:older") { [weak self] in
                    guard let self else { return }
                    if more { self.nd.pastAll = true; self.ndAgain() } else { self.nd.past.older = true; self.log.append("past older"); self.ndFetchPast(now: true) }
                }
                if calm { b.titleColor = "tx2" }
                list.append(ND.rule())
                list.append(ND.slot(hstack([b, spring()], spacing: 0), 48))
            }
            return boxed(vstack(list, spacing: 0), fill: "sheet", ring: "sheet-ring", radius: 14, insets: NSEdgeInsets(top: 0, left: 16, bottom: 0, right: 16))
        }]
    }

    /// One: what it was about, its project, when it moved, its branch; Continue.
    private func ndPastRow(_ r: [String: Any]) -> NSView {
        let id = r["sessionId"] as? String ?? "", title = r["title"] as? String ?? "", kind = r["assistant"] as? String ?? ""
        let project = (r["project"] as? [String: Any])?["name"] as? String ?? t("nd.noProject")
        let branch = (r["branch"] as? String).flatMap { $0.isEmpty ? nil : $0 }
        let mark = Icon(NDFirst.order.contains(kind) ? "agent-\(kind)" : "ask", "tx", size: 18)
        mark.setAccessibilityLabel(ND.agentName(kind) ?? "")
        let b = branch.map { n -> NSView in
            let l = ND.mono(n)
            l.setContentCompressionResistancePriority(.init(600), for: .horizontal)
            return hstack([Icon("branch", "tx2", size: 12), l], spacing: 4)
        }
        let err = nd.errors[id].map { ND.small($0, "bad") }
        err?.toolTip = nd.errors[id]
        let words = vstack([yields(ND.strong(title), fill: false), err ?? hstack([ND.fix(ND.small(project)), ND.fix(ND.small(ND.ago(r["lastAt"] as? String))), b, (r["stopped"] as? String).flatMap { $0.isEmpty ? nil : ND.fix(ND.small($0)) }, spring()], spacing: 8)], spacing: 1)
        let p = ndOpens(hstack([mark, words, spring(), ndGoOn(r, key: "nd:go:\(id)")], spacing: 12), key: "past:\(id)", fill: nil, ring: nil, radius: 8, insets: NSEdgeInsets(top: 0, left: 0, bottom: 0, right: 0), hover: "sheet",
                        a11y: [title, project, ND.ago(r["lastAt"] as? String), branch ?? ""].filter { !$0.isEmpty }.joined(separator: ", ")) { [weak self] in self?.ndOpenPast(id) }
        p.heightAnchor.constraint(equalToConstant: 56).isActive = true
        return p
    }

    /// Continue, Move here, or why neither.
    private func ndGoOn(_ r: [String: Any], key: String, primary: Bool = false) -> NSView {
        let id = r["sessionId"] as? String ?? "", state = r["state"] as? String ?? "continue"
        if nd.going?.id == id { return ND.fix(ND.small(t("nd.opening"))) }
        if state == "task" { return Icon("chevron", "tx2", size: 12) }
        if state == "gone" { return ND.fix(ND.small(t("nd.folderGone"))) }
        if r["project"] is NSNull || r["project"] == nil { return ND.fix(ND.small(t("nd.homeFolder"))) }
        let words = t(state == "running" ? "nd.moveHere" : "nd.continue")
        let b = RButton(words, primary ? .primary : .normal) { [weak self] in self?.ndContinue(id) }.sizedText(14)
        b.titleWeight = .semibold
        if !primary { b.solid = "nd-press" }
        b.heightAnchor.constraint(equalToConstant: 32).isActive = true
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(.required, for: .horizontal)
        b.setAccessibilityLabel("\(words): \(r["title"] as? String ?? "")")
        if state == "running", let n = (r["openIn"] as? [String: Any])?["name"] as? String, !n.isEmpty { b.toolTip = t("nd.openInName", ["name": n]) }
        buttons[key] = b
        return b
    }

    /// Opens one in the middle to read; one open in Ravenry opens as it is.
    func ndOpenPast(_ id: String) {
        if id.hasPrefix("work:") { if let w = current?.work(String(id.dropFirst(5))) { ndOpen(work: w) }; return }
        if id.hasPrefix("talk:") { ndOpenTalk(String(id.dropFirst(5))); return }
        guard let r = nd.past.rows.first(where: { $0["sessionId"] as? String == id }) else { return }
        log.append("past open \(id)")
        if let k = ndOpenKey(r) { openChat(k); return }
        workChosen(nil)
        nd.talks.open = nil; nd.talks.one = nil; nd.talks.card = nil
        nd.pastShown = id
        let c = DeskChat(key: "past:\(id)", hub: host?.hub)
        c.past = id
        c.agent = (r["assistant"] as? String, nil)
        c.onLaid = { [weak self] in self?.needsLayout = true }
        c.onPicture = { [weak self] img, u, rec in self?.showPicture(img, whole: u, rec: rec) }
        nd.chat = c
        nd.pastCard = nil
        c.refresh()
        column.contentView.scroll(to: .zero)
        update(current)
    }

    /// The Desk's key of one open in Ravenry, when the Desk lists it.
    private func ndOpenKey(_ r: [String: Any]) -> String? {
        guard let st = current, let id = r["sessionId"] as? String else { return nil }
        for p in st.projects { for x in p.sessions where x.sessionId == id { let k = "\(p.id)/\(x.surfaceId)"; if anySession(st, k) != nil { return k } } }
        return nil
    }

    /// Goes on with it: in the same folder; its project added first when it is not in Ravenry yet; moved here when
    /// another terminal still has it.
    func ndContinue(_ id: String) {
        if id.hasPrefix("talk:") { ndOpenTalk(String(id.dropFirst(5))); return }
        guard let hub = host?.hub, nd.going == nil, let r = nd.past.rows.first(where: { $0["sessionId"] as? String == id }) else { return }
        log.append("continue \(id)")
        nd.errors[id] = nil
        if let k = ndOpenKey(r) { nd.pastShown = nil; openChat(k); return }
        nd.going = (id, nil, Date())
        ndAgain()
        let p = r["project"] as? [String: Any]
        func fail(_ s: String) { nd.errors[id] = s; nd.going = nil; log.append("continue refused: \(s)"); ndAgain() }
        func go(_ pid: String) {
            let move = r["state"] as? String == "running"
            var body: [String: Any] = ["projectId": pid, "sessionId": id, "cols": 120, "rows": 36]
            if move { body["keep"] = "ravenry" }
            hub.post(move ? "/api/sessions/move" : "/api/sessions/resume", body) { [weak self] code, j in
                guard let self else { return }
                if code == 200, let sf = j["surfaceId"] as? String { self.nd.going = (id, "\(j["projectId"] as? String ?? pid)/\(sf)", Date()); self.ndFollow(); self.ndAgain() }
                else if code == 200, j["waiting"] as? Bool == true { fail(t("nd.movesLater", ["name": j["name"] as? String ?? t("nd.otherTerminal")])) }
                else if j["open"] as? Bool == true, let k = self.ndOpenKey(r) { self.nd.going = nil; self.nd.pastShown = nil; self.openChat(k) }
                else { fail(j["error"] as? String ?? t("nd.noAnswer")) }
            }
        }
        if let pid = p?["id"] as? String { go(pid); return }
        // A folder not in Ravenry yet: a project first, with no agent of its own started.
        guard let folder = p?["folder"] as? String else { fail(t("nd.homeFolder")); return }
        hub.post("/api/project/new", ["name": p?["name"] as? String ?? (folder as NSString).lastPathComponent, "existingFolder": folder, "open": false]) { code, j in
            if code == 200, let pid = j["id"] as? String { go(pid) } else { fail(j["error"] as? String ?? t("nd.noAnswer")) }
        }
    }

    /// Before each build: one being continued opens once the hub lists it; what else was chosen takes the middle.
    func ndFollow(_ given: HubState? = nil) {
        guard let st = given ?? current else { return }
        if let g = nd.going, let k = g.key {
            if anySession(st, k) != nil {
                let from = nd.pastShown
                nd.going = nil
                nd.pastShown = nil
                log.append("continued \(k)\(from != nil ? " from its page" : "")")
                chatChosen(k)
                wantFocus = "say:\(k)"
                nd.past.at = .distantPast
            } else if Date().timeIntervalSince(g.since) > 60 { nd.going = nil; nd.errors[g.id] = t("nd.noAnswer") }
        }
        ndTalkFollow(st)
        if nd.pastShown != nil, selected != nil || selectedCall != nil || selectedSession != nil { nd.pastShown = nil }
        if nd.pastShown == nil, nd.chat != nil { nd.chat?.active = false; nd.chat = nil; nd.pastCard = nil }
        if detailShown { nd.boxOpen = false }
    }

    /// A past conversation open in the middle: what was said, Continue at its foot.
    func ndPastDetail(_ st: HubState, _ id: String) -> Box? {
        guard let c = nd.chat, let r = nd.past.rows.first(where: { $0["sessionId"] as? String == id }) else { return nil }
        let w = DeskView.chatWidth(ndFrames(bounds.width).left)
        if c.width != w { c.width = w; c.render(force: true) }
        let sig = DeskView.sigOf([id, r, nd.errors[id] ?? "", nd.going?.id ?? "", Int(w)])
        if let b = nd.pastCard, b.sig == sig { rows.merge(b.rows) { $1 }; buttons.merge(b.buttons) { $1 }; return b.view }
        let was = (rows, buttons)
        let title = r["title"] as? String ?? "", project = (r["project"] as? [String: Any])?["name"] as? String ?? t("nd.noProject")
        let head = ndChatHead(title, project: project, agent: r["assistant"] as? String, branch: (r["branch"] as? String).flatMap { $0.isEmpty ? nil : $0 }, copy: r["copy"] as? Bool == true ? r["folderShort"] as? String : nil, x: nil, menu: nil)
        let say = nd.errors[id].map { ND.small($0, "bad") } ?? ND.small(t(r["state"] as? String == "running" ? "nd.stillOpen" : r["copy"] as? Bool == true ? "nd.goesOnCopy" : "nd.goesOn"))
        let foot = hstack([yields(say), ndGoOn(r, key: "nd:goHere", primary: true)], spacing: 12)
        c.title = title
        c.view.removeFromSuperview()
        let b = DK.card([head, ND.rule(), c.view, ND.rule(), foot], spacing: 12, fill: "sheet", ring: "sheet-ring", radius: 14, pad: 16)
        b.setAccessibilityLabel(title)
        nd.pastCard = (sig, b, rows.filter { was.0[$0.key] !== $0.value }, buttons.filter { was.1[$0.key] !== $0.value })
        return b
    }
}
