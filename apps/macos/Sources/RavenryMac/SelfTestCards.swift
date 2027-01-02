// The checkpoint cards' self-test (sidetest.mjs --screen cards): one open
// checkpoint of each kind with the hub's words (cards-fixture.mjs, read
// from RAVENRY_MAC_CARDS), each on a session of the demo hub. Each check
// presses the card as the person would (a number key, a button, typing in
// its field) and reads the answer the window posted (its body; a secret
// only as its length). The demo hub does not hold these checkpoints, so
// each answer comes back refused and the card says so.

import AppKit

extension SelfTestBoard {
    /// A long answer as pasted (sidetest.mjs LONG_ANSWER, the same words): 20,000 characters in lines, a blank line and
    /// a list among them, accents and curly quotes; its line breaks go with it (2026-12-06).
    static let longAnswer: String = {
        let lines = ["Keep the bow, but rounder; caf\u{E9} rules apply, \u{201C}less contrast\u{201D}.", "", "- the keel deeper", "- the mast 2 cm shorter"]
        var s = "Long answer:\n"
        var i = 0
        while s.count < 20000 { s += lines[i % lines.count] + "\n"; i += 1 }
        s = String(s.prefix(20000))
        if s.hasSuffix(" ") || s.hasSuffix("\n") { s = String(s.dropLast()) + "x" }
        return s
    }()
    private var card: CheckpointCard? { board.panel.shownCard }
    private func lastAnswer(after n: Int) -> [String: Any]? {
        board.hub.sentBodies.dropFirst(n).last { $0.path == "/api/checkpoints/answer" }?.body
    }
    private func answered(_ n: Int) -> Bool { wait(4) { self.lastAnswer(after: n) != nil } && wait(4) { self.card?.buttons.values.allSatisfy { $0.isEnabled } ?? true } }
    private func json(_ d: [String: Any]?) -> String {
        guard let d, let j = try? JSONSerialization.data(withJSONObject: d, options: [.sortedKeys]) else { return "nil" }
        return String(decoding: j, as: UTF8.self)
    }
    private func keyDown(_ v: NSView, _ chars: String, code: UInt16 = 0, mods: NSEvent.ModifierFlags = []) {
        // A field already being typed in keeps its edit (focusing it again would end it).
        if (v as? NSTextField)?.currentEditor() == nil { window.makeFirstResponder(v) }
        if let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: mods, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                    context: nil, characters: chars, charactersIgnoringModifiers: chars, isARepeat: false, keyCode: code) { window.sendEvent(e) }
        settle(0.2)
    }
    private func type(_ f: NSTextField, _ s: String) {
        if f.currentEditor() == nil { window.makeFirstResponder(f) }
        f.currentEditor()?.insertText(s)
        settle(0.1)
    }

    /// The card's pictures at 1280 (docked) and 900 (over the terminal), dark and light.
    private func cardPictures(_ name: String, _ key: String) {
        for (w, h) in [(CGFloat(1280), CGFloat(820)), (900, 760)] {
            size(w, h)
            board.pickSession(key, why: "test")
            for dark in [true, false] {
                NSApp.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
                settle(0.3)
                board.render(force: true)
                settle(0.4)
                picture("native-\(name)-\(Int(w))-\(dark ? "dark" : "light").png")
                let sq = squeezed(window.contentView!)
                check("\(name)_no_squeezed_text_\(Int(w))_\(dark ? "dark" : "light")", sq.isEmpty, sq.prefix(4).joined(separator: " | "))
                if w == 1280 && dark { wellSweep(window.contentView!, name, min: 0) }
            }
        }
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1280, 820)
        board.pickSession(key, why: "test")
        settle(0.3)
    }

    func screenCards() {
        guard let fx = ProcessInfo.processInfo.environment["RAVENRY_MAC_CARDS"], let d = try? Data(contentsOf: URL(fileURLWithPath: fx)),
              let cps = try? JSONSerialization.jsonObject(with: d) as? [[String: Any]] else { check("cards_fixture", false, "no RAVENRY_MAC_CARDS"); return }
        board.hub.testCheckpoints = cps
        settle(0.5)
        let keyOf = { (kind: String) -> String in
            let c = cps.first { $0["kind"] as? String == kind } ?? [:]
            return "\(c["projectId"] as? String ?? "")/\(c["surfaceId"] as? String ?? "")"
        }

        // Ask: one answer per line with its number key, or your own words.
        board.pickSession(keyOf("ask"), why: "test")
        check("ask_card_shown", wait(4) { self.card?.kind == "ask" }, board.panel.key)
        check("ask_checked_decisions", card?.checked != nil && card.map { self.shows($0, "Checked your decisions first") && self.shows($0, "\"Test on the pond before the bath\" today") && self.shows($0, "\"The hull stays level on every slope under 10...\"") } ?? false,
              card.map { texts($0).joined(separator: " | ") } ?? "")
        check("ask_options_with_keys", card?.opts.count == 3 && card?.opts["2"]?.text == "Keep it level", card?.opts.keys.sorted().joined(separator: ",") ?? "")
        // A11Y-005: the card is one labelled group for VoiceOver (its heading and what it asks), each answer a labelled button.
        let axl = card?.accessibilityLabel() ?? ""
        let asked = axl.components(separatedBy: ": ").dropFirst().joined(separator: ": ")
        check("ask_card_labelled", card?.isAccessibilityElement() == true && card?.accessibilityRole() == .group && !asked.isEmpty && card.map { self.shows($0, asked) } == true
              && (card?.opts.values.allSatisfy { $0.isAccessibilityElement() && $0.accessibilityRole() == .button && $0.accessibilityLabel() == $0.text } ?? false), axl)
        var n = board.hub.sentBodies.count
        if let c = card { keyDown(c, "2") }
        check("ask_number_key_answers", answered(n) && (lastAnswer(after: n)?["choice"] as? Int) == 1 && lastAnswer(after: n)?["by"] as? String == "desktop", json(lastAnswer(after: n)))
        // The demo board refuses it (no such checkpoint, or not a person's: run from inside a pane): either way the card says so.
        check("ask_refused_answer_said", wait(4) { self.card.map { self.shows($0, "did not take the answer") || self.shows($0, "Answers only work from the Ravenry app") } ?? false })
        // From here a real checkpoint (SelfTestCardsReal.swift): the hub takes it and the agent gets it.
        useCard("ask", real: 0)
        n = board.hub.sentBodies.count
        card?.opts["3"]?.press()
        check("ask_option_click_answers", answered(n) && (lastAnswer(after: n)?["choice"] as? Int) == 2, json(lastAnswer(after: n)))
        check("ask_option_click_posted", landed(after: n, "ask"), "the hub answered \(lastStatus("/api/checkpoints/answer") ?? 0) for \(cardId("ask"))")
        n = board.hub.sentBodies.count
        if let c = card { keyDown(c, "7") }
        settle(0.3)
        check("ask_key_past_options_ignored", lastAnswer(after: n) == nil)
        n = board.hub.sentBodies.count
        if let c = card { keyDown(c, "1", mods: .command) }
        check("ask_cmd_number_not_an_answer", lastAnswer(after: n) == nil, "panel on \(board.panel.key)")
        // Cmd+1 is the tab key: the first tab came to the front (the session is a tab too), so the question is picked again.
        useCard("ask", real: 1)
        board.pickSession(keyOf("ask"), why: "test")
        _ = wait(4) { self.card?.kind == "ask" && self.card?.sendField != nil }
        if let f = card?.sendField {
            let off = ownWordsLook(f, nil, typing: f.field.currentEditor() != nil, words: false)
            check("ask_own_words_box_is_seen", off.isEmpty && ["Something else? Type it here", "Type your answer"].contains(f.field.accessibilityLabel() ?? ""), off.joined(separator: ", ") + " " + (f.field.accessibilityLabel() ?? ""))
        }
        // A11Y-007: the answer being typed in the card stays through a new state from the hub: the
        // card's session gets a question of its own (arrival 1, the demo board's paper-boat Stop), the
        // board's state moves on, and the field keeps its text, the keyboard and the selection.
        if let f = card?.sendField {
            type(f.field, "Tilt it, but only half the slope")
            let ed = window.firstResponder as? NSTextView
            ed?.setSelectedRange(NSRange(location: 8, length: 3))
            let cardBefore = card, gen0 = board.hub.hubRaw?["generatedAt"] as? String ?? ""
            let inYou0 = board.hub.state?.sidebar(has: keyOf("ask"), in: "you") ?? false
            let arrived = arrival(1) && wait(30) { self.board.hub.state?.sidebar(has: keyOf("ask"), in: "you") ?? false }
            settle(1.5)
            let gen1 = board.hub.hubRaw?["generatedAt"] as? String ?? ""
            let ed2 = window.firstResponder as? NSTextView
            check("a11y_card_typed_kept_through_hub_state", arrived && !inYou0 && gen1 != gen0 && card === cardBefore && f.field.stringValue == "Tilt it, but only half the slope"
                  && ed2 != nil && ed2 === ed && ed2?.isDescendant(of: f) == true && ed2?.selectedRange() == NSRange(location: 8, length: 3),
                  "arrived \(arrived) (needs you before: \(inYou0)), state \(gen0) -> \(gen1), same card \(card === cardBefore), text \"\(f.field.stringValue)\", keyboard \(ed2?.className ?? "none") in the field \(ed2?.isDescendant(of: f) == true), selection \(ed2.map { NSStringFromRange($0.selectedRange()) } ?? "none")")
        }
        if let f = card?.sendField { if f.field.stringValue.isEmpty { type(f.field, "Tilt it, but only half the slope") }; f.send() }
        check("ask_own_words_sent", answered(n) && lastAnswer(after: n)?["text"] as? String == "Tilt it, but only half the slope", json(lastAnswer(after: n)))
        check("ask_own_words_posted", landed(after: n, "ask"), "the hub answered \(lastStatus("/api/checkpoints/answer") ?? 0) for \(cardId("ask"))")
        // A long text pasted whole as the answer (2026-12-06: the card cut its words at 4,096 characters). First past
        // what a card takes (200 KB): why under its box, the words kept, nothing posted. Then 20,000 characters put in
        // its field at once, as a paste lands, and sent go whole; the agent prints them whole (sidetest.mjs
        // cards_agent_ask_got_long_words).
        useCard("ask", real: 2)
        board.pickSession(keyOf("ask"), why: "test")
        _ = wait(4) { self.card?.kind == "ask" && self.card?.sendField != nil }
        n = board.hub.sentBodies.count
        let tooLong = String(repeating: SelfTestBoard.longAnswer + " ", count: 11)
        if let f = card?.sendField { f.field.stringValue = ""; type(f.field, tooLong); f.send() }
        let said = { self.card.map { self.texts($0).first { $0.hasPrefix("Not sent: this is") } } ?? nil }
        check("ask_too_long_said_not_sent", wait(3) { said()?.hasSuffix("and a card takes 200 KB at most. Your words are still in the box.") == true } && lastAnswer(after: n) == nil
              && card?.sendField?.field.stringValue.count == tooLong.count, "\(said() ?? "nothing said"); posted \(lastAnswer(after: n) != nil); box \(card?.sendField?.field.stringValue.count ?? -1) of \(tooLong.count)")
        n = board.hub.sentBodies.count
        // The card's field grows to its most lines (4), not past them (GrowField), its words scrolling inside.
        var fieldH: CGFloat = 0
        if let f = card?.sendField {
            window.makeFirstResponder(nil); f.field.stringValue = ""; type(f.field, SelfTestBoard.longAnswer)
            settle(0.3); window.contentView?.layoutSubtreeIfNeeded(); fieldH = f.frame.height
            f.send()
        }
        check("ask_long_words_field_at_most_four_lines", fieldH <= 4 * 17 + 14 && fieldH > Well.height, "field \(fieldH) pt, one line \(Well.height)")
        let longAnswered = answered(n)
        let sentLong = lastAnswer(after: n)?["text"] as? String
        check("ask_long_words_sent_whole", longAnswered && sentLong == SelfTestBoard.longAnswer, "\(sentLong?.count ?? -1) of \(SelfTestBoard.longAnswer.count) characters, \(sentLong?.components(separatedBy: "\n").count ?? -1) of \(SelfTestBoard.longAnswer.components(separatedBy: "\n").count) lines")
        check("ask_long_words_posted", landed(after: n, "ask"), "the hub answered \(lastStatus("/api/checkpoints/answer") ?? 0) for \(cardId("ask"))")
        useCard("ask", real: nil)
        cardPictures("cards-ask", keyOf("ask"))

        // Approve: the command, its folder, machine and pane, the warnings, Run, Edit, Refuse.
        board.pickSession(keyOf("approve"), why: "test")
        check("approve_card_shown", wait(4) { self.card?.kind == "approve" })
        check("approve_details", card.map { shows($0, "npm publish --tag beta") && shows($0, "This Mac") && shows($0, "A new one") && shows($0, "NOTES_CHANNEL") && shows($0, "Claude warns:") && shows($0, "Claude says:") } ?? false,
              card.map { texts($0).joined(separator: " | ") } ?? "")
        check("approve_buttons", card.map { $0.buttons["run"] != nil && $0.buttons["edit"] != nil && $0.buttons["refuse"] != nil } ?? false, card?.buttons.keys.sorted().joined(separator: ",") ?? "")
        cardPictures("cards-approve", keyOf("approve"))
        useCard("approve", real: 0)
        n = board.hub.sentBodies.count
        card?.buttons["run"]?.performClick(nil)
        check("approve_run_posts", answered(n) && lastAnswer(after: n)?["approve"] as? Bool == true && lastAnswer(after: n)?["command"] == nil, json(lastAnswer(after: n)))
        // The edited command is refused on the made-up id: the edit stays.
        useCard("approve", real: nil)
        card?.buttons["edit"]?.performClick(nil)
        check("approve_edit_opens_editor", wait(3) { self.card?.editor != nil && self.card?.editor?.string == "npm publish --tag beta" && self.window.firstResponder === self.card?.editor }, "\(String(describing: window.firstResponder))")
        if let e = card?.editor {
            e.setSelectedRange(NSRange(location: e.string.utf16.count, length: 0))
            e.insertText(" --dry-run", replacementRange: e.selectedRange())
            settle(0.2)
        }
        let tinted = card?.editor?.textStorage.map { ts -> Bool in
            var r = NSRange(); let c = ts.attribute(.backgroundColor, at: 23, effectiveRange: &r) as? NSColor
            return c != nil && r.location == 22 && r.length == 10
        } ?? false
        check("approve_edit_tints_change", tinted)
        if let e = card?.editor { e.setSelectedRange(NSRange(location: 0, length: e.string.utf16.count)); e.insertText("git push --force origin main", replacementRange: e.selectedRange()); settle(0.2) }
        check("approve_edit_guess_for_edit", card.map { shows($0, "Ravenry's guess:") } ?? false, card.map { texts($0).filter { $0.contains("guess") || $0.contains("warns") }.joined(separator: "|") } ?? "")
        if let e = card?.editor { e.setSelectedRange(NSRange(location: 0, length: e.string.utf16.count)); e.insertText("npm publish --tag beta --dry-run", replacementRange: e.selectedRange()); settle(0.2) }
        n = board.hub.sentBodies.count
        if let e = card?.editor { keyDown(e, "\r", code: 36, mods: .command) }
        check("approve_cmd_enter_runs_edited", answered(n) && lastAnswer(after: n)?["command"] as? String == "npm publish --tag beta --dry-run" && lastAnswer(after: n)?["approve"] as? Bool == true, json(lastAnswer(after: n)))
        check("approve_edit_kept_after_refusal", card?.editor?.string == "npm publish --tag beta --dry-run")
        cardPictures("cards-edit", keyOf("approve"))
        if let e = card?.editor { keyDown(e, "\u{1b}", code: 53) }
        check("approve_escape_ends_edit", wait(3) { self.card?.editor == nil && self.card?.buttons["edit"] != nil })
        // PANEL-027: the daemon refuses an edited command it cannot run (over its 8 KiB): the card says so in the
        // daemon's words, never that the ravenryd is older (every release takes an edited command), and nothing ran.
        useCard("approve", real: 3)
        card?.buttons["edit"]?.performClick(nil)
        _ = wait(3) { self.card?.editor != nil }
        if let e = card?.editor { e.setSelectedRange(NSRange(location: 0, length: e.string.utf16.count)); e.insertText("echo " + String(repeating: "x", count: 9000), replacementRange: e.selectedRange()); settle(0.2) }
        n = board.hub.sentBodies.count
        if let e = card?.editor { keyDown(e, "\r", code: 36, mods: .command) }
        let refusedWords = { self.card.map { self.texts($0).joined(separator: " | ") } ?? "" }
        check("approve_edited_refused_by_daemon_said", answered(n) && wait(6) { self.lastStatus("/api/checkpoints/answer") == 400 && refusedWords().contains("did not take the answer, so nothing ran: command is 1 to") }
              && !refusedWords().contains("older ravenryd"), "the hub answered \(lastStatus("/api/checkpoints/answer") ?? 0): \(refusedWords())")
        if let e = card?.editor { keyDown(e, "\u{1b}", code: 53) }
        _ = wait(3) { self.card?.editor == nil }
        useCard("approve", real: 1)
        card?.buttons["refuse"]?.performClick(nil)
        check("approve_refuse_asks_why", wait(3) { self.card?.reasonField != nil } && card.map { shows($0, "is told you said no") } ?? false)
        n = board.hub.sentBodies.count
        if let f = card?.reasonField { type(f.field, "Wait for the release notes"); f.send() }
        check("approve_refuse_with_reason", answered(n) && lastAnswer(after: n)?["decline"] as? Bool == true && lastAnswer(after: n)?["reason"] as? String == "Wait for the release notes", json(lastAnswer(after: n)))
        check("approve_refuse_posted", landed(after: n, "approve"), "the hub answered \(lastStatus("/api/checkpoints/answer") ?? 0) for \(cardId("approve"))")
        useCard("approve", real: 2)
        card?.buttons["refuse"]?.performClick(nil)
        _ = wait(3) { self.card?.reasonField != nil }
        n = board.hub.sentBodies.count
        if let f = card?.reasonField { f.field.stringValue = ""; f.send() }
        check("approve_refuse_without_reason", answered(n) && lastAnswer(after: n)?["decline"] as? Bool == true && lastAnswer(after: n)?["reason"] == nil, json(lastAnswer(after: n)))
        check("approve_refuse_without_reason_posted", landed(after: n, "approve"), "the hub answered \(lastStatus("/api/checkpoints/answer") ?? 0) for \(cardId("approve"))")
        useCard("approve", real: nil)
        card?.buttons["refuse"]?.performClick(nil)
        _ = wait(3) { self.card?.reasonField != nil }
        card?.buttons["back"]?.performClick(nil)
        check("approve_refuse_back", wait(3) { self.card?.reasonField == nil && self.card?.buttons["run"] != nil })

        // Secret: typed into the card's field, never kept; sent only when it can be one.
        board.pickSession(keyOf("secret"), why: "test")
        check("secret_card_shown", wait(4) { self.card?.kind == "secret" } && card.map { shows($0, "npx wrangler secret put TILES_TOKEN") && shows($0, "as $TILES_TOKEN") && shows($0, "Not kept in logs") } ?? false,
              card.map { texts($0).joined(separator: " | ") } ?? "")
        settle(0.6)
        check("secret_field_secure", card?.secret?.field is NSSecureTextField && card?.secret?.field.placeholderAttributedString?.string == "Paste or type the token")
        n = board.hub.sentBodies.count
        if let s = card?.secret { type(s.field, "abc"); card?.sendSecret() }
        settle(0.3)
        check("secret_too_short_not_sent", lastAnswer(after: n) == nil && card?.secret?.characters == 3, "\(card?.secret?.characters ?? -1) \(String(describing: window.firstResponder)) \(json(lastAnswer(after: n)))")
        if let s = card?.secret { s.field.currentEditor()?.insertText("_tiles_9f8e7d") ; settle(0.1) }
        check("secret_counts_characters", card?.secret?.count.stringValue == "16 characters", card?.secret?.count.stringValue ?? "")
        cardPictures("cards-secret", keyOf("secret"))
        useCard("secret", real: 0)
        if let s = card?.secret { type(s.field, "abc_tiles_9f8e7d") }
        card?.secret?.eye.performClick(nil)
        check("secret_show_keeps_text", card?.secret?.reveal == true && card?.secret?.field.stringValue == "abc_tiles_9f8e7d" && card?.secret?.secure.stringValue == "", card?.secret?.field.stringValue ?? "")
        card?.secret?.eye.performClick(nil)
        check("secret_hide_keeps_text", card?.secret?.reveal == false && card?.secret?.field.stringValue == "abc_tiles_9f8e7d")
        n = board.hub.sentBodies.count
        card?.buttons["secretSend"]?.performClick(nil)
        check("secret_sent_and_field_empty", answered(n) && lastAnswer(after: n)?["secret"] as? String == "(16 characters)" && (card?.secret?.field.stringValue ?? "") == "", json(lastAnswer(after: n)))
        check("secret_sent_posted", landed(after: n, "secret"), "the hub answered \(lastStatus("/api/checkpoints/answer") ?? 0) for \(cardId("secret"))")
        useCard("secret", real: nil)
        if let s = card?.secret { type(s.field, "left_behind_123") }
        window.makeFirstResponder(nil)
        settle(0.2)
        // The keyboard gone elsewhere keeps what was typed (2026-12-09: "clicking anywhere empties the input").
        check("secret_kept_on_blur", card?.secret?.field.stringValue == "left_behind_123" && card?.secret?.count.stringValue == "15 characters", "\(card?.secret?.characters ?? -1) \(card?.secret?.count.stringValue ?? "")")
        n = board.hub.sentBodies.count
        useCard("secret", real: 1)
        if let s = card?.secret { type(s.field, "typed_then_enter") ; keyDown(s.field, "\r", code: 36) }
        check("secret_enter_sends", answered(n) && lastAnswer(after: n)?["secret"] as? String == "(16 characters)", json(lastAnswer(after: n)))
        check("secret_enter_posted", landed(after: n, "secret"), "the hub answered \(lastStatus("/api/checkpoints/answer") ?? 0) for \(cardId("secret"))")
        useCard("secret", real: 2)
        n = board.hub.sentBodies.count
        card?.buttons["notNow"]?.performClick(nil)
        check("secret_not_now_declines", answered(n) && lastAnswer(after: n)?["decline"] as? Bool == true && lastAnswer(after: n)?["secret"] == nil, json(lastAnswer(after: n)))
        check("secret_not_now_posted", landed(after: n, "secret"), "the hub answered \(lastStatus("/api/checkpoints/answer") ?? 0) for \(cardId("secret"))")
        useCard("secret", real: nil)

        // Pick: the pictures small, Open side by side (or 1 to 3), then the pick in the middle.
        board.pickSession(keyOf("pick"), why: "test")
        check("pick_card_shown", wait(4) { self.card?.kind == "pick" } && card?.tiles.count == 3 && card.map { shows($0, "or press 1, 2, 3") } ?? false)
        check("pick_card_pictures", wait(6) { self.card?.tiles.allSatisfy { $0.image != nil } ?? false })
        // Drawn again at once through new hub states, each read once (SelfTestThumbs.swift).
        thumbsRedraw(pickKey: keyOf("pick"))
        board.pickSession(keyOf("pick"), why: "test")
        _ = wait(4) { self.card?.kind == "pick" }
        cardPictures("cards-pick", keyOf("pick"))
        useCard("pick", real: 0)
        if let c = card { keyDown(c, "2") }
        let pk = board.picker
        check("pick_key_opens_picker", wait(3) { if case .page(let k, _) = self.board.front { return k.hasPrefix("pick:") } else { return false } } && board.root.middle === pk && board.root.wideMiddle,
              "\(board.front)")
        check("pick_picker_pictures", wait(6) { pk.images.count == 3 && pk.images.allSatisfy { $0.image != nil } })
        check("pick_send_waits_for_pick", pk.buttons["send"]?.isEnabled == false && pk.buttons["send"]?.title == "Pick one first")
        keyDown(pk, "2")
        check("pick_number_key_picks", pk.picked == 1 && pk.buttons["send"]?.title == "Send B" && pk.buttons["pick2"]?.title == "Picked")
        pk.buttons["pick3"]?.performClick(nil)
        check("pick_button_picks", pk.picked == 2 && pk.buttons["send"]?.title == "Send C")
        pk.buttons["circle"]?.performClick(nil)
        check("pick_circle_mode", pk.circling && pk.images.allSatisfy { $0.drawing } && pk.buttons["circle"]?.title == "Drag on a picture")
        // A drag on picture B draws the ring, picks it, and asks for the note.
        if pk.images.count > 1 {
            let im = pk.images[1]
            window.contentView?.layoutSubtreeIfNeeded()
            // In fractions of the picture as drawn (whole, in the middle of its well).
            let pr = im.pictureRect
            let at = { (x: CGFloat, y: CGFloat) in im.convert(NSPoint(x: pr.minX + pr.width * x, y: pr.minY + pr.height * y), to: nil) }
            for (type, p) in [(NSEvent.EventType.leftMouseDown, at(0.3, 0.3)), (.leftMouseDragged, at(0.5, 0.5)), (.leftMouseUp, at(0.6, 0.7))] {
                guard let e = NSEvent.mouseEvent(with: type, location: p, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) else { continue }
                switch type {
                case .leftMouseDown: im.mouseDown(with: e)
                case .leftMouseDragged: im.mouseDragged(with: e)
                default: im.mouseUp(with: e)
                }
            }
            settle(0.3)
        }
        check("pick_drag_rings_and_picks", pk.picked == 1 && pk.region.map { abs($0.minX - 0.3) < 0.01 && abs($0.width - 0.3) < 0.01 && abs($0.height - 0.4) < 0.01 } == true && !pk.circling, "\(String(describing: pk.region))")
        pk.circle(1, NSRect(x: 0.3, y: 0.3, width: 0.3, height: 0.4), note: "Keep this bow, but rounder")
        check("pick_note_counts", pk.buttons["send"]?.title == "Send B, with 1 note")
        pk.extra.stringValue = "Make it from the blue paper"
        n = board.hub.sentBodies.count
        // The head and the pictures are on screen: in the clip's visible part, drawn (not only in the self-test's capture).
        let shown = { () -> String in
            self.window.contentView?.layoutSubtreeIfNeeded()
            let sc = pk.scroll, clip = sc.contentView.bounds, doc = sc.documentView?.frame ?? .zero
            let head = sc.stack.arrangedSubviews.first.map { $0.convert($0.bounds, to: sc.contentView) } ?? .zero
            let img = pk.images.first.map { $0.convert($0.bounds, to: sc.contentView) } ?? .zero
            return "scroll \(sc.frame) clip \(clip) doc \(doc) head \(head) image \(img) hidden \(sc.isHiddenOrHasHiddenAncestor)"
        }
        check("pick_picker_content_shown", { let sc = pk.scroll, clip = sc.contentView.bounds
            guard let h = sc.stack.arrangedSubviews.first, let im = pk.images.first, !sc.isHiddenOrHasHiddenAncestor, sc.frame.height > 100 else { return false }
            // Out of the title bar's band: no scroll edge effect over the head.
            let pocket = sc.subviews.contains { "\(Swift.type(of: $0))".contains("Pocket") && !$0.isHidden && $0.frame.height > PickerView.edgeRoom }
            return !pocket && clip.intersects(h.convert(h.bounds, to: sc.contentView)) && clip.intersects(im.convert(im.bounds, to: sc.contentView)) }(), shown() + " band \(pk.titleBand) subviews \(pk.scroll.subviews.map { "\(Swift.type(of: $0)) \($0.frame)" })")
        // Drawn where a person sees them (the window's pixels), before the
        // first picture and after the four (two sizes, dark and light).
        var pd = pickDrawn(pk)
        check("pick_picker_pictures_drawn_pixels", pd.ok, pd.detail)
        pictures("cards-picker")
        pd = pickDrawn(pk)
        check("pick_picker_pictures_drawn_pixels_after", pd.ok, pd.detail)
        board.openPicker(cardId("pick"))
        pk.buttons["send"]?.performClick(nil)
        let pb = lastAnswer(after: n)?["pick"] as? [String: Any]
        check("pick_send_posts_pick", wait(4) { self.lastAnswer(after: n) != nil } && (lastAnswer(after: n)?["pick"] as? [String: Any])?["label"] as? String == "V hull"
              && json(pb?["region"] as? [String: Any]) == "{\"h\":0.4,\"w\":0.3,\"x\":0.3,\"y\":0.3}" && (pb?["note"] as? String) == "Keep this bow, but rounder\n\nMake it from the blue paper", json(lastAnswer(after: n)))
        check("pick_send_posted", landed(after: n, "pick"), "the hub answered \(lastStatus("/api/checkpoints/answer") ?? 0) for \(cardId("pick"))")
        // The same pick on the made-up id: refused, and said.
        useCard("pick", real: nil)
        board.openPicker(cardId("pick"))
        _ = wait(4) { pk.images.count == 3 }
        pk.buttons["pick2"]?.performClick(nil)
        pk.buttons["send"]?.performClick(nil)
        check("pick_refused_said", wait(4) { pk.error != nil && !pk.busy }, pk.error ?? "")
        useCard("pick", real: 1)
        board.openPicker(cardId("pick"))
        _ = wait(4) { pk.images.count == 3 }
        pk.extra.stringValue = "Make it from the blue paper"
        n = board.hub.sentBodies.count
        pk.buttons["none"]?.performClick(nil)
        check("pick_none_declines", wait(4) { self.lastAnswer(after: n) != nil } && lastAnswer(after: n)?["decline"] as? Bool == true && lastAnswer(after: n)?["reason"] as? String == "Make it from the blue paper", json(lastAnswer(after: n)))
        check("pick_none_posted", landed(after: n, "pick"), "the hub answered \(lastStatus("/api/checkpoints/answer") ?? 0) for \(cardId("pick"))")
        _ = wait(4) { !pk.busy }
        // Answered in words side by side, nothing picked (a third real pick): typed as a person types, through the
        // Picker, the board and the hub's state drawn again and the panes' output, the keyboard stays in the field;
        // Return in it sends the words, as an ask's free text.
        useCard("pick", real: 2)
        board.openPicker(cardId("pick"))
        _ = wait(4) { pk.id == self.cardId("pick") && pk.images.count == 3 }
        let pickWords = "Flat, but with a deeper keel"
        let kept = pickerTypeKept(pk, pickWords)
        check("pick_words_keeps_keyboard", kept.ok, kept.detail)
        n = board.hub.sentBodies.count
        pickerReturn(pk)
        check("pick_words_return_sends", wait(4) { self.lastAnswer(after: n) != nil } && lastAnswer(after: n)?["text"] as? String == pickWords && lastAnswer(after: n)?["pick"] == nil, json(lastAnswer(after: n)))
        check("pick_words_return_posted", landed(after: n, "pick"), "the hub answered \(lastStatus("/api/checkpoints/answer") ?? 0) for \(cardId("pick"))")
        _ = wait(4) { !pk.busy }
        // Back on the made-up id, opened from its session's card as before, for Esc, Open and the back link.
        useCard("pick", real: nil)
        board.pickSession(keyOf("pick"), why: "test")
        _ = wait(4) { self.card?.kind == "pick" }
        if let c = card { keyDown(c, "2") }
        _ = wait(3) { self.board.root.middle === pk }
        keyDown(pk, "\u{1b}", code: 53)
        check("pick_escape_closes", wait(3) { self.board.front == .session(keyOf("pick")) || self.board.front == .tab }, "\(board.front)")
        board.panel.shownCard?.buttons["openPicker"]?.performClick(nil)
        check("pick_open_button", wait(3) { self.board.root.middle === pk && !pk.isHidden }, "\(board.front)")
        // Opened from the panel beside its session: the head names it ("‹ Tilting the hull"); none from a terminal tab.
        check("pick_back_link", (pk.buttons["back"]?.title).map { $0 == "‹  " + (self.board.backName ?? "") } ?? (board.backName == nil),
              "\(pk.buttons["back"]?.title ?? "none") backName \(board.backName ?? "nil")")
        pk.buttons["close"]?.performClick(nil)
        check("pick_close_button", wait(3) { if case .page = self.board.front { return false }; return true }, "\(board.front)")
        board.hub.testCheckpoints = nil
    }
}
