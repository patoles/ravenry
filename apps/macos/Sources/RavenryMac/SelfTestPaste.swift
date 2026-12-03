// --screen paste (sidetest.mjs): pictures pasted, dropped and chosen where the person talks to a session, with the
// test's own pasteboard, never the person's clipboard.
//
// - reel-maker's chat on the Desk (the attach picture A): a screenshot's own data and an image file copied
//   pasted (Cmd+V, the Edit menu's Paste in the box's field) are added over the words with their remove marks, each
//   saved in reel-maker's .inbox; words on the pasteboard stay a paste of words; one removed with its mark; a picture
//   dropped on the box and a file chosen with the photo button at its left added too. Return sends them with the
//   words: the chat shows them at once, then from the transcript, the pictures read from the hub's image route
//   (sidetest.mjs checks what reel-maker's prompt got: the words and each file's path in its .inbox).
// - A terminal pane: Cmd+V with a picture's own data and no words pastes the path of a PNG in Ravenry's cache, which
//   exists; Ctrl+V reaches the program as its key (0x16), on which an assistant reads the clipboard's picture itself.

import AppKit

/// A drop as AppKit hands it to a view: its pasteboard and where it is (window points).
private final class PasteDrop: NSObject, NSDraggingInfo {
    let draggingPasteboard: NSPasteboard
    let draggingDestinationWindow: NSWindow?
    let draggingLocation: NSPoint
    init(_ pb: NSPasteboard, _ w: NSWindow, at p: NSPoint) { draggingPasteboard = pb; draggingDestinationWindow = w; draggingLocation = p }
    var draggingSourceOperationMask: NSDragOperation { .copy }
    var draggedImageLocation: NSPoint { .zero }
    var draggedImage: NSImage? { nil }
    var draggingSource: Any? { nil }
    var draggingSequenceNumber: Int { 9 }
    func slideDraggedImage(to screenPoint: NSPoint) {}
    var draggingFormation: NSDraggingFormation = .default
    var animatesToDestination = false
    var numberOfValidItemsForDrop = 1
    func enumerateDraggingItems(options: NSDraggingItemEnumerationOptions = [], for view: NSView?, classes: [AnyClass], searchOptions: [NSPasteboard.ReadingOptionKey: Any] = [:], using block: (NSDraggingItem, Int, UnsafeMutablePointer<ObjCBool>) -> Void) {}
    var springLoadingHighlight: NSSpringLoadingHighlight { .none }
    func resetSpringLoading() {}
}

extension SelfTestBoard {
    /// A made-up phone screenshot as PNG bytes: a title band over a dark frame, a bar under it.
    private func pastePNG(_ band: NSColor, _ words: String, w: Int = 390, h: Int = 300) -> Data {
        let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
        NSColor(srgbRed: 0.08, green: 0.08, blue: 0.1, alpha: 1).setFill(); NSRect(x: 0, y: 0, width: w, height: h).fill()
        band.setFill(); NSRect(x: 0, y: h * 55 / 100, width: w, height: h * 30 / 100).fill()
        NSColor(srgbRed: 0.15, green: 0.25, blue: 0.4, alpha: 1).setFill(); NSRect(x: 0, y: h * 40 / 100, width: w, height: h * 15 / 100).fill()
        NSColor.white.setFill(); NSRect(x: 20, y: h * 22 / 100, width: w * 45 / 100, height: 4).fill()
        (words as NSString).draw(at: NSPoint(x: 14, y: h * 62 / 100), withAttributes: [.font: NSFont.systemFont(ofSize: CGFloat(h) / 7, weight: .heavy), .foregroundColor: NSColor.white])
        NSGraphicsContext.restoreGraphicsState()
        return rep.representation(using: .png, properties: [:]) ?? Data()
    }

    private func pasteFile(_ name: String, _ data: Data) -> URL {
        let u = dir.appendingPathComponent("paste-src").appendingPathComponent(name)
        try? FileManager.default.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: u)
        return u
    }

    /// Cmd+V as the app takes it: the window's views first, then the Edit menu's Paste (its key) sent to the field.
    private func cmdV() -> String {
        let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: .command, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                 context: nil, characters: "v", charactersIgnoringModifiers: "v", isARepeat: false, keyCode: 9)!
        if window.performKeyEquivalent(with: e) { return "a view" }
        guard let edit = NSApp.mainMenu?.items.first(where: { $0.submenu?.title == "Edit" })?.submenu,
              let item = edit.items.first(where: { $0.action == #selector(NSText.paste(_:)) }) else { return "no Paste item" }
        guard item.keyEquivalent == "v", item.keyEquivalentModifierMask.intersection(.deviceIndependentFlagsMask) == .command else { return "Paste is \(item.keyEquivalentModifierMask) \(item.keyEquivalent)" }
        var r: NSResponder? = window.firstResponder
        while let x = r, !x.responds(to: #selector(NSText.paste(_:))) { r = x.nextResponder }
        guard let target = r else { return "nothing pastes" }
        if let v = target as? NSMenuItemValidation, !v.validateMenuItem(item) { return "Paste off" }
        NSApp.sendAction(#selector(NSText.paste(_:)), to: target, from: item)
        settle(0.2)
        return "menu \(type(of: target))"
    }

    func screenPaste() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk, hub = board.hub
        let general = NSPasteboard.general.changeCount
        let pb = NSPasteboard(name: NSPasteboard.Name("ravenry-sidetest-paste-\(getpid())"))
        DeskAttach.pasteboard = pb
        defer { DeskAttach.pasteboard = .general; pb.releaseGlobally() }
        check("paste_reel_on_desk", wait(30) { hub.state?.deskSessions.contains { $0.project == "reel-maker" } == true }, "\(hub.state?.deskSessions.map(\.project) ?? [])")
        guard let reel = hub.state?.deskSessions.first(where: { $0.project == "reel-maker" })?.key else { return }
        board.showDesk(why: "test paste")
        d.pinned = nil
        d.show(project: nil)
        d.openChat(reel)
        settle(0.5)
        guard let c = d.chat, c.key == reel else { check("paste_chat_opens", false, d.log.suffix(3).joined(separator: " | ")); return }
        check("paste_chat_opens", wait(10) { c.loaded })
        let field = { d.fields["say:\(reel)"] }
        let picks = { DeskAttach.picks[reel] ?? [] }
        let saved = { (n: Int) in self.wait(10) { picks().count == n && picks().allSatisfy { !$0.saving && $0.path != nil } } }
        let inbox = (ProcessInfo.processInfo.environment["RAVENRY_MAC_HUB_HOME"] ?? "") + "/Projects/reel-maker/.inbox/"
        let inInbox = { (p: DeskPick) in (p.path ?? "").hasPrefix(inbox) && FileManager.default.fileExists(atPath: p.path ?? "") }
        func focus() { if let f = field() { window.makeFirstResponder(f) }; settle(0.2) }

        // The photo button at the box's left, as tall as the box, the box keeping the rest of the row.
        window.contentView?.layoutSubtreeIfNeeded()
        let photo = DeskAttach.photoButtons[reel]
        let boxOf = { field().flatMap { f in sequence(first: f as NSView, next: { $0.superview }).first { $0 is Box } } }
        if let ph = photo, let b = boxOf() {
            let pr = ph.convert(ph.bounds, to: nil), br = b.convert(b.bounds, to: nil)
            check("paste_photo_button_left_of_box", ph.window != nil && pr.maxX <= br.minX && abs(pr.minY - br.minY) <= 1 && pr.width == pr.height && pr.height >= 34,
                  "photo \(pr) box \(br)")
        } else { check("paste_photo_button_left_of_box", false, "photo \(photo != nil) box \(boxOf() != nil)") }

        // A screenshot copied (Ctrl+Shift+Cmd+4): its own data, no words, no file.
        focus()
        pb.clearContents()
        pb.setData(pastePNG(NSColor(srgbRed: 0.93, green: 0.45, blue: 0.25, alpha: 1), "HARBOUR"), forType: .png)
        var how = cmdV()
        check("paste_screenshot_data_added", saved(1) && picks().first?.image != nil && inInbox(picks()[0]), "\(how); \(picks().map { "\($0.name) \($0.path ?? "-")" }) \(d.log.suffix(3))")
        // An image file copied: its file URL and its name as words.
        focus()
        let file = pasteFile("title-cut.png", pastePNG(NSColor(srgbRed: 0.25, green: 0.6, blue: 0.95, alpha: 1), "TITLES"))
        pb.clearContents()
        let it = NSPasteboardItem()
        it.setString(file.absoluteString, forType: .fileURL)
        it.setString(file.lastPathComponent, forType: .string)
        pb.writeObjects([it])
        how = cmdV()
        check("paste_image_file_added", saved(2) && picks().last?.name == "title-cut.png" && picks().last?.image != nil && inInbox(picks()[1]), "\(how); \(picks().map(\.name))")
        // Words stay a paste of words.
        focus()
        pb.clearContents()
        pb.setString("just words", forType: .string)
        how = cmdV()
        let typed = (field()?.currentEditor() as? NSTextView)?.string ?? field()?.stringValue ?? ""
        check("paste_words_stay_words", typed.contains("just words") && picks().count == 2, "\(how); field \"\(typed)\", \(picks().count) picks")
        if let f = field() { f.stringValue = ""; f.onChange?("") }
        // A third picture, then its remove mark: off the box.
        focus()
        pb.clearContents()
        pb.setData(NSBitmapImageRep(data: pastePNG(.systemGreen, "OOPS"))?.tiffRepresentation ?? Data(), forType: .tiff)
        how = cmdV()
        _ = saved(3)
        window.contentView?.layoutSubtreeIfNeeded()
        let tiles = { (self.window.contentView.map { self.pasteViews($0) } ?? []).compactMap { $0 as? DeskAttachTile } }
        check("paste_tiles_over_words_with_marks", tiles().count == 3 && tiles().allSatisfy { $0.window != nil && $0.remove.window != nil }, "\(how); \(tiles().count) tiles")
        tiles().last?.remove.press()
        settle(0.3)
        check("paste_remove_mark_takes_it_off", picks().count == 2 && tiles().count == 2, "\(picks().map(\.name))")
        // A picture dropped on the box.
        let drop = NSPasteboard(name: NSPasteboard.Name("ravenry-sidetest-paste-drop-\(getpid())"))
        defer { drop.releaseGlobally() }
        drop.clearContents()
        drop.writeObjects([pasteFile("dropped.png", pastePNG(.systemPurple, "DROP")) as NSURL])
        let row = (window.contentView.map { pasteViews($0) } ?? []).compactMap { $0 as? DeskDropRow }.first { $0.window != nil }
        let at = row.map { $0.convert(NSPoint(x: $0.bounds.midX, y: $0.bounds.midY), to: nil) } ?? .zero
        let op = row?.draggingEntered(PasteDrop(drop, window, at: at)) ?? []
        let took = row?.performDragOperation(PasteDrop(drop, window, at: at)) ?? false
        check("paste_drop_on_box_added", op == .copy && took && saved(3) && picks().last?.name == "dropped.png", "op \(op.rawValue) took \(took) \(picks().map(\.name))")
        // The photo button: the file chosen (the test answers its panel), a file that is not a picture.
        let notes = pasteFile("cut-notes.txt", Data("harbour first, then the titles\n".utf8))
        DeskAttach.choose = { _, done in done([notes]) }
        DeskAttach.photoButtons[reel]?.performClick(nil)
        check("paste_photo_button_chooses", saved(4) && picks().last?.name == "cut-notes.txt" && picks().last?.image == nil && inInbox(picks()[3]), "\(picks().map(\.name)) \(d.log.suffix(2))")
        window.makeFirstResponder(nil)
        settle(0.3)
        deskShot("paste-box.png")

        // Return sends them with the words: at once in the chat, his bubble with the pictures and the file.
        let words = "The title runs off the edge on the phone, see the screenshot"
        let sent = picks().compactMap(\.path)
        focus()
        if let f = field() { f.stringValue = words; f.onChange?(words) }
        (field()?.currentEditor() as? NSTextView)?.doCommand(by: #selector(NSResponder.insertNewline(_:)))
        settle(0.3)
        let pb0 = c.bubbles["pending#0"]
        check("paste_sent_shows_at_once", c.pending.count == 1 && c.pending.first?.files.count == 4 && (0..<3).allSatisfy { c.thumbs["pending#0:\($0)"]?.image != nil } && pb0.map { findLabel($0) { $0 == "cut-notes.txt" } && findLabel($0) { $0 == words } } == true && picks().isEmpty,
              "\(c.pending.count) pending, \(c.thumbs.keys.filter { $0.hasPrefix("pending") }.sorted()) \(picks().count) picks")
        check("paste_sent_posted", wait(8) { d.log.contains("replied \(reel)") }, d.log.suffix(3).joined(separator: " | "))
        try? sent.joined(separator: "\n").write(toFile: out + ".paste-paths", atomically: true, encoding: .utf8)
        // Then the transcript's own copy: the pictures from the hub's image route, the file by its name.
        let ids = { DeskChat.ids(c.items) }
        let mine = { Array(zip(c.items, ids())).last { $0.0["kind"] as? String == "you" && $0.0["text"] as? String == words } }
        let fromTranscript = wait(20) { c.pending.isEmpty && ((mine()?.0["files"] as? [[String: Any]])?.count ?? 0) == 4 }
        let id = mine()?.1 ?? "-"
        let loaded = wait(10) { (0..<3).allSatisfy { c.thumbs["\(id):\($0)"]?.image != nil } }
        let reads = c.reads.filter { $0.contains("/api/desk/chat/image") && $0.contains("f") }
        check("paste_chat_shows_from_transcript", fromTranscript && loaded && c.bubbles[id].map { findLabel($0) { $0 == "cut-notes.txt" } } == true && reads.count >= 3,
              "\(c.items.last.map { "\($0["kind"] ?? "") \(String(describing: $0["text"]).prefix(50)) \(($0["files"] as? [Any])?.count ?? -1)" } ?? "none"); reads \(reads.suffix(3))")
        _ = wait(15) { (c.items.last?["text"] as? String) == "The music is on the second track now." }
        settle(0.4)
        deskShot("paste-chat-sent.png")
        // The panel closed while its box has the keyboard, then opened again: its box drawn with its field (0.1.127's
        // gate, parts_never_stale on detail:chat: the panel kept hidden while closed came back with its box empty).
        focus()
        let had = field()
        d.select(session: nil)
        settle(0.3)
        d.openChat(reel)
        settle(0.5)
        let back = field(), panel = d.detail
        deskShot("paste-panel-again.png")
        check("paste_box_back_when_panel_opens_again", back.map { f in f.window === window && !f.isHiddenOrHasHiddenAncestor && panel.map { f.isDescendant(of: $0) } == true && boxOf() != nil } == true,
              "field \(back.map { "\($0.window != nil) \($0.isHiddenOrHasHiddenAncestor)" } ?? "none") same \(back === had) in panel \(back.flatMap { f in panel.map { f.isDescendant(of: $0) } } ?? false); \(d.log.suffix(4).joined(separator: " | "))")
        d.select(session: nil)
        settle(0.3)

        pasteInTerminal(pb)
        check("paste_general_pasteboard_untouched", NSPasteboard.general.changeCount == general)
    }

    /// A terminal pane: Cmd+V with a screenshot's data pastes a cached PNG's path; Ctrl+V reaches the program.
    private func pasteInTerminal(_ pb: NSPasteboard) {
        board.hideDesk(why: "test paste terminal")
        settle(0.5)
        let ws = board.ws
        guard let v = ws.focusedView, let pane = ws.active?.focusedPane else { check("paste_term_pane", false, "no terminal"); return }
        let was = v.pasteboard
        v.pasteboard = pb
        defer { v.pasteboard = was }
        window.makeFirstResponder(v)
        settle(0.3)
        let text = { v.screen.text() }
        let send = { (s: String) in ws.conn(of: pane).request("pane.send", ["pane": pane, "input": [["text": s, "mode": "paste"], ["key": "Enter"]]]) }
        send("clear")
        settle(0.6)
        pb.clearContents()
        pb.setData(pastePNG(NSColor(srgbRed: 0.93, green: 0.45, blue: 0.25, alpha: 1), "HARBOUR"), forType: .png)
        let cmd = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: .command, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                   context: nil, characters: "v", charactersIgnoringModifiers: "v", isARepeat: false, keyCode: 9)!
        let took = window.performKeyEquivalent(with: cmd)
        let folder = PastedPictures.folder.path
        var path = ""
        let arrived = wait(5) {
            // The path as typed, whatever line it wrapped on.
            let t = text().replacingOccurrences(of: "\n", with: "")
            guard let r = t.range(of: folder) else { return false }
            path = String(t[r.lowerBound...].prefix { !$0.isWhitespace })
            return path.hasSuffix(".png")
        }
        let img = NSImage(contentsOfFile: path)
        check("paste_term_screenshot_as_png_path", took && arrived && FileManager.default.fileExists(atPath: path) && (img?.size.width ?? 0) > 0, "took \(took) path \(path); \(text().split(separator: "\n").suffix(3).joined(separator: " | "))")
        picture("paste-terminal.png")
        // The line cleared (Ctrl+U as the shell takes it), then Ctrl+V to a program reading raw keys.
        ws.conn(of: pane).request("pane.send", ["pane": pane, "input": [["text": "\u{15}", "mode": "raw"]]])
        settle(0.3)
        send("clear; stty raw -echo; X=$(dd bs=1 count=1 2>/dev/null | od -An -tx1); stty sane; echo \"GOT[$X ]\"")
        settle(0.8)
        let ctrlV = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: .control, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                     context: nil, characters: "\u{16}", charactersIgnoringModifiers: "v", isARepeat: false, keyCode: 9)!
        let ctrlTook = window.performKeyEquivalent(with: ctrlV)
        check("paste_term_ctrl_v_reaches_program", ctrlTook && wait(5) { text().range(of: #"GOT\[\s*16\s*\]"#, options: .regularExpression) != nil }, "took \(ctrlTook); \(text().split(separator: "\n").suffix(3).joined(separator: " | "))")
    }

    private func pasteViews(_ v: NSView) -> [NSView] { [v] + v.subviews.flatMap { pasteViews($0) } }
}
