// The first launch (the picture A1): the agents found on this Mac, the projects their own history knows with the recent
// ones ticked, the phone for later, and one button. Shown over the Desk while the board has no project and the page was
// never finished (the hub's onboarding mark, hints `first-run`). A folder can be added by hand or dropped; what lets an
// agent ask here (its hooks and its skill) is said at the foot and done by the same button.

import AppKit

final class NDFirst: Flipped {
    private weak var desk: DeskView?
    private var hub: HubClient? { desk?.host?.hub }
    /// Read from the hub: the agents, the projects of their history, the phone, what is set up in each agent.
    private(set) var agents: [[String: Any]]?, projects: [[String: Any]]?, phone: [String: Any]?, skills: [[String: Any]] = []
    private(set) var ticked: Set<String> = []
    private var touched: Set<String> = [], own: [[String: Any]] = [], made: Set<String> = []
    /// What the button also sets up, unless unticked.
    private(set) var setUp = true
    private(set) var working = false
    private(set) var error: String?
    private var failedOnce = false
    private var askingPhone = false
    private var timer: Timer?
    private var drawn = ""
    private let title = ND.title("")
    private let four = Flipped(), list = Box(fill: "sheet", ring: "sheet-ring", radius: 14), side = Box(fill: "sheet", ring: "sheet-ring", radius: 14), foot = Flipped()
    private let scroll = StackScroll(spacing: 0, insets: NSEdgeInsets(top: 0, left: 16, bottom: 0, right: 16))
    private var head: NSView?, sideCol: NSView?
    private var phoneH: NSLayoutConstraint?
    private(set) var rows: [String: DeskPress] = [:], buttons: [String: RButton] = [:]

    init(_ desk: DeskView) {
        self.desk = desk
        super.init(frame: .zero)
        for v in [title, four, list, side, foot] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = true; addSubview(v) }
        scroll.translatesAutoresizingMaskIntoConstraints = true
        list.addSubview(scroll)
        registerForDraggedTypes([.fileURL])
        setAccessibilityRole(.group)
        setAccessibilityLabel(t("nd.firstTitle"))
    }
    required init?(coder: NSCoder) { fatalError() }
    deinit { timer?.invalidate() }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        timer?.invalidate(); timer = nil
        guard window != nil else { return }
        load()
        // An agent installed or signed in meanwhile, a phone paired: seen without asking.
        let tm = Timer(timeInterval: 5, repeats: true) { [weak self] _ in guard let self, !self.working, self.window?.isVisible == true else { return }; self.load(all: false) }
        RunLoop.main.add(tm, forMode: .common)
        timer = tm
    }

    // MARK: what it reads

    private func load(all: Bool = true) {
        hub?.get("/api/setup/start") { [weak self] code, j in
            guard let self, code == 200 else { return }
            self.agents = j["assistants"] as? [[String: Any]] ?? []
            // No history to take projects from: the folders that look like projects, none ticked.
            self.guesses = (j["folders"] as? [[String: Any]] ?? [])
            self.draw()
        }
        hub?.get("/api/phone") { [weak self] code, j in guard let self, code == 200 else { return }; self.phone = j; self.draw() }
        if all || projects == nil {
            hub?.get("/api/setup/projects") { [weak self] code, j in
                guard let self else { return }
                if code != 200 { self.projects = self.projects ?? (code == 0 ? nil : []) } else { self.projects = j["projects"] as? [[String: Any]] ?? [] }
                for p in self.projects ?? [] where p["recent"] as? Bool == true { if let f = p["path"] as? String, !self.touched.contains(f) { self.ticked.insert(f) } }
                self.draw()
            }
            let q = "/api/setup/skills?ravenryd=\(AppInstall.shared.hookRavenryd.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "")"
            hub?.get(q) { [weak self] code, j in guard let self, code == 200 else { return }; self.skills = j["skills"] as? [[String: Any]] ?? []; self.draw() }
        }
    }
    private var guesses: [[String: Any]] = []

    /// Its rows: the folders added by hand first, then the history's, last used first; with no history at all, the
    /// folders that look like projects.
    private var all: [[String: Any]] {
        let base = projects.map { $0.isEmpty ? guesses : $0 } ?? []
        let mine = Set(own.compactMap { $0["path"] as? String })
        return own + base.filter { !mine.contains($0["path"] as? String ?? "") }
    }
    private var picked: [[String: Any]] { all.filter { ticked.contains($0["path"] as? String ?? "") } }
    /// The agents that can work now.
    private var ready: [[String: Any]] { (agents ?? []).filter { $0["found"] as? Bool == true && $0["signedIn"] as? Bool == true } }
    /// What is left to set up in each ready agent: its hooks, its skill.
    private var toSet: [(kind: String, name: String, hooks: Bool, skill: Bool)] {
        ready.compactMap { a in
            guard let k = a["kind"] as? String, let r = skills.first(where: { $0["kind"] as? String == k }) else { return nil }
            let hk = r["hooks"] as? String ?? "unavailable", installed = r["installed"] as? Bool == true || r["ours"] as? Bool == true
            let h = hk != "unavailable" && hk != "on"
            return h || !installed ? (k, a["name"] as? String ?? k, h, !installed) : nil
        }
    }

    // MARK: drawing

    static let order = ["claude", "codex", "antigravity", "opencode"]
    static func icon(_ kind: String) -> String? { order.contains(kind) ? "agent-\(kind)" : nil }

    private func draw() {
        let sig = DeskView.sigOf([agents ?? [], all, Array(ticked).sorted(), Array(made).sorted(), setUp, working, error ?? "", toSet.map { [$0.kind, $0.hooks, $0.skill] as [Any] },
                                  projects == nil, askingPhone, phoneSig, hub?.waitingFor ?? ""] as [Any])
        guard sig != drawn else { return }
        drawn = sig
        let was = Fonts.four
        Fonts.four = true
        defer { Fonts.four = was; needsLayout = true }
        let kb = rows.first { $0.value === window?.firstResponder }?.key
        rows = [:]; buttons = [:]
        title.stringValue = agents == nil || agents!.contains { $0["found"] as? Bool == true } ? t("nd.firstTitle") : t("nd.firstNone")
        drawAgents(); drawProjects(); drawPhone(); drawFoot()
        if let kb, let r = rows[kb] { window?.makeFirstResponder(r) }
    }

    private func drawAgents() {
        four.subviews.forEach { $0.removeFromSuperview() }
        let as4 = (agents ?? []).enumerated().sorted { a, b in
            let x = NDFirst.order.firstIndex(of: a.element["kind"] as? String ?? "") ?? 9, y = NDFirst.order.firstIndex(of: b.element["kind"] as? String ?? "") ?? 9
            return x != y ? x < y : a.offset < b.offset
        }.map(\.element)
        for a in as4 {
            let kind = a["kind"] as? String ?? "", found = a["found"] as? Bool == true, on = found && a["signedIn"] as? Bool == true
            let words = on ? t("nd.agentReady") : found ? t("nd.agentSignedOut") : t("nd.agentMissing")
            let name = a["name"] as? String ?? ND.agentName(kind) ?? kind
            let c = Box(fill: "sheet", ring: "sheet-ring", radius: 14)
            let h = hstack([NDFirst.icon(kind).map { Icon($0, "tx", size: 24) }, vstack([ND.strong(name), ND.small(words, on ? "ok" : "tx2")], spacing: 2)], spacing: 12)
            h.translatesAutoresizingMaskIntoConstraints = false
            c.addSubview(h)
            NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: c.leadingAnchor, constant: 16), h.trailingAnchor.constraint(lessThanOrEqualTo: c.trailingAnchor, constant: -8), h.centerYAnchor.constraint(equalTo: c.centerYAnchor)])
            c.setAccessibilityElement(true)
            c.setAccessibilityLabel("\(name), \(words)")
            if found, !on { c.toolTip = t("nd.signInTip", ["name": name]) }
            four.addSubview(c)
        }
    }

    /// "Today", "Yesterday", "3 days ago".
    static func day(_ iso: String?) -> String {
        guard let d = When.date(iso) else { return "" }
        let cal = Calendar.current
        let n = cal.dateComponents([.day], from: cal.startOfDay(for: d), to: cal.startOfDay(for: When.now())).day ?? 0
        return n <= 0 ? t("nd.today") : n == 1 ? t("nd.yesterday") : t("nd.agoSpan", ["span": ND.span(n)])
    }

    private func drawProjects() {
        head?.removeFromSuperview()
        let add = RButton(t("nd.addFolder"), .link) { [weak self] in self?.choose() }.sizedText(14)
        add.isEnabled = !working
        buttons["folder"] = add
        let h = vstack([hstack([ND.head(t("nd.projects")), spring(), add], spacing: 8), yields(ND.text(t("nd.firstProjects"), "tx2"))], spacing: 4)
        h.translatesAutoresizingMaskIntoConstraints = false
        list.addSubview(h)
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: list.leadingAnchor, constant: 16), h.trailingAnchor.constraint(equalTo: list.trailingAnchor, constant: -16), h.topAnchor.constraint(equalTo: list.topAnchor, constant: 16)])
        head = h
        var v: [NSView] = []
        if let f = hub?.waitingFor { v.append(say(t("nd.allowFolder", ["folder": hub?.waitingFolder ?? f]))) }
        if projects == nil { v.append(say(t("nd.lookingProjects"), spin: true)) }
        else if all.isEmpty { v.append(say(t("nd.noHistory"))) }
        for p in all { v.append(row(p)) }
        scroll.set(v, layout: false)
    }
    private func say(_ s: String, spin: Bool = false) -> NSView {
        let l = label(s, NSFont.systemFont(ofSize: 14), "tx2", lines: 0)
        l.setContentCompressionResistancePriority(.init(100), for: .horizontal)
        return vstack([ND.rule(), hstack([spin ? DeskSpin() : nil, l, spring()], spacing: 8)], spacing: 16, insets: NSEdgeInsets(top: 0, left: 0, bottom: 16, right: 0))
    }

    private func row(_ p: [String: Any]) -> NSView {
        let path = p["path"] as? String ?? "", name = p["name"] as? String ?? "", on = ticked.contains(path), done = made.contains(path)
        let n = (p["conversations"] as? NSNumber)?.intValue ?? 0
        let when = NDFirst.day(p["lastAt"] as? String)
        let facts = done ? t("nd.added") : when.isEmpty ? t("nd.noneYet") : "\(when), " + (n == 0 ? t("nd.noneRecent") : t(n == 1 ? "nd.oneRecent" : "nd.nRecent", ["n": "\(n)"]))
        let kinds = (p["assistants"] as? [String] ?? []).compactMap(NDFirst.icon).map { Icon($0, "tx", size: 14) as NSView }
        let meta = hstack([ND.fix(ND.small(facts))] + kinds + [spring()], spacing: 8)
        let copies = (p["copies"] as? NSNumber)?.intValue ?? 0
        let where_ = ND.mono(p["short"] as? String ?? path)
        where_.lineBreakMode = .byTruncatingMiddle
        where_.alignment = .right
        where_.setContentCompressionResistancePriority(.init(600), for: .horizontal)
        let more = copies > 0 ? ND.small(t(copies == 1 ? "nd.oneCopy" : "nd.nCopies", ["n": "\(copies)"])) : nil
        // A column's lines share one width: this one gives way, so the path over it is whole.
        more?.alignment = .right
        more?.setContentHuggingPriority(.init(150), for: .horizontal)
        let right = vstack([where_, more], spacing: 2)
        right.setHuggingPriority(.init(200), for: .horizontal)
        let left = vstack([ND.strong(name, on ? "tx" : "tx2"), meta], spacing: 2)
        left.setContentCompressionResistancePriority(.init(500), for: .horizontal)
        let h = hstack([NDTick(on), left, spring(), right], spacing: 12)
        h.translatesAutoresizingMaskIntoConstraints = false
        let r = DeskPress(fill: nil)
        r.translatesAutoresizingMaskIntoConstraints = false
        r.addSubview(h)
        let line = ND.rule()
        r.addSubview(line)
        NSLayoutConstraint.activate([r.heightAnchor.constraint(equalToConstant: 56), h.leadingAnchor.constraint(equalTo: r.leadingAnchor), h.trailingAnchor.constraint(equalTo: r.trailingAnchor), h.centerYAnchor.constraint(equalTo: r.centerYAnchor),
                                     line.leadingAnchor.constraint(equalTo: r.leadingAnchor), line.trailingAnchor.constraint(equalTo: r.trailingAnchor), line.topAnchor.constraint(equalTo: r.topAnchor)])
        r.key = path
        r.opens = true
        r.onPress = { [weak self] in self?.tick(path) }
        r.setAccessibilityElement(true)
        r.setAccessibilityRole(.checkBox)
        r.setAccessibilityValue(on ? 1 : 0)
        r.setAccessibilityLabel("\(name), \(facts), \(p["short"] as? String ?? path)")
        rows[path] = r
        return r
    }
    private func tick(_ path: String) {
        guard !working, !made.contains(path) else { return }
        touched.insert(path)
        if ticked.contains(path) { ticked.remove(path) } else { ticked.insert(path) }
        draw()
    }

    // MARK: a folder by hand

    /// The folder the self-test chooses, in place of the panel.
    var testFolder: String?
    private func choose() {
        if let f = testFolder { take(f); return }
        let p = NSOpenPanel()
        p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true
        p.prompt = t("start.choosePrompt")
        guard let w = window else { return }
        p.beginSheetModal(for: w) { [weak self] r in if r == .OK, let u = p.url { self?.take(u.path) } }
    }
    func take(_ path: String) {
        let home = NSHomeDirectory()
        if !all.contains(where: { $0["path"] as? String == path }) {
            own.insert(["path": path, "name": (path as NSString).lastPathComponent, "short": path.hasPrefix(home + "/") ? "~" + path.dropFirst(home.count) : path], at: 0)
        }
        ticked.insert(path); touched.insert(path)
        draw()
    }
    private func folder(_ s: NSDraggingInfo) -> String? {
        guard !working, let u = (s.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL])?.first else { return nil }
        var dir: ObjCBool = false
        return FileManager.default.fileExists(atPath: u.path, isDirectory: &dir) && dir.boolValue ? u.path : nil
    }
    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { guard folder(s) != nil else { return [] }; list.ring = "work"; return .copy }
    override func draggingExited(_ s: NSDraggingInfo?) { list.ring = "sheet-ring" }
    override func performDragOperation(_ s: NSDraggingInfo) -> Bool { list.ring = "sheet-ring"; guard let f = folder(s) else { return false }; take(f); return true }

    // MARK: the phone

    private var phoneSig: String {
        let app = phone?["app"] as? [String: Any]
        return "\(phone?["access"] as? Bool ?? false)|\((app?["svg"] as? String)?.hashValue ?? 0)|\((phone?["devices"] as? [Any])?.count ?? 0)|\((app?["hosts"] as? [String])?.count ?? 0)"
    }
    private func drawPhone() {
        sideCol?.removeFromSuperview()
        let wraps = { (s: String, size: CGFloat) -> NSTextField in
            let l = label(s, NSFont.systemFont(ofSize: size), "tx2", lines: 0)
            l.setContentCompressionResistancePriority(.init(100), for: .horizontal)
            return l
        }
        let app = phone?["access"] as? Bool == true ? phone?["app"] as? [String: Any] : nil
        let paired = !((phone?["devices"] as? [Any]) ?? []).isEmpty
        var beside: [NSView?] = []
        if paired { beside = [hstack([Icon("check", "ok", size: 14), wraps(t("nd.phonePaired"), 14)], spacing: 8)] }
        else if let svg = app?["svg"] as? String, !((app?["hosts"] as? [String])?.isEmpty ?? false), let img = PhoneCard.qrImage(svg) {
            let iv = NSImageView()
            iv.image = img
            iv.imageScaling = .scaleProportionallyUpOrDown
            iv.setAccessibilityLabel(t("nd.phoneQr"))
            iv.translatesAutoresizingMaskIntoConstraints = false
            iv.widthAnchor.constraint(equalToConstant: 124).isActive = true
            iv.heightAnchor.constraint(equalToConstant: 124).isActive = true
            let q = boxed(iv, fill: nil, radius: 8, insets: NSEdgeInsets(top: 8, left: 8, bottom: 8, right: 8))
            q.rawFill = .white
            q.setContentHuggingPriority(.required, for: .horizontal)
            beside = [hstack([q, spring()], spacing: 0), wraps(t("nd.phoneScan"), 12), (app?["code"] as? String).map { ND.mono($0, "tx") }]
        } else if phone?["access"] as? Bool == true { beside = [wraps(t("phone.noAddress"), 12)] }
        else {
            // The code shows once this Mac answers phones: said on the button's line, never turned on by itself.
            let b = RButton(t("nd.phoneShow"), .normal) { [weak self] in self?.showCode() }.sizedText(14)
            b.titleWeight = .semibold
            b.isEnabled = !askingPhone && phone != nil
            buttons["phone"] = b
            beside = [hstack([b, spring()], spacing: 0), wraps(t("nd.phoneOpens"), 12)]
        }
        let bs = vstack(beside, spacing: 12)
        let pic = NDPhone()
        phoneH = pic.heightAnchor.constraint(equalToConstant: 236)
        phoneH?.isActive = true
        let h = hstack([pic, bs], spacing: 24)
        h.alignment = .top
        let col = vstack([hstack([ND.head(t("nd.phoneTitle")), ND.small(t("nd.optional")), spring()], spacing: 8), wraps(t("nd.phoneLine"), 14), h, ND.rule(), wraps(t("nd.phoneHow"), 14)], spacing: 16)
        col.setCustomSpacing(4, after: col.arrangedSubviews[0])
        col.setCustomSpacing(24, after: h)
        side.addSubview(col)
        NSLayoutConstraint.activate([col.leadingAnchor.constraint(equalTo: side.leadingAnchor, constant: 16), col.trailingAnchor.constraint(equalTo: side.trailingAnchor, constant: -16), col.topAnchor.constraint(equalTo: side.topAnchor, constant: 16)])
        sideCol = col
    }
    private func showCode() {
        askingPhone = true; draw()
        hub?.post("/api/phone/access", ["on": true]) { [weak self] code, j in
            guard let self else { return }
            self.askingPhone = false
            if code == 200, j["access"] != nil { self.phone = j } else if code != 200 { self.error = j["error"] as? String ?? t("phone.accessFailed") }
            self.draw()
            self.load(all: false)
        }
    }

    // MARK: the one button

    private func drawFoot() {
        foot.subviews.forEach { $0.removeFromSuperview() }
        let n = picked.filter { !made.contains($0["path"] as? String ?? "") }.count
        let recent = picked.reduce(0) { $0 + (($1["conversations"] as? NSNumber)?.intValue ?? 0) }
        let go = RButton(working ? t("nd.adding") : failedOnce && n == 0 ? t("nd.openDesk") : n == 0 ? t("nd.goOn") : t(n == 1 ? "nd.addOne" : "nd.addN", ["n": "\(n)"]), .primary) { [weak self] in self?.go() }.sizedText(14)
        go.titleWeight = .semibold
        go.isEnabled = !working
        go.keyEquivalent = "\r"
        go.heightAnchor.constraint(equalToConstant: 36).isActive = true
        go.widthAnchor.constraint(greaterThanOrEqualToConstant: 88).isActive = true
        buttons["add"] = go
        let words = error ?? (ready.isEmpty && agents != nil ? t("nd.needAgent") : n == 0 ? t("nd.addLater") : recent == 0 ? "" : t(recent == 1 ? "nd.comeOne" : "nd.comeN", ["n": "\(recent)"]))
        let w = label(words, NSFont.systemFont(ofSize: 14), error != nil ? "bad" : "tx2", lines: 2)
        w.alignment = .right
        w.setContentCompressionResistancePriority(.init(740), for: .horizontal)
        var left: NSView?
        let names = toSet.map(\.name)
        if !names.isEmpty {
            let txt = label(t("nd.setUpLine", ["agents": names.count == 1 ? names[0] : names.dropLast().joined(separator: ", ") + " " + t("nd.and") + " " + names.last!]), NSFont.systemFont(ofSize: 12), "tx2", lines: 2)
            txt.setContentCompressionResistancePriority(.init(400), for: .horizontal)
            let h = hstack([NDTick(setUp), txt], spacing: 12)
            let r = DeskPress(fill: nil)
            r.translatesAutoresizingMaskIntoConstraints = false
            h.translatesAutoresizingMaskIntoConstraints = false
            r.addSubview(h)
            NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: r.leadingAnchor), h.trailingAnchor.constraint(equalTo: r.trailingAnchor), h.centerYAnchor.constraint(equalTo: r.centerYAnchor), r.heightAnchor.constraint(equalToConstant: 36)])
            r.opens = true
            r.key = "setup"
            r.onPress = { [weak self] in guard let self, !self.working else { return }; self.setUp.toggle(); self.draw() }
            r.setAccessibilityElement(true)
            r.setAccessibilityRole(.checkBox)
            r.setAccessibilityValue(setUp ? 1 : 0)
            r.setAccessibilityLabel(txt.stringValue)
            rows["setup"] = r
            left = r
        }
        let h = hstack([left, spring(), working ? DeskSpin() : nil, w, go], spacing: 16)
        foot.addSubview(h)
        h.translatesAutoresizingMaskIntoConstraints = false
        // On the cards' left edge the tick stands where the projects' ticks do.
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: foot.leadingAnchor, constant: 16), h.trailingAnchor.constraint(equalTo: foot.trailingAnchor), h.topAnchor.constraint(equalTo: foot.topAnchor), h.heightAnchor.constraint(equalToConstant: 36)])
    }

    private func go() {
        guard !working, hub != nil else { return }
        working = true; error = nil
        draw()
        let left = picked.filter { !made.contains($0["path"] as? String ?? "") }
        add(left[...], failed: [])
    }
    /// The ticked projects, one after the other; what fails is said and stays ticked.
    private func add(_ rest: ArraySlice<[String: Any]>, failed: [String]) {
        guard let p = rest.first else {
            if let e = failed.first { stop(e); return }
            setNext(setUp ? toSet[...] : [])
            return
        }
        let path = p["path"] as? String ?? "", name = p["name"] as? String ?? ""
        hub?.post("/api/project/new", ["name": name, "existingFolder": path, "open": false]) { [weak self] code, j in
            guard let self else { return }
            if code == 200 { self.made.insert(path) }
            self.add(rest.dropFirst(), failed: code == 200 ? failed : failed + [t("nd.addFailed", ["name": name, "why": j["error"] as? String ?? "\(code)"])])
        }
    }
    private func stop(_ e: String) { working = false; failedOnce = true; error = e; draw() }

    private func setNext(_ rest: ArraySlice<(kind: String, name: String, hooks: Bool, skill: Bool)>) {
        guard let s = rest.first else { finish(); return }
        let d = AppInstall.shared.hookRavenryd
        let next = { [weak self] in
            guard let self else { return }
            self.hub?.post("/api/onboarding", ["setup": [s.kind: true]]) { _, _ in }
            self.setNext(rest.dropFirst())
        }
        let skill = { [weak self] in
            guard let self else { return }
            guard s.skill else { next(); return }
            let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.0.0"
            self.hub?.post("/api/setup/skills", ["kind": s.kind, "on": true, "ravenryd": d, "version": version]) { code, j in
                code == 200 ? next() : self.stop(t("nd.setUpFailed", ["name": s.name, "why": j["error"] as? String ?? "\(code)"]))
            }
        }
        guard s.hooks else { skill(); return }
        hub?.post("/api/setup/hooks", ["ravenryd": d, "only": s.kind]) { [weak self] code, j in
            code == 200 ? skill() : self?.stop(t("nd.setUpFailed", ["name": s.name, "why": j["error"] as? String ?? "\(code)"]))
        }
    }
    private func finish() {
        SettingsWindow.said("hooks")
        working = false
        desk?.ndFirstDone()
    }

    // MARK: layout (the picture's: 1080 wide at most, 32 under the bar; lower, the list scrolls and the button stays)

    override func layout() {
        super.layout()
        let w = min(1080, bounds.width - 64), x = ((bounds.width - w) / 2).rounded()
        title.frame = NSRect(x: x - 2, y: 32, width: w, height: 30)
        four.frame = NSRect(x: x, y: 77, width: w, height: 70)
        let n = CGFloat(max(1, four.subviews.count)), each = (w - 12 * (n - 1)) / n
        for (i, v) in four.subviews.enumerated() { v.frame = NSRect(x: CGFloat(i) * (each + 12), y: 0, width: each, height: 70) }
        let y: CGFloat = 163, room = max(200, bounds.height - y - 16 - 36 - 24)
        let sw: CGFloat = min(400, (w * 0.42).rounded())
        phoneH?.constant = 236
        let headH = ceil(head?.fittingSize.height ?? 42) + 16 + 12
        side.frame = NSRect(x: x + w - sw, y: y, width: sw, height: room)
        side.layoutSubtreeIfNeeded()
        var ph = (sideCol?.frame.height ?? 300) + 32
        if ph > room { phoneH?.constant = max(150, 236 - (ph - room)); side.layoutSubtreeIfNeeded(); ph = (sideCol?.frame.height ?? 300) + 32 }
        let rowsH = scroll.stack.arrangedSubviews.reduce(CGFloat(0)) { $0 + ($1 is DeskPress ? 56 : ceil($1.fittingSize.height)) }
        let h = min(room, max(ph, headH + rowsH))
        list.frame = NSRect(x: x, y: y, width: w - sw - 16, height: h)
        side.frame.size.height = h
        scroll.frame = NSRect(x: 0, y: headH, width: list.frame.width, height: max(10, h - headH - 1))
        foot.frame = NSRect(x: x, y: y + h + 16, width: w, height: 36)
    }
}

/// A tick in a square (18, its corners 5): blue and ticked, or an empty ring.
final class NDTick: NSView {
    let on: Bool
    init(_ on: Bool) {
        self.on = on
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: 18).isActive = true
        heightAnchor.constraint(equalToConstant: 18).isActive = true
        setContentHuggingPriority(.required, for: .horizontal)
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override func hitTest(_ p: NSPoint) -> NSView? { nil }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            if on {
                Design.color("work").setFill()
                NSBezierPath(roundedRect: bounds, xRadius: 5, yRadius: 5).fill()
                let p = NSBezierPath()
                p.move(to: NSPoint(x: 5.2, y: 9.4)); p.line(to: NSPoint(x: 7.9, y: 12)); p.line(to: NSPoint(x: 12.8, y: 6.4))
                p.lineWidth = 1.8; p.lineCapStyle = .round; p.lineJoinStyle = .round
                NSColor.white.setStroke(); p.stroke()
            } else {
                let p = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.75, dy: 0.75), xRadius: 4.5, yRadius: 4.5)
                p.lineWidth = 1.5
                Design.color("nd-dot").setStroke(); p.stroke()
            }
        }
    }
}

/// What a question looks like on a phone (172 wide): the same in both themes, as the phone's own page is dark.
final class NDPhone: Box {
    init() {
        super.init(radius: 26)
        rawFill = NSColor(srgbRed: 0.047, green: 0.047, blue: 0.055, alpha: 1)
        ring = "nd-phone"; ringWidth = 2
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: 172).isActive = true
        setContentHuggingPriority(.required, for: .horizontal)
        let grey = NSColor(white: 0.66, alpha: 1)
        let line = { (s: String, size: CGFloat, w: NSFont.Weight, c: NSColor) -> NSTextField in
            let l = label(s, NSFont.systemFont(ofSize: size, weight: w), "tx", lines: 0)
            l.textColor = c
            l.preferredMaxLayoutWidth = 148
            return l
        }
        let key = { (s: String) -> NSView in
            let b = Box(radius: 8)
            b.rawFill = NSColor(srgbRed: 0.208, green: 0.208, blue: 0.231, alpha: 1)
            b.translatesAutoresizingMaskIntoConstraints = false
            let l = line(s, 14, .semibold, .white)
            l.translatesAutoresizingMaskIntoConstraints = false
            b.addSubview(l)
            NSLayoutConstraint.activate([b.heightAnchor.constraint(equalToConstant: 28), l.centerXAnchor.constraint(equalTo: b.centerXAnchor), l.centerYAnchor.constraint(equalTo: b.centerYAnchor)])
            return b
        }
        let ask = line(t("nd.phoneAsk"), 14, .semibold, .white)
        let col = vstack([line(t("nd.phoneWho"), 12, .regular, grey), ask, key(t("nd.phoneA")), key(t("nd.phoneB"))], spacing: 8)
        col.setCustomSpacing(4, after: col.arrangedSubviews[0])
        col.setCustomSpacing(12, after: ask)
        addSubview(col)
        NSLayoutConstraint.activate([col.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 12), col.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -12), col.topAnchor.constraint(equalTo: topAnchor, constant: 26)])
        setAccessibilityElement(true)
        setAccessibilityRole(.image)
        setAccessibilityLabel(t("nd.phoneHow"))
    }
    required init?(coder: NSCoder) { fatalError() }
}

extension DeskView {
    /// The board's own projects, not a folder an agent happens to run in.
    private func ndHasProjects(_ st: HubState) -> Bool { st.projects.contains { $0.raw["unowned"] as? Bool != true && $0.raw["loose"] as? Bool != true } }

    /// Before the first project: the first launch over the Desk, once (the hub's mark).
    func ndFirstCheck(_ st: HubState) {
        guard let hub = host?.hub, !nd.firstDone, nd.first == nil, !nd.firstAsked, !hub.starting, st.raw["generatedAt"] is String || st.raw["generatedAt"] is NSNumber else { return }
        if ndHasProjects(st) { nd.firstDone = true; return }
        nd.firstAsked = true
        hub.get("/api/onboarding") { [weak self] code, j in
            guard let self else { return }
            guard code == 200 else { DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in self?.nd.firstAsked = false; self?.ndAgain() }; return }
            if (j["hints"] as? [String: Any])?["first-run"] as? Bool == true { self.nd.firstDone = true; return }
            guard let now = self.current, !self.ndHasProjects(now) else { self.nd.firstDone = true; return }
            let f = NDFirst(self)
            self.nd.first = f
            self.log.append("first launch")
            self.addSubview(f)
            self.needsLayout = true
            self.ndAgain()
        }
    }
    func ndFirstDone() {
        nd.firstDone = true
        nd.first?.removeFromSuperview()
        nd.first = nil
        log.append("first launch done")
        Hints.shared.dismiss("first-run")
        nd.past.forget()
        wantFocus = "nd:box"
        needsLayout = true
        ndAgain()
    }
    /// Its frame, all under it out of sight and out of the keyboard's way. True while it shows.
    func ndFirstPlace() -> Bool {
        guard let f = nd.first else { return false }
        for v in [nav, foot, sidePages, sideLine, sideEdge, sideFade, column, pageColumn, pinBar, traceBar, nd.wait, nd.foot, nd.more] as [NSView] { v.isHidden = true }
        detail?.isHidden = true; pageView?.isHidden = true
        f.frame = NSRect(x: 0, y: DeskView.barH, width: bounds.width, height: max(10, bounds.height - DeskView.barH))
        return true
    }
}
