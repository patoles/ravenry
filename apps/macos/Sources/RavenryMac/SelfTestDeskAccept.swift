// --screen deskaccept: finished work on the Desk says what it came to (DeskAccept.swift, accept-fixture.mjs; the
// accept-what picture A, picked 2026-12-13 after "It asks me to accept but I don't know what, tapping the card opens
// the chat"), and work done in place with nothing to merge is done by itself, under Done today with Reopen (2026-12-13:
// "No Accept: show it under Done today, with Reopen"). The app's clock held at 18:00 on the plans' day.
//
// - Ready to accept holds only the piece of work in its own worktree (its Accept merges it), Accept live; Done today
//   holds the three run in their project's folder, the newest first.
// - Done today comes after Working, folded at launch to its head, its count and a chevron, no line under it (2026-12-15:
//   "it should be collapsed, it's secondary info"); a press opens it, a press folds it again.
// - Under Done today each one done by itself is one compact line (the accepted line's look): its result's headline in
//   green ("1 step done" with no headline), "Done at 11:32 · Reopen", What was done; no card, no Accept.
// - A click on episode-tutor's line opens it in place into its result card: "plan done", its count, THE RESULT with
//   the arm taken, one row per step (Do, Gate, Do, Do, Branch) with its name, its result and its time, the goal and
//   done when, the proof lines, the gate's question with "You answered:", the arms with "Taken:", Its chat at its
//   foot, "Done at 11:32 · Reopen" where Accept was; no panel, no chat. Less closes it back to its line.
// - Its chat opens its session's chat in the panel.
// - The plan after it ("Models in the browser", accept-browser.md): each step's result its own part of its Log's
//   "Steps 1 to 3 done: a, b, c", never a file first; opened, each file under its proof lines. No "finished N min
//   ago" on either: they finished hours before (the hub's readyAt).
// - weather-widget's piece of work of one done-when check: its proof tile, no step rows, done, a click opens its panel.
// - Reopen sticks: the plan goes to Ready to accept with Accept and stays there; Accept accepts it, its accepted line
//   under Done today.
// - Its session asked something new (arrival 1), its pieces of work done: a Working row of its own under Working, never
//   held inside a done piece of work; the work still under Done today.

import AppKit

extension SelfTestBoard {
    func screenDeskAccept() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 1000)
        // 18:00 on the plans' day (accept-fixture.mjs FIXTURE_NOW): today, after every plan finished.
        let cal = Calendar.current
        let six = cal.date(bySettingHour: 18, minute: 0, second: 0, of: Date()) ?? Date()
        let realNow = When.now
        When.now = { six }
        defer { When.now = realNow }
        let d = board.desk
        let hub = board.hub
        let works = { hub.state?.works ?? [] }
        check("acc_in_place_done_by_itself", wait(20) { works().filter { $0.autoDone }.count >= 3 && works().contains { $0.state == "ready" } }, works().map { "\($0.title):\($0.state):\($0.autoDone)" }.joined(separator: ", "))
        guard let w = works().first(where: { $0.title == "Better Japanese transcripts" }), let c = works().first(where: { $0.title == "Show the units you picked" }),
              let wt = works().first(where: { $0.title == "Feels-like temperature" }) else { return }
        check("acc_hub_steps", w.autoDone && w.steps.count == 5 && c.steps.isEmpty && w.result?["title"] as? String == "Lessons use filtered lines only" && w.line == "Done at 11:32", "\(w.steps.count) \(c.steps.count) \(w.line)")
        check("acc_worktree_waits_on_accept", wt.state == "ready" && !wt.autoDone && wt.ownWorktree?["branch"] as? String == "feels-like", wt.state)
        board.render(force: true)
        settle(0.3)
        if let row = board.sidebar.rows["page:desk"] { click(row) }
        check("acc_desk_shown", wait(4) { self.board.deskShown && !d.isHidden }, board.log.suffix(2).joined(separator: " | "))
        d.show(project: nil)
        settle(0.8)
        let heads = d.pinHeads.map { "\($0.key):\($0.n)" }
        let ri = heads.firstIndex(of: "desk.readyToAccept:1"), di = heads.firstIndex(of: "desk.doneToday:3")
        check("acc_sections_ready_holds_the_worktree_work_done_today_three", ri != nil && di != nil && ri! < di!, heads.joined(separator: " "))
        check("acc_worktree_card_accept_live", d.rows["work:\(wt.id)"] != nil && d.buttons["accept:\(wt.id)"]?.isEnabled == true)
        if let v = d.rows["work:\(wt.id)"] { accShot(v, "done-today-mac-worktree-ready.png") }
        // Done today after Working, folded at launch: its head with its count and a chevron, none of its lines; a press opens
        // it, a press folds it again.
        let fh = d.pinHeads.map(\.key)
        let folded = { [w, c].allSatisfy { d.rows["doneLine:\($0.id)"] == nil } }
        check("acc_done_today_folded_under_working", !d.doneOpen && folded() && d.rows["doneFold"].map { self.findLabel($0) { $0 == "· 3" } } == true
              && (fh.firstIndex(of: "desk.moving") ?? Int.max) < (fh.firstIndex(of: "desk.doneToday") ?? -1), fh.joined(separator: " "))
        if let f = d.rows["doneFold"] { f.scrollToVisible(f.bounds); settle(0.4); deskShot("done-today-mac-folded.png") }
        if let f = d.rows["doneFold"] { click(f) }
        check("acc_done_today_press_opens_it", wait(3) { d.doneOpen && d.rows["doneLine:\(w.id)"] != nil && d.rows["doneLine:\(c.id)"] != nil }, d.log.suffix(2).joined(separator: " | "))
        // Opened: its last line in sight, its head and Working above it.
        if let l = d.rows["doneLine:\(c.id)"] { l.scrollToVisible(l.bounds); settle(0.4); deskShot("done-today-mac-unfolded.png") }
        if let f = d.rows["doneFold"] { click(f) }
        check("acc_done_today_press_again_folds_it", wait(3) { !d.doneOpen && folded() }, d.log.suffix(2).joined(separator: " | "))
        if let f = d.rows["doneFold"] { click(f) }
        _ = wait(3) { d.doneOpen && d.rows["doneLine:\(w.id)"] != nil }
        let sp = { (s: String) in s.replacingOccurrences(of: "\u{00A0}", with: " ") }
        let has = { (v: NSView?, s: String) -> Bool in v.map { self.findLabel($0) { sp($0) == s } } ?? false }
        let starts = { (v: NSView?, s: String) -> Bool in v.map { self.findLabel($0) { sp($0).hasPrefix(s) } } ?? false }
        func stepIds(_ v: NSView?) -> [String] {
            guard let v else { return [] }
            var out: [String] = []
            func walk(_ x: NSView) { if x.accessibilityIdentifier().hasPrefix("accStep:") { out.append(x.accessibilityIdentifier()) }; x.subviews.forEach(walk) }
            walk(v)
            return out
        }
        // Closed under Done today: one compact line each (the accepted line's look), its result's headline in green,
        // "Done at 11:32 · Reopen", What was done; no card, no Accept.
        func lineOK(_ x: HubWork, _ headline: String, _ time: String) -> Bool {
            guard let l = d.rows["doneLine:\(x.id)"] else { return false }
            return has(l, headline) && has(l, x.title) && has(l, t("desk.doneAt", ["time": time]) + " ·") && d.buttons["reopen:\(x.id)"]?.title == t("desk.reopen")
                && d.buttons["accOpen:\(x.id)"]?.title == t("desk.whatWasDone") && d.buttons["accept:\(x.id)"] == nil && stepIds(l).isEmpty && l.frame.height <= 90
        }
        guard let bw = works().first(where: { $0.title == "Models in the browser" }) else { check("acc_browser_work", false, works().map(\.title).joined(separator: ", ")); return }
        check("acc_done_lines_compact", lineOK(w, "Lessons use filtered lines only", "11:32") && lineOK(bw, "The extension runs everything locally, no server", "13:40") && lineOK(c, t("desk.oneStepDone"), "09:40"),
              ["w", "bw", "c"].enumerated().map { i, _ in "\(d.rows["doneLine:\([w, bw, c][i].id)"]?.frame.height ?? -1)" }.joined(separator: " "))
        if let l = d.rows["doneLine:\(w.id)"] { accShot(l, "done-today-mac-line.png") }
        deskShot("done-today-mac-desk.png")
        guard let line = d.rows["doneLine:\(w.id)"] else { return }

        // A click on its line: opened in place into its result card, no panel, no chat.
        click(line)
        let open = wait(3) { d.accOpen.contains(w.id) }
        settle(0.5)
        let card2 = d.rows["work:\(w.id)"]
        check("acc_click_opens_in_place_into_its_card", open && d.rows["doneLine:\(w.id)"] == nil && stepIds(card2) == (1...5).map { "accStep:\($0)" } && d.selected == nil && d.selectedSession == nil && d.detail == nil, "open \(open) selected \(d.selected ?? "-") session \(d.selectedSession ?? "-")")
        check("acc_card_no_accept_done_at_reopen", d.buttons["accept:\(w.id)"] == nil && has(card2, t("desk.doneAt", ["time": "11:32"]) + " ·") && d.buttons["reopen:\(w.id)"]?.title == t("desk.reopen"))
        check("acc_card_plan_done_and_count", has(card2, t("desk.planDone")) && has(card2, t("desk.stepsCount", ["n": "5", "list": "\(t("desk.stepsCountDone", ["n": "4"])), \(t("desk.stepsCountSkippedYou", ["n": "1"]))"])))
        check("acc_card_result_on_top", has(card2, t("desk.theResult").uppercased()) && has(card2, "Lessons use filtered lines only") && starts(card2, "Best single source is turbo"))
        check("acc_card_rows_kinds_and_results", has(card2, t("desk.stepKindGate")) && has(card2, t("desk.stepKindBranch")) && has(card2, "Which services, with which key?")
              && has(card2, "You chose: skip cloud, go to the line filter with local models") && starts(card2, "Skipped: you chose") && has(card2, "No: lessons use filtered lines only") && has(card2, "11:32"))
        check("acc_open_goal_and_done_when", starts(card2, t("desk.goal").uppercased() + "  ") && starts(card2, t("desk.doneWhen").uppercased() + "  every model below is scored"))
        check("acc_open_proofs_and_file", has(card2, "Turbo is best on all 3; clean scenes 7 %, loud music 18 to 27 %") && has(card2, "bench/asr/scores/table.md") && has(card2, "Real errors kept: 9, mostly names and game terms"))
        check("acc_open_gate_question_and_answer", starts(card2, "Local turbo is at 6 % on the two calm episodes") && has(card2, "\(t("desk.youAnsweredLabel")) skip cloud, go to the line filter with local models"))
        check("acc_open_arms_taken", has(card2, "If no: lessons use filtered lines only") && has(card2, "If yes: lessons can use the full transcript of that source") && starts(card2, t("desk.armTaken", ["why": "Best single source is turbo"])))
        check("acc_open_its_chat_and_less", d.buttons["accChat:\(w.id)"] != nil && d.buttons["accOpen:\(w.id)"]?.title == t("desk.less"))
        if let v = card2 { accShot(v, "done-today-mac-open.png") }

        // Less closes it back to its line; What was done opens it again.
        if let b = d.buttons["accOpen:\(w.id)"] { pressDesk(b) }
        check("acc_less_back_to_its_line", wait(3) { !d.accOpen.contains(w.id) && d.rows["doneLine:\(w.id)"] != nil } && d.buttons["accChat:\(w.id)"] == nil)
        if let b = d.buttons["accOpen:\(w.id)"] { pressDesk(b) }
        check("acc_what_was_done_opens_it", wait(3) { d.buttons["accChat:\(w.id)"] != nil && d.rows["doneLine:\(w.id)"] == nil })
        // Its chat: its session's chat in the panel.
        let sf = w.liveSessions.last?["surfaceId"] as? String ?? ""
        if let b = d.buttons["accChat:\(w.id)"] { pressDesk(b) }
        check("acc_its_chat_opens_the_chat", wait(4) { d.selectedSession == "\(w.project)/\(sf)" }, "session \(d.selectedSession ?? "-") want \(w.project)/\(sf)")
        d.select(work: nil)
        settle(0.4)
        if d.accOpen.contains(w.id), let b = d.buttons["accOpen:\(w.id)"] { pressDesk(b); _ = wait(3) { !d.accOpen.contains(w.id) } }

        // The plan after it: its rows each with its own part of the Log's line, never a file first; its files.
        let bres = bw.steps.map { $0["res"] as? String ?? "" }
        check("acc_browser_hub_results", bres == ["Turbo 241 s at 15.3 %", "SenseVoice 249 s at 22.1 %", "Filter 79 kept at 94.9 %", "Yes: the extension runs everything locally, no server"], bres.joined(separator: " | "))
        if let b = d.buttons["accOpen:\(bw.id)"] { pressDesk(b) }
        _ = wait(3) { d.accOpen.contains(bw.id) }
        settle(0.5)
        let bc = d.rows["work:\(bw.id)"]
        check("acc_browser_rows_drawn_no_file_first", stepIds(bc) == (1...4).map { "accStep:\($0)" } && has(bc, "Turbo 241 s at 15.3 %") && has(bc, "SenseVoice 249 s at 22.1 %")
              && has(bc, "Filter 79 kept at 94.9 %") && !starts(bc, "Bench/") && has(bc, "13:40"), stepIds(bc).joined(separator: ","))
        check("acc_browser_open_names_each_file", has(bc, "bench/asr/scores/-dUOzVp6-Y0.vad02.turbo-web.json") && has(bc, "bench/asr/scores/-dUOzVp6-Y0.linefilter-web.json"))
        if let b = d.buttons["accOpen:\(bw.id)"] { pressDesk(b) }
        _ = wait(3) { !d.accOpen.contains(bw.id) }
        let bAt = When.date(bw.raw["readyAt"] as? String)
        check("acc_no_finished_on_plans_finished_long_ago", Notices.shared.finishedWords(w.id) == nil && Notices.shared.finishedWords(bw.id) == nil && bAt.map { cal.isDate($0, inSameDayAs: six) } == true,
              "\(Notices.shared.finishedWords(bw.id) ?? "-") \(bw.raw["readyAt"] as? String ?? "no readyAt")")

        // The checked piece of work (frozen checks): opened, its tile, no rows, its Less; a click on its title its panel.
        if let b = d.buttons["accOpen:\(c.id)"] { pressDesk(b) }
        _ = wait(3) { d.accOpen.contains(c.id) }
        settle(0.5)
        let cc = d.rows["work:\(c.id)"]
        check("acc_checked_opened_its_tile_done_less", cc != nil && stepIds(cc).isEmpty && !has(cc, t("desk.theResult").uppercased()) && has(cc, t("desk.ticked", ["n": "1", "of": "1"])) && d.buttons["accept:\(c.id)"] == nil && has(cc, t("desk.doneAt", ["time": "09:40"]) + " ·") && d.buttons["accOpen:\(c.id)"]?.title == t("desk.less"), "\(cc != nil)")
        if let v = cc { accShot(v, "done-today-mac-checked-open.png") }
        if let v = cc, let tl = textFields(v).first(where: { $0.stringValue == c.title }) { click(tl) }
        check("acc_checked_click_opens_its_panel", wait(3) { d.selected == c.id }, d.selected ?? "-")
        if let pv = d.detail { check("acc_checked_panel_says_done_at", findLabel(pv) { $0 == t("desk.doneAt", ["time": "09:40"]) }) }
        d.select(work: nil)
        settle(0.4)
        if let b = d.buttons["accOpen:\(c.id)"] { pressDesk(b) }
        check("acc_checked_less_back_to_its_line", wait(3) { !d.accOpen.contains(c.id) && d.rows["doneLine:\(c.id)"] != nil })

        // Reopen sticks: Ready to accept with Accept, tick after tick; then Accept accepts it, its line under Done today.
        if let b = d.buttons["reopen:\(w.id)"] { pressDesk(b) }
        let re = wait(8) { hub.state?.work(w.id)?.state == "ready" }
        settle(4)
        check("acc_reopen_sticks_ready_with_accept", re && hub.state?.work(w.id)?.state == "ready" && wait(4) { d.buttons["accept:\(w.id)"]?.isEnabled == true } && d.buttons["reopen:\(w.id)"] == nil
              && d.pinHeads.contains { $0.key == "desk.readyToAccept" && $0.n == 2 }, d.log.suffix(3).joined(separator: " | "))
        if let v = d.rows["work:\(w.id)"] { accShot(v, "done-today-mac-reopened.png") }
        if let b = d.buttons["accept:\(w.id)"] { pressDesk(b) }
        check("acc_accept_posted", wait(8) { hub.state?.work(w.id)?.state == "accepted" && hub.state?.work(w.id)?.autoDone == false }, d.log.suffix(2).joined(separator: " | "))
        check("acc_accepted_line_under_done_today", wait(4) { d.rows["accepted:\(w.id)"] != nil && d.pinHeads.contains { $0.key == "desk.doneToday" && $0.n == 3 } && !d.pinHeads.contains { $0.key == "desk.readyToAccept" && $0.n == 2 } })

        // Its session asked something new, its pieces of work done (2026-12-15: a project working, nothing under Working
        // on the Desk): a Working row of its own, under Working, its own chat (no Details of a done work);
        // the work still under Done today.
        check("acc_session_asked_again", arrival(1))
        let sk = "episode-tutor/" + (hub.state?.project("episode-tutor")?.sessions.first?.surfaceId ?? "-")
        let row = { hub.state?.deskSession(sk) }
        check("acc_done_work_session_working_its_own_row", wait(15) { row()?.group == "moving" && row()?.inWork == false && row()?.work == nil && d.rows["session:\(sk)"] != nil },
              "\(row()?.group ?? "no row") inWork \(row()?.inWork ?? false) work \(row()?.work ?? "-")")
        func y(_ v: NSView) -> CGFloat { v.convert(v.bounds, to: nil).midY }
        let wheads = d.pinHeads.map(\.key), mi = wheads.firstIndex(of: "desk.moving")
        let below = mi.flatMap { i in d.rows["session:\(sk)"].map { r in y(r) < y(d.pinHeads[i].view) && (i + 1 >= d.pinHeads.count || y(r) > y(d.pinHeads[i + 1].view)) } } ?? false
        check("acc_done_work_session_under_working", below && hub.state?.work(w.id)?.state == "accepted" && hub.state?.work(w.id)?.working == false && d.rows["accepted:\(w.id)"] != nil, wheads.joined(separator: " "))
        check("acc_done_work_session_no_details_of_the_done_work", row().map { d.detailsWork(hub.state!, $0) == nil } ?? false)
        if let r = d.rows["session:\(sk)"] { r.scrollToVisible(r.bounds); settle(0.5); deskShot("done-work-session-working-mac.png") }
    }

    /// The window with the card at its top, and the card alone (drawn whole, however tall).
    func accShot(_ v: NSView, _ name: String) {
        window.contentView?.layoutSubtreeIfNeeded()
        v.scrollToVisible(NSRect(x: 0, y: 0, width: v.bounds.width, height: min(v.bounds.height, 40)))
        settle(0.4)
        deskShot(name.replacingOccurrences(of: ".png", with: "-window.png"))
        guard let rep = v.bitmapImageRepForCachingDisplay(in: v.bounds) else { return }
        v.cacheDisplay(in: v.bounds, to: rep)
        let url = dir.appendingPathComponent(name)
        try? rep.representation(using: .png, properties: [:])?.write(to: url)
        check("acc_picture_\(name)", FileManager.default.fileExists(atPath: url.path), name)
    }
}
