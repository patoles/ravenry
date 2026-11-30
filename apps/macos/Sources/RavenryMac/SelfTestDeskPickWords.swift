// --screen desk (SelfTestDesk.swift): a pick answered in words on the Desk, end to end. A real `ravenry pick`
// against this test's daemon (desk-fixture.mjs deskPickWords) waits for the person:
//
// - its call on the Desk has the ask card's own box under its pictures ("Or say it in words");
// - words typed there and sent (its arrow) go back on the ask's route, as its free text: the call leaves Your
//   calls, and the waiting `ravenry pick` prints the words and exits 0, as an ask's answer comes back.

import AppKit

extension SelfTestBoard {
    func deskPickWords(_ d: DeskView, _ hub: HubClient) {
        board.showDesk(why: "test pick in words")
        d.pinned = nil
        d.select(session: nil)
        d.show(project: nil)
        settle(0.5)
        let q = "Which header reads best on the Desk?"
        let words = "Neither: keep the old header, only darker, and the title one size up"
        let started = ask(["do": "pick-words"])
        let call = { hub.state?.checkpoints.first { ($0["state"] as? String) == "open" && $0["kind"] as? String == "pick" && $0["title"] as? String == q } }
        check("desk_pick_words_waits", started?["pid"] != nil && wait(20) { call() != nil }, SelfTestBoard.lastAnswer)
        let cid = call()?["id"] as? String ?? "-"
        check("desk_pick_words_card_has_the_ask_box", wait(8) { d.rows["call:\(cid)"] != nil && d.fields[cid] is DeskSayField }
              && d.fields[cid]?.placeholderString == t("pdesk.sayInWords") && d.sendButtons[cid] != nil && d.buttons["call:\(cid):pick:0"] != nil && d.buttons["call:\(cid):pick:1"] != nil,
              "row \(d.rows["call:\(cid)"] != nil) field \(d.fields[cid]?.placeholderString ?? "none")")
        _ = wait(6) { d.tiles["call:\(cid):0"]?.image != nil && d.tiles["call:\(cid):1"]?.image != nil }
        deskSayType(d, key: cid, words)
        check("desk_pick_words_typed", d.fields[cid]?.stringValue == words && d.sendButtons[cid]?.has == true, d.fields[cid]?.stringValue ?? "none")
        if let r = d.rows["call:\(cid)"] { r.scrollToVisible(r.bounds) }
        settle(0.3)
        deskShot("desk-14-pick-in-words.png")
        let n0 = d.log.count
        if let s = d.sendButtons[cid] { pressDesk(s) }
        check("desk_pick_words_sent_as_text", wait(10) { d.log.dropFirst(n0).contains("answer \(cid): \(words)") && d.log.dropFirst(n0).contains("answered \(cid)") }, d.log.suffix(3).joined(separator: " | "))
        check("desk_pick_words_call_leaves", wait(10) { call() == nil && d.rows["call:\(cid)"] == nil })
        let out = ask(["do": "pick-words-out"], timeout: 40)
        let printed = out?["out"] as? String ?? ""
        check("desk_pick_words_cli_prints_them", (out?["code"] as? NSNumber)?.intValue == 0 && printed.hasSuffix("\(words)\n") && printed.split(separator: "\n").last.map(String.init) == words,SelfTestBoard.lastAnswer)
        // Its card answered, in Waiting for you: the words large, as an ask's own words; never "You picked".
        func cards(_ v: NSView) -> [CheckpointCard] { ((v as? CheckpointCard).map { [$0] } ?? []) + v.subviews.flatMap(cards) }
        let after = { self.window.contentView.map(cards)?.first { $0.id == cid && !$0.isHiddenOrHasHiddenAncestor } }
        check("desk_pick_words_card_answered_says_them", wait(8) { after().map { c in self.findLabel(c) { $0 == words } && self.findLabel(c) { $0 == "Answered" } && !self.findLabel(c) { $0.hasPrefix("You picked") } } ?? false },
              after().map { textFields($0).map(\.stringValue).joined(separator: " | ") } ?? "no card for \(cid)")
        settle(0.3)
        deskShot("desk-14-pick-in-words-sent.png", toasts: true)
    }
}
