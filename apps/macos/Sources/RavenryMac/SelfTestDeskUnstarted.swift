// --screen desk: a piece of work made in a talk that nobody started
// (desk-fixture.mjs TALK_TITLE, in weather-widget's brief; DeskUnstarted.swift).
// 2026-12-07: "Is it normal an Idea appears as Working?"
//
// - The hub says `unstarted`, with no session.
// - It is not under Working: no row of its own there, and Working's count is
//   the moving work and the sessions at work alone; the header's working
//   pill and its project's status in the column do not count it.
// - Its panel says how it was made and when ("made in a talk 14 h ago"),
//   never "started", and offers Start it in place of Accept and Check now.

import AppKit

extension SelfTestBoard {
    func deskUnstarted(_ d: DeskView) {
        let hub = board.hub
        let title = "Lock screen widget"
        guard let w = hub.state?.works.first(where: { $0.title == title }) else {
            check("desk_unstarted_listed", false, hub.state?.works.map { "\($0.title):\($0.state)" }.joined(separator: ", ") ?? "no state")
            return
        }
        check("desk_unstarted_state", w.state == "unstarted" && w.sessions.isEmpty && w.raw["fromTalk"] as? Bool == true, "\(w.state) \(w.sessions.count) sessions")
        d.show(project: nil)
        settle(0.4)
        guard let st = hub.state else { return }
        // Working, as the Desk draws it: the moving pieces of work and the sessions at work, never this one.
        let moving = st.works.filter { $0.state == "moving" || ($0.state == "you" && $0.callCount == 0) }
        let busy = st.deskSessions.filter { $0.group == "moving" && !$0.inWork }
        let n = moving.count + busy.count
        let head = "\(t("desk.moving")), \(n)"
        check("desk_unstarted_not_under_working", d.rows["work:\(w.id)"] == nil && !moving.contains { $0.id == w.id } && findA11y(d.main) { $0 == head },
              "row \(d.rows["work:\(w.id)"] != nil), head \(head)")
        let pill = t("desk.nWorking", ["n": "\(st.deskCount("work", nil))"])
        let status = d.rows["project:weather-widget"]?.accessibilityLabel() ?? ""
        check("desk_unstarted_not_counted_working", !status.contains(t("desk.working")) && st.deskCount("work", "weather-widget") == 0,
              "pill \(pill), weather-widget \(status)")
        // Its panel: how it was made, Start it; never "started", Accept or Check now.
        d.select(work: w.id)
        settle(0.4)
        let made = d.madeWords(w)
        let panel = d.detail
        let said = panel.map { p in findLabel(p) { $0 == made } } ?? false
        let startedWord = t("desk.started", ["time": ""]).trimmingCharacters(in: .whitespaces)
        let saysStarted = panel.map { p in findLabel(p) { $0.hasPrefix(startedWord) } } ?? true
        check("desk_unstarted_panel_says_made", said && made.hasPrefix(t("desk.madeInTalk", ["time": ""]).trimmingCharacters(in: .whitespaces)) && made.hasSuffix(t("desk.agoShort", ["time": "14 h"])) && !saysStarted,
              "made \(made), started shown \(saysStarted)")
        check("desk_unstarted_panel_start_it", d.buttons["startWork:\(w.id)"]?.kind == .primary && d.buttons["startWork:\(w.id)"]?.isEnabled == true && d.buttons["accept:\(w.id)"] == nil && d.buttons["checkNow:\(w.id)"] == nil,
              "start \(d.buttons["startWork:\(w.id)"] != nil), accept \(d.buttons["accept:\(w.id)"] != nil), check now \(d.buttons["checkNow:\(w.id)"] != nil)")
        deskShot("desk-unstarted-panel.png")
        d.select(work: nil)
        settle(0.3)
    }

    /// Whether a view under `v` has an accessibility label that matches.
    func findA11y(_ v: NSView, _ match: (String) -> Bool) -> Bool {
        if let l = v.accessibilityLabel(), match(l) { return true }
        return v.subviews.contains { findA11y($0, match) }
    }
}
