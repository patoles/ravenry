// A session whose frame got shorter (scripts/sidetest.mjs --screen offset):
// Claude Code draws in the terminal's own screen, not a screen of its own,
// and when its frame gets shorter (a tall dialog closed: /usage, a question
// with its choices) it erases its rows from the bottom up and draws the
// shorter frame where the tall one began. The rows under it stay empty, so
// the prompt sat in the middle of the pane, the bottom of it black, and the
// floating notices of the time sat right on its status lines (2026-11-30, "some sessions are offset (the
// notification too)"). Its frame fills the screen again only when it draws
// itself whole, which it does after each size it is told
// (TerminalView.checkShortFrame).
//
// Two stand-ins of a Claude session, each drawing as Claude Code does (a
// rule, the prompt, a rule, its status lines, the cursor on the prompt):
// one with a long transcript in its scrollback, which opens a tall dialog
// and closes it; one just started, its frame at the top of the screen with
// nothing above it. Each reports a SessionStart through `ravenryd hook`.

import AppKit

extension SelfTestBoard {
    func screenOffset() {
        let ws = board.ws
        NSApp.appearance = NSAppearance(named: .darkAqua)
        size(1280, 820)
        let dir = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("ravenry-offset-\(ProcessInfo.processInfo.processIdentifier)")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let script = dir.appendingPathComponent("session.zsh")
        try? SelfTestBoard.offsetStandIn.write(to: script, atomically: true, encoding: .utf8)
        let rd = Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/ravenryd").path

        /// A stand-in's pane in its own tab, in front; it starts drawing once `go` exists.
        func start(_ name: String, _ mode: String) -> (String, Tab, TerminalView)? {
            let go = dir.appendingPathComponent("go-\(mode)").path
            guard let id = ((try? ws.conn.call("pane.new", ["cols": 120, "rows": 40, "name": name, "labels": [:] as [String: String], "cwd": ws.home,
                                                            "command": ["/bin/zsh", script.path, mode, go, rd]], timeout: 5))?["pane"] as? [String: Any])?["id"] as? String,
                  let tab = ws.tab(showing: id) ?? { _ = wait(5) { ws.tab(showing: id) != nil }; return ws.tab(showing: id) }() else { return nil }
            ws.show(tab)
            settle(1.0)
            guard let v = ws.boxes[id]?.term else { return nil }
            FileManager.default.createFile(atPath: go, contents: Data())
            return (id, tab, v)
        }
        /// The view's rows now: its grid, the cursor's row, the last row drawn, the scrollback's rows.
        func rowsOf(_ v: TerminalView) -> (rows: Int, cursor: Int, last: Int, history: Int) {
            v.screen.lock()
            defer { v.screen.unlock() }
            return (v.screen.rows, v.screen.cursor.y, v.screen.lastDrawnRow(), v.screen.history)
        }
        /// The rows from the cursor's line down to the last row drawn (the prompt and the status lines under it), in the window's points.
        func promptBlock(_ v: TerminalView) -> NSRect {
            let r = rowsOf(v), rd = v.renderer, h = rd.fonts.cellHeight / rd.fonts.scale
            let top = rd.padding + CGFloat(r.cursor) * h
            let rect = NSRect(x: 0, y: top, width: v.bounds.width, height: CGFloat(max(r.last, r.cursor) - r.cursor + 1) * h)
            return v.convert(rect, to: board.root)
        }
        func needsYou() {
            Notices.shared.clear()
            board.fromElsewhere("momentum-platformer needs you: The build you have already includes both fixes, the hook on R2 and the camera's lead.", acts: [("Show", {})], key: "offset-needs")
            board.render(force: true)
            settle(0.4)
        }

        // The session with a long transcript: the dialog opens, then closes.
        guard let (longID, _, long) = start("firefret", "long") else { return check("offset_long_pane", false, "no pane") }
        let opened = wait(8) { ws.paneInfo(longID)?.agent != nil && rowsOf(long).history > 0 && rowsOf(long).last >= rowsOf(long).rows - 2 }
        check("offset_long_dialog_open", opened, "\(rowsOf(long)) agent \(ws.paneInfo(longID)?.agent ?? "none")")
        picture("offset-long-dialog-open.png")
        // Closed: the shorter frame at the top of where the dialog was; then, the whole of it at the bottom of the pane.
        let shrank = wait(8) { FileManager.default.fileExists(atPath: dir.appendingPathComponent("closed-long").path) }
        settle(0.3)
        let atClose = rowsOf(long)
        check("offset_long_dialog_closed", shrank, "\(atClose)")
        let filled = wait(6) { let r = rowsOf(long); return r.last == r.rows - 1 && r.cursor == r.rows - 6 }
        let after = rowsOf(long)
        check("offset_long_frame_at_bottom", filled, "rows \(after.rows) cursor \(after.cursor) last drawn \(after.last) history \(after.history), right after closing: cursor \(atClose.cursor) last drawn \(atClose.last)")
        // Drawn whole at each size it was told, the last its pane's own.
        let redraws = ((try? String(contentsOf: dir.appendingPathComponent("redraws-long"), encoding: .utf8)) ?? "").split(separator: "\n").map(String.init)
        check("offset_long_drawn_whole_again", redraws.last == "\(long.gridSize.cols)x\(long.gridSize.rows)", "sizes it drew at: \(redraws.isEmpty ? "none" : redraws.joined(separator: ", ")), its pane \(long.gridSize.cols)x\(long.gridSize.rows)")
        check("offset_long_size_kept", long.gridSize.rows == after.rows, "view \(long.gridSize) frames \(after.rows)")
        needsYou()
        let st = floating(), pb = promptBlock(long)
        check("offset_long_nothing_over_prompt", st.allSatisfy { !$0.intersects(pb) }, "over it \(st) prompt block \(pb)")
        picture("offset-long-after.png")

        // A session just started: its frame at the top, nothing above it to bring down. It stays
        // there (a redraw would not move it), and the toast keeps off its prompt and status lines.
        guard let (shortID, _, short) = start("Paddle Billing", "short") else { return check("offset_short_pane", false, "no pane") }
        let drawn = wait(8) { ws.paneInfo(shortID)?.agent != nil && rowsOf(short).last > rowsOf(short).cursor }
        settle(2.5)
        let s = rowsOf(short)
        check("offset_short_drawn", drawn && s.history == 0, "\(s)")
        check("offset_short_not_asked", (try? String(contentsOf: dir.appendingPathComponent("redraws-short"), encoding: .utf8)) == nil, "a session with nothing above its frame was told a size")
        needsYou()
        let st2 = floating(), pb2 = promptBlock(short)
        check("offset_short_nothing_over_prompt", st2.allSatisfy { !$0.intersects(pb2) }, "over it \(st2) prompt block \(pb2)")
        picture("offset-short-notice.png")
        Notices.shared.clear()
        try? FileManager.default.removeItem(at: dir)
    }

    /// What lies over the terminal now, in the window's coordinates: a notice's band or any view laid over the sheet
    /// (nothing, since notices are in place; a band is in the flow, the panes under it).
    private func floating() -> [NSRect] {
        let r = board.root
        let bands = ([r.band].compactMap { $0 } + r.subviews.filter { $0 is NoticeBand }).filter { !$0.isHidden && $0.window != nil }
        return bands.map { $0.convert($0.bounds, to: r) }.filter { b in board.ws.boxes.values.contains { $0.convert($0.bounds, to: r).intersects(b) } }
    }

    /// The stand-in (zsh): `session.zsh MODE GO RAVENRYD`. long: a
    /// transcript of 300 lines, its frame under it, a dialog taller than
    /// half the screen in its place, then the frame again where the dialog
    /// began, erased from the bottom up and drawn with relative moves as
    /// Claude Code's renderer does. short: the frame alone at the top. On
    /// each SIGWINCH it draws itself whole: in one synchronized update,
    /// home, every row erased, the transcript's last rows and the frame
    /// (writes the size to redraws-MODE beside GO), and once more when the
    /// size changed while it drew.
    static let offsetStandIn = #"""
    mode=$1 go=$2 rd=$3 here=${2:h}
    printf '{"hook_event_name":"SessionStart","session_id":"offset-%s","cwd":"%s","source":"startup"}' "$mode" "$PWD" | "$rd" hook --assistant claude >/dev/null 2>&1
    stty -echo -icanon 2>/dev/null
    while [[ ! -e $go ]]; do sleep 0.05; done
    size() { local s; s=$(stty size 2>/dev/null); R=${s% *}; C=${s#* }; }
    size
    n=0; [[ $mode == long ]] && n=300
    line() { print -rn -- "message $1: the hull tilts with the slope, the camera leads"; }
    rule() { print -rn -- "${(l:$C::-:)}"; }
    # The frame: a rule, the prompt, a rule, the status lines; the cursor goes back up to the prompt.
    frame() {
      rule; print -rn -- $'\r\n'; print -rn -- '> '; print -rn -- $'\r\n'; rule; print -rn -- $'\r\n'
      print -rn -- '  >> auto mode on . 3 shells . down to manage'; print -rn -- $'\r\n\r\n'
      print -rn -- '  * main'; print -rn -- $'\r\n'; print -rn -- '  o general-purpose  waiting on 2 shells'
      print -rn -- $'\e[5A\r\e[2C'
    }
    whole() {
      size
      print -rn -- $'\e[?2026h\e[H'
      for ((i = 0; i < R; i++)); do print -rn -- $'\e[2K\e[1B'; done
      print -rn -- $'\e[H'
      local body=$((R - 7)) first=1
      (( n > body )) && first=$((n - body + 1))
      for ((i = first; i <= n; i++)); do line $i; print -rn -- $'\r\n'; done
      frame
      print -rn -- $'\e[?2026l'
      print -r -- "${C}x${R}" >> "$here/redraws-$mode"
    }
    # A size told during a redraw (zsh runs the trap once for both): one more, at the size then.
    TRAPWINCH() { local was; while [[ $was != "$C $R" ]]; do whole; was="$C $R"; size; done }
    if [[ $mode == long ]]; then
      for ((i = 1; i <= n; i++)); do line $i; print -rn -- $'\r\n'; done
      d=$((R - 6))
      # The dialog: d rows, the cursor under them.
      print -rn -- $'\e[?2026h'
      for ((i = 1; i <= d; i++)); do print -rn -- "  Settings  Status  Config  Usage   row $i of the dialog"; print -rn -- $'\r\n'; done
      print -rn -- $'\e[?2026l'
      sleep 2
      # Closed: its rows erased from the bottom up, the frame drawn where it began.
      print -rn -- $'\e[?2026h'
      for ((i = 0; i < d; i++)); do print -rn -- $'\e[2K\e[1A'; done
      print -rn -- $'\e[2K\r'
      frame
      print -rn -- $'\e[?2026l'
      : > "$here/closed-long"
    else
      print -rn -- $'\e[H\e[2J'
      frame
    fi
    while :; do sleep 0.1; done
    """#
}
