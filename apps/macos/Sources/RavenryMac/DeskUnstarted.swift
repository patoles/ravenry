// A piece of work nobody started, in the Desk's panel (docs/TALK.md, "Work"):
// made in a talk, or by an idea's Make it work that did not start. The hub
// gives it the state `unstarted` (hub/server/works.mjs), so it is never under
// Working and never counted as working; it waits on Ideas' From Talk with
// Make it work. Opened in the panel (from Became work, say) it says how it
// was made and when ("made in a talk 14 h ago", never "started"), and offers
// Start it (POST /api/works/start) in place of Accept and Check now.

import AppKit

extension DeskView {
    /// Whether the hub says nobody started it.
    static func unstarted(_ w: HubWork) -> Bool { w.state == "unstarted" }

    /// How it was made and when, for the panel's head: "made in a talk 14 h ago", or "made from an idea 2 d ago" when
    /// an idea's Make it work made it (the Ideas page's Became work says so). Its plan's own time (a plan made in a talk
    /// carries the minute it was made), else when the hub first saw it.
    func madeWords(_ w: HubWork) -> String {
        let became = deskPages.ideas?["became"] as? [[String: Any]] ?? []
        let idea = became.contains { $0["work"] as? String == w.id && $0["idea"] is String }
        let when = DK.ago(w.startedAt ?? w.raw["createdAt"] as? String)
        return t(idea ? "desk.madeFromIdea" : "desk.madeInTalk", ["time": when]).trimmingCharacters(in: .whitespaces)
    }

    /// Start it: what Talk's Start it does, from the panel.
    func startButton(_ w: HubWork) -> RButton {
        let key = "start:\(w.id)"
        let b = DK.button(t("talk.startIt"), .primary, big: false) { [weak self] in self?.startWork(w) }
        b.isEnabled = !busy.contains(key)
        b.toolTip = t("desk.startItTip")
        b.setAccessibilityHelp(b.toolTip)
        buttons["startWork:\(w.id)"] = b
        return b
    }

    func startWork(_ w: HubWork) {
        guard let h = host else { return }
        let key = "start:\(w.id)"
        guard !busy.contains(key) else { return }
        busy.insert(key)
        signature = ""
        update(current)
        log.append("start \(w.id)")
        h.hub.post("/api/works/start", ["id": w.id]) { [weak self] code, j in
            guard let self else { return }
            self.busy.remove(key)
            if code == 200 { self.log.append("started \(w.id)"); Notices.shared.clearFailure("work:\(w.id)"); self.said(t("talk.startedToast", ["project": w.projectName])) }
            else { let e = j["error"] as? String ?? "\(code)"; self.log.append("start \(w.id) refused \(code): \(e)"); self.failed("work:\(w.id)", e) }
            self.signature = ""
            self.update(self.current)
        }
    }
}
