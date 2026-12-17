// A piece of work's chat from the Desk (2026-12-09: "I cant see the chat of
// amplification-map from the desk. I need to first open the project in the
// left column to see it"). Its worker's session is listed by the hub inside
// its piece of work (`inWork`, server/works.mjs deskView), never as a row of
// its own; from it the work's row in Working says Open its chat, as a
// session's row does, and the work's panel has the Chat / Details switch a
// session's panel has: Chat puts the worker's chat in the panel, Details
// brings the work's panel back. As from the project's page (DeskProject.swift
// movingCard), its chat is its latest live session of its own.

import AppKit

extension DeskView {
    /// The session whose chat a piece of work opens: its latest live session of its own the Desk lists; with none, the
    /// live session that drives it with another plan (DeskDriven.swift); nil when none.
    func workChatKey(_ st: HubState, _ w: HubWork) -> String? {
        for s in w.liveSessions.reversed() {
            guard let sf = s["surfaceId"] as? String else { continue }
            let k = "\(w.project)/\(sf)"
            if let x = anySession(st, k), !x.program { return k }
        }
        if let k = w.drivenBy?.key, let x = anySession(st, k), !x.program { return k }
        return nil
    }

    /// A worker on cards at work: its row opens its own panel (its Now, the box to Steer it), the steer picture A.
    static func cardsAtWork(_ x: HubDeskSession) -> Bool {
        x.inWork && x.group == "moving" && (x.stream?["drive"] as? String) == "cards"
    }

    /// The piece of work a session's chat goes back to with Details: a worker listed inside its piece of work, other
    /// than one on cards at work (its own panel is its Working side).
    func detailsWork(_ st: HubState, _ x: HubDeskSession) -> HubWork? {
        guard x.inWork, !DeskView.cardsAtWork(x) else { return nil }
        return x.work.flatMap { st.work($0) }
    }

    /// The Chat / Details switch at the head of a piece of work's panel, Details lit: Chat opens its worker's chat here.
    func workTabsRow(_ w: HubWork, chat key: String) -> NSView {
        let items: [NSView?] = [seg(t("desk.chatTab"), on: false, key: "tabChat") { [weak self] in self?.log.append("work chat \(w.id) \(key)"); self?.tabChosen = .chat; self?.openChat(key) },
                                seg(t("desk.chatTabDetails"), on: true, key: "tabOther") {}, spring()]
        return hstack(items, spacing: 6)
    }
}
