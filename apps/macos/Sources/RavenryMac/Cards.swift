// The checkpoint cards at the top of the session panel, as the Electron
// app draws them (apps/desktop/src/renderer/cards.ts, app.css .cp, .opt,
// .kv, .risk, .sfld, .prom, .cmd-edit; phase2.css .ptiles): a question with
// one answer per line and number keys, a command with its folder, machine
// and pane, Edit (the changed part tinted, the hub's guess rules applied at
// each keystroke) and Refuse with a reason, a secret typed into a field in
// the card, a drive's three answers, a pick's pictures small with Open side
// by side, and what each says once it closed. Every word about the
// checkpoint is the hub's (cp.words), its tokens filled by its fixed rule.
//
// A card is built once per checkpoint and state and kept, so a new board
// state never builds it again under the person's hands. The secret lives
// in its field and in this window's memory for its card (CardUI.secret, so
// a click elsewhere or the card built again keeps what was typed), never
// written anywhere: taken from it straight into the answer, and gone once
// the card is answered, withdrawn or out of time (CardUI.forget).

import AppKit

/// What a card keeps between draws (cards.ts UI).
final class CardUI {
    var editing = false
    var edit = ""
    var refusing = false
    var reason = ""
    var busy = false
    var error: String?
    var draft = ""
    var reveal = false
    /// What was typed in its secret's field, in memory only (never a draft, a file, the hub, a log or the
    /// pasteboard): the field built again starts from it, so a click anywhere or a new board state keeps it
    /// (2026-12-09: "When writting inside a credential card input, clicking anywhere empties the input"). Emptied
    /// when it is sent or declined, and by forget() once the card is no longer open.
    var secret = ""
    var stamp: String { "\(editing)\(refusing)\(busy)\(error ?? "")\(reveal)" }
    /// The card answered, withdrawn or out of time: what was typed in it goes.
    func forget() { secret = "" }
}

/// What a card needs from the panel.
struct CardCtx {
    var hub: HubClient
    /// Posts an answer (POST /api/checkpoints/answer).
    var answer: (String, [String: Any]) -> Void
    /// Something on the card changed (editing, refusing): it is built again.
    var changed: (String) -> Void
    /// The pick side by side in the middle, or one of its pictures up close (its index).
    var openPicker: (String, Int?) -> Void
    /// The hub alerts the phone too.
    var phoneToo: Bool
    /// A pane's name as the tabs say it, when this window has it.
    var paneName: (String) -> String?
    /// A pane of this window in front (Show in the terminal); false when it has no such pane.
    var showPane: (String) -> Bool = { _ in false }
    /// A drive card's facts: what the pane is, who asks and from where, when it was opened, its folder.
    var driveFacts: ([String: Any]) -> DriveFacts? = { _ in nil }
}

/// What a drive card says besides its pane's name (app.ts cardCtx.drive).
struct DriveFacts {
    /// "a shell", "a pane you opened", "Claude's pane", "Codex's session".
    let what: String
    /// The asking agent's session ("Tilting the hull").
    let session: String?
    /// "By you, at 16:58".
    let opened: String?
    let folder: String?
}

/// Text that wraps in the card's width.
private func cardText(_ s: String, _ font: NSFont, _ color: String = "tx", select: Bool = true, md: Bool = false) -> NSTextField {
    let l = md ? label(md: s, font, color, lines: 0, select: select) : label(s, font, color, lines: 0, select: select)
    l.preferredMaxLayoutWidth = PanelView.width - 56
    return l
}

/// "waiting 2 min", "waiting 1 h", "just now" (checkpoints.ts waiting).
func cpWaiting(_ cp: [String: Any]) -> String {
    guard let d = When.date(cp["created_at"] as? String) else { return "" }
    let ms = When.now().timeIntervalSince(d) * 1000
    if !(ms >= 60000) { return t("checkpoint.justNow") }
    let m = Int(ms / 60000)
    return m < 60 ? t("checkpoint.waitingMin", ["n": "\(m)"]) : t("checkpoint.waitingH", ["n": "\(m / 60)"])
}

/// The words' tokens filled for this app: on the hub's computer, answers carried as "desktop" (checkpoints.ts fill).
func cpFill(_ s: String, _ w: [String: Any], pane: String? = nil) -> String {
    let m = w["machine"] as? [String: Any] ?? [:]
    let a = w["after"] as? [String: Any] ?? [:]
    let wh = a["where"] as? [String: Any] ?? [:]
    let mine = (wh["by"] as? String) == "desktop"
    return s.replacingOccurrences(of: "{machine}", with: m["here"] as? String ?? "this Mac")
        .replacingOccurrences(of: "{ranOn}", with: m["here"] as? String ?? "this Mac")
        .replacingOccurrences(of: "{where}", with: (mine ? wh["mine"] : wh["other"]) as? String ?? "here")
        .replacingOccurrences(of: "{time}", with: When.clock(a["at"] as? String))
        .replacingOccurrences(of: "{pane}", with: pane ?? (w["drive"] as? [String: Any])?["pane"] as? String ?? "a pane")
}

/// Whether a typed secret can be sent: 4 to 4096 bytes on one line (PROTOCOL.md, checkpoint.answer; input validation, kept in the client).
func secretProblem(_ v: String) -> String? {
    if v.contains("\n") || v.contains("\r") { return t("checkpoint.secretOneLine") }
    let n = v.utf8.count
    if n == 0 { return t("checkpoint.secretEmpty") }
    if n < 4 { return t("checkpoint.secretShort") }
    if n > 4096 { return t("checkpoint.secretLong") }
    return nil
}

/// Where an edited command differs from the proposed one: the range in the edited text (UTF-16), or nil.
func changedRange(_ orig: String, _ edited: String) -> NSRange? {
    if orig == edited { return nil }
    let o = Array(orig.utf16), e = Array(edited.utf16)
    var s = 0
    while s < o.count, s < e.count, o[s] == e[s] { s += 1 }
    var x = 0
    while x < o.count - s, x < e.count - s, o[o.count - 1 - x] == e[e.count - 1 - x] { x += 1 }
    return NSRange(location: s, length: e.count - x - s)
}

/// The warnings for the command that would run: the hub's for the proposed
/// one; for an edit, the agent's own and the first of the hub's guess rules
/// that matches (words.guess, regular expressions as data).
func warningsFor(_ cp: [String: Any], _ w: [String: Any], _ command: String?) -> [[String: Any]] {
    let hubs = w["warnings"] as? [[String: Any]] ?? []
    guard let c = command, c != (cp["command"] as? String), let g = w["guess"] as? [String: Any] else { return hubs }
    var out = hubs.filter { $0["from"] as? String == "agent" }
    for r in g["rules"] as? [[String: Any]] ?? [] {
        let flags = r["flags"] as? String ?? ""
        guard let re = try? NSRegularExpression(pattern: r["pattern"] as? String ?? "", options: flags.contains("i") ? [.caseInsensitive] : []) else { continue }
        if re.firstMatch(in: c, range: NSRange(c.startIndex..., in: c)) != nil {
            out.append(["from": "ravenry", "label": g["label"] as? String ?? "", "text": r["text"] as? String ?? ""])
            break
        }
    }
    return out
}

/// .opt: an answer on its own line, its number key before it.
final class OptRow: Box {
    var run: (() -> Void)?
    var enabled = true { didSet { alphaValue = enabled ? 1 : 0.5 } }
    let text: String
    init(_ n: Int?, _ text: String, sub: String? = nil, no: Bool = false, recommended: Bool = false, run: @escaping () -> Void) {
        self.text = text
        self.run = run
        super.init(fill: "btn", radius: 7)
        translatesAutoresizingMaskIntoConstraints = false
        var items: [NSView?] = []
        if let k = n, k <= 9 {
            // The option the agent recommends (the recommended mark picture B): its key on blue.
            let kb = recommended ? Box(fill: "work", radius: 4) : Box(ring: "sep", radius: 4)
            kb.translatesAutoresizingMaskIntoConstraints = false
            let kl = label("\(k)", Fonts.pt(10.5, Fonts.w650), "tx3")
            if recommended { kl.textColor = .white }
            kl.translatesAutoresizingMaskIntoConstraints = false
            kb.addSubview(kl)
            NSLayoutConstraint.activate([kb.widthAnchor.constraint(equalToConstant: 17), kb.heightAnchor.constraint(equalToConstant: 17),
                                         kl.centerXAnchor.constraint(equalTo: kb.centerXAnchor), kl.centerYAnchor.constraint(equalTo: kb.centerYAnchor)])
            items.append(kb)
        }
        let tl = label(md: text, Fonts.pt(13, .medium), no ? "bad" : "btn-tx", lines: 0)
        tl.preferredMaxLayoutWidth = PanelView.width - 56 - 50
        items.append(sub.map { vstack([tl, label($0, Fonts.pt(11.5), "tx3", lines: 0)], spacing: 2) } ?? tl)
        items.append(spring())
        let s = hstack(items, spacing: 9, insets: NSEdgeInsets(top: 7, left: 10, bottom: 7, right: 10))
        s.alignment = .centerY
        s.translatesAutoresizingMaskIntoConstraints = false
        addSubview(s)
        NSLayoutConstraint.activate([s.leadingAnchor.constraint(equalTo: leadingAnchor), s.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     s.topAnchor.constraint(equalTo: topAnchor), s.bottomAnchor.constraint(equalTo: bottomAnchor),
                                     heightAnchor.constraint(greaterThanOrEqualToConstant: 34)])
        setAccessibilityElement(true)
        setAccessibilityRole(.button)
        setAccessibilityLabel(text)
    }
    required init?(coder: NSCoder) { fatalError() }
    func press() { if enabled { run?() } }
    // The whole row is the button: a press on its words or the space beside them answers, the
    // window's first click included (the inner views would take it only to bring the window forward).
    override func hitTest(_ p: NSPoint) -> NSView? { super.hitTest(p) == nil ? nil : self }
    override func mouseDown(with e: NSEvent) { press() }
    override func resetCursorRects() { handCursor() }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func accessibilityPerformPress() -> Bool { press(); return true }
}

/// A text view that tells Esc and Cmd+Enter (the command being edited).
final class KeyTextView: NSTextView {
    var onEscape: (() -> Void)?
    var onCommandReturn: (() -> Void)?
    var onReturn: (() -> Void)?
    override func keyDown(with e: NSEvent) {
        if e.keyCode == 53 { onEscape?(); return }
        if e.keyCode == 36 || e.keyCode == 76 {
            if e.modifierFlags.contains(.command), let f = onCommandReturn { f(); return }
            if !e.modifierFlags.contains(.shift), let f = onReturn { f(); return }
        }
        super.keyDown(with: e)
    }
}

/// A one-line field in an .fld box, with a send button at its end (an ask's own words, a drive's "something else").
/// A card's field for an ask's or a pick's words (SendField `lines`): its words wrap and grow it, line by line, up to
/// `maxLines`; past them they scroll inside it, the caret kept in sight, as the Desk's card box does (DeskSayField).
/// Pasted lines stay lines (2026-12-06: a long answer pasted lost its line breaks on the Desk's card).
final class GrowField: NSTextField {
    var maxLines = 4
    private var lastWidth: CGFloat = 0
    private var followCaret = false
    private var lineH: CGFloat { ceil(NSLayoutManager().defaultLineHeight(for: font ?? Fonts.pt(12.5))) }
    override var intrinsicContentSize: NSSize {
        let w = bounds.width > 20 ? bounds.width - 4 : 300
        let all = currentEditor()?.string ?? stringValue
        // Measured on its first words only, enough to fill its most lines at any width (DeskWrapField).
        let s = all.isEmpty ? " " : all.utf16.count > maxLines * 600 ? String(all.prefix(maxLines * 600)) : all
        let h = (s as NSString).boundingRect(with: NSSize(width: w, height: 100000), options: [.usesLineFragmentOrigin, .usesFontLeading], attributes: [.font: font ?? Fonts.pt(12.5)]).height
        return NSSize(width: NSView.noIntrinsicMetric, height: min(CGFloat(maxLines) * lineH, max(lineH, ceil(h))) + 2)
    }
    override func layout() {
        super.layout()
        if abs(bounds.width - lastWidth) > 0.5 { lastWidth = bounds.width; invalidateIntrinsicContentSize() }
        if followCaret, let (tv, _) = BoxScroll.editor(self) {
            tv.scrollRangeToVisible(tv.selectedRange())
            if abs(frame.height - intrinsicContentSize.height) < 0.5 { followCaret = false }
        }
    }
    /// Its words changed: laid out again only when its height changes, the caret kept in sight past its most lines.
    func wordsChanged() {
        let h = intrinsicContentSize.height
        if abs(h - frame.height) > 0.5 { invalidateIntrinsicContentSize() }
        if h >= CGFloat(maxLines) * lineH { followCaret = true; BoxScroll.caretInSight(self) }
    }
    override func scrollWheel(with e: NSEvent) { followCaret = false; if !BoxScroll.wheel(self, e) { super.scrollWheel(with: e) } }
}

final class SendField: Box, NSTextFieldDelegate {
    let field: NSTextField
    let go: RButton
    var onChange: ((String) -> Void)?
    var onSend: ((String) -> Void)?
    var onEscape: (() -> Void)?
    /// Enter sends an empty field too (a refusal's optional reason).
    var allowEmpty = false
    /// `lines` past 1: words said to the agent (an ask's or a pick's words, why not, something else), which keep their
    /// lines and grow the field to that many (GrowField); Shift or Option+Return starts a new line there, Return sends.
    /// `own`: under a question's answers, for the person's own words (OwnWords): its look, its arrow only with words.
    private let ownGo: DeskSendButton?
    init(_ placeholder: String, text: String, button: Bool = true, lines: Int = 1, own: Bool = false) {
        ownGo = own ? DeskSendButton(own: true) : nil
        field = lines > 1 ? GrowField(string: "") : NSTextField(string: "")
        go = RButton(t("checkpoint.send"), .icon, small: true, icon: "send")
        super.init(fill: Well.fill, radius: Well.radius)
        if own { ownWordsOnFocus = true; OwnWords.dress(self, typing: false) } else { wellOnFocus = true }
        translatesAutoresizingMaskIntoConstraints = false
        field.stringValue = text
        ownGo?.has = !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        field.isBordered = false
        field.drawsBackground = false
        field.focusRingType = .none
        field.font = Fonts.pt(12.5)
        field.textColor = Design.color("tx")
        field.placeholderAttributedString = own ? OwnWords.placeholder(placeholder, Fonts.pt(12.5)) : NSAttributedString(string: placeholder, attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx3")])
        field.setAccessibilityLabel(placeholder)
        field.delegate = self
        if let g = field as? GrowField {
            g.maxLines = lines
            g.cell?.usesSingleLineMode = false
            g.cell?.isScrollable = false
            g.cell?.wraps = true
            g.lineBreakMode = .byWordWrapping
            g.setContentCompressionResistancePriority(.required, for: .vertical)
        } else { field.cell?.isScrollable = true }
        field.setContentCompressionResistancePriority(.init(1), for: .horizontal)
        go.refusesFirstResponder = true
        go.run = { [weak self] in self?.send() }
        ownGo?.onSend = { [weak self] in self?.send() }
        let s = own ? hstack([OwnWordsPencil(), field, ownGo], spacing: 10, insets: NSEdgeInsets(top: 4, left: OwnWords.side, bottom: 4, right: 8))
            : hstack([field, button ? go : nil], spacing: 6, insets: NSEdgeInsets(top: 4, left: Well.side, bottom: 4, right: button ? 7 : Well.side))
        s.alignment = .centerY
        s.translatesAutoresizingMaskIntoConstraints = false
        addSubview(s)
        NSLayoutConstraint.activate([s.leadingAnchor.constraint(equalTo: leadingAnchor), s.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     s.centerYAnchor.constraint(equalTo: centerYAnchor)])
        if lines > 1 {
            // One line as tall as any card field; more, as tall as its words.
            let h = own ? OwnWords.height : Well.height
            let one = heightAnchor.constraint(equalToConstant: h)
            one.priority = .defaultLow
            NSLayoutConstraint.activate([one, heightAnchor.constraint(greaterThanOrEqualToConstant: h), heightAnchor.constraint(greaterThanOrEqualTo: s.heightAnchor)])
        } else { heightAnchor.constraint(equalToConstant: Well.height).isActive = true }
    }
    required init?(coder: NSCoder) { fatalError() }
    func send() {
        let v = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        if v.isEmpty && !allowEmpty { if field.currentEditor() == nil { window?.makeFirstResponder(field) }; return }
        onSend?(v)
    }
    func controlTextDidChange(_ n: Notification) { ownGo?.has = !field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty; (field as? GrowField)?.wordsChanged(); onChange?(field.stringValue) }
    func control(_ c: NSControl, textView: NSTextView, doCommandBy sel: Selector) -> Bool {
        // A new line in words that keep their lines (Shift or Option+Return, NewLine); Return sends.
        if field is GrowField, NewLine.insert(sel, textView) { return true }
        if sel == #selector(NSResponder.insertNewline(_:)) { send(); return true }
        if sel == #selector(NSResponder.cancelOperation(_:)), let f = onEscape { f(); return true }
        return false
    }
    override func mouseDown(with e: NSEvent) { window?.makeFirstResponder(field) }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
}

/// The secret's field (.sfld): what is typed stays in it when the keyboard
/// goes elsewhere, told only to its card's memory (onChange, CardUI.secret),
/// never written anywhere; take() hands it to the one answer call and
/// clears it.
final class SecretBox: Box, NSTextFieldDelegate {
    let secure = NSSecureTextField(string: "")
    let shown = NSTextField(string: "")
    let count = label("", Fonts.pt(11.5).withTabularDigits, "tx3")
    let eye: RButton
    var onSend: (() -> Void)?
    /// Its words changed (typed, pasted, cleared): its card keeps them in memory (CardUI.secret).
    var onChange: ((String) -> Void)?
    private(set) var reveal: Bool
    init(_ placeholder: String, reveal: Bool, text: String = "") {
        self.reveal = reveal
        eye = RButton(reveal ? t("checkpoint.secretHide") : t("checkpoint.secretShow"), .icon, small: true, icon: reveal ? "eye-off" : "eye")
        super.init(fill: Well.fill, radius: Well.radius)
        wellOnFocus = true
        translatesAutoresizingMaskIntoConstraints = false
        for f in [secure, shown] as [NSTextField] {
            f.isBordered = false
            f.drawsBackground = false
            f.focusRingType = .none
            f.font = Fonts.pt(13)
            f.textColor = Design.color("tx")
            f.placeholderAttributedString = NSAttributedString(string: placeholder, attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx3")])
            f.setAccessibilityLabel(placeholder)
            f.delegate = self
            f.cell?.isScrollable = true
            f.setContentCompressionResistancePriority(.init(1), for: .horizontal)
        }
        secure.isHidden = reveal
        shown.isHidden = !reveal
        (reveal ? shown : secure).stringValue = text
        eye.refusesFirstResponder = true
        eye.run = { [weak self] in self?.toggle() }
        let s = hstack([secure, shown, count, eye], spacing: 6, insets: NSEdgeInsets(top: 0, left: Well.side, bottom: 0, right: 7))
        s.alignment = .centerY
        s.translatesAutoresizingMaskIntoConstraints = false
        addSubview(s)
        NSLayoutConstraint.activate([s.leadingAnchor.constraint(equalTo: leadingAnchor), s.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     s.centerYAnchor.constraint(equalTo: centerYAnchor), heightAnchor.constraint(equalToConstant: Well.height)])
        recount()
    }
    required init?(coder: NSCoder) { fatalError() }
    var field: NSTextField { reveal ? shown : secure }
    /// How many characters are in the field (never which).
    var characters: Int { field.stringValue.count }
    var problem: String? { secretProblem(field.stringValue) }
    func clear() {
        if secure.stringValue.isEmpty && shown.stringValue.isEmpty { return }
        secure.stringValue = ""
        shown.stringValue = ""
        recount()
        onChange?("")
    }
    /// The secret, for the answer call only; the field is empty when this returns.
    func take() -> String {
        let v = field.stringValue
        clear()
        return v
    }
    private func recount() {
        let n = characters
        count.stringValue = n == 0 ? "" : n == 1 ? t("checkpoint.character") : t("checkpoint.characters", ["n": "\(n)"])
    }
    /// Show it or hide it: the text moves to the other field, the keyboard with it.
    func toggle() {
        let from = field
        reveal.toggle()
        let to = field
        to.stringValue = from.stringValue
        from.stringValue = ""
        from.isHidden = true
        to.isHidden = false
        window?.makeFirstResponder(to)
        if let ed = to.currentEditor() { ed.selectedRange = NSRange(location: to.stringValue.utf16.count, length: 0) }
        eye.setAccessibilityLabel(reveal ? t("checkpoint.secretHide") : t("checkpoint.secretShow"))
        eye.toolTip = reveal ? t("checkpoint.secretHide") : t("checkpoint.secretShow")
        eye.iconView?.name = reveal ? "eye-off" : "eye"
    }
    func controlTextDidChange(_ n: Notification) {
        // A key in it: the Desk's hub states wait for the pause, as they do for its other boxes (Typing).
        Typing.lastKey = CACurrentMediaTime()
        // A paste with a line break at the end keeps the key, not the break.
        let v = field.stringValue
        if v.hasSuffix("\n") || v.hasSuffix("\r") { field.stringValue = v.replacingOccurrences(of: "[\\r\\n]+$", with: "", options: .regularExpression) }
        recount()
        onChange?(field.stringValue)
    }
    func control(_ c: NSControl, textView: NSTextView, doCommandBy sel: Selector) -> Bool {
        if sel == #selector(NSResponder.insertNewline(_:)) { onSend?(); return true }
        return false
    }
    override func mouseDown(with e: NSEvent) { window?.makeFirstResponder(field) }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
}

/// One checkpoint's card (.sec.cp), built for its state and what the person did on it.
final class CheckpointCard: Box {
    let id: String
    let key: String
    private let cp: [String: Any]
    private let w: [String: Any]
    private let u: CardUI
    private let ctx: CardCtx
    /// What the self-test presses: the card's buttons and answers by name.
    private(set) var buttons: [String: RButton] = [:]
    private(set) var opts: [String: OptRow] = [:]
    private(set) var sendField: SendField?
    private(set) var secret: SecretBox?
    private(set) var editor: KeyTextView?
    private(set) var reasonField: SendField?
    private(set) var tiles: [CoverImage] = []
    private var warnStack: NSStackView?
    private var waitingLabel: NSTextField?
    private var focusView: NSView?

    var kind: String { w["kind"] as? String ?? "other" }

    /// Inside the new Desk's card, which has its heading, its question and its time already: only what answers it.
    private let bare: Bool

    init(_ cp: [String: Any], ui: CardUI, ctx: CardCtx, key: String, bare: Bool = false) {
        self.bare = bare
        self.cp = cp
        self.id = cp["id"] as? String ?? ""
        self.w = cp["words"] as? [String: Any] ?? [:]
        self.u = ui
        self.ctx = ctx
        self.key = key
        super.init(fill: "card", ring: "you", radius: 10)
        translatesAutoresizingMaskIntoConstraints = false
        let open = (cp["state"] as? String) == "open"
        let rows: [NSView?] = open ? Array(openRows().dropFirst(bare ? (["drive", "pick"].contains(kind) ? 1 : 2) : 0)) : afterRows()
        let st = vstack(rows, spacing: 10)
        st.translatesAutoresizingMaskIntoConstraints = false
        addSubview(st)
        NSLayoutConstraint.activate([st.leadingAnchor.constraint(equalTo: leadingAnchor, constant: bare ? 0 : 14), st.trailingAnchor.constraint(equalTo: trailingAnchor, constant: bare ? 0 : -14),
                                     st.topAnchor.constraint(equalTo: topAnchor, constant: bare ? 0 : 12), st.bottomAnchor.constraint(equalTo: bottomAnchor, constant: bare ? 0 : -12)])
        if !open { ring = nil }
        setAccessibilityElement(true)
        setAccessibilityRole(.group)
        setAccessibilityLabel("\(w["heading"] as? String ?? ""): \(kind == "approve" ? cp["command"] as? String ?? "" : w["head"] as? String ?? "")")
    }
    required init?(coder: NSCoder) { fatalError() }

    /// The times in it moved on.
    func refresh() { waitingLabel?.stringValue = kind == "pick" ? cpWaiting(cp).replacingOccurrences(of: "waiting ", with: "") : cpWaiting(cp) }

    /// Where the keyboard goes when the card is opened: the secret's field, the editor, the reason, else the card (number keys answer).
    func focus() {
        guard let win = window else { return }
        win.makeFirstResponder(focusView ?? self)
    }

    /// Which of its fields `f` is (the secret's, its words, why not): the card built again gives the keyboard back to
    /// the same one (DeskView's build).
    func role(of f: NSView) -> String? {
        if let s = secret, f === s.secure || f === s.shown { return "secret" }
        if let s = sendField, f === s.field { return "words" }
        if let s = reasonField, f === s.field { return "reason" }
        return nil
    }
    func field(_ role: String) -> NSTextField? {
        switch role {
        case "secret": return secret?.field
        case "words": return sendField?.field
        case "reason": return reasonField?.field
        default: return nil
        }
    }

    override var acceptsFirstResponder: Bool { true }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func mouseDown(with e: NSEvent) { window?.makeFirstResponder(self) }
    override func keyDown(with e: NSEvent) { if !numberKey(e.charactersIgnoringModifiers ?? "", e.modifierFlags) { super.keyDown(with: e) } }

    /// A number key typed while the card has the keyboard: its answer (cards.ts cardKey).
    @discardableResult
    func numberKey(_ key: String, _ mods: NSEvent.ModifierFlags = []) -> Bool {
        if !mods.intersection([.command, .control, .option]).isEmpty || u.busy { return false }
        guard (cp["state"] as? String) == "open", let n = Int(key), key.count == 1, n >= 1 else { return false }
        switch kind {
        case "drive":
            // As the Electron app: 1 once, 2 for the session (when it may), 3 refuse.
            let hasSession = (w["drive"] as? [String: Any])?["session"] is String
            guard n <= 3, n != 2 || hasSession else { return false }
            ctx.answer(id, n == 1 ? ["approve": true, "allow": "once"] : n == 2 ? ["approve": true, "allow": "session"] : ["decline": true])
            return true
        case "pick":
            if n > (cp["variants"] as? [Any] ?? []).count || n > 4 { return false }
            ctx.openPicker(id, nil)
            return true
        case "ask":
            let options = cp["options"] as? [String] ?? []
            guard n <= 9, n - 1 < options.count else { return false }
            ctx.answer(id, ["choice": n - 1])
            return true
        default: return false
        }
    }

    // MARK: open cards

    private func header(_ icon: String, short: Bool = false, heading: String? = nil) -> NSView {
        let wl = label(short ? cpWaiting(cp).replacingOccurrences(of: "waiting ", with: "") : cpWaiting(cp), Fonts.pt(12, .medium).withTabularDigits, "tx3")
        waitingLabel = wl
        // The heading on two lines when it needs them, never cut ("The agent asks you to pi..."), and the time whole
        // beside it ("just n..."). The panel lays its cards out once, at its width: the heading's room is the card's
        // (cardText's) less the icon, the three gaps and the longest the time grows to.
        let hl = label(heading ?? w["heading"] as? String ?? "", Fonts.pt(12, Fonts.w650), "you", lines: 2)
        let timeW = [wl.stringValue, short ? "59 min" : t("checkpoint.waitingMin", ["n": "59"])].map { ceil(($0 as NSString).size(withAttributes: [.font: wl.font ?? Fonts.pt(12)]).width) + 4 }.max() ?? 0
        hl.preferredMaxLayoutWidth = PanelView.width - 56 - 14 - 18 - timeW - 4
        hl.setContentCompressionResistancePriority(.init(700), for: .horizontal)
        wl.setContentCompressionResistancePriority(.required, for: .horizontal)
        wl.setContentHuggingPriority(.required, for: .horizontal)
        let row = hstack([Icon(icon, "you", size: 14), hl, spring(), wl], spacing: 6)
        row.alignment = .top
        return row
    }

    private func footer() -> NSView {
        var items: [NSView?] = []
        if ctx.phoneToo { items += [Icon("phone-s", "tx3", size: 12), label(t("checkpoint.phoneToo"), Fonts.pt(11.5), "tx3")] }
        items.append(spring())
        if let exp = When.date(cp["expires_at"] as? String) {
            let c = Calendar.current.dateComponents([.hour, .minute], from: exp)
            items.append(label(t("checkpoint.givesUp", ["time": String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)]), Fonts.pt(11.5).withTabularDigits, "tx3"))
        }
        return hstack(items, spacing: 6)
    }

    private func errorLine() -> NSView? { u.error.map { cardText($0, Fonts.pt(12), "bad") } }
    /// The person's own words on an ask or a pick, whole; past what a card takes, why under the box, the words kept.
    private func sendWords(_ s: String) {
        if let why = DeskView.cardTooLongWords(s) { u.error = why; ctx.changed(id); return }
        ctx.answer(id, ["text": s])
    }

    private func button(_ name: String, _ title: String, _ kind: RButton.Kind, run: @escaping () -> Void) -> RButton {
        let b = RButton(title, kind, small: true, run: run)
        b.isEnabled = !u.busy
        b.refusesFirstResponder = true
        buttons[name] = b
        return b
    }

    private func openRows() -> [NSView?] {
        switch kind {
        case "ask": return askRows()
        case "approve": return approveRows()
        case "secret": return secretRows()
        case "drive": return driveRows()
        case "pick": return pickRows()
        default: return otherRows()
        }
    }

    private func question() -> NSView { cardText(w["head"] as? String ?? "", Fonts.pt(14, .semibold), md: true) }
    private func body() -> NSView? {
        guard let b = (w["checks"] as? [String: Any])?["text"] as? String ?? w["body"] as? String else { return nil }
        return cardText(b, Fonts.pt(12.5), "tx2", md: true)
    }

    private func askRows() -> [NSView?] {
        let rec = DeskView.recommended(cp)
        var rows: [NSView?] = [header("ask"), question(), rec.flatMap { DeskView.recLine(cp, size: 12.5, key: "\($0 + 1)") }, body(), checkedBox()]
        let options = cp["options"] as? [String] ?? []
        if !options.isEmpty {
            rows.append(vstack(options.enumerated().map { i, o -> NSView in
                let r = OptRow(i + 1, o, recommended: i == rec) { [weak self] in self?.ctx.answer(self?.id ?? "", ["choice": i]) }
                r.enabled = !u.busy
                opts["\(i + 1)"] = r
                return r
            }, spacing: 6))
        }
        // Every daemon's ask takes the person's own words (free_text or not); a worker's own question only when it does.
        if cp["question"] == nil || cp["question"] is NSNull || (cp["free_text"] as? Bool ?? false) {
            let f = SendField(t(options.isEmpty ? "pdesk.typeAnswer" : "checkpoint.ownWords"), text: u.draft, lines: 4, own: true)
            f.onChange = { [weak self] s in self?.u.draft = s }
            f.onSend = { [weak self] s in self?.sendWords(s) }
            f.field.isEnabled = !u.busy
            sendField = f
            rows.append(f)
            if options.isEmpty { focusView = f.field }
        }
        rows += [errorLine(), footer()]
        return rows
    }

    /// "Checked your decisions first" (.chkd): the decisions the agent read just
    /// before it asked, quoted with when each was said (the hub's `checked`,
    /// decisions.checkedBefore). Nothing when it read none.
    private(set) var checked: Box?
    private func checkedBox() -> NSView? {
        guard let list = cp["checked"] as? [[String: Any]], !list.isEmpty else { return nil }
        let head = hstack([Icon("check-c", "ok", size: 13), label(t("checkpoint.checkedFirst"), Fonts.pt(12.5, Fonts.w650)), spring()], spacing: 7)
        let quotes = list.prefix(3).map { d -> NSView in
            let a = NSMutableAttributedString(string: "\"\(d["quote"] as? String ?? "")\"", attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")])
            a.append(NSAttributedString(string: " \(d["when"] as? String ?? "")", attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx3")]))
            let p = NSMutableParagraphStyle(); p.minimumLineHeight = 17.5; p.maximumLineHeight = 17.5
            a.addAttribute(.paragraphStyle, value: p, range: NSRange(location: 0, length: a.length))
            let l = cardText("", Fonts.pt(12.5), "tx2")
            l.attributedStringValue = a
            l.preferredMaxLayoutWidth = PanelView.width - 56 - 24 - 20
            return hstack([l], spacing: 0, insets: NSEdgeInsets(top: 0, left: 20, bottom: 0, right: 0))
        }
        let b = boxed(vstack([head] + quotes, spacing: 6), fill: "card2", radius: 8, insets: NSEdgeInsets(top: 10, left: 12, bottom: 10, right: 12))
        b.setAccessibilityElement(true)
        b.setAccessibilityLabel(t("checkpoint.checkedFirst"))
        checked = b
        return b
    }

    /// Refuse, with a reason if the person types one: Enter or Refuse sends, Escape or Back closes it.
    private func refuseRows() -> [NSView?] {
        let who = w["whoMid"] as? String ?? "the agent"
        let f = SendField(t("checkpoint.whyNot", ["who": who]), text: u.reason, button: false, lines: 4)
        f.onChange = { [weak self] s in self?.u.reason = s }
        let go = { [weak self] in
            guard let self else { return }
            let r = f.field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            self.ctx.answer(self.id, r.isEmpty ? ["decline": true] : ["decline": true, "reason": String(r.prefix(1000))])
        }
        f.allowEmpty = true
        f.onSend = { _ in go() }
        f.onEscape = { [weak self] in self?.u.refusing = false; self.map { $0.ctx.changed($0.id) } }
        reasonField = f
        focusView = f.field
        return [f,
                hstack([button("refuseSend", t("checkpoint.refuse"), .no, run: go),
                        button("back", t("checkpoint.back"), .normal) { [weak self] in self?.u.refusing = false; self.map { $0.ctx.changed($0.id) } }, spring()], spacing: 6),
                errorLine(),
                label(t("checkpoint.toldNo", ["who": w["who"] as? String ?? "The agent"]), Fonts.pt(11.5), "tx3", lines: 0)]
    }

    private func refuseButton() -> RButton {
        // .btn.sm.ghost.no: no fill, its words red.
        let b = button("refuse", t("checkpoint.refuse"), .ghost) { [weak self] in
            guard let self else { return }
            self.u.refusing = true; self.u.editing = false; self.u.error = nil
            self.ctx.changed(self.id)
        }
        b.titleColor = "bad"
        return b
    }

    private func commandBlock(_ s: String, muted: Bool = false) -> NSView {
        let l = label(s, Fonts.mono(12), "", lines: 0, select: true)
        l.textColor = NSColor(srgbRed: 0xF2 / 255, green: 0xF2 / 255, blue: 0xF4 / 255, alpha: 1)
        l.preferredMaxLayoutWidth = PanelView.width - 56 - 22
        let b = boxed(l, fill: "term-bg", radius: 7, insets: NSEdgeInsets(top: 9, left: 11, bottom: 9, right: 11))
        if muted { b.alphaValue = 0.55 }
        return b
    }

    private func kv(_ pairs: [(String, NSView)], keyWidth: CGFloat = 52) -> NSView {
        let keys = pairs.map { label($0.0, Fonts.pt(12), "tx3") }
        let g = NSGridView(views: zip(keys, pairs).map { [$0.0, $0.1.1] })
        // A variable's name is never cut: the column widens to it.
        let kw = max(keyWidth, keys.map { ceil($0.intrinsicContentSize.width) }.max() ?? 0)
        g.column(at: 0).width = kw
        // The values wrap in what the key column leaves.
        for (_, v) in pairs { (v as? NSTextField)?.preferredMaxLayoutWidth = PanelView.width - 56 - kw - 8 }
        g.rowSpacing = 5
        g.columnSpacing = 8
        g.yPlacement = .top
        return g
    }

    private func approveRows() -> [NSView?] {
        let command = cp["command"] as? String ?? ""
        var rows: [NSView?] = [header("run")]
        if u.editing {
            let tv = KeyTextView()
            tv.isRichText = false
            tv.font = Fonts.mono(12)
            tv.textColor = Design.color("tx")
            tv.drawsBackground = false
            tv.isAutomaticQuoteSubstitutionEnabled = false
            tv.isAutomaticDashSubstitutionEnabled = false
            tv.isAutomaticTextReplacementEnabled = false
            tv.isContinuousSpellCheckingEnabled = false
            tv.textContainerInset = NSSize(width: 7, height: 9)
            tv.isVerticallyResizable = true
            tv.isHorizontallyResizable = false
            tv.textContainer?.widthTracksTextView = true
            tv.maxSize = NSSize(width: 1000, height: 400)
            tv.string = u.edit
            tv.setAccessibilityLabel("The command to run")
            tv.onEscape = { [weak self] in self?.u.editing = false; self.map { $0.ctx.changed($0.id) } }
            tv.onCommandReturn = { [weak self] in self?.runEdited() }
            let box = Box(fill: "input", ring: "work", radius: 7)
            box.ringWidth = 1.5
            box.translatesAutoresizingMaskIntoConstraints = false
            tv.translatesAutoresizingMaskIntoConstraints = false
            box.addSubview(tv)
            let lines = max(1, u.edit.components(separatedBy: "\n").count)
            let hc = box.heightAnchor.constraint(equalToConstant: 0)
            NSLayoutConstraint.activate([tv.leadingAnchor.constraint(equalTo: box.leadingAnchor), tv.trailingAnchor.constraint(equalTo: box.trailingAnchor),
                                         tv.topAnchor.constraint(equalTo: box.topAnchor), tv.bottomAnchor.constraint(equalTo: box.bottomAnchor), hc])
            let fit = { [weak tv, weak hc] in
                guard let tv, let hc, let lm = tv.layoutManager, let tc = tv.textContainer else { return }
                lm.ensureLayout(for: tc)
                hc.constant = max(40, ceil(lm.usedRect(for: tc).height) + 18)
            }
            hc.constant = max(40, CGFloat(lines) * 18 + 18)
            editor = tv
            NoteWatch.on(NSText.didChangeNotification, of: tv, owner: tv) { [weak self, weak tv] _ in
                guard let self, let tv else { return }
                self.u.edit = tv.string
                self.tint(tv, command)
                self.setWarnings(warningsFor(self.cp, self.w, tv.string))
                fit()
            }
            tint(tv, command)
            DispatchQueue.main.async { fit() }
            focusView = tv
            rows.append(box)
        } else {
            rows.append(commandBlock(command))
        }
        let m = w["machine"] as? [String: Any] ?? [:]
        let remote = m["remote"] as? Bool ?? false
        let cwd = (cp["cwd"] as? String).map { $0.hasPrefix(NSHomeDirectory()) ? "~" + $0.dropFirst(NSHomeDirectory().count) : $0 } ?? ""
        var pairs: [(String, NSView)] = [
            (t("checkpoint.folder"), cardText(cwd, Fonts.mono(12))),
            (t("checkpoint.machine"), remote ? hstack([Icon("machine", "tx2", size: 12), label(m["here"] as? String ?? "", Fonts.pt(12.5))], spacing: 4) : cardText(m["line"] as? String ?? "", Fonts.pt(12.5))),
            (t("checkpoint.pane"), cardText((cp["pane"] as? String).map { t("checkpoint.paneBeside", ["pane": ctx.paneName($0) ?? $0]) } ?? t("checkpoint.paneNew"), Fonts.pt(12.5))),
        ]
        // A page's run button passes the item's values as variables: shown as they are, never inside the command.
        for (k, v) in (cp["env"] as? [String: Any] ?? [:]).sorted(by: { $0.key < $1.key }) { pairs.append((k, cardText("\(v)", Fonts.mono(12)))) }
        rows.append(kv(pairs))
        let ws = vstack([], spacing: 6)
        warnStack = ws
        setWarnings(warningsFor(cp, w, u.editing ? u.edit : command))
        rows.append(ws)
        if let why = cp["why"] as? String, !why.isEmpty {
            let a = NSMutableAttributedString(string: t("checkpoint.whoSays", ["who": w["who"] as? String ?? "The agent"]) + " ", attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx3")])
            a.append(NSAttributedString(string: why, attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")]))
            let l = cardText("", Fonts.pt(12.5), "tx2")
            l.attributedStringValue = a
            rows.append(l)
        }
        if u.refusing && !u.editing { return rows + refuseRows() }
        if u.editing {
            rows.append(hstack([button("runEdited", t("checkpoint.runEdited"), .primary) { [weak self] in self?.runEdited() },
                                button("cancel", t("checkpoint.cancel"), .normal) { [weak self] in self?.u.editing = false; self.map { $0.ctx.changed($0.id) } }, spring()], spacing: 6))
            rows.append(errorLine())
            rows.append(label(t("checkpoint.toldChanged", ["who": w["who"] as? String ?? "The agent"]), Fonts.pt(11.5), "tx3"))
            return rows
        }
        rows.append(hstack([button("run", cpFill(w["runLabel"] as? String ?? t("checkpoint.run"), w), .primary) { [weak self] in self.map { $0.ctx.answer($0.id, ["approve": true]) } },
                            button("edit", t("checkpoint.edit"), .normal) { [weak self] in
                                guard let self else { return }
                                self.u.editing = true; self.u.edit = command; self.u.error = nil
                                self.ctx.changed(self.id)
                            },
                            refuseButton(), spring()], spacing: 6))
        rows += [errorLine(), footer()]
        return rows
    }

    private func setWarnings(_ list: [[String: Any]]) {
        guard let ws = warnStack else { return }
        for v in ws.arrangedSubviews { ws.removeArrangedSubview(v); v.removeFromSuperview() }
        for x in list {
            let a = NSMutableAttributedString(string: (x["label"] as? String ?? "") + " ", attributes: [.font: Fonts.pt(12, .medium), .foregroundColor: Design.color("tx2")])
            a.append(NSAttributedString(string: x["text"] as? String ?? "", attributes: [.font: Fonts.pt(12, .medium), .foregroundColor: Design.color("you")]))
            let l = label("", Fonts.pt(12), "you", lines: 0, select: true)
            if bare { l.setContentCompressionResistancePriority(.init(200), for: .horizontal) } else { l.preferredMaxLayoutWidth = PanelView.width - 56 - 20 }
            l.attributedStringValue = a
            let row = hstack([Icon("warn", "you", size: 14), l], spacing: 6)
            row.alignment = .top
            ws.addArrangedSubview(row)
        }
        ws.isHidden = list.isEmpty
    }

    /// The editor's text, its changed part tinted (--chg).
    private func tint(_ tv: NSTextView, _ orig: String) {
        guard let ts = tv.textStorage else { return }
        let all = NSRange(location: 0, length: ts.length)
        ts.beginEditing()
        ts.removeAttribute(.backgroundColor, range: all)
        ts.addAttributes([.font: Fonts.mono(12), .foregroundColor: Design.color("tx")], range: all)
        if let r = changedRange(orig, tv.string), r.length > 0, NSMaxRange(r) <= ts.length { ts.addAttribute(.backgroundColor, value: Design.color("chg"), range: r) }
        ts.endEditing()
    }

    func runEdited() {
        let command = cp["command"] as? String ?? ""
        let v = (editor?.string ?? u.edit).replacingOccurrences(of: "\\s+$", with: "", options: .regularExpression)
        if v.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { if let e = editor { window?.makeFirstResponder(e) }; return }
        ctx.answer(id, v == command ? ["approve": true] : ["approve": true, "command": v])
    }

    private func secretRows() -> [NSView?] {
        let who = w["whoMid"] as? String ?? "the agent"
        let sec = cp["secret"] as? [String: Any] ?? [:]
        let toPane = sec["to"] as? String == "input"
        let noun = (w["secret"] as? [String: Any])?["noun"] as? String ?? "secret"
        var rows: [NSView?] = [header("key"), question()]
        if toPane {
            let pane = (sec["pane"] as? String).flatMap { ctx.paneName($0) ?? $0 } ?? (bare ? t("nd.itsTerminal") : "a pane")
            let s = t("checkpoint.typedInto", ["pane": pane])
            let a = NSMutableAttributedString(string: s, attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")])
            a.addAttributes([.foregroundColor: Design.color("tx"), .font: Fonts.pt(12.5, .medium)], range: (s as NSString).range(of: pane))
            let l = cardText("", Fonts.pt(12.5), "tx2"); l.attributedStringValue = a
            rows.append(l)
        } else {
            let cmd = cp["command"] as? String ?? ""
            let a = NSMutableAttributedString(string: t("checkpoint.secretFor", ["command": ""]), attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")])
            a.append(NSAttributedString(string: cmd, attributes: [.font: Fonts.mono(12), .foregroundColor: Design.color("tx")]))
            if let c = cp["cwd"] as? String {
                let cw = c.hasPrefix(NSHomeDirectory()) ? "~" + c.dropFirst(NSHomeDirectory().count) : c
                a.append(NSAttributedString(string: t("checkpoint.secretIn", ["cwd": String(cw)]), attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")]))
            }
            if sec["to"] as? String == "env", let env = sec["env"] as? String {
                a.append(NSAttributedString(string: t("checkpoint.secretAs", ["env": env]), attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")]))
            }
            let l = cardText("", Fonts.pt(12.5), "tx2"); l.attributedStringValue = a
            rows.append(l)
        }
        // What was typed before this card was built (a click elsewhere, a new board state): in its field again.
        let box = SecretBox(t("checkpoint.secretPaste", ["noun": noun]), reveal: u.reveal, text: u.secret)
        box.secure.isEnabled = !u.busy
        box.shown.isEnabled = !u.busy
        box.onSend = { [weak self] in self?.sendSecret() }
        box.onChange = { [weak u] s in u?.secret = s }
        box.eye.run = { [weak self, weak box] in box?.toggle(); self?.u.reveal = box?.reveal ?? false }
        secret = box
        focusView = box.field
        rows.append(box)
        let prom = { (s: String) -> NSView in
            let l = label(s, Fonts.pt(12), "tx2", lines: 0)
            if self.bare { l.setContentCompressionResistancePriority(.init(200), for: .horizontal) } else { l.preferredMaxLayoutWidth = PanelView.width - 56 - 20 }
            let r = hstack([Icon("lock", "ok", size: 13), l], spacing: 7)
            r.alignment = .top
            return r
        }
        rows.append(vstack([prom(toPane ? t("checkpoint.toProgram", ["who": who]) : t("checkpoint.toCommand", ["who": who])), prom(t("checkpoint.notKept"))], spacing: 4))
        let send = button("secretSend", t("checkpoint.secretSend"), .primary) { [weak self] in self?.sendSecret() }
        let not = button("notNow", t("checkpoint.notNow"), .ghost) { [weak self] in
            guard let self else { return }
            self.secret?.clear()
            self.ctx.answer(self.id, ["decline": true])
        }
        if bare { for b in [send, not] { b.titleSize = 14; b.titleWeight = .semibold } }
        rows.append(hstack([send, not, spring()], spacing: bare ? 8 : 6))
        rows += [errorLine(), footer()]
        return rows
    }

    /// The only place the secret leaves its field: straight into the answer.
    func sendSecret() {
        guard let box = secret else { return }
        if box.problem != nil { if box.field.currentEditor() == nil { window?.makeFirstResponder(box.field) }; return }
        ctx.answer(id, ["secret": box.take()])
    }

    private func driveRows() -> [NSView?] {
        let d = w["drive"] as? [String: Any] ?? [:]
        let who = w["who"] as? String ?? "The agent"
        var rows: [NSView?] = [header("keyboard", heading: "\(who) \(d["wants"] as? String ?? "")"), cardText(cpFill(d["title"] as? String ?? "", w), Fonts.pt(14, .semibold))]
        let pane = d["pane"] as? String ?? ""
        // Pane: its name and what it is; who asks, when it was opened, where (driveCard's kv).
        let facts = ctx.driveFacts(cp)
        let paneLine = NSMutableAttributedString(string: pane, attributes: [.font: Fonts.pt(12.5, .semibold), .foregroundColor: Design.color("tx")])
        if let w = facts?.what, !w.isEmpty { paneLine.append(NSAttributedString(string: ", \(w)", attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx")])) }
        let pl = cardText("", Fonts.pt(12.5))
        pl.attributedStringValue = paneLine
        var pairs: [(String, NSView)] = [(t("checkpoint.pane"), pl)]
        if let s = facts?.session { pairs.append((t("checkpoint.asks"), cardText(t("checkpoint.asksIn", ["who": who, "session": s]), Fonts.pt(12.5)))) }
        if let o = facts?.opened { pairs.append((t("checkpoint.opened"), cardText(o, Fonts.pt(12.5)))) }
        if let f = facts?.folder { pairs.append((t("checkpoint.folder"), cardText(f, Fonts.mono(11.5)))) }
        rows.append(kv(pairs, keyWidth: 60))
        let input = (cp["drive"] as? [String: Any])?["input"] as? String ?? ""
        if !input.isEmpty, d["action"] as? String != "type" { rows.append(commandBlock(input)) }
        if !input.isEmpty, d["action"] as? String == "type" {
            // What it would press: its text, and each key as a chip (Enter, Ctrl C).
            rows.append(label(t("checkpoint.wouldPress"), Fonts.pt(12, Fonts.w650), "tx2"))
            let keys = cardText("", Fonts.mono(12))
            keys.attributedStringValue = PanelView.keysText(PanelView.keyParts(input), font: Fonts.mono(12), color: "tx")
            rows.append(boxed(keys, fill: "card2", radius: 7, insets: NSEdgeInsets(top: 8, left: 10, bottom: 8, right: 10)))
        }
        if let why = (cp["drive"] as? [String: Any])?["reason"] as? String { rows.append(cardText("\(t("checkpoint.whoSays", ["who": who])) \(why)", Fonts.pt(12.5), "tx2")) }
        var list: [NSView] = []
        let opt = { [self] (n: Int, text: String, sub: String?, reply: [String: Any], no: Bool) in
            let r = OptRow(n, text, sub: sub, no: no) { [weak self] in self.map { $0.ctx.answer($0.id, reply) } }
            r.enabled = !u.busy
            opts["\(n)"] = r
            list.append(r)
        }
        opt(1, d["once"] as? String ?? "Allow once", nil, ["approve": true, "allow": "once"], false)
        if let s = d["session"] as? String { opt(2, s, d["sessionSub"] as? String, ["approve": true, "allow": "session"], false) }
        opt(d["session"] is String ? 3 : 2, t("checkpoint.refuse"), nil, ["decline": true], true)
        rows.append(vstack(list, spacing: 6))
        // Mid-sentence: the hub's whoMid ("the agent"), never who ("The agent").
        let f = SendField(t("checkpoint.tellElse", ["who": w["whoMid"] as? String ?? "the agent"]), text: u.reason, lines: 4, own: true)
        f.onChange = { [weak self] s in self?.u.reason = s }
        f.onSend = { [weak self] s in self.map { $0.ctx.answer($0.id, ["decline": true, "reason": String(s.prefix(1000))]) } }
        sendField = f
        rows += [f, errorLine(), footer()]
        return rows
    }

    private func pickRows() -> [NSView?] {
        let vs = cp["variants"] as? [[String: Any]] ?? []
        let names = w["variants"] as? [[String: Any]] ?? []
        let rec = DeskView.recommended(cp)
        var rows: [NSView?] = [header("pick", short: true), question(), DeskView.recLine(cp, size: 12.5)]
        var cells: [NSView] = []
        for (n, v) in vs.enumerated() {
            let letter = n < names.count ? names[n]["letter"] as? String ?? "\(n + 1)" : "\(n + 1)"
            let name = (n < names.count ? names[n]["name"] as? String : nil) ?? v["label"] as? String ?? ""
            let img = CoverImage()
            img.radius = 6
            img.fillColor = Design.color("card2")
            img.toolTip = t("pick.lookTip", ["name": name])
            img.onClick = { [weak self] in self.map { $0.ctx.openPicker($0.id, n) } }
            img.setAccessibilityRole(.button)
            img.setAccessibilityLabel(name)
            img.translatesAutoresizingMaskIntoConstraints = false
            img.heightAnchor.constraint(equalTo: img.widthAnchor, multiplier: 10.0 / 16).isActive = true
            // Read once (HubClient.picture): a card built again draws them at once. A video (or a page
            // that holds one) shows its first frame with the play mark; a click plays it up close.
            // One this Mac cannot play shows the still that says so, with no play mark (PickVideo.swift showPickVariant).
            showPickVariant(img, cp, n, hub: ctx.hub)
            if pickVideoPath(cp, n) != nil { img.toolTip = t("pick.playTip", ["name": name]) }
            tiles.append(img)
            let frame = Box(ring: "sep", radius: 6)
            frame.translatesAutoresizingMaskIntoConstraints = false
            frame.addSubview(img)
            let badge = boxed(label(letter, Fonts.pt(10.5, .bold), ""), fill: nil, radius: 5, insets: NSEdgeInsets(top: 1, left: 5, bottom: 1, right: 5))
            // The variant the agent recommends: its letter on blue.
            badge.rawFill = n == rec ? Design.color("work") : NSColor(srgbRed: 20 / 255, green: 20 / 255, blue: 22 / 255, alpha: 0.82)
            (badge.subviews.first as? NSTextField)?.textColor = .white
            frame.addSubview(badge)
            NSLayoutConstraint.activate([img.leadingAnchor.constraint(equalTo: frame.leadingAnchor), img.trailingAnchor.constraint(equalTo: frame.trailingAnchor),
                                         img.topAnchor.constraint(equalTo: frame.topAnchor), img.bottomAnchor.constraint(equalTo: frame.bottomAnchor),
                                         badge.leadingAnchor.constraint(equalTo: frame.leadingAnchor, constant: 5), badge.topAnchor.constraint(equalTo: frame.topAnchor, constant: 5)])
            let cap = label("\(letter). \(name)", Fonts.pt(12), "tx2")
            cells.append(vstack([frame, cap], spacing: 5))
        }
        let openB = button("openPicker", t("pick.openSide"), .primary) { [weak self] in self.map { $0.ctx.openPicker($0.id, nil) } }
        let open = vstack([openB, label(t("pick.orPress", ["keys": vs.indices.map { "\($0 + 1)" }.joined(separator: ", ")]), Fonts.pt(11.5), "tx3")], spacing: 6)
        open.alignment = .centerX
        if vs.count % 2 == 1 { cells.append(vstack([spring(), open, spring()], spacing: 0)) }
        var grid: [NSView] = []
        var i = 0
        while i < cells.count {
            let a = cells[i], b = i + 1 < cells.count ? cells[i + 1] : NSView()
            let r = NSStackView(views: [a, b])
            r.orientation = .horizontal
            r.distribution = .fillEqually
            r.alignment = .top
            r.spacing = 8
            grid.append(r)
            i += 2
        }
        rows.append(vstack(grid, spacing: 8))
        if vs.count % 2 == 0 { rows.append(hstack([open, spring()], spacing: 0)) }
        // Or none of them, in words: the ask card's own field and route (askRows), the words back to the agent in
        // place of a label, as an ask's free text comes back (ravenryd takes text on a pick).
        let f = SendField(t("checkpoint.ownWords"), text: u.draft, lines: 4, own: true)
        f.onChange = { [weak self] s in self?.u.draft = s }
        f.onSend = { [weak self] s in self?.sendWords(s) }
        f.field.isEnabled = !u.busy
        sendField = f
        rows += [f, errorLine(), footer()]
        return rows
    }

    private func otherRows() -> [NSView?] {
        var rows: [NSView?] = [header("ask"), question(), body(), cardText(t("checkpoint.unknownKind"), Fonts.pt(12.5), "tx2")]
        if u.refusing { return rows + refuseRows() }
        rows += [hstack([refuseButton(), spring()], spacing: 0), errorLine(), footer()]
        return rows
    }

    // MARK: after

    private func afterRows() -> [NSView?] {
        let a = w["after"] as? [String: Any] ?? [:]
        let ok = a["ok"] as? Bool ?? false
        return [hstack([Icon(ok ? "done" : "ended", ok ? "ok" : "tx2", size: 14), label(cpFill(a["head"] as? String ?? "", w), Fonts.pt(12, Fonts.w650), ok ? "ok" : "tx2"), spring(),
                        label(When.clock(a["at"] as? String), Fonts.pt(12, .medium), "tx3")], spacing: 7),
                (a["small"] as? String).map { cardText($0, Fonts.pt(12), "tx3") },
                (a["big"] as? String).map { cardText($0, Fonts.pt(14, .semibold)) },
                (a["command"] as? String).map { commandBlock($0, muted: true) },
                cardText(cpFill(a["text"] as? String ?? "", w), Fonts.pt(12.5), "tx2"),
                showRunLink()]
    }

    /// An approved command that ran in a pane of this window, running or ended: Show in the terminal (afterCard's showRun).
    private func showRunLink() -> NSView? {
        guard let pane = (cp["run"] as? [String: Any])?["pane"] as? String ?? (w["after"] as? [String: Any])?["runPane"] as? String, cp["machine"] == nil || cp["machine"] is NSNull,
              ctx.paneName(pane) != nil || (cp["run"] as? [String: Any])?["exit"] != nil else { return nil }
        let b = button("showRun", t("checkpoint.showRun"), .link) { [weak self] in _ = self?.ctx.showPane(pane) }
        return hstack([b, spring()], spacing: 0)
    }
}
