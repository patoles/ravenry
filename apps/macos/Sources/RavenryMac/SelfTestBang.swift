// --screen bang (sidetest.mjs): the person's own commands sent from a session's chat on the Desk (2026-12-01:
// "Sending a ! has no feedback in the new chat"), in reel-maker's chat, whose session answers what it is sent
// (desk-fixture.mjs deskReact: a "!" command's words in its transcript at once, what it printed 1.5 s later; a
// "/compact" as Claude Code writes it once done).
//
// - "! echo hi" sent: the bubble at once, monospace, its block under it running with the live dot; then from the
//   transcript, once, "hi" under it with ok.
// - "! ls /nowhere": failed, its error in the failure colour.
// - "! seq 1 30": its first 8 lines and Show all 30 lines, which opens the rest in place; Show less folds it.
// - "/compact": "/compact ran" with what Claude Code printed ("Compacted").
// Pictures: running, done, failed, the long output folded and opened, the slash command (sidetest.mjs checks that each
// reached reel-maker's prompt as typed: the "!" then the command).

import AppKit

extension SelfTestBoard {
    func screenBang() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk, hub = board.hub
        check("bang_reel_on_desk", wait(30) { hub.state?.deskSessions.contains { $0.project == "reel-maker" } == true }, "\(hub.state?.deskSessions.map(\.project) ?? [])")
        guard let reel = hub.state?.deskSessions.first(where: { $0.project == "reel-maker" })?.key else { return }
        board.showDesk(why: "test bang")
        d.pinned = nil
        d.show(project: nil)
        d.openChat(reel)
        settle(0.5)
        guard var c = d.chat, c.key == reel else { check("bang_chat_opens", false, d.log.suffix(3).joined(separator: " | ")); return }
        check("bang_chat_opens", wait(10) { c.loaded })

        // The Desk's panel closed by itself since (seen on this board a while after a send): opened again on the chat, and said.
        var closed: [String] = []
        func reopen(_ at: String) {
            guard d.selectedSession != reel || d.chat !== c else { return }
            closed.append(at)
            let open = c.openRuns
            d.openChat(reel); settle(0.5); c = d.chat ?? c; _ = wait(8) { c.loaded }
            for id in open where !c.openRuns.contains(id) { c.toggleRun(id) }
        }
        func shot(_ name: String) { reopen(name); deskShot(name) }
        func send(_ words: String) -> Bool {
            reopen("before \(words)")
            guard let f = d.fields["say:\(reel)"] else { return false }
            f.stringValue = words; f.onChange?(words); f.onSubmit?(words)
            return true
        }
        // The transcript's item for these words, its id, and its run.
        func item(_ words: String) -> (id: String, it: [String: Any])? {
            let ids = DeskChat.ids(c.items)
            return Array(zip(c.items, ids)).last { $0.0["kind"] as? String == "you" && $0.0["text"] as? String == words }.map { ($0.1, $0.0) }
        }
        func run(_ words: String) -> [String: Any]? { item(words)?.it["run"] as? [String: Any] }
        func mono(_ b: Box?) -> Bool { b.map { bangLabels(in: $0).contains { $0.font?.isFixedPitch == true } } ?? false }
        func texts(_ v: NSView?) -> [String] { v.map { bangLabels(in: $0).map(\.stringValue) } ?? [] }

        // "! echo hi": at once, running.
        check("bang_echo_typed", send("! echo hi"), "\(d.fields.keys.sorted())")
        let pb = c.bubbles["pending#0"], pr = c.runBlocks["pending#0"]
        check("bang_echo_shows_at_once_running", c.pending.count == 1 && mono(pb) && texts(pb).contains("! echo hi") && pr != nil && texts(pr).contains(t("desk.chatRunRunning")),
              "bubble \(texts(pb)) block \(texts(pr)) \(c.order.suffix(3))")
        shot("bang-mac-running.png")
        let done = wait(15) { run("! echo hi")?["state"] as? String == "ok" && c.pending.isEmpty }
        let e = item("! echo hi")
        let eb = e.flatMap { c.runBlocks[$0.id] }
        check("bang_echo_done_hi_under_it_once", done && texts(eb).contains("hi") && texts(eb).contains(t("desk.chatRunOk")) && c.items.filter { $0["text"] as? String == "! echo hi" }.count == 1 && c.bubbles["pending#0"] == nil,
              "\(String(describing: run("! echo hi"))) block \(texts(eb)) pending \(c.pending.count)")
        shot("bang-mac-done.png")
        // Watch the panel for 6 s after the reply: when it closes, what the hub's Desk said of the session then.
        var seen: [String] = []
        let end = Date().addingTimeInterval(6)
        while Date() < end {
            if d.selectedSession != reel {
                let row = hub.state?.deskSessions.first { $0.key == reel }
                let raw = (hub.state?.raw["desk"] as? [String: Any])?["sessions"] as? [[String: Any]]
                seen.append("closed: row \(row.map { "\($0.group) \($0.raw["state"] ?? "-")" } ?? "none"), hub rows \(raw?.count ?? -1), log \(d.log.suffix(4).joined(separator: " | "))")
                break
            }
            settle(0.1)
        }
        check("bang_panel_stays_after_send", seen.isEmpty, seen.joined(separator: "; "))

        // A failure: its error in the failure colour.
        check("bang_fail_typed", send("! ls /nowhere"))
        let failed = wait(15) { run("! ls /nowhere")?["state"] as? String == "failed" }
        let fb = item("! ls /nowhere").flatMap { c.runBlocks[$0.id] }
        let errL = fb.flatMap { b in bangLabels(in: b).first { $0.stringValue.contains("No such file") } }
        let errColor = errL?.attributedStringValue.attribute(.foregroundColor, at: 0, effectiveRange: nil) as? NSColor
        check("bang_fail_failed_in_the_failure_colour", failed && texts(fb).contains(t("desk.chatRunFailed")) && errColor.map { bangSameColor($0, Design.color("bad")) } == true,
              "\(String(describing: run("! ls /nowhere"))) \(texts(fb))")
        shot("bang-mac-failed.png")

        // A long output: 8 lines, Show all 30 lines, the rest in place.
        check("bang_long_typed", send("! seq 1 30"))
        let long = wait(15) { run("! seq 1 30")?["state"] as? String == "ok" }
        let lid = item("! seq 1 30")?.id ?? ""
        let body = { () -> String in self.bangLabels(in: c.runBlocks[lid] ?? NSView()).map(\.stringValue).first { $0.hasPrefix("1\n") } ?? "" }
        check("bang_long_folded_8_show_all", long && body() == (1...8).map(String.init).joined(separator: "\n") && c.runMore[lid]?.title == t("desk.chatRunShowAll", ["n": "30"]), "\(body()) more \(c.runMore[lid]?.title ?? "none")")
        shot("bang-mac-long-folded.png")
        c.runMore[lid]?.performClick(nil)
        settle(0.3)
        check("bang_long_show_all_opens_in_place", body() == (1...30).map(String.init).joined(separator: "\n") && c.runMore[lid]?.title == t("desk.chatRunShowLess"), "\(body().split(separator: "\n").count) lines")
        if let b = c.runBlocks[lid] { b.scrollToVisible(b.bounds) }
        shot("bang-mac-long-open.png")
        c.runMore[lid]?.performClick(nil)
        settle(0.3)
        check("bang_long_show_less_folds", body().split(separator: "\n").count == 8, body())

        // A slash command: what Claude Code printed.
        check("bang_slash_typed", send("/compact"))
        let sb = c.runBlocks["pending#0"]
        check("bang_slash_shows_at_once", texts(sb).contains(t("desk.chatSlashRunning", ["name": "/compact"])), texts(sb).joined(separator: " | "))
        let ran = wait(15) { run("/compact")?["state"] as? String == "ok" }
        let cb = item("/compact").flatMap { c.runBlocks[$0.id] }
        check("bang_slash_ran_with_what_it_printed", ran && texts(cb).contains(t("desk.chatSlashRan", ["name": "/compact"])) && texts(cb).contains("Compacted"), texts(cb).joined(separator: " | "))
        shot("bang-mac-slash.png")
        // Not a check of this screen: where the Desk had closed the panel by itself.
        NSLog("self-test: bang: the panel was closed by itself before: \(closed.isEmpty ? "never" : closed.joined(separator: ", "))")
        d.select(session: nil)
        settle(0.3)
    }

    /// Every text field under a view, top down.
    func bangLabels(in v: NSView) -> [NSTextField] {
        var out: [NSTextField] = []
        if let f = v as? NSTextField { out.append(f) }
        for s in v.subviews { out += bangLabels(in: s) }
        return out
    }

    private func bangSameColor(_ a: NSColor, _ b: NSColor) -> Bool {
        guard let x = a.usingColorSpace(.sRGB), let y = b.usingColorSpace(.sRGB) else { return false }
        return abs(x.redComponent - y.redComponent) < 0.01 && abs(x.greenComponent - y.greenComponent) < 0.01 && abs(x.blueComponent - y.blueComponent) < 0.01
    }
}
