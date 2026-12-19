// A cheap, always-on log of the input events that went wrong on a
// person's screen before: each scroll event as the window and the view
// got it, what the view sent and what the daemon answered, and the view's
// offset in the frames after. One line an event, appended on a queue of
// its own so the main thread never waits on the disk.
//
// The file is ~/Library/Logs/RavenryMac/events.log, or the path in
// RAVENRY_MAC_EVENTS_LOG (the self-test's). A window off every screen
// (the bench, the self-test) logs only to that path, never to the
// person's Library.

import AppKit

/// A window's own log of what it did (the self-test reads it, and `finish` writes it): on the person's screen its
/// newest 2,000 lines, so a window up for days keeps no line from every state and every poll it ever had (2026-12-19);
/// off every screen (a self-test) every line, as the checks read them.
@propertyWrapper struct Capped {
    static let on = !options.offscreen
    var wrappedValue: [String] { didSet { if Capped.on, wrappedValue.count > 4000 { wrappedValue.removeFirst(wrappedValue.count - 2000) } } }
    init(wrappedValue: [String]) { self.wrappedValue = wrappedValue }
}

/// The app's log, ~/Library/Logs/Ravenry/app.log (HUB-008), as the Electron
/// app's appLog: what the window did for a row click, a move, a quit, one
/// line each ("window: session click <key>: its tab ..."), written off the
/// main thread. Under a test's HOME it is that HOME's (AppInstall.home).
enum AppLog {
    private static let queue = DispatchQueue(label: "dev.ravenry.mac.applog")
    static func write(_ line: String) {
        if SlowPress.timing { SlowPress.logged(line) }
        queue.async { AppInstall.shared.log(line) }
    }
    static func window(_ line: String) { write("window: \(line)") }
    /// Waits until every line so far is in the file (a quit, the self-test).
    static func flush() { queue.sync {} }
    static var path: String { (AppInstall.shared.home as NSString).appendingPathComponent("Library/Logs/Ravenry/app.log") }
}

/// Where a press's time goes (RAVENRY_MAC_PERF_LOG=FILE; off, it costs nothing): the press, each Desk build's steps,
/// the layout and the draw after it, one line each with the time it was written (ms), written off the main thread.
/// flow-board.mjs passes it to the app the flows drive.
enum PerfTrace {
    static let path = ProcessInfo.processInfo.environment["RAVENRY_MAC_PERF_LOG"].flatMap { $0.isEmpty ? nil : $0 }
    static let on = path != nil
    private static let queue = DispatchQueue(label: "dev.ravenry.mac.perf")
    private static let handle: FileHandle? = {
        guard let p = path else { return nil }
        if !FileManager.default.fileExists(atPath: p) { FileManager.default.createFile(atPath: p, contents: nil) }
        let h = FileHandle(forWritingAtPath: p)
        h?.seekToEndOfFile()
        return h
    }()
    static func line(_ s: @autoclosure () -> String) {
        guard on, let h = handle else { return }
        let l = String(format: "%.1f ", CACurrentMediaTime() * 1000) + s() + "\n"
        queue.async { h.write(Data(l.utf8)) }
    }
    /// A press handled: its handler timed, then the window's layout and draw it asked for, each apart.
    static func press(_ what: String, in w: NSWindow?, _ run: () -> Void) {
        guard on else { return run() }
        let t0 = CACurrentMediaTime()
        line("press \(what)")
        run()
        let t1 = CACurrentMediaTime()
        w?.contentView?.superview?.layoutSubtreeIfNeeded()
        let t2 = CACurrentMediaTime()
        w?.displayIfNeeded()
        CATransaction.flush()
        let t3 = CACurrentMediaTime()
        line(String(format: "pressed %@: handler %.1f, layout after %.1f, draw %.1f, total %.1f", what, (t1 - t0) * 1000, (t2 - t1) * 1000, (t3 - t2) * 1000, (t3 - t0) * 1000))
        // The run loop's next pass (its display cycle: tracking areas, cursor rects, what was left to draw), timed to
        // its end; and how many views the window holds then (shown, and inside a hidden one).
        var obs: CFRunLoopObserver?
        obs = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue, false, CFIndex.max) { _, _ in
            let t4 = CACurrentMediaTime()
            if let o = obs { CFRunLoopRemoveObserver(CFRunLoopGetMain(), o, .commonModes) }
            obs = nil
            var shown = 0, hidden = 0
            func walk(_ v: NSView, _ h: Bool) { let hh = h || v.isHidden; if hh { hidden += 1 } else { shown += 1 }; v.subviews.forEach { walk($0, hh) } }
            if let r = w?.contentView?.superview { walk(r, false) }
            line(String(format: "cycle after %@: %.1f, press to its end %.1f; views %d shown, %d hidden", what, (t4 - t3) * 1000, (t4 - t0) * 1000, shown, hidden))
        }
        if let o = obs { CFRunLoopAddObserver(CFRunLoopGetMain(), o, .commonModes) }
    }
}

final class EventLog {
    static let shared = EventLog()

    private let queue = DispatchQueue(label: "dev.ravenry.mac.eventlog")
    private var handle: FileHandle?
    private(set) var path: String?
    private let start = CACurrentMediaTime()

    /// Opens the log: the given path, or the person's when not offscreen.
    func open(offscreen: Bool) {
        let env = ProcessInfo.processInfo.environment["RAVENRY_MAC_EVENTS_LOG"]
        var p = env
        if p == nil && !offscreen {
            let home = FileManager.default.homeDirectoryForCurrentUser
            p = home.appendingPathComponent("Library/Logs/RavenryMac/events.log").path
        }
        guard let p else { return }
        let dir = (p as NSString).deletingLastPathComponent
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        // Keep it small: a log over 4 MB starts again.
        if let a = try? FileManager.default.attributesOfItem(atPath: p), (a[.size] as? NSNumber)?.intValue ?? 0 > 4 << 20 {
            try? FileManager.default.removeItem(atPath: p)
        }
        if !FileManager.default.fileExists(atPath: p) {
            FileManager.default.createFile(atPath: p, contents: nil)
        }
        guard let h = FileHandle(forWritingAtPath: p) else { return }
        h.seekToEndOfFile()
        handle = h
        path = p
        write("start pid \(ProcessInfo.processInfo.processIdentifier) \(Date())")
    }

    var enabled: Bool { handle != nil }

    func write(_ line: @autoclosure () -> String) {
        guard let h = handle else { return }
        let s = String(format: "%.3f ", CACurrentMediaTime() - start) + line() + "\n"
        queue.async { h.write(s.data(using: .utf8)!) }
    }

    /// Waits until every line so far is on disk (the self-test).
    func flush() { queue.sync {} }
}

extension NSEvent.Phase {
    var name: String {
        var n: [String] = []
        if contains(.began) { n.append("began") }
        if contains(.stationary) { n.append("stationary") }
        if contains(.changed) { n.append("changed") }
        if contains(.ended) { n.append("ended") }
        if contains(.cancelled) { n.append("cancelled") }
        if contains(.mayBegin) { n.append("mayBegin") }
        return n.isEmpty ? "none" : n.joined(separator: "+")
    }
}
