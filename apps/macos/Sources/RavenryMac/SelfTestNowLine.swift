// --screen nowline (scripts/sidetest.mjs, the home screen's board): a session waiting on the agents it started in the
// background (2026-12-01: its Now line said only "Waiting for 5 background agents to finish", "this bring no useful
// info"). chord-lab's working row is drawn with the background work the hub reads from a transcript
// (hub/server/nowline.mjs bgOf, its shape in hub/tools/fixtures/bg-agents.mjs with `silent`): six agents, one finished
// with its report, one stopped, one waiting on its own work, two running, and one we have not heard from in 100 minutes
// (state quiet: "silent for 1 hour", muted as a stopped one, counted neither at work nor done: "2 of 6 agents done").
//
// - Its Desk row says what they do and how far along: "2 of 6 agents done ·" and the names of the ones at work, cut by
//   whole names to the row's room ("+N" for the rest), never the count alone.
// - A press on that line opens the list in the row itself (no pop-up, the chat not opened): each one's words with
//   "running for N min", "waiting on its own work", "stopped", "done N min ago" and Result; a press again closes it.
// - Narrow, the line says fewer names, never only the count.
// - The session's chat panel says the same line at its head and opens the same list there.
// - A turn that ended with one agent still at work (letter-press, from the hub): its Desk row works on it and its chat
//   panel's foot says "Agent working: ..." for how long, pressed opening its list.

import AppKit

extension SelfTestBoard {
    func screenNowLine() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk
        let hub = board.hub
        check("nowline_state", wait(20) { hub.state?.deskSessions.contains { $0.project == "chord-lab" && $0.group == "moving" } == true }, "\(hub.state?.deskSessions.map { "\($0.project):\($0.group)" } ?? [])")
        _ = wait(5) { self.board.deskShown && !d.isHidden }
        guard let chord = hub.state?.deskSessions.first(where: { $0.project == "chord-lab" })?.key else { return }
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let ago = { (m: Double) in f.string(from: Date().addingTimeInterval(-m * 60)) }
        let item = { (id: String, what: String, state: String, at: Double, end: Double?) -> [String: Any] in
            ["id": id, "what": what, "state": state, "at": ago(at), "endAt": state == "quiet" ? NSNull() : end.map { ago($0) } ?? NSNull(), "resultAt": state == "done" ? ago(end ?? 0) : NSNull(),
             "lastAt": state == "quiet" ? ago(end ?? at) : NSNull()]
        }
        let silent = "Re-render the landing loops"
        let names = ["Make the chat feel instant", "Desk-first full gap sweep", "Build notifications A in place"]
        let bg: [String: Any] = [
            "kind": "agent", "running": 3, "done": 2, "total": 6, "head": "2 of 6 agents done · ", "short": "2 of 6 done · ", "names": names,
            "items": [item("toolu_bg_5", names[0], "running", 9, nil), item("toolu_bg_4", names[1], "running", 22, nil),
                      item("toolu_bg_2", "Pictures: notifications in the design", "stopped", 38, 20), item("toolu_bg_1", "Fix image paste on the Mac", "done", 41, 12),
                      item("toolu_bg_6", silent, "quiet", 120, 100), item("toolu_bg_3", names[2], "waiting", 150, nil)],
        ]
        let line = "2 of 6 agents done · " + names.joined(separator: ", ")
        d.pinned = deskWithRow(hub.state, chord, ["now": line, "nowFrom": "bg", "nowAt": ago(6), "nowSince": ago(6), "nowBg": bg, "nowTool": NSNull(), "next": NSNull()])
        settle(0.6)
        let shownLine = { () -> String in
            guard let p = d.rows["bg:\(chord)"] else { return "" }
            return self.textFields(p).first { $0 is BgFitLabel }?.stringValue ?? ""
        }
        check("nowline_row_says_what_they_do", wait(3) { shownLine().hasPrefix("2 of 6 agents done · Make the chat feel instant") }, shownLine())
        check("nowline_row_never_the_count_alone", !shownLine().contains("background agents") && names.contains { shownLine().contains($0) }, shownLine())
        check("nowline_silent_one_counted_neither_working_nor_done", shownLine().hasPrefix("2 of 6 agents done") && !shownLine().contains(silent), shownLine())
        if let p = d.rows["bg:\(chord)"] { p.scrollToVisible(p.bounds) }
        settle(0.3)
        picture("nowline-mac-row-1440.png")
        // A press on the line: the list in the row, the chat not opened.
        if let p = d.rows["bg:\(chord)"] { click(p) }
        let listed = wait(3) { d.rows["bgResult:\(chord):toolu_bg_1"] != nil }
        check("nowline_press_opens_the_list_in_place", listed && BgWorkView.open.contains(chord) && d.chat == nil
              && ["Make the chat feel instant", "Desk-first full gap sweep", "Build notifications A in place", "Pictures: notifications in the design", "Fix image paste on the Mac", silent].allSatisfy { w in self.findLabel(d.main) { $0 == w } },
              "listed \(listed), chat \(d.chat?.key ?? "none"), log \(d.log.suffix(3))")
        check("nowline_list_says_how_each_one_is_doing", findLabel(d.main) { $0.hasPrefix("running for ") } && findLabel(d.main) { $0.hasPrefix("waiting on its own work, ") }
              && findLabel(d.main) { $0 == t("desk.bgStopped") } && findLabel(d.main) { $0.hasPrefix("done ") && $0.hasSuffix(" ago") } && findLabel(d.main) { $0 == t("desk.bgResult") })
        // The silent one: its words, and muted as a stopped one (its name and its words), never running's blue or done's green.
        let field = { (s: String) -> NSTextField? in self.textFields(d.main).first { $0.stringValue == s } }
        let q = field("silent for 1 hour"), qName = field(silent), stop = field(t("desk.bgStopped")), stopName = field("Pictures: notifications in the design"),
            run = self.textFields(d.main).first { $0.stringValue.hasPrefix("running for ") }
        check("nowline_silent_row_says_it_and_is_muted", q != nil && qName != nil && q?.textColor == stop?.textColor && qName?.textColor == stopName?.textColor
              && q?.textColor != run?.textColor && d.rows["bgResult:\(chord):toolu_bg_6"] == nil,
              "silent \(q?.stringValue ?? "none") \(q?.textColor?.description ?? "") stopped \(stop?.textColor?.description ?? "") running \(run?.textColor?.description ?? "")")
        // The whole list in view, down to its last row (the silent one and the one waiting under it).
        if let last = field(names[2]) { last.scrollToVisible(last.bounds.insetBy(dx: 0, dy: -12)) }
        settle(0.3)
        picture("nowline-mac-row-list-1440.png")
        if let p = d.rows["bg:\(chord)"] { click(p) }
        check("nowline_press_again_closes_it", wait(3) { !BgWorkView.open.contains(chord) && !self.findLabel(d.main) { $0 == "Pictures: notifications in the design" } })
        // Narrow: fewer names, never only the count.
        size(980, 820)
        settle(0.5)
        let narrow = shownLine()
        check("nowline_narrow_fewer_names", narrow.hasPrefix("2 of 6") && names.contains { narrow.contains($0) } && (narrow.contains(", +") || narrow == line), narrow)
        picture("nowline-mac-row-980.png")
        size(1440, 900)
        settle(0.4)
        // Its chat panel: the line at its head, its list there.
        d.openChat(chord)
        settle(0.8)
        let head = d.rows["bg:chat:\(chord)"]
        check("nowline_chat_head_says_it", head != nil && textFields(head ?? d).contains { $0 is BgFitLabel && $0.stringValue.hasPrefix("2 of 6") })
        if let h = head { click(h) }
        check("nowline_chat_head_opens_the_list", wait(3) { d.rows["bgResult:chat:\(chord):toolu_bg_1"] != nil })
        settle(0.3)
        picture("nowline-mac-chat-1440.png")
        // Result on the finished one: its chat, at the reply after it reported.
        if let r = d.rows["bgResult:chat:\(chord):toolu_bg_1"] { click(r) }
        check("nowline_result_opens_the_chat", wait(3) { d.chat?.key == chord && d.log.contains { $0.hasPrefix("bg result \(chord) toolu_bg_1") } }, "\(d.log.suffix(3))")
        d.pinned = nil
        d.select(session: nil)
        settle(0.4)
        nowLineOneAgent(d, hub)
    }

    /// A turn that ended with one agent still at work (2026-12-02: "this session seems to say its still working but
    /// visually nothing seems active"): letter-press from the hub (scripts/desk-fixture.mjs deskOneAgent), its Desk row
    /// working on it, and its chat panel's foot, under the reply, the same line with how long; pressed, its list.
    func nowLineOneAgent(_ d: DeskView, _ hub: HubClient) {
        let one = ask(["do": "one-agent"])?["what"] as? String ?? "?"
        let said = "Agent working: \(one)"
        let row = { hub.state?.deskSessions.first { $0.project == "letter-press" } }
        check("nowline_one_agent_desk_says_it_works", wait(30) { row()?.group == "moving" && row()?.now == said }, "\(row()?.group ?? "none"): \(row()?.now ?? "")")
        guard let k = row()?.key else { return }
        d.openChat(k)
        let foot = { () -> String in
            guard let c = d.chat, c.key == k, c.order.last == "live", let r = c.rows["live"] else { return "" }
            return self.textFields(r).first { $0 is BgFitLabel }?.stringValue ?? ""
        }
        check("nowline_one_agent_chat_foot_says_it", wait(10) { foot().hasPrefix("Agent working: Android P5") && self.findLabel(d.chat?.rows["live"] ?? d) { $0.hasPrefix("for ") } },
              "\(d.chat?.key ?? "no chat") \(d.chat?.order.suffix(3) ?? []) \"\(foot())\"")
        settle(0.4)
        picture("nowline-mac-one-agent-chat.png")
        if let p = d.chat?.bgPresses["bg:bubble:\(k)"] { click(p) }
        check("nowline_one_agent_chat_foot_opens_its_list", wait(3) { self.findLabel(d.chat?.view ?? d) { $0.hasPrefix("running for ") } && self.findLabel(d.chat?.view ?? d) { $0 == one } }, "\(d.chat?.bgPresses.keys.sorted() ?? [])")
        settle(0.3)
        picture("nowline-mac-one-agent-list.png")
        d.select(session: nil)
    }
}
