// A worker on cards on the Mac Desk (docs/WORKERS.md, phase 3 step 1; the
// card and permission pictures A), the self-test of scripts/workercheck.mjs:
// a real hub and ravenryd (hub/tools/worker-fixture.mjs) with a piece of work
// started by `ravenry work start --stream`, its stand-in claude replaying the
// streams recorded from Claude Code, never a model run. Each step drives the
// Desk as the person would (a click on a row, a link) and reads where it
// lands: the hub's state, the worker's own log (the script checks it).
//
//   - its request is the permission card A in Your calls: "Claude Code asks"
//     in purple with the shield, the work and who asks, what it asks large,
//     "Bash · in …/Projects/chord-lab" over the command, Allow once (blue),
//     Allow `echo ravenry-probe *` for this session (its rule in code type),
//     Edit then allow, Refuse, the box "Or refuse with a reason", "Its own
//     request." on a purple tint; Allow once, clicked, closes it;
//   - working, its line A in Working: the cards chip, the Now line from the
//     stream ("Running npm test -- --watch=false"), Open in terminal;
//   - Open in terminal, clicked: the line says terminal, "You took it over
//     at hh:mm. Its cards wait until you give it back.", Back to cards; its
//     pane in front shows its terminal; Back to cards, clicked: cards again.
// Step 2 (the steer picture A, the question card):
//   - mid-turn, its line pressed opens its session's panel: "It is running
//     npm test." over the box with Stop and say this, the box with Steer in
//     place of Send, the red Stop beside it, in the panel and in its chat;
//     words steered go into the running turn (the script reads the worker);
//   - Open in terminal mid-turn asks first ("It is working. Stop it and open
//     its terminal?"), the Desk's own confirm; its go opens the terminal;
//   - its own question: the ask card with "Claude Code asks" in purple,
//     Question 1 of 2, each option with what it means, "Its own question."
//     on the purple tint; an option pressed, then words for the second;
//   - Stop beside the box, and Stop and say this, from its panel.
// Pictures: the card, the line on cards and taken over, the pane's live log
// and its terminal, Steer and Stop mid-turn (panel and chat), the confirm,
// the question card, at 1440 x 900, dark.

import AppKit

extension SelfTestBoard {
    func screenWorkers() {
        let say = { (s: String) in NSLog("workers self-test: %@", s) }
        say("start")
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk, hub = board.hub, ws = board.ws
        let note = { (s: String) in try? s.write(toFile: self.out + ".workers", atomically: true, encoding: .utf8) }
        let work = { hub.state?.works.first { $0.project == "chord-lab" } }
        say("workers_work_listed")
        check("workers_work_listed", wait(30) { work() != nil }, hub.state?.works.map(\.title).joined(separator: ", ") ?? "no state")
        let w = work()
        let openCard = { hub.state?.checkpoints.first { ($0["kind"] as? String) == "permission" && ($0["state"] as? String) == "open" } }
        say("workers_card_at_hub")
        check("workers_card_at_hub", wait(30) { openCard() != nil }, "\(hub.state?.checkpoints.count ?? 0) cards")
        let cp = openCard() ?? [:]
        let id = cp["id"] as? String ?? ""
        board.render(force: true)
        settle(0.3)
        if let row = board.sidebar.rows["page:desk"] { click(row) }
        say("workers_desk_shown")
        check("workers_desk_shown", wait(4) { self.board.deskShown && !d.isHidden })
        settle(0.8)

        // The permission card A.
        say("workers_card_rows")
        check("workers_card_rows", wait(8) { ["once", "session", "edit", "refuse"].allSatisfy { d.buttons["call:\(id):\($0)"] != nil } }, d.buttons.keys.filter { $0.hasPrefix("call:") }.sorted().joined(separator: " "))
        say("workers_card_lead_purple")
        check("workers_card_lead_purple", findLabel(d) { $0 == "Claude Code asks" } && labelColor(d, "Claude Code asks") == "wait")
        say("workers_card_who_asks")
        check("workers_card_who_asks", findLabel(d) { $0.hasPrefix("Chord detection · Claude Code") })
        say("workers_card_where_and_command")
        check("workers_card_where_and_command", findLabel(d) { $0 == "Bash · in …/Projects/chord-lab" } && findLabel(d) { $0.contains("echo ravenry-probe > probe.txt") })
        let session = d.buttons["call:\(id):session"] as? DeskKeyRow
        say("workers_card_session_rule_in_code")
        check("workers_card_session_rule_in_code", session?.title == "Allow echo ravenry-probe * for this session" && session?.code == "echo ravenry-probe *" && session?.sub == "It stops asking for echo ravenry-probe until this work ends", "\(session?.title ?? "-") | \(session?.code ?? "-")")
        say("workers_card_reason_box")
        check("workers_card_reason_box", d.fields[id]?.placeholderString == "Or refuse with a reason", d.fields[id]?.placeholderString ?? "-")
        say("workers_card_own_request")
        check("workers_card_own_request", findLabel(d) { $0.hasPrefix("Its own request. Claude Code runs it itself") })
        if let b = d.buttons["call:\(id):once"] { b.window?.contentView?.layoutSubtreeIfNeeded(); _ = scrollIntoView(b) }
        deskShot("mac-permission-card.png")

        // Allow once, clicked.
        if let b = d.buttons["call:\(id):once"] { pressDesk(b) }
        say("workers_allow_once_closes_it")
        check("workers_allow_once_closes_it", wait(15) { !(hub.state?.checkpoints.contains { ($0["id"] as? String) == id && ($0["state"] as? String) == "open" } ?? true) }, d.log.suffix(3).joined(separator: " | "))
        note("allowed \(id)")

        // Working: its line A (the script sends it the tests to run once it was allowed).
        say("workers_stream_line_cards")
        check("workers_stream_line_cards", wait(30) { (d.nowLabels[w?.id ?? ""]?.stringValue ?? "").hasPrefix("Running npm test") && d.buttons["stream:\(w?.id ?? "")"]?.title == t("desk.openInTerminal") },
              "\(d.nowLabels[w?.id ?? ""]?.stringValue ?? "-") | \(work()?.raw["stream"].map { "\($0)" } ?? "no stream")")
        say("workers_stream_chip_cards")
        check("workers_stream_chip_cards", findLabel(d) { $0 == t("desk.chipCards") })
        say("workers_now_in_code_type")
        check("workers_now_in_code_type", (d.nowLabels[w?.id ?? ""]?.attributedStringValue).map { a in
            var mono = false
            a.enumerateAttribute(.font, in: NSRange(location: 0, length: a.length)) { v, _, _ in if let f = v as? NSFont, f.fontDescriptor.symbolicTraits.contains(.monoSpace) { mono = true } }
            return mono
        } ?? false)
        if let b = d.buttons["stream:\(w?.id ?? "")"] { _ = scrollIntoView(b) }
        deskShot("mac-worker-card.png")

        // Its pane: the worker's live log.
        let pane = (work()?.sessions.first { ($0["live"] as? Bool) == true }?["surfaceId"] as? String ?? "").replacingOccurrences(of: "ravenry:", with: "")
        if let tb = ws.tab(showing: pane) {
            board.hideDesk(why: "self-test")
            ws.show(tb)
            board.render(force: true)
            settle(1.5)
            say("workers_pane_tab_shown")
            check("workers_pane_tab_shown", !board.deskShown && ws.active === tb)
            picture("mac-pane-live-log.png")
            board.showDesk(why: "self-test")
            settle(0.8)
        } else { check("workers_pane_tab_shown", false, "tabs: \(ws.tabs.map(\.host).joined(separator: " ")), pane \(pane)") }

        // Step 2: mid-turn, its line pressed opens its session's panel with the steer box (the steer picture A).
        let skey = "chord-lab/ravenry:\(pane)"
        d.rows["work:\(w?.id ?? "")"]?.press()
        say("workers_steer_panel")
        check("workers_steer_panel", wait(10) { d.selectedSession == skey && d.steerLines[skey] != nil }, "\(d.selectedSession ?? "-") \(hub.state?.deskSession(skey)?.raw["inWork"] ?? "no row")")
        check("workers_steer_line_words", d.steerLines[skey]?.stringValue == "It is running npm test.", d.steerLines[skey]?.stringValue ?? "-")
        check("workers_steer_box_steer_stop", d.steerButtons[skey] != nil && d.stopButtons[skey] != nil && d.buttons["stopSay:\(skey)"]?.title == t("desk.stopAndSay") && d.fields["say:\(skey)"] != nil)
        if let f = d.fields["say:\(skey)"] { f.stringValue = "Skip the low E strums, that recording clips"; d.drafts["say:\(skey)"] = f.stringValue }
        deskShot("mac-steer-stop-midturn.png")
        d.showTab(.chat)
        settle(0.8)
        check("workers_steer_in_chat", wait(6) { d.panelTab == .chat && d.steerButtons[skey]?.window != nil && d.stopButtons[skey]?.window != nil })
        if let f = d.fields["say:\(skey)"] { f.stringValue = "Skip the low E strums, that recording clips"; d.drafts["say:\(skey)"] = f.stringValue }
        deskShot("mac-steer-stop-chat.png")
        if let b = d.steerButtons[skey] { pressDesk(b) }
        say("workers_steered")
        check("workers_steered", wait(10) { d.log.contains("steered \(skey)") }, d.log.suffix(3).joined(separator: " | "))
        note("steered")
        d.select(session: nil)
        settle(0.5)

        // Open in terminal, clicked mid-turn: it asks first; its go opens the terminal.
        if let b = d.buttons["stream:\(w?.id ?? "")"] { pressDesk(b) }
        say("workers_open_in_terminal_asks_first")
        check("workers_open_in_terminal_asks_first", wait(5) { d.buttons["takeoverGo:\(w?.id ?? "")"] != nil } && findLabel(d) { $0 == t("desk.takeoverSay") } && (work()?.raw["stream"] as? [String: Any])?["drive"] as? String == "cards")
        if let b = d.buttons["takeoverGo:\(w?.id ?? "")"] { _ = scrollIntoView(b) }
        deskShot("mac-open-in-terminal-confirm.png")
        if let b = d.buttons["takeoverGo:\(w?.id ?? "")"] { pressDesk(b) }
        say("workers_open_in_terminal")
        check("workers_open_in_terminal", wait(20) { (work()?.raw["stream"] as? [String: Any])?["drive"] as? String == "terminal" && d.buttons["stream:\(w?.id ?? "")"]?.title == t("desk.backToCards") }, d.log.suffix(3).joined(separator: " | "))
        say("workers_taken_over_words")
        check("workers_taken_over_words", findLabel(d) { $0.hasPrefix("You took it over at ") && $0.hasSuffix("Its cards wait until you give it back.") } && findLabel(d) { $0 == t("desk.chipTerminal") })
        deskShot("mac-worker-taken-over.png")
        note("taken over")
        if let tb = ws.tab(showing: pane) {
            board.hideDesk(why: "self-test")
            ws.show(tb)
            board.render(force: true)
            settle(2.0)
            picture("mac-terminal-after-open.png")
            board.showDesk(why: "self-test")
            settle(0.8)
        }

        // Back to cards, clicked: with its last words unread it is in Your calls, Back to you, not in Working as well.
        if let b = d.buttons["stream:\(w?.id ?? "")"] { pressDesk(b) }
        say("workers_back_to_cards")
        check("workers_back_to_cards", wait(25) { (work()?.raw["stream"] as? [String: Any])?["drive"] as? String == "cards" && d.buttons["stream:\(w?.id ?? "")"]?.title != t("desk.backToCards") && findLabel(d) { $0 == "Back to you" } }, d.log.suffix(3).joined(separator: " | "))
        note("back to cards")

        // Step 2: its own question (the script asks it "ask me twice"): the ask card with its own lead.
        let openQ = { hub.state?.checkpoints.first { ($0["kind"] as? String) == "ask" && ($0["state"] as? String) == "open" && $0["question"] != nil } }
        say("workers_question_at_hub")
        check("workers_question_at_hub", wait(30) { openQ() != nil })
        let q1 = openQ()?["id"] as? String ?? ""
        board.render(force: true)
        settle(0.5)
        check("workers_question_rows", wait(8) { d.buttons["call:\(q1):2"] != nil }, d.buttons.keys.filter { $0.hasPrefix("call:") }.sorted().joined(separator: " "))
        check("workers_question_lead_purple", findLabel(d) { $0 == "Claude Code asks" } && labelColor(d, "Claude Code asks") == "wait")
        check("workers_question_step", findLabel(d) { $0 == "Question 1 of 2" } && findLabel(d) { $0 == "Which tests should run first?" })
        let smoke = d.buttons["call:\(q1):2"] as? DeskKeyRow
        check("workers_question_option_sub", smoke?.title == "smoke" && smoke?.sub == "Run the smoke tests first", "\(smoke?.title ?? "-") | \(smoke?.sub ?? "-")")
        // Its option marked "(Recommended)" (Claude Code's way): the words cut, its letter blue (the recommended mark B).
        check("workers_question_recommended_mark", smoke?.recommended == true && smoke?.keyText == "C", "\(smoke?.recommended ?? false)")
        check("workers_question_box_and_own", d.fields[q1]?.placeholderString == "Something else? Type it here" && findLabel(d) { $0.hasPrefix("Its own question. Claude Code reads your answer") })
        if let b = d.buttons["call:\(q1):0"] { _ = scrollIntoView(b) }
        deskShot("mac-question-card.png")
        if let b = smoke { pressDesk(b) }
        say("workers_question_second")
        check("workers_question_second", wait(15) { (openQ()?["id"] as? String).map { $0 != q1 } ?? false })
        let q2 = openQ()?["id"] as? String ?? ""
        board.render(force: true)
        settle(0.5)
        _ = wait(8) { d.fields[q2] != nil }
        (d.fields[q2] as? DeskField)?.onSubmit?("dev")
        check("workers_question_answered", wait(15) { openQ() == nil }, d.log.suffix(3).joined(separator: " | "))
        note("answered")

        // Step 2: Stop beside the box, then Stop and say this, from its panel (the script starts each turn).
        let midTurn = { (work()?.raw["stream"] as? [String: Any])?["working"] as? Bool == true }
        // The turn the script started, as the person sees it before pressing Stop: a worker on cards at work (its row opens
        // its steer panel, DeskView.cardsAtWork) running the tests ("It is running npm test."). Never the tail of the turn
        // before (the question's): `inWork` alone holds at rest too since DESK-039, and a Stop there finds it idle.
        let onTests = { ((work()?.raw["stream"] as? [String: Any])?["now"] as? [String: Any])?["text"] as? String ?? "" }
        let testsTurn = { midTurn() && onTests().hasPrefix("Running npm test") && hub.state?.deskSession(skey).map { DeskView.cardsAtWork($0) } == true }
        say("workers_turn_for_stop")
        check("workers_turn_for_stop", wait(30) { testsTurn() }, "working \(midTurn()), now \(onTests()), \(hub.state?.deskSession(skey)?.group ?? "no row")")
        d.rows["work:\(w?.id ?? "")"]?.press()
        _ = wait(8) { d.stopButtons[skey]?.window != nil }
        if let b = d.stopButtons[skey] { pressDesk(b) }
        say("workers_stop_pressed")
        check("workers_stop_pressed", wait(15) { !midTurn() } && d.log.contains("stopped worker \(skey)"), d.log.suffix(3).joined(separator: " | "))
        note("stopped")
        check("workers_turn_for_stop_and_say", wait(30) { testsTurn() }, "working \(midTurn()), now \(onTests())")
        board.render(force: true)
        _ = wait(8) { d.stopButtons[skey]?.window != nil }
        d.drafts["say:\(skey)"] = "Say pineapple"
        d.fields["say:\(skey)"]?.stringValue = "Say pineapple"
        if let b = d.buttons["stopSay:\(skey)"] { pressDesk(b) }
        say("workers_stop_and_say")
        check("workers_stop_and_say", wait(15) { d.log.contains("stop and say \(skey): Say pineapple") && d.log.contains("stopped worker \(skey)") }, d.log.suffix(3).joined(separator: " | "))
        note("stopped and said")
        settle(2)

        // Step 3: the Mac's Trace (the trace picture A). The script runs a turn with your answer and a steer in it (the
        // probe allowed, then the tests slowly, steered) and says so; the folded Trace bar, pressed with its piece of
        // work selected, opens in place: what it did this turn beside its live log, the cards chip, Open in terminal, Hide.
        let script = { (try? String(contentsOfFile: self.out + ".script", encoding: .utf8)) ?? "" }
        say("workers_trace_turn")
        check("workers_trace_turn", wait(90) { script() == "trace ready" }, script())
        d.select(work: w?.id)
        settle(0.6)
        d.rows["trace"]?.press()
        say("workers_trace_opens")
        check("workers_trace_opens", wait(8) { d.traceA != nil && d.traceAWork == w?.id } && d.log.contains("trace open \(w?.id ?? "")"), d.log.suffix(3).joined(separator: " | "))
        let ta = d.traceA
        check("workers_trace_this_turn", wait(10) { (ta?.leftRows ?? []).contains { $0.hasPrefix("Asked: echo ravenry-probe") && $0.hasSuffix(t("ptrace.youAllowed")) } && (ta?.leftRows ?? []).contains { $0.hasPrefix("You steered: \"Skip the low E strums") } && (ta?.leftRows ?? []).contains { $0.hasPrefix("npm test -- --watch=false") } }, (ta?.leftRows ?? []).joined(separator: " | "))
        check("workers_trace_turn_count", (ta?.turnWords ?? "").hasPrefix("this turn · "), ta?.turnWords ?? "-")
        check("workers_trace_live_log", ["You", "Run", "Said", "Asks"].allSatisfy { k in (ta?.logLines ?? []).contains { $0.contains(" \(k) ") } } && (ta?.logLines ?? []).contains { $0.contains("Steered: \"Skip the low E strums") } && (ta?.logLines ?? []).contains { $0.contains(" Run npm test -- --watch=false  running ") },
              (ta?.logLines.suffix(6) ?? []).joined(separator: " | "))
        check("workers_trace_head", ta?.terminalTitle == t("desk.openInTerminal") && ta?.terminalPress != nil && findLabel(ta ?? d) { $0 == t("desk.traceCardsDrive") } && findLabel(ta ?? d) { $0 == "chord-lab" })
        deskShot("mac-trace.png")
        ta?.hidePress?.onPress?()
        check("workers_trace_hide", wait(4) { d.traceA == nil } && d.log.contains("trace hidden"))
        note("trace shown")

        // Step 3: its question whose options have previews (the script asks it): a pick card with its own lead, the
        // previews as pictures, picked by its row.
        let openPick = { hub.state?.checkpoints.first { ($0["kind"] as? String) == "pick" && ($0["state"] as? String) == "open" && $0["question"] != nil } }
        say("workers_preview_pick_at_hub")
        check("workers_preview_pick_at_hub", wait(40) { openPick() != nil })
        let pk = openPick()?["id"] as? String ?? ""
        board.render(force: true)
        settle(0.5)
        check("workers_preview_pick_rows", wait(8) { (0..<3).allSatisfy { d.buttons["call:\(pk):pick:\($0)"] != nil } }, d.buttons.keys.filter { $0.hasPrefix("call:") }.sorted().joined(separator: " "))
        check("workers_preview_pick_lead_purple", findLabel(d) { $0 == "Claude Code asks" } && labelColor(d, "Claude Code asks") == "wait")
        check("workers_preview_pick_question_and_own", findLabel(d) { $0 == "Which chord readout?" } && findLabel(d) { $0.hasPrefix("Its own question. Claude Code reads your answer") })
        check("workers_preview_pick_pictures", wait(20) { (0..<3).allSatisfy { d.tiles["call:\(pk):\($0)"]?.image != nil } }, "\((0..<3).map { d.tiles["call:\(pk):\($0)"]?.image != nil })")
        if let tl = d.tiles["call:\(pk):0"] { _ = scrollIntoView(tl) }
        settle(0.5)
        deskShot("mac-preview-pick.png")
        if let b = d.buttons["call:\(pk):pick:1"] { pressDesk(b) }
        say("workers_preview_picked")
        check("workers_preview_picked", wait(15) { openPick() == nil }, d.log.suffix(3).joined(separator: " | "))
        note("picked")

        // Step 3: the setting, "Claude Code workers run on cards", in Settings (Hand-off, New sessions): off, then on.
        let sw = board.settings
        sw.pick("handoff")
        settle(0.8)
        let cardsOn = { ((self.hubGet("/api/settings/assistant")["workerCards"] as? [String: Any])?["claude"] as? Bool) ?? false }
        say("workers_setting_row")
        check("workers_setting_row", wait(8) { sw.controls["ho:cards"] != nil } && shows(sw.window.contentView!, t("wc.label")) && shows(sw.window.contentView!, t("wc.offHint")) && !cardsOn(), texts(sw.window.contentView!).suffix(8).joined(separator: " | "))
        settingsPictures("workers-cards-setting", widths: false)
        (sw.controls["ho:cards"] as? CheckRow)?.press()
        check("workers_setting_on", wait(6) { cardsOn() } && wait(4) { shows(sw.window.contentView!, t("wc.onHint")) })
        settingsPictures("workers-cards-setting-on", widths: false)
        (sw.controls["ho:cards"] as? CheckRow)?.press()
        check("workers_setting_off_again", wait(6) { !cardsOn() })
        pictures("workers")
    }

    /// The colour token a label with these words is drawn in, as the Desk drew it.
    func labelColor(_ v: NSView, _ words: String) -> String? {
        guard let f = textFields(v).first(where: { $0.stringValue == words }), let c = f.textColor else { return nil }
        for k in ["wait", "you", "work", "tx", "tx2", "tx3", "link"] where sameColor(c, k, f) { return k }
        return nil
    }

    /// Scrolls the Desk's main column so the view is in sight.
    @discardableResult
    func scrollIntoView(_ v: NSView) -> Bool {
        v.window?.contentView?.layoutSubtreeIfNeeded()
        return v.scrollToVisible(v.bounds.insetBy(dx: 0, dy: -60))
    }
}
