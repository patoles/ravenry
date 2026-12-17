# The clean context hand-off

Around half context, a long session used to need asking to "sum up and
continue in a new session". This automates it, and hands off only at a clean point: the task
finished, the work committed, nothing running.

## How it works

1. **Queued.** The context bar has an orange tick at the clean-point line
   (50% unless changed in Settings, below). Once a session passes it,
   its project shows the blue flag "Hand-off after this task" and the sheet
   shows the four clean-point checks. Nothing happens to the session yet.
2. **Requested.** At the session's next stop (the end of a Claude turn), the
   Stop hook `hooks/handoff-stop.mjs` blocks the stop once and tells Claude:
   if you are mid-task or have background agents or tests running, reply
   `Hand-off deferred: not at a clean point.` and carry on; otherwise write
   the hand-off, commit, and say so in one line. Waiting on the user's
   answer is a clean point: the hand-off puts the open question in its
   `Open items:` so the fresh session asks it again. After a deferral the
   hook stays quiet until something changes (Deferrals, below), then asks
   again, until the hand-off is written.
3. **Written.** Claude adds a dated bullet at the top of the `## Hand-off`
   section of the project's BRIEF.md: a headline under 80 characters saying
   what changed for the person (no session names or ids), with `State:`,
   `Next step:`, `Open items:` and `Key files:` sub-bullets, and commits.
   The hand-off card shows the bullet's first useful sentence, two lines at
   most (`server/handoffline.mjs`), whatever the session wrote. Without a
   BRIEF.md it writes `HANDOFF.md` at the repo root (`HANDOFF-<project>.md`
   when two projects share that folder). Either the hook (at the stop after)
   or the board (once the session is at rest) sees the section change.
4. **Resumed.** The board opens a NEW tab in the same cmux workspace, next
   to the old one, not focused, in the session's folder, running
   `claude 'Read the Hand-off section of BRIEF.md and continue from it.'`.
   It does this once per hand-off: the marker records `resumeStartedAt`
   before cmux is asked for anything, so restarts and later ticks never open
   a second tab. The old session reads "Handed off" on the board, not as a
   hand-back, and is ended once the fresh one has started (The old session,
   below).

**Ceiling.** Past the ceiling (70% unless changed) the hook's wording changes: do not start the next
step, finish or safely stop the one in hand, commit (a work-in-progress
commit is fine) and hand off now, before Claude Code compacts the session.

**Off.** With "Hand off automatically" off in Settings (`handoffEnabled:
false`) no line asks on its own: the hook treats the threshold and ceiling
as never reached, the board shows no tick and no queued hand-off, and a
session queued by the line before it was turned off is not asked either.
Hand off now still works.

**Deferrals.** A session waiting on agents or on the user stops often (each
task notification, each new turn), and the hook used to ask at nearly every
one. Now a deferral holds the ask back. The hook records one (`deferredAt`,
`deferredOver`, `deferrals` in the marker) at the first stop after an ask
that did not bring the hand-off: Claude's last message starts with the
DEFERRED line, or the stop comes with `stop_hook_active` (Claude carried on
and stopped again; past the ceiling the words offer no deferral line, so
this is how a ceiling ask is deferred). Once per ask, so a later stop that
still shows the DEFERRED line never pushes it on. Until one of these, it
asks nothing and the board shows "deferred at 14:02; asks again after your
next message or at 14:12":

- a prompt the user typed since the deferral. For Claude Code that is a
  `user` record in the transcript's tail that is not meta, not a
  subagent's, not a tool result, not Claude Code's own wrapped text (a
  `<task-notification>`, a command, a system reminder), not
  `[Request interrupted by user]`, and not the hook's own reason (it
  carries the tag). For Codex it is the rollout's newest user message that
  is not Codex's own (`<hook_prompt>`, the hook's reason fed back, among
  them), from `server/codexrollout.mjs`. Background work still running
  keeps it queued as before, and it asks once that work is done;
- Hand off now pressed since (`manualAt` after `deferredAt`);
- the context crossed the ceiling since (the deferral was taken below it),
  so the ceiling ask fires on the first stop past it; a deferral taken past
  the ceiling holds there too;
- 10 minutes since the deferral.

**Hand off now.** The sheet's button asks for a hand-off whatever the
context, and whether or not hand-off is on: it writes a request marker the hook acts on at the session's next
stop, with the same clean-point rule, even inside a deferral's 10 minutes. A session sitting idle at its prompt
has no next stop until it gets a message, so on a session at rest the hub acts at once
(`server/handoffnow.mjs`, every entry point: the Mac panel, a row's menu, the Sessions page, the board, the phone):

- its hand-off is already written (a new dated bullet in the Hand-off section that its own transcript wrote
  since the person's last prompt, as when the person asked for it in the chat): the marker is `written` at
  once and the fresh session starts as for any written hand-off;
- otherwise, in a tab on this Mac the board types into (a Ravenry pane, cmux, iTerm2, Rex), the hub types
  the hook's own request (the tagged reason a stop would get) at the session's prompt and records the ask
  as the hook does (`requested`, the section's base, `askedBy: board`), so the stop that ends that turn
  finds the hand-off. Only after a fresh read shows the assistant at its prompt: never while it works, has a
  dialog open or background agents running, or has typed text in its input box (Claude Code's dim
  suggestion is typed over only when a styled read is sure of it; a press in a terminal with no styled
  read, iTerm2 or Rex, makes sure as a message from the board does, with the probe; the tick never probes).

A shell or a monitor left running in the background (a dev server, a log tail) holds back neither this nor
the hook's stop when the hand-off was asked for by hand: the person sees no task there and it may never end
(2026-11-24: Hand off now pressed on a session at rest waited "(it is working)" because its last stop listed
a dev server; the hook declined at every stop for the same reason). The stop's event record names the
kinds still running (`background_kinds`), and the request's words ask to name the server in the hand-off.
An agent or any other kind still holds it.

A request that waits is never silent and never waits for a stop that may not come. The marker records why
(`wait: { code, why, at }`, `handoffnow.WAITS`), the board's view words it as `handoff.waits`
(shared/strings `session.handOffWaits.<code>`: "Waits until Claude finishes its turn, then it hands off.",
"Waits until you answer the choice open in it...", "Waits until you send or clear the text typed in its
prompt..."), and the board's card, the phone, the toast and the Mac panel's tooltip show it. The hub's tick
takes up a request by hand that still waits (`handoffnow.waiting`: queued, or asked and put off with the
hook's hold over) on a session now at rest, at most every 5 s, and runs the press's path again (`by:
'tick'`, the press's time kept): a turn that ends, a dialog answered, agents done or the typed text cleared
deliver it with no message from the person. Another machine and a tab the board cannot type into wait for
the next stop, and say so.

The answer of `POST /api/handoff` carries `delivered` (`written`, `now` or `next stop`), `why` and `wait`
when it waits, and `say`, the words every client shows.

**A session asks for its own fresh session** (2026-12-16: an MCP server connected mid-session, whose tools load
only when a session starts; the session wrote its hand-off and asked the person to start a new session by hand).
When a session needs a fresh one (tools or MCP servers that load only at start, a setting that applies at start,
a clean context), it writes the hand-off, commits and runs `ravenry handoff` from its own pane, `--why TEXT`
optional (`server/handoffnow.mjs selfRequest`, `POST /api/desk/handoff`; the guide `ravenry skill` says so and
never to ask the person). It does what Hand off now does for that session, except that the session runs it inside
its own turn, so the fresh session never starts before that turn ends. Both cases record the request as Hand off
now does on a session that works (`queued`, `manualAt`, and `selfAt`, `selfWhy`), and the Stop hook decides at the
end of the turn (the hub's tick once the session is at rest, for a stop the hook did not see):

- its hand-off already written (a new dated bullet in the Hand-off section that its own transcript wrote since
  the person's last prompt): the request is queued from that prompt, so the stop that ends the turn finds it
  written while queued, the marker is `written` and the fresh session starts as for any written hand-off; the
  old one ends once the fresh one has taken its first turn (The old session, below). The command answers that it
  is written and to end the turn in one line.
- not written yet: the command answers with the hook's own words to write it now (the same format, with no
  deferral line: the session chose the moment), and the request is queued from now. Written in that turn, the
  stop finds it; still missing, the stop asks for it in the same words.

Refused outside a Ravenry pane by the command itself, and by the hub from any pane that is not a session's on
the board (403), as `ravenry next` is. The hand-off card shows "Asked for by the session" and, with `--why`, "It
asked for a fresh session: <why>." `hub/tools/handoff-self-e2e.mjs` drives it on a test board and daemon.

## The old session

Once the fresh session has started, the old one ends and its tab closes
(2026-11-29: an old session left open idled for ever, still listed as
running, and kept its stray background shells alive). The hub does it
(`server/handoffend.mjs` decides, `server/index.mjs endOldSessions` acts),
for every assistant that hands off (Claude Code, Codex, OpenCode,
Antigravity CLI), however the fresh session started (the board, or the old
session itself):

- **Started** means the fresh session has taken its first turn, by its hook
  events: its prompt went in and its turn ended (a `Stop`), or it finished a
  tool call in that turn (reading the hand-off is its first). Asked for a
  terminal, or seen on screen, is not enough.
- **At rest.** Never while the old session is mid-turn or shows a dialog,
  and never over text typed in its prompt (Claude Code's own dim suggestion
  does not count): it waits, and the card says what for ("The old session
  closes once its prompt is empty...").
- **Ending** is Move here's: SIGTERM to every process on the old session's
  id, so the assistant saves its transcript and takes its child processes
  with it, SIGKILL after 5 s only if one is still there; then its tab closes
  (a Ravenry pane: every process left in it). Never the fresh session's tab
  or process. A Reopen record is kept (Sessions, Recently closed).
- **Never ended** when the fresh session did not start (`resumeError`, its
  tab asking a question: the card says "This session stays open."), when it
  takes no first turn within 10 minutes (`MC_FIRST_TURN_MS`) or ends before
  one, or when the person went back to the old session (a prompt after its
  hand-off was written). Those are kept as before, and the card says why:
  "The old session stays open: ...". Hand-offs older than 6 hours are left
  as they are.
- **Once.** The marker records `oldEndingAt` before anything is signalled,
  then `oldEndedAt` (with `oldEnded`: the pids, their signal, the tab, the
  fresh session and its first turn) or `oldKeptAt` and `oldKeptWhy`. A
  restart or a second board never acts on it again.
- **On the board** the hand-off card reads "Handed off, ended. A fresh
  session picked it up from BRIEF.md at 14:02, and the old one was closed.",
  and the Hand-backs line adds "The old session was closed." The project
  keeps saying it (`handoffRecent`) after the old session has left the board.
- A test board ends only the sessions `MC_CLOSE_ALLOW` names, as Close idle
  sessions does. `hub/tools/handoff-end-e2e.mjs` drives it.

## Where the hand-off lands

The hub never moves anyone's screen: it opens the fresh session's tab next
to the old one (a cmux tab is not focused, a Ravenry pane is shown by no
window yet) and records it in the marker (`resumeSurfaceId`, then
`resumeSessionId` once seen). The board's state gives every session that
handed off `freshSurface` and `freshSession`, and each client moves what it
shows from the old session to its fresh one as soon as the fresh one is on
the board, however the hand-off started (Hand off now, the hook, the
phone, the command line):

- **The Mac app** (`Board.followHandOffs`): the fresh session's tab opens
  right after the old one's when the window has that. When the old session
  is what the window shows (its tab or its view in front), the window
  moves to the fresh one: its tab in front, its row lit, the panel on it.
  A window showing anything else (another session, another project, a
  shell, a page) keeps it: a hand-off never takes the front from what the
  person is on. Once per hand-off: the old session picked again stays.
  Hand-offs already done when the window opened never move it.
- **The board** (`hub/public/app.js selectedSession`, also the phone apps'
  home): the sheet that showed the old session, chosen or as the
  project's primary, moves to the fresh one; while the fresh one starts
  (named, not failed, up to 30 s) it shows the project's primary.
- **A chat open on the Desk** (the Mac's panel, `DeskView.followHandOff`,
  from the Desk or a project's page; the phone and web Desk's chat,
  `hub/public/app.js deskChatFollow`): the old session's chat becomes
  its fresh session's as soon as the Desk lists the fresh one, on the
  same tab, with the words typed and not sent and the files added. The
  fresh session's id and tab are kept from when the board listed the old
  one, so a fresh session that shows only after the old one left the
  board is still followed; meanwhile the Mac's panel never says the old
  one has ended (up to 2 minutes). "This session has ended" is only for
  a session that ended with no fresh session. Once per hand-off: the old
  chat opened again stays.

The Electron app (`apps/desktop`, frozen) has its own renderer and does not
follow a hand-off.

**Its name.** An assistant names a conversation after its first message,
and the fresh session's is the board's "Read the Hand-off section of ...",
so every fresh session was called something like "HANDOFF.md hand-off
section". The hub names it after the work instead
(`hub/server/sessiontopic.mjs`, FEATURES SESS-058): its own rename, else
its piece of work, else the newest entry in the Hand-off section it was
told to read (a session that handed off keeps its own hand-off, the newest
entry up to its last activity), else the brief's Goal, each made a short
name of a few words that says what the work is, not its status ("Paddle
Billing", "Pipeline board by batch": no label before a colon, no "Your",
no verb or status tail, at most 32 characters in whole words). The Hand-off log is the chain: each session that hands off
adds its dated entry at the top, so no marker is needed, and sessions
started before this rule are named the same way.

## Plans and hand-offs

A plan (docs/BRIEF-FORMAT.md, Plans) lives in the brief, so it survives a
hand-off: the fresh session reads it where the old one left it. The rules a
session runs a plan by are in the start prompt the board sends and in the
plan's own `Rules:` line:

- Work the steps in order, from the first step not marked `[x]` or `[-]`.
- Tick a step `[x]` only after a `- Proof: <evidence> (HH:MM)` line under it
  that holds real evidence: a command and its result, a number, or the path
  of a screenshot the session looked at.
- At a Branch, mark the arm the work answered `[x]` with its evidence and the
  others `[-]`.
- At a Gate, or at any outcome the plan did not foresee, mark the step `[?]`,
  write `- Question:` and `- Choices: a | b` under it and a Log line, then stop
  and end the turn with the question. Never skip a gate, never answer one.
- After a hand-off, read the plan first and carry on from the first step not
  ticked.

When the board opens the fresh session for a project whose brief has a
running plan, its prompt adds: "The brief has a running plan, "<title>",
under ## Plan: read it first and carry on from the first step not ticked, by
the rules written in it." (with ", and the References listed under its Goal"
after "read it first" when the plan has References, the files the user
attached while planning) and the board writes "Picked up after a hand-off
at step N" into the plan's Log, N being the first step not ticked. The Plan
card and the full plan show that line where the fresh session took over.

## What the hook checks by itself

The hook never blocks a stop when:

- `stop_hook_active` is set (Claude is already answering a stop hook), so it
  can never loop;
- `background_tasks` (Stop hook input) lists a task still running, or
  `session_crons` lists a scheduled loop. Claude Code lists only tasks it
  holds as `running` or `pending` (`{ id, type, status, description,
  agent_type | command }`), but a long session can keep finished ones listed
  for hours, so `server/tasks.mjs` drops a task whose finished notification
  is in the session's transcript, and Claude Code's own housekeeping
  (`dream`, `auto-mode scan`, `memory import`). A shell or a monitor counts
  only while something waits on it: the session's own transcript started it
  (a monitor by a Monitor call), or a subagent the same list still holds as
  running started it. One a finished subagent left behind, or one named
  nowhere the check reads, is not running (docs/STATE-RULES.md). Any
  other status counts as not running, so an unknown word can never hold a
  hand-off back. The events hook logs each list it gets (ids, types and
  statuses only) to `~/.ravenry/logs/background-tasks.jsonl`;
- Claude deferred and nothing has changed since (Deferrals, above);
- the hand-off for this session is already written.

A last message that ends on a question does not hold it back: the hand-off
carries the question.

Everything else (mid-task or not) is Claude's call, because only Claude
knows. The board's four checks are a picture of the same thing: past the
line, the session not working, `git status` showing no tracked changes in
its folder (untracked files are ignored, since shared trees always hold
some), and no background agents on its screen.

Below the line, with nothing requested, the hook reads only the tail of the
transcript and exits 0 with no output: about 40 ms on a 176 MB transcript.
Any error also exits 0 silently, so a broken hook can never stop a session.

**Written while still queued.** A session can write its hand-off before
any stop was a clean point (the user asked it by hand, or tasks kept it
queued). The hook takes a fresh base at every queued stop, so the section
hash cannot show it. Instead a queued marker counts as written when the
section's newest bullet is dated at or after the minute it was queued and
the session's own transcript wrote to the hand-off file since then; the
hook checks at the next stop, the board once the session is at rest. If a
fresh session is already open in the same cmux workspace (started after
the queue, first prompt "Read the Hand-off section of"), the board marks
the hand-off resumed on it (`resumedBy: "found"`) instead of opening a
second one. A session chosen on the Sessions card moves to the fresh one
when it hands off, and the card lists sessions newest first, handed-off
ones last.

**Starting the fresh session** (2026-11-15: oh-my-zsh asked "Would you like
to update? [Y/n]" while the board typed the command, and ate it). The board
never types into a shell that may not be ready (`server/launch.mjs`). Where
the terminal can open a tab with a program (a Ravenry pane, a Rex window,
an iTerm2 tab), the assistant is that program: its absolute path, found on
the PATH the old session ran with (the hook records it at SessionStart in
`~/.ravenry/sessionenv/<session_id>.json`), started by a `zsh -f` that reads
no startup file and becomes the person's login shell, in the same folder,
when the assistant exits. Where it cannot (cmux, a pane on another
machine, an assistant the board did not find), the tab opens with its
shell and the command is typed once the screen shows a quiet prompt; a
screen that asks something ([Y/n], (y/n), a line ending in "?") is never
answered and gets nothing typed. The hand-off becomes `resumed` only once
the fresh session is seen: a session that started in the new tab (its hook
events), one with the hand-off's first prompt, or the assistant drawn on
the tab's screen. Not seen within 20 s, or not started at all, it gets a
`resumeError` in plain words ("The fresh session didn't start: the
terminal was asking something. Retry, or copy the command."), the question
the tab asks (`resumeQuestion`) and the command to run (`resumeCommand`).
The board's hand-off card and the Mac app's panel show it with Retry (the
same start, by hand) and Copy command.

## Markers

`~/.ravenry/handoffs/<session_id>.json`, one per session, written
atomically. `state` moves `queued -> requested -> written -> resumed`, and
`history` records each change with its time. Other fields: `pct`, `tokens`,
`handoffFile`, `handoffBase` (a hash of the Hand-off section at the moment
of the request; the hand-off counts as written when the section changes from
it, so a note added to the brief does not), `workspaceId` and `surfaceId`
(from cmux's `CMUX_WORKSPACE_ID` and `CMUX_SURFACE_ID`, which Claude Code
passes to its hooks), `manualAt`, `asks`, `lastCheck`, `deferredAt`,
`deferredOver` (the deferral was taken past the ceiling), `deferrals`,
`resumedAt`,
`resumeSurfaceRef`, `resumeError`, `resumeLaunchedAt` (the start the board
waits to see), `resumeHow` (`program` or `typed`), `resumeCommand`,
`resumeQuestion`, `resumedBy` (`seen`, `screen`, `found`), `selfAt` and `selfWhy` (the session asked with
`ravenry handoff`, and its `--why`). Delete a marker
to forget a hand-off.

## Settings

The gear in the board's top bar opens Settings
([docs/design/HandoffSettings.dc.html](design/HandoffSettings.dc.html),
variant A, plus the on/off switch): "Hand off automatically", one track with
an orange thumb for the clean-point line and a red one for the ceiling
(drag them, or step by 5 with minus and plus; each shows its tokens), the
200k | 1M context window and "Open a fresh session after a hand-off". Every
change saves at once; the footer says "Saved. Applies at each session's next
stop." or, in red, what failed (the control goes back to the stored value).
Both values run 10 to 95, and the ceiling stays at least 5 points above the
line: the thumb stops there, the button that would cross greys out, and an
orange line says why. Neither value pushes the other. A signed-in phone may
change these too.

`GET /api/settings/handoff` reads them; `POST /api/settings/handoff` takes
any of the five keys below except `handoffCommand`, with the board's write
guards (the `X-Ravenry` header and the Origin check). It refuses
anything else with 400 and leaves the file as it is: an unknown key, a
wrong type, a value out of range, a window other than 200000 or 1000000,
or a pair less than 5 points apart. It writes only the keys it was sent,
atomically (temp file and rename), after copying projects.json to
`projects.json.bak-YYYYMMDD-HHMMSS` beside it, at most once every 10
minutes so a round of clicks leaves one backup from before it. The hook
reads the file at every stop, so a change applies at each session's next
stop; the board picks it up at once.

They live in the `settings` of `~/.ravenry/projects.json`:

| Setting | Default | |
| --- | --- | --- |
| `handoffEnabled` | true | false: no session is asked on its own; Hand off now still works. |
| `contextWindow` | 1000000 | The transcript does not record the window. |
| `handoffThreshold` | 50 | Percent. The tick on the bar. |
| `handoffCeiling` | 70 | Percent. "Hand off now" wording. |
| `handoffAutoStart` | true | false: the sheet offers "Start fresh session" instead. |
| `handoffCommand` | `claude` | What the fresh tab runs; the prompt is appended as one quoted argument. |

## Install

One command installs both of Ravenry's hooks, this Stop hook and the
board's events hook (docs/STATE-RULES.md, "Events first, screen second"),
into `~/.claude/settings.json`:

```sh
node tools/install-hook.mjs            # install (or point at this Node/repo again)
node tools/install-hook.mjs --dry-run  # say what would change, write nothing
node tools/install-hook.mjs --remove   # take both out
node tools/install-hook.mjs --settings <file>   # work on another settings file
```

It backs the file up first (`settings.json.bak-<time>`), is idempotent, and
touches only entries that run `ravenry/hooks/handoff-stop.mjs` or
`ravenry/hooks/events.mjs`, or the same scripts under the pre-rename path
`mission-control/hooks/`, which it rewrites in place (a second copy of a
script on the same event is dropped); every other hook (Agent Flow's
included) and setting stays as it is. The entries it writes look like this (the
events hook gets the same entry on SessionStart, SessionEnd,
UserPromptSubmit, Notification and Stop, with `"timeout": 5`):

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "/Users/you/.nvm/versions/node/v22.22.0/bin/node /Users/you/projects/ravenry/hooks/handoff-stop.mjs",
            "timeout": 10
          }
        ]
      }
    ]
  }
}
```

Stop hooks take no matcher. `timeout` is in seconds; the hook normally
finishes in well under one. The node path is absolute because hooks do not
load the shell's nvm setup. A new session always picks the hook up; `/hooks`
in a running session shows whether that one has. The board must
be running for the fresh session to start; the hook and the hand-off itself
work without it.

## Tests

- `node tools/handoff-hook-test.mjs [<real transcript>]` pipes crafted Stop
  input into the hook against a throwaway RAVENRY_HOME under `.tmp/`: below the
  line, past it, stop_hook_active, asking again, written, a note that is not
  a hand-off, ceiling, manual request, background task, a question (asks),
  deferrals (a task-notification stop, a tool result, the hook's own reason
  and an interrupt hold; a new prompt asks, after any running shell; 11
  minutes asks; Hand off now asks inside the cooldown; the first stop past
  the ceiling asks, then the cooldown holds there; Codex's `<hook_prompt>`
  holds and its typed prompt asks), no brief,
  hand-off off (past the line, past the ceiling, a manual request, a
  session queued before it was turned off), the line moved to 60, garbage
  input, and the speed on a copy of a real transcript.
- `node tools/handoff-now-test.mjs` replays Hand off now on a session at rest with a stand-in pane: written
  since its last prompt (counted as written), not written (the request typed, then the real hook's stop
  finds the hand-off), a hand-off from before the last prompt, a suggestion typed over, and every refusal
  (working, a dialog, background agents, typed text, a shell, no tab to type into, another machine, a failed
  typing) with its wait code; a dev server left running at the last stop (the board's check, the hook's,
  the event record's kinds); which requests the tick takes up again; queued while working, then delivered by
  the tick at rest; put off, then asked again once the hold is over. `node tools/handoff-now-e2e.mjs` runs
  the same through the hub's `POST /api/handoff` with four sessions in panes of a throwaway ravenryd running
  `tools/fake-claude.mjs` (RAVENRYD_BIN, else `../daemon/ravenryd`), including text typed in a prompt that
  waits, shows why on the board, and is delivered by the tick once cleared, and a session the board shows
  working from a dev server alone, asked at once.
- `node tools/handoff-e2e.mjs docs/shots/phase-c` runs the whole loop on a
  scratch cmux workspace it creates (`mc-test-handoff`, never focused) and
  closes, with a test server on :4601 that reads only a scratch registry,
  fake transcripts and a fake brief. The fresh tab runs `printf` instead of
  `claude`, so no real session starts.

## Known limits

- "Mid-task" is Claude's judgement. The hook can only see background tasks
  and scheduled loops.
- A prompt older than the transcript's last 16 MB (or the rollout's last
  768 KB) is not seen; the 10 minutes still end the deferral.
- A session at rest when its context crosses the line (or when "Hand off
  now" is pressed) waits for its next stop, which needs a message.
- An old session whose tab Ravenry cannot read waits until it can; one on
  another machine is ended by closing its Ravenry pane there.
