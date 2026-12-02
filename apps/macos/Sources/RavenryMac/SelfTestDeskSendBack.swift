// --screen desk: back to the worker (docs/CHECKER.md step 5; DeskProofs.swift;
// the checker picture C). paper-boat's checker pane (proofs-fixture.mjs) fails
// its test check again when the driver asks it (`checker-fail`, a new failure
// each time), and paper-boat's session plays Claude Code's prompt box in the
// fake cmux (`boat-prompt`), so what the hub types into it is kept
// (`boat-typed`). No model runs.
//
// - The checker on; a failure: round 1 typed into paper-boat's worker (the
//   check, what the checker saw, the proof and `ravenry proof show`), Sent
//   back with its line "1 failed · back to its worker at hh:mm, round 1 of 2"
//   (its other check's earlier Not right counted too), the failed tile red.
// - Its line opens the proof large: "Sent back to its worker at hh:mm, round
//   1 of 2", "It got this proof...", Add a note for it, Drop this check, Not a
//   real failure; a note typed there reaches the worker and shows in the box.
// - Round 2; then a new failure is not typed: the person's call in Your
//   calls, Send back again, Drop this check, Not a real failure, a note; Send
//   back again with a note: typed, round 3 sent by the person.
// - Failed again: the call again; Not a real failure from the proof opened
//   large: the person's word, the checker's verdict kept, the worker told.
// - The checker off again.

import AppKit

extension SelfTestBoard {
    func deskSendBack(_ d: DeskView, _ hub: HubClient) {
        board.showDesk(why: "test send back")
        d.show(project: nil)
        settle(0.6)
        let boat = { hub.state?.works.first { $0.project == "paper-boat" } }
        let id = boat()?.id ?? ""
        let checks = { boat().map { d.frozenChecks($0) } ?? [] }
        let key = checks().count > 1 ? checks()[1]["key"] as? String ?? "" : ""
        let check2 = { checks().count > 1 ? checks()[1] : [:] }
        let typed = { (self.ask(["do": "boat-typed"])?["sent"] as? [String]) ?? [] }
        _ = ask(["do": "boat-prompt"])
        d.setChecker(["on": true], toast: "")
        check("desk_back_checker_on", wait(8) { hub.state?.checkerOn == true })

        // Round 1.
        let r1 = ask(["do": "checker-fail", "k": 1])
        check("desk_back_round_1", wait(20) { boat()?.sentBack == true && boat()?.back?["typed"] as? Bool == true && (boat()?.back?["round"] as? NSNumber)?.intValue == 1 }, "\(boat()?.back ?? [:]) | \(r1 ?? [:])")
        let t1 = typed()
        check("desk_back_round_1_typed_into_its_worker", t1.contains { $0.contains("test_flat_water_drift still fails after fix 1") && $0.contains("ravenry proof show pf") && $0.hasSuffix("Round 1 of 2.") }, "\(t1)")
        settle(0.6)
        let words = d.backWords(boat() ?? HubWork([:]))
        check("desk_back_sent_back_group", wait(5) { d.rows["back:\(id)"] != nil && self.findLabel(d.main) { $0 == t("desk.sentBack") } && self.findLabel(d.main) { $0.contains(" failed · back to its worker at ") && $0.hasSuffix(", round 1 of 2") } }, words)
        check("desk_back_tile_failed", (check2()["proof"] as? [String: Any])?["state"] as? String == "failed" && check2()["back"] != nil)
        if let r = d.rows["back:\(id)"] { r.scrollToVisible(r.bounds) }
        settle(0.4)
        deskShot("desk-15-sent-back.png")

        // Its line opens its failed proof large: the round's box and its answers.
        if let r = d.rows["back:\(id)"] { click(r) }
        check("desk_back_line_opens_its_proof", wait(5) { d.selectedProof == key }, "\(d.selectedProof ?? "none") \(key)")
        check("desk_back_proof_box", wait(5) { self.findLabel(d) { $0.hasPrefix("Sent back to its worker at ") && $0.hasSuffix(", round 1 of 2") } && self.findLabel(d) { $0 == t("desk.backBoxNote") }
            && d.buttons["back:\(id):1:note"] != nil && d.buttons["back:\(id):1:drop"] != nil && d.buttons["back:\(id):1:override"] != nil && d.buttons["back:\(id):1:send"] == nil })
        settle(0.4)
        deskShot("desk-15-sent-back-proof.png")
        let n0 = d.log.count
        if let b = d.buttons["back:\(id):1:note"] { pressDesk(b) }
        // Said under its note field, in place (the notices picture A), once the Desk draws again.
        check("desk_back_note_needs_words", wait(3) { d.log.dropFirst(n0).contains { $0.hasPrefix("back note \(id) 1: no note") } && self.noticeSays(t("desk.backNeedsNote")) },
              "log \(Array(d.log.dropFirst(n0).suffix(4))), nudges \(Notices.shared.nudges), field \(d.fields["proofnote:\(id):1"] != nil), button \(d.buttons["back:\(id):1:note"] != nil)")
        if let f = d.fields["proofnote:\(id):1"] { f.stringValue = "The drift test runs on the flat-water scene"; f.onChange?(f.stringValue) }
        if let b = d.buttons["back:\(id):1:note"] { pressDesk(b) }
        check("desk_back_note_reaches_its_worker", wait(10) { typed().contains("A note from the person on the failed check \"The physics tests pass, before and after\": The drift test runs on the flat-water scene") })
        check("desk_back_note_shown_in_the_box", wait(5) { self.findLabel(d) { $0.hasPrefix("Your note at ") && $0.hasSuffix(": The drift test runs on the flat-water scene") } })
        d.closeProof()
        settle(0.3)

        // Round 2, then the person's call.
        _ = ask(["do": "checker-fail", "k": 2])
        check("desk_back_round_2", wait(20) { (boat()?.back?["round"] as? NSNumber)?.intValue == 2 && boat()?.back?["typed"] as? Bool == true } && typed().contains { $0.contains("after fix 2") && $0.hasSuffix("Round 2 of 2.") })
        let n2 = typed().count
        _ = ask(["do": "checker-fail", "k": 3])
        check("desk_back_after_round_2_a_call", wait(20) { boat()?.backCalls.count == 1 && boat()?.state == "you" }, "\(boat()?.back ?? [:])")
        settle(1.5)
        check("desk_back_call_types_nothing", typed().count == n2, "\(typed().suffix(2))")
        let text2 = check2()["text"] as? String ?? ""
        check("desk_back_call_in_your_calls", wait(5) { d.rows["backcall:\(id):1"] != nil && self.findLabel(d.main) { $0 == t("desk.backCall", ["n": "2", "text": text2]) }
            && d.buttons["backcall:\(id):1:send"] != nil && d.buttons["backcall:\(id):1:drop"] != nil && d.buttons["backcall:\(id):1:override"] != nil })
        check("desk_back_call_never_offers_accept", !(d.buttons.keys.contains { $0.hasPrefix("backcall:\(id)") && $0.lowercased().contains("accept") }))
        if let r = d.rows["backcall:\(id):1"] { r.scrollToVisible(r.bounds) }
        settle(0.4)
        deskShot("desk-15-call.png")
        if let f = d.fields["proofnote:\(id):1"] { f.stringValue = "Run it on the flat-water scene first"; f.onChange?(f.stringValue) }
        if let b = d.buttons["backcall:\(id):1:send"] { pressDesk(b) }
        check("desk_back_send_back_again", wait(10) { typed().contains { $0.hasPrefix("The person sends this failed check back to you") && $0.contains("The person adds: Run it on the flat-water scene first.") && $0.hasSuffix("Round 3, sent by the person.") } }, "\(typed().suffix(1))")
        check("desk_back_call_answered_leaves", wait(6) { d.rows["backcall:\(id):1"] == nil && boat()?.sentBack == true && self.findLabel(d.main) { $0.hasSuffix(", round 3, sent by you") } })

        // Failed again: the call again; Not a real failure from its proof opened large.
        _ = ask(["do": "checker-fail", "k": 4])
        check("desk_back_call_again", wait(20) { boat()?.backCalls.count == 1 })
        settle(0.6)
        // A click on the card's text (its question): its proof opens. (The card's middle is its answers' rows.)
        if let r = d.rows["backcall:\(id):1"], let q = textFields(r).first(where: { $0.stringValue.hasPrefix("Failed after") }) { click(q) }
        check("desk_back_call_opens_its_proof", wait(5) { d.selectedProof == key && d.buttons["back:\(id):1:send"] != nil && self.findLabel(d) { $0 == t("desk.backCallBox", ["n": "3"]) } })
        settle(0.3)
        deskShot("desk-15-call-proof.png")
        if let f = d.fields["proofnote:\(id):1"] { f.stringValue = "The drift is the wind, not the hull"; f.onChange?(f.stringValue) }
        if let b = d.buttons["back:\(id):1:override"] { pressDesk(b) }
        check("desk_back_not_a_real_failure", wait(10) {
            let p = check2()["proof"] as? [String: Any]
            let pe = p?["person"] as? [String: Any]
            return p?["state"] as? String == "proven" && pe?["override"] as? Bool == true && (p?["checker"] as? [String: Any])?["verdict"] as? String == "failed" && boat()?.backCalls.isEmpty == true
        }, "\(check2()["proof"] ?? "none")")
        check("desk_back_worker_told_not_a_real_failure", wait(10) { typed().contains("The person says the failure of \"The physics tests pass, before and after\" is not a real failure: leave it as it is.") })
        check("desk_back_tile_not_a_failure", wait(5) { self.findLabel(d) { $0 == t("desk.proofYouNotReal", ["time": When.clock(((check2()["proof"] as? [String: Any])?["person"] as? [String: Any])?["at"] as? String)]) + ": The drift is the wind, not the hull" } })
        settle(0.3)
        deskShot("desk-15-not-a-real-failure.png")
        d.closeProof()

        // Off again.
        d.setChecker(["on": false], toast: "")
        check("desk_back_checker_off_again", wait(8) { hub.state?.checkerOn == false })
        settle(0.5)
    }
}
