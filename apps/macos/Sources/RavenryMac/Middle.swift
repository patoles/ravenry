// What the middle shows when it is not a tab's terminal, as the Electron
// app draws it (apps/desktop/src/renderer/app.ts renderElsewhere,
// renderProject, renderStart; app.css .elsewhere, .pa):
//
// - a session in cmux, iTerm2 or Rex (or in a ravenryd this window does not
//   draw): read only, its screen from the hub's Live screen (GET /api/live)
//   or its transcript, with Open in <terminal> and Move here;
// - a session in a pane on another machine: live, its terminal drawn and
//   typed into through the hub's terminal stream (MachineTerm.swift);
// - a project no session runs in: its last conversation (GET
//   /api/project/last) with Continue this conversation (or Move here when it
//   is still open elsewhere), New session and Open brief;
// - New session: StartView.swift;
// - a page this window does not draw yet: a native placeholder naming it.

import AppKit

/// The middle's base: the terminal's background, a stack of its content,
/// and over it, when it was opened from another view, the link back there
/// ("‹ Brief"), as a page's head has it (InAppPage.backLink).
class MiddleView: Box, BackLinked {
    let content = StackScroll(spacing: 10, insets: NSEdgeInsets(top: 18, left: 22, bottom: 18, right: 22))
    private let sheet: Bool
    /// Where it was opened from: a bar over the content with its link (Board.showMiddle sets it).
    var backLink: (name: String, run: () -> Void)? {
        didSet { if oldValue?.name != backLink?.name { placeBack() } }
    }
    /// The link back, for the self-test.
    private(set) var backBtn: RButton?
    private var backBar: NSView?
    /// The bar's height (its link 8 under the top, as a page head's).
    static let backBarHeight: CGFloat = 38
    init(sheet: Bool = false) {
        self.sheet = sheet
        super.init(fill: sheet ? "sheet" : "term-bg")
        addSubview(content)
    }
    required init?(coder: NSCoder) { fatalError() }
    override func layout() {
        super.layout()
        let h = backBar == nil ? 0 : Self.backBarHeight
        backBar?.frame = NSRect(x: 0, y: 0, width: bounds.width, height: h)
        content.frame = NSRect(x: 0, y: h, width: bounds.width, height: max(0, bounds.height - h))
    }
    private func placeBack() {
        backBar?.removeFromSuperview()
        backBar = nil
        let oldBack = backBtn
        backBtn = nil
        if let l = backLink {
            let b = backButton(l.name, l.run, reusing: oldBack)
            let bar = hstack([b, spring()], spacing: 0, insets: NSEdgeInsets(top: 10, left: 14, bottom: 0, right: 14))
            bar.alignment = .top
            bar.translatesAutoresizingMaskIntoConstraints = true
            // On the terminal's background (a session's view): drawn in its light words in either look.
            if !sheet { bar.appearance = NSAppearance(named: .darkAqua) }
            addSubview(bar)
            backBar = bar
            backBtn = b
        }
        needsLayout = true
    }
}

private let termTx = NSColor(srgbRed: 0xD1 / 255, green: 0xD1 / 255, blue: 0xD6 / 255, alpha: 1)
private let termTx2 = NSColor(srgbRed: 0xA1 / 255, green: 0xA1 / 255, blue: 0xA8 / 255, alpha: 1)
private let termTx3 = NSColor(srgbRed: 0x8E / 255, green: 0x8E / 255, blue: 0x93 / 255, alpha: 1)

/// A session outside this window: read only.
final class OutsideView: MiddleView {
    private(set) var buttons: [String: RButton] = [:]
    private(set) var surface = ""
    private var entries: [[String: Any]]?
    private var timer: Timer?
    var hub: HubClient?
    var onOpen: ((HubProject, HubSession) -> Void)?
    var onMove: ((HubProject, HubSession) -> Void)?
    private var last: (HubProject, HubSession, String?)?
    var moving = Set<String>()
    /// The note under the head (what Move here does, or that it waits), for the self-test.
    private(set) var noteText: String?
    /// A session on a machine, live (MACH-006), and how its terminal view is made (Board.machineTermView).
    private(set) var live: MachineTerm?
    var makeTerm: (() -> TerminalView?)?
    /// Its files there, beside its terminal (docs/REMOTE.md, the files picture A): what it made, changed and was sent.
    private(set) var filesColumn: RemoteFilesColumn?
    /// Shells opened from its files column ("cd there in a new tab"): a pane each on its machine, in a file's folder, a
    /// tab beside the session's own over the terminal; `shownShell` the one in front (nil: the session's own pane).
    private(set) var shells: [(pane: String, title: String)] = []
    private(set) var shownShell: String?
    private(set) var shellLog: [String] = []

    /// Shows the session; `why` says why its pane is not drawn here (another ravenryd).
    func show(_ p: HubProject, _ s: HubSession, why: String?) {
        // On a machine, in a ravenryd pane, with the board to reach it through: its terminal, live.
        if let m = s.machine ?? p.machine, let pane = s.pane, let base = hub?.base, let make = makeTerm {
            showLive(p, s, machine: m, pane: pane, base: base, make: make)
            return
        }
        closeLive()
        endedHere = false
        if surface != s.surfaceId { entries = nil; surface = s.surfaceId; follow() }
        last = (p, s, why)
        draw()
    }

    func stop() { timer?.invalidate(); timer = nil; surface = ""; drawnSig = ""; closeLive() }

    /// It left the board while in front (Board: "That session has ended."): its last words stay,
    /// with Continue this conversation, which picks it up in a pane here (app.ts renderElsewhere, ended).
    private(set) var endedHere = false
    func ended() {
        timer?.invalidate(); timer = nil
        closeLive()
        endedHere = true
        draw()
    }

    // MARK: a session on a machine, live

    private func showLive(_ p: HubProject, _ s: HubSession, machine m: String, pane own: String, base: URL, make: @escaping () -> TerminalView?) {
        timer?.invalidate(); timer = nil
        // Another session: its own tabs only.
        if surface != s.surfaceId { shells = []; shownShell = nil }
        surface = s.surfaceId
        last = (p, s, nil)
        let pane = shownShell ?? own
        if live?.pane != pane || live?.machine != m {
            closeLive()
            let lt = MachineTerm(pane: pane, machine: m)
            live = lt
            lt.onChange = { [weak self, weak lt] in
                guard let self, let lt, self.live === lt else { return }
                if let v = lt.view, v.superview !== self { self.addSubview(v) }
                self.drawLive()
                self.needsLayout = true
                self.layoutSubtreeIfNeeded()
                lt.resume()
                // Live (again): its terminal takes the keyboard, unless the person types in a field elsewhere.
                let typing = (self.window?.firstResponder as? NSTextView).map { $0.isEditable && !$0.isDescendant(of: self) } ?? false
                if lt.state == "live", let v = lt.view, !self.isHiddenOrHasHiddenAncestor, !typing { self.window?.makeFirstResponder(v) }
            }
            lt.open(hub: base, make: make)
        }
        let col = filesColumn ?? RemoteFilesColumn()
        if filesColumn == nil { filesColumn = col; col.translatesAutoresizingMaskIntoConstraints = true; addSubview(col) }
        col.hub = hub
        col.follow(key: "\(p.id)/\(s.surfaceId)", machine: m)
        col.onShell = { [weak self] folder, rel in self?.openShell(folder, rel: rel) }
        drawLive()
    }

    /// cd there in a new tab: a shell on the session's machine in that folder (POST /api/desk/shell), in front as a tab
    /// beside the session's own.
    func openShell(_ folder: String, rel: String) {
        guard let (p, s, _) = last, let h = hub else { return }
        shellLog.append("open \(folder)")
        h.post("/api/desk/shell", ["key": "\(p.id)/\(s.surfaceId)", "folder": folder]) { [weak self] code, j in
            guard let self else { return }
            guard code == 200, let pane = j["pane"] as? String else { self.shellLog.append("refused \(code): \(j["error"] as? String ?? "")"); return }
            self.shellLog.append("opened \(pane)")
            self.shells.append((pane, rel))
            self.showTab(pane)
        }
    }

    /// A tab in front: a shell (its pane) or the session's own (nil).
    func showTab(_ pane: String?) {
        guard let (p, s, _) = last else { return }
        shownShell = pane
        show(p, s, why: nil)
    }

    private func closeLive() {
        filesColumn?.stop()
        filesColumn?.removeFromSuperview()
        filesColumn = nil
        guard let lt = live else { return }
        live = nil
        lt.close()
        needsLayout = true
    }

    /// Connect again after it failed or ended.
    func liveAgain() {
        guard let (p, s, _) = last, let lt = live else { return }
        live = nil
        lt.close()
        show(p, s, why: nil)
    }

    private func drawLive() {
        guard let (p, s, _) = last, let lt = live else { return }
        drawnSig = ""
        buttons = [:]
        let title = label(s.topic ?? p.name, Fonts.pt(15, Fonts.w650))
        title.textColor = NSColor(srgbRed: 0xF2 / 255, green: 0xF2 / 255, blue: 0xF4 / 255, alpha: 1)
        let folder = p.folderShort.map { ", in \($0)" } ?? ""
        let sub = label(t("mach.liveSub", ["machine": lt.machine, "folder": folder]), Fonts.pt(13), "tx2"); sub.textColor = termTx2
        var rows: [NSView] = [vstack([title, sub], spacing: 3)]
        // Its shells opened from the files column: a tab each beside the session's own.
        if !shells.isEmpty {
            let own = RButton(s.topic ?? p.name, shownShell == nil ? .normal : .ghost, small: true) { [weak self] in self?.showTab(nil) }
            buttons["tab:session"] = own
            var tabs: [NSView?] = [own]
            for sh in shells {
                let b = RButton(t("desk.traceShellTab", ["folder": sh.title, "machine": lt.machine]), shownShell == sh.pane ? .normal : .ghost, small: true) { [weak self] in self?.showTab(sh.pane) }
                b.lead = "shell"
                buttons["tab:\(sh.pane)"] = b
                tabs.append(b)
            }
            rows.append(hstack(tabs + [spring()], spacing: 6))
        }
        switch lt.state {
        case "connecting":
            let l = label(t("mach.liveConnecting", ["machine": lt.machine]), Fonts.pt(12.5), "tx3"); l.textColor = termTx3
            rows.append(l)
        case "reconnecting":
            // The last screen stays under it; it connects again by itself (MACH-011).
            let l = label(lt.why, Fonts.pt(12.5), "tx3", lines: 2); l.textColor = termTx3
            rows.append(l)
        case "failed", "ended":
            let l = label(lt.why, Fonts.pt(12.5), "you", lines: 3)
            let again = RButton(t("mach.liveAgain"), .normal) { [weak self] in self?.liveAgain() }
            buttons["liveAgain"] = again
            rows.append(hstack([l, again, spring()], spacing: 10))
        default: break
        }
        noteText = nil
        content.set(rows)
        lt.view?.isHidden = lt.state != "live" && lt.state != "reconnecting"
        needsLayout = true
    }

    override func layout() {
        super.layout()
        guard let lt = live, let v = lt.view, v.superview === self else { return }
        // The head over the terminal, the terminal in the rest (as a tab's pane, its own padding).
        let top = content.frame.minY
        let headH = min(140, ceil(content.stack.fittingSize.height) + 28)
        content.frame = NSRect(x: 0, y: top, width: bounds.width, height: headH)
        // Its files beside the terminal on a wide enough window (RemoteFilesColumn.width, the terminal keeps the rest).
        let colW: CGFloat = filesColumn != nil && bounds.width >= 900 ? RemoteFilesColumn.width : 0
        filesColumn?.isHidden = colW == 0
        filesColumn?.frame = NSRect(x: bounds.width - colW - 8, y: top + headH, width: colW, height: max(0, bounds.height - top - headH - 8))
        let r = NSRect(x: 8, y: top + headH, width: max(0, bounds.width - 16 - (colW > 0 ? colW + 8 : 0)), height: max(0, bounds.height - top - headH - 8))
        if v.frame != r { v.frame = r }
    }

    private func follow() {
        timer?.invalidate()
        let read = { [weak self] in
            guard let self, !self.surface.isEmpty, let h = self.hub else { return }
            let sf = self.surface
            h.get("/api/live?surface=\(sf.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? sf)") { [weak self] code, j in
                guard let self, self.surface == sf, code == 200, let e = j["entries"] as? [[String: Any]] else { return }
                self.entries = e
                self.draw()
            }
        }
        read()
        timer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: true) { _ in read() }
    }

    /// What the last draw showed, its screen aside: drawn again only when that changed, never for a hub state whose
    /// changes it does not show (when its screen was read, the session's memory) (2026-12-12, "Ravenry is getting very
    /// slow": every state drew its up to 400 lines again). Its screen alone changed: that one label's words.
    private var drawnSig = ""
    private weak var screenLabel: NSTextField?
    private var screenGap: NSLayoutConstraint?

    private func draw() {
        guard let (p, s, why) = last else { return }
        let out = s.outside
        let open = !endedHere && ((out?["open"] as? Bool) ?? true)
        let ended = endedHere || (out != nil && !open)
        // Its screen is what it shows (no transcript read, not ended): its words apart from the rest.
        let screenShown = !ended && (entries?.isEmpty ?? true) && !s.screen.isEmpty
        var sr = s.raw, pr = p.raw
        for x in ["screenAt", "memKb", "screen"] { sr[x] = nil }
        pr["sessions"] = nil
        let sig = DeskView.sigOf([sr, pr, why ?? "", endedHere, moving.sorted(), entries ?? [], screenShown, Int(bounds.width), Assistants.can(Assistants.prefixed(s.assistant ?? "claude"), "resume")] as [Any])
        if sig == drawnSig {
            guard screenShown, let l = screenLabel, l.window === window else { return }
            let text = s.screen.joined(separator: "\n")
            if l.stringValue == text { return }
            let atBottom = content.contentView.bounds.maxY >= (content.documentView?.frame.height ?? 0) - 40
            l.stringValue = text
            if let g = screenGap { g.constant = max(0, content.bounds.height - (content.stack.fittingSize.height - g.constant)) }
            content.stack.layoutSubtreeIfNeeded()
            if atBottom, let d = content.documentView { content.contentView.scroll(to: NSPoint(x: 0, y: max(0, d.frame.height - content.contentView.bounds.height))) }
            return
        }
        drawnSig = sig
        screenLabel = nil
        buttons = [:]
        let m = s.machine ?? p.machine
        let whereName = m.map { "a terminal on \($0)" } ?? s.termName ?? "another terminal"
        let fromName = why != nil ? "the other ravenryd" : whereName
        let folder = p.folderShort.map { ", in \($0)" } ?? ""
        let sub = ended ? t("else.ran", ["where": whereName, "folder": folder]) : t("else.runs", ["where": whereName, "folder": folder])
        let title = label(s.topic ?? p.name, Fonts.pt(15, Fonts.w650))
        title.textColor = NSColor(srgbRed: 0xF2 / 255, green: 0xF2 / 255, blue: 0xF4 / 255, alpha: 1)
        let subL = label(sub, Fonts.pt(13), "tx2", lines: 2); subL.textColor = termTx2
        var acts: [NSView?] = []
        if !ended, m == nil, let term = s.term, ["cmux", "iterm", "iterm2", "rex"].contains(term.lowercased()) || s.termName != nil, why == nil {
            let b = RButton(t("else.open", ["where": whereName]), .normal) { [weak self] in self?.onOpen?(p, s) }
            buttons["open"] = b
            acts.append(b)
        }
        // An assistant the hub lists that can resume a conversation (the registry's caps.resume).
        let kindOk = Assistants.can(Assistants.prefixed(s.assistant ?? "claude"), "resume")
        // In a terminal outside Ravenry, or in a pane of a ravenryd this window
        // does not draw (an older one after an update): Move here ends it there
        // and resumes it in a pane of this window's daemon (POST /api/sessions/move).
        let movable = out != nil || (why != nil && m == nil) || endedHere
        // Outside Ravenry it resumes only while open there, when the hub says it can, or once it ended (renderElsewhere's canResume).
        let resumable = out == nil || open || endedHere || (out?["resumable"] as? Bool ?? false)
        let canResume = movable && s.sessionId != nil && kindOk && resumable
        let waiting = s.moving?["waiting"] as? Bool ?? false
        if movable {
            let busy = moving.contains(s.sessionId ?? "")
            let w = s.moving?["waiting"] as? Bool ?? false
            // Ended there: nothing to move, the conversation goes on here (Continue).
            let b = RButton(w ? t("move.waiting", ["who": Assistants.short(s.assistant), "other": fromName]) : busy ? t("move.moving") : ended ? t("project.continue") : t("move.here"),
                            canResume && !w ? .primary : .normal) { [weak self] in self?.onMove?(p, s) }
            b.isEnabled = canResume && !busy && !w
            buttons["move"] = b
            acts.append(b)
        }
        // The words take the free width, so Open in and Move here sit at the row's right end (.else-head).
        title.lineBreakMode = .byTruncatingTail
        for l in [title, subL] {
            l.setContentCompressionResistancePriority(.init(200), for: .horizontal)
            // Neither line pulls the column narrower than the other needs (both are as wide as the column).
            l.setContentHuggingPriority(.init(1), for: .horizontal)
        }
        let words = vstack([title, subL], spacing: 4)
        words.setHuggingPriority(.init(1), for: .horizontal)
        words.setClippingResistancePriority(.init(200), for: .horizontal)
        let head = hstack([words, spring()] + acts, spacing: 16)
        head.alignment = .top
        var rows: [NSView] = [head]
        if canResume {
            // Waiting for its turn to end (amber, a clock), else what Move here does (green, a check).
            let who = Assistants.short(s.assistant)
            let text = waiting ? t("else.movesWhen", ["who": who, "where": fromName]) : ended ? t("else.continueNote") : open || why != nil ? t("else.moveNote", ["where": fromName]) : t("else.moveNoteEnded")
            let n = label(text, Fonts.pt(12.5, .medium), waiting ? "you" : "ok", lines: 2)
            noteText = text
            rows.append(hstack([Icon(waiting ? "clock" : "done", waiting ? "you" : "ok", size: 14), n], spacing: 7))
        } else { noteText = nil }
        if let w = why { let l = label(t("else.otherDaemon", ["why": w]), Fonts.pt(12.5), "you", lines: 3); rows.append(l) }
        if let c = s.cannot, s.terminal == false || entries == nil, open { let l = label(c, Fonts.pt(12.5), "tx3", lines: 3); l.textColor = termTx3; rows.append(l) }
        // Its screen when it has something on it; else its transcript.
        let cap: String
        var lines: [(String, String, NSColor)] = []
        // Ended: its transcript, never the last screen read as live (app.ts renderElsewhere, readable).
        if !ended, let e = entries, !e.isEmpty {
            cap = t("else.live", ["term": s.termName ?? "its terminal"])
            for x in e {
                let text = (x["l"] as? [String] ?? []).joined(separator: "\n")
                switch x["k"] as? String ?? "" {
                case "u": lines.append(("❯", text, NSColor(srgbRed: 0xF2 / 255, green: 0xF2 / 255, blue: 0xF4 / 255, alpha: 1)))
                case "c": lines.append(((x["orphan"] as? Bool ?? false) ? " " : "⏺", text, termTx))
                case "r": lines.append(("※", "recap: \(text)", termTx2))
                case "s": lines.append((x["g"] as? String ?? "✻", x["t"] as? String ?? "", termTx2))
                case "o": lines.append(("⎿", x["t"] as? String ?? "", termTx2))
                case "t":
                    // A tool: its name and argument, "+N lines" it printed; a batch line with "×N".
                    if let b = x["b"] as? String {
                        let n = (x["x"] as? NSNumber)?.intValue ?? 0
                        lines.append(("⏺", b + (n > 1 ? "  ×\(n)" : ""), termTx2))
                    } else {
                        let m = (x["m"] as? NSNumber)?.intValue ?? 0
                        lines.append(("⏺", "\(x["n"] as? String ?? "") \(x["a"] as? String ?? "")" + (m > 0 ? "  +\(m) line\(m > 1 ? "s" : "")" : ""), termTx2))
                    }
                default: lines.append((" ", text, termTx))
                }
            }
        } else if screenShown {
            cap = t("else.live", ["term": s.termName ?? "its terminal"])
            lines = [(" ", s.screen.joined(separator: "\n"), termTx)]
        } else {
            cap = t("else.transcript")
            for c in s.conversation {
                if let a = c["ask"] as? String { lines.append(("❯", a, NSColor.white)) }
                if let x = c["text"] as? String { lines.append(("⏺", x, termTx)) }
            }
        }
        // The discussion sits at the bottom of the middle (.else-disc), under a gap.
        let gap = NSView()
        gap.translatesAutoresizingMaskIntoConstraints = false
        let gapH = gap.heightAnchor.constraint(equalToConstant: 0)
        gapH.isActive = true
        rows.append(gap)
        let capL = label(cap, Fonts.pt(11, .semibold), "tx3"); capL.textColor = termTx3
        let capLine = Box(fill: nil); capLine.rawFill = NSColor(white: 1, alpha: 0.08)
        capLine.translatesAutoresizingMaskIntoConstraints = false
        capLine.heightAnchor.constraint(equalToConstant: 1).isActive = true
        rows.append(vstack([capL, capLine], spacing: 3))
        // Every row of its screen (the hub sends what is on it), up to the last 400.
        for (g, text, color) in lines.suffix(400) {
            let gl = label(g, Fonts.mono(12.5)); gl.textColor = termTx3
            gl.widthAnchor.constraint(equalToConstant: 16).isActive = true
            let tl = label(text, Fonts.mono(12.5), "tx", lines: 0, select: true); tl.textColor = color
            tl.preferredMaxLayoutWidth = max(200, bounds.width - 44 - 22)
            if screenShown { screenLabel = tl }
            let r = hstack([gl, tl], spacing: 6, insets: g == "❯" ? NSEdgeInsets(top: 5, left: 6, bottom: 5, right: 8) : NSEdgeInsetsZero); r.alignment = .top
            if g == "❯" {
                let b = boxed(r, fill: nil, radius: 6, insets: NSEdgeInsetsZero)
                b.rawFill = NSColor(white: 1, alpha: 0.06)
                rows.append(b)
            } else { rows.append(r) }
        }
        let atBottom = content.contentView.bounds.maxY >= (content.documentView?.frame.height ?? 0) - 40
        content.set(rows)
        gapH.constant = max(0, content.bounds.height - content.stack.fittingSize.height)
        screenGap = gapH
        content.stack.layoutSubtreeIfNeeded()
        if atBottom, let d = content.documentView { content.contentView.scroll(to: NSPoint(x: 0, y: max(0, d.frame.height - content.contentView.bounds.height))) }
    }
}

/// Why a project with no session is in its section (app.ts projectFacts):
/// a plan gate's question, who it waits on, working, idle for how long.
func projectFacts(_ p: HubProject) -> (group: String, text: String) {
    let state = p.s("state") ?? ""
    let g = ["you", "work", "wait", "idle"].contains(state) ? state : "idle"
    if let q = (p.raw["planGate"] as? [String: Any])?["question"] as? String, !q.isEmpty { return ("you", t("project.needsYouQ", ["q": q])) }
    switch g {
    case "wait": return (g, p.waitingOn.map { t("panel.waitingOn", ["who": $0]) } ?? t("panel.waitingOthers"))
    case "you": return (g, t("group.you"))
    case "work": return (g, t("panel.working"))
    default: return (g, When.ago(p.since).isEmpty ? t("panel.idle") : t("panel.idleFor", ["ago": When.ago(p.since)]))
    }
}

/// The state in words with its ring (.st).
func factLine(_ g: String, _ text: String, size: CGFloat = 13) -> NSView {
    let c = g == "idle" ? "tx2" : g
    let l = label(text, Fonts.pt(size, .semibold), c, lines: 3)
    l.preferredMaxLayoutWidth = 520
    let v = hstack([Icon("ring-\(g)", c, size: 14), l, spring()], spacing: 7)
    v.alignment = .top
    v.setAccessibilityElement(true)
    v.setAccessibilityLabel(text)
    return v
}

/// A project no session runs in: its last conversation.
final class ProjectPageView: MiddleView {
    private(set) var buttons: [String: RButton] = [:]
    private(set) var projectId = ""
    var hub: HubClient?
    var onContinue: ((HubProject, [String: Any]) -> Void)?
    var onMoveLast: ((HubProject, [String: Any]) -> Void)?
    var onNewHere: ((HubProject) -> Void)?
    var onBrief: ((HubProject) -> Void)?
    /// Write the brief, for a project that has none (BRIEF-006).
    var onWriteBrief: ((HubProject) -> Void)?
    var onShowSession: ((String) -> Void)?
    /// Show it: the conversation is open in a pane of this window (its tab in front); false when it has no such pane.
    var onShowPane: ((String) -> Bool)?
    /// A toast, said on the page (Revive, the folder, the assistant switch).
    var say: ((String) -> Void)?
    var busy = false
    /// The assistant switch while a flip waits for the board's state to agree (app.js ui.pas).
    private var pas: (pid: String, want: String, until: Date)?
    /// The switch drawn last, for the self-test.
    private(set) weak var assistantSwitch: NSSegmentedControl?
    /// The project drawn last (a redraw when the width moves the switch across, layout()).
    private var drawn: HubProject?
    private var reviving = false
    /// A Continue the hub refused: said under the buttons, and the last conversation asked again (it may be open somewhere now).
    var error: String? { didSet { if error != nil { asked = .distantPast } } }
    private var last: [String: Any]?
    private var loaded = false
    private var asked = Date.distantPast

    init() { super.init(sheet: true) }
    required init?(coder: NSCoder) { fatalError() }

    /// The project left the board while its page was in front (renderProject).
    func gone(_ id: String) {
        guard projectId == id else { return }
        buttons = [:]
        drawn = nil; pasBlock = nil
        let l = label(t("project.gone"), Fonts.pt(14, .semibold), "tx2")
        content.set(centred(vstack([l], spacing: 8)))
        setAccessibilityLabel(t("project.gone"))
    }

    /// Asks again for its last conversation (a Continue the hub refused because it is open somewhere).
    func reload(_ p: HubProject) { asked = .distantPast; show(p) }

    func show(_ p: HubProject) {
        if projectId != p.id { projectId = p.id; last = nil; loaded = false; error = nil; busy = false; asked = .distantPast }
        if Date().timeIntervalSince(asked) > 15 {
            asked = Date()
            hub?.get("/api/project/last?projectId=\(p.id.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? p.id)") { [weak self] code, j in
                guard let self, self.projectId == p.id else { return }
                self.last = code == 200 ? j["last"] as? [String: Any] : nil
                self.loaded = true
                // It turned out open in a terminal: the page now says where, with Show it or Move here, not the refusal.
                if self.error != nil, self.last?["openIn"] is [String: Any] { self.error = nil }
                self.draw(p)
            }
        }
        draw(p)
    }

    private func centred(_ v: NSView) -> [NSView] {
        let wrap = Flipped()
        wrap.translatesAutoresizingMaskIntoConstraints = false
        v.translatesAutoresizingMaskIntoConstraints = false
        wrap.addSubview(v)
        let top = max(24, (bounds.height - 260) / 2)
        NSLayoutConstraint.activate([v.centerXAnchor.constraint(equalTo: wrap.centerXAnchor), v.widthAnchor.constraint(equalToConstant: columnWidth),
                                     v.topAnchor.constraint(equalTo: wrap.topAnchor, constant: top), v.bottomAnchor.constraint(equalTo: wrap.bottomAnchor)])
        return [wrap]
    }

    func draw(_ p: HubProject) {
        buttons = [:]
        drawn = p
        pasBlock = nil
        let name = label(p.name, Fonts.pt(20, .bold))
        let facts = projectFacts(p)
        var head: [NSView?] = [name, folderView(p), factLine(facts.group, facts.text), assistantLine(p)]
        if let s = p.sessions.first(where: { !$0.handed }) {
            head.append(label(t("project.runsIn"), Fonts.pt(13)))
            let b = RButton(t("project.showSession"), .primary) { [weak self] in self?.onShowSession?("\(p.id)/\(s.surfaceId)") }
            buttons["show"] = b
            content.set(centred(vstack(head + [hstack([b, spring()], spacing: 0)], spacing: 14)))
            return
        }
        guard loaded else {
            content.set(centred(vstack(head + [label(t("project.looking"), Fonts.pt(13), "tx3")], spacing: 14)))
            return
        }
        let newHere = p.folder != nil && p.machine == nil
        var brief = p.brief != nil ? RButton(t("panel.openBrief"), .link) { [weak self] in self?.onBrief?(p) } : nil
        if let b = brief { buttons["brief"] = b }
        // No brief yet, with a folder of this Mac to hold one: Write the brief.
        let canWrite = p.brief == nil && p.folder != nil && p.machine == nil
        if canWrite { brief = RButton(t("project.writeBrief")) { [weak self] in self?.onWriteBrief?(p) }; buttons["writeBrief"] = brief }
        guard let l = last else {
            var acts: [NSView?] = []
            if newHere { let b = RButton(t("project.newHere"), .primary) { [weak self] in self?.onNewHere?(p) }; buttons["new"] = b; acts.append(b) }
            if p.brief != nil { let b = RButton(t("panel.openBrief")) { [weak self] in self?.onBrief?(p) }; buttons["brief"] = b; acts.append(b) }
            if canWrite { acts.append(brief) }
            acts.append(reviveButton(p))
            acts.append(spring())
            content.set(centred(vstack(head + [label(t("project.noEarlier"), Fonts.pt(13)), canWrite ? label(t("project.noBrief"), Fonts.pt(12.5), "tx3") : nil, buttonRow(acts, spacing: 10)], spacing: 14)))
            return
        }
        let who = Assistants.short(l["assistant"] as? String)
        let openIn = l["openIn"] as? [String: Any]
        let inRavenry = (openIn?["ravenry"] as? Bool ?? false) ? openIn?["pane"] as? String : nil
        let outside = openIn.flatMap { ($0["ravenry"] as? Bool ?? false) ? nil : ($0["name"] as? String ?? "another terminal") }
        // The title gives up its room first; the chip and when it stopped stay whole.
        let conv = vstack([
            hstack([yields(label(l["title"] as? String ?? "", Fonts.pt(13.5, Fonts.w650)), fill: false), assistantChip(who),
                    spring(), fixedLabel(t("project.stoppedAt", ["when": When.stopped(l["stoppedAt"] as? String)]), Fonts.pt(12, .medium), "tx3")], spacing: 8),
            (l["lastPrompt"] as? String).map { said(t("project.you"), $0, "tx") },
            (l["lastText"] as? String).map { said(who, $0, "tx2") },
        ], spacing: 10)
        var rows: [NSView?] = head + [boxed(conv, fill: "card", radius: 12, insets: NSEdgeInsets(top: 14, left: 16, bottom: 14, right: 16))]
        if let o = outside { rows.append(label(t("project.stillOpen", ["where": o]), Fonts.pt(12.5), "you")) }
        let main: RButton
        if let pane = inRavenry {
            // Open in a Ravenry pane already: a second copy would be refused, so it shows that one.
            main = RButton(t("project.showIt"), .primary) { [weak self] in
                guard let self else { return }
                if self.onShowPane?(pane) != true { self.error = t("project.notHere"); self.draw(p) }
            }
        } else if outside != nil {
            main = RButton(busy ? t("move.moving") : t("move.here"), .primary) { [weak self] in self?.onMoveLast?(p, l) }
        } else {
            main = RButton(busy ? t("project.continuing") : t("project.continue"), .primary) { [weak self] in self?.onContinue?(p, l) }
        }
        main.isEnabled = !busy
        buttons["continue"] = main
        var acts: [NSView?] = [main]
        if newHere { let b = RButton(t("project.newSession")) { [weak self] in self?.onNewHere?(p) }; buttons["new"] = b; acts.append(b) }
        acts.append(reviveButton(p))
        acts.append(spring())
        acts.append(brief)
        rows.append(buttonRow(acts, spacing: 10))
        if let e = error { rows.append(label(e, Fonts.pt(12.5), "bad", lines: 3)) }
        let cmd = (outside.map { t("project.movesIn", ["where": $0]) } ?? t("project.continuesIn")) + (l["command"] as? String ?? "") + t("project.inFolder", ["folder": l["folderShort"] as? String ?? ""])
        rows.append(label(cmd, Fonts.pt(11.5), "tx3", lines: 3))
        content.set(centred(vstack(rows, spacing: 14)))
    }

    // MARK: the folder in Finder (SESS-046), Revive (SESS-042), New sessions: (SESS-043)

    /// Its folder: on this Mac a link that opens it in Finder (app.js open-folder), else plain.
    private func folderView(_ p: HubProject) -> NSView? {
        guard let f = p.folderShort ?? p.folder else { return nil }
        guard p.folder != nil, p.machine == nil else { return label(f, Fonts.pt(13), "tx3") }
        let b = RButton(f, .link) { [weak self] in self?.openFolder(p) }
        b.titleSize = 13
        b.titleColor = "tx3"
        b.toolTip = t("project.openFolder")
        b.setAccessibilityHelp(t("project.openFolder"))
        buttons["folder"] = b
        return hstack([b, spring()], spacing: 0)
    }

    func openFolder(_ p: HubProject) {
        hub?.post("/api/project/open-folder", ["projectId": p.id]) { [weak self] code, j in
            if code != 200 { self?.noticeFailed(j["error"] as? String ?? "The board answered \(code).") }
        }
    }

    /// Revive from the brief: a new tab running the project's assistant on its brief; off with the reason. With no brief
    /// yet the hub starts one first (create.ensureBrief) and says so.
    private func reviveButton(_ p: HubProject) -> RButton? {
        guard p.machine == nil else { return nil }
        let who = Assistants.short(pasWant(p))
        let b = RButton(reviving ? t("project.continuing") : t("project.revive")) { [weak self] in self?.revive(p) }
        if p.folder == nil { b.isEnabled = false; b.toolTip = t("project.reviveNoFolder", ["name": p.name]) }
        else { b.isEnabled = !reviving; b.toolTip = t("project.reviveTip", ["who": who]) }
        buttons["revive"] = b
        return b
    }

    func revive(_ p: HubProject) {
        guard !reviving else { return }
        reviving = true
        draw(p)
        hub?.post("/api/project/revive", ["projectId": p.id]) { [weak self] code, j in
            guard let self else { return }
            self.reviving = false
            if self.projectId == p.id { self.draw(p) }
            guard code == 200 else { self.noticeFailed(j["error"] as? String ?? "The board answered \(code).", retry: { [weak self] in self?.revive(p) }); return }
            let started = (j["briefStarted"] as? String).map { $0 + " " } ?? ""
            self.say?(j["message"] as? String ?? started + t("project.revived", ["name": p.name]))
            // Its tab in front once the window has its pane.
            let sf = j["surfaceId"] as? String ?? ""
            let pane = sf.hasPrefix("ravenry:") ? String(sf.dropFirst(8)) : sf
            guard !pane.isEmpty else { return }
            func follow(_ n: Int) {
                if self.onShowPane?(pane) == true || n == 0 { return }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { follow(n - 1) }
            }
            follow(40)
        }
    }

    private func pasWant(_ p: HubProject) -> String {
        if let a = pas, a.pid == p.id, Date() < a.until { return a.want }
        return (p.raw["assistantWants"] as? String) ?? (p.raw["assistant"] as? String) ?? "claude"
    }

    /// "New sessions:" a segment per assistant the hub lists, by its name (Claude Code | Codex), saved at once (POST /api/project/assistant).
    /// When that does not fit the page's column (four assistants, a middle under about 490 points), "New sessions"
    /// on a line of its own and the switch the column's width under it, its segments equal and named by their
    /// short words (Claude | Codex | Antigravity | OpenCode), as the board's page has it (app.js fitPas).
    private func assistantLine(_ p: HubProject) -> NSView? {
        guard p.machine == nil, p.raw["unowned"] as? Bool != true else { return nil }
        let kinds = Assistants.list
        let block = !pasFitsInline(kinds, width: columnWidth)
        pasBlock = block
        let seg = NSSegmentedControl(labels: block ? kinds.map(\.short) : kinds.map(\.name), trackingMode: .selectOne, target: PopTarget.shared, action: #selector(PopTarget.segmented(_:)))
        seg.selectedSegment = kinds.firstIndex { $0.id == Assistants.kind(pasWant(p)) } ?? 0
        seg.controlSize = .small
        seg.setAccessibilityLabel(t("project.newSessions"))
        PopTarget.shared.run[ObjectIdentifier(seg)] = { [weak self, weak seg] in
            guard let seg, seg.selectedSegment >= 0, seg.selectedSegment < kinds.count else { return }
            self?.setAssistant(p, kinds[seg.selectedSegment].id)
        }
        assistantSwitch = seg
        let note = (p.raw["assistantNote"] as? String).map { " " + $0 } ?? ""
        let line: NSStackView
        if block {
            seg.segmentDistribution = .fillEqually
            line = vstack([label(t("project.newSessionsLine"), Fonts.pt(12.5), "tx3"), seg], spacing: 6)
        } else {
            line = hstack([label(t("project.newSessions"), Fonts.pt(12.5), "tx3"), seg, spring()], spacing: 8)
        }
        line.toolTip = t("project.assistantTip", ["name": p.name]) + note
        return line
    }

    /// The page's column: as wide as the middle less its margins, 200 to 560 points (centred).
    private var columnWidth: CGFloat { min(560, max(200, bounds.width - 48)) }
    /// The switch drawn last was the block form, for a redraw when the width moves it across.
    private(set) var pasBlock: Bool?
    private var pasInlineMemo: (key: String, width: CGFloat)?
    /// Do the label and a segment per assistant by its name fit the column on one line?
    private func pasFitsInline(_ kinds: [Assistant], width: CGFloat) -> Bool {
        let key = kinds.map(\.name).joined(separator: "|")
        if pasInlineMemo?.key != key {
            let s = NSSegmentedControl(labels: kinds.map(\.name), trackingMode: .selectOne, target: nil, action: nil)
            s.controlSize = .small
            let l = label(t("project.newSessions"), Fonts.pt(12.5), "tx3")
            pasInlineMemo = (key, ceil(l.fittingSize.width + 8 + s.fittingSize.width))
        }
        return pasInlineMemo!.width <= width
    }

    override func layout() {
        super.layout()
        // The width moved the switch across the line's room: draw the page again (once the layout is done).
        guard let b = pasBlock, let p = drawn, b == pasFitsInline(Assistants.list, width: columnWidth) else { return }
        pasBlock = nil
        DispatchQueue.main.async { [weak self] in
            guard let self, self.projectId == p.id, self.drawn?.id == p.id else { return }
            self.draw(self.drawn ?? p)
        }
    }

    func setAssistant(_ p: HubProject, _ kind: String) {
        guard pasWant(p) != kind else { return }
        pas = (p.id, kind, Date().addingTimeInterval(15))
        hub?.post("/api/project/assistant", ["projectId": p.id, "assistant": kind]) { [weak self] code, j in
            guard let self else { return }
            if code == 200 { self.pas = (p.id, kind, Date().addingTimeInterval(4)) }
            else {
                self.pas = nil
                let e = j["error"] as? String ?? "The board answered \(code)."
                self.noticeFailed(t("project.notSaved", ["why": e]))
            }
            if self.projectId == p.id { self.draw(p) }
        }
    }

    private func said(_ who: String, _ text: String, _ color: String) -> NSView {
        let w = label(who, Fonts.pt(12), "tx3")
        w.widthAnchor.constraint(equalToConstant: 52).isActive = true
        let x = label(text, Fonts.pt(12.5), color, lines: 4, select: true)
        x.preferredMaxLayoutWidth = 440
        let r = hstack([w, x], spacing: 10); r.alignment = .top
        return r
    }
}

/// A page this window does not draw yet: named, never a web view.
final class PlaceholderView: MiddleView {
    private(set) var page = ""
    init() { super.init(sheet: true) }
    required init?(coder: NSCoder) { fatalError() }
    func show(_ name: String) {
        page = name
        let a = label(t("page.notNative", ["page": name]), Fonts.pt(14, .semibold), "tx2")
        a.alignment = .center
        let b = label(t("page.notNativeHint"), Fonts.pt(12.5), "tx3")
        b.alignment = .center
        let s = vstack([a, b], spacing: 8)
        let wrap = Flipped()
        wrap.addSubview(s)
        s.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([s.centerXAnchor.constraint(equalTo: wrap.centerXAnchor), s.widthAnchor.constraint(equalToConstant: 420),
                                     s.topAnchor.constraint(equalTo: wrap.topAnchor, constant: max(40, bounds.height / 2 - 40)), s.bottomAnchor.constraint(equalTo: wrap.bottomAnchor)])
        content.set([wrap])
        setAccessibilityLabel(name)
    }
}
