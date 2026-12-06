// Said to a session from its open chat, as in a chat app (2026-12-01: "The chat feels a bit sluggish, when sending a
// message there's a delay before it appears, it should feel like a real chat app"): his bubble is in the chat in the
// same pass as Return (DeskChat.sent), Sending under it and Thinking under that; the box empty at once and still his
// (0.1.123 kept his words in it until the hub answered: "When sending a message the message stays in the input while it
// already appeared in the feed"), nothing else on the Desk drawn again, another message can follow at once. The hub
// types it (POST /api/desk/reply): the mark goes once the session took it (taken, or queued while it works); not
// sent, his bubble says why with Try again and its x to dismiss it, at its place in time, and his words come back into
// the box when it is empty; the same words sent again are that bubble again, never a second copy. What the session writes comes as it is written (the hub's events stream `chat`,
// DeskChat.pull).

import AppKit

extension DeskView {
    /// Messages waiting their turn, by session: the hub types one at a time (a second typed while the first still is
    /// would be refused as half-typed words), so each goes once the one before it was typed, in order.
    private static var sayQueue: [String: [() -> Void]] = [:]
    private static var saying: Set<String> = []

    /// The words of a reply sent from a session's chat box, typed into the session (person-only).
    /// `again`: Try again pressed (the box, maybe typed in since, left as it is).
    func chatSay(_ x: HubDeskSession, _ body: [String: Any], key: String, in c: DeskChat, again: Bool = false, done: ((Bool) -> Void)?) {
        guard let h = host else { return }
        let text = (body["text"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        // The box empty: at once on Send; on Try again, when it still holds these words (put back when it was refused).
        if !again || (fields[key]?.stringValue ?? "").trimmingCharacters(in: .whitespacesAndNewlines) == text { setBox(key, "") }
        c.sending(text)
        log.append("reply \(x.key): \(text)")
        var b = body
        b["projectId"] = x.project
        b["surfaceId"] = x.surfaceId
        let k = x.key
        let go = { [weak self, weak c] in
            guard let self else { DeskView.saying.remove(k); return }
            self.postSay(h, b, x: x, key: key, text: text, c: c, body: body, done: done)
        }
        if DeskView.saying.contains(k) { DeskView.sayQueue[k, default: []].append(go); return }
        DeskView.saying.insert(k)
        go()
    }

    private func postSay(_ h: DeskHost, _ b: [String: Any], x: HubDeskSession, key: String, text: String, c: DeskChat?, body: [String: Any], done: ((Bool) -> Void)?) {
        let k = x.key
        h.hub.post("/api/desk/reply", b) { [weak self, weak c] code, j in
            // The next one waiting, now this one is typed (or refused).
            defer {
                if var q = DeskView.sayQueue[k], !q.isEmpty { let n = q.removeFirst(); DeskView.sayQueue[k] = q.isEmpty ? nil : q; n() } else { DeskView.saying.remove(k) }
            }
            guard let self else { return }
            if code == 200 {
                // Its machine away (docs/REMOTE.md, F4): the hub keeps his words and sends them once it is back.
                if j["queued"] as? Bool == true { self.log.append("waits \(x.key)"); c?.waits(text); done?(true); return }
                self.log.append(j["steered"] as? Bool == true ? "steered \(x.key)" : "replied \(x.key)")
                c?.typed(text)
                done?(true)
            } else {
                let e = j["error"] as? String ?? t("desk.notSent")
                self.log.append("reply \(x.key) refused \(code): \(e)")
                // His words back in the box when it is empty (he can change them), Try again under his bubble.
                if (self.fields[key]?.stringValue ?? self.drafts[key] ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { self.setBox(key, text) }
                let again = { [weak self, weak c] in
                    guard let self, let c else { return }
                    self.chatSay(x, body, key: key, in: c, again: true, done: done)
                }
                // His own half-typed words in its prompt were why: Clear it and send (POST /api/desk/draft, the
                // words the hub named, left alone if they changed since), then these words as Try again sends them.
                let clear: (() -> Void)? = (j["draft"] as? String).map { draft in
                    { [weak c] in
                        h.hub.post("/api/desk/draft", ["projectId": x.project, "surfaceId": x.surfaceId, "act": "clear", "draft": draft]) { [weak c] code2, j2 in
                            if code2 == 200 { again(); return }
                            let e2 = j2["error"] as? String ?? t("desk.notSent")
                            c?.refused(text, why: e2, retry: again)
                        }
                    }
                }
                c?.refused(text, why: e, clear: clear, retry: again)
            }
        }
    }

    /// Stop and say this (the steer picture A): the turn stopped, then the box's words and what was added to it sent at
    /// once after, as Return sends them (Attach.swift sayTo): shown in its chat at once with the pictures; while one
    /// still saves it goes once saved.
    func stopAndSay(_ x: HubDeskSession, work: String, words: String) {
        let k = x.key
        let picks = DeskAttach.picks[k] ?? []
        if picks.contains(where: { $0.saving }) {
            DeskAttach.waiting[k] = { [weak self] in self?.stopAndSay(x, work: work, words: words) }
            log.append("attach stop and say waits \(k)")
            return
        }
        DeskAttach.picks[k] = nil
        let files: [[String: Any]] = picks.map { p in ["name": p.name, "size": p.size, "type": p.image != nil ? "image/png" : "", "local": p.image as Any] }
        if let c = chat, c.key == k { c.sent(words, files: files) }
        streamStop(x, work: work, text: words.isEmpty ? nil : words, picks: picks)
    }

    /// What one message to a session may be: the hub's SAY_MAX (server/index.mjs deskWrite), 200 KB of its words in
    /// UTF-8. Below it a long text pasted goes whole (2026-12-04: the hub cut it at 8,000 characters, and this Mac did
    /// too).
    static let sayMax = 200 * 1024

    /// Words past what a session takes: said in red under their box before anything is sent or drawn, the words kept in
    /// the box (true); else false.
    func sayTooLong(_ key: String, _ text: String) -> Bool {
        let n = text.trimmingCharacters(in: .whitespacesAndNewlines).utf8.count
        guard n > DeskView.sayMax else { return false }
        log.append("too long to send \(key): \(n) bytes")
        nudge(key, t("desk.tooLongToSend", ["size": "\((n + 1023) / 1024)", "max": "\(DeskView.sayMax / 1024)"]))
        return true
    }

    /// What the person's own words on a card may be (an ask's or a pick's words, a pick's note): the hub's ANSWER_MAX
    /// (server/checkpoints.mjs), 200 KB in UTF-8, as much as a session takes (an answer nobody waited on is typed into
    /// the asking session). Below it a long text pasted goes whole (2026-12-06: this Mac cut it at 4,000 characters).
    static let cardMax = 200 * 1024

    /// Why words past what a card takes are not sent, in words; nil when they go.
    static func cardTooLongWords(_ text: String) -> String? {
        let n = text.trimmingCharacters(in: .whitespacesAndNewlines).utf8.count
        guard n > cardMax else { return nil }
        return t("desk.tooLongForCard", ["size": "\((n + 1023) / 1024)", "max": "\(cardMax / 1024)"])
    }

    /// Words past what a card takes: said in red under the card's box before anything is sent, the words kept in the
    /// box (true); else false.
    func cardTooLong(_ key: String, _ text: String) -> Bool {
        guard let why = DeskView.cardTooLongWords(text) else { return false }
        log.append("too long for a card \(key): \(text.utf8.count) bytes")
        nudge(key, why)
        return true
    }

    /// The chat's box holding `words` (its draft and its field, the field keeping the keyboard).
    private func setBox(_ key: String, _ words: String) {
        // Set in the field itself below: never its part drawn again for it.
        typed { drafts[key] = words.isEmpty ? nil : words }
        guard let f = fields[key] else { return }
        f.stringValue = words
        (f.currentEditor() as? NSTextView)?.string = words
        f.onChange?(words)
    }

    /// The hub's events stream: a chat's session wrote to its transcript. The chat shown reads what is new; one kept
    /// reads it when it is opened again.
    func chatWrote(_ key: String) {
        if let c = chat, c.key == key, c.active { log.append("chat wrote \(key)"); c.pull() }
    }
}
