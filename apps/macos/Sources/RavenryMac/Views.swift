// The small views the sidebar, the panel and the pages are made of, in the
// desktop's styles (apps/desktop/src/renderer/app.css): a box with a token
// background, ring and radius (.sec, .grp, .ss), a row that lights on hover
// and when selected (.ss, .idl, .vrow), the buttons (.btn, .btn.pri, .btn.sm,
// .lk, .icon-btn), labels and icons. Colours are the tokens', for the
// appearance in effect, redrawn when it changes.

import AppKit

class Flipped: NSView {
    override var isFlipped: Bool { true }
}

/// A box: a token's background, an inner ring, a radius.
class Box: Flipped {
    var fill: String? { didSet { needsDisplay = true } }
    var ring: String? { didSet { needsDisplay = true } }
    /// A colour no token names (the middle's rgba(255,255,255,.06)).
    var rawFill: NSColor? { didSet { needsDisplay = true } }
    var ringWidth: CGFloat = 1
    /// The ring in the light appearance only (a white tile, seen on a light card and not on a dark one).
    var ringLightOnly = false { didSet { needsDisplay = true } }
    var radius: CGFloat = 0 { didSet { needsDisplay = true } }
    var dropShadow = false
    /// A box around a borderless text field: its ring turns --work while the
    /// field has the keyboard, from the moment it gets it (Tab, a click), not
    /// only once something is typed (.field:focus; A11Y-004). FocusRings.
    var ringsOnFocus = false { didSet { if ringsOnFocus, let w = window { FocusRings.watch(w) } } }
    /// The Desk's one text box (Well): no ring, its fill lighter while the field in it has the keyboard. FocusRings.
    var wellOnFocus = false { didSet { if wellOnFocus, let w = window { FocusRings.watch(w) } } }
    /// A question's box for the person's own words (OwnWords): its ring brighter while the field in it has the keyboard. FocusRings.
    var ownWordsOnFocus = false { didSet { if ownWordsOnFocus, let w = window { FocusRings.watch(w) } } }
    /// The ring and width before the keyboard came (put back when it goes).
    fileprivate(set) var beforeFocus: (String?, CGFloat)?
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        if ringsOnFocus || wellOnFocus || ownWordsOnFocus, let w = window { FocusRings.watch(w) }
    }

    init(fill: String? = nil, ring: String? = nil, radius: CGFloat = 0) {
        self.fill = fill; self.ring = ring; self.radius = radius
        super.init(frame: .zero)
        wantsLayer = true
    }
    required init?(coder: NSCoder) { fatalError() }
    override var wantsUpdateLayer: Bool { true }
    override func updateLayer() {
        guard let l = layer else { return }
        effectiveAppearance.performAsCurrentDrawingAppearance {
            l.backgroundColor = fill.map { Design.color($0).cgColor } ?? rawFill?.cgColor
            l.borderColor = ring.map { Design.color($0).cgColor } ?? nil
            l.borderWidth = ring == nil || (ringLightOnly && effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua) ? 0 : ringWidth
            l.cornerRadius = radius
            if dropShadow {
                l.shadowColor = NSColor.black.cgColor
                l.shadowOpacity = 0.45
                l.shadowRadius = 30
                l.shadowOffset = CGSize(width: -24, height: 0)
                l.masksToBounds = false
            }
        }
    }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

/// A block observer that goes with the object it was made for (a view built for one render, a popover): removed from the
/// notification center when that object is freed. NotificationCenter keeps a block observer, and all its block holds,
/// until it is removed; one made with each build of the session panel and never removed stayed for the app's life
/// (2026-12-19, scripts/leakcheck.mjs: 236 more over 1,600 pushes and the swaps between them before, 4 after). The block
/// must not hold `owner` strongly.
final class NoteWatch {
    private let token: NSObjectProtocol
    private init(_ token: NSObjectProtocol) { self.token = token }
    deinit { NotificationCenter.default.removeObserver(token) }
    private static var key = 0
    static func on(_ name: Notification.Name, of object: AnyObject?, owner: AnyObject, _ run: @escaping (Notification) -> Void) {
        let w = NoteWatch(NotificationCenter.default.addObserver(forName: name, object: object, queue: .main, using: run))
        var all = objc_getAssociatedObject(owner, &key) as? [NoteWatch] ?? []
        all.append(w)
        objc_setAssociatedObject(owner, &key, all, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
    }
}

/// The keyboard's place on a text field drawn as its box's ring: each
/// window's first responder watched (key-value observed); a field editor
/// working for a field inside a box with ringsOnFocus lights that box.
enum FocusRings {
    private static var watching: [ObjectIdentifier: NSKeyValueObservation] = [:]
    private static var lit: [ObjectIdentifier: Box] = [:]
    static func watch(_ w: NSWindow) {
        let id = ObjectIdentifier(w)
        guard watching[id] == nil else { return }
        watching[id] = w.observe(\.firstResponder, options: [.new]) { w, _ in DispatchQueue.main.async { update(w) } }
        update(w)
    }
    static func update(_ w: NSWindow) {
        let id = ObjectIdentifier(w)
        var box: Box? = nil
        if let ed = w.firstResponder as? NSTextView, ed.isFieldEditor, var v = ed.delegate as? NSView {
            while let s = v.superview { if let b = s as? Box, b.ringsOnFocus || b.wellOnFocus || b.ownWordsOnFocus { box = b; break }; v = s }
        }
        if let old = lit[id], old !== box {
            if old.ownWordsOnFocus { OwnWords.dress(old, typing: false) }
            else if old.wellOnFocus { old.fill = Well.fill }
            else if let (r, wd) = old.beforeFocus, old.ring == "work" { old.ring = r; old.ringWidth = wd }
            old.beforeFocus = nil
            lit[id] = nil
        }
        // A well: lighter while its field has the keyboard, never a ring.
        if let b = box, b.ownWordsOnFocus { lit[id] = b; OwnWords.dress(b, typing: true); return }
        if let b = box, b.wellOnFocus { lit[id] = b; b.fill = Well.lit(b); return }
        if let b = box {
            if lit[id] !== b { b.beforeFocus = (b.ring == "work" ? "sep" : b.ring, b.ring == "work" ? 1 : b.ringWidth); lit[id] = b }
            // A field given the keyboard again ends its editing first, which a box may answer by putting its ring back.
            if b.ring != "work" { b.ring = "work"; b.ringWidth = 1.5 }
        }
    }
}

/// A view lit while the pointer is over it, kept true to the pointer by
/// Hover when what is under the pointer moves.
protocol Hovers: NSView {
    /// It lights on hover at all (a diff line without its + does not).
    var takesHover: Bool { get }
    /// It lights while the app is not the active one too (.activeAlways).
    var hoversInactive: Bool { get }
}
extension Hovers {
    var takesHover: Bool { true }
    var hoversInactive: Bool { false }
}

/// Hover true to the pointer while the content under it moves. AppKit
/// says the pointer came or went (mouseEntered, mouseExited) only when the
/// pointer moves: a list scrolled under a still pointer (the wheel, a
/// trackpad) kept the row it left lit and never lit the one now under it,
/// and as each row's tracking area is added again for its new visible rect
/// (updateTrackingAreas) AppKit takes the pointer as it finds it, so the
/// row left behind got no mouseExited even once the pointer moved on. Each
/// Hovers view says here when it lights and goes out; when a clip view's
/// bounds change (any scroll view scrolled), a StackScroll's rows are
/// replaced or the tab strip scrolls, the views inside are lit again from
/// where the pointer is: exactly the one under it, if any.
enum Hover {
    /// The views told mouseEntered and not yet mouseExited.
    private static let lit = NSHashTable<NSView>.weakObjects()
    /// The self-test's pointer, in its window's coordinates (the window is
    /// off every screen and the real pointer is never moved).
    static var testPointer: NSPoint?
    private static var checking = false

    static func entered(_ v: NSView) { lit.add(v) }
    static func exited(_ v: NSView) { lit.remove(v) }
    /// The view is lit now (the self-test).
    static func isLit(_ v: NSView) -> Bool { lit.contains(v) }

    /// Every scroll view's content moving rechecks its views. Once, at launch.
    static func watchScrolls() {
        NotificationCenter.default.addObserver(forName: NSView.boundsDidChangeNotification, object: nil, queue: nil) { n in
            if let c = n.object as? NSClipView { recheck(in: c) }
        }
    }

    /// The Hovers views inside `container` lit from where the pointer is now.
    static func recheck(in container: NSView) {
        // A window off every screen (the self-tests) has no pointer to go by but the test's.
        guard !checking, let w = container.window, testPointer != nil || w.screen != nil else { return }
        checking = true
        defer { checking = false }
        // The Hovers views under the pointer inside `container`, the innermost first.
        var under: [NSView] = []
        if let p = pointer(in: w), let root = w.contentView?.superview ?? w.contentView, let hit = root.hitTest(root.superview?.convert(p, from: nil) ?? p) {
            var v: NSView? = hit, chain: [NSView] = []
            while let c = v, c !== container { if let h = c as? Hovers, h.takesHover { chain.append(c) }; v = c.superview }
            // Only when the hit view is inside the container.
            if v === container { under = chain.filter { NSApp.isActive || testPointer != nil || ($0 as? Hovers)?.hoversInactive == true } }
        }
        for v in lit.allObjects where v.window === w && v.isDescendant(of: container) && !under.contains(where: { $0 === v }) { tell(v, .mouseExited) }
        for v in under where !lit.contains(v) { tell(v, .mouseEntered) }
    }

    private static func pointer(in w: NSWindow) -> NSPoint? {
        if let p = testPointer { return p }
        let s = NSEvent.mouseLocation
        // Over this window, not under another one in front of it.
        guard NSWindow.windowNumber(at: s, belowWindowWithWindowNumber: 0) == w.windowNumber else { return nil }
        return w.convertPoint(fromScreen: s)
    }

    private static func tell(_ v: NSView, _ type: NSEvent.EventType) {
        guard let e = NSEvent.enterExitEvent(with: type, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                             windowNumber: v.window?.windowNumber ?? 0, context: nil, eventNumber: 0, trackingNumber: 0, userData: nil) else { return }
        if type == .mouseEntered { v.mouseEntered(with: e) } else { v.mouseExited(with: e) }
        // Its tracking area added again: AppKit starts from where the pointer
        // is now, so the next mouseExited comes when the pointer leaves it.
        v.updateTrackingAreas()
    }
}

/// A row that opens what it stands for: lit on hover (--sel), and when
/// selected with its ring (--selring). It opens on the press, as the
/// desktop's rows do (rowPress), and on Enter.
class Row: Box, Hovers {
    var onOpen: (() -> Void)?
    var selected = false { didSet { restyle() } }
    var hoverFill = "sel"
    /// Lit on hover (a section's head that folds is not: its words light instead).
    var hoverFills = true
    private(set) var hovering = false { didSet { restyle(); onHover?(hovering) } }
    var onHover: ((Bool) -> Void)?
    /// The rows' key, for the self-test and the accessibility tree.
    var key = ""

    init(radius: CGFloat = 7) {
        super.init(radius: radius)
        setAccessibilityRole(.button)
        setAccessibilityElement(true)
    }
    required init?(coder: NSCoder) { fatalError() }
    private func restyle() {
        fill = selected || hovering && hoverFills ? hoverFill : nil
        ring = selected ? "selring" : nil
    }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        for t in trackingAreas { removeTrackingArea(t) }
        addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .activeInActiveApp, .inVisibleRect], owner: self))
    }
    override func mouseEntered(with e: NSEvent) { hovering = true; Hover.entered(self) }
    override func mouseExited(with e: NSEvent) { hovering = false; Hover.exited(self) }
    override func mouseDown(with e: NSEvent) { onOpen?() }
    override func resetCursorRects() { handCursor(onOpen != nil) }
    /// The whole row takes the press (its labels and stacks are its
    /// drawing), except its own buttons (the pin).
    override func hitTest(_ p: NSPoint) -> NSView? {
        guard let v = super.hitTest(p) else { return nil }
        var x: NSView? = v
        while let c = x, c !== self { if c is NSButton { return v }; x = c.superview }
        // A session's name in its words opens that session.
        if LinkField.takes(v, p, from: superview) { return v }
        return self
    }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func accessibilityPerformPress() -> Bool { onOpen?(); return true }
    /// The row picked (the session in front, the file shown) says so to VoiceOver.
    override func isAccessibilitySelected() -> Bool { selected }

    /// Its right-click (and Control-click) menu, built when asked.
    var menuItems: (() -> NSMenu?)?
    override func menu(for e: NSEvent) -> NSMenu? { menuItems?() ?? super.menu(for: e) }
    override func accessibilityPerformShowMenu() -> Bool {
        guard let m = menuItems?() else { return false }
        m.popUp(positioning: nil, at: NSPoint(x: 12, y: bounds.height - 4), in: self)
        return true
    }

    // The keyboard (rows are tabindex 0 in the Electron app): Tab reaches a
    // row, Return or Space opens it. A click never takes the keyboard from
    // the terminal: only Tab (a key press) gives it to a row.
    override var acceptsFirstResponder: Bool { onOpen != nil && NSApp.currentEvent?.type == .keyDown }
    override var canBecomeKeyView: Bool { onOpen != nil }
    override var focusRingMaskBounds: NSRect { bounds }
    override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds.insetBy(dx: 1, dy: 1), xRadius: radius, yRadius: radius).fill() }
    override func keyDown(with e: NSEvent) {
        // Return, Enter, Space.
        if [36, 76, 49].contains(e.keyCode), e.modifierFlags.intersection([.command, .control, .option]).isEmpty { onOpen?(); return }
        super.keyDown(with: e)
    }
}

/// A label that keeps its whole width (a chip, a tag, a time, a count):
/// the CSS flex: none of the Electron app. Beside a name made with
/// `yields(_:)`, the name gives up its room first and is cut, never this.
func fixedLabel(_ s: String, _ font: NSFont, _ color: String = "tx") -> NSTextField {
    let f = label(s, font, color)
    f.setContentCompressionResistancePriority(.required, for: .horizontal)
    f.setContentHuggingPriority(.required, for: .horizontal)
    return f
}

/// A one-line label that is the first to be cut in its row (flex: 1;
/// min-width: 0), and with `fill` takes the row's free width, so what
/// follows it lines up on the right. Its whole text is its tooltip.
@discardableResult
func yields(_ f: NSTextField, fill: Bool = true) -> NSTextField {
    f.setContentCompressionResistancePriority(.init(200), for: .horizontal)
    if fill { f.setContentHuggingPriority(.init(2), for: .horizontal) }
    if f.toolTip == nil, !f.stringValue.isEmpty { f.toolTip = f.stringValue }
    return f
}

/// An assistant's chip (.as-tag): ringed, never squeezed.
func assistantChip(_ s: String, color: String = "tx2", ring: String = "sep") -> Box {
    let b = boxed(fixedLabel(s, Fonts.pt(11, .semibold), color), fill: nil, ring: ring, radius: 5, insets: NSEdgeInsets(top: 3, left: 7, bottom: 3, right: 7))
    b.setContentHuggingPriority(.required, for: .horizontal)
    b.setContentCompressionResistancePriority(.required, for: .horizontal)
    b.setAccessibilityElement(true)
    b.setAccessibilityLabel(s)
    return b
}

func label(_ s: String, _ font: NSFont, _ color: String = "tx", lines: Int = 1, select: Bool = false) -> NSTextField {
    // A LinkField: a session's name in a Markdown line (label(md:)) opens it on a press.
    let f = lines == 1 ? LinkField(labelWithString: s) : LinkField(wrappingLabelWithString: s)
    f.font = font
    f.textColor = Design.color(color)
    f.isSelectable = select
    f.maximumNumberOfLines = lines
    f.lineBreakMode = lines == 1 ? .byTruncatingTail : .byWordWrapping
    f.cell?.truncatesLastVisibleLine = true
    f.setContentCompressionResistancePriority(.init(260), for: .horizontal)
    f.setContentHuggingPriority(.defaultHigh, for: .vertical)
    f.backgroundColor = .clear
    f.drawsBackground = false
    // The desktop's line height (1.4) for a line of text.
    if lines == 1 { f.heightAnchor.constraint(greaterThanOrEqualToConstant: ceil(font.pointSize * 1.4)).isActive = true }
    return f
}

/// An icon of shared/icons in a token's colour, drawn again when the
/// appearance changes.
final class Icon: NSImageView {
    var name: String { didSet { reload() } }
    var tint: String { didSet { reload() } }
    let side: CGFloat
    init(_ name: String, _ tint: String = "tx2", size: CGFloat = 14) {
        self.name = name; self.tint = tint; self.side = size
        super.init(frame: NSRect(x: 0, y: 0, width: size, height: size))
        imageScaling = .scaleProportionallyUpOrDown
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: size).isActive = true
        heightAnchor.constraint(equalToConstant: size).isActive = true
        reload()
    }
    required init?(coder: NSCoder) { fatalError() }
    private func reload() {
        var dark = true
        effectiveAppearance.performAsCurrentDrawingAppearance { dark = NSAppearance.currentDrawing().bestMatch(from: [.darkAqua, .aqua]) == .darkAqua }
        // "check" is the white tick of a filled box: in a colour of its own it is the tick that takes one (white on white
        // in the light theme before).
        image = SharedIcons.image(name == "check" && !tint.isEmpty ? "tick-c" : name, color: tint, size: side, dark: dark)
    }
    override func viewDidChangeEffectiveAppearance() { reload() }
    /// A button's icon (Close's x) leaves the press to its button: an image
    /// view takes a press itself, so a press on the x of a Close did nothing.
    override func hitTest(_ p: NSPoint) -> NSView? { superview is NSControl ? nil : super.hitTest(p) }
}

/// The desktop's buttons: .btn (grey), .btn.pri (blue), .sm, .lk (a link),
/// .icon-btn (an icon, lit on hover), each a real NSButton for the
/// keyboard and VoiceOver.
class RButton: NSButton, Hovers {
    enum Kind { case normal, primary, ghost, link, icon, no, quiet }
    let kind: Kind
    let small: Bool
    var run: (() -> Void)?
    var on = false { didSet { needsDisplay = true } }
    /// Lit while on with --sel and a --selring ring (.icon-btn.m-foot.on), not only its icon in tx.
    var onFill = false { didSet { needsDisplay = true } }
    /// Its words in this token's colour instead of its kind's (a name to click, .phc-nm).
    var titleColor: String? { didSet { setTitle(title) } }
    /// Filled with this token's colour on the sheet (a normal button's grey otherwise): Wait on work whose machine is
    /// asleep, in its purple (docs/REMOTE.md, F4).
    var fillToken: String? { didSet { needsDisplay = true } }
    /// Its ground whole in this colour, whatever its kind and lit or not (the new Desk).
    var solid: String? { didSet { needsDisplay = true } }
    var titleSize: CGFloat? { didSet { setTitle(title) } }
    /// Made while the new Desk was drawn: its type stays on that Desk's four sizes when it is drawn again (the theme).
    private let four = Fonts.four
    /// Its words' weight, where it is not every button's (the new Desk's are semibold).
    var titleWeight: NSFont.Weight? { didSet { setTitle(title) } }
    var iconView: Icon?
    /// An icon of shared/icons before the title (.btn svg), in the title's colour.
    var lead: String? { didSet { leadImage(); invalidateIntrinsicContentSize() } }
    /// The "opens outside" mark after the title (a box with an arrow out of it), in the title's colour.
    var external = false { didSet { externalImage(); invalidateIntrinsicContentSize(); needsDisplay = true } }
    /// The mark as the button's image, after its title (the cell draws it, as it draws a lead icon).
    private func externalImage() {
        guard external else { return }
        let c: NSColor = kind == .primary && titleColor == nil ? .white : Design.color(titleColor ?? (kind == .link ? "link" : "btn-tx"))
        image = NSImage(size: NSSize(width: 11, height: 11), flipped: true) { _ in
            let k: CGFloat = 11 / 12
            let pt = { (x: CGFloat, y: CGFloat) in NSPoint(x: x * k, y: y * k) }
            let p = NSBezierPath()
            p.move(to: pt(5, 2)); p.line(to: pt(2, 2)); p.line(to: pt(2, 10)); p.line(to: pt(10, 10)); p.line(to: pt(10, 7))
            p.move(to: pt(7, 2)); p.line(to: pt(10, 2)); p.line(to: pt(10, 5))
            p.move(to: pt(10, 2)); p.line(to: pt(5.5, 6.5))
            p.lineWidth = 1.4; p.lineCapStyle = .round; p.lineJoinStyle = .round
            c.setStroke(); p.stroke()
            return true
        }
        imagePosition = .imageTrailing
        imageHugsTitle = true
    }
    /// The lead icon as the button's image, before its title, in the title's colour for the appearance in effect.
    private func leadImage() {
        guard let ln = lead else { image = nil; return }
        let tok = kind == .primary ? "tx" : kind == .ghost || kind == .quiet ? "tx2" : "btn-tx"
        let dark = kind == .primary || effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        image = SharedIcons.image(ln, color: tok, size: 14, dark: dark)
        imagePosition = .imageLeading
        imageHugsTitle = true
    }
    private var hover = false { didSet { needsDisplay = true } }
    /// A view before the title, where a lead icon goes (a spinner while it works), 14 pt:
    /// the cell keeps an empty image's place before the title, and the view sits on it.
    var leadView: NSView? {
        didSet {
            oldValue?.removeFromSuperview()
            if let v = leadView {
                v.translatesAutoresizingMaskIntoConstraints = true
                addSubview(v)
                image = NSImage(size: NSSize(width: 14, height: 14), flipped: false) { _ in true }
                imagePosition = .imageLeading
                imageHugsTitle = true
            } else if lead == nil { image = nil }
            invalidateIntrinsicContentSize(); needsLayout = true; needsDisplay = true
        }
    }
    override func layout() {
        super.layout()
        guard let v = leadView, let c = cell as? NSButtonCell else { return }
        let r = c.imageRect(forBounds: bounds)
        v.frame = NSRect(x: r.midX - 7, y: (bounds.height - 14) / 2, width: 14, height: 14)
    }

    init(_ title: String, _ kind: Kind = .normal, small: Bool = false, icon: String? = nil, run: (() -> Void)? = nil) {
        self.kind = kind; self.small = small; self.run = run
        super.init(frame: .zero)
        isBordered = false
        bezelStyle = .regularSquare
        setButtonType(.momentaryChange)
        wantsLayer = true
        target = self
        action = #selector(fire)
        translatesAutoresizingMaskIntoConstraints = false
        if let i = icon {
            let v = Icon(i, kind == .icon ? "tx2" : "tx3", size: small ? 14 : 15)
            iconView = v
            addSubview(v)
            v.centerXAnchor.constraint(equalTo: centerXAnchor).isActive = true
            v.centerYAnchor.constraint(equalTo: centerYAnchor).isActive = true
            self.title = ""
            setAccessibilityLabel(title)
            toolTip = title
            let side: CGFloat = small ? 26 : 30
            widthAnchor.constraint(equalToConstant: side).isActive = true
            heightAnchor.constraint(equalToConstant: side).isActive = true
        } else {
            // Its words on one line, never wrapped inside it (a row that does not fit moves its buttons down whole, buttonRow).
            cell?.usesSingleLineMode = true
            cell?.wraps = false
            cell?.lineBreakMode = .byTruncatingTail
            self.title = title
            setTitle(title)
            if kind != .link { heightAnchor.constraint(greaterThanOrEqualToConstant: small ? 28 : 32).isActive = true }
        }
        setContentHuggingPriority(.required, for: .horizontal)
        setContentCompressionResistancePriority(.required, for: .horizontal)
    }
    required init?(coder: NSCoder) { fatalError() }

    func setTitle(_ s: String) {
        title = s
        var size: CGFloat = titleSize ?? (kind == .link ? 12 : small ? 12 : 13)
        if four { size = Fonts.snap(size) }
        let color: String = titleColor ?? (kind == .primary ? "" : kind == .link ? "link" : kind == .ghost || kind == .quiet ? "tx2" : kind == .no ? "bad" : "btn-tx")
        let c: NSColor = kind == .primary && titleColor == nil ? .white : Design.color(color)
        if let w = titleWeight { font = NSFont.systemFont(ofSize: size, weight: w) }
        attributedTitle = NSAttributedString(string: s, attributes: [.font: titleWeight.map { NSFont.systemFont(ofSize: size, weight: $0) } ?? (four ? NSFont.systemFont(ofSize: size) : Fonts.pt(size, .medium)), .foregroundColor: isEnabled ? c : c.withAlphaComponent(0.5)])
        invalidateIntrinsicContentSize()
    }
    override var isEnabled: Bool { didSet { if iconView == nil { setTitle(title) }; if isEnabled != oldValue { window?.invalidateCursorRects(for: self) } } }
    /// Every button, links and icons too, shows the pointing hand while it can be pressed (Cursors.swift).
    override func resetCursorRects() { handCursor(isEnabled) }
    override var intrinsicContentSize: NSSize {
        if iconView != nil { return NSSize(width: small ? 26 : 30, height: small ? 26 : 30) }
        let t = attributedTitle.size()
        if kind == .link { return NSSize(width: ceil(t.width) + (external ? 17 : 0), height: ceil(t.height)) }
        return NSSize(width: ceil(t.width) + (small ? 20 : 26) + (lead == nil && leadView == nil ? 0 : 20) + (external ? 17 : 0), height: small ? 28 : 32)
    }
    /// A button of words (not a link, an icon or one with a picture before its words): wraps them when narrower.
    private var wrapsNarrow: Bool { kind != .link && iconView == nil && lead == nil && leadView == nil && !external }
    /// Its words' sides inside it.
    private var pad: CGFloat { small ? 20 : 26 }
    /// The height its words need at a width narrower than they are, wrapped (FlowRow: a button wider than its row).
    func height(for w: CGFloat) -> CGFloat {
        guard wrapsNarrow, w < intrinsicContentSize.width else { return intrinsicContentSize.height }
        let r = attributedTitle.boundingRect(with: NSSize(width: max(1, w - pad), height: 10000), options: [.usesLineFragmentOrigin, .usesFontLeading])
        return max(intrinsicContentSize.height, ceil(r.height) + 14)
    }
    /// Every word of its title drawn: as wide as its words, or wrapped in the height they need.
    var showsWholeTitle: Bool {
        iconView != nil || bounds.width + 0.5 >= intrinsicContentSize.width || (wrapsNarrow && bounds.height + 0.5 >= height(for: bounds.width))
    }
    @objc private func fire() { RButton.lastPressed = self; RButton.lastPressedAt = Date(); run?() }
    // The keyboard's ring (A11Y-004): the button's own rounded shape, whatever its kind draws.
    override var focusRingMaskBounds: NSRect { bounds }
    override func drawFocusRingMask() { let r = layer?.cornerRadius ?? 6; NSBezierPath(roundedRect: bounds, xRadius: r, yRadius: r).fill() }
    override var wantsUpdateLayer: Bool { true }
    override func updateLayer() {
        guard let l = layer else { return }
        effectiveAppearance.performAsCurrentDrawingAppearance {
            var bg: NSColor? = nil
            switch kind {
            case .primary: bg = Design.color("work")
            case .normal, .no: bg = fillToken.map { Design.color($0).withAlphaComponent(0.26) } ?? Design.color("btn")
            case .icon: bg = hover || on ? (hover ? Design.color("sel") : nil) : nil
            case .ghost, .link, .quiet: bg = nil
            }
            if hover && (kind == .primary || kind == .normal || kind == .no), let b = bg { bg = b.blended(withFraction: 0.12, of: .white) }
            if let s = solid { bg = Design.color(s); if hover && isEnabled { bg = bg?.blended(withFraction: 0.12, of: .white) } }
            l.backgroundColor = isEnabled || solid != nil ? bg?.cgColor : bg?.withAlphaComponent(0.5).cgColor
            l.cornerRadius = 7
            let light = effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .aqua
            l.borderWidth = kind == .quiet || light && (kind == .normal || kind == .no) ? 1 : 0
            l.borderColor = Design.color("sep").cgColor
            if kind == .icon && on && onFill {
                l.backgroundColor = Design.color("sel").cgColor
                l.borderWidth = 1
                l.borderColor = Design.color("selring").cgColor
            }
        }
        iconView?.tint = kind == .icon ? (hover || on ? "tx" : "tx2") : iconView?.tint ?? "tx3"
    }
    override func draw(_ r: NSRect) {
        guard iconView == nil else { return }
        let t = attributedTitle
        let s = t.size()
        // A button given less than its words (a long answer in a row of buttons, as wide as the row): its words wrapped,
        // all of them, on as many lines as height(for:) gave it.
        if wrapsNarrow, s.width > bounds.width - pad + 0.5 {
            let m = NSMutableAttributedString(attributedString: t)
            let ps = NSMutableParagraphStyle(); ps.lineBreakMode = .byWordWrapping; ps.alignment = .center
            m.addAttribute(.paragraphStyle, value: ps, range: NSRange(location: 0, length: m.length))
            let tw = max(1, bounds.width - pad)
            let h = ceil(m.boundingRect(with: NSSize(width: tw, height: 10000), options: [.usesLineFragmentOrigin, .usesFontLeading]).height)
            m.draw(with: NSRect(x: pad / 2, y: (bounds.height - h) / 2, width: tw, height: h), options: [.usesLineFragmentOrigin, .usesFontLeading])
            return
        }
        // Given less than its words (a link that gives way in its row): cut with an ellipsis, never drawn past its edge.
        if lead == nil, s.width > bounds.width + 0.5 {
            let m = NSMutableAttributedString(attributedString: t)
            let ps = NSMutableParagraphStyle(); ps.lineBreakMode = .byTruncatingTail
            m.addAttribute(.paragraphStyle, value: ps, range: NSRange(location: 0, length: m.length))
            m.draw(with: NSRect(x: 0, y: (bounds.height - s.height) / 2, width: bounds.width, height: s.height), options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine])
            return
        }
        guard lead != nil, let img = image else { t.draw(at: NSPoint(x: (bounds.width - s.width) / 2, y: (bounds.height - s.height) / 2)); return }
        let x0 = (bounds.width - s.width - 20) / 2
        img.draw(in: NSRect(x: x0, y: (bounds.height - 14) / 2, width: 14, height: 14), from: .zero, operation: .sourceOver, fraction: isEnabled ? 1 : 0.5, respectFlipped: true, hints: nil)
        t.draw(at: NSPoint(x: x0 + 20, y: (bounds.height - s.height) / 2))
    }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        for t in trackingAreas { removeTrackingArea(t) }
        addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .activeInActiveApp, .inVisibleRect], owner: self))
    }
    override func mouseEntered(with e: NSEvent) { hover = true; Hover.entered(self) }
    override func mouseExited(with e: NSEvent) { hover = false; Hover.exited(self) }
    override func viewDidChangeEffectiveAppearance() { if iconView == nil { setTitle(title) }; if lead != nil { leadImage() }; if external { externalImage() }; needsDisplay = true }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
}

/// A stack laid out top to bottom, its children as wide as it.
func vstack(_ views: [NSView?], spacing: CGFloat = 0, insets: NSEdgeInsets = NSEdgeInsetsZero) -> NSStackView {
    let s = NSStackView(views: views.compactMap { $0 })
    s.orientation = .vertical
    s.alignment = .leading
    s.spacing = spacing
    s.edgeInsets = insets
    s.translatesAutoresizingMaskIntoConstraints = false
    s.detachesHiddenViews = true
    for v in s.arrangedSubviews where !(v is RButton) {
        v.translatesAutoresizingMaskIntoConstraints = false
        v.widthAnchor.constraint(equalTo: s.widthAnchor, constant: -(insets.left + insets.right)).isActive = true
    }
    return s
}

/// A stack laid out left to right, centred.
func hstack(_ views: [NSView?], spacing: CGFloat = 8, insets: NSEdgeInsets = NSEdgeInsetsZero) -> NSStackView {
    let s = NSStackView(views: views.compactMap { $0 })
    s.orientation = .horizontal
    s.alignment = .centerY
    s.spacing = spacing
    s.edgeInsets = insets
    s.translatesAutoresizingMaskIntoConstraints = false
    s.detachesHiddenViews = true
    return s
}

/// A row of buttons that wraps (flex-wrap): on one line as hstack lays it
/// out while it fits, the views after a spring() at the right end; when it
/// does not fit, the buttons move to the next line whole, never squeezed.
func buttonRow(_ views: [NSView?], spacing: CGFloat = 8) -> FlowRow {
    let vs = views.compactMap { $0 }
    let at = vs.firstIndex { $0 is Spring }
    let left = at.map { Array(vs[..<$0]) } ?? vs
    let right = at.map { Array(vs[($0 + 1)...]).filter { !($0 is Spring) } } ?? []
    return FlowRow(left, right: right, gap: spacing, lineGap: spacing)
}

/// A space that takes what is left (.sp).
final class Spring: NSView {}
func spring() -> NSView {
    let v = Spring()
    v.translatesAutoresizingMaskIntoConstraints = false
    v.setContentHuggingPriority(.init(1), for: .horizontal)
    v.setContentCompressionResistancePriority(.init(1), for: .horizontal)
    return v
}

/// A view inside a box with padding (a .sec, a .grp).
/// The Desk's one text box, every box words are typed in (the cards' well, DeskSayBox; 2026-12-01): radius 12, the
/// window's colour, lighter while it has the keyboard (the caret says where words go, no ring), 46 high on one line,
/// its words centred, 14 in from its sides.
enum Well {
    static let radius: CGFloat = 12
    static let height: CGFloat = 46
    static let side: CGFloat = 14
    static let fill = "win"
    /// Its fill while it has the keyboard.
    static func lit(_ v: NSView) -> String { v.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? "input" : "card2" }
}

/// The box under a question's answers for the person's own words (first run, V1: the darker well was not seen there):
/// lighter than the card, a visible border, a pencil at its left, its words in the text colour, its arrow only once there
/// is text; the border brighter while it is typed in.
enum OwnWords {
    static let radius: CGFloat = 10
    static let height: CGFloat = 48
    /// The pencil's place, and the words' after it.
    static let side: CGFloat = 12, pencil: CGFloat = 16, gap: CGFloat = 12
    static var lead: CGFloat { side + pencil + gap }
    static func dress(_ b: Box, typing: Bool) {
        b.fill = nil
        b.rawFill = Design.ownWords
        b.radius = radius
        b.ringWidth = typing ? 2 : 1.5
        b.ring = typing ? "tx" : "tx2"
    }
    static func placeholder(_ s: String, _ font: NSFont) -> NSAttributedString {
        NSAttributedString(string: s, attributes: [.font: font, .foregroundColor: Design.color("tx")])
    }
}

/// The pencil at the left of that box.
final class OwnWordsPencil: NSView {
    init() {
        super.init(frame: NSRect(x: 0, y: 0, width: OwnWords.pencil, height: OwnWords.pencil))
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: OwnWords.pencil).isActive = true
        heightAnchor.constraint(equalToConstant: OwnWords.pencil).isActive = true
        setAccessibilityElement(false)
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            DeskMarks.image("pencil", hex: DeskMarks.hex(Design.color("tx")), size: OwnWords.pencil)?.draw(in: bounds, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
        }
    }
    /// A press on it is the box's.
    override func hitTest(_ p: NSPoint) -> NSView? { nil }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

/// `content` (a field, or a field with what goes beside it) in the well: centred in it, 13 over and under it at least,
/// the well growing with it (a field that wraps).
func wellBox(_ content: NSView, minHeight: CGFloat = Well.height, trailing: CGFloat = Well.side) -> Box {
    let b = Box(fill: Well.fill, radius: Well.radius)
    b.wellOnFocus = true
    b.translatesAutoresizingMaskIntoConstraints = false
    content.translatesAutoresizingMaskIntoConstraints = false
    b.addSubview(content)
    let fit = b.heightAnchor.constraint(equalTo: content.heightAnchor, constant: 26)
    fit.priority = .defaultHigh
    NSLayoutConstraint.activate([
        content.leadingAnchor.constraint(equalTo: b.leadingAnchor, constant: Well.side),
        content.trailingAnchor.constraint(equalTo: b.trailingAnchor, constant: -trailing),
        content.centerYAnchor.constraint(equalTo: b.centerYAnchor),
        content.topAnchor.constraint(greaterThanOrEqualTo: b.topAnchor, constant: 13),
        b.heightAnchor.constraint(greaterThanOrEqualToConstant: minHeight), fit,
    ])
    return b
}

func boxed(_ content: NSView, fill: String?, ring: String? = nil, radius: CGFloat, insets: NSEdgeInsets) -> Box {
    let b = Box(fill: fill, ring: ring, radius: radius)
    b.translatesAutoresizingMaskIntoConstraints = false
    content.translatesAutoresizingMaskIntoConstraints = false
    b.addSubview(content)
    NSLayoutConstraint.activate([
        content.leadingAnchor.constraint(equalTo: b.leadingAnchor, constant: insets.left),
        content.trailingAnchor.constraint(equalTo: b.trailingAnchor, constant: -insets.right),
        content.topAnchor.constraint(equalTo: b.topAnchor, constant: insets.top),
        content.bottomAnchor.constraint(equalTo: b.bottomAnchor, constant: -insets.bottom),
    ])
    return b
}

/// A scroll view whose document is a vertical stack as wide as it.
final class StackScroll: NSScrollView {
    /// Its rows. Made again now and then (renew), so read it each time, never keep it.
    private(set) var stack: NSStackView
    private var minWidthConstraint: NSLayoutConstraint?
    /// The least width of its rows (a diff's longest line): wider than the view, it scrolls sideways.
    var minWidth: CGFloat = 0 { didSet { minWidthConstraint?.constant = minWidth } }
    init(spacing: CGFloat, insets: NSEdgeInsets) {
        stack = vstack([], spacing: spacing, insets: insets)
        super.init(frame: .zero)
        drawsBackground = false
        hasVerticalScroller = true
        autohidesScrollers = true
        scrollerStyle = .overlay
        horizontalScrollElasticity = .none
        let doc = Flipped()
        doc.translatesAutoresizingMaskIntoConstraints = false
        doc.addSubview(stack)
        documentView = doc
        // As wide as the view, or `minWidth` when that is more (it then scrolls sideways).
        let fit = doc.trailingAnchor.constraint(equalTo: contentView.trailingAnchor)
        fit.priority = .init(999)
        minWidthConstraint = doc.widthAnchor.constraint(greaterThanOrEqualToConstant: 0)
        NSLayoutConstraint.activate([
            doc.leadingAnchor.constraint(equalTo: contentView.leadingAnchor),
            fit, minWidthConstraint!,
            doc.widthAnchor.constraint(greaterThanOrEqualTo: contentView.widthAnchor),
            doc.topAnchor.constraint(equalTo: contentView.topAnchor),
        ])
        pin(stack, in: doc)
    }
    required init?(coder: NSCoder) { fatalError() }

    /// The stack held in the document view: its sides and foot, its top (pinned, or footed: the page as tall as the
    /// view at least, its rows at its foot, the room above them the top's give, before the stack's own: a stack
    /// stretched to the view keeps its rows at its top).
    private func pin(_ s: NSStackView, in doc: NSView) {
        topPin = s.topAnchor.constraint(equalTo: doc.topAnchor)
        let loose = s.topAnchor.constraint(equalTo: doc.topAnchor)
        loose.priority = .init(1)
        footPins = [s.topAnchor.constraint(greaterThanOrEqualTo: doc.topAnchor), doc.heightAnchor.constraint(greaterThanOrEqualTo: contentView.heightAnchor), loose]
        NSLayoutConstraint.activate([s.leadingAnchor.constraint(equalTo: doc.leadingAnchor), s.trailingAnchor.constraint(equalTo: doc.trailingAnchor),
                                     s.bottomAnchor.constraint(equalTo: doc.bottomAnchor)] + (footed ? footPins : [topPin]))
    }

    /// Rows put in its stack since the stack was made.
    private var added = 0
    /// AppKit keeps a few records on a view (NSKeyValueDependency, its context and their blocks, about 500 bytes) for
    /// each view holding a control ever added to it, until that view itself goes: a stack given new rows on each build
    /// of the Desk piled them up for the window's life (2026-12-19: 254,000 in a window up two days). Past this many
    /// rows added, its rows move to a new stack and the old one goes with what it kept (scripts/leakcheck.mjs: about 140
    /// kept for each swap between the Desk and a terminal before, 30 after).
    static let renewAfter = 200

    /// A new stack in place of the old, the same rows in it, spaced and sized as they were. Never while a field in it
    /// has the keyboard (moving the field would take it away).
    private func renew() {
        guard let doc = documentView else { return }
        if let fe = window?.firstResponder as? NSView, fe.isDescendant(of: stack) { return }
        let old = stack
        let s = vstack([], spacing: old.spacing, insets: old.edgeInsets)
        s.setHuggingPriority(old.huggingPriority(for: .vertical), for: .vertical)
        s.setHuggingPriority(old.huggingPriority(for: .horizontal), for: .horizontal)
        let rows = old.arrangedSubviews
        let gaps = rows.map { old.customSpacing(after: $0) }
        let ins = old.edgeInsets
        for v in rows { old.removeArrangedSubview(v); v.removeFromSuperview() }
        old.removeFromSuperview()
        widths = [:]
        doc.addSubview(s)
        stack = s
        pin(s, in: doc)
        for (v, gap) in zip(rows, gaps) {
            s.addArrangedSubview(v)
            if gap != NSStackView.useDefaultSpacing { s.setCustomSpacing(gap, after: v) }
            let c = v.widthAnchor.constraint(equalTo: s.widthAnchor, constant: -(ins.left + ins.right))
            c.isActive = true
            widths[ObjectIdentifier(v)] = c
        }
        added = rows.count
        renewals += 1
    }
    /// How many times its stack was made new (the self-test).
    private(set) var renewals = 0

    private var topPin: NSLayoutConstraint!
    private var footPins: [NSLayoutConstraint] = []
    /// Its rows at the foot of the view while they are shorter than it (Talk's thread: the newest by the message box), by
    /// constraints: when the view's height changes (the message box a line taller) they move with it, nothing is built
    /// again. Off, they start at its top.
    var footed = false {
        didSet {
            guard footed != oldValue else { return }
            stack.setHuggingPriority(footed ? .init(999) : .defaultLow, for: .vertical)
            if footed { topPin.isActive = false; NSLayoutConstraint.activate(footPins) } else { NSLayoutConstraint.deactivate(footPins); topPin.isActive = true }
        }
    }
    /// Scrolled to its foot: its last row in sight.
    var atFoot: Bool { contentView.bounds.maxY >= (documentView?.frame.height ?? 0) - 1 }
    /// Scrolled to its foot, once laid out.
    func toFoot() {
        layoutSubtreeIfNeeded()
        let y = max(0, (documentView?.frame.height ?? 0) - contentView.bounds.height)
        if contentView.bounds.origin.y != y { contentView.scroll(to: NSPoint(x: 0, y: y)); reflectScrolledClipView(contentView) }
    }

    /// Each row's width constraint, kept while the row stays.
    private var widths: [ObjectIdentifier: NSLayoutConstraint] = [:]

    /// The room at its sides: the rows it holds already take the new width too (a row put in before the sides were set
    /// kept the whole width and stood wider than the others).
    func sides(_ l: CGFloat, _ r: CGFloat) {
        guard stack.edgeInsets.left != l || stack.edgeInsets.right != r else { return }
        stack.edgeInsets.left = l; stack.edgeInsets.right = r
        for c in widths.values where c.constant != -(l + r) { c.constant = -(l + r) }
    }

    /// Its rows replaced, the place it was scrolled to kept. A row given again (the same view) stays where it is, laid
    /// out as it was: only the rows that changed are added, moved or taken out. `spacing`: the room after a row when
    /// it is not the stack's own.
    /// `layout`: false when the caller lays it out once it is placed (then `keep` the place it was scrolled to).
    func set(_ views: [NSView], spacing: [ObjectIdentifier: CGFloat] = [:], layout: Bool = true) {
        let y = contentView.bounds.origin.y
        if added > StackScroll.renewAfter { renew() }
        let kept = Set(views.map(ObjectIdentifier.init))
        for v in stack.arrangedSubviews where !kept.contains(ObjectIdentifier(v)) { stack.removeArrangedSubview(v); v.removeFromSuperview(); widths[ObjectIdentifier(v)] = nil }
        let ins = stack.edgeInsets
        for (i, v) in views.enumerated() {
            let id = ObjectIdentifier(v)
            if i >= stack.arrangedSubviews.count || stack.arrangedSubviews[i] !== v {
                if v.superview !== stack { v.removeFromSuperview(); v.translatesAutoresizingMaskIntoConstraints = false; added += 1 }
                stack.insertArrangedSubview(v, at: i)
            }
            if widths[id]?.isActive != true {
                let c = v.widthAnchor.constraint(equalTo: stack.widthAnchor, constant: -(ins.left + ins.right))
                c.isActive = true
                widths[id] = c
            }
            let gap = spacing[id] ?? NSStackView.useDefaultSpacing
            if stack.customSpacing(after: v) != gap { stack.setCustomSpacing(gap, after: v) }
        }
        guard layout else { return }
        stack.layoutSubtreeIfNeeded()
        self.keep(y)
    }

    /// Scrolled back to `y` (as far as its rows now reach), once laid out.
    func keep(_ y: CGFloat) {
        let to = min(y, max(0, (documentView?.frame.height ?? 0) - contentView.bounds.height))
        if contentView.bounds.origin.y != to { contentView.scroll(to: NSPoint(x: 0, y: to)); reflectScrolledClipView(contentView) }
        // New rows under a still pointer: the one under it lit, as after a scroll.
        Hover.recheck(in: contentView)
    }
}

/// A menu item that runs a closure.
final class MenuAction: NSObject {
    private let run: () -> Void
    private init(_ run: @escaping () -> Void) { self.run = run }
    @objc func fire(_ sender: Any?) { run() }
    static func item(_ title: String, _ run: (() -> Void)?) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: run == nil ? nil : #selector(fire(_:)), keyEquivalent: "")
        if let r = run { let a = MenuAction(r); i.target = a; i.representedObject = a }
        return i
    }
}

/// A fade from clear to the window's colour: the list goes on under it.
final class FadeEdge: NSView {
    private let g = CAGradientLayer()
    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.addSublayer(g)
        setAccessibilityElement(false)
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override func hitTest(_ p: NSPoint) -> NSView? { nil }
    override func layout() { super.layout(); recolour() }
    override func viewDidChangeEffectiveAppearance() { recolour() }
    private func recolour() {
        CATransaction.begin(); CATransaction.setDisableActions(true)
        g.frame = bounds
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let c = Design.color("win")
            g.colors = [c.withAlphaComponent(0).cgColor, c.withAlphaComponent(0.85).cgColor]
        }
        // Flipped: the clear end on top.
        g.startPoint = CGPoint(x: 0.5, y: 0); g.endPoint = CGPoint(x: 0.5, y: 1)
        CATransaction.commit()
    }
    override var frame: NSRect { didSet { recolour() } }
}

/// The one-time hints (app.ts F): said once, at the thing they are about,
/// with Learn more and an x; dismissed either way, never again. The marks
/// are the hub's (GET and POST /api/onboarding `hints`: "needs-you",
/// "agent-pane", "pick"), shared with the Electron app. One at a time.
final class Hints {
    static let shared = Hints()
    static let changed = Notification.Name("RavenryHintsChanged")
    var hub: HubClient?
    private(set) var done = Set<String>()
    private(set) var loaded = false
    /// The hint on screen now (the first that asked).
    private(set) var current: String?
    /// The Learn card each points at.
    static let card = ["needs-you": "needs", "agent-pane": "panes", "pick": "pick"]

    func load() {
        hub?.get("/api/onboarding") { [weak self] code, j in
            guard let self, code == 200 else { return }
            self.done = Set(((j["hints"] as? [String: Any]) ?? [:]).filter { ($0.value as? Bool) == true }.map { $0.key })
            self.loaded = true
            NotificationCenter.default.post(name: Hints.changed, object: nil)
        }
    }

    /// Whether `id` shows now: read, not dismissed, and no other hint on screen.
    func wants(_ id: String) -> Bool {
        guard loaded, !done.contains(id), current == nil || current == id else { return false }
        current = id
        return true
    }

    /// Its thing went from the screen: another may show.
    func gone(_ id: String) { if current == id { current = nil } }

    func dismiss(_ id: String) {
        done.insert(id)
        if current == id { current = nil }
        hub?.post("/api/onboarding", ["hints": [id: true]]) { _, _ in }
        NotificationCenter.default.post(name: Hints.changed, object: nil)
    }
}

/// A one-time hint (.hint): its words (the first part bold) on --work, Learn more, and an x.
func hintView(_ id: String, bold: String, text: String, width: CGFloat, learn: @escaping (String) -> Void) -> NSView {
    let a = NSMutableAttributedString(string: bold + " ", attributes: [.font: Fonts.pt(12.5, .semibold), .foregroundColor: NSColor.white])
    a.append(NSAttributedString(string: text, attributes: [.font: NSFont.systemFont(ofSize: 12.5, weight: .regular), .foregroundColor: NSColor.white]))
    let words = label("", Fonts.pt(12.5), "tx", lines: 0)
    words.allowsEditingTextAttributes = true
    words.attributedStringValue = a
    words.preferredMaxLayoutWidth = max(100, width - 24)
    // White on --work in both appearances (no token is white in both): plain buttons.
    let more = PlainButton { Hints.shared.dismiss(id); learn(Hints.card[id] ?? "") }
    more.attributedTitle = NSAttributedString(string: t("hint.learnMore"), attributes: [.font: Fonts.pt(12.5, .semibold), .foregroundColor: NSColor.white, .underlineStyle: NSUnderlineStyle.single.rawValue])
    let x = PlainButton { Hints.shared.dismiss(id) }
    x.image = NSImage(systemSymbolName: "xmark", accessibilityDescription: t("hint.dismiss"))?.withSymbolConfiguration(.init(pointSize: 11, weight: .semibold))
    x.contentTintColor = .white
    x.toolTip = t("hint.dismiss")
    x.setAccessibilityLabel(t("hint.dismiss"))
    let b = boxed(vstack([words, hstack([more, spring(), x], spacing: 8)], spacing: 6), fill: "work", radius: 9, insets: NSEdgeInsets(top: 9, left: 12, bottom: 7, right: 8))
    b.setAccessibilityElement(true)
    b.setAccessibilityRole(.group)
    b.setAccessibilityLabel("\(bold) \(text)")
    b.identifier = NSUserInterfaceItemIdentifier("hint-\(id)")
    return b
}

/// A borderless button that runs a closure (a hint's Learn more and x), drawn as its title or image says.
final class PlainButton: NSButton {
    var run: () -> Void
    init(_ run: @escaping () -> Void) {
        self.run = run
        super.init(frame: .zero)
        isBordered = false
        bezelStyle = .regularSquare
        title = ""
        target = self
        action = #selector(fire)
        setContentHuggingPriority(.required, for: .horizontal)
        setContentCompressionResistancePriority(.required, for: .horizontal)
    }
    required init?(coder: NSCoder) { fatalError() }
    @objc private func fire() { run() }
    override func resetCursorRects() { handCursor() }
    // The keyboard's ring (A11Y-004) around what it draws (a hint's Learn more, its x).
    override var focusRingMaskBounds: NSRect { bounds }
    override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds, xRadius: 4, yRadius: 4).fill() }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
}
