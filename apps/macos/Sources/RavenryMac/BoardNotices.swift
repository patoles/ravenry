// What the board says, in the five places of docs/NOTIFICATIONS.md
// (Notices.swift). Nothing here floats: a confirmation is said by the button
// pressed and kept in Activity; an error is a band on its element, else at
// the head of the page it happened on (RootView.band, the Desk's own head);
// something from elsewhere is a line in Updates.

import AppKit

extension Board {
    var notices: Notices { Notices.shared }

    /// The words showing now, in place or in Updates (the self-test's view).
    var noticeTexts: [String] { notices.showing }

    /// Mine: a confirmation of what the person just did. The button pressed says its word for a moment; the day's
    /// Activity keeps the whole line.
    func said(_ text: String, word: String? = nil) {
        guard !closed, !text.isEmpty else { return }
        log.append("notice \(text)")
        notices.add(.mine, text, detail: t("activity.byYou"))
        if let b = RButton.lastPressed, b.window != nil, Date().timeIntervalSince(RButton.lastPressedAt) < 10 {
            b.flashWord(word ?? Board.shortWord(text))
        }
    }

    /// The button's word for a confirmation: Copied, Sent (typed into a session too), Saved; else its first words up
    /// to a colon or a stop ("Greenlit." says Greenlit, "Accepted: the title" Accepted), else Done.
    static func shortWord(_ s: String) -> String {
        let low = s.lowercased()
        if low.contains("copied") { return t("notice.copied") }
        if low.hasPrefix("typed into") || low.hasPrefix("sent") { return t("notice.sent") }
        if low.hasPrefix("saved") { return t("notice.saved") }
        let head = s.split(whereSeparator: { ":.,".contains($0) }).first.map(String.init)?.trimmingCharacters(in: .whitespaces) ?? ""
        if !head.isEmpty, head.count <= 16, !head.contains("{") { return head }
        return t("notice.done")
    }

    /// An error with no row of its own: the band at the head of the page it happened on (`at`, else the view in front),
    /// with Try again when `retry` can run it again, and Dismiss. On the Desk's own elements, Notices.fail(key:) instead.
    func failed(_ text: String, at view: NSView? = nil, retry: (() -> Void)? = nil, open: (String, () -> Void)? = nil) {
        guard !closed else { return }
        log.append("notice \(text)")
        let key = bandKey(view)
        var acts: [Notices.Act] = []
        if let r = retry { acts.append(.init(title: t("notice.tryAgain"), run: { [weak self] in self?.notices.clearBand(key); r() })) }
        if let o = open { acts.append(.init(title: o.0, run: o.1)) }
        let l = notices.add(.failed, text, key: "f:\(key)", seen: true)
        notices.band(key, .init(kind: .failed, head: "", text: text, acts: acts, undoUntil: nil, at: When.now(), line: l.id))
    }

    /// A nudge: the field says it (its ring red, the words as its placeholder) until something is typed; with no field,
    /// the page's band.
    func nudge(_ text: String, field: NSView?, at view: NSView? = nil) {
        guard !closed else { return }
        log.append("notice \(text)")
        if let f = field.flatMap(Board.textField(in:)) {
            f.window?.makeFirstResponder(f)
            NudgeField.show(text, on: f)
            return
        }
        failed(text, at: view)
    }

    /// The text field a box holds (a BoxedField's own, a DeskField, a plain NSTextField).
    static func textField(in v: NSView) -> NSTextField? {
        if let f = v as? NSTextField, f.isEditable { return f }
        for s in v.subviews { if let f = textField(in: s) { return f } }
        return nil
    }

    /// Something from elsewhere: a line in Updates (the Desk's head), the newer with the same key in its place.
    func fromElsewhere(_ text: String, detail: String? = nil, acts: [(String, () -> Void)] = [], key: String? = nil, mark: String = "work", undoUntil: Date? = nil) {
        guard !closed else { return }
        log.append("notice \(text)")
        notices.add(.elsewhere, text, detail: detail, acts: acts.map { .init(title: $0.0, run: $0.1) }, key: key, mark: mark, undoUntil: undoUntil, seen: false)
    }

    /// An undoable thing the page did (Archived, Closed): its line at the page's head, Undo with its time and the
    /// draining edge, for `seconds`.
    func undoable(_ text: String, undo: (String, () -> Void), at view: NSView? = nil, seconds: TimeInterval = 60) {
        guard !closed else { return }
        log.append("notice \(text)")
        let key = bandKey(view)
        let until = When.now().addingTimeInterval(seconds)
        let l = notices.add(.undo, text, detail: t("activity.byYou"), key: "u:\(key)", mark: "ok", undoUntil: until, seen: true)
        let act = Notices.Act(title: undo.0 == t("pg.undo") ? t("notice.undo") : undo.0, run: { [weak self] in
            self?.notices.clearBand(key)
            self?.notices.undone(l)
            undo.1()
        })
        l.acts = [act]
        notices.band(key, .init(kind: .undo, head: "", text: text, acts: [act], undoUntil: until, at: When.now(), line: l.id))
    }

    /// Where a band goes: the page's own view (it shows when that page is in front, wherever the person went since),
    /// else the view in front now.
    func bandKey(_ view: NSView?) -> String {
        if let v = view ?? (deskInFront ? desk.pageView ?? desk : root.middle) { return "view:\(ObjectIdentifier(v).hashValue)" }
        return "tab:\(ws.active?.id ?? "")"
    }

    /// A session not in front needs the person: a line in Updates, never over the Desk (its call is already a card
    /// there). Show opens that card on the Desk (its piece of work, the call, or the session), or the session on the
    /// board when the Desk is not shown.
    func needsYou(_ key: String, _ text: String) {
        fromElsewhere(text, acts: [(t("dec.show"), { [weak self] in self?.showNeedsYou(key) })], key: "needs:\(key)", mark: "you")
    }
    func showNeedsYou(_ key: String) {
        log.append("updates: show \(key)")
        guard deskShown || !desk.isHidden else { pickSession(key, why: "notification"); return }
        showDesk(why: "updates: show")
        desk.show(project: nil)
        let st = desk.current
        let parts = key.split(separator: "/", maxSplits: 1).map(String.init)
        let cp = parts.count == 2 ? st?.checkpoints.first { ["open", "running"].contains($0["state"] as? String ?? "") && $0["projectId"] as? String == parts[0] && $0["surfaceId"] as? String == parts[1] } : nil
        if let c = cp, let id = c["id"] as? String {
            if let w = c["workId"] as? String, st?.work(w) != nil { desk.select(work: w) } else { desk.select(call: id) }
        } else { desk.select(session: key) }
    }

    /// What floats over the Desk from where the person was goes when it comes: the phone card, the usage popover.
    func closeFloating() {
        if phoneCard.isOpen { phoneCard.close() }
        if let p = desk.usagePop, p.isShown { p.performClose(nil) }
    }

    /// The Desk's own page is in front (not the board's sheet, which the Desk may frame in its main area, laid above it).
    var deskInFront: Bool {
        guard deskShown, !desk.isHidden else { return false }
        let subs = root.subviews
        guard let di = subs.firstIndex(where: { $0 === desk }), let si = subs.firstIndex(where: { $0 === root.sheet }) else { return true }
        return di > si
    }

    /// The band of what the sheet shows now, in RootView's place for it (the Desk draws its own).
    func placeBand() {
        let v: NSView? = root.middle
        let key = v.map { "view:\(ObjectIdentifier($0).hashValue)" } ?? "tab:\(ws.active?.id ?? "")"
        guard let b = notices.bands[key], !deskInFront else {
            if root.band != nil { root.band = nil; bandDrawn = "" }
            return
        }
        let sig = "\(key)|\(b.text)|\(b.undoUntil?.timeIntervalSince1970 ?? 0)"
        if sig == bandDrawn, root.band != nil { return }
        bandDrawn = sig
        let band = NoticeBand(kind: b.kind, head: b.head, text: b.text, acts: b.acts, undoUntil: b.undoUntil, from: b.at, lines: 1) { [weak self] in
            self?.notices.clearBand(key)
            self?.notices.resolve(key: "f:\(key)")
        }
        // On the sheet's own colour: over a page laid over the whole sheet, the tabs' strip is under it.
        let holder = Box(fill: "sheet")
        holder.addSubview(band)
        NSLayoutConstraint.activate([band.leadingAnchor.constraint(equalTo: holder.leadingAnchor), band.trailingAnchor.constraint(equalTo: holder.trailingAnchor),
                                     band.topAnchor.constraint(equalTo: holder.topAnchor), band.bottomAnchor.constraint(equalTo: holder.bottomAnchor)])
        root.band = holder
    }

    /// The notices changed: the band in place, the Desk drawn again (its signature reads them).
    func noticesChanged() {
        guard !closed else { return }
        placeBand()
        if !desk.isHidden { desk.update(hub.state) }
    }

    /// The things from elsewhere the state says (each once): a piece of work finished, a card answered on another
    /// screen. Called on every state.
    func followElsewhere(_ st: HubState?, first: Bool) {
        guard let st else { return }
        var ready: [String: Date?] = [:]
        // Finished: ready to accept, or done by itself (work done in place, under Done today: docs/CHECKER.md section 7).
        for w in st.works where w.state == "ready" || w.autoDone { ready[w.id] = When.date(w.raw["readyAt"] as? String) }
        for id in notices.ready(ready, first: first) {
            guard let w = st.work(id) else { continue }
            let line = (w.raw["line"] as? String).flatMap { $0.isEmpty ? nil : $0 }
            fromElsewhere(t("notice.workFinished", ["project": w.projectName, "title": w.title]), detail: line.map { t(w.autoDone ? "notice.workDoneSub" : "notice.workFinishedSub", ["line": $0]) },
                          acts: [(t("dec.show"), { [weak self] in self?.showDesk(why: "updates: finished"); self?.desk.show(project: nil, work: id) })], key: "ready:\(id)", mark: "work")
        }
        // A card closed answered that this Mac did not answer: answered on the phone, in the terminal, elsewhere.
        let open = Set(st.checkpoints.filter { ["open", "running"].contains($0["state"] as? String ?? "") }.compactMap { $0["id"] as? String })
        if !first {
            for id in cardsOpen.subtracting(open) {
                guard notices.answered[id] == nil, !answeredHere.contains(id), let cp = st.checkpoints.first(where: { $0["id"] as? String == id }) else { continue }
                let state = cp["state"] as? String ?? ""
                guard state == "answered" || (state == "cancelled" && cp["answered_in"] as? String == "terminal") else { continue }
                let w = cp["words"] as? [String: Any] ?? [:]
                let q = InlineMd.plain(((w["head"] as? String) ?? (cp["title"] as? String) ?? "").replacingOccurrences(of: "\n", with: " "))
                let title = q.count > 80 ? String(q.prefix(79)) + "..." : q
                fromElsewhere(t(state == "answered" ? "notice.answeredElsewhere" : "notice.answeredInTerminal", ["title": title]), key: "answered:\(id)", mark: "tx3")
            }
        }
        cardsOpen = open
    }
}

/// A field's nudge: its ring in --bad and the words as its placeholder, in --bad, until the person types.
enum NudgeField {
    private static var was: [ObjectIdentifier: (String?, NSAttributedString?)] = [:]
    private static var tokens: [ObjectIdentifier: NSObjectProtocol] = [:]
    static func show(_ text: String, on f: NSTextField) {
        let k = ObjectIdentifier(f)
        if was[k] == nil { was[k] = (f.placeholderString, f.placeholderAttributedString) }
        f.stringValue = ""
        f.placeholderAttributedString = NSAttributedString(string: text, attributes: [.font: f.font ?? Fonts.pt(13), .foregroundColor: Design.color("bad")])
        f.setAccessibilityHelp(text)
        var box: NSView? = f.superview
        while let b = box, !(b is Box) { box = b.superview }
        let ring = box as? Box
        let ringWas = ring?.ring
        ring?.ring = "bad"
        if let o = tokens.removeValue(forKey: k) { NotificationCenter.default.removeObserver(o) }
        tokens[k] = NotificationCenter.default.addObserver(forName: NSControl.textDidChangeNotification, object: f, queue: .main) { [weak f] _ in
            guard let f else { return }
            if let w = was.removeValue(forKey: ObjectIdentifier(f)) {
                if let a = w.1 { f.placeholderAttributedString = a } else { f.placeholderString = w.0 }
            }
            f.setAccessibilityHelp(nil)
            if ring?.ring == "bad" { ring?.ring = ringWas }
            if let o = tokens.removeValue(forKey: ObjectIdentifier(f)) { NotificationCenter.default.removeObserver(o) }
        }
    }
}

extension NSView {
    /// A page says a confirmation (mine), an error (its band) or a nudge (its field), through the board in front.
    func noticeSaid(_ s: String) { Board.lastFront?.said(s) }
    func noticeFailed(_ s: String, retry: (() -> Void)? = nil) { Board.lastFront?.failed(s, at: self, retry: retry) }
    func noticeNudge(_ s: String, field: NSView?) { Board.lastFront?.nudge(s, field: field, at: self) }
}
