// The conversation of the new Desk (the pictures A3a to A3d, A4a, A4b, A6): what was typed in the box, its agent's
// answers, the plan with Start, then the work itself and its questions, all in one place; what was decided in it and
// what is still open at the right. Its data is the hub's (hub/docs/TALKS.md): a row each in the state, one read whole
// while it is open, again when its row moved.

import AppKit

private func str(_ d: [String: Any]?, _ k: String) -> String? { (d?[k] as? String).flatMap { $0.isEmpty ? nil : $0 } }
private func num(_ v: Any?) -> Int { (v as? NSNumber)?.intValue ?? 0 }

/// What the new Desk keeps of its conversations.
final class NDTalks {
    /// The one open in the middle, as last read, and what its row said then.
    var open: String?
    var one: [String: Any]?
    var at = "", reading = false, again = false
    var card: NDTalkCard?
    /// All it said shown, its plan unfolded under it.
    var all = false, plan = false
    /// What a box needs: the agents and their models, the one that answers by default, where new projects go.
    var agents: [[String: Any]] = [], agent: [String: Any] = [:], root = "", readAt = Date.distantPast, asking = false
    /// The box: who answers (nil: the default), its options open, a new project being named.
    var who: (agent: String, model: String?)?
    var options = false, new = false
    var name = "", named = false, parent: String?, label = "", rules = ""
    /// What was refused, by place: "box", or a conversation's id.
    var errors: [String: String] = [:]
    var busy: Set<String> = []
    /// A decided or open line being written again, a conversation being renamed.
    var editing: String?, renaming = false
    /// The last lines of work read, by conversation: a question keeps them in sight while its live ones are gone.
    var lines: [String: [[String: Any]]] = [:]

    var sig: String {
        let o = one
        return [open ?? "", "\(num(o?["rev"]))|\(at)|\(all)|\(plan)|\(options)|\(new)|\(label)|\(parent ?? "")|\(who?.agent ?? "")|\(who?.model ?? "")|\(agents.count)|\(str(agent, "id") ?? "")|\(root)|\(editing ?? "")|\(renaming)",
                errors.map { "\($0.key)=\($0.value)" }.sorted().joined(separator: ","), busy.sorted().joined(separator: ",")].joined(separator: "\u{2}")
    }
    /// The new project's form emptied once it is sent.
    func clear() { options = false; new = false; name = ""; named = false; parent = nil; label = ""; rules = ""; errors["box"] = nil }

    /// The name a sentence gives a project, as the hub names one (talks.mjs nameFrom): "Make a packing list I can share" is "Packing list".
    static func nameFrom(_ text: String) -> String {
        var s = text.components(separatedBy: CharacterSet(charactersIn: ".!?\n")).first ?? ""
        s = s.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        for p in [#"^(please|can you|could you|i want to|i want|i would like to|i'd like to|let's|help me|make me|make|build me|build|create|write|an idea for)\s+"#, #"^(please|make|build|create|write)\s+"#, #"^(an?|the|my|some)\s+"#] {
            s = s.replacingOccurrences(of: p, with: "", options: [.regularExpression, .caseInsensitive])
        }
        let w = s.components(separatedBy: " ")
        let stops: Set<String> = ["that", "which", "where", "who", "i", "we", "to", "for", "with", "so", "and", "from", "in", "on"]
        let stop = w.indices.first { $0 > 0 && stops.contains(w[$0].lowercased()) } ?? 4
        let n = w.prefix(min(stop, 4)).joined(separator: " ").replacingOccurrences(of: #"[^\p{L}\p{N} '&-]"#, with: "", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        return n.isEmpty ? "" : n.prefix(1).uppercased() + n.dropFirst()
    }
    /// The folder's name from a project's.
    static func slug(_ s: String) -> String {
        s.folding(options: .diacriticInsensitive, locale: nil).lowercased().replacingOccurrences(of: #"[^a-z0-9]+"#, with: "-", options: .regularExpression).trimmingCharacters(in: CharacterSet(charactersIn: "-"))
    }
}

/// The open conversation's card: its name over what was said, which scrolls, over where it is answered. The card is kept
/// while the conversation is open, so the words being typed and the place read stay as they are.
final class NDTalkCard: Box {
    let id: String
    let scroll = StackScroll(spacing: 0, insets: NSEdgeInsetsZero)
    private let head = Flipped(), foot = Flipped()
    private var headV: NSView?, footV: NSView?
    /// At its end: what comes next is followed.
    private var atEnd = true
    init(_ id: String) {
        self.id = id
        super.init(fill: "sheet", ring: "sheet-ring", radius: 14)
        for v in [head, scroll, foot] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = true; addSubview(v) }
        scroll.contentView.postsBoundsChangedNotifications = true
        NotificationCenter.default.addObserver(self, selector: #selector(moved), name: NSView.boundsDidChangeNotification, object: scroll.contentView)
    }
    required init?(coder: NSCoder) { fatalError() }
    deinit { NotificationCenter.default.removeObserver(self) }
    private var setting = false
    @objc private func moved() {
        guard !setting, let doc = scroll.documentView else { return }
        atEnd = doc.frame.height - scroll.contentView.bounds.maxY < 24
    }
    func toEnd() { atEnd = true; needsLayout = true }
    private func put(_ v: NSView?, in holder: Flipped, was: NSView?) {
        guard v !== was || v?.superview !== holder else { return }
        was?.removeFromSuperview()
        guard let v else { return }
        v.removeFromSuperview()
        v.translatesAutoresizingMaskIntoConstraints = false
        holder.addSubview(v)
        NSLayoutConstraint.activate([v.leadingAnchor.constraint(equalTo: holder.leadingAnchor), v.trailingAnchor.constraint(equalTo: holder.trailingAnchor), v.topAnchor.constraint(equalTo: holder.topAnchor)])
    }
    func set(head h: NSView, body: [NSView], foot f: NSView?) {
        setting = true
        put(h, in: head, was: headV); headV = h
        put(f, in: foot, was: footV); footV = f
        scroll.set(body, layout: false)
        setting = false
        needsLayout = true
    }
    /// How tall it would be with all it holds.
    private(set) var natural: CGFloat = 0
    override func layout() {
        super.layout()
        let w = bounds.width - 32
        guard w > 50 else { return }
        func tall(_ v: NSView?, _ holder: NSView) -> CGFloat {
            guard let v else { return 0 }
            holder.frame.size.width = w
            holder.layoutSubtreeIfNeeded()
            return ceil(max(v.fittingSize.height, v.frame.height))
        }
        setting = true
        let hh = tall(headV, head)
        var fh = tall(footV, foot)
        // A question taller than the room scrolls in its own place (DeskCallsScroll): at most seven tenths of the card.
        fh = min(fh, max(120, bounds.height - 32 - hh - 16 - 60))
        head.frame = NSRect(x: 16, y: 16, width: w, height: hh)
        let y = 16 + hh + 16, fy = bounds.height - 16 - fh
        scroll.frame = NSRect(x: 16, y: y, width: w, height: max(10, fy - (fh > 0 ? 16 : 0) - y))
        foot.frame = NSRect(x: 16, y: fy, width: w, height: fh)
        foot.layoutSubtreeIfNeeded()
        scroll.layoutSubtreeIfNeeded()
        let doc = scroll.documentView?.frame.height ?? 0
        natural = y + doc + (fh > 0 ? 16 + fh : 0) + 16
        if atEnd, doc > scroll.contentView.bounds.height {
            scroll.contentView.scroll(to: NSPoint(x: 0, y: doc - scroll.contentView.bounds.height))
            scroll.reflectScrolledClipView(scroll.contentView)
        }
        setting = false
    }
}

/// A step's number in its round (20): grey, or the one under way in blue, grey while it waits.
final class NDNumber: NSView {
    private let n: Int, color: String, ink: String
    init(_ n: Int, _ color: String = "card2", ink: String = "tx") {
        self.n = n; self.color = color; self.ink = ink
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: 20).isActive = true
        heightAnchor.constraint(equalToConstant: 20).isActive = true
        setContentHuggingPriority(.required, for: .horizontal)
        setAccessibilityElement(false)
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
    override func hitTest(_ p: NSPoint) -> NSView? { nil }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            Design.color(color).setFill()
            NSBezierPath(ovalIn: bounds).fill()
            let s = NSAttributedString(string: "\(n)", attributes: [.font: NSFont.systemFont(ofSize: 12), .foregroundColor: color == "work" ? NSColor.white : Design.color(ink)]), z = s.size()
            s.draw(at: NSPoint(x: (bounds.width - z.width) / 2, y: (bounds.height - z.height) / 2))
        }
    }
}

extension DeskView {
    // MARK: its rows

    func ndTalkRows(_ st: HubState) -> [[String: Any]] { (st.raw["talks"] as? [String: Any])?["rows"] as? [[String: Any]] ?? [] }
    func ndTalkRow(_ st: HubState, _ id: String?) -> [String: Any]? { id.flatMap { i in ndTalkRows(st).first { $0["id"] as? String == i } } }
    /// The conversation a piece of work came from: the two are one thing on the Desk.
    func ndTalkOf(_ st: HubState, work id: String?) -> [String: Any]? {
        guard let id else { return nil }
        return ndTalkRows(st).first { $0["work"] as? String == id } ?? ndTalkRow(st, st.work(id)?.raw["talk"] as? String)
    }
    /// The one whose work runs in this session.
    func ndTalkOf(_ st: HubState, chat key: String) -> [String: Any]? {
        ndTalkRows(st).first { r in
            guard let sf = str(r, "surfaceId"), r["work"] is String, let p = str(r["project"] as? [String: Any], "id") else { return false }
            return "\(p)/\(sf)" == key
        }
    }
    static func ndTalkProject(_ r: [String: Any]?) -> String {
        str(r?["project"] as? [String: Any], "name") ?? str(r?["newProject"] as? [String: Any], "name") ?? t("nd.noProject")
    }
    func talkPid(_ r: [String: Any]) -> String { str(r["project"] as? [String: Any], "id") ?? "" }

    /// What stands at its end for the person to answer, when it waits: the Desk's own card for it.
    func ndTalkWait(_ row: [String: Any], _ waits: [NDWait]) -> NDWait? {
        guard str(row, "state") == "waiting" else { return nil }
        let w = row["waiting"] as? [String: Any], card = str(w, "card"), work = str(row, "work")
        let key = str(row, "surfaceId").map { "\(talkPid(row))/\($0)" }
        return card.flatMap { c in waits.first { $0.ids.contains(c) } } ?? work.flatMap { id in waits.first { $0.ids.contains(id) } } ?? key.flatMap { k in waits.first { $0.chat == k } }
    }
    func ndTalkOwns(_ w: NDWait) -> Bool {
        guard let st = current, let id = nd.talks.open, selected == nil, selectedSession == nil, selectedCall == nil, let r = ndTalkRow(st, id) else { return false }
        return ndTalkWait(r, nd.shown)?.key == w.key
    }

    // MARK: open, read, close

    func ndOpenTalk(_ id: String, _ given: [String: Any]? = nil) {
        log.append("conversation \(id)")
        if framed { host?.unframe() }
        if page != nil || scope != nil || talkShown { show(project: nil) }
        workChosen(nil)
        nd.pastShown = nil
        let n = nd.talks
        if n.open != id { n.one = nil; n.all = false; n.plan = false; n.at = ""; n.card = nil; n.editing = nil; n.renaming = false; n.errors[id] = nil }
        n.open = id
        if let given { n.one = given }
        nd.aside = nil
        nd.boxOpen = false
        n.card?.toEnd()
        wantFocus = "say:talk:\(id)"
        ndReadTalk()
        column.contentView.scroll(to: .zero)
        ndAgain()
    }

    func ndReadTalk() {
        let n = nd.talks
        guard let id = n.open, let hub = host?.hub else { return }
        if n.reading { n.again = true; return }
        n.reading = true
        if let st = current, let r = ndTalkRow(st, id) { n.at = Self.talkMark(r) }
        hub.get("/api/talks/one?id=\(id)") { [weak self] code, j in
            guard let self else { return }
            n.reading = false
            if n.open == id {
                if code == 200, let one = j["talk"] as? [String: Any] { n.one = one; if self.nd.talks.errors[id] == t("nd.noAnswer") { n.errors[id] = nil } }
                else if code == 404 { n.open = nil; n.one = nil; n.card = nil }
                else if n.one == nil { n.errors[id] = str(j, "error") ?? t("nd.noAnswer") }
                self.ndAgain()
            }
            if n.again { n.again = false; self.ndReadTalk() }
        }
    }
    /// What moved in a row: read again when it changes.
    private static func talkMark(_ r: [String: Any]) -> String {
        "\(num(r["rev"]))|\(str(r, "state") ?? "")|\(str(r, "says") ?? "")|\(str(r["did"] as? [String: Any], "at") ?? "")|\(str(r["did"] as? [String: Any], "text") ?? "")|\(str(r["waiting"] as? [String: Any], "card") ?? "")"
    }
    /// The hub says one moved, or is gone.
    func ndTalkMoved(_ j: [String: Any]) {
        guard DeskView.newDesk, let id = j["id"] as? String, id == nd.talks.open else { return }
        if j["deleted"] as? Bool == true { ndTalkClose(); return }
        if num(j["rev"]) != num(nd.talks.one?["rev"]) || str(nd.talks.one, "state") == "answering" { ndReadTalk() }
    }
    /// Before each build (ndFollow): what else was chosen takes the middle; the open one read again when its row moved.
    func ndTalkFollow(_ st: HubState) {
        let n = nd.talks
        if n.open != nil, selected != nil || selectedCall != nil || selectedSession != nil || nd.pastShown != nil { n.open = nil; n.one = nil; n.card = nil }
        if let id = n.open, let r = ndTalkRow(st, id), Self.talkMark(r) != n.at, !n.reading { ndReadTalk() }
    }
    private func ndTalkClose() { nd.talks.open = nil; nd.talks.one = nil; nd.talks.card = nil; ndAgain() }

    /// The agents, the default one and the projects' folder, for the boxes.
    func ndTalkHome() {
        let n = nd.talks
        guard let hub = host?.hub, !n.asking, When.now().timeIntervalSince(n.readAt) > 60 else { return }
        n.asking = true
        hub.get("/api/talks") { [weak self] code, j in
            n.asking = false
            n.readAt = When.now()
            guard code == 200 else { return }
            n.agents = j["agents"] as? [[String: Any]] ?? []
            n.agent = j["agent"] as? [String: Any] ?? [:]
            n.root = j["projectsRoot"] as? String ?? ""
            self?.ndAgain()
        }
    }

    /// One of its writes; the answer is the conversation as it is then.
    private func talkPost(_ act: String, _ body: [String: Any], place: String, _ then: (([String: Any]) -> Void)? = nil, failed: ((Int, [String: Any]) -> Void)? = nil) {
        guard let hub = host?.hub, !nd.talks.busy.contains(place) else { return }
        let n = nd.talks
        n.busy.insert(place); n.errors[place] = nil
        ndAgain()
        hub.post("/api/talks/\(act)", body) { [weak self] code, j in
            guard let self else { return }
            n.busy.remove(place)
            if code == 200 {
                if let one = j["talk"] as? [String: Any], one["id"] as? String == n.open { n.one = one }
                then?(j)
            } else if let failed { failed(code, j) } else { n.errors[place] = str(j, "error") ?? t("nd.noAnswer") }
            self.log.append("conversation \(act) \(code)")
            self.ndAgain()
        }
    }

    // MARK: who answers

    /// "Claude Code, Opus 5.6" with its mark: a press lists the agents and their models.
    private func whoLabel(_ id: String?, _ name: String?, _ model: String?, key: String, can: Bool, _ pick: @escaping (String, String?) -> Void) -> NSView {
        let words = [name ?? ND.agentName(id), model].compactMap { $0 }.joined(separator: ", ")
        let p = ndOpens(hstack([NDFirst.icon(id ?? "").map { Icon($0, "tx", size: 16) }, ND.fix(ND.text(words.isEmpty ? t("nd.noAgent") : words, "tx2")), can ? Icon("down", "tx2", size: 12) : nil], spacing: 8), key: key, fill: nil, ring: nil, radius: 8,
                        insets: NSEdgeInsets(top: 0, left: 4, bottom: 0, right: 4), hover: "card2", a11y: words) { [weak self] in
            guard let self, can, let from = self.rows[key] else { return }
            self.whoMenu(id, model, pick).popUp(positioning: nil, at: NSPoint(x: 0, y: from.bounds.height + 4), in: from)
        }
        p.heightAnchor.constraint(equalToConstant: 32).isActive = true
        p.opens = can
        p.setAccessibilityRole(.popUpButton)
        p.setContentHuggingPriority(.required, for: .horizontal)
        return p
    }
    func whoMenu(_ id: String?, _ model: String?, _ pick: @escaping (String, String?) -> Void) -> NSMenu {
        let m = NSMenu()
        for a in nd.talks.agents {
            let k = str(a, "id") ?? "", here = a["installed"] as? Bool != false
            let item = NSMenuItem(title: here ? str(a, "name") ?? k : t("nd.agentNotHere", ["name": str(a, "name") ?? k]), action: nil, keyEquivalent: "")
            let models = a["models"] as? [[String: Any]] ?? []
            if here, !models.isEmpty {
                let s = NSMenu()
                for x in models {
                    let i = MenuAction.item(str(x, "name") ?? str(x, "id") ?? "") { pick(k, str(x, "id")) }
                    i.state = k == id && (str(x, "name") == model || str(x, "id") == model) ? .on : .off
                    s.addItem(i)
                }
                item.submenu = s
                item.state = k == id ? .on : .off
                m.addItem(item)
            } else if here { let i = MenuAction.item(item.title) { pick(k, nil) }; i.state = k == id ? .on : .off; m.addItem(i) }
            else { item.isEnabled = false; m.addItem(item) }
        }
        return m
    }

    // MARK: pictures

    /// A picture added to a box of a conversation: a file from where it is, a picture with no file (a screenshot copied)
    /// written to this Mac's temporary folder first. Six at most, as the hub takes them.
    func ndAttach(_ place: String, _ items: [DeskAddItem]) {
        for item in items {
            guard (DeskAttach.picks[place] ?? []).count < 6 else { nd.talks.errors[String(place.split(separator: ":").last ?? "box")] = t("nd.sixPictures"); ndAgain(); return }
            var url = item.url
            if url == nil, let data = item.read() {
                let dir = FileManager.default.temporaryDirectory.appendingPathComponent("ravenry-pictures", isDirectory: true)
                try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
                let u = dir.appendingPathComponent("\(UUID().uuidString.prefix(8))-\((item.name as NSString).lastPathComponent)")
                if (try? data.write(to: u)) != nil { url = u }
            }
            guard let u = url, let size = try? u.resourceValues(forKeys: [.fileSizeKey]).fileSize else { continue }
            DeskAttach.count += 1
            let p = DeskPick(id: DeskAttach.count, name: u.lastPathComponent, size: size, image: DeskAttach.picture(u, size: size))
            p.path = u.path
            p.saving = false
            DeskAttach.picks[place, default: []].append(p)
            log.append("attach \(place) \(p.name)")
        }
        attachChanged(place)
    }
    /// The clip of a box, and what its field takes pasted or dropped.
    private func clip(_ place: String, _ f: DeskField) -> DeskPhotoButton {
        f.onPictures = { [weak self] items in self?.ndAttach(place, items) }
        f.sendEmpty = { !(DeskAttach.picks[place] ?? []).isEmpty }
        let b = DeskPhotoButton(side: 32, clip: true)
        b.onPress = { [weak self, weak b] in
            guard let self, let w = b?.window ?? self.window else { return }
            DeskAttach.choose(w) { [weak self] urls in if !urls.isEmpty { self?.ndAttach(place, urls.map(DeskAddItem.file)) } }
        }
        DeskAttach.photoButtons[place] = b
        return b
    }
    private func paths(_ place: String) -> [String] { (DeskAttach.picks[place] ?? []).compactMap(\.path) }

    // MARK: the box (A3a, A3b)

    /// Its foot: the clip, who answers, More options, Send.
    func ndBoxFoot(_ f: DeskField, send: RButton) -> NSView {
        let n = nd.talks
        let id = n.who?.agent ?? str(n.agent, "id")
        let a = n.agents.first { $0["id"] as? String == id }
        let model = n.who != nil ? (a?["models"] as? [[String: Any]])?.first { $0["id"] as? String == n.who?.model }.flatMap { str($0, "name") } : str(n.agent, "modelName")
        let who = whoLabel(id, str(a, "name") ?? str(n.agent, "name"), model, key: "nd:who", can: n.agents.count > 0) { [weak self] k, m in
            self?.nd.talks.who = (k, m); self?.log.append("box agent \(k) \(m ?? "")"); self?.ndAgain()
        }
        let more = ndLink(t(n.options ? "nd.fewerOptions" : "nd.moreOptions"), key: "nd:options") { [weak self] in
            guard let self else { return }
            self.nd.talks.options.toggle()
            self.log.append("box options \(self.nd.talks.options)")
            self.ndAgain()
        }
        let h = hstack([clip("nd:box", f), who, hstack([more, Icon(n.options ? "up" : "down", "link", size: 12)], spacing: 4), spring(), send], spacing: 8)
        h.setCustomSpacing(12, after: h.arrangedSubviews[1])
        // The clip's own room, so its mark stands on the words' line.
        let v = Flipped()
        v.translatesAutoresizingMaskIntoConstraints = false
        v.addSubview(h)
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: v.leadingAnchor, constant: -8), h.trailingAnchor.constraint(equalTo: v.trailingAnchor), h.topAnchor.constraint(equalTo: v.topAnchor), h.bottomAnchor.constraint(equalTo: v.bottomAnchor)])
        return v
    }

    /// More options: a new project's name, folder, label and rules; who answers.
    func ndBoxOptions(_ st: HubState) -> NSView {
        let n = nd.talks
        var out: [NSView] = []
        func line(_ name: String, _ v: NSView, top: CGFloat = 0) {
            let l = ND.text(name, "tx2")
            l.widthAnchor.constraint(equalToConstant: 56).isActive = true
            let h = hstack([top > 0 ? vstack([ND.space(top), l], spacing: 0) : l, v], spacing: 16)
            if top > 0 { h.alignment = .top }
            out.append(h)
        }
        func input(_ key: String, _ ph: String, _ value: String, width: CGFloat? = nil, _ set: @escaping (String) -> Void) -> NSView {
            let f = DeskField(ph, value: value)
            f.font = NSFont.systemFont(ofSize: 14)
            f.placeholderAttributedString = NSAttributedString(string: ph, attributes: [.font: NSFont.systemFont(ofSize: 14), .foregroundColor: Design.color("tx3")])
            f.onChange = { [weak self] v in self?.typed { set(v) } }
            f.onSubmit = { [weak self] _ in self?.ndSay() }
            fields[key] = f
            let b = NDFocusBox(fill: "nd-field", ring: "sheet-ring", radius: 8)
            b.translatesAutoresizingMaskIntoConstraints = false
            b.halo = false
            b.field = f
            b.addSubview(f)
            NSLayoutConstraint.activate([b.heightAnchor.constraint(equalToConstant: 32), f.leadingAnchor.constraint(equalTo: b.leadingAnchor, constant: 12), f.trailingAnchor.constraint(equalTo: b.trailingAnchor, constant: -12), f.centerYAnchor.constraint(equalTo: b.centerYAnchor)])
            if let width { b.widthAnchor.constraint(equalToConstant: width).isActive = true } else { let wide = b.widthAnchor.constraint(equalToConstant: 2000); wide.priority = .init(490); wide.isActive = true }
            return b
        }
        if n.new {
            let words = fields["nd:box"]?.stringValue ?? drafts["nd:box"] ?? ""
            if !n.named { n.name = NDTalks.nameFrom(words) }
            line(t("nd.optName"), hstack([input("nd:newName", t("nd.namePh"), n.name, width: 280) { [weak self] v in self?.nd.talks.name = v; self?.nd.talks.named = !v.isEmpty; self?.ndFolderWords() }, spring()], spacing: 0))
            let where_ = label(ndNewFolder(), NSFont.monospacedSystemFont(ofSize: 14, weight: .regular), "tx2")
            where_.lineBreakMode = .byTruncatingMiddle
            buttons["nd:folderChange"] = nil
            let change = ndLink(t("nd.change"), key: "nd:folderChange") { [weak self] in self?.ndChooseParent() }
            nd.folderLabels.add(where_)
            let have = ndLink(t("nd.haveFolder"), key: "nd:haveFolder") { [weak self] in self?.ndHaveFolder() }
            have.titleColor = "tx2"
            line(t("nd.optFolder"), hstack([Icon("act-folder", "tx2", size: 16), where_, change, spring(), have], spacing: 8))
            let chips = ["nd.labelApp", "nd.labelWebsite", "nd.labelGame", "nd.labelScript"].map { k -> NSView in
                let w = t(k)
                return ndChip(w, on: n.label == w, key: k) { [weak self] in guard let self else { return }; self.nd.talks.label = self.nd.talks.label == w ? "" : w; self.ndAgain() }
            }
            let own = ["nd.labelApp", "nd.labelWebsite", "nd.labelGame", "nd.labelScript"].map { t($0) }.contains(n.label) ? "" : n.label
            let row = hstack(chips + [input("nd:newLabel", t("nd.labelPh"), own) { [weak self] v in self?.nd.talks.label = v.trimmingCharacters(in: .whitespaces) }], spacing: 8)
            line(t("nd.optLabel"), vstack([row, ND.small(t("nd.labelHint"))], spacing: 4), top: 8)
            line(t("nd.optRules"), input("nd:newRules", t("nd.rulesPh"), n.rules) { [weak self] v in self?.nd.talks.rules = v })
        } else if let id = ndBoxPicked(st), let p = st.project(id), let f = p.folder {
            let home = NSHomeDirectory()
            line(t("nd.optFolder"), hstack([Icon("act-folder", "tx2", size: 16), yields(ND.mono(f.hasPrefix(home + "/") ? "~" + f.dropFirst(home.count) : f), fill: false), spring()], spacing: 8))
        }
        let id = n.who?.agent ?? str(n.agent, "id")
        line(t("nd.optAgent"), yields(ND.text(t("nd.agentAnswers", ["name": str(n.agents.first { $0["id"] as? String == id }, "name") ?? ND.agentName(id) ?? t("nd.yourAgent")]), "tx2")))
        let v = vstack(out, spacing: 12)
        for h in out { h.heightAnchor.constraint(greaterThanOrEqualToConstant: 32).isActive = true }
        return v
    }
    /// What the box's options are drawn from: never the words being typed in them.
    func ndOptionsSig() -> String {
        let n = nd.talks, chips = ["nd.labelApp", "nd.labelWebsite", "nd.labelGame", "nd.labelScript"].map { t($0) }
        return [n.options, n.new, n.agents.count, n.who?.agent ?? "", n.who?.model ?? "", n.agent["id"] as? String ?? "", n.agent["modelName"] as? String ?? "", n.root, n.parent ?? "", chips.contains(n.label) ? n.label : "", n.busy.contains("box")].map { "\($0)" }.joined(separator: "|")
    }
    /// A folder they already have, as a project: added at once, and picked.
    private func ndHaveFolder() {
        let add = { [weak self] (path: String) in
            guard let self, let hub = self.host?.hub else { return }
            hub.post("/api/project/new", ["name": (path as NSString).lastPathComponent, "existingFolder": path, "open": false]) { [weak self] code, j in
                guard let self else { return }
                if code == 200, let id = j["id"] as? String { self.nd.talks.new = false; self.nd.talks.errors["box"] = nil; self.ndPickProject(id) }
                else { self.nd.talks.errors["box"] = j["error"] as? String ?? t("nd.noAnswer"); self.ndAgain() }
            }
        }
        if let f = nd.testFolder { add(f); return }
        let p = NSOpenPanel()
        p.canChooseDirectories = true; p.canChooseFiles = false
        p.prompt = t("start.choosePrompt")
        guard let w = window else { return }
        p.beginSheetModal(for: w) { r in if r == .OK, let u = p.url { add(u.path) } }
    }
    /// Where the new project's folder will be, as read.
    func ndNewFolder() -> String {
        let n = nd.talks, home = NSHomeDirectory()
        let root = n.parent.map { $0.hasPrefix(home + "/") ? "~" + $0.dropFirst(home.count) : $0 } ?? n.root
        let s = NDTalks.slug(n.name)
        return "\(root)/\(s.isEmpty ? "..." : s)"
    }
    /// The name and its folder follow the words while the person types, with no draw of the box.
    func ndFolderWords() {
        for l in nd.folderLabels.allObjects { l.stringValue = ndNewFolder() }
    }
    func ndBoxTyped(_ v: String) {
        guard nd.talks.new, !nd.talks.named else { return }
        nd.talks.name = NDTalks.nameFrom(v)
        fields["nd:newName"]?.stringValue = nd.talks.name
        ndFolderWords()
    }
    private func ndChooseParent() {
        if let f = nd.testFolder { nd.talks.parent = f; ndAgain(); return }
        let p = NSOpenPanel()
        p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true
        p.prompt = t("start.choosePrompt")
        p.message = t("nd.folderIn")
        guard let w = window else { return }
        p.beginSheetModal(for: w) { [weak self] r in if r == .OK, let u = p.url { self?.nd.talks.parent = u.path; self?.ndAgain() } }
    }

    /// Send: a conversation about it, open at once in the middle.
    func ndSay() {
        let n = nd.talks
        let v = (fields["nd:box"]?.stringValue ?? drafts["nd:box"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines), pics = paths("nd:box")
        guard !v.isEmpty || !pics.isEmpty else { nudge("nd:box", t("desk.typeFirst")); return }
        guard !n.busy.contains("box") else { return }
        var body: [String: Any] = ["text": v]
        if n.new {
            var p: [String: Any] = [:]
            let name = (fields["nd:newName"]?.stringValue ?? n.name).trimmingCharacters(in: .whitespaces)
            if !name.isEmpty { p["name"] = name }
            if let f = n.parent { p["parentFolder"] = f }
            if !n.label.isEmpty { p["label"] = n.label }
            if !n.rules.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { p["rules"] = n.rules }
            body["newProject"] = p
        } else if let id = current.flatMap({ ndBoxPicked($0) }) { body["project"] = id }
        if let w = n.who { body["agent"] = w.agent; if let m = w.model { body["model"] = m } }
        if !pics.isEmpty { body["pictures"] = pics }
        log.append("box say")
        talkPost("new", body, place: "box") { [weak self] j in
            guard let self, let one = j["talk"] as? [String: Any], let id = one["id"] as? String else { return }
            self.drafts["nd:box"] = nil
            self.draftGen["nd:box", default: 0] += 1
            self.fields["nd:box"]?.stringValue = ""
            DeskAttach.picks["nd:box"] = nil
            n.clear()
            n.readAt = .distantPast
            self.nd.boxOpen = false
            self.ndOpenTalk(id, one)
        }
    }

    /// The box with words in it for the person to finish and send: where Talk was opened with them before.
    func ndBoxWith(_ words: String, project: String? = nil) {
        if framed { host?.unframe() }
        if page != nil || scope != nil || talkShown { show(project: nil) }
        nd.talks.open = nil; nd.talks.one = nil; nd.talks.card = nil
        nd.pastShown = nil
        if let project { nd.boxNone = false; nd.boxProject = project; nd.talks.new = false }
        if !words.isEmpty { drafts["nd:box"] = words; fields["nd:box"]?.stringValue = words; draftGen["nd:box", default: 0] += 1 }
        ndOpenBox()
    }

    // MARK: the open conversation

    func ndTalkDetail(_ st: HubState, _ id: String) -> Box? {
        let n = nd.talks
        let row = ndTalkRow(st, id), one = n.one
        guard let d = one ?? row else {
            guard let e = n.errors[id] else { return n.card }
            return DK.card([ND.text(e, "bad")], spacing: 12, fill: "sheet", ring: "sheet-ring", radius: 14, pad: 16)
        }
        let card = n.card?.id == id ? n.card! : NDTalkCard(id)
        n.card = card
        // The state is the row's when it is ahead of what was read (a question just asked).
        let now = row.flatMap { num($0["rev"]) >= num(one?["rev"]) ? $0 : nil } ?? d
        let state = str(now, "state") ?? "idle"
        let waits = ndWaits(st, shown(st, nil), DeskView.openCalls(st), st.deskSessions)
        let wait = ndTalkWait(now, waits), folded = wait != nil && nd.aside?.chat == "talk:\(id)"
        let can = one?["can"] as? [String: Any] ?? [:]

        let head = part("talk:head", DeskView.sigOf([id, str(now, "title") ?? "", now["project"] ?? NSNull(), now["newProject"] ?? NSNull(), now["agent"] ?? NSNull(), str(now, "branch") ?? "", now["from"] ?? NSNull(), can, n.renaming, state])) {
            talkHead(now, can)
        }
        var body: [NSView] = []
        func add(_ v: NSView, _ gap: CGFloat) { if !body.isEmpty { body.append(ND.space(gap)) }; body.append(v) }
        let msgs = (one?["messages"] as? [[String: Any]] ?? []).filter { !["switch", "moved", "started"].contains(str($0, "kind") ?? "") || n.all }
        let plan = one?["plan"] as? [String: Any], begun = str(plan, "startedAt") != nil
        // What is shown: the last thing said and its answer; once started, what came after Start; the rest on request.
        let said = msgs.filter { ["you", "reply", "asked"].contains(str($0, "kind") ?? "") }
        var from = 0
        if !n.all {
            let after = str(plan, "startedAt").flatMap { When.date($0) }
            if let after {
                let i = msgs.firstIndex { (When.date(str($0, "at")) ?? .distantPast) > after }
                from = i ?? msgs.count
                // Long since: only the last exchange.
                if msgs.count - from > 4 { from = msgs.lastIndex { str($0, "kind") == "you" } ?? max(from, msgs.count - 2) }
            } else { from = msgs.lastIndex { str($0, "kind") == "you" } ?? 0 }
        }
        // Its first words are its title already.
        let first = msgs.first, same = str(first, "kind") == "you" && str(first, "text") == str(now, "title") && (first?["pictures"] as? [Any] ?? []).isEmpty
        let hidden = msgs.prefix(from).filter { ["you", "reply", "asked"].contains(str($0, "kind") ?? "") }.count
        if n.all ? said.count > 2 : hidden > 0 {
            add(part("talk:earlier", "\(hidden)|\(n.all)|\(state)") {
                let b = ndLink(n.all ? t("nd.fewerMessages") : t(hidden == 1 ? "nd.oneEarlier" : "nd.nEarlier", ["n": "\(hidden)"]), key: "talk:earlier") { [weak self] in
                    guard let self else { return }
                    self.nd.talks.all.toggle(); self.log.append("earlier \(self.nd.talks.all)"); self.ndAgain()
                }
                if state != "working" { b.titleColor = "tx2" }
                return hstack([b, spring()], spacing: 0)
            }, 0)
        }
        var planDrawn = false
        let planAt = plan.map { num($0["rev"]) } ?? 0
        func planPart(_ gap: CGFloat = 12) {
            guard let plan, !planDrawn else { return }
            planDrawn = true
            let fold = begun && n.all && !n.plan
            let doing = one?["doing"] as? [String: Any]
            add(part("talk:plan", DeskView.sigOf([plan, state, fold, doing ?? NSNull(), n.errors["start:\(id)"] ?? "", n.busy.contains("start:\(id)"), now["step"] ?? NSNull(), can, str(now, "says") ?? "", str(now, "since") ?? "", n.all, n.plan, n.lines[id] ?? [], now["project"] ?? NSNull(), now["newProject"] ?? NSNull()])) {
                fold ? talkPlanLine(plan, now) : begun ? talkLive(plan, now, doing) : talkPlan(id, plan, now, can)
            }, gap)
        }
        for (i, m) in msgs.enumerated() where i >= from {
            if i == 0, same { continue }
            // Started: its plan where Start was pressed.
            if begun, n.all, str(m, "kind") == "started" { planPart(16); continue }
            let gap: CGFloat = body.count > 1 ? 20 : 16
            if m["partial"] as? Bool == true, (str(m, "text") ?? "").isEmpty { continue }
            add(part("talk:msg:\(str(m, "id") ?? "\(i)")", DeskView.sigOf([m, i == msgs.count - 1 && state == "idle", i > from && str(msgs[max(0, i - 1)], "kind") != "you"])) { talkMessage(id, m, last: i == msgs.count - 1 && state == "idle", bare: m["work"] as? Bool == true && i > from && str(msgs[i - 1], "kind") != "you") }, gap)
            if !begun, str(m, "kind") == "reply", num(m["plan"]) == planAt, planAt > 0 { planPart() }
        }
        if plan != nil, !planDrawn, state != "answering" || !begun {
            // Running, or its answer is among the earlier ones: over what was said since.
            if begun, !n.all {
                let at = body.count
                planPart()
                if hidden > 0, at > 2 { let p = body.remove(at: body.count - 1), g = body.remove(at: body.count - 1); body.insert(contentsOf: [g, p], at: 1) }
                else if hidden == 0, at > 0 { let p = body.remove(at: body.count - 1), g = body.remove(at: body.count - 1); body.insert(contentsOf: [p, g], at: 0) }
            } else { planPart() }
        }
        // What it does now, while it answers.
        if state == "answering" {
            let doing = one?["doing"] as? [String: Any]
            add(part("talk:doing", DeskView.sigOf([doing ?? NSNull(), str(now, "since") ?? "", now["project"] ?? NSNull()])) { talkDoing(doing, now) }, 16)
        } else if one == nil, n.errors[id] == nil { add(hstack([DeskSpin(), ND.text(t("nd.opening"), "tx2"), spring()], spacing: 8), 0) }
        for o in one?["others"] as? [[String: Any]] ?? [] {
            guard let oid = str(o, "id") else { continue }
            add(part("talk:other:\(oid)", str(o, "title") ?? "") {
                ndLine([ND.fix(ND.small(t("nd.alsoStarted"))), yields(ND.strong(str(o, "title") ?? "")), Icon("chevron", "tx3", size: 12)], key: "talk:\(oid)", height: 40, fill: "card", radius: 12, a11y: "\(t("nd.alsoStarted")) \(str(o, "title") ?? "")") { [weak self] in self?.ndOpenTalk(oid) }
            }, 12)
        }

        // Where it is answered: its question in place of the box, Stop while it reads, else the box.
        let foot: NSView
        if state == "answering" {
            foot = part("talk:stop", "\(n.busy.contains(id))|\(n.errors[id] ?? "")|\(now["project"] is [String: Any])") {
                let b = RButton(t("nd.stop"), .normal) { [weak self] in self?.talkPost("stop", ["id": id], place: id) }.sizedText(14)
                b.titleWeight = .semibold; b.solid = "nd-press"
                b.heightAnchor.constraint(equalToConstant: 32).isActive = true
                b.isEnabled = !n.busy.contains(id)
                buttons["talk:stop"] = b
                return vstack([ND.rule(), hstack([yields(ND.small(n.errors[id] ?? t(now["project"] is [String: Any] ? "nd.readsOnly" : "nd.changesNothing"), n.errors[id] != nil ? "bad" : "tx2")), b], spacing: 12)], spacing: 16)
            }
        } else if let w = wait, !folded {
            let make = { [unowned self] () -> NSView in
                self.drawingPanel = true
                defer { self.drawingPanel = false }
                let sc = DeskCallsScroll([w.card()], spacing: 10, key: "talk:\(id)")
                return sc
            }
            foot = w.data.map { part("talk:asks:\(w.key)", DeskView.sigOf($0) + partCtx(w.ids + [w.key]), make) } ?? make()
        } else {
            let line = folded ? part("talk:asksLine", "") { ndAsksLine() } : nil
            if let line { foot = line } else {
                foot = part("talk:say", DeskView.sigOf([id, state, n.busy.contains(id), n.errors[id] ?? "", can, now["agent"] ?? NSNull(), n.agents.count, (DeskAttach.picks["talk:\(id)"] ?? []).map(\.id), str(now["waiting"] as? [String: Any], "text") ?? "", "\(draftGen["say:talk:\(id)"] ?? 0)"])) {
                    talkBox(id, now, state, can)
                }
            }
        }
        card.set(head: head, body: body, foot: foot)
        card.setAccessibilityLabel(str(now, "title") ?? "")
        return card
    }

    private func talkHead(_ d: [String: Any], _ can: [String: Any]) -> NSView {
        let id = str(d, "id") ?? ""
        let more = ndOpens(hstack([label("···", NSFont.systemFont(ofSize: 14, weight: .semibold), "tx2")], spacing: 0), key: "talk:menu", fill: nil, ring: nil, radius: 8, insets: NSEdgeInsets(top: 2, left: 6, bottom: 4, right: 6), hover: "card2", a11y: t("nd.talkMenu")) { [weak self] in
            guard let self, let from = self.rows["talk:menu"] else { return }
            self.talkMenu(id).popUp(positioning: nil, at: NSPoint(x: 0, y: from.bounds.height + 4), in: from)
        }
        more.toolTip = t("nd.talkMenu")
        more.setAccessibilityRole(.popUpButton)
        let v = ndChatHead(str(d, "title") ?? "", project: DeskView.ndTalkProject(d), agent: str(d["agent"] as? [String: Any], "id"), branch: str(d, "branch"), copy: nil, x: nil, menu: more)
        var list: [NSView?] = [v]
        if nd.talks.renaming {
            let f = DeskField("", value: str(d, "title") ?? "")
            f.font = NSFont.systemFont(ofSize: 14)
            f.onSubmit = { [weak self] s in self?.nd.talks.renaming = false; self?.talkPost("name", ["id": id, "title": s], place: id) }
            fields["talk:name"] = f
            list = [boxed(f, fill: "nd-field", ring: "sheet-ring", radius: 8, insets: NSEdgeInsets(top: 7, left: 12, bottom: 7, right: 12)), v]
        }
        if let from = d["from"] as? [String: Any], let fid = str(from, "id") {
            let b = ndLink(t("nd.cameFrom", ["title": str(from, "title") ?? ""]), key: "talk:from") { [weak self] in self?.ndOpenTalk(fid) }.sizedText(12)
            list.append(hstack([b, spring()], spacing: 0))
        }
        list.append(ND.rule())
        let s = vstack(list, spacing: 12)
        return s
    }

    /// What can be done with a conversation as a whole.
    func talkMenu(_ id: String) -> NSMenu {
        let m = NSMenu(), n = nd.talks, can = n.one?["can"] as? [String: Any] ?? [:]
        m.addItem(MenuAction.item(t("nd.rename")) { [weak self] in self?.nd.talks.renaming = true; self?.wantFocus = "talk:name"; self?.ndAgain() })
        if can["move"] as? Bool == true, let st = current {
            let i = NSMenuItem(title: t("nd.moveTo"), action: nil, keyEquivalent: ""), s = NSMenu()
            for p in ndBoxProjects(st) { s.addItem(MenuAction.item(p.name) { [weak self] in self?.talkPost("move", ["id": id, "project": p.id], place: id) }) }
            s.addItem(.separator())
            s.addItem(MenuAction.item(t("nd.noProject")) { [weak self] in self?.talkPost("move", ["id": id, "project": NSNull()], place: id) })
            i.submenu = s
            m.addItem(i)
        }
        // All of what it did, in its own words: the session's own chat.
        if let st = current, let sf = str(n.one, "surfaceId"), let r = n.one, case let k = "\(talkPid(r))/\(sf)", anySession(st, k) != nil {
            m.addItem(MenuAction.item(t("nd.everything")) { [weak self] in self?.log.append("everything \(k)"); self?.chatChosen(k); self?.update(self?.current) })
        }
        if let st = current, let w = st.work(str(n.one, "work")) { m.addItem(MenuAction.item(t("nd.seeTask")) { [weak self] in self?.select(work: w.id) }) }
        if can["delete"] as? Bool == true {
            m.addItem(.separator())
            m.addItem(MenuAction.item(t("nd.deleteTalk")) { [weak self] in self?.talkPost("delete", ["id": id], place: id) { [weak self] _ in self?.ndTalkClose() } })
        }
        return m
    }

    // MARK: what was said

    private func talkMessage(_ id: String, _ m: [String: Any], last: Bool, bare: Bool = false) -> NSView {
        let kind = str(m, "kind") ?? "", at = When.date(str(m, "at")).map { DeskChat.clock($0) } ?? "", a = m["agent"] as? [String: Any]
        switch kind {
        case "switch": return hstack([ND.small(t("nd.nowWith", ["name": [str(a, "name"), str(a, "modelName")].compactMap { $0 }.joined(separator: ", ")])), spring()], spacing: 0)
        case "moved": return hstack([ND.small(t("nd.nowIn", ["name": str(m["project"] as? [String: Any], "name") ?? t("nd.noProject")])), spring()], spacing: 0)
        case "started": return hstack([ND.small(t("nd.startedAt", ["time": at])), spring()], spacing: 0)
        case "asked":
            // A question and the answer the person gave, as one line (it wraps when it is long).
            let q = str(m, "text") ?? "", a = str(m, "answer") ?? t("nd.answeredHidden"), both = "\(q)  \(a)"
            let l = talkWords(both, "tx2") as? NSTextField
            l?.attributedStringValue = {
                let s = NSMutableAttributedString(string: both, attributes: [.font: NSFont.systemFont(ofSize: 14), .foregroundColor: Design.color("tx2")])
                s.addAttributes([.font: NSFont.systemFont(ofSize: 14, weight: .semibold), .foregroundColor: Design.color("tx")], range: NSRange(location: (q as NSString).length + 2, length: (a as NSString).length))
                return s
            }()
            l?.toolTip = at
            l?.setAccessibilityLabel("\(q) \(t("nd.you")): \(a)")
            return l ?? NSView()
        case "you":
            var col: [NSView?] = [hstack([ND.fix(ND.strong(t("nd.you"))), ND.fix(ND.small(at)), spring()], spacing: 8)]
            let pics = m["pictures"] as? [String] ?? []
            if !pics.isEmpty {
                col.append(hstack(pics.enumerated().map { i, name -> NSView in
                    let th = DeskThumb(height: 96, maxWidth: 180, ring: "sheet-ring", ringWidth: 1)
                    let q = (str(m, "id") ?? "").addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
                    let u = "/api/talks/picture?id=\(id)&message=\(q)&n=\(i)"
                    if let img = host?.hub.picture(u, { [weak th] img in if let img { th?.image = img } else { th?.failed = true } }) { th.image = img }
                    th.onPress = { [weak self, weak th] in if let img = th?.image { self?.showPicture(img, whole: u) } }
                    th.setAccessibilityLabel(name)
                    return th
                } + [spring()], spacing: 8))
            }
            if let s = str(m, "text") { col.append(talkWords(s)) }
            return vstack(col, spacing: 4)
        default:
            let said = [str(a, "modelName"), at].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")
            // While it works, what it says follows its plan: its name is over it already.
            var col: [NSView?] = bare ? [] : [hstack([NDFirst.icon(str(a, "id") ?? "").map { Icon($0, "tx", size: 14) }, ND.fix(ND.strong(str(a, "name") ?? t("nd.yourAgent"))), ND.fix(ND.small(said)), spring()], spacing: 8)]
            let read = num(m["read"])
            if read > 0, m["work"] as? Bool != true { col.append(ND.small(t(read == 1 ? "nd.readOne" : "nd.readN", ["n": "\(read)"]))) }
            if let s = str(m, "text") { let r = talkReply(s); if bare { r.toolTip = said }; col.append(r) }
            if let e = str(m, "error") {
                let l = label(e, NSFont.systemFont(ofSize: 14), "bad", lines: 0)
                l.setContentCompressionResistancePriority(.init(100), for: .horizontal)
                col.append(l)
                if last { col.append(hstack([ndLink(t("nd.tryAgain"), key: "talk:again") { [weak self] in self?.talkPost("say", ["id": id, "text": t("nd.tryAgainSaid")], place: id) }, spring()], spacing: 0)) }
            }
            let v = vstack(col, spacing: 4)
            if read > 0, m["work"] as? Bool != true, v.arrangedSubviews.count > 1 { v.setCustomSpacing(0, after: v.arrangedSubviews[1]) }
            return v
        }
    }
    private func talkWords(_ s: String, _ c: String = "tx") -> NSView {
        let l = label(s, NSFont.systemFont(ofSize: 14), c, lines: 0, select: true)
        l.setContentCompressionResistancePriority(.init(100), for: .horizontal)
        return l
    }
    /// An answer: its words as written, a numbered list with each number in its round (A3c).
    private func talkReply(_ md: String) -> NSView {
        var out: [NSView] = [], text: [String] = [], list: [(Int, String)] = [], fence = false
        func flush() {
            let s = text.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
            if !s.isEmpty { out.append(DocView(s, dir: NSHomeDirectory(), canTick: false, size: 14, outline: false)) }
            text = []
        }
        func flushList() {
            if !list.isEmpty {
                out.append(vstack(list.map { n, s -> NSView in
                    let h = hstack([vstack([ND.space(3), NDNumber(n)], spacing: 0), DocView(s, dir: NSHomeDirectory(), canTick: false, size: 14, outline: false)], spacing: 12)
                    h.alignment = .top
                    return h
                }, spacing: 6))
            }
            list = []
        }
        for l in md.components(separatedBy: "\n") {
            if l.hasPrefix("```") { fence.toggle() }
            if !fence, let r = l.range(of: #"^\d{1,2}[.)]\s+"#, options: .regularExpression) {
                flush()
                list.append((Int(l[r].prefix { $0.isNumber }) ?? list.count + 1, String(l[r.upperBound...])))
            } else if !list.isEmpty, !fence, l.hasPrefix("  "), !l.trimmingCharacters(in: .whitespaces).isEmpty { list[list.count - 1].1 += "\n" + l.trimmingCharacters(in: .whitespaces) }
            else if !list.isEmpty, l.trimmingCharacters(in: .whitespaces).isEmpty { continue }
            else { flushList(); text.append(l) }
        }
        flushList(); flush()
        return vstack(out, spacing: 12)
    }

    // MARK: what it does

    private func talkLog(_ lines: [[String: Any]], most: Int) -> [NSView] {
        lines.suffix(most).map { l in
            let d = When.date(str(l, "at")), f = DateFormatter()
            f.locale = Locale(identifier: "en_GB"); f.dateFormat = "HH:mm:ss"
            let clock = label(d.map { f.string(from: $0) } ?? "", NSFont.monospacedDigitSystemFont(ofSize: 14, weight: .regular), "tx2")
            clock.widthAnchor.constraint(equalToConstant: 64).isActive = true
            let code = str(l, "code"), words = [str(l, "text"), code.map { "`\($0)`" }].compactMap { $0 }.joined(separator: " ")
            // Whole while there is room: a row in the steps' column shrank to its column's own width.
            let w = yields(ND.did(words, 14, "tx"))
            w.setContentCompressionResistancePriority(.init(600), for: .horizontal)
            return hstack([clock, w], spacing: 12)
        }
    }
    private func talkDoing(_ doing: [String: Any]?, _ d: [String: Any]) -> NSView {
        let since = str(doing, "since") ?? str(d, "since")
        let head = hstack([DeskSpin(), yields(ND.strong(t(d["project"] is [String: Any] ? "nd.readingProject" : "nd.thinking"))), since.map { DeskSince($0, size: 14, color: "tx2") }], spacing: 8)
        let v = vstack([head] + talkLog(doing?["lines"] as? [[String: Any]] ?? [], most: 8), spacing: 8)
        v.setCustomSpacing(12, after: head)
        return v
    }

    // MARK: the plan

    private func steps(_ plan: [String: Any]) -> [[String: Any]] { plan["steps"] as? [[String: Any]] ?? [] }

    /// What a step says under its words: where it may go another way, what it asks there.
    private func stepMore(_ s: [String: Any]) -> [NSView] {
        var out: [NSView] = []
        for a in s["arms"] as? [[String: Any]] ?? [] { if let i = str(a, "if"), let th = str(a, "then") { out.append(talkSmall(t("nd.ifThen", ["if": i, "then": th]))) } }
        if str(s, "kind") == "gate" {
            let c = (s["choices"] as? [Any] ?? []).compactMap { $0 as? String ?? str($0 as? [String: Any], "text") }
            out.append(talkSmall(c.isEmpty ? t("nd.asksYou") : t("nd.asksYouOf", ["choices": c.joined(separator: t("nd.orJoin"))])))
        }
        return out
    }
    private func talkSmall(_ s: String) -> NSView {
        let l = label(s, NSFont.systemFont(ofSize: 12), "tx2", lines: 0)
        l.setContentCompressionResistancePriority(.init(100), for: .horizontal)
        return l
    }

    /// The plan to read, and Start (A3d).
    private func talkPlan(_ id: String, _ plan: [String: Any], _ d: [String: Any], _ can: [String: Any]) -> NSView {
        let list = steps(plan), place = "start:\(id)", busy = nd.talks.busy.contains(place), needs = can["needsProject"] as? Bool == true
        var col: [NSView?] = [hstack([Icon("check", "tx", size: 14), yields(ND.strong(t(list.count == 1 ? "nd.planReadyOne" : "nd.planReady", ["n": "\(list.count)"])))], spacing: 8)]
        col.append(vstack(list.enumerated().map { i, s -> NSView in
            let mark = str(s, "mark").map { ND.fix(ND.small(t($0 == "new" ? "nd.stepNew" : "nd.stepChanged"))) }
            let w = vstack([talkWords(str(s, "text") ?? "")] + stepMore(s), spacing: 2)
            (w.arrangedSubviews.first as? NSTextField)?.isSelectable = false
            // Its words take the row, not the width of the small line under them.
            let wide = w.arrangedSubviews[0].widthAnchor.constraint(equalToConstant: 2000)
            wide.priority = .init(490)
            wide.isActive = true
            let h = hstack([NDNumber(num(s["n"])), w, mark], spacing: 12)
            h.alignment = .top
            // A step moved or taken out from its menu; anything else is said in words.
            let p = DeskPress(radius: 6)
            p.translatesAutoresizingMaskIntoConstraints = false
            h.translatesAutoresizingMaskIntoConstraints = false
            p.addSubview(h)
            NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: p.leadingAnchor), h.trailingAnchor.constraint(equalTo: p.trailingAnchor), h.topAnchor.constraint(equalTo: p.topAnchor), h.bottomAnchor.constraint(equalTo: p.bottomAnchor)])
            p.key = "talk:step:\(i)"
            p.toolTip = str(s, "detail")
            p.menuItems = { [weak self] in self?.stepMenu(id, list, i) }
            rows[p.key] = p
            return p
        }, spacing: 8))
        col.append(ND.rule())
        let go = ndSend("talk:start") { [weak self] in self?.talkStart(id, plan, needs: needs) }
        go.setTitle(busy ? t("nd.starting") : t("nd.start"))
        go.isEnabled = !busy
        let err = nd.talks.errors[place]
        let words = label(err ?? t(needs ? "nd.startNeeds" : d["newProject"] is [String: Any] ? "nd.startMakes" : "nd.boxUnder", ["folder": str(d["newProject"] as? [String: Any], "folder") ?? ""]), NSFont.systemFont(ofSize: 12), err != nil ? "bad" : "tx2", lines: 0)
        words.setContentCompressionResistancePriority(.init(100), for: .horizontal)
        col.append(hstack([words, spring(), go], spacing: 12))
        let v = vstack(col, spacing: 12)
        for k in [1, 2] { v.setCustomSpacing(16, after: v.arrangedSubviews[k]) }
        return boxed(v, fill: "card", radius: 12, insets: NSEdgeInsets(top: 16, left: 16, bottom: 16, right: 16))
    }
    private func stepMenu(_ id: String, _ list: [[String: Any]], _ i: Int) -> NSMenu {
        let m = NSMenu(), ids = list.compactMap { str($0, "id") }
        func move(_ to: Int) -> [String] { var x = ids; x.insert(x.remove(at: i), at: to); return x }
        if i > 0 { m.addItem(MenuAction.item(t("nd.stepUp")) { [weak self] in self?.talkPost("plan", ["id": id, "order": move(i - 1)], place: id) }) }
        if i < ids.count - 1 { m.addItem(MenuAction.item(t("nd.stepDown")) { [weak self] in self?.talkPost("plan", ["id": id, "order": move(i + 1)], place: id) }) }
        if ids.count > 1 { m.addItem(MenuAction.item(t("nd.stepOut")) { [weak self] in self?.talkPost("plan", ["id": id, "remove": ids[i]], place: id) }) }
        return m
    }
    private func talkStart(_ id: String, _ plan: [String: Any], needs: Bool, project: String? = nil) {
        if needs, project == nil {
            guard let st = current, let b = buttons["talk:start"] else { return }
            let m = NSMenu()
            for p in ndBoxProjects(st) { m.addItem(MenuAction.item(p.name) { [weak self] in self?.talkStart(id, plan, needs: false, project: p.id) }) }
            if !st.projects.isEmpty { m.addItem(.separator()) }
            m.addItem(MenuAction.item(t("nd.inNewProject", ["name": NDTalks.nameFrom(str(plan, "title") ?? "")])) { [weak self] in
                self?.talkPost("start", ["id": id, "rev": num(plan["rev"]), "newProject": [:] as [String: Any]], place: "start:\(id)") { [weak self] _ in self?.talkStarted(id) }
            })
            nd.startMenu = m
            if !nd.testMenus { m.popUp(positioning: nil, at: NSPoint(x: 0, y: b.bounds.height + 4), in: b) }
            return
        }
        var body: [String: Any] = ["id": id, "rev": num(plan["rev"])]
        if let project { body["project"] = project }
        talkPost("start", body, place: "start:\(id)", { [weak self] _ in self?.talkStarted(id) }, failed: { [weak self] _, j in
            self?.nd.talks.errors["start:\(id)"] = str(j, "error") ?? t("nd.noAnswer")
            // Changed meanwhile: the new one read at once.
            if str(j, "code") == "changed" { self?.ndReadTalk() }
        })
    }
    private func talkStarted(_ id: String) { nd.talks.all = false; nd.talks.plan = false; nd.talks.card?.toEnd(); log.append("started \(id)") }

    /// The plan at work (A4a), or waiting on its question (A4b): where it is, its steps, what it did last.
    private func talkLive(_ plan: [String: Any], _ d: [String: Any], _ doing: [String: Any]?) -> NSView {
        let list = steps(plan), state = str(d, "state") ?? "", works = state == "working"
        let cur = (d["step"] as? [String: Any]).map { num($0["n"]) } ?? list.first { str($0, "state") == "now" || str($0, "state") == "waiting" }.map { num($0["n"]) } ?? 0
        let over = list.filter { ["done", "skipped"].contains(str($0, "state") ?? "") }.count
        let title = state == "done" || (over == list.count && !list.isEmpty && !works) ? t("nd.allSteps", ["n": "\(list.count)"]) : works && cur > 0 ? t("nd.workingStep", ["n": "\(cur)", "of": "\(list.count)"]) : works ? str(d, "says") ?? "" : cur > 0 && state == "waiting" ? t("nd.stepOf", ["n": "\(cur)", "of": "\(list.count)"]) : str(d, "says") ?? ""
        let since = works ? str(doing, "since") ?? str(d, "since") : nil
        var head: [NSView?] = [works ? DeskSpin() : state == "done" ? Icon("check", "tx", size: 14) : nil, yields(ND.strong(title)), since.map { DeskSince($0, size: 14, color: "tx2") }]
        if n_all() { head.append(planFold(true)) }
        var rows_: [NSView] = []
        let log_ = doing?["lines"] as? [[String: Any]] ?? nd.talks.lines[str(d, "id") ?? ""] ?? []
        if let l = doing?["lines"] as? [[String: Any]], !l.isEmpty { nd.talks.lines[str(d, "id") ?? ""] = l }
        for s in list {
            let n = num(s["n"]), st = str(s, "state") ?? "open", here = n == cur && !["done", "skipped"].contains(st)
            let mark: NSView = st == "done" ? NDTicked() : here ? NDNumber(n, works ? "work" : "nd-dot", ink: "tx") : NDNumber(n, ink: st == "skipped" ? "tx3" : "tx")
            let w = label(str(s, "text") ?? "", NSFont.systemFont(ofSize: 14, weight: here ? .semibold : .regular), here ? "tx" : st == "skipped" ? "tx3" : "tx2", lines: 0)
            w.setContentCompressionResistancePriority(.init(100), for: .horizontal)
            var col: [NSView] = [w]
            if st == "skipped" { col.append(ND.small(t("nd.skipped"), "tx3")) }
            if here { col += talkLog(log_, most: 3) }
            let words = vstack(col, spacing: 8)
            words.setHuggingPriority(.init(1), for: .horizontal)
            if here, col.count > 1 { words.setCustomSpacing(10, after: w); words.edgeInsets.bottom = 4 }
            let h = hstack([mark, words], spacing: 12)
            h.alignment = .top
            rows_.append(h)
        }
        let bars = NDSteps(list.count, at: max(cur, over), calm: !works)
        let v = vstack([hstack(head, spacing: 8), bars, vstack(rows_, spacing: 8)], spacing: 12)
        return boxed(v, fill: "card", radius: 12, insets: NSEdgeInsets(top: 16, left: 16, bottom: 16, right: 16))
    }
    private func n_all() -> Bool { nd.talks.all }
    private func planFold(_ open: Bool) -> NSView {
        let b = RButton(t(open ? "nd.hidePlan" : "nd.showPlan"), .icon, small: true, icon: open ? "up" : "down") { [weak self] in self?.nd.talks.plan = !open; self?.ndAgain() }
        buttons["talk:planFold"] = b
        return b
    }
    /// The plan on one line, among all that was said (A6).
    private func talkPlanLine(_ plan: [String: Any], _ d: [String: Any]) -> NSView {
        let list = steps(plan), cur = num((d["step"] as? [String: Any])?["n"])
        let at = t("nd.startedAt", ["time": When.date(str(plan, "startedAt")).map { DeskChat.clock($0) } ?? ""])
        let where_ = str(d, "state") == "done" ? at : cur > 0 ? "\(at), \(t("nd.stepOfLow", ["n": "\(cur)", "of": "\(list.count)"]))" : at
        return ndLine([ND.fix(ND.strong(t(list.count == 1 ? "nd.thePlanOne" : "nd.thePlan", ["n": "\(list.count)"]))), spring(), yields(ND.text(where_, "tx2"), fill: false), Icon("down", "tx2", size: 12)], key: "talk:planLine", height: 48, fill: "card", a11y: "\(t("nd.thePlan", ["n": "\(list.count)"])), \(where_)") { [weak self] in
            self?.nd.talks.plan = true; self?.ndAgain()
        }
    }

    // MARK: its box

    /// What an empty reply box says, in the quiet grey whatever box its field was before (an answer's says it in the text's).
    func ndQuietPh(_ f: NSTextField, _ s: String) {
        f.placeholderAttributedString = NSAttributedString(string: s, attributes: [.font: NSFont.systemFont(ofSize: 14), .foregroundColor: Design.color("tx3")])
    }

    private func talkBox(_ id: String, _ d: [String: Any], _ state: String, _ can: [String: Any]) -> NSView {
        let key = "say:talk:\(id)", busy = nd.talks.busy.contains(id), place = "talk:\(id)"
        // Stopped with nothing asked: what comes next, not an answer.
        let only = state == "waiting" && str(d["waiting"] as? [String: Any], "kind") == "reply", said = str(d["waiting"] as? [String: Any], "text")
        let waits = state == "waiting" && !(only && said == t("nd.isAnswered")) ? said : nil
        let ph = t(state == "plan" ? "nd.sayPlan" : state == "working" ? "nd.sayWorking" : only ? "nd.sayNext" : state == "waiting" ? "nd.sayAnswer" : state == "done" ? "nd.sayDone" : "nd.sayMore")
        let say: (String) -> Void = { [weak self] s in self?.talkSay(id, s) }
        let box = sayBox(key, ph, arrow: false, submit: say)
        (box as? DeskSayBox)?.bare = true
        guard let f = fields[key] else { return box }
        ndQuietPh(f, ph)
        let photo = clip(place, f)
        DeskAttach.boxes[place] = DeskPicksPlace(box, f)
        if let strip = picksStrip(place) { DeskAttach.putOver(strip, in: box, field: f) }
        let send = ndSend("talk:send") { [weak self] in self?.talkSay(id, self?.fields[key]?.stringValue ?? "") }
        let has = { [weak self] () -> Bool in self?.fields[key].map { !$0.stringValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || $0.sendEmpty?() == true } ?? false }
        ndLight(send, !busy && has())
        let was = f.onChange
        f.onChange = { [weak self, weak send] v in was?(v); if let send { self?.ndLight(send, !busy && has()) } }
        let a = d["agent"] as? [String: Any]
        let who = whoLabel(str(a, "id"), str(a, "name"), str(a, "modelName"), key: "talk:who", can: can["agent"] as? Bool == true && !nd.talks.agents.isEmpty) { [weak self] k, m in
            var b: [String: Any] = ["id": id, "agent": k]; if let m { b["model"] = m }
            self?.talkPost("agent", b, place: id)
        }
        var foot: [NSView?] = [photo, who, spring()]
        if can["stop"] as? Bool == true {
            let stop = RButton(t("nd.stop"), .normal) { [weak self] in self?.talkPost("stop", ["id": id], place: id) }.sizedText(14)
            stop.titleWeight = .semibold; stop.solid = "nd-press"
            stop.heightAnchor.constraint(equalToConstant: 32).isActive = true
            stop.isEnabled = !busy
            buttons["talk:stop"] = stop
            foot.append(stop)
        }
        foot.append(send)
        let b = NDFocusBox(fill: "nd-field", ring: "nd-boxring", radius: 12)
        b.translatesAutoresizingMaskIntoConstraints = false
        b.ringWidth = 1.5
        b.halo = false
        b.field = f
        let col = vstack([box, hstack(foot, spacing: 8, insets: NSEdgeInsets(top: 0, left: 6, bottom: 0, right: 12)), ND.space(12)], spacing: 0)
        b.addSubview(col)
        NSLayoutConstraint.activate([col.leadingAnchor.constraint(equalTo: b.leadingAnchor), col.trailingAnchor.constraint(equalTo: b.trailingAnchor), col.topAnchor.constraint(equalTo: b.topAnchor), col.bottomAnchor.constraint(equalTo: b.bottomAnchor)])
        let well = DeskDropRow(b)
        well.onItems = { [weak self] items in self?.ndAttach(place, items) }
        let err = nd.talks.errors[id].map { ND.small($0, "bad") }
        return vstack([waits.map { talkWords($0) }, well, err], spacing: 8)
    }
    private func talkSay(_ id: String, _ words: String) {
        let place = "talk:\(id)", key = "say:talk:\(id)", v = words.trimmingCharacters(in: .whitespacesAndNewlines), pics = paths(place)
        guard !v.isEmpty || !pics.isEmpty else { nudge(key, t("panel.typeFirst")); return }
        var b: [String: Any] = ["id": id, "text": v]
        if !pics.isEmpty { b["pictures"] = pics }
        talkPost("say", b, place: id) { [weak self] _ in
            guard let self else { return }
            self.drafts[key] = nil
            self.draftGen[key, default: 0] += 1
            self.fields[key]?.stringValue = ""
            DeskAttach.picks[place] = nil
            self.nd.talks.card?.toEnd()
            self.wantFocus = key
        }
    }

    // MARK: at the right: decided, still open (A3d)

    func ndTalkSide(_ gap: CGFloat) -> [NSView] {
        let n = nd.talks
        guard let id = n.open, let one = n.one, selected == nil, selectedSession == nil, selectedCall == nil else { return [] }
        var out: [NSView] = []
        func card(_ key: String, _ items: [[String: Any]], dot: Bool) -> NSView {
            part(key, DeskView.sigOf([items, n.editing ?? "", id])) {
                let list = items.map { i -> NSView in
                    let iid = str(i, "id") ?? "", text = str(i, "text") ?? ""
                    if n.editing == iid {
                        let f = DeskField("", value: text)
                        f.font = NSFont.systemFont(ofSize: 14)
                        f.onSubmit = { [weak self] s in self?.nd.talks.editing = nil; self?.talkPost("item", ["id": id, "item": iid, "action": "edit", "text": s], place: "item") }
                        fields["talk:item"] = f
                        return boxed(f, fill: "nd-field", ring: "sheet-ring", radius: 8, insets: NSEdgeInsets(top: 7, left: 12, bottom: 7, right: 12))
                    }
                    let l = label(text, NSFont.systemFont(ofSize: 14), "tx", lines: 0)
                    l.setContentCompressionResistancePriority(.init(100), for: .horizontal)
                    let mark: NSView = dot ? vstack([ND.space(6), DK.dot("nd-dot", 8)], spacing: 0) : vstack([ND.space(3), Icon("check", "tx", size: 14)], spacing: 0)
                    let saved = i["saved"] is [String: Any] ? ND.small(t("nd.kept")) : nil
                    let h = hstack([mark, vstack([l, saved], spacing: 2)], spacing: 12)
                    h.alignment = .top
                    let p = ndOpens(h, key: "talk:item:\(iid)", fill: nil, ring: nil, radius: 8, insets: NSEdgeInsets(top: 6, left: 8, bottom: 6, right: 8), hover: "card", a11y: text) { [weak self] in
                        guard let self, let from = self.rows["talk:item:\(iid)"] else { return }
                        self.itemMenu(id, i, decided: !dot).popUp(positioning: nil, at: NSPoint(x: 8, y: from.bounds.height), in: from)
                    }
                    p.menuItems = { [weak self] in self?.itemMenu(id, i, decided: !dot) }
                    return p
                }
                return boxed(vstack(list, spacing: 0), fill: "sheet", ring: "sheet-ring", radius: 14, insets: NSEdgeInsets(top: 10, left: 8, bottom: 10, right: 8))
            }
        }
        let decided = one["decided"] as? [[String: Any]] ?? [], open = one["open"] as? [[String: Any]] ?? []
        if !decided.isEmpty {
            out += [ND.space(24), part("talk:decidedHead", "") { hstack([ND.head(t("nd.decided")), ND.small(t("nd.inThisTalk")), spring()], spacing: 8) }, ND.space(12), card("talk:decided", decided, dot: false)]
        }
        if !open.isEmpty {
            out += [ND.space(decided.isEmpty ? 24 : 16), part("talk:openHead", "") { hstack([ND.text(t("nd.stillOpenHead"), "tx2"), spring()], spacing: 0) }, ND.space(8), card("talk:open", open, dot: true)]
        }
        return out
    }
    func itemMenu(_ id: String, _ i: [String: Any], decided: Bool) -> NSMenu {
        let m = NSMenu(), iid = str(i, "id") ?? ""
        if !decided {
            m.addItem(MenuAction.item(t("nd.talkOfIt")) { [weak self] in
                guard let self else { return }
                self.drafts["say:talk:\(id)"] = str(i, "text"); self.draftGen["say:talk:\(id)", default: 0] += 1; self.wantFocus = "say:talk:\(id)"; self.ndAgain()
            })
        }
        m.addItem(MenuAction.item(t("nd.editWords")) { [weak self] in self?.nd.talks.editing = iid; self?.wantFocus = "talk:item"; self?.ndAgain() })
        if decided, !(i["saved"] is [String: Any]) { m.addItem(MenuAction.item(t("nd.keepDecision")) { [weak self] in self?.talkPost("item", ["id": id, "item": iid, "action": "save"], place: "item") }) }
        m.addItem(MenuAction.item(t("nd.takeOut")) { [weak self] in self?.talkPost("item", ["id": id, "item": iid, "action": "strike"], place: "item") })
        return m
    }

    // MARK: elsewhere on the Desk

    /// Its agent reads and answers now: under Working, as what it is.
    func ndTalkWorking(_ st: HubState) -> [[String: Any]] {
        ndTalkRows(st).filter { r in
            let s = str(r, "state")
            return s == "answering" || (s == "working" && st.work(str(r, "work")) == nil)
        }
    }
    func ndTalkCardRow(_ r: [String: Any], calm: Bool) -> NSView {
        let id = str(r, "id") ?? "", did = r["did"] as? [String: Any], reads = str(r, "state") == "answering"
        return ndCard(key: "talk:\(id)", title: str(r, "title") ?? "", project: DeskView.ndTalkProject(r), agent: str(r["agent"] as? [String: Any], "id"), branch: str(r, "branch"), steps: nil, calm: calm,
                      line: reads ? t(r["project"] is [String: Any] ? "nd.readingProject" : "nd.thinking") : str(r, "says") ?? "", did: str(did, "text"), at: str(did, "at") ?? str(r, "since"), extra: []) { [weak self] in self?.ndOpenTalk(id) }
    }
    /// Its plan is written and waits for Start.
    func ndTalkPlans(_ st: HubState) -> [[String: Any]] { ndTalkRows(st).filter { str($0, "state") == "plan" && str($0, "id") != nd.talks.open } }

    /// The quiet ones among the past conversations: answered, stopped or done.
    func ndTalkPast(_ st: HubState) -> [[String: Any]] {
        ndTalkRows(st).filter { r in
            let s = str(r, "state") ?? "", only = s == "waiting" && ((r["waiting"] as? [String: Any]).flatMap { str($0, "kind") }) == "reply"
            return (["idle", "done"].contains(s) || only) && str(r, "id") != nd.talks.open
        }.map { r in
            ["sessionId": "talk:\(str(r, "id") ?? "")", "talk": str(r, "id") ?? "", "assistant": str(r["agent"] as? [String: Any], "id") ?? "", "title": str(r, "title") ?? "", "branch": r["branch"] ?? NSNull(), "lastAt": str(r, "at") ?? "", "state": "continue",
             "stopped": ndNews(st, talk: r) ? t("nd.isAnswered") : "", "project": r["project"] as? [String: Any] ?? ["id": NSNull(), "name": DeskView.ndTalkProject(r)] as [String: Any]]
        }
    }
    /// A conversation as a task under its project: its state in the pictures' words.
    func ndTalkTask(_ r: [String: Any]) -> (state: String, words: String) {
        let open = str(r, "id") == nd.talks.open
        switch str(r, "state") ?? "" {
        case "waiting":
            // Stopped with nothing asked: it only answered.
            guard ((r["waiting"] as? [String: Any]).flatMap { str($0, "kind") }) == "reply" else { return ("waits", t("nd.isWaiting")) }
            return current.map { ndNews($0, talk: r) } == true ? ("news", t("nd.isAnswered")) : (open ? "open" : "", ND.ago(str(r, "at")))
        case "answering": return ("works", t(r["project"] is [String: Any] ? "nd.readingProject" : "nd.thinking"))
        case "plan": return (open ? "open" : "ready", t("nd.planReadyShort"))
        case "working":
            let s = r["step"] as? [String: Any]
            return ("works", s.map { t("nd.stepOf", ["n": "\(num($0["n"]))", "of": "\(num($0["of"]))"]) } ?? t("nd.isWorking"))
        case "done": return (open ? "open" : "", ND.ago(str(r, "at")))
        default:
            if current.map({ ndNews($0, talk: r) }) == true { return ("news", t("nd.isAnswered")) }
            return (open ? "open" : "", open ? (str(r, "says").flatMap { $0 == t("nd.isAnswered") ? nil : $0 } ?? t("nd.isOpen")) : ND.ago(str(r, "at")))
        }
    }
}

/// A step done: a tick in its round.
final class NDTicked: NSView {
    init() {
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: 20).isActive = true
        heightAnchor.constraint(equalToConstant: 20).isActive = true
        let i = Icon("check", "tx2", size: 12)
        i.translatesAutoresizingMaskIntoConstraints = false
        addSubview(i)
        NSLayoutConstraint.activate([i.centerXAnchor.constraint(equalTo: centerXAnchor), i.centerYAnchor.constraint(equalTo: centerYAnchor)])
    }
    required init?(coder: NSCoder) { fatalError() }
}
