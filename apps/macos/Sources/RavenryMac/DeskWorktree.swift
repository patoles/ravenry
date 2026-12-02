// A piece of work in its own worktree on the Desk (docs/CHECKER.md section 7,
// step 6): new work starts in a worktree of its own, Accept merges the proven
// commit, Reopen undoes it, Roll back reverts it once the base branch moved.
// Text and buttons inside the cards already there (the checker picture C):
// where the work runs (its folder and branch), the reason an Accept, Reopen,
// Roll back or Remove was refused, what the Accept merged and tidied away,
// and Roll back and Remove its worktree, each said in words first (a confirm
// in place). hub/public/desk-view.js draws the same on the phone.

import AppKit

extension DeskView {
    /// "Runs in pond-ripples, on ravenry/ripples": its folder's name (or its whole path) and its branch, while open.
    func runsIn(_ w: HubWork, path: Bool = false) -> String? {
        guard let wt = w.ownWorktree, wt["state"] as? String == "open" else { return nil }
        let branch = wt["branch"] as? String ?? ""
        if path { return t("desk.runsInPath", ["path": (wt["folder"] as? String ?? "").replacingOccurrences(of: NSHomeDirectory(), with: "~"), "branch": branch]) }
        return t("desk.runsIn", ["folder": wt["name"] as? String ?? "", "branch": branch])
    }

    /// The person's last Accept, Reopen, Roll back or Remove refused, in the hub's words; `acts` the ones this place shows.
    func refusedWords(_ w: HubWork, _ acts: [String]) -> String? {
        guard let r = w.refused, let act = r["act"] as? String, acts.contains(act) else { return nil }
        let key = ["accept": "desk.refusedAccept", "reopen": "desk.refusedReopen", "rollback": "desk.refusedRollback", "remove": "desk.refusedRemove"][act] ?? "desk.refusedAccept"
        return t(key, ["why": r["error"] as? String ?? ""])
    }

    /// What its Accept merged ("Merged into main at 7ccd584, a fast-forward."), then what was tidied away or kept, and why.
    func mergedWords(_ w: HubWork) -> String? {
        guard let wt = w.ownWorktree, let m = wt["merged"] as? [String: Any] else { return nil }
        let base = wt["baseBranch"] as? String ?? "main"
        let mode = m["mode"] as? String ?? ""
        let said = mode == "ff" ? t("desk.mergedFf", ["base": base, "commit": m["proven"] as? String ?? ""])
            : mode == "merge" ? t("desk.mergedCommit", ["base": base, "commit": m["commit"] as? String ?? ""]) : t("desk.mergedNone", ["base": base])
        return [said, tidyWords(wt)].compactMap { $0 }.joined(separator: " ")
    }

    func tidyWords(_ wt: [String: Any]) -> String? {
        if let r = wt["removed"] as? [String] { return t(r.contains("worktree") ? "desk.tidyRemoved" : "desk.tidyRemovedBranch") }
        guard let k = wt["kept"] as? [String: Any] else { return nil }
        let files = k["files"] as? [String] ?? []
        let n = (k["n"] as? NSNumber)?.intValue ?? files.count
        switch k["why"] as? String {
        case "session": return t("desk.tidyKeptSession")
        case "uncommitted": return n == 1 ? t("desk.tidyKeptFile", ["list": files.first ?? ""]) : t("desk.tidyKeptFiles", ["n": "\(n)", "list": files.prefix(3).joined(separator: ", ")])
        case "unmerged": return t("desk.tidyKeptUnmerged")
        default: return t("desk.tidyKeptGit", ["why": k["said"] as? String ?? ""])
        }
    }

    /// The detail's lines for its worktree: where it runs, a Roll back that brought it back, what was merged, a refusal.
    func worktreeLines(_ w: HubWork) -> [NSView] {
        var out: [NSView] = []
        if let s = runsIn(w, path: true) {
            let l = DK.text(s, 12, "tx3")
            l.setAccessibilityLabel(s)
            out.append(l)
        }
        if let wt = w.ownWorktree, let rb = wt["rolledBack"] as? [String: Any] {
            out.append(DK.text(t("desk.rolledBack", ["time": When.clock(rb["at"] as? String), "commit": rb["revert"] as? String ?? ""]), 12.5, "tx2"))
        }
        if w.state == "accepted", let m = mergedWords(w) { out.append(DK.text(m, 12.5, "tx2")) }
        if let r = refusedWords(w, ["accept", "reopen", "rollback", "remove"]) { out.append(DK.text(r, 12.5, "you")) }
        return out
    }

    /// Reopen, or Roll back once the base branch moved on (a press asks first, in words), on an accepted one.
    func undoButton(_ w: HubWork) -> RButton {
        let wt = w.ownWorktree
        if wt?["undo"] as? String == "rollback" {
            let b = DK.button(t("desk.rollBack"), .normal, big: false) { [weak self] in self?.askFirst("rollback:\(w.id)") }
            b.isEnabled = !busy.contains("rollback:\(w.id)")
            buttons["rollback:\(w.id)"] = b
            return b
        }
        let re = DK.button(t("desk.reopen"), .normal, big: false) { [weak self] in self?.reopen(w) }
        if let base = wt?["baseBranch"] as? String, wt?["merged"] != nil { re.toolTip = t("desk.reopenTip", ["base": base]) }
        re.isEnabled = !busy.contains("reopen:\(w.id)")
        buttons["reopen:\(w.id)"] = re
        return re
    }

    /// Remove its worktree, on a stopped one (a press asks first, in words).
    func removeButton(_ w: HubWork) -> RButton? {
        guard (w.ownWorktree?["removable"] as? Bool) == true else { return nil }
        let b = DK.button(t("desk.removeWorktree"), .normal, big: false) { [weak self] in self?.askFirst("wt-remove:\(w.id)") }
        b.isEnabled = !busy.contains("wt-remove:\(w.id)")
        buttons["wtRemove:\(w.id)"] = b
        return b
    }

    /// The confirm in place for Roll back or Remove its worktree: what it does, in words, then Cancel and the act.
    func confirmBox(_ w: HubWork) -> NSView? {
        let wt = w.ownWorktree ?? [:]
        let base = wt["baseBranch"] as? String ?? "main"
        if confirming.contains("rollback:\(w.id)"), wt["undo"] as? String == "rollback" {
            return confirmCard(t("desk.rollBackSay", ["base": base]), go: t("desk.rollBackGo"), key: "rollbackGo:\(w.id)", cancel: "rollback:\(w.id)") { [weak self] in self?.rollBack(w) }
        }
        if confirming.contains("wt-remove:\(w.id)"), wt["removable"] as? Bool == true {
            return confirmCard(t("desk.removeWorktreeSay", ["folder": wt["name"] as? String ?? "", "branch": wt["branch"] as? String ?? ""]), go: t("desk.removeWorktreeGo"), key: "wtRemoveGo:\(w.id)", cancel: "wt-remove:\(w.id)") { [weak self] in self?.removeWorktree(w) }
        }
        return nil
    }

    func confirmCard(_ say: String, go: String, key: String, cancel: String, run: @escaping () -> Void) -> NSView {
        let no = DK.button(t("desk.cancel"), .normal, big: false) { [weak self] in self?.confirming.remove(cancel); self?.redraw() }
        buttons["\(key)Cancel"] = no
        let yes = DK.button(go, .primary, big: false, run: run)
        yes.isEnabled = !busy.contains(cancel)
        buttons[key] = yes
        let box = DK.card([DK.text(say, 12.5, "tx"), hstack([spring(), no, yes], spacing: 8)], spacing: 10, fill: "card", ring: "sheet-ring", radius: 10, pad: 12)
        box.setAccessibilityLabel(say)
        return box
    }

    func askFirst(_ key: String) {
        confirming.insert(key)
        log.append("asks first \(key)")
        redraw()
    }

    func redraw() { signature = ""; update(current) }

    /// Roll back: a revert commit on the base branch, its worktree back with the work (POST /api/works/reopen, rollBack).
    func rollBack(_ w: HubWork) {
        guard let h = host, !busy.contains("rollback:\(w.id)") else { return }
        busy.insert("rollback:\(w.id)")
        redraw()
        log.append("roll back \(w.id)")
        h.hub.post("/api/works/reopen", ["id": w.id, "rollBack": true]) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove("rollback:\(w.id)")
            self.confirming.remove("rollback:\(w.id)")
            if code == 200 { self.log.append("rolled back \(w.id)"); Notices.shared.clearFailure("work:\(w.id)"); self.said(t("pdesk.rolledBackToast", ["title": w.title])) }
            else { let e = j["error"] as? String ?? "\(code)"; self.log.append("roll back \(w.id) refused \(code): \(e)"); self.failed("work:\(w.id)", e) }
            self.redraw()
        }
    }

    /// Remove its worktree: a stopped piece of work's folder and branch thrown away (POST /api/works/worktree).
    func removeWorktree(_ w: HubWork) {
        guard let h = host, !busy.contains("wt-remove:\(w.id)") else { return }
        busy.insert("wt-remove:\(w.id)")
        redraw()
        log.append("remove worktree \(w.id)")
        h.hub.post("/api/works/worktree", ["id": w.id, "act": "remove"]) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove("wt-remove:\(w.id)")
            self.confirming.remove("wt-remove:\(w.id)")
            if code == 200 { self.log.append("removed worktree \(w.id)"); Notices.shared.clearFailure("work:\(w.id)"); self.said(t("pdesk.worktreeRemovedToast", ["title": w.title])) }
            else { let e = j["error"] as? String ?? "\(code)"; self.log.append("remove worktree \(w.id) refused \(code): \(e)"); self.failed("work:\(w.id)", e) }
            self.redraw()
        }
    }
}
