// One session, one row in Working (2026-12-17: "Side Out Roblox appears
// twice"). A session on its project's first plan wrote a second one into the
// brief and drove it through a background agent; the hub made that plan a
// piece of work with no session of its own, and Working listed the project
// twice, the second row "Idle at step 1 of 4". The hub now says which live
// session drives such a plan (hub/server/works.mjs driverOf, `drivenBy`), and
// Working draws it inside that session's row, as a line under the row's own
// title: the plan's mark, its title, its step (or what it waits on). A press
// on that line opens that plan's panel. When that session's row is not in
// Working (it asks the person, say), the plan keeps a row of its own, as a
// plan of a project with no live session always does.

import AppKit

extension DeskView {
    /// The rows of Working: the pieces of work whose driving session's row is in Working go inside that row (`also`,
    /// by the row's key: "work:<id>" for a piece of work's row, "session:<key>" for a session's); the rest stay rows.
    static func mergeDriven(_ moving: [HubWork], _ busy: [HubDeskSession]) -> (rows: [HubWork], also: [String: [HubWork]]) {
        let workIds = Set(moving.map(\.id)), sessionKeys = Set(busy.map(\.key))
        var also: [String: [HubWork]] = [:]
        var rows: [HubWork] = []
        for w in moving {
            guard let d = w.drivenBy else { rows.append(w); continue }
            if let host = d.work, host != w.id, workIds.contains(host), moving.first(where: { $0.id == host })?.drivenBy == nil {
                also["work:\(host)", default: []].append(w)
            } else if d.work == nil, sessionKeys.contains(d.key) {
                also["session:\(d.key)", default: []].append(w)
            } else {
                rows.append(w)
            }
        }
        return (rows, also)
    }

    /// The unfinished plans the Desk shows in `places` (state.desk.plans; an older hub says none: Working).
    static func plans(_ st: HubState, _ ws: [HubWork], _ places: Set<String> = ["work"]) -> [HubWork] {
        ws.filter { ($0.state == "moving" || ($0.state == "you" && $0.callCount == 0)) && places.contains(st.deskPlans[$0.id] ?? "work") }
    }

    /// Working's order, plans and sessions together (2026-12-28: "Oldest sessions appear first"): at work now first,
    /// then the last to move. As the phone's desk-view.js byActive.
    static func workingOrder(_ rows: [HubWork], _ busy: [HubDeskSession]) -> [String] {
        let all = rows.map { (key: "work:\($0.id)", now: $0.working, at: When.date($0.activeAt) ?? .distantPast) }
            + busy.map { (key: "session:\($0.key)", now: $0.group == "moving", at: When.date($0.since) ?? .distantPast) }
        return all.enumerated().sorted { a, b in
            if a.element.now != b.element.now { return a.element.now }
            return a.element.at != b.element.at ? a.element.at > b.element.at : a.offset < b.offset
        }.map(\.element.key)
    }

    /// The plans a row carries besides its own, one line each under its title (nil with none).
    func alsoLines(_ ws: [HubWork]?, inset: CGFloat) -> NSView? {
        guard let ws, !ws.isEmpty else { return nil }
        return vstack(ws.map { alsoLine($0, inset: inset) }, spacing: 2)
    }

    /// One plan the row's session drives besides its own: the plan's mark, its title, its step or what it waits on. A
    /// press opens its panel (its Details, its Chat the driving session's).
    private func alsoLine(_ w: HubWork, inset: CGFloat) -> NSView {
        let title = label(w.title, Fonts.pt(13), "tx2")
        title.setContentCompressionResistancePriority(.init(400), for: .horizontal)
        title.setContentHuggingPriority(.required, for: .horizontal)
        title.toolTip = w.title
        let step = w.drivenBy?.line ?? w.line
        let words: NSView = w.waitsOn.map { DK.waitsChip($0.title) } ?? yields(label(step, Fonts.pt(12.5), "tx3"))
        let h = hstack([Icon("nav-plans", "tx3", size: 12), title, DK.small("\u{00B7}", "tx3"), words, spring()], spacing: 6,
                       insets: NSEdgeInsets(top: 1, left: 2, bottom: 1, right: 2))
        let r = selLook(boxed(h, fill: nil, radius: 6, insets: NSEdgeInsets(top: 1, left: 0, bottom: 1, right: 0)), work: w.id, session: nil)
        let p = pressable(r, key: "work:\(w.id)") { [weak self] in self?.log.append("also \(w.id)"); self?.select(work: w.id) }
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel(t("desk.alsoA11y", ["title": w.title, "step": w.waitsOn.map { t("desk.waitsOn", ["title": $0.title]) } ?? step]))
        return vstack([p], spacing: 0, insets: NSEdgeInsets(top: 0, left: inset - 2, bottom: 0, right: 0))
    }
}
