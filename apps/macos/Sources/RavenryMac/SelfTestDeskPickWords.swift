// --screen desk (SelfTestDesk.swift): a pick answered in words on the Desk, end to end. A real `ravenry pick`
// against this test's daemon (desk-fixture.mjs deskPickWords) waits for the person:
//
// - its call on the Desk has the ask card's own box under its pictures ("Or say it in words");
// - words typed there and sent (its arrow) go back on the ask's route, as its free text: the call leaves Your
//   calls, and the waiting `ravenry pick` prints the words and exits 0, as an ask's answer comes back;
// - again side by side (the Picker): nothing picked, its field says "Or answer in your own words", words typed make
//   Send answer in words, on the same route; the waiting `ravenry pick` prints them.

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
        let pickerWords = "The light one, but with the band a little thinner"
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
        sweepLeast(d, "pick_answered")

        // Side by side (the Picker), nothing picked: its field answers in words on the same route.
        let again = ask(["do": "pick-words"])
        check("desk_picker_words_waits", again?["pid"] != nil && wait(20) { call() != nil }, SelfTestBoard.lastAnswer)
        let pid = call()?["id"] as? String ?? "-"
        // At the window's least width, Waiting for you over the Desk with the pick's card: nothing cut.
        _ = wait(6) { d.rows["call:\(pid)"] != nil }
        settle(0.5)
        sweepLeast(d, "pick_open")
        board.openPickerFromDesk(pid, at: nil, why: "test picker words")
        let pk = board.picker
        check("desk_picker_words_open", wait(6) { pk.id == pid && pk.buttons["send"] != nil && pk.images.count == 2 && pk.images.allSatisfy { $0.image != nil } })
        check("desk_picker_words_field_says_it", pk.extra.accessibilityLabel() == t("checkpoint.ownWords") && pk.buttons["send"]?.title == t("pick.pickFirst") && pk.buttons["send"]?.isEnabled == false,
              "\(pk.extra.accessibilityLabel() ?? "none") send \(pk.buttons["send"]?.title ?? "none")")
        window.makeFirstResponder(pk.extra)
        (pk.extra.currentEditor() as? NSTextView)?.insertText(pickerWords, replacementRange: NSRange(location: 0, length: 0))
        settle(0.3)
        check("desk_picker_words_send_in_words", pk.extra.stringValue == pickerWords && pk.picked == nil && pk.buttons["send"]?.title == t("checkpoint.send") && pk.buttons["send"]?.isEnabled == true,
              "\(pk.extra.stringValue) send \(pk.buttons["send"]?.title ?? "none") \(pk.buttons["send"]?.isEnabled ?? false), keyboard in \(window.firstResponder.map { "\(type(of: $0))" } ?? "none")")
        deskShot("desk-14-picker-in-words.png")
        if let s = pk.buttons["send"] { s.performClick(nil) }
        check("desk_picker_words_call_leaves", wait(10) { call() == nil }, SelfTestBoard.lastAnswer)
        let out2 = ask(["do": "pick-words-out"], timeout: 40)
        let printed2 = out2?["out"] as? String ?? ""
        check("desk_picker_words_cli_prints_them", (out2?["code"] as? NSNumber)?.intValue == 0 && printed2.split(separator: "\n").last.map(String.init) == pickerWords, SelfTestBoard.lastAnswer)
        board.showDesk(why: "test picker words done")
        settle(0.4)
    }

    /// At the window's least width: no label cut on the Desk or the panel over it (SelfTestDeskProofWords.swift
    /// cutLabels), the panel's picture; then 1440 again.
    private func sweepLeast(_ d: DeskView, _ name: String) {
        size(window.contentMinSize.width, 900)
        settle(0.6)
        window.contentView?.layoutSubtreeIfNeeded()
        let panelShown = !board.panel.isHiddenOrHasHiddenAncestor && board.panel.window != nil
        let cut = cutLabels(d) + (panelShown ? cutLabels(board.panel) : [])
        check("desk_no_label_cut_\(name)_least", cut.isEmpty, "panel \(panelShown): \(cut.count) cut: " + cut.joined(separator: "; "))
        deskShot("desk-16-least-\(name).png", toasts: true)
        size(1440, 900)
        settle(0.4)
    }
}
