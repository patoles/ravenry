// --screen bang (sidetest.mjs): the person's own commands sent from a session's chat on the Desk (2026-12-01:
// "Sending a ! has no feedback in the new chat"), in reel-maker's chat, whose session answers what it is sent
// (desk-fixture.mjs deskReact: a "!" command's words in its transcript at once, what it printed 1.5 s later; a
// "/compact" as Claude Code writes it once done).
//
// - "! echo hi" sent: the bubble at once, monospace, its block under it running with the live dot; then from the
//   transcript, once, "hi" under it with ok.
// - "! ls /nowhere": failed, its error in the failure colour.
// - "! seq 1 30": its first 8 lines and Show all 30 lines, which opens the rest in place; Show less folds it.
// - "/compact": "/compact ran" with what Claude Code printed ("Compacted").
// - "! sh launch-fp.sh" (a build's log): every command's box as wide as a reply, whatever the command; its lines
//   wrapped only at that width, never inside a word; its box drawing characters in their columns; dark and light.
// - "Show me the build log": reel-maker's reply with that log in a code block, wrapped the same way.
// Pictures: running, done, failed, the long output folded and opened, the slash command (sidetest.mjs checks that each
// reached reel-maker's prompt as typed: the "!" then the command).

import AppKit

extension SelfTestBoard {
    func screenBang() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        let d = board.desk, hub = board.hub
        check("bang_reel_on_desk", wait(30) { hub.state?.deskSessions.contains { $0.project == "reel-maker" } == true }, "\(hub.state?.deskSessions.map(\.project) ?? [])")
        guard let reel = hub.state?.deskSessions.first(where: { $0.project == "reel-maker" })?.key else { return }
        board.showDesk(why: "test bang")
        d.pinned = nil
        d.show(project: nil)
        d.openChat(reel)
        settle(0.5)
        guard let c = d.chat, c.key == reel else { check("bang_chat_opens", false, d.log.suffix(3).joined(separator: " | ")); return }
        check("bang_chat_opens", wait(10) { c.loaded })

        // The Desk's panel never closes by itself (it did a while after a send, 2026-12-02; the Desk keeps a selected
        // session's panel across the hub's states now): where it would have, said, never opened again here.
        var closed: [String] = []
        func reopen(_ at: String) {
            guard d.selectedSession != reel || d.chat !== c else { return }
            closed.append(at)
        }
        func shot(_ name: String) { reopen(name); deskShot(name) }
        func send(_ words: String) -> Bool {
            reopen("before \(words)")
            guard let f = d.fields["say:\(reel)"] else { return false }
            f.stringValue = words; f.onChange?(words); f.onSubmit?(words)
            return true
        }
        // The transcript's item for these words, its id, and its run.
        func item(_ words: String) -> (id: String, it: [String: Any])? {
            let ids = DeskChat.ids(c.items)
            return Array(zip(c.items, ids)).last { $0.0["kind"] as? String == "you" && $0.0["text"] as? String == words }.map { ($0.1, $0.0) }
        }
        func run(_ words: String) -> [String: Any]? { item(words)?.it["run"] as? [String: Any] }
        func mono(_ b: Box?) -> Bool { b.map { bangLabels(in: $0).contains { $0.font?.isFixedPitch == true } } ?? false }
        func texts(_ v: NSView?) -> [String] { v.map { bangLabels(in: $0).map(\.stringValue) } ?? [] }

        // "! echo hi": at once, running.
        check("bang_echo_typed", send("! echo hi"), "\(d.fields.keys.sorted())")
        let pb = c.bubbles["pending#0"], pr = c.runBlocks["pending#0"]
        check("bang_echo_shows_at_once_running", c.pending.count == 1 && mono(pb) && texts(pb).contains("! echo hi") && pr != nil && texts(pr).contains(t("desk.chatRunRunning")),
              "bubble \(texts(pb)) block \(texts(pr)) \(c.order.suffix(3))")
        shot("bang-mac-running.png")
        let done = wait(15) { run("! echo hi")?["state"] as? String == "ok" && c.pending.isEmpty }
        let e = item("! echo hi")
        let eb = e.flatMap { c.runBlocks[$0.id] }
        check("bang_echo_done_hi_under_it_once", done && texts(eb).contains("hi") && texts(eb).contains(t("desk.chatRunOk")) && c.items.filter { $0["text"] as? String == "! echo hi" }.count == 1 && c.bubbles["pending#0"] == nil,
              "\(String(describing: run("! echo hi"))) block \(texts(eb)) pending \(c.pending.count)")
        shot("bang-mac-done.png")
        // Watch the panel for 6 s after the reply: when it closes, what the hub's Desk said of the session then.
        var seen: [String] = []
        let end = Date().addingTimeInterval(6)
        while Date() < end {
            if d.selectedSession != reel {
                let row = hub.state?.deskSessions.first { $0.key == reel }
                let raw = (hub.state?.raw["desk"] as? [String: Any])?["sessions"] as? [[String: Any]]
                seen.append("closed: row \(row.map { "\($0.group) \($0.raw["state"] ?? "-")" } ?? "none"), hub rows \(raw?.count ?? -1), log \(d.log.suffix(4).joined(separator: " | "))")
                break
            }
            settle(0.1)
        }
        check("bang_panel_stays_after_send", seen.isEmpty, seen.joined(separator: "; "))

        // A failure: its error in the failure colour.
        check("bang_fail_typed", send("! ls /nowhere"))
        let failed = wait(15) { run("! ls /nowhere")?["state"] as? String == "failed" }
        let fb = item("! ls /nowhere").flatMap { c.runBlocks[$0.id] }
        let errL = fb.flatMap { b in bangLabels(in: b).first { $0.stringValue.contains("No such file") } }
        let errColor = errL?.attributedStringValue.attribute(.foregroundColor, at: 0, effectiveRange: nil) as? NSColor
        check("bang_fail_failed_in_the_failure_colour", failed && texts(fb).contains(t("desk.chatRunFailed")) && errColor.map { bangSameColor($0, Design.color("bad")) } == true,
              "\(String(describing: run("! ls /nowhere"))) \(texts(fb))")
        shot("bang-mac-failed.png")

        // A long output: 8 lines, Show all 30 lines, the rest in place.
        check("bang_long_typed", send("! seq 1 30"))
        let long = wait(15) { run("! seq 1 30")?["state"] as? String == "ok" }
        let lid = item("! seq 1 30")?.id ?? ""
        let body = { () -> String in self.bangLabels(in: c.runBlocks[lid] ?? NSView()).map(\.stringValue).first { $0.hasPrefix("1\n") } ?? "" }
        check("bang_long_folded_8_show_all", long && body() == (1...8).map(String.init).joined(separator: "\n") && c.runMore[lid]?.title == t("desk.chatRunShowAll", ["n": "30"]), "\(body()) more \(c.runMore[lid]?.title ?? "none")")
        shot("bang-mac-long-folded.png")
        c.runMore[lid]?.performClick(nil)
        settle(0.3)
        check("bang_long_show_all_opens_in_place", body() == (1...30).map(String.init).joined(separator: "\n") && c.runMore[lid]?.title == t("desk.chatRunShowLess"), "\(body().split(separator: "\n").count) lines")
        if let b = c.runBlocks[lid] { b.scrollToVisible(b.bounds) }
        shot("bang-mac-long-open.png")
        c.runMore[lid]?.performClick(nil)
        settle(0.3)
        check("bang_long_show_less_folds", body().split(separator: "\n").count == 8, body())

        // A slash command: what Claude Code printed.
        check("bang_slash_typed", send("/compact"))
        let sb = c.runBlocks["pending#0"]
        check("bang_slash_shows_at_once", texts(sb).contains(t("desk.chatSlashRunning", ["name": "/compact"])), texts(sb).joined(separator: " | "))
        let ran = wait(15) { run("/compact")?["state"] as? String == "ok" }
        let cb = item("/compact").flatMap { c.runBlocks[$0.id] }
        check("bang_slash_ran_with_what_it_printed", ran && texts(cb).contains(t("desk.chatSlashRan", ["name": "/compact"])) && texts(cb).contains("Compacted"), texts(cb).joined(separator: " | "))
        shot("bang-mac-slash.png")

        // Terminal output reads as terminal output (2026-12-03: "is it normal the width is compressed?", the box as
        // narrow as its Show all, its lines broken every 13 characters): every command's box as wide as a reply (the
        // chat's reading width), ending where his bubble ends, whatever the command; its lines wrapped only at that
        // width, between words; the box drawing characters in their columns. Dark and light.
        check("bang_fp_typed", send("! sh launch-fp.sh"))
        let fpDone = wait(15) { run("! sh launch-fp.sh")?["state"] as? String == "ok" }
        let fid = item("! sh launch-fp.sh")?.id ?? ""
        window.contentView?.layoutSubtreeIfNeeded()
        let ids = DeskChat.ids(c.items)
        let replyW = Array(zip(c.items, ids)).last { $0.0["kind"] as? String == "reply" }.flatMap { c.bubbles[$0.1]?.frame.width }
        let wrong = c.runBlocks.compactMap { id, b -> String? in
            let right = b.convert(b.bounds, to: nil).maxX, his = c.bubbles[id].map { $0.convert($0.bounds, to: nil).maxX } ?? -1
            return abs(b.frame.width - c.readMax) <= 0.5 && abs(b.frame.width - (replyW ?? c.readMax)) <= 0.5 && abs(right - his) <= 0.5 ? nil : "\(id) \(b.frame.width) right \(right) his \(his)"
        }
        let echoW = item("! echo hi").flatMap { c.runBlocks[$0.id]?.frame.width } ?? 0
        check("bang_output_box_takes_the_reading_width", fpDone && c.runBlocks.count >= 5 && wrong.isEmpty && abs(echoW - c.readMax) <= 0.5,
              "read \(c.readMax) reply \(replyW.map { "\($0)" } ?? "none") echo \(echoW) wrong \(wrong)")
        let fpBody = c.runBodies[fid]
        let lay = fpBody.map { bangLines($0) }
        check("bang_fp_folded_8_show_all", fpBody?.stringValue.split(separator: "\n", omittingEmptySubsequences: false).count == 8 && c.runMore[fid]?.title == t("desk.chatRunShowAll", ["n": "12"]),
              "\(fpBody?.stringValue ?? "none") more \(c.runMore[fid]?.title ?? "none")")
        let mids = c.runBodies.flatMap { id, f in bangLines(f).mid.map { "\(id): \($0)" } }
        check("bang_output_never_broken_mid_word", lay.map { abs($0.h - $0.cellH) <= 2 && $0.wrapped > 0 } == true && mids.isEmpty,
              "fp lines \(lay?.lines ?? 0) wrapped \(lay?.wrapped ?? 0) h \(lay?.h ?? 0) cell \(lay?.cellH ?? 0) mid \(mids)")
        check("bang_box_drawing_keeps_its_columns", lay.map { $0.cols.count == 3 && Set($0.cols.values.map { Int(($0 * 10).rounded()) }).count == 1 } == true, "\(lay?.cols ?? [:])")
        if let b = c.runBlocks[fid] { b.scrollToVisible(b.bounds) }
        shot("bang-mac-fp.png")
        NSApp.appearance = NSAppearance(named: .aqua)
        settle(0.4)
        if let b = c.runBlocks[fid] { b.scrollToVisible(b.bounds) }
        shot("bang-mac-fp-light.png")
        if let b = item("! echo hi").flatMap({ c.runBlocks[$0.id] }) { b.scrollToVisible(b.bounds) }
        shot("bang-mac-echo-light.png")
        NSApp.appearance = NSAppearance(named: .darkAqua)
        settle(0.4)
        c.runMore[fid]?.performClick(nil)
        settle(0.3)
        let openLay = c.runBodies[fid].map { bangLines($0) }
        check("bang_fp_open_whole_its_columns", c.runBodies[fid]?.stringValue.split(separator: "\n", omittingEmptySubsequences: false).count == 12 && openLay.map { $0.mid.isEmpty && $0.cols.count == 4 && Set($0.cols.values.map { Int(($0 * 10).rounded()) }).count == 1 } == true,
              "\(openLay?.cols ?? [:]) mid \(openLay?.mid ?? [])")
        if let b = c.runBlocks[fid] { b.scrollToVisible(b.bounds) }
        shot("bang-mac-fp-open.png")
        c.runMore[fid]?.performClick(nil)
        settle(0.3)

        // A reply's code block, the same build log: wrapped at the block's full width between words, never inside one,
        // its box drawing characters in their columns (as the phone's code blocks and a command's output).
        check("bang_code_reply_typed", send("Show me the build log"))
        let replied = wait(15) { c.items.contains { $0["kind"] as? String == "reply" && ($0["text"] as? String ?? "").hasPrefix("The build went through") } }
        settle(0.3)
        window.contentView?.layoutSubtreeIfNeeded()
        let rid = Array(zip(c.items, DeskChat.ids(c.items))).last { $0.0["kind"] as? String == "reply" && ($0.0["text"] as? String ?? "").hasPrefix("The build went through") }?.1
        let doc = rid.flatMap { c.bubbles[$0] }.flatMap { bangDoc(in: $0) }
        var code: (mid: [String], wrapped: Int, lines: Int, cols: [String: CGFloat])?
        var codeBefore: [String] = []
        if let doc, let lm = doc.text.layoutManager, let tc = doc.text.textContainer {
            lm.ensureLayout(for: tc)
            let str = doc.text.string as NSString
            let a = str.range(of: "\u{25C7}  Build"), z = str.range(of: "code-split the application.")
            if a.location != NSNotFound, z.location != NSNotFound {
                let mono = NSFont.monospacedSystemFont(ofSize: 12.5, weight: .regular)
                let per = Int((tc.containerSize.width - 24) / ("0" as NSString).size(withAttributes: [.font: mono]).width)
                let r = NSRange(location: a.location, length: z.location + z.length - a.location)
                code = bangBreaks(lm, in: r, per: per)
                // The same block laid out as it was before (wrapped at any character): broken inside words, so the
                // check above tells the two apart.
                if let ts = doc.text.textStorage {
                    let old = NSTextStorage(attributedString: ts)
                    old.enumerateAttribute(.paragraphStyle, in: r) { v, sub, _ in
                        guard let ps = (v as? NSParagraphStyle)?.mutableCopy() as? NSMutableParagraphStyle else { return }
                        ps.lineBreakMode = .byCharWrapping
                        old.addAttribute(.paragraphStyle, value: ps, range: sub)
                    }
                    let olm = NSLayoutManager(); old.addLayoutManager(olm)
                    let otc = NSTextContainer(size: tc.containerSize); otc.lineFragmentPadding = tc.lineFragmentPadding
                    olm.addTextContainer(otc); olm.ensureLayout(for: otc)
                    codeBefore = bangBreaks(olm, in: r, per: per).mid
                }
            }
        }
        check("bang_reply_code_never_broken_mid_word", replied && code.map { $0.mid.isEmpty && $0.wrapped > 1 && $0.lines >= 15 } == true && !codeBefore.isEmpty,
              "lines \(code?.lines ?? 0) wrapped \(code?.wrapped ?? 0) mid \(code?.mid ?? []); wrapped at any character it broke \(codeBefore)")
        check("bang_reply_code_box_drawing_keeps_its_columns", code.map { $0.cols.count == 4 && Set($0.cols.values.map { Int(($0 * 10).rounded()) }).count == 1 } == true, "\(code?.cols ?? [:])")
        if let b = rid.flatMap({ c.bubbles[$0] }) { b.scrollToVisible(b.bounds) }
        shot("bang-mac-reply-code.png")
        check("bang_panel_never_closed_by_itself", closed.isEmpty, closed.joined(separator: ", "))
        d.select(session: nil)
        settle(0.3)
    }

    /// A command's output lines as its field lays them out at its width (its text laid out again at the width the
    /// field draws in, its height told against the field's own): each break inside a word no wider than the box, the
    /// lines its width wrapped, and the fourth column's x of the lines that start with a box drawing character and
    /// two spaces or with "vite ".
    func bangLines(_ f: NSTextField) -> (mid: [String], wrapped: Int, lines: Int, cols: [String: CGFloat], h: CGFloat, cellH: CGFloat) {
        let ts = NSTextStorage(attributedString: f.attributedStringValue)
        let lm = NSLayoutManager()
        ts.addLayoutManager(lm)
        let w = f.cell?.drawingRect(forBounds: f.bounds).width ?? f.bounds.width
        let tc = NSTextContainer(size: NSSize(width: w, height: .greatestFiniteMagnitude))
        tc.lineFragmentPadding = 0
        lm.addTextContainer(tc)
        lm.ensureLayout(for: tc)
        let s = ts.string as NSString
        let font = (s.length > 0 ? ts.attribute(.font, at: 0, effectiveRange: nil) as? NSFont : nil) ?? f.font ?? NSFont.monospacedSystemFont(ofSize: 12, weight: .regular)
        let per = Int(w / ("0" as NSString).size(withAttributes: [.font: font]).width)
        let (mid, wrapped, lines, cols) = bangBreaks(lm, in: NSRange(location: 0, length: s.length), per: per)
        let h = ceil(lm.usedRect(for: tc).height)
        let cellH = ceil(f.cell?.cellSize(forBounds: NSRect(x: 0, y: 0, width: f.bounds.width, height: .greatestFiniteMagnitude)).height ?? f.bounds.height)
        return (mid, wrapped, lines, cols, h, cellH)
    }

    /// The line fragments laid out over `r` of a layout manager's text: each break inside a word of at most `per`
    /// characters (a break after a hyphen is between words), the lines wrapped, and the fourth column's x of the lines that start with a box drawing character
    /// and two spaces or with "vite " (a line starts after a line break or a line separator, as a code block's do).
    func bangBreaks(_ lm: NSLayoutManager, in r: NSRange, per: Int) -> (mid: [String], wrapped: Int, lines: Int, cols: [String: CGFloat]) {
        guard let s = lm.textStorage?.string as NSString? else { return ([], 0, 0, [:]) }
        let space = { (c: unichar) in c == 32 || c == 10 || c == 9 || c == 0x2028 }
        let newLine = { (c: unichar) in c == 10 || c == 0x2028 }
        var mid: [String] = [], wrapped = 0, lines = 0, cols: [String: CGFloat] = [:]
        lm.enumerateLineFragments(forGlyphRange: lm.glyphRange(forCharacterRange: r, actualCharacterRange: nil)) { rect, _, _, gr, _ in
            let cr = lm.characterRange(forGlyphRange: gr, actualGlyphRange: nil)
            let start = max(cr.location, r.location), end = min(cr.location + cr.length, r.location + r.length)
            guard start < end else { return }
            lines += 1
            if start == 0 || newLine(s.character(at: start - 1)) {
                var e = start
                while e < s.length && !newLine(s.character(at: e)) { e += 1 }
                let line = s.substring(with: NSRange(location: start, length: e - start))
                let boxed = line.unicodeScalars.first.map { (0x2500...0x257F).contains($0.value) } == true && line.dropFirst().hasPrefix("  ")
                if line.count > 3, line.hasPrefix("vite ") || boxed {
                    cols[String(line.prefix(4))] = rect.minX + lm.location(forGlyphAt: lm.glyphIndexForCharacter(at: start + 3)).x
                }
            } else { wrapped += 1 }
            guard end < s.length, end > 0, end < r.location + r.length else { return }
            // A break after a hyphen is one between words ("code-split"), as a browser breaks it.
            let a = s.character(at: end - 1), b = s.character(at: end)
            if !space(a) && !space(b) && a != 45 {
                var w0 = end - 1, w1 = end
                while w0 > 0 && !space(s.character(at: w0 - 1)) { w0 -= 1 }
                while w1 < s.length && !space(s.character(at: w1)) { w1 += 1 }
                if w1 - w0 <= per { mid.append(s.substring(with: NSRange(location: w0, length: w1 - w0))) }
            }
        }
        return (mid, wrapped, lines, cols)
    }

    /// The first DocView under a view.
    func bangDoc(in v: NSView) -> DocView? {
        if let d = v as? DocView { return d }
        for s in v.subviews { if let d = bangDoc(in: s) { return d } }
        return nil
    }

    /// Every text field under a view, top down.
    func bangLabels(in v: NSView) -> [NSTextField] {
        var out: [NSTextField] = []
        if let f = v as? NSTextField { out.append(f) }
        for s in v.subviews { out += bangLabels(in: s) }
        return out
    }

    private func bangSameColor(_ a: NSColor, _ b: NSColor) -> Bool {
        guard let x = a.usingColorSpace(.sRGB), let y = b.usingColorSpace(.sRGB) else { return false }
        return abs(x.redComponent - y.redComponent) < 0.01 && abs(x.greenComponent - y.greenComponent) < 0.01 && abs(x.blueComponent - y.blueComponent) < 0.01
    }
}
