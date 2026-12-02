// The proofs on the Mac Desk (docs/CHECKER.md, phase 2 steps 1 and 2; the
// checker picture C, picked 2026-11-29): each done-when check of a piece of
// work as a tile where its check list was, on the Ready to accept card and
// in the detail. A tile says the proof's kind and what it showed: the
// picture the checker took, tests before and after ("3 -> 0"), the number
// ("9.4 s"), the flow's step that failed, by hand "needs you". A press
// opens it large in the panel: its evidence, the checker's words, the
// worker's own lines (quieter), the person's word, and Proven by me and Not
// right with a note (POST /api/works/prove, person-only); Accept there when
// the work is ready. A check its checker says only the person can prove is
// a call in Your calls, answered in place.
//
// Nothing here decides: the records are the hub's (state.works[].checks[].proof,
// hub/server/proofs.mjs). Being checked (step 3) and back to the worker (step
// 5: Sent back, a failure's call after the rounds, the round's box on a proof
// opened large) are drawn here too.

import AppKit

/// What a check's tile says: its kind's caps, its state and colour, its big words, its caption.
struct DeskProofLook {
    let kind: String
    let state: String
    let color: String
    let big: String
    let bigColor: String
    let caption: String
    /// Tests before and after, coloured each ("3", "0").
    let tests: (before: Int, after: Int)?
    /// Pictures to show small (the proof's id and how many).
    let pictures: (id: String, n: Int)?
    let mark: String
}

enum DeskProof {
    static func kindWord(_ k: String?) -> String {
        switch k { case "picture": return t("desk.proofKindPicture"); case "flow": return t("desk.proofKindFlow"); case "test": return t("desk.proofKindTest")
        case "number": return t("desk.proofKindNumber"); case "hand": return t("desk.proofKindHand"); default: return t("desk.proofKindNone") }
    }
    static func stateWord(_ s: String) -> String {
        switch s { case "proven": return t("desk.proofStateProven"); case "failed": return t("desk.proofStateFailed"); case "hand": return t("desk.proofStateHand")
        case "stale": return t("desk.proofStateStale"); case "none": return t("desk.proofStateNone"); case "claimed": return t("desk.proofStateClaimed")
        case "checking": return t("desk.proofStateChecking"); case "dropped": return t("desk.proofStateDropped")
        default: return t("desk.proofStateUnproven") }
    }
    static func colorOf(_ s: String) -> String {
        switch s { case "proven": return "ok"; case "failed": return "bad"; case "hand": return "you"; case "checking": return "work"; default: return "tx3" }
    }
    static func num(_ x: Any?) -> String {
        guard let n = (x as? NSNumber)?.doubleValue else { return "" }
        return n == n.rounded() ? String(Int(n)) : String(format: "%g", n)
    }
    /// A number with its unit: "9.4 s".
    static func value(_ n: [String: Any]) -> String {
        let u = (n["unit"] as? String).map { " \($0)" } ?? ""
        return num(n["value"]) + u
    }

    static func look(_ c: [String: Any]) -> DeskProofLook {
        let text = c["text"] as? String ?? ""
        // Its checker takes it now (docs/CHECKER.md step 3): "taking it" in blue, with the kind it had before if any.
        if c["checking"] as? Bool == true {
            let k = (c["proof"] as? [String: Any])?["kind"] as? String
            return DeskProofLook(kind: kindWord(k), state: "checking", color: "work", big: t("desk.proofBigChecking"), bigColor: "work", caption: text, tests: nil, pictures: nil, mark: "")
        }
        // The person dropped it (docs/CHECKER.md step 5): grey, it no longer counts.
        if c["state"] as? String == "dropped" {
            let k = (c["proof"] as? [String: Any])?["kind"] as? String
            return DeskProofLook(kind: kindWord(k), state: "dropped", color: "sep", big: stateWord("dropped"), bigColor: "tx3", caption: text, tests: nil, pictures: nil, mark: "")
        }
        guard let p = c["proof"] as? [String: Any] else {
            // Ticked by its worker with a Proof line and nothing checked it (the checker off): the worker's word,
            // never a proof. The count says the same (count below).
            if c["state"] as? String == "proven" {
                return DeskProofLook(kind: kindWord(nil), state: "claimed", color: "sep", big: stateWord("claimed"), bigColor: "tx2", caption: text, tests: nil, pictures: nil, mark: "")
            }
            return DeskProofLook(kind: kindWord(nil), state: "none", color: "sep", big: stateWord("none"), bigColor: "tx3", caption: text, tests: nil, pictures: nil, mark: "")
        }
        let kind = p["kind"] as? String ?? "hand"
        let state = p["state"] as? String ?? "unproven"
        let color = colorOf(state)
        let person = p["person"] as? [String: Any]
        let byYou = person != nil
        var big = stateWord(state), bigColor = color, caption = text
        var tests: (Int, Int)? = nil
        var pics: (String, Int)? = nil
        let n = (p["pictures"] as? NSNumber)?.intValue ?? 0
        if kind == "picture", n > 0 { pics = (p["id"] as? String ?? "", n) }
        if let ts = p["tests"] as? [String: Any], let a = ts["after"] as? [String: Any] {
            let bf = ((ts["before"] as? [String: Any])?["failed"] as? NSNumber)?.intValue ?? 0
            tests = (bf, (a["failed"] as? NSNumber)?.intValue ?? 0)
            caption = t("desk.proofTestsCaption")
        }
        if let nm = p["number"] as? [String: Any] {
            big = value(nm)
            if nm["limit"] != nil && !(nm["limit"] is NSNull) {
                let lim = num(nm["limit"]) + ((nm["unit"] as? String).map { " \($0)" } ?? "")
                caption = (nm["op"] as? String).map { $0.hasPrefix(">") } == true ? t("desk.proofAtLeast", ["limit": lim]) : t("desk.proofWithin", ["limit": lim])
            }
        }
        if let f = p["flow"] as? [String: Any] {
            if let at = (f["failedAt"] as? NSNumber)?.intValue { big = t("desk.proofBigStep", ["n": "\(at)"]) } else { big = t("desk.proofBigSteps", ["n": "\((f["steps"] as? [Any])?.count ?? 0)"]) }
        }
        if byYou {
            let v = person?["verdict"] as? String
            if v == "failed" { big = t("desk.proofBigNotRight"); if let note = person?["note"] as? String, !note.isEmpty { caption = note } }
            else if person?["override"] as? Bool == true {
                // Not a real failure: the person's word, not the checker's evidence.
                let note = (person?["note"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? text
                return DeskProofLook(kind: kindWord(kind), state: state, color: color, big: t("desk.proofBigNotReal"), bigColor: color, caption: note, tests: nil, pictures: nil, mark: "✓")
            }
            else if kind == "hand" { big = t("desk.proofBigByYou") }
        } else if kind == "hand" && state == "hand" { big = stateWord("hand") }
        if state == "stale" { bigColor = "tx3" }
        if tests != nil && !(byYou && person?["verdict"] as? String == "failed") { big = "" }
        if pics != nil && !(byYou && person?["verdict"] as? String == "failed") { big = "" }
        let mark = state == "proven" ? "✓" : state == "failed" ? "✕" : state == "hand" ? "?" : state == "stale" ? "↺" : "–"
        return DeskProofLook(kind: kindWord(kind), state: state, color: color, big: big, bigColor: bigColor, caption: caption, tests: tests, pictures: pics, mark: mark)
    }

    /// A piece of work's count, from what its tiles say (look), so the two never disagree: proven (a record, the
    /// checker's or the person's), ticked by the worker (its Proof line with nothing that checked it), of the checks
    /// that count. "2 of 3 proven", "1 of 1 ticked by the worker", "1 of 3 proven, 2 ticked by the worker"; `all`
    /// once every one is proven. hub/public/proof-view.js countOf says the same on the phone.
    static func count(_ w: HubWork) -> (words: String, all: Bool) {
        var proven = 0, ticked = 0
        for c in w.checks where (c["frozen"] as? Bool ?? true) && c["state"] as? String != "dropped" {
            switch look(c).state { case "proven": proven += 1; case "claimed": ticked += 1; default: break }
        }
        let of = "\(w.total)"
        let words = ticked == 0 ? t("desk.proven", ["n": "\(proven)", "of": of])
            : proven == 0 ? t("desk.ticked", ["n": "\(ticked)", "of": of]) : t("desk.provenTicked", ["n": "\(proven)", "of": of, "k": "\(ticked)"])
        return (words, w.total > 0 && proven >= w.total)
    }
}

/// One proof tile: its kind's caps and mark, its big words (or the picture, or the tests), its caption in two lines.
final class DeskProofTile: Box {
    private let caption: NSTextField
    /// Its big words, when they are words (not the tests or the pictures): fitted to the tile in layout().
    private var bigWords: NSTextField?
    private var kindWord: DK.WrapTag?
    private var markView: NSView?
    static let bigSize: CGFloat = 17
    init(_ lk: DeskProofLook, thumbs: [NSView], tall: CGFloat) {
        caption = label(lk.caption, Fonts.pt(12), "tx2", lines: 2)
        super.init(fill: "card", ring: lk.color, radius: 10)
        ringWidth = lk.state == "none" || lk.state == "claimed" ? 1 : 1.5
        if lk.state == "failed" { fill = nil; rawFill = Design.color("bad").withAlphaComponent(0.10) }
        translatesAutoresizingMaskIntoConstraints = false
        let mark: NSView? = lk.state == "checking" ? DeskSpin() : lk.mark.isEmpty || lk.state == "none" ? nil : {
            let m = boxed(fixedLabel(lk.mark, Fonts.pt(10.5, .bold), lk.color), fill: "card2", radius: 9, insets: NSEdgeInsets(top: 1, left: 5, bottom: 1, right: 5))
            return m
        }()
        var big: NSView? = nil
        if let ts = lk.tests, lk.big.isEmpty {
            let a = NSMutableAttributedString(string: "\(ts.before)", attributes: [.font: Fonts.pt(18, .semibold), .foregroundColor: Design.color(ts.before > 0 ? "bad" : "ok")])
            a.append(NSAttributedString(string: " → ", attributes: [.font: Fonts.pt(14), .foregroundColor: Design.color("tx3")]))
            a.append(NSAttributedString(string: "\(ts.after)", attributes: [.font: Fonts.pt(18, .semibold), .foregroundColor: Design.color(ts.after > 0 ? "bad" : "ok")]))
            let l = label("", Fonts.pt(18, .semibold))
            l.attributedStringValue = a
            big = l
        } else if !thumbs.isEmpty, lk.big.isEmpty {
            big = hstack(thumbs + [spring()], spacing: 4)
        } else {
            // Two lines at most: five tiles across a narrow column wrap them, never cut them ("not a failure").
            let l = label(lk.big, Fonts.pt(DeskProofTile.bigSize, .semibold), lk.bigColor, lines: 2)
            l.setContentCompressionResistancePriority(.init(1), for: .horizontal)
            bigWords = l
            big = l
        }
        // Its kind in caps beside the state's mark; fitted in layout() (fitKind).
        let kind = DK.WrapTag(lk.kind.uppercased(), Fonts.pt(10.5, .semibold), "tx3")
        kind.toolTip = nil
        // Its width is the tile's (five alike across a row), never its words': they wrap in it.
        kind.setContentCompressionResistancePriority(.init(1), for: .horizontal)
        kindWord = kind
        markView = mark
        let stack = vstack([hstack([kind, spring(), mark], spacing: 4), big, DK.filler(), caption], spacing: 5,
                           insets: NSEdgeInsets(top: 9, left: 10, bottom: 9, right: 10))
        addSubview(stack)
        NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo: leadingAnchor), stack.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     stack.topAnchor.constraint(equalTo: topAnchor), stack.bottomAnchor.constraint(equalTo: bottomAnchor),
                                     heightAnchor.constraint(equalToConstant: tall)])
    }
    required init?(coder: NSCoder) { fatalError() }
    /// A press anywhere on it opens its proof: its words, its marks and the room between them are the tile's own (a
    /// press between the pictures and the caption was lost on the way up: the sidetest's desk_proof_foot_has_accept).
    var onPress: (() -> Void)?
    override func hitTest(_ p: NSPoint) -> NSView? {
        guard let v = super.hitTest(p) else { return nil }
        return v is DeskThumb ? v : self
    }
    override func mouseDown(with e: NSEvent) {}
    override func mouseUp(with e: NSEvent) {
        if bounds.contains(convert(e.locationInWindow, from: nil)) { onPress?() }
    }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func layout() {
        super.layout()
        let w = max(20, bounds.width - 20)
        if caption.preferredMaxLayoutWidth != w { caption.preferredMaxLayoutWidth = w; caption.invalidateIntrinsicContentSize() }
        fitBig(w)
        fitKind(w)
    }

    /// The kind in caps whole: beside its mark while the longest kind word and a mark fit in a tile this wide (every
    /// tile of a row alike); narrower, the marks go (the ring's colour and the big words say the state) and the kind
    /// has the row, on two lines when it needs them ("DRIVEN / FLOW").
    private func fitKind(_ w: CGFloat) {
        guard kindWord != nil else { return }
        let font = Fonts.pt(10.5, .semibold)
        let width = { (s: String) in ceil((s.uppercased() as NSString).size(withAttributes: [.font: font]).width) + 4 }
        let longest = ["picture", "flow", "test", "number", "hand", nil].map { width(DeskProof.kindWord($0)) }.max() ?? 0
        let markW: CGFloat = 26
        let withMark = longest + 4 + markW <= w
        if markView?.isHidden != !withMark { markView?.isHidden = !withMark }
    }

    /// The big words whole in a tile this wide: on one line at 17 points when they fit; else wrapped between words on
    /// two lines, a size smaller only when their longest word needs it (12 at least), the caption then on one line so
    /// the tile keeps its height beside the others.
    private func fitBig(_ w: CGFloat) {
        guard let l = bigWords, !l.stringValue.isEmpty else { return }
        let room = w - 4
        let width = { (s: String, pt: CGFloat) in ceil((s as NSString).size(withAttributes: [.font: Fonts.pt(pt, .semibold)]).width) }
        var pt = DeskProofTile.bigSize
        let wraps = width(l.stringValue, pt) > room
        if wraps {
            let longest = l.stringValue.split(separator: " ").map { width(String($0), pt) }.max() ?? 0
            if longest > room { pt = max(12, floor(pt * room / longest * 2) / 2) }
        }
        if l.font?.pointSize != pt { l.font = Fonts.pt(pt, .semibold) }
        if l.preferredMaxLayoutWidth != w { l.preferredMaxLayoutWidth = w; l.invalidateIntrinsicContentSize() }
        let lines = wraps ? 1 : 2
        if caption.maximumNumberOfLines != lines { caption.maximumNumberOfLines = lines; caption.invalidateIntrinsicContentSize() }
    }
}

extension DeskView {
    /// The frozen checks of a piece of work, with their place.
    func frozenChecks(_ w: HubWork) -> [[String: Any]] { w.checks.filter { $0["frozen"] as? Bool ?? true } }

    /// The tiles of a piece of work's checks, `columns` a row; a press opens one large.
    func proofTiles(_ w: HubWork, columns: Int, except: String? = nil, tall: CGFloat = 118) -> NSView {
        let all = frozenChecks(w)
        let cells: [NSView] = all.enumerated().compactMap { i, c in
            let key = c["key"] as? String ?? ""
            if key == except { return nil }
            return proofTile(w, c, i: i, tall: tall)
        }
        var rows: [NSView] = []
        var i = 0
        while i < cells.count {
            var r = Array(cells[i..<min(i + columns, cells.count)])
            while r.count < columns { r.append(NSView()) }
            rows.append(DK.row(r, spacing: 8))
            i += columns
        }
        return vstack(rows, spacing: 8)
    }

    func proofTile(_ w: HubWork, _ c: [String: Any], i: Int, tall: CGFloat) -> NSView {
        let lk = DeskProof.look(c)
        let text = c["text"] as? String ?? ""
        var thumbs: [NSView] = []
        if let p = lk.pictures {
            for n in 0..<min(p.n, 2) {
                let th = DeskThumb(height: 32, maxWidth: 48, ring: "sep", ringWidth: 1)
                let u = "/api/works/proof/picture?id=\(p.id)&n=\(n)"
                if let img = host?.hub.picture(u, { [weak th] img in if let img { th?.image = img } else { th?.failed = true } }) { th.image = img }
                th.setAccessibilityElement(false)
                // A press on the picture opens the proof, as a press anywhere on its tile.
                th.onPress = { [weak self] in self?.openProof(w, c["key"] as? String ?? "") }
                thumbs.append(th)
            }
        }
        let tile = DeskProofTile(lk, thumbs: thumbs, tall: tall)
        tile.onPress = { [weak self] in self?.openProof(w, c["key"] as? String ?? "") }
        let key = "proof:\(w.id):\(i)"
        let r = pressable(tile, key: key) { [weak self] in self?.openProof(w, c["key"] as? String ?? "") }
        r.setAccessibilityElement(true)
        r.setAccessibilityRole(.button)
        r.setAccessibilityLabel(t("desk.proofTileA11y", ["kind": lk.kind, "state": DeskProof.stateWord(lk.state), "text": text]))
        r.toolTip = text
        return r
    }

    /// "By the checker on 8be21d0 at 13:40", once a checker wrote a record (else nothing).
    func proofByLine(_ w: HubWork) -> NSView? {
        guard let lp = w.lastProof, let at = lp["at"] as? String else { return nil }
        let s = (lp["commit"] as? String).map { t("desk.proofByChecker", ["commit": $0, "time": When.clock(at)]) } ?? t("desk.proofByCheckerAt", ["time": When.clock(at)])
        return hstack([DK.small(s, "tx3", 12), spring()], spacing: 0)
    }

    /// A proof opened large in the panel.
    func openProof(_ w: HubWork, _ key: String) { selectProof(work: w.id, key: key) }

    func closeProof() {
        selectedProof = nil
        signature = ""
        update(current)
    }

    /// A check only the person can prove, in Your calls (design I): "Prove it by hand" in its band (or "Not proven",
    /// one its checker could not prove, why under it), the checker's ask large, Proven by me and Not right as rows, a
    /// note in the reply box, the proof at its foot.
    func handCard(_ w: HubWork, _ a: [String: Any]) -> NSView {
        let key = a["check"] as? String ?? ""
        let all = frozenChecks(w)
        let i = all.firstIndex { $0["key"] as? String == key } ?? 0
        let fk = "proofnote:\(w.id):\(i)"
        let isBusy = busy.contains(fk)
        let ask = (a["ask"] as? String).flatMap { $0.isEmpty ? nil : $0 }
        let unproven = a["why"] is String
        // One its checker could not prove says the check as it is; one it asks the person to prove, its ask.
        let words = unproven ? (a["text"] as? String ?? "") : ask ?? (a["text"] as? String ?? "")
        let why = (a["why"] as? String).map { DeskView.note(t("desk.checkerCouldNot", ["why": $0])) }
        let rows = keyRows([
            keyRow("hand:\(w.id):\(i):proven", t("desk.proofProvenByMe"), look: .pri, mark: "check", busy: isBusy) { [weak self] in self?.prove(w, key: key, i: i, verdict: "proven") },
            keyRow("hand:\(w.id):\(i):failed", t("desk.proofNotRight"), look: .no, mark: "cross", busy: isBusy) { [weak self] in self?.prove(w, key: key, i: i, verdict: "failed") },
        ])
        let proof = footLink("handProof:\(w.id):\(i)", t("desk.proofOfN", ["n": "\(i + 1)", "of": "\(all.count)"])) { [weak self] in self?.openProof(w, key) }
        let items: [NSView?] = [
            DeskView.question(words),
            why,
            rows,
            sayBox(fk, t("desk.proofNote"), submit: nil),
            DeskView.callFoot(nil, proof),
            isBusy ? fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3") : nil,
        ]
        let head = CallHead(kind: unproven ? "pdesk.kindUnproven" : "pdesk.kindHand", mark: "check", work: w, alone: false, at: a["at"] as? String, project: w.projectName, title: w.title)
        return callShell(head, items, key: "hand:\(w.id):\(i)") { [weak self] in self?.openProof(w, key) }
    }

    /// The person's word on a check (POST /api/works/prove): Proven by me, or Not right with the note typed.
    func prove(_ w: HubWork, key: String, i: Int, verdict: String) {
        guard let h = host else { return }
        let fk = "proofnote:\(w.id):\(i)"
        let note = (drafts[fk] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if verdict == "failed" && note.isEmpty { nudge(fk, t("desk.proofNeedsNote")); log.append("not right \(w.id) \(i): no note"); if let f = fields[fk] { window?.makeFirstResponder(f) }; return }
        busy.insert(fk)
        signature = ""
        update(current)
        log.append("prove \(w.id) \(i) \(verdict)")
        var body: [String: Any] = ["id": w.id, "check": key, "verdict": verdict]
        if !note.isEmpty { body["note"] = String(note.prefix(1000)) }
        let text = frozenChecks(w).first { $0["key"] as? String == key }?["text"] as? String ?? ""
        h.hub.post("/api/works/prove", body) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(fk)
            if code == 200 {
                self.drafts[fk] = nil
                self.log.append("proved \(w.id) \(i) \(verdict)")
                Notices.shared.clearFailure(fk)
                self.said(t(verdict == "proven" ? "desk.proofProvenToast" : "desk.proofNotRightToast", ["text": text]))
            } else {
                let e = j["error"] as? String ?? "\(code)"
                self.log.append("prove \(w.id) \(i) refused \(code): \(e)")
                self.failed("hand:\(w.id):\(i)", e, retry: { [weak self] in self?.prove(w, key: key, i: i, verdict: verdict) })
            }
            self.signature = ""
            self.update(self.current)
        }
    }

    /// A proof large (the checker picture C's panel): its kind, state and time, the check, the evidence, the checker's
    /// words, what the worker says, the person's word, then a note, Proven by me, Not right and Accept; the other
    /// proofs as tiles under it.
    func proofDetail(_ st: HubState, _ w: HubWork, _ key: String, close: RButton) -> Box {
        detailW = 460
        let all = frozenChecks(w)
        let i = all.firstIndex { $0["key"] as? String == key } ?? 0
        let c = all[i]
        let p = c["proof"] as? [String: Any]
        let lk = DeskProof.look(c)
        let back = RButton(t("desk.proofBack"), .link) { [weak self] in self?.closeProof() }.sizedText(12.5)
        buttons["proofBack"] = back
        let head = hstack([Icon("left", "work", size: 12), back, yields(label("· \(w.projectName) · \(w.title)", Fonts.pt(12.5), "tx3")), close], spacing: 6)
        var mid: [NSView?] = []
        let stateChip = boxed(fixedLabel(DeskProof.stateWord(lk.state), Fonts.pt(12, .semibold), lk.color), fill: "card2", radius: 6, insets: NSEdgeInsets(top: 2, left: 8, bottom: 2, right: 8))
        let at = (p?["at"] as? String).map { t("desk.proofOfNAt", ["n": "\(i + 1)", "of": "\(all.count)", "time": When.clock($0)]) } ?? t("desk.proofOfN", ["n": "\(i + 1)", "of": "\(all.count)"])
        mid.append(hstack([stateChip, DK.caps(lk.kind, "tx3"), spring(), DK.small(at, "tx3", 12)], spacing: 8))
        mid.append(DK.text(c["text"] as? String ?? "", 18, "tx", .bold))
        if let p {
            let id = p["id"] as? String ?? ""
            // The pictures, large; a press shows one over the Desk.
            let n = (p["pictures"] as? NSNumber)?.intValue ?? 0
            if n > 0 {
                mid.append(DK.caps(t("desk.proofTakenCaps")))
                var ths: [NSView] = []
                for k in 0..<min(n, 4) {
                    let th = DeskThumb(height: n == 1 ? 200 : 130, maxWidth: n == 1 ? 400 : 190, ring: "sep", ringWidth: 1)
                    let u = "/api/works/proof/picture?id=\(id)&n=\(k)"
                    if let img = host?.hub.picture(u, side: 800, { [weak th] img in if let img { th?.image = img } else { th?.failed = true } }) { th.image = img }
                    th.onPress = { [weak self, weak th] in if let img = th?.image { self?.showPicture(img, whole: u) } }
                    th.setAccessibilityLabel(t("desk.proofTakenCaps"))
                    ths.append(th)
                }
                mid.append(hstack(ths + [spring()], spacing: 8))
                if let cmp = p["compare"] as? String { mid.append(DK.text(t("desk.proofCompare", ["what": cmp]), 12.5, "tx3")) }
            }
            if let r = p["reading"] as? String { mid.append(DK.text(t("desk.proofReading", ["reading": r]), 13, "tx")) }
            if let ts = p["tests"] as? [String: Any] {
                for (k, word) in [("before", "desk.proofTestsBefore"), ("after", "desk.proofTestsAfter")] {
                    if let x = ts[k] as? [String: Any] { mid.append(DK.text(t(word, ["passed": DeskProof.num(x["passed"]), "failed": DeskProof.num(x["failed"])]), 13, "tx")) }
                }
            }
            if let nm = p["number"] as? [String: Any] {
                var s = DeskProof.value(nm)
                if nm["limit"] != nil && !(nm["limit"] is NSNull) { s = t("desk.proofNumberLimit", ["value": s, "limit": DeskProof.num(nm["limit"]) + ((nm["unit"] as? String).map { " \($0)" } ?? "")]) }
                if let runs = (nm["runs"] as? NSNumber)?.intValue, runs > 1 { s += " · " + t("desk.proofRuns", ["n": "\(runs)"]) }
                mid.append(DK.text(s, 15, lk.color == "tx3" ? "tx" : lk.color, .semibold))
            }
            if let f = p["flow"] as? [String: Any], let steps = f["steps"] as? [[String: Any]] {
                mid.append(DK.caps(t("desk.proofStepsCaps")))
                for (k, s) in steps.enumerated() {
                    let ok = s["ok"] as? Bool ?? false
                    var words = s["text"] as? String ?? ""
                    if let saw = s["saw"] as? String { words += ": \(saw)" }
                    mid.append(hstack([fixedLabel("\(k + 1)", Fonts.pt(13, .semibold), ok ? "ok" : "bad"), DK.text(words, 13, ok ? "tx" : "bad")], spacing: 8))
                }
            }
            if let ask = p["ask"] as? String { mid.append(DK.text(t("desk.proofAsk", ["ask": ask]), 13.5, "you", .semibold)) }
            let ck = p["checker"] as? [String: Any]
            if (p["by"] as? String) != "person" || ck?["verdict"] as? String != "unproven" || p["kind"] as? String != "hand" || p["ask"] != nil {
                if let r = ck?["reason"] as? String, (p["reading"] as? String) != r { mid.append(DK.text(t("desk.proofChecker", ["reason": r]), 13, "tx2")) }
            }
            if p["state"] as? String == "stale" { mid.append(DK.text(t("desk.proofStaleWords", ["commit": p["commit"] as? String ?? ""]), 12.5, "tx3")) }
            // The run: its command, exit, time, commit; its whole output on a press.
            if let cmd = p["cmd"] as? String {
                mid.append(DK.caps(t("desk.proofRunCaps")))
                mid.append(boxed(label(cmd, Fonts.mono(12), "tx", lines: 3, select: true), fill: "input", ring: "sep", radius: 7, insets: NSEdgeInsets(top: 6, left: 9, bottom: 6, right: 9)))
            }
            var runBits: [String] = []
            if let r = p["run"] as? [String: Any] {
                if let e = r["exit"] as? NSNumber { runBits.append(t("desk.proofExit", ["exit": "\(e.intValue)"])) }
                if let s = r["seconds"] as? NSNumber { runBits.append(t("desk.proofSeconds", ["n": DeskProof.num(s)])) }
            }
            if let cm = p["commit"] as? String { runBits.append(p["branch"] as? String != nil ? t("desk.proofOn", ["commit": cm, "branch": p["branch"] as! String]) : cm) }
            if !runBits.isEmpty { mid.append(DK.small(runBits.joined(separator: " · "), "tx3", 12)) }
            if let r = p["run"] as? [String: Any], r["output"] as? Bool == true {
                let open = proofOutput[id] != nil
                let ob = RButton(t(open ? "desk.proofHideOutput" : "desk.proofWholeOutput"), .link) { [weak self] in self?.toggleOutput(id) }.sizedText(12.5)
                buttons["proofOutput"] = ob
                mid.append(hstack([ob, spring()], spacing: 0))
                if let text = proofOutput[id] {
                    let l = label(String(text.suffix(20000)), Fonts.mono(11), "tx2", lines: 60, select: true)
                    mid.append(boxed(l, fill: "input", ring: "sep", radius: 7, insets: NSEdgeInsets(top: 6, left: 9, bottom: 6, right: 9)))
                    if r["cut"] as? Bool == true { mid.append(DK.small(t("desk.proofOutputCut"), "tx3", 12)) }
                }
            }
            if p["never"] as? Bool == true { mid.append(DK.text(t("desk.proofNever"), 12.5, "bad")) }
            // The person's word, with their photo.
            if let pe = p["person"] as? [String: Any] {
                let v = pe["verdict"] as? String
                var s = t(pe["override"] as? Bool == true ? "desk.proofYouNotReal" : v == "proven" ? "desk.proofYouProven" : "desk.proofYouNotRight", ["time": When.clock(pe["at"] as? String)])
                if let note = pe["note"] as? String, !note.isEmpty { s += ": \(note)" }
                mid.append(DK.text(s, 13, v == "proven" ? "ok" : "bad", .medium))
                if pe["photo"] as? Bool == true {
                    let th = DeskThumb(height: 110, maxWidth: 200, ring: "sep", ringWidth: 1)
                    let u = "/api/works/proof/picture?id=\(id)&n=you"
                    if let img = host?.hub.picture(u, side: 600, { [weak th] img in if let img { th?.image = img } else { th?.failed = true } }) { th.image = img }
                    th.onPress = { [weak self, weak th] in if let img = th?.image { self?.showPicture(img, whole: u) } }
                    th.setAccessibilityLabel(t("desk.proofYourPhoto"))
                    mid.append(hstack([th, spring()], spacing: 0))
                }
            }
        } else {
            mid.append(DK.text(t("desk.proofNoRecord"), 13, "tx2"))
        }
        // Back to the worker (docs/CHECKER.md step 5, the checker picture C): its round, or the person's call after them.
        mid.append(backBox(w, c, i: i))
        // What the worker says: its own Proof lines, quieter; never a proof.
        mid.append(DK.caps(t("desk.proofWorkerCaps"), "tx3"))
        let lines = (c["proofs"] as? [[String: Any]] ?? []).map { $0["text"] as? String ?? "" }.filter { !$0.isEmpty }
        if lines.isEmpty { mid.append(DK.text(t("desk.proofWorkerNone"), 12.5, "tx3")) }
        for l in lines { mid.append(DK.text(l, 12.5, "tx3")) }
        if all.count > 1 {
            mid.append(DK.caps(t("desk.proofOthersCaps"), "tx3"))
            mid.append(proofTiles(w, columns: 4, except: key, tall: 112))
        }
        // The foot: a note, Proven by me, Not right, and Accept when it can be.
        let fk = "proofnote:\(w.id):\(i)"
        let isBusy = busy.contains(fk)
        let yes = DK.button(t("desk.proofProvenByMe"), .primary, big: false) { [weak self] in self?.prove(w, key: key, i: i, verdict: "proven") }
        let no = DK.button(t("desk.proofNotRight"), .normal, big: false) { [weak self] in self?.prove(w, key: key, i: i, verdict: "failed") }
        yes.isEnabled = !isBusy; no.isEnabled = !isBusy
        buttons["prove:\(w.id):\(i)"] = yes
        buttons["notright:\(w.id):\(i)"] = no
        var row: [NSView?] = [no, yes, spring()]
        // With the checker on: Check again, this check alone (POST /api/works/check), while its checker does not run.
        if host?.hub.state?.checkerOn == true, w.state != "accepted", !w.checking {
            let again = RButton(t("desk.checkAgain"), .link) { [weak self] in self?.checkNow(w, check: key) }.sizedText(12.5)
            again.toolTip = t("desk.checkNowTip")
            buttons["checkAgain:\(w.id):\(i)"] = again
            row.insert(again, at: 2)
        }
        if w.state != "accepted" && DeskView.canAccept(w) { row.append(acceptButton(w)) }
        let foot = vstack([field(fk, t("desk.proofNote"), submit: nil), hstack(row, spacing: 8), isBusy ? fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3") : nil], spacing: 8)
        return detailCard(vstack([head], spacing: 0), mid, foot: foot, scroll: true, a11y: t("desk.detailA11y"), pad: 18)
    }

    /// The run's whole output, read when asked (GET /api/works/proof/output, the person's), shown in place.
    func toggleOutput(_ id: String) {
        if proofOutput[id] != nil { proofOutput[id] = nil; signature = ""; update(current); return }
        host?.hub.get("/api/works/proof/output?id=\(id)") { [weak self] code, j in
            guard let self else { return }
            if code == 200 { self.proofOutput[id] = j["text"] as? String ?? ""; self.log.append("output \(id)") } else { self.failed("work:\(self.selected ?? "")", j["error"] as? String ?? "\(code)") }
            self.signature = ""
            self.update(self.current)
        }
    }
}

/// A tile's mark while its checker takes it: a small blue ring that turns (still when motion is reduced).
final class DeskSpin: NSView {
    private let ring = CAShapeLayer()
    init() {
        super.init(frame: NSRect(x: 0, y: 0, width: 16, height: 16))
        translatesAutoresizingMaskIntoConstraints = false
        widthAnchor.constraint(equalToConstant: 16).isActive = true
        heightAnchor.constraint(equalToConstant: 16).isActive = true
        wantsLayer = true
        ring.path = CGPath(ellipseIn: CGRect(x: 2, y: 2, width: 12, height: 12), transform: nil)
        ring.fillColor = nil
        ring.lineWidth = 2
        ring.strokeStart = 0
        ring.strokeEnd = 0.72
        ring.lineCap = .round
        ring.frame = CGRect(x: 0, y: 0, width: 16, height: 16)
        layer?.addSublayer(ring)
        setAccessibilityElement(false)
    }
    required init?(coder: NSCoder) { fatalError() }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        ring.strokeColor = Design.color("work").cgColor
        guard window != nil, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion, ring.animation(forKey: "turn") == nil else { return }
        let a = CABasicAnimation(keyPath: "transform.rotation.z")
        a.fromValue = 0
        a.toValue = -2 * Double.pi
        a.duration = 1
        a.repeatCount = .infinity
        ring.add(a, forKey: "turn")
    }
}

extension DeskView {
    /// "38k", "1.2M": tokens as the checker's line says them.
    static func tok(_ n: Any?) -> String {
        let x = (n as? NSNumber)?.doubleValue ?? 0
        if x >= 1e6 { let m = (x / 1e5).rounded() / 10; return (m == m.rounded() ? "\(Int(m))" : "\(m)") + "M" }
        return "\(Int((x / 1000).rounded()))k"
    }

    /// The checker's line on a piece of work being checked (the checker picture C): "Sonnet, 7 min, 38k tokens",
    /// its cap, Stop, and its budget bar (the larger of the time and the tokens spent); queued: how many are ahead.
    func checkerLine(_ w: HubWork) -> NSView? {
        guard let ck = w.checker else { return nil }
        let state = ck["state"] as? String ?? ""
        let stop = RButton(t("desk.checkerStop"), .link) { [weak self] in self?.stopChecker(w) }.sizedText(12.5)
        stop.toolTip = t("desk.checkerStopTip")
        stop.isEnabled = !busy.contains("check:\(w.id)")
        buttons["checkerStop:\(w.id)"] = stop
        if state == "queued" {
            let n = (ck["ahead"] as? NSNumber)?.intValue ?? 0
            return hstack([DK.small(n > 0 ? t("desk.checkerWaitsAhead", ["n": "\(n)"]) : t("desk.checkerWaits"), "tx3", 12.5), spring(), stop], spacing: 8)
        }
        guard state == "running" else { return nil }
        let b = ck["budget"] as? [String: Any] ?? [:]
        let capMin = (b["minutes"] as? NSNumber)?.doubleValue ?? 30, capTok = (b["tokens"] as? NSNumber)?.doubleValue ?? 200000
        let secs = (ck["seconds"] as? NSNumber)?.doubleValue ?? 0, toks = (ck["tokens"] as? NSNumber)?.doubleValue ?? 0
        let used = min(1, max(secs / 60 / capMin, toks / capTok))
        let model = ck["modelName"] as? String ?? ck["model"] as? String ?? ""
        let min = "\((ck["minutes"] as? NSNumber)?.intValue ?? 0)"
        let what = DK.small(t("desk.checkerLine", ["model": model, "min": min, "tokens": DeskView.tok(toks)]), "tx2", 12.5)
        let cap = DK.small(t("desk.checkerCap", ["min": "\(Int(capMin))", "tokens": DeskView.tok(capTok)]), "tx3", 12)
        let track = Box(fill: "card2", radius: 2)
        track.translatesAutoresizingMaskIntoConstraints = false
        track.heightAnchor.constraint(equalToConstant: 4).isActive = true
        let fill = Box(fill: "work", radius: 2)
        fill.translatesAutoresizingMaskIntoConstraints = false
        track.addSubview(fill)
        NSLayoutConstraint.activate([fill.leadingAnchor.constraint(equalTo: track.leadingAnchor), fill.topAnchor.constraint(equalTo: track.topAnchor), fill.bottomAnchor.constraint(equalTo: track.bottomAnchor),
                                     fill.widthAnchor.constraint(equalTo: track.widthAnchor, multiplier: CGFloat(Swift.max(0.02, used)))])
        track.setAccessibilityElement(true)
        track.setAccessibilityRole(.progressIndicator)
        track.setAccessibilityLabel(t("desk.checkerCap", ["min": "\(Int(capMin))", "tokens": DeskView.tok(capTok)]))
        track.setAccessibilityValue("\(Int((used * 100).rounded()))%")
        rows["checkerBar:\(w.id)"] = nil
        let line = vstack([hstack([what, spring(), cap, stop], spacing: 10), track], spacing: 6)
        return line
    }

    /// Being checked (the checker picture C): its project and title, "2 of 5 proven · Sonnet, 7 min", its tiles
    /// (taking it, or what its checker said), the checker's line with its budget bar.
    func checkingCard(_ w: HubWork) -> NSView {
        let ck = w.checker ?? [:]
        var right = w.total > 0 ? DeskProof.count(w).words : ""
        if ck["state"] as? String == "running", let m = ck["modelName"] as? String { right += " · \(m), \((ck["minutes"] as? NSNumber)?.intValue ?? 0) min" }
        let head = hstack([DK.cardProject(w.projectName), yields(label(w.title, Fonts.pt(13.5), "tx2")), spring(), fixedLabel(right, Fonts.pt(12.5), "tx2")], spacing: 10)
        let body = vstack([head, proofTiles(w, columns: 5), checkerLine(w)], spacing: 12)
        let b = boxed(body, fill: "sheet", ring: selected == w.id ? "tx3" : "sheet-ring", radius: 14, insets: NSEdgeInsets(top: 12, left: 14, bottom: 12, right: 14))
        return pressable(b, key: "checking:\(w.id)") { [weak self] in self?.select(work: w.id) }
    }

    /// Check now (every check of the piece of work) or Check again (one): its checker, a separate session, at its last commit.
    func checkNow(_ w: HubWork, check: String? = nil) {
        guard let h = host else { return }
        let key = "check:\(w.id)"
        guard !busy.contains(key) else { return }
        busy.insert(key)
        signature = ""
        update(current)
        log.append(check == nil ? "check now \(w.id)" : "check again \(w.id)")
        var body: [String: Any] = ["id": w.id]
        if let check { body["check"] = check }
        h.hub.post("/api/works/check", body) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(key)
            if code == 200 { self.log.append("checking \(w.id)"); Notices.shared.clearFailure("work:\(w.id)"); self.said(t("desk.checkStarted", ["title": w.title])) }
            else { let e = j["error"] as? String ?? "\(code)"; self.log.append("check \(w.id) refused \(code): \(e)"); self.failed("work:\(w.id)", e) }
            self.signature = ""
            self.update(self.current)
        }
    }

    /// Stop a piece of work's checker: what it has not proven stays unproven, with why.
    func stopChecker(_ w: HubWork) {
        guard let h = host else { return }
        let key = "check:\(w.id)"
        guard !busy.contains(key) else { return }
        busy.insert(key)
        signature = ""
        update(current)
        log.append("stop checker \(w.id)")
        h.hub.post("/api/works/check", ["id": w.id, "stop": true]) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(key)
            if code == 200 { self.log.append("checker stopped \(w.id)"); Notices.shared.clearFailure("checking:\(w.id)"); self.said(t("desk.checkerStopped", ["title": w.title])) }
            else { let e = j["error"] as? String ?? "\(code)"; self.log.append("stop \(w.id) refused \(code): \(e)"); self.failed("checking:\(w.id)", e) }
            self.signature = ""
            self.update(self.current)
        }
    }

    /// What the checker's chip says after "Checker on": the model on Claude Code ("Sonnet"), else the assistant and its
    /// model ("Codex · GPT-6-Luna"), for the project shown, else every project's.
    func checkerChipValue(_ st: HubState) -> String {
        let ck = st.checker ?? [:]
        let p = scope.flatMap { st.project($0) }
        let kind = p?.checkerAssistant ?? ck["assistant"] as? String ?? "claude"
        let model = p?.checkerModelName ?? ck["modelName"] as? String ?? "Sonnet"
        if kind == "claude" { return model }
        let a = (ck["assistants"] as? [[String: Any]] ?? []).first { $0["id"] as? String == kind }
        return t("desk.checkerChipValue", ["assistant": a?["short"] as? String ?? kind, "model": model])
    }

    /// The checker's menu on the Desk's head (the checker picture A): the assistant of the project shown (or every
    /// project), one not installed on this Mac greyed; that assistant's models; the project back to every project's
    /// setting; turn it off; its Settings tab.
    func checkerMenu(_ st: HubState) -> NSMenu {
        let m = NSMenu()
        m.autoenablesItems = false
        let ck = st.checker ?? [:]
        let p = scope.flatMap { st.project($0) }
        let kind = p?.checkerAssistant ?? ck["assistant"] as? String ?? "claude"
        let cur = p != nil ? p?.checkerModel : ck["model"] as? String
        let scopeWord = p?.name ?? t("desk.checkerMenuEvery")
        let head = { (title: String) in let it = NSMenuItem(title: title, action: nil, keyEquivalent: ""); it.isEnabled = false; m.addItem(it) }
        let assistants = ck["assistants"] as? [[String: Any]] ?? []
        head(t("desk.checkerMenuAssistant", ["scope": scopeWord]))
        for a in assistants {
            guard let id = a["id"] as? String, let name = a["name"] as? String else { continue }
            if a["installed"] as? Bool ?? false {
                let it = MenuAction.item(name) { [weak self] in self?.setCheckerAssistant(id, name: name, project: p?.id, scope: scopeWord) }
                it.state = id == kind ? .on : .off
                m.addItem(it)
            } else {
                let it = NSMenuItem(title: name, action: nil, keyEquivalent: "")
                it.isEnabled = false
                let w = NSMutableAttributedString(string: name, attributes: [.font: NSFont.menuFont(ofSize: 0), .foregroundColor: NSColor.disabledControlTextColor])
                w.append(NSAttributedString(string: "   " + t("desk.checkerNotInstalled"), attributes: [.font: NSFont.menuFont(ofSize: 11), .foregroundColor: NSColor.disabledControlTextColor]))
                it.attributedTitle = w
                it.setAccessibilityLabel("\(name), \(t("desk.checkerNotInstalled"))")
                m.addItem(it)
            }
        }
        m.addItem(.separator())
        head(t("desk.checkerMenuItsModel"))
        let models = (assistants.first { $0["id"] as? String == kind }?["models"] as? [[String: Any]]) ?? (kind == "claude" ? ck["models"] as? [[String: Any]] ?? [] : [])
        for x in models {
            guard let name = x["name"] as? String else { continue }
            let id = x["id"] as? String
            let it = MenuAction.item(name) { [weak self] in self?.setCheckerModel(id, kind: kind, name: name, project: p?.id, scope: scopeWord) }
            it.state = id == cur ? .on : .off
            m.addItem(it)
        }
        if let p {
            m.addItem(.separator())
            let it = MenuAction.item(t("desk.checkerMenuFollow")) { [weak self] in self?.setChecker(["project": p.id, "projectAssistant": NSNull()], toast: t("desk.checkerFollows", ["scope": p.name])) }
            it.isEnabled = p.checkerOwn
            m.addItem(it)
        }
        m.addItem(.separator())
        m.addItem(MenuAction.item(t("desk.checkerMenuTurnOff")) { [weak self] in self?.setChecker(["on": false], toast: t("desk.checkerTurnedOff")) })
        m.addItem(MenuAction.item(t("desk.checkerMenuSettings")) { [weak self] in self?.log.append("checker settings"); self?.host?.openSettings("checker") })
        return m
    }

    private func setCheckerAssistant(_ id: String, name: String, project: String?, scope: String) {
        setChecker(project != nil ? ["project": project!, "projectAssistant": id] : ["assistant": id], toast: t("desk.checkerAssistantSet", ["scope": scope, "assistant": name]))
    }

    // A project's model goes with its assistant, so its own default (no id) means that assistant's default.
    private func setCheckerModel(_ id: String?, kind: String, name: String, project: String?, scope: String) {
        let v: Any = id ?? NSNull()
        setChecker(project != nil ? ["project": project!, "projectAssistant": kind, "projectModel": v] : ["model": v], toast: t("desk.checkerModelSet", ["scope": scope, "model": name]))
    }

    /// A change to the checker's setting (POST /api/settings/checker, the person's).
    func setChecker(_ body: [String: Any], toast: String) {
        log.append("checker setting \(body.keys.sorted().joined(separator: ","))")
        host?.hub.post("/api/settings/checker", body) { [weak self] code, j in
            guard let self else { return }
            if code == 200 { self.log.append("checker set"); self.said(toast) } else { Board.lastFront?.failed(j["error"] as? String ?? "\(code)", at: self) }
            self.signature = ""
            self.update(self.current)
        }
    }
}

// Back to the worker (docs/CHECKER.md step 5; the checker picture C): a failed check goes back to the session that
// did the work, typed into it by the hub, round 1 then 2 of 2; after that it is the person's call. Drawn here: the
// Sent back lines, a failure's call in Your calls, and on a proof opened large the box of its round with its answers
// (Add a note for it or Send back again, Drop this check, Not a real failure: POST /api/works/back, the person's).
// Never an Accept: only proven work is accepted.
extension DeskView {
    /// "1 failed · back to its worker at 13:52, round 1 of 2" (or sent by you, or not typed yet and why).
    func backWords(_ w: HubWork) -> String {
        guard let b = w.back else { return "" }
        let n = "\((b["failed"] as? NSNumber)?.intValue ?? 0)"
        if b["typed"] as? Bool != true { return t("desk.backLineNotTyped", ["n": n, "why": b["error"] as? String ?? ""]) }
        let time = When.clock(b["typedAt"] as? String ?? b["at"] as? String)
        let round = (b["round"] as? NSNumber)?.intValue ?? 1, of = (b["of"] as? NSNumber)?.intValue ?? 2
        return round > of ? t("desk.backLineYou", ["n": n, "time": time, "round": "\(round)"]) : t("desk.backLine", ["n": n, "time": time, "round": "\(round)", "of": "\(of)"])
    }

    /// The first check of a piece of work that is back with its worker (else its first failed one).
    func backKey(_ w: HubWork) -> String {
        let cs = frozenChecks(w)
        let failed = { (c: [String: Any]) in ((c["proof"] as? [String: Any])?["verdict"] as? String) == "failed" }
        return (cs.first { $0["back"] != nil && failed($0) } ?? cs.first(where: failed) ?? cs.first)?["key"] as? String ?? ""
    }

    /// Sent back: one line per piece of work, its project, its title and its round; a press opens its failed proof.
    func sentBackLine(_ w: HubWork) -> NSView {
        let words = backWords(w)
        let h = hstack([DK.dot("you"), DK.headline(w.projectName, 14.5), yields(label(w.title, Fonts.pt(13.5), "tx2")), spring(), DK.when(words, "tx2", 13)], spacing: 10)
        let b = boxed(h, fill: "sheet", ring: selected == w.id ? "tx3" : "sheet-ring", radius: 12, insets: NSEdgeInsets(top: 12, left: 14, bottom: 12, right: 14))
        let r = pressable(b, key: "back:\(w.id)") { [weak self] in guard let self else { return }; self.openProof(w, self.backKey(w)) }
        r.setAccessibilityElement(true)
        r.setAccessibilityRole(.button)
        r.setAccessibilityLabel(t("desk.backA11y", ["project": w.projectName, "title": w.title, "line": words]))
        return r
    }

    /// A failure after its worker's rounds, in Your calls (design I): "Failed" in its band, "Failed after 2 rounds:
    /// <check>" large, what the checker saw, Send back again, Drop this check and Not a real failure as rows, a note
    /// in the reply box (Enter sends it back with it), the proof at its foot; a press elsewhere opens its proof.
    func backCallCard(_ w: HubWork, _ x: [String: Any]) -> NSView {
        let key = x["check"] as? String ?? ""
        let all = frozenChecks(w)
        let i = all.firstIndex { $0["key"] as? String == key } ?? 0
        let fk = "proofnote:\(w.id):\(i)"
        let isBusy = busy.contains("back:\(w.id):\(i)")
        let n = (x["rounds"] as? NSNumber)?.intValue ?? 2
        let text = x["text"] as? String ?? ""
        let head = n == 1 ? t("desk.backCallOne", ["text": text]) : t("desk.backCall", ["n": "\(n)", "text": text])
        let rows = keyRows([
            keyRow("backcall:\(w.id):\(i):send", t("desk.backSendAgain"), look: .pri, mark: "send", busy: isBusy) { [weak self] in self?.backAct(w, key: key, i: i, act: "send") },
            keyRow("backcall:\(w.id):\(i):drop", t("desk.backDrop"), look: .no, mark: "cross", busy: isBusy) { [weak self] in self?.backAct(w, key: key, i: i, act: "drop") },
            keyRow("backcall:\(w.id):\(i):override", t("desk.backNotReal"), look: .no, mark: "check", busy: isBusy) { [weak self] in self?.backAct(w, key: key, i: i, act: "override") },
        ], three: true)
        let proof = footLink("backProof:\(w.id):\(i)", t("desk.proofOfN", ["n": "\(i + 1)", "of": "\(all.count)"])) { [weak self] in self?.openProof(w, key) }
        let items: [NSView?] = [
            DeskView.question(head),
            DeskView.note(t("desk.backCallWhy", ["reason": x["reason"] as? String ?? ""])),
            rows,
            sayBox(fk, t("desk.backNotePh")) { [weak self] _ in self?.backAct(w, key: key, i: i, act: "send") },
            DeskView.callFoot(nil, proof),
            isBusy ? fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3") : nil,
        ]
        let h = CallHead(kind: "pdesk.kindFailed", mark: "cross", work: w, alone: false, at: x["at"] as? String, project: w.projectName, title: w.title)
        return callShell(h, items, key: "backcall:\(w.id):\(i)") { [weak self] in self?.openProof(w, key) }
    }

    /// On a proof opened large: its round back to the worker ("Sent back to its worker at 14:06, round 1 of 2", "It
    /// got this proof...", the person's notes, Add a note for it, Drop this check, Not a real failure); after the
    /// rounds, the person's call (Send back again first); with the checker off, a check the person said is not right:
    /// Send it back; a dropped check: Bring it back. Nil when none applies.
    func backBox(_ w: HubWork, _ c: [String: Any], i: Int) -> NSView? {
        let key = c["key"] as? String ?? ""
        let isBusy = busy.contains("back:\(w.id):\(i)")
        func b(_ words: String, _ act: String, _ kind: RButton.Kind = .normal) -> RButton {
            let x = DK.button(t(words), kind, big: false) { [weak self] in self?.backAct(w, key: key, i: i, act: act) }
            x.isEnabled = !isBusy
            buttons["back:\(w.id):\(i):\(act)"] = x
            return x
        }
        func box(_ items: [NSView?], ring: String = "sep") -> NSView {
            DK.card(items + [isBusy ? fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3") : nil], spacing: 8, fill: "card", ring: ring, ringWidth: ring == "sep" ? 1 : 1.5, radius: 12, pad: 14)
        }
        if c["state"] as? String == "dropped" {
            let d = c["dropped"] as? [String: Any]
            return box([DK.text(t("desk.proofDroppedWords", ["time": When.clock(d?["at"] as? String)]), 14, "tx", .semibold), hstack([b("desk.backKeep", "keep"), spring()], spacing: 8)])
        }
        let p = c["proof"] as? [String: Any]
        guard p?["verdict"] as? String == "failed", w.state != "accepted" else { return nil }
        if c["call"] as? Bool == true {
            let n = (w.backCalls.first { $0["check"] as? String == key }?["rounds"] as? NSNumber)?.intValue ?? 2
            return box([DK.text(t("desk.backCallBox", ["n": "\(n)"]), 14, "tx", .semibold), hstack([b("desk.backSendAgain", "send", .primary), b("desk.backDrop", "drop"), b("desk.backNotReal", "override"), spring()], spacing: 8)], ring: "you")
        }
        if let r = c["back"] as? [String: Any] {
            let time = When.clock(r["typedAt"] as? String ?? r["at"] as? String)
            let round = (r["round"] as? NSNumber)?.intValue ?? 1, of = (w.back?["of"] as? NSNumber)?.intValue ?? 2
            let head = r["typed"] as? Bool != true ? t("desk.backBoxNotTyped", ["why": r["error"] as? String ?? ""]) : round > of ? t("desk.backBoxYou", ["time": time, "round": "\(round)"]) : t("desk.backBox", ["time": time, "round": "\(round)", "of": "\(of)"])
            var items: [NSView?] = [DK.text(head, 14, "tx", .semibold), DK.text(t(host?.hub.state?.checkerOn == true ? "desk.backBoxNote" : "desk.backBoxNoteOff"), 12.5, "tx2")]
            for x in r["notes"] as? [[String: Any]] ?? [] {
                items.append(DK.text(t(x["typed"] as? Bool == true ? "desk.backYourNote" : "desk.backNoteWaits", ["time": When.clock(x["at"] as? String), "note": x["note"] as? String ?? ""]), 12.5, "tx2"))
            }
            items.append(hstack([b("desk.backAddNote", "note"), b("desk.backDrop", "drop"), b("desk.backNotReal", "override"), spring()], spacing: 8))
            return box(items)
        }
        // The checker off: the person's Not right stays here, recorded and shown, until the person sends it back.
        if host?.hub.state?.checkerOn != true, (p?["person"] as? [String: Any])?["verdict"] as? String == "failed" {
            return box([hstack([b("desk.backSendIt", "send", .primary), spring()], spacing: 8)])
        }
        return nil
    }

    /// The person's answer on a failed check (POST /api/works/back): send (Send back again, Send it back), note (Add
    /// a note for it), drop, override (Not a real failure), keep (a dropped check counts again); the note is the
    /// proof's note field.
    func backAct(_ w: HubWork, key: String, i: Int, act: String) {
        guard let h = host else { return }
        let fk = "proofnote:\(w.id):\(i)"
        let bk = "back:\(w.id):\(i)"
        guard !busy.contains(bk) else { return }
        let note = (drafts[fk] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if act == "note" && note.isEmpty { nudge(fk, t("desk.backNeedsNote")); log.append("back note \(w.id) \(i): no note"); if let f = fields[fk] { window?.makeFirstResponder(f) }; return }
        busy.insert(bk)
        signature = ""
        update(current)
        log.append("back \(act) \(w.id) \(i)")
        var body: [String: Any] = ["id": w.id, "check": key, "act": act]
        if !note.isEmpty && act != "keep" { body["note"] = String(note.prefix(1000)) }
        let text = frozenChecks(w).first { $0["key"] as? String == key }?["text"] as? String ?? ""
        h.hub.post("/api/works/back", body) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(bk)
            if code == 200 {
                self.drafts[fk] = nil
                let typed = j["typed"] as? Bool ?? false
                let words: String
                switch act {
                case "send": words = typed ? t("desk.backSentToast", ["text": text]) : t("desk.backNotTypedToast", ["why": j["error"] as? String ?? ""])
                case "note": words = t(typed ? "desk.backNoteToast" : "desk.backNoteKept")
                case "drop": words = t("desk.backDroppedToast", ["text": text])
                case "keep": words = t("desk.backKeptToast", ["text": text])
                default: words = t("desk.backNotRealToast", ["text": text])
                }
                self.log.append("back \(act) done \(w.id) \(i)\(typed ? " typed" : "")")
                Notices.shared.clearFailure(bk)
                self.said(words)
            } else {
                let e = j["error"] as? String ?? "\(code)"
                self.log.append("back \(act) \(w.id) \(i) refused \(code): \(e)")
                self.failed(bk, e, retry: { [weak self] in self?.backAct(w, key: key, i: i, act: act) })
            }
            self.signature = ""
            self.update(self.current)
        }
    }
}
