// --screen desk (SelfTestDesk.swift): every box on every Desk card takes its own click (2026-12-13: "tapping the input
// box in the card opens the "working" tab of the chat", on a plan gate's card; the press on the well round the box's
// line went up to the card, whose press opens its chat).
//
// For each call card that has a box (an ask's, a pick's, a plan gate's, a session's question, a back to you, a draft):
// - it says what it is for (its placeholder, "Something else? Type it here" where it has answers above it);
// - a click on the well round its line, then one on its line, give it the keyboard, and opens no chat, no panel;
// - words typed there stay in it, with the keyboard;
// - Return sends them on the card's own route and the hub takes them ("answered", or a gate's answer written in its
//   brief); a session's card has its words cleared instead (its reply box's sending is checked on its own fixtures).
// The plan gate's card with its words typed, before Return, is a picture (desk-boxes-gate-typed.png).

import AppKit

extension SelfTestBoard {
    func deskBoxesTakeTheirClick(_ d: DeskView, _ hub: HubClient) {
        board.showDesk(why: "test box clicks")
        d.pinned = nil
        d.select(session: nil)
        d.select(work: nil)
        d.show(project: nil)
        settle(0.8)
        _ = wait(20) { d.callOrder.contains { $0.key.hasPrefix("gate:") } }
        window.contentView?.layoutSubtreeIfNeeded()
        func boxes(_ v: NSView) -> [DeskSayBox] { (v as? DeskSayBox).map { [$0] } ?? v.subviews.flatMap(boxes) }
        // A press at a point of a view, as the person's: down and up through the window. The up is queued first, so a
        // field's own tracking of the press (its editor's) finds it, as it finds his.
        func press(_ v: NSView, at p: NSPoint) {
            v.scrollToVisible(v.bounds)
            window.contentView?.layoutSubtreeIfNeeded()
            let w = v.convert(p, to: nil)
            let mk = { (type: NSEvent.EventType) in NSEvent.mouseEvent(with: type, location: w, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                                                       windowNumber: self.window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) }
            if let u = mk(.leftMouseUp) { window.postEvent(u, atStart: false) }
            if let dn = mk(.leftMouseDown) { window.sendEvent(dn) }
            settle(0.3)
        }
        let noChat = { d.selectedSession == nil && d.selected == nil && d.detail == nil }
        let keys = d.callOrder.map(\.key)
        var done: [String] = []
        var bad: [String] = []
        var gateShot = false
        for key in keys {
            // Nothing selected, the Desk drawn as it is now (an answer before this one may have drawn it again).
            d.select(session: nil)
            d.select(work: nil)
            settle(1.0)
            window.contentView?.layoutSubtreeIfNeeded()
            guard let card = d.rows[key], card.window === window, let box = boxes(card).first(where: { $0.send != nil }) else { continue }
            let kind = String(key.split(separator: ":").first ?? "")
            NSLog("self-test: box of \(key)")
            let f = box.field
            let fkey = d.fields.first { $0.value === f }?.key ?? "?"
            let ph = f.placeholderString ?? ""
            let words = "Words typed in the \(kind) card's box"
            // The well round its line (left of it), then its line.
            let wellAt = NSPoint(x: 6, y: box.bounds.midY)
            let hitWell = window.contentView?.superview?.hitTest(box.convert(wellAt, to: nil)).map { "\(type(of: $0))" } ?? "none"
            press(box, at: wellAt)
            let fromWell = d.fields[fkey]?.currentEditor() != nil && noChat()
            if let f2 = d.fields[fkey] { press(f2, at: NSPoint(x: f2.bounds.midX, y: f2.bounds.midY)) }
            let fromLine = d.fields[fkey]?.currentEditor() != nil && noChat()
            guard let fNow = d.fields[fkey], let ed = fNow.currentEditor() as? NSTextView else {
                bad.append("\(key): no keyboard (well \(fromWell), line \(fromLine), session \(d.selectedSession ?? "-"), work \(d.selected ?? "-"))")
                continue
            }
            ed.insertText(words, replacementRange: NSRange(location: 0, length: (ed.string as NSString).length))
            window.contentView?.layoutSubtreeIfNeeded()
            settle(0.3)
            // A press's up that reaches the box or its line without their own tracking of it (the card drawn again between
            // the down and the up, as a busy board does): it stays theirs, never the card's.
            for v in [d.fields[fkey] as NSView?, d.fields[fkey]?.superview].compactMap({ $0 }) {
                let p = v.convert(NSPoint(x: v.bounds.midX, y: v.bounds.midY), to: nil)
                if let u = NSEvent.mouseEvent(with: .leftMouseUp, location: p, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                              windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) { v.mouseUp(with: u) }
            }
            settle(0.3)
            let upStays = noChat()
            let kept = upStays && (d.fields[fkey]?.currentEditor() as? NSTextView)?.string == words && window.firstResponder === d.fields[fkey]?.currentEditor()
            let ok = !ph.isEmpty && fromWell && fromLine && kept && noChat()
            if !ok { bad.append("\(key): placeholder \"\(ph)\" well \(fromWell) (\(hitWell), first responder \(window.firstResponder.map { "\(type(of: $0))" } ?? "none")) line \(fromLine) kept \(kept) session \(d.selectedSession ?? "-") work \(d.selected ?? "-")") }
            if kind == "gate", !gateShot, let c = d.rows[key] {
                gateShot = true
                check("desk_boxes_gate_placeholder", ph == "Something else? Type it here" || ph == "Type your answer", ph)
                accShot(c, "desk-boxes-gate-typed.png")
            }
            // A session's card (a question, back to you): its words cleared, not sent. Its box sends as every session's
            // reply box does, which the screen checks on its own fixtures (desk_say_arrow_sends, the replies that reach
            // their sessions); sent here too, they would be typed into those sessions among the words those checks count.
            if ["back", "chat", "draftcard"].contains(kind) {
                if let ed = d.fields[fkey]?.currentEditor() as? NSTextView { ed.insertText("", replacementRange: NSRange(location: 0, length: (ed.string as NSString).length)) }
                window.makeFirstResponder(nil)
                done.append(kind)
                settle(0.4)
                continue
            }
            // Return: sent on its own route, taken by the hub.
            let n0 = d.log.count
            (d.fields[fkey]?.currentEditor() as? NSTextView)?.doCommand(by: #selector(NSResponder.insertNewline(_:)))
            // Taken by the hub: answered, or (a gate whose demo session refuses the paste) written in the brief.
            let took = wait(10) { d.log.dropFirst(n0).contains { $0.hasPrefix("answered ") || $0.hasPrefix("replied ") || $0.hasPrefix("steered ") || ($0.hasPrefix("failed \(fkey)") && $0.contains("written in the brief")) } }
            if !took { bad.append("\(key): not taken: \(d.log.dropFirst(n0).joined(separator: " | "))") }
            done.append(kind)
            settle(0.4)
        }
        check("desk_boxes_each_kind_found", done.contains("gate") && done.contains("back") && done.count >= 3, done.joined(separator: ","))
        check("desk_boxes_take_their_click_type_and_send_no_chat", !done.isEmpty && bad.isEmpty, bad.joined(separator: " || "))
        d.select(session: nil)
        d.select(work: nil)
        settle(0.3)
    }
}
