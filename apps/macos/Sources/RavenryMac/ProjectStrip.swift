// A new project's strip, drawn the same in both places that make one (the person's picks): Talk's under the lead's
// reply (pick C, DeskTalk.swift: the name and Make the project, the folder under them) and New work's under its In
// menu (picture A, NewWork.swift: the name, the folder with Change; Draft the plan makes it). The name in its well,
// the folder it makes in the code face with what it is, why it was refused in red under them; ringed in the work's
// blue while it waits.

import AppKit

enum ProjectStrip {
    /// The folder a name makes in `root` ("~/Projects" + "Garden planner" = "~/Projects/garden-planner"), as the hub
    /// names it (server/registry.mjs slug).
    static func folder(_ root: String, _ name: String) -> String {
        (root.hasSuffix("/") ? String(root.dropLast()) : root) + "/" + DeskTalkPage.slug(name)
    }

    /// The project's name, in its well: the field (the caller wires what typing and Return do).
    static func nameField(_ value: String) -> DeskField {
        let f = DeskField(t("talk.npName"), value: value)
        f.font = Fonts.pt(14)
        f.setAccessibilityLabel(t("talk.npName"))
        return f
    }

    /// "~/Projects/garden-planner  new folder, with its brief        Change": the path in the code face, cut in its
    /// middle when it has no room; `label` is the path's, to follow the name as it is typed.
    static func folderRow(_ path: String, extra: String?, change: NSView? = nil) -> (row: NSView, label: NSTextField) {
        let l = label(path, NSFont.monospacedSystemFont(ofSize: 12, weight: .regular), "tx2")
        l.lineBreakMode = .byTruncatingMiddle
        l.setContentCompressionResistancePriority(.init(250), for: .horizontal)
        l.toolTip = path
        l.setAccessibilityLabel(path)
        return (hstack([Icon("act-folder", "tx3", size: 13), l, extra.map { fixedLabel($0, Fonts.pt(12), "tx3") }, spring(), change], spacing: 6), l)
    }

    /// Why it was refused, in red with its mark, under the folder.
    static func refusal(_ text: String, maxWidth: CGFloat = 320, size: CGFloat = 12.5) -> (row: NSView, label: NSTextField) {
        let l = label(text, Fonts.pt(size, .medium), "bad", lines: 0)
        l.preferredMaxLayoutWidth = maxWidth
        return (hstack([Icon("warn", "bad", size: 13), l, spring()], spacing: 6), l)
    }

    /// The strip itself: its rows in a sheet-coloured box, the work's blue ring while it waits (`made`: the grey one).
    static func box(_ parts: [NSView?], width: CGFloat, made: Bool = false) -> TalkBox {
        let b = TalkBox(radius: 12)
        b.rawFill = Design.color("sheet")
        b.rawRing = made ? TalkColor.tok("sheet-ring", 1) : TalkColor.tok("work", 0.55)
        let inner = vstack(parts, spacing: 8)
        inner.translatesAutoresizingMaskIntoConstraints = false
        b.translatesAutoresizingMaskIntoConstraints = false
        b.addSubview(inner)
        NSLayoutConstraint.activate([inner.leadingAnchor.constraint(equalTo: b.leadingAnchor, constant: 12), inner.trailingAnchor.constraint(equalTo: b.trailingAnchor, constant: -12),
                                     inner.topAnchor.constraint(equalTo: b.topAnchor, constant: 10), inner.bottomAnchor.constraint(equalTo: b.bottomAnchor, constant: -10),
                                     b.widthAnchor.constraint(equalToConstant: max(280, width))])
        return b
    }
}
