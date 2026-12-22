// --screen soak (scripts/leakcheck.mjs): the window over a long run of the hub's states and the daemon's events
// (2026-12-19, a window up two days: "Most clicks (unwrap idle, swap between desk and terminal view) show a spinner and
// take like 10 seconds. Could there be something like a memory leak"). The stand-in hub pushes a whole state of the
// person's size every PUSH_MS, its Desk's lines moving; the daemon's panes print all the while, one of them with a long
// scrollback, the session RAVENRY_MAC_SOAK_KEY runs in.
//
// Each lap: the swap between the Desk and that session's terminal (the Desk's open, then Back to the work) and Idle
// unfolded and folded from the Desk's sidebar, each timed from the press to the window drawn; then <out>.mark-N, and
// the driver reads the app's heap (heap PID) before it writes <out>.marked-N. Between laps, RAVENRY_MAC_SOAK_SECONDS of
// pushes with the swap made every few seconds, as the person works. The driver checks the heap stays flat from the
// first lap to the last; this screen checks the presses take no longer at the last lap than at the first, nor the swap
// while the long pane prints all its rows again (RAVENRY_MAC_SOAK_REPRINT: the file that asks it to).

import AppKit
import QuartzCore

extension SelfTestBoard {
    func screenSoak() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let env = ProcessInfo.processInfo.environment
        let seconds = Double(env["RAVENRY_MAC_SOAK_SECONDS"] ?? "") ?? 120
        let laps = Int(env["RAVENRY_MAC_SOAK_LAPS"] ?? "") ?? 3
        let key = env["RAVENRY_MAC_SOAK_KEY"] ?? ""
        let swapEvery = Double(env["RAVENRY_MAC_SOAK_SWAP_EVERY"] ?? "") ?? 8
        let hub = board.hub, d = board.desk
        check("soak_state", wait(30) { hub.state?.find(key)?.session.pane != nil && hub.state?.deskSession(key) != nil }, "session \(key)")
        if !board.deskShown { board.showDesk(why: "soak") }
        settle(1.5)
        guard let st = hub.state, let pane = st.find(key)?.session.pane else { finish(); return }
        let idleIds = st.projects.map(\.id).filter { d.status(st, $0, st.works, DeskView.openCalls(st)).rank >= 5 }
        let drawnIdle = { idleIds.filter { d.rows["project:\($0)"] != nil }.count }
        let onDesk = { self.board.deskShown && !self.board.deskFrame }
        let onTerminal = { self.board.deskFrame && self.board.ws.active?.has(pane) == true }

        /// Milliseconds from a call to `cond` and the window drawn (nil: never, in 30 s).
        func timed(_ run: () -> Void, _ cond: () -> Bool) -> Double? {
            window.contentView?.layoutSubtreeIfNeeded()
            window.displayIfNeeded()
            let t0 = CACurrentMediaTime()
            run()
            guard perfWait(30, cond) else { return nil }
            window.contentView?.layoutSubtreeIfNeeded()
            window.displayIfNeeded()
            CATransaction.flush()
            return (CACurrentMediaTime() - t0) * 1000
        }
        /// The Desk's open of the session (its terminal framed), then Back to the work.
        var swapsMade = 0
        func swap() -> (toTerminal: Double?, toDesk: Double?) {
            swapsMade += 1
            let a = timed({ d.host?.openSession(key) }, onTerminal)
            settle(0.3)
            let b = timed({ self.board.backToWork() }, onDesk)
            settle(0.3)
            return (a, b)
        }
        func med(_ xs: [Double]) -> Double { xs.isEmpty ? .infinity : xs.sorted()[xs.count / 2] }
        func fmt(_ xs: [Double]) -> String { xs.isEmpty ? "none" : "median \(Int(med(xs).rounded())) ms (\(xs.map { String(Int($0.rounded())) }.joined(separator: ", ")))" }

        // Each step in a pool of its own: the self-test runs the main loop from inside one call for the whole screen, so
        // nothing autoreleased on the way (a view's superview, read during each layout) would go before the screen
        // ends, which held every Desk built in the run as if it leaked. The app's own loop drains at each event.
        // Warm: every part built once, the terminal drawn once.
        _ = autoreleasepool { swap() }
        if d.rows["fold:idle"]?.accessibilityLabel()?.hasSuffix("folded") == false { d.rows["fold:idle"]?.press() }
        autoreleasepool { settle(1) }
        check("soak_idle_folded", !idleIds.isEmpty && drawnIdle() == 0 && d.rows["fold:idle"] != nil, "idle \(idleIds.count), drawn \(drawnIdle())")

        var numbers: [String] = []
        var first: (swap: Double, idle: Double)?, last: (swap: Double, idle: Double)?
        for lap in 0..<laps {
            var swaps: [Double] = [], idle: [Double] = [], missed = 0
            for _ in 0..<3 {
                let s = autoreleasepool { swap() }
                if let a = s.toTerminal { swaps.append(a) } else { missed += 1 }
                if let b = s.toDesk { swaps.append(b) } else { missed += 1 }
            }
            for _ in 0..<2 {
                if let t = autoreleasepool(invoking: { timedPress(d.rows["fold:idle"], { drawnIdle() == idleIds.count }) }) { idle.append(t) } else { missed += 1 }
                autoreleasepool { settle(0.3) }
                if let t = autoreleasepool(invoking: { timedPress(d.rows["fold:idle"], { drawnIdle() == 0 }) }) { idle.append(t) } else { missed += 1 }
                autoreleasepool { settle(0.3) }
            }
            let n = Board.stateClock.n
            numbers.append("lap \(lap): \(n) states; swap \(fmt(swaps)); idle \(fmt(idle)); missed \(missed)")
            try? numbers.joined(separator: "\n").write(toFile: out + ".perf", atomically: true, encoding: .utf8)
            check("soak_lap\(lap)_pressed", missed == 0, numbers.last ?? "")
            if lap == 0 { first = (med(swaps), med(idle)) }
            last = (med(swaps), med(idle))
            // The driver reads the heap now.
            try? "\(n) \(swapsMade)".write(toFile: "\(out).mark-\(lap)", atomically: true, encoding: .utf8)
            _ = autoreleasepool { wait(120) { FileManager.default.fileExists(atPath: "\(self.out).marked-\(lap)") } }
            guard lap < laps - 1 else { break }
            // The pushes, the swap made every 8 s (RAVENRY_MAC_SOAK_SWAP_EVERY) as the person goes between the Desk and a terminal.
            let end = Date().addingTimeInterval(seconds)
            var nextSwap = Date().addingTimeInterval(swapEvery)
            while Date() < end {
                autoreleasepool {
                    RunLoop.main.run(until: min(end, Date().addingTimeInterval(0.5)))
                    if Date() >= nextSwap { _ = swap(); nextSwap = Date().addingTimeInterval(swapEvery) }
                }
            }
        }
        // A press slower than the limit is said in app.log with what took its time (SlowPress.swift): with no limit, both
        // presses on Idle are said, naming the Desk's build.
        SlowPress.limitMs = 0
        let said0 = SlowPress.lines.count
        _ = autoreleasepool { timedPress(d.rows["fold:idle"], { drawnIdle() == idleIds.count }) }
        autoreleasepool { settle(0.5) }
        _ = autoreleasepool { timedPress(d.rows["fold:idle"], { drawnIdle() == 0 }) }
        autoreleasepool { settle(0.5) }
        // A press that opens a menu: the loop its handler runs while the person reads it (1.2 s here, in the menu's own
        // mode) is theirs and left out; what the app does before and after it (60 ms each) is said.
        let menuAt = SlowPress.lines.count
        if let root = window.contentView {
            let b = DeskPress()
            b.frame = NSRect(x: root.bounds.midX, y: root.bounds.midY, width: 60, height: 24)
            b.key = "soakMenu"
            let work = { let t = CACurrentMediaTime(); while CACurrentMediaTime() - t < 0.06 {} }
            b.onPress = {
                work()
                let end = Date().addingTimeInterval(1.2)
                while Date() < end { RunLoop.main.run(mode: .eventTracking, before: end) }
                work()
            }
            root.addSubview(b)
            let t0 = CACurrentMediaTime()
            _ = autoreleasepool { timedPress(b, { true }) }
            let whole = (CACurrentMediaTime() - t0) * 1000
            autoreleasepool { settle(0.3) }
            b.removeFromSuperview()
            let line = SlowPress.lines.dropFirst(menuAt).first { $0.hasPrefix("slow: press on soakMenu") }
            let ms = line.flatMap { l in l.components(separatedBy: " took ").last?.components(separatedBy: " ").first }.flatMap(Double.init)
            check("soak_menu_open_is_not_the_apps_time", whole > 1200 && (ms.map { $0 >= 110 && $0 < 700 } ?? false),
                  "the press lasted \(Int(whole)) ms: \(line ?? "nothing said")")
        }
        SlowPress.limitMs = 1000
        let said = Array(SlowPress.lines[said0..<menuAt])
        AppLog.flush()
        let inLog = said.last.map { l in (try? String(contentsOfFile: AppLog.path, encoding: .utf8))?.contains(l) == true } ?? false
        let named = said.filter { $0.hasPrefix("slow: press on") && ($0.contains("desk build") || $0.contains("window render")) }
        check("soak_slow_press_said", named.count >= 2 && inLog,
              said.joined(separator: " | "))
        // The swap while the long pane prints its 10,000 rows again (an agent drawing its whole transcript again when told
        // its size: the window's "asked it to draw itself whole"): the app draws the rows on screen, never the scrollback,
        // so no slower than without.
        if let rp = env["RAVENRY_MAC_SOAK_REPRINT"], let normal = last?.swap {
            var during: [Double] = [], missed = 0
            for _ in 0..<3 {
                autoreleasepool {
                    let a = timed({ d.host?.openSession(key) }, onTerminal)
                    FileManager.default.createFile(atPath: rp, contents: Data())
                    _ = wait(5) { !FileManager.default.fileExists(atPath: rp) }
                    settle(0.05)
                    let b = timed({ self.board.backToWork() }, onDesk)
                    if let a { during.append(a) } else { missed += 1 }
                    if let b { during.append(b) } else { missed += 1 }
                    settle(1.5)
                }
            }
            numbers.append("reprint: swap \(fmt(during)); missed \(missed)")
            try? numbers.joined(separator: "\n").write(toFile: out + ".perf", atomically: true, encoding: .utf8)
            check("soak_swap_during_reprint", missed == 0 && med(during) <= max(normal * 2, normal + 150), String(format: "%.0f ms while the pane prints its rows again, %.0f ms without", med(during), normal))
        }
        // The column's and the sidebar's stacks made new on the way (StackScroll.renew), the Desk drawn whole after.
        numbers.append("stacks made new: column \(d.main.renewals), sidebar \(d.nav.renewals)")
        try? numbers.joined(separator: "\n").write(toFile: out + ".perf", atomically: true, encoding: .utf8)
        check("soak_stacks_renewed", laps < 3 || (d.main.renewals > 0 && d.nav.renewals > 0), "column \(d.main.renewals), sidebar \(d.nav.renewals)")
        autoreleasepool { settle(1) }
        picture("soak-desk-1440.png")
        // As quick at the last lap as at the first: within twice the first's time and 150 ms over it.
        if let f = first, let l = last {
            check("soak_swap_flat", l.swap <= max(f.swap * 2, f.swap + 150), String(format: "first %.0f ms, last %.0f ms", f.swap, l.swap))
            check("soak_idle_flat", l.idle <= max(f.idle * 2, f.idle + 150), String(format: "first %.0f ms, last %.0f ms", f.idle, l.idle))
        }
        finish()
    }
}
