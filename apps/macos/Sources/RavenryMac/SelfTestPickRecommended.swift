// The recommended mark in the pick's own pages (the recommended mark picture B, DESK-031), read from what is drawn:
// SelfTestPickZoom (C recommended, with a long reason), SelfTestPickVideo (B, a page's video) and SelfTestPickBig (none
// recommended). Reported: "the recommendations are not shown on the close up page for medias from pick cards".
//
// - side by side: the recommended picture's letter on the card's blue, the others dark, the line under the question;
// - up close, on any variant: the same line, under the question; the recommended one's letter on a blue tile in the
//   name, and on blue in the strip;
// - nothing on anything: the line off the picture, the strip, the bar and the foot inside the page, in a narrow and a
//   low window too.

import AppKit

extension SelfTestBoard {
    /// The colour a view draws at a point (from its top left).
    private func prColor(_ v: NSView, _ x: CGFloat, _ y: CGFloat) -> NSColor? {
        guard let rep = v.bitmapImageRepForCachingDisplay(in: v.bounds), v.bounds.width > 0 else { return nil }
        v.cacheDisplay(in: v.bounds, to: rep)
        let k = CGFloat(rep.pixelsWide) / v.bounds.width
        return rep.colorAt(x: Int(x * k), y: Int(y * k))?.usingColorSpace(.sRGB)
    }
    /// The blue of a recommended letter (never the dark tile's grey, nor what a picture shows through it).
    private func prBlue(_ c: NSColor?) -> Bool { c.map { $0.blueComponent > 0.75 && $0.redComponent < 0.35 && $0.blueComponent - $0.greenComponent > 0.25 } ?? false }
    private func prShown(_ v: NSView) -> [NSView] { v.isHiddenOrHasHiddenAncestor ? [] : [v] + v.subviews.flatMap(prShown) }
    private func prIn(_ v: NSView, _ pk: PickerView) -> NSRect { pk.convert(v.bounds, from: v) }

    /// The recommended line a pick's card says, from the hub's words.
    func recSaid(_ cp: [String: Any]) -> String {
        let r = (cp["words"] as? [String: Any])?["recommended"] as? [String: Any]
        return "\(r?["line"] as? String ?? "no line in the words") \(r?["because"] as? String ?? "no reason in the words")"
    }

    /// Side by side: the letters on blue, by picture (just inside the letter tile's left edge).
    func pickSideBlue(_ pk: PickerView) -> [Bool] { pk.images.map { prBlue(prColor($0, 12.5, 21)) } }
    /// The strip's letters on blue, by variant.
    func pickStripBlue(_ pk: PickerView) -> [Bool] {
        pk.thumbs.map { th in th.superview.flatMap { r in r.subviews.first { $0 is Box } }.map { prBlue(prColor($0, 2.5, $0.bounds.height / 2)) } ?? false }
    }
    /// The recommended line as shown on the page in front, and the blue letter tiles there.
    func pickRecShown(_ pk: PickerView) -> (line: NSTextField?, tiles: [String]) {
        let all = prShown(pk)
        return (all.compactMap { $0 as? NSTextField }.first { $0.stringValue.hasPrefix("Recommended: ") }, all.compactMap { ($0 as? DeskRecTile)?.letter })
    }

    /// Up close: the line, the picture (or the video), the bar, the strip and the foot each in their own place, in the page.
    func pickCloseClear(_ pk: PickerView) -> (ok: Bool, detail: String) {
        window.contentView?.layoutSubtreeIfNeeded()
        guard let line = pickRecShown(pk).line, let strip = pk.thumbs.first?.superview?.superview, let n = pk.viewing, let pick = pk.buttons["pick\(n + 1)"], let send = pk.buttons["send"], let head = pk.headRow else { return (false, "no line, strip or buttons") }
        let media: NSView = pk.videoPath(n) == nil ? pk.zoom : pk.video
        // The question itself, not its row: the line sits just under it.
        guard let q = textFields(head).max(by: { ($0.font?.pointSize ?? 0) < ($1.font?.pointSize ?? 0) }) else { return (false, "no question") }
        let r = [("question", prIn(q, pk)), ("line", prIn(line, pk)), ("picture", prIn(media, pk)), ("pick", prIn(pick, pk)), ("strip", prIn(strip, pk)), ("send", prIn(send, pk))]
        var bad: [String] = []
        for (i, a) in r.enumerated() {
            if !pk.bounds.insetBy(dx: -0.5, dy: -0.5).contains(a.1) { bad.append("\(a.0) outside") }
            for b in r[(i + 1)...] where a.1.insetBy(dx: 0.5, dy: 0.5).intersects(b.1.insetBy(dx: 0.5, dy: 0.5)) { bad.append("\(a.0) on \(b.0)") }
        }
        if media.bounds.height < 120 { bad.append("picture \(Int(media.bounds.height)) high") }
        return (bad.isEmpty, (bad.isEmpty ? "clear" : bad.joined(separator: ", ")) + " | page \(pk.bounds.size) " + r.map { "\($0.0) \($0.1.integral)" }.joined(separator: ", "))
    }

    /// The whole of it, on a pick whose variant `rec` is recommended with `line` (its reason after it). Leaves the pick side by side.
    func pickRecommended(_ p: String, _ pk: PickerView, rec: Int, other: Int, line: String, shots: String) {
        let n = pk.images.count, want = (0..<n).map { $0 == rec }, letter = String(UnicodeScalar(UInt8(65 + rec)))
        window.contentView?.layoutSubtreeIfNeeded()
        let sb = pickSideBlue(pk), s = pickRecShown(pk)
        check("\(p)_rec_side_letter_blue", n > 0 && sb == want, "\(sb)")
        let lf = s.line.map { prIn($0, pk) } ?? .zero, i0 = pk.images.first.map { prIn($0, pk) } ?? .zero
        let q0 = pk.headRow.flatMap { textFields($0).max { ($0.font?.pointSize ?? 0) < ($1.font?.pointSize ?? 0) } }.map { prIn($0, pk) } ?? .zero
        // Whole here, however long: the page scrolls.
        let fits = s.line.map { $0.bounds.height + 1 >= $0.cell!.cellSize(forBounds: NSRect(x: 0, y: 0, width: $0.bounds.width, height: 10000)).height } ?? false
        check("\(p)_rec_side_line_under_question", s.line?.stringValue == line && s.tiles == [letter] && lf.maxY + 10 <= i0.minY && q0.maxY + 4 <= lf.minY && fits, "\(s.line?.stringValue ?? "no line") tiles \(s.tiles) question \(q0.integral) line \(lf.integral) first picture \(i0.integral)")
        pictures("\(shots)-side")
        for (v, name) in [(rec, "recommended"), (other, "other")] {
            size(1280, 820)
            pk.view(v)
            settle(0.6)
            window.contentView?.layoutSubtreeIfNeeded()
            let c = pickRecShown(pk), st = pickStripBlue(pk)
            check("\(p)_rec_close_line_on_\(name)", c.line?.stringValue == line, c.line?.stringValue ?? "no line")
            // The line's own tile, and the name's on the recommended one only.
            check("\(p)_rec_close_name_letter_on_\(name)", c.tiles.count == (v == rec ? 2 : 1) && Set(c.tiles) == [letter], "\(c.tiles)")
            check("\(p)_rec_strip_letter_blue_on_\(name)", st == want, "\(st)")
            for (w, h) in [(1280, 820), (900, 760), (900, 560)] as [(CGFloat, CGFloat)] {
                size(w, h)
                let cl = pickCloseClear(pk)
                check("\(p)_rec_close_clear_on_\(name)_\(Int(w))x\(Int(h))", cl.ok, cl.detail)
            }
            picture("native-\(shots)-\(name)-low.png")
            pictures("\(shots)-\(name)")
        }
        size(1280, 820)
        NSApp.appearance = NSAppearance(named: .darkAqua)
        pk.view(nil)
        settle(0.3)
    }

    /// A pick that recommends none: no line, no blue letter, side by side and up close.
    func pickNoneRecommended(_ p: String, _ pk: PickerView) {
        let s = pickRecShown(pk)
        let page = pk.viewing == nil ? "side" : "close"
        let blue = pk.viewing == nil ? pickSideBlue(pk) : pickStripBlue(pk)
        check("\(p)_no_rec_\(page)_as_before", s.line == nil && s.tiles.isEmpty && !blue.isEmpty && !blue.contains(true), "line \(s.line?.stringValue ?? "none") tiles \(s.tiles) blue \(blue)")
    }
}
