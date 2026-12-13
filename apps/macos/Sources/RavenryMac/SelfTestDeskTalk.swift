// --screen desk: Talk (DeskTalk.swift, docs/TALK.md; scripts/talk-fixture.mjs),
// driven as the person would, on the real hub, its lead a stand-in that never
// calls a model (hub/tools/fake-talk-lead.mjs) scripted with the picture A's
// talk:
//
// - the Talk row at the foot of the projects column says the lead's model and
//   opens the page in place of the main column, the projects column kept;
// - the person's words go from the message box; each reply comes back as a
//   bubble under its model's name, Opus 5.5, then after the chip's switch to
//   Fable a divider and Fable 5.2 "read the whole talk first";
// - Came out of this: Decided "from Opus 5.5", Became work (notes-app, no
//   done-when yet, a piece of work in the hub), Still open; Who is on what
//   starts with the lead's model; pictures dark and light at the person's
//   window size, beside the picture A;
// - Keep talking about it puts the open item's words in the message box;
//   Save as a decision lands it in the ledger; End talk drops the thread and
//   lists the past talk's outcomes; Esc and All projects leave the page.

import AppKit

extension SelfTestBoard {
    func deskTalk(_ d: DeskView, _ hub: HubClient) {
        let page = d.talkPage
        d.show(project: nil)
        settle(0.4)
        // The row: the lead's model, before any talk.
        let row = d.rows["talk"]
        check("talk_row_says_lead_model", row != nil && findLabel(row ?? d.foot) { $0.hasPrefix("Opus") } && !findLabel(row ?? d.foot) { $0 == "later" }, row.map { textFields($0).map(\.stringValue).joined(separator: "|") } ?? "no row")
        if let r = row { click(r) }
        check("talk_opens_from_row", wait(3) { d.talkShown && !page.isHidden && d.main.isHidden && !d.nav.isHidden } && page.frame.minX >= d.nav.frame.maxX && d.rows["desk"]?.fill != "card" && d.rows["talk"]?.fill == "card" && findLabel(d.top) { $0 == t("nav.talk") },
              "shown \(d.talkShown) page \(page.frame) nav \(d.nav.frame)")
        check("talk_empty_state", findLabel(page) { $0 == t("talk.emptyIntro") } && page.buttons["end"] == nil && page.buttons["send"] != nil)
        // The head's title column: each line at its own width, the subtitle whole while the head has room, the chip inside
        // the head. A column tying both lines to one width cannot be laid out ("Talk" and its subtitle each held at its own
        // width): in some runs the subtitle was cut to "Mad..." (the packaged twin, 42 of 231 points), in the others "Talk"
        // was as wide as the subtitle; either one fails here, whatever order the passes came in.
        func headLines(_ name: String) {
            window.contentView?.layoutSubtreeIfNeeded()
            guard let title = page.rows["head:title"] as? NSTextField, let sub = page.rows["head:sub"] as? NSTextField, let head = page.rows["head"] else { check(name, false, "no head"); return }
            func w(_ f: NSTextField) -> CGFloat { f.alignmentRect(forFrame: f.frame).width }
            let chipEnd = page.rows["chip"].map { $0.convert($0.bounds, to: head).maxX } ?? .infinity
            check(name, w(sub) + 0.5 >= sub.intrinsicContentSize.width && abs(w(title) - title.intrinsicContentSize.width) < 0.5 && chipEnd <= head.bounds.width + 0.5,
                  "\(sub.stringValue) \(Int(w(sub)))/\(Int(sub.intrinsicContentSize.width)), \(title.stringValue) \(Int(w(title)))/\(Int(title.intrinsicContentSize.width)), chip end \(Int(chipEnd)) of \(Int(head.bounds.width))")
        }
        headLines("talk_head_whole_first_open")
        wellSweep(page, "talk")

        // The first message: a reply from Opus 5.5, its Decided item.
        let says = ["Next is checker step 6, Accept merges the proven commit. What should it do when main has changes in the way?",
                    "Good. And new work in its own worktree, on by default?",
                    "What breaks when two pieces of work touch the same files?"]
        func say(_ s: String) {
            page.field.stringValue = s
            if let b = page.buttons["send"] { pressDesk(b) }
        }
        func replies() -> [[String: Any]] { ((hub.state?.raw["talk"] as? [String: Any])?["talk"] as? [String: Any])?["messages"] as? [[String: Any]] ?? [] }
        func done(_ n: Int) -> Bool { let r = replies().filter { $0["kind"] as? String == "reply" }; return r.count >= n && !(r[n - 1]["partial"] as? Bool ?? true) }
        say(says[0])
        check("talk_say_posted", wait(3) { page.log.contains("said") })
        check("talk_reply_comes", wait(15) { done(1) }, "\(replies().last ?? [:])")
        settle(0.6)
        let r1 = replies().first { $0["kind"] as? String == "reply" }
        let r1id = r1?["id"] as? String ?? ""
        check("talk_bubbles_per_sender", wait(3) { page.rows["reply:\(r1id)"] != nil } && page.rows.keys.contains { $0.hasPrefix("you:") } && findLabel(page.thread) { $0 == "Opus 5.5" }, page.rows.keys.sorted().joined(separator: " "))
        check("talk_reply_bubble_in_its_model_colour", (page.rows["reply:\(r1id)"] as? TalkBox)?.rawRing != nil)
        check("talk_box_cleared_after_send", page.field.stringValue.isEmpty)
        check("talk_decided_item", wait(3) { page.rows["card:decided"] != nil && self.findLabel(page.side) { $0.hasPrefix("Accept is refused while the main tree") } && self.findLabel(page.side) { $0.hasPrefix("from Opus 5.5 at ") } })

        say(says[1])
        check("talk_second_reply", wait(15) { done(2) })
        // The chip: its menu has Claude Code's models; Fable picked, as the person would.
        let menu = page.modelMenu()
        let titles = menu.items.map { $0.title.trimmingCharacters(in: .whitespaces) }
        check("talk_chip_menu_models", ["Opus", "Fable", "Sonnet", "Haiku"].allSatisfy(titles.contains) && titles.contains("Claude Code") && menu.items.first { $0.state == .on }?.title.trimmingCharacters(in: .whitespaces) == "Opus", titles.joined(separator: "|"))
        if let fable = menu.items.first(where: { $0.title.trimmingCharacters(in: .whitespaces) == "Fable" }), let a = fable.target as? MenuAction { a.fire(nil) }
        check("talk_switch_divider", wait(5) { page.rows.keys.contains { $0.hasPrefix("switch:") } && self.findLabel(page.thread) { $0.hasPrefix(t("talk.youSwitchedTo")) } })
        say(says[2])
        check("talk_third_reply_fable", wait(15) { done(3) } && wait(3) { self.findLabel(page.thread) { $0 == "Fable 5.2" } && self.findLabel(page.thread) { $0 == "read the whole talk first" } })
        settle(0.6)
        check("talk_chip_says_model", findLabel(page) { $0 == "\(t("talk.chipTalkingWith")) Fable 5.2" } && findLabel(d.rows["talk"] ?? d.foot) { $0 == "Fable 5.2" }, textFields(page.rows["chip"] ?? page).map(\.stringValue).joined(separator: "|"))
        let wk = (hub.state?.raw["talk"] as? [String: Any])?["items"] as? [[String: Any]] ?? []
        let workId = (wk.first { $0["kind"] as? String == "work" }?["work"] as? [String: Any])?["id"] as? String
        check("talk_items_came_out", page.rows["card:decided"] != nil && page.rows["card:work"] != nil && page.rows["card:open"] != nil && findLabel(page.side) { $0 == "reel-maker" } && findLabel(page.side) { $0 == "New work starts in its own worktree" }
              && findLabel(page.side) { $0.hasPrefix("from Fable 5.2 at ") } && wk.count == 3, "\(wk.map { $0["kind"] as? String ?? "" })")
        check("talk_work_in_the_works_store", wait(8) { hub.state?.work(workId)?.raw["how"] as? String == "talk" && hub.state?.work(workId)?.total == 0 }, "\(hub.state?.work(workId)?.raw ?? [:])")
        check("talk_who_is_on_what", page.rows["who"] != nil && findLabel(page.rows["who"]!) { $0 == t("talk.talkingWithYou") } && findLabel(page.rows["who"]!) { $0 == "Fable 5.2" })
        check("talk_no_plan_meter", !findLabel(page) { $0.lowercased().contains("plan this week") })
        // The full model name everywhere, as in the picture A: the divider too, once Fable named itself.
        check("talk_divider_full_name", findLabel(page.thread) { $0.hasPrefix("\(t("talk.youSwitchedTo")) Fable 5.2") } && findLabel(d.rows["talk"] ?? d.foot) { $0 == "Fable 5.2" }, textFields(page.thread).map(\.stringValue).filter { $0.hasPrefix(t("talk.youSwitchedTo")) }.joined(separator: "|"))
        // Start it: the piece of work starts as New work starts one, in its own worktree (a new session there).
        let workItem = wk.first { $0["kind"] as? String == "work" }?["id"] as? String ?? ""
        check("talk_start_it_shown", page.buttons["start:\(workItem)"] != nil && findLabel(page.side) { $0 == t("talk.notStarted") })
        if let b = page.buttons["start:\(workItem)"] { pressDesk(b) }
        check("talk_start_it_posted", wait(10) { page.log.contains("item start done") }, page.log.suffix(3).joined(separator: " | "))
        check("talk_started_work_has_its_session", wait(15) { (hub.state?.work(workId)?.sessions.count ?? 0) >= 1 && hub.state?.work(workId)?.raw["fromTalk"] as? Bool == false }, "\(hub.state?.work(workId)?.sessions ?? [])")
        check("talk_started_work_shows_its_model", wait(10) { page.buttons["start:\(workItem)"] == nil && !self.findLabel(page.side) { $0 == t("talk.notStarted") } && self.findLabel(page.side) { $0.hasPrefix("Opus") || $0.contains("building") } },
              textFields(page.rows["card:work"] ?? page).map(\.stringValue).joined(separator: "|"))
        check("talk_started_work_in_who_is_on_what", wait(10) { page.rows["who"].map { self.findLabel($0) { $0.hasPrefix("reel-maker \u{00B7} ") } } ?? false },
              page.rows["who"].map { textFields($0).map(\.stringValue).joined(separator: "|") } ?? "no card")

        // The head in each order that once cut its subtitle: its words changed after the first layout ("Not tied to any work
        // yet" to "Made a piece of work"), the head built while the page was 0 wide (before its first layout), Talk left and
        // opened again, the window resized; then a head too narrow for it, the subtitle cut at the head's real end.
        check("talk_head_says_made_one", (page.rows["head:sub"] as? NSTextField)?.stringValue.hasPrefix(t("talk.madeOne")) ?? false, (page.rows["head:sub"] as? NSTextField)?.stringValue ?? "no head")
        headLines("talk_head_whole_after_its_words_changed")
        if let st = hub.state {
            page.frame.size.width = 0
            page.layoutSubtreeIfNeeded()
            page.update(st, force: true)
            page.layoutSubtreeIfNeeded()
            d.needsLayout = true
        }
        headLines("talk_head_whole_built_at_zero_width")
        d.show(project: nil)
        settle(0.3)
        d.showTalk()
        settle(0.3)
        headLines("talk_head_whole_reopened")
        if let sub = page.rows["head:sub"] as? NSTextField, let head = page.rows["head"], let end = page.buttons["end"], let chip = page.rows["chip"] {
            let full = page.frame.width
            // As wide as its subtitle less 60 points, End talk and the chip whole: the spring gone, the subtitle cut there.
            let need = head.convert(head.bounds, to: page).minX + sub.intrinsicContentSize.width + 18 * 3 + end.intrinsicContentSize.width + chip.fittingSize.width + 28
            page.frame.size.width = need - 60
            page.layoutSubtreeIfNeeded()
            let subEnd = sub.convert(sub.alignmentRect(forFrame: sub.bounds), to: head).maxX, endAt = end.convert(end.bounds, to: head).minX
            let chipEnd = chip.convert(chip.bounds, to: head).maxX
            check("talk_head_subtitle_cut_at_its_end", sub.alignmentRect(forFrame: sub.frame).width < sub.intrinsicContentSize.width - 30 && endAt - subEnd <= 36 + 3 && end.frame.width + 0.5 >= end.intrinsicContentSize.width && chipEnd <= head.bounds.width + 0.5,
                  "head \(Int(head.bounds.width)) subtitle \(Int(sub.alignmentRect(forFrame: sub.frame).width))/\(Int(sub.intrinsicContentSize.width)) to \(Int(subEnd)), End talk at \(Int(endAt)), chip end \(Int(chipEnd)) (page \(Int(full)))")
            d.needsLayout = true
            headLines("talk_head_whole_widened_again")
        }

        // Pictures at the person's window size, dark then light, beside the picture A.
        size(1800, 1079)
        settle(1.0)
        headLines("talk_head_subtitle_whole")
        deskShot("talk-A-dark.png")
        NSApp.appearance = NSAppearance(named: .aqua)
        settle(0.8)
        deskShot("talk-A-light.png")
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        settle(0.5)

        // Keep talking about it: the open item's words in the message box.
        let openId = wk.first { $0["kind"] as? String == "open" }?["id"] as? String ?? ""
        if let b = page.buttons["keep:\(openId)"] { pressDesk(b) }
        check("talk_keep_talking_fills_box", page.field.stringValue == (wk.first { $0["kind"] as? String == "open" }?["text"] as? String ?? "-") && window.firstResponder === page.field.currentEditor(), page.field.stringValue)
        page.field.stringValue = ""
        // Save as a decision.
        let decId = wk.first { $0["kind"] as? String == "decided" }?["id"] as? String ?? ""
        if let b = page.buttons["save:\(decId)"] { pressDesk(b) }
        check("talk_save_as_decision_posted", wait(5) { self.findLabel(page.side) { $0.hasSuffix(t("talk.savedAsDecision")) } })
        // Strike and bring back.
        if let b = page.buttons["strike:\(openId)"] { pressDesk(b) }
        check("talk_strike_posted", wait(5) { page.buttons["bringBack:\(openId)"] != nil })
        if let b = page.buttons["bringBack:\(openId)"] { pressDesk(b) }
        check("talk_bring_back_posted", wait(5) { page.buttons["strike:\(openId)"] != nil })

        // End talk: the thread goes, the items stay as a past talk's outcomes.
        if let b = page.buttons["end"] { pressDesk(b) }
        check("talk_end_posted", wait(5) { ((hub.state?.raw["talk"] as? [String: Any])?["open"] as? Bool) == false && page.buttons["end"] == nil })
        check("talk_past_outcomes_listed", wait(3) { page.rows.keys.contains { $0.hasPrefix("past:") } && self.findLabel(page.thread) { $0 == t("talk.pastTitle").uppercased() } })
        check("talk_past_work_names_its_project", page.rows.first { $0.key.hasPrefix("past:") }.map { findLabel($0.value) { $0 == "reel-maker" } } ?? false)
        check("talk_ended_no_came_out_heading", !findLabel(page.side) { $0 == t("talk.cameOut") || $0 == t("talk.cameOutSub") } && page.rows["who"] != nil)
        deskShot("talk-ended.png")

        // One new project, one group (2026-12-13: two pieces of work for one new project drew two strips under the reply and
        // two notes; Make the project on one left the other with its Make the project). Drawn from a pinned talk: two
        // waiting for one new project, then a talk from 0.1.147 with one made and one left waiting beside it.
        if let base = hub.state?.raw {
            let at = ISO8601DateFormatter().string(from: Date())
            let from: [String: Any] = ["reply": "m1", "model": "Opus 5.5", "family": "opus", "at": at]
            func pinTalk(_ items: [[String: Any]]) {
                var raw = base
                raw["talk"] = ["open": true, "lead": ["assistant": "claude", "model": "opus", "name": "Opus 5.5", "family": "opus"], "assistants": [], "projectsRoot": "~/Projects", "who": [], "past": [],
                               "talk": ["id": "tk-g", "startedAt": at, "replying": false, "messages": [["id": "u1", "kind": "you", "text": "Make it a new project.", "at": at, "pictures": []],
                                                                                                        ["id": "m1", "kind": "reply", "text": "Two pieces of work are written for Episode tutor.", "at": at, "model": ["name": "Opus 5.5", "family": "opus"]]]],
                               "items": items] as [String: Any]
                d.pinned = HubState(raw)
                settle(0.6)
            }
            func np(_ title: String, made: [String: Any]? = nil, joins: [String: Any]? = nil) -> [String: Any] {
                ["name": "Episode tutor", "title": title, "group": "tgA", "made": made ?? NSNull(), "into": NSNull(), "joins": joins ?? NSNull()]
            }
            pinTalk([["id": "tgA", "kind": "work", "text": "Check whether an app already builds lessons.", "at": at, "from": from, "struck": false, "work": NSNull(), "newProject": np("Competitors and feasibility")],
                     ["id": "tgB", "kind": "work", "text": "Variants of the hint, as pictures only.", "at": at, "from": from, "struck": false, "work": NSNull(), "newProject": np("Mockups of hint and lesson")]])
            let titleLabels = (0..<2).compactMap { page.rows["npTitle:tgA:\($0)"] as? NSTextField }
            let titles = titleLabels.map(\.stringValue)
            // Whole: the words need no more height than the line has at its own width.
            func fits(_ l: NSTextField) -> Bool { (l.cell?.cellSize(forBounds: NSRect(x: 0, y: 0, width: l.bounds.width, height: 10_000)).height ?? 0) <= l.bounds.height + 1 }
            let whole = titleLabels.count == 2 && titleLabels.allSatisfy(fits)
            check("talk_group_one_strip_under_the_reply", page.rows["np:reply:tgA"] != nil && page.rows["np:reply:tgB"] == nil && page.buttons["make:reply:tgA"] != nil && page.buttons["make:reply:tgB"] == nil,
                  page.rows.keys.filter { $0.hasPrefix("np") }.sorted().joined(separator: " "))
            check("talk_group_one_note_with_both_titles", page.rows["card:newProject"] != nil && page.buttons["make:note:tgA"] != nil && page.buttons["make:note:tgB"] == nil && titles == ["Competitors and feasibility", "Mockups of hint and lesson"]
                  && findLabel(page.side) { $0 == t("talk.npWorksN", ["n": "2"]) } && findLabel(page.side) { $0 == t("talk.npRecordedN", ["n": "2"]) } && page.buttons["edit:tgA"] == nil && whole,
                  "\(titles.joined(separator: "|")) \(titleLabels.map { "\(Int($0.bounds.width))/\(Int($0.intrinsicContentSize.width))" }) edit \(page.buttons["edit:tgA"] != nil) works \(findLabel(page.side) { $0 == t("talk.npWorksN", ["n": "2"]) })")
            deskShot("talk-group-waiting.png")
            let made: [String: Any] = ["project": "episode-tutor", "projectName": "episode-tutor", "name": "Episode tutor", "folder": "~/Projects/episode-tutor", "brief": "BRIEF.md", "at": at]
            pinTalk([["id": "tgA", "kind": "work", "text": "Check whether an app already builds lessons.", "at": at, "from": from, "struck": false, "project": "episode-tutor",
                      "work": ["id": "w-ept-a", "project": "episode-tutor", "projectName": "episode-tutor", "title": "Competitors and feasibility"], "newProject": np("Competitors and feasibility", made: made)],
                     ["id": "tgB", "kind": "work", "text": "Variants of the hint, as pictures only.", "at": at, "from": from, "struck": false, "work": NSNull(),
                      "newProject": np("Mockups of hint and lesson", joins: ["item": "tgA", "project": "episode-tutor", "projectName": "Episode tutor"])]])
            let done = (page.rows["npDone:strip:tgA"] as? NSTextField)?.stringValue ?? ""
            // The made line on the side whole at this window's width (it was cut, "The work is recor...").
            let sideDone = page.rows["npDone:note:tgA"] as? NSTextField
            check("talk_group_made_note_line_whole", sideDone.map { fits($0) && $0.bounds.width > 100 } ?? false,
                  sideDone.map { "\($0.stringValue) \(Int($0.bounds.width))x\(Int($0.bounds.height)) / \(Int($0.intrinsicContentSize.width))x\(Int($0.intrinsicContentSize.height))" } ?? "no line")
            check("talk_group_made_named_as_typed_on_the_side", findLabel(page.rows["card:work"] ?? page.side) { $0 == "Episode tutor" } && !findLabel(page.rows["card:work"] ?? page.side) { $0 == "episode-tutor" })
            check("talk_group_made_one_strip_with_the_one_left", page.rows["np:reply:tgA"] != nil && page.rows["np:reply:tgB"] == nil && !page.buttons.keys.contains { $0.hasPrefix("make:") } && page.buttons["npStart:reply:tgA"] != nil && page.buttons["npJoin:reply:tgB"] != nil
                  && done.hasPrefix("Episode tutor made in ~/Projects/episode-tutor") && page.rows["card:newProject"] == nil && page.buttons["npJoin:tgB"] != nil, "\(done) | \(page.buttons.keys.sorted().joined(separator: " "))")
            deskShot("talk-group-made-leftover.png")
            d.pinned = nil
            settle(0.5)
        }
        // Leaving: Esc, then the row again and All projects.
        // Esc lets go of the message box first (as every Desk field does), then leaves the page.
        _ = escKey()
        if d.talkShown { _ = escKey() }
        check("talk_esc_leaves", !d.talkShown && !d.main.isHidden && page.isHidden, d.log.suffix(3).joined(separator: " | "))
        if let r = d.rows["talk"] { click(r) }
        check("talk_row_again", wait(3) { d.talkShown })
        if let a = d.rows["desk"] { click(a) }
        check("talk_all_projects_leaves", wait(3) { !d.talkShown && d.rows["desk"]?.fill == "card" })
    }
}
