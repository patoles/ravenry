// --screen desk (scripts/sidetest.mjs, desk-fixture.mjs): the Desk driven as
// the person would, on the demo board whose briefs hold plans of every state
// and whose garden-planner session runs in a real pane of this test's daemon.
//
// - The person's ordinary sessions (desk-fixture.mjs DESK_SESSIONS) folded
//   into the sections where the board's sidebar puts them (the desk3
//   picture A): working under Moving with "no done-when"; a question in its
//   chat, a dialog, a draft and a session that handed back (Back to you)
//   under Your calls; Waiting on others with what it waits on; Idle, the
//   ones idle for days in one line that Show unfolds; the projects column's
//   statuses and the top bar's counts the sidebar's own; a session's detail;
//   and its done-when end to end: Give it a done-when asks the session (one
//   line typed into it), its draft arrives as lines the person edits, removes
//   and adds to, Set these checks posts them: a piece of work in the hub with
//   the session under it, off the session list, "0 of N proven" in the
//   second text colour; Write them myself on reel-maker's panel.
// - The board first, as today; the sidebar's Desk row brings the Desk.
// - The plans are pieces of work: ready, moving (one waits on another), one
//   at its plan gate (a call), and the pictures of all projects.
// - New work: a sentence for garden-planner, drafted by the planner (its
//   stand-in), its questions answered, Start: a piece of work in its pane's
//   session. The stand-in asks a real call from that pane: keyed to that
//   piece of work, answered from the Desk (sidetest checks the agent got it).
// - Accept: refused while unproven (the hub's words in a toast), taken for
//   the ready one, which goes to Done today; Reopen puts it back.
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
        // SIDETEST_DESK_ONLY=boxes (sidetest.mjs): the cards' boxes alone, on the board as it comes.
        if ProcessInfo.processInfo.environment["SIDETEST_DESK_ONLY"] == "boxes" { deskBoxesTakeTheirClick(d, hub); return }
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
        // One session, one row: notes-app's second plan inside its session's row (SelfTestDeskDriven.swift).
        deskDriven(d, hub, syncing: syncing, waiting: waiting)
        deskPlansAtRest(d, hub, syncing: syncing)
        // Idle opened (it folds as the board's sidebar does, SelfTestIdleFold.swift deskIdleFold): every project listed.
        d.host?.setIdleOpen(true)
        _ = wait(3) { d.rows["project:map-sketch"] != nil }
        check("desk_projects_filters", d.rows["project:weather-widget"] != nil && d.rows["project:recipe-box"] != nil && d.rows["desk"] != nil)
        // Every project the hub knows is listed, the quiet ones too: work can start in any.
        let projects = hub.state?.projects ?? []
        let missing = projects.filter { d.rows["project:\($0.id)"] == nil }.map(\.id)
        check("desk_projects_all_listed", projects.count >= 32 && missing.isEmpty, "\(projects.count) projects, missing: \(missing.joined(separator: ", "))")
        check("desk_quiet_project_listed", d.rows["project:tide-tables"]?.accessibilityLabel() == "tide-tables, \(t("desk.quiet"))", d.rows["project:tide-tables"]?.accessibilityLabel() ?? "none")
        // The board's order: Needs you, Working, Waiting on others, then Idle, the most recent first, then Quiet, by name.
        func y(_ id: String) -> CGFloat { d.rows["project:\(id)"].map { $0.convert($0.bounds, to: d.nav.documentView).minY } ?? -1 }
        let rank = { (id: String) in (hub.state?.deskStatus[id]?["rank"] as? NSNumber)?.intValue ?? 9 }
        let active = projects.map(\.id).filter { rank($0) < 5 }
        let activeYs = active.sorted { y($0) < y($1) }
        let idleIds = ["map-sketch", "song-book", "bike-shop"]
        let quietIds = projects.map(\.id).filter { rank($0) == 6 }.sorted { $0.localizedStandardCompare($1) == .orderedAscending }
        let quietYs = quietIds.map(y)
        check("desk_projects_order", activeYs.map(rank) == activeYs.map(rank).sorted() && (activeYs.last.map(y) ?? 0) < y("map-sketch") && idleIds.map(y) == idleIds.map(y).sorted()
              && activeYs.last == "print-shop" && y("reel-maker") < y("print-shop")
              && y("bike-shop") < (quietYs.first ?? 0) && quietYs == quietYs.sorted() && !quietYs.contains(-1) && quietIds.contains("tide-tables") && !quietIds.contains("chord-lab"),
              "\(activeYs) | \(idleIds.map(y)) | \(quietIds.prefix(3)) \(quietYs.prefix(3))")
        // The sidebar (the navigation picture A): the pages on top, in order, then the projects; quiet ones under Idle.
        let pageKeys = ["desk", "talk", "page:ideas", "page:rules", "page:ship", "page:pages"]
        let pageYs = pageKeys.map { k in d.rows[k].map { $0.convert($0.bounds, to: d).minY } ?? -1 }
        check("desk_side_pages_on_top", !pageYs.contains(-1) && pageYs == pageYs.sorted() && d.sidePages.frame.maxY <= d.nav.frame.minY && !findLabel(d.nav) { $0 == t("desk.quiet").uppercased() },
              "\(zip(pageKeys, pageYs).map { "\($0)=\(Int($1))" })")
        check("desk_side_groups", findLabel(d.nav) { $0 == t("nav.needsYou").uppercased() } && findLabel(d.nav) { $0 == t("nav.working").uppercased() } && findLabel(d.nav) { $0 == t("nav.idle").uppercased() })
        // 32 projects: the sidebar scrolls, in its place, above its foot and beside the main column.
        let docH = d.nav.documentView?.frame.height ?? 0, visH = d.nav.contentView.bounds.height
        check("desk_projects_column_scrolls", docH > visH + 200 && d.nav.frame.maxY <= d.foot.frame.minY && d.main.frame.minX >= d.nav.frame.maxX && d.nav.frame.minY == d.sidePages.frame.maxY + 14,
              "doc \(Int(docH)) view \(Int(visH)) nav \(d.nav.frame) foot \(d.foot.frame) main \(d.main.frame)")
        check("desk_title_is_desk", findLabel(d.top) { $0 == t("nav.desk") } && d.buttons["board"] == nil && findLabel(d.foot) { $0 == t("nav.settings") } && !findLabel(d.foot) { $0.hasPrefix(t("nav.openOn", ["where": ""])) })
        deskShot("desk-0-all-projects.png")
        // Scrolled to its end: the last quiet one and the note, Talk still below.
        d.nav.contentView.scroll(to: NSPoint(x: 0, y: max(0, docH - visH)))
        d.nav.reflectScrolledClipView(d.nav.contentView)
        let last = quietIds.last.flatMap { d.rows["project:\($0)"] }
        check("desk_projects_column_scrolled_to_end", last.map { d.nav.documentVisibleRect.contains($0.convert($0.bounds, to: d.nav.documentView)) } ?? false, "\(d.nav.documentVisibleRect)")
        deskShot("desk-0-all-projects-scrolled.png")
        d.nav.contentView.scroll(to: .zero)
        d.nav.reflectScrolledClipView(d.nav.contentView)

        // A section with nothing in it is not drawn, nor a count at 0; each appears with its first. Your calls stays,
        // "Nothing waits for you" under it. All projects: one ready, one waiting on others, the checker off.
        let heads = { (k: String) in self.findLabel(d.main) { $0 == t(k) } }
        check("desk_sections_with_items_drawn", heads("desk.readyToAccept") && heads("desk.waitingOnOthers") && heads("desk.moving") && !heads("desk.beingChecked"),
              "ready \(heads("desk.readyToAccept")) waits \(heads("desk.waitingOnOthers")) moving \(heads("desk.moving")) checked \(heads("desk.beingChecked"))")
        // A quiet project's page (docs/NAVIGATION.md): nothing waits, nothing moves, so none of those sections and no count.
        d.show(project: "tide-tables")
        _ = wait(6) { d.projectData != nil }
        settle(0.6)
        // What is drawn: the page and the top bar (the Desk's own column stays laid out, hidden, under a page).
        let zeroChip = [d.main, d.top].contains { v in findLabel(v) { $0.range(of: #"^0 "#, options: .regularExpression) != nil } }
        check("desk_empty_sections_not_drawn", d.scope == "tide-tables" && !heads("pp.waitingOnYou") && !heads("desk.readyToAccept") && !heads("desk.moving") && !heads("pp.sessions") && !zeroChip
              && findLabel(d.main) { $0 == t("pp.nothingMoves") },
              "scope \(d.scope ?? "all") moving \(heads("desk.moving")) zero chip \(zeroChip)")
        deskShot("desk-0-quiet-project-empty-sections.png")
        d.show(project: nil)
        settle(0.6)

        deskSessions(d, hub)

        // The project the headline, the title the grey line under it (the person, 2026-11-28, the desk9 picture A): on a
        // card, a Moving line and the panel.
        check("desk_project_leads_card", projectLeads(d.rows["work:\(ready?.id ?? "")"], "weather-widget", ready?.title, size: 16), leadsWhy(d.rows["work:\(ready?.id ?? "")"], "weather-widget"))
        check("desk_project_leads_line", projectLeads(d.rows["work:\(moving?.id ?? "")"], "paper-boat", moving?.title, size: 14.5), leadsWhy(d.rows["work:\(moving?.id ?? "")"], "paper-boat"))
        // The detail beside the list: a piece of work selected.
        if let r = d.rows["work:\(waiting?.id ?? "")"] { click(r) }
        check("desk_detail_opens", wait(3) { d.selected == waiting?.id && d.buttons["detailClose"] != nil && d.buttons["accept:\(waiting?.id ?? "")"] != nil }, d.log.suffix(2).joined(separator: " | "))
        settle(0.4)
        check("desk_project_leads_panel", projectLeads(d, "notes-app", waiting?.title, size: 19), leadsWhy(d, "notes-app"))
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
        // The pieces of work before Start: the new one is the one not among them (garden-planner has others, whose order
        // in the list moves with their state, so "the first of garden-planner" was another one now and then).
        let worksBefore = Set(hub.state?.works.map(\.id) ?? [])
        if let b = sheet.buttons["start"] { pressDesk(b) }
        check("desk_new_work_started", wait(20) { self.board.newWorkSheet == nil && d.scope == nil }, sheet.log.joined(separator: " | ") + " | " + board.log.suffix(3).joined(separator: " | "))
        let made = { hub.state?.works.first { $0.project == "garden-planner" && !worksBefore.contains($0.id) } }
        check("desk_plan_became_work", wait(15) { made() != nil && (made()?.sessions.count ?? 0) >= 1 }, "\(made()?.sessions ?? [])")
        let wid = made()?.id ?? ""
        check("desk_new_work_selected", wait(5) { d.selected == wid })
        check("desk_new_work_in_its_pane_session", (made()?.sessions.first?["surfaceId"] as? String)?.hasPrefix("ravenry:p") == true, "\(made()?.sessions.first ?? [:])")
        // In its own worktree (docs/CHECKER.md section 7): its branch named after it, beside garden-planner's folder.
        // The work's record can come before its worktree line in the hub's state, so it waits for it.
        check("desk_new_work_in_its_own_worktree", wait(10) { (made()?.ownWorktree?["state"] as? String) == "open" && (made()?.ownWorktree?["branch"] as? String)?.hasPrefix("ravenry/") == true && (made()?.ownWorktree?["name"] as? String)?.hasPrefix("garden-planner-") == true }, "\(made()?.raw["worktree"] ?? "none")")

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
        check("desk_accept_refusal_said", wait(3) { self.noticeSays("Not proven yet") })
        settle(0.4)
        deskShot("desk-2-accept-refused.png", toasts: true)

        // Trace: the work's real pane, with Back to the work.
        if let r = d.rows["trace"] { click(r) }
        let pane = (made()?.sessions.first?["surfaceId"] as? String).map { String($0.dropFirst("ravenry:".count)) } ?? ""
        check("desk_trace_opens_real_pane", wait(8) { !self.board.deskShown && self.board.ws.active?.has(pane) == true && self.board.root.traceBack != nil }, board.log.suffix(3).joined(separator: " | "))
        settle(1.0)
        deskShot("desk-3-trace-open.png")
        if let bar = board.root.traceBack as? TraceBackBar { pressDesk(bar.back) }
        check("desk_back_to_the_work", wait(3) { self.board.deskShown && d.scope == nil && d.selected == wid && self.board.root.traceBack == nil })

        // A plan from the Desk (a work's plan link, `plan:<project>`): its project's page, its piece of work in the panel,
        // never the plan page (docs/NAVIGATION.md step 6, Routes kept); Esc back to the Desk.
        d.host?.openSession("plan:garden-planner")
        let gw = hub.state?.works.filter { $0.project == "garden-planner" && $0.state != "accepted" }.sorted { ($0.startedAt ?? "") > ($1.startedAt ?? "") }.first
        check("desk_plan_link_project_page", wait(4) { self.board.deskShown && !self.board.deskFrame && d.scope == "garden-planner" && (gw == nil || d.selected == gw?.id) } && self.board.root.traceBack == nil,
              "scope \(d.scope ?? "-") selected \(d.selected ?? "-") framed \(board.deskFrame) \(board.log.suffix(2))")
        deskShot("desk-3b-plan-link-project-page.png")
        _ = escKey(); _ = escKey()
        check("desk_plan_link_esc_to_desk", wait(3) { self.board.deskShown && d.scope == nil }, board.log.suffix(3).joined(separator: " | "))

        // The proofs beside the worker's lines, and the person's word on them (SelfTestDeskProofs.swift).
        deskProofTiles(d, hub)

        // The person accepts the ready one: to Done today; Reopen puts it back.
        d.show(project: nil)
        settle(0.5)
        if let b = d.buttons["accept:\(ready?.id ?? "")"] { pressDesk(b) }
        check("desk_accept_by_person_posted", wait(8) { hub.state?.work(ready?.id)?.state == "accepted" }, d.log.suffix(2).joined(separator: " | "))
        // Done today folded at launch (after Working): its head alone, a press opens it into its accepted line.
        check("desk_done_today_folded", wait(4) { d.rows["doneFold"] != nil && d.rows["accepted:\(ready?.id ?? "")"] == nil && !d.doneOpen })
        if let f = d.rows["doneFold"] { click(f) }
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
        // A piece of work made in a talk that nobody started: never Working, its panel offers Start it.
        deskUnstarted(d)

        // One project, picked from the column: the same column, its row lit, the main column filtered to it.
        deskOneProject(d, hub, moving)
        check("desk_esc_all_projects", escKey() && d.scope == nil && d.rows["desk"]?.fill == "card")

        // The board and back: Trace with nothing selected (the board as it is), Shift+Cmd+E both ways, the sidebar row.
        if let b = d.rows["trace"] { b.press() }
        check("desk_board_button", wait(3) { !self.board.deskShown && self.board.deskFrame && !d.isHidden && self.board.root.deskHole != nil })
        check("desk_key_shows", key("E", [.command, .shift]) && wait(3) { self.board.deskShown })
        check("desk_key_hides", key("E", [.command, .shift]) && wait(3) { !self.board.deskShown })
        check("desk_board_untouched", board.sidebar.rows.keys.contains { $0.hasPrefix("page:") } && board.ws.tabs.count >= 1)

        // The checker running (SelfTestDeskChecker.swift), then the Desk as it was with it off.
        deskChecker(d, hub)
        // Back to the worker (SelfTestDeskSendBack.swift): the rounds, the call after them, the person's answers.
        deskSendBack(d, hub)
        // Talk (SelfTestDeskTalk.swift): its page, a scripted lead, what came out, the pictures beside the picture A.
        deskTalk(d, hub)
        // Talk's message box a line taller and shorter over a busy talk, nothing built again (SelfTestTalkBox.swift).
        deskTalkBox(d, hub)
        // New work in its own worktree (SelfTestDeskWorktree.swift): where it runs, Accept refused then merging, Roll back.
        deskWorktree(d, hub)
        // A pick answered in words, end to end (SelfTestDeskPickWords.swift).
        deskPickWords(d, hub)
        // The recommended mark on an ask and a pick, end to end (SelfTestDeskRecommended.swift).
        deskRecommended(d, hub)
        // The plan usage meter: its chip, its popover, nothing known (SelfTestDeskUsage.swift).
        deskUsage(d, hub)
        // The proof tiles' big words whole, five across (SelfTestDeskProofWords.swift).
        deskProofWordsWhole(d, hub)
        // Every box on every call card takes its own click, types and sends, never opens the chat (SelfTestDeskBoxClick.swift).
        deskBoxesTakeTheirClick(d, hub)

        // Light, as Ravenry's light theme draws it.
        NSApp.appearance = NSAppearance(named: .aqua)
        board.showDesk(why: "test light")
        settle(0.8)
        deskShot("desk-0-all-projects-light.png")
        NSApp.appearance = NSAppearance(named: .darkAqua)
        board.hideDesk(why: "test end")
    }

    /// The person's ordinary sessions on the Desk (desk-fixture.mjs DESK_SESSIONS), then one made a piece of work.
    private func deskSessions(_ d: DeskView, _ hub: HubClient) {
        let ds = hub.state?.deskSessions ?? []
        let key = { (pid: String) in ds.first { $0.project == pid }?.key ?? "" }
        let chord = key("chord-lab"), jump = key("jump-game"), reel = key("reel-maker"), print = key("print-shop")
        let stale = ["map-sketch", "song-book", "bike-shop"].map(key)
        // The hub: each once, where the board's sidebar puts it; a session of a piece of work stays in it unless it needs you.
        let group = { (k: String) in ds.first { $0.key == k }?.group ?? "none" }
        let site = key("site-builder"), letter = key("letter-press")
        check("desk_sessions_grouped", group(chord) == "moving" && group(jump) == "calls" && group(site) == "calls" && group(reel) == "back" && group(letter) == "draft" && group(print) == "wait"
              && stale.allSatisfy { group($0) == "stale" }, ds.map { "\($0.key):\($0.group)" }.joined(separator: " "))
        // Where the board's sidebar puts each: the Desk's section is the sidebar's, for every session it lists.
        var sideOf: [String: String] = [:]
        for sec in hub.state?.sections ?? [] { for p in sec.projects { for r in p.rows where sideOf[r.key] == nil { sideOf[r.key] = sec.group } } }
        let off = ds.filter { $0.board != (sideOf[$0.key] ?? "idle") }
        check("desk_sessions_where_the_sidebar_puts_them", off.isEmpty, off.map { "\($0.key): \($0.board) vs \(sideOf[$0.key] ?? "idle")" }.joined(separator: " "))
        // A call only when the session asks: a question, a dialog. A draft is the person's: it needs you, as the board says, never styled as a question.
        let lp = ds.first { $0.key == letter }
        check("desk_draft_is_no_question", lp?.ask == nil && lp?.draft == "add the footer to every page, not just the first" && lp?.waitsWith == nil && lp?.board == "you" && d.rows["chat:\(letter)"] == nil && d.rows["draftcard:\(letter)"] != nil, "\(lp?.raw ?? [:])")
        // Back to you: finished its turn and handed back; its recap (its last paragraph) and its whole last reply, never a question.
        let rm = ds.first { $0.key == reel }
        check("desk_back_to_you_from_hub", rm?.board == "you" && rm?.recap == "The captions for the sound-off version, and the 9:16 crop for the phone. Say which track and I will lay it in."
              && rm?.reply?.hasPrefix("**The reel is cut**") == true && rm?.ask == nil && rm?.waitsWith == nil, String("\(rm?.raw ?? [:])".prefix(400)))
        let sb = ds.first { $0.key == site }
        check("desk_dialog_call_from_hub", sb?.ask == "dialog" && sb?.waitsWith == "Do you want to proceed?" && sb?.options.first?.label == "Yes" && sb?.options.first?.choice == 1 && (sb?.raw["dialog"] as? [String])?.contains("npm install") == true, "\(sb?.raw ?? [:])")
        // A session of a piece of work stays inside it (`inWork`, its chat opening from the work's row: DeskWorkChat.swift),
        // a row of its own only where the board says it needs you or waits on others.
        check("desk_sessions_of_work_not_listed", ds.filter { ["paper-boat", "notes-app", "recipe-box", "weather-widget"].contains($0.project) }.allSatisfy { $0.work != nil && (["you", "wait"].contains($0.board) || $0.inWork) } && Set(ds.map(\.key)).count == ds.count, ds.map { "\($0.key):\($0.group)" }.joined(separator: " "))
        let cs = ds.first { $0.key == chord }
        check("desk_session_now_line_live", cs?.now == "Testing the detector on the strums" && cs?.raw["nowFrom"] as? String == "live", cs?.now ?? "none")
        check("desk_chat_question_from_hub", ds.first { $0.key == jump }?.question == "Keep coyote time at 120 ms, or try 90 ms in the next build?")
        // The Desk: Moving, Your calls, Idle with the ones idle for days folded.
        check("desk_session_in_moving", d.rows["session:\(chord)"] != nil && findLabel(d.main) { $0 == t("desk.noDoneWhen") }, d.rows.keys.filter { $0.hasPrefix("session:") }.joined(separator: " "))
        check("desk_chat_card_in_calls", d.rows["chat:\(jump)"] != nil && d.buttons["chat:\(jump)"]?.title == t("desk.openItsChat") && findLabel(d.main) { $0 == t("pdesk.askedInChat") })
        // The counts are the board's: "N wait for you" and All projects' "N wait" its Needs you, "N working" its Working.
        let sideCount = { (g: String) in hub.state?.counts[g] ?? -1 }
        let nWait = sideCount("you")
        let nCards = (hub.state?.checkpoints.filter { ($0["state"] as? String) == "open" }.count ?? 0) + (hub.state?.works.filter { $0.gate != nil }.count ?? 0) + ds.filter { ["calls", "back", "draft"].contains($0.group) }.count
        // Your calls also lists the checks a checker says only the person can prove (SelfTestDeskProofs.swift), which the
        // board's sidebar does not: its head counts the cards it shows.
        let nAsks = hub.state?.works.reduce(0) { $0 + $1.asks.count } ?? 0
        // The header and All projects say the calls Your calls shows (its cards and the checks by hand), the board's
        // Needs you its sessions (the two agree on the cards).
        let nShown = nCards + nAsks
        check("desk_needs_you_count_is_the_boards", nWait >= 5 && hub.state?.deskCounts == hub.state?.counts && findLabel(d) { $0 == t(nShown == 1 ? "desk.callWaits" : "desk.callsWait", ["n": "\(nShown)"]) }
              && d.rows["desk"]?.accessibilityLabel() == t("nav.deskA11y", ["n": "\(nShown)"]) && findLabel(d.main) { $0 == "· \(nShown)" } && nCards == nWait,
              "sidebar \(hub.state?.counts ?? [:]) desk \(hub.state?.deskCounts ?? [:]) cards \(nCards) | \(d.rows["desk"]?.accessibilityLabel() ?? "")")
        let nWorking = sideCount("work")
        check("desk_top_bar_working", nWorking >= 3 && findLabel(d) { $0 == t("desk.nWorking", ["n": "\(nWorking)"]) }, "\(nWorking)")
        check("desk_idle_section", d.rows["session:\(reel)"] == nil && d.rows["back:\(reel)"] != nil && findLabel(d.main) { $0 == t("desk.idle") } && stale.allSatisfy { d.rows["session:\($0)"] == nil }
              && findLabel(d.main) { $0 == "3 sessions idle for days: map-sketch, song-book, bike-shop" }, d.rows.keys.filter { $0.hasPrefix("session:") || $0.hasPrefix("back:") }.joined(separator: " "))
        // Waiting on others: its own section, with what it waits on, and its project in the board's purple.
        check("desk_waiting_on_others_section", d.rows["wait:\(print)"] != nil && findLabel(d.main) { $0 == t("desk.waitingOnOthers") } && findLabel(d.main) { $0 == "Waiting on the printer's proofs" }
              && hub.state?.deskWaits.count == sideCount("wait"), "\(hub.state?.deskWaits ?? [])")
        // The projects column: each status the sidebar's.
        let a11y = { (id: String) in d.rows["project:\(id)"]?.accessibilityLabel() ?? "none" }
        check("desk_project_statuses", a11y("chord-lab") == "chord-lab, working" && a11y("jump-game") == "jump-game, 1 call" && a11y("recipe-box") == "recipe-box, 1 call"
              && a11y("weather-widget") == "weather-widget, ready to accept" && a11y("reel-maker") == "reel-maker, 1 call" && a11y("print-shop") == "print-shop, \(t("desk.waitingOnOthersShort"))"
              && a11y("map-sketch") == "map-sketch, idle 2 d" && a11y("tide-tables") == "tide-tables, quiet",
              ["chord-lab", "jump-game", "recipe-box", "weather-widget", "reel-maker", "print-shop", "map-sketch", "tide-tables"].map(a11y).joined(separator: " | "))
        // Every project in the group the sidebar gives it.
        var firstOf: [String: String] = [:]
        for sec in hub.state?.sections ?? [] { for p in sec.projects where firstOf[p.id] == nil { firstOf[p.id] = sec.group } }
        let wrong = (hub.state?.projects ?? []).filter { (hub.state?.deskStatus[$0.id]?["group"] as? String) != (firstOf[$0.id] ?? "idle") }.map(\.id)
        check("desk_project_groups_are_the_sidebars", wrong.isEmpty, wrong.joined(separator: ", "))
        check("desk_idle_group_label", findLabel(d.nav) { $0 == t("desk.idle").uppercased() })
        // Show: the ones idle for days listed; Hide folds them again.
        if let b = d.buttons["staleToggle"] { pressDesk(b) }
        check("desk_stale_unfolded", wait(3) { stale.allSatisfy { d.rows["session:\($0)"] != nil } && d.buttons["staleToggle"]?.title == t("desk.hide") })
        settle(0.3)
        deskShot("desk-6-idle-unfolded.png")
        if let b = d.buttons["staleToggle"] { pressDesk(b) }
        check("desk_stale_folded_again", wait(3) { stale.allSatisfy { d.rows["session:\($0)"] == nil } })

        // Nothing in the middle column cut at its edge, at the least width and with the chat panel open (SelfTestDeskFit.swift).
        deskFit(d, chord)
        // Every row opens on the side of the switch chosen last, a plan's or none (SelfTestDeskDriven.swift).
        deskTabMemory(d, hub, syncing: hub.state?.works.first { $0.title == "Sync settings across devices" }, chord: chord)
        // A session selected: what it is, its Now line, why it cannot be accepted, Give it a done-when (one line), its context.
        // Its own press: a click on the gap between a working row's lines, in a window that is not key (off screen it
        // never is), only brings the window forward.
        if let r = d.rows["session:\(chord)"] { r.scrollToVisible(r.bounds); r.press() }
        check("desk_session_detail", wait(3) { d.selectedSession == chord && d.rows["doneWhen:\(chord)"] != nil && d.buttons["make:\(chord)"] == nil && d.fields["say:\(chord)"] != nil }, d.log.suffix(2).joined(separator: " | "))
        // A working session's panel (the desk6 picture A): no sentence saying what a session is (its dashed tag says it),
        // its Now line what it does (its busy line), for how long, its done-when and its context as 0.1.85 drew them.
        check("desk_session_detail_words", !findLabel(d) { $0.hasPrefix("A session you started in") } && findLabel(d) { $0 == "Testing the detector on the strums" }
              && findLabel(d) { $0.hasPrefix("for ") && $0.hasSuffix(" min") } && findLabel(d) { $0 == t("desk.sessionNoDoneWhen") } && findLabel(d) { $0 == "Context 58%, hands off at 50%" }
              && findLabel(d) { $0 == t("desk.now").uppercased() } && findLabel(d) { $0 == t("desk.doneWhen").uppercased() })
        deskWorking(d, hub, chord)
        deskChat(d, hub, chord)
        // A call still waiting, inside its session's chat and answered there (SelfTestDeskChatCalls.swift).
        deskChatCall(d, hub)
        // A pick of three pictures and a long ask in its chat, laid out whole; a folded one opened stays open.
        deskChatCardsFit(d, hub)
        settle(0.4)
        deskShot("desk-6-sessions.png")
        // The whole length, as desk3-A-full-length.
        size(1440, 1180)
        settle(0.6)
        deskShot("desk-6-sessions-full-length.png")
        size(1440, 900)
        settle(0.4)
        // Give it a done-when (the desk5 picture A1): the session asked in one line typed into it (sidetest.mjs checks
        // what it got); asking, how long, the line, when it will see it (it works), Write them myself, Stop asking.
        if let r = d.rows["doneWhen:\(chord)"] { r.press() }
        check("desk_done_when_asked", wait(8) { d.log.contains { $0.hasPrefix("asked checks \(chord)") } }, d.log.suffix(3).joined(separator: " | "))
        check("desk_done_when_asked_in_hub", wait(10) { hub.state?.deskSession(chord)?.drafted != nil && hub.state?.deskSession(chord)?.drafted?.answeredAt == nil }, "\(hub.state?.deskSession(chord)?.raw["drafted"] ?? "none")")
        let askLine = hub.state?.deskSession(chord)?.drafted?.line ?? ""
        settle(0.3)
        check("desk_done_when_asking_box", askLine.hasPrefix("Draft a done-when for your current work") && findLabel(d) { $0 == t("desk.askingSession") } && findLabel(d) { $0 == askLine }
              && findLabel(d) { $0 == t("desk.typedInto", ["title": cs?.title ?? ""]) } && findLabel(d) { $0 == t("desk.askingWorking") } && findLabel(d) { $0 == t("desk.askingSessionTag") }
              && findLabel(d) { $0.range(of: #"^\d+ s$"#, options: .regularExpression) != nil } && d.buttons["writeOwn:\(chord)"]?.title == t("desk.writeMyself") && d.buttons["stopAsking:\(chord)"]?.title == t("desk.stopAsking"),
              "line \(askLine.prefix(60))")
        check("desk_done_when_drafting_said", d.rows["project:chord-lab"]?.accessibilityLabel() == "chord-lab, \(t("desk.drafting"))" && findLabel(d.main) { $0.hasPrefix("drafting its done-when, asked ") },
              d.rows["project:chord-lab"]?.accessibilityLabel() ?? "none")
        deskShot("desk-6-done-when-asking.png")
        // Its draft arrives (`ravenry checks` from its own pane: hub-api-test.mjs proves that path), drawn from the
        // hub's state with the answer on its row (the desk5 picture A2): each line editable, a remove x on each, a line
        // to add one, Set these checks and Ask again.
        let outcome = "The detector names a strummed chord right, fast enough to play along"
        let drafted = ["The detector names the 12 test chords right", "npm run strums passes, 12 of 12", "A strum is named within 50 ms on this Mac", "You strum the six open chords and each is named right"]
        d.pinned = deskWithDraft(hub.state, chord, outcome: outcome, checks: drafted)
        check("desk_done_when_draft_fills_box", wait(3) { (0..<4).allSatisfy { d.fields["dcheck:\(chord):\($0)"]?.stringValue == drafted[$0] } && d.fields["dcheck:\(chord):4"] == nil
              && d.fields["outcome:\(chord)"]?.stringValue == outcome && d.fields["addCheck:\(chord)"] != nil && (0..<4).allSatisfy { d.buttons["removeCheck:\(chord):\($0)"] != nil }
              && d.buttons["make:\(chord)"]?.title == t("desk.makeWork") && d.buttons["make:\(chord)"]?.isEnabled == true && d.buttons["askAgain:\(chord)"]?.title == t("desk.askAgain")
              && findLabel(d) { $0 == t("desk.draftedBySession") } && findLabel(d) { $0 == t("desk.nChecksFrozen", ["n": "4"]) } && d.buttons["writeOwn:\(chord)"] == nil }, "fields \(d.fields.keys.sorted())")
        check("desk_done_when_set_tooltip", d.buttons["make:\(chord)"]?.toolTip == "The checks are frozen now and the session is held to them. Only you accept the work.", d.buttons["make:\(chord)"]?.toolTip ?? "none")
        settle(0.3)
        deskShot("desk-6-done-when-drafted.png")
        // Edited as the person edits: a line changed, one removed, one added.
        d.editDraftedCheck(chord, 0, "The detector names all 12 test chords right")
        d.removeDraftedCheck(chord, 2)
        check("desk_done_when_line_removed", wait(2) { d.fields["dcheck:\(chord):3"] == nil && d.fields["dcheck:\(chord):2"]?.stringValue == drafted[3] && d.fields["dcheck:\(chord):0"]?.stringValue == "The detector names all 12 test chords right" },
              "\((0..<4).map { d.fields["dcheck:\(chord):\($0)"]?.stringValue ?? "-" })")
        d.addDraftedCheck(chord, "Under 10 ms a strum on the Mac")
        check("desk_done_when_line_added", wait(2) { d.fields["dcheck:\(chord):3"]?.stringValue == "Under 10 ms a strum on the Mac" && d.fields["addCheck:\(chord)"]?.stringValue == "" && findLabel(d) { $0 == t("desk.nChecksFrozen", ["n": "4"]) } })
        let setLines = ["The detector names all 12 test chords right", drafted[1], drafted[3], "Under 10 ms a strum on the Mac"]
        settle(0.3)
        deskShot("desk-6-done-when-edited.png")
        wellSweep(d, "desk_done_when", min: 6)
        // Set these checks: posted with the edited lines and the outcome, "Setting the checks..." while it goes.
        let n0 = d.log.count
        if let b = d.buttons["make:\(chord)"] { window.contentView?.layoutSubtreeIfNeeded(); b.performClick(nil) }
        check("desk_done_when_setting_said", findLabel(d) { $0 == t("desk.making") } && t("desk.making") == "Setting the checks...")
        check("desk_make_posted_edited_lines", d.log.dropFirst(n0).contains { $0 == "make \(chord): 4 checks: \(setLines.joined(separator: " | ")) | outcome: \(outcome)" }, d.log.suffix(3).joined(separator: " | "))
        d.pinned = nil
        check("desk_make_posted", wait(8) { d.log.dropFirst(n0).contains { $0.hasPrefix("made \(chord) -> ") } }, d.log.suffix(3).joined(separator: " | "))
        let made = { hub.state?.works.first { $0.project == "chord-lab" } }
        check("desk_made_work_in_hub", wait(10) { made() != nil && made()?.total == 4 && (made()?.sessions.contains { $0["surfaceId"] as? String == cs?.surfaceId && $0["how"] as? String == "session" } ?? false) },
              String("\(made()?.raw ?? [:])".prefix(400)))
        check("desk_made_toast", wait(3) { self.noticeSays(t("desk.madeToast", ["title": made()?.title ?? "", "n": "4"])) } && t("desk.madeToast", ["title": "X", "n": "4"]) == "X: 4 checks to prove")
        check("desk_made_session_moves_under_it", wait(8) { hub.state?.deskSession(chord)?.inWork == true && hub.state?.deskSession(chord)?.work == made()?.id && d.rows["session:\(chord)"] == nil && d.rows["work:\(made()?.id ?? "-")"] != nil })
        check("desk_made_work_selected", wait(5) { d.selected == made()?.id && d.selectedSession == nil })
        check("desk_made_checks_frozen", made()?.checks.allSatisfy { ($0["frozen"] as? Bool) == true && ($0["state"] as? String) == "open" } == true && made()?.checks.map { $0["text"] as? String ?? "" } == setLines,
              "\(made()?.checks.map { $0["text"] as? String ?? "" } ?? [])")
        check("desk_made_outcome_drafted", made()?.outcome == outcome, made()?.outcome ?? "none")
        let brief = (ProcessInfo.processInfo.environment["RAVENRY_MAC_HUB_HOME"] ?? "") + "/Projects/chord-lab/BRIEF.md"
        let md = (try? String(contentsOfFile: brief, encoding: .utf8)) ?? ""
        check("desk_made_plan_in_brief", md.contains("- [ ] Done when: The detector names all 12 test chords right") && md.contains("Goal: \"\(outcome)\"") && md.contains("from a running session"), String(md.suffix(600)))
        check("desk_made_project_still_working", wait(5) { d.rows["project:chord-lab"]?.accessibilityLabel() == "chord-lab, working" }, d.rows["project:chord-lab"]?.accessibilityLabel() ?? "none")
        check("desk_made_session_told", wait(8) { d.log.contains("made \(chord): told") }, d.log.suffix(4).joined(separator: " | "))
        // "0 of 4 proven" on its Moving row: the second text colour until every check is proven, never green.
        let pl = d.provenLabels[made()?.id ?? "-"]
        let boat = d.provenLabels[st0Moving(hub)?.id ?? "-"]
        check("desk_proven_neutral_until_all", pl?.stringValue == "0 of 4 proven" && sameColor(pl?.textColor, "tx2", pl) && !sameColor(pl?.textColor, "ok", pl)
              && boat?.stringValue == "1 of 2 proven" && sameColor(boat?.textColor, "tx2", boat), "\(pl?.stringValue ?? "none") \(boat?.stringValue ?? "none")")
        settle(0.4)
        deskShot("desk-7-made-work.png")
        d.select(work: nil)
        settle(0.3)
        deskAnswers(d, hub, jump: jump, site: site, letter: letter, reel: reel)
        deskChatSend(d, hub, reel)
        // Last: it gives reel-maker a plan at a gate (SelfTestSentBy.swift).
        deskSentBy(d, hub, reel)
    }

    /// Everything on the Desk without the terminal: a chat question answered from its card, a dialog with its button,
    /// the person's draft sent from its card, a session that handed back answered from its Back to you card, a reply
    /// typed from a session's detail. Each reaches its session's prompt (sidetest.mjs checks what each got).
    private func deskAnswers(_ d: DeskView, _ hub: HubClient, jump: String, site: String, letter: String, reel: String) {
        let group = { (k: String) in hub.state?.deskSession(k)?.group ?? "none" }
        d.main.contentView.scroll(to: .zero)
        d.main.reflectScrolledClipView(d.main.contentView)
        // The question: its suggested answers as buttons, a field for words; Open its chat only a link.
        check("desk_chat_card_answers", d.buttons["chat:\(jump):0"]?.title == "Keep coyote time at 120 ms" && d.buttons["chat:\(jump):1"]?.title == "Try 90 ms in the next build"
              && d.fields["chat:\(jump)"]?.placeholderString == "Something else? Type it here" && d.buttons["chat:\(jump)"]?.kind == .link,
              "\(d.buttons.filter { $0.key.hasPrefix("chat:\(jump)") }.map { "\($0.key)=\($0.value.title) \($0.value.kind)" }.sorted()) field \(d.fields["chat:\(jump)"]?.placeholderString ?? "none")")
        // The dialog: its own lines, its options as buttons, no field (its options are known).
        check("desk_dialog_card_options", d.buttons["chat:\(site):0"]?.title == "Yes" && d.buttons["chat:\(site):2"] != nil && d.fields["chat:\(site)"] == nil && findLabel(d.main) { $0.hasPrefix("Bash command\nnpm install") }
              && findLabel(d.main) { $0 == "Do you want to proceed?" })
        settle(0.3)
        deskShot("desk-8-calls.png")
        // Your calls in design I, layout B (SelfTestDeskCalls.swift): one column newest first, the bands, the keyed rows.
        deskCallsLayout(d, hub, jump: jump, letter: letter)
        // Answered from the card, in words: pasted on two lines (both kept in the box, 2026-12-07), then its blue arrow
        // pressed; the session takes it with its line break and the call leaves.
        deskSayArrowSends(d, key: "chat:\(jump)", pasted: "Try 90 ms,\nand keep the test level as it is")
        check("desk_chat_reply_posted", wait(8) { d.log.contains("replied \(jump)") }, d.log.suffix(3).joined(separator: " | "))
        // It takes it, works, and hands back: Back to you, as the board says.
        check("desk_chat_call_answered", wait(15) { group(jump) == "back" && d.rows["chat:\(jump)"] == nil && d.rows["back:\(jump)"] != nil }, "\(group(jump))")
        check("desk_chat_reply_toast", noticeSays(t("desk.sentTo", ["title": hub.state?.deskSession(jump)?.title ?? "Jump feel"])) || d.log.contains("replied \(jump)"))
        settle(0.3)
        deskShot("desk-8-call-answered.png", toasts: true)
        // The dialog, with its Yes: the keys that pick it, read back from its screen; it leaves Your calls.
        if let b = d.buttons["chat:\(site):0"] { pressDesk(b) }
        check("desk_dialog_reply_posted", wait(10) { d.log.contains("replied \(site)") }, d.log.suffix(3).joined(separator: " | "))
        check("desk_dialog_call_answered", wait(25) { group(site) == "moving" && d.rows["chat:\(site)"] == nil }, "\(group(site))")
        // The draft: its own card under Your calls, "Your draft", Send and Clear; Send presses Enter on it in its prompt.
        check("desk_draft_card", d.rows["draftcard:\(letter)"] != nil && d.rows["session:\(letter)"] == nil && findLabel(d.main) { $0 == "add the footer to every page, not just the first" }
              && d.buttons["draft:\(letter):send"] != nil && d.buttons["draft:\(letter):clear"] != nil && findLabel(d.main) { $0 == t("pdesk.draftInPrompt") } && findLabel(d.main) { $0 == t("pdesk.kindDraft") })
        if let r = d.rows["draftcard:\(letter)"] { d.main.contentView.scroll(to: NSPoint(x: 0, y: max(0, r.convert(r.bounds, to: d.main.documentView).minY - 200))); d.main.reflectScrolledClipView(d.main.contentView) }
        settle(0.3)
        deskShot("desk-9-draft.png")
        if let b = d.buttons["draft:\(letter):send"] { pressDesk(b) }
        check("desk_draft_sent", wait(8) { d.log.contains("draft sent \(letter)") }, d.log.suffix(3).joined(separator: " | "))
        check("desk_draft_gone_from_row", wait(15) { hub.state?.deskSession(letter)?.draft == nil && d.buttons["draft:\(letter):send"] == nil })
        // Back to you: a session that finished its turn and handed back. The start of its last reply as Markdown, Read it
        // all in its chat at its foot (SelfTestDeskReply.swift), the reply box to say what's next; answered here, typed
        // into its session, then Enter.
        let longReply = deskReplyCard(d, hub, reel: reel)
        if let r = d.rows["back:\(reel)"] { d.main.contentView.scroll(to: NSPoint(x: 0, y: max(0, r.convert(r.bounds, to: d.main.documentView).minY - 200))); d.main.reflectScrolledClipView(d.main.contentView) }
        check("desk_back_card", d.rows["back:\(reel)"] != nil && findLabel(d.main) { $0 == t("desk.backToYou") } && d.folds["back:\(reel)"] != nil
              && d.fields["back:\(reel)"]?.placeholderString == t("pdesk.sayWhatsNext") && d.buttons["readAll:\(reel)"]?.title == t("pdesk.readInChat") && d.buttons["readAll:\(reel)"]?.kind == .link,
              "fields \(d.fields.keys.sorted())")
        // The reply box grows with long words, one line to four, then scrolls; Return adds no line.
        deskSayGrows(d, key: "back:\(reel)")
        deskSayType(d, key: "back:\(reel)", "Put the music on the second track")
        settle(0.3)
        deskShot("desk-9-back-to-you.png")
        // Enter sends it (Return in the box, as the keyboard gives it).
        deskSayReturn(d, key: "back:\(reel)")
        check("desk_back_reply_posted", wait(8) { d.log.contains("replied \(reel)") }, d.log.suffix(3).joined(separator: " | "))
        check("desk_back_reply_field_cleared", wait(5) { (d.fields["back:\(reel)"]?.stringValue ?? "") == "" })
        // It takes it and hands back again: Back to you once more, with its new words.
        check("desk_back_answered_comes_back", wait(15) { hub.state?.deskSession(reel)?.recap == "The music is on the second track now." && hub.state?.deskSession(reel)?.reply == "The music is on the second track now." && d.rows["back:\(reel)"] != nil },
              hub.state?.deskSession(reel)?.recap ?? "none")
        // A short reply: whole on the card, no fade; Read it all in its chat still opens its chat.
        check("desk_back_short_reply_whole", wait(3) { d.folds["back:\(reel)"]?.doc.text.string == "The music is on the second track now." && d.folds["back:\(reel)"]?.isCut == false && d.buttons["readAll:\(reel)"]?.isHidden == false })
        // A session's detail: what the person says to it, typed into it.
        // The card pressed (its own press: the window off screen is never the key one, and a first click on a card's
        // padding in a window that is not key only brings the window forward).
        if let r = d.rows["back:\(reel)"] { r.scrollToVisible(r.bounds); r.press() }
        // The card's press: its chat, at its last reply (2026-12-02: "When tapping a card ... just show an empty
        // pannel"); its Last reply tab one press away, with what to say next and its done-when.
        check("desk_back_card_opens_its_chat", wait(3) { d.selectedSession == reel && d.panelTab == .chat && d.chat?.key == reel }, "sel \(d.selectedSession ?? "none") tab \(d.panelTab == .chat ? "chat" : "other")")
        d.showTab(.other)
        check("desk_detail_reply_field", wait(3) { d.selectedSession == reel && d.fields["say:\(reel)"]?.placeholderString == t("desk.sayWhatsNext") && d.detailReply != nil }, "sel \(d.selectedSession ?? "none") \(d.fields.keys.sorted()) \(d.log.suffix(4).joined(separator: " | "))")
        if let f = d.fields["say:\(reel)"] { f.stringValue = "Fade the music out at the end"; f.onChange?(f.stringValue) }
        settle(0.3)
        deskShot("desk-9-detail-reply.png")
        // Its last hand-back as it stands before the reply (the hub says Back to you until its stand-in takes it).
        let sinceBeforeReply = hub.state?.deskSession(reel)?.since
        if let f = d.fields["say:\(reel)"] { f.onSubmit?(f.stringValue) }
        check("desk_detail_reply_posted", wait(8) { d.log.contains("replied \(reel)") }, d.log.suffix(3).joined(separator: " | "))
        check("desk_detail_reply_field_cleared", wait(5) { (d.fields["say:\(reel)"]?.stringValue ?? "") == "" })
        // Give it a done-when from the panel: the session asked, the reply making room (it is on its card); Write them
        // myself stops asking and opens empty lines; Read it all brings the reply back, the done-when folded.
        // Once its stand-in has handed back after that reply (a later hand-back, not the one from before it).
        _ = wait(15) { group(reel) == "back" && hub.state?.deskSession(reel)?.since != sinceBeforeReply && d.rows["doneWhen:\(reel)"] != nil }
        let sinceBeforeAsk = hub.state?.deskSession(reel)?.since
        if let r = d.rows["doneWhen:\(reel)"] { r.press() }
        check("desk_reply_panel_done_when_asks", wait(8) { d.log.contains { $0.hasPrefix("asked checks \(reel)") } && d.buttons["writeOwn:\(reel)"] != nil && d.detailReply == nil && d.buttons["replyShow:\(reel)"] != nil },
              d.log.suffix(3).joined(separator: " | "))
        settle(0.3)
        deskShot("desk-9-reply-panel-asking.png")
        if let b = d.buttons["writeOwn:\(reel)"] { pressDesk(b) }
        check("desk_reply_panel_done_when_opens", wait(3) { d.fields["check:\(reel):0"] != nil && d.buttons["make:\(reel)"]?.title == t("desk.makeWork") && d.buttons["writeOwn:\(reel)"] == nil })
        check("desk_write_myself_stops_asking", wait(8) { hub.state?.deskSession(reel)?.drafted == nil }, "\(hub.state?.deskSession(reel)?.raw["drafted"] ?? "none")")
        // Its stand-in hands back again once it has taken the ask: a hand-back later than the one before the ask, and the
        // Desk drawing it. The Desk holds a hub state up to 1.6 s while a box has just been given the keyboard (Write them
        // myself gives it the first check line: DeskField.becomeFirstResponder, typingHere), so the hub's state alone
        // can say Back to you while the panel still shows the session at work, with no Read it all yet.
        let backAgain = wait(30) { group(reel) == "back" && hub.state?.deskSession(reel)?.reply != nil && hub.state?.deskSession(reel)?.since != sinceBeforeAsk }
        let drawn = wait(5) { d.buttons["replyShow:\(reel)"]?.window != nil }
        let readAll = d.buttons["replyShow:\(reel)"]
        let readAllWas = readAll == nil ? "none" : readAll?.window == nil ? "out of the window" : "pressed"
        if let b = readAll, drawn { pressDesk(b) }
        check("desk_reply_shown_again", wait(5) { d.detailReply != nil && d.rows["doneWhen:\(reel)"] != nil && d.fields["check:\(reel):0"] == nil },
              "back to you again \(backAgain) (\(group(reel)), since \(sinceBeforeAsk ?? "none") to \(hub.state?.deskSession(reel)?.since ?? "none")), Read it all \(readAllWas): " + d.log.suffix(3).joined(separator: " | "))
        d.select(session: nil)
        // One project's page: its Back to you is its call, one line under Waiting on you; another: its session waiting
        // on others among its sessions, no call.
        d.show(project: "reel-maker")
        check("desk_one_project_back", wait(6) { d.rows["pp:call:s:\(reel)"] != nil && d.rows["project:reel-maker"]?.fill == "card" } && findLabel(d) { $0 == t("pp.needsYou", ["n": "1"]) })
        settle(0.3)
        deskShot("desk-10-one-project-back.png")
        let print = hub.state?.deskSessions.first { $0.project == "print-shop" }?.key ?? ""
        d.show(project: "print-shop")
        check("desk_one_project_waiting", wait(6) { d.rows["pp:session:\(print)"] != nil && d.rows["pp:call:s:\(reel)"] == nil } && !findLabel(d.main) { $0 == t("pp.waitingOnYou") })
        settle(0.3)
        deskShot("desk-10-one-project-waiting.png")
        d.show(project: nil)
        d.main.contentView.scroll(to: .zero)
        d.main.reflectScrolledClipView(d.main.contentView)
        settle(0.3)
        // Three Back to you cards, each as tall as the next, on one screen with Moving under them.
        deskReplyLayout(d, long: longReply ?? "")
    }

    /// The projects column's rows, in order, as words (what the person reads there).
    private func columnRows(_ d: DeskView) -> [String] {
        d.rows.filter { $0.key.hasPrefix("project:") }
            .map { (k: $0.key, y: $0.value.convert($0.value.bounds, to: d.nav.documentView).minY, a: $0.value.accessibilityLabel() ?? "") }
            .sorted { $0.y < $1.y }.map { "\($0.k)=\($0.a)" }
    }

    /// A project picked in the sidebar: the sidebar stays as it is (the same rows, in the same order, with the same
    /// words), only its row lit; the top bar names it; the main column is its page, only its calls, work and sessions;
    /// the Desk row and Esc show everything again.
    private func deskOneProject(_ d: DeskView, _ hub: HubClient, _ moving: HubWork?) {
        d.show(project: nil)
        settle(0.4)
        let before = columnRows(d)
        let mainAll = d.rows.keys.filter { $0.hasPrefix("work:") || $0.hasPrefix("session:") || $0.hasPrefix("chat:") || $0.hasPrefix("call:") || $0.hasPrefix("gate:") }
        if let r = d.rows["project:paper-boat"] { click(r) }
        check("desk_one_project", wait(3) { d.scope == "paper-boat" && d.selected == nil })
        settle(0.5)
        let after = columnRows(d)
        check("desk_one_project_same_column", before == after && before.count >= 32, "before \(before.count) after \(after.count): \(zip(before, after).first { $0 != $1 }.map { "\($0.0) vs \($0.1)" } ?? "same rows")")
        check("desk_one_project_row_lit", d.rows["project:paper-boat"]?.fill == "card" && d.rows["desk"]?.fill == nil && d.foot.isHidden == false && d.nav.frame.width == DeskView.sideW - 25)
        check("desk_one_project_title", findLabel(d.top) { $0 == "paper-boat" } && findLabel(d.top) { $0 == t("nav.aProject") })
        // Its page (docs/NAVIGATION.md): only its own work, its calls and sessions; Moving with its piece of work.
        _ = wait(6) { d.projectData != nil }
        settle(0.4)
        let st = hub.state
        let inMain = d.rows.keys.filter { $0.hasPrefix("pp:work:") || $0.hasPrefix("pp:call:") || $0.hasPrefix("pp:session:") || $0.hasPrefix("pp:ready:") }
        let theirs = inMain.allSatisfy { k in
            if k.hasPrefix("pp:work:") || k.hasPrefix("pp:ready:") { return st?.work(String(k.split(separator: ":").last ?? ""))?.project == "paper-boat" }
            if k.hasPrefix("pp:session:") { return k.dropFirst(11).hasPrefix("paper-boat/") }
            return true
        }
        check("desk_one_project_main_filtered", theirs && inMain.contains("pp:work:\(moving?.id ?? "-")") && mainAll.count > 0,
              "\(inMain.sorted()) of \(mainAll.count)")
        check("desk_one_project_same_sections", findLabel(d.main) { $0 == t("pp.movingHead") } && findLabel(d.main) { $0 == t("pp.sessions") })
        deskShot("desk-5-one-project.png")
        // A piece of work picked there: its chat beside the page when it has a session (chat first), else its detail; the
        // column unchanged.
        if let r = d.rows["pp:work:\(moving?.id ?? "")"] { r.press() }
        check("desk_one_project_detail", wait(4) { (d.selected == moving?.id || d.panelTab == .chat) && d.buttons["detailClose"] != nil } && columnRows(d) == before)
        settle(0.4)
        deskShot("desk-5-one-project-detail.png")
        check("desk_one_project_esc_detail", escKey() && d.selected == nil && d.selectedSession == nil && d.scope == "paper-boat")
        // The Desk row: everything again.
        if let r = d.rows["desk"] { click(r) }
        check("desk_all_projects_row", wait(3) { d.scope == nil } && columnRows(d) == before)
        if let r = d.rows["project:paper-boat"] { click(r) }
        _ = wait(3) { d.scope == "paper-boat" }
    }

    /// A button's own click (its action, as a press and release run it).
    func pressDesk(_ b: NSButton) {
        window.contentView?.layoutSubtreeIfNeeded()
        b.performClick(nil)
        settle(0.2)
    }

    func deskShot(_ name: String, toasts: Bool = false) {
        if board.phoneCard.isOpen { board.phoneCard.close() }
        // The toasts of earlier steps (a question elsewhere, Started) off the picture, unless it is about one.
        window.contentView?.layoutSubtreeIfNeeded()
        settle(0.4)
        picture(name)
        check("desk_picture_\(name)", FileManager.default.fileExists(atPath: dir.appendingPathComponent(name).path), name)
    }

    /// Esc, as the board's key watch hands it on.
    func escKey() -> Bool {
        let done = board.escape()
        settle(0.3)
        return done
    }

    /// Labels under a view, the inner field of wrapped text too.
    func textFields(_ v: NSView) -> [NSTextField] { ((v as? NSTextField).map { [$0] } ?? []) + v.subviews.flatMap { textFields($0) } }

    /// The project bold at `size` in the first text colour, whole; the title under it in the second text colour.
    func projectLeads(_ v: NSView?, _ project: String, _ title: String?, size: CGFloat) -> Bool {
        guard let v, let title, v.window != nil else { return false }
        guard let p = textFields(v).first(where: { $0.stringValue == project && $0.font?.pointSize == size && !$0.isHiddenOrHasHiddenAncestor }),
              let near = p.superview?.superview, let tl = textFields(near).first(where: { $0.stringValue == title }), let pf = p.font, let tf = tl.font else { return false }
        let bold = pf.fontDescriptor.symbolicTraits.contains(.bold)
        let pr = p.convert(p.bounds, to: nil), tr = tl.convert(tl.bounds, to: nil)
        let whole = p.bounds.width + 0.5 >= p.intrinsicContentSize.width || p.intrinsicContentSize.width == NSView.noIntrinsicMetric
        return bold && !tf.fontDescriptor.symbolicTraits.contains(.bold) && tf.pointSize < size && whole
            && sameColor(p.textColor, "tx", p) && sameColor(tl.textColor, "tx2", tl) && tr.maxY <= pr.minY + 1
    }
    func leadsWhy(_ v: NSView?, _ project: String) -> String {
        guard let v else { return "no view" }
        return textFields(v).filter { $0.stringValue == project }.map { "\($0.font?.pointSize ?? 0) \($0.font?.fontDescriptor.symbolicTraits.contains(.bold) == true ? "bold" : "regular") w \(Int($0.bounds.width))/\(Int($0.intrinsicContentSize.width)) at \($0.convert($0.bounds, to: nil))" }.joined(separator: "; ")
    }

    func findLabel(_ v: NSView, _ match: (String) -> Bool) -> Bool {
        if let f = v as? NSTextField, match(f.stringValue) { return true }
        return v.subviews.contains { findLabel($0, match) }
    }

    /// The hub's state with a session's done-when answered on its row, as `ravenry checks` from its pane leaves it.
    func deskWithDraft(_ st: HubState?, _ key: String, outcome: String, checks: [String]) -> HubState? {
        guard var raw = st?.raw, var desk = raw["desk"] as? [String: Any], var ss = desk["sessions"] as? [[String: Any]],
              let i = ss.firstIndex(where: { $0["key"] as? String == key }), var dr = ss[i]["drafted"] as? [String: Any] else { return st }
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        dr["answeredAt"] = f.string(from: Date())
        dr["outcome"] = outcome
        dr["checks"] = checks
        ss[i]["drafted"] = dr
        ss[i]["checks"] = checks
        desk["sessions"] = ss
        raw["desk"] = desk
        return HubState(raw)
    }

    /// paper-boat's piece of work (1 of 2 proven), from the hub.
    private func st0Moving(_ hub: HubClient) -> HubWork? { hub.state?.works.first { $0.project == "paper-boat" } }

    /// A label's colour is one of Ravenry's, as its view's appearance draws it.
    func sameColor(_ c: NSColor?, _ token: String, _ v: NSView?) -> Bool {
        guard let c, let v else { return false }
        var same = false
        v.effectiveAppearance.performAsCurrentDrawingAppearance {
            guard let a = c.usingColorSpace(.sRGB), let b = Design.color(token).usingColorSpace(.sRGB) else { return }
            same = abs(a.redComponent - b.redComponent) < 0.01 && abs(a.greenComponent - b.greenComponent) < 0.01 && abs(a.blueComponent - b.blueComponent) < 0.01 && abs(a.alphaComponent - b.alphaComponent) < 0.01
        }
        return same
    }

    /// The words said: on screen in place (a band, a nudge, a line under a box), or a line of the day's Activity.
    func noticeSays(_ s: String) -> Bool {
        if Notices.shared.lines.prefix(30).contains(where: { $0.text.contains(s) }) { return true }
        guard let root = window.contentView else { return false }
        return findLabel(root) { $0.contains(s) }
    }
}
