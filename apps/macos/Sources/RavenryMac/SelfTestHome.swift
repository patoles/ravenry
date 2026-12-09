// --screen home (scripts/sidetest.mjs; docs/NAVIGATION.md, the navigation
// picture A): the Desk as home, on the desk screen's board (plans of every
// state, the person's sessions in each state, 32 projects), with its
// settings file saying Open on: Desk.
//
// - The window opens on the Desk; its title says Desk.
// - The sidebar: Desk, Talk, Ideas, Rules, Ship, Pages on top with their
//   counts (the calls, the lead's model, the pages' own), the projects under
//   them grouped Needs you, Working, Waiting on others, Idle, New project,
//   and at its foot three controls apart, Settings, the phone and the menu
//   (···), each with its own edges on hover; the phone opens its card over the
//   Desk above it, a press again or Esc closing it, the Desk as it was.
// - The launch with a session typed to just before in its terminal tab (the
//   hub's openOn): the Desk in front, that session's chat open beside it,
//   never its tab.
// - Ideas, Rules and Ship open under the sidebar (the board's page view for
//   the Desk), named in the top bar; Pages lists the other pages, each
//   opening there too; Esc comes back to the Desk.
// - A project's row lights it and names it ("a project").
// - The foot opens Settings on Behavior, where Open on: Projects is where
//   the next window opens.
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
        // The launch (2026-12-02, "Reopening opening on the console view"): garden-planner, typed to in its terminal tab
        // just before, is the hub's openOn; the Desk stays in front with its chat open beside it, never its tab.
        let oo = st.openOn, ok = oo?.key ?? "-"
        check("home_launch_typed_in_its_tab", oo?.why == "typed" && oo?.projectId == "garden-planner" && st.find(ok)?.session.pane != nil,
              "openOn \(oo.map { "\($0.key ?? $0.projectId) (\($0.why))" } ?? "none") pane \(st.find(ok)?.session.pane ?? "none")")
        check("home_launch_desk_in_front", board.deskShown && !board.deskFrame && !d.isHidden && board.root.traceBack == nil
              && !board.log.contains { $0.hasPrefix("desk: framed") } && !board.log.contains { $0.hasPrefix("session open on") },
              "framed \(board.deskFrame), log \(board.log.filter { $0.hasPrefix("desk:") || $0.hasPrefix("open on") || $0.hasPrefix("session ") }.prefix(6))")
        let inWork = (st.deskSession(ok).map { d.detailsWork(st, $0) != nil } ?? true) ? st.works.first { w in w.id == d.selected && w.sessions.contains { "garden-planner/\($0["surfaceId"] as? String ?? "")" == ok } } : nil
        check("home_launch_chat_beside_desk", (d.selectedSession == ok && d.panelTab == .chat && d.chat?.key == ok) || inWork != nil,
              "selected \(d.selectedSession ?? d.selected ?? "none"), tab \(d.panelTab == .chat ? "chat" : "other"), log \(board.log.filter { $0.hasPrefix("open on") }.prefix(3))")
        homeShot("home-launch-chat.png")
        d.show(project: nil)
        settle(0.5)
        check("home_title_desk", findLabel(d.top) { $0 == t("nav.desk") } && d.buttons["board"] == nil && d.rows["switcher"] == nil)
        // A control and a label never share a style (the maintainer, 2026-12-01: "Is it a button or not?"): a working line's
        // Open its chat is the blue link, its model plain grey metadata, regular weight, after a dot.
        if let (k, b) = d.buttons.first(where: { $0.key.hasPrefix("movingChat:") }) {
            let key = String(k.dropFirst("movingChat:".count))
            let model = d.anySession(st, key)?.modelShort ?? "-"
            // The row that holds this link: a session's row, or a piece of work's row (its worker's chat, DESK-039).
            let row = d.rows["session:\(key)"] ?? d.rows.values.first { b.isDescendant(of: $0) }
            let lbl = row.flatMap { r in textFields(r).first { $0.stringValue == model } }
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
        // One count: the Dock's badge is the Desk's calls (the sweep's notes: the Desk said 7, the Dock 6).
        check("home_dock_badge_is_the_desks_count", wait(5) { NSApp.dockTile.badgeLabel == DockBadge.label(d.shownCalls(hub.state!, nil)) },
              "badge \(NSApp.dockTile.badgeLabel ?? "none") desk \(d.shownCalls(hub.state!, nil)) hub \(hub.state?.counts["you"] ?? -1)")
        // Plans and Objectives retired (step 6): never in the foot's menu.
        let planObj = (hub.state?.pages ?? []).filter { $0.slot != nil && $0.origin != "project" && ($0.icon == "plans" || $0.icon == "target") }.map(\.label)
        check("home_foot_menu_no_plans_objectives", !planObj.isEmpty && planObj.allSatisfy { !fm.contains($0) }, "\(planObj) in \(fm)")
        // Decisions are Rules' now (step 5): never in the foot's menu.
        check("home_foot_menu", d.rows["footMenu"] != nil && fm.count == 4 && fm[0] == t("side.learn") && fm[1].hasPrefix(t("side.machines")) && fm[2] == t("side.alerts")
              && fm[3].hasPrefix(t("sess.manage")) && !fm.contains(t("side.decisions")) && !fm.contains(t("side.phone")), fm.joined(separator: "|"))
        // A project's row has the board's project menu (SESS-030).
        let pm = d.projectMenu("paper-boat").items.filter { !$0.isSeparatorItem }.map(\.title)
        check("home_project_row_menu", d.rows["project:paper-boat"]?.menuItems != nil && pm.contains(t("sess.open")) && pm.contains(t("pp.openInTerminal")) && pm.contains(t("pp.newWorkIn", ["name": "paper-boat"])) && pm.contains(t("sess.manage")),
              pm.joined(separator: "|"))
        d.host?.boardPage("side.learn")
        check("home_foot_menu_learn", wait(4) { !self.board.deskShown && self.board.root.middle === self.board.learn && self.board.root.traceBack != nil })
        board.backToWork()
        _ = wait(3) { self.board.deskShown }
        homeFoot(d)
        homeShot("home-desk.png")

        // Ideas, Rules, Ship: under the sidebar, named in the top bar.
        for (key, name) in [("ideas", "Ideas"), ("rules", "Rules"), ("ship", "Ship")] {
            if let r = d.rows["page:\(key)"] { click(r) }
            // Ideas and Rules are the Desk's own (DeskIdeas.swift, DeskRules.swift): drawn in its column, never a page file.
            let native = DeskView.nativePages.contains(key)
            let ok = native ? wait(6) { d.page == key && d.pageView == nil && self.board.deskFiles.superview == nil && !d.main.isHidden && d.main === d.pageColumn }
                : wait(6) { d.page == key && d.pageView === self.board.deskFiles && self.board.deskFiles.key == key && self.board.deskFiles.view != nil }
            settle(0.6)
            check("home_\(key)_under_sidebar", ok && self.board.deskShown && !d.nav.isHidden && (native ? d.main.frame.minX >= DeskView.sideW : d.pageView?.frame.minX == DeskView.sideW) && d.rows["page:\(key)"]?.fill == "card"
                  && findLabel(d.top) { $0 == name } && (native ? !d.main.isHidden : d.main.isHidden),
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
        check("home_open_on_projects_set", wait(4) { self.board.openOnWhere == "projects" } && d.foot.subviews.flatMap { self.presses($0) }.count == 3
              && !findLabel(d.foot) { $0.hasPrefix(t("nav.openOn", ["where": ""])) })
        board.ws.settings.set(["openOn": "desk"])
        _ = wait(4) { self.board.openOnWhere == "desk" }
        board.settings.window.orderOut(nil)
        homeUpgradedOpenOn()

        // New project leaves the Desk for the board's page, with Back to the Desk; it brings the Desk back.
        if let r = d.rows["newProject"] { click(r) }
        check("home_new_project_page", wait(4) { !self.board.deskShown && self.board.root.middle === self.board.newProject && self.board.root.traceBack != nil })
        board.backToWork()
        check("home_back_to_desk", wait(3) { self.board.deskShown && d.sideKey == "desk" })

        homeProject(d, hub)
        homeIdeas(d, hub)
        homeRules(d, hub)
        homeRoutes(d, hub)
        homeRoutesKept(d, hub)
        homeGaps(d, hub)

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

    /// The controls inside a view (the foot's: DeskPress).
    func presses(_ v: NSView) -> [DeskPress] { (v as? DeskPress).map { [$0] } ?? v.subviews.flatMap { presses($0) } }

    /// The sidebar's foot (2026-12-02, "Are those 3 buttons or bad design?", then "there's no phone button on the new
    /// version, its an important feature"): exactly three controls, Settings (its icon and word), the phone (its icon,
    /// "Open on your phone" its tooltip) and the menu (···), apart, each lit on hover (its own edges) with the pointing
    /// hand; no Open on words.
    func homeFoot(_ d: DeskView) {
        d.layoutSubtreeIfNeeded()
        let ps = presses(d.foot)
        let set = d.rows["settings"], phone = d.rows["phone"], more = d.rows["footMenu"]
        let fr = { (p: DeskPress?) in p.map { $0.convert($0.bounds, to: d.foot) } ?? .zero }
        check("home_foot_three_controls", ps.count == 3 && set != nil && phone != nil && more != nil && [set, phone, more].allSatisfy { p in ps.contains { $0 === p } }
              && fr(set).maxX + 8 < fr(phone).minX && fr(phone).maxX + 4 <= fr(more).minX && fr(set).width < d.foot.bounds.width / 2
              && fr(phone).width >= 28 && fr(phone).height >= 28 && d.foot.frame.maxY <= d.bounds.height,
              "\(ps.map(\.key)) settings \(fr(set)) phone \(fr(phone)) menu \(fr(more)) foot \(d.foot.bounds.width)")
        let words = textFields(d.foot).map(\.stringValue)
        check("home_foot_words", words.contains(t("nav.settings")) && words.contains("···") && words.count == 2 && set?.accessibilityLabel() == t("nav.settings")
              && phone?.accessibilityLabel() == t("side.phone") && phone?.toolTip == t("side.phone") && phone?.accessibilityRole() == .button,
              "\(words.joined(separator: "|")) phone \(phone?.toolTip ?? "-")")
        var lit: [String] = []
        for p in [set, phone, more].compactMap({ $0 }) {
            let e = { (type: NSEvent.EventType) in NSEvent.enterExitEvent(with: type, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil, eventNumber: 0, trackingNumber: 0, userData: nil) }
            if let en = e(.mouseEntered) { p.mouseEntered(with: en) }
            let on = p.fill
            if let ex = e(.mouseExited) { p.mouseExited(with: ex) }
            lit.append("\(p.key) \(on ?? "none")/\(p.fill ?? "none") tracked \(p.trackingAreas.contains { $0.owner === p })")
        }
        check("home_foot_each_lit_on_hover", lit.count == 3 && lit.allSatisfy { $0.contains(" sel/none tracked true") }, lit.joined(separator: "; "))
        // The foot as it shows, one control lit (its edges), for the picture.
        if let s = set, let en = NSEvent.enterExitEvent(with: .mouseEntered, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil, eventNumber: 0, trackingNumber: 0, userData: nil) { s.mouseEntered(with: en) }
        settle(0.3)
        homeShot("home-foot-settings-hover.png")
        if let s = set, let ex = NSEvent.enterExitEvent(with: .mouseExited, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil, eventNumber: 0, trackingNumber: 0, userData: nil) { s.mouseExited(with: ex) }
        settle(0.2)
        homeShot("home-foot-rest.png")
        if let p = phone, let en = NSEvent.enterExitEvent(with: .mouseEntered, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil, eventNumber: 0, trackingNumber: 0, userData: nil) { p.mouseEntered(with: en) }
        settle(0.3)
        homeShot("home-foot-phone-hover.png")
        if let p = phone, let ex = NSEvent.enterExitEvent(with: .mouseExited, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil, eventNumber: 0, trackingNumber: 0, userData: nil) { p.mouseExited(with: ex) }
        homePhone(d)
    }

    /// The foot's phone button opens what the board's foot's phone mark opened: the phone card, over the Desk (its
    /// sidebar and page staying as they were), its foot just above the button, the button lit while it is open; a press
    /// on the button again closes it, as does Esc, back on the Desk as it was. Nothing of the board framed.
    func homePhone(_ d: DeskView) {
        let pc = board.phoneCard
        let sideKey = d.sideKey, page = d.page
        guard let p = d.rows["phone"] else { check("home_foot_phone_opens_card", false, "no phone button"); return }
        click(p)
        let open = wait(3) { pc.isOpen }
        settle(0.6)
        let bt = d.rows["phone"].map { $0.convert($0.bounds, to: board.root) } ?? .zero
        let cf = pc.frame
        let above = board.root.isFlipped ? cf.maxY <= bt.minY && cf.maxY >= bt.minY - 20 : cf.minY >= bt.maxY && cf.minY <= bt.maxY + 20
        check("home_foot_phone_opens_card", open && board.deskShown && !board.deskFrame && board.root.traceBack == nil && d.sideKey == sideKey && d.page == page
              && pc.superview === board.root && above && d.rows["phone"]?.held == true && d.rows["phone"]?.fill == "sel",
              "open \(open) desk \(board.deskShown) framed \(board.deskFrame) card \(cf) button \(bt) lit \(d.rows["phone"]?.fill ?? "none") \(board.log.suffix(3).joined(separator: " | "))")
        homeShot("home-phone-card.png")
        // A press on the button again closes it (the outside-press watch leaves the button its own press).
        if let p = d.rows["phone"] { board.pressOutsideCheck(at: p.convert(NSPoint(x: p.bounds.midX, y: p.bounds.midY), to: nil)); click(p) }
        check("home_foot_phone_press_again_closes", wait(3) { !pc.isOpen } && board.deskShown && d.rows["phone"]?.held == false && d.rows["phone"]?.fill == nil,
              "open \(pc.isOpen) lit \(d.rows["phone"]?.fill ?? "none")")
        // Esc closes it too: the Desk as it was.
        if let p = d.rows["phone"] { click(p) }
        _ = wait(3) { pc.isOpen }
        check("home_foot_phone_esc_back", pc.isOpen && escKey() && wait(3) { !pc.isOpen } && board.deskShown && !board.deskFrame && d.sideKey == sideKey && d.page == page
              && d.rows["phone"]?.held == false, "open \(pc.isOpen) side \(d.sideKey ?? "-")")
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
        check("pp_head", findLabel(d.main) { $0 == "paper-boat" } && (findLabel(d.main) { $0 == (data["folder"] as? String) } || d.buttons["pp:folder"]?.title == (data["folder"] as? String)) && d.rows["pp:terminal"] != nil && d.buttons["pp:newWork"]?.title == "+  " + t("pp.newWorkIn", ["name": "paper-boat"])
              && findLabel(d.main) { $0 == t("pp.moving", ["n": "\(moving.count)"]) } && findLabel(d.main) { $0 == t("pp.movingHead") } && !findLabel(d.top) { $0.hasPrefix("A calm little game") } && (calls.isEmpty || findLabel(d.main) { $0 == t("pp.needsYou", ["n": "\(calls.count)"]) }) && d.traceBar.isHidden,
              "\(calls.count) calls, \(moving.count) moving")
        // Answer at the card's right edge (the sweep's notes, 2026-12-01: it floated mid-row).
        d.layoutSubtreeIfNeeded()
        check("pp_answer_at_the_right_edge", calls.allSatisfy { c in
            guard let card = d.rows["pp:call:\(c.key)"], let b = d.buttons["pp:answer:\(c.key)"] else { return false }
            return card.bounds.maxX - b.convert(b.bounds, to: card).maxX <= 16
        }, calls.map(\.key).joined(separator: ","))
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
            // Kept from the old panel (docs/NAVIGATION.md Carried over): Hand off now and Close session in its "···".
            let sm = d.current.flatMap { st in d.anySession(st, k) }.map { d.sessionMenu(d.current!, $0).items.filter { !$0.isSeparatorItem }.map(\.title) } ?? []
            check("pp_panel_hand_off_close", d.rows["sessionMenu:\(k)"] != nil && sm.contains(t("desk.handOffNow")) && sm.contains(t("pp.openInTerminal")), sm.joined(separator: "|"))
            // The folder opens in Finder (kept, SESS-046): a link in the control style (not pressed here: no Finder window).
            check("pp_folder_opens_finder", d.buttons["pp:folder"]?.titleColor == "work" && d.buttons["pp:folder"]?.toolTip == t("project.openFolder"), d.buttons["pp:folder"]?.title ?? "none")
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
        // An idle project's page is never empty: Talk about it fills Talk's box for the person to finish (translated from
        // the old Continue and Revive).
        if let idle = hub.state?.projects.first(where: { p in !(hub.state?.works.contains { $0.project == p.id && $0.state != "accepted" } ?? false) && d.shownCalls(hub.state!, p.id) == 0 && p.machine == nil }) {
            d.show(project: idle.id)
            _ = wait(8) { d.projectData != nil && d.scope == idle.id && d.rows["pp:talkAbout"] != nil }
            settle(0.4)
            homeShot("pp-mac-idle.png")
            check("pp_idle_page", d.rows["pp:talkAbout"] != nil, idle.id)
            // What it says is true: with a session of it working outside a piece of work, "Working" and each such
            // session with what it does now, never "nothing moves"; with none, that it is quiet.
            let ppSessions = d.projectData?["sessions"] as? [[String: Any]] ?? []
            let workingKeys = ppSessions.filter { ($0["state"] as? String) == "working" }.compactMap { $0["key"] as? String }
            let saysNothing = findLabel(d.main) { $0 == t("pp.nothingMoves") }
            check("pp_idle_page_says_what_works", workingKeys.isEmpty
                  ? saysNothing
                  : !saysNothing && findLabel(d.main) { $0 == t("desk.moving") } && workingKeys.allSatisfy { d.rows["pp:working:\($0)"] != nil },
                  "\(idle.id): working \(workingKeys) nothing-moves \(saysNothing)")
            d.rows["pp:talkAbout"]?.press()
            check("pp_talk_about_it", wait(3) { d.talkShown && d.talkPage.field.stringValue.contains(idle.name) }, d.talkPage.field.stringValue)
            d.talkPage.field.stringValue = ""
            // No brief: Draft it in Talk (translated from Write the brief).
            if d.projectData?["brief"] == nil || d.projectData?["brief"] is NSNull {
                d.show(project: idle.id)
                _ = wait(8) { d.buttons["pp:draftBrief"] != nil }
                if let b = d.buttons["pp:draftBrief"] { pressDesk(b) }
                check("pp_no_brief_draft_in_talk", wait(3) { d.talkShown && d.talkPage.field.stringValue.contains(idle.name) }, d.talkPage.field.stringValue)
                d.talkPage.field.stringValue = ""
            }
        } else { check("pp_idle_page", false, "no idle project in the fixture") }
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
        for key in ["side.learn", "side.machines", "side.alerts", "sessions"] {
            route("board_page_\(key.replacingOccurrences(of: ".", with: "_"))", from: nil) { d.host?.boardPage(key) }
        }
        // Decisions (step 5): the Desk's own Rules, on Decisions; never the old page, nothing framed.
        d.show(project: nil)
        d.host?.boardPage("decisions")
        check("route_decisions_lands_on_rules", wait(6) { self.board.deskShown && !self.board.deskFrame && d.page == "rules" && d.deskPages.rulesTab == "decisions" && !d.main.isHidden },
              "page \(d.page ?? "-") framed \(self.board.deskFrame) middle \(self.board.root.middle.map { "\(type(of: $0))" } ?? "none")")
        d.show(project: nil)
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

    /// The sweep's gaps (scratchpad sweep GAPS.md, 2026-12-01): every key and every way in from outside the Desk acts
    /// on the Desk, never on the board hidden behind it.
    func homeGaps(_ d: DeskView, _ hub: HubClient) {
        let b = board
        func inside() -> Bool { b.deskFrame && !b.deskShown && !d.isHidden && !d.nav.isHidden && b.sidebar.isHidden && b.panel.isHidden && b.root.deskHole != nil }
        func atDesk() -> Bool { b.deskShown && !b.deskFrame }
        func said() -> String { "framed \(b.deskFrame) shown \(b.deskShown) scope \(d.scope ?? "-") log \(b.log.suffix(3))" }
        func terminals() -> Int { homeAllViews(b.root).filter { $0 is TerminalView }.count }
        func home() { b.showDesk(why: "test"); d.show(project: nil); _ = wait(3) { atDesk() } }
        let sess = hub.state?.projects.first { $0.id == "paper-boat" }?.sessions.first.map { "paper-boat/\($0.surfaceId)" }
        // 1. Cmd+W on the Desk: the Desk's panel closes, never a pane hidden behind it; with nothing open, nothing.
        home()
        let t0 = terminals(), tabs0 = b.ws.tabs.count
        _ = key("w", [.command])
        check("gap_cmd_w_bare_desk_closes_nothing", atDesk() && terminals() == t0 && b.ws.tabs.count == tabs0, "\(t0) -> \(terminals()), tabs \(tabs0) -> \(b.ws.tabs.count), \(said())")
        if let k = sess {
            d.select(session: k)
            _ = wait(3) { d.selectedSession == k }
            _ = key("w", [.command])
            check("gap_cmd_w_closes_the_desk_panel", wait(3) { d.selectedSession == nil } && terminals() == t0 && atDesk(), "\(said())")
        }
        // 2. From outside: a project picked (a notification, the palette, a link) opens its page on the Desk.
        home()
        b.topLevel { $0.pickProject("paper-boat", why: "notification") }
        check("gap_project_from_outside_opens_its_desk_page", wait(3) { atDesk() && d.scope == "paper-boat" }, said())
        home()
        if let k = sess { b.pickSession(k, why: "notification") }
        check("gap_session_from_outside_inside_the_desk", wait(4) { inside() }, said())
        home()
        _ = key("N", [.command, .shift])
        check("gap_new_session_key_inside_the_desk", wait(4) { inside() }, said())
        home()
        b.toTerminal()
        check("gap_show_on_mac_inside_the_desk", wait(4) { inside() }, said())
        // 3. Back from what the Desk opened: Esc and Cmd+W return to the Desk, never the old terminal.
        home()
        d.show(project: "paper-boat")
        d.host?.openBrief("paper-boat")
        _ = wait(4) { inside() }
        b.back()
        check("gap_esc_from_the_brief_back_to_the_desk", wait(4) { atDesk() && d.scope == "paper-boat" }, said())
        d.host?.openBrief("paper-boat")
        _ = wait(4) { inside() }
        _ = key("w", [.command])
        check("gap_cmd_w_from_the_brief_back_to_the_desk", wait(4) { atDesk() && d.scope == "paper-boat" }, said())
        // 4. The terminal keys on the Desk: inside it, the way back at the head.
        for (name, k, m) in [("cmd_t", "t", NSEvent.ModifierFlags.command), ("cmd_1", "1", .command), ("cmd_d", "d", .command), ("next_tab", "]", [.command, .shift])] {
            home()
            _ = key(k, m)
            check("gap_\(name)_inside_the_desk", wait(4) { inside() } && (b.root.traceBack as? TraceBackBar) != nil, said())
        }
        // 11. Ctrl+Cmd+S folds the Desk's own sidebar; at 900 pt a panel open keeps it.
        home()
        _ = key("s", [.command, .control])
        check("gap_ctrl_cmd_s_folds_the_desk_sidebar", wait(2) { d.sideHidden && d.nav.isHidden }, said())
        _ = key("s", [.command, .control])
        check("gap_ctrl_cmd_s_brings_it_back", wait(2) { !d.sideHidden && !d.nav.isHidden }, said())
        let was = window.frame
        window.setFrame(NSRect(x: was.minX, y: was.minY, width: 900, height: was.height), display: true)
        settle(0.5)
        if let k = hub.state?.deskSessions.first(where: { $0.group == "calls" })?.key ?? hub.state?.deskSessions.first?.key {
            d.openChat(k)
            _ = wait(3) { d.selectedSession == k && d.detailFrame != nil }
            settle(0.6)
            check("gap_900_panel_keeps_the_sidebar", !d.nav.isHidden && !d.sidePages.isHidden && !d.foot.isHidden && d.detailFrame != nil
                  && (d.detailFrame?.minX ?? 0) >= DeskView.sideW && d.main.isHidden, "width \(window.frame.width) panel \(d.detailFrame.map { "\($0)" } ?? "none") main hidden \(d.main.isHidden)")
            homeShot("gap-900-panel.png")
            d.select(session: nil)
        }
        window.setFrame(was, display: true)
        settle(0.4)
        home()
        // A Back to you session's panel stays open through its turn (2026-12-02: it closed by itself a few seconds after a
        // send): sent from its panel, then left out of the hub's Desk list for a while, as a session going to work can be.
        if let x = hub.state?.deskSessions.first(where: { $0.group == "back" && !$0.program }) {
            d.openChat(x.key)
            _ = wait(4) { d.selectedSession == x.key && d.detailFrame != nil }
            let box = homeAllViews(d).compactMap { $0 as? DeskSayField }.first { f in d.detailFrame.map { $0.contains(f.convert(f.bounds, to: d).insetBy(dx: 2, dy: 2)) } ?? false }
            box?.stringValue = "Go on with the next step"
            box?.onSubmit?(box?.stringValue ?? "")
            hub.testPatch = { st in
                var st = st
                var dk = st["desk"] as? [String: Any] ?? [:]
                dk["sessions"] = (dk["sessions"] as? [[String: Any]] ?? []).filter { "\($0["project"] ?? "")/\($0["surfaceId"] ?? "")" != x.key }
                st["desk"] = dk
                return st
            }
            _ = wait(6) { hub.state?.deskSession(x.key) == nil }
            settle(2)
            let kept = d.selectedSession == x.key && d.detailFrame != nil && d.chat?.key == x.key
            hub.testPatch = nil
            _ = wait(6) { hub.state?.deskSession(x.key) != nil }
            check("gap_back_to_you_panel_stays_through_its_turn", kept && d.selectedSession == x.key && d.detailFrame != nil, "box \(box != nil) kept \(kept), \(d.log.suffix(3))")
            d.select(session: nil)
        } else { check("gap_back_to_you_panel_stays_through_its_turn", false, "no Back to you session") }
        // 12. The terminal's tabs counted on the Desk's Trace bar, all of them behind it.
        d.update(hub.state)
        let nt = b.ws.tabs.count
        let tabsWords = t(nt == 1 ? "desk.oneTab" : "desk.nTabs", ["n": "\(nt)"])
        check("gap_trace_counts_the_terminal_tabs", nt > 0 && wait(3) { (d.rows["trace"]?.accessibilityLabel() ?? "").contains(tabsWords) }, "\(nt) tabs, \(d.rows["trace"]?.accessibilityLabel() ?? "none")")
        // 15. A Back to you card shows the pictures its reply names, not their paths.
        if let x = hub.state?.deskSessions.first(where: { $0.group == "back" && !DeskView.shotPaths($0.reply ?? "").isEmpty }) {
            check("home_back_card_picture", wait(3) { d.rows["back:\(x.key):shot:0"] != nil }, x.key)
            // The picture shown, its path leaves the words above it.
            let shown = DeskView.shotPaths(x.reply ?? "")
            let words = d.folds["back:\(x.key)"]?.doc.text.string ?? ""
            check("home_back_card_no_path_over_its_picture", !words.isEmpty && !shown.contains { words.contains(($0 as NSString).lastPathComponent) }, words)
        } else { check("home_back_card_picture", false, "no Back to you reply naming a picture on this Mac: \(hub.state?.deskSessions.filter { $0.group == "back" }.map { String(($0.reply ?? "").prefix(80)) } ?? [])") }
        // 14. A session asking, in its own chat: its question said once (its card), no "asked in its chat", no link to itself.
        if let x = hub.state?.deskSessions.first(where: { $0.group == "calls" && !$0.program }) {
            d.openChat(x.key)
            _ = wait(4) { d.selectedSession == x.key && d.chat?.key == x.key }
            settle(0.6)
            // In the panel only (the Desk's own list keeps its card, with its link to this chat).
            let panel = d.detailFrame ?? .zero
            func inPanel(_ v: NSView) -> Bool { panel.contains(v.convert(v.bounds, to: d).insetBy(dx: 1, dy: 1)) }
            let said = textFields(d).filter { inPanel($0) }.map(\.stringValue)
            let link = d.buttons["chat:\(x.key)"].map { $0.window != nil && inPanel($0) } ?? false
            check("gap_chat_says_its_question_once", !said.contains(t("pdesk.askedInChat")) && !link && said.contains { $0.hasPrefix(t("desk.asksBelow", ["ago": "#"]).components(separatedBy: "#").first ?? "-") },
                  "\(x.key): \(said.prefix(6))")
            homeShot("gap-chat-asking.png")
            d.select(session: nil)
        }
        home()
    }

    func homeAllViews(_ v: NSView) -> [NSView] { [v] + v.subviews.flatMap { homeAllViews($0) } }

    func homeShot(_ name: String) {
        window.contentView?.layoutSubtreeIfNeeded()
        settle(0.4)
        picture(name)
        check("home_picture_\(name)", FileManager.default.fileExists(atPath: dir.appendingPathComponent(name).path), name)
    }

    /// A Mac updated from 0.1.78 (docs/NAVIGATION.md, "Ways into a project on the phone"): its settings.json as 0.1.78
    /// wrote it (every key of its own, version 1, no `openOn`) opens on the Desk; a setting changed after the update
    /// writes the file back with Open on: Desk; only Open on: Projects chosen gives the board's window.
    func homeUpgradedOpenOn() {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("ravenry-upgrade-\(getpid())")
        try? FileManager.default.removeItem(at: dir)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        let old: [String: Any] = ["version": 1, "fontFamily": "Menlo", "fontSize": 13, "themeFollowsSystem": true, "themeDark": "ravenry-dark",
                                  "themeLight": "ravenry-light", "themeAlways": "ravenry-dark", "cursorStyle": "block", "cursorBlink": false,
                                  "optionAsMeta": "off", "copyOnSelect": false, "openLinksSingleClick": false, "scrollback": 10000, "bell": "visual",
                                  "bellBounceDock": true, "confirmCloseBusy": true, "launchInk": true, "paneEffect": "off", "keys": [String: String]()]
        let file = dir.appendingPathComponent("settings.json")
        if let d = try? JSONSerialization.data(withJSONObject: old) { try? d.write(to: file) }
        let env = ["RAVENRY_DESKTOP_DATA": dir.path]
        let s = SettingsStore(offscreen: true, env: env)
        let first = Board.openOnWhere(s, onScreen: true)
        s.set(["fontSize": 14])
        let back = SettingsStore(offscreen: true, env: env)
        let written = (try? JSONSerialization.jsonObject(with: Data(contentsOf: file))) as? [String: Any]
        let after = Board.openOnWhere(back, onScreen: true)
        back.set(["openOn": "projects"])
        let chose = Board.openOnWhere(SettingsStore(offscreen: true, env: env), onScreen: true)
        check("home_upgraded_from_0_1_78_opens_on_desk", first == "desk" && after == "desk" && written?["openOn"] as? String == "desk" && chose == "projects",
              "first \(first), after a change \(after) (file openOn \(written?["openOn"] ?? "none")), chose Projects \(chose)")
    }
}
