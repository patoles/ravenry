// --screen desk: the checker running (docs/CHECKER.md step 3; DeskProofs.swift;
// the checker picture C). notes-app is a git repository (checker-fixture.mjs)
// and Claude Code is a stand-in that never calls a model: it proves its second
// check at once and keeps running until it is stopped.
//
// - Off (the default): no Checker chip, no Being checked, no Check now.
// - The person turns it on in Settings (the Checker tab; not on Hand-off): the
//   hub's setting says on, Sonnet.
// - The Desk's head says "Checker on Sonnet"; Check now in a piece of work's
//   detail starts its checker: Being checked, "1 checking", its tiles (the
//   one it proved proven, the other "taking it"), its line "Sonnet, N min, Nk
//   tokens" with its cap, Stop and its budget bar.
// - Its model for one project from the head's menu: Opus, then back (Follow every project's setting).
// - Its assistant (deskCheckerAssistants): the Checker tab's Its assistant row,
//   OpenCode not installed greyed and refused, Codex picked and the model row
//   its pop-up of Codex's own list, a model picked, the chip "Codex · ...", one
//   project on Antigravity CLI from the head's menu, then following again;
//   back to Claude Code, Sonnet.
// - Stop: the run ends, the check it did not prove is unproven with why, a
//   call in Your calls; the one it proved stays proven.
// - The head's menu's Checker settings... opens Settings on the Checker tab.
// - Turned off from the head's menu: the Desk is as it was.

import AppKit

extension SelfTestBoard {
    func deskChecker(_ d: DeskView, _ hub: HubClient) {
        board.showDesk(why: "test checker")
        d.show(project: nil)
        settle(0.6)
        let sync = { hub.state?.works.first { $0.project == "notes-app" && $0.title == "Sync settings across devices" } }
        let id = sync()?.id ?? ""
        check("desk_checker_off_draws_nothing", hub.state?.checkerOn == false && d.rows["checkerChip"] == nil && !findLabel(d.main) { $0 == t("desk.beingChecked") } && d.buttons["checkNow:\(id)"] == nil,
              "on \(hub.state?.checkerOn ?? false)")

        // On, from Settings: its own tab, not Hand-off.
        let sw = board.settings
        board.openSettings("handoff")
        settle(0.4)
        check("desk_checker_not_on_handoff", sw.tab == "handoff" && sw.controls["ck:on"] == nil && sw.controls["ck:model"] == nil, sw.controls.keys.filter { $0.hasPrefix("ck:") }.joined(separator: ","))
        board.openSettings("checker")
        let row = { sw.controls["ck:on"] as? CheckRow }
        check("desk_checker_setting_drawn_off", sw.tab == "checker" && wait(8) { row()?.enabled == true && row()?.on == false }, "\(sw.ck.checker ?? [:])")
        sw.controls["ck:on"]?.scrollToVisible(sw.controls["ck:on"]?.bounds ?? .zero)
        row()?.press()
        check("desk_checker_turned_on_in_settings", sw.tab == "checker" && wait(8) { hub.state?.checkerOn == true && row()?.on == true }, "\(sw.ck.checker ?? [:]) \(sw.ck.err)")
        sw.controls["ck:model"]?.scrollToVisible(sw.controls["ck:model"]?.bounds ?? .zero)
        settingsPictures("settings-checker-on", widths: false)
        sw.window.orderOut(nil)
        board.showDesk(why: "test checker on")
        d.show(project: nil)
        settle(0.6)
        check("desk_checker_chip_says_sonnet", wait(5) { d.rows["checkerChip"]?.accessibilityLabel() == t("desk.checkerOnA11y", ["model": "Sonnet"]) }, d.rows["checkerChip"]?.accessibilityLabel() ?? "none")
        // On: a piece of work ready by its worker's lines but not by the checker's records (notes-app's phone screen,
        // proven in its brief above) is checked at once, by itself.
        let autoW = { hub.state?.works.first { ($0.checker?["why"] as? String) == "ready" && ($0.checker?["state"] as? String) == "running" } }
        check("desk_checker_starts_by_itself", wait(20) { autoW() != nil && autoW()?.checking == true }, "\(hub.state?.works.compactMap { $0.checker.map { "\($0)" } } ?? [])")
        let autoId = autoW()?.id ?? ""
        // Being checked is drawn with its first piece of work being checked, never empty.
        check("desk_being_checked_head", wait(5) { findLabel(d.main) { $0 == t("desk.beingChecked") } })

        // Check now from the work's detail: one checker at a time, so it waits.
        d.select(work: id)
        settle(0.4)
        if let b = d.buttons["checkNow:\(id)"] { pressDesk(b) } else { check("desk_check_now_button", false) }
        let ck = { hub.state?.work(id)?.checker }
        check("desk_check_now_waits_its_turn", wait(10) { ck()?["state"] as? String == "queued" && (ck()?["ahead"] as? NSNumber)?.intValue == 1 }, "\(ck() ?? [:])")
        d.select(work: nil)
        settle(0.5)
        check("desk_checking_waits_line", wait(5) { findLabel(d.main) { $0 == t("desk.checkerWaitsAhead", ["n": "1"]) } && findLabel(d) { $0 == t("desk.nChecking", ["n": "2"]) } })
        if let r = d.rows["checking:\(autoId)"] { r.scrollToVisible(r.bounds) }
        settle(0.4)
        deskShot("desk-14-two-checking.png")
        // The first one's checker stopped from its card: the one waiting starts.
        if let b = d.buttons["checkerStop:\(autoId)"] { pressDesk(b) } else { check("desk_checker_stop_first", false) }
        d.select(work: id)
        settle(0.4)
        check("desk_check_now_runs", wait(20) { hub.state?.work(id)?.checking == true && ck()?["state"] as? String == "running" }, "\(ck() ?? [:]) | \(d.log.suffix(3).joined(separator: " | "))")
        let frozen = { hub.state?.work(id)?.checks.filter { $0["frozen"] as? Bool ?? true } ?? [] }
        check("desk_checking_one_proven_one_taking_it", wait(20) {
            let cs = frozen()
            return cs.count == 2 && cs[0]["checking"] as? Bool == true && cs[1]["checking"] as? Bool != true && (cs[1]["proof"] as? [String: Any])?["state"] as? String == "proven"
        }, "\(frozen().map { "\($0["checking"] ?? "-") \(($0["proof"] as? [String: Any])?["state"] ?? "-")" })")
        check("desk_checking_tokens_counted", wait(10) { ((ck()?["tokens"] as? NSNumber)?.intValue ?? 0) > 40000 }, "\(ck()?["tokens"] ?? "-")")
        settle(0.6)
        check("desk_checking_detail_line", findLabel(d) { $0.hasPrefix("Sonnet, ") && $0.hasSuffix(" tokens") } && d.buttons["checkerStop:\(id)"] != nil)
        deskShot("desk-14-checking-detail.png")
        d.select(work: nil)
        settle(0.5)
        let text0 = frozen().first?["text"] as? String ?? ""
        check("desk_being_checked_card", wait(5) { d.rows["checking:\(id)"] != nil && d.rows["proof:\(id):0"]?.accessibilityLabel()?.hasSuffix(", \(t("desk.proofStateChecking")): \(text0)") == true && d.rows["proof:\(id):1"]?.accessibilityLabel()?.hasPrefix("Test, proven") == true },
              "\(d.rows["proof:\(id):0"]?.accessibilityLabel() ?? "none") | \(d.rows["proof:\(id):1"]?.accessibilityLabel() ?? "none")")
        check("desk_checking_line_and_chip", findLabel(d.main) { $0.hasPrefix("Sonnet, ") && $0.hasSuffix(" tokens") } && findLabel(d) { $0 == t("desk.nChecking", ["n": "1"]) } && findLabel(d.main) { $0 == t("desk.checkerCap", ["min": "30", "tokens": "200k"]) })
        check("desk_checking_accept_waits", hub.state?.work(id)?.allProven == false)
        if let r = d.rows["checking:\(id)"] { r.scrollToVisible(r.bounds) }
        settle(0.4)
        deskShot("desk-14-being-checked.png")

        // Its model for this project, from the head's menu, then back to the setting's.
        d.show(project: "notes-app")
        settle(0.5)
        if let st = hub.state {
            let m = d.checkerMenu(st)
            if let i = m.items.firstIndex(where: { $0.title == "Opus" }) { m.performActionForItem(at: i) }
        }
        check("desk_checker_model_per_project", wait(8) { hub.state?.project("notes-app")?.checkerModel == "opus" && hub.state?.project("notes-app")?.checkerOwn == true } && wait(4) { d.rows["checkerChip"]?.accessibilityLabel() == t("desk.checkerOnA11y", ["model": "Opus"]) },
              d.rows["checkerChip"]?.accessibilityLabel() ?? "none")
        // Back to every project's setting: the menu's Follow every project's setting (a project's model goes with its assistant).
        if let st = hub.state {
            let m = d.checkerMenu(st)
            if let i = m.items.firstIndex(where: { $0.title == t("desk.checkerMenuFollow") }), m.items[i].isEnabled { m.performActionForItem(at: i) } else { check("desk_checker_menu_has_follow", false, m.items.map(\.title).joined(separator: ",")) }
        }
        check("desk_checker_model_back", wait(8) { hub.state?.project("notes-app")?.checkerOwn == false })

        // The checker on every assistant (the checker picture A): Codex and Antigravity CLI are stand-ins here (they
        // answer their model lists, never a model; checker-fixture.mjs), OpenCode is not installed.
        deskCheckerAssistants(d, hub)
        // Checker settings... in the head's menu: Settings on the Checker tab.
        sw.show("handoff")
        sw.window.orderOut(nil)
        if let st = hub.state {
            let m = d.checkerMenu(st)
            if let i = m.items.firstIndex(where: { $0.title == t("desk.checkerMenuSettings") }) { m.performActionForItem(at: i) } else { check("desk_checker_menu_has_settings", false, m.items.map(\.title).joined(separator: ",")) }
        }
        check("desk_checker_menu_opens_checker_tab", wait(5) { sw.window.isVisible && sw.tab == "checker" && row() != nil } && d.log.last == "checker settings", "\(sw.tab) \(d.log.suffix(2))")
        sw.window.orderOut(nil)
        d.show(project: nil)
        settle(0.5)

        // The first one stopped above: the check it did not prove is unproven with why, the person's call.
        check("desk_checker_left_unproven_with_why", wait(8) {
            let p0 = (hub.state?.work(autoId)?.checks.first { $0["frozen"] as? Bool ?? true })?["proof"] as? [String: Any]
            return p0?["state"] as? String == "unproven" && (p0?["reason"] as? String ?? "").hasPrefix("You stopped the checker") && (hub.state?.work(autoId)?.asks.contains { ($0["why"] as? String ?? "").hasPrefix("You stopped the checker") } ?? false)
        }, "\(hub.state?.work(autoId)?.asks ?? [])")
        settle(0.6)
        check("desk_checker_call_in_your_calls", wait(5) { d.rows["hand:\(autoId):0"] != nil && findLabel(d.main) { $0.hasPrefix(t("desk.checkerCouldNot", ["why": "You stopped the checker"])) } })
        d.rows["hand:\(autoId):0"]?.scrollToVisible(d.rows["hand:\(autoId):0"]?.bounds ?? .zero)
        settle(0.3)
        deskShot("desk-14-stopped-call.png")

        // Stop the second: the check the person proved by hand at this commit keeps its proof, the other was proven
        // by this run: every check proven by the checker's records (its session still works, so not ready yet).
        if let b = d.buttons["checkerStop:\(id)"] { pressDesk(b) } else { check("desk_checker_stop_button", false) }
        check("desk_checker_stopped_all_proven", wait(15) { ck()?["state"] as? String == "stopped" && hub.state?.work(id)?.allProven == true && hub.state?.work(id)?.gatedBy == "checker" }, "\(ck() ?? [:]) \(hub.state?.work(id)?.state ?? "-")")
        check("desk_checker_kept_the_persons_proof", (frozen().first?["proof"] as? [String: Any])?["by"] as? String == "person" && (frozen().last?["proof"] as? [String: Any])?["runId"] as? String == ck()?["run"] as? String)
        d.select(work: id)
        settle(0.6)
        deskShot("desk-14-proven-by-checker.png")
        d.select(work: nil)
        settle(0.3)

        // Off again, from the head's menu: the Desk as it was.
        if let st = hub.state {
            let m = d.checkerMenu(st)
            if let i = m.items.firstIndex(where: { $0.title == t("desk.checkerMenuTurnOff") }) { m.performActionForItem(at: i) }
        }
        check("desk_checker_off_again", wait(8) { hub.state?.checkerOn == false } && wait(5) { d.rows["checkerChip"] == nil && !self.findLabel(d.main) { $0 == t("desk.beingChecked") } })
        // The Checker tab's row is a switch (SelfTestSwitches.swift): a click turns it on, Space off again, each saved at the hub.
        board.openSettings("checker")
        let ok = switchCheck(sw, "ck:on")
        check("desk_checker_switch_saved_at_the_hub", ok && wait(8) { hub.state?.checkerOn == false })
        sw.window.orderOut(nil)
    }
}

extension SelfTestBoard {
    func deskCheckerAssistants(_ d: DeskView, _ hub: HubClient) {
        let sw = board.settings
        board.openSettings("checker")
        let assistants = { (sw.ck.checker?["assistants"] as? [[String: Any]]) ?? [] }
        let installed = { (k: String) in assistants().first { $0["id"] as? String == k }?["installed"] as? Bool }
        check("desk_checker_assistants_listed", wait(8) { assistants().compactMap { $0["id"] as? String } == ["claude", "codex", "antigravity", "opencode"] && installed("codex") == true && installed("opencode") == false && sw.controls["ck:assistant"] != nil },
              "\(assistants().map { "\($0["id"] ?? "-"):\($0["installed"] ?? "-")" })")
        let oc = sw.controls["ck:assistant:opencode"] as? TapBox
        check("desk_checker_not_installed_greyed", oc != nil && oc?.isAccessibilityEnabled() == false && findLabel(sw.window.contentView ?? NSView()) { $0 == t("ck.notInstalled", ["names": "OpenCode"]) })
        oc?.press()
        settle(0.8)
        var refused: (Int, String) = (0, "")
        hub.post("/api/settings/checker", ["assistant": "opencode"]) { code, j in refused = (code, j["error"] as? String ?? "") }
        check("desk_checker_not_installed_refused", wait(5) { refused.0 != 0 } && refused.0 == 409 && refused.1.contains("not installed") && (hub.state?.checker?["assistant"] as? String ?? "claude") == "claude", "\(refused)")
        (sw.controls["ck:assistant:codex"] as? TapBox)?.press()
        check("desk_checker_assistant_picked", wait(8) { hub.state?.checker?["assistant"] as? String == "codex" && sw.ck.checker?["assistant"] as? String == "codex" && hub.state?.checker?["model"] is NSNull }, "\(hub.state?.checker ?? [:])")
        let titles = { sw.checkerModelItems().map { $0.1 } }
        check("desk_checker_model_list_follows", wait(8) { sw.controls["ck:model"] is PopBox && titles() == ["Codex's default", "Stand-in 1", "Stand-in 2"] && sw.checkerModelItems().first?.2 == true }, titles().joined(separator: ","))
        sw.controls["ck:assistant"]?.scrollToVisible(sw.controls["ck:assistant"]?.bounds ?? .zero)
        settingsPictures("settings-checker-codex", widths: false)
        sw.checkerPickModel("Stand-in 1")
        check("desk_checker_model_picked", wait(8) { hub.state?.checker?["model"] as? String == "gpt-stand-in-1" && sw.checkerModelItems().first { $0.2 }?.1 == "Stand-in 1" }, "\(hub.state?.checker?["model"] ?? "-")")
        check("desk_checker_hint_says_assistant", wait(5) { self.findLabel(sw.window.contentView ?? NSView()) { $0.contains(t("ck.runsOn", ["assistant": "Codex", "model": "Stand-in 1"])) } })
        sw.window.orderOut(nil)
        board.showDesk(why: "test checker assistants")
        d.show(project: nil)
        settle(0.6)
        let chip = { d.rows["checkerChip"]?.accessibilityLabel() ?? "none" }
        let says = { (v: String) in t("desk.checkerOnA11y", ["model": v]) }
        check("desk_checker_chip_codex", wait(5) { chip() == says("Codex · Stand-in 1") }, chip())
        deskShot("desk-14-checker-codex.png")
        // One project on another assistant from the head's menu, then back to every project's setting.
        d.show(project: "notes-app")
        settle(0.5)
        if let st = hub.state {
            let m = d.checkerMenu(st)
            let ocItem = m.items.first { $0.title.hasPrefix("OpenCode") }
            check("desk_checker_menu_assistants", m.items.first?.title == t("desk.checkerMenuAssistant", ["scope": "notes-app"]) && m.items.first { $0.title == "Codex" }?.state == .on && ocItem?.isEnabled == false && m.items.contains { $0.title == "Stand-in 1" && $0.state == .on },
                  m.items.map { "\($0.title)\($0.state == .on ? "*" : "")\($0.isEnabled ? "" : "-")" }.joined(separator: ","))
            if let i = m.items.firstIndex(where: { $0.title == "Antigravity CLI" }) { m.performActionForItem(at: i) }
        }
        check("desk_checker_project_assistant", wait(8) { hub.state?.project("notes-app")?.checkerAssistant == "antigravity" && hub.state?.project("notes-app")?.checkerOwn == true } && wait(5) { chip() == says("Antigravity · Antigravity CLI's default") }, chip())
        if let st = hub.state {
            let m = d.checkerMenu(st)
            check("desk_checker_menu_models_follow", m.items.contains { $0.title == "Stand-in Flash" } && !m.items.contains { $0.title == "Stand-in 1" }, m.items.map(\.title).joined(separator: ","))
            if let i = m.items.firstIndex(where: { $0.title == t("desk.checkerMenuFollow") }) { m.performActionForItem(at: i) }
        }
        check("desk_checker_project_follows_again", wait(8) { hub.state?.project("notes-app")?.checkerOwn == false && hub.state?.project("notes-app")?.checkerAssistant == "codex" } && wait(5) { chip() == says("Codex · Stand-in 1") }, chip())
        // Back to Claude Code, Sonnet, for what follows.
        var back = 0
        hub.post("/api/settings/checker", ["assistant": "claude"]) { code, _ in back = code }
        check("desk_checker_back_to_claude", wait(5) { back == 200 } && wait(8) { hub.state?.checker?["assistant"] as? String == "claude" && hub.state?.checker?["model"] as? String == "sonnet" } && wait(5) { chip() == says("Sonnet") }, chip())
        d.show(project: nil)
        settle(0.4)
    }
}
