// --screen desk (SelfTestDesk.swift): a session's chat in its panel (DESK-010, the desk8 picture 1), on chord-lab's
// session, working, whose transcript holds two days of made-up exchanges before its current turn
// (scripts/deskchat-fixture.mjs), read by the sidetest's hub (GET /api/desk/chat).
//
// - Open its chat on its Moving line opens its panel on Chat, 560 wide, scrolled to its foot: the person's message on
//   the right in their tint (at most 80% of the chat), the session's reply on the left in grey, nearly the width,
//   the live step at the foot with the blue dot and for how long.
// - A steps line opens to its one-line steps and "Its commands and output are in Trace", which opens Trace for the
//   session (Back to the Desk brings the chat back); never a command's output.
// - The pick answered on its card, on the person's side: labelled, the answer large, the note under it; with the
//   hub's pick in its store (drawn from a page of the test's own), the chosen picture ringed.
// - Scrolled to the top: the page before loads above, the place kept, "This session began on" at the start; the
//   night it was compacted at rest, one quiet "Compacted while idle" line, never his bubble; the
//   screenshot pasted yesterday loads from the image route and shows larger on a press, Esc closes it.
// - Read again: at the foot it stays there; scrolled up, it stays where it was.
// - Working: the panel as 0.1.87 drew it, the switch above it; back on Chat, the same chat.
// - Sent from the panel (reel-maker, which answers): the message at once, then the transcript's own copy.

import AppKit

extension SelfTestBoard {
    func deskChat(_ d: DeskView, _ hub: HubClient, _ chord: String) {
        d.pinned = nil
        d.select(session: nil)
        settle(0.3)
        if let r = d.rows["session:\(chord)"] { r.scrollToVisible(r.bounds) }
        let open = d.buttons["movingChat:\(chord)"]
        check("desk_chat_link_on_moving_line", open?.title == t("desk.openItsChat") && open?.window != nil && open?.titleColor == "work") // a control in the control style (blue), never a label's grey
        if let b = open { pressDesk(b) }
        check("desk_chat_opens_from_moving_line", wait(3) { d.panelTab == .chat && d.selectedSession == chord && d.chat?.key == chord }, d.log.suffix(3).joined(separator: " | "))
        guard let c = d.chat else { return }
        check("desk_chat_reads_its_transcript", wait(10) { c.loaded && c.items.count >= 30 }, "\(c.items.count) items, \(c.log.suffix(3))")
        settle(0.6)
        check("desk_chat_panel_wide", abs((chatPanel(d)?.frame.width ?? 0) - 560) < 1 && d.rows["tabChat"] != nil && d.rows["tabOther"] != nil
              && findLabel(chatPanel(d) ?? d) { $0 == t("desk.chatTabWorking") } && findLabel(chatPanel(d) ?? d) { $0 == "Context 58%, hands off at 50%" }, "\(chatPanel(d)?.frame ?? .zero)")
        check("desk_chat_at_foot_on_open", c.atFoot && c.view.stick, "\(c.view.scroll.contentView.bounds) doc \(c.view.scroll.documentView?.frame ?? .zero)")
        let ids = DeskChat.ids(c.items)
        func id(_ match: ([String: Any]) -> Bool) -> String? { Array(zip(c.items, ids)).last { match($0.0) }?.1 }
        let lastYou = id { $0["kind"] as? String == "you" && $0["text"] as? String == "Test the detector on the recorded strums" }
        let lastReply = id { $0["kind"] as? String == "reply" && $0["text"] as? String == "Nine of twelve chords come out right so far." }
        let rowW = (c.view.scroll.documentView?.frame.width ?? 0) - 12
        let you = lastYou.flatMap { c.bubbles[$0] }, reply = lastReply.flatMap { c.bubbles[$0] }
        let yf = you.map { frameIn(c, $0) } ?? .zero, rf = reply.map { frameIn(c, $0) } ?? .zero
        check("desk_chat_his_bubble_right_in_his_tint", you != nil && abs(yf.maxX - rowW) < 1.5 && yf.minX > rowW * 0.2 && yf.width <= round(rowW * 0.8) + 1 && you?.fill == nil
              && you?.rawFill.map { sameRGBA($0, Design.color("you").withAlphaComponent(0.17)) } == true, "\(yf) in \(rowW)")
        check("desk_chat_reply_bubble_left_grey", reply != nil && rf.minX < 1 && rf.width >= rowW - 29 && rf.width < rowW && reply?.fill == "card2"
              && docText(reply) == "Nine of twelve chords come out right so far.", "\(rf) in \(rowW)")
        let live = c.rows["live"]
        check("desk_chat_live_item", live.map { findLabel($0) { $0 == "Testing the detector on the strums" } && findLabel($0) { $0.hasPrefix("for ") && $0.hasSuffix(" min") } } == true
              && c.order.last == "live", c.order.suffix(3).joined(separator: " "))
        check("desk_chat_no_output", !findLabel(c.view) { $0.contains("[main ") } && !c.items.contains { ($0["text"] as? String ?? "").contains("[main ") })
        deskShot("desk-12-chat-latest.png")
        deskSentHistory(d, c)
        deskChatFoot(d, chord, "desk")
        if let p = chatPanel(d) { wellSweep(p, "desk_chat") }

        // A steps line opened: its one-line steps, and the way to Trace.
        let stepsId = id { $0["kind"] as? String == "steps" && ($0["agents"] as? NSNumber)?.intValue == 1 }
        let stepsItem = stepsId.flatMap { s in zip(c.items, ids).first { $0.1 == s }?.0 }
        check("desk_chat_steps_line_words", stepsItem.map { DeskChat.stepsWords($0) } == "3 steps \u{00B7} Commit readout A \u{00B7} 1 commit \u{00B7} started an agent"
              && stepsId.flatMap { c.stepLines[$0] } != nil && stepsId.map { c.traceLinks[$0] == nil } == true, stepsItem.map { DeskChat.stepsWords($0) } ?? "none")
        if let s = stepsId { c.stepLines[s]?.press() }
        settle(0.3)
        let stepsRow = stepsId.flatMap { c.rows[$0] }
        check("desk_chat_steps_open", stepsId.map { c.openSteps.contains($0) } == true && stepsRow.map { r in ["Read the answer on the pick card", "Agent: Build readout A", "Commit readout A"].allSatisfy { w in findLabel(r) { $0 == w } } } == true
              && stepsId.flatMap { c.traceLinks[$0] }?.title == t("desk.chatInTrace"))
        // The pick answered on its card, his side.
        let cardId = id { $0["kind"] as? String == "card" }
        let cb = cardId.flatMap { c.bubbles[$0] }
        let cf = cb.map { frameIn(c, $0) } ?? .zero
        check("desk_chat_pick_card_bubble", cb.map { b in findLabel(b) { $0 == t("desk.chatOnPick") } && findLabel(b) { $0 == "A" } && findLabel(b) { $0 == "Bigger chord name, and the notes in grey" } } == true
              && abs(cf.maxX - rowW) < 1.5 && cb?.rawFill != nil, "\(cf)")
        // With the hub's pick in its store: its chosen picture, ringed (a page of the test's own, the pictures given).
        if let cid = cardId {
            hub.keepPictureForTest("/api/checkpoints/cpicka01/variants/0", DeskChatPics.readout(big: true))
            let patched = zip(c.items, ids).map { it, i -> [String: Any] in
                guard i == cid else { return it }
                var x = it; x["checkpoint"] = "cpicka01"; x["variants"] = [["label": "A"], ["label": "B"]]; return x
            }
            c.pinned = ["items": patched, "before": c.oldest as Any? ?? NSNull(), "began": c.began as Any? ?? NSNull()]
            settle(0.3)
            if let s = stepsId, let r = c.box(of: s) { c.view.scrollTo(r.maxY + 14 - c.view.scroll.contentView.bounds.height) }
            settle(0.2)
            let th = c.thumbs["\(cid):picked"]
            check("desk_chat_pick_picture_ringed", th?.image != nil && th?.ring == "you" && th?.ringWidth == 1.5, "\(c.thumbs.keys.sorted())")
            deskShot("desk-12-chat-pick-steps-open.png")
            // That picture larger, of a pick that recommended B: "Recommended B, you chose A" under it, B on its blue
            // tile; one that recommended none: the picture alone.
            for rec in [["index": 1, "letter": "B", "lead": "Recommended B", "you": "you chose A"], nil] as [[String: Any]?] {
                c.pinned = ["items": patched.map { it -> [String: Any] in var x = it; if it["checkpoint"] as? String == "cpicka01" { x["recommended"] = rec ?? NSNull() }; return x },
                            "before": c.oldest as Any? ?? NSNull(), "began": c.began as Any? ?? NSNull()]
                settle(0.3)
                if let v = c.thumbs["\(cid):picked"] { v.onPress?() }
                settle(0.3)
                d.layoutSubtreeIfNeeded()
                let pv = d.picture
                let words = pv.map { textFields($0).map(\.stringValue).filter { $0.hasPrefix("Recommended") } } ?? []
                let row = pv?.subviews.first { $0.subviews.contains { $0 is DeskRecTile } }
                check("desk_chat_pick_larger_\(rec == nil ? "no_rec_alone" : "says_recommended")", pv != nil && (rec == nil ? words.isEmpty && row == nil : words == ["Recommended B, you chose A"] && row.map { r in pv!.bounds.contains(r.frame) && !r.frame.intersects(pv!.iv.frame) } == true),
                      "words \(words) row \(row?.frame ?? .zero) picture \(pv?.iv.frame ?? .zero)")
                if rec != nil { deskShot("rec-mac-chat-picture-larger.png") }
                _ = d.escape()
            }
            // Answered in words instead of a picture (the hub's `said`, a pick's text): the words as said, large as an
            // ask's answer is, on the pick card's label; no "You picked", no picture, even with the store's variants.
            let words = "Neither: keep the old readout, only darker"
            let saidItems = zip(c.items, ids).map { it, i -> [String: Any] in
                guard i == cid else { return it }
                var x = it; x["checkpoint"] = "cpicka01"; x["variants"] = [["label": "A"], ["label": "B"]]; x["answer"] = words; x["note"] = NSNull(); x["said"] = true; return x
            }
            c.pinned = ["items": saidItems, "before": c.oldest as Any? ?? NSNull(), "began": c.began as Any? ?? NSNull()]
            settle(0.3)
            if let s = stepsId, let r = c.box(of: s) { c.view.scrollTo(r.maxY + 14 - c.view.scroll.contentView.bounds.height) }
            settle(0.2)
            let sb = c.bubbles[cid]
            check("desk_chat_pick_said_in_words", sb.map { b in findLabel(b) { $0 == t("desk.chatOnPick") } && findLabel(b) { $0 == words } && !findLabel(b) { $0.hasPrefix("You picked") } && !findLabel(b) { $0 == "A" } } == true
                  && c.thumbs["\(cid):picked"] == nil && sb?.accessibilityLabel() == "\(t("desk.chatOnPick")), \(words)", "\(sb?.accessibilityLabel() ?? "none") thumbs \(c.thumbs.keys.sorted())")
            deskShot("desk-12-chat-pick-in-words.png")
            // The recommended mark (picture B): the hub's "Recommended B" and "you took it" or "you chose C", its letter on
            // a blue tile, in the card's bubble.
            for (rec, picked, want, shot) in [(["index": 1, "letter": "B", "lead": "Recommended B", "you": "you took it"], "B", "Recommended B, you took it", "rec-mac-chat-took-it.png"),
                                              (["index": 1, "letter": "B", "lead": "Recommended B", "you": "you chose C"], "C", "Recommended B, you chose C", "rec-mac-chat-chose-c.png")] as [([String: Any], String, String, String)] {
                let recItems = zip(c.items, ids).map { it, i -> [String: Any] in
                    guard i == cid else { return it }
                    var x = it; x["checkpoint"] = NSNull(); x["variants"] = [["label": "A"], ["label": "B"], ["label": "C"]]; x["answer"] = picked; x["note"] = NSNull(); x["said"] = false; x["recommended"] = rec; return x
                }
                c.pinned = ["items": recItems, "before": c.oldest as Any? ?? NSNull(), "began": c.began as Any? ?? NSNull()]
                settle(0.3)
                if let s = stepsId, let r = c.box(of: s) { c.view.scrollTo(r.maxY + 14 - c.view.scroll.contentView.bounds.height) }
                settle(0.2)
                let line = c.recLines[cid]
                // Its words whole: the label as wide as they need, never cut to "...".
                let whole = line.map { v in textFields(v).allSatisfy { f in f.stringValue != want || f.bounds.width + 1 >= f.intrinsicContentSize.width || f.bounds.height > (f.font?.pointSize ?? 12.5) * 1.8 } } ?? false
                check("desk_chat_recommended_\(want.hasSuffix("took it") ? "took" : "chose")", line.map { findLabel($0) { $0 == want } && $0.accessibilityLabel() == want } == true && line.map { v in v.subviews.contains { $0 is DeskRecTile } } == true && whole,
                      line.map { textFields($0).map(\.stringValue).joined(separator: " | ") } ?? "no line")
                deskShot(shot)
            }
            c.pinned = nil
            _ = wait(5) { c.log.last?.hasPrefix("read ") == true && !c.items.isEmpty }
            settle(0.3)
        }
        // Trace for the session, then back to the Desk: the chat as it was.
        if let s = stepsId, !c.openSteps.contains(s) { c.toggle(s) }
        if let tl = stepsId.flatMap({ c.traceLinks[$0] }) { pressDesk(tl) }
        check("desk_chat_trace_link_opens_trace", wait(5) { !self.board.deskShown && self.board.root.traceBack != nil && d.log.contains("trace session \(chord)") }, board.log.suffix(3).joined(separator: " | "))
        if let bar = board.root.traceBack as? TraceBackBar { pressDesk(bar.back) }
        check("desk_chat_back_from_trace", wait(3) { self.board.deskShown && d.panelTab == .chat && d.selectedSession == chord && d.chat === c })
        settle(0.4)

        // Read again: at the foot it stays at the foot; scrolled up, where it was.
        c.view.toFoot()
        let n0 = c.reads.count
        c.refresh()
        _ = wait(5) { c.reads.count > n0 && c.log.last?.hasPrefix("read ") == true }
        settle(0.3)
        check("desk_chat_refresh_stays_at_foot", c.atFoot)
        let sv = c.view.scroll
        let mid = max(0, (sv.documentView?.frame.height ?? 0) / 2)
        sv.contentView.scroll(to: NSPoint(x: 0, y: mid)); sv.reflectScrolledClipView(sv.contentView)
        settle(0.2)
        let topRow = c.order.first { (c.box(of: $0)?.maxY ?? 0) > sv.contentView.bounds.minY }
        let off0 = topRow.flatMap { c.box(of: $0) }.map { $0.minY - sv.contentView.bounds.minY } ?? 0
        let n1 = c.reads.count
        c.refresh()
        _ = wait(5) { c.reads.count > n1 && c.log.last?.hasPrefix("read ") == true }
        settle(0.3)
        let off1 = topRow.flatMap { c.box(of: $0) }.map { $0.minY - sv.contentView.bounds.minY } ?? 99
        check("desk_chat_refresh_keeps_place", !c.view.stick && abs(off1 - off0) < 2, "\(topRow ?? "none") \(off0) -> \(off1)")

        // Scrolled to the top: the page before, above, the place kept; the session's start.
        let before = c.items.count
        sv.contentView.scroll(to: .zero); sv.reflectScrolledClipView(sv.contentView)
        let firstId = c.order.first { $0.hasPrefix("you@") || $0.hasPrefix("reply@") || $0.hasPrefix("steps@") || $0.hasPrefix("card@") }
        let fOff = firstId.flatMap { c.box(of: $0) }.map { $0.minY - sv.contentView.bounds.minY } ?? 0
        check("desk_chat_older_page_loads", wait(8) { c.items.count > before && c.reachedStart && c.log.contains { $0.hasPrefix("older ") } }, "\(before) -> \(c.items.count) \(c.log.suffix(3))")
        settle(0.3)
        let fOff1 = firstId.flatMap { c.box(of: $0) }.map { $0.minY - sv.contentView.bounds.minY } ?? 999
        check("desk_chat_older_page_keeps_place", abs(fOff1 - fOff) < 2 && sv.contentView.bounds.minY > 100, "\(firstId ?? "none") \(fOff) -> \(fOff1)")
        check("desk_chat_older_page_read_by_cursor", c.reads.contains { $0.hasPrefix("/api/desk/chat?key=") && $0.contains("&before=") })
        sv.contentView.scroll(to: .zero); sv.reflectScrolledClipView(sv.contentView)
        settle(0.2)
        check("desk_chat_began_line", c.rows["began"].map { findLabel($0) { $0.hasPrefix("This session began on ") && $0.hasSuffix(".") } } == true && c.order.first == "began", c.order.prefix(3).joined(separator: " "))

        // Compacted at rest overnight (deskchat-fixture.mjs): one quiet line at its time, never his bubble.
        let cmp = zip(c.items, DeskChat.ids(c.items)).first { $0.0["kind"] as? String == "compacted" }
        let cmpRow = cmp.flatMap { c.rows[$0.1] }
        check("desk_chat_compacted_quiet_line", cmp?.0["idle"] as? Bool == true && cmpRow.map { r in findLabel(r) { $0 == t("desk.chatCompactedIdle") } && findLabel(r) { $0.contains(":") } && r.accessibilityLabel() == t("desk.chatCompactedIdle") } == true
              && !c.items.contains { $0["kind"] as? String == "you" && ($0["text"] as? String ?? "").contains("continued from a previous") } && !findLabel(c.view) { $0.contains("continued from a previous") },
              cmp.map { "\($0.1) row \(cmpRow != nil)" } ?? "no compacted item")

        // Yesterday's screenshot: a thumbnail read from the image route, larger on a press.
        let ids2 = DeskChat.ids(c.items)
        let shotId = zip(c.items, ids2).first { $0.0["kind"] as? String == "you" && $0.0["text"] as? String == "The meter jumps around on the low E, see" }?.1
        let onlyId = zip(c.items, ids2).first { $0.0["kind"] as? String == "you" && ($0.0["text"] as? String ?? "x").isEmpty && (($0.0["images"] as? [Any])?.count ?? 0) == 1 }?.1
        let th = shotId.flatMap { c.thumbs["\($0):0"] }
        check("desk_chat_screenshot_from_image_route", wait(8) { th?.image != nil } && hub.pictureReads.contains { $0.hasPrefix("/api/desk/chat/image?key=") && $0.contains("&ref=") }
              && (th?.image?.size.width ?? 0) > (th?.image?.size.height ?? 0), "\(c.thumbs.keys.sorted()) \(hub.pictureReads.suffix(3))")
        let only = onlyId.flatMap { c.bubbles[$0] }
        check("desk_chat_screenshot_only_no_mark", only != nil && !findLabel(only!) { $0.contains("[Image") } && onlyId.flatMap { c.thumbs["\($0):0"] } != nil)
        if let s = shotId, let r = c.box(of: s) {
            // The screenshot and the replies after it, as the desk8-1-shot picture.
            let day = c.order.last { $0.hasPrefix("day:") && (c.box(of: $0)?.minY ?? .infinity) < r.minY }
            c.view.scrollTo((day.flatMap { c.box(of: $0) }?.minY ?? r.minY) - 4)
        }
        settle(0.3)
        deskShot("desk-12-chat-screenshot.png")
        th?.press()
        check("desk_chat_screenshot_larger", wait(3) { d.picture != nil && d.picture?.iv.image != nil }, d.log.suffix(2).joined(separator: " | "))
        deskShot("desk-12-chat-screenshot-larger.png")
        check("desk_chat_screenshot_esc_closes", d.escape() && d.picture == nil && d.selectedSession == chord)

        // The screenshot after the change is 3520 x 4600: its thumbnail a copy the size it is drawn (its size
        // in points the whole one's), its pixels drawn; larger, the whole picture, every pixel.
        let bigTh = onlyId.flatMap { c.thumbs["\($0):0"] }
        let bigRef = (zip(c.items, ids2).first { $0.1 == onlyId }?.0["images"] as? [[String: Any]])?.first?["ref"] as? String
        let bigURL = bigRef.map { "/api/desk/chat/image?key=\(DeskChat.q(c.key))&ref=\(DeskChat.q($0))" }
        if let b = bigTh { b.scrollToVisible(b.bounds) }
        let px = { (i: NSImage?) -> (Int, Int) in i?.cgImage(forProposedRect: nil, context: nil, hints: nil).map { ($0.width, $0.height) } ?? (0, 0) }
        let tilePx = HubClient.pixels(HubClient.tileSide)
        _ = wait(10) { bigTh?.image != nil }
        settle(0.3)
        let thPx = px(bigTh?.image)
        check("desk_chat_big_screenshot_copy", bigTh?.image?.size == NSSize(width: 3520, height: 4600) && max(thPx.0, thPx.1) == tilePx && bigURL.flatMap { hub.keptPictureFacts[$0]?.px } == tilePx,
              "thumb \(bigTh?.image?.size ?? .zero) pt from \(thPx) px, kept \(bigURL.flatMap { hub.keptPictureFacts[$0].map { "\($0.px) px \($0.bytes >> 20) MB" } } ?? "none")")
        var bigWhole: NSImage?
        if let u = bigURL { bigWhole = hub.wholePicture(u) { bigWhole = $0 } }
        _ = wait(10) { bigWhole != nil }
        let bigDrawn = drawsNow(bigTh, bigWhole)
        check("desk_chat_big_screenshot_drawn", bigDrawn >= 0.9, "drawn \(Int(bigDrawn * 100))% of the picture")
        deskShot("desk-12-chat-big-screenshot.png")
        bigTh?.press()
        let bigLarger = wait(10) { px(d.picture?.iv.image).0 == 3520 }
        settle(0.3)
        check("desk_chat_big_screenshot_larger_whole", bigLarger && d.picture?.iv.image?.size == NSSize(width: 3520, height: 4600) && (d.picture?.iv.frame.height ?? 0) > 500,
              "larger: \(px(d.picture?.iv.image)) px in \(d.picture?.iv.frame.integral ?? .zero)")
        deskShot("desk-12-chat-big-screenshot-larger.png")
        check("desk_chat_big_screenshot_esc_closes", d.escape() && d.picture == nil)

        // Working: the panel as before, the switch above it; Chat again: the same chat.
        d.rows["tabOther"]?.press()
        settle(0.3)
        check("desk_chat_working_tab_unchanged", d.panelTab == .other && abs((chatPanel(d)?.frame.width ?? 0) - 440) < 1 && d.fields["say:\(chord)"]?.placeholderString == t("desk.sayToSession")
              && findLabel(d) { $0 == t("desk.now").uppercased() } && findLabel(d) { $0 == t("desk.doneWhen").uppercased() } && d.rows["doneWhen:\(chord)"] != nil
              && findLabel(d) { $0 == "Context 58%, hands off at 50%" } && findLabel(d) { $0 == "Testing the detector on the strums" } && (c.view.window == nil || c.view.isHiddenOrHasHiddenAncestor), "\(chatPanel(d)?.frame ?? .zero)")
        deskShot("desk-12-chat-working-tab.png")
        d.rows["tabChat"]?.press()
        settle(0.3)
        check("desk_chat_tab_again_same_chat", d.panelTab == .chat && d.chat === c && c.view.window != nil && c.loaded)
        // The same panel over its project's page: the same reply box.
        if let proj = d.current?.deskSession(chord)?.project {
            d.show(project: proj)
            d.openChat(chord)
            _ = wait(5) { d.chat?.loaded == true }
            deskChatFoot(d, chord, "project")
            d.show(project: nil)
            d.select(session: chord)
            settle(0.3)
        } else { check("desk_chat_foot_project_found", false, "no project for \(chord)") }
        d.rows["tabOther"]?.press()
        settle(0.3)
    }

    /// The reply box at the chat panel's foot (2026-12-01, "the padding seems off"): the Desk's card box (DeskSayBox:
    /// 46 high, radius 12, the well's fill, its words centred in it), its hint row 10 under it (the panel's spacing),
    /// the panel's margin under that row as at its sides, and no ring while it has the keyboard. Pictures of the
    /// window unfocused and focused.
    func deskChatFoot(_ d: DeskView, _ key: String, _ name: String) {
        window.makeFirstResponder(nil)
        window.contentView?.layoutSubtreeIfNeeded()
        settle(0.3)
        guard let p = chatPanel(d), let f = d.fields["say:\(key)"] else { check("desk_chat_foot_\(name)", false, "no panel or field"); return }
        let box = f.superview as? Box
        // The box's row, the photo button at its left (Attach.swift, the attach picture A): its left edge is the margin.
        let row = sequence(first: f as NSView, next: { $0.superview }).first { $0 is DeskDropRow } ?? box
        let hint = (row?.superview as? NSStackView)?.arrangedSubviews.last
        func r(_ v: NSView?) -> NSRect { v.map { $0.convert($0.bounds, to: nil) } ?? .zero }
        let pr = r(p), br = r(box), hr = r(hint), fr = r(f)
        let left = r(row).minX - pr.minX, right = pr.maxX - br.maxX, bottom = hr.minY - pr.minY, gap = br.minY - hr.maxY
        let words = "left \(left) right \(right) bottom \(bottom) box-to-hint \(gap) box \(br.width)x\(br.height) radius \(box?.radius ?? -1) fill \(box?.fill ?? "none") field \(fr.height) centred \(fr.midY - br.midY) panel \(pr) hint \(hr)"
        check("desk_chat_foot_margins_\(name)", hint != nil && abs(bottom - left) <= 1 && abs(left - right) <= 1 && abs(gap - 10) <= 1, words)
        check("desk_chat_foot_box_\(name)", box is DeskSayBox && br.height >= 46 && box?.radius == 12 && box?.fill == "win" && abs(fr.midY - br.midY) <= 1, words)
        deskShot("desk-12-chatfoot-\(name).png")
        window.makeFirstResponder(f)
        settle(0.4)
        var ringed: [String] = []
        var v: NSView? = f
        while let s = v, s !== d { if let b = s as? Box, b.ring == "work" { ringed.append(String(describing: type(of: b))) }; v = s.superview }
        check("desk_chat_foot_no_focus_ring_\(name)", f.currentEditor() != nil && ringed.isEmpty && f.focusRingType == .none && box?.ringsOnFocus == false,
              "editing \(f.currentEditor() != nil) ringed \(ringed) fill \(box?.fill ?? "none")")
        deskShot("desk-12-chatfoot-\(name)-focused.png")
        window.makeFirstResponder(nil)
        settle(0.2)
    }

    /// Every box words are typed in under `root` is the Desk's one box (Well, 2026-12-01): its nearest box radius 12,
    /// no ring, the window's fill, 46 high at least, a one-line field centred in it (an area's words at its top); given
    /// the keyboard, lighter and no box over it ringed; after, its fill back (a secret's too: leaving it keeps what was
    /// typed). A question's box for the person's own words is checked for its own look. The keyboard goes back where it was. A picture of the window with the first box lit: well-<place>.png.
    func wellSweep(_ root: NSView, _ place: String, min: Int = 1) {
        window.contentView?.layoutSubtreeIfNeeded()
        settle(0.2)
        func fields(_ v: NSView) -> [NSTextField] {
            if v.isHiddenOrHasHiddenAncestor || v.visibleRect.isEmpty { return [] }
            if let f = v as? NSTextField, f.isEditable, f.isEnabled { return [f] }
            return v.subviews.flatMap(fields)
        }
        let was = ((window.firstResponder as? NSTextView)?.delegate as? NSView) ?? (window.firstResponder as? NSView)
        window.makeFirstResponder(nil)
        settle(0.15)
        let all = fields(root)
        var bad: [String] = [], shot = false
        for f in all {
            let name = (f.placeholderString ?? f.accessibilityLabel() ?? "?").prefix(32)
            var p = f.superview
            while let s = p, !(s is Box) { p = s.superview }
            guard let box = p as? Box else { bad.append("\(name): in no box"); continue }
            let br = box.convert(box.bounds, to: nil), fr = f.convert(f.bounds, to: nil)
            // An area (a page's several lines) starts its words at its top, 13 in, as the well does past one line.
            let oneLine = fr.height < 30 && (box as? FieldBox)?.area != true
            // A question's box for the person's own words has its own look (ownWordsLook), at rest and typed in.
            if box.ring == "tx2" {
                var off = ownWordsLook(box, nil, typing: false, words: !f.stringValue.isEmpty)
                window.makeFirstResponder(f)
                settle(0.15)
                off += ownWordsLook(box, nil, typing: true, words: !f.stringValue.isEmpty)
                window.makeFirstResponder(nil)
                settle(0.15)
                if box.ring != "tx2" { off.append("still lit") }
                if br.height < 47.5 || (oneLine && abs(fr.midY - br.midY) > 1.5) { off.append("\(Int(br.width))x\(br.height) off-centre \(fr.midY - br.midY)") }
                if !off.isEmpty { bad.append("\(name): \(off.joined(separator: ", "))") }
                continue
            }
            if box.radius != 12 || box.ring != nil || box.fill != "win" || br.height < 45.5 || (oneLine && abs(fr.midY - br.midY) > 1.5) {
                bad.append("\(name): \(type(of: box)) radius \(box.radius) ring \(box.ring ?? "none") fill \(box.fill ?? "none") \(Int(br.width))x\(br.height) off-centre \(fr.midY - br.midY)")
                continue
            }
            window.makeFirstResponder(f)
            settle(0.15)
            var ringed: [String] = []
            var v: NSView? = f
            while let s = v, s !== root.superview { if let b = s as? Box, b.ring == "work" { ringed.append("\(type(of: b))") }; v = s.superview }
            let lit = box.fill != "win"
            if !shot { picture("well-\(place).png"); shot = true }
            window.makeFirstResponder(nil)
            settle(0.15)
            if !ringed.isEmpty || !lit || f.focusRingType != .none || box.fill != "win" {
                bad.append("\(name): focused ringed \(ringed) lit \(lit) focusRing \(f.focusRingType.rawValue) after \(box.fill ?? "none")")
            }
        }
        if let w = was { window.makeFirstResponder(w); settle(0.1) }
        check("well_\(place)", all.count >= min && bad.isEmpty, "\(all.count) boxes; " + bad.joined(separator: " | "))
    }

    /// From reel-maker's panel on Chat (it answers what it gets): the message at once, then the transcript's copy.
    func deskChatSend(_ d: DeskView, _ hub: HubClient, _ reel: String) {
        d.show(project: nil)
        d.openChat(reel)
        guard let c = d.chat, c.key == reel else { check("desk_chat_send_opens", false, d.log.suffix(2).joined(separator: " | ")); return }
        check("desk_chat_send_opens", wait(8) { c.loaded && !c.items.isEmpty }, c.log.suffix(2).joined(separator: " "))
        settle(0.3)
        let words = "Keep the fade, and send me the cut"
        guard let f = d.fields["say:\(reel)"] else { check("desk_chat_send_field", false, "\(d.fields.keys.sorted())"); return }
        f.stringValue = words; f.onChange?(words); f.onSubmit?(words)
        let pb = c.bubbles["pending#0"]
        let rowW = (c.view.scroll.documentView?.frame.width ?? 0) - 12
        check("desk_chat_sent_shows_at_once", c.pending.count == 1 && pb.map { findLabel($0) { $0 == words } } == true && pb.map { abs(frameIn(c, $0).maxX - rowW) < 1.5 } == true && c.order.last(where: { $0 != "live" }) == "pending#0",
              c.order.suffix(2).joined(separator: " "))
        check("desk_chat_sent_posted", wait(8) { d.log.contains("replied \(reel)") }, d.log.suffix(3).joined(separator: " | "))
        let fromTranscript = wait(15) {
            c.pending.isEmpty && c.items.contains { $0["kind"] as? String == "you" && $0["text"] as? String == words } && (c.items.last?["text"] as? String) == "The music is on the second track now."
        }
        let ids = DeskChat.ids(c.items)
        let mine = Array(zip(c.items, ids)).last { $0.0["kind"] as? String == "you" && $0.0["text"] as? String == words }?.1
        check("desk_chat_sent_then_from_transcript", fromTranscript && mine.flatMap { c.bubbles[$0] } != nil && c.bubbles["pending#0"] == nil && c.atFoot,
              "\(c.pending.count) pending, last \(String(describing: c.items.last?["text"]).prefix(60))")
        settle(0.3)
        deskShot("desk-12-chat-sent.png")
        d.select(session: nil)
        settle(0.3)
    }

    /// The session's panel (the detail beside the list).
    /// The panel shown (a kept chat's panel waits hidden beside it).
    private func chatPanel(_ d: DeskView) -> NSView? { d.subviews.first { !$0.isHidden && $0.accessibilityLabel() == t("desk.sessionDetailA11y") } }

    private func frameIn(_ c: DeskChat, _ v: NSView) -> NSRect { v.convert(v.bounds, to: c.view.scroll.documentView) }

    private func docText(_ v: NSView?) -> String? {
        guard let v else { return nil }
        if let d = v as? DocView { return d.text.string }
        for s in v.subviews { if let t = docText(s) { return t } }
        return nil
    }

    private func sameRGBA(_ a: NSColor, _ b: NSColor) -> Bool {
        guard let x = a.usingColorSpace(.sRGB), let y = b.usingColorSpace(.sRGB) else { return false }
        return abs(x.redComponent - y.redComponent) < 0.01 && abs(x.greenComponent - y.greenComponent) < 0.01 && abs(x.blueComponent - y.blueComponent) < 0.01 && abs(x.alphaComponent - y.alphaComponent) < 0.01
    }
}

/// The self-test's own pick picture: a readout, the chord name large and its notes small (made up).
enum DeskChatPics {
    static func readout(big: Bool) -> NSImage {
        NSImage(size: NSSize(width: 360, height: 240), flipped: true) { r in
            NSColor(srgbRed: 0.11, green: 0.11, blue: 0.13, alpha: 1).setFill(); r.fill()
            NSColor(srgbRed: 0.94, green: 0.94, blue: 0.96, alpha: 1).setFill()
            NSRect(x: 60, y: 50, width: 240, height: big ? 100 : 60).fill()
            NSColor(srgbRed: 0.55, green: 0.56, blue: 0.6, alpha: 1).setFill()
            NSRect(x: 60, y: 175, width: 240, height: 14).fill()
            return true
        }
    }
}
