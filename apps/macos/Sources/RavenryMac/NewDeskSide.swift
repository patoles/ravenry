// The new Desk's sidebar (the pictures A2, A5, A8 and A8c): the pages, then the projects as folders with their tasks
// under them; with a lot going on, one line a project, "Waiting" or "Working"; in a small window, icons alone. At its
// foot Settings, and beside it a quiet menu with all the foot and the top bar held before.

import AppKit

/// A task under its project: something live, or a past conversation.
private struct NDTask { let key: String, title: String, at: String?, state: String, branch: String?; var words: String? = nil; let run: () -> Void }

extension DeskView {
    private func ndPageRow(_ key: String, _ name: String, icon: String, count: NSTextField?, a11y: String, _ run: @escaping () -> Void) -> DeskPress {
        let on = sideKey == key, rail = ndRail
        let r = ndOpens(rail ? hstack([spring(), Icon(icon, on ? "tx" : "tx2", size: 16), spring()], spacing: 0) : hstack([Icon(icon, on ? "tx" : "tx2", size: 16), yields(ND.text(name)), count], spacing: 12), key: key, fill: on ? "nd-sel" : nil, ring: nil, radius: 8,
                        insets: NSEdgeInsets(top: 0, left: rail ? 0 : 8, bottom: 0, right: rail ? 0 : 8), hover: on ? "nd-sel" : "sel", a11y: a11y, run)
        if rail {
            if let hs = r.subviews.first as? NSStackView, let a = hs.arrangedSubviews.first, let b = hs.arrangedSubviews.last { a.widthAnchor.constraint(equalTo: b.widthAnchor).isActive = true }
            r.toolTip = name
            // The Desk's number on the icon's corner.
            if let c = count {
                c.translatesAutoresizingMaskIntoConstraints = false
                r.addSubview(c)
                NSLayoutConstraint.activate([c.trailingAnchor.constraint(equalTo: r.trailingAnchor, constant: -1), c.topAnchor.constraint(equalTo: r.topAnchor, constant: 0)])
            }
        }
        r.heightAnchor.constraint(equalToConstant: 32).isActive = true
        return r
    }

    /// When a project last moved: its conversations', its tasks', its idle time.
    func ndProjectAt(_ st: HubState, _ pid: String) -> String? {
        var all = nd.past.rows.filter { ($0["project"] as? [String: Any])?["id"] as? String == pid }.compactMap { $0["lastAt"] as? String }
        all += st.works.filter { $0.project == pid }.compactMap(\.activeAt) + st.deskSessions.filter { $0.project == pid }.compactMap(\.since)
        if let i = st.deskStatus[pid]?["idleSince"] as? String { all.append(i) }
        return all.max { (When.date($0) ?? .distantPast) < (When.date($1) ?? .distantPast) }
    }

    /// A project's tasks: what is live first, then its past conversations, the last to move first.
    private func ndTasks(_ st: HubState, _ pid: String, _ ws: [HubWork], _ ds: [HubDeskSession]) -> [NDTask] {
        var out: [NDTask] = [], used: Set<String> = []
        for r in ndTalkRows(st) where talkPid(r) == pid {
            let id = r["id"] as? String ?? "", s = ndTalkTask(r)
            if let w = r["work"] as? String { used.insert("work:\(w)"); for x in st.work(w)?.sessions ?? [] { if let i = x["sessionId"] as? String { used.insert(i) } } }
            if let sf = r["surfaceId"] as? String { used.insert("\(pid)/\(sf)"); if let i = st.find("\(pid)/\(sf)")?.session.sessionId { used.insert(i) } }
            out.append(NDTask(key: "task:talk:\(id)", title: r["title"] as? String ?? "", at: r["at"] as? String, state: s.state, branch: (r["branch"] as? String).flatMap { $0.isEmpty ? nil : $0 }, words: s.words) { [weak self] in self?.ndOpenTalk(id) })
        }
        for w in ws where w.project == pid && w.state != "accepted" && !used.contains("work:\(w.id)") {
            let k = workChatKey(st, w)
            let waits = nd.shown.contains { $0.ids.contains(w.id) || $0.chat.map { $0 == k } == true }
            let works = ["moving", "checking", "back"].contains(w.state) && w.working
            let news = w.sessions.contains { s in ds.contains { $0.key == "\(pid)/\(s["surfaceId"] as? String ?? "")" && ndNews(st, $0) } }
            let state = waits ? "waits" : news ? "news" : DeskView.unstarted(w) ? "ready" : selected == w.id || (k != nil && selectedSession == k) ? "open" : works ? "works" : ""
            for s in w.sessions { if let id = s["sessionId"] as? String { used.insert(id) } }
            if let k { used.insert(k) }
            out.append(NDTask(key: "task:work:\(w.id)", title: w.title, at: w.activeAt ?? w.startedAt, state: state, branch: w.worktreeBranch) { [weak self] in self?.ndOpen(work: w) })
        }
        for x in ds where x.project == pid && !x.program && !used.contains(x.key) {
            if let id = st.find(x.key)?.session.sessionId { if used.contains(id) { continue }; used.insert(id) }
            let state = ["calls", "draft"].contains(x.group) ? "waits" : ndNews(st, x) ? "news" : selectedSession == x.key ? "open" : x.group == "moving" ? "works" : ""
            out.append(NDTask(key: "task:session:\(x.key)", title: x.title, at: x.since, state: state, branch: ndBranch(st, x)) { [weak self] in self?.openChat(x.key) })
        }
        for s in st.project(pid)?.sessions ?? [] where s.handed { if let i = s.sessionId { used.insert(i) } }
        for r in nd.past.rows where (r["project"] as? [String: Any])?["id"] as? String == pid {
            guard let id = r["sessionId"] as? String, !used.contains(id) else { continue }
            out.append(NDTask(key: "task:past:\(id)", title: r["title"] as? String ?? "", at: r["lastAt"] as? String, state: nd.pastShown == id ? "open" : "", branch: (r["branch"] as? String).flatMap { $0.isEmpty ? nil : $0 }) { [weak self] in self?.ndOpenPast(id) })
        }
        let rank = ["waits": 0, "news": 1, "open": 1, "works": 1, "ready": 2]
        return out.enumerated().sorted { a, b in
            let x = rank[a.element.state] ?? 3, y = rank[b.element.state] ?? 3
            if x != y { return x < y }
            let p = When.date(a.element.at) ?? .distantPast, q = When.date(b.element.at) ?? .distantPast
            return p != q ? p > q : a.offset < b.offset
        }.map(\.element)
    }

    func ndSide(_ st: HubState, _ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession]) -> (pages: NSView, list: [NSView]) {
        nd.shown = ndWaits(st, ws, calls, ds)
        let n = nd.shown.count, rail = ndRail
        let pinned = [("ideas", "nav-ideas"), ("rules", "nav-rules"), ("ship", "nav-ship")].map { key, icon in (key, icon, st.pages.first { $0.key == key }) }
        let pages = part("side:pages", DeskView.sigOf([n, sideKey, rail, pinned.map { $0.2?.label ?? "" }] as [Any])) { () -> NSView in
            let count: NSTextField? = n > 0 ? ND.fix(label("\(n)", NSFont.monospacedDigitSystemFont(ofSize: rail ? 12 : 14, weight: rail ? .regular : .semibold), "you")) : nil
            var v: [NSView] = [ndPageRow("desk", t("nav.desk"), icon: "nav-desk", count: count, a11y: n == 0 ? t("nav.desk") : t("nd.deskA11y", ["n": "\(n)"])) { [weak self] in
                guard let self else { return }
                self.nd.pastShown = nil; self.nd.boxOpen = false
                self.nd.talks.open = nil; self.nd.talks.one = nil; self.nd.talks.card = nil
                self.show(project: nil)
            }]
            for (key, icon, row) in pinned { v.append(ndPageRow("page:\(key)", row?.label ?? t("nav.\(key)"), icon: icon, count: nil, a11y: row?.label ?? t("nav.\(key)")) { [weak self] in self?.showPage(key) }) }
            v.append(ndPageRow("page:pages", t("nav.pages"), icon: "nav-pages", count: nil, a11y: t("nav.pages")) { [weak self] in self?.showPage("pages") })
            return vstack(v, spacing: 4)
        }
        var out: [NSView] = []
        if rail {
            // Every project behind one folder.
            out.append(part("side:folder", "\(sideKey.hasPrefix("project:"))") {
                let on = sideKey.hasPrefix("project:")
                let r = ndPageRow("projects", t("nd.projects"), icon: "act-folder", count: nil, a11y: t("nd.projects")) { [weak self] in self?.ndRailProjects() }
                if on { r.fill = "nd-sel"; r.restFill = "nd-sel" }
                return r
            })
            return (pages, out)
        }
        out.append(part("side:head", "") { hstack([ND.small(t("nd.projects")), spring()], spacing: 0, insets: NSEdgeInsets(top: 1, left: 8, bottom: 2, right: 8)) })
        // Who waits, who works, by project; busy, a line each; else their tasks under them.
        let talks = ndTalkWorking(st)
        let works = Set(ndMoving(st, ws).map(\.project) + ds.filter { $0.group == "moving" }.map(\.project) + talks.map { talkPid($0) })
        let busyNow = n + ndMoving(st, ws).count + ds.filter { $0.group == "moving" && !$0.inWork }.count + talks.count >= 3
        var first: [String] = []
        for w in nd.shown where !w.pid.isEmpty && !first.contains(w.pid) { first.append(w.pid) }
        let waiting = Set(first)
        // Answered, and not read yet.
        let news = Set(ds.filter { ndNews(st, $0) }.map(\.project) + ndTalkRows(st).filter { ndNews(st, talk: $0) }.map { talkPid($0) })
        func at(_ p: HubProject) -> Date { When.date(ndProjectAt(st, p.id)) ?? .distantPast }
        func isNew(_ p: HubProject) -> Bool { p.sessions.isEmpty && (When.date(p.s("created")).map { When.now().timeIntervalSince($0) < 86400 } ?? false) }
        let rest = st.projects.filter { !waiting.contains($0.id) }.enumerated().sorted { a, b in
            let ra = news.contains(a.element.id), rb = news.contains(b.element.id)
            if ra != rb { return ra }
            let wa = works.contains(a.element.id), wb = works.contains(b.element.id)
            if wa != wb { return wa }
            let na = isNew(a.element), nb = isNew(b.element)
            if na != nb { return na }
            let x = at(a.element), y = at(b.element)
            return x != y ? x > y : a.offset < b.offset
        }.map(\.element)
        let all = first.compactMap { st.project($0) } + rest
        let live = waiting.count + rest.filter { works.contains($0.id) || news.contains($0.id) || isNew($0) }.count
        let most = nd.moreProjects ? all.count : max(busyNow ? min(7, live) : 0, live, min(4, all.count))
        for p in all.prefix(most) {
            let tasks = ndTasks(st, p.id, ws, ds)
            let open = nd.folders[p.id] ?? (!busyNow && !nd.moreProjects || (nd.moreProjects && !busyNow && all.firstIndex { $0.id == p.id } ?? 9 < 4))
            // Its tasks listed under it say who waits and who works; on one line, the folder does.
            let shut = busyNow || !open || tasks.isEmpty
            let words = shut && waiting.contains(p.id) ? t("nd.isWaiting") : shut && news.contains(p.id) ? t("nd.isAnswered") : shut && works.contains(p.id) ? t("nd.isWorking") : isNew(p) ? t("nd.isNew")
                : !busyNow && !tasks.isEmpty ? t(tasks.count == 1 ? "nd.oneTask" : "nd.nTasks", ["n": "\(tasks.count)"]) : ND.ago(ndProjectAt(st, p.id))
            let few = nd.folders[p.id] == true ? Array(tasks.prefix(8)) : Array(tasks.prefix(min(4, 2 + tasks.filter { $0.key.hasPrefix("task:talk:") && !$0.state.isEmpty }.count)))
            let sig = DeskView.sigOf([p.name, words, open, sideKey, p.machine ?? "", few.map { [$0.key, $0.title, ND.ago($0.at), $0.state, $0.branch ?? "", $0.words ?? ""] }, tasks.count])
            out.append(part("side:project:\(p.id)", sig) { ndFolderRow(st, p, words, tasks: open ? few : [], open: open, by: nd.folders[p.id] == true, more: tasks.count - few.count) })
        }
        if all.isEmpty { out.append(part("side:none", "") { hstack([ND.small(t("nd.noProjects")), spring()], spacing: 0, insets: NSEdgeInsets(top: 4, left: 8, bottom: 4, right: 8)) }) }
        if all.count > most || nd.moreProjects {
            let more = all.count - most
            out.append(part("side:more", "\(more)|\(nd.moreProjects)") {
                let words = nd.moreProjects ? t("nd.fewerProjects") : t(more == 1 ? "nd.oneMoreProject" : "nd.moreProjects", ["n": "\(more)"])
                let r = ndLine([ND.slot(Icon(nd.moreProjects ? "up" : "down", "tx2", size: 12), 16), yields(ND.text(words, "tx2"))], key: "nd:moreProjects", height: 32, fill: nil, radius: 8, side: 10, spacing: 14, a11y: words) { [weak self] in
                    self?.nd.moreProjects.toggle(); self?.ndAgain()
                }
                r.ring = nil; r.hoverFill = "sel"
                return vstack([ND.space(8), r], spacing: 0)
            })
        }
        out.append(part("side:newProject", "") {
            let r = ndLine([Icon("plus", "tx2", size: 13), yields(ND.text(t("nd.newProject"), "tx2"))], key: "newProject", height: 32, fill: nil, radius: 8, side: 8, spacing: 12, a11y: t("nd.newProject")) { [weak self] in self?.ndNewProject() }
            r.ring = nil; r.hoverFill = "sel"
            return vstack([ND.space(8), r], spacing: 0)
        })
        return (pages, out)
    }

    private func ndFolderRow(_ st: HubState, _ p: HubProject, _ words: String, tasks: [NDTask], open: Bool, by: Bool, more: Int) -> NSView {
        let on = sideKey == "project:\(p.id)"
        let r = ndOpens(hstack([Icon("act-folder", "tx2", size: 16), yields(ND.strong(p.name)), words == t("nd.isAnswered") ? DK.dot("tx", 8) : nil, words.isEmpty ? nil : ND.fix(ND.small(words))], spacing: 12), key: "project:\(p.id)", fill: on ? "nd-sel" : nil, ring: nil, radius: 8,
                        insets: NSEdgeInsets(top: 0, left: 8, bottom: 0, right: 8), hover: on ? "nd-sel" : "sel", a11y: [p.name, words].filter { !$0.isEmpty }.joined(separator: ", ")) { [weak self] in self?.ndFolder(p.id, !open) }
        r.heightAnchor.constraint(equalToConstant: 32).isActive = true
        r.setAccessibilityExpanded(open)
        r.menuItems = { [weak self] in self?.projectMenu(p.id) }
        if let m = p.machine { r.toolTip = t("start.onMachine", ["machine": m]) }
        var col: [NSView?] = [ND.space(8), r]
        for k in tasks {
            let state = k.words.map { $0.isEmpty ? ND.ago(k.at) : $0 } ?? (k.state == "waits" ? t("nd.isWaiting") : k.state == "news" ? t("nd.isAnswered") : k.state == "works" ? t("nd.isWorking") : k.state == "open" ? t("nd.isOpen") : k.state == "ready" ? t("nd.readyToStart") : ND.ago(k.at))
            let dot = DK.dot(k.state == "works" || (k.state == "open" && k.words == nil) ? "work" : k.state == "news" ? "tx" : "nd-dot", 8)
            let b = k.branch.map { hstack([Icon("branch", "tx2", size: 12), yields(ND.mono($0), fill: false)], spacing: 4) }
            let txt = vstack([yields(ND.text(k.title)), hstack([ND.fix(ND.small(state)), b, spring()], spacing: 8)], spacing: 0)
            let side = vstack([ND.space(6), dot], spacing: 0)
            side.widthAnchor.constraint(equalToConstant: 8).isActive = true
            let h = hstack([side, txt], spacing: 8)
            h.alignment = .top
            let t = ndOpens(h, key: k.key, fill: nil, ring: nil, radius: 8, insets: NSEdgeInsets(top: 4, left: 12, bottom: 4, right: 8), hover: "sel", a11y: [k.title, state].joined(separator: ", "), k.run)
            col.append(t)
        }
        // Opened by hand: its page (what it is for, its goals, all its tasks) from its last line.
        if open, by {
            let l = ndLine([ND.fix(ND.small(more > 0 ? t("nd.projectPageMore", ["n": "\(more)"]) : t("nd.projectPage"))), spring(), Icon("chevron", "tx3", size: 11)], key: "nd:page:\(p.id)", height: 28, fill: nil, radius: 8, side: 8, a11y: t("nd.projectPage")) { [weak self] in self?.show(project: p.id) }
            l.ring = nil; l.hoverFill = "sel"
            col.append(vstack([l], insets: NSEdgeInsets(top: 0, left: 20, bottom: 0, right: 0)))
        }
        let v = vstack(col, spacing: 1)
        v.setCustomSpacing(0, after: v.arrangedSubviews[0])
        v.setCustomSpacing(1, after: r)
        return v
    }

    /// A project's folder opened or closed in place.
    func ndFolder(_ pid: String, _ open: Bool) {
        nd.folders[pid] = open
        log.append("folder \(pid) \(open ? "open" : "closed")")
        ndAgain()
    }

    /// The folder icon of the small window: every project, its page one press away, then New project.
    func ndRailProjects() {
        guard let st = current, let from = rows["projects"] else { return }
        let m = NSMenu()
        for p in ndBoxProjects(st) { m.addItem(MenuAction.item(p.name) { [weak self] in self?.show(project: p.id) }) }
        if !st.projects.isEmpty { m.addItem(.separator()) }
        m.addItem(MenuAction.item(t("nd.newProject")) { [weak self] in self?.ndNewProject() })
        m.popUp(positioning: nil, at: NSPoint(x: from.bounds.width + 4, y: 0), in: from)
    }

    /// Settings, and the quiet menu beside it (a dot when something in it is new).
    func ndFootBuild(_ st: HubState) {
        let rail = ndRail, dot = host?.machinesDot() == true || Notices.shared.newCount > 0
        let sig = "nd|\(rail)|\(dot)|\(DeskView.partsCheck)"
        if let f = footBuilt, f.sig == sig, !foot.subviews.isEmpty { rows.merge(f.rows) { $1 }; return }
        foot.subviews.forEach { $0.removeFromSuperview() }
        let s = ndPageRow("settings", t("nav.settings"), icon: "settings", count: nil, a11y: t("nav.settings")) { [weak self] in self?.host?.openSettings("behavior") }
        let m = ndOpens(hstack([label("···", NSFont.systemFont(ofSize: 14, weight: .semibold), "tx2")], spacing: 0), key: "footMenu", fill: nil, ring: nil, radius: 8, insets: NSEdgeInsets(top: 4, left: 8, bottom: 6, right: 8), hover: "sel", a11y: t("nav.moreTip")) { [weak self] in
            guard let self, let from = self.rows["footMenu"], let st = self.current else { return }
            self.ndFootMenu(st).popUp(positioning: nil, at: NSPoint(x: 0, y: -4), in: from)
        }
        m.toolTip = t("nav.moreTip")
        m.setAccessibilityRole(.popUpButton)
        if dot {
            let d = Box(fill: "work", radius: 3)
            d.frame = NSRect(x: 24, y: 4, width: 6, height: 6)
            m.addSubview(d)
        }
        if rail {
            // The "..." above the gear, its own icon; the same menu by a right-click on the gear.
            s.menuItems = { [weak self] in self.flatMap { d in d.current.map { d.ndFootMenu($0) } } }
            s.frame = NSRect(x: 0, y: 0, width: 40, height: 32)
            s.translatesAutoresizingMaskIntoConstraints = false
            foot.addSubview(s)
            let dots = ndOpens(hstack([spring(), label("···", NSFont.systemFont(ofSize: 14, weight: .semibold), "tx2"), spring()], spacing: 0), key: "footMenu", fill: nil, ring: nil, radius: 8, insets: NSEdgeInsetsZero, hover: "sel", a11y: t("nav.moreTip")) { [weak self] in
                guard let self, let from = self.rows["footMenu"], let st = self.current else { return }
                self.ndFootMenu(st).popUp(positioning: nil, at: NSPoint(x: from.bounds.width + 4, y: 0), in: from)
            }
            if let hs = dots.subviews.first as? NSStackView, let a = hs.arrangedSubviews.first, let b = hs.arrangedSubviews.last { a.widthAnchor.constraint(equalTo: b.widthAnchor).isActive = true }
            dots.toolTip = t("nav.moreTip")
            dots.setAccessibilityRole(.popUpButton)
            if dot { let d = Box(fill: "work", radius: 3); d.frame = NSRect(x: 27, y: 4, width: 6, height: 6); dots.addSubview(d) }
            foot.addSubview(dots)
            NSLayoutConstraint.activate([s.leadingAnchor.constraint(equalTo: foot.leadingAnchor), s.trailingAnchor.constraint(equalTo: foot.trailingAnchor), s.bottomAnchor.constraint(equalTo: foot.bottomAnchor),
                                         dots.leadingAnchor.constraint(equalTo: foot.leadingAnchor), dots.trailingAnchor.constraint(equalTo: foot.trailingAnchor), dots.bottomAnchor.constraint(equalTo: s.topAnchor, constant: -4), dots.heightAnchor.constraint(equalToConstant: 32)])
        } else {
            // The terminal, one press away as it always was; "Desk" in the same sidebar comes back.
            let term = ndOpens(hstack([Icon("shell", "tx2", size: 16)], spacing: 0), key: "terminal", fill: nil, ring: nil, radius: 8, insets: NSEdgeInsets(top: 6, left: 8, bottom: 6, right: 8), hover: "sel", a11y: t("nd.terminal")) { [weak self] in self?.log.append("foot terminal"); self?.host?.toBoard() }
            term.toolTip = [t("nd.terminal"), KeyMap.shared.stroke("toggleDesk")?.symbols ?? ""].filter { !$0.isEmpty }.joined(separator: "  ")
            term.setContentHuggingPriority(.required, for: .horizontal)
            let l = hstack([s, term, m], spacing: 4)
            foot.addSubview(l)
            NSLayoutConstraint.activate([l.leadingAnchor.constraint(equalTo: foot.leadingAnchor), l.trailingAnchor.constraint(equalTo: foot.trailingAnchor), l.bottomAnchor.constraint(equalTo: foot.bottomAnchor)])
            s.setContentHuggingPriority(.init(1), for: .horizontal)
            m.setContentHuggingPriority(.required, for: .horizontal)
        }
        footBuilt = (sig, ["settings", "terminal", "footMenu"].reduce(into: [:]) { $0[$1] = rows[$1] })
    }

    /// What the top bar and the foot had that the new Desk shows nowhere: usage, the checker, what happened, the phone,
    /// a task with its plan written by hand, then the foot's own.
    func ndFootMenu(_ st: HubState) -> NSMenu {
        let m = NSMenu()
        if st.raw["usage"] is [String: Any] {
            m.addItem(MenuAction.item(t("nd.usage")) { [weak self] in guard let self, let v = self.rows["footMenu"] ?? self.rows["settings"] else { return }; self.openUsage(from: v) })
        }
        if st.checkerOn {
            let c = NSMenuItem(title: t("nd.checker", ["model": checkerChipValue(st)]), action: nil, keyEquivalent: "")
            c.submenu = checkerMenu(st)
            m.addItem(c)
        }
        let k = Notices.shared.newCount
        m.addItem(MenuAction.item(k > 0 ? t("nd.updatesN", ["n": "\(k)"]) : t("nd.updates")) { [weak self] in self?.showActivity() })
        m.addItem(MenuAction.item(t("nd.terminal")) { [weak self] in self?.log.append("foot terminal"); self?.host?.toBoard() })
        m.addItem(MenuAction.item(t("nd.phone")) { [weak self] in self?.log.append("foot phone"); self?.host?.phone() })
        m.addItem(.separator())
        m.addItem(MenuAction.item(t("nd.newTask")) { [weak self] in self?.host?.newWork(nil) })
        m.addItem(.separator())
        for i in footMenu().items { let c = i; c.menu?.removeItem(c); m.addItem(c) }
        return m
    }
}
