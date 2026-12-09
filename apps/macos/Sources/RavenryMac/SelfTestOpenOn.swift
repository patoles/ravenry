// sidetest.mjs --screen openon (and openon2, the app again on the same board,
// daemon and data folder): where a window opens (NAV-009, Board.openOn,
// hub/server/openon.mjs). The demo board is shaped like the person's: weather-widget
// waits on the designer since three days and is first in the list; notes-app
// is the session typed to last; the daemon has two shells, the window's tabs.
//
// openon: the launch opens on notes-app's session (the hub's openOn, typed
// to last), not a shell tab or the waiting project; a click on
// weather-widget's row in the sidebar tells the hub (its openOn follows:
// opened, mac). Then the app quits and the driver types to garden-planner.
//
// openon2: the launch opens on garden-planner, typed to after the last pick
// here, not weather-widget, the session in front at the last quit. At
// arrival 1 the driver types to paper-boat: every window closed, the Dock's
// click opens one on paper-boat. A shell tab pressed in the strip (its Accessibility press), the
// window closed and opened again: that tab stays in front (this Mac's own
// pick is newer than the hub's). The window closed and a
// ravenry://session link to recipe-box's session: the link wins.
//
// openon3, Open on: Desk (the default; 2026-12-02, a relaunch opened on the
// session's terminal tab): the driver types to paper-boat while Ravenry is not
// running. The relaunch shows the Desk in front and paper-boat's chat open
// beside it (selected, the Chat tab), never its tab or its view; it stays so.
// At arrival 1 the driver types to garden-planner, a session of a piece of
// work: the Dock's click with no window, the Desk with that work selected. A project opened on the phone: the
// next window shows its page on the Desk. A notification clicked before any
// window has the hub's state (the click launched the app): its session opens
// inside the Desk once the state comes. A ravenry://session link at open: inside
// the Desk too.

import AppKit

extension SelfTestBoard {
    private func openOnSaid(_ b: Board) -> String {
        let o = b.hub.state?.openOn
        return "front \(b.frontKey ?? "none"), openOn \(o.map { "\($0.key ?? $0.projectId) (\($0.why))" } ?? "none"), log \(b.log.filter { $0.hasPrefix("open on") || $0.hasPrefix("opened ") }.suffix(3))"
    }

    func screenOpenOn() {
        let b = board
        check("openon_shells_are_tabs", b.ws.tabs.count >= 2 && b.ws.restored, "tabs \(b.ws.tabs.count), restored \(b.ws.restored)")
        check("openon_waiting_listed_first", b.hub.state?.projects.first?.id == "weather-widget" && b.hub.state?.sidebar(has: "weather-widget/sf-5", in: "wait") == true,
              b.hub.state?.projects.map(\.id).joined(separator: ",") ?? "")
        check("openon_launch_opens_on_typed_last", wait(10) { b.frontKey == "notes-app/sf-4" }, openOnSaid(b))
        pictures("openon-launch")
        // The person opens the waiting project's session from the sidebar.
        if let r = b.sidebar.rows["weather-widget/sf-5"] { click(r) }
        check("openon_click_opens_it", wait(5) { b.frontKey == "weather-widget/sf-5" }, openOnSaid(b))
        check("openon_click_tells_the_hub", wait(10) { b.hub.state?.openOn?.key == "weather-widget/sf-5" && b.hub.state?.openOn?.why == "opened" }
              && b.hub.opened.last?["device"] as? String == "mac" && b.log.contains { $0.hasPrefix("opened weather-widget (click): 200") }, openOnSaid(b))
    }

    func screenOpenOn2() {
        guard let app = NSApp.delegate as? AppDelegate else { check("openon2_app", false); return }
        let b = board
        check("openon2_relaunch_opens_on_typed_since", wait(10) { b.frontKey == "garden-planner/sf-1" }, openOnSaid(b))
        check("openon2_not_the_session_in_front_at_quit", b.log.contains { $0.hasPrefix("open on garden-planner/sf-1 (typed)") } && !b.log.contains { $0.contains("session relaunch") }, b.log.prefix(12).joined(separator: " | "))
        pictures("openon2-relaunch")
        // The person types to paper-boat elsewhere; every window closed, the Dock's click.
        check("openon2_arrival", arrival(1) && wait(10) { b.hub.state?.openOn?.projectId == "paper-boat" }, openOnSaid(b))
        for w in app.windows { w.window.performClose(nil); settle(0.3) }
        _ = app.applicationShouldHandleReopen(NSApp, hasVisibleWindows: false)
        guard let w2 = app.windows.first else { check("openon2_reopen", false, "no window"); return }
        check("openon2_reopen_opens_on_typed_last", wait(10) { w2.board.frontKey == "paper-boat/sf-3" }, openOnSaid(w2.board))
        // A shell tab picked here (a click on the strip), then the window again: this Mac's pick is newer.
        settle(0.5)
        let shell = w2.ws.tabs.first { t in !(w2.hub.state?.projects.contains { $0.sessions.contains { $0.pane == t.host } } ?? false) }
        let item = shell.flatMap { sh in w2.ws.bar.items.first { $0.model.id == sh.id } }
        if let item { _ = item.accessibilityPerformPress(); settle(0.3) }
        check("openon2_shell_tab_pressed", item != nil && wait(5) { w2.ws.active === shell && w2.board.frontKey == "tab:\(shell!.id)" }, "shell \(shell?.id ?? "none"), strip \(w2.ws.bar.items.map(\.model.id)), \(openOnSaid(w2.board))")
        w2.ws.save(); w2.ws.flush()
        for w in app.windows { w.window.performClose(nil); settle(0.3) }
        _ = app.applicationShouldHandleReopen(NSApp, hasVisibleWindows: false)
        guard let w3 = app.windows.first else { check("openon2_reopen_own", false, "no window"); return }
        _ = wait(8) { w3.hub.state != nil }
        settle(1.0)
        check("openon2_own_newer_pick_stays", shell != nil && w3.ws.active?.id == shell!.id && w3.board.frontKey == "tab:\(shell!.id)"
              && w3.board.log.contains { $0.hasPrefix("open on: this Mac's own pick is newer") }, openOnSaid(w3.board) + "; w2 \(w2.board.log.suffix(6)); w3 \(w3.board.log.prefix(6))")
        // A link at open: ravenry://session/<recipe-box's session> with no window.
        for w in app.windows { w.window.performClose(nil); settle(0.3) }
        _ = SessionLinks.shared.openURL(URL(string: "ravenry://session/d4d4d4d4-0000-4000-8000-000000000004")!, app: app)
        guard let w4 = app.windows.first else { check("openon2_link", false, "no window"); return }
        check("openon2_link_wins", wait(12) { w4.board.frontKey == "recipe-box/sf-2" } && (settle(1.5), w4.board.frontKey == "recipe-box/sf-2").1, openOnSaid(w4.board))
    }

    /// The Desk in front, nothing framed over it (no Trace, no terminal tab, no session's view).
    private func deskInFront(_ b: Board) -> Bool {
        b.deskShown && !b.deskFrame && !b.desk.isHidden && b.root.traceBack == nil && !b.log.contains { $0.hasPrefix("desk: framed") } && !b.log.contains { $0.hasPrefix("session open on") }
    }
    /// The session the Desk's way: its chat open beside the Desk, or, a session of a piece of work, that work selected.
    private func chatBeside(_ b: Board, _ k: String) -> Bool {
        let d = b.desk
        guard let st = b.hub.state, let f = st.find(k) else { return false }
        if st.deskSession(k).map({ d.detailsWork(st, $0) == nil }) == true || d.scope == f.project.id { return d.selectedSession == k && d.panelTab == .chat && d.chat?.key == k }
        return st.works.contains { w in w.id == d.selected && w.sessions.contains { $0["surfaceId"] as? String == f.session.surfaceId } }
    }
    private func deskSaid(_ b: Board) -> String {
        let d = b.desk
        return "shown \(b.deskShown) framed \(b.deskFrame) trace \(b.root.traceBack != nil) selected \(d.selectedSession ?? d.selected ?? "none") tab \(d.panelTab == .chat ? "chat" : "other") scope \(d.scope ?? "all"), \(openOnSaid(b)), log \(b.log.filter { $0.hasPrefix("desk:") || $0.hasPrefix("open on") || $0.hasPrefix("session ") }.prefix(8))"
    }

    func screenOpenOn3() {
        guard let app = NSApp.delegate as? AppDelegate else { check("openon3_app", false); return }
        let b = board
        check("openon3_open_on_desk", b.openOnWhere == "desk", b.openOnWhere)
        check("openon3_relaunch_open_on_typed", wait(10) { b.log.contains { $0.hasPrefix("open on paper-boat/sf-3 (typed)") } }, deskSaid(b))
        settle(2)
        check("openon3_relaunch_desk_in_front", deskInFront(b), deskSaid(b))
        check("openon3_relaunch_chat_beside_desk", chatBeside(b, "paper-boat/sf-3"), deskSaid(b))
        pictures("openon3-relaunch")
        // The person types to garden-planner (a session of a piece of work) elsewhere; every window closed, the Dock's click.
        check("openon3_arrival", arrival(1) && wait(10) { b.hub.state?.openOn?.projectId == "garden-planner" }, openOnSaid(b))
        for w in app.windows { w.window.performClose(nil); settle(0.3) }
        _ = app.applicationShouldHandleReopen(NSApp, hasVisibleWindows: false)
        guard let w2 = app.windows.first else { check("openon3_reopen", false, "no window"); return }
        check("openon3_reopen_work_on_desk", wait(10) { w2.board.log.contains { $0.hasPrefix("open on garden-planner/sf-1") } } && (settle(1.5), deskInFront(w2.board) && chatBeside(w2.board, "garden-planner/sf-1")).1, deskSaid(w2.board))
        // A project opened on the phone: the next window opens on its page on the Desk.
        var code = 0
        w2.hub.postOpened(["device": "phone", "projectId": "recipe-box"]) { code = $0 }
        check("openon3_phone_opened_project", wait(10) { w2.hub.state?.openOn?.projectId == "recipe-box" && w2.hub.state?.openOn?.key == nil }, "\(code) \(openOnSaid(w2.board))")
        for w in app.windows { w.window.performClose(nil); settle(0.3) }
        _ = app.applicationShouldHandleReopen(NSApp, hasVisibleWindows: false)
        guard let w3 = app.windows.first else { check("openon3_project", false, "no window"); return }
        check("openon3_project_page_on_desk", wait(10) { w3.board.desk.scope == "recipe-box" } && (settle(1.5), deskInFront(w3.board) && w3.board.desk.scope == "recipe-box").1, deskSaid(w3.board))
        // A notification clicked while no window has the hub's state (the click launched the app): its session inside the Desk.
        for w in app.windows { w.window.performClose(nil); settle(0.3) }
        w3.board.notifier.click("early-1", info: ["projectId": "garden-planner", "surfaceId": "sf-1"])
        check("openon3_notification_kept", Board.notifiedEarly?.surfaceId == "sf-1")
        _ = app.applicationShouldHandleReopen(NSApp, hasVisibleWindows: false)
        guard let w4 = app.windows.first else { check("openon3_notification", false, "no window"); return }
        check("openon3_notification_inside_desk", wait(10) { w4.board.frontKey == "garden-planner/sf-1" && w4.board.deskFrame && !w4.board.desk.isHidden }
              && w4.board.log.contains { $0.hasPrefix("session notification garden-planner/sf-1") } && Board.notifiedEarly == nil, deskSaid(w4.board))
        // A link at open: inside the Desk.
        for w in app.windows { w.window.performClose(nil); settle(0.3) }
        _ = SessionLinks.shared.openURL(URL(string: "ravenry://session/d4d4d4d4-0000-4000-8000-000000000004")!, app: app)
        guard let w5 = app.windows.first else { check("openon3_link", false, "no window"); return }
        check("openon3_link_inside_desk", wait(12) { w5.board.frontKey == "recipe-box/sf-2" && w5.board.deskFrame && !w5.board.desk.isHidden }, deskSaid(w5.board))
    }
}
