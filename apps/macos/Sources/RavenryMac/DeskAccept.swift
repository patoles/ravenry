// Ready to accept says what is accepted (the accept-what picture A, picked 2026-12-13 after "It asks me to accept but
// I don't know what, tapping the card opens the chat"). A piece of work whose plan has steps (server/plansteps.mjs:
// the hub's `steps`, `result`, `stepCount`, `doneWhen`) shows the result on top, then one row per step: its mark,
// Do / Gate / Branch, its name, its result in a line and its time. A click opens the card where it is: the goal and
// done when, each step's proof lines and file, the gate's question with the answer, the branch arms with the taken
// one lit; Less closes it. Its chat is a link at the foot beside Trace, never the click (the chat has moved on to
// the next plan). Done-when checks keep their proof tiles above the steps.

import AppKit

/// A step's mark as the plan flow draws it (app.js PG): done, a gate passed, a branch taken, skipped, to do; and an
/// arm's, taken or not.
final class AccMark: NSView {
    enum Kind { case done, gateDone, branch, skip, todo, gateTodo, taken, armSkip }
    let kind: Kind
    init(_ kind: Kind) {
        self.kind = kind
        let side: CGFloat = kind == .taken || kind == .armSkip ? 14 : 18
        super.init(frame: NSRect(x: 0, y: 0, width: side, height: side))
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: side).isActive = true
        heightAnchor.constraint(equalToConstant: side).isActive = true
        setContentHuggingPriority(.required, for: .horizontal)
        setContentCompressionResistancePriority(.required, for: .horizontal)
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
    override func hitTest(_ p: NSPoint) -> NSView? { nil }
    static func of(_ s: [String: Any]) -> AccMark {
        let kind = s["kind"] as? String ?? "do", st = s["state"] as? String ?? "todo"
        if st == "skip" { return AccMark(.skip) }
        if st != "done" { return AccMark(kind == "gate" ? .gateTodo : .todo) }
        return AccMark(kind == "gate" ? .gateDone : kind == "branch" ? .branch : .done)
    }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let k = bounds.width / (kind == .taken || kind == .armSkip ? 14 : 18)
            func pt(_ x: CGFloat, _ y: CGFloat) -> NSPoint { NSPoint(x: x * k, y: y * k) }
            func white(_ build: (NSBezierPath) -> Void, _ w: CGFloat) {
                let p = NSBezierPath(); build(p)
                p.lineWidth = w * k; p.lineCapStyle = .round; p.lineJoinStyle = .round
                NSColor.white.setStroke(); p.stroke()
            }
            func diamond(_ i: CGFloat) -> NSBezierPath {
                let p = NSBezierPath(); p.move(to: pt(9, i)); p.line(to: pt(18 - i, 9)); p.line(to: pt(9, 18 - i)); p.line(to: pt(i, 9)); p.close(); return p
            }
            switch kind {
            case .done, .branch:
                Design.color("ok").setFill(); NSBezierPath(ovalIn: NSRect(x: 1 * k, y: 1 * k, width: 16 * k, height: 16 * k)).fill()
                if kind == .done { white({ $0.move(to: pt(5.3, 9.3)); $0.line(to: pt(7.7, 11.7)); $0.line(to: pt(12.7, 6.5)) }, 2) }
                else { white({ $0.move(to: pt(9, 14)); $0.line(to: pt(9, 10)); $0.line(to: pt(5.6, 5.2)); $0.move(to: pt(9, 10)); $0.line(to: pt(12.4, 5.2)) }, 1.8) }
            case .gateDone:
                Design.color("ok").setFill(); diamond(1.2).fill()
                white({ $0.move(to: pt(5.8, 9.2)); $0.line(to: pt(7.9, 11.3)); $0.line(to: pt(12.2, 6.8)) }, 1.8)
            case .skip, .armSkip:
                let rr: CGFloat = kind == .skip ? 7 : 5.5, c: CGFloat = kind == .skip ? 9 : 7
                let p = NSBezierPath(ovalIn: NSRect(x: (c - rr) * k, y: (c - rr) * k, width: 2 * rr * k, height: 2 * rr * k))
                p.lineWidth = 1.4 * k; p.setLineDash([2 * k, 2 * k], count: 2, phase: 0)
                Design.color("idle").setStroke(); p.stroke()
            case .todo:
                let p = NSBezierPath(ovalIn: NSRect(x: 1.7 * k, y: 1.7 * k, width: 14.6 * k, height: 14.6 * k))
                p.lineWidth = 1.5 * k; Design.color("idle").setStroke(); p.stroke()
            case .gateTodo:
                let p = diamond(2.2); p.lineWidth = 1.5 * k; Design.color("idle").setStroke(); p.stroke()
            case .taken:
                Design.color("ok").setFill(); NSBezierPath(ovalIn: NSRect(x: 1 * k, y: 1 * k, width: 12 * k, height: 12 * k)).fill()
                white({ $0.move(to: pt(4.2, 7.2)); $0.line(to: pt(6.1, 9.1)); $0.line(to: pt(9.9, 5.1)) }, 1.7)
            }
        }
    }
}

/// A box in the green of a result (.ac-res, .ac-arm.on): the ok colour at a tint, ringed in it.
final class OkTint: Flipped {
    let strong: Bool
    init(strong: Bool = true) { self.strong = strong; super.init(frame: .zero); translatesAutoresizingMaskIntoConstraints = false }
    required init?(coder: NSCoder) { fatalError() }
    override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let ok = Design.color("ok")
            let p = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: strong ? 10 : 7, yRadius: strong ? 10 : 7)
            ok.withAlphaComponent(strong ? 0.12 : 0.10).setFill(); p.fill()
            p.lineWidth = 1; ok.withAlphaComponent(0.35).setStroke(); p.stroke()
        }
    }
    static func wrap(_ v: NSView, strong: Bool = true, insets: NSEdgeInsets) -> OkTint {
        let b = OkTint(strong: strong)
        v.translatesAutoresizingMaskIntoConstraints = false
        b.addSubview(v)
        NSLayoutConstraint.activate([v.leadingAnchor.constraint(equalTo: b.leadingAnchor, constant: insets.left), v.trailingAnchor.constraint(equalTo: b.trailingAnchor, constant: -insets.right),
                                     v.topAnchor.constraint(equalTo: b.topAnchor, constant: insets.top), v.bottomAnchor.constraint(equalTo: b.bottomAnchor, constant: -insets.bottom)])
        return b
    }
}

extension HubWork {
    /// Its plan's steps as its Ready to accept card shows them (server/plansteps.mjs); empty for checks alone.
    var steps: [[String: Any]] { raw["steps"] as? [[String: Any]] ?? [] }
    var result: [String: Any]? { raw["result"] as? [String: Any] }
}

extension DeskView {
    /// Numbers keep their unit on their line ("15.4 %").
    static func nbsp(_ s: String) -> String { s.replacingOccurrences(of: #"(\d) %"#, with: "$1\u{00A0}%", options: .regularExpression) }

    /// Words that wrap and leave a click to the card (a selectable field keeps the press it gets).
    static func accText(_ s: String, _ size: CGFloat = 14, _ color: String = "tx", _ w: NSFont.Weight = .regular) -> CappedText {
        let c = DK.text(s, size, color, w)
        c.text.isSelectable = false
        return c
    }

    /// "5 steps: 4 done, 1 skipped by you" (desk-view.js stepCountWords).
    static func stepCountWords(_ w: HubWork) -> String {
        let c = w.raw["stepCount"] as? [String: Any] ?? [:]
        let n = { (k: String) in (c[k] as? NSNumber)?.intValue ?? 0 }
        var list = [t("desk.stepsCountDone", ["n": "\(n("done"))"])]
        if n("skipped") > 0 { list.append(t(c["byYou"] as? Bool == true ? "desk.stepsCountSkippedYou" : "desk.stepsCountSkipped", ["n": "\(n("skipped"))"])) }
        if n("left") > 0 { list.append(t("desk.stepsCountLeft", ["n": "\(n("left"))"])) }
        let total = n("total") > 0 ? n("total") : w.steps.count
        return t(total == 1 ? "desk.stepsCountOne" : "desk.stepsCount", ["n": "\(total)", "list": list.joined(separator: ", ")])
    }

    /// A step's time, "11:32".
    static func stepTime(_ iso: String?) -> String {
        guard let d = When.date(iso) else { return "" }
        let f = DateFormatter(); f.dateFormat = "HH:mm"
        return f.string(from: d)
    }

    /// Done by itself (work done in place, docs/CHECKER.md section 7): "Done at 13:40 · Reopen" in Accept's place on
    /// its result card under Done today; Reopen makes it ready to accept again.
    func doneLine(_ w: HubWork, mark: Bool = true) -> NSView {
        let words = fixedLabel(t("desk.doneAt", ["time": When.clock(w.acceptedAt)]) + " ·", Fonts.pt(13, .semibold), mark ? "ok" : "tx2")
        let re = RButton(t("desk.reopen"), .link) { [weak self] in self?.reopen(w) }.sizedText(13)
        re.titleColor = "work"
        re.isEnabled = !busy.contains("reopen:\(w.id)")
        buttons["reopen:\(w.id)"] = re
        let v = hstack([mark ? DeskMark("check", "ok", size: 14) : nil, words, re], spacing: 5)
        v.setAccessibilityElement(true)
        v.setAccessibilityRole(.group)
        v.setAccessibilityLabel(t("desk.doneA11y", ["title": w.title]))
        return v
    }

    /// What a piece of work done by itself came to, in one line: its result's headline, else "5 steps done".
    static func doneHeadline(_ w: HubWork) -> String {
        if let r = w.result?["title"] as? String, !r.isEmpty { return r }
        let c = (w.raw["stepCount"] as? [String: Any])?["total"] as? NSNumber
        let p = (w.raw["plan"] as? [String: Any])?["total"] as? NSNumber
        let n = c?.intValue ?? p?.intValue ?? w.steps.count
        return n == 1 ? t("desk.oneStepDone") : t("desk.nStepsDone", ["n": "\(n)"])
    }

    /// Done by itself, under Done today, closed (three full cards pushed Working a whole screen down): the accepted
    /// line's look, its result's headline in green, "Done at 13:40 · Reopen", What was done. A click opens it in place
    /// into its result card (readyCard), whose Less closes it back.
    func doneCompact(_ w: HubWork) -> NSView {
        let head = DK.leadRow(fixedLabel("✓", Fonts.pt(13, .bold), "ok"), project: w.projectName, title: w.title, rest: [], spacing: 7)
        let hl = DeskView.accText(DeskView.nbsp(DeskView.doneHeadline(w)), 13.5, "ok", .semibold)
        hl.setAccessibilityIdentifier("doneHeadline")
        let open = RButton(t("desk.whatWasDone"), .link) { [weak self] in self?.toggleAcc(w.id) }.sizedText(13)
        open.titleColor = "tx2"
        buttons["accOpen:\(w.id)"] = open
        let fresh = Notices.shared.finishedWords(w.id)
        let act = hstack([fresh.map { DK.chip($0, "work") }, doneLine(w, mark: false), spring(), DeskMark("down", "tx2", size: 12), open], spacing: 6)
        let refused: NSView? = refusedWords(w, ["reopen"]).map { DeskView.accText($0, 12.5, "you") }
        let under = vstack([hl, act, refused], spacing: 3, insets: NSEdgeInsets(top: 0, left: 18, bottom: 0, right: 0))
        let p = pressable(vstack([head, under], spacing: 3), key: "work:\(w.id)") { [weak self] in self?.toggleAcc(w.id) }
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel(t("desk.doneA11y", ["title": w.title]))
        rows["doneLine:\(w.id)"] = p as? DeskPress
        return p
    }

    /// The Ready to accept card of a plan with steps; done by itself, the same card with its done line.
    func readyStepsCard(_ w: HubWork) -> NSView {
        let open = accOpen.contains(w.id)
        let accept: NSView = w.autoDone ? doneLine(w) : acceptButton(w)
        let n = DeskProof.count(w)
        let skipped = ((w.raw["stepCount"] as? [String: Any])?["skipped"] as? NSNumber)?.intValue ?? 0
        let prov = w.total > 0 ? n.words : t(skipped > 0 ? "desk.planDone" : "desk.stepsDone")
        let fresh = Notices.shared.finishedWords(w.id)
        var sub: [NSView?] = [fixedLabel(prov, Fonts.pt(12.5, .semibold), w.total == 0 || n.all ? "ok" : "tx2")]
        if let f = fresh { sub.append(DK.chip(f, "work")) }
        if let wo = w.waitsOn { sub.append(DK.waitsChip(wo.title)) }
        // "5 steps: 4 done, 1 skipped by you" on its own line, whole.
        // A plain label: a fixed one hugs its words at required priority, which in the head's column tied the column's
        // width to it and cut the words beside it ("2 of..." for "2 of 5 proven").
        let count = label(DeskView.stepCountWords(w), Fonts.pt(12.5), "tx3")
        count.setContentCompressionResistancePriority(.init(740), for: .horizontal)
        let head = hstack([DK.dot("ok"), vstack([DK.cardProject(w.projectName), DK.cardTitle(w.title), hstack(sub, spacing: 8), count], spacing: 3), spring(), accept], spacing: 10)
        var items: [NSView?] = [head]
        // The result: the arm its branch took, in the plan's words, with why.
        if let r = w.result, let title = r["title"] as? String {
            var words: [NSView?] = [DK.caps(t("desk.theResult"), "ok"), DeskView.accText(DeskView.nbsp(title), 16, "tx", .semibold)]
            if let line = r["line"] as? String, !line.isEmpty { words.append(DeskView.accText(DeskView.nbsp(line), 13, "tx2")) }
            let row = hstack([AccMark(.done), vstack(words, spacing: 3)], spacing: 10)
            row.alignment = .top
            items.append(OkTint.wrap(row, insets: NSEdgeInsets(top: 10, left: 12, bottom: 10, right: 12)))
        }
        // Its done-when checks, as tiles (DeskProofs.swift), as before.
        if w.checks.contains(where: { $0["frozen"] as? Bool ?? true }) { items.append(proofTiles(w, columns: 5)); items.append(proofByLine(w)) }
        if open {
            if let o = w.outcome { items.append(accGoal(t("desk.goal"), o)) }
            if let dw = w.raw["doneWhen"] as? String { items.append(accGoal(t("desk.doneWhen"), dw)) }
        }
        var rows: [NSView?] = [accRule()]
        for s in w.steps { rows.append(accRow(s, open: open)); rows.append(accRule()) }
        items.append(vstack(rows, spacing: 0))
        items.append(runsIn(w).map { DeskView.accText($0, 12, "tx3") })
        items.append(refusedWords(w, [w.autoDone ? "reopen" : "accept"]).map { DeskView.accText($0, 12.5, "you") })
        // Its foot: Each step's proof / Less, and once open its chat; Trace.
        let tg = RButton(t(open ? "desk.less" : "desk.eachStepProof"), .link) { [weak self] in self?.toggleAcc(w.id) }.sizedText(13)
        tg.titleColor = "tx2"
        buttons["accOpen:\(w.id)"] = tg
        var foot: [NSView?] = []
        if open, let st = current, let k = workChatKey(st, w) {
            let c = RButton(t("desk.itsChat"), .link) { [weak self] in self?.log.append("acc chat \(w.id) \(k)"); self?.openChat(k) }.sizedText(13.5)
            c.titleColor = "work"
            buttons["accChat:\(w.id)"] = c
            foot.append(hstack([DeskMark("chat", "work", size: 14), c], spacing: 5))
        }
        let tr = RButton(t("desk.trace"), .link) { [weak self] in
            guard let self, let x = self.current?.work(w.id) else { return }
            self.log.append("acc trace \(w.id)")
            if DeskView.onCards(x) { self.openTraceA(x) } else { self.host?.trace(x) }
        }.sizedText(13.5)
        tr.titleColor = "work"
        buttons["accTrace:\(w.id)"] = tr
        foot.append(hstack([DeskMark("term", "work", size: 14), tr], spacing: 5))
        items.append(hstack([DeskMark(open ? "up" : "down", "tx2", size: 12), tg, spring(), hstack(foot, spacing: 16)], spacing: 6))
        let b = boxed(vstack(items, spacing: 12), fill: "sheet", ring: fresh != nil ? "work" : "sheet-ring", radius: 14, insets: NSEdgeInsets(top: 12, left: 14, bottom: 12, right: 14))
        // A click opens it where it is (or closes it), never its chat.
        let p = pressable(b, key: "work:\(w.id)") { [weak self] in self?.toggleAcc(w.id) }
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel([w.projectName, DK.ownTitle(w.projectName, w.title), t(open ? "desk.less" : "desk.eachStepProof")].compactMap { $0 }.joined(separator: ", "))
        return p
    }

    /// Open or close a finished plan's card in place.
    func toggleAcc(_ id: String) {
        if accOpen.contains(id) { accOpen.remove(id) } else { accOpen.insert(id) }
        log.append("acc \(accOpen.contains(id) ? "open" : "closed") \(id)")
        signature = ""
        update(current)
    }

    private func accRule() -> NSView {
        let r = Box(fill: "sep", radius: 0)
        r.translatesAutoresizingMaskIntoConstraints = false
        r.heightAnchor.constraint(equalToConstant: 1).isActive = true
        return r
    }

    private func accGoal(_ cap: String, _ text: String) -> NSView {
        let a = NSMutableAttributedString(string: cap.uppercased() + "  ", attributes: [.font: Fonts.pt(11, .semibold), .foregroundColor: Design.color("tx3"), .kern: 0.8])
        a.append(NSAttributedString(string: DeskView.nbsp(text), attributes: [.font: Fonts.pt(13.5), .foregroundColor: Design.color("tx2")]))
        let l = DeskView.accText("", 13.5, "tx2")
        l.text.attributedStringValue = a
        return l
    }

    private func accTag(_ kind: String) -> NSView {
        let gate = kind == "gate"
        let l = fixedLabel(t(kind == "gate" ? "desk.stepKindGate" : kind == "branch" ? "desk.stepKindBranch" : "desk.stepKindDo"), Fonts.pt(11, .semibold), gate ? "you" : "tx2")
        l.alignment = .center
        let b = boxed(l, fill: gate ? "you-t" : "card2", radius: 5, insets: NSEdgeInsets(top: 1, left: 0, bottom: 1, right: 0))
        b.widthAnchor.constraint(equalToConstant: 60).isActive = true
        return b
    }

    /// A step's row: its mark, its kind, its name (its words under it once open), its result, its time; once open,
    /// what proves it under its name.
    private func accRow(_ s: [String: Any], open: Bool) -> NSView {
        let skip = s["state"] as? String == "skip" || s["state"] as? String != "done"
        let name = DeskView.accText(DeskView.nbsp(s["name"] as? String ?? ""), 13.5, skip ? "tx3" : "tx", .semibold)
        var nameCol: [NSView?] = [name]
        if open, let more = s["more"] as? String, !more.isEmpty { nameCol.append(DeskView.accText(DeskView.nbsp(more), 12, "tx3")) }
        // Its name in a column 250 wide where there is room (the picture's), narrower in a narrow Desk column.
        let nv = vstack(nameCol, spacing: 2)
        let nc = Flipped()
        nc.translatesAutoresizingMaskIntoConstraints = false
        nc.addSubview(nv)
        let ncw = nc.widthAnchor.constraint(equalToConstant: 250)
        // Over the row's hugging (250), under its words' own widths: 250 when the row has room, less when it has not.
        ncw.priority = .init(600)
        NSLayoutConstraint.activate([nv.leadingAnchor.constraint(equalTo: nc.leadingAnchor), nv.trailingAnchor.constraint(equalTo: nc.trailingAnchor),
                                     nv.topAnchor.constraint(equalTo: nc.topAnchor), nv.bottomAnchor.constraint(equalTo: nc.bottomAnchor),
                                     nc.widthAnchor.constraint(lessThanOrEqualToConstant: 250), nc.widthAnchor.constraint(greaterThanOrEqualToConstant: 110), ncw])
        // Its result after its name, its time at the card's right edge.
        let res = DeskView.accText(DeskView.nbsp(s["res"] as? String ?? ""), 13, "tx2")
        let at = fixedLabel(DeskView.stepTime(s["at"] as? String), Fonts.pt(11.5), "tx3")
        at.alignment = .right
        at.widthAnchor.constraint(equalToConstant: 44).isActive = true
        let markCol = vstack([AccMark.of(s)], spacing: 0, insets: NSEdgeInsets(top: 1, left: 0, bottom: 0, right: 0))
        markCol.widthAnchor.constraint(equalToConstant: 18).isActive = true
        let tagCol = vstack([accTag(s["kind"] as? String ?? "do")], spacing: 0, insets: NSEdgeInsets(top: 1, left: 0, bottom: 0, right: 0))
        tagCol.widthAnchor.constraint(equalToConstant: 60).isActive = true
        let top = hstack([markCol, tagCol, nc, res, spring(), at], spacing: 12)
        top.alignment = .top
        var parts: [NSView?] = [top]
        if open, let sub = accSub(s) { parts.append(hstack([sub], spacing: 0, insets: NSEdgeInsets(top: 0, left: 18 + 12 + 60 + 12, bottom: 0, right: 0))) }
        let v = vstack(parts, spacing: 8, insets: NSEdgeInsets(top: 9, left: 0, bottom: 9, right: 0))
        v.setAccessibilityElement(true)
        v.setAccessibilityRole(.group)
        v.setAccessibilityLabel([s["name"] as? String ?? "", s["res"] as? String ?? ""].filter { !$0.isEmpty }.joined(separator: ": "))
        v.setAccessibilityIdentifier("accStep:\((s["n"] as? NSNumber)?.intValue ?? 0)")
        return v
    }

    /// What proves a step: its proof lines and file, the gate's question with the answer, the arms with the one taken.
    private func accSub(_ s: [String: Any]) -> NSView? {
        var out: [NSView?] = []
        let proofs = s["proofs"] as? [String] ?? []
        for p in proofs {
            let h = hstack([vstack([DeskMark("doc", "tx2", size: 13)], spacing: 0, insets: NSEdgeInsets(top: 2, left: 0, bottom: 0, right: 0)), DeskView.accText(DeskView.nbsp(p), 12.5, "tx2")], spacing: 7)
            h.alignment = .top
            out.append(h)
        }
        if let f = s["file"] as? String, !proofs.isEmpty { out.append(hstack([fixedLabel(f, NSFont.monospacedSystemFont(ofSize: 11.5, weight: .regular), "tx3"), spring()], spacing: 0, insets: NSEdgeInsets(top: 0, left: 20, bottom: 0, right: 0))) }
        if let q = s["question"] as? String { out.append(DeskView.accText(DeskView.nbsp(q), 12.5, "tx")) }
        if let a = s["answer"] as? String {
            let m = NSMutableAttributedString(string: t("desk.youAnsweredLabel") + " ", attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")])
            m.append(NSAttributedString(string: DeskView.nbsp(a), attributes: [.font: Fonts.pt(12.5, .semibold), .foregroundColor: Design.color("tx")]))
            let l = DeskView.accText("", 12.5, "tx2"); l.text.attributedStringValue = m
            let h = hstack([vstack([DeskMark("chat", "you", size: 13)], spacing: 0, insets: NSEdgeInsets(top: 2, left: 0, bottom: 0, right: 0)), l], spacing: 7)
            h.alignment = .top
            out.append(h)
        }
        let arms = s["arms"] as? [[String: Any]] ?? []
        if !arms.isEmpty {
            var av: [NSView?] = []
            for a in arms {
                let taken = a["state"] as? String == "taken"
                let m = NSMutableAttributedString(string: t("desk.armIf", ["cond": (a["cond"] as? String ?? "").lowercased()]), attributes: [.font: Fonts.pt(12.5, .semibold), .foregroundColor: Design.color(taken ? "tx" : "tx3")])
                m.append(NSAttributedString(string: ": " + DeskView.nbsp(a["then"] as? String ?? ""), attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color(taken ? "tx" : "tx3")]))
                let l = DeskView.accText("", 12.5, "tx"); l.text.attributedStringValue = m
                var words: [NSView?] = [l]
                if taken { words.append(DeskView.accText(DeskView.nbsp((a["why"] as? String).map { t("desk.armTaken", ["why": $0]) } ?? t("desk.armTakenBare")), 11.5, "ok", .semibold)) }
                let row = hstack([vstack([AccMark(taken ? .taken : .armSkip)], spacing: 0, insets: NSEdgeInsets(top: 1, left: 0, bottom: 0, right: 0)), vstack(words, spacing: 2)], spacing: 8)
                row.alignment = .top
                let ins = NSEdgeInsets(top: 5, left: 8, bottom: 5, right: 8)
                av.append(taken ? OkTint.wrap(row, strong: false, insets: ins) : boxed(row, fill: nil, radius: 7, insets: ins))
            }
            out.append(vstack(av, spacing: 4))
        }
        return out.isEmpty ? nil : vstack(out, spacing: 7)
    }
}
