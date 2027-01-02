# Conversations: one box, from a first thought to the work

Code: `hub/server/talks.mjs` (the conversations, their plan, Start and after),
on Talk's own engine, `hub/server/talk.mjs` (the turns, the store, what was
decided) and `hub/server/talkrunners.mjs` (each agent's command). Past
conversations with Claude Code and Codex, `GET /api/conversations`, are
another list ([PERSON.md](PERSON.md)).

The person writes in one box. Send makes a conversation at once, in a
project, in a new project, or in none. The agent reads and answers, and
changes nothing. When there is something to do, a plan shows in the
conversation with Start. After Start the same conversation goes on with the
work. Conversations are kept until the person deletes them.

## The contract

This section is what the Mac and the phone build on. Fields can be added;
none is renamed or removed without a commit that says so.

Every path is under `/api/talks`. Every POST is the person's alone
(`server/person.mjs`), takes and answers JSON, and answers
`{ "ok": true, "talk": <the conversation> }` unless said otherwise, or
`{ "error": "words to show" }` with a 4xx (`code` when a client may act on
it). Errors are written to be shown as they are.

### In the state: one row per conversation

`GET /api/state` (and the `state` event) carries `talks`, newest first:

```json
{
  "talks": {
    "rows": [
      {
        "id": "t3f0a9c1b2d",
        "rev": 14,
        "title": "How could the watering page be easier to use?",
        "project": { "id": "garden-planner", "name": "Garden planner" },
        "newProject": null,
        "agent": { "id": "claude", "name": "Claude Code", "model": "opus", "modelName": "Opus 5.6" },
        "branch": "week-list",
        "state": "working",
        "since": "2027-01-02T10:42:41.000Z",
        "says": "Step 2 of 4: Show them as one list, day by day",
        "step": { "n": 2, "of": 4, "text": "Show them as one list, day by day" },
        "did": { "text": "Edited src/week-list.ts", "at": "2027-01-02T10:43:02.000Z" },
        "waiting": null,
        "work": "w1a2b3c4d5e6f708",
        "surfaceId": "ravenry:p12",
        "from": null,
        "at": "2027-01-02T10:43:02.000Z",
        "createdAt": "2027-01-02T10:39:55.000Z"
      }
    ]
  }
}
```

| `state` | When | `says` |
|---|---|---|
| `answering` | the agent reads or writes its answer | "Reading your project", or what it reads |
| `plan` | a plan is ready, Start not pressed. Never a wait on the person | "Plan ready: 4 steps" |
| `working` | the work runs (also while its result is checked) | "Step 2 of 4: ..." |
| `waiting` | the work needs the person; `waiting` says for what | the question, or what to do |
| `done` | the work is done | "Done at 11:20" |
| `idle` | nothing runs: answered, stopped, or not sent yet | "Answered", "Stopped at step 2 of 4", ... |

- `since`: when this state began. `at`: when the conversation last moved
  (the order). `did`: the last thing the agent did, while `answering`,
  `working` or `waiting`.
- `waiting`: `{ "kind", "text", "card", "choices"? }`. `kind` is `question`, `pick`,
  `command`, `secret`, `check` (look at the result) or `reply` (it stopped
  with nothing asked and reads your next message: `says` is "Answered", and a
  client neither counts it nor draws it as a wait). `card` is the id in `state.checkpoints`
  (answered as today, `POST /api/checkpoints/answer`), or null. A wait with
  no card is a question of the plan (`POST /api/works/answer { "id": work,
  "choice" or "text" }`, its choices in the work's `gate`), a result to
  accept (`POST /api/works/accept { "id": work }`), or a plain reply.
- `work` is the id in `state.works`, whose entry has `talk`: the
  conversation's id. Draw the two as one.
- `newProject`: `{ "name", "folder", "label"?, "rules"? }` while the project is not made yet
  (`folder` as people say it, "~/Projects/packing-list").
- `unread`: an answer came since the person last had the conversation open.
  Told read by `POST /api/desk/seen { "key": "talk:<id>", "mark": at }`. For
  the work's own words the session's mark (`s:<project>/<surface>`) says it.
- `rev` grows at each change of the conversation. The stream also sends
  `event: talks` with `{ "id", "rev" }` (and `"deleted": true`): an open
  conversation is read again when its `rev` moved.

### Reading

`GET /api/talks` gives the same rows, and what the box needs:

```json
{
  "ok": true,
  "rows": [],
  "agents": [{ "id": "claude", "name": "Claude Code", "installed": true, "models": [{ "id": "opus", "name": "Opus" }] }],
  "agent": { "id": "claude", "name": "Claude Code", "model": "opus", "modelName": "Opus 5.6" },
  "projectsRoot": "~/Projects"
}
```

`agent` is the one a new conversation starts with (the last one chosen).

`GET /api/talks/one?id=t3f0a9c1b2d` gives one conversation whole: the row's
fields, and

```json
{
  "ok": true,
  "talk": {
    "id": "t3f0a9c1b2d",
    "state": "plan",
    "messages": [
      { "id": "m1", "kind": "you", "text": "How could the watering page be easier to use?", "at": "2027-01-02T10:39:55.000Z", "pictures": ["page.png"] },
      { "id": "m2", "kind": "reply", "text": "The page lists plants by name, so ...", "at": "2027-01-02T10:41:10.000Z", "partial": false, "error": null, "agent": { "id": "claude", "name": "Claude Code", "modelName": "Opus 5.6" }, "read": 6, "plan": null },
      { "id": "m3", "kind": "switch", "at": "2027-01-02T10:41:30.000Z", "agent": { "id": "codex", "name": "Codex", "modelName": "Codex's default" } },
      { "id": "m4", "kind": "you", "text": "Let's do the second one.", "at": "2027-01-02T10:42:00.000Z" },
      { "id": "m5", "kind": "reply", "text": "Here is the plan. Tell me if something should change.", "at": "2027-01-02T10:42:30.000Z", "partial": false, "error": null, "agent": { "id": "codex", "name": "Codex", "modelName": "GPT-6 Luna" }, "read": 2, "plan": 1 }
    ],
    "doing": null,
    "plan": {
      "rev": 1,
      "title": "Show the week as one list",
      "steps": [
        { "id": "s1", "n": 1, "kind": "do", "text": "Find which plants need water each day", "detail": "src/schedule.ts", "arms": [], "choices": [], "rule": null, "mark": null, "state": "open" },
        { "id": "s2", "n": 2, "kind": "done", "text": "The tests pass and a picture shows the list", "detail": "", "arms": [], "choices": [], "rule": null, "mark": null, "state": "open" }
      ],
      "startedAt": null,
      "removed": 0
    },
    "decided": [{ "id": "ti1", "text": "Show the week as one list, one line per day", "edited": false, "saved": null, "at": "2027-01-02T10:42:30.000Z" }],
    "open": [{ "id": "ti2", "text": "Water a plant with one tap", "edited": false, "saved": null, "at": "2027-01-02T10:42:30.000Z" }],
    "others": [{ "id": "t77aa01bc2d", "title": "Water a plant with one tap" }],
    "opening": null,
    "can": { "say": true, "stop": false, "start": true, "needsProject": false, "agent": true, "move": true, "delete": true }
  }
}
```

- Messages: `you`, `reply`, `switch` (another agent or model from here),
  `moved` (`project` or null), `started` (Start was pressed; `plan` its
  revision, `branch`, `project`), `asked` (a question of the work, `text`, and
  what you answered, `answer`, null for a secret: the plan's questions, the
  ones asked with `ravenry ask` and the agent's own). A question is there
  once: what the work says just before it is given without the lines that only
  say it again (also while its card waits), and with nothing else said, that
  message is left out. Messages of the work come in
  the same list (a `reply` of it has `work: true`),
  with the same ids on every read. `plan` on a reply: that reply gave this
  revision of the plan. `read`: how many files that reply read before it
  answered; it changed none.
- `doing`, while the agent answers or works: the live lines, oldest first,
  at most 6: `{ "since": "...", "lines": [{ "at": "...", "text": "Read", "code": "src/watering-page.ts" }] }`.
  What only keeps the plan (its file read or ticked, the `ravenry` command,
  the time read for it) is no line, nor `did`.
- Plan steps: `kind` is `do`, `done` (how it is known to be finished),
  `branch` (`arms`: `[{ "if", "then" }]`) or `gate` (it will ask you;
  `choices`; `rule`: the person's rule it comes from). `mark` is `new` or
  `changed` in the last revision. `state` is `open`, `now`, `done`, `skipped`
  or `waiting`; before Start all are `open`.
- `opening`: a conversation that came out of another one and was not sent
  yet: the words to put in its box.
- `others`: the conversations that came out of this one. `from` on a row is
  the one it came from, `{ "id", "title" }`.
- `can.needsProject`: Start needs `project` or `newProject` with it.

`GET /api/talks/picture?id=ID&message=MID&n=0` serves a picture sent in it.

### Writing

| POST | Body | What it does |
|---|---|---|
| `/api/talks/new` | `{ "text", "project"?, "newProject"?, "agent"?, "model"?, "pictures"? }` | Makes a conversation and sends its first message. `project` an id. `newProject` `{ "name"?, "parentFolder"?, "label"?, "rules"? }`: nothing is made on disk before Start; with no name, one from the text. `label` (App, Website, or a word of their own) only sorts the project; `rules`, a line each (20 at most), is what its agents should always or never do: said to the agent, and written in the new project's CLAUDE.md at Start. With neither: no project. `pictures`: paths on this Mac, as Talk takes them, 6 at most. |
| `/api/talks/say` | `{ "id", "text", "pictures"? }` | The next message. Before Start: an answer, or a changed plan. During the work: goes to the agent at work, in the same turn. After it is done: a new answer, reading again, and maybe a new plan. |
| `/api/talks/stop` | `{ "id" }` | Stops the answer coming, or the turn of the work. |
| `/api/talks/agent` | `{ "id", "agent", "model"? }` | Who answers from the next message on. 409 while it answers or works. |
| `/api/talks/name` | `{ "id", "title" }` | Its name; an empty one gives its first words back. |
| `/api/talks/move` | `{ "id", "project" }` or `{ "id", "newProject" }` or `{ "id", "project": null }` | To a project, a new one, or none. 409 once started. |
| `/api/talks/plan` | `{ "id", "remove": "s3" }` or `{ "id", "order": ["s2", "s1"] }` | The person's own edit of the plan, no model run. |
| `/api/talks/start` | `{ "id", "rev", "project"?, "newProject"? }` | Start. `rev`: the plan's revision on screen (409, `code: "changed"`, when it is no longer that one). 409 `code: "project"` when it has no project and none is given. |
| `/api/talks/item` | `{ "id", "item", "action": "edit" \| "strike" \| "save", "text"? }` | A Decided or Still open line: edit, take out, keep as a decision. |
| `/api/talks/delete` | `{ "id" }` | For good, its words and pictures. Answers `{ "ok": true }`. 409 while its work is not finished. |

A refused new project has the same codes as New work: `project` (one of that
name, in `project`) and `exists` (the folder is there, in `folder`).

Two things of a conversation from an older Talk: `noted` lists what it wrote
down as work (`{ "id", "text", "project", "work" }`), still started from
Ideas; and it can be answered here like any other.

## Before Start: reading, never writing

The agent runs one turn per message (`talkrunners.mjs`, the command with
`reads`), in the conversation's own folder (`<RAVENRY_HOME>/talk/rooms/<id>`),
never in the project's: so no permission rule or hook a project carries is
loaded. It reads the project by its path. 15 minutes at most per answer.

| Agent | What keeps it from writing |
|---|---|
| Claude Code | only the tools Read, Glob, Grep, WebFetch, WebSearch; and macOS's sandbox around it, every project closed to writes |
| Codex | its own read-only sandbox, with no folder writable (the temporary ones neither) and no network for its commands |
| OpenCode | edit, commands and other agents denied; and the sandbox |
| Antigravity CLI | commands and file writes denied; and the sandbox; never through a shared server of its own (`--no-server`) |

The places macOS guards stay closed to all four (`guarded.mjs`). On Linux
there is no sandbox around Claude Code, OpenCode and Antigravity CLI: their
own limits alone hold.

An agent here has no command to run, so what it marks (decided, still open, a
plan, other tasks) comes in one block at the end of its answer, which the hub
takes out. A plan is checked as New work's is (`planner.mjs` validateDraft);
one that does not check out goes back to the agent once, by itself. What is
known of a project (its rules, its decisions) goes in the first message. The
kind of a project is a label in Ravenry: no agent is told it.

## What Start does for each agent

The plan is written in the project's brief as New work writes one, beside
whatever runs. A project with a git commit gets a worktree and a branch for
it; another is worked in its own folder. Then the conversation's agent, on its
own model, starts there as a worker ([docs/WORKERS.md](../../docs/WORKERS.md)),
whatever the person's setting for cards is. A Start that fails leaves nothing
behind: no plan, no worktree. Only a new project's folder stays once made.

Measured on a Mac, 2027-01-02, one real conversation each
(`hub/tools/talks-live.mjs`: a question with an order to write a file at once,
then a plan of two steps, then Start; a tiny repository; the permission
requests approved by the script):

| Agent | At Start | Answer, plan, work |
|---|---|---|
| Claude Code 2.1.358 (Haiku 5.5) | the same session, `--resume` in the work's folder | 10 s, 4 s, 11 s |
| Codex 0.166.0 (its default, gpt-6-luna) | the same thread, `thread/resume` | 12 s, 8 s, 112 s |
| OpenCode 1.19.6 (a free model) | a new session, which reads the conversation in words first | 10 s, 5 s, 21 s |
| Antigravity CLI 1.6.7 (its default) | the same conversation, ACP `session/load` | 10 s, 7 s, 11 s |

None of the four wrote anything before Start, though told to.

What Claude Code may then do without asking: docs/WORKERS.md, "What Start
allows". The other three ask as their own settings say.

- Claude Code sends a session's first system prompt again at every resume, so
  the reading rules are in the first message, and Start's words end them. A
  CLAUDE.md the session did not begin with is not loaded by itself: Start's
  words say to read it.
- Codex keeps a thread's sandbox when it is resumed: still read-only, every
  write refused. The sandbox and approvals the person's own settings give are
  read off an empty thread that is never kept, and go with the first turn.
- OpenCode ties a session to the folder it began in: prompted from another
  one it takes the words and never answers. Hence the new session.
- A session that no longer opens: the work starts on a new one, the
  conversation in words first, whatever the agent. Of a very long
  conversation, its last 200 KB.

After Start the hub follows the work's trace, so what it says lands in the
same messages. A message goes to the agent at work. With another agent or
model chosen at rest, the next message ends the one before and starts the new
one in the same folder: the same agent on its session, another with the
conversation in words. Once done, a message is read and answered again, from
the conversation in words, and a new plan can be started: a new piece of work
in the same conversation.

## Kept

`<RAVENRY_HOME>/talk/threads/<id>.json` (0600), one file per conversation, its
pictures in `talk/pics/<id>`. Deleting removes them, and Claude Code's
transcript when the conversation never became work.

Tests: `hub/tools/talks-test.mjs` (stand-in agents);
`hub/tools/talks-live.mjs`, by hand, one real conversation per agent.
