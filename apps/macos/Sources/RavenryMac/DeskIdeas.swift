// Ideas under the Desk's sidebar, drawn by the Desk (docs/NAVIGATION.md step
// 4, the navigation picture A's A-ideas-mac.png): an idea, then Talk, then a
// piece of work.
//
// - The head: "Ideas", what the page is, Brainstorm from a seed (the seed's
//   box opens under the head: Get 3 directions, the brainstorm under way or
//   come back wrong with Clear, IDEA-002, IDEA-009) and New idea (its name,
//   a line about it, its project).
// - From Talk: what Talk found that waits here, new work not started and
//   questions still open, each with its Talk reply ("From Talk: Fable 5.2's
//   reply at 14:42 ›", which opens Talk there), Make it work (new work:
//   Start it; an open question: a piece of work made of it in its project,
//   started), Talk it through (Talk's box with its words) and Park.
// - Your ideas: each idea's project and age, the Idea, Talk, Work strip, its
//   name and line, its last mockup round with its pick (IDEA-004), Talk it
//   through (taken into Talk, counted, Talk's box filled) and Make it work (a
//   piece of work in its project, started). A press opens the idea's own page
//   (its thread, its rounds, Greenlight, Park, Kill, a project from it:
//   IdeaPage.swift) in the Desk's main area; its right-click menu has Open,
//   Move to (the old board's lanes), its project and Archive with Undo.
//   Parked ideas fold under "Parked · N" at the end, each with Bring it back.
// - Became work: the pieces of work an idea or a talk became, each with how
//   it stands; a press opens it on the Desk.
//
// The hub composes it (GET /api/ideas/page, hub/server/deskpages.mjs).

import AppKit

/// What the Desk's own Ideas and Rules hold between builds: their hub pages and what the person has open on them.
final class DeskPagesState {
    var ideas: [String: Any]?
    var ideasSig = ""
    var ideasAsked = Date.distantPast
    var ideasAgain = false
    /// Under the head: "seed" (Brainstorm from a seed) or "new" (New idea); nil when neither is open.
    var ideasForm: String?
    var parkedOpen = false
    /// The New idea's project ("" for none) and the words in its boxes, kept across a build.
    var newProject = ""
    var texts: [String: String] = [:]
    /// The writes on their way, by the key of what they act on.
    var busy: Set<String> = []
    /// A mockup's pictures, by their hub address.
    var images: [String: NSImage] = [:]
    var asked: Set<String> = []

    var rules: [String: Any]?
    var rulesSig = ""
    var rulesAsked = Date.distantPast
    var rulesAgain = false
    var rulesTab = "all"
    var rulesProject = ""
    var rulesSearch = ""
    var searchOpen = false
    /// The row being edited (a rule's or a decision's id), "add" for Add a rule; nil when none.
    var editing: String?
    var addKind = "rule"
    var addProject = ""
    /// A repeat's suggestion opened to its preview (Save, Cancel).
    var openRepeat: String?
    /// Decisions taken back here (Undo), kept in their place with Bring it back until the page is left.
    var takenBack: [String: [String: Any]] = [:]
    /// The decision a notice's Show points at: lit and scrolled to.
    var lit: String?
    /// The rows drawn last, by id (read by the self-test).
    var ruleRows: [String: NSView] = [:]
    /// Ideas' cards that are no row to press (From Talk's, a mockup's tile), by name (read by the self-test).
    var views: [String: NSView] = [:]
}

extension DeskView {
    static let nativePages: Set<String> = ["ideas", "rules"]

    // MARK: reading

    /// Asks the hub for the Ideas page: at once when asked to, else every few seconds with the state.
    func fetchIdeas(force: Bool = false) {
        guard let hub = host?.hub else { return }
        let s = deskPages
        if !force, s.ideas != nil, Date().timeIntervalSince(s.ideasAsked) < 2.5 {
            if !s.ideasAgain { s.ideasAgain = true; DispatchQueue.main.asyncAfter(deadline: .now() + 2.6) { [weak self] in self?.deskPages.ideasAgain = false; if self?.page == "ideas" { self?.fetchIdeas() } } }
            return
        }
        s.ideasAsked = Date()
        hub.get("/api/ideas/page") { [weak self] code, j in
            guard let self, code == 200, let page = j["page"] as? [String: Any] else { return }
            let sig = DeskView.jsonSig(page)
            guard sig != self.deskPages.ideasSig else { return }
            self.deskPages.ideas = page
            self.deskPages.ideasSig = sig
            if self.page == "ideas" { self.signature = ""; self.update(self.current) }
        }
    }

    static func jsonSig(_ o: Any) -> String {
        (try? JSONSerialization.data(withJSONObject: o, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? ""
    }

    /// What Talk found that waits on Ideas (the sidebar's "N from Talk"): new work not started, questions still open,
    /// neither struck nor parked, from this talk and the ones before.
    static func fromTalkCount(_ st: HubState) -> Int {
        let tk = st.raw["talk"] as? [String: Any] ?? [:]
        let items = (tk["items"] as? [[String: Any]] ?? []) + (tk["past"] as? [[String: Any]] ?? []).flatMap { $0["items"] as? [[String: Any]] ?? [] }
        var seen = Set<String>()
        return items.filter { i in
            guard seen.insert(i["id"] as? String ?? "").inserted, i["struck"] as? Bool != true, i["parked"] as? Bool != true else { return false }
            let w = i["work"] as? [String: Any]
            switch i["kind"] as? String {
            case "work": return w != nil && w?["started"] == nil
            case "open": return w == nil
            default: return false
            }
        }.count
    }

    // MARK: the page

    func ideasPage(_ st: HubState) -> [NSView] {
        let s = deskPages
        let d = s.ideas
        var out: [NSView] = []
        let brain = DK.button(t("ideas.brainstorm"), .normal, big: false) { [weak self] in self?.ideasForm(s.ideasForm == "seed" ? nil : "seed") }
        brain.on = s.ideasForm == "seed"
        buttons["ideas:brainstorm"] = brain
        let new = DK.button("+  " + t("ideas.new"), .primary, big: false) { [weak self] in self?.ideasForm(s.ideasForm == "new" ? nil : "new") }
        buttons["ideas:new"] = new
        let title = vstack([label(t("ideas.title"), Fonts.pt(26, .bold)), DK.text(t("ideas.sub"), 13.5, "tx2")], spacing: 4)
        let head = hstack([title, spring(), brain, new], spacing: 10)
        head.alignment = .centerY
        out.append(head)
        if s.ideasForm == "seed" { out.append(seedCard(d)) } else if let b = brainLine(d) { out.append(b) }
        if s.ideasForm == "new" { out.append(newIdeaCard(st)) }
        guard let d else { out.append(DK.text(t("ideas.reading"), 14, "tx3")); return out }

        s.views = [:]
        let from = d["fromTalk"] as? [[String: Any]] ?? []
        let ideas = d["ideas"] as? [[String: Any]] ?? []
        let parked = d["parked"] as? [[String: Any]] ?? []
        let became = d["became"] as? [[String: Any]] ?? []
        if !from.isEmpty {
            out.append(sectionHead(t("ideas.fromTalk"), from.count, sub: t("ideas.fromTalkSub")))
            out.append(contentsOf: grid(from.map { fromTalkCard($0) }))
        }
        if !ideas.isEmpty || !parked.isEmpty {
            out.append(sectionHead(t("ideas.yourIdeas"), ideas.count, sub: nil))
            out.append(contentsOf: grid(ideas.map { ideaCard(st, $0) }))
            if !parked.isEmpty { out.append(parkedFold(parked)) }
        }
        if !became.isEmpty {
            out.append(sectionHead(t("ideas.became"), became.count, sub: t("ideas.becameSub")))
            out.append(becameCard(became))
        }
        if from.isEmpty && ideas.isEmpty && parked.isEmpty && became.isEmpty {
            out.append(DK.card([DK.text(t("ideas.empty"), 14, "tx2")], spacing: 8, radius: 14, pad: 20))
        }
        return out
    }

    private func ideasForm(_ f: String?) {
        deskPages.ideasForm = f
        log.append("ideas form \(f ?? "closed")")
        signature = ""
        update(current)
        if let f { DispatchQueue.main.async { [weak self] in if let x = self?.fields[f == "seed" ? "ideas:seed" : "ideas:name"] { self?.window?.makeFirstResponder(x) } } }
    }

    /// "From Talk · 2  what Talk found..." as the picture heads its sections.
    private func sectionHead(_ title: String, _ n: Int, sub: String?) -> NSView {
        let h = hstack([label(title, Fonts.pt(19, .bold)), fixedLabel("· \(n)", Fonts.pt(19, .bold), "tx3"), sub.map { DK.small($0, "tx2", 13.5) }, spring()], spacing: 8)
        h.alignment = .firstBaseline
        return h
    }

    /// Cards two by two, each pair as tall as its taller.
    private func grid(_ cards: [NSView]) -> [NSView] {
        stride(from: 0, to: cards.count, by: 2).map { i -> NSView in
            let pair = i + 1 < cards.count ? [cards[i], cards[i + 1]] : [cards[i], NSView()]
            let r = DK.row(pair, spacing: 18)
            r.alignment = .top
            // Two equal halves, whatever the words in each (a long title wrapped, never widening its card).
            for v in pair { v.translatesAutoresizingMaskIntoConstraints = false; v.setContentCompressionResistancePriority(.init(100), for: .horizontal) }
            let eq = pair[0].widthAnchor.constraint(equalTo: pair[1].widthAnchor)
            eq.priority = .required
            eq.isActive = true
            return r
        }
    }

    // MARK: the head's boxes

    private func ideaField(_ key: String, _ placeholder: String, submit: @escaping () -> Void) -> NSView {
        let f = DeskField(placeholder, value: deskPages.texts[key] ?? "")
        f.font = Fonts.pt(14)
        f.onChange = { [weak self] v in self?.deskPages.texts[key] = v }
        f.onSubmit = { _ in submit() }
        f.setAccessibilityLabel(placeholder)
        fields[key] = f
        let well = boxed(f, fill: "input", ring: "sep", radius: 9, insets: NSEdgeInsets(top: 8, left: 11, bottom: 8, right: 11))
        well.ringsOnFocus = true
        return well
    }

    private func seedCard(_ d: [String: Any]?) -> NSView {
        let running = d?["brainstorm"] is [String: Any]
        let go = DK.button(t("ideas.getDirections"), .primary, big: false) { [weak self] in self?.brainstorm() }
        go.isEnabled = !running && !deskPages.busy.contains("brainstorm")
        buttons["ideas:seedGo"] = go
        let cancel = DK.button(t("ideas.cancel"), .normal, big: false) { [weak self] in self?.ideasForm(nil) }
        buttons["ideas:seedCancel"] = cancel
        let row = hstack([ideaField("ideas:seed", t("ideas.seedPh")) { [weak self] in self?.brainstorm() }, go, cancel], spacing: 8)
        row.alignment = .centerY
        return DK.card([row, brainLine(d)], spacing: 10, radius: 14, pad: 16)
    }

    /// The brainstorm under way (it stops at 3 minutes), or one that came back wrong with Clear (IDEA-009).
    private func brainLine(_ d: [String: Any]?) -> NSView? {
        if let b = d?["brainstorm"] as? [String: Any] {
            let who = b["who"] as? String == "codex" ? "Codex" : "Claude"
            return hstack([DK.live(7), DK.text(t("ideas.thinking", ["who": who, "seed": b["seed"] as? String ?? ""]), 13, "work"), spring()], spacing: 8)
        }
        if let e = d?["brainstormError"] as? String, !e.isEmpty {
            let clear = DK.button(t("ideas.clear"), .normal, big: false) { [weak self] in
                self?.host?.hub.post("/api/ideas/brainstorm/clear", [:]) { [weak self] _, _ in self?.fetchIdeas(force: true) }
            }
            buttons["ideas:brainClear"] = clear
            let r = hstack([DK.text(e, 13, "bad"), spring(), clear], spacing: 8)
            r.alignment = .centerY
            return r
        }
        return nil
    }

    private func brainstorm() {
        let seed = (deskPages.texts["ideas:seed"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !seed.isEmpty else { failed("ideas:seed", t("ideas.seedFirst")); return }
        deskPages.busy.insert("brainstorm")
        log.append("ideas brainstorm")
        host?.hub.post("/api/ideas/brainstorm", ["seed": seed]) { [weak self] code, j in
            guard let self else { return }
            self.deskPages.busy.remove("brainstorm")
            if code == 200 { self.deskPages.texts["ideas:seed"] = ""; self.said(t("pg.thinking")) } else { self.failed("ideas:seed", j["error"] as? String ?? "\(code)") }
            self.fetchIdeas(force: true)
            self.signature = ""; self.update(self.current)
        }
    }

    /// The projects a piece of work can live in (a brief to keep its plan), for a menu.
    private func workProjects(_ st: HubState) -> [HubProject] {
        st.projects.filter { $0.brief != nil && $0.raw["unowned"] as? Bool != true }.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    private func newIdeaCard(_ st: HubState) -> NSView {
        let s = deskPages
        let pop = NSPopUpButton(frame: .zero, pullsDown: false)
        let ps = st.projects.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
        pop.addRow(t("ideas.noProject"), id: "")
        for (p, title) in zip(ps, PickMenu.titles(ps.map { ($0.id, $0.name) })) { pop.addRow(title, id: p.id) }
        if !pop.pick(id: s.newProject) { pop.selectItem(at: 0) }
        pop.font = Fonts.pt(13)
        pop.setAccessibilityLabel(t("ideas.forProject"))
        pop.target = self
        pop.action = #selector(DeskView.newIdeaProjectPicked(_:))
        pop.tag = 0
        let add = DK.button(t("ideas.add"), .primary, big: false) { [weak self] in self?.addIdea() }
        add.isEnabled = !s.busy.contains("add")
        buttons["ideas:add"] = add
        let cancel = DK.button(t("ideas.cancel"), .normal, big: false) { [weak self] in self?.ideasForm(nil) }
        buttons["ideas:addCancel"] = cancel
        let foot = hstack([fixedLabel(t("ideas.forProject"), Fonts.pt(13), "tx2"), pop, spring(), cancel, add], spacing: 8)
        foot.alignment = .centerY
        return DK.card([ideaField("ideas:name", t("ideas.namePh")) { [weak self] in self?.addIdea() }, ideaField("ideas:pitch", t("ideas.pitchPh")) { [weak self] in self?.addIdea() }, foot], spacing: 10, radius: 14, pad: 16)
    }
    @objc func newIdeaProjectPicked(_ p: NSPopUpButton) {
        deskPages.newProject = p.pickedId ?? ""
    }

    private func addIdea() {
        let s = deskPages
        let name = (s.texts["ideas:name"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { failed("ideas:name", t("ideas.nameFirst")); return }
        var body: [String: Any] = ["name": name, "pitch": s.texts["ideas:pitch"] ?? ""]
        if !s.newProject.isEmpty { body["project"] = s.newProject }
        s.busy.insert("add")
        log.append("ideas add \(name)")
        host?.hub.post("/api/ideas/add", body) { [weak self] code, j in
            guard let self else { return }
            s.busy.remove("add")
            if code == 200 {
                s.texts["ideas:name"] = ""; s.texts["ideas:pitch"] = ""; s.ideasForm = nil
                self.said(t("ideas.added", ["name": name]))
            } else { self.failed("ideas:add", j["error"] as? String ?? "\(code)") }
            self.fetchIdeas(force: true)
            self.signature = ""; self.update(self.current)
        }
    }

    // MARK: From Talk

    private func fromTalkCard(_ i: [String: Any]) -> NSView {
        let id = i["id"] as? String ?? "", kind = i["kind"] as? String ?? "open"
        let work = kind == "work"
        let tag = boxed(fixedLabel(t(work ? "ideas.newWork" : "ideas.stillOpen"), Fonts.pt(12.5, .semibold), work ? "work" : "you"), fill: work ? "work-t" : "you-t", radius: 6,
                        insets: NSEdgeInsets(top: 2, left: 8, bottom: 2, right: 8))
        tag.setContentHuggingPriority(.required, for: .horizontal)
        let project = (i["projectName"] as? String).map { fixedLabel($0, Fonts.pt(13.5, .semibold), "tx2") }
        let title = DK.text(i["title"] as? String ?? i["text"] as? String ?? "", 16, "tx", .semibold)
        let from = i["from"] as? [String: Any] ?? [:]
        let link = RButton(t("ideas.fromReply", ["model": from["model"] as? String ?? t("talk.title"), "time": DeskTalkPage.hm(from["at"] as? String)]) + "  ›", .link) { [weak self] in
            self?.openTalkAt(reply: from["reply"] as? String, talk: from["talk"] as? String)
        }.sizedText(13.5)
        link.titleColor = "work"
        buttons["ideas:reply:\(id)"] = link
        let busy = deskPages.busy.contains("item:\(id)")
        let make = DK.button(t("ideas.makeItWork"), work ? .primary : .normal, big: false) { [weak self] in self?.makeItWork(item: i) }
        make.lead = "doc"; make.isEnabled = !busy
        let talk = DK.button(t("ideas.talkItThrough"), work ? .normal : .primary, big: false) { [weak self] in self?.talkThrough(item: i) }
        talk.lead = "ask"; talk.isEnabled = !busy
        let park = DeskView.outlined(t("ideas.park")) { [weak self] in self?.itemAct(id, "park") }
        park.isEnabled = !busy
        buttons["ideas:make:\(id)"] = make; buttons["ideas:talk:\(id)"] = talk; buttons["ideas:park:\(id)"] = park
        let btns = hstack(work ? [make, talk, park, spring()] : [talk, make, park, spring()], spacing: 8)
        let card = TalkBox(fill: "sheet", ring: nil, radius: 14)
        card.rawRing = TalkColor.fable.withAlphaComponent(0.55)
        let body = vstack([hstack([tag, project, spring()], spacing: 10), title, hstack([DeskTalkPage.dot(TalkColor.fable, 7), link, spring()], spacing: 7), btns], spacing: 10)
        body.alignment = .leading
        body.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(body)
        NSLayoutConstraint.activate([body.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 20), body.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -20),
                                     body.topAnchor.constraint(equalTo: card.topAnchor, constant: 18), body.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -18)])
        card.setAccessibilityElement(true)
        card.setAccessibilityRole(.group)
        card.setAccessibilityLabel("\(t(work ? "ideas.newWork" : "ideas.stillOpen")), \(i["projectName"] as? String ?? ""), \(i["title"] as? String ?? "")")
        deskPages.views["ideas:item:\(id)"] = card
        return card
    }

    /// Talk, at the reply an item came from when the talk is still open (its bubble in sight), else Talk as it is.
    func openTalkAt(reply: String?, talk: String? = nil) {
        log.append("ideas: talk at \(reply ?? "-")")
        // The new Desk: the conversation it came from, read whole.
        if DeskView.newDesk, let talk { nd.talks.open = nil; ndOpenTalk(talk); nd.talks.all = true; return }
        showTalk()
        guard let r = reply else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in self?.talkPage.reveal(reply: r) }
    }

    private func itemAct(_ id: String, _ action: String, project: String? = nil) {
        let s = deskPages
        s.busy.insert("item:\(id)")
        log.append("ideas item \(action) \(id)")
        var body: [String: Any] = ["id": id, "action": action]
        if let project { body["project"] = project }
        signature = ""; update(current)
        host?.hub.post("/api/talk/item", body) { [weak self] code, j in
            guard let self else { return }
            s.busy.remove("item:\(id)")
            if code == 200 {
                let item = j["item"] as? [String: Any]
                let wk = item?["work"] as? [String: Any]
                switch action {
                case "park": self.said(t("ideas.parkedToast"))
                case "start", "work": self.said(t("talk.startedToast", ["project": wk?["projectName"] as? String ?? ""]))
                default: break
                }
            } else { self.failed("ideas:item:\(id)", j["error"] as? String ?? "\(code)") }
            self.fetchIdeas(force: true)
            self.signature = ""; self.update(self.current)
        }
    }

    private func makeItWork(item i: [String: Any]) {
        let id = i["id"] as? String ?? ""
        if i["kind"] as? String == "work" { itemAct(id, "start"); return }
        if let p = i["project"] as? String { itemAct(id, "work", project: p); return }
        pickProject(at: buttons["ideas:make:\(id)"]) { [weak self] pid in self?.itemAct(id, "work", project: pid) }
    }

    private func talkThrough(item i: [String: Any]) {
        log.append("ideas talk through item \(i["id"] as? String ?? "")")
        if DeskView.newDesk { ndBoxWith(i["text"] as? String ?? "", project: i["project"] as? String); return }
        showTalk()
        talkPage.keepTalking(i["text"] as? String ?? "")
    }

    /// A menu of the projects a piece of work can live in, under a button.
    private func pickProject(at v: NSView?, _ run: @escaping (String) -> Void) {
        guard let st = current else { return }
        let m = NSMenu()
        let head = NSMenuItem(title: t("ideas.whichProjectMenu"), action: nil, keyEquivalent: "")
        head.isEnabled = false
        m.addItem(head)
        for p in workProjects(st) { m.addItem(MenuAction.item(p.name) { run(p.id) }) }
        if let v { m.popUp(positioning: nil, at: NSPoint(x: 0, y: v.bounds.height + 4), in: v) } else { log.append("ideas: no button for the project menu") }
    }

    // MARK: Your ideas

    private func stepChip(_ step: String, on: Bool) -> NSView {
        let icon = step == "idea" ? "nav-ideas" : step == "talk" ? "ask" : "doc"
        let words = fixedLabel(t("ideas.step." + step), Fonts.pt(13, on ? .semibold : .regular), on ? "tx" : "tx3")
        if on { words.textColor = step == "work" ? Design.color("work") : TalkColor.fable }
        let b = boxed(hstack([Icon(icon, on ? (step == "work" ? "work" : "wait") : "tx3", size: 13), words], spacing: 5), fill: on ? nil : "card2", radius: 8,
                      insets: NSEdgeInsets(top: 4, left: 9, bottom: 4, right: 10))
        if on { b.rawFill = (step == "work" ? Design.color("work") : TalkColor.fable).withAlphaComponent(0.16) }
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setAccessibilityElement(true)
        b.setAccessibilityLabel(t("ideas.step." + step) + (on ? ", " + t("ideas.stepNow") : ""))
        return b
    }

    private func strip(_ step: String) -> NSView {
        let arrow = { fixedLabel("→", Fonts.pt(13), "tx3") }
        let s = hstack([stepChip("idea", on: step == "idea"), arrow(), stepChip("talk", on: step == "talk"), arrow(), stepChip("work", on: step == "work")], spacing: 6)
        s.setContentHuggingPriority(.required, for: .horizontal)
        s.setContentCompressionResistancePriority(.required, for: .horizontal)
        return s
    }

    /// The last mockup round: its pictures small, the one picked ringed.
    private func roundStrip(_ id: String, _ r: [String: Any]) -> NSView? {
        let vs = r["variants"] as? [[String: Any]] ?? []
        guard !vs.isEmpty else { return nil }
        let picked = r["picked"] as? String
        var tiles: [NSView] = []
        for v in vs {
            let key = v["key"] as? String ?? ""
            let img = CoverImage()
            img.translatesAutoresizingMaskIntoConstraints = false
            img.radius = 6
            img.image = (v["img"] as? String).flatMap { picture($0) }
            let frame = Box(fill: "card2", ring: picked == key ? "work" : "sep", radius: 8)
            frame.ringWidth = picked == key ? 2 : 1
            frame.addSubview(img)
            NSLayoutConstraint.activate([img.leadingAnchor.constraint(equalTo: frame.leadingAnchor, constant: 2), img.trailingAnchor.constraint(equalTo: frame.trailingAnchor, constant: -2),
                                         img.topAnchor.constraint(equalTo: frame.topAnchor, constant: 2), img.bottomAnchor.constraint(equalTo: frame.bottomAnchor, constant: -2),
                                         frame.widthAnchor.constraint(equalToConstant: 96), frame.heightAnchor.constraint(equalToConstant: 60)])
            frame.setAccessibilityElement(true)
            frame.setAccessibilityLabel(t("ideas.roundPicture", ["key": key.uppercased(), "title": v["title"] as? String ?? ""]) + (picked == key ? ", " + t("ideas.picked") : ""))
            deskPages.views["ideas:round:\(id):\(key)"] = frame
            tiles.append(frame)
        }
        let n = (r["n"] as? NSNumber)?.intValue ?? 1
        let words = picked.map { t("ideas.roundPicked", ["n": "\(n)", "key": $0.uppercased()]) } ?? t("ideas.round", ["n": "\(n)"])
        return vstack([hstack(tiles + [spring()], spacing: 8), DK.small(words, "tx3", 12.5)], spacing: 5)
    }

    /// A picture the hub serves (a mockup), read once and drawn when it comes.
    private func picture(_ url: String) -> NSImage? {
        let s = deskPages
        if let i = s.images[url] { return i }
        if !s.asked.contains(url) {
            s.asked.insert(url)
            host?.hub.data(url) { [weak self] data in
                guard let self, let data, let img = NSImage(data: data) else { return }
                s.images[url] = img
                if self.page == "ideas" { self.signature = ""; self.update(self.current) }
            }
        }
        return nil
    }

    private func ideaCard(_ st: HubState, _ x: [String: Any]) -> NSView {
        let id = x["id"] as? String ?? ""
        let step = x["step"] as? String ?? "idea"
        let busy = deskPages.busy.contains("idea:\(id)")
        let project = (x["projectName"] as? String).map { fixedLabel($0, Fonts.pt(13.5, .semibold), "tx2") } ?? fixedLabel(t("ideas.noProject"), Fonts.pt(13.5), "tx3")
        let age = (x["age"] as? String).map { fixedLabel("· " + ($0 == "now" ? t("desk.justNow") : $0), Fonts.pt(13), "tx3") }
        let stage = x["stage"] as? String
        let stageTag: NSView? = stage == "mock" || stage == "green" ? DK.tag(t("ideas.stage.\(stage!)")) : nil
        let head = hstack([project, age, stageTag, spring(), strip(step)], spacing: 8)
        head.alignment = .centerY
        let name = DK.text(x["name"] as? String ?? "", 16, "tx", .semibold)
        let line = [x["pitch"] as? String, x["status"] as? String].compactMap { $0 }.first { !$0.isEmpty }
        let pending: NSView? = x["pending"] as? Bool == true ? hstack([DK.live(7), DK.small(t("ideas.answering"), "work", 12.5), spring()], spacing: 6) : nil
        let talk = DK.button(t("ideas.talkItThrough"), .normal, big: false) { [weak self] in self?.talkThrough(idea: x) }
        talk.lead = "ask"; talk.isEnabled = !busy
        let make = DK.button(t("ideas.makeItWork"), .normal, big: false) { [weak self] in self?.makeItWork(idea: x) }
        make.lead = "doc"; make.isEnabled = !busy
        buttons["ideas:talkIdea:\(id)"] = talk; buttons["ideas:makeIdea:\(id)"] = make
        let body = vstack([head, name, line.map { DK.text($0, 13.5, "tx2") }, (x["round"] as? [String: Any]).flatMap { roundStrip(id, $0) }, pending, hstack([talk, make, spring()], spacing: 8)], spacing: 10)
        body.alignment = .leading
        let card = DeskPress(fill: "sheet", ring: "sheet-ring", radius: 14)
        card.addSubview(body)
        body.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([body.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 20), body.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -20),
                                     body.topAnchor.constraint(equalTo: card.topAnchor, constant: 18), body.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -18)])
        card.key = "ideas:idea:\(id)"
        card.onPress = { [weak self] in self?.openIdea(id) }
        card.menuItems = { [weak self] in self?.ideaMenu(x) }
        card.toolTip = t("ideas.openTip")
        card.setAccessibilityRole(.button)
        card.setAccessibilityLabel([x["projectName"] as? String, x["name"] as? String, t("ideas.step." + step)].compactMap { $0 }.joined(separator: ", "))
        rows["ideas:idea:\(id)"] = card
        return card
    }

    func openIdea(_ id: String) {
        log.append("ideas open \(id)")
        host?.openIdea(id)
    }

    private func talkThrough(idea x: [String: Any]) {
        let id = x["id"] as? String ?? ""
        log.append("ideas talk through \(id)")
        deskPages.busy.insert("idea:\(id)")
        host?.hub.post("/api/ideas/\(id)/talk", [:]) { [weak self] code, j in
            guard let self else { return }
            self.deskPages.busy.remove("idea:\(id)")
            self.fetchIdeas(force: true)
            if code == 200 { self.talkAbout(j["words"] as? String ?? (x["name"] as? String ?? "")) } else { self.failed("ideas:idea:\(id)", j["error"] as? String ?? "\(code)") }
        }
    }

    private func makeItWork(idea x: [String: Any]) {
        let id = x["id"] as? String ?? ""
        let go = { [weak self] (pid: String?) in
            guard let self else { return }
            self.deskPages.busy.insert("idea:\(id)")
            self.log.append("ideas make it work \(id) in \(pid ?? "its project")")
            self.signature = ""; self.update(self.current)
            var body: [String: Any] = [:]
            if let pid { body["project"] = pid }
            self.host?.hub.post("/api/ideas/\(id)/work", body) { [weak self] code, j in
                guard let self else { return }
                self.deskPages.busy.remove("idea:\(id)")
                let wk = j["work"] as? [String: Any]
                if code == 200 { self.said(t("ideas.made", ["name": x["name"] as? String ?? "", "project": wk?["projectName"] as? String ?? ""])) }
                else if code == 202 { self.failed("ideas:idea:\(id)", t("ideas.madeNotStarted", ["project": wk?["projectName"] as? String ?? "", "error": j["error"] as? String ?? ""])) }
                else { self.failed("ideas:idea:\(id)", j["error"] as? String ?? "\(code)") }
                self.fetchIdeas(force: true)
                self.signature = ""; self.update(self.current)
            }
        }
        // Its project has a brief to keep the piece of work in: made there; else which project, asked first.
        if let p = x["project"] as? String, current?.project(p)?.brief != nil { go(nil); return }
        pickProject(at: buttons["ideas:makeIdea:\(id)"]) { go($0) }
    }

    /// An idea's right-click menu: Open, Talk it through, Make it work, Move to (the old lanes), its project, Archive.
    func ideaMenu(_ x: [String: Any]) -> NSMenu {
        let id = x["id"] as? String ?? ""
        let m = NSMenu()
        m.addItem(MenuAction.item(t("ideas.open")) { [weak self] in self?.openIdea(id) })
        m.addItem(MenuAction.item(t("ideas.talkItThrough")) { [weak self] in self?.talkThrough(idea: x) })
        m.addItem(MenuAction.item(t("ideas.makeItWork")) { [weak self] in self?.makeItWork(idea: x) })
        m.addItem(.separator())
        let move = NSMenuItem(title: t("ideas.moveTo"), action: nil, keyEquivalent: "")
        let sub = NSMenu()
        for s in ["spark", "mock", "green", "park"] {
            let it = MenuAction.item(t("ideas.stage.\(s)")) { [weak self] in self?.setIdea(id, ["stage": s], said: t("ideas.movedTo", ["stage": t("ideas.stage.\(s)")])) }
            it.state = x["stage"] as? String == s ? .on : .off
            sub.addItem(it)
        }
        move.submenu = sub
        m.addItem(move)
        let forP = NSMenuItem(title: t("ideas.forProject"), action: nil, keyEquivalent: "")
        let ps = NSMenu()
        let none = MenuAction.item(t("ideas.noProject")) { [weak self] in self?.setIdea(id, ["project": ""], said: nil) }
        none.state = x["project"] == nil || x["project"] is NSNull ? .on : .off
        ps.addItem(none)
        for p in (current?.projects ?? []).sorted(by: { $0.name.localizedStandardCompare($1.name) == .orderedAscending }) {
            let it = MenuAction.item(p.name) { [weak self] in self?.setIdea(id, ["project": p.id], said: nil) }
            it.state = x["project"] as? String == p.id ? .on : .off
            ps.addItem(it)
        }
        forP.submenu = ps
        m.addItem(forP)
        m.addItem(.separator())
        m.addItem(MenuAction.item(t("ideas.archive")) { [weak self] in self?.archiveIdea(x) })
        return m
    }

    func setIdea(_ id: String, _ patch: [String: Any], said words: String?) {
        log.append("ideas set \(id) \(patch.keys.sorted().joined(separator: ","))")
        host?.hub.post("/api/ideas/\(id)/update", patch) { [weak self] code, j in
            guard let self else { return }
            if code == 200 { if let w = words { self.said(w) } } else { self.failed("ideas:idea:\(id)", j["error"] as? String ?? "\(code)") }
            self.fetchIdeas(force: true)
        }
    }

    /// Archive (IDEA-007): kept in the archive, never deleted; Undo brings it back.
    private func archiveIdea(_ x: [String: Any]) {
        let id = x["id"] as? String ?? "", name = x["name"] as? String ?? ""
        log.append("ideas archive \(id)")
        host?.hub.post("/api/ideas/\(id)/kill", [:]) { [weak self] code, j in
            guard let self else { return }
            if code == 200 {
                self.host?.undoable(t("ideas.archived", ["name": name])) { [weak self] in
                    self?.log.append("ideas restore \(id)")
                    self?.host?.hub.post("/api/ideas/\(id)/restore", [:]) { [weak self] code, j in
                        if code != 200 { self?.failed("ideas", j["error"] as? String ?? "\(code)") }
                        self?.fetchIdeas(force: true)
                    }
                }
                self.signature = ""; self.update(self.current)
            } else { self.failed("ideas:idea:\(id)", j["error"] as? String ?? "\(code)") }
            self.fetchIdeas(force: true)
        }
    }

    private func parkedFold(_ parked: [[String: Any]]) -> NSView {
        let open = deskPages.parkedOpen
        let head = DeskPress(radius: 8)
        let hl = hstack([DK.caps(t("ideas.parked"), "tx3"), fixedLabel("\(parked.count)", Fonts.pt(12.5, .medium).withTabularDigits, "tx3"), Icon(open ? "down" : "chevron", "tx3", size: 11), spring()], spacing: 6,
                        insets: NSEdgeInsets(top: 4, left: 4, bottom: 4, right: 4))
        head.addSubview(hl)
        hl.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([hl.leadingAnchor.constraint(equalTo: head.leadingAnchor), hl.trailingAnchor.constraint(equalTo: head.trailingAnchor), hl.topAnchor.constraint(equalTo: head.topAnchor), hl.bottomAnchor.constraint(equalTo: head.bottomAnchor)])
        head.key = "ideas:parked"
        head.setAccessibilityRole(.button)
        head.setAccessibilityLabel(t(open ? "ideas.parkedOpen" : "ideas.parkedFolded", ["n": "\(parked.count)"]))
        head.onPress = { [weak self] in
            guard let self else { return }
            self.deskPages.parkedOpen.toggle()
            self.log.append("ideas parked \(self.deskPages.parkedOpen ? "open" : "folded")")
            self.signature = ""; self.update(self.current)
        }
        rows["ideas:parked"] = head
        guard open else { return head }
        var lines: [NSView] = []
        for (i, x) in parked.enumerated() {
            let id = x["id"] as? String ?? ""
            let back = DK.button(t("ideas.unpark"), .normal, big: false) { [weak self] in self?.setIdea(id, ["stage": "spark"], said: t("ideas.backFromParked", ["name": x["name"] as? String ?? ""])) }
            buttons["ideas:unpark:\(id)"] = back
            let row = hstack([(x["projectName"] as? String).map { DK.headline($0, 14) }, yields(label(x["name"] as? String ?? "", Fonts.pt(14), "tx2")), back], spacing: 10, insets: NSEdgeInsets(top: 10, left: 16, bottom: 10, right: 12))
            row.alignment = .centerY
            let r = pressable(row, key: "ideas:parkedIdea:\(id)") { [weak self] in self?.openIdea(id) }
            (r as? DeskPress)?.menuItems = { [weak self] in self?.ideaMenu(x) }
            if i > 0 { lines.append(hline()) }
            lines.append(r)
        }
        return vstack([head, boxed(vstack(lines, spacing: 0), fill: "sheet", ring: "sheet-ring", radius: 14, insets: NSEdgeInsetsZero)], spacing: 8)
    }

    // MARK: Became work

    private func becameCard(_ rowsOf: [[String: Any]]) -> NSView {
        var lines: [NSView] = []
        for (i, r) in rowsOf.enumerated() {
            let wid = r["work"] as? String ?? ""
            let tone = r["tone"] as? String ?? "tx3"
            let row = hstack([DK.dot(tone == "tx3" ? "idle" : tone, 8), DK.headline(r["projectName"] as? String ?? "", 14.5), yields(label(r["title"] as? String ?? "", Fonts.pt(14), "tx2")),
                              fixedLabel(r["words"] as? String ?? "", Fonts.pt(13), tone == "you" ? "you" : "tx3")], spacing: 12, insets: NSEdgeInsets(top: 12, left: 18, bottom: 12, right: 18))
            row.alignment = .centerY
            let p = pressable(row, key: "ideas:became:\(wid)") { [weak self] in
                self?.log.append("ideas became \(wid)")
                self?.show(project: nil, work: wid)
            }
            p.setAccessibilityRole(.button)
            p.setAccessibilityLabel([r["projectName"] as? String, r["title"] as? String, r["words"] as? String].compactMap { $0 }.joined(separator: ", "))
            if i > 0 { lines.append(hline()) }
            lines.append(p)
        }
        return boxed(vstack(lines, spacing: 0), fill: "sheet", ring: "sheet-ring", radius: 14, insets: NSEdgeInsetsZero)
    }
}
