// New work, as a sheet over the Desk (phase 1: the simple one; the full
// composer of the pictures comes later). One sentence and a project go to
// the planner the board already has (hub/server/planner.mjs: POST
// /api/plan/draft); the drafted steps show here, with the planner's
// questions as buttons (POST /api/plan/edit). Start writes the plan beside
// any plan that runs (POST /api/plan/start, alongside), and the plan is a
// piece of work from then on (hub/server/works.mjs). "Change it in the plan
// page" opens the same draft in today's plan page, for everything else.

import AppKit

final class NewWorkSheet: Box {
    let hub: HubClient
    var onClose: (() -> Void)?
    var onStarted: ((String, String?) -> Void)?
    var onOpenPlan: ((String) -> Void)?
    var toast: ((String) -> Void)?
    private let dim = Box()
    private let card = Box(fill: "sheet", ring: "sheet-ring", radius: 16)
    private let body = StackScroll(spacing: 16, insets: NSEdgeInsets(top: 32, left: 36, bottom: 16, right: 36))
    /// Cancel, Draft or Start: at the card's foot, never scrolled away.
    private let foot = Flipped()
    static let footH: CGFloat = 78
    private let sentence = DeskField(t("newWork.placeholder"))
    private let projects = NSPopUpButton(frame: .zero, pullsDown: false)
    private var projectIds: [String] = []
    private var draft: [String: Any]?
    /// The draft is this sheet's (it started it): Cancel throws it away.
    private var mine = false
    private var phase = "write"
    private var timer: Timer?
    private var error: String?
    /// For the self-test.
    private(set) var buttons: [String: RButton] = [:]
    private(set) var log: [String] = []

    init(hub: HubClient, project: String?) {
        self.hub = hub
        super.init(fill: nil)
        dim.rawFill = NSColor(white: 0, alpha: 0.55)
        card.dropShadow = true
        for v in [dim, card] { v.translatesAutoresizingMaskIntoConstraints = true; addSubview(v) }
        card.addSubview(body)
        card.addSubview(foot)
        // One line that scrolls sideways: a sentence, never a page (a wrapping field in the scrolled stack looped its layout).
        sentence.font = Fonts.pt(18)
        sentence.setAccessibilityLabel(t("newWork.head"))
        sentence.onSubmit = { [weak self] _ in if self?.phase == "write" { self?.draftIt() } }
        // The projects a plan can live in: one with a brief, or one of this Mac, whose brief the hub starts when the
        // plan is written (create.ensureBrief).
        let st = hub.state
        let list = (st?.projects ?? []).filter { ($0.brief != nil || $0.machine == nil) && $0.raw["unowned"] as? Bool != true }
        projectIds = list.map(\.id)
        projects.addItems(withTitles: list.map(\.name))
        projects.font = Fonts.pt(13)
        if let p = project, let i = projectIds.firstIndex(of: p) { projects.selectItem(at: i) }
        projects.setAccessibilityLabel(t("newWork.project"))
        setAccessibilityRole(.group)
        setAccessibilityLabel(t("newWork.title"))
    }
    required init?(coder: NSCoder) { fatalError() }

    override func layout() {
        super.layout()
        dim.frame = bounds
        let w = min(820, bounds.width - 80), h = min(680, bounds.height - 60)
        card.frame = NSRect(x: (bounds.width - w) / 2, y: max(24, (bounds.height - h) / 2), width: w, height: h)
        body.frame = NSRect(x: 0, y: 0, width: card.bounds.width, height: max(10, card.bounds.height - NewWorkSheet.footH))
        foot.frame = NSRect(x: 0, y: card.bounds.height - NewWorkSheet.footH, width: card.bounds.width, height: NewWorkSheet.footH)
    }
    override func mouseDown(with e: NSEvent) {}

    var project: String? { projects.indexOfSelectedItem >= 0 && projects.indexOfSelectedItem < projectIds.count ? projectIds[projects.indexOfSelectedItem] : nil }

    func start() {
        draw()
        window?.makeFirstResponder(sentence)
    }

    /// The sentence typed, for the self-test.
    func type(_ s: String) { sentence.stringValue = s }
    func choose(project id: String) { if let i = projectIds.firstIndex(of: id) { projects.selectItem(at: i) } }

    private func draw() {
        buttons = [:]
        var rows: [NSView] = [vstack([label(t("newWork.head"), Fonts.pt(24, .bold)),
                                      wellBox(sentence)], spacing: 10),
                              hstack([fixedLabel(t("newWork.project"), Fonts.pt(13.5), "tx2"), projects, spring()], spacing: 10)]
        sentence.isEditable = phase == "write"
        projects.isEnabled = phase == "write"
        switch phase {
        case "write":
            rows.append(hstack([DK.dot("work"), yields(label(t("newWork.how"), Fonts.pt(13.5), "tx2"))], spacing: 10))
        case "drafting":
            rows.append(hstack([DK.dot("work"), yields(label(t("newWork.drafting"), Fonts.pt(13.5), "tx2"))], spacing: 10))
        default:
            if let d = draft { rows += draftRows(d) }
        }
        if let e = error { rows.append(DK.text(e, 13, "bad")) }
        let cancel = DK.button(t("newWork.cancel")) { [weak self] in self?.cancel() }
        buttons["cancel"] = cancel
        var foot: [NSView?] = [spring(), cancel]
        if phase == "write" {
            let go = DK.button(t("newWork.draft"), .primary) { [weak self] in self?.draftIt() }
            buttons["draft"] = go
            foot.append(go)
        } else if phase == "drafted", let pid = project {
            let change = DK.button(t("newWork.planPage")) { [weak self] in self?.onOpenPlan?(pid) }
            buttons["planPage"] = change
            let go = DK.button(t("newWork.start"), .primary) { [weak self] in self?.startIt() }
            go.isEnabled = draft?["canStart"] as? Bool ?? false
            buttons["start"] = go
            foot.insert(change, at: 0)
            foot.append(go)
        }
        self.foot.subviews.forEach { $0.removeFromSuperview() }
        let line = Box(fill: "sep")
        line.frame = NSRect(x: 0, y: 0, width: self.foot.bounds.width, height: 1)
        line.autoresizingMask = [.width]
        self.foot.addSubview(line)
        let h = hstack(foot, spacing: 12, insets: NSEdgeInsets(top: 0, left: 36, bottom: 0, right: 36))
        h.translatesAutoresizingMaskIntoConstraints = false
        self.foot.addSubview(h)
        NSLayoutConstraint.activate([h.leadingAnchor.constraint(equalTo: self.foot.leadingAnchor), h.trailingAnchor.constraint(equalTo: self.foot.trailingAnchor), h.centerYAnchor.constraint(equalTo: self.foot.centerYAnchor)])
        body.set(rows)
    }

    private func draftRows(_ d: [String: Any]) -> [NSView] {
        var out: [NSView] = []
        if let title = d["title"] as? String, !title.isEmpty { out.append(label(title, Fonts.pt(17, .semibold))) }
        if let r = d["reply"] as? String, !r.isEmpty { out.append(DK.text(r, 13.5, "tx2")) }
        let kinds = ["do": t("newWork.kindDo"), "done": t("newWork.kindDone"), "branch": t("newWork.kindBranch"), "gate": t("newWork.kindGate")]
        let steps = (d["steps"] as? [[String: Any]] ?? []).map { s -> NSView in
            let k = s["kind"] as? String ?? "do"
            // The kind in a column of its own, the step's words beside it on the same line.
            let kl = fixedLabel(kinds[k] ?? k, Fonts.pt(12.5, .semibold), k == "done" ? "ok" : k == "gate" ? "you" : "tx2")
            kl.widthAnchor.constraint(equalToConstant: 84).isActive = true
            let r = hstack([kl, label(s["text"] as? String ?? "", Fonts.pt(13.5), "tx", lines: 2)], spacing: 10)
            r.alignment = .firstBaseline
            return r
        }
        out.append(DK.card(steps, spacing: 8, fill: "card", ring: nil, radius: 12, pad: 14))
        // The questions still open, numbered from 0 (q0 is always the next one to answer).
        let open = (d["questions"] as? [[String: Any]] ?? []).filter { $0["answer"] == nil || $0["answer"] is NSNull }
        for (qi, q) in open.enumerated() {
            let qid = q["id"] as? String ?? ""
            let opts = (q["options"] as? [String] ?? []).enumerated().map { n, o -> NSView in
                let b = DK.button(o, .normal, big: false) { [weak self] in self?.answer(qid, o) }
                buttons["q\(qi):\(n)"] = b
                return b
            }
            out.append(DK.card([DK.text(q["text"] as? String ?? "", 14, "tx", .semibold), buttonRow(opts, spacing: 8)], spacing: 10, fill: "you-t", ring: nil, radius: 12, pad: 14))
        }
        return out
    }

    // MARK: the planner

    private func draftIt() {
        let goal = sentence.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let pid = project else { error = t("newWork.noProject"); draw(); return }
        guard !goal.isEmpty else { error = t("newWork.noSentence"); draw(); return }
        // A draft the person is making in the plan page is never thrown away from here.
        if (hub.state?.project(pid)?.raw["planDraft"] as? [String: Any]) != nil { error = t("newWork.draftOpen"); draw(); return }
        error = nil
        phase = "drafting"
        draw()
        log.append("draft \(pid): \(goal)")
        hub.post("/api/plan/draft", ["projectId": pid, "goal": goal]) { [weak self] code, j in
            guard let self else { return }
            if code != 200 { self.phase = "write"; self.error = j["error"] as? String ?? "\(code)"; self.draw(); return }
            self.mine = true
            self.poll()
        }
    }

    private func poll() {
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in self?.read() }
    }

    private func read() {
        guard let pid = project else { return }
        hub.get("/api/plan/draft?projectId=\(pid.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? pid)") { [weak self] code, j in
            guard let self else { return }
            guard code == 200, let d = j["draft"] as? [String: Any] else { return }
            let busy = d["busy"] != nil && !(d["busy"] is NSNull) && (d["busy"] as? Bool ?? true)
            if busy { return }
            self.timer?.invalidate()
            self.draft = d
            if let e = d["error"] as? String, !e.isEmpty { self.error = e } else { self.error = nil }
            self.phase = "drafted"
            self.log.append("drafted \(pid): \((d["steps"] as? [Any])?.count ?? 0) steps, \(d["openQuestions"] as? Int ?? 0) questions")
            self.draw()
        }
    }

    private func answer(_ qid: String, _ option: String) {
        guard let pid = project else { return }
        log.append("answer \(qid): \(option)")
        phase = "drafting"
        draw()
        hub.post("/api/plan/edit", ["projectId": pid, "answer": ["id": qid, "option": option]]) { [weak self] code, j in
            guard let self else { return }
            if code != 200 { self.error = j["error"] as? String ?? "\(code)"; self.phase = "drafted"; self.draw(); return }
            self.poll()
        }
    }

    private func startIt() {
        guard let pid = project else { return }
        log.append("start \(pid)")
        buttons["start"]?.isEnabled = false
        hub.post("/api/plan/start", ["projectId": pid, "alongside": true]) { [weak self] code, j in
            guard let self else { return }
            if code == 200 {
                self.mine = false
                self.log.append("started \(pid): \(j["workId"] as? String ?? "")")
                let started = (j["briefStarted"] as? String).map { $0 + " " } ?? ""
                self.toast?(started + t("newWork.started", ["title": j["title"] as? String ?? ""]))
                self.onStarted?(pid, j["workId"] as? String)
            } else {
                // Written but not delivered: the piece of work is there all the same (the hub's words say so).
                self.error = j["error"] as? String ?? "\(code)"
                self.log.append("start \(pid) refused \(code): \(self.error ?? "")")
                if j["written"] != nil { self.mine = false; Board.lastFront?.failed(self.error ?? ""); self.onStarted?(pid, j["workId"] as? String); return }
                self.draw()
            }
        }
    }

    func cancel() {
        timer?.invalidate()
        if mine, let pid = project { hub.post("/api/plan/discard", ["projectId": pid]) { _, _ in } }
        log.append("cancel")
        onClose?()
    }

    override func removeFromSuperview() {
        timer?.invalidate()
        super.removeFromSuperview()
    }
}
