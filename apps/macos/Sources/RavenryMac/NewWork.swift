// New work, as a sheet over the Desk (phase 1: the simple one; the full
// composer of the pictures comes later). One sentence and a project go to
// the planner the board already has (hub/server/planner.mjs: POST
// /api/plan/draft); the drafted steps show here, with the planner's
// questions as buttons (POST /api/plan/edit). Start writes the plan beside
// any plan that runs (POST /api/plan/start, alongside), and the plan is a
// piece of work from then on (hub/server/works.mjs). "Change it in the plan
// page" opens the same draft in today's plan page, for everything else.
//
// New work handles a new project too (the person's picture A, 2026-12-12): the In menu ends with New project...;
// picked, the strip Talk draws for one (ProjectStrip.swift) shows under it: the name, filled in from the sentence
// and his to change, and the new folder in the projects folder with Change. Draft the plan sends the name with the
// sentence (POST /api/plan/draft, newProject): the hub makes the project as Talk's Make the project does, then drafts
// the plan in it. A refusal makes nothing and is said in the strip; a draft that fails after the project was made
// leaves it made, picked in the menu as a project there is.
//
// A plan left unfinished in the project picked shows right here, with its title (2027-01-02: a newcomer was sent to
// another page to finish or discard one): Open this plan shows its steps and Start, Start over throws it away and
// drafts the sentence typed. Nothing else throws it away: Cancel does for the plan this sheet drafted itself, and
// closing any other way (Esc, a session opened from a notice) keeps it.

import AppKit

final class NewWorkSheet: Box {
    let hub: HubClient
    var onClose: (() -> Void)?
    var onStarted: ((String, String?) -> Void)?
    var onOpenPlan: ((String) -> Void)?
    var toast: ((String) -> Void)?
    private let dim = Box()
    private let card = Box(fill: "sheet", ring: "sheet-ring", radius: 16)
    private let body = StackScroll(spacing: 16, insets: NSEdgeInsets(top: 32, left: 36, bottom: 16, right: 36))
    /// Cancel, Draft or Start: at the card's foot, never scrolled away.
    private let foot = Flipped()
    static let footH: CGFloat = 78
    private let sentence = DeskField(t("newWork.placeholder"))
    private let projects = NSPopUpButton(frame: .zero, pullsDown: false)
    private var listed: [(id: String, name: String)] = []
    /// New project... picked: the strip's name and folder, and Draft the plan makes the project first.
    private(set) var newMode = false
    private let npName = ProjectStrip.nameField("")
    /// Typed by the person: the sentence no longer fills it.
    private var npEdited = false
    /// The projects folder as the hub says it ("~/Projects", GET /api/project/folders), and Change's folder for this one.
    private var npRoot = "~/Projects"
    private(set) var npParent: String?
    private var npDirLabel: NSTextField?
    private(set) var npRefused: String?
    /// The project Draft the plan made (its id, name and folder), for the self-test.
    private(set) var made: [String: Any]?
    /// Finder's own dialog for Change (the folder the new one goes in), as New project's; the self-test answers it.
    lazy var chooseFolder: (@escaping (String?) -> Void) -> Void = { [weak self] done in
        let p = NSOpenPanel()
        p.canChooseFiles = false
        p.canChooseDirectories = true
        p.canCreateDirectories = true
        p.allowsMultipleSelection = false
        p.prompt = t("np.chooseHere")
        if let w = self?.window { p.beginSheetModal(for: w) { r in done(r == .OK ? p.url?.path : nil) } }
        else if options.offscreen { done(nil) } // never a panel on the screen of a run off every screen
        else { p.begin { r in done(r == .OK ? p.url?.path : nil) } }
    }
    private var draft: [String: Any]?
    /// The draft is this sheet's (it started it): Cancel throws it away.
    private var mine = false
    /// The unfinished plan the project picked has already, shown with its two buttons while the sentence is written.
    private var left: [String: Any]?
    /// Cancel pressed: a draft asked for and not answered yet goes as it comes.
    private var cancelled = false
    private var phase = "write"
    private var timer: Timer?
    private var error: String?
    /// For the self-test.
    private(set) var buttons: [String: RButton] = [:]
    @Capped private(set) var log: [String] = []

    init(hub: HubClient, project: String?) {
        self.hub = hub
        super.init(fill: nil)
        dim.rawFill = NSColor(white: 0, alpha: 0.55)
        card.dropShadow = true
        for v in [dim, card] { v.translatesAutoresizingMaskIntoConstraints = true; addSubview(v) }
        card.addSubview(body)
        card.addSubview(foot)
        // One line that scrolls sideways: a sentence, never a page (a wrapping field in the scrolled stack looped its layout).
        sentence.font = Fonts.pt(18)
        sentence.setAccessibilityLabel(t("newWork.head"))
        sentence.onSubmit = { [weak self] _ in if self?.phase == "write" { self?.draftIt() } }
        // The name follows the sentence until the person types his own.
        sentence.onChange = { [weak self] v in
            guard let self, self.newMode, !self.npEdited else { return }
            self.npName.stringValue = NewWorkSheet.name(from: v)
            self.npFollow()
        }
        npName.onChange = { [weak self] _ in self?.npEdited = true; self?.npFollow() }
        npName.onSubmit = { [weak self] _ in if self?.phase == "write" { self?.draftIt() } }
        // The projects a plan can live in: one with a brief, or one of this Mac, whose brief the hub starts when the
        // plan is written (create.ensureBrief).
        let st = hub.state
        let list = (st?.projects ?? []).filter { ($0.brief != nil || $0.machine == nil) && $0.raw["unowned"] as? Bool != true }
        listed = list.map { ($0.id, $0.name) }
        fillMenu()
        projects.target = self
        projects.action = #selector(picked)
        projects.font = Fonts.pt(13)
        if let p = project { projects.pick(id: p) }
        projects.setAccessibilityLabel(t("newWork.project"))
        hub.get("/api/project/folders") { [weak self] code, j in
            guard let self, code == 200, let r = j["projectsRoot"] as? String, !r.isEmpty else { return }
            self.npRoot = r
            self.npFollow()
        }
        // No project yet: New project... is all the menu has, picked from the start.
        if list.isEmpty { newMode = true; _ = projects.selectItem(withTag: -2) }
        setAccessibilityRole(.group)
        setAccessibilityLabel(t("newWork.title"))
    }
    required init?(coder: NSCoder) { fatalError() }

    /// The In menu: the projects, each row carrying its id, then a line and New project... (the picture A1); the hidden
    /// "New project" is what the menu shows once picked.
    private func fillMenu() {
        projects.removeAllItems()
        for (p, title) in zip(listed, PickMenu.titles(listed)) { projects.addRow(title, id: p.id) }
        if !listed.isEmpty { projects.menu?.addItem(.separator()) }
        let np = NSMenuItem(title: t("newWork.newProjectMenu"), action: nil, keyEquivalent: "")
        np.tag = -1
        projects.menu?.addItem(np)
        let shown = NSMenuItem(title: t("newWork.newProject"), action: nil, keyEquivalent: "")
        shown.tag = -2
        shown.isHidden = true
        projects.menu?.addItem(shown)
        projects.selectItem(at: 0)
    }

    override func layout() {
        super.layout()
        dim.frame = bounds
        let w = min(820, bounds.width - 80), h = min(680, bounds.height - 60)
        card.frame = NSRect(x: (bounds.width - w) / 2, y: max(24, (bounds.height - h) / 2), width: w, height: h)
        body.frame = NSRect(x: 0, y: 0, width: card.bounds.width, height: max(10, card.bounds.height - NewWorkSheet.footH))
        foot.frame = NSRect(x: 0, y: card.bounds.height - NewWorkSheet.footH, width: card.bounds.width, height: NewWorkSheet.footH)
    }
    override func mouseDown(with e: NSEvent) {}

    var project: String? { newMode ? nil : projects.pickedId }

    func start() {
        draw()
        window?.makeFirstResponder(sentence)
        lookForLeft()
    }

    /// The sentence typed, for the self-test.
    func type(_ s: String) { sentence.stringValue = s; sentence.onChange?(s) }
    func choose(project id: String) { if projects.pick(id: id) { picked() } }
    /// For the self-test: the In menu, the name's field and its folder line as drawn.
    var inMenu: NSPopUpButton { projects }
    var nameField: DeskField { npName }
    var sentenceField: DeskField { sentence }
    var folderLine: String? { npDirLabel?.stringValue }

    /// A project's name from the sentence: its first words before the verb, as a person would name it ("The garden
    /// planner shows this week's watering" -> "Garden planner"). Leading articles and pronouns go; it stops at a word
    /// that joins or acts (that, with, can, is, shows, ...) and keeps three words at most. His to change.
    static func name(from sentence: String) -> String {
        let skip: Set<String> = ["the", "a", "an", "my", "our", "your", "their", "his", "her", "its", "this", "that", "these", "those", "i", "we", "you", "they", "it", "there", "when", "once", "every", "each", "all"]
        let stop: Set<String> = ["that", "which", "who", "where", "when", "with", "without", "for", "from", "to", "on", "in", "into", "at", "by", "of", "and", "or", "but", "so", "as", "than", "can", "could", "should", "would", "will", "must", "may", "might", "shall", "is", "are", "was", "were", "be", "been", "being", "has", "have", "had", "does", "do", "did", "gets", "get", "lets", "let", "makes", "make", "works", "work", "runs", "run", "shows", "show", "says", "say", "sends", "send", "tells", "tell", "keeps", "keep", "now", "no", "not", "never", "always", "only", "also", "just", "still", "again"]
        let words = sentence.split(whereSeparator: { $0.isWhitespace }).map { String($0).trimmingCharacters(in: CharacterSet.punctuationCharacters.subtracting(CharacterSet(charactersIn: "-'"))) }.filter { !$0.isEmpty }
        var out: [String] = []
        var i = 0
        while i < words.count, skip.contains(words[i].lowercased()) { i += 1 }
        while i < words.count, out.count < 3 {
            let w = words[i], lw = w.lowercased()
            if stop.contains(lw) || lw.contains("'") { break }
            // A verb in its -s form after the subject's words ("planner shows", "app sends"): the name ends before it.
            if out.count >= 1, lw.count > 3, lw.hasSuffix("s"), !lw.hasSuffix("ss"), !lw.hasSuffix("us"), !lw.hasSuffix("is"), w == lw { break }
            out.append(w)
            i += 1
        }
        // No subject before the verb ("I can track my runs on the watch"): the words after it, to the first joining word.
        if out.isEmpty {
            let joins: Set<String> = ["that", "which", "who", "where", "when", "with", "without", "for", "from", "to", "on", "in", "into", "at", "by", "of", "and", "or", "but", "so", "as", "than"]
            i = 0
            while i < words.count, skip.contains(words[i].lowercased()) || stop.contains(words[i].lowercased()) { i += 1 }
            while i < words.count, out.count < 3 {
                let lw = words[i].lowercased()
                if joins.contains(lw) || lw.contains("'") { break }
                if !skip.contains(lw) { out.append(words[i]) }
                i += 1
            }
        }
        guard let first = out.first else { return "" }
        // The first word starts with a capital; the others stay as he wrote them.
        out[0] = first.prefix(1).uppercased() + first.dropFirst()
        return out.joined(separator: " ")
    }

    // MARK: New project...

    @objc private func picked() {
        let tag = projects.selectedItem?.tag ?? 0
        if tag == -1 || tag == -2 {
            if !newMode { log.append("new project picked") }
            newMode = true
            _ = projects.selectItem(withTag: -2)
            if !npEdited { npName.stringValue = NewWorkSheet.name(from: sentence.stringValue) }
            error = nil
            left = nil
            draw()
            window?.makeFirstResponder(npName)
            npName.currentEditor()?.selectedRange = NSRange(location: (npName.stringValue as NSString).length, length: 0)
        } else if newMode {
            newMode = false
            npRefused = nil
            draw()
        }
        lookForLeft()
    }

    /// The folder line follows the name; a refusal goes once the name or the folder changed.
    private func npFolder() -> String {
        let name = npName.stringValue.trimmingCharacters(in: .whitespaces)
        return ProjectStrip.folder(npParent.map { NewWorkSheet.tilde($0) } ?? npRoot, name)
    }
    private func npFollow() {
        if let l = npDirLabel { l.stringValue = npFolder(); l.toolTip = l.stringValue; l.setAccessibilityLabel(l.stringValue) }
        if npRefused != nil {
            // The refusal goes; the caret stays where he is typing.
            let sel = npName.currentEditor()?.selectedRange
            npRefused = nil
            draw()
            window?.makeFirstResponder(npName)
            if let sel, let ed = npName.currentEditor(), sel.location + sel.length <= (ed.string as NSString).length { ed.selectedRange = sel }
        }
    }
    static func tilde(_ p: String) -> String {
        let h = NSHomeDirectory()
        return p == h ? "~" : p.hasPrefix(h + "/") ? "~" + p.dropFirst(h.count) : p
    }
    private func changeFolder() {
        chooseFolder { [weak self] path in
            guard let self, let path else { return }
            self.npParent = path
            self.log.append("folder \(path)")
            self.npFollow()
        }
    }

    /// Talk's strip, under the menu: the name, the folder with Change, why it was refused.
    private func npStrip(width: CGFloat) -> NSView {
        npName.isEditable = phase == "write"
        let change = DK.button(t("newWork.npChange"), .link, big: false) { [weak self] in self?.changeFolder() }
        change.isEnabled = phase == "write"
        buttons["npChange"] = change
        let (row, l) = ProjectStrip.folderRow(npFolder(), extra: t("talk.npNewFolder"), change: change)
        npDirLabel = l
        var parts: [NSView?] = [npName.boxedField(), row]
        // One line under the folder, as the picture A3 has it: the folder line's size, the strip's whole width.
        if let r = npRefused { parts.append(ProjectStrip.refusal(r, maxWidth: width - 43, size: 12).row) }
        return ProjectStrip.box(parts, width: width)
    }

    private func draw() {
        buttons = [:]
        let inLabel = fixedLabel(t("newWork.project"), Fonts.pt(13.5), "tx2")
        var rows: [NSView] = [vstack([label(t("newWork.head"), Fonts.pt(24, .bold)),
                                      wellBox(sentence)], spacing: 10),
                              hstack([inLabel, projects, spring()], spacing: 10)]
        sentence.isEditable = phase == "write"
        projects.isEnabled = phase == "write"
        npDirLabel = nil
        if newMode {
            // Under the menu, from the menu's left edge (the picture A2).
            let indent = ceil(inLabel.intrinsicContentSize.width) + 10
            let inner = max(320, min(820, bounds.width - 80) - 72)
            rows.append(hstack([npStrip(width: min(530, inner - indent)), spring()], spacing: 0, insets: NSEdgeInsets(top: 0, left: indent, bottom: 0, right: 0)))
        }
        // Its words whole, on as many lines as they take, the dot beside the first.
        func said(_ key: String) -> NSView {
            let dot = vstack([DK.dot("work")], spacing: 0, insets: NSEdgeInsets(top: 5, left: 0, bottom: 0, right: 0))
            dot.setContentHuggingPriority(.required, for: .horizontal)
            let row = hstack([dot, DK.text(t(key), 13.5, "tx2")], spacing: 10)
            row.alignment = .top
            return row
        }
        switch phase {
        case "write":
            rows.append(left.map(leftCard) ?? said("newWork.how"))
        case "drafting":
            rows.append(said(newMode ? "newWork.making" : "newWork.drafting"))
        default:
            if let d = draft { rows += draftRows(d) }
        }
        if let e = error { rows.append(DK.text(e, 13, "bad")) }
        let cancel = DK.button(t("newWork.cancel")) { [weak self] in self?.cancel() }
        buttons["cancel"] = cancel
        var foot: [NSView?] = [spring(), cancel]
        if phase == "write", left == nil {
            let go = DK.button(t("newWork.draft"), .primary) { [weak self] in self?.draftIt() }
            buttons["draft"] = go
            foot.append(go)
        } else if phase == "drafted", let pid = project {
            let change = DK.button(t("newWork.planPage")) { [weak self] in self?.onOpenPlan?(pid) }
            buttons["planPage"] = change
            let go = DK.button(t("newWork.start"), .primary) { [weak self] in self?.startIt() }
            go.isEnabled = draft?["canStart"] as? Bool ?? false
            buttons["start"] = go
            foot.insert(change, at: 0)
            foot.append(go)
        }
        self.foot.subviews.forEach { $0.removeFromSuperview() }
        let line = Box(fill: "sep")
        line.frame = NSRect(x: 0, y: 0, width: self.foot.bounds.width, height: 1)
        line.autoresizingMask = [.width]
        self.foot.addSubview(line)
        let h = hstack(foot, spacing: 12, insets: NSEdgeInsets(top: 0, left: 36, bottom: 0, right: 36))
        h.translatesAutoresizingMaskIntoConstraints = false
        self.foot.addSubview(h)
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: self.foot.leadingAnchor), h.trailingAnchor.constraint(equalTo: self.foot.trailingAnchor), h.centerYAnchor.constraint(equalTo: self.foot.centerYAnchor)])
        body.set(rows)
    }

    /// The unfinished plan: that there is one, its title (its sentence while it is still drafted), and the two ways on.
    private func leftCard(_ d: [String: Any]) -> NSView {
        let title = [d["title"], d["goal"]].compactMap { $0 as? String }.first { !$0.isEmpty } ?? ""
        let open = DK.button(t("newWork.openPlan"), .primary, big: false) { [weak self] in self?.openLeft() }
        let over = DK.button(t("newWork.startOver"), .normal, big: false) { [weak self] in self?.startOver() }
        buttons["openPlan"] = open
        buttons["startOver"] = over
        return DK.card([DK.text(t(NewWorkSheet.busy(d) ? "newWork.leftBusy" : "newWork.left"), 13.5, "tx2"), DK.text(title, 17, "tx", .semibold), buttonRow([open, over], spacing: 8)], spacing: 10, fill: "card", ring: nil, radius: 12, pad: 14)
    }

    private func draftRows(_ d: [String: Any]) -> [NSView] {
        var out: [NSView] = []
        if let title = d["title"] as? String, !title.isEmpty { out.append(label(title, Fonts.pt(17, .semibold))) }
        if let r = d["reply"] as? String, !r.isEmpty { out.append(DK.text(r, 13.5, "tx2")) }
        let kinds = ["do": t("newWork.kindDo"), "done": t("newWork.kindDone"), "branch": t("newWork.kindBranch"), "gate": t("newWork.kindGate")]
        let steps = (d["steps"] as? [[String: Any]] ?? []).map { s -> NSView in
            let k = s["kind"] as? String ?? "do"
            // The kind in a column of its own, the step's words beside it on the same line.
            let kl = fixedLabel(kinds[k] ?? k, Fonts.pt(12.5, .semibold), k == "done" ? "ok" : k == "gate" ? "you" : "tx2")
            kl.widthAnchor.constraint(equalToConstant: 84).isActive = true
            let r = hstack([kl, label(s["text"] as? String ?? "", Fonts.pt(13.5), "tx", lines: 2)], spacing: 10)
            r.alignment = .firstBaseline
            return r
        }
        out.append(DK.card(steps, spacing: 8, fill: "card", ring: nil, radius: 12, pad: 14))
        // The questions still open, numbered from 0 (q0 is always the next one to answer).
        let open = (d["questions"] as? [[String: Any]] ?? []).filter { $0["answer"] == nil || $0["answer"] is NSNull }
        for (qi, q) in open.enumerated() {
            let qid = q["id"] as? String ?? ""
            let opts = (q["options"] as? [String] ?? []).enumerated().map { n, o -> NSView in
                let b = DK.button(o, .normal, big: false) { [weak self] in self?.answer(qid, o) }
                buttons["q\(qi):\(n)"] = b
                return b
            }
            out.append(DK.card([DK.text(q["text"] as? String ?? "", 14, "tx", .semibold), buttonRow(opts, spacing: 8)], spacing: 10, fill: "you-t", ring: nil, radius: 12, pad: 14))
        }
        return out
    }

    // MARK: the planner

    private static func busy(_ d: [String: Any]) -> Bool { d["busy"] != nil && !(d["busy"] is NSNull) && (d["busy"] as? Bool ?? true) }
    private func draftPath(_ pid: String) -> String { "/api/plan/draft?projectId=\(pid.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? pid)" }

    /// Drawn again with the caret left where the person is typing.
    private func redraw() {
        let box = [sentence, npName].first { $0.currentEditor() != nil }
        let sel = box?.currentEditor()?.selectedRange
        draw()
        if let box, box.isEditable {
            window?.makeFirstResponder(box)
            if let sel, let ed = box.currentEditor(), NSMaxRange(sel) <= (ed.string as NSString).length { ed.selectedRange = sel }
        }
    }

    /// Whether the project picked has an unfinished plan: being drafted, or with steps not started (the hub's own rule).
    private func lookForLeft() {
        timer?.invalidate()
        guard phase == "write", superview != nil else { return }
        guard let pid = project else { takeLeft(nil); return }
        hub.get(draftPath(pid)) { [weak self] code, j in
            guard let self, self.phase == "write", self.project == pid, code == 200 else { return }
            self.takeLeft(j["draft"] as? [String: Any])
        }
    }
    private func takeLeft(_ d: [String: Any]?) {
        let d = d.flatMap { NewWorkSheet.busy($0) || !($0["steps"] as? [Any] ?? []).isEmpty ? $0 : nil }
        func sig(_ d: [String: Any]?) -> String { d.map { "\($0["id"] as? String ?? "") \(NewWorkSheet.busy($0)) \($0["title"] as? String ?? "")" } ?? "" }
        let changed = sig(d) != sig(left)
        left = d
        if changed { log.append("unfinished plan: \(d.map { $0["title"] as? String ?? "being drafted" } ?? "none")"); error = nil; redraw() }
        // Still being drafted: its title once it has one.
        if let d, NewWorkSheet.busy(d) { timer?.invalidate(); timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: false) { [weak self] _ in self?.lookForLeft() } }
    }

    /// Open this plan: its steps, its questions and Start, here; the box says the sentence it was drafted from.
    private func openLeft() {
        guard let d = left else { return }
        log.append("open the unfinished plan \(d["id"] as? String ?? "")")
        left = nil
        mine = false
        error = nil
        if let g = d["goal"] as? String, !g.isEmpty { sentence.stringValue = g }
        phase = "drafting"
        draw()
        poll()
        read()
    }

    /// Start over: the unfinished plan is thrown away, and the sentence typed is drafted in its place.
    private func startOver() {
        guard let d = left else { return }
        let goal = sentence.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !goal.isEmpty else { error = t("newWork.noSentence"); draw(); window?.makeFirstResponder(sentence); return }
        ask(goal, over: d["id"] as? String)
    }

    private func draftIt() {
        let goal = sentence.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        if newMode { makeAndDraft(goal); return }
        guard project != nil else { error = t("newWork.noProject"); draw(); return }
        guard !goal.isEmpty else { error = t("newWork.noSentence"); draw(); return }
        // Return with an unfinished plan shown: its two buttons are the way on.
        if left != nil { return }
        ask(goal, over: nil)
    }

    /// The plan drafted from `goal`; `over`: the unfinished plan the person threw away for it. The hub never writes over
    /// one it was not told of: it answers with that plan, shown here.
    private func ask(_ goal: String, over: String?) {
        guard let pid = project else { return }
        error = nil
        timer?.invalidate()
        phase = "drafting"
        draw()
        log.append("draft \(pid): \(goal)\(over == nil ? "" : " (over the unfinished one)")")
        var body: [String: Any] = ["projectId": pid, "goal": goal]
        if let over { body["over"] = over }
        hub.post("/api/plan/draft", body) { [self] code, j in
            if cancelled { if code == 200 { discard(pid) }; return }
            if code == 200 { left = nil }
            if code != 200, j["code"] as? String == "unfinished", let d = j["draft"] as? [String: Any] { self.phase = "write"; self.left = nil; self.takeLeft(d); return }
            if code != 200 { self.phase = "write"; self.error = j["error"] as? String ?? "\(code)"; self.draw(); return }
            self.mine = true
            self.poll()
        }
    }

    /// Draft the plan with New project... picked: the name (and Change's folder) with the sentence; the hub makes the
    /// project, then drafts in it. Refused: said in the strip, nothing made. Made but not drafted: it stays, picked.
    private func makeAndDraft(_ goal: String) {
        let name = npName.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !goal.isEmpty else { error = t("newWork.noSentence"); draw(); return }
        guard !name.isEmpty else { npRefused = t("talk.npNameFirst"); draw(); window?.makeFirstResponder(npName); return }
        error = nil
        npRefused = nil
        phase = "drafting"
        draw()
        var np: [String: Any] = ["name": name]
        if let p = npParent { np["parentFolder"] = p }
        log.append("make \(name) in \(npFolder()): \(goal)")
        hub.post("/api/plan/draft", ["goal": goal, "newProject": np]) { [self] code, j in
            if cancelled { if code == 200, let id = (j["made"] as? [String: Any])?["id"] as? String { discard(id) }; return }
            if let m = j["made"] as? [String: Any], let id = m["id"] as? String {
                // Made: from now on a project there is, picked in the menu (before its line and New project...).
                self.made = m
                let pname = m["name"] as? String ?? name, folder = m["folder"] as? String ?? ""
                self.listed.append((id, pname))
                self.fillMenu()
                self.projects.pick(id: id)
                self.newMode = false
                self.log.append("made \(id) in \(folder)")
                self.toast?(t("newWork.npMadeToast", ["project": pname, "folder": folder]))
                if code == 200 { self.mine = true; self.poll(); self.draw(); return }
                self.phase = "write"
                self.error = t("newWork.npMadeNotDrafted", ["project": pname, "folder": folder, "error": j["error"] as? String ?? "\(code)"])
                self.log.append("made, not drafted \(code)")
                self.draw()
                return
            }
            self.phase = "write"
            let code_ = j["code"] as? String
            if code_ == "exists" { self.npRefused = t("newWork.npTaken", ["slug": j["slug"] as? String ?? DeskTalkPage.slug(name)]) }
            else if code_ == "project" { self.npRefused = t("newWork.npIsProject", ["project": (j["project"] as? [String: Any])?["name"] as? String ?? name]) }
            else { self.npRefused = j["error"] as? String ?? "\(code)" }
            self.log.append("make refused \(code): \(self.npRefused ?? "")")
            self.draw()
        }
    }

    private func poll() {
        timer?.invalidate()
        guard superview != nil else { return }
        timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in self?.read() }
    }

    private func read() {
        guard let pid = project else { return }
        hub.get(draftPath(pid)) { [weak self] code, j in
            guard let self, self.phase == "drafting" else { return }
            guard code == 200, let d = j["draft"] as? [String: Any] else { return }
            if NewWorkSheet.busy(d) { return }
            self.timer?.invalidate()
            self.draft = d
            if let e = d["error"] as? String, !e.isEmpty { self.error = e } else { self.error = nil }
            self.phase = "drafted"
            self.log.append("drafted \(pid): \((d["steps"] as? [Any])?.count ?? 0) steps, \(d["openQuestions"] as? Int ?? 0) questions")
            self.draw()
        }
    }

    private func answer(_ qid: String, _ option: String) {
        guard let pid = project else { return }
        log.append("answer \(qid): \(option)")
        phase = "drafting"
        draw()
        hub.post("/api/plan/edit", ["projectId": pid, "answer": ["id": qid, "option": option]]) { [weak self] code, j in
            guard let self else { return }
            if code != 200 { self.error = j["error"] as? String ?? "\(code)"; self.phase = "drafted"; self.draw(); return }
            self.poll()
        }
    }

    private func startIt() {
        guard let pid = project else { return }
        log.append("start \(pid)")
        buttons["start"]?.isEnabled = false
        hub.post("/api/plan/start", ["projectId": pid, "alongside": true]) { [weak self] code, j in
            guard let self else { return }
            if code == 200 {
                self.mine = false
                self.log.append("started \(pid): \(j["workId"] as? String ?? "")")
                let started = (j["briefStarted"] as? String).map { $0 + " " } ?? ""
                self.toast?(started + t("newWork.started", ["title": j["title"] as? String ?? ""]))
                self.onStarted?(pid, j["workId"] as? String)
            } else {
                // Written but not delivered: the piece of work is there all the same (the hub's words say so).
                self.error = j["error"] as? String ?? "\(code)"
                self.log.append("start \(pid) refused \(code): \(self.error ?? "")")
                if j["written"] != nil { self.mine = false; Board.lastFront?.failed(self.error ?? ""); self.onStarted?(pid, j["workId"] as? String); return }
                self.draw()
            }
        }
    }

    private func discard(_ pid: String) { hub.post("/api/plan/discard", ["projectId": pid]) { _, _ in } }

    /// Cancel: the plan this sheet drafted goes with it; one that was there before stays.
    func cancel() {
        timer?.invalidate()
        cancelled = true
        if mine, let pid = project { discard(pid) }
        log.append("cancel")
        onClose?()
    }

    /// Esc: closed, its plan kept; New work shows it again.
    func close() {
        timer?.invalidate()
        log.append("closed")
        onClose?()
    }

    override func removeFromSuperview() {
        timer?.invalidate()
        super.removeFromSuperview()
    }
}
