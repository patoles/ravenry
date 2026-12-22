// A menu whose rows stand for something by id (a project, a model, a value). The id goes on the row itself
// (representedObject) and is read from the row picked, never from its place in a list beside it: addItems(withTitles:)
// and addItem(withTitle:) take out an earlier row of the same title, so with two projects of one name every row after
// it stood for the project before (2026-12-22: New work drafted in another project than its menu said).

import AppKit

extension NSPopUpButton {
    /// One more row, whatever the others are called.
    @discardableResult
    func addRow(_ title: String, id: String) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: nil, keyEquivalent: "")
        i.representedObject = id
        menu?.addItem(i)
        return i
    }
    /// The id of the row picked; nil on one that stands for nothing (a line, New project...).
    var pickedId: String? { selectedItem?.representedObject as? String }
    /// Picks the row of that id; false when there is none.
    @discardableResult
    func pick(id: String) -> Bool {
        guard let i = itemArray.first(where: { $0.representedObject as? String == id }) else { return false }
        select(i)
        return true
    }
}

enum PickMenu {
    /// Each project's words in a menu: its name, with its id after it only where another one there has the same name.
    static func titles(_ list: [(id: String, name: String)]) -> [String] {
        let key = { (s: String) in s.trimmingCharacters(in: .whitespaces).lowercased() }
        let n = Dictionary(list.map { (key($0.name), 1) }, uniquingKeysWith: +)
        return list.map { n[key($0.name)] ?? 0 > 1 ? "\($0.name) (\($0.id))" : $0.name }
    }
}
