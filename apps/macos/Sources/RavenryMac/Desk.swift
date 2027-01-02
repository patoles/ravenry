// The Desk (docs/DIRECTION.md, phase 1): the pieces of work, not the
// sessions, over the whole window. Its layout is the approved pictures'
// (the desk2 round: desk2-0-all-projects, desk2-1-desk-trace-folded); its
// colours, type, cards and buttons are Ravenry's.
//
// - One navigation everywhere (docs/NAVIGATION.md, the navigation picture
//   A): a top bar (the page's name, the plan usage, the model the work runs
//   on, "N calls wait for you", New work) and the sidebar (DeskSide.swift:
//   Desk, Talk, Ideas, Rules, Ship, Pages, then the projects grouped Needs
//   you, Working, Waiting on others and Idle, New project, Settings with
//   Open on). The sidebar is the same on every page the Desk shows: a
//   project picked there lights its row and filters the main column to that
//   project, in the same sections as the Desk; Esc or the Desk row shows
//   everything again. Ideas, Rules, Ship and a page Pages lists open under
//   it (the board's page view for the Desk, Board.deskFiles).
// - The main column: Your calls (answered here, through the checkpoint
//   answer path every card uses), Ready to accept (Accept), Moving (one line
//   each, with its model), Accepted today, Idle, and Trace folded at the
//   bottom. A piece of work, a call or a session selected opens its detail
//   beside the list (intent, done-when with its proof, limits, the call,
//   Accept); a piece of work that waits on another says so in a chip.
// - Trace opens the piece of work's real panes: the board as it is today,
//   with "Back to the work" under the tabs (Board.openTrace).
//
// - Live sessions (the desk3 picture A): a session of no piece of work is
//   folded into the sections, once, where the board's sidebar puts it (the
//   hub's one classification, server/sidebar.mjs, sent as state.desk), so
//   the Desk and the board never disagree. Needs you, under Your calls,
//   answered in place: a question in its chat or a dialog open in its tab,
//   its answers as buttons when the hub can tell them apart, else a reply
//   field; a session that finished its turn and handed back, a "Back to
//   you" card with its recap and a reply field; the person's own reply half
//   typed in its prompt, its draft with Send and Clear (POST
//   /api/desk/draft). Each typed into its session (POST /api/desk/reply).
//   Working, under Moving with a dashed "no done-when" tag; Waiting on
//   others, its own small section, with what it waits on; Idle, the
//   board's, idle for days folded into one line. Selected, its detail says
//   what it is, its Now line, a field to say something to it, why it cannot
//   be accepted, and offers a done-when: Give it a done-when asks the
//   session to draft one (the desk5 picture A), its outcome and checks come
//   back as lines the person edits (or writes themselves), then Set these
//   checks makes it a piece of work. The projects column takes each project's
//   status from the sidebar too (Needs you, Working, Waiting on others in
//   the board's purple, then Idle with how long, then Quiet), and "N wait
//   for you" is the board's Needs you count.
//
// The Desk decides nothing: it reads state.works, state.desk and
// state.checkpoints (hub/server/works.mjs) and posts the person's answers,
// replies, Accept, Reopen, the ask for a done-when and Set these checks.

import AppKit
import QuartzCore

/// What the Desk needs from the board.
struct DeskHost {
    var hub: HubClient
    /// Today's board in front (the Desk goes).
    var toBoard: () -> Void
    /// Trace opened: a piece of work's panes (nil: the board as it is).
    var trace: (HubWork?) -> Void
    /// A pick's pictures side by side (the board's picker).
    var openPicker: (String) -> Void
    /// A session on the board ("<project>/<surface>").
    var openSession: (String) -> Void
    var toast: (String) -> Void
    /// The context a checkpoint card needs (a secret, a drive: drawn as the panel draws them).
    var cardCtx: () -> CardCtx?
    /// New work (NewWork.swift).
    var newWork: (String?) -> Void
    /// Settings on a tab (the checker's menu: "checker"; the sidebar's foot: "behavior").
    var openSettings: (String) -> Void
    /// New project (the sidebar's last row).
    var newProject: () -> Void = {}
    /// Where the window opens ("desk" or "projects", Settings, Behavior), for the sidebar's foot.
    var openOn: () -> String = { "desk" }
    /// A page file shown under the sidebar (Ideas, Rules, Ship, a page Pages lists): the board's page view for the Desk,
    /// showing that page, else nil.
    var filePage: (String) -> NSView? = { _ in nil }
    /// A project's brief (its page's Open the brief), and the project on the board (Open in terminal with no session).
    var openBrief: (String) -> Void = { _ in }
    var openProject: (String) -> Void = { _ in }
    /// A page of the board's own (Learn, Machines, the phone card, Alerts), from the sidebar's foot menu; whether a
    /// machine needs the person (its dot).
    var boardPage: (String) -> Void = { _ in }
    var machinesDot: () -> Bool = { false }
    /// The phone card (the board's foot had it as its own mark): opened over the Desk above the foot's phone button, a
    /// press again closing it; whether it is open (the button lit while it is).
    var phone: () -> Void = {}
    var phoneOpen: () -> Bool = { false }
    /// Idle opened (SESS-049): the board's own choice, kept beside the sidebar's width, the same in both sidebars.
    var idleOpen: () -> Bool = { false }
    var setIdleOpen: (Bool) -> Void = { _ in }
    /// The Desk again in its main area (it framed what it opened): a press in its sidebar goes back to its own pages.
    var unframe: () -> Void = {}
    /// An idea's own page (its thread, its rounds: IdeaPage.swift), in the Desk's main area.
    var openIdea: (String) -> Void = { _ in }
    /// A way in to a retired page (docs/NAVIGATION.md step 6, Routes kept): "plans", "objectives", "decisions",
    /// "plan:<project>"; where it lands now (DeskBoard.swift deskRoute).
    var route: (String) -> Void = { _ in }
    /// Something done on the Desk's own page that can be taken back: its band at the page's head with Undo.
    var undoable: (String, @escaping () -> Void) -> Void = { _, _ in }
    /// The restart call's actions (DeskRestart.swift): "resume" (a row's session, or all with nil), "dismiss", "show" (a
    /// row that is back: its tab in front); `done` with whether the hub took it and why not.
    var restart: (String, [String: Any]?, @escaping (Bool, String?) -> Void) -> Void = { _, _, _ in }
}

/// A project's status on the Desk (DeskView.status).
typealias ProjectStatus = (words: String, color: String, rank: Int, since: String?)

// MARK: small pieces in Ravenry's style (the pictures' D2)

enum DK {
    static func caps(_ s: String, _ color: String = "tx2") -> NSTextField {
        // The new Desk has no capitals: a small grey name.
        if Fonts.four { return label(s, NSFont.systemFont(ofSize: 12, weight: .semibold), color == "tx3" ? "tx2" : color) }
        let l = label(s.uppercased(), Fonts.pt(11.5, .semibold), color)
        l.attributedStringValue = NSAttributedString(string: s.uppercased(), attributes: [.font: Fonts.pt(11.5, .semibold), .foregroundColor: Design.color(color), .kern: 0.8])
        return l
    }
    static func text(_ s: String, _ size: CGFloat = 14, _ color: String = "tx", _ w: NSFont.Weight = .regular) -> CappedText {
        let c = wrap(s, Fonts.pt(size, w), color)
        c.setContentHuggingPriority(.required, for: .vertical)
        return c
    }
    static func card(_ views: [NSView?], spacing: CGFloat = 14, fill: String? = "sheet", ring: String? = "sheet-ring", ringWidth: CGFloat = 1, radius: CGFloat = 14, pad: CGFloat = 20) -> Box {
        let b = boxed(vstack(views, spacing: spacing), fill: fill, ring: ring, radius: radius, insets: NSEdgeInsets(top: pad, left: pad, bottom: pad, right: pad))
        b.ringWidth = ringWidth
        return b
    }
    final class Filler: Flipped { override var intrinsicContentSize: NSSize { NSSize(width: NSView.noIntrinsicMetric, height: 0) } }
    static func filler() -> NSView {
        let f = Filler()
        f.translatesAutoresizingMaskIntoConstraints = false
        f.setContentHuggingPriority(.init(1), for: .vertical)
        f.setContentCompressionResistancePriority(.init(1), for: .vertical)
        return f
    }
    static func row(_ views: [NSView], spacing: CGFloat = 16) -> NSStackView {
        let s = hstack(views, spacing: spacing)
        s.alignment = .top
        s.distribution = .fillEqually
        s.setHuggingPriority(.required, for: .vertical)
        return s
    }
    /// A working session's mark: a dot in a soft ring (the desk6 picture A).
    static func live(_ side: CGFloat = 8) -> NSView {
        let v = NSView()
        v.translatesAutoresizingMaskIntoConstraints = false
        let halo = Box(fill: "work", radius: (side + 8) / 2)
        halo.alphaValue = 0.28
        halo.translatesAutoresizingMaskIntoConstraints = false
        let d = dot("work", side)
        v.addSubview(halo); v.addSubview(d)
        NSLayoutConstraint.activate([v.widthAnchor.constraint(equalToConstant: side + 8), v.heightAnchor.constraint(equalToConstant: side + 8),
                                     halo.widthAnchor.constraint(equalTo: v.widthAnchor), halo.heightAnchor.constraint(equalTo: v.heightAnchor),
                                     halo.centerXAnchor.constraint(equalTo: v.centerXAnchor), halo.centerYAnchor.constraint(equalTo: v.centerYAnchor),
                                     d.centerXAnchor.constraint(equalTo: v.centerXAnchor), d.centerYAnchor.constraint(equalTo: v.centerYAnchor)])
        v.setAccessibilityElement(false)
        return v
    }
    static func dot(_ c: String, _ side: CGFloat = 8) -> Box {
        let d = Box(fill: c, radius: side / 2)
        d.translatesAutoresizingMaskIntoConstraints = false
        d.widthAnchor.constraint(equalToConstant: side).isActive = true
        d.heightAnchor.constraint(equalToConstant: side).isActive = true
        return d
    }
    /// A done-when check: its mark (proven, open, unproven, taken out, added) and its words.
    static func check(_ c: [String: Any], size: CGFloat = 14, proofs: Bool = false) -> NSView {
        let st = c["state"] as? String ?? "open"
        let (m, col): (String, String) = st == "proven" ? ("✓", "ok") : st == "unproven" ? ("!", "you") : st == "removed" ? ("×", "tx3") : st == "added" ? ("+", "tx3") : ("○", "you")
        let mark = fixedLabel(m, Fonts.pt(size, .bold), col)
        var lines: [NSView?] = [text(c["text"] as? String ?? "", size, st == "removed" || st == "added" ? "tx3" : "tx")]
        if st == "removed" { lines.append(text(t("desk.checkRemoved"), size - 2, "tx3")) }
        if st == "added" { lines.append(text(t("desk.checkAdded"), size - 2, "tx3")) }
        if st == "unproven" { lines.append(text(t("desk.checkNoProof"), size - 2, "you")) }
        if proofs { for p in c["proofs"] as? [[String: Any]] ?? [] { lines.append(text(t("desk.proof", ["text": p["text"] as? String ?? ""]), size - 1.5, "tx2")) } }
        let r = hstack([mark, vstack(lines, spacing: 3)], spacing: 10)
        r.alignment = .top
        return r
    }
    static func button(_ s: String, _ kind: RButton.Kind = .normal, big: Bool = true, run: (() -> Void)? = nil) -> RButton {
        let b = RButton(s, kind, run: run)
        if big { b.titleSize = 13.5; b.heightAnchor.constraint(equalToConstant: 38).isActive = true }
        return b
    }
    static func pill(_ views: [NSView?], fill: String?, ring: String? = nil) -> Box {
        let b = boxed(hstack(views, spacing: 8), fill: fill, ring: ring, radius: 17, insets: NSEdgeInsets(top: 8, left: 14, bottom: 8, right: 14))
        b.ringWidth = 1.5
        b.setContentHuggingPriority(.required, for: .horizontal)
        return b
    }
    /// A project's name as a tag on a piece of work.
    static func tag(_ s: String) -> NSView {
        let b = boxed(tagWords(s, Fonts.pt(11.5, .medium), "tx2"), fill: "card2", radius: 5, insets: NSEdgeInsets(top: 2, left: 7, bottom: 2, right: 7))
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(givesTag, for: .horizontal)
        return b
    }
    // The project is a card's or a line's headline, the title the grey line under it (the person, 2026-11-28: "the Project
    // name is primary info, not secondary"; the desk9 picture A).

    /// A line's head: its mark, the project bold, then `rest` on that row; the title on a line under it, in grey.
    static func leadRow(_ dot: NSView?, project: String, title: String, rest: [NSView?], spacing: CGFloat = 10, titleInset: CGFloat = 18, machine: String? = nil,
                        kind: String? = nil, away: DeskAway? = nil) -> NSView {
        let top = hstack([dot, headline(project, 14.5), machine.map { machineTag($0, kind: kind, away: away) }] + rest, spacing: spacing)
        // A title that is the project's name again is not said twice (ownTitle).
        if !title.isEmpty, ownTitle(project, title) == nil { return top }
        let under = hstack([yields(label(title, Fonts.pt(13), "tx2"))], spacing: 0, insets: NSEdgeInsets(top: 0, left: dot == nil ? 0 : titleInset, bottom: 0, right: 0))
        return vstack([top, under], spacing: 2)
    }
    /// The machine a session runs on, beside its project's name, only when it is not this Mac (docs/REMOTE.md, the
    /// row picture A): a quiet ringed tag, its mark (a screen for a Mac, the server mark for any other) and the machine's
    /// name; while the machine is away (F4, the asleep picture A), in the state's colour on its tint.
    static func machineTag(_ m: String, kind: String? = nil, away: DeskAway? = nil) -> NSView {
        let c = away?.tint ?? "tx2"
        let b = boxed(hstack([Icon(kind == "mac" ? "screen" : "machine", c, size: 11), fixedLabel(m, Fonts.pt(11.5, .medium), c)], spacing: 4), fill: away.map { $0.asleep ? "wait-t" : "bad-t" },
                      ring: away?.tint ?? "sep", radius: 5, insets: NSEdgeInsets(top: 2, left: 6, bottom: 2, right: 7))
        b.ringWidth = 1
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(.required, for: .horizontal)
        b.setAccessibilityElement(true)
        b.setAccessibilityLabel(t("desk.runsOnMachine", ["machine": m]))
        b.toolTip = t("desk.runsOnMachine", ["machine": m])
        return b
    }
    /// The project on a card's top row: its name, bold, the card's headline. Whole, but never holding a column
    /// narrower than the title under it.
    static func cardProject(_ project: String) -> NSView {
        let l = headline(project, 16)
        l.setContentHuggingPriority(.defaultLow, for: .horizontal)
        return l
    }
    // What gives way in a row of the middle column, so a row is never wider than the column (its right-hand controls,
    // Open its chat, a time, a model, a button, keep their whole width): first its words (a Now line, a title), then a
    // work's title in a tag or a chip, then when, then the project, each cut with an ellipsis, its whole text the tooltip.
    static let givesTag = NSLayoutConstraint.Priority(700), givesWhen = NSLayoutConstraint.Priority(720), givesProject = NSLayoutConstraint.Priority(750)
    /// A project's name in bold, a line's or a card's headline: whole while the row has the room, cut last.
    static func headline(_ project: String, _ size: CGFloat) -> NSTextField {
        let l = label(project, Fonts.pt(size, .bold), "tx")
        l.setContentHuggingPriority(.required, for: .horizontal)
        l.setContentCompressionResistancePriority(givesProject, for: .horizontal)
        l.toolTip = project
        return l
    }
    /// Words that keep their width while the row has the room (when, a call's time), cut before the project.
    static func when(_ s: String, _ c: String = "tx2", _ size: CGFloat = 12, _ w: NSFont.Weight = .regular) -> NSTextField {
        let l = label(s, Fonts.pt(size, w), c)
        l.setContentHuggingPriority(.required, for: .horizontal)
        l.setContentCompressionResistancePriority(givesWhen, for: .horizontal)
        l.toolTip = s
        return l
    }
    /// A label in a tag or chip that gives way (a work's title): the box around it gives way with it.
    static func tagWords(_ s: String, _ font: NSFont, _ c: String) -> NSTextField {
        let l = label(s, font, c)
        l.setContentHuggingPriority(.required, for: .horizontal)
        l.setContentCompressionResistancePriority(givesTag, for: .horizontal)
        l.toolTip = s
        return l
    }
    /// A title on a card, under its project: the second text colour.
    static func cardTitle(_ s: String) -> NSTextField {
        let l = label(s, Fonts.pt(13.5), "tx2")
        l.setContentCompressionResistancePriority(.defaultHigh, for: .horizontal)
        return l
    }
    /// The panel's title: the project, the title under it; its machine away (F4, the asleep picture A), that state under
    /// them, how long on the right.
    /// A session's title beside its project's name: nil when it is that name again (a session nobody titled is called by
    /// its project's), so the name is said once.
    static func ownTitle(_ project: String, _ title: String?) -> String? {
        func k(_ s: String) -> String { s.trimmingCharacters(in: .whitespaces).lowercased() }
        guard let title, !k(title).isEmpty, k(title) != k(project) else { return nil }
        return title
    }
    static func panelTitle(_ project: String, _ title: String, machine: String? = nil, kind: String? = nil, away: DeskAway? = nil) -> NSView {
        let name = text(project, 19, "tx", .bold)
        let state: NSView? = away.map { a in
            let l = hstack([Icon(a.mark, a.tint, size: 13), yields(label(awayHead(a), Fonts.pt(13.5, .semibold), a.tint)), spring(), small(awayFor(a), "tx3", 12.5)], spacing: 6)
            l.setAccessibilityElement(true)
            l.setAccessibilityLabel(awayHead(a))
            return l
        }
        return vstack([machine.map { hstack([name, machineTag($0, kind: kind, away: away), spring()], spacing: 8) } ?? name, ownTitle(project, title).map { text($0, 14, "tx2") }, state], spacing: 3)
    }
    /// Its machine away, in words (docs/REMOTE.md, F4): "studio Mac is asleep since 14:02", "No answer from devbox since 14:20".
    static func awayHead(_ a: DeskAway) -> String {
        t(a.asleep ? "desk.awayAsleep" : "desk.awaySilent", ["machine": a.machine, "time": When.clock(a.since)])
    }
    /// What it was doing last: "Last seen: <its Now line then>" ("It may still be working. ..." when it does not answer).
    static func awayLast(_ a: DeskAway) -> String? {
        if let n = a.lastNow { return t(a.asleep ? "desk.awayLastSeen" : "desk.awayMayWork", ["now": n]) }
        return a.asleep ? nil : t("desk.awayMayWorkAlone")
    }
    /// "asleep 12 min", "no answer 4 min".
    static func awayFor(_ a: DeskAway) -> String { t(a.asleep ? "desk.awayAsleepFor" : "desk.awaySilentFor", ["time": longAgo(a.since)]) }
    /// "waits on <work>": a piece of work that waits on another.
    static func waitsChip(_ title: String) -> NSView {
        // Its words wrap onto a second line when its row is short of room, never cut ("waits on Sync settings acr...").
        let words = WrapTag(t("desk.waitsOn", ["title": title]), Fonts.pt(11.5, .medium), "wait")
        let row = hstack([Icon("clock", "wait", size: 11), words], spacing: 4)
        row.alignment = .top
        let b = boxed(row, fill: nil, ring: "wait", radius: 5, insets: NSEdgeInsets(top: 2, left: 6, bottom: 2, right: 7))
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(givesTag, for: .horizontal)
        b.setAccessibilityElement(true)
        b.setAccessibilityLabel(t("desk.waitsOn", ["title": title]))
        return b
    }
    /// A tag's words that wrap onto two lines at the width they are given, instead of ending in "...".
    final class WrapTag: NSTextField {
        init(_ s: String, _ font: NSFont, _ color: String) {
            super.init(frame: .zero)
            stringValue = s
            self.font = font
            textColor = Design.color(color)
            isEditable = false; isSelectable = false; isBordered = false; drawsBackground = false
            maximumNumberOfLines = 2
            lineBreakMode = .byWordWrapping
            cell?.wraps = true
            cell?.truncatesLastVisibleLine = true
            translatesAutoresizingMaskIntoConstraints = false
            setContentHuggingPriority(.required, for: .horizontal)
            setContentHuggingPriority(.required, for: .vertical)
            setContentCompressionResistancePriority(givesTag, for: .horizontal)
            toolTip = s
        }
        required init?(coder: NSCoder) { fatalError() }
        private var laidW: CGFloat = 0
        /// As wide as its one line (its row squeezes it as a tag), as tall as its lines at the width it was given.
        override var intrinsicContentSize: NSSize {
            let one = cell?.cellSize(forBounds: NSRect(x: 0, y: 0, width: 100000, height: 100000)) ?? .zero
            guard bounds.width > 1, bounds.width + 0.5 < ceil(one.width) else { return NSSize(width: ceil(one.width), height: ceil(one.height)) }
            let h = cell?.cellSize(forBounds: NSRect(x: 0, y: 0, width: bounds.width, height: 100000)).height ?? one.height
            return NSSize(width: ceil(one.width), height: ceil(h))
        }
        override func layout() {
            super.layout()
            if abs(laidW - bounds.width) > 0.5 { laidW = bounds.width; invalidateIntrinsicContentSize() }
        }
    }
    /// A meter (4 high, rounded).
    final class Meter: NSView {
        let pct: CGFloat, color: String
        init(_ pct: CGFloat, _ color: String, width: CGFloat? = nil) {
            self.pct = pct; self.color = color
            super.init(frame: .zero)
            translatesAutoresizingMaskIntoConstraints = false
            heightAnchor.constraint(equalToConstant: 4).isActive = true
            if let w = width { widthAnchor.constraint(equalToConstant: w).isActive = true }
        }
        required init?(coder: NSCoder) { fatalError() }
        override var isFlipped: Bool { true }
        override func draw(_ r: NSRect) {
            effectiveAppearance.performAsCurrentDrawingAppearance {
                Design.color("card2").setFill(); NSBezierPath(roundedRect: bounds, xRadius: 2, yRadius: 2).fill()
                Design.color(color).setFill(); NSBezierPath(roundedRect: NSRect(x: 0, y: 0, width: bounds.width * max(0, min(100, pct)) / 100, height: bounds.height), xRadius: 2, yRadius: 2).fill()
            }
        }
    }
    static func head(_ title: String, _ color: String, _ n: Int) -> NSView {
        let h = hstack([label(title, Fonts.pt(17, .bold)), fixedLabel("· \(n)", Fonts.pt(17, .bold), color), spring()], spacing: 6)
        h.setAccessibilityElement(true)
        h.setAccessibilityLabel("\(title), \(n)")
        return h
    }
    static func colorOf(_ state: String) -> String {
        switch state { case "you": return "you"; case "ready", "accepted": return "ok"; default: return "work" }
    }
    /// A dashed tag: what a session lacks ("no done-when"), or that a call is a session's: lighter than a project's tag.
    static func dashTag(_ s: String) -> NSView {
        let v = DeskDashTag(s)
        v.setContentHuggingPriority(.required, for: .horizontal)
        v.setContentCompressionResistancePriority(.required, for: .horizontal)
        return v
    }
    static func small(_ s: String, _ c: String = "tx2", _ size: CGFloat = 12, _ w: NSFont.Weight = .regular) -> NSTextField { fixedLabel(s, Fonts.pt(size, w), c) }
    /// A tag in a colour, ringed: "asking the session", "drafted by the session".
    static func chip(_ s: String, _ c: String, icon: String? = nil) -> NSView {
        let b = boxed(hstack([icon.map { Icon($0, c, size: 11) }, fixedLabel(s, Fonts.pt(11.5, .medium), c)], spacing: 4), fill: nil, ring: c, radius: 5,
                      insets: NSEdgeInsets(top: 2, left: 7, bottom: 2, right: 7))
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(.required, for: .horizontal)
        b.setAccessibilityElement(true)
        b.setAccessibilityLabel(s)
        return b
    }
    /// Where a line came from, small and grey ("drafted").
    static func srcTag(_ s: String) -> NSView {
        let b = boxed(fixedLabel(s, Fonts.pt(11, .medium), "tx3"), fill: "card2", radius: 4, insets: NSEdgeInsets(top: 1, left: 6, bottom: 1, right: 6))
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(.required, for: .horizontal)
        return b
    }
    /// A grey bar where a check will be, while the session drafts.
    static func ghost(_ w: CGFloat) -> NSView {
        let bar = Box(fill: "card2", radius: 5)
        bar.translatesAutoresizingMaskIntoConstraints = false
        bar.heightAnchor.constraint(equalToConstant: 12).isActive = true
        bar.widthAnchor.constraint(equalToConstant: w).isActive = true
        let r = hstack([fixedLabel("○", Fonts.pt(13, .bold), "tx3"), bar, spring()], spacing: 8)
        r.alignment = .centerY
        r.setAccessibilityElement(false)
        return r
    }
    /// "22 min ago", "just now".
    static func ago(_ iso: String?) -> String {
        let a = When.ago(iso)
        return a.isEmpty ? "" : a == "now" ? t("desk.justNow") : t("desk.agoShort", ["time": a])
    }
    /// "41 min", "3 hours", "2 days": for a sentence.
    static func longAgo(_ iso: String?) -> String {
        guard let d = When.date(iso) else { return "" }
        let m = max(0, Int(When.now().timeIntervalSince(d) / 60))
        if m < 1 { return "1 min" }
        if m < 60 { return "\(m) min" }
        let h = m / 60
        if h < 24 { return h == 1 ? "1 hour" : "\(h) hours" }
        return h / 24 == 1 ? "1 day" : "\(h / 24) days"
    }
}

/// A dashed tag, drawn with a 3/2.5 dash in the third text colour.
final class DeskDashTag: NSView {
    let text: String
    init(_ s: String) {
        text = s
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        let l = fixedLabel(s, Fonts.pt(11.5, .medium), "tx3")
        l.translatesAutoresizingMaskIntoConstraints = false
        addSubview(l)
        NSLayoutConstraint.activate([l.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 7), l.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -7),
                                     l.topAnchor.constraint(equalTo: topAnchor, constant: 2), l.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -2)])
        setAccessibilityElement(true)
        setAccessibilityLabel(s)
    }
    required init?(coder: NSCoder) { fatalError() }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let p = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.75, dy: 0.75), xRadius: 5, yRadius: 5)
            p.lineWidth = 1
            let dash: [CGFloat] = [3, 2.5]
            p.setLineDash(dash, count: 2, phase: 0)
            Design.color("tx3").setStroke()
            p.stroke()
        }
    }
}

/// When a key was last typed in one of the Desk's boxes (DeskField): while the person types (and for a moment after,
/// or while a word is being composed), a new hub state never draws the Desk again under the box (2026-12-03: "The app
/// seems very slowed down, typing is lagging"); it is drawn once the typing pauses.
enum Typing {
    static var lastKey: CFTimeInterval = 0
    static let pause: CFTimeInterval = 1.2
    /// The perf self-test's "before" (RAVENRY_MAC_TYPING_BEFORE=1, never in use): typed words in the parts' keys and no
    /// hold while typing, as 0.1.125 drew it, to measure both on one build.
    static let before = ProcessInfo.processInfo.environment["RAVENRY_MAC_TYPING_BEFORE"] == "1"
    /// A key in the last moment: the Desk's clocks ("8 s", "waiting 3 min", a chat's "for 12 s") wait for the pause, so
    /// a second's tick never lays the window out under a key.
    static var now: Bool { !before && CACurrentMediaTime() - lastKey < pause }
}

/// A new line in a box whose words keep their lines (a message box: Talk's, a chat's, a card's): Shift, Option or
/// Control with Return, each of which comes to the box as one of these commands; Return alone sends. One rule for
/// every such box, a new one too (2026-12-07: "in Talk: shift+enter doesnt jump line, it just sends the message").
/// A word being composed (Japanese input and the like) never comes here: its Return goes to the input method.
enum NewLine {
    /// The command asks for a new line rather than a send.
    static func asked(_ sel: Selector) -> Bool {
        if sel == #selector(NSResponder.insertNewlineIgnoringFieldEditor(_:)) || sel == #selector(NSResponder.insertLineBreak(_:)) || sel == #selector(NSResponder.insertParagraphSeparator(_:)) { return true }
        // Shift+Return comes as Return's own command: told apart by the key that sent it.
        guard sel == #selector(NSResponder.insertNewline(_:)), let e = NSApp.currentEvent, e.type == .keyDown else { return false }
        return !e.modifierFlags.intersection([.shift, .option]).isEmpty
    }
    /// A new line at the caret when the command asks for one: true when it took the command.
    static func insert(_ sel: Selector, _ tv: NSTextView) -> Bool {
        guard asked(sel) else { return false }
        tv.insertText("\n", replacementRange: tv.selectedRange())
        return true
    }
    /// Words on one line, for a line that says what was sent ("Did not reach it: ...").
    static func oneLine(_ s: String) -> String { s.replacingOccurrences(of: "\r\n", with: " ").replacingOccurrences(of: "\n", with: " ").replacingOccurrences(of: "\r", with: " ") }
}

/// A one-line field that tells each change and its Return (a call's own words); `keepsLines`, a message box whose words
/// keep their lines (NewLine).
class DeskField: NSTextField, NSTextFieldDelegate {
    var onChange: ((String) -> Void)?
    /// Its words keep their lines: Shift or Option+Return starts a new line, Return alone sends (NewLine). Off in a box
    /// of one line by design (a search, a name, a check), where Return is all it takes.
    var keepsLines = false
    var onSubmit: ((String) -> Void)?
    /// A box that takes pictures (Attach.swift): Cmd+V or a drop of pictures or files in it adds them, and Return
    /// sends with no words while `sendEmpty` says something was added.
    var onPictures: (([DeskAddItem]) -> Void)?
    var sendEmpty: (() -> Bool)?
    /// Return with nothing to send: the box says so under it (docs/NOTIFICATIONS.md N, "Type something first").
    var onEmpty: (() -> Void)?
    override class var cellClass: AnyClass? { get { DeskFieldCell.self } set { super.cellClass = newValue } }
    init(_ placeholder: String, value: String = "") {
        super.init(frame: .zero)
        placeholderString = placeholder
        stringValue = value
        isBordered = false
        drawsBackground = false
        focusRingType = .none
        font = Fonts.pt(13.5)
        textColor = Design.color("tx")
        delegate = self
        translatesAutoresizingMaskIntoConstraints = false
        cell?.usesSingleLineMode = true
        cell?.isScrollable = true
    }
    required init?(coder: NSCoder) { fatalError() }
    func controlTextDidChange(_ n: Notification) { Typing.lastKey = CACurrentMediaTime(); onChange?(stringValue) }
    /// The keyboard given to a box: he is about to type, so the hub's states wait as they do while he types, and his
    /// first keys never meet a draw (the release gate's 35 to 54 ms keys came at the start of a box, a state drawn
    /// as its first keys came).
    override func becomeFirstResponder() -> Bool {
        let ok = super.becomeFirstResponder()
        if ok { Typing.lastKey = CACurrentMediaTime() }
        return ok
    }
    func control(_ c: NSControl, textView: NSTextView, doCommandBy sel: Selector) -> Bool {
        if keepsLines, NewLine.insert(sel, textView) { return true }
        if sel == #selector(NSResponder.insertNewline(_:)) {
            // Return sends: the typing is over (what it does is drawn at once).
            Typing.lastKey = 0
            let v = stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            if !v.isEmpty || sendEmpty?() == true { onSubmit?(v) } else { onEmpty?() }
            return true
        }
        return false
    }
    /// In the Desk's one box (Well): no ring, lighter while it has the keyboard.
    func boxedField() -> Box { wellBox(self) }
}

/// A field whose words wrap at its width and grow it, line by line (Talk's box, a rule, a drafted check, an outcome), up
/// to `maxLines`; past them its words scroll inside it, as a chat's box does at four (DeskSayField). Its words keep
/// their lines (Shift or Option+Return starts one, NewLine) but where a box is one line by design (`keepsLines` off: a
/// check, an outcome); Return still sends, as in a one-line field.
final class DeskWrapField: DeskField {
    private var lastWidth: CGFloat = 0
    /// The most lines it grows to (2026-12-04: a long text pasted in Talk grew its box to the whole text's height,
    /// 2,300 points for 8,000 characters, and the box ran over the page and past the window's top).
    var maxLines = 8
    /// Its height changed: a page that lays itself out by frames (Talk's) lays itself out again.
    var onHeight: (() -> Void)?
    override init(_ placeholder: String, value: String = "") {
        super.init(placeholder, value: value)
        keepsLines = true
        cell?.usesSingleLineMode = false
        cell?.isScrollable = false
        cell?.wraps = true
        cell?.lineBreakMode = .byWordWrapping
        lineBreakMode = .byWordWrapping
        setContentHuggingPriority(.init(1), for: .horizontal)
        setContentCompressionResistancePriority(.init(1), for: .horizontal)
        setContentCompressionResistancePriority(.required, for: .vertical)
    }
    required init?(coder: NSCoder) { fatalError() }
    override var intrinsicContentSize: NSSize {
        let w = bounds.width > 20 ? bounds.width - 4 : 400
        let f = font ?? Fonts.pt(13)
        let all = (currentEditor()?.string ?? stringValue).isEmpty ? (placeholderString ?? " ") : (currentEditor()?.string ?? stringValue)
        // Measured on its first words only, enough to fill its most lines at any width: a text of 100,000 characters
        // is never laid out whole for each key.
        let text = all.count > maxLines * 600 ? String(all.prefix(maxLines * 600)) : all
        let r = (text as NSString).boundingRect(with: NSSize(width: w, height: 100000), options: [.usesLineFragmentOrigin, .usesFontLeading], attributes: [.font: f])
        let most = CGFloat(maxLines) * ceil(NSLayoutManager().defaultLineHeight(for: f)) + 2
        return NSSize(width: NSView.noIntrinsicMetric, height: min(most, max(ceil(r.height) + 2, ceil(f.boundingRectForFont.height))))
    }
    override func layout() {
        super.layout()
        if abs(bounds.width - lastWidth) > 0.5 { lastWidth = bounds.width; invalidateIntrinsicContentSize() }
        if followCaret, let (tv, _) = BoxScroll.editor(self) {
            tv.scrollRangeToVisible(tv.selectedRange())
            if abs(frame.height - intrinsicContentSize.height) < 0.5 { followCaret = false }
        }
    }
    override func controlTextDidChange(_ n: Notification) {
        // Laid out again only when its height changes, never for each key (DeskSayField): against the height it is
        // laid out at, so words set in code (a send that empties it) never leave a stale height behind.
        let h = intrinsicContentSize.height
        if abs(h - frame.height) > 0.5 { invalidateIntrinsicContentSize(); onHeight?() }
        if h >= CGFloat(maxLines) * ceil(NSLayoutManager().defaultLineHeight(for: font ?? Fonts.pt(13))) { followCaret = true; BoxScroll.caretInSight(self) }
        super.controlTextDidChange(n)
    }
    /// Its words past its most lines came: the caret is kept in sight until it is laid out at its new height (growing
    /// lays its field editor out again, at its first line).
    private var followCaret = false
    override func scrollWheel(with e: NSEvent) { followCaret = false; if !BoxScroll.wheel(self, e) { super.scrollWheel(with: e) } }
}

/// "8 s", "2 min": how long since a moment, counting while it is on screen.
final class DeskSince: NSTextField {
    let since: String
    private var timer: Timer?
    init(_ iso: String, size: CGFloat = 12, color: String = "tx3") {
        since = iso
        super.init(frame: .zero)
        isBordered = false; drawsBackground = false; isEditable = false; isSelectable = false
        DeskWaited.oneLine(self)
        font = Fonts.pt(size)
        textColor = Design.color(color)
        translatesAutoresizingMaskIntoConstraints = false
        setContentHuggingPriority(.required, for: .horizontal)
        setContentCompressionResistancePriority(.required, for: .horizontal)
        tick()
    }
    required init?(coder: NSCoder) { fatalError() }
    static func words(_ iso: String) -> String {
        guard let d = When.date(iso) else { return "" }
        let s = max(0, Int(When.now().timeIntervalSince(d)))
        if s < 60 { return "\(s) s" }
        let m = s / 60
        return m < 60 ? "\(m) min" : "\(m / 60) h"
    }
    /// Its words, only when they change (a word set again lays the window out); not while he types (Typing.now).
    private func tick() { let w = DeskSince.words(since); if stringValue != w { stringValue = w } }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        timer?.invalidate()
        timer = nil
        guard window != nil else { return }
        let t = Timer(timeInterval: 1, repeats: true) { [weak self] _ in if !Typing.now { self?.tick() } }
        RunLoop.main.add(t, forMode: .common)
        timer = t
        tick()
    }
}

/// A row that opens what it stands for on a press (a piece of work, a project, a call).
final class DeskPress: Box {
    var onPress: (() -> Void)?
    /// Its right-click menu, when it has one (a project's row in the Desk's sidebar, SESS-030's project menu).
    var menuItems: (() -> NSMenu?)?
    override func rightMouseDown(with e: NSEvent) {
        guard let m = menuItems?() else { return super.rightMouseDown(with: e) }
        NSMenu.popUpContextMenu(m, with: e, for: self)
    }
    override func menu(for event: NSEvent) -> NSMenu? { menuItems?() ?? super.menu(for: event) }
    var key = ""
    /// A control that shows its edges: this fill while the pointer is over it (the sidebar's foot: Settings, the menu).
    var hoverFill: String? { didSet { updateTrackingAreas() } }
    private(set) var hovering = false
    /// Lit while what it opens is open (the foot's phone button and its card), the pointer over it or not.
    var held = false { didSet { fill = held || hovering ? hoverFill : restFill } }
    /// Its fill at rest (a card of the new Desk), back once the pointer leaves it.
    var restFill: String?
    /// The whole card opens (the new Desk): Tab reaches it, Return or Space opens it, a ring while it has the keyboard.
    var opens = false
    private var beforeRing: (String?, CGFloat)?
    override var acceptsFirstResponder: Bool { opens && NSApp.currentEvent?.type == .keyDown }
    override var canBecomeKeyView: Bool { opens && !isHiddenOrHasHiddenAncestor }
    override var needsPanelToBecomeKey: Bool { opens }
    override func becomeFirstResponder() -> Bool {
        guard opens else { return super.becomeFirstResponder() }
        beforeRing = (ring, ringWidth)
        ringWidth = 2; ring = "tx2"
        scrollToVisible(bounds)
        return true
    }
    override func resignFirstResponder() -> Bool {
        if let b = beforeRing { ringWidth = b.1; ring = b.0; beforeRing = nil }
        return true
    }
    override func keyDown(with e: NSEvent) {
        if opens, [36, 76, 49].contains(e.keyCode) { onPress?() } else { super.keyDown(with: e) }
    }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        for t in trackingAreas where t.owner === self { removeTrackingArea(t) }
        if hoverFill != nil { addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .activeInActiveApp, .inVisibleRect], owner: self)) }
    }
    override func mouseEntered(with e: NSEvent) {
        guard let h = hoverFill else { return super.mouseEntered(with: e) }
        hovering = true
        fill = h
    }
    override func mouseExited(with e: NSEvent) {
        guard hoverFill != nil else { return super.mouseExited(with: e) }
        hovering = false
        fill = held ? hoverFill : restFill
    }
    override func mouseDown(with e: NSEvent) {}
    override func mouseUp(with e: NSEvent) {
        guard bounds.contains(convert(e.locationInWindow, from: nil)), !inControl(e) else { return }
        PerfTrace.press(key.isEmpty ? accessibilityLabel() ?? "row" : key, in: window) { onPress?() }
    }
    /// A press that landed in something of its own inside the row is never the row's: a box to type in (its field, its
    /// editor, the well round it, which gives its field the keyboard), a button, a link. Their press comes up here when
    /// they do not keep it (2026-12-13: a click in a plan gate's box, on the well round its line, opened its chat).
    private func inControl(_ e: NSEvent) -> Bool {
        guard let sv = superview, var v = super.hitTest(sv.convert(e.locationInWindow, from: nil)) else { return false }
        while v !== self {
            if v is NSText || v is NSButton { return true }
            if let f = v as? NSTextField, f.isEditable { return true }
            if let f = DeskPress.typedIn(v) {
                if f.isEnabled, f.currentEditor() == nil { window?.makeFirstResponder(f) }
                return true
            }
            guard let up = v.superview else { break }
            v = up
        }
        return false
    }
    /// A well round a box to type in (DeskSayBox, DeskSteerBox, a field's wellBox): its field.
    static func typedIn(_ v: NSView) -> NSTextField? {
        guard v is Box else { return nil }
        return v.subviews.lazy.compactMap { $0 as? NSTextField }.first { $0.isEditable }
    }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    /// A press between its words (the room between a line's project and its title, a stack's spacing, a spring that
    /// pushes its right-hand words to the edge) is the row's own, so it opens on the first click as on its words. Its
    /// icon too (an image view keeps the press it tracks, so a press on the foot's phone icon never opened its card).
    override func hitTest(_ p: NSPoint) -> NSView? {
        guard let v = super.hitTest(p) else { return nil }
        return type(of: v) == NSStackView.self || type(of: v) == Box.self || v is Spring || v is Icon ? self : v
    }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .pointingHand) }
    override func accessibilityPerformPress() -> Bool { onPress?(); return true }
    func press() { onPress?() }
}

// MARK: the Desk

/// A fade from clear to the window's colour, over the foot of a list that goes on below.
final class DeskListFade: NSView {
    override var isFlipped: Bool { true }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let c = Design.color("win")
            NSGradient(starting: c.withAlphaComponent(0), ending: c)?.draw(in: bounds, angle: 90)
        }
    }
}

final class DeskView: Box {
    /// A sheet over the Desk (New work, a picture shown larger) stays in front: whatever opens while it is up (a
    /// session's panel, a page's band) goes under it, and is there once it closes (2027-01-02: a panel came over New
    /// work, on the plan's words and Start).
    /// AppKit places a view below another by adding it first, through addSubview again: `placing` lets that one by.
    private var placing = false
    override func addSubview(_ v: NSView) {
        let sheet = placing ? nil : v is NewWorkSheet ? nil : subviews.first { $0 !== v && ($0 is NewWorkSheet || ($0 is DeskPictureView && !(v is DeskPictureView))) }
        guard let sheet else { super.addSubview(v); return }
        placing = true
        super.addSubview(v, positioned: .below, relativeTo: sheet)
        placing = false
    }

    /// A page file's own sheet lies in its page: while one is open the panel waits under the page, then is over it again.
    func orderPanel() {
        guard let d = detail, d.superview === self, let p = pageView, p.superview === self,
              let di = subviews.firstIndex(of: d), let pi = subviews.firstIndex(of: p) else { return }
        let under = (p as? FilePage)?.sheetView != nil
        guard under != (di < pi) else { return }
        // Over the page again: in front of all, where it opened.
        guard under else { addSubview(d); return }
        placing = true
        super.addSubview(d, positioned: .below, relativeTo: p)
        placing = false
    }

    var host: DeskHost?
    /// The project the main column is filtered to (nil: all projects). The projects column never changes with it.
    private(set) var scope: String?
    /// The piece of work selected: its detail beside the list.
    private(set) var selected: String?
    /// A check of the selected piece of work whose proof is opened large in the panel (its key), else nil
    /// (DeskProofs.swift, docs/CHECKER.md).
    var selectedProof: String?
    /// The whole outputs of proofs read when asked, by proof.
    var proofOutput: [String: String] = [:]
    /// A call of a session of no piece of work, selected.
    private(set) var selectedCall: String?
    /// A live session of no piece of work, selected: "<project>/<surface>".
    private(set) var selectedSession: String?
    /// The sessions idle for days, shown (else one line).
    private(set) var showStale = false
    /// Seen, still waiting (DeskSeen.swift): the calls seen here and looked at still (the Desk's keys), the ones opened
    /// again, the marks told to the hub, the full cards drawn now and the ones opened again (by this Desk's keys), when
    /// each card came mostly into sight, and what the Desk shows ("list", else "").
    var seenHeld: Set<String> = []
    var seenOpened: Set<String> = []
    var seenSent: [String: String] = [:]
    var seenCalls: [String: DeskSeenCall] = [:]
    var seenOpenMac: Set<String> = []
    var seenDwell: [String: Date] = [:]
    /// The calls just opened here (by this Desk's keys), and each opened one's selection: it folds once that changes.
    var seenPressed: Set<String> = []
    var seenSel: [String: String] = [:]
    var seenWhere = ""
    var seenTimer: Timer?
    /// What the seen calls drew last (read by the self-test): the rule's words, each strip tile's letter and blue.
    var seenRuleLabel: String?
    var seenStripTags: [String: (String, Bool)] = [:]
    /// The notices placed in the column at the last build (DeskNotices.swift placeNotices), taken out at the next.
    var placedNotices: [NSView] = []
    /// The room after a row of the main column when it is not the column's own (the cards of Your calls, 12 apart).
    private var mainGaps: [ObjectIdentifier: CGFloat] = [:]
    /// The done-when checks the person writes for a session, by session (kept across a new state).
    private var checkDrafts: [String: [String]] = [:] { didSet { draftsChanged(oldValue, checkDrafts) } }
    /// The sessions whose checks are being edited.
    private var editingChecks: Set<String> = []
    /// Sessions being made pieces of work now, and the piece of work made, to select once the hub lists it.
    private var making: Set<String> = []
    private var pendingWork: String?
    /// A done-when the session drafts (Give it a done-when asks it; state.desk `drafted`), by session: the ask being
    /// posted now; the ask as the hub answered it, until a state carries it; an ask stopped here (its askedAt, so the
    /// hub's copy until its next tick is not drawn); the answer whose lines were loaded into the fields; the outcome
    /// as edited; the line being added; Write them myself; and the reply shown again in its panel (Read it all).
    private var askPosting: Set<String> = []
    private var localAsk: [String: DeskDraft] = [:]
    private var stoppedAsk: [String: String] = [:]
    private var draftLoaded: [String: String] = [:]
    private var outcomeDrafts: [String: String] = [:] { didSet { draftsChanged(oldValue, outcomeDrafts) } }
    private var addDrafts: [String: String] = [:] { didSet { draftsChanged(oldValue, addDrafts) } }
    private var writeOwn: Set<String> = []
    private var replyShown: Set<String> = []
    /// The session panel's tab: its chat (DESK-010, the desk8 picture 1), or what it showed before (Working, its last
    /// reply, its details).
    enum PanelTab { case chat, other }
    private(set) var panelTab: PanelTab = .other
    /// The side of the switch the person chose last (Chat, or its other side: Working, Last reply, Details), kept for
    /// the app's run: a row of Working or Idle opens its panel there, a piece of work's row and a session's alike
    /// (2026-12-17: "Projects with a plan like Side Out Roblox have Chat and Details and always open on Details when
    /// clicking on the card"; a session's row kept its tab only while a session's panel stayed open, a piece of work's
    /// row always opened its Details). Set only by the switch; a call's, a Back to you card's or a gate's press, and
    /// Open its chat, open where they always did and leave it as it is.
    var tabChosen: PanelTab = .other
    /// The chat of the session whose panel shows it, kept across a new state (its pages, its place, what was sent).
    private(set) var chat: DeskChat?
    /// The chats opened last (the shown one first): one opened again shows its last items at once, then what is new.
    var chatsKept: [DeskChat] = []
    /// A picture of the chat shown larger, over the Desk.
    private(set) var picture: DeskPictureView?
    /// A state the self-test draws in place of the hub's (nil: the hub's, always, as the person sees it).
    var pinned: HubState? { didSet { signature = ""; update(current) } }
    /// The state the Desk draws: the hub's.
    var current: HubState? { pinned ?? host?.hub.state }
    /// The detail's width: a session's last reply wider, so it reads well (the desk4 picture D), and wider again
    /// while its done-when is written (the desk5 picture A).
    var detailW: CGFloat = 356
    let top = Box(fill: "sheet")
    /// The projects column, the main column and Talk below the column (read by the self-test).
    let nav = StackScroll(spacing: 18, insets: NSEdgeInsetsZero)
    /// The Desk's own column (Your calls and the rest), and the column a page of its own takes its place in (a project's
    /// page, Pages, Activity): the Desk's cards stay in theirs, laid out, while a page shows, so leaving the Desk and
    /// coming back move no card (the flow check of 0.1.126: the first project row pressed took 137 to 172 ms, the
    /// others 75 to 93, its cards taken out of the window). `main` is the one shown.
    let column = StackScroll(spacing: 14, insets: NSEdgeInsets(top: 0, left: 0, bottom: 8, right: 0))
    let pageColumn = StackScroll(spacing: 14, insets: NSEdgeInsets(top: 0, left: 0, bottom: 8, right: 0))
    var onOwnPage: Bool { scope != nil || page == "pages" || page == "activity" || page.map { DeskView.nativePages.contains($0) } == true }
    /// Ideas and Rules, drawn by the Desk (DeskIdeas.swift, DeskRules.swift): their pages and what is open on them.
    let deskPages = DeskPagesState()
    var main: StackScroll { onOwnPage ? pageColumn : column }
    let traceBar = DeskPress(fill: "term-bg", ring: "sheet-ring", radius: 16)
    /// Trace for a worker on cards, opened in place of the folded bar (DeskTraceA.swift, the trace picture A), and the
    /// piece of work it shows (read by the self-test).
    private(set) var traceA: DeskTraceA?
    private(set) var traceAWork: String?
    private var traceTimer: Timer?
    private var traceAData: [String: Any]?

    /// Whether a piece of work runs on cards now (its stream says the cards drive it).
    static func onCards(_ w: HubWork) -> Bool { let s = w.raw["stream"] as? [String: Any]; return (s?["drive"] as? String) == "cards" && !(s?["died"] as? Bool ?? false) }

    /// Trace for a worker on cards (the trace picture A): opened in place of the folded bar, read every 1.5 s.
    func openTraceA(_ w: HubWork) {
        traceAWork = w.id
        // Wide, as the picture has it: the panel beside the column closes, the Trace takes the width under the column.
        if selected != nil || selectedCall != nil || selectedSession != nil {
            selected = nil; selectedCall = nil; selectedSession = nil; selectedProof = nil
            signature = ""
            update(current)
        }
        if traceA == nil {
            let v = DeskTraceA()
            v.onHide = { [weak self] in self?.closeTraceA() }
            v.onTab = { [weak self] id in
                guard let self, let x = self.current?.work(id) else { return }
                self.log.append("trace tab \(id)")
                if DeskView.onCards(x) { self.traceAData = nil; self.openTraceA(x) } else { self.closeTraceA(); self.host?.trace(x) }
            }
            v.onTerminal = { [weak self] in
                guard let self, let id = self.traceAWork, let x = self.current?.work(id) else { return }
                // A turn that moves: asked first, in the Desk's own confirm on its line (docs/WORKERS.md section 6).
                if (x.raw["stream"] as? [String: Any])?["working"] as? Bool == true { self.askFirst("takeover:\(x.id)") } else { self.streamAct(x, "takeover") }
            }
            v.translatesAutoresizingMaskIntoConstraints = true
            addSubview(v)
            traceA = v
        }
        traceA?.setAccessibilityLabel(t("desk.traceA11yOpen", ["title": w.title]))
        traceTimer?.invalidate()
        traceTimer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: true) { [weak self] _ in self?.pollTraceA() }
        log.append("trace open \(w.id)")
        drawTraceA()
        pollTraceA()
        needsLayout = true
    }

    /// Hide: the bar folded again.
    func closeTraceA() {
        traceTimer?.invalidate()
        traceTimer = nil
        traceA?.removeFromSuperview()
        traceA = nil
        traceAWork = nil
        traceAData = nil
        log.append("trace hidden")
        needsLayout = true
    }

    /// Its calls and log from the hub (GET /api/desk/trace: the runner's trace.jsonl).
    private func pollTraceA() {
        guard let id = traceAWork, let st = current, let w = st.work(id), let h = host else { return }
        guard let sf = (w.liveSessions.last ?? w.sessions.last { ($0["shown"] as? Bool) ?? false })?["surfaceId"] as? String else { return }
        let key = "\(w.project)/\(sf)".addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
        h.hub.get("/api/desk/trace?key=\(key)") { [weak self] code, j in
            guard let self, self.traceAWork == id, code == 200 else { return }
            self.traceAData = j
            self.drawTraceA()
        }
    }

    /// Its head's tabs (the pieces of work running), the cards chip and its two columns.
    private func drawTraceA() {
        guard let v = traceA, let id = traceAWork, let st = current else { return }
        let running = st.works.filter { $0.state != "accepted" && (!$0.liveSessions.isEmpty || $0.id == id) }
        var seen = Set<String>()
        var tabs: [TraceTab] = []
        for x in running {
            let twice = running.filter { $0.projectName == x.projectName }.count > 1
            let name = twice ? "\(x.projectName) · \(x.title)" : x.projectName
            if seen.insert(name).inserted { tabs.append(TraceTab(id: x.id, name: name, on: x.id == id)) }
        }
        let w = st.work(id)
        v.show(traceAData ?? [:], tabs: tabs, cards: w.map { DeskView.onCards($0) } ?? false)
        v.layoutSubtreeIfNeeded()
    }
    /// The sidebar's foot: Settings and Open on (DeskSide.swift), and the sidebar's edge.
    let foot = Box()
    let sideLine = Box(fill: "sep")
    /// The sidebar's pages, pinned at its top (the projects scroll under them, in `nav`).
    let sidePages = Flipped()
    /// A page under the sidebar (docs/NAVIGATION.md): a page file's key ("ideas", "rules", "ship", one Pages lists), or
    /// "pages" (the list of them); nil: the Desk, Talk or a project.
    private(set) var page: String?
    /// The page file's view shown under the sidebar (the board's page view for the Desk).
    private(set) var pageView: NSView?
    /// A notice's line at the head of what the Desk shows (DeskNotices.swift): an error with no row of its own, the
    /// undo of what its page did.
    var headBand: NSView?
    /// The project page's data (DeskProject.swift, GET /api/project/page): its project, the page, its signature; when
    /// it was asked last; Done showing every piece of work accepted.
    var projectPageData: (project: String, page: [String: Any], sig: String)?
    var projectAsked = Date.distantPast
    var doneAll = false
    var projectAgain = false
    /// Framing what it opened (docs/NAVIGATION.md, Routes from the Desk): only the top bar and the sidebar are the Desk's,
    /// the board's sheet (the tabs and their panes, a page) lies in the main area (`holeRect`), above the Desk; the top
    /// bar says what is shown ("Trace", a page's name). `onHole`: the main area moved (the window resized).
    var framed = false { didSet { if framed != oldValue { signature = ""; needsLayout = true } } }
    var framedWhat: String?
    var onHole: ((NSRect) -> Void)?
    var holeRect: NSRect {
        let x = nav.isHidden ? 0 : sideWNow
        return NSRect(x: x, y: DeskView.barH, width: max(10, bounds.width - x), height: max(10, bounds.height - DeskView.barH))
    }
    /// The project whose row was last brought into sight in the projects' list.
    private var scrolledTo: String?
    /// The project page's column narrow (its chat open beside it) when last laid out: its head drawn again when that changes.
    var ppNarrow: Bool?
    /// Talk (DeskTalk.swift, docs/TALK.md): its own Desk page in place of the main column, the projects column kept.
    let talkPage = DeskTalkPage()
    private(set) var talkShown = false
    private(set) var detail: Box?
    /// The panel beside the column, where it lies (read by the self-test).
    var detailFrame: NSRect? { detail?.frame }
    var signature = ""
    /// What the person typed in a call's field, by call (kept across a new state).
    var drafts: [String: String] = [:] { didSet { draftsChanged(oldValue, drafts) } }
    /// Words being typed (a box's own change): written without the box drawn again, the box owns its words.
    private var typingWrite = false
    func typed(_ f: () -> Void) { typingWrite = true; f(); typingWrite = false }
    /// Bumped for a box when the Desk itself changes what it holds (emptied after a send, a draft loaded, a line
    /// added): its part drawn again then, never for the words typed in it.
    var draftGen: [String: Int] = [:]
    private func draftsChanged<V: Equatable>(_ old: [String: V], _ new: [String: V]) {
        guard !typingWrite else { return }
        for k in Set(old.keys).union(new.keys) where old[k] != new[k] { draftGen[k, default: 0] += 1 }
    }
    /// A hub state that came while the person types, drawn once the typing pauses.
    private var typingHeld = false
    /// The keyboard in one of the Desk's boxes, typed in a moment ago or composing a word.
    private var typingHere: Bool {
        guard !Typing.before, let tv = window?.firstResponder as? NSTextView, tv.isFieldEditor, let f = tv.delegate as? NSView, f.isDescendant(of: self),
              f is DeskField || DeskView.cardField(tv) != nil else { return false }
        return tv.hasMarkedText() || CACurrentMediaTime() - Typing.lastKey < Typing.pause
    }
    /// The field with the keyboard (`tv`, the window's field editor) when it is one of a checkpoint card's own (a secret's,
    /// a drive's or another kind's: the panel's card, CheckpointCard): its card and which of its fields.
    static func cardField(_ tv: NSTextView) -> (card: CheckpointCard, role: String)? {
        guard tv.isFieldEditor, let f = tv.delegate as? NSView else { return nil }
        var v: NSView? = f.superview
        while let x = v { if let c = x as? CheckpointCard { return c.role(of: f).map { (c, $0) } }; v = x.superview }
        return nil
    }
    /// The calls being answered now.
    var busy: Set<String> = []
    /// A confirm open in place (DeskWorktree.swift): "rollback:<work>" (Roll back), "wt-remove:<work>" (Remove its worktree).
    var confirming: Set<String> = []
    /// The Ready to accept cards opened in place, by piece of work (DeskAccept.swift).
    var accOpen: Set<String> = []
    /// Done today opened (2026-12-15: "it should be collapsed, it's secondary info"): folded at every launch, never kept.
    var doneOpen = false
    private var focusedCall: String?
    /// For the self-test: buttons and rows by name.
    var buttons: [String: RButton] = [:]
    var rows: [String: DeskPress] = [:]
    var fields: [String: DeskField] = [:]
    /// Your calls as drawn, top to bottom: each card's key and when it was asked (read by the self-test).
    var callOrder: [(key: String, at: Date?)] = []
    /// The reply boxes' arrows, by their field's name (read by the self-test).
    var sendButtons: [String: DeskSendButton] = [:]
    /// A pick call's pictures, "call:<id>:<n>" (read by the self-test).
    private(set) var tiles: [String: CoverImage] = [:]
    /// The "N of M proven" of each piece of work in Moving, by work (read by the self-test).
    private(set) var provenLabels: [String: NSTextField] = [:]
    /// The replies' previews on the Back to you cards, by card, and the detail's whole reply (read by the self-test).
    var folds: [String: DeskFold] = [:]
    private(set) var detailReply: DeskWell?
    /// The sessions whose "Give it a done-when" is open in the reply panel (else one line to open it).
    private var doneWhenOpen: Set<String> = []
    /// What it last did, for the self-test.
    @Capped var log: [String] = []
    /// The checkpoint cards built for a secret or a drive, kept per call as the panel keeps them (what was typed in a
    /// secret's field among it, in memory only, until the call closes: update forgets it).
    private var cardUI: [String: CardUI] = [:]
    /// The checkpoint cards of this build, by call, in the order built (a call's card in the column and in the panel):
    /// the one with the keyboard before the build gets it back after.
    var checkpointCards: [String: [CheckpointCard]] = [:]
    static var barH: CGFloat { newDesk ? ND.bar : 64 }
    static let pad: CGFloat = 28
    /// The middle column's least width: a Moving line with its project, its tags, Open its chat, its time and model.
    static let mainMin: CGFloat = 440
    /// The panel's least width: narrower than its own when the window has not the room beside the column.
    static let detailMin: CGFloat = 380
    /// The window's least content width while the Desk shows: the column at its least beside the panel at its least,
    /// the projects column folded away for them (wider than the column at its least beside the projects column).
    static let minWidth: CGFloat = pad + 4 + mainMin + 20 + detailMin + 24
    /// The sidebar's width (the navigation picture A), and where the column starts beside it.
    static let sideW: CGFloat = 256
    static let navX: CGFloat = sideW + pad
    /// The new Desk (NewDesk.swift): what it keeps, its right column and the foot under an open conversation.
    let nd = NewDeskState()

    init() {
        super.init(fill: "win")
        for v in [top, sidePages, nav, column, nd.wait, nd.foot, pinBar, pageColumn, traceBar, foot, sideLine, talkPage, carryHost] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = true; addSubview(v) }
        pinBar.isHidden = true
        column.contentView.postsBoundsChangedNotifications = true
        NotificationCenter.default.addObserver(forName: NSView.boundsDidChangeNotification, object: column.contentView, queue: .main) { [weak self] _ in self?.pinUpdate() }
        watchTouches()
        talkPage.desk = self
        talkPage.isHidden = true
        column.hasVerticalScroller = true
        pageColumn.hasVerticalScroller = true
        pageColumn.isHidden = true
        // The sidebar's list: no scroller over its counts; an edge under the pinned pages once it scrolls, a fade at
        // its foot while more is below (the sweep's notes, 2026-12-01; SESS-033 had both).
        nav.hasVerticalScroller = false
        for v in [sideEdge, sideFade] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = true; addSubview(v) }
        nav.contentView.postsBoundsChangedNotifications = true
        NotificationCenter.default.addObserver(forName: NSView.boundsDidChangeNotification, object: nav.contentView, queue: .main) { [weak self] _ in self?.sideEdges() }
        let line = Box(fill: "sep")
        line.frame = NSRect(x: 0, y: DeskView.barH - 1, width: 6000, height: 1)
        top.addSubview(line)
        if DeskView.newDesk { line.fill = "sheet-ring"; top.fill = "nd-bar"; sideLine.fill = "sheet-ring"; fill = "win" }
        traceBar.appearance = NSAppearance(named: .darkAqua)
        traceBar.setAccessibilityRole(.button)
        setAccessibilityRole(.group)
        setAccessibilityLabel(t("desk.title"))
    }
    required init?(coder: NSCoder) { fatalError() }

    override var acceptsFirstResponder: Bool { true }

    var detailShown: Bool { selected != nil || selectedCall != nil || selectedSession != nil || (ndHere && (nd.pastShown != nil || nd.talks.open != nil)) }

    /// The selected session as it last was (its panel drawn from it while the hub's list leaves it out), and since when
    /// it has been missing.
    var heldSession: HubDeskSession?
    var heldGoneSince: Date?
    static let heldGrace: TimeInterval = 30
    /// The selected session left the board for good: missing past the grace and no longer on the board at all.
    func sessionEnded(_ st: HubState, _ key: String) -> Bool {
        guard let g = heldGoneSince, heldSession?.key == key else { return false }
        // A hand-off whose fresh session is still starting: the panel goes to it once it is listed, never "has ended".
        if let h = handOff, h.from == key, Date().timeIntervalSince(h.at) < DeskView.handOffWait { return false }
        return Date().timeIntervalSince(g) >= DeskView.heldGrace && st.find(key) == nil
    }

    /// The open session's hand-off (hub/docs/HANDOFF.md, Where the hand-off lands): its key, its fresh session's id and
    /// tab as the board said them (kept: the old one can leave the board before the fresh one is on it), and since when.
    var handOff: (from: String, sid: String?, surface: String?, at: Date)?
    /// The hand-offs the panel followed, by the old session's key: that session picked again afterwards stays.
    private var handOffsFollowed: Set<String> = []
    /// How long a hand-off's fresh session is waited for before the old one's panel says it has ended.
    static let handOffWait: TimeInterval = 120

    /// The session whose panel is open handed off (2026-12-16: "After a hand off the old chat stays focused"): the panel
    /// moves to its fresh session as soon as the Desk or the project's page lists it, on the tab it showed (its chat on
    /// Chat), with the words typed and not sent in its box and the files added to it. Once a hand-off.
    private func followHandOff(_ st: HubState) {
        guard let k = selectedSession, !handOffsFollowed.contains(k) else { return }
        if let old = st.find(k)?.session, ["written", "resumed"].contains(old.handoff?["state"] as? String ?? ""), (old.handoff?["resumeError"] as? String) == nil {
            let sid = old.raw["freshSession"] as? String, sf = old.raw["freshSurface"] as? String
            if sid != nil || sf != nil {
                if handOff?.from != k { DispatchQueue.main.asyncAfter(deadline: .now() + DeskView.handOffWait + 0.5) { [weak self] in guard let self else { return }; self.signature = ""; self.update(self.current) } }
                handOff = (k, sid ?? (handOff?.from == k ? handOff?.sid : nil), sf, handOff?.from == k ? handOff!.at : Date())
            }
        }
        guard let h = handOff, h.from == k else { return }
        var to: String?
        for p in st.projects { for x in p.sessions where "\(p.id)/\(x.surfaceId)" != k {
            if let sid = h.sid, x.sessionId == sid { to = "\(p.id)/\(x.surfaceId)" }
            else if to == nil, let sf = h.surface, x.surfaceId.caseInsensitiveCompare(sf) == .orderedSame { to = "\(p.id)/\(x.surfaceId)" }
        } }
        guard let to, st.deskSession(to) ?? pageSession(to) != nil else { return }
        handOffsFollowed.insert(k)
        handOff = nil
        let from = "say:\(k)", into = "say:\(to)"
        let focused = fields[from].map { f in f.currentEditor() != nil && window?.firstResponder === f.currentEditor() } ?? false
        if let w = drafts[from], !w.isEmpty, (drafts[into] ?? "").isEmpty { drafts[into] = w }
        drafts[from] = nil
        if let picks = DeskAttach.picks[k], !picks.isEmpty { DeskAttach.picks[to] = (DeskAttach.picks[to] ?? []) + picks; DeskAttach.picks[k] = nil }
        if focused { wantFocus = into }
        selectedSession = to
        heldGoneSince = nil
        if panelTab == .chat { attachChat(to, lastReply: false) }
        signature = ""
        log.append("hand-off \(k): its panel follows to \(to)")
    }

    /// How many tabs the window's terminal has (Trace holds them).
    var terminalTabs: () -> Int = { 0 }

    /// The edge under the pinned pages (the list scrolled under them) and the fade at the list's foot (more below).
    let sideEdge = Box(fill: "sep")
    let sideFade = DeskListFade()
    func sideEdges() {
        let doc = nav.documentView?.frame.height ?? 0, y = nav.contentView.bounds.minY, h = nav.contentView.bounds.height
        sideEdge.isHidden = nav.isHidden || y <= 1
        sideFade.isHidden = nav.isHidden || y + h >= doc - 1
    }

    override func layout() {
        super.layout()
        let W = bounds.width, H = bounds.height, p = DeskView.pad, y0 = DeskView.barH + 24
        top.frame = NSRect(x: 0, y: 0, width: W, height: DeskView.barH)
        // The sidebar (DeskSide.swift): its rows 12 in from its edges, its foot at the bottom, a line at its right edge.
        let sw = sideWNow, footH: CGFloat = DeskView.newDesk ? 40 : 56
        let cols = columns(W)
        nav.isHidden = !cols.nav; foot.isHidden = !cols.nav; sideLine.isHidden = !cols.nav; sidePages.isHidden = !cols.nav
        sideLine.frame = NSRect(x: sw - 1, y: DeskView.barH, width: 1, height: max(1, H - DeskView.barH))
        foot.frame = NSRect(x: 12, y: H - footH - 8, width: sw - 25, height: footH)
        // The pages pinned at the top, the projects' list scrolling between them and the foot.
        // (Measured once a view: the same pages keep their height.)
        let ph: CGFloat
        if let v = sidePages.subviews.first {
            if let m = sidePagesH, m.view === v { ph = m.h } else { ph = ceil(v.fittingSize.height); sidePagesH = (v, ph) }
        } else { ph = 0 }
        sidePages.frame = NSRect(x: 12, y: DeskView.barH + 16, width: sw - 25, height: ph)
        sidePages.subviews.first?.frame = sidePages.bounds
        nav.frame = NSRect(x: 12, y: sidePages.frame.maxY + 14, width: sw - 25, height: max(10, foot.frame.minY - 6 - sidePages.frame.maxY - 14))
        sideEdge.frame = NSRect(x: 12, y: nav.frame.minY - 1, width: sw - 25, height: 1)
        sideFade.frame = NSRect(x: 12, y: nav.frame.maxY - 28, width: sw - 25, height: 28)
        sideEdges()
        let dw = cols.dw
        if let d = detail { d.frame = NSRect(x: W - dw - 24, y: DeskView.barH + 20, width: dw, height: max(10, H - DeskView.barH - 44)) }
        // The chat drawn at the panel's width, as narrowed.
        if let c = chat, panelTab == .chat, detail != nil, dw > 0, c.width != DeskView.chatWidth(dw) { c.width = DeskView.chatWidth(dw); c.render(force: true) }
        picture?.frame = bounds
        let x0 = cols.nav ? navXNow : p + 4
        // Beside the detail: 20 between them; else to the right margin. Never past either (a window under the Desk's
        // least width, only for a moment, as it grows to it).
        let over = panelOver(W)
        let mw = max(1, over ? W - x0 - p - 4 : dw > 0 ? W - 24 - dw - 20 - x0 : W - x0 - p - 4)
        traceBar.frame = NSRect(x: x0, y: H - p - 54, width: mw, height: 54)
        // Trace open for a worker on cards: its panel where the bar was, taller, the column above it.
        // It spans the column and the panel beside it (the trace picture A: the calls beside a log that reads whole),
        // the panel shortened above it.
        if let ta = traceA {
            let th = min(480, max(300, (H - y0) * 0.5))
            let right = dw > 0 ? W - 24 : x0 + mw
            ta.frame = NSRect(x: x0, y: H - p - th, width: right - x0, height: th)
            ta.isHidden = talkShown
            if let d = detail { d.frame.size.height = max(10, ta.frame.minY - 18 - d.frame.minY) }
        }
        traceBar.isHidden = traceA != nil
        let mf = NSRect(x: x0, y: y0, width: mw, height: max(10, (traceA?.frame.minY ?? traceBar.frame.minY) - 18 - y0))
        columnBase = mf
        column.frame = pinOn ? DeskView.underPin(mf, pinH) : mf
        pinBar.frame = NSRect(x: mf.minX, y: mf.minY - DeskView.pinAbove, width: mf.width, height: pinH + DeskView.pinAbove)
        pageColumn.frame = mf
        // Talk: the page where the main column and Trace were, to the window's right edge.
        let filed = pageView != nil
        // The panel over the main column (too narrow for both): the column hidden under it.
        let under = detail != nil && over
        column.isHidden = talkShown || filed || under || onOwnPage; pageColumn.isHidden = talkShown || filed || under || !onOwnPage
        pinBar.isHidden = column.isHidden || !pinOn
        traceBar.isHidden = talkShown || traceA != nil || page != nil || under; talkPage.isHidden = !talkShown
        if talkShown { talkPage.frame = NSRect(x: navXNow, y: DeskView.barH, width: max(10, W - navXNow), height: max(10, H - DeskView.barH)) }
        // A page file under the sidebar: from the sidebar's edge to the window's.
        if let pv = pageView {
            // Its content on the Desk's column (the file page has its own 17 in; the column starts pad in).
            let x = cols.nav ? sideWNow : 0
            let bh: CGFloat = headBand.map { $0.superview === self ? ceil($0.fittingSize.height) + 16 : 0 } ?? 0
            if let b = headBand, b.superview === self { b.frame = NSRect(x: x + 24, y: DeskView.barH + 12, width: max(10, W - x - 48), height: bh - 16) }
            pv.frame = NSRect(x: x, y: DeskView.barH + bh, width: max(10, W - x), height: max(10, H - DeskView.barH - bh))
        }
        // Framing what it opened: nothing of its own in the main area.
        if framed {
            for v in [column, pinBar, pageColumn, traceBar, talkPage] as [NSView] { v.isHidden = true }
            pageView?.isHidden = true; detail?.isHidden = true; traceA?.isHidden = true; picture?.isHidden = true
            onHole?(holeRect)
        } else { pageView?.isHidden = false; detail?.isHidden = false }
        // The list of pages and a project's page: the column to the bottom, no Trace under it (the project page has its
        // sessions as Trace).
        if page == "pages" || page == "activity" || page.map({ DeskView.nativePages.contains($0) }) == true || scope != nil { traceBar.isHidden = true; if traceA == nil { pageColumn.frame.size.height = max(10, H - p - y0) } }
        if scope != nil {
            let n = main.frame.width < 780
            if ppNarrow != nil, n != ppNarrow { DispatchQueue.main.async { [weak self] in guard let self else { return }; self.signature = ""; self.update(self.current) } }
            ppNarrow = n
        }
        if DeskView.newDesk { ndPlace() }
    }

    /// The columns at a width: the panel at its own width while the column keeps its least beside it, else narrowed
    /// down to its least; past that the sidebar folds away.
    func columns(_ W: CGFloat) -> (nav: Bool, dw: CGFloat) {
        // The sidebar stays at every width (the maintainer's notes, 2026-12-01: never gone with nothing in its place);
        // only Ctrl+Cmd+S folds it (sideHidden).
        let nav = !sideHidden
        guard detailShown else { return (nav, 0) }
        if ndHere { return (nav, ndFrames(W).left) }
        let x0 = nav ? navXNow : DeskView.pad + 4
        let least = min(detailW, DeskView.detailMin)
        let room = W - x0 - 20 - 24 - DeskView.mainMin
        if room >= least { return (nav, min(detailW, room)) }
        // Too narrow for both: the panel over the main column, from the sidebar's edge (Esc or its x closes it).
        return (nav, max(least, W - x0 - 24))
    }
    /// Ctrl+Cmd+S on the Desk: its sidebar folded away or back.
    var sideHidden = false { didSet { if sideHidden != oldValue { needsLayout = true } } }
    func toggleSide() { sideHidden.toggle(); log.append("sidebar \(sideHidden ? "folded" : "back")") }
    /// The panel lies over the main column (a window too narrow for both).
    func panelOver(_ W: CGFloat) -> Bool {
        let c = columns(W)
        return c.dw > 0 && c.dw >= W - (c.nav ? navXNow : DeskView.pad + 4) - 24 - 1
    }
    /// Cmd+W on the Desk: what it has open closes (a picture, a proof, the panel, Talk, a page); nil when nothing is.
    func closeFront() -> String? {
        if picture != nil { closePicture(); return "picture" }
        if ndHere, nd.pastShown != nil { ndClose(); return "past" }
        if ndHere, nd.talks.open != nil, selected == nil, selectedSession == nil, selectedCall == nil { ndClose(); return "conversation" }
        if selectedProof != nil { closeProof(); return "proof" }
        if detailShown { selected = nil; selectedCall = nil; selectedSession = nil; signature = ""; update(current); return "panel" }
        if talkShown { talkShown = false; signature = ""; update(current); return "talk" }
        if page != nil { pageBack(); return "page" }
        return nil
    }
    /// The chat's width in a panel this wide (the card's padding and the chat's own margin).
    static func chatWidth(_ panel: CGFloat) -> CGFloat { panel - (newDesk ? 32 : 36) - 12 }

    // MARK: what it shows

    /// Talk, from its row at the foot of the projects column.
    func showTalk() {
        // The new Desk has no page of its own for it: the box.
        if DeskView.newDesk { ndBoxWith(""); return }
        if framed { host?.unframe() }
        leavePage()
        talkShown = true
        selected = nil; selectedCall = nil; selectedSession = nil; selectedProof = nil
        signature = ""
        log.append("talk")
        update(current)
        window?.makeFirstResponder(talkPage.field)
    }

    /// The session panel's "···" (docs/NAVIGATION.md, Carried over, kept from the old panel): Hand off now and Close
    /// session, allocating the session behind its piece of work; Open in terminal (Trace) for the rest.
    func sessionMenu(_ st: HubState, _ x: HubDeskSession) -> NSMenu {
        let m = NSMenu()
        m.addItem(MenuAction.item(t("desk.handOffNow")) { [weak self] in
            self?.log.append("hand off \(x.key)")
            self?.host?.hub.post("/api/handoff", ["projectId": x.project, "surfaceId": x.surfaceId]) { [weak self] code, j in
                if code == 200 { self?.said(j["say"] as? String ?? t("session.handOffQueued")) } else { self?.failed("session:\(x.key)", j["error"] as? String ?? "\(code)") }
            }
        })
        if let sid = st.find(x.key)?.session.sessionId {
            m.addItem(MenuAction.item(t("desk.closeSession")) { [weak self] in
                self?.log.append("close session \(x.key)")
                self?.host?.hub.post("/api/sessions/close", ["ids": [sid]]) { [weak self] code, j in
                    if code != 200 { self?.failed("session:\(x.key)", j["error"] as? String ?? "\(code)") } else { self?.select(session: nil) }
                }
            })
        }
        m.addItem(.separator())
        m.addItem(MenuAction.item(t("pp.openInTerminal")) { [weak self] in self?.host?.openSession(x.key) })
        return m
    }
    func sessionMenuButton(_ st: HubState, _ x: HubDeskSession) -> NSView {
        let more = DeskPress(radius: 7)
        let dots = hstack([fixedLabel("···", Fonts.pt(15, .bold), "tx2")], spacing: 0, insets: NSEdgeInsets(top: 2, left: 6, bottom: 4, right: 6))
        more.addSubview(dots)
        dots.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([dots.leadingAnchor.constraint(equalTo: more.leadingAnchor), dots.trailingAnchor.constraint(equalTo: more.trailingAnchor),
                                     dots.topAnchor.constraint(equalTo: more.topAnchor), dots.bottomAnchor.constraint(equalTo: more.bottomAnchor)])
        more.key = "sessionMenu:\(x.key)"
        more.toolTip = t("desk.sessionMenuTip")
        more.setAccessibilityRole(.popUpButton)
        more.setAccessibilityLabel(t("desk.sessionMenuTip"))
        more.onPress = { [weak self, weak more] in
            guard let self, let more, let st = self.current else { return }
            self.sessionMenu(st, x).popUp(positioning: nil, at: NSPoint(x: 0, y: more.bounds.height + 4), in: more)
        }
        rows["sessionMenu:\(x.key)"] = more
        return more
    }

    /// Talk, its box filled with words for the person to finish and send (a project's Talk about it, Draft it in Talk).
    func talkAbout(_ words: String, project: String? = nil) {
        if DeskView.newDesk { ndBoxWith(words, project: project); return }
        showTalk()
        talkPage.field.stringValue = words
        talkPage.field.invalidateIntrinsicContentSize()
        log.append("talk about: \(words.prefix(40))")
    }

    func show(project: String?, work: String? = nil) {
        if framed { host?.unframe() }
        leavePage()
        talkShown = false
        if project != scope { doneAll = false }
        scope = project
        selected = work
        selectedProof = nil
        // A piece of work just started: selected once the hub lists it.
        if let w = work, current?.work(w) == nil { pendingWork = w }
        selectedCall = nil
        selectedSession = nil
        signature = ""
        log.append("scope \(project ?? "all")\(work.map { " work \($0)" } ?? "")")
        update(current)
    }

    /// A page under the sidebar (docs/NAVIGATION.md): Ideas, Rules, Ship, a page Pages lists, or "pages", the list.
    func showPage(_ key: String) {
        // Retired pages (docs/NAVIGATION.md step 6, Routes kept): Plans the Desk, Objectives a project's page, Decisions Rules.
        if key == "plans" || key == "objectives" || key == "decisions" { host?.route(key); return }
        if framed { host?.unframe() }
        leavePage()
        talkShown = false
        scope = nil
        selected = nil; selectedCall = nil; selectedSession = nil; selectedProof = nil
        page = key
        // The Desk's own views (Activity), Ideas, Rules and Pages are drawn by the Desk; only a page file mounts its page view.
        if key == "ideas" { fetchIdeas(force: true) }
        if key == "rules" { fetchRules(force: true) }
        if key != "pages", !DeskView.deskViews.contains(key), !DeskView.nativePages.contains(key), let v = host?.filePage(key) {
            pageView = v
            v.isHidden = false
            v.translatesAutoresizingMaskIntoConstraints = true
            addSubview(v, positioned: .below, relativeTo: top)
        }
        signature = ""
        log.append("page \(key)")
        update(current)
    }

    /// The page under the sidebar goes (another page shown): its view back to the board.
    private func leavePage() {
        // Rules' decisions taken back here and a box open on it: gone once the page is left.
        if page == "rules" { deskPages.takenBack = [:]; deskPages.editing = nil; deskPages.openRepeat = nil; deskPages.lit = nil }
        page = nil
        if let v = pageView, v.superview === self { v.removeFromSuperview() }
        pageView = nil
    }

    func select(work: String?) {
        workChosen(work)
        update(current)
    }

    /// A piece of work chosen for the panel, drawn at the next build.
    func workChosen(_ work: String?) {
        selected = work
        selectedProof = nil
        selectedCall = nil
        selectedSession = nil
        signature = ""
        log.append("select \(work ?? "none")")
    }

    /// A proof opened large (DeskProofs.swift): its piece of work selected, the proof in the panel.
    func selectProof(work: String, key: String) {
        selected = work
        selectedCall = nil
        selectedSession = nil
        selectedProof = key
        signature = ""
        log.append("proof \(work) \(key)")
        update(current)
    }

    func select(call: String?) {
        selectedCall = call
        selected = nil
        selectedProof = nil
        selectedSession = nil
        signature = ""
        log.append("select call \(call ?? "none")")
        update(current)
    }

    /// A live session of no piece of work: its detail beside the list.
    func select(session key: String?) {
        // Its panel on the side of the switch the person chose last (tabChosen), whatever was open before.
        if key != nil { panelTab = tabChosen }
        selectedSession = key
        if panelTab == .chat, let k = key { attachChat(k, lastReply: false) }
        selected = nil
        selectedProof = nil
        selectedCall = nil
        signature = ""
        log.append("select session \(key ?? "none")")
        update(current)
    }

    /// Open its chat: the session's panel on Chat, at its foot, or at its last reply (Read it all).
    func openChat(_ key: String, lastReply: Bool = false) {
        // The work of a conversation is that conversation.
        if DeskView.newDesk, let st = current, let id = ndTalkOf(st, chat: key)?["id"] as? String { ndOpenTalk(id); return }
        chatChosen(key, lastReply: lastReply)
        update(current)
    }

    /// Its chat chosen for the panel, drawn at the next build (a folded call pressed: unfolded and its chat in one build).
    func chatChosen(_ key: String, lastReply: Bool = false) {
        selectedSession = key
        selected = nil
        selectedCall = nil
        panelTab = .chat
        attachChat(key, lastReply: lastReply)
        signature = ""
        log.append("chat \(key)\(lastReply ? " at its last reply" : "")")
    }

    /// A piece of work's row in Working pressed: its panel on the side of the switch the person chose last (tabChosen),
    /// as a session's row: its worker's chat on Chat (DeskWorkChat.swift), else its Details.
    func rowPressed(work w: HubWork) {
        if tabChosen == .chat, let st = current, let k = workChatKey(st, w) { log.append("row \(w.id) on its chat"); openChat(k) } else { select(work: w.id) }
    }

    /// The panel's Chat / Working switch: the side chosen, kept for every row opened after (tabChosen).
    func showTab(_ tab: PanelTab) {
        tabChosen = tab
        guard tab != panelTab else { return }
        panelTab = tab
        if tab == .chat, let k = selectedSession { attachChat(k, lastReply: false) }
        signature = ""
        log.append("tab \(tab == .chat ? "chat" : "other")")
        update(current)
    }

    func attachChat(_ key: String, lastReply: Bool) {
        if let c = chat, c.key == key { c.reopen(lastReply: lastReply); return }
        chat?.active = false
        if let c = chatsKept.first(where: { $0.key == key }) { chat = c; chatsKept = [c] + chatsKept.filter { $0 !== c }; c.reopen(lastReply: lastReply); return }
        let c = DeskChat(key: key, hub: host?.hub, lastReply: lastReply)
        c.onTrace = { [weak self] in self?.log.append("trace session \(key)"); self?.host?.openSession(key) }
        c.keyOf = { [weak self] sid in
            guard let st = self?.current else { return nil }
            for p in st.projects { for x in p.sessions where x.sessionId == sid { let k = "\(p.id)/\(x.surfaceId)"; if st.deskSession(k) != nil { return k } } }
            return nil
        }
        c.onEarlier = { [weak self] k in self?.openChat(k) }
        c.onPicture = { [weak self] img, u, rec in self?.showPicture(img, whole: u, rec: rec) }
        chat = c
        chatsKept = [c] + chatsKept.prefix(5)
        c.refresh()
    }

    /// A screenshot of the chat larger, over the Desk; a press or Esc closes it.
    /// `whole`: the picture's URL, read whole (HubClient.wholePicture) to take the copy's place.
    func showPicture(_ img: NSImage, whole: String? = nil, rec: (letter: String, words: String)? = nil) {
        picture?.removeFromSuperview()
        let p = DeskPictureView(img)
        if let r = rec { p.say(rec: r) }
        if let u = whole, let hub = host?.hub, let w = hub.wholePicture(u, { [weak p] w in if let w { p?.shown = w } }) { p.shown = w }
        p.onClose = { [weak self] in self?.closePicture() }
        p.frame = bounds
        addSubview(p)
        picture = p
        log.append("picture shown")
    }

    func closePicture() {
        picture?.removeFromSuperview()
        picture = nil
        log.append("picture closed")
    }

    /// Done today's head: its title and count as every section's head (DK.head), the chevron of a folded section
    /// (DeskIdeas.swift parkedFold); the whole head presses. Pinned like any head (DeskPin.swift).
    private func doneFold(_ n: Int) -> NSView {
        let open = doneOpen
        let v = part("head:desk.doneToday:fold", "\(n)|\(open)") {
            let head = DeskPress(radius: 8)
            let title = t("desk.doneToday")
            let hl = hstack([label(title, Fonts.pt(17, .bold)), fixedLabel("· \(n)", Fonts.pt(17, .bold), "ok"), Icon(open ? "down" : "chevron", "tx3", size: 11), spring()], spacing: 6)
            head.addSubview(hl)
            hl.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([hl.leadingAnchor.constraint(equalTo: head.leadingAnchor), hl.trailingAnchor.constraint(equalTo: head.trailingAnchor), hl.topAnchor.constraint(equalTo: head.topAnchor), hl.bottomAnchor.constraint(equalTo: head.bottomAnchor)])
            head.key = "desk:doneFold"
            head.setAccessibilityRole(.button)
            head.setAccessibilityLabel("\(title), \(n)")
            head.setAccessibilityExpanded(open)
            head.onPress = { [weak self] in self?.toggleDone() }
            rows["doneFold"] = head
            return head
        }
        pinHeads.append(DeskPinHead(view: v, key: "desk.doneToday", title: t("desk.doneToday"), color: "ok", n: n, calls: false))
        return v
    }

    func toggleDone() {
        doneOpen.toggle()
        signature = ""
        log.append("done today \(doneOpen ? "open" : "folded")")
        update(current)
    }

    /// The sessions idle for days: listed, or folded into one line.
    func toggleStale() {
        showStale.toggle()
        signature = ""
        log.append("idle for days \(showStale ? "shown" : "folded")")
        update(current)
    }

    /// Esc: the detail closes, else back to all projects. False: nothing to do.
    func escape() -> Bool {
        if picture != nil { closePicture(); return true }
        if let m = nd.menu { m.close(); return true }
        if ndHere, nd.pastShown != nil { ndClose(); log.append("esc: past"); return true }
        if ndHere, nd.talks.renaming || nd.talks.editing != nil { nd.talks.renaming = false; nd.talks.editing = nil; ndAgain(); log.append("esc: words"); return true }
        if ndHere, nd.talks.open != nil, selected == nil, selectedSession == nil, selectedCall == nil { ndClose(); log.append("esc: conversation"); return true }
        if ndHere, !detailShown, nd.talks.options { nd.talks.options = false; nd.talks.new = false; ndAgain(); log.append("esc: options"); return true }
        if ndHere, nd.boxOpen { nd.boxOpen = false; ndAgain(); log.append("esc: box"); return true }
        if talkShown { talkShown = false; signature = ""; update(current); log.append("esc: talk"); return true }
        // A page of your own: back to Pages, where it was opened from; else (Activity too) the Desk.
        if page != nil { pageBack(); log.append("esc: page"); return true }
        // A proof opened large: back to its piece of work.
        if selectedProof != nil { closeProof(); log.append("esc: proof"); return true }
        if detailShown { selected = nil; selectedCall = nil; selectedSession = nil; signature = ""; update(current); log.append("esc: detail"); return true }
        if scope != nil { show(project: nil); log.append("esc: all projects"); return true }
        return false
    }

    /// The open checkpoints the Desk shows (every kind, on this machine or another), the newest first.
    /// A call answered from this Mac (the hub said yes: Notices' answered line) is no longer open here, the hub's next
    /// state not waited for: its answered line takes its card's place in the press's own build (NOTIFICATIONS.md, the
    /// answered line; the flow check of 0.1.126 timed an answer to its line at 100 to 346 ms, a hub state's trip).
    static func openCalls(_ st: HubState) -> [[String: Any]] {
        let gone = Notices.shared.answered
        return st.checkpoints.filter { ($0["state"] as? String) == "open" && gone[$0["id"] as? String ?? ""] == nil }.sorted { ($0["created_at"] as? String ?? "") > ($1["created_at"] as? String ?? "") }
    }

    /// The pieces of work of a project (nil: all); accepted and done ones only today's.
    func shown(_ st: HubState, _ pid: String?) -> [HubWork] {
        st.works.filter { w in (pid == nil || w.project == pid) && (w.state != "accepted" || When.date(w.acceptedAt).map { Calendar.current.isDate($0, inSameDayAs: When.now()) } ?? false) }
    }

    /// Each update's time on the main thread (ms) and whether it built the Desk again, the last 400 (SelfTestPerf.swift).
    private(set) var updates: [(ms: Double, built: Bool)] = []
    /// How many updates built the Desk again, all of them (`updates` keeps the last 400 only).
    private(set) var builtCount = 0
    /// Where the last build's time went, by step (ms; SelfTestPerf.swift).
    private(set) var buildSteps: [(String, Double)] = []
    private var stepAt = 0.0
    private func step(_ name: String) { let n = CACurrentMediaTime(); buildSteps.append((name, (n - stepAt) * 1000)); stepAt = n }
    private var updateBuilt = false

    // MARK: parts drawn again only when what they show changed (2026-12-02, 0.1.124: "most clicks have at least 1
    // second delay (collapsing idle, tapping a card or session)": every press and every hub state built the whole Desk
    // again, each card, each row and the panel, and laid them all out, half a second at 45 projects and 12 calls)

    /// What a part registered while it was built (the rows, buttons and fields the presses, the notices and the
    /// self-tests find by name), put back each time it is used again.
    struct PartRegs {
        var rows: [String: DeskPress] = [:], buttons: [String: RButton] = [:], fields: [String: DeskField] = [:]
        var sendButtons: [String: DeskSendButton] = [:], tiles: [String: CoverImage] = [:], folds: [String: DeskFold] = [:]
        var proven: [String: NSTextField] = [:], strip: [String: (String, Bool)] = [:]
        var reply: DeskWell?, detailW: CGFloat?
    }
    /// A row whose fill (and ring) say it is the one selected: set where it is when the selection moves, its part never
    /// built again for it (the flow check of 0.1.129: a press on another working row built the whole Working card again,
    /// each of its rows, then laid it out and drew it, for a ring that moved). Each such row's box, as long as it lives
    /// (shown, or kept in a part), with what it stands for.
    final class SelLook: NSObject {
        let work: String?, session: String?, ring: Bool
        init(work: String?, session: String?, ring: Bool) { self.work = work; self.session = session; self.ring = ring }
    }
    private let selLooks = NSMapTable<Box, SelLook>.weakToStrongObjects()
    /// `b` lit while its piece of work or its session is the one selected.
    func selLook(_ b: Box, work: String? = nil, session: String?, ring: Bool = false) -> Box {
        let l = SelLook(work: work, session: session, ring: ring)
        selLooks.setObject(l, forKey: b)
        applySel(b, l)
        return b
    }
    private func applySel(_ b: Box, _ l: SelLook) {
        let on = (l.work != nil && selected == l.work) || (l.session != nil && selectedSession == l.session)
        let f = on ? "card" : nil
        if b.fill != f { b.fill = f }
        if l.ring { let r = on ? "tx3" : nil; if b.ring != r { b.ring = r } }
    }
    /// Each such row lit or not as the selection is now.
    func applySel() {
        for case let b as Box in selLooks.keyEnumerator().allObjects { if let l = selLooks.object(forKey: b) { applySel(b, l) } }
    }
    /// A part as last built: its view, what it was built from, what it registered.
    struct Part { let view: NSView; let sig: String; var regs: PartRegs }
    private var parts: [String: Part] = [:]
    private var partsUsed: Set<String> = []
    /// What every part reads besides its own: a change draws everything again.
    private var partsEpoch = ""
    /// The part being built and whether it is built beside the one shown, to compare (RAVENRY_MAC_PARTS_CHECK): a part
    /// that rebuilds the view shown in place does so only for its own key, never for the copy beside it.
    var makingPart: (key: String, beside: Bool)?
    /// The parts built and the ones used again at the last build (SelfTestPerf.swift).
    private(set) var partsLast = (built: 0, reused: 0)

    /// The part named `key`: the view built last time while `sig` is the same (what it registered put back), else
    /// built by `make`.
    func part(_ key: String, _ sig: String, _ make: () -> NSView) -> NSView {
        partsUsed.insert(key)
        // Its times said in words ("3 min ago", "2 h"): built again at least once a minute, each part at its own second
        // so a draw never builds them all at once.
        let sig = sig + "|m\(Int((When.now().timeIntervalSince1970 + Double(UInt(bitPattern: key.hashValue) % 60)) / 60))"
        if let p = parts[key], p.sig == sig {
            if DeskView.partsCheck {
                // Built again beside it, its registrations put back as they were.
                let keep = (rows, buttons, fields, sendButtons, tiles, folds, provenLabels, seenStripTags, detailReply, detailW, nowLabels, steerLines, steerButtons, stopButtons, DeskAttach.photoButtons)
                // The kept one lit as the selection is now, as the one built beside it is.
                applySel()
                // The chat a panel holds goes into the one built beside it: put back where it was after.
                let cv = chat?.view, host = cv?.superview as? NSStackView
                let at = host.flatMap { h in cv.flatMap { h.arrangedSubviews.firstIndex(of: $0) } }
                let wasMaking = makingPart
                makingPart = (key, true)
                let fresh = make()
                makingPart = wasMaking
                (rows, buttons, fields, sendButtons, tiles, folds, provenLabels, seenStripTags, detailReply, detailW, nowLabels, steerLines, steerButtons, stopButtons, DeskAttach.photoButtons) = keep
                // Laid out at the width the one shown has (words that give way to the width are set at layout).
                let hold = NSView(frame: NSRect(origin: .zero, size: p.view.frame.size))
                fresh.translatesAutoresizingMaskIntoConstraints = false
                hold.addSubview(fresh)
                NSLayoutConstraint.activate([fresh.leadingAnchor.constraint(equalTo: hold.leadingAnchor), fresh.topAnchor.constraint(equalTo: hold.topAnchor),
                                             fresh.widthAnchor.constraint(equalToConstant: max(1, p.view.frame.width))])
                hold.layoutSubtreeIfNeeded()
                // The field with the keyboard is aside while the Desk is built (carry): read in its box, when it is this
                // part's own field (the same view it registered), as it will be put back.
                let aside = carrying.flatMap { c in p.regs.fields[c.key] === c.field && c.home.isDescendant(of: p.view) ? (c.home, c.field as NSView) : nil }
                let a = DeskView.partFace(p.view, aside: aside).components(separatedBy: "\n"), b = DeskView.partFace(fresh).components(separatedBy: "\n")
                if a != b {
                    let i = (0..<min(a.count, b.count)).first { a[$0] != b[$0] } ?? min(a.count, b.count)
                    staleParts.append("\(key) [\(i < a.count ? a[i] : "-") / \(i < b.count ? b[i] : "-")]")
                    log.append("part stale: \(key)")
                }
                if let cv, let host, let at, cv.superview !== host {
                    cv.removeFromSuperview()
                    host.insertArrangedSubview(cv, at: min(at, host.arrangedSubviews.count))
                    cv.translatesAutoresizingMaskIntoConstraints = false
                    cv.widthAnchor.constraint(equalTo: host.widthAnchor, constant: -(host.edgeInsets.left + host.edgeInsets.right)).isActive = true
                }
            }
            let r = p.regs
            rows.merge(r.rows) { $1 }; buttons.merge(r.buttons) { $1 }; fields.merge(r.fields) { $1 }
            sendButtons.merge(r.sendButtons) { $1 }; tiles.merge(r.tiles) { $1 }; folds.merge(r.folds) { $1 }
            provenLabels.merge(r.proven) { $1 }; seenStripTags.merge(r.strip) { $1 }
            if let w = r.reply { detailReply = w }
            if let w = r.detailW { detailW = w }
            partsLast.reused += 1
            return p.view
        }
        let b = (rows, buttons, fields, sendButtons, tiles, folds, provenLabels, seenStripTags.keys, detailReply, detailW)
        let wasMaking = makingPart
        makingPart = (key, false)
        let v = make()
        makingPart = wasMaking
        func added<V: AnyObject>(_ now: [String: V], _ was: [String: V]) -> [String: V] { now.filter { was[$0.key] !== $0.value } }
        var r = PartRegs()
        r.rows = added(rows, b.0); r.buttons = added(buttons, b.1); r.fields = added(fields, b.2); r.sendButtons = added(sendButtons, b.3)
        r.tiles = added(tiles, b.4); r.folds = added(folds, b.5); r.proven = added(provenLabels, b.6)
        r.strip = seenStripTags.filter { !b.7.contains($0.key) }
        if detailReply !== b.8 { r.reply = detailReply }
        if detailW != b.9 { r.detailW = detailW }
        parts[key] = Part(view: v, sig: sig, regs: r)
        partsLast.built += 1
        return v
    }

    /// JSON of `x`, keys sorted: a part's signature.
    static func sigOf(_ x: Any) -> String {
        guard JSONSerialization.isValidJSONObject([x]), let d = try? JSONSerialization.data(withJSONObject: [x], options: [.sortedKeys]) else { return "\(x)" }
        return String(decoding: d, as: UTF8.self)
    }

    /// Every piece of state a part draws besides the hub's data, by name, each by the ids it is about (a call's id, a
    /// work's, a session's key, a card's key): being answered, its draft, an edit or a confirm open, a list opened,
    /// what its box holds, its notice band, how long ago it finished. The Desk's signature carries all of it; a part's,
    /// what is about its own ids. scripts/partkeys-audit.mjs keeps it whole: every collection the Desk keeps, and
    /// every one of Notices', BgWorkView's and DeskAttach's it reads, is named here or said why it is not drawn.
    func viewState() -> [(String, [String: String])] {
        func set(_ s: Set<String>) -> [String: String] { Dictionary(s.map { ($0, "1") }, uniquingKeysWith: { a, _ in a }) }
        let n = Notices.shared
        return [
            ("busy", set(busy)), ("editingChecks", set(editingChecks)), ("making", set(making)), ("askPosting", set(askPosting)),
            ("writeOwn", set(writeOwn)), ("replyShown", set(replyShown)), ("seenOpened", set(seenOpened)), ("seenOpenMac", set(seenOpenMac)),
            ("confirming", set(confirming)), ("accOpen", set(accOpen)), ("editing", set(editing)), ("doneWhenOpen", set(doneWhenOpen)),
            // A box's words are its own (typing never draws its part again): only the Desk's own changes to them
            // (draftGen) and how many check lines there are.
            ("checkDrafts", checkDrafts.mapValues { "\($0.count)" }), ("localAsk", localAsk.mapValues { "\($0.askedAt)" }),
            ("stoppedAsk", stoppedAsk), ("draftGen", draftGen.mapValues { "\($0)" }),
        ] + (Typing.before ? [("checkDrafts", checkDrafts.mapValues { $0.joined(separator: "\n") }), ("drafts", drafts), ("outcomeDrafts", outcomeDrafts), ("addDrafts", addDrafts)] : []) + [
            ("proofOutput", proofOutput.mapValues { "\($0.count)" }),
            ("BgWorkView.open", set(BgWorkView.open)),
            ("DeskAttach.picks", DeskAttach.picks.mapValues { $0.map { "\($0.id)|\($0.saving)|\($0.path ?? "")" }.joined(separator: ",") }),
            ("Notices.failures", n.failures.mapValues { "\($0.head)|\($0.text)" }), ("Notices.bands", n.bands.mapValues { "\($0.head)|\($0.text)" }),
            ("Notices.readySince", Dictionary(n.readySinceKeys.map { ($0, n.finishedWords($0) ?? "") }, uniquingKeysWith: { a, _ in a })),
        ]
    }

    /// The Desk's own state on the items a part shows, by their ids, and their selection (and the panel's tab).
    /// `sel`: false for a part whose rows show the selection by selLook alone (set in place, never a reason to build).
    func partCtx(_ ids: [String], skip: Set<String> = [], sel: Bool = true) -> String {
        let ids = ids.filter { !$0.isEmpty }
        let on = { (k: String) in ids.contains { k.contains($0) } }
        var p: [String] = []
        for (name, m) in viewState() where !skip.contains(name) {
            for (k, v) in m where on(k) { p.append("\(name):\(k)=\(v)") }
        }
        if DeskView.newDesk { p.append("rail:\(ndRail)") }
        // Which one is selected, by its id, never only that one of its ids is: a part showing two rows draws its ring
        // again when the selection moves from one to the other (2026-12-02: "selected working card highlight doesnt
        // change when I select an other card").
        if sel, let x = selected, ids.contains(x) { p.append("sel:\(x)|\(selectedProof ?? "")") }
        if sel, let x = selectedCall, ids.contains(x) { p.append("selc:\(x)") }
        if sel, let x = selectedSession, ids.contains(x) { p.append("sels:\(x)|\(panelTab == .chat)") }
        return p.sorted().joined(separator: ";")
    }

    /// Self-tests (RAVENRY_MAC_PARTS_CHECK=1): each part used again is built again beside it and the two compared, word
    /// for word, control for control; a part shown stale is named here (SelfTestScreens.swift parts_never_stale).
    static let partsCheck = ProcessInfo.processInfo.environment["RAVENRY_MAC_PARTS_CHECK"] == "1"
    private(set) var staleParts: [String] = []

    /// What a part shows, as the person reads it: its words, its controls' titles and whether they can be pressed,
    /// what is hidden. Lines that tick by themselves (a time waited) are left out.
    /// Words with their times said in words masked ("3 min ago", "2 h", "just now"): a minute passing is not a stale part.
    static func timeless(_ s: String) -> String {
        s.replacingOccurrences(of: #"\b(\d+ ?(s|sec|min|mins|minutes?|h|hours?|d|days?|w)\b( ago)?|[Jj]ust now|\bnow\b)"#, with: "#", options: .regularExpression)
    }

    static func partFace(_ v: NSView, aside: (home: NSView, field: NSView)? = nil) -> String {
        var out: [String] = []
        func walk(_ x: NSView, _ hidden: Bool) {
            // Its own hiding is the Desk's (a kept chat's panel), never what it shows.
            let h = hidden || (x !== v && x.isHidden)
            // Lines that tick by themselves, and a chat (it draws itself, never part of a part's key).
            if x is DeskSince || x is DeskWaited || x is DeskChatView { return }
            if let b = x as? NSButton { out.append("b\(h ? "-" : "")\(b.title)|\(b.isEnabled)") }
            else if let f = x as? NSTextField { out.append("t\(h ? "-" : "")\(DeskView.timeless(f.stringValue))") }
            else if let d = x as? DocView { out.append("d\(h ? "-" : "")\(DeskView.timeless(d.text.string))") }
            if let p = x as? DeskPress { out.append("p\(p.key)|\(p.fill ?? "")") }
            // A selection's ring or fill, a band's colour: what marks a row, never only its words.
            // (A box words are typed in is lit while it has the keyboard: the keyboard's, never the part's.)
            else if let b = x as? Box { out.append("x\(h ? "-" : "")\(b.wellOnFocus || b is DeskSayBox || b is DeskSteerBox ? "well" : b.fill ?? "")|\((b as? DeskSayBox)?.own == true ? "own" : (b.ringsOnFocus ? b.beforeFocus?.0 ?? b.ring : b.ring) ?? "")") }
            // A box's field is its first view (DeskSayBox, DeskSteerBox, wellBox).
            if let a = aside, x === a.home { walk(a.field, h) }
            for c in x.subviews { walk(c, h) }
        }
        walk(v, false)
        return out.joined(separator: "\n")
    }

    /// The next build is for Idle folded or opened (DeskBoard setIdleOpen): the sidebar's list alone when nothing else
    /// changed since the last build.
    var sideOnlyNext = false
    private var lastSigNoIdle = ""

    /// The sidebar's list built again, everything else (the top bar, the pages' rows, the column, the panel, the
    /// notices) left as it is with what it registered.
    private func sideOnly(_ st: HubState, _ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession], t0: CFTimeInterval) {
        buildSteps = []
        stepAt = t0
        step("state")
        let inNav = { (v: NSView) in v.isDescendant(of: self.nav) }
        let keptRows = rows.filter { !inNav($0.value) }, keptButtons = buttons.filter { !inNav($0.value) }
        rows = [:]; buttons = [:]
        partsUsed = Set(parts.keys)
        partsLast = (0, 0)
        let side = sideAll(st, ws, calls, ds)
        let inList = { (v: NSView) in side.list.contains { v === $0 || v.isDescendant(of: $0) } }
        rows = keptRows.merging(rows.filter { inList($0.value) }) { $1 }
        buttons = keptButtons.merging(buttons.filter { inList($0.value) }) { $1 }
        step("side")
        let navY = nav.contentView.bounds.origin.y
        nav.set(side.list, layout: false)
        nav.needsLayout = true
        nav.layoutSubtreeIfNeeded()
        nav.keep(navY)
        step("layout")
        log.append("idle: the sidebar alone")
    }

    /// What the Desk read at its last build, by its signature's keys, and those that changed (PerfTrace only).
    private var sigKeys: [String: String] = [:]
    private var buildWhy: [String] = []

    /// Builds asked while `run` runs wait for its end, then one build draws them all (a press that changes two things).
    private var holding = 0, heldAsk = false
    func holdBuilds(_ run: () -> Void) {
        holding += 1
        run()
        holding -= 1
        if holding == 0, heldAsk { heldAsk = false; update(current) }
    }

    func update(_ st: HubState?) {
        if holding > 0 { heldAsk = true; return }
        let t0 = CACurrentMediaTime()
        updateBuilt = false
        defer {
            updates.append(((CACurrentMediaTime() - t0) * 1000, updateBuilt))
            // A slow press says which build took its time, and the build's slowest steps (SlowPress.swift).
            if SlowPress.timing, updateBuilt {
                SlowPress.took("desk build", (CACurrentMediaTime() - t0) * 1000)
                for (name, ms) in buildSteps where ms >= 20 { SlowPress.took("desk build step \(name)", ms) }
            }
            if updateBuilt { builtCount += 1 }
            if updates.count > 400 { updates.removeFirst(updates.count - 400) }
            if PerfTrace.on, updateBuilt { PerfTrace.line(String(format: "build %.1f (%@): ", (CACurrentMediaTime() - t0) * 1000, buildWhy.joined(separator: " ")) + buildSteps.map { "\($0.0) \(String(format: "%.1f", $0.1))" }.joined(separator: ", ") + "; parts \(partsLast.built) built, \(partsLast.reused) kept; column at \(Int(main.contentView.bounds.origin.y)) of \(Int(main.documentView?.frame.height ?? 0))\(main.isHidden ? " (hidden)" : "")\(framed ? ", framed" : "")") }
        }
        guard let st = pinned ?? st else { return }
        // A hub state while the person types in a box (never a press, which sets the signature to draw): held until
        // the typing pauses, so no keystroke waits for a draw and the box is never drawn again under the caret.
        if !signature.isEmpty, typingHere {
            if !typingHeld {
                typingHeld = true
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in guard let self else { return }; self.typingHeld = false; self.update(self.current) }
            }
            return
        }
        // A call he opened and moved on from folds in this build, the cards in sight staying where they are (seenRefold
        // draws it), never waiting for a hub state.
        let movedOn = seenMovedOn()
        if !movedOn.isEmpty { seenRefold(movedOn); return }
        // Everything, for the projects column (the same on every Desk page); the main column's, filtered to the project picked.
        let allCalls = DeskView.openCalls(st), allWs = shown(st, nil), allDs = st.deskSessions
        // A call answered, withdrawn or out of time: its card's own state goes, what was typed in a secret's field with it.
        let openIds = Set(allCalls.compactMap { $0["id"] as? String })
        for (id, u) in cardUI where !openIds.contains(id) { u.forget(); cardUI[id] = nil; checkpointCards[id] = nil }
        let calls = allCalls.filter { scope == nil || $0["projectId"] as? String == scope }
        let ws = shown(st, scope)
        let ds = allDs.filter { scope == nil || $0.project == scope }
        // A session just made a piece of work: that work selected once the hub lists it.
        if let pw = pendingWork, st.work(pw) != nil { selected = pw; selectedSession = nil; selectedCall = nil; pendingWork = nil; log.append("made \(pw): selected") }
        // A session the page lists (a project's page not read yet keeps it until it is).
        // A selected session's panel stays open across the hub's states (a session going from Back to you to working
        // can leave the Desk's list for a moment, 2026-12-02: the panel closed by itself after a send): drawn from what
        // it last was until it comes back. It closes only when the person closes it; a session gone from the board
        // for good says so in its panel (sessionEnded); one that handed off moves to its fresh session (followHandOff).
        followHandOff(st)
        if DeskView.newDesk { ndFirstCheck(st); ndFollow(st) }
        if let k = selectedSession {
            if let x = st.deskSession(k) ?? pageSession(k) { heldSession = x; heldGoneSince = nil }
            else if heldSession?.key == k {
                if heldGoneSince == nil {
                    heldGoneSince = Date()
                    log.append("session \(k): not in the hub's list, its panel kept")
                    DispatchQueue.main.asyncAfter(deadline: .now() + DeskView.heldGrace + 0.5) { [weak self] in guard let self else { return }; self.signature = ""; self.update(self.current) }
                }
            } else if pendingWork == nil, !(scope != nil && projectData == nil) { selectedSession = nil }
        } else { heldSession = nil; heldGoneSince = nil }
        // The chat shown: its newest pages read again when its session's row changed (and every few seconds while it works).
        if let c = chat {
            let on = panelTab == .chat && selectedSession == c.key
            c.active = on
            if on, let x = anySession(st, c.key) {
                let rs = (try? JSONSerialization.data(withJSONObject: x.raw, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? ""
                c.stateChanged(rs, working: x.group == "moving")
            }
        }
        // A drafted done-when that arrived (or came again, after Ask again): its lines loaded into the fields once.
        for x in allDs { loadDraft(x) }
        // The selected one may have left (accepted yesterday, its plan gone): the first, in one project.
        if let s = selected, st.work(s) == nil { selected = nil }
        if let c = selectedCall, c == DeskView.restartKey ? DeskView.restartState(st) == nil : !calls.contains(where: { $0["id"] as? String == c }) { selectedCall = nil }
        // The panel's own subject as it draws it (panelSubject): a work or a session the Desk does not list changes it too.
        let sigObj: [String: Any] = ["px": panelSubject(st), "w": allWs.map(\.raw), "c": allCalls.map { ["id": $0["id"] ?? "", "s": $0["state"] ?? "", "w": $0["workId"] ?? "", "v": (($0["variants"] as? [Any]) ?? []).count, "h": ($0["words"] as? [String: Any])?["head"] ?? "", "r": DeskView.recommended($0) ?? -1] },
                                      "s": scope ?? "", "sel": selected ?? "", "call": selectedCall ?? "", "b": busy.sorted(), "p": st.projects.map(\.id),
                                      "nd": DeskView.newDesk ? ndSig(st) : "", "d": allDs.map(\.raw), "ds": st.deskStatus, "ss": selectedSession ?? "", "st": showStale, "ed": editingChecks.sorted(), "mk": making.sorted(),
                                      "ck": checkDrafts.mapValues { $0.count }, "ap": askPosting.sorted(), "la": localAsk.mapValues(\.askedAt), "sa": stoppedAsk, "wo": writeOwn.sorted(), "rs": replyShown.sorted(), "tab": panelTab == .chat, "pf": selectedProof ?? "", "tk": st.raw["talk"] ?? NSNull(), "rst": st.raw["restart"] ?? NSNull(), "sn": st.raw["deskSeen"] ?? NSNull(), "so": seenOpened.sorted(), "ts": talkShown, "us": st.raw["usage"] ?? NSNull(), "uo": usagePop?.isShown == true,
                                      "pg": page ?? "", "fr": framed, "fw": framedWhat ?? "", "io": host?.idleOpen() ?? false, "pp": projectData == nil ? "" : projectPageData?.sig ?? "", "da": doneAll, "nt": noticeSig, "pgs": st.pages.map { "\($0.key)|\($0.label)|\($0.number ?? -1)|\($0.countLabel ?? "")|\($0.project ?? "")" }, "oo": host?.openOn() ?? "", "vs": viewState().map { "\($0.0)=\($0.1.sorted { $0.key < $1.key }.map { "\($0.key):\($0.value)" })" }]
        let sig = (try? JSONSerialization.data(withJSONObject: sigObj, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? UUID().uuidString
        guard sig != signature else { return }
        // Which of what the Desk reads changed, for the trace (RAVENRY_MAC_PERF_LOG): why this build.
        if PerfTrace.on {
            let now = sigObj.mapValues { DeskView.sigOf($0) }
            buildWhy = now.keys.filter { now[$0] != sigKeys[$0] }.sorted()
            sigKeys = now
        }
        // Idle folded or opened and nothing else changed: the sidebar's list alone is built again (the flow check of
        // 0.1.126: a press on Idle drawn in 170 to 260 ms, the whole Desk built for it).
        var noIdle = sigObj
        noIdle["io"] = nil
        let sigNoIdle = (try? JSONSerialization.data(withJSONObject: noIdle, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? ""
        if sideOnlyNext, sigNoIdle == lastSigNoIdle, !DeskView.partsCheck, !Typing.before, carrying == nil {
            sideOnlyNext = false
            signature = sig
            updateBuilt = true
            sideOnly(st, allWs, allCalls, allDs, t0: t0)
            return
        }
        sideOnlyNext = false
        lastSigNoIdle = sigNoIdle
        signature = sig
        updateBuilt = true
        // The new Desk's four text sizes and two weights, in all it builds (NewDesk.swift).
        Fonts.four = ndHere
        defer { Fonts.four = false }
        // Where the person is in the column, read before anything is built or the box with the keyboard is set aside,
        // so the cards he reads stay where they are on the screen after the build (holdPlace; docs/NAVIGATION.md,
        // "The Desk's column holds its place"). The same page as the last build only: another page opens where it opens.
        let holdWhat = "\(scope ?? "")|\(page ?? "")|\(talkShown)|\(framed)\(ndHere && detailShown ? "|open" : "")"
        let hold = holdWhat == lastHoldWhat ? holdTake(main) : nil
        lastHoldWhat = holdWhat
        // The head pinned at the column's top stays as it is while the column is built and held (pinUpdate after).
        pinBusy = true
        // The call with the keyboard keeps it when the Desk is drawn again, and its caret where it was.
        var caret: NSRange?
        if let fe = window?.firstResponder as? NSTextView, let f = (fe.delegate as AnyObject?) as? DeskField, let k = fields.first(where: { $0.value === f })?.key {
            focusedCall = k; caret = fe.selectedRange()
            carry(k, f)
        } else { focusedCall = nil }
        // A checkpoint card's own field with the keyboard (a secret's: its card is built anew each time, its words kept in
        // memory, CardUI.secret): the same field of the card built for that call in the same place gets it back after.
        var cardFocus: (id: String, n: Int, role: String, sel: NSRange, was: NSTextField?)?
        if let fe = window?.firstResponder as? NSTextView, let cf = DeskView.cardField(fe), cf.card.isDescendant(of: self) {
            cardFocus = (cf.card.id, checkpointCards[cf.card.id]?.firstIndex { $0 === cf.card } ?? 0, cf.role, fe.selectedRange(), cf.card.field(cf.role))
        }
        checkpointCards = [:]
        // A seen call folded or opened again changes the column alone: the top bar and the sidebar stay as they are, with
        // what they registered, when what they were built from is the same (chromeFrom).
        let wantColumn = seenColumnOnly && !DeskView.partsCheck && !Typing.before && chromeFrom.map { $0.st === st && $0.sig == chromeSig } == true
        seenColumnOnly = false
        let inChrome = { (v: NSView) in v.isDescendant(of: self.top) || v.isDescendant(of: self.foot) || v.isDescendant(of: self.sidePages) || v.isDescendant(of: self.nav) }
        let chromeRows = wantColumn ? rows.filter { inChrome($0.value) } : [:], chromeButtons = wantColumn ? buttons.filter { inChrome($0.value) } : [:]
        buttons = [:]; rows = [:]; fields = [:]; sendButtons = [:]; tiles = [:]; folds = [:]; detailReply = nil; provenLabels = [:]
        seenRuleLabel = nil; seenStripTags = [:]
        // What every part reads: changed, every part is built again.
        // (Never the page shown, Talk or the project picked: no part draws them, the sidebar's lit row being in its
        // group's own key and the column's cards drawn only on the Desk's own page, so a page switch builds only what
        // changes; the flow check of 0.1.126 timed Talk, Ideas, Rules and Ship at 242 to 291 ms, every part built again.)
        let epochObj: [String: Any] = ["p": st.projects.map { "\($0.id)|\($0.name)|\($0.raw["machine"] ?? "")" }, "st": showStale, "fr": framed, "fw": framedWhat ?? "",
                                       "pp": projectData == nil ? "" : projectPageData?.sig ?? "", "da": doneAll, "pgs": sigObj["pgs"] ?? [], "ck": st.checkerOn,
                                       "ta": traceAWork ?? ""]
        let epoch = DeskView.sigOf(epochObj)
        let columnOnly = wantColumn && epoch == partsEpoch
        if columnOnly { rows.merge(chromeRows) { $1 }; buttons.merge(chromeButtons) { $1 } }
        if epoch != partsEpoch {
            for (k, p) in parts where k.hasPrefix("detail:") && p.view !== detail { p.view.removeFromSuperview() }
            parts = [:]
            partsEpoch = epoch
        }
        partsUsed = []
        partsLast = (0, 0)
        // The notices placed in the parts at the last build go: placed again below.
        for v in placedNotices { v.removeFromSuperview() }
        placedNotices = []
        buildSteps = []
        stepAt = t0
        step("state")
        seenWatchStart()
        if !columnOnly {
            if DeskView.newDesk { ndTop(st); ndFootBuild(st) } else {
            buildTop(st, ws, calls, ds)
            buildFoot() }
            chromeFrom = (st, chromeSig)
        } else { partsUsed.formUnion(parts.keys.filter { $0.hasPrefix("side:") }) }
        if talkShown { talkPage.update(st) }
        step("top")
        let side = columnOnly ? nil : DeskView.newDesk ? ndSide(st, allWs, allCalls, allDs) : sideAll(st, allWs, allCalls, allDs)
        if let side, sidePages.subviews.first !== side.pages || sidePages.subviews.count != 1 {
            sidePages.subviews.forEach { $0.removeFromSuperview() }
            side.pages.translatesAutoresizingMaskIntoConstraints = true
            sidePages.addSubview(side.pages)
        }
        step("side")
        // Laid out once below, at the widths the panel leaves them (each laid out here first, then again beside a panel
        // that opened or closed).
        let waitY = nd.wait.contentView.bounds.origin.y
        let navY = nav.contentView.bounds.origin.y, mainY = main.contentView.bounds.origin.y
        // The row at the top of the column's sight when it is scrolled down: it stays where it is on the screen when rows
        // come or go above it (a call arriving, one answered), so what is under his pointer is what he was about to press.
        if let side { nav.set(side.list, spacing: [:], layout: false) }
        step("sideSet")
        mainGaps = [:]
        // The Desk's column under Talk or a page (the page file, Activity, Pages): its cards kept as they were, never
        // built while not shown, built again (each card kept that did not change) when the Desk is back.
        let columnAway = scope != nil || talkShown || page != nil
        if columnAway { partsUsed.formUnion(parts.keys.filter { !$0.hasPrefix("side:") && !$0.hasPrefix("detail:") }) }
        if let pid = scope { fetchProject() ; main.set(projectPage(st, pid), layout: false) } else if talkShown || (page != nil && pageView != nil) {
            step("main")
        } else {
            if page == "ideas" { fetchIdeas() }
            if page == "rules" { fetchRules() }
            let v = page == "pages" ? pagesList(st) : page == "activity" ? activityPage(st) : page == "ideas" ? ideasPage(st) : page == "rules" ? rulesPage(st) : ndHere ? ndMain(st, ws, calls, ds) : mainAll(st, ws, calls, ds)
            step("main")
            main.set(v, spacing: mainGaps, layout: false)
        }
        step("mainSet")
        if !DeskView.newDesk { buildTrace(st, ws) }
        // The panel beside it (a proof opened large, a session's panel) before the notices: a nudge or a failure on its
        // note box or its buttons is said under them too, never lost or sent to the head.
        let was = detail
        detail = nil
        detailW = 356
        let d = detailShown ? detailPart(st, calls, allCalls, allWs) : nil
        // The same panel as before stays where it is (built again only when what it shows changed). A kept chat's panel
        // left for another stays in the window, hidden, laid out: shown again at once when its session is picked again.
        if was !== d {
            if let w = was { if parts.contains(where: { $0.value.view === w && keptPanel($0.key) }) { w.isHidden = true } else { w.removeFromSuperview() } }
            if let d { if d.superview !== self { d.translatesAutoresizingMaskIntoConstraints = true; addSubview(d) }; d.isHidden = false }
        }
        detail = d
        orderPanel()
        // The selection drawn where it is (the parts' rows that show it).
        applySel()
        step("detail")
        // The parts not shown any more go (and a kept chat's panel no longer kept).
        for (k, p) in parts where !partsUsed.contains(k) && !keptPanel(k) && p.view !== detail && k.hasPrefix("detail:") { p.view.removeFromSuperview() }
        parts = parts.filter { partsUsed.contains($0.key) || keptPanel($0.key) }
        // The box with the keyboard back in its place first: a nudge or a band about it goes under it (placed aside, it had
        // no column to go under, and Return in an empty box said nothing).
        carried()
        // The notices on its elements, under each in the flow; one with no element left, and the page's own, at its head
        // (Notices.swift).
        let orphans = placeNotices()
        headBand?.removeFromSuperview()
        headBand = deskBand(extra: orphans)
        if let b = headBand {
            if pageView != nil { b.translatesAutoresizingMaskIntoConstraints = true; addSubview(b) } else {
                let ins = main.stack.edgeInsets
                main.stack.insertArrangedSubview(b, at: 0)
                b.widthAnchor.constraint(equalTo: main.stack.widthAnchor, constant: -(ins.left + ins.right)).isActive = true
            }
        }
        step("notices")
        needsLayout = true
        if PerfTrace.on {
            // Where the layout goes, area by area (each laid out at the frame this view's layout gives it).
            layout()
            step("frames")
            top.layoutSubtreeIfNeeded(); step("L.top")
            foot.layoutSubtreeIfNeeded(); sidePages.layoutSubtreeIfNeeded(); step("L.sidePages+foot")
            nav.layoutSubtreeIfNeeded(); step("L.nav")
            column.layoutSubtreeIfNeeded(); pageColumn.layoutSubtreeIfNeeded(); step("L.column")
            detail?.layoutSubtreeIfNeeded(); step("L.detail")
        }
        layoutSubtreeIfNeeded()
        nav.keep(navY)
        main.keep(mainY)
        if ndHere { nd.wait.keep(waitY); ndAfterBuild() }
        if let h = hold { holdPlace(h, main) }
        // A call that came above what is read, out of sight: said on the head pinned at the column's top (DeskPin.swift).
        pinBusy = false
        newAboveAfterBuild(held: hold != nil && !onOwnPage && !columnAway)
        pinUpdate()
        if let c = chat, c.view.window != nil { c.placed() }
        step("layout")
        // A project just picked: its row in sight in the projects' list (the pages above it never move).
        if scope != scrolledTo {
            scrolledTo = scope
            if let s = scope, let r = rows["project:\(s)"], let doc = nav.documentView {
                let rr = r.convert(r.bounds, to: doc)
                if !nav.documentVisibleRect.contains(rr) { nav.contentView.scroll(to: NSPoint(x: 0, y: max(0, min(rr.midY - nav.contentView.bounds.height / 2, doc.frame.height - nav.contentView.bounds.height)))); nav.reflectScrolledClipView(nav.contentView) }
            }
        }
        // The box carried across keeps the keyboard as it was (carried()); a new one (a check line added) takes it.
        if let k = wantFocus ?? focusedCall, let f = fields[k], f.currentEditor() == nil {
            window?.makeFirstResponder(f)
            let end = f.stringValue.utf16.count
            f.currentEditor()?.selectedRange = wantFocus == nil ? caret.map { NSMaxRange($0) <= end ? $0 : NSRange(location: end, length: 0) } ?? NSRange(location: end, length: 0) : NSRange(location: end, length: 0)
        }
        wantFocus = nil
        // A checkpoint card's field that had the keyboard: the same field of its card built again gets it back, the caret
        // where it was (its card kept as it was, in a part not built again: the field still has it).
        if let cf = cardFocus, cf.was.map({ $0.window === window && $0.currentEditor() != nil }) != true,
           let cs = checkpointCards[cf.id], !cs.isEmpty, let f = cs[min(cf.n, cs.count - 1)].field(cf.role), f.window === window, !f.isHiddenOrHasHiddenAncestor, f.currentEditor() == nil {
            window?.makeFirstResponder(f)
            let end = f.stringValue.utf16.count
            f.currentEditor()?.selectedRange = NSMaxRange(cf.sel) <= end ? cf.sel : NSRange(location: end, length: 0)
        }
    }

    /// A field to give the keyboard to after the next build (a new check line).
    var wantFocus: String?

    /// The next build changes only the column (DeskSeen.swift seenRefold: a seen call folded or opened again).
    var seenColumnOnly = false
    /// What the top bar and the sidebar were last built from: the hub's state and the Desk's own state they draw.
    private var chromeFrom: (st: HubState, sig: String)?
    private var chromeSig: String { "\(sideKey)|\(talkShown)|\(page ?? "")|\(scope ?? "")|\(noticeSig)|\(host?.idleOpen() ?? false)|\(usagePop?.isShown == true)|\(framed)|\(showStale)" }

    // MARK: the column holds its place (docs/NAVIGATION.md, "The Desk's column holds its place")
    // 2026-12-08: a Back to you card arriving at the top of Your calls pushed the pick being read 265 points down, under
    // the Trace bar (the flow check's cards-in-chat-panel on 0.1.138). A build kept the column's offset, never what was
    // at it.

    /// The page the last build drew the column for: the place is held only from one build of a page to the next.
    private var lastHoldWhat = ""

    // The section head pinned at the column's top (DeskPin.swift; the new-above picture B).
    /// Its bar over the column's top, whether it shows (the column then starts under it), its height (the column's
    /// top moves down by it), what it was last drawn from.
    let pinBar = DeskPinBar()
    var pinOn = false
    var pinH: CGFloat = 0
    var pinSig = ""
    var pinBusy = false
    /// The column's frame as laid out with no head pinned.
    var columnBase = NSRect.zero
    /// Each section head of the Desk's column at the last build: its view, words, colour and count, and whether it is
    /// Your calls' (Updates at its right).
    var pinHeads: [DeskPinHead] = []
    /// The calls that arrived above what is read, out of sight, by their card's key: the project each is of.
    var newAbove: [String: String] = [:]
    /// The calls' keys at the last build of the Desk's own column (nil: not drawn yet, or another page since).
    var lastCallKeys: Set<String>?
    /// The column going up by itself to a call that came above (DeskPin.swift upSoon): when he last scrolled, clicked
    /// or typed on the Desk, the wait for him to be still, the short scroll up in progress.
    var lastTouch = Date.distantPast
    var upTimer: Timer?
    var upAnim: Timer?
    var touchMonitor: Any?
    deinit {
        if let m = touchMonitor { NSEvent.removeMonitor(m) }
        upTimer?.invalidate()
        upAnim?.invalidate()
    }
    /// Where the person was in the column before a build: the cards in sight, top first, each by its name with its frame
    /// in the column; the card with the keyboard and the one under the pointer.
    struct ColumnHold {
        let y: CGFloat, visH: CGFloat
        let seen: [(id: String, f: NSRect)]
        let focus: String?, pointer: String?
    }

    /// Each card of the column by its name, with its view and its frame in the column: a card a press opens by its key
    /// (the same folded or full), else one of the column's own parts (a section's card) by its part's name. A section's
    /// head is no card: it never holds the place, the card under it does.
    private func holdCards(_ s: StackScroll) -> [(id: String, v: NSView, f: NSRect)] {
        guard let doc = s.documentView else { return [] }
        var partOf: [ObjectIdentifier: String] = [:]
        for (k, p) in parts { partOf[ObjectIdentifier(p.view)] = k }
        var out: [(id: String, v: NSView, f: NSRect)] = []
        var named = Set<String>()
        func walk(_ v: NSView, top: Bool) {
            guard !v.isHidden else { return }
            var id: String?
            if let p = v as? DeskPress, !p.key.isEmpty { id = "k:\(p.key)" } else if top, let k = partOf[ObjectIdentifier(v)] { id = "p:\(k)" }
            if let id {
                if !id.hasPrefix("p:head:"), !id.hasPrefix("p:callsHead"), named.insert(id).inserted { out.append((id, v, v.convert(v.bounds, to: doc))) }
                return
            }
            for x in v.subviews { walk(x, top: false) }
        }
        for v in s.stack.arrangedSubviews { walk(v, top: true) }
        return out
    }

    /// The column's place before a build (nil when it is not on the screen).
    private func holdTake(_ s: StackScroll) -> ColumnHold? {
        guard !s.isHidden, s.window != nil, let doc = s.documentView else { return nil }
        let vis = s.contentView.documentVisibleRect
        guard vis.height > 1 else { return nil }
        let cards = holdCards(s).filter { $0.f.maxY > vis.minY + 1 && $0.f.minY < vis.maxY - 1 }.sorted { $0.f.minY < $1.f.minY }
        let fr = window?.firstResponder as? NSView
        let focus = fr.flatMap { r in cards.first { r.isDescendant(of: $0.v) }?.id }
        var pointer: String?
        if let w = window {
            let p = doc.convert(w.mouseLocationOutsideOfEventStream, from: nil)
            if vis.contains(p) { pointer = cards.first { $0.f.contains(p) }?.id }
        }
        return ColumnHold(y: vis.minY, visH: vis.height, seen: cards.map { ($0.id, $0.f) }, focus: focus, pointer: pointer)
    }

    /// After a build: the card he reads where it was on the screen, whatever came, went or grew above it.
    /// At the column's very top, what arrived above shows in place (a new call under Your calls' head, as before) as
    /// long as every card most of which was in sight (the seen watch's 60%: one he could be reading) keeps most of it in
    /// sight; one that would lose it, and anywhere below the top, the column holds: the card with the keyboard, else the
    /// one under the pointer, else the first card whose top is in sight stays where it was (one answered and gone, the
    /// next takes its place), else the card across the top of sight.
    private func holdPlace(_ h: ColumnHold, _ s: StackScroll) {
        guard let doc = s.documentView, !h.seen.isEmpty else { return }
        let visH = s.contentView.bounds.height
        var now: [String: NSRect] = [:]
        for c in holdCards(s) where now[c.id] == nil { now[c.id] = c.f }
        let mostly = { (f: NSRect, top: CGFloat, height: CGFloat) -> Bool in
            max(0, min(f.maxY, top + height) - max(f.minY, top)) >= DeskView.seenMost * min(f.height, height)
        }
        if h.y <= 0.5, h.seen.filter({ mostly($0.f, h.y, h.visH) }).allSatisfy({ c in now[c.id].map { mostly($0, 0, visH) } ?? true }) { return }
        // Its new place: `id` at the screen height `slot` had.
        let at = { (id: String, slot: CGFloat) -> CGFloat? in now[id].map { $0.minY - (slot - h.y) } }
        var to: CGFloat?
        for k in [h.focus, h.pointer].compactMap({ $0 }) where to == nil {
            if let old = h.seen.first(where: { $0.id == k }) { to = at(k, old.f.minY) }
        }
        if to == nil, let i = h.seen.firstIndex(where: { $0.f.minY >= h.y - 0.5 }), let j = h.seen[i...].first(where: { now[$0.id] != nil }) {
            to = at(j.id, h.seen[i].f.minY)
        }
        if to == nil, let c = h.seen.first(where: { $0.f.minY < h.y - 0.5 && now[$0.id] != nil }) { to = at(c.id, c.f.minY) }
        guard let y = to else { return }
        let maxY = max(0, doc.frame.height - visH)
        let was = s.contentView.bounds.origin.y
        s.keep(min(maxY, max(0, y)))
        if abs(s.contentView.bounds.origin.y - was) > 0.5 { log.append(String(format: "column held: %.0f to %.0f", was, s.contentView.bounds.origin.y)) }
    }

    // MARK: the box with the keyboard carried across a build (0.1.126's release gate: the panel's chat box lost a
    // selection and a word being composed whenever its panel was built again, its session writing a step a second)

    /// Where the box with the keyboard waits while the Desk is built (in the window, so its editing goes on).
    private let carryHost = NSView(frame: .zero)
    /// The field with the keyboard, by its name, while the Desk is built; the box it was in and what held it there.
    private var carrying: (key: String, field: DeskField, home: NSView, cons: [NSLayoutConstraint])?

    /// A build starts with the keyboard in `f`: the field itself goes aside, editing, its selection and a word being
    /// composed with it, so no part built again or moved takes them away. Only his keys and the Desk's own changes to
    /// its words (a send, a clear, a draft loaded: setBox, draftGen) touch them.
    private func carry(_ k: String, _ f: DeskField) {
        guard !Typing.before, let home = f.superview, f.window === window else { return }
        var cons: [NSLayoutConstraint] = []
        var v: NSView? = home
        while let x = v {
            cons += x.constraints.filter { $0.firstItem === f || $0.secondItem === f }
            if x === self { break }
            v = x.superview
        }
        carryHost.addSubview(f)
        carrying = (k, f, home, cons)
    }

    /// The build done, its parts in the window: the field carried goes back into its box when that part was kept, else
    /// takes the place of the one its part was built with, so his keyboard, selection and composed word stay his.
    private func carried() {
        guard let c = carrying else { return }
        carrying = nil
        let f = c.field
        // Back in its own box: its part drawn again as it was (the field registered again), or its part not drawn in
        // this build but kept to be shown again as it is (a chat's panel closed or left for another, kept hidden; the
        // column's cards under Talk or a page). Dropped, the box came back empty of its field (0.1.127's release gate:
        // parts_never_stale on detail:chat, "Return sends it to the session" where the field was).
        if fields[c.key] === f || (fields[c.key] == nil && parts.values.contains { $0.regs.fields[c.key] === f && c.home.isDescendant(of: $0.view) }) {
            // A box out of sight keeps his words, never the keyboard.
            if c.home.window !== window || c.home.isHiddenOrHasHiddenAncestor, ((window?.firstResponder as? NSTextView)?.delegate as AnyObject?) === f { window?.makeFirstResponder(nil) }
            c.home.addSubview(f)
            // Each constraint whose views are in the box's own tree again (the window's, or its part's while out of it).
            let root = { (v: NSView) -> NSView in sequence(first: v, next: { $0.superview }).reduce(v) { $1 } }
            let top = root(c.home)
            let inTree = { (i: AnyObject?) -> Bool in
                guard let i else { return true }
                if let g = i as? NSLayoutGuide { return g.owningView.map { root($0) === top } ?? false }
                return (i as? NSView).map { root($0) === top } ?? false
            }
            NSLayoutConstraint.activate(c.cons.filter { inTree($0.firstItem) && inTree($0.secondItem) })
            return
        }
        guard let n = fields[c.key], n !== f, type(of: n) == type(of: f), let box = n.superview, box.window === window else { log.append("carried \(c.key): dropped"); f.removeFromSuperview(); return }
        // The Desk changed its words on purpose (emptied after a send, a draft loaded): the new box, with them, takes the
        // keyboard; else the carried one goes on with his own.
        guard n.stringValue == f.stringValue else { f.removeFromSuperview(); return }
        // Its place in the new box: each constraint on the new field, on the carried one instead.
        var olds: [NSLayoutConstraint] = []
        var v: NSView? = box
        while let x = v {
            olds += x.constraints.filter { $0.firstItem === n || $0.secondItem === n }
            if x === self { break }
            v = x.superview
        }
        let news = olds.map { o -> NSLayoutConstraint in
            let m = NSLayoutConstraint(item: o.firstItem === n ? f : o.firstItem as Any, attribute: o.firstAttribute, relatedBy: o.relation,
                                       toItem: o.secondItem === n ? f : o.secondItem, attribute: o.secondAttribute, multiplier: o.multiplier, constant: o.constant)
            m.priority = o.priority
            m.identifier = o.identifier
            return m
        }
        box.addSubview(f, positioned: .above, relativeTo: n)
        n.removeFromSuperview()
        NSLayoutConstraint.activate(news)
        // What the new one was built with: what it does, what it says when empty, whether it takes words now.
        f.onChange = n.onChange; f.onSubmit = n.onSubmit; f.onPictures = n.onPictures; f.sendEmpty = n.sendEmpty; f.onEmpty = n.onEmpty
        if let a = f as? DeskSayField, let b = n as? DeskSayField { a.ownWords = b.ownWords }
        f.placeholderString = n.placeholderString
        // One in its own colour (the new Desk's box) is not in placeholderString: lost, the box came back with no words in it.
        if let a = n.placeholderAttributedString, a.length > 0 { f.placeholderAttributedString = a }
        f.isEnabled = n.isEnabled; f.toolTip = n.toolTip
        if let a = f as? DeskSayField, let b = n as? DeskSayField { a.focusChanged = b.focusChanged; a.focusChanged?(true); a.invalidateIntrinsicContentSize() }
        if let s = f as? DeskSayField { (box as? DeskSayBox)?.field = s; (box as? DeskSteerBox)?.field = s }
        fields[c.key] = f
        for (k, p) in parts where p.regs.fields[c.key] === n { parts[k]?.regs.fields[c.key] = f }
    }

    // MARK: the top bar

    /// The top bar as last built: what it was built from and what it registered. Built again only when what it shows
    /// changed (every build drew it anew, and the window laid out, drew and gave cursor rects to its new views again:
    /// the flow check of 0.1.129, a press on a session's row at 140 to 200 ms).
    var topBuilt: (sig: String, rows: [String: DeskPress], buttons: [String: RButton])?
    /// The sidebar's foot as last built (DeskSide.swift buildFoot), the same way.
    var footBuilt: (sig: String, rows: [String: DeskPress])?
    /// The pinned pages' height, by the view it was measured on.
    private var sidePagesH: (view: NSView, h: CGFloat)?

    private func buildTop(_ st: HubState, _ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession]) {
        // The page's name (the navigation picture A): Desk, Talk, Ideas, a project with "a project" after it.
        let (title, sub) = topTitle(st)
        // The model the moving work runs on, the most of it.
        let models = ws.filter { $0.state != "accepted" }.compactMap(\.modelShort) + ds.filter { $0.group == "moving" && !$0.inWork }.compactMap(\.modelName)
        let model = Dictionary(grouping: models, by: { $0 }).max { $0.value.count < $1.value.count }?.key
        // Everything it draws: built again only when one of them changed.
        let usage = (st.raw["usage"] as? [String: Any]).map { u -> String in
            let (p, words) = DeskUsage.chipWords(u)
            return "\(p ?? -1)|\(words)|\((u["empty"] as? [String: Any])?["why"] as? String ?? "")"
        }
        let sig = [title, sub ?? "-", model ?? "-", usage ?? "-", "\(usagePop?.isShown == true)", st.checkerOn ? checkerChipValue(st) : "-",
                   "\(ws.filter { $0.checking }.count)", "\(workingCount(st, nil))", "\(shownCalls(st, nil))", partsEpoch].joined(separator: "\u{1}")
        if let b = topBuilt, b.sig == sig, !DeskView.partsCheck, top.subviews.contains(where: { !($0 is Box && $0.frame.height == 1) }) {
            rows.merge(b.rows) { $1 }
            buttons.merge(b.buttons) { $1 }
            return
        }
        let before = (rows, buttons)
        defer { topBuilt = (sig, rows.filter { before.0[$0.key] !== $0.value }, buttons.filter { before.1[$0.key] !== $0.value }) }
        top.subviews.filter { !($0 is Box && $0.frame.height == 1) }.forEach { $0.removeFromSuperview() }
        let tl = fixedLabel(title, Fonts.pt(18, .bold))
        tl.setAccessibilityRole(.staticText)
        var lead: [NSView?] = [Icon("logo", "tx", size: 20), tl, sub.map { fixedLabel($0, Fonts.pt(13.5), "tx3") }]
        var trail: [NSView?] = []
        // The plan usage meter (the plan usage picture A): its chip beside Workers on, the tightest window; a press opens
        // each assistant's windows. Not drawn when the hub sends none.
        // It gives way whole, first, in a narrow window.
        if let u = st.raw["usage"] as? [String: Any] { trail.append(DeskGiveWay(usageChip(u))) }
        if let m = model {
            let w = NSMutableAttributedString(string: t("desk.workersOn") + " ", attributes: [.font: Fonts.pt(13), .foregroundColor: Design.color("tx2")])
            w.append(NSAttributedString(string: m, attributes: [.font: Fonts.pt(13, .semibold), .foregroundColor: Design.color("tx")]))
            let l = label("", Fonts.pt(13)); l.attributedStringValue = w
            l.setContentCompressionResistancePriority(.required, for: .horizontal)
            trail.append(DK.pill([l], fill: "card", ring: "sep"))
        }
        // The board's Working, then its Needs you: the same numbers as the board's sidebar.
        // The checker (docs/CHECKER.md step 3): "Checker on Sonnet" ("Checker on Codex · GPT-6-Luna" on another assistant),
        // the project shown's, a menu to change its assistant and model or turn it off; and how many are being checked.
        // Nothing while it is off.
        if st.checkerOn {
            let model = checkerChipValue(st)
            let w = NSMutableAttributedString(string: t("desk.checkerOn") + " ", attributes: [.font: Fonts.pt(13), .foregroundColor: Design.color("tx2")])
            w.append(NSAttributedString(string: model, attributes: [.font: Fonts.pt(13, .semibold), .foregroundColor: Design.color("tx")]))
            let l = label("", Fonts.pt(13)); l.attributedStringValue = w
            l.setContentCompressionResistancePriority(.required, for: .horizontal)
            let pill = DK.pill([DK.dot("work", 8), l], fill: "card", ring: "sep")
            let press = DeskPress(radius: 10)
            press.addSubview(pill)
            pill.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([pill.leadingAnchor.constraint(equalTo: press.leadingAnchor), pill.trailingAnchor.constraint(equalTo: press.trailingAnchor), pill.topAnchor.constraint(equalTo: press.topAnchor), pill.bottomAnchor.constraint(equalTo: press.bottomAnchor)])
            press.onPress = { [weak self, weak press] in
                guard let self, let press, let st = self.current else { return }
                self.checkerMenu(st).popUp(positioning: nil, at: NSPoint(x: 0, y: press.bounds.height + 4), in: press)
            }
            press.setAccessibilityRole(.popUpButton)
            press.setAccessibilityLabel(t("desk.checkerOnA11y", ["model": model]))
            rows["checkerChip"] = press
            trail.append(press)
            let n = ws.filter { $0.checking }.count
            if n > 0 { trail.append(DK.pill([DK.dot("work", 9), fixedLabel(t("desk.nChecking", ["n": "\(n)"]), Fonts.pt(13, .semibold), "work")], fill: "work-t")) }
        }
        // The board's Working, then its Needs you: the same numbers as the board's sidebar, on every page the Desk shows
        // (the navigation picture A: the working pill blue, the calls that wait orange).
        let working = workingCount(st, nil)
        if working > 0 { trail.append(DK.pill([DK.dot("work", 9), fixedLabel(t("desk.nWorking", ["n": "\(working)"]), Fonts.pt(13, .semibold), "work")], fill: "work-t")) }
        let n = shownCalls(st, nil)
        if n > 0 { trail.append(DK.pill([DK.dot("you"), fixedLabel(t(n == 1 ? "desk.callWaits" : "desk.callsWait", ["n": "\(n)"]), Fonts.pt(13, .semibold), "you")], fill: "you-t")) }
        let new = DK.button("+  " + t("desk.newWork"), .primary) { [weak self] in self?.host?.newWork(self?.scope) }
        buttons["newWork"] = new
        trail += [new]
        let h = hstack(lead + [spring() as NSView?] + trail, spacing: 14, insets: NSEdgeInsets(top: 0, left: Design.stripLead + 8, bottom: 0, right: 28))
        h.translatesAutoresizingMaskIntoConstraints = false
        top.addSubview(h)
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: top.leadingAnchor), h.trailingAnchor.constraint(equalTo: top.trailingAnchor), h.centerYAnchor.constraint(equalTo: top.centerYAnchor)])
    }

    /// The plan usage chip: the gauge, the tightest window's bar, its percent and "Claude Code, week"; dashed and "Plan
    /// usage" when nothing is known. Ringed in blue while its popover is open.
    func usageChip(_ u: [String: Any]) -> NSView {
        let (p, words) = DeskUsage.chipWords(u)
        var parts: [NSView?] = [DeskGauge(), DeskUsageBar(p, width: 46)]
        if let p { parts.append(fixedLabel("\(p)%", NSFont.monospacedDigitSystemFont(ofSize: 13, weight: .bold), "tx")) }
        parts.append(fixedLabel(words, Fonts.pt(13, p == nil ? .semibold : .medium), p == nil ? "tx" : "tx2"))
        let open = usagePop?.isShown == true
        let pill = DK.pill(parts, fill: "card", ring: open ? "work" : "sep")
        let press = DeskPress(radius: 17)
        press.addSubview(pill)
        pill.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([pill.leadingAnchor.constraint(equalTo: press.leadingAnchor), pill.trailingAnchor.constraint(equalTo: press.trailingAnchor), pill.topAnchor.constraint(equalTo: press.topAnchor), pill.bottomAnchor.constraint(equalTo: press.bottomAnchor)])
        press.onPress = { [weak self, weak press] in if let press { self?.openUsage(from: press) } }
        press.setAccessibilityRole(.button)
        press.setAccessibilityLabel(p.map { "Plan usage: \($0)% \(words)" } ?? words)
        press.toolTip = (u["empty"] as? [String: Any])?["why"] as? String
        rows["usageChip"] = press
        return press
    }

    /// The popover with each assistant's windows (the hub's `usage` as it is now), under the chip.
    var usagePop: NSPopover?
    func openUsage(from anchor: NSView) {
        if let p = usagePop, p.isShown { p.performClose(nil); return }
        guard let u = current?.raw["usage"] as? [String: Any] else { return }
        let vc = NSViewController()
        let v = DeskUsage.page(u)
        let host = Box(fill: "sheet", ring: "sheet-ring", radius: 14)
        host.addSubview(v)
        v.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([v.leadingAnchor.constraint(equalTo: host.leadingAnchor), v.trailingAnchor.constraint(equalTo: host.trailingAnchor), v.topAnchor.constraint(equalTo: host.topAnchor), v.bottomAnchor.constraint(equalTo: host.bottomAnchor)])
        host.frame = NSRect(origin: .zero, size: v.fittingSize)
        vc.view = host
        let pop = NSPopover()
        pop.contentViewController = vc
        pop.behavior = .transient
        pop.animates = false
        usagePop = pop
        usageView = v
        log.append("usage open")
        // Shown from the top bar (which stays), at the chip: the chip itself is drawn again with the bar.
        NoteWatch.on(NSPopover.didCloseNotification, of: pop, owner: pop) { [weak self] _ in
            guard let self else { return }
            self.log.append("usage closed")
            self.signature = ""
            self.update(self.current)
        }
        if DeskView.newDesk { pop.show(relativeTo: anchor.bounds, of: anchor, preferredEdge: .maxX) }
        else { pop.show(relativeTo: anchor.convert(anchor.bounds, to: top), of: top, preferredEdge: .maxY) }
        signature = ""
        update(current)
    }
    /// The popover's page while it shows, for the self-test.
    var usageView: NSView?

    /// What waits for the person in a project (nil: all): the board's Needs you count (the sidebar's rows there).
    /// An older hub sends no desk: open calls, plan gates and questions asked in a session's chat.
    private func waitCount(_ st: HubState, _ pid: String?, _ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession]) -> Int {
        // The calls Your calls shows, never the board's rows (a session with two cards is two calls; one the Desk does not
        // list is none), so the header, the projects column and Your calls always say the same number.
        if st.desk { return shownCalls(st, pid) }
        return calls.count + ws.filter { $0.gate != nil }.count + ds.filter { $0.group == "calls" }.count + (pid == nil && DeskView.restartCall(st) != nil ? 1 : 0)
    }

    /// The calls the Desk shows under Your calls, of one project or all: its open cards, the pieces of work at their
    /// gate, the sessions it lists as needing you, the checks only you can prove, the failures back with you.
    func shownCalls(_ st: HubState, _ pid: String?) -> Int {
        let ws = shown(st, pid)
        let cps = DeskView.openCalls(st).filter { pid == nil || $0["projectId"] as? String == pid }.count
        let chat = st.deskSessions.filter { (pid == nil || $0.project == pid) && ["calls", "back", "draft"].contains($0.group) }.count
        // The restart's call (DeskRestart.swift), on the Desk of every project.
        let restart = pid == nil && DeskView.restartCall(st) != nil ? 1 : 0
        return cps + ws.filter { $0.gate != nil }.count + chat + ws.reduce(0) { $0 + $1.asks.count + $1.backCalls.count } + restart
    }

    /// What works now, in the projects shown: the board's Working count (an older hub: the sessions working).
    func workingCount(_ st: HubState, _ scope: String?) -> Int {
        if st.desk { return st.deskCount("work", scope) }
        return st.projects.filter { scope == nil || $0.id == scope }.flatMap(\.sessions).filter { $0.state == "working" && $0.program == nil && !$0.handed }.count
    }

    // MARK: the projects column (the same on every Desk page)

    /// A project's status on the Desk, the board's sidebar's (state.desk): its words, colour, rank (0 Needs you,
    /// 1 Working, 2 Waiting on others, 5 Idle, 6 Quiet: nothing ever ran, the board's Idle too) and, idle, since when
    /// (the board's Idle time, for a project whose sessions ended too).
    /// A piece of work ready to accept says so on its Idle row. An older hub sends no desk: its calls, else ready,
    /// moving, quiet, as before.
    func status(_ st: HubState, _ pid: String, _ ws: [HubWork], _ calls: [[String: Any]]) -> ProjectStatus {
        if st.desk {
            let x = st.deskStatus[pid] ?? [:]
            let n = (x["n"] as? NSNumber)?.intValue ?? 0
            // Its one session asked for its done-when, drafting it: said so, the project where the board puts it.
            if n <= 1, st.deskSessions.contains(where: { $0.project == pid && askingDraft($0) != nil }) {
                let rank: Int = ["you": 0, "work": 1, "wait": 2, "idle": 5][x["kind"] as? String ?? ""] ?? 6
                return (t("desk.drafting"), "work", rank, x["idleSince"] as? String)
            }
            let since = x["idleSince"] as? String
            let ready = x["ready"] as? Bool ?? false
            // A piece of work of it sent back to its worker (docs/CHECKER.md step 5), its worker at rest: said so.
            if x["back"] as? Bool == true, ["idle", "quiet"].contains(x["kind"] as? String ?? "quiet") { return (t("desk.sentBack").lowercased(), "you", 4, nil) }
            switch x["kind"] as? String ?? "quiet" {
            case "you":
                // Its calls as Your calls shows them (the board's rows are sessions, not calls); none shown here (a card
                // answered on this Mac a moment before the hub says so): still where the board puts it, its rows, never
                // Quiet with no time (2026-12-12: a project Needs you on the board sat in Idle by name on the Mac).
                let k = shownCalls(st, pid) > 0 ? shownCalls(st, pid) : max(n, 1)
                return (t(k == 1 ? "desk.oneCall" : "desk.nCalls", ["n": "\(k)"]), "you", 0, nil)
            case "work":
                // At work only on a machine that is away (docs/REMOTE.md, F4): asleep or no answer, in that state's colour.
                if let a = x["away"] as? [String: Any], let how = a["how"] as? String {
                    return (t(how == "asleep" ? "desk.awayAsleepShort" : "desk.awaySilentShort"), how == "asleep" ? "wait" : "bad", 1, nil)
                }
                return (n > 1 ? t("desk.nWorking", ["n": "\(n)"]) : t("desk.working"), "work", 1, nil)
            case "wait": return (t("desk.waitingOnOthersShort"), "wait", 2, nil)
            case "idle":
                if ready { return (t("desk.readyToAccept").lowercased(), "ok", 5, since) }
                let a = When.ago(since)
                let w = a.isEmpty ? t("desk.idleShort") : t("desk.idleFor", ["time": a == "now" ? t("desk.justNow") : a])
                return (w, (x["days"] as? Bool ?? true) ? "tx3" : "tx2", 5, since)
            default:
                // Nothing runs, yet the board says when something last did (a session that ended): Idle with that time,
                // listed by it; only a project where nothing ran is Quiet, by name, after them.
                if !ready, let since, When.date(since) != nil {
                    let a = When.ago(since)
                    return (a.isEmpty ? t("desk.idleShort") : t("desk.idleFor", ["time": a == "now" ? t("desk.justNow") : a]), "tx3", 5, since)
                }
                return (ready ? t("desk.readyToAccept").lowercased() : "", ready ? "ok" : "tx3", 6, nil)
            }
        }
        let mine = ws.filter { $0.project == pid }
        let n = calls.filter { $0["projectId"] as? String == pid }.count + mine.filter { $0.gate != nil }.count
        if n > 0 { return (t(n == 1 ? "desk.oneCall" : "desk.nCalls", ["n": "\(n)"]), "you", 0, nil) }
        if mine.contains(where: { $0.state == "ready" }) { return (t("desk.readyToAccept").lowercased(), "ok", 2, nil) }
        if mine.contains(where: { $0.state == "moving" }) { return (t("desk.moving").lowercased(), "work", 4, nil) }
        return ("", "tx3", 6, nil)
    }

    // MARK: the main column (all projects, or the one picked)

    private func mainAll(_ st: HubState, _ ws: [HubWork], _ calls: [[String: Any]], _ ds: [HubDeskSession]) -> [NSView] {
        var out: [NSView] = []
        let gates = ws.filter { $0.gate != nil }
        // A session the board says needs you, with no card of its own: asking something (a question in its chat, a
        // dialog in its tab), back to you (its turn finished, handed back), or holding your draft. Each its own card,
        // the width of the column, below the others, the newest first, answered in place.
        let chat = ds.filter { ["calls", "back", "draft"].contains($0.group) }
        // A check its checker says only the person can prove (DeskProofs.swift): proven or not right, here.
        let asks = ws.flatMap { w in w.asks.map { (w, $0) } }
        // A failure after its worker's rounds (docs/CHECKER.md step 5): the person's call, answered here.
        let backCalls = ws.flatMap { w in w.backCalls.map { (w, $0) } }
        // The sessions a restart stopped (DeskRestart.swift, the restart picture C): their call first while the hub
        // offers them, else their answered line at the top while they resume and once all are back.
        let rsState = DeskView.restartState(st)
        let rsCall = DeskView.restartCall(st), rsLine = rsCall == nil ? DeskView.restartAnswered(st) : nil
        let nCalls = calls.count + gates.count + chat.count + asks.count + backCalls.count + (rsCall != nil ? 1 : 0)
        let rsKey = [DeskView.restartKey]
        let rsLineV: [NSView] = rsLine.flatMap { w in rsState.map { c in [part("restart:line", DeskView.sigOf([c, w]) + partCtx(rsKey)) { restartLine(c, w) }] } } ?? []
        let answeredV = rsLineV + answeredLines(st)
        mainGaps = [:]
        /// A section's head, built again only when its count changes.
        pinHeads = []
        func head(_ key: String, _ color: String, _ n: Int) -> NSView {
            let v = part("head:\(key):\(color)", "\(n)") { DK.head(t(key), color, n) }
            pinHeads.append(DeskPinHead(view: v, key: key, title: t(key), color: color, n: n, calls: false))
            return v
        }
        let updates = "\(Notices.shared.waitingCount)|\(Notices.shared.newCount > 0)"
        if nCalls > 0 {
            let ch = part("callsHead", "\(nCalls)|\(updates)") { callsHead(DK.head(t("desk.yourCalls"), "you", nCalls)) }
            pinHeads.append(DeskPinHead(view: ch, key: "desk.yourCalls", title: t("desk.yourCalls"), color: "you", n: nCalls, calls: true))
            out.append(ch)
            // One column of cards the column's width, the newest first whatever its kind (the maccards picture B); a
            // call with no time last, in the order below.
            var list: [(at: Date?, i: Int, view: NSView)] = []
            // Seen, still waiting (DeskSeen.swift, the seen-cards picture B): a call seen and left unanswered goes under
            // the new ones, folded to two lines, the oldest first; one opened again is its card there, full.
            var later: [(at: Date?, i: Int, view: NSView)] = []
            seenCalls = [:]
            seenOpenMac = []
            // Each card built again only when what it shows changed (`data`, and the Desk's own state on its `ids`); nil
            // data: built each time (a secret's or a drive's card, the panel's own, keeps its own state).
            func add(_ s: DeskSeenCall, _ data: Any?, _ ids: [String], _ build: () -> NSView) {
                let place = seenPlace(s, st)
                seenCalls[s.mac] = s
                if place == .opened { seenOpenMac.insert(s.mac) }
                let ids = ids + [s.mac, s.key]
                let made: NSView
                if place == .folded { made = part("folded:\(s.mac)", DeskView.sigOf([s.mark, s.question, s.at ?? "", data ?? NSNull()]) + partCtx(ids)) { foldedRow(s) } }
                else if let data { made = part("card:\(s.mac)", DeskView.sigOf(data) + partCtx(ids), build) }
                else { made = build() }
                if place == .fresh { list.append((When.date(s.at), list.count, made)) } else { later.append((When.date(s.at), later.count, made)) }
            }
            let raw = { (w: HubWork?) -> Any in w?.raw ?? NSNull() }
            for cp in calls {
                let id = cp["id"] as? String ?? ""
                let sk = (cp["projectId"] as? String).flatMap { p in (cp["surfaceId"] as? String).map { "\(p)/\($0)" } }
                let plain = ["ask", "approve", "permission", "call", "pick"].contains(cp["kind"] as? String ?? "")
                add(seenCall(st, cp), plain ? [cp, raw(st.work(cp["workId"] as? String)), (sk.flatMap { st.find($0)?.session.raw } as Any?) ?? NSNull()] : nil, [id, sk ?? ""]) { callCard(st, cp) }
            }
            for g in gates { add(seenCall(gate: g), [g.raw], [g.id]) { gateCard(g) } }
            for (w, a) in asks { add(seenCall(hand: w, a), [w.raw, a], [w.id]) { handCard(w, a) } }
            for (w, x) in backCalls { add(seenCall(back: w, x), [w.raw, x], [w.id]) { backCallCard(w, x) } }
            for c in chat {
                let mine = calls.filter { $0["projectId"] as? String == c.project && $0["surfaceId"] as? String == c.surfaceId }
                add(seenCall(st, session: c), [c.raw, raw(c.work.flatMap { st.work($0) }), mine], [c.key, c.work ?? ""]) { c.group == "back" ? backCard(st, c) : c.group == "draft" ? draftCard(st, c) : chatCard(st, c) }
            }
            list.sort { a, b in
                switch (a.at, b.at) {
                case let (x?, y?): return x != y ? x > y : a.i < b.i
                case (.some, nil): return true
                case (nil, .some): return false
                default: return a.i < b.i
                }
            }
            later.sort { a, b in
                switch (a.at, b.at) {
                case let (x?, y?): return x != y ? x > y : a.i < b.i
                case (.some, nil): return true
                case (nil, .some): return false
                default: return a.i < b.i
                }
            }
            callOrder = (list + later).map { (($0.view as? DeskPress)?.key ?? "", $0.at) }
            // The restart's call first of all, whatever its time, never folded among the seen ones.
            let rsV: [NSView] = rsCall.flatMap { w in rsState.map { c in [part("restart:call", DeskView.sigOf([c, w]) + partCtx(rsKey)) { restartCallCard(st, c, w) }] } } ?? []
            if rsCall != nil { callOrder.insert((DeskView.restartKey, When.date(rsState?["restartedAt"] as? String)), at: 0) }
            // A call answered here: its answered line at the top for its minute (the picture A). Each card a row of the
            // column of its own (12 apart), so a card that did not change stays where it is.
            let cards = answeredV + rsV + list.map(\.view) + (later.isEmpty ? [] : [seenRule(later.count)] + later.map(\.view))
            for v in cards.dropLast() { mainGaps[ObjectIdentifier(v)] = 12 }
            out += cards
        } else {
            callOrder = []
            let ch = part("callsHead:none", updates) { callsHead(DK.head(t("desk.yourCalls"), "tx3", 0)) }
            pinHeads.append(DeskPinHead(view: ch, key: "desk.yourCalls", title: t("desk.yourCalls"), color: "tx3", n: 0, calls: true))
            out.append(ch)
            out.append(answeredV.isEmpty ? DK.text(t("desk.noCalls"), 13.5, "tx3") : vstack(answeredV, spacing: 12))
        }
        let ready = ws.filter { $0.state == "ready" }
        if !ready.isEmpty {
            out.append(head("desk.readyToAccept", "ok", ready.count))
            // Each card the column's width, its proofs as tiles under its title (the checker picture C).
            for w in ready { out.append(part("ready:\(w.id)", DeskView.sigOf([w.raw]) + partCtx([w.id])) { readyCard(w) }) }
        }
        // Being checked (docs/CHECKER.md step 3, the checker picture C): its checker runs or waits. Only while one is
        // being checked: a section with nothing in it is not drawn, here as everywhere on the Desk.
        let checking = ws.filter { $0.checking }
        if !checking.isEmpty {
            out.append(head("desk.beingChecked", "work", checking.count))
            for w in checking { out.append(part("checking:\(w.id)", DeskView.sigOf([w.raw]) + partCtx([w.id])) { checkingCard(w) }) }
        }
        // Sent back (docs/CHECKER.md step 5, the checker picture C): a failed check back with its worker, one line each.
        let back = ws.filter { $0.sentBack }
        if !back.isEmpty {
            out.append(head("desk.sentBack", "you", back.count))
            out.append(part("sentBack", DeskView.sigOf(back.map(\.raw)) + partCtx(back.map(\.id))) { vstack(back.map { sentBackLine($0) }, spacing: 8) })
        }
        // Moving: the pieces of work and the sessions at work with no done-when, in workingOrder (DeskDriven.swift).
        let moving = DeskView.plans(st, ws)
        // A worker on cards at work is drawn as its piece of work, never as a session line of its own.
        let busyS = ds.filter { $0.group == "moving" && !$0.inWork }
        if !moving.isEmpty || !busyS.isEmpty {
            // One session, one row (DeskDriven.swift): a plan its row's session drives besides its own is a line inside it.
            let merged = DeskView.mergeDriven(moving, busyS)
            out.append(head("desk.moving", "work", merged.rows.count + busyS.count))
            let ids = moving.flatMap { w in [w.id] + w.sessions.compactMap { ($0["surfaceId"] as? String).map { "\(w.project)/\($0)" } } } + busyS.map(\.key)
            // Each piece of work with its worker's chat (DeskWorkChat.swift): Open its chat on its row. Its session read as
            // its key was (anySession: the Desk's list, the page's, the one held while its panel is open), so a row kept
            // for the same key draws the same link and the same ring (0.1.142 parts_never_stale: a session held but gone
            // from the Desk's list lit the kept row, not the one built again).
            let chats = merged.rows.map { workChatKey(st, $0) }
            out.append(part("moving", DeskView.sigOf([moving.map(\.raw), busyS.map(\.raw), chats.map { $0 ?? "" }]) + partCtx(ids, sel: false)) {
                var lines: [String: NSView] = [:]
                for (w, c) in zip(merged.rows, chats) { lines["work:\(w.id)"] = movingLine(w, chat: c.flatMap { anySession(st, $0) }, also: merged.also["work:\(w.id)"]) }
                for s in busyS { lines["session:\(s.key)"] = sessionLine(s, also: merged.also["session:\(s.key)"]) }
                return DK.card(DeskView.workingOrder(merged.rows, busyS).compactMap { lines[$0] }, spacing: 8, radius: 14, pad: 12)
            })
        }
        // Waiting on others: the board's section, each with what it waits on.
        let waits = st.deskWaits.filter { scope == nil || $0["project"] as? String == scope }
        if !waits.isEmpty {
            out.append(head("desk.waitingOnOthers", "wait", waits.count))
            let wkeys = waits.compactMap { $0["key"] as? String } + waits.compactMap { $0["project"] as? String }
            out.append(part("waits", DeskView.sigOf(waits) + partCtx(wkeys, sel: false)) { DK.card(waits.map { waitLine(st, $0) }, spacing: 8, fill: nil, ring: "sheet-ring", radius: 14, pad: 12) })
        }
        // Done today (docs/CHECKER.md section 7, 2026-12-13: "No Accept: show it under Done today, with Reopen"): work
        // done by itself as its result card with "Done at 13:40 · Reopen" where Accept was, the accepted ones as their
        // line, the newest first (the hub's order); accepted lines side by side between the cards.
        // Folded to its head, its count and a chevron (as Ideas' Parked, DeskIdeas.swift parkedFold): a press opens it into
        // today's lines, a press folds it again.
        let acc = ws.filter { $0.state == "accepted" }
        if !acc.isEmpty {
            out.append(doneFold(acc.count))
        }
        if !acc.isEmpty && doneOpen {
            var lines: [HubWork] = []
            func flush() {
                guard !lines.isEmpty else { return }
                let group = lines
                lines = []
                out.append(part("accepted:\(group[0].id)", DeskView.sigOf(group.map(\.raw)) + partCtx(group.map(\.id))) { buttonRow(group.map { w in
                    let r = DeskPress()
                    let h = DK.leadRow(fixedLabel("✓", Fonts.pt(13, .bold), "ok"), project: w.projectName, title: w.title, rest: [], spacing: 7)
                    r.addSubview(h)
                    h.translatesAutoresizingMaskIntoConstraints = false
                    NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: r.leadingAnchor), h.trailingAnchor.constraint(equalTo: r.trailingAnchor), h.topAnchor.constraint(equalTo: r.topAnchor), h.bottomAnchor.constraint(equalTo: r.bottomAnchor)])
                    r.onPress = { [weak self] in self?.select(work: w.id) }
                    r.key = "work:\(w.id)"
                    r.setAccessibilityLabel(t("desk.acceptedA11y", ["title": w.title]))
                    rows["accepted:\(w.id)"] = r
                    return r
                }, spacing: 20) })
            }
            for w in acc {
                // Closed, one compact line; opened in place, its result card (Less closes it back).
                if w.autoDone { flush(); let open = accOpen.contains(w.id); out.append(part("done:\(w.id)", DeskView.sigOf([w.raw]) + "|\(open)" + partCtx([w.id])) { open ? readyCard(w) : doneCompact(w) }) }
                else { lines.append(w) }
            }
            flush()
        }
        // Idle: the sessions that finished a turn lately, then the ones idle for days in one line (Show lists them).
        // A worker at rest inside its piece of work (`inWork`) is its piece of work's, never an Idle session of its own.
        let idle = ds.filter { $0.group == "idle" && !$0.inWork }, stale = ds.filter { $0.group == "stale" && !$0.inWork }
        // The unfinished plans whose sessions rest are here too, each with its step (2026-12-28), in one order with them.
        let restP = DeskView.mergeDriven(DeskView.plans(st, ws, ["idle"]), idle), staleP = DeskView.mergeDriven(DeskView.plans(st, ws, ["stale"]), stale)
        let nIdle = idle.count + restP.rows.count, nStale = stale.count + staleP.rows.count
        if nIdle + nStale > 0 {
            out.append(head("desk.idle", "tx3", nIdle == 0 ? nStale : nIdle))
            let plans = DeskView.plans(st, ws, ["idle", "stale"])
            let pchats = (restP.rows + staleP.rows).map { workChatKey(st, $0) ?? "" }
            let ids = (idle + stale).map(\.key) + plans.map(\.id) + pchats
            out.append(part("idleCard", DeskView.sigOf([idle.map(\.raw), stale.map(\.raw), showStale, idle.map { When.ago($0.since) }, plans.map(\.raw), plans.map { When.ago($0.activeAt) }, pchats]) + partCtx(ids, sel: false)) {
            func restLines(_ p: (rows: [HubWork], also: [String: [HubWork]]), _ ss: [HubDeskSession]) -> [NSView?] {
                DeskView.workingOrder(p.rows, ss).map { k in
                    if let w = p.rows.first(where: { "work:\($0.id)" == k }) { return movingLine(w, chat: workChatKey(st, w).flatMap { anySession(st, $0) }, also: p.also[k], rest: true) }
                    return ss.first { "session:\($0.key)" == k }.map { sessionLine($0, also: p.also[k]) }
                }
            }
            var lines: [NSView?] = restLines(restP, idle)
            if nStale > 0 {
                let order = DeskView.workingOrder(staleP.rows, stale)
                var names: [String] = []
                for k in order {
                    let n = staleP.rows.first { "work:\($0.id)" == k }?.projectName ?? stale.first { "session:\($0.key)" == k }?.projectName ?? ""
                    if !names.contains(n) { names.append(n) }
                }
                let shownNames = names.prefix(3).joined(separator: ", ")
                let list = names.count > 3 ? t("desk.andMore", ["list": shownNames, "n": "\(names.count - 3)"]) : shownNames
                let more = RButton(showStale ? t("desk.hide") : t("desk.show"), .link) { [weak self] in self?.toggleStale() }.sizedText(12.5)
                buttons["staleToggle"] = more
                let fold = hstack([Icon("clock", "tx3", size: 13), yields(label(t(nStale == 1 ? "desk.idleFoldOne" : "desk.idleFoldN", ["n": "\(nStale)", "list": list]), Fonts.pt(12.5), "tx3")), more], spacing: 8,
                                  insets: NSEdgeInsets(top: 2, left: 6, bottom: 2, right: 6))
                fold.setAccessibilityElement(true)
                fold.setAccessibilityLabel(t(nStale == 1 ? "desk.idleFoldOne" : "desk.idleFoldN", ["n": "\(nStale)", "list": list]))
                rows["staleFold"] = nil
                if showStale { lines += restLines(staleP, stale) }
                lines.append(fold)
            }
            return DK.card(lines, spacing: 8, fill: nil, ring: "sheet-ring", radius: 14, pad: 12)
            })
        }
        if ws.isEmpty && calls.isEmpty && ds.isEmpty && waits.isEmpty {
            out.append(DK.card([label(t(scope == nil ? "desk.emptyHead" : "desk.projectNoWork"), Fonts.pt(16, .semibold)), DK.text(t("desk.emptyText"), 13.5, "tx2"),
                                hstack([DK.button("+  " + t("desk.newWork"), .primary) { [weak self] in self?.host?.newWork(self?.scope) }, spring()], spacing: 0)], spacing: 10, radius: 14, pad: 18))
        }
        return out
    }

    // MARK: a call's card, design I (DeskCallViews.swift; hub/public/desk-view.js callCard is the reference)

    /// What a call's card leads with: its kind (a pdesk.kind* key) and mark, its piece of work (its steps and proofs),
    /// "No piece of work" for a session's own call, when it was asked; its project and title under the band.
    struct CallHead {
        var kind: String
        var mark: String
        var work: HubWork?
        var alone: Bool
        var at: String?
        var project: String
        var title: String?
        /// The machine it runs on, when not this Mac: its quiet tag beside the project; its kind (its mark) and whether it
        /// is away (F4: the tag in that state's colour, the state under the title).
        var machine: String? = nil
        var machineKind: String? = nil
        var away: DeskAway? = nil
        /// Its own words in place of the kind's (a worker's request: "Claude Code asks"), and their colour.
        var said: String? = nil
        var color: String = "you"
        /// Its own parts after the kind in place of the piece of work's (the restart's "4 sessions stopped"), their
        /// colour, and the card's ring when it is not the plain one (the restart call's blue, the restart picture C).
        var parts: [String]? = nil
        var partsColor: String = "tx2"
        var ring: String? = nil
    }

    /// The band a call's card leads with (.i-lead): the kind in orange with its mark, the piece of work's step and
    /// proofs (cut at its end when the band is narrow; the kind and the wait stay whole), how long it waited, and the
    /// plan's steps as a bar.
    func callLead(_ h: CallHead, fold: (() -> Void)? = nil, key: String = "") -> NSView {
        let plan = h.work?.raw["plan"] as? [String: Any]
        let steps = (plan?["total"] as? NSNumber)?.intValue ?? 0, cur = (plan?["current"] as? NSNumber)?.intValue ?? 0
        var parts: [String] = []
        if let w = h.work, steps > 0 {
            parts = [t("pdesk.stepOf", ["n": "\(cur)", "of": "\(steps)"]), w.total > 0 ? DeskProof.count(w).words : nil].compactMap { $0 }
        } else if h.alone { parts = [t("pdesk.noWork")] }
        if let own = h.parts { parts = own }
        let prog = parts.joined(separator: " · ")
        let kind = fixedLabel(h.said ?? t(h.kind), Fonts.pt(12.5, .bold), h.color)
        // Beside a long lead, whole parts give way from the right ("· 0 of 1 proven", then "Step 1 of 2"), never a
        // part cut inside.
        let progL = DeskPartsLabel.make(parts, Fonts.pt(12.5, .semibold), h.partsColor)
        // Opened again among the seen ones: never "new", how long it has waited; its fold button last.
        let waited: NSView? = When.date(h.at).map { DeskWaited($0, seen: fold != nil) }
        let foldB: NSView? = fold.map { seenFoldButton(key, $0) }
        let row = hstack([hstack([DeskMark(h.mark, h.color, size: 15), kind], spacing: 5), progL, spring(), waited, foldB], spacing: 8)
        let bar: NSView? = h.work != nil && steps > 0 ? DeskStepBar(steps: steps, current: cur) : nil
        let band = boxed(vstack([row, bar], spacing: 7, insets: NSEdgeInsets(top: 10, left: 14, bottom: 9, right: 14)), fill: "card", radius: 0, insets: NSEdgeInsetsZero)
        let line = Box(fill: "sep")
        line.translatesAutoresizingMaskIntoConstraints = false
        band.addSubview(line)
        NSLayoutConstraint.activate([line.leadingAnchor.constraint(equalTo: band.leadingAnchor), line.trailingAnchor.constraint(equalTo: band.trailingAnchor),
                                     line.bottomAnchor.constraint(equalTo: band.bottomAnchor), line.heightAnchor.constraint(equalToConstant: 1)])
        band.setAccessibilityElement(true)
        band.setAccessibilityRole(.staticText)
        band.setAccessibilityLabel([h.said ?? t(h.kind), prog, (waited as? NSTextField)?.stringValue ?? ""].filter { !$0.isEmpty }.joined(separator: ", "))
        return band
    }

    /// A call's card: the lead band, the project bold with the title grey under it, then what it asks and its answers;
    /// a press on its text does what it did (`press`), its controls their own.
    func callShell(_ h: CallHead, _ body: [NSView?], key: String, press: @escaping () -> Void) -> NSView {
        if DeskView.newDesk { return ndShell(h, body, key: key, press: press) }
        var head: [NSView?] = [h.machine.map { hstack([DK.headline(h.project, 15), DK.machineTag($0, kind: h.machineKind, away: h.away), spring()], spacing: 8) } ?? DK.headline(h.project, 15)]
        let title = DK.ownTitle(h.project, h.title)
        if let tt = title { head.append(yields(label(tt, Fonts.pt(13), "tx2"), fill: false)) }
        // Its machine away (F4): the state under the title, an answer goes once it is back.
        if let a = h.away { head.append(hstack([Icon(a.mark, a.tint, size: 12), yields(label(DK.awayHead(a), Fonts.pt(12.5, .semibold), a.tint)), spring()], spacing: 5)) }
        let inner = vstack([vstack(head, spacing: 2)] + body, spacing: 11, insets: NSEdgeInsets(top: 12, left: 14, bottom: 14, right: 14))
        // Opened again among the seen ones (DeskSeen.swift): a button at its band's end folds it back.
        let fold: (() -> Void)? = !drawingPanel && seenOpenMac.contains(key) ? { [weak self] in self?.seenFold(key) } : nil
        // An answer that did not reach it: the red band at the card's foot, inside its ring (the picture A).
        let band = failureBand(key)
        if band != nil { rows["band:\(key)"] = DeskPress() }
        let b = boxed(vstack([callLead(h, fold: fold, key: key), inner, band], spacing: 0), fill: "sheet", ring: band != nil ? "bad" : h.ring ?? "sheet-ring", radius: 14, insets: NSEdgeInsetsZero)
        b.layer?.masksToBounds = true
        b.setAccessibilityElement(false)
        // A press on it is a look at it: seen at once.
        // In a session's chat panel, the same call drawn a second time: its row registered apart ("panel:<key>"), so the
        // column's card keeps its own key. Under one key, the panel's copy took the column card's place in `rows`, and
        // the seen watch read it as out of the column's sight: a folded call pressed opened with its chat beside it and
        // folded again at the next tick (2026-12-07: "can't uncollapse the card (immediately collapses again)").
        let p = pressable(b, key: drawingPanel ? "panel:\(key)" : key) { [weak self] in self?.seenTouched(key); press() }
        (p as? DeskPress)?.key = key
        p.setAccessibilityLabel([h.project, title ?? ""].filter { !$0.isEmpty }.joined(separator: ": "))
        return p
    }

    /// What a call asks, large. Not selectable: a click on it is a click on the card's text (it opens what the card does).
    static func question(_ s: String) -> NSView {
        let c = spaced(DK.text(s, newDesk ? 17 : 18, "tx", newDesk ? .semibold : .bold), newDesk ? 1.25 : 1.3)
        c.text.isSelectable = false
        return c
    }

    /// A card's quieter words (what it says under the question): a click on them is the card's too.
    static func note(_ s: String, _ size: CGFloat = 13, _ color: String = "tx2") -> NSView {
        let c = DK.text(s, size, color)
        c.text.isSelectable = false
        return c
    }

    /// An answer's row, kept by name for the self-test.
    func keyRow(_ name: String, _ title: String, look: DeskKeyRow.Look = .plain, key: String? = nil, mark: String? = nil, sub: String? = nil, chev: Bool = true, busy: Bool, run: @escaping () -> Void) -> DeskKeyRow {
        let r = DeskKeyRow(title, look: look, key: key, mark: mark, sub: sub, chev: chev, run: run)
        r.isEnabled = !busy
        buttons[name] = r
        return r
    }

    /// The answers: two side by side while they are short and the column has the room (layout B), else one under
    /// another; `three`: three across (a failure's three answers).
    func keyRows(_ rows: [DeskKeyRow], three: Bool = false) -> NSView? {
        guard !rows.isEmpty else { return nil }
        // On the new Desk a short choice keeps its line under it side by side as well (A6).
        let short = rows.allSatisfy { $0.title.count <= 40 && ($0.sub == nil || (DeskView.newDesk && ($0.sub?.count ?? 0) <= 60)) }
        return DeskKeyGrid(rows, maxCols: short ? (three ? 3 : 2) : 1, minW: 230)
    }

    /// A letter for the n-th answer: A, B, C...
    static func letter(_ n: Int) -> String { String(UnicodeScalar(UInt8(65 + min(n, 25)))) }

    /// The option the agent recommends, by its index (the card's words), or nil.
    static func recommended(_ cp: [String: Any]) -> Int? {
        ((cp["words"] as? [String: Any])?["recommended"] as? [String: Any])?["index"] as? Int
    }

    /// What the n-th choice means, one short line under it (the card's words, `about`), or nil.
    static func about(_ cp: [String: Any], _ n: Int) -> String? {
        guard let a = (cp["words"] as? [String: Any])?["about"] as? [Any], n < a.count, let s = a[n] as? String, !s.isEmpty else { return nil }
        return s
    }

    /// The line under the question (the recommended mark picture B): its letter on a blue tile, "Recommended: the notes
    /// it hears." in bold, why after it in the quieter grey.
    static func recLine(_ cp: [String: Any], size: CGFloat = 14, key: String? = nil) -> NSView? {
        guard let r = (cp["words"] as? [String: Any])?["recommended"] as? [String: Any], let line = r["line"] as? String else { return nil }
        let s = NSMutableAttributedString(string: line, attributes: [.font: Fonts.pt(size, .semibold), .foregroundColor: Design.color("tx")])
        if let why = r["because"] as? String, !why.isEmpty { s.append(NSAttributedString(string: " " + why, attributes: [.font: Fonts.pt(size), .foregroundColor: Design.color("tx2")])) }
        let words = wrap(s.string, Fonts.pt(size), "tx2")
        let p = NSMutableParagraphStyle(); p.lineBreakMode = .byWordWrapping; p.lineSpacing = size * 0.25
        s.addAttribute(.paragraphStyle, value: p, range: NSRange(location: 0, length: s.length))
        words.text.attributedStringValue = s
        words.text.isSelectable = false
        words.text.invalidateIntrinsicContentSize()
        // Its key as the card shows it: the letter, or the panel card's number.
        let tile = DeskRecTile(key ?? r["letter"] as? String ?? "", side: ceil(size * 1.5))
        let row = hstack([tile, words], spacing: 9)
        row.alignment = .top
        row.setAccessibilityElement(true)
        row.setAccessibilityRole(.staticText)
        row.setAccessibilityLabel(s.string)
        return row
    }

    /// The reply box D (DeskSayBox): the person's words kept by `key`, Enter (or the arrow) sends them through
    /// `submit`; with no `submit`, no arrow (a note the rows send). `arrow: false`: Return alone sends (a session
    /// panel's reply box, its hint under it saying so). `own`: under a question's answers, for the person's own words
    /// (ownWords).
    func sayBox(_ key: String, _ placeholder: String, arrow: Bool = true, own: Bool = false, submit: ((String) -> Void)?) -> NSView {
        // Every box here keeps its lines (DeskSayField.multiline: a session's chat, a card's words, Say what's next, a
        // reason, a note; 2026-12-07: Shift+Return sent the words where it should start a line), but a command edited
        // before it is allowed, where a line break would be a second command.
        let f = DeskSayField(placeholder, value: drafts[key] ?? "", multiline: !key.hasPrefix("edit:"))
        let s: DeskSendButton? = submit == nil || !arrow ? nil : DeskSendButton(own: own)
        let has = { (v: String) in !v.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        s?.has = has(f.stringValue)
        f.onChange = { [weak self, weak s] v in self?.typed { self?.drafts[key] = v }; s?.has = has(v) }
        f.onSubmit = submit
        // Return or Send with nothing in it: "Type something first" in red under the box, until he types (docs/
        // NOTIFICATIONS.md N); a box that takes pictures says so too.
        let empty: () -> Void = { [weak self] in self?.nudge(key, t(key.hasPrefix("say:") ? "panel.typeFirst" : "desk.typeFirst")) }
        if submit != nil { f.onEmpty = empty }
        s?.onSend = { [weak self, weak f] in
            guard let f = self?.fields[key] ?? f else { return }
            let v = f.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            if !v.isEmpty { submit?(v) } else if f.sendEmpty?() == true { f.onSubmit?(v) } else { empty() }
        }
        if busy.contains(key) { s?.isEnabled = false }
        fields[key] = f
        if let s { sendButtons[key] = s }
        return DeskSayBox(field: f, send: s, own: own)
    }

    /// A question's box for the person's own words, the same on every card (OwnWords): "Something else? Type it here"
    /// under its answers, "Type your answer" when it has none (`opts` false), or the words its agent or its permission
    /// gave for it (`ph`).
    func ownWords(_ key: String, opts: Bool = true, ph: String? = nil, submit: @escaping (String) -> Void) -> NSView {
        sayBox(key, ph ?? t(opts ? "pdesk.sayInWords" : "pdesk.typeAnswer"), own: true, submit: submit)
    }

    /// The new Desk: the same box taking a picture or a file pasted or dropped on it, as the reply box does, since the
    /// question stands in that box's place. It goes with the words: `paths` to a session asking, their places in the
    /// words of a card's answer (as the hub writes them in a message).
    func answerBox(_ key: String, _ x: HubDeskSession?, opts: Bool, ph: String? = nil, submit: @escaping (String, [DeskPick]) -> Void) -> NSView {
        guard DeskView.newDesk, let x else { return ownWords(key, opts: opts, ph: ph) { submit($0, []) } }
        let k = x.key
        let send: (String) -> Void = { [weak self] said in
            let picks = DeskAttach.picks[k] ?? []
            if picks.contains(where: { $0.saving }) {
                self?.log.append("attach answer waits \(k)")
                DeskAttach.waiting[k] = { submit(said, DeskAttach.picks[k] ?? []) }
                return
            }
            submit(said, picks)
        }
        let box = ownWords(key, opts: opts, ph: ph, submit: send)
        guard let f = fields[key] else { return box }
        f.onPictures = { [weak self] items in self?.attach(x, items) }
        f.sendEmpty = { !(DeskAttach.picks[k] ?? []).isEmpty }
        DeskAttach.boxes[k] = DeskPicksPlace(box, f)
        if let strip = picksStrip(k) { DeskAttach.putOver(strip, in: box, field: f) }
        let well = DeskDropRow(box)
        well.onItems = { [weak self] items in self?.attach(x, items) }
        return well
    }
    /// A card's answer with what was added: each file's place after the words.
    static func withPicks(_ s: String, _ picks: [DeskPick]) -> String {
        ([s.trimmingCharacters(in: .whitespacesAndNewlines)] + picks.compactMap(\.path).map { $0.replacingOccurrences(of: #"([^A-Za-z0-9_./~-])"#, with: #"\\$1"#, options: .regularExpression) }).filter { !$0.isEmpty }.joined(separator: " ")
    }
    /// The session a card was asked from, while it lives.
    func askerOf(_ st: HubState, _ cp: [String: Any]) -> HubDeskSession? {
        guard let p = cp["projectId"] as? String, let s = cp["surfaceId"] as? String else { return nil }
        return anySession(st, "\(p)/\(s)")
    }

    /// A failure call's {reset} as this Mac says a time: "18:30", "tomorrow 09:00", "Fri 09:00".
    static func resetTime(_ iso: String?, now: Date = When.now()) -> String {
        guard let iso, let d = When.date(iso) else { return "" }
        let f = DateFormatter()
        f.dateFormat = "HH:mm"
        let hm = f.string(from: d)
        let cal = Calendar.current
        let gap = cal.dateComponents([.day], from: cal.startOfDay(for: now), to: cal.startOfDay(for: d)).day ?? 0
        if gap <= 0 { return hm }
        if gap == 1 { return t("desk.resetTomorrow", ["time": hm]) }
        f.dateFormat = "EEE"
        return "\(f.string(from: d)) \(hm)"
    }

    /// A command, a dialog's lines: on the dark well (.g-cmd), "Runs in" over it; `dollar`: a command's "$ ".
    static func cmdWell(_ s: String, runs: String?, dollar: Bool, plain: Bool = false) -> NSView {
        let m = NSMutableAttributedString()
        // `plain`: words (what it said, its own message), in the text face, not code type.
        let font = plain ? Fonts.pt(14) : Fonts.mono(13)
        if dollar { m.append(NSAttributedString(string: "$ ", attributes: [.font: Fonts.mono(13), .foregroundColor: NSColor(red: 0x6E / 255, green: 0x6E / 255, blue: 0x75 / 255, alpha: 1)])) }
        m.append(NSAttributedString(string: s, attributes: [.font: font, .foregroundColor: NSColor(red: 0xF2 / 255, green: 0xF2 / 255, blue: 0xF4 / 255, alpha: 1)]))
        let l = label(s, font, "tx", lines: 8, select: true)
        l.attributedStringValue = m
        var items: [NSView?] = []
        if let r = runs {
            let h = label(r, Fonts.pt(12), "tx2")
            h.textColor = NSColor(red: 0x8E / 255, green: 0x8E / 255, blue: 0x93 / 255, alpha: 1)
            items.append(h)
        }
        // Code (not words) carries its Copy beside its first line, as a reply's code block does (CodeCopy.swift).
        let copy = plain ? nil : CodeCopy.button { s }
        let row = hstack([l, copy], spacing: 6)
        row.alignment = .top
        items.append(row)
        let b = boxed(vstack(items, spacing: 4), fill: nil, radius: 12, insets: NSEdgeInsets(top: 8, left: 12, bottom: 11, right: 12))
        b.rawFill = NSColor(red: 0x0B / 255, green: 0x0B / 255, blue: 0x0C / 255, alpha: 1)
        copy?.hover(over: b)
        return b
    }

    /// A card's foot: words on the left, a link on the right.
    static func callFoot(_ left: NSView?, _ right: NSView?) -> NSView? {
        guard left != nil || right != nil else { return nil }
        return hstack([left, spring(), right], spacing: 10)
    }

    /// "For <work>": the piece of work a call is for, as a link.
    private func forWork(_ wk: HubWork) -> NSView {
        let h = hstack([fixedLabel(t("desk.forWork"), Fonts.pt(12.5), "tx2"), workLink(wk).sizedText(12.5)], spacing: 4)
        h.alignment = .firstBaseline
        return h
    }

    /// A link at a card's foot (Open its chat, Proof 2 of 5).
    func footLink(_ name: String, _ words: String, icon: String? = nil, run: @escaping () -> Void) -> NSView {
        let b = RButton(words, .link, run: run).sizedText(13.5)
        buttons[name] = b
        guard let i = icon else { return b }
        return hstack([DeskMark(i, "link", size: 14), b], spacing: 5)
    }

    func projectName(_ st: HubState, _ id: String?) -> String? {
        guard let id else { return nil }
        return st.project(id)?.name ?? id
    }

    /// One call, answered here: an ask, an approval or a pick in the Desk's words; a secret or a drive as the panel's card draws it.
    /// The band and head of a checkpoint's card (its kind, mark and colour, its piece of work, when it was asked, its
    /// project and title): the card's own, and its folded row's among the seen ones (DeskSeen.swift).
    func callHead(_ st: HubState, _ cp: [String: Any]) -> CallHead {
        let w = cp["words"] as? [String: Any] ?? [:]
        let kind = cp["kind"] as? String ?? "ask"
        let workId = cp["workId"] as? String
        let work = st.work(workId)
        let pname = projectName(st, cp["projectId"] as? String) ?? (cp["paneName"] as? String) ?? t("desk.noProject")
        // Asked by a session of no piece of work: "No piece of work" in its band, the session's topic as its title.
        let session: HubSession? = work == nil ? (cp["projectId"] as? String).flatMap { pid in (cp["surfaceId"] as? String).flatMap { st.find("\(pid)/\($0)")?.session } } : nil
        let km: (String, String) = kind == "ask" ? ("pdesk.kindQuestion", "ask") : kind == "pick" ? ("pdesk.kindPick", "pick") : kind == "approve" ? ("pdesk.kindApprove", "approve") : ("pdesk.kindNeedsYou", "ask")
        var head = CallHead(kind: km.0, mark: km.1, work: work, alone: work == nil && session != nil, at: cp["created_at"] as? String, project: pname, title: work?.title ?? session?.topic, machine: (cp["machine"] as? String).flatMap { $0.isEmpty ? nil : $0 },
                            machineKind: cp["machineKind"] as? String, away: (cp["projectId"] as? String).flatMap { pid in (cp["surfaceId"] as? String).flatMap { sf in st.deskSessions.first { $0.project == pid && $0.surfaceId == sf }?.away } })
        // A worker's own request (docs/WORKERS.md, the permission picture A): its assistant leads in purple, and who asks
        // follows the work ("Chord detection · Claude Code, Opus 5.5").
        let pw = w["permission"] as? [String: Any]
        // Its own question too (an ask card it raised, or a pick when its options have previews): the same lead, with
        // the question's mark.
        // Codex's question that asks for a secret too: ravenry's secret card with its lead.
        let qw = (kind == "ask" || kind == "pick" || kind == "secret") && cp["question"] is [String: Any] ? w["question"] as? [String: Any] : nil
        // A worker's failure call (docs/WORKERS.md section 8): its assistant leads with what happened, in its purple, with
        // its mark; who it is follows the work ("Chord detection · Claude Code, Opus 5.5").
        let cw = kind == "call" ? w["call"] as? [String: Any] : nil
        if let cw {
            let lead = cw["lead"] as? String ?? ""
            head.said = lead
            head.color = "wait"
            head.mark = cw["mark"] as? String ?? "ask"
            let name = lead.replacingOccurrences(of: #" (is |seems |moved |asks|needs ).*$"#, with: "", options: .regularExpression)
            let model = work?.modelShort ?? (cp["call"] as? [String: Any])?["model"] as? String
            head.title = [head.title, [name, model].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        }
        if let lw = kind == "permission" ? pw : qw {
            let lead = lw["lead"] as? String ?? ""
            head.said = lead
            head.color = "wait"
            head.mark = kind == "permission" ? "shield" : kind == "pick" ? "pick" : "ask"
            let name = lead.hasSuffix(" asks") ? String(lead.dropLast(5)) : lead
            let model = work?.modelShort ?? (cp[kind == "permission" ? "permission" : "question"] as? [String: Any])?["model"] as? String
            head.title = [head.title, [name, model].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        }
        return head
    }

    func callCard(_ st: HubState, _ cp: [String: Any]) -> NSView {
        let id = cp["id"] as? String ?? ""
        let work = st.work(cp["workId"] as? String)
        let sk = (cp["projectId"] as? String).flatMap { p in (cp["surfaceId"] as? String).map { "\(p)/\($0)" } }
        // A press on it (not on an answer or its box): its session's chat, the call at its foot, answered there (2026-12-02:
        // "When tapping a card while there's a choice it will not open the right pannel but just show an empty pannel");
        // else its piece of work's panel (a worker the Desk draws as its work); else the call alone, whole, answerable.
        return callShell(callHead(st, cp), callBody(st, cp), key: "call:\(id)") { [weak self] in
            guard let self else { return }
            if let k = sk, let st = self.current, self.anySession(st, k) != nil { self.openChat(k) }
            else if let wk = work { self.select(work: wk.id) } else { self.select(call: id) }
        }
    }

    /// A call's card, under its band: what it asks and its answers (ask, approve, a worker's permission or failure,
    /// pick), its box, its own note; drawn on its card and, for a call of no session, in the panel.
    func callBody(_ st: HubState, _ cp: [String: Any]) -> [NSView?] {
        let id = cp["id"] as? String ?? ""
        let w = cp["words"] as? [String: Any] ?? [:]
        let kind = cp["kind"] as? String ?? "ask"
        let work = st.work(cp["workId"] as? String)
        let headQ = (w["head"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? cp["title"] as? String ?? ""
        let pw = w["permission"] as? [String: Any]
        let qw = (kind == "ask" || kind == "pick" || kind == "secret") && cp["question"] is [String: Any] ? w["question"] as? [String: Any] : nil
        let cw = kind == "call" ? w["call"] as? [String: Any] : nil
        let note: NSView? = (w["body"] as? String).flatMap { $0.isEmpty ? nil : DeskView.note($0) }
        var items: [NSView?] = []
        let isBusy = busy.contains(id)
        switch kind {
        case "ask" where qw != nil:
            items += questionItems(id, cp, qw ?? [:], headQ: headQ, busy: isBusy)
        case "ask":
            items.append(DeskView.question(headQ))
            items.append(note)
            items.append(DeskView.recLine(cp))
            let opts = cp["options"] as? [String] ?? []
            let rec = DeskView.recommended(cp)
            items.append(keyRows(opts.enumerated().map { n, o in
                let r = keyRow("call:\(id):\(n)", o, key: DeskView.letter(n), sub: DeskView.about(cp, n), busy: isBusy) { [weak self] in self?.answer(id, ["choice": n], said: o) }
                r.recommended = n == rec
                return r
            }))
            if (cp["free_text"] as? Bool ?? true) || opts.isEmpty {
                let x = askerOf(st, cp)
                items.append(answerBox(id, x, opts: !opts.isEmpty) { [weak self] s, picks in
                    let words = DeskView.withPicks(s, picks)
                    guard self?.cardTooLong(id, words) == false else { return }
                    if let k = x?.key { DeskAttach.picks[k] = nil }
                    self?.answer(id, ["text": words], said: s.isEmpty ? picks.map(\.name).joined(separator: ", ") : s)
                })
            }
        case "approve":
            let why = (cp["why"] as? String).flatMap { $0.isEmpty ? nil : $0 }
            items.append(DeskView.question(why ?? headQ))
            if why == nil || (w["body"] as? String) != why { items.append(note) }
            if let c = cp["command"] as? String {
                let parts = (cp["cwd"] as? String ?? "").split(separator: "/")
                let runs = parts.isEmpty ? nil : t("pdesk.runsIn", ["folder": parts.count > 2 ? "…/" + parts.suffix(2).joined(separator: "/") : "/" + parts.joined(separator: "/")])
                items.append(DeskView.cmdWell(c, runs: runs, dollar: true))
            }
            for x in w["warnings"] as? [[String: Any]] ?? [] { items.append(DK.text("\(x["label"] as? String ?? ""): \(x["text"] as? String ?? "")", 12.5, "you")) }
            items.append(keyRows([
                keyRow("call:\(id):approve", t("desk.approve"), look: .pri, mark: "check", busy: isBusy) { [weak self] in self?.answer(id, ["approve": true], said: t("desk.approve")) },
                keyRow("call:\(id):deny", t("desk.deny"), look: .no, mark: "cross", busy: isBusy) { [weak self] in self?.answer(id, ["decline": true], said: t("desk.deny")) },
            ]))
        case "permission" where pw != nil:
            items += permissionItems(id, cp, pw ?? [:], headQ: headQ, busy: isBusy)
        case "call" where cw != nil:
            items += callItems(id, cp, cw ?? [:], headQ: headQ, busy: isBusy)
        case "pick":
            // A worker's own question with previews: which question of how many over it, its own note under it.
            if let qw { let step = [qw["step"] as? String, qw["multi"] as? String].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "); if !step.isEmpty { items.append(DeskView.note(step, 12.5, "tx2")) } }
            items.append(DeskView.question(headQ))
            if qw == nil { items.append(note) }
            items.append(DeskView.recLine(cp))
            let rec = DeskView.recommended(cp)
            let vs = cp["variants"] as? [[String: Any]] ?? []
            let names = w["variants"] as? [[String: Any]] ?? []
            var picks: [NSView] = []
            for (n, v) in vs.enumerated() {
                let letter = n < names.count ? names[n]["letter"] as? String ?? DeskView.letter(n) : DeskView.letter(n)
                let name = (n < names.count ? names[n]["name"] as? String : nil) ?? v["label"] as? String ?? ""
                let label = v["label"] as? String ?? name
                let img = CoverImage()
                img.fillColor = Design.color("card2")
                // A video's still with the play mark, a picture or a page as drawn (PickVideo.swift showPickVariant).
                showPickVariant(img, cp, n, hub: host?.hub)
                self.tiles["call:\(id):\(n)"] = img
                img.toolTip = t("pick.lookTip", ["name": name])
                img.setAccessibilityLabel(t("pick.lookTip", ["name": name]))
                // A click on the picture opens it large (the picker up close, the others a step away, Pick there);
                // it never picks.
                img.onClick = { [weak self] in self?.log.append("pick picture \(id) \(n)"); self?.host?.cardCtx()?.openPicker(id, n) }
                // The row (letter, name, what it does) picks it.
                let row = keyRow("call:\(id):pick:\(n)", name, look: .bare, key: letter, sub: v["description"] as? String, chev: false, busy: isBusy) { [weak self] in
                    guard let self else { return }
                    var p: [String: Any] = ["label": label]
                    if let note = self.drafts[id]?.trimmingCharacters(in: .whitespacesAndNewlines), !note.isEmpty {
                        // Whole, however long; past what a card takes, said under its box, the words kept there.
                        if self.cardTooLong(id, note) { return }
                        p["note"] = note
                    }
                    self.answer(id, ["pick": p], said: "\(letter) · \(name)")
                }
                row.setAccessibilityLabel(t("pdesk.pickRow", ["letter": letter, "name": name]))
                row.recommended = n == rec
                picks.append(DeskView.newDesk ? NDPickTile(picture: img, row: row) : DeskPickTile(picture: img, row: row))
            }
            items.append(DeskView.newDesk ? DeskKeyGrid(picks, maxCols: 2, minW: 120, gap: 12) : DeskKeyGrid(picks, maxCols: 3, minW: 300))
            // The ask card's box under the pictures: Send answers the pick in words, on the ask's route (its free text),
            // back to the agent in place of a label; words typed before a row is pressed go with that pick as its note.
            items.append(ownWords(id, ph: qw?["say"] as? String) { [weak self] s in if self?.cardTooLong(id, s) == false { self?.answer(id, ["text": s], said: s) } })
            if let own = qw?["own"] as? [String: Any] { items.append(ownNote(own, mark: "ask")) }
        default:
            // A secret, a drive, anything else: the panel's own card, which answers them as it does there.
            items.append(DeskView.question(headQ))
            if let ctx = host?.cardCtx() ?? nil {
                let u = cardUI[id] ?? CardUI()
                cardUI[id] = u
                let c = CheckpointCard(cp, ui: u, ctx: ctx, key: id, bare: DeskView.newDesk)
                c.fill = nil; c.ring = nil
                checkpointCards[id, default: []].append(c)
                items.append(c)
            }
        }
        // A worker's own request or question ends on its own note (the permission picture A), with no foot under it.
        if !DeskView.newDesk, let wk = work, kind != "permission", kind != "call", qw == nil { items.append(DeskView.callFoot(forWork(wk), nil)) }
        if isBusy { items.append(fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3")) }
        return items
    }

    /// The words a worker's request is answered with, the edit open: the call's id.
    var editing: Set<String> = []

    /// A worker's own permission request (docs/WORKERS.md section 3, the permission picture A): what it asks, large;
    /// the tool and folder over the command on the dark well; Allow once (blue), Allow <rule> for this session (its rule
    /// in code type, what it means under it), Edit then allow (the command in a box of its own, sent as edited), Refuse;
    /// the box that refuses with a reason; "Its own request." on a purple tint under it. Claude Code runs it itself.
    private func permissionItems(_ id: String, _ cp: [String: Any], _ pw: [String: Any], headQ: String, busy isBusy: Bool) -> [NSView?] {
        var items: [NSView?] = [DeskView.question(headQ)]
        let command = pw["command"] as? String ?? cp["command"] as? String ?? ""
        items.append(DeskView.cmdWell(command, runs: pw["where"] as? String, dollar: pw["code"] as? Bool ?? true))
        var rws: [DeskKeyRow] = [
            keyRow("call:\(id):once", pw["once"] as? String ?? "", look: .pri, mark: "check", busy: isBusy) { [weak self] in self?.answer(id, ["approve": true, "allow": "once"], said: t("pdesk.sentAllowedOnce")) },
        ]
        if let ss = pw["session"] as? [String: Any] {
            let rule = ss["rule"] as? String
            let r = keyRow("call:\(id):session", "\(ss["before"] as? String ?? "")\(rule ?? "")\(ss["after"] as? String ?? "")", mark: "loop", sub: ss["sub"] as? String, busy: isBusy) { [weak self] in
                self?.answer(id, ["approve": true, "allow": "session"], said: t("pdesk.sentAllowedSession"))
            }
            r.code = rule
            rws.append(r)
        }
        if let e = pw["edit"] as? String, !editing.contains(id) {
            rws.append(keyRow("call:\(id):edit", e, mark: "pencil", busy: isBusy) { [weak self] in
                guard let self else { return }
                self.editing.insert(id)
                if self.drafts["edit:\(id)"] == nil { self.drafts["edit:\(id)"] = command }
                self.log.append("edit \(id)")
                self.signature = ""
                self.update(self.current)
                DispatchQueue.main.async { if let f = self.fields["edit:\(id)"] { f.window?.makeFirstResponder(f) } }
            })
        }
        rws.append(keyRow("call:\(id):refuse", pw["refuse"] as? String ?? "", look: .no, mark: "cross", busy: isBusy) { [weak self] in self?.answer(id, ["decline": true], said: t("pdesk.sentRefused")) })
        items.append(DeskKeyGrid(rws, maxCols: 1, minW: 230))
        // Edit, then allow: the command in a box of its own; Enter (or its arrow) allows it as edited.
        if editing.contains(id) {
            items.append(sayBox("edit:\(id)", pw["allowEdited"] as? String ?? "") { [weak self] s in
                self?.editing.remove(id)
                self?.answer(id, ["approve": true, "command": String(s.prefix(8000))], said: t("pdesk.sentAllowedEdited"))
            })
        }
        items.append(ownWords(id, ph: pw["reason"] as? String) { [weak self] s in self?.answer(id, ["decline": true, "reason": String(s.prefix(2000))], said: t("pdesk.sentRefusedWhy", ["why": String(s.prefix(80))])) })
        if let own = pw["own"] as? [String: Any] { items.append(ownNote(own, mark: "shield")) }
        return items
    }

    /// A worker's failure call (docs/WORKERS.md section 8, in the permission picture A's shape): what happened, large;
    /// its own words (or what it last did) on the dark well under where they come from; its answers as rows, the first
    /// blue, each with its mark and what it does; its note on the purple tint. {reset} is said as this Mac says a time.
    private func callItems(_ id: String, _ cp: [String: Any], _ cw: [String: Any], headQ: String, busy isBusy: Bool) -> [NSView?] {
        let reset = { (s: String?) -> String in
            guard let s else { return "" }
            guard s.contains("{reset}") else { return s }
            return s.replacingOccurrences(of: "{reset}", with: DeskView.resetTime(cw["resetsAt"] as? String))
        }
        var items: [NSView?] = [DeskView.question(reset((cw["title"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? headQ))]
        // Its own words in the text face; a link (code) in code type, never a command's "$ ".
        if let c = cw["command"] as? String, !c.isEmpty { items.append(DeskView.cmdWell(c, runs: cw["where"] as? String, dollar: false, plain: !(cw["code"] as? Bool ?? false))) }
        let rws: [DeskKeyRow] = (cw["options"] as? [[String: Any]] ?? []).map { op in
            let act = op["act"] as? String ?? ""
            let label = reset(op["label"] as? String)
            let look: DeskKeyRow.Look = (op["look"] as? String) == "pri" ? .pri : (op["look"] as? String) == "no" ? .no : .plain
            return keyRow("call:\(id):\(act)", label, look: look, mark: op["mark"] as? String, sub: reset(op["sub"] as? String), busy: isBusy) { [weak self] in
                self?.answer(id, ["act": act], said: reset(op["said"] as? String ?? label))
                // Open its terminal: the work goes on there now, so its pane comes up as well.
                if act == "show", let pid = cp["projectId"] as? String, let sf = cp["surfaceId"] as? String { self?.host?.openSession("\(pid)/\(sf)") }
            }
        }
        items.append(DeskKeyGrid(rws, maxCols: 1, minW: 230))
        if let own = cw["own"] as? [String: Any] { items.append(ownNote(own, mark: cw["mark"] as? String ?? "shield")) }
        return items
    }

    /// "Its own request." / "Its own question." and what it means, on the purple tint under a worker's card.
    private func ownNote(_ own: [String: Any], mark: String) -> NSView {
        let m = NSMutableAttributedString(string: "\(own["lead"] as? String ?? "") ", attributes: [.font: Fonts.pt(12.5, .bold), .foregroundColor: Design.color("wait")])
        m.append(NSAttributedString(string: own["text"] as? String ?? "", attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")]))
        let l = label(m.string, Fonts.pt(12.5), "tx2", lines: 3)
        l.attributedStringValue = m
        let b = boxed(hstack([DeskMark(mark, "wait", size: 14), l, spring()], spacing: 7), fill: "wait-t", radius: 9, insets: NSEdgeInsets(top: 7, left: 10, bottom: 7, right: 10))
        b.setAccessibilityElement(true)
        b.setAccessibilityLabel(m.string)
        return b
    }

    /// A worker's own question (docs/WORKERS.md section 3: its AskUserQuestion, today's ask card with its own lead):
    /// which question of how many, what it asks large, each option a lettered row with what it means under it, the box
    /// "Or answer in your own words", and "Its own question." on the purple tint.
    private func questionItems(_ id: String, _ cp: [String: Any], _ qw: [String: Any], headQ: String, busy isBusy: Bool) -> [NSView?] {
        var items: [NSView?] = []
        let step = [qw["step"] as? String, qw["multi"] as? String].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        if !step.isEmpty { items.append(DeskView.note(step, 12.5, "tx2")) }
        items.append(DeskView.question(headQ))
        items.append(DeskView.recLine(cp))
        let opts = cp["options"] as? [String] ?? []
        let subs = qw["options"] as? [[String: Any]] ?? []
        let rec = DeskView.recommended(cp)
        items.append(DeskKeyGrid(opts.enumerated().map { n, o in
            let r = keyRow("call:\(id):\(n)", o, key: DeskView.letter(n), sub: DeskView.about(cp, n) ?? (n < subs.count ? subs[n]["sub"] as? String : nil), busy: isBusy) { [weak self] in self?.answer(id, ["choice": n], said: o) }
            r.recommended = n == rec
            return r
        }, maxCols: 1, minW: 230))
        // Its own words only where it takes them (a question that takes only its options has no box).
        if cp["free_text"] as? Bool ?? true { items.append(ownWords(id, opts: !opts.isEmpty, ph: qw["say"] as? String) { [weak self] s in if self?.cardTooLong(id, s) == false { self?.answer(id, ["text": s], said: s) } }) }
        if let own = qw["own"] as? [String: Any] { items.append(ownNote(own, mark: "ask")) }
        return items
    }

    /// A piece of work at its plan's gate: its choices and its own words (POST /api/works/answer). One its worker
    /// ticked (or took out) in the file: Confirm and Reopen in place (gateDecideItems), Open the plan a link at its
    /// foot. `compact`: in its own chat, the question, the step short and the two answers, nothing else.
    func gateCard(_ wk: HubWork, compact: Bool = false) -> NSView {
        let g = wk.gate ?? [:]
        let key = "gate:\(wk.id)"
        let isBusy = busy.contains(key)
        let at = ((wk.raw["plan"] as? [String: Any])?["lastAt"] as? String) ?? wk.startedAt
        if DeskView.fileOnly(wk) != nil {
            if compact, !DeskView.newDesk { return gateCompact(wk, key: key) }
            var items = gateDecideItems(wk, key: key)
            let plan = footLink("\(key):openPlan", t("desk.openPlan"), icon: "doc") { [weak self] in self?.host?.openSession("plan:\(wk.project)") }
            if !DeskView.newDesk { items.append(DeskView.callFoot(forWork(wk), plan)) }
            if isBusy { items.append(fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3")) }
            return callShell(CallHead(kind: "pdesk.kindGate", mark: "gate", work: wk, alone: false, at: at, project: wk.projectName, title: wk.title), items, key: key) { [weak self] in self?.ndOpen(work: wk) }
        }
        var items: [NSView?] = [DeskView.question(g["question"] as? String ?? "")]
        let choices = g["choices"] as? [String] ?? []
        items.append(keyRows(choices.enumerated().map { n, o in
            keyRow("\(key):\(n)", o, key: DeskView.letter(n), busy: isBusy) { [weak self] in self?.answerGate(wk, ["choice": o], said: o) }
        }))
        items.append(ownWords(key, opts: !choices.isEmpty) { [weak self] s in self?.answerGate(wk, ["text": s], said: s) })
        if !DeskView.newDesk { items.append(DeskView.callFoot(forWork(wk), nil)) }
        if isBusy { items.append(fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3")) }
        return callShell(CallHead(kind: "pdesk.kindGate", mark: "gate", work: wk, alone: false, at: at, project: wk.projectName, title: wk.title), items, key: key) { [weak self] in self?.ndOpen(work: wk) }
    }

    /// A gate its worker ticked in the file ("ticked") or took out of the plan ("removed"), else nil.
    static func fileOnly(_ wk: HubWork) -> String? {
        guard let f = wk.gate?["fileOnly"] as? String, !f.isEmpty else { return nil }
        return f
    }

    /// What such a gate asks of him, in one line: "The worker marked step 4 done. Is it?" (the folded row, the
    /// project's Waiting on you, its panel's Your call).
    static func fileOnlyAsk(_ wk: HubWork) -> String {
        let n = (wk.gate?["n"] as? NSNumber).map { "\($0.intValue)" } ?? ""
        return fileOnly(wk) == "removed" ? t("desk.gateOutAsk") : t("desk.gateDoneAsk", ["n": n])
    }

    /// A gate its worker ticked (or took out) in the file, 2026-12-09: the card read as if the step were still his to
    /// do ("He names the candidate..."), and its only answer, Open the plan, led to no Confirm. Asked as a yes or no
    /// on what the worker did, the step quoted under it with the worker's proof; Confirm and Reopen (Leave it out and
    /// Put it back) answered here, as the plan's own (POST /api/plan/confirm, reopen, for this piece of work); a box
    /// for what is missing, which reopens it with those words, sent to the worker.
    func gateDecideItems(_ wk: HubWork, key: String) -> [NSView?] {
        let g = wk.gate ?? [:]
        let out = DeskView.fileOnly(wk) == "removed"
        let n = (g["n"] as? NSNumber).map { "\($0.intValue)" } ?? ""
        let step = g["question"] as? String ?? ""
        let isBusy = busy.contains("gate:\(wk.id)")
        var items: [NSView?] = [DeskView.question(DeskView.fileOnlyAsk(wk)), DeskView.note(out ? t("desk.gateOutStep", ["text": step]) : t("desk.gateStep", ["n": n, "text": step]), 14, "tx")]
        if let p = g["proof"] as? String, !p.isEmpty { items.append(DeskView.note(t("desk.gateProof", ["proof": p]), 12.5, "tx2")) }
        items.append(keyRows([
            keyRow("\(key):confirm", t(out ? "desk.gateLeaveOut" : "desk.gateConfirm"), look: .pri, mark: "check", sub: t(out ? "desk.gateLeaveOutSub" : "desk.gateConfirmSub"), busy: isBusy) { [weak self] in self?.decideGate(wk, "confirm") },
            keyRow("\(key):reopen", t(out ? "desk.gatePutBack" : "desk.gateReopen"), look: .no, mark: "back", sub: t(out ? "desk.gatePutBackSub" : "desk.gateReopenSub"), busy: isBusy) { [weak self] in self?.decideGate(wk, "reopen") },
        ]))
        items.append(sayBox("gatewords:\(wk.id)", t(out ? "desk.gateWhyBackPh" : "desk.gateMissingPh")) { [weak self] _ in self?.decideGate(wk, "reopen") })
        return items
    }

    /// The same in its own chat (2026-12-09: the whole card at the chat's foot took the room, with nothing to do on it):
    /// its kind and step, the question, the step short in one line, Confirm and Reopen side by side.
    private func gateCompact(_ wk: HubWork, key: String) -> NSView {
        let g = wk.gate ?? [:]
        let out = DeskView.fileOnly(wk) == "removed"
        let isBusy = busy.contains(key)
        let n = (g["n"] as? NSNumber).map { "\($0.intValue)" } ?? ""
        let total = ((wk.raw["plan"] as? [String: Any])?["total"] as? NSNumber)?.intValue
        let kind = hstack([DeskMark("gate", "you", size: 13), fixedLabel(t("pdesk.kindGate"), Fonts.pt(12.5, .bold), "you"), total.map { DK.small(t("pdesk.stepOf", ["n": n, "of": "\($0)"]), "tx2", 12.5) }, spring()], spacing: 6)
        let step = label(g["question"] as? String ?? "", Fonts.pt(12.5), "tx2")
        step.lineBreakMode = .byTruncatingTail
        step.maximumNumberOfLines = 1
        step.toolTip = g["question"] as? String
        step.setContentCompressionResistancePriority(.init(100), for: .horizontal)
        let rows = keyRows([
            keyRow("\(key):confirm", t(out ? "desk.gateLeaveOut" : "desk.gateConfirm"), look: .pri, mark: "check", busy: isBusy) { [weak self] in self?.decideGate(wk, "confirm") },
            keyRow("\(key):reopen", t(out ? "desk.gatePutBack" : "desk.gateReopen"), look: .no, mark: "back", busy: isBusy) { [weak self] in self?.decideGate(wk, "reopen") },
        ])
        let body = vstack([kind, DK.text(DeskView.fileOnlyAsk(wk), 14, "tx", .semibold), step, rows, failureBand(key)], spacing: 7, insets: NSEdgeInsets(top: 10, left: 12, bottom: 10, right: 12))
        let b = boxed(body, fill: "sheet", ring: failureBand(key) != nil ? "bad" : "you", radius: 12, insets: NSEdgeInsetsZero)
        b.setAccessibilityElement(false)
        return b
    }

    /// Confirm or Reopen a gate its worker passed in the file, for this piece of work (the plan's own routes): Reopen
    /// with the words in its box, sent to the worker. The call goes everywhere once the hub's next state has it passed.
    func decideGate(_ w: HubWork, _ act: String) {
        let key = "gate:\(w.id)"
        let fk = "gatewords:\(w.id)"
        guard let h = host, !busy.contains(key) else { return }
        let words = act == "reopen" ? (drafts[fk] ?? "").trimmingCharacters(in: .whitespacesAndNewlines) : ""
        let out = DeskView.fileOnly(w) == "removed"
        let said = act == "confirm" ? t(out ? "desk.gateLeftOut" : "desk.gateConfirmed") : t(out ? "desk.gatePutBackDone" : "desk.gateReopened")
        busy.insert(key)
        log.append("gate \(act) \(w.id)\(words.isEmpty ? "" : " with words")")
        update(current)
        var body: [String: Any] = ["projectId": w.project, "work": w.id]
        if !words.isEmpty { body["text"] = String(words.prefix(2000)) }
        h.hub.post("/api/plan/\(act)", body) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(key)
            if code == 200 {
                self.drafts[fk] = nil
                self.fields[fk]?.stringValue = ""
                self.log.append("gate \(act)ed \(w.id)")
                Notices.shared.clearFailure(key)
                self.said(said)
            } else {
                self.failed(key, j["error"] as? String ?? "\(code)", head: t("notice.didNotReach", ["said": said]), retry: { [weak self] in self?.decideGate(w, act) }); self.log.append("gate \(act) \(w.id) refused: \(code)")
            }
            self.signature = ""
            self.update(self.current)
        }
    }

    /// "for <work>": the work's title as a link, cut with an ellipsis before it would go past its card.
    private func workLink(_ wk: HubWork) -> RButton {
        let b = RButton(wk.title, .link) { [weak self] in self?.select(work: wk.id) }.sizedText(12)
        b.setContentCompressionResistancePriority(DK.givesTag, for: .horizontal)
        b.toolTip = wk.title
        return b
    }

    func field(_ key: String, _ placeholder: String, submit: ((String) -> Void)?) -> NSView {
        let f = DeskField(placeholder, value: drafts[key] ?? "")
        f.onChange = { [weak self] s in self?.typed { self?.drafts[key] = s } }
        f.onSubmit = submit
        fields[key] = f
        return f.boxedField()
    }

    /// A card that selects what it stands for on a press outside its buttons.
    func pressable(_ v: NSView, key: String, _ run: @escaping () -> Void) -> NSView {
        let p = DeskPress()
        p.addSubview(v)
        v.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([v.leadingAnchor.constraint(equalTo: p.leadingAnchor), v.trailingAnchor.constraint(equalTo: p.trailingAnchor), v.topAnchor.constraint(equalTo: p.topAnchor), v.bottomAnchor.constraint(equalTo: p.bottomAnchor)])
        p.onPress = run
        p.key = key
        rows[key] = p
        return p
    }

    private func readyCard(_ w: HubWork) -> NSView {
        // A plan with steps: what it came to, step by step, opened in place (DeskAccept.swift, the accept-what picture A).
        if !w.steps.isEmpty { return readyStepsCard(w) }
        // Done by itself: "Done at 13:40 · Reopen" where Accept is (DeskAccept.swift doneLine).
        let accept: NSView = w.autoDone ? doneLine(w) : acceptButton(w)
        // Its count says what its tiles say: green once every check is proven, never for the worker's word alone.
        let n = DeskProof.count(w)
        var sub: [NSView?] = [fixedLabel(w.total > 0 ? n.words : t("desk.stepsDone"), Fonts.pt(12.5), w.total == 0 || n.all ? "ok" : "tx2")]
        if let wo = w.waitsOn { sub.append(DK.waitsChip(wo.title)) }
        // Finished lately: "finished 1 min ago", its ring blue (the picture A).
        let fresh = Notices.shared.finishedWords(w.id)
        if let f = fresh { sub.append(DK.chip(f, "work")) }
        sub.append(spring())
        let tl = DK.cardTitle(w.title)
        let head = hstack([DK.dot("ok"), vstack([DK.cardProject(w.projectName), tl, hstack(sub, spacing: 8)], spacing: 3), spring(), accept], spacing: 10)
        // Its proofs as tiles where its checks are (DeskProofs.swift); with no done-when check, the line alone. In its
        // own worktree (DeskWorktree.swift): where it runs, and an Accept refused, in the hub's words.
        let where_: NSView? = runsIn(w).map { DK.text($0, 12, "tx3") }
        let refused: NSView? = refusedWords(w, [w.autoDone ? "reopen" : "accept"]).map { DK.text($0, 12.5, "you") }
        // Done by itself, opened from its line: Less closes it back to its line.
        var less: NSView? = nil
        if w.autoDone {
            let b = RButton(t("desk.less"), .link) { [weak self] in self?.toggleAcc(w.id) }.sizedText(13)
            b.titleColor = "tx2"
            buttons["accOpen:\(w.id)"] = b
            less = hstack([DeskMark("up", "tx2", size: 12), b, spring()], spacing: 6)
        }
        let body: NSView = w.checks.contains(where: { $0["frozen"] as? Bool ?? true }) ? vstack([head, proofTiles(w, columns: 5), proofByLine(w), where_, refused, less], spacing: 12)
            : (where_ != nil || refused != nil || less != nil) ? vstack([head, where_, refused, less], spacing: 10) : head
        let b = boxed(body, fill: "sheet", ring: selected == w.id ? "tx3" : fresh != nil ? "work" : "sheet-ring", radius: 14, insets: NSEdgeInsets(top: 12, left: 14, bottom: 12, right: 14))
        return pressable(b, key: "work:\(w.id)") { [weak self] in self?.select(work: w.id) }
    }

    /// A piece of work in Moving: its proof so far, its Now line, Open its chat (its worker's, `chat`), how long since
    /// it started, its model.
    private func movingLine(_ w: HubWork, chat: HubDeskSession?, also: [HubWork]? = nil, rest: Bool = false) -> NSView {
        // A worker on a structured transport (docs/WORKERS.md, the card picture A): its own line.
        if let st = w.raw["stream"] as? [String: Any] { return streamLine(w, st, chat: chat, also: also) }
        var items: [NSView?] = []
        // Green only once every check is proven; until then the second text colour, as the rest of the line.
        if w.total > 0 {
            let n = DeskProof.count(w)
            let p = DK.small(n.words, n.all ? "ok" : "tx2", 12.5, .medium)
            provenLabels[w.id] = p
            items.append(p)
        }
        // One that waits on another: the chip says why it is not moving, in place of its Now line.
        if let wo = w.waitsOn { items.append(DK.waitsChip(wo.title)); items.append(spring()) } else { items.append(yields(label(w.line, Fonts.pt(13), "tx2"))) }
        // Its worker's chat, as a working session's row has it (DeskWorkChat.swift).
        if let x = chat {
            let open = quietChat(x)
            buttons["movingChat:\(x.key)"] = open.button
            items.append(open.view)
            items.append(DK.small("\u{00B7}", "tx3"))
        }
        // At rest (under Idle): since when, as a session's row there says it.
        if rest { if let at = w.activeAt { items.append(DK.small(DK.ago(at), "tx3", 12)) } } else if let at = w.startedAt { items.append(DK.small(When.ago(at), "tx3", 12)) }
        let m = w.raw["model"] as? [String: Any]
        items.append(fixedLabel((m?["short"] as? String) ?? w.modelShort ?? "", Fonts.pt(12), "tx3"))
        let h = DK.leadRow(DK.dot(rest ? "idle" : w.state == "you" ? "you" : "work"), project: w.projectName, title: w.title, rest: items)
        // The plans its session drives besides this one, a line each under its title (DeskDriven.swift).
        let body: NSView = alsoLines(also, inset: 18).map { vstack([h, $0], spacing: 3) } ?? h
        let r = selLook(boxed(body, fill: nil, radius: 8, insets: NSEdgeInsets(top: 5, left: 6, bottom: 5, right: 6)), work: w.id, session: chat?.key)
        return pressable(r, key: "work:\(w.id)") { [weak self] in self?.rowPressed(work: w) }
    }

    /// A piece of work whose worker runs on cards, or was taken over in its terminal (docs/WORKERS.md, the card picture
    /// A): the project and "for 4 min · Opus 5.5" on its first row, the title under it; then the cards chip and the Now
    /// line from the stream (Running and the command in code type, its seconds), or the terminal chip and "You took it
    /// over at 14:12. Its cards wait until you give it back."; then Open in terminal or Back to cards, a link.
    private func streamLine(_ w: HubWork, _ st: [String: Any], chat: HubDeskSession?, also: [HubWork]? = nil) -> NSView {
        let cards = (st["drive"] as? String) != "terminal"
        let since = st["since"] as? String
        let model = w.modelShort ?? st["modelName"] as? String
        let right = [since.map { cards ? t("desk.forTime", ["time": DK.longAgo($0)]) : DK.longAgo($0) }, model].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        // Its worker's chat, as a working session's row has it (DeskWorkChat.swift).
        let open = chat.map { quietChat($0) }
        if let o = open, let x = chat { buttons["movingChat:\(x.key)"] = o.button }
        let top = DK.leadRow(DK.dot("work"), project: w.projectName, title: w.title, rest: [spring(), open?.view, open == nil ? nil : DK.small("\u{00B7}", "tx3"), DK.when(right, "tx3", 12.5)], titleInset: 18)
        let chipWords = fixedLabel(t(cards ? "desk.chipCards" : "desk.chipTerminal"), Fonts.pt(12.5, .bold), cards ? "work" : "tx")
        let chip = boxed(hstack([DeskMark(cards ? "cards" : "term", cards ? "work" : "tx", size: 13), chipWords], spacing: 5), fill: cards ? "work-t" : "card2", radius: 6, insets: NSEdgeInsets(top: 3, left: 7, bottom: 3, right: 8))
        chip.setContentHuggingPriority(.required, for: .horizontal)
        chip.setContentCompressionResistancePriority(.required, for: .horizontal)
        chip.setAccessibilityElement(true)
        chip.setAccessibilityLabel(chipWords.stringValue)
        var under: [NSView?] = [chip]
        if cards, let err = st["error"] as? String, !err.isEmpty {
            // What went wrong, said by its stream (a sign-in it lacks, a stop by itself), in place of its Now line.
            let l = yields(label(err, Fonts.pt(13.5, .medium), "bad"))
            nowLabels[w.id] = l
            under.append(l)
        } else if cards {
            let n = st["now"] as? [String: Any] ?? [:]
            let verb = n["verb"] as? String ?? "", code = n["code"] as? String ?? "", text = n["text"] as? String ?? ""
            let m = NSMutableAttributedString()
            if !verb.isEmpty && !code.isEmpty {
                m.append(NSAttributedString(string: verb + " ", attributes: [.font: Fonts.pt(13.5, .medium), .foregroundColor: Design.color("work")]))
                m.append(NSAttributedString(string: code, attributes: [.font: NSFont.monospacedSystemFont(ofSize: 13.5, weight: .regular), .foregroundColor: Design.color("work")]))
            } else {
                m.append(NSAttributedString(string: text.isEmpty ? t("desk.nowWorking") : text, attributes: [.font: Fonts.pt(13.5, .medium), .foregroundColor: Design.color(text.isEmpty ? "tx2" : "work")]))
            }
            let l = yields(label(m.string, Fonts.pt(13.5, .medium), "work"))
            l.attributedStringValue = m
            l.toolTip = m.string
            nowLabels[w.id] = l
            under.append(text.isEmpty ? nil : DK.live(7))
            under.append(l)
            if let at = n["at"] as? String, n["rest"] as? Bool != true, let d = When.date(at) {
                let secs = max(0, Int(When.now().timeIntervalSince(d)))
                if secs < 3600 { under.append(DK.small(secs < 60 ? "\(secs) s" : "\(secs / 60) min", "tx2", 13)) }
            }
        } else {
            let hhmm = { (s: String?) -> String in s.flatMap { When.date($0) }.map { d -> String in let f = DateFormatter(); f.dateFormat = "HH:mm"; return f.string(from: d) } ?? "" }
            // In its own sign-in, or moved there because its stream changed (docs/WORKERS.md section 8): said so.
            let moved = st["moved"] as? [String: Any]
            let words = st["signingIn"] as? Bool == true ? t("desk.signingIn")
                : moved != nil ? t("desk.movedOver", ["time": hhmm(moved?["at"] as? String), "what": moved?["what"] as? String ?? ""])
                : t("desk.tookOver", ["time": hhmm(since)])
            under.append(yields(label(words, Fonts.pt(13.5), "tx")))
        }
        under.append(spring())
        // Open in terminal on a turn that moves stops it: asked first, in the Desk's own confirm (docs/WORKERS.md section 6).
        let working = cards && st["working"] as? Bool == true
        let link = RButton(t(cards ? "desk.openInTerminal" : "desk.backToCards"), .link) { [weak self] in
            if working { self?.askFirst("takeover:\(w.id)") } else { self?.streamAct(w, cards ? "takeover" : "handback") }
        }.sizedText(14.5)
        link.isEnabled = !busy.contains("stream:\(w.id)")
        buttons["stream:\(w.id)"] = link
        let linkRow: NSView
        if working, confirming.contains("takeover:\(w.id)") {
            linkRow = vstack([confirmCard(t("desk.takeoverSay"), go: t("desk.takeoverGo"), key: "takeoverGo:\(w.id)", cancel: "takeover:\(w.id)") { [weak self] in
                self?.confirming.remove("takeover:\(w.id)")
                self?.streamAct(w, "takeover")
            }], spacing: 0, insets: NSEdgeInsets(top: 2, left: 18, bottom: 2, right: 8))
        } else {
            linkRow = hstack([DeskMark(cards ? "term" : "cards", "link", size: 14), link, spring()], spacing: 6, insets: NSEdgeInsets(top: 0, left: 18, bottom: 0, right: 0))
        }
        let body = vstack([top, alsoLines(also, inset: 18), hstack(under, spacing: 7, insets: NSEdgeInsets(top: 4, left: 18, bottom: 0, right: 0)), linkRow], spacing: 6)
        // At work on cards, its session's panel (its Now, the box to Steer it, its chat); else the piece of work's.
        let sk = (w.sessions.first { ($0["live"] as? Bool) == true }?["surfaceId"] as? String).map { "\(w.project)/\($0)" }
        let r = selLook(boxed(body, fill: nil, radius: 8, insets: NSEdgeInsets(top: 6, left: 6, bottom: 6, right: 6)), work: w.id, session: sk)
        let p = pressable(r, key: "work:\(w.id)") { [weak self] in
            if let k = sk, let x = self?.current?.deskSession(k), DeskView.cardsAtWork(x) { self?.select(session: k) } else { self?.rowPressed(work: w) }
        }
        p.setAccessibilityLabel([w.projectName, DK.ownTitle(w.projectName, w.title), chipWords.stringValue].compactMap { $0 }.joined(separator: ", "))
        return p
    }

    /// Open in terminal or Back to cards (POST /api/workers/takeover or handback, person-only).
    func streamAct(_ w: HubWork, _ act: String) {
        let key = "stream:\(w.id)"
        guard let h = host, !busy.contains(key) else { return }
        busy.insert(key)
        log.append("\(act) \(w.id)")
        signature = ""
        update(current)
        h.hub.post("/api/workers/\(act)", ["work": w.id]) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(key)
            if code == 200 { self.log.append("\(act) done \(w.id)"); Notices.shared.clearFailure("work:\(w.id)"); self.said(t(act == "takeover" ? "desk.tookOverToast" : "desk.backToCardsToast", ["title": w.title])) }
            else { let e = j["error"] as? String ?? "\(code)"; self.log.append("\(act) \(w.id) refused \(code): \(e)"); self.failed("work:\(w.id)", e, retry: { [weak self] in self?.streamAct(w, act) }) }
            self.signature = ""
            self.update(self.current)
        }
    }
    /// The Now line shown for each worker on cards (the self-test reads it).
    var nowLabels: [String: NSTextField] = [:]

    /// A live session of no piece of work, as a line (Moving, Idle): its title, project, "no done-when", what it does
    /// or last said, how long, its model.
    private func sessionLine(_ x: HubDeskSession, also: [HubWork]? = nil) -> NSView {
        if x.group == "moving" { return workingLine(x, also: also) }
        let busy = x.group == "moving"
        var items: [NSView?] = [DK.dashTag(t("desk.noDoneWhen"))]
        // Asked for its done-when and not answered yet: it says so, in place of what it does.
        if let d = askingDraft(x) { items.append(yields(label(t("desk.draftingAsked", ["ago": DK.ago(d.askedAt)]), Fonts.pt(13, .medium), "work"))) } else { items.append(yields(label(x.now, Fonts.pt(13), busy ? "tx2" : "tx3"))) }
        if x.since != nil { items.append(DK.small(busy ? When.ago(x.since) : DK.ago(x.since), "tx3", 12)) }
        if busy { items.append(fixedLabel(x.modelShort ?? "", Fonts.pt(12), "tx3")) }
        let h = DK.leadRow(DK.dot(x.away?.tint ?? (busy ? "work" : "idle")), project: x.projectName, title: x.title, rest: items, machine: x.machine, kind: x.machineKind, away: x.away)
        // The person's own reply half typed in its prompt: under its line, with Send and Clear.
        let body: NSView = x.draft.map { vstack([h, draftLine(x, $0, key: "draft:\(x.key)")], spacing: 6) } ?? h
        let r = selLook(boxed(body, fill: nil, radius: 8, insets: NSEdgeInsets(top: 5, left: 6, bottom: 5, right: 6)), session: x.key)
        let p = pressable(r, key: "session:\(x.key)") { [weak self] in self?.select(session: x.key) }
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel(t("desk.sessionRowA11y", ["title": x.title, "project": x.projectName, "now": x.now]))
        return p
    }

    /// A working session in Moving (the desk6 picture A): its title, project, "no done-when" and model; under it what
    /// it does now, for how long, and the commits it made since the person asked; then, when it said so, what the
    /// person does next, in their colour. Never its title again as its Now line.
    private func workingLine(_ x: HubDeskSession, also: [HubWork]? = nil) -> NSView {
        if let a = x.away { return awayLine(x, a, also: also) }
        let open = quietChat(x)
        buttons["movingChat:\(x.key)"] = open.button
        let top = DK.leadRow(DK.live(7), project: x.projectName, title: x.title, rest: [DK.dashTag(t("desk.noDoneWhen")), spring(),
                          open.view, DK.small("\u{00B7}", "tx3"), fixedLabel(x.modelShort ?? "", Fonts.pt(12), "tx3")], spacing: 9, titleInset: 24, machine: x.machine)
        var under: [NSView?]
        // Asked for its done-when and not answered yet: it says so, in place of what it does.
        if let d = askingDraft(x) {
            under = [yields(label(t("desk.draftingAsked", ["ago": DK.ago(d.askedAt)]), Fonts.pt(13, .medium), "work"))]
        } else {
            // Waiting on its background work: what each does, its list opening under the row (DeskBgWork.swift).
            under = [Icon("run", "work", size: 11), x.nowBg.map { bgLine($0, x) } ?? yields(label(nowWords(x), Fonts.pt(13, .medium), x.now.isEmpty ? "tx2" : "tx"))]
            if let at = x.nowAt ?? x.since { under.append(DK.small(t("desk.forTime", ["time": DK.longAgo(at)]), "tx3", 12)) }
            if x.commits > 0 {
                under += [DK.small("\u{00B7}", "tx3"), DK.small(t(x.commits == 1 ? "desk.oneCommitSince" : "desk.nCommitsSince", ["n": "\(x.commits)"]), "tx2", 12)]
            }
        }
        under.append(spring())
        var lines: [NSView?] = [top, alsoLines(also, inset: 24), hstack(under, spacing: 7, insets: NSEdgeInsets(top: 0, left: 24, bottom: 0, right: 0))]
        if askingDraft(x) == nil, let list = bgList(x) { lines.append(vstack([list], insets: NSEdgeInsets(top: 0, left: 24, bottom: 0, right: 0))) }
        if let n = x.next {
            lines.append(hstack([Icon("ring-you", "you", size: 11), yields(label(t("desk.thenYou", ["next": n]), Fonts.pt(12), "you")), spring()], spacing: 6,
                                insets: NSEdgeInsets(top: 0, left: 24, bottom: 0, right: 0)))
        }
        let r = selLook(boxed(vstack(lines, spacing: 5), fill: nil, radius: 8, insets: NSEdgeInsets(top: 7, left: 6, bottom: 7, right: 8)), session: x.key, ring: true)
        let p = pressable(r, key: "session:\(x.key)") { [weak self] in self?.select(session: x.key) }
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel(t("desk.sessionRowA11y", ["title": x.title, "project": x.projectName, "now": nowWords(x)]))
        return p
    }

    /// A working session whose machine is away (docs/REMOTE.md, F4, the asleep picture A): it stays in Moving, its dot
    /// and tag in the state's colour (asleep purple, no answer red); where its Now line was, "studio Mac is asleep since
    /// 14:02" and what it was doing last; Wait (an alert when it is back) and Try again now under it.
    private func awayLine(_ x: HubDeskSession, _ a: DeskAway, also: [HubWork]? = nil) -> NSView {
        let open = quietChat(x)
        buttons["movingChat:\(x.key)"] = open.button
        let top = DK.leadRow(DK.dot(a.tint, 8), project: x.projectName, title: x.title, rest: [DK.dashTag(t("desk.noDoneWhen")), spring(),
                          open.view, DK.small("\u{00B7}", "tx3"), fixedLabel(x.modelShort ?? "", Fonts.pt(12), "tx3")],
                             spacing: 9, titleInset: 24, machine: x.machine, kind: x.machineKind, away: a)
        let inset = NSEdgeInsets(top: 0, left: 24, bottom: 0, right: 0)
        // How long, at the right of the state ("asleep 12 min"), never taking the project's room on the top line.
        var lines: [NSView?] = [top, alsoLines(also, inset: 24), hstack([Icon(a.mark, a.tint, size: 12), yields(label(DK.awayHead(a), Fonts.pt(13.5, .semibold), a.tint)), spring(), fixedLabel(DK.awayFor(a), Fonts.pt(12), "tx3")], spacing: 6, insets: inset)]
        if let l = DK.awayLast(a) { lines.append(hstack([yields(label(l, Fonts.pt(12.5), "tx2")), spring()], spacing: 0, insets: inset)) }
        lines.append(hstack([awayActs(x, a, place: "row:"), spring()], spacing: 0, insets: NSEdgeInsets(top: 4, left: 24, bottom: 0, right: 0)))
        let r = selLook(boxed(vstack(lines, spacing: 4), fill: nil, radius: 8, insets: NSEdgeInsets(top: 7, left: 6, bottom: 9, right: 8)), session: x.key, ring: true)
        let p = pressable(r, key: "session:\(x.key)") { [weak self] in self?.select(session: x.key) }
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel(t("desk.sessionRowA11y", ["title": x.title, "project": x.projectName, "now": DK.awayHead(a)]))
        return p
    }

    /// Wait (purple "Wait, tell me when it is back" for a machine asleep; pressed, "You hear when it is back", pressed
    /// again stops waiting) and Try again now (the hub dials it at once), POST /api/desk/away. Move here and Keep it
    /// awake come with phase 3 (docs/REMOTE.md).
    func awayActs(_ x: HubDeskSession, _ a: DeskAway, place: String) -> NSView {
        let k = x.key
        let wait = RButton(t(a.waiting ? "desk.awayWaiting" : a.asleep ? "desk.awayWaitAsleep" : "desk.awayWait"), a.waiting ? .quiet : .normal, small: true) { [weak self] in
            self?.awayAct(x, a.waiting ? "unwait" : "wait")
        }
        wait.lead = a.waiting ? "check" : "bell"
        if a.waiting { wait.toolTip = t("desk.awayWaitingTip") } else if a.asleep { wait.fillToken = "wait"; wait.titleColor = "wait" }
        wait.setAccessibilityValue(a.waiting ? t("desk.awayWaiting") : nil)
        let trying = busy.contains("away:\(k)")
        let retry = RButton(t(trying ? "desk.awayTrying" : "desk.awayRetry"), .normal, small: true) { [weak self] in self?.awayAct(x, "retry") }
        retry.lead = "again"
        retry.isEnabled = !trying
        for b in [wait, retry] { b.setContentCompressionResistancePriority(.required, for: .horizontal); b.setContentHuggingPriority(.required, for: .horizontal) }
        buttons["\(place)awayWait:\(k)"] = wait
        buttons["\(place)awayRetry:\(k)"] = retry
        return hstack([wait, retry], spacing: 8)
    }

    /// Wait, stop waiting or Try again now (POST /api/desk/away): Try again says Trying a moment while the hub dials.
    func awayAct(_ x: HubDeskSession, _ act: String) {
        guard let h = host else { return }
        let k = x.key
        log.append("away \(act) \(k)")
        if act == "retry" { busy.insert("away:\(k)"); signature = ""; update(current) }
        h.hub.post("/api/desk/away", ["key": k, "act": act]) { [weak self] code, j in
            guard let self else { return }
            if code == 200 { self.log.append("away \(act) done \(k)") } else {
                let e = j["error"] as? String ?? "\(code)"
                self.log.append("away \(act) refused \(code): \(e)")
                self.said(e)
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + (act == "retry" ? 2.5 : 0)) { [weak self] in
                guard let self else { return }
                self.busy.remove("away:\(k)"); self.signature = ""; self.update(self.current)
            }
        }
    }

    /// What a working session does now, in words: its Now line, else that it works (never its title).
    func nowWords(_ x: HubDeskSession) -> String { x.now.isEmpty ? t("desk.nowWorking") : x.now }

    /// "Your draft: <words>", Send and Clear: the person's half-typed reply, done through its session's prompt.
    func draftLine(_ x: HubDeskSession, _ draft: String, key: String) -> NSView {
        let words = NSMutableAttributedString(string: t("desk.yourDraft") + " ", attributes: [.font: Fonts.pt(13, .semibold), .foregroundColor: Design.color("tx")])
        words.append(NSAttributedString(string: draft.replacingOccurrences(of: "\n", with: " "), attributes: [.font: Fonts.pt(13), .foregroundColor: Design.color("tx2")]))
        let l = label("", Fonts.pt(13), "tx2", lines: 2)
        l.attributedStringValue = words
        let isBusy = busy.contains(key)
        let send = DK.button(t("desk.draftSend"), .primary, big: false) { [weak self] in self?.draftAct(x, "send", draft) }
        let clear = RButton(t("desk.draftClear"), .link) { [weak self] in self?.draftAct(x, "clear", draft) }.sizedText(12.5)
        send.isEnabled = !isBusy; clear.isEnabled = !isBusy
        buttons["\(key):send"] = send
        buttons["\(key):clear"] = clear
        let row = hstack([yields(l), isBusy ? fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3") : nil, clear, send], spacing: 10)
        row.setAccessibilityElement(false)
        return boxed(row, fill: "card", ring: "sep", radius: 8, insets: NSEdgeInsets(top: 6, left: 10, bottom: 6, right: 6))
    }

    /// The answers to what a session asks, in place: its options as buttons (a question's words, a dialog's picks),
    /// and a field for the person's own words (always for a question; for a dialog only when its options are not known).
    /// `key` names the field and the buttons ("chat:<session>" on its card, "say:<session>" in its detail).
    private func answerItems(_ x: HubDeskSession, key: String, placeholder: String? = nil) -> [NSView] {
        var out: [NSView] = []
        let isBusy = busy.contains(key)
        let opts = x.group == "calls" ? x.options : []
        if !opts.isEmpty {
            out.append(buttonRow(opts.enumerated().map { n, o in
                // A short answer whole, rather than its label cut short.
                let title = (o.label.hasSuffix("…") || o.label.hasSuffix("...")) && (o.text?.count ?? 99) <= 48 ? o.text ?? o.label : o.label
                let b = DK.button(title, .normal, big: false) { [weak self] in
                    if let c = o.choice { self?.reply(x, ["choice": c], said: o.label, key: key) } else { self?.reply(x, ["text": o.text ?? o.label], said: o.label, key: key) }
                }
                b.isEnabled = !isBusy
                buttons["\(key):\(n)"] = b
                return b
            }, spacing: 8))
        }
        if x.ask != "dialog" || opts.isEmpty {
            let send: (String) -> Void = { [weak self] s in if self?.sayTooLong(key, s) == false { self?.reply(x, ["text": s], said: s, key: key) } }
            out.append(placeholder.map { sayBox(key, $0, arrow: false, submit: send) } ?? ownWords(key, opts: !opts.isEmpty, submit: send))
        }
        if isBusy { out.append(fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3")) }
        return out
    }

    /// The ask for its done-when, while the session drafts it (not answered, not stopped).
    func askingDraft(_ x: HubDeskSession) -> DeskDraft? {
        if case .asking(let d) = doneWhenMode(x) { return d }
        return nil
    }

    /// Open its chat, quiet: the speech bubble and the words in the third text colour, a link all the same. It opens
    /// the session's panel on Chat (the terminal is in Trace).
    func quietChat(_ x: HubDeskSession) -> (view: NSView, button: RButton) {
        // A control in the Desk's control style (the blue link with its pointer), never the grey of the labels beside it
        // (the maintainer, 2026-12-01: "Is it a button or not? If not why use the same style as the button next to it?").
        let b = RButton(t("desk.openItsChat"), .link) { [weak self] in self?.log.append("open chat \(x.key)"); self?.openChat(x.key) }.sizedText(12)
        b.titleColor = "work"
        return (hstack([Icon("ask", "work", size: 12), b], spacing: 5), b)
    }

    /// The reply's preview on a Back to you card: about four lines of its Markdown, cut by height (any width).
    static let previewSize: CGFloat = 13
    static var previewCap: CGFloat { ceil(previewSize * 1.55 * 4) }

    /// A session that finished its turn and handed back (the board's Needs you), in design I: Back to you in its band,
    /// the start of its last reply as Markdown with the orange rule beside it, about four lines cut with a fade (its
    /// recap when the hub read no reply), the reply box to say what's next (typed into it, POST /api/desk/reply), and
    /// Read it all in its chat at its foot (the chat at its last reply).
    func backCard(_ st: HubState, _ x: HubDeskSession) -> NSView {
        let key = "back:\(x.key)"
        var items: [NSView?] = [drafting(x)]
        // The pictures its reply names, shown at its foot: their paths leave the words above (a line that only named
        // one, "The screen: /.../calendar.png", goes whole). A program's card shows no pictures, so it keeps them.
        let shots = x.program ? [] : DeskView.shotImages(x.reply ?? "")
        if let r = x.reply {
            let words = DeskView.withoutShots(r, shown: shots.map(\.path))
            let fold = DeskFold(DocView(words, dir: NSHomeDirectory(), canTick: false, size: DeskView.previewSize, outline: false), cap: DeskView.previewCap, fill: "sheet")
            fold.setAccessibilityElement(true)
            fold.setAccessibilityRole(.staticText)
            fold.setAccessibilityLabel(fold.doc.text.string)
            folds[key] = fold
            items.append(DeskView.ruled(fold))
        } else if let r = x.recap {
            let l = label(r, Fonts.pt(13), "tx2", lines: 3)
            l.setAccessibilityLabel(r)
            items.append(DeskView.ruled(l))
        }
        // A plain program is answered in its pane; a session, here.
        if !x.program {
            items.append(sayBox(key, t("pdesk.sayWhatsNext")) { [weak self] s in if self?.sayTooLong(key, s) == false { self?.reply(x, ["text": s], said: s, key: key) } })
            if busy.contains(key) { items.append(fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3")) }
            // The pictures its reply names, small at the card's foot, each opening large (the sweep's notes, 2026-12-01: a
            // screenshot showed as its path).
            items.append(DeskView.newDesk ? shotsRow(shots, key: key) : DeskView.callFoot(shotsRow(shots, key: key), footLink("readAll:\(x.key)", t("pdesk.readInChat")) { [weak self] in self?.log.append("read it all \(x.key)"); self?.openChat(x.key, lastReply: true) }))
        }
        let head = CallHead(kind: "desk.backToYou", mark: "back", work: x.work.flatMap { st.work($0) }, alone: x.work == nil, at: x.since, project: x.projectName, title: x.title, machine: x.machine, machineKind: x.machineKind, away: x.away)
        return callShell(head, items, key: key) { [weak self] in self?.sessionCardPressed(x) }
    }

    /// The pictures on this Mac a reply names by their path (".../shots/calendar.png"), up to three, each opening large.
    static func shotPaths(_ text: String) -> [String] {
        let re = try? NSRegularExpression(pattern: "(?:~|/)[^\\s`'\"()<>]+\\.(?:png|jpe?g|gif|webp|heic)", options: [.caseInsensitive])
        let ns = text as NSString
        var out: [String] = []
        for m in re?.matches(in: text, range: NSRange(location: 0, length: ns.length)) ?? [] {
            let p = (ns.substring(with: m.range) as NSString).expandingTildeInPath
            if !out.contains(p), FileManager.default.fileExists(atPath: p) { out.append(p) }
            if out.count == 3 { break }
        }
        return out
    }
    /// The pictures a reply names that open on this Mac: the ones its card shows.
    static func shotImages(_ text: String) -> [(path: String, image: NSImage)] {
        shotPaths(text).compactMap { p in NSImage(contentsOfFile: p).map { (p, $0) } }
    }
    /// A reply's words without the paths of the pictures shown under them: each path goes (with the backticks round
    /// it), and a line left with no words, or with only its label ("The screen:"), goes whole.
    static func withoutShots(_ text: String, shown: [String]) -> String {
        guard !shown.isEmpty, let re = try? NSRegularExpression(pattern: "`?((?:~|/)[^\\s`'\"()<>]+\\.(?:png|jpe?g|gif|webp|heic))`?", options: [.caseInsensitive]) else { return text }
        let label = try? NSRegularExpression(pattern: "^[\\s>*_-]*(?:[^.!?:]{0,40}:)?[\\s.,;:*_-]*$", options: [.caseInsensitive])
        var out: [String] = []
        for line in text.components(separatedBy: "\n") {
            let ns = line as NSString
            var cut = line
            for m in re.matches(in: line, range: NSRange(location: 0, length: ns.length)).reversed() {
                let p = (ns.substring(with: m.range(at: 1)) as NSString).expandingTildeInPath
                guard shown.contains(p) else { continue }
                cut = (cut as NSString).replacingCharacters(in: m.range, with: "")
            }
            if cut == line { out.append(line); continue }
            let left = cut.trimmingCharacters(in: .whitespaces)
            let c = left as NSString
            if left.isEmpty || label?.firstMatch(in: left, range: NSRange(location: 0, length: c.length)) != nil { continue }
            out.append(cut.replacingOccurrences(of: "  ", with: " "))
        }
        return out.joined(separator: "\n")
    }
    private func shotsRow(_ shots: [(path: String, image: NSImage)], key: String) -> NSView? {
        guard !shots.isEmpty else { return nil }
        let views: [NSView] = shots.enumerated().map { n, s in
            let (p, img) = s
            let iv = NSImageView(image: img)
            iv.imageScaling = .scaleProportionallyUpOrDown
            iv.wantsLayer = true
            iv.layer?.cornerRadius = 5
            iv.layer?.masksToBounds = true
            iv.translatesAutoresizingMaskIntoConstraints = false
            iv.widthAnchor.constraint(equalToConstant: 64).isActive = true
            iv.heightAnchor.constraint(equalToConstant: 40).isActive = true
            let b = boxed(iv, fill: "card", ring: "sep", radius: 6, insets: NSEdgeInsets(top: 0, left: 0, bottom: 0, right: 0))
            let pr = pressable(b, key: "\(key):shot:\(n)") { [weak self] in self?.showPicture(img) }
            pr.setAccessibilityRole(.button)
            pr.setAccessibilityLabel(t("desk.openPictureA11y", ["name": (p as NSString).lastPathComponent]))
            pr.toolTip = (p as NSString).lastPathComponent
            return pr
        }
        return views.isEmpty ? nil : hstack(views, spacing: 8)
    }

    /// Asked for its done-when and not answered yet (the desk5 picture A1): that, in blue, on its card.
    private func drafting(_ x: HubDeskSession) -> NSView? {
        guard let d = askingDraft(x) else { return nil }
        return hstack([DK.dot("work", 7), DK.when(t("desk.draftingAsked", ["ago": DK.ago(d.askedAt)]), "work", 12.5, .medium), spring()], spacing: 6)
    }

    /// A reply's start with the orange rule on its left (.i-back).
    static func ruled(_ v: NSView) -> NSView {
        let rule = Box(fill: newDesk ? "nd-dot" : "you", radius: 1.5)
        rule.translatesAutoresizingMaskIntoConstraints = false
        rule.widthAnchor.constraint(equalToConstant: 3).isActive = true
        let h = hstack([rule, v], spacing: 12)
        h.alignment = .top
        h.distribution = .fill
        rule.heightAnchor.constraint(equalTo: v.heightAnchor).isActive = true
        v.setContentHuggingPriority(.init(1), for: .horizontal)
        return h
    }

    /// The person's own reply half typed in a session's prompt (the board's Needs you): its draft, Send and Clear.
    /// Never a question: the words are the person's.
    func draftCard(_ st: HubState, _ x: HubDeskSession) -> NSView {
        let key = "draft:\(x.key)"
        let isBusy = busy.contains(key)
        var items: [NSView?] = [drafting(x), DeskView.note(t("pdesk.draftInPrompt"))]
        if let dr = x.draft {
            let words = dr.replacingOccurrences(of: "\n", with: " ")
            items.append(boxed(DeskView.note(words, 14.5, "tx"), fill: "card", radius: 12, insets: NSEdgeInsets(top: 10, left: 12, bottom: 10, right: 12)))
            items.append(keyRows([
                keyRow("\(key):send", t("desk.draftSend"), look: .pri, mark: "send", busy: isBusy) { [weak self] in self?.draftAct(x, "send", dr) },
                keyRow("\(key):clear", t("desk.draftClear"), look: .no, mark: "cross", busy: isBusy) { [weak self] in self?.draftAct(x, "clear", dr) },
            ]))
        }
        if isBusy { items.append(fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3")) }
        if !DeskView.newDesk { items.append(DeskView.callFoot(nil, footLink("chat:\(x.key)", t("desk.openItsChat"), icon: "chat") { [weak self] in self?.log.append("open chat \(x.key)"); self?.openChat(x.key) })) }
        let head = CallHead(kind: "pdesk.kindDraft", mark: "draft", work: x.work.flatMap { st.work($0) }, alone: x.work == nil, at: x.since, project: x.projectName, title: x.title, machine: x.machine, machineKind: x.machineKind, away: x.away)
        return callShell(head, items, key: "draftcard:\(x.key)") { [weak self] in self?.sessionCardPressed(x) }
    }

    /// One row of Waiting on others: its dot in the board's purple, the session (or the project), its project, what it
    /// waits on, since when. Selects the session when the Desk lists it, else its piece of work, else the project.
    func waitLine(_ st: HubState, _ w: [String: Any]) -> NSView {
        let pid = w["project"] as? String ?? ""
        let key = w["key"] as? String
        let title = w["title"] as? String ?? pid
        let on = (w["waitingOn"] as? String).flatMap { $0.isEmpty ? nil : $0 }
        var items: [NSView?] = []
        items.append(yields(label(on.map { t("desk.waitingOnWhat", ["what": $0]) } ?? t("desk.waitingOnOthers"), Fonts.pt(13), "wait")))
        if let at = w["since"] as? String { items.append(DK.small(DK.ago(at), "tx3", 12)) }
        let h = DK.leadRow(DK.dot("wait"), project: w["projectName"] as? String ?? pid, title: title, rest: items)
        let r = selLook(boxed(h, fill: nil, radius: 8, insets: NSEdgeInsets(top: 5, left: 6, bottom: 5, right: 6)), session: key)
        let p = pressable(r, key: "wait:\(key ?? pid)") { [weak self] in
            guard let self else { return }
            if let k = key, let x = st.deskSession(k), self.detailsWork(st, x) == nil { self.select(session: k) } else if let wk = w["work"] as? String, st.work(wk) != nil { self.select(work: wk) } else { self.show(project: pid) }
        }
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel(on.map { "\(title), \(t("desk.waitingOnWhat", ["what": $0]))" } ?? "\(title), \(t("desk.waitingOnOthers"))")
        return p
    }

    /// A session asking the person something, with no card: what it asks (its question, or the dialog open in its tab,
    /// in its own words, never its recap), answered here: its answers as keyed rows, the reply box for the person's
    /// words (always for a question; for a dialog only when its options are not known), Open its chat at its foot.
    func chatCard(_ st: HubState, _ x: HubDeskSession, inChat: Bool = false) -> NSView {
        let key = "chat:\(x.key)"
        let isBusy = busy.contains(key)
        let dialog = x.ask == "dialog"
        var items: [NSView?] = [DeskView.question(x.question ?? x.waitsWith ?? t("desk.choiceOpen"))]
        // A dialog's own lines (its tool, the command, the file): what the person says yes or no to.
        if let lines = x.raw["dialog"] as? [String], !lines.isEmpty { items.append(DeskView.cmdWell(lines.joined(separator: "\n"), runs: nil, dollar: false)) }
        let opts = x.options
        items.append(keyRows(opts.enumerated().map { n, o in
            // A short answer whole, rather than its label cut short.
            let title = (o.label.hasSuffix("…") || o.label.hasSuffix("...")) && (o.text?.count ?? 99) <= 48 ? o.text ?? o.label : o.label
            return keyRow("\(key):\(n)", title, key: DeskView.letter(n), sub: o.sub, busy: isBusy) { [weak self] in
                if let c = o.choice { self?.reply(x, ["choice": c], said: o.label, key: key) } else { self?.reply(x, ["text": o.text ?? o.label], said: o.label, key: key) }
            }
        }))
        if !dialog || opts.isEmpty {
            items.append(answerBox(key, x, opts: !opts.isEmpty) { [weak self] s, picks in
                guard self?.sayTooLong(key, s) == false else { return }
                var body: [String: Any] = ["text": s]
                if !picks.isEmpty { body["paths"] = picks.compactMap(\.path) }
                DeskAttach.picks[x.key] = nil
                self?.reply(x, body, said: s.isEmpty ? picks.map(\.name).joined(separator: ", ") : s, key: key) { ok in if !ok, !picks.isEmpty { DeskAttach.picks[x.key] = picks } }
            })
        }
        if isBusy { items.append(fixedLabel(t("desk.sending"), Fonts.pt(12), "tx3")) }
        // In its own chat: no "asked in its chat" and no link to the chat it is in (the sweep's notes, 2026-12-01).
        if !inChat, !DeskView.newDesk {
            let open: NSView? = x.program ? nil : footLink(key, t("desk.openItsChat"), icon: "chat") { [weak self] in self?.log.append("open chat \(x.key)"); self?.openChat(x.key) }
            items.append(DeskView.callFoot(fixedLabel(t(dialog ? "pdesk.choiceInTab" : "pdesk.askedInChat"), Fonts.pt(12.5), "tx2"), open))
        }
        let head = CallHead(kind: dialog ? "pdesk.kindDialog" : "pdesk.kindQuestion", mark: dialog ? "dialog" : "ask", work: x.work.flatMap { st.work($0) }, alone: x.work == nil, at: x.since, project: x.projectName, title: x.title, machine: x.machine, machineKind: x.machineKind, away: x.away)
        return callShell(head, items, key: key) { [weak self] in self?.sessionCardPressed(x) }
    }

    /// A press on a session's card (its words, not its answers or its box), whatever its kind: its chat beside the column
    /// on the Chat tab, as a call card's press and a fold's press open it (2026-12-02: "When tapping a card while
    /// there's a choice it will not open the right pannel but just show an empty pannel"; a panel opened anew showed its
    /// other tab, Details, which holds next to nothing for a session asking). A call at the chat's foot; Back to you at
    /// its last reply, read from its start (its Last reply tab and done-when one press away). A plain program has no
    /// chat: its panel.
    func sessionCardPressed(_ x: HubDeskSession) {
        if x.program { select(session: x.key) } else { openChat(x.key, lastReply: x.group == "back" && x.reply != nil) }
    }

    // MARK: the detail beside the list

    /// The panel, built again only when what it shows changed: what is selected and its tab, the selected item's own
    /// state, the calls (a session's chat ends on its own) and the pieces of work.
    private func detailPart(_ st: HubState, _ calls: [[String: Any]], _ allCalls: [[String: Any]], _ allWs: [HubWork]) -> Box? {
        if ndHere, let id = nd.pastShown, selected == nil, selectedSession == nil, selectedCall == nil { return ndPastDetail(st, id) }
        if ndHere, let id = nd.talks.open, selected == nil, selectedSession == nil, selectedCall == nil { return ndTalkDetail(st, id) }
        let x = anySession(st, selectedSession)
        // The calls it shows (a chat's waiting ones at its foot, a work's) are its ids too: one being answered is drawn so.
        let ids = [selected, selectedCall, selectedSession, selectedProof, x?.key].compactMap { $0 } + allCalls.compactMap { $0["id"] as? String }
        // What the panel draws, listed by the Desk or not: the work picked (one accepted on an earlier day, a worker's,
        // the Desk no longer lists it) and the work of the session shown (its tag, its Details side).
        let sigObj: [String: Any] = ["sel": selected ?? "", "pf": selectedProof ?? "", "call": selectedCall ?? "", "ss": selectedSession ?? "", "tab": panelTab == .chat,
                                     "x": x?.raw ?? NSNull(), "gone": heldGoneSince != nil, "ended": selectedSession.map { sessionEnded(st, $0) } ?? false, "c": allCalls, "w": allWs.map(\.raw), "ctx": partCtx(ids, skip: DeskView.panelSkips), "chat": chat?.key ?? "",
                                     "sw": st.work(selected)?.raw ?? NSNull(), "xw": x?.work.flatMap { st.work($0) }?.raw ?? NSNull(),
                                     "aside": ndHere && ndAsksFolded(st), "out": proofOutput.keys.sorted(), "rst": selectedCall == DeskView.restartKey ? st.raw["restart"] ?? NSNull() : NSNull()]
        // A chat's panel by its session (kept, hidden, while its chat is kept), else the one panel.
        let key = panelTab == .chat && x != nil && x?.program == false && selected == nil && selectedProof == nil ? "detail:chat:\(x?.key ?? "")" : "detail:"
        let old = parts[key]?.view
        var none = false
        defer { if let o = old, o !== parts[key]?.view, o !== detail { o.removeFromSuperview() } }
        let v = part(key, DeskView.sigOf(sigObj)) {
            drawingPanel = true
            defer { drawingPanel = false }
            if let d = detailView(st, calls) { return d }
            none = true
            return NSView()
        }
        return none ? nil : v as? Box
    }

    /// What the panel beside the list draws its words from, whether the Desk lists it or not: the work picked, the
    /// session picked as drawn (the Desk's row, else its project page's, else the one held) and that session's work.
    private func panelSubject(_ st: HubState) -> [Any] {
        let x = anySession(st, selectedSession)
        return [st.work(selected)?.raw ?? NSNull(), x?.raw ?? NSNull(), x?.work.flatMap { st.work($0) }?.raw ?? NSNull()]
    }

    /// The Desk's state the panel never draws: a call folded or opened again among the seen ones is the column's (its
    /// chevron is drawn there only, a session's chat keeps its waiting card full), so a fold never builds the panel and
    /// its chat again (0.1.126: "manually collapsing a card takes about 3 seconds").
    static let panelSkips: Set<String> = ["seenOpened", "seenOpenMac"]
    /// While the panel is built (its cards draw no seen chevron).
    var drawingPanel = false

    /// A kept chat's panel: kept (hidden) while its chat is kept.
    private func keptPanel(_ key: String) -> Bool {
        key.hasPrefix("detail:chat:") && chatsKept.contains { "detail:chat:\($0.key)" == key }
    }

    private func detailView(_ st: HubState, _ calls: [[String: Any]]) -> Box? {
        let close = RButton(t("desk.closeDetail"), .icon, small: true, icon: "close") { [weak self] in self?.select(work: nil) }
        buttons["detailClose"] = close
        var items: [NSView?] = []
        var body: DeskCallsScroll?
        if let w = st.work(selected), let k = selectedProof, w.checks.contains(where: { $0["key"] as? String == k }) {
            return proofDetail(st, w, k, close: close)
        } else if let w = st.work(selected), DeskView.newDesk {
            return ndWorkDetail(st, w)
        } else if let w = st.work(selected) {
            detailW = 440
            // Nobody started it (DeskUnstarted.swift): how it was made and when, never "started".
            var head: [NSView?] = [DeskView.unstarted(w) ? DK.small(madeWords(w), "tx3", 12) : w.startedAt.map { DK.small(t("desk.started", ["time": When.clock($0)]), "tx3", 12) }, spring()]
            if let m = w.modelShort { head.append(hstack([DK.dot(w.working ? "work" : "tx3"), fixedLabel(m, Fonts.pt(12.5), "tx3")], spacing: 6)) }
            head.append(close)
            items.append(hstack(head, spacing: 6))
            items.append(DK.panelTitle(w.projectName, w.title))
            // Its worker's chat here, as a session's panel has it (DeskWorkChat.swift): Chat / Details, Details lit.
            if let k = workChatKey(st, w) { items.append(workTabsRow(w, chat: k)) }
            if let wo = w.waitsOn { items.append(hstack([DK.waitsChip(wo.title), spring()], spacing: 0)) }
            if let o = w.outcome, o != w.title { items.append(DK.text(o, 13, "tx2")) }
            items.append(DK.caps(t("desk.intentDoneWhen")))
            let checks = w.checks
            if checks.isEmpty { items.append(DK.text(t("desk.noChecks"), 12.5, "tx3")) }
            // Each check its proof as a tile (DeskProofs.swift); a press opens it large, with Proven by me and Not right.
            if !checks.isEmpty { items.append(proofTiles(w, columns: 3)) }
            if !w.limits.isEmpty {
                items.append(DK.caps(t("desk.limits")))
                for l in w.limits { items.append(DK.text(l, 12.5, "tx2")) }
            }
            let myCalls = calls.filter { $0["workId"] as? String == w.id }
            if !DeskView.newDesk, !myCalls.isEmpty || w.gate != nil {
                items.append(DK.caps(t(myCalls.count + (w.gate != nil ? 1 : 0) == 1 ? "desk.yourCall" : "desk.yourCallsCaps"), "you"))
                for cp in myCalls { items.append(DK.text((cp["words"] as? [String: Any])?["head"] as? String ?? cp["title"] as? String ?? "", 13.5, "tx", .semibold)) }
                // A gate its worker passed in the file: answered here too, where Open the plan lands (2026-12-09).
                if DeskView.fileOnly(w) != nil { items += gateDecideItems(w, key: "gatepanel:\(w.id)") }
                else if let g = w.gate { items.append(DK.text(g["question"] as? String ?? "", 13.5, "tx", .semibold)) }
            }
            // What the worker says: its own Proof lines and nothing else. What the hub records about the work (its
            // line, where it runs, what its Accept merged, a Roll back, its checker) goes under Now, after it.
            let proofs = checks.flatMap { c in (c["proofs"] as? [[String: Any]] ?? []).map { $0["text"] as? String ?? "" } }
            if !proofs.isEmpty {
                items.append(DK.caps(t("desk.proofCaps")))
                for p in proofs { items.append(DK.text(p, 12, "tx2")) }
            }
            items.append(DK.caps(t("desk.now")))
            items.append(DK.text(w.line, 12.5, "tx2"))
            // Its own worktree (DeskWorktree.swift): where it runs, what its Accept merged, a refusal; else as before.
            if w.ownWorktree != nil { items += worktreeLines(w) }
            else if let b = w.worktreeBranch { items.append(DK.small(t("desk.worktree", ["branch": b]), "tx3", 12)) }
            // Its checker (docs/CHECKER.md step 3): running, its line and budget bar; ended, what it spent.
            if let line = checkerLine(w) { items.append(line) }
            else if let ck = w.checker, ["done", "over", "stopped", "failed"].contains(ck["state"] as? String ?? "") {
                items.append(DK.small(t("desk.checkerLastRun", ["min": "\((ck["minutes"] as? NSNumber)?.intValue ?? 0)", "tokens": DeskView.tok(ck["tokens"]), "model": ck["modelName"] as? String ?? ""]) + ((ck["reason"] as? String).map { ": \($0)" } ?? ""), "tx3", 12))
            }
            items.append(DK.filler())
            // Roll back or Remove its worktree, said in words before it runs.
            if let c = confirmBox(w) { items.append(c) }
            var foot: [NSView?] = []
            if DeskView.unstarted(w) {
                foot.append(startButton(w))
            } else if w.state == "accepted" {
                foot.append(DK.small(t(w.autoDone ? "desk.doneAt" : "desk.acceptedAt", ["time": When.clock(w.acceptedAt)]), "ok", 12.5, .semibold))
                foot.append(undoButton(w))
            } else {
                foot.append(acceptButton(w))
                if let rm = removeButton(w) { foot.append(rm) }
            }
            // Check now: with the checker on, a separate session proves its checks at its last commit.
            if st.checkerOn, w.state != "accepted", !w.checking, !DeskView.unstarted(w) {
                let now = DK.button(t("desk.checkNow"), .normal, big: false) { [weak self] in self?.checkNow(w) }
                now.toolTip = t("desk.checkNowTip")
                now.isEnabled = !busy.contains("check:\(w.id)")
                buttons["checkNow:\(w.id)"] = now
                foot.append(now)
            }
            foot += DeskView.newDesk ? [spring()] : [spring(), fixedLabel(t(w.sessions.count == 1 ? "desk.traceOne" : "desk.traceN", ["n": "\(w.sessions.count)"]), Fonts.pt(12), "tx3")]
            items.append(hstack(foot, spacing: 8))
        } else if let x = anySession(st, selectedSession) {
            if panelTab == .chat, !x.program { return chatDetail(st, x, close: close) }
            if x.group == "back", x.reply != nil { return replyDetail(st, x, close: close) }
            return sessionDetail(st, x, close: close)
        } else if selectedCall == DeskView.restartKey, let c = DeskView.restartState(st) {
            // Review on the restart's call (DeskRestart.swift): its whole card, answerable here.
            detailW = 460
            let r = restartPanelItems(st, c, close: close)
            items.append(r.head)
            body = r.body
            items.append(r.body)
            items.append(DK.filler())
        } else if let id = selectedCall, let cp = calls.first(where: { $0["id"] as? String == id }) {
            // Its project the panel's headline, as on its card; the question under it.
            items.append(hstack([yields(label(projectName(st, cp["projectId"] as? String) ?? (cp["paneName"] as? String) ?? t("desk.noProject"), Fonts.pt(19, .bold), "tx")), spring(), close], spacing: 6))
            // The call whole, answerable here: what it asks, its answers, its box (never only its question again), in a
            // scroll of its own when it is taller than the panel leaves it (a pick of four pictures under a long
            // question), never squeezed (DeskCallsScroll).
            body = DeskCallsScroll(callBody(st, cp).compactMap { $0 } + [DK.text(t("desk.callNoWork"), 13, "tx2")], spacing: 9, key: "call:\(id)")
            items.append(body)
            items.append(DK.filler())
            if let pid = cp["projectId"] as? String, let sf = cp["surfaceId"] as? String {
                let open = DK.button(t("desk.openSession"), .normal, big: false) { [weak self] in self?.host?.openSession("\(pid)/\(sf)") }
                buttons["openSession"] = open
                items.append(hstack([open, spring()], spacing: 0))
            }
        } else { return nil }
        let b = DK.card(items, spacing: DeskView.newDesk ? 12 : 9, fill: "sheet", ring: DeskView.newDesk ? "sheet-ring" : "tx3", radius: DeskView.newDesk ? 14 : 16, pad: DeskView.newDesk ? 16 : 18)
        body?.cap(in: b, share: 0.85)
        if DeskView.newDesk { b.setAccessibilityLabel(t("desk.detailA11y")); return b }
        b.layer?.masksToBounds = false
        b.layer?.shadowColor = NSColor.black.cgColor
        b.layer?.shadowOpacity = 0.45
        b.layer?.shadowRadius = 24
        b.setAccessibilityLabel(t("desk.detailA11y"))
        return b
    }

    /// A live session of no piece of work in detail: what it is, what it does now, why it cannot be accepted,
    /// a done-when to give it (Give it a done-when asks the session to draft one; the person edits it and sets it),
    /// its context, Open its session. While a done-when is written the panel is wider, and its middle scrolls.
    private func sessionDetail(_ st: HubState, _ x: HubDeskSession, close: RButton) -> Box {
        if x.group == "moving" { return workingDetail(st, x, close: close) }
        var items: [NSView?] = []
        let busy = x.group == "moving"
        var head: [NSView?] = [DK.dashTag(t("desk.sessionTag")), spring()]
        if let m = x.modelName ?? x.modelShort { head.append(hstack([DK.dot(busy ? "work" : "tx3"), DK.small(m, "tx3", 12.5)], spacing: 6)) }
        head.append(close)
        let top = hstack(head, spacing: 6)
        items.append(DK.panelTitle(x.projectName, x.title, machine: x.machine, kind: x.machineKind, away: x.away))
        if !x.program { items.append(tabsRow(x, context: false)) }
        // What it is, the dashed "session" tag says (2026-11-27); where it came from, when a hand-off started it.
        if let o = originWords(x) { items.append(DK.text(o, 13, "tx2")) }
        items.append(DK.caps(t("desk.now")))
        // Its words, as a sentence, then how long.
        func sentence(_ s: String) -> String { let v = s.trimmingCharacters(in: .whitespaces); return v.isEmpty || ".!?:".contains(v.last!) ? v : v + "." }
        var now: String
        switch x.group {
        case "moving": now = sentence(x.now) + (x.since != nil ? " " + t("desk.workingFor", ["time": DK.longAgo(x.since)]) : "")
        case "calls": now = sentence(x.question ?? x.waitsWith ?? x.now) + (x.since != nil ? " " + t("desk.askedAgo", ["ago": DK.ago(x.since)]) : "")
        case "back": now = sentence(x.recap ?? x.now) + (x.since != nil ? " " + t("desk.finishedAgo", ["ago": DK.ago(x.since)]) : "")
        case "wait": now = sentence(x.waitingOn.map { t("desk.waitingOnWhat", ["what": $0]) } ?? t("desk.waitingOnOthers"))
        default: now = sentence(x.now) + (x.since != nil ? " " + t("desk.idleForLong", ["time": DK.longAgo(x.since)]) : "")
        }
        now = now.trimmingCharacters(in: .whitespaces)
        items.append(DK.text(now, 13, "tx"))
        // Its draft (the person's half-typed reply), then what the person says to it: typed into its session.
        if let dr = x.draft { items.append(draftLine(x, dr, key: "draftd:\(x.key)")) }
        for v in answerItems(x, key: "say:\(x.key)", placeholder: x.group == "calls" && (!x.options.isEmpty || x.ask == "question") ? nil : t("desk.sayToSession")) { items.append(v) }
        items.append(DK.caps(t("desk.doneWhen")))
        items.append(DK.text(t("desk.sessionNoDoneWhen"), 12.5, "tx3"))
        let writing = doneWhenMode(x) != .none
        items.append(doneWhenSection(x))
        if let pct = x.contextPct {
            items.append(DK.caps(t("desk.contextCaps")))
            let words = x.contextLine.map { t("desk.contextLine", ["pct": "\(pct)", "line": "\($0)"]) } ?? t("desk.contextOnly", ["pct": "\(pct)"])
            items.append(hstack([DK.Meter(CGFloat(pct), "tx2", width: 140), DK.small(words, "tx2"), spring()], spacing: 8))
        }
        if writing { detailW = 560 }
        let open = DK.button(t("desk.openSession"), .normal, big: false) { [weak self] in self?.log.append("open session \(x.key)"); self?.host?.openSession(x.key) }
        buttons["openSession"] = open
        let foot = hstack([open, spring(), DK.small(t("desk.traceOne"), "tx3")], spacing: 8)
        return detailCard(top, items, foot: foot, scroll: writing, a11y: t("desk.sessionDetailA11y"), pad: 20)
    }

    /// "It took over from <topic> 2 days ago.", for a session a hand-off started; nil otherwise.
    private func originWords(_ x: HubDeskSession) -> String? {
        guard let o = x.origin, let topic = o.topic, !topic.isEmpty else { return nil }
        return t("desk.sessionOrigin", ["topic": topic, "ago": o.at.map { "\(DK.longAgo($0)) ago" } ?? ""]).replacingOccurrences(of: " .", with: ".")
    }

    /// A working session in detail (the desk6 picture A), so the person can work from it: You asked (their own last
    /// message, quoted, and the card they answered after), Now (what it does, for how long, the command it runs),
    /// Made so far (its commits, picks and decisions since they asked), Needs you next (what it said they do next),
    /// the field to say something to it (read after the step it is on) with Stop it now when the hub can press Esc in
    /// its pane, its done-when as for any session, and its context. A section with nothing in it is not shown.
    private func workingDetail(_ st: HubState, _ x: HubDeskSession, close: RButton) -> Box {
        // A worker on cards is its piece of work's session: its tag, as its chat has it; any other, "session" dashed.
        var head: [NSView?] = [(x.inWork ? x.work.flatMap { st.work($0) }.map { DK.tag($0.title) } : nil) ?? DK.dashTag(t("desk.sessionTag")), spring()]
        if let m = x.modelName ?? x.modelShort { head.append(hstack([DK.live(7), DK.small(m, "tx3", 12.5)], spacing: 5)) }
        head.append(close)
        let writing = doneWhenMode(x) != .none
        detailW = writing ? 560 : 440
        func section(_ caps: String, _ color: String, right: NSView?, _ body: [NSView?]) -> NSView {
            vstack([hstack([DK.caps(caps, color), spring(), right], spacing: 6)] + body, spacing: 7)
        }
        var items: [NSView?] = [DK.panelTitle(x.projectName, x.title, machine: x.machine, kind: x.machineKind, away: x.away), tabsRow(x, context: false)]
        if let o = originWords(x) { items.append(DK.text(o, 12.5, "tx3")) }
        // You asked: the person's own words, quoted, and the card they answered after.
        if let a = x.asked {
            var body: [NSView?] = a.text.isEmpty ? [] : [DK.text("\u{201C}\(a.text)\u{201D}", 14, "tx", .semibold)]
            if a.pictures > 0 {
                let w = t("desk.askedPictures" + (a.text.isEmpty ? "Only" : "With") + (a.pictures == 1 ? "One" : ""), ["n": String(a.pictures)])
                body.append(DK.text(w, a.text.isEmpty ? 14 : 12.5, a.text.isEmpty ? "tx" : "tx2", a.text.isEmpty ? .semibold : .regular))
            }
            if let th = a.then.flatMap(thenWords) { body.append(DK.text(th, 12.5, "tx2")) }
            items.append(section(t("desk.youAsked"), "you", right: a.at.map { DK.small(When.clock($0), "tx3", 11.5) }, body))
        }
        // Now: what it does, for how long, and the command it runs under it.
        let at = x.nowAt ?? x.since
        var nowBody: [NSView?] = [hstack([DK.live(8), x.nowBg.map { bgLine($0, x, size: 15, weight: .semibold, place: "panel:") } ?? DK.text(nowWords(x), 15, x.now.isEmpty ? "tx2" : "tx", .semibold)], spacing: 8)]
        if let list = bgList(x, place: "panel:") { nowBody.append(list) }
        if let tool = x.nowTool { nowBody.append(hstack([Icon("shell", "tx3", size: 11), DK.text(tool, 12, "tx2")], spacing: 6)) }
        items.append(section(t("desk.now"), "work", right: at.map { DK.small(t("desk.forTime", ["time": DK.longAgo($0)]), "tx3", 11.5) }, nowBody))
        // Made so far: since the person asked.
        if !x.made.isEmpty {
            var rows: [NSView?] = x.made.map { madeRow($0) }
            let shown = x.made.filter { $0.kind == "commit" }.count
            if x.commits > shown {
                let n = x.commits - shown
                rows.insert(DK.small(t(n == 1 ? "desk.earlierCommit" : "desk.earlierCommits", ["n": "\(n)"]), "tx3", 12), at: 0)
            }
            items.append(section(t("desk.madeSoFar"), "tx2", right: DK.small(t("desk.sinceYouAsked"), "tx3", 11.5), rows))
        }
        // Needs you next: only what the session said with `ravenry next`.
        if let n = x.next {
            let box = boxed(hstack([Icon("ring-you", "you", size: 13), DK.text(n, 13, "tx")], spacing: 8), fill: "you-t", radius: 10, insets: NSEdgeInsets(top: 9, left: 11, bottom: 9, right: 11))
            box.setAccessibilityElement(true)
            box.setAccessibilityLabel("\(t("desk.needsYouNext")): \(n)")
            items.append(section(t("desk.needsYouNext"), "you", right: nil, [box]))
        }
        // What the person says to it, typed into it; it reads it after the step it is on. Stop it now: Esc in its pane.
        let key = "say:\(x.key)"
        let isBusy = busy.contains(key) || busy.contains("stop:\(x.key)")
        var under: [NSView?] = [DK.small(isBusy ? t("desk.sending") : t("desk.readsAfterStep"), "tx3", 12), x.machine.map { DK.small(t("desk.picturesGoTo", ["machine": $0]), "tx3", 12) }, spring()]
        if x.canStop {
            let stop = RButton(t("desk.stopNow"), .link) { [weak self] in self?.stopSession(x) }.sizedText(12.5)
            stop.toolTip = t("desk.stopNowTip")
            stop.isEnabled = !isBusy
            buttons["stop:\(x.key)"] = stop
            under.append(hstack([Icon("close", "work", size: 10), stop], spacing: 4))
        }
        // A worker on cards mid-turn (the steer picture A): its line over the box, Steer, Stop beside it.
        items.append(steerBox(x) ?? vstack([attachRow(x, box: sayBox(key, t("desk.sayToSession"), arrow: false) { [weak self] s in self?.sayTo(x, key: key, s) }),
                                             hstack(under, spacing: 8)], spacing: 10))
        // Its done-when, as for any session.
        items.append(DK.caps(t("desk.doneWhen")))
        items.append(DK.text(t("desk.sessionNoDoneWhen"), 12.5, "tx3"))
        items.append(doneWhenSection(x))
        var foot: NSView?
        if let pct = x.contextPct {
            let words = x.contextLine.map { t("desk.contextFoot", ["pct": "\(pct)", "line": "\($0)"]) } ?? t("desk.contextFootOnly", ["pct": "\(pct)"])
            foot = hstack([DK.Meter(CGFloat(pct), "tx2", width: 120), DK.small(words, "tx2"), spring()], spacing: 8)
        }
        return detailCard(hstack(head, spacing: 6), items, foot: foot, scroll: true, a11y: t("desk.sessionDetailA11y"), pad: 20)
    }

    /// A session's panel on Chat (DESK-010, the desk8 picture 1): its head, title and Now line (what it does, for how
    /// long), the Chat / Working switch with its context, then its chat (DeskChat.swift) taking the room, and at the foot
    /// the field to say something to it, Stop it now while it works. As wide as while a done-when is written.
    private func chatDetail(_ st: HubState, _ x: HubDeskSession, close: RButton) -> Box {
        detailW = 560
        let working = x.group == "moving"
        var head: [NSView?] = [x.work.flatMap { st.work($0) }.map { DK.tag($0.title) } ?? DK.dashTag(t("desk.sessionTag")), spring()]
        if let m = x.modelName ?? x.modelShort { head.append(hstack([working ? DK.live(7) : DK.dot("tx3"), DK.small(m, "tx3", 12.5)], spacing: 5)) }
        head.append(sessionMenuButton(st, x))
        head.append(close)
        // Its Now line: what it does and for how long; else where it is (back to you, asking, waiting, idle).
        var nowLine: [NSView?]
        switch x.group {
        case _ where x.away != nil:
            // Its machine away (F4): the state is under its title (panelTitle), what it last did at the chat's end.
            nowLine = []
        case _ where sessionEnded(st, x.key):
            nowLine = [Icon("close", "tx3", size: 11), yields(label(t("desk.sessionEnded"), Fonts.pt(12.5), "tx2"))]
        case "moving":
            // Its Now line never says its title again (the sweep's notes, 2026-12-01: the head repeated it).
            let words = nowWords(x).trimmingCharacters(in: .whitespaces).lowercased() == x.title.trimmingCharacters(in: .whitespaces).lowercased() ? t("desk.nowWorking") : nowWords(x)
            nowLine = [Icon("run", "work", size: 11), x.nowBg.map { bgLine($0, x, place: "chat:") } ?? yields(label(words, Fonts.pt(13, .medium), x.now.isEmpty ? "tx2" : "tx"))]
            if let at = x.nowAt ?? x.since { nowLine.append(DK.small(t("desk.forTime", ["time": DK.longAgo(at)]), "tx3", 12)) }
        case "back":
            nowLine = [fixedLabel(t("desk.backToYou"), Fonts.pt(12.5, .semibold), "you"), yields(label(t("desk.finishedTurn", ["ago": DK.ago(x.since)]), Fonts.pt(12.5), "tx2"))]
        case "calls":
            // What it asks is in its card below: said once, there (the sweep's notes, 2026-12-01).
            nowLine = [Icon("ring-you", "you", size: 11), yields(label(t("desk.asksBelow", ["ago": DK.ago(x.since)]), Fonts.pt(12.5), "tx2"))]
        default:
            nowLine = [yields(label(nowSentence(x), Fonts.pt(12.5), "tx2"))]
        }
        let c: DeskChat
        if let have = chat, have.key == x.key { c = have } else { attachChat(x.key, lastReply: false); c = chat! }
        let w = DeskView.chatWidth(columns(bounds.width).dw)
        if c.width != w { c.width = w; c.render(force: true) }
        // Its machine away (docs/REMOTE.md, F4, the asleep picture A): the chat ends with that state, Wait and Try again
        // now there; what he says waits for it.
        c.onAway = { [weak self] act in self?.awayAct(x, act) }
        c.setAway(x.away, working: working, busy: busy.contains("away:\(x.key)"))
        let key = "say:\(x.key)"
        let isBusy = busy.contains(key) || busy.contains("stop:\(x.key)")
        var under: [NSView?] = [x.away == nil ? DK.small(isBusy ? t("desk.sending") : t(working ? "desk.readsAfterStep" : "desk.returnSends"), "tx3", 12) : nil,
                                // On another machine: what he adds goes there (docs/REMOTE.md, the files picture A); while it is
                                // away, his words wait here.
                                x.machine.map { DK.small(t(x.away != nil ? "desk.awayBoxUnder" : "desk.picturesGoTo", ["machine": $0]), "tx3", 12) }, spring()]
        // Stop it now: Esc in its pane, never while its machine is away (nothing reaches it).
        if working, x.canStop, x.away == nil {
            let stop = RButton(t("desk.stopNow"), .link) { [weak self] in self?.stopSession(x) }.sizedText(12.5)
            stop.toolTip = t("desk.stopNowTip")
            stop.isEnabled = !isBusy
            buttons["stop:\(x.key)"] = stop
            under.append(hstack([Icon("close", "work", size: 10), stop], spacing: 4))
        }
        // The Desk's card box (DeskSayBox, no ring on focus), Return sends (2026-12-01: "the padding seems off").
        // Pictures and files go with the words (Attach.swift, the attach picture A): the photo button at its left.
        let say = attachRow(x, box: sayBox(key, x.away.map { t("desk.awayBox", ["machine": $0.machine]) } ?? t("desk.sayToSession"), arrow: false) { [weak self] s in self?.sayTo(x, key: key, s) })
        // A worker on cards mid-turn (the steer picture A): its line, the box with Steer, and Stop, in place of the field.
        let steering = steerBox(x)
        let sep = Box(fill: "sep"); sep.translatesAutoresizingMaskIntoConstraints = false; sep.heightAnchor.constraint(equalToConstant: 1).isActive = true
        let sep2 = Box(fill: "sep"); sep2.translatesAutoresizingMaskIntoConstraints = false; sep2.heightAnchor.constraint(equalToConstant: 1).isActive = true
        // Its calls still waiting for the person, at the chat's foot under its last reply, as the Desk draws them and
        // answered there; once answered the chat has them as "You · on a card" (2026-11-30: "choice cards don't
        // appear inside chat, need to leave chat and find the card").
        // In a scroll of their own, as tall as they are up to 60% of the panel, never squeezed into what the panel leaves
        // (2026-12-07: a pick of three pictures and a long ask, cut at a fixed height, the words box over their answers).
        // On the new Desk, folded to a line while one at the right is open (never two at once).
        let folded = DeskView.newDesk && ndAsksFolded(st)
        let waiting = folded ? [] : chatCalls(st, x)
        let calls: DeskCallsScroll? = waiting.isEmpty ? nil : DeskCallsScroll(waiting, spacing: 10, key: x.key)
        let ndParts = DeskView.newDesk ? ndChatParts(st, x, c, calls: folded ? ndAsksLine() : calls, asks: folded || calls != nil, steering: steering, busy: isBusy) : nil
        let above: [NSView?] = ndParts?.above ?? [hstack(head, spacing: 6), DK.panelTitle(x.projectName, x.title, machine: x.machine, kind: x.machineKind, away: x.away), nowLine.isEmpty ? nil : hstack(nowLine, spacing: 7), working && x.away == nil ? bgList(x, place: "chat:") : nil, tabsRow(x, context: true), sep]
        let below: [NSView?] = ndParts?.below ?? [calls, sep2, steering ?? vstack([say, hstack(under, spacing: 8)], spacing: 10)]
        // The panel shown holds its chat already: its rows around the chat built again in place, the chat never taken out
        // and laid out again (2026-12-12, "Ravenry is getting very slow": its Now line changing while it works built the
        // panel again, its long chat moved into the new one, 190 ms each time).
        if let m = makingPart, !m.beside, let card = parts[m.key]?.view as? Box, let s = c.view.superview as? NSStackView, s.superview === card {
            for v in s.arrangedSubviews where v !== c.view { s.removeArrangedSubview(v); v.removeFromSuperview() }
            let put = { (v: NSView, at: Int) in
                s.insertArrangedSubview(v, at: at)
                if !(v is RButton) { v.translatesAutoresizingMaskIntoConstraints = false; v.widthAnchor.constraint(equalTo: s.widthAnchor, constant: -(s.edgeInsets.left + s.edgeInsets.right)).isActive = true }
            }
            for (i, v) in above.compactMap({ $0 }).enumerated() { put(v, i) }
            for v in below.compactMap({ $0 }) { put(v, s.arrangedSubviews.count) }
            calls?.cap(in: card)
            c.title = x.title
            return card
        }
        c.view.removeFromSuperview()
        let b = DeskView.newDesk ? DK.card(above + [c.view] + below, spacing: 12, fill: "sheet", ring: "sheet-ring", radius: 14, pad: 16) : DK.card(above + [c.view] + below, spacing: 10, fill: "sheet", ring: "tx3", radius: 16, pad: 18)
        calls?.cap(in: b)
        if DeskView.newDesk { b.setAccessibilityLabel(x.title); c.title = x.title; return b }
        b.layer?.masksToBounds = false
        b.layer?.shadowColor = NSColor.black.cgColor
        b.layer?.shadowOpacity = 0.45
        b.layer?.shadowRadius = 24
        b.setAccessibilityLabel(t("desk.sessionDetailA11y"))
        c.title = x.title
        return b
    }

    /// A session's calls still waiting for the person, the oldest first: its checkpoints (a pick, an ask, an approve, a
    /// secret, a worker's own question or request), its piece of work's plan gate, its own question in its chat or tab.
    func chatCalls(_ st: HubState, _ x: HubDeskSession) -> [NSView] {
        var list: [(at: Date?, view: NSView)] = []
        for cp in DeskView.openCalls(st) where cp["projectId"] as? String == x.project && cp["surfaceId"] as? String == x.surfaceId {
            list.append((When.date(cp["created_at"] as? String), callCard(st, cp)))
        }
        for w in st.works where w.gate != nil && w.project == x.project && w.liveSessions.contains(where: { $0["surfaceId"] as? String == x.surfaceId }) {
            list.append((When.date(((w.raw["plan"] as? [String: Any])?["lastAt"] as? String) ?? w.startedAt), gateCard(w, compact: true)))
        }
        if x.group == "calls" { list.append((When.date(x.since), chatCard(st, x, inChat: true))) }
        return list.sorted { ($0.at ?? .distantPast) < ($1.at ?? .distantPast) }.map(\.view)
    }

    /// Where a session is, in a sentence and how long (its panel's Now): what it asks, waits on, or when it was last at work.
    func nowSentence(_ x: HubDeskSession) -> String {
        func sentence(_ s: String) -> String { let v = s.trimmingCharacters(in: .whitespaces); return v.isEmpty || ".!?:".contains(v.last!) ? v : v + "." }
        switch x.group {
        case "calls": return (sentence(x.question ?? x.waitsWith ?? x.now) + (x.since != nil ? " " + t("desk.askedAgo", ["ago": DK.ago(x.since)]) : "")).trimmingCharacters(in: .whitespaces)
        case "wait": return sentence(x.waitingOn.map { t("desk.waitingOnWhat", ["what": $0]) } ?? t("desk.waitingOnOthers"))
        default: return (sentence(x.now) + (x.since != nil ? " " + t("desk.idleForLong", ["time": DK.longAgo(x.since)]) : "")).trimmingCharacters(in: .whitespaces)
        }
    }

    /// The Chat / Working switch under a session's title (Working while it works; else its last reply or its details),
    /// with its context beside it on Chat.
    private func tabsRow(_ x: HubDeskSession, context: Bool) -> NSView {
        // A worker inside its piece of work (DeskWorkChat.swift): Details is its piece of work's panel.
        let wk = current.flatMap { detailsWork($0, x) }
        let other = t(wk != nil ? "desk.chatTabDetails" : x.group == "moving" ? "desk.chatTabWorking" : x.group == "back" && x.reply != nil ? "desk.chatTabReply" : "desk.chatTabDetails")
        var items: [NSView?] = [seg(t("desk.chatTab"), on: panelTab == .chat, key: "tabChat") { [weak self] in self?.showTab(.chat) },
                                seg(other, on: panelTab != .chat, key: "tabOther") { [weak self] in if let w = wk { self?.tabChosen = .other; self?.select(work: w.id) } else { self?.showTab(.other) } }]
        if context, let pct = x.contextPct {
            let words = x.contextLine.map { t("desk.contextFoot", ["pct": "\(pct)", "line": "\($0)"]) } ?? t("desk.contextFootOnly", ["pct": "\(pct)"])
            items += [DK.Meter(CGFloat(pct), "tx2", width: 90), yields(label(words, Fonts.pt(12), "tx2"))]
        }
        items.append(spring())
        let h = hstack(items, spacing: 6)
        if items.count > 3 { h.setCustomSpacing(20, after: h.arrangedSubviews[1]); h.setCustomSpacing(8, after: h.arrangedSubviews[2]) }
        return h
    }

    /// One side of the switch: lit while shown.
    func seg(_ s: String, on: Bool, key: String, _ run: @escaping () -> Void) -> NSView {
        let b = boxed(DK.small(s, on ? "tx" : "tx2", 12.5, on ? .semibold : .regular), fill: on ? "card2" : nil, ring: on ? "sep" : nil, radius: 6, insets: NSEdgeInsets(top: 3, left: 10, bottom: 3, right: 10))
        b.setContentHuggingPriority(.required, for: .horizontal)
        let p = pressable(b, key: key, run)
        p.setContentHuggingPriority(.required, for: .horizontal)
        p.setAccessibilityRole(.radioButton)
        p.setAccessibilityLabel(s)
        p.setAccessibilityValue(on)
        return p
    }

    /// The card the person answered after their message, in words: "Then you picked A on its card, at 20:06: <note>".
    private func thenWords(_ th: DeskAsked.Then) -> String? {
        let time = When.clock(th.at)
        switch th.kind {
        case "pick" where !th.declined:
            // Answered in words instead of a picture: the hub's then card carries them as its answer, said as an ask's are.
            if (th.label ?? "").isEmpty, let said = th.answer, !said.isEmpty { return t("desk.thenAnswered", ["time": time, "answer": said]) }
            guard let l = th.label, !l.isEmpty else { return nil }
            return th.note.map { t("desk.thenPickedNote", ["label": l, "time": time, "note": $0]) } ?? t("desk.thenPicked", ["label": l, "time": time])
        case "ask" where !th.declined:
            return th.answer.map { t("desk.thenAnswered", ["time": time, "answer": $0]) } ?? t("desk.thenAnsweredBare", ["time": time])
        case "approve" where !th.declined:
            return t("desk.thenApproved", ["time": time])
        default:
            return th.declined ? t("desk.thenDeclined", ["time": time]) : nil
        }
    }

    /// One thing made since the person asked: its mark, its words, its commit's hash, when.
    private func madeRow(_ m: DeskMade) -> NSView {
        let icon: String, words: String
        switch m.kind {
        case "commit": icon = "branch"; words = m.text
        case "pick": icon = "film"; words = t(m.n == 1 ? "desk.madePicture" : "desk.madePictures", ["n": "\(m.n)"])
        default: icon = "pin"; words = t("desk.madeDecision", ["quote": m.text])
        }
        let r = hstack([Icon(icon, "tx2", size: 12), yields(label(words, Fonts.pt(12.5), "tx")), spring(), m.hash.map { DK.small($0, "tx3", 11.5, .medium) }, DK.small(When.clock(m.at), "tx3", 11.5)], spacing: 9)
        r.setAccessibilityElement(true)
        r.setAccessibilityLabel([words, m.hash, When.clock(m.at)].compactMap { $0 }.joined(separator: ", "))
        return r
    }

    /// The detail's card: its head, its middle (scrolling when `scroll`, the done-when being written), its foot.
    func detailCard(_ head: NSView, _ middle: [NSView?], foot: NSView?, scroll: Bool, a11y: String, pad: CGFloat) -> Box {
        var items: [NSView?] = [head]
        var body: DeskCallsScroll?
        if scroll, DeskView.newDesk {
            // As tall as what it holds, and scrolling past the window's room: the card hugs it.
            let sc = DeskCallsScroll(middle.compactMap { $0 }, spacing: 12, key: "detail:\(a11y)")
            body = sc
            items += [sc, DK.filler()]
        } else if scroll {
            let sc = StackScroll(spacing: 12, insets: NSEdgeInsets(top: 0, left: 0, bottom: 4, right: 0))
            sc.translatesAutoresizingMaskIntoConstraints = false
            // Laid out once, in the window at the panel's width (laid out here first, apart, it was laid out twice).
            sc.set(middle.compactMap { $0 }, layout: false)
            sc.setContentHuggingPriority(.init(1), for: .vertical)
            sc.setContentCompressionResistancePriority(.init(1), for: .vertical)
            items.append(sc)
        } else {
            items += middle
            items.append(DK.filler())
        }
        if let f = foot { items.append(f) }
        let b = DK.card(items, spacing: 12, fill: "sheet", ring: DeskView.newDesk ? "sheet-ring" : "tx3", radius: DeskView.newDesk ? 14 : 16, pad: DeskView.newDesk ? 16 : pad)
        body?.cap(in: b, share: 0.8)
        if DeskView.newDesk { b.setAccessibilityLabel(a11y); return b }
        b.layer?.masksToBounds = false
        b.layer?.shadowColor = NSColor.black.cgColor
        b.layer?.shadowOpacity = 0.45
        b.layer?.shadowRadius = 24
        b.setAccessibilityLabel(a11y)
        return b
    }

    /// A session that handed back, in detail (the desk4 picture D): its title, "Back to you, finished its turn N ago, its
    /// last reply:", the whole reply as Markdown, scrolling; at its foot the field to say what's next (Return sends it to
    /// the session), Open its chat, Give it a done-when (one line: a press asks the session to draft it) and its context.
    /// While the done-when is written (the desk5 picture A) the reply makes room: one line says it is on its card,
    /// and Read it all brings it back.
    private func replyDetail(_ st: HubState, _ x: HubDeskSession, close: RButton) -> Box {
        var head: [NSView?] = [x.work.flatMap { st.work($0) }.map { DK.tag($0.title) } ?? DK.dashTag(t("desk.sessionTag")), spring()]
        if let m = x.modelName ?? x.modelShort { head.append(hstack([DK.dot("tx3"), DK.small(m, "tx3", 12.5)], spacing: 6)) }
        head.append(close)
        let key = "say:\(x.key)"
        let isBusy = busy.contains(key)
        let chat = quietChat(x)
        buttons["openSession"] = chat.button
        let writing = doneWhenMode(x) != .none && !replyShown.contains(x.key)
        detailW = writing ? 560 : 440
        var items: [NSView?] = [DK.panelTitle(x.projectName, x.title, machine: x.machine, kind: x.machineKind, away: x.away), tabsRow(x, context: false)]
        if writing {
            let more = RButton(t("desk.readItAll"), .link) { [weak self] in
                guard let self else { return }
                self.replyShown.insert(x.key); self.log.append("reply shown \(x.key)"); self.signature = ""; self.update(self.current)
            }.sizedText(12.5)
            buttons["replyShow:\(x.key)"] = more
            items.append(hstack([fixedLabel(t("desk.backToYou"), Fonts.pt(12.5, .semibold), "you"), yields(label(t("desk.replyOnCard", ["ago": DK.ago(x.since)]), Fonts.pt(12.5), "tx2")), spring(), more], spacing: 6))
            items.append(sayBox(key, t("desk.sayWhatsNext"), arrow: false) { [weak self] s in if self?.sayTooLong(key, s) == false { self?.reply(x, ["text": s], said: s, key: key) } })
            if isBusy { items.append(DK.small(t("desk.sending"), "tx3", 12)) }
        } else {
            let well = DeskWell(DocView(x.reply ?? "", dir: NSHomeDirectory(), canTick: false, size: 13, outline: false), note: x.replyCut ? t("desk.replyCutNote") : nil)
            detailReply = well
            items += [hstack([fixedLabel(t("desk.backToYou"), Fonts.pt(12.5, .semibold), "you"), yields(label(t("desk.finishedTurnReply", ["ago": DK.ago(x.since)]), Fonts.pt(12.5), "tx2")), spring()], spacing: 6),
                      well,
                      sayBox(key, t("desk.sayWhatsNext"), arrow: false) { [weak self] s in if self?.sayTooLong(key, s) == false { self?.reply(x, ["text": s], said: s, key: key) } },
                      hstack([DK.small(isBusy ? t("desk.sending") : t("desk.returnSends"), "tx3", 12), spring(), chat.view], spacing: 8)]
        }
        items.append(doneWhenSection(x))
        var foot: NSView?
        if let pct = x.contextPct {
            let words = x.contextLine.map { t("desk.contextFoot", ["pct": "\(pct)", "line": "\($0)"]) } ?? t("desk.contextFootOnly", ["pct": "\(pct)"])
            foot = hstack([DK.Meter(CGFloat(pct), "tx2", width: 120), DK.small(words, "tx2"), spring()], spacing: 8)
        }
        if !writing {
            // As before: everything in one column, the reply's well taking the room.
            let b = DK.card([hstack(head, spacing: 6)] + items + [foot], spacing: 12, fill: "sheet", ring: "tx3", radius: 16, pad: 20)
            b.layer?.masksToBounds = false
            b.layer?.shadowColor = NSColor.black.cgColor
            b.layer?.shadowOpacity = 0.45
            b.layer?.shadowRadius = 24
            b.setAccessibilityLabel(t("desk.sessionDetailA11y"))
            return b
        }
        return detailCard(hstack(head, spacing: 6), items, foot: foot, scroll: true, a11y: t("desk.sessionDetailA11y"), pad: 20)
    }

    // MARK: a done-when for a session (the desk5 picture A)

    /// Where a session's done-when is: not given yet (one line, a press asks the session), the session asked and
    /// drafting, its draft back as lines to edit, or the person's own lines (Write them myself).
    enum DoneWhenMode: Equatable { case none, asking(DeskDraft), drafted(DeskDraft), own }

    /// The session's draft as the Desk draws it: the hub's, else the ask just posted; none once stopped here.
    private func draftOf(_ x: HubDeskSession) -> DeskDraft? {
        let d = x.drafted ?? localAsk[x.key]
        guard let d, stoppedAsk[x.key] != d.askedAt else { return nil }
        return d
    }

    func doneWhenMode(_ x: HubDeskSession) -> DoneWhenMode {
        if let d = draftOf(x), !writeOwn.contains(x.key) { return d.answeredAt != nil ? .drafted(d) : .asking(d) }
        if writeOwn.contains(x.key) || doneWhenOpen.contains(x.key) || (checkDrafts[x.key] ?? []).contains(where: { !$0.trimmingCharacters(in: .whitespaces).isEmpty }) { return .own }
        return .none
    }

    /// A draft that arrived (or came again): its lines and outcome into the fields, once per answer.
    private func loadDraft(_ x: HubDeskSession) {
        if let h = x.drafted, let l = localAsk[x.key], h.askedAt >= l.askedAt { localAsk[x.key] = nil }
        guard let d = draftOf(x), let at = d.answeredAt, draftLoaded[x.key] != at, !writeOwn.contains(x.key) else { return }
        draftLoaded[x.key] = at
        checkDrafts[x.key] = d.checks
        outcomeDrafts[x.key] = d.outcome ?? ""
        addDrafts[x.key] = nil
        log.append("drafted \(x.key): \(d.checks.count) checks")
    }

    /// The done-when, as its mode draws it.
    private func doneWhenSection(_ x: HubDeskSession) -> NSView {
        if replyShown.contains(x.key), doneWhenMode(x) != .none {
            // The reply shown again: the done-when folded into its line, a press opens it as it was.
            let words: String
            switch doneWhenMode(x) {
            case .asking: words = t("desk.askingSessionTag")
            case .drafted(let d): words = t(d.checks.count == 1 ? "desk.draftedOne" : "desk.draftedN", ["n": "\(d.checks.count)"])
            default: words = t("desk.oneCheckALine")
            }
            return doneWhenRow(x, right: DK.small(words, "tx3")) { [weak self] in
                guard let self else { return }
                self.replyShown.remove(x.key); self.signature = ""; self.update(self.current)
            }
        }
        switch doneWhenMode(x) {
        case .none:
            if askPosting.contains(x.key) { return doneWhenRow(x, right: DK.small(t("desk.sending"), "tx3")) {} }
            return doneWhenRow(x, right: DK.small(t("desk.oneCheckALine"), "tx3")) { [weak self] in self?.askChecks(x) }
        case .asking(let d): return askingBox(x, d)
        case .drafted(let d): return draftedBox(x, d)
        case .own: return doneWhenBox(x)
        }
    }

    /// Give it a done-when, as one line: `run` on a press.
    private func doneWhenRow(_ x: HubDeskSession, right: NSView, run: @escaping () -> Void) -> NSView {
        let row = hstack([Icon("plus", "work", size: 13), DK.small(t("desk.giveDoneWhen"), "tx", 13, .semibold), spring(), right], spacing: 7)
        let b = boxed(row, fill: "card", ring: "sep", radius: 10, insets: NSEdgeInsets(top: 9, left: 12, bottom: 9, right: 12))
        let p = pressable(b, key: "doneWhen:\(x.key)", run)
        p.setAccessibilityRole(.button)
        p.setAccessibilityLabel(t("desk.giveDoneWhen"))
        return p
    }

    private func doneWhenHead(_ right: NSView?) -> NSView {
        hstack([Icon("plus", "work", size: 13), DK.small(t("desk.giveDoneWhen"), "tx", 13, .semibold), spring(), right], spacing: 7)
    }

    /// Asked (the desk5 picture A1): "Asking the session..." and how long, the line typed into it, when it answers
    /// (when its turn ends, while it works), three grey lines where its checks will be, Write them myself, Stop asking.
    private func askingBox(_ x: HubDeskSession, _ d: DeskDraft) -> NSView {
        let key = x.key
        var box: [NSView?] = [doneWhenHead(DK.chip(t("desk.askingSessionTag"), "work", icon: "run"))]
        box.append(hstack([DK.dot("work", 9), DK.text(t("desk.askingSession"), 14, "tx", .semibold), spring(), DeskSince(d.askedAt)], spacing: 8))
        box.append(DK.text(t("desk.typedInto", ["title": x.title]), 12, "tx3"))
        let typed = DK.text(d.line, 12, "tx2")
        typed.setAccessibilityLabel(d.line)
        box.append(boxed(typed, fill: "card2", radius: 8, insets: NSEdgeInsets(top: 8, left: 10, bottom: 8, right: 10)))
        box.append(DK.text(t(x.state == "working" || x.group == "moving" ? "desk.askingWorking" : "desk.askingNote"), 12.5, "tx2"))
        box += [DK.ghost(240), DK.ghost(200), DK.ghost(260)]
        let own = DK.button(t("desk.writeMyself"), .normal, big: false) { [weak self] in self?.stopAsking(x, writeOwn: true) }
        let stop = RButton(t("desk.stopAsking"), .link) { [weak self] in self?.stopAsking(x, writeOwn: false) }.sizedText(13)
        buttons["writeOwn:\(key)"] = own
        buttons["stopAsking:\(key)"] = stop
        box.append(hstack([own, stop, spring()], spacing: 12))
        return DK.card(box, spacing: 10, fill: "card", ring: "sep", radius: 12, pad: 12)
    }

    /// Its draft back (the desk5 picture A2): "drafted by the session", the outcome and each check as lines to edit,
    /// each with its remove x, a line to add one, Set these checks and Ask again.
    private func draftedBox(_ x: HubDeskSession, _ d: DeskDraft) -> NSView {
        let key = x.key
        let lines = checkDrafts[key] ?? d.checks
        var box: [NSView?] = [doneWhenHead(DK.chip(t("desk.draftedBySession"), "work", icon: "run"))]
        // The outcome: one sentence, editable; "drafted" while it is the session's words.
        let outcome = outcomeDrafts[key] ?? d.outcome ?? ""
        let of = DeskWrapField(t("desk.outcomePlaceholder"), value: outcome)
        // One sentence: Return goes on to its first check, never a new line.
        of.keepsLines = false
        of.font = Fonts.pt(13, .semibold)
        of.onChange = { [weak self] v in self?.typed { self?.outcomeDrafts[key] = v } }
        of.onSubmit = { [weak self] _ in self?.wantFocus = "dcheck:\(key):0"; self?.signature = ""; self?.update(self?.current) }
        fields["outcome:\(key)"] = of
        let obox = wellBox(hstack([of, outcome == (d.outcome ?? "") && !outcome.isEmpty ? DK.srcTag(t("desk.draftedTag")) : nil], spacing: 8), trailing: 10)
        box.append(vstack([DK.caps(t("desk.outcomeCaps"), "tx3"), obox], spacing: 6))
        let n = lines.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }.count
        box.append(hstack([DK.caps(t("desk.doneWhen"), "tx3"), spring(), DK.small(t(n == 1 ? "desk.oneCheckFrozen" : "desk.nChecksFrozen", ["n": "\(n)"]), "tx3", 11.5)], spacing: 6))
        for (i, l) in lines.enumerated() {
            let f = DeskWrapField(t("desk.checkPlaceholder"), value: l)
            // One check a line: Return goes on to the next.
            f.keepsLines = false
            f.font = Fonts.pt(12.5)
            f.onChange = { [weak self] v in self?.typed { self?.setCheck(key, i, v) } }
            f.onSubmit = { [weak self] v in
                guard let self else { return }
                self.setCheck(key, i, v)
                self.wantFocus = i + 1 < lines.count ? "dcheck:\(key):\(i + 1)" : "addCheck:\(key)"
                self.signature = ""
                self.update(self.current)
            }
            fields["dcheck:\(key):\(i)"] = f
            let fb = f.boxedField()
            fb.setContentHuggingPriority(.init(1), for: .horizontal)
            let rm = RButton(t("desk.removeCheck"), .icon, small: true, icon: "close") { [weak self] in self?.removeCheck(key, i) }
            buttons["removeCheck:\(key):\(i)"] = rm
            let r = hstack([fixedLabel("○", Fonts.pt(13, .bold), "you"), fb, rm], spacing: 8)
            r.alignment = .centerY
            box.append(r)
        }
        // A line to add one: Return adds it, and the keyboard stays on the next empty line.
        let add = DeskField(t("desk.addCheck"), value: addDrafts[key] ?? "")
        add.font = Fonts.pt(12.5)
        add.onChange = { [weak self] v in self?.typed { self?.addDrafts[key] = v }; self?.buttons["make:\(key)"]?.isEnabled = !(self?.checksToSet(key).isEmpty ?? true) }
        add.onSubmit = { [weak self] v in self?.addCheck(key, v) }
        fields["addCheck:\(key)"] = add
        let spacer = NSView()
        spacer.translatesAutoresizingMaskIntoConstraints = false
        spacer.widthAnchor.constraint(equalToConstant: 22).isActive = true
        let ar = hstack([fixedLabel("+", Fonts.pt(13, .bold), "tx3"), add.boxedField(), spacer], spacing: 8)
        ar.alignment = .centerY
        box.append(ar)
        let isMaking = making.contains(key)
        let make = DK.button(t("desk.makeWork"), .primary, big: false) { [weak self] in self?.makeWork(x) }
        make.isEnabled = !checksToSet(key).isEmpty && !isMaking
        make.toolTip = t("desk.makeWorkTip")
        buttons["make:\(key)"] = make
        let again = DK.button(t("desk.askAgain"), .normal, big: false) { [weak self] in self?.askChecks(x) }
        again.isEnabled = !isMaking && !askPosting.contains(key)
        buttons["askAgain:\(key)"] = again
        box.append(hstack([make, again, spring(), DK.small(isMaking ? t("desk.making") : t("desk.editAnyLine"), "tx3", 12)], spacing: 8))
        return DK.card(box, spacing: 10, fill: "card", ring: "sep", radius: 12, pad: 12)
    }

    /// The checks Set these checks sends: the lines with words, and the line being added.
    private func checksToSet(_ key: String) -> [String] {
        let add = (addDrafts[key] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return ((checkDrafts[key] ?? []) + (add.isEmpty ? [] : [add])).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
    }

    private func removeCheck(_ key: String, _ i: Int) {
        var l = checkDrafts[key] ?? []
        guard i < l.count else { return }
        let gone = l.remove(at: i)
        checkDrafts[key] = l
        log.append("removed check \(key): \(gone)")
        signature = ""
        update(current)
    }

    private func addCheck(_ key: String, _ v: String) {
        let s = v.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return }
        checkDrafts[key] = (checkDrafts[key] ?? []) + [s]
        addDrafts[key] = nil
        log.append("added check \(key): \(s)")
        wantFocus = "addCheck:\(key)"
        signature = ""
        update(current)
    }

    /// For the self-test: a drafted line edited, removed, or added, as the person would.
    func editDraftedCheck(_ key: String, _ i: Int, _ v: String) { if let f = fields["dcheck:\(key):\(i)"] { f.stringValue = v; f.onChange?(v) } }
    func removeDraftedCheck(_ key: String, _ i: Int) { buttons["removeCheck:\(key):\(i)"]?.performClick(nil) }
    func addDraftedCheck(_ key: String, _ v: String) { if let f = fields["addCheck:\(key)"] { f.stringValue = v; f.onChange?(v); f.onSubmit?(v) } }

    /// Give it a done-when: one line typed into the session asking it to draft its checks (POST
    /// /api/desk/draft-checks, person-only); its answer comes back on its row. A hub without the route: the person's
    /// own lines, as before.
    func askChecks(_ x: HubDeskSession) {
        let key = x.key
        guard let h = host, !askPosting.contains(key) else { return }
        askPosting.insert(key)
        writeOwn.remove(key); doneWhenOpen.remove(key); replyShown.remove(key)
        checkDrafts[key] = nil; outcomeDrafts[key] = nil; addDrafts[key] = nil; draftLoaded[key] = nil; editingChecks.remove(key)
        log.append("ask checks \(key)")
        signature = ""
        update(current)
        h.hub.post("/api/desk/draft-checks", ["projectId": x.project, "surfaceId": x.surfaceId]) { [weak self] code, j in
            guard let self else { return }
            self.askPosting.remove(key)
            if code == 200, let d = j["drafted"] as? [String: Any], let at = d["askedAt"] as? String {
                self.localAsk[key] = DeskDraft(askedAt: at, line: d["line"] as? String ?? "", answeredAt: nil, outcome: nil, checks: [])
                self.stoppedAsk[key] = nil
                self.log.append("asked checks \(key) (\(j["delivered"] as? String ?? ""))")
            } else if code == 404 && j["error"] == nil {
                // An older hub: no asking, the person writes them.
                self.writeOwn.insert(key); self.editingChecks.insert(key); self.wantFocus = "check:\(key):0"
                self.log.append("ask checks \(key): no such route, written here")
            } else {
                let e = j["error"] as? String ?? "\(code)"
                self.log.append("ask checks \(key) refused \(code): \(e)")
                self.failed("doneWhen:\(key)", e, retry: { [weak self] in self?.askChecks(x) })
            }
            self.signature = ""
            self.update(self.current)
        }
    }

    /// Stop asking (nothing is typed: what was typed stays in the session), or Write them myself: the person's own
    /// lines, from empty.
    func stopAsking(_ x: HubDeskSession, writeOwn own: Bool) {
        let key = x.key
        if let d = draftOf(x) { stoppedAsk[key] = d.askedAt }
        localAsk[key] = nil
        if own {
            writeOwn.insert(key); editingChecks.insert(key); checkDrafts[key] = []; wantFocus = "check:\(key):0"
        }
        log.append(own ? "write own \(key)" : "stop asking \(key)")
        signature = ""
        update(current)
        host?.hub.post("/api/desk/draft-checks", ["projectId": x.project, "surfaceId": x.surfaceId, "act": "stop"]) { [weak self] code, j in
            if code != 200, !(code == 404 && j["error"] == nil) { self?.failed("doneWhen:\(key)", j["error"] as? String ?? "\(code)") }
        }
    }

    /// The person's own checks (Write them myself, or a hub that cannot ask): the checks as lines (Edit to change them),
    /// or as fields while written; Set these checks sends them (POST /api/works/make).
    private func doneWhenBox(_ x: HubDeskSession) -> NSView {
        let key = x.key
        let have = (checkDrafts[key] ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        let editing = editingChecks.contains(key) || have.isEmpty
        var box: [NSView?] = [doneWhenHead(DK.small(t("desk.oneCheckALine"), "tx3"))]
        if editing {
            // Written from empty: it stays in fields until Done.
            editingChecks.insert(key)
            let lines = have + [""]
            checkDrafts[key] = lines
            for (i, l) in lines.enumerated() {
                let fk = "check:\(key):\(i)"
                let f = DeskField(t(i == 0 ? "desk.checkPlaceholder" : "desk.anotherCheck"), value: l)
                f.font = Fonts.pt(12.5)
                f.onChange = { [weak self] v in self?.typed { self?.setCheck(key, i, v) } }
                f.onSubmit = { [weak self] v in
                    guard let self else { return }
                    self.setCheck(key, i, v)
                    self.wantFocus = "check:\(key):\(i + 1)"
                    self.signature = ""
                    self.update(self.current)
                }
                fields[fk] = f
                let mark = fixedLabel("○", Fonts.pt(12.5, .bold), "you")
                box.append(hstack([mark, f.boxedField()], spacing: 8))
            }
        } else {
            for l in have { box.append(DK.check(["state": "open", "text": l], size: 12.5)) }
        }
        let isMaking = making.contains(key)
        let make = DK.button(t("desk.makeWork"), .primary, big: false) { [weak self] in self?.makeWork(x) }
        make.isEnabled = !have.isEmpty && !isMaking
        make.toolTip = t("desk.makeWorkTip")
        buttons["make:\(key)"] = make
        let edit = DK.button(editing ? t("desk.doneEditing") : t("desk.edit"), .normal, big: false) { [weak self] in
            guard let self else { return }
            if editing { if !(self.checkDrafts[key] ?? []).allSatisfy({ $0.trimmingCharacters(in: .whitespaces).isEmpty }) { self.editingChecks.remove(key) } } else { self.editingChecks.insert(key); self.wantFocus = "check:\(key):\(have.count)" }
            self.signature = ""
            self.update(self.current)
        }
        buttons["editChecks:\(key)"] = edit
        box.append(hstack([make, edit, spring()], spacing: 8))
        if isMaking { box.append(DK.small(t("desk.making"), "tx3")) }
        return DK.card(box, spacing: 10, fill: "card", ring: "sep", radius: 12, pad: 12)
    }

    /// A check line written: kept by session, and Set these checks active once one says something.
    private func setCheck(_ key: String, _ i: Int, _ v: String) {
        var l = checkDrafts[key] ?? []
        while l.count <= i { l.append("") }
        l[i] = v
        checkDrafts[key] = l
        buttons["make:\(key)"]?.isEnabled = !checksToSet(key).isEmpty && !making.contains(key)
    }

    /// For the self-test: check lines typed as the person would.
    func writeChecks(_ key: String, _ lines: [String]) {
        checkDrafts[key] = lines
        editingChecks.remove(key)
        signature = ""
        update(current)
    }

    /// Set these checks: the checks written (and the outcome the session drafted, as edited), frozen by the hub now,
    /// this session under them (person-only). The session is told in one line where its checks are, as before.
    func makeWork(_ x: HubDeskSession) {
        let checks = checksToSet(x.key)
        guard let h = host, !making.contains(x.key) else { return }
        guard !checks.isEmpty else { nudge("addCheck:\(x.key)", t("desk.makeNeedsCheck")); return }
        making.insert(x.key)
        var body: [String: Any] = ["projectId": x.project, "surfaceId": x.surfaceId, "checks": checks, "title": x.title]
        let drafted: DeskDraft? = { if case .drafted(let d) = doneWhenMode(x) { return d } else { return nil } }()
        let outcome = (outcomeDrafts[x.key] ?? drafted?.outcome ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if drafted != nil, !outcome.isEmpty { body["goal"] = outcome }
        log.append("make \(x.key): \(checks.count) checks: \(checks.joined(separator: " | "))\(body["goal"].map { " | outcome: \($0)" } ?? "")")
        signature = ""
        update(current)
        h.hub.post("/api/works/make", body) { [weak self] code, j in
            guard let self else { return }
            self.making.remove(x.key)
            if code == 200, let id = j["workId"] as? String {
                self.log.append("made \(x.key) -> \(id)")
                if let d = drafted { self.stoppedAsk[x.key] = d.askedAt }
                self.checkDrafts[x.key] = nil
                self.outcomeDrafts[x.key] = nil
                self.addDrafts[x.key] = nil
                self.writeOwn.remove(x.key)
                self.editingChecks.remove(x.key)
                self.pendingWork = id
                let n = (j["checks"] as? NSNumber)?.intValue ?? checks.count
                self.said(t(n == 1 ? "desk.madeToastOne" : "desk.madeToast", ["title": j["title"] as? String ?? x.title, "n": "\(n)"]))
                // The session is told where its checks are; when that line could not be typed, its row says why.
                if j["told"] as? Bool == false { self.log.append("made \(x.key): not told"); self.failed("work:\(id)", t("desk.madeNotTold", ["why": j["toldError"] as? String ?? ""])) } else { self.log.append("made \(x.key): told") }
            } else {
                let e = j["error"] as? String ?? "\(code)"
                self.log.append("make \(x.key) refused \(code): \(e)")
                self.failed("doneWhen:\(x.key)", e, retry: { [weak self] in self?.makeWork(x) })
            }
            self.signature = ""
            self.update(self.current)
        }
    }

    // MARK: Trace, folded

    private func buildTrace(_ st: HubState, _ ws: [HubWork]) {
        traceBar.subviews.forEach { $0.removeFromSuperview() }
        let words: String
        var target: HubWork?
        if let w = st.work(selected) {
            target = w
            var parts = [t(w.sessions.count == 1 ? "desk.oneSession" : "desk.nSessions", ["n": "\(w.sessions.count)"])]
            if let m = w.modelShort { parts.append(m) }
            if let c = w.contextPct { parts.append(t("desk.context", ["pct": "\(c)"])) }
            if let b = w.worktreeBranch { parts.append(b) }
            words = parts.joined(separator: " · ")
        } else {
            let live = st.projects.flatMap(\.sessions).filter { $0.state != "handed" && $0.program == nil }
            let working = live.filter { $0.state == "working" && !$0.isAway }.count
            // Its machine away (docs/REMOTE.md, F4): counted as away, never as working.
            let away = live.filter { $0.state == "working" && $0.isAway }.count
            let projects = Set(st.projects.filter { p in p.sessions.contains { $0.state != "handed" } }.map(\.id)).count
            // The terminal's tabs (shells, pinned sessions, splits): counted here, all of them behind Trace (the sweep's
            // notes, 2026-12-01: they showed nowhere on the Desk).
            let tabs = terminalTabs()
            words = [t("desk.nWorking", ["n": "\(working)"]), away > 0 ? t("desk.nAway", ["n": "\(away)"]) : nil, t(live.count == 1 ? "desk.oneSession" : "desk.nSessions", ["n": "\(live.count)"]), t(projects == 1 ? "desk.oneProject" : "desk.nProjects", ["n": "\(projects)"]),
                     tabs > 0 ? t(tabs == 1 ? "desk.oneTab" : "desk.nTabs", ["n": "\(tabs)"]) : nil].compactMap { $0 }.joined(separator: " · ")
        }
        let h = hstack([Icon("shell", "tx2", size: 17), label(t("desk.trace"), Fonts.pt(14, .semibold)), yields(label(words, Fonts.pt(13.5), "tx2")),
                        fixedLabel(t("desk.showBlackBox"), Fonts.pt(13.5), "tx2"), Icon("up", "tx2", size: 13)], spacing: 12)
        h.translatesAutoresizingMaskIntoConstraints = false
        traceBar.addSubview(h)
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: traceBar.leadingAnchor, constant: 20), h.trailingAnchor.constraint(equalTo: traceBar.trailingAnchor, constant: -20),
                                     h.centerYAnchor.constraint(equalTo: traceBar.centerYAnchor)])
        traceBar.key = "trace"
        traceBar.setAccessibilityLabel(t("desk.traceA11y", ["words": words]))
        // A worker on cards: its Trace opens here (the trace picture A); a terminal session's opens its panes, as today.
        traceBar.onPress = { [weak self] in
            guard let self else { return }
            self.log.append("trace \(target?.id ?? "all")")
            if let w = target, DeskView.onCards(w) { self.openTraceA(w) } else { self.host?.trace(target) }
        }
        rows["trace"] = traceBar
        if traceA != nil { drawTraceA() }
    }

    // MARK: what the person did

    private func answer(_ id: String, _ reply: [String: Any], said whole: String) {
        guard let h = host, !busy.contains(id), Notices.shared.answered[id] == nil else { return }
        // What it says it answered: the words' start on one line (its line shows two lines of them); the answer goes
        // whole, its line breaks kept.
        let said = (whole.count > 600 ? String(whole.prefix(600)) : whole).replacingOccurrences(of: "\r\n", with: " ").replacingOccurrences(of: "\n", with: " ")
        Typing.lastKey = 0
        log.append("answer \(id): \(said)")
        // Its answered line in its card's place in the press's own build, never waiting for the hub (NOTIFICATIONS.md,
        // the answered line; the flow check of 0.1.126 timed it at 100 to 346 ms, the answer's trip to the hub and a
        // state back). Refused, the card comes back with what did not reach it and Try again.
        var shown = false
        holdBuilds {
            Notices.shared.clearFailure("call:\(id)")
            shown = noteAnswered(id, said: said, picked: reply["pick"] != nil)
            if !shown { busy.insert(id) }
            signature = ""
            update(current)
        }
        h.hub.answerCheckpoint(id, reply) { [weak self] ok, error in
            guard let self else { return }
            // One build for what the hub said (each notice drew the Desk again before).
            self.holdBuilds { self.answered(id, reply, said: said, ok: ok, error: error, shown: shown) }
        }
    }

    private func answered(_ id: String, _ reply: [String: Any], said: String, ok: Bool, error: String?, shown: Bool) {
        self.busy.remove(id)
        if ok {
            self.drafts[id] = nil; self.log.append("answered \(id)")
            if !shown { self.noteAnswered(id, said: said, picked: reply["pick"] != nil) }
        } else {
            if shown { Notices.shared.unanswer(id); Board.lastFront?.answeredHere.remove(id) }
            self.log.append("answer \(id) refused: \(error ?? "")")
            // On its card: what did not reach it and why, Try again (the same answer), Open it (its session).
            let cp = self.current?.checkpoints.first { $0["id"] as? String == id }
            let at = cp.flatMap { c in (c["projectId"] as? String).flatMap { p in (c["surfaceId"] as? String).map { "\(p)/\($0)" } } }
            self.failed("call:\(id)", error ?? t("desk.notSent"), head: t("notice.didNotReach", ["said": NewLine.oneLine(said)]), retry: { [weak self] in self?.answer(id, reply, said: said) },
                        open: at.map { k in { [weak self] in self?.host?.openSession(k) } })
        }
        self.signature = ""
        self.update(self.current)
    }

    /// What the person says to a session (a reply, an option, words from its detail), typed into it (person-only).
    func reply(_ x: HubDeskSession, _ body: [String: Any], said: String, key: String, done: ((Bool) -> Void)? = nil) {
        // Said in its open chat: there as in a chat app (DeskChatSend.swift).
        if key.hasPrefix("say:"), let c = chat, c.key == x.key, c.active { chatSay(x, body, key: key, in: c, done: done); return }
        guard let h = host, !busy.contains(key) else { return }
        Typing.lastKey = 0
        busy.insert(key)
        log.append("reply \(x.key): \(said)")
        signature = ""
        update(current)
        var b = body
        b["projectId"] = x.project
        b["surfaceId"] = x.surfaceId
        h.hub.post("/api/desk/reply", b) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(key)
            if code == 200 {
                self.drafts[key] = nil
                self.log.append(j["steered"] as? Bool == true ? "steered \(x.key)" : "replied \(x.key)")
                Notices.shared.clearFailure(key)
                self.said(t(j["steered"] as? Bool == true ? "desk.steeredToast" : "desk.sentTo", ["title": x.title]), flash: key, word: t(j["steered"] as? Bool == true ? "notice.steered" : "notice.sent"))
            } else {
                let e = j["error"] as? String ?? "\(code)"
                self.log.append("reply \(x.key) refused \(code): \(e)")
                self.failed(key, e, head: t("notice.didNotReach", ["said": NewLine.oneLine(String(said.prefix(40)))]), retry: { [weak self] in self?.reply(x, body, said: said, key: key, done: done) })
            }
            done?(code == 200)
            self.signature = ""
            self.update(self.current)
        }
    }

    /// A worker on cards mid-turn (docs/WORKERS.md section 4, the steer picture A): over the box, what it runs ("It is
    /// running npm test.") and Stop and say this; the box with Steer in place of Send (its words go into the running
    /// turn, POST /api/desk/reply); Stop beside the box (POST /api/workers/stop). Nil when it is not mid-turn on cards.
    func steerBox(_ x: HubDeskSession) -> NSView? {
        guard let sv = x.steer else { return nil }
        let key = "say:\(x.key)"
        let isBusy = busy.contains(key) || busy.contains("stop:\(x.key)")
        let f = DeskSayField(t("desk.sayToSession"), value: drafts[key] ?? "", multiline: true)
        f.onChange = { [weak self] v in self?.typed { self?.drafts[key] = v } }
        let send = { [weak self, weak f] in
            guard let self, let f = self.fields[key] ?? f else { return }
            // With what was added to the box (Attach.swift).
            self.sayTo(x, key: key, f.stringValue)
        }
        f.onSubmit = { _ in send() }
        f.isEnabled = !isBusy
        fields[key] = f
        let steer = DeskSteerButton()
        steer.onSend = send
        steer.isEnabled = !isBusy
        steerButtons[x.key] = steer
        let stop = DeskStopButton()
        stop.onStop = { [weak self] in self?.streamStop(x, work: sv.work, text: nil) }
        stop.isEnabled = !isBusy
        stopButtons[x.key] = stop
        let say = RButton(t("desk.stopAndSay"), .link) { [weak self] in
            guard let self else { return }
            let v = (self.drafts[key] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            // What was added to the box goes with the words, as Return sends it (DeskChatSend.swift stopAndSay).
            if v.isEmpty && (DeskAttach.picks[x.key] ?? []).isEmpty { self.nudge(key, t("desk.stopAndSayEmpty")); return }
            if self.sayTooLong(key, v) { return }
            self.stopAndSay(x, work: sv.work, words: v)
        }.sizedText(14.5)
        say.isEnabled = !isBusy
        buttons["stopSay:\(x.key)"] = say
        let line = yields(label(sv.line, Fonts.pt(14, .medium), "tx2"))
        steerLines[x.key] = line
        let over = hstack([DK.live(8), line, spring(), say], spacing: 9)
        let box = DeskSteerBox(field: f, steer: steer)
        let v = vstack([over, attachRow(x, box: box, trailing: stop)], spacing: 9)
        v.setAccessibilityElement(false)
        return v
    }
    /// The line over each steer box, its Steer and its Stop, by session (the self-test reads them).
    var steerLines: [String: NSTextField] = [:]
    var steerButtons: [String: DeskSteerButton] = [:]
    var stopButtons: [String: DeskStopButton] = [:]

    /// Stop (beside the box) and Stop and say this (over it), for a worker on cards: POST /api/workers/stop, person-only.
    func streamStop(_ x: HubDeskSession, work: String, text: String?, picks: [DeskPick] = []) {
        let key = "stop:\(x.key)"
        guard let h = host, !busy.contains(key) else { return }
        busy.insert(key)
        log.append(text == nil ? "stop worker \(x.key)" : "stop and say \(x.key): \(text!)")
        signature = ""
        update(current)
        var b: [String: Any] = ["work": work]
        if let text { b["text"] = text }
        let paths = picks.compactMap(\.path)
        if !paths.isEmpty { b["paths"] = paths }
        h.hub.post("/api/workers/stop", b) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(key)
            if code == 200 {
                if text != nil { self.drafts["say:\(x.key)"] = nil }
                self.log.append("stopped worker \(x.key)")
                Notices.shared.clearFailure("say:\(x.key)")
                self.said(text.map { t("desk.stoppedSaidToast", ["title": x.title, "words": String($0.prefix(60))]) } ?? t("desk.stoppedToast", ["title": x.title]), flash: "say:\(x.key)", word: t("notice.stopped"))
            } else {
                let e = j["error"] as? String ?? "\(code)"
                if text != nil || !picks.isEmpty { self.chat?.unsent(text ?? "") }
                // What was added goes back in the box, as Return does when refused.
                if !picks.isEmpty { DeskAttach.picks[x.key] = picks + (DeskAttach.picks[x.key] ?? []) }
                self.log.append("stop worker \(x.key) refused \(code): \(e)")
                self.failed("say:\(x.key)", e, retry: { [weak self] in picks.isEmpty ? self?.streamStop(x, work: work, text: text) : self?.stopAndSay(x, work: work, words: text ?? "") })
            }
            self.signature = ""
            self.update(self.current)
        }
    }

    /// Stop it now: Esc pressed in a working session's Ravenry pane, as the phone's key bar presses it (POST /api/keys,
    /// person-only). It stops the step it is on and waits for the person.
    func stopSession(_ x: HubDeskSession) {
        let key = "stop:\(x.key)"
        guard let h = host, !busy.contains(key) else { return }
        busy.insert(key)
        log.append("stop \(x.key)")
        signature = ""
        update(current)
        h.hub.post("/api/keys", ["projectId": x.project, "surfaceId": x.surfaceId, "keys": ["esc"]]) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(key)
            if code == 200 {
                self.log.append("stopped \(x.key)")
                Notices.shared.clearFailure("session:\(x.key)")
                self.said(t("desk.stopToast", ["title": x.title]), word: t("notice.stopped"))
            } else {
                let e = j["error"] as? String ?? "\(code)"
                self.log.append("stop \(x.key) refused \(code): \(e)")
                self.failed("session:\(x.key)", e, retry: { [weak self] in self?.stopSession(x) })
            }
            self.signature = ""
            self.update(self.current)
        }
    }

    /// The person's half-typed draft in a session's prompt: sent (Enter) or cleared, there (person-only).
    func draftAct(_ x: HubDeskSession, _ act: String, _ draft: String) {
        let key = "draft:\(x.key)", keyD = "draftd:\(x.key)"
        guard let h = host, !busy.contains(key) else { return }
        busy.insert(key); busy.insert(keyD)
        log.append("draft \(act) \(x.key)")
        signature = ""
        update(current)
        h.hub.post("/api/desk/draft", ["projectId": x.project, "surfaceId": x.surfaceId, "act": act, "draft": draft]) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(key); self.busy.remove(keyD)
            if code == 200 {
                self.log.append("draft \(act == "send" ? "sent" : "cleared") \(x.key)")
                Notices.shared.clearFailure(key)
                self.said(t(act == "send" ? "desk.draftSentToast" : "desk.draftClearedToast", ["title": x.title]))
            } else {
                let e = j["error"] as? String ?? "\(code)"
                self.log.append("draft \(act) \(x.key) refused \(code): \(e)")
                self.failed(key, e, retry: { [weak self] in self?.draftAct(x, act, draft) })
            }
            self.signature = ""
            self.update(self.current)
        }
    }

    private func answerGate(_ w: HubWork, _ reply: [String: Any], said: String) {
        let key = "gate:\(w.id)"
        guard let h = host, !busy.contains(key) else { return }
        busy.insert(key)
        log.append("answer \(key): \(said)")
        update(current)
        var body = reply
        body["id"] = w.id
        h.hub.post("/api/works/answer", body) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(key)
            if code == 200 { self.drafts[key] = nil; self.log.append("answered \(key)"); Notices.shared.clearFailure(key) } else {
                self.failed(key, j["error"] as? String ?? "\(code)", head: t("notice.didNotReach", ["said": NewLine.oneLine(said)]), retry: { [weak self] in self?.answerGate(w, reply, said: said) }); self.log.append("answer \(key) refused: \(code)")
            }
            self.signature = ""
            self.update(self.current)
        }
    }

    /// Accept, wherever it shows (Ready to accept, the detail, one project): blue and active once every
    /// frozen done-when check is proven and no session of it works; else dimmed, its tooltip saying what is
    /// not proven yet. The hub refuses an Accept while unproven all the same (POST /api/works/accept).
    func acceptButton(_ w: HubWork) -> RButton {
        let ok = DeskView.canAccept(w)
        let b = DK.button(t("desk.accept"), ok ? .primary : .normal, big: false) { [weak self] in self?.accept(w) }
        if DeskView.newDesk { b.titleSize = 14; b.titleWeight = .semibold }
        b.isEnabled = ok
        b.toolTip = ok ? t("desk.acceptTip") : DeskView.notYet(w)
        b.setAccessibilityHelp(b.toolTip)
        buttons["accept:\(w.id)"] = b
        return b
    }

    static func canAccept(_ w: HubWork) -> Bool { w.state != "accepted" && w.allProven && !w.working }

    /// Why Accept is not active yet: the frozen checks not proven, else a session still working, else steps left.
    static func notYet(_ w: HubWork) -> String {
        let left = w.checks.filter { ($0["frozen"] as? Bool ?? true) && ($0["state"] as? String) != "proven" }.map { $0["text"] as? String ?? "" }
        if !left.isEmpty { return t(left.count == 1 ? "desk.notProvenOne" : "desk.notProvenN", ["n": "\(left.count)", "list": left.joined(separator: "; ")]) }
        if w.working { return t("desk.acceptWorking") }
        return t("desk.acceptStepsLeft")
    }

    /// Accept: the hub refuses it, in its words, until every frozen done-when check is proven.
    func accept(_ w: HubWork) {
        guard let h = host else { return }
        log.append("accept \(w.id)")
        h.hub.post("/api/works/accept", ["id": w.id]) { [weak self] code, j in
            guard let self else { return }
            if code == 200 { self.log.append("accepted \(w.id)"); Notices.shared.clearFailure("work:\(w.id)"); self.said(t("desk.acceptedToast", ["title": w.title])) }
            else { let e = j["error"] as? String ?? "\(code)"; self.log.append("accept \(w.id) refused \(code): \(e)"); self.failed("work:\(w.id)", e, retry: { [weak self] in self?.accept(w) }) }
        }
    }

    func reopen(_ w: HubWork) {
        guard let h = host, !busy.contains("reopen:\(w.id)") else { return }
        busy.insert("reopen:\(w.id)")
        log.append("reopen \(w.id)")
        h.hub.post("/api/works/reopen", ["id": w.id]) { [weak self] code, j in
            self?.busy.remove("reopen:\(w.id)")
            if code == 200 { self?.log.append("reopened \(w.id)"); Notices.shared.clearFailure("work:\(w.id)") } else {
                self?.log.append("reopen \(w.id) refused \(code)"); self?.failed("work:\(w.id)", j["error"] as? String ?? "\(code)", retry: { [weak self] in self?.reopen(w) })
            }
        }
    }
}

extension RButton {
    /// Its words at a size (a link inside a line of text).
    func sizedText(_ s: CGFloat) -> RButton { titleSize = s; return self }
}

/// "Back to the work" across the sheet under the tabs while Trace shows a piece of work's panes.
final class TraceBackBar: Box {
    static let height: CGFloat = 36
    let back: RButton
    /// Its height: the board's thin bar, or the Desk's head over what it opened (64).
    private(set) var barHeight: CGFloat = TraceBackBar.height
    /// The head's buttons by name ("chat", "working", "steer"), for the self-test.
    private(set) var buttons: [String: RButton] = [:]
    /// The Desk's head over what it opened in its main area (docs/NAVIGATION.md, the trace picture A): "‹ <where it came
    /// from>" (back there, Cmd+[ too), the piece of work or session with its line under it, and Chat, Working, Steer.
    init(head from: String, title: String?, sub: String?, onBack: @escaping () -> Void, chat: (() -> Void)?, working: (() -> Void)?, steer: (() -> Void)?) {
        back = RButton("‹  " + from, .normal, run: onBack)
        super.init(fill: "sheet")
        barHeight = 64
        back.toolTip = t("desk.backTo", ["name": from]) + "  ⌘["
        var words: [NSView?] = []
        if let title { words.append(label(title, Fonts.pt(15.5, .bold))) }
        if let sub, !sub.isEmpty { words.append(yields(label(sub, Fonts.pt(12.5), "tx3"))) }
        var acts: [NSView?] = []
        for (k, word, run) in [("chat", t("pp.chat"), chat), ("working", t("desk.tabWorking"), working), ("steer", t("pp.steer"), steer)] {
            guard let run else { continue }
            let b = RButton(word, .normal, run: run)
            buttons[k] = b
            acts.append(b)
        }
        let h = hstack([back, vstack(words, spacing: 2), spring()] + acts, spacing: 12, insets: NSEdgeInsets(top: 0, left: 14, bottom: 0, right: 14))
        h.translatesAutoresizingMaskIntoConstraints = false
        addSubview(h)
        let line = Box(fill: "sep")
        line.translatesAutoresizingMaskIntoConstraints = false
        addSubview(line)
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: leadingAnchor), h.trailingAnchor.constraint(equalTo: trailingAnchor), h.centerYAnchor.constraint(equalTo: centerYAnchor),
                                     line.leadingAnchor.constraint(equalTo: leadingAnchor), line.trailingAnchor.constraint(equalTo: trailingAnchor), line.bottomAnchor.constraint(equalTo: bottomAnchor), line.heightAnchor.constraint(equalToConstant: 1)])
        setAccessibilityRole(.group)
        setAccessibilityLabel(t("desk.backTo", ["name": from]))
    }
    init(title: String?, onBack: @escaping () -> Void) {
        back = RButton(title == nil ? t("desk.backToDesk") : t("desk.backToWork"), .link, run: onBack)
        super.init(fill: "work-t")
        back.titleSize = 13
        let key = KeyMap.shared.stroke("toggleDesk")?.symbols ?? ""
        let h = hstack([Icon("left", "work", size: 13), back, title.map { yields(label("· \($0)", Fonts.pt(13), "tx2")) }, spring(),
                        key.isEmpty ? nil : fixedLabel(t("desk.keyHint", ["key": key]), Fonts.pt(12), "tx3")], spacing: 6, insets: NSEdgeInsets(top: 0, left: 14, bottom: 0, right: 14))
        h.translatesAutoresizingMaskIntoConstraints = false
        addSubview(h)
        let line = Box(fill: "sep")
        line.translatesAutoresizingMaskIntoConstraints = false
        addSubview(line)
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: leadingAnchor), h.trailingAnchor.constraint(equalTo: trailingAnchor), h.centerYAnchor.constraint(equalTo: centerYAnchor),
                                     line.leadingAnchor.constraint(equalTo: leadingAnchor), line.trailingAnchor.constraint(equalTo: trailingAnchor), line.bottomAnchor.constraint(equalTo: bottomAnchor), line.heightAnchor.constraint(equalToConstant: 1)])
        setAccessibilityRole(.group)
        setAccessibilityLabel(t("desk.backToWork"))
    }
    required init?(coder: NSCoder) { fatalError() }
}

/// A reply cut at a height, with a fade into its card at the cut (a Back to you card): as tall as its text, at most
/// `cap`, at any width. A press on it is the card's (its text is read in the panel). `onCut` says, at each width,
/// whether the text runs on past the cut.
final class DeskFold: Flipped {
    let doc: DocView
    let cap: CGFloat
    private let fade: DeskFade
    var onCut: ((Bool) -> Void)?
    private(set) var isCut = false
    init(_ doc: DocView, cap: CGFloat, fill: String) {
        self.doc = doc; self.cap = cap
        fade = DeskFade(fill)
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        clipsToBounds = true
        addSubview(doc)
        doc.setContentCompressionResistancePriority(.required, for: .vertical)
        fade.translatesAutoresizingMaskIntoConstraints = false
        fade.isHidden = true
        addSubview(fade, positioned: .above, relativeTo: doc)
        let fit = heightAnchor.constraint(equalTo: doc.heightAnchor)
        fit.priority = .init(749)
        NSLayoutConstraint.activate([doc.leadingAnchor.constraint(equalTo: leadingAnchor), doc.trailingAnchor.constraint(equalTo: trailingAnchor), doc.topAnchor.constraint(equalTo: topAnchor),
                                     heightAnchor.constraint(lessThanOrEqualToConstant: cap), fit,
                                     fade.leadingAnchor.constraint(equalTo: leadingAnchor), fade.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     fade.bottomAnchor.constraint(equalTo: bottomAnchor), fade.heightAnchor.constraint(equalToConstant: 30)])
        setContentHuggingPriority(.required, for: .vertical)
    }
    required init?(coder: NSCoder) { fatalError() }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override func layout() {
        super.layout()
        let cut = doc.frame.height > bounds.height + 0.5
        fade.isHidden = !cut
        if cut != isCut { isCut = cut; onCut?(cut) }
    }
}

/// A fade from clear to a fill, downwards: text running on under it.
final class DeskFade: NSView {
    let fill: String
    init(_ fill: String) { self.fill = fill; super.init(frame: .zero) }
    required init?(coder: NSCoder) { fatalError() }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override func draw(_ r: NSRect) {
        effectiveAppearance.performAsCurrentDrawingAppearance {
            let c = Design.color(fill)
            NSGradient(starting: c.withAlphaComponent(0), ending: c)?.draw(in: bounds, angle: -90)
        }
    }
}

/// A whole reply in the panel: its Markdown, scrolling in the room the panel leaves it, a fade at its foot while more
/// is under it, and a note when the hub cut it.
final class DeskWell: Flipped {
    let doc: DocView
    let scroll = StackScroll(spacing: 10, insets: NSEdgeInsets(top: 0, left: 0, bottom: 6, right: 10))
    private let fade = DeskFade("sheet")
    init(_ doc: DocView, note: String?) {
        self.doc = doc
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        setContentHuggingPriority(.init(1), for: .vertical)
        setContentCompressionResistancePriority(.init(1), for: .vertical)
        // Laid out once, in the window at the panel's width (its reply's words, laid out here first at no width, twice).
        scroll.set([doc, note.map { DK.small($0, "tx3", 12) }].compactMap { $0 }, layout: false)
        scroll.translatesAutoresizingMaskIntoConstraints = false
        addSubview(scroll)
        fade.translatesAutoresizingMaskIntoConstraints = false
        addSubview(fade, positioned: .above, relativeTo: scroll)
        NSLayoutConstraint.activate([scroll.leadingAnchor.constraint(equalTo: leadingAnchor), scroll.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     scroll.topAnchor.constraint(equalTo: topAnchor), scroll.bottomAnchor.constraint(equalTo: bottomAnchor),
                                     fade.leadingAnchor.constraint(equalTo: leadingAnchor), fade.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     fade.bottomAnchor.constraint(equalTo: bottomAnchor), fade.heightAnchor.constraint(equalToConstant: 34)])
        NotificationCenter.default.addObserver(self, selector: #selector(scrolled), name: NSView.boundsDidChangeNotification, object: scroll.contentView)
        scroll.contentView.postsBoundsChangedNotifications = true
    }
    required init?(coder: NSCoder) { fatalError() }
    @objc private func scrolled() { needsLayout = true }
    override func layout() {
        super.layout()
        // The fade only while more of the reply is under the view.
        let docH = scroll.documentView?.frame.height ?? 0
        fade.isHidden = scroll.contentView.bounds.maxY >= docH - 1
    }
}
