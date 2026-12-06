// --screen home, the route check (docs/NAVIGATION.md step 6, "Routes kept" and
// "Routes from the Desk"): every way in lands inside the Desk's window, its
// sidebar and top bar the Desk's, never the board's own window or sidebar and
// never a page of a retired page (Plans, Objectives, Decisions).

import AppKit

extension SelfTestBoard {
    func homeRoutesKept(_ d: DeskView, _ hub: HubClient) {
        let b = board
        let retired = ["plans", "objectives", "decisions"]
        /// In the Desk's window: the Desk shown (or framing what it opened in its main area), its sidebar there, the board's
        /// own sidebar and panel hidden, no retired page anywhere.
        func inDesk() -> Bool {
            // The Desk over the whole window (what lies under it never shows), or framing what it opened in its main area
            // (the board's own sidebar and panel hidden then).
            let over = b.deskShown && !b.deskFrame && !d.isHidden && d.superview === b.root && abs(d.frame.width - b.root.bounds.width) < 1 && abs(d.frame.height - b.root.bounds.height) < 1
            let framing = b.deskFrame && !d.isHidden && b.sidebar.isHidden && b.panel.isHidden
            let f = "\(b.front)"
            let retiredFront = b.deskFrame && (retired.contains { f.contains("\"\($0)\"") } || (f.contains("plan:") && !f.contains("newplan:")) || b.root.middle is DecisionsPage)
            return (over || framing) && !d.nav.isHidden && !d.sidePages.isHidden && !retiredFront
                && !(b.deskFiles.superview != nil && retired.contains(b.deskFiles.key)) && !(d.page.map { retired.contains($0) } ?? false)
        }
        func said() -> String {
            "shown \(b.deskShown) framed \(b.deskFrame) page \(d.page ?? "-") scope \(d.scope ?? "-") selected \(d.selected ?? "-") old sidebar hidden \(b.sidebar.isHidden) front \(b.front) middle \(b.root.middle.map { "\(type(of: $0))" } ?? "none") files \(b.deskFiles.superview != nil ? b.deskFiles.key : "-") log \(b.log.suffix(2))"
        }
        func home() { b.showDesk(why: "route check"); d.show(project: nil); _ = wait(3) { b.deskShown && !b.deskFrame && d.page == nil && d.scope == nil } }

        // Each sidebar page, pressed.
        for (key, row, want) in [("desk", "desk", { d.page == nil && d.scope == nil && !d.talkShown }), ("talk", "talk", { d.talkShown }),
                                 ("ideas", "page:ideas", { d.page == "ideas" && d.pageView == nil }), ("rules", "page:rules", { d.page == "rules" && d.pageView == nil }),
                                 ("ship", "page:ship", { d.page == "ship" && d.pageView === b.deskFiles }), ("pages", "page:pages", { d.page == "pages" })] as [(String, String, () -> Bool)] {
            home()
            if key == "desk" { d.showPage("pages"); _ = wait(3) { d.page == "pages" } }
            if let r = d.rows[row] { click(r) }
            check("route_sidebar_\(key)", wait(6) { inDesk() && b.deskShown && !b.deskFrame && want() && d.sideKey == (key == "desk" || key == "talk" ? key : row) }, said())
        }
        // A project's row.
        home()
        if let r = d.rows["project:paper-boat"] { click(r) }
        check("route_sidebar_project", wait(6) { inDesk() && d.scope == "paper-boat" && d.sideKey == "project:paper-boat" }, said())

        // Routes kept (the retired pages' ways in).
        let work = hub.state?.works.filter { $0.project == "paper-boat" && $0.state != "accepted" }.first
        home()
        d.host?.openSession("plan:paper-boat")
        check("route_plan_project_page_its_work", wait(6) { inDesk() && !b.deskFrame && d.scope == "paper-boat" && (work == nil || d.selected == work?.id) }, said())
        home()
        b.topLevel { $0.openPage("plan:paper-boat", "Plan") }
        check("route_plan_link_project_page", wait(6) { inDesk() && !b.deskFrame && d.scope == "paper-boat" }, said())
        home()
        d.show(project: "notes-app")
        b.openPage("plans", "Plans")
        check("route_page_plans_the_desk", wait(6) { inDesk() && !b.deskFrame && d.scope == nil && d.page == nil }, said())
        home()
        b.openPage("objectives", "Objectives")
        let used = hub.state?.openOn?.projectId
        check("route_page_objectives_project_page", wait(6) { inDesk() && !b.deskFrame && d.scope == used && used != nil }, "used \(used ?? "none") \(said())")
        home()
        b.openPage("decisions", t("side.decisions"))
        check("route_page_decisions_rules", wait(6) { inDesk() && d.page == "rules" && d.deskPages.rulesTab == "decisions" }, said())
        home()
        d.showPage("objectives")
        check("route_desk_page_key_objectives", wait(6) { inDesk() && d.page == nil && d.scope == used }, said())
        home()
        d.showPage("plans")
        check("route_desk_page_key_plans", wait(6) { inDesk() && d.page == nil && d.scope == nil }, said())
        // newplan:<project> stays: New work's full plan, inside the Desk's window.
        home()
        b.fromDesk { $0.openPage("newplan:paper-boat", "New plan") }
        check("route_newplan_inside_the_desk", wait(6) { inDesk() && b.deskFrame }, said())
        b.backToWork()
        _ = wait(3) { b.deskShown }

        // Routes from the Desk not walked in homeRoutes: an idea's page, Activity.
        home()
        d.showPage("ideas")
        _ = wait(4) { d.page == "ideas" }
        d.host?.openIdea("demo-tidepool")
        check("route_idea_page_inside_the_desk", wait(6) { inDesk() && b.deskFrame && b.root.middle === b.idea }, said())
        b.backToWork()
        check("route_idea_page_back_to_ideas", wait(4) { b.deskShown && !b.deskFrame && d.page == "ideas" }, said())
        home()
        d.showPage("activity")
        check("route_updates_activity", wait(4) { inDesk() && d.page == "activity" && d.pageView == nil && d.sideKey == "desk" }, said())
        home()
    }
}
