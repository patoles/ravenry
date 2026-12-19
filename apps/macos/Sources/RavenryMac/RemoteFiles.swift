// The files a session made on another machine (docs/REMOTE.md, the files
// pictures A): fetched through the hub (GET /api/desk/file, the daemon there
// reads them), opened in their own app from this Mac's temporary files, or
// saved to Downloads. The chat's file cards (DeskChat.swift) and Trace's
// files column (RemoteFilesColumn, beside a remote session's terminal) use it.

import AppKit

enum RemoteFiles {
    /// A file's name made safe for this Mac's disk.
    static func safeName(_ s: String) -> String {
        let n = s.replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: ":", with: "_").trimmingCharacters(in: .whitespaces)
        return n.isEmpty || n.hasPrefix(".") ? "file" + n : n
    }

    /// Read through the hub into a folder of this Mac's temporary files and handed to its own app; `done` with the
    /// path, nil when the hub did not give it.
    static func open(_ hub: HubClient?, url: String, name: String, _ done: @escaping (String?) -> Void) {
        guard let hub else { done(nil); return }
        hub.file(url) { d, _ in
            guard let d else { done(nil); return }
            let dir = (NSTemporaryDirectory() as NSString).appendingPathComponent("Ravenry-files/\(UUID().uuidString.prefix(8))")
            try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
            let p = (dir as NSString).appendingPathComponent(safeName(name))
            guard FileManager.default.createFile(atPath: p, contents: d) else { done(nil); return }
            Outside.openFile(p)
            done(p)
        }
    }

    /// Read through the hub and saved in Downloads (a name taken there gets " 2"); `done` with the path or nil.
    static func save(_ hub: HubClient?, url: String, name: String, _ done: @escaping (String?) -> Void) {
        guard let hub else { done(nil); return }
        hub.file(url + (url.contains("?") ? "&" : "?") + "download=1") { d, _ in
            guard let d else { done(nil); return }
            done(Outside.save(d, name: safeName(name)))
        }
    }

    /// A file's kind as its mark says it ("PDF", "TSX").
    static func badge(_ name: String) -> String {
        let ext = (name as NSString).pathExtension.uppercased()
        return ext.isEmpty ? "FILE" : String(ext.prefix(4))
    }
}

/// Trace's files column beside a session's terminal when it runs on another machine (the files picture A, s3-A): "Its
/// files on <machine>", what it made there (new), changed (+added -removed) and was sent (yours), newest first, each
/// with its mark (a picture's own small copy), its path in its project, its size and state; the picked one (the first
/// picture it made, else the first) shown under its head with Open and Download; Download all at the foot. Read from
/// the hub (GET /api/desk/trace `files`) when shown and every 5 s while it shows.
final class RemoteFilesColumn: Box {
    /// Its width beside the terminal.
    static let width: CGFloat = 360
    var hub: HubClient?
    private(set) var key = ""
    private(set) var machine = ""
    private(set) var files: [[String: Any]] = []
    private(set) var picked: String?
    private var timer: Timer?
    private let scroll = StackScroll(spacing: 0, insets: NSEdgeInsets(top: 0, left: 0, bottom: 12, right: 0))
    /// For the self-test: its rows by path, the preview's Open and Download, Download all, and what it did.
    private(set) var rows: [String: DeskPress] = [:]
    private(set) var openButton: RButton?
    private(set) var saveButton: RButton?
    private(set) var allButton: RButton?
    private(set) var cdButton: RButton?
    /// cd there in a new tab: the picked file's folder there and that folder in its project ("design").
    var onShell: ((String, String) -> Void)?
    @Capped private(set) var log: [String] = []
    private var sig = ""

    init() {
        super.init(fill: "card")
        appearance = NSAppearance(named: .darkAqua)
        scroll.translatesAutoresizingMaskIntoConstraints = true
        addSubview(scroll)
        setAccessibilityElement(true)
        setAccessibilityRole(.group)
    }
    required init?(coder: NSCoder) { fatalError() }

    override func layout() {
        super.layout()
        scroll.frame = bounds
    }

    /// Follows a session's files (its Desk key), on `machine`.
    func follow(key k: String, machine m: String) {
        setAccessibilityLabel(t("desk.traceFiles"))
        if k == key { return }
        key = k; machine = m; files = []; picked = nil; sig = ""
        draw()
        read()
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in self?.read() }
    }

    func stop() { timer?.invalidate(); timer = nil; key = "" }

    func read() {
        guard let hub, !key.isEmpty else { return }
        let k = key
        hub.get("/api/desk/trace?key=\(k.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? k)&limit=300") { [weak self] code, j in
            guard let self, self.key == k, code == 200 else { return }
            self.files = j["files"] as? [[String: Any]] ?? []
            self.log.append("read \(self.files.count) files")
            self.draw()
        }
    }

    private func path(_ f: [String: Any]) -> String { f["path"] as? String ?? "" }

    private func draw() {
        let s = files.map { "\(path($0))|\($0["size"] ?? "")|\($0["state"] ?? "")" }.joined(separator: ",") + "|\(picked ?? "")"
        if s == sig, !scroll.stack.arrangedSubviews.isEmpty { return }
        sig = s
        rows = [:]
        var items: [NSView?] = []
        let head = hstack([Icon("panel", "tx2", size: 13), DK.text(t("desk.traceFiles"), 14, "tx", .semibold), DK.small(t("desk.traceFilesOn", ["machine": machine]), "tx3", 12.5), spring()], spacing: 7,
                          insets: NSEdgeInsets(top: 14, left: 16, bottom: 12, right: 16))
        items.append(head)
        let line = Box(fill: "sep"); line.translatesAutoresizingMaskIntoConstraints = false; line.heightAnchor.constraint(equalToConstant: 1).isActive = true
        items.append(line)
        let pick = files.first { path($0) == picked } ?? files.first { $0["picture"] as? Bool == true && $0["state"] as? String != "yours" } ?? files.first
        if let f = pick { items.append(preview(f)) }
        if files.isEmpty { items.append(vstack([DK.small(t("desk.traceFilesNone"), "tx3", 12.5)], insets: NSEdgeInsets(top: 14, left: 16, bottom: 0, right: 16))) }
        for f in files { items.append(row(f, on: pick.map { path($0) == path(f) } ?? false)) }
        if !files.isEmpty {
            let all = RButton(t("desk.traceDownloadAll", ["n": "\(files.count)"]), .ghost, small: true) { [weak self] in self?.saveAll() }
            all.lead = "download"
            allButton = all
            // cd there in a new tab (the files picture A): a shell on that machine in the picked file's folder.
            let f = pick ?? files[0]
            let dir = (path(f) as NSString).deletingLastPathComponent
            let relDir = ((f["rel"] as? String ?? "") as NSString).deletingLastPathComponent
            let cd = RButton(t("desk.traceCdThere"), .ghost, small: true) { [weak self] in self?.log.append("cd \(dir)"); self?.onShell?(dir, relDir.isEmpty ? (dir as NSString).lastPathComponent : relDir) }
            cd.lead = "shell"
            cd.toolTip = t("desk.traceCdThereTip", ["folder": relDir.isEmpty ? dir : relDir, "machine": machine])
            cdButton = cd
            items.append(hstack([all, cd, spring()], spacing: 8, insets: NSEdgeInsets(top: 12, left: 16, bottom: 0, right: 16)))
        }
        scroll.set(items.compactMap { $0 })
    }

    private func preview(_ f: [String: Any]) -> NSView {
        let name = f["name"] as? String ?? "", url = f["url"] as? String ?? ""
        var parts: [NSView?] = []
        if f["picture"] as? Bool == true {
            let th = DeskThumb(height: 220, maxWidth: RemoteFilesColumn.width - 34, ring: "sep", ringWidth: 0)
            th.onPress = { [weak self] in self?.openIt(f) }
            if let hub, let img = hub.picture(url, side: 700, { [weak th] img in if let img { th?.image = img } else { th?.failed = true } }) { th.image = img }
            parts.append(th)
        }
        let open = RButton(t("desk.fileOpen"), .normal, small: true) { [weak self] in self?.openIt(f) }
        open.lead = "act-window"
        let save = RButton(t("desk.fileDownload"), .ghost, small: true) { [weak self] in self?.saveIt(f) }
        save.lead = "download"
        openButton = open; saveButton = save
        // Its name on a line of its own, Open and Download under it (the column is narrow).
        let nm = label(name, Fonts.pt(13.5, .semibold), "tx"); nm.lineBreakMode = .byTruncatingMiddle
        nm.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        parts.append(nm)
        parts.append(hstack([open, save, spring()], spacing: 8))
        return vstack(parts, spacing: 10, insets: NSEdgeInsets(top: 14, left: 16, bottom: 14, right: 16))
    }

    private func row(_ f: [String: Any], on: Bool) -> NSView {
        let name = f["rel"] as? String ?? f["name"] as? String ?? ""
        let state = f["state"] as? String ?? "new"
        let size = (f["size"] as? NSNumber).map { ByteCountFormatter.string(fromByteCount: $0.int64Value, countStyle: .file) }
        let sub: String
        if state == "yours", let at = f["at"] as? String { sub = t("desk.traceFileFromYou", ["time": When.clock(at)]) }
        else if let a = (f["add"] as? NSNumber)?.intValue { sub = "+\(a) \u{2212}\((f["del"] as? NSNumber)?.intValue ?? 0)" }
        else {
            // A picture's size in pixels first (the files picture A: "2880 × 1800 · 2.1 MB").
            let px: String? = { guard let w = (f["width"] as? NSNumber)?.intValue, let h = (f["height"] as? NSNumber)?.intValue else { return nil }; return t("desk.filePixels", ["w": "\(w)", "h": "\(h)"]) }()
            sub = [px, size].compactMap { $0 }.joined(separator: " \u{00B7} ")
        }
        let mark: NSView
        if f["picture"] as? Bool == true, let url = f["url"] as? String {
            let th = DeskThumb(height: 34, maxWidth: 48, ring: "sep", ringWidth: 0)
            if let hub, let img = hub.picture(url, { [weak th] img in if let img { th?.image = img } }) { th.image = img }
            mark = th
        } else {
            let b = RemoteFiles.badge(f["name"] as? String ?? "")
            mark = boxed(fixedLabel(b, Fonts.pt(10, .bold), b == "PDF" ? "bad" : "tx2"), fill: "card2", radius: 6, insets: NSEdgeInsets(top: 9, left: 7, bottom: 9, right: 7))
        }
        let color = state == "yours" ? "work" : state == "changed" ? "you" : "ok"
        let chip = DK.chip(t(state == "yours" ? "desk.traceFileYours" : state == "changed" ? "desk.traceFileChanged" : "desk.traceFileNew"), color)
        let nm = label(name, Fonts.pt(13), "tx"); nm.lineBreakMode = .byTruncatingMiddle
        nm.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        // The room the row leaves it (its mark, its state and the gaps aside): its path whole up to there, then cut in the middle.
        nm.widthAnchor.constraint(equalToConstant: Self.width - 32 - 48 - 74 - 20).isActive = true
        let words = vstack([yields(nm), DK.small(sub, "tx3", 12)], spacing: 1)
        words.setHuggingPriority(.init(1), for: .horizontal)
        words.setClippingResistancePriority(.init(200), for: .horizontal)
        let line = hstack([mark, words, spring(), chip], spacing: 10)
        let b = boxed(line, fill: on ? "sel" : nil, radius: 0, insets: NSEdgeInsets(top: 8, left: 16, bottom: 8, right: 16))
        let p = DeskPress()
        p.addSubview(b)
        b.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([b.leadingAnchor.constraint(equalTo: p.leadingAnchor), b.trailingAnchor.constraint(equalTo: p.trailingAnchor), b.topAnchor.constraint(equalTo: p.topAnchor), b.bottomAnchor.constraint(equalTo: p.bottomAnchor)])
        p.onPress = { [weak self] in self?.picked = self?.path(f); self?.sig = ""; self?.draw() }
        // The column's whole width: its path whole, its state at the right edge.
        p.widthAnchor.constraint(equalToConstant: Self.width).isActive = true
        p.setAccessibilityLabel("\(name), \(sub)")
        rows[path(f)] = p
        return p
    }

    func openIt(_ f: [String: Any]) {
        let name = f["name"] as? String ?? "", url = f["url"] as? String ?? ""
        log.append("open \(name)")
        RemoteFiles.open(hub, url: url, name: name) { [weak self] p in self?.log.append(p.map { "opened \($0)" } ?? "no file \(name)") }
    }

    func saveIt(_ f: [String: Any]) {
        let name = f["name"] as? String ?? "", url = f["url"] as? String ?? ""
        log.append("download \(name)")
        RemoteFiles.save(hub, url: url, name: name) { [weak self] p in
            guard let self else { return }
            self.log.append(p.map { "saved \($0)" } ?? "no file \(name)")
            if p != nil, let b = self.saveButton, self.picked == nil || self.picked == f["path"] as? String {
                b.setTitle(t("desk.fileSaved"))
                DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak b] in b?.setTitle(t("desk.fileDownload")) }
            }
        }
    }

    func saveAll() { for f in files { saveIt(f) } }
}
