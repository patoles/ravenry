// The pieces of a call's card in design I on the Mac Desk (the maccards
// picture B, picked 2026-11-29: "This one, but "show them whole" is
// terrible. I think for most situation clicking a picture should show a
// large version first, its too small to choose in one click"). The phone's
// design I is the reference (hub/public/desk-view.js callCard and callLead,
// app.css .i-*): the marks drawn from the same paths, the lead band's step
// bar, the answers as keyed rows, a pick's picture beside its row, and the
// reply box D (a dark well that grows, a faint arrow that turns blue with
// words, no ring, Enter sends, no new lines). Desk.swift and DeskProofs.swift
// build the cards from them.

import AppKit

// MARK: the marks

/// The marks of design I (hub/public/desk-view.js KI): a 20 x 20 box, stroked in one colour.
enum DeskMarks {
    private static let defs: [String: (String, String)] = [
        "ask": ("<path d=\"M3.5 4.5h13v9h-7l-4 3v-3h-2z\"/><path d=\"M8.3 7.4a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.7.5-.7 1v.3\"/><path d=\"M10 12.2v.1\"/>", "1.8"),
        "pick": ("<rect x=\"2.5\" y=\"4\" width=\"15\" height=\"12\" rx=\"2\"/><circle cx=\"7.5\" cy=\"8.5\" r=\"1.5\"/><path d=\"M17.5 13l-4-4-7 7\"/>", "1.8"),
        "approve": ("<path d=\"M4 6l4 4-4 4M10 14h6\"/>", "1.8"),
        "gate": ("<path d=\"M10 3v14M10 8l-5-4M10 8l5-4\"/>", "1.8"),
        "draft": ("<path d=\"M13.5 3.5l3 3L7 16H4v-3z\"/>", "1.8"),
        "back": ("<path d=\"M8 5L3 10l5 5\"/><path d=\"M3 10h9a5 5 0 0 1 5 5v1\"/>", "1.8"),
        "dialog": ("<rect x=\"3\" y=\"4\" width=\"14\" height=\"12\" rx=\"2\"/><path d=\"M6.5 9h7M6.5 12h4\"/>", "1.8"),
        "doc": ("<path d=\"M5 2.5h6.8l3.7 3.7v11.3H5z\"/><path d=\"M11.5 2.5v4h4\"/>", "1.8"),
        "chev": ("<path d=\"M8 5l5 5-5 5\"/>", "2"),
        // A call folded among the seen ones (DeskSeen.swift): down to open it again, up to fold it back.
        "down": ("<path d=\"M5 7.5l5 5 5-5\"/>", "2"),
        "up": ("<path d=\"M5 12.5l5-5 5 5\"/>", "2.2"),
        "check": ("<path d=\"M5 10.5l3.2 3.2L15 6.8\"/>", "2.4"),
        "cross": ("<path d=\"M6 6l8 8M14 6l-8 8\"/>", "2.2"),
        "send": ("<path d=\"M10 16V4M5 9l5-5 5 5\"/>", "1.9"),
        "chat": ("<path d=\"M3.5 4.5h13v9h-7l-4 3v-3h-2z\"/>", "1.8"),
        // A worker's own request and who drives it (the permission and card pictures A): its shield, the session's
        // loop, the pencil, its terminal, its cards.
        "shield": ("<path d=\"M10 2.8l6 2.4v4.3c0 3.8-2.6 6.4-6 7.7-3.4-1.3-6-3.9-6-7.7V5.2z\"/>", "1.8"),
        "loop": ("<path d=\"M15.5 8A5.6 5.6 0 0 0 5 6.6M4.5 12a5.6 5.6 0 0 0 10.5 1.4\"/><path d=\"M5 3.5v3.3h3.3M15 16.5v-3.3h-3.3\"/>", "1.9"),
        "pencil": ("<path d=\"M13.5 3.5l3 3L7 16H4v-3z\"/>", "1.9"),
        "term": ("<path d=\"M4 6l4 4-4 4M10 14h6\"/>", "1.9"),
        "cards": ("<rect x=\"3\" y=\"4\" width=\"14\" height=\"12\" rx=\"2\"/><path d=\"M6.5 8.5h7M6.5 11.5h4\"/>", "1.8"),
        // Steer (the steer picture A): the turn bent where it goes, its words under it.
        "steer": ("<path d=\"M4 15c0-4.8 3-8 8.5-8\"/><path d=\"M10 4l3 3-3 3\"/><path d=\"M11.5 15.5h5\"/>", "2"),
        // A worker's failure calls (docs/WORKERS.md section 8): quiet (a clock), its limit (an hourglass), its sign-in
        // (a key), moved to its terminal (out of its box), said once (an i), Stop (a square).
        "clock": ("<circle cx=\"10\" cy=\"10\" r=\"7\"/><path d=\"M10 6v4l2.8 1.8\"/>", "1.8"),
        "hourglass": ("<path d=\"M5.5 3h9M5.5 17h9\"/><path d=\"M6.5 3.5c0 3.5 7 3.5 7 6.5s-7 3-7 6.5M13.5 3.5c0 3.5-7 3.5-7 6.5s7 3 7 6.5\"/>", "1.8"),
        "key": ("<circle cx=\"7\" cy=\"12.5\" r=\"3.2\"/><path d=\"M9.4 10.3L16 3.8M13.6 6.2l2 2M11.8 8l1.6 1.6\"/>", "1.8"),
        "moved": ("<path d=\"M11 4H4.5v11.5H16V9\"/><path d=\"M10 10l6.5-6.5M12 3.5h4.5V8\"/>", "1.8"),
        "info": ("<circle cx=\"10\" cy=\"10\" r=\"7\"/><path d=\"M10 9v4.5M10 6.5v.1\"/>", "1.9"),
        "stop": ("<rect x=\"5.5\" y=\"5.5\" width=\"9\" height=\"9\" rx=\"1.5\"/>", "1.9"),
        // The photo button at the box's left (the attach picture A), as the phone's.
        // The restart's arrow coming round (RestartCard.swift RestartGlyph, its 16 x 16 path at this box's scale).
        "restart": ("<g transform=\"scale(1.25)\"><path d=\"M13 8a5 5 0 1 1-1.6-3.7\"/><path d=\"M11.6 1.8v2.9H8.7\"/></g>", "1.5"),
        "camera": ("<path d=\"M3 6.5h3l1.5-2h5l1.5 2h3v9.5H3z\"/><circle cx=\"10\" cy=\"11\" r=\"3\"/>", "1.8"),
    ]
    private static var cache: [String: NSImage] = [:]

    static func image(_ name: String, hex: String, size: CGFloat) -> NSImage? {
        let key = "\(name)|\(hex)|\(size)"
        if let i = cache[key] { return i }
        guard let (d, sw) = defs[name] else { return nil }
        let px = Int(size.rounded())
        let svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"\(px)\" height=\"\(px)\" viewBox=\"0 0 20 20\" fill=\"none\" stroke=\"\(hex)\" stroke-width=\"\(sw)\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\(d)</svg>"
        guard let img = NSImage(data: Data(svg.utf8)) else { return nil }
        img.size = NSSize(width: size, height: size)
        cache[key] = img
        return img
    }

    /// A colour as #RRGGBB (its alpha left to the drawing).
    static func hex(_ c: NSColor) -> String {
        let s = c.usingColorSpace(.sRGB) ?? c
        return String(format: "#%02X%02X%02X", Int((s.redComponent * 255).rounded()), Int((s.greenComponent * 255).rounded()), Int((s.blueComponent * 255).rounded()))
    }

    static func isDark(_ v: NSView) -> Bool { v.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua }
}

/// A mark of design I in a token's colour ("white": white), drawn again when the appearance changes.
final class DeskMark: NSImageView {
    let name: String
    let side: CGFloat
    var tint: String { didSet { reload() } }
    init(_ name: String, _ tint: String, size: CGFloat = 15) {
        self.name = name; self.tint = tint; self.side = size
        super.init(frame: NSRect(x: 0, y: 0, width: size, height: size))
        imageScaling = .scaleProportionallyUpOrDown
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: size).isActive = true
        heightAnchor.constraint(equalToConstant: size).isActive = true
        setContentHuggingPriority(.required, for: .horizontal)
        setContentCompressionResistancePriority(.required, for: .horizontal)
        reload()
    }
    required init?(coder: NSCoder) { fatalError() }
    private func reload() {
        var hex = "#FFFFFF"
        if tint != "white" { effectiveAppearance.performAsCurrentDrawingAppearance { hex = DeskMarks.hex(Design.color(self.tint)) } }
        image = DeskMarks.image(name, hex: hex, size: side)
    }
    override func viewDidChangeEffectiveAppearance() { reload() }
    override func hitTest(_ p: NSPoint) -> NSView? { nil }
}

// MARK: the lead band

/// The plan's steps as a bar (.i-bar): green the steps done, orange the current one, grey the rest.
final class DeskStepBar: NSView {
    let steps: Int, current: Int
    init(steps: Int, current: Int) {
        self.steps = steps; self.current = current
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        heightAnchor.constraint(equalToConstant: 5).isActive = true
        setAccessibilityElement(false)
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override func draw(_ r: NSRect) {
        guard steps > 0 else { return }
        let gap: CGFloat = 4
        let w = (bounds.width - gap * CGFloat(steps - 1)) / CGFloat(steps)
        effectiveAppearance.performAsCurrentDrawingAppearance {
            for k in 0..<steps {
                Design.color(k + 1 < current ? "ok" : k + 1 == current ? "you" : "card2").setFill()
                NSBezierPath(roundedRect: NSRect(x: CGFloat(k) * (w + gap), y: 0, width: max(1, w), height: 5), xRadius: 2.5, yRadius: 2.5).fill()
            }
        }
    }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
    override func hitTest(_ p: NSPoint) -> NSView? { nil }
}

/// How long a call has waited, kept whole: "new" in orange under a minute, then "waiting 4 min" (the phone's span).
final class DeskWaited: NSTextField {
    let at: Date
    /// Seen already (DeskSeen.swift): never "new", how long it has waited, a minute at the least.
    let seen: Bool
    private var timer: Timer?
    init(_ at: Date, seen: Bool = false, size: CGFloat = 12.5) {
        self.at = at
        self.seen = seen
        super.init(frame: .zero)
        isBordered = false; drawsBackground = false; isEditable = false; isSelectable = false
        DeskWaited.oneLine(self)
        font = Fonts.pt(size, .bold)
        translatesAutoresizingMaskIntoConstraints = false
        setContentHuggingPriority(.required, for: .horizontal)
        setContentCompressionResistancePriority(.required, for: .horizontal)
        tick()
    }
    required init?(coder: NSCoder) { fatalError() }
    /// A time that ticks by itself, on one line its words' width: never wrapped. A field made with init(frame:) wraps,
    /// and a wrapping field's width is whatever the layout gives it, so beside a band's parts (DeskPartsLabel) the
    /// band could squeeze it to two lines instead of giving way by a part, or not, by how it was laid out before
    /// (0.1.159 parts_never_stale: a Back card kept "Step 2 of 2", one built anew "Step 2 of 2 · 1 of 1 ticked by the
    /// worker" with its "waiting 1 min" 59 px wide).
    static func oneLine(_ f: NSTextField) {
        f.cell?.wraps = false
        f.usesSingleLineMode = true
        f.maximumNumberOfLines = 1
        f.lineBreakMode = .byClipping
    }
    static func words(_ at: Date, now: Date = When.now(), seen: Bool = false) -> (words: String, fresh: Bool) {
        let s = now.timeIntervalSince(at)
        if s < 60 && !seen { return (t("pdesk.isNew"), true) }
        let m = max(1, Int(s / 60))
        let time: String
        if m < 60 { time = "\(m) min" } else if m / 60 < 24 { time = "\(m / 60) h" } else { time = m / 1440 == 1 ? "1 day" : "\(m / 1440) days" }
        return (t("pdesk.waitingFor", ["time": time]), false)
    }
    private func tick() {
        let w = DeskWaited.words(at, seen: seen)
        if stringValue != w.words { stringValue = w.words }
        let c = Design.color(w.fresh ? "you" : "tx")
        if textColor != c { textColor = c }
    }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        timer?.invalidate()
        timer = nil
        guard window != nil else { return }
        let tm = Timer(timeInterval: 15, repeats: true) { [weak self] _ in if !Typing.now { self?.tick() } }
        RunLoop.main.add(tm, forMode: .common)
        timer = tm
        tick()
    }
    override func viewDidChangeEffectiveAppearance() { tick() }
}

// MARK: the answers

/// What a grid of answers lays out: a height for a width.
protocol DeskGridItem: AnyObject {
    func gridHeight(for w: CGFloat) -> CGFloat
}

/// An answer as a row (.i-row): its key (a letter, or a mark) in a tile, its words and what it does under them, a
/// chevron. Blue for Approve and Send, quiet for Deny and Clear; bare inside a pick (the pick's tile is its ground).
/// A real button for the keyboard and VoiceOver, its title its words.
final class DeskKeyRow: RButton, DeskGridItem {
    enum Look { case plain, pri, no, bare }
    let look: Look
    let keyText: String?, mark: String?, sub: String?, chev: Bool
    /// Words of the title drawn in code type (a worker's rule: "Allow `npm test *` for this session").
    var code: String?
    /// The option the agent recommends (the recommended mark picture B): its letter's tile in blue, ringed.
    var recommended = false { didSet { needsDisplay = true } }
    var minHeight: CGFloat = DeskView.newDesk ? 48 : 50
    /// Under a picture to pick (the new Desk, A8b): its letter plain before its name, no ground and no tile.
    var underPicture = false
    private var lit = false { didSet { needsDisplay = true } }
    static let titleFont = Fonts.pt(DeskView.newDesk ? 14 : 15, .semibold), subFont = Fonts.pt(DeskView.newDesk ? 12 : 12.5, DeskView.newDesk ? .regular : .medium), keyFont = Fonts.pt(14, DeskView.newDesk ? .semibold : .heavy)
    /// The key's tile: 32 on the new Desk (A8), 30 before.
    static let tile: CGFloat = DeskView.newDesk ? 32 : 30

    init(_ title: String, look: Look = .plain, key: String? = nil, mark: String? = nil, sub: String? = nil, chev: Bool = true, run: @escaping () -> Void) {
        self.look = look; self.keyText = key; self.mark = mark; self.sub = (sub ?? "").isEmpty ? nil : sub; self.chev = chev
        super.init(title, look == .pri ? .primary : .normal, run: run)
        setContentHuggingPriority(.init(1), for: .horizontal)
        setContentCompressionResistancePriority(.init(1), for: .horizontal)
        setAccessibilityLabel(title)
    }
    required init?(coder: NSCoder) { fatalError() }

    override var isFlipped: Bool { true }
    override var wantsUpdateLayer: Bool { false }
    override var intrinsicContentSize: NSSize { NSSize(width: NSView.noIntrinsicMetric, height: minHeight) }
    /// The new Desk draws no chevron on an answer: pressing it answers, it opens nothing.
    private var showsChev: Bool { chev && !DeskView.newDesk }
    private var keyX: CGFloat { underPicture ? 0 : look == .bare || DeskView.newDesk ? 12 : 8 }
    private var textX: CGFloat { underPicture ? 20 : keyX + DeskKeyRow.tile + (DeskView.newDesk ? 12 : 11) }
    private var rightPad: CGFloat { showsChev ? 12 + 16 + 11 : (look == .bare ? 10 : 12) }

    private func words(_ alpha: CGFloat) -> (NSAttributedString, NSAttributedString?) {
        let tc: NSColor = look == .pri ? .white : Design.color("tx")
        let sc: NSColor = look == .pri ? NSColor.white.withAlphaComponent(0.85) : Design.color("tx2")
        let p = NSMutableParagraphStyle(); p.lineBreakMode = .byWordWrapping
        let a = NSMutableAttributedString(string: title, attributes: [.font: DeskKeyRow.titleFont, .foregroundColor: tc.withAlphaComponent(alpha), .paragraphStyle: p])
        if let c = code, !c.isEmpty, let r = title.range(of: c) { a.addAttribute(.font, value: NSFont.monospacedSystemFont(ofSize: DeskView.newDesk ? 14 : 15, weight: .semibold), range: NSRange(r, in: title)) }
        let s = sub.map { NSAttributedString(string: $0, attributes: [.font: DeskKeyRow.subFont, .foregroundColor: sc.withAlphaComponent(alpha), .paragraphStyle: p]) }
        return (a, s)
    }
    private func measure(_ s: NSAttributedString, _ w: CGFloat) -> CGFloat {
        ceil(s.boundingRect(with: NSSize(width: max(1, w), height: 10000), options: [.usesLineFragmentOrigin, .usesFontLeading]).height)
    }
    /// The height its words need at a width, its padding and least height kept.
    func rowHeight(for w: CGFloat) -> CGFloat {
        let tw = w - textX - rightPad
        let (a, s) = words(1)
        let h = measure(a, tw) + (s.map { 2 + measure($0, tw) } ?? 0)
        return max(minHeight, h + (underPicture ? 8 : DeskView.newDesk ? 24 : 16))
    }
    func gridHeight(for w: CGFloat) -> CGFloat { rowHeight(for: w) }

    override func draw(_ r: NSRect) {
        let dark = DeskMarks.isDark(self)
        let alpha: CGFloat = isEnabled ? 1 : 0.45
        effectiveAppearance.performAsCurrentDrawingAppearance {
            var bg: NSColor?
            switch look {
            case .pri: bg = Design.color("work")
            case .plain, .no: bg = Design.color(DeskView.newDesk ? "card2" : "card")
            case .bare: bg = nil
            }
            if isEnabled && isHighlighted { bg = look == .pri ? Design.color("work").blended(withFraction: 0.15, of: .black) : Design.color("sel") }
            else if isEnabled && lit { bg = (bg ?? Design.color("card")).blended(withFraction: look == .pri ? 0.1 : 0.05, of: dark || look == .pri ? .white : .black) }
            let radius: CGFloat = look == .bare ? 0 : DeskView.newDesk ? 10 : 12
            let shape = NSBezierPath(roundedRect: bounds, xRadius: radius, yRadius: radius)
            if let b = bg { b.withAlphaComponent(b.alphaComponent * alpha).setFill(); shape.fill() }
            // Light: a ring, as the phone's (.mc.light .i-row).
            if !dark && !DeskView.newDesk && (look == .plain || look == .no) {
                Design.color("sep").setStroke()
                let ring = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: radius, yRadius: radius)
                ring.lineWidth = 1
                ring.stroke()
            }
            if underPicture {
                NSAttributedString(string: keyText ?? "", attributes: [.font: DeskKeyRow.titleFont, .foregroundColor: Design.color(recommended ? "tx" : "tx2").withAlphaComponent(alpha)]).draw(at: NSPoint(x: 0, y: 5))
                let (a, sb) = words(alpha), tw = max(1, bounds.width - textX), th = measure(a, tw)
                a.draw(with: NSRect(x: textX, y: 5, width: tw, height: th), options: [.usesLineFragmentOrigin, .usesFontLeading])
                if let s = sb { s.draw(with: NSRect(x: textX, y: 7 + th, width: tw, height: measure(s, tw)), options: [.usesLineFragmentOrigin, .usesFontLeading]) }
                return
            }
            // The key's tile.
            let side = DeskKeyRow.tile, kr = NSRect(x: keyX, y: ((bounds.height - side) / 2).rounded(), width: side, height: side)
            let rec = recommended && look != .pri && look != .no
            if rec {
                // Its ring, a soft blue round the tile (.k.rk: 0 0 0 3px work at 22%).
                Design.color(DeskView.newDesk ? "tx" : "work").withAlphaComponent((DeskView.newDesk ? 0 : 0.22) * alpha).setFill()
                NSBezierPath(roundedRect: kr.insetBy(dx: -3, dy: -3), xRadius: 12, yRadius: 12).fill()
            }
            let kf: NSColor = rec ? Design.color(DeskView.newDesk ? "tx" : "work") : DeskView.newDesk && look != .pri ? Design.color("nd-tile") : look == .pri ? NSColor.white.withAlphaComponent(0.2) : look == .no ? Design.color("card2") : Design.color("you-t")
            kf.withAlphaComponent(kf.alphaComponent * alpha).setFill()
            NSBezierPath(roundedRect: kr, xRadius: DeskView.newDesk ? 8 : 9, yRadius: DeskView.newDesk ? 8 : 9).fill()
            let kc: NSColor = rec ? (DeskView.newDesk ? Design.color("sheet") : .white) : DeskView.newDesk && look != .pri ? Design.color("tx") : look == .pri ? .white : look == .no ? Design.color("tx2") : Design.color("you")
            if let m = mark, let img = DeskMarks.image(m, hex: DeskMarks.hex(kc), size: 15) {
                img.draw(in: NSRect(x: kr.midX - 7.5, y: kr.midY - 7.5, width: 15, height: 15), from: .zero, operation: .sourceOver, fraction: alpha, respectFlipped: true, hints: nil)
            } else if let k = keyText {
                let s = NSAttributedString(string: k, attributes: [.font: DeskKeyRow.keyFont, .foregroundColor: kc.withAlphaComponent(alpha)])
                let sz = s.size()
                s.draw(at: NSPoint(x: kr.midX - sz.width / 2, y: kr.midY - sz.height / 2))
            }
            // Its words, and what it does under them, in the middle of the row.
            let tw = max(1, bounds.width - textX - rightPad)
            let (a, sb) = words(alpha)
            let th = measure(a, tw), sh = sb.map { measure($0, tw) } ?? 0
            var y = ((bounds.height - th - (sb == nil ? 0 : 2 + sh)) / 2).rounded()
            a.draw(with: NSRect(x: textX, y: y, width: tw, height: th), options: [.usesLineFragmentOrigin, .usesFontLeading])
            if let s = sb { y += th + 2; s.draw(with: NSRect(x: textX, y: y, width: tw, height: sh), options: [.usesLineFragmentOrigin, .usesFontLeading]) }
            if showsChev {
                let cc: NSColor = look == .pri ? .white : Design.color("tx3")
                DeskMarks.image("chev", hex: DeskMarks.hex(cc), size: 16)?.draw(in: NSRect(x: bounds.width - 12 - 16, y: (bounds.height - 16) / 2, width: 16, height: 16), from: .zero, operation: .sourceOver, fraction: alpha, respectFlipped: true, hints: nil)
            }
        }
    }
    override func drawFocusRingMask() { let r: CGFloat = look == .bare ? 0 : 12; NSBezierPath(roundedRect: bounds, xRadius: r, yRadius: r).fill() }
    override func mouseEntered(with e: NSEvent) { super.mouseEntered(with: e); lit = true }
    override func mouseExited(with e: NSEvent) { super.mouseExited(with: e); lit = false }
    override func viewDidChangeEffectiveAppearance() { super.viewDidChangeEffectiveAppearance(); needsDisplay = true }
}

/// The answers laid out across (layout B): as many side by side as `maxCols` allows while each keeps `minW`, the
/// rows of a line as tall as its tallest; else one under another.
final class DeskKeyGrid: Flipped {
    let items: [NSView]
    let maxCols: Int, minW: CGFloat, gap: CGFloat
    private var height: CGFloat = 0
    init(_ items: [NSView], maxCols: Int, minW: CGFloat, gap: CGFloat = 8) {
        self.items = items; self.maxCols = max(1, maxCols); self.minW = minW; self.gap = gap
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        for v in items { v.translatesAutoresizingMaskIntoConstraints = true; addSubview(v) }
        height = place(900, apply: false)
    }
    required init?(coder: NSCoder) { fatalError() }
    /// How many side by side at a width.
    func columns(_ w: CGFloat) -> Int { max(1, min(maxCols, items.count, Int((w + gap) / (minW + gap)))) }
    private func place(_ w: CGFloat, apply: Bool) -> CGFloat {
        guard !items.isEmpty, w > 1 else { return 0 }
        let cols = columns(w)
        let cw = floor((w - gap * CGFloat(cols - 1)) / CGFloat(cols))
        var y: CGFloat = 0, i = 0
        while i < items.count {
            let line = Array(items[i..<min(items.count, i + cols)])
            let h = line.map { ceil(($0 as? DeskGridItem)?.gridHeight(for: cw) ?? $0.fittingSize.height) }.max() ?? 0
            if apply { for (k, v) in line.enumerated() { v.frame = NSRect(x: CGFloat(k) * (cw + gap), y: y, width: k == cols - 1 && line.count == cols ? w - CGFloat(k) * (cw + gap) : cw, height: h) } }
            y += h + gap
            i += cols
        }
        return y - gap
    }
    override var intrinsicContentSize: NSSize { NSSize(width: NSView.noIntrinsicMetric, height: height) }
    override func layout() {
        super.layout()
        let h = place(bounds.width, apply: true)
        // Taller at a narrower width (one column): the stack around it lays out again, so what follows never touches it.
        if abs(h - height) > 0.5 { height = h; invalidateIntrinsicContentSize(); superview?.needsLayout = true }
    }
}

/// A pick's answer (.i-pick): its picture on the left, its row (letter, name, what it does) beside it. A click on the
/// picture opens it large; a click on the row picks it.
final class DeskPickTile: Box, DeskGridItem {
    let picture: CoverImage
    let row: DeskKeyRow
    let pictureW: CGFloat
    init(picture: CoverImage, row: DeskKeyRow, pictureW: CGFloat = 128) {
        self.picture = picture; self.row = row; self.pictureW = pictureW
        super.init(fill: "card", ring: "sep", radius: 12)
        ringLightOnly = true
        layer?.masksToBounds = true
        row.minHeight = 72
        for v in [picture, row] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = true; addSubview(v) }
    }
    required init?(coder: NSCoder) { fatalError() }
    func gridHeight(for w: CGFloat) -> CGFloat { row.rowHeight(for: w - pictureW) }
    override func layout() {
        super.layout()
        picture.frame = NSRect(x: 0, y: 0, width: pictureW, height: bounds.height)
        row.frame = NSRect(x: pictureW, y: 0, width: max(1, bounds.width - pictureW), height: bounds.height)
    }
}

// MARK: words past a box's most lines

/// A box that grows to its most lines (a chat's or a card's, DeskSayField; Talk's, DeskWrapField) holds the rest of
/// its words inside it: the wheel over it scrolls them, and the caret stays in sight as words come (2026-12-04: a long
/// text pasted in Talk showed its first lines, and the wheel moved nothing).
enum BoxScroll {
    /// The field editor and the clip view it scrolls in, while the box is typed in.
    static func editor(_ f: NSTextField) -> (NSTextView, NSClipView)? {
        guard let tv = f.currentEditor() as? NSTextView, let cv = tv.superview as? NSClipView else { return nil }
        return (tv, cv)
    }
    /// The wheel over the box: its words scroll while there is more of them that way; true when it took the wheel.
    static func wheel(_ f: NSTextField, _ e: NSEvent) -> Bool {
        guard let (tv, cv) = editor(f) else { return false }
        let most = max(0, tv.frame.height - cv.bounds.height)
        guard most > 1 else { return false }
        let line = ceil(NSLayoutManager().defaultLineHeight(for: f.font ?? Fonts.pt(13)))
        let dy = e.hasPreciseScrollingDeltas ? e.scrollingDeltaY : e.scrollingDeltaY * line
        let y0 = cv.bounds.origin.y
        // The clip view is flipped (the text view is): a wheel up (dy > 0) shows the words above.
        let y = min(most, max(0, (cv.isFlipped ? y0 - dy : y0 + dy)))
        guard abs(y - y0) > 0.1 else { return false }
        cv.setBoundsOrigin(NSPoint(x: cv.bounds.origin.x, y: y))
        return true
    }
    /// The caret in sight once the box is laid out at its new height (a paste ends with the caret past its last line).
    static func caretInSight(_ f: NSTextField) {
        DispatchQueue.main.async { [weak f] in
            guard let f, let (tv, _) = editor(f) else { return }
            tv.scrollRangeToVisible(tv.selectedRange())
        }
    }
}

// MARK: the reply box D

/// The reply box's field: words that wrap and grow it from one line to four, then scroll; Return sends; Shift or
/// Option+Return starts a new line (NewLine), but in a box of one line (`multiline` off: an edited command), where
/// it is ignored and words pasted on several lines become one.
final class DeskSayField: DeskField {
    var focusChanged: ((Bool) -> Void)?
    private var lastWidth: CGFloat = 0
    /// Every box the Desk says things in (a session's chat, a card's words, Say what's next, a reason, a note): its
    /// words keep their lines (pasted lines stay lines, Shift or Option+Return starts a new one, Return sends), as
    /// Talk's box (2026-12-01, the sweep: "the chat's reply box is a one-line field"; 2026-12-06, a long answer pasted
    /// in a card lost its line breaks; 2026-12-07, Shift+Return sent the words).
    let multiline: Bool
    static let font = Fonts.pt(DeskView.newDesk ? 14 : 15)
    static var lineH: CGFloat { ceil(NSLayoutManager().defaultLineHeight(for: font)) }
    override convenience init(_ placeholder: String, value: String = "") { self.init(placeholder, value: value, multiline: false) }
    init(_ placeholder: String, value: String, multiline: Bool) {
        self.multiline = multiline
        super.init(placeholder, value: multiline ? value : NewLine.oneLine(value))
        keepsLines = multiline
        // Words only: a picture pasted never goes in as an invisible character (the box's own paste takes pictures).
        allowsEditingTextAttributes = false
        importsGraphics = false
        font = DeskSayField.font
        cell?.usesSingleLineMode = false
        cell?.isScrollable = false
        cell?.wraps = true
        cell?.lineBreakMode = .byWordWrapping
        lineBreakMode = .byWordWrapping
        setContentHuggingPriority(.init(1), for: .horizontal)
        setContentCompressionResistancePriority(.init(1), for: .horizontal)
        setContentCompressionResistancePriority(.required, for: .vertical)
    }
    required init?(coder: NSCoder) { fatalError() }
    /// A question's box (OwnWords): what it says when empty is in the text colour.
    var ownWords = false { didSet { if ownWords != oldValue { let p = ownWords ? super.placeholderString : placeholderAttributedString?.string; placeholderString = p } } }
    override var placeholderString: String? {
        get { ownWords ? placeholderAttributedString?.string : super.placeholderString }
        set {
            if ownWords { placeholderAttributedString = OwnWords.placeholder(newValue ?? "", DeskSayField.font) }
            else { super.placeholderString = newValue }
        }
    }
    /// The lines its words take at its width, up to a few past its most (4): a long text is measured on its first words
    /// only, enough to fill more than its most lines at any width, as Talk's box is (DeskWrapField). Measured whole, a
    /// text of 300,000 characters pasted held the app for more than 25 s (2026-12-04, flow chat-long-paste).
    var lines: Int {
        let w = bounds.width > 20 ? bounds.width - 4 : 400
        let all = currentEditor()?.string ?? stringValue
        guard !all.isEmpty else { return 1 }
        let s = all.utf16.count > 5 * 600 ? String(all.prefix(5 * 600)) : all
        let h = (s as NSString).boundingRect(with: NSSize(width: w, height: 100000), options: [.usesLineFragmentOrigin, .usesFontLeading], attributes: [.font: DeskSayField.font]).height
        return max(1, Int((h / DeskSayField.lineH).rounded()))
    }
    override var intrinsicContentSize: NSSize { NSSize(width: NSView.noIntrinsicMetric, height: CGFloat(min(4, lines)) * DeskSayField.lineH + 2) }
    override func layout() {
        super.layout()
        if abs(bounds.width - lastWidth) > 0.5 { lastWidth = bounds.width; invalidateIntrinsicContentSize() }
        // Its caret in sight once laid out at its new height (BoxScroll).
        if followCaret, let (tv, _) = BoxScroll.editor(self) {
            tv.scrollRangeToVisible(tv.selectedRange())
            if abs(frame.height - intrinsicContentSize.height) < 0.5 { followCaret = false }
        }
    }
    private var followCaret = false
    override func controlTextDidChange(_ n: Notification) {
        // Words on several lines (pasted) become one line, but in a chat's box; an attachment's mark (U+FFFC) never stays.
        let v = stringValue
        if v.contains("\u{FFFC}") || (!multiline && (v.contains("\n") || v.contains("\r"))) {
            var one = v.replacingOccurrences(of: "\u{FFFC}", with: "")
            if !multiline { one = one.replacingOccurrences(of: "\r\n", with: " ").replacingOccurrences(of: "\n", with: " ").replacingOccurrences(of: "\r", with: " ") }
            if let ed = currentEditor() as? NSTextView {
                let at = ed.selectedRange().location
                ed.string = one
                ed.setSelectedRange(NSRange(location: min(at, (one as NSString).length), length: 0))
            } else { stringValue = one }
        }
        // Laid out again only when its height changes (a line more or less), never for each key: a key otherwise laid
        // the whole window out again (the release gate's 27 to 35 ms keys).
        let all = lines
        let h = min(4, all)
        if h != shownLines { shownLines = h; invalidateIntrinsicContentSize() }
        if all > 4 { followCaret = true; BoxScroll.caretInSight(self) }
        super.controlTextDidChange(n)
    }
    override func scrollWheel(with e: NSEvent) { followCaret = false; if !BoxScroll.wheel(self, e) { super.scrollWheel(with: e) } }
    /// The lines it was last laid out for.
    private var shownLines = 0
    override func control(_ c: NSControl, textView: NSTextView, doCommandBy sel: Selector) -> Bool {
        // A new line where its words keep their lines (DeskField, NewLine); nothing in a box of one line.
        if !multiline, NewLine.asked(sel) { return true }
        return super.control(c, textView: textView, doCommandBy: sel)
    }
    override func becomeFirstResponder() -> Bool {
        let ok = super.becomeFirstResponder()
        if ok { focusChanged?(true) }
        return ok
    }
    override func textDidEndEditing(_ n: Notification) {
        super.textDidEndEditing(n)
        focusChanged?(false)
    }
}

/// The reply box's arrow: faint while the box is empty, the blue Send once there are words. `own`: a question's box
/// (OwnWords), where it comes with the first letter, in the text colour.
final class DeskSendButton: NSButton {
    var has = false { didSet { if has != oldValue { needsDisplay = true; if own { wide.constant = has ? 32 : 0; window?.invalidateCursorRects(for: self) } } } }
    private let own: Bool
    /// Its width: none while it is not there, so the words over an empty box have the whole line.
    private var wide = NSLayoutConstraint()
    /// Seen: always in a reply box, only with words in a question's.
    var shown: Bool { !own || has }
    var focused = false { didSet { if focused != oldValue { needsDisplay = true } } }
    var onSend: (() -> Void)?
    init(own: Bool = false) {
        self.own = own
        super.init(frame: NSRect(x: 0, y: 0, width: 32, height: 32))
        isBordered = false
        title = ""
        setButtonType(.momentaryChange)
        target = self
        action = #selector(fire)
        translatesAutoresizingMaskIntoConstraints = false
        wide = widthAnchor.constraint(equalToConstant: own ? 0 : 32)
        wide.isActive = true
        heightAnchor.constraint(equalToConstant: 32).isActive = true
        setAccessibilityLabel(t("desk.draftSend"))
        toolTip = t("desk.draftSend")
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override var wantsUpdateLayer: Bool { false }
    @objc private func fire() { onSend?() }
    override func hitTest(_ p: NSPoint) -> NSView? { shown ? super.hitTest(p) : nil }
    override var canBecomeKeyView: Bool { shown && super.canBecomeKeyView }
    override func isAccessibilityElement() -> Bool { shown }
    override func draw(_ r: NSRect) {
        guard shown else { return }
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let c: NSColor
            if own {
                Design.color("tx").withAlphaComponent(isHighlighted ? 0.85 : 1).setFill()
                NSBezierPath(roundedRect: bounds, xRadius: 8, yRadius: 8).fill()
                c = Design.color("sheet")
            } else if has {
                (isHighlighted ? Design.color("work").blended(withFraction: 0.15, of: .black) ?? Design.color("work") : Design.color("work")).setFill()
                NSBezierPath(ovalIn: bounds).fill()
                c = .white
            } else { c = Design.color(focused ? "tx2" : "tx3") }
            DeskMarks.image("send", hex: DeskMarks.hex(c), size: 17)?.draw(in: NSRect(x: (bounds.width - 17) / 2, y: (bounds.height - 17) / 2, width: 17, height: 17), from: .zero, operation: .sourceOver, fraction: isEnabled ? 1 : 0.5, respectFlipped: true, hints: nil)
        }
    }
    override func resetCursorRects() { if shown { addCursorRect(bounds, cursor: .pointingHand) } }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

/// The reply box D: a dark well with no ring (lighter while it has the keyboard), the field growing in it, the arrow
/// at its foot on the right when it sends. `own`: a question's box for the person's own words (OwnWords).
final class DeskSayBox: Box {
    /// Its field: the one it was built with, or the one with the keyboard carried into it (DeskView.carried).
    var field: DeskSayField
    let send: DeskSendButton?
    let own: Bool
    init(field: DeskSayField, send: DeskSendButton?, own: Bool = false) {
        self.field = field; self.send = send; self.own = own
        super.init(fill: Well.fill, radius: Well.radius)
        translatesAutoresizingMaskIntoConstraints = false
        addSubview(field)
        let pad: CGFloat = own ? 14 : 13, edge: CGFloat = own ? 8 : 7
        // A field's words start 2 inside it.
        var cs = [field.leadingAnchor.constraint(equalTo: leadingAnchor, constant: own ? OwnWords.lead - 2 : 14),
                  field.topAnchor.constraint(equalTo: topAnchor, constant: pad),
                  field.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -pad),
                  heightAnchor.constraint(greaterThanOrEqualToConstant: own ? OwnWords.height : Well.height)]
        if own {
            OwnWords.dress(self, typing: false)
            field.ownWords = true
            let pen = OwnWordsPencil()
            addSubview(pen)
            cs += [pen.leadingAnchor.constraint(equalTo: leadingAnchor, constant: OwnWords.side), pen.topAnchor.constraint(equalTo: topAnchor, constant: (OwnWords.height - OwnWords.pencil) / 2)]
        }
        if let s = send {
            addSubview(s)
            cs += [s.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -edge), s.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -edge),
                   field.trailingAnchor.constraint(equalTo: s.leadingAnchor, constant: -8)]
        } else {
            cs.append(field.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -14))
        }
        NSLayoutConstraint.activate(cs)
        field.focusChanged = { [weak self] on in self?.focused(on) }
    }
    required init?(coder: NSCoder) { fatalError() }
    /// Inside a box that draws its ground and its ring (the new Desk's reply box).
    var bare = false { didSet { if bare { fill = nil } } }
    private func focused(_ on: Bool) {
        if bare { return }
        if own { OwnWords.dress(self, typing: on) } else { fill = on ? Well.lit(self) : Well.fill }
        send?.focused = on
    }
    /// A press on the well's padding gives its field the keyboard, and stays the box's (never its card's press), on the
    /// first click too, as its arrow and its card take theirs.
    override func mouseDown(with e: NSEvent) { window?.makeFirstResponder(field) }
    override func mouseUp(with e: NSEvent) {}
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .iBeam) }
}

// MARK: Steer and Stop (the steer picture A)

/// Send become Steer, while a worker on cards is mid-turn: the blue capsule with its mark and its word.
final class DeskSteerButton: NSButton {
    var onSend: (() -> Void)?
    private let words: String
    init() {
        words = t("desk.steer")
        super.init(frame: .zero)
        isBordered = false
        title = ""
        setButtonType(.momentaryChange)
        target = self
        action = #selector(fire)
        translatesAutoresizingMaskIntoConstraints = false
        let w = ceil((words as NSString).size(withAttributes: [.font: Fonts.pt(15, .bold)]).width) + 52
        widthAnchor.constraint(equalToConstant: w).isActive = true
        heightAnchor.constraint(equalToConstant: 34).isActive = true
        setAccessibilityLabel(t("desk.steerA11y"))
        toolTip = t("desk.steerA11y")
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    @objc private func fire() { onSend?() }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let c = Design.color("work")
            (isHighlighted ? c.blended(withFraction: 0.15, of: .black) ?? c : c).setFill()
            NSBezierPath(roundedRect: bounds, xRadius: bounds.height / 2, yRadius: bounds.height / 2).fill()
            let f = isEnabled ? 1.0 : 0.5
            DeskMarks.image("steer", hex: "#FFFFFF", size: 16)?.draw(in: NSRect(x: 14, y: (bounds.height - 16) / 2, width: 16, height: 16), from: .zero, operation: .sourceOver, fraction: f, respectFlipped: true, hints: nil)
            let a: [NSAttributedString.Key: Any] = [.font: Fonts.pt(15, .bold), .foregroundColor: NSColor.white.withAlphaComponent(f)]
            let sz = (words as NSString).size(withAttributes: a)
            (words as NSString).draw(at: NSPoint(x: 37, y: (bounds.height - sz.height) / 2), withAttributes: a)
        }
    }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .pointingHand) }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

/// Stop, beside the box: a red square on a red tint.
final class DeskStopButton: NSButton {
    var onStop: (() -> Void)?
    init() {
        super.init(frame: .zero)
        isBordered = false
        title = ""
        setButtonType(.momentaryChange)
        target = self
        action = #selector(fire)
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: 46).isActive = true
        heightAnchor.constraint(equalToConstant: 46).isActive = true
        setAccessibilityLabel(t("desk.stopTurnA11y"))
        toolTip = t("desk.stopTurn")
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    @objc private func fire() { onStop?() }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let red = Design.color("bad")
            let p = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 10, yRadius: 10)
            red.withAlphaComponent(isHighlighted ? 0.26 : 0.16).setFill()
            p.fill()
            red.withAlphaComponent(0.35).setStroke()
            p.lineWidth = 1
            p.stroke()
            red.withAlphaComponent(isEnabled ? 1 : 0.5).setFill()
            NSBezierPath(roundedRect: NSRect(x: (bounds.width - 12) / 2, y: (bounds.height - 12) / 2, width: 12, height: 12), xRadius: 2, yRadius: 2).fill()
        }
    }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .pointingHand) }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

/// The reply box with Steer in place of the arrow: the field growing in its dark well, Steer at its foot on the right.
final class DeskSteerBox: Box {
    /// Its field (DeskSayBox.field).
    var field: DeskSayField
    let steer: DeskSteerButton
    init(field: DeskSayField, steer: DeskSteerButton) {
        self.field = field; self.steer = steer
        super.init(fill: Well.fill, radius: Well.radius)
        translatesAutoresizingMaskIntoConstraints = false
        addSubview(field)
        addSubview(steer)
        NSLayoutConstraint.activate([field.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 14),
                                     field.topAnchor.constraint(equalTo: topAnchor, constant: 13),
                                     field.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -13),
                                     heightAnchor.constraint(greaterThanOrEqualToConstant: Well.height),
                                     steer.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -6), steer.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -6),
                                     field.trailingAnchor.constraint(equalTo: steer.leadingAnchor, constant: -8)])
        field.focusChanged = { [weak self] on in guard let self else { return }; self.fill = on ? Well.lit(self) : Well.fill }
    }
    required init?(coder: NSCoder) { fatalError() }
    override func mouseDown(with e: NSEvent) { window?.makeFirstResponder(field) }
    override func mouseUp(with e: NSEvent) {}
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .iBeam) }
}

/// The lead band's step and proofs: the whole parts from the left that fit ("Step 1 of 2 · 0 of 1 proven", then
/// "Step 1 of 2", then nothing), never a part cut inside. It asks for the room of all of them and gives way first.
final class DeskPartsLabel: NSTextField {
    private(set) var parts: [String] = []
    private var full = ""
    static func make(_ parts: [String], _ font: NSFont, _ color: String) -> DeskPartsLabel {
        let f = DeskPartsLabel(labelWithString: parts.joined(separator: " · "))
        f.font = font
        f.textColor = Design.color(color)
        f.isSelectable = false
        f.lineBreakMode = .byClipping
        f.backgroundColor = .clear
        f.drawsBackground = false
        f.parts = parts
        f.full = parts.joined(separator: " · ")
        f.toolTip = f.full.isEmpty ? nil : f.full
        f.setContentCompressionResistancePriority(.init(200), for: .horizontal)
        f.heightAnchor.constraint(greaterThanOrEqualToConstant: ceil(font.pointSize * 1.4)).isActive = true
        return f
    }
    private func width(_ s: String) -> CGFloat { ceil((s as NSString).size(withAttributes: [.font: font ?? NSFont.systemFont(ofSize: 12.5)]).width) + 4 }
    override var intrinsicContentSize: NSSize { NSSize(width: full.isEmpty ? 0 : width(full), height: super.intrinsicContentSize.height) }
    override func layout() {
        super.layout()
        var shown = ""
        for k in stride(from: parts.count, through: 1, by: -1) {
            let s = parts.prefix(k).joined(separator: " · ")
            if width(s) <= bounds.width + 0.5 { shown = s; break }
        }
        if stringValue != shown { stringValue = shown }
    }
}

/// The recommended option's letter on a blue tile (the line under the question, the recommended mark picture B).
final class DeskRecTile: NSView {
    let letter: String
    let side: CGFloat
    init(_ letter: String, side: CGFloat = 22) {
        self.letter = letter; self.side = side
        super.init(frame: NSRect(x: 0, y: 0, width: side, height: side))
        translatesAutoresizingMaskIntoConstraints = false
        setContentHuggingPriority(.required, for: .horizontal)
        setContentCompressionResistancePriority(.required, for: .horizontal)
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override var intrinsicContentSize: NSSize { NSSize(width: side, height: side) }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            Design.color(DeskView.newDesk ? "tx" : "work").setFill()
            NSBezierPath(roundedRect: bounds, xRadius: side * 0.32, yRadius: side * 0.32).fill()
            let s = NSAttributedString(string: letter, attributes: [.font: Fonts.pt(DeskView.newDesk ? 12 : side * 0.55, DeskView.newDesk ? .semibold : .heavy), .foregroundColor: DeskView.newDesk ? Design.color("sheet") : NSColor.white])
            let sz = s.size()
            s.draw(at: NSPoint(x: (bounds.width - sz.width) / 2, y: (bounds.height - sz.height) / 2))
        }
    }
    override func hitTest(_ p: NSPoint) -> NSView? { nil }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

// MARK: a session's calls under its chat

/// A session's calls still waiting, under its chat in its panel (DeskView.chatCalls), and a call alone in the panel: as
/// tall as its cards while the panel has the room, at most `share` of the panel's height (`cap`, set by the panel), the
/// rest scrolling inside it.
/// Laid out in a plain vertical stack between the chat and the box, two tall cards (a pick of three pictures and an
/// ask with a long question) were squeezed to what the panel left them: each card cut at its height, its pictures and
/// options drawn under its words box (2026-12-07, his screenshots: "style is all broken").
/// Where it was scrolled to is kept by the session's key while its panel is built again.
final class DeskCallsScroll: NSScrollView {
    let stack: NSStackView
    let key: String
    /// The share of its panel's height it takes at most.
    static let share: CGFloat = 0.6
    private static var kept: [String: CGFloat] = [:]
    private var restored = false
    init(_ views: [NSView], spacing: CGFloat, key: String) {
        stack = vstack(views, spacing: spacing)
        self.key = key
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        drawsBackground = false
        hasVerticalScroller = true
        autohidesScrollers = true
        scrollerStyle = .overlay
        horizontalScrollElasticity = .none
        let doc = Flipped()
        doc.translatesAutoresizingMaskIntoConstraints = false
        doc.addSubview(stack)
        documentView = doc
        // As tall as its cards, never taller; shorter only where its panel's share stops it (`cap`).
        let want = heightAnchor.constraint(equalTo: doc.heightAnchor)
        want.priority = .init(740)
        NSLayoutConstraint.activate([
            doc.leadingAnchor.constraint(equalTo: contentView.leadingAnchor),
            doc.trailingAnchor.constraint(equalTo: contentView.trailingAnchor),
            doc.topAnchor.constraint(equalTo: contentView.topAnchor),
            stack.leadingAnchor.constraint(equalTo: doc.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: doc.trailingAnchor),
            stack.topAnchor.constraint(equalTo: doc.topAnchor),
            stack.bottomAnchor.constraint(equalTo: doc.bottomAnchor),
            heightAnchor.constraint(lessThanOrEqualTo: doc.heightAnchor), want,
        ])
        setContentHuggingPriority(.init(740), for: .vertical)
        contentView.postsBoundsChangedNotifications = true
        NotificationCenter.default.addObserver(self, selector: #selector(moved), name: NSView.boundsDidChangeNotification, object: contentView)
    }
    required init?(coder: NSCoder) { fatalError() }
    deinit { NotificationCenter.default.removeObserver(self) }
    /// At most `share` of `panel`'s height (a call alone in the panel takes most of it).
    func cap(in panel: NSView, share: CGFloat = DeskCallsScroll.share) {
        heightAnchor.constraint(lessThanOrEqualTo: panel.heightAnchor, multiplier: share).isActive = true
    }
    @objc private func moved() { if restored { DeskCallsScroll.kept[key] = contentView.bounds.origin.y } }
    override func layout() {
        super.layout()
        guard !restored, let doc = documentView, doc.frame.height > 0, contentView.bounds.height > 0 else { return }
        restored = true
        let y = min(DeskCallsScroll.kept[key] ?? 0, max(0, doc.frame.height - contentView.bounds.height))
        if y > 0 { contentView.scroll(to: NSPoint(x: 0, y: y)); reflectScrolledClipView(contentView) }
    }
}
