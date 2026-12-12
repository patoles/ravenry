// --screen runflow (scripts/sidetest.mjs, hub/tools/approvedrun-fixture.mjs): the Desk's sidebar through an
// approved command's run, on the three states this tree's hub builds (RAVENRY_MAC_RUN_STATES): jump-game's session
// asks to run `bash build.sh` (Needs you, its call), the card answered and the command running in the pane Ravenry
// opened for it (Working, its Now line "Running bash build.sh"), the command ended (its own state again: it handed
// back, Needs you). In each, an idle project with past activity says its time and sorts by it, one whose session ended
// too; only one where nothing ran is Quiet, after them. 2026-12-12: a project of the person's, its card answered minutes
// before, sat in Idle with no time, by name among the projects never used.

import AppKit

extension SelfTestBoard {
    func screenRunFlow() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1280, 900)
        let d = board.desk
        let env = ProcessInfo.processInfo.environment
        guard let file = env["RAVENRY_MAC_RUN_STATES"], let data = FileManager.default.contents(atPath: file),
              let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let phases = j["phases"] as? [[String: Any]], phases.count == 3 else {
            return check("runflow_states", false, "no states in RAVENRY_MAC_RUN_STATES")
        }
        _ = wait(20) { self.board.hub.state != nil }
        board.showDesk(why: "selftest runflow")
        settle(0.6)
        check("runflow_desk_shown", board.deskShown && !d.isHidden)
        let a11y = { (id: String) in d.rows["project:\(id)"]?.accessibilityLabel() ?? "none" }
        // Where a project's row sits, top to bottom in the sidebar's list.
        let y = { (id: String) -> CGFloat in d.rows["project:\(id)"].map { $0.convert($0.bounds, to: d.nav.documentView).minY } ?? -1 }
        // The group heads drawn, top to bottom, as the sidebar says them ("NEEDS YOU", "PROJECTS · WORKING", "IDLE").
        let heads = { () -> [String] in
            self.textFields(d.nav).filter { $0.stringValue == $0.stringValue.uppercased() && $0.stringValue.rangeOfCharacter(from: .letters) != nil && !$0.isHiddenOrHasHiddenAncestor }
                .sorted { $0.convert($0.bounds, to: d.nav.documentView).minY < $1.convert($1.bounds, to: d.nav.documentView).minY }.map(\.stringValue)
        }
        let running = "Running bash build.sh"
        for phase in phases {
            let name = phase["name"] as? String ?? "?"
            d.pinned = HubState(phase)
            d.host?.setIdleOpen(true)
            settle(0.6)
            let jump = a11y("jump-game")
            switch name {
            case "asked":
                check("runflow_asked_needs_you", jump == "jump-game, \(t("desk.oneCall"))" && heads().first?.hasSuffix(t("nav.needsYou").uppercased()) == true, "\(jump) | \(heads())")
            case "running":
                // Working, never Needs you nor Quiet; the Desk's moving row says the command.
                check("runflow_running_is_working", jump == "jump-game, \(t("desk.working"))" && !heads().contains { $0.hasSuffix(t("nav.needsYou").uppercased()) } && heads().contains { $0.hasSuffix(t("nav.working").uppercased()) }, "\(jump) | \(heads())")
                check("runflow_running_now_line", wait(3) { self.findLabel(d.main) { $0 == running } }, textFields(d.main).map(\.stringValue).filter { !$0.isEmpty }.prefix(30).joined(separator: " | "))
                check("runflow_running_no_wants_to_run", !findLabel(d) { $0.contains("Wants to run") })
            case "ended":
                check("runflow_ended_own_state", jump == "jump-game, \(t("desk.oneCall"))" && heads().first?.hasSuffix(t("nav.needsYou").uppercased()) == true, "\(jump) | \(heads())")
            default: break
            }
            // Idle: map-sketch (2 d) then song-book (its session ended, 4 d), each with its time; tide-tables (nothing
            // ever ran) Quiet, after them.
            let m = a11y("map-sketch"), s = a11y("song-book"), q = a11y("tide-tables")
            check("runflow_\(name)_idle_times", m == "map-sketch, idle 2 d" && s == "song-book, idle 4 d" && q == "tide-tables, \(t("desk.quiet"))"
                  && y("map-sketch") >= 0 && y("map-sketch") < y("song-book") && y("song-book") < y("tide-tables"), "\(m) | \(s) | \(q) | \(y("map-sketch")) \(y("song-book")) \(y("tide-tables"))")
            deskShot("runflow-\(name).png")
        }
        d.pinned = nil
        settle(0.3)
    }
}
