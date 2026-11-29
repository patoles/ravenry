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
        if let r = d.rows["accepted:\(id)"] { click(r) }
        check("desk_wt_detail_says_merged", wait(6) { d.selected == id && self.findLabel(d) { $0.hasPrefix("Merged into main at ") && $0.contains("a fast-forward.") } && d.buttons["reopen:\(id)"] != nil }, d.log.suffix(2).joined(separator: " | "))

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
        settle(0.4)
        deskShot("desk-18-worktree-rolled-back.png")
        d.select(work: nil)
    }
}
