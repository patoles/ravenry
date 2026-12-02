// --screen desk (SelfTestDesk.swift): nothing in the Desk's middle column is cut at its edge. At the window's least
// width with the Desk shown, without and with the chat panel open, and at 1280 and 1440 with the chat panel open:
//
// - the column lies in the window, left of the panel, and its rows are as wide as it (never wider, scrolled out of sight);
// - every label, button, icon and tag in it lies inside the column and inside each view around it, side to side;
// - every control that keeps its whole width (a button, a time, a model, a tag) has it (a button wider than its row
//   shows all its words, wrapped);
// - "Open its chat" on a working session's Moving line is what a press at its middle reaches.

import AppKit

extension SelfTestBoard {
    func deskFit(_ d: DeskView, _ chord: String) {
        d.pinned = nil
        d.select(session: nil)
        settle(0.3)
        let least = window.contentMinSize.width
        let cases: [(name: String, w: CGFloat, chat: Bool)] = [("min", least, false), ("min-chat", least, true), ("1280-chat", 1280, true), ("1440-chat", 1440, true)]
        for c in cases {
            size(c.w, 900)
            if c.chat && !(d.panelTab == .chat && d.selectedSession == chord), let b = d.buttons["movingChat:\(chord)"] { pressDesk(b) }
            if !c.chat { d.select(session: nil) }
            _ = wait(3) { !c.chat || (d.panelTab == .chat && d.selectedSession == chord) }
            settle(0.6)
            window.contentView?.layoutSubtreeIfNeeded()
            let n = "desk_fit_\(c.name.replacingOccurrences(of: "-", with: "_"))"
            let main = d.main.frame, panel = d.detailFrame
            // Too narrow for the column beside the panel: the sidebar stays and the panel lies over the column (the sweep's
            // notes, 2026-12-01: the sidebar never goes with nothing in its place).
            if c.chat, d.main.isHidden, let p = panel {
                check("\(n)_panel_over_the_column_sidebar_kept", !d.nav.isHidden && p.minX >= DeskView.sideW && p.maxX <= d.bounds.width + 0.5,
                      "window \(Int(window.contentView?.bounds.width ?? 0)), panel \(p)")
                deskShot("desk-fit-\(c.name).png")
                continue
            }
            check("\(n)_column_placed", main.minX >= 0 && main.maxX <= d.bounds.width + 0.5 && (panel.map { main.maxX <= $0.minX + 0.5 && $0.maxX <= d.bounds.width + 0.5 } ?? true) && (!c.chat || panel != nil),
                  "window \(Int(window.contentView?.bounds.width ?? 0)) (least \(Int(least))), column \(main), panel \(panel.map { "\($0)" } ?? "none")")
            let docW = d.main.documentView?.frame.width ?? 0, clipW = d.main.contentView.bounds.width
            check("\(n)_rows_as_wide_as_column", docW <= clipW + 0.5, "rows \(docW), column \(clipW)")
            let r = fitReport(d)
            check("\(n)_all_inside", r.checked > 40 && r.out.isEmpty, "\(r.checked) views, \(r.out.count) out: " + r.out.prefix(6).joined(separator: "; "))
            check("\(n)_controls_whole", r.whole > 15 && r.cut.isEmpty, "\(r.whole) controls, \(r.cut.count) cut: " + r.cut.prefix(6).joined(separator: "; "))
            let open = d.buttons["movingChat:\(chord)"]
            check("\(n)_open_its_chat_pressable", open.map { reaches($0, in: d) } ?? false, open.map { reachWhy($0, in: d) } ?? "no Open its chat on the Moving line")
            // The column's top (Your calls: a dialog's long answer wraps in its button), then the Moving line.
            d.main.contentView.scroll(to: .zero)
            d.main.reflectScrolledClipView(d.main.contentView)
            deskShot("desk-fit-\(c.name)-top.png")
            if let row = d.rows["session:\(chord)"] { row.scrollToVisible(row.bounds) }
            deskShot("desk-fit-\(c.name).png")
            d.main.contentView.scroll(to: .zero)
            d.main.reflectScrolledClipView(d.main.contentView)
        }
        d.select(session: nil)
        size(1440, 900)
        settle(0.3)
    }

    /// The middle column's labels, buttons, icons and tags: those out of the column or of a view around them (side to
    /// side), and those that keep their whole width but were given less.
    private func fitReport(_ d: DeskView) -> (checked: Int, out: [String], whole: Int, cut: [String]) {
        guard let doc = d.main.documentView else { return (0, ["no rows"], 0, []) }
        var checked = 0, whole = 0
        var out: [String] = [], cut: [String] = []
        let clip = d.main.contentView
        func name(_ v: NSView) -> String {
            let words = (v as? NSTextField)?.stringValue ?? (v as? RButton)?.title ?? (v as? DeskDashTag)?.text ?? (v as? Icon)?.name ?? ""
            return "\(type(of: v)) \"\(words.prefix(40))\""
        }
        func walk(_ v: NSView) {
            if v.isHidden { return }
            let leaf = v is NSTextField || v is NSButton || v is NSImageView || v is DeskDashTag
            if leaf && v.bounds.width > 0.5 && v.bounds.height > 0.5 {
                checked += 1
                // Its alignment rect (a label's frame reaches 2 points past its words on each side).
                let i = v.alignmentRectInsets
                let own = NSRect(x: i.left, y: 0, width: max(0, v.bounds.width - i.left - i.right), height: v.bounds.height)
                let inClip = v.convert(own, to: clip)
                var why: String?
                if inClip.minX < clip.bounds.minX - 0.5 || inClip.maxX > clip.bounds.maxX + 0.5 { why = "past the column \(Int(inClip.minX))..\(Int(inClip.maxX)) of \(Int(clip.bounds.width))" }
                var a = v.superview
                while why == nil, let s = a, s !== doc {
                    let r = v.convert(own, to: s)
                    if r.minX < s.bounds.minX - 0.5 || r.maxX > s.bounds.maxX + 0.5 { why = "past its \(type(of: s)) \(Int(r.minX))..\(Int(r.maxX)) of \(Int(s.bounds.width))" }
                    a = s.superview
                }
                if let w = why { out.append("\(name(v)) \(w)") }
                // A control that keeps its width (required against squeezing): whole.
                if v.contentCompressionResistancePriority(for: .horizontal) == .required, !(v is NSImageView), v.intrinsicContentSize.width != NSView.noIntrinsicMetric {
                    whole += 1
                    let short = (v as? RButton).map { !$0.showsWholeTitle } ?? (v.bounds.width + 0.5 < v.intrinsicContentSize.width)
                    if short { cut.append("\(name(v)) \(Int(v.bounds.width)) of \(Int(v.intrinsicContentSize.width))") }
                }
            }
            if v is NSTextField || v is NSButton { return }
            for s in v.subviews { walk(s) }
        }
        walk(doc)
        return (checked, out, whole, cut)
    }

    /// A press at the middle of `b`, as the window gets it, reaches `b` (scrolled into view first).
    private func reaches(_ b: NSView, in d: DeskView) -> Bool {
        guard let hit = hitAt(b) else { return false }
        return hit === b || hit.isDescendant(of: b)
    }
    private func hitAt(_ b: NSView) -> NSView? {
        guard b.window === window, let root = window.contentView else { return nil }
        b.scrollToVisible(b.bounds)
        window.contentView?.layoutSubtreeIfNeeded()
        let p = b.convert(NSPoint(x: b.bounds.midX, y: b.bounds.midY), to: nil)
        return root.hitTest(root.superview?.convert(p, from: nil) ?? p)
    }
    private func reachWhy(_ b: NSView, in d: DeskView) -> String {
        let hit = hitAt(b)
        return "button \(b.convert(b.bounds, to: nil)) \(Int(b.bounds.width))/\(Int(b.intrinsicContentSize.width)) wide, column \(d.main.convert(d.main.bounds, to: nil)), hit \(hit.map { "\(type(of: $0))" } ?? "nothing")"
    }
}
