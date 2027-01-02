// A project's page under the Desk's sidebar (docs/NAVIGATION.md, the
// navigation picture A, A-project-mac.png): its row in the sidebar opens it.
// Its head (the folder, the name, "N needs you", "N moving", "N done", Open in
// terminal, New work in it); Waiting on you (its calls, the Desk's, one line
// each, Answer); Moving (each piece of work with its step bars, its step,
// its current line, Chat, Trace, Steer); the brief's first lines and the
// objectives beside them; Sessions as Trace (each session's newest line,
// Chat, Open in terminal); Done (the work accepted, each opening its piece of
// work, its checks and proofs, in the panel).
//
// Chat first (the maintainer, 2026-12-01: "I didnt see the chat on the mac
// version?"): pressing a session's or a piece of work's row opens its chat in
// the panel beside the page, on its Chat tab, as the Desk does; Chat is also
// a link on each. The hub composes the page (GET /api/project/page,
// hub/server/projectpage.mjs); the calls are the Desk's own.

import AppKit

extension DeskView {
    /// The project page's data for the project shown (nil until the hub answered).
    var projectData: [String: Any]? { projectPageData?.project == scope ? projectPageData?.page : nil }

    /// Asks the hub for the page of the project shown: at once when it changed, else every few seconds with the state.
    func fetchProject(force: Bool = false) {
        guard let pid = scope, let hub = host?.hub else { return }
        if !force, projectPageData?.project == pid, Date().timeIntervalSince(projectAsked) < 2.5 {
            // Asked a moment ago: once more when that moment is over, so a change right after is not missed.
            if !projectAgain { projectAgain = true; DispatchQueue.main.asyncAfter(deadline: .now() + 2.6) { [weak self] in self?.projectAgain = false; self?.fetchProject() } }
            return
        }
        projectAsked = Date()
        hub.get("/api/project/page?id=\(pid.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? pid)") { [weak self] code, j in
            guard let self, code == 200, let page = j["page"] as? [String: Any], self.scope == pid else { return }
            let sig = (try? JSONSerialization.data(withJSONObject: page, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? ""
            guard sig != self.projectPageData?.sig else { return }
            self.projectPageData = (pid, page, sig)
            self.signature = ""
            self.update(self.current)
        }
    }

    /// A session of the project shown as the Desk lists one (the hub's `desk` on each row): any session opens its chat.
    func pageSession(_ key: String?) -> HubDeskSession? {
        guard let key, let rows = projectData?["sessions"] as? [[String: Any]] else { return nil }
        return rows.first { $0["key"] as? String == key }.flatMap { $0["desk"] as? [String: Any] }.map { HubDeskSession($0) }
    }

    /// A session the Desk lists, else one of the project page's.
    func anySession(_ st: HubState, _ key: String?) -> HubDeskSession? {
        st.deskSession(key) ?? pageSession(key) ?? (key != nil && heldSession?.key == key ? heldSession : nil)
    }

    // MARK: the page

    func projectPage(_ st: HubState, _ pid: String) -> [NSView] {
        guard let p = st.project(pid) else { return [DK.text(t("pp.gone"), 14, "tx2")] }
        let d = projectData
        let calls = projectCalls(st, pid)
        let counts = d?["counts"] as? [String: Any] ?? [:]
        let nMoving = (counts["moving"] as? NSNumber)?.intValue ?? 0, nDone = (counts["done"] as? NSNumber)?.intValue ?? 0
        var out: [NSView] = []
        // A narrow column (its chat open beside the page): one column, the head's buttons under the name.
        let narrow = main.frame.width > 0 && main.frame.width < 780

        // The head: the folder over the name and its counts; Open in terminal and New work at the right.
        let pills: [NSView?] = [
            calls.isEmpty ? nil : countPill(t("pp.needsYou", ["n": "\(calls.count)"]), "you", "you-t"),
            nMoving == 0 ? nil : countPill(t("pp.moving", ["n": "\(nMoving)"]), "work", "work-t"),
            nDone == 0 ? nil : countPill(t("pp.done", ["n": "\(nDone)"]), "tx2", nil, ring: "sep"),
        ]
        let name = fixedLabel(p.name, Fonts.pt(27, .bold))
        let term = textButton(t("pp.openInTerminal"), "shell", key: "pp:terminal") { [weak self] in self?.openInTerminal(pid) }
        let new = DK.button("+  " + t("pp.newWorkIn", ["name": p.name]), .primary, big: false) { [weak self] in self?.host?.newWork(pid) }
        buttons["pp:newWork"] = new
        // The folder over the name opens in Finder (SESS-046, kept: the project's files, not session plumbing).
        let folderWords = (d?["folder"] as? String) ?? p.folderShort ?? ""
        let folderLink = RButton(folderWords, .link) { [weak self] in
            self?.log.append("pp folder \(pid)")
            self?.host?.hub.post("/api/project/open-folder", ["projectId": pid]) { [weak self] code, j in
                if code != 200 { self?.failed("pp:folder", j["error"] as? String ?? "\(code)") }
            }
        }.sizedText(12.5)
        folderLink.titleColor = "work"
        folderLink.toolTip = t("project.openFolder")
        buttons["pp:folder"] = folderLink
        let folder: NSView = p.folder == nil || p.machine != nil ? DK.small(folderWords, "tx3", 12.5) : folderLink
        // Its buttons beside its name, or under it when the column is narrow (its chat open beside the page).
        if narrow {
            let nameRow = hstack([name, hstack(pills, spacing: 8), spring()], spacing: 14)
            nameRow.alignment = .centerY
            out.append(vstack([folder, nameRow, hstack([term, new, spring()], spacing: 10)], spacing: 6))
        } else {
            let nameRow = hstack([name, hstack(pills, spacing: 8), spring(), term, new], spacing: 14)
            nameRow.alignment = .centerY
            out.append(vstack([folder, nameRow], spacing: 2))
        }

        // Waiting on you, Ready to accept and Moving on the left; the brief and the objectives beside them.
        var left: [NSView] = []
        if !calls.isEmpty {
            left.append(DK.head(t("pp.waitingOnYou"), "you", calls.count))
            left.append(vstack(calls.map { waitingRow(st, $0) }, spacing: 10))
        }
        let ready = st.works.filter { $0.project == pid && $0.state == "ready" }
        if !ready.isEmpty {
            left.append(DK.head(t("desk.readyToAccept"), "ok", ready.count))
            left.append(vstack(ready.map { readyCardFor($0) }, spacing: 10))
        }
        let moving = d?["moving"] as? [[String: Any]] ?? []
        if !moving.isEmpty {
            left.append(DK.head(t("pp.movingHead"), "work", moving.count))
            left.append(vstack(moving.map { movingCard(st, $0) }, spacing: 12))
        }
        // A session of it on a machine that is away (docs/REMOTE.md, F4): said at the head, as its Desk row says it.
        let sessionsNow = d?["sessions"] as? [[String: Any]] ?? []
        if let a = sessionsNow.compactMap({ ($0["away"] as? [String: Any]).flatMap(DeskAway.init) }).first {
            let line = hstack([Icon(a.mark, a.tint, size: 13), yields(label(DK.awayHead(a), Fonts.pt(14, .semibold), a.tint)), spring()], spacing: 6)
            left.append(vstack([line, DK.awayLast(a).map { DK.text($0, 13, "tx2") }], spacing: 3))
        }
        if left.isEmpty {
            // Nothing waits on the person and no piece of work moves. Its sessions that work outside a piece of work
            // are what works here, listed with what each does now; only when none works either does the page say
            // nothing moves (it said so beside a working session before). Then, as an idle project (translated from
            // the old Continue and Revive, docs/NAVIGATION.md Carried over): new work, or Talk about where it goes
            // next; never an empty page.
            let working = sessionsNow.filter { ($0["state"] as? String) == "working" }
            if working.isEmpty {
                left.append(DK.text(t("pp.nothingMoves"), 14, "tx2"))
            } else {
                left.append(DK.head(t("desk.moving"), "work", working.count))
                for x in working {
                    let key = x["key"] as? String ?? ""
                    let doing = [x["verb"] as? String, x["text"] as? String].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")
                    let row = hstack([DK.live(7), DK.headline(x["name"] as? String ?? "", 14.5), yields(label(doing.isEmpty ? t("desk.nowWorking") : doing, Fonts.pt(13), "tx2")), spring()], spacing: 9)
                    let r = pressable(boxed(row, fill: nil, radius: 8, insets: NSEdgeInsets(top: 6, left: 6, bottom: 6, right: 6)), key: "pp:working:\(key)") { [weak self] in self?.openChat(key) }
                    r.setAccessibilityRole(.button)
                    r.setAccessibilityLabel("\(x["name"] as? String ?? ""), \(doing)")
                    left.append(r)
                }
            }
            let talk = textButton(t("pp.talkAbout"), "ask", key: "pp:talkAbout") { [weak self] in self?.talkAbout(t("pp.talkAboutSeed", ["name": p.name]), project: p.id) }
            left.append(hstack([talk, spring()], spacing: 10))
        }
        var right: [NSView] = []
        if let b = d?["brief"] as? [String: Any] { right.append(briefCard(pid, b)) }
        else if d != nil {
            // No brief yet (translated from Write the brief): its intent drafted with the Talk lead, never a session prompt.
            let draft = RButton(t("pp.draftInTalk"), .link) { [weak self] in self?.talkAbout(t("pp.draftBriefSeed", ["name": p.name]), project: p.id) }.sizedText(13.5)
            draft.titleColor = "work"
            buttons["pp:draftBrief"] = draft
            let head = hstack([label(t("pp.brief"), Fonts.pt(15, .bold)), spring(), draft], spacing: 8)
            head.alignment = .firstBaseline
            right.append(DK.card([head, DK.text(t("pp.noBrief"), 13.5, "tx2")], spacing: 10, fill: "card", radius: 14, pad: 18))
        }
        if let objs = d?["objectives"] as? [[String: Any]], !objs.isEmpty { right.append(objectivesCard(objs)) }
        let twoColumns = !(right.isEmpty || narrow)

        // Sessions as Trace, then Done (the work accepted, newest first). In two columns (the project layout picture A,
        // docs/design/project-layout/A-quiet-mac.png and A-busy-mac.png; 2026-12-12: "I couldnt find the sessions"):
        // in the main column right under the status line or the work, beside the brief and the objectives, keeping
        // the main column's width past them. In one column, under everything, as before.
        var below: [NSView] = []
        let sessions = d?["sessions"] as? [[String: Any]] ?? []
        if !sessions.isEmpty {
            below.append(DK.head(t("pp.sessions"), "tx3", sessions.count))
            below.append(sessionsCard(sessions, narrow: narrow, stacked: twoColumns))
        }
        if let done = d?["done"] as? [String: Any], let rows = done["rows"] as? [[String: Any]], !rows.isEmpty {
            let h = hstack([label(t("pp.doneHead"), Fonts.pt(17, .bold)), fixedLabel("· \(rows.count)", Fonts.pt(17, .bold), "ok"), DK.small(t("pp.doneSub"), "tx3", 13), spring()], spacing: 8)
            h.alignment = .firstBaseline
            below.append(h)
            below.append(doneCard(rows))
        }

        if !twoColumns {
            out.append(vstack(left + [DK.filler()], spacing: 12))
            out += right
            out += below
        } else {
            // The picture's two columns: the work and its sessions at the left, the brief and the objectives at the
            // right, each as tall as it is. A section head after other words gets a section's room above it.
            let all = left + below
            let lc = vstack(all + [DK.filler()], spacing: 12)
            // below holds head, card, head, card: each head after other words.
            for i in stride(from: 0, to: below.count, by: 2) where left.count + i > 0 { lc.setCustomSpacing(26, after: all[left.count + i - 1]) }
            lc.identifier = NSUserInterfaceItemIdentifier("pp:mainColumn")
            let rc = vstack(right + [DK.filler()], spacing: 14)
            rc.identifier = NSUserInterfaceItemIdentifier("pp:sideColumn")
            let row = hstack([lc, rc], spacing: 22)
            row.alignment = .top
            row.distribution = .fill
            lc.widthAnchor.constraint(equalTo: row.widthAnchor, multiplier: 0.62, constant: -22 * 0.62).isActive = true
            rc.widthAnchor.constraint(equalTo: row.widthAnchor, multiplier: 0.38, constant: -22 * 0.38).isActive = true
            out.append(row)
        }
        return out
    }

    /// A button with its icon and its words (the picture's Open in terminal, Chat), drawn as Ravenry's buttons are.
    private func textButton(_ s: String, _ icon: String, key: String, small: Bool = false, run: @escaping () -> Void) -> NSView {
        let b = DeskPress(fill: "btn", radius: 8)
        let l = hstack([Icon(icon, "tx", size: small ? 12 : 13), fixedLabel(s, Fonts.pt(small ? 12.5 : 13.5, .semibold), "tx")], spacing: 7,
                       insets: NSEdgeInsets(top: small ? 5 : 8, left: small ? 10 : 14, bottom: small ? 5 : 8, right: small ? 10 : 14))
        b.addSubview(l)
        l.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([l.leadingAnchor.constraint(equalTo: b.leadingAnchor), l.trailingAnchor.constraint(equalTo: b.trailingAnchor),
                                     l.topAnchor.constraint(equalTo: b.topAnchor), l.bottomAnchor.constraint(equalTo: b.bottomAnchor)])
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(.required, for: .horizontal)
        b.key = key
        b.onPress = run
        b.setAccessibilityRole(.button)
        b.setAccessibilityLabel(s)
        rows[key] = b
        return b
    }

    private func countPill(_ s: String, _ color: String, _ fill: String?, ring: String? = nil) -> NSView {
        let b = boxed(fixedLabel(s, Fonts.pt(13, .semibold), color), fill: fill, ring: ring, radius: 14, insets: NSEdgeInsets(top: 5, left: 12, bottom: 5, right: 12))
        b.setContentHuggingPriority(.required, for: .horizontal)
        return b
    }

    /// The project's calls, as the Desk's Your calls has them: its cards, its work's gates, the checks only the person
    /// can prove, the failures back with them, its sessions that need them.
    func projectCalls(_ st: HubState, _ pid: String) -> [DeskSeenCall] {
        let ws = st.works.filter { $0.project == pid && ($0.state != "accepted") }
        var out: [DeskSeenCall] = []
        for cp in DeskView.openCalls(st) where cp["projectId"] as? String == pid { out.append(seenCall(st, cp)) }
        for g in ws where g.gate != nil { out.append(seenCall(gate: g)) }
        for w in ws { for a in w.asks { out.append(seenCall(hand: w, a)) } }
        for w in ws { for x in w.backCalls { out.append(seenCall(back: w, x)) } }
        for x in st.deskSessions where x.project == pid && ["calls", "back", "draft"].contains(x.group) { out.append(seenCall(st, session: x)) }
        return out.sorted { ($0.at ?? "") > ($1.at ?? "") }
    }

    /// A call in one line (the picture's Waiting on you): its kind in its colour, its piece of work or session, how
    /// long it waits, Answer; its question in bold under it. Answer and a press open where it is answered: its
    /// session's chat (its calls at the chat's foot), else its piece of work in the panel.
    private func waitingRow(_ st: HubState, _ s: DeskSeenCall) -> NSView {
        let h = s.head
        let kind = fixedLabel(h.said ?? t(h.kind), Fonts.pt(13, .bold), h.color)
        let title = yields(label((h.title ?? "").isEmpty ? h.project : h.title ?? h.project, Fonts.pt(13, .semibold), "tx"), fill: false)
        let waited: NSView? = When.date(h.at).map { DeskWaited($0, seen: true, size: 13) }
        let answer = DK.button(t("pp.answer"), .normal, big: false) { [weak self] in self?.answerCall(st, s) }
        buttons["pp:answer:\(s.key)"] = answer
        let line1 = hstack([DeskMark(h.mark, h.color, size: 14), kind, fixedLabel("·", Fonts.pt(13, .bold), "tx2"), title, spring(), waited], spacing: 6)
        let q = label(s.question, Fonts.pt(15.5, .semibold), "tx")
        q.lineBreakMode = .byTruncatingTail
        q.toolTip = s.question
        q.setContentCompressionResistancePriority(.init(100), for: .horizontal)
        // The words take the row's room, Answer at its right edge (the picture; the sweep's notes: it floated mid-row).
        let words = vstack([line1, q], spacing: 4)
        words.setContentHuggingPriority(.init(1), for: .horizontal)
        answer.setContentHuggingPriority(.required, for: .horizontal)
        answer.setContentCompressionResistancePriority(.required, for: .horizontal)
        let row = hstack([words, answer], spacing: 14)
        row.distribution = .fill
        row.alignment = NSLayoutConstraint.Attribute.centerY
        let card = DeskPress(fill: "card", ring: "you", radius: 12)
        card.ringWidth = 1
        card.addSubview(row)
        row.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([row.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 16), row.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -12),
                                     row.topAnchor.constraint(equalTo: card.topAnchor, constant: 11), row.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -11)])
        card.key = "pp:call:\(s.key)"
        card.onPress = { [weak self] in self?.answerCall(st, s) }
        card.setAccessibilityRole(.button)
        card.setAccessibilityLabel("\(h.said ?? t(h.kind)), \(s.question)")
        rows["pp:call:\(s.key)"] = card
        return card
    }

    /// Where a call is answered from the project page: its session's chat when it has one, else its piece of work.
    func answerCall(_ st: HubState, _ s: DeskSeenCall) {
        log.append("pp answer \(s.key)")
        var sessionKey: String?
        if s.key.hasPrefix("s:") { sessionKey = String(s.key.dropFirst(2)) }
        if s.key.hasPrefix("cp:"), let cp = DeskView.openCalls(st).first(where: { "cp:\($0["id"] as? String ?? "")" == s.key }),
           let pid = cp["projectId"] as? String, let sf = cp["surfaceId"] as? String { sessionKey = "\(pid)/\(sf)" }
        if let k = sessionKey, anySession(st, k) != nil { openChat(k); return }
        if let w = s.head.work { select(work: w.id); return }
        if s.key.hasPrefix("cp:") { select(call: String(s.key.dropFirst(3))) }
    }

    private func readyCardFor(_ w: HubWork) -> NSView {
        let accept = acceptButton(w)
        let tick = boxed(fixedLabel("✓", Fonts.pt(13, .bold), "ok"), fill: "ok-t", radius: 7, insets: NSEdgeInsets(top: 4, left: 8, bottom: 4, right: 8))
        let l = hstack([tick, label(w.title, Fonts.pt(14.5, .semibold)), spring(), DK.small(t("pp.nOfNProven", ["n": "\(w.proven)", "of": "\(w.total)"]), "ok", 13, .semibold), accept], spacing: 12)
        l.alignment = .centerY
        let card = DeskPress(fill: "sheet", ring: "sheet-ring", radius: 12)
        card.addSubview(l)
        l.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([l.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 14), l.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -14),
                                     l.topAnchor.constraint(equalTo: card.topAnchor, constant: 10), l.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -10)])
        card.key = "pp:ready:\(w.id)"
        card.onPress = { [weak self] in self?.select(work: w.id) }
        rows["pp:ready:\(w.id)"] = card
        return card
    }

    /// A piece of work that moves: its title and model, its step bars, "Step N of M: <step>", its current line, how
    /// much is proven, Chat, Trace and Steer. A press opens its chat.
    private func movingCard(_ st: HubState, _ m: [String: Any]) -> NSView {
        let id = m["id"] as? String ?? ""
        let w = st.work(id)
        let session = m["session"] as? String
        let step = (m["step"] as? NSNumber)?.intValue ?? 0, steps = (m["steps"] as? NSNumber)?.intValue ?? 0
        // Its time, then its model, plain metadata as on every Desk row ("for 1 min · Opus").
        var meta: [String] = []
        if let since = m["since"] as? String, !DK.longAgo(since).isEmpty { meta.append(t("desk.forTime", ["time": DK.longAgo(since)])) }
        if let model = m["model"] as? String { meta.append(model) }
        // Its title wraps; its assistant, model and time at the right, on its first line.
        // Asking: orange, as its row in the sidebar (the sweep's notes, 2026-12-01: grey beside "Asks").
        let asks = w?.state == "you" || ((m["now"] as? [String: Any])?["verb"] as? String) == "Asks"
        let dotCol = vstack([DK.dot(asks ? "you" : w?.working == false ? "tx3" : "work", 9)], spacing: 0, insets: NSEdgeInsets(top: 6, left: 0, bottom: 0, right: 0))
        let metaCol = vstack([DK.small(meta.joined(separator: " · "), "tx3", 12.5)], spacing: 0, insets: NSEdgeInsets(top: 3, left: 0, bottom: 0, right: 0))
        let line1 = hstack([dotCol, DK.text(m["title"] as? String ?? "", 16, "tx", .semibold), spring(), metaCol], spacing: 10)
        line1.alignment = .top
        var items: [NSView?] = [line1]
        if steps > 0 {
            let bars = (0..<steps).map { i -> NSView in
                let b = Box(fill: i < step - 1 ? "ok" : i == step - 1 ? "work" : "card2", radius: 2)
                b.translatesAutoresizingMaskIntoConstraints = false
                b.heightAnchor.constraint(equalToConstant: 5).isActive = true
                return b
            }
            let s = hstack(bars, spacing: 4)
            s.distribution = .fillEqually
            items.append(s)
        }
        if let text = m["stepText"] as? String {
            let a = NSMutableAttributedString(string: t("pp.stepOf", ["n": "\(step)", "of": "\(steps)"]) + " ", attributes: [.font: Fonts.pt(13.5), .foregroundColor: Design.color("tx2")])
            a.append(NSAttributedString(string: text, attributes: [.font: Fonts.pt(13.5, .semibold), .foregroundColor: Design.color("tx")]))
            let l = wrap("", Fonts.pt(13.5), "tx"); l.text.attributedStringValue = a
            items.append(l)
        } else if let line = m["line"] as? String { items.append(DK.text(line, 13.5, "tx2")) }
        if let now = m["now"] as? [String: Any] {
            // Waiting on its background work (DeskBgWork.swift): what each does, its list opening in the card.
            if let bg = BgWork(now["bg"]), let k = session {
                items.append(ppBgLine(bg, key: "pp:\(k)"))
                if let l = ppBgList(bg, key: "pp:\(k)", session: k) { items.append(l) }
            } else { items.append(nowWords(now["verb"] as? String ?? "", now["text"] as? String ?? "", color: "work")) }
        }
        var foot: [NSView?] = [DK.small(t("pp.nOfNProven", ["n": "\((m["proven"] as? NSNumber)?.intValue ?? 0)", "of": "\((m["total"] as? NSNumber)?.intValue ?? 0)"]), "tx3", 13), spring()]
        if let k = session {
            foot.append(link(t("pp.chat"), "ask", key: "pp:chat:\(id)") { [weak self] in self?.openChat(k) })
        }
        foot.append(link(t("desk.trace"), "shell", key: "pp:trace:\(id)") { [weak self] in
            guard let self, let w = self.current?.work(id) else { return }
            self.log.append("pp trace \(id)")
            if DeskView.onCards(w) { self.openTraceA(w) } else { self.host?.trace(w) }
        })
        if let k = session { foot.append(link(t("pp.steer"), nil, key: "pp:steer:\(id)") { [weak self] in self?.openChat(k) }) }
        items.append(hstack(foot, spacing: 14))
        let card = DeskPress(fill: "sheet", ring: "sheet-ring", radius: 14)
        let v = vstack(items, spacing: 10)
        card.addSubview(v)
        v.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([v.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18), v.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),
                                     v.topAnchor.constraint(equalTo: card.topAnchor, constant: 14), v.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -14)])
        card.key = "pp:work:\(id)"
        // Chat first: its chat beside the page; a piece of work with no session its detail.
        card.onPress = { [weak self] in if let k = session { self?.openChat(k) } else { self?.select(work: id) } }
        card.setAccessibilityRole(.button)
        card.setAccessibilityLabel(m["title"] as? String ?? "")
        rows["pp:work:\(id)"] = card
        return card
    }

    /// "Run npm run e2e": the verb in bold, the rest in the terminal's font.
    private func nowWords(_ verb: String, _ text: String, color: String) -> NSView {
        let a = NSMutableAttributedString()
        if !verb.isEmpty { a.append(NSAttributedString(string: verb + " ", attributes: [.font: NSFont.monospacedSystemFont(ofSize: 12.5, weight: .bold), .foregroundColor: Design.color(color)])) }
        a.append(NSAttributedString(string: text, attributes: [.font: NSFont.monospacedSystemFont(ofSize: 12.5, weight: .regular), .foregroundColor: Design.color(verb.isEmpty ? "tx2" : color)]))
        let l = label("", Fonts.mono(12.5)); l.attributedStringValue = a
        l.lineBreakMode = .byTruncatingTail
        l.setContentCompressionResistancePriority(.init(100), for: .horizontal)
        l.toolTip = "\(verb) \(text)"
        return l
    }

    private func link(_ s: String, _ icon: String?, key: String, run: @escaping () -> Void) -> NSView {
        let b = RButton(s, .link, run: run).sizedText(13.5)
        b.titleColor = "work"
        buttons[key] = b
        return icon.map { hstack([Icon($0, "work", size: 12), b], spacing: 4) } ?? b
    }

    private func sideCard(_ views: [NSView?]) -> Box {
        DK.card(views, spacing: 8, fill: "sheet", ring: "sheet-ring", radius: 14, pad: 18)
    }

    private func briefCard(_ pid: String, _ b: [String: Any]) -> NSView {
        let open = RButton(t("pp.openBrief"), .link) { [weak self] in self?.host?.openBrief(pid) }.sizedText(13.5)
        open.titleColor = "work"
        buttons["pp:brief"] = open
        let head = hstack([label(t("pp.brief"), Fonts.pt(15, .bold)), DK.small(t("pp.briefSub", ["file": b["file"] as? String ?? "BRIEF.md"]), "tx3", 12.5), spring(), open], spacing: 8)
        head.alignment = .firstBaseline
        let a = NSMutableAttributedString()
        if let lead = b["lead"] as? String { a.append(NSAttributedString(string: lead + " ", attributes: [.font: Fonts.pt(13.5, .bold), .foregroundColor: Design.color("tx")])) }
        a.append(NSAttributedString(string: b["text"] as? String ?? "", attributes: [.font: Fonts.pt(13.5), .foregroundColor: Design.color("tx2")]))
        let p = NSMutableParagraphStyle(); p.lineHeightMultiple = 1.2
        a.addAttribute(.paragraphStyle, value: p, range: NSRange(location: 0, length: a.length))
        let text = wrap("", Fonts.pt(13.5), "tx2"); text.text.attributedStringValue = a
        return sideCard([head, text])
    }

    private func objectivesCard(_ objs: [[String: Any]]) -> NSView {
        let head = hstack([label(t("pp.objectives"), Fonts.pt(15, .bold)), DK.small(t("pp.objectivesSub"), "tx3", 12.5), spring()], spacing: 8)
        head.alignment = .firstBaseline
        var rowsV: [NSView?] = [head]
        // Each one compact row (the project layout picture A, as the navigation picture A-project-mac.png): its file over
        // its title at the left (the title wraps, never cut), its bar in the middle, "1 of 4" over its age at the right;
        // every bar the same width at the same x (the numbers' column one width).
        for o in objs {
            let done = (o["done"] as? NSNumber)?.intValue ?? 0, total = (o["total"] as? NSNumber)?.intValue ?? 0
            let sep = Box(fill: "sep"); sep.translatesAutoresizingMaskIntoConstraints = false; sep.heightAnchor.constraint(equalToConstant: 1).isActive = true
            rowsV.append(sep)
            let n = NSMutableAttributedString(string: "\(done)", attributes: [.font: Fonts.pt(14, .bold), .foregroundColor: Design.color("tx")])
            n.append(NSAttributedString(string: " " + t("pp.ofTotal", ["n": "\(total)"]), attributes: [.font: Fonts.pt(13.5), .foregroundColor: Design.color("tx2")]))
            let right = NSMutableParagraphStyle(); right.alignment = .right
            n.addAttribute(.paragraphStyle, value: right, range: NSRange(location: 0, length: n.length))
            let nl = label("", Fonts.pt(14)); nl.attributedStringValue = n; nl.alignment = .right
            let age = (o["ago"] as? String).map { a -> NSTextField in let l = DK.small(a == "now" ? t("desk.justNow") : a, "tx3", 11.5); l.alignment = .right; return l }
            let nums = vstack([nl, age], spacing: 1)
            nums.alignment = .trailing
            nums.widthAnchor.constraint(equalToConstant: 76).isActive = true
            let meter = DK.Meter(total > 0 ? CGFloat(done) * 100 / CGFloat(total) : 0, "ok", width: 96)
            let source = label(o["source"] as? String ?? "", Fonts.pt(14, .semibold))
            source.lineBreakMode = .byTruncatingTail
            source.toolTip = o["source"] as? String
            source.setContentCompressionResistancePriority(.init(100), for: .horizontal)
            let words = vstack([source, (o["title"] as? String).flatMap { $0.isEmpty ? nil : DK.text($0, 12.5, "tx3") }], spacing: 2)
            words.alignment = .leading
            words.setContentHuggingPriority(.init(1), for: .horizontal)
            let row = hstack([words, meter, nums], spacing: 14)
            row.alignment = .centerY
            row.distribution = .fill
            rowsV.append(row)
        }
        return sideCard(rowsV)
    }

    /// Sessions as Trace: the black box's rows, each session's newest line, Chat and Open in terminal. Stacked (in the
    /// main column beside the brief, the project layout picture A): each session's assistant and model under its name.
    private func sessionsCard(_ list: [[String: Any]], narrow: Bool = false, stacked: Bool = false) -> NSView {
        let head = hstack([Icon("shell", "tx2", size: 15), label(t("pp.sessionsAsTrace"), Fonts.pt(14, .semibold)), DK.small(t("pp.sessionsSub", ["n": "\(list.count)"]), "tx3", 13), spring()], spacing: 10)
        var items: [NSView] = [pad(head, 12, 18)]
        for x in list {
            let key = x["key"] as? String ?? ""
            let st = x["state"] as? String ?? "idle"
            // Its machine away (docs/REMOTE.md, F4): its dot and words in that state's colour.
            let awayHow = st == "away" ? (x["away"] as? [String: Any])?["how"] as? String : nil
            let color = awayHow.map { $0 == "asleep" ? "wait" : "bad" } ?? (st == "you" || (x["verb"] as? String) == "Asks" ? "you" : st == "working" ? "work" : "tx3")
            let name = label(x["name"] as? String ?? "", Fonts.pt(14, .semibold))
            name.lineBreakMode = .byTruncatingTail
            name.widthAnchor.constraint(equalToConstant: narrow ? 120 : stacked ? 170 : 150).isActive = true
            let who = [x["assistant"] as? String, (x["idle"] as? String).map { t("pp.idleFor", ["time": $0]) } ?? x["model"] as? String].compactMap { $0 }.joined(separator: " · ")
            let whoL = DK.small(who, "tx3", 12.5)
            whoL.lineBreakMode = .byTruncatingTail
            whoL.toolTip = who
            whoL.widthAnchor.constraint(equalToConstant: 170).isActive = true
            let awayM = (x["away"] as? [String: Any])?["machine"] as? String ?? ""
            let verb = awayHow.map { t($0 == "asleep" ? "desk.awayAsleepVerb" : "desk.awaySilentVerb", ["machine": awayM]) } ?? x["verb"] as? String ?? ""
            let vc = awayHow != nil ? color : verb == "Asks" ? "you" : verb == "Said" ? "tx" : "work"
            let a = NSMutableAttributedString(string: (x["at"] as? String).map { "\($0)  " } ?? "", attributes: [.font: NSFont.monospacedSystemFont(ofSize: 12.5, weight: .regular), .foregroundColor: Design.color("tx3")])
            if !verb.isEmpty { a.append(NSAttributedString(string: verb + " ", attributes: [.font: NSFont.monospacedSystemFont(ofSize: 12.5, weight: .bold), .foregroundColor: Design.color(vc)])) }
            a.append(NSAttributedString(string: awayHow != nil ? (x["text"] as? String).map { t("desk.awayLastSeen", ["now": $0]) } ?? "" : x["text"] as? String ?? "", attributes: [.font: NSFont.monospacedSystemFont(ofSize: 12.5, weight: .regular), .foregroundColor: Design.color("tx")]))
            let line = label("", Fonts.mono(12.5)); line.attributedStringValue = a
            line.lineBreakMode = .byTruncatingTail
            line.setContentCompressionResistancePriority(.init(100), for: .horizontal)
            let chat = textButton(t("pp.chat"), "ask", key: "pp:schat:\(key)", small: true) { [weak self] in self?.openChat(key) }
            let term = textButton(t("pp.openInTerminal"), "shell", key: "pp:sterm:\(key)", small: true) { [weak self] in self?.log.append("pp terminal \(key)"); self?.host?.openSession(key) }
            // Waiting on its background work (DeskBgWork.swift): what each does, its list opening under the row.
            let bg = BgWork(x["bg"])
            let nameCol: NSView = stacked ? vstack([name, whoL], spacing: 1) : name
            let r = hstack([DK.dot(color, 8), nameCol, narrow || stacked ? nil : whoL, bg.map { ppBgLine($0, key: "pps:\(key)", color: "work") } ?? line, spring(), chat, term], spacing: 12)
            r.alignment = .centerY
            let row = DeskPress(radius: 0)
            row.addSubview(r)
            r.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([r.leadingAnchor.constraint(equalTo: row.leadingAnchor, constant: 18), r.trailingAnchor.constraint(equalTo: row.trailingAnchor, constant: -14),
                                         r.topAnchor.constraint(equalTo: row.topAnchor, constant: 9), r.bottomAnchor.constraint(equalTo: row.bottomAnchor, constant: -9)])
            row.key = "pp:session:\(key)"
            row.onPress = { [weak self] in self?.openChat(key) }
            row.setAccessibilityRole(.button)
            row.setAccessibilityLabel("\(x["name"] as? String ?? ""), \(who)")
            rows["pp:session:\(key)"] = row
            items.append(rule())
            items.append(row)
            if let bg, let l = ppBgList(bg, key: "pps:\(key)", session: key) { items.append(pad(l, 4, 18)) }
        }
        let card = boxed(vstack(items, spacing: 0), fill: "term-bg", ring: "sheet-ring", radius: 14, insets: NSEdgeInsetsZero)
        card.appearance = NSAppearance(named: .darkAqua)
        return card
    }

    /// Done: the work accepted, newest first, five of them until All N done opens the rest; each opens its piece of
    /// work in the panel, its checks and proofs.
    private func doneCard(_ list: [[String: Any]]) -> NSView {
        var items: [NSView] = []
        let shown = doneAll ? list : Array(list.prefix(5))
        for (i, x) in shown.enumerated() {
            let id = x["id"] as? String ?? ""
            let date = (x["at"] as? String).flatMap { When.date($0) }.map { DeskView.dayWords($0) } ?? ""
            let dl = DK.small(date, "tx3", 13)
            dl.widthAnchor.constraint(equalToConstant: 76).isActive = true
            let title = yields(label(x["title"] as? String ?? "", Fonts.pt(14)))
            let proven = DK.small(t("pp.nOfNProven", ["n": "\((x["proven"] as? NSNumber)?.intValue ?? 0)", "of": "\((x["total"] as? NSNumber)?.intValue ?? 0)"]), "ok", 13, .semibold)
            // Done by itself (work done in place, nothing to merge): "Done", never "Accepted".
            let r = hstack([dl, title, spring(), proven, DK.small(t(x["auto"] as? Bool == true ? "pp.doneItself" : "pp.accepted"), "tx3", 13)], spacing: 14)
            r.alignment = .centerY
            let row = DeskPress(radius: 0)
            row.addSubview(r)
            r.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([r.leadingAnchor.constraint(equalTo: row.leadingAnchor, constant: 18), r.trailingAnchor.constraint(equalTo: row.trailingAnchor, constant: -18),
                                         r.topAnchor.constraint(equalTo: row.topAnchor, constant: 9), r.bottomAnchor.constraint(equalTo: row.bottomAnchor, constant: -9)])
            row.key = "pp:done:\(id)"
            row.onPress = { [weak self] in self?.log.append("pp done \(id)"); self?.select(work: id) }
            row.setAccessibilityRole(.button)
            row.setAccessibilityLabel(x["title"] as? String ?? "")
            rows["pp:done:\(id)"] = row
            if i > 0 { items.append(rule()) }
            items.append(row)
        }
        if list.count > 5 {
            let more = RButton(doneAll ? t("pp.doneFewer") : t("pp.doneAll", ["n": "\(list.count)"]), .link) { [weak self] in
                guard let self else { return }
                self.doneAll.toggle(); self.signature = ""; self.update(self.current)
            }.sizedText(13.5)
            more.titleColor = "work"
            buttons["pp:doneAll"] = more
            items.append(rule())
            items.append(pad(hstack([more, Icon(doneAll ? "up" : "chevron", "work", size: 10), spring()], spacing: 6), 10, 18))
        }
        return boxed(vstack(items, spacing: 0), fill: "sheet", ring: "sheet-ring", radius: 14, insets: NSEdgeInsetsZero)
    }

    /// "1 Dec", "30 Nov": a day as the Done list says it.
    static func dayWords(_ d: Date) -> String {
        let f = DateFormatter(); f.locale = Locale(identifier: "en_GB"); f.dateFormat = "d MMM"
        return f.string(from: d)
    }

    private func rule() -> NSView {
        let s = Box(fill: "sep"); s.translatesAutoresizingMaskIntoConstraints = false; s.heightAnchor.constraint(equalToConstant: 1).isActive = true
        return s
    }

    private func pad(_ v: NSView, _ y: CGFloat, _ x: CGFloat) -> NSView {
        let b = Flipped()
        b.translatesAutoresizingMaskIntoConstraints = false
        b.addSubview(v)
        v.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([v.leadingAnchor.constraint(equalTo: b.leadingAnchor, constant: x), v.trailingAnchor.constraint(equalTo: b.trailingAnchor, constant: -x),
                                     v.topAnchor.constraint(equalTo: b.topAnchor, constant: y), v.bottomAnchor.constraint(equalTo: b.bottomAnchor, constant: -y)])
        return b
    }

    /// Open in terminal (the head's): the project's session working last, else the project, on the board.
    func openInTerminal(_ pid: String) {
        log.append("pp terminal \(pid)")
        let rows = projectData?["sessions"] as? [[String: Any]] ?? []
        if let k = rows.first?["key"] as? String { host?.openSession(k) } else { host?.openProject(pid) }
    }
}
