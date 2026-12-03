# Flows

Every behavior the person settled on the Desk and every bug he reported there,
one line each: the flow, what it asserts, where it came from. Each line is a
flow in `apps/macos/scripts/flowcheck.mjs` (the Mac, its flows in
`apps/macos/scripts/flows-mac.mjs`) or `apps/phone/tools/flow-web-check.mjs`
(the phone's board page), and the release check runs both as its step 29
(`apps/desktop/tools/release-check.mjs`; docs/PUBLISHING.md step 3). A build is
not called ready, and a feature not done, until every flow passes on the
packaged app (2026-12-03: "I can't manually verify each item, you should make
sure it works before saying a feature is done").

The list is written from the checks themselves (`node
apps/macos/scripts/flowcheck.mjs --list`, `node
apps/phone/tools/flow-web-check.mjs --list`); a flow added there is added
here.

## How the flows run

- **The packaged app.** The package's test twin (`SIDETEST_APP`), copied to a
  temporary folder and signed again ad hoc so macOS lets it load the check's
  library, `apps/macos/scripts/flow/FlowDriver.m`. build/package is never
  touched. The library knows none of the app's types: it reads what AppKit
  draws (each view in sight, its words, its fill and ring as its layer has
  them, what paints over it, the window's pixels as the window server composes
  them) and acts only as the person does, with mouse, wheel and key events
  through NSApplication, the app's own loop running between them. So it runs
  on any build, 0.1.126 included. Menus, popovers and alerts the app opens are
  kept by the library and read, never shown (off every screen, they would land
  on his).
- **His scale.** `apps/macos/scripts/flow-board.mjs`: 46 projects, 20 and more
  sessions, a 140 MB transcript, two sessions writing a step a second, 9 real
  calls, a session's chat open beside the Desk at launch. Nothing sends the hub
  a state to help the app draw.
- **What is drawn, how fast.** A press drawn within 100 ms, a panel opened
  within 150 ms, keys drawn within 16 ms (the median), each timed from the
  event to the window displayed with the effect in it.
- **His own content** (`flowcheck.mjs --real`): the timing flows again, on
  read-only copies of his three longest live transcripts (in the sessions the
  flows open) and his Ravenry state files, never his hub or his files; their
  numbers printed, beside the gate.
- **The phone** in headless Chromium at 412 and 360 wide, signed in as a phone
  on the Mac's Wi-Fi, on the same board from the packaged app's own hub, its
  times taken in the page from the tap to the frame that shows it.

## Why seencheck missed the seen regressions

`apps/macos/scripts/seencheck.mjs` passed 32 of 32 on 0.1.126, yet opened calls
no longer folded under "Seen, still waiting" and a fold took about 3 s on his
Mac. Reading the check and 0.1.126's DeskSeen.swift:

1. **It never did what he does.** He opens a call (a press) and moves on: he
   presses another call or a session, or closes the panel. In 0.1.126 a call
   pressed open is held full (seenOpened, seenHeld) and folds only when it is
   scrolled out of sight, when the Desk is hidden, or by its own chevron;
   selecting something else never folds it. seencheck's only way of leaving was
   `board.hideDesk()` then `showDesk()` (the board in front, then the Desk),
   which rebuilds the whole Desk and clears what is held, so it passed on a
   path he never takes.
2. **Its folds were drawn by the hub's answer, and it waited 5 s for them.** In
   0.1.126 a call is placed under the rule only once the hub's own record says
   it is seen (seenPlace reads `deskSeen` from the hub's state): the Mac posts
   "seen", the hub writes it and sends a new state, and that state's build draws
   the fold. seencheck's fold went through that round trip on a five-call board
   with nothing else happening, and waited `wait(5)` for it. On his board (two
   sessions writing every second, 140 MB transcripts, the hub busy) the same
   round trip took about 3 s; nothing in the check timed it.
3. **The call it folded by hand was already seen at the hub.** Its chevron
   check used the pick the phone had read before the app started, so the hub's
   record was there and no round trip was needed; a call first seen on the Mac,
   the case he hit, was never folded by its chevron.
4. **It read the app's state, not the window.** It asserted `d.rows["folded:call:X"]`
   (the registry of the last build) and `d.seenRuleLabel`, pressed the chevron
   with `.press()`, and ran in its own screen code inside the app. A registry
   entry can hold a view nobody sees; a press through `.press()` skips the
   event path he uses.

The flows below assert the fold as drawn, timed from his press, with the hub's
states left alone: `seen-opened-folds-when-moving-on` and `seen-fold-fast`
fail on 0.1.126.

## The flows

(written by the checks: see "The list is written from the checks" above)
