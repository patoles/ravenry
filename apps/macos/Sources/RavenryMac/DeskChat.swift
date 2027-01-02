// A session's chat on the Desk (DESK-010, the desk8 picture 1, its layout
// the desk7 picture A): the Chat tab of a session's panel. What the person
// and the session said to each other, read from its transcript by the hub
// in pages (GET /api/desk/chat, hub/server/chat.mjs), never a tool's
// output or a file's contents (the person's own commands' output aside).
//
// - The person's messages on the right, in their "you" tint, at most 80% of
//   the chat's width, their pasted screenshots small inside (a press shows
//   one larger, over the Desk); a card answered (a pick, an ask, the
//   done-when ask) on their side too, labelled, the pick's chosen picture
//   ringed, the answer large, their note under it; a secret only as given.
// - A command the person ran ("! npm test", "/compact"): their bubble in
//   monospace, and under it what it gave back (the hub's `run`): running
//   with the live dot and for how long from Send on, then ok (or "ok, no
//   output"), failed (its exit code when known), a slash command's
//   "/compact ran"; its first 8 lines, its errors in the failure colour,
//   "Show all N lines" opening the rest in place. Read again every 2 s
//   while one runs. A turn the person stopped (Esc, Stop): a quiet line.
//   Its context compacted ("Compacted while idle", "Context compacted"): a
//   quiet line at its time, never the person's bubble.
// - The session's replies on the left in a raised grey, nearly the whole
//   width, as Markdown (DocView).
// - The work between two things said, outside the bubbles: one quiet line
//   ("12 steps · Run the tests · 2 commits"), a chevron opening its one-line
//   steps and "Its commands and output are in Trace" (the terminal).
// - While it works, its live step at the foot: the blue dot, the Now words,
//   for how long.
// - Newest at the foot, scrolled to it on open; older pages load when
//   scrolled to the top; "This session began on <date>" at the start.
// - Live: the newest pages are read again when the hub's row for the session
//   changes, and every few seconds while it works; it stays at the foot when
//   it was there, else where it was. What the person sends shows at once,
//   until the transcript's own copy of it arrives.

import AppKit

final class DeskChat: NSObject {
    let key: String
    private weak var hub: HubClient?
    /// The items, oldest first (pages joined).
    private(set) var items: [[String: Any]] = []
    /// The cursor of the oldest page read (nil once the transcript's start is read, or before the first page).
    private(set) var oldest: String?
    private(set) var reachedStart = false
    private(set) var began: String?
    private(set) var loaded = false
    private(set) var error: String?
    private(set) var olderLoading = false
    private var fetching = false, again = false
    /// What the person sent from here, shown at once until the transcript holds it: their words and what they added
    /// (each file's name, size and type, a picture's own copy as `local`).
    private(set) var pending: [(text: String, at: Date, files: [[String: Any]])] = []
    /// The steps lines opened, by item id.
    private(set) var openSteps: Set<String> = []
    /// The commands' outputs opened whole (Show all), by item id.
    private(set) var openRuns: Set<String> = []
    /// What Ravenry sent for the person, opened whole under its bubble, by item id.
    private(set) var openSent: Set<String> = []
    /// For the self-test: each sent prompt's "Sent by Ravenry", and its whole text while open, by item id.
    private(set) var sentTags: [String: RButton] = [:]
    private(set) var sentFull: [String: NSView] = [:]
    /// For the self-test: each command's block and its Show all, by item id.
    private(set) var runBlocks: [String: Box] = [:]
    private(set) var runMore: [String: RButton] = [:]
    /// For the self-test: each command's output lines, by item id.
    private(set) var runBodies: [String: NSTextField] = [:]
    /// The running commands' state words, with when each began: their time kept current while they run.
    private var runningWords: [(NSTextField, Date)] = []
    let view = DeskChatView()
    /// Its session's title, as VoiceOver names the chat ("Jump feel: its chat"); set by the panel that shows it.
    var title: String? { didSet { if title != oldValue { nameView() } } }
    /// The chat's width in the panel (its rows'): the panel's 560 less its padding and the scroller's room.
    var width: CGFloat = 512
    /// What the panel around it does: Trace for this session, another session's chat, a picture shown larger.
    var onTrace: (() -> Void)?
    /// A session id: its key when it is on the Desk (its chat can open), else nil.
    var keyOf: ((String) -> String?)?
    var onEarlier: ((String) -> Void)?
    /// A screenshot pressed: its copy as drawn here, and its URL (the whole picture, read for the larger view).
    /// `rec`: an answered pick's own "Recommended B, you took it" (its letter, its words), said under the picture.
    var onPicture: ((NSImage, String?, (letter: String, words: String)?) -> Void)?
    /// Read again every few seconds while the session works and the chat is shown.
    var working = false { didSet { if working != oldValue { retime() } } }
    var active = false { didSet { if active != oldValue { retime() } } }
    /// Its chat is not there yet but comes (the hub's `soon`): read again every 2 s until it is.
    private var soon = false { didSet { if soon != oldValue { retime() } } }
    private var timer: Timer?
    private var rowSig = ""
    private var signature = ""
    /// Where the next read of what is new starts (the hub's `next`, GET /api/desk/chat?tail=): nil before a first read.
    private(set) var next: String?
    private var pulling = false, pullAgain = false
    /// Each item's row as last drawn, with what it was drawn from: an item that did not change keeps its row.
    private var drawn: [String: (sig: String, item: NSDictionary, view: NSView)] = [:]
    /// The row being drawn, for `drawn`.
    private var drawing: (id: String, sig: String, item: NSDictionary)?
    /// The item ids drawn so far: a new one fades in under them.
    private var shownIds: Set<String> = []
    private var shownPending = 0
    /// For the self-test: the item rows drawn anew (not kept) by the last draw.
    private(set) var builtLast: [String] = []
    /// What was sent from here, by when (a pending message's `at`): on its way, typed (the mark goes), or refused.
    private var marks: [Date: (state: SendState, why: String?, retry: (() -> Void)?)] = [:]
    /// Refused for his own half-typed words in its prompt: those words cleared, then this sent (Clear it and send).
    private var clears: [Date: () -> Void] = [:]
    enum SendState { case sending, typed, failed, waits }
    /// Since Send, until its live step or its reply comes: its live row says Thinking.
    private(set) var thinkingSince: Date?
    private var thinkQuiet = 0
    /// The live row's "for 12 s" and when its time counts from, kept current every second.
    private var liveFor: (NSTextField, String)?
    private var clock: Timer?
    /// The first draw scrolls to the last reply (Read it all), else to the foot.
    private var firstScroll: FirstScroll = .foot
    enum FirstScroll { case foot, lastReply, done }
    /// A page the self-test draws in place of the hub's.
    var pinned: [String: Any]? { didSet { if let p = pinned { take(p, older: false); render(force: true) } else if oldValue != nil { refresh() } } }

    /// For the self-test: rows and bubbles by item id, the steps lines, their Trace links, the pictures.
    private(set) var rows: [String: NSView] = [:]
    private(set) var order: [String] = []
    private(set) var bubbles: [String: Box] = [:]
    private(set) var stepLines: [String: DeskPress] = [:]
    private(set) var traceLinks: [String: RButton] = [:]
    private(set) var thumbs: [String: DeskThumb] = [:]
    /// The machine the session runs on, nil on this Mac (the hub's page says it, docs/REMOTE.md).
    private(set) var machine: String?
    /// Its machine asleep or not answering (docs/REMOTE.md, F4): the state the chat ends with (the Desk's row, newer
    /// than the page), whether a turn ran when it went, and his words that wait for it (the hub's, each { text, at,
    /// why }). Wait and Try again now there go to `onAway` ("wait", "unwait", "retry").
    private(set) var away: DeskAway?
    private var awayWorking = false, awayBusy = false
    private(set) var waiting: [[String: Any]] = []
    var onAway: ((String) -> Void)?
    /// For the self-test: the state's card and its buttons, his words that wait.
    private(set) var awayCard: Box?
    private(set) var awayButtons: [String: RButton] = [:]
    private(set) var waitRows: [NSView] = []
    /// The files a reply carries (a session on another machine): their cards and Open and Download, by "<item>:<n>".
    private(set) var fileCards: [String: Box] = [:]
    private(set) var fileOpen: [String: RButton] = [:]
    private(set) var fileSave: [String: RButton] = [:]
    private(set) var fileSub: [String: NSTextField] = [:]
    private(set) var earlierLink: RButton?
    @Capped private(set) var log: [String] = []
    private(set) var reads: [String] = []

    init(key: String, hub: HubClient?, lastReply: Bool = false) {
        self.key = key
        self.hub = hub
        firstScroll = lastReply ? .lastReply : .foot
        super.init()
        view.onScrolled = { [weak self] in self?.scrolled() }
        view.setAccessibilityElement(true)
        view.setAccessibilityRole(.group)
    }

    deinit { timer?.invalidate(); clock?.invalidate() }

    /// The background work's line and rows drawn in its bubble, by key (DeskBgWork.swift), for the self-test.
    private(set) var bgPresses: [String: DeskPress] = [:]
    /// A first reply written after this time (an agent's result) to scroll to, once.
    private var scrollAfter: String?
    /// Scrolled to the first reply written at or after `iso` (a background agent's result), else to the last one.
    func showAfter(_ iso: String) {
        scrollAfter = iso
        firstScroll = .lastReply
        if loaded { applyFirstScroll() }
    }

    /// Open again (its panel opened once more): to the foot, or to the last reply. Not in a window (its panel about to
    /// be drawn again): scrolled once it is placed and laid out (`placed`), never laid out here first at its old place.
    func reopen(lastReply: Bool) {
        firstScroll = lastReply ? .lastReply : .foot
        if loaded, view.window != nil { applyFirstScroll() }
        refresh()
    }

    /// In its panel, laid out: its first scroll if it is still to do.
    func placed() { if loaded, firstScroll != .done { applyFirstScroll() } }

    // MARK: reading

    private static let allowed: CharacterSet = { var c = CharacterSet.alphanumerics; c.insert(charactersIn: "-._~/:"); return c }()
    static func q(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: allowed) ?? s }
    static let pageLimit = 40

    /// A past conversation's, by its id: read whole from its history, nothing new comes (NewDeskPast.swift).
    var past: String?
    /// The agent and its model, said over its messages on the new Desk; told once drawn, for the card that hugs it.
    var agent: (kind: String?, model: String?) = (nil, nil)
    var onLaid: (() -> Void)?
    private func path(before: String?) -> String {
        if let id = past { return "/api/conversations/chat?sessionId=\(DeskChat.q(id))&limit=\(DeskChat.pageLimit)" + (before.map { "&before=\(DeskChat.q($0))" } ?? "") }
        return livePath(before: before)
    }
    private func picturePath(_ ref: String) -> String {
        past.map { "/api/conversations/chat/image?sessionId=\(DeskChat.q($0))&ref=\(DeskChat.q(ref))" } ?? "/api/desk/chat/image?key=\(DeskChat.q(key))&ref=\(DeskChat.q(ref))"
    }
    private func livePath(before: String?) -> String {
        "/api/desk/chat?key=\(DeskChat.q(key))&limit=\(DeskChat.pageLimit)" + (before.map { "&before=\(DeskChat.q($0))" } ?? "")
    }

    /// The hub's row for the session changed (or a new state came): its newest pages read again when it did.
    func stateChanged(_ sig: String, working w: Bool) {
        working = w
        guard sig != rowSig else { return }
        rowSig = sig
        refresh()
    }

    /// The newest pages read again, back to the oldest page shown (whole exchanges, so the cursors stay good). Once
    /// read, only what is new (pull).
    func refresh() {
        guard pinned == nil else { return }
        if loaded, next != nil, !fetching { pull(); return }
        if fetching { again = true; return }
        guard let hub else { return }
        fetching = true
        let stop: Int? = loaded ? (reachedStart ? 0 : oldest.flatMap { Int($0) }) : nil
        var acc: [[String: Any]] = []
        var newest: String?
        func step(_ before: String?) {
            let p = path(before: before)
            reads.append(p)
            hub.getChat(p) { [weak self] code, j in
                guard let self else { return }
                guard code == 200, let its = j["items"] as? [[String: Any]] else {
                    self.fetching = false
                    self.soon = !self.loaded && j["soon"] as? Bool ?? false
                    if !self.loaded { self.error = j["error"] as? String ?? t("desk.chatCantRead"); self.render(force: true) }
                    self.log.append("read \(code)")
                    if self.again { self.again = false; self.refresh() }
                    return
                }
                if before == nil {
                    newest = self.past == nil ? j["next"] as? String : nil; self.next = newest
                    // Its machine, and while it is away the state and the words that wait (docs/REMOTE.md): a read
                    // again says them as the first read does (they came only with the first read and what is new).
                    if let m = j["machine"] as? String, !m.isEmpty { self.machine = m }
                    self.takeAway(j)
                }
                acc = its + acc
                let b = j["before"] as? String
                if let s = j["began"] as? String { self.began = s }
                let more: Bool
                if b == nil { more = false } else if let stop, let n = Int(b!), n > stop { more = true } else { more = false }
                if more { step(b); return }
                self.fetching = false
                self.soon = false
                self.items = acc
                self.reachedStart = b == nil
                self.oldest = b
                self.error = nil
                self.loaded = true
                self.dropPending()
                self.settleThinking(read: true)
                self.log.append("read \(acc.count) items\(self.reachedStart ? ", from the start" : "")")
                self.render()
                if self.again { self.again = false; self.refresh() }
            }
        }
        step(nil)
    }

    /// The page before the oldest shown, put above it.
    func loadOlder() {
        guard pinned == nil, loaded, !reachedStart, !olderLoading, !fetching, let cur = oldest, let hub else { return }
        olderLoading = true
        render()
        let p = path(before: cur)
        reads.append(p)
        hub.get(p) { [weak self] code, j in
            guard let self else { return }
            self.olderLoading = false
            // A newer read replaced the pages meanwhile: this page may no longer join them.
            guard self.oldest == cur, code == 200, let its = j["items"] as? [[String: Any]] else { self.log.append("older \(code)"); self.render(); return }
            self.items = its + self.items
            self.oldest = j["before"] as? String
            self.reachedStart = self.oldest == nil
            if let s = j["began"] as? String { self.began = s }
            self.log.append("older \(its.count) items")
            self.render()
        }
    }

    private func take(_ p: [String: Any], older: Bool) {
        let its = p["items"] as? [[String: Any]] ?? []
        items = older ? its + items : its
        oldest = p["before"] as? String
        reachedStart = oldest == nil
        began = p["began"] as? String ?? began
        machine = (p["machine"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? machine
        takeAway(p)
        loaded = true
        error = nil
    }

    /// The page's away and the words that wait (a session on another machine; docs/REMOTE.md, F4).
    private func takeAway(_ p: [String: Any]) {
        guard p["machine"] is String else { return }
        waiting = p["waiting"] as? [[String: Any]] ?? []
        if let a = (p["away"] as? [String: Any]).flatMap(DeskAway.init) { away = a } else if p["away"] is NSNull || p["away"] == nil { away = nil }
    }

    /// The Desk's row says its machine is away (or back): drawn at the chat's end at once, never only at the next read.
    func setAway(_ a: DeskAway?, working: Bool, busy: Bool) {
        guard a != away || working != awayWorking || busy != awayBusy else { return }
        let back = away != nil && a == nil
        away = a; awayWorking = working; awayBusy = busy
        render()
        // Back: what waited goes now; the chat reads what it writes.
        if back { refresh() }
    }

    // MARK: sending

    /// What the person sent from the panel: shown at once, until the transcript holds it.
    /// The same words sent again after they were not sent (nothing added): one bubble, kept at its place in time,
    /// Sending under it again, never a second copy under the later replies.
    func sent(_ text: String, files: [[String: Any]] = []) {
        let s = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if files.isEmpty, pending.contains(where: { $0.text == s && $0.files.isEmpty && marks[$0.at]?.state == .failed }) {
            view.stick = true
            log.append("pending again \(s)")
            render()
            for d in [1.2, 3.0] { DispatchQueue.main.asyncAfter(deadline: .now() + d) { [weak self] in self?.refresh() } }
            return
        }
        pending.append((s, Date(), files))
        view.stick = true
        log.append("pending \(text)")
        render()
        // The session reads it soon: its transcript says so.
        for d in [1.2, 3.0] { DispatchQueue.main.asyncAfter(deadline: .now() + d) { [weak self] in self?.refresh() } }
    }

    /// The send failed: the message taken back.
    func unsent(_ text: String) {
        let s = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if let i = pending.lastIndex(where: { $0.text == s }) { pending.remove(at: i) }
        render()
    }

    private func dropPending() {
        pending.removeAll { p in
            // Kept by the hub for its machine: the page's waiting words have it (or should, a few seconds on).
            let mine = DeskChat.sameWords(p.text)
            if marks[p.at]?.state == .waits { return waiting.contains { DeskChat.sameMessage(DeskChat.sameWords($0["text"] as? String ?? ""), mine) } || Date().timeIntervalSince(p.at) > 8 }
            // The transcript's own copy: the same words (DeskChat.sameWords: a command's "!" with one space after it,
            // its dashes and quotes plain), said since a minute before it was sent; or sent long ago (one not sent stays
            // until it is sent or dismissed).
            if Date().timeIntervalSince(p.at) > 600 && marks[p.at]?.state != .failed { return true }
            return items.contains { ($0["kind"] as? String) == "you"
                && (p.files.isEmpty || (($0["files"] as? [Any])?.count ?? 0) + (($0["images"] as? [Any])?.count ?? 0) >= p.files.count)
                && (When.date($0["at"] as? String).map { $0.timeIntervalSince(p.at) > -60 } ?? false)
                && DeskChat.sameMessage(DeskChat.sameWords(($0["text"] as? String) ?? ""), mine) }
        }
    }

    // MARK: live

    /// His own command on its way or still running: read again every 2 s until what it gave back comes.
    private var commandRunning: Bool {
        pending.contains { DeskChat.command($0.text) != nil } || items.contains { ($0["run"] as? [String: Any])?["state"] as? String == "running" }
    }
    private var wasRunning = false

    private func retime() {
        timer?.invalidate()
        timer = nil
        guard active, working || commandRunning || soon else { return }
        let tm = Timer(timeInterval: commandRunning || soon ? 2 : 4, repeats: true) { [weak self] _ in self?.tickRunning(); self?.refresh() }
        RunLoop.main.add(tm, forMode: .common)
        timer = tm
    }

    private func scrolled() {
        let clip = view.scroll.contentView
        if loaded, !reachedStart, clip.bounds.minY < 80, (view.scroll.documentView?.frame.height ?? 0) > clip.bounds.height { loadOlder() }
    }

    // MARK: drawing

    /// Each item's id: its kind and time, and its place among items of the same kind and time.
    static func ids(_ items: [[String: Any]]) -> [String] {
        var seen: [String: Int] = [:]
        return items.map { it in
            let base = "\(it["kind"] as? String ?? "?")@\(it["at"] as? String ?? "")"
            let n = seen[base, default: 0]
            seen[base] = n + 1
            return n == 0 ? base : "\(base)#\(n)"
        }
    }

    /// The id of the last reply shown (Read it all's place).
    var lastReplyId: String? {
        let ids = DeskChat.ids(items)
        return Array(zip(items, ids)).last { ($0.0["kind"] as? String) == "reply" }?.1
    }

    func render(force: Bool = false) {
        let sigObj: [String: Any] = ["i": items, "p": pending.map { "\($0.text)|\($0.at.timeIntervalSince1970)|\($0.files.count)" }, "o": openSteps.sorted(), "s": reachedStart, "l": olderLoading,
                                     "e": error ?? "", "b": began ?? "", "w": width, "ld": loaded,
                                     "aw": away.map { "\($0.machine)|\($0.asleep)|\($0.since ?? "")|\($0.lastNow ?? "")|\($0.waiting)|\(awayWorking)|\(awayBusy)" } ?? "",
                                     "ws": waitingAll.map { "\($0.text)|\($0.why ?? "")|\($0.files.count)" }]
        let sig = (try? JSONSerialization.data(withJSONObject: sigObj, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? UUID().uuidString
        guard force || sig != signature else { return }
        signature = sig
        let rt0 = CACurrentMediaTime()
        defer { if PerfTrace.on { PerfTrace.line(String(format: "chat render %@%@: %.1f ms, %d rows built, %d kept, width %.0f", key, force ? " forced" : "", (CACurrentMediaTime() - rt0) * 1000, builtLast.count, order.count - builtLast.count, Double(width))) } }
        let sc = view.scroll
        let wasStick = view.stick
        // The row at the top of the view and how far above the top it starts: kept in place when rows come above it.
        var anchor: (String, CGFloat)?
        if !wasStick {
            let top = sc.contentView.bounds.minY
            // An item's row (a day's line or the loading line moves or goes when a page comes above).
            for id in order where id.contains("@") || id.hasPrefix("pending#") { if let r = box(of: id), r.maxY > top { anchor = (id, r.minY - top); break } }
        }
        // A row kept from the last draw keeps what it holds for the self-test; forced (a width, a section opened), all anew.
        if force { drawn = [:] }
        let was = (bubbles, stepLines, traceLinks, thumbs, recLines, earlierLink, runBlocks, runMore, runningWords)
        rows = [:]; order = []; bubbles = [:]; stepLines = [:]; traceLinks = [:]; thumbs = [:]; recLines = [:]; earlierLink = nil
        runBlocks = [:]; runMore = [:]; runBodies = [:]; runningWords = []
        var views: [NSView] = []
        var kept: [String: NSView] = [:]
        builtLast = []
        func add(_ id: String, _ v: NSView) {
            let v = id.hasPrefix("pending#") ? withMark(id, v) : v
            rows[id] = v; order.append(id); views.append(v)
            if let d = drawing, d.id == id { drawn[id] = (d.sig, d.item, v); drawing = nil; if kept[id] == nil { builtLast.append(id) } }
        }
        // An item whose row was drawn from the same words: that row as it is (no redraw), with what it holds.
        func reuse(_ id: String, _ it: [String: Any]) -> Bool {
            let s = "\(width)|\(openSteps.contains(id))", item = it as NSDictionary
            drawing = (id, s, item)
            guard let d = drawn[id], d.sig == s, d.item.isEqual(to: it) else { return false }
            kept[id] = d.view
            let mine = { (k: String) in k == id || k.hasPrefix(id + ":") }
            for (k, v) in was.0 where mine(k) { bubbles[k] = v }
            for (k, v) in was.1 where mine(k) { stepLines[k] = v }
            for (k, v) in was.2 where mine(k) { traceLinks[k] = v }
            for (k, v) in was.3 where mine(k) { thumbs[k] = v }
            for (k, v) in was.4 where mine(k) { recLines[k] = v }
            if let e = was.5, e.isDescendant(of: d.view) { earlierLink = e }
            for (k, v) in was.6 where mine(k) { runBlocks[k] = v }
            for (k, v) in was.7 where mine(k) { runMore[k] = v }
            runningWords += was.8.filter { $0.0.isDescendant(of: d.view) }
            add(id, d.view)
            return true
        }
        if let e = error, !loaded {
            add("error", DK.text(e, 13, "tx3"))
        } else if !loaded {
            add("loading", hstack([spring(), DK.small(t("desk.chatLoading"), "tx3", 12), spring()], spacing: 0))
        } else {
            if reachedStart, let b = began, let d = When.date(b) {
                add("began", hstack([spring(), DK.small(t("desk.chatBegan", ["date": DeskChat.dayWords(d, long: true)]), "tx3", 12), spring()], spacing: 0))
            } else if olderLoading {
                add("loadingEarlier", hstack([spring(), Icon("up", "tx3", size: 10), DK.small(t("desk.chatLoadingEarlier"), "tx3", 12), spring()], spacing: 6))
            }
            let ids = DeskChat.ids(items)
            var day: String?
            func dayMark(_ at: String?) {
                guard let d = When.date(at) else { return }
                let k = DeskChat.dayKey(d)
                // The new Desk (A5): today goes without saying.
                if DeskView.newDesk, day == nil, Calendar.current.isDateInToday(d) { day = k; return }
                if k != day { day = k; add("day:\(k)", DeskChat.dayLine(DeskChat.dayWords(d, long: false))) }
            }
            // His messages not in the transcript yet (on their way, or not sent) at their place in time: when he sent
            // each, before what the session wrote after it, never below its later replies.
            let waiting = pending.enumerated().filter { marks[$0.element.at]?.state != .waits }.sorted { $0.element.at < $1.element.at }
            var wi = 0
            func pendingUntil(_ d: Date?) {
                while wi < waiting.count, d.map({ waiting[wi].element.at < $0 }) ?? false {
                    let (n, p) = waiting[wi]
                    wi += 1
                    dayMark(ISO8601DateFormatter().string(from: p.at))
                    add("pending#\(n)", youRow("pending#\(n)", ["kind": "you", "text": p.text, "at": ISO8601DateFormatter().string(from: p.at), "images": [], "files": p.files]))
                }
            }
            for (it, id) in zip(items, ids) {
                let kind = it["kind"] as? String ?? ""
                if kind != "live" { pendingUntil(When.date(it["at"] as? String)) }
                if kind != "live", kind != "steps" { dayMark(it["at"] as? String) }
                if kind != "live", reuse(id, it) { continue }
                switch kind {
                case "you": add(id, youRow(id, it))
                case "card": add(id, cardRow(id, it))
                case "reply": add(id, replyRow(id, it))
                case "steps": add(id, stepsRow(id, it))
                case "earlier": add(id, earlierRow(it))
                case "stopped": add(id, stoppedRow(it))
                case "compacted": add(id, compactedRow(it))
                case "live": continue
                default: continue
                }
            }
            pendingUntil(.distantFuture)
            if items.isEmpty && pending.isEmpty { add("empty", hstack([spring(), DK.small(t("desk.chatNothing"), "tx3", 12), spring()], spacing: 0)) }
            // Its machine away (docs/REMOTE.md, F4): the chat ends with that state, then his words that wait for it.
            awayCard = nil; awayButtons = [:]; waitRows = []
            if let a = away { add("away", awayRow(a)) }
            for (n, w) in waitingAll.enumerated() { let r = waitRow(w.text, why: w.why, files: w.files, id: "waits#\(n)"); waitRows.append(r); add("waits#\(n)", r) }
            // Its live step (or Thinking, from Send until its step or its reply comes); none while its machine is away.
            if away == nil, let live = items.last(where: { ($0["kind"] as? String) == "live" }) ?? thinkingItem, !reuse("live", live) { add("live", liveRow(live)) }
        }
        drawing = nil
        place(views, kept: kept)
        sc.documentView?.layoutSubtreeIfNeeded()
        if firstScroll != .done, loaded {
            applyFirstScroll()
        } else if wasStick {
            view.toFoot()
        } else if let (id, off) = anchor, let r = box(of: id) {
            view.scrollTo(r.minY - off)
        }
        nameView()
        onLaid?()
        if commandRunning != wasRunning { wasRunning = commandRunning; retime() }
    }

    /// Named for VoiceOver by its session's title, never the raw words "{title}: its chat"; with no title yet, its key.
    private func nameView() {
        view.setAccessibilityLabel(t("desk.chatA11y", ["title": title ?? key]))
    }

    /// The running commands' "running, 40 s", kept current.
    private func tickRunning() {
        for (l, at) in runningWords {
            let s = Int(When.now().timeIntervalSince(at))
            let w = s >= 5 ? t("desk.chatRunRunningFor", ["time": DeskChat.runFor(s)]) : t("desk.chatRunRunning")
            if l.stringValue != w { l.stringValue = w }
        }
    }

    /// His own command ("! npm test" runs in its shell, "/compact" in Claude Code): "shell", "slash", or nil for words.
    static func command(_ text: String) -> String? {
        let w = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if w.hasPrefix("!"), w.dropFirst().contains(where: { !$0.isWhitespace }) { return "shell" }
        if w.hasPrefix("/"), let c = w.dropFirst().first, !c.isWhitespace, c != "/" { return "slash" }
        return nil
    }

    /// Whether his message as sent and one of the chat's are the same (sameWords): a long one also when the chat's is
    /// its start, as the hub gives his message's first 16 KB (chat.mjs YOU_MAX; app.js chatSameWords on the phone). A
    /// long text pasted otherwise stayed a second bubble, Sending, under its own copy.
    /// `x` and `y` as sameWords gives them (a long message's own once, not for each of the chat's).
    static func sameMessage(_ x: String, _ y: String) -> Bool {
        if x == y { return true }
        let (s, l) = x.utf8.count < y.utf8.count ? (x, y) : (y, x)
        return s.utf8.count >= 4000 && l.hasPrefix(s)
    }

    /// His words as sent and as the transcript keeps them, told the same: spaces and line breaks as one space, dashes and
    /// quotes plain (a command is typed plain, the hub's plainCommand), "!" with one space after it.
    static func sameWords(_ s: String) -> String {
        var t = s.replacingOccurrences(of: "\u{2014}", with: "--").replacingOccurrences(of: "\u{2013}", with: "-")
        for q in ["\u{201C}", "\u{201D}", "\u{201E}", "\u{00AB}", "\u{00BB}"] { t = t.replacingOccurrences(of: q, with: "\"") }
        for q in ["\u{2018}", "\u{2019}", "\u{201A}"] { t = t.replacingOccurrences(of: q, with: "'") }
        t = t.components(separatedBy: .whitespacesAndNewlines).filter { !$0.isEmpty }.joined(separator: " ")
        if t.hasPrefix("!") { t = "! " + t.dropFirst().trimmingCharacters(in: .whitespaces) }
        return t
    }

    /// How long a command has run: "40 s", "3 min", "1 h 5 min".
    static func runFor(_ s: Int) -> String {
        let m = s / 60, h = m / 60
        return s < 60 ? "\(s) s" : m < 60 ? "\(m) min" : "\(h) h" + (m % 60 > 0 ? " \(m % 60) min" : "")
    }

    private func applyFirstScroll() {
        view.scroll.documentView?.layoutSubtreeIfNeeded()
        // An agent's result asked for: the first reply written once it reported.
        if let a = scrollAfter.flatMap({ When.date($0) }), let id = zip(items, DeskChat.ids(items)).first(where: { ($0.0["kind"] as? String) == "reply" && (When.date($0.0["at"] as? String) ?? .distantPast) >= a.addingTimeInterval(-1) })?.1, let r = box(of: id) {
            scrollAfter = nil
            view.scrollTo(r.minY - 4)
            let clip = view.scroll.contentView
            view.stick = clip.bounds.maxY >= (view.scroll.documentView?.frame.height ?? 0) - 24
        } else if firstScroll == .lastReply, let id = lastReplyId, let r = box(of: id) {
            view.scrollTo(r.minY - 4)
            let clip = view.scroll.contentView
            view.stick = clip.bounds.maxY >= (view.scroll.documentView?.frame.height ?? 0) - 24
        } else {
            view.toFoot()
        }
        firstScroll = .done
    }

    /// A row's place in the chat's document (top down; its stack counts from the foot).
    func box(of id: String) -> NSRect? {
        guard let v = rows[id], let doc = view.scroll.documentView else { return nil }
        return v.convert(v.bounds, to: doc)
    }

    /// Where it is scrolled, for the self-test: its foot in view.
    var atFoot: Bool {
        let clip = view.scroll.contentView
        return clip.bounds.maxY >= (view.scroll.documentView?.frame.height ?? 0) - 24
    }

    // MARK: as a chat app (2026-12-01: "The chat feels a bit sluggish ... it should feel like a real chat app")

    /// What is new since the last read (GET /api/desk/chat?tail=<next>, told by the hub's events stream as the session
    /// writes): the newest exchanges from the one read last, in place of its own from there. A tail the hub no longer
    /// knows (its transcript replaced), or a hub that reads no tails, reads it all again.
    func pull() {
        guard pinned == nil, loaded, let from = next, let hub else { return }
        if pulling || fetching { pullAgain = true; return }
        pulling = true
        let p = "/api/desk/chat?key=\(DeskChat.q(key))&limit=\(DeskChat.pageLimit)&tail=\(DeskChat.q(from))"
        reads.append(p)
        let t0 = Date()
        hub.getChat(p) { [weak self] code, j in
            guard let self else { return }
            self.pulling = false
            if code == 200, j["tail"] as? Bool == true, let its = j["items"] as? [[String: Any]] {
                self.take(tail: its, j)
                self.log.append("pulled \(its.count) items in \(Int(Date().timeIntervalSince(t0) * 1000)) ms")
            } else {
                self.log.append("pull \(code)")
                if code == 200 || code == 400 { self.next = nil; self.refresh() }
            }
            if self.pullAgain { self.pullAgain = false; self.pull() }
        }
    }

    /// A tail read joined to what is shown: the items from before where it starts kept, its own after them.
    private func take(tail its: [[String: Any]], _ j: [String: Any]) {
        if let s = j["began"] as? String { began = s }
        if let m = j["machine"] as? String, !m.isEmpty { machine = m }
        takeAway(j)
        if j["reset"] as? Bool == true {
            items = its
            oldest = j["before"] as? String
            reachedStart = oldest == nil
        } else {
            let lo = Int(j["before"] as? String ?? "0") ?? 0
            let xOf = { (it: [String: Any]) in (it["x"] as? NSNumber)?.intValue }
            var keep = items.filter { xOf($0).map { $0 < lo } ?? true }
            // What has no exchange of its own after the last kept (the live item, a card answered on the board) goes too.
            while let l = keep.last, xOf(l) == nil { keep.removeLast() }
            let had = Set(keep.compactMap { $0["checkpoint"] as? String })
            items = keep + its.filter { !(($0["from"] as? String) == "board" && had.contains($0["checkpoint"] as? String ?? "")) }
            if keep.isEmpty && j["before"] is NSNull { reachedStart = true; oldest = nil }
        }
        next = j["next"] as? String ?? next
        error = nil
        dropPending()
        settleThinking(read: true)
        render()
    }

    /// The rows in the chat's column: only what changed goes in or out, a row kept stays as it is drawn; an item new
    /// under what was shown fades in (not on the first draw, nor a page read above, nor the transcript's own copy of
    /// what was just sent, which takes its place).
    private func place(_ views: [NSView], kept: [String: NSView]) {
        let sc = view.scroll, st = sc.stack
        let now = st.arrangedSubviews
        if now.count != views.count || zip(now, views).contains(where: { $0 !== $1 }) {
            let y = sc.contentView.bounds.origin.y
            let want = Set(views.map { ObjectIdentifier($0) })
            for v in now where !want.contains(ObjectIdentifier(v)) { st.removeArrangedSubview(v); v.removeFromSuperview() }
            let ins = st.edgeInsets
            for (i, v) in views.enumerated() {
                let cur = st.arrangedSubviews
                if i < cur.count, cur[i] === v { continue }
                if v.superview === st { st.removeArrangedSubview(v); st.insertArrangedSubview(v, at: i); continue }
                v.translatesAutoresizingMaskIntoConstraints = false
                st.insertArrangedSubview(v, at: i)
                v.widthAnchor.constraint(equalTo: st.widthAnchor, constant: -(ins.left + ins.right)).isActive = true
            }
            st.layoutSubtreeIfNeeded()
            sc.contentView.scroll(to: NSPoint(x: 0, y: min(y, max(0, (sc.documentView?.frame.height ?? 0) - sc.contentView.bounds.height))))
            sc.reflectScrolledClipView(sc.contentView)
            Hover.recheck(in: sc.contentView)
        }
        let taken = pending.count < shownPending
        // What came while it was open; the whole chat read for the first time is there at once.
        if shownIds.contains(where: { $0.contains("@") }), !Motion.reduced {
            let last = order.lastIndex { shownIds.contains($0) } ?? -1
            for (i, id) in order.enumerated() where i > last && kept[id] == nil && !shownIds.contains(id) && (id.contains("@") || id == "live") {
                if taken && id.hasPrefix("you@") { continue }
                if let v = rows[id] { DeskChat.fadeIn(v) }
            }
        }
        shownIds.formUnion(order)
        shownPending = pending.count
        let ids = Set(order)
        drawn = drawn.filter { ids.contains($0.key) }
        // The live row's time, counted every second.
        liveFor = rows["live"].flatMap { r in (items.last { ($0["kind"] as? String) == "live" } ?? thinkingItem).flatMap { $0["at"] as? String }.flatMap { at in DeskChat.forLabel(in: r, at).map { ($0, at) } } }
        tickLive()
        if liveFor != nil, clock == nil {
            // Not under his keys (Typing.now): the next second's tick says it.
            let tm = Timer(timeInterval: 1, repeats: true) { [weak self] _ in if !Typing.now { self?.tickLive() } }
            RunLoop.main.add(tm, forMode: .common)
            clock = tm
        } else if liveFor == nil { clock?.invalidate(); clock = nil }
    }

    static func fadeIn(_ v: NSView) {
        v.alphaValue = 0
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.18
            ctx.timingFunction = CAMediaTimingFunction(name: .easeOut)
            v.animator().alphaValue = 1
        }
    }

    /// The live row's "for 3 min" label (DK.longAgo's words for `at`).
    private static func forLabel(in v: NSView, _ at: String) -> NSTextField? {
        let w = t("desk.forTime", ["time": DK.longAgo(at)])
        if let f = v as? NSTextField, f.stringValue == w { return f }
        for s in v.subviews { if let f = forLabel(in: s, at) { return f } }
        return nil
    }

    /// "for 12 s" under a minute, then as the Desk says it ("for 3 min").
    private func tickLive() {
        guard let (l, at) = liveFor, let d = When.date(at) else { return }
        let s = max(0, Int(When.now().timeIntervalSince(d)))
        let w = t("desk.forTime", ["time": s < 60 ? "\(s) s" : DK.longAgo(at)])
        if l.stringValue != w { l.stringValue = w }
    }

    /// While Thinking shows: the live row the hub has not sent yet, from Send.
    private var thinkingItem: [String: Any]? {
        thinkingSince.map { ["kind": "live", "text": t("talk.thinking"), "at": ISO8601DateFormatter().string(from: $0)] }
    }

    /// After a read: Thinking goes once the hub's live step or a reply after Send shows, after two reads with neither
    /// once the transcript has his words and the Desk says it is not working, or after a minute.
    private func settleThinking(read: Bool) {
        guard let since = thinkingSince else { return }
        if items.contains(where: { ($0["kind"] as? String) == "live" }) { thinkingSince = nil; return }
        let replied = items.contains { ($0["kind"] as? String) == "reply" && (When.date($0["at"] as? String).map { $0.timeIntervalSince(since) > -2 } ?? false) }
        let recorded = !pending.contains { marks[$0.at] != nil && $0.at >= since.addingTimeInterval(-0.5) }
        // Its words read and the Desk no longer says it works (a turn with no reply), a few seconds on.
        if read && recorded && !working && Date().timeIntervalSince(since) > 3 { thinkQuiet += 1 }
        if replied || thinkQuiet >= 2 || Date().timeIntervalSince(since) > 60 { thinkingSince = nil }
    }

    /// Sent from its box: his bubble (sent) says Sending under it, Thinking under that (not for his own command).
    func sending(_ text: String) {
        let s = text.trimmingCharacters(in: .whitespacesAndNewlines)
        // The bubble these words are in: one not sent before (sent again), else the newest.
        guard let p = pending.last(where: { $0.text == s && marks[$0.at]?.state == .failed }) ?? pending.last(where: { $0.text == s }) else { return }
        marks[p.at] = (.sending, nil, nil)
        clears[p.at] = nil
        if !(s.hasPrefix("!") || s.hasPrefix("/")) { thinkingSince = Date(); thinkQuiet = 0 }
        log.append("sending \(s)")
        signature = ""
        render()
    }

    /// The hub typed it: the mark goes.
    func typed(_ text: String) {
        let s = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let p = pending.last(where: { $0.text == s && marks[$0.at]?.state == .sending }) else { return }
        marks[p.at] = (.typed, nil, nil)
        log.append("typed \(s)")
        signature = ""
        render()
    }

    /// The hub keeps it for its machine (away, docs/REMOTE.md F4): drawn with the words that wait at the chat's end.
    func waits(_ text: String) {
        let s = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let p = pending.last(where: { $0.text == s && marks[$0.at]?.state == .sending }) else { return }
        marks[p.at] = (.waits, nil, nil)
        thinkingSince = nil
        log.append("waits \(s)")
        signature = ""
        render()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in self?.refresh() }
    }

    /// His words that wait for its machine: the hub's, then those it took a moment ago and the page has not yet.
    var waitingAll: [(text: String, at: String?, why: String?, files: [[String: Any]])] {
        let kept = waiting.map { (text: $0["text"] as? String ?? "", at: $0["at"] as? String, why: $0["why"] as? String, files: $0["files"] as? [[String: Any]] ?? []) }
        let just = pending.filter { p in marks[p.at]?.state == .waits && !kept.contains { DeskChat.sameMessage(DeskChat.sameWords($0.text), DeskChat.sameWords(p.text)) } }
            .map { (text: $0.text, at: Optional(ISO8601DateFormatter().string(from: $0.at)), why: Optional<String>.none, files: $0.files) }
        return kept + just
    }

    /// The hub refused it: under his bubble, why, and Try again (`retry`); when his own half-typed words in its
    /// prompt were why, Clear it and send (`clear`).
    func refused(_ text: String, why: String, clear: (() -> Void)? = nil, retry: @escaping () -> Void) {
        let s = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let p = pending.last(where: { $0.text == s && marks[$0.at]?.state == .sending }) else { return }
        marks[p.at] = (.failed, why, retry)
        clears[p.at] = clear
        thinkingSince = nil
        log.append("refused \(s): \(why)")
        signature = ""
        render()
    }

    /// A bubble not sent, dismissed (its x): gone from the chat, its words no longer waiting.
    func dismiss(at: Date) {
        guard let i = pending.firstIndex(where: { $0.at == at }), marks[at]?.state == .failed else { return }
        log.append("dismissed \(pending[i].text)")
        pending.remove(at: i)
        marks[at] = nil
        clears[at] = nil
        signature = ""
        render()
    }

    /// His bubble on its way: Sending under it while the hub types it; refused, why in red, Try again, and its x
    /// that dismisses it; his own half-typed words in its prompt the cause, Clear it and send.
    private func withMark(_ id: String, _ v: NSView) -> NSView {
        guard let n = Int(id.dropFirst("pending#".count)), n < pending.count, let m = marks[pending[n].at], m.state != .typed else { return v }
        let at = pending[n].at
        let line: NSView
        if m.state == .failed {
            let again = RButton(t("notice.tryAgain"), .link) { [weak self] in
                guard let self, let r = self.marks[at]?.retry else { return }
                self.marks[at] = (.sending, nil, nil)
                self.log.append("try again \(self.pending.first { $0.at == at }?.text ?? "")")
                self.signature = ""
                self.render()
                r()
            }.sizedText(12)
            let x = RButton(t("desk.chatDismiss"), .icon, small: true, icon: "close") { [weak self] in self?.dismiss(at: at) }
            x.iconView?.tint = "bad"
            let clear = clears[at].map { go in
                RButton(t("desk.chatClearSend"), .link) { [weak self] in
                    guard let self else { return }
                    self.marks[at] = (.sending, nil, nil)
                    self.clears[at] = nil
                    self.log.append("clear and send \(self.pending.first { $0.at == at }?.text ?? "")")
                    self.signature = ""
                    self.render()
                    go()
                }.sizedText(12)
            }
            let why = para(t("desk.chatNotSent", ["why": m.why ?? ""]), "bad", 12, maxW: youMax - (clear == nil ? 110 : 220))
            line = hstack([spring(), x, why, clear, again], spacing: 5)
        } else {
            line = hstack([spring(), DK.small(t("desk.chatSending"), "tx3", 11.5)], spacing: 0)
        }
        line.setAccessibilityElement(true)
        line.setAccessibilityLabel(m.state == .failed ? t("desk.chatNotSent", ["why": m.why ?? ""]) : t("desk.chatSending"))
        return vstack([v, line], spacing: 3)
    }

    // MARK: its machine away

    /// The state at the chat's end (the asleep picture A): its mark, "studio Mac went to sleep at 14:02, during a turn."
    /// bold, then what it did last and what happens now; Wait and Try again now under it. Purple when asleep, red when
    /// it does not answer.
    private func awayRow(_ a: DeskAway) -> NSView {
        let head = a.asleep ? t(awayWorking ? "desk.awayChatAsleepTurn" : "desk.awayChatAsleep", ["machine": a.machine, "time": When.clock(a.since)])
                            : t("desk.awayChatSilent", ["machine": a.machine, "time": When.clock(a.since)])
        let rest = [a.asleep ? nil : t("desk.awayChatMayWork"), a.lastNow.map { t("desk.awayChatLastSeen", ["now": $0]) },
                    a.asleep && awayWorking ? t("desk.awayChatTurnGoesOn") : t("desk.awayChatWordsWait")].compactMap { $0 }.joined(separator: " ")
        let words = NSMutableAttributedString(string: head + " ", attributes: [.font: Fonts.pt(13.5, .semibold), .foregroundColor: Design.color("tx")])
        words.append(NSAttributedString(string: rest, attributes: [.font: Fonts.pt(13.5), .foregroundColor: Design.color("tx2")]))
        let l = label("", Fonts.pt(13.5), "tx2", lines: 0, select: true)
        l.attributedStringValue = words
        l.preferredMaxLayoutWidth = width - 70
        l.setContentCompressionResistancePriority(.required, for: .vertical)
        let wait = RButton(t(a.waiting ? "desk.awayWaiting" : a.asleep ? "desk.awayWaitAsleep" : "desk.awayWait"), a.waiting ? .quiet : .normal, small: true) { [weak self] in
            self?.log.append("away \(a.waiting ? "unwait" : "wait")"); self?.onAway?(a.waiting ? "unwait" : "wait")
        }
        wait.lead = a.waiting ? "check" : "bell"
        if a.waiting { wait.toolTip = t("desk.awayWaitingTip") } else if a.asleep { wait.fillToken = "wait"; wait.titleColor = "wait" }
        let retry = RButton(t(awayBusy ? "desk.awayTrying" : "desk.awayRetry"), .normal, small: true) { [weak self] in self?.log.append("away retry"); self?.onAway?("retry") }
        retry.lead = "again"
        retry.isEnabled = !awayBusy
        for b in [wait, retry] { b.setContentCompressionResistancePriority(.required, for: .horizontal); b.setContentHuggingPriority(.required, for: .horizontal) }
        awayButtons = ["wait": wait, "retry": retry]
        let body = vstack([l, hstack([wait, retry, spring()], spacing: 8)], spacing: 10)
        let row = hstack([vstack([Icon(a.mark, a.tint, size: 15), spring()], spacing: 0), body], spacing: 10)
        row.alignment = .top
        let b = boxed(row, fill: a.asleep ? "wait-t" : "bad-t", ring: a.tint, radius: 14, insets: NSEdgeInsets(top: 13, left: 14, bottom: 14, right: 14))
        b.ringWidth = 1
        b.setAccessibilityElement(true)
        b.setAccessibilityRole(.group)
        b.setAccessibilityLabel("\(head) \(rest)")
        awayCard = b
        return b
    }

    /// His words that wait for its machine, at the chat's end: "Waits for studio Mac, goes when it is back" (or why it was
    /// not sent yet) over his bubble, ringed in his colour.
    private func waitRow(_ text: String, why: String?, files: [[String: Any]] = [], id: String = "waits") -> NSView {
        let line = hstack([spring(), Icon("clock", "tx3", size: 11), DK.small(why.map { t("desk.awayNotYet", ["why": $0]) } ?? t("desk.awayWaits", ["machine": away?.machine ?? machine ?? ""]), "tx3", 11.5)], spacing: 5)
        // The pictures held with them (the hub's copy, or this Mac's own a moment before the hub has them); any other
        // file its name.
        var inside: [NSView?] = []
        for (n, f) in files.enumerated() {
            let name = f["name"] as? String ?? ""
            let local = f["local"] as? NSImage
            let url = f["url"] as? String
            if local != nil || (f["picture"] as? Bool == true && url != nil) {
                let th = DeskThumb(height: 120, maxWidth: max(60, youMax - 26), ring: "sep", ringWidth: 1)
                th.setAccessibilityLabel(t("desk.chatPicture", ["name": name]))
                thumbs["\(id):\(n)"] = th
                if let img = local { th.image = img } else if let u = url { load(th, u) }
                inside.append(th)
            } else {
                inside.append(hstack([DeskMark("doc", "tx2", size: 14), DK.small(name, "tx", 12.5)], spacing: 6))
            }
        }
        if !text.isEmpty { inside.append(para(text, "tx", 13.5, maxW: youMax - 26)) }
        let b = bubble(DeskChat.loose(inside, spacing: 7), his: true)
        b.ring = "you"; b.ringWidth = 1
        b.rawFill = Design.color("you").withAlphaComponent(0.1)
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.widthAnchor.constraint(lessThanOrEqualToConstant: youMax).isActive = true
        b.setAccessibilityElement(true)
        b.setAccessibilityLabel("\(t("desk.chatYou")): \(text). \(t("desk.awayWaits", ["machine": away?.machine ?? machine ?? ""]))")
        return vstack([line, hstack([spring(), b], spacing: 0)], spacing: 4)
    }

    // MARK: pieces

    static let them = "Claude"
    private var youMax: CGFloat { DeskView.newDesk ? width : round(width * 0.8) }
    /// The chat's reading width: a reply's bubble (replyRow's, the chat less the 28 at its right).
    var readMax: CGFloat { width - 28 }

    private func head(his: Bool, at: String?) -> NSView {
        let time = When.date(at).map { DeskChat.clock($0) }
        if DeskView.newDesk {
            let when = time.map { ND.fix(ND.small($0)) }
            if his { return hstack([ND.fix(ND.strong(t("nd.you"))), when, spring()], spacing: 8) }
            let k = agent.kind ?? "", said = [agent.model, time].compactMap { $0 }.joined(separator: ", ")
            return hstack([NDFirst.order.contains(k) ? Icon("agent-\(k)", "tx", size: 14) : nil, ND.fix(ND.strong(ND.agentName(agent.kind) ?? t("desk.chatThem"))), ND.fix(ND.small(said)), spring()], spacing: 8)
        }
        if his { return hstack([spring(), DK.small(t("desk.chatYou"), "you", 11.5, .semibold), time.map { DK.small($0, "tx3", 11.5) }], spacing: 5) }
        return hstack([DK.dot("tx3", 6), DK.small(t("desk.chatThem"), "tx2", 11.5, .semibold), time.map { DK.small($0, "tx3", 11.5) }, spring()], spacing: 6)
    }

    static func clock(_ d: Date) -> String {
        let f = DateFormatter(); f.locale = Locale(identifier: "en_GB"); f.dateFormat = "HH:mm"
        return f.string(from: d)
    }

    static func dayKey(_ d: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
        return "\(c.year ?? 0)-\(c.month ?? 0)-\(c.day ?? 0)"
    }

    /// "Today", "Yesterday", "Mon 24 Nov" (with the year when not this one); long: "24 Nov".
    static func dayWords(_ d: Date, long: Bool) -> String {
        let cal = Calendar.current
        if !long, cal.isDateInToday(d) { return t("desk.chatToday") }
        if !long, cal.isDateInYesterday(d) { return t("desk.chatYesterday") }
        let f = DateFormatter(); f.locale = Locale(identifier: "en_GB")
        let thisYear = cal.component(.year, from: d) == cal.component(.year, from: When.now())
        f.dateFormat = long ? (thisYear ? "d MMM" : "d MMM yyyy") : (thisYear ? "EEE d MMM" : "EEE d MMM yyyy")
        return f.string(from: d)
    }

    static func dayLine(_ s: String) -> NSView {
        let l = Box(fill: "sep"), r = Box(fill: "sep")
        for b in [l, r] { b.translatesAutoresizingMaskIntoConstraints = false; b.heightAnchor.constraint(equalToConstant: 1).isActive = true }
        let h = hstack([l, DK.small(s, "tx3", 11.5, .semibold), r], spacing: 10)
        l.widthAnchor.constraint(equalTo: r.widthAnchor).isActive = true
        return h
    }

    /// A bubble: the person's in their tint, the session's a raised grey.
    private func bubble(_ content: NSView, his: Bool) -> Box {
        // The new Desk (A5): the words flat under who said them, no bubble.
        if DeskView.newDesk { return boxed(content, fill: nil, radius: 0, insets: NSEdgeInsetsZero) }
        let b = boxed(content, fill: his ? nil : "card2", radius: 14, insets: NSEdgeInsets(top: 9, left: 13, bottom: 10, right: 13))
        if his { b.rawFill = Design.color("you").withAlphaComponent(0.17) }
        return b
    }

    /// Words that wrap at `maxW` and are no wider than they need (a bubble hugs them).
    private func para(_ s: String, _ c: String, _ size: CGFloat, _ w: NSFont.Weight = .regular, maxW: CGFloat) -> NSTextField {
        let l = label(s, Fonts.pt(size, w), c, lines: 0, select: true)
        l.preferredMaxLayoutWidth = maxW
        l.setContentCompressionResistancePriority(.required, for: .vertical)
        l.setContentHuggingPriority(.defaultHigh, for: .horizontal)
        l.widthAnchor.constraint(lessThanOrEqualToConstant: maxW).isActive = true
        return l
    }

    /// A column whose rows keep their own widths (inside a bubble that hugs them).
    static func loose(_ views: [NSView?], spacing: CGFloat) -> NSStackView {
        let s = NSStackView(views: views.compactMap { $0 })
        s.orientation = .vertical
        s.alignment = .leading
        s.spacing = spacing
        s.translatesAutoresizingMaskIntoConstraints = false
        s.setHuggingPriority(.defaultHigh, for: .horizontal)
        return s
    }

    /// The person's message: their words, screenshots and the files they sent from a chat in their bubble, on the
    /// right: a picture small and whole (from the hub by its ref, or its own copy while on its way), any other file
    /// its mark, name and size (the attach picture A).
    private func youRow(_ id: String, _ it: [String: Any]) -> NSView {
        let text = (it["text"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let files = it["files"] as? [[String: Any]] ?? []
        let isPic = { (f: [String: Any]) in (f["type"] as? String ?? "").hasPrefix("image/") && (f["ref"] is String || f["local"] is NSImage) }
        let pics = (it["images"] as? [[String: Any]] ?? []).map { p -> [String: Any] in var q = p; q["shot"] = true; return q } + files.filter(isPic)
        let others = files.filter { !isPic($0) }
        var inside: [NSView?] = []
        if !pics.isEmpty {
            let h: CGFloat = pics.count == 1 ? 150 : 112
            let each = pics.count == 1 ? youMax - 26 : (youMax - 26 - CGFloat(pics.count - 1) * 6) / CGFloat(pics.count)
            let ts = pics.enumerated().map { n, p -> NSView? in
                let th = DeskThumb(height: h, maxWidth: max(60, each), ring: "sep", ringWidth: 1)
                th.setAccessibilityLabel(p["shot"] as? Bool == true ? t("desk.chatScreenshot") : t("desk.chatPicture", ["name": p["name"] as? String ?? ""]))
                th.toolTip = t("desk.chatShowLarger")
                thumbs["\(id):\(n)"] = th
                if let img = p["local"] as? NSImage {
                    th.image = img
                    th.onPress = { [weak self] in self?.log.append("picture \(id):\(n)"); self?.onPicture?(img, nil, nil) }
                } else {
                    let u = picturePath(p["ref"] as? String ?? "")
                    th.onPress = { [weak self, weak th] in if let img = th?.image { self?.log.append("picture \(id):\(n)"); self?.onPicture?(img, u, nil) } }
                    load(th, u)
                }
                return th
            }
            inside.append(hstack(ts, spacing: 6))
        }
        for f in others {
            let size = (f["size"] as? NSNumber).map { ByteCountFormatter.string(fromByteCount: $0.int64Value, countStyle: .file) }
            let name = label(f["name"] as? String ?? "", Fonts.pt(12.5, .medium), "tx")
            name.lineBreakMode = .byTruncatingMiddle
            name.widthAnchor.constraint(lessThanOrEqualToConstant: youMax - 110).isActive = true
            inside.append(hstack([DeskMark("doc", "tx2", size: 14), name, size.map { DK.small($0, "tx3", 11.5) }], spacing: 6))
        }
        // His own command, monospace as he typed it; on its way (pending) it runs from Send on.
        let pend = id.hasPrefix("pending#")
        let cmd = it["shell"] as? Bool == true ? "shell" : it["slash"] as? Bool == true ? "slash" : pend ? DeskChat.command(text) : nil
        let run = it["run"] as? [String: Any] ?? (pend && cmd != nil ? ["state": "running"] : nil)
        if !text.isEmpty {
            let w = para(cmd == "shell" && pend ? "! " + text.dropFirst().trimmingCharacters(in: .whitespaces) : text, "tx", DeskView.newDesk ? 14 : 13.5, maxW: DeskView.newDesk ? youMax : youMax - 26)
            if cmd != nil { w.font = NSFont.monospacedSystemFont(ofSize: 13, weight: .regular) }
            inside.append(w)
        }
        // Sent to a session on another machine: his pictures and files went there, beside its work (the files picture A).
        if let m = machine, !files.isEmpty, !pend {
            inside.append(hstack([Icon("check", "tx3", size: 11), DK.small(t("desk.sentToMachine", ["machine": m]), "tx3", 11.5)], spacing: 5))
        }
        let b = bubble(DeskChat.loose(inside, spacing: 7), his: true)
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.widthAnchor.constraint(lessThanOrEqualToConstant: youMax).isActive = true
        b.setAccessibilityElement(true)
        // A prompt Ravenry sent for him (hub/server/sentby.mjs): his words or what he did in the bubble, "Sent by
        // Ravenry" under it; the hub's own line (auto) said as Ravenry's.
        let sent = it["sent"] as? [String: Any]
        let auto = sent?["auto"] as? Bool == true
        let who = auto ? t("desk.chatRavenry") : t("desk.chatYou")
        b.setAccessibilityLabel(sent != nil ? t("desk.chatSentA11y", ["who": who, "said": text]) : "\(t("desk.chatYou")): \(text.isEmpty ? (pics.first?["shot"] as? Bool == true ? t("desk.chatScreenshot") : files.compactMap { $0["name"] as? String }.joined(separator: ", ")) : text)")
        bubbles[id] = b
        let under = cmd != nil && run != nil ? hstack([spring(), runRow(id, it, run!, slash: cmd == "slash", text: text)], spacing: 0) : nil
        let top = auto ? hstack([spring(), DK.small(who, "tx2", 11.5, .semibold), When.date(it["at"] as? String).map { DK.small(DeskChat.clock($0), "tx3", 11.5) }], spacing: 5) : head(his: true, at: it["at"] as? String)
        return vstack([top, DeskView.newDesk ? hstack([b, spring()], spacing: 0) : hstack([spring(), b], spacing: 0), sent.map { sentRow(id, $0) }, under], spacing: 4)
    }

    /// "Sent by Ravenry" under a prompt Ravenry sent for him, small and quiet; pressed, the whole text it sent opens
    /// under it in a quiet box, pressed again it folds.
    private func sentRow(_ id: String, _ s: [String: Any]) -> NSView {
        let open = openSent.contains(id)
        let tag = RButton(t("desk.chatSentBy"), .link) { [weak self] in self?.toggleSent(id) }.sizedText(11.5)
        tag.titleColor = "tx3"
        tag.toolTip = t(open ? "desk.chatSentHide" : "desk.chatSentShow")
        tag.setAccessibilityLabel(t(open ? "desk.chatSentHide" : "desk.chatSentShow"))
        sentTags[id] = tag
        var rows: [NSView?] = [hstack([spring(), tag, Icon(open ? "up" : "down", "tx3", size: 9)], spacing: 3)]
        if open {
            let full = para(s["full"] as? String ?? "", "tx2", 12.5, maxW: youMax - 22)
            let box = boxed(full, fill: nil, ring: "sep", radius: 10, insets: NSEdgeInsets(top: 7, left: 10, bottom: 8, right: 10))
            box.setContentHuggingPriority(.required, for: .horizontal)
            box.widthAnchor.constraint(lessThanOrEqualToConstant: youMax).isActive = true
            sentFull[id] = box
            rows.append(hstack([spring(), box], spacing: 0))
        } else { sentFull[id] = nil }
        return vstack(rows, spacing: 4)
    }

    func toggleSent(_ id: String) {
        if openSent.contains(id) { openSent.remove(id) } else { openSent.insert(id) }
        log.append("sent \(openSent.contains(id) ? "open" : "folded") \(id)")
        render(force: true)
    }

    /// The lines a command's output shows folded, before Show all.
    static let runLines = 8

    /// What his own command gave back, under his "! command" or "/command" (2026-12-01: "Sending a ! has no feedback in
    /// the new chat"): one compact monospace block, its state first (running with the live dot and for how long, ok,
    /// "ok, no output", failed with its exit code when known; a slash command's "/compact ran"), then its first lines,
    /// its errors in the failure colour, "Show all N lines" opening the rest in place.
    private func runRow(_ id: String, _ it: [String: Any], _ run: [String: Any], slash: Bool, text: String) -> NSView {
        let state = run["state"] as? String ?? "ok"
        let name = slash ? String(text.split(separator: " ").first ?? "") : ""
        let split = { (s: String?, err: Bool) -> [(String, Bool)] in (s ?? "").isEmpty ? [] : s!.components(separatedBy: "\n").map { ($0, err) } }
        let lines = split(run["out"] as? String, false) + split(run["err"] as? String, true)
        let n = (run["lines"] as? NSNumber)?.intValue ?? lines.count
        let word: String, color: String, mark: NSView
        switch state {
        case "running":
            let since = When.date(it["at"] as? String) ?? When.now()
            let s = Int(When.now().timeIntervalSince(since))
            word = slash ? t("desk.chatSlashRunning", ["name": name]) : s >= 5 ? t("desk.chatRunRunningFor", ["time": DeskChat.runFor(s)]) : t("desk.chatRunRunning")
            color = "work"; mark = DK.live(6)
        case "failed":
            let code = (run["code"] as? NSNumber)?.intValue
            word = slash ? t("desk.chatSlashFailed", ["name": name]) : code.map { t("desk.chatRunFailedCode", ["code": "\($0)"]) } ?? t("desk.chatRunFailed")
            color = "bad"; mark = Icon("close", "bad", size: 10)
        default:
            word = slash ? t("desk.chatSlashRan", ["name": name]) : n > 0 ? t("desk.chatRunOk") : t("desk.chatRunOkEmpty")
            color = "ok"; mark = fixedLabel("\u{2713}", NSFont.monospacedSystemFont(ofSize: 12, weight: .bold), "ok")
        }
        // The chat's reading width (a reply's bubble), whatever the command's length (2026-12-03: "is it normal the
        // width is compressed?", the box as narrow as his Show all, its lines broken every 13 characters): its lines
        // wrapped only there, between words, as a reply's code block wraps at its width.
        let maxW = readMax - 20
        let headL = fixedLabel(word, NSFont.monospacedSystemFont(ofSize: 12, weight: .semibold), color)
        if state == "running", !slash { runningWords.append((headL, When.date(it["at"] as? String) ?? When.now())) }
        // Its output's Copy (CodeCopy.swift), as a code block's: every line it gave, not only those shown.
        let copy = lines.isEmpty ? nil : CodeCopy.button { lines.map(\.0).joined(separator: "\n") }
        var rows: [NSView?] = [hstack([mark, headL, copy.map { _ in spring() }, copy], spacing: 6)]
        let open = openRuns.contains(id)
        let shown = open ? lines : Array(lines.prefix(DeskChat.runLines))
        if !shown.isEmpty {
            let mono = NSFont.monospacedSystemFont(ofSize: 12, weight: .regular)
            let ps = NSMutableParagraphStyle(); ps.lineSpacing = 2; ps.lineBreakMode = .byWordWrapping
            let s = NSMutableAttributedString()
            for (k, l) in shown.enumerated() {
                s.append(NSAttributedString(string: (k > 0 ? "\n" : "") + l.0, attributes: [.font: mono, .foregroundColor: Design.color(l.1 ? "bad" : "tx"), .paragraphStyle: ps]))
            }
            let body = para(" ", "tx", 12, maxW: maxW)
            body.attributedStringValue = s
            body.lineBreakMode = .byWordWrapping
            body.widthAnchor.constraint(equalToConstant: maxW).isActive = true
            runBodies[id] = body
            rows.append(body)
        }
        if open, run["cut"] as? Bool == true { rows.append(DK.small(t("desk.chatRunCut"), "tx3", 11.5)) }
        if lines.count > DeskChat.runLines {
            let more = RButton(open ? t("desk.chatRunShowLess") : t("desk.chatRunShowAll", ["n": "\(max(n, lines.count))"]), .link) { [weak self] in self?.toggleRun(id) }.sizedText(12)
            runMore[id] = more
            rows.append(more)
        }
        let b = boxed(DeskChat.loose(rows, spacing: 5), fill: "card", ring: "sep", radius: 10, insets: NSEdgeInsets(top: 7, left: 10, bottom: 8, right: 10))
        b.widthAnchor.constraint(equalToConstant: readMax).isActive = true
        b.setAccessibilityElement(true)
        b.setAccessibilityLabel(t("desk.chatRunA11y", ["cmd": text, "state": word]))
        copy?.hover(over: b)
        runBlocks[id] = b
        return b
    }

    func toggleRun(_ id: String) {
        if openRuns.contains(id) { openRuns.remove(id) } else { openRuns.insert(id) }
        log.append("run \(openRuns.contains(id) ? "open" : "folded") \(id)")
        render(force: true)
    }

    /// Claude Code compacted its context here (at rest: "Compacted while idle"): one quiet line at its time.
    private func compactedRow(_ it: [String: Any]) -> NSView {
        let words = t((it["idle"] as? Bool ?? false) ? "desk.chatCompactedIdle" : "desk.chatCompacted")
        let time = When.date(it["at"] as? String).map { DeskChat.clock($0) }
        let r = hstack([DK.small(words, "tx3", 12), time.map { DK.small($0, "tx3", 12) }, spring()], spacing: 5)
        r.setAccessibilityElement(true)
        r.setAccessibilityLabel(words)
        return r
    }

    /// A turn the person stopped (Esc in its terminal, Stop here): one quiet line, after what it did.
    private func stoppedRow(_ it: [String: Any]) -> NSView {
        let time = When.date(it["at"] as? String).map { DeskChat.clock($0) }
        let r = hstack([Icon("close", "tx3", size: 9), DK.small(t("desk.chatStopped"), "tx3", 12), time.map { DK.small($0, "tx3", 12) }, spring()], spacing: 5)
        r.setAccessibilityElement(true)
        r.setAccessibilityLabel(t("desk.chatStopped"))
        return r
    }

    /// The recommended lines of the answered cards shown, by item, for the self-test.
    var recLines: [String: NSView] = [:]

    /// A card the person answered (a line Ravenry typed for them, or answered on the board): their side, labelled.
    private func cardRow(_ id: String, _ it: [String: Any]) -> NSView {
        let kind = it["card"] as? String ?? "ask"
        let declined = it["declined"] as? Bool ?? false
        let answer = (it["answer"] as? String).flatMap { $0.isEmpty ? nil : $0 }
        let note = (it["note"] as? String).flatMap { $0.isEmpty ? nil : $0 }
        let labelKey: String
        switch kind {
        case "pick": labelKey = "desk.chatOnPick"
        case "doneWhen": labelKey = "desk.chatDoneWhenAsk"
        case "plan": labelKey = "desk.chatPlanCard"
        default: labelKey = "desk.chatOnCard"
        }
        var inside: [NSView?] = [hstack([Icon(kind == "pick" ? "pick" : "ask", "you", size: 11), DK.small(t(labelKey), "you", 11.5, .medium)], spacing: 5)]
        // The pick's chosen picture, when the hub's store still has the card: the words beside it. A pick answered in
        // words (the hub's `said`) chose none: its words alone, as an ask's are, even words that match a label.
        let said = it["said"] as? Bool ?? false
        let picked: (cp: String, n: Int)? = {
            guard kind == "pick", !declined, !said, let cp = it["checkpoint"] as? String, let vs = it["variants"] as? [[String: Any]], let a = answer,
                  let n = vs.firstIndex(where: { ($0["label"] as? String) == a }) else { return nil }
            return (cp, n)
        }()
        let textW = youMax - 26 - (picked == nil ? 0 : 130)
        var words: [NSView?] = []
        if declined {
            words.append(para(t("desk.chatDeclined"), "tx", 15, .semibold, maxW: textW))
        } else if kind == "secret" {
            words.append(para(t("desk.chatSecretGiven"), "tx", 13.5, .semibold, maxW: textW))
        } else if kind == "doneWhen" {
            words.append(para(t("desk.chatDoneWhenAsked"), "tx", 13.5, maxW: textW))
        } else if kind == "plan" {
            words.append(para(t("desk.chatPlanSet", ["title": it["title"] as? String ?? ""]), "tx", 13.5, maxW: textW))
        } else if let a = answer {
            let big = a.count <= 40
            words.append(para(a, "tx", big ? 17 : 13.5, big ? .bold : .regular, maxW: textW))
        }
        if let n = note, kind != "secret" { words.append(para(n, "tx2", 12.5, maxW: textW)) }
        // The option the agent recommended (the recommended mark picture B): "Recommended B, you took it" or "you chose C",
        // its letter on a blue tile.
        var recSaid: (letter: String, words: String)?
        if let rec = it["recommended"] as? [String: Any], let lead = rec["lead"] as? String {
            let s = NSMutableAttributedString(string: lead, attributes: [.font: Fonts.pt(12.5), .foregroundColor: Design.color("tx2")])
            if let you = rec["you"] as? String, !you.isEmpty { s.append(NSAttributedString(string: ", " + you, attributes: [.font: Fonts.pt(12.5, .semibold), .foregroundColor: Design.color("tx")])) }
            // Its words whole, wrapping at the bubble's width, never cut: the bubble grows to them.
            let l = para(s.string, "tx2", 12.5, maxW: textW - 25)
            l.attributedStringValue = s
            l.setContentCompressionResistancePriority(.init(751), for: .horizontal)
            recSaid = (rec["letter"] as? String ?? "", s.string)
            let line = hstack([DeskRecTile(rec["letter"] as? String ?? "", side: 18), l], spacing: 7)
            line.alignment = .top
            line.setContentCompressionResistancePriority(.init(751), for: .horizontal)
            line.setAccessibilityElement(true)
            line.setAccessibilityLabel(s.string)
            recLines[id] = line
            words.append(line)
        }
        // The pick's chosen picture, ringed, when the hub's store still has the card.
        var thumb: DeskThumb?
        if let (cp, n) = picked, let a = answer {
            let th = DeskThumb(height: 64, maxWidth: 120, ring: "you", ringWidth: 1.5)
            th.setAccessibilityLabel(t("desk.chatPicked", ["label": a]))
            th.toolTip = t("desk.chatShowLarger")
            let u = "/api/checkpoints/\(DeskChat.q(cp))/variants/\(n)"
            th.onPress = { [weak self, weak th] in if let img = th?.image { self?.log.append("picture \(id)"); self?.onPicture?(img, u, recSaid) } }
            thumbs["\(id):picked"] = th
            load(th, u)
            thumb = th
        }
        // The words keep their width beside the picture (wrapped at textW), never cut to "...".
        for w in words { w?.setContentCompressionResistancePriority(.init(751), for: .horizontal) }
        let wv = DeskChat.loose(words, spacing: 3)
        if let th = thumb {
            let row = hstack([th, wv], spacing: 10)
            row.alignment = .top
            inside.append(row)
        } else { inside.append(wv) }
        let b = bubble(DeskChat.loose(inside, spacing: 7), his: true)
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.widthAnchor.constraint(lessThanOrEqualToConstant: youMax).isActive = true
        b.setAccessibilityElement(true)
        b.setAccessibilityLabel([t(labelKey), declined ? t("desk.chatDeclined") : answer, note].compactMap { $0 }.joined(separator: ", "))
        bubbles[id] = b
        return vstack([head(his: true, at: it["at"] as? String), hstack([spring(), b], spacing: 0)], spacing: 4)
    }

    /// The session's reply: Markdown in a grey bubble on the left, nearly the whole width.
    private func replyRow(_ id: String, _ it: [String: Any]) -> NSView {
        let md = it["text"] as? String ?? ""
        let doc = DocView(md, dir: NSHomeDirectory(), canTick: false, size: DeskView.newDesk ? 14 : 13, outline: false)
        var inside: [NSView?] = [doc]
        if it["cut"] as? Bool == true { inside.append(DK.small(t("desk.chatReplyCut"), "tx3", 12)) }
        let b = bubble(vstack(inside, spacing: 6), his: false)
        b.setAccessibilityElement(true)
        b.setAccessibilityLabel("\(t("desk.chatThem")): \(doc.text.string)")
        bubbles[id] = b
        // The files it made on its machine (docs/REMOTE.md, the files picture A): under the reply, a picture drawn, any
        // file with Open and Download.
        let files = (it["files"] as? [[String: Any]] ?? []).enumerated().map { n, f in fileCard("\(id):\(n)", f) }
        return vstack([head(his: false, at: it["at"] as? String), vstack([b] + files, spacing: 8, insets: NSEdgeInsets(top: 0, left: 0, bottom: 0, right: 28))], spacing: 4)
    }

    /// The widest a reply's file card is drawn.
    private var fileMax: CGFloat { min(width - 28, 560) }

    /// A file a reply made there: a picture drawn whole with its name, size and machine under it, Open (shown larger
    /// over the Desk) and Download; any other file its kind's mark, name, size and machine, Open (its own app) and
    /// Download (to Downloads). The bytes come through the hub (GET /api/desk/file), fetched there by its daemon.
    private func fileCard(_ k: String, _ f: [String: Any]) -> NSView {
        let name = f["name"] as? String ?? ""
        let url = f["url"] as? String ?? ""
        let picture = f["picture"] as? Bool == true
        let m = f["machine"] as? String ?? machine ?? ""
        let size = (f["size"] as? NSNumber).map { ByteCountFormatter.string(fromByteCount: $0.int64Value, countStyle: .file) }
        // A picture's size in pixels first (the files inline picture A: "2880 × 1800 · 2.1 MB · on studio Mac").
        let px: String? = { guard let w = (f["width"] as? NSNumber)?.intValue, let h = (f["height"] as? NSNumber)?.intValue else { return nil }; return t("desk.filePixels", ["w": "\(w)", "h": "\(h)"]) }()
        let sub = label([px, size, m.isEmpty ? nil : t("desk.fileOnMachine", ["machine": m])].compactMap { $0 }.joined(separator: " \u{00B7} "), Fonts.pt(12), "tx3")
        fileSub[k] = sub
        let nameL = label(name, Fonts.pt(13.5, .semibold), "tx")
        nameL.lineBreakMode = .byTruncatingMiddle
        nameL.toolTip = f["short"] as? String ?? name
        let open = RButton(t("desk.fileOpen"), .normal, small: true) { [weak self] in self?.openFile(k, url: url, name: name, picture: picture) }
        open.lead = "act-window"
        open.setAccessibilityLabel(t("desk.fileOpenA11y", ["name": name]))
        let save = RButton(t("desk.fileDownload"), .ghost, small: true) { [weak self] in self?.saveFile(k, url: url, name: name) }
        save.lead = "download"
        save.setAccessibilityLabel(t("desk.fileDownloadA11y", ["name": name]))
        // Their words whole: the name gives way, never a button.
        for b in [open, save] { b.setContentCompressionResistancePriority(.required, for: .horizontal); b.setContentHuggingPriority(.required, for: .horizontal) }
        // Its name and what it is keep their width while the card has the room (cut before the buttons, never before the spring).
        nameL.setContentCompressionResistancePriority(.init(690), for: .horizontal)
        sub.setContentCompressionResistancePriority(.init(700), for: .horizontal)
        fileOpen[k] = open
        fileSave[k] = save
        let words = vstack([nameL, sub], spacing: 2)
        let card: Box
        if picture {
            // The card's whole width, its height from the picture's shape (at most 380).
            let th = DeskThumb(height: 380, maxWidth: fileMax - 4, ring: "sep", ringWidth: 0)
            th.setAccessibilityLabel(t("desk.chatPicture", ["name": name]))
            th.toolTip = t("desk.chatShowLarger")
            thumbs[k] = th
            th.onPress = { [weak self] in self?.openFile(k, url: url, name: name, picture: true) }
            if let hub, let img = hub.picture(url, side: 900, { [weak self, weak th] img in
                guard let th else { return }
                if let img { th.image = img } else { th.failed = true }
                self?.view.keep()
            }) { th.image = img }
            reads.append(url)
            let foot = hstack([words, spring(), open, save], spacing: 8, insets: NSEdgeInsets(top: 8, left: 12, bottom: 10, right: 10))
            card = boxed(vstack([th, foot], spacing: 0), fill: "card2", ring: "sep", radius: 12, insets: NSEdgeInsetsZero)
            card.layer?.masksToBounds = true
        } else {
            let ext = RemoteFiles.badge(name)
            let badge = boxed(fixedLabel(ext, Fonts.pt(10.5, .bold), ext == "PDF" ? "bad" : "tx2"), fill: "card", radius: 7, insets: NSEdgeInsets(top: 11, left: 8, bottom: 11, right: 8))
            card = boxed(hstack([badge, words, spring(), open, save], spacing: 10), fill: "card2", ring: "sep", radius: 12, insets: NSEdgeInsets(top: 10, left: 10, bottom: 10, right: 10))
        }
        card.ringWidth = 1
        card.widthAnchor.constraint(lessThanOrEqualToConstant: fileMax).isActive = true
        card.setAccessibilityElement(true)
        card.setAccessibilityRole(.group)
        card.setAccessibilityLabel([name, sub.stringValue].joined(separator: ", "))
        fileCards[k] = card
        return card
    }

    /// Open: a picture shown larger over the Desk (its whole copy); any other file read through the hub into a folder
    /// of this Mac's temporary files and opened in its own app (RemoteFiles.swift).
    func openFile(_ k: String, url: String, name: String, picture: Bool) {
        log.append("open file \(k)")
        if picture, let th = thumbs[k], let img = th.image { onPicture?(img, url, nil); return }
        RemoteFiles.open(hub, url: url, name: name) { [weak self] p in if let p { self?.log.append("opened \(p)") } else { self?.noFile(k) } }
    }

    /// Download: the file read through the hub and saved in Downloads (a name taken there gets " 2"); the button says
    /// it was saved for a moment.
    func saveFile(_ k: String, url: String, name: String) {
        log.append("download file \(k)")
        RemoteFiles.save(hub, url: url, name: name) { [weak self] p in
            guard let self else { return }
            guard let p else { self.noFile(k); return }
            self.log.append("saved \(p)")
            guard let b = self.fileSave[k] else { return }
            b.setTitle(t("desk.fileSaved"))
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak b] in b?.setTitle(t("desk.fileDownload")) }
        }
    }

    private func noFile(_ k: String) {
        log.append("no file \(k)")
        fileSub[k]?.stringValue = t("desk.fileNotFetched", ["machine": machine ?? ""])
        fileSub[k]?.textColor = Design.color("bad")
    }


    /// "12 steps · Run the tests · 2 commits": the work between two things said, one quiet line; open, its steps.
    static func stepsWords(_ it: [String: Any]) -> String {
        let n = (it["count"] as? NSNumber)?.intValue ?? 0
        var parts = [n == 1 ? t("desk.chatStepOne") : t("desk.chatSteps", ["n": "\(n)"])]
        if let w = it["what"] as? String, !w.isEmpty { parts.append(w) }
        let c = (it["commits"] as? NSNumber)?.intValue ?? 0
        if c > 0 { parts.append(c == 1 ? t("desk.chatOneCommit") : t("desk.chatCommits", ["n": "\(c)"])) }
        let a = (it["agents"] as? NSNumber)?.intValue ?? 0
        if a > 0 { parts.append(a == 1 ? t("desk.chatStartedAgent") : t("desk.chatStartedAgents", ["n": "\(a)"])) }
        return parts.joined(separator: " \u{00B7} ")
    }

    private func stepsRow(_ id: String, _ it: [String: Any]) -> NSView {
        let open = openSteps.contains(id)
        let words = DeskChat.stepsWords(it)
        let line = hstack([Icon(open ? "down" : "chevron", "tx3", size: 10), yields(label(words, Fonts.pt(12, .medium), "tx3")), spring()], spacing: 6)
        let press = DeskPress()
        press.addSubview(line)
        NSLayoutConstraint.activate([line.leadingAnchor.constraint(equalTo: press.leadingAnchor, constant: 2), line.trailingAnchor.constraint(equalTo: press.trailingAnchor),
                                     line.topAnchor.constraint(equalTo: press.topAnchor, constant: 2), line.bottomAnchor.constraint(equalTo: press.bottomAnchor, constant: -2)])
        press.translatesAutoresizingMaskIntoConstraints = false
        press.key = id
        press.onPress = { [weak self] in self?.toggle(id) }
        press.setAccessibilityElement(true)
        press.setAccessibilityRole(.button)
        press.setAccessibilityLabel(words)
        stepLines[id] = press
        guard open else { return press }
        var rows: [NSView?] = []
        if let more = (it["more"] as? NSNumber)?.intValue, more > 0 { rows.append(DK.small(t("desk.chatStepsMore", ["n": "\(more)"]), "tx3", 12)) }
        for l in it["lines"] as? [[String: Any]] ?? [] {
            let r = hstack([DK.small("\u{00B7}", "tx3", 12, .bold), para(l["text"] as? String ?? "", "tx3", 12, maxW: width - 40)], spacing: 7)
            r.alignment = .top
            rows.append(r)
        }
        let trace = RButton(t("desk.chatInTrace"), .link) { [weak self] in self?.log.append("trace \(self?.key ?? "")"); self?.onTrace?() }.sizedText(11.5)
        traceLinks[id] = trace
        rows.append(hstack([Icon("shell", "tx3", size: 10), trace, spring()], spacing: 5))
        let list = boxed(vstack(rows, spacing: 4), fill: nil, radius: 0, insets: NSEdgeInsets(top: 2, left: 14, bottom: 2, right: 0))
        let rule = Box(fill: "sep")
        rule.translatesAutoresizingMaskIntoConstraints = false
        list.addSubview(rule)
        NSLayoutConstraint.activate([rule.leadingAnchor.constraint(equalTo: list.leadingAnchor, constant: 4), rule.widthAnchor.constraint(equalToConstant: 1.5),
                                     rule.topAnchor.constraint(equalTo: list.topAnchor), rule.bottomAnchor.constraint(equalTo: list.bottomAnchor)])
        return vstack([press, list], spacing: 6)
    }

    func toggle(_ id: String) {
        if openSteps.contains(id) { openSteps.remove(id) } else { openSteps.insert(id) }
        log.append("steps \(openSteps.contains(id) ? "open" : "closed") \(id)")
        // Opening the last steps line at the foot keeps the foot in view; else the place is kept.
        render()
    }

    /// The session a hand-off opened from: its chat when that session is on the Desk, else plain words.
    private func earlierRow(_ it: [String: Any]) -> NSView {
        let words = t("desk.chatEarlier")
        if let sid = it["sessionId"] as? String, let k = keyOf?(sid) {
            let b = RButton(words, .link) { [weak self] in self?.log.append("earlier \(k)"); self?.onEarlier?(k) }.sizedText(12.5)
            earlierLink = b
            return hstack([Icon("act-handoff", "tx3", size: 12), b, spring()], spacing: 6)
        }
        return hstack([Icon("act-handoff", "tx3", size: 12), DK.small(words, "tx3", 12.5), spring()], spacing: 6)
    }

    /// The step it is on, while its turn runs: the blue dot, the Now words, for how long.
    private func liveRow(_ it: [String: Any]) -> NSView {
        let words = (it["text"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? t("desk.nowWorking")
        let at = it["at"] as? String
        // Waiting on its background work (DeskBgWork.swift): what each does; pressed, the list opens in the chat.
        if let bg = BgWork(it["bg"]) {
            let k = "bubble:\(key)"
            let line = BgWorkView.line(bg, key: k) { [weak self] in self?.log.append("bg \(BgWorkView.open.contains(k) ? "open" : "close")"); self?.render(force: true) }
            bgPresses[line.key] = line
            let r = hstack([DK.live(7), line, at.map { DK.small(t("desk.forTime", ["time": DK.longAgo($0)]), "work", 12, .medium) }, spring()], spacing: 7)
            guard BgWorkView.open.contains(k) else { return r }
            var got: [String: DeskPress] = [:]
            let list = BgWorkView.list(bg, key: k, rows: &got) { [weak self] item in self?.log.append("bg result \(item.id)"); if let a = item.resultAt ?? item.endAt { self?.showAfter(a) } }
            for (kk, p) in got { bgPresses[kk] = p }
            return vstack([r, vstack([list], insets: NSEdgeInsets(top: 0, left: 14, bottom: 0, right: 0))], spacing: 6)
        }
        let r = hstack([DK.live(7), yields(label(words, Fonts.pt(13, .medium), "tx"), fill: false), at.map { DK.small(t("desk.forTime", ["time": DK.longAgo($0)]), "work", 12, .medium) }, spring()], spacing: 7)
        r.setAccessibilityElement(true)
        r.setAccessibilityLabel(words)
        return r
    }

    private func load(_ th: DeskThumb, _ p: String) {
        guard let hub else { return }
        reads.append(p)
        if let img = hub.picture(p, { [weak self, weak th] img in
            guard let th else { return }
            if let img { th.image = img; self?.log.append("loaded \(p)") } else { th.failed = true; self?.log.append("no picture \(p)") }
            self?.view.keep()
        }) { th.image = img }
    }
}

/// The chat's scroll view in the panel: kept at its foot while it was there, whatever comes in.
final class DeskChatView: Flipped {
    // 12 over its first line: never cut by the rule above the chat (the sweep's notes, 2026-12-01).
    let scroll = StackScroll(spacing: 14, insets: NSEdgeInsets(top: 12, left: 0, bottom: 10, right: 12))
    /// The least height it takes, whatever it holds.
    static let least: CGFloat = 100
    /// At the foot: new rows keep it there.
    var stick = true
    var onScrolled: (() -> Void)?
    private var moving = false
    private var seenSize: NSSize = .zero

    init() {
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        setContentHuggingPriority(.init(1), for: .vertical)
        setContentCompressionResistancePriority(.init(1), for: .vertical)
        scroll.translatesAutoresizingMaskIntoConstraints = false
        addSubview(scroll)
        NSLayoutConstraint.activate([scroll.leadingAnchor.constraint(equalTo: leadingAnchor), scroll.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     scroll.topAnchor.constraint(equalTo: topAnchor), scroll.bottomAnchor.constraint(equalTo: bottomAnchor),
                                     heightAnchor.constraint(greaterThanOrEqualToConstant: DeskChatView.least)])
        scroll.contentView.postsBoundsChangedNotifications = true
        NotificationCenter.default.addObserver(self, selector: #selector(scrolled), name: NSView.boundsDidChangeNotification, object: scroll.contentView)
    }
    required init?(coder: NSCoder) { fatalError() }
    deinit { NotificationCenter.default.removeObserver(self) }

    @objc private func scrolled() {
        guard !moving else { return }
        let clip = scroll.contentView
        // Made smaller or larger (the window resized), it was not scrolled: at the foot, it stays there (layout).
        let size = clip.bounds.size
        if size != seenSize { seenSize = size; if stick { needsLayout = true; onScrolled?(); return } }
        stick = clip.bounds.maxY >= (scroll.documentView?.frame.height ?? 0) - 24
        onScrolled?()
    }

    override func layout() {
        super.layout()
        if stick { toFoot() }
    }

    /// After something inside grew (a picture read): at the foot again when it was there.
    func keep() {
        scroll.documentView?.layoutSubtreeIfNeeded()
        if stick { toFoot() }
    }

    func toFoot() {
        scroll.documentView?.layoutSubtreeIfNeeded()
        let h = scroll.documentView?.frame.height ?? 0
        scrollTo(h)
        stick = true
    }

    func scrollTo(_ y: CGFloat) {
        let h = scroll.documentView?.frame.height ?? 0
        moving = true
        scroll.contentView.scroll(to: NSPoint(x: 0, y: max(0, min(y, h - scroll.contentView.bounds.height))))
        scroll.reflectScrolledClipView(scroll.contentView)
        moving = false
    }
}

/// A picture small and rounded, its whole frame shown (a pasted screenshot, a pick's chosen picture): its height set, its
/// width from the picture, at most `maxWidth`. A press shows it larger.
final class DeskThumb: Box {
    private let iv = NSImageView()
    private let h: CGFloat, maxW: CGFloat
    private var wC: NSLayoutConstraint!, hC: NSLayoutConstraint!
    var onPress: (() -> Void)?
    var failed = false { didSet { if failed { fill = "card" } } }
    var image: NSImage? {
        get { iv.image }
        set { iv.image = newValue; fit() }
    }
    init(height: CGFloat, maxWidth: CGFloat, ring: String, ringWidth: CGFloat) {
        h = height; maxW = maxWidth
        super.init(fill: "card2", ring: ring, radius: 7)
        self.ringWidth = ringWidth
        translatesAutoresizingMaskIntoConstraints = false
        iv.imageScaling = .scaleProportionallyUpOrDown
        iv.translatesAutoresizingMaskIntoConstraints = false
        iv.wantsLayer = true
        iv.layer?.cornerRadius = 6
        iv.layer?.masksToBounds = true
        addSubview(iv)
        wC = iv.widthAnchor.constraint(equalToConstant: min(maxW, round(h * 1.6)))
        hC = iv.heightAnchor.constraint(equalToConstant: h)
        NSLayoutConstraint.activate([iv.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 2), iv.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -2),
                                     iv.topAnchor.constraint(equalTo: topAnchor, constant: 2), iv.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -2), wC, hC])
        setContentHuggingPriority(.required, for: .horizontal)
        setContentCompressionResistancePriority(.required, for: .horizontal)
        setAccessibilityElement(true)
        setAccessibilityRole(.button)
    }
    required init?(coder: NSCoder) { fatalError() }
    private func fit() {
        guard let img = iv.image, img.size.height > 0 else { return }
        let ar = img.size.width / img.size.height
        var hh = h, ww = round(h * ar)
        if ww > maxW { ww = maxW; hh = round(maxW / ar) }
        wC.constant = ww; hC.constant = hh
    }
    override func mouseDown(with e: NSEvent) {}
    override func mouseUp(with e: NSEvent) { if bounds.contains(convert(e.locationInWindow, from: nil)) { onPress?() } }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func resetCursorRects() { if image != nil { addCursorRect(bounds, cursor: .pointingHand) } }
    override func accessibilityPerformPress() -> Bool { onPress?(); return true }
    override func hitTest(_ p: NSPoint) -> NSView? { frame.contains(p) ? self : nil }
    func press() { onPress?() }
}

/// A picture shown larger over the Desk (a screenshot in the chat): fitted, a press anywhere or Esc closes it.
final class DeskPictureView: Box {
    let iv = NSImageView()
    var onClose: (() -> Void)?
    init(_ img: NSImage) {
        super.init(fill: nil, radius: 0)
        rawFill = NSColor.black.withAlphaComponent(0.72)
        iv.image = img
        iv.imageScaling = .scaleProportionallyDown
        iv.wantsLayer = true
        iv.layer?.cornerRadius = 8
        iv.layer?.masksToBounds = true
        addSubview(iv)
        let close = RButton(t("desk.chatPictureClose"), .icon, small: true, icon: "close") { [weak self] in self?.onClose?() }
        close.translatesAutoresizingMaskIntoConstraints = false
        addSubview(close)
        NSLayoutConstraint.activate([close.topAnchor.constraint(equalTo: topAnchor, constant: 18), close.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -18)])
        setAccessibilityElement(true)
        setAccessibilityRole(.image)
        setAccessibilityLabel(t("desk.chatScreenshot"))
    }
    required init?(coder: NSCoder) { fatalError() }
    /// An answered pick's picture: "Recommended B, you took it" under it, B on its blue tile, as on the chat's card.
    func say(rec: (letter: String, words: String)) {
        let l = label(rec.words, Fonts.pt(13, .semibold), "")
        l.textColor = .white
        let row = hstack([DeskRecTile(rec.letter, side: 20), l], spacing: 8)
        addSubview(row)
        NSLayoutConstraint.activate([row.centerXAnchor.constraint(equalTo: centerXAnchor), row.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -15),
                                     row.widthAnchor.constraint(lessThanOrEqualTo: widthAnchor, constant: -40)])
    }
    /// What it shows: the thumbnail's copy at first, the whole picture once it is read (the same size in points).
    var shown: NSImage? {
        get { iv.image }
        set { iv.image = newValue; needsLayout = true }
    }
    override func layout() {
        super.layout()
        let r = bounds.insetBy(dx: 60, dy: 50)
        guard let s = iv.image?.size, s.width > 0, s.height > 0 else { iv.frame = r; return }
        let k = min(r.width / s.width, r.height / s.height, 2)
        let w = s.width * k, hh = s.height * k
        iv.frame = NSRect(x: r.midX - w / 2, y: r.midY - hh / 2, width: w, height: hh)
    }
    override func mouseDown(with e: NSEvent) {}
    override func mouseUp(with e: NSEvent) { onClose?() }
    override func scrollWheel(with e: NSEvent) {}
}
