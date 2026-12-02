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
    }
}
