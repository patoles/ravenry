// The Settings window's Checker tab (docs/CHECKER.md step 3, and "The
// checker on every assistant"): the checker for every project, off until
// turned on here or on the phone; on, a separate session proves each piece
// of work's done-when checks once its worker ticks them, on the assistant
// and model picked, to its budget. GET and POST
// /api/settings/checker, one change at a time; a refused change says why
// under the row. The tab is read when it opens and every 3 s while it
// shows, so a change made on the board, the phone or the Desk's chip shows
// here. The Desk's chip menu opens it (Checker settings...).

import AppKit

/// What the Checker tab holds between drawings.
struct CheckerState {
    /// What the hub says: on, assistant, model, modelName, models, assistants (each installed or not, with its models), budget.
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

    /// The tab's rows: the box with its hint (or why a change failed), its assistant (one not installed on this
    /// Mac greyed and never picked), then its model: Claude Code's three side by side, another's list in a pop-up
    /// (the models its own program lists, its default first). The checker picture A, picked 2026-11-29.
    func checkerPane() -> [NSView] {
        var out: [NSView] = [sec(t("ck.title"), sub: t("ho.everyProject"), after: false)]
        let c = ck.checker
        let on = c?["on"] as? Bool ?? false
        let box = CheckRow(t("ck.box"), on: on, enabled: c != nil && !ck.busy) { [weak self] v in self?.checkerChange(["on": v]) }
        controls["ck:on"] = box
        let b = c?["budget"] as? [String: Any] ?? [:]
        let kind = c?["assistant"] as? String ?? "claude"
        let model = c?["model"] as? String
        let name = c?["modelName"] as? String ?? "Sonnet"
        let assistants = c?["assistants"] as? [[String: Any]] ?? []
        let mine = assistants.first { $0["id"] as? String == kind }
        // "Sonnet" on Claude Code as before; "Codex, GPT-6-Luna" on another.
        let who = mine?["name"] as? String ?? kind
        let said = kind == "claude" ? name : model == nil ? t("ck.runsOnDefault", ["assistant": who]) : t("ck.runsOn", ["assistant": who, "model": name])
        var hint = on ? t("ck.onHint", ["model": said, "min": "\((b["minutes"] as? NSNumber)?.intValue ?? 30)", "tokens": HandoffState.tok((b["tokens"] as? NSNumber)?.doubleValue ?? 200000)]) : t("ck.offHint")
        if !ck.err.isEmpty { hint = t("ck.failed", ["why": ck.err]) }
        out.append(row(t("ck.label"), [box], hint: hint, first: true))
        if !assistants.isEmpty {
            let items = assistants.compactMap { a -> (String, String)? in guard let id = a["id"] as? String, let n = a["name"] as? String else { return nil }; return (id, n) }
            let missing = assistants.filter { !($0["installed"] as? Bool ?? false) }
            let off = Set(missing.compactMap { $0["id"] as? String })
            let s = seg("ck:assistant", kind, items, enabled: !ck.busy, off: off) { [weak self] v in self?.checkerChange(["assistant": v]) }
            controls["ck:assistant"] = s
            let names = missing.compactMap { $0["name"] as? String }
            let note = names.isEmpty ? nil : t(names.count == 1 ? "ck.notInstalled" : "ck.notInstalledMany", ["names": names.joined(separator: ", ")])
            out.append(row(t("ck.assistant"), [s], hint: note))
        }
        let models = (mine?["models"] as? [[String: Any]] ?? c?["models"] as? [[String: Any]] ?? []).map { m -> (String?, String) in (m["id"] as? String, m["name"] as? String ?? "") }
        if kind == "claude" {
            let pairs = models.compactMap { m -> (String, String)? in m.0.map { ($0, m.1) } }
            if !pairs.isEmpty {
                let s = seg("ck:model", model ?? "sonnet", pairs, enabled: !ck.busy) { [weak self] v in self?.checkerChange(["model": v]) }
                controls["ck:model"] = s
                out.append(row(t("ck.model"), [s]))
            }
        } else if !models.isEmpty {
            let pop = PopBox(name, label: t("ck.model")) { [weak self] in
                let m = NSMenu()
                for (id, n) in models {
                    let it = MenuAction.item(n) { self?.checkerChange(["model": id.map { $0 as Any } ?? NSNull()]) }
                    it.state = id == model ? .on : .off
                    m.addItem(it)
                }
                return m
            }
            controls["ck:model"] = pop
            out.append(row(t("ck.model"), [pop]))
        }
        return out
    }

    /// The model pop-up's items as the menu has them (the self-test reads and picks them): (id, title, checked).
    func checkerModelItems() -> [(String?, String, Bool)] {
        guard let pop = controls["ck:model"] as? PopBox else { return [] }
        let m = pop.makeMenu()
        let models = ((ck.checker?["assistants"] as? [[String: Any]] ?? []).first { $0["id"] as? String == ck.checker?["assistant"] as? String }?["models"] as? [[String: Any]]) ?? []
        return m.items.enumerated().map { i, it in (i < models.count ? models[i]["id"] as? String : nil, it.title, it.state == .on) }
    }

    /// Picks a model from the pop-up's menu by its title (the self-test).
    func checkerPickModel(_ title: String) {
        guard let pop = controls["ck:model"] as? PopBox else { return }
        let m = pop.makeMenu()
        if let i = m.items.firstIndex(where: { $0.title == title }) { m.performActionForItem(at: i) }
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
