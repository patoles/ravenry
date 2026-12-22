// --screen newwork (scripts/sidetest.mjs): New work's New project... (the person's picture A, 2026-12-12), driven as
// the person would on the demo hub, its projects root and its planner stand-ins in the test's .tmp:
//
// - the In menu: the projects, a line, then New project... last (A1);
// - picked: the menu reads New project, Talk's strip under it, the name from the sentence, the folder
//   ~/Projects/<slug> with "new folder, with its brief" and Change (A2); the name follows the sentence until he types
//   his own, and the folder follows the name;
// - Cancel there makes nothing;
// - a folder there with files in it: Draft the plan is refused in the strip, in red, nothing made (A3);
// - Draft the plan makes the project under the projects root with its brief, then the draft comes back in it, the
//   menu picking it as a project there is;
// - Change: Finder's dialog (answered here) puts the new folder in the folder picked, and Draft the plan makes it there;
// - two projects of one name (2026-12-22): both are in the menu, told apart by their id, every row picked is the project
//   it names, the page it opens from is the one picked, and the plan is asked for in it; the new idea's menu too.

import AppKit

extension SelfTestBoard {
    func screenNewWork() {
        let fm = FileManager.default
        let home = ProcessInfo.processInfo.environment["RAVENRY_MAC_HUB_HOME"] ?? ""
        let root = home + "/Projects", elsewhere = home + "/Elsewhere"
        check("newwork_hub_home", !home.isEmpty && fm.fileExists(atPath: root), home)
        // A folder with files in it, not a project (New project's taken rule), and a folder for Change.
        try? fm.createDirectory(atPath: root + "/watering-app", withIntermediateDirectories: true)
        try? "mine\n".write(toFile: root + "/watering-app/keep.txt", atomically: true, encoding: .utf8)
        try? fm.createDirectory(atPath: elsewhere, withIntermediateDirectories: true)
        let listing = { (d: String) in ((try? fm.contentsOfDirectory(atPath: d)) ?? []).filter { !$0.hasPrefix(".") }.sorted() }
        let rootBefore = listing(root)
        let hub = board.hub
        let projectsBefore = Set(hub.state?.projects.map(\.id) ?? [])
        board.showDesk(why: "self-test: new work")
        size(1280, 820)
        let sentence = "The garden planner shows this week's watering on the phone"

        func open() -> NewWorkSheet? {
            board.openNewWork(nil)
            _ = wait(3) { self.board.newWorkSheet != nil }
            settle(0.3)
            return board.newWorkSheet
        }
        /// New project... picked in the In menu, as its menu item sends it.
        func pickNew(_ s: NewWorkSheet) {
            _ = s.inMenu.selectItem(withTag: -1)
            _ = s.inMenu.sendAction(s.inMenu.action, to: s.inMenu.target)
            settle(0.3)
        }
        /// Words typed into the name's field, through its field editor (what a key press does).
        func typeName(_ s: NewWorkSheet, _ words: String) {
            window.makeFirstResponder(s.nameField)
            if let ed = s.nameField.currentEditor() as? NSTextView {
                ed.selectAll(nil)
                ed.insertText(words, replacementRange: ed.selectedRange())
            }
            settle(0.2)
        }

        // A1: the In menu, its projects, a line, then New project... last.
        guard let s1 = open() else { check("newwork_sheet_opens", false); return }
        let items = s1.inMenu.itemArray.filter { !$0.isHidden }
        let titles = items.map { $0.isSeparatorItem ? "---" : $0.title }
        let shown = (hub.state?.projects ?? []).filter { ($0.brief != nil || $0.machine == nil) && $0.raw["unowned"] as? Bool != true }.map(\.name)
        check("newwork_menu_projects_line_new_project", titles == shown + ["---", "New project\u{2026}"] && !shown.isEmpty, titles.joined(separator: " | "))

        // Cancel after picking it: nothing made.
        s1.type(sentence)
        pickNew(s1)
        check("newwork_pick_new_project", s1.newMode && s1.project == nil && s1.inMenu.titleOfSelectedItem == "New project", "\(s1.newMode) \(s1.inMenu.titleOfSelectedItem ?? "-")")
        if let b = s1.buttons["cancel"] { pressDesk(b) }
        settle(1.5)
        check("newwork_cancel_makes_nothing", board.newWorkSheet == nil && listing(root) == rootBefore && Set(hub.state?.projects.map(\.id) ?? []) == projectsBefore, listing(root).joined(separator: ","))

        // A2: the name from the sentence, the folder following it.
        guard let s = open() else { check("newwork_sheet_opens_again", false); return }
        s.type(sentence)
        pickNew(s)
        check("newwork_name_from_sentence", s.nameField.stringValue == "Garden planner", s.nameField.stringValue)
        check("newwork_folder_line", s.folderLine == "~/Projects/garden-planner" && findLabel(board.desk) { $0 == t("talk.npNewFolder") } && s.buttons["npChange"] != nil && s.buttons["draft"] != nil && findLabel(board.desk) { $0 == t("newWork.how") }, s.folderLine ?? "no line")
        check("newwork_name_has_the_keyboard", s.nameField.currentEditor() != nil && window.firstResponder === s.nameField.currentEditor())
        check("newwork_no_make_button", !findButton(board.desk) { $0 == t("talk.npMake") })
        settle(0.3)
        for dark in [true, false] {
            NSApp.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
            settle(0.4)
            picture("newwork-a2-new-project-picked-\(dark ? "dark" : "light").png")
        }
        NSApp.appearance = NSAppearance(named: .darkAqua)
        settle(0.3)
        // The name follows the sentence until he types his own.
        s.type("A watering app shows each bed's week")
        check("newwork_name_follows_sentence", s.nameField.stringValue == "Watering app" && s.folderLine == "~/Projects/watering-app", "\(s.nameField.stringValue) \(s.folderLine ?? "-")")

        // A3: a folder there with files in it, refused in the strip; nothing made.
        typeName(s, "Watering app")
        check("newwork_typed_name_folder_follows", s.folderLine == "~/Projects/watering-app", s.folderLine ?? "-")
        if let b = s.buttons["draft"] { pressDesk(b) }
        check("newwork_taken_refused", wait(8) { s.npRefused == t("newWork.npTaken", ["slug": "watering-app"]) } && s.newMode && s.made == nil, "\(s.npRefused ?? "-") | \(s.log.joined(separator: " | "))")
        settle(0.5)
        check("newwork_taken_said_in_red", findLabel(board.desk) { $0 == t("newWork.npTaken", ["slug": "watering-app"]) })
        check("newwork_taken_makes_nothing", listing(root) == rootBefore && listing(root + "/watering-app") == ["keep.txt"] && Set(hub.state?.projects.map(\.id) ?? []) == projectsBefore, listing(root).joined(separator: ","))
        for dark in [true, false] {
            NSApp.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
            settle(0.4)
            picture("newwork-a3-folder-taken-\(dark ? "dark" : "light").png")
        }
        NSApp.appearance = NSAppearance(named: .darkAqua)
        // A sentence typed now leaves his name alone; a new name takes the refusal away.
        s.type(sentence)
        check("newwork_typed_name_kept", s.nameField.stringValue == "Watering app", s.nameField.stringValue)
        typeName(s, "Watering week")
        check("newwork_refusal_goes_with_new_name", s.npRefused == nil && s.folderLine == "~/Projects/watering-week", "\(s.npRefused ?? "-") \(s.folderLine ?? "-")")

        // Draft the plan: the project made under the projects root, then drafted in it.
        if let b = s.buttons["draft"] { pressDesk(b) }
        check("newwork_project_made", wait(10) { s.made?["id"] as? String == "watering-week" }, s.log.joined(separator: " | "))
        let brief = (try? String(contentsOfFile: root + "/watering-week/BRIEF.md", encoding: .utf8)) ?? ""
        check("newwork_made_under_root_with_brief", brief.hasPrefix("# Watering week\n") && brief.contains("Goal: \(sentence)") && fm.fileExists(atPath: root + "/watering-week/.git"), String(brief.prefix(120)))
        check("newwork_draft_in_new_project", wait(20) { s.log.contains { $0.hasPrefix("drafted watering-week") } && s.buttons["q0:0"] != nil }, s.log.joined(separator: " | "))
        check("newwork_menu_picks_made_project", !s.newMode && s.project == "watering-week" && s.inMenu.titleOfSelectedItem == "Watering week" && s.inMenu.itemArray.last(where: { !$0.isHidden })?.title == "New project\u{2026}", "\(s.project ?? "-") \(s.inMenu.titleOfSelectedItem ?? "-")")
        check("newwork_board_lists_it", wait(8) { hub.state?.project("watering-week") != nil })
        settle(0.4)
        picture("newwork-drafted-in-new-project-dark.png")
        if let b = s.buttons["cancel"] { pressDesk(b) }
        settle(1)
        check("newwork_cancel_after_keeps_project", board.newWorkSheet == nil && fm.fileExists(atPath: root + "/watering-week/BRIEF.md") && listing(root) == (rootBefore + ["watering-week"]).sorted(), listing(root).joined(separator: ","))

        // Change: Finder's dialog (answered here) picks the folder the new one goes in.
        guard let s3 = open() else { check("newwork_sheet_opens_third", false); return }
        s3.type("A tide clock for the harbour")
        pickNew(s3)
        check("newwork_name_from_second_sentence", s3.nameField.stringValue == "Tide clock", s3.nameField.stringValue)
        s3.chooseFolder = { done in done(elsewhere) }
        if let b = s3.buttons["npChange"] { pressDesk(b) }
        check("newwork_change_folder_line", s3.folderLine == NewWorkSheet.tilde(elsewhere) + "/tide-clock", s3.folderLine ?? "-")
        if let b = s3.buttons["draft"] { pressDesk(b) }
        check("newwork_change_made_there", wait(10) { s3.made?["id"] as? String == "tide-clock" } && fm.fileExists(atPath: elsewhere + "/tide-clock/BRIEF.md") && !fm.fileExists(atPath: root + "/tide-clock"), s3.log.joined(separator: " | "))
        _ = wait(20) { s3.log.contains { $0.hasPrefix("drafted tide-clock") } }
        if let b = s3.buttons["cancel"] { pressDesk(b) }
        settle(0.5)
        check("newwork_nothing_else_made", listing(root) == (rootBefore + ["watering-week"]).sorted() && listing(elsewhere) == ["tide-clock"], listing(root).joined(separator: ",") + " | " + listing(elsewhere).joined(separator: ","))

        sameNames(home)

        // The name from other sentences.
        let names = [("Kids learn piano notes with a game", "Kids learn piano"), ("A Mac menu-bar app that shows CPU", "Mac menu-bar app"), ("I can track my runs on the watch", "Track runs"), ("Recipe box keeps every recipe in one place", "Recipe box")]
        let got = names.map { NewWorkSheet.name(from: $0.0) }
        check("newwork_name_heuristic", zip(names, got).allSatisfy { $0.0.1 == $0.1 }, got.joined(separator: " | "))
    }

    /// A second project named as the first one, last in the registry, as New project once made one.
    private func sameNames(_ home: String) {
        let hub = board.hub
        let file = home + "/.ravenry/projects.json"
        guard var j = (try? JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: file)))) as? [String: Any],
              var ps = j["projects"] as? [[String: Any]], let one = ps.first(where: { $0["brief"] is String }), let id = one["id"] as? String, let name = one["name"] as? String else { check("newwork_twin_written", false, file); return }
        var two = one
        two["id"] = id + "-2"
        two["workspaces"] = [String]()
        ps.append(two)
        j["projects"] = ps
        try? JSONSerialization.data(withJSONObject: j, options: [.prettyPrinted]).write(to: URL(fileURLWithPath: file))
        check("newwork_twin_listed", wait(15) { hub.state?.project(id + "-2") != nil }, id)
        let list = (hub.state?.projects ?? []).filter { ($0.brief != nil || $0.machine == nil) && $0.raw["unowned"] as? Bool != true }
        let want = list.map { $0.name == name ? "\(name) (\($0.id))" : $0.name }

        board.openNewWork(id + "-2")
        _ = wait(3) { self.board.newWorkSheet != nil }
        settle(0.3)
        guard let s = board.newWorkSheet else { check("newwork_twin_sheet", false); return }
        check("newwork_twin_opens_on_its_project", s.project == id + "-2" && s.inMenu.titleOfSelectedItem == "\(name) (\(id)-2)", "\(s.project ?? "-") \(s.inMenu.titleOfSelectedItem ?? "-")")
        s.type("The harbour lights blink in turn")
        settle(0.3)
        picture("newwork-two-same-names-dark.png")
        let rows = s.inMenu.itemArray.filter { !$0.isHidden }.prefix { !$0.isSeparatorItem }
        check("newwork_twin_both_listed_told_apart", rows.map(\.title) == want, rows.map(\.title).joined(separator: " | "))
        // Each row, picked as the menu sends it, is the project it names.
        var wrong: [String] = []
        for (i, r) in rows.enumerated() {
            s.inMenu.select(r)
            _ = s.inMenu.sendAction(s.inMenu.action, to: s.inMenu.target)
            let got = s.project.flatMap { p in list.first { $0.id == p } }
            if got == nil || !(r.title == got!.name || r.title == "\(got!.name) (\(got!.id))") || i >= list.count || got!.id != list[i].id { wrong.append("\(r.title) -> \(got?.id ?? "-")") }
        }
        check("newwork_twin_each_row_is_its_project", wrong.isEmpty && rows.count == list.count, "\(rows.count) rows of \(list.count); " + wrong.joined(separator: " | "))
        // The project after the first of the two in the list, where every row was one off.
        if let after = list.last(where: { $0.name != name }) {
            s.choose(project: after.id)
            if let b = s.buttons["draft"] { pressDesk(b) }
            _ = wait(3) { s.log.contains { $0.hasPrefix("draft ") } }
            check("newwork_twin_drafts_in_the_one_shown", s.inMenu.titleOfSelectedItem == after.name && s.log.contains { $0.hasPrefix("draft \(after.id):") }, "\(s.inMenu.titleOfSelectedItem ?? "-") | \(s.log.joined(separator: " | "))")
            _ = wait(20) { s.log.contains { $0.hasPrefix("drafted") } }
        }
        if let b = s.buttons["cancel"] { pressDesk(b) }
        settle(0.5)

        // A new idea's For menu: each row its own project.
        board.desk.deskPages.ideasForm = "new"
        board.desk.showPage("ideas")
        settle(1)
        func popup(_ v: NSView) -> NSPopUpButton? {
            if let p = v as? NSPopUpButton, p.accessibilityLabel() == t("ideas.forProject") { return p }
            for x in v.subviews { if let p = popup(x) { return p } }
            return nil
        }
        guard let p = popup(board.desk) else { check("ideas_twin_menu", false, "no menu"); return }
        let sorted = (hub.state?.projects ?? []).sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
        var bad: [String] = []
        for (i, r) in p.itemArray.enumerated() {
            p.select(r)
            _ = p.sendAction(p.action, to: p.target)
            let id = i == 0 ? "" : i - 1 < sorted.count ? sorted[i - 1].id : "?"
            if board.desk.deskPages.newProject != id { bad.append("\(r.title) -> \(board.desk.deskPages.newProject)") }
        }
        check("ideas_twin_each_row_is_its_project", bad.isEmpty && p.numberOfItems == sorted.count + 1, "\(p.numberOfItems - 1) rows of \(sorted.count); " + bad.joined(separator: " | "))
    }

    func findButton(_ v: NSView, _ match: (String) -> Bool) -> Bool {
        if let b = v as? NSButton, !b.isHiddenOrHasHiddenAncestor, match(b.title) { return true }
        return v.subviews.contains { findButton($0, match) }
    }
}
