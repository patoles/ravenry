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
// Pictures: the card, the line on cards and taken over, the pane's live log
// and its terminal, at 1440 x 900, dark.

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

        // Open in terminal, clicked.
        if let b = d.buttons["stream:\(w?.id ?? "")"] { pressDesk(b) }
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

        // Back to cards, clicked.
        if let b = d.buttons["stream:\(w?.id ?? "")"] { pressDesk(b) }
        say("workers_back_to_cards")
        check("workers_back_to_cards", wait(25) { (work()?.raw["stream"] as? [String: Any])?["drive"] as? String == "cards" && d.buttons["stream:\(w?.id ?? "")"]?.title == t("desk.openInTerminal") }, d.log.suffix(3).joined(separator: " | "))
        note("back to cards")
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
