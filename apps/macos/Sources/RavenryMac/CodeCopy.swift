// Copy on code, as the console did with a mouse (2026-12-03: "Copy also doesnt
// work on Desktop like it worked on the old version"; the 0.3.0 board's Live
// screen, public/app.js lvBlock and lvChip, app.css .lv .cp and .lv .cph):
//
// - A code block (a reply's fenced block, a call's command, a command he ran
//   and its output) carries a Copy at its top right: its icon at rest, its
//   word too while the pointer is on the block. A press copies the block's
//   whole text exactly (its lines, quotes and `&&` as written).
// - Code in a sentence has nothing in the line at rest (prose stays clean,
//   nothing moves): while the pointer is on it, a Copy floats past its end
//   (over its end when the line ends there), and a press copies the span.
// - Copied: the button says it with its check, in green, for 1.5 s, and
//   VoiceOver says "Copied".
//
// Words selected are copied as ever: a drag selects (the button is a view of
// its own, so the text under it still selects), Cmd+C and the menu's Copy
// copy the selection. Every view that shows a reply's Markdown (DocView's
// LinkText: the chat, a card's reply, Talk, a project's page) takes its code
// from BriefDoc (CodeCopy.key on each code run) and its buttons from here;
// any other view of code places one (CodeCopy.button).
//
// A block's code never runs under its Copy (2026-12-03: the icon drawn over "30" of reel-maker's "ffprobe
// docs/reel/reel-v3.mp4   # 130.2 s, 1920x1080, 30 fps"): those views lay their text out in a CodeTextContainer,
// which wraps the lines of a block that share its Copy's band short of the Copy at its widest (its icon and the
// longer of Copy and Copied), so the code reflows rather than being covered, and never moves when the word shows.
// The rest of the block keeps its full width; the reflow adds no character, so a copy keeps the code's own lines.

import AppKit

enum CodeCopy {
    /// On a code run of an attributed string: the exact text a Copy on it copies (a block's lines joined by "\n").
    static let key = NSAttributedString.Key("ravenryCode")
    /// A block's run (its Copy always drawn) rather than code in a sentence (its Copy on hover).
    static let blockKey = NSAttributedString.Key("ravenryCodeBlock")
    static let doneFor: TimeInterval = 1.5
    /// A block's Copy in the block's box: from its top, from its right, its height.
    static let blockTop: CGFloat = 7, blockRight: CGFloat = 8, blockHeight: CGFloat = 18
    /// The room kept between a block's code and its Copy's hairline.
    static let blockGap: CGFloat = 6

    /// The text to the general pasteboard (Outside.copy), the button saying Copied, VoiceOver told.
    static func copy(_ text: String, from b: CodeCopyButton) {
        Outside.copy(text)
        b.showDone()
        NSAccessibility.post(element: b, notification: .announcementRequested,
                             userInfo: [.announcement: t("notice.copied"), .priority: NSAccessibilityPriorityLevel.high.rawValue])
    }

    /// A block's Copy for a view of code that is not a reply's text (a call's command, a command's output): placed by
    /// the caller beside the code's first line, copying `text()`; `hover(over:)` names the view whose pointer shows
    /// its word (the code's box).
    static func button(_ text: @escaping () -> String) -> CodeCopyButton {
        let b = CodeCopyButton(style: .block)
        b.text = text
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(.required, for: .horizontal)
        return b
    }

    /// The copy icon (the console's LV_COPY, 14 x 14 units) and the check (LV_CHECK), drawn into `r`.
    static func drawIcon(done: Bool, in r: NSRect, color: NSColor) {
        let s = r.width / 14
        let at = { (x: CGFloat, y: CGFloat) in NSPoint(x: r.minX + x * s, y: r.minY + y * s) }
        color.setStroke()
        if done {
            let p = NSBezierPath()
            p.lineWidth = 1.8 * s; p.lineCapStyle = .round; p.lineJoinStyle = .round
            p.move(to: at(2.5, 7.5)); p.line(to: at(5.5, 10.5)); p.line(to: at(11.5, 3.5))
            p.stroke()
            return
        }
        let box = NSBezierPath(roundedRect: NSRect(origin: at(4.5, 4.5), size: NSSize(width: 7.5 * s, height: 7.5 * s)), xRadius: 1.6 * s, yRadius: 1.6 * s)
        box.lineWidth = 1.4 * s
        box.stroke()
        let back = NSBezierPath()
        back.lineWidth = 1.4 * s; back.lineCapStyle = .round; back.lineJoinStyle = .round
        back.move(to: at(9.5, 2.6)); back.line(to: at(9.5, 2.5))
        back.curve(to: at(8.5, 1.5), controlPoint1: at(9.5, 1.95), controlPoint2: at(9.05, 1.5))
        back.line(to: at(3, 1.5))
        back.curve(to: at(1.5, 3), controlPoint1: at(2.17, 1.5), controlPoint2: at(1.5, 2.17))
        back.line(to: at(1.5, 8.5))
        back.curve(to: at(2.5, 9.5), controlPoint1: at(1.5, 9.05), controlPoint2: at(1.95, 9.5))
        back.line(to: at(2.6, 9.5))
        back.stroke()
    }
}

/// A Copy: the icon, and the word when `word` is on (always in a floating one); Copied with its check in green for
/// 1.5 s after a press. A button for VoiceOver ("Copy" and what it copies).
final class CodeCopyButton: NSView {
    enum Style {
        /// In a code block: no fill, a hairline before it; the word on hover.
        case block
        /// Past code in a sentence, while the pointer is on it: a small dark pill with the word.
        case floating
    }
    let style: Style
    var text: () -> String = { "" } {
        didSet { named() }
    }
    /// "Copy <code>", or "Copied <code>" for its 1.5 s (VoiceOver, and the check reading what is drawn).
    private func named() { setAccessibilityLabel("\(done ? t("notice.copied") : t("term.copy")) \(String(text().prefix(80)))") }
    /// The word drawn beside the icon (a block's while the pointer is on it).
    var word = false { didSet { if word != oldValue { invalidateIntrinsicContentSize(); needsDisplay = true; onResize?() } } }
    private(set) var done = false
    private var doneTimer: Timer?
    private var hovered = false

    init(style: Style) {
        self.style = style
        super.init(frame: .zero)
        word = style == .floating
        setAccessibilityElement(true)
        setAccessibilityRole(.button)
        setAccessibilityLabel(t("term.copy"))
        toolTip = t("term.copy")
    }
    required init?(coder: NSCoder) { fatalError() }

    override var isFlipped: Bool { true }
    private static let font = Fonts.pt(11, .medium)
    private var shownWord: String { done ? t("notice.copied") : t("term.copy") }
    private var showsWord: Bool { done || word || style == .floating }

    override var intrinsicContentSize: NSSize {
        NSSize(width: CodeCopyButton.width(style, word: showsWord ? shownWord : nil), height: CodeCopy.blockHeight)
    }
    /// Its width with `word` beside its icon (nil: the icon alone).
    static func width(_ style: Style, word: String?) -> CGFloat {
        let icon: CGFloat = 12
        let lead: CGFloat = 6
        let tail: CGFloat = style == .block ? 1 : 6
        let w = word.map { ($0 as NSString).size(withAttributes: [.font: font]).width + 4 } ?? 0
        return ceil(lead + icon + w + tail)
    }
    /// A block's Copy at its widest (its icon and the longer of Copy and Copied): the room its code keeps for it.
    static var blockWidest: CGFloat { max(width(.block, word: t("term.copy")), width(.block, word: t("notice.copied"))) }

    override func draw(_ dirty: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let b = bounds
            if style == .floating {
                let pill = NSBezierPath(roundedRect: b.insetBy(dx: 0.5, dy: 0.5), xRadius: 4, yRadius: 4)
                NSColor(red: 0x23 / 255, green: 0x23 / 255, blue: 0x26 / 255, alpha: 1).setFill(); pill.fill()
                NSColor.white.withAlphaComponent(0.14).setStroke(); pill.lineWidth = 1; pill.stroke()
            } else {
                // The hairline before it (.lv .cp border-left).
                Design.color("sep").setFill()
                NSRect(x: 0, y: 3, width: 1, height: b.height - 6).fill()
            }
            let color: NSColor = done ? Design.color("ok") : style == .floating || hovered || word ? Design.color("tx") : Design.color("tx3")
            let x0: CGFloat = 6
            CodeCopy.drawIcon(done: done, in: NSRect(x: x0, y: (b.height - 12) / 2, width: 12, height: 12), color: color)
            if showsWord {
                let s = NSAttributedString(string: shownWord, attributes: [.font: CodeCopyButton.font, .foregroundColor: color])
                let h = s.size().height
                s.draw(at: NSPoint(x: x0 + 12 + 4, y: (b.height - h) / 2))
            }
        }
    }

    /// Copied, with its check, for 1.5 s (a press again in that time starts it again).
    func showDone() {
        done = true
        named()
        invalidateIntrinsicContentSize(); needsDisplay = true
        onResize?()
        doneTimer?.invalidate()
        doneTimer = Timer.scheduledTimer(withTimeInterval: CodeCopy.doneFor, repeats: false) { [weak self] _ in
            guard let self else { return }
            self.done = false
            self.named()
            self.invalidateIntrinsicContentSize(); self.needsDisplay = true
            self.onResize?()
            self.onDoneEnded?()
        }
    }
    /// Its size changed (a view that places it by hand places it again).
    var onResize: (() -> Void)?
    /// Its Copied ended (a floating one hides again when the pointer has gone).
    var onDoneEnded: (() -> Void)?

    // The press: down and up on it copies (a press dragged off it copies nothing).
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func mouseDown(with e: NSEvent) {
        guard let w = window else { return }
        while let ev = w.nextEvent(matching: [.leftMouseUp, .leftMouseDragged]) {
            if ev.type == .leftMouseUp {
                if bounds.contains(convert(ev.locationInWindow, from: nil)) { press() }
                return
            }
        }
    }
    override func accessibilityPerformPress() -> Bool { press(); return true }
    private func press() { CodeCopy.copy(text(), from: self) }

    // The pointing hand over it, never the I-beam of the code under it (2026-12-03: "The copy icon shows the text cursor
    // instead of the button cursor on hover"). AppKit sends a cursor update to the view under the pointer, and NSView's
    // own sends it on to the view it is in: in a reply's text the text view set its I-beam over the Copy. So it sets
    // its hand itself, asks for cursor updates of its own (a command's box and an output's have no text view that
    // would), and its hand rect leaves out what lies over it (Cursors.swift); the text under it leaves it out of its
    // I-beam (textCursor).
    override func resetCursorRects() { handCursor() }
    override func cursorUpdate(with e: NSEvent) { NSCursor.pointingHand.set() }
    private var cursorArea: NSTrackingArea?
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let a = cursorArea { removeTrackingArea(a) }
        let a = NSTrackingArea(rect: .zero, options: [.cursorUpdate, .activeInKeyWindow, .inVisibleRect], owner: self, userInfo: nil)
        addTrackingArea(a)
        cursorArea = a
    }
    override var isHidden: Bool { didSet { if isHidden != oldValue { cursorRectsMoved() } } }
    override func setFrameOrigin(_ p: NSPoint) { super.setFrameOrigin(p); cursorRectsMoved() }
    override func setFrameSize(_ s: NSSize) { super.setFrameSize(s); cursorRectsMoved() }
    /// Shown, hidden or moved: its hand and the I-beam of the text it lies over asked for again.
    private func cursorRectsMoved() {
        guard let w = window else { return }
        w.invalidateCursorRects(for: self)
        if let s = superview { w.invalidateCursorRects(for: s) }
    }

    /// Its word while the pointer is on `host` (a call's command box, a command's output box).
    func hover(over host: NSView) {
        host.addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self, userInfo: nil))
    }
    // A block's word while the pointer is on its code (the tracking area hover(over:) or CodeCopyLayer gives it).
    func pointerGone() { hovered = false; if style == .block { word = false }; needsDisplay = true }
    override func mouseEntered(with e: NSEvent) { hovered = true; if style == .block { word = true }; needsDisplay = true }
    override func mouseExited(with e: NSEvent) { hovered = false; if style == .block { word = false }; needsDisplay = true }
}

/// The Copy buttons of a text view's code runs (CodeCopy.key): a block's at its top right, always drawn; one floating
/// past code in a sentence while the pointer is on it. Its text view (LinkText) tells it of the pointer and of new
/// text or a new width.
final class CodeCopyLayer {
    private weak var tv: NSTextView?
    /// A block's run (its character range) and its button.
    private var blocks: [(range: NSRange, button: CodeCopyButton)] = []
    private let floating = CodeCopyButton(style: .floating)
    /// The run the floating one is for.
    private var floatingRange: NSRange?
    /// What the buttons were placed for: the text, the view's width and where its text starts in it (a text view's
    /// inset moves its code: the brief centres its text by its inset, its width unchanged).
    private var placedFor: (String, CGFloat, NSPoint)?

    init(_ tv: NSTextView) {
        self.tv = tv
        floating.isHidden = true
        floating.onDoneEnded = { [weak self] in self?.pointerLeftMaybe() }
        floating.onResize = { [weak self] in self?.placeFloating() }
        tv.addSubview(floating)
    }

    private func runs() -> [(range: NSRange, text: String, block: Bool)] {
        guard let st = tv?.textStorage, st.length > 0 else { return [] }
        var out: [(NSRange, String, Bool)] = []
        st.enumerateAttribute(CodeCopy.key, in: NSRange(location: 0, length: st.length)) { v, r, _ in
            guard let s = v as? String else { return }
            let block = st.attribute(CodeCopy.blockKey, at: r.location, effectiveRange: nil) != nil
            // Runs of one span split by other marks (a session's name in it) are one.
            if let last = out.last, last.1 == s, last.2 == block, NSMaxRange(last.0) == r.location { out[out.count - 1].0 = NSUnionRange(last.0, r) } else { out.append((r, s, block)) }
        }
        return out
    }

    /// The text, its width or its inset changed: the blocks' buttons made again and placed.
    func update() {
        guard let tv, let lm = tv.layoutManager, let tc = tv.textContainer else { return }
        let key = (tv.textStorage?.string ?? "", tv.bounds.width, tv.textContainerOrigin)
        if let p = placedFor, p.0 == key.0, p.1 == key.1, p.2 == key.2 { return }
        placedFor = key
        lm.ensureLayout(for: tc)
        let want = runs().filter { $0.block }
        // The buttons kept for the same runs (a Copied showing stays), made for new ones.
        var kept: [(NSRange, CodeCopyButton)] = []
        for (n, r) in want.enumerated() {
            let b: CodeCopyButton
            if n < blocks.count { b = blocks[n].button } else { b = CodeCopyButton(style: .block); tv.addSubview(b) }
            let text = r.text
            b.text = { text }
            kept.append((r.range, b))
        }
        for k in want.count..<max(want.count, blocks.count) { blocks[k].button.removeFromSuperview() }
        blocks = kept
        for (r, b) in blocks {
            b.onResize = { [weak self, weak b] in if let b { self?.placeBlock(r, b, area: false) } }
            placeBlock(r, b, area: true)
        }
        if floatingRange != nil { hideFloating() }
    }

    /// The block's box (its RoundBlock, padding and all) in the text view.
    private func blockRect(_ r: NSRange) -> NSRect? {
        guard let tv, let lm = tv.layoutManager, let tc = tv.textContainer, let st = tv.textStorage, r.location < st.length else { return nil }
        let gr = lm.glyphRange(forCharacterRange: r, actualCharacterRange: nil)
        let o = tv.textContainerOrigin
        if let ps = st.attribute(.paragraphStyle, at: r.location, effectiveRange: nil) as? NSParagraphStyle, let blk = ps.textBlocks.first {
            return lm.boundsRect(for: blk, glyphRange: gr).offsetBy(dx: o.x, dy: o.y)
        }
        return lm.boundingRect(forGlyphRange: gr, in: tc).offsetBy(dx: o.x, dy: o.y)
    }

    /// Its frame at the block's top right (`area`: its pointer area made again too, for new text or a new width).
    private func placeBlock(_ r: NSRange, _ b: CodeCopyButton, area: Bool) {
        guard let box = blockRect(r) else { b.isHidden = true; return }
        let s = b.intrinsicContentSize
        b.isHidden = false
        b.frame = NSRect(x: box.maxX - s.width - CodeCopy.blockRight, y: box.minY + CodeCopy.blockTop, width: s.width, height: s.height)
        guard area else { return }
        // Its word while the pointer is on the block: the area made again where the block is now (the word off until
        // the pointer comes in again, never left on by an area that went).
        b.pointerGone()
        tv?.trackingAreas.filter { ($0.owner as AnyObject?) === b }.forEach { tv?.removeTrackingArea($0) }
        tv?.addTrackingArea(NSTrackingArea(rect: box, options: [.mouseEnteredAndExited, .activeAlways], owner: b, userInfo: nil))
    }

    /// The code in a sentence under a point of the text view, if any.
    private func inlineRun(at p: NSPoint) -> (range: NSRange, text: String)? {
        guard let tv, let lm = tv.layoutManager, let tc = tv.textContainer, let st = tv.textStorage, st.length > 0 else { return nil }
        let o = tv.textContainerOrigin
        let q = NSPoint(x: p.x - o.x, y: p.y - o.y)
        let g = lm.glyphIndex(for: q, in: tc)
        guard lm.boundingRect(forGlyphRange: NSRange(location: g, length: 1), in: tc).insetBy(dx: -1, dy: -2).contains(q) else { return nil }
        let c = lm.characterIndexForGlyph(at: g)
        guard c < st.length, st.attribute(CodeCopy.blockKey, at: c, effectiveRange: nil) == nil else { return nil }
        return runs().first { !$0.block && NSLocationInRange(c, $0.range) }.map { ($0.range, $0.text) }
    }

    /// The pointer moved over the text view (LinkText.mouseMoved): the floating Copy past the code under it.
    func pointer(at p: NSPoint) {
        lastPointer = p
        if floating.frame.insetBy(dx: -2, dy: -2).contains(p), floatingRange != nil { return }
        guard let r = inlineRun(at: p) else { pointerLeftMaybe(); return }
        if floatingRange != r.range {
            floatingRange = r.range
            let text = r.text
            floating.text = { text }
        }
        floating.isHidden = false
        placeFloating()
    }
    func pointerLeft() { lastPointer = nil; pointerLeftMaybe() }
    /// Where the pointer was last over the text view (nil once it left).
    private var lastPointer: NSPoint?
    private func pointerLeftMaybe() {
        guard !floating.done else { return }
        if let p = lastPointer, !floating.isHidden, floating.frame.insetBy(dx: -2, dy: -2).contains(p) { return }
        hideFloating()
    }
    private func hideFloating() { floating.isHidden = true; floatingRange = nil }

    /// Past the span's end (its last line), over its end when that runs past the text view's right edge.
    private func placeFloating() {
        guard let tv, let r = floatingRange, let lm = tv.layoutManager, let tc = tv.textContainer else { return }
        let gr = lm.glyphRange(forCharacterRange: r, actualCharacterRange: nil)
        var last = NSRect.zero
        lm.enumerateEnclosingRects(forGlyphRange: gr, withinSelectedGlyphRange: NSRange(location: NSNotFound, length: 0), in: tc) { b, _ in last = b }
        let o = tv.textContainerOrigin
        let end = last.offsetBy(dx: o.x, dy: o.y)
        let s = floating.intrinsicContentSize
        var x = end.maxX + 2
        if x + s.width > tv.bounds.maxX - 2 { x = end.maxX - s.width - 2 }
        floating.frame = NSRect(x: max(0, x), y: end.midY - s.height / 2, width: s.width, height: s.height)
    }

    /// Its buttons' words, in order (the self-test reads them).
    var buttons: [CodeCopyButton] { blocks.map(\.button) + (floating.isHidden ? [] : [floating]) }
}

/// The text container of a view that draws Markdown with its code's Copy (LinkText: DocView, the brief): the lines of
/// a code block that share its Copy's band (CodeCopy.blockTop, blockHeight from the block's top) end short of the
/// Copy at its widest, so the code wraps there instead of running under it. Laid out with the text, at any width: a
/// block is one paragraph (its lines joined by line separators), laid out from its first line, whose proposed rect
/// gives the block's top.
final class CodeTextContainer: NSTextContainer {
    /// The block paragraph being laid out (its first character) and its box's top in the container.
    private var blockAt = -1
    private var boxTop: CGFloat = 0

    override var isSimpleRectangularTextContainer: Bool { false }

    override func lineFragmentRect(forProposedRect proposed: NSRect, at characterIndex: Int, writingDirection: NSWritingDirection,
                                   remaining: UnsafeMutablePointer<NSRect>?) -> NSRect {
        var r = super.lineFragmentRect(forProposedRect: proposed, at: characterIndex, writingDirection: writingDirection, remaining: remaining)
        guard !r.isEmpty, let st = layoutManager?.textStorage, characterIndex < st.length,
              st.attribute(CodeCopy.blockKey, at: characterIndex, effectiveRange: nil) != nil,
              let blk = (st.attribute(.paragraphStyle, at: characterIndex, effectiveRange: nil) as? NSParagraphStyle)?.textBlocks.first
        else { return r }
        let edge = { (e: NSRectEdge) in [NSTextBlock.Layer.margin, .border, .padding].reduce(CGFloat(0)) { $0 + blk.width(for: $1, edge: e) } }
        let start = (st.string as NSString).paragraphRange(for: NSRange(location: characterIndex, length: 0)).location
        if characterIndex == start {
            blockAt = start
            boxTop = proposed.minY - edge(.minY)
        } else if blockAt != start {
            return r
        }
        // The Copy's band, and its left edge at its widest (the block's box ends past the content by its right edges).
        let top = boxTop + CodeCopy.blockTop, bottom = top + CodeCopy.blockHeight
        guard r.minY < bottom, max(r.maxY, r.minY + 1) > top else { return r }
        let copyLeft = proposed.maxX + edge(.maxX) - CodeCopy.blockRight - CodeCopyButton.blockWidest
        // The glyphs end a line fragment padding before the rect's end.
        let end = copyLeft - CodeCopy.blockGap + lineFragmentPadding
        if end < r.maxX { r.size.width = max(end - r.minX, min(r.width, 24)) }
        return r
    }
}
