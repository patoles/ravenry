// The notices said by the thing they are about (scripts/sidetest.mjs
// --screen notices, docs/NOTIFICATIONS.md, the notifications picture A), on
// the demo hub with the decisions' ledger (decisions-fixture.mjs):
//
// - an answer that does not reach its call: the red band on its card, with
//   Try again (which answers again) and Open it;
// - a call answered on the Desk, then the decision an agent saves from it
//   (arrival 1, recorded on the hub): Undo on the answered line, counting,
//   the green edge draining; Undo takes it back on the hub;
// - something from elsewhere (a piece of work that finished): Updates · 1 at
//   the Desk's head, its row "finished just now", and its line in Activity,
//   which opens in the Desk's place;
// - at every step, no notice floats: each band is in the flow of its card,
//   its column or the sheet's head.

import AppKit

extension SelfTestBoard {
    func screenNotices() {
        let n = Notices.shared
        n.clear()
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1320, 900)
        let d = board.desk
        board.showDesk(why: "notices")
        guard wait(15, { self.board.hub.state?.project("paper-boat") != nil }), let base = board.hub.state else { return check("notices_state", false, "no state") }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let now = iso.string(from: Date())
        let boatSf = base.project("paper-boat")?.sessions.first?.surfaceId ?? ""
        let notesSf = base.project("notes-app")?.sessions.first?.surfaceId ?? ""
        // paper-boat's question on its sail, which the decision of arrival 1 answers ("The sail stays white, whatever the theme.").
        let sync: [String: Any] = ["id": "cpnotice1", "kind": "ask", "state": "open", "title": "Sail colour", "options": ["White, whatever the theme, in light and dark mode alike", "Follow the theme"], "free_text": false,
                                   "created_at": now, "projectId": "paper-boat", "surfaceId": boatSf, "words": ["head": "Keep the sail white, or let it follow the theme?"]]
        let tests: [String: Any] = ["id": "cpnotice2", "kind": "ask", "state": "open", "title": "Run the tests after the pitch fix", "options": ["Run them now", "After the next step"], "free_text": false,
                                    "created_at": iso.string(from: Date().addingTimeInterval(-65 * 60)), "projectId": "notes-app", "surfaceId": notesSf, "words": ["head": "Run the tests after the pitch fix?"]]
        func pin(_ cps: [[String: Any]], ready: [String: Any]? = nil) -> HubState? {
            var raw = base.raw
            raw["checkpoints"] = cps + base.checkpoints
            if let r = ready { raw["works"] = [r] + ((base.raw["works"] as? [[String: Any]]) ?? []) }
            let st = HubState(raw)
            d.pinned = st
            return st
        }
        _ = pin([sync, tests])
        settle(0.6)
        check("notices_calls_drawn", d.buttons["call:cpnotice1:0"] != nil && d.buttons["call:cpnotice2:0"] != nil && d.buttons["updates"] != nil)
        noFloating("start")

        // 1. An answer that does not reach its call: the band on its own card, Try again answers again.
        var sent = board.hub.sent.count
        d.buttons["call:cpnotice2:0"]?.performClick(nil)
        let tryKey = "notice:call:cpnotice2:\(t("notice.tryAgain"))"
        check("notices_error_on_its_card", wait(10) { d.buttons[tryKey] != nil && self.findLabel(d) { $0.contains(t("notice.didNotReach", ["said": "Run them now"])) } },
              d.log.suffix(3).joined(separator: " | "))
        // Inside the card: the band's top under the card's own top, its bottom at or above the card's.
        if let card = d.rows["call:cpnotice2"], let tb = d.buttons[tryKey] {
            card.scrollToVisible(card.bounds)
            let c = card.convert(card.bounds, to: d), b = tb.convert(tb.bounds, to: d)
            check("notices_error_band_inside_card", c.contains(b), "card \(c) try again \(b)")
        }
        check("notices_error_open_it", d.buttons["notice:call:cpnotice2:\(t("notice.openIt"))"] != nil)
        noFloating("error")
        scrollDesk(to: "call:cpnotice2")
        picture("notices-error-on-card.png")
        sent = board.hub.sent.count
        d.buttons[tryKey]?.performClick(nil)
        check("notices_try_again_answers_again", wait(10) { self.sentSince(sent).contains { $0.contains("/api/checkpoints/answer") } } && wait(10) { d.buttons[tryKey] != nil },
              sentSince(sent).joined(separator: ","))

        // The same failure again is one line of Activity, counted ("x2"), at the newest time.
        let again = Notices.shared.lines.filter { $0.kind == .failed && $0.text == t("notice.didNotReach", ["said": "Run them now"]) }
        check("notices_repeat_merged", again.count == 1 && again.first?.times == 2, again.map { "\($0.times)" }.joined(separator: ","))
        // Updates says what waits there (the error needs an action): "Updates · 1", clear of the column's scroller.
        if let b = d.buttons["updates"] {
            let r = b.convert(b.bounds, to: d.main)
            let scroller = d.main.verticalScroller.map { $0.isHidden ? 0 : $0.frame.width } ?? 0
            check("notices_updates_counts_waiting", b.title.contains("· \(Notices.shared.waitingCount)") && Notices.shared.waitingCount >= 1, b.title)
            check("notices_updates_clear_of_scroller", r.maxX <= d.main.bounds.width - max(scroller, 12) + 0.5, "button \(r) column \(d.main.bounds.width) scroller \(scroller)")
        }

        // 2. A call answered here, then the decision an agent saves from it: Undo on the answered line.
        d.noteAnswered("cpnotice1", said: "A · White, whatever the theme, in light and dark mode alike", picked: true)
        _ = pin([tests])
        settle(0.4)
        check("notices_answered_line", d.rows["answered:cpnotice1"] != nil && findLabel(d) { $0 == t("notice.youPicked", ["said": "A: White, whatever the theme, in light and dark mode alike"]) })
        let before = board.sidebar.decisions
        let L = board.log.count
        check("notices_agent_saves", arrival(1))
        check("notices_undo_in_place", wait(10) { d.buttons["undo:cpnotice1"] != nil && self.findLabel(d) { $0 == t("notice.decisionOn", ["scope": "sail"]) } },
              board.log.dropFirst(L).filter { $0.hasPrefix("notice") }.joined(separator: " | "))
        check("notices_undo_counts_down", (d.buttons["undo:cpnotice1"] as? UndoButton).map { $0.title.hasPrefix(t("notice.undo")) && $0.title.range(of: #"\d:\d\d$"#, options: .regularExpression) != nil } == true, d.buttons["undo:cpnotice1"]?.title ?? "-")
        check("notices_decision_not_in_updates", Notices.shared.newCount == 0, "\(Notices.shared.newCount)")
        noFloating("undo")
        settle(1.5)
        scrollDesk(to: nil)
        picture("notices-answered-undo.png")
        let s0 = board.hub.sent.count
        d.buttons["undo:cpnotice1"]?.performClick(nil)
        check("notices_undo_posts", wait(5) { self.sentSince(s0).contains("POST /api/decisions/undo") }, sentSince(s0).joined(separator: ","))
        check("notices_undo_done", wait(8) { d.buttons["undo:cpnotice1"] == nil && self.findLabel(d) { $0 == t("notice.undone") } && self.board.sidebar.decisions.0 <= before.0 && !self.board.sidebar.decisions.1 },
              "\(board.sidebar.decisions) before \(before)")
        picture("notices-undone.png")

        // 3. From elsewhere: a piece of work finished. Updates · 1 at the Desk's head, its row says so, its line in Activity.
        // When it finished is the hub's readyAt, never when this app first saw it ready (2026-12-13: a plan finished at
        // 11:32 said "finished just now" after the 15:17 update): one finished 3 h ago, newly seen ready, says nothing.
        let fresh0 = Notices.shared.ready(["wold": When.now().addingTimeInterval(-3 * 3600), "wmin": When.now().addingTimeInterval(-150), "wnone": nil], first: false)
        check("notices_finished_from_ready_at", fresh0 == ["wmin"] && Notices.shared.finishedWords("wold") == nil && Notices.shared.finishedWords("wnone") == nil
              && Notices.shared.finishedWords("wmin") == t("notice.finishedAgo", ["ago": "2 min ago"]),
              "fresh \(fresh0) old \(Notices.shared.finishedWords("wold") ?? "-") min \(Notices.shared.finishedWords("wmin") ?? "-")")
        var w = (base.raw["works"] as? [[String: Any]])?.first ?? [:]
        w["id"] = "wnotice1"; w["state"] = "ready"; w["title"] = "The project page from the Desk"; w["project"] = "paper-boat"; w["projectName"] = "paper-boat"
        w["readyAt"] = iso.string(from: When.now())
        board.followElsewhere(base, first: true)
        guard let st = pin([tests], ready: w) else { return }
        board.followElsewhere(st, first: false)
        // Drawn at once (the demo hub's own states, which have no such piece of work, end its "finished" mark).
        d.signature = ""
        d.update(d.current)
        let finishedShown = findLabel(d) { $0 == t("notice.finishedAgo", ["ago": t("notice.justNow")]) }
        if d.rows["work:wnotice1"] != nil { scrollDesk(to: "work:wnotice1"); picture("notices-finished-row.png"); scrollDesk(to: nil) }
        let upd = d.buttons["updates"]
        check("notices_updates_raised", Notices.shared.newCount == 1 && upd?.accessibilityLabel() == t("notice.updatesA11y", ["n": "\(Notices.shared.waitingCount)"]), "\(Notices.shared.newCount) \(upd?.accessibilityLabel() ?? "-")")
        check("notices_finished_on_its_row", finishedShown)
        noFloating("updates")
        picture("notices-updates.png")
        upd?.performClick(nil)
        settle(0.5)
        check("notices_activity_in_desk_place", d.page == "activity" && findLabel(d.main) { $0 == t("activity.title") } && findLabel(d.main) { $0 == t("notice.workFinished", ["project": "paper-boat", "title": "The project page from the Desk"]) },
              "page \(d.page ?? "-")")
        check("notices_activity_seen", Notices.shared.newCount == 0)
        check("notices_activity_has_mine_and_failed", findLabel(d.main) { $0 == t("notice.youPicked", ["said": "A: White, whatever the theme, in light and dark mode alike"]) } && Notices.shared.lines.contains { $0.kind == .failed })
        // An error's line has its action, as its band does (the picture C's timeline: Try again on the line).
        let failedLine = Notices.shared.lines.first { $0.kind == .failed && !$0.resolved }
        check("notices_activity_error_has_try_again", failedLine.map { d.buttons["activity:\($0.id):\(t("notice.tryAgain"))"] != nil } ?? false,
              failedLine.map { "\($0.text): \($0.acts.map(\.title))" } ?? "no failed line")
        // Every line whole: a title that is longer than its room wraps, never cut.
        let cut = allLabels(d.main).filter { f in
            guard !f.stringValue.isEmpty, f.frame.width > 0, let c = f.cell else { return false }
            return c.cellSize(forBounds: NSRect(x: 0, y: 0, width: f.frame.width, height: .greatestFiniteMagnitude)).height > f.frame.height + 1
        }
        check("notices_activity_lines_whole", cut.isEmpty, cut.map(\.stringValue).joined(separator: " | "))
        check("notices_activity_repeat_counted", findLabel(d.main) { $0.hasSuffix("x2") })
        noFloating("activity")
        picture("notices-activity.png")
        // The Desk's own view, not a page: the Desk row lit, Pages not, its back, Esc and Cmd+W to the Desk.
        deskActivityRoute("notices", picture: "notices-activity-desk-lit.png")
        d.buttons["updates"]?.performClick(nil)
        settle(0.5)
        let show = d.buttons["activity:\(Notices.shared.line(key: "ready:wnotice1")?.id ?? ""):\(t("dec.show"))"]
        show?.performClick(nil)
        check("notices_activity_show_opens", wait(4) { d.page == nil && d.selected == "wnotice1" }, "page \(d.page ?? "-") selected \(d.selected ?? "-")")

        // 3b. A session elsewhere needs the person: its line in Updates (never over the Desk, the chat panel or a
        // project's page); Show opens its card on the Desk, selected.
        _ = pin([tests])
        board.openPhone()
        board.showDesk(why: "notices: phone card closes")
        check("notices_phone_card_closed_on_desk", !board.phoneCard.isOpen)
        board.needsYou("notes-app/\(notesSf)", "Sync settings in notes-app needs you: Run the tests after the pitch fix?")
        // At once (the demo's next state ends it: its session does not wait on the hub).
        check("notices_needs_you_in_updates", Notices.shared.line(key: "needs:notes-app/\(notesSf)") != nil && Notices.shared.newCount >= 1 && d.buttons["updates"] != nil)
        settle(0.4)
        noFloating("needs_you")
        d.show(project: "notes-app")
        settle(0.4)
        noFloating("needs_you_project_page")
        // (Its line, over or not: the demo's session does not wait on the hub, whose next state ends it.)
        Notices.shared.lines.first { $0.key == "needs:notes-app/\(notesSf)" }?.acts.first { $0.title == t("dec.show") }?.run()
        check("notices_needs_you_show_opens_card", wait(4) { d.scope == nil && d.selectedCall == "cpnotice2" && d.page == nil }, "scope \(d.scope ?? "-") call \(d.selectedCall ?? "-") page \(d.page ?? "-")")
        noFloating("needs_you_shown")
        settle(0.6)
        check("notices_needs_you_card_drawn", d.rows["call:cpnotice2"] != nil && d.detail != nil, "card \(d.rows["call:cpnotice2"] != nil) detail \(d.detail != nil)")
        picture("notices-needs-you-shown.png")

        // 4. A page's error, from a page under the board: its band at the page's head, in the flow, the page under it.
        board.hideDesk(why: "notices: a page")
        board.openMachines()
        settle(0.4)
        board.failed("Not saved: the board answered 500.", at: board.root.middle, retry: {})
        board.render(force: true)
        settle(0.3)
        let band = board.root.band, mf = board.root.middle?.frame ?? .zero
        check("notices_page_band_in_flow", band != nil && (band.map { $0.frame.maxY <= mf.minY + 0.5 } ?? false), "band \(band?.frame ?? .zero) page \(mf)")
        check("notices_page_band_try_again", (band?.subviews.first as? NoticeBand)?.buttons[t("notice.tryAgain")] != nil)
        noFloating("page")
        picture("notices-page-band.png")
        board.toTerminal()
        d.pinned = nil
        n.clear()
    }

    private func allLabels(_ v: NSView) -> [NSTextField] { ((v as? NSTextField).map { [$0] } ?? []) + v.subviews.flatMap { allLabels($0) } }

    /// The Desk's column scrolled to a row (its middle in sight), or to its top.
    private func scrollDesk(to key: String?) {
        let m = board.desk.main
        guard let doc = m.documentView else { return }
        board.desk.layoutSubtreeIfNeeded()
        var y: CGFloat = 0
        if let k = key, let r = board.desk.rows[k], r.window != nil {
            let rr = r.convert(r.bounds, to: doc)
            y = max(0, min(rr.maxY - m.contentView.bounds.height + 24, doc.frame.height - m.contentView.bounds.height))
        }
        m.contentView.scroll(to: NSPoint(x: 0, y: y))
        m.reflectScrolledClipView(m.contentView)
        settle(0.3)
    }

    /// No notice floats: every band in the window is in the flow (inside a stack, the board's sheet head, or the
    /// Desk's head), and no view lies over the page or the panes other than the window's own.
    private func noFloating(_ tag: String) {
        guard let root = window.contentView else { return }
        func all(_ v: NSView) -> [NSView] { [v] + v.subviews.flatMap { all($0) } }
        let views = all(root).filter { !$0.isHiddenOrHasHiddenAncestor }
        var loose: [String] = []
        for v in views where v is NoticeBand {
            var p = v.superview, inFlow = v === board.root.band
            while let s = p, !inFlow { if s is NSStackView || s === board.desk.headBand || s === board.root.band { inFlow = true }; p = s.superview }
            if !inFlow { loose.append("\(v.frame)") }
        }
        let toast = views.filter { String(describing: type(of: $0)).lowercased().contains("toast") }
        // Over the Desk: no phone card, no usage popover left from elsewhere.
        let overDesk = board.deskShown && (board.phoneCard.isOpen || board.desk.usagePop?.isShown == true)
        check("notices_\(tag)_nothing_floats", loose.isEmpty && toast.isEmpty && !overDesk, "loose bands \(loose), toast views \(toast.count), over the Desk \(overDesk)")
    }
}
