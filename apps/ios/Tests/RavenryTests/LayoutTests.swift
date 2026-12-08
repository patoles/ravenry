// The web view's width on an iPad (docs/NAVIGATION.md, "The iPad"; the
// maintainer, 2026-12-08: "Mac carried over on landscape, and phone on
// portrait"; Board.swift BoardController.width): sideways the whole width,
// where the board draws the Mac's Desk carried over (an older Mac's board,
// which does not, the phone's column there too); upright (the 13-inch
// too), in Split View and in Slide Over the phone's board in a column of 700
// pt at most. The widths are the screens' and Split View's own, in points;
// the board's phone layout is 700 px and narrower (hub/public/app.css).

import XCTest
@testable import Ravenry

final class LayoutTests: XCTestCase {
    func testAnIPhoneKeepsItsWholeWidth() {
        for (w, h): (CGFloat, CGFloat) in [(375, 812), (393, 852), (440, 956), (852, 393)] {
            XCTAssertEqual(BoardController.width(of: w, tall: h, page: false, pad: false, desk: true), w)
            XCTAssertEqual(BoardController.width(of: w, tall: h, page: true, pad: false, desk: true), w)
        }
    }

    func testTheBoardOnAnIPad() {
        // Sideways, any size (11-inch, 13-inch, an iPad mini): the whole width, the Mac's Desk carried over.
        XCTAssertEqual(BoardController.width(of: 1194, tall: 834, page: false, pad: true, desk: true), 1194)
        XCTAssertEqual(BoardController.width(of: 1376, tall: 1032, page: false, pad: true, desk: true), 1376)
        XCTAssertEqual(BoardController.width(of: 1133, tall: 744, page: false, pad: true, desk: true), 1133)
        // Upright, any size (the 13-inch too, 1032 wide): the phone's board in its column.
        XCTAssertEqual(BoardController.width(of: 834, tall: 1194, page: false, pad: true, desk: true), 700)
        XCTAssertEqual(BoardController.width(of: 1032, tall: 1376, page: false, pad: true, desk: true), 700)
        // Split View (two thirds of a 13-inch sideways, a half, a third) and Slide Over: the column.
        XCTAssertEqual(BoardController.width(of: 910, tall: 1032, page: false, pad: true, desk: true), 700)
        XCTAssertEqual(BoardController.width(of: 678, tall: 1032, page: false, pad: true, desk: true), 678)
        XCTAssertEqual(BoardController.width(of: 590, tall: 1032, page: false, pad: true, desk: true), 590)
        XCTAssertEqual(BoardController.width(of: 375, tall: 1032, page: false, pad: true, desk: true), 375)
        XCTAssertEqual(BoardController.width(of: 320, tall: 1032, page: false, pad: true, desk: true), 320)
    }

    /// An older Mac's board (0.1.137 and before, 2026-12-08: "no way to leave chat on landscape"): the phone's column
    /// sideways too, whatever the size; upright and in Split View as before.
    func testAnOlderMacsBoardOnAnIPad() {
        for (w, h): (CGFloat, CGFloat) in [(1194, 834), (1210, 834), (1376, 1032), (1133, 744)] {
            XCTAssertEqual(BoardController.width(of: w, tall: h, page: false, pad: true, desk: false), 700)
            XCTAssertEqual(BoardController.width(of: w, tall: h, page: true, pad: true, desk: false), 640)
        }
        XCTAssertEqual(BoardController.width(of: 834, tall: 1194, page: false, pad: true, desk: false), 700)
        XCTAssertEqual(BoardController.width(of: 590, tall: 1032, page: false, pad: true, desk: false), 590)
        XCTAssertEqual(BoardController.width(of: 852, tall: 393, page: false, pad: false, desk: false), 852)
    }

    /// What the board's page says (SchemeHandler.drawsPadDesk): this tree's (its meta), the 0.1.138 board's (its
    /// sidebar, before the meta), the 0.1.136 and 0.1.137 boards' (neither), as each served index.html has it.
    func testTheBoardSaysWhetherItDrawsTheDesk() {
        let now = "<head>\n<meta charset=\"utf-8\">\n<meta name=\"ravenry-board\" content=\"ipad-desk\">\n<title>Ravenry</title>"
        let v138 = "<div id=\"pbar\" class=\"pbar\"></div>\n  <header id=\"ipd-head\" class=\"ipd-head\"></header>\n  <aside id=\"ipd-side\" class=\"ipd-side\"></aside>"
        let v137 = "<div id=\"pbar\" class=\"pbar\"></div>\n  <header class=\"mc-top\">"
        XCTAssertTrue(SchemeHandler.drawsPadDesk(now))
        XCTAssertTrue(SchemeHandler.drawsPadDesk("<meta name=\"ravenry-board\" content=\"proofs ipad-desk talk\">"))
        XCTAssertTrue(SchemeHandler.drawsPadDesk(v138))
        XCTAssertFalse(SchemeHandler.drawsPadDesk(v137))
        XCTAssertFalse(SchemeHandler.drawsPadDesk("<meta name=\"ravenry-board\" content=\"ipad-desktop\">"))
        XCTAssertFalse(SchemeHandler.drawsPadDesk("<aside id=\"ipd-sidebar\"></aside>"))
    }

    func testTheAppsOwnPagesOnAnIPad() {
        XCTAssertEqual(BoardController.width(of: 1194, tall: 834, page: true, pad: true, desk: true), 640)
        XCTAssertEqual(BoardController.width(of: 834, tall: 1194, page: true, pad: true, desk: true), 640)
        XCTAssertEqual(BoardController.width(of: 590, tall: 1032, page: true, pad: true, desk: true), 590)
    }
}
