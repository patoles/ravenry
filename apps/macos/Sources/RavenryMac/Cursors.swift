// The pointer over the window, one rule for every view: a thing that does
// something when pressed (a button, a link, a row, a thumbnail, a tab, a
// link in text) shows the pointing hand; text that can be selected shows
// the I-beam, with the hand over a link in it; anything else the arrow.
//
// AppKit gives the cursor rects of every view in the window, also of one
// another view lies over: the terminal's I-beam, under a page laid over
// the stage, came back over the page's back link and buttons (the maintainer
// on 0.1.34: "Back navigation cursor stays the text cursor"). So each view's
// rects leave out what views over it take presses on (uncovered), and the
// window asks for them again when what lies over what changes
// (cursorRectsAgain).
//
// Two cursors AppKit gives by itself, past those rects, from a text view: a scroll view's document cursor, set to
// the I-beam by a text view placed as its document (NSTextView's _setWatchingSuperviewClipView:) and laid over the
// whole of what its clip view shows; and the I-beam a text view sets on a cursor update, which AppKit sends it where
// no cursor rect says otherwise, over all of its visible rect. The brief, once opened in the Desk, stayed in the
// window under the Desk, and both came from it over the whole main column and the panel beside it, their buttons and
// every code Copy included (2026-12-03, the 0.1.129 gate, after "The copy icon shows the text cursor instead of the
// button cursor on hover": the copy flows failed in the full run, after the brief's flow). So both keep the window's
// rule (Cursors.install): a clip view's document cursor only where nothing lies over it and past its document view
// (which gives its own); a text view's cursor update only where nothing lies over it, a view of its own there that
// takes presses (a code block's Copy) saying its own, and the arrow under what lies over it.

import AppKit
import ObjectiveC

enum Cursors {
    /// From launch on: clip views and text views give their cursors by the window's rule (ruledResetCursorRects,
    /// ruledCursorUpdate).
    static func install() { _ = rule }
    private static let rule: Void = {
        let swaps: [(AnyClass, Selector, Selector)] = [
            (NSClipView.self, #selector(NSView.resetCursorRects), #selector(NSClipView.ruledResetCursorRects)),
            (NSTextView.self, #selector(NSView.cursorUpdate(with:)), #selector(NSTextView.ruledCursorUpdate(with:)))]
        for s in swaps {
            guard let m1 = class_getInstanceMethod(s.0, s.1), let m2 = class_getInstanceMethod(s.0, s.2) else { continue }
            method_exchangeImplementations(m1, m2)
        }
    }()
}

extension NSClipView {
    /// Its document cursor where the pointer reaches the clip view itself: what it shows, less what views over it take
    /// presses on (uncovered) and less its document view (whose own rects say its cursor). With no document cursor,
    /// AppKit's own (the implementations are exchanged: the call below is AppKit's).
    @objc func ruledResetCursorRects() {
        guard let c = documentCursor else { ruledResetCursorRects(); return }
        var parts = uncovered(bounds)
        if let d = documentView, d.superview === self, !d.isHidden { parts = parts.flatMap { $0.minus(d.frame) } }
        for p in parts { addCursorRect(p, cursor: c) }
    }
}

extension NSTextView {
    /// A cursor update at a point of its own: a view of its own that takes presses there says its cursor; under a view
    /// laid over it, the arrow; else AppKit's (the I-beam; the implementations are exchanged: the call is AppKit's).
    /// (A view of its own whose cursor update comes back to it, as NSView's sends it on to the view it is in, gets the
    /// arrow: never asked again.)
    @objc func ruledCursorUpdate(with e: NSEvent) {
        let p = convert(e.locationInWindow, from: nil)
        if let s = subviews.last(where: { $0.takesPresses && $0.frame.contains(p) }) {
            guard !NSTextView.askingOwn else { NSCursor.arrow.set(); return }
            NSTextView.askingOwn = true
            defer { NSTextView.askingOwn = false }
            s.cursorUpdate(with: e)
            return
        }
        if covered(p) { NSCursor.arrow.set(); return }
        ruledCursorUpdate(with: e)
    }
    private static var askingOwn = false
}

extension NSRect {
    /// What is left of this rect around another: up to four rects.
    func minus(_ o: NSRect) -> [NSRect] {
        let i = intersection(o)
        if i.isEmpty { return [self] }
        return [NSRect(x: minX, y: minY, width: width, height: i.minY - minY),
                NSRect(x: minX, y: i.maxY, width: width, height: maxY - i.maxY),
                NSRect(x: minX, y: i.minY, width: i.minX - minX, height: i.height),
                NSRect(x: i.maxX, y: i.minY, width: maxX - i.maxX, height: i.height)]
            .filter { $0.width > 0 && $0.height > 0 }
    }
}

extension NSView {
    /// The parts of r (in this view) the pointer reaches: inside what shows
    /// of the view, and not under a view laid over it that takes presses
    /// (a later sibling of it or of one of its superviews; a view that lets
    /// presses through, a focus ring or a drop zone, covers nothing).
    func uncovered(_ r: NSRect) -> [NSRect] {
        var parts = [r.intersection(visibleRect)].filter { !$0.isEmpty }
        var v: NSView = self
        while let s = v.superview, !parts.isEmpty {
            if let i = s.subviews.firstIndex(where: { $0 === v }) {
                for o in s.subviews[(i + 1)...] {
                    // Only what overlaps what is left is asked whether it takes presses (a hit test into it): the cards
                    // of a column, one under another, asked it of every card below each card's every row.
                    let f = convert(o.frame, from: s)
                    guard parts.contains(where: { $0.intersects(f) }), o.takesPresses else { continue }
                    parts = parts.flatMap { $0.minus(f) }
                }
            }
            v = s
        }
        return parts
    }

    /// Shown and taking presses (a view that lets presses through, a focus ring or a drop zone, takes none): what covers
    /// what lies under it.
    var takesPresses: Bool { !isHidden && alphaValue > 0.01 && !frame.isEmpty && hitTest(NSPoint(x: frame.midX, y: frame.midY)) != nil }

    /// Whether a point of the view (its coordinates) is under a view laid over it.
    func covered(_ p: NSPoint) -> Bool { !uncovered(bounds).contains { $0.contains(p) } }

    /// The pointing hand over the whole view, where nothing lies over it:
    /// what every view that does something on a press calls from its
    /// resetCursorRects.
    func handCursor(_ on: Bool = true) {
        guard on else { return }
        for r in uncovered(bounds) { addCursorRect(r, cursor: .pointingHand) }
    }

    /// The I-beam over r but the hand over the links in it: selectable text with links.
    func textCursor(_ r: NSRect, links: [NSRect]) {
        var text = uncovered(r)
        for l in links { text = text.flatMap { $0.minus(l) } }
        // Nor over a view of its own that takes presses (a code block's Copy in a reply, CodeCopy.swift): its hand there.
        for s in subviews where s.takesPresses {
            text = text.flatMap { $0.minus(s.frame) }
        }
        for t in text { addCursorRect(t, cursor: .iBeam) }
        for l in links { for u in uncovered(l) { addCursorRect(u, cursor: .pointingHand) } }
    }
}

extension NSWindow {
    /// What lies over what changed (a page over the terminal, the
    /// filmstrip's frame, the panel over the window): every view's cursor
    /// rects are asked for again.
    func cursorRectsAgain() {
        guard let root = contentView?.superview ?? contentView else { return }
        func walk(_ v: NSView) { invalidateCursorRects(for: v); v.subviews.forEach(walk) }
        walk(root)
    }
}
