// --screen desk (SelfTestDesk.swift): a pick answered in words on the Desk, end to end. A real `ravenry pick`
// against this test's daemon (desk-fixture.mjs deskPickWords) waits for the person:
//
// - its call on the Desk has the ask card's own box under its pictures ("Or say it in words");
// - words typed there and sent (its arrow) go back on the ask's route, as its free text: the call leaves Your
//   calls, and the waiting `ravenry pick` prints the words and exits 0, as an ask's answer comes back;
// - again side by side (the Picker): nothing picked, its field says "Something else? Type it here", words typed make
//   Send answer in words, on the same route; the waiting `ravenry pick` prints them;
// - typed as a person types (key presses to the window), through the Picker, the board and the hub's state drawn
//   again and the panes' output, the keyboard never leaves the field, not even for an instant (pickerTypeKept);
// - a third time, Return in the field sends the words, and the waiting `ravenry pick` prints them.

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
              && d.fields[cid]?.placeholderString == "Something else? Type it here" && d.sendButtons[cid] != nil && d.buttons["call:\(cid):pick:0"] != nil && d.buttons["call:\(cid):pick:1"] != nil,
              "row \(d.rows["call:\(cid)"] != nil) field \(d.fields[cid]?.placeholderString ?? "none")")
        _ = wait(6) { d.tiles["call:\(cid):0"]?.image != nil && d.tiles["call:\(cid):1"]?.image != nil }
        let boxNow = { d.fields[cid]?.superview as? Box }
        var off = ownWordsLook(boxNow(), d.sendButtons[cid], typing: false, words: false)
        check("desk_pick_words_box_is_seen", off.isEmpty, off.joined(separator: ", "))
        if let r = d.rows["call:\(cid)"] { r.scrollToVisible(r.bounds) }
        for (name, ap) in [("dark", NSAppearance.Name.darkAqua), ("light", .aqua)] {
            window.appearance = NSAppearance(named: ap)
            settle(0.4)
            off = ownWordsLook(boxNow(), d.sendButtons[cid], typing: false, words: false)
            check("desk_pick_words_box_is_seen_\(name)", off.isEmpty, off.joined(separator: ", "))
            if let r = d.rows["call:\(cid)"] { accShot(r, "own-words-pick-\(name).png") }
        }
        window.appearance = nil
        deskSayType(d, key: cid, words)
        off = ownWordsLook(boxNow(), d.sendButtons[cid], typing: true, words: true)
        check("desk_pick_words_box_while_typed_in", off.isEmpty, off.joined(separator: ", "))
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
        check("desk_picker_words_field_says_it", pk.extra.accessibilityLabel() == "Something else? Type it here" && pk.buttons["send"]?.title == t("pick.pickFirst") && pk.buttons["send"]?.isEnabled == false,
              "\(pk.extra.accessibilityLabel() ?? "none") send \(pk.buttons["send"]?.title ?? "none")")
        // Its foot laid out at the page's width first.
        check("desk_picker_words_field_has_its_room", wait(4) { self.window.contentView?.layoutSubtreeIfNeeded(); return pk.extra.bounds.width > 200 }, "\(Int(pk.extra.bounds.width)) of \(Int(pk.bounds.width))")
        off = ownWordsLook(pk.extra.superview as? Box, nil, typing: window.firstResponder === pk.extra.currentEditor() && pk.extra.currentEditor() != nil, words: false)
        check("desk_picker_words_box_is_seen", off.isEmpty, off.joined(separator: ", "))
        // Typed as a person types (key presses to the window), the Picker, the board and the hub's state drawn again
        // between them, the panes' output going on: the keyboard stays in the field, caret after the last letter.
        let kept = pickerTypeKept(pk, pickerWords)
        check("desk_picker_words_keeps_keyboard", kept.ok, kept.detail)
        check("desk_picker_words_send_in_words", pk.extra.stringValue == pickerWords && pk.picked == nil && pk.buttons["send"]?.title == t("checkpoint.send") && pk.buttons["send"]?.isEnabled == true,
              "\(pk.extra.stringValue) send \(pk.buttons["send"]?.title ?? "none") \(pk.buttons["send"]?.isEnabled ?? false), keyboard in \(window.firstResponder.map { "\(type(of: $0))" } ?? "none")")
        deskShot("desk-14-picker-in-words.png")
        if let s = pk.buttons["send"] { s.performClick(nil) }
        check("desk_picker_words_call_leaves", wait(10) { call() == nil }, SelfTestBoard.lastAnswer)
        let out2 = ask(["do": "pick-words-out"], timeout: 40)
        let printed2 = out2?["out"] as? String ?? ""
        check("desk_picker_words_cli_prints_them", (out2?["code"] as? NSNumber)?.intValue == 0 && printed2.split(separator: "\n").last.map(String.init) == pickerWords, SelfTestBoard.lastAnswer)

        // Again side by side, the words typed as a person types and Return in the field: they go back the same way.
        let third = ask(["do": "pick-words"])
        check("desk_picker_return_waits", third?["pid"] != nil && wait(20) { call() != nil }, SelfTestBoard.lastAnswer)
        let rid = call()?["id"] as? String ?? "-"
        board.openPickerFromDesk(rid, at: nil, why: "test picker return")
        _ = wait(6) { pk.id == rid && pk.buttons["send"] != nil && pk.images.count == 2 }
        let returnWords = "Neither yet: try the dark one with a thinner band"
        let kept2 = pickerTypeKept(pk, returnWords)
        check("desk_picker_return_keeps_keyboard", kept2.ok, kept2.detail)
        pickerReturn(pk)
        check("desk_picker_return_sends", wait(10) { call() == nil }, "\(SelfTestBoard.lastAnswer) field \"\(pk.extra.stringValue)\" busy \(pk.busy) error \(pk.error ?? "none")")
        let out3 = ask(["do": "pick-words-out"], timeout: 40)
        let printed3 = out3?["out"] as? String ?? ""
        check("desk_picker_return_cli_prints_them", (out3?["code"] as? NSNumber)?.intValue == 0 && printed3.split(separator: "\n").last.map(String.init) == returnWords, SelfTestBoard.lastAnswer)
        board.showDesk(why: "test picker words done")
        settle(0.4)
    }

    /// The Picker's field, nothing picked, typed in as a person types: each letter a key press to the window (it goes
    /// where the keyboard is), and halfway the Picker drawn again (a picture, a pick's state), the board drawn again and
    /// the hub's state read again, then 1.5 s of whatever else goes on (panes' output, the hub's polls, the sidebar).
    /// ok: the keyboard was in the field the whole time (every move said, with what moved it), the words whole, the
    /// caret after them.
    ///
    /// The keyboard left the field once in 21 runs (2026-12-04, 0.1.130, a loaded Mac): after the first letter AppKit hid
    /// the field's placeholder at its next layout and, finding the field's editor under a hidden view, gave the keyboard
    /// to the window (NSView _setHidden:setNeedsDisplay: makes the window's next key view first responder when the
    /// first responder isHiddenOrHasHiddenAncestor). So the Picker or a view over the field was hidden while it was
    /// typed in. Where it stood is said: as typing starts and at the first move, which view over the field was hidden,
    /// what the board had in front and its last steps.
    func pickerTypeKept(_ pk: PickerView, _ words: String) -> (ok: Bool, detail: String) {
        let standing = { () -> String in
            var hidden: [String] = []
            var c: NSView? = pk.extra
            while let v = c { if v.isHidden { hidden.append("\(Swift.type(of: v))") }; c = v.superview }
            return "in the window \(pk.window != nil), hidden over the field [\(hidden.joined(separator: ", "))], front \(self.board.front), board: \(self.board.log.suffix(8).joined(separator: " | "))"
        }
        let shown = pk.window != nil && !pk.extra.isHiddenOrHasHiddenAncestor
        let atStart = standing()
        var atMove: String?
        window.makeFirstResponder(pk.extra)
        let inField = { () -> Bool in
            guard let ed = self.window.firstResponder as? NSTextView, ed.isFieldEditor else { return false }
            return (ed.delegate as? NSTextField) === pk.extra
        }
        var moves: [String] = []
        let watch = window.observe(\.firstResponder, options: [.new]) { w, _ in
            // Any responder but the field's, even for an instant (the window, the Picker, a terminal), is a move.
            guard !inField() else { return }
            let who = w.firstResponder.map { "\(Swift.type(of: $0))" } ?? "none"
            let from = Thread.callStackSymbols.dropFirst(3).prefix(14).map { $0.split(separator: " ", omittingEmptySubsequences: true).dropFirst(3).prefix(1).joined() }
            moves.append("\(who) by " + from.joined(separator: " < "))
            if atMove == nil { atMove = standing() }
            FileHandle.standardError.write(Data("picker keyboard moved to \(who):\n\(Thread.callStackSymbols.prefix(24).joined(separator: "\n"))\n".utf8))
        }
        defer { watch.invalidate() }
        let chars = Array(words), half = chars.count / 2
        var outAt: [Int] = []
        for (i, ch) in chars.enumerated() {
            if i == half {
                pk.draw()
                board.render(force: true)
                pk.refresh(board.hub.state)
                settle(1.5)
            }
            let s = String(ch)
            if let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                        context: nil, characters: s, charactersIgnoringModifiers: s, isARepeat: false, keyCode: 0) { window.sendEvent(e) }
            if !inField() { outAt.append(i) }
            settle(0.02)
        }
        settle(0.3)
        let ed = window.firstResponder as? NSTextView
        let caret = ed?.selectedRange()
        let ok = shown && inField() && moves.isEmpty && outAt.isEmpty && pk.extra.stringValue == words && caret == NSRange(location: (words as NSString).length, length: 0)
        return (ok, "text \"\(pk.extra.stringValue)\", keyboard in \(window.firstResponder.map { "\(Swift.type(of: $0))" } ?? "none") (the field's: \(inField())), caret \(caret.map { NSStringFromRange($0) } ?? "none"), "
                + "out of the field at letters \(outAt.prefix(6)), moves \(moves.count): " + moves.prefix(3).joined(separator: " || ")
                + (ok ? "" : "; the Picker shown as typing started: \(shown), there: \(atStart)" + (atMove.map { "; at the first move: \($0)" } ?? "")))
    }

    /// Return pressed in the Picker's field, as the keyboard gives it to the window.
    func pickerReturn(_ pk: PickerView) {
        if let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                    context: nil, characters: "\r", charactersIgnoringModifiers: "\r", isARepeat: false, keyCode: 36) { window.sendEvent(e) }
        settle(0.2)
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
