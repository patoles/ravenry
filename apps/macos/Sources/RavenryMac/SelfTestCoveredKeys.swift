// A terminal under the Desk never gets what the person types (TerminalView.covered, Workspace.giveKeyboard).
//
// 2026-12-04, 14:09: the tab in front of the person's window was a Claude Code session's (firefret), under the Desk, where
// he was in Talk. Its terminal had the keyboard: his `"`, `"`, Left and Cmd+V of a 25-line text (the pane's input log:
// ravenry-desktop, the person, keys) went into that session's prompt as `"[Pasted text #1 +25 lines]"` while it
// worked. Three minutes later his message to it from its chat was refused as "half-typed text in its prompt, typed in
// its terminal": text he had never typed there.
//
// Here the same: the Desk in front, the tab's terminal under it given the keyboard (as whatever way gave it that day),
// and the same keys and paste, as the window sends them (to what has the keyboard) and straight to the terminal (its
// own keyDown and Paste). Nothing reaches its pane's input log, and the keyboard leaves it. The control: the same keys
// with the cover check off, as on 0.1.129, do reach it (so the check sees a leak when there is one).

import AppKit

extension SelfTestBoard {
    func coveredTerminalKeys(_ prefix: String) {
        let ws = board.ws
        if !board.deskShown { board.showDesk(why: "test covered keys") }
        settle(0.4)
        guard board.deskShown, let v = ws.focusedView, !v.pane.isEmpty else {
            check("\(prefix)_covered_terminal_there", false, "desk \(board.deskShown), terminal \(ws.focusedView?.pane ?? "none")")
            return
        }
        _ = wait(8) { v.live && v.channel != 0 }
        let pane = v.pane
        let pb = NSPasteboard(name: NSPasteboard.Name("ravenry-selftest-covered-\(ProcessInfo.processInfo.processIdentifier)"))
        let keptPb = v.pasteboard
        v.pasteboard = pb
        defer { v.pasteboard = keptPb }
        func inputs() -> [[String: Any]] { (try? ws.conn(of: pane).call("pane.inputs", ["pane": pane, "limit": 50]))?["inputs"] as? [[String: Any]] ?? [] }
        func reached(_ mark: String) -> Bool { inputs().contains { ($0["text"] as? String ?? "").contains(mark) } }
        func ev(_ chars: String, _ code: UInt16, _ type: NSEvent.EventType = .keyDown) -> NSEvent? {
            NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                             context: nil, characters: chars, charactersIgnoringModifiers: chars, isARepeat: false, keyCode: code)
        }
        // `"`, `"`, Left, then Paste: to what has the keyboard (as the window sends keys), or to the terminal itself.
        func typeAsSimon(_ mark: String, straight: Bool) {
            pb.clearContents()
            // One line: no newline that a shell without bracketed paste would run.
            pb.setString("\(mark): Collect, find real-world agent activity", forType: .string)
            for (c, code) in [("\"", UInt16(0x27)), ("\"", UInt16(0x27)), ("\u{F702}", UInt16(0x7B))] {
                for type in [NSEvent.EventType.keyDown, .keyUp] {
                    guard let e = ev(c, code, type) else { continue }
                    let to: NSResponder? = straight ? v : window.firstResponder
                    if type == .keyDown { to?.keyDown(with: e) } else { to?.keyUp(with: e) }
                }
            }
            if straight { v.paste(nil) } else { _ = window.firstResponder?.tryToPerform(#selector(NSText.paste(_:)), with: nil) }
            settle(0.6)
        }

        // The control: the cover check off, as 0.1.129 had none; the terminal under the Desk with the keyboard.
        let check0 = v.covered
        v.covered = nil
        window.makeFirstResponder(v)
        typeAsSimon("Control track", straight: false)
        let leakSeen = wait(4) { reached("Control track") }
        // Its prompt left as it was: the line typed in the control taken out again (Ctrl+U), nothing run.
        if let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [.control], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                    context: nil, characters: "\u{15}", charactersIgnoringModifiers: "u", isARepeat: false, keyCode: 0x20) { v.keyDown(with: e) }
        v.covered = check0
        check("\(prefix)_covered_control_leaks_without_the_check", leakSeen, "the control's keys never reached \(pane): \(inputs().suffix(3))")

        // With the check: through the window, then straight to the terminal (its keyDown and Paste, as if it kept the keyboard).
        window.makeFirstResponder(v)
        let before = inputs().count
        typeAsSimon("Track one", straight: false)
        check("\(prefix)_covered_keys_not_sent", !wait(1.5) { reached("Track one") }, "reached \(pane): \(inputs().suffix(3))")
        check("\(prefix)_covered_keyboard_leaves_it", window.firstResponder !== v, "keyboard in \(window.firstResponder.map { "\(type(of: $0))" } ?? "none")")
        typeAsSimon("Track two", straight: true)
        check("\(prefix)_covered_straight_keys_not_sent", !wait(1.5) { reached("Track two") } && inputs().count == before, "reached \(pane): \(inputs().suffix(3))")
        // Asked for under the Desk (a tab shown again, a pane picked): no keyboard for it until the terminal is in front.
        if let t = ws.active { ws.showAgain(t); ws.focusPane(t, t.focusedPane) }
        check("\(prefix)_covered_not_given_keyboard", window.firstResponder !== v, "keyboard in \(window.firstResponder.map { "\(type(of: $0))" } ?? "none")")
        window.makeFirstResponder(board.desk)
        settle(0.2)
    }
}
