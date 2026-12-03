// --screen perf (sidetest.mjs): the Desk at the person's scale (2026-12-02, 0.1.124: "Idle is still not collapsed
// by default. Also most clicks have at least 1 second delay (collapsing idle, tapping a card or session)"): about
// 45 projects, 31 of them idle, 20 and more sessions, a 140 MB transcript in one of them, 7 calls (desk-fixture.mjs
// PERF_SESSIONS, perfPrepare, perfCalls). Each press is a real mouse press on the window, timed from the press to
// the window drawn with its result:
//
// - Idle folded and opened from the Desk's sidebar (its head);
// - a project's page opened from the sidebar (the page drawn; its data from the hub timed apart);
// - a session's row pressed, its panel shown (its chat's items from the hub timed apart), then another session's
//   row with the chat open;
// - a call's option pressed: the card says it is sending at once (the hub's answer timed apart).
//
// And the steady state: what the Desk does on the hub's states while nothing is pressed (how many full builds, how
// long each takes on the main thread). The target: a press shows its result within 100 ms (asserted for the presses
// that change the Desk in place; a press that opens the panel beside the column, which lays the column out again
// narrower, within 150 ms). The numbers go in the
// report as the checks' details ("perf_numbers"). The screen ends with Idle opened by a press, for --screen perf2:
// the app again on the same data folder, Idle folded.

import AppKit
import QuartzCore

extension SelfTestBoard {
    /// The main loop run in small steps until `cond` (a time measured to a few ms).
    private func perfWait(_ timeout: Double, _ cond: () -> Bool) -> Bool {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if cond() { return true }
            _ = RunLoop.main.run(mode: .default, before: Date().addingTimeInterval(0.001))
        }
        return cond()
    }

    /// A press and a release at the view's middle, as the window gets them; nothing waited after. The release waits in
    /// the queue first: a button's press tracks the mouse until it comes (a control's tracking loop reads the queue).
    private func perfPress(_ v: NSView, band: Bool = false) {
        // `band`: on its band (a card's head line), never on an answer inside it.
        let y = band ? (v.isFlipped ? 18 : v.bounds.maxY - 18) : v.bounds.midY
        let p = v.convert(NSPoint(x: v.bounds.midX, y: y), to: nil)
        let ev = { (type: NSEvent.EventType) in NSEvent.mouseEvent(with: type, location: p, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                                               windowNumber: self.window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) }
        guard let down = ev(.leftMouseDown), let up = ev(.leftMouseUp) else { return }
        if v is NSControl {
            NSApp.postEvent(up, atStart: false)
            window.sendEvent(down)
        } else {
            window.sendEvent(down)
            window.sendEvent(up)
        }
    }

    /// Milliseconds from a press on `v` to `cond` and the window drawn; nil when it never came (5 s).
    private func timedPress(_ v: NSView?, band: Bool = false, _ cond: () -> Bool) -> Double? {
        // Cards laid aside after the column changed width come back first, as a scroll toward one brings it back.
        board.desk.main.restoreAll()
        guard let v, v.window === window else { return nil }
        window.contentView?.layoutSubtreeIfNeeded()
        v.scrollToVisible(v.bounds)
        window.displayIfNeeded()
        let t0 = CACurrentMediaTime()
        perfPress(v, band: band)
        guard perfWait(5, cond) else { return nil }
        window.contentView?.layoutSubtreeIfNeeded()
        window.displayIfNeeded()
        CATransaction.flush()
        let ms = (CACurrentMediaTime() - t0) * 1000
        // Where the slowest press's last build spent its time.
        let d = board.desk
        if ms > (SelfTestBoard.perfSlowest[perfAction]?.0 ?? 0) {
            SelfTestBoard.perfSlowest[perfAction] = (ms, d.buildSteps.filter { $0.1 >= 1 }.map { "\($0.0) \(Int($0.1.rounded()))" }.joined(separator: ", ") + "; parts \(d.partsLast.built) built, \(d.partsLast.reused) kept")
        }
        return ms
    }
    static var perfSlowest: [String: (Double, String)] = [:]
    private var perfAction: String { SelfTestBoard.perfNow }
    static var perfNow = ""

    private func ms(_ xs: [Double]) -> String {
        guard !xs.isEmpty else { return "none" }
        let s = xs.sorted()
        return "median \(Int(s[s.count / 2].rounded())) ms, worst \(Int(s.last!.rounded())) ms (\(xs.map { String(Int($0.rounded())) }.joined(separator: ", ")))"
    }
    private func median(_ xs: [Double]) -> Double { xs.isEmpty ? .infinity : xs.sorted()[xs.count / 2] }
    /// The numbers so far, beside the report (a run that stops midway still says them).
    private func perfSay(_ numbers: [String: String]) {
        try? numbers.sorted { $0.key < $1.key }.map { "\($0.key): \($0.value)" }.joined(separator: "\n").write(toFile: out + ".perf", atomically: true, encoding: .utf8)
    }

    func screenPerf() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk, hub = board.hub, sb = board.sidebar
        let openCalls = { DeskView.openCalls(hub.state ?? HubState([:])).count }
        let sessions = { (hub.state?.projects ?? []).reduce(0) { $0 + $1.sessions.count } + (hub.state?.deskSessions.filter { $0.project == "garden-planner" }.count ?? 0) }
        let atScale = wait(120) { (hub.state?.projects.count ?? 0) >= 45 && openCalls() >= 7 && sessions() >= 20 }
        check("perf_board_at_scale", atScale, "projects \(hub.state?.projects.count ?? 0), calls \(openCalls()), sessions \(sessions())")
        if !board.deskShown { board.showDesk(why: "perf") }
        settle(1.5)
        guard let st = hub.state else { return }
        let idleIds = st.projects.map(\.id).filter { d.status(st, $0, st.works, DeskView.openCalls(st)).rank >= 5 }
        let drawnIdle = { idleIds.filter { d.rows["project:\($0)"] != nil }.count }
        check("perf_idle_at_scale", idleIds.count >= 28 && d.rows["fold:idle"] != nil && drawnIdle() == 0, "idle \(idleIds.count), head \(d.rows["fold:idle"]?.accessibilityLabel() ?? "none"), drawn \(drawnIdle())")
        var numbers: [String: String] = [:]

        // The steady state: 10 s with nothing pressed.
        let u0 = d.updates.count
        settle(10)
        let steady = Array(d.updates.suffix(max(0, min(400, d.updates.count - u0))))
        let builds = steady.filter(\.built).map(\.ms), skips = steady.filter { !$0.built }.map(\.ms)
        numbers["steady"] = "\(steady.count) updates in 10 s, \(builds.count) builds: \(ms(builds)); updates that built nothing: \(ms(skips)); last build: \(d.partsLast.built) parts built, \(d.partsLast.reused) kept"
        perfSay(numbers)

        // 1. Idle opened and folded from the Desk's sidebar's head.
        SelfTestBoard.perfNow = "idle"
        var idleT: [Double] = []
        for _ in 0..<4 {
            if let t = timedPress(d.rows["fold:idle"], { drawnIdle() == idleIds.count }) { idleT.append(t) }
            settle(0.3)
            if let t = timedPress(d.rows["fold:idle"], { drawnIdle() == 0 }) { idleT.append(t) }
            settle(0.3)
        }
        numbers["idle"] = ms(idleT)
        perfSay(numbers)
        check("perf_idle_fold_fast", idleT.count == 8 && median(idleT) <= 100 && (idleT.max() ?? .infinity) <= 200, ms(idleT))

        // 2. A project's page from the sidebar: the page drawn, its data from the hub after.
        SelfTestBoard.perfNow = "projectPage"
        let shownProjects = st.projects.map(\.id).filter { !idleIds.contains($0) && d.rows["project:\($0)"] != nil }.prefix(5)
        var pageT: [Double] = [], pageDataT: [Double] = [], pageSteps: [String] = []
        for pid in shownProjects {
            let t0 = CACurrentMediaTime()
            if let t = timedPress(d.rows["project:\(pid)"], { d.scope == pid && d.rows["project:\(pid)"]?.fill == "card" }) { pageT.append(t) }
            // Each press's own build, the first beside the others (the flow check of 0.1.126: the first project row
            // pressed took 137 to 172 ms, the others 75 to 93).
            pageSteps.append("\(pid): " + d.buildSteps.filter { $0.1 >= 1 }.map { "\($0.0) \(Int($0.1.rounded()))" }.joined(separator: " ") + "; \(d.partsLast.built) built \(d.partsLast.reused) kept")
            if perfWait(5, { d.projectData != nil }) { pageDataT.append((CACurrentMediaTime() - t0) * 1000) }
            settle(0.3)
        }
        d.show(project: nil)
        settle(0.5)
        numbers["projectPage"] = ms(pageT)
        numbers["projectPageData"] = ms(pageDataT)
        numbers["projectPageSteps"] = pageSteps.joined(separator: " | ")
        perfSay(numbers)
        check("perf_project_page_fast", pageT.count == shownProjects.count && pageT.count >= 3 && median(pageT) <= 100 && (pageT.max() ?? .infinity) <= 200, ms(pageT))

        SelfTestBoard.perfNow = "sessionRow"
        // 3. A session's row (its card for one that is back to you, as the big transcript's is): its panel; then other
        // rows with its chat open.
        let rowOf = { (k: String) in d.rows["session:\(k)"] ?? d.rows["back:\(k)"] }
        let ds = (hub.state?.deskSessions ?? []).filter { rowOf($0.key) != nil }
        let big = ds.first { $0.project == "ledger-sync" }
        let order = ([big].compactMap { $0 } + ds.filter { $0.project != "ledger-sync" && d.rows["session:\($0.key)"] != nil }).prefix(5)
        var rowT: [Double] = [], chatT: [Double] = [], chatRowT: [Double] = []
        if let first = order.first {
            if let t = timedPress(rowOf(first.key), { d.selectedSession == first.key && d.detail?.window != nil }) { rowT.append(t) }
            settle(0.3)
            d.openChat(first.key)
            _ = wait(10) { d.chat?.loaded == true }
            settle(0.3)
        }
        for x in order.dropFirst() {
            let t0 = CACurrentMediaTime()
            if let t = timedPress(rowOf(x.key), { d.selectedSession == x.key && d.detail?.window != nil && d.chat?.key == x.key }) { chatRowT.append(t) }
            if perfWait(10, { d.chat?.key == x.key && d.chat?.loaded == true }) { chatT.append((CACurrentMediaTime() - t0) * 1000) }
            settle(0.3)
        }
        if let b = big {
            // Back to the big one, its chat kept.
            let t0 = CACurrentMediaTime()
            if let t = timedPress(rowOf(b.key), { d.selectedSession == b.key && d.chat?.key == b.key && d.detail?.window != nil }) { chatRowT.append(t) }
            if perfWait(10, { d.chat?.key == b.key && d.chat?.loaded == true }) { chatT.append((CACurrentMediaTime() - t0) * 1000) }
        }
        numbers["sessionRow"] = ms(rowT)
        numbers["sessionRowChatOpen"] = ms(chatRowT)
        numbers["sessionChatItems"] = ms(chatT)
        perfSay(numbers)
        let rows = rowT + chatRowT
        // A press that opens the panel beside the column lays the column out again at its new width: 150 ms at this scale.
        check("perf_session_row_fast", big != nil && rows.count == order.count + 1 && median(rows) <= 150 && (rows.max() ?? .infinity) <= 250,
              "big transcript's row \(big != nil); \(ms(rows))")
        _ = d.escape()
        settle(0.5)

        SelfTestBoard.perfNow = "callOption"
        // 4. A call's option: the card says it is sending at once; the hub's answer after.
        var callT: [Double] = [], answeredT: [Double] = []
        let calls = DeskView.openCalls(hub.state ?? st).compactMap { $0["id"] as? String }.filter { d.rows["call:\($0)"] != nil || d.buttons["call:\($0):0"] != nil }
        for id in calls.prefix(5) {
            guard let opt = d.rows["call:\(id):0"] ?? d.buttons["call:\(id):0"] else { continue }
            let t0 = CACurrentMediaTime()
            // Shown sending: its options drawn pressed and out of reach, or the call gone.
            let sending = { (d.buttons["call:\(id):0"].map { $0.window != nil && !$0.isEnabled } ?? false) || DeskView.openCalls(hub.state ?? st).allSatisfy { $0["id"] as? String != id } }
            if let t = timedPress(opt, sending) { callT.append(t) }
            if perfWait(10, { DeskView.openCalls(hub.state ?? st).allSatisfy { $0["id"] as? String != id } }) { answeredT.append((CACurrentMediaTime() - t0) * 1000) }
            settle(0.4)
        }
        numbers["callOption"] = ms(callT)
        numbers["callAnswered"] = ms(answeredT)
        perfSay(numbers)
        check("perf_call_option_fast", callT.count >= 3 && median(callT) <= 100 && (callT.max() ?? .infinity) <= 200, "\(calls.count) calls drawn; \(ms(callT))")

        SelfTestBoard.perfNow = "foldedCallToChat"
        // 5. A folded call of a session (seen and left: told to the hub as seen here), one press: its card open and its
        // chat shown beside it.
        var foldT: [Double] = [], chevronT: [Double] = []
        let sessionCalls = d.seenCalls.values.filter { $0.chat != nil && $0.key.hasPrefix("s:") }.sorted { $0.mac < $1.mac }.prefix(3)
        for s in sessionCalls + sessionCalls {
            // Seen here (told to the hub), or folded back by its band's button after the first round.
            if d.rows["fold:\(s.mac)"] != nil { d.seenFold(s.mac) } else { hub.postSeen(["key": s.key, "mark": s.mark, "device": "mac"]) { _ in } }
            guard wait(5, { d.rows["folded:\(s.mac)"] != nil }) else { continue }
            if let t = timedPress(d.rows["folded:\(s.mac)"], { d.rows[s.mac] != nil && d.chat?.key == s.chat && d.selectedSession == s.chat && d.panelTab == .chat && d.detail?.window != nil }) { foldT.append(t) }
            settle(0.3)
            // Its band's chevron, its chat open beside it (0.1.126: "manually collapsing a card takes about 3 seconds").
            SelfTestBoard.perfNow = "foldChevronChatOpen"
            if d.rows["fold:\(s.mac)"] != nil, let t = timedPress(d.rows["fold:\(s.mac)"], { d.rows["folded:\(s.mac)"] != nil && d.rows[s.mac] == nil }) { chevronT.append(t) }
            SelfTestBoard.perfNow = "foldedCallToChat"
            settle(0.3)
            _ = d.escape()
            settle(0.3)
        }
        numbers["foldedCallToChat"] = ms(foldT)
        numbers["foldChevronChatOpen"] = ms(chevronT)
        check("perf_seen_fold_press_chat_open_under_100ms", chevronT.count == foldT.count && chevronT.count >= 4 && (chevronT.max() ?? .infinity) < 100, ms(chevronT))
        perfSay(numbers)
        check("perf_folded_call_opens_chat_fast", foldT.count >= 4 && foldT.count == sessionCalls.count * 2 && median(foldT) <= 150 && (foldT.max() ?? .infinity) <= 250, "\(sessionCalls.map(\.mac)); \(ms(foldT))")

        // 6. A call card pressed (not its answers): a call of a session with no piece of work opens that session's chat
        // (Chat tab, the call at its foot), never the call alone (2026-12-02: "When tapping a card while there's a choice
        // it will not open the right pannel but just show an empty pannel"); a call of no session opens the call alone,
        // whole and answerable (its answers in the panel). A call of budget-sheet's session comes in the hub's states.
        SelfTestBoard.perfNow = "callCard"
        if let x = (hub.state?.deskSessions ?? []).first(where: { $0.project == "budget-sheet" }) {
            let cp: [String: Any] = ["id": "perf-session-call", "kind": "ask", "state": "open", "projectId": x.project, "surfaceId": x.surfaceId, "title": "Show the totals by quarter too?",
                                     "options": ["Yes, by quarter", "Months only"], "created_at": ISO8601DateFormatter().string(from: Date())]
            hub.testPatch = { st in var r = st; r["checkpoints"] = (st["checkpoints"] as? [[String: Any]] ?? []) + [cp]; return r }
            _ = wait(10) { d.rows["call:perf-session-call"] != nil }
            let t = timedPress(d.rows["call:perf-session-call"], band: true) { d.selectedSession == x.key && d.chat?.key == x.key && d.panelTab == .chat && d.detail?.window != nil }
            check("perf_call_card_of_a_session_opens_its_chat", t != nil && d.selectedCall == nil, "\(t.map { "\(Int($0.rounded())) ms" } ?? "no chat"), call alone \(d.selectedCall ?? "none")")
            numbers["callCardToChat"] = t.map { "\(Int($0.rounded())) ms" } ?? "none"
            _ = d.escape()
            settle(0.3)
            hub.testPatch = nil
        } else { check("perf_call_card_of_a_session_opens_its_chat", false, "no budget-sheet session") }
        func keyRowsIn(_ v: NSView?) -> Int { guard let v else { return 0 }; return (v is DeskKeyRow ? 1 : 0) + v.subviews.reduce(0) { $0 + keyRowsIn($1) } }
        if let id = DeskView.openCalls(hub.state ?? st).compactMap({ $0["id"] as? String }).first(where: { $0 != "perf-session-call" && d.rows["call:\($0)"] != nil }) {
            let t = timedPress(d.rows["call:\(id)"], band: true) { d.selectedCall == id && d.detail?.window != nil }
            let cp = DeskView.openCalls(hub.state ?? st).first { $0["id"] as? String == id } ?? [:]
            check("perf_call_alone_whole", t != nil && keyRowsIn(d.detail) >= 2, "\(t.map { "\(Int($0.rounded())) ms" } ?? "no panel"), answers in the panel \(keyRowsIn(d.detail)); call \(id) of \(cp["projectId"] ?? "-")/\(cp["surfaceId"] ?? "-"), selected call \(d.selectedCall ?? "none") session \(d.selectedSession ?? "none"); \(d.log.suffix(3).joined(separator: " | "))")
            _ = d.escape()
            settle(0.3)
        } else { check("perf_call_alone_whole", false, "no call left") }
        perfSay(numbers)

        // 7. Typing (2026-12-03: "The app seems very slowed down, typing is lagging"): 40 keys into each kind of box while
        // two sessions write a step a second, each key timed from its press to the window drawn with it; the box the
        // same view all along, with the keyboard, nothing of the Desk built again while it is typed in; a selection
        // and a word being composed (marked text) kept across the hub's states.
        SelfTestBoard.perfNow = "typing"
        var boxes: [(String, String)] = []
        if let id = DeskView.openCalls(hub.state ?? st).compactMap({ $0["id"] as? String }).first(where: { $0 != "perf-session-call" && d.fields[$0] != nil }) { boxes.append(("call", id)) }
        if let k = d.fields.keys.sorted().first(where: { $0.hasPrefix("back:") }) { boxes.append(("backToYou", k)) }
        if let x = (hub.state?.deskSessions ?? []).first(where: { $0.project == "photo-sorter" }) ?? hub.state?.deskSessions.first {
            d.openChat(x.key)
            _ = wait(5) { d.fields["say:\(x.key)"] != nil }
            boxes.append(("chatPanel", "say:\(x.key)"))
        }
        for (name, key) in boxes {
            guard let f = d.fields[key] else { check("perf_typing_\(name)", false, "no box \(key)"); continue }
            f.scrollToVisible(f.bounds)
            window.makeFirstResponder(f)
            settle(0.2)
            guard let tv = f.currentEditor() as? NSTextView else { check("perf_typing_\(name)", false, "no editor"); continue }
            let b0 = d.updates.filter(\.built).count
            var keys: [Double] = [], lost = 0
            let words = "the peppers go out after the last frost"
            for (i, ch) in "\(words) .".prefix(40).enumerated() {
                let c = String(ch)
                guard let down = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                                  context: nil, characters: c, charactersIgnoringModifiers: c, isARepeat: false, keyCode: 0) else { continue }
                let before = tv.string.count
                let t0 = CACurrentMediaTime()
                // Queued as the person's key is: whatever the main thread has to do first, it waits for.
                NSApp.postEvent(down, atStart: false)
                let end = Date().addingTimeInterval(2)
                while tv.string.count == before, Date() < end {
                    if let ev = NSApp.nextEvent(matching: .keyDown, until: Date().addingTimeInterval(0.001), inMode: .default, dequeue: true) { window.sendEvent(ev) }
                    else { _ = RunLoop.main.run(mode: .default, before: Date().addingTimeInterval(0.001)) }
                }
                window.displayIfNeeded()
                CATransaction.flush()
                keys.append((CACurrentMediaTime() - t0) * 1000)
                if d.fields[key] !== f || window.firstResponder !== tv { lost += 1 }
                // The person's pace, the hub's states coming between the keys (every fifth key a longer pause).
                settle(i % 5 == 4 ? 0.35 : 0.09)
            }
            let builtWhileTyping = d.updates.filter(\.built).count - b0
            let same = d.fields[key] === f && window.firstResponder === tv && tv.string.hasPrefix(String(words.prefix(10)))
            // A selection in its words, then a word being composed, each across 1.5 s of the hub's states.
            tv.setSelectedRange(NSRange(location: 4, length: 7))
            Typing.lastKey = CACurrentMediaTime()
            settle(1.5)
            let caretKept = d.fields[key] === f && window.firstResponder === tv && tv.selectedRange() == NSRange(location: 4, length: 7)
            tv.setSelectedRange(NSRange(location: (tv.string as NSString).length, length: 0))
            tv.setMarkedText("\u{304B}", selectedRange: NSRange(location: 1, length: 0), replacementRange: NSRange(location: NSNotFound, length: 0))
            settle(2.5)
            let imeKept = d.fields[key] === f && window.firstResponder === tv && tv.hasMarkedText()
            tv.unmarkText()
            numbers["typing_\(name)"] = "\(ms(keys)); Desk builds while typed in \(builtWhileTyping), box replaced or keyboard lost \(lost)"
            check("perf_typing_\(name)", keys.count == 40 && median(keys) <= 16 && (keys.max() ?? .infinity) <= 33 && builtWhileTyping == 0 && lost == 0 && same && caretKept && imeKept,
                  "\(ms(keys)); builds \(builtWhileTyping), lost \(lost), same box \(same), selection kept \(caretKept), marked text kept \(imeKept)")
            // Its words cleared, the keyboard let go.
            f.stringValue = ""
            f.onChange?("")
            window.makeFirstResponder(nil)
            settle(0.4)
        }
        perfSay(numbers)
        _ = d.escape()
        settle(0.3)

        // The steady state again after the presses.
        let u1 = d.updates.count
        settle(6)
        let steady2 = Array(d.updates.suffix(max(0, min(400, d.updates.count - u1))))
        numbers["steadyAfter"] = "\(steady2.count) updates in 6 s, \(steady2.filter(\.built).count) full builds: \(ms(steady2.filter(\.built).map(\.ms)))"

        // 8. Seen, still waiting (0.1.126: "opened need you cards don't collapse anymore. And manually collapsing a card
        // takes about 3 seconds"): the seen watch on, the hub's states held still (no hub update arrives, the Desk alone
        // draws what he does). A call pressed stays full while it is the one selected; another selected, it folds under
        // Seen, still waiting in that same draw; the panel closed, the second folds too; a folded one opened again and its
        // band's chevron pressed: folded, drawn in under 100 ms.
        SelfTestBoard.perfNow = "seenFold"
        DeskView.seenOff = false
        d.seenWatchStart()
        d.pinned = hub.state ?? st
        settle(0.3)
        let seenIds = DeskView.openCalls(d.pinned ?? st).compactMap { $0["id"] as? String }.filter { $0 != "perf-session-call" && d.rows["call:\($0)"] != nil }
        d.main.contentView.scroll(to: .zero)
        d.main.reflectScrolledClipView(d.main.contentView)
        settle(0.2)
        if seenIds.count >= 2 {
            let (a, b) = (seenIds[0], seenIds[1])
            let fa = { d.rows["folded:call:\(a)"] != nil && d.rows["call:\(a)"] == nil }, fb = { d.rows["folded:call:\(b)"] != nil && d.rows["call:\(b)"] == nil }
            let ta = timedPress(d.rows["call:\(a)"], band: true) { d.selectedCall == a || d.detail?.window != nil }
            settle(0.3)
            let heldFull = d.rows["call:\(a)"] != nil
            let tb = timedPress(d.rows["call:\(b)"], band: true) { fa() && d.rows["call:\(b)"] != nil }
            check("perf_seen_opened_folds_when_another_is_selected", ta != nil && heldFull && tb != nil,
                  "pressed \(ta.map { "\(Int($0.rounded())) ms" } ?? "no panel"), held full \(heldFull), \(tb.map { "folded \(Int($0.rounded())) ms" } ?? "not folded"); selected call \(d.selectedCall ?? "none"); \(d.log.suffix(4).joined(separator: " | "))")
            settle(0.3)
            _ = d.escape()
            check("perf_seen_opened_folds_when_the_panel_closes", wait(1) { fb() }, d.log.suffix(3).joined(separator: " | "))
            settle(0.3)
            var foldT: [Double] = []
            var why = ""
            for i in 0..<4 {
                guard d.rows["folded:call:\(a)"] != nil else { why = "round \(i): not folded"; break }
                // In sight, as he presses it (one out of sight folds by itself).
                _ = timedPress(d.rows["folded:call:\(a)"]) { d.rows["fold:call:\(a)"] != nil }
                guard wait(3, { d.rows["fold:call:\(a)"] != nil }) else { why = "round \(i): not opened again; \(d.log.suffix(3).joined(separator: " | "))"; break }
                settle(0.3)
                if let t = timedPress(d.rows["fold:call:\(a)"], fa) { foldT.append(t) } else { why = "round \(i): chevron pressed, not folded: rows \(d.rows.keys.filter { $0.contains(a) }.sorted()); \(d.log.suffix(5).joined(separator: " | "))"; break }
                settle(0.3)
                _ = d.escape()
                settle(0.2)
            }
            numbers["seenFoldPress"] = ms(foldT)
            check("perf_seen_fold_press_under_100ms", foldT.count == 4 && (foldT.max() ?? .infinity) < 100, "\(ms(foldT)) \(why)")
        } else { check("perf_seen_opened_folds_when_another_is_selected", false, "calls drawn \(seenIds)") }
        d.seenTimer?.invalidate(); d.seenTimer = nil
        DeskView.seenOff = true
        d.seenHeld = []; d.seenOpened = []; d.seenSel = [:]; d.seenPressed = []
        d.pinned = nil
        settle(0.5)
        // 9. The sidebar's pages and Updates (the flow check of 0.1.126: Talk, Ideas, Rules and Ship opened in 242 to
        // 291 ms, Updates in 164 to 186 ms): each pressed from the Desk, timed to its page drawn, then the Desk row
        // pressed back; a page switch builds only what changes (the parts of the sidebar and the column kept).
        SelfTestBoard.perfNow = "sidePage"
        var sidePageT: [Double] = [], deskBackT: [Double] = [], sideBuilt: [String] = []
        d.show(project: nil)
        settle(0.5)
        for (key, shown) in [("talk", { d.talkShown }), ("page:ideas", { d.page == "ideas" }), ("page:rules", { d.page == "rules" }), ("page:ship", { d.page == "ship" }), ("page:pages", { d.page == "pages" })] as [(String, () -> Bool)] {
            if let t = timedPress(d.rows[key], { shown() && d.rows[key]?.fill == "card" }) { sidePageT.append(t) }
            sideBuilt.append("\(key) \(d.partsLast.built) built \(d.partsLast.reused) kept")
            settle(0.3)
            SelfTestBoard.perfNow = "deskBack"
            if let t = timedPress(d.rows["desk"], { !d.talkShown && d.page == nil && d.rows["desk"]?.fill == "card" }) { deskBackT.append(t) }
            SelfTestBoard.perfNow = "sidePage"
            settle(0.3)
        }
        numbers["sidePage"] = "\(ms(sidePageT)); \(sideBuilt.joined(separator: ", "))"
        numbers["sidePageBackToDesk"] = ms(deskBackT)
        check("perf_side_page_fast", sidePageT.count == 5 && (sidePageT.max() ?? .infinity) <= 150, numbers["sidePage"] ?? "")
        check("perf_side_page_back_fast", deskBackT.count == 5 && (deskBackT.max() ?? .infinity) <= 150, numbers["sidePageBackToDesk"] ?? "")
        SelfTestBoard.perfNow = "updates"
        var updT: [Double] = []
        for _ in 0..<3 {
            // Its button's own action, timed to Activity drawn (a mouse press posted at a button inside a kept part does
            // not reach it here; flowcheck's updates-opens-activity presses it as he does).
            guard let b = d.buttons["updates"], b.window === window else { break }
            window.displayIfNeeded()
            let t0 = CACurrentMediaTime()
            b.performClick(nil)
            if perfWait(5, { d.page == "activity" }) {
                window.contentView?.layoutSubtreeIfNeeded(); window.displayIfNeeded(); CATransaction.flush()
                updT.append((CACurrentMediaTime() - t0) * 1000)
            }
            settle(0.3)
            _ = d.escape()
            settle(0.3)
        }
        numbers["updates"] = ms(updT)
        check("perf_updates_fast", updT.count == 3 && (updT.max() ?? .infinity) <= 150, "\(ms(updT)); Updates drawn \(d.buttons["updates"]?.window != nil), page \(d.page ?? "none"); \(d.log.suffix(3).joined(separator: " | "))")
        perfSay(numbers)
        check("perf_steady_quiet", true, numbers["steady"] ?? "")
        check("perf_where_the_time_goes", true, SelfTestBoard.perfSlowest.sorted { $0.key < $1.key }.map { "\($0.key) slowest \(Int($0.value.0.rounded())) ms: \($0.value.1)" }.joined(separator: " | "))
        check("perf_numbers", true, numbers.sorted { $0.key < $1.key }.map { "\($0.key): \($0.value)" }.joined(separator: "; "))
        picture("perf-desk.png")

        // Opened for the relaunch (perf2 reads it folded).
        if d.rows["fold:idle"]?.accessibilityLabel()?.hasSuffix("folded") == true { d.rows["fold:idle"]?.press() }
        check("perf_idle_opened_for_relaunch", wait(3) { drawnIdle() == idleIds.count && sb.idleOpen }, "drawn \(drawnIdle()) of \(idleIds.count)")
    }

    /// The app again on the same data folder, at the person's scale: Idle folded on the Desk's sidebar and the board's.
    func screenPerf2() {
        let d = board.desk, hub = board.hub, sb = board.sidebar
        check("perf2_board_at_scale", wait(120) { (hub.state?.projects.count ?? 0) >= 45 }, "projects \(hub.state?.projects.count ?? 0)")
        if !board.deskShown { board.showDesk(why: "perf2") }
        settle(1)
        guard let st = hub.state else { return }
        let idleIds = st.projects.map(\.id).filter { d.status(st, $0, st.works, DeskView.openCalls(st)).rank >= 5 }
        let drawn = idleIds.filter { d.rows["project:\($0)"] != nil }
        check("perf2_idle_folded_after_relaunch", idleIds.count >= 28 && !sb.idleOpen && drawn.isEmpty && d.rows["fold:idle"]?.accessibilityLabel() == "Idle, \(idleIds.count), folded",
              "idle \(idleIds.count), open \(sb.idleOpen), drawn \(drawn.count), head \(d.rows["fold:idle"]?.accessibilityLabel() ?? "none")")
        picture("perf2-desk.png")
    }
}
