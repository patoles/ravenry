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

        // The pages on top, in the picture's order, the Desk lit.
        let keys = ["desk", "talk", "page:ideas", "page:rules", "page:ship", "page:pages"]
        let ys = keys.map { k in d.rows[k].map { $0.convert($0.bounds, to: d.nav.documentView).minY } ?? -1 }
        let firstProject = d.rows.filter { $0.key.hasPrefix("project:") }.map { $0.value.convert($0.value.bounds, to: d.nav.documentView).minY }.min() ?? 0
        check("home_side_pages", !ys.contains(-1) && ys == ys.sorted() && (ys.last ?? 0) < firstProject && d.rows["desk"]?.fill == "card", "\(zip(keys, ys).map { "\($0)=\(Int($1))" })")
        // Their counts: the calls Your calls shows, the lead's model, the pages' own words, the other pages.
        let calls = d.shownCalls(st, nil)
        let lead = ((st.raw["talk"] as? [String: Any])?["lead"] as? [String: Any])?["name"] as? String ?? "-"
        let ship = st.pages.first { $0.key == "ship" }.flatMap { DeskView.countWords($0) }
        let added = DeskView.addedPages(st).count
        check("home_side_counts", calls > 0 && findLabel(d.rows["desk"]!) { $0 == "\(calls)" } && findLabel(d.rows["talk"]!) { $0 == lead }
              && (ship.map { s in self.findLabel(d.rows["page:ship"]!) { $0 == s } } ?? true) && (added == 0 || findLabel(d.rows["page:pages"]!) { $0 == "\(added)" }),
              "calls \(calls), lead \(lead), ship \(ship ?? "none"), pages \(added)")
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

    func homeShot(_ name: String) {
        board.toastStack.clear()
        window.contentView?.layoutSubtreeIfNeeded()
        settle(0.4)
        picture(name)
        check("home_picture_\(name)", FileManager.default.fileExists(atPath: dir.appendingPathComponent(name).path), name)
    }
}
