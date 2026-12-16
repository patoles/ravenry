// --screen chatfast (sidetest.mjs), last: a session's chat open on the Desk when it hands off (2026-12-16: "After a hand
// off the old chat stays focused"; hub/docs/HANDOFF.md, Where the hand-off lands), on the sidetest's demo board
// (demo-hub.mjs handoff, freshStarts, end, asked through the driver).
//
// - reel-maker's chat open, words typed in its box and not sent; it hands off, its fresh session's tab opened and still
//   starting when the old session ends and leaves the board: the panel stays on the old chat meanwhile; once the fresh
//   session is listed, the panel is its chat (its key, its title), with the words typed, and no "has ended" line.
// - chord-lab's chat open; it ends with no hand-off and leaves the board: the panel stays on it and says it has ended.

import AppKit

extension SelfTestBoard {
    func deskChatHandOff(_ d: DeskView, _ hub: HubClient, reel: String, chord: String) {
        let panel = { d.detail ?? d }
        let ended = { self.findLabel(panel()) { $0 == t("desk.sessionEnded") } }
        // ---- A hand-off whose fresh session starts after the old one left the board.
        d.openChat(reel)
        _ = wait(8) { d.chat?.key == reel && d.chat?.loaded == true }
        settle(0.5)
        let words = "Keep the logo on the last frame"
        if let f = d.fields["say:\(reel)"] { window.makeFirstResponder(f); f.stringValue = words; f.onChange?(words) }
        window.makeFirstResponder(nil)
        settle(0.3)
        guard let h = ask(["do": "handoff", "project": "reel-maker", "start": false, "topic": "Reel credits"]), let fresh = h["key"] as? String, let freshSf = h["surfaceId"] as? String else {
            check("handoff_chat_follows_fresh", false, "no hand-off made: \(SelfTestBoard.lastAnswer)"); return
        }
        let linked = wait(20) { hub.state?.find(reel)?.session.raw["freshSurface"] as? String == freshSf }
        settle(1.0)
        _ = ask(["do": "session-end", "project": "reel-maker"])
        let left = wait(20) { hub.state != nil && hub.state?.find(reel) == nil }
        settle(1.0)
        let stayed = d.selectedSession == reel && d.chat?.key == reel && !ended()
        check("handoff_chat_waits_while_fresh_starts", linked && left && stayed, "linked \(linked), left \(left), panel \(d.selectedSession ?? "-"), chat \(d.chat?.key ?? "-"), ended \(ended())")
        _ = ask(["do": "fresh-starts", "project": "reel-maker"])
        let moved = wait(25) { d.selectedSession == fresh && d.chat?.key == fresh && d.panelTab == .chat }
        settle(1.0)
        let title = hub.state?.deskSession(fresh)?.title ?? "-"
        let titled = findLabel(panel()) { $0 == title }
        let typed = d.fields["say:\(fresh)"]?.stringValue
        check("handoff_chat_follows_fresh", moved && titled && !ended() && typed == words,
              "panel \(d.selectedSession ?? "-"), chat \(d.chat?.key ?? "-"), want \(fresh); title \"\(title)\" shown \(titled); ended \(ended()); box \(typed.debugDescription); \(d.log.suffix(4).joined(separator: " | "))")
        deskShot("chatfast-mac-handoff-follows.png")

        // ---- A session that ends with no hand-off: its chat stays, and says it has ended.
        d.openChat(chord)
        _ = wait(8) { d.chat?.key == chord && d.chat?.loaded == true }
        settle(0.5)
        _ = ask(["do": "session-end", "project": "chord-lab"])
        let gone = wait(20) { hub.state != nil && hub.state?.find(chord) == nil }
        let says = wait(DeskView.heldGrace + 10) { ended() }
        check("handoff_ended_no_fresh_says_ended", gone && says && d.selectedSession == chord && d.chat?.key == chord,
              "gone \(gone), ended \(says), panel \(d.selectedSession ?? "-"), chat \(d.chat?.key ?? "-")")
        deskShot("chatfast-mac-ended-no-fresh.png")
    }
}
