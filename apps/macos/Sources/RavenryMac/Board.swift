// The window around the terminals, as the Electron app has it
// (apps/desktop/src/renderer/app.ts): the sidebar on the left, the session
// panel on the right, and what the middle shows. One thing is in front at a
// time, and the sidebar's highlighted row, the panel and the tab in front
// always name it (SESS-006):
//
// - a tab (a shell, or a session whose ravenryd pane this window draws);
// - a session it does not draw (in cmux, iTerm2, Rex, or a ravenryd this
//   window is not on): read only in the middle, with Open in and Move here;
// - a project no session runs in: its page (Continue this conversation);
// - New session, a page (a placeholder), a picture large.
//
// A click on a row opens what it stands for; the panel folds under 1180
// points of window (PANEL_FOLD_WIDTH) and then opens over the terminal when
// a question arrives for what is in front (or with Cmd+Option+B); a
// question elsewhere is a toast with Show. The window decides nothing about
// the board: it reads the hub's state (Hub.swift) and posts the person's
// clicks.

import AppKit

final class Board: NSObject {
    static let foldWidth: CGFloat = 1180

    enum Front: Equatable {
        case tab
        case session(String)
        case project(String)
        case page(String, String)
        case start
        /// A project's brief, beside the session (or project) it was opened from.
        case brief(String, String)
    }

    let ws: Workspace
    /// A pane Move here or Continue started that this window had no tab for yet (showStarted).
    private var awaitTab: (pane: String, from: Front, until: Date, olds: [String])?
    /// Panes it uses' Hand it over buttons by pane, for the self-test.
    var usesButtons: [String: RButton] = [:]
    let hub: HubClient
    let root: RootView
    let sidebar = SidebarView()
    let panel = PanelView()
    let outside = OutsideView()
    let projectPage = ProjectPageView()
    let placeholder = PlaceholderView()
    let start = StartView()
    let brief = BriefPage()
    let gallery = GalleryPage()
    let plan = PlanPage()
    let idea = IdeaPage()
    let alerts = AlertsPage()
    /// Decisions (the sidebar's fixed row "decisions").
    let decisions = DecisionsPage()
    private var decTimer: Timer?
    /// The sidebar's pages from page files (Objectives, Plans, Ideas, Rules, Ship and added ones).
    let files = FilePage()
    /// The same pages under the Desk's sidebar (docs/NAVIGATION.md): Ideas, Rules, Ship and the ones Pages lists.
    let deskFiles = FilePage()
    /// Learn Ravenry (the foot's ?, Help), Machines (the foot's server mark) and the phone card (the foot's phone).
    let learn = LearnPage()
    let machines = MachinesPage()
    let phoneCard = PhoneCard()
    /// The command palette over the window (Palette.swift, NAV-011).
    let palette = PaletteView()
    /// The Desk over the whole window (Desk.swift, DeskBoard.swift): the pieces of work.
    let desk = DeskView()
    /// The Desk is in front (the board is under it, as it was).
    var deskShown = false
    /// The Desk frames what it opened (docs/NAVIGATION.md, Routes from the Desk): its top bar and sidebar stay, the board's
    /// tabs and pages show in its main area; the board's own sidebar and panel are not shown.
    var deskFrame = false
    /// The piece of work whose panes Trace opened ("Back to the work").
    var traceWork: String?
    /// New work's sheet over the Desk (NewWork.swift).
    var newWorkSheet: NewWorkSheet?
    /// The grants on each pane (pane.grants) and when they were asked (Lent.swift).
    var grants: [String: [[String: Any]]] = [:]
    var grantsAsked: [String: Date] = [:]
    /// What the person did about a lease or a grant, for the self-test.
    var leaseActs: [String] = []
    /// A worktree session's review in the middle beside the panel ("review:<session key>"),
    /// the grid of who changed what ("files:<project>"), and what the panel shows of both.
    let review = ReviewView()
    let filesGrid = FilesGridPage()
    lazy var worktrees = WorktreeCards(hub: hub)
    /// A pick side by side, in the middle beside the panel (key "pick:<checkpoint id>").
    let picker = PickerView()
    /// Sessions: memory, Close the idle ones, Reopen (SessionsPage.swift).
    let sessionsPage = SessionsPage()
    /// New project: its folder, its brief and a first session (NewProjectPage.swift).
    let newProject = NewProjectPage()
    let notifier: Notifier
    /// The project of the session the person last had open (a page's Ask Claude to fix).
    private(set) var lastProject: String?
    /// Every view the middle shows instead of a tab's terminal.
    private var middles: [NSView] { [outside, projectPage, placeholder, start, brief, gallery, plan, idea, alerts, files, decisions, learn, machines, picker, review, filesGrid, sessionsPage, newProject] }
    /// Something the middle showed, and how to show it again as it was.
    private struct Step {
        let front: Front
        var again: () -> Void
    }
    /// Where Close, Esc and a page's "‹ Plans" link go back to, the last on
    /// top (the Electron app's backFrom, more than one level deep). Empty:
    /// the terminal. Coming to the terminal empties it.
    private var backStack: [Step] = []
    /// What the middle shows now (nil: a tab's terminal).
    private var here: Step?
    /// Going back or up: the step shown again is not pushed.
    private var goingBack = false
    private let toastView = ToastView()
    /// The window is closed: the board does nothing more.
    private(set) var closed = false
    private var monitors: [Any] = []
    /// One Settings window and one notifier for every window of the app.
    private static var sharedSettings: SettingsWindow?
    private static var sharedNotifier: Notifier?
    /// The board of the window the person used last (a notification's click opens there).
    static weak var lastFront: Board?
    private(set) var front: Front = .tab
    private(set) var pinned: [String] = []
    private(set) var sideWidth: CGFloat = SidebarView.defaultWidth
    private(set) var sideHidden = false
    /// Folded by the person on a wide window (panelPref 'closed').
    private(set) var panelClosed = false
    /// Over the terminal on a narrow window.
    private(set) var overlay = false
    private var inputs: [String: [[String: Any]]] = [:]
    private var inputsAsked: [String: Date] = [:]
    private var setup: [String: SetupLines] = [:]
    private var setupAt = Date.distantPast
    private var lastOpen = Set<String>()
    private var lastYou = Set<String>()
    private var timer: Timer?
    let keep: Bool
    /// Where the sidebar's width, its fold and Idle's are kept: the person's defaults;
    /// off every screen only a test's data folder (RAVENRY_DESKTOP_DATA),
    /// so a relaunch check reads them back (NAV-007), else nowhere.
    lazy var prefs: UserDefaults? = keep ? .standard : Board.testPrefs
    /// One for every window of the app (each window's board reads what another wrote).
    private static let testPrefs: UserDefaults? = ProcessInfo.processInfo.environment["RAVENRY_DESKTOP_DATA"]
        .flatMap { $0.isEmpty ? nil : UserDefaults(suiteName: ($0 as NSString).appendingPathComponent("board")) }
    /// The machines a toast already said were older or would not talk (MACH-008).
    lazy var machinesSaid = MachinesSaid(offscreen: !keep)
    /// Every open and its outcome, for the self-test: "session k: its tab".
    private(set) var log: [String] = []

    init(ws: Workspace, hub: HubClient, keep: Bool, sidebarOn: Bool) {
        self.ws = ws
        self.hub = hub
        self.root = ws.root
        self.keep = keep
        let firstBoard = Board.sharedNotifier == nil
        let nt = Board.sharedNotifier ?? Notifier(standIn: !keep)
        Board.sharedNotifier = nt
        notifier = nt
        super.init()
        Board.lastFront = self
        if let d = prefs {
            if let w = d.object(forKey: "sidebarWidth") as? Double { sideWidth = min(SidebarView.maxWidth, max(SidebarView.minWidth, CGFloat(w))) }
            sideHidden = d.bool(forKey: "sidebarHidden")
            sidebar.idleOpen = d.bool(forKey: "sidebarIdleOpen")
        }
        // Measuring the terminal (the bench, its self-test): the sidebar and the panel start folded.
        if !sidebarOn { sideHidden = true; panelClosed = true }
        pinned = ws.saved.pinned
        ws.pinned = pinned
        // The pinned sessions come back as tabs (their panes' once the board names them).
        sessionTabs = pinned
        root.sidebar = sidebar
        root.panel = panel
        root.panelModeFor = { [weak self] w in self?.panelMode(width: w) ?? .hidden }
        root.addSubview(sidebar)
        root.addSubview(panel)
        root.sideWidth = sideHidden ? 0 : sideWidth
        ws.window.backgroundColor = Design.color("win")
        for v in [outside, projectPage, placeholder, start] as [MiddleView] { v.isHidden = true }
        outside.hub = hub; projectPage.hub = hub; start.hub = hub
        brief.isHidden = true
        brief.hub = hub
        brief.onClose = { [weak self] in self?.back() }
        gallery.isHidden = true
        gallery.hub = hub
        gallery.toast = toaster(gallery)
        deskFiles.isHidden = true
        deskFiles.hub = hub
        deskFiles.toast = { [weak self] m in self?.toast(m) }
        deskFiles.onClose = { [weak self] in self?.desk.show(project: nil) }
        for f in [plan, idea, alerts, files, decisions, learn, machines, sessionsPage, newProject] as [FormPage] {
            f.isHidden = true
            f.hub = hub
            f.toast = toaster(f)
            f.onClose = { [weak self] in self?.back() }
        }
        alerts.pairPhone = { [weak self] in self?.openPhone() }
        learn.tryIt = { [weak self] c in self?.tryIt(c) }
        machines.copy = { Outside.copy($0) }
        machines.onList = { [weak self] in self?.render() }
        ws.onLook = { [weak self] in self?.render() }
        phoneCard.hub = hub
        phoneCard.anchorOf = { [weak self] in self?.sidebar.footButtons["side.phone"] }
        phoneCard.toast = { [weak self] s in self?.toast(s) }
        phoneCard.onClose = { [weak self] in self?.render() }
        files.host = FilePage.Host(
            rows: { [weak self] in self?.hub.state?.pages ?? [] },
            pickSession: { [weak self] k in self?.pickSession(k, why: "page") },
            pickProject: { [weak self] name in
                guard let self, let st = self.hub.state else { return false }
                let n = name.lowercased()
                guard let p = st.projects.first(where: { $0.id.lowercased() == n || $0.name.lowercased() == n }) else { return false }
                self.pickProject(p.id)
                return true
            },
            openPage: { [weak self] k in
                guard let self else { return }
                self.openPage(k, self.hub.state?.pages.first { $0.key == k }?.label ?? k)
            },
            openPlan: { [weak self] pid, title in self?.openPlan(pid, title: title) },
            openIdea: { [weak self] id in self?.openIdea(id) },
            openBrief: { [weak self] pid, at in self?.openBrief(pid); self?.brief.focus(at) },
            lastProject: { [weak self] in self?.lastProject },
            toast: { [weak self] s, a in
                guard let self else { return }
                // Said by the page after the person left it: kept for it.
                if a == nil, self.root.middle !== self.files { self.keep(s, for: self.files); return }
                self.toast(s, action: a)
            })
        // The Desk's page view: what it opens that is not a page under the sidebar leaves the Desk, with Back to the Desk.
        deskFiles.host = FilePage.Host(
            rows: { [weak self] in self?.hub.state?.pages ?? [] },
            pickSession: { [weak self] k in self?.fromDesk { $0.pickSession(k, why: "page") } },
            pickProject: { [weak self] name in
                guard let self, let st = self.hub.state else { return false }
                let n = name.lowercased()
                guard let p = st.projects.first(where: { $0.id.lowercased() == n || $0.name.lowercased() == n }) else { return false }
                self.desk.show(project: p.id)
                return true
            },
            openPage: { [weak self] k in
                guard let self else { return }
                if self.hub.state?.pages.contains(where: { $0.key == k }) == true { self.desk.showPage(k); return }
                self.fromDesk { $0.openPage(k, k) }
            },
            openPlan: { [weak self] pid, title in self?.fromDesk { $0.openPlan(pid, title: title) } },
            openIdea: { [weak self] id in self?.fromDesk { $0.openIdea(id) } },
            openBrief: { [weak self] pid, at in self?.fromDesk { $0.openBrief(pid); $0.brief.focus(at) } },
            lastProject: { [weak self] in self?.lastProject },
            toast: { [weak self] s, a in self?.toast(s, action: a) })
        // Mac notifications the hub sends this app (Notifier.swift): posted, and macOS's answer sent back.
        hub.onNotify = { [weak self] j in
            guard let self, let q = Notifier.request(j) else { return }
            self.notifier.post(q) { r in
                self.log.append("notify \(q.title): \(r["ok"] as? Bool == true ? "shown" : "not shown")")
                self.hub.post("/api/alerts/desktop/result", r) { _, _ in }
            }
        }
        // One notifier for the app: its click opens in the window used last.
        if firstBoard {
            notifier.onOpen = { q in
                guard let b = Board.lastFront, let pid = q.projectId else { return }
                if let sf = q.surfaceId, b.hub.state?.find("\(pid)/\(sf)") != nil { b.pickSession("\(pid)/\(sf)", why: "notification") } else if b.hub.state?.project(pid) != nil { b.pickProject(pid) }
                b.ws.window.makeKeyAndOrderFront(nil)
            }
        }
        // The session names that are links changed: the labels that show them drawn again (the brief and documents redraw themselves).
        NotificationCenter.default.addObserver(forName: SessionLinks.changed, object: nil, queue: .main) { [weak self] _ in
            guard let self, !self.closed else { return }
            self.render(force: true)
        }
        // Settings changed something it shows (the skill, the hooks, the hand-off, the assistant):
        // the panel's "This session" and the rest read it again now, not after Settings closes.
        NotificationCenter.default.addObserver(forName: SettingsWindow.changed, object: nil, queue: .main) { [weak self] n in
            guard let self, !self.closed else { return }
            self.settingsChanged(n.object as? String ?? "")
        }
        // In front: the hub sends the next Mac notification here, not to another app beside it.
        NotificationCenter.default.addObserver(forName: NSWindow.didBecomeKeyNotification, object: ws.window, queue: .main) { [weak self] _ in
            guard let self, !self.closed else { return }
            Board.lastFront = self
            self.reportFocus()
        }
        // The idea's "‹ Ideas": up to the Ideas page, as it was when it was opened from there.
        idea.openIdeas = { [weak self] in
            guard let self else { return }
            if let p = self.hub.state?.pages.first(where: { $0.icon == "idea" }) { self.up(toPage: p.key, p.label) } else { self.back() }
        }
        plan.openBrief = { [weak self] pid in self?.openBrief(pid) }
        // The ledger: the sidebar's count read every 3 s (as the Electron app
        // reads it), and an agent's save said at once with Undo and Show.
        decisions.changed = { [weak self] in self?.readDecisions() }
        hub.onDecision = { [weak self] j in self?.onDecision(j) }
        decTimer = Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { [weak self] _ in self?.readDecisions() }
        readDecisions()
        plan.openPlan = { [weak self] pid in self?.openPlan(pid, title: nil) }
        // Writing from the native app (the hub's browser board's): a changed plan, a brief written, a note, a project from an idea.
        plan.openNewPlan = { [weak self] pid in self?.openNewPlan(pid) }
        newProject.onBrief = { [weak self] pid in self?.back(); self?.openBrief(pid) }
        brief.toast = toaster(brief)
        idea.promote = { [weak self] id, name, pitch in self?.openPromote(id, name: name, pitch: pitch) }
        projectPage.onWriteBrief = { [weak self] p in self?.openWriteBrief(p.id) }
        plan.showSession = { [weak self] pid in
            guard let self, let p = self.hub.state?.project(pid), let s = p.mainSession else { return false }
            self.pickSession("\(p.id)/\(s.surfaceId)", why: "plan")
            return true
        }
        wire()
        // The switch from the npm board: the centre, the quiet bar (NpmSwitch.swift).
        followNpm()
        hub.onState = { [weak self] st in self?.onState(st) }
        hub.onStatus = { [weak self] up in
            guard let self else { return }
            // The hub gone: its count is not known any more (DockBadge.swift).
            if !up { DockBadge.drop(self.hub) }
            self.render()
        }
        // Back in front: a folder macOS has not answered for is asked about now (AccessAsk.swift).
        NotificationCenter.default.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.askForFolders(self?.hub.state) }
        ws.onFront = { [weak self] in
            guard let self else { return }
            // A tab came to the front (a click on the strip, a shortcut): the middle is its terminal.
            if case .tab = self.front {} else if !self.showingMiddle { self.front = .tab }
            // After the switch has drawn: the sidebar and the panel follow.
            self.renderSoon()
        }
        let prevSelect = ws.bar.onSelect
        let prevClose = ws.bar.onClose
        let prevNew = ws.bar.onNew
        // The strip's +: a new shell, in front even when a view was (the view's tab is the strip's last).
        ws.bar.onNew = { [weak self] in
            guard let self else { return }
            self.tabCommand("new shell (+)") { _ in prevNew?() }
        }
        ws.bar.onClose = { [weak self] id in
            guard let self else { return }
            if id.hasPrefix("view:") { self.closeViewTab(id); return }
            prevClose?(id)
        }
        // Under a page or the Desk no terminal takes the keyboard on its own (a tab shown, a pane ended or made).
        ws.covered = { [weak self] in self.map { $0.root.middle != nil || $0.deskShown } ?? false }
        ws.bar.onSelect = { [weak self] id in
            guard let self else { return }
            if id.hasPrefix("view:") { self.selectViewTab(id); return }
            self.front = .tab
            self.hideMiddle()
            if let t = self.ws.tabs.first(where: { $0.id == id }) { self.ws.showAgain(t) } else { prevSelect?(id) }
            self.render()
            self.personPicked("tab")
        }
        timer = Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { [weak self] _ in self?.render() }
        wireDesk()
        watchKeysAndPresses()
        hub.start()
        render()
    }

    /// The window closed: its timers, its hub stream and its key watch stop.
    func close() {
        guard !closed else { return }
        closed = true
        timer?.invalidate(); decTimer?.invalidate()
        for m in monitors { NSEvent.removeMonitor(m) }
        monitors = []
        toastView.clear()
        if phoneCard.isOpen { phoneCard.close() }
        outside.stop()
        hub.stop()
        DockBadge.drop(hub)
        if Board.lastFront === self { Board.lastFront = nil }
    }

    private var showingMiddle = false

    private func wire() {
        // The sidebar is the top level: what it opens sits over the terminal,
        // its Close back to the terminal; a page opened from a page goes back to it.
        sidebar.onSession = { [weak self] k in self?.topLevel { $0.pickSession(k, why: "click") } }
        sidebar.onProject = { [weak self] id in self?.topLevel { $0.pickProject(id) } }
        sidebar.onPin = { [weak self] k in self?.togglePin(k) }
        sidebar.onNew = { [weak self] in self?.topLevel { $0.openStart(nil) } }
        sidebar.onNav = { [weak self] key, name in self?.note("row click \(key): \(name)"); self?.topLevel { $0.openPage(key, name) } }
        // A shell gone, one that could not open (TERM-070): a toast.
        ws.say = { [weak self] s in self?.toast(s) }
        sidebar.onResize = { [weak self] w in
            guard let self else { return }
            self.sideWidth = w
            self.root.sideWidth = w
            self.prefs?.set(Double(w), forKey: "sidebarWidth")
            let narrow = self.sidebar.narrowChips
            self.root.place()
            // Across about 250 pt the rows' chips change words (the model's family alone): drawn again at once.
            self.sidebar.layoutSubtreeIfNeeded()
            if self.sidebar.narrowChips != narrow { self.render() }
        }
        // Idle folded or opened: kept beside the width, the list drawn again.
        sidebar.onIdleFold = { [weak self] open in
            guard let self else { return }
            self.prefs?.set(open, forKey: "sidebarIdleOpen")
            self.render()
        }
        panel.host = PanelView.Host(
            hub: hub,
            pinned: { [weak self] k in self?.pinned.contains(k) ?? false },
            togglePin: { [weak self] k in self?.togglePin(k) },
            hide: { [weak self] in self?.togglePanel() },
            openPicture: { [weak self] p, pic in self?.openPicture(p, pic) },
            openPage: { [weak self] k, n in self?.openPage(k, n) },
            inputs: { [weak self] pane in self?.inputsOf(pane) },
            setup: { [weak self] a in self?.setupOf(a) },
            toast: { [weak self] s in self?.toast(s) },
            answered: { [weak self] in
                guard let self else { return }
                self.markUsed("needs")
                // Answered on a narrow window: back to the terminal. A page's run stays over the page to say how it ended (PANEL-024).
                if self.overlay, self.panel.loose == nil { self.overlay = false }
                self.render(force: true)
            })
        panel.host?.paneName = { [weak self] id in self.flatMap { $0.ws.paneInfo(id) != nil ? $0.ws.label(id).name : nil } }
        panel.host?.openPicker = { [weak self] id, n in self?.openPicker(id, at: n) }
        panel.host?.redraw = { [weak self] in self?.render(force: true) }
        panel.host?.whoCanType = { [weak self] pane in self?.whoCanType(pane) ?? [] }
        panel.host?.revoke = { [weak self] pane, g in self?.revokeGrant(pane, g) }
        panel.host?.opened = { [weak self] pane in self?.openedLine(pane) }
        panel.host?.report = { [weak self] pane in self?.ws.paneInfo(pane)?.report }
        panel.host?.ownerOf = { [weak self] pane in
            guard let self, let c = self.ws.paneInfo(pane)?.creator, c["kind"] as? String == "agent" else { return nil }
            return self.sourceOf(c).who
        }
        ws.onLease = { [weak self] _ in self?.render(force: true) }
        ws.whoOf = { [weak self] src in self?.sourceOf(src).who }
        worktrees.rerender = { [weak self] in
            guard let self else { return }
            self.render(force: true)
            if case .page(let k, let n) = self.front, k.hasPrefix("files:") { self.filesGrid.redraw(name: n) }
        }
        worktrees.toast = { [weak self] s in self?.toast(s) }
        worktrees.openReview = { [weak self] k in self?.openReview(k) }
        worktrees.openGrid = { [weak self] pid in self?.openFilesGrid(pid) }
        panel.host?.extras = { [weak self] p, s, card, sec in
            guard let self else { return [] }
            var out = self.worktrees.views(p, s, card: card, sec: sec)
            // The panes its agent uses, when it runs in this window's daemon.
            if let pane = s.pane, self.ws.paneInfo(pane) != nil, let v = self.panesItUsesSection(pane, sec: sec) { out.append(v) }
            return out
        }
        review.hub = hub
        review.cards = worktrees
        review.toast = toaster(review)
        review.back = { [weak self] in self?.back() }
        filesGrid.hub = hub
        filesGrid.cards = worktrees
        filesGrid.onClose = { [weak self] in self?.back() }
        // A tab's dot: its session's state (amber while it waits on you, a checkpoint open in its pane too); its lease's holder.
        ws.marksOf = { [weak self] pane in
            guard let self else { return (nil, nil) }
            // What the agent in it reported (agent.report), then its session on the board, then a question open in it.
            let rs = self.ws.paneInfo(pane)?.agentState
            var group: String? = rs == "needs_you" ? "you" : rs == "working" ? "work" : nil
            if let st = self.hub.state {
                // A plain program done or failed (SESS-056): its row says so, its tab has no dot.
                for p in st.projects where p.machine == nil { for s in p.sessions where s.pane == pane && s.machine == nil { group = s.program.map { $0.ended || s.group == "idle" } ?? false ? nil : s.group } }
            }
            // A question open in it, from the board or this window's daemons (the board down too).
            if self.hub.checkpoint(pane: pane) != nil { group = "you" }
            let l = self.leaseOf(pane).map { self.sourceOf($0["holder"] as? [String: Any]) }
            return (group, l)
        }
        picker.hub = hub
        picker.onClose = { [weak self] in self?.back() }
        picker.answer = { [weak self] id, reply, done in
            self?.markUsed("needs")
            // Through the daemon that holds it, else the hub (HubClient.answerCheckpoint).
            self?.hub.answerCheckpoint(id, reply) { ok, error in
                done(ok, error)
                self?.render(force: true)
            }
        }
        picker.whereOf = { [weak self] cp in
            guard let st = self?.hub.state, let p = st.project(cp["projectId"] as? String ?? ""), let s = p.sessions.first(where: { $0.surfaceId == cp["surfaceId"] as? String }) else { return nil }
            return [s.topic, p.name].compactMap { $0 }.joined(separator: ", ")
        }
        panel.onMove = { [weak self] p, s, keep in self?.move(p, s, keep: keep) }
        panel.onMoveNewer = { [weak self] p, s in self?.move(p, s, keep: "ravenry", now: true) }
        panel.host?.olderDaemon = { [weak self] pane in
            guard let self, self.ws.paneInfo(pane) != nil, let d = self.ws.daemon(of: pane), !d.draining.isEmpty else { return nil }
            return d.version
        }
        panel.host?.moving = { [weak self] sid in self?.outside.moving.contains(sid) ?? false }
        outside.onOpen = { [weak self] p, s in
            self?.hub.post("/api/open", ["projectId": p.id, "surfaceId": s.surfaceId]) { code, j in if code != 200 { self?.toast(j["error"] as? String ?? "\(code)") } }
        }
        outside.onMove = { [weak self] p, s in self?.move(p, s, keep: "ravenry") }
        outside.makeTerm = { [weak self] in self?.machineTermView() }
        projectPage.onContinue = { [weak self] p, l in self?.continueLast(p, l) }
        projectPage.onMoveLast = { [weak self] p, l in self?.moveLast(p, l) }
        projectPage.onNewHere = { [weak self] p in self?.openStart(p.folder) }
        projectPage.onBrief = { [weak self] p in self?.openPage("brief:\(p.id)", t("panel.brief")) }
        projectPage.onShowSession = { [weak self] k in self?.pickSession(k, why: "project page") }
        start.onStarted = { [weak self] key, pane in
            guard let self else { return }
            if let p = pane, let tb = self.ws.tab(showing: p) { self.front = .tab; self.hideMiddle(); self.ws.showAgain(tb); self.render(); return }
            if let k = key { self.pickSession(k, why: "start") } else { self.render() }
        }
        start.onShell = { [weak self] folder in
            guard let self else { return }
            self.front = .tab; self.hideMiddle()
            self.ws.newTab(in: folder)
            self.render()
        }
        // The board down: Start runs the assistant in a pane of this window, in front.
        start.onRun = { [weak self] folder, program in
            guard let self else { return }
            self.front = .tab; self.hideMiddle()
            self.ws.newTab(in: folder, program: program)
            self.render()
        }
        // Cancel: back where Start was opened from (a project's page), else the terminal.
        start.onCancel = { [weak self] in self?.back() }
        start.grid = { [weak self] in
            guard let v = self?.ws.focusedView else { return (100, 30) }
            return (v.screen.cols, v.screen.rows)
        }
        // The card after a restart (SESS-053): the person's clicks go to the hub, which resumes them one at a time.
        start.restartCard.onResume = { [weak self] sid in self?.restartResume(sid) }
        start.restartCard.onDismiss = { [weak self] in self?.restartDismiss() }
        start.restartCard.onShow = { [weak self] r in self?.restartShow(r) }
        gallery.onClose = { [weak self] in self?.back() }
        // Group A's sidebar, panel and page hooks, once the panel's host is set.
        wireSessions()
        // The panel's checkpoints from the daemons, New project (NewProjectPage.swift).
        wirePanel()
    }

    // MARK: resume after a restart (SESS-053, RestartCard.swift)

    /// The card this window opened Start for, the panes it gave a tab, the
    /// cards whose toast it said, and the first session back (in front when all are).
    private var restartShown: String?
    private(set) var restartTabs: [String] = []
    private var restartSaid: Set<String> = []
    /// The card's sessions (their ids) while it is on screen, and in the state it goes: no "needs you" toast for them.
    private var restartQuiet: Set<String> = []

    /// The hub's card as each state comes: first seen, Start in the middle
    /// with the card at its top; each session back, its tab (the front left
    /// alone); all back, the first one's tab in front and the toast, once.
    private func restartFollow(_ st: HubState) {
        let c = st.raw["restart"] as? [String: Any]
        let wasOn = start.restartOn
        start.restart = c
        restartQuiet = wasOn || start.restartOn ? Set((c?["rows"] as? [[String: Any]] ?? []).compactMap { $0["sessionId"] as? String }) : []
        guard let c, let id = c["id"] as? String else { return }
        let phase = c["phase"] as? String ?? "offer"
        let rows = c["rows"] as? [[String: Any]] ?? []
        if phase != "done", restartShown != id {
            restartShown = id
            log.append("restart \(id): the card, \(rows.count) session(s)")
            openStart(nil)
        }
        for r in rows where r["state"] as? String == "back" {
            guard let pane = r["pane"] as? String, !restartTabs.contains(pane) else { continue }
            guard ws.tab(showing: pane) != nil else { continue }
            restartTabs.append(pane)
            ws.refresh(); ws.save()
            log.append("restart: \(r["project"] as? String ?? "?") back in pane \(pane), its tab \(ws.tabs.count)")
        }
        if phase == "done", !restartSaid.contains(id) {
            restartSaid.insert(id)
            let first = rows.compactMap { $0["pane"] as? String }.first { restartTabs.contains($0) }
            if front == .start, let p = first, let tb = ws.tab(showing: p) { front = .tab; hideMiddle(); ws.showAgain(tb) }
            if let m = c["toast"] as? String { toast(m, icon: "check-c") }
            log.append("restart \(id): all back")
            render()
        }
    }

    func restartResume(_ sid: String?) {
        let g = start.grid()
        var body: [String: Any] = ["cols": g.cols, "rows": g.rows]
        if let s = sid { body["sessionId"] = s }
        log.append("restart: resume \(sid ?? "all")")
        hub.post("/api/restart/resume", body) { [weak self] code, j in
            guard let self else { return }
            self.log.append("restart: resume \(sid ?? "all"): \(code)")
            if code != 200 { self.toast(j["error"] as? String ?? t("restart.failed")) }
        }
    }

    func restartDismiss() {
        log.append("restart: dismiss")
        hub.post("/api/restart/dismiss", [:]) { [weak self] code, j in
            guard let self else { return }
            self.log.append("restart: dismiss: \(code)")
            if code != 200 { self.toast(j["error"] as? String ?? "") }
        }
    }

    /// Show: that session's tab in front.
    func restartShow(_ r: [String: Any]) {
        guard let pane = r["pane"] as? String, let tb = ws.tab(showing: pane) else { return }
        log.append("restart: show \(r["project"] as? String ?? "?")")
        front = .tab; hideMiddle(); ws.showAgain(tb); render()
    }

    // MARK: what is in front

    /// The session in front's key, a project's ("project:<id>"), a shell
    /// tab's ("tab:<id>"), else nil: the sidebar's highlight and the panel follow it.
    var frontKey: String? {
        switch front {
        case .session(let k): return k
        case .project(let id): return "project:\(id)"
        case .brief(_, let k): return k
        case .page(let k, _) where k.hasPrefix("review:"): return String(k.dropFirst(7))
        case .page(let k, _) where k.hasPrefix("pick:"):
            // A pick side by side: the panel stays on the session that asked.
            guard let st = hub.state, let cp = st.checkpoints.first(where: { $0["id"] as? String == String(k.dropFirst(5)) }),
                  let p = st.project(cp["projectId"] as? String ?? ""), let s = p.sessions.first(where: { $0.surfaceId == cp["surfaceId"] as? String }) else { return nil }
            return "\(p.id)/\(s.surfaceId)"
        case .tab:
            guard let t = ws.active else { return nil }
            let pane = t.focusedPane
            if let st = hub.state { for p in st.projects { for s in p.sessions where s.pane == pane { return "\(p.id)/\(s.surfaceId)" } } }
            return "tab:\(t.id)"
        default: return nil
        }
    }

    private func onState(_ st: HubState) {
        // The window's first state, taken before anything below writes to the log (the restart
        // card's line made the first state look like a later one, and every Needs you toasted).
        let first = lastOpen.isEmpty && lastYou.isEmpty && log.isEmpty
        SessionLinks.shared.stateArrived(st, hub: hub, board: self)
        // The Dock icon's badge: the hub's Needs you count, as it came (ALERT-018).
        DockBadge.set(st.counts["you"], from: hub)
        if !pinsPlaced {
            pinsPlaced = true
            for k in pinned where st.find(k) != nil { pinTab(k) }
        }
        // A session tab whose key changed while its session id stayed (added to a project, handed over
        // in its pane): its tab and its pin follow it under the new key, never a second tab (SESS-048).
        var moved: [(String, String)] = []
        for (k, sid) in keySids where st.find(k) == nil {
            if let p = st.projects.first(where: { $0.sessions.contains { $0.sessionId == sid } }), let s = p.sessions.first(where: { $0.sessionId == sid }) { moved.append((k, "\(p.id)/\(s.surfaceId)")) }
        }
        for (o, n) in moved where pinned.contains(o) || sessionTabs.contains(o) {
            if let i = pinned.firstIndex(of: o) { if pinned.contains(n) { pinned.remove(at: i) } else { pinned[i] = n } }
            if let i = sessionTabs.firstIndex(of: o) { if sessionTabs.contains(n) { sessionTabs.remove(at: i) } else { sessionTabs[i] = n } }
            ws.pinned = pinned
            ws.save()
            log.append("session \(o): its tab follows it to \(n)")
        }
        keySids = Dictionary(st.projects.flatMap { p in p.sessions.compactMap { s in s.sessionId.map { ("\(p.id)/\(s.surfaceId)", $0) } } }, uniquingKeysWith: { a, _ in a })
        // A session read only in the middle (cmux, iTerm2, Rex) that was in front at the last quit
        // comes back in front, as the Electron app's `selected` (TERM-069); a tab's comes back with its tab.
        if !frontRestored {
            frontRestored = true
            openOn(st)
        }
        // A session in front that handed off: its fresh session in front instead, before the arrivals below.
        followHandOffs(st)
        // Sessions that ran before a restart: the card, their tabs as they come back (SESS-053).
        restartFollow(st)
        // A checkpoint or a session that came to need you: the panel opens
        // on it when it is in front, else a toast says so, with Show.
        let open = Set(st.checkpoints.filter { ["open", "running"].contains($0["state"] as? String ?? "") }.compactMap { $0["id"] as? String })
        let you = Set(st.sections.filter { $0.group == "you" }.flatMap { $0.projects.flatMap { $0.rows.map { $0.key } } })
        let newCps = open.subtracting(lastOpen)
        let newYou = you.subtracting(lastYou)
        if you != lastYou || open != lastOpen { log.append("state you: \(you.sorted().joined(separator: ","))") }
        lastOpen = open; lastYou = you
        // A question's toast stays until it is answered (SESS-019): it goes once its session needs
        // the person no more, or its tab's pane holds no open checkpoint.
        let openPanes = Set(st.checkpoints.filter { ["open", "running"].contains($0["state"] as? String ?? "") }.compactMap { $0["pane"] as? String })
        for i in toastView.items where i.key.hasPrefix("needs:") {
            let k = String(i.key.dropFirst(6))
            if k.hasPrefix("tab:") {
                let tb = ws.tabs.first { $0.id == String(k.dropFirst(4)) }
                if tb == nil || !openPanes.contains(where: { tb?.has($0) == true }) { toastView.drop(i) }
            } else if !you.contains(k) { toastView.drop(i) }
        }
        if !newYou.isEmpty || !newCps.isEmpty { log.append("state: new \((newCps.sorted() + newYou.sorted()).joined(separator: ","))\(first ? " (first)" : "")") }
        if !first {
            var arrived: [String] = []
            var unheld: [String: Any]?
            for id in newCps {
                if let cp = st.checkpoints.first(where: { $0["id"] as? String == id }),
                   let k = st.projects.lazy.compactMap({ p in p.sessions.first(where: { st.checkpoint(of: p, $0)?["id"] as? String == id }).map { "\(p.id)/\($0.surfaceId)" } }).first {
                    _ = cp
                    arrived.append(k)
                } else if let cp = st.checkpoints.first(where: { $0["id"] as? String == id }) { unheld = cp }
            }
            arrived += newYou.sorted()
            // A session of the restart card, while the card is on screen: the card says it (SESS-053).
            arrived = arrived.filter { k in
                guard let sid = keySids[k], restartQuiet.contains(sid) else { return true }
                log.append("arrived \(k): on the restart card, no toast")
                return false
            }
            if let k = arrived.last { arrive(k, st) }
            // One no session holds: its shell tab, else on its own (cpArrived).
            if let c = unheld { cpArrived(c) }
        }
        render()
    }

    // MARK: where a hand-off lands (2026-11-18: "after a handoff the old session stays focused")

    /// Hand-offs this window has dealt with, by the old session's id and the fresh one's tab: followed, or found
    /// finished at the window's first state (one from before this window never moves it).
    private var handOffsSeen: Set<String> = []
    private var handOffsSeeded = false

    /// A session's fresh session after its hand-off, once the board lists it
    /// (hub/docs/HANDOFF.md, Where the hand-off lands): by its session id,
    /// else by the tab the hub started it in.
    static func freshOf(_ s: HubSession, in st: HubState) -> (project: HubProject, session: HubSession)? {
        guard ["written", "resumed"].contains(s.handoff?["state"] as? String ?? "") else { return nil }
        let sid = s.raw["freshSession"] as? String, surface = s.raw["freshSurface"] as? String
        guard sid != nil || surface != nil else { return nil }
        for p in st.projects { for x in p.sessions where x !== s && x.sessionId != s.sessionId {
            if let sid, x.sessionId == sid { return (p, x) }
            if let surface, x.surfaceId.caseInsensitiveCompare(surface) == .orderedSame { return (p, x) }
        } }
        return nil
    }

    /// A session that handed off, whose fresh session the board lists now:
    /// the fresh session's tab opens right after the old one's when this
    /// window has that (as the hub opens it next to the old one), and when
    /// the old session is what the window shows (its tab or its view in
    /// front) the window moves to the fresh one: its tab in front, its row
    /// and its panel. A window showing anything else (another session,
    /// another project, a shell, a page) keeps it: a hand-off never takes
    /// the front from what the person is on. Once a hand-off: the old
    /// session picked again afterwards stays in front.
    private func followHandOffs(_ st: HubState) {
        let seeding = !handOffsSeeded
        handOffsSeeded = true
        for p in st.projects { for s in p.sessions {
            guard let sid = s.sessionId, let f = Board.freshOf(s, in: st), handOffsSeen.insert("\(sid) \(f.session.surfaceId)").inserted else { continue }
            if seeding { continue }
            let oldKey = "\(p.id)/\(s.surfaceId)", newKey = "\(f.project.id)/\(f.session.surfaceId)"
            let mine = { (q: HubProject, x: HubSession) in x.machine == nil && q.machine == nil ? x.pane : nil }
            let oldTab = mine(p, s).flatMap { pane in ws.tabs.first { $0.has(pane) } }
            var beside: Tab? = nil
            if let oldTab, let pane = mine(f.project, f.session) { beside = ws.tab(showing: pane, after: oldTab) }
            if frontKey == oldKey {
                note("hand-off \(oldKey): its fresh session \(newKey) in front\(beside.map { b in ", tab \((ws.tabs.firstIndex { $0 === b } ?? -1) + 1) beside the old one" } ?? "")")
                pickSession(newKey, why: "followed")
            } else if let beside {
                note("hand-off \(oldKey): its fresh session \(newKey) in tab \((ws.tabs.firstIndex { $0 === beside } ?? -1) + 1), beside the old one; the front stays")
            } else {
                note("hand-off \(oldKey): its fresh session \(newKey) on the board; the front stays")
            }
        } }
    }

    /// A checkpoint no session holds (app.ts arrive, targetOf): the shell
    /// tab of its pane (in front, the panel shows it; else a toast with
    /// Show), else its card on its own over what is in front.
    func cpArrived(_ cp: [String: Any]) {
        guard let id = cp["id"] as? String else { return }
        if let pane = cp["pane"] as? String, cp["machine"] as? String == nil, let tb = ws.tab(showing: pane) {
            if case .tab = front, ws.active === tb {
                if !wide { overlay = true }
                log.append("arrived tab:\(tb.id): the panel opens")
                return
            }
            let w = cp["words"] as? [String: Any] ?? [:]
            let what = InlineMd.plain(((w["head"] as? String) ?? (cp["title"] as? String) ?? "").replacingOccurrences(of: "\n", with: " "))
            let said = what.isEmpty ? "." : ": " + (what.count > 70 ? String(what.prefix(69)) + "..." : what)
            log.append("arrived tab:\(tb.id): a toast")
            toast("\(ws.label(pane).name) needs you\(said)", actions: [("Show", { [weak self] in self?.showPane(pane) })], key: "needs:tab:\(tb.id)", seconds: .infinity)
            return
        }
        log.append("checkpoint \(id): no session or tab holds it, its card on its own")
        showCheckpoint(id)
    }

    private func arrive(_ key: String, _ st: HubState) {
        if frontKey == key {
            if !wide { overlay = true }
            log.append("arrived \(key): the panel opens")
            return
        }
        guard let f = st.find(key) else { return }
        let title = f.session.topic ?? f.project.name
        let w = f.session.words
        // A plain program (SESS-056): its own line, as it said it ("npm run deploy in recipe-box needs you: Waiting for the 2FA code").
        let what = f.session.program.map { ($0.message ?? "").replacingOccurrences(of: "\n", with: " ") }
            ?? InlineMd.plain(((w["question"] as? String) ?? (w["headline"] as? String) ?? (w["line"] as? String) ?? "").replacingOccurrences(of: "\n", with: " "))
        let said = what.isEmpty ? "." : ": " + (what.count > 70 ? String(what.prefix(69)) + "..." : what)
        let proj = title != f.project.name ? " in \(f.project.name)" : ""
        log.append("arrived \(key): a toast")
        toast("\(title)\(proj) needs you\(said)", actions: [("Show", { [weak self] in self?.pickSession(key, why: "notification") })], key: "needs:\(key)", seconds: .infinity)
    }

    var wide: Bool { root.bounds.width >= Board.foldWidth }

    var panelVisible: Bool { panelVisible(wide: wide, overlay: overlay) }

    private func panelVisible(wide: Bool, overlay: Bool) -> Bool {
        switch front {
        // A review sits beside its session's panel, as a tab does.
        case .page(let k, _) where k.hasPrefix("review:"): break
        case .start, .page: return overlay
        default: break
        }
        if overlay { return true }
        return wide && !panelClosed
    }

    /// The panel at a width of the window (a wide one docks it again):
    /// the root asks at each layout (RootView.place), so a window dragged
    /// across the fold width lays the middle out once a step.
    func panelMode(width: CGFloat) -> RootView.PanelMode {
        let wide = width >= Board.foldWidth
        // A loose checkpoint's card (a page's run button) lies over the page even on a wide window.
        let ov = overlay && (!wide || panel.loose != nil)
        return panelVisible(wide: wide, overlay: ov) ? (ov || !wide ? .overlay : .docked) : .hidden
    }

    func togglePanel() {
        if overlay { overlay = false } else if wide { panelClosed = panelVisible } else { overlay = true }
        log.append("panel \(panelVisible ? "shown" : "hidden")")
        render(force: true)
    }

    func toggleSidebar() {
        sideHidden.toggle()
        prefs?.set(sideHidden, forKey: "sidebarHidden")
        log.append("sidebar \(sideHidden ? "hidden" : "shown")")
        render()
    }

    /// The window was resized: a wide window docks the panel again.
    func resized() {
        let t0 = CACurrentMediaTime()
        defer { if ws.options.bench != nil { resizeMs.append((CACurrentMediaTime() - t0) * 1000) } }
        if wide && overlay { overlay = false }
        // While the person drags the window's edge only the layout follows
        // each step (RootView.place, the panel's mode with it) and the
        // toast keeps its place; the rest of the board when the panel
        // comes or goes, and once the drag ends (resizeEnded).
        if ws.window.liveResizing && root.panelMode == renderedPanelMode {
            renderAfterResize = true
            toastView.place(in: root)
            if phoneCard.isOpen { phoneCard.place() }
            return
        }
        render()
    }

    /// The person let go of the window's edge.
    func resizeEnded() {
        if renderAfterResize { renderAfterResize = false; render() }
    }
    private var renderAfterResize = false
    private var renderedPanelMode: RootView.PanelMode?
    /// What each resize cost on the main thread (the bench reads it).
    var resizeMs: [Double] = []

    // MARK: opening

    /// A line in the board's log and in app.log (HUB-008: every row click, move and quit says what it did).
    func note(_ line: String) { log.append(line); AppLog.window(line) }

    func pickSession(_ key: String, why: String) {
        if deskShown { openFramed(why: "session \(why)", session: key) }
        guard let st = hub.state, let f = st.find(key) else { note("session \(why) \(key): not on the board"); return }
        // Asked for before the window's first state (a link, an alert): where it opens.
        if !Board.quietPicks.contains(why) { openOnDone = true }
        defer { if !Board.quietPicks.contains(why) { personPicked(why) } }
        overlay = false
        lastProject = f.project.id
        // A session waiting at a checkpoint: on a narrow window the panel opens over the terminal.
        if st.checkpoint(of: f.project, f.session) != nil, !wide { overlay = true; log.append("session \(key): its question opens the panel") }
        if let pane = f.session.pane, f.session.machine == nil && f.project.machine == nil, let t = ws.tab(showing: pane) {
            front = .tab
            hideMiddle()
            ws.showAgain(t)
            note("session \(why) \(key): its tab \(t.id)")
        } else {
            enter(.session(key)) { [weak self] in self?.pickSession(key, why: "back") }
            front = .session(key)
            frontSid = f.session.sessionId
            outsideEnded = nil
            if !sessionTabs.contains(key) { sessionTabs.append(key) }
            let why2: String? = f.session.pane != nil ? "it runs in the board's ravenryd, \(f.session.machine ?? f.project.machine ?? "not this window's")" : nil
            showMiddle(outside)
            outside.show(f.project, f.session, why: why2)
            note("session \(why) \(key): its view outside Ravenry")
        }
        render()
    }

    /// A plain program done or failed that is in front (its tab, its panel): its key, project and surface.
    private var programShown: (key: String, project: String, surface: String)?
    /// Once the person leaves a done or failed program they opened (another row, tab, project or page,
    /// its tab closed), it is seen: the board lets its row go (SESS-056). Not at the click itself:
    /// the board drops a seen program at its next look, which would empty the panel it just opened.
    private func followProgramSeen(_ st: HubState?) {
        let k = frontKey
        let now: (key: String, project: String, surface: String)? = k.flatMap { k in st?.find(k).flatMap { f in f.session.program.map { $0.ended } ?? false ? (key: k, project: f.project.id, surface: f.session.surfaceId) : nil } }
        if let was = programShown, was.key != now?.key {
            note("program \(was.key): left, seen")
            hub.post("/api/program/seen", ["projectId": was.project, "surfaceId": was.surface]) { [weak self] code, j in
                if code != 200 { self?.note("program \(was.key): seen not taken (\(code) \(j["error"] as? String ?? ""))") }
            }
        }
        programShown = now
    }

    func pickProject(_ id: String, why: String = "project") {
        guard let p = hub.state?.project(id) else { return }
        if let s = p.mainSession { pickSession("\(p.id)/\(s.surfaceId)", why: why); return }
        if !Board.quietPicks.contains(why) { openOnDone = true }
        overlay = false
        enter(.project(id)) { [weak self] in self?.pickProject(id) }
        front = .project(id)
        showMiddle(projectPage)
        projectPage.show(p)
        note("project \(id): its page")
        render()
        if !Board.quietPicks.contains(why) { personPicked(why) }
    }

    // MARK: where the window opens (hub/server/openon.mjs, NAV-009)

    /// Opens the window made: not the person's pick.
    static let quietPicks: Set<String> = ["open on", "relaunch", "followed"]
    /// Decided at the window's first state, or asked for before it.
    private var openOnDone = false
    /// When the person last picked what is in front in a window of this Mac (a click, a tab, a key,
    /// an alert): this Mac's own memory of where it was, kept with the sidebar's width.
    private var frontAt: Date? {
        get { prefs?.object(forKey: "frontAt") as? Date }
        set { prefs?.set(newValue, forKey: "frontAt") }
    }

    /// The window's first state: where it opens. A window opened as at a launch (Workspace.restored)
    /// that was asked for nothing else opens on the hub's openOn, the session the person used last
    /// on any device, unless what the person picked on this Mac is newer: then as it was left
    /// (the tab in front, a session read only in the middle, TERM-069). A window with no tab to
    /// bring back opens on New session (Ink.swift); one made for a shell or a tab stays on it.
    private func openOn(_ st: HubState) {
        let asked = openOnDone
        openOnDone = true
        let lastSession = { [self] in
            if let k = prefs?.string(forKey: "frontSession"), let f = st.find(k), f.session.pane == nil, front == .tab { pickSession(k, why: "relaunch") }
        }
        guard ws.restored, !ws.restoredNone, !asked else { lastSession(); return }
        guard let o = st.openOn else { note("open on: the board says nothing, as it was left"); lastSession(); return }
        if let mine = frontAt, mine > o.at { note("open on: this Mac's own pick is newer (\(mine) after \(o.at)), as it was left (\((prefs?.string(forKey: "frontSession")).flatMap { $0.isEmpty ? nil : $0 } ?? "its tab"))"); lastSession(); return }
        if let k = o.key, st.find(k) != nil {
            if frontKey == k { note("open on \(k) (\(o.why)): in front already"); return }
            note("open on \(k) (\(o.why))")
            pickSession(k, why: "open on")
        } else if st.project(o.projectId) != nil {
            if frontKey == "project:\(o.projectId)" || frontKey?.hasPrefix("\(o.projectId)/") == true { note("open on \(o.projectId) (\(o.why)): in front already"); return }
            note("open on \(o.projectId) (\(o.why))")
            pickProject(o.projectId, why: "open on")
        }
    }

    /// The person picked what is in front here: this Mac's own memory (frontAt), and the hub's
    /// openOn when it is a project or a session (POST /api/opened), so every client opens there next.
    func personPicked(_ why: String) {
        frontAt = Date()
        guard let st = hub.state, let fk = frontKey else { return }
        var body: [String: Any] = ["device": "mac"]
        if fk.hasPrefix("project:") { body["projectId"] = String(fk.dropFirst(8)) }
        else if let f = st.find(fk) { body["projectId"] = f.project.id; body["surfaceId"] = f.session.surfaceId }
        else { return }
        let pid = body["projectId"] as? String ?? ""
        hub.postOpened(body) { [weak self] code in self?.log.append("opened \(pid) (\(why)): \(code)") }
    }

    func openStart(_ folder: String?) {
        overlay = false
        enter(.start) { [weak self] in self?.openStart(folder) }
        front = .start
        showMiddle(start)
        start.show(folder: folder)
        log.append("start")
        render()
    }

    func openPage(_ key: String, _ name: String) {
        // The sidebar's Desk row: the Desk over the window (DeskBoard.swift).
        if key == "desk" { showDesk(why: "sidebar"); return }
        // While the npm board keeps the data, what needs the app's hub points there (NpmSwitch.swift).
        if npmPoints(key) { return }
        // "brief:<project>#handoff": the brief at that section (the panel's hand-off card).
        if key.hasPrefix("brief:") {
            let parts = key.dropFirst(6).split(separator: "#", maxSplits: 1).map(String.init)
            openBrief(parts.first ?? "")
            if parts.count > 1 { brief.focus(section: parts[1]) }
            return
        }
        if key.hasPrefix("gallery:") { openGallery(String(key.dropFirst(8)), at: nil); return }
        if key.hasPrefix("plan:") { openPlan(String(key.dropFirst(5)), title: nil); return }
        if key.hasPrefix("newplan:") { openNewPlan(String(key.dropFirst(8))); return }
        if key.hasPrefix("idea:") { openIdea(String(key.dropFirst(5))); return }
        if key.hasPrefix("pick:") { openPicker(String(key.dropFirst(5))); return }
        if key.hasPrefix("review:") { openReview(String(key.dropFirst(7))); return }
        if key.hasPrefix("files:") { openFilesGrid(String(key.dropFirst(6))); return }
        if key == "side.alerts" { openAlerts(); return }
        if key == "decisions" { openDecisions(); return }
        if key == "side.learn" { openLearn(); return }
        if key == "side.machines" { openMachines(); return }
        if key == "side.phone" { if phoneCard.isOpen { phoneCard.close() } else { openPhone() }; return }
        // The foot's Settings, and the panel's way to Settings when the first-launch step was off (its Skills).
        if key == "sessions" { openSessions(); return }
        if key == "newproject" { openNewProject(nil); return }
        if key.hasPrefix("writebrief:") { openWriteBrief(String(key.dropFirst(11))); return }
        if key.hasPrefix("settings:") { openSettings(String(key.dropFirst(9))); return }
        if key == "side.settings" || key == "settings" { openSettings(key == "settings" ? "skills" : nil); return }
        if hub.state?.pages.contains(where: { $0.key == key }) == true { openFilePage(key, name); return }
        overlay = false
        enter(.page(key, name)) { [weak self] in self?.openPage(key, name) }
        front = .page(key, name)
        showMiddle(placeholder)
        placeholder.show(name)
        log.append("page \(key)")
        render()
    }

    /// A page from a page file, as the hub draws it.
    func openFilePage(_ key: String, _ name: String) {
        overlay = false
        enter(.page(key, name)) { [weak self] in self?.openFilePage(key, name) }
        front = .page(key, name)
        showMiddle(files)
        files.show(key)
        log.append("page \(key): drawn")
        render()
    }

    /// The brief as a page, beside what was in front: the panel stays on it.
    func openBrief(_ pid: String, from: String? = nil) {
        overlay = false
        var k = frontKey ?? "project:\(pid)"
        if case .brief(_, let was) = front { k = was }
        if k.hasPrefix("tab:") { k = "project:\(pid)" }
        if let from { k = from }
        // A brief over a brief takes its place: its Close goes where the first came from.
        let was = goingBack
        if case .brief = front { goingBack = true }
        enter(.brief(pid, k)) { [weak self] in self?.openBrief(pid, from: k) }
        goingBack = was
        front = .brief(pid, k)
        showMiddle(brief)
        brief.show(pid, state: hub.state)
        log.append("brief \(pid)")
        render()
    }

    /// The latest picture from the panel: large, in its project's gallery.
    func openPicture(_ p: HubProject, _ pic: [String: Any]) {
        let i = GalleryPic.of(p).firstIndex { $0.url == pic["url"] as? String } ?? 0
        openGallery(p.id, at: i)
    }

    /// A project's gallery, or one of its pictures large.
    func openGallery(_ pid: String, at: Int?) {
        overlay = false
        enter(.page("gallery:\(pid)", t("gallery.title"))) { [weak self] in self?.openGallery(pid, at: at) }
        front = .page("gallery:\(pid)", t("gallery.title"))
        showMiddle(gallery)
        gallery.show(pid, at: at, state: hub.state)
        log.append("gallery \(pid) \(at.map { "\($0)" } ?? "grid")")
        render()
    }

    /// A project's plan: the one with this title, else the one its page shows first.
    func openPlan(_ pid: String, title: String?) {
        overlay = false
        enter(.page("plan:\(pid)", t("panel.plan"))) { [weak self] in self?.openPlan(pid, title: title) }
        front = .page("plan:\(pid)", t("panel.plan"))
        showMiddle(plan)
        plan.show(pid, mode: .plan, title: title, state: hub.state)
        log.append("plan \(pid) \(title ?? "-")")
        render()
    }

    /// A new plan drafted from a project's brief.
    func openNewPlan(_ pid: String) {
        overlay = false
        enter(.page("newplan:\(pid)", t("panel.newPlan"))) { [weak self] in self?.openNewPlan(pid) }
        front = .page("newplan:\(pid)", t("panel.newPlan"))
        showMiddle(plan)
        plan.show(pid, mode: .new, state: hub.state)
        log.append("newplan \(pid)")
        render()
    }

    /// New project, from nothing or from a folder (a shell's, a session's that is in no project).
    func openNewProject(_ from: NewProjectPage.From?) {
        overlay = false
        enter(.page("newproject", t("np.title"))) { [weak self] in self?.openNewProject(from) }
        front = .page("newproject", t("np.title"))
        showMiddle(newProject)
        newProject.show(from: from, state: hub.state)
        log.append("new project\(from.map { " from \($0.folderShort)" } ?? "")")
        render()
    }

    /// Write the brief for a project that has none (the New project form without its name and folder).
    func openWriteBrief(_ pid: String) {
        guard let p = hub.state?.project(pid) else { return }
        overlay = false
        enter(.page("writebrief:\(pid)", t("panel.writeBrief"))) { [weak self] in self?.openWriteBrief(pid) }
        front = .page("writebrief:\(pid)", t("panel.writeBrief"))
        showMiddle(newProject)
        newProject.show(brief: p, state: hub.state)
        log.append("write brief \(pid)")
        render()
    }

    /// New project from an idea: its name, pitch and Greenlit filled in.
    func openPromote(_ id: String, name: String, pitch: String) {
        overlay = false
        enter(.page("promote:\(id)", t("np.title"))) { [weak self] in self?.openPromote(id, name: name, pitch: pitch) }
        front = .page("promote:\(id)", t("np.title"))
        showMiddle(newProject)
        newProject.show(idea: id, name: name, pitch: pitch, state: hub.state)
        log.append("promote \(id)")
        render()
    }

    /// Alerts: Mac notifications, the phone and one other way.
    func openAlerts() {
        overlay = false
        enter(.page("side.alerts", t("alerts.title"))) { [weak self] in self?.openAlerts() }
        front = .page("side.alerts", t("alerts.title"))
        showMiddle(alerts)
        alerts.show()
        log.append("alerts")
        render()
    }

    /// The Settings window (SettingsWindow.swift), on the shared settings file (offscreen: in memory, or RAVENRY_DESKTOP_DATA's).
    /// One Settings window for every window of the app.
    var settings: SettingsWindow {
        if let s = Board.sharedSettings { return s }
        let s = SettingsWindow(store: ws.settings, hub: hub, offscreen: !keep)
        Board.sharedSettings = s
        return s
    }
    func openSettings(_ tab: String? = nil) {
        settings.show(tab)
        log.append("settings \(settings.tab)")
    }
    @objc func menuSettings(_ sender: Any?) { openSettings() }

    /// Learn Ravenry; `lit`: the card a hint's Learn more points at.
    func openLearn(lit: String? = nil) {
        overlay = false
        enter(.page("side.learn", t("learn.title"))) { [weak self] in self?.openLearn() }
        front = .page("side.learn", t("learn.title"))
        showMiddle(learn)
        learn.show(lit: lit)
        log.append("learn\(lit.map { " \($0)" } ?? "")")
        render()
    }
    /// Help, Learn Ravenry: asked for, so a window that has no state yet
    /// stays on it when its first state comes (openOn), not the session the
    /// person used last.
    @objc func menuLearn(_ sender: Any?) {
        openOnDone = true
        openLearn()
    }

    /// Machines: the computers the hub reaches over ssh.
    func openMachines() {
        overlay = false
        enter(.page("side.machines", t("mach.title"))) { [weak self] in self?.openMachines() }
        front = .page("side.machines", t("mach.title"))
        showMiddle(machines)
        machines.show()
        log.append("machines")
        render()
    }

    /// A checkpoint's card over what is in front (a page's run button: FilePage.Host.showCheckpoint, Electron's showCheckpoint).
    func showCheckpoint(_ id: String) {
        panel.loose = id
        overlay = true
        log.append("checkpoint \(id): its card over the page")
        render(force: true)
    }

    /// Sessions: the memory the sessions hold, Close the idle ones, Reopen a closed one.
    func openSessions() {
        overlay = false
        enter(.page("sessions", t("sess.title"))) { [weak self] in self?.openSessions() }
        front = .page("sessions", t("sess.title"))
        showMiddle(sessionsPage)
        sessionsPage.show()
        log.append("sessions")
        render()
    }

    /// The phone card over the sidebar's phone mark (the sidebar shown first).
    func openPhone() {
        if sideHidden { sideHidden = false; render(force: true) }
        guard let mark = sidebar.footButtons["side.phone"] else { return }
        markUsed("phone")
        phoneCard.open(in: root, above: mark)
        ws.window.makeFirstResponder(phoneCard)
        log.append("phone card")
        render()
    }

    /// A part of Ravenry used, for Learn's ticks (the hub's marks, POST /api/onboarding).
    func markUsed(_ k: String) {
        if learn.used[k] == true { return }
        hub.post("/api/onboarding", ["learn": [k: true]]) { [weak self] code, _ in if code == 200 { self?.learn.load() } }
    }

    /// Try it, a Learn card's action (app.ts tryIt()).
    func tryIt(_ c: LearnPage.Card) {
        log.append("try \(c.key)")
        if c.key == "phone" { back(); openPhone(); return }
        if c.key == "film" {
            // The terminal that printed last, its filmstrip open (Filmstrip.swift).
            guard let tb = ws.tabs.max(by: { (ws.paneInfo($0.host)?.lastOutput ?? "") < (ws.paneInfo($1.host)?.lastOutput ?? "") }) else { toast(t("learn.filmNeeds")); return }
            front = .tab; hideMiddle(); ws.showAgain(tb)
            markUsed("film")
            ws.openFilm(tb.focusedPane)
            render()
            return
        }
        guard hub.reachable, !hub.testDown else { toast(t("learn.noBoard")); return }
        hub.get("/api/setup/start") { [weak self] code, j in
            guard let self else { return }
            // The assistant new sessions start with and the last folder used (LearnPage.tryChoice).
            guard let ch = LearnPage.tryChoice(start: j, state: self.hub.state, lastProject: self.lastProject) else { self.toast(t("learn.noAssistant")); return }
            let kind = ch.kind, folder = ch.folder
            let lp = self.lastProject.flatMap { self.hub.state?.project($0) }
            let g = self.ws.focusedView.map { ($0.screen.cols, $0.screen.rows) } ?? (100, 30)
            var body: [String: Any] = ["folder": folder, "assistant": kind, "cols": g.0, "rows": g.1]
            if c.worktree, let p = lp { body["worktree"] = true; body["projectId"] = p.id }
            self.hub.post("/api/sessions/start", body) { [weak self] code, r in
                guard let self else { return }
                if code != 200 {
                    // The hub's words may already say it could not start.
                    let why = r["error"] as? String ?? "\(code)"
                    self.toast(why.hasPrefix("Could not start") ? why : t("learn.failed", ["why": why])); return
                }
                let pane = (r["pane"] as? [String: Any])?["id"] as? String
                if let p = pane, let tb = self.ws.tab(showing: p) { self.front = .tab; self.hideMiddle(); self.ws.showAgain(tb); self.render() }
                else if let pid = r["projectId"] as? String, let sid = r["surfaceId"] as? String { self.pickSession("\(pid)/\(sid)", why: "try it") }
                if let p = pane, let m = c.message { self.readyMessage(p, m) }
            }
        }
    }

    /// The card's message in the new session's input once its screen has been still 1.5 s (not sent), else on the clipboard.
    private func readyMessage(_ pane: String, _ text: String, since: Date = Date(), last: String = "", still: Date = Date()) {
        if Date().timeIntervalSince(since) > 40 { Outside.copy(text); toast(t("learn.onClipboard")); return }
        let v = ws.boxes[pane]?.term
        let now = v.map { $0.screen.text().trimmingCharacters(in: .whitespacesAndNewlines) } ?? ""
        if !now.isEmpty, now == last, Date().timeIntervalSince(still) >= 1.5, let v {
            v.pasteText(text)
            log.append("try: message ready in \(pane)")
            return
        }
        let s2 = now == last ? still : Date()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.readyMessage(pane, text, since: since, last: now, still: s2) }
    }

    /// Decisions; `lit`: the one a toast's Show points at.
    func openDecisions(lit: String? = nil) {
        markUsed("decisions")
        overlay = false
        enter(.page("decisions", t("side.decisions"))) { [weak self] in self?.openDecisions() }
        front = .page("decisions", t("side.decisions"))
        showMiddle(decisions)
        decisions.show(lit: lit)
        log.append("decisions\(lit.map { " \($0)" } ?? "")")
        render()
    }

    /// The sidebar's count of the active decisions and its dot (GET /api/decisions?page=1).
    func readDecisions() {
        hub.get("/api/decisions?page=1") { [weak self] code, j in
            guard let self, code == 200 else { return }
            let d = (count: j["active"] as? Int ?? 0, live: j["undoable"] as? Bool ?? false)
            if d != self.sidebar.decisions { self.sidebar.decisions = d; self.render() }
        }
    }

    /// The ledger changed on the hub: an agent's save is said at once, with Undo for its minute and Show.
    func onDecision(_ j: [String: Any]) {
        readDecisions()
        if case .page("decisions", _) = front { decisions.load() }
        guard j["type"] as? String == "saved", let d = j["decision"] as? [String: Any], d["by"] as? String != "person", let id = d["id"] as? String else { return }
        // The words say "the {scope}"; an agent's scope often starts with its own "the" (the guide's "the menus").
        let scope = (d["scope"] as? String).map { $0.lowercased().hasPrefix("the ") ? String($0.dropFirst(4)) : $0 }
        let replaced = !((d["overrides"] as? [Any]) ?? []).isEmpty
        let quote = d["quote"] as? String ?? ""
        // Saved close together, one notice (the hub's `group`, server/push.mjs
        // groupDecision): "Saved 3 decisions, the latest on the sails.", one
        // toast that the next one updates, whose Undo takes them all back.
        let group = j["group"] as? [String: Any]
        let ids = (group?["ids"] as? [String]) ?? [id]
        let many = ids.count > 1
        let text = many ? (group?["words"] as? String ?? t("dec.savedMany", ["n": "\(ids.count)"]))
            : replaced ? (scope.map { t("dec.replacedScope", ["scope": $0]) } ?? t("dec.replacedToast"))
            : (scope.map { t("dec.savedScope", ["scope": $0]) } ?? t("dec.savedQuote", ["quote": Self.short(quote, 48)]))
        var acts: [(String, () -> Void)] = []
        if let u = When.date(group?["undo_until"] as? String ?? d["undo_until"] as? String ?? j["undo_until"] as? String), u > When.now() {
            acts.append((t("dec.undo"), { [weak self] in
                self?.hub.post("/api/decisions/undo", many ? ["ids": ids] : ["id": id]) { code, r in
                    self?.toast(code == 200 ? (many ? t("dec.undoneMany", ["n": "\(ids.count)"]) : t("dec.undone")) : r["error"] as? String ?? t("dec.undoOver"))
                    self?.readDecisions()
                    if case .page("decisions", _) = self?.front { self?.decisions.load() }
                }
            }))
        }
        acts.append((t("dec.show"), { [weak self] in self?.openDecisions(lit: id) }))
        // A newer one replaces it; with Undo it stays the undo's minute.
        toast(text, actions: acts, key: "decision", seconds: acts.count > 1 ? 60 : nil)
    }

    /// The quote cut at a word near `n` characters (decisions.ts short()).
    static func short(_ s: String, _ n: Int) -> String {
        guard s.count > n else { return s }
        var cut = String(s.prefix(n - 1))
        if let r = cut.range(of: "\\s+\\S*$", options: .regularExpression) { cut.removeSubrange(r) }
        return cut + "..."
    }

    /// The window came to the front: the hub's next Mac notification comes to this app.
    func reportFocus() {
        hub.post("/api/alerts/desktop/focus", ["client": hub.client]) { _, _ in }
    }

    /// An idea's thread.
    func openIdea(_ id: String) {
        overlay = false
        enter(.page("idea:\(id)", t("idea.ideas"))) { [weak self] in self?.openIdea(id) }
        front = .page("idea:\(id)", t("idea.ideas"))
        showMiddle(idea)
        idea.show(id)
        log.append("idea \(id)")
        render()
    }

    /// A worktree session's review in the middle, the panel beside it on the session.
    func openReview(_ key: String) {
        guard let f = hub.state?.find(key) else { return }
        markUsed("review")
        overlay = false
        enter(.page("review:\(key)", t("review.tab"))) { [weak self] in self?.openReview(key) }
        front = .page("review:\(key)", t("review.tab"))
        showMiddle(review)
        review.show(key, f.project, f.session)
        log.append("review \(key)")
        render()
    }

    /// Who changed what in a project, as a page.
    func openFilesGrid(_ pid: String) {
        guard let p = hub.state?.project(pid) else { return }
        overlay = false
        enter(.page("files:\(pid)", p.name)) { [weak self] in self?.openFilesGrid(pid) }
        front = .page("files:\(pid)", p.name)
        showMiddle(filesGrid)
        filesGrid.show(pid, name: p.name)
        log.append("files \(pid)")
        render()
    }

    /// A pick side by side in the middle, the panel beside it on its card; with `at`, that picture up close.
    func openPicker(_ id: String, at n: Int? = nil) {
        guard let cp = hub.state?.checkpoints.first(where: { $0["id"] as? String == id }) else { return }
        markUsed("pick")
        overlay = false
        enter(.page("pick:\(id)", t("pick.tab"))) { [weak self] in self?.openPicker(id) }
        front = .page("pick:\(id)", t("pick.tab"))
        showMiddle(picker)
        picker.show(cp, at: n)
        ws.window.makeFirstResponder(picker)
        log.append("pick \(id)")
        render()
    }

    // MARK: going back (every page keeps where it was opened from)

    /// Something comes to the middle: what was there goes on the back
    /// stack, unless this is a step back, the same view again, or a view
    /// already deeper in the stack (Plans from the sidebar while on a plan
    /// opened from Plans), which goes back to that level instead of looping.
    private func enter(_ f: Front, _ again: @escaping () -> Void) {
        defer { here = Step(front: f, again: again) }
        if goingBack { return }
        if let i = backStack.lastIndex(where: { $0.front == f }) { backStack.removeSubrange(i...); return }
        guard var h = here, h.front != f else { return }
        // The gallery comes back on the picture it showed when it was left.
        if case .page(let k, _) = h.front, k.hasPrefix("gallery:") {
            let pid = String(k.dropFirst(8)), at = gallery.at
            h.again = { [weak self] in self?.openGallery(pid, at: at) }
        }
        backStack.append(h)
        if backStack.count > 40 { backStack.removeFirst() }
    }

    /// Opened from the sidebar: a fresh stack over the terminal.
    func topLevel(_ run: (Board) -> Void) {
        backStack.removeAll()
        here = nil
        run(self)
    }

    /// A step that can still be shown (its session, project or question is still on the board).
    private func stillThere(_ f: Front) -> Bool {
        let st = hub.state
        switch f {
        case .session(let k): return st?.find(k) != nil
        case .project(let id): return st?.project(id) != nil
        case .brief(let pid, _): return st?.project(pid) != nil
        case .page(let k, _) where k.hasPrefix("review:"): return st?.find(String(k.dropFirst(7))) != nil
        case .page(let k, _) where k.hasPrefix("pick:"): return st?.checkpoints.contains { $0["id"] as? String == String(k.dropFirst(5)) } ?? false
        case .page(let k, _) where k.hasPrefix("files:"): return st?.project(String(k.dropFirst(6))) != nil
        default: return true
        }
    }

    /// A step's name, as a page's back link says it ("‹ Plans").
    private func name(of f: Front) -> String? {
        switch f {
        case .page(_, let n): return n
        case .session(let k): return hub.state?.find(k).map { $0.session.topic ?? $0.project.name }
        case .project(let id): return hub.state?.project(id)?.name
        case .brief: return t("brief.title")
        case .start: return t("start.title")
        case .tab: return nil
        }
    }

    /// Where Close and Esc go from what is in front, named; nil: the terminal.
    var backName: String? { backStack.last { stillThere($0.front) }.flatMap { name(of: $0.front) } }
    /// What the back stack holds, oldest first, for the self-test.
    var backTrail: [Front] { backStack.map(\.front) }

    /// Back one step: what was in front before (a page, a session's view,
    /// a project, the brief, Start), else the terminal. A page's Close,
    /// Esc, Cmd+W and the x on the view's tab all come here.
    func back() {
        while let s = backStack.popLast() {
            guard stillThere(s.front) else { continue }
            log.append("back to \(s.front)")
            goingBack = true
            s.again()
            goingBack = false
            return
        }
        // A page over the whole sheet opened from the Desk: its head's link was Back to the Desk, and Close goes there too.
        if root.traceBack != nil, root.middle != nil, root.wideMiddle {
            log.append("back to the Desk")
            backToWork()
            return
        }
        log.append("back to the terminal")
        front = .tab
        hideMiddle()
        if let t = ws.active { ws.showAgain(t) }
        render()
    }

    /// Up to a page (the idea's "‹ Ideas"): back to it when it is in the
    /// stack, else it opens in the place of the view in front, so its Close
    /// goes where that view came from.
    func up(toPage key: String, _ name: String) {
        if let i = backStack.lastIndex(where: { if case .page(key, _) = $0.front { return true }; return false }) {
            let s = backStack[i]
            backStack.removeSubrange(i...)
            goingBack = true; s.again(); goingBack = false
        } else {
            goingBack = true; openPage(key, name); goingBack = false
        }
        log.append("up to \(key)")
    }

    private func showMiddle(_ v: NSView) {
        // From anywhere while the Desk is in front (a toast's Show, a notification, a link): inside the Desk, never the
        // board's own window (docs/NAVIGATION.md, Routes from the Desk).
        if deskShown { openFramed(why: "a page") }
        for m in middles where m !== v { m.isHidden = true }
        if v !== outside { outside.stop() }
        v.isHidden = false
        root.middle = v
        root.wideMiddle = v is InAppPage || v === picker
        showingMiddle = true
        // The view links back to where it was opened from ("‹ Plans", "‹ Objectives"): a page's
        // head, the brief's, a review's, a pick's, a session's view, a project's page, Start (BackLinked).
        // Over the whole sheet while away from the Desk, its bar hidden under the page (Workspace.place):
        // the page's head says Back to the Desk when it was the Desk it came from.
        let desk: (name: String, run: () -> Void)? = root.wideMiddle && root.traceBack != nil ? (deskBackName, { [weak self] in self?.backToWork() }) : nil
        (v as? BackLinked)?.backLink = backName.map { n in (n, { [weak self] in self?.back() }) } ?? desk
        // The keyboard leaves the terminal the view covers: keys never act on a tab no one sees.
        if let r = ws.window.firstResponder as? NSView, r === ws.root || r.isDescendant(of: ws.stage) {
            ws.window.makeFirstResponder(v.acceptsFirstResponder ? v : nil)
        }
        root.place()
        showKept(for: v)
    }

    /// A tab's terminal in front: the back stack starts again from it.
    private func hideMiddle() {
        outside.stop()
        for m in middles { m.isHidden = true }
        root.middle = nil
        root.wideMiddle = false
        showingMiddle = false
        backStack.removeAll()
        here = nil
        if let t = ws.active, let v = ws.boxes[t.focusedPane]?.term { ws.window.makeFirstResponder(v) }
    }

    // MARK: Esc, a press outside the phone card

    private func watchKeysAndPresses() {
        if let m = NSEvent.addLocalMonitorForEvents(matching: .keyDown, handler: { [weak self] e in
            guard let self, !self.closed, e.window === self.ws.window, e.keyCode == 53,
                  e.modifierFlags.intersection([.command, .option, .control, .shift]).isEmpty else { return e }
            return self.escape() ? nil : e
        }) { monitors.append(m) }
        if let m = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown], handler: { [weak self] e in
            guard let self, !self.closed, self.phoneCard.isOpen, e.window === self.ws.window else { return e }
            // A press outside the phone card closes it (its mark in the foot toggles it itself).
            if !self.phoneCard.bounds.contains(self.phoneCard.convert(e.locationInWindow, from: nil)) && !self.onPhoneMark(e.locationInWindow) {
                self.log.append("phone card: a press outside closes it")
                self.phoneCard.close()
            }
            return e
        }) { monitors.append(m) }
    }

    private func onPhoneMark(_ p: NSPoint) -> Bool {
        guard let m = sidebar.footButtons["side.phone"] else { return false }
        return m.bounds.contains(m.convert(p, from: nil))
    }

    /// A press in the window at a point (the self-test's), through the outside-press watch.
    func pressOutsideCheck(at p: NSPoint) {
        guard phoneCard.isOpen, !phoneCard.bounds.contains(phoneCard.convert(p, from: nil)), !onPhoneMark(p) else { return }
        log.append("phone card: a press outside closes it")
        phoneCard.close()
    }

    /// Esc in the window: the phone card, a page's sheet, a channel's
    /// setup, a zoomed picture, the panel over the terminal, else what is
    /// in front goes back one step. A field being typed in keeps its Esc,
    /// and on a terminal Esc is the program's.
    @discardableResult
    func escape() -> Bool {
        let w = ws.window
        if w.attachedSheet != nil { return false }
        if palette.isOpen { palette.close(); log.append("esc: palette"); return true }
        if deskShown { return deskEscape() }
        if let tv = w.firstResponder as? NSTextView, tv.isEditable {
            // A one-line field of the page in front (New project's name): Esc lets go of it,
            // what was typed stays, and the next Esc goes back. Any other text keeps its Esc.
            if tv.isFieldEditor, showingMiddle, let f = tv.delegate as? NSView, let m = root.middle, f.isDescendant(of: m) {
                w.makeFirstResponder(nil)
                log.append("esc: field")
                return true
            }
            return false
        }
        if phoneCard.isOpen { phoneCard.cancelOperation(nil); log.append("esc: phone card"); render(); return true }
        if case .page(let k, _) = front {
            if k == files.key, files.sheetView != nil { files.closeSheet(); log.append("esc: page sheet"); return true }
            if k == "side.alerts", alerts.open != nil { alerts.cancelOperation(nil); log.append("esc: channel setup"); return true }
            // A zoomed picture fitted, then the grid (Gallery.escape), then back.
            if k.hasPrefix("gallery:"), gallery.escape() { log.append("esc: gallery"); return true }
        }
        if overlay {
            overlay = false
            log.append("esc: panel")
            render(force: true)
            if case .tab = front, let v = ws.focusedView { w.makeFirstResponder(v) }
            return true
        }
        guard showingMiddle else { return false }
        log.append("esc: back")
        back()
        return true
    }

    // MARK: the keyboard's tab commands

    /// A tab command (New Shell, Tab 1 to 9, Split): with a page, a
    /// session's view, a project or Start in front, the terminal comes to
    /// the front first, so the command is seen (the Electron app's setView).
    func tabCommand(_ what: String, _ run: (Workspace) -> Void) {
        // On the Desk: the board comes back first, so the command is seen.
        if deskShown { openFramed(why: what) }
        let was = showingMiddle
        if was { front = .tab; hideMiddle() }
        run(ws)
        if was, let t = ws.active { ws.showAgain(t) }
        log.append("command \(what)\(was ? ": the terminal in front" : "")")
        render()
        personPicked(what)
    }

    /// Ctrl+Tab and back: from the view's tab (the strip's last), the first tab or the last.
    func stepTab(_ d: Int) {
        if showingMiddle { tabCommand(d > 0 ? "next tab" : "previous tab") { $0.select(index: d > 0 ? 0 : $0.tabs.count - 1) } } else { ws.step(d); render(); personPicked(d > 0 ? "next tab" : "previous tab") }
    }

    /// Cmd+W: what is in front closes. A page, a session's view, a
    /// project or Start goes back where it was opened from; on a terminal,
    /// the pane with the keyboard (never a shell hidden behind a page).
    func closeCommand() {
        if showingMiddle { log.append("command close: back"); back(); return }
        ws.closeFocused()
    }

    /// ravenryd focus (pane.focus): the terminal comes to the front for the pane the daemon names.
    func toTerminal() {
        guard showingMiddle else { return }
        front = .tab
        hideMiddle()
    }


    /// Pin a session to the tabs (its row's pin, its panel's): its pane's
    /// tab when this window has its pane, else a tab of its own; kept with
    /// the tabs (window.json pinned) and back after a relaunch. Unpinned, a
    /// session's own tab goes unless it is in front.
    func togglePin(_ key: String) {
        if let i = pinned.firstIndex(of: key) {
            pinned.remove(at: i)
            if front != .session(key) { sessionTabs.removeAll { $0 == key } }
        } else {
            pinned.append(key)
            pinTab(key)
        }
        ws.pinned = pinned
        ws.save()
        log.append("pin \(key): \(pinned.contains(key) ? "on" : "off")")
        render(force: true)
    }

    /// A pinned session as a tab: its pane's when this window can show it, else its own.
    private func pinTab(_ key: String) {
        guard let st = hub.state, let f = st.find(key) else { if !sessionTabs.contains(key) { sessionTabs.append(key) }; return }
        if let pane = f.session.pane, f.session.machine == nil, f.project.machine == nil, ws.tab(showing: pane) != nil { ws.refresh(); return }
        if !sessionTabs.contains(key) { sessionTabs.append(key) }
    }

    // MARK: moves and Continue, as the person clicked them

    /// Move here (`keep` ravenry) or Keep it in (outside). `now`: the
    /// panel's Move here for a session on an older daemon, which goes at
    /// once even mid-turn (its line said it stops what it is doing).
    private func move(_ p: HubProject, _ s: HubSession, keep: String, now: Bool = false) {
        guard let sid = s.sessionId else { return }
        outside.moving.insert(sid)
        // Its pane here keeps its tab while it ends, until the new one takes its place.
        let old = keep == "ravenry" ? s.pane.flatMap { ws.paneInfo($0) != nil ? $0 : nil } : nil
        if let old { ws.hold(old) }
        render(force: true)
        let g = start.grid()
        var body: [String: Any] = ["projectId": p.id, "sessionId": sid, "keep": keep, "cols": g.cols, "rows": g.rows]
        if now { body["now"] = true }
        note("move \(sid) (\(keep == "ravenry" ? "Move here" : "Keep it in \(s.alsoOpen ?? "the other terminal")")\(now ? ", now" : "")): from \(old.map { "\($0) on \(ws.daemon(of: $0)?.version ?? "?")" } ?? "elsewhere")")
        hub.post("/api/sessions/move", body) { [weak self] code, j in
            guard let self else { return }
            self.outside.moving.remove(sid)
            self.note(Board.moved(sid, code, j))
            if code != 200 || !(j["ok"] as? Bool ?? false) { self.toast(t("move.notDone", ["why": j["error"] as? String ?? "the board answered \(code)"])) }
            else { self.showStarted(p, j, why: "move") }
            if let old { self.ws.release(old) }
            self.render(force: true)
        }
    }

    /// What a move came to, for app.log (as the Electron app's movedLine).
    static func moved(_ sid: String, _ code: Int, _ j: [String: Any]) -> String {
        if code != 200 || !(j["ok"] as? Bool ?? false) { return "move \(sid): not done: \(j["error"] as? String ?? "the board answered \(code)")" }
        if j["waiting"] as? Bool ?? false { return "move \(sid): waiting for the assistant to finish in \(j["name"] as? String ?? "the other terminal")" }
        let pane = (j["pane"] as? [String: Any])?["id"] as? String
        let was = (j["replaced"] as? [String]).flatMap { $0.isEmpty ? nil : " (was \($0.joined(separator: ", ")))" } ?? ""
        return "move \(sid): \(j["keep"] as? String == "ravenry" || pane != nil ? "resumed in \(pane.map { "pane \($0)" } ?? "a new pane")\(was)" : "kept in the other terminal")"
    }

    /// After Move here or Continue, the hub's answer: the new pane in the
    /// place of the old one it replaces (`replaced`: the same tab, at the
    /// same position), else in a tab of its own, in front at once when this
    /// window has it; else the session's view, and its tab as soon as it
    /// comes (render, within 10 s, unless the person opened something else
    /// meanwhile). The board's state names the new session a moment after
    /// the hub answers, so the session alone could not be found yet and its
    /// read-only view stayed.
    private func showStarted(_ p: HubProject, _ j: [String: Any], why: String) {
        let pane = (j["pane"] as? [String: Any])?["id"] as? String
        let olds = j["replaced"] as? [String] ?? []
        if let pane, let tb = placeTab(pane, olds) {
            awaitTab = nil
            front = .tab; hideMiddle(); ws.showAgain(tb); render()
            log.append("session \(why): its new pane \(pane) in front, tab \((ws.tabs.firstIndex { $0 === tb } ?? -1) + 1)\(olds.isEmpty ? "" : " (it replaces \(olds.joined(separator: ", ")))")")
            return
        }
        if let sf = j["surfaceId"] as? String, front != .tab || olds.isEmpty { pickSession("\(j["projectId"] as? String ?? p.id)/\(sf)", why: why) }
        if let pane, front != .tab || !olds.isEmpty { awaitTab = (pane, front, Date().addingTimeInterval(10), olds) }
    }

    /// The new pane's tab: in the place of an old pane's it replaces, else its own.
    private func placeTab(_ pane: String, _ olds: [String]) -> Tab? {
        for o in olds { if let tb = ws.replace(o, with: pane) { return tb } }
        return ws.tab(showing: pane)
    }

    private func continueLast(_ p: HubProject, _ l: [String: Any]) {
        guard let sid = l["sessionId"] as? String else { return }
        projectPage.busy = true; projectPage.error = nil; projectPage.draw(p)
        let g = start.grid()
        hub.post("/api/sessions/resume", ["projectId": p.id, "sessionId": sid, "cols": g.cols, "rows": g.rows]) { [weak self] code, j in
            guard let self else { return }
            self.projectPage.busy = false
            // Still open in another terminal: the last conversation asked again, so the page says where, with Move here (app.ts continueLast).
            if code != 200, j["open"] as? Bool == true { self.projectPage.error = nil; self.projectPage.reload(p); return }
            if code != 200 { self.projectPage.error = j["error"] as? String ?? "It could not be continued."; self.projectPage.draw(p); return }
            self.showStarted(p, j, why: "continue")
        }
    }

    /// A session link (SessionLinks.swift): a click on a session's name or
    /// id in terminal text, or ravenry://session/<name>, opens its tab at
    /// once. On the board, as its row does; ended, continued in a pane
    /// here, as the project page's Continue does.
    func openSessionLink(_ word: String, why: String) {
        guard let st = hub.state, let target = SessionLinks.shared.target(word) else { log.append("session link \(why): no session"); return }
        for p in st.projects {
            if let s = p.sessions.first(where: { $0.sessionId?.lowercased() == target.sessionId }) { return pickSession("\(p.id)/\(s.surfaceId)", why: "link \(why)") }
        }
        guard let pid = target.projectId, let p = st.project(pid) else { log.append("session link \(why): \(target.sessionId.prefix(8)) not on the board, no project"); return }
        log.append("session link \(why): continue \(target.sessionId.prefix(8)) in \(p.id)")
        let g = start.grid()
        hub.post("/api/sessions/resume", ["projectId": p.id, "sessionId": target.sessionId, "cols": g.cols, "rows": g.rows]) { [weak self] code, j in
            guard let self else { return }
            if code != 200 { self.toast(j["error"] as? String ?? t("link.notOpened")); return }
            self.showStarted(p, j, why: "continue")
        }
    }

    private func moveLast(_ p: HubProject, _ l: [String: Any]) {
        guard let sid = l["sessionId"] as? String else { return }
        projectPage.busy = true; projectPage.draw(p)
        let g = start.grid()
        note("move \(sid) (the project page's Move here)")
        hub.post("/api/sessions/move", ["projectId": p.id, "sessionId": sid, "keep": "ravenry", "cols": g.cols, "rows": g.rows]) { [weak self] code, j in
            guard let self else { return }
            self.note(Board.moved(sid, code, j))
            self.projectPage.busy = false
            if code != 200 { self.projectPage.error = j["error"] as? String ?? "It could not be moved."; self.projectPage.draw(p); return }
            if j["waiting"] as? Bool ?? false { self.toast("It moves here once Claude finishes its turn in \(j["name"] as? String ?? "the other terminal")."); return }
            self.showStarted(p, j, why: "move")
        }
    }

    // MARK: what the panel reads besides the state

    private func inputsOf(_ pane: String) -> [[String: Any]]? {
        guard ws.paneInfo(pane) != nil || ws.tabs.contains(where: { $0.has(pane) }) else { return nil }
        if Date().timeIntervalSince(inputsAsked[pane] ?? .distantPast) > 3 {
            inputsAsked[pane] = Date()
            ws.conn(of: pane).request("pane.inputs", ["pane": pane, "limit": 50]) { [weak self] r in
                guard case .success(let j) = r, let recs = j["inputs"] as? [[String: Any]] else { return }
                DispatchQueue.main.async {
                    guard let self else { return }
                    let changed = self.inputs[pane]?.count != recs.count
                    self.inputs[pane] = recs
                    if changed { self.render() }
                }
            }
        }
        return inputs[pane] ?? []
    }

    /// Settings changed `what`: read again what shows it (the skill and hooks rows at once), then drawn.
    func settingsChanged(_ what: String) {
        log.append("settings changed: \(what)")
        setupAt = .distantPast
        _ = setupOf("claude")
        if case .page("side.alerts", _) = front { alerts.show() }
        render(force: true)
    }

    private func setupOf(_ a: String) -> SetupLines? {
        if Date().timeIntervalSince(setupAt) > 30 {
            setupAt = Date()
            hub.get("/api/setup/skills") { [weak self] code, j in
                guard let self, code == 200 else { return }
                var next: [String: SetupLines] = [:]
                for r in j["skills"] as? [[String: Any]] ?? [] where r["found"] as? Bool ?? false {
                    guard let k = r["kind"] as? String else { continue }
                    // The skill is on when it is Ravenry's own, as Settings says; someone else's
                    // skill in its folder is left alone, so that line points to Settings.
                    let hooks = r["hooks"] as? String, inst = r["installed"] as? Bool ?? false
                    next[k] = SetupLines(hooks: hooks == "on", skill: inst && (r["ours"] as? Bool ?? false),
                                         hooksHere: hooks == "off" && r["hooksOff"] as? Bool != true, skillHere: !inst)
                }
                self.setup = next
                self.render()
            }
        }
        return setup[a]
    }

    // MARK: drawing

    private var renderQueued = false
    func renderSoon() {
        guard !renderQueued else { return }
        renderQueued = true
        // A moment after a tab switch: the new tab's first frames draw first.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in
            guard let self else { return }
            self.renderQueued = false
            let t0 = CACurrentMediaTime()
            self.render()
            if self.ws.options.bench != nil { NSLog("board render %.2f ms", (CACurrentMediaTime() - t0) * 1000) }
        }
    }

    /// The folders the hub has no answer for (state.access.blocked, its 503's path), asked of macOS by this app, then the hub asks again.
    func askForFolders(_ st: HubState?) {
        let want = AccessAsk.wanted(st?.raw["access"] as? [String: Any], waitingPath: hub.waitingPath)
        AccessAsk.ask(want, window: ws.window) { [weak self] in self?.hub.post("/api/access/retry", [:]) { _, _ in } }
    }

    func render(force: Bool = false) {
        let st = hub.state
        if deskShown || deskFrame { desk.update(st) }
        followProgramSeen(st)
        // A pane a move or Continue started, once this window has it.
        if let a = awaitTab {
            if front != a.from || Date() > a.until { awaitTab = nil }
            else if let tb = placeTab(a.pane, a.olds) {
                awaitTab = nil
                front = .tab; hideMiddle(); ws.showAgain(tb)
                log.append("session: its new pane \(a.pane) in front once it came")
            }
        }
        // The session read only in the middle that is in front, kept for the next launch.
        if frontRestored {
            if case .session(let k) = front { if prefs?.string(forKey: "frontSession") != k { prefs?.set(k, forKey: "frontSession") } }
            // Emptied, not removed: a removed key of a test's data folder (a suite by path) read back
            // the file's older value in the same process, a session from the launch before (2026-11-15).
            else if (prefs?.string(forKey: "frontSession") ?? "") != "" { prefs?.set("", forKey: "frontSession") }
        }
        // A session in front that left the board: followed under its new key
        // (moved, continued: the same conversation), else its view and its tab
        // stay with their last words and say it ended.
        if case .session(let k) = front, let st, st.find(k) == nil {
            if let sid = frontSid, let p = st.projects.first(where: { $0.sessions.contains { $0.sessionId == sid } }),
               let s = p.sessions.first(where: { $0.sessionId == sid }) {
                log.append("session \(k): followed to \(p.id)/\(s.surfaceId)")
                pickSession("\(p.id)/\(s.surfaceId)", why: "followed")
                return
            }
            if outsideEnded != k {
                outsideEnded = k
                outside.ended()
                toast(t("else.ended"))
            }
        }
        if case .session(let k) = front, let f = st?.find(k) { outside.show(f.project, f.session, why: f.session.pane != nil ? "it runs in the board's ravenryd" : nil) }
        if case .project(let id) = front, let p = st?.project(id) { projectPage.show(p) }
        if case .project(let id) = front, st != nil, st?.project(id) == nil { projectPage.gone(id) }
        if case .page(let k, _) = front, k == "sessions" { sessionsPage.redraw() }
        if case .brief(let pid, _) = front { brief.show(pid, state: st) }
        if case .page(let k, _) = front, k.hasPrefix("gallery:") { gallery.refresh(st) }
        if case .page(let k, _) = front, k.hasPrefix("plan:") || k.hasPrefix("newplan:") { plan.refresh(st) }
        if case .page(let k, _) = front, k == files.key { files.refresh() }
        if deskShown, desk.pageView === deskFiles { deskFiles.refresh() }
        if case .page(let k, _) = front, k.hasPrefix("pick:") { picker.refresh(st) }
        if case .page(let k, _) = front, k.hasPrefix("review:"), let f = st?.find(String(k.dropFirst(7))) { review.show(String(k.dropFirst(7)), f.project, f.session) }
        root.sideWidth = sideHidden ? 0 : sideWidth
        root.panelMode = panelMode(width: root.bounds.width)
        renderedPanelMode = root.panelMode
        panel.isOverlay = root.panelMode == .overlay
        let bg = sideHidden ? Design.tbg : Design.color("win")
        if ws.window.backgroundColor != bg { ws.window.backgroundColor = bg }
        let fk = frontKey
        var page: String? = nil
        if case .page(let k, _) = front { page = k }
        // The foot: the Machines mark's dot (the hub's cards less what the page folded), and the marks lit.
        sidebar.machinesDot = machines.attention(in: st)
        // MACH-008: an older or unreachable ravenryd said once, with Update it (none while Machines is in front).
        for said in machinesSaid.newly(in: st?.raw["machines"] as? [[String: Any]]) where page != "side.machines" { toast(said, action: (t("mach.updateIt"), { [weak self] in self?.openMachines() })) }
        var on = Set<String>()
        if phoneCard.isOpen { on.insert("side.phone") }
        if case .page(let k, _) = front, k == "side.learn" || k == "side.machines" { on.insert(k) }
        sidebar.footOn = on
        if phoneCard.isOpen { phoneCard.place() }
        sidebar.waitingFor = hub.waitingFor
        sidebar.starting = hub.starting
        sidebar.waitingFolder = hub.waitingFolder
        // A folder the hub has no answer for, or was refused: this app asks macOS itself, in front (AccessAsk.swift).
        askForFolders(st)
        sidebar.newButton.on = front == .start
        sidebar.hasTabs = !ws.tabs.isEmpty
        // The Desk's row says the calls Your calls shows (its cards, its gates, the sessions it lists, the checks by hand).
        if let st { sidebar.deskCalls = st.desk ? desk.shownCalls(st, nil) : DeskView.openCalls(st).count + st.works.filter { $0.gate != nil }.count }
        if !sideHidden { sidebar.update(state: st, reachable: hub.reachable, front: fk, pinned: Set(pinned), page: page, alerts: (st?.counts["you"] ?? 0) > 0) }
        if panelVisible {
            var pane: (id: String, name: String, cwd: String, command: [String])? = nil
            if case .tab = front, let t = ws.active, let i = ws.paneInfo(t.focusedPane) {
                pane = (i.id, ws.label(i.id).name, i.cwd, i.command)
            }
            if case .session = front {} else if fk?.hasPrefix("tab:") == false, let t = ws.active, let i = ws.paneInfo(t.focusedPane), case .tab = front {
                pane = (i.id, ws.label(i.id).name, i.cwd, i.command)
            }
            panel.update(state: st, front: fk?.hasPrefix("tab:") == true ? nil : fk, pane: pane, force: force)
        }
        ws.extraTabs = stripTabs(st)
        ws.refresh()
        let strip = leaseStrip()
        if strip?.text != root.strip?.text || (strip == nil) != (root.strip == nil) { root.strip = strip }
        root.place()
        toastsFollow()
        toastView.place(in: root)
        // Learn's "An agent's own pane" ticks once one is a tab here (app.ts addAgentPaneTab).
        if learn.used["panes"] != true, !panesTicked, ws.tabs.contains(where: { t in ws.panes(of: t).contains { ws.paneInfo($0)?.creator?["kind"] as? String == "agent" } }) {
            panesTicked = true
            markUsed("panes")
        }
    }
    private var panesTicked = false
    /// The pinned sessions were made tabs from the first state.
    private var pinsPlaced = false
    /// The session in front at the last quit was brought back (once, at the first state).
    private var frontRestored = false
    /// Each session's key and its session id, as the last state had them (a tab follows its session to a new key).
    private var keySids: [String: String] = [:]
    /// The conversation of the session whose view is in front (followed when its key changes).
    private var frontSid: String?
    /// The session in front whose end was said.
    private var outsideEnded: String?

    // MARK: the strip's tabs that are not a pane's

    /// Sessions kept as tabs that this window draws no pane of (a read-only
    /// session once opened, a pinned one), in the order they came: each
    /// stays until its x, as the Electron app's session tabs (2026-11-07,
    /// "if I select on other tab at the top the ravenry tab disappears").
    private(set) var sessionTabs: [String] = []
    /// Each one's last tab, kept while its session is gone from the board.
    private var sessionTabCache: [String: TabModel] = [:]

    /// The tab of this window that shows a session's pane, if any.
    private func ownTab(_ k: String, _ st: HubState?) -> Tab? {
        guard let f = st?.find(k), let pane = f.session.pane, f.session.machine == nil, f.project.machine == nil else { return nil }
        return ws.tabs.first { $0.has(pane) }
    }

    /// A session's tab: its name and project, its state's dot; ended when it left the board.
    private func sessionTab(_ k: String, _ st: HubState?) -> TabModel? {
        let on = front == .session(k)
        if let f = st?.find(k) {
            let name = f.session.topic ?? f.project.name
            let g = st?.sections.first { $0.projects.contains { $0.rows.contains { $0.key == k } } }?.group ?? f.session.group
            var m = TabModel(id: "view:\(k)", name: name, sub: name == f.project.name ? nil : f.project.name, split: false, active: on, tip: name, dot: g)
            m.closeTip = t("strip.closeSession")
            sessionTabCache[k] = m
            return m
        }
        guard var m = sessionTabCache[k] else { return nil }
        m.dot = "idle"; m.tip = t("else.ended"); m.active = on; m.ended = true
        return m
    }

    /// Where a view about a session goes in the strip: right after that session's tab.
    private func tabId(of k: String, _ st: HubState?, _ out: [TabModel]) -> String? {
        if let tb = ownTab(k, st) { return tb.id }
        return out.contains { $0.id == "view:\(k)" } ? "view:\(k)" : nil
    }

    /// The strip's tabs besides the panes': the sessions kept as tabs (the
    /// one in front lit), then the view in front (a page, the brief, a
    /// review, a project, Start); the brief and a review right after their
    /// session's tab, that session's tab shown for them when it had none.
    private func stripTabs(_ st: HubState?) -> [TabModel] {
        // A session gone from the board, not in front: its tab goes.
        if let st { sessionTabs.removeAll { st.find($0) == nil && front != .session($0) } }
        var keys = sessionTabs
        for k in pinned where !keys.contains(k) && st?.find(k) != nil { keys.append(k) }
        var out: [TabModel] = []
        for k in keys where ownTab(k, st) == nil { if let m = sessionTab(k, st) { out.append(m) } }
        func beside(_ k: String) -> String? {
            if let id = tabId(of: k, st, out) { return id }
            guard st?.find(k) != nil, let m = sessionTab(k, st) else { return nil }
            out.append(m)
            return m.id
        }
        switch front {
        case .session, .tab: break
        case .project(let id):
            if let p = st?.project(id) { out.append(TabModel(id: "view:project", name: p.name, sub: nil, split: false, active: true, tip: p.name, dot: "idle")) }
        case .page(let k, let name):
            var m = TabModel(id: "view:page", name: name, sub: nil, split: false, active: true, tip: name, dot: "tx3")
            if k.hasPrefix("review:") {
                m.after = beside(String(k.dropFirst(7)))
                // "Review" over its branch, as the Electron app's tab (NAV-004).
                if let b = st?.find(String(k.dropFirst(7)))?.session.worktree?["branch"] as? String {
                    m.sub = b.hasPrefix("ravenry/") ? String(b.dropFirst(8)) : b
                }
            }
            out.append(m)
        case .start: out.append(TabModel(id: "view:start", name: t("start.title"), sub: nil, split: false, active: true, tip: t("start.title"), dot: "tx3"))
        case .brief(let pid, let k):
            var m = TabModel(id: "view:brief", name: t("brief.title"), sub: st?.project(pid)?.name, split: false, active: true, tip: t("brief.title"), dot: "tx3")
            if k.contains("/") { m.after = beside(k) }
            out.append(m)
        }
        return out
    }

    /// A press on a session's tab: that session, as the sidebar opens it.
    private func selectViewTab(_ id: String) {
        let k = String(id.dropFirst(5))
        guard k.contains("/") else { return }
        topLevel { $0.pickSession(k, why: "tab") }
    }

    /// The x on a tab that is not a pane's: a session's tab goes (the
    /// session goes on; pinned, it is unpinned), the view in front goes back.
    private func closeViewTab(_ id: String) {
        let k = String(id.dropFirst(5))
        // The review's x: back to its session (NAV-004), as the Electron app's.
        if id == "view:page", case .page(let pk, _) = front, pk.hasPrefix("review:") {
            let sk = String(pk.dropFirst(7))
            log.append("review \(sk): closed to its session")
            topLevel { $0.pickSession(sk, why: "review closed") }
            return
        }
        guard k.contains("/") else { back(); return }
        sessionTabs.removeAll { $0 == k }
        if pinned.contains(k) { togglePin(k) }
        log.append("session tab \(k): closed")
        if front == .session(k) { back() } else { render() }
    }

    // MARK: the menus' commands

    @objc func menuNewSession(_ sender: Any?) { openStart(nil) }
    @objc func menuToggleSidebar(_ sender: Any?) { toggleSidebar() }
    @objc func menuTogglePanel(_ sender: Any?) { togglePanel() }
    @objc func validateMenuItem(_ item: NSMenuItem) -> Bool {
        if item.action == #selector(menuToggleSidebar(_:)) { item.title = sideHidden ? t("side.show") : t("side.hide") }
        return true
    }

    // MARK: toasts

    /// The toast's button (Undo, Show), for the self-test.
    var toastButton: RButton? { toastView.button }
    /// Every button of the toast (Undo and Show), for the self-test.
    var toastButtons: [RButton] { toastView.buttons }

    func toast(_ text: String, action: (String, () -> Void)? = nil, icon: String? = nil) {
        toast(text, actions: action.map { [$0] } ?? [], icon: icon)
    }
    /// A toast, said on the view in front. `key` names what it is about (a
    /// newer one with the same key replaces it); `seconds` with actions: at
    /// least 12 (infinity: until pressed). `icon`: a shared icon before the words, in --ok ("check-c": all back).
    func toast(_ text: String, actions: [(String, () -> Void)], key: String? = nil, seconds: Double? = nil, icon: String? = nil) {
        guard !closed else { return }
        log.append("toast \(text)")
        toastView.show(text, actions: actions, key: key, seconds: seconds, icon: icon, at: viewKey, in: root)
    }

    /// The toasts on screen now, oldest first, for the self-test.
    var toastTexts: [String] { toastView.items.map(\.text) }
    /// The toasts' stack itself, for the self-test.
    var toastStack: ToastView { toastView }

    /// The view in front as one key: a toast belongs to the view it was said on.
    private var viewKey: String {
        if case .tab = front { return "tab:\(ws.active?.id ?? "")" }
        return "\(front)"
    }
    private var lastViewKey = ""
    /// What a page said after the person left it, kept for when they come back (with OK).
    private var kept: [ObjectIdentifier: [String]] = [:]

    /// A page's toast: said when the page is in front, else kept for it.
    private func toaster(_ v: NSView) -> (String) -> Void {
        { [weak self, weak v] s in
            guard let self, let v else { return }
            if self.root.middle !== v || v.isHidden { self.keep(s, for: v) } else { self.toast(s) }
        }
    }
    private func keep(_ s: String, for v: NSView) {
        var l = kept[ObjectIdentifier(v)] ?? []
        if !l.contains(s) { l.append(s) }
        kept[ObjectIdentifier(v)] = l
        log.append("toast kept for later: \(s)")
    }
    private func showKept(for v: NSView) {
        guard let l = kept.removeValue(forKey: ObjectIdentifier(v)), !l.isEmpty else { return }
        toast(l.joined(separator: " "), actions: [(t("toast.ok"), {})], key: "kept")
    }

    /// The view in front changed: plain toasts said elsewhere go, and the
    /// question of the session now in front (the person is looking at it).
    private func toastsFollow() {
        let k = viewKey
        if k != lastViewKey {
            lastViewKey = k
            toastView.dropSaidElsewhere(k)
        }
        if let fk = frontKey { toastView.drop(key: "needs:\(fk)") }
    }
}

/// The toasts at the top right of the terminal, under its pane's head (app.ts
/// showToast, app.css .toast; at the window's bottom they covered the input
/// line, 2026-11-26, "on mac the notifications cover the typing area"):
/// up to three, the newest last. A plain one goes after 5 s and
/// when the person moves to another view; one with an action (Show, Undo)
/// stays at least 12 s (Undo a minute), with an x. The pointer over them
/// pauses their time, and they get 2 s more once it leaves (2026-11-07,
/// "Didnt have time to click it"). A newer one with the same key (a
/// session's question, the decisions) replaces the older.
final class ToastView: Flipped {
    final class Item: Box {
        let key: String
        let text: String
        let plain: Bool
        /// The view it was said on (Board.viewKey).
        let at: String
        let seconds: Double
        var left: Double
        var since = Date()
        var timer: Timer?
        var buttons: [RButton] = []
        /// Its words and its row; the row's width besides the words; the words' width now.
        var words: NSTextField?
        var row: NSStackView?
        var besides: CGFloat = 0
        var wordsMax: CGFloat = 520
        init(key: String, text: String, plain: Bool, at: String, seconds: Double) {
            self.key = key; self.text = text; self.plain = plain; self.at = at; self.seconds = seconds; left = seconds
            super.init(fill: "card2", radius: 9)
        }
        required init?(coder: NSCoder) { fatalError() }
        /// Its words wrapped to fit `width` (520 pt at most, a narrow window less).
        func fit(_ width: CGFloat) {
            guard let l = words, let st = row else { return }
            let m = min(520, max(120, (width - besides).rounded(.down)))
            if m == wordsMax { return }
            wordsMax = m
            l.preferredMaxLayoutWidth = m
            st.frame.size = st.fittingSize
            frame.size = st.fittingSize
        }
        override func updateLayer() {
            super.updateLayer()
            // box-shadow: 0 10px 30px rgba(0,0,0,.35)
            guard let l = layer else { return }
            l.shadowColor = NSColor.black.cgColor
            l.shadowOpacity = 0.35
            l.shadowRadius = 15
            l.shadowOffset = CGSize(width: 0, height: -10)
            l.masksToBounds = false
        }
    }

    private(set) var items: [Item] = []
    private var hovering = false
    /// The newest toast's words.
    var text: String { items.last?.text ?? "" }
    /// The buttons of the newest toast that has any (Undo, Show), for the self-test.
    var buttons: [RButton] { items.last { !$0.buttons.isEmpty }?.buttons ?? [] }
    var button: RButton? { buttons.first }

    init() {
        super.init(frame: .zero)
        wantsLayer = true
        layer?.masksToBounds = false
        isHidden = true
    }
    required init?(coder: NSCoder) { fatalError() }

    func show(_ s: String, actions: [(String, () -> Void)], key: String?, seconds: Double?, icon: String? = nil, at: String, in root: NSView) {
        let plain = actions.isEmpty
        let k = key ?? (plain ? "plain" : "say:\(s)")
        for i in items where i.key == k { drop(i) }
        let secs = plain ? (seconds ?? 5) : max(seconds ?? 12, 12)
        let item = Item(key: k, text: s, plain: plain, at: at, seconds: secs)
        let l = label(s, Fonts.pt(12.5), "tx", lines: 2)
        l.preferredMaxLayoutWidth = 520
        var parts: [NSView] = icon.map { [Icon($0, "ok", size: 14), l] } ?? [l]
        item.buttons = actions.map { name, run in RButton(name, .link) { [weak self, weak item] in if let item { self?.drop(item) }; run() } }
        parts += item.buttons as [NSView]
        // An x on a toast with an action only (a plain one goes by itself).
        if !plain {
            let x = RButton(t("toast.dismiss"), .icon, small: true, icon: "close")
            x.removeConstraints(x.constraints.filter { $0.firstAttribute == .width || $0.firstAttribute == .height })
            x.widthAnchor.constraint(equalToConstant: 20).isActive = true
            x.heightAnchor.constraint(equalToConstant: 20).isActive = true
            x.run = { [weak self, weak item] in if let item { self?.drop(item) } }
            parts.append(x)
        }
        let st = hstack(parts, spacing: 12, insets: NSEdgeInsets(top: 9, left: 14, bottom: 9, right: 14))
        item.addSubview(st)
        st.frame.size = st.fittingSize
        item.frame.size = st.fittingSize
        item.words = l
        item.row = st
        item.besides = st.fittingSize.width - l.fittingSize.width
        item.setAccessibilityElement(true)
        item.setAccessibilityRole(.group)
        item.setAccessibilityLabel(s)
        items.append(item)
        addSubview(item)
        // At most three at once: the oldest goes.
        while items.count > 3 { drop(items[0]) }
        if superview !== root { root.addSubview(self, positioned: .above, relativeTo: nil) }
        isHidden = false
        place(in: root)
        run(item)
        NSAccessibility.post(element: item, notification: .announcementRequested, userInfo: [.announcement: s, .priority: NSAccessibilityPriorityLevel.medium.rawValue])
    }

    private func run(_ i: Item) {
        guard i.seconds.isFinite, !hovering, i.timer == nil else { return }
        i.since = Date()
        i.timer = Timer.scheduledTimer(withTimeInterval: i.left, repeats: false) { [weak self, weak i] _ in if let i { self?.drop(i) } }
    }
    private func pause(_ i: Item) {
        guard let tm = i.timer else { return }
        tm.invalidate()
        i.timer = nil
        i.left = max(0, i.left - Date().timeIntervalSince(i.since))
    }

    func drop(_ i: Item) {
        i.timer?.invalidate()
        i.timer = nil
        items.removeAll { $0 === i }
        i.removeFromSuperview()
        if items.isEmpty { isHidden = true; hovering = false } else if let r = superview { place(in: r) }
    }
    func drop(key: String) { for i in items where i.key == key { drop(i) } }
    /// Plain toasts and kept ones said on another view than `here`.
    func dropSaidElsewhere(_ here: String) { for i in items where (i.plain || i.key == "kept") && i.at != here { drop(i) } }
    func clear() { for i in items { drop(i) } }

    /// The stack at the top right of the terminal: under the head of the
    /// pane at the stage's top right (Design.headHeight + 10), 14 pt in from
    /// its right edge, each toast right-aligned, the newest last; a page in
    /// front, the top right of the page. Its words wrap to the room there
    /// is, and it never reaches that pane's last six rows (the prompt and the
    /// input line), its cursor's line (a shell's prompt at the top) with the
    /// rows drawn under it (a session's status lines, its frame short of the
    /// bottom: TerminalView.promptRows) nor the
    /// phone card: the older toasts that do not fit wait hidden, the newest
    /// always shows.
    func place(in root: NSView) {
        guard superview === root, !isHidden else { return }
        root.addSubview(self, positioned: .above, relativeTo: nil)
        let area = ToastView.area(in: root)
        for i in items { i.fit(area.width) }
        var shown: [Item] = []
        var used: CGFloat = 0
        for i in items.reversed() {
            let add = i.frame.height + (shown.isEmpty ? 0 : 8)
            if !shown.isEmpty && used + add > area.height { break }
            shown.insert(i, at: 0)
            used += add
        }
        for i in items { i.isHidden = !shown.contains { $0 === i } }
        let w = shown.map(\.frame.width).max() ?? 0
        var y: CGFloat = 0
        for i in shown {
            i.setFrameOrigin(NSPoint(x: w - i.frame.width, y: y))
            y += i.frame.height + 8
        }
        frame = NSRect(x: area.maxX - w, y: area.minY, width: w, height: max(0, y - 8))
    }

    /// Where the stack may lie, in the root's points: see place(in:).
    static func area(in root: NSView) -> NSRect {
        guard let rv = root as? RootView else { return root.bounds.insetBy(dx: 14, dy: 12) }
        var r = root.bounds, top = r.minY + 12, bottom = r.maxY - 12
        if let mv = rv.middle, mv.superview != nil, !mv.isHiddenOrHasHiddenAncestor {
            r = mv.convert(mv.bounds, to: root)
            top = r.minY + (rv.wideMiddle ? Design.stripHeight : 0) + 12
            bottom = r.maxY - 12
        } else if let stage = rv.stage {
            r = stage.convert(stage.bounds, to: root)
            top = r.minY + 12
            bottom = r.maxY - 12
            // The pane at the stage's top right: the rightmost of the top row.
            let shown = (rv.workspace?.boxes.values.map { $0 } ?? []).filter { $0.window != nil && !$0.isHiddenOrHasHiddenAncestor }
                .map { ($0, $0.convert($0.bounds, to: root)) }
            if let first = shown.min(by: { ($0.1.minY.rounded(), -$0.1.maxX) < ($1.1.minY.rounded(), -$1.1.maxX) }) {
                let (b, pr) = first
                r = pr
                top = pr.minY + (b.showsHead ? Design.headHeight : 0) + 10
                bottom = (ToastView.typing(b, in: root)?.minY ?? pr.maxY) - 8
                // The line being typed higher up (a shell's prompt at the top, a session's frame short
                // of the bottom, its status lines under it, 2026-11-30): the larger side of it.
                let cur = b.term.convert(b.term.promptRows, to: root)
                let lo = cur.minY - 8, hi = cur.maxY + 8
                if hi > top && lo < bottom {
                    if lo - top >= bottom - hi { bottom = lo } else { top = hi }
                }
            }
        }
        var left = r.minX + 14
        let right = r.maxX - 14
        // The phone card beside it: narrower words, else above the card.
        for v in root.subviews where v is PhoneCard && !v.isHidden {
            let c = v.frame
            guard c.minY < bottom, c.maxY > top, c.maxX > left else { continue }
            if right - (c.maxX + 8) >= 240 { left = c.maxX + 8 } else { bottom = min(bottom, c.minY - 8) }
        }
        return NSRect(x: left, y: top, width: max(0, right - left), height: max(0, bottom - top))
    }

    /// A pane's last six rows, where the prompt and the input line are, in the root's points.
    static func typing(_ b: PaneBox, in root: NSView) -> NSRect? {
        let t = b.term, rd = t.renderer
        guard t.window != nil else { return nil }
        let cell = rd.fonts.cellHeight / rd.fonts.scale
        let rows = rd.grid(for: t.bounds.size).rows
        let tr = t.convert(t.bounds, to: root)
        let y = tr.minY + rd.padding + CGFloat(max(0, rows - 6)) * cell
        return NSRect(x: tr.minX, y: y, width: tr.width, height: tr.maxY - y)
    }

    // The pointer over the toasts pauses them; once it leaves, at least 2 s more.
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        trackingAreas.forEach(removeTrackingArea)
        addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self))
    }
    override func mouseEntered(with e: NSEvent) { hover(true) }
    override func mouseExited(with e: NSEvent) { hover(false) }
    /// The pointer came over the toasts or left them (the self-test calls it too).
    func hover(_ on: Bool) {
        hovering = on
        if on { items.forEach(pause) } else { for i in items { i.left = max(i.left, 2); run(i) } }
    }
}

