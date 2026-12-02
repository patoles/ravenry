// --screen home (scripts/sidetest.mjs; docs/NAVIGATION.md, the navigation
// picture A): the Desk as home, on the desk screen's board (plans of every
// state, the person's sessions in each state, 32 projects), with its
// settings file saying Open on: Desk.
//
// - The window opens on the Desk; its title says Desk.
// - The sidebar: Desk, Talk, Ideas, Rules, Ship, Pages on top with their
//   counts (the calls, the lead's model, the pages' own), the projects under
//   them grouped Needs you, Working, Waiting on others, Idle, New project,
//   and Settings with "Open on: Desk" at its foot.
// - Ideas, Rules and Ship open under the sidebar (the board's page view for
//   the Desk), named in the top bar; Pages lists the other pages, each
//   opening there too; Esc comes back to the Desk.
// - A project's row lights it and names it ("a project").
// - The foot opens Settings on Behavior; Open on: Projects is said there at
//   once and is where the next window opens.
// - New project and Trace leave the Desk for the board, with Back to the Desk.

import AppKit

extension SelfTestBoard {
    func screenHome() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk
        let hub = board.hub
        check("home_state", wait(20) { (hub.state?.works.count ?? 0) >= 4 && (hub.state?.projects.count ?? 0) >= 32 }, "\(hub.state?.projects.count ?? 0) projects")
        check("home_opens_on_desk", wait(5) { self.board.deskShown && !d.isHidden && d.sideKey == "desk" } && board.openOnWhere == "desk",
              "shown \(board.deskShown), open on \(board.openOnWhere), log \(board.log.filter { $0.hasPrefix("desk:") }.suffix(2))")
        settle(1)
        guard let st = hub.state else { return }
        check("home_title_desk", findLabel(d.top) { $0 == t("nav.desk") } && d.buttons["board"] == nil && d.rows["switcher"] == nil)
        // A control and a label never share a style (the maintainer, 2026-12-01: "Is it a button or not?"): a working line's
        // Open its chat is the blue link, its model plain grey metadata, regular weight, after a dot.
        if let (k, b) = d.buttons.first(where: { $0.key.hasPrefix("movingChat:") }) {
            let key = String(k.dropFirst("movingChat:".count))
            let model = st.deskSession(key)?.modelShort ?? "-"
            let lbl = d.rows["session:\(key)"].flatMap { r in textFields(r).first { $0.stringValue == model } }
            let w = (lbl?.font?.fontDescriptor.object(forKey: .traits) as? [NSFontDescriptor.TraitKey: Any])?[.weight] as? CGFloat ?? 1
            check("home_model_label_not_a_control", b.titleColor == "work" && lbl != nil && w < 0.1 && lbl?.textColor == Design.color("tx3"),
                  "chat \(b.titleColor ?? "-"), model \(model) found \(lbl != nil) weight \(w)")
        } else { check("home_model_label_not_a_control", false, "no working line") }

        // The pages on top, in the picture's order, the Desk lit.
        let keys = ["desk", "talk", "page:ideas", "page:rules", "page:ship", "page:pages"]
        let ys = keys.map { k in d.rows[k].map { $0.convert($0.bounds, to: d).minY } ?? -1 }
        check("home_side_pages", !ys.contains(-1) && ys == ys.sorted() && keys.allSatisfy { d.rows[$0]?.isDescendant(of: d.sidePages) == true } && d.sidePages.frame.maxY <= d.nav.frame.minY
              && d.rows["desk"]?.fill == "card", "\(zip(keys, ys).map { "\($0)=\(Int($1))" })")
        // The pages never scroll away: the projects' list scrolled to its end, every page row still whole in sight.
        if let doc = d.nav.documentView { d.nav.contentView.scroll(to: NSPoint(x: 0, y: max(0, doc.frame.height - d.nav.contentView.bounds.height))); d.nav.reflectScrolledClipView(d.nav.contentView) }
        settle(0.3)
        check("home_side_pages_pinned", keys.allSatisfy { k in d.rows[k].map { r in d.sidePages.bounds.contains(r.convert(r.bounds, to: d.sidePages)) && !r.isHiddenOrHasHiddenAncestor } ?? false }
              && d.nav.contentView.bounds.minY > 0, "list at \(d.nav.contentView.bounds.minY)")
        d.nav.contentView.scroll(to: .zero); d.nav.reflectScrolledClipView(d.nav.contentView)
        // Their counts: the calls Your calls shows, the lead's model, the pages' own words, the other pages.
        let calls = d.shownCalls(st, nil)
        let lead = ((st.raw["talk"] as? [String: Any])?["lead"] as? [String: Any])?["name"] as? String ?? "-"
        let ship = st.pages.first { $0.key == "ship" }.flatMap { DeskView.countWords($0) }
        let added = DeskView.addedPages(st).count
        check("home_side_counts", calls > 0 && findLabel(d.rows["desk"]!) { $0 == "\(calls)" } && findLabel(d.rows["talk"]!) { $0 == lead }
              && (ship.map { s in self.findLabel(d.rows["page:ship"]!) { $0 == s } } ?? true) && (added == 0 || findLabel(d.rows["page:pages"]!) { $0 == "\(added)" }),
              "calls \(calls), lead \(lead), ship \(ship ?? "none"), pages \(added)")
        // Idle folded at first (SESS-049, as the board's sidebar): its head with its count; opened to look at its lines.
        check("home_idle_folded_first", d.rows["fold:idle"] != nil && d.rows["project:map-sketch"] == nil, d.rows["fold:idle"]?.accessibilityLabel() ?? "no head")
        d.host?.setIdleOpen(true)
        _ = wait(3) { d.rows["project:map-sketch"] != nil }
        // The projects grouped as the board's sidebar puts them, each group's head in caps, the first "Projects · needs you".
        let heads = textFields(d.nav).map(\.stringValue).filter { $0 == $0.uppercased() && $0.count > 3 && !$0.contains(where: \.isNumber) }
        check("home_side_groups", heads.first == t("nav.needsYou").uppercased() && heads.contains(t("nav.working").uppercased()) && heads.last == t("nav.idle").uppercased(), heads.joined(separator: " | "))
        func y(_ id: String) -> CGFloat { d.rows["project:\(id)"].map { $0.convert($0.bounds, to: d.nav.documentView).minY } ?? -1 }
        let rank = { (id: String) in d.status(st, id, st.works, DeskView.openCalls(st)).rank }
        let ids = st.projects.map(\.id).sorted { y($0) < y($1) }
        let groupOf = { (r: Int) -> Int in r == 0 || r == 4 ? 0 : r == 1 ? 1 : r == 2 ? 2 : 3 }
        check("home_side_projects_in_groups", !ids.map(y).contains(-1) && ids.map { groupOf(rank($0)) } == ids.map { groupOf(rank($0)) }.sorted(),
              ids.prefix(12).map { "\($0):\(rank($0))" }.joined(separator: " "))
        // A project that needs you says its calls; one at work "working"; an idle one how long.
        let you = ids.first { rank($0) == 0 }, working = ids.first { rank($0) == 1 }
        check("home_side_project_words", you.map { p in self.findLabel(d.rows["project:\(p)"]!) { $0 == "\(max(1, d.shownCalls(st, p)))" } } ?? false
              && working.map { p in self.findLabel(d.rows["project:\(p)"]!) { $0.hasSuffix(t("desk.working")) } } ?? false
              && findLabel(d.rows["project:map-sketch"] ?? d) { $0 == "2 d" }, "\(you ?? "-") \(working ?? "-")")
        check("home_side_new_project", d.rows["newProject"] != nil && y("bike-routes") < (d.rows["newProject"].map { $0.convert($0.bounds, to: d.nav.documentView).minY } ?? 0))
        // The board's own pages that were at its sidebar's foot: a menu beside Settings, each opening on the board with Back
        // to the Desk.
        let fm = d.footMenu().items.filter { !$0.isSeparatorItem }.map(\.title)
        check("home_foot_menu", d.rows["footMenu"] != nil && fm.count == 6 && fm[0] == t("side.learn") && fm[1].hasPrefix(t("side.machines")) && fm[2] == t("side.phone") && fm[3] == t("side.alerts")
              && fm[4].hasPrefix(t("sess.manage")) && fm[5] == t("side.decisions"), fm.joined(separator: "|"))
        // A project's row has the board's project menu (SESS-030).
        let pm = d.projectMenu("paper-boat").items.filter { !$0.isSeparatorItem }.map(\.title)
        check("home_project_row_menu", d.rows["project:paper-boat"]?.menuItems != nil && pm.contains(t("sess.open")) && pm.contains(t("pp.openInTerminal")) && pm.contains(t("pp.newWorkIn", ["name": "paper-boat"])) && pm.contains(t("sess.manage")),
              pm.joined(separator: "|"))
        d.host?.boardPage("side.learn")
        check("home_foot_menu_learn", wait(4) { !self.board.deskShown && self.board.root.middle === self.board.learn && self.board.root.traceBack != nil })
        board.backToWork()
        _ = wait(3) { self.board.deskShown }
        check("home_foot_open_on", findLabel(d.foot) { $0 == t("nav.settings") } && findLabel(d.foot) { $0 == t("nav.openOn", ["where": t("set.openOnDesk")]) } && d.foot.frame.maxY <= d.bounds.height)
        homeShot("home-desk.png")

        // Ideas, Rules, Ship: under the sidebar, named in the top bar.
        for (key, name) in [("ideas", "Ideas"), ("rules", "Rules"), ("ship", "Ship")] {
            if let r = d.rows["page:\(key)"] { click(r) }
            let ok = wait(6) { d.page == key && d.pageView === self.board.deskFiles && self.board.deskFiles.key == key && self.board.deskFiles.view != nil }
            settle(0.6)
            check("home_\(key)_under_sidebar", ok && self.board.deskShown && !d.nav.isHidden && d.pageView?.frame.minX == DeskView.sideW && d.rows["page:\(key)"]?.fill == "card"
                  && findLabel(d.top) { $0 == name } && d.main.isHidden,
                  "page \(d.page ?? "-") key \(board.deskFiles.key) frame \(d.pageView?.frame ?? .zero)")
            homeShot("home-\(key).png")
        }
        check("home_page_esc_back", escKey() && wait(3) { d.page == nil && d.sideKey == "desk" && !d.main.isHidden && self.board.deskFiles.superview == nil })
        // Pages: the other pages listed; one opens under the sidebar too.
        if let r = d.rows["page:pages"] { click(r) }
        check("home_pages_list", wait(3) { d.page == "pages" } && findLabel(d.top) { $0 == t("nav.pages") }
              && !DeskView.addedPages(st).isEmpty && DeskView.addedPages(st).allSatisfy { d.rows["pages:\($0.key)"] != nil }, DeskView.addedPages(st).map(\.key).joined(separator: ","))
        homeShot("home-pages.png")
        if let p = DeskView.addedPages(st).first, let r = d.rows["pages:\(p.key)"] {
            r.press()
            check("home_pages_row_opens", wait(6) { d.page == p.key && d.pageView === self.board.deskFiles && self.board.deskFiles.key == p.key && self.board.deskFiles.view != nil } && findLabel(d.top) { $0 == p.label })
            settle(0.6)
            homeShot("home-page-reading.png")
        } else { check("home_pages_row_opens", false, "no page listed") }
        d.show(project: nil)

        // A project's row: lit and named ("a project").
        if let p = working, let r = d.rows["project:\(p)"] { click(r) }
        check("home_project_row", wait(3) { d.scope == working } && d.rows["project:\(working ?? "")"]?.fill == "card" && d.rows["desk"]?.fill == nil
              && findLabel(d.top) { $0 == st.project(working ?? "")?.name } && findLabel(d.top) { $0 == t("nav.aProject") })
        homeShot("home-project.png")
        if let r = d.rows["desk"] { click(r) }
        check("home_desk_row_back", wait(3) { d.scope == nil && d.sideKey == "desk" })

        // Talk from its row.
        if let r = d.rows["talk"] { click(r) }
        check("home_talk_row", wait(3) { d.talkShown && d.rows["talk"]?.fill == "card" } && findLabel(d.top) { $0 == t("nav.talk") })
        if let r = d.rows["desk"] { click(r) }
        _ = wait(3) { !d.talkShown }

        // The foot: Settings on Behavior; Open on: Projects there, said at the foot at once and where the next window opens.
        if let r = d.rows["settings"] { click(r) }
        check("home_foot_opens_behavior", wait(3) { self.board.log.last == "settings behavior" }, board.log.suffix(2).joined(separator: " | "))
        board.ws.settings.set(["openOn": "projects"])
        check("home_open_on_projects_said", wait(4) { self.findLabel(d.foot) { $0 == t("nav.openOn", ["where": t("set.openOnProjects")]) } } && board.openOnWhere == "projects")
        board.ws.settings.set(["openOn": "desk"])
        _ = wait(4) { self.findLabel(d.foot) { $0 == t("nav.openOn", ["where": t("set.openOnDesk")]) } }
        board.settings.window.orderOut(nil)

        // New project leaves the Desk for the board's page, with Back to the Desk; it brings the Desk back.
        if let r = d.rows["newProject"] { click(r) }
        check("home_new_project_page", wait(4) { !self.board.deskShown && self.board.root.middle === self.board.newProject && self.board.root.traceBack != nil })
        board.backToWork()
        check("home_back_to_desk", wait(3) { self.board.deskShown && d.sideKey == "desk" })

        homeProject(d, hub)
        homeRoutes(d, hub)

        // Light, as the picture's twin, the sidebar at its top.
        d.nav.contentView.scroll(to: .zero)
        d.nav.reflectScrolledClipView(d.nav.contentView)
        NSApp.appearance = NSAppearance(named: .aqua)
        settle(0.8)
        d.signature = ""
        d.update(hub.state)
        d.nav.contentView.scroll(to: .zero)
        d.nav.reflectScrolledClipView(d.nav.contentView)
        homeShot("home-desk-light.png")
        NSApp.appearance = NSAppearance(named: .darkAqua)
        settle(0.5)
    }

    /// A project's page (DeskProject.swift, the picture's A-project-mac.png): its head, Waiting on you, Moving, the
    /// brief and objectives, Sessions as Trace, Done; chat first: a session's or a piece of work's row opens its chat
    /// beside the page; Open in terminal leaves for the board and Back to the Desk comes back to the page.
    func homeProject(_ d: DeskView, _ hub: HubClient) {
        d.show(project: nil)
        if let r = d.rows["project:paper-boat"] { click(r) }
        check("pp_opens_from_row", wait(8) { d.scope == "paper-boat" && d.projectData != nil && d.rows["pp:work:" + ((d.projectData?["moving"] as? [[String: Any]])?.first?["id"] as? String ?? "-")] != nil },
              "scope \(d.scope ?? "-") data \(d.projectData != nil)")
        settle(0.6)
        guard let st = hub.state, let data = d.projectData else { return }
        let calls = d.projectCalls(st, "paper-boat")
        let moving = data["moving"] as? [[String: Any]] ?? []
        let sessions = data["sessions"] as? [[String: Any]] ?? []
        check("pp_head", findLabel(d.main) { $0 == "paper-boat" } && findLabel(d.main) { $0 == (data["folder"] as? String) } && d.rows["pp:terminal"] != nil && d.buttons["pp:newWork"]?.title == "+  " + t("pp.newWorkIn", ["name": "paper-boat"])
              && findLabel(d.main) { $0 == t("pp.moving", ["n": "\(moving.count)"]) } && findLabel(d.main) { $0 == t("pp.movingHead") } && !findLabel(d.top) { $0.hasPrefix("A calm little game") } && (calls.isEmpty || findLabel(d.main) { $0 == t("pp.needsYou", ["n": "\(calls.count)"]) }) && d.traceBar.isHidden,
              "\(calls.count) calls, \(moving.count) moving")
        check("pp_waiting_rows", calls.allSatisfy { d.rows["pp:call:\($0.key)"] != nil && d.buttons["pp:answer:\($0.key)"] != nil }, calls.map(\.key).joined(separator: ","))
        let m0 = moving.first ?? [:]
        let mid = m0["id"] as? String ?? "-"
        check("pp_moving_card", moving.allSatisfy { d.rows["pp:work:\($0["id"] as? String ?? "")"] != nil && d.buttons["pp:trace:\($0["id"] as? String ?? "")"] != nil }
              && (m0["session"] == nil || (d.buttons["pp:chat:\(mid)"] != nil && d.buttons["pp:steer:\(mid)"] != nil)) && findLabel(d.main) { $0 == t("pp.nOfNProven", ["n": "\((m0["proven"] as? NSNumber)?.intValue ?? 0)", "of": "\((m0["total"] as? NSNumber)?.intValue ?? 0)"]) },
              "\(moving.map { "\($0["id"] ?? "")|\($0["session"] ?? "no session")|\($0["stepText"] ?? "-")" })")
        let objs = data["objectives"] as? [[String: Any]] ?? []
        check("pp_brief_and_objectives", findLabel(d.main) { $0 == t("pp.brief") } && d.buttons["pp:brief"] != nil && objs.count >= 2
              && findLabel(d.main) { $0 == "TODO.md" } && findLabel(d.main) { $0 == "ROADMAP.md" }, "\(objs.map { $0["source"] ?? "" })")
        // Each objective's title whole (wrapped, never cut), every bar the same width at the same x.
        let meters = homeAllViews(d.main).compactMap { $0 as? DK.Meter }.filter { $0.color == "ok" && $0.frame.width > 20 }
        let mx = Set(meters.map { Int($0.convert($0.bounds, to: d).minX) }), mw = Set(meters.map { Int($0.frame.width) })
        check("pp_objectives_whole_and_aligned", objs.allSatisfy { o in (o["title"] as? String).map { t in self.textFields(d.main).contains { $0.stringValue == t } } ?? true } && meters.count == objs.count && mx.count == 1 && mw.count == 1,
              "meters \(meters.count) x \(mx) w \(mw)")
        check("pp_sessions_as_trace", !sessions.isEmpty && sessions.allSatisfy { x in let k = x["key"] as? String ?? ""; return d.rows["pp:session:\(k)"] != nil && d.rows["pp:schat:\(k)"] != nil && d.rows["pp:sterm:\(k)"] != nil }
              && findLabel(d.main) { $0 == t("pp.sessionsAsTrace") }, sessions.map { "\($0["key"] ?? "")" }.joined(separator: ","))
        homeShot("pp-mac-paper-boat.png")

        // Chat first: a session's row opens its chat beside the page, on Chat.
        if let k = sessions.first?["key"] as? String, let r = d.rows["pp:session:\(k)"] {
            r.press()
            check("pp_session_row_opens_chat", wait(5) { d.selectedSession == k && d.panelTab == .chat && d.chat?.key == k && d.detailFrame != nil && d.scope == "paper-boat" },
                  "selected \(d.selectedSession ?? "-") tab \(d.panelTab == .chat) chat \(d.chat?.key ?? "-") detail \(d.detailFrame.map { "\($0)" } ?? "none")")
            settle(1)
            homeShot("pp-mac-chat.png")
            check("pp_chat_panel_beside_page", (d.detailFrame?.minX ?? 0) >= d.main.frame.maxX && !d.main.isHidden)
            _ = escKey()
            _ = wait(3) { d.selectedSession == nil }
        }
        // The piece of work's card opens its chat too (its session), else its detail.
        if let r = d.rows["pp:work:\(mid)"] {
            r.press()
            let k = m0["session"] as? String
            check("pp_work_row_opens_chat", wait(5) { k != nil ? (d.selectedSession == k && d.panelTab == .chat) : d.selected == mid }, "session \(k ?? "none") selected \(d.selectedSession ?? d.selected ?? "-")")
            _ = escKey()
            _ = wait(3) { d.selectedSession == nil && d.selected == nil }
        }
        // Open in terminal: the session's tab on the board, Back to the Desk under it; back on the page.
        if let k = sessions.first?["key"] as? String, let b = d.rows["pp:sterm:\(k)"] {
            b.press()
            check("pp_open_in_terminal", wait(6) { !self.board.deskShown && self.board.frontKey == k && self.board.root.traceBack != nil }, "front \(board.frontKey ?? "-")")
            board.backToWork()
            check("pp_back_to_the_page", wait(4) { self.board.deskShown && d.scope == "paper-boat" })
        }

        // weather-widget: its piece of work ready, accepted here, then in Done; its row opens it in the panel.
        if let r = d.rows["project:weather-widget"] { click(r) }
        let ready = hub.state?.works.first { $0.project == "weather-widget" && $0.state == "ready" }
        check("pp_ready_section", wait(6) { d.scope == "weather-widget" && d.rows["pp:ready:\(ready?.id ?? "-")"] != nil }, "\(ready?.id ?? "no ready work")")
        if let id = ready?.id, let b = d.buttons["accept:\(id)"] { pressDesk(b) }
        check("pp_done_after_accept", wait(12) { d.rows["pp:done:\(ready?.id ?? "-")"] != nil } && findLabel(d.main) { $0 == t("pp.accepted") } && findLabel(d.main) { $0 == t("pp.done", ["n": "1"]) },
              d.log.suffix(3).joined(separator: " | "))
        settle(0.6)
        homeShot("pp-mac-done.png")
        if let r = d.rows["pp:done:\(ready?.id ?? "-")"] { r.press() }
        check("pp_done_row_opens_its_work", wait(4) { d.selected == ready?.id && d.detailFrame != nil })
        _ = escKey()
        // Reopen, so the board is as it was.
        if let id = ready?.id { hub.post("/api/works/reopen", ["id": id]) { _, _ in } }
        d.show(project: nil)
    }

    /// Routes from the Desk (docs/NAVIGATION.md): everything the Desk opens shows in its main area, its top bar and
    /// sidebar staying, the board's own sidebar and panel never shown while Open on is Desk; the head's back (or Cmd+[)
    /// returns where it came from.
    func homeRoutes(_ d: DeskView, _ hub: HubClient) {
        let b = board
        func inside() -> Bool {
            b.deskFrame && !b.deskShown && !d.isHidden && !d.nav.isHidden && !d.sidePages.isHidden && b.sidebar.isHidden && b.panel.isHidden
                && b.root.deskHole != nil && b.root.sheet.frame.minX >= DeskView.sideW - 1 && b.root.sheet.frame.minY >= DeskView.barH - 1
        }
        func said() -> String { "framed \(b.deskFrame) shown \(b.deskShown) old sidebar hidden \(b.sidebar.isHidden) panel hidden \(b.panel.isHidden) sheet \(b.root.sheet.frame) log \(b.log.suffix(2))" }
        func route(_ name: String, from: String?, picture: String? = nil, viaKey: Bool = false, _ open: () -> Void) {
            d.show(project: from)
            _ = wait(3) { self.board.deskShown && d.scope == from }
            let place = d.sideKey
            open()
            check("route_\(name)_inside_the_desk", wait(6) { inside() }, said())
            if let picture { settle(0.8); homeShot(picture) }
            if viaKey {
                // View, Back (Cmd+[): the menu's own item, its key Cmd+[.
                let item = NSApp.mainMenu?.items.flatMap { $0.submenu?.items ?? [] }.first { $0.action == #selector(AppDelegate.menuGoBack(_:)) }
                check("route_back_menu_item_cmd_bracket", item?.keyEquivalent == "[" && item?.keyEquivalentModifierMask == .command, "\(item?.keyEquivalent ?? "none") \(item?.keyEquivalentModifierMask.rawValue ?? 0)")
                NSApp.sendAction(#selector(AppDelegate.menuGoBack(_:)), to: NSApp.delegate, from: nil)
            } else if let bar = b.root.traceBack as? TraceBackBar, !bar.isHiddenOrHasHiddenAncestor { pressDesk(bar.back) } else { b.back() }
            check("route_\(name)_back_where_it_came_from", wait(4) { self.board.deskShown && !self.board.deskFrame && d.sideKey == place }, "\(d.sideKey) vs \(place), \(said())")
        }
        let st = hub.state
        let wk = st?.works.first { $0.project == "paper-boat" && $0.state != "accepted" }
        let sess = st?.projects.first { $0.id == "paper-boat" }?.sessions.first.map { "paper-boat/\($0.surfaceId)" }
        // Trace from the Desk's bar and from a piece of work: the terminal in the Desk's main area, "‹ paper-boat" at its head.
        route("trace_bar", from: nil) { if let r = d.rows["trace"] { r.press() } }
        route("trace_work", from: "paper-boat", picture: "route-trace.png") { d.host?.trace(wk) }
        route("trace_cmd_bracket", from: "paper-boat", viaKey: true) { d.host?.trace(wk) }
        if let k = sess { route("open_in_terminal", from: "paper-boat") { d.host?.openSession(k) } }
        // The pick viewer, a brief, a plan, the board's own pages, New project, a session picked from anywhere.
        // A real `ravenry pick` waiting for the person (desk-fixture.mjs deskRecommended), for its viewer.
        _ = ask(["do": "rec-start", "kind": "pick"])
        _ = wait(15) { hub.state?.checkpoints.contains { $0["kind"] as? String == "pick" && $0["state"] as? String == "open" } == true }
        let pick = hub.state?.checkpoints.first(where: { $0["kind"] as? String == "pick" && $0["state"] as? String == "open" })?["id"] as? String
        check("route_pick_viewer_has_a_pick", pick != nil, "\(hub.state?.checkpoints.map { "\($0["kind"] ?? "")/\($0["state"] ?? "")" } ?? [])")
        if let pick { route("pick_viewer", from: nil, picture: "route-pick.png") { d.host?.openPicker(pick) } }
        route("brief", from: "paper-boat") { d.host?.openBrief("paper-boat") }
        route("plan", from: "paper-boat") { d.host?.openSession("plan:paper-boat") }
        for key in ["side.learn", "side.machines", "side.alerts", "sessions", "decisions"] {
            route("board_page_\(key.replacingOccurrences(of: ".", with: "_"))", from: nil) { d.host?.boardPage(key) }
        }
        route("new_project", from: nil) { d.host?.newProject() }
        if let k = sess { route("pick_session_anywhere", from: nil) { self.board.pickSession(k, why: "notification") } }
        // Shift+Cmd+E with Open on: Desk: between the Desk and Trace, never the board's own window.
        d.show(project: nil)
        _ = key("E", [.command, .shift])
        check("route_shift_cmd_e_frames", wait(4) { inside() }, said())
        _ = key("E", [.command, .shift])
        check("route_shift_cmd_e_back", wait(4) { self.board.deskShown && !self.board.deskFrame })
        // A press in the sidebar while it frames: the Desk's own page again.
        d.host?.trace(wk)
        _ = wait(4) { inside() }
        if let r = d.rows["project:paper-boat"] { r.press() }
        check("route_sidebar_press_unframes", wait(4) { self.board.deskShown && !self.board.deskFrame && d.scope == "paper-boat" })
        d.show(project: nil)
    }

    func homeAllViews(_ v: NSView) -> [NSView] { [v] + v.subviews.flatMap { homeAllViews($0) } }

    func homeShot(_ name: String) {
        board.toastStack.clear()
        window.contentView?.layoutSubtreeIfNeeded()
        settle(0.4)
        picture(name)
        check("home_picture_\(name)", FileManager.default.fileExists(atPath: dir.appendingPathComponent(name).path), name)
    }
}
