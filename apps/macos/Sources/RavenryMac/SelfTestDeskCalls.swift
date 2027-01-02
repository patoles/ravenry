// --screen desk (SelfTestDesk.swift): Your calls in design I, layout B (the
// maccards picture B, picked 2026-11-29: "This one, but "show them whole"
// is terrible. I think for most situation clicking a picture should show a
// large version first, its too small to choose in one click").
//
// - One column of cards the column's width, the newest first whatever its
//   kind (Desk.swift callOrder, read against the hub's calls).
// - Each card leads with its band: the kind in orange, its piece of work's
//   step and proofs (or "No piece of work"), "new" or how long it waited,
//   the plan's steps as a bar; the progress gives way first, the kind and
//   the wait stay whole.
// - The answers are keyed rows (a letter, or a mark; Send blue, Clear
//   quiet), two side by side when short; nothing says "See them whole".
// - The reply box D: a dark well with no ring, its arrow faint, then blue
//   with words; words pasted on two lines become one; Shift or Option with
//   Return adds no line; it grows from one line to four, then scrolls; the
//   arrow sends, and so does Return.
// - Pictures to compare with B: the Desk's own state with a pick of three
//   pictures and an approval added (made up, drawn here), at 1440 x 900,
//   dark and light, scrolled as B-2, and the box with words typed.
// (A pick's picture opening large and its row picking: SelfTestPickBig.swift.)

import AppKit

extension SelfTestBoard {
    /// The call cards' order, width, bands and rows; then the pictures to compare with B.
    func deskCallsLayout(_ d: DeskView, _ hub: HubClient, jump: String, letter: String) {
        window.contentView?.layoutSubtreeIfNeeded()
        guard let st = hub.state else { check("desk_calls_state", false, "no state"); return }
        // One column, the newest first.
        let order = d.callOrder
        let views = order.map { d.rows[$0.key] }
        let frames = views.map { v in v.map { $0.convert($0.bounds, to: d.main.documentView) } ?? .zero }
        let colW = d.main.contentView.bounds.width
        let oneCol = !order.isEmpty && views.allSatisfy { $0 != nil } && frames.allSatisfy { abs($0.minX - frames[0].minX) < 0.5 && abs($0.width - colW) < 1.5 }
            && zip(frames, frames.dropFirst()).allSatisfy { $0.maxY <= $1.minY }
        let dates = order.map(\.at)
        let newest = zip(dates, dates.dropFirst()).allSatisfy { a, b in b == nil || (a != nil && a! >= b!) }
        let nCalls = DeskView.openCalls(st).count + st.works.filter { $0.gate != nil }.count + st.works.reduce(0) { $0 + $1.asks.count + $1.backCalls.count }
            + st.deskSessions.filter { ["calls", "back", "draft"].contains($0.group) }.count
        check("desk_calls_one_column_newest_first", oneCol && newest && order.count == nCalls && order.contains { $0.key == "chat:\(jump)" } && order.contains { $0.key == "draftcard:\(letter)" },
              "\(order.count) of \(nCalls): " + zip(order, frames).map { "\($0.0.key) \($0.0.at.map { "\(Int(-$0.timeIntervalSinceNow))s" } ?? "-") x\(Int($0.1.minX)) w\(Int($0.1.width))/\(Int(colW)) y\(Int($0.1.minY))" }.joined(separator: " | "))

        // The bands: a session's own question, and a piece of work at its plan's gate (its steps and proofs, its bar).
        let waitRe = #"^(new|waiting \d+ (min|h|days?))$"#
        let jb = band(d, "chat:\(jump)")
        let jOk = jb.map { $0.words.count == 3 && $0.words[0] == t("pdesk.kindQuestion") && $0.words[1] == t("pdesk.noWork") && $0.words[2].range(of: waitRe, options: .regularExpression) != nil && $0.bar == nil && $0.kindOrange && $0.wholeKindAndWait } ?? false
        let gated = st.works.first { $0.gate != nil && (($0.raw["plan"] as? [String: Any])?["total"] as? NSNumber)?.intValue ?? 0 > 0 }
        var gOk = true, gWhy = "no gate with steps"
        if let g = gated {
            let plan = g.raw["plan"] as? [String: Any] ?? [:]
            let total = (plan["total"] as? NSNumber)?.intValue ?? 0, cur = (plan["current"] as? NSNumber)?.intValue ?? 0
            let prog = [t("pdesk.stepOf", ["n": "\(cur)", "of": "\(total)"]), g.total > 0 ? DeskProof.count(g).words : nil].compactMap { $0 }.joined(separator: " · ")
            let gb = band(d, "gate:\(g.id)")
            gOk = gb.map { $0.words.count == 3 && $0.words[0] == t("pdesk.kindGate") && $0.words[1] == prog && $0.words[2].range(of: waitRe, options: .regularExpression) != nil && $0.bar?.steps == total && $0.bar?.current == cur && $0.kindOrange && $0.wholeKindAndWait } ?? false
            gWhy = "want \(prog) \(cur)/\(total), got \(gb.map { "\($0.words) bar \($0.bar.map { "\($0.current)/\($0.steps)" } ?? "none")" } ?? "no band")"
        }
        check("desk_calls_lead_band_words_and_bar", jOk && gOk, "jump \(jb.map { "\($0.words) bar \($0.bar != nil)" } ?? "no band"); gate \(gWhy)")

        // The answers: keyed rows, two side by side when short; Send blue with its mark, Clear quiet.
        let a = d.buttons["chat:\(jump):0"] as? DeskKeyRow, b = d.buttons["chat:\(jump):1"] as? DeskKeyRow
        let send = d.buttons["draft:\(letter):send"] as? DeskKeyRow, clear = d.buttons["draft:\(letter):clear"] as? DeskKeyRow
        let ra = a.map { $0.convert($0.bounds, to: nil) } ?? .zero, rb = b.map { $0.convert($0.bounds, to: nil) } ?? .zero
        check("desk_calls_answers_keyed_rows", a?.keyText == "A" && b?.keyText == "B" && a?.chev == true && a?.look == .plain && abs(ra.minY - rb.minY) < 0.5 && ra.maxX < rb.minX && ra.height >= 50
              && send?.look == .pri && send?.mark == "send" && clear?.look == .no && clear?.mark == "cross",
              "A \(a?.keyText ?? "none") \(ra.integral) B \(b?.keyText ?? "none") \(rb.integral); send \(String(describing: send?.look)) clear \(String(describing: clear?.look))")
        // Nothing says "See them whole" (or side by side): a picture opens large.
        // A click on a card's text (its question) does what the card does: a session's question opens its session.
        if let r = d.rows["chat:\(jump)"], let q = textFields(r).first(where: { $0.stringValue == st.deskSession(jump)?.question }) { click(q) }
        check("desk_calls_text_click_opens", wait(3) { d.selectedSession == jump }, d.log.suffix(2).joined(separator: " | "))
        d.select(session: nil)
        settle(0.3)
        check("desk_no_see_them_whole", !findLabel(d) { $0.contains("See them") } && !d.buttons.values.contains { $0.title.contains("See them") })
        deskCallsPictureB(d, hub, jump: jump)
    }

    /// A call card's band: its words (kind, progress, wait), its step bar, the kind in orange, the kind and the wait whole.
    private func band(_ d: DeskView, _ key: String) -> (words: [String], bar: DeskStepBar?, kindOrange: Bool, wholeKindAndWait: Bool)? {
        guard let r = d.rows[key], let box = r.subviews.first, let col = box.subviews.first as? NSStackView, let band = col.arrangedSubviews.first else { return nil }
        let fs = textFields(band).filter { !$0.isHiddenOrHasHiddenAncestor }
        func bars(_ v: NSView) -> DeskStepBar? { (v as? DeskStepBar) ?? v.subviews.lazy.compactMap(bars).first }
        let whole = fs.count == 3 && [fs[0], fs[2]].allSatisfy { $0.bounds.width + 0.5 >= $0.intrinsicContentSize.width }
        return (fs.map(\.stringValue), bars(band), fs.first.map { sameColor($0.textColor, "you", $0) } ?? false, whole)
    }

    // MARK: the reply box D

    private func sayField(_ d: DeskView, _ key: String) -> DeskSayField? { d.fields[key] as? DeskSayField }

    /// Words put in the box as typed or pasted (all its words replaced), through the field's editor.
    func deskSayType(_ d: DeskView, key: String, _ words: String) {
        guard let f = sayField(d, key) else { return }
        f.scrollToVisible(f.bounds)
        window.makeFirstResponder(f)
        guard let ed = f.currentEditor() as? NSTextView else { return }
        ed.insertText(words, replacementRange: NSRange(location: 0, length: (ed.string as NSString).length))
        window.contentView?.layoutSubtreeIfNeeded()
        settle(0.2)
    }

    /// What is not as the picture V1 in a question's box for the person's own words: lighter than its card, a visible
    /// border (the text colour's, thicker, while typed in), a pencil, its words when empty in the text colour, its arrow
    /// there only with words. Empty: all as picked.
    func ownWordsLook(_ box: Box?, _ send: NSView?, typing: Bool, words: Bool) -> [String] {
        guard let box else { return ["no box"] }
        var bad: [String] = []
        func lum(_ c: NSColor?) -> CGFloat { c?.usingColorSpace(.sRGB).map { 0.2126 * $0.redComponent + 0.7152 * $0.greenComponent + 0.0722 * $0.blueComponent } ?? -1 }
        box.effectiveAppearance.performAsCurrentDrawingAppearance {
            let dark = box.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
            let fill = lum(box.fill.map { Design.color($0) } ?? box.rawFill), card = lum(Design.color("sheet"))
            if dark ? fill <= card : fill < card { bad.append("fill \(fill) on \(card)") }
        }
        if box.ring != (typing ? "tx" : "tx2") || box.ringWidth != (typing ? 2 : 1.5) { bad.append("ring \(box.ring ?? "none") \(box.ringWidth)") }
        func all(_ v: NSView) -> [NSView] { [v] + v.subviews.flatMap(all) }
        if !all(box).contains(where: { "\(type(of: $0))".contains("Pencil") }) { bad.append("no pencil") }
        let f = all(box).compactMap { $0 as? NSTextField }.first
        let c = f?.placeholderAttributedString.flatMap { $0.length > 0 ? $0.attribute(.foregroundColor, at: 0, effectiveRange: nil) as? NSColor : nil }
        if c != Design.color("tx") { bad.append("words not in the text colour") }
        if !words, let f, let p = f.placeholderAttributedString, p.size().width > f.bounds.width - 4 { bad.append("words cut: \(Int(p.size().width)) in \(Int(f.bounds.width))") }
        if let s = send {
            let hit = s.superview.map { s.hitTest($0.convert(NSPoint(x: s.bounds.midX, y: s.bounds.midY), from: s)) != nil } ?? false
            if hit != words { bad.append("arrow \(hit ? "there" : "not there")") }
        }
        return bad
    }

    /// Return in the box, as the keyboard gives it to the field.
    func deskSayReturn(_ d: DeskView, key: String) {
        guard let f = sayField(d, key) else { return }
        if f.currentEditor() == nil { window.makeFirstResponder(f) }
        (f.currentEditor() as? NSTextView)?.doCommand(by: #selector(NSResponder.insertNewline(_:)))
        settle(0.2)
    }

    /// Pasted on two lines: both kept in the box (its words keep their lines, NewLine), the arrow blue; Option+Return and
    /// Control+Return each add a line, nothing sent; the arrow sends (2026-12-07: they became one line before).
    func deskSayArrowSends(_ d: DeskView, key: String, pasted: String) {
        let sk = String(key.split(separator: ":", maxSplits: 1).last ?? "")
        let box0 = sayField(d, key)?.superview as? DeskSayBox
        check("desk_say_box_look", ownWordsLook(box0, d.sendButtons[key], typing: false, words: false).isEmpty && sayField(d, key)?.focusRingType == NSFocusRingType.none,
              ownWordsLook(box0, d.sendButtons[key], typing: false, words: false).joined(separator: ", "))
        deskSayType(d, key: key, pasted)
        let f = sayField(d, key)
        let box = f?.superview as? DeskSayBox
        check("desk_say_pasted_lines_kept", f?.stringValue == pasted, f?.stringValue ?? "none")
        check("desk_say_look_with_words", ownWordsLook(box, d.sendButtons[key], typing: true, words: true).isEmpty, ownWordsLook(box, d.sendButtons[key], typing: true, words: true).joined(separator: ", "))
        if let ed = f?.currentEditor() as? NSTextView {
            ed.doCommand(by: #selector(NSResponder.insertNewlineIgnoringFieldEditor(_:)))
            ed.doCommand(by: #selector(NSResponder.insertLineBreak(_:)))
        }
        settle(0.2)
        check("desk_say_option_return_adds_lines", sayField(d, key)?.stringValue == pasted + "\n\n" && !d.log.contains("replied \(sk)"), (sayField(d, key)?.stringValue ?? "none").debugDescription)
        if let s = d.sendButtons[key] { pressDesk(s) }
        check("desk_say_arrow_sends", wait(8) { d.log.contains("replied \(sk)") }, d.log.suffix(3).joined(separator: " | "))
    }

    /// The box grows with its words: two lines, then four at most (the rest scrolls), and back to one.
    func deskSayGrows(_ d: DeskView, key: String) {
        guard let f0 = sayField(d, key) else { check("desk_say_box_grows", false, "no box \(key)"); return }
        let lh = DeskSayField.lineH
        let one = f0.frame.height
        // Words for two lines at the field's width.
        let w = max(100, f0.bounds.width - 4)
        var two = "Lay the music in"
        let fit = { (s: String) in Int(((s as NSString).boundingRect(with: NSSize(width: w, height: 100000), options: [.usesLineFragmentOrigin, .usesFontLeading], attributes: [.font: DeskSayField.font]).height / lh).rounded()) }
        while fit(two) < 2 { two += " on the second track" }
        deskSayType(d, key: key, two)
        let h2 = sayField(d, key)?.frame.height ?? 0
        let long = String(repeating: two + " ", count: 4)
        deskSayType(d, key: key, long)
        let f = sayField(d, key)
        let h4 = f?.frame.height ?? 0, bh = f?.superview?.frame.height ?? 0, n4 = f?.lines ?? 0
        settle(0.2)
        deskShot("desk-calls-say-four-lines.png")
        deskSayType(d, key: key, "")
        let h1 = sayField(d, key)?.frame.height ?? 0
        check("desk_say_box_grows", abs(one - (lh + 2)) < 1 && abs(h2 - (2 * lh + 2)) < 1 && abs(h4 - (4 * lh + 2)) < 1 && n4 > 4 && bh >= h4 + 20 && abs(h1 - one) < 1,
              "line \(lh): one \(one), two \(h2), long \(h4) (\(n4) lines, box \(bh)), empty \(h1)")
    }

    // MARK: pictures to compare with B

    /// A made-up picture like B's: a boat on a wave, at a tilt.
    private func wave(_ tilt: CGFloat) -> NSImage {
        NSImage(size: NSSize(width: 320, height: 200), flipped: true) { r in
            NSGradient(starting: NSColor(red: 0.44, green: 0.65, blue: 0.83, alpha: 1), ending: NSColor(red: 0.81, green: 0.9, blue: 0.95, alpha: 1))?.draw(in: r, angle: 90)
            NSColor(red: 1, green: 0.82, blue: 0.35, alpha: 1).setFill()
            NSBezierPath(ovalIn: NSRect(x: 248, y: 28, width: 24, height: 24)).fill()
            let back = NSBezierPath()
            back.move(to: NSPoint(x: 0, y: 144)); back.curve(to: NSPoint(x: 160, y: 104), controlPoint1: NSPoint(x: 56, y: 120), controlPoint2: NSPoint(x: 104, y: 88))
            back.curve(to: NSPoint(x: 320, y: 128), controlPoint1: NSPoint(x: 216, y: 120), controlPoint2: NSPoint(x: 260, y: 156))
            back.line(to: NSPoint(x: 320, y: 200)); back.line(to: NSPoint(x: 0, y: 200)); back.close()
            NSColor(red: 0.16, green: 0.44, blue: 0.62, alpha: 1).setFill(); back.fill()
            let front = NSBezierPath()
            front.move(to: NSPoint(x: 0, y: 168)); front.curve(to: NSPoint(x: 320, y: 172), controlPoint1: NSPoint(x: 80, y: 144), controlPoint2: NSPoint(x: 184, y: 148))
            front.line(to: NSPoint(x: 320, y: 200)); front.line(to: NSPoint(x: 0, y: 200)); front.close()
            NSColor(red: 0.09, green: 0.3, blue: 0.45, alpha: 1).setFill(); front.fill()
            NSGraphicsContext.current?.saveGraphicsState()
            let tr = NSAffineTransform(); tr.translateX(by: 156, yBy: 102); tr.rotate(byDegrees: tilt); tr.concat()
            let hull = NSBezierPath(); hull.move(to: NSPoint(x: -34, y: -2)); hull.line(to: NSPoint(x: 34, y: -2)); hull.line(to: NSPoint(x: 22, y: 14)); hull.line(to: NSPoint(x: -22, y: 14)); hull.close()
            NSColor(red: 0.96, green: 0.94, blue: 0.89, alpha: 1).setFill(); hull.fill()
            let sail = NSBezierPath(); sail.move(to: NSPoint(x: 2, y: -4)); sail.line(to: NSPoint(x: 2, y: -42)); sail.line(to: NSPoint(x: 26, y: -8)); sail.close()
            NSColor.white.setFill(); sail.fill()
            NSGraphicsContext.current?.restoreGraphicsState()
            return true
        }
    }

    /// The Desk's state with B's pick (three pictures, a piece of work at its step 3 of 4) and B's approval added.
    private func stateB(_ st: HubState?) -> HubState? {
        guard var raw = st?.raw else { return st }
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let now = Date()
        let boat = st?.works.first { $0.project == "paper-boat" }
        let site = st?.deskSessions.first { $0.project == "site-builder" }
        let pick: [String: Any] = [
            "id": "cpbpick0001", "kind": "pick", "state": "open", "created_at": f.string(from: now.addingTimeInterval(-10)), "projectId": "paper-boat", "workId": boat?.id ?? "",
            "title": "Which tilt reads best on the big wave?",
            "words": ["head": "Which tilt reads best on the big wave?", "variants": [["letter": "A", "name": "Level"], ["letter": "B", "name": "Gentle"], ["letter": "C", "name": "Steep"]]],
            "variants": [["label": "Level", "description": "The hull stays level on the slope."], ["label": "Gentle", "description": "The hull follows half the slope."], ["label": "Steep", "description": "The hull follows the whole slope."]],
        ]
        let approve: [String: Any] = [
            "id": "cpbapprove01", "kind": "approve", "state": "open", "created_at": f.string(from: now.addingTimeInterval(-6 * 60)), "projectId": "site-builder", "surfaceId": site.map { String($0.key.split(separator: "/").last ?? "") } ?? "",
            "title": "May it run this?", "why": "Install the site's packages", "command": "npm install", "cwd": NSHomeDirectory() + "/Projects/site-builder",
            "words": ["head": "Install the site's packages"],
        ]
        raw["checkpoints"] = [pick, approve] + (raw["checkpoints"] as? [[String: Any]] ?? [])
        return HubState(raw)
    }

    /// Your calls as B shows them, dark and light, scrolled as B-2, and the box with words typed (B-ask-typed).
    func deskCallsPictureB(_ d: DeskView, _ hub: HubClient, jump: String) {
        size(1440, 900)
        d.select(work: nil)
        d.pinned = stateB(hub.state)
        settle(0.8)
        let tilts: [CGFloat] = [0, -11, -22]
        for (n, a) in tilts.enumerated() { d.tiles["call:cpbpick0001:\(n)"]?.image = wave(a) }
        d.main.contentView.scroll(to: .zero)
        d.main.reflectScrolledClipView(d.main.contentView)
        settle(0.3)
        for (n, a) in tilts.enumerated() { d.tiles["call:cpbpick0001:\(n)"]?.image = wave(a) }
        let pickTiles = (0..<3).compactMap { d.buttons["call:cpbpick0001:pick:\($0)"] as? DeskKeyRow }
        let ap = d.buttons["call:cpbapprove01:approve"] as? DeskKeyRow, dn = d.buttons["call:cpbapprove01:deny"] as? DeskKeyRow
        let first = d.callOrder.first?.key
        let pr = pickTiles.map { $0.convert($0.bounds, to: nil) }
        check("desk_calls_b_pick_three_across", first == "call:cpbpick0001" && pr.count == 3 && abs(pr[0].minY - pr[2].minY) < 0.5 && pr[0].maxX < pr[1].minX && pr[1].maxX < pr[2].minX
              && pickTiles.map { $0.sub ?? "" } == ["The hull stays level on the slope.", "The hull follows half the slope.", "The hull follows the whole slope."] && pickTiles.allSatisfy { !$0.chev && $0.look == .bare },
              "first \(first ?? "none"); rows \(pr.map { $0.integral })")
        check("desk_calls_b_approve_blue_and_quiet", ap?.look == .pri && ap?.mark == "check" && dn?.look == .no && dn?.mark == "cross" && findLabel(d.main) { $0 == "$ npm install" } && findLabel(d.main) { $0 == t("pdesk.runsIn", ["folder": "…/Projects/site-builder"]) })
        deskShot("desk-calls-B.png")
        d.main.contentView.scroll(to: NSPoint(x: 0, y: 124))
        d.main.reflectScrolledClipView(d.main.contentView)
        deskShot("desk-calls-B-2.png")
        NSApp.appearance = NSAppearance(named: .aqua)
        settle(0.4)
        d.main.contentView.scroll(to: .zero)
        d.main.reflectScrolledClipView(d.main.contentView)
        deskShot("desk-calls-B-light.png")
        NSApp.appearance = NSAppearance(named: .darkAqua)
        settle(0.4)
        // The box with words typed (B-ask-typed).
        if let r = d.rows["chat:\(jump)"] { d.main.contentView.scroll(to: NSPoint(x: 0, y: max(0, r.convert(r.bounds, to: d.main.documentView).minY - 120))); d.main.reflectScrolledClipView(d.main.contentView) }
        deskSayType(d, key: "chat:\(jump)", "Keep 120 ms for the ledges, but try 90 ms on the moving platforms. The others wait for the next build.")
        deskShot("desk-calls-B-ask-typed.png")
        deskSayType(d, key: "chat:\(jump)", "")
        window.makeFirstResponder(nil)
        d.pinned = nil
        settle(0.6)
        d.main.contentView.scroll(to: .zero)
        d.main.reflectScrolledClipView(d.main.contentView)
    }
}
