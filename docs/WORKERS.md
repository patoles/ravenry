# Workers on a structured transport (phase 3 design note, 2026-11-30)

The person's direction, verbatim: "Phase 3: workers on print mode or ACP".
docs/DIRECTION.md in the ravenry repo, phase 3: "Workers on a structured
transport (print mode, ACP) beside the PTY, instead of typing into the TUI."
And from the same doc: the person's daily flow must keep working at
every commit.

Measure: the person uses it daily. Every call a worker raises is answerable
in place on the Mac and the phone, the terminal stays one click away, and
nothing the person does today stops working while this is built.

Decisions are marked **[mine]** (made here, with the reason) or
**[person]** (taste: what the screen looks like). Research behind it: the
raw streams below (measured on this Mac), and the 2026-11-30 section of
docs/COMPETITORS.md in the ravenry repo (how other tools drive the same
assistants, read in their source).

## What is there today

- **Workers are TUIs in PTY panes.** The hub starts an assistant's full
  screen interface in a ravenryd pane (server/sessionstart.mjs `plan`,
  server/ravenryd.mjs `startSession`), with the brief to read as its first
  message. Its state comes from its hooks first (hooks/events.mjs,
  server/assistanthook.mjs) and its screen second (docs/STATE-RULES.md,
  server/screen.mjs, server/codex.mjs, server/opencode.mjs,
  server/antigravity.mjs).
- **Everything the hub says to a worker is typed.** The person's Reply, a
  card answered with nobody waiting (server/cardanswer.mjs `lineFor`), the
  checker's failure line (server/sendback.mjs), a plan's start words, the
  hand-off request: each is pasted into the composer and Enter pressed, after
  a check that the prompt is free (`checkPrompt`, `typeMessage`). A native
  menu (a permission, a question) is answered by arrows and Enter
  (server/choose.mjs).
- **Cards come from the worker's own `ravenry` calls** (`ask`, `pick`,
  `approve`, `secret`), bound to the pane they were called from
  (`ravenryd peer`, server/checkpoints.mjs). The assistant's own permission
  and question prompts are only Needs you with quick answers.
- **Print mode already runs beside the PTY** for the hub's own model calls:
  the checker (server/checkerrun.mjs in a pane labelled
  `ravenry.role=checker`, one readable line per tool in that pane) and the
  Talk lead (server/talkrunners.mjs, one print-mode turn per message,
  resumed by session id). Both are one-shot: no permission is ever asked
  (dontAsk, or the assistant's own sandbox), nothing is steered mid-turn.

What phase 3 adds: a long-lived worker whose turns, tool calls, questions and
permission requests arrive as data, and whose messages, answers, steering and
stops go back as data. The PTY stays, as Trace and as the way to take over.

## 1. Per assistant: the transport **[mine]**

Measured on this Mac on 2026-11-30 (Claude Code 2.1.332, Codex 0.166.0,
OpenCode 1.19.6, Antigravity CLI 1.5.20): two short prompts each, the raw
streams kept beside the research notes. Each row's first prompt made the
worker run `echo ravenry-probe > probe.txt` (so a permission is asked), the
second resumed the same session and was interrupted mid-reply.

| | Claude Code | Codex | OpenCode | Antigravity CLI |
| --- | --- | --- | --- | --- |
| **Transport chosen** | `claude -p --input-format stream-json --output-format stream-json --verbose --permission-prompt-tool stdio`, one long-lived process per worker | `codex app-server --listen stdio://` (JSON-RPC), one per worker | `opencode serve` (HTTP and SSE), one per worker | `agy acp` (ACP over stdio), one per worker |
| **Events** | `system/init` (session id, model, tools, `capabilities`), `assistant` and `user` messages with tool_use and tool_result blocks, `stream_event` deltas, `rate_limit_event`, `system/api_retry`, `result` per turn | `turn/started`, `item/started` and `item/completed` (userMessage, agentMessage with `phase` commentary or final_answer, commandExecution, fileChange, reasoning, plan), deltas, `thread/status/changed` (`waitingOnApproval`), `thread/tokenUsage/updated`, `account/rateLimits/updated`, `turn/completed` | SSE `/event`: `session.status` busy and idle, `message.updated`, `message.part.updated` (text, tool), `permission.asked`, `question.asked`, `session.error`, `session.idle` | `session/update`: `agent_message_chunk`, `agent_thought_chunk`, `tool_call`, `tool_call_update`, `usage_update` (used and size); the `session/prompt` answer ends the turn with a stop reason and usage |
| **Permission** | a `control_request` `can_use_tool` (tool, exact input, `permission_suggestions`, `decision_reason`); answered `allow` (with `updatedInput`, so an edited command) or `deny` with a message | server request `item/commandExecution/requestApproval`, `item/fileChange/requestApproval`, `item/permissions/requestApproval`; answered `accept`, `acceptForSession`, `decline` or `cancel` | `permission.asked` (permission, patterns, the command, `always` patterns); `POST /permission/<id>/reply` `once`, `always` or `reject` | `session/request_permission` with options (allow once, allow always, reject); answered with the option id. Not reached live: the person's cmux PreToolUse hook group in `~/.gemini/config/hooks.json` refused the tool first ("tool call denied by pre-tool hook") |
| **Question** | `AskUserQuestion` arrives as a `can_use_tool`; the answers go back in `updatedInput` | `item/tool/requestUserInput` (questions with options, `isOther`, `isSecret`); answered with `answers` by question id | `question.asked`; `POST /question/<id>/reply` or `/reject` | `elicitation/create` when the client declares it (ACP); none seen in this run |
| **Interrupt** | `control_request` `interrupt`: measured, answered at once (`still_queued: []`), the turn ends with `[Request interrupted by user]` and a `result` of `error_during_execution` / `aborted_streaming`, the process stays | `turn/interrupt { threadId, turnId }`: measured, `turn/completed` with status `interrupted` within 3 s | `POST /session/<id>/abort`: measured, `session.error` `MessageAbortedError`, then idle | `session/cancel`: measured, the prompt answered with `stopReason: cancelled` |
| **Steer mid-turn** | a user message written to stdin while a turn runs (`SDKUserMessage.priority` `now`, `next`, `later`; `capabilities` has `interrupt_send_now_v1`) | `turn/steer { threadId, input, expectedTurnId }` | `prompt_async` while busy (queued after the turn) | none in ACP: cancel, then a new prompt |
| **Resume** | `--resume <session id>`: measured, the same session id, the earlier turn in context | `thread/resume { threadId }`: measured | the session id on the same server (`--session` in the TUI, `opencode attach` to a running server) | `session/load` (capability `loadSession`): measured, the history replayed |
| **The TUI on the same session** | `claude --resume <id>` (print-mode sessions are ordinary transcripts) | `codex --no-daemon resume <id>` (the thread is an ordinary rollout under CODEX_HOME) | `opencode --session <id>`, or `opencode attach <url>` to the worker's own server | `agy --conversation <id>` |
| **Billing** | the person's own subscription login, as the TUI: measured `apiKeySource: "none"`, the account's `subscriptionType` in the initialize answer, and a `rate_limit_event` with the plan's seven-day window. Only `--bare` needs `ANTHROPIC_API_KEY` ("bare mode doesn't use your subscription login", code.claude.com/docs/en/headless) | the person's own ChatGPT login, as the TUI: measured `account/read` type `chatgpt` with its plan, and `account/rateLimits/read` (window, percent used); `AuthMode` also allows an API key | whatever provider OpenCode is set to: its free models need nothing (measured, cost 0); a provider key bills that provider | the person's own Google login, as the TUI: `authMethods` offers Log in with Google, Gemini Enterprise, an API key or Agent Platform; the measured run used the Google login with no key |

**Why these and not the others:**

- **Claude Code: its own stream-json, not ACP and not `--bare`.** ACP for
  Claude is an adapter that wraps the Agent SDK, which in turn runs this same
  stream-json protocol, with its own bundled binary unless told otherwise
  (COMPETITORS.md, 2026-11-30). Going to the protocol directly loses
  nothing (permissions with edits, questions, steering, interrupt, rate
  limits are all on it) and keeps the person's own installed `claude`, its
  login, its version, its settings, its hooks, CLAUDE.md and the Ravenry
  skill. Not the Agent SDK package either: the hub is Node and could use it,
  but its default is a binary of its own version, and it is one more thing to
  pin. Ravenry already reads `claude -p` stream-json in Talk and the checker.
- **Codex: app-server, not `exec --json`.** `exec` cannot ask: an approval
  in exec is decided by its policy, never by a person, and it has no
  question, steer or interrupt channel. The app-server is what Codex's own
  TUI and its IDE extension run on, and has all of them.
- **OpenCode: `serve`, not ACP.** Its HTTP API has permissions, questions,
  abort and its own session store, and `opencode attach <url>` lets the
  person open the real TUI on the worker's own server with no restart.
  `opencode acp` exists and is the fallback if the HTTP API moves.
- **Antigravity CLI: ACP.** Its print mode takes stream-json input but has
  no permission channel (`--dangerously-skip-permissions` or its settings
  decide), so ACP is its only structured way to ask the person.
- **ACP in general** is the transport for any assistant added later that
  speaks it (the registry gets a `transport` field), not for the two that
  have a richer native one.

**Billing, the rule (the person decided 2026-11-30: "Same as today: your claude, your login").** Every worker runs the person's own unmodified
assistant binary, signed in by the person through that assistant's own flow,
exactly as the TUI does today. Ravenry never reads, stores or passes a
credential, never uses `--bare`, never sets an API key, and never bundles an
assistant. Where it stands: Anthropic's terms (code.claude.com/docs/en/
legal-and-compliance, "Authentication and credential use") say developers
"should use API key authentication" for products built on the Agent SDK and
may not "offer Claude.ai login into their own applications, or ... route
requests through Free, Pro, Max, or Ultra plan credentials on behalf of their
users", and also that this does not "prevent an end user from signing in to
the unmodified Claude Code binary with their own Claude subscription". The
Agent SDK overview adds: "Unless previously approved, Anthropic does not
allow third party developers to offer claude.ai login or rate limits for
their products, including agents built on the Claude Agent SDK." Ravenry
offers no login; the person's own `claude`, signed in by them, runs on their
own Mac for their own work. That is the same position as the TUI it runs
today, and the same as the tools compared in COMPETITORS.md, which say so in
their docs. It is still a policy that can change: the PTY path stays
complete (section 6) so a change on Anthropic's side never stops the
person's work. The usage limits "assume ordinary, individual usage", so the
Desk shows the plan's window (section 9) rather than hiding it.

## 2. Where a worker runs **[mine]**

- **A runner in a ravenryd pane**, as the checker's: `hub/server/workerrun.mjs`
  (new), started by the hub in a pane labelled `ravenry.role=worker`,
  `ravenry.work=<id>`, `ravenry.session=<assistant>`, `ravenry.transport=stream`.
  The runner starts the assistant's process (table above), owns its stdin and
  stdout, and:
  - writes every event, raw, to `<RAVENRY_HOME>/workers/<id>/events.jsonl`
    (mode 0600, rotated at 20 MB) and a small `status.json` (state, turn,
    model, the open request, tokens, the plan's window);
  - prints one readable line per thing said and per tool call in its pane
    (the checker's format), so the pane is the worker's live Trace;
  - listens on `<RAVENRY_HOME>/workers/<id>/sock` for the hub: `say`,
    `steer`, `stop`, `answer <request>`, `takeover`, `handback`.
- **Why a pane:** the pane gives the worker everything sessions have today
  with no new plumbing. ravenryd keeps it alive across a hub restart, an app
  quit and an update (TERM-001). The worker's Bash tool runs inside it, so
  `ravenry ask`, `pick`, `approve`, `secret` and `proof` from the worker are
  bound to its pane exactly as now. Its hooks report `RAVENRY_PANE` as now.
  Trace already lists panes. Remote machines get it for free: the runner
  runs where ravenryd runs.
- **State:** for a pane labelled `ravenry.transport=stream`, the hub takes
  Working, Needs you and Idle from the runner's status, never from the
  screen (the pane's screen is the readable log, not a TUI). Hooks still
  fire (Claude Code and Codex load the person's settings, so the events hook
  and its records stay) and are recorded as today; where a hook and the
  stream disagree, the stream wins.
- **One worker, one process.** Claude Code's `-p` process lives as long as
  the worker; Codex's app-server and OpenCode's server are per worker, not
  the person's shared daemon (Codex's daemon mixes panes' environments,
  ASSISTANTS.md "Codex's daemon").

## 3. A turn, its calls, its questions and its permissions **[mine]**

- **A turn** starts from: the piece of work's start (the brief to read, as
  today's first prompt), the person's message (Reply, Talk's Start it, the
  phone), the checker's failure line, a card answered with nobody waiting.
  Each is a `say` to the runner, never typed. One function decides for
  every caller: `deliver(session, text)` in `hub/server/workers.mjs` (new)
  sends through the runner when the session is a stream worker and types as
  today otherwise, so cardanswer.mjs, sendback.mjs, the Reply route,
  handoffnow.mjs and the plan start all keep working on both kinds.
- **Its calls** (tool calls) are read from the stream as they happen, with
  their results, in the shape server/trace.mjs already gives a transcript's
  calls (read, search, edit, run, commit, shot, agent), so Trace on the Mac
  and the phone draws them the same. Claude Code still writes its
  transcript and Codex its rollout, so a restarted hub reads the history
  from there as today.
- **A permission request becomes an approve card.** The card carries what
  the request names: the tool and its exact input (the command and its
  folder, the file and its diff, the URL), the assistant's own reason, and
  the answers that assistant takes:
  - **Allow once** on all four.
  - **Allow for this session** where the assistant has it (Claude Code's
    `permission_suggestions` with destination `session`, Codex
    `acceptForSession`, OpenCode `always`, the ACP allow-always option),
    worded with what it covers ("Allow `echo *` for this session").
  - **Edit**, only where the edit is really run: Claude Code (`updatedInput`).
    Not offered on the others, never faked.
  - **Refuse with a reason**: Claude Code's deny message, Codex `decline`,
    OpenCode `reject`, ACP reject. The reason is sent to the worker as its
    next message where the transport has no message field.
  The card is keyed to the piece of work, alerts the phone, is answerable
  from the notification as approve cards are, and closes when answered
  elsewhere (the TUI after a takeover, or the request withdrawn by an
  interrupt). The worker waits as long as the card is open: no timeout
  denies it behind the person's back.
- **The permission mode** is the project's, as the TUI has it: the person's
  settings decide what never asks (Claude Code's allow rules and mode, Codex's
  approval policy and sandbox, OpenCode's permission config). A new setting
  is not added; a worker asks exactly what its TUI would have asked.
- **A question becomes an ask or pick card.** Claude Code's AskUserQuestion,
  Codex's requestUserInput, OpenCode's question and an ACP elicitation:
  - each question is one card, its options as buttons and its own words
    allowed when the assistant allows them (`isOther`, AskUserQuestion's
    free text);
  - several options with pictures or previews become a pick card;
  - Codex's `isSecret` becomes a secret card, whose value goes back to Codex
    and nowhere else, as `ravenry secret` does;
  - the answer goes back on the same request, in the assistant's own
    shape, so the worker reads it as if typed in its TUI.
  The worker's own `ravenry ask` and `pick` calls keep working as they do
  now; both kinds land in the same Your calls queue.
- **Cards the worker raised before a stop** are withdrawn with the reason
  "the turn was stopped" (as `withdrawAnswered` does for answers given in the
  terminal).

## 4. Interrupt and steer mid-flight **[mine]**

- **Stop** ends the turn: Claude Code `interrupt`, Codex `turn/interrupt`,
  OpenCode `abort`, ACP `session/cancel`. The session stays; the next
  message continues it. If the turn has not ended 10 s later the runner
  sends SIGINT, and after 10 s more ends the process (SIGTERM) and resumes
  the session in a new one (section 5). Measured: all four ended within
  3 s.
- **Steer** ("say this now, while it works") goes into the running turn:
  Claude Code a user message on stdin (it enters the turn after the tool
  calls in flight), Codex `turn/steer` with the running turn's id. OpenCode
  and Antigravity CLI cannot: there the message box offers **Stop and say
  this** (stop, then a new turn with the words) and says why. A message
  sent while a permission card is open waits until it is answered, so it
  never answers the card by accident.
- **Stop and say this** is offered on all four, for "you are going the
  wrong way".

## 5. Resume after a restart **[mine]**

- **A hub restart or an app quit** changes nothing: the runner lives in
  ravenryd's pane; the hub reconnects to its socket and reads
  `status.json` and the tail of `events.jsonl` for anything it missed. An
  open permission or question is still open in the assistant (it waits), so
  its card comes back.
- **A runner or assistant process that died** (a crash, a reboot, ravenryd
  updated) is resumed in the same pane by its session id: Claude Code
  `--resume <id>`, Codex `thread/resume`, OpenCode `--session` on a new
  server (its sessions live in its own store), ACP `session/load`. A turn
  that was running is not replayed: the worker is told "Ravenry restarted
  while you worked. Look at where you were and go on." Its open card is
  withdrawn and asked again by the assistant if it still needs it.
- **Three deaths in ten minutes** stop the resumes and become a call:
  "Codex keeps stopping: Open in terminal, Try again, Stop this work".

## 6. Trace, the terminal and taking over **[mine]**

- **Trace** stays the black box, one click away. For a stream worker it is
  the runner's pane (the readable log, live) and the calls page (Mac and
  phone), which reads the same events.
- **Take over** ("Open in terminal", Mac and phone): the person gets the
  assistant's real TUI on the same session, in the same pane:
  1. the runner stops the turn if one runs (asking first when a turn is
     moving: "It is working. Stop it and open its terminal?");
  2. it ends the structured process (Claude Code: closes stdin; Codex:
     `thread/unsubscribe`, then ends its app-server; OpenCode: keeps its
     server; ACP: `session/close` where offered, else ends the process);
  3. it runs the TUI in the pane on the same session (table above:
     `claude --resume <id>`, `codex --no-daemon resume <id>`, `opencode
     attach <url> --session <id>`, `agy --conversation <id>`), with the
     pane's environment, so the hooks map it to this pane and the hub reads
     it exactly as a PTY session today (its screen, its menus, its typing);
  4. the pane's label becomes `ravenry.transport=pty` while the TUI runs.
  One driver at a time, always: the structured process and the TUI never
  hold the same session together (two writers to one transcript). Reason:
  no assistant documents two live clients on one session, and the research
  found every tool that offers both switching, never sharing.
- **Hand back** ("Back to cards"): when the person quits the TUI, or presses
  Back to cards (the hub sends the TUI's own quit: `/exit`, Ctrl-C twice,
  as Close does today), the runner reads the session id the TUI printed or
  its hooks recorded, and resumes it structured. Anything the person typed
  in the TUI is in the session's history, so the worker sees it.
- **A worker started as a TUI stays a TUI.** Today's sessions (New session,
  Revive, a session started outside Ravenry) are untouched; Move to cards
  on such a session is the same hand back, offered only for an assistant
  whose structured transport is on.
- **The PTY path stays complete.** Nothing in this note removes a screen
  rule, a hook, a typing path or a menu reader: the TUI after a takeover,
  every session started the old way, and the fallback when a stream breaks
  (section 8) all need them.

## 7. The checker and Talk **[mine]**

- **The checker** is unchanged: it is already a print-mode run in its own
  pane on a detached checkout (CHECKER.md). What changes is its line back to
  a failed worker: `deliver()` sends it as a turn instead of typing it, so
  it never waits for a free prompt (sendback.mjs's retry loop is kept for
  PTY workers).
- **The worker never sees its checker** and the checker never its worker,
  as now; a stream worker's transcript is not handed to the checker.
- **Talk** is unchanged (already one print-mode turn per message). Its
  Start it starts the piece of work as a stream worker when the assistant's
  transport is on (section 10), else as today. "Who is on what" reads the
  worker's model from its stream (`system/init`, `turn_context`, the ACP
  session's model) instead of the screen.
- **Hand-off at the context line** for a stream worker is a turn the hub
  sends (the same request words), then a fresh worker on the same piece of
  work; the Stop-hook hand-off (handoffstop.mjs) skips a pane labelled
  `ravenry.transport=stream`, so it never fires twice.

## 8. Failure modes **[mine]**

- **A CLI update changes the stream.**
  - Feature-detect, never version-match where the assistant says what it
    can: Claude Code's `capabilities` in `system/init`, Codex's
    `initialize` answer and `codex app-server generate-json-schema` for its
    version, OpenCode's `/doc` (OpenAPI), ACP's `protocolVersion` and
    `agentCapabilities`.
  - A table of tested versions per assistant (`server/workercompat.mjs`):
    tested, untested-newer (runs, says so in the worker's details), known
    broken (does not start structured; starts the TUI and says why).
  - Unknown event types are logged and ignored; an unknown server request is
    answered with an error so the assistant never hangs on it.
  - A malformed stream, a protocol error, or a request the runner cannot
    map: the runner stops the structured process and opens the TUI on the
    same session (section 6), and the Desk says "Codex 0.170 changed its
    events: this work runs in its terminal until Ravenry is updated". Work
    never stops because of a stream change.
  - Recorded streams (the measured runs, then real ones with secrets
    stripped) are the fixtures of the runner's tests, so a new version's
    differences show up as a failing replay before the person meets them.
- **A stuck process.** No event for 5 minutes while a turn runs and no card
  is open: a call "Seems stuck for 5 min: Stop it, Open in terminal, Keep
  waiting". A long command the stream says is running (a tool call started
  and not ended) is not stuck. Stop that is not honoured: SIGINT, then
  SIGTERM, then resume (section 4).
- **Quota, billing and sign-in.** Read from the stream, never guessed:
  - Claude Code `rate_limit_event` (status, window, utilization, reset),
    `system/api_retry` with `error` `rate_limit`, `billing_error`,
    `authentication_failed`, `oauth_org_not_allowed`;
  - Codex `account/rateLimits/updated`, a turn's error;
  - OpenCode `session.error`; ACP errors and stop reasons.
  A worker out of its plan's window becomes a call on its piece of work:
  "Out of Claude usage until 18:00" with Continue at 18:00 (the runner sends
  "go on" at the reset), Hand it to another assistant (a fresh worker of
  another assistant, given the hand-off, as Talk's assistant switch does),
  and Open in terminal. Ravenry never switches to an API key or another
  plan by itself. Signed out: "Sign Claude Code in again", which opens the
  assistant's own sign-in in a pane; Ravenry never sees the credential.

## 9. What the person sees that changes **[person: a picture round before any of it is built]**

Only described here. Each needs pictures first (variants side by side, Mac
and phone, the approved Desk and card designs as the starting point).

**On the Mac:**
- A worker's card on the Desk: its Now line from the stream (the call it is
  making, the last thing it said) instead of a screen excerpt.
- A permission card from a worker: the tool and exact input (a command, a
  file with its diff), the assistant's reason, Allow once, Allow for this
  session (with what it covers), Edit where offered, Refuse with a reason.
  How it differs from today's approve card (the agent proposing a command
  that Ravenry runs) needs a look of its own.
- A question card from a worker's native question (several questions in one
  request, options with previews).
- The message box on a working worker: Steer (when the assistant can) or
  Stop and say this, and Stop.
- Open in terminal and Back to cards, and how the Desk shows who drives the
  session now (cards or its terminal).
- Trace for a stream worker: the readable log pane beside the calls page.
- The failure calls (stuck, stream changed, out of usage, signed out).
- The plan's usage window per assistant (a real number now: Claude Code's
  `rate_limit_event`, Codex's rate limits), where TALK.md left "no meter is
  drawn" for want of one.

**On the phone:** the same cards and calls in the Desk and the alert
(answer from the notification as today), Stop and Steer on a worker's page,
the calls page as Trace, Open in terminal opening the Live screen on the
TUI after the takeover.

## 10. The switch **[mine, and the person's go]**

- The registry gains `transport` per assistant: `pty` (today) or `stream`,
  and `caps.stream` for those that have one.
- A setting "Run new work with cards" per assistant, off until the person
  turns it on after using it on real work, as the checker's was. Off: every
  start is exactly today's. On: new pieces of work, Talk's Start it and
  hand-offs start stream workers; New session (the plain terminal) never
  does.

## 11. Build plan (each step keeps the daily flow working)

0. **The picture round** for section 9 (about 30 minutes, no build): the
   permission card, the question card, the Desk worker card, Steer and Stop,
   Open in terminal and Back to cards, Mac and phone. Nothing in step 1
   needs it.
1. **One Claude Code worker on stream-json, reusing today's screens.**
   `workerrun.mjs` (Claude Code only) in a labelled pane, events.jsonl,
   status, the socket; `workers.mjs` with `deliver()`; started only by
   `ravenry work start --stream <work>` from a terminal (no button yet). A
   permission request opens today's approve card (its text the tool and
   input; Run is Allow once, Refuse is deny with the reason). Reply and a
   card nobody waited on reach it through `deliver()`. Stop from the
   session's existing stop. Take over by pressing T in its pane (the pane's
   own line says so), hand back by quitting the TUI. The registry setting
   stays off, so nothing else changes. Tests: a stand-in `claude` that
   replays the recorded stream (no model run), the runner's permission
   round trip, `deliver()` on both kinds, the takeover. One real piece of
   work on the person's Mac before step 2.
2. **Questions, steering, resume.** AskUserQuestion as ask and pick cards,
   Steer and Stop and say this, resume after a runner death and a hub
   restart, the calls page reading the stream. The step's visible parts as
   picked in step 0.
3. **Every hub line goes through `deliver()`.** The checker's failure line,
   the hand-off turn (and the Stop hook skipping stream panes), the plan
   start, Talk's Start it; Open in terminal and Back to cards as buttons on
   the Mac and the phone; the setting for Claude Code, off.
4. **Codex on app-server.** Approvals (with Allow for this session),
   requestUserInput (secret included), `turn/steer`, `turn/interrupt`,
   `thread/resume`, rate limits, the takeover with `codex --no-daemon
   resume`. Its setting, off.
5. **OpenCode on `serve` and Antigravity CLI on ACP.** Permissions,
   questions, abort or cancel, resume, the takeover (`opencode attach`,
   `agy --conversation`); Stop and say this where there is no steer.
6. **Failure handling complete.** workercompat.mjs with the tested versions,
   recorded-stream replays for all four, the stuck watchdog, the usage
   window on the Desk, the quota and sign-in calls, the stream-changed
   fallback to the TUI.
7. **The person's go.** After a real week per assistant, the setting on by
   default for that assistant; the PTY path stays for New session, the
   takeover and the fallback.

Each step: its FEATURES rows, its tests, one picture per screen changed, a
local install, the person's daily use before the next.

## Step 1, as built (2026-11-30)

What step 1 is now, where it differs from the plan above, and why:

- **Started by** `ravenry work start --stream WORK` (WORK: the piece of work's
  id, or words of its title; only one with no session running; refused
  without `--stream`). `POST /api/workers/start` is open to programs: the
  person types it in their own terminal, which in Ravenry is a pane.
- **The runner** (`hub/server/workerrun.mjs`, the Claude Code part in
  `hub/server/workerclaude.mjs`) runs the person's own `claude` found as
  their terminal finds it, with the hub's session id (`--session-id`, so the
  hub knows the session from the first second), in a pane labelled
  `ravenry.role=worker`, `ravenry.work`, `ravenry.worker`,
  `ravenry.session=claude`, `ravenry.transport=stream`. Its socket is in
  the worker's folder, or in the user's temporary folder when that path is
  too long for a unix socket (status.json says where).
- **The permission card is picture A, not today's approve card** (the
  picks came before the build): kind `permission`, held by the hub
  (`checkpoints.takeHub`), its id the same across hub restarts, alerted
  once, its words from `cpwords.mjs` (permissionWords), answered on the Mac
  Desk, the phone Desk, the phone's own screen (opened from the alert) and
  the alert's own buttons (allow:once, allow:session, refuse). Allow for
  this session sends the request's own rule at the session level, and the
  runner keeps it (`--allowedTools`) for the later processes of the same
  work (a takeover, a hand back), so "until this work ends" holds.
- **Open in terminal and Back to cards are links already** (card A), on the
  Mac and the phone, as well as T in the pane and quitting the TUI. The
  confirm before stopping a moving turn ("It is working. Stop it and open
  its terminal?") is not built: Open in terminal stops the turn.
- **Words for a worker go through `workers.deliver`**, inside the hub's
  sendMessage, so the Desk's Reply, the chat, the phone's chat and a card
  nobody waited on all reach it through its stream; words sent while a card
  is open wait for its answer. After a takeover it is a terminal again and
  they are typed as today.
- **The stream wins** for the session's state and its Now line
  (`workers.overlay`); the piece of work carries `stream` (drive, since, the
  Now line, the model).
- **Tests:** `hub/tools/worker-test.mjs` (the round trip and a hub restart),
  `apps/phone/tools/worker-web-check.mjs`, `apps/macos/scripts/
  workercheck.mjs` (`--screen workers`), on `hub/tools/worker-fixture.mjs`
  and the stand-in `hub/tools/fake-stream-claude.mjs`, which replays
  `hub/tools/fixtures/workers/` (the recorded runs, cleaned).

Left for step 2 and later: AskUserQuestion as ask and pick cards; Steer,
Stop and Stop and say this (picture A); the full Trace (picture A); a runner
or claude that died resumed in its pane; the confirm before Open in terminal
stops a moving turn; every other hub line through `deliver()` (step 3);
Codex, OpenCode and Antigravity CLI; failure handling (step 6).

## Step 2, as built (2026-11-30)

What step 2 is now, where it differs from the plan above, and why. The
pictures picked: steer A and trace A (the phone's half), with card A and
permission A from step 1.

- **Recorded first, with the person's own `claude`** (Claude Code 2.1.332,
  two short prompts): its AskUserQuestion as a `can_use_tool` and the answer
  it took in `updatedInput.answers`; words sent while its Bash call ran,
  which it read inside the same turn (it added the option it was told to,
  no turn of their own); an interrupt with words sent at once after, which
  it answered as the next turn. Cleaned into
  `hub/tools/fixtures/workers/claude-run3-question-steer-stop.jsonl`, which
  the stand-in replays.
- **Its own questions** are ask cards held by the hub (`questionCardOf`):
  one card per question and one at a time (the first not answered yet), so
  "Question 1 of 2" then "Question 2 of 2"; the runner keeps the answers and
  sends them together once every question has one, as its terminal does.
  The card is today's ask card with its own lead (as permission A): "Claude
  Code asks" in purple, each option with what it means, "Something else?
  Type it here", "Its own question. Claude Code reads your answer as if you
  typed it in its terminal." The alert's buttons are its options. Not
  answered (decline), its reason goes back as the deny's message. A
  question that takes several answers (`multiSelect`) takes one option, or
  several named in words. Options with previews are not yet a pick card.
- **Steer and Stop** (picture steer A): words sent while a turn runs go into
  it (`delivered: 'into its turn'`, `steered`); the hub's state carries
  `stream.working`, `stream.steer` and `stream.line` ("It is running npm
  test.") for the box. `POST /api/workers/stop` (person-only) is Stop, and
  with `text` Stop and say this: the interrupt, then the words at once as
  the next turn (never steered into the stopped one), and a card it had
  open is withdrawn with "the turn was stopped". A turn that does not stop
  gets SIGINT after 10 s, and after 10 s more the process ends and the
  session goes on in a new one. Esc in its pane stops the turn too. On the
  Mac the box is in its session's panel (Working) and its chat; on the
  phone in its chat. The Mac's box has no photo button: the Mac chat has
  none yet.
- **A worker at work is listed on the Desk inside its piece of work**
  (`inWork` on its session's row): the clients draw its piece of work in
  Working, never this row, and open its panel and chat from it. On the Mac
  its line, pressed mid-turn, opens its session's panel; on the phone its
  line opens its calls page.
- **A runner that died** (killed, crashed, its process gone with no end
  written) starts again by itself, in a new pane (its old one closed) on
  the same session with `--resume` and the rules allowed for the session;
  one that died mid-turn is told first "Ravenry restarted while you worked.
  Look at where you were and go on." The third death in ten minutes is not
  started again: its piece of work says "Claude Code keeps stopping. Write
  to it to try again, or open its terminal." in red, and the next words
  sent (they go first) or Open in terminal (`--terminal`) start it again.
  A runner ended by a signal (its pane closed) is ended, as before: a
  reboot, which signals it too, is not told apart yet.
- **Open in terminal on a moving turn asks first**, in the Desk's own
  confirm (the Mac's confirm card, the phone's dk-confirm): "It is working.
  Stop it and open its terminal?", Cancel, Stop it and open its terminal.
- **The calls page from the stream** (picture trace A, the phone's half):
  the runner keeps `trace.jsonl` (what it did in one shape, each with its
  time: you, call, result, said, asks, answer, stop, end) and
  `/api/desk/trace` reads it for a worker: its calls, "Asked: ... you
  allowed" (or answered, refused) just before the call it asked for, "You
  steered: ..." where it was steered, its first words and last reply; its
  head has the cards chip, its foot Open in terminal and Say something in
  its chat. The Mac's Trace A (the calls beside its live log) is its own
  step.

Left for step 3 and later: every other hub line through `deliver()`; the
Mac's Trace A; options with previews as a pick card; a reboot told apart
from a pane closed; the switch; Codex, OpenCode and Antigravity CLI.

## Step 3, as built (2026-11-30)

What step 3 is now, where it differs from the plan above, and why. The
pictures: card A, permission A, steer A and trace A (the Mac's half now).

- **One delivery path.** Every line the hub gives a session goes through
  `workers.deliver(surfaceId, text, { kind, type })`: a worker on cards gets
  it through its stream; any other session, or a worker whose terminal is
  open, has it typed by `type()`, the caller's typing as today, its answer
  returned unchanged for a session that was never a worker. The kinds
  (`workers.KINDS`): the person's words, an answer nobody waited on, the
  checker's line (its rounds and the person's notes), the hand-off request,
  a plan's words (start, answer, pause, stop, resume), Talk's Start it, a
  review note, a page's button, a filmstrip, where its checks are, and a
  reply to a program (never a worker, so always typed). sendMessage's typed
  path is `typeInto` in server/index.mjs, unchanged. A menu pick and a
  page's prefill are not lines: a worker on cards refuses them, as before.
  Each line is logged with its kind and its path (`deliver: checker to
  ravenry:p... through its stream`).
- **A piece of work started on cards stays on cards.** `deliverToWork`
  sends a plan's words, Talk's Start it and the checker's line to its
  worker whether its runner runs, died, or stopped with the Mac (started
  again first, the line its first words), whatever the setting says now.
- **The setting** is `workerCards: { claude }` in the assistant settings
  (`POST /api/settings/assistant`, the person's), off until the person turns
  it on: on the Mac in Settings, Hand-off, New sessions ("Workers: Claude
  Code workers run on cards"), on the phone in Settings, Assistant. On, new
  work from the Desk (New work, in its own worktree when it gets one),
  Talk's Start it and a plan's start starts a worker on cards
  (`startOnCards`) for a project that would start Claude Code, on this Mac;
  New session never does. Off, every start is today's.
- **The hand-off on cards.** Its pane's Stop hook stands down (the runner
  gives its print-mode claude `RAVENRY_TRANSPORT=stream`, the standalone
  hook returns at once, the daemon's hook decider skips a pane on cards). At
  the end of each of its turns the hub runs the Stop hook's own decision
  (`decideStop`, on its session, transcript, folder and last words) and
  sends its request as a turn of its own (`fresh`: never steered into a
  running turn), and sees the hand-off written there too. Hand off now
  sends the same request at once when it is at rest. The fresh session is a
  worker on cards on the same piece of work (`replaces` the old one, which
  is over for the board at once); once the fresh one took its first turn,
  the old one's pane is closed.
- **A question whose options have previews** (AskUserQuestion's `preview`)
  is a pick card held by the hub, its own lead as the ask card's: each option
  a variant, the picture or page its preview names when it is a path on this
  Mac, else a page of its words (`previews/<card>-<n>.html` in the worker's
  folder, drawn as a pick draws a page). Picked (with or without a note) or
  answered in words, it goes back as its terminal takes it.
- **The Mac's Trace** (trace A): on the Desk, the folded Trace bar pressed
  with a piece of work on cards selected opens in place: its head (Trace,
  the pieces of work running as tabs, "cards drive", Open in terminal, Hide),
  what it did this turn on the left (its calls with your answers among them,
  "Asked: ... you allowed", "You steered: ..."), its live log on the right
  (the time, You, Run, Read, Said, Asks, a run's output under it in green or
  red, the call running lit with its seconds). Both from trace.jsonl
  (`/api/desk/trace`: `turn`, `turnCalls`, `log`), read every 1.5 s while it
  shows. A terminal session's Trace is today's.
- **A reboot is told from a closed pane.** The runner says who ended it
  (`endedBy` in status.json): `closed` when its pane's SIGHUP came with its
  daemon still answering (the person closed it), `system` on a SIGTERM first
  or a SIGHUP with its daemon's socket gone (ravenryd closes it before its
  panes: a reboot, a logout, ravenryd quitting). A worker the Mac ended is
  not ended for the board: its piece of work says "It stopped with the Mac.
  It goes on when Ravenry starts again, or when you write to it.", and it
  starts again on its session (told first when it was mid-turn) once a
  ravenryd started after it ended answers. One whose pane was closed is
  ended, as before.
- **Tests:** `hub/tools/worker-test.mjs` (deliver() for every kind on both
  paths, the setting both ways from a plan start, a preview pick, the Trace's
  log, the hand-off on cards, a reboot then a closed pane, and the checker
  end to end against a worker on cards: it fails, its line goes back through
  the stream, the worker fixes and commits, the checker proves it),
  `apps/phone/tools/worker-web-check.mjs` (the preview pick, the setting),
  `apps/macos/scripts/workercheck.mjs` (the Mac's Trace, the preview pick,
  the setting). The stand-in claude gained a question with previews, a
  checker fix, a hand-off and a turn with a permission and a slow run.

Left for step 4 and later: Codex on app-server (approvals with Allow for
this session, requestUserInput with secrets, `turn/steer`,
`turn/interrupt`, `thread/resume`, its rate limits, the takeover with
`codex --no-daemon resume`, its setting); OpenCode and Antigravity CLI;
failure handling (step 6: the stuck watchdog, the usage window, the quota and
sign-in calls, the stream-changed fallback); Move to cards for a session
started as a TUI.

## Step 4, as built (2026-11-30)

What step 4 is now, where it differs from the plan above, and why. The
pictures: card A, permission A, steer A and trace A, the same as Claude
Code's, with Codex's own words.

- **Recorded first, with the person's own `codex`** (Codex 0.166.0, its own
  login, three short turns on its default model): a command's approval, a
  file change's approval and a refusal; words steered into a running turn;
  a question (requestUserInput, in plan mode). Cleaned into
  `hub/tools/fixtures/workers/codex-run*.jsonl`; the protocol's own schema
  (`codex app-server generate-json-schema`, `generate-ts`) is what the
  stand-in `hub/tools/fake-codex-app-server.mjs` speaks, and its approvals
  offer what the recordings did: a command's accept, the rule and cancel
  (never acceptForSession or decline), a file change's the four the schema
  gives it.
- **The transport** (`hub/server/workercodex.mjs`, run inside the same
  runner: `workerrun.mjs --assistant codex`): the person's own `codex
  app-server --listen stdio://`, one per worker, never the shared daemon;
  initialize, then thread/start in its folder (no approval policy or
  sandbox of Ravenry's: the person's config decides, as in its terminal) or
  thread/resume of its thread; the person's words as turn/start, or
  turn/steer into a running turn with its id. Its items become the same
  trace.jsonl lines, status.json and pane log as a Claude Code worker's
  (a command as its shell's own words, `/bin/zsh -lc '...'` unwrapped; a
  file change as the file it writes), so the Desk, the Trace and the calls
  page draw it with no change. Its thread is Codex's to name: the hub takes
  it from the runner's status once started.
- **Approvals are the permission card A.** "Codex asks", Shell or File
  change in its folder, the command or the file with its lines. Allow once
  is accept. Allow for this session only where the request offers it
  (measured: a command's request under on-request lists accept, a rule
  for the person's own files and cancel, so no session line; a file
  change's takes acceptForSession), worded "Allow `the command` for this
  session" or "Allow its file changes for this session"; the runner keeps
  it, so a later process of the same work (a takeover, a restart) answers
  the same request itself. The rule kept in the person's files
  (acceptWithExecpolicyAmendment) is never offered. No Edit: Codex runs a
  command as it asked. Refuse is decline, else cancel (which ends the
  turn); a reason goes to it as words, into the turn after a decline, as
  the next turn after a cancel. Extra access (item/permissions) is allowed
  for the turn or the session, or refused.
- **Its questions** are ask cards, one at a time ("Codex asks", Question 1
  of 2, each option with what it means, its own words only where it allows
  them), the answers back together by question id. One that asks for a
  secret (`isSecret`) is ravenry's secret card ("Codex needs a secret",
  "Your secret goes to Codex and nowhere else"), typed on the Mac or in the
  phone's app; its value goes to Codex and is never in status.json,
  trace.jsonl, events.jsonl, the checkpoints, a log or the board's state
  (the test greps them). Not answered: empty answers, and its reason as
  words.
- **Stop** is turn/interrupt on the running turn; **Stop and say this**
  sends the words once the stopped turn has ended (Codex takes words sent
  while a turn is active into that turn).
- **The calls page** (the phone's Trace, every session's) starts its calls
  right under its head; its foot (Open in terminal, Say something in its
  chat) stays over the bottom bar. Before, a short page sat at the foot
  with an empty band under its head.
- **Its plan's window** (account/rateLimits/read, then its updates; Claude
  Code's rate_limit_event too) is on its session (`stream.usage`: percent,
  window, plan, "2% of its 30-day limit") and shows on the Trace's head, on
  the Mac beside the cards chip and on the phone on a line of its own under
  the head (412 px is full already). Its context from its token usage.
- **Open in terminal** runs `codex --no-daemon resume <thread>` in the same
  pane (measured: `--no-daemon` parses before `resume` and after it), after
  thread/unsubscribe and its app-server's end; **Back to cards** quits it
  and resumes the thread on a new app-server.
- **A model the account refuses** ("The 'gpt-5.4' model is not supported
  when using Codex with a ChatGPT account.", measured on this Mac's config):
  the same words again on the codexModel setting, else Codex's own default,
  as a board call does (server/codexexec.mjs); one the hub knows refused is
  not tried at all.
- **Its hooks keep its pane.** The person's Codex hooks fire in its
  app-server (measured: SessionStart, UserPromptSubmit, Stop, SessionEnd,
  the thread's id as the session's), and Ravenry's events hook and
  `ravenryd hook` took any app-server for the shared daemon and dropped the
  pane. A worker's own (`--listen stdio://`) serves one client in its
  pane's environment, so both now keep its pane
  (`assistanthook.mjs` sharedAppServer, `hook.go` sharedAppServer).
- **The setting** "Codex workers run on cards" (`workerCards.codex`), under
  Claude Code's on the Mac (Settings, Hand-off, New sessions) and the phone
  (Settings, Assistant), off until the person turns it on; with no Codex on
  this Mac it stays off and says so. On, new work for a project that would
  start Codex starts a Codex worker on cards. `POST /api/workers/start`
  takes `assistant`.
- **Tests:** `hub/tools/worker-codex-test.mjs` (the recorded runs replayed
  through the transport, a refused model, then the board with the
  stand-in), `apps/phone/tools/worker-codex-web-check.mjs`,
  `apps/macos/scripts/workercheck.mjs --codex` (`--screen workers-codex`).

Left for step 5 and later: OpenCode on `serve` and Antigravity CLI on ACP;
Codex's MCP form requests (`mcpServer/elicitation/request`, answered with an
error today, so Codex goes on without it); failure handling (step 6: the
tested versions, the stuck watchdog, the usage window as a call when it is
reached, the sign-in call, the stream-changed fallback); Move to cards for a
session started as a TUI. A live run of a whole worker on the person's
Codex through Ravenry's pane (the recordings drove the same app-server
directly; the board tests use the stand-in).

## Step 5, as built (2026-11-30)

What step 5 is now, where it differs from the plan above, and why. The
pictures: card A, permission A, steer A and trace A, the same as Claude
Code's and Codex's, with each assistant's own words and only what it offers.

- **Recorded first, live, with the person's own CLIs** (OpenCode 1.19.6 and
  Antigravity CLI 1.5.20, on this Mac, short turns): OpenCode on a server of
  its own with its config, data and state in scratch folders (no plugin of
  the person's, no credential: its free model needs none), Antigravity CLI
  with its files in a scratch `--gemini-dir` (so the person's hook groups
  never ran; its Google login is the person's, found by the CLI itself in
  the keychain, never read by Ravenry). Cleaned (ids and times as
  placeholders) into `hub/tools/fixtures/workers/opencode-run*.jsonl` and
  `antigravity-run*.jsonl`. Two measurements differ from the plan above:
  - **OpenCode steers.** Words sent with `prompt_async` while a bash call
    ran were read after that call, in the same run (its reply took them, no
    idle between), so OpenCode gets Steer, as Claude Code does.
  - **Antigravity CLI steers too.** A second `session/prompt` while one ran
    was taken in: the first prompt was answered `end_turn` at once, the call
    in flight went on, and the second's reply took both. So it gets Steer,
    and its turn ends when no prompt is open any more. Stop and say this is
    offered on all four, as planned.
  - Antigravity CLI offers only Allow (`allow_once`) and Deny
    (`reject_once`), for a command, a file written and a file edited alike:
    no "always", so its card has no session row. A Deny ends its turn.
  - OpenCode's `always` covers the patterns its request names (`echo *`;
    `*` for edits) and holds for that server only (a new server asked
    again); its `reject` takes the person's words in its own `message`
    field, and its turn goes on.
  - Antigravity CLI's own question (`ask_question`) comes as an ACP
    `elicitation/create` form when the client declares elicitation: one
    property per question, its options as `oneOf` (`const`, `title`), its
    own words in a `<key>_other` property.
- **OpenCode** (`hub/server/workeropencode.mjs`, in the same runner:
  `workerrun.mjs --assistant opencode`): the person's own `opencode serve
  --port <a free one> --hostname 127.0.0.1`, one per worker, never a server
  of the person's (OpenCode's own pick would take 4096, its default), with a
  password of its own (`OPENCODE_SERVER_PASSWORD`, in the runner's memory
  and its children only; every request carries it). A session made with
  `POST /session`, or the worker's own on a new server (its store is
  OpenCode's); the person's words as `prompt_async`; its events (`GET
  /event`) into the same trace.jsonl, status.json and pane log. Its
  permissions are the permission card A ("OpenCode asks", Bash or Edit in
  its folder, the command or the file with its lines): Allow once (`once`),
  "Allow `echo *` for this session" or "Allow its edits for this session"
  (`always`, what it covers from its own patterns; kept by the runner, so a
  new server is answered the same without a card), no Edit, Refuse
  (`reject`, the person's reason in its `message`). Its questions (its
  question tool) are ask cards one at a time, the answers back together in
  its questions' order; not answered is its `reject` (its turn ends), the
  person's words then as the next turn. Stop is `abort`. Its model by its
  own name ("DeepSeek V4.1 Flash Free") and its window from its providers'
  list, read at its start.
- **Antigravity CLI** (`hub/server/workeracp.mjs`, `--assistant
  antigravity`): the person's own `agy acp`, one per worker: `initialize`
  (elicitation declared; no file system or terminal of the client's),
  `session/new` in its folder or `session/load` of its conversation (the
  replay is never written down again), `session/prompt`, its updates into
  the same files. Its permissions are the permission card A ("Antigravity
  CLI asks", Run command or Write file in its folder): Allow once and Refuse,
  the options it sent, back by option id; a reason goes as its next turn. An
  "always" option, when an ACP assistant sends one, is the session row.
  Its questions are ask cards, back as one form (an option as its value,
  words in its "other" field). Stop is `session/cancel`, and a request open
  then is answered cancelled. Its model by its own name ("Gemini 4
  Hydrogen", its model option, as its terminal's footer says it) and its
  context from `usage_update`. `ACP_CLIS` holds each ACP CLI's words, so an
  assistant added later that speaks ACP is one entry.
- **Open in terminal**: OpenCode's server stays and `opencode attach <its
  server> --session <id> --dir <folder>` runs in the same pane with its
  password, so what was allowed for the session holds there; Back to cards
  is the same server, its events again (a permission or a question asked
  meanwhile comes back as a card). Antigravity CLI: `session/close`, its
  process ends, `agy --conversation <id>` in the same pane; Back to cards is
  `session/load` on a new `agy acp`.
- **On the board without hooks.** A session reached the board from its
  hooks' events; neither Ravenry's OpenCode plugin nor its Antigravity hook
  group is installed on the person's Mac. The hub now tells itself a
  worker's session as soon as its runner names it (`workers.tellBoard`: its
  SessionStart in its pane, as its hook would say it), for every assistant.
  Ravenry's OpenCode plugin, where installed, stands down on a permission
  inside a worker's server (`RAVENRY_TRANSPORT=stream`): its runner holds
  it.
- **The setting** "OpenCode workers run on cards" and "Antigravity CLI
  workers run on cards" (`workerCards.opencode`, `workerCards.antigravity`),
  under Codex's on the Mac (Settings, Hand-off, New sessions) and the phone
  (Settings, Assistant), off until the person turns it on, "not installed on
  this Mac" when absent. `POST /api/workers/start` takes them.
- **The calls page's head** keeps its cards chip whole: a long model name
  gives way with an ellipsis (it cut the chip at 412).
- **Tests:** `hub/tools/worker-opencode-test.mjs` and
  `worker-antigravity-test.mjs` (the recorded runs replayed through each
  transport, then the board with the stand-ins `hub/tools/fake-opencode.mjs`
  and `fake-agy.mjs`, which offer only what the real ones offered: every
  line kind delivered, the cards, Steer, Stop, Stop and say this, the Trace,
  Open in terminal and Back to cards, the setting),
  `apps/phone/tools/worker-more-web-check.mjs`, `apps/macos/scripts/
  workercheck.mjs --opencode` and `--antigravity` (`--screen
  workers-opencode`, `workers-antigravity`).

Not run live: a whole worker through Ravenry's pane on the person's own
OpenCode and agy (the recordings drove the same servers directly; the board
tests use the stand-ins), `opencode attach` and `agy --conversation` on a
conversation made over ACP (the stand-ins' terminals stand in; the
conversation's id is its file's name in Antigravity CLI's store, measured).
Found on this Mac: the person's cmux hook group in `~/.gemini/config/
hooks.json` refuses every Antigravity CLI tool outside cmux (its PreToolUse
answers `{}`, measured in the research run), so an Antigravity CLI worker
in a Ravenry pane meets that refusal until the group allows it there;
Ravenry does not touch another tool's group.

Left for step 6 and later: failure handling (the tested versions with
OpenCode's `/doc` and ACP's `protocolVersion`, the stuck watchdog, the usage
window as a call, the sign-in calls, the stream-changed fallback); Codex's
MCP form requests; Move to cards for a session started as a TUI; OpenCode's
other permissions (web fetch, outside its folder) seen live.

## Step 6, as built (2026-12-01)

What step 6 is now, where it differs from the plan above, and why. The
pictures: every failure call is the permission card A (step 0's pick) with
its assistant's lead in purple and a mark of its own (a clock, an
hourglass, a key, a box it left, an i), its answers as the card's rows, the
first blue, and a note on the purple tint under it.

- **The tested versions** (`hub/server/workercompat.mjs`), measured on this
  Mac, never a model run for these:

  | Assistant | CLI tried | Its protocol, as it says it |
  | --- | --- | --- |
  | Claude Code | 2.1.332, 2.1.333 | stream-json; system/init names its session, its version and its capabilities |
  | Codex | 0.166.0 | app-server; its schema (`codex app-server generate-json-schema`): 106 client requests, 10 server requests, 85 notifications (`hub/tools/fixtures/workers/codex-schema-methods.json`, method names only) |
  | OpenCode | 1.19.6 | `opencode serve`; GET /doc is OpenAPI 3.1.0, info.version 1.0.0, 162 paths (`fixtures/workers/opencode-doc.json`, paths only), read from a server with scratch config and data |
  | Antigravity CLI | 1.5.20 | `agy acp`; initialize answers protocolVersion 1 |

  A version not in the table runs on cards and the board says so once,
  quietly (never an alert): "Claude Code is a newer version",
  "Claude Code 2.1.400 is new to Ravenry", the version tried, OK (kept
  in workers.json `told`, never said again for that version) and Run it in
  its terminal instead. 2.1.333 (this Mac's own Claude Code on 2026-12-01)
  was tried live the step 1 way, through Ravenry's runner outside any
  board: the person's own `claude` on their own login, on haiku, with only
  Ravenry's events hook and that writing to a scratch folder (`--setting-
  sources local`, `--settings`): its system/init (its session, 2.1.333, its
  capabilities with interrupt_send_now_v1), a Bash permission request
  allowed once and run, words steered into a running `sleep` (read in the
  same turn), Stop (its interrupt, the process kept), `--resume` with the
  earlier turns in context, its hooks firing in print mode, no line that is
  not JSON. It is in the table, so the person does not meet the note for
  it. A
  version listed broken (`BROKEN`, none found) starts in its terminal.
  Where the assistant says what it offers, that is read: Codex on a version
  not tried has its schema generated once (`--out` in the worker's folder)
  and checked for the requests and notifications the runner uses; OpenCode's
  /doc is read at every start for the routes it calls; ACP's protocolVersion
  at initialize. A gap moves the work to its terminal before anything is
  sent (below).
- **Stuck.** A turn with no word from it for 10 min (Claude Code: its
  stream says a reply only once whole, and a long file written comes as one
  message after minutes) or 6 min (Codex, OpenCode, Antigravity CLI say
  their words and thoughts in pieces as they come), with no card open, no
  limit said and no call running (a command running long is never stuck;
  OpenCode's server heartbeat never counts as a word): "Claude Code seems
  stuck", "No word from it for 10 min", the last thing it did (the words it
  was saying, else its Now line of this turn), Stop the turn, Wait 10 more
  minutes (asked again if it stays quiet), Open in terminal. Any word from
  it withdraws the call ("it is moving again").
- **Its plan's limit**, from its own data, never guessed: Claude Code's
  rate_limit_event with status rejected (its resetsAt, its rateLimitType)
  and its message's `error: rate_limit` ("You've hit your session limit ·
  resets 6:30pm", read in its own code); Codex's turn failed with
  codexErrorInfo usageLimitExceeded and its rate limits (the window at its
  limit, its resetsAt); OpenCode's session.status retry with its own action
  (account_rate_limit) and `next`; Antigravity CLI's error words (its own
  pattern: RESOURCE_EXHAUSTED, "exhausted your capacity", "reset after
  2h0m0s"). The call: "Claude Code is out of usage", "Out of Claude Code
  usage until 18:30" (`{reset}` in the hub's words, said by each client in
  its own time: today's time, "tomorrow 09:00", a weekday), its own words,
  Go on at 18:30 (the runner sends "Your usage limit has reset. Go on where
  you stopped." 30 s after its reset), Open in terminal, Leave it stopped.
  With no reset said: Try again now. OpenCode tries again by itself: Let it
  wait, Stop the turn, Open in terminal. Ravenry never switches it to an API
  key or another plan. Not built: "Hand it to another assistant" (section 8):
  a fresh worker of another assistant given the hand-off is its own piece of
  work.
- **Signed out**, in its own words: Claude Code's `error:
  authentication_failed` or its own "Not logged in · Please run /login"
  (measured); Codex's account/read with no account (requiresOpenaiAuth) and
  a turn failed unauthorized ("Your access token could not be refreshed.
  Please log out and sign in again."); OpenCode's ProviderAuthError (a 401);
  ACP's auth_required (-32000, "Authentication required"). The call: "Claude
  Code is signed out", "Sign Claude Code in again", Open its terminal to sign in
  (its own sign-in run in its pane: `claude auth login`, `codex login`,
  `opencode providers login`, `agy acp --login`, read in each one's own help
  and code; the stream process ends first, so the next one reads the new
  login), Try again (signed in somewhere else: a new process, its last words
  again). Once its sign-in ends the work is back on cards on the same
  session and the person's last words go again. The Desk row says "Its own
  sign-in is open in its terminal." meanwhile. Ravenry never reads, stores
  or passes a credential: the CLI asks the person in its own terminal.
- **Its stream changed**: a request the runner does not know (answered with
  an error, so it never hangs; Codex's and ACP's own known ones it does not
  serve are only answered), a protocol version it does not speak, a schema
  or /doc gap, five lines in a row (or twenty in all) that are not its
  protocol. The work moves to its terminal on the same session (Open in
  terminal's own flow; Claude Code before its first turn starts its terminal
  under the same session id), the row says "It moved to its terminal at
  14:12: a request it calls review_plan_v9. Back to cards once Ravenry is
  updated.", and the call: "Codex moved to its terminal", "Codex 0.170.0
  changed how it talks to Ravenry", what Ravenry did not understand, Open its
  terminal (the Mac opens its pane, the phone its Live screen), Try cards
  again, OK. Work never stops because of a stream change.
- **Codex's MCP forms** (mcpServer/elicitation/request): a form whose
  fields are choices, a yes or no, numbers or words is its question cards,
  one at a time ("Codex asks", "Its MCP server asks. linear asks through
  Codex; your answer goes back to it as its form takes it."), its content
  back as the schema takes it (an option's value, a boolean). Any other (a
  link to open, a form of its own kind) is a call: the link on the well,
  Answer in its terminal (the request cancelled, its terminal opened: Codex
  asks again there when told to go on), Decline (it goes on without it).
- **Counts**: a worker whose pane was closed tells the board its session
  ended (`SessionEnd`, as its start was told), so it is never left on the
  board as a session back to the person (a killed process cannot say so
  itself); the Desk counts only the rows it lists; and the Mac's projects
  column, its header and the Desk's row in its sidebar count the calls Your
  calls shows (a session with two cards is two calls), as the phone's badge
  and chips already did.
- **The card's band** at 412 (and a narrow Mac window): beside a long lead,
  the step and the proofs give way whole from the right ("· 0 of 1
  proven", then "Step 1 of 2"), never cut inside.
- **Calls on the board**: kind `call`, held by the hub
  (`workers.troubleOf`, `syncCalls`), its id from the worker, what and when,
  so a hub restart finds the same card; answered with `act` (one of its own
  answers, checked by the hub); withdrawn with why when the status no
  longer asks for it; alerted to the phone (its lead, its words, its reset
  as this Mac says the time), the untested note never. The phone's alert
  opens its card on the Desk.
- **The stand-ins** say each failure as the real CLI does: `fake-stream-
  claude.mjs` ("hit the limit", "go quiet", "new protocol", "garble",
  FAKE_STREAM_AUTH and `claude auth login`, FAKE_STREAM_VERSION),
  `fake-codex-app-server.mjs` (the same, account/read, `codex login`, its
  schema with FAKE_CODEX_SCHEMA_DROP, "mcp form", "mcp link"),
  `fake-opencode.mjs` (its retry with `next`, ProviderAuthError, `providers
  login`, /doc with FAKE_OPENCODE_DOC_DROP, review.asked, its heartbeat),
  `fake-agy.mjs` (RESOURCE_EXHAUSTED, auth_required and `acp --login`,
  session/request_review, FAKE_AGY_PROTOCOL).
- **Tests:** `hub/tools/worker-failure-test.mjs` (the table, the words,
  the runner alone on each gap, then the board for all four),
  `apps/phone/tools/worker-failure-web-check.mjs`,
  `apps/macos/scripts/workercheck.mjs --failures` (`--screen
  workers-failures`).

Not run live: a real limit, a real signed-out CLI and a real sign-in (the
person's own logins are never touched; the messages are read in each CLI's
own code, help and schema, and Claude Code's "Not logged in" was measured
in step 1), and a CLI version that really changed its stream.

Left for step 7 (the person's go, per assistant): a real week on each
assistant on cards, then its setting on by default; later versions tried and
added to the table, as 2.1.333 was; Hand it to
another assistant; Move to cards for a session started as a TUI; OpenCode's
other permissions (web fetch, outside its folder) seen live.

## Started from a conversation (2027-01-02)

A conversation's Start (hub/docs/TALKS.md) starts a worker with `resume` (the
conversation's own session: the runner's `--resume --opened`), `carry` (the
conversation in words, `--carry FILE`, used when that session does not open
or cannot) and `model` (kept on the record, for each time it starts again).
`--opened` matters to Codex alone: its thread talked in a read-only sandbox.

### What Start allows

The person pressed Start on that plan, so a few things no longer ask, for that
worker's process only (`hub/server/startedrules.mjs`): as Claude Code's own
permission rules on its command line (`--allowedTools`, and `--settings` for
the rules that ask), never in a settings file, never with a mode that skips
permissions. The record keeps them (`rules`), for each time the worker starts
again, and a hand-off's fresh worker has the same.

| Rule | When |
|---|---|
| `Read(//<the plan's file>)`, `Edit(//<the plan's file>)` | always |
| `Bash(ravenry ask *)`, `pick`, `approve`, `checkpoint`, `next` | always; never `secret`, which can run a program |
| `Edit(//<its copy>/**)` | it has a copy of its own (a worktree) |
| `Bash(git add *)`, `Bash(git commit *)` | it has a copy of its own, and a commit there runs nothing else: no commit hook, no hooks folder inside the copy |
| asks: each command above with `$(`, a backquote, `<(` or `>(` in it | always, so no other command hides in one |

Everything else asks as before: a push, another branch, a delete, tests and
any other command, a file anywhere else, `.git` and `.claude` in the copy. A
worker not started from a conversation has no such rule. Codex, OpenCode and
Antigravity CLI have none either: none of them says "this file, this folder,
this command" for one run in a way measured safe here.

## Files

- `hub/server/workerrun.mjs` (new): the runner, one transport module per
  assistant beside it (`workerclaude.mjs`, `workercodex.mjs`,
  `workeropencode.mjs`, `workeracp.mjs`), each turning its stream into one
  shape: turn started and ended, said, call started and ended, permission,
  question, usage, limit, error.
- `hub/server/workers.mjs` (new): starting a worker, `deliver()`, the
  socket client, status into the state, takeover and hand back.
- `hub/server/workercompat.mjs` (new): the tested versions.
- `hub/server/assistants.mjs`: `transport`, `caps.stream`, the takeover
  words; `server/sessionstart.mjs`: the stream start; `server/checkpoints.mjs`
  and `server/cardanswer.mjs`: cards raised by a runner, answers back to it;
  `server/sendback.mjs`, `server/handoffnow.mjs`, `hooks/handoff-stop.mjs`,
  `server/talk.mjs`: through `deliver()`; `server/trace.mjs`: calls from
  the stream.
- `daemon/cmd/ravenryd`: `ravenry work start --stream`; the pane label rules.
- Clients after step 0's pictures: `apps/macos` Desk and cards, `hub/public`
  phone views.
- Tests: `hub/tools/worker-test.mjs` with stand-in assistants replaying
  recorded streams (`hub/tools/fixtures/workers/`), never a real model in a
  test; a real run only by hand, as `opencode-test` and `antigravity-test`
  opt in.
