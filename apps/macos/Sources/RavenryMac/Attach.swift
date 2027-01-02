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
//   A file is sent from its place on disk (HubUpload), never read whole
//   here, so a video of any size goes: its tile says how much is sent ("37%
//   of 315 MB") over a bar while it goes, and words sent meanwhile wait for
//   it. One the hub refuses says why in the box's red band, with Try again.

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

/// One thing to add to a session's box: a file on disk (sent from there, never read whole here), or a picture's own
/// bytes (a screenshot copied).
struct DeskAddItem {
    let name: String
    let url: URL?
    let read: () -> Data?
    static func file(_ u: URL) -> DeskAddItem { DeskAddItem(name: u.lastPathComponent, url: u, read: { try? Data(contentsOf: u) }) }
}

/// A session's box as drawn last, and its field (DeskAttach.boxes).
final class DeskPicksPlace {
    weak var box: NSView?
    weak var field: NSView?
    init(_ box: NSView, _ field: NSView) { self.box = box; self.field = field }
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
    /// The bytes the hub has so far while it saves; `onProgress` redraws its tile alone (never the Desk).
    var sent: Int64 = 0
    var onProgress: (() -> Void)?
    /// Its upload, stopped when it is taken off the box while it saves.
    var task: URLSessionTask?
    init(id: Int, name: String, size: Int, image: NSImage?) { self.id = id; self.name = name; self.size = size; self.image = image }
}

extension HubClient {
    /// POST a file from disk (POST /api/inbox/<project>), streamed by URLSession from the file, never read whole: its
    /// name in X-Filename. `progress(sent, total)` on the main thread as it goes, at most ten times a second; `done` with
    /// the hub's answer once it has the file whole, or the transport's error in words. Nothing with
    /// RAVENRY_MAC_HUB_READONLY=1.
    @discardableResult
    func postFile(_ path: String, _ file: URL, filename: String, progress: @escaping (Int64, Int64) -> Void, _ done: @escaping (Int, [String: Any]) -> Void) -> URLSessionTask? {
        guard ProcessInfo.processInfo.environment["RAVENRY_MAC_HUB_READONLY"] != "1" else { done(0, ["error": "This window is read only (RAVENRY_MAC_HUB_READONLY)."]); return nil }
        guard let b = base, let u = URL(string: b.absoluteString + path) else { done(0, ["error": "No board."]); return nil }
        var r = URLRequest(url: u)
        r.httpMethod = "POST"
        // The time with nothing sent or answered: the hub passes a file for another machine on at its pace.
        r.timeoutInterval = 300
        r.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        r.setValue("1", forHTTPHeaderField: "X-Ravenry")
        r.setValue(filename.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "file", forHTTPHeaderField: "X-Filename")
        let task = HubUpload.session.uploadTask(with: r, fromFile: file)
        HubUpload.shared.start(task, progress: progress) { d, resp, e in
            var j = d.flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] } ?? [:]
            if j["error"] == nil, let e { j["error"] = HubUpload.words(e) }
            done((resp as? HTTPURLResponse)?.statusCode ?? 0, j)
        }
        return task
    }
}

/// The uploads of files from disk: one session (no limit on a whole upload's time) whose delegate tells each task's
/// progress and answer on the main thread.
final class HubUpload: NSObject, URLSessionDataDelegate {
    static let shared = HubUpload()
    static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForResource = 7 * 24 * 3600
        c.httpCookieStorage = nil
        return URLSession(configuration: c, delegate: shared, delegateQueue: nil)
    }()
    private final class Run { var progress: (Int64, Int64) -> Void; var done: (Data?, URLResponse?, Error?) -> Void; var data = Data(); var told = Date.distantPast
        init(_ p: @escaping (Int64, Int64) -> Void, _ d: @escaping (Data?, URLResponse?, Error?) -> Void) { progress = p; done = d } }
    private var runs: [Int: Run] = [:]
    private let lock = NSLock()

    func start(_ task: URLSessionTask, progress: @escaping (Int64, Int64) -> Void, done: @escaping (Data?, URLResponse?, Error?) -> Void) {
        lock.withLock { runs[task.taskIdentifier] = Run(progress, done) }
        task.resume()
    }
    func urlSession(_ s: URLSession, task: URLSessionTask, didSendBodyData _: Int64, totalBytesSent sent: Int64, totalBytesExpectedToSend total: Int64) {
        guard let run = lock.withLock({ runs[task.taskIdentifier] }) else { return }
        let now = Date()
        guard now.timeIntervalSince(run.told) >= 0.1 || sent >= total else { return }
        run.told = now
        DispatchQueue.main.async { run.progress(sent, total) }
    }
    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        lock.withLock { runs[dataTask.taskIdentifier]?.data.append(data) }
    }
    func urlSession(_ s: URLSession, task: URLSessionTask, didCompleteWithError e: Error?) {
        guard let run = lock.withLock({ runs.removeValue(forKey: task.taskIdentifier) }) else { return }
        let resp = task.response
        DispatchQueue.main.async { run.done(run.data.isEmpty ? nil : run.data, resp, e) }
    }

    /// A transport's failure, as the box says it after "Could not save <name>:".
    static func words(_ e: Error) -> String {
        let u = e as? URLError
        switch u?.code {
        case .cancelled?: return t("desk.chatSaveStopped")
        case .fileDoesNotExist?, .noPermissionsToReadFile?, .cannotOpenFile?: return t("desk.chatNotRead")
        case .networkConnectionLost?, .cannotConnectToHost?, .timedOut?, .notConnectedToInternet?: return t("desk.chatSaveCut")
        default: return e.localizedDescription
        }
    }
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
    /// Each session's box drawn last and its field, by session key: what was added is drawn again over it in place.
    static var boxes: [String: DeskPicksPlace] = [:]
    static var count = 0

    /// Puts what was added at the top of a reply box (DeskSayBox, DeskSteerBox), over its words: its field's top
    /// constraint on the box moves under it.
    static func putOver(_ strip: NSView, in box: NSView, field: NSView) {
        guard let top = box.constraints.first(where: { ($0.firstItem as? NSView) === field && $0.firstAttribute == .top && ($0.secondItem as? NSView) === box }) else { return }
        top.isActive = false
        place(strip, in: box, field: field, gap: top.constant)
    }

    /// The strip over the field, the box's own gap kept in its name (so it can go back when the strip goes).
    private static func place(_ strip: NSView, in box: NSView, field: NSView, gap: CGFloat) {
        strip.identifier = NSUserInterfaceItemIdentifier("desk-picks|\(gap)")
        strip.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(strip)
        NSLayoutConstraint.activate([strip.leadingAnchor.constraint(equalTo: field.leadingAnchor), strip.topAnchor.constraint(equalTo: box.topAnchor, constant: max(4, gap - 4)),
                                     strip.trailingAnchor.constraint(equalTo: box.trailingAnchor, constant: -14), field.topAnchor.constraint(equalTo: strip.bottomAnchor, constant: 10)])
    }

    /// What was added over a box drawn again in place (`strip`, nil when nothing is): the old strip goes with its
    /// constraints, the new one takes its place, or the field goes back to the box's top.
    static func replaceStrip(in box: NSView, field: NSView, with strip: NSView?) {
        var gap: CGFloat?
        if let old = box.subviews.first(where: { $0.identifier?.rawValue.hasPrefix("desk-picks|") == true }) {
            gap = Double(old.identifier!.rawValue.dropFirst("desk-picks|".count)).map { CGFloat($0) }
            old.removeFromSuperview()
        }
        if let strip {
            if let gap { place(strip, in: box, field: field, gap: gap) } else { putOver(strip, in: box, field: field) }
        } else if let gap {
            field.topAnchor.constraint(equalTo: box.topAnchor, constant: gap).isActive = true
        }
    }

    private static func fileURLs(_ pb: NSPasteboard) -> [URL] {
        pb.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []
    }

    /// What a pasteboard holds to add: its files (any kind, any size, folders left out; each sent from its place on
    /// disk), else a picture's own data (IdeaPage.pictures: a screenshot copied, a picture copied in an app).
    static func items(_ pb: NSPasteboard) -> [DeskAddItem] {
        let urls = fileURLs(pb)
        if !urls.isEmpty {
            return urls.filter { u in
                var dir: ObjCBool = false
                return FileManager.default.fileExists(atPath: u.path, isDirectory: &dir) && !dir.boolValue
            }.map(DeskAddItem.file)
        }
        return IdeaPage.pictures(pb).map { DeskAddItem(name: $0.0, url: nil, read: $0.1) }
    }

    /// A picture's own copy for its tile and the chat: only a picture file (by its extension: asking the system for
    /// its type can take tens of ms the first time, inside the paste's draw), and not a huge one (it is drawn small).
    static func picture(_ u: URL, size: Int) -> NSImage? {
        let kinds: Set<String> = ["png", "jpg", "jpeg", "gif", "webp", "heic", "heif", "tif", "tiff", "bmp"]
        guard size < 64 << 20, kinds.contains(u.pathExtension.lowercased()) else { return nil }
        return NSImage(contentsOf: u).flatMap { $0.isValid ? $0 : nil }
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
    private var adds: (([DeskAddItem]) -> Void)? { field?.onPictures }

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
    var onItems: (([DeskAddItem]) -> Void)?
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
    /// The new Desk's quiet clip, with no ground of its own.
    let clip: Bool
    init(side: CGFloat, clip: Bool = false) {
        self.clip = clip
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
            if clip { SharedIcons.image("clip", color: isHighlighted ? "tx" : "tx2", size: 16, dark: effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua)?.draw(in: NSRect(x: 8, y: 8, width: 16, height: 16), from: .zero, operation: .sourceOver, fraction: isEnabled ? 1 : 0.5, respectFlipped: true, hints: nil); return }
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

/// How much of a file the hub has while it saves: a thin bar in the tile's foot, the blue of the app's actions.
final class DeskUploadBar: NSView {
    var fraction: CGFloat = 0 { didSet { needsDisplay = true } }
    init() {
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        heightAnchor.constraint(equalToConstant: 3).isActive = true
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            Design.color("sep").setFill()
            NSBezierPath(roundedRect: bounds, xRadius: 1.5, yRadius: 1.5).fill()
            Design.color("work").setFill()
            NSBezierPath(roundedRect: NSRect(x: 0, y: 0, width: bounds.width * max(0, min(1, fraction)), height: bounds.height), xRadius: 1.5, yRadius: 1.5).fill()
        }
    }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

/// One thing added, over the words: a picture small and whole, any other file its mark, name and size; the remove
/// mark on its corner. Faint while it saves; a file of more than a moment's upload (over 1 MB) also says how much the
/// hub has ("37% of 315 MB") over a bar in its foot, redrawn alone as it goes (DeskPick.onProgress).
final class DeskAttachTile: Flipped {
    let pick: DeskPick
    let remove: DeskRemoveMark
    private var sizeLabel: NSTextField?
    private var bar: DeskUploadBar?
    /// Whether it says its progress: saving, and big enough for the upload to be seen.
    private var shows: Bool { pick.saving && pick.size > 1 << 20 }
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
            let name = label(p.name, Fonts.pt(12.5, .medium), "tx")
            name.lineBreakMode = .byTruncatingMiddle
            name.widthAnchor.constraint(lessThanOrEqualToConstant: 180).isActive = true
            let size = label("", Fonts.pt(11.5), "tx3")
            size.setContentCompressionResistancePriority(.required, for: .horizontal)
            sizeLabel = size
            body = boxed(hstack([mark, name, size], spacing: 6), fill: "card2", ring: "sep", radius: 8, insets: NSEdgeInsets(top: 8, left: 10, bottom: 8, right: 12))
        }
        body.translatesAutoresizingMaskIntoConstraints = false
        // A file whose progress shows is drawn whole (its words are read); a picture or a small file is faint while it saves.
        body.alphaValue = p.saving && !(p.image == nil && p.size > 1 << 20) ? 0.55 : 1
        addSubview(body)
        if p.saving && p.size > 1 << 20 {
            let b = DeskUploadBar()
            addSubview(b)
            NSLayoutConstraint.activate([b.leadingAnchor.constraint(equalTo: body.leadingAnchor, constant: 8), b.trailingAnchor.constraint(equalTo: body.trailingAnchor, constant: -8),
                                         b.bottomAnchor.constraint(equalTo: body.bottomAnchor, constant: -3)])
            bar = b
        }
        remove.translatesAutoresizingMaskIntoConstraints = false
        addSubview(remove)
        NSLayoutConstraint.activate([body.leadingAnchor.constraint(equalTo: leadingAnchor), body.bottomAnchor.constraint(equalTo: bottomAnchor),
                                     body.topAnchor.constraint(equalTo: topAnchor, constant: 7), body.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -7),
                                     remove.centerXAnchor.constraint(equalTo: body.trailingAnchor, constant: -2), remove.centerYAnchor.constraint(equalTo: body.topAnchor, constant: 2)])
        setAccessibilityElement(false)
        p.onProgress = { [weak self] in self?.progressed() }
        progressed()
    }
    required init?(coder: NSCoder) { fatalError() }

    /// Its size, or while it saves how much the hub has ("37% of 315 MB"), and its bar.
    private func progressed() {
        let all = ByteCountFormatter.string(fromByteCount: Int64(pick.size), countStyle: .file)
        let pct = pick.size > 0 ? Int(min(100, (Double(pick.sent) * 100 / Double(pick.size)).rounded(.down))) : 0
        sizeLabel?.stringValue = shows ? t("desk.chatSaving", ["pct": "\(pct)", "size": all]) : all
        bar?.fraction = pick.size > 0 ? CGFloat(pick.sent) / CGFloat(pick.size) : 0
        setAccessibilityLabel(shows ? t("desk.chatSavingLabel", ["name": pick.name, "pct": "\(pct)"]) : pick.name)
    }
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
    func attachRow(_ x: HubDeskSession, box: NSView, trailing: NSView? = nil, foot: [NSView?]? = nil) -> NSView {
        let k = x.key
        let f = fields["say:\(k)"]
        f?.onPictures = { [weak self] items in self?.attach(x, items) }
        f?.sendEmpty = { !(DeskAttach.picks[k] ?? []).isEmpty }
        let photo = DeskPhotoButton(side: foot != nil ? 32 : 46, clip: foot != nil)
        photo.onPress = { [weak self, weak photo] in
            guard let self, let w = photo?.window ?? self.window else { return }
            self.log.append("attach choose \(k)")
            DeskAttach.choose(w) { [weak self] urls in
                guard let self, !urls.isEmpty else { return }
                self.attach(x, urls.map(DeskAddItem.file))
            }
        }
        photo.isEnabled = !busy.contains("say:\(k)")
        DeskAttach.photoButtons[k] = photo
        if let f {
            DeskAttach.boxes[k] = DeskPicksPlace(box, f)
            if let strip = picksStrip(k) { DeskAttach.putOver(strip, in: box, field: f) }
        }
        // The new Desk (A5): the words over their foot (the clip, who reads them, Send) in one box, its ring blue while
        // it has the keyboard.
        if let foot {
            (box as? DeskSayBox)?.bare = true
            let b = NDFocusBox(fill: "nd-field", ring: "nd-boxring", radius: 12)
            b.translatesAutoresizingMaskIntoConstraints = false
            b.ringWidth = 1.5
            b.halo = false
            b.field = f
            let col = vstack([box, hstack([photo] + foot, spacing: 8, insets: NSEdgeInsets(top: 0, left: 6, bottom: 0, right: 12)), ND.space(12)], spacing: 0)
            b.addSubview(col)
            NSLayoutConstraint.activate([col.leadingAnchor.constraint(equalTo: b.leadingAnchor), col.trailingAnchor.constraint(equalTo: b.trailingAnchor), col.topAnchor.constraint(equalTo: b.topAnchor), col.bottomAnchor.constraint(equalTo: b.bottomAnchor)])
            let well = DeskDropRow(b)
            well.onItems = { [weak self] items in self?.attach(x, items) }
            return well
        }
        let row = hstack([photo, box, trailing], spacing: 8)
        row.alignment = .bottom
        let well = DeskDropRow(row)
        well.onItems = { [weak self] items in self?.attach(x, items) }
        return well
    }

    /// What was added to a session's box, over its words: on as many lines as they need, each whole; nil when nothing is.
    func picksStrip(_ k: String) -> NSView? {
        let picks = DeskAttach.picks[k] ?? []
        if picks.isEmpty { return nil }
        return FlowRow(picks.map { p in DeskAttachTile(p) { [weak self] in self?.unpick(k, p.id) } }, right: [], gap: 10, lineGap: 8)
    }

    /// Adds pictures or files to a session's box: each saved at once in its project's .inbox (POST /api/inbox/<project>),
    /// a file sent from its place on disk (HubClient.postFile, any size), shown over the words while it saves with how
    /// much the hub has; one the hub refuses goes, its why in the box's red band with Try again. A send held for them goes
    /// once they are saved.
    func attach(_ x: HubDeskSession, _ items: [DeskAddItem]) {
        let k = x.key, pid = x.project
        guard let h = host else { return }
        let route = "/api/inbox/\(pid.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? pid)"
        for item in items {
            let name = item.name
            let p: DeskPick
            var bytes: Data?
            if let u = item.url {
                let size = (try? u.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? nil
                guard let size, FileManager.default.isReadableFile(atPath: u.path) else { attachFailed(x, item, t("desk.chatNotRead")); continue }
                DeskAttach.count += 1
                p = DeskPick(id: DeskAttach.count, name: name, size: size, image: DeskAttach.picture(u, size: size))
            } else {
                guard let data = item.read() else { attachFailed(x, item, t("desk.chatNotRead")); continue }
                bytes = data
                DeskAttach.count += 1
                p = DeskPick(id: DeskAttach.count, name: name, size: data.count, image: NSImage(data: data).flatMap { $0.isValid ? $0 : nil })
            }
            DeskAttach.picks[k, default: []].append(p)
            log.append("attach \(k) \(name) \(p.size)")
            let started = Date()
            let done: (Int, [String: Any]) -> Void = { [weak self] code, j in
                p.saving = false
                p.task = nil
                p.onProgress = nil
                guard DeskAttach.picks[k]?.contains(where: { $0 === p }) == true else { self?.attachChanged(k); return }
                if code == 200, let path = j["path"] as? String {
                    p.path = path
                    p.sent = Int64(p.size)
                    self?.log.append("attach saved \(k) \(path) \(Int(Date().timeIntervalSince(started) * 1000)) ms")
                } else {
                    DeskAttach.picks[k]?.removeAll { $0 === p }
                    self?.attachFailed(x, item, j["error"] as? String ?? t("desk.chatSaveCode", ["code": "\(code)"]))
                }
                self?.attachChanged(k)
            }
            // Started once its tile is drawn (the next turn of the loop): the paste's draw never waits for it.
            DispatchQueue.main.async {
                guard DeskAttach.picks[k]?.contains(where: { $0 === p }) == true else { return }
                if let u = item.url {
                    p.task = h.hub.postFile(route, u, filename: name, progress: { sent, _ in
                        p.sent = sent
                        p.onProgress?()
                    }, done)
                } else if let data = bytes {
                    h.hub.postBytes(route, data, filename: name, done)
                }
            }
        }
        attachChanged(k)
    }

    /// A file not saved: why, in the box's red band, with Try again (the same file added again).
    private func attachFailed(_ x: HubDeskSession, _ item: DeskAddItem, _ why: String) {
        failed("say:\(x.key)", t("desk.chatSaveFailed", ["name": item.name, "why": why]), retry: { [weak self] in self?.attach(x, [item]) })
    }

    /// The remove mark pressed: off the box (its saved copy stays in the .inbox, as on the phone).
    func unpick(_ k: String, _ id: Int) {
        // One still saving: its upload stopped (the hub keeps nothing of it).
        for p in DeskAttach.picks[k] ?? [] where p.id == id && p.saving { p.task?.cancel() }
        DeskAttach.picks[k]?.removeAll { $0.id == id }
        log.append("attach removed \(k) \(id)")
        attachChanged(k)
    }

    /// What was added to a box changed: drawn again over the box in place at once (a paste is drawn within its 100 ms,
    /// where the Desk's whole build takes about as long on his board), then the Desk's build once that is shown (its
    /// parts keyed on what was added, DeskAttach.picks).
    private func attachChanged(_ k: String) {
        if !(DeskAttach.picks[k] ?? []).contains(where: { $0.saving }), let go = DeskAttach.waiting.removeValue(forKey: k) { go() }
        // Only the box drawn now, its field still in it (the Desk hands a field on to the box of its next draw).
        if let at = DeskAttach.boxes[k], let box = at.box, let field = at.field, box.window != nil, field.isDescendant(of: box) {
            DeskAttach.replaceStrip(in: box, field: field, with: picksStrip(k))
            box.window?.displayIfNeeded()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in
                guard let self else { return }
                self.signature = ""
                self.update(self.current)
            }
            return
        }
        signature = ""
        update(current)
    }

    /// Said to a session from its box: the words and what was added (POST /api/desk/reply `text`, `paths`), shown in
    /// its chat at once with the pictures; while one still saves it goes once saved. Refused: the words and what was
    /// added go back in the box.
    func sayTo(_ x: HubDeskSession, key: String, _ said: String) {
        let k = x.key
        // Whole, however long; past what a session takes, said under the box with the words kept in it (sayTooLong).
        let text = said.trimmingCharacters(in: .whitespacesAndNewlines)
        let picks = DeskAttach.picks[k] ?? []
        guard !text.isEmpty || !picks.isEmpty else { return }
        if sayTooLong(key, text) { return }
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
