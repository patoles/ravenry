// --screen desk: the proofs on the Desk (docs/CHECKER.md, phase 2 steps 1
// and 2; DeskProofs.swift; the checker picture C). The records were written
// before the app started, by checker panes of this test's daemon running
// `ravenry proof` (scripts/proofs-fixture.mjs): weather-widget's picture,
// paper-boat's picture and its failed tests (3 -> 1), notes-app's tests
// (2 -> 0) and its check only the person can prove.
//
// - Each check its tile where the check list was, on the Ready card and in
//   the detail, with its kind and what it showed; the picture the checker
//   took, read from the person's route; "By the checker on <commit>".
// - The by-hand check is a call in Your calls: Not right with no note is
//   refused here (nothing posted); a note and Proven by me, posted
//   (POST /api/works/prove): the hub's record says proven by the person,
//   and the call leaves.
// - A tile opens its proof large in the panel: the tests before and after,
//   its run and its whole output, what the worker says; Not right with a
//   note on paper-boat's picture changes the record and the tile; Esc goes
//   back to the work.
// - Nothing gates on the proofs: weather-widget stays ready to accept with
//   Accept live, in the proof's own foot too.

import AppKit

extension SelfTestBoard {
    func deskProofTiles(_ d: DeskView, _ hub: HubClient) {
        d.show(project: nil)
        settle(0.5)
        let work = { (p: String) in hub.state?.works.first { $0.project == p && (p != "notes-app" || $0.title == "Sync settings across devices") } }
        let wid = work("weather-widget")?.id ?? "", bid = work("paper-boat")?.id ?? "", nid = work("notes-app")?.id ?? ""
        let proof = { (w: String, i: Int) -> [String: Any]? in (hub.state?.work(w)?.checks.filter { $0["frozen"] as? Bool ?? true }.dropFirst(i).first)?["proof"] as? [String: Any] }
        check("desk_proofs_on_state", wait(10) { proof(wid, 0)?["state"] as? String == "proven" && proof(bid, 1)?["state"] as? String == "failed" && proof(nid, 0)?["state"] as? String == "hand" && proof(nid, 1)?["state"] as? String == "proven" },
              "\(proof(wid, 0)?["state"] ?? "-") \(proof(bid, 1)?["state"] ?? "-") \(proof(nid, 0)?["state"] ?? "-") \(proof(nid, 1)?["state"] ?? "-")")
        // The Ready card: its tile, its picture read through the person's route, the checker's line.
        let wtext = (work("weather-widget")?.checks.first?["text"] as? String) ?? ""
        check("desk_proof_tile_on_ready_card", wait(5) { d.rows["proof:\(wid):0"]?.accessibilityLabel() == "Picture, proven: \(wtext)" }, d.rows["proof:\(wid):0"]?.accessibilityLabel() ?? "none")
        check("desk_proof_picture_read", wait(8) { hub.pictureReads.contains { $0.hasPrefix("/api/works/proof/picture?id=") && $0.hasSuffix("&n=0") } }, "\(hub.pictureReads.suffix(3))")
        check("desk_ready_card_by_the_checker", findLabel(d.main) { $0.hasPrefix("By the checker on ") })
        check("desk_ready_still_ready_with_accept", work("weather-widget")?.state == "ready" && d.buttons["accept:\(wid)"]?.isEnabled == true, "\(work("weather-widget")?.state ?? "-")")
        if let r = d.rows["work:\(wid)"] { r.scrollToVisible(r.bounds) }
        settle(0.4)
        deskShot("desk-13-proofs-ready.png")

        // Your calls: the check only the person can prove.
        let hand = d.rows["hand:\(nid):0"]
        check("desk_hand_call_in_your_calls", hand != nil && d.buttons["hand:\(nid):0:proven"] != nil && d.buttons["hand:\(nid):0:failed"] != nil && findLabel(d.main) { $0 == t("pdesk.kindHand") } && findLabel(d.main) { $0.hasPrefix("Flip Dark sync") })
        hand?.scrollToVisible(hand?.bounds ?? .zero)
        settle(0.3)
        deskShot("desk-13-hand-call.png")
        let n0 = d.log.count
        if let b = d.buttons["hand:\(nid):0:failed"] { pressDesk(b) }
        check("desk_not_right_needs_a_note", d.log.dropFirst(n0).contains { $0.hasPrefix("not right \(nid) 0: no note") } && !d.log.dropFirst(n0).contains { $0.hasPrefix("prove ") } && noticeSays(t("desk.proofNeedsNote")), d.log.suffix(2).joined(separator: " | "))
        if let f = d.fields["proofnote:\(nid):0"] { f.stringValue = "Instant on my phone"; f.onChange?(f.stringValue) }
        if let b = d.buttons["hand:\(nid):0:proven"] { pressDesk(b) }
        check("desk_proven_by_me_posted", wait(8) { let p = proof(nid, 0); return p?["state"] as? String == "proven" && p?["by"] as? String == "person" && (p?["person"] as? [String: Any])?["note"] as? String == "Instant on my phone" },
              d.log.suffix(3).joined(separator: " | "))
        check("desk_hand_call_answered_leaves", wait(4) { d.rows["hand:\(nid):0"] == nil && (hub.state?.work(nid)?.asks.isEmpty ?? false) })

        // The detail: paper-boat's tiles; its failed tests opened large.
        if let r = d.rows["work:\(bid)"] { click(r) }
        check("desk_detail_tiles", wait(4) { d.selected == bid && d.rows["proof:\(bid):0"] != nil && d.rows["proof:\(bid):1"]?.accessibilityLabel()?.hasPrefix("Test, failed") == true }, d.rows["proof:\(bid):1"]?.accessibilityLabel() ?? "none")
        settle(0.4)
        deskShot("desk-13-detail-tiles.png")
        if let r = d.rows["proof:\(bid):1"] { click(r) }
        check("desk_proof_opens_large", wait(4) { d.selectedProof != nil && d.buttons["notright:\(bid):1"] != nil && d.buttons["prove:\(bid):1"] != nil }, d.log.suffix(2).joined(separator: " | "))
        check("desk_proof_tests_before_after", findLabel(d) { $0 == "Before the change: 45 passed, 3 failed" } && findLabel(d) { $0 == "After it: 47 passed, 1 failed" })
        check("desk_proof_worker_says", findLabel(d) { $0 == t("desk.proofWorkerCaps").uppercased() } && findLabel(d) { $0 == t("desk.proofWorkerNone") })
        wellSweep(d, "desk_proof")
        if let b = d.buttons["proofOutput"] { pressDesk(b) }
        check("desk_proof_whole_output", wait(5) { findLabel(d) { $0.contains("not ok 48 test_flat_water_drift") } }, d.log.suffix(2).joined(separator: " | "))
        settle(0.3)
        deskShot("desk-13-proof-tests.png")

        // Its picture, Not right with a note: the record keeps the checker's verdict, the tile turns red.
        // From the other proofs under it (in the panel's scroll, below the output): pressed as a click runs it.
        d.rows["proof:\(bid):0"]?.press()
        settle(0.3)
        check("desk_proof_picture_large", wait(4) { d.buttons["notright:\(bid):0"] != nil && findLabel(d) { $0 == t("desk.proofTakenCaps").uppercased() } })
        if let f = d.fields["proofnote:\(bid):0"] { f.stringValue = "The bow dips under the wave"; f.onChange?(f.stringValue) }
        if let b = d.buttons["notright:\(bid):0"] { pressDesk(b) }
        check("desk_not_right_posted", wait(8) { let p = proof(bid, 0); return p?["state"] as? String == "failed" && (p?["checker"] as? [String: Any])?["verdict"] as? String == "proven" && (p?["person"] as? [String: Any])?["note"] as? String == "The bow dips under the wave" },
              d.log.suffix(3).joined(separator: " | "))
        check("desk_not_right_said_on_the_panel", wait(4) { findLabel(d) { $0.hasPrefix("You said not right at ") && $0.hasSuffix(": The bow dips under the wave") } })
        settle(0.4)
        deskShot("desk-13-proof-not-right.png")
        check("desk_proof_esc_back_to_work", escKey() && d.selectedProof == nil && d.selected == bid && d.rows["proof:\(bid):0"]?.accessibilityLabel()?.hasPrefix("Picture, failed") == true)

        // Nothing gates on proofs: the ready one's proof opened, Accept live in its foot.
        d.show(project: nil)
        settle(0.4)
        // The Desk may be drawn again as the last answer's state arrives: the tile pressed is the one on screen then.
        for _ in 0..<3 where d.selectedProof == nil {
            _ = wait(3) { d.rows["proof:\(wid):0"]?.window != nil }
            if let r = d.rows["proof:\(wid):0"] { click(r) }
            _ = wait(1) { d.selectedProof != nil }
        }
        let r0 = d.rows["proof:\(wid):0"]
        let hit = r0.flatMap { r in r.window?.contentView?.hitTest(r.superview!.convert(NSPoint(x: r.frame.midX, y: r.frame.midY), to: r.window?.contentView?.superview)) }
        check("desk_proof_foot_has_accept", wait(4) { d.selectedProof != nil && d.buttons["accept:\(wid)"]?.isEnabled == true && d.buttons["prove:\(wid):0"] != nil },
              "proof \(d.selectedProof ?? "none") selected \(d.selected ?? "none") accept \(d.buttons["accept:\(wid)"]?.isEnabled ?? false) hit \(hit.map { "\(type(of: $0))" } ?? "none") in window \(r0?.window != nil) | \(d.log.suffix(4).joined(separator: " | "))")
        settle(0.4)
        deskShot("desk-13-proof-picture.png")
        _ = escKey()
        _ = escKey()
    }
}
