// --screen desk (SelfTestDesk.swift): what Ravenry typed into a session for the person, in its chat (hub/server/
// sentby.mjs; 2026-12-13: an answer to a plan's stop-and-ask showed as a "You" bubble holding the whole prompt and the
// plan's rules, "that looks like a init message").
//
// - chord-lab's chat (scripts/deskchat-fixture.mjs), as Ravenry typed before: a plan's start shows "Started the plan
//   “Low strings”", the answer to its stop-and-ask shows his answer alone; each with a small quiet "Sent by Ravenry"
//   under it and nothing of the rules in sight; pressed, the whole text it sent opens under the bubble (the rules
//   with it), pressed again it folds.
// - Live, on reel-maker (a stand-in that writes into its transcript what it gets, desk-fixture.mjs deskReact): a plan
//   at a gate put in its brief, its card answered on the Desk ("The second track"); the words typed into its session
//   are today's short ones, no rules; its chat shows "The second track" with the tag, the fold opens what was typed.

import AppKit

extension SelfTestBoard {
    /// chord-lab's chat, open in its panel: the plan's start and the answer Ravenry typed for him before today.
    func deskSentHistory(_ d: DeskView, _ c: DeskChat) {
        let ids = DeskChat.ids(c.items)
        let both = Array(zip(c.items, ids))
        let sentOf = { (it: [String: Any]) in it["sent"] as? [String: Any] }
        let start = both.last { sentOf($0.0)?["what"] as? String == "planStart" }
        let answer = both.last { sentOf($0.0)?["what"] as? String == "planAnswer" }
        check("sent_history_items", start?.0["text"] as? String == "Started the plan \u{201C}Low strings\u{201D}" && answer?.0["text"] as? String == "Right notes first, then speed"
              && (sentOf(answer?.0 ?? [:])?["full"] as? String ?? "").contains("Rules for running a plan:"),
              "\(start?.0["text"] ?? "none") | \(answer?.0["text"] ?? "none")")
        guard let sid = start?.1, let aid = answer?.1, let sb = c.bubbles[sid], let ab = c.bubbles[aid] else { check("sent_history_bubbles", false, "\(c.bubbles.keys.sorted().suffix(6))"); return }
        ab.scrollToVisible(ab.bounds)
        settle(0.4)
        check("sent_history_bubbles_say_what_he_did", findLabel(sb) { $0 == "Started the plan \u{201C}Low strings\u{201D}" } && findLabel(ab) { $0 == "Right notes first, then speed" }
              && !findLabel(c.view) { $0.contains("Rules for running a plan") || $0.contains("You stopped to ask") })
        let tagS = c.sentTags[sid], tagA = c.sentTags[aid]
        check("sent_history_tag_quiet", tagS?.window != nil && tagA?.window != nil && tagA?.title == t("desk.chatSentBy") && tagA?.titleColor == "tx3"
              && (tagA.map { $0.frame.height } ?? 99) < 22 && c.sentFull[aid] == nil, "\(tagA?.title ?? "none") \(tagA?.frame ?? .zero)")
        deskShot("desk-13-sent-history.png")
        if let b = tagA { pressDesk(b) }
        let opened = wait(3) { c.sentFull[aid]?.window != nil }
        settle(0.3)
        let fv = c.sentFull[aid]
        check("sent_history_fold_opens_the_whole_text", opened && fv.map { findLabel($0) { $0.hasPrefix("You stopped to ask at step 1 of \"Low strings\"") && $0.contains("Rules for running a plan:") } } == true
              && c.log.suffix(4).contains("sent open \(aid)"), c.log.suffix(3).joined(separator: " | "))
        if let fv { fv.scrollToVisible(fv.bounds) }
        settle(0.3)
        deskShot("desk-13-sent-history-open.png")
        if let b = c.sentTags[aid] { pressDesk(b) }
        check("sent_history_fold_closes", wait(3) { c.sentFull[aid] == nil && c.log.suffix(4).contains("sent folded \(aid)") }, "\(c.sentFull[aid] != nil) \(c.log.suffix(3).joined(separator: " | "))")
        c.view.toFoot()
        settle(0.3)
    }

    /// reel-maker: a plan at a gate in its brief, the gate answered on its Desk card, the words its session got, its chat.
    func deskSentBy(_ d: DeskView, _ hub: HubClient, _ reel: String) {
        d.show(project: nil)
        d.select(session: nil)
        settle(0.3)
        let home = ProcessInfo.processInfo.environment["RAVENRY_MAC_HUB_HOME"] ?? ""
        let brief = home + "/Projects/reel-maker/BRIEF.md"
        let f = DateFormatter(); f.locale = Locale(identifier: "en_GB"); f.dateFormat = "yyyy-MM-dd HH:mm"
        let started = f.string(from: Date().addingTimeInterval(-3600))
        let hm = String(started.suffix(5))
        let plan = ["", "## Plan", "### Cut the demo reel", "Runs on its own. Started: \(started). Not in the plan: stop and ask.", "Goal: \"A one-minute demo reel with music\"", "",
                    "- [x] Do: Cut the three clips", "  - Proof: 3 clips, 52 s in all (\(hm))",
                    "- [?] Gate: Which track should the music go on?", "  - Choices: The second track | Keep it on the first",
                    "  - Question: The music covers the voice on the first track. Move it to the second?",
                    "- [ ] Do: Export the reel", "", "Log:", "- \(hm) Started from your words, after you checked the steps", ""].joined(separator: "\n")
        let had = (try? String(contentsOfFile: brief, encoding: .utf8)) ?? ""
        check("sent_live_brief_written", !had.isEmpty && (try? (had + plan).write(toFile: brief, atomically: true, encoding: .utf8)) != nil, brief)
        let work = { hub.state?.works.first { $0.project == "reel-maker" && $0.title == "Cut the demo reel" } }
        check("sent_live_gate_on_the_desk", wait(15) { work()?.gate != nil && d.buttons["gate:\(work()?.id ?? "-"):0"]?.window != nil }, "\(work()?.raw["gate"] ?? "no gate")")
        guard let w = work(), let b = d.buttons["gate:\(w.id):0"] else { return }
        let n0 = c0(d, reel)
        pressDesk(b)
        check("sent_live_gate_answered", wait(10) { work()?.gate == nil }, d.log.suffix(3).joined(separator: " | "))
        let md = (try? String(contentsOfFile: brief, encoding: .utf8)) ?? ""
        check("sent_live_answer_in_brief", md.contains("- [x] Gate: Which track should the music go on?") && md.contains("you chose \"The second track\""), String(md.suffix(400)))
        d.openChat(reel)
        guard let c = d.chat, c.key == reel else { check("sent_live_chat_opens", false, d.log.suffix(2).joined(separator: " | ")); return }
        let mine = { () -> (it: [String: Any], id: String)? in
            let ids = DeskChat.ids(c.items)
            return Array(zip(c.items, ids)).last { ($0.0["sent"] as? [String: Any])?["what"] as? String == "planAnswer" }.map { ($0.0, $0.1) }
        }
        check("sent_live_answer_in_its_chat", wait(15) { mine() != nil && c.items.count > n0 }, "\(c.items.count) items, last \(String(describing: c.items.last?["text"]).prefix(80))")
        guard let m = mine() else { return }
        let full = (m.it["sent"] as? [String: Any])?["full"] as? String ?? ""
        check("sent_live_words_short_no_rules", m.it["text"] as? String == "The second track"
              && full == "At the gate at step 2 of \"Cut the demo reel\", my answer: \"The second track\". Carry on with the plan.", full)
        settle(0.5)
        let bub = c.bubbles[m.id]
        check("sent_live_bubble_his_answer", bub.map { findLabel($0) { $0 == "The second track" } } == true && c.sentTags[m.id]?.window != nil
              && !findLabel(c.view) { $0.hasPrefix("At the gate at step") })
        deskShot("desk-13-sent-gate-answer.png")
        if let tag = c.sentTags[m.id] { pressDesk(tag) }
        check("sent_live_fold_opens", wait(3) { c.sentFull[m.id].map { findLabel($0) { $0 == full } } == true })
        settle(0.3)
        c.view.toFoot()
        settle(0.3)
        deskShot("desk-13-sent-gate-answer-open.png")
        if let tag = c.sentTags[m.id] { pressDesk(tag) }
        _ = wait(3) { c.sentFull[m.id] == nil }
        d.select(session: nil)
        settle(0.3)
    }

    /// How many items reel-maker's chat holds now (0 when it was never opened).
    private func c0(_ d: DeskView, _ key: String) -> Int { d.chat?.key == key ? d.chat?.items.count ?? 0 : 0 }
}
