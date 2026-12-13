// --screen desk: Talk's message box growing and shrinking a line at a time over a busy talk (2026-12-13: "in Talk mode
// going to the next line (making the chat box taller) is laggy"). The Desk held on a talk of 80 messages, Markdown
// replies with code blocks, and 14 items in Came out of this; then Option+Return keys as the person presses them, each
// timed from the key to the frame drawn with the taller box:
//
// - nothing is built again for a line: the thread's builds and the Desk's builds stay put;
// - the box follows its words: a line taller per new line up to its most (8), then the same height with the caret in
//   sight, then a line shorter per line deleted, back to one line;
// - the thread follows the box: its foot just above the box, read at its newest;
// - the numbers beside the same keys with the thread built again for each line, as 0.1.147 did
//   (DeskTalkPage.rebuildOnHeight), on the same talk.

import AppKit

extension SelfTestBoard {
    /// A busy talk: `n` messages, the person's and the lead's, and what came out of them.
    static func busyTalk(_ base: [String: Any], _ n: Int) -> [String: Any] {
        var msgs: [[String: Any]] = [], items: [[String: Any]] = []
        let at = "2026-12-13T09:00:00.000Z"
        for i in 0..<n {
            if i % 2 == 0 {
                msgs.append(["id": "y\(i)", "kind": "you", "at": at, "text": "Question \(i / 2 + 1): what happens to the checker's proof when the base moves under a piece of work, and who decides whether it is checked again or refused?"])
            } else {
                var text = "Reply \(i / 2 + 1). The proof is tied to the commit it was made on, so a moved base makes it stale.\n\n- Check it again on the new base when nothing it touched moved.\n- Refuse its **Accept** until it is, and say which files are in the way.\n\nThat keeps `main` whole: nothing is ever half merged, and the Desk says where the work runs."
                if i % 5 == 1 { text += "\n\n```sh\ngit merge-base --is-ancestor \"$proof\" main || ravenry checker again \"$work\"\n```" }
                msgs.append(["id": "r\(i)", "kind": "reply", "at": at, "model": ["family": i % 3 == 0 ? "fable" : "opus", "name": i % 3 == 0 ? "Fable 5.2" : "Opus 5.5"], "text": text])
                if items.count < 14 {
                    let k = items.count % 3 == 2 ? "open" : "decided"
                    items.append(["id": "it\(i)", "kind": k, "text": "Item \(items.count + 1): a proof made on a base that moved is checked again before its Accept.", "from": ["model": "Opus 5.5", "family": "opus", "at": at, "reply": "r\(i)"]])
                }
            }
        }
        var t = base
        t["open"] = true
        t["items"] = items
        t["talk"] = ["messages": msgs, "replying": false, "startedAt": at]
        return t
    }

    func deskTalkBox(_ d: DeskView, _ hub: HubClient) {
        let page = d.talkPage
        guard var raw = hub.state?.raw else { check("talk_box_state", false, "no state"); return }
        let base = raw["talk"] as? [String: Any] ?? [:]
        size(1440, 900)
        if let r = d.rows["talk"] { click(r) }
        // A short talk first: its thread at the foot of its column, by the box, and still there a line taller.
        raw["talk"] = SelfTestBoard.busyTalk(base, 4)
        d.pinned = HubState(raw)
        settle(0.6)
        func lastAtFoot() -> Bool {
            guard let v = page.rows["reply:r3"] else { return false }
            let r = v.convert(v.bounds, to: page.thread.contentView)
            return abs(page.thread.contentView.bounds.maxY - page.thread.stack.edgeInsets.bottom - r.maxY) < 2
        }
        let shortFoot = lastAtFoot(), shortBuilds = page.threadBuilds
        page.field.stringValue = "One\nTwo\nThree"
        page.field.controlTextDidChange(Notification(name: NSControl.textDidChangeNotification, object: page.field))
        window.contentView?.superview?.layoutSubtreeIfNeeded()
        let tallerFoot = lastAtFoot()
        check("talk_box_short_thread_at_foot", shortFoot && tallerFoot && page.threadBuilds == shortBuilds,
              "at foot \(shortFoot), a box two lines taller \(tallerFoot), thread built \(page.threadBuilds - shortBuilds) times; last reply \(page.rows["reply:r3"].map { $0.convert($0.bounds, to: page.thread.contentView) } ?? .zero) in \(page.thread.contentView.bounds)")
        page.field.stringValue = ""
        page.field.controlTextDidChange(Notification(name: NSControl.textDidChangeNotification, object: page.field))
        raw["talk"] = SelfTestBoard.busyTalk(base, 80)
        d.pinned = HubState(raw)
        settle(0.8)
        let replies = page.rows.keys.filter { $0.hasPrefix("reply:") }.count
        check("talk_box_busy_thread", d.talkShown && replies == 40 && page.rows["card:decided"] != nil && page.rows["card:open"] != nil, "shown \(d.talkShown), replies \(replies)")
        window.makeFirstResponder(page.field)
        page.field.stringValue = "Line 1"
        settle(0.3)
        guard let tv = page.field.currentEditor() as? NSTextView else { check("talk_box_editor", false); d.pinned = nil; return }
        tv.setSelectedRange(NSRange(location: (tv.string as NSString).length, length: 0))
        func key(_ chars: String, _ code: UInt16, _ mods: NSEvent.ModifierFlags) -> Double {
            guard let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: mods, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                           context: nil, characters: chars, charactersIgnoringModifiers: chars, isARepeat: false, keyCode: code) else { return .infinity }
            let before = tv.string
            let t0 = CACurrentMediaTime()
            // Queued as the person's key is, then the window laid out and drawn with what it changed.
            NSApp.postEvent(e, atStart: false)
            let end = Date().addingTimeInterval(2)
            while tv.string == before, Date() < end {
                if let ev = NSApp.nextEvent(matching: .keyDown, until: Date().addingTimeInterval(0.001), inMode: .default, dequeue: true) { window.sendEvent(ev) }
                else { _ = RunLoop.main.run(mode: .default, before: Date().addingTimeInterval(0.001)) }
            }
            window.contentView?.superview?.layoutSubtreeIfNeeded()
            window.displayIfNeeded()
            CATransaction.flush()
            return (CACurrentMediaTime() - t0) * 1000
        }
        let thread = page.thread
        func follows() -> Bool {
            let box = page.field.convert(page.field.bounds, to: page)
            return thread.atFoot && thread.frame.maxY <= box.minY - 18 && abs(page.field.frame.height - page.field.intrinsicContentSize.height) < 0.5
        }
        func ms(_ xs: [Double]) -> String {
            let s = xs.sorted()
            return s.isEmpty ? "none" : String(format: "median %.1f ms, max %.1f ms over %d lines", s[s.count / 2], s.last!, s.count)
        }
        func median(_ xs: [Double]) -> Double { xs.isEmpty ? .infinity : xs.sorted()[xs.count / 2] }
        // Ten lines added (Option+Return, then its words, as typed), then nine taken away (Backspace on an emptied line).
        func run() -> (grow: [Double], shrink: [Double], up: [CGFloat], down: [CGFloat], caret: Bool, follow: Bool, builds: Int, deskBuilds: Int) {
            page.field.stringValue = "Line 1"
            page.field.invalidateIntrinsicContentSize()
            tv.setSelectedRange(NSRange(location: (tv.string as NSString).length, length: 0))
            settle(0.3)
            let b0 = page.threadBuilds, u0 = d.builtCount
            var grow: [Double] = [], shrink: [Double] = [], up = [page.field.frame.height], down: [CGFloat] = [], follow = true, caret = true
            for n in 2...11 {
                grow.append(key("\r", 36, [.option]))
                tv.insertText("Line \(n)", replacementRange: tv.selectedRange())
                window.contentView?.superview?.layoutSubtreeIfNeeded()
                up.append(page.field.frame.height)
                follow = follow && follows()
                // Past its most lines: the caret (the last line) in sight inside the box.
                if n > page.field.maxLines, let lm = tv.layoutManager, let tc = tv.textContainer {
                    let g = lm.glyphIndexForCharacter(at: max(0, (tv.string as NSString).length - 1))
                    let r = lm.lineFragmentRect(forGlyphAt: g, effectiveRange: nil).offsetBy(dx: tv.textContainerOrigin.x, dy: tv.textContainerOrigin.y)
                    caret = caret && tv.visibleRect.insetBy(dx: 0, dy: -1).contains(NSPoint(x: tv.visibleRect.midX, y: r.midY)) && tc.size.width > 0
                }
                settle(0.05)
            }
            if !DeskTalkPage.rebuildOnHeight { deskShot("talk-box-grown.png") }
            for _ in 0..<10 {
                // The last line's words gone (no height change), then the key that takes the line itself away.
                let s = tv.string as NSString
                let nl = s.range(of: "\n", options: .backwards)
                guard nl.location != NSNotFound else { break }
                tv.setSelectedRange(NSRange(location: nl.location + 1, length: s.length - nl.location - 1))
                tv.delete(nil)
                window.contentView?.superview?.layoutSubtreeIfNeeded()
                shrink.append(key("\u{7F}", 51, []))
                window.contentView?.superview?.layoutSubtreeIfNeeded()
                down.append(page.field.frame.height)
                follow = follow && follows()
                settle(0.05)
            }
            return (grow, shrink, up, down, caret, follow, page.threadBuilds - b0, d.builtCount - u0)
        }
        DeskTalkPage.rebuildOnHeight = true
        let old = run()
        DeskTalkPage.rebuildOnHeight = false
        let now = run()
        let lineH = ceil(NSLayoutManager().defaultLineHeight(for: page.field.font ?? Fonts.pt(14)))
        let most = page.field.maxLines
        // One line taller per line up to its most, then held; the same heights back down, to the one line it started at.
        let grows = (1..<most).allSatisfy { abs(now.up[$0] - now.up[$0 - 1] - lineH) < 1.5 } && (most..<now.up.count).allSatisfy { abs(now.up[$0] - now.up[most - 1]) < 0.5 }
        let shrinks = now.down.count == 10 && (0..<now.down.count).allSatisfy { i in abs(now.down[i] - now.up[9 - i]) < 0.5 } && abs((now.down.last ?? 0) - now.up[0]) < 0.5
        let heights = "up \(now.up.map { Int($0) }), down \(now.down.map { Int($0) })"
        check("talk_box_lines_build_nothing", now.builds == 0 && now.deskBuilds == 0, "thread built \(now.builds) times, Desk \(now.deskBuilds) (before: thread \(old.builds), Desk \(old.deskBuilds))")
        check("talk_box_grows_per_line_then_scrolls", grows && now.caret, "\(heights); line \(Int(lineH)), most \(most) lines, caret in sight \(now.caret)")
        check("talk_box_shrinks_per_line", shrinks, heights)
        check("talk_box_thread_follows", now.follow, "thread \(thread.frame), at foot \(thread.atFoot)")
        let all = now.grow + now.shrink, before = old.grow + old.shrink
        check("talk_box_line_fast", median(all) <= 40 && (all.max() ?? .infinity) <= 80 && median(all) * 5 < median(before),
              "after: grow \(ms(now.grow)), shrink \(ms(now.shrink)); before (thread built again per line): grow \(ms(old.grow)), shrink \(ms(old.shrink))")
        page.field.stringValue = ""
        page.field.invalidateIntrinsicContentSize()
        window.makeFirstResponder(nil)
        d.pinned = nil
        settle(0.5)
        if let a = d.rows["desk"] { click(a) }
        _ = wait(3) { !d.talkShown }
    }
}
