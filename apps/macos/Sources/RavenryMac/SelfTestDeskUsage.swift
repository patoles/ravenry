// --screen desk (SelfTestBoard): the plan usage meter (the plan usage picture A). The test's hub reads Claude Code's
// numbers from a stand-in for its get_usage (desk-fixture.mjs deskUsage: Max plan, 5-hour 34%, Weekly 62%) and a
// Codex rollout's (Free plan, 30-day 2%, notes-app):
//
// - the chip sits in the header beside Workers on, the tightest window: "62%" and "Claude Code, week", its bar;
// - the stand-in was asked as the hub asks Claude Code: initialize then get_usage with skip_behaviors, no turn;
// - pressed, its popover: "Plan usage", each assistant's name, plan and when read ("read HH:MM, notes-app" for Codex),
//   each window with its percent and "resets ..." in this Mac's clock; the chip ringed in blue while it shows;
// - OpenCode's and Antigravity CLI's rows say they give no number (the hub's words, the picture's four assistants);
// - nothing known: "Plan usage" with a dashed bar; nothing sent (only OpenCode or Antigravity CLI): no chip.

import AppKit

extension SelfTestBoard {
    func deskUsage(_ d: DeskView, _ hub: HubClient) {
        board.showDesk(why: "test usage")
        d.pinned = nil
        d.select(session: nil)
        d.show(project: nil)
        size(1440, 900)
        settle(0.5)
        let usage = { hub.state?.raw["usage"] as? [String: Any] }
        check("desk_usage_from_the_hub", wait(30) { ((usage()?["tightest"] as? [String: Any])?["percent"] as? Int) == 62 && (usage()?["assistants"] as? [[String: Any]])?.count ?? 0 >= 2 },
              (try? JSONSerialization.data(withJSONObject: usage() ?? [:])).map { String(decoding: $0, as: UTF8.self) } ?? "none")
        let asked = ask(["do": "usage-asked"])?["asked"] as? [[String: Any]] ?? []
        check("desk_usage_asked_as_claude_code_is", asked.contains { ($0["request"] as? String) == "initialize" } && asked.contains { ($0["request"] as? String) == "get_usage" && ($0["skip"] as? Bool) == true }
              && !asked.contains { $0["notControl"] != nil } && asked.contains { (($0["argv"] as? [String]) ?? []).contains("--no-session-persistence") && !(($0["argv"] as? [String]) ?? []).contains("--bare") },
              "\(asked)")
        _ = wait(5) { d.rows["usageChip"] != nil }
        let chip = d.rows["usageChip"]
        check("desk_usage_chip_tightest", chip.map { c in findLabel(c) { $0 == "62%" } && findLabel(c) { $0 == "Claude Code, week" } } == true,
              chip.map { textFields($0).map(\.stringValue).joined(separator: " | ") } ?? "no chip")
        // Beside Workers on, before it.
        if let c = chip, let w = textFields(d.top).first(where: { $0.stringValue.hasPrefix(t("desk.workersOn")) }) {
            check("desk_usage_chip_beside_workers_on", c.convert(c.bounds, to: nil).maxX < w.convert(w.bounds, to: nil).minX, "\(c.convert(c.bounds, to: nil).integral) \(w.convert(w.bounds, to: nil).integral)")
        }
        deskShot("usage-mac-chip.png")
        if let c = chip as? DeskPress { c.onPress?() }
        settle(0.5)
        let v = d.usageView
        let labels = v.map { textFields($0).map(\.stringValue) } ?? []
        let reset5 = DeskUsage.when((((usage()?["assistants"] as? [[String: Any]])?.first?["windows"] as? [[String: Any]])?.first?["resetsAt"] as? String)) ?? "?"
        check("desk_usage_popover_open", d.usagePop?.isShown == true && labels.contains("Plan usage") && labels.contains("Each assistant's own numbers, as it last said them"), labels.joined(separator: " | "))
        check("desk_usage_popover_claude_code", ["Claude Code", "Max plan", "5-hour", "34%", "resets \(reset5)", "Weekly", "62%"].allSatisfy { labels.contains($0) } && labels.contains { $0.hasPrefix("read ") && !$0.contains(",") },
              labels.joined(separator: " | "))
        check("desk_usage_popover_codex", ["Codex", "Free plan", "30-day", "2%"].allSatisfy { labels.contains($0) } && labels.contains { $0.hasPrefix("read ") && $0.hasSuffix(", notes-app") }, labels.joined(separator: " | "))
        check("desk_usage_chip_ringed_while_open", (d.rows["usageChip"]?.subviews.first as? Box)?.ring == "work")
        deskShot("usage-mac-popover.png")
        d.usagePop?.performClose(nil)
        settle(0.4)
        check("desk_usage_closed_ring_back", d.usagePop?.isShown != true && (d.rows["usageChip"]?.subviews.first as? Box)?.ring == "sep")

        // The picture's four assistants: OpenCode and Antigravity CLI in use, their rows' words.
        guard var raw = hub.state?.raw, var u = usage() else { return }
        var rows = u["assistants"] as? [[String: Any]] ?? []
        rows += [["id": "opencode", "name": "OpenCode", "none": "OpenCode gives no number. It says so only when it runs out, with when it tries again."],
                 ["id": "antigravity", "name": "Antigravity CLI", "none": "Antigravity CLI gives no number. Only its quota words when it runs out."]]
        u["assistants"] = rows
        raw["usage"] = u
        d.pinned = HubState(raw)
        settle(0.5)
        if let c = d.rows["usageChip"] as? DeskPress { c.onPress?() }
        settle(0.5)
        let all = d.usageView.map { textFields($0).map(\.stringValue) } ?? []
        check("desk_usage_popover_no_number_rows", all.contains("OpenCode") && all.contains("Antigravity CLI") && all.contains { $0.hasPrefix("OpenCode gives no number") } && all.contains { $0.hasPrefix("Antigravity CLI gives no number") }, all.joined(separator: " | "))
        deskShot("usage-mac-popover-four.png")
        d.usagePop?.performClose(nil)
        settle(0.3)

        // A model's own weekly window (get_usage's model_scoped, "Weekly, Fable"), the tightest: the chip says it whole,
        // "91%" and "Claude Code, week, Fable"; the popover's row says "Weekly, Fable" whole, its bar and percent beside it.
        var fu = u
        fu["tightest"] = ["assistant": "claude", "name": "Claude Code", "short": "week, Fable", "label": "Weekly, Fable", "percent": 91]
        fu["assistants"] = [["id": "claude", "name": "Claude Code", "plan": "Max plan", "at": ISO8601DateFormatter().string(from: Date()),
                             "windows": [["key": "seven_day", "label": "Weekly", "short": "week", "percent": 82] as [String: Any],
                                         ["key": "seven_day:Fable", "label": "Weekly, Fable", "short": "week, Fable", "percent": 91]]] as [String: Any],
                            ["id": "codex", "name": "Codex", "plan": "Free plan", "windows": [["key": "w43200", "label": "30-day", "short": "30 d", "percent": 2] as [String: Any]]]]
        raw["usage"] = fu
        d.pinned = HubState(raw)
        settle(0.5)
        func whole(_ f: NSTextField) -> Bool { f.frame.width + 0.5 >= ceil(f.intrinsicContentSize.width) - 0.5 }
        let fchip = d.rows["usageChip"]
        let fchipWords = fchip.map { textFields($0).filter { $0.stringValue == "Claude Code, week, Fable" } } ?? []
        check("desk_usage_chip_model_window_whole", fchip.map { c in findLabel(c) { $0 == "91%" } } == true && fchipWords.count == 1 && fchipWords.allSatisfy(whole) && !(fchip?.isHiddenOrHasHiddenAncestor ?? true),
              fchip.map { textFields($0).map { "\($0.stringValue) \(Int($0.frame.width))/\(Int($0.intrinsicContentSize.width))" }.joined(separator: " | ") } ?? "no chip")
        deskShot("usage-mac-chip-fable.png")
        if let c = d.rows["usageChip"] as? DeskPress { c.onPress?() }
        settle(0.5)
        let fl = d.usageView.map { textFields($0) } ?? []
        let fable = fl.filter { $0.stringValue == "Weekly, Fable" }
        check("desk_usage_popover_model_window_whole", fable.count == 1 && fable.allSatisfy(whole) && fl.contains { $0.stringValue == "91%" } && fl.contains { $0.stringValue == "82%" },
              fl.map { "\($0.stringValue) \(Int($0.frame.width))/\(Int($0.intrinsicContentSize.width))" }.joined(separator: " | "))
        deskShot("usage-mac-popover-fable.png")
        d.usagePop?.performClose(nil)
        settle(0.3)

        // Nothing known: "Plan usage", its bar dashed.
        raw["usage"] = ["title": "Plan usage", "sub": "Each assistant's own numbers, as it last said them", "tightest": NSNull(), "assistants": [] as [Any],
                        "empty": ["chip": "Plan usage", "line": "Plan usage: no number yet. Ravenry reads it from Claude Code every 10 minutes.", "why": "No assistant has said one yet (Ravenry reads Claude Code's every 10 minutes, Codex's when its worker starts or a Codex session answers)."]]
        d.pinned = HubState(raw)
        settle(0.5)
        let none = d.rows["usageChip"]
        func bars(_ v: NSView) -> [DeskUsageBar] { ((v as? DeskUsageBar).map { [$0] } ?? []) + v.subviews.flatMap(bars) }
        check("desk_usage_chip_no_number", none.map { c in findLabel(c) { $0 == "Plan usage" } && !findLabel(c) { $0.hasSuffix("%") } && bars(c).first?.percent == nil } == true,
              none.map { textFields($0).map(\.stringValue).joined(separator: " | ") } ?? "no chip")
        deskShot("usage-mac-no-number.png")
        // Nothing sent (only OpenCode or Antigravity CLI work): no chip.
        raw["usage"] = NSNull()
        d.pinned = HubState(raw)
        settle(0.4)
        check("desk_usage_no_chip_when_none", d.rows["usageChip"] == nil)
        d.pinned = nil
        settle(0.5)
    }
}
