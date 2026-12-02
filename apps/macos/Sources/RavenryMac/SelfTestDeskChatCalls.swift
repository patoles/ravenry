// --screen desk (SelfTestDesk.swift): a session's call still waiting, inside its chat (2026-11-30: "choice cards don't
// appear inside chat, need to leave chat and find the card"). garden-planner's session runs in a real pane of this
// test's daemon (desk-fixture.mjs deskStandIn); asked from its chat, it asks a call from its pane:
//
// - its chat panel shows the call under the chat, as the Desk draws it (its options), while the Desk lists it too;
// - an option pressed there answers it: the call is answered in the hub, it leaves the Desk's list and the panel,
//   and the chat stays open.

import AppKit

extension SelfTestBoard {
    func deskChatCall(_ d: DeskView, _ hub: HubClient) {
        let x = hub.state?.deskSessions.first { $0.project == "garden-planner" && $0.surfaceId.hasPrefix("ravenry:") && $0.work == nil }
        check("desk_chat_call_session_on_desk", x != nil, hub.state?.deskSessions.map { "\($0.key) \($0.work ?? "-")" }.joined(separator: ", ") ?? "no state")
        guard let x else { return }
        let was = d.selectedSession, tab = d.panelTab
        d.openChat(x.key)
        check("desk_chat_call_chat_open", wait(8) { d.chat?.key == x.key && (d.chat?.loaded == true || d.chat?.error != nil) }, d.log.suffix(2).joined(separator: " | "))
        // Asked in its chat, it asks the person in a card from its pane.
        d.reply(x, ["text": "Ask me in a card which seed tray goes in first"], said: "Ask me in a card", key: "say:\(x.key)")
        let call = { hub.state?.checkpoints.first { ($0["state"] as? String) == "open" && $0["surfaceId"] as? String == x.surfaceId && $0["title"] as? String == "Which seed tray goes in first?" } }
        check("desk_chat_call_asked_from_its_pane", wait(20) { call() != nil }, hub.state?.checkpoints.filter { ($0["state"] as? String) == "open" }.map { "\($0["kind"] ?? "") \($0["surfaceId"] ?? "-") \($0["title"] ?? "")" }.joined(separator: " | ") ?? "")
        let cid = call()?["id"] as? String ?? "-"
        let panel = { d.subviews.first { !$0.isHidden && $0.accessibilityLabel() == t("desk.sessionDetailA11y") } }
        func inPanel(_ v: NSView?) -> Bool { guard let v, let p = panel() else { return false }; return v.isDescendant(of: p) }
        check("desk_chat_call_in_its_chat", wait(8) { inPanel(d.buttons["call:\(cid):0"]) && inPanel(d.buttons["call:\(cid):1"]) && d.buttons["call:\(cid):0"]?.title == "The carrots" },
              "panel \(panel() != nil) \(d.log.suffix(2).joined(separator: " | "))")
        // Under the chat, above its box.
        if let p = panel(), let b = d.buttons["call:\(cid):0"], let cv = d.chat?.view {
            let bf = b.convert(b.bounds, to: p), cf = cv.convert(cv.bounds, to: p)
            check("desk_chat_call_under_the_chat", bf.minY >= cf.maxY - 1 || bf.maxY <= cf.minY + 1, "button \(bf) chat \(cf)")
        }
        settle(0.5)
        deskShot("desk-12b-call-in-its-chat.png")
        if let b = d.buttons["call:\(cid):1"], inPanel(b) { pressDesk(b) }
        check("desk_chat_call_answered_from_chat", wait(10) { hub.state?.checkpoints.first { $0["id"] as? String == cid }.map { ($0["state"] as? String) == "answered" } ?? false },
              d.log.suffix(3).joined(separator: " | "))
        check("desk_chat_call_leaves_board_and_chat", wait(6) { d.buttons["call:\(cid):0"] == nil && d.rows["call:\(cid)"] == nil && panel() != nil && d.chat?.key == x.key })
        settle(0.6)
        deskShot("desk-12b-call-answered-in-its-chat.png")
        // Back as it was: the session the panel showed before, on the tab it showed.
        if let k = was { if tab == .chat { d.openChat(k) } else { d.select(session: k); d.showTab(tab) } } else { d.select(session: nil) }
        settle(0.3)
    }
}
