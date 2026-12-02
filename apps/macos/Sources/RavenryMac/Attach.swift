// Pictures and files pasted, dropped or chosen where the person talks to a
// session.
//
// - A terminal pane (TerminalView.paste(from:)): a picture's own data on the
//   pasteboard and no words (a screenshot copied with Ctrl+Shift+Cmd+4) is
//   saved as a PNG in Ravenry's cache (PastedPictures) and its path pasted as
//   a dropped file's, which the coding assistants take as the picture.
// - The box under a session's chat on the Desk, and on its project's page
//   (the attach picture A, as on the phone): the photo button at its left
//   chooses files; Cmd+V with a picture (an image file copied, or a picture's
//   own data) or files on the pasteboard adds them, words stay a paste of
//   words; a picture or file dropped on the box adds it. Each is saved at
//   once in the session's project .inbox (POST /api/inbox/<project>, the
//   composer's route), shown over the words with its remove mark while it
//   saves, and sent with the words (POST /api/desk/reply `paths`); the chat
//   shows it in the person's bubble at once, then from the transcript.

import AppKit

/// Pictures pasted into a terminal as files: ~/Library/Caches/Ravenry/Pasted, the ones older than a week removed.
enum PastedPictures {
    static var folder: URL { URL(fileURLWithPath: AppInstall.shared.home).appendingPathComponent("Library/Caches/Ravenry/Pasted") }
    private static var n = 0

    /// Saves PNG bytes as a new file there; nil when it cannot be written.
    static func save(_ png: Data) -> URL? {
        let fm = FileManager.default
        let dir = folder
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        prune(dir)
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyyMMdd-HHmmss"
        n += 1
        let u = dir.appendingPathComponent("pasted-\(f.string(from: Date()))-\(getpid())-\(n).png")
        do { try png.write(to: u, options: .atomic) } catch { return nil }
        return u
    }

    private static func prune(_ dir: URL) {
        let fm = FileManager.default
        let old = Date().addingTimeInterval(-7 * 86400)
        for u in (try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.contentModificationDateKey])) ?? [] where u.pathExtension == "png" {
            if let d = (try? u.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate, d < old { try? fm.removeItem(at: u) }
        }
    }
}

/// One picture or file added to a session's box: saving in its project's .inbox, then its saved path.
final class DeskPick {
    let id: Int
    let name: String
    let size: Int
    /// A picture's own copy, drawn over the words and in the chat until the transcript has it.
    let image: NSImage?
    var path: String?
    var saving = true
    init(id: Int, name: String, size: Int, image: NSImage?) { self.id = id; self.name = name; self.size = size; self.image = image }
}

enum DeskAttach {
    /// What each session's box holds, by its key, kept across the Desk's draws.
    static var picks: [String: [DeskPick]] = [:]
    /// A send asked for while a pick still saves, by session key: run once the last one is saved.
    static var waiting: [String: () -> Void] = [:]
    /// The pasteboard Cmd+V reads in a session's box (the self-test's own, never the person's clipboard there).
    static var pasteboard = NSPasteboard.general
    /// The photo button's file panel (the self-test answers it itself).
    static var choose: ((NSWindow, @escaping ([URL]) -> Void) -> Void) = { w, done in
        let p = NSOpenPanel()
        p.canChooseFiles = true
        p.canChooseDirectories = false
        p.allowsMultipleSelection = true
        p.beginSheetModal(for: w) { r in done(r == .OK ? p.urls : []) }
    }
    /// The photo buttons drawn, by session key (the self-test presses them).
    static var photoButtons: [String: DeskPhotoButton] = [:]
    static var count = 0

    /// Puts what was added at the top of a reply box (DeskSayBox, DeskSteerBox), over its words: its field's top
    /// constraint on the box moves under it.
    static func putOver(_ strip: NSView, in box: NSView, field: NSView) {
        guard let top = box.constraints.first(where: { ($0.firstItem as? NSView) === field && $0.firstAttribute == .top && ($0.secondItem as? NSView) === box }) else { return }
        let gap = top.constant
        top.isActive = false
        strip.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(strip)
        NSLayoutConstraint.activate([strip.leadingAnchor.constraint(equalTo: field.leadingAnchor), strip.topAnchor.constraint(equalTo: box.topAnchor, constant: max(4, gap - 4)),
                                     strip.trailingAnchor.constraint(equalTo: box.trailingAnchor, constant: -14), field.topAnchor.constraint(equalTo: strip.bottomAnchor, constant: 10)])
    }

    private static func fileURLs(_ pb: NSPasteboard) -> [URL] {
        pb.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []
    }

    /// What a pasteboard holds to add: its files (any kind, folders left out), else a picture's own data
    /// (IdeaPage.pictures: a screenshot copied, a picture copied in an app).
    static func items(_ pb: NSPasteboard) -> [(String, () -> Data?)] {
        let urls = fileURLs(pb)
        if !urls.isEmpty {
            return urls.filter { u in
                var dir: ObjCBool = false
                return FileManager.default.fileExists(atPath: u.path, isDirectory: &dir) && !dir.boolValue
            }.map { u in (u.lastPathComponent, { try? Data(contentsOf: u) }) }
        }
        return IdeaPage.pictures(pb)
    }

    /// Whether Cmd+V (or a drop) adds rather than types: files on the pasteboard (a file copied carries its name as
    /// words too), or a picture and no words.
    static func takes(_ pb: NSPasteboard) -> Bool {
        if !fileURLs(pb).isEmpty { return true }
        return pb.string(forType: .string) == nil && pb.availableType(from: [.png, .tiff]) != nil
    }
}

/// The field editor of a box that takes pictures: Cmd+V (Edit, Paste) with files or a picture and no words on the
/// pasteboard adds them, and so does a file or picture dropped while the box is typed in. Words paste and drop as words.
final class DeskPicsEditor: NSTextView {
    private var field: DeskField? { delegate as? DeskField }
    private var adds: (([(String, () -> Data?)]) -> Void)? { field?.onPictures }

    override func paste(_ sender: Any?) {
        let pb = DeskAttach.pasteboard
        if let add = adds, DeskAttach.takes(pb) {
            let items = DeskAttach.items(pb)
            if !items.isEmpty { add(items); return }
        }
        if pb === NSPasteboard.general { return super.paste(sender) }
        if let s = pb.string(forType: .string) { insertText(s, replacementRange: selectedRange()) }
    }
    override func validateMenuItem(_ item: NSMenuItem) -> Bool {
        if item.action == #selector(paste(_:)) {
            let pb = DeskAttach.pasteboard
            if adds != nil, DeskAttach.takes(pb) { return true }
            if pb !== NSPasteboard.general { return pb.string(forType: .string) != nil }
        }
        return super.validateMenuItem(item)
    }
    private func dropTakes(_ s: NSDraggingInfo) -> Bool { adds != nil && DeskAttach.takes(s.draggingPasteboard) }
    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { dropTakes(s) ? .copy : super.draggingEntered(s) }
    override func draggingUpdated(_ s: NSDraggingInfo) -> NSDragOperation { dropTakes(s) ? .copy : super.draggingUpdated(s) }
    override func performDragOperation(_ s: NSDraggingInfo) -> Bool {
        guard dropTakes(s), let add = adds else { return super.performDragOperation(s) }
        let items = DeskAttach.items(s.draggingPasteboard)
        if items.isEmpty { return false }
        add(items)
        return true
    }
}

/// A Desk field's cell: its own field editor (DeskPicsEditor) when its field takes pictures, else the window's.
final class DeskFieldCell: NSTextFieldCell {
    private var editor: DeskPicsEditor?
    override func fieldEditor(for controlView: NSView) -> NSTextView? {
        guard (controlView as? DeskField)?.onPictures != nil else { return nil }
        if editor == nil {
            let e = DeskPicsEditor()
            e.isFieldEditor = true
            e.isRichText = false
            e.importsGraphics = false
            e.allowsUndo = true
            editor = e
        }
        return editor
    }
}

/// The box's row (the photo button and the box): a picture or file dropped anywhere on it is added.
final class DeskDropRow: NSView {
    var onItems: (([(String, () -> Data?)]) -> Void)?
    init(_ content: NSView) {
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        content.translatesAutoresizingMaskIntoConstraints = false
        addSubview(content)
        NSLayoutConstraint.activate([content.leadingAnchor.constraint(equalTo: leadingAnchor), content.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     content.topAnchor.constraint(equalTo: topAnchor), content.bottomAnchor.constraint(equalTo: bottomAnchor)])
        registerForDraggedTypes([.fileURL, .png, .tiff])
    }
    required init?(coder: NSCoder) { fatalError() }
    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { onItems != nil && DeskAttach.takes(s.draggingPasteboard) ? .copy : [] }
    override func draggingUpdated(_ s: NSDraggingInfo) -> NSDragOperation { draggingEntered(s) }
    override func performDragOperation(_ s: NSDraggingInfo) -> Bool {
        guard let add = onItems, DeskAttach.takes(s.draggingPasteboard) else { return false }
        let items = DeskAttach.items(s.draggingPasteboard)
        if items.isEmpty { return false }
        add(items)
        return true
    }
}

/// The square photo button at the box's left (the attach picture A): the camera in blue on the raised grey.
final class DeskPhotoButton: NSButton {
    var onPress: (() -> Void)?
    init(side: CGFloat) {
        super.init(frame: NSRect(x: 0, y: 0, width: side, height: side))
        isBordered = false
        title = ""
        setButtonType(.momentaryChange)
        target = self
        action = #selector(fire)
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: side).isActive = true
        heightAnchor.constraint(equalToConstant: side).isActive = true
        setAccessibilityLabel(t("desk.chatAddFile"))
        toolTip = t("desk.chatAddFile")
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    @objc private func fire() { onPress?() }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let well = Design.color("card2")
            (isHighlighted ? well.blended(withFraction: 0.12, of: .black) ?? well : well).setFill()
            NSBezierPath(roundedRect: bounds, xRadius: 12, yRadius: 12).fill()
            DeskMarks.image("camera", hex: DeskMarks.hex(Design.color("work")), size: 21)?.draw(in: NSRect(x: (bounds.width - 21) / 2, y: (bounds.height - 21) / 2, width: 21, height: 21),
                                                                                                from: .zero, operation: .sourceOver, fraction: isEnabled ? 1 : 0.5, respectFlipped: true, hints: nil)
        }
    }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .pointingHand) }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

/// One thing added, over the words: a picture small and whole, any other file its mark, name and size; the remove
/// mark on its corner. Faint while it saves.
final class DeskAttachTile: Flipped {
    let pick: DeskPick
    let remove: DeskRemoveMark
    init(_ p: DeskPick, onRemove: @escaping () -> Void) {
        pick = p
        remove = DeskRemoveMark(t("desk.chatRemoveFile", ["name": p.name]))
        remove.onPress = onRemove
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        let body: NSView
        if let img = p.image {
            let th = DeskThumb(height: 64, maxWidth: 140, ring: "sep", ringWidth: 1)
            th.image = img
            th.setAccessibilityLabel(t("desk.chatPicture", ["name": p.name]))
            body = th
        } else {
            let mark = DeskMark("doc", "tx2", size: 15)
            let size = ByteCountFormatter.string(fromByteCount: Int64(p.size), countStyle: .file)
            let name = label(p.name, Fonts.pt(12.5, .medium), "tx")
            name.lineBreakMode = .byTruncatingMiddle
            name.widthAnchor.constraint(lessThanOrEqualToConstant: 180).isActive = true
            body = boxed(hstack([mark, name, DK.small(size, "tx3", 11.5)], spacing: 6), fill: "card2", ring: "sep", radius: 8, insets: NSEdgeInsets(top: 8, left: 10, bottom: 8, right: 12))
        }
        body.translatesAutoresizingMaskIntoConstraints = false
        body.alphaValue = p.saving ? 0.55 : 1
        addSubview(body)
        remove.translatesAutoresizingMaskIntoConstraints = false
        addSubview(remove)
        NSLayoutConstraint.activate([body.leadingAnchor.constraint(equalTo: leadingAnchor), body.bottomAnchor.constraint(equalTo: bottomAnchor),
                                     body.topAnchor.constraint(equalTo: topAnchor, constant: 7), body.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -7),
                                     remove.centerXAnchor.constraint(equalTo: body.trailingAnchor, constant: -2), remove.centerYAnchor.constraint(equalTo: body.topAnchor, constant: 2)])
        setAccessibilityElement(false)
    }
    required init?(coder: NSCoder) { fatalError() }
}

/// The remove mark on a tile's corner: a white cross on a dark round.
final class DeskRemoveMark: NSButton {
    var onPress: (() -> Void)?
    init(_ words: String) {
        super.init(frame: NSRect(x: 0, y: 0, width: 22, height: 22))
        isBordered = false
        title = ""
        setButtonType(.momentaryChange)
        target = self
        action = #selector(fire)
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: 22).isActive = true
        heightAnchor.constraint(equalToConstant: 22).isActive = true
        setAccessibilityLabel(words)
        toolTip = words
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    @objc private func fire() { onPress?() }
    func press() { onPress?() }
    override func draw(_ r: NSRect) {
        NSColor(white: 0.16, alpha: isHighlighted ? 1 : 0.92).setFill()
        NSBezierPath(ovalIn: bounds.insetBy(dx: 0.5, dy: 0.5)).fill()
        NSColor(white: 1, alpha: 0.35).setStroke()
        let ring = NSBezierPath(ovalIn: bounds.insetBy(dx: 0.5, dy: 0.5))
        ring.lineWidth = 1
        ring.stroke()
        DeskMarks.image("cross", hex: "#FFFFFF", size: 12)?.draw(in: NSRect(x: 5, y: 5, width: 12, height: 12), from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
    }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .pointingHand) }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
}

extension DeskView {
    /// The box's row for a session (the attach picture A): the photo button at its left, as tall as the box's one line,
    /// then the box (a DeskSayBox or DeskSteerBox, its field `fields["say:<key>"]`) with what was added drawn over its
    /// words, then `trailing` (Stop). Cmd+V in its field, a drop on the row and the photo button add; Return sends with
    /// nothing typed once something was added.
    func attachRow(_ x: HubDeskSession, box: NSView, trailing: NSView? = nil) -> NSView {
        let k = x.key
        let f = fields["say:\(k)"]
        f?.onPictures = { [weak self] items in self?.attach(x, items) }
        f?.sendEmpty = { !(DeskAttach.picks[k] ?? []).isEmpty }
        let photo = DeskPhotoButton(side: 46)
        photo.onPress = { [weak self, weak photo] in
            guard let self, let w = photo?.window ?? self.window else { return }
            self.log.append("attach choose \(k)")
            DeskAttach.choose(w) { [weak self] urls in
                guard let self, !urls.isEmpty else { return }
                self.attach(x, urls.map { u in (u.lastPathComponent, { try? Data(contentsOf: u) }) })
            }
        }
        photo.isEnabled = !busy.contains("say:\(k)")
        DeskAttach.photoButtons[k] = photo
        let picks = DeskAttach.picks[k] ?? []
        if !picks.isEmpty, let f {
            // On as many lines as they need, each whole.
            let strip = FlowRow(picks.map { p in DeskAttachTile(p) { [weak self] in self?.unpick(k, p.id) } }, right: [], gap: 10, lineGap: 8)
            DeskAttach.putOver(strip, in: box, field: f)
        }
        let row = hstack([photo, box, trailing], spacing: 8)
        row.alignment = .bottom
        let well = DeskDropRow(row)
        well.onItems = { [weak self] items in self?.attach(x, items) }
        return well
    }

    /// Adds pictures or files to a session's box: each saved at once in its project's .inbox (POST /api/inbox/<project>),
    /// shown over the words while it saves; one the hub refuses goes, in words. A send held for them goes once they are saved.
    func attach(_ x: HubDeskSession, _ items: [(String, () -> Data?)]) {
        let k = x.key, pid = x.project
        guard let h = host else { return }
        for (name, read) in items {
            guard let data = read() else { failed("say:\(k)", t("desk.chatSaveFailed", ["name": name, "why": t("desk.chatNotRead")])); continue }
            DeskAttach.count += 1
            let p = DeskPick(id: DeskAttach.count, name: name, size: data.count, image: NSImage(data: data).flatMap { $0.isValid ? $0 : nil })
            DeskAttach.picks[k, default: []].append(p)
            log.append("attach \(k) \(name)")
            h.hub.postBytes("/api/inbox/\(pid.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? pid)", data, filename: name) { [weak self] code, j in
                p.saving = false
                if code == 200, let path = j["path"] as? String {
                    p.path = path
                    self?.log.append("attach saved \(k) \(path)")
                } else {
                    DeskAttach.picks[k]?.removeAll { $0 === p }
                    self?.failed("say:\(k)", t("desk.chatSaveFailed", ["name": name, "why": j["error"] as? String ?? "\(code)"]))
                }
                self?.attachChanged(k)
            }
        }
        attachChanged(k)
    }

    /// The remove mark pressed: off the box (its saved copy stays in the .inbox, as on the phone).
    func unpick(_ k: String, _ id: Int) {
        DeskAttach.picks[k]?.removeAll { $0.id == id }
        log.append("attach removed \(k) \(id)")
        attachChanged(k)
    }

    private func attachChanged(_ k: String) {
        if !(DeskAttach.picks[k] ?? []).contains(where: { $0.saving }), let go = DeskAttach.waiting.removeValue(forKey: k) { go() }
        signature = ""
        update(current)
    }

    /// Said to a session from its box: the words and what was added (POST /api/desk/reply `text`, `paths`), shown in
    /// its chat at once with the pictures; while one still saves it goes once saved. Refused: the words and what was
    /// added go back in the box.
    func sayTo(_ x: HubDeskSession, key: String, _ said: String) {
        let k = x.key
        let text = String(said.trimmingCharacters(in: .whitespacesAndNewlines).prefix(8000))
        let picks = DeskAttach.picks[k] ?? []
        guard !text.isEmpty || !picks.isEmpty else { return }
        if picks.contains(where: { $0.saving }) {
            DeskAttach.waiting[k] = { [weak self] in self?.sayTo(x, key: key, said) }
            log.append("attach send waits \(k)")
            return
        }
        DeskAttach.picks[k] = nil
        let files: [[String: Any]] = picks.map { p in ["name": p.name, "size": p.size, "type": p.image != nil ? "image/png" : "", "local": p.image as Any] }
        let c = chat?.key == k ? chat : nil
        c?.sent(text, files: files)
        var body: [String: Any] = ["text": text]
        if !picks.isEmpty { body["paths"] = picks.compactMap(\.path) }
        reply(x, body, said: said + picks.map { " [\($0.name)]" }.joined(), key: key) { [weak c] ok in
            if ok { return }
            c?.unsent(text)
            DeskAttach.picks[k] = picks + (DeskAttach.picks[k] ?? [])
        }
    }
}
