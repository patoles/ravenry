// --screen home, Ideas (docs/NAVIGATION.md step 4, DeskIdeas.swift): the
// Desk's own Ideas under its sidebar, on the home screen's board with its
// idea (demo-tidepool) and Talk's lead stand-in (talk-fixture.mjs), whose
// second and third answers mark a piece of work in reel-maker and a question
// still open. Each control pressed as the person would, what the hub then
// holds read back.

import AppKit

extension SelfTestBoard {
    /// The hub's answer to a GET, waited for on the main loop.
    func ideasGet(_ path: String) -> [String: Any]? {
        var out: [String: Any]?
        var done = false
        board.hub.get(path) { code, j in out = code == 200 ? j : nil; done = true }
        _ = wait(10) { done }
        return out
    }
    /// A POST and its answer, waited for on the main loop.
    @discardableResult
    func ideasPost(_ path: String, _ body: [String: Any], timeout: Double = 15) -> (Int, [String: Any]) {
        var out: (Int, [String: Any]) = (0, [:])
        var done = false
        board.hub.post(path, body) { code, j in out = (code, j); done = true }
        _ = wait(timeout) { done }
        return out
    }

    func homeIdeas(_ d: DeskView, _ hub: HubClient) {
        let b = board
        d.show(project: nil)
        _ = wait(3) { b.deskShown && d.page == nil }
        // What Talk found: the lead's answers mark a piece of work in reel-maker, then a question still open.
        func talkItems() -> [[String: Any]] { ((ideasGet("/api/talk")?["talk"] as? [String: Any])?["items"] as? [[String: Any]]) ?? [] }
        for (i, text) in [TalkFixture.says[1], TalkFixture.says[2]].enumerated() {
            let want = i == 0 ? "work" : "open"
            if !talkItems().contains(where: { $0["kind"] as? String == want }) {
                _ = wait(30) { ((hub.state?.raw["talk"] as? [String: Any])?["talk"] as? [String: Any])?["replying"] as? Bool != true }
                ideasPost("/api/talk/say", ["text": text])
                _ = wait(30) { talkItems().contains { $0["kind"] as? String == want } }
            }
        }
        let items = talkItems()
        let work = items.first { $0["kind"] as? String == "work" }, open = items.first { $0["kind"] as? String == "open" }
        check("ideas_talk_found_work_and_open", work != nil && open != nil, items.map { "\($0["kind"] ?? "")" }.joined(separator: ","))
        let wid = work?["id"] as? String ?? "-", oid = open?["id"] as? String ?? "-"

        // Open from the sidebar: drawn by the Desk (never a page file), its row lit, the top bar says Ideas.
        if let r = d.rows["page:ideas"] { click(r) }
        let opened = wait(8) { d.page == "ideas" && d.deskPages.ideas != nil && d.deskPages.views["ideas:item:\(wid)"] != nil }
        settle(0.6)
        check("ideas_opens_from_sidebar", opened && d.pageView == nil && b.deskFiles.superview == nil && !d.main.isHidden && d.rows["page:ideas"]?.fill == "card"
              && findLabel(d.top) { $0 == t("ideas.title") } && findLabel(d.main) { $0 == t("ideas.title") }, "page \(d.page ?? "-") data \(d.deskPages.ideas != nil) view \(d.pageView.map { "\(type(of: $0))" } ?? "none")")
        // The sidebar's count: what Talk found, in Talk's purple.
        let n = DeskView.fromTalkCount(hub.state!)
        check("ideas_sidebar_from_talk", n >= 2 && findLabel(d.rows["page:ideas"]!) { $0 == t("nav.fromTalk", ["n": "\(n)"]) }, "\(n)")
        // From Talk: both cards, each with its reply link and its buttons, the piece of work's Make it work first.
        check("ideas_from_talk_cards", d.deskPages.views["ideas:item:\(oid)"] != nil && d.buttons["ideas:reply:\(wid)"] != nil && d.buttons["ideas:make:\(wid)"]?.kind == .primary
              && d.buttons["ideas:talk:\(oid)"]?.kind == .primary && d.buttons["ideas:park:\(oid)"] != nil && findLabel(d.main) { $0 == t("ideas.fromTalk") })
        let ideaId = "demo-tidepool"
        check("ideas_your_ideas_card", d.rows["ideas:idea:\(ideaId)"] != nil && d.buttons["ideas:talkIdea:\(ideaId)"] != nil && d.buttons["ideas:makeIdea:\(ideaId)"] != nil
              && findLabel(d.rows["ideas:idea:\(ideaId)"]!) { $0 == t("ideas.step.idea") } && findLabel(d.main) { $0 == t("ideas.yourIdeas") })
        homeShot("ideas-mac.png")

        // The reply link: Talk, that reply brought into sight.
        if let l = d.buttons["ideas:reply:\(wid)"] { pressDesk(l) }
        check("ideas_reply_opens_talk", wait(3) { d.talkShown } && wait(2) { d.talkPage.log.contains { $0.hasPrefix("reveal") } }, d.talkPage.log.suffix(2).joined(separator: " | "))
        d.showPage("ideas")
        _ = wait(4) { d.buttons["ideas:talk:\(oid)"] != nil }
        // Talk it through, an open question: Talk's box holds its words.
        if let t0 = d.buttons["ideas:talk:\(oid)"] { pressDesk(t0) }
        check("ideas_talk_through_item", wait(3) { d.talkShown && d.talkPage.field.stringValue == (open?["text"] as? String ?? "-") }, d.talkPage.field.stringValue)
        d.talkPage.field.stringValue = ""
        d.showPage("ideas")
        _ = wait(4) { d.buttons["ideas:talkIdea:\(ideaId)"] != nil }
        // Talk it through, an idea: taken into Talk (counted on the idea, its strip says Talk), Talk's box with its name.
        if let t1 = d.buttons["ideas:talkIdea:\(ideaId)"] { pressDesk(t1) }
        check("ideas_talk_through_idea", wait(5) { d.talkShown && d.talkPage.field.stringValue.contains("A tide pool you look after") }
              && wait(5) { ((self.ideasGet("/api/ideas")?["ideas"] as? [[String: Any]])?.first { $0["id"] as? String == ideaId }?["talks"] as? NSNumber)?.intValue ?? 0 >= 1 }, d.talkPage.field.stringValue)
        d.talkPage.field.stringValue = ""
        d.showPage("ideas")
        let stepTalk = wait(6) { d.rows["ideas:idea:\(ideaId)"].map { r in self.textFields(r).contains { $0.stringValue == t("ideas.step.talk") && $0.textColor != Design.color("tx3") } } ?? false }
        check("ideas_strip_says_talk", stepTalk)

        // A card's press opens the idea's own page (its thread, its rounds) in the Desk's main area, "‹ Ideas" at its head;
        // back is Ideas again.
        if let r = d.rows["ideas:idea:\(ideaId)"] { (r as? DeskPress)?.press() }
        let framed = wait(6) { b.deskFrame && b.root.middle === b.idea && b.sidebar.isHidden && !d.nav.isHidden }
        check("ideas_card_opens_its_page_inside_the_desk", framed && (b.root.traceBack as? TraceBackBar)?.back.title == "‹  " + t("ideas.title"), "framed \(b.deskFrame) middle \(b.root.middle.map { "\(type(of: $0))" } ?? "none") head \((b.root.traceBack as? TraceBackBar)?.back.title ?? "none")")
        homeShot("ideas-mac-idea-page.png")
        b.idea.openIdeas?()
        check("ideas_idea_page_back_to_ideas", wait(4) { b.deskShown && !b.deskFrame && d.page == "ideas" && d.sideKey == "page:ideas" }, "\(d.sideKey) framed \(b.deskFrame)")

        // Park, an open question: off From Talk, kept in Talk's record.
        if let p = d.buttons["ideas:park:\(oid)"] { pressDesk(p) }
        check("ideas_park", wait(8) { d.deskPages.views["ideas:item:\(oid)"] == nil && ((d.deskPages.ideas?["fromTalk"] as? [[String: Any]]) ?? []).allSatisfy { $0["id"] as? String != oid } }
              && talkItems().contains { $0["id"] as? String == oid && $0["parked"] as? Bool == true })

        // New idea: its name, its line, its project; added, and in Your ideas.
        if let nb = d.buttons["ideas:new"] { pressDesk(nb) }
        _ = wait(3) { d.fields["ideas:name"] != nil }
        d.deskPages.texts["ideas:name"] = "Tide tables on the lock screen"
        d.deskPages.texts["ideas:pitch"] = "The next low tide, at a glance."
        d.deskPages.newProject = "reel-maker"
        if let a = d.buttons["ideas:add"] { pressDesk(a) }
        let added = wait(8) { ((d.deskPages.ideas?["ideas"] as? [[String: Any]]) ?? []).contains { $0["name"] as? String == "Tide tables on the lock screen" && $0["project"] as? String == "reel-maker" } }
        check("ideas_new_idea", added && d.deskPages.ideasForm == nil)
        let newId = ((d.deskPages.ideas?["ideas"] as? [[String: Any]]) ?? []).first { $0["name"] as? String == "Tide tables on the lock screen" }?["id"] as? String ?? "-"

        // Brainstorm from a seed: its box under the head, Cancel closes it.
        if let bb = d.buttons["ideas:brainstorm"] { pressDesk(bb) }
        check("ideas_brainstorm_box", wait(3) { d.fields["ideas:seed"] != nil && d.buttons["ideas:seedGo"] != nil })
        if let c = d.buttons["ideas:seedCancel"] { pressDesk(c) }
        _ = wait(3) { d.deskPages.ideasForm == nil }

        // Move to Parked (the old lanes, from the card's menu): folded under Parked; opened, Bring it back.
        d.setIdea(newId, ["stage": "park"], said: nil)
        check("ideas_parked_fold", wait(8) { d.rows["ideas:parked"] != nil && d.rows["ideas:idea:\(newId)"] == nil })
        (d.rows["ideas:parked"] as? DeskPress)?.press()
        if let ub = (wait(3) { d.buttons["ideas:unpark:\(newId)"] != nil } ? d.buttons["ideas:unpark:\(newId)"] : nil) { pressDesk(ub) }
        check("ideas_bring_back_from_parked", wait(8) { d.rows["ideas:idea:\(newId)"] != nil })
        // The card's menu has what the old board had: Open, Move to its lanes, its project, Archive.
        let menu = d.ideaMenu(((d.deskPages.ideas?["ideas"] as? [[String: Any]]) ?? []).first { $0["id"] as? String == newId } ?? [:])
        let titles = menu.items.map(\.title)
        check("ideas_card_menu", [t("ideas.open"), t("ideas.moveTo"), t("ideas.forProject"), t("ideas.archive")].allSatisfy { titles.contains($0) }
              && menu.items.first { $0.title == t("ideas.moveTo") }?.submenu?.items.count == 4, titles.joined(separator: "|"))

        // Make it work, an idea with its project: a piece of work in reel-maker, started; it leaves Your ideas for Became work.
        if let m = d.buttons["ideas:makeIdea:\(newId)"] { pressDesk(m) }
        let became = wait(20) { ((d.deskPages.ideas?["became"] as? [[String: Any]]) ?? []).contains { $0["idea"] as? String == newId } }
        let bw = ((d.deskPages.ideas?["became"] as? [[String: Any]]) ?? []).first { $0["idea"] as? String == newId }
        let workId = bw?["work"] as? String ?? "-"
        check("ideas_make_it_work_idea", became && d.rows["ideas:idea:\(newId)"] == nil && wait(6) { d.rows["ideas:became:\(workId)"] != nil } && hub.state?.work(workId)?.project == "reel-maker",
              "became \(bw.map { "\($0["work"] ?? "")/\($0["words"] ?? "")" } ?? "none") log \(d.log.suffix(3))")
        // Make it work, the piece of work Talk made: started; Became work, never From Talk again.
        if let m = d.buttons["ideas:make:\(wid)"] { pressDesk(m) }
        check("ideas_make_it_work_talk_work", wait(20) { d.deskPages.views["ideas:item:\(wid)"] == nil && ((d.deskPages.ideas?["became"] as? [[String: Any]]) ?? []).contains { $0["item"] as? String == wid } },
              "\(d.log.suffix(3)) \(talkItems().first { $0["id"] as? String == wid }?["work"] ?? "-")")
        settle(0.6)
        homeShot("ideas-mac-became.png")
        // A Became work row opens its piece of work on the Desk.
        if let r = d.rows["ideas:became:\(workId)"] { (r as? DeskPress)?.press() }
        check("ideas_became_opens_its_work", wait(4) { d.page == nil && d.selected == workId && d.detailFrame != nil }, "selected \(d.selected ?? "-")")
        _ = escKey()

        // Archive from the card's menu, Undo in the band at the page's head brings it back.
        d.showPage("ideas")
        _ = wait(4) { d.rows["ideas:idea:\(ideaId)"] != nil }
        if let i = d.ideaMenu(((d.deskPages.ideas?["ideas"] as? [[String: Any]]) ?? []).first { $0["id"] as? String == ideaId } ?? [:]).items.firstIndex(where: { $0.title == t("ideas.archive") }) {
            d.ideaMenu(((d.deskPages.ideas?["ideas"] as? [[String: Any]]) ?? []).first { $0["id"] as? String == ideaId } ?? [:]).performActionForItem(at: i)
        }
        let gone = wait(8) { d.rows["ideas:idea:\(ideaId)"] == nil && ((self.ideasGet("/api/ideas")?["ideas"] as? [[String: Any]]) ?? []).allSatisfy { $0["id"] as? String != ideaId } }
        // The band at the page's head, with Undo: drawn with the Desk's next build.
        let key = "view:\(ObjectIdentifier(d).hashValue)"
        _ = wait(4) { Notices.shared.bands[key] != nil }
        d.signature = ""; d.update(hub.state)
        let isUndo = { (kv: (key: String, value: RButton)) in kv.key.hasPrefix("notice:band:") && (kv.value.title.contains(t("notice.undo")) || kv.value is UndoButton) }
        let band = wait(4) { d.buttons.contains { isUndo($0) } }
        if let (_, u) = d.buttons.first(where: { isUndo($0) }) { pressDesk(u) }
        check("ideas_archive_undo", gone && band && wait(8) { d.rows["ideas:idea:\(ideaId)"] != nil }, "gone \(gone) band \(band) bands \(Notices.shared.bands.keys.sorted()) buttons \(d.buttons.filter { $0.key.hasPrefix("notice:") }.map { "\($0.key)=\($0.value.title)" }) log \(d.log.suffix(2))")
        d.show(project: nil)
    }
}

/// Talk's lead stand-in's script (apps/macos/scripts/talk-fixture.mjs TALK_SAYS): what the person says to it.
enum TalkFixture {
    static let says = [
        "Next is checker step 6, Accept merges the proven commit. What should it do when main has changes in the way?",
        "Good. And new work in its own worktree, on by default?",
        "What breaks when two pieces of work touch the same files?",
    ]
}
