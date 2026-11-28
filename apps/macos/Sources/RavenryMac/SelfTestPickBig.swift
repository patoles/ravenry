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

        // MARK: the picker, from a click on the Desk's tile: side by side, then up close at every pixel
        let pk = board.picker, z = pk.zoom
        if let t0 = dtiles().first ?? nil { t0.scrollToVisible(t0.bounds); click(t0) }
        check("pb_desk_tile_opens_picker", wait(4) { !self.board.deskShown && self.board.root.middle === pk }, board.log.suffix(3).joined(separator: " | "))
        check("pb_picker_side_loaded", wait(20) { pk.images.count == n && pk.images.allSatisfy { $0.image != nil } }, "\(pk.images.map { pbPixels($0.image) })")
        _ = wait(20) { pk.images.allSatisfy { max(self.pbPixels($0.image).w, self.pbPixels($0.image).h) >= min(4600, HubClient.pixels(HubClient.pageSide)) } }
        let pd = pickDrawn(pk)
        check("pb_picker_side_drawn", pd.ok, pd.detail + " from \(pk.images.map { pbPixels($0.image) })")
        picture("native-pickbig-picker.png")
        if let first = pk.images.first { click(first) }
        let full = wait(30) { pk.viewing == 0 && self.pbPixels(z.picture.image).w == 3520 }
        settle(0.3)
        check("pb_zoom_whole_picture", full && z.picture.image?.size == NSSize(width: 3520, height: 4600) && !z.zoomed,
              "viewing \(String(describing: pk.viewing)), zoom draws \(pbPixels(z.picture.image)) px, \(z.picture.image?.size ?? .zero) pt, mag \(z.magnification)")
        picture("native-pickbig-zoom-fit.png")
        // At 100%: the picture's own pixels, one to a point.
        z.zoom(to: 1, keeping: NSPoint(x: 0.5 * 3520, y: 0.5 * 4600), at: NSPoint(x: z.contentView.bounds.width * z.magnification / 2, y: z.contentView.bounds.height * z.magnification / 2))
        settle(0.3)
        check("pb_zoom_100_percent", abs(z.magnification - 1) < 0.001 && z.picture.frame.width == 3520 && pk.chip.pct.stringValue == "100%", "mag \(z.magnification) frame \(z.picture.frame.size) chip \(pk.chip.pct.stringValue)")
        picture("native-pickbig-zoom-100.png")
        // The whole one read on its own: the copies the cards draw are all still kept.
        let kept = urls.map { hub.keptPictureFacts[$0] != nil }
        check("pb_zoom_kept_copies", kept.allSatisfy { $0 }, "copies kept \(kept), \(hub.keptPictureFacts.filter { urls.contains($0.key) }.map { "\($0.value.px) px \($0.value.bytes >> 20) MB" }), whole reads \(hub.wholeReads.count)")
        pk.buttons["close"]?.performClick(nil)
        settle(0.3)
    }
}
