// A press that took long, said in app.log with what took the time (2026-12-19: "Most clicks (unwrap idle, swap between
// desk and terminal view) show a spinner and take like 10 seconds"; the log said when a swap began and ended, never
// why it took 14 s). Every press and key the window gets is timed, from the person letting go (a release, a key) to
// the main loop's next wait, its layout and drawing done; past SlowPress.limitMs (1 s) one line goes to app.log:
//
//   slow: press on RButton "‹  Desk" took 3120 ms on the main thread: handler 3080 ms, layout and draw 40 ms;
//   window render 3075 ms; daemon pane.list 3001 ms; desk build 70 ms; said: window: desk: back to the work, ...
//
// What it names: the Desk's builds (their slowest steps), the session panel's, Board.render, each call the main thread
// waited on the daemon for, a terminal's wait for a drawable, and what the window logged meanwhile (the action, a
// terminal asked to draw itself whole). Nothing is kept between presses; outside one, each hook is a flag read.
//
// The time the person takes is not the app's (2026-12-22: three lines named a session's ... menu, 1.2 to 2.1 s of
// "handler" that were mostly the menu open while they read it). A menu, an alert or a drag runs the main loop inside
// the press's handler, so the time that loop sleeps there, waiting for the next event, is left out of the handler and
// of the total; what the app does meanwhile, and a call the main thread waits on without the loop, still count.

import AppKit
import QuartzCore

enum SlowPress {
    /// A press slower than this (ms) is said. RAVENRY_MAC_SLOW_PRESS_MS: another limit (a self-test's 0).
    static var limitMs: Double = Double(ProcessInfo.processInfo.environment["RAVENRY_MAC_SLOW_PRESS_MS"] ?? "") ?? 1000
    /// The press being timed: what it was, when it was let go, when its handler returned.
    private static var what: String?
    private static var at: CFTimeInterval = 0
    private static var handled: CFTimeInterval = 0
    private static var parts: [(String, Double)] = []
    private static var said: [String] = []
    private static var observer: CFRunLoopObserver?
    /// When the main loop slept inside the press's handler, since when it sleeps, and what sees it.
    private static var sleeps: [(from: CFTimeInterval, to: CFTimeInterval)] = []
    private static var sleepAt: CFTimeInterval = 0
    private static var sleeper: CFRunLoopObserver?
    /// The lines written for slow presses in this process (the self-test).
    private(set) static var lines: [String] = []

    /// Whether a press is being timed (the hooks' one check).
    static var timing: Bool { what != nil }

    /// The window got an event: a press, a release or a key is timed from now until the main loop next waits.
    static func begin(_ e: NSEvent, in w: NSWindow) {
        guard Thread.isMainThread, [.leftMouseDown, .leftMouseUp, .rightMouseDown, .keyDown].contains(e.type) else { return }
        if what == nil { parts = []; said = []; sleeps = []; sleepAt = 0; at = CACurrentMediaTime() }
        what = label(e, w)
        // The press goes on (a release right after its press): it ends after this event, never in a loop its handler runs.
        if let o = observer { CFRunLoopRemoveObserver(CFRunLoopGetMain(), o, .commonModes); observer = nil }
        guard sleeper == nil else { return }
        let o = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue | CFRunLoopActivity.afterWaiting.rawValue, true, Int.max) { _, a in
            if a == .beforeWaiting { sleepAt = CACurrentMediaTime() } else { woke() }
        }
        sleeper = o
        CFRunLoopAddObserver(CFRunLoopGetMain(), o, .commonModes)
    }

    /// The loop is awake again, or the handler returned.
    private static func woke() {
        guard sleepAt > 0 else { return }
        sleeps.append((sleepAt, CACurrentMediaTime()))
        sleepAt = 0
    }

    /// The window's handling of the event returned. A press whose button tracked the mouse (its action ran on the
    /// release, inside the press) is timed from the release: the time the person held the button is not the app's.
    static func handledEvent(_ e: NSEvent) {
        guard Thread.isMainThread else { return }
        if let o = sleeper { CFRunLoopRemoveObserver(CFRunLoopGetMain(), o, .commonModes); sleeper = nil; woke() }
        guard what != nil else { return }
        if e.type == .leftMouseDown, let cur = NSApp.currentEvent, cur.type == .leftMouseUp, cur.timestamp > e.timestamp {
            at = CACurrentMediaTime() - (ProcessInfo.processInfo.systemUptime - cur.timestamp)
        }
        handled = CACurrentMediaTime()
        guard observer == nil else { return }
        let o = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue, false, Int.max) { _, _ in SlowPress.end() }
        observer = o
        CFRunLoopAddObserver(CFRunLoopGetMain(), o, .commonModes)
    }

    /// Something took `ms` during the press: a build, a call to the daemon, a wait for a drawable.
    static func took(_ part: String, _ ms: Double) {
        guard Thread.isMainThread, what != nil, ms >= 1 else { return }
        parts.append((part, ms))
    }

    /// The window logged a line during the press (Board.note, a terminal's own lines).
    static func logged(_ line: String) {
        guard Thread.isMainThread, what != nil, said.count < 12 else { return }
        said.append(line.count > 90 ? String(line.prefix(90)) + "..." : line)
    }

    private static func end() {
        if let o = observer { CFRunLoopRemoveObserver(CFRunLoopGetMain(), o, .commonModes); observer = nil }
        guard let w = what else { return }
        what = nil
        let now = CACurrentMediaTime()
        // The loop's sleeps since the press was let go (a button held before that is timed from its release).
        let slept = sleeps.reduce(0) { $0 + max(0, $1.to - max($1.from, at)) } * 1000
        let total = (now - at) * 1000 - slept
        guard total > limitMs else { return }
        let handler = max(0, (handled - at) * 1000 - slept), after = max(0, (now - handled) * 1000)
        // The parts, the slowest first; a part said more than once (each call to the daemon) added up with its count.
        var sum: [String: (ms: Double, n: Int)] = [:]
        var order: [String] = []
        for (p, ms) in parts { if sum[p] == nil { order.append(p) }; sum[p, default: (0, 0)].ms += ms; sum[p, default: (0, 0)].n += 1 }
        let named = order.sorted { sum[$0]!.ms > sum[$1]!.ms }.prefix(8).map { p -> String in
            let s = sum[p]!
            return "\(p) \(Int(s.ms.rounded())) ms" + (s.n > 1 ? " (\(s.n) times)" : "")
        }
        var line = "slow: \(w) took \(Int(total.rounded())) ms on the main thread: handler \(Int(handler.rounded())) ms, layout and draw \(Int(after.rounded())) ms"
        line += named.isEmpty ? "; nothing timed named the rest" : "; " + named.joined(separator: "; ")
        if !said.isEmpty { line += "; said: " + said.joined(separator: ", ") }
        lines.append(line)
        AppLog.write(line)
    }

    /// The press in words: a key's characters, else the view under the pointer (its type and its words or key).
    private static func label(_ e: NSEvent, _ w: NSWindow) -> String {
        if e.type == .keyDown {
            let mods = e.modifierFlags.intersection([.command, .option, .control, .shift])
            return "key \(mods.contains(.command) ? "Cmd+" : "")\(mods.contains(.shift) ? "Shift+" : "")\(mods.contains(.option) ? "Option+" : "")\(mods.contains(.control) ? "Ctrl+" : "")\(e.charactersIgnoringModifiers ?? "?")"
        }
        guard let root = w.contentView?.superview ?? w.contentView, let hit = root.hitTest(root.superview?.convert(e.locationInWindow, from: nil) ?? e.locationInWindow) else { return "press" }
        var v: NSView? = hit
        while let c = v {
            if let p = c as? DeskPress, !p.key.isEmpty { return "press on \(p.key)" }
            if let b = c as? NSButton, !b.title.isEmpty { return "press on \(type(of: b)) \"\(b.title.prefix(40))\"" }
            if let a = c.accessibilityLabel(), !a.isEmpty { return "press on \(type(of: c)) \"\(a.prefix(40))\"" }
            v = c.superview
        }
        return "press on \(type(of: hit))"
    }
}
