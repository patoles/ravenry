// --screen desk (SelfTestDesk.swift): Back to you with the session's whole
// last reply (the desk4 picture A, with a preview short enough that
// several cards fit, and picture D's panel).
//
// - On the live demo board (desk-fixture.mjs REEL_REPLY: reel-maker's last
//   reply, 40 lines of Markdown, read by the hub from its transcript): the
//   card shows the reply's first lines with its bold drawn bold, about four
//   lines cut with a fade with the orange rule beside it, the reply box,
//   Read it all in its chat, which opens the session's chat at its last reply; its Last reply
//   tab the panel with the whole reply, scrolling, the field and Return
//   sends it, Open its chat, Give it a done-when (one line) and the context.
// - Three Back to you cards (a 40-line, a 6-line and a 12-line reply) drawn
//   by the Desk from a state of its own at 1440 x 900: each card as tall as
//   the next, two whole on screen with the third starting below them.

import AppKit

extension SelfTestBoard {
    /// reel-maker's Back to you card and its panel, before the person answers it. Returns its reply.
    func deskReplyCard(_ d: DeskView, _ hub: HubClient, reel: String) -> String? {
        let x = hub.state?.deskSession(reel)
        let reply = x?.reply
        check("desk_reply_from_hub", reply?.hasPrefix("**The reel is cut**, 2 min 10 s") == true && reply?.hasSuffix("Say which track and I will lay it in.") == true
              && reply?.components(separatedBy: "\n").count == 40 && x?.replyCut == false && x?.recap != nil, String((reply ?? "none").prefix(80)))
        if let r = d.rows["back:\(reel)"] { d.main.contentView.scroll(to: NSPoint(x: 0, y: max(0, r.convert(r.bounds, to: d.main.documentView).minY - 200))); d.main.reflectScrolledClipView(d.main.contentView) }
        settle(0.3)
        let fold = d.folds["back:\(reel)"]
        let shown = fold?.doc.text.string ?? ""
        check("desk_reply_card_first_lines", shown.hasPrefix("The reel is cut, 2 min 10 s, in docs/reel/reel-v3.mp4.") && !shown.contains("**") && fold.map { visible($0, "What changed since the last cut") } == true,
              String(shown.prefix(100)))
        check("desk_reply_card_bold_drawn", fold.map { bold($0.doc, "The reel is cut") && !bold($0.doc, "2 min 10 s, in docs") } == true)
        // Cut by height: about four lines, under a fade; the rest is in the panel.
        let fh = fold?.frame.height ?? 0, dh = fold?.doc.frame.height ?? 0
        check("desk_reply_card_cut", fold?.isCut == true && abs(fh - DeskView.previewCap) < 1 && dh > fh * 4 && d.buttons["readAll:\(reel)"].map { !$0.isHidden && $0.window != nil } == true,
              "fold \(fh) cap \(DeskView.previewCap) text \(dh)")
        check("desk_reply_card_field_and_read_in_chat", d.fields["back:\(reel)"]?.placeholderString == t("pdesk.sayWhatsNext") && d.buttons["readAll:\(reel)"]?.title == t("pdesk.readInChat") && d.buttons["chat:\(reel)"] == nil)
        deskShot("desk-9-back-to-you-reply.png")
        // Read it all: the session's chat (DESK-010), scrolled to its last reply, its top at the view's top.
        if let b = d.buttons["readAll:\(reel)"] { pressDesk(b) }
        check("desk_read_it_all_opens_chat", wait(3) { d.selectedSession == reel && d.panelTab == .chat && d.chat?.key == reel }, d.log.suffix(2).joined(separator: " | "))
        let rc = d.chat
        let atReply = wait(8) {
            guard let c = rc, c.loaded, let id = c.lastReplyId, let row = c.box(of: id) else { return false }
            // Its top at the view's top (4 above it), or, with too little under it to scroll that far, its top in view at the foot.
            let clip = c.view.scroll.contentView.bounds
            return abs(row.minY - clip.minY - 4) < 3 || (c.atFoot && row.minY >= clip.minY && row.minY < clip.minY + 40)
        }
        check("desk_read_it_all_at_last_reply", atReply && rc.map { c in c.lastReplyId.flatMap { c.bubbles[$0] } != nil } == true, rc?.log.suffix(3).joined(separator: " ") ?? "no chat")
        deskShot("desk-9-read-it-all-chat.png")
        // Its Last reply tab: the panel as before, with the whole reply as Markdown, scrolling.
        d.rows["tabOther"]?.press()
        check("desk_read_it_all_opens_panel", wait(3) { d.selectedSession == reel && d.detailReply != nil && d.panelTab == .other }, d.log.suffix(2).joined(separator: " | "))
        settle(0.3)
        let well = d.detailReply
        let whole = well?.doc.text.string ?? ""
        // Its start, middle and end, as written (Markdown drawn: no ** left).
        let parts = ["The reel is cut, 2 min 10 s, in docs/reel/reel-v3.mp4.", "Every shot after the first minute is 3 s or shorter", "the ending holds long enough to read the contact line",
                     "Three tracks fit the cut", "Watched start to end twice.", "Say which track and I will lay it in."]
        let missing = parts.filter { !whole.contains($0) }
        check("desk_reply_panel_whole", missing.isEmpty && !whole.contains("**") && well.map { bold($0.doc, "Opening shot.") } == true, "missing: \(missing)")
        check("desk_reply_panel_words", findLabel(d) { $0.hasPrefix("finished its turn ") && $0.hasSuffix(", its last reply:") } && findLabel(d) { $0 == t("desk.returnSends") }
              && d.fields["say:\(reel)"]?.placeholderString == t("desk.sayWhatsNext") && d.buttons["openSession"]?.title == t("desk.openItsChat") && d.rows["doneWhen:\(reel)"] != nil
              && findLabel(d) { $0.hasPrefix("Context ") }, "fields \(d.fields.keys.sorted())")
        let docH = well?.scroll.documentView?.frame.height ?? 0, viewH = well?.scroll.contentView.bounds.height ?? 0
        check("desk_reply_panel_scrolls", docH > viewH + 100 && viewH > 200 && (well?.frame.width ?? 0) > 390, "reply \(Int(docH)) in \(Int(viewH)), \(Int(well?.frame.width ?? 0)) wide")
        deskShot("desk-9-reply-panel.png")
        // Scrolled to its end: its last line, the fade gone.
        if let sv = well?.scroll { sv.contentView.scroll(to: NSPoint(x: 0, y: max(0, docH - viewH))); sv.reflectScrolledClipView(sv.contentView) }
        settle(0.3)
        check("desk_reply_panel_scrolled_to_end", well.map { visible($0.doc, "Say which track and I will lay it in.", in: $0.scroll) } == true)
        deskShot("desk-9-reply-panel-end.png")
        // Give it a done-when stays one line here (a press asks the session: deskSessions, once the reel is answered).
        d.select(session: nil)
        settle(0.3)
        return reply
    }

    /// Three Back to you cards at 1440 x 900, from a state of the Desk's own (the hub's ways, made up words): each as
    /// tall as the next whatever its reply's length, two whole on screen with the third starting under them.
    func deskReplyLayout(_ d: DeskView, long: String) {
        size(1440, 900)
        // The cards' own room: what earlier steps left said in place over them (a failure band, an answered line, the
        // notices picture A) is not part of this measure.
        Notices.shared.clear()
        d.select(session: nil)
        d.pinned = DeskReplyFixture.state(long: long)
        settle(0.6)
        d.main.contentView.scroll(to: .zero)
        d.main.reflectScrolledClipView(d.main.contentView)
        settle(0.3)
        let keys = DeskReplyFixture.backKeys
        let cards = keys.map { d.rows["back:\($0)"] }
        let hs = cards.map { $0?.frame.height ?? 0 }
        let folds = keys.map { d.folds["back:\($0)"] }
        check("desk_reply_cards_listed", cards.allSatisfy { $0 != nil } && folds.allSatisfy { $0?.isCut == true }, "\(d.rows.keys.filter { $0.hasPrefix("back:") }.sorted())")
        check("desk_reply_card_height_bounded", hs[0] > 100 && abs(hs[0] - hs[1]) < 0.5 && abs(hs[1] - hs[2]) < 0.5, "40 lines \(hs[0]), 6 lines \(hs[1]), 12 lines \(hs[2])")
        let visH = d.main.contentView.bounds.height
        let bottoms = cards.map { c in c.map { $0.convert($0.bounds, to: d.main.documentView).maxY } ?? 9999 }
        let tops = cards.map { c in c.map { $0.convert($0.bounds, to: d.main.documentView).minY } ?? 9999 }
        // Design I's cards are taller (the band, the project and title, the reply box: the maccards picture B, picked
        // 2026-11-29): two whole on screen at 900 high, the third starting under them.
        check("desk_back_cards_two_fit", bottoms[0] <= visH && bottoms[1] <= visH && tops[2] < visH - 40 && window.contentView?.bounds.height == 900,
              "main \(Int(visH)) high; cards from \(tops.map { Int($0) }) to \(bottoms.map { Int($0) })")
        check("desk_reply_cards_bold", zip(folds, DeskReplyFixture.boldWords).allSatisfy { f, w in f.map { bold($0.doc, w) } ?? false })
        deskShot("desk-11-three-back-to-you.png")
        // The panel on the long one, beside the three.
        d.select(session: keys[0])
        check("desk_reply_layout_panel", wait(3) { d.detailReply != nil })
        settle(0.4)
        deskShot("desk-11-three-back-to-you-panel.png")
        d.select(session: nil)
        d.pinned = nil
        settle(0.4)
    }

    /// Whether `words` sit inside the part of `v`'s text its fold or scroll view shows.
    private func visible(_ v: NSView, _ words: String, in sv: NSScrollView? = nil) -> Bool {
        let doc: DocView? = (v as? DocView) ?? (v as? DeskFold)?.doc
        guard let doc, let lm = doc.text.layoutManager, let tc = doc.text.textContainer else { return false }
        let r = (doc.text.string as NSString).range(of: words)
        guard r.location != NSNotFound else { return false }
        let box = doc.text.convert(lm.boundingRect(forGlyphRange: lm.glyphRange(forCharacterRange: r, actualCharacterRange: nil), in: tc), to: nil)
        let clip: NSView = sv?.contentView ?? v
        return clip.convert(clip.bounds, to: nil).insetBy(dx: -1, dy: -1).contains(box)
    }

    /// Whether `words` are drawn bold in a Markdown view.
    private func bold(_ doc: DocView, _ words: String) -> Bool {
        guard let ts = doc.text.textStorage else { return false }
        let r = (ts.string as NSString).range(of: words)
        guard r.location != NSNotFound, let f = ts.attribute(.font, at: r.location, effectiveRange: nil) as? NSFont else { return false }
        let w = ((f.fontDescriptor.object(forKey: .traits) as? [NSFontDescriptor.TraitKey: Any])?[.weight] as? NSNumber)?.doubleValue ?? 0
        return f.fontDescriptor.symbolicTraits.contains(.bold) || w >= 0.3
    }

    private func findView(_ v: NSView, _ match: (NSView) -> Bool) -> NSView? {
        if match(v) { return v }
        for s in v.subviews { if let f = findView(s, match) { return f } }
        return nil
    }
}

/// The state the layout check draws: three sessions handed back with replies of 40, 6 and 12 lines, three at work,
/// one waiting on others, three idle for days. Made-up projects and words.
enum DeskReplyFixture {
    static let backKeys = ["reel-maker/sf-r", "jump-game/sf-j", "letter-press/sf-l"]
    static let boldWords = ["The reel is cut", "Coyote time is at 90 ms", "The footer is on every page"]
    static let six = """
    **Coyote time is at 90 ms** in build 0.4.2, and the test level plays.
    1. **Jump from the ledge** in the first room: it should still catch you.
    2. **Try the long gap** in room three: no more free jumps off its edge.
    3. **Run the speed level** once: nothing else should feel different.
    The build is in builds/jump-0.4.2.zip, tests pass (48 of 48).
    Say if 90 ms feels right and I will make it the default.
    """
    static let twelve = """
    **The footer is on every page** of the three letters, not only the first.

    What changed:

    - The footer is a page footer now, so it repeats.
    - The page number sits on its right, "2 of 3".
    - The first page keeps the address block above it.

    Checked by printing the long letter to PDF: docs/letters/long.pdf, 3 pages, the footer on each.

    Not done: the envelope sizes, which you asked for next week.

    The layout is committed on this Mac only.
    """

    static func state(long: String) -> HubState {
        let now = Date()
        let iso = { (min: Double) -> String in
            let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            return f.string(from: now.addingTimeInterval(-min * 60))
        }
        func row(_ pid: String, _ sf: String, _ title: String, group: String, board: String, now line: String, since: Double, reply: String? = nil, model: Bool = true, ctx: Int = 31) -> [String: Any] {
            var r: [String: Any] = ["key": "\(pid)/\(sf)", "project": pid, "projectName": pid, "surfaceId": sf, "title": title, "state": group == "back" ? "handback" : group == "moving" ? "working" : "stale",
                                    "board": board, "group": group, "now": line, "nowFrom": "headline", "since": iso(since), "options": [], "cards": [], "checks": [], "program": false,
                                    "context": ["pct": ctx, "threshold": 70]]
            if model { r["model"] = ["name": "Opus 5.5", "short": "Opus"] }
            if let reply { r["reply"] = reply; r["recap"] = line; r["replyCut"] = false }
            return r
        }
        let sessions: [[String: Any]] = [
            row("reel-maker", "sf-r", "Demo reel", group: "back", board: "you", now: "Say which track and I will lay it in.", since: 4, reply: long, ctx: 41),
            row("jump-game", "sf-j", "Jump feel", group: "back", board: "you", now: "Say if 90 ms feels right.", since: 12, reply: six),
            row("letter-press", "sf-l", "Letter footer", group: "back", board: "you", now: "The layout is committed on this Mac only.", since: 26, reply: twelve),
            row("chord-lab", "sf-c", "Chord detection", group: "moving", board: "work", now: "Testing the detector on the recorded strums", since: 41),
            row("paper-boat", "sf-p", "Hull on slopes", group: "moving", board: "work", now: "Smoothing the tilt over a quarter second", since: 7),
            row("notes-app", "sf-n", "Settings sync", group: "moving", board: "work", now: "Running the settings tests", since: 18),
            row("map-sketch", "sf-m", "Trail sketch", group: "stale", board: "idle", now: "The trail map is sketched in docs/map.png.", since: 60 * 49, model: false),
            row("song-book", "sf-s", "Chord charts", group: "stale", board: "idle", now: "The charts are laid out, two to a page.", since: 60 * 24 * 4, model: false),
            row("bike-shop", "sf-b", "Price list", group: "stale", board: "idle", now: "The price list is updated for the spring.", since: 60 * 24 * 6, model: false),
        ]
        let status = { (id: String, g: String, kind: String, rank: Int, idle: Double?) -> [String: Any] in
            var counts: [String: Int] = ["you": 0, "work": 0, "wait": 0, "idle": 0]
            counts[g] = 1
            var x: [String: Any] = ["id": id, "group": g, "kind": kind, "n": g == "idle" ? 0 : 1, "counts": counts, "rank": rank, "ready": false, "days": true]
            if let m = idle { x["idleSince"] = iso(m) }
            return x
        }
        let projects: [[String: Any]] = [
            status("reel-maker", "you", "you", 0, nil), status("jump-game", "you", "you", 0, nil), status("letter-press", "you", "you", 0, nil),
            status("chord-lab", "work", "work", 1, nil), status("paper-boat", "work", "work", 1, nil), status("notes-app", "work", "work", 1, nil),
            status("print-shop", "wait", "wait", 2, nil),
            status("map-sketch", "idle", "idle", 5, 60 * 49), status("song-book", "idle", "idle", 5, 60 * 24 * 4), status("bike-shop", "idle", "idle", 5, 60 * 24 * 6),
        ]
        let hubProjects: [[String: Any]] = projects.map { p in
            let id = p["id"] as! String
            let mine = sessions.filter { $0["project"] as? String == id }.map { ["surfaceId": $0["surfaceId"]!, "state": $0["state"]!, "topic": $0["title"]!] as [String: Any] }
            return ["id": id, "name": id, "sessions": id == "print-shop" ? [["surfaceId": "sf-w", "state": "stale", "topic": "Poster run"]] : mine]
        }
        let waits: [[String: Any]] = [["project": "print-shop", "projectName": "print-shop", "key": NSNull(), "surfaceId": NSNull(), "title": "Poster run", "waitingOn": "the printer's proofs", "since": iso(60 * 5), "work": NSNull()]]
        let counts: [String: Int] = ["you": 3, "work": 3, "wait": 1, "idle": 3]
        return HubState(["projects": hubProjects, "works": [], "checkpoints": [], "sidebar": ["sections": [], "counts": counts],
                         "desk": ["sessions": sessions, "projects": projects, "waits": waits, "counts": counts]])
    }
}
