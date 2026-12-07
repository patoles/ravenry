// The sessions a restart stopped (SESS-053; the restart picture C,
// DeskRestart.swift and RestartCard.swift), scripts/sidetest.mjs --screen
// restart, with Open on: Projects (the default off every screen) and with
// SIDETEST_OPEN_ON=desk: the demo hub's running file is from an older boot
// (MC_BOOT_TIME stands in for this Mac's start), with four sessions that ran
// before it and that nothing runs now (paper-boat mid-turn, notes-app,
// harbour-light on Codex, garden-planner). Stand-ins of claude and codex
// are first on the hub's PATH; each reports its SessionStart through this
// test's ravenryd a moment after it starts.
//
// - Either way the Desk comes in front with the restart first of Your
//   calls, in the call shell: "Restart" in blue, "4 sessions stopped", the
//   question, "paper-boat (mid-turn), notes-app, harbour-light,
//   garden-planner", Resume all 4, Review and Dismiss; no Start page framed
//   in the Desk; the counts say it with the other calls.
// - Review opens the whole card in the panel: its title, the four rows in
//   order with their chip, how long each ran and what it was doing, the
//   Mid-turn tag and note on paper-boat only, Resume per row, Resume all 4
//   and Dismiss with its note.
// - Resume all on the call posts to the hub; the call becomes its answered
//   line ("Resuming 1 of 4" and on); the panel's rows go Back with Show,
//   Resuming..., Next, one at a time in order, each session's tab
//   appearing as it comes back.
// - All back: the line says "All 4 back"; their four tabs, the first in
//   front of the board under the Desk, Updates' "All 4 sessions are
//   back.", and paper-boat in Needs you with "Stopped mid-turn by the
//   restart. Tell it to go on.", with no "needs you" line for it (the call
//   says it) nor for one that needed the person before. Show on a row in
//   the panel brings that session's tab.
// Pictures: native-restart-call-* (1280 and 900, dark and light),
// native-restart-review-1280-dark, native-restart-resuming-1280-dark,
// native-restart-back-1280-dark.

import AppKit

extension SelfTestBoard {
    func screenRestart() {
        let hub = board.hub
        let d = board.desk
        let key = DeskView.restartKey
        let got = wait(30) { (hub.state?.raw["restart"] as? [String: Any]) != nil }
        let c = hub.state?.raw["restart"] as? [String: Any] ?? [:]
        check("restart_card_in_state", got, "\(c["title"] ?? "none")")
        // The Desk in front, whatever Open on says, its call drawn first of Your calls.
        let call = { d.rows[key] }
        let inFront = wait(15) { self.board.deskShown && !self.board.deskFrame && call()?.window != nil && call()?.isHiddenOrHasHiddenAncestor == false }
        settle(0.8)
        check("restart_desk_in_front", inFront, "open on \(board.openOnWhere), deskShown \(board.deskShown), deskFrame \(board.deskFrame), front \(board.front), log \(board.log.suffix(8).joined(separator: " | "))")
        // No Start page framed in the Desk, never opened for it.
        let from = board.log.firstIndex { $0.hasPrefix("restart ") && $0.contains(": the call, ") } ?? board.log.count
        check("restart_no_framed_start", !board.deskFrame && !board.log[from...].contains("start"), "deskFrame \(board.deskFrame), front \(board.front), log \(board.log[from...].prefix(6).joined(separator: " | "))")
        check("restart_call_first", d.callOrder.first?.key == key, d.callOrder.prefix(3).map(\.key).joined(separator: ", "))
        // First as drawn: above every other card of the column.
        if let v = call(), let doc = d.column.documentView {
            let y = v.convert(v.bounds, to: doc).minY
            let others = d.callOrder.dropFirst().compactMap { d.rows[$0.key] ?? d.rows["folded:\($0.key)"] }.filter { $0.window != nil }.map { $0.convert($0.bounds, to: doc).minY }
            check("restart_call_drawn_first", others.allSatisfy { $0 > y }, "call at \(y), others \(others.prefix(4))")
        } else { check("restart_call_drawn_first", false, "no call drawn") }
        let words = call().map { allText($0) } ?? []
        check("restart_call_words", words.contains("Restart") && words.contains("4 sessions stopped") && words.contains("Resume the sessions that were running before the restart?")
              && words.contains("paper-boat (mid-turn), notes-app, harbour-light, garden-planner"), words.prefix(8).joined(separator: " | "))
        check("restart_call_buttons", d.buttons["restart:all"]?.title == "Resume all 4" && d.buttons["restart:review"]?.title == "Review" && d.buttons["restart:dismiss"]?.title == "Dismiss"
              && d.buttons["restart:all"]?.isEnabled == true, ["restart:all", "restart:review", "restart:dismiss"].map { d.buttons[$0]?.title ?? "none" }.joined(separator: ","))
        if let st = hub.state { check("restart_counted_with_the_calls", d.shownCalls(st, nil) == d.callOrder.count && board.sidebar.deskCalls == d.callOrder.count, "shown \(d.shownCalls(st, nil)), order \(d.callOrder.count), sidebar \(board.sidebar.deskCalls)") }
        pictures("restart-call")
        size(1280, 820)
        settle(0.4)

        // Review: the whole card in the panel.
        d.buttons["restart:review"]?.performClick(nil)
        let shown = wait(5) { d.selectedCall == key && d.restartFull != nil }
        // The card in the panel as it is now (built again as the hub's card changes).
        var card: RestartCard { d.restartFull ?? RestartCard() }
        settle(0.5)
        check("restart_review_opens_the_card_in_the_panel", shown, "selected \(d.selectedCall ?? "none")")
        let rows = card.rows
        check("restart_four_rows_in_order", rows.map { $0["project"] as? String ?? "" } == ["paper-boat", "notes-app", "harbour-light", "garden-planner"], rows.map { $0["project"] as? String ?? "" }.joined(separator: ","))
        let texts = allText(card)
        check("restart_card_words", texts.contains("4 sessions were running before the restart") && texts.contains { $0.hasPrefix("This Mac restarted at ") && $0.hasSuffix("Each one picks up its conversation in its own folder, with its own assistant.") }
              && texts.contains("Dismiss keeps them in Recently closed on the Sessions page, each with Reopen."), texts.prefix(6).joined(separator: " | "))
        check("restart_row_words", texts.contains("Claude Opus 5.5") && texts.contains("Codex gpt-5.4") && texts.contains("Ran 2 h 10 min") && texts.contains("Was working: rendering the tilt frames") && texts.filter { $0 == "At its prompt" }.count == 3,
              texts.filter { $0.hasPrefix("Ran ") || $0.hasPrefix("Was ") || $0.contains("Opus") || $0.contains("Codex") }.joined(separator: " | "))
        check("restart_mid_turn_on_paper_boat_only", texts.filter { $0 == "Mid-turn" }.count == 1 && texts.contains { $0.hasPrefix("It stopped in the middle of a turn.") }, "")
        check("restart_buttons", card.controls.keys.filter { $0.hasPrefix("resume:") }.count == 4 && (card.controls["all"] as? RButton)?.title == "Resume all 4" && (card.controls["dismiss"] as? RButton)?.title == "Dismiss",
              card.controls.keys.sorted().joined(separator: ","))
        picture("native-restart-review-1280-dark.png")
        let tabs0 = board.ws.tabs.count

        // Resume all on the call: one at a time, in order; the call is its answered line.
        guard let all = d.buttons["restart:all"] else { return check("restart_resume_all_pressed", false, "no button") }
        all.performClick(nil)
        check("restart_resume_all_posted", wait(5) { hub.sentBodies.contains { $0.path == "/api/restart/resume" && $0.body["sessionId"] == nil } }, hub.sent.suffix(3).joined(separator: ", "))
        let line = { d.rows["restart:line"] }
        let lined = wait(10) { line()?.window != nil && call()?.window == nil }
        check("restart_call_turns_into_its_answered_line", lined && d.callOrder.first?.key != key, "line \(line()?.window != nil), call \(call()?.window != nil)")
        var seen: [[String]] = []
        var said: [String] = []
        var shot = false
        let done = wait(90) {
            let s = card.drawnStates
            if seen.last != s { seen.append(s) }
            if let l = line(), l.window != nil, let w = self.allText(l).first(where: { $0.hasPrefix("Resuming ") || $0.hasPrefix("All ") }), said.last != w { said.append(w) }
            // A picture while one is back, the next resumes and two wait.
            if !shot, s == ["back", "resuming", "next", "next"] {
                shot = true
                self.board.render(force: true)
                card.layoutSubtreeIfNeeded()
                self.settle(0.3)
                self.picture("native-restart-resuming-1280-dark.png")
            }
            return (hub.state?.raw["restart"] as? [String: Any])?["phase"] as? String == "done"
        }
        check("restart_all_back", done, seen.suffix(3).map { $0.joined(separator: ",") }.joined(separator: " / "))
        check("restart_one_at_a_time", seen.allSatisfy { $0.filter { $0 == "resuming" }.count <= 1 } && seen.contains(["resuming", "next", "next", "next"]) && seen.contains(["back", "back", "resuming", "next"]),
              seen.map { $0.joined(separator: ",") }.joined(separator: " / "))
        check("restart_resuming_picture", shot, "")
        let allBack = wait(5) { line().map { self.allText($0).contains("All 4 back") } == true }
        if let l = line() { for w in allText(l) where w.hasPrefix("All ") && said.last != w { said.append(w) } }
        check("restart_answered_line_counts_up", said.first.map { $0.hasPrefix("Resuming ") } == true && said.contains("Resuming 2 of 4") && said.last == "All 4 back" && allBack, said.joined(separator: " / "))
        // Each tab as it came back, while the Desk stayed in front.
        let tabsDuring = board.log.filter { $0.hasPrefix("restart: ") && $0.contains(" back in pane ") }
        check("restart_tabs_as_they_come_back", tabsDuring.count == 4, tabsDuring.joined(separator: " | "))
        check("restart_back_tabs_in_front", wait(10) { self.board.front == .tab && self.board.ws.tabs.count >= tabs0 + 4 && self.board.restartTabs.count == 4
            && self.board.ws.active?.has(self.board.restartTabs[0]) == true && self.board.deskShown }, "front \(board.front), tabs \(board.ws.tabs.count) (were \(tabs0)), active \(board.ws.active?.id ?? "none"), deskShown \(board.deskShown)")
        check("restart_toast", wait(5) { self.board.log.contains("notice All 4 sessions are back.") }, board.log.filter { $0.hasPrefix("notice ") }.suffix(3).joined(separator: " | "))
        // No "needs you" line while the call was there: not its own mid-turn session, not one from before the window opened.
        check("restart_no_needs_you_toast", !board.log.contains { $0.hasPrefix("notice ") && $0.contains(" needs you") } && board.log.contains { $0.hasSuffix(": on the restart card, not in Updates") },
              board.log.filter { $0.hasPrefix("notice ") || $0.hasPrefix("arrived ") }.joined(separator: " | "))
        let you = wait(20) { hub.state?.sections.first { $0.group == "you" }?.projects.contains { p in p.rows.contains { $0.line == "Stopped mid-turn by the restart. Tell it to go on." } } == true }
        check("restart_mid_turn_needs_you", you, hub.state?.sections.map { "\($0.group): \($0.projects.map { $0.id }.joined(separator: ","))" }.joined(separator: " | ") ?? "")
        settle(1.2)
        board.render(force: true)
        settle(0.4)
        picture("native-restart-back-1280-dark.png")
        // Show on a row of the card in the panel: that session's tab, framed by the Desk.
        if d.selectedCall != key, let r = d.buttons["restart:lineReview"] { r.performClick(nil); _ = wait(5) { d.restartFull != nil } }
        let second = board.restartTabs.count > 1 ? board.restartTabs[1] : nil
        let sid1 = (card.rows.count > 1 ? card.rows[1]["sessionId"] as? String : nil) ?? ""
        (card.controls["show:\(sid1)"] as? RButton)?.performClick(nil)
        check("restart_show_brings_its_tab", wait(5) { self.board.deskFrame && self.board.front == .tab && second.map { self.board.ws.active?.has($0) == true } == true },
              "deskFrame \(board.deskFrame), front \(board.front), active \(board.ws.active?.id ?? "none"), show \(card.controls.keys.filter { $0.hasPrefix("show:") }.sorted())")
    }

    /// Every label's words in a view, in order.
    private func allText(_ v: NSView) -> [String] {
        var out: [String] = []
        func walk(_ x: NSView) {
            if x.isHidden { return }
            if let f = x as? NSTextField { out.append(f.stringValue) }
            for s in x.subviews { walk(s) }
        }
        walk(v)
        return out
    }
}
