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
        return HubState(["projects": projects, "checkpoints": calls, "works": works, "pages": [], "desk": ["sessions": desk, "projects": status, "waits": [], "plans": Dictionary(works.map { ($0["id"] as! String, "work") }, uniquingKeysWith: { a, _ in a }), "counts": [:]] as [String: Any]].merging(raw) { $1 })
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
        ndBusy()
        ndAsked()
        ndCarried()
        ndQuiet()
        ndPast()
        d.pinned = nil
        fresh()
        d.ndAgain(); settle(0.5)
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
        put(w)
        check("nd_below_says", d.rows["nd:below"].map { !$0.isHidden } == true || frame(d.rows["line:call:c-new"]).maxY < 900, "\(frame(d.rows["line:call:c-new"]))")
        check("nd_new_goes_last", d.nd.order.last == "call:c-new" && d.nd.open == "call:c-band", d.nd.order.joined(separator: " "))
        // Drawn anew, that same one is where its wait puts it: first. The order is the wait's, and only holds while it is looked at.
        let kept = (d.nd.order, d.nd.open)
        d.nd.order = []; d.nd.open = nil; d.ndAgain(); settle(0.3)
        check("nd_drawn_anew_longest_first", d.nd.order.first == "call:c-new" && d.nd.open == "call:c-new", d.nd.order.joined(separator: " "))
        d.nd.order = kept.0; d.nd.open = kept.1; w = NDWorld.busy(); put(w)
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
        picture("nd-pick-large-1440-dark.png")
        esc(); if board.front != .tab { esc() }
        settle(0.4)
        check("nd_kept_esc_picture", d.nd.open == "call:c-band" && d.rows["call:c-band"]?.window != nil && d.ndHere, "")
        hub.testCheckpoints = nil
        // Esc on an open conversation closes it.
        d.openChat(NDWorld.busy().key("garden")); settle(0.3)
        check("nd_kept_esc_conversation", d.escape() && d.detail == nil && d.ndHere, "")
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
        board.hub.testPostAnswers["/api/talk/say"] = (200, ["ok": true])
        if let f = d.fields["nd:box"] as? DeskWrapField { f.stringValue = "Split the hotel"; f.onChange?("Split the hotel"); f.onSubmit?("Split the hotel") }
        settle(0.4)
        check("nd_box_says", board.hub.sentBodies.contains { $0.path == "/api/talk/say" && $0.body["text"] as? String == "In Trip budget: Split the hotel" } && d.talkShown, "\(board.hub.sentBodies.last.map { "\($0)" } ?? "none")")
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
}
