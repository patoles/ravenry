// --screen chatfast (sidetest.mjs): a session's chat on the Desk as a chat app (2026-12-01: "The chat feels a bit
// sluggish, when sending a message there's a delay before it appears, it should feel like a real chat app"), on
// reel-maker's chat (it answers what it is sent, desk-fixture.mjs deskReact), its transcript written here as Claude
// Code writes it. Measured, with the targets:
//
// - Send (Return in the box): his bubble drawn in the same pass, under 50 ms, with its quiet sending mark; the box
//   empty while his bubble shows and still focused (0.1.123: "When sending a message the message stays in the input
//   while it already appeared in the feed"); the chat at its foot. The mark goes once the hub says it was typed;
//   refused, the bubble says so with Try again and his words come back into the box; Try again sends it, the box
//   empty again.
// - A reply written to the transcript: its bubble in the chat under 500 ms (five writes, the slowest counted).
// - No full redraw: the rows already shown are the same views after an update.
// - Reading older items (scrolled up): an update under the view moves nothing.
// - Opened again (after another session's chat): its last items at once.
// The numbers go in the report as checks' details ("chatfast_numbers").

import AppKit
import QuartzCore

extension SelfTestBoard {
    /// The main loop run in small steps until `cond` (a time measured to a few ms, not the 50 ms of `wait`).
    private func fastWait(_ timeout: Double, _ cond: () -> Bool) -> Bool {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if cond() { return true }
            _ = RunLoop.main.run(mode: .default, before: Date().addingTimeInterval(0.002))
        }
        return cond()
    }

    private func bubbleWith(_ c: DeskChat, _ words: String) -> Box? {
        c.bubbles.values.first { findLabel($0) { $0 == words } || (self.docIn($0)?.text.string.trimmingCharacters(in: .whitespacesAndNewlines) == words) }
    }

    private func docIn(_ v: NSView) -> DocView? {
        if let d = v as? DocView { return d }
        for s in v.subviews { if let d = docIn(s) { return d } }
        return nil
    }

    private func buttonIn(_ v: NSView, _ title: String) -> RButton? {
        if let b = v as? RButton, b.title == title, !b.isHidden { return b }
        for s in v.subviews { if let b = buttonIn(s, title) { return b } }
        return nil
    }

    /// The bubble's row in the chat's clip: inside what shows.
    private func inView(_ c: DeskChat, _ b: NSView) -> Bool {
        let clip = c.view.scroll.contentView
        let r = b.convert(b.bounds, to: clip)
        return b.window != nil && r.maxY <= clip.bounds.maxY + 1 && r.minY >= clip.bounds.minY - 1
    }

    func screenChatFast() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk, hub = board.hub
        var numbers: [String: Any] = [:]
        check("chatfast_reel_on_desk", wait(30) { hub.state?.deskSessions.contains { $0.project == "reel-maker" } == true && hub.state?.deskSessions.contains { $0.project == "chord-lab" } == true },
              "\(hub.state?.deskSessions.map(\.project) ?? [])")
        guard let reel = hub.state?.deskSessions.first(where: { $0.project == "reel-maker" })?.key,
              let chord = hub.state?.deskSessions.first(where: { $0.project == "chord-lab" })?.key else { return }
        // reel-maker's transcript, as sidetest.mjs names it.
        let tr = (try? String(contentsOfFile: out + ".transcript", encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines)
        check("chatfast_transcript_known", tr.map { FileManager.default.fileExists(atPath: $0) } == true, tr ?? "none")
        guard let file = tr else { return }
        let head = (try? String(contentsOfFile: file, encoding: .utf8))?.split(separator: "\n").first.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [String: Any] } ?? [:]
        var un = 0
        func rec(_ o: [String: Any]) {
            un += 1
            var r: [String: Any] = ["isSidechain": false, "cwd": head["cwd"] ?? "", "sessionId": head["sessionId"] ?? "", "uuid": "cfm\(un)", "timestamp": chatFastStamp.string(from: Date())]
            for (k, v) in o { r[k] = v }
            guard let data = try? JSONSerialization.data(withJSONObject: r), let h = FileHandle(forWritingAtPath: file) else { return }
            h.seekToEndOfFile(); h.write(data); h.write(Data("\n".utf8)); try? h.close()
        }
        func user(_ text: String) { rec(["type": "user", "message": ["role": "user", "content": text]]) }
        func said(_ text: String) { rec(["type": "assistant", "message": ["model": "claude-opus-5-5", "stop_reason": "end_turn", "content": [["type": "text", "text": text]]]]) }
        func end() { rec(["type": "system", "subtype": "turn_duration", "durationMs": 2000]) }
        // Earlier exchanges, enough to read above the view.
        for i in 1...12 { user("Earlier cut \(i): trim the intro to four seconds"); said("Trimmed cut \(i).\n\nThe intro is four seconds now and the music fades in under it."); end() }

        board.showDesk(why: "test chatfast")
        d.pinned = nil
        d.show(project: nil)
        d.openChat(reel)
        settle(0.5)
        guard let c = d.chat, c.key == reel else { check("chatfast_chat_opens", false, d.log.suffix(3).joined(separator: " | ")); return }
        check("chatfast_chat_opens", wait(10) { c.loaded && c.items.count > 10 }, "\(c.items.count) items")
        settle(0.6)
        let key = "say:\(reel)"
        guard let f0 = d.fields[key] else { check("chatfast_field", false, "\(d.fields.keys.sorted())"); return }
        window.makeFirstResponder(f0)
        settle(0.2)

        // ---- Send: his bubble in the same pass, its mark until the hub says it was typed.
        var sendMs: [Double] = []
        var first: (empty: Bool, focused: Bool, inView: Bool, mark: Bool)?
        for i in 1...5 {
            let words = "Keep the fade on cut \(i)"
            guard let f = d.fields[key] else { break }
            if window.firstResponder !== f.currentEditor() { window.makeFirstResponder(f) }
            f.stringValue = words; f.onChange?(words)
            let t0 = CACurrentMediaTime()
            f.onSubmit?(words)
            window.contentView?.layoutSubtreeIfNeeded()
            window.displayIfNeeded()
            let b = bubbleWith(c, words)
            let ms = (CACurrentMediaTime() - t0) * 1000
            if b != nil { sendMs.append(ms) }
            if i == 1, let b {
                let fe = d.fields[key]
                first = (fe?.stringValue == "", fe.map { window.firstResponder === $0.currentEditor() } == true, inView(c, b),
                         c.rows.values.first { b.isDescendant(of: $0) }.map { r in findLabel(r) { $0 == t("desk.chatSending") } } == true)
            }
            _ = wait(6) { d.log.filter { $0.hasPrefix("replied \(reel)") }.count >= i }
            settle(0.3)
        }
        let maxSend = sendMs.max() ?? -1
        numbers["sendToBubbleMs"] = ["median": sendMs.sorted()[sendMs.count / 2], "max": maxSend, "n": sendMs.count]
        check("chatfast_send_bubble_under_50ms", sendMs.count == 5 && maxSend < 50, "\(sendMs.map { String(format: "%.1f", $0) })")
        check("chatfast_send_box_empty_focused_in_view", first.map { $0.empty && $0.focused && $0.inView } == true, "\(String(describing: first))")
        check("chatfast_send_sending_mark", first?.mark == true, "\(String(describing: first))")
        check("chatfast_sending_mark_goes", wait(8) { !findLabel(c.view) { $0 == t("desk.chatSending") } })
        // While it works on what he sent: its live row at the foot (Thinking from Send, then its step), saying the very
        // line the panel's head says (2026-12-02: the head said "Thinking about ..." while it said "Working, nothing
        // said yet").
        let row = { hub.state?.deskSessions.first { $0.key == reel } }
        let workingNow = row()?.group == "moving"
        let sameLine = wait(4) { row()?.group != "moving" || (row()?.now ?? "").isEmpty || (c.rows["live"].map { r in self.findLabel(r) { $0 == row()?.now } } ?? false) }
        check("chatfast_live_row_while_working", !workingNow || (c.order.last == "live" && sameLine),
              "working \(workingNow), now \"\(row()?.now ?? "")\", last \(c.order.last ?? "-"), \(c.log.suffix(6).joined(separator: " | "))")
        deskShot("chatfast-mac-sent.png")
        // Refused: the bubble says so with Retry; Retry sends it again.
        hub.testPostAnswers["/api/desk/reply"] = (409, ["error": "That session has ended or handed off, so nothing was typed."])
        let bad = "Move the titles to the end"
        if let f = d.fields[key] { f.stringValue = bad; f.onChange?(bad); f.onSubmit?(bad) }
        let retry = { self.buttonIn(c.view, t("notice.tryAgain")) }
        check("chatfast_refused_says_so_with_retry", wait(4) { retry() != nil && self.findLabel(c.view) { $0.contains("ended or handed off") } }, c.log.suffix(3).joined(separator: " | "))
        check("chatfast_refused_words_back_in_box", d.fields[key]?.stringValue == bad, d.fields[key]?.stringValue ?? "no field")
        deskShot("chatfast-mac-refused.png")
        hub.testPostAnswers.removeValue(forKey: "/api/desk/reply")
        let posts0 = hub.sent.filter { $0 == "POST /api/desk/reply" }.count
        retry()?.performClick(nil)
        check("chatfast_retry_sends_again", wait(6) { hub.sent.filter { $0 == "POST /api/desk/reply" }.count > posts0 && retry() == nil && !self.findLabel(c.view) { $0 == t("desk.chatSending") } })
        check("chatfast_retry_takes_words_from_box", d.fields[key]?.stringValue == "", d.fields[key]?.stringValue ?? "no field")
        settle(1.0)

        // ---- Not sent (2026-12-02: "Unsent or failed messages keep accumulating as most recent message so they hide our
        // conversation"): it stays where it was sent, above what the session wrote after it; the same words not sent
        // again are that one bubble with the newest why, never a second copy; its x dismisses it.
        func send(_ w: String) { if let f = d.fields[key] { f.stringValue = w; f.onChange?(w); f.onSubmit?(w) } }
        func waiting(_ w: String) -> [Int] { c.pending.indices.filter { c.pending[$0].text == w } }
        func dismissButton(_ v: NSView) -> RButton? {
            if let b = v as? RButton, b.toolTip == t("desk.chatDismiss"), !b.isHidden { return b }
            for s in v.subviews { if let b = dismissButton(s) { return b } }
            return nil
        }
        hub.testPostAnswers["/api/desk/reply"] = (409, ["error": "Claude did not take it: it stayed in its prompt, so Ravenry took it back out. Try again.", "notSent": true])
        let lost = "Cover the intro with the title card"
        send(lost)
        _ = wait(4) { retry() != nil }
        settle(0.4)
        said("The title card goes over the intro now.")
        end()
        let placed = wait(6) {
            guard let n = waiting(lost).first, let me = c.order.firstIndex(of: "pending#\(n)"),
                  let reply = c.order.lastIndex(where: { id in id.hasPrefix("reply@") && c.rows[id].map { r in self.findLabel(r) { $0.contains("title card goes over") } || (self.docIn(r)?.text.string.contains("title card goes over") ?? false) } == true }) else { return false }
            return me < reply
        }
        check("chatfast_not_sent_stays_at_its_place_in_time", placed, "\(c.order.suffix(6)) \(c.log.suffix(4).joined(separator: " | "))")
        hub.testPostAnswers["/api/desk/reply"] = (409, ["error": "Claude did not take it again.", "notSent": true])
        send(lost)
        check("chatfast_same_words_not_sent_again_one_bubble", wait(4) { waiting(lost).count == 1 && self.findLabel(c.view) { $0.contains("did not take it again") } },
              "\(waiting(lost).count) bubbles, \(c.log.suffix(4).joined(separator: " | "))")
        deskShot("chatfast-mac-not-sent-in-place.png")
        dismissButton(c.view)?.performClick(nil)
        check("chatfast_not_sent_dismissed_by_its_x", wait(3) { waiting(lost).isEmpty && retry() == nil }, c.log.suffix(3).joined(separator: " | "))
        if let f = d.fields[key] { f.stringValue = ""; f.onChange?("") }
        // His own half-typed words in its prompt: Clear it and send clears those words (as the hub named them), then sends.
        hub.testPostAnswers["/api/desk/reply"] = (409, ["error": "There is half-typed text in its prompt, typed in its terminal. Finish it in Ravenry, or clear it, so it is not mixed in.", "draft": "my own half reply"])
        hub.testPostAnswers["/api/desk/draft"] = (200, ["ok": true, "cleared": 17])
        let mixed = "Louder music on the outro"
        send(mixed)
        let clearSend = { self.buttonIn(c.view, t("desk.chatClearSend")) }
        check("chatfast_half_typed_offers_clear_and_send", wait(4) { clearSend() != nil }, c.log.suffix(3).joined(separator: " | "))
        hub.testPostAnswers.removeValue(forKey: "/api/desk/reply")
        let posts1 = hub.sent.filter { $0 == "POST /api/desk/reply" }.count
        clearSend()?.performClick(nil)
        let cleared = { hub.sentBodies.last { $0.path == "/api/desk/draft" }?.body }
        check("chatfast_clear_and_send_clears_then_sends", wait(6) { cleared()?["act"] as? String == "clear" && cleared()?["draft"] as? String == "my own half reply"
                && hub.sent.filter { $0 == "POST /api/desk/reply" }.count > posts1 && retry() == nil },
              "\(cleared() ?? [:]) \(c.log.suffix(4).joined(separator: " | "))")
        hub.testPostAnswers.removeValue(forKey: "/api/desk/draft")
        if let f = d.fields[key] { f.stringValue = ""; f.onChange?("") }
        _ = wait(6) { d.log.filter { $0.hasPrefix("replied \(reel)") }.count >= 7 }
        settle(1.0)

        // ---- Its box keeps lines (the sweep: "the chat's reply box is a one-line field"): three pasted lines stay three,
        // Option+Return starts a fourth, a pasted picture's mark (U+FFFC) never stays, Return sends them as lines.
        // The box as drawn now (a new state may draw the panel again, its words and keyboard kept).
        func box() -> DeskField? { d.fields[key] }
        func editor() -> NSTextView? { if let f = box(), window.firstResponder !== f.currentEditor() { window.makeFirstResponder(f) }; return box()?.currentEditor() as? NSTextView }
        if let f0 = box() {
            window.makeFirstResponder(f0)
            settle(0.2)
            let h0 = f0.superview?.frame.height ?? 0
            if let ed = editor() { ed.insertText("Cut the intro\nKeep the fade\nEnd on the logo", replacementRange: ed.selectedRange()) }
            settle(0.2)
            window.contentView?.layoutSubtreeIfNeeded()
            let f = box() ?? f0
            let three = (f.stringValue, (f as? DeskSayField)?.lines ?? 0, f.superview?.frame.height ?? 0)
            check("chatfast_box_keeps_pasted_lines", three.0 == "Cut the intro\nKeep the fade\nEnd on the logo" && three.1 == 3 && three.2 > h0 + 30, "\(three) from \(h0)")
            if let ed = editor(), let f = box() { _ = f.control(f, textView: ed, doCommandBy: #selector(NSResponder.insertNewlineIgnoringFieldEditor(_:))) }
            if let ed = editor() { ed.insertText("Then the credits\u{FFFC}", replacementRange: ed.selectedRange()) }
            settle(0.2)
            let four = "Cut the intro\nKeep the fade\nEnd on the logo\nThen the credits"
            check("chatfast_box_new_line_no_picture_mark", box()?.stringValue == four, (box()?.stringValue ?? "-").debugDescription)
            window.contentView?.layoutSubtreeIfNeeded()
            deskShot("chatfast-mac-box-lines.png")
            if let ed = editor(), let f = box() { _ = f.control(f, textView: ed, doCommandBy: #selector(NSResponder.insertNewline(_:))) }
            settle(0.1)
            let sentLines = c.pending.last?.text
            check("chatfast_box_sends_its_lines", sentLines == four && d.fields[key]?.stringValue == "", "\(sentLines.debugDescription) box \(d.fields[key]?.stringValue.debugDescription ?? "-")")
            _ = wait(6) { d.log.filter { $0.hasPrefix("replied \(reel)") }.count >= 8 }
            // Two sent back to back: each typed in its turn, in order, none refused as half-typed words.
            for w in ["Quick one: shorter titles", "Quick two: louder music"] { if let f = box() { f.stringValue = w; f.onChange?(w); f.onSubmit?(w) } }
            let both = wait(10) { d.log.filter { $0.hasPrefix("replied \(reel)") }.count >= 10 }
            check("chatfast_back_to_back_both_typed_in_order", both && !d.log.contains { $0.hasPrefix("reply \(reel) refused") && $0.contains("Quick") }
                  && (d.log.firstIndex { $0 == "reply \(reel): Quick one: shorter titles" } ?? 99999) < (d.log.firstIndex { $0 == "reply \(reel): Quick two: louder music" } ?? -1),
                  d.log.suffix(6).joined(separator: " | "))
        }
        settle(2.5)

        // ---- Stop and say this (a worker on cards mid-turn): the words and what was added go together, as Return sends.
        let pic = dir.appendingPathComponent("stop-say.png")
        try? (NSImage(size: NSSize(width: 40, height: 30), flipped: false) { r in NSColor.systemTeal.setFill(); r.fill(); return true }.tiffRepresentation.flatMap { NSBitmapImageRep(data: $0)?.representation(using: .png, properties: [:]) })?.write(to: pic)
        let pk = DeskPick(id: 9901, name: "stop-say.png", size: 120, image: NSImage(contentsOf: pic))
        pk.path = pic.path; pk.saving = false
        DeskAttach.picks[reel] = [pk]
        hub.testPostAnswers["/api/workers/stop"] = (200, ["ok": true, "worker": "w-test", "via": "stream"])
        if let x = hub.state?.deskSessions.first(where: { $0.key == reel }) { d.stopAndSay(x, work: "w-test", words: "Stop, and use this frame instead") }
        let stopBody = { hub.sentBodies.last { $0.path == "/api/workers/stop" }?.body }
        let carried = wait(4) { (stopBody()?["paths"] as? [String]) == [pic.path] && stopBody()?["text"] as? String == "Stop, and use this frame instead" }
        let shown = c.pending.last.map { $0.text == "Stop, and use this frame instead" && $0.files.count == 1 } ?? false
        check("chatfast_stop_and_say_sends_what_was_added", carried && shown && (DeskAttach.picks[reel] ?? []).isEmpty, "\(stopBody() ?? [:]) shown \(shown)")
        hub.testPostAnswers.removeValue(forKey: "/api/workers/stop")
        settle(0.5)

        // ---- A reply written to its transcript: in the chat within 500 ms; the rows shown kept.
        c.view.toFoot()
        settle(0.3)
        var writeMs: [Double] = []
        var slow: [String] = []
        var keptWorst = 1.0
        for i in 1...5 {
            let before = Dictionary(uniqueKeysWithValues: c.rows.map { ($0.key, ObjectIdentifier($0.value)) })
            let q = "Next cut \(i): where does the music start?", a = "Answer \(i): the music starts on the second beat of the intro."
            user(q)
            let t0 = CACurrentMediaTime()
            said(a); end()
            let ok = fastWait(6) { self.bubbleWith(c, a) != nil }
            writeMs.append(ok ? (CACurrentMediaTime() - t0) * 1000 : 9999)
            if (writeMs.last ?? 0) > 300 { slow.append("\(Int(writeMs.last ?? 0)) ms: " + (d.log.suffix(4) + c.log.suffix(4)).joined(separator: " | ")) }
            settle(0.3)
            let stillIds = before.filter { k, _ in c.rows[k] != nil && !k.hasPrefix("live") && !k.hasPrefix("pending") && k.contains("@") }
            let kept = stillIds.filter { k, v in c.rows[k].map { ObjectIdentifier($0) } == v }.count
            if !stillIds.isEmpty { keptWorst = min(keptWorst, Double(kept) / Double(stillIds.count)) }
        }
        numbers["writeToBubbleMs"] = ["median": writeMs.sorted()[writeMs.count / 2], "max": writeMs.max() ?? -1, "n": writeMs.count]
        numbers["keptOnUpdate"] = "\(Int(keptWorst * 100))%"
        check("chatfast_transcript_reply_under_500ms", (writeMs.max() ?? 9999) < 500, "\(writeMs.map { String(format: "%.0f", $0) }) \(slow.joined(separator: " || "))")
        check("chatfast_no_full_redraw_per_update", keptWorst >= 0.95, "kept at worst \(Int(keptWorst * 100))% of the rows shown")
        check("chatfast_at_foot_after_replies", c.atFoot)
        deskShot("chatfast-mac-replies.png")

        // ---- Reading older items: an update under the view moves nothing.
        let docH = c.view.scroll.documentView?.frame.height ?? 0
        c.view.scrollTo(docH * 0.3)
        // As his own scroll leaves it: no longer at the foot.
        c.view.stick = false
        settle(0.4)
        let clip = c.view.scroll.contentView
        let top = c.order.first { id in id.contains("@") && (c.box(of: id).map { $0.minY >= clip.bounds.minY } ?? false) }
        let off0 = top.flatMap { c.box(of: $0) }.map { $0.minY - clip.bounds.minY }
        let late = "A reply written while he reads older cuts."
        user("And the credits?"); said(late); end()
        _ = fastWait(6) { self.bubbleWith(c, late) != nil }
        settle(0.4)
        let off1 = top.flatMap { c.box(of: $0) }.map { $0.minY - clip.bounds.minY }
        numbers["scrollMoveWhileReadingPt"] = off0.flatMap { a in off1.map { abs($0 - a) } } ?? -1
        check("chatfast_no_scroll_jump_reading_older", off0 != nil && off1 != nil && abs(off1! - off0!) <= 1 && !c.atFoot, "\(top ?? "-") \(String(describing: off0)) -> \(String(describing: off1))")

        // ---- Opened again: its last items at once.
        d.openChat(chord)
        _ = wait(8) { d.chat?.key == chord && d.chat?.loaded == true }
        settle(0.3)
        d.openChat(reel)
        let again = d.chat
        let shownAtOnce = again.map { $0.loaded && $0.items.count > 10 && !$0.rows.isEmpty } ?? false
        numbers["reopenItemsAtOnce"] = again?.items.count ?? 0
        check("chatfast_reopen_last_items_at_once", shownAtOnce, "\(again?.items.count ?? -1) items, loaded \(again?.loaded ?? false)")
        settle(0.8)
        deskShot("chatfast-mac-reopened.png")
        let j = (try? JSONSerialization.data(withJSONObject: numbers, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? "{}"
        check("chatfast_numbers", true, j)
        // A panel left on the other side of its Chat switch stays current (SelfTestDeskOtherSide.swift).
        let fake = (try? String(contentsOfFile: out + ".fake", encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines)
        deskOtherSideFresh(d, hub, reel: reel, chord: chord, fake: fake, said: said, end: end)
        d.select(session: nil)
        settle(0.3)
        // The tab's terminal under the Desk never gets what he types here (SelfTestCoveredKeys.swift, 2026-12-04).
        coveredTerminalKeys("chatfast")
        // A chat open when its session hands off goes to its fresh session (SelfTestDeskHandOff.swift).
        board.showDesk(why: "test chatfast handoff")
        deskChatHandOff(d, hub, reel: reel, chord: chord)
    }
}

/// "2026-12-01T18:30:00.123Z", as Claude Code stamps its records.
private let chatFastStamp: ISO8601DateFormatter = { let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]; return f }()
