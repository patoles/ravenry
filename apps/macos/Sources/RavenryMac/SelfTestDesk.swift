// --screen desk (scripts/sidetest.mjs, desk-fixture.mjs): the Desk driven as
// the person would, on the demo board whose briefs hold plans of every state
// and whose garden-planner session runs in a real pane of this test's daemon.
//
// - The board first, as today; the sidebar's Desk row brings the Desk.
// - The plans are pieces of work: ready, moving (one waits on another), one
//   at its plan gate (a call), and the pictures of all projects.
// - New work: a sentence for garden-planner, drafted by the planner (its
//   stand-in), its questions answered, Start: a piece of work in its pane's
//   session. The stand-in asks a real call from that pane: keyed to that
//   piece of work, answered from the Desk (sidetest checks the agent got it).
// - Accept: refused while unproven (the hub's words in a toast), taken for
//   the ready one, which goes to Accepted today; Reopen puts it back.
// - The detail beside the list; one project; Trace opens the real pane with
//   Back to the work; the Board button, the sidebar row and Shift+Cmd+E go
//   to the board and back.

import AppKit

extension SelfTestBoard {
    func screenDesk() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk
        let hub = board.hub
        check("desk_works_listed", wait(20) { (hub.state?.works.count ?? 0) >= 4 }, hub.state?.works.map { "\($0.project):\($0.state)" }.joined(separator: ", ") ?? "no state")
        let st0 = hub.state
        let ready = st0?.works.first { $0.project == "weather-widget" }
        let moving = st0?.works.first { $0.project == "paper-boat" }
        let gated = st0?.works.first { $0.project == "recipe-box" }
        let syncing = st0?.works.first { $0.title == "Sync settings across devices" }
        let waiting = st0?.works.first { $0.title == "Settings screen on the phone" }
        check("desk_states_from_plans", ready?.state == "ready" && moving?.state == "moving" && gated?.state == "you" && gated?.gate != nil && waiting?.state == "moving",
              "\(ready?.state ?? "-") \(moving?.state ?? "-") \(gated?.state ?? "-") \(waiting?.state ?? "-")")
        check("desk_waits_on_resolved", waiting?.waitsOn?.id == syncing?.id && syncing != nil && waiting?.waitsOn?.title == "Sync settings across devices", "\(waiting?.waitsOn?.title ?? "none")")
        check("desk_two_works_one_project", syncing?.project == "notes-app" && waiting?.project == "notes-app" && syncing?.sessions.count == 1 && waiting?.sessions.isEmpty == true, "\(syncing?.sessions ?? []) | \(waiting?.sessions ?? [])")
        check("desk_checks_frozen_with_proof", ready?.total == 1 && ready?.proven == 1 && (ready?.checks.first?["proofs"] as? [[String: Any]])?.isEmpty == false && moving?.proven == 1 && moving?.total == 2)

        // The board first, as today: the Desk is one sidebar row away.
        check("desk_board_first", !board.deskShown && d.isHidden)
        board.render(force: true)
        settle(0.3)
        if let row = board.sidebar.rows["page:desk"] { click(row) }
        check("desk_from_sidebar_row", wait(3) { self.board.deskShown && !d.isHidden && d.superview === self.board.root }, board.log.suffix(2).joined(separator: " | "))
        settle(0.8)
        check("desk_ready_card_with_accept", d.buttons["accept:\(ready?.id ?? "")"] != nil)
        check("desk_moving_lines", d.rows["work:\(moving?.id ?? "")"] != nil && d.rows["work:\(waiting?.id ?? "")"] != nil)
        check("desk_gate_is_a_call", d.rows["gate:\(gated?.id ?? "")"] != nil && d.buttons["gate:\(gated?.id ?? ""):0"] != nil)
        check("desk_waits_chip_shown", findLabel(d) { $0.hasPrefix("waits on Sync settings") })
        check("desk_projects_filters", d.rows["project:weather-widget"] != nil && d.rows["project:recipe-box"] != nil && d.rows["project:all"] != nil)
        // Every project the hub knows is listed, the quiet ones too: work can start in any.
        let projects = hub.state?.projects ?? []
        let missing = projects.filter { d.rows["project:\($0.id)"] == nil }.map(\.id)
        check("desk_projects_all_listed", projects.count >= 32 && missing.isEmpty, "\(projects.count) projects, missing: \(missing.joined(separator: ", "))")
        check("desk_quiet_project_listed", d.rows["project:tide-tables"]?.accessibilityLabel() == "tide-tables, \(t("desk.quiet"))", d.rows["project:tide-tables"]?.accessibilityLabel() ?? "none")
        // The ones with calls, ready or moving work on top, as before; then Quiet, by name.
        func y(_ id: String) -> CGFloat { d.rows["project:\(id)"].map { $0.convert($0.bounds, to: d.nav.documentView).minY } ?? -1 }
        let active = ["recipe-box", "weather-widget", "notes-app", "paper-boat"]
        let quietIds = projects.map(\.id).filter { !active.contains($0) }.sorted { $0.localizedStandardCompare($1) == .orderedAscending }
        let quietYs = quietIds.map(y)
        check("desk_projects_order", active.map(y) == active.map(y).sorted() && y("paper-boat") < (quietYs.first ?? 0) && quietYs == quietYs.sorted() && !quietYs.contains(-1),
              "\(active.map(y)) | \(quietIds.prefix(3)) \(quietYs.prefix(3))")
        check("desk_quiet_label", findLabel(d.nav) { $0 == t("desk.quiet").uppercased() })
        // 32 projects: the column scrolls, in its place, above Talk and beside the main column.
        let docH = d.nav.documentView?.frame.height ?? 0, visH = d.nav.contentView.bounds.height
        check("desk_projects_column_scrolls", docH > visH + 200 && d.nav.frame.maxY <= d.talk.frame.minY - 12 && d.main.frame.minX >= d.nav.frame.maxX && d.nav.frame.minY == DeskView.barH + 24,
              "doc \(Int(docH)) view \(Int(visH)) nav \(d.nav.frame) talk \(d.talk.frame) main \(d.main.frame)")
        if let st = hub.state {
            let items = d.switcherMenu(st).items.filter { !$0.isSeparatorItem }.map(\.title)
            check("desk_switcher_lists_all", items.count == projects.count + 1 && items.contains("tide-tables") && items.first == t("desk.allProjects"), "\(items.count) items")
        }
        deskShot("desk-0-all-projects.png")
        // Scrolled to its end: the last quiet one and the note, Talk still below.
        d.nav.contentView.scroll(to: NSPoint(x: 0, y: max(0, docH - visH)))
        d.nav.reflectScrolledClipView(d.nav.contentView)
        let last = quietIds.last.flatMap { d.rows["project:\($0)"] }
        check("desk_projects_column_scrolled_to_end", last.map { d.nav.documentVisibleRect.contains($0.convert($0.bounds, to: d.nav.documentView)) } ?? false, "\(d.nav.documentVisibleRect)")
        deskShot("desk-0-all-projects-scrolled.png")
        d.nav.contentView.scroll(to: .zero)
        d.nav.reflectScrolledClipView(d.nav.contentView)

        // The detail beside the list: a piece of work selected.
        if let r = d.rows["work:\(waiting?.id ?? "")"] { click(r) }
        check("desk_detail_opens", wait(3) { d.selected == waiting?.id && d.buttons["openWork"] != nil }, d.log.suffix(2).joined(separator: " | "))
        settle(0.4)
        deskShot("desk-0-detail.png")
        check("desk_esc_closes_detail", escKey() && d.selected == nil)

        // New work: one sentence, the planner's draft, its questions, Start.
        if let b = d.buttons["newWork"] { pressDesk(b) }
        check("desk_new_work_sheet", wait(3) { self.board.newWorkSheet != nil })
        guard let sheet = board.newWorkSheet else { finish(); return }
        sheet.type("Each bed gets a reminder on the day its sowing window opens")
        sheet.choose(project: "garden-planner")
        settle(0.3)
        if let b = sheet.buttons["draft"] { pressDesk(b) }
        check("desk_new_work_drafted", wait(20) { sheet.log.contains { $0.hasPrefix("drafted garden-planner") } && sheet.buttons["q0:0"] != nil }, sheet.log.joined(separator: " | "))
        settle(0.4)
        deskShot("desk-1-new-work-drafted.png")
        // The planner's two questions, one at a time.
        for _ in 0..<2 {
            guard let q = sheet.buttons["q0:1"] ?? sheet.buttons["q0:0"] else { break }
            let n = sheet.log.count
            pressDesk(q)
            _ = wait(20) { sheet.log.count > n + 1 && sheet.log.last?.hasPrefix("drafted") == true }
            settle(0.3)
        }
        check("desk_new_work_can_start", wait(10) { sheet.buttons["start"]?.isEnabled == true }, sheet.log.joined(separator: " | "))
        if let b = sheet.buttons["start"] { pressDesk(b) }
        check("desk_new_work_started", wait(20) { self.board.newWorkSheet == nil && d.scope == "garden-planner" }, sheet.log.joined(separator: " | ") + " | " + board.log.suffix(3).joined(separator: " | "))
        let made = { hub.state?.works.first { $0.project == "garden-planner" } }
        check("desk_plan_became_work", wait(15) { made() != nil && (made()?.sessions.count ?? 0) >= 1 }, "\(made()?.sessions ?? [])")
        let wid = made()?.id ?? ""
        check("desk_new_work_selected", wait(5) { d.selected == wid })
        check("desk_new_work_in_its_pane_session", (made()?.sessions.first?["surfaceId"] as? String)?.hasPrefix("ravenry:p") == true, "\(made()?.sessions.first ?? [:])")

        // Its session asks a call from its pane: keyed to the piece of work, answered on the Desk.
        let call = { hub.state?.checkpoints.first { ($0["state"] as? String) == "open" && $0["workId"] as? String == wid } }
        check("desk_call_keyed_to_work", wait(30) { call() != nil && made()?.state == "you" }, "\(hub.state?.checkpoints.map { "\($0["id"] ?? "")/\($0["state"] ?? "")/\($0["workId"] ?? "none")" } ?? [])")
        let cid = call()?["id"] as? String ?? ""
        check("desk_call_card_in_project", wait(5) { d.buttons["call:\(cid):0"] != nil })
        settle(0.5)
        deskShot("desk-2-one-project-call.png")
        if let b = d.buttons["call:\(cid):0"] { pressDesk(b) }
        check("desk_call_answered_posted", wait(10) { hub.state?.checkpoints.first { $0["id"] as? String == cid }.map { ($0["state"] as? String) != "open" } ?? true }, d.log.suffix(3).joined(separator: " | "))

        // Accept, unproven: dimmed, not the blue one, its tooltip naming what is not proven.
        let open = made()?.checks.filter { ($0["state"] as? String) != "proven" }.compactMap { $0["text"] as? String } ?? []
        let acc0 = d.buttons["accept:\(wid)"]
        check("desk_accept_disabled_unproven", acc0 != nil && acc0?.isEnabled == false && acc0?.kind != .primary, "enabled \(acc0?.isEnabled ?? true)")
        check("desk_accept_tooltip_names_unproven", open.count == 1 && acc0?.toolTip == "1 check not proven yet: \(open.first ?? "")", acc0?.toolTip ?? "none")
        // The hub's refusal stays the safety net: an Accept that reaches it anyway is refused, in its words.
        let nAcc = d.log.count
        if let w = made() { d.accept(w) }
        check("desk_accept_refused_unproven", wait(5) { d.log.dropFirst(nAcc).contains { $0.hasPrefix("accept \(wid) refused 409") && $0.contains("Not proven yet") } }, d.log.suffix(3).joined(separator: " | "))
        check("desk_accept_refusal_said", wait(3) { self.toastSays("Not proven yet") })
        settle(0.4)
        deskShot("desk-2-accept-refused.png", toasts: true)

        // Trace: the work's real pane, with Back to the work.
        if let r = d.rows["trace"] { click(r) }
        let pane = (made()?.sessions.first?["surfaceId"] as? String).map { String($0.dropFirst("ravenry:".count)) } ?? ""
        check("desk_trace_opens_real_pane", wait(8) { !self.board.deskShown && self.board.ws.active?.has(pane) == true && self.board.root.traceBack != nil }, board.log.suffix(3).joined(separator: " | "))
        settle(1.0)
        deskShot("desk-3-trace-open.png")
        if let bar = board.root.traceBack as? TraceBackBar { pressDesk(bar.back) }
        check("desk_back_to_the_work", wait(3) { self.board.deskShown && d.scope == "garden-planner" && d.selected == wid && self.board.root.traceBack == nil })

        // The person accepts the ready one: to Accepted today; Reopen puts it back.
        d.show(project: nil)
        settle(0.5)
        if let b = d.buttons["accept:\(ready?.id ?? "")"] { pressDesk(b) }
        check("desk_accept_by_person_posted", wait(8) { hub.state?.work(ready?.id)?.state == "accepted" }, d.log.suffix(2).joined(separator: " | "))
        check("desk_accepted_today", wait(4) { d.rows["accepted:\(ready?.id ?? "")"] != nil })
        settle(0.6)
        deskShot("desk-4-all-projects-after.png")
        if let r = d.rows["accepted:\(ready?.id ?? "")"] { click(r) }
        if wait(3, { d.buttons["reopen:\(ready?.id ?? "")"] != nil }), let b = d.buttons["reopen:\(ready?.id ?? "")"] { pressDesk(b) }
        check("desk_reopen_posted", wait(8) { hub.state?.work(ready?.id)?.state == "ready" })
        d.select(work: nil)

        // Accept turns blue and active once every check is proven: the phone screen's piece of work, its one
        // check proven in its brief (as its agent would write it), here, in the detail and in Ready to accept.
        d.show(project: "notes-app", work: waiting?.id)
        settle(0.5)
        let wid2 = waiting?.id ?? ""
        let acc1 = d.buttons["accept:\(wid2)"]
        check("desk_accept_disabled_before_proof", acc1?.isEnabled == false && acc1?.kind != .primary && acc1?.toolTip == "1 check not proven yet: A setting changed on the phone screen reaches the laptop", acc1?.toolTip ?? "none")
        let brief = (ProcessInfo.processInfo.environment["RAVENRY_MAC_HUB_HOME"] ?? "") + "/Projects/notes-app/BRIEF.md"
        if let md = try? String(contentsOfFile: brief, encoding: .utf8) {
            let f = DateFormatter(); f.dateFormat = "HH:mm"
            let proved = md.replacingOccurrences(of: "- [ ] Done when: A setting changed on the phone screen reaches the laptop", with: "- [x] Done when: A setting changed on the phone screen reaches the laptop\n  - Proof: 12 changes on the phone, each on the laptop within 30 s (\(f.string(from: Date())))")
            try? proved.write(toFile: brief, atomically: true, encoding: .utf8)
        }
        check("desk_work_proven", wait(15) { hub.state?.work(wid2)?.allProven == true }, "\(hub.state?.work(wid2)?.checks ?? [])")
        check("desk_accept_enabled_after_proof", wait(5) { d.buttons["accept:\(wid2)"]?.isEnabled == true && d.buttons["accept:\(wid2)"]?.kind == .primary && d.buttons["accept:\(wid2)"]?.toolTip == t("desk.acceptTip") })
        settle(0.4)
        deskShot("desk-5-accept-enabled.png")
        d.show(project: nil)
        settle(0.4)
        check("desk_accept_enabled_in_ready_list", wait(3) { d.buttons["accept:\(wid2)"]?.isEnabled == true && d.buttons["accept:\(wid2)"]?.kind == .primary })
        d.select(work: moving?.id)
        settle(0.3)
        check("desk_accept_disabled_in_detail", d.buttons["accept:\(moving?.id ?? "")"]?.isEnabled == false && (d.buttons["accept:\(moving?.id ?? "")"]?.toolTip ?? "").hasPrefix("1 check not proven yet: The physics tests pass"), d.buttons["accept:\(moving?.id ?? "")"]?.toolTip ?? "none")
        d.select(work: wid2)
        settle(0.3)
        check("desk_accept_enabled_in_detail", d.buttons["accept:\(wid2)"]?.isEnabled == true && d.buttons["accept:\(wid2)"]?.kind == .primary)
        d.select(work: nil)

        // One project, picked from the filters.
        if let r = d.rows["project:paper-boat"] { click(r) }
        check("desk_one_project", wait(3) { d.scope == "paper-boat" && d.selected == moving?.id })
        settle(0.5)
        deskShot("desk-5-one-project.png")
        check("desk_esc_all_projects", escKey() && d.scope == nil)

        // The board and back: the Board button, Shift+Cmd+E both ways, the sidebar row.
        if let b = d.buttons["board"] { pressDesk(b) }
        check("desk_board_button", wait(3) { !self.board.deskShown && d.isHidden })
        check("desk_key_shows", key("E", [.command, .shift]) && wait(3) { self.board.deskShown })
        check("desk_key_hides", key("E", [.command, .shift]) && wait(3) { !self.board.deskShown })
        check("desk_board_untouched", board.sidebar.rows.keys.contains { $0.hasPrefix("page:") } && board.ws.tabs.count >= 1)

        // Light, as Ravenry's light theme draws it.
        NSApp.appearance = NSAppearance(named: .aqua)
        board.showDesk(why: "test light")
        settle(0.8)
        deskShot("desk-0-all-projects-light.png")
        NSApp.appearance = NSAppearance(named: .darkAqua)
        board.hideDesk(why: "test end")
    }

    /// A button's own click (its action, as a press and release run it).
    private func pressDesk(_ b: NSButton) {
        window.contentView?.layoutSubtreeIfNeeded()
        b.performClick(nil)
        settle(0.2)
    }

    private func deskShot(_ name: String, toasts: Bool = false) {
        if board.phoneCard.isOpen { board.phoneCard.close() }
        // The toasts of earlier steps (a question elsewhere, Started) off the picture, unless it is about one.
        if !toasts { board.toastStack.clear() }
        window.contentView?.layoutSubtreeIfNeeded()
        settle(0.4)
        picture(name)
        check("desk_picture_\(name)", FileManager.default.fileExists(atPath: dir.appendingPathComponent(name).path), name)
    }

    /// Esc, as the board's key watch hands it on.
    private func escKey() -> Bool {
        let done = board.escape()
        settle(0.3)
        return done
    }

    private func findLabel(_ v: NSView, _ match: (String) -> Bool) -> Bool {
        if let f = v as? NSTextField, match(f.stringValue) { return true }
        return v.subviews.contains { findLabel($0, match) }
    }

    private func toastSays(_ s: String) -> Bool {
        guard let root = window.contentView else { return false }
        return root.subviews.contains { $0 is ToastView && !$0.isHidden && findLabel($0) { $0.contains(s) } }
    }
}
