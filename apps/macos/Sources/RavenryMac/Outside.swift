// What the window hands to the system: a link to the browser, a file to its
// editor, a picture to the Finder. A window off every screen (the
// self-tests) records them instead, so a test never opens anything on the
// person's screen.

import AppKit

enum Outside {
    /// Off every screen: what would have opened, "open URL" or "reveal PATH".
    static var record: [String]? = nil

    /// http, https and file URLs only, as the Electron app's links.
    static func open(_ s: String) {
        guard let u = URL(string: s), let sc = u.scheme?.lowercased(), ["http", "https", "file"].contains(sc) else { return }
        if record != nil { record?.append("open \(u.absoluteString)"); return }
        NSWorkspace.shared.open(u)
    }

    /// A pane of System Settings (x-apple.systempreferences:).
    static func settings(_ s: String) {
        guard s.hasPrefix("x-apple.systempreferences:"), let u = URL(string: s) else { return }
        if record != nil { record?.append("open \(s)"); return }
        NSWorkspace.shared.open(u)
    }

    static func openFile(_ path: String) {
        if record != nil { record?.append("open \(path)"); return }
        NSWorkspace.shared.open(URL(fileURLWithPath: path))
    }

    /// A file saved in Downloads (a file a session made on another machine): its path, a name taken there getting
    /// " 2", " 3". Off every screen: recorded, and saved only in the test's own home (HOME set to a test folder).
    static func save(_ data: Data, name: String) -> String? {
        let home = ProcessInfo.processInfo.environment["HOME"] ?? NSHomeDirectory()
        let dir = (home as NSString).appendingPathComponent("Downloads")
        if record != nil {
            record?.append("save \(name) \(data.count)")
            // Never the person's own Downloads from a test.
            if home == (NSHomeDirectoryForUser(NSUserName()) ?? "") { return (dir as NSString).appendingPathComponent(name) }
        }
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        let ext = (name as NSString).pathExtension, stem = (name as NSString).deletingPathExtension
        var p = (dir as NSString).appendingPathComponent(name)
        var k = 2
        while FileManager.default.fileExists(atPath: p) && k < 1000 { p = (dir as NSString).appendingPathComponent(ext.isEmpty ? "\(stem) \(k)" : "\(stem) \(k).\(ext)"); k += 1 }
        return FileManager.default.createFile(atPath: p, contents: data) ? p : nil
    }

    static func reveal(_ path: String) {
        if record != nil { record?.append("reveal \(path)"); return }
        NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: path)])
    }

    /// Text to the clipboard (off every screen: recorded, the clipboard untouched, unless the general pasteboard is not
    /// the person's: a check's own, as the flow check gives the app, where it is written as on his Mac).
    static func copy(_ text: String) {
        if record != nil {
            record?.append("copy \(text)")
            if NSPasteboard.general.name == .general { return }
        }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
    }
}
