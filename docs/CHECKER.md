# The checker (phase 2 design note, 2026-11-29; steps 1 to 6 built)

The person's direction (docs/DIRECTION.md in the ravenry repo): "Evidence comes
from a checker, never from the worker. The done-when checks are frozen when
the work starts. Each check gets its own proof, and the screen shows what was
not proven. Only the person accepts." Phase 2: "A separate checker session
runs the done-when checks and produces typed proofs: a picture through
`ravenry shot`, a driven flow, a test run before and after, a measured
number. It shows what is unproven. Accept and roll back go through
worktrees."

Measure: the person uses it daily. Every Desk call is answerable in place on the
Mac and the phone, without the terminal.

Decisions are marked **[mine]** (made here, with the reason) or
**[person]** (taste or risk). The person decided every one of those on
2026-11-29: they are collected, as decided, at the end.

## What is there today

- A piece of work (hub/server/works.mjs) has done-when checks frozen at start
  in plan-gates.json (gates.mjs `freezeChecks`, `checks`). `judge()` calls a
  check proven when the step is ticked `[x]` with a `Proof:` line, which the
  **worker** writes in BRIEF.md (planfmt.mjs `proofKind` guesses shot, test or
  text from the words).
- State `ready` = every frozen check proven by those lines and no session
  works. `accept()` (person-only route, person.mjs) records the Accept;
  `reopen()` forgets it. Neither touches git.
- Worktrees exist per session (hub/server/worktrees.mjs: `create`, `merge`
  fast-forward or merge commit, `unmerge` with `reset --keep`, `discard`),
  used today by the review pane, not by pieces of work.
- The daemon has the tools a checker needs: `ravenry shot`, `frames`,
  `send`/`settle`/`wait` (driving a TUI), `lease` (one driver per pane),
  `fixture`/`replay`, `files`. `ravenry checks` and `ravenry next` show how a
  command is bound to the pane it came from (refused from any other pane).

## 1. When the checker starts **[mine]**

- **Once per piece of work, when its worker says done**, not per check as
  each is ticked. Trigger: the moment works.mjs would today say `ready`
  (every frozen check ticked, no session of it working). The state becomes
  `checking` instead. Reason: the worker's tree is still moving while it
  works; a check run mid-work proves a commit that will not be accepted, and
  costs a model run each time.
- **Check now** on a Moving piece of work (Mac and phone) starts it early,
  for a worker that never ticks, or for the person's own impatience.
- **Check again** on one check re-runs only that check from its recorded
  method (no model needed for test and number kinds, see 5).
- Commits only. The checker checks the worker branch's head commit. If the
  worker's tree has uncommitted changes, the checker does not start; the hub
  types one line into the worker: "Commit your work; the checker checks
  commits." Reason: a proof must name the exact code it proved, and Accept
  merges a commit, not a folder.
- One checker at a time per machine; others queue and say so on their card
  ("Waits for the checker, 1 ahead"). Reason: the person's Mac runs their own
  sessions too; parallel checkers would fight for ports, CPU and the
  simulator.

## 2. What it can touch **[mine]**

- Its own **detached worktree at the checked commit**:
  `git worktree add --detach <repo>-check-<workid> <sha>` (a new
  `worktrees.checkout()` beside `create`). It may build, install and write
  inside that folder; the folder is removed after the run. The worker's
  folder is never its cwd.
- **No writes to the worker's tree**, enforced three ways, not by the prompt:
  1. The checker session runs with read and run tools only (Claude Code
     `--allowedTools` "Read Glob Grep Bash", no Edit or Write), in print
     mode (`claude -p --output-format stream-json`) inside a ravenryd pane
     labelled `role=checker work=<id>`, so Trace shows it.
  2. `ravenry hook` (PreToolUse) refuses a Bash command whose cwd or
     arguments resolve inside the worker's folder or the main tree
     (daemon/cmd/ravenryd/hook.go, the pane's label tells it the role).
  3. ravenryd refuses `send`, `settle` and `lease` from a checker pane into
     the worker's panes.
- Its own ports: the hub hands it `RAVENRY_CHECK_PORT` (a free range), so a
  dev server it starts never takes the port of the person's running app or the
  worker's.
- It gets a **fresh context**: the frozen checks, the plan's outcome and
  limits, the diff stat (base..head) and the project's own test and run
  commands. Not the worker's transcript, not its Proof lines. Reason: a
  checker that reads the worker's reasoning confirms it.

## 3. Proof kinds and the typed record **[mine]**

Each proof is one JSON record, bound to one frozen check and one commit:

```json
{
  "id": "pf3k2m7q9",
  "work": "w1a2b3c4d5e6f7a8",
  "check": "0|Settings opens from the phone's Projects tab",
  "kind": "flow",
  "verdict": "failed",
  "reason": "Step 3 of 3: no Settings row, the screen stayed on Projects",
  "commit": "3f9c2a1...", "branch": "ravenry/settings-screen",
  "base": "a41c09e...",
  "method": { "cmd": "node flows/settings-from-projects.mjs", "cwd": ".", "env": ["RAVENRY_CHECK_PORT"], "timeoutS": 120 },
  "run": { "exit": 1, "seconds": 4.2, "output": "out/pf3k2m7q9.log", "outputBytes": 18342 },
  "pictures": ["pics/pf3k2m7q9-end.png"],
  "flow": { "steps": [ {"text": "Open the app at 412 x 915", "ok": true}, {"text": "Tap Projects", "ok": true}, {"text": "Tap Settings", "ok": false, "saw": "no Settings row"} ] },
  "startedAt": "2026-11-29T13:06:02Z", "endedAt": "2026-11-29T13:06:06Z",
  "by": { "role": "checker", "surface": "s7", "model": "<model id>", "run": "cr4" },
  "history": []
}
```

Per kind, what makes it proven (and what the record adds):

| Kind | How the checker proves it | Extra fields | Proven when |
|---|---|---|---|
| picture | `ravenry shot PANE` for a TUI; a headless browser for a web page (412 x 915 and 1280 x 800); the Mac app's own picture route (its self-test screens) for native screens | `pictures`, `compare` (the approved picture or the base commit's shot, when there is one), the checker's one-line reading | the checker says it matches the check's words, the picture is attached, and the person sees it on the card |
| flow | a script it writes and runs: Playwright for the hub page and phone web, `ravenry send/settle/wait` for a TUI, the app's sidetest driver for the Mac | `flow.steps` with each step's result and what it saw, `pictures` of the last screen, `frames` when the screen moves | every step passed and the final assertion held; the exit code agrees with the log |
| test (before and after) | the same test command at `base` and at `commit`, each in its own checkout | `tests.before {passed, failed, names}`, `tests.after {...}`, `flipped` (fail to pass), `broke` (pass to fail) | after has 0 failures in the named tests, nothing broke, and both runs really ran (a count above 0 and an exit code that matches) |
| number | a command that measures, run n times (3 by default) | `number {value, unit, limit, op, runs[], median, conditions}` | the median (or the stated worst case, as the check's words say) meets the limit |
| by hand | none: the checker writes what to do and what to look at | `ask` (one or two lines the person can do with the phone in hand) | the person presses Proven by me (with an optional note or photo) |

Rules taken from the research (ravenry repo docs/COMPETITORS.md, Checkers):

- "Never ran" is failed, not proven: 0 tests found, an empty log or a log
  that says passed with a non-zero exit all fail.
- Skipped is never proven.
- A proof is **stale** once the branch moves past its commit. Accept then
  refuses with "Changed since it was checked: Check again".
- Only records written by the checker pane of that piece of work (or by the
  person, for by hand) count. The worker's Proof lines stay on screen as
  "the worker says", quieter, and never make a check proven.
- The person's override never erases the verdict: "Not a real failure" or "Not
  right" adds to `history` with who and when.

## 4. Where proofs are kept and shown **[mine]**

- `<RAVENRY_HOME>/proofs/<work>/proofs.json` (mode 0600, the records
  oldest first; a record's `by.run` names the checker's run once runs
  exist, step 3) with `out/<id>.log` (capped at 2 MB, the rest cut and
  said so) and `pics/<id>-<n>.<ext>` (the person's photo too). A check's
  latest proof is its last record (`latestFor`); nothing is written into
  plan-gates.json. `<RAVENRY_HOME>/proofs/checkers.json`: which pane checks
  which piece of work.
- `ravenry proof pass|fail|unproven --check N --kind KIND --reason "..."
  [--shot FILE]... [--out FILE] [--cmd ...] [--exit N] [--seconds S]
  [--before P/F --after P/F] [--value N --unit U --limit N --op OP]
  [--ask "..."] [--reading "..."] [--record FILE]` from the checker's pane:
  POST /api/works/proof, taken only from the pane named that piece of
  work's checker (POST /api/works/checker, person-only, until step 3's hub
  names the panes it starts), never from a pane of the work's own
  sessions, refused from every other pane and from outside one (the
  `ravenry checks` binding: the caller's pane as `ravenryd peer` judges
  it). `--check` takes the check's number in the done-when list or its
  words. (`--record`, not `--json`: `--json` is every command's output
  switch.) The commit is the folder's HEAD unless `--commit` says.
- GET /api/works/proofs?id=, GET /api/works/proof/output?id=,
  GET /api/works/proof/picture?id=&n= (n a number, or `you` for the
  person's photo): person-only rows like the chat's.
- Shown on the Mac Desk (Ready to accept, a new Being checked group, Sent
  back), the piece of work's detail, and the phone Desk with a proof opened
  full screen. Trace lists the checker session beside the worker's.

## 5. What each state looks like **[mine]**

Per check: **being checked** (blue ring), **proven** (green tick, kind,
evidence inline: the number against its limit, before and after counts, a
picture thumbnail, the flow's steps), **failed** (red cross, the step or
number that failed, the picture where it stopped), **unproven** (dashed
ring: the checker could not prove it, and why), **by hand** (orange "?":
waits for the person, in Your calls), **stale** (grey: proven on an older commit).

Per piece of work: Moving, then **Being checked** ("2 of 5 proven, Sonnet, 7
min"), then one of: Ready to accept (all proven), **Sent back** (any failed),
or Your calls (a by-hand check, or a check the checker could not prove).

## 6. On a failure **[mine, and the person's rounds]**

- The failed proof goes **back to the worker** without the person: the hub types
  one line into its session, "The checker failed '<check>': <reason>. Proof
  pf... (ravenry proof show pf...). Fix it, commit, and say done.", through
  the composer's way in (as makeLine does). `ravenry proof show` prints the
  record and the output path.
- The checker then runs **every** check again on the new commit (a fix can
  break a proven check).
- After **2 rounds** that still fail, it stops being automatic and becomes
  a call on the Desk: "Failed twice: <check>" with Send back again, Drop
  this check (the person changes what was frozen, recorded), Not a real
  failure (the person's override, recorded) and Open its chat.
  **[person, decided]** 2 automatic rounds. Built in step 5 (below); the
  call is "Failed after 2 rounds: <check>", and Open its chat stays where
  it was, on the work's detail and its Trace.

## 7. Accept, Reopen and roll back **[mine, and the person's default]**

- New pieces of work start in their own worktree (sessionstart.mjs already
  has the `worktree` path). **[person, decided]**: on by default. Built in
  step 6 (below).
- **Accept** = merge the worker's branch at exactly the proven commit into
  the base branch (`worktrees.merge`, fast-forward when it can, else a merge
  commit), then record the Accept with that commit. Refused when a proof is
  stale or the main tree has changes in the way (git says which files).
- **Reopen** after Accept = `worktrees.unmerge` (base branch back to its
  commit before the merge, the worktree open again) while the base has not
  moved; once it has, **Roll back** = a revert commit on the base branch
  (`git revert -m 1 <merge>`), said before it runs.
- A piece of work without a worktree of its own (a plan run in the project's
  folder, a running session given a done-when on the Desk) has nothing for an
  Accept to merge, so it is never asked to be accepted **[person, decided
  2026-12-13]**: asked "When work is done in its own folder with nothing to
  merge, should the Desk still ask you to Accept it?", the answer was "No
  Accept: show it under Done today, with Reopen". Once its plan is complete
  and Accept's own conditions hold (every frozen check proven, by the
  checker's records at its commit when the checker is on, no session of it
  working), the hub records it done by itself (`works.finish` calls
  `works.accept` with `by: 'auto'`, at the time its plan finished: its
  `readyAt`), in the same ledger as an Accept (`plan-gates.json` `accepted`,
  told apart by its `by`). That time is never after the moment it is
  recorded: a plan's time with no date is read in local time, as the most
  recent such time not after now (a line written out of order, an answer's
  "23:56" under a "01:15", is the evening before, not that evening;
  `planfmt.mjs` timeline, 2026-12-14), and one kept after now by an earlier
  hub is set back to its real finish when the hub reads it. The board sends it as `accepted` with `autoDone`
  and the line "Done at 13:40"; it never counts as ready (no Ready to accept
  card, no "to accept" chip, no "ready" project tag, no Updates line saying it
  waits on Accept; its "finished" line in Updates says it is under Done
  today). A plan with all its checks proven and a step still open stays
  Ready to accept, as before: its Accept says something.
- **Done today** (Mac and phone Desk, the section once called Accepted
  today): what was done today, the newest first. A piece of work done by
  itself is one compact line in the accepted line's look: its result's
  headline in green ("5 steps done" when no branch says one), "Done at 13:40
  · Reopen", What was done (three full cards pushed Working a whole phone
  screen down). A tap opens it in place into the result card of the
  accept-what picture A (THE RESULT, the step rows with their proofs, Its
  chat, Trace; its tiles for frozen checks) with "Done at 13:40 · Reopen"
  where Accept was; Less closes it back to its line. An accepted one keeps
  its accepted line. Ready to accept is drawn only when something waits
  there.
- **Reopen** of one done by itself keeps its meaning: no longer done
  (`gates.forgetAccept`). It is kept with the plan as it stood
  (`gates.reopened`: when, and `works.doneSig`, its steps with their Proof
  lines and its proof records), and the hub never does it by itself again
  until that changes (a new step, a new proof): until then it is Ready to
  accept with Accept, which records the person's Accept as before.

## 8. Cost and time **[the person decided the model]**

- The checker is another model run. The Desk shows it per piece of work:
  model, minutes, tokens, against a cap (default 30 min and 200k tokens per
  run); a run that hits the cap stops and marks the checks left unproven
  ("the checker ran out of its budget").
- Most of the cost is the first run, where it writes each check's method.
  The method is kept in the record; Check again and the rounds after a
  failure re-run test and number methods with no model at all, and only
  picture and flow checks need the model to look.
- The model: **[person, decided]** Sonnet by default, a different
  model from the worker, shown on the Desk header ("Checker on Sonnet"),
  switchable per project.

## 9. When a check cannot be proven automatically **[mine]**

- The checker says so instead of guessing: `ravenry proof unproven --kind hand --reason
  "needs the phone in hand" --ask "..."` with what the person should do in one or two lines.
- It becomes a call in Your calls, on the Mac and the phone: the check, the
  ask, **Proven by me**, **Not right**, a note field and, on the phone, a
  photo. POST /api/works/prove (person-only). From step 5, with the checker
  on, Not right sends it back to the worker like a failure, with the
  person's note as the reason; off, only when the person presses Send it
  back.
- A device the checker cannot drive (a headset, a real phone over adb, the iOS
  simulator) is always by hand in phase 2: no emulator, simulator or adb
  runs from a checker (the person's rules on crash dialogs and the cable).

## 10. Files that change

Hub:
- `hub/server/proofs.mjs` (new): the store, the record's validation, stale
  detection, `latestFor(work, check)`.
- `hub/server/checker.mjs` (new): start a run (checkout, pane, prompt,
  budget), the queue, the round counter, the line typed back to the worker.
- `hub/server/works.mjs`: `judge()` reads proofs (the worker's lines become
  `claims`), states `checking` and `sent back`, `accept()` merges at the
  proven commit, `reopen()` unmerges or offers a revert.
- `hub/server/gates.mjs`: `proofOf` per check, `history` of overrides.
- `hub/server/worktrees.mjs`: `checkout(repo, sha)` (detached),
  `revertMerge()`.
- `hub/server/planfmt.mjs`: `proofKind` kept, only for the worker's claims;
  RULES_LINE says the checker proves, not the worker.
- `hub/server/person.mjs`: rows for /api/works/prove, /api/works/check,
  the proof reads; `hub/server/index.mjs`: the routes, the tick starting a
  checker when a piece of work turns ready.
- `hub/server/sessionstart.mjs`: new work in a worktree by default (if
  the person says so); `hub/server/trace.mjs`: the checker's session as a lane.

Daemon:
- `daemon/cmd/ravenryd/proof.go` (new): `ravenry proof pass|fail|unproven|show`.
- `hook.go`: the write guard for `role=checker` panes; `panes.go`: refuse
  send/settle/lease from a checker pane into the worker's; `skill.go` and
  `commands.go`: the checker's guide.

Clients:
- `apps/macos/Sources/RavenryMac/Desk.swift`, `DeskBoard.swift`: Being
  checked and Sent back groups, the proof rows, a picture shown larger, the
  by-hand call; `Hub.swift`: the new routes.
- `hub/public/desk-view.js`, `app.js`, `app.css`: the same on the phone, a
  proof opened full screen.

Docs and tests: docs/FEATURES.md rows DESK-014 on; `hub/tools/proofs-test.mjs`,
`hub/tools/checker-test.mjs` (a fake checker pane, a refused write into the
worker's folder, a fake log that says passed with exit 1, a stale proof);
`--screen desk` and `desk-web-check.mjs` checks for each state.

## 11. Build order (each step keeps the daily flow working)

1. **Proof records, shown beside the claims.** proofs.mjs, `ravenry proof`,
   the routes, the Desk showing proofs next to the worker's lines. Nothing
   gates on them yet: Ready to accept still works as today.
2. **By hand.** Proven by me and Not right on Mac and phone, person-only.
   Useful on its own: the person can already prove the checks only they can.
3. **The checker runs.** checker.mjs starts it when a piece of work turns
   ready, in a detached checkout, with the write guard, the budget and its
   Trace lane. A setting "Checker" (off, then on after the person's go on a real
   week). While off, step 1's behaviour holds.
4. **Ready needs the checker.** With Checker on, `ready` means proven by
   checker records (or by hand); the worker's lines no longer count.
5. **Back to the worker.** The failure line, the rounds, the call after the
   last round.
6. **Accept merges, Reopen unmerges, Roll back reverts**, with new work in a
   worktree (if the person says so). Pieces of work without a worktree keep
   today's Accept.
7. **Re-runs without a model** for test and number methods; Check again.

Each step: its FEATURES row, its tests, one picture per screen changed, a
local install, the person's daily use before the next.

## What steps 1 and 2 built (2026-11-29)

- **Records** (step 1): `hub/server/proofs.mjs`, `ravenry proof`
  (`daemon/cmd/ravenryd/proof.go`), the routes above, and each check of a
  piece of work carrying its latest record (`proof`: kind, state, the
  checker's verdict and reason, the evidence, the person's word, stale)
  beside the worker's lines (`proofs`), with `asks` (checks a by-hand
  record waits on the person for) and `lastProof`. Nothing gates on them:
  `ready` and Accept still follow the worker's lines.
- **By hand** (step 2): POST /api/works/prove (person-only): Proven by me,
  or Not right with a note (needed) and, from the phone, a photo saved
  first through the composer's existing route (POST /api/inbox/<project>,
  the file the phone app already attaches to a session); the hub copies it
  in only from the project's `.inbox`. The person's word sits on the
  latest record (`person`), the checker's verdict kept and each word added
  to `history`; with no record, it makes a by-hand record of the person's.
  Not right is recorded and shown; it is not typed back to the worker
  until step 5.
- **The look** (picture C): each check a tile where the check list was,
  on the Ready card and in the detail (Mac), on the Ready card (phone: it
  has no detail); a press opens it large (Mac: the panel, with the other
  proofs under it; phone: full screen, #/desk/proof/<work>/<n>, dots and a
  swipe to the others), with Proven by me, Not right and Accept there. A
  check a checker says only the person can prove is a call in Your calls,
  answered in place. Being checked and Sent back are not drawn: they need
  the running checker (step 3 on).
- Mac: `apps/macos/Sources/RavenryMac/DeskProofs.swift`; phone:
  `hub/public/proof-view.js` and `proofs.css`; FEATURES.md DESK-014 and
  DESK-015.

## What steps 3 and 4 built (2026-11-29)

- **The setting** "Checker": off by default; the person turns it on in the
  Mac's Settings (Hand-off tab, its Checker row, with the model) or the
  phone's Settings (its Checker section). POST /api/settings/checker,
  person-only; registry keys `checkerOn`, `checkerModel` (Sonnet by
  default), `checkerMinutes` and `checkerTokens` (30 and 200000), and a
  project's own `checkerModel` (from the Mac Desk's head: "Checker on
  Sonnet" is a menu: its model for the project shown, or every project,
  and Turn the checker off). Off, nothing starts a model run, a run left
  is stopped, and everything of steps 1 and 2 holds as it was.
- **When it starts** (`hub/server/checker.mjs`, each tick beside
  works.finish): a piece of work ready by its worker's lines, not proven
  by records at its commit, is queued once per commit; Check now (the
  Mac's work detail, the phone's Working line) and Check again (one check,
  from its proof opened large) queue one (POST /api/works/check,
  person-only, with `stop` to stop one). One at a time; the others say
  "Waits for the checker, N ahead". Commits only: changes not committed
  (the brief and `.inbox/` aside, untracked files not counted) and it does
  not start; the worker is told once per commit, "Commit your work; the
  checker checks commits."
- **Where it runs**: a shared clone of the commit
  (`worktrees.checkout`: `git clone --shared --no-checkout` then a detached
  checkout) in `<RAVENRY_HOME>/checks/<work>-<run>`, removed when the run
  ends. Decided here: a clone, not `git worktree add`, because a linked
  worktree shares the repository's branches and .git (a git command in it
  could move the worker's branch, and the sandbox below would break git
  there). The pane: a ravenryd pane labelled `ravenry.role=checker`,
  `ravenry.work`, `ravenry.check` (the run), `ravenry.copy`, with
  RAVENRY_HUB_URL (this hub), RAVENRY_CHECK_PORT (a free port, ten from
  it); its session is listed with the piece of work as its checker (its
  Trace lane), never as its worker (it never makes the work "working" and
  never takes its words), and the board takes the copy's sessions as the
  project's (never a project of its own).
- **The command** (`hub/server/checkerrun.mjs` runs it in the pane):
  `claude -p --output-format stream-json --verbose --model <model>
  --permission-mode dontAsk --allowedTools Read,Glob,Grep,Bash
  --disallowedTools Edit,Write,NotebookEdit,MultiEdit --strict-mcp-config
  --setting-sources project,local --settings <run>/settings.json`, the
  prompt on its standard input (a fresh context: the frozen checks, the
  outcome and limits, the commit and its copy, the diff stat since the
  work started, the project's own commands, how to record with `ravenry
  proof`; never the worker's lines). The run's settings: `ravenry guard
  --allow <copy> --deny <worker's folder> --deny <project folder> --deny
  <RAVENRY_HOME>` as its PreToolUse hook, and the status hooks (no Stop
  hook: no hand-off is asked of a checker). On macOS the whole command runs
  in `sandbox-exec`: no process it starts may write the worker's folder,
  the project's, the data folder (the proofs and the Accept ledger) or
  `~/.claude/settings.json` and `CLAUDE.md`; its copy is allowed. Nor may it
  read the places macOS guards (hub/server/guarded.mjs, docs/TALK.md), known
  projects inside them aside; Codex has the same list in its own sandbox. A
  pane it starts is outside both.
- **The write guard**, three ways besides the tools: `ravenry guard`
  (`daemon/cmd/ravenryd/guard.go`: refuses, exit 2, an edit tool on a file
  or a Bash command run in or naming a path inside a denied folder outside
  the copy), the sandbox, and the daemon (`daemon/internal/server/
  checker.go`): from a checker's pane, typing, settling, leasing, closing,
  restarting or overriding a pane it did not start is refused at once with
  no drive checkpoint; it changes no `ravenry.*` label; a pane it starts is
  a checker's too and starts inside its copy. Residue: a pane it starts
  runs outside the sandbox (the daemon starts it); the guard still refuses
  the command that names the worker's folder.
- **The budget**: its runner counts each message's new input, cache
  writes and output once (the context read again from the cache is not
  counted) and the time, writes them to the run's status file (the Desk
  shows them live), and stops the run past either cap ("the checker ran
  out of its budget: 34k tokens of 20k"); the hub closes the pane two
  minutes past the time as well. A run that ends writes, for each check it
  said nothing on, an unproven record with why (`proofs.addUnproven`, kind
  `none`): out of budget, stopped by the person, the setting turned off,
  an error, or ended with no word; a check already proven at that commit
  (by an earlier run or the person by hand) keeps its proof. Records from
  its pane carry `by.run` and `by.model`.
- **Ready needs the checker** (step 4, `works.mjs` finish and accept):
  with it on, a check counts when its latest record is proven at the
  commit the work is at (the checker's, or the person's by hand); the
  worker's lines stay as `claimed` and each check's `claim`. States:
  `checking` while its run waits or runs (each check it has not said yet
  `checking: true`, counted once it says), `ready` when every check is
  proven and no session of it works, `you` when a check it could not prove
  waits on the person (in `asks`, with `why`), else `moving` ("The checker
  failed 1 of 2: ..."). Accept is refused otherwise, saying which check and
  why. Off, the same as before.
- **The look** (picture C): Being checked after Ready to accept (Mac and
  phone), "Checker on Sonnet" and "N checking" in the Mac Desk's head, "N
  checking" in the phone's chips; the card's tiles ("taking it" in blue
  with a turning ring), "N of M proven", its line "Sonnet, 7 min, 38k
  tokens", its cap, Stop and its budget bar. Sent back (step 5) is not
  drawn.
- Code: `hub/server/checker.mjs`, `checkerrun.mjs`; tests
  `hub/tools/checker-test.mjs` with `hub/tools/fake-checker-claude.mjs`
  (no model ever runs in a test), the Mac's `SelfTestDeskChecker.swift`
  with `apps/macos/scripts/checker-fixture.mjs`, the phone's
  desk-web-check; docs/FEATURES.md DESK-016 and DESK-017.

## The person's decisions (decided 2026-11-29)

1. **Checker model.** Sonnet by default, switchable per project, shown on
   the Desk ("Checker on Sonnet").
2. **Picture checks: whose eye counts.** The checker's reading proves a
   picture check, and the picture shows on the card when the person accepts.
3. **When the method is written.** At done time, by the checker (the
   recommendation here, taken as the person's direction; freezing it at start
   stays a later step if the checker drifts toward what the worker built).
4. **Automatic rounds before a failure becomes his call.** A failed check
   goes back to the worker automatically, up to 2 rounds; then it is his
   call on the Desk.
5. **New work in a worktree by default.** Yes: new work starts in its own
   worktree, Accept merges the proven commit, Reopen undoes it; a session
   given a done-when keeps today's Accept.
6. **Which picture variant.** C, the evidence strip: proofs as tiles on
   each card (the picture, tests before and after like "3 -> 0", the
   number like "9.4 s", by hand "needs you"), a tile tapped shows it
   large, with Accept there.

## What step 5 built (2026-11-29)

- **The rounds** (`hub/server/sendback.mjs`, each tick beside the checker's):
  with the Checker setting on, a failure (a frozen check whose latest
  record says failed: the checker's verdict, from a run or a pane the
  person named, or the person's Not right) said since the checker was last
  turned on (`checkerOnAt`, written when it is turned on) goes back to the
  work's worker as a round: one line typed at its prompt, "The checker
  failed a done-when check: "<check>": <what it saw> (proof pf...: ravenry
  proof show pf...). Fix it, commit, and say done: the checker then runs
  every check again. Round 1 of 2." Several failures of one run go in one
  line. Each failure is known by its record and the person's word on it, so
  it is never sent twice and a new run's failure is a new one. While its
  checker runs, nothing goes back (the person's Not right excepted: it goes
  at once, as a round of the person's, even past the automatic rounds).
- **Typing** (`index.mjs` tellWorker, used by the checker's "Commit your
  work" too): only into the session the piece of work runs in now (its
  newest live session of its own, never one handed off), never a session
  listed as its checker nor a pane that ever checked, through the
  composer's way in (sendMessage: typed while the worker works, delivered
  after its current step, never mixed with the person's half-typed draft).
  A round it could not type (a draft in the prompt, no live session) is
  kept and typed again every 15 s, and the Desk says why meanwhile; the
  person's notes the same. While a round or a note is on its first try,
  the Desk shows what it showed before (the call, the round before it):
  it is said typed, or kept and why, only once that try ends.
- **Again**: the worker commits and says done (its checks ticked, its
  session at rest, a new commit): the checker runs every check again, as
  for any piece of work that turned ready (step 3's trigger, once per
  commit). A new failure after it is round 2 of 2. A failure after the
  second round is not typed: it waits for the person (`calls`).
- **The person's call** (POST /api/works/back, person-only, in place on the
  Mac and the phone; never an Accept: only proven work is accepted):
  `send` (Send back again, with a note: a round of the person's, "Round 3,
  sent by the person"; with the checker off, Send it back on a check the
  person said is not right), `note` (Add a note for it, during a round:
  typed into the worker that has it), `drop` (Drop this check: the person
  changes what was frozen, kept in plan-gates.json with who and when; the
  check stays listed as dropped and no longer counts, `keep` brings it
  back), `override` (Not a real failure: the person's word on the record,
  `person.override`, the checker's verdict and history kept; the check
  counts as proven by the person). After a drop or a Not a real failure,
  the worker that had the failure is told so in one line.
- **The rounds end** once no check fails (proven again, dropped, said not a
  real failure); a later failure starts at round 1.
- **States**: `back` (Sent back) while a failure sent back still fails and
  no run goes; the call is `you`, its line "Waiting on you: failed after 2
  rounds: <check>". With the checker off, a round of the person's makes it
  Sent back until its worker moves past the commit it was sent at; ready
  and Accept then follow the worker's lines as before. Each check carries
  its round (`back`: round, when, by whom, typed or why not, the person's
  notes) and `call`; the work carries `back` (sendback.mjs viewOf). Kept in
  `<RAVENRY_HOME>/proofs/<work>/back.json`.
- **`ravenry proof show ID`** (`--output` adds the run's output; GET
  /api/works/proof/show): the proof whole for the worker (the check, the
  verdict and what the checker saw, the command, exit and commit, the
  tests, number or flow steps, the person's word, where its output and
  pictures are), only from a pane of that piece of work's own sessions or
  its checker's, and from outside every pane only the person. The guide
  (`ravenry skill`) tells a worker how.
- **The look** (picture C): Sent back after Being checked (Mac and phone),
  one line per piece of work, "1 failed · back to its worker at 13:52,
  round 1 of 2" (or "round 3, sent by you", or not typed yet and why); the
  phone's chips add "N back"; the Mac's project list says "sent back". The
  failed tile in red. A proof opened large carries the round's box: "Sent
  back to its worker at 14:06, round 1 of 2", "It got this proof. The
  checker runs every check again when it says done.", the person's notes,
  then Add a note for it, Drop this check, Not a real failure. After the
  rounds: a call in Your calls ("Failed after 2 rounds: <check>", what the
  checker saw, a note, Send back again, Drop this check, Not a real
  failure), the same three in the proof's box. A dropped check: a grey
  tile, "dropped", and Bring it back.
- Code: `hub/server/sendback.mjs`, `works.mjs` (judge's dropped, finish's
  `back`, the states), `gates.mjs` dropCheck/keepCheck, `proofs.mjs`
  override, `index.mjs` (tellWorker, the `back` route, worksProofShow);
  `daemon/cmd/ravenryd/proof.go` (show); Mac `DeskProofs.swift`
  (sentBackLine, backCallCard, backBox, backAct), `Desk.swift` mainAll;
  phone `hub/public/proof-view.js` (backLineHtml, backCalls, backBoxHtml),
  `desk-view.js`, `app.js` deskBack, `proofs.css`. Tests:
  `hub/tools/checker-test.mjs` (crafted records and a live board whose
  worker is a Claude Code stand-in logging what is typed), the Mac's
  `SelfTestDeskSendBack.swift`, the phone's desk-web-check.

## What step 6 built (2026-11-29)

The person's decision, as picked: "New work starts in its own worktree;
Accept merges the proven commit, Reopen undoes it; sessions given a
done-when keep today's Accept".

- **Where new work runs** (`index.mjs` workTree, startWorkInWorktree): New
  work (POST /api/plan/start, alongside) and Start it from a talk make a
  worktree beside the repository (`worktrees.create`, named after the work:
  `<repo>-<slug>` on `ravenry/<slug>`) and start a new session there, as New
  session starts one in a worktree; its words name the plan's brief by its
  full path (the brief stays in the project's folder, outside git's way)
  and say to commit there. The piece of work keeps the worktree's record
  (works.json `worktree`, worktrees.json `work`). A project that cannot have
  one (no git, no commit, on no branch, on another machine; `worktrees.probe`)
  starts as before, and says why in the log. `worktree: false` in the start
  body keeps today's way. A session in a worktree is its project's
  (`eventOwnerOf` already followed worktrees.json), so its hooks, Trace and
  the files view's clashes work there.
- **Decided here**: a scratch board (a test, the app's harness, the demo
  boards: `testData`) makes worktrees of scratch repositories only, never of
  the checkout around its `.tmp` (a demo project's folder with no repository
  of its own would otherwise have made a worktree of this source tree). Any
  `.tmp` of the checkout counts, a package's too (`home.mjs` inCheckoutTmp:
  the phone's checks keep their boards in `apps/phone/.tmp`), and a folder its
  repository's code does not hold (ignored, never committed) gets no copy at
  all (`worktrees.probe` reason `outside`). The demo boards also keep git
  from looking above their own folder (`tools/confine.mjs`).
- **Accept** (`worktrees.acceptAt`, `index.mjs` ownWorktreeAct): every check
  proven first (`works.accept` without recording), then its branch merged
  into the base branch at exactly the proven commit (with the checker on,
  the commit its records were made on, which is its worktree's head; off,
  its head when the person accepts): a fast-forward when it can, else a
  merge commit "Accept "<title>" (Ravenry)"; then the Accept recorded with
  that commit (plan-gates.json `accepted.commit`, `accepted.merge`).
  Refused, nothing merged, the reason kept on the card (works.json
  `refused`, shown while the work is as it was): changed since it was
  checked (its branch past the proven commit), changes in the main folder
  in the way (the files the merge brings that git lists as changed there,
  named), a conflict with the base (the files), the main folder on another
  branch, a merge or revert of the person's half done there, staged changes
  in the way of a merge commit. Nothing is ever half merged: an intent is
  written before git merges (worktrees.json `accepting`) and a restart
  finishes it (git had merged: recorded, never merged again) or forgets it
  (`recoverAccepts`, before any Accept).
- **After Accept** (`worktrees.tidy`): the worktree and branch go once
  merged, only when nothing is left uncommitted there and no session of the
  work is open in it; kept, the card says why, and a worktree kept for its
  session goes once that session closes (each tick, every 15 s at most).
- **Reopen** (`worktrees.reopenAt`): while the base branch still points at
  the merge, it goes back to its commit before (`git reset --keep`, the main
  folder's own changes kept, refused when in the way) and the worktree is
  open again on its branch. Once the base moved, Reopen is refused and the
  card offers **Roll back** instead, said in words with Cancel before it
  runs: one revert commit on the base branch (`git revert -m 1` of a merge
  commit, a revert of the range for a fast-forward), its message naming the
  merge (`Ravenry-Rollback:`, so a restart never makes it twice); then the
  worktree is open again, its branch moved to the base now plus one commit
  bringing the work back, so its worker can go on and a later Accept merges
  it again. Decided here: the worktree comes back after a Roll back too, so
  Reopen and Roll back leave the piece of work in the same place, open.
- **Remove its worktree**: a stopped piece of work offers it on its card and
  detail, said first (its folder and branch, with anything not merged);
  POST /api/works/worktree (person-only).
- **Without a worktree** (a running session given a done-when, a project
  with no git): Accept and Reopen exactly as before; the revert of
  base..proven for those (section 7) is not built.
- **The look** (picture C, text and buttons inside the cards there): the
  Ready card says "Runs in <folder>, on <branch>" and a refusal in orange
  ("Not accepted. ..."); the Mac detail its whole path (the Mac's Moving
  line keeps its Now line: the folder's name took its room), what the Accept merged ("Merged into main at
  7ccd584, a fast-forward.") and what was tidied, Reopen or Roll back with
  its confirm, Remove its worktree; the phone's Accepted line the same
  words with Roll back's confirm in place, its Ready card "rolled back at
  hh:mm" after one.
- Code: `hub/server/worktrees.mjs`, `works.mjs`, `index.mjs`,
  `sessionstart.mjs`; Mac `DeskWorktree.swift`, `Desk.swift`; phone
  `hub/public/desk-view.js`, `app.js`, `proofs.css`. Tests:
  `hub/tools/work-worktree-test.mjs` (scratch repositories and a live
  board), the Mac's `SelfTestDeskWorktree.swift` with
  `apps/macos/scripts/worktree-fixture.mjs` and the desk fixture's
  `deskWorker` (the sessions the board starts), the phone's desk-web-check;
  docs/FEATURES.md DESK-024.
- Found on the way: Talk's lead was denied every worktree's folder through
  records, not paths, so every message failed once a worktree was open;
  fixed, and work-worktree-test says one then.
- Residue: a worker in a worktree writes the plan's ticks into the brief in
  the project's folder, outside its own; an assistant that asks before
  editing outside its folder asks once.
- Fixed before 0.1.108 shipped: the Mac detail's "The worker says" holds the
  worker's own Proof lines only; what the hub records about the work (its
  line, where it runs, Accepted and Merged, Rolled back, its checker) is
  under a Now heading after it. And a check its worker ticked with a Proof
  line that nothing checked (the checker off) no longer reads "1 of 1
  proven" in green beside a "no proof" tile: decided here, the worker's word
  is never called proven (section 3), so its tile says "ticked" (Not
  checked) and every count says what the tiles say ("1 of 1 ticked by the
  worker", "1 of 3 proven, 2 ticked by the worker"; green only when every
  check is proven by a record). One rule per place: the Mac's
  `DeskProof.count`, the phone's `countOf` (proof-view.js), the hub's
  `tallyOf` (works.mjs: the ready line, `tally`, Talk's Desk text). Ready
  and Accept with the checker off are as before: the worker's lines still
  make it ready.

## The checker on every assistant (2026-11-29, backend)

The person picked "Checker on every assistant we support", after saying:
"You say the checker on Codex too, but we support other providers". The
setting gains `assistant` beside `model` (`checkerAssistant`, for every
project or one project's own), Claude Code by default, so nothing changes
for anyone who does not switch. An assistant not installed on this Mac is
listed as not installed and cannot be chosen (409); a run whose assistant
has gone fails with why. Each assistant's models come from its own
program, read only when the person opens the setting (never a model run):
Claude Code Sonnet, Opus and Haiku; Codex `codex debug models` (the ones
it lists, by its priority); OpenCode `opencode models`; Antigravity CLI
`agy models`; each but Claude Code with its own default first. A project set
to Opus before there were assistants stays on Claude Code, Opus.

How each one runs (`hub/server/checkerrunners.mjs`, which has the
measurements): measured on this Mac with the real programs against a
stand-in model server on 127.0.0.1 and scratch homes, never a real model
(Claude Code 2.1.332, Codex 0.166.0, OpenCode 1.19.6; Antigravity CLI
1.5.14 from its help, its embedded docs and its transcript format, since a
run of it needs its Google sign-in).

macOS refuses a sandbox inside a sandbox (`sandbox_apply: Operation not
permitted`, measured), so an assistant whose own sandbox is Seatbelt
cannot also run inside Ravenry's sandbox-exec: each runner takes one.

| | Command | Guard | Person's config | Tokens |
|---|---|---|---|---|
| Claude Code | `claude -p --output-format stream-json`, dontAsk, read and run tools | Ravenry's sandbox-exec, `ravenry guard` hook, the daemon's pane guard | left out (`--setting-sources project,local`, `--strict-mcp-config`) | its stream's usage |
| Codex | `codex exec --json`, started in an empty folder beside the copy (in a git folder with workspace-write it writes that folder's trust into its home's config.toml, measured) | its own sandbox: workspace-write with a permission profile (`default_permissions`, hub/server/guarded.mjs: reads everywhere but the places macOS guards; `-c sandbox_mode`, never `--sandbox`, which wins over the profile, measured), the copy its only writable root (a write outside fails, measured; temp folders stay writable), network on so `ravenry proof` reaches the hub; the daemon's pane guard. No `ravenry guard` hook: Codex runs an untrusted hook only with `--dangerously-bypass-hook-trust`, which also runs every hook of the person's hooks.json (measured), and a trust given with `-c` is not taken | left out (`--ignore-user-config`, `--ignore-rules`, `--disable hooks`, its extra tools off) | its rollout's token_count events, one per model request (its `--json` stream says them only at the end), so the run is not `--ephemeral` |
| OpenCode | `opencode run --format json --dir <copy>`, the prompt as its last word | its permissions (edit denied: no edit tool offered, measured; folders outside the copy and web fetch denied), a plugin of the run handing each call to `ravenry guard --no-edit` (a refusal stops the call, measured), Ravenry's sandbox-exec, the daemon's pane guard | left out: a config folder of the run's (XDG_CONFIG_HOME; the person's other ~/.config folders linked in) and `OPENCODE_CONFIG_CONTENT` over a project's own | each step_finish (input, cache writes, output, reasoning) |
| Antigravity CLI | `agy --output-format stream-json --settings <run's> -p <prompt>`, `--print-timeout` at the time cap | `ravenry guard --format antigravity --no-edit` as a PreToolUse hook in the copy's `.agents/hooks.json` (closed to the run by the sandbox, left out of git), its settings (every tool without asking, no file access outside the copy), Ravenry's sandbox-exec, the daemon's pane guard. Not its own terminal sandbox: no network there (its docs), so `ravenry proof` could not reach the hub | cannot be left out: a HOME of the run's loses its sign-in (measured with `agy models`) and it has no flag to skip ~/.gemini; the sandbox closes ~/.gemini/config and its settings to writes | its transcript (each PLANNER_RESPONSE's input and output tokens), else usage in its stream; none seen: "tokens unknown", only the time cap |

A run's proofs are bound to the commit it checks (the hub sets it on its
records; `ravenry proof` takes RAVENRY_CHECK_COMMIT), so Codex's commands,
which start beside the copy, prove the right commit.

Not possible, or not done: no `ravenry guard` hook in Codex (above); the
board does not follow a non-Claude checker's state from hooks (its pane
shows each tool and each thing said, as its Trace); Antigravity CLI's
settings keys and workspace hooks were read from its docs, not seen in a
live run; Codex's workspace-write keeps a repository's `.git` read-only,
so a checker on Codex makes its "before" checkout with `git clone`, not
`git worktree add`.

Tests: `hub/tools/checker-assistants-test.mjs` with
`hub/tools/fake-checker-assistant.mjs` (no model ever runs), and the
daemon's TestGuardOtherAssistants.

**The look** (the person's pick, picture A, 2026-11-29): the Mac's Checker
tab adds Its assistant (Claude Code, Codex, Antigravity CLI, OpenCode; one
not installed greyed, never picked, and named under the row as not
installed on this Mac), then Its model: Claude Code's Sonnet, Opus and
Haiku side by side as before, another assistant's models in a pop-up (its
default first, then what its own program lists). The on hint says
"a checker on Codex, GPT-6-Luna". The Desk's chip says "Checker on Sonnet"
on Claude Code and "Checker on Codex · GPT-6-Luna" on another; its menu has
the assistant for the project shown (or every project), then that
assistant's models, Follow every project's setting (a project with its
own), Turn the checker off and Checker settings... A project's model goes
with its assistant. The phone's Settings Checker section has the assistant
switch, the same note, and Its model: the three side by side on Claude
Code, else a button that opens a sheet of the models, the one in use
ticked. The on/off control stays as it was.
