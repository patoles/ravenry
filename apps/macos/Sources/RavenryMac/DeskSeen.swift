// Seen, still waiting on the Mac Desk (the seen-cards picture B, 2026-12-01:
// "after opening a first time a card but closing it without making a choice
// should display it in a collapsed version so it doesn't take all the space
// until the user actually answers it"). The phone's hub/public/desk-view.js
// (deskModel, seenMark, foldedCard) and app.js (deskSeenWatch) are the
// reference; the hub keeps one record for every client (hub/server/seen.mjs,
// state.deskSeen), so a call read on the phone folds here too.
//
// Seen: most of its card (60% of it, or of the column for a card taller than
// the column) in sight on the Desk for 2 s, or at once when the person
// presses it or types in its box. Told to the hub with its mark (what the
// call says now and its piece of work's step: a call that changes counts as
// new again); held full where it is while it is looked at. Left without an
// answer (scrolled out of sight, another page over the Desk, the board in
// front, the window closed or put in the Dock, the app hidden), it folds
// under "Seen, still waiting · N", the oldest first, to two lines: its band's
// words (the kind in its colour with its mark, its project, how long it has
// waited) over its whole question in bold, cut only at its end; a pick keeps
// a strip of its pictures, the recommended letter blue; a chevron down. A
// press opens it again in place, full, a fold button at its band's end.
// The counts (the header, the projects column, Your calls) count it still.

import AppKit

/// A call of Your calls as the seen record names it.
struct DeskSeenCall {
    /// Its card's key on this Desk ("call:<id>", "gate:<work>", "chat:<session>"...).
    let mac: String
    /// The Desk's key every client shares (desk-view.js deskModel): "cp:<id>", "gate:<work>", "s:<session>",
    /// "hand:<work>:<i>", "back:<work>:<i>".
    let key: String
    /// What it says now (desk-view.js seenMark).
    let mark: String
    let at: String?
    let head: DeskView.CallHead
    /// What it asks, in one line.
    let question: String
    /// A pick's checkpoint, for its strip of pictures.
    let pick: [String: Any]?
    /// The session whose chat it is answered in ("<project>/<surface>", desk-view.js chatKeyOf), nil with none: a press
    /// on it folded opens it and that chat at once (2026-12-02: "tapping a collapsed card should already open the
    /// working/chat part, no need to tap a second time on the uncollapsed card").
    var chat: String? = nil
}

extension DeskView {
    enum SeenPlace { case fresh, folded, opened }

    /// The self-tests of other things on the Desk (sidetest.mjs, workercheck.mjs) keep every card full: no look is watched.
    /// (--screen perf turns it on for its seen checks.)
    static var seenOff = ProcessInfo.processInfo.environment["RAVENRY_MAC_SEEN_OFF"] == "1"
    static let seenMs: TimeInterval = 2
    static let seenMost: CGFloat = 0.6
    /// What still shows of a card scrolled away that counts as nothing (its rounded edge at the column's top).
    static let seenSliver: CGFloat = 16

    // MARK: each call's key and mark (desk-view.js seenMark)

    /// A piece of work's session, as desk-view.js workSession picks it: its own shown one, else any shown.
    static func seenWorkChat(_ w: HubWork) -> String? {
        let ss = w.sessions
        let s = ss.first { ($0["mine"] as? Bool ?? false) && ($0["shown"] as? Bool ?? false) } ?? ss.first { $0["shown"] as? Bool ?? false }
        return (s?["surfaceId"] as? String).map { "\(w.project)/\($0)" }
    }

    /// Its piece of work's step, as the phone writes it ("" with none).
    static func seenStep(_ w: HubWork?) -> String {
        guard let n = (w?.raw["plan"] as? [String: Any])?["current"] as? NSNumber, n.doubleValue.isFinite else { return "" }
        return n.doubleValue == n.doubleValue.rounded() ? "\(n.intValue)" : "\(n.doubleValue)"
    }

    func seenCall(_ st: HubState, _ cp: [String: Any]) -> DeskSeenCall {
        let id = cp["id"] as? String ?? ""
        let w = cp["words"] as? [String: Any] ?? [:]
        let head = (w["head"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? (cp["title"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? ""
        let kind = cp["kind"] as? String ?? ""
        let nonEmpty = { (s: String?) in s.flatMap { $0.isEmpty ? nil : $0 } }
        let q = kind == "call" ? nonEmpty((w["call"] as? [String: Any])?["title"] as? String) ?? head : kind == "approve" ? nonEmpty(cp["why"] as? String) ?? head : head
        return DeskSeenCall(mac: "call:\(id)", key: "cp:\(id)", mark: "\(id)|\(head)|\(DeskView.seenStep(st.work(cp["workId"] as? String)))", at: cp["created_at"] as? String,
                            head: callHead(st, cp), question: q, pick: kind == "pick" ? cp : nil,
                            chat: (cp["projectId"] as? String).flatMap { p in (cp["surfaceId"] as? String).map { "\(p)/\($0)" } })
    }

    func seenCall(gate wk: HubWork) -> DeskSeenCall {
        let g = wk.gate ?? [:]
        let n = (g["n"] as? NSNumber).map { "\($0.intValue)" } ?? (g["n"] as? String) ?? ""
        // One its worker ticked in the file: what is asked of him, then the step (never the step alone, as his to do).
        let q = DeskView.fileOnly(wk) != nil ? "\(DeskView.fileOnlyAsk(wk)) “\(g["question"] as? String ?? "")”" : g["question"] as? String ?? ""
        let at = ((wk.raw["plan"] as? [String: Any])?["lastAt"] as? String) ?? wk.startedAt
        return DeskSeenCall(mac: "gate:\(wk.id)", key: "gate:\(wk.id)", mark: "\(n)|\(q)|\(DeskView.seenStep(wk))", at: at,
                            head: CallHead(kind: "pdesk.kindGate", mark: "gate", work: wk, alone: false, at: at, project: wk.projectName, title: wk.title), question: q, pick: nil,
                            chat: DeskView.seenWorkChat(wk))
    }

    func seenCall(hand w: HubWork, _ a: [String: Any]) -> DeskSeenCall {
        let i = frozenChecks(w).firstIndex { $0["key"] as? String == a["check"] as? String } ?? 0
        let unproven = a["why"] is String
        let ask = (a["ask"] as? String).flatMap { $0.isEmpty ? nil : $0 }
        let words = unproven ? (a["text"] as? String ?? "") : ask ?? (a["text"] as? String ?? "")
        return DeskSeenCall(mac: "hand:\(w.id):\(i)", key: "hand:\(w.id):\(i)", mark: "\(a["proof"] as? String ?? "")|\(DeskView.seenStep(w))", at: a["at"] as? String,
                            head: CallHead(kind: unproven ? "pdesk.kindUnproven" : "pdesk.kindHand", mark: "check", work: w, alone: false, at: a["at"] as? String, project: w.projectName, title: w.title), question: words, pick: nil,
                            chat: DeskView.seenWorkChat(w))
    }

    func seenCall(back w: HubWork, _ x: [String: Any]) -> DeskSeenCall {
        let i = frozenChecks(w).firstIndex { $0["key"] as? String == x["check"] as? String } ?? 0
        let n = (x["rounds"] as? NSNumber)?.intValue ?? 2
        let text = x["text"] as? String ?? ""
        let q = n == 1 ? t("desk.backCallOne", ["text": text]) : t("desk.backCall", ["n": "\(n)", "text": text])
        return DeskSeenCall(mac: "backcall:\(w.id):\(i)", key: "back:\(w.id):\(i)", mark: "\(x["proof"] as? String ?? "")|\(DeskView.seenStep(w))", at: x["at"] as? String,
                            head: CallHead(kind: "pdesk.kindFailed", mark: "cross", work: w, alone: false, at: x["at"] as? String, project: w.projectName, title: w.title), question: q, pick: nil)
    }

    func seenCall(_ st: HubState, session x: HubDeskSession) -> DeskSeenCall {
        let work = x.work.flatMap { st.work($0) }
        let mac: String, q: String, head: CallHead
        switch x.group {
        case "back":
            mac = "back:\(x.key)"
            let said = (x.recap ?? x.reply ?? "").replacingOccurrences(of: #"[#*_`>|-]+"#, with: " ", options: .regularExpression).split(whereSeparator: \.isWhitespace).joined(separator: " ")
            q = said.isEmpty ? x.title : said
            head = CallHead(kind: "desk.backToYou", mark: "back", work: work, alone: x.work == nil, at: x.since, project: x.projectName, title: x.title, machine: x.machine)
        case "draft":
            mac = "draftcard:\(x.key)"
            q = x.draft?.replacingOccurrences(of: "\n", with: " ") ?? t("pdesk.draftInPrompt")
            head = CallHead(kind: "pdesk.kindDraft", mark: "draft", work: work, alone: x.work == nil, at: x.since, project: x.projectName, title: x.title, machine: x.machine)
        default:
            mac = "chat:\(x.key)"
            q = x.question ?? x.waitsWith ?? t("desk.choiceOpen")
            let dialog = x.ask == "dialog"
            head = CallHead(kind: dialog ? "pdesk.kindDialog" : "pdesk.kindQuestion", mark: dialog ? "dialog" : "ask", work: work, alone: x.work == nil, at: x.since, project: x.projectName, title: x.title, machine: x.machine)
        }
        return DeskSeenCall(mac: mac, key: "s:\(x.key)", mark: "\(x.since ?? "")|\(DeskView.seenStep(work))", at: x.since, head: head, question: q, pick: nil,
                            chat: x.program ? nil : x.key)
    }

    /// Where a call goes: with the new ones, folded among the seen ones, or opened again there.
    /// Seen: the hub's record says so, or this Mac told it so (its answer not back yet): a fold is drawn at once, never
    /// waiting for the hub's next state (0.1.126: "manually collapsing a card takes about 3 seconds").
    func seenPlace(_ s: DeskSeenCall, _ st: HubState) -> SeenPlace {
        guard (st.raw["deskSeen"] as? [String: Any])?[s.key] as? String == s.mark || seenSent[s.key] == s.mark else { return .fresh }
        if seenOpened.contains(s.key) { return .opened }
        return seenHeld.contains(s.key) ? .fresh : .folded
    }

    // MARK: what it draws

    /// "Seen, still waiting · 3" and a rule to the column's edge.
    func seenRule(_ n: Int) -> NSView {
        let words = fixedLabel("\(t("desk.seenWaiting")) · \(n)", Fonts.pt(13, .semibold), "tx2")
        let line = Box(fill: "sep")
        line.translatesAutoresizingMaskIntoConstraints = false
        line.heightAnchor.constraint(equalToConstant: 1).isActive = true
        line.setContentHuggingPriority(.init(1), for: .horizontal)
        let row = hstack([words, line], spacing: 10, insets: NSEdgeInsets(top: 6, left: 2, bottom: 0, right: 2))
        row.setAccessibilityElement(true)
        row.setAccessibilityRole(.staticText)
        row.setAccessibilityLabel(words.stringValue)
        seenRuleLabel = words.stringValue
        return row
    }

    /// A call seen and left unanswered, folded to two lines (and a pick's strip); a press opens it again in place.
    func foldedRow(_ s: DeskSeenCall) -> NSView {
        let h = s.head
        let kindWords = h.said ?? t(h.kind)
        let kind = fixedLabel(kindWords, Fonts.pt(13, .bold), h.color)
        let proj = yields(label(h.project, Fonts.pt(13, .bold), "tx"), fill: false)
        let waited: NSView? = When.date(h.at).map { DeskWaited($0, seen: true, size: 13) }
        let line1 = hstack([DeskMark(h.mark, h.color, size: 15), kind, fixedLabel("·", Fonts.pt(13, .bold), "tx2"), proj, spring(), waited], spacing: 6)
        let q = label(s.question, Fonts.pt(16.5, .bold), "tx")
        q.lineBreakMode = .byTruncatingTail
        q.toolTip = s.question
        q.setContentCompressionResistancePriority(.init(100), for: .horizontal)
        var col: [NSView?] = [line1, q]
        if let cp = s.pick { col.append(seenStrip(cp)) }
        let text = vstack(col, spacing: 4)
        let chev = DeskMark("down", "tx2", size: 18)
        let row = hstack([text, chev], spacing: 12)
        row.alignment = .centerY
        // The two lines take the row's width (the wait at the right end of the first), the chevron at its edge.
        row.distribution = .fill
        text.setContentHuggingPriority(.init(1), for: .horizontal)
        text.setContentCompressionResistancePriority(.init(1), for: .horizontal)
        let b = boxed(row, fill: "sheet", ring: "sheet-ring", radius: 14, insets: NSEdgeInsets(top: 11, left: 16, bottom: 12, right: 16))
        let p = DeskPress()
        p.addSubview(b)
        b.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([b.leadingAnchor.constraint(equalTo: p.leadingAnchor), b.trailingAnchor.constraint(equalTo: p.trailingAnchor), b.topAnchor.constraint(equalTo: p.topAnchor), b.bottomAnchor.constraint(equalTo: p.bottomAnchor)])
        p.key = s.mac
        p.onPress = { [weak self] in self?.seenUnfold(s) }
        p.setAccessibilityElement(true)
        p.setAccessibilityRole(.button)
        let waitedWords = (waited as? NSTextField)?.stringValue ?? ""
        p.setAccessibilityLabel(t("desk.openFolded", ["what": [kindWords, h.project, waitedWords, s.question].filter { !$0.isEmpty }.joined(separator: ", ")]))
        rows["folded:\(s.mac)"] = p
        return p
    }

    /// A pick's pictures small, side by side, each with its letter; the recommended one's on blue.
    private func seenStrip(_ cp: [String: Any]) -> NSView {
        let id = cp["id"] as? String ?? ""
        let names = (cp["words"] as? [String: Any])?["variants"] as? [[String: Any]] ?? []
        let rec = DeskView.recommended(cp)
        var tiles: [NSView] = []
        for (n, _) in (cp["variants"] as? [[String: Any]] ?? []).enumerated() {
            let img = CoverImage()
            img.fillColor = Design.color("card2")
            img.radius = 7
            showPickVariant(img, cp, n, hub: host?.hub)
            img.translatesAutoresizingMaskIntoConstraints = false
            img.widthAnchor.constraint(equalToConstant: 112).isActive = true
            img.heightAnchor.constraint(equalToConstant: 64).isActive = true
            let letter = n < names.count ? names[n]["letter"] as? String ?? DeskView.letter(n) : DeskView.letter(n)
            let on = n == rec
            let lf = fixedLabel(letter, Fonts.pt(10, .heavy), "you")
            if on { lf.textColor = .white }
            let tag = boxed(lf, fill: on ? "work" : nil, radius: 4, insets: NSEdgeInsets(top: 1, left: 4, bottom: 1, right: 4))
            // On the picture: a dark tile under an orange letter, as on the phone.
            if !on { tag.rawFill = NSColor(srgbRed: 0.227, green: 0.165, blue: 0.071, alpha: 1) }
            img.addSubview(tag)
            NSLayoutConstraint.activate([tag.leadingAnchor.constraint(equalTo: img.leadingAnchor, constant: 5), tag.topAnchor.constraint(equalTo: img.topAnchor, constant: 5)])
            let ring = Box(fill: nil, ring: "sep", radius: 7)
            ring.translatesAutoresizingMaskIntoConstraints = false
            img.addSubview(ring)
            NSLayoutConstraint.activate([ring.leadingAnchor.constraint(equalTo: img.leadingAnchor), ring.trailingAnchor.constraint(equalTo: img.trailingAnchor), ring.topAnchor.constraint(equalTo: img.topAnchor), ring.bottomAnchor.constraint(equalTo: img.bottomAnchor)])
            seenStripTags["\(id):\(n)"] = (letter, on)
            tiles.append(img)
        }
        let strip = hstack(tiles + [spring()], spacing: 8, insets: NSEdgeInsets(top: 6, left: 0, bottom: 0, right: 0))
        strip.setAccessibilityElement(false)
        return strip
    }

    /// The fold button at the end of an opened card's band: a chevron up on a tile.
    func seenFoldButton(_ key: String, _ run: @escaping () -> Void) -> NSView {
        let p = DeskPress(fill: "card2", radius: 7)
        let m = DeskMark("up", "tx", size: 15)
        p.addSubview(m)
        p.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([p.widthAnchor.constraint(equalToConstant: 26), p.heightAnchor.constraint(equalToConstant: 24),
                                     m.centerXAnchor.constraint(equalTo: p.centerXAnchor), m.centerYAnchor.constraint(equalTo: p.centerYAnchor)])
        p.setContentHuggingPriority(.required, for: .horizontal)
        p.setContentCompressionResistancePriority(.required, for: .horizontal)
        p.onPress = run
        p.key = "fold:\(key)"
        p.setAccessibilityElement(true)
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel(t("desk.foldCall"))
        rows["fold:\(key)"] = p
        return p
    }

    // MARK: what the person does

    /// Pressed or typed in: seen at once.
    func seenTouched(_ mac: String) {
        guard let s = seenCalls[mac] else { return }
        seenNow(s)
        if !DeskView.seenOff { seenPressed.insert(mac) }
    }

    /// What is selected (the panel beside the column), as one tag.
    var seenSelTag: String { "\(selected ?? "")|\(selectedCall ?? "")|\(selectedSession ?? "")|\(selectedProof ?? "")" }

    /// The calls he opened (pressed, typed in, opened again) that he has moved on from: the selection gone to something
    /// else, or the panel closed (0.1.126: "opened need you cards don't collapse anymore"). Each one's selection is the
    /// one its press made, taken at the first update after it; any other since is moving on. Taken out of the held ones.
    func seenMovedOn() -> Set<String> {
        guard !DeskView.seenOff else { return [] }
        let now = seenSelTag
        for mac in seenPressed { seenSel[mac] = now }
        seenPressed = []
        var left: Set<String> = []
        for (mac, tag) in seenSel where tag != now {
            seenSel[mac] = nil
            guard let s = seenCalls[mac], seenHeld.contains(s.key) || seenOpened.contains(s.key) else { continue }
            seenHeld.remove(s.key); seenOpened.remove(s.key)
            log.append("moved on from \(s.key): folded")
            left.insert(mac)
        }
        return left
    }

    /// Seen here: told to the hub once per mark, held full while it is looked at.
    func seenNow(_ s: DeskSeenCall) {
        if DeskView.seenOff { return }
        seenHeld.insert(s.key)
        if (current?.raw["deskSeen"] as? [String: Any])?[s.key] as? String == s.mark || seenSent[s.key] == s.mark { return }
        seenSent[s.key] = s.mark
        log.append("seen \(s.key)")
        host?.hub.postSeen(["key": s.key, "mark": s.mark, "device": "mac"]) { [weak self] code in
            if code != 200, self?.seenSent[s.key] == s.mark { self?.seenSent[s.key] = nil }
        }
    }

    /// A folded call pressed: open again, full, in its place, and in the same press what its opened card's press opens
    /// beside it: its session's chat (the Chat tab, the call at its foot), else its piece of work's panel (a worker the
    /// Desk draws as its work); a call of neither only opens. One build for both.
    func seenUnfold(_ s: DeskSeenCall) {
        log.append("unfold \(s.key)")
        seenOpened.insert(s.key)
        seenHeld.insert(s.key)
        seenDwell[s.mac] = nil
        if !DeskView.seenOff { seenPressed.insert(s.mac) }
        if let k = s.chat, let st = current, anySession(st, k) != nil { chatChosen(k) }
        else if let w = s.head.work { workChosen(w.id) }
        seenRefold([])
    }

    /// Its band's chevron: folded back.
    func seenFold(_ mac: String) {
        guard let s = seenCalls[mac] else { return }
        log.append("fold \(s.key)")
        seenOpened.remove(s.key)
        seenHeld.remove(s.key)
        seenSel[mac] = nil
        seenRefold([mac])
    }

    /// Drawn again with the calls left folded, the cards in sight staying where they are in the column.
    func seenRefold(_ left: Set<String>) {
        var anchor: (String, CGFloat)?
        if let doc = column.documentView {
            let vis = column.contentView.documentVisibleRect
            var best: (String, CGFloat, CGFloat)?
            for (k, _) in callOrder where !left.contains(k) {
                guard let v = rows[k] ?? rows["folded:\(k)"], v.window != nil, v.isDescendant(of: doc) else { continue }
                let f = v.convert(v.bounds, to: doc)
                guard f.maxY > vis.minY + 1, f.minY < vis.maxY else { continue }
                if best == nil || f.minY < best!.2 { best = (k, f.minY - vis.minY, f.minY) }
            }
            if let b = best { anchor = (b.0, b.1) }
        }
        signature = ""
        // A fold changes the column alone: the top bar and the sidebar are not built again for it (0.1.126: "manually
        // collapsing a card takes about 3 seconds"; the fold's own build was mostly theirs, laid out again).
        seenColumnOnly = true
        update(current)
        seenColumnOnly = false
        guard let (k, off) = anchor, let doc = column.documentView, let v = rows[k] ?? rows["folded:\(k)"] else { return }
        layoutSubtreeIfNeeded()
        let f = v.convert(v.bounds, to: doc)
        let maxY = max(0, doc.frame.height - column.contentView.bounds.height)
        column.contentView.scroll(to: NSPoint(x: 0, y: min(maxY, max(0, f.minY - off))))
        column.reflectScrolledClipView(column.contentView)
    }

    // MARK: the watch

    /// Whether the person can be looking at Your calls now: the Desk in front in a window on screen, its list shown.
    var seenLooking: Bool {
        guard !isHidden, !column.isHidden, let w = window, w.isVisible, !w.isMiniaturized, !NSApp.isHidden else { return false }
        return true
    }

    /// Started with the Desk in a window: every 0.4 s, each full card's share in sight.
    func seenWatchStart() {
        guard seenTimer == nil, !DeskView.seenOff else { return }
        let tm = Timer(timeInterval: 0.4, repeats: true) { [weak self] _ in self?.seenTick() }
        RunLoop.main.add(tm, forMode: .common)
        seenTimer = tm
    }

    func seenTick(now: Date = Date()) {
        let looking = seenLooking
        let w = looking ? "list" : ""
        if seenWhere != w {
            seenWhere = w
            seenDwell = [:]
            if !seenHeld.isEmpty || !seenOpened.isEmpty {
                // The calls that fold now are never what the column keeps in place: kept, the column followed one down
                // under the seen rule, and back from Trace the Desk showed scrolled past Your calls (the flow check of
                // 2026-12-04, trace-in-desk after a call was looked at: Cmd+[ back, Your calls out of sight).
                let folding = Set(seenCalls.filter { seenHeld.contains($0.value.key) || seenOpened.contains($0.value.key) }.keys)
                seenHeld = []
                seenOpened = []
                seenSel = [:]
                seenRefold(folding)
            }
            return
        }
        if DeskView.newDesk { if looking, ndHere { ndSeenTick(now: now) }; return }
        guard looking, let doc = column.documentView else { return }
        let vis = column.contentView.documentVisibleRect
        let typing = (window?.firstResponder as? NSView)
        var left: Set<String> = []
        for (mac, s) in seenCalls {
            // Its card in the column (never another view of the same call, such as its session's chat panel's).
            guard let v = rows[mac], v.window != nil, v.isDescendant(of: doc) else { seenDwell[mac] = nil; continue }
            let f = v.convert(v.bounds, to: doc)
            let inter = f.intersection(vis)
            let shown = inter.isNull ? 0 : inter.height
            // Out of sight: nothing of it shows but a sliver at the column's edge (a card scrolled away whose last few
            // points stay under the top of the column is left all the same).
            if shown < DeskView.seenSliver {
                seenDwell[mac] = nil
                if seenHeld.contains(s.key) || seenOpened.contains(s.key) { seenHeld.remove(s.key); seenOpened.remove(s.key); seenSel[mac] = nil; left.insert(mac); log.append("out of sight \(s.key): folded") }
                continue
            }
            if let t = typing, t.isDescendant(of: v), !seenHeld.contains(s.key) { seenNow(s); continue }
            let most = shown >= DeskView.seenMost * min(f.height, vis.height)
            if most && !seenHeld.contains(s.key) {
                if let t0 = seenDwell[mac] { if now.timeIntervalSince(t0) >= DeskView.seenMs { seenDwell[mac] = nil; seenNow(s) } } else { seenDwell[mac] = now }
            } else if !most { seenDwell[mac] = nil }
        }
        if !left.isEmpty { seenRefold(left) }
    }
}
