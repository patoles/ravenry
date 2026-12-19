// Talk on the Mac (docs/TALK.md; the person's pick, picture A of the talk1
// round: "its own Desk page, the projects column kept on the left, the
// conversation in bubbles per sender with each reply's model, and Came out of
// this on the right (Decided, Became work, Still open, Who is on what)").
//
// The page reads state.talk (hub/server/talk.mjs) and posts the person's
// words, the model for the next reply, Stop, End talk and their word on each
// item. The lead runs on the hub; nothing here decides anything.

import AppKit

/// The models' colours (the picture A): Opus blue, Fable violet, Sonnet cyan; the others grey. Deeper in light.
enum TalkColor {
    static func dyn(_ dark: UInt32, _ light: UInt32, _ a: CGFloat = 1) -> NSColor {
        NSColor(name: nil) { ap in
            let v = ap.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? dark : light
            return NSColor(srgbRed: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: a)
        }
    }
    static let opus = dyn(0x0A84FF, 0x2F6FEB)
    static let fable = dyn(0x9D8CFF, 0x5E4BD8)
    static let sonnet = dyn(0x40C8E0, 0x1A8FA6)
    static let other = dyn(0x8E8E93, 0x6E6E73)
    static func of(_ family: String?) -> NSColor {
        switch family { case "opus": return opus; case "fable": return fable; case "sonnet": return sonnet; default: return other }
    }
    /// A token's colour at an alpha, following the appearance.
    static func tok(_ name: String, _ a: CGFloat) -> NSColor {
        NSColor(name: nil) { ap in
            var c = NSColor.gray
            ap.performAsCurrentDrawingAppearance { c = (Design.color(name).usingColorSpace(.sRGB) ?? .gray).withAlphaComponent(a) }
            return c
        }
    }
    static func alpha(_ c: NSColor, _ a: CGFloat) -> NSColor {
        NSColor(name: nil) { ap in
            var out = NSColor.gray
            ap.performAsCurrentDrawingAppearance { out = (c.usingColorSpace(.sRGB) ?? .gray).withAlphaComponent(a) }
            return out
        }
    }
}

/// A box whose ring is a raw colour (a reply's model).
final class TalkBox: Box {
    var rawRing: NSColor?
    override func updateLayer() {
        super.updateLayer()
        guard let l = layer, let r = rawRing else { return }
        effectiveAppearance.performAsCurrentDrawingAppearance { l.borderColor = r.cgColor; l.borderWidth = 1 }
    }
}

/// A dashed ring: a piece of work waiting for its project (the person's pick C).
final class TalkDashRing: NSView {
    init(_ side: CGFloat) {
        super.init(frame: NSRect(x: 0, y: 0, width: side, height: side))
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: side).isActive = true
        heightAnchor.constraint(equalToConstant: side).isActive = true
        setAccessibilityElement(false)
    }
    required init?(coder: NSCoder) { fatalError() }
    override func draw(_ r: NSRect) {
        let p = NSBezierPath(ovalIn: bounds.insetBy(dx: 1, dy: 1))
        p.lineWidth = 2
        p.setLineDash([3, 2.4], count: 2, phase: 0)
        Design.color("work").withAlphaComponent(0.85).setStroke()
        p.stroke()
    }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

/// The message box: a picture dropped on it goes with the words.
final class TalkDropBox: Box {
    var onDrop: (([URL]) -> Void)?
    static let kinds = ["png", "jpg", "jpeg", "gif", "webp", "heic"]
    func watch() { registerForDraggedTypes([.fileURL]) }
    private func urls(_ s: NSDraggingInfo) -> [URL] {
        (s.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []).filter { TalkDropBox.kinds.contains($0.pathExtension.lowercased()) }
    }
    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { urls(s).isEmpty ? [] : .copy }
    override func performDragOperation(_ s: NSDraggingInfo) -> Bool { let u = urls(s); if u.isEmpty { return false }; onDrop?(u); return true }
}

final class DeskTalkPage: Box {
    weak var desk: DeskView?
    private var hub: HubClient? { desk?.host?.hub }
    private let head = Box()
    private let rule = Box(fill: "sep")
    let thread = StackScroll(spacing: 16, insets: NSEdgeInsets(top: 4, left: 0, bottom: 8, right: 6))
    let side = StackScroll(spacing: 14, insets: NSEdgeInsets(top: 0, left: 0, bottom: 12, right: 4))
    private let composer = TalkDropBox(fill: "sheet", ring: "tx3", radius: 14)
    /// The message box (kept across a new state: what the person is typing stays).
    let field = DeskWrapField(t("talk.placeholder"))
    private let composerHead = Box()
    private let sendSlot = Box()
    private let picsRow = Box()
    /// Why his words were not sent, in words under the box (they stay in it); gone once he types.
    private let whyRow = Box()
    private(set) var sendError: String?
    /// For the self-test: buttons and rows by name, and what it did.
    var buttons: [String: RButton] = [:]
    var rows: [String: NSView] = [:]
    @Capped var log: [String] = []
    private(set) var talk: [String: Any] = [:]
    private var works: [HubWork] = []
    private var sig = ""
    private var builtW: CGFloat = 0
    private var builtH: CGFloat = 0
    /// For the self-test: how many times the whole thread was built.
    private(set) var threadBuilds = 0
    /// The self-test's "before" (never in use): the thread built again for each line the message box grows or loses, as
    /// 0.1.147 did, to measure both on one build.
    static var rebuildOnHeight = false
    private var shownCount = -1
    private var editing: String?
    private var editField: DeskWrapField?
    private var pictures: [URL] = []
    private var sending = false
    /// A piece of work that needs a new project (the person's pick C): its project's name as he changes it, one for the
    /// strip under the reply and its note; why Make the project was refused; the ones being made; the fields and folder
    /// lines drawn for each ("reply:<id>", "note:<id>", "past:<id>"), so a name typed in one reads the same in the other.
    private var npNames: [String: String] = [:]
    private var npRefused: [String: [String: Any]] = [:]
    private var npBusy: Set<String> = []
    private(set) var npFields: [String: DeskField] = [:]
    private var npDirs: [String: [NSTextField]] = [:]
    static let sideW: CGFloat = 380
    /// The side column's width as layout() sets it (narrower than sideW in a smaller window): wrapped lines measured at
    /// sideW were cut ("The work is recor...", 2026-12-13).
    private var sideWNow: CGFloat { bounds.width > 0 ? min(DeskTalkPage.sideW, max(300, bounds.width * 0.3)) : DeskTalkPage.sideW }
    static let gap: CGFloat = 32
    /// The head's subtitle gives up its room before End talk and the chip (750 and up), after the spring.
    static let subGives = NSLayoutConstraint.Priority(740)

    init() {
        super.init(fill: "win")
        for v in [head, rule, thread, side, composer] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = true; addSubview(v) }
        thread.hasVerticalScroller = true
        side.hasVerticalScroller = true
        composer.watch()
        composer.onDrop = { [weak self] urls in self?.add(pictures: urls) }
        field.font = Fonts.pt(14)
        field.onSubmit = { [weak self] v in self?.send(v) }
        // The box grows to its most lines (DeskWrapField.maxLines) and the page, laid out by frames, follows it.
        field.onHeight = { [weak self] in self?.needsLayout = true }
        field.onChange = { [weak self] _ in if self?.sendError != nil { self?.sendError = nil; self?.rebuild() } }
        field.setAccessibilityLabel(t("talk.placeholder"))
        let fieldBox = wellBox(field)
        let note = label(t("talk.workKeepsRunning"), Fonts.pt(12.5), "tx3")
        note.setContentCompressionResistancePriority(.init(200), for: .horizontal)
        let foot = hstack([mic(), note, spring(), sendSlot], spacing: 12)
        let inner = vstack([composerHead, picsRow, fieldBox, whyRow, foot], spacing: 12)
        inner.translatesAutoresizingMaskIntoConstraints = false
        composer.addSubview(inner)
        NSLayoutConstraint.activate([inner.leadingAnchor.constraint(equalTo: composer.leadingAnchor, constant: 14), inner.trailingAnchor.constraint(equalTo: composer.trailingAnchor, constant: -14),
                                     inner.topAnchor.constraint(equalTo: composer.topAnchor, constant: 14), inner.bottomAnchor.constraint(equalTo: composer.bottomAnchor, constant: -14)])
        setAccessibilityRole(.group)
        setAccessibilityLabel(t("talk.title"))
    }
    required init?(coder: NSCoder) { fatalError() }

    // MARK: the state

    private var open: Bool { talk["open"] as? Bool ?? false }
    private var lead: [String: Any] { talk["lead"] as? [String: Any] ?? [:] }
    private var leadName: String { lead["name"] as? String ?? "Opus" }
    private var leadFamily: String { lead["family"] as? String ?? "opus" }
    private var messages: [[String: Any]] { (talk["talk"] as? [String: Any])?["messages"] as? [[String: Any]] ?? [] }
    private var replying: Bool { (talk["talk"] as? [String: Any])?["replying"] as? Bool ?? false }
    private var items: [[String: Any]] { talk["items"] as? [[String: Any]] ?? [] }

    func update(_ st: HubState, force: Bool = false) {
        talk = st.raw["talk"] as? [String: Any] ?? [:]
        works = st.works
        let o: [String: Any] = ["t": talk, "w": works.filter { w in items.contains { (($0["work"] as? [String: Any])?["id"] as? String) == w.id } }.map(\.raw), "e": editing ?? "", "p": pictures.map(\.path), "s": sending, "x": sendError ?? ""]
        let s = (try? JSONSerialization.data(withJSONObject: o, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? UUID().uuidString
        guard force || s != sig else { return }
        sig = s
        build()
    }

    private func build() {
        let focus = npFocus()
        buttons = [:]; rows = [:]; npFields = [:]; npDirs = [:]
        buildHead()
        buildComposer()
        side.set(sideRows())
        buildThread()
        needsLayout = true
        npRefocus(focus)
    }

    override func layout() {
        super.layout()
        let W = bounds.width, H = bounds.height, right: CGFloat = 28
        let headH: CGFloat = 78
        head.frame = NSRect(x: 0, y: 0, width: W - right, height: headH)
        rule.frame = NSRect(x: 0, y: headH, width: W - right, height: 1)
        let sw = min(DeskTalkPage.sideW, max(300, W * 0.3))
        side.frame = NSRect(x: W - right - sw, y: headH + 22, width: sw, height: max(10, H - headH - 22 - 12))
        let cw = max(300, W - right - sw - DeskTalkPage.gap)
        composer.frame = NSRect(x: 0, y: 0, width: cw, height: 10)
        composer.layoutSubtreeIfNeeded()
        let ch = composer.fittingSize.height
        composer.frame = NSRect(x: 0, y: H - 28 - ch, width: cw, height: ch)
        let foot = thread.atFoot
        thread.frame = NSRect(x: 0, y: headH + 22, width: cw, height: max(10, composer.frame.minY - 18 - (headH + 22)))
        if abs(cw - builtW) > 1 || (DeskTalkPage.rebuildOnHeight && abs(thread.frame.height - builtH) > 1) { builtW = cw; builtH = thread.frame.height; buildThread() }
        else if abs(thread.frame.height - builtH) > 1 {
            // Only its height changed (the message box a line taller or shorter, the window): the thread moves, footed, and
            // stays at its foot when it was read there; nothing is built again (2026-12-13: "in Talk mode going to the next
            // line (making the chat box taller) is laggy": each line built every message of the thread again).
            builtH = thread.frame.height
            if foot { thread.toFoot() }
        }
    }

    // MARK: the head

    private func buildHead() {
        head.subviews.forEach { $0.removeFromSuperview() }
        var sub: [String] = []
        // Work waiting for its new project is not made yet: "Not tied to any work yet" until Make the project.
        let made = items.filter { $0["kind"] as? String == "work" && $0["work"] is [String: Any] && !($0["struck"] as? Bool ?? false) }.count
        if open {
            sub.append(made == 0 ? t("talk.notTied") : t(made == 1 ? "talk.madeOne" : "talk.madeN", ["n": "\(made)"]))
            if let at = (talk["talk"] as? [String: Any])?["startedAt"] as? String { sub.append(t("talk.started", ["time": DeskTalkPage.hm(at)])) }
        } else { sub.append(t("talk.nothingOpen")) }
        // Each line at its own width, the column as wide as the longer one. The subtitle whole whenever the head has room;
        // with none it is cut at the head's real end, after the spring and before End talk and the chip.
        // Never a column whose own hugging is required: that ties every line's trailing edge to the column's, so "Talk"
        // and its subtitle had to be as wide as each other while each held its own width. No layout satisfies that, and
        // which constraint AppKit gave up followed the order of the passes: some runs gave up the subtitle's and the column
        // hugged "Talk" (the packaged twin's talk_head_subtitle_whole, "Mad...", 42 of 231 points).
        let subLine = label(sub.joined(separator: " \u{00B7} "), Fonts.pt(13.5), "tx2")
        subLine.setContentHuggingPriority(.required, for: .horizontal)
        subLine.setContentCompressionResistancePriority(DeskTalkPage.subGives, for: .horizontal)
        subLine.toolTip = subLine.stringValue
        let titleLine = fixedLabel(t("talk.title"), Fonts.pt(20, .bold), "tx")
        let title = NSStackView(views: [titleLine, subLine])
        title.orientation = .vertical
        title.alignment = .leading
        title.spacing = 2
        title.translatesAutoresizingMaskIntoConstraints = false
        for v in title.arrangedSubviews { v.translatesAutoresizingMaskIntoConstraints = false }
        rows["head:title"] = titleLine
        rows["head:sub"] = subLine
        var trail: [NSView?] = []
        if open {
            let end = DK.button(t("talk.endTalk"), .normal, big: false) { [weak self] in self?.endTalk() }
            end.toolTip = t("talk.endTip")
            buttons["end"] = end
            trail.append(end)
        }
        trail.append(chip())
        let h = hstack([title, spring()] + trail, spacing: 18)
        h.translatesAutoresizingMaskIntoConstraints = false
        // Narrower than "Talk" and its buttons (the page before its first layout, 0 wide) the row runs past the head's end
        // instead of asking AppKit for a layout it cannot make.
        h.setClippingResistancePriority(.init(900), for: .horizontal)
        rows["head"] = head
        head.addSubview(h)
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: head.leadingAnchor), h.trailingAnchor.constraint(equalTo: head.trailingAnchor), h.topAnchor.constraint(equalTo: head.topAnchor, constant: 22)])
    }

    /// "Talking with Fable 5.2": a menu of the assistants on this Mac and their models.
    private func chip() -> NSView {
        let words = NSMutableAttributedString(string: t("talk.chipTalkingWith") + " ", attributes: [.font: Fonts.pt(13), .foregroundColor: Design.color("tx2")])
        words.append(NSAttributedString(string: leadName, attributes: [.font: Fonts.pt(13, .semibold), .foregroundColor: Design.color("tx")]))
        let l = label("", Fonts.pt(13)); l.attributedStringValue = words
        l.setContentCompressionResistancePriority(.required, for: .horizontal)
        let pill = DK.pill([DeskTalkPage.dot(TalkColor.of(leadFamily), 9), l, Icon("down", "tx2", size: 12)], fill: "card", ring: "sep")
        let press = DeskPress(radius: 17)
        press.addSubview(pill)
        pill.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([pill.leadingAnchor.constraint(equalTo: press.leadingAnchor), pill.trailingAnchor.constraint(equalTo: press.trailingAnchor), pill.topAnchor.constraint(equalTo: press.topAnchor), pill.bottomAnchor.constraint(equalTo: press.bottomAnchor)])
        press.onPress = { [weak self, weak press] in
            guard let self, let press else { return }
            self.modelMenu().popUp(positioning: nil, at: NSPoint(x: 0, y: press.bounds.height + 4), in: press)
        }
        press.setAccessibilityRole(.popUpButton)
        press.setAccessibilityLabel("\(t("talk.chipTalkingWith")) \(leadName)")
        rows["chip"] = press
        return press
    }

    /// Each assistant (one not on this Mac greyed), then its models, the one answering next ticked.
    func modelMenu() -> NSMenu {
        let m = NSMenu()
        m.autoenablesItems = false
        let cur = lead["assistant"] as? String ?? "claude", curModel = lead["model"] as? String
        for (n, a) in (talk["assistants"] as? [[String: Any]] ?? []).enumerated() {
            let id = a["id"] as? String ?? "", installed = a["installed"] as? Bool ?? false
            if n > 0 { m.addItem(.separator()) }
            let h = NSMenuItem(title: (a["name"] as? String ?? id) + (installed ? "" : " (\(t("talk.notInstalled")))"), action: nil, keyEquivalent: "")
            h.isEnabled = false
            m.addItem(h)
            guard installed else { continue }
            for md in a["models"] as? [[String: Any]] ?? [] {
                let mid = md["id"] as? String
                let it = MenuAction.item("   " + (md["name"] as? String ?? mid ?? "")) { [weak self] in self?.pick(assistant: id, model: mid) }
                it.state = id == cur && mid == curModel ? .on : .off
                m.addItem(it)
            }
        }
        return m
    }

    func pick(assistant: String, model: String?) {
        log.append("model \(assistant) \(model ?? "default")")
        hub?.post("/api/talk/model", ["assistant": assistant, "model": model as Any? ?? NSNull()]) { [weak self] code, j in
            guard let self else { return }
            if code != 200 { Board.lastFront?.failed(j["error"] as? String ?? "\(code)", at: self) } else { self.log.append("model set") }
        }
    }

    // MARK: the thread

    private func buildThread() {
        // The thread alone is built again when its width changes: a project's name being typed under a reply keeps the keyboard.
        let focus = npFocus()
        for k in npFields.keys where !k.hasPrefix("note:") { npFields[k] = nil }
        defer { npRefocus(focus) }
        threadBuilds += 1
        let w = max(300, builtW > 0 ? builtW : thread.bounds.width) - 10
        var out: [NSView] = []
        if !open { out = emptyRows(w) } else {
            for m in messages {
                switch m["kind"] as? String ?? "" {
                case "you": out.append(youRow(m, w))
                case "switch": out.append(divider(m))
                default: out.append(replyRow(m, w))
                }
            }
        }
        // The thread at the foot of its column, however short (the newest by the message box): room above it, by
        // constraints, so a change of the column's height never builds it again.
        thread.footed = open
        thread.set(out)
        // The newest by the message box: at the foot when a message came, as a chat does.
        let n = messages.count + (messages.last?["text"] as? String ?? "").count
        if n != shownCount || replying {
            shownCount = n
            thread.toFoot()
        }
    }

    /// Whether a reply's text has a code block (it takes the column's width, its Copy at its right).
    static func hasCodeBlock(_ st: NSAttributedString) -> Bool {
        var found = false
        st.enumerateAttribute(CodeCopy.blockKey, in: NSRange(location: 0, length: st.length)) { v, _, stop in if v != nil { found = true; stop.pointee = true } }
        return found
    }

    private func para(_ s: String, _ size: CGFloat, _ color: String, maxW: CGFloat, _ wgt: NSFont.Weight = .regular) -> NSTextField {
        let l = label(s, Fonts.pt(size, wgt), color, lines: 0)
        l.preferredMaxLayoutWidth = maxW
        l.isSelectable = true
        l.setContentCompressionResistancePriority(.required, for: .vertical)
        l.setContentHuggingPriority(.defaultHigh, for: .horizontal)
        l.widthAnchor.constraint(lessThanOrEqualToConstant: maxW).isActive = true
        return l
    }

    private func youRow(_ m: [String: Any], _ w: CGFloat) -> NSView {
        let maxW = min(w * 0.8, 640)
        var parts: [NSView?] = [para(m["text"] as? String ?? "", 13.5, "tx", maxW: maxW - 26)]
        for p in m["pictures"] as? [String] ?? [] { parts.append(fixedLabel(t("talk.pictureN", ["name": p]), Fonts.pt(12), "tx2")) }
        let s = vstack(parts, spacing: 4)
        s.alignment = .trailing
        for v in s.arrangedSubviews { s.constraints.filter { $0.firstItem === v && $0.firstAttribute == .width && $0.secondItem === s }.forEach { $0.isActive = false } }
        let b = boxed(s, fill: nil, radius: 14, insets: NSEdgeInsets(top: 9, left: 13, bottom: 10, right: 13))
        b.rawFill = TalkColor.tok("you", 0.17)
        b.setContentHuggingPriority(.required, for: .horizontal)
        rows["you:\(m["id"] as? String ?? "")"] = b
        return hstack([spring(), b], spacing: 0)
    }

    private func replyRow(_ m: [String: Any], _ w: CGFloat) -> NSView {
        let model = m["model"] as? [String: Any] ?? [:]
        let fam = model["family"] as? String
        let c = TalkColor.of(fam)
        let name = model["name"] as? String ?? leadName
        var head: [NSView?] = [DeskTalkPage.dot(c, 8), fixedLabel(name, Fonts.pt(12, .semibold), "tx2")]
        if let n = m["note"] as? String { head.append(fixedLabel(n, Fonts.pt(12), "tx3")) }
        let partial = m["partial"] as? Bool ?? false
        if !partial, let at = m["at"] as? String { head.append(fixedLabel(DeskTalkPage.hm(at), Fonts.pt(12), "tx3")) }
        var items: [NSView?] = [hstack(head, spacing: 7)]
        let text = m["text"] as? String ?? ""
        let maxW = min(w - 24, 860)
        if !text.isEmpty || partial {
            // A reply is Markdown, drawn as the chat's (DocView): its code blocks and code with their Copy (CodeCopy.swift),
            // as the phone's Talk draws it (talk-view.js md); the box as wide as its words, up to the column.
            let words: NSView
            if text.isEmpty { words = para(t("talk.thinking"), 13.5, "tx3", maxW: maxW - 28) } else {
                let d = DocView(text, dir: NSHomeDirectory(), canTick: false, size: 13.5, outline: false)
                let natural = d.text.textStorage?.boundingRect(with: NSSize(width: maxW - 28, height: .greatestFiniteMagnitude), options: [.usesLineFragmentOrigin, .usesFontLeading]).width ?? (maxW - 28)
                let hasBlock = d.text.textStorage.map { DeskTalkPage.hasCodeBlock($0) } ?? false
                d.widthAnchor.constraint(equalToConstant: hasBlock ? maxW - 28 : min(maxW - 28, max(24, ceil(natural) + 1))).isActive = true
                d.setAccessibilityElement(true)
                d.setAccessibilityLabel(d.text.string)
                words = d
            }
            let b = TalkBox(radius: 14)
            b.rawFill = TalkColor.alpha(c, 0.13)
            b.rawRing = TalkColor.alpha(c, 0.5)
            b.translatesAutoresizingMaskIntoConstraints = false
            words.translatesAutoresizingMaskIntoConstraints = false
            b.addSubview(words)
            NSLayoutConstraint.activate([words.leadingAnchor.constraint(equalTo: b.leadingAnchor, constant: 14), words.trailingAnchor.constraint(equalTo: b.trailingAnchor, constant: -14),
                                         words.topAnchor.constraint(equalTo: b.topAnchor, constant: 10), words.bottomAnchor.constraint(equalTo: b.bottomAnchor, constant: -11)])
            b.setContentHuggingPriority(.required, for: .horizontal)
            rows["reply:\(m["id"] as? String ?? "")"] = b
            items.append(b)
        }
        if let e = m["error"] as? String { items.append(fixedLabel(e, Fonts.pt(12.5), text.isEmpty ? "you" : "tx3")) }
        // A piece of work for a new project: its strip under the reply (the name, Make the project, the folder). One strip
        // per new project, however many pieces of work wait for it, under the reply its first one came from.
        let rid = m["id"] as? String ?? ""
        var drawn: Set<String> = []
        for i in self.items where (i["from"] as? [String: Any])?["reply"] as? String == rid && i["kind"] as? String == "work" && i["newProject"] is [String: Any] && !(i["struck"] as? Bool ?? false) {
            let g = DeskTalkPage.npGroup(self.items, i)
            guard let first = g.first, (first["from"] as? [String: Any])?["reply"] as? String == rid, let fid = first["id"] as? String, !drawn.contains(fid) else { continue }
            drawn.insert(fid)
            items.append(npStrip(g, key: "reply", width: min(maxW, 660)))
        }
        let s = vstack(items, spacing: 6)
        for v in s.arrangedSubviews { s.constraints.filter { $0.firstItem === v && $0.firstAttribute == .width && $0.secondItem === s }.forEach { $0.isActive = false } }
        return s
    }

    private func divider(_ m: [String: Any]) -> NSView {
        let l = Box(fill: "sep"), r = Box(fill: "sep")
        for b in [l, r] { b.translatesAutoresizingMaskIntoConstraints = false; b.heightAnchor.constraint(equalToConstant: 1).isActive = true }
        let to = m["to"] as? [String: Any] ?? [:]
        let a = NSMutableAttributedString(string: t("talk.youSwitchedTo") + " ", attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")])
        a.append(NSAttributedString(string: to["name"] as? String ?? "", attributes: [.font: Fonts.pt(12.5, .semibold), .foregroundColor: Design.color("tx")]))
        if let at = m["at"] as? String { a.append(NSAttributedString(string: " \u{00B7} \(DeskTalkPage.hm(at))", attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")])) }
        let words = label("", Fonts.pt(12.5)); words.attributedStringValue = a
        words.setContentCompressionResistancePriority(.required, for: .horizontal)
        let h = hstack([l, DeskTalkPage.dot(TalkColor.of(to["family"] as? String), 7), words, r], spacing: 10)
        l.widthAnchor.constraint(equalTo: r.widthAnchor).isActive = true
        rows["switch:\(m["id"] as? String ?? "")"] = h
        return h
    }

    /// No talk open: how to start one, and what came out of the past talks.
    private func emptyRows(_ w: CGFloat) -> [NSView] {
        var out: [NSView] = [para(t("talk.emptyIntro"), 14, "tx2", maxW: min(w, 620))]
        let past = talk["past"] as? [[String: Any]] ?? []
        if !past.isEmpty {
            out.append(DK.caps(t("talk.pastTitle"), "tx2"))
            for p in past.prefix(12) {
                var lines: [NSView?] = [fixedLabel(DeskTalkPage.day(p["startedAt"] as? String), Fonts.pt(12.5, .semibold), "tx2")]
                let pitems = p["items"] as? [[String: Any]] ?? []
                for (i, group) in DeskTalkPage.npEntries(pitems) {
                    let k = i["kind"] as? String ?? ""
                    let tag = fixedLabel(DeskTalkPage.word(k), Fonts.pt(12, .semibold), DeskTalkPage.tone(k))
                    tag.widthAnchor.constraint(equalToConstant: 92).isActive = true
                    // Its words whole, wrapped; "Saved as a decision" under them.
                    // A piece of work: its project first, the headline, as on every Desk line.
                    let project = (i["work"] as? [String: Any])?["projectName"] as? String
                    let words = vstack([project.map { fixedLabel($0, Fonts.pt(13.5, .bold), "tx") }, struckLabel(i, 13.5, maxW: min(w, 760) - 120), i["saved"] is [String: Any] ? fixedLabel("\u{2713} " + t("talk.savedAsDecision"), Fonts.pt(12), "ok") : nil], spacing: 3)
                    for v in words.arrangedSubviews { words.constraints.filter { $0.firstItem === v && $0.firstAttribute == .width && $0.secondItem === words }.forEach { $0.isActive = false } }
                    let h = hstack([tag, words, spring()], spacing: 10)
                    h.alignment = .firstBaseline
                    lines.append(h)
                    // Still waiting for its project after End talk dropped the thread: the same strip, here.
                    if DeskTalkPage.waits(i) && !(i["struck"] as? Bool ?? false) { lines.append(hstack([npStrip(group, key: "past", width: min(w, 760) - 30)], spacing: 0, insets: NSEdgeInsets(top: 0, left: 102, bottom: 0, right: 0))) }
                }
                let card = DK.card(lines, spacing: 8, fill: "sheet", ring: "sheet-ring", radius: 12, pad: 14)
                rows["past:\(p["talk"] as? String ?? "")"] = card
                out.append(card)
            }
        }
        return out
    }

    private func struckLabel(_ i: [String: Any], _ size: CGFloat, maxW: CGFloat) -> NSTextField {
        let struck = i["struck"] as? Bool ?? false
        let l = para(i["text"] as? String ?? "", size, struck ? "tx3" : "tx", maxW: maxW)
        if struck { l.attributedStringValue = NSAttributedString(string: l.stringValue, attributes: [.font: Fonts.pt(size), .foregroundColor: Design.color("tx3"), .strikethroughStyle: NSUnderlineStyle.single.rawValue]) }
        return l
    }

    // MARK: the message box

    private func buildComposer() {
        composerHead.subviews.forEach { $0.removeFromSuperview() }
        let a = NSMutableAttributedString(string: t(replying ? "talk.answering" : "talk.answersNext", ["model": leadName]), attributes: [.font: Fonts.pt(12.5, .semibold), .foregroundColor: Design.color("tx")])
        a.append(NSAttributedString(string: " \u{00B7} " + t("talk.switchAnyTime"), attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")]))
        let l = label("", Fonts.pt(12.5)); l.attributedStringValue = a
        l.setContentCompressionResistancePriority(.init(200), for: .horizontal)
        let h = hstack([replying ? DK.live(7) : DeskTalkPage.dot(TalkColor.of(leadFamily), 8), l], spacing: 8)
        DeskTalkPage.pin(h, in: composerHead)
        rows["composerHead"] = l
        picsRow.subviews.forEach { $0.removeFromSuperview() }
        picsRow.isHidden = pictures.isEmpty
        if !pictures.isEmpty {
            var chips: [NSView?] = pictures.map { u in DK.pill([fixedLabel(t("talk.pictureN", ["name": u.lastPathComponent]), Fonts.pt(12), "tx2")], fill: "card", ring: "sep") }
            chips.append(DK.button(t("talk.cancel"), .link, big: false) { [weak self] in self?.pictures = []; self?.rebuild() })
            DeskTalkPage.pin(hstack(chips + [spring()], spacing: 8), in: picsRow)
        }
        whyRow.subviews.forEach { $0.removeFromSuperview() }
        whyRow.isHidden = sendError == nil
        if let why = sendError {
            // As a nudge under a Desk box is drawn (DeskNotices placeNotices).
            let l = label(t("talk.notSent", ["why": why]), Fonts.pt(12.5, .medium), "bad", lines: 3)
            l.setAccessibilityLabel(l.stringValue)
            DeskTalkPage.pin(hstack([Icon("warn", "bad", size: 13), l, spring()], spacing: 6, insets: NSEdgeInsets(top: 0, left: 4, bottom: 0, right: 4)), in: whyRow)
            rows["notSent"] = l
        }
        sendSlot.subviews.forEach { $0.removeFromSuperview() }
        let b = replying ? DK.button(t("talk.stop"), .normal) { [weak self] in self?.stop() } : DK.button(t("talk.send"), .primary) { [weak self] in self?.send(self?.field.stringValue ?? "") }
        b.widthAnchor.constraint(greaterThanOrEqualToConstant: 76).isActive = true
        b.isEnabled = !sending
        buttons[replying ? "stop" : "send"] = b
        DeskTalkPage.pin(b, in: sendSlot)
        sendSlot.setContentHuggingPriority(.required, for: .horizontal)
    }

    private func mic() -> NSView {
        let iv = NSImageView()
        iv.image = NSImage(systemSymbolName: "mic", accessibilityDescription: t("talk.micTip"))?.withSymbolConfiguration(.init(pointSize: 15, weight: .regular))
        iv.contentTintColor = Design.color("tx")
        let inner = boxed(iv, fill: "btn", radius: 19, insets: NSEdgeInsets(top: 9, left: 11, bottom: 9, right: 11))
        let p = DeskPress(radius: 19)
        DeskTalkPage.pin(inner, in: p)
        p.widthAnchor.constraint(equalToConstant: 38).isActive = true
        p.heightAnchor.constraint(equalToConstant: 38).isActive = true
        p.toolTip = t("talk.micTip")
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel(t("talk.micTip"))
        // macOS's own dictation, into the message box.
        p.onPress = { [weak self] in
            guard let self, let w = self.window else { return }
            w.makeFirstResponder(self.field)
            NSApp.sendAction(Selector(("startDictation:")), to: nil, from: self)
        }
        return p
    }

    private func rebuild() { sig = ""; if let st = desk?.current { update(st, force: true) } }

    func add(pictures urls: [URL]) {
        pictures = Array((pictures + urls).prefix(6))
        log.append("pictures \(pictures.count)")
        rebuild()
    }

    /// The person's words to the lead (Return, or Send).
    func send(_ text: String) {
        let v = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard (!v.isEmpty || !pictures.isEmpty), !sending, let hub else { return }
        if replying { Board.lastFront?.nudge(t("talk.waitForReply"), field: field, at: self); return }
        sending = true
        sendError = nil
        log.append("say \(v.prefix(40))")
        var body: [String: Any] = ["text": v]
        if !pictures.isEmpty { body["pictures"] = pictures.map(\.path) }
        hub.post("/api/talk/say", body) { [weak self] code, j in
            guard let self else { return }
            self.sending = false
            if code == 200 {
                self.field.stringValue = ""
                self.field.invalidateIntrinsicContentSize()
                self.pictures = []
                self.log.append("said")
                if let tk = j["talk"] as? [String: Any], let st = self.desk?.current { self.talk = tk; self.works = st.works }
            } else {
                // Not sent: his words stay in the box, and why is said under it (a band of the old board's was
                // drawn nowhere here, 2026-12-04).
                self.sendError = (j["error"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? t("talk.notSentCode", ["code": "\(code)"])
                self.log.append("say refused \(code)")
            }
            self.rebuild()
        }
        rebuild()
    }

    func stop() {
        log.append("stop")
        hub?.post("/api/talk/stop", [:]) { _, _ in }
    }

    func endTalk() {
        log.append("end")
        hub?.post("/api/talk/end", [:]) { [weak self] code, j in
            guard let self else { return }
            if code == 200 { self.log.append("ended"); self.desk?.said(t("talk.endedToast")) } else { Board.lastFront?.failed(j["error"] as? String ?? "\(code)", at: self) }
        }
    }

    // MARK: what came out

    private func sideRows() -> [NSView] {
        // With no talk open, nothing came out yet: only Who is on what (the past talks' outcomes are in the thread's place).
        var out: [NSView] = open ? [vstack([fixedLabel(t("talk.cameOut"), Fonts.pt(17, .bold), "tx"), DK.text(t("talk.cameOutSub"), 12.5, "tx2")], spacing: 4)] : []
        let kinds = ["decided", "work", "open"]
        if open && items.isEmpty { out.append(DK.text(t("talk.nothingYet"), 13, "tx3")) }
        // Work waiting for its new project: its own card first, "Became work · needs a new project", ringed in the work's blue.
        let waiting = items.filter { DeskTalkPage.waits($0) }
        if !waiting.isEmpty {
            var parts: [NSView?] = [DK.caps("\(t("talk.becameWork")) \u{00B7} \(t("talk.npNeeds"))", "work")]
            // One line per new project, however many pieces of work wait for it.
            for (n, e) in DeskTalkPage.npEntries(waiting).enumerated() {
                if n > 0 { let s = Box(fill: "sep"); s.heightAnchor.constraint(equalToConstant: 1).isActive = true; parts.append(s) }
                parts += itemViews(e.0, group: e.1)
            }
            let card = DK.card(parts, spacing: 10, fill: "sheet", ring: "work", radius: 14, pad: 16)
            rows["card:newProject"] = card
            out.append(card)
        }
        for k in kinds {
            let its = items.filter { $0["kind"] as? String == k && !DeskTalkPage.waits($0) }
            if its.isEmpty { continue }
            var parts: [NSView?] = [DK.caps("\(DeskTalkPage.word(k)) \u{00B7} \(its.filter { !($0["struck"] as? Bool ?? false) }.count)", DeskTalkPage.tone(k))]
            for (n, i) in its.enumerated() {
                if n > 0 { let s = Box(fill: "sep"); s.heightAnchor.constraint(equalToConstant: 1).isActive = true; parts.append(s) }
                parts += itemViews(i)
            }
            // A project just made for one of its pieces of work, nobody started yet: the card ringed in green.
            let fresh = k == "work" && its.contains { i in !(i["struck"] as? Bool ?? false) && ((i["newProject"] as? [String: Any])?["made"] is [String: Any]) && notStarted(i) }
            let card = DK.card(parts, spacing: 10, fill: k == "open" ? "you-t" : "sheet", ring: k == "open" ? nil : fresh ? "ok" : "sheet-ring", radius: 14, pad: 16)
            rows["card:\(k)"] = card
            out.append(card)
        }
        out.append(whoCard())
        return out
    }

    private func itemViews(_ i: [String: Any], group: [[String: Any]] = []) -> [NSView?] {
        let id = i["id"] as? String ?? "", k = i["kind"] as? String ?? ""
        let grp = group.isEmpty ? [i] : group
        let struck = i["struck"] as? Bool ?? false
        var v: [NSView?] = []
        if editing == id {
            // Its own words, never the message box's ("Say anything, or drop a picture"): an item left open for editing read
            // as a second message box, and words meant for the lead went into it (2026-12-08, the release's flowcheck).
            let f = DeskWrapField(t("talk.editPlaceholder"), value: i["text"] as? String ?? "")
            f.setAccessibilityLabel(t("talk.edit"))
            // An item is one line (the phone's edit joins its lines too): Return saves it.
            f.keepsLines = false
            f.font = Fonts.pt(14)
            f.onSubmit = { [weak self] s in self?.itemAct(id, "edit", text: s) }
            editField = f
            let box = wellBox(f)
            let save = DK.button(t("talk.save"), .primary, big: false) { [weak self, weak f] in self?.itemAct(id, "edit", text: f?.stringValue ?? "") }
            let cancel = DK.button(t("talk.cancel"), .normal, big: false) { [weak self] in self?.editing = nil; self?.rebuild() }
            buttons["editSave:\(id)"] = save
            v.append(box)
            v.append(hstack([save, cancel, spring()], spacing: 8))
            DispatchQueue.main.async { [weak self, weak f] in if let f { self?.window?.makeFirstResponder(f) } }
            return v
        }
        let np0 = i["newProject"] as? [String: Any] ?? [:]
        if DeskTalkPage.waits(i) && grp.count > 1 {
            // Several pieces of work for one new project: one note, each one's title on its own line (as a note's words),
            // then the one name, folder and Make the project.
            func strike(_ l: NSTextField, _ s: String, _ f: NSFont) { if struck { l.attributedStringValue = NSAttributedString(string: s, attributes: [.font: f, .foregroundColor: Design.color("tx3"), .strikethroughStyle: NSUnderlineStyle.single.rawValue]) } }
            let head = t("talk.npWorksN", ["n": "\(grp.count)"])
            let tl = label(head, Fonts.pt(14.5, .bold), struck ? "tx3" : "tx")
            strike(tl, head, Fonts.pt(14.5, .bold))
            v.append(hstack([TalkDashRing(14), tl, spring()], spacing: 9))
            // Each on its own row, as the one piece of work's words are (one stack of them sized the second to the first).
            for (n, x) in grp.enumerated() {
                let np = x["newProject"] as? [String: Any] ?? [:]
                let s = np["title"] as? String ?? np["name"] as? String ?? x["text"] as? String ?? ""
                let l = para(s, 12.5, "tx2", maxW: sideWNow - 70)
                strike(l, s, Fonts.pt(12.5))
                rows["npTitle:\(id):\(n)"] = l
                v.append(hstack([l], spacing: 0, insets: NSEdgeInsets(top: 0, left: 23, bottom: 0, right: 0)))
            }
            if !struck { v += npNoteViews(grp) }
        } else if k == "work", !(i["work"] is [String: Any]), let j = np0["joins"] as? [String: Any] {
            // Left waiting beside its group's made project (a talk from 0.1.147 and earlier): it joins that project in one press.
            let pname = j["projectName"] as? String ?? "", pid = j["project"] as? String ?? ""
            let title = np0["title"] as? String ?? np0["name"] as? String ?? ""
            v.append(DK.leadRow(DeskTalkPage.dot(TalkColor.other, 8), project: pname, title: struck ? "" : title, rest: [spring()], titleInset: 18))
            if struck { v.append(struckLabel(i, 13, maxW: DeskTalkPage.sideW - 40)) } else {
                v.append(hstack([fixedLabel(t("talk.npNotRecordedYet"), Fonts.pt(12.5), "tx2"), spring()], spacing: 0))
                let b = DK.button(t("talk.npRecordInIt", ["project": pname]), .normal, big: false) { [weak self] in self?.make(id, into: pid) }
                b.isEnabled = !npBusy.contains(id)
                buttons["npJoin:\(id)"] = b
                v.append(hstack([b, spring()], spacing: 0))
            }
        } else if DeskTalkPage.waits(i) {
            // Written, waiting for the project he makes: its title, a first line of his words, then its name, the folder
            // and Make the project, as under the reply.
            let np = i["newProject"] as? [String: Any] ?? [:]
            let title = np["title"] as? String ?? np["name"] as? String ?? ""
            let tl = label(title, Fonts.pt(14.5, .bold), struck ? "tx3" : "tx")
            if struck { tl.attributedStringValue = NSAttributedString(string: title, attributes: [.font: Fonts.pt(14.5, .bold), .foregroundColor: Design.color("tx3"), .strikethroughStyle: NSUnderlineStyle.single.rawValue]) }
            v.append(hstack([TalkDashRing(14), tl, spring()], spacing: 9))
            if struck { v.append(struckLabel(i, 13, maxW: DeskTalkPage.sideW - 40)) } else {
                let first = para(i["text"] as? String ?? "", 12.5, "tx2", maxW: DeskTalkPage.sideW - 70)
                v.append(hstack([first], spacing: 0, insets: NSEdgeInsets(top: 0, left: 23, bottom: 0, right: 0)))
                v += npNoteViews([i])
            }
        } else if k == "work", let wk = i["work"] as? [String: Any] {
            let w = works.first { $0.id == wk["id"] as? String }
            // A project made in this talk by the name typed (a talk from 0.1.147 listed it by its folder's name).
            let project = ((np0["made"] as? [String: Any])?["name"] as? String) ?? (wk["projectName"] as? String ?? ""), title = wk["title"] as? String ?? ""
            let working = w?.working ?? false
            v.append(DK.leadRow(working ? DK.live(8) : DeskTalkPage.dot(TalkColor.other, 8), project: project, title: struck ? "" : title, rest: [spring()], titleInset: working ? 26 : 18))
            // Its project made in this talk: said once for the group, on its first piece of work nobody started.
            if !struck, notStarted(i), let np = i["newProject"] as? [String: Any], np["made"] is [String: Any] || np["into"] is [String: Any] {
                let g = DeskTalkPage.npGroup(items, i)
                let first = g.first { $0["work"] is [String: Any] && notStarted($0) }
                if first == nil || first?["id"] as? String == id { v.append(npDoneLine(i, note: true, n: max(1, g.filter { $0["work"] is [String: Any] }.count))) }
            }
            if struck { v.append(struckLabel(i, 13, maxW: DeskTalkPage.sideW - 40)) }
            let notStarted = wk["started"] == nil && (w?.raw["fromTalk"] as? Bool ?? true)
            if let w, !notStarted, let m = (w.raw["model"] as? [String: Any])?["name"] as? String {
                // Its worker's model, building while it works (the picture A), else what it does now.
                let fam = DeskTalkPage.family(m)
                let a = NSMutableAttributedString(string: m, attributes: [.font: Fonts.pt(12.5, .semibold), .foregroundColor: Design.color("tx2")])
                let rest = w.working ? " " + t("talk.building", ["time": DK.longAgo(w.startedAt)]) : " \u{00B7} " + w.line
                a.append(NSAttributedString(string: rest, attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")]))
                let l = label("", Fonts.pt(12.5), lines: 0); l.attributedStringValue = a
                l.preferredMaxLayoutWidth = DeskTalkPage.sideW - 60
                v.append(hstack([DeskTalkPage.dot(TalkColor.of(fam), 7), l, spring()], spacing: 7))
            } else if let w, !notStarted { v.append(label(w.line, Fonts.pt(12.5), "tx2", lines: 0)) }
            // Not started: "Not started yet" with its "no done-when yet" tag on one line, Start it under them (the
            // person's pick C draws it so).
            if w != nil && notStarted { v.append(hstack([fixedLabel(t("talk.notStarted"), Fonts.pt(12.5), "tx2"), (w?.total ?? 0) == 0 ? DK.dashTag(t("talk.noDoneWhenYet")) : nil, spring()], spacing: 8)) }
            if notStarted && !struck {
                let b = DK.button(t("talk.startIt"), .primary, big: false) { [weak self] in self?.itemAct(id, "start") }
                buttons["start:\(id)"] = b
                v.append(hstack([b, spring()], spacing: 0))
            }
            if (w?.total ?? 0) == 0 && !(w != nil && notStarted) { v.append(hstack([DK.dashTag(t("talk.noDoneWhenYet")), spring()], spacing: 0)) }
        } else {
            v.append(struckLabel(i, 14, maxW: DeskTalkPage.sideW - 40))
        }
        if k == "decided" && !struck {
            if i["saved"] is [String: Any] { v.append(hstack([fixedLabel("\u{2713} " + t("talk.savedAsDecision"), Fonts.pt(12.5, .semibold), "ok"), spring()], spacing: 0)) } else {
                let b = DK.button(t("talk.saveAsDecision"), .normal, big: false) { [weak self] in self?.itemAct(id, "save") }
                buttons["save:\(id)"] = b
                v.append(hstack([b, spring()], spacing: 0))
            }
        }
        if k == "open" && !struck {
            let b = DK.button(t("talk.keepTalking"), .normal) { [weak self] in self?.keepTalking(i["text"] as? String ?? "") }
            buttons["keep:\(id)"] = b
            v.append(hstack([b, spring()], spacing: 0))
        }
        let from = i["from"] as? [String: Any] ?? [:]
        let fromWords = t("talk.fromModelAt", ["model": from["model"] as? String ?? leadName, "time": DeskTalkPage.hm(from["at"] as? String ?? i["at"] as? String)])
        let edit = DK.button(t("talk.edit"), .link, big: false) { [weak self] in self?.editing = id; self?.rebuild() }
        let strike = DK.button(t(struck ? "talk.bringBack" : "talk.strike"), .link, big: false) { [weak self] in self?.itemAct(id, struck ? "keep" : "strike") }
        if !(struck || grp.count > 1) { buttons["edit:\(id)"] = edit }
        buttons[struck ? "bringBack:\(id)" : "strike:\(id)"] = strike
        // A note for several pieces of work has no Edit (each has its own words); Strike acts on them together.
        v.append(hstack([DeskTalkPage.dot(TalkColor.of(from["family"] as? String), 7), fixedLabel(fromWords, Fonts.pt(12), "tx3"), spring(), struck || grp.count > 1 ? nil : edit, strike], spacing: 6))
        return v
    }

    /// The reply an item came from, brought into sight (Ideas' "From Talk: <model>'s reply at <time>"); a reply no longer
    /// in the thread (its talk ended) leaves Talk as it is.
    func reveal(reply id: String) {
        guard let v = rows["reply:\(id)"], let doc = thread.documentView, v.isDescendant(of: doc) else { log.append("reveal \(id): not in the thread"); return }
        let r = v.convert(v.bounds, to: doc)
        let y = doc.isFlipped ? r.minY - 16 : r.maxY - thread.contentView.bounds.height + 16
        thread.contentView.scroll(to: NSPoint(x: 0, y: max(0, min(y, doc.frame.height - thread.contentView.bounds.height))))
        thread.reflectScrolledClipView(thread.contentView)
        log.append("reveal \(id)")
    }

    func keepTalking(_ text: String) {
        log.append("keep talking")
        field.stringValue = text
        field.invalidateIntrinsicContentSize()
        window?.makeFirstResponder(field)
        field.currentEditor()?.selectedRange = NSRange(location: field.stringValue.utf16.count, length: 0)
        needsLayout = true
    }

    func itemAct(_ id: String, _ action: String, text: String? = nil) {
        log.append("item \(action) \(id)")
        var body: [String: Any] = ["id": id, "action": action]
        if let text { body["text"] = text }
        hub?.post("/api/talk/item", body) { [weak self] code, j in
            guard let self else { return }
            if code == 200 {
                self.log.append("item \(action) done")
                if action == "edit" { self.editing = nil }
                if action == "save" { self.desk?.said(t("talk.savedToast")) }
                if action == "start" { self.desk?.said(t("talk.startedToast", ["project": ((j["item"] as? [String: Any])?["work"] as? [String: Any])?["projectName"] as? String ?? ""])) }
                if let tk = j["talk"] as? [String: Any] { self.talk = tk }
                self.rebuild()
            } else { Board.lastFront?.failed(j["error"] as? String ?? "\(code)", at: self) }
        }
    }

    // MARK: a piece of work that needs a new project (the person's pick C, 2026-12-08)

    /// Whether an item is a piece of work waiting for its new project (Make the project not tapped yet).
    static func waits(_ i: [String: Any]) -> Bool {
        guard i["kind"] as? String == "work", let np = i["newProject"] as? [String: Any], !(i["work"] is [String: Any]) else { return false }
        // One left waiting beside its group's made project (a talk from 0.1.147 and earlier) is part of the made group.
        return !(np["joins"] is [String: Any])
    }
    // One new project, one group (2026-12-13: two pieces of work for one new project drew two strips and two notes): the
    // hub's newProject.group, the same for every piece of work the lead wrote for that project in the talk.
    static func npGroupId(_ i: [String: Any]) -> String { ((i["newProject"] as? [String: Any])?["group"] as? String) ?? (i["id"] as? String ?? "") }
    /// The pieces of work of an item's group as drawn: not struck, in the lead's order, made ones with those that join them.
    static func npGroup(_ list: [[String: Any]], _ i: [String: Any]) -> [[String: Any]] {
        let g = npGroupId(i)
        return list.filter { $0["kind"] as? String == "work" && $0["newProject"] is [String: Any] && !($0["struck"] as? Bool ?? false) && npGroupId($0) == g }
    }
    /// `list` as its lines in Came out of this: the pieces of work waiting for one new project as one line (struck ones
    /// apart), every other item on its own.
    static func npEntries(_ list: [[String: Any]]) -> [([String: Any], [[String: Any]])] {
        var out: [([String: Any], [[String: Any]])] = [], at: [String: Int] = [:]
        for i in list {
            guard waits(i) else { out.append((i, [i])); continue }
            let k = npGroupId(i) + ((i["struck"] as? Bool ?? false) ? "|s" : "|")
            if let n = at[k] { out[n].1.append(i) } else { at[k] = out.count; out.append((i, [i])) }
        }
        return out
    }
    /// A project's folder name as the hub makes it from a name (server/registry.mjs slug: lower case, NFKD, every run of
    /// other than a-z, 0-9 and _ one dash, none at either end).
    static func slug(_ name: String) -> String {
        var out = "", dash = false
        for u in name.lowercased().decomposedStringWithCompatibilityMapping.unicodeScalars {
            if u.isASCII, CharacterSet.alphanumerics.contains(u) || u == "_" { out.unicodeScalars.append(u); dash = false } else if !dash { out += "-"; dash = true }
        }
        while out.hasPrefix("-") { out.removeFirst() }
        while out.hasSuffix("-") { out.removeLast() }
        return out.isEmpty ? "project" : out
    }
    private var npRoot: String { (talk["projectsRoot"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "~/Projects" }
    private func npFolder(_ name: String) -> String { ProjectStrip.folder(npRoot, name) }
    private func allItems() -> [[String: Any]] { items + (talk["past"] as? [[String: Any]] ?? []).flatMap { $0["items"] as? [[String: Any]] ?? [] } }
    /// The name in the strip and the note: his while he changes it, else the lead's.
    func npName(_ id: String) -> String {
        if let n = npNames[id] { return n }
        return ((allItems().first { $0["id"] as? String == id })?["newProject"] as? [String: Any])?["name"] as? String ?? ""
    }
    private func notStarted(_ i: [String: Any]) -> Bool {
        guard let wk = i["work"] as? [String: Any] else { return false }
        let w = works.first { $0.id == wk["id"] as? String }
        return wk["started"] == nil && (w?.raw["fromTalk"] as? Bool ?? true)
    }

    /// The field with the keyboard among the names, and where its caret is.
    private func npFocus() -> (String, NSRange?)? {
        guard let (k, f) = npFields.first(where: { _, f in f.currentEditor() != nil && window?.firstResponder === f.currentEditor() }) else { return nil }
        return (k, f.currentEditor()?.selectedRange)
    }
    private func npRefocus(_ focus: (String, NSRange?)?) {
        guard let (k, sel) = focus, let f = npFields[k], f.currentEditor() == nil else { return }
        window?.makeFirstResponder(f)
        if let sel, let ed = f.currentEditor(), sel.location + sel.length <= (ed.string as NSString).length { ed.selectedRange = sel }
    }

    /// The project's name, in its well: what he types reads the same in the other place, and the folder under each follows.
    private func npField(_ id: String, key: String) -> NSView {
        let f = ProjectStrip.nameField(npName(id))
        f.onChange = { [weak self, weak f] v in self?.npTyped(id, v, from: f) }
        f.onSubmit = { [weak self] _ in self?.make(id) }
        f.onEmpty = { [weak self] in self?.make(id) }
        npFields["\(key):\(id)"] = f
        return f.boxedField()
    }
    func npTyped(_ id: String, _ v: String, from: DeskField?) {
        npNames[id] = v
        for (k, f) in npFields where k.hasSuffix(":\(id)") && f !== from && f.stringValue != v { f.stringValue = v }
        for l in npDirs[id] ?? [] { l.stringValue = npFolder(v); l.toolTip = l.stringValue }
        if npRefused[id] != nil { npRefused[id] = nil; rebuild() }
    }
    /// "~/Projects/amplification-map", in the code face, following the name.
    private func npDirRow(_ id: String, extra: String?) -> NSView {
        let (row, l) = ProjectStrip.folderRow(npFolder(npName(id)), extra: extra)
        npDirs[id, default: []].append(l)
        return row
    }
    /// Why Make the project was refused, under it; a name that is a project already offers to record the work there.
    private func npRefusal(_ id: String, key: String, n: Int = 1) -> [NSView?] {
        guard let r = npRefused[id] else { return [] }
        let (row, l) = ProjectStrip.refusal(r["error"] as? String ?? "")
        rows["npRefused:\(key):\(id)"] = l
        var out: [NSView?] = [row]
        if r["code"] as? String == "project", let p = r["project"] as? [String: Any], let pid = p["id"] as? String {
            let b = DK.button(t(n > 1 ? "talk.npRecordThemIn" : "talk.npRecordInIt", ["project": p["name"] as? String ?? pid]), .normal, big: false) { [weak self] in self?.make(id, into: pid) }
            b.isEnabled = !npBusy.contains(id)
            buttons["npInto:\(key):\(id)"] = b
            out.append(hstack([b, spring()], spacing: 0))
        }
        return out
    }
    private func npMakeButton(_ id: String, key: String, big: Bool) -> RButton {
        let b = DK.button(t("talk.npMake"), .primary, big: big) { [weak self] in self?.make(id) }
        b.lead = "plus"
        b.isEnabled = !npBusy.contains(id)
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(.required, for: .horizontal)
        buttons["make:\(key):\(id)"] = b
        return b
    }

    /// Under the reply (and on a past talk's line): the name and Make the project on one row, the folder under them; once
    /// made, what was made, then Start it for each piece of work nobody started, and Record it in <project> for one left
    /// waiting beside it. One strip for the whole group (`g`, the first one's id naming it).
    private func npStrip(_ g: [[String: Any]], key: String, width: CGFloat) -> NSView {
        let i = g.first ?? [:]
        let id = i["id"] as? String ?? ""
        var parts: [NSView?]
        let lead = g.first { $0["work"] is [String: Any] && ($0["newProject"] as? [String: Any])?["made"] is [String: Any] } ?? g.first { $0["work"] is [String: Any] }
        if let lead {
            let rec = g.filter { $0["work"] is [String: Any] }, left = g.filter { !($0["work"] is [String: Any]) }
            parts = [npDoneLine(lead, note: false, n: rec.count, key: id)]
            for x in rec where notStarted(x) {
                let xid = x["id"] as? String ?? ""
                let st = DK.button(t("talk.startIt"), .primary, big: false) { [weak self] in self?.itemAct(xid, "start") }
                buttons["npStart:\(key):\(xid)"] = st
                let w = works.first { $0.id == (x["work"] as? [String: Any])?["id"] as? String }
                let words = (g.count > 1 ? [(x["work"] as? [String: Any])?["title"] as? String ?? ""] : []) + [t("talk.notStarted")] + ((w?.total ?? 0) == 0 ? [t("talk.noDoneWhenYet")] : [])
                let wl = fixedLabel(words.joined(separator: " \u{00B7} "), Fonts.pt(12.5), "tx3")
                rows["npRun:\(key):\(xid)"] = wl
                parts.append(hstack([st, wl, spring()], spacing: 10))
            }
            let made = (lead["newProject"] as? [String: Any])?["made"] as? [String: Any]
            let pname = made.flatMap { ($0["name"] as? String) ?? ($0["projectName"] as? String) } ?? ((lead["work"] as? [String: Any])?["projectName"] as? String ?? "")
            let pid = lead["project"] as? String ?? ((lead["work"] as? [String: Any])?["project"] as? String ?? "")
            for x in left {
                let xid = x["id"] as? String ?? ""
                let np = x["newProject"] as? [String: Any] ?? [:]
                let b = DK.button(t("talk.npRecordInIt", ["project": pname]), .normal, big: false) { [weak self] in self?.make(xid, into: pid) }
                b.isEnabled = !npBusy.contains(xid)
                buttons["npJoin:\(key):\(xid)"] = b
                let words = "\(np["title"] as? String ?? np["name"] as? String ?? "") \u{00B7} \(t("talk.npNotRecordedYet"))"
                parts.append(hstack([b, fixedLabel(words, Fonts.pt(12.5), "tx3"), spring()], spacing: 10))
            }
        } else {
            parts = [hstack([npField(id, key: key), npMakeButton(id, key: key, big: true)], spacing: 8), npDirRow(id, extra: t("talk.npNewFolder"))] + npRefusal(id, key: key, n: g.count)
        }
        let b = ProjectStrip.box(parts, width: width, made: lead != nil)
        rows["np:\(key):\(id)"] = b
        return b
    }

    /// On the note: the name's label, its field, the folder, Make the project and what it does (for the whole group).
    private func npNoteViews(_ g: [[String: Any]]) -> [NSView?] {
        let id = g.first?["id"] as? String ?? ""
        var v: [NSView?] = [fixedLabel(t("talk.npName"), Fonts.pt(12.5, .semibold), "tx2"), npField(id, key: "note"),
                            vstack([npDirRow(id, extra: nil), fixedLabel(t("talk.npNewFolder"), Fonts.pt(12), "tx3")], spacing: 2),
                            hstack([npMakeButton(id, key: "note", big: false), spring()], spacing: 0)]
        v += npRefusal(id, key: "note", n: g.count)
        v.append(fixedLabel(g.count > 1 ? t("talk.npRecordedN", ["n": "\(g.count)"]) : t("talk.npRecorded"), Fonts.pt(12), "tx3"))
        rows["np:note:\(id)"] = v.compactMap { $0 }.first
        return v
    }

    /// "amplification-map made in ~/Projects/amplification-map. The work is recorded in it." (the strip), or "Project made
    /// just now in ..., with its brief. The work is recorded in it." (the note); recorded in a project there was: said so.
    private func npDoneLine(_ i: [String: Any], note: Bool, n: Int = 1, key: String? = nil) -> NSView {
        let np = i["newProject"] as? [String: Any] ?? [:]
        let made = np["made"] as? [String: Any]
        let a = NSMutableAttributedString()
        let font = Fonts.pt(note ? 12.5 : 13), mono = NSFont.monospacedSystemFont(ofSize: note ? 12 : 12.5, weight: .regular)
        let plain: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: Design.color("tx2")]
        func with(_ words: String, folder: String) {
            let parts = words.components(separatedBy: "\u{0}")
            a.append(NSAttributedString(string: parts[0], attributes: plain))
            if parts.count > 1 { a.append(NSAttributedString(string: folder, attributes: [.font: mono, .foregroundColor: Design.color("tx")])); a.append(NSAttributedString(string: parts[1], attributes: plain)) }
        }
        if let made {
            let folder = made["folder"] as? String ?? ""
            if note {
                let at = made["at"] as? String
                let when = (When.date(at).map { When.now().timeIntervalSince($0) >= 60 } ?? false) ? t("talk.npAgo", ["time": DK.longAgo(at)]) : t("talk.npJustNow")
                with(n > 1 ? t("talk.npProjectMadeN", ["when": when, "folder": "\u{0}", "n": "\(n)"]) : t("talk.npProjectMade", ["when": when, "folder": "\u{0}"]), folder: folder)
            } else {
                // The project by the name typed ("Episode tutor"), as New work and New project name theirs, not its folder's.
                a.append(NSAttributedString(string: ((made["name"] as? String) ?? (made["projectName"] as? String) ?? "") + " ", attributes: [.font: Fonts.pt(13, .semibold), .foregroundColor: Design.color("tx")]))
                with(n > 1 ? t("talk.npMadeInN", ["folder": "\u{0}", "n": "\(n)"]) : t("talk.npMadeIn", ["folder": "\u{0}"]), folder: folder)
            }
        } else {
            let into = np["into"] as? [String: Any]
            a.append(NSAttributedString(string: t("talk.npRecordedIn", ["project": into?["projectName"] as? String ?? ((i["work"] as? [String: Any])?["projectName"] as? String ?? "")]), attributes: plain))
        }
        let l = label("", font, "tx2", lines: 0)
        l.attributedStringValue = a
        l.preferredMaxLayoutWidth = note ? sideWNow - 70 : 560
        l.setAccessibilityLabel(a.string)
        rows["npDone:\(note ? "note" : "strip"):\(key ?? (i["id"] as? String ?? ""))"] = l
        let r = hstack([fixedLabel("\u{2713}", Fonts.pt(note ? 13 : 14, .bold), "ok"), l, spring()], spacing: 7)
        r.alignment = .firstBaseline
        return r
    }

    /// Make the project: the name (one for the strip and the note) to the hub, which makes the folder with its brief and
    /// records every piece of work of the group in it, not started; `into`: recorded in the project there is instead. A refusal is said
    /// under the button, the name kept.
    func make(_ id: String, into project: String? = nil) {
        guard let hub, !npBusy.contains(id) else { return }
        let name = npName(id).trimmingCharacters(in: .whitespacesAndNewlines)
        if project == nil && name.isEmpty { Board.lastFront?.nudge(t("talk.npNameFirst"), field: npFields["reply:\(id)"] ?? npFields["note:\(id)"], at: self); return }
        npBusy.insert(id)
        npRefused[id] = nil
        log.append("make \(id) \(project ?? name)")
        var body: [String: Any] = ["id": id]
        if let project { body["project"] = project } else { body["name"] = name }
        window?.makeFirstResponder(nil)
        hub.post("/api/talk/make-project", body) { [weak self] code, j in
            guard let self else { return }
            self.npBusy.remove(id)
            if code == 200 {
                self.log.append("made \(id)")
                if let tk = j["talk"] as? [String: Any] { self.talk = tk }
                let pn = ((j["item"] as? [String: Any])?["work"] as? [String: Any])?["projectName"] as? String ?? ""
                // The whole group is recorded at once (one new project, however many pieces of work wait for it).
                let n = (j["items"] as? [[String: Any]])?.count ?? 1
                self.desk?.said(project != nil ? t("talk.npRecordedIn", ["project": pn]) : n > 1 ? t("talk.npMadeToastN", ["project": pn, "n": "\(n)"]) : t("talk.npMadeToast", ["project": pn]))
            } else {
                self.npRefused[id] = ["error": (j["error"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "\(code)", "code": j["code"] as Any, "project": j["project"] as Any]
                self.log.append("make refused \(code)")
            }
            self.rebuild()
        }
        rebuild()
    }

    private func whoCard() -> NSView {
        func row(_ dot: NSView, _ what: String, _ model: String?) -> NSView {
            hstack([dot, yields(label(what, Fonts.pt(13.5), "tx")), model.map { fixedLabel($0, Fonts.pt(13), "tx3") }], spacing: 10)
        }
        var parts: [NSView?] = [DK.caps(t("talk.whoIsOnWhat"), "tx2")]
        for w in talk["who"] as? [[String: Any]] ?? [] {
            let fam = w["family"] as? String, m = w["model"] as? String
            switch w["what"] as? String ?? "" {
            case "lead": parts.append(row(DeskTalkPage.dot(TalkColor.of(fam), 8), t("talk.talkingWithYou"), m))
            case "checker": parts.append(row(DeskTalkPage.dot(TalkColor.of(fam), 8), t("talk.checker"), m))
            default:
                let live = w["working"] as? Bool ?? false
                parts.append(row(live ? DK.live(7) : DeskTalkPage.dot(TalkColor.of(fam), 8), "\(w["project"] as? String ?? "") \u{00B7} \(w["title"] as? String ?? "")", m))
            }
        }
        parts.append(DK.text(t("talk.whoNote"), 12, "tx3"))
        let c = DK.card(parts, spacing: 10, fill: "sheet", ring: "sheet-ring", radius: 14, pad: 16)
        rows["who"] = c
        return c
    }

    // MARK: small things

    static func dot(_ c: NSColor, _ side: CGFloat) -> Box {
        let d = Box(radius: side / 2)
        d.rawFill = c
        d.translatesAutoresizingMaskIntoConstraints = false
        d.widthAnchor.constraint(equalToConstant: side).isActive = true
        d.heightAnchor.constraint(equalToConstant: side).isActive = true
        return d
    }
    static func pin(_ v: NSView, in p: NSView) {
        v.translatesAutoresizingMaskIntoConstraints = false
        p.addSubview(v)
        NSLayoutConstraint.activate([v.leadingAnchor.constraint(equalTo: p.leadingAnchor), v.trailingAnchor.constraint(equalTo: p.trailingAnchor), v.topAnchor.constraint(equalTo: p.topAnchor), v.bottomAnchor.constraint(equalTo: p.bottomAnchor)])
    }
    static func word(_ k: String) -> String { k == "decided" ? t("talk.decided") : k == "work" ? t("talk.becameWork") : t("talk.stillOpen") }
    static func tone(_ k: String) -> String { k == "decided" ? "ok" : k == "work" ? "work" : "you" }
    static func family(_ name: String) -> String {
        let s = name.lowercased()
        for f in ["opus", "fable", "sonnet", "haiku"] where s.contains(f) { return f }
        return "other"
    }
    static func hm(_ iso: String?) -> String {
        guard let d = When.date(iso) else { return "" }
        let f = DateFormatter(); f.dateFormat = "HH:mm"
        return f.string(from: d)
    }
    static func day(_ iso: String?) -> String {
        guard let d = When.date(iso) else { return "" }
        let f = DateFormatter()
        if Calendar.current.isDateInToday(d) { f.dateFormat = "HH:mm"; return t("talk.todayAt", ["time": f.string(from: d)]) }
        f.dateFormat = "EEE d MMM, HH:mm"
        return f.string(from: d)
    }
}
