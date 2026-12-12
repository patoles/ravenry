// --screen pplayout (scripts/sidetest.mjs, the home screen's board): the project page's layout picture A
// (docs/design/project-layout/A-quiet-mac.png and A-busy-mac.png; 2026-12-12: "Layout is a bt strange. I couldnt
// find the sessions"), in a window of his screenshot's size, 1504 by 989.
//
// - Quiet (map-sketch with six plan files and one idle session, nothing waiting or moving, as in his screenshot): the
//   Sessions head shows on the first screen, in the main column, left of the brief and the objectives. Each
//   objective is one compact row: its file and title at the left, its bar in the middle, "N of M" over its age at
//   the right; every bar the same width at the same x; all listed.
// - Busy (recipe-box's page, its call real, with two pieces of work moving, four sessions and fourteen done): the
//   Sessions and Done in the main column under Moving, nothing overlapping; each session's assistant and model
//   under its name, a long newest line cut with an ellipsis before Chat; Chat opens the session's chat beside the
//   page, Open in terminal its tab on the board.

import AppKit

extension SelfTestBoard {
    func screenProjectLayout() {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1504, 989)
        let d = board.desk
        let hub = board.hub
        check("ppl_state", wait(20) { (hub.state?.projects.count ?? 0) >= 32 && hub.state?.project("map-sketch") != nil && hub.state?.project("recipe-box") != nil },
              "\(hub.state?.projects.count ?? 0) projects")
        _ = wait(5) { self.board.deskShown && !d.isHidden }
        let winH = window.contentView?.bounds.height ?? 0

        func column(_ id: String) -> NSView? { homeAllViews(d.main).first { $0.identifier?.rawValue == id } }
        func inWindow(_ v: NSView) -> NSRect { v.convert(v.bounds, to: nil) }
        /// From the window's top edge, as a person reads the screen.
        func top(_ v: NSView) -> CGFloat { winH - inWindow(v).maxY }
        func sessionsHead() -> NSView? { textFields(d.main).first { $0.stringValue == t("pp.sessions") }?.superview }

        // Quiet: map-sketch, as the hub composes its page.
        d.show(project: "map-sketch")
        check("ppl_quiet_page", wait(10) { d.scope == "map-sketch" && (d.projectData?["objectives"] as? [[String: Any]])?.count == 6 && sessionsHead() != nil },
              "objectives \((d.projectData?["objectives"] as? [[String: Any]])?.count ?? -1) sessions \((d.projectData?["sessions"] as? [[String: Any]])?.count ?? -1)")
        settle(0.6)
        d.main.contentView.scroll(to: .zero)
        window.contentView?.layoutSubtreeIfNeeded()
        let qData = d.projectData ?? [:]
        let qSessions = qData["sessions"] as? [[String: Any]] ?? []
        check("ppl_quiet_shape", d.projectCalls(hub.state!, "map-sketch").isEmpty && (qData["moving"] as? [[String: Any]] ?? []).isEmpty && qSessions.count == 1
              && findLabel(d.main) { $0 == t("pp.nothingMoves") }, "calls \(d.projectCalls(hub.state!, "map-sketch").count) sessions \(qSessions.count)")
        if let h = sessionsHead(), let lc = column("pp:mainColumn"), let rc = column("pp:sideColumn") {
            let hr = inWindow(h), lr = inWindow(lc), rr = inWindow(rc)
            check("ppl_quiet_sessions_on_first_screen", top(h) >= 0 && top(h) < winH && top(h) + hr.height <= winH, "head top \(Int(top(h))) of \(Int(winH))")
            check("ppl_quiet_sessions_in_main_column", h.isDescendant(of: lc) && hr.maxX <= rr.minX && lr.maxX <= rr.minX && hr.minX < rr.minX,
                  "head \(hr) main \(lr) side \(rr)")
            if let k = qSessions.first?["key"] as? String, let row = d.rows["pp:session:\(k)"] {
                let r = inWindow(row)
                check("ppl_quiet_session_row_on_first_screen", winH - r.minY <= winH && r.maxX <= rr.minX, "row \(r)")
            } else { check("ppl_quiet_session_row_on_first_screen", false, "no session row") }
        } else { check("ppl_quiet_sessions_in_main_column", false, "head \(sessionsHead() != nil) columns \(column("pp:mainColumn") != nil) \(column("pp:sideColumn") != nil)") }
        // Each objective one compact row: file and title, bar, count over age, side by side; every bar one width at one x.
        let objs = qData["objectives"] as? [[String: Any]] ?? []
        let meters = homeAllViews(d.main).compactMap { $0 as? DK.Meter }.filter { $0.color == "ok" && $0.frame.width > 20 }
        let mx = Set(meters.map { Int(inWindow($0).minX) }), mw = Set(meters.map { Int($0.frame.width) })
        var compact: [String] = []
        for m in meters {
            guard let row = m.superview as? NSStackView, row.arrangedSubviews.count == 3 else { compact.append("no row"); continue }
            let words = inWindow(row.arrangedSubviews[0]), nums = inWindow(row.arrangedSubviews[2]), mr = inWindow(m)
            let side = words.maxX <= mr.minX && mr.maxX <= nums.minX
            let level = mr.midY > min(words.minY, nums.minY) && mr.midY < max(words.maxY, nums.maxY)
            if !(side && level && row.frame.height < 60) { compact.append("\(textFields(row).first?.stringValue ?? "?") h \(Int(row.frame.height)) side \(side) level \(level)") }
        }
        check("ppl_quiet_objectives_compact_rows", meters.count == objs.count && objs.count == 6 && compact.isEmpty && mx.count == 1 && mw.count == 1
              && objs.allSatisfy { o in self.findLabel(d.main) { $0 == o["source"] as? String } && (o["title"] as? String).map { t in self.textFields(d.main).contains { $0.stringValue == t } } ?? true },
              "meters \(meters.count) x \(mx) w \(mw) \(compact)")
        picture("A-quiet-app.png")

        // Busy: recipe-box's page (its gate a real call), with a second piece of work moving (notes-app's), four
        // sessions of the board and fourteen done, as the hub's page shapes them.
        var pages: [String: [String: Any]] = [:]
        for id in ["recipe-box", "notes-app", "chord-lab", "jump-game", "print-shop", "map-sketch"] {
            hub.get("/api/project/page?id=\(id)") { code, j in if code == 200, let p = j["page"] as? [String: Any] { pages[id] = p } }
        }
        check("ppl_busy_pages", wait(8) { pages.count == 6 }, pages.keys.sorted().joined(separator: ","))
        d.show(project: "recipe-box")
        _ = wait(8) { d.scope == "recipe-box" && d.projectData != nil }
        var page = d.projectData ?? pages["recipe-box"] ?? [:]
        let moving = Array(((page["moving"] as? [[String: Any]] ?? []) + (pages["notes-app"]?["moving"] as? [[String: Any]] ?? [])).prefix(2))
        var sess = ["chord-lab", "jump-game", "print-shop", "map-sketch"].compactMap { (pages[$0]?["sessions"] as? [[String: Any]])?.first }
        let long = "The brief waits on the printer's proofs; once they come back each colour is checked against the swatch card, and the cover printed again if the blue is off"
        if sess.count > 2 { sess[2]["text"] = long; sess[2]["verb"] = "Said" }
        let f = ISO8601DateFormatter()
        let titles = ["Launch checklist: landing, free plan, export", "The darkest trail brighter on the print", "Ready line on the map before the first trail",
                      "Safari and Firefox run the export", "Free plan: one map, with the print hook"]
        let done = (0..<14).map { i -> [String: Any] in
            ["id": "ppl-done-\(i)", "title": i < titles.count ? titles[i] : "Accepted piece of work \(i + 1)", "at": f.string(from: Date().addingTimeInterval(-Double(i + 1) * 86400 * 2)), "proven": 3, "total": 3]
        }
        page["moving"] = moving
        page["sessions"] = sess
        page["done"] = ["total": 14, "rows": done]
        page["counts"] = ["moving": moving.count, "ready": 0, "done": 14]
        d.projectPageData = ("recipe-box", page, "pplayout-busy")
        d.projectAsked = .distantFuture  // the hub's own page not asked again while this one is shown
        d.signature = ""
        d.update(d.current)
        let calls = d.projectCalls(hub.state!, "recipe-box")
        check("ppl_busy_shape", wait(4) { sess.count == 4 && moving.count == 2 && calls.count == 1 && sess.allSatisfy { d.rows["pp:session:\($0["key"] as? String ?? "")"] != nil }
              && d.rows["pp:done:ppl-done-0"] != nil && d.rows["pp:call:\(calls.first?.key ?? "-")"] != nil },
              "sessions \(sess.count) moving \(moving.count) calls \(calls.count)")
        settle(0.6)
        d.main.contentView.scroll(to: .zero)
        window.contentView?.layoutSubtreeIfNeeded()
        // Nothing overlaps: the main column's and the side column's parts one under the other, the columns side by side,
        // and in each session's row its name, its line, Chat and Open in terminal side by side inside the row.
        if let lc = column("pp:mainColumn") as? NSStackView, let rc = column("pp:sideColumn") as? NSStackView, let h = sessionsHead() {
            func stacked(_ s: NSStackView) -> [String] {
                let vs = s.arrangedSubviews.filter { !$0.isHidden && $0.frame.height > 0 }.map { inWindow($0) }
                return zip(vs, vs.dropFirst()).compactMap { a, b in a.minY >= b.maxY - 0.5 ? nil : "\(a) over \(b)" }
            }
            let bad = stacked(lc) + stacked(rc)
            check("ppl_busy_nothing_overlaps", bad.isEmpty && inWindow(lc).maxX <= inWindow(rc).minX, "\(bad) main \(inWindow(lc)) side \(inWindow(rc))")
            let doneHead = textFields(d.main).first { $0.stringValue == t("pp.doneHead") }
            check("ppl_busy_sessions_and_done_in_main_column", h.isDescendant(of: lc) && doneHead?.isDescendant(of: lc) == true
                  && sess.allSatisfy { x in d.rows["pp:session:\(x["key"] as? String ?? "")"].map { inWindow($0).maxX <= inWindow(rc).minX } ?? false }
                  && (d.rows["pp:work:\(moving.last?["id"] as? String ?? "-")"].map { inWindow($0).minY >= inWindow(h).maxY } ?? false),
                  "head \(inWindow(h)) side \(inWindow(rc))")
        } else { check("ppl_busy_nothing_overlaps", false, "columns \(column("pp:mainColumn") != nil) \(column("pp:sideColumn") != nil)") }
        var rowsBad: [String] = []
        for x in sess {
            let k = x["key"] as? String ?? ""
            guard let row = d.rows["pp:session:\(k)"], let r = row.subviews.compactMap({ $0 as? NSStackView }).first, let chat = d.rows["pp:schat:\(k)"], let term = d.rows["pp:sterm:\(k)"] else { rowsBad.append("\(k): missing"); continue }
            let parts = r.arrangedSubviews.filter { !($0 is Spring) && !$0.isHidden }.map { inWindow($0) }
            let apart = zip(parts, parts.dropFirst()).allSatisfy { a, b in a.maxX <= b.minX + 0.5 }
            let inside = parts.allSatisfy { inWindow(row).insetBy(dx: -0.5, dy: -0.5).contains($0) }
            // Its assistant and model under its name.
            let nameCol = r.arrangedSubviews.compactMap { $0 as? NSStackView }.first
            let names = nameCol.map { textFields($0).map(\.stringValue) } ?? []
            let under = names.count == 2 && names[0] == (x["name"] as? String ?? "") && names[1].hasPrefix(x["assistant"] as? String ?? "-")
                && nameCol.map { s in inWindow(s.arrangedSubviews[1]).maxY <= inWindow(s.arrangedSubviews[0]).minY + 0.5 } == true
            if !(apart && inside && under && inWindow(chat).maxX <= inWindow(term).minX) { rowsBad.append("\(k): apart \(apart) inside \(inside) under \(under) \(names)") }
        }
        check("ppl_busy_session_rows", rowsBad.isEmpty, rowsBad.joined(separator: "; "))
        // The long newest line ends in an ellipsis before Chat.
        let pk = sess.count > 2 ? sess[2]["key"] as? String ?? "" : ""
        let longLine = d.rows["pp:session:\(pk)"].flatMap { row in textFields(row).first { $0.stringValue.contains("printer's proofs") } }
        check("ppl_busy_long_line_cut", longLine.map { l in l.lineBreakMode == .byTruncatingTail && l.attributedStringValue.size().width > l.frame.width + 1
                  && inWindow(l).maxX <= (d.rows["pp:schat:\(pk)"].map { inWindow($0).minX } ?? 0) } ?? false,
              longLine.map { "w \(Int($0.frame.width)) of \(Int($0.attributedStringValue.size().width))" } ?? "no line")
        picture("A-busy-app.png")

        // Chat opens the session's chat beside the page; Open in terminal its tab on the board, back on the page.
        let ck = sess.first?["key"] as? String ?? "-"
        if let b = d.rows["pp:schat:\(ck)"] { b.press() }
        check("ppl_busy_chat_button", wait(5) { d.selectedSession == ck && d.panelTab == .chat && d.chat?.key == ck && d.detailFrame != nil && d.scope == "recipe-box" },
              "selected \(d.selectedSession ?? "-") chat \(d.chat?.key ?? "-")")
        _ = escKey()
        _ = wait(3) { d.selectedSession == nil }
        if let b = d.rows["pp:sterm:\(ck)"] { b.press() }
        check("ppl_busy_open_in_terminal_button", wait(6) { !self.board.deskShown && self.board.frontKey == ck && self.board.root.traceBack != nil }, "front \(board.frontKey ?? "-")")
        board.backToWork()
        check("ppl_busy_back_to_the_page", wait(4) { self.board.deskShown && d.scope == "recipe-box" })
        d.projectAsked = .distantPast
        d.show(project: nil)
    }
}
