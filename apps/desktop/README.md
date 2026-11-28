# Ravenry desktop app

The Electron window: the board in a sidebar (what needs you first), real
terminals in the middle, and the session panel on the right. It builds as
an AppImage and a .deb for Linux (x64 and arm64), with ravenryd and the hub
inside. On the Mac the native app (../macos) took its place on 2026-11-10;
this one still runs there for the release check, and its DMG is no longer
published.

It holds no terminals itself. Sessions live in `ravenryd` (../../daemon), so
they survive the window closing, restarting or updating. The window talks
to the daemon over protocol v1 (../../packages/protocol) through
`@ravenry/client` (../../packages/client), and reads sessions from the hub
(../../hub).

Licence: GPL-3.0-only (../../LICENSING.md).

## Run it

```sh
npm install                      # at the repository root
cd daemon && make && cd ..       # ravenryd (daemon/README.md)
npm run desktop                  # builds dist/ and opens the window
```

The app finds the newest running daemon (PROTOCOL.md section 9) and starts
`ravenryd serve --detach` when none runs: `RAVENRYD`, else the one shipped
in the app, else `daemon/ravenryd` in this repository, else the `PATH`. The
board comes from the hub the running board wrote to `~/.ravenry/board.json`
(`RAVENRY_HUB_URL` overrides it). The top of src/main/main.ts lists every
setting.

## How it is built

- **Electron 45.2.2, pinned exactly.** 45.2.3 draws xterm.js's WebGL text
  tiny (xterm.js #6297, electron/electron#55616). Check a screenshot on every
  Electron bump.
- **xterm.js 6 with the WebGL addon**, one instance for the pane on screen.
  Tabs that are not on screen run no xterm.js at all: the daemon keeps their
  screens, and showing one subscribes again, which starts with a fresh
  snapshot.
- **The daemon answers terminal queries**, so xterm.js must not: its query
  replies are swallowed (`suppressTerminalQueries` in @ravenry/client).
- **Acks:** each frame is acknowledged in xterm.js's write callback, so the
  daemon bundles output by backlog and a slow window never slows a pane.
- **Paste** goes to the daemon as one paste (`pane.send`, mode `paste`): it
  is bracketed when the program asked for it, and unsafe control
  characters are made harmless.
- **The page is sandboxed.** It reaches the daemon through a MessagePort
  that the main process pipes to the daemon's unix socket, and the hub
  through the main process.

## Pages

The rows under the sessions are pages: page files the hub reads
(../../hub/docs/PAGES.md, the format in ../../packages/page-format). The
shipped five come first, then a line, then pages you or an agent added, and
a project's own with its name in grey; a new one is lit for a few seconds,
and one whose file has a mistake carries a red dot. A page opens in the
middle and right columns (`src/renderer/pages.ts`); picking a session brings
the terminal back.

- **Every view and slot of the format:** list, cards, board (dragging a card
  sets its field; below about 240 px a lane it becomes a list grouped by
  lane, the last one folded), table, stats and document; title, subtitle,
  badges, progress, picture (only from the page's folder, through the hub),
  time, checklist, excerpt, and Ravenry's own pieces (hub/docs/PAGES.md).
- **A mistake** keeps the last good version under a bar with the problem's
  line, Open file and Ask Claude to fix (typed into a session, never sent).
- **A project's page** is read-only, with what each button would do, until
  you trust it.
- **Customize** copies a shipped page to `~/.ravenry/pages/` and opens it;
  when the shipped one changes later, one quiet line says so, with See what
  changed and Ask Claude to bring these in.
- **Buttons** do only what the format allows; a run is an approval card in
  the panel, with the item's values shown as variables.

Opening a file, a link or the clipboard goes to your own apps; offscreen
(tests) nothing opens and each is written to `RAVENRY_OPEN_LOG`.

## Checkpoints

When an agent runs `ravenry ask`, `ravenry approve` or `ravenry secret`
(packages/protocol/PROTOCOL.md section 4), its session's row in the sidebar
gets a mark (a speech bubble with the question, a prompt box with the
command, a key with the secret's name) and moves to Needs you, its tab gets
the Needs you dot, and a card opens at the top of the session panel (over
the terminal on a narrow window):

- **A question:** one answer per line, picked with the mouse or the 1 to 9
  keys, and a field for an answer in your own words (Enter sends it).
- **A command:** the exact command, then its folder, machine and pane on
  lines of their own, a warning when it can't be undone, then the agent's
  words, marked as its own. `Run on <machine>`, Edit (the command becomes a
  field and what changed is tinted) or Refuse.
- **A secret:** what it is for and the exact command it goes to, a masked
  field with a character count, and Send to the terminal or Not now.

Once answered, the card says how it went until the session moves on. The
window hears of checkpoints from the daemons it holds and from the hub (every
machine's), and answers through the daemon when it holds it, else the hub.
Only the person may answer: a window started from inside a pane shows the
cards with their buttons off and says so.

**Opened from a pane, the app starts again clean.** macOS's `open` hands
the caller's environment to the app, so an agent in a pane running `open
-a Ravenry` made a window the daemon took for that pane: the person's
typing became checkpoints nobody could answer (2026-11-07). The packaged
Mac app that starts with `RAVENRY_PANE` or `RAVENRY_SOCKET` exits before
any window or daemon, and a detached helper, once it is gone, starts the
bundle through LaunchServices (`open -n -a`) with no arguments, only the
account's variables and the system `PATH`, as the Dock does; app.log names
what was dropped. An agent already gets that with `env -i open -a
Ravenry`, and nothing it set (`RAVENRY_DRIVER`, `ELECTRON_*`,
`NODE_OPTIONS`, a debugging port) carries over. Offscreen and test runs
never relaunch; a relaunch still carrying pane variables stays, its
answers off (`src/main/relaunch.ts`, `tools/relaunch-check.mjs`).

**A release build takes no test hook from whoever starts it.** Any
program of the person's can start the app outside every pane (`env -i
X=... open -a Ravenry`), and such an app acts as the person. So the
build people install (`build.mjs --release`, what `npm run pack` puts in
release/) has no code that loads `RAVENRY_DRIVER`, removes from its
environment every variable that runs code in or through it or feeds its
window (`RAVENRYD`, `RAVENRY_LAUNCHCTL`, `RAVENRY_NEW_SHELL`,
`RAVENRY_TEST_CLIPBOARD`, `RAVENRY_SETTINGS_IMPORT`, the hub's stand-ins
`MC_*`, `FAKE_*`, `STUB_*`, `CMUX_BIN`, `NODE_OPTIONS`, `NODE_PATH`) and
says so in app.log, and quits at once when started with
`--remote-debugging-port`, `--inspect` or a switch that runs another
program in place of one of its own. Its executable's fuses turn
`NODE_OPTIONS` and `--inspect` off and keep `ELECTRON_RUN_AS_NODE`, which
the hub service and the hooks run on; the hub service and the npm switch
script run with `--disable-sigusr1`, so no program can open Node's
inspector in them with a signal. On macOS it runs under the hardened
runtime even signed ad hoc, so `DYLD_INSERT_LIBRARIES` (which `open
--env` passes to an app) loads nothing into it. Settings that only say where things
are (data, runtime and state folders, the hub's address, a test's launchd
label) or how the window looks stay (`src/main/gate.ts`). Development
builds keep every hook, and so does the release's test twin
(release-test/), which the tools that drive the window run.

**The secret stays in its field.** It is never in the window's state, a log
or an error: the field is emptied when it loses the focus, when its card
leaves the panel or the panel closes, and as it is sent, in the one answer
call. The daemon masks it in the pane's output from then on.

**Running an edited command needs the back end.** Protocol v1's
`checkpoint.answer` approves the command as proposed only. The app sends an
edited one as `approve` with `command`, which today's daemons refuse (and the
hub would drop), so Run edited command says it can't yet.

## Who drives a pane, and what it shows

The Phase 2 screens (the picks of the design notes' frames 6, 16, 19, 31,
32 and 33), over ravenryd's per-pane permissions, input log, leases, files
and filmstrips (PROTOCOL.md section 4) and the hub's ledger, worktrees and
picks:

- **An agent asks to act on a pane it did not start** (a `drive`
  checkpoint): the card says the action in its title and buttons ("Claude
  wants to close", Let it close; "Let it type in dev server?", what it would
  press in order, Let it type this, Let it use this pane until its session
  ends, Refuse, or a word for it), with the pane and the asking session by
  the names the window shows. The row in the sidebar says "Wants to type in
  dev server".
- **What an agent typed is marked where it shows** (`marks.ts`): its exact
  keys are tinted in its colour in the terminal, with its name and the time
  (and "you let it once") at the end of the line; the person's typing stays
  plain and nothing moves. A shell's panel says who opened it, **Who can
  type here** (you always; an agent asks each time, or can type until its
  session ends, which the person takes back there) and **Typed here**, the
  pane's input log, filtered by All, Agents and You.
- **A lent pane** (an agent holds its lease) has a strip across its top:
  who has it since when, who waits, **Hand it to ...** and **Take it back**;
  its tab carries the holder's name, and the sidebar says "Using dev
  server" and "Waiting for dev server, Claude has it". A session's panel
  lists **Panes it uses** and **Files it changed**, with a file another
  session changed too in orange, and **See all** opens the project's grid.
- **The filmstrip** (the film button in the tab strip): a sheet under the
  pane with its last 20 seconds, frames along a track, the blank, half drawn
  and stalled ones marked, step and play, Send to the agent that owns the
  pane, and Save as GIF; a clicked frame fills the pane under a "Showing"
  strip until Back to live.
- **Decisions** (a row under the pages): the ledger newest first, a
  decision that replaced another with the old one crossed out, how often
  agents read each, and a toast with Undo and Show when an agent saves one.
  A question's card says what the agent checked first.
- **A pick**: its card in the panel, and side by side in the middle, with
  Circle a part (a ring and its note), anything else for the agent, None of
  these and Send B, with 1 note.
- **A new session where another one works** gets its own copy of the code
  and the start screen says why in one line, with Work in the folder
  instead. A worktree session gets a **Review** tab beside its terminal
  (files, diff, line comments sent together, Merge into main), a card when
  it is done ("Done. 3 files to review" in the sidebar) and, after the
  merge, Undo the merge and Delete the branch.

## Sessions in other terminals

A session the person runs in cmux, iTerm2, Rex or another terminal shows
in the middle as its discussion, read only (`renderElsewhere` in
`src/renderer/app.ts`):

- **Live** when the hub reads that terminal: the hub's Live screen
  (`GET /api/live`), drawn as the board draws it (what was asked, the
  answers, the tools), every 1.5 s.
- **From its transcript** when it cannot: one line says why (cmux lets
  only programs it started read its tabs, and launchd starts the app's
  hub; hub/docs/TERMINALS.md, Sessions in other terminals), then its last
  turns.
- **Open in cmux** (iTerm2, Rex) brings its tab forward, or the cmux app
  when cmux refuses the hub.
- **Move here** puts it in a pane here, in one click (`POST
  /api/sessions/move`, hub/docs/TERMINALS.md): still running there and
  idle, the hub ends it there (SIGTERM, SIGKILL after 5 s only if needed)
  and resumes it here (`claude --resume <id>`, `codex resume <id>`);
  mid-turn, the button says "Waiting for Claude to finish in cmux" and the
  move happens when the turn ends. Never two processes on one session.

A session in a Ravenry pane whose conversation is also open elsewhere, or
went on elsewhere since, says so in one line across the top of its tab
(and in the panel): "Also open in cmux." with Move here and Keep it in
cmux, or "This conversation went on in cmux." with Move here, which ends
both copies and resumes the latest in a new pane in the old one's place
(the old pane closes: its shell may carry what an older daemon inherited). Each move is a line
in app.log with each process it ended.

**The strip works like any terminal's.** Every tab open in the window
stays in the strip until it is closed; clicking a tab only brings it to the
front. Selecting a session (its row, a toast's Show, a pane asked to show)
opens its tab at the end of the strip, or brings its tab forward when one
is open (`setView`, the one place every caller goes through). A pane an
agent made (a dev server it started) gets a tab right after its session's
tab, without coming to the front. Closing a session's tab leaves the
session running. At launch the tabs come back in their order, the one in
front in front; a session tab whose pane is gone closes quietly, and the
launch shell opens only when no tab comes back.

**The selection is what is in front.** The tab in front decides what the
sidebar highlights and what the panel shows, in one place (`frontKey` in
`src/renderer/app.ts`); they never disagree. Selecting a session (its row,
a toast's Show, a pane asked to show) brings its tab to the front, opening
it if needed; with the launch shell in front, the panel shows that shell
and no row is lit. Something that needs you elsewhere says so in a toast
with Show and never moves the panel off the front. A row acts on the press
(pointerdown), as the sidebar is drawn again at each state from the hub.
Each selection is a line in app.log. At launch, the session that was in
front, when its pane is still there, is in front again; the launch shell
opens only when nothing else comes back. `node tools/selection-test.mjs`
proves it on the shape of 2026-11-07's state
(`test/fixtures/live-session-in-pane.json`), with real mouse clicks while
the hub sends a state every 300 ms.

A session's pane is found in whichever daemon holds it, of any version
running in the runtime folder, so a pane made before an update opens like
any other until it ends. A session that runs in a Ravenry pane and in
another terminal too is one row; its panel says "Also open in cmux".

A session whose tab the hub finds or loses keeps its place: the middle,
its pinned tab and the panel follow its new key (`rekeyed` in
`model.ts`), and it is not taken for an arrival.

The panel's brief shows each field in about four lines, with Show all and
Show less.

## The first session, Skills and Learn Ravenry

Start on the first-session screen leads to step 2, once per assistant
(Claude Code, then Codex the first time it is started): its hooks ("Tell
Ravenry when it needs you", a line in ~/.claude/settings.json or Codex's
hooks.json) and the Ravenry skill (~/.claude/skills/ravenry or
~/.codex/skills/ravenry, one SKILL.md that runs `ravenry skill`), both
ticked. "Set them up" or "Not now", then the session opens as usual, with
nothing typed in it; the panel says what is set up. Settings, Skills
installs or removes either later, both through the hub (the skill:
hub/server/skills.mjs, `/api/setup/skills`; the hooks:
hub/server/hookinstall.mjs). The first-session screen's folders and
assistants are the hub's too (hub/server/firstlaunch.mjs, `GET
/api/setup/start`); while the board is not up yet the app runs that module
itself. Removing puts the files back byte for
byte as they were, unless something else changed them since: then only
Ravenry's own part goes.

Learn Ravenry (src/renderer/learn.ts) opens from the ? in the sidebar's
bottom row and Help > Learn Ravenry, never by itself: seven cards, ticked
once that part was used, each with a "Try it" that opens a session with a
message ready in its input (not sent). The first pane an agent opens, the
first Needs-you row and the first pick each get one hint, with Learn more
and an x; dismissed, it never comes back. The hints dismissed, the Learn
ticks and step 2 answered are kept by the hub (hub/server/onboarding.mjs,
`/api/onboarding`), so a second client does not show them again; the app's
window.json keeps only the ones the board does not have yet (marked while
it was not up, or kept there before 0.1.23) and sends them when it answers.

## macOS's privacy question

An app signed ad hoc is a new app to macOS at every build (on the
maintainer's Mac builds are signed with an Apple Development identity
instead, below, and macOS remembers its answer), so the hub asks
again to read ~/Documents (or Desktop, Downloads, iCloud Drive, another
volume) where the person's projects are. Until macOS answers, the hub
answers 503 with the folder (hub/server/access.mjs), and the window says
"macOS is asking whether Ravenry may read ~/Documents. Click Allow in the
dialog.", with where to turn it on in System Settings when the dialog was
closed and Open Files & Folders. A refused folder is one line at the top of
the sidebar. `node tools/access-shots.mjs OUT` shoots it, dark and light.

## The back end it uses

- **Plain shells** are panes labelled `ravenry.kind: shell` (and
  `ravenry.agent` for an assistant started without a board), listed on every
  running daemon at launch. window.json keeps only pinned sessions, the tabs'
  order and the panel's state; an older window.json's list of shells is
  turned into labels once.
- **Tabs follow `cd`** through `pane.cwd`, and a tab not on screen that
  printed gets a quiet dot through `pane.activity`.
- **Start** asks the hub (`POST /api/sessions/start`) so the session gets its
  hooks, brief and hand-off and shows in the sidebar; with no board it opens
  the assistant in a pane of the app's own.
- **Hook setup:** when the hub's dry run (`POST /api/setup/hooks`) says
  Claude Code's or Codex's settings would change, the start screen asks once,
  in a sentence that names the files, with Skip. The hooks point at
  `<data>/bin/ravenryd` (development: `RAVENRYD`).
- **Machines:** a remote session or checkpoint carries the hub's `machine`.

## What the packaged app installs

Nothing outside the user's own folders, and nothing as root.

- **Its version of ravenryd and the hub, copied out of the app** on
  launch to `versions/<version>/` in the data folder
  (`~/Library/Application Support/Ravenry` on macOS,
  `~/.local/share/ravenry` on Linux), with `bin/ravenryd` and `bin/ravenry`
  linking to the newest. Daemons and the hub run from that copy, so
  replacing the app
  (an update, an AppImage unmounting) never pulls a running binary away. A
  version folder goes once nothing runs from it.
- **The hub as a user service**, always on, so alerts reach the phone with
  the window closed: a launchd agent (`~/Library/LaunchAgents/dev.ravenry.hub.plist`)
  or a systemd user unit (`~/.config/systemd/user/dev.ravenry.hub.service`). It
  runs the app's own executable as Node (`ELECTRON_RUN_AS_NODE=1`), so no
  Node is needed, on the copied hub, in Ravenry terminal mode. An AppImage
  runs from a folder it mounts only while it runs, and its launcher adds
  `--no-sandbox`, which Node refuses, so its hub runs a copy of the
  Electron runtime kept in `versions/<version>/runtime`. Written on
  first launch, rewritten and restarted when the app changes: its file
  names the build (`RAVENRY_APP_BUILD`, build.json's id), so a rebuilt
  package of the same version restarts the hub too, which would
  otherwise keep serving the old build's code. On macOS the app waits
  for launchd to let go of the old job after `bootout` (a `bootstrap`
  before then fails with 5 and loads nothing), bootstraps again while
  launchd says no, and checks the service is loaded; when it is not, the
  file that ran before is put back and loaded, and the result says so.
  Then it asks the new hub (any answer counts; a hub waiting for macOS's
  privacy answer says 503): no answer within 30 s, and the service that
  ran before is put back and loaded. An older version's folder goes only
  after that, and never while a process runs from it or a hook names it.
  The agent's ProcessType is Interactive: as Background, macOS slowed the
  hub 20 to 40 times on a busy Mac, and every pane of a daemon it started;
  as Standard it ran under the utility QoS ceiling (priority 20, below
  every app and session), and on a heavily loaded Mac its main thread
  waited for the processor a third of the time.
  What it did is in `~/Library/Logs/Ravenry/app.log`
  (`~/.local/state/ravenry/app.log` on Linux). While the
  npm board is here (below), nothing is installed and the app shows that
  board. `RAVENRY_SERVICE=off` turns it off; `dry-run` writes the file and
  runs no launchctl or systemctl.

## Switching from the npm board

A person who runs the board from npm (`ravenry`, ravenry-app 0.4.x) keeps
everything in the same `~/.ravenry`. The app's hub never runs beside it on
that data: both rewrite the same JSON files with no lock, and the hub's
one-time move of ideas.json leaves the npm board writing a file nothing
reads (`hub/server/npmswitch.mjs` says why in full). So at launch the app
asks the hub script what of the npm board is here: a board serving the
data (its board.json, else :4600, checked by its projects.json), a login
start (a LaunchAgent that runs it), and its hooks in Claude Code's and
Codex's settings. While there is any, it installs no hub and offers the
switch, full size the first time, then as a quiet bar after Not now.

At launch (`launchPlan` in `src/main/npmswitch.ts`): with nothing of the
npm board here, or once switched (switch.json says so, or the app's
service is installed) with only its traces left (its hooks, a login start
launchd has not loaded) and no board of npm's serving the data, the app
brings its own hub service up to this build; the traces are moved first,
as the switch moves them, without asking again, and switch.json keeps
what the first switch found (the board and its command, for the way
back). Only an npm board serving the data, one launchd starts, or a
person who never switched gets the offer, and no hub of the app's. The
app's own hub, of any version, is never the npm board. Codex's hooks are
moved whenever its hooks.json exists: an app started from the Finder has a
short PATH and may not find codex itself.

The person agrees once. The switch turns each login start off (booted
out, its file kept in the backup), stops the board, keeps a copy of the
data and the hook settings in `~/.ravenry/backups/switch-<when>/`, moves
the hooks to the app's copy with `ravenryd hook` beside them, records all
of it in `~/.ravenry/switch.json`, and starts the app's hub on the same
port. That hub then runs its one-time moves (each backed up, each safe to
run twice). Ravenry > Go Back to the npm Board undoes it: the app's hub
stops and its service goes, ideas.json is written again from
`pages/ideas/`, the hooks are the npm board's exact commands again, and a
login start is put back and loaded, which starts the board. A board that
was started by hand is left to start as before; the bar says the command.

The offer takes the first-launch place, the person's own sessions in the
sidebar beside it, and says what was found and what happens to each; the
steps tick as they are done, and the end counts what the app's hub shows
(`src/renderer/npmswitch.ts`). `node tools/npm-switch-shots.mjs
release/mac-arm64/Ravenry.app OUT` takes every screen, dark and light.
`node tools/npm-switch-test.mjs release/mac-arm64/Ravenry.app OUT` proves
the switch and the way back on macOS with the real npm board 0.4.0
installed from npm, run in throwaway HOMEs on spare ports, with
`tools/fake-launchctl.mjs` in place of launchd.

## Updates

From the GitHub Releases of this repository (electron-updater). macOS and
the AppImage download a new version in the background and install it when
the app quits, or at once from the menu (Ravenry > Check for Updates on
macOS, Help on Linux). A .deb does not update itself and says so there.
A Mac update needs a signed app: an unsigned build cannot update.

**A failed update is tried again.** When the new hub does not answer, the
service that ran before is loaded again, and the next launch (or the app
coming back to the front) tries the update again: app.log says `launch:
update to X, attempt N`. After 3 failures in a row it stops, and the window
says why, with Try again. The 30 s (60 s in 0.1.14, while its start-up record
is read on a real board) the new hub has to answer count from its
listen (it has 60 s to start listening), not from the bootstrap.

**An update never ends a session.** Sessions live in ravenryd, not in the
app. On the next launch the new version's ravenryd starts beside the old
one: new panes go to it, and the old one keeps its panes and exits once
they end (../../packages/protocol/PROTOCOL.md section 9). The hub service is
restarted onto the new version; ravenryd runs in its own process session
and the service leaves it alone (`AbandonProcessGroup`, `KillMode=process`).

## The release check

No build is called ready before `node tools/release-check.mjs APP --prev
OLD_APP_OR_ZIP [OUT]` passes on it (2026-11-07: three builds passed CI
and failed at once on the person's Mac). The release itself takes no
driver, so it is checked as it is first (step 0, `tools/package-check.mjs`
on APP: no test hooks, its fuses, its own daemon and a shell in it, none
of what an agent's launch names runs, debugging switches refused, its hub
answers as its service says), then the steps that look into the window
and click in it run on its test twin (`--driven TWIN`, default
release-test/mac-arm64/Ravenry.app), checked to be the same build
(build.json, ravenryd, hub) with the test hooks on. It runs the packaged
app as a Mac runs it: a copy outside ~/Documents, throwaway HOMEs, a daemons'
folder with a space in its path (as `~/Library/Application
Support/Ravenry/run` has), the hub service loaded into the real launchd
under a label of its own (`dev.ravenry.hub.test-<random>`, booted out at
the end; dev.ravenry.hub is never touched), and stand-ins for ps, lsof,
cmux, `open` and `claude`. Each step asserts on what the window shows:
cold launch (service, hub, daemon, a shell prompt within 2 s, `echo ok`
read back), New session, a session in cmux shown and then continued in
Ravenry, quit and reopen, an update from the build before (one hub on the
new version, the old folder kept until it answers, a prompt within 2 s)
and the npm switch and the way back (tools/npm-switch-test.mjs). The
first launch of a freshly installed copy pays macOS's first check of an
ad hoc signed app (about 2 s, once): it is measured against 3.5 s and
reported, not a gate, until the app is signed; every launch after it gates
at 2 s. New session gates at 2 s from the click to the stand-in's prompt
in the window. After an update, a pane of the build before's daemon,
started from a cmux tab (its panes inherit that tab's variables), with a
newer daemon already running and the old one draining, is one row within
3 s of the new hub answering, and opens in the middle on a click. It
writes OUT/release-check.json with each step's result and times.

A check that puts a copy of a Ravenry app on disk (an account's
Applications/Ravenry.app, a twin copied for a step, a mounted .dmg, an
unzipped release) runs it, and macOS lists every bundle it has run as an
app of its own: a copy left listed asks for the screen or the files under
its own name (2026-11-10: "Ravenry-electron-0.1.23 would like to record
this computer's screen and audio", from a copy in /private/tmp, with 245
copies listed). So every such check (release-check, relaunch-check,
package-check and first-run here; installcheck and relaunchcheck in
apps/macos) takes its copies out of LaunchServices' list with
`tools/launchservices.mjs`: `track()` on each folder it makes,
`removeTree()` instead of `fs.rmSync` (`lsregister -u` fails on a bundle
already removed), the same on exit, Ctrl+C and SIGTERM, and `checkLeft()`
at the end, which fails naming any copy of the run still listed. A copy
made by hand goes the same way: `node tools/launchservices.mjs --clean`.

A launch always ends with a working shell in front: the shells that were
open come back, else one opens in the last folder used, else the home
folder. The first-session screen is New session.

## Packaging

```sh
npm run pack                          # this machine: DMG and zip, or AppImage and .deb, and the test twin
npm run pack -- --dir                 # the unpacked app only (and the test twin)
npm run pack -- --mac --arch arm64,x64 --ravenryd DIR   # ravenryd-<platform>-<arch> from DIR
node tools/package-check.mjs release/Ravenry-<version>-mac-arm64.dmg
```

`scripts/pack.mjs` stages ravenryd (built here by
`scripts/build-ravenryd.sh` when it is for this machine: static on Linux,
macOS 13 or newer on the Mac, the app's version), the hub and
`build.json`, then runs electron-builder (`electron-builder.config.mjs`)
on a release build (`build.mjs --release`, checked to have no test hooks
before it is packed). For one architecture of this machine's platform it
then packs the test twin into release-test/, unpacked only: the same
stage with the test hooks on, for the tools that drive the window
(`--test-twin` in CI, `--no-test-twin` to skip it). The twin is never
published or installed.
`tools/package-check.mjs` checks a DMG, zip, AppImage, .deb or unpacked
app: what is inside (a release build, its fuses), then the app offscreen
with no driver beside an older ravenryd (its own daemon and a shell in
it, nothing an agent's launch names runs, debugging switches refused), the
hub service in dry-run mode in a throwaway HOME, and the hub run as that
service says. CI's release workflow (`.github/workflows/release.yml`),
run by hand only, builds every target on a machine of its own, checks
every artifact and, run on a `v*` tag (`gh workflow run release.yml --ref
v<version>`), uploads them to a draft release, never published by CI.

**The first run, timed.** `node tools/first-run.mjs APP [OUT] [--runs N]` (APP: a test twin, release-test/, which a script can drive)
opens a packaged app for the first time in a fresh throwaway HOME (a
project in ~/code and a stand-in Claude Code, `tools/stand-in-claude.sh`,
in ~/.local/bin, off the PATH as for an app started from the Finder),
starts the hub as its written service says the moment it appears, and
times the window, the first prompt of a new shell, and Start Claude on
the first-launch screen (hook offer accepted) until the session is in the
sidebar. It fails over 30 s (`--budget`); CI runs it on the Linux package.

**Signing (macOS).** With a Developer ID certificate (`CSC_LINK`,
`CSC_KEY_PASSWORD`) the app is signed with the hardened runtime, and with
an App Store Connect API key (`APPLE_API_KEY` as the .p8's path,
`APPLE_API_KEY_ID`, `APPLE_API_ISSUER`) or an Apple ID (`APPLE_ID`,
`APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`) it is notarized. Without a
certificate, on the maintainer's Mac, it is signed with the maintainer's
Apple Development identity when the keychain has it
(scripts/local-identity.mjs, read with `security find-identity` and never
changed): the designated requirement then names that certificate, the
same at every build, so macOS stops asking again for Documents and the
rest; every binary inside carries the same team, so library validation
stays on (build/entitlements.mac.plist). Not notarized: for that Mac only.
Anywhere else (CI, another Mac, `RAVENRY_LOCAL_IDENTITY=-`) it is signed
ad hoc and the build says UNSIGNED loudly: it runs on the machine that
built it, macOS blocks it after a download, and it cannot update itself.

## Layout

| Path | |
| --- | --- |
| `src/main/` | The main process: the window and menu, the daemon pipe, the hub feed, first-launch lookups. |
| `src/preload/` | The page's only door to the main process. |
| `src/renderer/` | The page: sidebar, tabs, terminal, panel, first launch. `model.ts` turns the hub's state into the sidebar (tested without a window). |
| `test/` | Unit tests (`npm test`). |
| `tools/` | The end-to-end smoke test, the packaged app's check, screenshots and the echo measurement, all offscreen. |
| `scripts/` | Packaging: `pack.mjs`, `build-ravenryd.sh`. |
| `build/` | electron-builder's resources (the Mac entitlements). |

## Shortcuts

| macOS | Linux | |
| --- | --- | --- |
| ⌘T | Ctrl+Shift+T | New shell |
| ⌘N | Ctrl+Shift+N | New window (the same daemon; it starts with a shell of its own) |
| ⌘⇧N | Ctrl+Shift+Alt+N | New session |
| ⌘⇧W | Ctrl+Shift+Alt+W | Close the window |
| ⌘F, ⌘G, ⌘⇧G | Ctrl+Shift+F, Ctrl+Shift+G, Ctrl+Shift+Alt+G | Find in the pane, next, previous (Aa for case, .* for a regular expression, Esc closes) |
| ⌘, | Ctrl+, | Settings (the terminal's font, theme, keys, bell) |
| ⌘W | Ctrl+Shift+W | Close the pane with the keyboard: a split's pane, else the tab (a shell ends, with everything it started) |
| ⌘D, ⌘⇧D | Ctrl+Shift+D, Ctrl+Shift+Alt+D | Split: a new shell beside, or under, the pane in front (one split per tab; more panes are tabs) |
| ⌘⌥← → ↑ ↓ | Ctrl+Alt+arrows | The other pane of the split |
| ⌘⇧Enter | Ctrl+Shift+Enter | The focused pane alone, and back |
| ⌘1 to ⌘9 | Alt+1 to Alt+9 | Go to a tab |
| Ctrl+Tab, ⌘⇧] | Ctrl+Tab | Next tab |
| ⌘⌥B | Ctrl+Shift+B | Show or hide the session panel |
| ⌘C, ⌘V | Ctrl+Shift+C, Ctrl+Shift+V | Copy, paste |

A tab can be split once (the picture ravenry-split.html, B1): an agent's
own pane (a dev server it started) opens beside the tab it came from,
without the keyboard; a tab dragged onto an edge of the pane in front
splits it there (the edge lights as the pointer nears); dragged onto
another tab, it moves there. Drag the divider to resize, double-click it
to even. Each pane of a split tab has a header; the one with the keyboard
a thin blue ring. The panel and the sidebar follow the pane with the
keyboard. Splits come back after a relaunch or an update.
`tools/split-test.mjs` checks each; the release check runs it on the test
twin (step 16).

## Keys in the terminal

The usual Mac terminal keys. xterm.js sends almost all
of them itself; the few it does otherwise are a table in
`src/renderer/terminal.ts` (MAC_CMD_SEND, MAC_OPT_SEND, MAC_CMD_ACT). No
app shortcut takes any of them while a terminal has focus.
`tools/keys-test.mjs` types every row into a pane that prints each byte it
gets, and checks the bytes; the release check runs it on the packaged app.

| Key (macOS) | The program gets | By |
| --- | --- | --- |
| ⌘← / ⌘→ | Ctrl-A `01` / Ctrl-E `05` (start / end of the line) | Ravenry |
| ⌘⌫ | Ctrl-U `15` (delete to the line start) | Ravenry |
| ⌥← / ⌥→ | ESC b `1b 62` / ESC f `1b 66` (a word back / on) | Ravenry |
| ⌥⌫ | ESC DEL `1b 7f` (delete a word) | xterm.js |
| Ctrl+← → ↑ ↓ | `CSI 1;5D` `1;5C` `1;5A` `1;5B` | xterm.js |
| ⇧← / ⇧→ | `CSI 1;2D` / `1;2C` | xterm.js |
| ⌥↑ / ⌥↓ | `CSI 1;3A` / `1;3B` | xterm.js |
| Home, End | `CSI H`, `CSI F` | xterm.js |
| PageUp, PageDown | `CSI 5~`, `CSI 6~` | xterm.js |
| ⇧Tab, Esc, Ctrl+O, Ctrl+R, Ctrl+C | `CSI Z`, `1b`, `0f`, `12`, `03` (Claude Code's own keys) | xterm.js |
| ⇧Enter | LF `0a`, Ctrl+J: a newline in Claude Code and Codex (Enter is CR `0d`) | Ravenry |
| ⌥Enter | ESC CR `1b 0d` (Claude Code's newline too) | xterm.js |
| ⌘V | the clipboard, as one paste through the daemon | Ravenry |
| ⌘C, ⌘A | copy the selection, select everything; nothing is typed | Ravenry |
| ⌘K | clears the scrollback; nothing is typed | Ravenry |
| ⌘Home / ⌘End | the top / the bottom of the scrollback; nothing is typed | Ravenry |
| ⌘= / ⌘- / ⌘0 | the terminal's text bigger / smaller / back to 13 pt (the rest of the window stays; kept across launches) | Ravenry |
| ⌘click on a link | opens it: an OSC 8 link or a URL in the text, `http`, `https` or `file` only, nothing typed | Ravenry |
| a file dropped on the terminal | its path, quoted for a shell, as one paste | Ravenry |

A right click opens the system's own menu: Open Link and Copy Link over a
link, Copy (off with no selection), Paste, Select All, Copy Path (the
pane's folder), Find, Clear, Split Right and Split Down. Closing a shell
that runs something asks first (Cancel is the default; "Don't ask again"
turns the setting off); an idle one closes at once. A bell flashes the
pane (the setting: visual, sound or off), leaves a small bell on a tab not
on screen until it is opened, and bounces the Dock when Ravenry is not in
front. The terminals follow the Settings window (docs/SETTINGS.md): font,
size (⌘= and ⌘- write it), theme, cursor, Option as Meta (one side or
both), copy on select, scrollback (at most the daemon's 10,000 lines).
`tools/features-test.mjs` checks these; the release check runs it on the
test twin (step 17).

A pane keeps where its view stood when another tab comes to the front,
and the window comes back at the size and place it was left (on a screen
that is still there). `tools/basics-test.mjs` checks these in the app; the
release check runs it on the test twin (step 14).

Option is not Meta (xterm.js's `macOptionIsMeta` stays off): ⌥ with a
letter types that keyboard's character, as on a French keyboard's
{ } | ~ [ ]. Ctrl+← and Ctrl+→ are Mission Control's on a Mac unless
turned off in System Settings > Keyboard > Keyboard Shortcuts; macOS keeps
them from every terminal.

## Checks

```sh
npm run typecheck && npm test
RAVENRYD=../../daemon/ravenryd npm run smoke          # the app end to end, offscreen
RAVENRYD=../../daemon/ravenryd npm run shots -- out   # screenshots and keystroke echo
RAVENRYD=../../daemon/ravenryd node tools/checkpoint-shots.mjs out   # the checkpoint cards, from real checkpoints
RAVENRYD=<new build> RAVENRYD_OLD=<older build> node tools/machines-shots.mjs out   # the Machines page, from real installs behind a fake ssh
RAVENRYD=../../daemon/ravenryd node tools/pages-test.mjs out [light|dark]   # the pages, end to end, and every frame of their picture
RAVENRYD=../../daemon/ravenryd node tools/phase2-shots.mjs out   # the Phase 2 screens in dark and light, from stand-in agents in real panes
RAVENRYD=../../daemon/ravenryd node tools/outside-shots.mjs out  # a session in cmux (live, refused, ended) and the brief's fold, dark and light
```

The smoke test and the screenshots never put a window on screen: the
window renders offscreen and is captured. They run with a throwaway HOME,
app data folder and daemon runtime folder, and the screenshots use a demo
board (`tools/demo-hub.mjs`) whose projects are made up.
