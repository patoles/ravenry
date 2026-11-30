// --screen desk (SelfTestDesk.swift): a proof tile's big words shown whole, five tiles across (the Ready to accept
// card and the card being checked draw five a row, DeskProofs.swift proofTiles). The ready piece of work drawn with
// five checks whose big words are the longest a tile says: "not a failure", "older commit", "needs you",
// "taking it" and a number with its unit. At the window's least width (the narrowest five-across tiles, with the chat
// panel open and without) and at 1280 and 1440: each big word whole (never "..."), wrapped between words on two lines at
// most, at least 12 points, the caption under it inside its tile.

import AppKit

extension SelfTestBoard {
    func deskProofWordsWhole(_ d: DeskView, _ hub: HubClient) {
        board.showDesk(why: "test proof words")
        d.select(session: nil)
        d.select(work: nil)
        d.show(project: nil)
        settle(0.4)
        guard var raw = hub.state?.raw, var works = raw["works"] as? [[String: Any]],
              let i = works.firstIndex(where: { $0["project"] as? String == "weather-widget" && $0["state"] as? String == "ready" }) else {
            check("desk_proof_words_ready_work", false, "no ready weather-widget work")
            return
        }
        let wid = works[i]["id"] as? String ?? ""
        let now = ISO8601DateFormatter().string(from: Date())
        let checks: [[String: Any]] = [
            ["key": "c1", "text": "The units stay as picked after a restart", "frozen": true, "state": "proven",
             "proof": ["kind": "test", "state": "proven", "at": now, "person": ["verdict": "proven", "override": true, "note": "The failing test was the old fixture"]]],
            ["key": "c2", "text": "The widget shows the picked units on the lock screen", "frozen": true, "state": "open",
             "proof": ["kind": "flow", "state": "stale", "at": now]],
            ["key": "c3", "text": "The units read right on a real phone", "frozen": true, "state": "open",
             "proof": ["kind": "hand", "state": "hand", "at": now]],
            ["key": "c4", "text": "Celsius and Fahrenheit both round the same way", "frozen": true, "state": "open", "checking": true],
            ["key": "c5", "text": "The widget draws within two seconds", "frozen": true, "state": "proven",
             "proof": ["kind": "number", "state": "proven", "at": now, "number": ["value": 1834.5, "unit": "ms", "limit": 2000, "op": "<="]]],
        ]
        works[i]["checks"] = checks
        works[i]["total"] = 5
        works[i]["proven"] = 2
        raw["works"] = works
        d.pinned = HubState(raw)
        settle(0.4)
        let want = ["not a failure", "older commit", "needs you", "taking it", "1834.5 ms"]
        let least = window.contentMinSize.width
        let someone = hub.state?.deskSessions.first?.key
        for (name, w, chat) in [("min", least, false), ("min-chat", least, true), ("1280", CGFloat(1280), false), ("1440", CGFloat(1440), false)] {
            size(w, 900)
            if chat, let k = someone { d.openChat(k) } else { d.select(session: nil) }
            settle(0.6)
            window.contentView?.layoutSubtreeIfNeeded()
            var why: [String] = []
            var tileW: CGFloat = 0
            for (n, word) in want.enumerated() {
                guard let tile = d.rows["proof:\(wid):\(n)"] else { why.append("no tile \(n)"); continue }
                tileW = tile.bounds.width
                guard let l = textFields(tile).first(where: { $0.stringValue == word }) else { why.append("\(word): not on its tile"); continue }
                // Whole: each word on a line of its own width at most, every line it takes shown (two at most), no
                // smaller than 12 points; the caption under it still inside the tile.
                let font = l.font ?? Fonts.pt(17), size = font.pointSize, room = l.bounds.width - 4
                let longest = word.split(separator: " ").map { (String($0) as NSString).size(withAttributes: [.font: font]).width }.max() ?? 0
                let tall = (word as NSString).boundingRect(with: NSSize(width: max(1, room), height: 1000), options: [.usesLineFragmentOrigin, .usesFontLeading], attributes: [.font: font]).height
                let lines = Int((tall / NSLayoutManager().defaultLineHeight(for: font)).rounded())
                let cap = textFields(tile).first { $0 !== l && $0.font?.pointSize == 12 }
                let capIn = cap.map { tile.bounds.contains($0.convert($0.bounds, to: tile).insetBy(dx: 1, dy: 1)) } ?? true
                if longest > room + 0.5 || tall > l.bounds.height + 1 || lines > 2 || size < 12 || !capIn {
                    why.append("\(word): \(Int(l.bounds.width)) wide, longest word \(Int(longest)), \(Int(tall)) of \(Int(l.bounds.height)) tall, \(lines) lines at \(size) pt, caption inside \(capIn)")
                }
            }
            check("desk_proof_words_whole_\(name.replacingOccurrences(of: "-", with: "_"))", why.isEmpty, "window \(Int(w)), tile \(Int(tileW)): " + why.joined(separator: "; "))
            if let r = d.rows["work:\(wid)"] { r.scrollToVisible(r.bounds) }
            settle(0.3)
            deskShot("desk-15-proof-words-\(name).png")
        }
        d.pinned = nil
        d.select(session: nil)
        size(1440, 900)
        settle(0.4)
    }
}
