// The Desk on the board (Desk.swift): shown over the whole window and taken
// away, with one key (View, Show the Desk: Shift+Cmd+E) or one click (the
// sidebar's Desk row; the Desk's Board button). Today's board stays under
// it exactly as it was: its tabs, panes, sidebar and panel keep running,
// and a session that belongs to no piece of work is shown as before.
//
// Trace opens a piece of work's real panes: the Desk goes, the work's
// session comes to the front as a click in the sidebar brings it (its tab,
// or its view outside Ravenry), and "Back to the work" under the tabs
// brings the Desk back where it was.

import AppKit

extension Board {
    func wireDesk() {
        desk.isHidden = true
        desk.host = DeskHost(
            hub: hub,
            toBoard: { [weak self] in self?.hideDesk(why: "board button") },
            trace: { [weak self] w in self?.openTrace(w) },
            openPicker: { [weak self] id in self?.openPickerFromDesk(id, at: nil, why: "pick side by side") },
            openSession: { [weak self] key in
                guard let self else { return }
                self.hideDesk(why: "open \(key)")
                self.root.traceBack = TraceBackBar(title: nil) { [weak self] in self?.backToWork() }
                if key.hasPrefix("plan:") { self.topLevel { $0.openPlan(String(key.dropFirst(5)), title: nil) } } else { self.topLevel { $0.pickSession(key, why: "desk") } }
            },
            toast: { [weak self] s in self?.toast(s) },
            cardCtx: { [weak self] in
                guard let self else { return nil }
                return CardCtx(hub: self.hub,
                               answer: { [weak self] id, reply in
                                   self?.hub.answerCheckpoint(id, reply) { ok, error in
                                       if !ok { self?.toast(error ?? t("desk.notSent")) }
                                       self?.render(force: true)
                                   }
                               },
                               changed: { [weak self] _ in self?.render(force: true) },
                               openPicker: { [weak self] id, n in self?.openPickerFromDesk(id, at: n, why: "pick") },
                               phoneToo: false,
                               paneName: { [weak self] id in self.flatMap { $0.ws.paneInfo(id) != nil ? $0.ws.label(id).name : nil } })
            },
            newWork: { [weak self] pid in self?.openNewWork(pid) },
            openSettings: { [weak self] tab in self?.openSettings(tab) })
        // Shown at the last quit: shown again (the person's own choice; a first launch opens the board as before).
        if prefs?.bool(forKey: "deskShown") == true { DispatchQueue.main.async { [weak self] in self?.showDesk(why: "as at the last quit") } }
    }

    func showDesk(why: String) {
        deskShown = true
        prefs?.set(true, forKey: "deskShown")
        root.traceBack = nil
        traceWork = nil
        palette.close()
        desk.isHidden = false
        root.desk = desk
        if desk.superview !== root { root.addSubview(desk) }
        // The window no narrower than the Desk's least width while it shows (grown to it), so nothing in its columns is cut.
        ws.minWidthFloor = DeskView.minWidth
        desk.frame = root.bounds
        desk.autoresizingMask = [.width, .height]
        root.needsLayout = true
        root.place()
        desk.update(hub.state)
        ws.window.makeFirstResponder(desk)
        note("desk: shown (\(why))")
    }

    func hideDesk(why: String) {
        guard deskShown else { return }
        deskShown = false
        prefs?.set(false, forKey: "deskShown")
        closeNewWork()
        desk.isHidden = true
        ws.minWidthFloor = 0
        note("desk: board in front (\(why))")
        if let v = ws.focusedView, !showingMiddleNow { ws.window.makeFirstResponder(v) } else { ws.window.makeFirstResponder(nil) }
        render(force: true)
    }

    func toggleDesk() { if deskShown { hideDesk(why: "key") } else { showDesk(why: "key") } }

    /// The middle shows a page, not a terminal.
    var showingMiddleNow: Bool { root.middle != nil }

    /// Esc on the Desk: New work closes, a field lets go, the detail closes, then All projects.
    func deskEscape() -> Bool {
        let w = ws.window
        if let s = newWorkSheet { s.cancel(); return true }
        if let tv = w.firstResponder as? NSTextView, tv.isFieldEditor, let f = tv.delegate as? NSView, f.isDescendant(of: desk) {
            w.makeFirstResponder(desk)
            note("desk: esc, field")
            return true
        }
        let done = desk.escape()
        if done { note("desk: esc") }
        return done
    }

    /// Trace: the piece of work's real panes, the board as it is, with Back to the work.
    func openTrace(_ w: HubWork?) {
        hideDesk(why: "trace")
        traceWork = w?.id
        root.traceBack = TraceBackBar(title: w?.title) { [weak self] in self?.backToWork() }
        guard let w else { note("desk: trace, the board as it is"); return }
        // Its newest live session, else the newest the board still shows.
        let s = w.liveSessions.last ?? w.sessions.last { $0["shown"] as? Bool ?? false }
        guard let sf = s?["surfaceId"] as? String else {
            toast(t("desk.traceNoSession"))
            note("desk: trace \(w.id), no session on the board")
            return
        }
        note("desk: trace \(w.id): \(w.project)/\(sf)")
        topLevel { $0.pickSession("\(w.project)/\(sf)", why: "trace") }
    }

    /// A pick from the Desk (a tile, Side by side, a card's picture): Back to the Desk in its head, and
    /// a fresh back stack, so its head names the Desk, not a page from before the Desk was shown.
    func openPickerFromDesk(_ id: String, at n: Int?, why: String) {
        hideDesk(why: why)
        root.traceBack = TraceBackBar(title: nil) { [weak self] in self?.backToWork() }
        topLevel { $0.openPicker(id, at: n) }
    }

    /// Back to the work: the Desk again, where it was.
    func backToWork() {
        note("desk: back to the work \(traceWork ?? "")")
        showDesk(why: "back to the work")
    }

    // MARK: New work

    func openNewWork(_ project: String?) {
        guard newWorkSheet == nil else { return }
        let s = NewWorkSheet(hub: hub, project: project)
        s.onClose = { [weak self] in self?.closeNewWork() }
        s.onStarted = { [weak self] pid, workId in
            guard let self else { return }
            self.closeNewWork()
            self.desk.show(project: pid, work: workId)
        }
        s.onOpenPlan = { [weak self] pid in
            guard let self else { return }
            self.closeNewWork()
            self.hideDesk(why: "new work: the plan page")
            self.root.traceBack = TraceBackBar(title: nil) { [weak self] in self?.backToWork() }
            self.topLevel { $0.openNewPlan(pid) }
        }
        s.toast = { [weak self] m in self?.toast(m) }
        newWorkSheet = s
        desk.addSubview(s)
        s.frame = desk.bounds
        s.autoresizingMask = [.width, .height]
        s.start()
        note("desk: new work\(project.map { " in \($0)" } ?? "")")
    }

    func closeNewWork() {
        guard let s = newWorkSheet else { return }
        newWorkSheet = nil
        s.removeFromSuperview()
        if deskShown { ws.window.makeFirstResponder(desk) }
    }
}
