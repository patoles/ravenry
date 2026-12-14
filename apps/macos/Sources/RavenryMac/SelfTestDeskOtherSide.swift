// --screen chatfast (SelfTestChatFast.swift): a session's panel left on the other side of its Chat switch stays
// current (2026-12-14: "When staying on the plan/last replay tab of a project it doesnt get refreshed until we toggle
// the chat tab"). Each side is reached as he reaches it (its chat opened, the other side pressed), on the Desk and on
// its project's page; what it shows is changed under it through the board (its transcript, its terminal's busy line,
// its plan in the brief), and the panel shows the new words with no press on Chat:
//
// - Last reply (reel-maker, back to you): a new reply written to its transcript is in the panel.
// - Working (chord-lab at work): its terminal's busy line changed is its Now line. On its project's page, chord-lab
//   as only the page lists it (the Desk's row taken out of each state): the panel draws the page's row.
// - A piece of work's Details (a worker inside it, Details pressed from its chat): a step of its plan ticked with its
//   Proof in the brief shows that Proof under Proof. On the project's page, the work as one accepted yesterday, which
//   the Desk no longer lists while its worker goes on (each state says so): the panel draws it all the same.
//
// The work the Desk does not list was the one left stale: the panel was built again only when what the Desk lists
// changed, so a change to it alone showed after a press on Chat and back (Desk.swift panelSubject).

import AppKit

extension SelfTestBoard {
    /// `said`, `end`: reel-maker's transcript written as Claude Code writes it. `fake`: the board's fake terminal state
    /// (its screens and prompt boxes by surface).
    func deskOtherSideFresh(_ d: DeskView, _ hub: HubClient, reel: String, chord: String, fake: String?,
                            said: (String) -> Void, end: () -> Void) {
        func panelDoc(_ v: NSView?) -> String {
            guard let v else { return "" }
            if let doc = v as? DocView { return doc.text.string }
            return v.subviews.map { panelDoc($0) }.joined(separator: "\n")
        }
        func shownIn(_ words: String) -> Bool { d.detail.map { self.findLabel($0) { $0.contains(words) } || panelDoc($0).contains(words) } == true }
        let chatPresses = { d.log.filter { $0 == "tab chat" || ($0.hasPrefix("chat ") && !$0.hasPrefix("chat wrote")) || $0.hasPrefix("work chat ") }.count }
        let tab = { d.panelTab == .chat ? "chat" : "other" }
        // As the app runs for him: the calls he looked at fold among the seen ones (sidetest.mjs turns it off).
        let seenWas = DeskView.seenOff
        DeskView.seenOff = false
        defer { DeskView.seenOff = seenWas; hub.testPatch = nil }
        /// Its chat opened (on its project's page when `page`), then the other side pressed, as he does.
        func otherSide(_ key: String, page: String?) {
            d.select(session: nil)
            d.show(project: page)
            settle(0.4)
            d.openChat(key)
            _ = wait(8) { d.chat?.key == key && d.chat?.loaded == true }
            settle(0.3)
            d.rows["tabOther"]?.press()
            settle(0.4)
        }
        /// The hub's own rows as it sent them, before the self-test's change to each state.
        var sent: [String: Any] = [:]
        func patch(_ f: @escaping ([String: Any]) -> [String: Any]) { hub.testPatch = { r in sent = r; return f(r) } }
        func sentRow(_ key: String) -> [String: Any]? { ((sent["desk"] as? [String: Any])?["sessions"] as? [[String: Any]])?.first { $0["key"] as? String == key } }

        // ---- Last reply: reel-maker back to you, a new reply under its panel.
        let row = { hub.state?.deskSession(reel) }
        for (n, page) in [(1, nil), (2, row()?.project)] as [(Int, String?)] {
            let place = page == nil ? "desk" : "page"
            otherSide(reel, page: page)
            let onReply = wait(10) { d.panelTab == .other && d.selectedSession == reel && row()?.group == "back" && row()?.reply != nil && d.detailReply != nil }
            check("desk_other_side_reply_open_\(place)", onReply, "tab \(tab()) group \(row()?.group ?? "-") reply \(row()?.reply != nil) well \(d.detailReply != nil) \(d.log.suffix(3).joined(separator: " | "))")
            let presses = chatPresses()
            let fresh = "The outro is \(n + 1) seconds shorter now, and the logo holds for one beat."
            said(fresh)
            end()
            // In its row as the hub reads it (its reply, or its Now line when the board takes the write as a turn).
            let hubHas = wait(12) { row().map { "\($0.raw)".contains(fresh) } == true }
            let shown = wait(5) { shownIn(fresh) }
            check("desk_other_side_reply_fresh_\(place)", hubHas && shown && d.panelTab == .other && chatPresses() == presses,
                  "hub \(hubHas) panel \(shown): \(panelDoc(d.detail).prefix(80).debugDescription) tab \(tab()) presses \(chatPresses() - presses)")
            deskShot("chatfast-mac-other-side-reply-\(place).png")
        }

        // ---- Working: chord-lab at work, its terminal's busy line changed under its panel.
        let crow = { hub.state?.deskSession(chord) }
        guard let sf = crow()?.surfaceId, let chordProject = crow()?.project else { check("desk_other_side_working_found", false, "no row for \(chord)"); return }
        for (n, onPage) in [(1, false), (2, true)] {
            let place = onPage ? "page" : "desk"
            // On the page: the session as only its page lists it, the Desk's row taken out of each state.
            if onPage { patch { r in
                var r = r
                if var dk = r["desk"] as? [String: Any], let ss = dk["sessions"] as? [[String: Any]] { dk["sessions"] = ss.filter { $0["key"] as? String != chord }; r["desk"] = dk }
                return r
            } }
            let hubRow = { onPage ? sentRow(chord) : crow()?.raw }
            let hubNowOf = { hubRow()?["now"] as? String ?? "" }
            let unlisted = !onPage || wait(10) { crow() == nil && sentRow(chord) != nil }
            otherSide(chord, page: onPage ? chordProject : nil)
            let onWorking = unlisted && wait(8) { d.panelTab == .other && d.selectedSession == chord && hubRow()?["group"] as? String == "moving" && d.detail != nil && (!onPage || d.pageSession(chord) != nil) }
            check("desk_other_side_working_open_\(place)", onWorking, "unlisted \(unlisted) tab \(tab()) group \(hubRow()?["group"] ?? "-") now \(hubNowOf())")
            let presses = chatPresses()
            let nowWas = hubNowOf()
            let nowNew = n == 1 ? "Tuning the detector for open strings" : "Tuning the detector for barre chords"
            // Its busy line, in its prompt box's body (the fake terminal draws the screen from it) and its screen.
            var changed = false
            if let fake, !nowWas.isEmpty, let data = FileManager.default.contents(atPath: fake),
               var s = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                if var prompts = s["prompts"] as? [String: Any], var pr = prompts[sf] as? [String: Any], let body = pr["body"] as? String, body.contains(nowWas) {
                    pr["body"] = body.replacingOccurrences(of: nowWas, with: nowNew); prompts[sf] = pr; s["prompts"] = prompts; changed = true
                }
                if var screens = s["screens"] as? [String: Any], let screen = screens[sf] as? String, screen.contains(nowWas) {
                    screens[sf] = screen.replacingOccurrences(of: nowWas, with: nowNew); s["screens"] = screens; changed = true
                }
                changed = changed && (try? JSONSerialization.data(withJSONObject: s)).map { FileManager.default.createFile(atPath: fake, contents: $0) } == true
            }
            let hubNow = changed && wait(12) { hubNowOf() == nowNew }
            let shown = wait(6) { shownIn(nowNew) }
            check("desk_other_side_working_fresh_\(place)", hubNow && shown && d.panelTab == .other && chatPresses() == presses,
                  "changed \(changed) hub \(hubNow) (\(hubNowOf())) panel \(shown) tab \(tab()) presses \(chatPresses() - presses)")
            deskShot("chatfast-mac-other-side-working-\(place).png")
            hub.testPatch = nil
        }

        // ---- A piece of work's Details: from its worker's chat, Details pressed; a step of its plan ticked in the brief.
        for (n, onPage) in [(1, false), (2, true)] {
            let place = onPage ? "page" : "desk"
            // A worker whose piece of work has a done-when check still open (the first run's may be all proven now).
            let st = hub.state
            let worker = st?.deskSessions.first { x in !x.program && st.flatMap { d.detailsWork($0, x) }.map { w in w.checks.contains { $0["state"] as? String == "open" } } == true }
            guard let x = worker, let st, let w = d.detailsWork(st, x), let folder = st.project(w.project)?.folder else {
                check("desk_other_side_work_found_\(place)", false, st?.deskSessions.map { "\($0.key):\($0.inWork)" }.joined(separator: " ") ?? "no state")
                break
            }
            // On the page: the work as one accepted yesterday, its worker going on; the Desk lists it no more.
            if onPage {
                let yesterday = ISO8601DateFormatter().string(from: Date().addingTimeInterval(-86400))
                patch { r in
                    var r = r
                    r["works"] = (r["works"] as? [[String: Any]] ?? []).map { o in
                        guard o["id"] as? String == w.id else { return o }
                        var o = o; o["state"] = "accepted"; o["accepted"] = ["at": yesterday, "by": "person"]; return o
                    }
                    return r
                }
            }
            let unlisted = !onPage || wait(10) { hub.state?.work(w.id)?.state == "accepted" }
            otherSide(x.key, page: onPage ? w.project : nil)
            let onDetails = unlisted && wait(5) { d.selected == w.id && d.selectedSession == nil && d.detail != nil && d.rows["tabChat"] != nil }
            check("desk_other_side_work_details_open_\(place)", onDetails, "unlisted \(unlisted) \(d.selected ?? "-") for \(w.id) \(d.log.suffix(3).joined(separator: " | "))")
            let presses = chatPresses()
            // Its first done-when check still open, ticked with its Proof, as its worker writes it.
            let brief = (folder as NSString).appendingPathComponent("BRIEF.md")
            let proof = "\(30 + n) tests pass before and after, run \(n) of the fresh panel check"
            var ticked = false
            if var lines = (try? String(contentsOfFile: brief, encoding: .utf8))?.components(separatedBy: "\n"),
               let h = lines.firstIndex(of: "### \(w.title)"),
               let i = lines[(h + 1)...].prefix(while: { !$0.hasPrefix("### ") }).firstIndex(where: { $0.hasPrefix("- [ ] Done when: ") }) {
                let f = DateFormatter(); f.dateFormat = "HH:mm"
                lines[i] = lines[i].replacingOccurrences(of: "- [ ] ", with: "- [x] ")
                lines.insert("  - Proof: \(proof) (\(f.string(from: Date())))", at: i + 1)
                ticked = (try? lines.joined(separator: "\n").write(toFile: brief, atomically: true, encoding: .utf8)) != nil
            }
            let hubProof = ticked && wait(12) { hub.state?.work(w.id)?.checks.contains { c in (c["proofs"] as? [[String: Any]] ?? []).contains { ($0["text"] as? String ?? "").contains(proof) } } == true }
            let shown = wait(6) { shownIn(proof) }
            check("desk_other_side_work_plan_fresh_\(place)", hubProof && shown && d.selected == w.id && chatPresses() == presses,
                  "ticked \(ticked) hub \(hubProof) panel \(shown) selected \(d.selected ?? "-") presses \(chatPresses() - presses)")
            deskShot("chatfast-mac-other-side-plan-\(place).png")
            hub.testPatch = nil
        }
        d.select(work: nil)
        d.show(project: nil)
        settle(0.3)
    }
}
