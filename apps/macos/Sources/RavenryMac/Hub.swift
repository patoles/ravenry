// The hub: the board's server, which knows every session and what it needs.
// The window reads it as the Electron app does (apps/desktop/src/main/hub.ts):
// the server-sent events of GET /api/events, each `state` event the whole
// board, read again after a drop (every 250 ms for the first 15 s, then
// backing off to 10 s). It draws what the hub sends and decides nothing:
// the sidebar is `state.sidebar` (hub/server/sidebar.mjs), a checkpoint's
// words its `words` (hub/server/cpwords.mjs), the brief's Next its
// `brief.nextParts` (hub/server/briefnext.mjs).
//
// Where it is: RAVENRY_HUB_URL, else the port the running board wrote to
// <RAVENRY_HOME or ~/.ravenry>/board.json, else 4600. A window off every
// screen (the bench, the self-tests) reads a hub only when RAVENRY_HUB_URL
// names one (a test's), never the person's.
//
// It posts only what the person clicked (an answer, Continue, Move here,
// Hand off now, Start), as the board's own page does (X-Ravenry: 1), and
// never with RAVENRY_MAC_HUB_READONLY=1. Its stream is not the app's own
// (no ?app=1): the Mac notifications stay the Electron app's.

import AppKit
import ImageIO

// MARK: the state, typed as the window reads it

struct SideMark {
    let kind: String, text: String, code: Bool, label: String?
    init(_ d: [String: Any]) {
        kind = d["kind"] as? String ?? "other"; text = d["text"] as? String ?? ""
        code = d["code"] as? Bool ?? false; label = d["label"] as? String
    }
}

struct SideRow {
    let key: String, surfaceId: String, name: String
    let assistant: String?, pct: Int?, pctWarn: Bool
    /// The model its transcript last named (hub/server/models.mjs): "Opus 5.5", "gpt-5.4"; its family alone, "Opus", "Codex".
    let model: String?, modelShort: String?
    let line: String?, mark: SideMark?, group: String, machine: String?
    /// A plain program's row (SESS-056): its state ("working", "blocked", "done", "failed") and progress, nil for a session.
    let program: (state: String, progress: Int?)?
    /// The chip's word: the model where the row is wide, its family where it is narrow, else the assistant.
    func chip(narrow: Bool) -> String? { (narrow ? modelShort ?? model : model) ?? assistant }
    init(_ d: [String: Any]) {
        key = d["key"] as? String ?? ""; surfaceId = d["surfaceId"] as? String ?? ""; name = d["name"] as? String ?? ""
        assistant = d["assistant"] as? String; pct = (d["pct"] as? NSNumber)?.intValue; pctWarn = d["pctWarn"] as? Bool ?? false
        model = d["model"] as? String; modelShort = d["modelShort"] as? String
        line = d["line"] as? String; mark = (d["mark"] as? [String: Any]).map(SideMark.init)
        group = d["group"] as? String ?? "idle"; machine = d["machine"] as? String
        let pg = d["program"] as? [String: Any]
        program = (pg?["state"] as? String).map { ($0, (pg?["progress"] as? NSNumber)?.intValue) }
    }
}

/// A plain program's status in its session (SESS-056: OSC 7501 from a build or a deploy, as the hub
/// reads it from the pane): its state, what it waits for, its progress and its own words.
struct ProgramInfo {
    let state: String, kind: String?, progress: Int?, message: String?, command: String?, app: String?
    let since: String?, folder: String?, pane: String?, held: Bool
    init?(_ d: [String: Any]?) {
        guard let d, let st = d["state"] as? String else { return nil }
        state = st; kind = d["kind"] as? String; progress = (d["progress"] as? NSNumber)?.intValue
        message = (d["message"] as? String).flatMap { $0.isEmpty ? nil : $0 }; command = d["command"] as? String; app = d["app"] as? String
        since = d["since"] as? String; folder = d["folder"] as? String; pane = d["pane"] as? String; held = d["held"] as? Bool ?? false
    }
    /// Done or failed, kept on the board until the person opens it.
    var ended: Bool { state == "done" || state == "failed" }
}

struct SideProject {
    let id: String, name: String, machine: String?
    let timeAt: String?, timeStyle: String
    let rows: [SideRow]
    /// Its folder is in one macOS has not let the board read (hub/server/access.mjs): "waiting", "denied" or "slow", and that folder ("~/Documents").
    let access: (state: String, folder: String)?
    init(_ d: [String: Any]) {
        id = d["id"] as? String ?? ""; name = d["name"] as? String ?? ""; machine = d["machine"] as? String
        let a = d["access"] as? [String: Any]
        access = (a?["state"] as? String).map { ($0, a?["folder"] as? String ?? "") }
        let t = d["time"] as? [String: Any] ?? [:]
        timeAt = t["at"] as? String; timeStyle = t["style"] as? String ?? "ago"
        rows = (d["rows"] as? [[String: Any]] ?? []).map(SideRow.init)
    }
}

struct SideSection {
    let group: String, title: String, count: Int
    let projects: [SideProject]
    init(_ d: [String: Any]) {
        group = d["group"] as? String ?? "idle"; title = d["title"] as? String ?? ""
        count = (d["count"] as? NSNumber)?.intValue ?? 0
        projects = (d["projects"] as? [[String: Any]] ?? []).map(SideProject.init)
    }
}

/// A page of the sidebar's lower nav (state.pages).
struct NavPage {
    let key: String, label: String, icon: String, number: Int?, countLabel: String?, slot: Int?, origin: String, project: String?
    /// The page's id and route (an open:page button names either), and what changes when it was read again.
    let id: String, route: String, rev: String
    init(_ d: [String: Any]) {
        id = d["id"] as? String ?? ""; route = d["route"] as? String ?? ""; rev = d["rev"] as? String ?? ""
        key = d["key"] as? String ?? ""; label = d["label"] as? String ?? ""; icon = d["icon"] as? String ?? "page"
        number = (d["number"] as? NSNumber)?.intValue; countLabel = d["countLabel"] as? String
        slot = (d["slot"] as? NSNumber)?.intValue; origin = d["origin"] as? String ?? "default"; project = d["project"] as? String
    }
}

final class HubSession {
    let raw: [String: Any]
    init(_ d: [String: Any]) { raw = d }
    func s(_ k: String) -> String? { raw[k] as? String }
    var surfaceId: String { s("surfaceId") ?? "" }
    var topic: String? { s("topic") }
    var assistant: String? { s("assistant") }
    /// "Claude Opus 5.5": the assistant and the model its transcript last named (hub/server/models.mjs), nil before it named one.
    var modelTitle: String? { s("modelTitle") }
    var state: String { s("state") ?? "" }
    var since: String? { s("since") }
    var sessionId: String? { s("sessionId") }
    var group: String { s("group") ?? "idle" }
    var machine: String? { s("machine") }
    /// Its machine asleep or not answering (docs/REMOTE.md, F4): it works there as far as anyone knows, but is not
    /// counted as working here.
    var isAway: Bool { ((raw["away"] as? [String: Any])?["how"] as? String) != nil }
    var handed: Bool { raw["handed"] as? Bool ?? false }
    var words: [String: Any] { raw["words"] as? [String: Any] ?? [:] }
    var ctx: (tokens: Double, window: Double, pct: Double)? {
        guard let c = raw["ctx"] as? [String: Any], let tk = (c["tokens"] as? NSNumber)?.doubleValue,
              let w = (c["window"] as? NSNumber)?.doubleValue, let p = (c["pct"] as? NSNumber)?.doubleValue else { return nil }
        return (tk, w, p)
    }
    /// The ravenryd pane it runs in, else nil (hub/server/sidebar.mjs paneOf).
    var pane: String? {
        if let p = raw["pane"] as? String { return p }
        if let p = raw["pane"] as? [String: Any] { return p["id"] as? String }
        let id = surfaceId
        if id.hasPrefix("ravenry:") { let p = String(id.dropFirst(8)); if p.range(of: "^p[a-z2-7]{7}$", options: .regularExpression) != nil { return p } }
        return nil
    }
    /// Its worktree (hub/docs/SESSIONS.md, Worktrees): branch, folder, baseBranch, state, merged.
    var worktree: [String: Any]? { raw["worktree"] as? [String: Any] }
    var alsoOpen: String? { (raw["alsoOpen"] as? [String: Any])?["name"] as? String }
    var movedOn: String? { (raw["movedOn"] as? [String: Any])?["name"] as? String }
    var moving: [String: Any]? { raw["moving"] as? [String: Any] }
    var outside: [String: Any]? { raw["outside"] as? [String: Any] }
    var term: String? { s("term") }
    var termName: String? { s("termName") }
    var cannot: String? { s("cannot") }
    /// false when the hub cannot read its terminal.
    var terminal: Bool? { raw["terminal"] as? Bool }
    var screen: [String] { raw["screen"] as? [String] ?? [] }
    var conversation: [[String: Any]] { raw["conversation"] as? [[String: Any]] ?? [] }
    /// Its hand-off (hub/server/handoff.mjs): Hand off now was asked and waits for a clean point.
    var handoff: [String: Any]? { raw["handoff"] as? [String: Any] }
    var handoffQueued: Bool { (handoff?["manual"] as? Bool ?? false) && !["written", "resumed"].contains(handoff?["state"] as? String ?? "") }
    /// A plain program, not an assistant (SESS-056), else nil.
    var program: ProgramInfo? { ProgramInfo(raw["program"] as? [String: Any]) }
}

/// One process of state.sessions (the hub's Sessions view, server/index.mjs
/// buildSessions): a running Claude or Codex, its memory, the group it is
/// in (use, handed, idle, left, unmapped) and whether Close may end it.
struct SessionProc {
    let raw: [String: Any]
    init(_ d: [String: Any]) { raw = d }
    var sessionId: String? { raw["sessionId"] as? String }
    var surfaceId: String? { raw["surfaceId"] as? String }
    var projectId: String? { raw["projectId"] as? String }
    var pid: Int { (raw["pid"] as? NSNumber)?.intValue ?? 0 }
    var label: String { raw["label"] as? String ?? "" }
    var line: String { raw["line"] as? String ?? "" }
    var group: String { raw["group"] as? String ?? "use" }
    var mix: String { raw["mix"] as? String ?? "idle" }
    var tag: String? { raw["tag"] as? String }
    var since: String? { raw["since"] as? String }
    var memKb: Double { (raw["memKb"] as? NSNumber)?.doubleValue ?? 0 }
    var assistant: String? { raw["assistant"] as? String }
    var folder: String? { raw["folder"] as? String }
    var unowned: Bool { raw["unowned"] as? Bool ?? false }
    var isFolder: Bool { raw["isFolder"] as? Bool ?? false }
    var closable: Bool { raw["closable"] as? Bool ?? false }
    var blocked: String? { raw["blocked"] as? String }
    /// The hub closes it: quiet long enough (or handed off, or left for you), and nothing stops it.
    var canClose: Bool { closable && sessionId != nil && ["handed", "idle", "left"].contains(group) }
    /// Why Close is not offered.
    var whyNot: String {
        if group == "use" { return t("sess.inUse") }
        return blocked ?? t("sess.cannotClose")
    }
    /// RSS in KB as "849 MB" or "10.0 GB" (1024-based, like Activity Monitor; the hub's fmtMem).
    static func mem(_ kb: Double) -> String {
        let mb = kb / 1024
        return mb < 1000 ? "\(Int(mb.rounded())) MB" : String(format: "%.1f GB", mb / 1024)
    }
}

final class HubProject {
    let raw: [String: Any]
    let sessions: [HubSession]
    init(_ d: [String: Any]) { raw = d; sessions = (d["sessions"] as? [[String: Any]] ?? []).map(HubSession.init) }
    func s(_ k: String) -> String? { raw[k] as? String }
    var id: String { s("id") ?? "" }
    var name: String { s("name") ?? id }
    var machine: String? { s("machine").flatMap { $0 == "local" ? nil : $0 } }
    var folder: String? { s("folder") }
    var folderShort: String? { s("folderShort") }
    var primary: String? { s("primary") }
    var since: String? { s("since") }
    var waitingOn: String? { s("waitingOn") }
    /// The assistant and model its checker runs on (its own, else the setting's), the model as people say it, and whether it has its own.
    var checkerAssistant: String { s("checkerAssistant") ?? "claude" }
    var checkerModel: String? { s("checkerModel") }
    var checkerModelName: String? { s("checkerModelName") }
    var checkerOwn: Bool { raw["checkerOwn"] as? Bool ?? false }
    var brief: [String: Any]? { raw["brief"] as? [String: Any] }
    var plan: [String: Any]? { raw["plan"] as? [String: Any] }
    var planGate: Bool { raw["planGate"].map { !($0 is NSNull) && ($0 as? Bool ?? true) } ?? false }
    var timeline: [[String: Any]] { raw["timeline"] as? [[String: Any]] ?? [] }
    /// The hub sends the last finished hand-off (an object with resumedAt) or null, never a Bool (PANEL-006).
    var handoffRecent: Bool { (raw["handoffRecent"] as? [String: Any]).map { !$0.isEmpty } ?? (raw["handoffRecent"] as? Bool ?? false) }
    /// What came of that hand-off's old session, as the hub says it (hub/server/handoffend.mjs): ended once the
    /// fresh one started (oldEndedAt), or kept open and why (oldKept).
    var handoffOldEnded: Bool { ((raw["handoffRecent"] as? [String: Any])?["oldEndedAt"] as? String).map { !$0.isEmpty } ?? false }
    var handoffOldKept: String? { ((raw["handoffRecent"] as? [String: Any])?["oldKept"] as? String).flatMap { $0.isEmpty ? nil : $0 } }
    /// The card's "Read by this session" line, with what came of the old session when the hub says it.
    var handoffReadLine: String? {
        guard handoffRecent else { return nil }
        if handoffOldEnded { return t("panel.readBySessionEnded") }
        if let why = handoffOldKept { return t("panel.readBySessionKept", ["why": why]) }
        return t("panel.readBySession")
    }
    /// Its main session, else its first that was not handed off.
    var mainSession: HubSession? {
        sessions.first { $0.surfaceId == primary && !$0.handed } ?? sessions.first { !$0.handed }
    }
}

final class HubState {
    let raw: [String: Any]
    let sections: [SideSection]
    let counts: [String: Int]
    let projects: [HubProject]
    let checkpoints: [[String: Any]]
    let pages: [NavPage]
    /// The pieces of work (hub/server/works.mjs, state.works): needs you first, then ready, moving, accepted.
    let works: [HubWork]
    init(_ d: [String: Any]) {
        raw = d
        Assistants.take(d)
        let sb = d["sidebar"] as? [String: Any] ?? [:]
        sections = (sb["sections"] as? [[String: Any]] ?? []).map(SideSection.init)
        counts = (sb["counts"] as? [String: Any] ?? [:]).compactMapValues { ($0 as? NSNumber)?.intValue }
        projects = (d["projects"] as? [[String: Any]] ?? []).map(HubProject.init)
        checkpoints = d["checkpoints"] as? [[String: Any]] ?? []
        pages = (d["pages"] as? [[String: Any]] ?? []).map(NavPage.init)
        works = (d["works"] as? [[String: Any]] ?? []).map(HubWork.init)
        let dk = d["desk"] as? [String: Any]
        desk = dk != nil
        deskSessions = (dk?["sessions"] as? [[String: Any]] ?? []).map(HubDeskSession.init)
        var st: [String: [String: Any]] = [:]
        for x in dk?["projects"] as? [[String: Any]] ?? [] { if let id = x["id"] as? String { st[id] = x } }
        deskStatus = st
        deskWaits = dk?["waits"] as? [[String: Any]] ?? []
        deskPlans = dk?["plans"] as? [String: String] ?? [:]
        deskCounts = (dk?["counts"] as? [String: Any] ?? [:]).compactMapValues { ($0 as? NSNumber)?.intValue }
    }
    func work(_ id: String?) -> HubWork? { id.flatMap { i in works.first { $0.id == i } } }
    /// The checker (hub/server/checker.mjs summary): on, model, modelName, models, budget, running, queued; nil from an older hub.
    var checker: [String: Any]? { raw["checker"] as? [String: Any] }
    var checkerOn: Bool { checker?["on"] as? Bool ?? false }
    /// The hub sends the Desk's live sessions (state.desk, hub/server/works.mjs deskView); an older hub does not.
    let desk: Bool
    /// The live sessions of no piece of work, each once, where the board's sidebar puts it (board: you, work, wait,
    /// idle) and drawn there as group: card, gate, calls, draft, back; moving; wait; idle, stale. A session of a piece
    /// of work only where the board says it needs you or waits on others.
    let deskSessions: [HubDeskSession]
    /// Each project's status on the Desk, by id, the sidebar's: group (you, work, wait, idle), kind (that, or quiet),
    /// n (its rows there), counts (its rows in each), rank, ready, idleSince, days.
    let deskStatus: [String: [String: Any]]
    /// Waiting on others, the sidebar's rows: project, projectName, key (nil: the project alone), title, waitingOn, since, work.
    let deskWaits: [[String: Any]]
    /// The sidebar's counts (you, work, wait, idle): the Desk says the same numbers as the board.
    let deskCounts: [String: Int]
    /// Where the Desk shows each unfinished plan, by its id (hub/server/works.mjs deskView): work, idle, stale; you or
    /// wait: on the Desk already with its session. Empty from an older hub.
    let deskPlans: [String: String]
    /// A project's rows in one of the sidebar's sections (nil: all projects).
    func deskCount(_ group: String, _ pid: String?) -> Int {
        guard let pid else { return deskCounts[group] ?? 0 }
        return ((deskStatus[pid]?["counts"] as? [String: Any])?[group] as? NSNumber)?.intValue ?? 0
    }
    func deskSession(_ key: String?) -> HubDeskSession? { key.flatMap { k in deskSessions.first { $0.key == k } } }
    var threshold: Double { ((raw["settings"] as? [String: Any])?["handoffThreshold"] as? NSNumber)?.doubleValue ?? 50 }
    /// Hand off automatically (the Settings' Hand-off tab): off, no line is drawn.
    var handoffEnabled: Bool { (raw["settings"] as? [String: Any])?["handoffEnabled"] as? Bool ?? true }
    /// state.sessions: every running assistant process, and the ones closed in the last 14 days.
    var sessionsView: [String: Any]? { raw["sessions"] as? [String: Any] }
    var sessionProcs: [SessionProc] { (sessionsView?["rows"] as? [[String: Any]] ?? []).map(SessionProc.init) }
    var sessionsIdle: Int { (sessionsView?["idleCount"] as? NSNumber)?.intValue ?? 0 }
    /// "3.1 GB" of the assistants' memory, else nil (the desktop's memoryLine).
    var memoryLine: String? {
        guard let kb = ((raw["sessions"] as? [String: Any])?["totalKb"] as? NSNumber)?.doubleValue, kb > 0 else { return nil }
        let gb = kb / 1048576
        return gb >= 1 ? String(format: "%.1f GB", gb) : "\(Int((kb / 1024).rounded())) MB"
    }
    func find(_ key: String) -> (project: HubProject, session: HubSession)? {
        for p in projects { for s in p.sessions where "\(p.id)/\(s.surfaceId)" == key { return (p, s) } }
        return nil
    }
    func project(_ id: String) -> HubProject? { projects.first { $0.id == id } }
    /// Where every client opens (hub/server/openon.mjs, NAV-009): the project of the session the
    /// person used last on any device (typed to, answered a card of, opened), else the one active last.
    var openOn: (projectId: String, key: String?, at: Date, why: String)? {
        guard let o = raw["openOn"] as? [String: Any], let pid = o["projectId"] as? String, let at = When.date(o["at"] as? String) else { return nil }
        return (pid, o["key"] as? String, at, o["why"] as? String ?? "")
    }
    /// The open checkpoint of a session: by its project and surface, else its pane (hub/server/sidebar.mjs marksOf).
    /// An open checkpoint from a pane of this computer's daemon (a shell's), the oldest first.
    func checkpoint(pane: String) -> [String: Any]? {
        checkpoints.filter { ["open", "running"].contains($0["state"] as? String ?? "") && $0["pane"] as? String == pane && $0["machine"] as? String == nil }
            .sorted { ($0["created_at"] as? String ?? "") < ($1["created_at"] as? String ?? "") }.first
    }

    func checkpoint(of p: HubProject, _ s: HubSession) -> [String: Any]? {
        let open = checkpoints.filter { ["open", "running"].contains($0["state"] as? String ?? "") }
            .sorted { ($0["created_at"] as? String ?? "") < ($1["created_at"] as? String ?? "") }
        if let c = open.first(where: { $0["projectId"] as? String == p.id && $0["surfaceId"] as? String == s.surfaceId }) { return c }
        if let pane = s.pane { return open.first { $0["pane"] as? String == pane && ($0["machine"] as? String) == (s.machine ?? p.machine) } }
        return nil
    }
}

/// A piece of work (hub/server/works.mjs finish): a plan promoted to what the
/// person manages, with its frozen done-when checks, its calls and its sessions.
struct HubWork {
    let raw: [String: Any]
    init(_ d: [String: Any]) { raw = d }
    private func s(_ k: String) -> String? { raw[k] as? String }
    var id: String { s("id") ?? "" }
    var project: String { s("project") ?? "" }
    var projectName: String { s("projectName") ?? project }
    var title: String { s("title") ?? "" }
    var outcome: String? { s("outcome") }
    /// you, ready, moving, accepted.
    var state: String { s("state") ?? "moving" }
    /// Its Now line.
    var line: String { s("line") ?? "" }
    var working: Bool { raw["working"] as? Bool ?? false }
    var startedAt: String? { s("startedAt") }
    /// When it last moved (hub/server/works.mjs): what orders Working.
    var activeAt: String? { s("activeAt") }
    var how: String { s("how") ?? "start" }
    var checks: [[String: Any]] { raw["checks"] as? [[String: Any]] ?? [] }
    var proven: Int { (raw["proven"] as? NSNumber)?.intValue ?? 0 }
    var total: Int { (raw["total"] as? NSNumber)?.intValue ?? 0 }
    var allProven: Bool { raw["allProven"] as? Bool ?? false }
    var limits: [String] { raw["limits"] as? [String] ?? [] }
    /// Its plan's gate when it waits there: n, question, short, choices, fileOnly.
    var gate: [String: Any]? { raw["gate"] as? [String: Any] }
    var calls: [String] { raw["calls"] as? [String] ?? [] }
    var sessions: [[String: Any]] { raw["sessions"] as? [[String: Any]] ?? [] }
    var liveSessions: [[String: Any]] { sessions.filter { ($0["live"] as? Bool ?? false) && ($0["mine"] as? Bool ?? false) } }
    /// Its model as people say it ("Opus 5.5"), else its short form.
    var modelShort: String? { let m = raw["model"] as? [String: Any]; return m?["name"] as? String ?? m?["short"] as? String ?? m?["title"] as? String }
    var contextPct: Int? { ((raw["context"] as? [String: Any])?["pct"] as? NSNumber)?.intValue }
    var waitsOn: (id: String?, title: String)? {
        guard let w = raw["waitsOn"] as? [String: Any], let t = w["title"] as? String else { return nil }
        return (w["id"] as? String, t)
    }
    /// The live session that drives it with another plan of its project (hub/server/works.mjs driverOf): its Desk
    /// row's key, the piece of work that session is in (nil: a session of none), its step as a line; nil when it has a
    /// session of its own, or its project none.
    var drivenBy: (key: String, work: String?, line: String)? {
        guard let d = raw["drivenBy"] as? [String: Any], let k = d["key"] as? String else { return nil }
        return (k, d["work"] as? String, d["line"] as? String ?? line)
    }
    var acceptedAt: String? { (raw["accepted"] as? [String: Any])?["at"] as? String }
    /// Done by itself (docs/CHECKER.md section 7): work done in place with nothing to merge, under Done today with
    /// Reopen, never asked to be accepted.
    var autoDone: Bool { state == "accepted" && (raw["autoDone"] as? Bool ?? false) }
    var worktreeBranch: String? { (raw["worktree"] as? [String: Any])?["branch"] as? String }
    /// Its own worktree (docs/CHECKER.md section 7: new work starts in one): own, branch, folder, name, baseBranch,
    /// state (open, merged, discarded), merged { mode, commit, proven, before, at }, undo (reopen, rollback), removed,
    /// kept { why, files, n, said }, rolledBack { revert, at }, removable; nil for one without (today's Accept).
    var ownWorktree: [String: Any]? { let w = raw["worktree"] as? [String: Any]; return (w?["own"] as? Bool ?? false) ? w : nil }
    /// The person's last Accept, Reopen, Roll back or Remove refused: { act, error, files, reason, at }.
    var refused: [String: Any]? { raw["refused"] as? [String: Any] }
    var planState: String { (raw["plan"] as? [String: Any])?["state"] as? String ?? "running" }
    /// Every call it has: its open checkpoints, and its gate.
    var callCount: Int { calls.count + (gate != nil ? 1 : 0) }
    /// The checks its checker says only the person can prove: { check, text, ask, proof, at } (hub/server/works.mjs).
    var asks: [[String: Any]] { raw["asks"] as? [[String: Any]] ?? [] }
    /// The latest checker record: { commit, at } (nil: none yet).
    var lastProof: [String: Any]? { raw["lastProof"] as? [String: Any] }
    /// Its checker's latest run (hub/server/checker.mjs viewOf): run, state (queued, running, done, over, stopped,
    /// failed), model, modelName, minutes, seconds, tokens, budget { minutes, tokens }, ahead, reason, surfaceId.
    var checker: [String: Any]? { raw["checker"] as? [String: Any] }
    /// Who makes it ready: "checker" (the setting on: the checker's records) or "worker" (its own lines).
    var gatedBy: String { s("gatedBy") ?? "worker" }
    /// Its checker queued or running.
    var checking: Bool { state == "checking" }
    /// Its rounds back to its worker (hub/server/sendback.mjs viewOf, docs/CHECKER.md step 5): round, of, at, by,
    /// typed, typedAt, error, failed, open, checks, byCheck, calls; nil with none.
    var back: [String: Any]? { raw["back"] as? [String: Any] }
    /// A failed check back with its worker.
    var sentBack: Bool { state == "back" }
    /// The failures that wait for the person after its rounds: { check, text, n, proof, reason, at, rounds }.
    var backCalls: [[String: Any]] { back?["calls"] as? [[String: Any]] ?? [] }
}

/// Work whose machine is away (hub/server/awaywork.mjs note): asleep (a Mac whose link went quiet) or not answering.
struct DeskAway: Equatable {
    let machine: String
    let asleep: Bool
    let since: String?
    let lastNow: String?
    let waiting: Bool
    let queued: Int
    init?(_ d: [String: Any]) {
        guard let m = d["machine"] as? String, let how = d["how"] as? String else { return nil }
        machine = m; asleep = how == "asleep"; since = d["since"] as? String; lastNow = (d["lastNow"] as? String).flatMap { $0.isEmpty ? nil : $0 }
        waiting = d["waiting"] as? Bool ?? false; queued = (d["queued"] as? NSNumber)?.intValue ?? 0
    }
    /// Its colour: asleep purple (the waiting token), not answering red.
    var tint: String { asleep ? "wait" : "bad" }
    var mark: String { asleep ? "moon" : "unlinked" }
}

/// A live session of no piece of work, as the Desk shows it (hub/server/works.mjs deskView).
struct HubDeskSession {
    let raw: [String: Any]
    init(_ d: [String: Any]) { raw = d }
    private func s(_ k: String) -> String? { raw[k] as? String }
    /// "<project>/<surface>", as the board keys a session.
    var key: String { s("key") ?? "" }
    var project: String { s("project") ?? "" }
    var projectName: String { s("projectName") ?? project }
    /// The machine it runs on, nil on this Mac (docs/REMOTE.md).
    var machine: String? { s("machine").flatMap { $0.isEmpty ? nil : $0 } }
    /// What kind of machine: "mac" (a screen mark on its tag) or "server" (the server mark).
    var machineKind: String? { s("machineKind") }
    /// Its machine asleep or not answering (docs/REMOTE.md, F4): how, since when, what it said last, Wait, the words
    /// waiting for it. Nil while its machine answers.
    var away: DeskAway? { (raw["away"] as? [String: Any]).flatMap(DeskAway.init) }
    var surfaceId: String { s("surfaceId") ?? "" }
    var title: String { s("title") ?? "" }
    var state: String { s("state") ?? "" }
    /// How the Desk draws it: card, gate, calls, draft, back (Needs you); moving; wait; idle, stale.
    var group: String { s("group") ?? "idle" }
    /// The board's section it sits in: you, work, wait, idle.
    var board: String { s("board") ?? "idle" }
    /// A session that finished its turn and handed back: what it said last (a recap, never a question).
    var recap: String? { s("recap").flatMap { $0.isEmpty ? nil : $0 } }
    /// And its whole last reply, as Markdown, from its transcript (nil: none read, its recap stands).
    var reply: String? { s("reply").flatMap { $0.isEmpty ? nil : $0 } }
    /// The reply was over the hub's 16 KB and is cut: the rest is in its chat.
    var replyCut: Bool { raw["replyCut"] as? Bool ?? false }
    /// The piece of work it belongs to, when it is listed all the same (it needs you, or waits on others).
    var work: String? { s("work") }
    /// A plain program waiting for you (blocked), not an assistant's session.
    var program: Bool { raw["program"] as? Bool ?? false }
    /// What its project waits on, in Waiting on others.
    var waitingOn: String? { s("waitingOn") }
    /// What it asks you, as a call: question (in its chat) or dialog (open in its tab).
    var ask: String? { s("ask") }
    var question: String? { s("question") }
    var waitsWith: String? { s("waitsWith") }
    var now: String { s("now") ?? "" }
    var since: String? { s("since") }
    var modelName: String? { (raw["model"] as? [String: Any])?["name"] as? String }
    var modelShort: String? { (raw["model"] as? [String: Any])?["short"] as? String ?? modelName }
    var contextPct: Int? { ((raw["context"] as? [String: Any])?["pct"] as? NSNumber)?.intValue }
    var contextLine: Int? { ((raw["context"] as? [String: Any])?["threshold"] as? NSNumber)?.intValue }
    var origin: (topic: String?, at: String?)? {
        guard let o = raw["origin"] as? [String: Any] else { return nil }
        return (o["topic"] as? String, o["at"] as? String)
    }
    var cards: [String] { raw["cards"] as? [String] ?? [] }
    /// The answers its call offers as buttons (hub/server/works.mjs callOptions): a question's, as words
    /// to type (`text`); a dialog's, as the option to pick (`choice`). Empty when the hub cannot tell them apart.
    var options: [(label: String, text: String?, choice: Int?, sub: String?)] {
        (raw["options"] as? [[String: Any]] ?? []).compactMap { o in
            guard let l = o["label"] as? String, !l.isEmpty else { return nil }
            return (l, o["text"] as? String, (o["choice"] as? NSNumber)?.intValue, o["sub"] as? String)
        }
    }
    /// The person's own reply half typed in its prompt (never a question): sent or cleared from the Desk.
    var draft: String? { s("draft").flatMap { $0.isEmpty ? nil : $0 } }
    /// A done-when to start from: the checks it drafted when asked (empty until it answers).
    var checks: [String] { raw["checks"] as? [String] ?? [] }
    /// The done-when it drafts when the person asks it (hub/server/checkdrafts.mjs): when it was asked, the line
    /// typed into it, and once it answered, when, its outcome and its checks. Nil: not asked.
    var drafted: DeskDraft? {
        guard let d = raw["drafted"] as? [String: Any], let a = d["askedAt"] as? String else { return nil }
        return DeskDraft(askedAt: a, line: d["line"] as? String ?? "", answeredAt: d["answeredAt"] as? String, outcome: d["outcome"] as? String, checks: d["checks"] as? [String] ?? [])
    }
    // A working session (Moving, the desk6 picture A; hub/server/works.mjs deskView, nowline.mjs, sessionsofar.mjs).
    /// When its Now line's words were written ("for 6 min"), and the tool it runs now, said under the line.
    var nowAt: String? { s("nowAt") }
    var nowTool: String? { s("nowTool").flatMap { $0.isEmpty ? nil : $0 } }
    /// What the person last asked it, in their own words (quoted short), and the card they answered after.
    var asked: DeskAsked? {
        guard let a = raw["asked"] as? [String: Any], let text = a["text"] as? String else { return nil }
        let pictures = a["pictures"] as? Int ?? 0
        guard !text.isEmpty || pictures > 0 else { return nil }
        let th = a["then"] as? [String: Any]
        return DeskAsked(text: text, pictures: pictures, at: a["at"] as? String, then: th.map {
            DeskAsked.Then(kind: $0["kind"] as? String ?? "", at: $0["at"] as? String, label: $0["label"] as? String, note: $0["note"] as? String, answer: $0["answer"] as? String, declined: $0["declined"] as? Bool ?? false)
        })
    }
    /// What it made since the person asked: its commits, the pictures it sent as a pick, the decisions it recorded.
    var made: [DeskMade] {
        (raw["made"] as? [[String: Any]] ?? []).compactMap { m in
            guard let k = m["kind"] as? String else { return nil }
            return DeskMade(kind: k, text: m["text"] as? String ?? "", hash: m["hash"] as? String, n: (m["n"] as? NSNumber)?.intValue ?? 0, at: m["at"] as? String)
        }
    }
    /// Every commit since the person asked (made lists the last few).
    var commits: Int { (raw["commits"] as? NSNumber)?.intValue ?? 0 }
    /// What it said the person does next (`ravenry next`), nil when it said nothing.
    var next: String? { ((raw["next"] as? [String: Any])?["text"] as? String).flatMap { $0.isEmpty ? nil : $0 } }
    /// It runs in a Ravenry pane: Esc there stops it (POST /api/keys).
    var canStop: Bool { raw["canStop"] as? Bool ?? false }
    /// A worker on cards at work, listed inside its piece of work (docs/WORKERS.md): the Desk draws its piece of work,
    /// never this row; its panel and its chat open from it.
    var inWork: Bool { raw["inWork"] as? Bool ?? false }
    /// A worker on a structured transport (server/workers.mjs overlay): who drives, mid-turn, the line over its box.
    var stream: [String: Any]? { raw["stream"] as? [String: Any] }
    /// Mid-turn on cards (the steer picture A): Send is Steer, Stop beside the box, its line over it; the piece of work's id.
    var steer: (line: String, work: String)? {
        guard let st = stream, (st["drive"] as? String) != "terminal", st["working"] as? Bool == true, let w = (raw["work"] as? String) ?? (st["work"] as? String) else { return nil }
        return (st["line"] as? String ?? t("desk.nowWorking"), w)
    }
}

/// The person's last message to a working session, and the card they answered after it.
struct DeskAsked {
    struct Then { let kind: String; let at: String?; let label: String?; let note: String?; let answer: String?; let declined: Bool }
    let text: String
    /// Screenshots pasted with the message, counted; the words never carry their "[Image #7]" marks.
    var pictures: Int = 0
    let at: String?
    let then: Then?
}

/// One thing a working session made since the person asked: a commit, a pick's pictures, a decision.
struct DeskMade {
    let kind: String
    let text: String
    let hash: String?
    let n: Int
    let at: String?
}

/// A done-when a session drafts for the person (state.desk, a session's row `drafted`).
struct DeskDraft: Equatable {
    let askedAt: String
    let line: String
    let answeredAt: String?
    let outcome: String?
    let checks: [String]
}

// MARK: times, said against this computer's clock (the desktop's model.ts)

enum When {
    private static let iso: ISO8601DateFormatter = { let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]; return f }()
    private static let iso2 = ISO8601DateFormatter()
    static func date(_ s: String?) -> Date? { s.flatMap { iso.date(from: $0) ?? iso2.date(from: $0) } }
    static var now: () -> Date = { Date() }
    /// "now", "4 min", "2 h", "3 d". No time, or one that does not parse: "" (never "now", 2026-11-30: the oldest
    /// idle projects read "now").
    static func ago(_ s: String?) -> String {
        guard let d = date(s) else { return "" }
        let ms = now().timeIntervalSince(d) * 1000
        guard ms >= 60000 else { return "now" }
        let m = Int(ms / 60000)
        if m < 60 { return "\(m) min" }
        let h = m / 60
        return h < 24 ? "\(h) h" : "\(h / 24) d"
    }
    /// "10:51" today, else how long ago; "" with no time.
    static func clock(_ s: String?) -> String {
        guard let d = date(s) else { return "" }
        guard Calendar.current.isDate(d, inSameDayAs: now()) else { return ago(s) }
        let c = Calendar.current.dateComponents([.hour, .minute], from: d)
        return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
    }
    /// "Mon 9 Nov, 18:04".
    static func stopped(_ s: String?) -> String {
        guard let d = date(s) else { return "" }
        let f = DateFormatter(); f.locale = Locale(identifier: "en_GB"); f.dateFormat = "EEE d MMM, HH:mm"
        return f.string(from: d)
    }
    /// "312k", "1M", "1.5M".
    static func tokens(_ n: Double) -> String {
        if n >= 1e6 { let v = n / 1e6; var s = n >= 1e7 ? String(format: "%.0f", v) : String(format: "%.1f", v); if s.hasSuffix(".0") { s.removeLast(2) }; return s + "M" }
        if n >= 1000 { return "\(Int((n / 1000).rounded()))k" }
        return "\(Int(n))"
    }
}

// MARK: the client

final class HubClient: NSObject, URLSessionDataDelegate {
    /// Where the hub is. Found through board.json (not named), it is read
    /// again at each reconnect: a hub started again on another port (PORT=4700) is followed (HUB-012).
    private(set) var base: URL?
    /// The hub was named for this run (RAVENRY_HUB_URL), not found.
    let named: Bool
    private(set) var state: HubState?
    private(set) var reachable = false
    /// How many times the stream was opened (a check sees it was never dropped).
    private(set) var streamStarts = 0
    /// The protected folder macOS is asking about while the hub waits for
    /// the answer (its 503, hub/server/access.mjs), as "~/Documents".
    private(set) var waitingFor: String?
    /// The hub answers but has not read the board yet (HUB-004): its 503
    /// "starting" on /api/state, or a first state with no generatedAt.
    private(set) var starting = false
    /// What macOS calls that folder in System Settings ("Documents"), the hub's `folder`.
    private(set) var waitingFolder: String?
    /// That folder's absolute path (the hub's `path`), for the app to ask macOS itself (AccessAsk.swift).
    private(set) var waitingPath: String?
    var onState: ((HubState) -> Void)?
    var onStatus: ((Bool) -> Void)?
    /// A Mac notification the hub asks this app to post (event: notify, on the app's stream ?app=1).
    var onNotify: (([String: Any]) -> Void)?
    /// The decision ledger changed (event: decision, { type: saved, edited or removed }).
    var onDecision: (([String: Any]) -> Void)?
    /// A chat open here whose session wrote to its transcript (event: chat, { key, size }): its chat reads what is new.
    var onChat: (([String: Any]) -> Void)?
    /// A conversation moved or is gone (stream event `talks`, hub/docs/TALKS.md).
    var onTalks: (([String: Any]) -> Void)?
    /// This app's id on the hub: with two apps (this and the Electron one), notifications go to the one focused last.
    let client = UUID().uuidString.lowercased()
    /// Every request the window sent, for the self-test: "POST /api/send".
    private(set) var sent: [String] = []
    /// Each POST's body as sent, for the self-test; a secret is kept as its length only.
    private(set) var sentBodies: [(path: String, body: [String: Any])] = []
    /// The self-test's checkpoints (sidetest.mjs --screen cards): the state's own replaced by them.
    /// The self-test's changes to each state (sidetest.mjs --screen review), and its answers to some GETs.
    var testPatch: (([String: Any]) -> [String: Any])?
    var testAnswers: [String: [String: Any]] = [:]
    /// Each POST's answer, for the self-test: its place in `sent`, the path,
    /// the status (0: no answer), and whether a test faked it (testPostAnswers).
    private(set) var answers: [(seq: Int, path: String, code: Int, faked: Bool)] = []
    /// POSTs sent and not answered yet (the self-test waits for them before it quits).
    private(set) var inFlight = 0
    /// The self-test's answers to some POSTs (sidetest.mjs --screen start): kept in sentBodies, never sent.
    var testPostAnswers: [String: (Int, [String: Any])] = [:]
    /// The self-test's: the board taken as not running where a click needs it (Try it).
    var testDown = false
    var testCheckpoints: [[String: Any]]? {
        didSet {
            guard let s = state else { return }
            var r = s.raw
            r["checkpoints"] = testCheckpoints ?? []
            if let f = testPatch { r = f(r) }
            hubRaw = r
            state = HubState(withLocal(r))
            onState?(state!)
        }
    }
    /// The last state as the hub sent it (filled for an older hub, the self-test's changes made), before this window's daemons' checkpoints.
    private(set) var hubRaw: [String: Any]?

    // MARK: the checkpoints this window's daemons hold (LocalCheckpoints.swift)

    let daemonCps = DaemonCheckpoints()
    /// The cards that closed while this window watched (LocalCheckpoints.swift ClosedCards).
    let closed = ClosedCards()
    /// The open checkpoints of the last state built, by id: one gone from the next with no word of how is asked of the hub.
    private var openSeen: [String: [String: Any]] = [:]
    /// The ids asked of the hub's recent closed ones (GET /api/checkpoints?all), once each.
    private var askedClosed = Set<String>()
    /// A daemon's checkpoint opened while the hub has sent no state yet (the board down from the start): the ids.
    var onLocal: (([String]) -> Void)?
    /// A daemon's connection by its socket, while the window has it (Workspace).
    var daemonConn: (String) -> Connection? = { _ in nil }
    /// The self-test's: the daemon's answer to checkpoint.answer replaced by this error code (forbidden, not_found).
    var testDaemonError: String?
    /// The hub's own code for a daemon's copies (OlderHub's, on the main thread only), and the words it made, by "<id>|<state>".
    private lazy var wordsJS = OlderHub()
    private var wordsMade: [String: [String: Any]] = [:]

    /// Every checkpoint this window knows: the state's (the daemons' in it), else the daemons' alone; nil when neither has said anything.
    var checkpoints: [[String: Any]]? {
        if let s = state { return s.checkpoints }
        return daemonCps.items.isEmpty ? nil : worded(daemonCps.merged([]))
    }
    func checkpoint(id: String) -> [String: Any]? { checkpoints?.first { $0["id"] as? String == id } }

    /// The card a session's panel shows: its open checkpoint, else the last
    /// that closed in its pane while this window watched (app.ts cpOfSession).
    func card(of p: HubProject, _ s: HubSession) -> [String: Any]? {
        if let c = state?.checkpoint(of: p, s) { return c }
        guard let pane = s.pane else { return nil }
        return closed.forPane(pane, machine: s.machine ?? p.machine)
    }
    /// A shell's: its open checkpoint, else the last that closed there (checkpoints.ts forPane).
    func card(pane: String) -> [String: Any]? { checkpoint(pane: pane) ?? closed.forPane(pane, machine: nil) }
    /// A loose card's (a page's run): open, else how it ended.
    func card(id: String) -> [String: Any]? {
        if let c = checkpoint(id: id), DaemonCheckpoints.isOpen(c) { return c }
        return closed.get(id) ?? checkpoint(id: id)
    }
    /// The agent in a pane reported again: the cards that closed there before go (app.ts agent.report, checkpoints.ts settle).
    func settle(pane: String, since: Date) { closed.settle(pane: pane, since: since) }
    /// An open checkpoint from a pane of this computer's daemons, the oldest first.
    func checkpoint(pane: String) -> [String: Any]? {
        (checkpoints ?? []).filter { ["open", "running"].contains($0["state"] as? String ?? "") && $0["pane"] as? String == pane && $0["machine"] as? String == nil }
            .sorted { ($0["created_at"] as? String ?? "") < ($1["created_at"] as? String ?? "") }.first
    }

    /// A checkpoint a daemon of this window reported (its list, an event), on the main thread.
    func daemonCheckpoint(_ cp: [String: Any], socket: String) {
        let opened = daemonCps.put(cp, socket: socket)
        localChanged(opened ? [cp["id"] as? String ?? ""] : [])
    }

    /// A daemon went away: its checkpoints with it.
    func dropDaemon(_ socket: String) {
        let had = daemonCps.items.count
        daemonCps.drop(socket: socket)
        if daemonCps.items.count != had { localChanged([]) }
    }

    private func localChanged(_ opened: [String]) {
        if let r = hubRaw {
            let st = HubState(withLocal(r))
            state = st
            onState?(st)
        } else {
            // The board down from the start: the daemons' alone, closed cards noted all the same.
            _ = noteClosed(worded(daemonCps.merged([])))
            onLocal?(opened.filter { !$0.isEmpty })
        }
    }

    /// The hub's state with this window's daemons' checkpoints merged in, and how the ones that closed ended.
    private func withLocal(_ raw: [String: Any]) -> [String: Any] {
        var r = raw
        let list = raw["checkpoints"] as? [[String: Any]] ?? []
        r["checkpoints"] = noteClosed(daemonCps.items.isEmpty ? list : worded(daemonCps.merged(list)))
        return r
    }

    /// Notes the checkpoints that closed (ClosedCards) and keeps them closed:
    /// a late open copy of one this window saw close is its closed copy (a
    /// checkpoint only moves on); one that was open and left the list with
    /// no word of how (answered on the phone, withdrawn, out of time, on a
    /// machine) is asked of the hub's recent closed ones (app.ts closedOnHub).
    private func noteClosed(_ list: [[String: Any]]) -> [[String: Any]] {
        var out: [[String: Any]] = []
        var openNow: [String: [String: Any]] = [:]
        var listed = Set<String>()
        for c in list {
            guard let id = c["id"] as? String else { out.append(c); continue }
            listed.insert(id)
            if DaemonCheckpoints.isOpen(c) {
                // Lost (its daemon went away) is the one closed state that opens again, when that daemon lists it again.
                if let done = closed.get(id), done["state"] as? String != "lost" { out.append(done); continue }
                openNow[id] = c
            } else if openSeen[id] != nil || closed.items[id] != nil {
                closed.saw(c)
            }
            out.append(c)
        }
        let gone = openSeen.keys.filter { !listed.contains($0) && closed.items[$0] == nil && !askedClosed.contains($0) }
        openSeen = openNow
        if !gone.isEmpty { askClosed(Array(gone)) }
        return out
    }

    private func askClosed(_ ids: [String]) {
        askedClosed.formUnion(ids)
        guard base != nil else { return }
        get("/api/checkpoints?all") { [weak self] code, j in
            guard let self, code == 200 else { return }
            var any = false
            for cp in j["checkpoints"] as? [[String: Any]] ?? [] where ids.contains(cp["id"] as? String ?? "") {
                if self.closed.saw(cp) { any = true }
            }
            if any { self.localChanged([]) }
        }
    }

    /// A closed copy an answer returned (the hub's, worded): its card says how it ended at once.
    private func answered(_ cp: [String: Any]?) {
        guard let cp, closed.saw(cp) else { return }
        localChanged([])
    }

    /// Each checkpoint with words for its state: the hub's, else made here by the hub's own code (cpwords.mjs wordsOf).
    private func worded(_ list: [[String: Any]]) -> [[String: Any]] {
        func key(_ c: [String: Any]) -> String { "\(c["id"] as? String ?? "")|\(c["state"] as? String ?? "")" }
        func lacks(_ c: [String: Any]) -> Bool { (c["words"] as? [String: Any])?["state"] as? String != c["state"] as? String }
        let lacking = list.filter { lacks($0) && wordsMade[key($0)] == nil }
        if !lacking.isEmpty {
            let bare = lacking.map { c -> [String: Any] in var x = c; x["words"] = nil; return x }
            let filled = wordsJS.fill(["sidebar": [:] as [String: Any], "projects": [] as [Any], "checkpoints": bare])["checkpoints"] as? [[String: Any]] ?? []
            for c in filled { if let w = c["words"] as? [String: Any] { wordsMade[key(c)] = w } }
        }
        return list.map { c in
            guard lacks(c), let w = wordsMade[key(c)] else { return c }
            var x = c
            x["words"] = w
            return x
        }
    }

    /// Answers a checkpoint as the Electron app does (app.ts answerCp):
    /// through the daemon of this window that holds it, else through the
    /// hub. `done` gets whether it was taken, else the words to show.
    func answerCheckpoint(_ id: String, _ reply: [String: Any], _ done: @escaping (Bool, String?) -> Void) {
        let hubHas = (hubRaw?["checkpoints"] as? [[String: Any]])?.contains { $0["id"] as? String == id } ?? false
        if let sock = daemonCps.socket(of: id) {
            if let c = daemonConn(sock) {
                var params = reply
                params["checkpoint"] = id
                params["by"] = "desktop"
                var kept = params
                if let sec = kept["secret"] as? String { kept["secret"] = "(\(sec.count) characters)" }
                sent.append("ravenryd checkpoint.answer")
                sentBodies.append(("ravenryd checkpoint.answer", kept))
                let edited = reply["command"] != nil || reply["reason"] != nil
                let finish: (Result<[String: Any], ConnectionError>) -> Void = { [weak self] r in
                    guard let self else { return }
                    switch r {
                    case .success(let j):
                        if let cp = j["checkpoint"] as? [String: Any] { self.daemonCheckpoint(cp, socket: sock) }
                        done(true, nil)
                    case .failure(let e):
                        if case .daemon(let code, let msg) = e {
                            if code == "forbidden" { self.daemonCps.notPerson.insert(sock); done(false, t("checkpoint.notPerson")); return }
                            if code == "not_found" { done(false, t("checkpoint.closedAlready")); return }
                            // Older only when it says it does not know the field (Go's decoder: unknown field "command");
                            // else it refused what was written (a command over 8 KiB, a reason too long), in its own words.
                            if code == "bad_request" && edited && msg.contains("unknown field") { done(false, t("checkpoint.oldDaemon", ["why": msg])); return }
                            if code == "bad_request" && edited { done(false, t("checkpoint.daemonFailed", ["why": msg])); return }
                        }
                        if !hubHas { done(false, t("checkpoint.daemonFailed", ["why": "\(e)"])); return }
                        self.answerOnHub(id, reply, done)
                    }
                }
                if let code = testDaemonError {
                    DispatchQueue.main.async { finish(.failure(.daemon(code: code, message: "the self-test's \(code)"))) }
                    return
                }
                c.request("checkpoint.answer", params) { r in DispatchQueue.main.async { finish(r) } }
                return
            }
            if !hubHas { DispatchQueue.main.async { done(false, t("checkpoint.daemonGone")) }; return }
        }
        answerOnHub(id, reply, done)
    }

    private func answerOnHub(_ id: String, _ reply: [String: Any], _ done: @escaping (Bool, String?) -> Void) {
        var body = reply
        body["id"] = id
        body["by"] = "desktop"
        post("/api/checkpoints/answer", body) { code, j in
            if code == 200 { self.answered(j["checkpoint"] as? [String: Any]); done(true, nil); return }
            // The hub takes answers from a person only (refusedAsPerson): this window was started from inside a pane.
            if code == 403, j["notPerson"] as? Bool == true { done(false, t("checkpoint.notPerson")); return }
            done(false, t("checkpoint.failed", ["why": j["error"] as? String ?? "the board answered \(code)"]))
        }
    }
    private var session: URLSession!
    /// A chat's reads, on one connection of their own kept open: the hub judges who asks once per connection (a
    /// ravenryd peer, 0.15 to 1 s), so a chat's read as its session writes never waits on a new one's judgement.
    private var chatSession: URLSession!
    private var task: URLSessionDataTask?
    private var buf = Data()
    private var startedAt = Date()
    private var retry: TimeInterval = 1
    private var stopped = false
    private let readOnly: Bool
    /// The board.json to read the port from, when the hub is found, not named.
    private let boardFile: String?
    /// Each reconnect scheduled carries the count at its scheduling: a later one (a wake) cancels it.
    private var gen = 0
    /// The hub's own code, for a hub older than state.sidebar (OlderHub.swift).
    private lazy var older = OlderHub()

    init(offscreen: Bool, env: [String: String] = ProcessInfo.processInfo.environment) {
        let testHome = env["RAVENRY_HOME"].flatMap { $0.isEmpty ? nil : $0 }
        if let u = env["RAVENRY_HUB_URL"], !u.isEmpty {
            base = URL(string: u.hasSuffix("/") ? String(u.dropLast()) : u); named = true; boardFile = nil
        } else if offscreen && testHome == nil {
            // Off every screen, never the person's hub; a test's RAVENRY_HOME is read (its board.json).
            base = nil; named = false; boardFile = nil
        } else {
            boardFile = (testHome ?? (NSHomeDirectory() + "/.ravenry")) + "/board.json"
            named = false
            // No board.json: the default port, except off every screen (a test's
            // home), where it would be the person's board.
            base = HubClient.boardURL(boardFile!) ?? (offscreen ? nil : URL(string: "http://127.0.0.1:4600"))
        }
        readOnly = env["RAVENRY_MAC_HUB_READONLY"] == "1"
        super.init()
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 3600 * 24
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        session = URLSession(configuration: cfg, delegate: self, delegateQueue: nil)
        let one = URLSessionConfiguration.ephemeral
        one.requestCachePolicy = .reloadIgnoringLocalCacheData
        one.httpMaximumConnectionsPerHost = 1
        chatSession = URLSession(configuration: one)
    }

    var url: String { base?.absoluteString ?? "" }

    /// The port the running board wrote to board.json (hub/server/index.mjs, hooks/events.mjs), or nil
    /// when there is none: a board that stopped takes its board.json away, and the
    /// window then keeps the address it had (never the default 4600 in its place).
    static func boardURL(_ file: String) -> URL? {
        guard let d = try? Data(contentsOf: URL(fileURLWithPath: file)),
              let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any], let p = (j["port"] as? NSNumber)?.intValue, p > 0, p < 65536 else { return nil }
        return URL(string: "http://127.0.0.1:\(p)")
    }

    /// The Mac woke (A11Y-012), or the hub is to be read again at once: the
    /// stream opened again now, a full state with it, then every 250 ms for
    /// 15 s while it does not answer.
    func reconnectNow(_ why: String) {
        DispatchQueue.main.async { [self] in
            guard !stopped, base != nil || boardFile != nil else { return }
            AppLog.write("hub: reading the board again (\(why))")
            startedAt = Date()
            retry = 1
            gen += 1
            let old = task
            task = nil
            old?.cancel()
            connect()
        }
    }
    func start() {
        guard base != nil || boardFile != nil else { return }
        startedAt = Date()
        connect()
    }

    func stop() { stopped = true; task?.cancel() }

    private func connect() {
        if let f = boardFile, let u = HubClient.boardURL(f), u != base {
            AppLog.write("hub: the board is at \(u.absoluteString) now (was \(base?.absoluteString ?? "none"))")
            base = u
        }
        guard !stopped else { return }
        guard let b = base else {
            // Off every screen with no board.json yet: looked for again in a moment.
            gen += 1
            let g = gen
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
                guard let self, self.gen == g else { return }
                self.connect()
            }
            return
        }
        // ?app=1: the app's own stream, which the hub sends Mac notifications to (hub/server/desktop.mjs pickApp).
        // A read-only window cannot answer, so it never asks for them.
        var r = URLRequest(url: URL(string: b.absoluteString + (readOnly ? "/api/events" : "/api/events?app=1&client=\(client)")) ?? b.appendingPathComponent("api/events"))
        r.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        buf = Data()
        task = session.dataTask(with: r)
        streamStarts += 1
        task?.resume()
    }

    private func setReachable(_ v: Bool) {
        guard v != reachable else { return }
        reachable = v
        DispatchQueue.main.async { self.onStatus?(v) }
    }

    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        let ok = code == 200
        if ok { retry = 1; setReachable(true) }
        if ok, waitingFor != nil { waitingFor = nil; waitingFolder = nil; waitingPath = nil; DispatchQueue.main.async { self.onStatus?(true) } }
        // Starting: macOS may be asking whether Ravenry may read a folder;
        // every route says which until the person answers.
        if code == 503, let b = base {
            URLSession.shared.dataTask(with: b.appendingPathComponent("api/state")) { [weak self] d, _, _ in
                guard let self, let d, let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { return }
                let w = j["waitingFor"] as? String, f = j["folder"] as? String, p = j["path"] as? String
                let st = j["starting"] as? Bool == true
                DispatchQueue.main.async {
                    guard w != self.waitingFor || f != self.waitingFolder || st != self.starting || p != self.waitingPath else { return }
                    self.starting = st
                    self.waitingFor = w
                    self.waitingFolder = f
                    self.waitingPath = p
                    self.onStatus?(self.reachable)
                }
            }.resume()
        }
        completionHandler(ok ? .allow : .cancel)
    }

    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard dataTask === task else { return }
        buf.append(data)
        let sep = Data("\n\n".utf8)
        while let r = buf.range(of: sep) {
            let block = String(decoding: buf[buf.startIndex..<r.lowerBound], as: UTF8.self)
            buf.removeSubrange(buf.startIndex..<r.upperBound)
            var event = "message", lines: [String] = []
            for l in block.split(separator: "\n", omittingEmptySubsequences: false) {
                if l.isEmpty || l.hasPrefix(":") { continue }
                let parts = l.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false)
                let f = String(parts[0])
                var v = parts.count > 1 ? String(parts[1]) : ""
                if v.hasPrefix(" ") { v.removeFirst() }
                if f == "event" { event = v } else if f == "data" { lines.append(v) }
            }
            if event == "notify", let j = (try? JSONSerialization.jsonObject(with: Data(lines.joined(separator: "\n").utf8))) as? [String: Any] {
                DispatchQueue.main.async { self.onNotify?(j) }
                continue
            }
            if event == "decision", let j = (try? JSONSerialization.jsonObject(with: Data(lines.joined(separator: "\n").utf8))) as? [String: Any] {
                DispatchQueue.main.async { self.onDecision?(j) }
                continue
            }
            if event == "chat", let j = (try? JSONSerialization.jsonObject(with: Data(lines.joined(separator: "\n").utf8))) as? [String: Any] {
                DispatchQueue.main.async { self.onChat?(j) }
                continue
            }
            if event == "talks", let j = (try? JSONSerialization.jsonObject(with: Data(lines.joined(separator: "\n").utf8))) as? [String: Any] {
                DispatchQueue.main.async { self.onTalks?(j) }
                continue
            }
            guard event == "state", !lines.isEmpty,
                  let j = (try? JSONSerialization.jsonObject(with: Data(lines.joined(separator: "\n").utf8))) as? [String: Any] else { continue }
            let filled = older.fill(j)
            // The hub's state before its first read of the board: generatedAt null, error "starting".
            let starting = (j["generatedAt"] == nil || j["generatedAt"] is NSNull) && (j["starting"] as? Bool == true || j["error"] as? String == "starting")
            DispatchQueue.main.async {
                // The self-test's changes as they stand when the state lands, on the main thread where the test makes
                // them: taken when it was read, a state read just before the test's next change undid that change
                // (sidetest --screen cards, pick_tiles_rebuilt_per_state: "4: same card", 2026-12-07).
                var full = filled
                if let fx = self.testCheckpoints { full["checkpoints"] = fx }
                if let f = self.testPatch { full = f(full) }
                // Past its first state the hub serves without a folder macOS has not answered for
                // (hub/server/access.mjs): the state's access.waiting names it, as the 503 did.
                let aw = starting ? nil : ((full["access"] as? [String: Any])?["waiting"] as? [String: Any])
                self.starting = starting
                if !starting {
                    self.waitingFor = aw?["folder"] as? String
                    self.waitingFolder = aw?["name"] as? String
                    self.waitingPath = aw?["path"] as? String
                }
                self.hubRaw = full
                let st = HubState(self.withLocal(full))
                self.state = st
                self.onState?(st)
            }
        }
    }

    func urlSession(_ s: URLSession, task t: URLSessionTask, didCompleteWithError error: Error?) {
        DispatchQueue.main.async { [self] in
            guard t === task, !stopped else { return }
            // A drop after the board answered (its service started again, an
            // update): read again every 250 ms for 15 s from the drop, as at
            // launch, so the sidebar is back within a second of the new hub (HUB-010).
            if reachable { startedAt = Date(); retry = 1 }
            setReachable(false)
            // As the desktop: every 250 ms in the first 15 s, then backing off to 10 s.
            let early = Date().timeIntervalSince(startedAt) < 15
            let wait = early ? 0.25 : retry
            if !early { retry = min(retry * 2, 10) }
            gen += 1
            let g = gen
            DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in
                guard let self, self.gen == g else { return }
                self.connect()
            }
        }
    }

    /// GET a JSON answer; the callback runs on the main thread.
    func get(_ path: String, _ done: @escaping (Int, [String: Any]) -> Void) {
        if let a = testAnswers[path] { DispatchQueue.main.async { done(200, a) }; return }
        guard let b = base, let u = URL(string: b.absoluteString + path) else { done(0, ["error": "No board."]); return }
        var r = URLRequest(url: u); r.timeoutInterval = 15
        session.dataTask(with: r) { d, resp, e in
            let j = d.flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] } ?? (e.map { ["error": $0.localizedDescription] } ?? [:])
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            DispatchQueue.main.async { done(code, j) }
        }.resume()
    }

    /// GET a chat's page or what is new in it (DeskChat), on the chat's own connection.
    func getChat(_ path: String, _ done: @escaping (Int, [String: Any]) -> Void) {
        if let a = testAnswers[path] { DispatchQueue.main.async { done(200, a) }; return }
        guard let b = base, let u = URL(string: b.absoluteString + path) else { done(0, ["error": "No board."]); return }
        var r = URLRequest(url: u); r.timeoutInterval = 15
        chatSession.dataTask(with: r) { d, resp, e in
            let j = d.flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] } ?? (e.map { ["error": $0.localizedDescription] } ?? [:])
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            DispatchQueue.main.async { done(code, j) }
        }.resume()
    }

    /// GET bytes (a picture).
    func data(_ path: String, _ done: @escaping (Data?) -> Void) {
        guard let b = base, let u = URL(string: b.absoluteString + path) else { done(nil); return }
        session.dataTask(with: u) { d, resp, _ in
            let ok = (resp as? HTTPURLResponse)?.statusCode == 200
            DispatchQueue.main.async { done(ok ? d : nil) }
        }.resume()
    }

    /// A file of the hub with its type (a pick's video, PickVideo.swift), on the main thread; nil: the hub did not give it.
    func file(_ path: String, _ done: @escaping (Data?, String?) -> Void) {
        guard let b = base, let u = URL(string: b.absoluteString + path) else { done(nil, nil); return }
        var r = URLRequest(url: u)
        r.timeoutInterval = 300
        session.dataTask(with: r) { d, resp, _ in
            let h = resp as? HTTPURLResponse
            let ok = h?.statusCode == 200
            DispatchQueue.main.async { done(ok ? d : nil, h?.value(forHTTPHeaderField: "Content-Type")) }
        }.resume()
    }

    // MARK: pictures, read once (2026-11-12), decoded at the size they are drawn (2026-11-28)

    /// A picture already read, by its URL: a view made again on a redraw (the
    /// panel's latest picture, a pick's pictures) draws it at once and asks
    /// the hub for nothing. Each URL names one picture: the hub puts the
    /// file's time in it (pictures.mjs urlFor, index.mjs briefFor), a pick's
    /// pictures never change, so a new picture is a new URL and is read.
    /// At most `keepPictures` pictures and `keepPictureBytes` of pixels, the
    /// ones drawn least lately going first.
    ///
    /// Kept at the size it is drawn, never whole (2026-11-28: a pick of three
    /// 3520 x 4586 sheets showed three blank tiles. Each was kept whole, 65 MB
    /// of pixels, so reading one pushed the one before out of the 96 MB, and a
    /// card built again read that one again and pushed the next out). A copy
    /// is decoded off the main thread by ImageIO, at most `side` points on its
    /// longer side at the finest screen's scale (`tileSide`: a card's tile, a
    /// chat's screenshot, the panel's latest picture; `pageSide`: the picker's
    /// pictures side by side). Its size in points is the whole picture's, as
    /// NSImage(data:) gives it, so a view lays it out as before. One copy a
    /// URL, the biggest read: a smaller side is drawn from it.
    ///
    /// A copy a view still draws is never read again: pushed out of the list,
    /// it is still found (`stillDrawn`, held weakly) while any view holds it,
    /// so a card built again draws its pictures at once, and no read can push
    /// a picture on screen out and read it again.
    ///
    /// The whole picture, for one picture up close (the picker's zoom, a
    /// chat's screenshot larger), is `wholePicture`: read when it is asked
    /// for, kept apart (the last `keepWholes`), never pushing a copy out.
    private var pictures: [String: (img: NSImage, px: Int, bytes: Int)] = [:]
    private var pictureOrder: [String] = []
    private var pictureBytes = 0
    private let stillDrawn = NSMapTable<NSString, NSImage>(keyOptions: .copyIn, valueOptions: .weakMemory)
    private var stillDrawnPx: [String: Int] = [:]
    /// Waiting on a read, by URL and the pixels asked for.
    private var pictureWaits: [String: [(NSImage?) -> Void]] = [:]
    let keepPictures = 64, keepPictureBytes = 128 << 20
    /// The longer side a copy is decoded at, in points: a card's tile and the like, the picker's pictures side by side.
    static let tileSide: CGFloat = 640, pageSide: CGFloat = 1440
    private var wholes: [String: NSImage] = [:]
    private var wholeOrder: [String] = []
    private var wholeWaits: [String: [(NSImage?) -> Void]] = [:]
    let keepWholes = 2
    /// Every picture URL asked of the hub, in order (the self-test counts them); the whole ones also in `wholeReads`.
    private(set) var pictureReads: [String] = []
    private(set) var wholeReads: [String] = []
    /// The pixels and bytes of the copies kept now (the self-test reads them).
    var keptPictureFacts: [String: (px: Int, bytes: Int)] { pictures.mapValues { ($0.px, $0.bytes) } }

    /// `side` points in pixels, on the finest screen (2 on a Retina one).
    static func pixels(_ side: CGFloat) -> Int { Int((side * max(1, NSScreen.screens.map(\.backingScaleFactor).max() ?? 2)).rounded()) }

    /// The picture at `path`, decoded for a view `side` points on its longer
    /// side at most: at once when it was read before (and `done` is not
    /// called), else nil, and `done` on the main thread once it is read (nil:
    /// the hub did not give it). One read at a time per URL and size. A copy
    /// smaller than asked comes at once, to draw meanwhile, and `done` gets
    /// the bigger one.
    func picture(_ path: String, side: CGFloat = HubClient.tileSide, _ done: @escaping (NSImage?) -> Void) -> NSImage? {
        let need = Self.pixels(side)
        let have = keptPicture(path)
        if let h = have, h.px >= need { return h.img }
        let key = "\(path)#\(need)"
        if pictureWaits[key] != nil { pictureWaits[key]?.append(done); return have?.img }
        pictureWaits[key] = [done]
        pictureReads.append(path)
        data(path) { [weak self] d in
            guard let d else { self?.pictureLanded(path, key, nil); return }
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                let c = Self.decode(d, longest: need)
                DispatchQueue.main.async { self?.pictureLanded(path, key, c) }
            }
        }
        return have?.img
    }

    private func pictureLanded(_ path: String, _ key: String, _ c: (img: NSImage, px: Int)?) {
        var out = c?.img
        if let c {
            // One read for a bigger side may have landed first: that one stays, and is the answer.
            if let h = keptPicture(path), h.px >= c.px { out = h.img } else { keepPicture(path, c.img, px: c.px) }
        }
        for f in pictureWaits.removeValue(forKey: key) ?? [] { f(out) }
    }

    /// The whole picture at `path`, every pixel, for one picture up close:
    /// as `picture`, at once when it is here, else nil and `done` once read.
    /// A picture whose copy already holds every pixel is that copy, not read again.
    func wholePicture(_ path: String, _ done: @escaping (NSImage?) -> Void) -> NSImage? {
        if let w = wholes[path] {
            if wholeOrder.last != path { wholeOrder.removeAll { $0 == path }; wholeOrder.append(path) }
            return w
        }
        if let h = keptPicture(path), h.px == Int.max { return h.img }
        if wholeWaits[path] != nil { wholeWaits[path]?.append(done); return nil }
        wholeWaits[path] = [done]
        pictureReads.append(path)
        wholeReads.append(path)
        data(path) { [weak self] d in
            guard let d else { self?.wholeLanded(path, nil); return }
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                let c = Self.decode(d, longest: nil)
                DispatchQueue.main.async { self?.wholeLanded(path, c?.img) }
            }
        }
        return nil
    }

    private func wholeLanded(_ path: String, _ img: NSImage?) {
        if let img { keepWhole(path, img) }
        for f in wholeWaits.removeValue(forKey: path) ?? [] { f(img) }
    }

    private func keepWhole(_ path: String, _ img: NSImage) {
        wholes[path] = img
        wholeOrder.removeAll { $0 == path }
        wholeOrder.append(path)
        while wholeOrder.count > keepWholes { wholes[wholeOrder.removeFirst()] = nil }
    }

    /// A picture put in place of the hub's answer for `path` (the self-test's pick pictures): its copy and its whole.
    func keepPictureForTest(_ path: String, _ img: NSImage) { keepPicture(path, img, px: Int.max); keepWhole(path, img) }

    /// The self-test's: every copy let go from the list, as when newer ones pushed them out (views drawing one keep it).
    func dropPicturesForTest() { pictures = [:]; pictureOrder = []; pictureBytes = 0 }

    /// The copy kept for `path`: from the list, else one a view still draws (back in the list).
    private func keptPicture(_ path: String) -> (img: NSImage, px: Int)? {
        if let p = pictures[path] {
            if pictureOrder.last != path { pictureOrder.removeAll { $0 == path }; pictureOrder.append(path) }
            return (p.img, p.px)
        }
        if let img = stillDrawn.object(forKey: path as NSString), let px = stillDrawnPx[path] {
            keepPicture(path, img, px: px)
            return (img, px)
        }
        stillDrawnPx[path] = nil
        return nil
    }

    /// `px`: the longer side it was decoded at, Int.max when it holds every pixel of the picture.
    private func keepPicture(_ path: String, _ img: NSImage, px: Int) {
        // Its pixels, decoded (4 bytes a pixel): its CGImage's, never its representations' (an image made
        // from a CGImage reports its size in points at 2x there, not the pixels it holds).
        let n = img.cgImage(forProposedRect: nil, context: nil, hints: nil).map { $0.width * $0.height } ?? Int(img.size.width * img.size.height)
        let bytes = max(n, 1) * 4
        if let old = pictures[path] { pictureBytes -= old.bytes; pictureOrder.removeAll { $0 == path } }
        pictures[path] = (img, px, bytes)
        pictureOrder.append(path)
        pictureBytes += bytes
        stillDrawn.setObject(img, forKey: path as NSString)
        stillDrawnPx[path] = px
        while pictureOrder.count > 1, pictureOrder.count > keepPictures || pictureBytes > keepPictureBytes {
            let gone = pictureOrder.removeFirst()
            pictureBytes -= pictures.removeValue(forKey: gone)?.bytes ?? 0
        }
        if stillDrawnPx.count > 4 * keepPictures {
            for k in stillDrawnPx.keys where pictures[k] == nil && stillDrawn.object(forKey: k as NSString) == nil { stillDrawnPx[k] = nil }
        }
    }

    /// The picture in `d`, decoded now (off the main thread): at most
    /// `longest` pixels on its longer side (nil: every pixel), turned as its
    /// file says, its size in points the whole picture's (its pixels at its
    /// dpi, as NSImage(data:) gives it). `px` is `longest`, or Int.max when
    /// the copy holds every pixel of the picture. A picture of more than one
    /// frame (an animated GIF) is NSImage(data:)'s, whole, as before.
    static func decode(_ d: Data, longest: Int?) -> (img: NSImage, px: Int)? {
        let plain = { NSImage(data: d).map { (img: $0, px: Int.max) } }
        guard let src = CGImageSourceCreateWithData(d as CFData, nil), CGImageSourceGetCount(src) == 1,
              let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
              let w = (props[kCGImagePropertyPixelWidth] as? NSNumber)?.doubleValue, let h = (props[kCGImagePropertyPixelHeight] as? NSNumber)?.doubleValue,
              w > 0, h > 0 else { return plain() }
        let turned = ((props[kCGImagePropertyOrientation] as? NSNumber)?.intValue ?? 1) >= 5
        let dpi = { (k: CFString) -> Double in let v = (props[k] as? NSNumber)?.doubleValue ?? 72; return v > 0 ? v : 72 }
        var size = NSSize(width: w * 72 / dpi(kCGImagePropertyDPIWidth), height: h * 72 / dpi(kCGImagePropertyDPIHeight))
        if turned { size = NSSize(width: size.height, height: size.width) }
        let long = Int(max(w, h))
        let small = longest.map { $0 < long } ?? false
        let cg: CGImage?
        if small || turned {
            cg = CGImageSourceCreateThumbnailAtIndex(src, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: small ? longest! : long,
                                                              kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
        } else {
            cg = CGImageSourceCreateImageAtIndex(src, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
        }
        guard let cg else { return plain() }
        return (NSImage(cgImage: cg, size: size), small ? longest! : Int.max)
    }

    /// POST where the person is (POST /api/opened, hub/server/openon.mjs): bookkeeping that answers
    /// no agent, kept out of `sent`, which lists what the person's clicks asked for.
    func postOpened(_ body: [String: Any], _ done: @escaping (Int) -> Void) {
        opened.append(body)
        guard !readOnly, let b = base, let u = URL(string: b.absoluteString + "/api/opened") else { done(0); return }
        var r = URLRequest(url: u)
        r.httpMethod = "POST"
        r.timeoutInterval = 20
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.setValue("1", forHTTPHeaderField: "X-Ravenry")
        r.httpBody = try? JSONSerialization.data(withJSONObject: body)
        session.dataTask(with: r) { _, resp, _ in
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            DispatchQueue.main.async { done(code) }
        }.resume()
    }
    /// Every open told to the hub (postOpened), for the self-test.
    private(set) var opened: [[String: Any]] = []

    /// POST a call the person saw and left unanswered (POST /api/desk/seen, hub/server/seen.mjs): bookkeeping that
    /// answers no agent, kept out of `sent`, which lists what the person's clicks asked for.
    func postSeen(_ body: [String: Any], _ done: @escaping (Int) -> Void) {
        seenSaid.append(body)
        guard !readOnly, let b = base, let u = URL(string: b.absoluteString + "/api/desk/seen") else { done(0); return }
        var r = URLRequest(url: u)
        r.httpMethod = "POST"
        r.timeoutInterval = 20
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.setValue("1", forHTTPHeaderField: "X-Ravenry")
        r.httpBody = try? JSONSerialization.data(withJSONObject: body)
        session.dataTask(with: r) { _, resp, _ in
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            DispatchQueue.main.async { done(code) }
        }.resume()
    }
    /// Every call told to the hub as seen (postSeen), for the self-test.
    private(set) var seenSaid: [[String: Any]] = []

    /// POST what the person clicked, as the board's page does.
    func post(_ path: String, _ body: [String: Any], _ done: @escaping (Int, [String: Any]) -> Void) {
        sent.append("POST \(path)")
        var kept = body
        if let sec = kept["secret"] as? String { kept["secret"] = "(\(sec.count) characters)" }
        sentBodies.append((path, kept))
        let seq = sent.count - 1
        if let a = testPostAnswers[path] { answers.append((seq, path, a.0, true)); DispatchQueue.main.async { done(a.0, a.1) }; return }
        guard !readOnly else { answers.append((seq, path, 0, false)); done(0, ["error": "This window is read only (RAVENRY_MAC_HUB_READONLY)."]); return }
        guard let b = base, let u = URL(string: b.absoluteString + path) else { answers.append((seq, path, 0, false)); done(0, ["error": "No board."]); return }
        inFlight += 1
        var r = URLRequest(url: u)
        r.httpMethod = "POST"
        r.timeoutInterval = 60
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.setValue("1", forHTTPHeaderField: "X-Ravenry")
        r.httpBody = try? JSONSerialization.data(withJSONObject: body)
        session.dataTask(with: r) { d, resp, e in
            let j = d.flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] } ?? (e.map { ["error": $0.localizedDescription] } ?? [:])
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            DispatchQueue.main.async {
                self.inFlight -= 1
                self.answers.append((seq, path, code, false))
                done(code, j)
            }
        }.resume()
    }
}
