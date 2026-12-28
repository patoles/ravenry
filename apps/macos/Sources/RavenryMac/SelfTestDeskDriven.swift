// --screen desk (SelfTestDesk.swift), the two reports of 2026-12-17:
//
// - "Side Out Roblox appears twice": notes-app's second plan ("Settings screen on the phone") has no session of its
//   own; the hub says its project's live session drives it (drivenBy, inside "Sync settings across devices"), and
//   Working draws it as a line inside that row (DeskDriven.swift): one row for notes-app, the second plan's line under
//   the first's title, Working's count one less; a press on that line opens that plan's panel, never the row's.
// - "Projects with a plan like Side Out Roblox have Chat and Details and always open on Details when clicking on the
//   card": a piece of work's row opens its panel on the side of the switch the person chose last (tabChosen), as a
//   session's row does: Chat chosen in its panel, closed, its row pressed again: its chat; Details chosen, closed,
//   pressed again: its Details; a session's row with no plan (chord-lab) follows the same choice, its panel opened
//   anew.

import AppKit

extension SelfTestBoard {
    /// Working's rows (2026-12-28: "Oldest sessions appear first"): at work now first, then the last to move, whatever
    /// the plan's start; the rows on screen in that order from the top.
    private func deskWorkingOrder(_ d: DeskView, _ hub: HubClient) {
        func w(_ id: String, _ now: Bool, _ start: String?, _ at: String) -> HubWork {
            HubWork(["id": id, "working": now, "startedAt": start ?? NSNull(), "activeAt": at] as [String: Any])
        }
        let got = DeskView.workingOrder([w("a", false, "2026-12-25T14:00:00Z", "2026-12-25T14:32:00Z"), w("b", false, nil, "2026-12-25T20:13:00Z"),
                                         w("c", true, nil, "2026-12-28T15:21:00Z")],
                                        [HubDeskSession(["key": "t/1", "group": "moving", "since": "2026-12-28T15:25:00Z"])])
        check("desk_working_order", got == ["session:t/1", "work:c", "work:b", "work:a"], got.joined(separator: " "))
        guard let st = hub.state else { check("desk_working_order_on_screen", false, "no state"); return }
        let busy = st.deskSessions.filter { $0.group == "moving" && !$0.inWork }
        let rows = DeskView.mergeDriven(DeskView.plans(st, st.works), busy).rows
        let want = DeskView.workingOrder(rows, busy)
        let tops = want.compactMap { k in d.rows[k].map { $0.convert($0.bounds, to: nil).maxY } }
        check("desk_working_order_on_screen", tops.count == want.count && tops.count > 1 && tops == tops.sorted(by: >), "\(want) \(tops)")
    }

    func deskDriven(_ d: DeskView, _ hub: HubClient, syncing: HubWork?, waiting: HubWork?) {
        deskWorkingOrder(d, hub)
        guard let sync = syncing, let scr = waiting else { check("desk_driven_fixture", false, "no notes-app works"); return }
        check("desk_driven_by_its_projects_session", scr.drivenBy?.work == sync.id && scr.drivenBy?.key.hasPrefix("notes-app/") == true && sync.drivenBy == nil,
              "\(scr.raw["drivenBy"] ?? "none")")
        let host = d.rows["work:\(sync.id)"], line = d.rows["work:\(scr.id)"]
        // Inside the row, under its title; the row's own title above it.
        let under: Bool = {
            guard let h = host, let l = line, l.isDescendant(of: h), let t = labels(h).first(where: { $0.stringValue == sync.title }) else { return false }
            return l.convert(l.bounds, to: nil).maxY <= t.convert(t.bounds, to: nil).minY + 1
        }()
        check("desk_driven_inside_its_row", under && findLabel(line ?? d) { $0 == scr.title } && findLabel(line ?? d) { $0.hasPrefix("waits on Sync settings") },
              "host \(host != nil) line \(line != nil) inside \(line.map { l in host.map { l.isDescendant(of: $0) } ?? false } ?? false)")
        // One row for notes-app in Working: only the row of its session carries its project's name.
        let cand = d.rows.filter { ($0.key.hasPrefix("work:") || $0.key.hasPrefix("session:")) && $0.value.window != nil && labels($0.value).contains { $0.stringValue == "notes-app" } }.map(\.value)
        let notesRows = cand.filter { c in !cand.contains { $0 !== c && c.isDescendant(of: $0) } }
        check("desk_driven_one_row_for_its_project", notesRows.count == 1, "\(notesRows.count) rows")
        // Its row in sight for the picture, and where it is in the window (the picture cropped to it after).
        if let h = host { h.scrollToVisible(h.bounds); settle(0.3) }
        check("desk_driven_row_in_sight", host.map { h in d.main.visibleRect.width > 0 && h.visibleRect.height >= h.bounds.height - 1 } ?? false,
              host.map { "\($0.convert($0.bounds, to: nil))" } ?? "none")
        deskShot("desk-driven-one-row.png")
        // A press on its line: that plan's panel, never the row's.
        if let l = line { click(l) }
        check("desk_driven_line_opens_its_plan", wait(3) { d.selected == scr.id && d.buttons["detailClose"] != nil } && d.log.contains("also \(scr.id)"), d.log.suffix(2).joined(separator: " | "))
        d.select(work: nil)
        settle(0.3)
    }

    /// Working holds only what works (2026-12-28): notes-app's plan at rest is under Idle with the plan its session
    /// drives, paper-boat's idle for days in the fold; one back to the person is in neither.
    func deskPlansAtRest(_ d: DeskView, _ hub: HubClient, syncing: HubWork?) {
        guard let st = hub.state, let sync = syncing, let boat = st.works.first(where: { $0.project == "paper-boat" && $0.state == "moving" }) else { check("desk_rest_fixture", false, "no works"); return }
        func pin(_ a: String, _ b: String) {
            var raw = st.raw
            var works = raw["works"] as? [[String: Any]] ?? [], desk = raw["desk"] as? [String: Any] ?? [:], plans = desk["plans"] as? [String: String] ?? [:]
            for i in works.indices {
                let id = works[i]["id"] as? String, driven = ((works[i]["drivenBy"] as? [String: Any])?["work"] as? String) == sync.id
                guard id == sync.id || id == boat.id || driven else { continue }
                works[i]["working"] = false
                works[i]["activeAt"] = ISO8601DateFormatter().string(from: Date(timeIntervalSinceNow: id == boat.id ? -72 * 3600 : -3 * 3600))
                plans[id ?? ""] = id == boat.id ? b : a
            }
            desk["plans"] = plans
            raw["works"] = works
            raw["desk"] = desk
            d.pinned = HubState(raw)
            settle(0.5)
        }
        func y(_ k: String) -> CGFloat? { d.rows[k].flatMap { $0.window == nil ? nil : $0.convert($0.bounds, to: nil).maxY } }
        let a = "work:\(sync.id)", b = "work:\(boat.id)", chord = d.rows.keys.first { $0.hasPrefix("session:chord-lab") } ?? ""
        check("desk_rest_hub_says_working", st.deskPlans[sync.id] == "work" && st.deskPlans[boat.id] == "work", "\(st.deskPlans)")
        pin("idle", "stale")
        check("desk_rest_under_idle", findA11y(d.main) { $0 == "\(t("desk.moving")), 1" } && findA11y(d.main) { $0 == "\(t("desk.idle")), 1" } && (y(a) ?? 0) < (y(chord) ?? -.infinity) && y(b) == nil,
              "idle \(String(describing: y(a))) working \(String(describing: y(chord))) stale \(String(describing: y(b)))")
        check("desk_rest_in_the_fold", findLabel(d.main) { $0.hasPrefix("4 sessions idle for days: ") && $0.contains("paper-boat") }, "")
        if let h = d.rows[a] { h.scrollToVisible(h.bounds); settle(0.3) }
        deskShot("desk-plans-at-rest.png")
        if let s = d.buttons["staleToggle"] { click(s) }
        check("desk_rest_fold_shows_it", wait(3) { y(b) != nil }, "")
        if let h = d.rows[b] { h.scrollToVisible(h.bounds); settle(0.3) }
        deskShot("desk-plans-at-rest-days.png")
        if let s = d.buttons["staleToggle"] { click(s) }
        pin("you", "you")
        check("desk_rest_back_to_you_in_neither", y(a) == nil && y(b) == nil, "")
        d.pinned = nil
        settle(0.5)
        check("desk_rest_working_again", y(a) != nil && y(b) != nil, "")
    }

    func deskTabMemory(_ d: DeskView, _ hub: HubClient, syncing: HubWork?, chord: String) {
        guard let w = syncing, let st = hub.state, let chatKey = d.workChatKey(st, w) else { check("desk_tab_memory_fixture", false, "no chat for notes-app's work"); return }
        d.tabChosen = .other
        d.select(work: nil)
        settle(0.3)
        func pressRow() { if let r = d.rows["work:\(w.id)"] { click(r) }; settle(0.4) }
        func close() { if let c = d.buttons["detailClose"] { click(c) } else { d.select(work: nil) }; settle(0.4) }
        // Details first, as before any choice.
        pressRow()
        check("desk_tab_plan_row_details_first", wait(3) { d.selected == w.id && d.selectedSession == nil && d.rows["tabChat"] != nil }, d.log.suffix(2).joined(separator: " | "))
        // Chat chosen in its panel, closed, pressed again: its chat.
        if let c = d.rows["tabChat"] { click(c) }
        check("desk_tab_plan_chat_chosen", wait(3) { d.selectedSession == chatKey && d.panelTab == .chat && d.tabChosen == .chat }, d.log.suffix(2).joined(separator: " | "))
        close()
        pressRow()
        check("desk_tab_plan_row_reopens_on_chat", wait(3) { d.selectedSession == chatKey && d.panelTab == .chat && d.selected == nil }, d.log.suffix(3).joined(separator: " | "))
        // A session's row with no plan follows the same choice, its panel opened anew.
        close()
        if let r = d.rows["session:\(chord)"] { click(r) }
        check("desk_tab_session_row_on_chat_too", wait(3) { d.selectedSession == chord && d.panelTab == .chat }, d.log.suffix(2).joined(separator: " | "))
        // Its other side chosen there (Working), closed: the plan's row opens on its Details again.
        if let o = d.rows["tabOther"] { click(o) }
        check("desk_tab_session_other_chosen", wait(3) { d.panelTab == .other && d.tabChosen == .other }, d.log.suffix(2).joined(separator: " | "))
        close()
        pressRow()
        check("desk_tab_plan_row_reopens_on_details", wait(3) { d.selected == w.id && d.selectedSession == nil }, d.log.suffix(2).joined(separator: " | "))
        deskShot("desk-tab-memory-details.png")
        close()
        // As a run starts it, for the checks after these: nothing chosen yet.
        d.tabChosen = .other
    }

    /// Every text label inside a view, its own included.
    private func labels(_ v: NSView) -> [NSTextField] {
        var out: [NSTextField] = []
        func walk(_ x: NSView) { if let f = x as? NSTextField { out.append(f) }; x.subviews.forEach(walk) }
        walk(v)
        return out
    }
}
