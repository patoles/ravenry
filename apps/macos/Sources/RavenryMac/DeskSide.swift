// The Desk's sidebar (docs/NAVIGATION.md, the navigation picture A): the
// pages at the top (Desk, Talk, Ideas, Rules, Ship, Pages, each with its
// small count), then the projects grouped Needs you, Working, Waiting on
// others and Idle, New project, and at the foot Settings with where the
// window opens ("Open on: Desk"). The same on every page the Desk shows; the
// page shown is lit and named in the top bar.
//
// What it draws comes from the hub's state: the projects' status is the
// board's own (state.desk, DeskView.status), the counts are Your calls, the
// lead's model, the pages' own counts (state.pages) and the pages beside the
// shipped ones.

import AppKit

extension DeskView {
    /// The page shown, by the sidebar's key: "desk", "talk", "project:<id>", "page:<key>" (a page file, or "pages").
    var sideKey: String {
        if talkShown { return "talk" }
        // The Desk's own views (Activity) light the Desk; a page of your own (from Pages) lights Pages, its way back (the
        // sweep's notes, 2026-12-01).
        if let p = page { return DeskView.deskViews.contains(p) ? "desk" : DeskView.pinnedPages.contains(p) ? "page:\(p)" : "page:pages" }
        if let s = scope { return "project:\(s)" }
        return "desk"
    }

    /// The pages with a row of their own in the sidebar.
    static let pinnedPages: Set<String> = ["ideas", "rules", "ship", "pages"]

    /// The Desk's own views shown in its place, never a page file (docs/NOTIFICATIONS.md: "Updates · N" opens the day's
    /// Activity in the Desk's place): the Desk row lit, and their back, Esc, Cmd+[ and Cmd+W go to the Desk.
    static let deskViews: Set<String> = ["activity"]

    /// Back from the page shown: a page of your own to Pages, where it was opened from; the sidebar's pages and the
    /// Desk's own views to the Desk.
    func pageBack() {
        if let p = page, !DeskView.pinnedPages.contains(p), !DeskView.deskViews.contains(p) { showPage("pages") } else { show(project: nil) }
    }

    /// The page's name in the top bar, and the grey words after it ("a project").
    func topTitle(_ st: HubState) -> (String, String?) {
        if framed { return (scope.flatMap { st.project($0)?.name } ?? t("nav.desk"), framedWhat) }
        if nd.first != nil { return (t("nd.firstName"), nil) }
        if talkShown { return (t("nav.talk"), nil) }
        if let p = page {
            if p == "pages" { return (t("nav.pages"), nil) }
            if p == "activity" { return (t("activity.title"), nil) }
            return (st.pages.first { $0.key == p }?.label ?? p, nil)
        }
        if let s = scope { return (st.project(s)?.name ?? s, t("nav.aProject")) }
        return (t("nav.desk"), nil)
    }

    /// A page's count as the sidebar says it: "3", "1 new", "3 to push"; nil at 0.
    static func countWords(_ p: NavPage) -> String? {
        guard let n = p.number, n > 0 else { return nil }
        guard let l = p.countLabel, !l.isEmpty else { return "\(n)" }
        return t("nav.pageCount", ["n": "\(n)", "what": l])
    }

    /// The pages besides the shipped ones (Ideas, Objectives, Plans, Rules, Ship): the ones Pages lists.
    static func addedPages(_ st: HubState) -> [NavPage] {
        st.pages.filter { !($0.slot != nil && $0.origin != "project") }
    }

    /// A row of the sidebar: its icon or dot, its name, its count at the right.
    private func sideRow(_ key: String, _ name: String, icon: String? = nil, dot: String? = nil, count: [NSView?], a11y: String) -> DeskPress {
        let on = sideKey == key
        let r = DeskPress(fill: on ? "card" : nil, radius: 8)
        let mark: NSView? = icon.map { Icon($0, on ? "tx" : "tx2", size: 15) } ?? dot.map { DK.dot($0, 7) }
        let name = yields(label(name, Fonts.pt(14, on ? .semibold : .regular), "tx"))
        let line = hstack([mark, name, spring()] + count, spacing: icon != nil ? 11 : 10, insets: NSEdgeInsets(top: 0, left: icon != nil ? 10 : 11, bottom: 0, right: 10))
        r.addSubview(line)
        line.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([line.leadingAnchor.constraint(equalTo: r.leadingAnchor), line.trailingAnchor.constraint(equalTo: r.trailingAnchor),
                                     line.centerYAnchor.constraint(equalTo: r.centerYAnchor)])
        // One height for every row, with a count or without (the picture's 34).
        r.heightAnchor.constraint(equalToConstant: 34).isActive = true
        r.key = key
        r.setAccessibilityRole(.button)
        r.setAccessibilityLabel(a11y)
        r.toolTip = nil
        rows[key] = r
        return r
    }

    private func count(_ s: String, _ color: String = "tx3", bold: Bool = false) -> NSTextField {
        fixedLabel(s, Fonts.pt(12.5, bold ? .semibold : .medium).withTabularDigits, color)
    }

    /// The sidebar, top to bottom: the pages (pinned at its top, never scrolled away), then the projects in their groups
    /// and New project (the list that scrolls between the pages and the foot).
    func sideAll(_ st: HubState, _ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession]) -> (pages: NSView, list: [NSView]) {
        // What the pinned pages say: built again only when it changed (each build drew them anew, and the window laid out,
        // drew and gave cursor rects to their new views again).
        let n = shownCalls(st, nil)
        let lead = (st.raw["talk"] as? [String: Any])?["lead"] as? [String: Any]
        let pinned = [("ideas", "nav-ideas"), ("rules", "nav-rules"), ("ship", "nav-ship")].map { key, icon in (key, icon, st.pages.first { $0.key == key }) }
        let added = DeskView.addedPages(st).count
        let fromTalk = DeskView.fromTalkCount(st)
        let pagesSig = DeskView.sigOf([n, lead?["name"] as? String ?? "", lead?["family"] as? String ?? "", added, sideKey, fromTalk,
                                       pinned.map { [$0.0, $0.2?.label ?? "", $0.2.flatMap { DeskView.countWords($0) } ?? ""] }] as [Any])
        let pagesView = part("side:pages", pagesSig) { () -> NSView in
            var pages: [NSView] = []
            // Desk: the calls that wait (Your calls).
            let desk = sideRow("desk", t("nav.desk"), icon: "nav-desk", count: [n > 0 ? count("\(n)", "you", bold: true) : nil], a11y: t("nav.deskA11y", ["n": "\(n)"]))
            desk.onPress = { [weak self] in self?.show(project: nil) }
            pages.append(desk)
            // Talk: the lead's model with its family's dot.
            let talk = sideRow("talk", t("nav.talk"), icon: "ask",
                               count: [lead.map { DeskTalkPage.dot(TalkColor.of($0["family"] as? String), 7) }, lead.map { count($0["name"] as? String ?? "") }],
                               a11y: t("talk.rowA11y", ["model": lead?["name"] as? String ?? ""]))
            talk.toolTip = t("talk.rowTip")
            talk.onPress = { [weak self] in self?.showTalk() }
            pages.append(talk)
            // Ideas, Rules, Ship: their pages' own counts ("1 new", "3 to push"); Ideas what Talk found that waits there
            // ("2 from Talk", in Talk's purple), else its ideas' count.
            for (key, icon, row) in pinned {
                var words = row.flatMap { DeskView.countWords($0) }
                var countView = words.map { count($0) }
                if key == "ideas", fromTalk > 0 {
                    words = t("nav.fromTalk", ["n": "\(fromTalk)"])
                    let c = count(words!, bold: true)
                    c.textColor = TalkColor.fable
                    countView = c
                }
                let r = sideRow("page:\(key)", row?.label ?? t("nav.\(key)"), icon: icon, count: [countView], a11y: [row?.label ?? t("nav.\(key)"), words].compactMap { $0 }.joined(separator: ", "))
                r.onPress = { [weak self] in self?.showPage(key) }
                pages.append(r)
            }
            // Pages: the ones beside the shipped pages.
            let pr = sideRow("page:pages", t("nav.pages"), icon: "nav-pages", count: [added > 0 ? count("\(added)") : nil], a11y: "\(t("nav.pages")), \(added)")
            pr.onPress = { [weak self] in self?.showPage("pages") }
            pages.append(pr)
            return vstack(pages, spacing: 2)
        }
        var out: [NSView] = []

        // The projects, as the board's sidebar puts them (state.desk): Needs you, Working, Waiting on others, then Idle
        // (the most recent first, then the ones where nothing runs at all).
        let list = st.projects.map { p in (p, status(st, p.id, ws, calls)) }
        let many = { (id: String) in (st.deskStatus[id]?["n"] as? NSNumber)?.intValue ?? 0 }
        let order = { (a: (HubProject, ProjectStatus), b: (HubProject, ProjectStatus)) -> Bool in
            many(a.0.id) != many(b.0.id) ? many(a.0.id) > many(b.0.id) : a.0.name.localizedStandardCompare(b.0.name) == .orderedAscending
        }
        let you = list.filter { $0.1.rank == 0 || $0.1.rank == 4 }.sorted { a, b in
            let x = shownCalls(st, a.0.id), y = shownCalls(st, b.0.id)
            return x != y ? x > y : order(a, b)
        }
        let work = list.filter { $0.1.rank == 1 }.sorted(by: order)
        let wait = list.filter { $0.1.rank == 2 }.sorted(by: order)
        let idleAt = { (s: String?) in When.date(s)?.timeIntervalSince1970 ?? -.infinity }
        // A project made in the last day that has run nothing yet (New project, or Talk's Make the project): first under
        // Idle, tagged "new", in sight even while Idle is folded.
        let isNew = { (p: HubProject) -> Bool in p.sessions.isEmpty && (When.date(p.s("created")).map { When.now().timeIntervalSince($0) < 86400 } ?? false) }
        let fresh = list.filter { $0.1.rank >= 5 && isNew($0.0) }.sorted { (When.date($0.0.s("created")) ?? .distantPast) > (When.date($1.0.s("created")) ?? .distantPast) }
        let idle = list.filter { $0.1.rank == 5 && !isNew($0.0) }.sorted { a, b in idleAt(a.1.since) != idleAt(b.1.since) ? idleAt(a.1.since) > idleAt(b.1.since) : a.0.name < b.0.name }
        let quiet = list.filter { $0.1.rank >= 6 && !isNew($0.0) }.sorted { $0.0.name.localizedStandardCompare($1.0.name) == .orderedAscending }
        func prow(_ p: HubProject, _ s: ProjectStatus) -> NSView {
            // What the row says at its right: a project that needs you its calls ("2"), one at work "working", one idle
            // how long ("3 d"); the words the Desk said before stay its accessibility label.
            var words = s.words, color = s.color, dot: String? = s.color
            switch s.rank {
            case 0: words = "\(max(1, shownCalls(st, p.id)))"; color = "you"; dot = "you"
            case 5:
                dot = "idle"
                if s.color != "ok" { let a = When.ago(s.since); words = a.isEmpty ? "" : a == "now" ? t("desk.justNow") : a; color = "tx3" } else { words = t("nav.ready") }
            case 2: words = t("nav.waitingShort")
            case 6...: dot = "idle"
            default: break
            }
            if s.rank >= 5 && isNew(p) { words = t("nav.newProjectTag"); color = "ok" }
            let r = sideRow("project:\(p.id)", p.name, dot: dot, count: [words.isEmpty ? nil : count(words, color, bold: s.rank == 0)],
                            a11y: "\(p.name), \(s.rank >= 5 && isNew(p) ? t("nav.newProjectTag") : s.words.isEmpty ? t("desk.quiet") : s.words)")
            r.onPress = { [weak self] in self?.show(project: p.id) }
            // As the board's sidebar: a project on another machine says where it runs; its right-click menu (SESS-030).
            if let m = st.project(p.id)?.machine { r.toolTip = t("start.onMachine", ["machine": m]) }
            r.menuItems = { [weak self] in self?.projectMenu(p.id) }
            return r
        }
        var groups: [(String, [(HubProject, ProjectStatus)])] = []
        if !you.isEmpty { groups.append((t("nav.needsYou"), you)) }
        if !work.isEmpty { groups.append((t("nav.working"), work)) }
        if !wait.isEmpty { groups.append((t("nav.waiting"), wait)) }
        let idleAll = fresh + idle + quiet
        if !idleAll.isEmpty { groups.append((t("nav.idle"), idleAll)) }
        // Idle folds (SESS-049, as the board's sidebar): folded at every launch, its head "Idle ›" with its count a button
        // that opens it (the chevron turns down) and folds it back, for this launch only; open with no chevron when every
        // project is idle; folded, the idle project shown keeps its line under the head (showing it never opens Idle).
        // The others never fold.
        let idleFolds = !idleAll.isEmpty && groups.count > 1
        let idleIsOpen = host?.idleOpen() ?? false
        // Each group built again only when what its rows say changed (Idle folded or opened builds Idle alone).
        let rowSig = { (ps: [(HubProject, ProjectStatus)]) -> String in
            DeskView.sigOf(ps.map { p, s in [p.id, p.name, s.words, s.color, s.rank, When.ago(s.since), self.shownCalls(st, p.id), st.project(p.id)?.machine ?? "", self.sideKey == "project:\(p.id)", isNew(p)] as [Any] })
        }
        for (i, g) in groups.enumerated() {
            // The first group's head says these are the projects ("Projects · needs you").
            let head = i == 0 && g.0 != t("nav.needsYou") ? "\(t("nav.projects")) · \(g.0)" : g.0
            let isIdle = g.0 == t("nav.idle")
            if isIdle && idleFolds {
                let folded = !idleIsOpen
                out.append(part("side:idle", "\(head)|\(folded)|\(scope ?? "")|" + rowSig(g.1)) {
                    let h = DK.caps(head, "tx3")
                    let chev = Icon(folded ? "chevron" : "down", "tx3", size: 11)
                    let n = fixedLabel("\(g.1.count)", Fonts.pt(12.5, .medium).withTabularDigits, "tx3")
                    let hl = hstack([h, chev, spring(), n], spacing: 6, insets: NSEdgeInsets(top: 4, left: 11, bottom: 4, right: 10))
                    let hr = DeskPress(radius: 8)
                    hr.addSubview(hl)
                    hl.translatesAutoresizingMaskIntoConstraints = false
                    NSLayoutConstraint.activate([hl.leadingAnchor.constraint(equalTo: hr.leadingAnchor), hl.trailingAnchor.constraint(equalTo: hr.trailingAnchor),
                                                 hl.topAnchor.constraint(equalTo: hr.topAnchor), hl.bottomAnchor.constraint(equalTo: hr.bottomAnchor)])
                    hr.key = "fold:idle"
                    hr.setAccessibilityRole(.button)
                    hr.setAccessibilityLabel(t(folded ? "side.idleFolded" : "side.idleOpen", ["title": t("nav.idle"), "count": "\(g.1.count)"]))
                    hr.onPress = { [weak self] in
                        guard let self else { return }
                        self.log.append("idle \(folded ? "opened" : "folded")")
                        self.host?.setIdleOpen(folded)
                    }
                    rows["fold:idle"] = hr
                    let shown = folded ? g.1.filter { $0.0.id == scope || isNew($0.0) } : g.1
                    return vstack([hr] + shown.map { prow($0.0, $0.1) }, spacing: 1)
                })
                continue
            }
            out.append(part("side:\(g.0)", "\(head)|" + rowSig(g.1)) {
                let h = DK.caps(head, "tx3")
                let hh = hstack([h, spring()], spacing: 0, insets: NSEdgeInsets(top: 0, left: 11, bottom: 2, right: 0))
                return vstack([hh] + g.1.map { prow($0.0, $0.1) }, spacing: 1)
            })
        }
        // No project yet: what the list is for, as the board's sidebar says it (SESS-032), New project under it.
        if groups.isEmpty { out.append(DK.text(t("side.empty"), 12.5, "tx3")) }
        // New project, the list's last row (the same view from build to build).
        out.append(part("side:newProject", "") { () -> NSView in
            let np = DeskPress(radius: 8)
            let nl = hstack([Icon("plus", "tx3", size: 14), label(t("nav.newProject"), Fonts.pt(14), "tx3"), spring()], spacing: 11, insets: NSEdgeInsets(top: 8, left: 10, bottom: 8, right: 10))
            np.addSubview(nl)
            nl.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([nl.leadingAnchor.constraint(equalTo: np.leadingAnchor), nl.trailingAnchor.constraint(equalTo: np.trailingAnchor),
                                         nl.topAnchor.constraint(equalTo: np.topAnchor), nl.bottomAnchor.constraint(equalTo: np.bottomAnchor)])
            np.key = "newProject"
            np.setAccessibilityRole(.button)
            np.setAccessibilityLabel(t("nav.newProject"))
            np.toolTip = t("side.newProjectTip")
            np.onPress = { [weak self] in self?.host?.newProject() }
            rows["newProject"] = np
            return np
        })
        return (pagesView, out)
    }

    /// The sidebar's foot: three controls apart, each with its own edges on hover and the pointing hand: Settings (its
    /// icon and word; a press opens Settings on Behavior, where Open on is), the phone (the board's foot's phone mark:
    /// its card over the Desk above it, lit while open, a press again closing it) and the menu (···).
    func buildFoot() {
        // Built again only when what it shows changed (the phone's card open, a machine needing him).
        let sig = "\(host?.phoneOpen() ?? false)|\(host?.machinesDot() == true)"
        if let f = footBuilt, f.sig == sig, !DeskView.partsCheck, !foot.subviews.isEmpty { rows.merge(f.rows) { $1 }; return }
        defer { footBuilt = (sig, ["settings", "phone", "footMenu"].reduce(into: [:]) { $0[$1] = rows[$1] }) }
        foot.subviews.forEach { $0.removeFromSuperview() }
        let line = Box(fill: "sep")
        line.frame = NSRect(x: 0, y: 0, width: foot.bounds.width, height: 1)
        line.autoresizingMask = [.width]
        foot.addSubview(line)
        let b = DeskPress(radius: 8)
        let l = hstack([Icon("settings", "tx2", size: 15), fixedLabel(t("nav.settings"), Fonts.pt(14), "tx")],
                       spacing: 8, insets: NSEdgeInsets(top: 8, left: 10, bottom: 8, right: 12))
        b.addSubview(l)
        l.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([l.leadingAnchor.constraint(equalTo: b.leadingAnchor), l.trailingAnchor.constraint(equalTo: b.trailingAnchor),
                                     l.topAnchor.constraint(equalTo: b.topAnchor), l.bottomAnchor.constraint(equalTo: b.bottomAnchor)])
        b.key = "settings"
        b.hoverFill = "sel"
        b.setAccessibilityRole(.button)
        b.setAccessibilityLabel(t("nav.settings"))
        b.onPress = { [weak self] in self?.host?.openSettings("behavior") }
        rows["settings"] = b
        // The phone: the board's foot's mark, its icon and tooltip; its card opens over the Desk above it.
        let phone = DeskPress(radius: 8)
        let pl = hstack([Icon("phone", "tx2", size: 15)], spacing: 0, insets: NSEdgeInsets(top: 8, left: 9, bottom: 8, right: 9))
        phone.addSubview(pl)
        pl.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([pl.leadingAnchor.constraint(equalTo: phone.leadingAnchor), pl.trailingAnchor.constraint(equalTo: phone.trailingAnchor),
                                     pl.topAnchor.constraint(equalTo: phone.topAnchor), pl.bottomAnchor.constraint(equalTo: phone.bottomAnchor)])
        phone.key = "phone"
        phone.hoverFill = "sel"
        phone.held = host?.phoneOpen() ?? false
        phone.toolTip = t("side.phone")
        phone.setAccessibilityRole(.button)
        phone.setAccessibilityLabel(t("side.phone"))
        phone.onPress = { [weak self] in self?.log.append("foot phone"); self?.host?.phone() }
        rows["phone"] = phone
        // Beside it, the board's own pages that were at its sidebar's foot (Learn, Machines, Alerts): a menu, a dot on it
        // while a machine needs the person.
        let more = DeskPress(radius: 8)
        let dots = hstack([fixedLabel("···", Fonts.pt(16, .bold), "tx2")], spacing: 0, insets: NSEdgeInsets(top: 6, left: 10, bottom: 8, right: 10))
        more.addSubview(dots)
        dots.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([dots.leadingAnchor.constraint(equalTo: more.leadingAnchor), dots.trailingAnchor.constraint(equalTo: more.trailingAnchor),
                                     dots.topAnchor.constraint(equalTo: more.topAnchor), dots.bottomAnchor.constraint(equalTo: more.bottomAnchor)])
        if host?.machinesDot() == true {
            let d = Box(fill: "you", radius: 3.5)
            d.frame = NSRect(x: 26, y: 5, width: 7, height: 7)
            more.addSubview(d)
        }
        more.key = "footMenu"
        more.hoverFill = "sel"
        more.toolTip = t("nav.moreTip")
        more.setAccessibilityRole(.popUpButton)
        more.setAccessibilityLabel(t("nav.moreTip"))
        more.onPress = { [weak self, weak more] in
            guard let self, let more else { return }
            self.footMenu().popUp(positioning: nil, at: NSPoint(x: 0, y: more.bounds.height + 4), in: more)
        }
        rows["footMenu"] = more
        let line2 = hstack([b, spring(), phone, more], spacing: 6)
        foot.addSubview(line2)
        line2.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([line2.leadingAnchor.constraint(equalTo: foot.leadingAnchor), line2.trailingAnchor.constraint(equalTo: foot.trailingAnchor),
                                     line2.bottomAnchor.constraint(equalTo: foot.bottomAnchor, constant: -2)])
    }

    /// The foot's menu: what the board's sidebar foot and pages had that the Desk's sidebar shows nowhere else: Learn
    /// Ravenry, Machines, Alerts, Sessions and memory (its memory line). The decisions are Rules' (docs/NAVIGATION.md
    /// step 5).
    func footMenu() -> NSMenu {
        let m = NSMenu()
        for key in ["side.learn", "side.machines", "side.alerts"] {
            let title = t(key) + (key == "side.machines" && host?.machinesDot() == true ? "  ●" : "")
            m.addItem(MenuAction.item(title) { [weak self] in self?.log.append("foot \(key)"); self?.host?.boardPage(key) })
        }
        m.addItem(.separator())
        let mem = current?.memoryLine.map { " · " + t("side.memory", ["mem": $0]) } ?? ""
        m.addItem(MenuAction.item(t("sess.manage") + mem) { [weak self] in self?.log.append("foot sessions"); self?.host?.boardPage("sessions") })
        // Plans and Objectives are retired (docs/NAVIGATION.md step 6): a plan is a piece of work (Moving, its steps), an
        // objective a project's (its page); their old ways in land there (DeskBoard.swift deskRoute).
        return m
    }

    /// A project's right-click menu in the Desk's sidebar (the board's own, SESS-030): Open, Open the brief, Open in
    /// terminal, New work in it, Sessions and memory, New project.
    func projectMenu(_ pid: String) -> NSMenu {
        let m = NSMenu()
        m.addItem(MenuAction.item(t("sess.open")) { [weak self] in self?.show(project: pid) })
        if current?.project(pid)?.brief != nil { m.addItem(MenuAction.item(t("panel.openBrief")) { [weak self] in self?.host?.openBrief(pid) }) }
        m.addItem(MenuAction.item(t("pp.openInTerminal")) { [weak self] in self?.show(project: pid); self?.openInTerminal(pid) })
        m.addItem(MenuAction.item(t("pp.newWorkIn", ["name": current?.project(pid)?.name ?? pid])) { [weak self] in self?.host?.newWork(pid) })
        m.addItem(.separator())
        m.addItem(MenuAction.item(t("sess.manage")) { [weak self] in self?.host?.boardPage("sessions") })
        m.addItem(MenuAction.item(t("side.newProjectDots")) { [weak self] in if DeskView.newDesk { self?.ndNewProject() } else { self?.host?.newProject() } })
        return m
    }

    /// Pages: the pages besides Ideas, Rules and Ship, each opening under the sidebar.
    func pagesList(_ st: HubState) -> [NSView] {
        let rowsOf = DeskView.addedPages(st)
        var out: [NSView] = [vstack([label(t("nav.pages"), Fonts.pt(26, .bold)), DK.text(t("nav.pagesSub"), 13.5, "tx2")], spacing: 4)]
        if rowsOf.isEmpty { out.append(DK.text(t("nav.noPages"), 14, "tx2")); return out }
        var lines: [NSView] = []
        let icons = ["target": "nav-objectives", "plans": "nav-plans", "idea": "nav-ideas", "rules": "nav-rules", "ship": "nav-ship"]
        for (i, p) in rowsOf.enumerated() {
            let r = DeskPress(radius: 0)
            let n = DeskView.countWords(p)
            let sub = p.project.flatMap { pid in st.project(pid)?.name ?? pid }
            let words = vstack([label(p.label, Fonts.pt(14.5, .semibold)), sub.map { label($0, Fonts.pt(12.5), "tx3") }], spacing: 2)
            let l = hstack([Icon(icons[p.icon] ?? "nav-pages", "tx2", size: 15), words, spring(), n.map { count($0) }, Icon("chevron", "tx3", size: 11)], spacing: 12,
                           insets: NSEdgeInsets(top: 12, left: 16, bottom: 12, right: 16))
            r.addSubview(l)
            l.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([l.leadingAnchor.constraint(equalTo: r.leadingAnchor), l.trailingAnchor.constraint(equalTo: r.trailingAnchor),
                                         l.topAnchor.constraint(equalTo: r.topAnchor), l.bottomAnchor.constraint(equalTo: r.bottomAnchor)])
            r.key = "pages:\(p.key)"
            r.setAccessibilityRole(.button)
            r.setAccessibilityLabel([p.label, n, sub].compactMap { $0 }.joined(separator: ", "))
            r.onPress = { [weak self] in self?.showPage(p.key) }
            rows["pages:\(p.key)"] = r
            if i > 0 { let s = Box(fill: "sep"); s.translatesAutoresizingMaskIntoConstraints = false; s.heightAnchor.constraint(equalToConstant: 1).isActive = true; lines.append(s) }
            lines.append(r)
        }
        let card = boxed(vstack(lines, spacing: 0), fill: "sheet", ring: "sheet-ring", radius: 14, insets: NSEdgeInsetsZero)
        out.append(card)
        return out
    }
}
