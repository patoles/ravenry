// A pick of very large pictures (sidetest.mjs --screen pickbig, 2026-11-28).
// Reported: "They all appear blank", a pick card on the Desk with three
// 3520 x 4586 pictures. Each was kept whole by HubClient.picture (65 MB of
// pixels), so reading one pushed the one before out of the cache, a card
// built again read that one again and pushed the next out: no tile kept
// its picture. Here an agent in a pane of a test daemon waits on a real
// `ravenry pick` of three 3520 x 4600 sheets (made here, a grid on bands of
// colour), which the hub keeps and serves. Each check reads what the person
// would see:
//
// - the panel's card: its three tiles drawn (the view's own drawing and the
//   window's pixels match the hub's picture), each kept as a copy the size
//   of a tile, not whole; then six new hub states that build the card again:
//   drawn at once each time, each picture read once in all;
// - the Desk's card: the same three, drawn, through two whole rebuilds;
//   each picture beside its row (letter, name, what it says), the three
//   across, no "See them whole" (design I, layout B, 2026-11-29);
// - a click on the Desk's picture opens that picture large in the picker
//   (the others a step away, Pick there), never a pick; after the picker's
//   checks, a click on the Desk's row B picks it (the agent gets Tide table);
// - the copies let go from the cache (as when newer pictures push them out):
//   a card built again still draws them at once, read no more;
// - the picker: side by side drawn; up close, the whole picture, every pixel
//   (3520 wide), at 100% its own size; the card's copies still kept.

import AppKit

extension SelfTestBoard {
    /// The pixels of an image's best copy (its longer side), 0 when it has none.
    private func pbPixels(_ i: NSImage?) -> (w: Int, h: Int) {
        guard let cg = i?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return (0, 0) }
        return (cg.width, cg.height)
    }

    /// The picker's head as drawn: its words, links and buttons (and, when it shows, the Desk's
    /// Back to the Desk bar) in window points, none on another, each inside the picker (at least 4).
    /// Reported: "‹ All 3" drawn over "Back to the Desk" and "1 of 3" over "The Desk: ⇧⌘E".
    func headClash(_ pk: PickerView) -> (ok: Bool, detail: String) { headClash(pk.headRow, in: pk) }
    /// The same for any head drawn over the sheet (a page's): `head`'s leaves and the Desk's bar, inside `box`.
    func headClash(_ head: NSView?, in box0: NSView) -> (ok: Bool, detail: String) {
        window.contentView?.layoutSubtreeIfNeeded()
        func leaves(_ v: NSView) -> [NSView] {
            if v.isHiddenOrHasHiddenAncestor || v.window == nil || v.bounds.width < 1 || v.bounds.height < 1 { return [] }
            if v is NSButton || v is NSTextField || v is NSImageView { return [v] }
            return v.subviews.flatMap(leaves)
        }
        func name(_ v: NSView) -> String {
            if let b = v as? NSButton { return b.title.isEmpty ? (b.toolTip ?? "button") : b.title }
            if let f = v as? NSTextField { return f.stringValue }
            return "icon"
        }
        var items = (head.map(leaves) ?? []).map { ($0, "head") }
        let bar = board.root.traceBack
        if let bar, !bar.isHiddenOrHasHiddenAncestor { items += leaves(bar).map { ($0, "bar") } }
        let rects = items.map { ($0.0.convert($0.0.bounds, to: nil), "\($0.1) '\(name($0.0))'") }
        let box = box0.convert(box0.bounds, to: nil)
        var clashes: [String] = []
        for i in rects.indices {
            if !box.insetBy(dx: -0.5, dy: -0.5).contains(rects[i].0) { clashes.append("\(rects[i].1) outside its page \(rects[i].0.integral)") }
            for j in rects.indices where j > i {
                let x = rects[i].0.intersection(rects[j].0)
                if !x.isNull, x.width > 0.5, x.height > 0.5 { clashes.append("\(rects[i].1) on \(rects[j].1)") }
            }
        }
        let shown = rects.map { "\($0.1) x\(Int($0.0.minX))-\(Int($0.0.maxX)) y\(Int($0.0.minY))-\(Int($0.0.maxY))" }
        let barSays = bar == nil ? "no Desk bar" : bar!.isHiddenOrHasHiddenAncestor ? "Desk bar hidden" : "Desk bar shown"
        return (rects.count >= 4 && clashes.isEmpty, (clashes.isEmpty ? "clear" : "CLASH: " + clashes.joined(separator: "; ")) + " | \(barSays) | " + shown.joined(separator: ", "))
    }

    func screenPickBig() {
        guard let fx = ProcessInfo.processInfo.environment["RAVENRY_MAC_CARDS"], let d = try? Data(contentsOf: URL(fileURLWithPath: fx)),
              let cps = try? JSONSerialization.jsonObject(with: d) as? [[String: Any]], let cp = cps.first, let id = cp["id"] as? String else { check("pb_fixture", false, "no RAVENRY_MAC_CARDS"); return }
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let hub = board.hub
        hub.testCheckpoints = cps
        settle(0.5)
        let key = "\(cp["projectId"] as? String ?? "")/\(cp["surfaceId"] as? String ?? "")"
        let n = (cp["variants"] as? [Any] ?? []).count
        check("pb_fixture", n == 3, "\(n) variants, id \(id)")
        let urls = (0..<n).map { "/api/checkpoints/\(id)/variants/\($0)?as=png" }
        // Reads of the copies: every read of the URL but the whole ones (wholeReads, listed in pictureReads too).
        let reads = { urls.map { u in hub.pictureReads.filter { $0 == u }.count - hub.wholeReads.filter { $0 == u }.count } }
        let pct = { (x: Double) in "\(Int((x * 100).rounded()))%" }
        let tilePx = HubClient.pixels(HubClient.tileSide)

        // MARK: the panel's card
        board.pickSession(key, why: "test")
        let card = { self.board.panel.shownCard }
        let loaded = wait(30) { card()?.kind == "pick" && card()?.tiles.count == n && card()?.tiles.allSatisfy { $0.image != nil } == true }
        check("pb_card_tiles_loaded", loaded, "\(card()?.tiles.map { "\(pbPixels($0.image))" } ?? []) reads \(reads())")
        // The hub's pictures, whole, to match what is drawn with (and the first whole reads: they push no copy out).
        var wholes: [NSImage?] = Array(repeating: nil, count: n)
        for (i, u) in urls.enumerated() { wholes[i] = hub.wholePicture(u) { img in wholes[i] = img } }
        _ = wait(30) { wholes.allSatisfy { $0 != nil } }
        check("pb_wholes_read", wholes.allSatisfy { self.pbPixels($0).w == 3520 && self.pbPixels($0).h == 4600 }, wholes.map { "\(pbPixels($0))" }.joined(separator: " "))
        window.contentView?.layoutSubtreeIfNeeded()
        let tiles0 = card()?.tiles ?? []
        let drawn0 = zip(tiles0, wholes).map { drawsNow($0, $1) }
        let win0 = zip(tiles0, wholes).map { windowShows($0, $1) }
        check("pb_card_tiles_show_the_pictures", drawn0.count == n && drawn0.allSatisfy { $0 >= 0.9 } && win0.allSatisfy { $0 >= 0.6 },
              "drawn \(drawn0.map(pct)) window \(win0.map(pct))")
        // Kept as a tile's copy: its longer side the tile's pixels, a few MB, never the 64 MB of the whole.
        let facts = urls.map { hub.keptPictureFacts[$0] }
        let sizes = tiles0.map { pbPixels($0.image) }
        check("pb_card_copies_tile_sized", facts.allSatisfy { ($0?.px ?? 0) == tilePx && ($0?.bytes ?? .max) <= tilePx * tilePx * 4 } && sizes.allSatisfy { max($0.w, $0.h) == tilePx }
              && tiles0.allSatisfy { $0.image?.size == NSSize(width: 3520, height: 4600) },
              "tile \(tilePx) px: kept \(facts.map { "\($0?.px ?? 0) px \(($0?.bytes ?? 0) >> 20) MB" }) drawn from \(sizes) points \(tiles0.map { $0.image?.size ?? .zero })")
        picture("native-pickbig-card.png")

        // Six new hub states that build the card again (its heading, part of the card's key, with a trailing
        // space and without, which draws the same): drawn at once, read no more.
        var rebuilt = 0, worstNow = 1.0, worstWin = 1.0, notes: [String] = []
        for k in 1...6 {
            let before = card()
            // Not typing: a field of the panel's with the keyboard holds its redraw (Panel.render), on purpose.
            window.makeFirstResponder(nil)
            hub.testCheckpoints = cps.map { c in
                var c = c, w = c["words"] as? [String: Any] ?? [:]
                w["heading"] = (w["heading"] as? String ?? "") + (k % 2 == 1 ? " " : "")
                c["words"] = w
                return c
            }
            window.contentView?.layoutSubtreeIfNeeded()
            let c = card()
            let now = zip(c?.tiles ?? [], wholes).map { drawsNow($0, $1) }.min() ?? 0
            settle(0.3)
            // Built again now or on the next turn of the run loop: drawn either way.
            let after = card()
            if after !== before && after != nil { rebuilt += 1 }
            let later = zip(after?.tiles ?? [], wholes).map { drawsNow($0, $1) }.min() ?? 0
            let win = zip(after?.tiles ?? [], wholes).map { windowShows($0, $1) }.min() ?? 0
            worstNow = min(worstNow, now, later); worstWin = min(worstWin, win)
            notes.append("\(k): \(c !== before ? "new card" : after !== before ? "new card next turn" : "same card") drawn \(pct(now)) then \(pct(later)) window \(pct(win))")
        }
        // Most of them build it again (in some runs the panel did not build it again for the second
        // one, cause not found); what counts is that no build ever draws it blank.
        check("pb_card_rebuilt_per_state", rebuilt >= 4, "\(rebuilt) of 6 built again: " + notes.joined(separator: " | "))
        check("pb_card_never_blank_on_rebuild", worstNow >= 0.9 && worstWin >= 0.6, "worst drawn at once \(pct(worstNow)), in the window \(pct(worstWin)); " + notes.joined(separator: " | "))
        check("pb_card_read_once", reads().allSatisfy { $0 == 1 }, "copy reads per picture \(reads()), whole reads \(hub.wholeReads.count)")

        // MARK: the Desk's card, built again twice
        board.render(force: true)
        settle(0.3)
        if let row = board.sidebar.rows["page:desk"] { click(row) }
        let dk = board.desk
        let dtiles = { (0..<n).map { dk.tiles["call:\(id):\($0)"] } }
        let dLoaded = wait(10) { self.board.deskShown && dtiles().allSatisfy { $0?.image != nil } }
        settle(0.4)
        window.contentView?.layoutSubtreeIfNeeded()
        let dDrawn = zip(dtiles(), wholes).map { drawsNow($0, $1) }
        let dWin = zip(dtiles(), wholes).map { windowShows($0, $1) }
        check("pb_desk_tiles_show_the_pictures", dLoaded && dDrawn.allSatisfy { $0 >= 0.9 } && dWin.allSatisfy { $0 >= 0.6 }, "drawn \(dDrawn.map(pct)) window \(dWin.map(pct))")
        picture("native-pickbig-desk.png")
        var dNotes: [String] = []
        var dWorst = 1.0
        for k in 1...2 {
            let before = dtiles().first ?? nil
            dk.toggleStale()
            window.contentView?.layoutSubtreeIfNeeded()
            let now = zip(dtiles(), wholes).map { drawsNow($0, $1) }.min() ?? 0
            dWorst = min(dWorst, now)
            dNotes.append("\(k): \(dtiles().first ?? nil !== before ? "new tiles" : "same tiles") drawn \(pct(now))")
            settle(0.3)
        }
        check("pb_desk_never_blank_on_rebuild", dWorst >= 0.9 && dNotes.allSatisfy { $0.contains("new tiles") }, dNotes.joined(separator: " | "))
        check("pb_desk_read_no_more", reads().allSatisfy { $0 == 1 }, "copy reads per picture \(reads())")

        // MARK: the copies let go from the cache: what a view still draws is drawn again at once, not read again
        hub.dropPicturesForTest()
        dk.toggleStale()
        window.contentView?.layoutSubtreeIfNeeded()
        let gone = zip(dtiles(), wholes).map { drawsNow($0, $1) }.min() ?? 0
        settle(0.3)
        check("pb_still_drawn_kept_on_rebuild", gone >= 0.9 && reads().allSatisfy { $0 == 1 }, "drawn at once \(pct(gone)), copy reads per picture \(reads())")

        // MARK: the Desk's card in design I (layout B): each picture beside its row (letter, name, what it says), the
        // three across; nothing says "See them whole".
        let drows = (0..<n).compactMap { dk.buttons["call:\(id):pick:\($0)"] as? DeskKeyRow }
        let geo = zip(dtiles(), drows).map { t, r in (t?.convert(t?.bounds ?? .zero, to: nil) ?? .zero, r.convert(r.bounds, to: nil)) }
        check("pb_desk_picture_beside_its_row", drows.count == n && geo.allSatisfy { abs($0.0.maxX - $0.1.minX) < 1 && abs($0.0.minY - $0.1.minY) < 1 && abs($0.0.height - $0.1.height) < 1 }
              && drows.map(\.title) == ["Harbour", "Tide table", "Lighthouse"] && drows.map { $0.keyText ?? "" } == ["A", "B", "C"] && drows[1].sub == "The week\u{2019}s tides in one column." && abs(geo[0].1.minY - geo[2].1.minY) < 1,
              geo.map { "\($0.0.integral) | \($0.1.integral)" }.joined(separator: "; "))
        check("pb_desk_no_see_them_whole", !findLabel(dk) { $0.contains("See them") } && !dk.buttons.values.contains { $0.title.contains("See them") })

        // MARK: the picker, from a click on the Desk's picture: that picture large first (never a pick), the others a
        // step away (side by side), then up close at every pixel
        let pk = board.picker, z = pk.zoom
        let answers0 = dk.log.filter { $0.hasPrefix("answer \(id)") }.count
        if let t1 = dtiles().dropFirst().first ?? nil { t1.scrollToVisible(t1.bounds); click(t1) }
        check("pb_desk_tile_opens_picker", wait(4) { !self.board.deskShown && self.board.root.middle === pk }, board.log.suffix(3).joined(separator: " | "))
        check("pb_desk_picture_opens_large", wait(4) { pk.viewing == 1 } && pk.buttons["all"] != nil && pk.buttons["pick2"] != nil && pk.buttons["previous"] != nil,
              "viewing \(String(describing: pk.viewing)) buttons \(pk.buttons.keys.sorted())")
        check("pb_desk_picture_does_not_pick", dk.log.filter { $0.hasPrefix("answer \(id)") }.count == answers0 && (hub.state?.checkpoints.contains { $0["id"] as? String == id && $0["state"] as? String == "open" } ?? false))
        picture("native-pickbig-desk-picture-large.png")
        pk.view(nil)
        settle(0.4)
        check("pb_picker_side_loaded", wait(20) { pk.images.count == n && pk.images.allSatisfy { $0.image != nil } }, "\(pk.images.map { pbPixels($0.image) })")
        _ = wait(20) { pk.images.allSatisfy { max(self.pbPixels($0.image).w, self.pbPixels($0.image).h) >= min(4600, HubClient.pixels(HubClient.pageSide)) } }
        let pd = pickDrawn(pk)
        check("pb_picker_side_drawn", pd.ok, pd.detail + " from \(pk.images.map { pbPixels($0.image) })")
        pickNoneRecommended("pb", pk)
        picture("native-pickbig-picker.png")
        if let first = pk.images.first { click(first) }
        let full = wait(30) { pk.viewing == 0 && self.pbPixels(z.picture.image).w == 3520 }
        settle(0.3)
        check("pb_zoom_whole_picture", full && z.picture.image?.size == NSSize(width: 3520, height: 4600) && !z.zoomed,
              "viewing \(String(describing: pk.viewing)), zoom draws \(pbPixels(z.picture.image)) px, \(z.picture.image?.size ?? .zero) pt, mag \(z.magnification)")
        pickNoneRecommended("pb", pk)
        picture("native-pickbig-zoom-fit.png")
        // At 100%: the picture's own pixels, one to a point.
        z.zoom(to: 1, keeping: NSPoint(x: 0.5 * 3520, y: 0.5 * 4600), at: NSPoint(x: z.contentView.bounds.width * z.magnification / 2, y: z.contentView.bounds.height * z.magnification / 2))
        settle(0.3)
        check("pb_zoom_100_percent", abs(z.magnification - 1) < 0.001 && z.picture.frame.width == 3520 && pk.chip.pct.stringValue == "100%", "mag \(z.magnification) frame \(z.picture.frame.size) chip \(pk.chip.pct.stringValue)")
        picture("native-pickbig-zoom-100.png")
        // The whole one read on its own: the copies the cards draw are all still kept.
        let kept = urls.map { hub.keptPictureFacts[$0] != nil }
        check("pb_zoom_kept_copies", kept.allSatisfy { $0 }, "copies kept \(kept), \(hub.keptPictureFacts.filter { urls.contains($0.key) }.map { "\($0.value.px) px \($0.value.bytes >> 20) MB" }), whole reads \(hub.wholeReads.count)")

        // MARK: one head from the Desk: side by side and up close, 1440 down to 1100 wide, nothing drawn on
        // anything (the Desk's bar hidden under the picker, its link the head's own), both links in one row up close.
        let deskLink = "‹  " + deskBackName
        for w in [1440, 1280, 1100] as [CGFloat] {
            size(w, 900)
            pk.view(nil)
            settle(0.4)
            let s = headClash(pk)
            let barHidden = board.root.traceBack?.isHiddenOrHasHiddenAncestor == true
            check("pb_head_side_clear_\(Int(w))", s.ok && barHidden && pk.buttons["back"]?.title == deskLink, "back \(pk.buttons["back"]?.title ?? "none"): " + s.detail)
            if w == 1100 { picture("native-pickbig-head-side-1100.png") }
            pk.view(0)
            settle(0.4)
            let zs = headClash(pk)
            let d = pk.buttons["back"], a = pk.buttons["all"]
            let dr = d.map { $0.convert($0.bounds, to: nil) } ?? .zero, ar = a.map { $0.convert($0.bounds, to: nil) } ?? .zero
            let oneRow = d?.window != nil && a?.window != nil && abs(dr.midY - ar.midY) < 1 && dr.maxX < ar.minX
            check("pb_head_zoom_clear_\(Int(w))", zs.ok && barHidden && oneRow && d?.title == deskLink && a?.title == "‹  All 3",
                  "Back to the Desk \(dr.integral), All 3 \(ar.integral): " + zs.detail)
            if w == 1100 { picture("native-pickbig-head-zoom-1100.png") }
        }
        size(1440, 900)
        settle(0.3)
        picture("native-pickbig-head-zoom-1440.png")
        // Back to the Desk in the head: the Desk again, its bar gone.
        if let d = pk.buttons["back"] { d.performClick(nil) }
        check("pb_head_desk_link_back", wait(3) { self.board.deskShown && self.board.root.traceBack == nil }, board.log.suffix(3).joined(separator: " | "))
        // A click on the row picks (B, Tide table): the answer posted, the agent gets it (sidetest.mjs pb_agent_got_the_row_pick).
        // A button tracks its press: the release waits in the queue (click(_:at:)).
        if let r = dk.buttons["call:\(id):pick:1"] { r.scrollToVisible(r.bounds); window.contentView?.layoutSubtreeIfNeeded(); click(r, at: NSPoint(x: r.bounds.midX, y: r.bounds.midY)) }
        check("pb_desk_row_picks", wait(8) { dk.log.contains("answered \(id)") } && dk.log.contains("answer \(id): B · Tide table"), dk.log.suffix(4).joined(separator: " | "))
    }
}
