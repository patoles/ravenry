# Flows

Every behavior the person settled on the Desk and every bug he reported there,
one line each: the flow, what it asserts, where it came from. Each line is a
flow in `apps/macos/scripts/flowcheck.mjs` (the Mac, its flows in
`apps/macos/scripts/flows-mac.mjs`), `apps/phone/tools/flow-web-check.mjs`
(the phone's board page) or `apps/phone/tools/tapcopy-android.mjs` (the
Android app's own WebView), and the release check runs them as its step 29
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
  on his). Its general pasteboard is the check's own (a file a flow pastes is
  put there as Finder copies it), never his clipboard.
- **His scale.** `apps/macos/scripts/flow-board.mjs`: 46 projects, 20 and more
  sessions, a 140 MB transcript, two sessions writing a step a second, 9 real
  calls, a session's chat open beside the Desk at launch. Nothing sends the hub
  a state to help the app draw.
- **What is drawn, how fast.** A press drawn within 100 ms, a panel opened
  within 150 ms, keys drawn within 16 ms (the median), each timed from the
  event to the window displayed with the effect in it.
- **Where a press's time goes.** `RAVENRY_MAC_PERF_LOG=FILE` on the run
  (flow-board.mjs passes it to the app; EventLog.swift PerfTrace): each row
  press with its handler, layout, draw and the run loop's pass after it (cursor
  rects and tracking areas), each Desk build by step and area, each chat drawn,
  and the window's view count. Off, it costs nothing.
- **His own content** (`flowcheck.mjs --real`): the timing flows again, on
  read-only copies of his three longest live transcripts (in the sessions the
  flows open) and his Ravenry state files, never his hub or his files; their
  numbers printed, beside the gate.
- **Never stuck.** `apps/macos/scripts/flow-guard.mjs`: the check lock
  (`RAVENRY_CHECK_LOCK`) held only while the board and the app run, 2 minutes
  a flow (15 for the route audit), 45 for the run, a time limit on every
  request to the app; on any limit, crash or signal every process the run
  started is killed, its folders removed and the lock released. The run says
  which flow it is on (`flowcheck Ns: flow <id>` on stderr).
- **The phone** in headless Chromium at 412 and 360 wide, signed in as a phone
  on the Mac's Wi-Fi, on the same board from the packaged app's own hub, its
  times taken in the page from the tap to the frame that shows it.

## Who failed: the app or the check

Every failure says which, as `FAIL app <flow>` or `FAIL check <flow>`:

- **app**: an assertion of the flow did not hold (the app drew the wrong
  thing, or drew it late), or the app did the wrong thing on the way (a box
  drawn in sight and clicked that kept no keyboard; the app stopped answering
  the library inside it).
- **check**: the check could not do its step: a target it needs was not
  there to press or scroll to, a setup it makes (a call it asks, a session it
  makes hand back) did not come, the flow went past its own time limit, or
  its code failed. Such a failure proves nothing about the app; the check is
  what to fix.

The failure's picture (`FAIL-<flow>.png`) is taken as the flow left the
app; a check failure also keeps the whole tree it searched
(`FAIL-<flow>.tree.json`) and the hub's open calls then
(`FAIL-<flow>.calls.json`).

His window, the key one. Off every screen the app is never made the active
app (that would take the keyboard from the person's own screen), and AppKit
gives an app that is not active no key window: a click on a text box then
only asks for the window to come forward, and a menu bar key's action finds
no responder. The person works in the key window of the app in front, so for
a window that is not key the library does what AppKit does for the key one,
and says so in its answer: a clicked text box takes the keyboard
(`keyedByCheck`), and a Command or Control key no view takes runs the menu
bar's item for it through the window's responders, asked first whether it
may (`menuByCheck`). Keys are made as the keyboard makes them: Shift shapes
the characters and the characters ignoring modifiers alike (Shift+Cmd+P is
"P" in both). A Command key that reaches no item and no view in a window
that is not key is the check's failure. Before these, the palette (Shift+Cmd+P)
and every chat box "kept no keyboard" failed as the app's: they were the
check's.

Each flow makes the state it needs: the calls it reads or answers are asked
by the flow itself (`ravenry ask`, `ravenry pick` from a project's folder, so
none is one an earlier flow saw, folded or answered), a Back to you card is
made by its session answering a line typed into it, and every flow starts on
the Desk's home with the column at its top (Esc, the Desk row, and the
page's "‹ Desk" link when something an earlier flow opened is still over the
Desk; a flow that cannot get there fails as the check's). The calls a flow
asked are withdrawn when it ends (`ravenry checkpoint ID --cancel`). On the
phone each flow starts on the Desk too (its tab, or the page opened afresh
when an earlier flow's Back left the app), and a flow that opens a session's
chat waits for its card (a line an earlier flow sent keeps the session
working, off the Desk, until its turn ends) and empties its box (a refused
message an earlier flow left there stays, as settled). `flowcheck.mjs --shuffle SEED`
runs the flows in a shuffled order to prove it.

## The time budgets and where each comes from

The budgets are the requirement. Each is timed from the event to the window
displayed with its effect (the phone's from the tap to the frame).

| Budget | Flows | Source |
|---|---|---|
| A press drawn in place within 100 ms | `idle-press-folds-fast` (median, none past 200), `seen-opened-folds-when-moving-on`, `card-answer-in-place`, `ask-takes-words`, `chat-send-instant` | apps/macos/Sources/RavenryMac/SelfTestPerf.swift header ("The target: a press shows its result within 100 ms"), set from the person's 0.1.124 report "most clicks have at least 1 second delay (collapsing idle, tapping a card or session)"; perf_idle_fold_fast and perf_call_option_fast (median 100, worst 200) |
| A page from the sidebar: median within 100 ms, none past 200 | `sidebar-row-lit-follows` | SelfTestPerf.swift perf_project_page_fast |
| A panel opened beside the column within 150 ms | `card-press-opens-its-chat`, `work-row-opens-its-chat`, `call-of-no-session-whole`, `project-session-chat-link` | SelfTestPerf.swift header ("a press that opens the panel beside the column ... within 150 ms"); perf_folded_call_opens_chat_fast (median 150, worst 250) |
| A row that opens the panel: median within 150 ms, none past 250 | `selected-ring-follows` | SelfTestPerf.swift perf_session_row_fast |
| A fold by its button within 100 ms, a chat open beside | `seen-fold-fast`, `seen-fold-with-a-long-chat-open` | SelfTestPerf.swift perf_seen_fold_press_chat_open_under_100ms; the person's 0.1.126 report "manually collapsing a card takes about 3 seconds" |
| Keys: median within 16 ms, none past 33 | `typing-keeps-every-key` | SelfTestPerf.swift perf_typing (median 16, worst 33), from the person's 0.1.126 report "typing lost keys and selection" |
| A page switch (Talk, Ideas, Rules, Ship, Pages; Updates to Activity) within 150 ms | `sidebar-pages-open-in-desk`, `updates-opens-activity` | **No written source**: the 150 ms panel budget applied to a page in the Desk's place (the brief of 2026-12-03: "panel opening under 150 ms"). Kept. |
| A call folded within 400 ms of scrolling it away | `seen-fold-fast` (its first step) | **No written source**: a coarse bound, read a tree at a time (each read takes a few tens of ms), set by this check. Kept. |
| A pick's video tiles each a lit still within 1.5 s of the card drawn | `pick-video-tiles`, `phone-pick-video-tiles` (phone) | **No written source**: "at once when the card is drawn" (the brief of 2026-12-04, from his "a card with videos shows empty previews"), a bound set by this check; measured 290 to 540 ms on the Mac at his scale. Kept. |
| The phone: a tap drawn within 100 ms | `phone-call-answered-in-place`, `phone-chat-instant` | the same 100 ms target; apps/phone/tools/chat-fast-check.mjs measured Send to bubble at 13 ms (4fd83dfb) |

The chat's own check is stricter than this one for a send: SelfTestChatFast
chatfast_send_bubble_under_50ms (its fixture, under 50 ms). This check keeps
the 100 ms press budget for `chat-send-instant` on the person's scale.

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
2. **A fold waited for the hub, and the check never made it wait.** In 0.1.126
   a call is placed under the rule only once the hub's record says it is seen
   (DeskSeen.swift seenPlace reads `deskSeen` from the hub's state): the Mac
   posts "seen", the hub writes it and sends a new state, and that state's
   build draws the fold. The only call seencheck folded by its chevron was the
   pick the phone had marked seen before the app started, so the hub's record
   was already there and nothing waited; a call first seen on the Mac and
   folded at once, the case he hit on his busy board (about 3 s), was never
   tried. Its folds were also given `wait(5)`, so a 3 s fold would have passed.
3. **The board was small and still.** Five calls on a worker fixture, no
   session writing, no long transcript: nothing made a build or a hub round
   trip slow.
4. **It read the app's state, not the window.** It asserted `d.rows["folded:call:X"]`
   (the registry of the last build) and `d.seenRuleLabel`, pressed the chevron
   with `.press()`, and ran in its own screen code inside the app. A registry
   entry can hold a view nobody sees; a press through `.press()` skips the
   event path he uses.

The flows below assert the fold as drawn, timed from his press, with the hub's
states left alone, at his scale and on his own content (`--real`):
`seen-opened-folds-when-moving-on` fails on 0.1.126 (never folds) and passes
on the fix (c3fd488f, 84 ms); `seen-fold-fast` and
`seen-fold-with-a-long-chat-open` time the chevron's fold, alone and with a
240 MB chat open beside the Desk.
## The flows

### The Mac (apps/macos/scripts/flowcheck.mjs, flows-mac.mjs)

- `launch-opens-desk`: the app launched on his board opens on the Desk (its sidebar and Your calls drawn, no terminal or old board in sight), the session used last as its chat beside it on the Chat tab (reported 0.1.126 ("launch opened the console"); NAV-012/013, 5729e31b)
- `launch-idle-folded`: at launch the sidebar's Idle head is folded ("Idle, N, folded"): none of the idle projects is drawn under it (reported 0.1.124 ("Idle is still not collapsed by default"); SESS-049, 156e0e59)
- `sidebar-pages-top`: the sidebar starts with Desk, Talk, Ideas, Rules, Ship, Pages, in that order, Desk carrying its calls count (NAV-012, navigation picture A (Desk, Talk, Ideas, Rules, Ship, Pages))
- `sidebar-counts-match`: the Desk row's count, the top bar's "N calls wait for you" and Your calls' count are one number (DESK-006, NAV-016)
- `sidebar-groups-order`: the projects are grouped Needs you, Working, Waiting on others, Idle, most urgent first; a group with nothing is not drawn (SESS-001/002, abb32faf)
- `idle-press-folds-fast`: a press on the Idle head opens it (the idle projects drawn under it) and a second press folds it, each drawn within 100 ms (SESS-049; reported 0.1.124 ("collapsing idle ... at least 1 second delay"))
- `idle-folded-after-relaunch`: Idle opened, then the app quit and launched again: Idle is folded at the new launch (SESS-049 ("a relaunch is folded again"), 156e0e59)
- `sidebar-row-lit-follows`: a press on project A then on project B: B's page in the main area, its name in the top bar, exactly one sidebar row lit (B's), each page drawn within 100 ms (NAV-012, SESS-006; the selected ring bug of 0.1.126 (the same class, in the sidebar))
- `project-page-head`: a project's page: its folder, its name and what waits ("N needs you"), Open in terminal, "New work in <name>", Waiting on you with Answer, its brief and Sessions with Chat and Open in terminal (NAV-014 (the project page picture))
- `sidebar-pages-open-in-desk`: Talk, Ideas, Rules, Ship and Pages each open in the Desk's main area with their row lit and their name in the top bar, within 150 ms; Esc brings the Desk back (NAVIGATION.md pages, 9ac633c2; ship-complete-surfaces)
- `foot-three-controls`: the sidebar's foot holds exactly Settings, the phone button and ··· (59a39ec2, 1bc16ede (the sidebar foot))
- `foot-menu-items`: the foot's ··· lists Learn Ravenry, Machines, Alerts, Sessions and memory, and no longer Decisions (Rules has them, step 5), Plans or Objectives (retired, step 6) (its menu read, never shown) (NAVIGATION.md "Carried over" (the foot's ···))
- `foot-phone-card`: the foot's phone button opens the phone card over the Desk; Esc closes it and the Desk is as it was (59a39ec2, NAV-012 (the phone card))
- `desk-top-bar`: the Desk's top bar: Desk, the plan usage chip, Workers on, "N working", "N calls wait for you", New work, and Updates at the head of Your calls (NAV-012, NOTIFICATIONS.md (Updates), the plan usage picture A)
- `calls-band-kind-and-wait`: every call card leads with its band: its kind and "new" or "waiting N min" (two calls asked now, drawn new) (DESK-019 (the cards picture I))
- `recommended-mark`: an ask and a pick asked with --recommended B and --because: under each question "Recommended: <option>." and why, the letter B on blue (DESK-031, the recommended mark picture B)
- `card-answer-in-place`: a press on an ask's option answers it: its answered line drawn within 100 ms saying what was picked, and the hub has the answer (NOTIFICATIONS.md (an answered card becomes its answered line), 4f26bcd4; DESK-019)
- `ask-takes-words`: words typed in a card's box and Return answer the call in words: its answered line says them, the hub has the answer (DESK-033, ae2483ba (an options-only ask takes words))
- `card-press-opens-its-chat`: a press on a session's card (its words, not its answers or box) opens that session's chat beside the column, on Chat, within 150 ms (reported 0.1.126 ("a press on a card opening an empty panel"); d8d10d94)
- `work-row-opens-its-chat`: a piece of work whose worker works (notes-app's Sync settings across devices): its row in Working says Open its chat, as a working session's row does; a press opens its worker's chat in the panel beside the Desk (its messages, Chat and Details), the Desk still there, within 150 ms; a line typed there reaches its session; Details is the work's panel (Details lit), its Chat the same chat again (2026-12-09 ("I cant see the chat of amplification-map from the desk. I need to first open the project in the left column to see it"); DeskWorkChat.swift)
- `call-of-no-session-whole`: a press on a call of no session (a pick asked from a project's folder) shows the whole card in the panel: its question and its three answers (d8d10d94 (a call with no session: the whole card in the panel))
- `seen-opened-folds-when-moving-on`: a call looked at, pressed (opened), then another call pressed: the first folds under "Seen, still waiting · N" in that press's draw (within 100 ms) (reported 0.1.126 ("opened need you cards don't collapse anymore"); DESK-034, seen-cards picture B)
- `seen-fold-fast`: a call seen here, opened again from its fold and folded by its band's button ("Collapse it"): drawn folded within 100 ms, never waiting for the hub (reported 0.1.126 ("manually collapsing a card takes about 3 seconds"); DESK-034)
- `seen-fold-with-a-long-chat-open`: with a session's long chat open beside the Desk, a call opened again from its fold and folded by "Collapse it": folded within 100 ms (reported 0.1.126 ("manually collapsing a card takes about 3 seconds"), on his board a long chat beside the Desk; DESK-034)
- `seen-counts-still-count`: a call seen and left folds under the seen rule, and the top bar, the Desk row and Your calls still count it (DESK-034 (folded calls still count))
- `selected-ring-follows`: a press on a working row then on another, then back: exactly one row ringed in the main column, the one pressed last, and the panel shows that row's session (reported 0.1.126 ("the selected ring stuck on another row"); 65185a72)
- `updates-opens-activity`: a press on "Updates · N" shows Activity in the Desk's place with the Desk row lit (never Pages), within 150 ms; Esc and its back link return to the Desk (reported 0.1.126 ("Updates opens the old app's page with Pages lit"); NOTIFICATIONS.md picture A)
- `typing-keeps-every-key`: typing 40 keys in a session's chat box while two sessions write a step a second: every key kept in the same box, each key drawn within 16 ms (median), the selection kept through the hub's states (reported 0.1.126 ("typing lost keys and selection"); 2c5659fd)
- `chat-send-instant`: Return in a session's chat box draws his bubble at once (within 100 ms), the box empty and still his (4a83d5c3 (the chat as a chat app))
- `chat-not-sent-in-place`: two messages a session never takes: each says "Not sent: <why>" under its own bubble, in the order sent, never piled at the foot (reported 0.1.126 ("failed messages piling at the bottom"); SESS-059, 1f0800f1)
- `chat-not-sent-back-to-back`: two messages sent back to back (the second before the first is refused) to a session that takes no typing: each "Not sent" under its own bubble, in order, none piled at the foot (reported 0.1.126 ("failed messages piling at the bottom"); SESS-059)
- `bang-output-full-width`: "! sh launch-fp.sh" sent in a chat: its output box as wide as a reply at its widest, its lines wrapped between words at that width (reported 0.1.125 ("is it normal the width is compressed?"); 8bb47a4b, DESK-035)
- `code-block-full-width`: a reply with a code block: the block as wide as the reply, wrapped between words at that width, the box drawing lines whole (60984741 (a reply's code block at its full width))
- `esc-closes-the-panel-first`: with a session's chat open beside the Desk, Esc closes the panel and leaves the Desk as it was (NAV-002, NAV-016)
- `cmd-w-closes-desk-thing`: Cmd+W with a chat open beside the Desk closes that panel, not the window and not a hidden tab (NAV-016 (Cmd+W closes what the Desk has open, never a hidden pane))
- `palette-opens-project`: Shift+Cmd+P opens the palette over the Desk; typing a project's name and Return opens its page on the Desk (NAV-011, NAV-016 (Shift+Cmd+P))
- `talk-page`: Talk opens in the Desk's place: its title, End talk and the lead's model; Esc leaves Talk for the Desk (DESK-021, TALK.md (Talk, the talk picture A))
- `talk-make-the-project`: the lead writes a piece of work for a project that does not exist yet: under its reply and on its note in Came out of this the same name, Make the project and ~/Projects/<folder>; a name typed on the note reads the same under the reply, its folder following; nothing is made before his press; the press makes the project (its folder and brief, under Idle tagged new) with the work in it, not started; both then say it was made, with Start it; then End talk (2026-12-08 (Talk's lead could not record work for a project that does not exist); TALK.md (Make the project, the person's pick C))
- `talk-long-paste`: a long text (8,000, 30,000 and 100,000 characters: paragraphs, blank lines, quotes, an email) pasted with Cmd+V in Talk's box: the window and the Talk page keep their frames, the box grows to its maximum (8 lines) and scrolls its words inside; Return sends it whole (the hub and the lead have it byte for byte), his bubble drawn, the column never empty; a text past what Talk takes (256 KB) stays in the box and says why under it (2026-12-04 ("Pasting a long text in Talk breaks the UI, also it couldnt send"); TALK.md (the message box))
- `chat-long-paste`: a long text (30,000 and 100,000 characters: paragraphs, blank lines, quotes, an email) pasted with Cmd+V in a session's chat box: Return sends it whole (the session has it byte for byte, once), his bubble drawn and one only once its transcript has it as Claude Code keeps a paste (pasted_content tags, his words in the chat), the box empty and still his; a text past what a session takes (200 KB) stays in the box and says why under it, nothing sent (2026-12-04 ("Pasting a long text in Talk breaks the UI, also it couldnt send"): the hub and the Mac cut a message to a session at 8,000 characters)
- `ask-long-answer`: a long text (20,000 characters: paragraphs, blank lines, quotes, an email) pasted with Cmd+V in an ask card's box: the box grows to its most (4 lines) and scrolls its words inside, the window keeps its frame, every line break kept; Shift+Return adds a line; Return answers the call whole (the hub has the words, the waiting `ravenry ask` prints them byte for byte, every line break with them), its answered line two lines at most; words past what a card takes (200 KB) stay in the box and say why under it, the call still open (2026-12-06 ("Should the 4,000-character limit on notes in pick and ask cards go, like it did for Talk and chat?": "ok"; the Mac, the hub and ravenryd cut or refused a card's words at 4,000 characters))
- `shift-return-new-line`: in Talk's box, a session's chat box and a Back to you card's Say what's next box: a line typed, Shift+Return, a second line: the box holds both lines and has grown, nothing sent; Return sends them as one message with its line break (Talk's lead, the session's prompt), the box empty again (2026-12-07 ("I noticed in Talk: shift+enter doesnt jump line, it just sends the message"))
- `cards-in-chat-panel`: a session asks a pick of three pictures and an ask with a long question and two options from its pane: folded, then pressed, the pick opens with its chat beside it and is still open 2 s later; in that chat's panel (560 points) each card lays out whole: every picture and option inside its card, its words box under them, never over one, each whole in sight once scrolled to with the wheel and a press at its middle landing on it, the question at the size the column draws it; picture C and the second option pressed there answer both (2026-12-07 ("style is all broken, and can't uncollapse the card (immediately collapses again)"; his screenshots: a pick cut at a fixed height, its words box over picture B, C out of reach, an ask's options empty pills under the box))
- `gate-confirm-in-place`: a plan gate its worker ticked in the file (recipe-box's step 3): its card asks "The worker marked step 3 done. Is it?" over the step quoted, with Confirm and Reopen as rows, a box for what is missing and Open the plan as a link, never "Confirm or reopen it in the plan"; words typed in its box and Return reopen it (the gate open again in the brief, the words in its Log and typed into its session); ticked again, Open the plan lands on the project with the work in the panel, where Confirm passes it: the call gone from the Desk, the brief says you confirmed it, the plan on to step 4 (2026-12-09 ("Is the plan expecting me to do something?", "I've already given both", "there's nothing to confirm?": a Plan gate its worker ticked in the file said only "Confirm or reopen it in the plan", and Open the plan led to no Confirm); PLAN-003)
- `desk-holds-its-place`: a call read in the middle of the column (scrolled there with the wheel, its question 250 to 600 points down the window, words typed in its box as he answers it, so the column never goes up by itself): a new call asked, then a session handing back (its card leaving Your calls while it works, then back at the top as Back to you), each above it, never move its question more than 4 points, read every 300 ms through each arrival (2026-12-08 (found fixing a flaky check, 3139ec81: a Back to you arriving at the top of Your calls pushed the pick being read 265 points down, under the Trace bar); DESK-036, docs/NAVIGATION.md "The Desk's column holds its place")
- `desk-new-above-marker`: a call read in the middle of a full column: Your calls' head pinned at the column's top ("Your calls · N", Updates at its right); still for 5 s, a new call arriving above, out of sight, comes into sight by itself within 2 s (the column scrolls up to it), the panel beside keeping its own scroll; a key just pressed on the Desk, the column stays, "1 new above ↑" on that head ("· notes-app" after it for a call of a project), its count one more, and it goes up once he has been still 5 s; the read call's empty box pressed and left, it goes up once he has been still 5 s all the same (the box keeping the keyboard); words typed in it and not sent, nothing moves however long, and a press on the words brings that call into sight under the head at once, the words gone; read below Your calls, the pinned head is that section's and a call arriving above is said on it (the new-above picture B (picked 2026-12-08: "the Your calls head stays at the top while you are in your calls; its count goes to 6 and says 1 new above; a click goes up"); up by itself (2026-12-16: "when a new card appears the desk doesnt scroll back up, so I miss most cards because I don't see them"); docs/NAVIGATION.md "The Desk's column holds its place")
- `trace-in-desk`: the Trace bar opens Trace in the Desk's main area (the Desk's sidebar staying, a way back at its head); Cmd+[ goes back to the Desk (NAV-015, NAVIGATION.md routes (Trace inside the Desk), ship-complete-surfaces)
- `new-work-over-desk`: New work opens its form over the Desk, the Desk's sidebar staying; Esc closes it and nothing started (DESK-005, NAV-015 (New work))
- `plan-usage-chip`: the usage chip says the tightest window ("62% Claude Code, week"); pressed, its card lists each assistant's windows and when each resets (DESK-032, the plan usage picture A)
- `back-to-you-card`: a session that handed back has its Back to you card: its band, its reply's words, a box to answer in place and "Read it all in its chat" (DESK-007, 9ac633c2 (Back to you))
- `chat-multi-line`: in a session's chat box Shift+Return and Option+Return add a line; Return sends both lines as one message (4a83d5c3 (Shift or Option+Return adds a line, Return sends))
- `nudge-empty-box`: Return in an empty chat box says so in red under the box, and nothing floats over the Desk (NOTIFICATIONS.md N (a nudge under the box, nothing floats))
- `working-rows-labels`: the Working section's rows say what each does and for how long ("for N min"), with its model as a grey label, never a control (DESK-008/009, NAVIGATION.md "Labels and controls")
- `sidebar-ctrl-cmd-s`: Ctrl+Cmd+S folds the Desk's sidebar and brings it back (NAV-016, NAV-007 (Ctrl+Cmd+S folds the Desk's sidebar))
- `activity-from-updates-back-link`: Activity's own back link returns to the Desk, the Desk row lit (NOTIFICATIONS.md (Activity's way back), 02a743e2)
- `panel-chat-label-named`: a session's chat beside the Desk is named for VoiceOver with its session's title, never a raw "{title}" (A11Y (VoiceOver names each view); the chat panel)
- `pick-picture-opens-large`: a press on a pick's picture opens it large inside the Desk with a way back at its head; that way back returns to the Desk (DESK-019, NAVIGATION.md routes (a picture opens in the Desk, never the old window); ship-complete-surfaces)
- `trace-after-a-pick`: a pick's picture opened large and picked there (Pick A, Send A): back on the Desk, the Trace bar opens the terminal, never the answered card again; Cmd+[ back to the Desk, then Shift+Cmd+E, the same; a pick left open by its Back to the Desk: the Trace bar still the terminal (2026-12-04 ("After a card with videos/pictures and picking one, taping the Trace reopens the card instead of the actual trace/terminal"); NAVIGATION.md routes (Trace))
- `pick-video-tiles`: a pick of four short videos (H.264, each black for its first 0.6 s, then colour): every tile on its card shows a still of its video (lit, never its grey ground or a black first frame) with the play mark, within 1.5 s of the card drawn; a press on one opens it large in the Desk and it plays (the elapsed time its controls draw goes on) (2026-12-04 ("One detail, a card with videos shows empty previews", firefret's pick of four clips); DESK-019)
- `activity-show-opens-it`: Activity's Show on a line opens what it says on the Desk (the Desk row lit), never a page of the old board (NOTIFICATIONS.md (an Updates line's Show), 4f26bcd4)
- `project-session-chat-link`: a press on a session's Chat on its project page opens its chat beside the page on the Chat tab, within 150 ms (NAV-014 (a project page's Sessions: Chat opens its chat beside the page))
- `project-open-in-terminal-in-desk`: Open in terminal on a project page opens its terminal inside the Desk with "‹" back at its head; Cmd+[ goes back to the page (NAVIGATION.md routes ("Open in terminal" opens that tab in the main area, the Desk's sidebar staying))
- `open-brief-in-desk`: Open the brief on a project page opens the brief inside the Desk with a way back to the page; back on the page, the brief left behind lays no I-beam over its buttons (NAVIGATION.md routes (the brief opens in the main area with a way back), NAV-015; the 0.1.129 gate (the brief's scroll view gave the I-beam over the whole main column and the panel))
- `ideas-item-opens-in-desk`: an idea on the Ideas page opens inside the Desk, the Ideas row lit, and Esc goes back to Ideas (NAVIGATION.md pages (an item opens in the main area; back goes to its page), 9ac633c2)
- `ideas-desk-page`: the sidebar's Ideas opens the Desk's own Ideas within 150 ms (never a page file or the old board): its head with Brainstorm from a seed and New idea, Your ideas with the tide pool idea, its Idea, Talk, Work strip, Talk it through and Make it work; Esc brings the Desk back (NAVIGATION.md step 4 (Ideas tied to Talk), the navigation picture A; ship-complete-surfaces)
- `ideas-talk-it-through`: on the Desk's Ideas, the tide pool idea's Talk it through opens Talk with the idea in its box for him to finish and send; Esc brings the Desk back (NAVIGATION.md step 4 (Your ideas: Talk it through), the navigation picture A)
- `rules-desk-page`: the sidebar's Rules opens the Desk's own Rules within 150 ms (never a page file or the old board): its head with Search, the project menu and Add a rule, the tabs All, Rules, Decisions, Suggested, Replaced; a tab press shows its rows; Esc brings the Desk back (NAVIGATION.md step 5 (Rules with the decisions), the navigation picture A; ship-complete-surfaces)
- `rules-undo-a-decision`: a decision added for garden-planner: on the Desk's Rules, its Undo takes it back at once (the ledger no longer has it), crossed out in its place with Bring it back; Bring it back writes it again (NAVIGATION.md step 5 (Undo in place through the decisions ledger); DEC-004)
- `route-audit`: every control on the Desk, a project page, Activity and Talk pressed once: it lands on a native Desk surface (the Desk drawn, never the old board), one sidebar row lit at most, and Esc (or Cmd+W) goes back where he came from (ship-complete-surfaces, desk-works-without-terminal; NAVIGATION.md "Routes from the Desk")
- `reply-table-drawn`: a reply with a Markdown table: drawn as a table, its cells in rows and columns, no raw pipe or rule line, an escaped pipe kept in its cell (2026-12-03 (reel-maker's chat drew a Markdown table as raw pipes); DESK-035 (a reply as Markdown))
- `chat-paste-large-file`: a 300 MB file copied (as Finder copies it) and pasted with Cmd+V in a session's chat box: its tile over the words at once, how much is sent while it goes, and the file in the project's .inbox whole (same size and SHA-256), its tile kept in the box, no red band (2026-12-03 ("I tried to paste a video file and got this error": "Could not save ...: The network connection was lost."); the attach picture A)
- `copy-code-block`: a reply's code block ("! sh launch-sq.sh"): its Copy drawn at its end, the word and the pointing hand on hover (never the I-beam); a press copies exactly the block (read back from the app's pasteboard, the check's own), Copied with its check in green, Copy again after 1.5 s (2026-12-03 ("Copy also doesnt work on Desktop like it worked on the old version"); the 0.3.0 console's lvBlock)
- `copy-clear-of-code`: a reply's code block whose first line runs past the block's width: that line wraps short of the block's Copy, no glyph of the code under the Copy at rest, with its word on hover or as Copied; no glyph under any block Copy in sight; a press and a drag over the block copy its two lines as written, no break added by the wrap (2026-12-03 (reel-maker's chat: the block Copy's icon drawn over "30" of "ffprobe docs/reel/reel-v3.mp4   # 130.2 s, 1920x1080, 30 fps"))
- `copy-code-in-a-sentence`: code in a reply's sentence ("git checkout 423426c6"): nothing at rest; on hover a Copy floats past its end, the pointing hand on it (never the I-beam); a press copies exactly the code, Copied with its check (the same; the console's lvChip)
- `copy-call-command`: a waiting call's command on the Desk (asked now with `ravenry approve`, scrolled to with the wheel, up when it arrives above what is read and the column holds its place): its Copy beside the command, the pointing hand on it; a press copies exactly the command, quotes and `&&` as written, and the call still waits (the same)
- `copy-command-output`: "! sh launch-fp.sh" run in a chat: its output box's Copy (the pointing hand on it) copies every line it gave, the folded ones too (the same)
- `copy-in-the-brief`: a code block in a project's brief opened in the Desk: its Copy with the pointing hand on it (never the I-beam of the brief's text or its scroll view); a press copies exactly the block; back on the project page, no I-beam left over its buttons (the same; 2026-12-03 ("The copy icon shows the text cursor instead of the button cursor on hover"), the 0.1.129 gate)
- `copy-selected-words`: words of a reply (the I-beam over them) selected by a drag as soon as it is drawn: the drag copies nothing and no Copy says Copied; its turn ends (its panel built again for Back to you) and Cmd+C copies them (0.1.128 gave the keyboard to the window there and copied what was copied before); a drag over the code block selects its text and Cmd+C copies it as written, never the separators that keep it one block (the same; the console was a page: a drag selects, Cmd+C copies)
- `restart-call-on-desk`: after a restart (a board of its own: four sessions stopped, paper-boat mid-turn) the app opens on the Desk with the restart first of Your calls ("Restart", "4 sessions stopped", the question, "paper-boat (mid-turn), notes-app, harbour-light, garden-planner", Resume all 4, Review, Dismiss), no Start page framed; Review opens the whole card in the panel; Resume all 4 turns the call into its answered line, "Resuming n of 4" then "All 4 back" (the restart picture C (picked C, 2026-12-07); SESS-053, 8958f34b)
- `secret-keeps-what-is-typed`: a `ravenry secret` card on the Desk (a throwaway value for a harmless program that writes only its length and the start of its SHA-256): part of it typed in the card's field, then a press on another call, on the column between cards, on the sidebar's Desk row, on Your calls' head and on the head pinned at the column's top, each time the field (its card opened again in place when it folded) still holding what was typed, its count said; the rest typed and Return: the program got exactly that value, and the value is in no file of the test board (the hub's state, drafts and logs, the daemon's, the app's log) nor on the pasteboard (2026-12-09 ("When writting inside a credential card input, clicking anywhere empties the input"); PANEL-019)

### The phone (apps/phone/tools/flow-web-check.mjs)

- `phone-bottom-bar` (phone): the bottom bar is Desk (its calls as the orange badge), Talk, Ideas, More, the Desk lit (PHONE-022, the navigation picture A (the phone's bar))
- `phone-count-chips` (phone): the Desk's chips say its counts ("N calls" and the others), none at 0 (DESK-011, abb32faf, e6696199)
- `phone-recommended` (phone): an ask and a pick asked now with --recommended: "Recommended: <option>." and why under each question (DESK-031, the recommended mark picture B)
- `phone-pick-video-tiles` (phone): a pick of four short videos (H.264, each black for its first 0.6 s): every tile on its card shows a still of its video (lit, never blank or the black first frame) with the play mark, within 1.5 s of the card drawn; a tap on one opens the viewer and it plays (2026-12-04 ("One detail, a card with videos shows empty previews", on the Mac; the phone's card put a video's file in an <img>); DESK-011)
- `phone-call-answered-in-place` (phone): a tap on an ask's option (an ask asked now) answers it where it is: its answered line within 100 ms, the hub has the answer (DESK-011, NOTIFICATIONS.md (the answered line))
- `phone-seen-fold` (phone): a call (asked now) 60% in sight for 2 s, then scrolled away: folded under "Seen, still waiting · N" with its question (DESK-034, the seen-cards picture B)
- `phone-folded-tap-opens-chat` (phone): a tap on a folded call of a session (jump-game's, folded first by looking at it and leaving) opens its chat with the call at its foot (8a87d507 (one tap on a folded call opens it and its chat))
- `phone-chat-instant` (phone): Send in a session's chat draws his bubble within 100 ms, the box empty and still focused (4fd83dfb, af929b30 (the phone chat as a chat app))
- `phone-not-sent-in-place` (phone): two messages a session never takes: each "Not sent" under its own bubble, in order (reported 0.1.126 on the Mac ("failed messages piling at the bottom"), the same class here; SESS-059)
- `phone-bang-output-full-width` (phone): "! sh launch-fp.sh" in a chat: its output box as wide as a reply, never the bubble's width (reported 0.1.125 ("the width is compressed"), 8bb47a4b; DESK-035)
- `phone-more` (phone): More lists Rules, Ship and Pages; back from More lands on the Desk (PHONE-022, PHONE-024)
- `phone-ideas-page` (phone): the bottom bar's Ideas opens Ideas within 100 ms: its bar with Search and +, Your ideas with the tide pool idea, its Idea, Talk, Work strip, Talk it through and Make it work; a tap on the card opens the idea, Back returns to Ideas (NAVIGATION.md step 4 (Ideas tied to Talk), the navigation picture A's A-ideas-phone.png)
- `phone-ideas-talk-it-through` (phone): on Ideas, the tide pool idea's Talk it through opens Talk with the idea in its box; the Ideas spot brings Ideas back (NAVIGATION.md step 4 (Your ideas: Talk it through), the navigation picture A)
- `phone-old-address-opens-project-page` (phone): the app reopened on #chord-lab with Projects stored as its last view (0.1.78's own state) shows chord-lab's page on the Desk, never the old project view; its session's "..." has its Context and Live screen (NAVIGATION.md, Ways into a project on the phone)
- `phone-rules-page` (phone): More's Rules opens Rules with Back to More, its tabs All, Rules, Decisions, Suggested, Replaced; the Decisions tab shows only decisions; Back returns to More (NAVIGATION.md step 5 (Rules with the decisions), the navigation picture A's A-rules-phone.png)
- `phone-rules-undo-a-decision` (phone): a decision added for chord-lab: on Rules, its Undo takes it back at once (the ledger no longer has it), crossed out in its place with Bring it back; Bring it back writes it again (NAVIGATION.md step 5 (Undo in place through the decisions ledger); DEC-004)
- `phone-no-sideways-scroll` (phone): the Desk at 412 and at 360 wide: no page scrolls sideways, no card wider than the screen (PHONE-022 (nothing cut at 412 and 360))
- `phone-typing-keeps-keys` (phone): typing in a session's chat box while two sessions write a step a second: every key kept in the same box, still focused (reported 0.1.126 on the Mac ("typing lost keys"), the same class here; d8d10d94)
- `phone-reply-table-drawn` (phone): a reply with a Markdown table: drawn as a table (its head and three rows, three cells each), no raw pipe or rule line, an escaped pipe kept in its cell, the page never wider than the screen (2026-12-03 (reel-maker's chat drew a Markdown table as raw pipes, on the Mac); DESK-035 (a reply as Markdown))
- `phone-attach-large-file` (phone): a 300 MB file chosen in a session's chat (its photo button's picker): its chip at once, saying how much is sent as it goes, then the file in the project's .inbox whole (same size and SHA-256), its chip kept, no error (2026-12-03 ("I tried to paste a video file and got this error", on the Mac; the phone's attach takes the same route); the attach picture A)

### The Android app (apps/phone/tools/tapcopy-android.mjs)

The phone's board in the Android app's own WebView, where a copy lands on the
phone's own clipboard: headless Chromium copies to a clipboard of its own and
passed where his phone did nothing (2026-12-03). The debug APK on a headless
emulator the check starts and stops (`-no-window`, `emulator-<port>` named on
every adb command, never a phone), paired to the made-up board of
`apps/phone/tools/desk-board.mjs`, tapped by touch (`adb shell input`), the
clipboard read back through Android's own Paste into the reply box. About 4
minutes; the release check builds the APK and runs it as `29 flows android`.

- `android-tap-code-block` (android): a tap on a reply's code block ("! sh launch-sq.sh") in a session's chat: exactly that text on the phone's clipboard, the block ringed green with its check, Copied said, the chat still open (2026-12-03, his firefret chat: "Didn't you fix the tap to copy already?"; 0.3.0 the console's "a tap on highlighted code copies it")
- `android-tap-code-in-a-sentence` (android): a tap on code in a reply's sentence (wrapped over two lines): exactly that code on the clipboard, ringed green (the same)
- `android-tap-card-command` (android): a tap on a waiting card's command in its chat: the command on the clipboard, the card still waiting (the same)
- `android-tap-code-no-bridge` (android): the code block tapped again with the app's own clipboard (`clipboard.write`, docs/PHONE.md) taken away, as in an app before it: the page's own copy in this WebView puts it on the clipboard (the same; his app was 0.1.70)
- `android-tap-selected-words` (android): a hold selects a word of a reply, of his words, of a card's question and of an option; a tap on the highlight copies it (Android's Paste has it), Copied flashing on the words, the selection let go, nothing answered; a tap with nothing selected copies nothing; Android's own Copy still copies (TERM-028, d79a0948)

## Settled, not a flow yet

Each of these is settled (its source in brackets) but has no flow yet: the
board has no such state, or the flow needs a stand-in the check does not have.
They are the next flows to write; until then the release check does not prove
them.

- Mac sidebar: an idle project's page keeps Idle folded with its one line lit
  (SESS-049); every project idle opens Idle with no chevron (SESS-049); Idle's
  VoiceOver words "Idle, N, folded/open" and folded lines out of the Tab order
  (SESS-049); idle projects with no time listed last (NAVIGATION "Carried
  over"); the right-click menu on a project row (Open, Open the brief, New work
  in it, Open in terminal); "Runs on <machine>" on hover (SESS-034); the
  pages' counts ("N from Talk", "N new", "N to push"); the Dock badge equal to
  the Desk's count (ALERT-018); the sidebar staying at 900 wide with the panel
  over the column (NAV-016); a sidebar press while Trace is framed going to the
  Desk's own page; Settings in its own window.
- Mac calls: number keys 1 to 4 answering a focused card (A11Y-005); the band
  giving way at a narrow width (DESK-019); the reply box growing to 4 lines and
  pasted lines joined (DESK-019); the picker's keys and words (PANEL-034,
  a5b1acf9); the approve card (DESK-019, PANEL-017); a refused answer's red
  band with Try again (NOTIFICATIONS E); a decision's Undo on the answered line
  (NOTIFICATIONS U); a call read on the phone folded on the Mac (DESK-034);
  the permission, question and failure cards of workers (DESK-025/026/030);
  Ready to accept, Accept, Reopen and Roll back (DESK-003/017/024); background
  agents' line (c6a7a583, ade59760); compaction at rest (da57e4e2); done-when
  drafting (DESK-008); the checker's chip, its wait and sent-back rounds
  (DESK-016/018/020); proven by hand (DESK-015); worktree place (DESK-024);
  Waiting on others (DESK-006); Updates' "needs you" line from elsewhere and
  answered elsewhere (NOTIFICATIONS X, PANEL-032); the answered line's words
  filling its box at 1280 and 900 (a8133180).
- Mac panel and chat: the panel's tabs and its ··· items (DESK-009/010); a
  session gone said in the panel (NAV-016); "/compact ran" and "You stopped it
  here" (DESK-035); compaction as one quiet line (d5a414c2); the working
  bubble matching the row (d52ed117); a session's call answered at its chat's
  foot (cf87e522); an answered recommended call in the chat (DESK-031);
  pictures pasted or dropped (c882336f, 66bf6d6f; a large file pasted is `chat-paste-large-file`); Steer and Stop (DESK-026);
  Stop it now (b4038f1d); the chat read failing and coming back (899ada7d).
- Mac pages and routes: Activity's lines whole and repeats as one (02a743e2);
  the framed pages not yet driven (a plan, Learn, Machines, Alerts,
  Decisions) with their way back; a project page's Moving, Objectives and Done
  (NAV-014, b9547c43); the idle project's page words (230dd88c); Talk's model
  switch, its wait words and Start it (DESK-021); every remote state (REMOTE.md:
  the machine tag, files both ways, Trace's files column, asleep and no answer,
  words waiting for a machine).
- Working, Mac and phone (2026-12-17): every row opening its panel on the
  tab chosen last, a plan's row as a session's (DESK-043; `sidetest --screen
  desk` desk_tab_*); one session, one row, a second plan as a line inside its
  session's row, opening that plan (DESK-044; `sidetest --screen desk`
  desk_driven_*, `desk-web-check` driven_plan_*). Proven on the demo board,
  not yet a flow at his scale.
- Mac keys: Shift+Cmd+E, Shift+Cmd+N, Cmd+T and Cmd+1..9 inside the Desk
  (NAV-015/016); Esc in Trace going to the terminal; Cmd+X, Cmd+Z, Shift+Cmd+Z
  in a Desk box (A11Y-011).
- Phone: the Desk's bar and the project strip (PHONE-022); "Nothing waits for
  you" (e6696199); the band dropping whole parts at 412 (0e709f6d); a card's
  words opening its chat (8a87d507); the plan usage line and sheet (DESK-032);
  Updates' "needs you" line (e6696199); no toast, the red nudge and band; the
  working bubble (d52ed117); background agents (13280146); calls in the chat
  (c28f7614); the chat read coming back (9a24c620); the photo button; Talk
  (DESK-023); the project page (NAV-014); Trace and the live screen (DESK-012/013);
  a call alone from an alert (DESK-011); no focus ring left by a tap; model
  labels; coming back from the background (b80b6649); remote states; empty
  sections; worker cards.
