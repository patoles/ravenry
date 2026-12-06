// Rules with the decisions, drawn by the Desk (docs/NAVIGATION.md step 5,
// DeskRules.swift): --screen home (rules_*), on the home screen's board, and
// --screen decisions (dec_desk_*), on the ledger of decisions-fixture.mjs.
// Each control pressed as the person would, what the hub then holds (the
// rules file, the ledger) read back.

import AppKit

extension SelfTestBoard {
    private func rulesRows(_ d: DeskView) -> [[String: Any]] { d.deskPages.rules?["rows"] as? [[String: Any]] ?? [] }
    private func ledger() -> [[String: Any]] { (ideasGet("/api/decisions?all=1")?["decisions"] as? [[String: Any]]) ?? [] }

    /// --screen home: Rules from the sidebar; Add a rule written into CLAUDE.md; its Edit; a decision added, taken back
    /// with Undo and brought back; the tabs, the project menu and the search.
    func homeRules(_ d: DeskView, _ hub: HubClient) {
        let b = board
        d.show(project: nil)
        _ = wait(3) { b.deskShown && d.page == nil }
        if let r = d.rows["page:rules"] { click(r) }
        let opened = wait(8) { d.page == "rules" && d.deskPages.rules != nil }
        settle(0.6)
        check("rules_opens_from_sidebar", opened && d.pageView == nil && b.deskFiles.superview == nil && !d.main.isHidden && d.rows["page:rules"]?.fill == "card"
              && findLabel(d.top) { $0 == t("rules.title") } && findLabel(d.main) { $0 == t("rules.foot") }, "page \(d.page ?? "-") data \(d.deskPages.rules != nil)")
        check("rules_head_and_tabs", ["rules:search", "rules:project", "rules:add", "rules:tab:all", "rules:tab:rules", "rules:tab:decisions", "rules:tab:suggested", "rules:tab:replaced"].allSatisfy { d.buttons[$0] != nil }
              && d.buttons["rules:tab:all"]?.on == true, d.buttons.keys.filter { $0.hasPrefix("rules:") }.sorted().joined(separator: ","))

        // Add a rule, for every project: one line at the end of the global CLAUDE.md, under "Added from the board".
        if let a = d.buttons["rules:add"] { pressDesk(a) }
        _ = wait(3) { d.fields["rules:edit:add"] != nil }
        d.deskPages.texts["rules:edit:add"] = "Name the screenshot after the screen it shows."
        if let sv = d.buttons["rules:addSave"] { pressDesk(sv) }
        let ruleRow = { self.rulesRows(d).first { $0["kind"] as? String == "rule" && $0["text"] as? String == "Name the screenshot after the screen it shows." } }
        check("rules_add_a_rule", wait(10) { ruleRow() != nil } && (ruleRow()?["projects"] as? [String])?.isEmpty == true && ruleRow()?["path"] as? String == "~/.claude/CLAUDE.md",
              "\(ruleRow() ?? [:])")
        let rid = ruleRow()?["id"] as? String ?? "-"
        // Edit: that line alone rewritten.
        if let e = (wait(4) { d.buttons["rules:edit:\(rid)"] != nil } ? d.buttons["rules:edit:\(rid)"] : nil) { pressDesk(e) }
        _ = wait(3) { d.fields["rules:edit:\(rid)"] != nil }
        d.deskPages.texts["rules:edit:\(rid)"] = "Name each screenshot after the screen it shows."
        if let sv = d.buttons["rules:editSave:\(rid)"] { pressDesk(sv) }
        check("rules_edit_a_rule", wait(10) { self.rulesRows(d).contains { $0["text"] as? String == "Name each screenshot after the screen it shows." } && !self.rulesRows(d).contains { $0["id"] as? String == rid } },
              d.log.suffix(3).joined(separator: " | "))
        homeShot("rules-mac.png")

        // A decision, added here: Decision on the Decisions tab ("N hold"), Undo takes it back in place (the ledger no
        // longer has it), Bring it back writes it again.
        if let a = d.buttons["rules:add"] { pressDesk(a) }
        _ = wait(3) { d.buttons["rules:addKind:decision"] != nil }
        if let k = d.buttons["rules:addKind:decision"] { pressDesk(k) }
        d.deskPages.texts["rules:edit:add"] = "The boat stays paper white in the rain."
        d.deskPages.addProject = "paper-boat"
        if let sv = d.buttons["rules:addSave"] { pressDesk(sv) }
        let dec = { self.rulesRows(d).first { $0["kind"] as? String == "decision" && $0["text"] as? String == "The boat stays paper white in the rain." } }
        check("rules_add_a_decision", wait(10) { dec() != nil } && (dec()?["projects"] as? [String]) == ["paper-boat"] && ledger().contains { $0["quote"] as? String == "The boat stays paper white in the rain." })
        let did = dec()?["id"] as? String ?? "-"
        d.rulesFilter(tab: "decisions")
        let holds = ((d.deskPages.rules?["counts"] as? [String: Any])?["decisions"] as? NSNumber)?.intValue ?? -1
        check("rules_decisions_tab", wait(4) { d.deskPages.ruleRows[did] != nil } && d.buttons["rules:tab:decisions"]?.title.hasSuffix(t("rules.hold", ["n": "\(holds)"])) == true
              && d.rulesShown().allSatisfy { $0["tab"] as? String == "decisions" }, d.buttons["rules:tab:decisions"]?.title ?? "-")
        if let u = d.buttons["rules:undo:\(did)"] { pressDesk(u) }
        check("rules_undo_takes_it_back", wait(10) { !self.ledger().contains { $0["id"] as? String == did } } && wait(4) { d.buttons["rules:bringBack:\(did)"] != nil } && d.deskPages.ruleRows[did] != nil,
              d.log.suffix(3).joined(separator: " | "))
        homeShot("rules-mac-taken-back.png")
        if let bb = d.buttons["rules:bringBack:\(did)"] { pressDesk(bb) }
        check("rules_bring_it_back", wait(10) { self.ledger().contains { $0["quote"] as? String == "The boat stays paper white in the rain." } } && wait(6) { d.deskPages.takenBack[did] == nil })
        // The project menu: paper-boat's rows and the ones for every project; the search: every word in a row's words.
        d.rulesFilter(tab: "all", project: "paper-boat")
        let shownP = d.rulesShown()
        check("rules_project_menu", !shownP.isEmpty && shownP.allSatisfy { ($0["projects"] as? [String] ?? []).isEmpty || ($0["projects"] as? [String] ?? []).contains("paper-boat") }
              && shownP.contains { $0["text"] as? String == "The boat stays paper white in the rain." }, "\(shownP.count)")
        d.rulesFilter(project: "")
        if let s = d.buttons["rules:search"] { pressDesk(s) }
        _ = wait(3) { d.fields["rules:search"] != nil }
        d.deskPages.rulesSearch = "SCREENSHOT each"
        d.signature = ""; d.update(hub.state)
        check("rules_search", d.rulesShown().count == 1 && d.rulesShown().first?["kind"] as? String == "rule", "\(d.rulesShown().map { $0["text"] ?? "" })")
        d.deskPages.rulesSearch = ""; d.deskPages.searchOpen = false
        d.rulesFilter(tab: "suggested")
        check("rules_suggested_tab", wait(3) { d.buttons["rules:tab:suggested"]?.on == true } && d.rulesShown().allSatisfy { $0["kind"] as? String == "suggested" })
        d.rulesFilter(tab: "all")
        d.show(project: nil)
    }

    /// --screen decisions, the Desk's Rules on the same ledger: what holds and what was replaced, Undo inside an agent's
    /// minute through the ledger's Undo, after it through Remove, both crossed out in place, Bring it back, Edit.
    func decDesk() {
        let b = board
        let d = b.desk
        b.showDesk(why: "test")
        _ = wait(3) { b.deskShown }
        d.showRules(tab: "decisions")
        check("dec_desk_rules_drawn", wait(8) { d.deskPages.rules != nil && d.page == "rules" } && wait(4) { !d.deskPages.ruleRows.isEmpty })
        let page = ideasGet("/api/decisions?page=1&show=now") ?? [:]
        let counts = d.deskPages.rules?["counts"] as? [String: Any] ?? [:]
        check("dec_desk_holds_and_replaced", (counts["decisions"] as? NSNumber)?.intValue == (page["active"] as? NSNumber)?.intValue && (counts["replaced"] as? NSNumber)?.intValue == (page["replaced"] as? NSNumber)?.intValue,
              "\(counts) vs \(page["active"] ?? "-")/\(page["replaced"] ?? "-")")
        // Every kind on one page, for the picture: a rule written here, the ledger's decisions and replaced ones as they
        // are, and two suggestions in the hub's own shape (this board's sessions and memory hold none: its projects live
        // in the repository's .tmp, which the suggestions never read).
        ideasPost("/api/rules/add", ["text": "Water the beds before eight in the morning."])
        // A decision replaced by a newer one, through the ledger (its Replaced row, struck).
        let first = ideasPost("/api/decisions/add", ["quote": "The tomatoes go in the north bed.", "project": "garden-planner"])
        if let fid = (first.1["decision"] as? [String: Any])?["id"] as? String {
            ideasPost("/api/decisions/add", ["quote": "The tomatoes go in the south bed, it has the sun.", "project": "garden-planner", "overrides": [fid]])
        }
        d.fetchRules(force: true)
        _ = wait(8) { self.rulesRows(d).contains { $0["kind"] as? String == "rule" } && self.rulesRows(d).contains { $0["kind"] as? String == "replaced" } }
        if var page = d.deskPages.rules {
            let sugg: [[String: Any]] = [
                ["kind": "suggested", "tab": "suggested", "from": "repeat", "id": "pic-repeat", "text": "You said 4 times: \"test the installed app before handing over\"", "rule": "Test the installed app before handing over",
                 "projects": [String](), "scopeName": "garden-planner", "meta": ["in 3 sessions, last on 5 Dec", "No rule says this yet."], "button": "Add rule", "action": "add",
                 "preview": ["next": "Test the installed app before handing over.", "nextLabel": "It will say"]],
                ["kind": "suggested", "tab": "suggested", "from": "memory", "id": "pic-memory", "text": "Sow the beans after the last frost", "rule": "Sow the beans after the last frost",
                 "projects": [String](), "scopeName": "garden-planner", "meta": ["Only in garden-planner memory, so a session in any other project never sees it."], "localLabel": "garden-planner only"],
            ]
            page["rows"] = sugg + ((page["rows"] as? [[String: Any]]) ?? [])
            d.deskPages.rules = page
            d.deskPages.rulesSig = "picture"
            d.deskPages.rulesAsked = Date().addingTimeInterval(30)
            // garden-planner's rows and the ones for every project: every kind in one window.
            d.rulesFilter(tab: "all", project: "garden-planner")
            settle(0.8)
            let kinds = Set(d.rulesShown().compactMap { $0["kind"] as? String })
            check("dec_desk_every_kind_drawn", ["rule", "decision", "suggested", "replaced"].allSatisfy { kinds.contains($0) } && d.buttons["rules:global:pic-memory"] != nil && d.buttons["rules:suggest:pic-repeat"] != nil, "\(kinds)")
            picture("rules-mac-every-kind.png")
            d.rulesFilter(project: "")
            d.deskPages.rulesAsked = .distantPast
            d.fetchRules(force: true)
            _ = wait(6) { !self.rulesRows(d).contains { $0["id"] as? String == "pic-memory" } }
        }
        d.rulesFilter(tab: "replaced")
        let nReplaced = ((d.deskPages.rules?["counts"] as? [String: Any])?["replaced"] as? NSNumber)?.intValue ?? 0
        check("dec_desk_replaced_tab", wait(3) { d.rulesShown().allSatisfy { $0["kind"] as? String == "replaced" } && d.rulesShown().count == nReplaced } && d.rulesShown().allSatisfy { ($0["meta"] as? [String] ?? []).contains { $0.hasPrefix("by \u{201C}") || $0.hasPrefix("by \"") } },
              "\(d.rulesShown().map { $0["meta"] ?? "" })")
        settle(0.5)
        picture("rules-mac-replaced.png")
        // A decision saved a moment ago by a program (its minute to undo): Undo posts the ledger's Undo.
        let r = ideasPost("/api/decisions/record", ["quote": "Sow the beans after the last frost.", "project": "garden-planner"])
        let liveId = (r.1["decision"] as? [String: Any])?["id"] as? String ?? "-"
        d.rulesFilter(tab: "decisions")
        d.fetchRules(force: true)
        _ = wait(8) { d.buttons["rules:undo:\(liveId)"] != nil }
        var s = b.hub.sent.count
        if let u = d.buttons["rules:undo:\(liveId)"] { pressDesk(u) }
        check("dec_desk_undo_inside_its_minute", wait(6) { self.sentSince(s).contains("POST /api/decisions/undo") } && wait(8) { !self.ledger().contains { $0["id"] as? String == liveId } } && wait(4) { d.buttons["rules:bringBack:\(liveId)"] != nil },
              "\(r.0) \(sentSince(s))")
        // An older one: Undo removes it (what it replaced holds again), crossed out in place.
        let old = d.rulesShown().first { $0["kind"] as? String == "decision" && ($0["undoUntil"] as? String) == nil && !(($0["replaces"] as? [Any]) ?? []).isEmpty } ?? d.rulesShown().first { $0["kind"] as? String == "decision" && ($0["undoUntil"] as? String) == nil }
        let oid = old?["id"] as? String ?? "-"
        s = b.hub.sent.count
        if let u = d.buttons["rules:undo:\(oid)"] { pressDesk(u) }
        check("dec_desk_undo_after_its_minute_removes", wait(6) { self.sentSince(s).contains("POST /api/decisions/remove") } && wait(8) { !self.ledger().contains { $0["id"] as? String == oid } } && wait(4) { d.buttons["rules:bringBack:\(oid)"] != nil },
              "\(oid) \(sentSince(s))")
        picture("dec-desk-taken-back.png")
        if let bb = d.buttons["rules:bringBack:\(oid)"] { pressDesk(bb) }
        check("dec_desk_bring_it_back", wait(8) { self.ledger().contains { $0["quote"] as? String == old?["text"] as? String } })
        // Edit, in place: its words.
        d.fetchRules(force: true)
        let e0 = d.rulesShown().first { $0["kind"] as? String == "decision" && $0["takenBack"] as? Bool != true }
        let eid = e0?["id"] as? String ?? "-"
        _ = wait(6) { d.buttons["rules:edit:\(eid)"] != nil }
        if let e = d.buttons["rules:edit:\(eid)"] { pressDesk(e) }
        _ = wait(3) { d.fields["rules:edit:\(eid)"] != nil }
        d.deskPages.texts["rules:edit:\(eid)"] = (e0?["text"] as? String ?? "") + " Always."
        if let sv = d.buttons["rules:editSave:\(eid)"] { pressDesk(sv) }
        check("dec_desk_edit", wait(8) { self.ledger().contains { $0["id"] as? String == eid && ($0["quote"] as? String ?? "").hasSuffix(" Always.") } }, "\(eid) field \(d.fields["rules:edit:\(eid)"] != nil) \(d.log.suffix(3))")
        // A notice's Show with Open on: Desk lands on Rules, Decisions, that decision lit.
        d.showRules(lit: eid)
        check("dec_desk_show_lights_it", d.page == "rules" && d.deskPages.rulesTab == "decisions" && wait(4) { d.deskPages.ruleRows[eid] != nil } && (d.deskPages.ruleRows[eid] as? Box)?.fill == "work-t")
        d.show(project: nil)
        b.hideDesk(why: "test")
    }
}
