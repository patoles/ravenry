// --screen newdesk: the new Desk (NewDesk*.swift) on made-up projects, those of the approved pictures
// (docs/design/first-run/ A2, A5, A7, A8 to A8c). Its state is pinned, its reads and posts answered here; what the
// person presses is pressed, and what it does is read from what is drawn and what was posted. Pictures at 1100x720,
// 1440x900 and 1920x1200, dark and light.

import AppKit

/// The made-up Desk.
private struct NDWorld {
    static func iso(_ ago: TimeInterval) -> String { ISO8601DateFormatter().string(from: Date(timeIntervalSinceNow: -ago)) }
    static let m: TimeInterval = 60, d: TimeInterval = 86400
    static let names = ["garden": "Garden planner", "recipe": "Recipe box", "photo": "Photo sorter", "quiz": "Quiz night", "book": "Book list", "trip": "Trip budget", "band": "Band website",
                        "run": "Running log", "tax": "Tax notes", "weather": "Weather clock", "chess": "Chess clock", "old": "Old portfolio"]

    var sessions: [String: [[String: Any]]] = [:]
    var desk: [[String: Any]] = [], works: [[String: Any]] = [], calls: [[String: Any]] = []
    /// The rest of the state (usage, the restart, conversations).
    var raw: [String: Any] = [:]
    /// Where a task sits when it is not at work (works.mjs plans).
    var plans: [String: String] = [:]
    /// What waits on somebody else.
    var waits: [[String: Any]] = []

    mutating func session(_ pid: String, _ n: Int, _ title: String, _ kind: String, _ group: String, ago: TimeInterval, branch: String? = nil, now: String = "", tool: String? = nil, work: String? = nil, more: [String: Any] = [:]) {
        let sf = "ravenry:paaaaa\(["a", "b", "c", "d", "e"][n])\(pid.prefix(1))"
        var s: [String: Any] = ["surfaceId": sf, "topic": title, "assistant": kind, "group": group == "moving" ? "work" : "idle", "state": group == "moving" ? "running" : "idle", "sessionId": Self.pastAll.first { $0["title"] as? String == title }?["sessionId"] as? String ?? "open-\(pid)-\(n)", "since": Self.iso(ago)]
        if let branch { s["worktree"] = ["branch": branch] }
        sessions[pid, default: []].append(s)
        var x: [String: Any] = ["key": "\(pid)/\(sf)", "project": pid, "projectName": Self.names[pid]!, "surfaceId": sf, "title": title, "group": group, "board": group == "moving" ? "work" : ["calls", "back", "draft", "card"].contains(group) ? "you" : "idle",
                                "state": group == "moving" ? "running" : "idle", "now": now, "since": Self.iso(ago), "nowAt": Self.iso(ago), "model": ["name": kind == "codex" ? "GPT-5.5" : "Opus 5.6", "short": kind == "codex" ? "GPT-5.5" : "Opus 5.6"], "inWork": work != nil]
        if let tool { x["nowTool"] = tool }
        if let work { x["work"] = work }
        x.merge(more) { $1 }
        desk.append(x)
    }
    func key(_ pid: String, _ n: Int = 0) -> String { "\(pid)/ravenry:paaaaa\(["a", "b", "c", "d", "e"][n])\(pid.prefix(1))" }
    mutating func work(_ pid: String, _ id: String, _ title: String, _ state: String, line: String = "", step: (Int, Int)? = nil, branch: String? = nil, ago: TimeInterval = 60, n: Int? = nil, kind: String = "claude", more: [String: Any] = [:]) {
        var w: [String: Any] = ["id": id, "project": pid, "projectName": Self.names[pid]!, "title": title, "state": state, "line": line, "working": state == "moving", "activeAt": Self.iso(ago), "startedAt": Self.iso(ago + 600), "checks": [], "sessions": []]
        if let step { w["plan"] = ["state": "running", "total": step.1, "current": step.0, "lastAt": Self.iso(ago)] }
        if let branch { w["worktree"] = ["branch": branch] }
        if let n { let k = key(pid, n); w["sessions"] = [["surfaceId": String(k.split(separator: "/")[1]), "sessionId": "open-\(pid)-\(n)", "live": true, "mine": true, "working": state == "moving", "assistant": kind]] }
        w.merge(more) { $1 }
        works.append(w)
    }
    mutating func call(_ id: String, _ pid: String, _ n: Int, _ kind: String, _ title: String, ago: TimeInterval, _ more: [String: Any] = [:]) {
        var c: [String: Any] = ["id": id, "kind": kind, "state": "open", "title": title, "projectId": pid, "surfaceId": String(key(pid, n).split(separator: "/")[1]), "created_at": Self.iso(ago), "words": ["head": title], "free_text": true]
        c.merge(more) { $1 }
        calls.append(c)
    }
    var state: HubState {
        let order = ["garden", "recipe", "photo", "band", "trip", "book", "quiz", "run", "tax", "weather", "chess", "old"]
        let ages: [String: TimeInterval] = ["garden": 0.01, "recipe": 1, "photo": 3, "band": 6, "trip": 15, "book": 22, "quiz": 32, "run": 35, "tax": 62, "weather": 122, "chess": 152, "old": 242]
        let projects = order.map { p -> [String: Any] in ["id": p, "name": Self.names[p]!, "folder": "/made-up/\(p)", "sessions": sessions[p] ?? []] }
        let status = order.map { p -> [String: Any] in ["id": p, "group": "idle", "idleSince": Self.iso(ages[p]! * Self.d)] }
        return HubState(["projects": projects, "checkpoints": calls, "works": works, "pages": [], "desk": ["sessions": desk, "projects": status, "waits": waits, "plans": Dictionary(works.map { ($0["id"] as! String, "work") }, uniquingKeysWith: { a, _ in a }).merging(plans) { $1 }, "counts": [:]] as [String: Any]].merging(raw) { $1 })
    }

    static let garden = "How could the watering page be easier to use?"
    /// A8: three at work, five waiting, a plan ready, four done.
    static func busy() -> NDWorld {
        var w = NDWorld()
        w.session("quiz", 0, "Add a timer to each round", "codex", "moving", ago: 20, branch: "round-timer", now: "Working", tool: "Edited src/round.ts", work: "w-timer")
        w.work("quiz", "w-timer", "Add a timer to each round", "moving", line: "Step 2 of 4: Show the time left on the big screen", step: (2, 4), branch: "round-timer", ago: 5, n: 0, kind: "codex")
        w.session("book", 0, "Find books by author", "claude", "moving", ago: 5, branch: "by-author", now: "Working", tool: "Read src/search.ts", work: "w-author")
        w.work("book", "w-author", "Find books by author", "moving", line: "Step 1 of 3: Read how the search works", step: (1, 3), branch: "by-author", ago: 20, n: 0)
        w.session("recipe", 1, "Share the shopping list", "claude", "moving", ago: 60, branch: "share-list", now: "Working", tool: "Ran the tests, 31 passed", work: "w-share")
        w.work("recipe", "w-share", "Share the shopping list", "moving", line: "Step 4 of 5: Try it on a phone", step: (4, 5), branch: "share-list", ago: 60, n: 1)
        w.session("garden", 0, garden, "claude", "card", ago: 42 * m, branch: "watering")
        w.call("c-garden", "garden", 0, "ask", "Should the week start today or on Monday?", ago: 42 * m, ["options": ["Today", "Monday"], "words": ["head": "Should the week start today or on Monday?", "about": ["You see the next seven days", "The week stays still, and today moves"]]])
        w.session("recipe", 0, "Import a recipe from a photo", "claude", "card", ago: 31 * m, branch: "photo-import")
        w.call("c-recipe", "recipe", 0, "approve", "Install the photo reader", ago: 31 * m, ["command": "npm install photo-reader", "cwd": "/made-up/recipe", "why": "Install the photo reader?"])
        w.work("photo", "w-photo", "Group photos by place", "ready", ago: 24 * m, more: ["readyAt": iso(24 * m), "allProven": true, "proven": 1, "total": 1, "result": ["title": "Your photos are grouped by place", "line": "312 photos in 18 places."],
            "checks": [["key": "k1", "text": "Every photo is in a place", "frozen": true, "proven": true, "proof": ["kind": "test", "state": "proven", "at": iso(1500)]]], "steps": [["name": "Read where each photo was taken", "state": "done", "n": 1], ["name": "Group them by place", "state": "done", "n": 2, "res": "18 places"]]])
        w.session("trip", 0, "Split the hotel between us", "codex", "card", ago: 18 * m)
        w.call("c-trip", "trip", 0, "ask", "Should the hotel count per person or per room?", ago: 18 * m, ["options": ["Per person", "Per room"]])
        w.session("band", 0, "A page for the spring dates", "claude", "card", ago: 12 * m)
        w.call("c-band", "band", 0, "pick", "Which photo goes at the top?", ago: 12 * m, ["variants": [["label": "On stage"], ["label": "The van"]], "words": ["head": "Which photo goes at the top?", "recommended": ["index": 1, "letter": "B", "name": "The van", "line": "Recommended: the van.", "because": "It shows all five of you."]]])
        w.work("garden", "w-plan", "Show the week as one list", "unstarted", ago: 5 * m, more: ["startedAt": NSNull(), "createdAt": iso(5 * m), "unstarted": true])
        for (i, x) in ["Bigger buttons on the phone", "Fix the search", "Sort by date", "A print page"].enumerated() {
            w.work(["garden", "recipe", "photo", "book"][i], "w-done\(i)", x, "accepted", more: ["accepted": ["at": iso(Double(i + 1) * 60)]])
        }
        return w
    }
    /// A7: three wait, nothing works.
    static func asked() -> NDWorld {
        var w = NDWorld()
        w.session("garden", 0, garden, "claude", "card", ago: 9 * m, branch: "watering")
        w.call("c-week", "garden", 0, "ask", "Should the week start today or on Monday?", ago: 9 * m, ["options": ["Today", "Monday"], "words": ["head": "Should the week start today or on Monday?", "about": ["You see the next seven days", "The week stays still, and today moves"]]])
        w.session("recipe", 0, "Import a recipe from a photo", "claude", "card", ago: 4 * m)
        w.call("c-look", "recipe", 0, "pick", "Which card reads best?", ago: 4 * m, ["variants": [["label": "Large photo"], ["label": "Steps first"]]])
        w.session("photo", 0, "Group photos by place", "codex", "card", ago: 1 * m)
        w.call("c-photo", "photo", 0, "ask", "Keep the blurred ones?", ago: 1 * m, ["options": ["Keep", "Leave out"]])
        return w
    }
    static func past(_ id: String, _ title: String, _ pid: String?, _ ago: TimeInterval, _ kind: String, _ branch: String? = nil, state: String = "continue", folder: String? = nil, copy: Bool = false) -> [String: Any] {
        ["sessionId": id, "assistant": kind, "assistantName": kind == "codex" ? "Codex" : "Claude Code", "title": title,
         "project": pid.map { ["id": $0, "name": names[$0]!, "folder": "/made-up/\($0)"] as [String: Any] } ?? folder.map { ["id": NSNull(), "name": ($0 as NSString).lastPathComponent, "folder": $0] as [String: Any] } ?? NSNull(),
         "folder": "/made-up", "folderShort": "~/code/\(copy ? "garden-planner-reminders" : pid ?? "x")", "branch": branch ?? NSNull(), "copy": copy, "lastAt": iso(ago), "state": state, "openIn": state == "running" ? ["name": "Terminal"] as [String: Any] : NSNull()] as [String: Any]
    }
    static var pastAll: [[String: Any]] {
        [past("p1", "The reminder comes twice", "garden", 20 * m, "claude", "reminders", copy: true), past("p2", "Import a recipe from a photo", "recipe", 1 * d, "claude", "photo-import"), past("p3", "Print the planting calendar", "garden", 2 * d, "codex"),
         past("p4", "Group photos by place", "photo", 3 * d, "codex"), past("p5", "A page for the spring dates", "band", 6 * d, "claude"), past("p6", "Names for the seed list", "garden", 6.2 * d, "claude", state: "running"),
         past("p7", "Sketch a new home page", nil, 7 * d, "claude", folder: "/made-up/Studio site"), past("p8", "An old folder", nil, 8 * d, "codex", state: "gone", folder: "/made-up/Seed swap"),
         past("p9", "Shorter steps", "recipe", 9 * d, "claude"), past("p10", "Cook for more people", "recipe", 9.5 * d, "codex"), past("p11", "Faster start", "photo", 10 * d, "claude"), past("p12", "Hide the done tasks", "garden", 11 * d, "claude")]
    }
    static let chat: [String: Any] = ["ok": true, "items": [
        ["kind": "you", "id": "1", "at": iso(25 * m), "text": "The reminder comes twice when I change its time. Can you find why?"],
        ["kind": "reply", "id": "2", "at": iso(20 * m), "text": "Changing the time adds a new reminder and keeps the old one. I remove the old one first now, and I added a test for it.\n\nDo you want me to clean up the doubles you already have?"],
    ], "before": NSNull(), "next": NSNull()]
}

extension SelfTestBoard {
    private var d: DeskView { board.desk }
    private func drawn(_ v: NSView? = nil) -> [NSTextField] { textFields(v ?? d).filter { $0.window != nil && !$0.isHiddenOrHasHiddenAncestor && $0.alphaValue > 0 && $0.bounds.width > 0 } }
    private func says(_ s: String, _ v: NSView? = nil) -> Bool { drawn(v).contains { $0.stringValue == s } }
    private func put(_ w: NDWorld) { d.pinned = w.state; d.signature = ""; d.update(d.current ?? w.state); settle(0.5) }
    private func y(_ k: String) -> CGFloat { d.rows[k].map { $0.window == nil ? -1 : d.convert($0.bounds, from: $0).minY } ?? -1 }
    private func frame(_ v: NSView?) -> NSRect { v.map { $0.window == nil ? .zero : d.convert($0.bounds, from: $0) } ?? .zero }
    private func fresh() {
        d.ndClose()
        let keep = d.nd.past
        for k in ["open"] { _ = k; d.nd.open = nil }
        d.nd.order = []; d.nd.fresh = []; d.nd.boxOpen = false; d.nd.boxProject = nil; d.nd.boxNone = false; d.nd.pastOpen = false; d.nd.pastAll = false; d.nd.doneOpen = false; d.nd.folders = [:]; d.nd.moreProjects = false
        for k in Notices.shared.answered.keys { Notices.shared.unanswer(k) }
        d.nd.errors = [:]; d.nd.going = nil; d.nd.past = keep
        d.nd.talks.clear(); d.nd.talks.errors = [:]; d.nd.talks.who = nil
    }
    private func shots(_ name: String, _ sizes: [(CGFloat, CGFloat)] = [(1440, 900), (1100, 720)]) {
        for (w, h) in sizes { for dark in [true, false] {
            NSApp.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
            size(w, h)
            d.ndAgain(); settle(0.4)
            pics()
            picture("nd-\(name)-\(Int(w))-\(dark ? "dark" : "light").png")
            look("\(name)_\(Int(w))_\(dark ? "dark" : "light")")
        } }
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
    }
    /// Two invented pictures for the picks, drawn here.
    private func pics() {
        for (k, v) in d.tiles where v.window != nil {
            let n = k.hasSuffix(":1") ? 1 : 0
            v.image = NSImage(size: NSSize(width: 320, height: 204), flipped: true) { r in
                (n == 0 ? NSColor(red: 0.36, green: 0.2, blue: 0.42, alpha: 1) : NSColor(red: 0.2, green: 0.38, blue: 0.44, alpha: 1)).setFill(); r.fill()
                NSColor(white: 1, alpha: 0.75).setFill()
                if n == 0 { for i in 0..<4 { NSBezierPath(ovalIn: NSRect(x: 50 + i * 60, y: 90, width: 26, height: 26)).fill(); NSBezierPath(rect: NSRect(x: 53 + i * 60, y: 118, width: 20, height: 60)).fill() } }
                else { NSBezierPath(roundedRect: NSRect(x: 70, y: 70, width: 180, height: 80), xRadius: 14, yRadius: 14).fill(); NSBezierPath(ovalIn: NSRect(x: 95, y: 135, width: 34, height: 34)).fill(); NSBezierPath(ovalIn: NSRect(x: 190, y: 135, width: 34, height: 34)).fill() }
                return true
            }
        }
    }

    /// What every screen of it keeps: four sizes, two weights, code type only for paths, branches and code; none of the
    /// words nobody outside knows; the asking colour only on what asks and on the Desk's number; no words squeezed.
    private func look(_ at: String) {
        let all = drawn()
        var sizes: [String] = [], words: [String] = [], orange: [String] = []
        let bad = try! NSRegularExpression(pattern: #"\b(pieces? of work|briefs?|gates?|done.when|boards?|hub|hand-?offs?|sessions?|calls?|trace|black box|open (its )?chat)\b"#, options: .caseInsensitive)
        let you = Design.color("you")
        func same(_ a: NSColor?) -> Bool {
            var r = false
            d.effectiveAppearance.performAsCurrentDrawingAppearance { if let x = a?.usingColorSpace(.sRGB), let y = you.usingColorSpace(.sRGB) { r = abs(x.redComponent - y.redComponent) + abs(x.greenComponent - y.greenComponent) + abs(x.blueComponent - y.blueComponent) < 0.02 } }
            return r
        }
        for f in all where !f.stringValue.isEmpty {
            let s = f.stringValue
            // A button's words are its title's: the label inside it keeps the cell's own font, never drawn.
            var up = f.superview
            while let v = up, !(v is NSButton) { up = v.superview }
            let inButton = (up as? NSButton)?.attributedTitle
            if let font = inButton.flatMap({ $0.length > 0 ? $0.attribute(.font, at: 0, effectiveRange: nil) as? NSFont : nil }) ?? f.font {
                let w = (font.fontDescriptor.object(forKey: .traits) as? [NSFontDescriptor.TraitKey: Any])?[.weight] as? CGFloat ?? 0
                if ![24, 17, 14, 12].contains(font.pointSize) { sizes.append("\(s.prefix(24)) \(font.pointSize)") }
                else if w > 0.01, abs(w - NSFont.Weight.semibold.rawValue) > 0.05 { sizes.append("\(s.prefix(24)) weight \(w)") }
            }
            if bad.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) != nil { words.append(s) }
            if same(f.textColor), !(d.rows["desk"].map { f.isDescendant(of: $0) } ?? false) {
                // Inside the band of a card that asks.
                var v: NSView? = f, inBand = false
                while let x = v { if let b = x as? Box, b.fill == "you-t" { inBand = true }; v = x.superview }
                if !inBand { orange.append(String(s.prefix(30))) }
            }
        }
        for v in d.buttons.values where v.window != nil && !v.isHiddenOrHasHiddenAncestor { if bad.firstMatch(in: v.title, range: NSRange(v.title.startIndex..., in: v.title)) != nil { words.append("button \(v.title)") } }
        check("nd_type_\(at)", sizes.isEmpty && all.count > 10, sizes.prefix(6).joined(separator: " | "))
        check("nd_words_\(at)", words.isEmpty, words.prefix(6).joined(separator: " | "))
        check("nd_orange_\(at)", orange.isEmpty, orange.prefix(6).joined(separator: " | "))
        let sq = squeezed(d) + wrappedButtons(d)
        check("nd_not_squeezed_\(at)", sq.isEmpty, sq.prefix(4).joined(separator: " | "))
    }

    func screenNewDesk() {
        let hub = board.hub
        board.showDesk(why: "test new desk")
        settle(0.5)
        if let f = ProcessInfo.processInfo.environment["RAVENRY_MAC_DESK_COPY"] { return ndCopy(f) }
        check("nd_is_the_desk", DeskView.newDesk && d.ndHere, "new \(DeskView.newDesk) page \(d.page ?? "none") scope \(d.scope ?? "none")")
        let pastReply: [String: Any] = ["ok": true, "ready": true, "reading": false, "total": 31, "recent": 12, "conversations": NDWorld.pastAll]
        hub.testAnswers["/api/conversations?recent=1&limit=200"] = pastReply
        var more = pastReply; more["conversations"] = NDWorld.pastAll + [NDWorld.past("p13", "The first plan of the garden", "garden", 40 * NDWorld.d, "claude")]
        hub.testAnswers["/api/conversations?limit=200"] = more
        for p in NDWorld.pastAll { let id = p["sessionId"] as! String; hub.testAnswers["/api/conversations/chat?sessionId=\(id)&limit=\(DeskChat.pageLimit)"] = NDWorld.chat }
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        d.ndFetchPast(now: true)
        check("nd_past_read", wait(5) { d.nd.past.rows.count == 12 }, "\(d.nd.past.rows.count) \(d.nd.past.error ?? "")")
        ndFirst()
        ndBusy()
        ndAsked()
        ndCarried()
        ndQuiet()
        ndPast()
        ndTalks()
        ndOnlyAnswered()
        d.pinned = nil
        fresh()
        d.ndAgain(); settle(0.5)
    }

    /// An agent that only answered asks nothing: no card, no count, no orange; the sidebar says Answered until it is read.
    private func ndOnlyAnswered() {
        fresh()
        let off = DeskView.seenOff, was = d.seenSent
        DeskView.seenOff = false
        defer { DeskView.seenOff = off; d.seenSent = was }
        let hub = board.hub
        func desk() -> String { d.rows["desk"].map { drawn($0).map(\.stringValue).joined(separator: " ") } ?? "" }
        var w = NDWorld()
        w.session("recipe", 0, "Import a recipe from a photo", "claude", "back", ago: 60, branch: "photo-import", more: ["recap": "The photo is read now."])
        let k = w.key("recipe"), row = "task:session:\(k)"
        put(w)
        check("nd_answered_not_counted", desk() == "Desk" && d.nd.shown.isEmpty, "\(desk()), \(d.nd.shown.map(\.key))")
        check("nd_answered_in_sidebar", d.rows[row].map { says("Answered", $0) } == true, d.rows.keys.filter { $0.hasPrefix("task:") }.joined(separator: " "))
        check("nd_answered_under_projects", d.rows["project:recipe"].map { y("project:recipe") < y("project:garden") && $0.window != nil } == true, "\(y("project:recipe"))")
        shots("answered", [(1440, 900), (1100, 720)])
        // Opened and read: no longer new, and told to the hub for the phone.
        let seen = hub.seenSaid.count
        d.openChat(k); settle(0.3)
        check("nd_answered_open_says_open", d.rows[row].map { says("Open", $0) } == true && desk() == "Desk", "")
        d.ndSeenTick(now: Date())
        check("nd_answered_read_told", hub.seenSaid.count == seen + 1 && hub.seenSaid.last?["key"] as? String == "s:\(k)", "\(hub.seenSaid.suffix(1))")
        _ = d.escape(); settle(0.3)
        check("nd_answered_read_gone", d.rows[row].map { !says("Answered", $0) } == true, "")
        // Another answer since: new again.
        var w2 = NDWorld()
        w2.session("recipe", 0, "Import a recipe from a photo", "claude", "back", ago: 5, branch: "photo-import", more: ["recap": "And the amounts."])
        put(w2)
        check("nd_answered_again", d.rows[row].map { says("Answered", $0) } == true, "")
        // Busy, a project is one line: it says so there, under those that wait.
        var b = NDWorld.busy()
        b.session("chess", 0, "Two clocks side by side", "claude", "back", ago: 9)
        put(b)
        check("nd_answered_busy_line", d.rows["project:chess"].map { says("Answered", $0) } == true && y("project:chess") > y("project:band") && y("project:chess") < y("project:quiz") && desk().contains("5"), "\(desk()) \(y("project:chess")) \(y("project:band"))")
        b.session("old", 0, "The reminder comes twice", "claude", "back", ago: 9)
        put(b)
        check("nd_answered_fold_says", d.rows["nd:past"].map { r in drawn(r).contains { $0.stringValue.hasSuffix(", 1 answered") } } == true, d.rows["nd:past"].map { drawn($0).map(\.stringValue).joined(separator: " ") } ?? "none")
        // A question, a draft and a program that stopped at one still wait.
        var q = NDWorld()
        q.session("trip", 0, "Split the hotel", "codex", "calls", ago: 50, more: ["ask": "question", "question": "Per person or per room?"])
        q.session("tax", 0, "npm run sort", "claude", "back", ago: 40, more: ["program": true])
        put(q)
        check("nd_question_still_waits", d.nd.shown.count == 2 && desk().contains("2"), desk())
        // A conversation of Ravenry's: its answer, then its work that stopped with nothing asked.
        for (name, x) in [("talk", talkRow("idle", "Answered", ago: 30, rev: 40, ["unread": true])),
                          ("work", talkRow("waiting", "Answered", ago: 30, rev: 41, ["waiting": ["kind": "reply", "text": "Answered", "card": NSNull()], "work": "w-t", "surfaceId": "ravenry:paaaaaag"]))] as [(String, [String: Any])] {
            var t = NDWorld()
            if name == "work" { t.session("garden", 0, Self.talkTitle, "claude", "back", ago: 30, work: "w-t"); t.work("garden", "w-t", Self.talkTitle, "moving", step: (2, 4), ago: 30, n: 0, more: ["working": false]) }
            t.raw["talks"] = ["rows": [x]]
            t.plans = ["w-t": "you"]
            d.ndClose(); put(t)
            check("nd_answered_\(name)", d.rows["task:talk:t1"].map { says("Answered", $0) } == true && desk() == "Desk", "\(desk()) \(d.rows["task:talk:t1"].map { drawn($0).map(\.stringValue).joined(separator: " ") } ?? "none")")
            check("nd_answered_\(name)_to_pick_up", d.rows["past:talk:t1"].map { says("Answered", $0) } == true, d.rows.keys.filter { $0.hasPrefix("past:") }.sorted().joined(separator: " "))
            hub.testAnswers["/api/talks/one?id=t1"] = ["talk": talkWhole(x, msgs: 2)]
            let n = hub.seenSaid.count
            d.ndOpenTalk("t1"); settle(0.6)
            check("nd_answered_\(name)_open", desk() == "Desk" && d.rows["task:talk:t1"].map { !says("Answered", $0) && !says("Waiting", $0) } == true && d.fields["say:talk:t1"]?.window != nil, "\(desk()) \(d.rows["task:talk:t1"].map { drawn($0).map(\.stringValue).joined(separator: " ") } ?? "none")")
            d.ndSeenTick(now: Date())
            check("nd_answered_\(name)_read_told", hub.seenSaid.count == n + 1 && hub.seenSaid.last?["key"] as? String == (name == "talk" ? "talk:t1" : "s:\(t.key("garden"))"), "\(hub.seenSaid.suffix(1))")
        }
        // What waits on somebody else is a quiet line under Working, in days, never counted as work; with nothing at work
        // there is no Working at all. A conversation handed on is listed once, as the one that goes on.
        var o = NDWorld()
        o.session("tax", 0, "Ask for the missing receipt", "claude", "wait", ago: 15 * NDWorld.d + 3600)
        o.session("garden", 0, "The reminder comes twice", "claude", "idle", ago: 3600)
        o.sessions["garden"]?[0]["handed"] = true
        o.waits = [["project": "tax", "projectName": "Tax notes", "waitingOn": "the bank's letter", "since": NDWorld.iso(15 * NDWorld.d + 3600), "key": o.key("tax"), "title": "Ask for the missing receipt"]]
        d.ndClose(); put(o)
        let wl = d.rows["wait:\(o.key("tax"))"]
        check("nd_others_line", wl.map { says("Waits for the bank's letter", $0) && says("2 weeks ago", $0) && $0.bounds.height == 48 } == true && !says("Working"), wl.map { drawn($0).map(\.stringValue).joined(separator: " | ") } ?? "none")
        check("nd_handed_once", d.rows["past:p1"]?.window == nil && d.rows["past:p2"]?.window != nil, "")
        let agoDays = NDAgo(NDWorld.iso(15 * NDWorld.d + 3600)).stringValue
        check("nd_ago_in_days", agoDays == "2 weeks ago", agoDays)
        shots("others", [(1440, 900)])
        o.work("old", "w-before", "An older task", "accepted", more: ["accepted": ["at": NDWorld.iso(9 * NDWorld.d)], "acceptedAt": NDWorld.iso(9 * NDWorld.d)])
        put(o)
        check("nd_done_before_today", drawn().contains { $0.stringValue == "None today. The ones from before are on each project's page." }, drawn(d.nd.wait).map(\.stringValue).joined(separator: " | "))
        // A question answered on its card: one line with the question and the answer, no name over it.
        let done = talkRow("working", "Step 2 of 4", ago: 5, rev: 42, ["step": ["n": 2, "of": 4, "text": "Show them as one list"], "work": "w-t"])
        var whole = talkWhole(done, msgs: 5, plan: talkPlanOf(2, "now", started: true))
        whole["messages"] = talkMsgs(5) + [["id": "q1", "kind": "asked", "text": "Should the week start today or on Monday?", "answer": "Monday", "at": NDWorld.iso(8)]]
        var t = NDWorld(); t.raw["talks"] = ["rows": [done]]
        hub.testAnswers["/api/talks/one?id=t1"] = ["talk": whole]
        d.ndClose(); put(t); d.ndOpenTalk("t1"); settle(0.8)
        let line = drawn(d.detail).filter { $0.stringValue.contains("Should the week start today or on Monday?") }
        check("nd_asked_one_line", line.count == 1 && line[0].stringValue.hasSuffix("  Monday") && line[0].frame.height < 24, "\(line.map { "\($0.stringValue) \($0.frame.height)" })")
        shots("asked-answered", [(1440, 900)])
        d.ndClose(); hub.testAnswers["/api/talks/one?id=t1"] = nil
    }

    /// The Desk drawn from a copy of a state kept in a file (RAVENRY_MAC_DESK_COPY: { state, conversations }), to look at
    /// with one's own data. Pictures and the words drawn only, in the folder given; nothing is pressed or posted.
    private func ndCopy(_ file: String) {
        guard let j = (try? JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: file)))) as? [String: Any], let st = j["state"] as? [String: Any] else { return check("nd_copy_read", false, "not read") }
        let past: [String: Any] = ["ok": true, "ready": true, "reading": false].merging(j["conversations"] as? [String: Any] ?? [:]) { $1 }
        for q in ["recent=1&limit=200", "limit=200"] { board.hub.testAnswers["/api/conversations?\(q)"] = past }
        NSApp.appearance = NSAppearance(named: .darkAqua)
        let state = HubState(st), kind = DeskView.newDesk ? "new" : "old"
        if DeskView.newDesk { d.ndFetchPast(now: true); _ = wait(5) { !self.d.nd.past.rows.isEmpty } }
        d.pinned = state
        var words = ""
        func turn(_ name: String) {
            d.signature = ""; d.update(state); settle(1)
            picture("copy-\(kind)-\(name).png")
            words += "== \(name) squeezed: \(DeskView.newDesk ? (squeezed(d) + wrappedButtons(d)).joined(separator: " | ") : "")\n"
            for f in textFields(d) where f.window != nil && !f.isHiddenOrHasHiddenAncestor { words += f.stringValue.replacingOccurrences(of: "\n", with: " / ") + "\n" }
        }
        for (w, h) in [(1440, 900), (1100, 720)] as [(CGFloat, CGFloat)] {
            size(w, h); settle(0.3)
            turn("\(Int(w))")
            guard DeskView.newDesk else {
                // The old one scrolls: a picture a screen.
                for i in 1...4 { if let doc = d.column.documentView, doc.bounds.height > CGFloat(i) * (h - 120) { d.column.contentView.scroll(to: NSPoint(x: 0, y: CGFloat(i) * (h - 120))); settle(0.3); picture("copy-old-\(Int(w))-\(i).png") } }
                continue
            }
            d.nd.pastOpen = true; d.nd.doneOpen = true; d.nd.moreProjects = true; turn("\(Int(w))-unfolded")
            d.nd.pastAll = true; turn("\(Int(w))-all")
            d.nd.pastOpen = false; d.nd.doneOpen = false; d.nd.moreProjects = false; d.nd.pastAll = false
        }
        // Beside the copy, never in a log.
        check("nd_copy_drawn", (try? words.write(toFile: "\(file).\(kind).txt", atomically: true, encoding: .utf8)) != nil, "")
        d.pinned = nil
    }

    /// A1: the first launch, over the Desk while there is no project.
    private func ndFirst() {
        let hub = board.hub
        let day = { (n: Double) in NDWorld.iso(n * NDWorld.d) }
        let row = { (name: String, slug: String, n: Int, ago: Double, who: [String], copies: Int) -> [String: Any] in
            ["name": name, "path": "/made-up/code/\(slug)", "short": "~/code/\(slug)", "projectId": NSNull(), "conversations": n, "allConversations": max(1, n), "lastAt": day(ago), "recent": n > 0, "assistants": who, "copies": copies]
        }
        let found = [row("Garden planner", "garden-planner", 5, 0.001, ["claude", "codex"], 1), row("Recipe box", "recipe-box", 3, 1, ["claude"], 1), row("Photo sorter", "photo-sorter", 2, 3, ["codex"], 0), row("Band website", "band-website", 2, 6, ["claude"], 0),
                     row("Tax notes", "tax-notes", 0, 62, ["claude"], 0), row("Chess clock", "chess-clock", 0, 152, ["codex"], 0), row("Old portfolio", "old-portfolio", 0, 242, ["claude", "codex"], 0)]
        let agent = { (k: String, n: String, f: Bool, s: Bool) -> [String: Any] in ["kind": k, "name": n, "found": f, "signedIn": s] }
        let start: [String: Any] = ["ok": true, "folders": [], "assistants": [agent("claude", "Claude Code", true, true), agent("codex", "Codex", true, true), agent("antigravity", "Antigravity CLI", true, false), agent("opencode", "OpenCode", false, false)]]
        let skills = "/api/setup/skills?ravenryd=\(AppInstall.shared.hookRavenryd.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "")"
        var svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 21 21\"><path fill=\"#111\" d=\""
        for y in 0..<21 { for x in 0..<21 {
            let eye = { (a: Int, b: Int) -> Bool? in let i = x - a, j = y - b; guard (0...6).contains(i), (0...6).contains(j) else { return nil }; return i == 0 || i == 6 || j == 0 || j == 6 || ((2...4).contains(i) && (2...4).contains(j)) }
            if eye(0, 0) ?? eye(14, 0) ?? eye(0, 14) ?? ((x * 7 + y * 11 + x * y) % 3 == 0) { svg += "M\(x) \(y)h1v1h-1z" }
        } }
        svg += "\"/></svg>"
        hub.testAnswers["/api/onboarding"] = ["ok": true, "hints": [:] as [String: Any], "learn": [:] as [String: Any], "setup": [:] as [String: Any]]
        hub.testAnswers["/api/setup/start"] = start
        hub.testAnswers["/api/setup/projects"] = ["ok": true, "projects": found]
        hub.testAnswers["/api/phone"] = ["ok": true, "access": true, "devices": [], "app": ["svg": svg, "hosts": ["made-up"], "code": "AB12 CD34"]]
        hub.testAnswers[skills] = ["ok": true, "skills": [["kind": "claude", "hooks": "off", "installed": false], ["kind": "codex", "hooks": "on", "installed": false]]]
        for p in ["/api/project/new", "/api/setup/hooks", "/api/setup/skills", "/api/onboarding", "/api/phone/access"] { hub.testPostAnswers[p] = (200, ["ok": true, "id": "x"]) }
        // None on the board: the first launch, once, over the Desk.
        d.nd.firstDone = false; d.nd.firstAsked = false; d.nd.first = nil
        let empty = HubState(["generatedAt": NDWorld.iso(0), "projects": [], "checkpoints": [], "works": [], "pages": [], "desk": ["sessions": [], "projects": [], "waits": [], "plans": [:] as [String: Any]]])
        d.pinned = empty; d.signature = ""; d.update(empty)
        check("nd_first_shows", wait(5) { self.d.nd.first?.rows.count == 8 }, "\(d.nd.first?.rows.count ?? -1) rows")
        guard let f = d.nd.first else { return }
        settle(0.4)
        check("nd_first_alone", d.nav.isHidden && d.column.isHidden && d.nd.wait.isHidden && f.frame.width == d.bounds.width, "\(f.frame)")
        check("nd_first_agents", says("Ravenry found your agents", f) && drawn(f).filter { $0.stringValue == "Ready" }.count == 2 && says("Not signed in", f) && says("Not on this Mac", f), drawn(f).map(\.stringValue).joined(separator: " | "))
        check("nd_first_recent_ticked", f.ticked.count == 4 && f.ticked.allSatisfy { p in found.contains { $0["path"] as? String == p && $0["recent"] as? Bool == true } }, f.ticked.sorted().joined(separator: " "))
        check("nd_first_facts", says("Today, 5 recent conversations", f) && says("2 months ago, none recent", f) && says("and 1 more copy of it", f), "")
        check("nd_first_one_button", f.buttons["add"]?.title == "Add 4 projects" && says("Their 12 recent conversations come with them, ready to continue.", f), f.buttons["add"]?.title ?? "none")
        check("nd_first_says_what_it_adds", drawn(f).contains { $0.stringValue.hasPrefix("Let Claude Code and Codex ask you here.") }, "")
        check("nd_first_path_whole", drawn(d).contains { $0.stringValue == "~/code/garden-planner" && $0.frame.width + 1 >= $0.intrinsicContentSize.width }, "\(drawn(d).filter { $0.stringValue.hasPrefix("~/code/garden") }.map { ($0.frame.width, $0.intrinsicContentSize.width) })")
        shots("A1", [(1440, 900), (1100, 720), (1920, 1200)])
        // Low: the list scrolls, the button stays in the window.
        size(1100, 720); settle(0.3)
        check("nd_first_button_in_sight", frame(f.buttons["add"]).maxY <= 720 && frame(f.buttons["add"]).height > 30, "\(frame(f.buttons["add"]))")
        size(1440, 900); settle(0.3)
        // A tick off, one on, by a press and by Space; a folder by hand.
        if let r = f.rows["/made-up/code/band-website"] { click(r) }
        settle(0.2)
        check("nd_first_untick", f.buttons["add"]?.title == "Add 3 projects" && says("Their 10 recent conversations come with them, ready to continue.", f), f.buttons["add"]?.title ?? "")
        f.testFolder = "/made-up/Seed swap"
        if let b = f.buttons["folder"] { push(b) }
        settle(0.2)
        check("nd_first_folder", f.buttons["add"]?.title == "Add 4 projects" && f.ticked.contains("/made-up/Seed swap"), f.buttons["add"]?.title ?? "")
        // One refused: said, still ticked, nothing set up, the page stays.
        let from = hub.sentBodies.count
        hub.testPostAnswers["/api/project/new"] = (409, ["error": "That folder is gone."])
        if let b = f.buttons["add"] { push(b) }
        check("nd_first_refused", wait(5) { f.error?.contains("That folder is gone.") == true } && d.nd.first != nil && !hub.sentBodies[from...].contains { $0.path.hasPrefix("/api/setup/") }, f.error ?? "none")
        hub.testPostAnswers["/api/project/new"] = (200, ["ok": true, "id": "x"])
        let at = hub.sentBodies.count
        if let b = f.buttons["add"] { push(b) }
        check("nd_first_goes", wait(5) { self.d.nd.first == nil }, f.error ?? "")
        let sent = hub.sentBodies[at...]
        let made = sent.filter { $0.path == "/api/project/new" }
        check("nd_first_adds", made.count == 4 && made.allSatisfy { $0.body["open"] as? Bool == false && $0.body["existingFolder"] is String }, "\(made.count)")
        check("nd_first_sets_up", sent.filter { $0.path == "/api/setup/hooks" }.compactMap { $0.body["only"] as? String } == ["claude"] && sent.filter { $0.path == "/api/setup/skills" }.compactMap { $0.body["kind"] as? String } == ["claude", "codex"], sent.map(\.path).joined(separator: " "))
        check("nd_first_once", sent.contains { $0.path == "/api/onboarding" && ($0.body["hints"] as? [String: Any])?["first-run"] as? Bool == true }, "")
        // Marked: never again, with no project either.
        hub.testAnswers["/api/onboarding"] = ["ok": true, "hints": ["first-run": true]]
        d.nd.firstDone = false; d.nd.firstAsked = false
        d.ndAgain(); settle(0.6)
        check("nd_first_never_again", d.nd.first == nil && d.nd.firstDone && !d.column.isHidden, "")
        for p in ["/api/onboarding", "/api/setup/start", "/api/setup/projects", "/api/phone", skills] { hub.testAnswers[p] = nil }
        for p in ["/api/project/new", "/api/setup/hooks", "/api/setup/skills", "/api/onboarding", "/api/phone/access"] { hub.testPostAnswers[p] = nil }
    }

    /// A8, A8b, A8c: a lot at once.
    private func ndBusy() {
        fresh()
        put(NDWorld.busy())
        check("nd_waits_oldest_first", d.nd.order == ["call:c-garden", "call:c-recipe", "work:w-photo", "call:c-trip", "call:c-band"], d.nd.order.joined(separator: " "))
        check("nd_one_open", d.nd.open == "call:c-garden" && d.rows["call:c-garden"]?.window != nil && d.nd.order.dropFirst().allSatisfy { d.rows["line:\($0)"]?.window != nil && d.rows[$0]?.window == nil }, d.nd.open ?? "none")
        let line = d.rows["line:call:c-recipe"]
        let about = d.rows["call:c-garden"].map { self.keyRows($0).map { $0.sub ?? "" } } ?? []
        check("nd_choice_about", about == ["You see the next seven days", "The week stays still, and today moves"], "\(about)")
        check("nd_line_says", says("Recipe box", line) && says("Allow a command", line) && says("31 min", line), drawn(line).map(\.stringValue).joined(separator: ", "))
        // A finished task counts; a plan ready to start stands apart and does not.
        check("nd_count", d.nd.shown.count == 5 && d.rows["desk"].map { says("5", $0) } == true && findA11y(d.nd.wait) { $0 == "Waiting for you, 5" }, "\(d.nd.shown.count)")
        check("nd_plan_apart", y("work:w-plan") > y("line:call:c-band") && !d.nd.order.contains("work:w-plan") && says("Ready to start", d.nd.wait), "\(y("work:w-plan"))")
        // The middle holds only what works, its step and the last thing it did.
        let c = d.rows["work:w-timer"]
        check("nd_working_card", says("Step 2 of 4: Show the time left on the big screen", c) && drawn(c).contains { $0.stringValue.hasPrefix("Edited src/round.ts") } && drawn(c).contains { $0.stringValue.hasSuffix(" ago") } && says("round-timer", c),
              drawn(c).map(\.stringValue).joined(separator: " | "))
        check("nd_middle_only_works", d.column.documentView.map { doc in d.rows["work:w-photo"]?.isDescendant(of: doc) != true && !findLabel(doc) { $0 == NDWorld.garden } } ?? false)
        check("nd_folded_when_busy", d.rows["nd:past"]?.window != nil && d.rows["past:p1"]?.window == nil && says("4 tasks today"), "")
        // One line a project at the side.
        check("nd_side_one_line", d.rows["project:garden"].map { says("Waiting", $0) } == true && d.rows["project:quiz"].map { says("Working", $0) } == true && !d.rows.contains { $0.key.hasPrefix("task:") && $0.value.window != nil }, "")
        // The frame, as drawn.
        let box = frame(d.rows["nd:box"]), right = frame(d.rows["call:c-garden"])
        check("nd_frame_1440", abs(box.minY - 78) < 1.5 && abs(box.height - 48) < 1.5 && abs(box.minX - 304) < 1.5 && abs(box.width - 720) < 1.5 && abs(right.minX - 1048) < 1.5 && abs(right.width - 360) < 1.5 && abs(right.minY - 142) < 1.5, "box \(box) right \(right)")
        shots("A8", [(1440, 900), (1100, 720), (1920, 1200)])
        size(1100, 720)
        let b2 = frame(d.rows["nd:box"]), r2 = frame(d.rows["call:c-garden"])
        check("nd_frame_1100", d.ndRail && abs(b2.minY - 70) < 1.5 && abs(b2.minX - 96) < 1.5 && abs(b2.width - 564) < 3 && abs(r2.width - 384) < 3 && abs(r2.minY - 126) < 1.5 && d.rows["project:garden"]?.window == nil && d.rows["projects"]?.window != nil, "box \(b2) right \(r2)")
        let dots = frame(d.rows["footMenu"]), gear = frame(d.rows["settings"])
        check("nd_dots_over_gear", dots.height >= 28 && dots.maxY <= gear.minY && abs(dots.midX - gear.midX) < 1 && gear.maxY <= 712, "dots \(dots) gear \(gear)")
        size(1440, 900)
        // The terminal is one press from the Desk, and Desk in the same sidebar comes back.
        if let term = d.rows["terminal"], term.window != nil {
            let tf = frame(term), mf = frame(d.rows["footMenu"])
            click(term); settle(0.4)
            let there = !board.deskShown && board.deskFrame
            board.showDesk(why: "test back"); settle(0.4)
            check("nd_terminal_one_press", there && board.deskShown && tf.maxX <= mf.minX && abs(tf.midY - mf.midY) < 3, "there \(there) \(tf) \(mf)")
        } else { check("nd_terminal_one_press", false, "no button") }
        check("nd_terminal_in_menu", d.current.map { d.ndFootMenu($0).items.contains { $0.title == t("nd.terminal") } } ?? false)
        // A press opens one where it is and folds the other where it was.
        let before = d.nd.order
        if let l = d.rows["line:call:c-band"] { click(l) }
        settle(0.4)
        check("nd_opens_in_place", d.nd.open == "call:c-band" && d.nd.order == before && y("line:call:c-garden") < y("line:call:c-recipe") && y("line:call:c-trip") < y("call:c-band") && y("call:c-band") < y("work:w-plan"), "\(d.nd.open ?? "") \(d.nd.order == before)")
        let tl = d.tiles.filter { $0.key.hasPrefix("call:c-band") && $0.value.window != nil }.map { frame($0.value) }
        check("nd_pick_side_by_side", tl.count == 2 && abs(tl[0].minY - tl[1].minY) < 1 && tl[0].width > 120, "\(tl)")
        shots("A8b")
        // Words typed on one stay while another is open.
        if let f = d.fields["c-band"] { f.stringValue = "The van, but at night"; (f as? DeskSayField)?.onChange?(f.stringValue) }
        if let l = d.rows["line:call:c-garden"] { click(l) }
        settle(0.3)
        if let l = d.rows["line:call:c-band"] { click(l) }
        settle(0.3)
        check("nd_draft_kept", d.fields["c-band"]?.stringValue == "The van, but at night", d.fields["c-band"]?.stringValue ?? "no field")
        // A new one goes last, whatever its time.
        var w = NDWorld.busy()
        w.session("run", 0, "Count the hills", "claude", "card", ago: 300 * NDWorld.m)
        w.call("c-new", "run", 0, "ask", "Feet or metres?", ago: 300 * NDWorld.m, ["options": ["Feet", "Metres"]])
        // In a low window it comes in under the edge: the column says so, and a press brings it up.
        size(1100, 560)
        put(w)
        let nf = frame(d.rows["line:call:c-new"])
        let b = d.nd.more, high = d.bounds.height
        check("nd_below_says", nf.maxY > high && !b.isHidden, "\(nf) of \(high), hidden \(b.isHidden)")
        if nf.maxY > high, !b.isHidden {
            click(b); settle(0.6)
            let up = frame(d.rows["line:call:c-new"])
            check("nd_below_brings_up", up.minY > 60 && up.maxY <= high + 1, "from \(nf) to \(up)")
        } else { check("nd_below_brings_up", false, "nothing to press") }
        size(1440, 900)
        check("nd_new_goes_last", d.nd.order.last == "call:c-new" && d.nd.open == "call:c-band", d.nd.order.joined(separator: " "))
        // Drawn anew, that same one is where its wait puts it: first. The order is the wait's, and only holds while it is looked at.
        let kept = (d.nd.order, d.nd.open)
        d.nd.order = []; d.nd.open = nil; d.ndAgain(); settle(0.3)
        check("nd_drawn_anew_longest_first", d.nd.order.first == "call:c-new" && d.nd.open == "call:c-new", d.nd.order.joined(separator: " "))
        d.nd.order = kept.0; d.nd.open = kept.1; w = NDWorld.busy(); put(w)
        // Back from another page every part is as wide as the column, those put in again too.
        d.showPage("rules"); settle(0.3); d.show(project: nil); settle(0.3); d.ndAgain(); settle(0.3)
        let wide = ["nd:box", "work:w-timer", "nd:past"].map { frame(d.rows[$0]) }
        check("nd_one_width", wide.allSatisfy { abs($0.minX - 304) < 1 && abs($0.width - 720) < 1 }, "\(wide)")
        // An agent's newer version is a note at the foot: not counted, its card a press away.
        let had = d.nd.shown.count
        w.session("run", 0, "Count the hills", "claude", "moving", ago: 30)
        w.call("c-note", "run", 0, "call", "Claude Code 2.1.400 is new to Ravenry", ago: 400 * NDWorld.m, ["call": ["type": "untested", "version": "2.1.400"], "words": ["head": "Claude Code 2.1.400 is new to Ravenry", "call": ["type": "untested", "lead": "Claude Code is a newer version", "mark": "info", "title": "Claude Code 2.1.400 is new to Ravenry", "where": "Ravenry was tried on", "command": "Claude Code 2.1.333", "options": [["act": "dismiss", "label": "OK", "mark": "check", "look": "pri", "said": "Seen"], ["act": "terminal", "label": "Run it in its terminal instead", "mark": "term", "look": "", "said": "Opened"]]] as [String: Any]]])
        put(w)
        check("nd_note_not_counted", d.nd.shown.count == had && !d.nd.order.contains("call:c-note") && d.rows["note:c-note"].map { self.says("Claude Code 2.1.400 is new to Ravenry", $0) && self.y("note:c-note") > self.y("work:w-plan") } == true, "\(d.nd.shown.count) of \(had)")
        if let r = d.rows["note:c-note"] { click(r) }
        settle(0.3)
        check("nd_note_opens", d.buttons["call:c-note:dismiss"]?.window != nil && d.buttons["call:c-note:terminal"]?.window != nil, "")
        w = NDWorld.busy(); put(w)
        // Answers just given leave one line, the last.
        for i in 0..<4 { Notices.shared.answered["c-a\(i)"] = Notices.Answered(id: "c-a\(i)", project: "Recipe box", projectId: "recipe", session: nil, title: "One", said: "Allowed once \(i)", picked: false, at: Date(timeIntervalSinceNow: Double(i) - 10), decision: nil, line: "") }
        d.ndAgain(); settle(0.3)
        let said = drawn(d.nd.wait).filter { $0.stringValue.contains("Allowed once") }.map(\.stringValue)
        check("nd_answered_one_line", said.count == 1 && said[0].contains("once 3"), "\(said)")
        // Its task checked since: the line goes with it.
        var wa = w
        wa.work("recipe", "w-one", "One", "accepted", more: ["accepted": ["at": NDWorld.iso(5)]])
        put(wa)
        check("nd_answered_gone_with_task", !drawn(d.nd.wait).contains { $0.stringValue.contains("Allowed once") }, "")
        for i in 0..<4 { Notices.shared.answered["c-a\(i)"] = nil }
        put(w)
        // A title is whole while its row has the room, whatever the small line under it.
        w.work("tax", "w-long", "Sort the receipts of the whole year", "accepted", more: ["accepted": ["at": NDWorld.iso(30)]])
        put(w); d.nd.doneOpen = true; d.ndAgain(); settle(0.3)
        check("nd_done_title_whole", drawn(d).contains { $0.stringValue == "Sort the receipts of the whole year" && $0.frame.width + 1 >= $0.intrinsicContentSize.width }, "\(drawn(d).filter { $0.stringValue.hasPrefix("Sort the") }.map { ($0.frame.width, $0.intrinsicContentSize.width) })")
        d.nd.doneOpen = false; w = NDWorld.busy(); put(w)
        // A task nothing works on is where it can be picked up, never under Working.
        w.work("tax", "w-rest", "Sort the receipts", "moving", line: "Idle at step 2 of 3: Name each one", step: (2, 3), ago: 180 * NDWorld.m, more: ["working": false])
        put(w); d.nd.pastOpen = true; d.nd.pastAll = true; d.ndAgain(); settle(0.3)
        check("nd_resting_task", d.rows["work:w-rest"]?.window == nil && d.rows["past:work:w-rest"].map { self.says("Stopped at step 2 of 3", $0) } == true, "")
        if let r = d.rows["past:work:w-rest"] { click(r) }
        settle(0.3)
        check("nd_resting_opens", d.selected == "w-rest", d.selected ?? "none")
        d.ndClose(); d.nd.pastOpen = false; d.nd.pastAll = false; w = NDWorld.busy(); put(w)
        // The finished one: its result, its steps, Accept, which posts.
        if let l = d.rows["line:work:w-photo"] { click(l) }
        settle(0.4)
        let r = d.rows["work:w-photo"]
        check("nd_result", says("Your agent finished", r) && says("Your photos are grouped by place", r) && d.buttons.contains { $0.key.hasPrefix("accept:") && $0.value.window != nil }, drawn(r).map(\.stringValue).prefix(12).joined(separator: " | "))
        let pr = d.rows["proof:w-photo:0"]
        check("nd_result_checks", says("Every photo is in a place", pr) && !drawn(r).contains { ["TEST", "proven", "Each step's proof"].contains($0.stringValue) } && d.buttons["accOpen:w-photo"]?.title == "See what was checked", drawn(r).map(\.stringValue).joined(separator: " | "))
        shots("result", [(1440, 900)])
        push(d.buttons["accOpen:w-photo"])
        check("nd_result_opens", drawn(d.rows["work:w-photo"]).contains { $0.stringValue.hasPrefix("Checked with a test") } && d.buttons["accOpen:w-photo"]?.title == "Hide what was checked", "")
        shots("result-open", [(1440, 900)])
        push(d.buttons["accOpen:w-photo"])
        if let p = d.rows["proof:w-photo:0"] { click(p) }
        settle(0.4)
        check("nd_proof_opens", d.selectedProof != nil && drawn(d.detail).contains { $0.stringValue.contains("Every photo is in a place") && $0.visibleRect.height > 10 }, d.log.suffix(2).joined(separator: " | "))
        shots("proof", [(1440, 900)])
        _ = d.escape(); _ = d.escape(); settle(0.3)
        // Accept posts, once.
        board.hub.testPostAnswers["/api/works/accept"] = (200, ["ok": true])
        if let l = d.rows["line:work:w-photo"] { click(l); settle(0.3) }
        push(d.buttons["accept:w-photo"])
        check("nd_accept_posts", board.hub.sentBodies.filter { $0.path == "/api/works/accept" && $0.body["id"] as? String == "w-photo" }.count == 1 && wait(2) { d.log.contains("accepted w-photo") }, d.log.suffix(3).joined(separator: " | "))
        // An answer is posted from its card, and the next one that waits opens.
        if let l = d.rows["line:call:c-garden"] { click(l) }
        settle(0.3)
        d.log.removeAll()
        board.hub.testPostAnswers["/api/checkpoints/answer"] = (200, ["ok": true])
        if let k = d.rows["call:c-garden"].flatMap({ row in self.keyRows(row).first }) { self.press(k) }
        settle(0.5)
        check("nd_answers_in_place", board.hub.sentBodies.contains { $0.path == "/api/checkpoints/answer" && $0.body["id"] as? String == "c-garden" && ($0.body["choice"] as? NSNumber)?.intValue == 0 } && d.log.contains("answered c-garden"), d.log.joined(separator: " | "))
        check("nd_answered_leaves", wait(3) { d.nd.open != "call:c-garden" }, d.nd.open ?? "")
        // The sidebar's tasks, pressed: the folder opens in place, the Desk stays.
        if let p = d.rows["project:recipe"] { click(p) }
        settle(0.3)
        check("nd_folder_opens", d.ndHere && d.rows.contains { $0.key.hasPrefix("task:") && $0.value.window != nil } && d.rows["nd:page:recipe"]?.window != nil, d.log.suffix(2).joined(separator: " | "))
    }

    private func keyRows(_ v: NSView) -> [DeskKeyRow] { ((v as? DeskKeyRow).map { [$0] } ?? []) + v.subviews.flatMap { keyRows($0) } }
    /// A button pressed: it is what the pointer meets there, and its action runs (a press through the window waits for the
    /// real pointer's release in NSButton's own loop).
    private func push(_ b: NSButton?) {
        guard let b, b.window === window, let root = window.contentView else { return check("nd_button_there", false, "no button") }
        root.layoutSubtreeIfNeeded()
        b.scrollToVisible(b.bounds)
        let hit = root.hitTest(root.superview?.convert(b.convert(NSPoint(x: b.bounds.midX, y: b.bounds.midY), to: nil), from: nil) ?? .zero)
        check("nd_button_met_\(b.title)", hit === b || hit?.isDescendant(of: b) == true, "\(hit.map { "\(type(of: $0))" } ?? "none")")
        b.performClick(nil)
        settle(0.2)
    }
    private func press(_ r: DeskKeyRow) { r.performClick(nil) }

    /// A7 and a conversation with its question.
    private func ndAsked() {
        fresh()
        put(NDWorld.asked())
        check("nd_nothing_works", says("Nothing right now. Three agents wait for your answer.") && d.rows["past:p1"]?.window != nil && d.rows["past:p4"]?.window == nil, "")
        check("nd_side_busy_by_count", d.rows["project:garden"].map { says("Waiting", $0) } == true, "")
        shots("A7")
        // The card itself opens its conversation: no button for it; Return too, when it has the keyboard.
        let k = NDWorld.asked().key("garden")
        board.hub.testAnswers["/api/desk/chat?key=\(DeskChat.q(k))&limit=\(DeskChat.pageLimit)"] = NDWorld.chat
        if let c = d.rows["call:c-week"] {
            window.makeFirstResponder(c)
            if let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, characters: "\r", charactersIgnoringModifiers: "\r", isARepeat: false, keyCode: 36) { window.sendEvent(e) }
        }
        check("nd_return_opens", wait(3) { d.selectedSession == k }, d.log.suffix(2).joined(separator: " | "))
        _ = wait(3) { d.chat?.loaded == true }
        settle(0.5)
        let q = "Should the week start today or on Monday?", at = drawn().filter { $0.stringValue == q }
        check("nd_question_once", at.count == 1 && d.detail.map { x in at.allSatisfy { $0.isDescendant(of: x) } } == true, "\(at.count) times")
        check("nd_still_counted", d.rows["desk"].map { says("3", $0) } == true && d.nd.order.count == 3, "")
        func bands() -> Int { var n = 0; func walk(_ v: NSView) { if let b = v as? Box, b.fill == "you-t", b.window != nil, !b.isHiddenOrHasHiddenAncestor { n += 1 }; v.subviews.forEach(walk) }; walk(d); return n }
        // One question open, one place to type: the others are lines, the reply box gives its place to the question.
        check("nd_question_at_end", at.first.map { frame($0).minY > frame(d.chat?.view).maxY - 2 } == true && d.fields["say:\(k)"]?.window == nil && d.fields["c-week"]?.window != nil, "question \(frame(at.first)) chat \(frame(d.chat?.view))")
        check("nd_one_question_open", bands() == 1 && d.nd.open == nil && d.rows["line:call:c-look"]?.window != nil && d.rows["line:call:c-photo"]?.window != nil && findA11y(d.nd.wait) { $0 == "Also waiting for you, 2" }, "\(bands()) open \(d.nd.open ?? "none")")
        check("nd_box_stays", abs(frame(d.rows["nd:box"]).minY - 78) < 1.5 && d.rows["nd:past"]?.window != nil && frame(d.detail).maxY < 880, "\(frame(d.rows["nd:box"])) detail \(frame(d.detail))")
        shots("A6q")
        // One of the others pressed opens there; this one folds to a line, and a press on it folds the other back.
        if let l = d.rows["line:call:c-photo"] { click(l) }
        settle(0.4)
        check("nd_other_opens_this_folds", bands() == 1 && d.nd.open == "call:c-photo" && d.rows["nd:asksHere"]?.window != nil && says("Waiting for your answer", d.detail) && !says(q) && d.fields["say:\(k)"]?.window == nil && d.selectedSession == k, "\(bands()) \(d.nd.open ?? "none")")
        shots("question-folded", [(1440, 900)])
        if let l = d.rows["nd:asksHere"] { click(l) }
        settle(0.4)
        check("nd_question_back", bands() == 1 && d.nd.open == nil && says(q, d.detail) && d.rows["line:call:c-photo"]?.window != nil, "\(bands())")
        // A picture pasted on the answer's box goes with it: saved, shown over the words, its place in the answer.
        board.hub.testPostAnswers["/api/inbox/garden"] = (200, ["ok": true, "path": "/made-up/garden/.inbox/sun map.png"])
        let png = NSImage(size: NSSize(width: 40, height: 30), flipped: false) { r in NSColor.orange.setFill(); r.fill(); return true }.tiffRepresentation.flatMap { NSBitmapImageRep(data: $0)?.representation(using: .png, properties: [:]) } ?? Data()
        let pb = NSPasteboard(name: NSPasteboard.Name("nd-test")); pb.clearContents(); pb.setData(png, forType: .png)
        let pasted = DeskAttach.items(pb)
        (d.fields["c-week"] as? DeskSayField)?.onPictures?(pasted)
        check("nd_picture_on_answer", pasted.count == 1 && wait(3) { DeskAttach.picks[k]?.first?.path != nil }, "\(pasted.count) \(DeskAttach.picks[k]?.count ?? -1)")
        settle(0.3)
        picture("nd-answer-picture-1440-dark.png")
        var drop: DeskDropRow?
        func well(_ v: NSView) { if let r = v as? DeskDropRow { drop = r }; v.subviews.forEach(well) }
        if let x = d.detail { well(x) }
        check("nd_answer_takes_drop", drop?.onItems != nil && drop?.registeredDraggedTypes.contains(.fileURL) == true, "")
        // Words typed in the reply box before it asked are kept, and there once it is answered.
        d.drafts["say:\(k)"] = "After that, the colours"
        if let f = d.fields["c-week"] as? DeskSayField { f.stringValue = "From today"; f.onChange?("From today"); f.onSubmit?("From today") }
        settle(0.4)
        let ans = board.hub.sentBodies.last { $0.path == "/api/checkpoints/answer" }?.body
        check("nd_answer_with_picture", ans?["id"] as? String == "c-week" && ans?["text"] as? String == "From today /made-up/garden/.inbox/sun\\ map.png" && DeskAttach.picks[k] == nil, "\(ans ?? [:])")
        check("nd_reply_box_back", wait(3) { d.fields["say:\(k)"]?.window != nil && d.fields["say:\(k)"]?.stringValue == "After that, the colours" }, d.fields["say:\(k)"]?.stringValue ?? "no box")
        d.drafts["say:\(k)"] = nil
        Notices.shared.unanswer("c-week"); d.ndAgain(); settle(0.4)
        // A smaller window keeps the whole question in sight, at the conversation's foot.
        size(1100, 720); settle(0.4)
        func asks(_ v: NSView) -> DeskCallsScroll? { v as? DeskCallsScroll ?? v.subviews.lazy.compactMap { asks($0) }.first }
        let qs: DeskCallsScroll? = d.detail.flatMap { asks($0) }
        let seen: CGFloat = qs?.bounds.height ?? 0
        let whole: CGFloat = qs?.documentView?.frame.height ?? 9999
        check("nd_question_whole_when_small", d.chat?.atFoot == true && seen > 100 && seen + 1 >= whole, "\(seen) of \(whole)")
        size(1440, 900); settle(0.3)
        push(d.buttons["detailClose"])
        check("nd_closes", wait(2) { d.detail == nil && d.selectedSession == nil }, "")
    }

    /// What the Desk before did and this one keeps, each pressed here: a command approved and refused, a request
    /// allowed, a password typed, Seen, a picture up close with the recommended one marked, Esc, Undo, the usage and the
    /// checker in the menu, the card after a restart.
    private func ndCarried() {
        let hub = board.hub
        func last() -> [String: Any] { hub.sentBodies.last { $0.path == "/api/checkpoints/answer" }?.body ?? [:] }
        func open(_ k: String) { if d.nd.open != k, let l = d.rows["line:\(k)"] { click(l); settle(0.3) } }
        fresh()
        hub.testPostAnswers["/api/checkpoints/answer"] = (200, ["ok": true])
        var w = NDWorld.asked()
        w.session("recipe", 1, "Share the shopping list", "claude", "card", ago: 3 * NDWorld.m)
        w.call("c-run", "recipe", 1, "approve", "Install the photo reader", ago: 3 * NDWorld.m, ["command": "npm install photo-reader", "cwd": "/made-up/recipe", "why": "Install the photo reader?"])
        w.session("book", 0, "Find books by author", "claude", "card", ago: 2.5 * NDWorld.m)
        w.call("c-allow", "book", 0, "permission", "Run the tests?", ago: 2.5 * NDWorld.m, ["permission": ["command": "npm test"], "words": ["head": "Run the tests?", "permission": ["command": "npm test", "once": "Allow once", "refuse": "Refuse", "edit": "Edit, then allow", "session": ["before": "Allow ", "rule": "npm test", "after": " from now on", "sub": "Until this conversation ends"]]]])
        w.session("trip", 0, "Split the hotel between us", "codex", "card", ago: 2 * NDWorld.m)
        w.call("c-pass", "trip", 0, "secret", "The password of the booking site", ago: 2 * NDWorld.m, ["secret": ["to": "input"], "words": ["head": "The password of the booking site", "kind": "secret", "whoMid": "Codex", "secret": ["noun": "password", "to": "input"]]])
        w.raw = ["checker": ["on": true, "assistant": "claude", "model": "sonnet"] as [String: Any], "usage": ["title": "Plan usage", "sub": "", "assistants": []] as [String: Any], "restart": ["phase": "offer", "restartedAt": NDWorld.iso(600), "rows": [["key": "garden/x", "project": "Garden planner", "title": "Print the calendar", "state": "left"]],
                 "call": ["left": 1, "kind": "Your computer restarted", "stopped": "1 conversation stopped", "question": "Continue the conversation that was running?", "list": "Garden planner", "resumeAll": "Continue", "review": "Look first", "dismiss": "Dismiss"]] as [String: Any]]
        put(w)
        open("call:c-run")
        check("nd_kept_approve_shown", drawn(d.rows["call:c-run"]).contains { $0.stringValue.contains("npm install photo-reader") } && d.buttons["call:c-run:approve"]?.window != nil && d.buttons["call:c-run:deny"]?.window != nil, "")
        // Seen after it was looked at a second.
        let s = d.seenCalls["call:c-run"]?.key ?? "none"
        let off = DeskView.seenOff
        DeskView.seenOff = false
        d.seenTick(); d.seenTick(now: Date()); check("nd_kept_seen_not_at_once", !d.log.contains("seen \(s)"), "")
        d.seenTick(now: Date(timeIntervalSinceNow: 2.5))
        DeskView.seenOff = off
        check("nd_kept_seen", d.log.contains("seen \(s)"), "\(s): \(d.log.suffix(3))")
        shots("command", [(1440, 900)])
        push(d.buttons["call:c-run:approve"])
        check("nd_kept_approve", last()["id"] as? String == "c-run" && last()["approve"] as? Bool == true, "\(last())")
        open("call:c-allow")
        push(d.buttons["call:c-allow:edit"])
        settle(0.3)
        check("nd_kept_edit_allow", d.fields["edit:c-allow"]?.stringValue == "npm test", d.fields["edit:c-allow"]?.stringValue ?? "no field")
        push(d.buttons["call:c-allow:session"])
        check("nd_kept_permission", last()["id"] as? String == "c-allow" && last()["allow"] as? String == "session", "\(last())")
        open("call:c-pass")
        let sc = d.checkpointCards["c-pass"]?.last
        check("nd_kept_secret_shown", sc?.window != nil && sc?.secret?.field is NSSecureTextField, "")
        shots("password", [(1440, 900)])
        let sd = d.checkpointCards["c-pass"]?.last
        if let f = sd?.secret?.field { window.makeFirstResponder(f); f.currentEditor()?.insertText("tulips and rain"); settle(0.1); sd?.sendSecret() }
        settle(0.3)
        check("nd_kept_secret", last()["id"] as? String == "c-pass" && last()["secret"] as? String == "(15 characters)", "\(last())")
        // A picture to pick: large, with the recommended one said; Esc closes it, the card still open.
        put(NDWorld.busy())
        hub.testCheckpoints = NDWorld.busy().calls
        open("call:c-band")
        let marked = (0..<2).map { (d.buttons["call:c-band:pick:\($0)"] as? DeskKeyRow)?.recommended ?? false }
        check("nd_kept_recommended", marked == [false, true] && findLabel(d.rows["call:c-band"] ?? d) { $0.contains("Recommended: the van.") }, "\(marked)")
        d.tiles["call:c-band:1"]?.onClick?()
        settle(0.4)
        check("nd_kept_enlarge", d.log.contains("pick picture c-band 1"), d.log.suffix(2).joined(separator: " | "))
        let pw = textFields(board.picker).filter { $0.window != nil }.map(\.stringValue) + board.picker.buttons.values.map(\.title)
        check("nd_pick_page_letters", pw.contains("A") && pw.contains("B") && pw.contains("Pick B") && !pw.contains { ["1", "2", "Pick 1", "Pick 2"].contains($0) }, pw.joined(separator: " | "))
        picture("nd-pick-large-1440-dark.png")
        esc(); if board.front != .tab { esc() }
        settle(0.4)
        check("nd_kept_esc_picture", d.nd.open == "call:c-band" && d.rows["call:c-band"]?.window != nil && d.ndHere, "")
        hub.testCheckpoints = nil
        // Esc on an open conversation closes it.
        d.openChat(NDWorld.busy().key("garden")); settle(0.3)
        check("nd_kept_esc_conversation", d.escape() && d.detail == nil && d.ndHere, "")
        // However little it has to show, its box and Send are whole in its card.
        var one = NDWorld()
        one.session("recipe", 0, "Import a recipe from a photo", "claude", "back", ago: 60)
        put(one)
        let gk = one.key("recipe")
        d.openChat(gk); settle(1)
        let send = d.buttons["send:\(gk)"], foot = send.map { $0.convert($0.bounds, to: d.detail) } ?? .zero
        check("nd_short_chat_box_whole", send?.window != nil && foot.maxY + 8 <= (d.detail?.bounds.height ?? 0) && (d.chat?.view.scroll.documentView?.frame.height ?? 999) < 100, "\(foot) in \(d.detail?.bounds.height ?? 0), chat \(d.chat?.view.scroll.documentView?.frame.height ?? 0)")
        _ = d.escape(); put(w)
        // The answered line with its Undo.
        var undone = false
        Notices.shared.answered["c-old"] = Notices.Answered(id: "c-old", project: "Garden planner", projectId: "garden", session: nil, title: "Dates", said: "Monday", picked: false, at: Date(), decision: Notices.Decision(ids: ["d1"], scope: nil, quote: "The week starts on Monday", until: Date(timeIntervalSinceNow: 20), undoneAt: nil, undo: { undone = true }, show: nil), line: "")
        d.ndAgain(); settle(0.3)
        push(d.buttons["undo:c-old"])
        check("nd_kept_undo", undone, "")
        Notices.shared.unanswer("c-old")
        // The card after a restart, and the menu's usage.
        put(w)
        open(DeskView.restartKey)
        check("nd_kept_restart", d.buttons["restart:all"]?.window != nil && d.buttons["restart:review"]?.window != nil && d.buttons["restart:dismiss"]?.window != nil && d.rows["line:\(DeskView.restartKey)"]?.window == nil, d.nd.order.joined(separator: " "))
        shots("restart", [(1440, 900)])
        let items = d.current.map { d.ndFootMenu($0).items.map(\.title) } ?? []
        check("nd_kept_menu", items.contains("Usage") && items.contains("Updates") && items.contains("Your phone") && items.contains { $0.hasPrefix("Checks finished tasks") }, items.joined(separator: ", "))
        if let m = d.current.map({ d.ndFootMenu($0) }), let i = m.items.firstIndex(where: { $0.title == "Usage" }) { m.performActionForItem(at: i) }
        check("nd_kept_usage", wait(2) { d.usagePop?.isShown == true }, "")
        d.usagePop?.close()
        settle(0.2)
    }

    /// The halo round the focused box as the window server draws it: the ground beside the box is bluer than further out.
    private func ndHalo() {
        if let f = d.fields["nd:box"] { window.makeFirstResponder(f) }
        settle(0.5)
        guard let f = d.fields["nd:box"], let img = windowImage() else { return check("nd_halo_drawn", false, "no picture of the window") }
        var v: NSView? = f
        while let x = v, !(x is NDFocusBox) { v = x.superview }
        let b = frame(v), s = CGFloat(img.width) / d.bounds.width, rep = NSBitmapImageRep(cgImage: img)
        func blue(_ x: CGFloat, _ y: CGFloat) -> CGFloat { rep.colorAt(x: Int(x * s), y: Int(y * s)).map { $0.blueComponent - $0.redComponent } ?? 0 }
        let rows = stride(from: 0.5, through: 12.5, by: 1).map { blue(b.minX - CGFloat($0), b.midY) }
        let near = rows[2], far = rows[10]
        check("nd_halo_drawn", near > far + 0.02 && blue(b.midX, b.maxY + 2.5) > far + 0.02 && blue(b.midX, b.minY - 2.5) > far + 0.02 && blue(b.maxX + 2.5, b.midY) > far + 0.02, rows.map { String(format: "%.3f", $0) }.joined(separator: " "))
        check("nd_halo_four_points", rows[3] > far + 0.02 && rows[5] < far + 0.01, rows.map { String(format: "%.3f", $0) }.joined(separator: " "))
    }

    /// A2: nothing waits, nothing works.
    private func ndQuiet() {
        fresh()
        put(NDWorld())
        for w in [1100, 1440] as [CGFloat] { size(w, w == 1100 ? 720 : 900); settle(0.4) }
        check("nd_box_words_when_empty", (d.fields["nd:box"]?.placeholderAttributedString?.string ?? d.fields["nd:box"]?.placeholderString) == t("nd.boxPh"), "")
        check("nd_box_full", d.fields["nd:box"]?.window != nil && says("What's on your mind?") && d.rows["nd:box"]?.window == nil, "")
        check("nd_empty_says", drawn().contains { $0.stringValue.hasPrefix("Nothing yet. When an agent needs you") } && drawn().contains { $0.stringValue.hasPrefix("Nothing yet. Tasks you have checked") }, "")
        check("nd_past_five", (1...5).allSatisfy { d.rows["past:p\($0)"]?.window != nil } && d.rows["past:p6"]?.window == nil && d.buttons["nd:seeAll"]?.title == "See all 12", d.buttons["nd:seeAll"]?.title ?? "none")
        check("nd_side_tasks", d.rows["task:past:p1"]?.window != nil && d.rows["task:past:p1"].map { says("reminders", $0) } == true && d.rows["project:garden"].map { says("4 tasks", $0) } == true, drawn(d.rows["project:garden"]).map(\.stringValue).joined(separator: ","))
        ndHalo()
        shots("A2", [(1440, 900), (1100, 720), (1920, 1200)])
        // More: its search finds one, Return picks it.
        if let m = d.rows["nd:more"] { click(m) }
        settle(0.3)
        check("nd_more_opens", d.nd.menu != nil && (d.nd.menu?.rows.count ?? 0) == 9, "\(d.nd.menu?.rows.count ?? 0)")
        picture("nd-A2-many-1440-dark.png")
        d.nd.menu?.search.stringValue = "trip"
        d.nd.menu?.search.onChange?("trip")
        check("nd_more_finds", d.nd.menu?.rows.count == 1, "\(d.nd.menu?.rows.count ?? 0)")
        d.nd.menu?.search.onSubmit?("trip")
        settle(0.3)
        check("nd_more_picks", d.nd.boxProject == "trip" && d.nd.menu == nil && d.rows["nd:chip:trip"]?.window != nil, d.nd.boxProject ?? "none")
        // Said: it goes as a conversation, with its project.
        board.hub.testPostAnswers["/api/talks/new"] = (409, ["error": "Not now."])
        if let f = d.fields["nd:box"] as? DeskWrapField { f.stringValue = "Split the hotel"; f.onChange?("Split the hotel"); f.onSubmit?("Split the hotel") }
        settle(0.4)
let said = board.hub.sentBodies.last { $0.path == "/api/talks/new" }?.body
        check("nd_box_says", said?["text"] as? String == "Split the hotel" && said?["project"] as? String == "trip" && !d.talkShown && says("Not now."), "\(said ?? [:])")
        d.drafts["nd:box"] = nil
        d.show(project: nil)
        settle(0.3)
    }

    /// A5, and every way to pick one up.
    private func ndPast() {
        fresh()
        put(NDWorld())
        let hub = board.hub
        // Opened to read, its card hugging what was said.
        if let r = d.rows["past:p1"] { click(r) }
        check("nd_past_opens", wait(3) { d.nd.pastShown == "p1" && d.nd.chat?.loaded == true } && d.ndHere, d.log.suffix(2).joined(separator: " | "))
        settle(0.6)
        check("nd_past_reads", drawn(d.detail).contains { $0.stringValue.contains("The reminder comes twice when I change") } && findLabel(d.detail ?? d) { $0.contains("In its own copy") } && d.nd.chat?.rows.values.allSatisfy { $0.alphaValue == 1 } == true, "\(frame(d.nd.chat?.view)) doc \(d.nd.chat?.view.scroll.documentView?.frame ?? .zero) ")
        check("nd_past_card_hugs", frame(d.detail).height > 200 && frame(d.detail).maxY < 860 && says("11 recent conversations", d.nd.foot), "\(frame(d.detail)) \(drawn(d.nd.foot).map(\.stringValue))")
        check("nd_task_open", d.rows["task:past:p1"].map { says("Open", $0) } == true, "")
        shots("A5")
        // Continue: the same one, in its project; then its conversation with its box.
        var w = NDWorld()
        w.session("garden", 0, "The reminder comes twice", "claude", "idle", ago: 20 * NDWorld.m, branch: "reminders")
        let k = w.key("garden"), sf = String(k.split(separator: "/")[1])
        hub.testAnswers["/api/desk/chat?key=\(DeskChat.q(k))&limit=\(DeskChat.pageLimit)"] = NDWorld.chat
        hub.testPostAnswers["/api/sessions/resume"] = (200, ["ok": true, "surfaceId": sf, "projectId": "garden"])
        push(d.buttons["nd:goHere"])
        settle(0.3)
        let sent = hub.sentBodies.last { $0.path == "/api/sessions/resume" }?.body
        check("nd_continue_sends", sent?["projectId"] as? String == "garden" && sent?["sessionId"] as? String == "p1", "\(sent ?? [:])")
        check("nd_continue_waits", d.nd.pastShown == "p1" && says("Opening..."), "")
        put(w)
        check("nd_continue_lands", wait(3) { d.selectedSession == k && d.nd.pastShown == nil && d.nd.going == nil && d.fields["say:\(k)"]?.window != nil }, d.log.suffix(3).joined(separator: " | "))
        _ = wait(3) { d.chat?.loaded == true }
        settle(0.6)
        shots("A5-continued")
        d.ndClose(); settle(0.3)
        // All of them, then the older ones.
        put(NDWorld())
        push(d.buttons["nd:seeAll"])
        settle(0.4)
        check("nd_see_all", d.rows["past:p12"]?.window != nil && d.buttons["nd:go:p8"] == nil, "")
        check("nd_move_here_offered", d.buttons["nd:go:p6"]?.title == "Move here" && d.buttons["nd:go:p2"]?.title == "Continue", d.buttons["nd:go:p6"]?.title ?? "none")
        shots("past-all", [(1440, 900)])
        push(d.buttons["nd:older"])
        check("nd_older", wait(3) { d.rows["past:p13"]?.window != nil }, "")
        // Move here.
        hub.testPostAnswers["/api/sessions/move"] = (200, ["ok": true, "waiting": true, "name": "Terminal"])
        push(d.buttons["nd:go:p6"])
        settle(0.4)
        let mv = hub.sentBodies.last { $0.path == "/api/sessions/move" }?.body
        check("nd_move_sends", mv?["sessionId"] as? String == "p6" && mv?["keep"] as? String == "ravenry" && says("It moves here when it finishes its answer in Terminal."), "\(mv ?? [:])")
        // A folder not in Ravenry yet: its project first, no agent started for it, then the conversation in it.
        hub.testPostAnswers["/api/project/new"] = (200, ["ok": true, "id": "studio-site"])
        hub.testPostAnswers["/api/sessions/resume"] = (409, ["error": "Claude Code did not start."])
        push(d.buttons["nd:go:p7"])
        settle(0.6)
        let np = hub.sentBodies.last { $0.path == "/api/project/new" }?.body, rs = hub.sentBodies.last { $0.path == "/api/sessions/resume" }?.body
        check("nd_adds_project_first", np?["existingFolder"] as? String == "/made-up/Studio site" && np?["open"] as? Bool == false && rs?["projectId"] as? String == "studio-site" && rs?["sessionId"] as? String == "p7", "\(np ?? [:]) \(rs ?? [:])")
        check("nd_refused_says", says("Claude Code did not start.") && d.nd.going == nil && d.buttons["nd:go:p7"]?.window != nil, "")
    }

    // MARK: the conversations (A3a to A3d, A4a, A4b, A6)

    private static let talkTitle = NDWorld.garden
    private func talkRow(_ state: String, _ says: String, ago: TimeInterval = 60, rev: Int, _ more: [String: Any] = [:]) -> [String: Any] {
        var r: [String: Any] = ["id": "t1", "rev": rev, "title": Self.talkTitle, "project": ["id": "garden", "name": "Garden planner"], "newProject": NSNull(), "agent": ["id": "claude", "name": "Claude Code", "model": "opus", "modelName": "Opus 5.6"], "branch": NSNull(),
                                "state": state, "since": NDWorld.iso(5), "says": says, "step": NSNull(), "did": NSNull(), "waiting": NSNull(), "work": NSNull(), "surfaceId": NSNull(), "from": NSNull(), "at": NDWorld.iso(ago), "createdAt": NDWorld.iso(300)]
        r.merge(more) { $1 }
        return r
    }
    private static let talkAnswer = "The page lists plants by name, so you have to look for the thirsty ones. Three ideas:\n\n1. **Put today first.** What needs water now sits at the top of the page.\n2. **Show the week as one list.** One line per day, with its plants.\n3. **Water with one tap.** Tick a plant without opening it.\n\nI would start with the second one. It also shows what is coming."
    private func talkMsgs(_ n: Int) -> [[String: Any]] {
        let a: [String: Any] = ["id": "claude", "name": "Claude Code", "modelName": "Opus 5.6"]
        return Array([
            ["id": "m1", "kind": "you", "text": Self.talkTitle, "at": NDWorld.iso(290), "pictures": []],
            ["id": "m2", "kind": "reply", "text": Self.talkAnswer, "at": NDWorld.iso(240), "agent": a, "read": 6, "partial": false],
            ["id": "m3", "kind": "you", "text": "Let's do the second one.", "at": NDWorld.iso(200), "pictures": []],
            ["id": "m4", "kind": "reply", "text": "Here is the plan. Tell me if something should change.", "at": NDWorld.iso(190), "agent": a, "plan": 1, "partial": false],
            ["id": "m5", "kind": "started", "at": NDWorld.iso(100), "plan": 1, "branch": "week-list", "project": ["id": "garden", "name": "Garden planner"]],
            ["id": "m6", "kind": "reply", "text": "Each plant now has its days. I need one thing from you before I make the list.", "at": NDWorld.iso(20), "agent": a, "work": true, "partial": false],
        ].prefix(n))
    }
    private func talkPlanOf(_ cur: Int, _ state: String, started: Bool) -> [String: Any] {
        let s = ["Find which plants need water each day", "Show them as one list, day by day", "Make the list easy to read on a phone", "Try it all on a phone"]
        return ["rev": 1, "title": "The week as one list", "steps": s.enumerated().map { i, x in ["id": "s\(i + 1)", "n": i + 1, "kind": "do", "text": x, "state": !started ? "open" : i + 1 < cur ? "done" : i + 1 == cur ? state : "open"] as [String: Any] }, "startedAt": started ? NDWorld.iso(100) : NSNull(), "removed": []]
    }
    private func talkWhole(_ row: [String: Any], msgs: Int, plan: [String: Any]? = nil, lines: [(TimeInterval, String, String?)]? = nil, decided: Bool = false, can: [String: Any] = [:]) -> [String: Any] {
        var o = row
        o["messages"] = talkMsgs(msgs)
        o["plan"] = plan ?? NSNull()
        o["doing"] = lines.map { l in ["since": NDWorld.iso(5), "lines": l.map { ["at": NDWorld.iso($0.0), "text": $0.1, "code": $0.2 ?? NSNull()] as [String: Any] }] as [String: Any] } ?? NSNull()
        o["decided"] = decided ? [["id": "d1", "text": "Show the week as one list, one line per day", "edited": false, "saved": NSNull(), "at": NDWorld.iso(190)]] : []
        o["open"] = decided ? [["id": "o1", "text": "Water a plant with one tap", "edited": false, "saved": NSNull(), "at": NDWorld.iso(190)]] : []
        o["noted"] = []; o["others"] = []
        o["can"] = ["say": true, "stop": row["state"] as? String == "answering", "start": row["state"] as? String == "plan", "needsProject": false, "agent": true, "move": plan == nil, "delete": true].merging(can) { $1 }
        return o
    }

    /// The box, its options, a conversation from its first words to its question and its result.
    private func ndTalks() {
        let hub = board.hub, one = "/api/talks/one?id=t1"
        func body(_ p: String) -> [String: Any] { hub.sentBodies.last { $0.path == p }?.body ?? [:] }
        func count(_ p: String) -> Int { hub.sentBodies.filter { $0.path == p }.count }
        func world(_ rows: [[String: Any]], _ w: NDWorld = NDWorld()) -> NDWorld { var x = w; x.raw["talks"] = ["rows": rows]; return x }
        func show(_ row: [String: Any], _ whole: [String: Any], _ w: NDWorld = NDWorld()) { hub.testAnswers[one] = ["talk": whole]; put(world([row], w)); _ = wait(3) { (self.d.nd.talks.one?["rev"] as? NSNumber)?.intValue == (whole["rev"] as? NSNumber)?.intValue }; settle(0.4) }
        func type(_ k: String, _ s: String) { if let f = d.fields[k] { window.makeFirstResponder(f); f.currentEditor()?.selectAll(nil); f.currentEditor()?.insertText(s); settle(0.2) } else { check("nd_field_\(k)", false, "not there") } }
        fresh()
        let sonnet: [String: Any] = ["id": "claude", "name": "Claude Code", "installed": true, "models": [["id": "opus", "name": "Opus 5.6"], ["id": "sonnet", "name": "Sonnet 5.6"]]]
        hub.testAnswers["/api/talks"] = ["rows": [], "agents": [sonnet, ["id": "codex", "name": "Codex", "installed": true, "models": []], ["id": "opencode", "name": "OpenCode", "installed": false, "models": []]], "agent": ["id": "claude", "name": "Claude Code", "model": "opus", "modelName": "Opus 5.6"], "projectsRoot": "~/code"]
        // One asked before the stand-in was set would answer after it, with the test hub's own agents.
        _ = wait(5) { !self.d.nd.talks.asking }
        d.nd.talks.readAt = .distantPast
        d.nd.past.older = false; d.ndFetchPast(now: true); settle(0.3)
        put(NDWorld())
        check("nd_box_agent", wait(3) { self.says("Claude Code, Opus 5.6", self.d.rows["nd:who"]) }, "\(d.nd.talks.agents.count)")
        type("nd:box", Self.talkTitle)
        check("nd_box_send_lit", d.buttons["nd:boxSend"]?.isEnabled == true, "")
        shots("A3a")
        // Who answers: the agents here with their models, one not here said and not to be pressed.
        let m = d.whoMenu("claude", "Opus 5.6") { k, x in self.d.nd.talks.who = (k, x) }
        check("nd_agents_menu", m.items.map(\.title) == ["Claude Code", "Codex", "OpenCode, not on this Mac"] && m.items[0].submenu?.items.first?.state == .on && m.items[2].action == nil, m.items.map(\.title).joined(separator: ", "))
        m.items[0].submenu?.performActionForItem(at: 1); d.ndAgain(); settle(0.2)
        check("nd_agent_picked", says("Claude Code, Sonnet 5.6", d.rows["nd:who"]), "")
        d.nd.talks.who = nil
        // More options opens in place; a new project is named from the words.
        push(d.buttons["nd:options"])
        check("nd_options", says("Fewer options") || d.buttons["nd:options"]?.title == "Fewer options", d.buttons["nd:options"]?.title ?? "none")
        check("nd_options_folds_past", d.rows["nd:past"]?.window != nil && d.rows["past:p1"]?.window == nil, "")
        if let r = d.rows["nd:boxNew"] { click(r) }
        settle(0.3)
        type("nd:box", "Make a packing list I can share with the people I travel with")
        check("nd_new_named", d.fields["nd:newName"]?.stringValue == "Packing list" && says("~/code/packing-list"), "\(d.fields["nd:newName"]?.stringValue ?? "none") \(d.ndNewFolder())")
        check("nd_own_label_room", (d.fields.first { $0.key.lowercased().contains("label") }?.value.frame.width ?? 0) > 150, "\(d.fields.filter { $0.value.window != nil }.map { "\($0.key) \(Int($0.value.frame.width))" })")
        shots("A3b")
        type("nd:newName", "Bags for the trip")
        type("nd:box", "Make a packing list I can share")
        check("nd_new_name_kept", d.fields["nd:newName"]?.stringValue == "Bags for the trip" && says("~/code/bags-for-the-trip"), d.ndNewFolder())
        if let r = d.rows["nd.labelApp"] { click(r) }
        settle(0.2)
        type("nd:newRules", "Ask before you add a package")
        d.nd.testFolder = "/made-up/elsewhere"
        push(d.buttons["nd:folderChange"])
        d.nd.testFolder = nil
        check("nd_new_folder", says("/made-up/elsewhere/bags-for-the-trip") && d.fields["nd:newRules"]?.stringValue == "Ask before you add a package", d.ndNewFolder())
        // A picture pasted in the box: a file of its own first, its place sent.
        let png = NSImage(size: NSSize(width: 40, height: 30), flipped: false) { r in NSColor.orange.setFill(); r.fill(); return true }.tiffRepresentation.flatMap { NSBitmapImageRep(data: $0)?.representation(using: .png, properties: [:]) } ?? Data()
        let pb = NSPasteboard(name: NSPasteboard.Name("nd-talk")); pb.clearContents(); pb.setData(png, forType: .png)
        d.fields["nd:box"]?.onPictures?(DeskAttach.items(pb))
        settle(0.4)
        let pic = DeskAttach.picks["nd:box"]?.first?.path
        check("nd_box_picture", pic.map { FileManager.default.fileExists(atPath: $0) } == true && d.fields["nd:box"]?.stringValue == "Make a packing list I can share", pic ?? "none")
        picture("nd-box-picture-1440-dark.png")
        // Refused: said under the box, everything still in it.
        hub.testPostAnswers["/api/talks/new"] = (409, ["error": "There is already a project called Bags for the trip.", "code": "project"])
        push(d.buttons["nd:boxSend"])
        check("nd_new_refused", wait(3) { self.says("There is already a project called Bags for the trip.") } && d.fields["nd:box"]?.stringValue == "Make a packing list I can share" && d.fields["nd:newName"]?.stringValue == "Bags for the trip", "")
        let np = body("/api/talks/new")["newProject"] as? [String: Any]
        check("nd_new_sent", np?["name"] as? String == "Bags for the trip" && np?["parentFolder"] as? String == "/made-up/elsewhere" && np?["label"] as? String == "App" && np?["rules"] as? String == "Ask before you add a package" && body("/api/talks/new")["project"] == nil && (body("/api/talks/new")["pictures"] as? [String])?.first == pic, "\(body("/api/talks/new"))")
        if let id = DeskAttach.picks["nd:box"]?.first?.id { d.unpick("nd:box", id) }
        if let pic { try? FileManager.default.removeItem(atPath: pic) }
        // Esc folds the options; a project pressed is the one sent.
        _ = d.escape(); settle(0.3)
        check("nd_options_esc", !d.nd.talks.options && d.fields["nd:newName"]?.window == nil, "")
        d.nd.talks.clear()
        if let r = d.rows["nd:chip:garden"] { click(r) }
        type("nd:box", Self.talkTitle)
        let reading = talkRow("answering", "Reading your project", ago: 0, rev: 1, ["did": ["text": "Read src/watering-page.ts", "at": NDWorld.iso(1)]])
        let readingWhole = talkWhole(reading, msgs: 1, lines: [(5, "Claude Code started", nil), (3, "Read", "README.md"), (1, "Read", "src/watering-page.ts")])
        hub.testPostAnswers["/api/talks/new"] = (200, ["ok": true, "talk": readingWhole])
        hub.testAnswers[one] = ["talk": readingWhole]
        push(d.buttons["nd:boxSend"])
        check("nd_say_opens", wait(3) { self.d.nd.talks.open == "t1" && self.d.detail is NDTalkCard } && !d.talkShown && d.ndHere, "\(d.nd.talks.open ?? "none") talk page \(d.talkShown)")
        let sent = body("/api/talks/new")
        check("nd_say_sent", sent["text"] as? String == Self.talkTitle && sent["project"] as? String == "garden" && sent["newProject"] == nil && (d.drafts["nd:box"] ?? "").isEmpty, "\(sent)")

        // It reads: what it does, Stop, no box.
        show(reading, readingWhole)
        check("nd_reading", says("Reading your project", d.detail) && drawn(d.detail).contains { $0.stringValue == "Read src/watering-page.ts" } && d.buttons["talk:stop"]?.window != nil && d.fields["say:talk:t1"]?.window == nil && says("It can read your project. It changes nothing."), "")
        check("nd_reading_side", d.rows["task:talk:t1"].map { self.says("Reading your project", $0) } == true, "")
        shots("A3-sent")
        hub.testPostAnswers["/api/talks/stop"] = (200, ["ok": true])
        push(d.buttons["talk:stop"])
        check("nd_stop", body("/api/talks/stop")["id"] as? String == "t1", "")
        // Closed while it reads: a card under Working, a press opens it again.
        push(d.buttons["detailClose"])
        check("nd_talk_closes", wait(2) { self.d.detail == nil } && d.rows["talk:t1"]?.window != nil && says("Reading your project", d.column), "")
        if let r = d.rows["talk:t1"] { click(r) }
        check("nd_talk_reopens", wait(3) { self.d.detail is NDTalkCard }, "")

        // Answered.
        let idle = talkRow("idle", "Answered", ago: 0, rev: 2)
        show(idle, talkWhole(idle, msgs: 2))
        check("nd_answered", drawn(d.detail).contains { $0.stringValue == "Read 6 files, changed nothing" } && d.fields["say:talk:t1"]?.window != nil && d.rows["task:talk:t1"].map { self.says("Open", $0) } == true && drawn(d.detail).filter { $0.stringValue == Self.talkTitle }.count == 1, "")
        shots("A3c")
        // Words being typed stay through what it does meanwhile, the keyboard with them.
        type("say:talk:t1", "Let's do the sec")
        let f0 = d.fields["say:talk:t1"]
        show(talkRow("idle", "Answered", ago: 0, rev: 3), talkWhole(talkRow("idle", "Answered", ago: 0, rev: 3), msgs: 2))
        check("nd_talk_typing_kept", d.fields["say:talk:t1"]?.stringValue == "Let's do the sec" && d.fields["say:talk:t1"]?.currentEditor() != nil && d.fields["say:talk:t1"]?.window != nil, "\(d.fields["say:talk:t1"] === f0)")
        type("say:talk:t1", "Let's do the second one.")
        let thinking = talkRow("answering", "Reading your project", ago: 0, rev: 4)
        hub.testPostAnswers["/api/talks/say"] = (200, ["ok": true, "talk": talkWhole(thinking, msgs: 3)])
        push(d.buttons["talk:send"])
        check("nd_talk_say", body("/api/talks/say")["text"] as? String == "Let's do the second one." && (d.drafts["say:talk:t1"] ?? "").isEmpty, "\(body("/api/talks/say"))")

        // The plan, and Start.
        let planned = talkRow("plan", "Plan ready: 4 steps", ago: 0, rev: 5)
        show(planned, talkWhole(planned, msgs: 4, plan: talkPlanOf(0, "open", started: false), decided: true))
        check("nd_plan", says("Plan ready: 4 steps", d.detail) && says("Try it all on a phone", d.detail) && d.buttons["talk:start"]?.window != nil && d.buttons["talk:earlier"]?.title == "2 earlier messages", d.buttons["talk:earlier"]?.title ?? "no earlier")
        check("nd_plan_not_waiting", d.nd.shown.isEmpty && d.rows["task:talk:t1"].map { self.says("Plan ready", $0) } == true, "")
        check("nd_decided", says("Decided", d.nd.wait) && says("Show the week as one list, one line per day", d.nd.wait) && says("Still open", d.nd.wait) && says("Water a plant with one tap", d.nd.wait), "")
        shots("A3d")
        // The tick is drawn in the words' colour in both themes, never white on white.
        check("nd_tick_in_light", !sameInk("tick-c", "tx"), "")
        // A line decided: changed, taken out; one still open talked about.
        let im = d.itemMenu("t1", ["id": "d1", "text": "x", "saved": NSNull()], decided: true)
        check("nd_decided_menu", im.items.map(\.title) == ["Edit", "Keep with my decisions", "Take it out"], im.items.map(\.title).joined(separator: ", "))
        hub.testPostAnswers["/api/talks/item"] = (200, ["ok": true])
        im.performActionForItem(at: 0); settle(0.3)
        if let f = d.fields["talk:item"] { f.stringValue = "One list for the week"; f.onSubmit?("One list for the week") }
        settle(0.3)
        check("nd_decided_edit", body("/api/talks/item")["action"] as? String == "edit" && body("/api/talks/item")["text"] as? String == "One list for the week" && body("/api/talks/item")["item"] as? String == "d1", "\(body("/api/talks/item"))")
        im.performActionForItem(at: 2); settle(0.3)
        check("nd_decided_out", body("/api/talks/item")["action"] as? String == "strike", "")
        // A step moved.
        hub.testPostAnswers["/api/talks/plan"] = (200, ["ok": true])
        if let sm = d.rows["talk:step:1"]?.menuItems?() { check("nd_step_menu", sm.items.map(\.title) == ["Move up", "Move down", "Take this step out"], ""); sm.performActionForItem(at: 0); settle(0.3) }
        check("nd_step_moved", body("/api/talks/plan")["order"] as? [String] == ["s2", "s1", "s3", "s4"], "\(body("/api/talks/plan"))")
        // Closed: under Ready to start, not counted as waiting.
        push(d.buttons["detailClose"])
        check("nd_plan_ready_to_start", says("Ready to start", d.nd.wait) && d.rows["plan:t1"]?.window != nil && d.nd.shown.isEmpty, "")
        if let r = d.rows["plan:t1"] { click(r) }
        check("nd_plan_opens", wait(3) { self.d.buttons["talk:start"]?.window != nil }, "")
        // Changed meanwhile: said, and nothing starts; then it starts.
        hub.testPostAnswers["/api/talks/start"] = (409, ["error": "The plan changed. Read it again, then press Start.", "code": "changed"])
        push(d.buttons["talk:start"])
        check("nd_start_changed", wait(3) { self.says("The plan changed. Read it again, then press Start.") } && body("/api/talks/start")["rev"] as? Int == 1, "\(body("/api/talks/start"))")
        let at1: [String: Any] = ["branch": "week-list", "step": ["n": 1, "of": 4, "text": "Find which plants need water each day"], "work": "w-week", "surfaceId": "ravenry:paaaaaag"]
        let works = talkRow("working", "Step 1 of 4: Find which plants need water each day", ago: 0, rev: 6, at1)
        let worksWhole = talkWhole(works, msgs: 5, plan: talkPlanOf(1, "now", started: true), lines: [(5, "You pressed Start", nil), (3, "Made its own copy of the project", nil), (1, "Read", "src/schedule.ts")], decided: true)
        hub.testPostAnswers["/api/talks/start"] = (200, ["ok": true, "work": "w-week", "talk": worksWhole])
        push(d.buttons["talk:start"])
        var w = NDWorld()
        w.session("garden", 0, "The week as one list", "claude", "moving", ago: 5, branch: "week-list", now: "Working", tool: "Read src/schedule.ts", work: "w-week")
        w.work("garden", "w-week", "The week as one list", "moving", line: "Step 1 of 4: Find which plants need water each day", step: (1, 4), branch: "week-list", ago: 5, n: 0, more: ["talk": "t1"])
        show(works, worksWhole, w)
        check("nd_works", says("Working on step 1 of 4", d.detail) && says("Find which plants need water each day", d.detail) && drawn(d.detail).contains { $0.stringValue == "Read src/schedule.ts" } && d.buttons["talk:start"]?.window == nil && d.buttons["talk:earlier"]?.title == "4 earlier messages", d.buttons["talk:earlier"]?.title ?? "none")
        check("nd_task_once", d.rows["task:talk:t1"].map { self.says("Step 1 of 4", $0) } == true && d.rows["task:work:w-week"] == nil && d.rows["task:session:\(w.key("garden"))"] == nil, "")
        // What it did last is whole while the card has the room.
        check("nd_log_whole", drawn(d.detail).contains { $0.stringValue == "Made its own copy of the project" && $0.frame.width + 1 >= $0.cell!.cellSize(forBounds: NSRect(x: 0, y: 0, width: 4000, height: 100)).width }, "\(drawn(d.detail).filter { $0.stringValue.hasPrefix("Made") }.map { $0.frame.width })")
        shots("A4a")
        // Its work and its session, pressed anywhere, are this same conversation.
        push(d.buttons["detailClose"])
        check("nd_work_has_its_name", d.rows["work:w-week"].map { self.says(Self.talkTitle, $0) } == true, "")
        if let r = d.rows["work:w-week"] { click(r) }
        check("nd_work_opens_talk", wait(3) { self.d.nd.talks.open == "t1" && self.d.selectedSession == nil }, "")
        _ = d.escape(); settle(0.2)
        check("nd_talk_esc", d.nd.talks.open == nil && d.detail == nil, "")
        d.openChat(w.key("garden"))
        check("nd_session_opens_talk", wait(3) { self.d.nd.talks.open == "t1" && self.d.selectedSession == nil }, "")

        // It asks: the question at its end, once, in place of the box.
        var q = NDWorld()
        q.session("garden", 0, "The week as one list", "claude", "card", ago: 20, branch: "week-list", work: "w-week")
        q.work("garden", "w-week", "The week as one list", "moving", line: "Step 1 of 4", step: (1, 4), branch: "week-list", ago: 20, n: 0, more: ["talk": "t1", "working": false])
        q.call("c-start", "garden", 0, "ask", "Should the week start today or on Monday?", ago: 20, ["workId": "w-week", "options": ["Today", "Monday"], "words": ["head": "Should the week start today or on Monday?", "about": ["The next seven days, most urgent first", "The same days for the whole week"]]])
        let asks = talkRow("waiting", "Waiting for you", ago: 0, rev: 7, at1.merging(["waiting": ["kind": "question", "text": "Should the week start today or on Monday?", "card": "c-start"]]) { $1 })
        d.drafts["say:talk:t1"] = "And make it blue"
        show(asks, talkWhole(asks, msgs: 5, plan: talkPlanOf(1, "waiting", started: true), lines: [(9, "Read", "src/schedule.ts"), (6, "Added", "src/week-list.ts"), (3, "Ran the tests, 12 passed", nil)], decided: true), q)
        let question = "Should the week start today or on Monday?"
        check("nd_talk_asks_once", drawn().filter { $0.stringValue == question }.count == 1 && says(question, d.detail) && d.fields["say:talk:t1"]?.window == nil && says("Nothing else.", d.nd.wait) && d.rows["desk"].map { self.says("1", $0) } == true, "\(drawn().filter { $0.stringValue == question }.count)")
        check("nd_talk_step_waits", says("Step 1 of 4", d.detail) && !says("Working on step 1 of 4"), "")
        shots("A4b")
        // All that was said, the plan on one line in it.
        let asks6 = asks.merging(["rev": 8]) { $1 }
        show(asks6, talkWhole(asks6, msgs: 6, plan: talkPlanOf(1, "waiting", started: true), decided: true), q)
        push(d.buttons["talk:earlier"])
        check("nd_talk_all", drawn(d.detail).contains { $0.stringValue.hasPrefix("Read 6 files") } && says("The plan, 4 steps", d.detail) && says("Let's do the second one.", d.detail) && says(question, d.detail), "")
        shots("A6", [(1440, 900), (1440, 1000), (1100, 720)])
        if let r = d.rows["talk:planLine"] { click(r); settle(0.3) }
        check("nd_plan_unfolds", says("Try it all on a phone", d.detail), "")
        d.nd.talks.plan = false; d.nd.talks.all = false; d.ndAgain(); settle(0.2)
        // Another that waits, opened at the right: this one folds to a line, and comes back.
        var q2 = q
        q2.session("photo", 0, "Group photos by place", "codex", "card", ago: 60)
        q2.call("c-blur", "photo", 0, "ask", "Keep the blurred ones?", ago: 60, ["options": ["Keep", "Leave out"]])
        put(world([asks6], q2))
        check("nd_talk_other_is_line", d.rows["line:call:c-blur"]?.window != nil && !says("Keep the blurred ones?"), "")
        if let l = d.rows["line:call:c-blur"] { click(l); settle(0.4) }
        check("nd_talk_folds_its_question", says("Keep the blurred ones?") && !says(question) && d.rows["nd:asksHere"]?.window != nil, "")
        if let l = d.rows["nd:asksHere"] { click(l); settle(0.4) }
        check("nd_talk_question_back", says(question, d.detail) && !says("Keep the blurred ones?"), "")
        put(world([asks6], q)); settle(0.2)
        // Answered from the conversation: the box back with the words that were in it.
        hub.testPostAnswers["/api/checkpoints/answer"] = (200, ["ok": true])
        if let r = d.buttons["call:c-start:opt:1"] as? DeskKeyRow ?? d.buttons.first(where: { $0.key.hasPrefix("call:c-start") && $0.value is DeskKeyRow })?.value as? DeskKeyRow { press(r) }
        settle(0.4)
        check("nd_talk_answers", body("/api/checkpoints/answer")["id"] as? String == "c-start", "\(body("/api/checkpoints/answer")) \(d.buttons.keys.filter { $0.contains("c-start") })")
        let again = talkRow("working", "Step 2 of 4: Show them as one list, day by day", ago: 0, rev: 9, at1.merging(["step": ["n": 2, "of": 4, "text": "x"]]) { $1 })
        show(again, talkWhole(again, msgs: 6, plan: talkPlanOf(2, "now", started: true), decided: true), w)
        check("nd_talk_box_back", d.fields["say:talk:t1"]?.window != nil && d.fields["say:talk:t1"]?.stringValue == "And make it blue" && says("Working on step 2 of 4", d.detail), d.fields["say:talk:t1"]?.stringValue ?? "none")
        Notices.shared.unanswer("c-start")
        d.drafts["say:talk:t1"] = nil

        // Finished: to check in the conversation, accepted there.
        var r = NDWorld()
        r.work("garden", "w-week", "The week as one list", "ready", ago: 30, more: ["talk": "t1", "readyAt": NDWorld.iso(30), "allProven": true, "proven": 1, "total": 1, "result": ["title": "The week is one list", "line": "One line a day, the thirsty ones first."],
                                                                                    "checks": [["key": "k1", "text": "Each day shows its plants", "frozen": true, "proven": true, "proof": ["kind": "test", "state": "proven", "at": NDWorld.iso(60)]]], "steps": []])
        let ready = talkRow("waiting", "Waiting for you", ago: 0, rev: 10, at1.merging(["step": NSNull(), "surfaceId": NSNull(), "waiting": ["kind": "check", "text": "The week is one list", "card": NSNull()]]) { $1 })
        show(ready, talkWhole(ready, msgs: 6, plan: talkPlanOf(5, "now", started: true), decided: true), r)
        check("nd_talk_result", says("The week is one list", d.detail) && says("All 4 steps done", d.detail) && d.buttons["accept:w-week"]?.window != nil, d.buttons.keys.filter { $0.contains("w-week") }.joined(separator: " "))
        shots("talk-result", [(1440, 900)])
        hub.testPostAnswers["/api/works/accept"] = (200, ["ok": true])
        push(d.buttons["accept:w-week"])
        check("nd_talk_accept", wait(3) { body("/api/works/accept")["id"] as? String == "w-week" }, "\(body("/api/works/accept"))")
        // Done: among the past ones once closed, Continue opens it.
        let done = talkRow("done", "Done at 10:58", ago: 1, rev: 11, at1.merging(["step": NSNull(), "surfaceId": NSNull()]) { $1 })
        show(done, talkWhole(done, msgs: 6, plan: talkPlanOf(5, "now", started: true), decided: true))
        push(d.buttons["detailClose"])
        check("nd_talk_past", d.rows["past:talk:t1"]?.window != nil && (d.rows["past:talk:t1"].map { y("past:p1") > frame($0).minY } ?? false), "")
        push(d.buttons["nd:go:talk:t1"])
        check("nd_talk_past_opens", wait(3) { self.d.nd.talks.open == "t1" }, "")
        // Gone elsewhere: it closes.
        d.ndTalkMoved(["id": "t1", "rev": 12, "deleted": true])
        check("nd_talk_gone_closes", wait(2) { self.d.nd.talks.open == nil && self.d.detail == nil }, "")

        // With no project, Start asks which.
        let loose = talkRow("plan", "Plan ready: 4 steps", ago: 0, rev: 13, ["project": NSNull()])
        show(loose, talkWhole(loose, msgs: 4, plan: talkPlanOf(0, "open", started: false), can: ["needsProject": true]))
        d.ndOpenTalk("t1"); _ = wait(3) { self.d.buttons["talk:start"]?.window != nil }; settle(0.3)
        d.nd.testMenus = true
        let before = count("/api/talks/start")
        push(d.buttons["talk:start"])
        check("nd_start_asks_project", count("/api/talks/start") == before && d.nd.startMenu?.items.first?.title == "Garden planner", d.nd.startMenu?.items.map(\.title).joined(separator: ", ") ?? "no menu")
        d.nd.startMenu?.performActionForItem(at: 0); settle(0.3)
        check("nd_start_in_project", body("/api/talks/start")["project"] as? String == "garden", "\(body("/api/talks/start"))")
        d.nd.testMenus = false
        d.ndClose()

        // Nothing leads to the old page: every way in fills the box or opens the conversation.
        put(NDWorld())
        d.showTalk(); settle(0.3)
        check("nd_no_talk_page", !d.talkShown && d.ndHere && d.fields["nd:box"]?.window != nil, "")
        d.show(project: "photo"); settle(0.3)
        d.talkAbout("About the photos", project: "photo"); settle(0.3)
        check("nd_talk_about_fills", !d.talkShown && d.ndHere && d.fields["nd:box"]?.stringValue == "About the photos" && d.current.flatMap { self.d.ndBoxPicked($0) } == "photo", d.fields["nd:box"]?.stringValue ?? "none")
        check("nd_no_talk_menu", d.current.map { !self.d.ndFootMenu($0).items.contains { $0.title == t("nav.talk") } } == true, "")
        d.drafts["nd:box"] = nil
        hub.testAnswers[one] = nil
        hub.testAnswers["/api/talks"] = nil
        fresh()
    }

    /// Whether an icon is drawn the same dark and light.
    private func sameInk(_ name: String, _ tint: String) -> Bool {
        func ink(_ dark: Bool) -> CGFloat {
            guard let img = SharedIcons.image(name, color: tint, size: 20, dark: dark), let tiff = img.tiffRepresentation, let r = NSBitmapImageRep(data: tiff) else { return -1 }
            var sum: CGFloat = 0, n: CGFloat = 0
            for x in 0..<r.pixelsWide { for y in 0..<r.pixelsHigh { if let c = r.colorAt(x: x, y: y)?.usingColorSpace(.sRGB), c.alphaComponent > 0.6 { sum += c.brightnessComponent; n += 1 } } }
            return n > 0 ? sum / n : -1
        }
        let a = ink(true), b = ink(false)
        return a < 0 || b < 0 || abs(a - b) < 0.3
    }
}
