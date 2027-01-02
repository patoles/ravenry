// A Codex worker on cards on the Mac Desk (docs/WORKERS.md, phase 3 step 4),
// the self-test of scripts/workercheck.mjs --codex: a real hub and ravenryd
// (hub/tools/worker-fixture.mjs) with a piece of work started on Codex's
// app-server, its stand-in codex (hub/tools/fake-codex-app-server.mjs), never
// a model run. The same pictures A as Claude Code's, with Codex's own words:
//
//   - its command's approval is the permission card A: "Codex asks" in
//     purple, "Shell · in …/Projects/chord-lab" over the command, Allow once,
//     no "for this session" (no command approval recorded from Codex offers
//     it), no Edit (Codex runs a command as it asked), Refuse, the reason box,
//     "Its own request. Codex runs it itself"; Allow once, clicked, closes it;
//   - its file change's approval: "File change · in …/Projects/chord-lab ·
//     +1 −0" over the file, Allow once, Allow its file changes for this
//     session, Refuse; the session row, clicked, closes it;
//   - its question (requestUserInput): the ask card, "Codex asks", Question 1
//     of 2, each option with what it means; an option pressed, then words;
//   - mid-turn: "It is running npm test." over the box, Steer and Stop;
//     words steered go into its running turn (turn/steer, the script reads
//     the stand-in);
//   - its Trace: what it did this turn (Asked: ... you allowed, You steered,
//     the run) beside its live log, and its plan's window in the head ("2% of
//     its 30-day limit");
//   - Stop beside the box;
//   - Settings, Hand-off, New sessions: "Codex workers run on cards" under
//     Claude Code's row, off, on, off.
// Pictures: the card, the question card, Steer and Stop mid-turn, the Trace,
// the setting, at 1440 x 900, dark.

import AppKit

extension SelfTestBoard {
    func screenWorkersCodex() {
        let say = { (s: String) in NSLog("workers-codex self-test: %@", s) }
        say("start")
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk, hub = board.hub
        let note = { (s: String) in try? s.write(toFile: self.out + ".workers", atomically: true, encoding: .utf8) }
        let work = { hub.state?.works.first { $0.project == "chord-lab" } }
        check("codex_work_listed", wait(30) { work() != nil }, hub.state?.works.map(\.title).joined(separator: ", ") ?? "no state")
        let w = work()
        let openCard = { hub.state?.checkpoints.first { ($0["kind"] as? String) == "permission" && ($0["state"] as? String) == "open" } }
        check("codex_card_at_hub", wait(30) { openCard() != nil }, "\(hub.state?.checkpoints.count ?? 0) cards")
        let cp = openCard() ?? [:]
        let id = cp["id"] as? String ?? ""
        board.render(force: true)
        settle(0.3)
        if let row = board.sidebar.rows["page:desk"] { click(row) }
        check("codex_desk_shown", wait(4) { self.board.deskShown && !d.isHidden })
        settle(0.8)

        // The permission card A, Codex's words.
        say("codex_card_rows")
        check("codex_card_rows", wait(8) { ["once", "refuse"].allSatisfy { d.buttons["call:\(id):\($0)"] != nil } } && d.buttons["call:\(id):session"] == nil && d.buttons["call:\(id):edit"] == nil, d.buttons.keys.filter { $0.hasPrefix("call:") }.sorted().joined(separator: " "))
        check("codex_card_lead_purple", findLabel(d) { $0 == "Codex asks" } && labelColor(d, "Codex asks") == "wait")
        check("codex_card_who_asks", findLabel(d) { $0.hasPrefix("Chord detection · Codex") })
        check("codex_card_where_and_command", findLabel(d) { $0 == "Shell · in …/Projects/chord-lab" } && findLabel(d) { $0.contains("echo ravenry-probe > probe.txt") })
        check("codex_card_reason_box", d.fields[id]?.placeholderString == "Or refuse with a reason", d.fields[id]?.placeholderString ?? "-")
        check("codex_card_own_request", findLabel(d) { $0.hasPrefix("Its own request. Codex runs it itself") })
        if let b = d.buttons["call:\(id):once"] { b.window?.contentView?.layoutSubtreeIfNeeded(); _ = scrollIntoView(b) }
        deskShot("mac-codex-permission-card.png")
        if let b = d.buttons["call:\(id):once"] { pressDesk(b) }
        check("codex_allow_once_closes_it", wait(15) { !(hub.state?.checkpoints.contains { ($0["id"] as? String) == id && ($0["state"] as? String) == "open" } ?? true) }, d.log.suffix(3).joined(separator: " | "))
        note("allowed")

        // Its file change (the script asks it "edit notes"): the session row, as its request offers it.
        let openFile = { hub.state?.checkpoints.first { ($0["kind"] as? String) == "permission" && ($0["state"] as? String) == "open" && (($0["permission"] as? [String: Any])?["tool"] as? String) == "Write" } }
        say("codex_file_card_at_hub")
        check("codex_file_card_at_hub", wait(30) { openFile() != nil })
        let fid = openFile()?["id"] as? String ?? ""
        board.render(force: true)
        settle(0.5)
        check("codex_file_card_rows", wait(8) { ["once", "session", "refuse"].allSatisfy { d.buttons["call:\(fid):\($0)"] != nil } } && d.buttons["call:\(fid):edit"] == nil, d.buttons.keys.filter { $0.hasPrefix("call:") }.sorted().joined(separator: " "))
        check("codex_file_card_where_and_file", findLabel(d) { $0 == "File change · in …/Projects/chord-lab · +1 \u{2212}0" } && findLabel(d) { $0.contains("notes.txt") })
        let fsession = d.buttons["call:\(fid):session"] as? DeskKeyRow
        check("codex_file_card_session_row", fsession?.title == "Allow its file changes for this session" && fsession?.sub == "It stops asking for file changes until this work ends", "\(fsession?.title ?? "-") | \(fsession?.sub ?? "-")")
        if let b = d.buttons["call:\(fid):once"] { _ = scrollIntoView(b) }
        deskShot("mac-codex-filechange-card.png")
        if let b = fsession { pressDesk(b) }
        check("codex_file_session_closes_it", wait(15) { openFile() == nil }, d.log.suffix(3).joined(separator: " | "))
        note("files allowed")

        // Its question (the script asks it "ask me twice").
        let openQ = { hub.state?.checkpoints.first { ($0["kind"] as? String) == "ask" && ($0["state"] as? String) == "open" && $0["question"] != nil } }
        say("codex_question_at_hub")
        check("codex_question_at_hub", wait(30) { openQ() != nil })
        let q1 = openQ()?["id"] as? String ?? ""
        board.render(force: true)
        settle(0.5)
        check("codex_question_rows", wait(8) { d.buttons["call:\(q1):1"] != nil }, d.buttons.keys.filter { $0.hasPrefix("call:") }.sorted().joined(separator: " "))
        check("codex_question_lead_purple", findLabel(d) { $0 == "Codex asks" } && labelColor(d, "Codex asks") == "wait")
        check("codex_question_step", findLabel(d) { $0 == "Question 1 of 2" } && findLabel(d) { $0 == "Which tests should run first?" })
        let e2e = d.buttons["call:\(q1):1"] as? DeskKeyRow
        check("codex_question_option_sub", e2e?.title == "e2e" && e2e?.sub == "In a browser, about two minutes.", "\(e2e?.title ?? "-") | \(e2e?.sub ?? "-")")
        check("codex_question_box_and_own", d.fields[q1]?.placeholderString == "Something else? Type it here" && findLabel(d) { $0.hasPrefix("Its own question. Codex reads your answer") })
        if let b = d.buttons["call:\(q1):0"] { _ = scrollIntoView(b) }
        deskShot("mac-codex-question-card.png")
        if let b = e2e { pressDesk(b) }
        check("codex_question_second", wait(15) { (openQ()?["id"] as? String).map { $0 != q1 } ?? false })
        let q2 = openQ()?["id"] as? String ?? ""
        board.render(force: true)
        settle(0.5)
        _ = wait(8) { d.fields[q2] != nil }
        (d.fields[q2] as? DeskField)?.onSubmit?("dev")
        check("codex_question_answered", wait(15) { openQ() == nil }, d.log.suffix(3).joined(separator: " | "))
        note("answered")

        // Mid-turn (the script runs the probe, allowed, then the tests slowly): Steer and Stop.
        let midTurn = { (work()?.raw["stream"] as? [String: Any])?["working"] as? Bool == true }
        let pane = (work()?.sessions.first { ($0["live"] as? Bool) == true }?["surfaceId"] as? String ?? "").replacingOccurrences(of: "ravenry:", with: "")
        let skey = "chord-lab/ravenry:\(pane)"
        say("codex_turn_running")
        check("codex_turn_running", wait(60) { midTurn() && (d.nowLabels[w?.id ?? ""]?.stringValue ?? "").hasPrefix("Running npm test") }, d.nowLabels[w?.id ?? ""]?.stringValue ?? "-")
        d.rows["work:\(w?.id ?? "")"]?.press()
        check("codex_steer_panel", wait(10) { d.selectedSession == skey && d.steerLines[skey] != nil }, d.selectedSession ?? "-")
        check("codex_steer_line_words", d.steerLines[skey]?.stringValue == "It is running npm test.", d.steerLines[skey]?.stringValue ?? "-")
        check("codex_steer_box_steer_stop", d.steerButtons[skey] != nil && d.stopButtons[skey] != nil && d.buttons["stopSay:\(skey)"]?.title == t("desk.stopAndSay") && d.fields["say:\(skey)"] != nil)
        if let f = d.fields["say:\(skey)"] { f.stringValue = "Skip the low E strums"; d.drafts["say:\(skey)"] = f.stringValue }
        deskShot("mac-codex-steer-stop.png")
        if let b = d.steerButtons[skey] { pressDesk(b) }
        check("codex_steered", wait(10) { d.log.contains("steered \(skey)") }, d.log.suffix(3).joined(separator: " | "))
        note("steered")
        d.select(session: nil)
        settle(1.5)

        // Its Trace, while the turn still runs: this turn beside its live log, its plan's window in the head.
        d.select(work: w?.id)
        settle(0.6)
        d.rows["trace"]?.press()
        check("codex_trace_opens", wait(8) { d.traceA != nil && d.traceAWork == w?.id }, d.log.suffix(3).joined(separator: " | "))
        let ta = d.traceA
        check("codex_trace_this_turn", wait(10) { (ta?.leftRows ?? []).contains { $0.hasPrefix("Asked: echo ravenry-probe") && $0.hasSuffix(t("ptrace.youAllowed")) } && (ta?.leftRows ?? []).contains { $0.hasPrefix("You steered: \"Skip the low E strums") } && (ta?.leftRows ?? []).contains { $0.hasPrefix("npm test -- --watch=false") } }, (ta?.leftRows ?? []).joined(separator: " | "))
        check("codex_trace_live_log", ["You", "Run", "Said", "Asks"].allSatisfy { k in (ta?.logLines ?? []).contains { $0.contains(" \(k) ") } }, (ta?.logLines.suffix(6) ?? []).joined(separator: " | "))
        check("codex_trace_usage", wait(6) { ta?.usageLabel?.stringValue == "2% of its 30-day limit" }, ta?.usageLabel?.stringValue ?? "-")
        check("codex_trace_head", ta?.terminalTitle == t("desk.openInTerminal") && findLabel(ta ?? d) { $0 == t("desk.traceCardsDrive") })
        deskShot("mac-codex-trace.png")
        ta?.hidePress?.onPress?()
        _ = wait(4) { d.traceA == nil }

        // Stop beside the box.
        d.rows["work:\(w?.id ?? "")"]?.press()
        _ = wait(8) { d.stopButtons[skey]?.window != nil }
        if let b = d.stopButtons[skey] { pressDesk(b) }
        check("codex_stop_pressed", wait(15) { !midTurn() } && d.log.contains("stopped worker \(skey)"), d.log.suffix(3).joined(separator: " | "))
        note("stopped")
        d.select(session: nil)
        settle(1)

        // The setting: "Codex workers run on cards", under Claude Code's.
        let sw = board.settings
        sw.pick("handoff")
        settle(0.8)
        let codexOn = { ((self.hubGet("/api/settings/assistant")["workerCards"] as? [String: Any])?["codex"] as? Bool) ?? false }
        check("codex_setting_row", wait(8) { sw.controls["ho:cards:codex"] != nil && sw.controls["ho:cards"] != nil } && shows(sw.window.contentView!, t("wc.codexLabel")) && shows(sw.window.contentView!, t("wc.label")) && !codexOn(), texts(sw.window.contentView!).suffix(10).joined(separator: " | "))
        settingsPictures("workers-codex-setting", widths: false)
        (sw.controls["ho:cards:codex"] as? CheckRow)?.press()
        check("codex_setting_on", wait(6) { codexOn() } && wait(4) { shows(sw.window.contentView!, t("wc.onHint")) })
        settingsPictures("workers-codex-setting-on", widths: false)
        (sw.controls["ho:cards:codex"] as? CheckRow)?.press()
        check("codex_setting_off_again", wait(6) { !codexOn() })
    }
}
