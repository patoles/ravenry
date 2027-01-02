// An OpenCode or an Antigravity CLI worker on cards on the Mac Desk
// (docs/WORKERS.md, phase 3 step 5), the self-test of scripts/workercheck.mjs
// --opencode and --antigravity: a real hub and ravenryd (hub/tools/
// worker-fixture.mjs) with a piece of work started on OpenCode's own server
// or on Antigravity CLI's ACP, their stand-ins (hub/tools/fake-opencode.mjs,
// hub/tools/fake-agy.mjs), never a model run. The same pictures A as Claude
// Code's and Codex's, with each one's own words and only what each offers:
//
//   - its permission is the permission card A: "OpenCode asks" ("Antigravity
//     CLI asks") in purple, "Bash · in …/Projects/chord-lab" ("Run command ·
//     in ...") over the command, Allow once, OpenCode's "always" as "Allow
//     `echo *` for this session" (Antigravity CLI offers none: no session
//     row), no Edit (each runs a command as it asked), Refuse, the reason box;
//     Allow once, clicked, closes it;
//   - its question (OpenCode's question tool, Antigravity CLI's form): the
//     ask card, Question 1 of 2; an option pressed, then words;
//   - mid-turn: "It is running npm test." over the box, Steer and Stop (both
//     take words into a running turn, measured); words steered go into it;
//   - its Trace: what it did this turn beside its live log;
//   - Stop beside the box;
//   - Settings, Hand-off, New sessions: its row under Claude Code's and
//     Codex's, off, on, off.
// Pictures: the card, the question card, Steer and Stop mid-turn, the Trace,
// the setting, at 1440 x 900, dark.

import AppKit

extension SelfTestBoard {
    func screenWorkersMore(_ kind: String) {
        let name = kind == "opencode" ? "OpenCode" : "Antigravity CLI"
        let where0 = kind == "opencode" ? "Bash" : "Run command"
        let label = kind == "opencode" ? "wc.opencodeLabel" : "wc.antigravityLabel"
        let say = { (s: String) in NSLog("workers-%@ self-test: %@", kind, s) }
        say("start")
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk, hub = board.hub
        let note = { (s: String) in try? s.write(toFile: self.out + ".workers", atomically: true, encoding: .utf8) }
        let work = { hub.state?.works.first { $0.project == "chord-lab" } }
        check("\(kind)_work_listed", wait(30) { work() != nil }, hub.state?.works.map(\.title).joined(separator: ", ") ?? "no state")
        let w = work()
        let openCard = { hub.state?.checkpoints.first { ($0["kind"] as? String) == "permission" && ($0["state"] as? String) == "open" } }
        check("\(kind)_card_at_hub", wait(30) { openCard() != nil }, "\(hub.state?.checkpoints.count ?? 0) cards")
        let cp = openCard() ?? [:]
        let id = cp["id"] as? String ?? ""
        board.render(force: true)
        settle(0.3)
        if let row = board.sidebar.rows["page:desk"] { click(row) }
        check("\(kind)_desk_shown", wait(4) { self.board.deskShown && !d.isHidden })
        settle(0.8)

        // The permission card A, in its own words, with only what it offers.
        say("\(kind)_card_rows")
        let rows = kind == "opencode" ? ["once", "session", "refuse"] : ["once", "refuse"]
        check("\(kind)_card_rows", wait(8) { rows.allSatisfy { d.buttons["call:\(id):\($0)"] != nil } } && (kind == "opencode" || d.buttons["call:\(id):session"] == nil) && d.buttons["call:\(id):edit"] == nil, d.buttons.keys.filter { $0.hasPrefix("call:") }.sorted().joined(separator: " "))
        check("\(kind)_card_lead_purple", findLabel(d) { $0 == "\(name) asks" } && labelColor(d, "\(name) asks") == "wait")
        check("\(kind)_card_who_asks", findLabel(d) { $0.hasPrefix("Chord detection · \(name)") })
        check("\(kind)_card_where_and_command", findLabel(d) { $0 == "\(where0) · in …/Projects/chord-lab" } && findLabel(d) { $0.contains("echo ravenry-probe > probe.txt") })
        if kind == "opencode" {
            let s = d.buttons["call:\(id):session"] as? DeskKeyRow
            check("opencode_card_session_row", (s?.title ?? "").contains("echo *") && s?.sub == "It stops asking for echo until this work ends", "\(s?.title ?? "-") | \(s?.sub ?? "-")")
        }
        check("\(kind)_card_reason_box", d.fields[id]?.placeholderString == "Or refuse with a reason", d.fields[id]?.placeholderString ?? "-")
        check("\(kind)_card_own_request", findLabel(d) { $0.hasPrefix("Its own request. \(name) runs it itself") })
        if let b = d.buttons["call:\(id):once"] { b.window?.contentView?.layoutSubtreeIfNeeded(); _ = scrollIntoView(b) }
        deskShot("mac-\(kind)-permission-card.png")
        if let b = d.buttons["call:\(id):once"] { pressDesk(b) }
        check("\(kind)_allow_once_closes_it", wait(15) { !(hub.state?.checkpoints.contains { ($0["id"] as? String) == id && ($0["state"] as? String) == "open" } ?? true) }, d.log.suffix(3).joined(separator: " | "))
        note("allowed")

        // Its question (the script asks it "ask me twice").
        let openQ = { hub.state?.checkpoints.first { ($0["kind"] as? String) == "ask" && ($0["state"] as? String) == "open" && $0["question"] != nil } }
        say("\(kind)_question_at_hub")
        check("\(kind)_question_at_hub", wait(30) { openQ() != nil })
        let q1 = openQ()?["id"] as? String ?? ""
        board.render(force: true)
        settle(0.5)
        check("\(kind)_question_rows", wait(8) { d.buttons["call:\(q1):1"] != nil }, d.buttons.keys.filter { $0.hasPrefix("call:") }.sorted().joined(separator: " "))
        check("\(kind)_question_lead_purple", findLabel(d) { $0 == "\(name) asks" } && labelColor(d, "\(name) asks") == "wait")
        check("\(kind)_question_step", findLabel(d) { $0 == "Question 1 of 2" } && findLabel(d) { $0 == "Which tests should run first?" })
        let e2e = d.buttons["call:\(q1):1"] as? DeskKeyRow
        check("\(kind)_question_option", e2e?.title == "e2e" && (kind != "opencode" || e2e?.sub == "In a browser, about two minutes."), "\(e2e?.title ?? "-") | \(e2e?.sub ?? "-")")
        check("\(kind)_question_box_and_own", d.fields[q1]?.placeholderString == "Something else? Type it here" && findLabel(d) { $0.hasPrefix("Its own question. \(name) reads your answer") })
        if let b = d.buttons["call:\(q1):0"] { _ = scrollIntoView(b) }
        deskShot("mac-\(kind)-question-card.png")
        if let b = e2e { pressDesk(b) }
        check("\(kind)_question_second", wait(15) { (openQ()?["id"] as? String).map { $0 != q1 } ?? false })
        let q2 = openQ()?["id"] as? String ?? ""
        board.render(force: true)
        settle(0.5)
        _ = wait(8) { d.fields[q2] != nil }
        (d.fields[q2] as? DeskField)?.onSubmit?("dev")
        check("\(kind)_question_answered", wait(15) { openQ() == nil }, d.log.suffix(3).joined(separator: " | "))
        note("answered")

        // Mid-turn (the script runs the tests slowly, allowed from the phone): Steer and Stop.
        let midTurn = { (work()?.raw["stream"] as? [String: Any])?["working"] as? Bool == true }
        let pane = (work()?.sessions.first { ($0["live"] as? Bool) == true }?["surfaceId"] as? String ?? "").replacingOccurrences(of: "ravenry:", with: "")
        let skey = "chord-lab/ravenry:\(pane)"
        say("\(kind)_turn_running")
        check("\(kind)_turn_running", wait(60) { midTurn() && (d.nowLabels[w?.id ?? ""]?.stringValue ?? "").hasPrefix("Running npm test") }, d.nowLabels[w?.id ?? ""]?.stringValue ?? "-")
        d.rows["work:\(w?.id ?? "")"]?.press()
        check("\(kind)_steer_panel", wait(10) { d.selectedSession == skey && d.steerLines[skey] != nil }, d.selectedSession ?? "-")
        check("\(kind)_steer_line_words", d.steerLines[skey]?.stringValue == "It is running npm test.", d.steerLines[skey]?.stringValue ?? "-")
        check("\(kind)_steer_box_steer_stop", d.steerButtons[skey] != nil && d.stopButtons[skey] != nil && d.buttons["stopSay:\(skey)"]?.title == t("desk.stopAndSay") && d.fields["say:\(skey)"] != nil)
        if let f = d.fields["say:\(skey)"] { f.stringValue = "Skip the low E strums"; d.drafts["say:\(skey)"] = f.stringValue }
        deskShot("mac-\(kind)-steer-stop.png")
        if let b = d.steerButtons[skey] { pressDesk(b) }
        check("\(kind)_steered", wait(10) { d.log.contains("steered \(skey)") }, d.log.suffix(3).joined(separator: " | "))
        note("steered")
        d.select(session: nil)
        settle(1.5)

        // Its Trace, while the turn still runs: this turn beside its live log.
        d.select(work: w?.id)
        settle(0.6)
        d.rows["trace"]?.press()
        check("\(kind)_trace_opens", wait(8) { d.traceA != nil && d.traceAWork == w?.id }, d.log.suffix(3).joined(separator: " | "))
        let ta = d.traceA
        check("\(kind)_trace_this_turn", wait(10) { (ta?.leftRows ?? []).contains { $0.hasPrefix("Asked: npm test") && $0.hasSuffix(t("ptrace.youAllowed")) } && (ta?.leftRows ?? []).contains { $0.hasPrefix("You steered: \"Skip the low E strums") } && (ta?.leftRows ?? []).contains { $0.hasPrefix("npm test -- --watch=false") } }, (ta?.leftRows ?? []).joined(separator: " | "))
        check("\(kind)_trace_live_log", ["You", "Run", "Asks"].allSatisfy { k in (ta?.logLines ?? []).contains { $0.contains(" \(k) ") } }, (ta?.logLines.suffix(6) ?? []).joined(separator: " | "))
        check("\(kind)_trace_head", ta?.terminalTitle == t("desk.openInTerminal") && findLabel(ta ?? d) { $0 == t("desk.traceCardsDrive") })
        deskShot("mac-\(kind)-trace.png")
        ta?.hidePress?.onPress?()
        _ = wait(4) { d.traceA == nil }

        // Stop beside the box.
        d.rows["work:\(w?.id ?? "")"]?.press()
        _ = wait(8) { d.stopButtons[skey]?.window != nil }
        if let b = d.stopButtons[skey] { pressDesk(b) }
        check("\(kind)_stop_pressed", wait(15) { !midTurn() } && d.log.contains("stopped worker \(skey)"), d.log.suffix(3).joined(separator: " | "))
        note("stopped")
        d.select(session: nil)
        settle(1)

        // The setting: its row under Claude Code's and Codex's.
        let sw = board.settings
        sw.pick("handoff")
        settle(0.8)
        let isOn = { ((self.hubGet("/api/settings/assistant")["workerCards"] as? [String: Any])?[kind] as? Bool) ?? false }
        check("\(kind)_setting_row", wait(8) { sw.controls["ho:cards:\(kind)"] != nil && sw.controls["ho:cards:codex"] != nil } && shows(sw.window.contentView!, t(label)) && shows(sw.window.contentView!, t("wc.label")) && !isOn(), texts(sw.window.contentView!).suffix(12).joined(separator: " | "))
        settingsPictures("workers-\(kind)-setting", widths: false)
        (sw.controls["ho:cards:\(kind)"] as? CheckRow)?.press()
        check("\(kind)_setting_on", wait(6) { isOn() } && wait(4) { shows(sw.window.contentView!, t("wc.onHint")) })
        settingsPictures("workers-\(kind)-setting-on", widths: false)
        (sw.controls["ho:cards:\(kind)"] as? CheckRow)?.press()
        check("\(kind)_setting_off_again", wait(6) { !isOn() })
    }
}
