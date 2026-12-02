// The parts check's selection pass (RAVENRY_MAC_PARTS_CHECK, SelfTestScreens.swift): on the Desk as a screen left
// it, each row and card of the main column is pressed in turn (its own press, never an answer inside it), in every
// section (Your calls and Seen, Moving, Waiting on others, Ready, Idle). After each, exactly one row is marked
// selected (its fill or its ring) and it is the panel's subject, or none when the subject has no row of its own;
// every part used again on the way is compared with one built anew (parts_never_stale). 2026-12-02: "selected
// working card highlight doesnt change when I select an other card".

import AppKit

extension SelfTestBoard {
    /// A row of the main column drawn as selected: its own box filled or ringed as the selection draws it.
    private func selMarked(_ p: DeskPress) -> Bool {
        guard let b = p.subviews.first as? Box else { return false }
        return b.fill == "card" || b.ring == "tx3"
    }

    func partsSelectionPass() {
        let d = board.desk
        guard let st0 = board.hub.state, !st0.projects.isEmpty else { return }
        // The Desk as it opens: all projects, nothing framed over it.
        if !board.deskShown || board.deskFrame { board.showDesk(why: "parts selection pass") }
        if d.scope != nil || d.page != nil { d.show(project: nil) }
        settle(0.5)
        let kinds = ["session:", "work:", "wait:", "call:", "chat:", "back:", "draftcard:", "gate:", "hand:", "backcall:"]
        let inMain = { (r: DeskPress) in r.window != nil && r.isDescendant(of: d.main) }
        // A row or a card itself, never a picture or a proof tile inside one (those open the picture, not a panel).
        let isRow = { (k: String) in kinds.contains { k.hasPrefix($0) } && !k.contains(":shot:") }
        let keys = d.rows.filter { k, r in isRow(k) && inMain(r) }.keys.sorted()
        var pressed = 0, shots = 0
        var wrong: [String] = []
        for k in keys.prefix(40) {
            guard let r = d.rows[k], inMain(r) else { continue }
            r.press()
            settle(0.25)
            pressed += 1
            // A press that opened a project's page or framed something: its marks are read, then back to the Desk.
            defer { if d.scope != nil || d.page != nil || board.deskFrame { if board.deskFrame { board.showDesk(why: "parts selection pass") }; d.show(project: nil); settle(0.3) } }
            let st = board.hub.state ?? st0
            let subject = d.selectedSession ?? d.selected ?? d.selectedCall
            // A work's row is marked for its own selection and for its session's.
            let mine = { (m: String) -> Bool in
                guard let s = subject else { return false }
                if m.contains(s) { return true }
                if m.hasPrefix("work:"), let w = st.work(String(m.dropFirst(5))) { return w.sessions.contains { "\(w.project)/\($0["surfaceId"] as? String ?? "")" == s } }
                return false
            }
            let marked = d.rows.filter { isRow($0.key) && inMain($0.value) && selMarked($0.value) }.keys.sorted()
            let hasRow = subject.map { s in d.rows.contains { inMain($0.value) && $0.key != k && ($0.key == "session:\(s)" || $0.key == "work:\(s)" || $0.key == "wait:\(s)") } || d.rows["session:\(s)"].map(inMain) == true } ?? false
            // Pictures of the ring following the panel: the first two session rows pressed.
            if k.hasPrefix("session:"), shots < 2, let nr = d.rows[k] {
                // The row as drawn now (its part may be new), in sight, with the panel beside it.
                shots += 1
                d.main.contentView.scroll(to: NSPoint(x: 0, y: max(0, nr.convert(nr.bounds, to: d.main.documentView).minY - 140)))
                d.main.reflectScrolledClipView(d.main.contentView)
                settle(0.3)
                picture("parts-selection-\(shots).png")
            }
            if marked.count > 1 || !marked.allSatisfy(mine) || (hasRow && marked.count != 1) {
                wrong.append("\(k) -> \(subject ?? "none"): marked \(marked)")
            }
        }
        _ = d.escape()
        settle(0.3)
        check("parts_selection_follows_the_panel", wrong.isEmpty, "\(pressed) rows and cards pressed; " + wrong.prefix(6).joined(separator: "; "))
    }
}
