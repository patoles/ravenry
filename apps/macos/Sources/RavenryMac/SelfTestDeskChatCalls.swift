// --screen desk (SelfTestDesk.swift): a session's call still waiting, inside its chat (2026-11-30: "choice cards don't
// appear inside chat, need to leave chat and find the card"). garden-planner's session runs in a real pane of this
// test's daemon (desk-fixture.mjs deskStandIn); asked from its chat, it asks a call from its pane:
//
// - its chat panel shows the call under the chat, as the Desk draws it (its options), while the Desk lists it too;
// - an option pressed there answers it: the call is answered in the hub, it leaves the Desk's list and the panel,
//   and the chat stays open.

import AppKit

extension SelfTestBoard {
    func deskChatCall(_ d: DeskView, _ hub: HubClient) {
        let x = hub.state?.deskSessions.first { $0.project == "garden-planner" && $0.surfaceId.hasPrefix("ravenry:") && $0.work == nil }
        check("desk_chat_call_session_on_desk", x != nil, hub.state?.deskSessions.map { "\($0.key) \($0.work ?? "-")" }.joined(separator: ", ") ?? "no state")
        guard let x else { return }
        let was = d.selectedSession, tab = d.panelTab
        d.openChat(x.key)
        check("desk_chat_call_chat_open", wait(8) { d.chat?.key == x.key && (d.chat?.loaded == true || d.chat?.error != nil) }, d.log.suffix(2).joined(separator: " | "))
        // Asked in its chat, it asks the person in a card from its pane.
        d.reply(x, ["text": "Ask me in a card which seed tray goes in first"], said: "Ask me in a card", key: "say:\(x.key)")
        let call = { hub.state?.checkpoints.first { ($0["state"] as? String) == "open" && $0["surfaceId"] as? String == x.surfaceId && $0["title"] as? String == "Which seed tray goes in first?" } }
        check("desk_chat_call_asked_from_its_pane", wait(20) { call() != nil }, hub.state?.checkpoints.filter { ($0["state"] as? String) == "open" }.map { "\($0["kind"] ?? "") \($0["surfaceId"] ?? "-") \($0["title"] ?? "")" }.joined(separator: " | ") ?? "")
        let cid = call()?["id"] as? String ?? "-"
        let panel = { d.subviews.first { !$0.isHidden && $0.accessibilityLabel() == t("desk.sessionDetailA11y") } }
        func inPanel(_ v: NSView?) -> Bool { guard let v, let p = panel() else { return false }; return v.isDescendant(of: p) }
        check("desk_chat_call_in_its_chat", wait(8) { inPanel(d.buttons["call:\(cid):0"]) && inPanel(d.buttons["call:\(cid):1"]) && d.buttons["call:\(cid):0"]?.title == "The carrots" },
              "panel \(panel() != nil) \(d.log.suffix(2).joined(separator: " | "))")
        // Under the chat, above its box.
        if let p = panel(), let b = d.buttons["call:\(cid):0"], let cv = d.chat?.view {
            let bf = b.convert(b.bounds, to: p), cf = cv.convert(cv.bounds, to: p)
            check("desk_chat_call_under_the_chat", bf.minY >= cf.maxY - 1 || bf.maxY <= cf.minY + 1, "button \(bf) chat \(cf)")
        }
        settle(0.5)
        deskShot("desk-12b-call-in-its-chat.png")
        if let b = d.buttons["call:\(cid):1"], inPanel(b) { pressDesk(b) }
        check("desk_chat_call_answered_from_chat", wait(10) { hub.state?.checkpoints.first { $0["id"] as? String == cid }.map { ($0["state"] as? String) == "answered" } ?? false },
              d.log.suffix(3).joined(separator: " | "))
        check("desk_chat_call_leaves_board_and_chat", wait(6) { d.buttons["call:\(cid):0"] == nil && d.rows["call:\(cid)"] == nil && panel() != nil && d.chat?.key == x.key })
        settle(0.6)
        deskShot("desk-12b-call-answered-in-its-chat.png")
        // Back as it was: the session the panel showed before, on the tab it showed.
        if let k = was { if tab == .chat { d.openChat(k) } else { d.select(session: k); d.showTab(tab) } } else { d.select(session: nil) }
        settle(0.3)
    }

    /// A session's tall cards in its chat panel (2026-12-07, his screenshots: "style is all broken, and can't uncollapse
    /// the card (immediately collapses again)"). garden-planner's pane asks a pick of three pictures and an ask with a
    /// long question and two options (desk-fixture.mjs chatCards); together they are taller than the panel leaves them.
    ///
    /// - A folded call of that session pressed opens it and its chat beside it, and it stays open (2 s later still full
    ///   in the column), never folded again at once because its chat's copy of the card took its place in the Desk's rows.
    /// - In the panel at the width of his screenshots (560): every picture and option inside its card, the words box
    ///   under them, never over one; each whole in sight once scrolled to, and a press at its middle lands on it; the long
    ///   question at the size the column's card draws it.
    /// - Picture C and the ask's second option pressed there answer both.
    func deskChatCardsFit(_ d: DeskView, _ hub: HubClient) {
        guard let x = hub.state?.deskSessions.first(where: { $0.project == "garden-planner" && $0.surfaceId.hasPrefix("ravenry:") && $0.work == nil }) else {
            check("desk_chat_cards_session", false, "no garden-planner session in a pane"); return
        }
        size(1440, 900)
        let was = d.selectedSession, tab = d.panelTab
        let pickQ = "Which checker layout reads best?"
        _ = ask(["do": "chat-cards"])
        let open = { (q: (String) -> Bool) in hub.state?.checkpoints.first { ($0["state"] as? String) == "open" && $0["surfaceId"] as? String == x.surfaceId && q($0["title"] as? String ?? "") } }
        let pick = { open { $0 == pickQ } }, long = { open { $0.hasPrefix("Phone Live screen: OK to drop") } }
        check("desk_chat_cards_asked", wait(20) { pick() != nil && long() != nil }, hub.state?.checkpoints.filter { ($0["state"] as? String) == "open" }.map { "\($0["kind"] ?? "") \($0["surfaceId"] ?? "-") \($0["title"] ?? "")" }.joined(separator: " | ") ?? "")
        let pid = pick()?["id"] as? String ?? "-", aid = long()?["id"] as? String ?? "-"
        let askQ = long()?["title"] as? String ?? ""
        let panel = { d.subviews.first { !$0.isHidden && $0.accessibilityLabel() == t("desk.sessionDetailA11y") } }
        func inPanel(_ v: NSView?) -> Bool { guard let v, let p = panel() else { return false }; return v.isDescendant(of: p) }

        // Folded, then pressed: open, with its chat beside it, and still open 2 s later under the seen watch's ticks. The
        // watch is ticked by hand with the seen record kept on this Mac (seenSent), never told to the hub: the screen's
        // later checks draw every card full (RAVENRY_MAC_SEEN_OFF), and a card the hub has as seen draws folded.
        d.select(session: nil)
        _ = wait(8) { d.rows["call:\(pid)"] != nil && d.seenCalls["call:\(pid)"] != nil }
        let sk = d.seenCalls["call:\(pid)"]
        d.seenTick()
        if let s = sk { d.seenSent[s.key] = s.mark; d.seenFold(s.mac) }
        check("desk_chat_cards_folded", wait(4) { d.rows["folded:call:\(pid)"] != nil }, d.log.suffix(3).joined(separator: " | "))
        // Brought into sight, then pressed as drawn then (a hub state on its way draws the column again).
        if let f = d.rows["folded:call:\(pid)"] { f.scrollToVisible(f.bounds) }
        settle(0.5)
        if let f = d.rows["folded:call:\(pid)"] { if f.window === window { click(f) } else { f.press() } }
        check("desk_chat_cards_unfolded_with_its_chat", wait(4) { d.chat?.key == x.key && d.rows["folded:call:\(pid)"] == nil && d.seenOpened.contains("cp:\(pid)") }, d.log.suffix(3).joined(separator: " | "))
        // The watch's ticks (every 0.4 s as it runs) for 2.4 s: the column's card is in sight, never folded again.
        for _ in 0..<6 { settle(0.4); d.seenTick() }
        let inColumn = d.rows["call:\(pid)"].map { $0.isDescendant(of: d.column) } ?? false
        check("desk_chat_cards_unfolded_stays_open", d.rows["folded:call:\(pid)"] == nil && d.seenOpened.contains("cp:\(pid)") && inColumn,
              "folded \(d.rows["folded:call:\(pid)"] != nil) opened \(d.seenOpened.contains("cp:\(pid)")) in column \(inColumn); \(d.log.suffix(4).joined(separator: " | "))")
        if let s = sk { d.seenSent[s.key] = nil }
        d.seenHeld = []; d.seenOpened = []; d.seenSel = [:]; d.seenPressed = []; d.seenDwell = [:]; d.seenWhere = ""

        // Both in the chat's panel, laid out whole.
        if d.chat?.key != x.key { d.openChat(x.key) }
        check("desk_chat_cards_in_panel", wait(8) { inPanel(d.buttons["call:\(pid):pick:2"]) && inPanel(d.buttons["call:\(aid):1"]) && inPanel(d.fields[pid]) && inPanel(d.fields[aid]) },
              "panel \(panel() != nil) \(d.log.suffix(2).joined(separator: " | "))")
        settle(0.8)
        window.contentView?.layoutSubtreeIfNeeded()
        let pw = panel()?.frame.width ?? 0
        func card(_ v: NSView?) -> NSView? { var p = v?.superview; while let q = p, !((q as? DeskPress)?.key.hasPrefix("call:") ?? false) { p = q.superview }; return p }
        func r(_ v: NSView) -> NSRect { v.convert(v.bounds, to: nil) }
        func laidOut(_ id: String, _ choices: [NSView]) -> (ok: Bool, why: String) {
            guard let f = d.fields[id], let box = f.superview, let c = card(f), !choices.isEmpty else { return (false, "no box, card or choices for \(id)") }
            let cr = r(c).insetBy(dx: -1, dy: -1), br = r(box)
            let rs = choices.map(r)
            // Window points: y up, so under them is below their lowest edge.
            let inside = rs.allSatisfy { cr.contains($0) } && cr.contains(br)
            let under = br.maxY <= (rs.map(\.minY).min() ?? 0) + 0.5
            let clear = rs.allSatisfy { !$0.intersects(br) }
            return (inside && under && clear, "card \(cr.integral) box \(br.integral) choices \(rs.map { $0.integral }) inside \(inside) under \(under) clear \(clear)")
        }
        let tilesOf = (0..<3).compactMap { d.buttons["call:\(pid):pick:\($0)"]?.superview }
        let opts = (0..<2).compactMap { d.buttons["call:\(aid):\($0)"] as NSView? }
        let pl = laidOut(pid, tilesOf), al = laidOut(aid, opts)
        check("desk_chat_cards_pick_whole", tilesOf.count == 3 && pl.ok && pw >= 540, "panel \(pw) \(pl.why)")
        check("desk_chat_cards_ask_whole", opts.count == 2 && al.ok, al.why)
        // Each in sight whole once scrolled to, and a press at its middle lands on it (never on the box over it).
        var hidden: [String] = []
        for (name, v) in zip(["A", "B", "C", "opt1", "opt2"], tilesOf + opts) {
            v.scrollToVisible(v.bounds)
            settle(0.15)
            let row = (v as? DeskPickTile)?.row ?? v
            let p = row.convert(NSPoint(x: row.bounds.midX, y: row.bounds.midY), to: nil)
            let root = window.contentView!
            let hit = root.superview.flatMap { root.hitTest($0.convert(p, from: nil)) }
            if v.visibleRect.height < v.bounds.height - 1 || !(hit?.isDescendant(of: row) ?? false) { hidden.append("\(name) shown \(Int(v.visibleRect.height)) of \(Int(v.bounds.height)), hit \(hit.map { "\(type(of: $0))" } ?? "none")") }
        }
        check("desk_chat_cards_every_choice_in_sight_and_pressable", hidden.isEmpty, hidden.joined(separator: "; "))
        // The long question at the size the column's card draws it (the Desk's own call), wrapped, never larger.
        let pq = card(d.fields[aid]).flatMap { c in textFields(c).first { $0.stringValue == askQ } }
        let cq = textFields(d.column).first { $0.stringValue == askQ && !inPanel($0) }
        check("desk_chat_cards_question_size", pq?.font?.pointSize != nil && pq?.font?.pointSize == cq?.font?.pointSize && (pq?.font?.pointSize ?? 0) <= 18,
              "panel \(pq?.font?.pointSize ?? 0) column \(cq?.font?.pointSize ?? 0)")
        if let v = card(d.fields[pid]) { v.scrollToVisible(NSRect(x: 0, y: v.isFlipped ? 0 : v.bounds.height - 1, width: 1, height: 1)) }
        settle(0.3)
        deskShot("desk-12c-cards-in-its-chat.png")
        // Pressed there (a press at each one's middle lands on it, above): picture C answers the pick, the second option
        // the ask. A button's own click: a mouse down sent to a button tracks until its mouse up, which never comes here.
        if let c = d.buttons["call:\(pid):pick:2"], inPanel(c) { pressDesk(c) }
        if let o = d.buttons["call:\(aid):1"], inPanel(o) { pressDesk(o) }
        let closed = { (id: String) in hub.state?.checkpoints.first { $0["id"] as? String == id }.map { ($0["state"] as? String) != "open" } ?? true }
        check("desk_chat_cards_answered_there", wait(10) { closed(pid) && closed(aid) }, d.log.suffix(4).joined(separator: " | "))
        settle(0.5)
        deskShot("desk-12c-cards-answered-in-its-chat.png")
        _ = ask(["do": "chat-cards-stop"])
        // Back as it was: the session the panel showed before, on the tab it showed.
        if let k = was { if tab == .chat { d.openChat(k) } else { d.select(session: k); d.showTab(tab) } } else { d.select(session: nil) }
        settle(0.3)
    }
}
