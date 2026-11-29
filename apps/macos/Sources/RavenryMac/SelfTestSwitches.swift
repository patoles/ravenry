// Every on/off row of the Settings window is a switch (the switches picture
// A, picked 2026-11-29; CheckRow in SettingsWindow.swift): the switch where
// the checkbox was, its words beside it, the hint under. Each of the 11 is
// checked to be a switch (VoiceOver's switch subrole, its words as its
// label, the focus ring around the switch), to turn by a click on it and by
// Space with the focus on it, and to save (the settings file, or the hub for
// the Hand-off and Checker tabs' rows); each is turned and turned back, so
// every setting ends as it was. A row that cannot be changed now (Bell off
// greys Bounce the Dock icon; Suggestions fixed when the board started)
// stays as it is when pressed.
//
// --screen settings checks ten (settingsSwitches); the Checker's own, which
// starts checker runs once on, is checked on --screen desk, where the
// checker's assistants are stand-ins (SelfTestDeskChecker.swift).

import AppKit

extension SelfTestBoard {
    func settingsSwitches(_ saved: @escaping () -> [String: Any]) {
        let sw = board.settings
        // tab, control, the settings file's key (nil: the hub's)
        let rows: [(String, String, String?)] = [
            ("appearance", "follow", "themeFollowsSystem"), ("appearance", "blink", "cursorBlink"), ("appearance", "launchInk", "launchInk"),
            ("behavior", "copy", "copyOnSelect"), ("behavior", "links", "openLinksSingleClick"), ("behavior", "bounce", "bellBounceDock"), ("behavior", "close", "confirmCloseBusy"),
            ("handoff", "ho:on", nil), ("handoff", "ho:fresh", nil), ("handoff", "rep:on", nil),
        ]
        var done = 0
        for (tab, k, key) in rows {
            if sw.tab != tab { sw.show(tab) }
            // Bounce the Dock icon is greyed while Bell is off: it stays as it is there; then Visual, and back.
            let bellWas = sw.store.string("bell")
            if k == "bounce" {
                _ = sw.store.set(["bell": "off"]); sw.draw(); settle(0.3)
                if let g = sw.controls[k] as? CheckRow {
                    let was = g.on
                    switchClick(sw, g)
                    settle(0.5)
                    check("set_switch_bounce_greyed_with_bell_off", !g.enabled && g.isSwitch && (sw.controls[k] as? CheckRow)?.on == was && g.alphaValue < 0.5)
                }
                _ = sw.store.set(["bell": "visual"]); sw.draw(); settle(0.3)
            }
            if switchCheck(sw, k, file: key.map { kk in { saved()[kk] as? Bool } }) { done += 1 }
            if k == "bounce" { _ = sw.store.set(["bell": bellWas]); sw.draw() }
        }
        check("set_switches_ten_here", done == 10, "\(done)")
        for tab in ["handoff", "behavior", "appearance"] {
            sw.show(tab)
            settle(0.4)
            settingsPictures("settings-switches-\(tab)", widths: false)
        }
    }

    /// One row: a switch; a click turns it, Space turns it back, each saved. True when it held.
    @discardableResult
    func switchCheck(_ sw: SettingsWindow, _ k: String, file: (() -> Bool?)? = nil) -> Bool {
        let row = { sw.controls[k] as? CheckRow }
        // The hub's rows are drawn once the hub answered (enabled), or greyed for good when the board fixed them.
        guard wait(8, { row() != nil && (file != nil || (row()?.enabled ?? false) || k == "rep:on") }), let r0 = row() else { check("set_switch_\(k)", false, "no row"); return false }
        let isSwitch = r0.isSwitch && r0.accessibilitySubrole() == .switch && r0.accessibilityRole() == .checkBox && !(r0.accessibilityLabel() ?? "").isEmpty
        let ring = r0.focusRingMaskBounds.width == SwitchMark.w && r0.focusRingMaskBounds.height == SwitchMark.h
        let before = r0.on
        if !r0.enabled {
            switchClick(sw, r0)
            settle(0.6)
            let ok = isSwitch && row()?.on == before
            check("set_switch_\(k)", ok, "fixed: \(r0.accessibilityLabel() ?? "") stays \(before)")
            return ok
        }
        switchClick(sw, r0)
        let clicked = wait(8) { row()?.on == !before && (file == nil || file?() == !before) }
        guard let r1 = row() else { check("set_switch_\(k)", false, "gone after a click"); return false }
        switchSpace(sw, r1)
        let spaced = wait(8) { row()?.on == before && (file == nil || file?() == before) }
        let ok = isSwitch && ring && clicked && spaced
        check("set_switch_\(k)", ok, "switch \(isSwitch) ring \(ring) click \(clicked) space \(spaced) saved \(file.map { "\($0() as Any)" } ?? "hub")")
        return ok
    }

    /// A press and a release on the switch itself, at the start of the value column, as the window gets them.
    func switchClick(_ sw: SettingsWindow, _ r: CheckRow) {
        sw.window.contentView?.layoutSubtreeIfNeeded()
        r.scrollToVisible(r.bounds)
        let p = r.convert(NSPoint(x: SwitchMark.w / 2, y: r.bounds.midY), to: nil)
        for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
            if let e = NSEvent.mouseEvent(with: type, location: p, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: sw.window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) { sw.window.sendEvent(e) }
        }
    }

    /// Space with the focus on the row.
    func switchSpace(_ sw: SettingsWindow, _ r: CheckRow) {
        sw.window.makeFirstResponder(r)
        if let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: sw.window.windowNumber, context: nil, characters: " ", charactersIgnoringModifiers: " ", isARepeat: false, keyCode: 49) { sw.window.sendEvent(e) }
    }
}
