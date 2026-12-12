// --screen pushes (scripts/pushcheck.mjs): the window's work on the hub's states while nothing is pressed (2026-12-12:
// "Can you also check why Ravenry is getting very slow now, it wasnt before"). The stand-in hub pushes a whole state
// every second in which only what the window never draws changes (each session's screenAt, its memory, generatedAt),
// besides one working session's screen line (RAVENRY_MAC_PUSH_TICK) and, every fifth push, one Desk session's Now line
// (RAVENRY_MAC_PUSH_NOW).
//
// - The Desk with that session's chat open, RAVENRY_MAC_PUSH_SECONDS: the main thread's time per push (the states'
//   handling, Board.stateClock) and its time busy (its CPU time over the run); how many pushes built the Desk again.
//   Each Now line the hub sent is drawn within a push in the column and at the head of the chat's panel, and the chat
//   stays in the panel with its words through every push (the panel's rows are built again around it, in place).
// - The ticking session in front (framed by the Desk, as a row's press opens it): each screen line the hub sent is
//   drawn in the middle within a push; the time per push there too.
//
// The numbers go in the checks' details (pushes_numbers) and beside the report (<out>.perf).

import AppKit
import QuartzCore

extension SelfTestBoard {
    /// The main thread's own CPU time, in ms (called on the main thread).
    private func mainCpuMs() -> Double { Double(clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID)) / 1e6 }

    /// `seconds` of the hub's pushes with nothing pressed, `each` run once a second: the pushes, the main thread's
    /// time per push handling them, its share of the time busy, and the Desk's builds.
    private func pushWindow(_ seconds: Double, each: () -> Void) -> (pushes: Int, perPush: Double, busy: Double, builds: Int, buildMs: Double) {
        let d = board.desk
        let c0 = Board.stateClock, u0 = d.updates.count, cpu0 = mainCpuMs(), t0 = CACurrentMediaTime()
        let end = Date().addingTimeInterval(seconds)
        while Date() < end {
            RunLoop.main.run(until: min(end, Date().addingTimeInterval(1)))
            each()
        }
        let cpu = mainCpuMs() - cpu0, wall = (CACurrentMediaTime() - t0) * 1000
        let c = Board.stateClock
        let n = c.n - c0.n
        let ups = Array(d.updates.suffix(max(0, min(400, d.updates.count - u0))))
        let builds = ups.filter(\.built)
        return (n, n > 0 ? (c.ms - c0.ms) / Double(n) : 0, wall > 0 ? cpu / wall * 100 : 0, builds.count, builds.reduce(0) { $0 + $1.ms })
    }

    /// Words anywhere under a view: a label's, a text view's.
    private func anyText(_ v: NSView, _ match: (String) -> Bool) -> Bool {
        if let f = v as? NSTextField, match(f.stringValue) { return true }
        if let t = v as? NSTextView, match(t.string) { return true }
        return v.subviews.contains { anyText($0, match) }
    }

    func screenPushes() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let env = ProcessInfo.processInfo.environment
        let seconds = Double(env["RAVENRY_MAC_PUSH_SECONDS"] ?? "") ?? 30
        let tickKey = env["RAVENRY_MAC_PUSH_TICK"] ?? "", nowKey = env["RAVENRY_MAC_PUSH_NOW"] ?? ""
        let hub = board.hub, d = board.desk
        check("pushes_state", wait(20) { hub.state?.find(tickKey) != nil && hub.state?.deskSession(nowKey) != nil }, "tick \(tickKey), now \(nowKey)")
        if !board.deskShown { board.showDesk(why: "pushes") }
        settle(1)
        // A session's chat open beside the column, as the person keeps one.
        if let k = hub.state?.deskSessions.first(where: { $0.group == "moving" })?.key ?? hub.state?.deskSessions.first?.key {
            d.openChat(k)
            _ = wait(5) { d.chat?.key == k }
        }
        settle(2)
        var numbers: [String: String] = [:]
        let say = { try? numbers.sorted { $0.key < $1.key }.map { "\($0.key): \($0.value)" }.joined(separator: "\n").write(toFile: self.out + ".perf", atomically: true, encoding: .utf8) }
        let fmt = { (w: (pushes: Int, perPush: Double, busy: Double, builds: Int, buildMs: Double)) in
            String(format: "%d pushes, %.1f ms main thread per push, main thread busy %.1f%%; Desk built %d times (%.0f ms)", w.pushes, w.perPush, w.busy, w.builds, w.buildMs)
        }

        // 1. The Desk: each Now line the hub sent is on it.
        // The chat's panel (its session's Now line at its head, when that session is the one whose line moves) and its
        // chat in it, as the chat drew it.
        let chatKey = d.chat?.key
        let chatHeld = { () -> Bool in
            guard let c = d.chat, let p = d.detail, c.view.window != nil, c.view.isDescendant(of: p) else { return false }
            return self.anyText(c.view) { $0.contains("can you check the layout again") }
        }
        var nowSeen: [String] = [], nowMissed: [String] = [], panelSeen: [String] = [], panelMissed: [String] = []
        var chatLost = 0
        let deskRun = pushWindow(seconds) {
            if chatKey != nil, !chatHeld() { chatLost += 1 }
            guard let now = hub.state?.deskSession(nowKey)?.raw["now"] as? String, now.hasPrefix("Push check step"), !nowSeen.contains(now), !nowMissed.contains(now) else { return }
            // Drawn within a push of the state that carried it: its row in the column, and the panel's head when the panel
            // is that session's.
            if wait(1.2, { self.findLabel(d.main) { $0.contains(now) } }) { nowSeen.append(now) } else { nowMissed.append(now) }
            if chatKey == nowKey { if let p = d.detail, wait(1.2, { self.findLabel(p) { $0.contains(now) } }) { panelSeen.append(now) } else { panelMissed.append(now) } }
        }
        numbers["desk"] = fmt(deskRun)
        say()
        check("pushes_desk_numbers", deskRun.pushes >= Int(seconds) - 3, numbers["desk"] ?? "")
        check("pushes_desk_now_line_drawn", !nowSeen.isEmpty && nowMissed.isEmpty, "drawn: \(nowSeen.joined(separator: ", ")); missed: \(nowMissed.joined(separator: ", "))")
        check("pushes_panel_now_line_drawn", chatKey != nowKey || (!panelSeen.isEmpty && panelMissed.isEmpty), "chat on \(chatKey ?? "none"); drawn: \(panelSeen.joined(separator: ", ")); missed: \(panelMissed.joined(separator: ", "))")
        check("pushes_chat_kept_in_panel", chatKey != nil && chatLost == 0, "chat on \(chatKey ?? "none"); seconds without it in the panel, or without its words: \(chatLost)")
        picture("pushes-desk-1440.png")

        // 2. The ticking session in front: each screen line the hub sent is in the middle.
        board.pickSession(tickKey, why: "pushes")
        settle(1.5)
        let line = { hub.state?.find(tickKey)?.session.screen.last { $0.contains("Running push check") } ?? "" }
        var lineSeen: [String] = [], lineMissed: [String] = []
        let midRun = pushWindow(max(10, seconds / 3)) {
            let l = line()
            guard !l.isEmpty, !lineSeen.contains(l), !lineMissed.contains(l) else { return }
            if wait(1.2, { self.findLabel(self.board.outside) { $0.contains(l) } }) { lineSeen.append(l) } else { lineMissed.append(l) }
        }
        numbers["session"] = fmt(midRun)
        say()
        check("pushes_session_numbers", midRun.pushes >= Int(max(10, seconds / 3)) - 3, numbers["session"] ?? "")
        check("pushes_screen_line_drawn", lineSeen.count >= 5 && lineMissed.isEmpty, "drawn: \(lineSeen.count) (last \(lineSeen.last ?? "none")); missed: \(lineMissed.joined(separator: ", "))")
        picture("pushes-session-1440.png")
    }
}
