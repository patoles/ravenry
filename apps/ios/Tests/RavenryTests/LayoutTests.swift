// The web view's width on an iPad (docs/NAVIGATION.md, "The iPad"; the
// maintainer, 2026-12-08: "Mac carried over on landscape, and phone on
// portrait"; Board.swift BoardController.width): sideways the whole width,
// where the board draws the Mac's Desk carried over; upright (the 13-inch
// too), in Split View and in Slide Over the phone's board in a column of 700
// pt at most. The widths are the screens' and Split View's own, in points;
// the board's phone layout is 700 px and narrower (hub/public/app.css).

import XCTest
@testable import Ravenry

final class LayoutTests: XCTestCase {
    func testAnIPhoneKeepsItsWholeWidth() {
        for (w, h): (CGFloat, CGFloat) in [(375, 812), (393, 852), (440, 956), (852, 393)] {
            XCTAssertEqual(BoardController.width(of: w, tall: h, page: false, pad: false), w)
            XCTAssertEqual(BoardController.width(of: w, tall: h, page: true, pad: false), w)
        }
    }

    func testTheBoardOnAnIPad() {
        // Sideways, any size (11-inch, 13-inch, an iPad mini): the whole width, the Mac's Desk carried over.
        XCTAssertEqual(BoardController.width(of: 1194, tall: 834, page: false, pad: true), 1194)
        XCTAssertEqual(BoardController.width(of: 1376, tall: 1032, page: false, pad: true), 1376)
        XCTAssertEqual(BoardController.width(of: 1133, tall: 744, page: false, pad: true), 1133)
        // Upright, any size (the 13-inch too, 1032 wide): the phone's board in its column.
        XCTAssertEqual(BoardController.width(of: 834, tall: 1194, page: false, pad: true), 700)
        XCTAssertEqual(BoardController.width(of: 1032, tall: 1376, page: false, pad: true), 700)
        // Split View (two thirds of a 13-inch sideways, a half, a third) and Slide Over: the column.
        XCTAssertEqual(BoardController.width(of: 910, tall: 1032, page: false, pad: true), 700)
        XCTAssertEqual(BoardController.width(of: 678, tall: 1032, page: false, pad: true), 678)
        XCTAssertEqual(BoardController.width(of: 590, tall: 1032, page: false, pad: true), 590)
        XCTAssertEqual(BoardController.width(of: 375, tall: 1032, page: false, pad: true), 375)
        XCTAssertEqual(BoardController.width(of: 320, tall: 1032, page: false, pad: true), 320)
    }

    func testTheAppsOwnPagesOnAnIPad() {
        XCTAssertEqual(BoardController.width(of: 1194, tall: 834, page: true, pad: true), 640)
        XCTAssertEqual(BoardController.width(of: 834, tall: 1194, page: true, pad: true), 640)
        XCTAssertEqual(BoardController.width(of: 590, tall: 1032, page: true, pad: true), 590)
    }
}
