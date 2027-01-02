// --screen newdesklive: the new Desk on a hub and a real Claude Code of its own (apps/macos/scripts/deskpass.mjs, run by
// hand: it uses the account signed in on this Mac). Every step is a press in the app: the box, the plan, Start, the
// question answered on its card, the result accepted, then a past conversation continued in a copy of the project that
// stands outside its folder.

import AppKit

extension SelfTestBoard {
    func screenNewDeskLive() {
        let d = board.desk, t0 = Date()
        let env = ProcessInfo.processInfo.environment
        let pid = env["RAVENRY_MAC_LIVE_PROJECT"] ?? "watering-days", past = env["RAVENRY_MAC_LIVE_PAST"] ?? ""
        func say(_ name: String, _ ok: Bool, _ detail: String) { check("live_\(name)", ok, "at \(Int(Date().timeIntervalSince(t0))) s: \(detail)") }
        func push(_ b: NSButton?) { guard let b, b.window != nil, b.isEnabled else { return say("button", false, b?.title ?? "none") }; b.scrollToVisible(b.bounds); b.performClick(nil); settle(0.3) }
        func row() -> [String: Any]? { d.current.flatMap { d.ndTalkRow($0, d.nd.talks.open) } }
        func state() -> String { row()?["state"] as? String ?? "none" }
        func type(_ k: String, _ s: String) { guard let f = d.fields[k] else { return say("field", false, k) }; window.makeFirstResponder(f); f.currentEditor()?.selectAll(nil); f.currentEditor()?.insertText(s); settle(0.3) }
        func pic(_ n: String) { settle(0.5); picture("live-\(n).png") }
        func lastReply() -> String { (d.nd.talks.one?["messages"] as? [[String: Any]] ?? []).last { $0["kind"] as? String == "reply" }.map { "\($0["text"] as? String ?? "") \($0["error"] as? String ?? "")" } ?? "no reply" }
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1440, 900)
        board.showDesk(why: "live")
        _ = wait(20) { d.current?.project(pid) != nil && d.nd.talks.agents.count > 0 }
        say("desk", d.current?.project(pid) != nil && d.fields["nd:box"]?.window != nil, "agents \(d.nd.talks.agents.compactMap { $0["id"] as? String })")

        // An open question, read from the project.
        d.ndOpenBox(); settle(0.3)
        d.ndPickProject(pid)
        let m = d.whoMenu("claude", nil) { k, x in d.nd.talks.who = (k, x); d.ndAgain() }
        if let i = m.items.first(where: { $0.title == "Claude Code" })?.submenu, let n = i.items.firstIndex(where: { $0.title.contains("Haiku") }) { i.performActionForItem(at: n) }
        settle(0.3)
        type("nd:box", "How could the list of plants be easier to read? Two short ideas.")
        pic("1-box")
        push(d.buttons["nd:boxSend"])
        say("sent", wait(20) { d.nd.talks.open != nil }, d.nd.talks.errors["box"] ?? state())
        _ = wait(15) { (d.nd.talks.one?["doing"] as? [String: Any])?["lines"] != nil }
        settle(2); pic("2-reading")
        say("answered", wait(180) { state() == "idle" || state() == "plan" }, lastReply().replacingOccurrences(of: "\n", with: " / "))
        pic("3-answered")

        // A plan, with a question for the person in it.
        let key = "say:talk:\(d.nd.talks.open ?? "")"
        if state() != "plan" {
            type(key, "Make it a plan of two steps, please. Step 1: ask me whether the list starts today or on Monday, with those two choices, and wait for my answer. Step 2: write the plants, one line a day from the day I chose, in a new file week.txt. It is done when week.txt exists and its first line names the day I chose.")
            push(d.buttons["talk:send"])
            say("plan", wait(240) { state() == "plan" && d.buttons["talk:start"]?.window != nil }, "\(state()): \(((d.nd.talks.one?["plan"] as? [String: Any])?["steps"] as? [[String: Any]] ?? []).compactMap { "\($0["kind"] ?? "") \($0["text"] ?? "")" }.joined(separator: " | ")) \(lastReply().prefix(200))")
        }
        pic("4-plan")
        push(d.buttons["talk:start"])
        say("started", wait(60) { ["working", "waiting"].contains(state()) }, "\(state()) \(d.nd.talks.errors["start:\(d.nd.talks.open ?? "")"] ?? "") branch \(row()?["branch"] ?? "none")")
        settle(3); pic("5-working")

        // What it asks, each answered on its card in the conversation; then its result.
        var asked = false, allowed = 0, over = false
        let end = Date(timeIntervalSinceNow: 420)
        while Date() < end, !over {
            settle(1)
            guard state() == "waiting", let w = row()?["waiting"] as? [String: Any] else { if state() == "done" { over = true }; continue }
            let kind = w["kind"] as? String ?? ""
            let seen = d.buttons.filter { $0.value.window != nil && $0.value.isEnabled }
            if kind == "check" { break }
            if kind == "command" || seen.keys.contains(where: { $0.hasSuffix(":once") }), let b = seen.first(where: { $0.key.hasSuffix(":session") || $0.key.hasSuffix(":once") || $0.key.hasSuffix(":approve") }) { allowed += 1; log("allow \(w["text"] ?? "")"); push(b.value); settle(2); continue }
            if let b = seen.values.compactMap({ $0 as? DeskKeyRow }).first(where: { $0.title.contains("Monday") || $0.accessibilityLabel()?.contains("Monday") == true }) {
                pic(asked ? "6-question-again" : "6-question")
                say("question", d.fields[key]?.window == nil, "\(w["text"] ?? "") (kind \(kind))")
                b.performClick(nil); asked = true
                settle(3); pic("7-answered-question"); continue
            }
            if kind == "reply" || kind == "question", d.fields[key]?.window != nil { say("asked_in_words", true, "\(w["text"] ?? "")"); type(key, "Monday."); push(d.buttons["talk:send"]); asked = true; settle(3) }
        }
        say("asked", asked, "allowed \(allowed) commands on their cards")
        let accept = d.buttons.first { $0.key.hasPrefix("accept:") && $0.value.window != nil }
        say("finished", accept != nil || state() == "done", "\(state()) \(row()?["says"] ?? "") \(row()?["waiting"] ?? "")")
        pic("8-result")
        if let accept { push(accept.value); say("accepted", wait(30) { state() == "done" || state() == "idle" || row() == nil }, "\(state()) \(row()?["says"] ?? "")") }
        settle(1); pic("9-accepted")

        // A conversation had in a terminal, in a copy of the project outside its folder.
        d.ndClose(); d.nd.past.older = true; d.ndFetchPast(now: true)
        let there = wait(30) { d.ndFetchPast(now: true); self.settle(1); return d.nd.past.rows.contains { $0["sessionId"] as? String == past } }
        let r = d.nd.past.rows.first { $0["sessionId"] as? String == past }
        say("past_listed", there, "\(r?["title"] ?? "none") in \((r?["project"] as? [String: Any])?["name"] ?? "no project") copy \(r?["copy"] ?? "") \(r?["folder"] ?? "")")
        d.nd.pastOpen = true; d.nd.pastAll = true; d.ndAgain(); settle(0.5)
        pic("10-past")
        if there {
            push(d.buttons["nd:go:\(past)"])
            say("continued", wait(60) { d.selectedSession != nil && d.chat?.loaded == true }, "\(d.selectedSession ?? "none") \(d.nd.errors[past] ?? "")")
            settle(6); pic("11-continued")
            let k = d.selectedSession ?? ""
            say("where", d.detail.map { findLabel($0) { $0.contains("reminders") } } ?? false, "its branch in its head, said before: \(findLabel(d.detail ?? d) { $0.contains("Say only: kept") })")
            if d.fields["say:\(k)"]?.window != nil {
                type("say:\(k)", "Which word did I ask you to remember? Answer with that word three times.")
                push(d.buttons["send:\(k)"] ?? d.buttons["nd:chatSend"])
                let ok = wait(60) { (d.chat?.items ?? []).contains { $0["kind"] as? String == "reply" && ($0["text"] as? String ?? "").lowercased().components(separatedBy: "marigold").count >= 4 } }
                say("goes_on", ok, "its answer has the word said in the terminal")
                pic("12-said")
            } else { say("goes_on", false, "no box \(d.fields.keys.sorted())") }
        }
    }
    private func log(_ s: String) { board.desk.log.append(s) }
}
