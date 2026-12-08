# The phone apps

The contract between the hub, the phone apps (Android and iOS) and
the phone board they show. Decided once, before the code: what is written
here changes only with a new version number in the place that carries it
(the pairing link's `v`, the push message's `v`, the bridge's `v`, the
hub's `api`), and an old phone keeps working against a new hub.

## 1. What a phone app is

A thin native shell around one WebView. Its home is **the hub's own
board** at phone width (`hub/public`, the approved phone designs: the
projects as chips with the selected one's detail under them
(PhoneProjects C), the Live screen (LiveScreen B), the message box with
New session (NewSession D), and the menu: a top bar and a bottom bar with
Desk, Projects, Ideas, Rules, Ship and Pages (PhoneMenu A, 2026-11-12; the
Desk first, its calls the badge: the phone1 picture A, 2026-11-28,
docs/FEATURES.md DESK-011)), loaded
from the hub over the pinned connection at the app's own origin. The same
board serves a phone's browser. The app adds `apps/phone/src/board.ts`
first in that page (the app's layer: the board's requests through the
shell, a fingerprint before Run, the reach bar, Back, the connection for
the top bar's chip, the launch's landing spot, This phone in the menu) and its own screens, `apps/phone/` (a checkpoint full screen for a
secret, a pick or a drive, a photo or voice note for it, the app's
settings). The shell adds only what a page cannot do:

- notifications with action buttons and a reply line, so Needs you, an
  `ask --wait` or a checkpoint is answered from the shade;
- pairing with the computer: the QR code, the pinned key, the device token;
- a fingerprint (BiometricPrompt, Face ID on iOS) before every Run from the
  phone;
- a camera photo and a voice note dropped into a session;
- the phone's own file picker for the board's Attach (Android's document
  picker; iOS's menu of Photo Library, Take Photo or Video and Choose Files), which
  needs no permission: the files go to the project's `.inbox` on the Mac
  as the Mac's Attach puts them (`POST /api/inbox/<project>`, 64 MB a file);
- the connection to the hub in the background, and push;
- the private keyboard for a secret.

**Every byte to the hub goes through the shell.** The page never opens a
network connection of its own: it asks the shell (section 7), and the
shell makes the request over TLS with the pinned key and the device token.
So the pin is enforced in one place, the token never enters the page, and
a valid certificate from any authority is refused if its key is not the
pinned one. The app's own screens are served from the app
(`https://appassets.androidplatform.net/phone/` on Android,
`ravenry-app://phone/` on iOS); the board is the rest of that origin: the
shell fetches the hub's `/` (with `board.js` put first in its head), its
files and its pictures over the pinned connection, for the page itself
only (its own Referer and Origin; a frame of another origin is refused),
and the board's `fetch('/api/...')` and `EventSource('/api/events')` go
through the bridge (`http`, `hub.events`). A picture or file of the hub
for the app's own screens is `hub/<path>` relative to their page, fetched
the same way.

**The phone never resizes a pane.** The Mac keeps its own size: the board
shows a session's screen as text (the Live screen, from `GET /api/live`),
laid out at the phone's width, a line the pane's width wrapped joined
again (`pane.capture`'s `wrapped`), scrolled by touch; the key bar (Esc,
Tab, the arrows, Enter, Ctrl-C) over the message box in full screen
presses keys in a Ravenry pane (`POST /api/keys`). The hub turns a
`pane.resize` that comes from a phone on `/api/term` (an older app's
terminal) into a `pane.capture`, so the pane keeps its size; and the Mac
app asks for its own size back when it sees a pane drawn at a size it did
not ask for (one an older phone app left small).

**The person's messages stay in the feed** (2026-11-14). The Live screen
is the pane's screen, and a terminal can lose rows: in a person's pane a
message sent from the phone, and the done line above it, were drawn
over, so the feed went from the reply before it to the tools after it.
For a Claude Code session the hub lines the trimmed screen up with the
transcript (`server/codespans.mjs`, keepPersonTurns) and puts such a
message back where the transcript has it, a typed turn or one sent while
Claude worked alike; every board reads it (`GET /api/live`).

**When the Mac does not answer**, the app says why in plain words, never
a host name or an address: "Tailscale is off on this phone. Turn it on,
then try again." (with Open Tailscale) when only the tailnet could answer
and no VPN is up or a tailnet name did not resolve; "This phone doesn't
have Tailscale. Install it and sign in, then try again." (Get Tailscale,
its store page) when it is not installed; else that the Mac did not
answer. On the pairing screen, in the board's bar at the top (with Try
again) and in the connection notification. On an iPhone, when iOS keeps
the app off the local network (Settings, Privacy, Local Network): "Local
Network is off for Ravenry, so it can't reach your Mac on this Wi-Fi. Turn
it on in Settings, then try again." with Open Settings. iOS does not say
whether Tailscale is installed: the iPhone says Tailscale is off, and Open
Tailscale goes to its App Store page when it is not there. Tailnet addresses are not
tried while no VPN is up, so the words come at once.

### The way back

Every screen has a way back on the screen and Android's Back goes one
level up (2026-11-12, the phonenotes2 walk):

- a full screen has its back arrow at the top left with its title (a page,
  Objectives, Search, Sessions, an open idea, a plan, New plan, Settings,
  and at phone width New project and Write the brief, which are full
  screens there); a sheet has Done or a close x and closes on a swipe down
  from its handle;
- Settings is the menu's (top bar, then Settings), a full screen with the
  bottom bar kept; it is not in Pages;
- Back closes the layer on top, whichever it is (any dialog or menu, a
  future one too: it presses that layer's own close control), else takes a
  screen back to its destination (a page to Pages, Sessions or Search to
  where it was opened, an open idea to Ideas, Suggested to Your rules), else
  a destination to Projects; at home it leaves the app, which stays as it
  was in the background (no launch when it comes back). The board's
  `window.ravenryBack` (`hub/public/app.js` phoneBack) does it; the app calls
  it from Android's Back (`board.ts`). A dialog with no close control is a
  bug: Back hides it (never leaves the app behind it) and
  `hub/tools/phone-back-test.mjs` fails on it. On the pairing screen Back
  goes one step up (the code typed or the Pair question to the camera) and
  leaves from the camera.

### The Desk's call cards

Each of Your calls is one card (the cards picture I with the reply box D,
picked 2026-11-29 after "Maybe we can use the occasion to improve its
design, its a bit too simple now"; `hub/public/desk-view.js` callCard,
`app.css` under `.dk-card`). Ready to accept cards, Trace and the Live
screen are not these cards and stay as they were.

- **The band it leads with** (`.i-lead`): the kind of call in orange with
  its mark (Question, Pick a picture, May it run this?, Plan gate, Choice
  in its tab, Your draft, Back to you, Needs you for any other checkpoint);
  its piece of work's progress, "Step 3 of 4 · 1 of 2 proven", or "No
  piece of work" for a session or program with none; how long it has
  waited, "new" (orange) under a minute, else "waiting 54 min" (white);
  under them, when its plan has steps, a bar of one segment a step, green
  done, orange the current one. The kind and the wait stay whole; on a
  narrow phone the progress gives way, ending in an ellipsis (`.i-pg`, its
  own class: the plan graph's `.pg` once centred it and cut it at both
  ends at 412 px).
- **Then** the project, the bold headline, its title grey under it, and
  the question at 20 px. Newest first, as before. A tap on the card's
  text (the band too) opens its chat, as before (`CHAT_TEXT`).
- **The answers are rows**, 58 px high: a key tile (A, B, C...), the
  answer's words, a chevron. A pick's rows have the picture beside the
  letter, its name and what it does: a tap on the picture opens it large
  first (the board's viewer at that picture, or the app's compare screen),
  never a pick; a tap on the row picks. There is no "See them whole" link
  (the person's note on the Mac's picture B, 2026-11-29: "clicking a
  picture should show a large version first, its too small to choose in
  one click"); every picture of every pick opens large.
  Approve and Send are blue rows with a mark in their tile, Deny and Clear
  quiet rows. A plan gate's choices are rows like the others (none blue).
  A command sits in its dark box with where it runs over it. The draft is
  in a frame of its own; back to you, the last reply behind an orange bar.
- **The reply box (D)**: a field that grows from one line to four, then
  scrolls inside; a faint arrow that turns into the blue Send once there
  are words; the well a touch lighter while it is typed in; no ring, no
  outline. Enter sends (`enterkeyhint="send"`). It takes no new line, on
  the phone or anywhere: Enter always sends, a keyboard that inserts a
  line break instead sends too, and words pasted on several lines become
  one line, so what reaches a session's prompt is one line as before.
- **Typing goes on through the board's refreshes.** While a card's field
  has the focus the Desk holds its draws (the same field keeps the words,
  the focus and the caret); once it lets go the Desk draws what came, and
  the field is drawn with its words, its blue arrow and its height from
  the start (`dk.drafts`, app.js deskGrow).

`apps/phone/tools/desk-web-check.mjs` checks the band's words and bar,
nothing in the band cut at 412 and 360 wide (band_not_clipped_at_412,
band_not_clipped_at_360), the keyed rows answering, the pick's rows (each
picture opens large at itself and does not pick, the row picks:
every_pick_picture_opens_large, pick_picture_tap_does_not_pick,
app_pick_opens_compare for every picture), no "See them whole"
(no_see_them_whole), the field growing and its arrow waking, no outline,
words on one line, and typing kept across board refreshes.

### A notification opens its call alone

A tap on a call's notification (its body, or **Open**, or a pick's
**Compare**) shows that call alone on the Desk, full width, answered in
place (the notification picture A, picked 2026-11-29 after "On phone
opening the notification opens the desk instead of showing the full card
directly"; `hub/public/desk-view.js` oneWalk, oneStep, oneHtml; `app.js`
renderDesk). The landing is still `#/desk/<key>`
(`apps/phone/src/landing.ts`; `focusKey` finds the call a session's or a
project's key stands for), so the app needs no new build; a secret still
opens the app's own screen.

- **The bar**: "< Desk" (blue) back to the Desk, "1 of 9 calls" and a
  round arrow to the next call. The count is the board's real count (the
  bottom bar's badge); the walk is the Desk's calls in its order (newest
  first) from the call landed on, round to the ones before it, so the call
  a notification opened is always 1. With one call: "The only call", no
  arrow. At the board's wide width (a phone unfolded) the same bar heads
  the page.
- **The card** is the Desk's (design I, the reply box D), every control
  doing what it does there; a tap on its text opens its chat, and Back
  from that chat comes back to the call alone. Under it: "Answer it and
  the next call opens here."
- **Answered**, what was sent is said in a toast and the next call of the
  walk opens in its place (the count one less); after the last, "Nothing
  else needs you" with **Back to the Desk**. A call that comes meanwhile
  joins the end of the walk.
- **A call answered already** (its notification's close missed, or
  answered on the Mac while it was shown): "Already answered" over the
  next call, else over "Nothing else needs you".
- "< Desk", Android's Back and the Desk tab in the bottom bar all open the
  Desk at its top.

`apps/phone/tools/desk-web-check.mjs` checks it for an ask, a pick, an
approve, a plan gate, a session's question, a dialog and a check by hand
(alert_*_shows_its_call_alone), the next arrow (next_arrow_walks_the_calls_in_order),
answering (answering_opens_the_next_call, last_shows_nothing_else_needs_you),
"Already answered" (answered_key_says_already_answered,
alert_for_an_answered_call_says_so), the ways back, nothing cut at 412,
360 and 750, and its end --dk-end over the bottom bar (one_end_gap_32).

### Trace on the phone

What a session did, read only (the trace picture A, picked 2026-11-28,
after "the Trace is a bit confusing because its still a whole UI with all
functionalities"; docs/FEATURES.md DESK-012). It opens from the Trace link
of a Ready to accept card on the Desk and from the Trace link in the bar of
a session's chat (`#/desk/trace/<project>%2F<tab>`), inside the Desk: the
bottom bar keeps the Desk lit.

- The bar: the back arrow to the Desk, the project bold with the piece of
  work's title (else the session's topic) grey under it, Chat on the right.
  Under it a line that stays at the top: TRACE, the session's state (Idle
  since 20:27, Working, Needs you), its model and its context (61k of 1M),
  from the board's state.
- The page: what the person asked (the plan's Goal at its Started time,
  else the session's first message: "You, started it"), then the plan's
  steps in order (Do, Done when, Gate, Branch) with their mark, "N calls,
  done HH:MM" and the step's result (its last Proof line without the
  picture it names, a gate's answer, a branch's arm taken), and under each
  step the calls its session made while that step was open, one line each:
  a read with its lines, a search with its files, an edit with its lines
  added and taken out and its one-line why (the session's note just before
  it), a new file with its length, a run with its result (tests passed or
  failed, else its own last line cut at its first clause; red when it
  failed), a commit with its hash and message, a picture it looked at shown
  inline, an agent it started. A tap on a line opens its output in place
  (when it ran and how long it took; a long output as its first 4 and last
  5 lines, Whole output for the rest, up to 128 KB); a second tap folds it.
  Then its last reply, where it is now (Idle since 20:27. Nothing is
  running; Working now: its Now line) and two links: Live screen (the
  session's screen alone, below) and Say something in its chat.
- No typing, no keys, no tabs, no composer, no project chips, no hand-off.
- A session with no plan (no piece of work): its calls in time order under
  one heading, What it did, the same lines.
- The rule for where a call goes: under the step that was open when it was
  made, that is the first step in the plan's order not yet ended at the
  call. A ticked step ends at the call that wrote its last Proof line into
  the brief (a branch: the call that marked its arm taken), found in the
  transcript by the line's own words, at its exact place among the calls;
  the runs right after that call stay with the step up to and including the
  first commit, or the picture its Proof names, so the commit a session
  makes just after writing its Proof (Proof at 21:31:58, commit at
  21:32:03) and the evidence it cites stay with it whatever the clock says.
  When that call is not among the calls (the step was ticked by an earlier
  session, or its page is not loaded yet), the step ends at the later of
  the end of its Proof's minute and the commit and the picture its Proof
  names (the first of each, up to 10 minutes after that minute). A gate
  ends at the end of its Answer's minute; a step ticked or skipped with no
  time ends where the step before it did. A call before the plan's Started
  minute goes under Before the plan; a call with no time stays with the
  call before it. The steps and their times are the brief's plan as it is
  now (the gates as the person passed them); the calls are the session's
  transcript (`public/desk-view.js` traceGroups; `server/trace.mjs` marksOf
  reads the Proof lines and arms an edit wrote).
- Back (the arrow, Android's Back, the Desk in the bottom bar, the
  browser's Back to `#/desk`) returns to the Desk where it was, at the card
  the Trace was opened from.
- The data: `GET /api/desk/trace?key=<project>/<tab>&before=<cursor>`
  (`hub/server/trace.mjs`, `index.mjs` deskTrace), the person's only like
  `/api/desk/chat`, with `/api/desk/trace/output` (a call's output whole)
  and `/api/desk/trace/image` (a picture it looked at). The transcript is
  read backwards in pages of the newest 300 calls (Earlier calls loads the
  page before), never whole, its events kept per file and a grown file read
  from where it stopped; a tool result is kept as its summary and preview,
  never its whole text. Measured on this Mac (2026-11-28): an 80 MB
  transcript of 9477 calls, its newest page in 13 ms cold and under 1 ms
  cached (94 KB of JSON), all 32 pages in 294 ms (`hub/tools/trace-test.mjs`);
  on the phone board a 31.7 MB transcript of 4000 calls, from the link to
  300 calls drawn at 412 wide in 34 ms, the route again in 5 ms, 137 KB
  (`apps/phone/tools/desk-web-check.mjs`). While the page is open the
  newest page is read again every 4 s while the session works, every 15 s
  at rest.
- A session on another machine, or not a Claude Code session: the steps
  still show, with a line saying its calls are read from a Claude Code
  transcript on this Mac, and Live screen.

### Live screen on the phone

The session's screen alone, read only (the trace picture B, built
2026-11-28 after "Live screen has the same issue, its still the full
previous app"; docs/FEATURES.md DESK-013). It opens inside the Desk
(`#/desk/live/<project>%2F<tab>`, the bottom bar keeps the Desk lit) from
the Live screen link at the foot of a session's Trace, and from the Desk's
Moving line of a piece of work and its Waiting on others line (each opens
its session's screen; one with no session on the board still opens its
project).

- The bar: the back arrow, the project bold with the piece of work's title
  (else the session's topic) grey under it, Chat on the right; under it a
  line that stays at the top: LIVE SCREEN, the session's state, its model
  and its context, as the Trace's.
- The page: the session's screen as the board reads it (its last 200
  lines; a Ravenry pane's lines joined where the pane's width cut them),
  each line whole and wrapped to the phone's width, never a wide terminal
  scrolled sideways. The colours that are cheap to tell stay: what the
  person said on a grey ground, a call's line bold, its output grey with a
  diff's added lines green and removed lines red, a rule a thin line, a web
  address a link. It opens at now (its newest line just above the foot)
  and follows the screen while it is at the foot; scrolled up, the screen
  holds still and Back to now brings the newest read and the foot.
- The foot, just above the bottom bar: Keys (for a session in a Ravenry
  pane, the only panes the hub sends keys to) and "Read only. To say
  something, use its chat." Keys opens a sheet, Keys for the session: 1,
  2, 3, Enter, Esc, Up, Down, Ctrl C (red) and Close; each key goes to
  that session's tab as it is tapped (POST /api/keys, in the order
  tapped, tagged as the phone's in the pane's input log), "Sent 2" under
  them, and the screen is read again a moment after.
- No composer, no field, no tab strip, no project chips, no hand-off, no
  toolbar.
- Back (the arrow, Android's Back, the browser's Back) returns to the Trace
  it came from, where it was; opened from the Desk, to the Desk where it
  was. Android's Back closes the Keys sheet first. The Desk in the bottom
  bar goes to the Desk.
- The data: `GET /api/live?surface=<tab>&as=text[&v=<ver>]`, the read the
  session page's Live screen uses, as its lines (`text`) instead of the
  trimmed entries; "same" when the version is unchanged. While the page is
  open it is asked every 1.5 s, which keeps the board reading the tab at
  200 lines. Measured on the phone board (2026-11-28, headless Chromium at
  412 x 915): a pane with a 2242-line scrollback, from the tap on Live
  screen to its newest line drawn in 69 to 83 ms over three runs, 212
  lines on the page (`apps/phone/tools/desk-web-check.mjs`).
- The session's own page (Projects, a session) keeps its Live screen card,
  full screen, key bar and composer as before.

### Proofs on the phone

The proofs of a piece of work's done-when checks (docs/CHECKER.md, phase 2
steps 1 and 2; the checker picture C, picked 2026-11-29; docs/FEATURES.md
DESK-014 and DESK-015). Evidence comes from a checker, never from the
worker; only the person accepts.

- On a Ready to accept card each check is a tile where its check list was:
  its kind (Picture, Driven flow, Test, Number, By hand, or Not checked
  while no record exists), a mark, and what it showed: the checker's
  pictures small, the failed tests before and after ("3 -> 0"), the number
  ("9.4 s") with its limit under it, the flow's step that failed, by hand
  "needs you", "by you" or "not right"; its ring green (proven), red
  (failed), orange (waits on you), grey (unproven, an older commit, none).
  Three fit across at 412; more scroll sideways inside the card. Under them
  "By the checker on <commit> at hh:mm" once a checker wrote a record.
- A tap opens the proof full screen inside the Desk
  (`#/desk/proof/<work>/<n>`, its place in the bottom bar lit): the bar
  (back, the project, "Proof n of m", Trace), its state, kind and time, the
  check in large, the checker's pictures large (a tap opens one whole), its
  reading, tests before and after, the number against its limit, the flow's
  steps, the command, exit, time and commit, Whole output in place, what
  the checker said, the person's own word with their photo, and what the
  worker says, quieter. Its foot: dots to the other proofs (a swipe sideways
  too), a note or Add a photo, Not right and Proven by me, and Accept the
  work when the work can be accepted. Back returns to the Desk where it was.
- A check the checker says only the person can prove is a call under Your
  calls: the project, "Prove it by hand: <what to do>", a note, Add a photo,
  Not right and Proven by me. Not right needs a note or a photo. Answered,
  the card goes to one line.
- A photo is the phone's camera or its pictures, saved first through the
  composer's existing route (POST /api/inbox/<project>, the project's
  `.inbox`), then sent with the person's word; the hub copies it in only
  from that folder. The answers go to POST /api/works/prove (person-only: a
  paired phone is the person; a program in a pane gets 403). The pictures
  and the output are read from GET /api/works/proof/picture and
  /api/works/proof/output, the person's only.
- With the Checker setting off (the default), nothing gates on proofs:
  Accept follows the worker's lines as before, and nothing below shows.
- Code: `hub/public/proof-view.js` (the tiles, the call, the page),
  `proofs.css`, `app.js` (openDeskProof, deskProve, the photo's upload).

### The checker on the phone

The checker running (docs/CHECKER.md, phase 2 steps 3 and 4; the checker
picture C; docs/FEATURES.md DESK-016 and DESK-017).

- Settings (the menu's Settings) has a Checker section: its switch, off
  by default ("Off: nothing starts a model run..."), and its model (Sonnet,
  Opus, Haiku); on, the line says the model and the budget. POST
  /api/settings/checker, the person's (a paired phone is the person). A
  project's own model is set from the Mac Desk's head.
- On, the count chips add "N checking" (blue) after "N to accept" once one
  is being checked, and a
  Being checked section follows Ready to accept: a card per piece of work
  whose checker runs or waits, its project and title, "N of M proven", its
  tiles ("taking it" in blue with a turning ring for a check it has not
  said yet, else what it said), and its line: "Sonnet, 7 min, 38k tokens",
  "cap 30 min, 200k", Stop, and the budget bar (the larger of the time and
  the tokens spent); a run that waits says "Waits for the checker, 1
  ahead". A tile opens its proof full screen as above, "taking it" in its
  chip.
- Under each piece of work in Working, Check now (POST /api/works/check);
  in a proof opened full screen, Check again for that check alone.
- A check its checker could not prove (its budget ran out, it was
  stopped, it said unproven) is a call under Your calls, its band "Not
  proven", the check, and "The checker could not prove it: <why>", with
  Proven by me and Not right. A piece of work that needs the person only
  for such a check stays listed in Working too, as on the Mac.
- With it on, Ready to accept needs the checker's records (or the
  person's word by hand); the worker's lines stay as what the worker says.
- Code: `hub/public/proof-view.js` (checkingCard, checkerLineHtml, the
  checking tile), `desk-view.js` (deskModel's checking, the chip, the
  section, Check now), `app.js` (deskCheck, ckHtml, ckPaint, ckChange),
  `proofs.css`.

### Back to the worker on the phone

A failed check goes back to the worker that did it (docs/CHECKER.md,
phase 2 step 5; the checker picture C; docs/FEATURES.md DESK-018).

- With the checker on, the count chips add "N back" (orange) when a piece
  of work is sent back, and a Sent back section follows Being checked: one
  line per piece of work, its project, its title and "1 failed · back to
  its worker at 13:52, round 1 of 2" ("round 3, sent by you" for a round
  the person sent; "not typed into its worker yet: <why>" while its prompt
  holds a draft or it has no live session). A tap opens its failed proof
  full screen.
- The failed proof full screen carries the round's box: "Sent back to its
  worker at 14:06, round 1 of 2", "It got this proof. The checker runs
  every check again when it says done.", the person's notes, then Add a
  note for it (the page's note field, typed into the worker), Drop this
  check, Not a real failure. POST /api/works/back, the person's.
- After the second round a new failure is not typed: it is a call under
  Your calls, its band "Failed", "Failed after 2 rounds: <check>", what the
  checker saw, Send back again (blue), Drop this check, Not a real failure,
  and a note box (Enter sends it back with the note); answered, one line
  says what was sent. Never an Accept there: only proven work is accepted.
- A dropped check is a grey tile, "dropped", and its page offers Bring it
  back. Not a real failure shows on the tile as "not a failure" with the
  person's note, and on the page as "You said not a real failure at hh:mm".
- With the checker off, a check the person said is not right stays
  recorded and shown; its page offers Send it back.
- Code: `hub/public/proof-view.js` (backWords, backLineHtml, backCalls,
  backBoxHtml, the dropped tile), `desk-view.js` (deskModel's back and its
  calls, the chip, the section, the call card), `app.js` (deskBack),
  `proofs.css`.

### Talk on the phone

Talk with the lead from the phone (docs/TALK.md; the person's pick, phone
picture C of the talk1 round, 2026-11-29: "Talk on the phone is picture C:
reached from a Talk row at the top of the Desk (not a new tab); it opens on
Came out of this with a Talk tab beside it (tap or swipe), each item jumps
to its reply, marked with what came out of it"; docs/FEATURES.md DESK-023).
The same hub routes as the Mac's Talk page; every action is answered on the
phone, never "open it on the Mac".

- **The Talk row** sits under the Desk's count chips, over Your calls:
  Talk, the lead's model with its colour, then the last reply ("Fable 5.2:
  The second Accept...", cut with an ellipsis), "<model> is answering"
  while it answers, or "Talk something through. What comes out is kept."
  with no talk open; then "3 came out" (a dot per kind) and "1 still open"
  (orange). A tap opens `#/desk/talk`, inside the Desk: the bottom bar keeps
  the Desk lit, as for Trace. The picture's blue ring around the row was
  its pointer at the new row, not part of it: the row has none.
- **The bar**: back to the Desk, "Talk" with "Not tied to any work yet" (or
  "Made a piece of work", or "No talk open") under it, and End talk while a
  talk is open. End talk asks once in a sheet ("End this talk? The thread is
  forgotten. What came out of it stays.", End talk in red, Keep talking),
  then POST /api/talk/end; the page shows Came out of this with the talk
  among the past ones.
- **The two tabs** under the bar stay at the top: Came out of this (its
  count of the items not struck, orange) and Talk. A tap, or a swipe across
  the page (left to the talk, right back), switches. The page opens on Came
  out of this; only when there is nothing at all (no talk open and no past
  talk) does it open on the talk, where the box is.
- **Came out of this**: "Kept when the thread is forgotten. Edit or strike
  anything. Each item opens the reply it came from." Then a card per kind
  with its count: Decided (Save as a decision, then "Saved as a decision"),
  Became work (the project with its ring, the title, "Not started yet" and
  the dashed "no done-when yet", Start it in blue; once started its worker's
  model "building · 6 min", else the work's own line), Still open (its card
  orange, Keep talking about it). Each item ends with "<model>'s reply at
  14:33 >" (blue, the model's dot) and a ⋯ that shows Edit and Strike (Bring
  it back when struck) under it, in place, no sheet. Edit turns the words
  into a field (Enter or Save keeps them, Cancel). Struck words are grey and
  crossed out, their own answer gone. Then Who is on what (the lead, the
  pieces of work moving with their models, the checker while it runs).
  With no talk open: the past talks' outcomes by day, each item with its
  kind and the same answers, "from <model> at 14:33" in place of the link
  (its thread is gone). The list ends --dk-end over the bottom bar.
- **An item's link** opens the talk at its reply, the reply just under the
  tabs and ringed in blue, marked under its bubble with what came out of
  it: Decided (green), "Became work: ravenry" (blue), Still open (orange).
  Newest (bottom right, over the box) goes to the end while the end is out
  of sight.
- **The talk**: the person's words on the right in their orange, "You
  14:35" over them; each reply on the left under its model's dot, name,
  "read the whole talk first" after a switch, and time, in its model's
  colours (13% of it in the bubble, a 42% ring: Opus #0A84FF, Fable #9D8CFF,
  Sonnet #40C8E0; deeper in light); "Thinking" while it comes; a stopped or
  failed reply says why under it; the switch divider "You switched to Fable
  5.2 · 14:41". The newest message sits --dk-end over the model row, as a
  chat's over its box.
- **The box**: "Fable 5.2 answers next ⌄" (a sheet: each assistant, one
  not on this Mac said so, and its models, the next one ticked; a pick is
  POST /api/talk/model) and "switch any time"; under it the mic and "Say
  anything" with the arrow (Enter sends, POST /api/talk/say; a talk opens
  when none is). While a reply comes the chip says "<model> is answering"
  and the arrow is Stop (POST /api/talk/stop). The words typed stay through
  the board's draws. Keep talking about it puts the item's words in the
  box, on the talk, the keyboard up. The mic is the browser's dictation
  where it has one; a phone's WebView has none, so the mic puts the cursor
  in the box and says "Use the mic on your keyboard to say it." Pictures
  are the Mac's alone for now (the hub takes a picture by its path on the
  Mac).
- Back (the arrow, Android's Back, the Desk tab, the browser's Back to
  `#/desk`) returns to the Desk where it was; a sheet open closes first.
- Code: `hub/public/talk-view.js` (talkRowHtml, talkSegHtml, talkOutHtml,
  itemHtml, whoHtml, talkThreadHtml, talkFootHtml, modelSheetHtml,
  endSheetHtml), `talk.css`, `desk-view.js` (deskHtml's talkRow), `app.js`
  (openDeskTalk, renderDeskTalk, talkJump, talkAct, the swipe, the
  `#/desk/talk` route); the words: `shared/strings/en.json` talk.* and
  ptalk.*. No change to the hub or the native shells.

`apps/phone/tools/desk-talk-check.mjs` (on its own, or at the end of
desk-web-check.mjs) drives it at 412 and 360, dark, the lead the Mac's
scripted stand-in: the row under the chips, opened on Came out of this, a
tap and a swipe each way, an item's link landing on its reply ringed, say,
the model's sheet, Stop, Keep talking, Save as a decision, Edit, Strike,
Bring it back, Start it and End talk each posting their route, nothing cut,
and each tab's end --dk-end over its box or the bottom bar.

### The connection

The phone's top bar carries a chip saying whether the phone reaches the
Mac and how: Wi-Fi (green), Tailscale (blue), Reconnecting (orange, its
dot pulsing) or Offline (red). "Wi-Fi", never "Home Wi-Fi": the phone may be
on any Wi-Fi the Mac is on. The home's bar is B (picked 2026-11-12): the
word Ravenry at 18 px beside a 24 px mark, the chip 28 px tall at 12 px,
Search and More at their 40 dp, so the word stays beside the chip at 360,
393 and 412 px in every state; narrower, it gives way to the mark alone
(`phone-bar-test.mjs`). A tap opens its details sheet: which Mac, how
("Wi-Fi, straight to the Mac"; "Tailscale, through Ravenry's own device on
your tailnet" or "through the Mac's Tailscale app"; this computer), since
when, how fast it answers, and Open
Tailscale and Reconnect. Offline, the reason words stay under the top bar
(the reach bar, with Open Tailscale and Try again).

**Back by itself** (2026-11-14). Everything that says the Mac cannot be
reached goes as soon as the Mac answers again, by any path, with nothing
touched: any answer of the hub (a request of the board, the connection's
check, the live stream, a socket) clears the reach bar (an empty `reach`
event) and, when the watch did not think it up, makes it check at once, so
the chip turns back within that check; a `conn` up or a `link` up clears the
bar too; a request that gives up after the hub has answered since it was
asked does not bring the bar back; the app's own page for a board that did
not load (`body[data-unreached]`) loads the board when the Mac answers; the
connection notification's stream tries again at once on a network change or
when the app hears the Mac, instead of at the end of its wait (up to 15 s).
Up to ffac4ca the bar went only on the live stream's "link up": a request
that gave up while the stream stayed open (a short loss, under its 45 s)
left "Your Mac didn't answer" over a board that was back, the chip saying
Wi-Fi (emulator, the test hub frozen 30 s: still there 45 s after it
answered again).

**A reload sends little** (2026-11-13). The hub sends the board's own
files (`hub/public`) brotli or gzip, whichever the client takes, with an
ETag from their content and `Cache-Control: no-cache` (`server/static.mjs`):
a reload asks again for each and gets a 304 with no body while the file is
the same, and a file an update changed comes at once with its new ETag, so
the board never runs stale code. A brief's or a plan's pictures carry an
ETag from their size and time; JSON answers over 8 KB go gzipped; a phone's
live stream (`/api/events` on the phone port) goes gzipped as it goes, each
event flushed at once (the state's snapshot is the whole board, 100 KB and
more). The app keeps the answers that carry an ETag between reloads
(OkHttp's cache, 16 MB in its cache folder, `Hub.boardCache`), never the
API's. Measured on the emulator through a pass-through adding 150 ms a
round trip: a reload's bytes down went from 513 KB to 24 KB, the board drawn
1212 ms after the reload began to 954 ms (median of 5); app.js changed on
the test hub, the next reload ran the new code.

**The theme** is Auto until the person picks Light or Dark in the menu:
Auto follows the phone's dark or light as it switches (`board.ts` saves
Auto on the first load; the app up to 0.1.43 saved the phone's theme then
as if picked, and that goes back to Auto once).

In the app the shell watches (`MainActivity` ConnWatch): `GET
/api/phone/hello` every 30 s while up and every 3 s while not (5 s each at
most), the stream's own drops too; a failure makes it Reconnecting, three
in a row Offline (with the reason, `Reach.kt`), an answer Up again (the
stream reopened at once). It sends the page `conn` events (state, path,
since, round trip, reason) and answers `conn.now` and `conn.reconnect`. The
path is `Reach.via`: an address that is not a tailnet host is Wi-Fi;
`ravenry.<tailnet>.ts.net` and the 100.x address the pairing link lists
after it are Ravenry's own device; other tailnet addresses the Mac's
Tailscale app. A phone's browser reads its own address the same way (a
`.ts.net` name or 100.64.0.0/10 is Tailscale) and its live stream for
Reconnecting and Offline; the Mac's own board has no chip.

Wi-Fi first (`HubClient.order`): whenever a Wi-Fi address (any that is
not a tailnet host; "home" in the code) answers, the phone goes through it,
Tailscale only when none does, whichever answered last. A Wi-Fi address
gets 1.5 s to accept a connection (a local network answers in tens of ms);
one that did not answer is tried after Tailscale until it answers again or
the phone's network changes, so off that Wi-Fi it costs requests nothing
(measured: 2 ms a request after the first). The 30 s check tries the Wi-Fi
addresses first every time, so coming back to the Mac's Wi-Fi switches the
path and the chip to Wi-Fi within one check (sooner when the phone joins the Wi-Fi: the network
callback checks at once), leaving switches to Tailscale, and the stream
reopens on the new path (`HubOrderTest`; on the emulator both answering is
Wi-Fi, the Wi-Fi address dropped is Tailscale in 29 s, back is Wi-Fi in
29 s).

### Finding the Mac on the Wi-Fi

The Mac's Wi-Fi address can change under a paired phone (the router gives
it another, another network, a router restart; phonefind, 2026-11-18: the
phone kept 192.168.1.36, the Mac was 192.168.1.22, and with Tailscale off
the phone asked for Tailscale). So while phone access is on the hub says
itself on the Wi-Fi by Bonjour (`hub/server/nearby.mjs`, macOS's
`dns-sd -R`): `_ravenry._tcp` on the phone port, its TXT record `v=1` and
`id`, the first 12 bytes of the SHA-256 of the pin's bytes as base64url
(`Pins.hubId`, 16 characters). No name: the instance is "Ravenry " and the
id's first characters. Phone access off: no longer said.

When no saved Wi-Fi address answers, the app looks for it (`Nearby`:
Android's NsdManager, iOS's NWBrowser; at most 3 s, only on a Wi-Fi) before
Tailscale: the order is the saved Wi-Fi addresses, then the found ones,
then Tailscale. Only a service whose id is the paired Mac's is taken, only
its IPv4 address (the phone port takes no other), and the pinned key
decides whether it is that Mac (another key is refused as anywhere). The
address that answers is kept (`lastHost`), so the next start goes straight
there, and the chip says Wi-Fi. While nothing is found the look waits a
minute, doubling to 15; joining or leaving a network looks again at once.
iOS: `NSBonjourServices` names the service and `NSLocalNetworkUsageDescription`
says why. `HubOrderTest` and `ReachTests` hold the order, the id and a
found address with another key; `hub/tools/nearby-test.mjs` the hub's side.

When the Mac still does not answer, the page that says so (Android's launch
hold, the board's own page for a board that did not load) has Scan the code
again under Try again: the pairing screen, with Back to the board; the
pairing stays until a new one is made, and then the old token is let go on
the Mac (Revokes).

### The launch

On Android 13 and later a cold start plays the Mac's Ink (`ShaderInk.kt`,
`inkphone` 2026-11-14, approved on its recording): the
Mac app's shader (`apps/macos` Shaders.swift, inkBody) ported line for line
to AGSL and run as a `RenderEffect` over the app's content, so its input is
the board itself, live, loading under the ink. The same 3.4 s as the Mac's:
pale ink gathers into the raven, its eye opens with one ripple, the mark
flies to the top bar's mark (`ink.ready`) while the board washes in from
there, in the window's own colours, night and day (the eye's glow is light added
over what is under it in both, never a darker disc or ring). Android's splash is the window's colour only
(`values-v33`, `ink_none`), gone at the app's first frame, where the ink
starts from nothing. It never holds the board: the board loads under it from
the first frame, and any touch ends it at once (the board as it is, or the
hold below while the board is not there yet). When the board has not said
where its mark is by the time the raven has formed (2.15 s), the shader holds
there, its eye's glow running on, with "Reaching your Mac..." under it, and
flies on once the board is there. With the phone's animations off: the still
mark, then the board at once (no shader). A GPU too weak for it: the
shader's first frames are timed on the GPU (`FrameMetrics`; 3 left out, the
median of the next 5), and over 20 ms a frame it stops and today's version
below plays in its place (the vector Ink in the hold, then the hold and the
flight); the log says which ran (`launch path: shader` or `launch path:
today's (...)`), and at the end of every run the GPU's median and p90 over
all its frames (`shader ink: the run on the GPU: ...`). The shader computes,
per pixel, only what can show there (`inkcost` 2026-11-14): where the ink,
its halo and its glow cannot add 0.001 to a pixel (a quarter of an 8-bit
step), it skips the swirl's noise and the outline (bounds on how far the
swirl can carry a point and on the mark's box); the outline's 67 edges are
measured in chunks of 8, a chunk no nearer than the nearest edge found
skipped; the wash's noise only along its front, the board's taps only where
it shows. The same picture as the Mac's port (within one 8-bit step), at a
fraction of its cost. A hot or warm start has none of it (below).

On the iPhone (`apps/ios` InkLaunch.swift) a cold start plays the same
shader, the Mac's Shaders.swift compiled from its source as is, over a
picture of the board taken when the board says where its mark is
(`ink.ready`); until then the ink holds at 2.15 s with "Reaching your
Mac..." under it. Dark uses the board's window (#161618), not the Mac's
black; in light too the eye's glow is added as light, as the Android port
does. Any touch ends
it; Reduce Motion: none.

Android 8 to 12 keep the version before it. On a cold start the app draws
itself in ink (the approved Ink, variant A,
`phoneink` 2026-11-12): Android's splash plays an animated vector
(`res/drawable*/ink_splash.xml`, generated by `apps/android/tools/
ink-avd.mjs` from the mark's geometry, 288 dp with no icon background,
night and day) in which ink drops swirl in and merge into the raven and its
eye opens with one ripple, in 800 ms. Then the app holds that last frame
exactly where the splash drew it (`InkLaunch.kt`; the window's own
background is the still mark too, so no frame is ever empty) until the
board has drawn its top bar (`board.js` says where the bar's mark is,
`ink.ready`), and the mark flies on an arc to the bar's mark while the
board is revealed from there through a soft edge (a radial gradient: the
same on every Android version it plays on, rather than a circular reveal on
12). When the Mac takes longer: the same drawing,
"Reaching your Mac..." after 1.4 s, the eye breathing, then the same exit;
after 12 s the reason words and Try again (the board loads afresh once the
Mac answers). With the phone's animations off, the still mark and then the
board at once; Android 8 to 11 have no splash API, so the window shows the
still mark and the exit still plays. On Android 13 and later, any splash a warm
start shows is the window's colour, then the same still mark.

Coming back to the app is never an empty screen (phonefix3, on a folding
phone: "2/3 seconds of blank screen" on a reopen). A hot start (the activity
and its board still there) shows the board at once. What changes while the
app is open or in the background no longer rebuilds it: a fold or the cover
screen, a new size, density or colour mode, a keyboard, the font size, a
new network country (`configChanges` in the manifest; the WebView lays the
board out again in place). When the activity is rebuilt anyway (Android
closed it in the background, the page's renderer was killed, a light or
dark switch), the board reloads behind the still mark: centred where the
splash draws it, "Reaching your Mac..." after 1.4 s, and a 150 ms fade as
soon as the board's bar is laid out (the page's hello says `launch:
"warm"`, so it reports at once instead of when idle). Measured on the
emulator with 150 ms of network latency: Don't keep activities, 0.1.43 had
500 ms of empty window, now the mark for 350 ms and the board at 415 ms;
density and size changes keep the board (no reload).

Coming back to a board whose page is gone is never a black screen either
(2026-11-30, the Android app from the connection's notification: "Opening
the mobile app stays on a black screen for around 5 seconds before showing
the app"). The app's process lived, but Android had ended the WebView's
renderer in the background; the app heard of it only on the way back (its
process frozen meanwhile), and the WebView showed no page, with nothing over
it, until a new renderer had loaded the board. Now, on Android:

- Every way back (the launcher, the recents, a notification) holds the
  window's frames until the WebView has the board's frame to draw (its
  visual state, tens of ms when the board is there), so Android's own
  picture of the app stays on the screen meanwhile. Past 300 ms with no
  frame, the launch's hold (the still mark, "Reaching your Mac..." after
  1.4 s) until the board has drawn; 2 s more with nothing, the page is
  loaded again.
- A renderer that is gone (`onRenderProcessGone`) puts the hold over the
  window first, then rebuilds the activity, whose warm start holds the same
  still mark from its first frame. Heard in the background, it waits for the
  way back: an activity rebuilt in the background has no picture of itself
  for Android to show, so Android showed its splash (the window's colour
  alone) until the new one drew, 1.75 s of it on the emulator; kept, Android
  shows the app's last picture, then the hold.
- Any hold (the launch's, a warm start's, a way back's) goes only once the
  WebView has the board's frame to draw, not on the page's word alone (a new
  WebView composited its first frame 1.6 s after the page said its bar drew:
  that long of the window's colour after the hold had gone).

`phone-e2e.mjs --renderer-only` ends the app's renderer in the background
(the app running, and the app frozen as a phone's freezer holds it), dark
and light, brings the app back as the notification does and films it: no
blank window over 0.5 s, the hold, then the board. On 0.1.112 the frozen
case showed 733 ms of black and the running one 1.6 s of the light window.
`--first-frame-only` films every kind of start from the launcher's icon (a
first start after an install over the app, a force-stop, the process ended
in the background, a warm start), dark and light: the first frame with more
than the window's colour within 1 s of the tap.

The launch never stays on "Reaching your Mac..." (2026-11-30, the Android
app: "sometimes when opening it stays stuck on Reaching your mac. Killing
and reopening loads properly"). Only the home bars (Projects, the Desk) have
a mark to fly to; a board that comes back on another screen (Pages, a page,
Search, a session's Trace or Live, Talk, a proof, a call alone: a light or
dark switch rebuilt the activity there, or Android ended the process there
in the background and the page came back with the activity) never said
`ink.ready`, so the hold stayed, said "Your Mac didn't answer" at 12 s over
a board that answered, and Try again went back to "Reaching your Mac..." for
good; killing the app starts on the home, which is why that seemed to fix
it. Now a bar with no mark says it has drawn all the same (`ink.ready` with
`mark: false`): the hold fades, the shader ends on the board as it is, and
on the iPhone the ink ends. On Android the hold also watches itself: 12 s
after it last began to say "Reaching your Mac..." (the launch, Try again, the
Mac answering again) with no word from the board, it ends on the board as
it is when the Mac answers, or says why with Try again when it does not.
The app's own page for a board that did not load (`body[data-unreached]`)
loads the board on its first look too when the Mac already answers (at most
once in 10 s). `apps/phone/tools/phone-e2e.mjs --stuck-only` (also part of
`--launch-only` and the full run) drives both ways in and the kill that
"fixed" it.

### The demo

For a phone with no Mac yet, a store's reviewer first (2026-11-18: Apple's
guideline 2.1 wants the app's full features without the Mac it pairs
with). The pairing screen says "No Mac yet? Try the demo" at its foot,
centred above "No account. Your sessions stay on your machines." (C),
only while no Mac is paired: paired, the line is gone and the shells never
open the demo (Android ignores its intent, iOS its call).

- **What it shows.** The board itself (`hub/public`, which the app carries:
  `apps/phone/build.mjs` copies it into `board/` at each build from the same
  files the hub serves, never a copy kept by hand, so the demo's board is
  the board of the hub of the same release) on a recording of a sample
  board (`apps/phone/src/demo/sample.json` and its pictures, made by
  `apps/phone/tools/demo-sample.mjs` from `tools/demo.mjs --sample`: Sample
  Mac and devbox, notes-app, recipe-box, paper-boat, garden-planner,
  weather-widget and three idle projects). Sessions at work with their live
  screens, a pick (paper-boat) and a command (recipe-box) waiting, a
  question (notes-app) that arrives 6 s in; each bottom bar item with what
  is behind it; This phone's settings say it is a sample Mac, with Leave
  the demo.
- **The bar** (A): fixed on top of every screen, the board's and the app's
  own (a pick, the settings): "Demo. Sample projects, nothing leaves this
  phone." ("this iPad" on an iPad) with Pair your Mac. The Mac's own controls are left off (Open in
  Ravenry, the connection chip) and every session takes a message, kept on
  the phone. The words are `demo.*` in `shared/strings/en.json`.
- **Answers** are taken as the hub takes them (`apps/phone/src/demo.ts`):
  the card closes, the session's live screen goes on as the recording
  shows (the command runs, then is done), the board's toast says what was
  sent. What needs a Mac says "The demo can't do that. Pair your Mac to do
  it for real."
- **Nothing is sent.** The page answers the board's requests itself (the
  shell's `hub.call`, `http`, `hub.events` and `conn.now` never reach the
  native shell in the demo); the shells serve only the app's own files for
  it (Android `Demo.kt`, iOS `SchemeHandler.demoResource`) with a policy of
  its own files only, refuse every op that would reach a hub, and start no
  connection watch, push or held connection. What the board keeps (its
  theme, its last project) lives in the visit's sessionStorage, cleared
  when the demo is left; the iOS web view's store is in memory only.
- **The alert.** When the question arrives, once a visit, the phone posts it
  itself, only when the phone shows Ravenry's alerts (the demo never asks
  for them): "Demo: notes-app needs you", "Ship the beta to the testers?
  Sample question. Your answer stays on this phone." ("this iPad" on an iPad), with Ship it, Not yet
  and Open. Its buttons answer the demo's card; answered on the board, it
  leaves the shade.
- **Leaving.** Pair your Mac, Back at the board's home (Android) and Leave
  the demo go to the pairing screen; nothing of the visit stays.
- **Checks.** `apps/phone/tools/demo-check.mjs` (headless Chromium),
  `apps/phone/tools/demo-android.mjs` (a headless emulator in airplane
  mode, the app's sockets counted), `apps/ios/tools/ios-e2e.mjs --only
  test0_TheDemoBeforeAnyPairing,test0b_APairedPhoneHasNoDemo`. Record the
  sample again when the board's API changes: the checks fail on a request
  the recording does not answer.

## 2. Reaching the hub

**Phone access** is a switch on the computer, off until the person turns
it on (pairing turns it on). While it is on, the hub listens with TLS on
the **phone port** (`RAVENRY_PHONE_PORT`, default the board's port plus
one: 4601) and takes connections that arrive on:

- a private LAN address of this machine (10/8, 172.16/12, 192.168/16): the
  Wi-Fi the Mac is on;
- a Tailscale address (100.64.0.0/10, fd7a:115c:a1e0::/48): off that Wi-Fi,
  through the Tailscale app on this Mac, when it runs;
- loopback, so an emulator on this machine reaches it (its 10.0.2.2), and
  so does Ravenry's own device on the person's tailnet (Away from this Mac's Wi-Fi,
  below), which passes the owner's phones to it.

A connection to any other local address is closed before TLS. With the
switch off there is no TLS socket at all. The board's own port (4600)
serves the Mac's window on loopback (127.0.0.1 and ::1, always), and phone
browsers signed in with the QR cookie on the Wi-Fi only while the same
switch is on: off, the board listens on this Mac only, so a connection to
its Wi-Fi or Tailscale address is refused; on, it listens on every address
too (`hub/server/boardlisten.mjs`), opened and closed the moment the switch
moves, without a restart, the Mac's own loopback connections kept. A
request from the Wi-Fi that still arrives while it is off (the QR's `/?k=`
sign-in, a cookie or a token) gets 403, "Phone access is off on the
computer.

### Away from this Mac's Wi-Fi

The phone reaches this Mac away from its Wi-Fi through the person's own
Tailscale, with no VPN app on the Mac: Ravenry joins their tailnet as a
device of its own, named **ravenry** (Tailscale adds a number when the name
is taken), with Tailscale's tsnet inside `ravenryd tailnet`
(`daemon/internal/tailnet`). The phone needs the Tailscale app, signed in
with the same account.

- **The words.** The Mac's card never says "home" (2026-11-13: the
  phone may be on any Wi-Fi the Mac is on): its address rows are Wi-Fi and
  Tailscale, the switch is Away from this Mac's Wi-Fi (strings-test checks
  every `phone.*` string).
- **The switch.** Away from this Mac's Wi-Fi, in the phone card under the code
  (`POST /api/phone/away { on }`, kept in `phone.json` as `away`). The
  device runs, as a child of the hub (`hub/server/tailnet.mjs`), only while
  phone access and Away from this Mac's Wi-Fi are both on and the person signed in;
  otherwise nothing of Ravenry is on the tailnet and nothing listens there.
  Off, the keys are kept: on again, it joins again without a sign-in. The
  hub gone, its input closes and the device leaves with it.
- **Sign in with Tailscale** (`POST /api/phone/away/signin`): the hub starts
  the device, which asks Tailscale for a sign-in page; the hub answers with
  it (`away.authURL`) and the card opens it in the browser. Waiting, the
  card offers the page again and **Cancel** (`/api/phone/away/cancel`: the
  device stops, nothing is kept). A sign-in not finished within 10 minutes
  fails: "The sign-in did not finish, so nothing changed.", and **Try
  again** starts a new one. The sign-in page is never written to a log.
- **Who gets in.** The device listens on the tailnet on the phone port only,
  and passes each connection, unchanged, to the phone port on 127.0.0.1
  (TLS end to end: the pin and the device token of sections 2 and 3 are
  checked by the hub as on the Wi-Fi). Before a byte is passed it looks the
  caller up (Tailscale's WhoIs): only a device of the account that owns
  `ravenry` gets in. A tagged device, a device shared in from another
  account and another account's device are closed at once. The board's own
  port is not on the tailnet: the phone app needs only the phone port.
- **Sign out** (`/api/phone/away/signout`): the device logs out (as
  `tailscale logout`: Tailscale takes it off the tailnet), its keys are
  deleted and the switch goes off. When Tailscale cannot be reached the keys
  are deleted all the same and the card says to remove ravenry in
  Tailscale's admin page.
- **No internet.** The device keeps its name and joins again by itself; the
  card says the phone cannot reach the Mac away from its Wi-Fi meanwhile.
- **Its keys** live in `<RAVENRY_HOME>/tailnet/` (mode 0700), what it last
  was (name, MagicDNS name, addresses, account) in
  `<RAVENRY_HOME>/tailnet.json` (mode 0600). Tailscale's log uploads are
  off.
- **The card** (`GET /api/phone`) carries `wifi` (the address the Wi-Fi
  row shows) and `away`: `{ on, state, name, host, ips, account,
  authURL?, error?, listening }`, `state` one of `off`, `ready`, `starting`,
  `waiting`, `on`, `offline`, `failed`, `paused` (signed in, phone access
  off).
- **Tests** never sign in to a real tailnet: `MC_TEST_TAILNET_CONTROL`
  points the device at `daemon/tools/tailnetlab` (Tailscale's test control
  server on 127.0.0.1). A person's board quits on it (exit 2), so does a
  release of the Mac app run as Node, and `ravenryd tailnet` takes no
  control server but Tailscale's or one on loopback.

**The key.** The hub makes one ECDSA P-256 key and a self-signed
certificate for it on first use (`<RAVENRY_HOME>/phone-tls/`, key mode
0600). The **pin** is the base64url SHA-256 of the certificate's
SubjectPublicKeyInfo (43 characters). The phone checks the pin on every
connection and refuses any other key, whoever signed it. New key (below)
does not change the TLS key: the pin outlives tokens.

**Every request on the phone port is a phone's.** It carries the device
token as `Authorization: Bearer <token>`, or it is refused with 401
(`signedOut: true`). Nothing on the phone port is treated as the Mac, even
on loopback. The exceptions: `POST /api/phone/pair` (the pairing code is
its proof) and `GET /api/phone/hello` (the hub's name and `api`, no
secret).

## 3. Pairing and tokens

### The pairing link

The Mac shows a QR code holding

```
ravenry://pair?v=1&name=<hub name>&hosts=<host>[,<host>...]&port=<phone port>&pin=<pin>&code=<pairing code>
```

- `name`: what the phone calls the computer (its host name, `.local`
  dropped), URL-encoded.
- `hosts`: the addresses to try, in order: the Wi-Fi's first, then, while
  Away from this Mac's Wi-Fi is on, the ravenry device's MagicDNS name
  (`ravenry.<tailnet>.ts.net`) and its 100.x address, then this Mac's own
  Tailscale addresses (the Tailscale app's, when it runs), then any in
  `RAVENRY_PHONE_HOSTS` (comma separated, for an emulator: `10.0.2.2`). A
  host is an address or a name; the phone resolves a name (MagicDNS, through
  its Tailscale app) and checks the pin whatever the name.
- `pin`: section 2.
- `code`: a **pairing code**, 16 characters of Crockford base32 (80 bits),
  made when the Mac shows the card. It works once, for 10 minutes. Showing
  the card again makes a new one and the old one stops working.

The app opens the same link when it is tapped or pasted (a deep link), so
a link sent by another way pairs too.

**Typed instead of scanned.** "Type the code instead" asks for the
computer's address and the code, shown on the card as `XXXX-XXXX-XXXX-XXXX`.
There is no pin to type, so the phone connects, takes the certificate's
key, and shows its **check number**: the first five bytes of the key's
SHA-256 (the pin's bytes) read as one big-endian number, modulo 10^12, as
two groups of six digits (`482193 300571`). The Mac's card shows the same
check number under the code; the person pairs only when they match. After
that the phone pins that key exactly as if it had scanned it.

### Pairing

`POST /api/phone/pair` on the phone port, body
`{ "code": "...", "name": "Pixel 8", "platform": "android", "app": "0.1.0", "install": "...", "previous": "..." }`
(the iOS app adds `"form": "ipad"` or `"iphone"`).
The name is the one the person gave the phone: the system device name
(Settings.Global DEVICE_NAME), then Bluetooth's name, then maker and model
(never Build.MODEL alone, a code like "SM-F731B"). The Mac's card can rename it.

- **200** `{ ok, device: { id, name }, token, hub: { name, pin, port, api } }`.
  `token` is 32 random bytes, base64url. The hub keeps only its SHA-256.
- **401** `{ error }`: the code is wrong, used or out of date. Five wrong
  codes in a minute lock pairing for a minute.
- **403**: phone access is off.

The code is compared in constant time and used up by the first success.

#### The same device again

A device that pairs again (the app reinstalled or updated, Scan the code
again, a new code) keeps one row on the Mac's card: its new pairing takes
over its own record, and its old token stops working at once.

- `install`: this install's id, 16 to 128 characters of base64url. The
  iOS app makes 32 random bytes once and keeps them in the Keychain for
  this device only (a reinstall keeps them while iOS keeps the item; a
  backup restored on another device does not carry them). The Android app
  sends the SHA-256 of `ravenry-install:` and ANDROID_ID, which Android 8
  and later keep per app signing key, user and device (a reinstall keeps
  it, a factory reset makes a new one), else a random id in the app's own
  storage, which is never backed up. The hub keeps only its SHA-256.
- `previous`: the token the app still holds for this Mac (only when the
  pairing's pin is the one that token was made with). It finds the row of
  an app paired before install ids, and any other row that token signs in
  is signed out.

The record found (the same platform's with this `install`, else the one
`previous` signs in) keeps its id, row, name (the one the person gave it
on the Mac too) and push target, and takes the new token, version and
form. With neither, the pairing is a new device: two iPads of the same
name, each with its own install id, stay two rows. Rows an app left
behind before this (tokens it no longer holds, no install id) are not
guessed at: Sign out on the Mac's card removes them.

A phone browser has no app to keep an id: the sign-in also sets
`mc_install` (32 random bytes, HttpOnly, `SameSite=Lax`, a year), which
says which browser this is and opens nothing. A camera's QR link is a
cross-site navigation, so the browser leaves out the Strict `mc_phone`
cookie but sends `mc_install`: the sign-in then takes over that browser's
row with a new token. Another browser on the same phone holds its own
cookies and is a row of its own.

The card's line says what the device is in its own word: "Android app",
"iPhone app", "iPad app" (the iOS app's `form`; a record from before it
is an iPad when its name says so), "Phone browser", "iPad browser".

### Devices

`<RAVENRY_HOME>/phone.json` (mode 0600) keeps one record per device:
`{ id, hash, name, platform, form, app, install, created, lastSeen, paired, push }`
(`install`: the install id's SHA-256; `paired`: when it last paired again). A phone
browser signed in with the QR cookie is a device too (`platform: "browser"`,
its cookie is its token). The same token store serves both; the cookie
`mc_phone` and the header are two ways to carry a token. A device alerts
reach without signing in, an iPhone through ntfy (section 4), is a record
in the same list with `hash: null`: no token matches it, the phone card's
sign-ins (`GET /api/phone/devices`) leave it out, and New key keeps it.

| Route | Where | Class | |
| --- | --- | --- | --- |
| `GET /api/phone/me` | the device | read | `{ device, hub, access }` |
| `POST /api/phone/unpair` | the device | person | signs this device out (its token is forgotten) |
| `POST /api/phone/push` | the device | person | sets this device's push target (section 4) |
| `GET /api/phone/devices` | the Mac | read | every device, without hashes |
| `POST /api/phone/devices/rename` | the Mac | person | `{ id, name }`: the name the card and the phone's settings show (60 characters at most) |
| `POST /api/phone/devices/revoke` | the Mac | person | `{ id }`: that device is signed out at once, its open streams end |
| `POST /api/phone/access` | the Mac | person | `{ on }`: phone access on or off |
| `POST /api/phone/away` | the Mac | person | `{ on }`: Away from this Mac's Wi-Fi on or off (section 2) |
| `POST /api/phone/away/signin`, `cancel`, `signout` | the Mac | person | Sign in with Tailscale (answers with the sign-in page), Cancel, Sign out (`removed`: Tailscale took the log-out) |
| `POST /api/phone/new-key` | the Mac | person | as before: a new sign-in key, every device signed out; phone access, Away from this Mac's Wi-Fi and the devices with no sign-in stay as they were |
| `GET /api/phone` | the Mac | person | the card: the browser QR as before, and while access is on the app's pairing link, its QR, the code and the check number |

A revoked or forgotten token gets 401 with `signedOut: true` on its next
request, and the app goes back to the pairing screen.

### Who the phone is

A paired device's request is **the person** (`server/person.mjs`,
`hub/docs/PERSON.md`): from another address with a valid token it passes
every person row. From an address of this machine (an emulator, or a
program here that stole a token) it is judged like any other local caller,
by `ravenryd peer`: inside a pane it is refused. `POST /api/phone/pair`
is a person row: from another address the code proves it, from this
machine it is judged.

## 4. Push

Each device has at most one **push target**. A paired app sets its own
with `POST /api/phone/push`; an iPhone with no Ravenry app yet gets
`ntfy` from its setup (below):

| `kind` | Fields | Built | |
| --- | --- | --- | --- |
| `unifiedpush` | `endpoint`, `p256dh`, `auth` | now | Android, through any UnifiedPush distributor (ntfy) |
| `ntfy` | `server`, `topic`, `confirmed` | now | an iPhone through the ntfy iPhone app, on a topic of its own, in clear: the title and the `line` only (section 5); set by Add an iPhone, never by `POST /api/phone/push` |
| `apns` | `relay`, `token`, `p256dh`, `auth`, `environment` | now (hub and relay; the app: 0.1.71) | the iPhone and iPad app, through the Ravenry relay to APNs |
| `fcm` | `token`, `p256dh`, `auth` | later | Android with Google services, through a relay |
| `none` | | now | no push; alerts arrive only while the app holds its connection |

The hub refuses a kind it does not build yet with 400, so a phone never
believes push works when it does not.

**End to end.** Every push body is encrypted for the device with Web Push
message encryption (RFC 8291, `aes128gcm`, RFC 8188): `p256dh` is the
device's P-256 public key (uncompressed, base64url) and `auth` its 16-byte
secret (base64url), both made on the phone. A distributor, a relay, Apple
or Google sees only ciphertext and the endpoint. The plaintext is the
message of section 5, at most 3000 bytes (longer texts are cut with `...`).

- **unifiedpush**: `POST <endpoint>` with `Content-Encoding: aes128gcm`,
  `TTL: 3600`, `Urgency: high`, the encrypted body. 404 or 410 drops the
  target; another failure is tried once more after 30 s. The endpoint must
  be https, or http to an IP address on this computer (loopback), the home
  network (10/8, 172.16/12, 192.168/16, IPv6 fc00::/7) or Tailscale
  (100.64/10), where a self-hosted distributor such as ntfy often runs
  without TLS; the body is encrypted for the phone either way. http to a
  host name or a public address is refused with 400.
- **apns**: the app sends `relay` (the relay that holds the APNs key for
  its build, https; when it sends none, the hub's `RAVENRY_APNS_RELAY`),
  `token` (its APNs device token, hex), `environment` (`production`, the
  default, for TestFlight and the App Store; `sandbox` for a debug build
  from Xcode, whose token only the sandbox APNs knows) and its `p256dh`
  and `auth`. The hub sends `POST <relay>/v1/apns`
  `{ token, environment, ttl: 3600, push, collapse, body }`: `body` the
  encrypted message in base64url, at most 2900 bytes (the message is cut
  to 2780 first, so with the relay's fixed JSON it fits APNs' 4096; a pick
  with too many variants keeps what the alert needs and Open); `push`
  `alert`, or `background` for a close (a silent push the app wakes to,
  to take that alert off; iOS may hold it back, and the snapshot of
  section 5 makes it good); `collapse` the first 22 characters of the
  base64url SHA-256 of the alert's id, so an alert sent again replaces the
  first and says nothing. The relay (`relay/`, a Cloudflare Worker) signs
  an ES256 provider token with Ravenry's APNs key and posts to APNs with
  the fixed placeholder (title "Ravenry", "Open Ravenry to see this
  alert."), `mutable-content: 1` and the sealed bytes as `e`; the app's
  Notification Service Extension opens them with the device's key and
  draws the real alert. The relay keeps nothing (relay/README.md). Its
  410 (APNs: the app is gone from the device) drops the target (below,
  "The app deleted later"); its 400 (APNs refused the token, such as a
  debug build's token sent to production) and 413 are not tried again;
  anything else once more after 30 s.

The same messages also reach a device on its live event stream
(`GET /api/events`, as `event: phone`), so an app that holds its connection
shows an alert at once and without push. The app keeps each alert id it
has shown and draws it once.

**One sender per kind.** `server/push.mjs` sends through `SENDERS[kind]`
(`unifiedpush`, `apns`, `ntfy`; `fcm` is one more entry when it is built), so every
phone, whatever it is reached by, is alerted by the same trigger, dedupe
and cooldown (`server/alerts.mjs`, the phones' trigger, on while any phone
gets alerts) and each alert reaches each phone once. A kind this hub has no
sender for is skipped, never thrown. Each phone's last send (time, ok,
error) is kept for its row on the Mac.

### An iPhone through ntfy

An iPhone without the Ravenry app gets its alerts through the free ntfy
app (App Store, `id1625396347`); the Mac's Add an iPhone points to the
Ravenry app first (ALERT-016). It is a **phone in the phones
list, not a channel**: Telegram, a webhook or the ntfy channel stay one at
a time as before, beside Mac notifications and every phone, and one person
may have them all on at once.

The record, in `phone.json` with the paired phones:

```json
{ "id": "dk3m9q2x7v", "name": "iPhone", "platform": "ios", "app": null, "hash": null,
  "push": { "kind": "ntfy", "server": "https://ntfy.sh", "topic": "ravenry-7qk2m9x4...", "confirmed": "2026-11-14T14:12:00.000Z" },
  "by": "dq1..." }
```

`topic` is made for this iPhone (`ravenry-` and 20 random letters and
digits), never the ntfy channel's; `server` is the ntfy channel's server
when the code was made (ntfy.sh unless the person set their own; a
self-hosted server reaches iPhones only through ntfy.sh's
`upstream-base-url`). Until `confirmed` it is not a phone: no alert goes
to it, the list does not show it; a code nobody confirmed goes after an
hour; `by` is who asked for it (the iPhone's browser device id, or
`mac`), each with one code waiting at most.

**The setup.** The Mac's Alerts, Phones, **Add an iPhone**: the steps, what
the iPhone gets, and a QR that is the board's own Safari sign-in link with
`#iphone` (`/?k=<key>#iphone`; only while phone access is on, else the
setup says so and Copy the code instead is the way). The iPhone's camera
opens it in Safari, which is signed in (the browser cookie, as PHONE-012)
and lands on **Alerts on this iPhone** (the board's `#iphone` page): 1 Get
ntfy (the App Store), 2 Copy the code (onto the iPhone's own clipboard;
the page is http on the Wi-Fi address, so the field is selected and copied,
there is no clipboard API), then in ntfy +, paste, Subscribe, 3 Send a test
and **It arrived**, which confirms it: the Mac's list shows "iPhone · through
ntfy". Away from the Mac's Wi-Fi, **Copy the code instead** on the Mac puts
a code of its own on the Mac's clipboard (Universal Clipboard carries it),
and Send a test and It arrived are on the Mac. **Remove** forgets the
record and its topic.

| Route | Who | Body | |
| --- | --- | --- | --- |
| `POST /api/alerts/iphone/start` | the iPhone's page, or the Mac | | `{ id, topic, server, mac }`: this caller's code, made or the one waiting |
| `POST /api/alerts/iphone/test` | the one who asked, or the Mac | `{ id }` | one test on that topic |
| `POST /api/alerts/iphone/confirm` | the one who asked, or the Mac | `{ id }` | It arrived: a phone from now on (named "iPhone", "iPhone 2", ...) |
| `POST /api/alerts/iphone/copy` | the Mac | | the Mac's code onto its clipboard; `{ id }`, never the code |
| `POST /api/alerts/iphone/remove` | the Mac | `{ id }` | the record and its topic forgotten |
| `POST /api/alerts/phone/test` | the Mac | `{ id }` | one test to that phone only (any kind) |

All are person rows (`hub/docs/PERSON.md`). `GET /api/alerts` and the
board's state carry `phones: [{ name, transport }]` (`app` or `ntfy`; no id,
topic or endpoint), `GET /api/alerts/setup` (the Mac's) adds each phone's
`id`, `platform` and `last`, and `iphone: { access, qr, server, pending }`.

**What the iPhone gets.** ntfy.sh carries the text in clear and the topic
is the only key, so the publish (JSON to the server's root, as the ntfy
channel's) is the message's `title` (Android's, word for word), its `line`
(section 5: fixed words only), `click` the board's link to the session
(`#<project>/<session>`: Safari opens it on the Mac's Wi-Fi, or over
Tailscale when the iPhone has it; elsewhere it does not load) and
`priority` 4 (a test: 3). Never the body, the detail, the question, the
command, the agent's words or the screen, and no buttons: an answer would
need a credential inside a message that travels in clear. A close is not
sent (ntfy cannot take a
notification back on iOS: an alert answered on the Mac stays until
swiped).

### The Ravenry iPhone app takes over

The iPhone app pairs like Android (section 3) and sets an `apns` target.
Nothing for the person to switch, and no duplicates. The hub's side is
built (2026-11-19, `hub/tools/iphone-apns-test.mjs`); the app sets its
target from 0.1.71:

- **Which iPhone is this?** At pairing, when the person has iPhones through
  ntfy, the app asks once: "Which iPhone is this?" with each by its name
  and "A new iPhone". The only one is offered first. The pairing's answer
  lists them for an iPhone app (`iphones: [{ id, name }]`, those with no app
  signed in), and the app sends the answer as the paired device: `POST
  /api/phone/takeover { id }` (a person row).
- **The takeover.** The hub keeps the same record (same id, same name, same
  row) and gives it the app's sign-in (the token's `hash`, `app`); the
  app's own new record goes. Built (2026-11-15): until the app has a push
  target of its own the record keeps its ntfy one, so no alert is lost; the
  app signing out (or New key) leaves that iPhone through ntfy as it was,
  and Remove on the Mac forgets it whole (`hub/tools/phone-app-test.mjs`).
  With APNs (`push.setTarget`): `push` becomes the `apns` target, the
  ntfy target moving to `push.was` and the time to `push.moved`. One last
  ntfy line goes on the old topic: "Alerts for this iPhone now come from
  the Ravenry app. You can delete ntfy." From then on alerts go through
  the app only, encrypted, with the agent's words and the buttons. The row
  reads "iPhone · Ravenry app, Gets alerts. Moved from ntfy today, 10:20."
  until the next alert goes (then "Last one ..." as every phone). The app
  setting its target again (a new token) keeps `was` and `moved`, with no
  second line. An app that signs out after it moved is signed out like any
  other app: its record goes.
- **The app deleted later.** When APNs says the app is gone (410 from the
  relay), the target is dropped (`push: null`, `gone: { at, was }`) and the
  row says "No alerts: Apple says the Ravenry app is gone from this
  iPhone." (or iPad) with **Use ntfy again** when it came from ntfy (`POST
  /api/alerts/phone/ntfy-again { id }`, the Mac's, a person row: the target
  in `was` back as `push`, so a kept ntfy works at once) and **Remove**
  (signs it out, `/api/phone/devices/revoke`). There is no silent fall back
  to ntfy: the person was told ntfy can go. The phones list carries
  `moved`, `gone` and `ntfyBack` for these rows (never a token or topic).

The sender is picked by the kind (`SENDERS`) and the record is the same
for both: `hub/tools/iphone-apns-test.mjs` drives the hub's sender, the
real relay code and a stand-in APNs that opens each alert with the
device's key (the takeover and its last line, each phone once, the
placeholder and ciphertext only at Apple, a close as a background push,
the size, sandbox, 410 and Use ntfy again, no retry on a refused token);
`hub/tools/iphone-ntfy-test.mjs` proves an iPhone through ntfy works as
before beside it, and that a kind with no sender here is skipped.

## 5. Alerts and their actions

### The message

```json
{
  "v": 1, "type": "alert", "id": "cp:c7k2m9qx", "at": "2026-11-06T17:36:02.120Z",
  "kind": "ask",
  "title": "notes-app asks",
  "body": "Ship the beta to the testers?",
  "detail": "Claude waits until 18:04.",
  "line": "Answer on the board.",
  "project": { "id": "notes-app", "name": "notes-app" },
  "machine": null,
  "session": { "surfaceId": "ravenry:pk3m9q2x", "topic": "Sync settings", "assistant": "claude" },
  "checkpoint": { "id": "c7k2m9qx", "kind": "ask", "expires_at": "2026-11-06T18:04:00.000Z" },
  "actions": [
    { "id": "choice:0", "label": "Ship it" },
    { "id": "choice:1", "label": "Not yet" }
  ],
  "reply": { "action": "text", "label": "Answer", "hint": "Answer in your own words" }
}
```

`{ "v": 1, "type": "close", "id": "cp:c7k2m9qx" }` takes an alert off the
phone (on iOS it comes as a silent background push, section 4, "apns"): the checkpoint was answered, cancelled or ran out, or the session
left Needs you. `{ "v": 1, "type": "test", ... }` is a test alert. A close
the phone never heard (asleep with no push distributor, the hub restarted
in between) is made good by the next state snapshot on the live stream:
the app takes off every alert whose checkpoint is no longer open, whose
session left Needs you or is no longer the one that waits, or whose plan
gate passed (Android `Notifier.sweep`, `Waiting`); an alert posted in the
last 10 s, or just answered from the shade, is left alone.

**The words.** A title names the project, never the session's own name or
an id ("notes-app asks", "Ravenry needs you"; 2026-11-13); a drive's asker
is named by its project too. The Mac is named as a person names it, never
by its host name ("on MacBook Pro", not "owners-macbook-pro-1": the hub's
`sayMac`, the model found in the host name macOS makes, unless
RAVENRY_HUB_NAME says). Any field may be JSON null; the app reads every
optional string through one helper (`str`, Android `Json.kt`), so a null
is never the word "null".

Unlike the third-party channels (Telegram, Discord, ntfy topics), which
carry only "<Project> needs you", an app alert carries the question, the
command and the agent's words: it is encrypted for that phone.

### The line

Every alert also carries `line`: what the alert is, in fixed words only
(`hub/server/alertwords.mjs`), for a transport that carries text in clear
(an iPhone through ntfy). One builder makes both, so the title is the
same everywhere:

| `kind` | `title` (as on Android) | `line` |
| --- | --- | --- |
| `handback` | paper-boat needs you | Handed back |
| `question` | paper-boat needs you | Asked you a question |
| `permission` | paper-boat needs you | Waiting for permission |
| `gate` | paper-boat: plan gate | Plan gate (never the plan's question) |
| `approve` | paper-boat wants to run a command | On MacBook Pro. Run or refuse on the board. |
| `ask`, `pick`, `drive` | as Android | Answer on the board. |
| `secret` | Claude needs a secret for paper-boat | Type it on the Mac. |
| `test` | Ravenry test | Alerts from MacBook Pro will land here. |

A drive whose tab is not known is titled "Claude wants to use another
tab", never the checkpoint's own title.

### Ids

| Alert | `id` |
| --- | --- |
| A checkpoint | `cp:<checkpoint id>` |
| A session in Needs you | `s:<project id>:<surface id>:<since>` |
| A plan gate | `gate:<first 16 characters of the base64url SHA-256 of the gate key>` |
| A test | `test:<time>` |

### Kinds, buttons and the reply line

Android shows at most three buttons. When a menu has more answers than
fit, it shows the first ones and **Open**.

| `kind` | When | Buttons | Reply line |
| --- | --- | --- | --- |
| `ask` | `ravenry ask` (a checkpoint) | its options, `choice:<i>`; with `free_text`, at most two of them | with `free_text`: **Answer** |
| `approve` | `ravenry approve` | **Run** (`run`, fingerprint first), **Refuse** (`refuse`), **Open** (`open`) | none |
| `secret` | `ravenry secret` | **Type it** (`open`), **Not now** (`decline`) | **none**, ever: a secret is never typed into a notification |
| `drive` | an agent typed into, closed, restarted or changed the test conditions of a pane it did not start (`checkpoint.drive.action`: `input`, `close`, `restart`, `override`), and waits | **Allow once** (`allow:once`, fingerprint first), **This session** (`allow:session`, fingerprint first), **Refuse** (`refuse`) | none |
| `pick` | `ravenry pick` (2 to 4 variants) | the shade shows **Compare** (`open`: the pick alone on the board's Desk, a tap on a picture opening it large) and **Not now** (`later`: the alert goes, nothing is sent, the agent keeps waiting), whatever the message lists; `pick:<i>` per variant label still answers when a message's action asks for it | none: the region and the note ("this, but...") are in the app |
| `permission` | the assistant's own permission menu | its answers, `quick:<n>` (Yes, Yes always, No) | none |
| `question` | the assistant asked in the session | its quick answers, `quick:<n>`, at most two | **Reply** |
| `handback` | the session handed back | **Open** | **Reply** |
| `gate` | a plan waits at a gate | **Open** | none |

A saved decision is never an alert (2026-11-26: "No push, keep it in the
apps"): its only use was Undo for a minute, which the board's toast keeps
(the Mac's board, and the apps' board while open) along with the Decisions
page. A hub from before sent kind `decision` with **Undo**; an app now shows
it as a kind it does not know, with **Open** only.

Each alert is in the board's colours (`AlertColor` in `Notifier.kt`):
orange (token `you`), as everything in the shade waits for you. On
stock Android that colours the small icon's circle and the app's name above
it; Samsung's One UI keeps its own and ignores it.

What each action does, as the device, on the phone port:

| Action | Call |
| --- | --- |
| `choice:<i>` | `POST /api/checkpoints/answer { id: checkpoint, choice: i, by: "phone" }` |
| the reply of an `ask` | `POST /api/checkpoints/answer { id: checkpoint, text, by: "phone" }` |
| `run` (marked `biometric: true`) | BiometricPrompt, then `POST /api/checkpoints/answer { id: checkpoint, approve: true, by: "phone" }` |
| `refuse`, `decline` | `POST /api/checkpoints/answer { id: checkpoint, decline: true, by: "phone" }` |
| `allow:once`, `allow:session` (marked `biometric: true`) | BiometricPrompt, then `POST /api/checkpoints/answer { id: checkpoint, approve: true, allow: "once" or "session", by: "phone" }` |
| `pick:<i>` | `POST /api/checkpoints/answer { id: checkpoint, pick: { label: checkpoint.variants[i].label }, by: "phone" }` |
| `later` | nothing: the alert leaves the shade |
| `quick:<n>` | `POST /api/send { projectId, surfaceId, choice: n }`; an answer the screen gave no number carries its `text` on the action, and sends `{ projectId, surfaceId, text }` instead |
| the reply of a session | `POST /api/send { projectId, surfaceId, text }` |
| `open` | opens the app on that call alone on the board's Desk (`#/desk/<key>`, `apps/phone/src/landing.ts`; "A notification opens its call alone" above); a secret on its own screen |

**Run always asks for a fingerprint**, from the shade and in the app, and
cannot be turned off. So do **Allow once** and **This session** on a
`drive`: letting an agent type into a pane is as strong as running a
command there.

**A drive** carries `checkpoint.drive: { pane, action, name, session,
reason?, keys? }`: the pane the agent wants to act on, what it wants to do
(`input`: type into it; `close`; `restart`; `override`: change its size,
speed or TERM), the pane's `name` as the sidebar and the tabs show it
(the topic of the session that runs in it, else its name, its title or
its command's program; null when the hub does not know the pane), the
asking `session`'s place (its project's name; a tab's name when it is in
no project), and `reason`, the agent's own words for why (at most 300
characters here), when it gave them. The title names both, never by id
or a session's name: "Claude, in paper-boat, wants to type in dev server"
("... wants to close dev server", "... restart ...", "... change how
dev server runs"); with no `name`, the daemon's own title. `body` is
"Claude says: <reason>" when there is a reason, with what it would type
in `detail` ("It would type: ..."); else `body` is what it would type or
which conditions it would set. What it would type always reads with its
keys as people say them, never as tokens ("[Ctrl C] npm run dev
[Enter]", from the one formatter, hub/public/keys.mjs), and `keys` carries
it in parts (`{ kind: "text" | "key", text }`) so the app draws each key as
a key. The phone says it the same way, with one yes for an
action other than typing (**Let it close**, **Let it restart**, **Let it
change it**, as `allow:once`) beside **Refuse**; typing keeps **Allow
once** and **This session**. Closing or restarting ends
what runs there, so the same fingerprint goes before Allow once and This
session. Allowing it for the
session lasts until the agent's session ends; there is no "always".

**A pick** carries `checkpoint.variants: [{ label, type: "image" | "html",
description?, url }]` (`description`: the agent's line about the
variant, at most 200 characters here, when it gave one). `url` is `/api/checkpoints/<id>/variants/<n>` on the hub, served
with the device token from the copy the hub keeps in its data (never the
agent's own file); HTML and SVG come with `Content-Security-Policy:
sandbox`. The app fetches the image variants over the pinned connection
and draws them side by side in the alert, with the question and "3
pictures.". The app's pick screen shows one variant at a time, full
width, swiped, with its letter ("B, 2 of 3"), its label whole as its
name and its `description` as the agent's words ("Claude: ..."); an HTML
variant shows in a frame with no scripts (the page allows frames of its
own origin only, the hub's pages through the shell, which keeps the
hub's `Content-Security-Policy: sandbox` on them); Circle a part lets
the person draw around a part of the chosen one with a finger (the box
around the path is the region) and type or speak a note, and it
answers `{ id, pick: { label, region: { x, y, w, h } (each 0 to
1 of the picture), note }, by: "phone" }`.

With no fingerprint (or face) set up on the phone,
Run says so and does nothing; the command is approved on the computer.

After an action the notification says what was sent ("Sent: Ship it"),
then goes after four seconds. If the hub refused it (answered elsewhere
first, signed out), the notification says why and keeps **Open**.

### Channels (Android)

| Channel | Importance | |
| --- | --- | --- |
| `needs-you` | high (heads-up, sound) | every alert |
| `connection` | min, silent | while the app holds its connection: "Connected to MacBook Pro" (and the other machines it reaches) over how and what runs, "Wi-Fi. 2 working, 1 needs you.", "Tailscale. 1 needs you.", "Wi-Fi. Nothing running."; "Connecting to MacBook Pro" at first; "Can't reach MacBook Pro" over the Tailscale words or "Trying again." |

**The alerts' ask.** Right after pairing, before the board, the app asks
for its alerts on a screen of its own (`PairActivity`, the Alerts step):
the mark, "Get an alert when a session needs you", why ("A question, a
command to approve or a finished task reaches this phone at once, with
buttons to answer it from the alert."), a sample alert, **Turn on
alerts** (then Android's own dialog; whatever its answer, the board) and
**Not now** (the board, no dialog; Android's Back is Not now), over "You
can change it later in Settings." It shows once ever on a phone (a
re-pair or a relaunch never shows it again), and not at all when Android
already shows the alerts (Android 12 and older, or allowed already). The
app never asks at its first open any more.

**This phone's alerts in Settings.** In the app, the board's Settings
section is this phone's own alerts only: "Alert this phone when a project
needs me", On with Change in Android, or, when Android blocks them
(refused at the ask, or turned off in Android later), "Off: Android
blocks Ravenry's alerts" in red with **Turn on**, which opens Android's
notification settings for the app (`alerts.settings`), under it "Opens
Android's notification settings for Ravenry." Whether Android shows them
is the app's notifications and its Needs you channel: the shell's
`alerts.state`, read again each time the board comes back, and the
shell's `alerts` event each time the app comes to the front (back from
Android's settings, the row turns On by itself). The board's channels (Telegram, Discord or
Slack, ntfy) are not there: on the Mac and a browser board the section
lists them as "Also send alerts to ...", under the line naming the phones
that get alerts through the app ("Pixel 8 gets alerts through the
Ravenry app, iPhone through ntfy.", the hub's `alerts.phones`); the
native Alerts page's Phones card lists each phone with how, under it Pair
an Android phone and Add an iPhone (section 4).

## 6. The terminal on the phone

`GET /api/term?pane=<pane id>`, a WebSocket upgrade with the subprotocol
`ravenry.v1`, on the phone port. The hub finds the daemon that holds the
pane (this machine's, or a machine's through `ssh host ravenryd proxy`)
and joins the two byte streams: the phone speaks protocol v1
(`packages/protocol/PROTOCOL.md`) to the daemon, handshake included.

- It is a person row: it types into panes, and the daemon takes the hub as
  the person.
- The hub reads every text frame the phone sends and lets through only
  `hello`, `cancel`, `pane.list`, `pane.capture`, `pane.read`,
  `pane.subscribe`, `pane.unsubscribe`, `pane.resize`, `pane.send` and
  `ack`. Anything else closes the connection (1008). Answers go through the
  HTTP API, never this stream. A phone's `pane.resize` never reaches the
  daemon: the hub sends a `pane.capture` of the same pane with the same id
  instead, so the phone gets an answer and the pane keeps the Mac's size.
- Binary frames (input) pass as they are; the daemon tags them as the
  person's in the pane's input log. A `pane.send` from the phone board
  carries `by: "phone"` so its input is tagged the person's too (without
  it, the daemon tags it as the client that sent it).

## 7. The bridge between the page and the shell

The page talks to the shell with JSON messages over one channel named
`ravenryShell`: `WebViewCompat.addWebMessageListener` on Android,
restricted to the page's own origin (never `addJavascriptInterface`, which
every frame of every origin could call), and
`webkit.messageHandlers.ravenryShell` on iOS. Requests are
`{ "v": 1, "id": 7, "op": "...", ... }`; each gets one reply
`{ "id": 7, "ok": true, "result": ... }` or `{ "id": 7, "ok": false, "error": "..." }`.
The shell sends events as `{ "event": "...", ... }`.

| `op` | Fields | Result |
| --- | --- | --- |
| `hello` | | `{ v, platform, app, hub: { name, port }, device: { id, name }, features }` |
| `hub.call` | `method`, `path`, `body` | `{ status, body }` |
| `http` | `method`, `path`, `headers` (Content-Type, X-Filename, Accept), `b64` or `upload` | the board's fetch: `{ status, type, b64 }`; a computer that does not answer: an error with the reach words, and the event `reach`. With `upload`, the body is that upload's parts put together (`http.part`), deleted once sent |
| `http.part` | `upload` (an id the page makes), `b64` | one part of a body too big for one message, added in order (the shell's feature `http.parts`); the page sends a file the board attaches this way, 512 KB a part, read from the file a part at a time, since one message of a whole file in base64 ran Android's WebView out of memory (a 60 MB file, 2026-11-16). Over 96 MB in all the shell refuses it |
| `reach.now`, `reach.retry` | | the last reason the computer did not answer (`{ reason, words }` or null); try again (the board reloads when it answers) |
| `open.tailscale` | | the Tailscale app, or its page in the store |
| `bars` | `light`, `color` | the system bars take the board's background and theme |
| `hub.events` | `on` | events `hub` `{ name, data }` and `link` `{ state: "up" \| "down", error }` |
| `conn.now`, `conn.reconnect` | | the connection now (`{ state: "up" \| "reconnecting" \| "offline", via: "wifi" \| "tailscale" \| "tailscale-mac" \| "local", since, rtt, reason, words, mac }`), and the event `conn` with the same each time it changes or is measured; reconnect from scratch (the stream reopened) |
| `ink.ready` | `x`, `y`, `w`, `h`, `dpr`, `dark` | the board's top bar is drawn: where its mark is (CSS px), for the launch's exit |
| `socket.open` | `path`, `protocol` | `{ sid }`; events `socket.message` `{ sid, text }` or `{ sid, b64 }`, `socket.close` `{ sid, code, reason }` |
| `socket.send` | `sid`, `text` or `b64` | |
| `socket.close` | `sid` | |
| `biometric` | `title`, `subtitle` | `{ ok }`, or an error the page shows |
| `photo` | `projectId` | the camera; the picture goes to the project's inbox (`POST /api/inbox/<project>`): `{ path, short, name, thumb }`, `thumb` a small JPEG data URL |
| `voice.start` | | recording starts |
| `voice.stop` | `projectId` | `{ path, short, name, ms }`, sent to the inbox the same way |
| `voice.cancel` | | |
| `secret.open` | `checkpoint`, `rect`, `dark`, `size` | the private field over `rect` (CSS px from the page's top left), transparent: the page draws the field around it, its count and its eye; `size` is the text's CSS px; events `secret.count` `{ n }`, `secret.done` `{ ok, error }` when the keyboard's Send sent it |
| `secret.move` | `rect`, `reveal` | the field follows the card when the page moves; `reveal` shows or hides what was typed |
| `secret.send` | | the shell answers the checkpoint with what was typed: `{ ok }` |
| `secret.close` | | |
| `speech` | | voice typing for the reply field: `{ text }` |
| `alerts.clear` | `id` | |
| `pair.reset` | | sign out on this phone: the pairing screen at once; the computer is told (`POST /api/phone/unpair` with the old token) in the background, again after 5 s doubling to 5 min and at each start of the app, until it answers |
| `push.status` | | `{ distributors, current, off }`: the UnifiedPush apps on the phone, the one in use, and whether alerts by push are off |
| `push.set` | `on` | alerts by push on (register with the distributor) or off (target `none`); the new status |
| `connection.get`, `connection.set` | `on` | the held connection (Stay connected) on or off: `{ on }` |
| `open.settings` | | the system's notification settings for the app |
| `clipboard.write` | `text` | the text on the phone's own clipboard (Android's ClipboardManager, the iPhone's UIPasteboard; the shell's feature `clipboard`): the board's copy, a tap on code or on selected words, whatever the WebView lets a page do |

Events also carry `open` `{ alert }` when the person taps an alert, and
`back` when they press Back (the page answers with `back.done` when it
handled it, one level up through the board's `window.ravenryBack`, else the
shell leaves: the app goes to the background as it is).

**The private keyboard.** A secret is typed in a native field the shell
lays over the card's field: password input, no suggestions, and
`IME_FLAG_NO_PERSONALIZED_LEARNING`, so the keyboard learns nothing and
keeps nothing. The page never sees the secret: on Send the shell answers
the checkpoint itself and forgets the text. Only the number of characters
goes to the page. On iOS, a secure `UITextField` does the same.

**Features** in `hello` say what this shell can do (`push`, `biometric`,
`photo`, `voice`, `speech`, `secret`, `http.parts`, `clipboard`), so the page hides what a shell
lacks. A browser running the phone board for development has none of
them.

## 8. Versions

- The pairing link: `v=1`. A link with a higher `v` asks to update the app.
- The push message: `v: 1`. An unknown `type` is ignored; an unknown
  `kind` shows its title and body with **Open** only.
- The bridge: `v: 1`. An unknown `op` is refused.
- The hub's phone API: `api: 1` in `/api/phone/hello` and
  `/api/phone/me`. A hub with a higher `api` still answers `api: 1` calls.

## 9. Android and iOS

| | Android (now) | iOS (`apps/ios`, round 2, 2026-11-15) |
| --- | --- | --- |
| The phone board | WebView, the bundle from the APK | WKWebView, the bundle from the app |
| Serving the page | `WebViewAssetLoader` at `appassets.androidplatform.net` | `WKURLSchemeHandler` for `ravenry-app:` |
| The bridge | `addWebMessageListener`, page origin only | `WKScriptMessageHandler` in the page's world, the main frame of `ravenry-app://phone` only; replies and events through `callAsyncJavaScript` |
| TLS with the pin | OkHttp, a trust manager that accepts only the pinned key | `URLSession` delegate, server trust checked against the pin |
| Device token | EncryptedSharedPreferences (Android Keystore) | Keychain, this device only |
| Pairing: QR | CameraX and ZXing | AVFoundation's QR reader |
| Pairing: typed code | the check number | the check number |
| Pairing: deep link | `ravenry://pair` | `ravenry://pair` |
| Pairing: found on this Wi-Fi | later | later |
| Local network | open | iOS asks at the first reach of the Mac's Wi-Fi address (at pairing, which waits for the answer); off, the reach words "Local Network is off for Ravenry..." with Open Settings |
| Push | UnifiedPush (ntfy or any distributor), RFC 8291 | APNs through the relay (`relay/`), RFC 8291, opened in a Notification Service Extension with CryptoKit (0.1.71); before the app, the ntfy iPhone app on a topic of its own, the title and line in clear (section 4) |
| Push without a distributor | the connection held by a foreground service | the connection while the app is open: its alerts drawn by iOS then; APNs while it is closed |
| Alert buttons | notification actions | `UNNotificationCategory` actions |
| A pick's picture in the alert | `BigPictureStyle` with the image variants side by side in one picture, fetched over the pinned connection when the alert arrives | a `UNNotificationAttachment` the Notification Service Extension fetches over the pinned connection |
| A pick's region and note | the phone board's pick screen | the phone board's pick screen |
| Allow an agent to type into a pane | an action that opens BiometricPrompt, then answers | an action with `.authenticationRequired`, then Face ID in the app |
| Reply line | `RemoteInput` | `UNTextInputNotificationAction` |
| Run from the shade | a small activity shows BiometricPrompt, then answers | an action with `.authenticationRequired`, then Face ID in the app |
| Secret | never in the shade; opens the app | never in the shade; opens the app |
| Fingerprint before Run | BiometricPrompt, `BIOMETRIC_STRONG` | LocalAuthentication, `deviceOwnerAuthenticationWithBiometrics` |
| Camera photo into a session | the camera app (`TakePicture`) | `UIImagePickerController` |
| Voice note into a session | `MediaRecorder`, AAC in .m4a | `AVAudioRecorder`, AAC in .m4a |
| Voice typing in the reply field | `RecognizerIntent` when the phone has one | `SFSpeechRecognizer` |
| Private keyboard | native field, no suggestions, no learning | secure `UITextField` |
| Screen kept from screenshots while a secret is typed | `FLAG_SECURE` (release builds) | the secure field |
| Connection status | the `connection` notification | none (iOS has no such notification) |
| Projects from every machine, Needs you first | the hub's board (chips, the machines line) | the hub's board |
| Live screen and key bar | the hub's board (text at the phone's width; the pane keeps the Mac's size) | the hub's board |
| Replies, answers, a checkpoint's card (ask, command) | the hub's board | the hub's board |
| New session | the hub's board (NewSession D) | the hub's board |
| Hand-off | the hub's board | the hub's board |
| A secret, a pick, a drive | the app's own screens (`apps/phone`) | the app's own screens |
| The sidebar's pages | the hub's board (Pages) | the hub's board |
| A tablet | the phone board at the tablet's width | an iPad full screen, by how it is held, live on a rotation and in Split View (2026-12-08: "Mac carried over on landscape, and phone on portrait", docs/NAVIGATION.md "The iPad"): sideways, any size, the Mac's Desk carried over at the whole width (the sidebar with the pages and the projects, This iPad at its foot; the top bar with the page's name, the connection chip, the plan usage, N working, the calls and New work; the Desk or the page in the middle; a session's Chat, Live screen read only and Trace as the panel on the right); upright, any size (the 13-inch too), Split View and Slide Over, the phone board in a centred column of 700 pt. Never the old wide board. The app's own pages and the pairing in a centred column of 640 pt. Open in <terminal> is not shown (it brings a tab forward on the Mac); New project is the phone's form. The words say iPad (shared/strings `device.*`) |
| Store | F-Droid, then Play | App Store |
