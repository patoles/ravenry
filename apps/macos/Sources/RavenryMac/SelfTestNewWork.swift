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
        howWraps()
        sheetStaysInFront()
        planLeftBehind()
        saidOnce()
        chatComes(home)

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

    /// The line under the In menu is read whole at every width of the window (a newcomer's recording, 2027-01-02: cut at
    /// "Nothi...").
    private func howWraps() {
        func find(_ v: NSView) -> NSTextField? {
            if let f = v as? NSTextField, !f.isHiddenOrHasHiddenAncestor, f.stringValue == t("newWork.how") { return f }
            for x in v.subviews { if let f = find(x) { return f } }
            return nil
        }
        board.desk.show(project: nil)
        for w in [DeskView.minWidth, 1036, 1280, 1700] {
            size(w, 720)
            board.openNewWork(nil)
            settle(0.4)
            guard let s = board.newWorkSheet, let f = find(s) else { check("newwork_how_whole_\(Int(w))", false, "no line"); return }
            func whole() -> (ok: Bool, said: String) {
                let need = (f.stringValue as NSString).boundingRect(with: NSSize(width: f.bounds.width - 4, height: 4000), options: [.usesLineFragmentOrigin, .usesFontLeading], attributes: [.font: f.font ?? Fonts.pt(13.5)])
                let r = f.convert(f.bounds, to: s)
                return (f.bounds.height + 1 >= need.height && r.minX >= 0 && r.maxX <= s.bounds.width, "window \(Int(window.frame.width)), line \(Int(f.bounds.width))x\(Int(f.bounds.height)), needs \(Int(need.height))")
            }
            let a = whole()
            check("newwork_how_whole_\(Int(w))", a.ok, a.said)
            picture("newwork-how-\(Int(w))-dark.png")
            // The window made narrower and wider while the sheet is up.
            size(w == DeskView.minWidth ? 1280 : DeskView.minWidth, 720)
            settle(0.3)
            let b = whole()
            check("newwork_how_whole_\(Int(w))_resized", b.ok, b.said)
            if let c = s.buttons["cancel"] { pressDesk(c) }
            settle(0.3)
        }
        size(1280, 820)
    }

    /// Nothing opens over a sheet (2027-01-02: a session's panel came over New work, on the plan's words and Start): what
    /// is opened while it is up waits under it, and is there once it closes. The same for a page file's own sheet.
    private func sheetStaysInFront() {
        let desk = board.desk
        guard let x = board.hub.state?.deskSessions.first(where: { !$0.program }) else { check("sheet_front_session", false, "no session on the Desk"); return }
        size(1036, 720)
        desk.show(project: x.project)
        settle(0.8)
        // What the pointer meets where the panel is: of `v`, at its middle and near its corners.
        func meets(_ v: NSView, at p: NSView) -> Bool {
            window.contentView?.layoutSubtreeIfNeeded()
            let r = p.convert(p.bounds, to: nil).insetBy(dx: 12, dy: 12)
            return [NSPoint(x: r.midX, y: r.midY), NSPoint(x: r.minX, y: r.minY), NSPoint(x: r.maxX, y: r.maxY), NSPoint(x: r.minX, y: r.maxY)].allSatisfy { q in
                let root = window.contentView!
                guard let h = root.hitTest(root.superview?.convert(q, from: nil) ?? q) else { return false }
                return h === v || h.isDescendant(of: v)
            }
        }
        board.openNewWork(nil)
        settle(0.4)
        guard let s = board.newWorkSheet else { check("sheet_front_newwork", false); return }
        s.type("The harbour lights blink in turn")
        // Presses on the Desk seen dimmed round the sheet, as the mouse makes them.
        for p in stride(from: 20, to: desk.bounds.width, by: 97).flatMap({ a in [30, 90, 150, 300, 690].map { NSPoint(x: a, y: $0) } }) {
            let w = desk.convert(p, to: nil)
            if let h = window.contentView?.hitTest(window.contentView?.superview?.convert(w, from: nil) ?? w), h is NSButton || h is NSTextField { continue }
            for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
                if let e = NSEvent.mouseEvent(with: type, location: w, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) { window.sendEvent(e) }
            }
        }
        settle(0.3)
        check("sheet_front_presses_open_nothing", desk.detail == nil && desk.selectedSession == nil && board.newWorkSheet === s, desk.log.suffix(5).joined(separator: " | "))
        window.makeFirstResponder(s)
        desk.openChat(x.key)
        settle(1)
        guard let d = desk.detail else { check("sheet_front_panel_opened", false, x.key); return }
        check("sheet_front_over_an_opened_panel", meets(s, at: d))
        picture("newwork-panel-opened-under-dark.png")
        desk.showTab(.other)
        settle(0.5)
        check("sheet_front_over_a_redrawn_panel", desk.detail.map { meets(s, at: $0) } ?? false)
        if let b = s.buttons["cancel"] { pressDesk(b) }
        settle(0.5)
        check("sheet_front_panel_there_after", board.newWorkSheet == nil && desk.detail.map { meets($0, at: $0) } ?? false)

        // A panel that was open before the sheet, redrawn while it is up.
        board.openNewWork(nil)
        settle(0.4)
        desk.showTab(.chat)
        settle(0.8)
        check("sheet_front_over_a_panel_from_before", board.newWorkSheet.flatMap { s in desk.detail.map { meets(s, at: $0) } } ?? false)
        if let b = board.newWorkSheet?.buttons["cancel"] { pressDesk(b) }
        settle(0.3)

        // A page file's own sheet: a panel open before it, and one opened while it is up.
        let own: Set<String> = ["pages", "plans", "objectives", "decisions"]
        guard let page = board.hub.state?.pages.map(\.key).first(where: { !own.contains($0) && !DeskView.deskViews.contains($0) && !DeskView.nativePages.contains($0) }) else { check("page_sheet_page", false, "no page file here"); return }
        for before in [true, false] {
            desk.show(project: nil)
            desk.showPage(page)
            settle(0.6)
            let f = board.deskFiles, tag = before ? "from_before" : "opened"
            if before { desk.openChat(x.key); settle(0.6) }
            f.openSheet("confirm", label("A page's sheet", Fonts.pt(13)))
            settle(0.3)
            if !before { desk.openChat(x.key); settle(0.6) }
            // Where the two lie over each other (a page under a band starts lower than the panel).
            window.contentView?.layoutSubtreeIfNeeded()
            let l = f.sheetView.map { $0.convert($0.bounds, to: nil) } ?? .zero, d = desk.detail.map { $0.convert($0.bounds, to: nil) } ?? .zero
            let r = l.intersection(d).insetBy(dx: 12, dy: 12), root = window.contentView!
            let hits = r.isEmpty ? [] : [NSPoint(x: r.midX, y: r.midY), NSPoint(x: r.minX, y: r.minY), NSPoint(x: r.maxX, y: r.maxY), NSPoint(x: r.minX, y: r.maxY)].map { q in root.hitTest(root.superview?.convert(q, from: nil) ?? q) }
            let kinds = desk.subviews.map { $0 === desk.detail ? "PANEL" : $0 === desk.pageView ? "PAGE" : "\(type(of: $0))" }.joined(separator: ",")
            check("page_sheet_front_over_a_panel_\(tag)", !hits.isEmpty && hits.allSatisfy { h in h.map { h in f.sheetView.map { h === $0 || h.isDescendant(of: $0) } ?? false } ?? false },
                  "sheet \(l) panel \(d) wired \(f.onSheet != nil) page \(type(of: desk.pageView as Any)) is file page \(desk.pageView === f) met \(hits.map { $0.map { "\(type(of: $0))" } ?? "-" }) order \(kinds)")
            picture("newwork-page-sheet-\(tag)-dark.png")
            f.closeSheet()
            settle(0.4)
            check("page_sheet_panel_there_after_\(tag)", desk.detail.map { meets($0, at: $0) } ?? false)
        }
        desk.show(project: nil)
        size(1280, 820)
        settle(0.3)
    }

    /// A Claude Code session whose transcript is not written yet: its chat says it comes, and is there by itself once it
    /// is written, nothing else of the session changing (the chat alone here, told no row of the Desk's).
    private func chatComes(_ home: String) {
        let fm = FileManager.default, root = home + "/.claude/projects"
        var found: (key: String, file: String)?
        let files = (fm.enumerator(atPath: root)?.allObjects as? [String] ?? []).filter { $0.hasSuffix(".jsonl") }
        for p in board.hub.state?.projects ?? [] where found == nil {
            for x in p.sessions { if let sid = x.sessionId, let f = files.first(where: { ($0 as NSString).lastPathComponent == sid + ".jsonl" }) { found = ("\(p.id)/\(x.surfaceId)", root + "/" + f); break } }
        }
        guard let (key, file) = found else { check("chat_soon_session", false, "\(files.count) transcripts in \(root)"); return }
        let away = file + ".later"
        guard (try? fm.moveItem(atPath: file, toPath: away)) != nil else { check("chat_soon_session", false, file); return }
        var said = ""
        _ = wait(10) {
            var got = false
            self.board.hub.getChat("/api/desk/chat?key=\(DeskChat.q(key))") { c, j in said = "\(c) \(j["error"] as? String ?? "")"; got = true }
            _ = self.wait(3) { got }
            return said.hasPrefix("404")
        }
        let c = DeskChat(key: key, hub: board.hub, lastReply: false)
        c.active = true
        c.refresh()
        _ = wait(5) { c.error != nil }
        check("chat_soon_says_it_comes", c.error == "Its chat shows up here in a moment.", c.error ?? "no error; \(said)")
        try? fm.moveItem(atPath: away, toPath: file)
        check("chat_soon_comes_by_itself", wait(12) { c.loaded && c.error == nil }, c.log.suffix(4).joined(separator: " | "))
        c.active = false
    }

    /// A plan New work wrote and the sheet left without Cancel (something else came to the front): it stays, New work
    /// shows it again with its title, Open this plan and Start over, and nobody is sent to another page (2027-01-02: "A
    /// plan is being drafted for this project in its plan page. Finish or discard it there first.").
    private func planLeftBehind() {
        let hub = board.hub, pid = "watering-week"
        func kept() -> (id: String, goal: String, title: String)? {
            var got: (String, String, String)?, done = false
            hub.get("/api/plan/draft?projectId=\(pid)") { _, j in
                if let d = j["draft"] as? [String: Any] { got = (d["id"] as? String ?? "", d["goal"] as? String ?? "", d["title"] as? String ?? "") }
                done = true
            }
            _ = wait(5) { done }
            return got
        }
        func open() -> NewWorkSheet? {
            board.openNewWork(pid)
            _ = wait(3) { self.board.newWorkSheet != nil }
            settle(0.8)
            return board.newWorkSheet
        }
        func drafted(_ s: NewWorkSheet) -> Bool { wait(20) { s.log.contains { $0.hasPrefix("drafted \(pid)") } && s.buttons["start"] != nil } }
        board.showDesk(why: "self-test: a plan left behind")
        let first = "The pump waters every bed at dawn", second = "The pump says when it is dry"
        guard let a = open() else { check("plan_left_sheet", false); return }
        a.type(first)
        if let b = a.buttons["draft"] { pressDesk(b) }
        check("plan_left_drafted", drafted(a), a.log.joined(separator: " | "))
        let mine = kept()
        // What a notice's press does: a session opens in the Desk's main area, and the sheet goes.
        board.openFramed(why: "self-test: something else in front")
        settle(0.5)
        check("plan_left_kept_when_something_else_opens", board.newWorkSheet == nil && mine != nil && kept()?.id == mine?.id, "\(String(describing: kept()))")
        board.showDesk(why: "self-test: back")
        _ = wait(8) { hub.state?.project(pid)?.raw["planDraft"] is [String: Any] }

        guard let b = open() else { check("plan_left_sheet_again", false); return }
        check("plan_left_shown_at_once", wait(5) { b.buttons["openPlan"] != nil && b.buttons["startOver"] != nil } && mine.map { m in findLabel(b) { $0 == m.title } } ?? false, b.log.joined(separator: " | "))
        b.type(second)
        // Asked for a new plan with Return: nothing thrown away, nothing said about another page.
        b.sentenceField.onSubmit?(second)
        settle(0.8)
        picture("newwork-plan-left-behind-dark.png")
        check("plan_left_return_throws_nothing", kept()?.id == mine?.id && mine != nil && b.sentenceField.stringValue == second && !findLabel(b) { $0.contains("plan page. Finish") }, "\(String(describing: kept())) \(b.sentenceField.stringValue)")
        if let o = b.buttons["openPlan"] { pressDesk(o) }
        check("plan_left_opens_in_the_sheet", wait(8) { b.buttons["start"] != nil } && board.newWorkSheet === b && kept()?.id == mine?.id, b.log.joined(separator: " | "))
        settle(0.3)
        picture("newwork-plan-opened-dark.png")
        if let c = b.buttons["cancel"] { pressDesk(c) }
        settle(0.6)
        check("plan_left_cancel_after_open_keeps_it", mine != nil && kept()?.id == mine?.id)

        guard let c = open() else { check("plan_left_sheet_third", false); return }
        _ = wait(5) { c.buttons["startOver"] != nil }
        if let o = c.buttons["startOver"] { pressDesk(o) }
        settle(0.4)
        check("plan_left_start_over_needs_a_sentence", c.buttons["startOver"] != nil && kept()?.id == mine?.id)
        c.type(second)
        if let o = c.buttons["startOver"] { pressDesk(o) }
        check("plan_left_start_over_drafts_the_new_one", drafted(c) && kept()?.goal == second && kept()?.id != mine?.id && c.sentenceField.stringValue == second, "\(String(describing: kept())) | \(c.log.joined(separator: " | "))")
        // Esc closes the sheet and keeps the plan; Cancel in the sheet that wrote it throws it away, as before.
        let two = kept()
        _ = escKey()
        settle(0.5)
        check("plan_left_esc_keeps_it", board.newWorkSheet == nil && two != nil && kept()?.id == two?.id)
        guard let d = open() else { check("plan_left_sheet_fourth", false); return }
        d.type(first)
        _ = wait(5) { d.buttons["startOver"] != nil }
        if let o = d.buttons["startOver"] { pressDesk(o) }
        _ = drafted(d)
        if let c = d.buttons["cancel"] { pressDesk(c) }
        check("plan_left_cancel_throws_its_own_away", d.log.contains { $0.hasPrefix("drafted") } && wait(5) { kept() == nil })
    }

    /// A session titled by its project's name: the name once in the panel's head and on its card; a missing time leaves
    /// no hole in the sentence.
    private func saidOnce() {
        func count(_ v: NSView, _ s: String) -> Int { ((v as? NSTextField)?.stringValue == s ? 1 : 0) + v.subviews.reduce(0) { $0 + count($1, s) } }
        let desk = board.desk
        func head(_ title: String) -> DeskView.CallHead { DeskView.CallHead(kind: "pdesk.kindDialog", mark: "dialog", work: nil, alone: true, at: nil, project: "Harbour", title: title) }
        check("name_once_in_the_panel", count(DK.panelTitle("Harbour", "Harbour"), "Harbour") == 1 && count(DK.panelTitle("Harbour", "Blink the lights"), "Blink the lights") == 1)
        check("name_once_on_the_card", count(desk.callShell(head("Harbour"), [], key: "self-test") {}, "Harbour") == 1 && count(desk.callShell(head("Blink the lights"), [], key: "self-test") {}, "Blink the lights") == 1)
        let lead = { (title: String) in DK.leadRow(nil, project: "Harbour", title: title, rest: []) }
        check("name_once_on_the_working_and_idle_rows", count(lead("Harbour"), "Harbour") == 1 && count(lead("Blink the lights"), "Blink the lights") == 1)
        check("asked_line_without_a_time", t("desk.asksBelow", ["ago": ""]) == "It asked you. Answer in its card below." && t("desk.asksBelow", ["ago": "2 min ago"]) == "It asked you 2 min ago. Answer in its card below.", t("desk.asksBelow", ["ago": ""]))
    }

    func findButton(_ v: NSView, _ match: (String) -> Bool) -> Bool {
        if let b = v as? NSButton, !b.isHiddenOrHasHiddenAncestor, match(b.title) { return true }
        return v.subviews.contains { findButton($0, match) }
    }
}
