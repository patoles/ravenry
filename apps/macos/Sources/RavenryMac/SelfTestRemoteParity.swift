// The remote parity round on the Mac (docs/REMOTE.md, the parity gate;
// scripts/machinetest.mjs --parity, --screen remoteparity): the demo hub
// reaches a second test ravenryd as the machine "testbox" through a fake
// ssh, where a Claude Code shaped session in far-garden finished a turn
// that made a picture and a PDF, and asks a question. This Mac's board
// also has a far-garden of the very same path.
//
// - The row: its call on the Desk with the quiet machine tag beside the
//   project's name (the row picture A); a session of this Mac has none.
// - Its chat: read from testbox through its daemon; the reply carries the
//   picture drawn whole and the PDF, each with Open and Download (the files
//   picture A); Open on the PDF hands it to its app, Open on the picture
//   shows it larger, Download saves it to Downloads (recorded off screen).
// - The panel's head has the tag; the box says pictures go to testbox.

import AppKit

extension SelfTestBoard {
    private func rp(_ name: String, _ ok: Bool, _ detail: String = "") {
        NSLog("remote parity check %@ %@ %@", ok ? "pass" : "FAIL", name, String(detail.prefix(700)))
        check(name, ok, detail)
    }

    func screenRemoteParity() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk, hub = board.hub
        let remote = { (hub.state?.deskSessions ?? []).first { $0.machine == "testbox" } }
        rp("rp_row_listed", wait(60) { remote() != nil }, hub.state?.deskSessions.map { "\($0.key) \($0.machine ?? "-") \($0.group)" }.joined(separator: ", ") ?? "no state")
        guard let x = remote() else { return }
        rp("rp_row_machine_from_hub", x.machine == "testbox" && x.projectName == "far-garden", x.raw.description)
        // The Desk, from the sidebar's row.
        board.render(force: true)
        settle(0.3)
        if !board.deskShown, let row = board.sidebar.rows["page:desk"] { click(row) }
        _ = wait(5) { self.board.deskShown && !d.isHidden }
        settle(0.8)
        let local = (hub.state?.deskSessions ?? []).filter { $0.machine == nil }
        rp("rp_row_machine_tag", wait(10) { self.findLabel(d.main) { $0 == "testbox" } }, d.log.suffix(3).joined(separator: " | "))
        // A tag only for a row of another machine: every tag drawn names a machine one of the rows runs on, never a row of this Mac.
        func tags(_ v: NSView) -> [String] { ((v.accessibilityLabel() ?? "").hasPrefix(t("desk.runsOnMachine", ["machine": ""])) ? [String((v.accessibilityLabel() ?? "").dropFirst(t("desk.runsOnMachine", ["machine": ""]).count))] : []) + v.subviews.flatMap { tags($0) } }
        let drawn = Set(tags(d.main)), there = Set((hub.state?.deskSessions ?? []).compactMap { $0.machine })
        rp("rp_tag_only_other_machines", !local.isEmpty && drawn.contains("testbox") && drawn.isSubset(of: there), "drawn \(drawn.sorted()) rows' machines \(there.sorted()), \(local.count) rows of this Mac")
        deskShot("rp-1-desk-row.png")

        // Its chat, from testbox through its daemon.
        d.openChat(x.key)
        rp("rp_chat_opens", wait(5) { d.panelTab == .chat && d.chat?.key == x.key }, d.log.suffix(3).joined(separator: " | "))
        guard let c = d.chat else { return }
        rp("rp_chat_reads_there", wait(20) { c.loaded && c.items.contains { $0["kind"] as? String == "reply" } }, "\(c.items.count) items \(c.error ?? "") \(c.log.suffix(3))")
        rp("rp_chat_knows_machine", c.machine == "testbox", c.machine ?? "none")
        let cards = c.fileCards.keys.sorted()
        rp("rp_reply_files_drawn", wait(10) { c.fileCards.count >= 2 }, cards.joined(separator: ", "))
        let pic = c.fileCards.keys.first { c.thumbs[$0] != nil }
        let doc = c.fileCards.keys.first { c.thumbs[$0] == nil }
        rp("rp_reply_picture_loaded", pic.map { k in wait(10) { c.thumbs[k]?.image != nil } } == true, pic ?? "no picture card")
        let bw = { (b: RButton?) in b.map { "\($0.title) \(Int($0.frame.width))/\(Int($0.intrinsicContentSize.width))" } ?? "none" }
        rp("rp_reply_file_words", doc.map { c.fileSub[$0]?.stringValue.contains("on testbox") == true } == true && pic.map { c.fileOpen[$0]?.title == t("desk.fileOpen") && c.fileSave[$0]?.title == t("desk.fileDownload") } == true,
           "\(doc.flatMap { c.fileSub[$0]?.stringValue } ?? "none") | \(bw(pic.flatMap { c.fileOpen[$0] })) | \(bw(pic.flatMap { c.fileSave[$0] }))")
        // A picture's size in pixels first under it (the files picture A: "640 × 400 · 4 KB · on testbox").
        rp("rp_reply_picture_pixels", pic.map { c.fileSub[$0]?.stringValue.hasPrefix(t("desk.filePixels", ["w": "640", "h": "400"]) + " \u{00B7} ") == true } == true, pic.flatMap { c.fileSub[$0]?.stringValue } ?? "none")
        // The buttons' words whole (never only their marks).
        rp("rp_file_buttons_whole", c.fileOpen.values.allSatisfy { $0.window == nil || $0.frame.width + 0.5 >= $0.intrinsicContentSize.width } && c.fileSave.values.allSatisfy { $0.window == nil || $0.frame.width + 0.5 >= $0.intrinsicContentSize.width },
           c.fileOpen.keys.sorted().map { "\(bw(c.fileOpen[$0])) \(bw(c.fileSave[$0]))" }.joined(separator: "; "))
        let panel = d.subviews.first { !$0.isHidden && $0.accessibilityLabel() == t("desk.sessionDetailA11y") } ?? d
        rp("rp_panel_head_tag", findLabel(panel) { $0 == "testbox" })
        rp("rp_box_says_where_pictures_go", findLabel(d) { $0 == t("desk.picturesGoTo", ["machine": "testbox"]) })
        settle(0.6)
        if let k = pic, let card = c.fileCards[k] { card.scrollToVisible(card.bounds) }
        settle(0.4)
        deskShot("rp-2-chat-files.png")

        // Download the picture, open the PDF, open the picture larger.
        Outside.record = []
        if let k = pic, let b = c.fileSave[k] { pressDesk(b) }
        rp("rp_download_saves", wait(10) { (Outside.record ?? []).contains { $0.hasPrefix("save hero-v3.png ") } && c.log.contains { $0.hasPrefix("saved ") } }, "\(Outside.record ?? []) \(c.log.suffix(3))")
        rp("rp_download_says_saved", pic.map { c.fileSave[$0]?.title == t("desk.fileSaved") } == true, pic.flatMap { c.fileSave[$0]?.title } ?? "none")
        if let k = doc, let b = c.fileOpen[k] { pressDesk(b) }
        rp("rp_open_hands_file_to_its_app", wait(10) { (Outside.record ?? []).contains { $0.hasPrefix("open ") && $0.hasSuffix("hero-v3-proof.pdf") } }, "\(Outside.record ?? [])")
        let opened = (Outside.record ?? []).first { $0.hasSuffix("hero-v3-proof.pdf") }.map { String($0.dropFirst(5)) }
        rp("rp_opened_file_is_the_one_there", opened.flatMap { try? String(contentsOfFile: $0, encoding: .utf8) }?.contains("far-garden proof") == true, opened ?? "none")
        if let k = pic, let b = c.fileOpen[k] { pressDesk(b) }
        rp("rp_open_picture_larger", wait(5) { d.log.last == "picture shown" }, d.log.suffix(3).joined(separator: " | "))
        settle(0.5)
        deskShot("rp-3-picture-open.png")
        _ = escKey()

        // Trace: its terminal there, live, its files beside it (the files picture A).
        board.pickSession(x.key, why: "remote parity")
        let col = { self.board.outside.filesColumn }
        rp("rp_trace_files_column", wait(25) { (col()?.files.count ?? 0) >= 2 && col()?.window != nil && col()?.isHidden == false },
           "\(col()?.files.map { "\($0["rel"] ?? "") \($0["state"] ?? "")" } ?? []) front \(board.front) \(col()?.log.suffix(2) ?? [])")
        let fs = col()?.files ?? []
        rp("rp_trace_files_states", fs.contains { $0["rel"] as? String == "design/hero-v3.png" && $0["state"] as? String == "new" && $0["picture"] as? Bool == true }
           && fs.contains { $0["rel"] as? String == "design/hero-v3-proof.pdf" }, fs.map { "\($0["rel"] ?? "") \($0["state"] ?? "") \($0["path"] ?? "")" }.joined(separator: ", "))
        rp("rp_trace_files_rows_drawn", (col()?.rows.count ?? 0) == fs.count && col()?.openButton != nil && col()?.saveButton != nil && col()?.allButton?.title == t("desk.traceDownloadAll", ["n": "\(fs.count)"]))
        // Each path whole in its row (the column's width leaves it room).
        let paths = (col()?.rows.values.map { textFields($0) } ?? []).flatMap { $0 }.filter { $0.stringValue.hasPrefix("design/") }
        rp("rp_trace_paths_whole", paths.count == 2 && paths.allSatisfy { $0.frame.width + 0.5 >= $0.intrinsicContentSize.width }, paths.map { "\($0.stringValue) \(Int($0.frame.width))/\(Int($0.intrinsicContentSize.width))" }.joined(separator: ", "))
        Outside.record = []
        if let b = col()?.saveButton { pressDesk(b) }
        rp("rp_trace_download", wait(10) { (Outside.record ?? []).contains { $0.hasPrefix("save hero-v3.png ") } }, "\(Outside.record ?? []) \(col()?.log.suffix(2) ?? [])")
        settle(1.5)
        window.contentView?.layoutSubtreeIfNeeded()
        picture("rp-4-trace-files.png")
        // Each picture's size in pixels under it (the files picture A: "640 × 400 · ...").
        let heroRow = col()?.rows.first { $0.key.hasSuffix("/design/hero-v3.png") }?.value
        rp("rp_trace_picture_pixels", heroRow.map { textFields($0).contains { $0.stringValue.hasPrefix(t("desk.filePixels", ["w": "640", "h": "400"])) } } == true,
           heroRow.map { textFields($0).map(\.stringValue).joined(separator: " | ") } ?? "no row")
        // cd there in a new tab: a shell on testbox in the picked file's folder, a tab beside the session's own.
        let out = board.outside
        rp("rp_trace_cd_button", col()?.cdButton?.title == t("desk.traceCdThere") && col()?.cdButton?.window != nil, col()?.cdButton?.title ?? "none")
        if let b = col()?.cdButton { pressDesk(b) }
        rp("rp_trace_cd_opens_tab", wait(15) { out.shells.count == 1 && out.live?.pane == out.shells.first?.pane && out.live?.state == "live" && out.buttons["tab:session"] != nil },
           "\(out.shellLog) \(out.live?.pane ?? "-") \(out.live?.state ?? "-")")
        let panes = runThere(["ls", "--json"])
        let shellPane = out.shells.first?.pane ?? "?"
        let shellThere = ((try? JSONSerialization.jsonObject(with: Data(panes.utf8))) as? [[String: Any]] ?? []).first { $0["id"] as? String == shellPane }
        rp("rp_trace_cd_in_its_folder", (shellThere?["cwd"] as? String).map { ($0 as NSString).resolvingSymlinksInPath.hasSuffix("/code/far-garden/design") } == true, "\(shellThere?["cwd"] ?? "none") of \(panes.prefix(300))")
        settle(1.0)
        window.contentView?.layoutSubtreeIfNeeded()
        picture("rp-4b-cd-there.png")
        if let b = out.buttons["tab:session"] { pressDesk(b) }
        rp("rp_trace_back_to_its_own_tab", wait(10) { out.shownShell == nil && out.live?.pane != shellPane && out.live?.state == "live" }, out.live?.pane ?? "-")
        awayRound(x.key)
    }

    /// The project of a Desk key ("<project>/<surface>").
    private func x0Project(_ key: String) -> String { String(key.split(separator: "/").first ?? "") }

    /// A small PNG made here (`w` x `h` pixels, an orange gradient).
    static func tinyPng(_ w: Int, _ h: Int) -> Data {
        guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .calibratedRGB, bytesPerRow: 0, bitsPerPixel: 0),
              let g = NSGraphicsContext(bitmapImageRep: rep) else { return Data() }
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = g
        NSGradient(starting: NSColor(calibratedRed: 1, green: 0.6, blue: 0.1, alpha: 1), ending: NSColor(calibratedRed: 0.75, green: 0.2, blue: 0.1, alpha: 1))?.draw(in: NSRect(x: 0, y: 0, width: w, height: h), angle: 0)
        NSGraphicsContext.restoreGraphicsState()
        return rep.representation(using: .png, properties: [:]) ?? Data()
    }

    /// testbox's own ravenry command line, with its environment (never this Mac's daemon).
    private func runThere(_ args: [String]) -> String {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: parityPaths["rd"] as? String ?? "/usr/bin/false")
        p.arguments = args
        p.environment = parityPaths["env"] as? [String: String] ?? [:]
        let pipe = Pipe()
        p.standardOutput = pipe
        p.standardError = Pipe()
        try? p.run()
        let d = pipe.fileHandleForReading.readDataToEndOfFile()
        p.waitUntilExit()
        return String(decoding: d, as: UTF8.self)
    }

    /// The machinetest's paths for this round (RAVENRY_MAC_REMOTE): the stop file, the script that makes the session
    /// work again, the stand-in's log.
    private var parityPaths: [String: Any] {
        guard let s = ProcessInfo.processInfo.environment["RAVENRY_MAC_REMOTE"], let j = try? JSONSerialization.jsonObject(with: Data(s.utf8)) as? [String: Any] else { return [:] }
        return j
    }

    /// F4 (docs/REMOTE.md, the asleep picture A): testbox, a Mac, goes to sleep while far-garden's session works there.
    /// Its Moving row stays, its dot and tag purple, "testbox is asleep since 14:02" and what it was doing last where its
    /// Now line was, Wait and Try again now under it; the panel's head says it; its chat ends with the state; words sent
    /// meanwhile wait there; Wait is kept; back (Try again now), the words go and the state goes.
    private func awayRound(_ key: String) {
        let d = board.desk, hub = board.hub
        let row = { hub.state?.deskSession(key) }
        let paths = parityPaths
        let go = Process()
        go.executableURL = URL(fileURLWithPath: paths["gowork"] as? String ?? "/usr/bin/false")
        try? go.run(); go.waitUntilExit()
        if let r = board.sidebar.rows["page:desk"] { click(r) }
        _ = wait(5) { self.board.deskShown && !d.isHidden }
        rp("rp_away_works_first", wait(20) { row()?.group == "moving" && row()?.now.contains("hero-v3@2x") == true && row()?.away == nil }, "\(row()?.group ?? "-") \(row()?.now ?? "-")")
        let down = paths["down"] as? String ?? ""
        FileManager.default.createFile(atPath: down, contents: Data())
        rp("rp_away_row_asleep", wait(25) { row()?.away?.asleep == true }, "\(row()?.raw["away"] ?? "none") \(row()?.machineKind ?? "-")")
        guard let a = row()?.away else { try? FileManager.default.removeItem(atPath: down); return }
        rp("rp_away_stays_in_moving", row()?.group == "moving", row()?.group ?? "-")
        rp("rp_away_last_seen", a.lastNow?.contains("hero-v3@2x") == true, a.lastNow ?? "none")
        _ = escKey()
        board.render(force: true)
        settle(0.8)
        rp("rp_away_row_drawn", wait(10) { self.findLabel(d.main) { $0 == DK.awayHead(a) } } && findLabel(d.main) { $0 == DK.awayLast(a) ?? "" },
           "\(DK.awayHead(a)) | \(DK.awayLast(a) ?? "")")
        rp("rp_away_mac_mark", row()?.machineKind == "mac", row()?.machineKind ?? "-")
        let wait1 = d.buttons["row:awayWait:\(key)"], retry1 = d.buttons["row:awayRetry:\(key)"]
        rp("rp_away_row_actions", wait1?.title == t("desk.awayWaitAsleep") && retry1?.title == t("desk.awayRetry") && wait1?.window != nil,
           "\(wait1?.title ?? "none") | \(retry1?.title ?? "none")")
        rp("rp_away_no_phase3_controls", !findLabel(d.main) { $0 == "Move here" || $0.hasPrefix("Keep it awake") })
        // Every place that says its state says it the same way: the sidebar's project row, the Working chip (it is not
        // counted as working), Trace's bar, the project page.
        let pid = x0Project(key)
        rp("rp_away_sidebar_says_asleep", wait(10) { d.rows["project:\(pid)"].map { self.findLabel($0) { $0 == t("desk.awayAsleepShort") } } == true },
           d.rows["project:\(pid)"].map { textFields($0).map(\.stringValue).joined(separator: " | ") } ?? "no row")
        let away = hub.state?.deskCounts["away"] ?? 0, working = hub.state?.deskCount("work", nil) ?? -1
        rp("rp_away_not_counted_working", away == 1 && (working == 0 || findLabel(d) { $0 == t("desk.nWorking", ["n": "\(working)"]) }), "away \(away) working \(working)")
        rp("rp_away_trace_bar", findLabel(d.traceBar) { $0.contains(t("desk.nAway", ["n": "1"])) }, textFields(d.traceBar).map(\.stringValue).joined(separator: " | "))
        deskShot("rp-5-away-row.png")
        d.show(project: pid)
        rp("rp_away_project_page", wait(10) { self.findLabel(d.main) { $0.contains(t("desk.awayAsleepVerb", ["machine": "testbox"])) && $0.contains("hero-v3@2x") } },
           textFields(d.main).map(\.stringValue).filter { $0.contains("testbox") || $0.contains("hero") }.prefix(6).joined(separator: " | "))
        rp("rp_away_project_head", findLabel(d.main) { $0 == DK.awayHead(a) } && !findLabel(d.main) { $0 == t("pp.nothingMoves") })
        settle(0.5)
        deskShot("rp-5b-away-project.png")
        d.show(project: nil)
        settle(0.5)

        // Its panel on Chat: the head says it, the chat ends with the state; words said now wait for testbox.
        d.openChat(key)
        _ = wait(5) { d.panelTab == .chat && d.chat?.key == key }
        guard let c = d.chat, let x = row() else { return }
        let panel = d.subviews.first { !$0.isHidden && $0.accessibilityLabel() == t("desk.sessionDetailA11y") } ?? d
        rp("rp_away_panel_head", findLabel(panel) { $0 == DK.awayHead(a) })
        rp("rp_away_chat_end", wait(10) { c.awayCard != nil && c.awayButtons["wait"]?.title == t("desk.awayWaitAsleep") }, "\(c.awayCard?.accessibilityLabel() ?? "none")")
        rp("rp_away_chat_says_turn", (c.awayCard?.accessibilityLabel() ?? "").hasPrefix(t("desk.awayChatAsleepTurn", ["machine": "testbox", "time": When.clock(a.since)])), c.awayCard?.accessibilityLabel() ?? "")
        rp("rp_away_box_says_so", findLabel(panel) { $0 == t("desk.awayBoxUnder", ["machine": "testbox"]) })
        let say = "Also one with the button on the left"
        c.sent(say)
        d.chatSay(x, ["text": say], key: "say:\(key)", in: c, done: nil)
        rp("rp_away_words_wait", wait(10) { c.waitRows.count == 1 && (hub.state?.deskSession(key)?.away?.queued ?? 0) == 1 }, "\(c.waitRows.count) rows, \(c.log.suffix(3))")
        // A picture added now: held in the hub, shown with its words at the chat's end, sent with them once it is back.
        let png = SelfTestBoard.tinyPng(48, 30)
        d.attach(x, [DeskAddItem(name: "button-left.png", url: nil, read: { png })])
        _ = wait(10) { !(DeskAttach.picks[key] ?? []).contains { $0.saving } }
        d.sayTo(x, key: "say:\(key)", "Like this one")
        rp("rp_away_picture_waits", wait(10) { c.waitRows.count == 2 && c.thumbs["waits#1:0"]?.image != nil }, "\(c.waitRows.count) rows \(c.thumbs.keys.filter { $0.hasPrefix("waits") }) \(d.log.suffix(4))")
        // Drawn from the hub's held copy once the hub has it (this Mac's own copy only a moment before).
        // Its shape the picture's (48 x 30), at whatever scale the hub's copy was decoded.
        let heldShape = { () -> Bool in
            guard let r = c.thumbs["waits#1:0"]?.image?.representations.first else { return false }
            let w: Int = r.pixelsWide, h: Int = r.pixelsHigh
            return w > 0 && w * 30 == h * 48
        }
        let heldLoaded = { () -> Bool in c.log.contains { (l: String) -> Bool in l.hasPrefix("loaded /api/desk/file") && l.contains("button-left.png") } }
        rp("rp_away_picture_from_the_hub", wait(10) { c.waiting.count == 2 && heldLoaded() && heldShape() },
           "\(c.waiting.count) \(c.log.filter { $0.contains("button-left") }.suffix(3)) \(c.thumbs["waits#1:0"]?.image?.representations.first?.pixelsWide ?? -1)")
        // Wait, pressed in its chat: kept by the hub, the button says so.
        if let b = c.awayButtons["wait"] { pressDesk(b) }
        rp("rp_away_wait_kept", wait(10) { row()?.away?.waiting == true && c.awayButtons["wait"]?.title == t("desk.awayWaiting") }, "\(row()?.away?.waiting ?? false) \(c.awayButtons["wait"]?.title ?? "-")")
        settle(0.8)
        if let card = c.awayCard { card.scrollToVisible(card.bounds) }
        settle(0.4)
        deskShot("rp-6-away-chat.png")
        let log = paths["fakeLog"] as? String ?? ""
        rp("rp_away_nothing_typed", !((try? String(contentsOfFile: log, encoding: .utf8)) ?? "").contains(say))

        // Back: Try again now dials it at once; the words go, the state goes.
        try? FileManager.default.removeItem(atPath: down)
        if let b = c.awayButtons["retry"] { pressDesk(b) }
        rp("rp_away_back", wait(25) { row() != nil && row()?.away == nil }, "\(row()?.raw["away"] ?? "none")")
        rp("rp_away_words_went", wait(15) { ((try? String(contentsOfFile: log, encoding: .utf8)) ?? "").contains("\"submitted\":\"\(say)\"") })
        rp("rp_away_picture_went", wait(15) { ((try? String(contentsOfFile: log, encoding: .utf8)) ?? "").contains("Like this one") && ((try? String(contentsOfFile: log, encoding: .utf8)) ?? "").contains(".inbox/button-left.png") })
        rp("rp_away_chat_back", wait(10) { c.awayCard == nil && c.waitRows.isEmpty }, "\(c.awayCard != nil) \(c.waitRows.count)")
        // Updates: testbox is back, once, with Show.
        rp("rp_back_in_updates", wait(10) { Notices.shared.lines.filter { $0.kind == .elsewhere && $0.text.hasPrefix(t("desk.awayBackLineSent", ["machine": "testbox", "project": "far-garden"])) }.count == 1 },
           Notices.shared.lines.prefix(4).map(\.text).joined(separator: " | "))
        rp("rp_back_sidebar_working", wait(10) { d.rows["project:\(pid)"].map { self.findLabel($0) { $0 == t("desk.working") } } == true },
           d.rows["project:\(pid)"].map { textFields($0).map(\.stringValue).joined(separator: " | ") } ?? "no row")
        deskShot("rp-7-back.png")
    }
}
