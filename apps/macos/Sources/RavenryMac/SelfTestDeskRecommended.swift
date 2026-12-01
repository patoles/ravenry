// --screen desk (SelfTestBoard): the recommended mark (picture B), end to end. A real `ravenry ask` and a real
// `ravenry pick` against this test's daemon, each with --recommended and --because (desk-fixture.mjs
// deskRecommended), wait for the person:
//
// - on each card the recommended answer's letter is on a blue tile (B), the others keep theirs;
// - under the question, its letter and "Recommended: <option>." with why, in the agent's words: "the notes it hears"
//   (an option that reads as a phrase goes on in lower case), "Diagram" (a name as written);
// - the panel's own card over the Desk ("Waiting for you") says the same line;
// - the ask answered on B (the one recommended) and the pick on C (another): each waiting command prints its answer.

import AppKit

extension SelfTestBoard {
    func deskRecommended(_ d: DeskView, _ hub: HubClient) {
        board.showDesk(why: "test recommended")
        d.pinned = nil
        d.select(session: nil)
        d.show(project: nil)
        size(1440, 900)
        settle(0.5)
        let aq = "A chord it cannot name: what should the readout show?", pq = "Which chord readout?"
        let a0 = ask(["do": "rec-start", "kind": "ask"]), p0 = ask(["do": "rec-start", "kind": "pick"])
        let open = { (k: String, q: String) in hub.state?.checkpoints.first { ($0["state"] as? String) == "open" && $0["kind"] as? String == k && $0["title"] as? String == q } }
        check("desk_rec_cards_open", a0?["pid"] != nil && p0?["pid"] != nil && wait(20) { open("ask", aq) != nil && open("pick", pq) != nil }, SelfTestBoard.lastAnswer)
        let aid = open("ask", aq)?["id"] as? String ?? "-", pid = open("pick", pq)?["id"] as? String ?? "-"
        _ = wait(8) { d.buttons["call:\(aid):2"] != nil && d.buttons["call:\(pid):pick:2"] != nil }
        let ar = (0..<3).compactMap { d.buttons["call:\(aid):\($0)"] as? DeskKeyRow }
        let pr = (0..<3).compactMap { d.buttons["call:\(pid):pick:\($0)"] as? DeskKeyRow }
        check("desk_rec_ask_letter_blue", ar.count == 3 && ar.map(\.recommended) == [false, true, false] && ar.map { $0.keyText ?? "" } == ["A", "B", "C"], "\(ar.map(\.recommended))")
        check("desk_rec_pick_letter_blue", pr.count == 3 && pr.map(\.recommended) == [false, true, false], "\(pr.map(\.recommended))")
        let aLine = "Recommended: the notes it hears. It never names a chord wrong, and you still see what it heard."
        let pLine = "Recommended: Diagram. Six strings read at a glance with a guitar in your hands."
        let card = { (id: String) in d.rows["call:\(id)"] }
        check("desk_rec_ask_line_under_question", card(aid).map { r in findLabel(r) { $0 == aLine } && findLabel(r) { $0 == aq } } == true,
              card(aid).map { textFields($0).map(\.stringValue).joined(separator: " | ") } ?? "no card")
        check("desk_rec_pick_line_under_question", card(pid).map { r in findLabel(r) { $0 == pLine } } == true,
              card(pid).map { textFields($0).map(\.stringValue).joined(separator: " | ") } ?? "no card")
        // The line sits under the question and over the first answer.
        if let r = card(aid), let q = textFields(r).first(where: { $0.stringValue == aq }), let l = textFields(r).first(where: { $0.stringValue == aLine }), let a = ar.first {
            let qf = q.convert(q.bounds, to: nil), lf = l.convert(l.bounds, to: nil), af = a.convert(a.bounds, to: nil)
            check("desk_rec_line_between_question_and_answers", lf.maxY <= qf.minY + 1 && af.maxY <= lf.minY + 1, "q \(qf.integral) line \(lf.integral) A \(af.integral)")
        }
        _ = wait(6) { (0..<3).allSatisfy { d.tiles["call:\(pid):\($0)"]?.image != nil } }
        // The panel's own card over the Desk ("Waiting for you", opened as a question arrives): the line there too.
        if board.overlay {
            check("desk_rec_panel_card_line", wait(5) { findLabel(board.panel) { $0 == pLine || $0 == aLine } }, textFields(board.panel).map(\.stringValue).joined(separator: " | "))
            deskShot("rec-mac-panel-card.png")
            board.togglePanel()
            settle(0.5)
        }
        for (id, name) in [(aid, "rec-mac-ask.png"), (pid, "rec-mac-pick.png")] {
            if let r = card(id) { d.main.contentView.scroll(to: NSPoint(x: 0, y: max(0, r.convert(r.bounds, to: d.main.documentView).minY - 16))); d.main.reflectScrolledClipView(d.main.contentView) }
            settle(0.3)
            deskShot(name)
        }
        // B on the ask (the one recommended), C on the pick (another): the waiting commands print them.
        if ar.count == 3 { pressDesk(ar[1]) }
        let ao = ask(["do": "rec-out", "kind": "ask"], timeout: 40)
        check("desk_rec_ask_answered_b", (ao?["code"] as? NSNumber)?.intValue == 0 && (ao?["out"] as? String ?? "").split(separator: "\n").last.map(String.init) == "The notes it hears", SelfTestBoard.lastAnswer)
        if pr.count == 3 { pressDesk(pr[2]) }
        let po = ask(["do": "rec-out", "kind": "pick"], timeout: 40)
        check("desk_rec_pick_answered_c", (po?["code"] as? NSNumber)?.intValue == 0 && (po?["out"] as? String ?? "").split(separator: "\n").last.map(String.init) == "Staff", SelfTestBoard.lastAnswer)
        _ = wait(10) { open("ask", aq) == nil && open("pick", pq) == nil }
        d.main.contentView.scroll(to: .zero)
        d.main.reflectScrolledClipView(d.main.contentView)
        settle(0.3)
    }
}
