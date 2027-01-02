// The new Desk (the first run pictures, direction A: docs/design/first-run/ A2, A5, A7, A8 to A8c): the box first, what
// works in the middle, what waits for the person on the right with one open at a time, the projects as folders with
// their tasks. The same DeskView, its data, its answers, its chat and its notices: only what it lays out and draws is
// here (NewDeskMain, NewDeskWait, NewDeskSide, NewDeskPast).
//
// The Desk before it is kept until the new one is whole, behind a setting nobody is shown:
//   RAVENRY_MAC_OLD_DESK=1, or `defaults write <the app's id> oldDesk -bool YES`.

import AppKit

/// Its sizes and its colours (first-run.html's).
enum ND {
    static let bar: CGFloat = 54
    /// The sidebar, and its icons alone in a small window.
    static let side: CGFloat = 272, rail: CGFloat = 64
    /// Under this width the sidebar is its icons.
    static let small: CGFloat = 1240
    static let gap: CGFloat = 24, pad: CGFloat = 32
    /// How far the columns' frames go past their cards, for a ring or a halo to draw whole.
    static let out: CGFloat = 8

    /// What the pictures draw in another shade than the shared tokens, and the few colours of its own (`nd-`).
    static let colors: [String: [String: (UInt32, CGFloat)]] = [
        "dark": ["tx2": (0xA9A9B0, 1), "tx3": (0x7E7E87, 1), "sheet-ring": (0x2F2F34, 1), "sep": (0x2F2F34, 1), "card2": (0x35353B, 1), "link": (0x3D93FF, 1),
                 "nd-bar": (0x1A1A1C, 1), "nd-field": (0x121214, 1), "nd-you-l": (0xFF9F0A, 0.5), "nd-dot": (0x5A5A62, 1), "nd-done": (0x9A9AA2, 1),
                 "nd-boxring": (0x44444B, 1), "nd-dash": (0x3C3C42, 1), "nd-tile": (0x4A4A52, 1), "nd-halo": (0x0A84FF, 0.13), "nd-chip": (0x0A84FF, 0.13),
                 "nd-phone": (0x46464D, 1), "nd-menu": (0x28282C, 1), "nd-press": (0x3A3A40, 1), "nd-sel": (0x28282C, 1)],
        "light": ["nd-bar": (0xF7F6F4, 1), "nd-field": (0xF6F5F2, 1), "nd-you-l": (0xD9770A, 0.5), "nd-dot": (0xB4B4B9, 1), "nd-done": (0x8A8A90, 1),
                  "nd-boxring": (0xC9C7C1, 1), "nd-dash": (0xC9C7C1, 1), "nd-tile": (0xDEDCD6, 1), "nd-halo": (0x2F6FEB, 0.13), "nd-chip": (0x2F6FEB, 0.10),
                  "nd-phone": (0xB4B4B9, 1), "nd-menu": (0xFFFFFF, 1), "nd-press": (0xEEEDE9, 1), "nd-sel": (0xE4E2DD, 1)],
    ]

    // The four sizes, two weights.
    static func title(_ s: String) -> NSTextField { fixedLabel(s, NSFont.systemFont(ofSize: 24, weight: .semibold)) }
    static func head(_ s: String, _ c: String = "tx") -> NSTextField { fixedLabel(s, NSFont.systemFont(ofSize: 17, weight: .semibold), c) }
    static func strong(_ s: String, _ c: String = "tx") -> NSTextField { label(s, NSFont.systemFont(ofSize: 14, weight: .semibold), c) }
    static func text(_ s: String, _ c: String = "tx") -> NSTextField { label(s, NSFont.systemFont(ofSize: 14), c) }
    static func small(_ s: String, _ c: String = "tx2") -> NSTextField { label(s, NSFont.systemFont(ofSize: 12), c) }
    static func mono(_ s: String, _ c: String = "tx2") -> NSTextField { label(s, NSFont.monospacedSystemFont(ofSize: 12, weight: .regular), c) }
    /// A name that gives its room up first in its line.
    static func line(_ views: [NSView?], spacing: CGFloat = 8) -> NSStackView { hstack(views, spacing: spacing) }
    /// The pictures' step between a small line's parts.
    static func fix(_ f: NSTextField) -> NSTextField {
        f.setContentCompressionResistancePriority(.required, for: .horizontal)
        f.setContentHuggingPriority(.required, for: .horizontal)
        return f
    }

    /// "Codex", "Claude Code"; nil for a kind the Desk has no mark for.
    static func agentName(_ kind: String?) -> String? {
        switch kind { case "claude": return "Claude Code"; case "codex": return "Codex"; case "antigravity": return "Antigravity CLI"; case "opencode": return "OpenCode"; case .some(let k) where !k.isEmpty: return k.prefix(1).uppercased() + k.dropFirst(); default: return nil }
    }

    /// What an agent last did, its paths and its code in code type: words between backticks, and a word that is a path.
    static func did(_ s: String, _ size: CGFloat = 12, _ color: String = "tx2") -> NSTextField {
        let words = NSMutableAttributedString()
        let font = NSFont.systemFont(ofSize: size), code = NSFont.monospacedSystemFont(ofSize: size, weight: .regular)
        let add = { (w: String, c: Bool) in words.append(NSAttributedString(string: w, attributes: [.font: c ? code : font, .foregroundColor: Design.color(color)])) }
        for (i, part) in s.replacingOccurrences(of: "\n", with: " ").components(separatedBy: "`").enumerated() {
            if i % 2 == 1 { add(part, true); continue }
            for (j, w) in part.components(separatedBy: " ").enumerated() {
                if j > 0 { add(" ", false) }
                add(w, w.contains("/") && w.count > 3 && !w.hasPrefix("/ ") || w.range(of: #"^[\w.-]+\.(ts|tsx|js|mjs|swift|py|css|html|md|json|rs|go|rb|sh)$"#, options: .regularExpression) != nil)
            }
        }
        let l = label(words.string, font, color)
        let p = NSMutableParagraphStyle(); p.lineBreakMode = .byTruncatingTail
        words.addAttribute(.paragraphStyle, value: p, range: NSRange(location: 0, length: words.length))
        l.attributedStringValue = words
        return l
    }

    /// When something last moved, as a person says it: "20 min ago", "Yesterday", "3 days ago".
    static func ago(_ iso: String?) -> String {
        guard let d = When.date(iso) else { return "" }
        let s = When.now().timeIntervalSince(d)
        if s < 60 { return t("nd.justNow") }
        if s < 3600 { return t("nd.agoMin", ["n": "\(Int(s / 60))"]) }
        let cal = Calendar.current
        let days = cal.dateComponents([.day], from: cal.startOfDay(for: d), to: cal.startOfDay(for: When.now())).day ?? 0
        if days == 0 { let h = Int(s / 3600); return t(h == 1 ? "nd.agoHour" : "nd.agoHours", ["n": "\(h)"]) }
        if days == 1 { return t("nd.yesterday") }
        return t("nd.agoSpan", ["span": span(days)])
    }
    /// "6 days", "2 weeks", "1 month".
    static func span(_ days: Int) -> String {
        if days < 14 { return days == 1 ? t("nd.day") : t("nd.days", ["n": "\(days)"]) }
        if days < 31 { return t("nd.weeks", ["n": "\(days / 7)"]) }
        let m = max(1, days / 30)
        return m == 1 ? t("nd.month") : m < 12 ? t("nd.months", ["n": "\(m)"]) : m < 24 ? t("nd.year") : t("nd.years", ["n": "\(m / 12)"])
    }
    static func age(_ iso: String?) -> String {
        guard let d = When.date(iso) else { return "" }
        let cal = Calendar.current
        let days = cal.dateComponents([.day], from: cal.startOfDay(for: d), to: cal.startOfDay(for: When.now())).day ?? 0
        return days <= 0 ? t("nd.today") : span(days)
    }
    /// How long something has waited: "42 min", "3 h", "2 days".
    static func waited(_ iso: String?) -> String {
        guard let d = When.date(iso) else { return "" }
        let m = max(0, Int(When.now().timeIntervalSince(d) / 60))
        return m < 1 ? t("nd.now") : m < 60 ? "\(m) min" : m < 1440 ? "\(m / 60) h" : span(m / 1440)
    }

    static func rule() -> Box {
        let b = Box(fill: "sheet-ring")
        b.translatesAutoresizingMaskIntoConstraints = false
        b.heightAnchor.constraint(equalToConstant: 1).isActive = true
        return b
    }
    /// A view at its place in a taller slot, centred (the heads beside the box).
    static func slot(_ v: NSView, _ h: CGFloat) -> NSView {
        let b = Flipped()
        b.translatesAutoresizingMaskIntoConstraints = false
        v.translatesAutoresizingMaskIntoConstraints = false
        b.addSubview(v)
        NSLayoutConstraint.activate([b.heightAnchor.constraint(equalToConstant: h), v.leadingAnchor.constraint(equalTo: b.leadingAnchor), v.trailingAnchor.constraint(equalTo: b.trailingAnchor),
                                     v.centerYAnchor.constraint(equalTo: b.centerYAnchor)])
        return b
    }
    static func space(_ h: CGFloat) -> NSView {
        let b = Flipped()
        b.translatesAutoresizingMaskIntoConstraints = false
        b.heightAnchor.constraint(equalToConstant: h).isActive = true
        return b
    }
}

/// What the new Desk keeps of its own: what is open, what the person pressed, the past conversations read.
final class NewDeskState {
    /// The right column (what waits, what is ready to start, what is done) and what stands under an open conversation.
    let wait = StackScroll(spacing: 0, insets: NSEdgeInsets(top: 24, left: ND.out, bottom: 24, right: ND.out))
    let foot = Flipped()
    /// "2 more below": something came under the window's foot.
    let more = DeskPress(fill: "card2", ring: "nd-boxring", radius: 16)
    /// The places of what waits, by key: known ones keep theirs, a new one goes last.
    var order: [String] = []
    /// The one open on the right.
    var open: String?
    /// The note at the column's foot that is open (an agent's newer version).
    var note: String?
    /// One opened on the right while the conversation in the middle holds a question of its own: that question is folded
    /// to a line for as long (never two open at once).
    var aside: (chat: String, key: String)?
    /// What waited at the last build, as drawn (the self-tests read it).
    var shown: [NDWait] = []
    var fresh: Set<String> = []
    /// Pressed: drawn in sight after the build.
    var reveal: String?
    /// The box opened by a press though something works or waits.
    var boxOpen = false
    /// The project picked in the box, and its list's search.
    var boxProject: String?
    var boxNone = false
    /// The folds of the middle.
    var pastOpen = false, pastAll = false, doneOpen = false
    /// The sidebar's folders opened or closed by hand, the rest of the projects listed.
    var folders: [String: Bool] = [:]
    var moreProjects = false
    /// What the sidebar was last drawn as.
    var rail: Bool?
    var past = PastList()
    /// A past conversation open in the middle, and one being continued (its session's key once the hub gave it).
    var pastShown: String?
    var going: (id: String, key: String?, since: Date)?
    var errors: [String: String] = [:]
    var chat: DeskChat?
    var pastCard: (sig: String, view: Box, rows: [String: DeskPress], buttons: [String: RButton])?
    weak var menu: NDMenu?
    /// The first launch over the Desk (NewDeskFirst), and whether it is over for good.
    var first: NDFirst?
    var firstDone = false, firstAsked = false
    /// The conversations (NewDeskTalks), the new project's folder as it is named, Start's projects.
    let talks = NDTalks()
    let folderLabels = NSHashTable<NSTextField>.weakObjects()
    var startMenu: NSMenu?
    /// The self-tests': the folder a panel would give, menus built and not opened.
    var testFolder: String?, testMenus = false
    /// The box whole was drawn at the last build: the keyboard goes to it when it appears, not at each build.
    var boxFull = false
}

extension DeskView {
    /// The new Desk is the Desk, but for the hidden setting.
    static let newDesk: Bool = {
        if let v = ProcessInfo.processInfo.environment["RAVENRY_MAC_OLD_DESK"] { return v != "1" }
        return !UserDefaults.standard.bool(forKey: "oldDesk")
    }()

    /// The Desk's own page is shown (not a project's, a page's, Talk, nor what it frames).
    var ndHere: Bool { DeskView.newDesk && scope == nil && page == nil && !talkShown && !framed }
    /// The sidebar is its icons (a small window).
    var ndRail: Bool { DeskView.newDesk && bounds.width > 1 && bounds.width < ND.small }
    var sideWNow: CGFloat { DeskView.newDesk ? (ndRail ? ND.rail : ND.side) : DeskView.sideW }
    var navXNow: CGFloat { DeskView.newDesk ? sideWNow + ND.pad : DeskView.navX }

    struct NDFrames { var x0: CGFloat, y0: CGFloat, left: CGFloat, xr: CGFloat, right: CGFloat }
    /// Where the middle and the right stand in a window this wide.
    func ndFrames(_ W: CGFloat) -> NDFrames {
        let side = sideHidden ? 0 : sideWNow, x0 = side + ND.pad
        let room = max(200, W - side - 2 * ND.pad - ND.gap)
        let right = ndRail ? max(340, (room * 0.405).rounded()) : min(480, max(360, (room / 3).rounded()))
        let left = min(960, room - right)
        return NDFrames(x0: x0, y0: DeskView.barH + (ndRail ? 16 : 24), left: left, xr: x0 + left + ND.gap, right: right)
    }

    /// The new Desk's frames, over what layout() gave.
    func ndPlace() {
        if ndFirstPlace() { return }
        let W = bounds.width, H = bounds.height, rail = ndRail
        // The sidebar: pages, projects, Settings at its foot.
        let inner = sideWNow - 25
        let ph = sidePages.frame.height
        sidePages.frame = NSRect(x: 12, y: DeskView.barH + 12, width: inner, height: ph)
        let footH: CGFloat = rail ? 68 : 32
        foot.frame = NSRect(x: 12, y: H - 12 - footH, width: inner, height: footH)
        nav.frame = NSRect(x: 12, y: sidePages.frame.maxY + (rail ? 4 : 16), width: inner, height: max(10, foot.frame.minY - 12 - sidePages.frame.maxY - (rail ? 4 : 16)))
        sideEdge.frame = NSRect(x: 12, y: nav.frame.minY - 1, width: inner, height: 1)
        sideFade.frame = NSRect(x: 12, y: nav.frame.maxY - 28, width: inner, height: 28)
        sideEdges()
        sidePages.subviews.first?.frame = sidePages.bounds
        if let was = nd.rail, was != rail { nd.rail = rail; DispatchQueue.main.async { [weak self] in guard let self else { return }; self.signature = ""; self.update(self.current) } }
        nd.rail = rail
        traceBar.isHidden = traceBar.isHidden || ndHere
        // The Desk's own stacks space themselves (ND.space); every other page's as they were.
        nav.stack.spacing = 0
        column.stack.spacing = ndHere ? 0 : 14
        column.sides(ndHere ? ND.out : 0, ndHere ? ND.out : 0)
        nd.wait.isHidden = !ndHere; nd.foot.isHidden = !(ndHere && detail != nil)
        nd.more.isHidden = true
        guard ndHere else { return }
        pinBar.isHidden = true
        let f = ndFrames(W), top = f.y0 - DeskView.barH
        column.stack.edgeInsets.top = top; nd.wait.stack.edgeInsets.top = top
        let all = H - DeskView.barH
        nd.wait.frame = NSRect(x: f.xr - ND.out, y: DeskView.barH, width: f.right + 2 * ND.out, height: all)
        column.isHidden = false
        guard let d = detail else {
            column.frame = NSRect(x: f.x0 - ND.out, y: DeskView.barH, width: f.left + 2 * ND.out, height: all)
            ndMorePlace()
            return
        }
        // A conversation open: the box stays over it, its card hugs what it holds, and the past list folded under it.
        column.frame = NSRect(x: f.x0 - ND.out, y: DeskView.barH, width: f.left + 2 * ND.out, height: top + 48 + 4)
        d.isHidden = false
        let y = f.y0 + 48 + 16
        // Low, with its question in it, the conversation takes the folded list's room: the question is seen whole.
        func asks(_ v: NSView) -> Bool { v is DeskCallsScroll || v.subviews.contains(where: asks) }
        let low = asks(d) && (H < 800 || d is NDTalkCard)
        let fh = low ? 0 : nd.foot.subviews.first.map { ceil($0.fittingSize.height) } ?? 0
        let most = max(200, H - y - fh - (fh > 0 ? 8 : 0) - 24)
        // Trace open under it takes the window's foot, as on every page.
        let room = traceA != nil ? max(160, min(most, (traceA?.frame.minY ?? H) - 18 - y)) : most
        d.frame = NSRect(x: f.x0, y: y, width: f.left, height: room)
        if d.superview === self {
            d.layoutSubtreeIfNeeded()
            if let t = d as? NDTalkCard {
                t.needsLayout = true
                t.layoutSubtreeIfNeeded()
                if t.natural > 0, t.natural < room { d.frame.size.height = max(120, ceil(t.natural)); t.needsLayout = true; t.layoutSubtreeIfNeeded() }
            }
            let c = [chat, nd.chat].compactMap { $0 }.first { $0.view.isDescendant(of: d) }
            if let c, !c.view.isHidden {
                // Never under the least a chat takes: its box at the foot would be cut.
                let slack = min(c.view.scroll.contentView.bounds.height - (c.view.scroll.documentView?.frame.height ?? 0), c.view.frame.height - DeskChatView.least)
                if slack > 1 { d.frame.size.height = max(180, room - floor(slack)) }
            } else if selected != nil || selectedCall != nil || (selectedSession != nil && c == nil) {
                let h = ceil(d.fittingSize.height)
                if h > 40, h < room { d.frame.size.height = h }
            }
        }
        nd.foot.frame = NSRect(x: f.x0, y: d.frame.maxY + (d is NDTalkCard ? 16 : 8), width: f.left, height: fh)
        nd.foot.subviews.first?.frame = nd.foot.bounds
        nd.foot.isHidden = traceA != nil || low
        ndMorePlace()
    }

    /// Everything of the new Desk's own its parts draw, for the Desk's signature.
    func ndSig(_ st: HubState) -> String {
        let n = nd
        return [n.open ?? "", n.note ?? "", n.aside.map { "\($0.chat)>\($0.key)" } ?? "", n.order.joined(separator: ","), "\(n.boxOpen)|\(n.boxProject ?? "")|\(n.boxNone)|\(n.pastOpen)|\(n.pastAll)|\(n.doneOpen)|\(n.moreProjects)|\(ndRail)",
                n.folders.map { "\($0.key)=\($0.value)" }.sorted().joined(separator: ","), n.past.sig, n.talks.sig, n.pastShown ?? "", n.going.map { "\($0.id)|\($0.key ?? "")" } ?? "",
                n.errors.map { "\($0.key)=\($0.value)" }.sorted().joined(separator: ","), "\(host?.phoneOpen() ?? false)|\(host?.machinesDot() == true)|\(Notices.shared.newCount)",
                "\(Int(When.now().timeIntervalSince1970 / 60))"].joined(separator: "\u{1}")
    }

    func ndAgain() { signature = ""; update(current) }

    // MARK: the top bar

    func ndTop(_ st: HubState) {
        let title = topTitle(st)
        let sig = "nd|\(title.0)|\(title.1 ?? "")"
        if let b = topBuilt, b.sig == sig, !DeskView.partsCheck, top.subviews.count > 1 { return }
        topBuilt = (sig, [:], [:])
        top.subviews.filter { !($0 is Box && $0.frame.height == 1) }.forEach { $0.removeFromSuperview() }
        let name = ND.fix(ND.strong(title.0))
        name.setAccessibilityRole(.staticText)
        let row = hstack([Icon("logo", "tx", size: 20), name, title.1.map { ND.fix(ND.small($0)) }], spacing: 12)
        top.addSubview(row)
        NSLayoutConstraint.activate([row.leadingAnchor.constraint(equalTo: top.leadingAnchor, constant: 103), row.centerYAnchor.constraint(equalTo: top.centerYAnchor, constant: -1)])
    }

    // MARK: what opens

    /// A card, a line, a row: the whole of it opens what it stands for: lighter under the pointer, a ring while it has
    /// the keyboard, Return opens it.
    func ndOpens(_ content: NSView, key: String, fill: String? = "sheet", ring: String? = "sheet-ring", radius: CGFloat = 14, insets: NSEdgeInsets, hover: String = "card", a11y: String, _ run: @escaping () -> Void) -> DeskPress {
        let p = DeskPress(fill: fill, ring: ring, radius: radius)
        p.translatesAutoresizingMaskIntoConstraints = false
        p.addSubview(content)
        content.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([content.leadingAnchor.constraint(equalTo: p.leadingAnchor, constant: insets.left), content.trailingAnchor.constraint(equalTo: p.trailingAnchor, constant: -insets.right),
                                     content.topAnchor.constraint(equalTo: p.topAnchor, constant: insets.top), content.bottomAnchor.constraint(equalTo: p.bottomAnchor, constant: -insets.bottom)])
        p.restFill = fill
        p.hoverFill = hover
        p.opens = true
        p.key = key
        p.onPress = run
        p.setAccessibilityElement(true)
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel(a11y)
        rows[key] = p
        return p
    }

    /// A line of one height that opens something.
    func ndLine(_ views: [NSView?], key: String, height: CGFloat, fill: String?, radius: CGFloat = 12, side: CGFloat = 16, spacing: CGFloat = 8, a11y: String, _ run: @escaping () -> Void) -> DeskPress {
        let p = ndOpens(hstack(views, spacing: spacing), key: key, fill: fill, radius: radius, insets: NSEdgeInsets(top: 0, left: side, bottom: 0, right: side), a11y: a11y, run)
        p.heightAnchor.constraint(equalToConstant: height).isActive = true
        return p
    }

    /// A place with nothing in it yet: what comes there.
    func ndEmpty(_ bold: String, _ rest: String, under: NSView? = nil) -> NSView {
        let s = NSMutableAttributedString(string: bold, attributes: [.font: NSFont.systemFont(ofSize: 14, weight: .semibold), .foregroundColor: Design.color("tx")])
        if !rest.isEmpty { s.append(NSAttributedString(string: " " + rest, attributes: [.font: NSFont.systemFont(ofSize: 14), .foregroundColor: Design.color("tx2")])) }
        let p = NSMutableParagraphStyle(); p.lineSpacing = 3
        s.addAttribute(.paragraphStyle, value: p, range: NSRange(location: 0, length: s.length))
        let l = label(s.string, NSFont.systemFont(ofSize: 14), "tx2", lines: 0)
        l.attributedStringValue = s
        l.setContentCompressionResistancePriority(.init(100), for: .horizontal)
        let v = NDDashed()
        let col = vstack([l, under], spacing: 14)
        v.addSubview(col)
        NSLayoutConstraint.activate([col.leadingAnchor.constraint(equalTo: v.leadingAnchor, constant: 17), col.trailingAnchor.constraint(equalTo: v.trailingAnchor, constant: -17),
                                     col.topAnchor.constraint(equalTo: v.topAnchor, constant: 19), col.bottomAnchor.constraint(equalTo: v.bottomAnchor, constant: -19)])
        return v
    }

    /// A section's name, its count beside it in grey.
    func ndHead(_ s: String, _ n: Int?, right: NSView? = nil) -> NSView {
        let h = hstack([ND.head(s), n.map { ND.head("\($0)", "tx2") }, spring(), right], spacing: 8)
        h.setAccessibilityElement(right == nil)
        h.setAccessibilityLabel(n.map { "\(s), \($0)" } ?? s)
        return h
    }

    /// A section folded to its name and its count; a press opens it in place.
    func ndFold(_ key: String, _ name: String, _ words: String, open: Bool, _ run: @escaping () -> Void) -> DeskPress {
        let p = ndLine([ND.fix(ND.strong(name)), ND.space12, yields(ND.small(words)), Icon(open ? "up" : "down", "tx2", size: 12)], key: key, height: 48, fill: nil, spacing: 4, a11y: "\(name), \(words)", run)
        p.setAccessibilityExpanded(open)
        return p
    }
}

extension ND {
    static var space12: NSView {
        let v = NSView()
        v.translatesAutoresizingMaskIntoConstraints = false
        v.widthAnchor.constraint(equalToConstant: 8).isActive = true
        return v
    }
}

/// A dashed place (A2: nothing waits yet, nothing done yet).
final class NDDashed: Flipped {
    init() { super.init(frame: .zero); translatesAutoresizingMaskIntoConstraints = false }
    required init?(coder: NSCoder) { fatalError() }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let p = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.75, dy: 0.75), xRadius: 14, yRadius: 14)
            p.lineWidth = 1
            p.setLineDash([4, 3], count: 2, phase: 0)
            Design.color("nd-dash").setStroke()
            p.stroke()
        }
    }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

/// The plan's steps, 4 high: done and under way in one shade, the rest in the ground's.
final class NDSteps: NSView {
    let n: Int, at: Int, calm: Bool
    init(_ n: Int, at: Int, calm: Bool) {
        self.n = n; self.at = at; self.calm = calm
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        heightAnchor.constraint(equalToConstant: 4).isActive = true
        setAccessibilityElement(false)
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override func draw(_ r: NSRect) {
        guard n > 0 else { return }
        let gap: CGFloat = n > 40 ? 1 : 4, w = (bounds.width - gap * CGFloat(n - 1)) / CGFloat(n)
        effectiveAppearance.performAsCurrentDrawingAppearance {
            for k in 0..<n {
                Design.color(k < at ? (calm ? "nd-done" : "work") : "card2").setFill()
                NSBezierPath(roundedRect: NSRect(x: CGFloat(k) * (w + gap), y: 0, width: max(1, w), height: 4), xRadius: 2, yRadius: 2).fill()
            }
        }
    }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
    override func hitTest(_ p: NSPoint) -> NSView? { nil }
}

/// A picture to pick (A8b): the picture whole on top, opened large by a press with what the agent recommends; its letter
/// and its name under it, pressed to answer.
final class NDPickTile: Flipped, DeskGridItem {
    let picture: CoverImage, row: DeskKeyRow
    init(picture: CoverImage, row: DeskKeyRow) {
        self.picture = picture; self.row = row
        super.init(frame: .zero)
        picture.wantsLayer = true
        picture.layer?.cornerRadius = 8
        picture.layer?.masksToBounds = true
        row.underPicture = true
        row.minHeight = 28
        for v in [picture, row] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = true; addSubview(v) }
    }
    required init?(coder: NSCoder) { fatalError() }
    private func pictureH(_ w: CGFloat) -> CGFloat { (w * 0.64).rounded() }
    func gridHeight(for w: CGFloat) -> CGFloat { pictureH(w) + 4 + row.rowHeight(for: w) }
    override func layout() {
        super.layout()
        let h = pictureH(bounds.width)
        picture.frame = NSRect(x: 0, y: 0, width: bounds.width, height: h)
        row.frame = NSRect(x: 0, y: h + 4, width: bounds.width, height: max(1, bounds.height - h - 4))
    }
}

/// "20 s ago", counting.
final class NDAgo: NSTextField {
    private let since: String
    private var timer: Timer?
    init(_ iso: String) {
        since = iso
        super.init(frame: .zero)
        isBordered = false; drawsBackground = false; isEditable = false; isSelectable = false
        DeskWaited.oneLine(self)
        font = NSFont.systemFont(ofSize: 12)
        textColor = Design.color("tx2")
        translatesAutoresizingMaskIntoConstraints = false
        setContentHuggingPriority(.required, for: .horizontal)
        setContentCompressionResistancePriority(.required, for: .horizontal)
        tick()
    }
    required init?(coder: NSCoder) { fatalError() }
    private func tick() { // Past a day, in days as everywhere else ("2 weeks ago", never "372 h ago").
        let old = When.date(since).map { When.now().timeIntervalSince($0) >= 86400 } ?? false
        let w = old ? ND.ago(since) : t("nd.agoSpan", ["span": DeskSince.words(since)]); if stringValue != w { stringValue = w } }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        timer?.invalidate(); timer = nil
        guard window != nil else { return }
        let tm = Timer(timeInterval: 1, repeats: true) { [weak self] _ in if !Typing.now { self?.tick() } }
        RunLoop.main.add(tm, forMode: .common)
        timer = tm
        tick()
    }
}
