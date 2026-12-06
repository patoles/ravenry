// Rules under the Desk's sidebar, drawn by the Desk (docs/NAVIGATION.md step
// 5, the navigation picture A's A-rules-mac.png): what agents must follow,
// your rules and the decisions you said, in one list.
//
// - The head: "Rules", what the page is, Search (a box in its place, every
//   word in a row's words), the project menu (All projects, then each
//   project that has a row: a project's rows and the ones for every
//   project) and Add a rule (a rule written at the end of CLAUDE.md under
//   "Added from the board" after a backup, or a decision in your words).
// - The tabs: All (what holds and what waits for an answer), Rules,
//   Decisions ("N hold"), Suggested, Replaced.
// - A rule: its words, Rule, its scope, its file and heading; Edit (that
//   line alone rewritten, after a backup, only while it reads as shown).
// - A decision (DEC-002): its words, Decision, its project or Every project,
//   when, who saved it, where it was said, how often agents read it, what it
//   replaced; Edit (its words and project, DEC-004) and Undo: taken back
//   through the ledger at once (Undo inside an agent's minute, Remove after
//   it), crossed out in its place with Bring it back until the page is left.
// - Replaced: crossed out, with what replaced it and when.
// - Suggested: what you said in several sessions (its own button, Add rule,
//   Add to every project or Reword rule, opening what will be written, Save
//   or Cancel; Not now), and the rules found in project memory (Every
//   project, This project, Not a rule).
//
// The hub composes it (GET /api/rules/page, hub/server/deskpages.mjs).

import AppKit

extension DeskView {
    // MARK: reading

    func fetchRules(force: Bool = false) {
        guard let hub = host?.hub else { return }
        let s = deskPages
        if !force, s.rules != nil, Date().timeIntervalSince(s.rulesAsked) < 3 {
            if !s.rulesAgain { s.rulesAgain = true; DispatchQueue.main.asyncAfter(deadline: .now() + 3.1) { [weak self] in self?.deskPages.rulesAgain = false; if self?.page == "rules" { self?.fetchRules() } } }
            return
        }
        s.rulesAsked = Date()
        hub.get("/api/rules/page") { [weak self] code, j in
            guard let self, code == 200, let page = j["page"] as? [String: Any] else { return }
            let sig = DeskView.jsonSig(page)
            guard sig != self.deskPages.rulesSig else { return }
            self.deskPages.rules = page
            self.deskPages.rulesSig = sig
            if self.page == "rules" { self.signature = ""; self.update(self.current) }
        }
    }

    /// Rules on a tab, a decision lit (a notice's Show, the old Decisions page's way in).
    func showRules(tab: String? = nil, lit: String? = nil) {
        if let tab { deskPages.rulesTab = tab }
        if page != "rules" { showPage("rules") }
        deskPages.lit = lit
        if lit != nil { deskPages.rulesTab = "decisions"; deskPages.rulesProject = ""; deskPages.rulesSearch = "" }
        log.append("rules \(deskPages.rulesTab)\(lit.map { " lit \($0)" } ?? "")")
        signature = ""
        update(current)
    }

    /// The rows the tab, the project menu and the search leave, decisions taken back here kept where they were.
    func rulesShown() -> [[String: Any]] {
        let s = deskPages
        var all = s.rules?["rows"] as? [[String: Any]] ?? []
        for (id, k) in s.takenBack.sorted(by: { ($0.value["at"] as? Int ?? 0) < ($1.value["at"] as? Int ?? 0) }) where !all.contains(where: { $0["id"] as? String == id }) {
            var r = k["row"] as? [String: Any] ?? [:]
            r["takenBack"] = true
            all.insert(r, at: min(all.count, k["at"] as? Int ?? all.count))
        }
        let words = s.rulesSearch.lowercased().split(whereSeparator: \.isWhitespace).map(String.init)
        return all.filter { r in
            let tab = r["tab"] as? String ?? ""
            // All lists every row, the replaced ones last (the picture's All); its count is what holds and waits.
            let onTab = s.rulesTab == "all" || tab == s.rulesTab
            let ps = r["projects"] as? [String] ?? []
            let inProject = s.rulesProject.isEmpty || ps.isEmpty || ps.contains(s.rulesProject)
            let hay = ([r["text"] as? String, r["scopeName"] as? String, r["scope"] as? String] + (r["meta"] as? [String] ?? []).map { Optional($0) }).compactMap { $0 }.joined(separator: " ").lowercased()
            return onTab && inProject && words.allSatisfy { hay.contains($0) }
        }
    }

    // MARK: the page

    func rulesPage(_ st: HubState) -> [NSView] {
        let s = deskPages
        let d = s.rules
        var out: [NSView] = []
        let search: NSView
        if s.searchOpen {
            let f = DeskField(t("rules.searchPh"), value: s.rulesSearch)
            f.font = Fonts.pt(13.5)
            f.onChange = { [weak self] v in guard let self else { return }; self.deskPages.rulesSearch = v; self.signature = ""; self.update(self.current) }
            f.setAccessibilityLabel(t("rules.searchPh"))
            fields["rules:search"] = f
            let well = boxed(hstack([Icon("search", "tx3", size: 13), f], spacing: 6), fill: "input", ring: "sep", radius: 9, insets: NSEdgeInsets(top: 6, left: 10, bottom: 6, right: 10))
            well.ringsOnFocus = true
            well.widthAnchor.constraint(equalToConstant: 240).isActive = true
            search = well
        } else {
            let b = DK.button(t("rules.search"), .normal, big: false) { [weak self] in
                guard let self else { return }
                self.deskPages.searchOpen = true; self.signature = ""; self.update(self.current)
                DispatchQueue.main.async { [weak self] in if let f = self?.fields["rules:search"] { self?.window?.makeFirstResponder(f) } }
            }
            b.lead = "search"
            buttons["rules:search"] = b
            search = b
        }
        let projects = d?["projects"] as? [[String: Any]] ?? []
        let pname = projects.first { $0["id"] as? String == s.rulesProject }?["name"] as? String ?? t("rules.allProjects")
        let menu = DK.button(pname + "  ⌄", .normal, big: false) {}
        menu.run = { [weak self, weak menu] in
            guard let self, let menu else { return }
            let m = NSMenu()
            let all = MenuAction.item(t("rules.allProjects")) { [weak self] in self?.rulesFilter(project: "") }
            all.state = s.rulesProject.isEmpty ? .on : .off
            m.addItem(all)
            if !projects.isEmpty { m.addItem(.separator()) }
            for p in projects {
                let id = p["id"] as? String ?? ""
                let it = MenuAction.item(p["name"] as? String ?? id) { [weak self] in self?.rulesFilter(project: id) }
                it.state = s.rulesProject == id ? .on : .off
                m.addItem(it)
            }
            m.popUp(positioning: nil, at: NSPoint(x: 0, y: menu.bounds.height + 4), in: menu)
        }
        menu.setAccessibilityLabel(t("rules.projectMenu", ["name": pname]))
        buttons["rules:project"] = menu
        let add = DK.button("+  " + t("rules.addRule"), .primary, big: false) { [weak self] in self?.rulesEdit(s.editing == "add" ? nil : "add") }
        buttons["rules:add"] = add
        let title = vstack([label(t("rules.title"), Fonts.pt(26, .bold)), DK.text(t("rules.sub"), 13.5, "tx2")], spacing: 4)
        let head = hstack([title, spring(), search, menu, add], spacing: 10)
        head.alignment = .centerY
        out.append(head)

        // The tabs, each with its count ("19 hold").
        let c = d?["counts"] as? [String: Any] ?? [:]
        let n = { (k: String) in (c[k] as? NSNumber)?.intValue ?? 0 }
        var tabs: [NSView] = []
        for (k, words) in [("all", "\(n("all"))"), ("rules", "\(n("rules"))"), ("decisions", t("rules.hold", ["n": "\(n("decisions"))"])), ("suggested", "\(n("suggested"))"), ("replaced", "\(n("replaced"))")] {
            let on = s.rulesTab == k
            let b = RButton(t("rules.tab.\(k)") + "   " + words, on ? .normal : .ghost, small: true) { [weak self] in self?.rulesFilter(tab: k) }
            b.on = on
            b.setAccessibilityLabel("\(t("rules.tab.\(k)")), \(words)")
            buttons["rules:tab:\(k)"] = b
            tabs.append(b)
        }
        out.append(hstack(tabs + [spring()], spacing: 6))
        if s.editing == "add" { out.append(addRuleCard(st, projects)) }
        guard d != nil else { out.append(DK.text(t("rules.reading"), 14, "tx3")); return out }

        let shown = rulesShown()
        s.ruleRows = [:]
        if s.rulesTab == "suggested", let sg = d?["suggestions"] as? [String: Any] {
            if sg["seeded"] as? Bool == false { out.append(DK.text(t("rules.seeding"), 13.5, "tx3")) }
            else if sg["off"] as? Bool == true { out.append(DK.text(t("rules.suggestionsOff"), 13.5, "tx3")) }
        }
        if shown.isEmpty {
            out.append(DK.card([DK.text(s.rulesSearch.isEmpty && s.rulesProject.isEmpty ? t("rules.empty.\(s.rulesTab)") : t("rules.nothingMatches"), 14, "tx2")], spacing: 8, radius: 14, pad: 20))
        } else {
            var lines: [NSView] = []
            for (i, r) in shown.enumerated() {
                if i > 0 { lines.append(hline()) }
                lines.append(ruleRow(st, r, projects))
            }
            // Every row the card's whole width: its buttons at the right edge, its words wrapping before them.
            let list = vstack(lines, spacing: 0)
            for v in lines { v.translatesAutoresizingMaskIntoConstraints = false; v.widthAnchor.constraint(equalTo: list.widthAnchor).isActive = true }
            out.append(boxed(list, fill: "sheet", ring: "sheet-ring", radius: 14, insets: NSEdgeInsetsZero))
        }
        out.append(DK.text(t("rules.foot"), 13, "tx3"))
        // A decision a notice pointed at: brought into sight once.
        if let lit = s.lit, let v = s.ruleRows[lit] {
            DispatchQueue.main.async { [weak self, weak v] in
                guard let self, let v, let doc = self.main.documentView, v.isDescendant(of: doc) else { return }
                let f = v.convert(v.bounds, to: doc)
                self.main.contentView.scroll(to: NSPoint(x: 0, y: max(0, f.minY - 40)))
                self.main.reflectScrolledClipView(self.main.contentView)
            }
        }
        return out
    }

    func rulesFilter(tab: String? = nil, project: String? = nil) {
        if let tab { deskPages.rulesTab = tab }
        if let project { deskPages.rulesProject = project }
        log.append("rules filter \(deskPages.rulesTab) \(deskPages.rulesProject)")
        signature = ""
        update(current)
    }

    func rulesEdit(_ id: String?) {
        deskPages.editing = id
        deskPages.openRepeat = nil
        log.append("rules edit \(id ?? "closed")")
        signature = ""
        update(current)
        if let id { DispatchQueue.main.async { [weak self] in if let f = self?.fields["rules:edit:\(id)"] { self?.window?.makeFirstResponder(f) } } }
    }

    // MARK: Add a rule

    private func projectPopup(_ projects: [[String: Any]], _ st: HubState, chosen: String, onPick: @escaping (String) -> Void) -> NSView {
        // Every project, then each project on the board (a rule or a decision can be for any of them).
        let all = st.projects.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
        let titles = [t("rules.everyProject")] + all.map(\.name)
        let ids = [""] + all.map(\.id)
        let b = DK.button((titles[ids.firstIndex(of: chosen) ?? 0]) + "  ⌄", .normal, big: false) {}
        b.run = { [weak b] in
            guard let b else { return }
            let m = NSMenu()
            for (i, title) in titles.enumerated() {
                let it = MenuAction.item(title) { onPick(ids[i]) }
                it.state = ids[i] == chosen ? .on : .off
                m.addItem(it)
                if i == 0 { m.addItem(.separator()) }
            }
            m.popUp(positioning: nil, at: NSPoint(x: 0, y: b.bounds.height + 4), in: b)
        }
        b.setAccessibilityLabel(t("rules.for") + ", " + titles[ids.firstIndex(of: chosen) ?? 0])
        return b
    }

    private func ruleBox(_ key: String, _ placeholder: String, value: String, submit: @escaping () -> Void) -> NSView {
        let f = DeskWrapField(placeholder, value: deskPages.texts[key] ?? value)
        f.font = Fonts.pt(14)
        f.onChange = { [weak self] v in self?.deskPages.texts[key] = v }
        f.onSubmit = { _ in submit() }
        f.setAccessibilityLabel(placeholder)
        fields[key] = f
        let well = boxed(f, fill: "input", ring: "sep", radius: 9, insets: NSEdgeInsets(top: 8, left: 11, bottom: 8, right: 11))
        well.ringsOnFocus = true
        return well
    }

    private func addRuleCard(_ st: HubState, _ projects: [[String: Any]]) -> NSView {
        let s = deskPages
        let kinds = ["rule", "decision"].map { k -> NSView in
            let b = RButton(t("rules.addKind.\(k)"), s.addKind == k ? .normal : .ghost, small: true) { [weak self] in
                guard let self else { return }
                self.deskPages.addKind = k; self.signature = ""; self.update(self.current)
            }
            b.on = s.addKind == k
            buttons["rules:addKind:\(k)"] = b
            return b
        }
        let box = ruleBox("rules:edit:add", t(s.addKind == "rule" ? "rules.addRulePh" : "dec.quoteHint"), value: "") { [weak self] in self?.saveAdd() }
        let forP = projectPopup(projects, st, chosen: s.addProject) { [weak self] id in guard let self else { return }; self.deskPages.addProject = id; self.signature = ""; self.update(self.current) }
        let save = DK.button(t("rules.save"), .primary, big: false) { [weak self] in self?.saveAdd() }
        save.isEnabled = !s.busy.contains("rules:add")
        buttons["rules:addSave"] = save
        let cancel = DK.button(t("rules.cancel"), .normal, big: false) { [weak self] in self?.rulesEdit(nil) }
        buttons["rules:addCancel"] = cancel
        let foot = hstack([fixedLabel(t("rules.for"), Fonts.pt(13), "tx2"), forP, spring(), cancel, save], spacing: 8)
        foot.alignment = .centerY
        let note = DK.text(t(s.addKind == "rule" ? "rules.addRuleNote" : "dec.addHint"), 12.5, "tx3")
        return DK.card([hstack(kinds + [spring()], spacing: 6), box, note, foot], spacing: 10, radius: 14, pad: 16)
    }

    private func saveAdd() {
        let s = deskPages
        let words = (s.texts["rules:edit:add"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !words.isEmpty else { nudge("rules:edit:add", t(s.addKind == "rule" ? "rules.writeFirst" : "dec.quoteNeeded")); return }
        s.busy.insert("rules:add")
        let rule = s.addKind == "rule"
        log.append("rules add \(s.addKind)")
        var body: [String: Any] = rule ? ["text": words] : ["quote": words]
        if !s.addProject.isEmpty { body["project"] = s.addProject }
        host?.hub.post(rule ? "/api/rules/add" : "/api/decisions/add", body) { [weak self] code, j in
            guard let self else { return }
            s.busy.remove("rules:add")
            if code == 200 {
                s.texts["rules:edit:add"] = ""; s.editing = nil
                self.said(rule ? t(j["already"] as? Bool == true ? "rules.already" : "rules.written", ["target": j["target"] as? String ?? ""]) : t("dec.added"))
            } else { self.failed("rules:edit:add", j["error"] as? String ?? "\(code)") }
            self.fetchRules(force: true)
            self.signature = ""; self.update(self.current)
        }
    }

    // MARK: a row

    private func rowMark(_ kind: String) -> NSView {
        let mark: NSView
        switch kind {
        case "decision", "replaced": mark = fixedLabel("\u{201C}", Fonts.pt(22, .bold), kind == "decision" ? "ok" : "tx3")
        case "suggested": mark = Icon("again", "you", size: 15)
        default: mark = Icon("doc", "tx2", size: 15)
        }
        let b = Box(fill: kind == "decision" ? "ok-t" : kind == "suggested" ? "you-t" : "card2", radius: 9)
        b.translatesAutoresizingMaskIntoConstraints = false
        mark.translatesAutoresizingMaskIntoConstraints = false
        b.addSubview(mark)
        NSLayoutConstraint.activate([b.widthAnchor.constraint(equalToConstant: 34), b.heightAnchor.constraint(equalToConstant: 34),
                                     mark.centerXAnchor.constraint(equalTo: b.centerXAnchor), mark.centerYAnchor.constraint(equalTo: b.centerYAnchor, constant: kind == "decision" || kind == "replaced" ? 4 : 0)])
        b.setAccessibilityElement(false)
        return b
    }

    private func kindTag(_ kind: String) -> NSView {
        let (fill, color) = kind == "decision" ? ("ok-t", "ok") : kind == "suggested" ? ("you-t", "you") : ("card2", "tx2")
        let b = boxed(fixedLabel(t("rules.kind.\(kind)"), Fonts.pt(12, .semibold), color), fill: fill, radius: 5, insets: NSEdgeInsets(top: 2, left: 7, bottom: 2, right: 7))
        b.setContentHuggingPriority(.required, for: .horizontal)
        return b
    }

    private func ruleRow(_ st: HubState, _ r: [String: Any], _ projects: [[String: Any]]) -> NSView {
        let s = deskPages
        let id = r["id"] as? String ?? ""
        let kind = r["kind"] as? String ?? "rule"
        let back = r["takenBack"] as? Bool == true
        let busy = s.busy.contains("rules:\(id)")
        // Its words: a decision in quotes, a replaced one or one taken back crossed out.
        let words = kind == "decision" || kind == "replaced" ? "\u{201C}\(r["text"] as? String ?? "")\u{201D}" : r["text"] as? String ?? ""
        let text = DK.text(words, 15, kind == "replaced" || back ? "tx3" : "tx", .semibold)
        if kind == "replaced" || back {
            text.text.attributedStringValue = NSAttributedString(string: words, attributes: [.font: Fonts.pt(15, .semibold), .foregroundColor: Design.color("tx3"), .strikethroughStyle: NSUnderlineStyle.single.rawValue])
        }
        let metaWords = (r["meta"] as? [String] ?? []).joined(separator: " \u{00B7} ")
        // The tag, the scope and what is known of it, on one line while the row has the room, the words wrapping under it
        // only when it does not.
        let metaText: NSView? = metaWords.isEmpty ? nil : {
            let w = DK.text("\u{00B7} " + metaWords, 13, "tx3")
            w.setContentHuggingPriority(.init(1), for: .horizontal)
            w.setContentCompressionResistancePriority(.init(1), for: .horizontal)
            return w
        }()
        let meta = hstack([kindTag(kind), (r["scopeName"] as? String).map { fixedLabel($0, Fonts.pt(13, .semibold), "tx2") }, metaText], spacing: 7)
        meta.alignment = .centerY
        var col: [NSView?] = [text, meta]
        for o in r["replaces"] as? [[String: Any]] ?? [] {
            // Wrapping words (a fixed label would hold the whole column to its width).
            col.append(DK.text(t("rules.replaces", ["quote": o["quote"] as? String ?? ""]), 12.5, "tx3"))
        }
        if back {
            col.append(hstack([DK.small(t("rules.takenBack"), "tx2", 13), DK.button(t("rules.bringBack"), .normal, big: false) { [weak self] in self?.bringBack(r) }.registered(in: self, "rules:bringBack:\(id)"), spring()], spacing: 10))
        }
        var right: [NSView] = []
        if s.editing == id {
            col.append(editBox(st, r, projects))
        } else if s.openRepeat == id {
            col.append(repeatPreview(r))
        } else if !back {
            switch kind {
            case "rule":
                let e = DeskView.outlined(t("rules.edit")) { [weak self] in self?.rulesEdit(id) }
                buttons["rules:edit:\(id)"] = e
                right = [e]
            case "decision":
                let e = DeskView.outlined(t("rules.edit")) { [weak self] in self?.rulesEdit(id) }
                let u = DK.button(t("rules.undo"), .normal, big: false) { [weak self] in self?.takeBack(r) }
                u.lead = "undo"; u.isEnabled = !busy
                buttons["rules:edit:\(id)"] = e; buttons["rules:undo:\(id)"] = u
                right = [e, u]
            case "suggested":
                if r["from"] as? String == "repeat" {
                    let a = DK.button(r["button"] as? String ?? t("rules.addRule"), .primary, big: false) { [weak self] in
                        guard let self else { return }
                        self.deskPages.openRepeat = id; self.deskPages.editing = nil; self.signature = ""; self.update(self.current)
                    }
                    let nn = DeskView.outlined(t("pg.notNow")) { [weak self] in self?.suggest(r, "notnow") }
                    a.isEnabled = !busy; nn.isEnabled = !busy
                    buttons["rules:suggest:\(id)"] = a; buttons["rules:notNow:\(id)"] = nn
                    right = [a, nn]
                } else {
                    let g = DK.button(t("pg.everyProject"), .primary, big: false) { [weak self] in self?.suggest(r, "global") }
                    let l = DK.button(r["localLabel"] as? String ?? t("pg.thisProject"), .normal, big: false) { [weak self] in self?.suggest(r, "local") }
                    let x = DeskView.outlined(t("pg.notARule")) { [weak self] in self?.suggest(r, "dismiss") }
                    for b in [g, l, x] { b.isEnabled = !busy }
                    buttons["rules:global:\(id)"] = g; buttons["rules:local:\(id)"] = l; buttons["rules:dismiss:\(id)"] = x
                    right = [g, l, x]
                }
            default: break
            }
        }
        let main = vstack(col, spacing: 5)
        main.alignment = .leading
        // The words take the row's width, the buttons at its right edge (the picture's Edit, Undo).
        main.setContentHuggingPriority(.init(1), for: .horizontal)
        main.setContentCompressionResistancePriority(.init(250), for: .horizontal)
        let btns = right.isEmpty ? nil : hstack(right, spacing: 6)
        btns?.setContentHuggingPriority(.required, for: .horizontal)
        btns?.setContentCompressionResistancePriority(.required, for: .horizontal)
        // A stack's own hugging (NSStackView's, not the view's content hugging): the buttons as wide as they are, the
        // words' column taking the rest.
        btns?.setHuggingPriority(.required, for: .horizontal)
        main.setHuggingPriority(.init(1), for: .horizontal)
        // The mark at the left, the buttons at the row's right edge, the words taking all the room between (they wrap only
        // when that is too narrow): laid out by hand, as a stack keeps its views packed at its leading edge.
        let row = Flipped()
        row.translatesAutoresizingMaskIntoConstraints = false
        let mark = rowMark(kind)
        for v in [mark, main, btns].compactMap({ $0 }) { v.translatesAutoresizingMaskIntoConstraints = false; row.addSubview(v) }
        var cs: [NSLayoutConstraint] = [
            mark.leadingAnchor.constraint(equalTo: row.leadingAnchor, constant: 18), mark.topAnchor.constraint(equalTo: row.topAnchor, constant: 14),
            main.leadingAnchor.constraint(equalTo: mark.trailingAnchor, constant: 14), main.topAnchor.constraint(equalTo: row.topAnchor, constant: 14),
            main.bottomAnchor.constraint(lessThanOrEqualTo: row.bottomAnchor, constant: -14),
            mark.bottomAnchor.constraint(lessThanOrEqualTo: row.bottomAnchor, constant: -14),
        ]
        if let b = btns {
            cs += [b.trailingAnchor.constraint(equalTo: row.trailingAnchor, constant: -18), b.topAnchor.constraint(equalTo: row.topAnchor, constant: 14),
                   main.trailingAnchor.constraint(equalTo: b.leadingAnchor, constant: -14), b.bottomAnchor.constraint(lessThanOrEqualTo: row.bottomAnchor, constant: -14)]
        } else {
            cs.append(main.trailingAnchor.constraint(equalTo: row.trailingAnchor, constant: -18))
        }
        // As tall as its tallest, no taller.
        let tight = row.heightAnchor.constraint(equalToConstant: 0)
        tight.priority = .init(240)
        cs.append(tight)
        NSLayoutConstraint.activate(cs)
        let box = Box(fill: s.lit == id ? "work-t" : nil, radius: 0)
        box.addSubview(row)
        row.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([row.leadingAnchor.constraint(equalTo: box.leadingAnchor), row.trailingAnchor.constraint(equalTo: box.trailingAnchor), row.topAnchor.constraint(equalTo: box.topAnchor), row.bottomAnchor.constraint(equalTo: box.bottomAnchor)])
        if kind == "decision" && !back && s.lit != id { box.rawFill = Design.color("ok").withAlphaComponent(0.05) }
        box.setAccessibilityElement(true)
        box.setAccessibilityRole(.group)
        box.setAccessibilityLabel([t("rules.kind.\(kind)"), r["text"] as? String, r["scopeName"] as? String, back ? t("rules.takenBack") : nil].compactMap { $0 }.joined(separator: ", "))
        s.ruleRows[id] = box
        return box
    }

    // MARK: editing in place

    private func editBox(_ st: HubState, _ r: [String: Any], _ projects: [[String: Any]]) -> NSView {
        let id = r["id"] as? String ?? ""
        let kind = r["kind"] as? String ?? "rule"
        let key = "rules:edit:\(id)"
        let box = ruleBox(key, t(kind == "rule" ? "rules.addRulePh" : "dec.quoteHint"), value: r["text"] as? String ?? "") { [weak self] in self?.saveEdit(r) }
        let save = DK.button(t("rules.save"), .primary, big: false) { [weak self] in self?.saveEdit(r) }
        save.isEnabled = !deskPages.busy.contains("rules:\(id)")
        let cancel = DK.button(t("rules.cancel"), .normal, big: false) { [weak self] in self?.deskPages.texts[key] = nil; self?.rulesEdit(nil) }
        buttons["rules:editSave:\(id)"] = save; buttons["rules:editCancel:\(id)"] = cancel
        var foot: [NSView?] = []
        if kind == "decision" {
            let chosen = deskPages.texts["rules:editProject:\(id)"] ?? ((r["projects"] as? [String])?.first ?? "")
            foot = [fixedLabel(t("rules.for"), Fonts.pt(13), "tx2"), projectPopup(projects, st, chosen: chosen) { [weak self] pid in
                guard let self else { return }
                self.deskPages.texts["rules:editProject:\(id)"] = pid; self.signature = ""; self.update(self.current)
            }]
        } else {
            // The whole file, in the person's editor (the old page's Open): the global one under his home, a project's in
            // its folder.
            let rel = r["path"] as? String ?? ""
            let abs: String? = rel.hasPrefix("~/") ? (NSHomeDirectory() as NSString).appendingPathComponent(String(rel.dropFirst(2)))
                : ((r["projects"] as? [String])?.first).flatMap { st.project($0)?.folder }.map { ($0 as NSString).appendingPathComponent(rel) }
            let open: NSView? = abs.map { a in
                let l = RButton(t("rules.openFile"), .link) { [weak self] in self?.log.append("rules open file"); Outside.openFile(a) }.sizedText(12.5)
                l.titleColor = "work"
                buttons["rules:openFile:\(id)"] = l
                return l
            }
            foot = [DK.small(t("rules.editNote", ["path": rel]), "tx3", 12.5), open]
        }
        let f = hstack(foot + [spring(), cancel, save], spacing: 8)
        f.alignment = .centerY
        let v = vstack([box, f], spacing: 8)
        v.alignment = .leading
        for x in v.arrangedSubviews { x.widthAnchor.constraint(equalTo: v.widthAnchor).isActive = true }
        v.setContentHuggingPriority(.init(1), for: .horizontal)
        return v
    }

    private func saveEdit(_ r: [String: Any]) {
        let s = deskPages
        let id = r["id"] as? String ?? ""
        let key = "rules:edit:\(id)"
        let words = (s.texts[key] ?? r["text"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !words.isEmpty else { nudge(key, t(r["kind"] as? String == "rule" ? "rules.writeFirst" : "dec.quoteNeeded")); return }
        s.busy.insert("rules:\(id)")
        log.append("rules save edit \(id)")
        let rule = r["kind"] as? String == "rule"
        var body: [String: Any] = rule ? ["id": id, "text": words] : ["id": id, "quote": words]
        if !rule, let p = s.texts["rules:editProject:\(id)"] { body["project"] = p }
        host?.hub.post(rule ? "/api/rules/edit" : "/api/decisions/edit", body) { [weak self] code, j in
            guard let self else { return }
            s.busy.remove("rules:\(id)")
            if code == 200 {
                s.texts[key] = nil; s.texts["rules:editProject:\(id)"] = nil; s.editing = nil
                self.said(rule ? t("rules.edited", ["target": j["target"] as? String ?? ""]) : t("dec.edited"))
            } else { self.failed(key, j["error"] as? String ?? "\(code)") }
            self.fetchRules(force: true)
            self.signature = ""; self.update(self.current)
        }
    }

    // MARK: Undo, through the ledger

    /// Undo: the decision taken back at once (the ledger's Undo inside an agent's minute, Remove after it); agents stop
    /// reading it. It stays crossed out in its place, with Bring it back, until the page is left.
    func takeBack(_ r: [String: Any]) {
        let s = deskPages
        let id = r["id"] as? String ?? ""
        let live = (r["undoUntil"] as? String).flatMap { When.date($0) }.map { $0 > When.now() } ?? false
        let at = (s.rules?["rows"] as? [[String: Any]] ?? []).firstIndex { $0["id"] as? String == id } ?? 0
        s.busy.insert("rules:\(id)")
        log.append("rules undo \(id) \(live ? "undo" : "remove")")
        signature = ""; update(current)
        host?.hub.post(live ? "/api/decisions/undo" : "/api/decisions/remove", ["id": id]) { [weak self] code, j in
            guard let self else { return }
            s.busy.remove("rules:\(id)")
            if code == 200 {
                s.takenBack[id] = ["row": r, "at": at]
                self.said(t("rules.takenBackToast"))
            } else { self.failed("rules:row:\(id)", j["error"] as? String ?? "\(code)") }
            self.fetchRules(force: true)
            self.signature = ""; self.update(self.current)
        }
    }

    /// Bring it back: the same words, project and scope written to the ledger again, replacing what they replaced.
    private func bringBack(_ r: [String: Any]) {
        let s = deskPages
        let id = r["id"] as? String ?? ""
        var body: [String: Any] = ["quote": r["text"] as? String ?? ""]
        if let p = (r["projects"] as? [String])?.first { body["project"] = p }
        if let sc = r["scope"] as? String { body["scope"] = sc }
        let reps = (r["replaces"] as? [[String: Any]] ?? []).compactMap { $0["id"] as? String }
        if !reps.isEmpty { body["overrides"] = reps }
        log.append("rules bring back \(id)")
        host?.hub.post("/api/decisions/add", body) { [weak self] code, j in
            guard let self else { return }
            if code == 200 { s.takenBack[id] = nil; self.said(t("rules.broughtBack")) } else { self.failed("rules:row:\(id)", j["error"] as? String ?? "\(code)") }
            self.fetchRules(force: true)
            self.signature = ""; self.update(self.current)
        }
    }

    // MARK: Suggested

    private func repeatPreview(_ r: [String: Any]) -> NSView {
        let id = r["id"] as? String ?? ""
        let p = r["preview"] as? [String: Any] ?? [:]
        var rowsV: [NSView?] = []
        if let now = p["now"] as? String, !now.isEmpty {
            let old = DK.text(now, 13, "tx2")
            old.text.attributedStringValue = NSAttributedString(string: now, attributes: [.font: Fonts.pt(13), .foregroundColor: Design.color("tx2"), .strikethroughStyle: NSUnderlineStyle.single.rawValue])
            rowsV.append(vstack([DK.small(p["nowLabel"] as? String ?? t("pg.ruleNow"), "tx3", 12), old], spacing: 3))
        }
        rowsV.append(vstack([DK.small(p["nextLabel"] as? String ?? t("pg.willSay"), "tx3", 12), DK.text(p["next"] as? String ?? r["rule"] as? String ?? "", 13.5, "tx")], spacing: 3))
        let save = DK.button(t("pg.save"), .primary, big: false) { [weak self] in self?.suggest(r, r["action"] as? String ?? "add") }
        save.isEnabled = !deskPages.busy.contains("rules:\(id)")
        let cancel = DK.button(t("pg.cancel"), .normal, big: false) { [weak self] in
            guard let self else { return }
            self.deskPages.openRepeat = nil; self.signature = ""; self.update(self.current)
        }
        buttons["rules:suggestSave:\(id)"] = save; buttons["rules:suggestCancel:\(id)"] = cancel
        rowsV.append(hstack([spring(), cancel, save], spacing: 8))
        let card = DK.card(rowsV, spacing: 10, fill: "card", ring: "sep", radius: 10, pad: 14)
        return card
    }

    /// A suggestion answered: a repeat's (its own action, or Not now) or a memory rule's (Every project, This project,
    /// Not a rule).
    private func suggest(_ r: [String: Any], _ action: String) {
        let s = deskPages
        let id = r["id"] as? String ?? ""
        let repeatRow = r["from"] as? String == "repeat"
        let enc = id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? id
        s.busy.insert("rules:\(id)")
        log.append("rules suggest \(id) \(action)")
        signature = ""; update(current)
        host?.hub.post(repeatRow ? "/api/repeats/\(enc)" : "/api/rules/\(enc)", ["action": action]) { [weak self] code, j in
            guard let self else { return }
            s.busy.remove("rules:\(id)")
            if code == 200 {
                s.openRepeat = nil
                let target = (j["target"] as? [String] ?? []).joined(separator: t("pg.and"))
                self.said(action == "notnow" ? t("rules.hiddenUntil") : action == "dismiss" ? t("pg.rememberedNot") : t(j["already"] as? Bool == true ? "rules.already" : "rules.written", ["target": target]))
            } else { self.failed("rules:row:\(id)", j["error"] as? String ?? "\(code)") }
            self.fetchRules(force: true)
            self.signature = ""; self.update(self.current)
        }
    }
}

extension DeskView {
    /// A quiet button with its edge drawn (the pictures' Edit, Park, Not a rule): no fill, a 1 pt ring.
    static func outlined(_ title: String, run: @escaping () -> Void) -> RButton {
        // .quiet: Ravenry's ringed button (RButton.updateLayer draws its 1 pt edge in sep).
        DK.button(title, .quiet, big: false, run: run)
    }
}

extension RButton {
    /// Kept in the Desk's buttons under a name (the self-test presses it).
    func registered(in d: DeskView, _ key: String) -> RButton { d.buttons[key] = self; return self }
}
