// The Desk on the board (Desk.swift): shown over the whole window and taken
// away, with one key (View, Show the Desk: Shift+Cmd+E) or one click (the
// board's sidebar's Desk row; the Desk's Trace). Today's board stays under
// it exactly as it was: its tabs, panes, sidebar and panel keep running,
// and a session that belongs to no piece of work is shown as before. The
// window opens on the Desk unless Settings, Behavior, Open on says Projects
// (docs/NAVIGATION.md).
//
// Trace opens a piece of work's real panes: the Desk goes, the work's
// session comes to the front as a click in the sidebar brings it (its tab,
// or its view outside Ravenry), and "Back to the work" under the tabs
// brings the Desk back where it was.

import AppKit

extension Board {
    func wireDesk() {
        desk.isHidden = true
        desk.sideHidden = prefs?.bool(forKey: "deskSideHidden") ?? false
        desk.terminalTabs = { [weak self] in self?.ws.tabs.count ?? 0 }
        desk.host = DeskHost(
            hub: hub,
            toBoard: { [weak self] in self?.openFramed(why: "board button") },
            trace: { [weak self] w in self?.openTrace(w) },
            openPicker: { [weak self] id in self?.openPickerFromDesk(id, at: nil, why: "pick side by side") },
            openSession: { [weak self] key in
                guard let self else { return }
                // A plan is its piece of work (docs/NAVIGATION.md step 6): the project's page, that work in the panel.
                if key.hasPrefix("plan:") { _ = self.deskRoute(key); return }
                self.openFramed(why: "open \(key)", session: key)
                self.toTerminal(why: "open \(key)")
                self.topLevel { $0.pickSession(key, why: "desk") }
            },
            toast: { [weak self] s in self?.said(s) },
            cardCtx: { [weak self] in
                guard let self else { return nil }
                return CardCtx(hub: self.hub,
                               answer: { [weak self] id, reply in
                                   self?.hub.answerCheckpoint(id, reply) { ok, error in
                                       if !ok { Notices.shared.fail("call:\(id)", head: "", text: error ?? t("desk.notSent"), retry: { [weak self] in self?.hub.answerCheckpoint(id, reply) { _, _ in self?.render(force: true) } }) }
                                       self?.render(force: true)
                                   }
                               },
                               changed: { [weak self] _ in self?.render(force: true) },
                               openPicker: { [weak self] id, n in self?.openPickerFromDesk(id, at: n, why: "pick") },
                               phoneToo: false,
                               paneName: { [weak self] id in self.flatMap { $0.ws.paneInfo(id) != nil ? $0.ws.label(id).name : nil } })
            },
            newWork: { [weak self] pid in self?.openNewWork(pid) },
            openSettings: { [weak self] tab in self?.openSettings(tab) },
            newProject: { [weak self] in self?.fromDesk { $0.openNewProject(nil) } },
            openOn: { [weak self] in self?.openOnWhere ?? "desk" },
            filePage: { [weak self] key in
                guard let self, self.hub.state?.pages.contains(where: { $0.key == key }) == true else { return nil }
                self.deskFiles.backLink = nil
                self.deskFiles.show(key)
                return self.deskFiles
            },
            openBrief: { [weak self] pid in self?.fromDesk { $0.openBrief(pid) } },
            openProject: { [weak self] pid in self?.fromDesk { $0.pickProject(pid) } },
            boardPage: { [weak self] key in self?.fromDesk { $0.openPage(key, t(key)) } },
            machinesDot: { [weak self] in self?.sidebar.machinesDot ?? false },
            phone: { [weak self] in
                guard let self else { return }
                if self.phoneCard.isOpen { self.phoneCard.close() } else { self.openPhone() }
            },
            phoneOpen: { [weak self] in self?.phoneCard.isOpen ?? false },
            idleOpen: { [weak self] in self?.sidebar.idleOpen ?? false },
            setIdleOpen: { [weak self] open in
                guard let self else { return }
                self.sidebar.idleOpen = open
                self.desk.signature = ""
                self.desk.sideOnlyNext = true
                self.desk.update(self.hub.state)
            },
            unframe: { [weak self] in self?.showDesk(why: "the Desk's sidebar") },
            openIdea: { [weak self] id in self?.fromDesk { $0.openIdea(id) } },
            route: { [weak self] key in _ = self?.deskRoute(key) },
            undoable: { [weak self] text, run in guard let self else { return }; self.undoable(text, undo: (t("notice.undo"), run), at: self.desk) },
            restart: { [weak self] act, row, done in
                guard let self else { return }
                switch act {
                case "resume": self.restartResume(row?["sessionId"] as? String, done: done)
                case "dismiss": self.restartDismiss(done: done)
                default: if let r = row { self.restartShow(r) }; done(true, nil)
                }
            })
        // Cmd+[ while the Desk frames what it opened: back to where it came from (the trace picture A).
        monitorFrameBack()
        // Open on (Settings, Behavior; docs/NAVIGATION.md): the Desk, or the projects as before. A change shows at the
        // sidebar's foot at once.
        ws.settings.observe { [weak self] in
            guard let self, self.deskShown else { return }
            self.desk.signature = ""
            self.desk.update(self.hub.state)
        }
        if openOnWhere == "desk" { DispatchQueue.main.async { [weak self] in self?.showDesk(why: "open on the Desk") } }
    }

    /// The routes kept (docs/NAVIGATION.md step 6): a way in to a retired page lands where it lives now, in the Desk.
    /// `plan:<project>`: the project's page, its piece of work for that plan in the panel; `plans`: the Desk;
    /// `objectives`: the page of the project used last, else the Desk; `decisions`: Rules, on Decisions; the Desk's own
    /// pages (`ideas`, `rules`) under its sidebar. False: not one of them.
    func deskRoute(_ key: String) -> Bool {
        let st = hub.state
        let land = { [weak self] (run: (DeskView) -> Void) in
            guard let self else { return }
            self.showDesk(why: "route \(key)")
            run(self.desk)
        }
        if key.hasPrefix("plan:") {
            let pid = String(key.dropFirst(5))
            guard st?.project(pid) != nil else { land { $0.show(project: nil) }; note("desk: route \(key), no such project"); return true }
            let w = st?.works.filter { $0.project == pid && $0.state != "accepted" }.sorted { ($0.startedAt ?? "") > ($1.startedAt ?? "") }.first
            land { $0.show(project: pid, work: w?.id) }
            note("desk: route \(key) -> project \(pid)\(w.map { " work \($0.id)" } ?? "")")
            return true
        }
        switch key {
        case "plans":
            land { $0.show(project: nil) }
        case "objectives":
            let used: String? = st?.openOn?.projectId
            let pid = used.flatMap { st?.project($0) != nil ? $0 : nil } ?? desk.scope
            land { $0.show(project: pid) }
        case "decisions":
            openDecisions()
            return true
        case "ideas", "rules":
            land { $0.showPage(key) }
        default:
            return false
        }
        note("desk: route \(key)")
        return true
    }

    /// Where the window opens: the setting (Settings, Behavior, Open on), the Desk by default. Off every screen (a
    /// self-test) the board, as its checks were written, unless its settings file says otherwise.
    var openOnWhere: String { Board.openOnWhere(ws.settings, onScreen: keep) }

    /// Open on, from a settings file: what it says, else the Desk. A Mac updated from a version before Open on (0.1.78
    /// and older: no `openOn` in its settings.json) opens on the Desk; written back with any change, the setting is
    /// its default, the Desk. Only a person who chose Open on: Projects gets the board's window. Off every screen (a
    /// self-test) with nothing said, the board, as its checks were written.
    static func openOnWhere(_ s: SettingsStore, onScreen: Bool) -> String {
        if s.given.contains("openOn") { return s.string("openOn") == "projects" ? "projects" : "desk" }
        return onScreen ? "desk" : "projects"
    }

    /// Something the Desk opens that is the board's (a session, a plan, an idea, the brief, a page, New project): it
    /// opens in the Desk's main area, the Desk's top bar and sidebar staying, "‹ <where it came from>" at its head.
    func fromDesk(_ run: (Board) -> Void) {
        if deskShown { openFramed(why: "opened from the desk") }
        topLevel(run)
    }

    /// The Desk frames the board's sheet (Trace, a page, the pick viewer): it stays shown, its main area the sheet's.
    /// `session`, `work`: what Trace shows, for its head's title, Chat, Working and Steer.
    func openFramed(why: String, session: String? = nil, work: HubWork? = nil) {
        guard deskShown || deskFrame else { return }
        closeNewWork()
        deskShown = false
        deskFrame = true
        desk.isHidden = false
        desk.framed = true
        desk.framedWhat = session != nil || work != nil ? t("desk.traceWord") : nil
        let st = hub.state
        // "‹ <where it came from>": the project's page, the Desk's own page (Ideas, Rules), else the Desk.
        let from = desk.scope.flatMap { st?.project($0)?.name } ?? desk.page.flatMap { p in DeskView.deskViews.contains(p) ? nil : p == "pages" ? t("nav.pages") : st?.pages.first { $0.key == p }?.label ?? p } ?? t("nav.desk")
        let key = session ?? work.flatMap { w in (w.liveSessions.last ?? w.sessions.last).flatMap { $0["surfaceId"] as? String }.map { "\(w.project)/\($0)" } }
        let x = key.flatMap { st?.find($0) }
        let title = work?.title ?? x.map { $0.session.topic ?? $0.project.name }
        let sub = work.map { $0.line } ?? x.map { [$0.project.name, $0.session.modelTitle].compactMap { $0 }.joined(separator: " · ") }
        root.traceBack = TraceBackBar(head: from, title: title, sub: sub, onBack: { [weak self] in self?.backToWork() },
                                      chat: key.map { k in { [weak self] in self?.backToWork(); self?.desk.openChat(k) } },
                                      working: key.map { k in { [weak self] in
                                          guard let self else { return }
                                          self.backToWork()
                                          if let w = work { self.desk.select(work: w.id) } else { self.desk.select(session: k) }
                                      } },
                                      steer: key.map { k in { [weak self] in self?.backToWork(); self?.desk.openChat(k) } })
        desk.onHole = { [weak self] r in if self?.deskFrame == true, self?.root.deskHole != r { self?.root.deskHole = r } }
        desk.needsLayout = true
        desk.layoutSubtreeIfNeeded()
        root.deskHole = desk.holeRect
        desk.update(st)
        note("desk: framed (\(why))")
        render(force: true)
    }

    private func monitorFrameBack() {}

    /// Cmd+[ (View, Back): framed by the Desk, back to where it was opened from; a page in front, its way back.
    func goBack() {
        if deskFrame { note("desk: cmd-[ back"); backToWork(); return }
        if deskShown { _ = deskEscape(); return }
        if showingMiddleNow { back() }
    }

    /// The Desk no longer frames the board's sheet.
    func leaveFrame() {
        guard deskFrame else { return }
        deskFrame = false
        desk.framed = false
        desk.framedWhat = nil
        root.deskHole = nil
    }

    func showDesk(why: String) {
        leaveFrame()
        deskShown = true
        prefs?.set(true, forKey: "deskShown")
        root.traceBack = nil
        traceWork = nil
        palette.close()
        // Nothing left over the Desk from where the person was (docs/NOTIFICATIONS.md): the phone card, the usage popover.
        closeFloating()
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
        guard deskShown || deskFrame else { return }
        leaveFrame()
        deskShown = false
        prefs?.set(false, forKey: "deskShown")
        closeNewWork()
        desk.isHidden = true
        ws.minWidthFloor = 0
        note("desk: board in front (\(why))")
        if let v = ws.focusedView, !showingMiddleNow { ws.window.makeFirstResponder(v) } else { ws.window.makeFirstResponder(nil) }
        render(force: true)
    }

    /// Shift+Cmd+E: with Open on: Desk, between the Desk and what it frames (Trace), never the board's own window;
    /// with Open on: Projects, between the Desk and the board as before.
    func toggleDesk() {
        if openOnWhere == "desk" {
            if deskShown { openFramed(why: "key") } else { showDesk(why: "key") }
            return
        }
        if deskFrame { showDesk(why: "key") } else if deskShown { hideDesk(why: "key") } else { showDesk(why: "key") }
    }

    /// The middle shows a page, not a terminal.
    var showingMiddleNow: Bool { root.middle != nil }

    /// Esc on the Desk: New work closes, a field lets go, the detail closes, then All projects.
    func deskEscape() -> Bool {
        let w = ws.window
        if let s = newWorkSheet { s.cancel(); return true }
        if desk.pageView === deskFiles, deskFiles.sheetView != nil { deskFiles.closeSheet(); note("desk: esc, page sheet"); return true }
        if let tv = w.firstResponder as? NSTextView, tv.isFieldEditor, let f = tv.delegate as? NSView, f.isDescendant(of: desk) {
            w.makeFirstResponder(desk)
            // Talk's box has the keyboard from the moment Talk opens (Desk.showTalk): one Esc leaves Talk, as it leaves
            // any page, his words kept in the box for when he comes back (TALK.md, the talk-page flow). Any other box
            // lets go first, what he typed staying.
            if !(desk.talkShown && f === desk.talkPage.field) {
                note("desk: esc, field")
                return true
            }
        }
        let done = desk.escape()
        if done { note("desk: esc") }
        return done
    }

    /// Trace: the piece of work's real panes, the board as it is, with Back to the work.
    func openTrace(_ w: HubWork?) {
        openFramed(why: "trace", work: w)
        toTerminal(why: "trace")
        traceWork = w?.id
        guard let w else { note("desk: trace, the board as it is"); return }
        // Its newest live session, else the newest the board still shows.
        let s = w.liveSessions.last ?? w.sessions.last { $0["shown"] as? Bool ?? false }
        guard let sf = s?["surfaceId"] as? String else {
            Notices.shared.fail("work:\(w.id)", head: "", text: t("desk.traceNoSession"))
            log.append("notice \(t("desk.traceNoSession"))")
            note("desk: trace \(w.id), no session on the board")
            return
        }
        note("desk: trace \(w.id): \(w.project)/\(sf)")
        topLevel { $0.pickSession("\(w.project)/\(sf)", why: "trace") }
    }

    /// A pick from the Desk (a tile, Side by side, a card's picture): Back to the Desk in its head, and
    /// a fresh back stack, so its head names the Desk, not a page from before the Desk was shown.
    func openPickerFromDesk(_ id: String, at n: Int?, why: String) {
        openFramed(why: why)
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
        // Over the Desk's own pages: from what it frames, the Desk first.
        if deskFrame { showDesk(why: "new work") }
        let s = NewWorkSheet(hub: hub, project: project)
        s.onClose = { [weak self] in self?.closeNewWork() }
        s.onStarted = { [weak self] pid, workId in
            guard let self else { return }
            self.closeNewWork()
            // Where it was asked: the Desk, or the project's page (New work in <project>), the new work selected there.
            self.desk.show(project: self.desk.scope, work: workId)
        }
        s.onOpenPlan = { [weak self] pid in
            guard let self else { return }
            self.closeNewWork()
            self.openFramed(why: "new work: the plan page")
            self.topLevel { $0.openNewPlan(pid) }
        }
        s.toast = { [weak self] m in self?.said(m) }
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
