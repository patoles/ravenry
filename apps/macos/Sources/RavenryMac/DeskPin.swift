// The section head pinned at the top of the Desk's column, and a call that arrives above what is read (the new-above
// picture B, picked 2026-12-08: "the Your calls head stays at the top while you are in your calls; its count goes to 6
// and says 1 new above; a click goes up"; docs/NAVIGATION.md, "The Desk's column holds its place").
//
// The column holds its place (Desk.swift holdPlace): a call arriving above the card being read lands out of sight. So
// the head of the section being read stays at the column's top while the column is scrolled past it: Your calls with
// its count and Updates at its right, or, read further down, Ready to accept, Moving, Waiting on others... And a call
// that came above, out of sight, is said on that head, whichever it is: "1 new above · notes-app ↑" (the project of
// the newest; "2 new above ↑" with no name for more), in the calls' colour. A press goes up to the newest; the words
// go once each call that came is in sight, by that press or by a scroll. Nothing floats: the words are the pinned
// head's, and the head is a bar the column starts under, never over a card.
import AppKit

/// A section head of the Desk's column, as the build drew it (Desk.swift mainAll).
struct DeskPinHead {
    let view: NSView
    let key: String
    let title: String
    let color: String
    let n: Int
    let calls: Bool
}

/// The bar the pinned head is drawn in: the window's colour, a line at its foot.
final class DeskPinBar: Box {
    let line = Box(fill: "sep")
    private(set) var row: NSView?
    init() {
        super.init(fill: "win")
        line.translatesAutoresizingMaskIntoConstraints = false
        addSubview(line)
        NSLayoutConstraint.activate([line.leadingAnchor.constraint(equalTo: leadingAnchor), line.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     line.bottomAnchor.constraint(equalTo: bottomAnchor), line.heightAnchor.constraint(equalToConstant: 1)])
        setAccessibilityElement(false)
    }
    required init?(coder: NSCoder) { fatalError() }
    /// Its head's row: `top` points under its top edge (where the head sits in the column, unpinned), `h` high.
    func put(_ r: NSView, top: CGFloat, h: CGFloat) {
        row?.removeFromSuperview()
        row = r
        r.translatesAutoresizingMaskIntoConstraints = false
        addSubview(r)
        NSLayoutConstraint.activate([r.leadingAnchor.constraint(equalTo: leadingAnchor), r.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     r.topAnchor.constraint(equalTo: topAnchor, constant: top), r.heightAnchor.constraint(equalToConstant: h)])
    }
}

extension DeskView {
    /// The room the bar takes above the column's top (the gap under the top bar), and under the head to its line.
    static let pinAbove: CGFloat = 12
    static let pinBelow: CGFloat = 12

    /// The column's frame under a pinned head `h` high.
    static func underPin(_ f: NSRect, _ h: CGFloat) -> NSRect { NSRect(x: f.minX, y: f.minY + h, width: f.width, height: max(10, f.height - h)) }

    /// After a build of the Desk's column: a call new since the last build of the same page whose card is above what is
    /// in sight is one that came above (said on the pinned head until it is in sight). `held`: the same page as the last
    /// build, drawn (another page, the Desk opened again: nothing came above; what is there is the column's own).
    func newAboveAfterBuild(held: Bool) {
        guard !onOwnPage else { return }
        let now = Set(seenCalls.keys).union(rows[DeskView.restartKey] != nil ? [DeskView.restartKey] : [])
        if held, let before = lastCallKeys, !column.isHidden, let doc = column.documentView {
            let top = column.contentView.documentVisibleRect.minY
            for k in now where !before.contains(k) {
                guard let v = rows[k], v.window != nil, v.isDescendant(of: doc) else { continue }
                let f = v.convert(v.bounds, to: doc)
                if f.minY < top - 0.5 {
                    // Its project's name (none for a call of no project).
                    let p = seenCalls[k]?.head.project ?? ""
                    newAbove[k] = p == t("desk.noProject") ? "" : p
                    log.append("new above: \(k)")
                }
            }
        }
        newAbove = newAbove.filter { now.contains($0.key) }
        lastCallKeys = column.isHidden ? nil : now
    }

    /// The cards of the calls that came above, each with its frame in the column, top first (the newest first: Your
    /// calls is the newest first).
    private func newAboveCards() -> [(key: String, f: NSRect)] {
        guard let doc = column.documentView else { return [] }
        return newAbove.keys.compactMap { k -> (key: String, f: NSRect)? in
            guard let v = rows[k], v.window != nil, v.isDescendant(of: doc) else { return nil }
            return (k, v.convert(v.bounds, to: doc))
        }.sorted { $0.f.minY < $1.f.minY }
    }

    /// The head pinned or not, as the column is scrolled now; its words drawn again when they changed. A call that came
    /// above and is now in sight is no longer said.
    func pinUpdate() {
        guard !pinBusy else { return }
        pinBusy = true
        defer { pinBusy = false }
        guard !column.isHidden, !onOwnPage, column.window != nil, let doc = column.documentView else {
            if pinOn { pinSet(false) }
            pinBar.isHidden = true
            if column.isHidden || onOwnPage { lastCallKeys = nil }
            return
        }
        let heads = pinHeads.filter { !$0.view.isHidden && $0.view.isDescendant(of: doc) }.map { (h: $0, f: $0.view.convert($0.view.bounds, to: doc)) }.sorted { $0.f.minY < $1.f.minY }
        guard let first = heads.first else { if pinOn { pinSet(false) }; pinBar.isHidden = true; return }
        // The bar's height: Your calls' head (the tallest, Updates at its right) and the room under it, the same for
        // every section so the column never moves when another head is pinned.
        let callsH = heads.first { $0.h.calls }?.f.height ?? first.f.height
        let h = ceil(max(callsH, 20)) + DeskView.pinBelow
        if !pinOn, abs(h - pinH) > 0.5 { pinH = h }
        // Where the column would be scrolled with no head pinned: the head pinned once its section's head is above it.
        let y = column.contentView.bounds.minY
        let unpinned = pinOn ? y - pinH : y
        pinSet(unpinned > first.f.minY + 0.5)
        let vis = column.contentView.documentVisibleRect
        // The calls that came above, now in sight (its top on the screen, or the card across the whole screen) or gone
        // below it: said no more.
        for c in newAboveCards() where c.f.minY >= vis.minY - 1 || c.f.maxY > vis.maxY {
            newAbove[c.key] = nil
            log.append("new above in sight: \(c.key)")
        }
        guard pinOn else { pinBar.isHidden = true; return }
        // The section read: the last whose head is at or above the column's top.
        let top = heads.last { $0.f.minY < vis.minY + 0.5 } ?? first
        let ups = newAboveCards()
        let upName = ups.count == 1 ? newAbove[ups[0].key].flatMap { $0.isEmpty ? nil : $0 } : nil
        let updates = "\(Notices.shared.waitingCount)|\(Notices.shared.newCount > 0)"
        let sig = "\(top.h.key)|\(top.h.color)|\(top.h.n)|\(top.h.calls ? updates : "")|\(ups.count)|\(upName ?? "")|\(pinH)"
        if sig != pinSig || pinBar.row == nil {
            pinSig = sig
            pinBar.put(pinRow(top.h, ups.count, upName), top: DeskView.pinAbove, h: pinH - DeskView.pinBelow)
        }
        pinBar.isHidden = false
    }

    /// The column under the head pinned or back to the top, what is on the screen staying where it is.
    private func pinSet(_ on: Bool) {
        guard on != pinOn else { return }
        let y = column.contentView.bounds.minY
        pinOn = on
        column.frame = on ? DeskView.underPin(columnBase, pinH) : columnBase
        pinBar.frame = NSRect(x: columnBase.minX, y: columnBase.minY - DeskView.pinAbove, width: columnBase.width, height: pinH + DeskView.pinAbove)
        column.layoutSubtreeIfNeeded()
        column.keep(max(0, on ? y + pinH : y - pinH))
    }

    /// The pinned head: the section's head as the column draws it, the calls that came above after its count, Updates at
    /// the right of Your calls'.
    private func pinRow(_ h: DeskPinHead, _ n: Int, _ project: String?) -> NSView {
        let words = hstack([label(h.title, Fonts.pt(17, .bold)), fixedLabel("· \(h.n)", Fonts.pt(17, .bold), h.color)], spacing: 6)
        words.setAccessibilityElement(true)
        words.setAccessibilityLabel("\(h.title), \(h.n)")
        var vs: [NSView?] = [words]
        if n > 0 { vs.append(newAboveMark(n, project)) }
        vs.append(spring())
        if h.calls {
            let b = DeskUpdatesButton(n: Notices.shared.waitingCount, new: Notices.shared.newCount > 0) { [weak self] in self?.showActivity() }
            vs.append(b)
        }
        // Clear of the column's scroller at its right edge, as Your calls' head in the column.
        let row = hstack(vs, spacing: 12, insets: NSEdgeInsets(top: 0, left: 0, bottom: 0, right: 18))
        row.alignment = .centerY
        return row
    }

    /// "1 new above · notes-app ↑" in the calls' colour: a press goes up to the newest.
    private func newAboveMark(_ n: Int, _ project: String?) -> DeskPress {
        let said = t(n == 1 ? "desk.newAboveOne" : "desk.newAboveN", ["n": "\(n)"])
        var vs: [NSView?] = [DK.dot("you", 7), fixedLabel(said, Fonts.pt(13, .semibold), "you")]
        if let p = project { vs.append(DK.tagWords("· \(p)", Fonts.pt(13, .medium), "tx")) }
        vs.append(fixedLabel("↑", Fonts.pt(13, .semibold), "tx"))
        let h = hstack(vs, spacing: 6, insets: NSEdgeInsets(top: 4, left: 11, bottom: 4, right: 11))
        h.alignment = .centerY
        let r = DeskPress(fill: "you-t", radius: 13)
        r.addSubview(h)
        h.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: r.leadingAnchor), h.trailingAnchor.constraint(equalTo: r.trailingAnchor),
                                     h.topAnchor.constraint(equalTo: r.topAnchor), h.bottomAnchor.constraint(equalTo: r.bottomAnchor)])
        r.setContentHuggingPriority(.required, for: .horizontal)
        r.key = "newAbove"
        r.setAccessibilityElement(true)
        r.setAccessibilityRole(.button)
        r.setAccessibilityLabel(t("desk.newAboveGo", ["what": [said, project].compactMap { $0 }.joined(separator: ", ")]))
        r.onPress = { [weak self] in self?.goToNewAbove() }
        return r
    }

    /// Up to the newest call that came above: its card's top just under the pinned head (or the column at its top, its
    /// own head in sight, when that is where it lies).
    func goToNewAbove() {
        guard let c = newAboveCards().first else { pinUpdate(); return }
        log.append("new above: up to \(c.key)")
        column.keep(max(0, c.f.minY - 12))
        pinUpdate()
    }
}
