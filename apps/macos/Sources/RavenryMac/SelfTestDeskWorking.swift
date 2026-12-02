// --screen desk (SelfTestDesk.swift): a working session's panel and its Moving line (the desk6 picture A), on
// chord-lab's session, working on the demo board.
//
// - From the hub, as it reads chord-lab: You asked is the person's own last message in its transcript, its Now line
//   what it does (never its title), Made so far the commit in its folder since that message (git), no Stop it now (it
//   runs in a cmux tab, not a Ravenry pane).
// - Every section present (a state drawn in place of the hub's, its row as a busy session leaves it: a card answered
//   after the ask, the command it runs, three commits, a pick, a decision, `ravenry next`, a Ravenry pane): each
//   drawn, the Moving line with what it does, for how long, its commits and "Then you"; Stop it now pressed posts Esc
//   for its tab (the hub refuses it here: the tab is cmux's).
// - None of the optional ones: You asked, Made so far, Needs you next, the command and Stop it now not shown; Now, the
//   field, the done-when and the context as before; a session with nothing said shows that it works, not its title.

import AppKit

extension SelfTestBoard {
    func deskWorking(_ d: DeskView, _ hub: HubClient, _ chord: String) {
        let cs = hub.state?.deskSession(chord)
        check("desk_working_asked_from_hub", cs?.asked?.text == "Test the detector on the recorded strums" && cs?.asked?.at != nil && cs?.now == "Testing the detector on the strums" && cs?.now != cs?.title
              && cs?.canStop == false && d.buttons["stop:\(chord)"] == nil, "\(cs?.raw["asked"] ?? "none") now \(cs?.now ?? "-")")
        check("desk_working_made_from_hub", wait(10) { (hub.state?.deskSession(chord)?.made ?? []).contains { $0.kind == "commit" && $0.text == "Start" && $0.hash?.count ?? 0 >= 7 } && (hub.state?.deskSession(chord)?.commits ?? 0) >= 1 },
              "\(hub.state?.deskSession(chord)?.raw["made"] ?? "none")")
        check("desk_working_you_asked_from_hub_drawn", wait(3) { self.findLabel(d) { $0 == "\u{201C}Test the detector on the recorded strums\u{201D}" } && self.findLabel(d) { $0 == t("desk.youAsked").uppercased() } })

        // Every section: the row a busy session leaves, drawn in place of the hub's.
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let ago = { (m: Double) in f.string(from: Date().addingTimeInterval(-m * 60)) }
        let picked = ago(38), asked = ago(106)
        let full: [String: Any] = [
            "now": "Packaging the detector, 0.3.2", "nowFrom": "said", "nowAt": ago(6), "nowTool": "Build, sign and test the detector app",
            "asked": ["text": "Better now, what's next?", "at": asked, "then": ["kind": "pick", "at": picked, "label": "A", "note": "Agreed, but say the chord name larger", "declined": false]],
            "made": [["kind": "commit", "hash": "4c1e9a2", "text": "Detector: name a chord from six strings", "at": ago(77)],
                     ["kind": "commit", "hash": "8b03f5d", "text": "Tests: the 12 recorded strums", "at": ago(67)],
                     ["kind": "commit", "hash": "e5d2a10", "text": "Version 0.3.2", "at": ago(66)],
                     ["kind": "pick", "n": 4, "at": ago(70)],
                     ["kind": "decision", "text": "Show the chord name large, the notes small", "at": ago(37)]],
            "commits": 3, "next": ["text": "When 0.3.2 is ready, strum the six open chords and say which one it names wrong.", "at": ago(30)], "canStop": true,
        ]
        d.pinned = deskWithRow(hub.state, chord, full)
        settle(0.3)
        let pickedAt = When.clock(picked)
        check("desk_working_you_asked", findLabel(d) { $0 == t("desk.youAsked").uppercased() } && findLabel(d) { $0 == "\u{201C}Better now, what's next?\u{201D}" }
              && findLabel(d) { $0 == "Then you picked A on its card, at \(pickedAt): Agreed, but say the chord name larger" } && findLabel(d) { $0 == When.clock(asked) })
        check("desk_working_now", findLabel(d) { $0 == t("desk.now").uppercased() } && findLabel(d) { $0 == "Packaging the detector, 0.3.2" } && findLabel(d) { $0 == "Build, sign and test the detector app" }
              && findLabel(d) { $0 == "for 6 min" })
        check("desk_working_made_so_far", findLabel(d) { $0 == t("desk.madeSoFar").uppercased() } && findLabel(d) { $0 == t("desk.sinceYouAsked") }
              && ["Detector: name a chord from six strings", "Tests: the 12 recorded strums", "Version 0.3.2", "4c1e9a2", "e5d2a10", "4 pictures, sent to you as a pick",
                  "\u{201C}Show the chord name large, the notes small\u{201D}, recorded as a decision"].allSatisfy { w in findLabel(d) { $0 == w } }
              && !findLabel(panelOf(d) ?? d) { $0.lowercased().contains("tests pass") } && panelOf(d) != nil)
        check("desk_working_needs_you_next", findLabel(d) { $0 == t("desk.needsYouNext").uppercased() } && findLabel(d) { $0 == "When 0.3.2 is ready, strum the six open chords and say which one it names wrong." })
        check("desk_working_reply_field", d.fields["say:\(chord)"]?.placeholderString == t("desk.sayToSession") && findLabel(d) { $0 == t("desk.readsAfterStep") }
              && d.buttons["stop:\(chord)"]?.title == t("desk.stopNow") && t("desk.stopNow") == "Stop it now")
        check("desk_working_done_when_as_before", d.rows["doneWhen:\(chord)"] != nil && findLabel(d) { $0 == t("desk.doneWhen").uppercased() } && findLabel(d) { $0 == t("desk.sessionNoDoneWhen") }
              && findLabel(d) { $0 == "Context 58%, hands off at 50%" } && !findLabel(d) { $0.hasPrefix("A session you started in") })
        // The Moving line: what it does, for how long, its commits; then what the person does next, in their colour.
        check("desk_working_card_line", d.rows["session:\(chord)"] != nil && findLabel(d.main) { $0 == "Packaging the detector, 0.3.2" } && findLabel(d.main) { $0 == "for 6 min" }
              && findLabel(d.main) { $0 == "3 commits since you asked" } && findLabel(d.main) { $0 == "Then you: When 0.3.2 is ready, strum the six open chords and say which one it names wrong." })
        let order = sectionsOrder(d)
        check("desk_working_sections_in_order", order == ["YOU ASKED", "NOW", "MADE SO FAR", "NEEDS YOU NEXT", "DONE WHEN"], order.joined(separator: " > "))
        // A message that was only a screenshot: said in words, never its "[Image #7]" mark; words with screenshots: both.
        var shot = full; shot["asked"] = ["text": "", "pictures": 1, "at": asked]
        d.pinned = deskWithRow(hub.state, chord, shot)
        settle(0.3)
        check("desk_working_asked_screenshot_only", findLabel(d) { $0 == t("desk.askedPicturesOnlyOne") } && t("desk.askedPicturesOnlyOne") == "You sent a screenshot, no words"
              && !findLabel(d) { $0.contains("[Image") } && !findLabel(d) { $0 == "\u{201C}\u{201D}" })
        shot["asked"] = ["text": "how can I work with those info?", "pictures": 2, "at": asked]
        d.pinned = deskWithRow(hub.state, chord, shot)
        settle(0.3)
        check("desk_working_asked_words_and_screenshots", findLabel(d) { $0 == "\u{201C}how can I work with those info?\u{201D}" } && findLabel(d) { $0 == "With 2 screenshots" })
        // A pick answered in words (the hub's then card: no label, the words as its answer): said as an ask's answer is.
        let said = "Neither: keep the chord name as it is, only darker"
        var inWords = full
        inWords["asked"] = ["text": "Better now, what's next?", "at": asked, "then": ["kind": "pick", "at": picked, "label": NSNull(), "note": NSNull(), "answer": said, "declined": false]]
        d.pinned = deskWithRow(hub.state, chord, inWords)
        settle(0.3)
        check("desk_working_then_pick_in_words", findLabel(d) { $0 == "Then you answered its card, at \(pickedAt): \(said)" } && !findLabel(d) { $0.hasPrefix("Then you picked") })
        deskShot("desk-11-working-pick-in-words.png")
        d.pinned = deskWithRow(hub.state, chord, full)
        settle(0.3)
        showRow(d, chord)
        deskShot("desk-11-working-all.png")
        // Stop it now: Esc posted for its tab (POST /api/keys); here the hub refuses it (409), the tab being cmux's, so
        // the check is not a *_posted one (those pass only on a 2xx).
        if let b = d.buttons["stop:\(chord)"] { pressDesk(b) }
        let stopSent = wait(15) { d.log.contains { $0 == "stop \(chord)" } }
        let stopAnswered = wait(15) { d.log.contains { $0.hasPrefix("stop \(chord) refused 409") || $0 == "stopped \(chord)" } }
        check("desk_working_stop_sends_esc", stopSent && stopAnswered, "sent \(stopSent) answered \(stopAnswered): " + d.log.suffix(3).joined(separator: " | "))

        // None of the optional ones: the row of a session with nothing asked, made or said next, in a cmux tab.
        let bare: [String: Any] = ["nowTool": NSNull(), "asked": NSNull(), "made": [Any](), "commits": 0, "next": NSNull(), "canStop": false]
        d.pinned = deskWithRow(hub.state, chord, bare)
        settle(0.3)
        check("desk_working_none_optional", !findLabel(d) { $0 == t("desk.youAsked").uppercased() } && !findLabel(d) { $0 == t("desk.madeSoFar").uppercased() } && !findLabel(d) { $0 == t("desk.needsYouNext").uppercased() }
              && d.buttons["stop:\(chord)"] == nil && !findLabel(d) { $0 == t("desk.sinceYouAsked") } && findLabel(d) { $0 == t("desk.now").uppercased() } && findLabel(d) { $0 == "Testing the detector on the strums" }
              && d.fields["say:\(chord)"] != nil && findLabel(d) { $0 == t("desk.readsAfterStep") } && d.rows["doneWhen:\(chord)"] != nil)
        check("desk_working_card_line_bare", findLabel(d.main) { $0 == "Testing the detector on the strums" } && !findLabel(d.main) { $0.hasSuffix("since you asked") } && !findLabel(d.main) { $0.hasPrefix("Then you: ") })
        check("desk_working_sections_bare", sectionsOrder(d) == ["NOW", "DONE WHEN"], sectionsOrder(d).joined(separator: " > "))
        showRow(d, chord)
        deskShot("desk-11-working-none.png")
        // Nothing said yet: it says it works, never its title in place of what it does.
        d.pinned = deskWithRow(hub.state, chord, bare.merging(["now": "", "nowFrom": ""]) { $1 })
        settle(0.3)
        check("desk_working_nothing_said", findLabel(d.main) { $0 == t("desk.nowWorking") } && findLabel(d) { $0 == t("desk.nowWorking") } && t("desk.nowWorking") != (cs?.title ?? ""))
        d.pinned = nil
        settle(0.3)
    }

    /// Its Moving line in view, whole, for the picture.
    private func showRow(_ d: DeskView, _ key: String) {
        guard let r = d.rows["session:\(key)"], let doc = d.main.documentView else { return }
        let f = r.convert(r.bounds, to: doc)
        d.main.contentView.scroll(to: NSPoint(x: 0, y: max(0, min(f.minY - 120, doc.frame.height - d.main.contentView.bounds.height))))
        d.main.reflectScrolledClipView(d.main.contentView)
        settle(0.2)
    }

    /// The detail beside the list (the session's panel), or nil.
    private func panelOf(_ d: DeskView) -> NSView? { d.subviews.first { !$0.isHidden && $0.accessibilityLabel() == t("desk.sessionDetailA11y") } }

    /// The caps heads of the detail, top to bottom (YOU ASKED, NOW, ...): the panel's sections in their order.
    private func sectionsOrder(_ d: DeskView) -> [String] {
        let heads = ["YOU ASKED", "NOW", "MADE SO FAR", "NEEDS YOU NEXT", "DONE WHEN"]
        var found: [(String, CGFloat)] = []
        func walk(_ v: NSView) {
            if let f = v as? NSTextField, heads.contains(f.stringValue), let doc = f.window?.contentView, !f.isHiddenOrHasHiddenAncestor, !isInMain(f, d) {
                found.append((f.stringValue, f.convert(f.bounds, to: doc).minY))
            }
            v.subviews.forEach(walk)
        }
        walk(d)
        // The window's content view is flipped or not: order by distance from the top either way.
        let flipped = d.window?.contentView?.isFlipped ?? false
        return found.sorted { flipped ? $0.1 < $1.1 : $0.1 > $1.1 }.map(\.0)
    }

    private func isInMain(_ v: NSView, _ d: DeskView) -> Bool {
        var p: NSView? = v
        while let x = p { if x === d.main || x === d.nav { return true }; p = x.superview }
        return false
    }

    /// The hub's state with one session's Desk row changed (keys set; NSNull clears one).
    func deskWithRow(_ st: HubState?, _ key: String, _ patch: [String: Any]) -> HubState? {
        guard var raw = st?.raw, var desk = raw["desk"] as? [String: Any], var ss = desk["sessions"] as? [[String: Any]],
              let i = ss.firstIndex(where: { $0["key"] as? String == key }) else { return st }
        for (k, v) in patch { if v is NSNull { ss[i].removeValue(forKey: k) } else { ss[i][k] = v } }
        desk["sessions"] = ss
        raw["desk"] = desk
        return HubState(raw)
    }
}
