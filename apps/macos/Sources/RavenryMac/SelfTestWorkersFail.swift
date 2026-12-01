// A worker's failure calls on the Mac Desk (docs/WORKERS.md section 8, phase
// 3 step 6), the self-test of scripts/workercheck.mjs --failures: a real hub
// and ravenryd (hub/tools/worker-fixture.mjs) with a Claude Code worker on a
// version newer than the one tried, then a Codex one, their stand-ins
// failing as the real CLIs say it, never a model run. Each call is the
// permission card A's shape with its assistant's lead:
//
//   - its untested version, said once: OK;
//   - a turn gone quiet (stuck): what it last did, Stop the turn, Wait, Open
//     in terminal; Stop pressed ends the turn;
//   - its stream changed: moved to its terminal, the row says why; Try cards
//     again pressed hands it back;
//   - signed out: Open its terminal to sign in pressed runs its own sign-in in its
//     pane (the row says so), and it comes back to cards;
//   - its plan's limit: until its reset, as this Mac says the time; Go on at
//     that time pressed;
//   - Codex's MCP form as its question card (its server named), and one it
//     cannot show as a call: Decline pressed.
// The script (workercheck.mjs) makes each happen on its note; pictures of each
// call at 1440 x 900, dark.

import AppKit

extension SelfTestBoard {
    func screenWorkersFailures() {
        let say = { (s: String) in NSLog("workers-failures self-test: %@", s) }
        say("start")
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk, hub = board.hub
        let note = { (s: String) in try? s.write(toFile: self.out + ".workers", atomically: true, encoding: .utf8) }
        let work = { hub.state?.works.first { $0.project == "chord-lab" } }
        check("fail_work_listed", wait(30) { work() != nil }, hub.state?.works.map(\.title).joined(separator: ", ") ?? "no state")
        board.render(force: true)
        settle(0.3)
        if let row = board.sidebar.rows["page:desk"] { click(row) }
        check("fail_desk_shown", wait(4) { self.board.deskShown && !d.isHidden })
        let openCall = { (type: String) -> [String: Any]? in hub.state?.checkpoints.first { ($0["kind"] as? String) == "call" && ($0["state"] as? String) == "open" && (($0["call"] as? [String: Any])?["type"] as? String) == type } }
        let isOpen = { (id: String) -> Bool in hub.state?.checkpoints.contains { ($0["id"] as? String) == id && ($0["state"] as? String) == "open" } ?? false }
        let stream = { work()?.raw["stream"] as? [String: Any] ?? [:] }

        // One call: on the hub, then on the Desk with its lead in purple and its rows; a picture; one row pressed.
        func call(_ type: String, lead: String, title: String?, rows: [String], press: String, shot: String, closes: Bool = true) -> String {
            say("\(type)_at_hub")
            check("fail_\(type)_at_hub", wait(40) { openCall(type) != nil }, (hub.state?.checkpoints.compactMap { "\($0["kind"] ?? "")/\($0["state"] ?? "")" } ?? []).joined(separator: " "))
            let id = openCall(type)?["id"] as? String ?? ""
            board.render(force: true)
            settle(0.5)
            check("fail_\(type)_rows", wait(8) { rows.allSatisfy { d.buttons["call:\(id):\($0)"] != nil } }, d.buttons.keys.filter { $0.hasPrefix("call:\(id)") }.sorted().joined(separator: " "))
            check("fail_\(type)_lead_purple", findLabel(d) { $0 == lead } && labelColor(d, lead) == "wait", lead)
            if let title { check("fail_\(type)_title", findLabel(d) { $0 == title }, title) }
            check("fail_\(type)_who", findLabel(d) { $0.hasPrefix("Chord detection · ") })
            if let b = d.buttons["call:\(id):\(rows[0])"] { _ = scrollIntoView(b) }
            deskShot(shot)
            if let b = d.buttons["call:\(id):\(press)"] { pressDesk(b) }
            if closes { check("fail_\(type)_\(press)_closes_it", wait(15) { !isOpen(id) }, d.log.suffix(3).joined(separator: " | ")) }
            return id
        }

        // Its version, not tried: said once. First at a narrow window: its band's step and proofs give way whole, from
        // the right, never cut inside ("0 o...").
        check("fail_untested_at_hub_first", wait(40) { openCall("untested") != nil })
        size(900, 900)
        board.render(force: true)
        settle(0.8)
        let partsOk = { () -> (Bool, String) in
            let ls = self.views(of: DeskPartsLabel.self, in: d)
            let ok = !ls.isEmpty && ls.allSatisfy { l in (0...l.parts.count).map { l.parts.prefix($0).joined(separator: " · ") }.contains(l.stringValue) }
            return (ok, ls.map { "\($0.stringValue)|\($0.parts.joined(separator: " · "))" }.joined(separator: " ; "))
        }
        let (pOk, pWhy) = partsOk()
        let narrow = self.views(of: DeskPartsLabel.self, in: d).contains { $0.stringValue != $0.parts.joined(separator: " · ") }
        check("fail_band_parts_whole_when_narrow", pOk, "\(pWhy) (a part given way: \(narrow))")
        NSLog("workers-failures self-test: band at 900: %@ (a part given way: %@)", pWhy, narrow ? "yes" : "no")
        deskShot("mac-untested-call-900.png")
        size(1440, 900)
        board.render(force: true)
        settle(0.5)
        _ = call("untested", lead: "Claude Code is a newer version", title: "Claude Code 2.1.400 runs on cards untested", rows: ["dismiss", "terminal"], press: "dismiss", shot: "mac-untested-call.png")
        note("untested")

        // A turn gone quiet.
        _ = call("stuck", lead: "Claude Code seems stuck", title: nil, rows: ["stop", "wait", "terminal"], press: "stop", shot: "mac-stuck-call.png")
        check("fail_stuck_stop_ended_the_turn", wait(15) { stream()["working"] as? Bool != true })
        note("stuck")

        // Its stream changed: moved to its terminal; the row says why.
        _ = call("fallback", lead: "Claude Code moved to its terminal", title: "Claude Code 2.1.400 changed how it talks to Ravenry", rows: ["show", "cards", "dismiss"], press: "cards", shot: "mac-fallback-call.png", closes: false)
        check("fail_fallback_back_to_cards", wait(20) { (stream()["drive"] as? String) == "cards" && stream()["moved"] == nil }, "\(stream())")
        note("fallback")

        // Signed out: its own sign-in in its pane.
        _ = call("signin", lead: "Claude Code is signed out", title: "Sign Claude Code in again", rows: ["signin", "retry"], press: "signin", shot: "mac-signin-call.png")
        check("fail_signin_in_its_terminal", wait(20) { (stream()["drive"] as? String) == "terminal" && stream()["signingIn"] as? Bool == true }, "\(stream())")
        board.render(force: true)
        settle(0.6)
        check("fail_signin_row_says_so", wait(8) { findLabel(d) { $0 == t("desk.signingIn") } })
        if let wk = work(), let r = d.rows["work:\(wk.id)"] { _ = scrollIntoView(r) }
        deskShot("mac-signin-terminal-row.png")
        note("signing in")
        check("fail_signin_back_to_cards", wait(30) { (stream()["drive"] as? String) == "cards" && stream()["signingIn"] == nil }, "\(stream())")
        note("signed in")

        // Its plan's limit: until its reset, as this Mac says the time.
        _ = wait(40) { openCall("limit") != nil }
        let reset = ((openCall("limit")?["words"] as? [String: Any])?["call"] as? [String: Any])?["resetsAt"] as? String
        let lid = call("limit", lead: "Claude Code is out of usage", title: nil, rows: ["goon", "terminal", "dismiss"], press: "goon", shot: "mac-limit-call.png")
        check("fail_limit_reset_said_here", reset != nil && d.log.contains { $0.contains("answer \(lid): Goes on at its reset") }, d.log.suffix(4).joined(separator: " | "))
        note("limit")

        // Codex's MCP form (the script starts a Codex worker and asks it for one): its question card, its server named.
        let openQ = { hub.state?.checkpoints.first { ($0["kind"] as? String) == "ask" && ($0["state"] as? String) == "open" && (($0["question"] as? [String: Any])?["from"] as? String) != nil } }
        say("mcp_form_at_hub")
        check("fail_mcp_form_at_hub", wait(60) { openQ() != nil })
        let q1 = openQ()?["id"] as? String ?? ""
        board.render(force: true)
        settle(0.5)
        check("fail_mcp_form_rows", wait(8) { d.buttons["call:\(q1):0"] != nil && d.buttons["call:\(q1):1"] != nil })
        check("fail_mcp_form_lead", findLabel(d) { $0 == "Codex asks" } && findLabel(d) { $0 == "Which team should the issue go to?" } && findLabel(d) { $0.hasPrefix("Its MCP server asks. linear asks through Codex") })
        // The Claude Code worker before it ended with its pane closed: nothing of it is counted. The projects column,
        // the header and Your calls all say the one call shown.
        board.render(force: true)
        check("fail_counts_are_the_calls_shown", wait(10) { findLabel(d) { $0 == t("desk.callWaits") } && d.rows["desk"].map { r in self.findLabel(r) { $0 == "1" } } == true && d.rows["desk"]?.accessibilityLabel() == t("nav.deskA11y", ["n": "1"]) && !findLabel(d) { $0 == t("desk.callsWait", ["n": "2"]) } && self.board.sidebar.deskCalls == 1 }, "sidebar deskCalls \(self.board.sidebar.deskCalls)")
        if let b = d.buttons["call:\(q1):0"] { _ = scrollIntoView(b) }
        deskShot("mac-codex-mcp-form.png")
        if let b = d.buttons["call:\(q1):1"] { pressDesk(b) }
        check("fail_mcp_form_second", wait(15) { (openQ()?["id"] as? String).map { $0 != q1 } ?? false })
        let q2 = openQ()?["id"] as? String ?? ""
        board.render(force: true)
        settle(0.5)
        _ = wait(8) { d.buttons["call:\(q2):0"] != nil }
        if let b = d.buttons["call:\(q2):0"] { pressDesk(b) }
        check("fail_mcp_form_answered", wait(15) { openQ() == nil })
        note("mcp form")
        _ = call("mcp", lead: "Codex asks", title: "Sign in to GitHub so its MCP server can read your repositories.", rows: ["terminal", "decline"], press: "decline", shot: "mac-codex-mcp-link.png")
        note("mcp link")
    }

    /// Every view of a kind under a view.
    func views<T: NSView>(of type: T.Type, in v: NSView) -> [T] { ((v as? T).map { [$0] } ?? []) + v.subviews.flatMap { views(of: type, in: $0) } }
}
