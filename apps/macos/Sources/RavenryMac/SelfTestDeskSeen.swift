// --screen seen (scripts/seencheck.mjs): Seen, still waiting on the Mac Desk (the seen-cards picture B), on
// hub/tools/worker-fixture.mjs's board (a real hub and this app's ravenryd, a worker on cards whose stand-in claude
// asks a permission, a real `ravenry pick` and `ravenry ask`). Before the app starts, the phone's board page
// (headless, as a phone) looked at those three and left them, and two more calls came. Here:
//
// - seen on the phone folds them on the Mac: the two new calls full on top, then "Seen, still waiting · 3" and the
//   three folded, the newest first (the ask, the pick, the permission): two lines each, its band's words over its
//   question; the pick's strip with B on blue;
// - the counts still count them: the header's "5 calls wait for you", All projects and Your calls 5;
// - the new ones, looked at here for 2 s, are told to the hub as seen (device mac) and stay full while looked at;
// - the board in front, then the Desk again: they are left, folded under the rule (5);
// - the pick pressed opens again in place, full, between its folded neighbours, its band's fold button; that button
//   folds it back; opened again and Diagram pressed, it is answered (the script reads its `ravenry pick`);
// - a folded call of a session (the permission) pressed: open and its chat beside it, on Chat, in one press.
// Pictures: the Desk with 2 new and 3 folded, the pick opened again, at 1440 wide, dark.

import AppKit

extension SelfTestBoard {
    func screenSeen() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        let d = board.desk, hub = board.hub
        let note = { (s: String) in try? s.write(toFile: self.out + ".seen", atomically: true, encoding: .utf8) }
        let open = { (k: String, title: String?) in hub.state?.checkpoints.first { ($0["state"] as? String) == "open" && $0["kind"] as? String == k && (title == nil || $0["title"] as? String == title) } }
        let pq = "Which chord readout?", aq = "A chord it cannot name: what should the readout show?"
        check("seen_five_calls_at_hub", wait(30) { open("permission", nil) != nil && open("pick", pq) != nil && open("ask", aq) != nil && open("approve", nil) != nil && (hub.state?.checkpoints.filter { ($0["state"] as? String) == "open" }.count ?? 0) == 5 },
              hub.state?.checkpoints.map { "\($0["kind"] ?? "")" }.joined(separator: " ") ?? "no state")
        let perm = open("permission", nil)?["id"] as? String ?? "-", pick = open("pick", pq)?["id"] as? String ?? "-", ask = open("ask", aq)?["id"] as? String ?? "-"
        let fresh = (hub.state?.checkpoints ?? []).filter { ($0["state"] as? String) == "open" }.compactMap { $0["id"] as? String }.filter { ![perm, pick, ask].contains($0) }
        let seen = { (hub.state?.raw["deskSeen"] as? [String: Any]) ?? [:] }
        check("seen_three_seen_on_the_phone", [perm, pick, ask].allSatisfy { seen()["cp:\($0)"] != nil }, "\(seen().keys.sorted())")
        board.showDesk(why: "test seen")
        d.pinned = nil
        d.select(session: nil)
        d.show(project: nil)
        size(1440, 1640)
        settle(0.8)

        // Seen on the phone: folded here, under the rule, the newest first; the new ones full on top.
        let folded = { (id: String) in d.rows["folded:call:\(id)"] != nil && d.rows["call:\(id)"] == nil }
        check("seen_phone_seen_fold_on_mac", wait(10) { [perm, pick, ask].allSatisfy(folded) }, d.rows.keys.filter { $0.contains("call:") }.sorted().joined(separator: " "))
        check("seen_rule_words", d.seenRuleLabel == "\(t("desk.seenWaiting")) · 3", d.seenRuleLabel ?? "no rule")
        let order = d.callOrder.map(\.key)
        check("seen_new_on_top_folded_newest_first", order.count == 5 && Set(order.prefix(2)) == Set(fresh.map { "call:\($0)" }) && Array(order.suffix(3)) == ["call:\(ask)", "call:\(pick)", "call:\(perm)"], order.joined(separator: " "))
        check("seen_new_full", fresh.allSatisfy { d.rows["call:\($0)"] != nil })
        // Two lines: its band's words over its question; the pick's strip, B on blue.
        if let r = d.rows["folded:call:\(perm)"] {
            let words = textFields(r).map(\.stringValue)
            check("seen_folded_perm_lines", words.contains("Claude Code asks") && words.contains("chord-lab") && words.contains("Write probe text to probe.txt") && words.contains { $0.hasPrefix("waiting ") }, words.joined(separator: " | "))
            check("seen_folded_row_height", r.frame.height >= 52 && r.frame.height <= 72, "\(r.frame.height)")
        }
        if let r = d.rows["folded:call:\(ask)"] {
            let q = textFields(r).first { $0.stringValue == aq }
            check("seen_folded_ask_whole_line_cut_at_end", q != nil && q!.maximumNumberOfLines == 1 && q!.lineBreakMode == .byTruncatingTail, textFields(r).map(\.stringValue).joined(separator: " | "))
        }
        let tags = (0..<3).compactMap { d.seenStripTags["\(pick):\($0)"] }
        check("seen_folded_pick_strip_b_blue", tags.map(\.0) == ["A", "B", "C"] && tags.map(\.1) == [false, true, false], "\(tags)")
        // The counts count them still.
        if let st = hub.state { check("seen_counts_still_five", d.shownCalls(st, nil) == 5 && findLabel(d) { $0 == t("desk.callsWait", ["n": "5"]) }, "\(d.shownCalls(st, nil))") }
        d.main.contentView.scroll(to: .zero)
        d.main.reflectScrolledClipView(d.main.contentView)
        deskShot("mac-desk-seen.png")

        // The new ones looked at here: told to the hub as seen from the Mac, full while looked at.
        check("seen_mac_tells_the_hub", wait(8) { fresh.allSatisfy { id in hub.seenSaid.contains { $0["key"] as? String == "cp:\(id)" && $0["device"] as? String == "mac" } } }, "\(hub.seenSaid)")
        check("seen_mac_hub_has_them", wait(5) { fresh.allSatisfy { seen()["cp:\($0)"] != nil } })
        settle(0.6)
        check("seen_looked_at_stays_full", fresh.allSatisfy { d.rows["call:\($0)"] != nil })
        // Opened (pressed) and moved on from, the hub's states held still (0.1.126: "opened need you cards don't collapse
        // anymore"): another one selected, it folds in that draw; the panel closed, the other folds too.
        if fresh.count == 2 {
            d.pinned = hub.state
            d.rows["call:\(fresh[0])"]?.press()
            settle(0.5)
            let stillFull = d.rows["call:\(fresh[0])"] != nil
            d.rows["call:\(fresh[1])"]?.press()
            check("seen_opened_folds_when_another_is_selected", stillFull && folded(fresh[0]) && d.rows["call:\(fresh[1])"] != nil,
                  "full while selected \(stillFull); \(d.log.suffix(4).joined(separator: " | "))")
            settle(0.3)
            _ = d.escape()
            check("seen_opened_folds_when_the_panel_closes", folded(fresh[1]), d.log.suffix(3).joined(separator: " | "))
            d.pinned = nil
            settle(0.5)
        }
        // The board in front, then the Desk: left, folded.
        board.hideDesk(why: "test seen leave")
        settle(0.8)
        board.showDesk(why: "test seen back")
        settle(0.8)
        check("seen_left_folds", wait(5) { fresh.allSatisfy(folded) && d.seenRuleLabel == "\(t("desk.seenWaiting")) · 5" }, d.seenRuleLabel ?? "no rule")
        if let st = hub.state { check("seen_counts_still_five_all_folded", d.shownCalls(st, nil) == 5) }

        // Opened again in place.
        if let r = d.rows["folded:call:\(pick)"] { click(r) }
        // A call of no session (the pick, from a quiet project's pane): it only opens, no chat beside it.
        check("seen_pressed_opens_in_place", wait(5) { d.rows["call:\(pick)"] != nil && d.rows["fold:call:\(pick)"] != nil } && d.selectedSession == nil, "session \(d.selectedSession ?? "none")")
        let o2 = d.callOrder.map(\.key)
        if let i = o2.firstIndex(of: "call:\(pick)") { check("seen_opened_between_neighbours", i > 0 && i < o2.count - 1 && o2[i - 1] == "call:\(ask)" && o2[i + 1] == "call:\(perm)", o2.joined(separator: " ")) }
        if let r = d.rows["call:\(pick)"], let doc = d.main.documentView {
            let f = r.convert(r.bounds, to: doc)
            d.main.contentView.scroll(to: NSPoint(x: 0, y: max(0, f.minY - 120)))
            d.main.reflectScrolledClipView(d.main.contentView)
        }
        settle(0.5)
        deskShot("mac-opened-again.png")
        // Its band's button folds it back.
        if let b = d.rows["fold:call:\(pick)"] { b.press() }
        check("seen_fold_button_folds_back", wait(5) { folded(pick) })
        // Opened again and answered: Diagram.
        if let r = d.rows["folded:call:\(pick)"] { r.press() }
        _ = wait(5) { d.buttons["call:\(pick):pick:1"] != nil }
        if let b = d.buttons["call:\(pick):pick:1"] { pressDesk(b) }
        check("seen_answered_from_opened_again", wait(15) { open("pick", pq) == nil })
        check("seen_answered_goes_rule_follows", wait(5) { d.seenRuleLabel == "\(t("desk.seenWaiting")) · 4" }, d.seenRuleLabel ?? "no rule")
        // A folded call of a session (the permission, chord-lab's worker's): one press opens it and its chat beside it, on
        // Chat, in the same build (2026-12-02: "tapping a collapsed card should already open the working/chat part").
        let pcp = open("permission", nil)
        let permChat = (pcp?["projectId"] as? String).flatMap { p in (pcp?["surfaceId"] as? String).map { "\(p)/\($0)" } }
        let wasFolded = folded(perm)
        let b0 = d.updates.filter(\.built).count
        if let r = d.rows["folded:call:\(perm)"] { click(r) }
        // Its session's chat when the Desk lists the session, else (a worker the Desk draws as its piece of work) that
        // work's panel, as a press on the opened card opens.
        let permWork = pcp?["workId"] as? String
        let listed = permChat.flatMap { k in hub.state?.deskSessions.first { $0.key == k } } != nil
        let both = wait(5) {
            d.rows["call:\(perm)"] != nil && d.detail?.window != nil
                && (listed ? d.selectedSession == permChat && d.chat?.key == permChat && d.panelTab == .chat : permWork != nil && d.selected == permWork)
        }
        check("seen_folded_session_call_opens_its_chat", wasFolded && both, "folded before \(wasFolded), its chat \(permChat ?? "none") listed \(listed), its work \(permWork ?? "none"); selected session \(d.selectedSession ?? "none"), work \(d.selected ?? "none"), tab chat \(d.panelTab == .chat), builds \(d.updates.filter(\.built).count - b0)")
        deskShot("mac-folded-opens-chat.png")
        note("done")
    }
}
