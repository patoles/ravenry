// The Settings window's Checker tab (docs/CHECKER.md step 3): the checker
// for every project, off until turned on here or on the phone; on, a
// separate session proves each piece of work's done-when checks once its
// worker ticks them, on the model picked, to its budget. GET and POST
// /api/settings/checker, one change at a time; a refused change says why
// under the row. The tab is read when it opens and every 3 s while it
// shows, so a change made on the board, the phone or the Desk's chip shows
// here. The Desk's chip menu opens it (Checker settings...).

import AppKit

/// What the Checker tab holds between drawings.
struct CheckerState {
    /// What the hub says: on, model, modelName, models, budget.
    var checker: [String: Any]?
    /// A change on its way.
    var busy = false
    /// Why the last change failed.
    var err = ""
}

extension SettingsWindow {
    /// The setting from the hub; drawn again only when something changed.
    func readChecker() {
        guard let hub else { return }
        hub.get("/api/settings/checker") { [weak self] code, j in
            guard let self, code == 200, !self.ck.busy else { return }
            let same = self.ck.checker.map { ($0 as NSDictionary).isEqual(to: j) } ?? false
            self.ck.checker = j
            if !same && self.tab == "checker" { self.draw() }
        }
    }

    /// The tab's rows: the box with its hint (or why a change failed), and the model.
    func checkerPane() -> [NSView] {
        var out: [NSView] = [sec(t("ck.title"), sub: t("ho.everyProject"), after: false)]
        let c = ck.checker
        let on = c?["on"] as? Bool ?? false
        let box = CheckRow(t("ck.box"), on: on, enabled: c != nil && !ck.busy) { [weak self] v in self?.checkerChange(["on": v]) }
        controls["ck:on"] = box
        let b = c?["budget"] as? [String: Any] ?? [:]
        let model = c?["model"] as? String ?? "sonnet"
        let name = c?["modelName"] as? String ?? "Sonnet"
        var hint = on ? t("ck.onHint", ["model": name, "min": "\((b["minutes"] as? NSNumber)?.intValue ?? 30)", "tokens": HandoffState.tok((b["tokens"] as? NSNumber)?.doubleValue ?? 200000)]) : t("ck.offHint")
        if !ck.err.isEmpty { hint = t("ck.failed", ["why": ck.err]) }
        out.append(row(t("ck.label"), [box], hint: hint, first: true))
        let models = (c?["models"] as? [[String: Any]] ?? []).compactMap { m -> (String, String)? in guard let id = m["id"] as? String, let n = m["name"] as? String else { return nil }; return (id, n) }
        if !models.isEmpty {
            let s = seg("ck:model", model, models, enabled: !ck.busy) { [weak self] v in self?.checkerChange(["model": v]) }
            controls["ck:model"] = s
            out.append(row(t("ck.model"), [s]))
        }
        return out
    }

    private func checkerChange(_ body: [String: Any]) {
        guard let hub, !ck.busy else { return }
        ck.busy = true; ck.err = ""
        draw()
        hub.post("/api/settings/checker", body) { [weak self] code, j in
            guard let self else { return }
            self.ck.busy = false
            if code == 200 { self.ck.checker = j } else { self.ck.err = j["error"] as? String ?? "\(code)" }
            self.draw()
        }
    }
}
