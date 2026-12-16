// --screen desk: a piece of work in its own worktree (docs/CHECKER.md section 7,
// step 6; DeskWorktree.swift). The driver (worktree-fixture.mjs) makes one
// through Talk's Start it in bike-shop, a git repository of its own, its
// worker's commit in its worktree and its plan ticked: ready to accept. No
// model runs.
//
// - Its Ready card says where it runs: its folder and its branch.
// - Changes in the main folder in its way: Accept refused, the reason on the
//   card in the hub's words, naming the file; nothing merged.
// - Gone: Accept merges it (a fast-forward), the detail says so and what was
//   removed, with Reopen.
// - A commit on main after: Reopen becomes Roll back; a press asks first, in
//   words, Cancel and Roll it back; rolled back, the work is open again in
//   its worktree, the detail says so.
// - The detail's The worker says holds the worker's own Proof lines only;
//   what the hub records about the work (its line, where it runs, Accepted,
//   Merged, Rolled back) is under Now, after it.
// - Its check ticked by its worker with nothing that checked it (the checker
//   off): the tile says "ticked", not "no proof", and the count says "1 of 1
//   ticked by the worker", not "proven" in green; every Ready card's count
//   says what its tiles say.
// - A Back card's band narrower than its step, its count and its wait: the
//   wait stays whole on one line, the count gives way.

import AppKit

extension SelfTestBoard {
    func deskWorktree(_ d: DeskView, _ hub: HubClient) {
        board.showDesk(why: "test worktree")
        d.show(project: nil)
        settle(0.6)
        let made = ask(["do": "wt-make"], timeout: 90)
        let id = made?["id"] as? String ?? ""
        check("desk_wt_made_by_start_it", !id.isEmpty, "\(made ?? [:])")
        let w = { hub.state?.work(id) }
        check("desk_wt_ready_in_its_worktree", wait(20) { w()?.state == "ready" && (w()?.ownWorktree?["state"] as? String) == "open" }, "\(w()?.raw["worktree"] ?? "none")")
        let name = w()?.ownWorktree?["name"] as? String ?? "-", branch = w()?.ownWorktree?["branch"] as? String ?? "-"
        check("desk_wt_ready_card_says_where", wait(5) { self.findLabel(d.main) { $0 == t("desk.runsIn", ["folder": name, "branch": branch]) } }, "\(name) \(branch)")
        // Its check is ticked by its worker and nothing checked it: the tile and the count say the same.
        let text = d.frozenChecks(w() ?? HubWork([:])).first?["text"] as? String ?? "-"
        let tileWant = t("desk.proofTileA11y", ["kind": t("desk.proofKindNone"), "state": t("desk.proofStateClaimed"), "text": text])
        check("desk_wt_tile_says_ticked_not_no_proof", wait(5) { d.rows["proof:\(id):0"]?.accessibilityLabel() == tileWant }, d.rows["proof:\(id):0"]?.accessibilityLabel() ?? "none")
        let card = { d.rows["work:\(id)"] ?? NSView() }
        check("desk_wt_count_says_ticked_not_proven", findLabel(card()) { $0 == t("desk.ticked", ["n": "1", "of": "1"]) } && !findLabel(card()) { $0 == t("desk.proven", ["n": "1", "of": "1"]) }, texts(card()).prefix(6).joined(separator: " | "))
        check("desk_counts_agree_with_tiles", deskCountsAgree(d, hub).isEmpty, deskCountsAgree(d, hub).joined(separator: "; "))

        // Changes in the way: refused, said on the card.
        _ = ask(["do": "wt-dirty"])
        if let b = d.buttons["accept:\(id)"] { pressDesk(b) }
        check("desk_wt_accept_refused_on_its_card", wait(10) { w()?.refused != nil && self.findLabel(d.main) { $0.hasPrefix("Not accepted. Your main folder has changes in the way: src/tail.js.") } }, "\(w()?.refused ?? [:])")
        check("desk_wt_nothing_merged", w()?.state == "ready")
        if let r = d.rows["work:\(id)"] { r.scrollToVisible(r.bounds) }
        settle(0.4)
        deskShot("desk-16-worktree-refused.png")

        // Gone: Accept merges it.
        _ = ask(["do": "wt-clean"])
        if let b = d.buttons["accept:\(id)"] { pressDesk(b) }
        check("desk_wt_accept_merges", wait(12) { w()?.state == "accepted" && ((w()?.ownWorktree?["merged"] as? [String: Any])?["mode"] as? String) == "ff" }, "\(w()?.raw["worktree"] ?? "none") | \(d.log.suffix(2))")
        // Done today folded unless opened before: opened to reach its accepted line.
        if !d.doneOpen, let f = d.rows["doneFold"] { click(f); _ = wait(3) { d.rows["accepted:\(id)"] != nil } }
        if let r = d.rows["accepted:\(id)"] { click(r) }
        check("desk_wt_detail_says_merged", wait(6) { d.selected == id && self.findLabel(d) { $0.hasPrefix("Merged into main at ") && $0.contains("a fast-forward.") } && d.buttons["reopen:\(id)"] != nil }, d.log.suffix(2).joined(separator: " | "))
        let said1 = workerSays(d, w())
        check("desk_wt_worker_says_only_its_lines_accepted", said1.ok, said1.why)

        // A commit on main after: Roll back, asked first.
        _ = ask(["do": "wt-move"])
        check("desk_wt_roll_back_offered", wait(15) { (w()?.ownWorktree?["undo"] as? String) == "rollback" && d.buttons["rollback:\(id)"] != nil && d.buttons["reopen:\(id)"] == nil }, "\(w()?.raw["worktree"] ?? "none")")
        if let b = d.buttons["rollback:\(id)"] { pressDesk(b) }
        check("desk_wt_roll_back_said_first", wait(4) { d.buttons["rollbackGo:\(id)"] != nil && d.buttons["rollbackGo:\(id)Cancel"] != nil && self.findLabel(d) { $0.hasPrefix("main has moved on since you accepted this") } } && w()?.state == "accepted")
        settle(0.4)
        deskShot("desk-17-worktree-roll-back.png")
        if let b = d.buttons["rollbackGo:\(id)"] { pressDesk(b) }
        check("desk_wt_rolled_back", wait(12) { w()?.state != "accepted" && w()?.ownWorktree?["rolledBack"] != nil && (w()?.ownWorktree?["state"] as? String) == "open" }, d.log.suffix(3).joined(separator: " | "))
        if w()?.id != nil, d.selected != id, let r = d.rows["work:\(id)"] { click(r) }
        check("desk_wt_detail_rolled_back_and_where", wait(6) { self.findLabel(d) { $0.hasPrefix("Rolled back at ") } && self.findLabel(d) { $0.hasPrefix("Runs in ") && $0.hasSuffix(", on \(branch)") } })
        let said2 = workerSays(d, w())
        check("desk_wt_worker_says_only_its_lines_rolled_back", said2.ok, said2.why)
        settle(0.4)
        deskShot("desk-18-worktree-rolled-back.png")
        d.select(work: nil)

        // A card's band built off the window, as the parts check builds one anew, narrower than its parts and its wait:
        // the wait stays whole on one line and the parts give way from the right (0.1.159 parts_never_stale: a Back
        // card's "waiting 1 min", a field that wrapped, squeezed to 59 px so the band kept "· 1 of 1 ticked by the worker").
        let ago = ISO8601DateFormatter().string(from: When.now().addingTimeInterval(-90))
        let parts = [t("pdesk.stepOf", ["n": "2", "of": "2"]), t("desk.ticked", ["n": "1", "of": "1"])]
        let lead = d.callLead(DeskView.CallHead(kind: "desk.backToYou", mark: "back", work: nil, alone: false, at: ago, project: "bike-shop", title: nil, parts: parts))
        let hold = NSView(frame: NSRect(x: 0, y: 0, width: 330, height: 80))
        hold.addSubview(lead)
        lead.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([lead.leadingAnchor.constraint(equalTo: hold.leadingAnchor), lead.topAnchor.constraint(equalTo: hold.topAnchor), lead.widthAnchor.constraint(equalToConstant: 330)])
        hold.layoutSubtreeIfNeeded()
        let waited = views(of: DeskWaited.self, in: lead).first, band = views(of: DeskPartsLabel.self, in: lead).first
        let whole = waited.map { $0.frame.width + 0.5 >= $0.intrinsicContentSize.width && $0.frame.height < 2 * ($0.font?.pointSize ?? 12.5) } ?? false
        check("desk_band_wait_whole_parts_give_way", whole && band?.stringValue == parts[0],
              "wait \"\(waited?.stringValue ?? "none")\" \(waited?.frame.size ?? .zero) words \(waited?.intrinsicContentSize.width ?? 0); band \"\(band?.stringValue ?? "none")\" \(band?.frame.width ?? 0)")
    }

    /// The detail's lines under The worker says, up to Now: the worker's own Proof lines only. What the hub records
    /// about the work (its line, where it runs, Accepted, Merged, Rolled back, its checker) comes after Now.
    func workerSays(_ d: DeskView, _ w: HubWork?) -> (ok: Bool, why: String) {
        guard let box = d.detail, let w else { return (false, "no detail") }
        let all = texts(box)
        let mine = Set(w.checks.flatMap { ($0["proofs"] as? [[String: Any]] ?? []).compactMap { $0["text"] as? String } })
        guard let i = all.firstIndex(of: t("desk.proofCaps").uppercased()) else { return (false, "no worker heading: \(all.prefix(14))") }
        guard let now = all[(i + 1)...].firstIndex(of: t("desk.now").uppercased()) else { return (false, "no Now heading after it: \(all[i...].prefix(10))") }
        let under = Array(all[(i + 1)..<now])
        let after = Array(all[(now + 1)...])
        let hub = [w.line] + all.filter { $0.hasPrefix("Runs in ") || $0.hasPrefix("Merged into ") || $0.hasPrefix("Rolled back at ") || $0.hasPrefix("Accepted at ") }
        let ok = !under.isEmpty && under.allSatisfy { mine.contains($0) } && after.contains(w.line) && !under.contains { l in hub.contains(l) }
        return (ok, "under: \(under) | after: \(after.prefix(5)) | the worker's: \(mine)")
    }

    /// Every Ready card's count against its tiles (DeskProof.look): its words as the count says them, and never "all
    /// proven" while a tile says the worker's word ("ticked") or no proof. The wrong ones, said.
    func deskCountsAgree(_ d: DeskView, _ hub: HubClient) -> [String] {
        var bad: [String] = []
        for w in hub.state?.works ?? [] where w.state == "ready" && w.total > 0 {
            guard let card = d.rows["work:\(w.id)"] else { continue }
            let looks = d.frozenChecks(w).filter { $0["state"] as? String != "dropped" }.map { DeskProof.look($0).state }
            let words = DeskProof.count(w).words
            let allProven = t("desk.proven", ["n": "\(w.total)", "of": "\(w.total)"])
            if !findLabel(card, { $0 == words }) { bad.append("\(w.projectName): no \"\(words)\" in \(texts(card).prefix(4))") }
            if looks.contains(where: { $0 != "proven" }) && findLabel(card, { $0 == allProven }) { bad.append("\(w.projectName): \"\(allProven)\" with tiles \(looks)") }
        }
        return bad
    }
}
