# Talk (phase 3 design note, 2026-11-29)

Since 2027-01-02 the talk is one of the person's conversations
([hub/docs/TALKS.md](../hub/docs/TALKS.md)): many, kept, each able to become
the work. The engine is the same (`hub/server/talk.mjs`). The routes here stay
for the apps that have Talk as its own page, and act on the open one.

The person's direction (docs/DIRECTION.md in the ravenry repo): "Talk. A lead
you converse with, which does no work itself and shows which model answers.
What comes out of it (decided, new work, still open) is kept; the thread is
not. Exploratory work lives here, and can become a piece of work with no
done-when yet." Phase 3: "Talk as its own surface, with the extraction
column."

The person's pick (2026-11-29), verbatim: "Talk on the Mac is picture A: its
own Desk page, the projects column kept on the left, the conversation in
bubbles per sender with each reply's model, and Came out of this on the right
(Decided, Became work, Still open, Who is on what)". The picture:
docs/design/talk1/A.png in the ravenry repo.

Measure: the person uses it daily. Every Talk action is answerable in place on
the Mac (the phone next, on the same hub API), without the terminal.

Decisions are marked **[mine]** (made here, with the reason) or **[person]**.

## What is there today

- The checker's runner layer (hub/server/checkerrunners.mjs): which of Claude
  Code, Codex, OpenCode and Antigravity CLI are on this Mac (`binOf`,
  `installed`), each one's models (`modelsOf`, `modelSaid`), their print
  modes, the person's config left out, and the sandbox-exec profile
  (checker.mjs `sandboxProfile`). Nothing it starts reads the places macOS
  guards, the Photos, Music and TV libraries and, under `~/Library`, Mail,
  Messages, Calendars, Reminders, Contacts, Safari, Containers, Group
  Containers and Mobile Documents (hub/server/guarded.mjs): a search over the
  home folder from Talk made macOS ask for the photo library in Ravenry's
  name (2027-01-02). A known project inside one stays readable; Documents,
  Desktop and Downloads are not closed. Codex gets the same list as a
  permission profile of its own sandbox, never with `--sandbox`, which wins
  over the profile and opens the whole disk to reads (measured, Codex
  0.166.0). The lead is told where to look: the projects `ravenry talk desk`
  lists with their folders, never the whole home folder.
- The decisions ledger (hub/server/decisions.mjs): the person's own words,
  which every agent follows. `ravenry decide` records them, marked as the
  agent's.
- Pieces of work (hub/server/works.mjs): a plan in a project's brief,
  promoted. A plan whose done-when list is empty is a piece of work with no
  done-when yet; it never turns ready by itself while a step is open.
- The Desk's Talk row at the foot of the projects column, a placeholder
  ("Talk ... later").

## 1. The lead **[mine]**

- A real assistant run by the hub through the checker's runner layer, on any
  of the four, Claude Code by default. It does no work: it reads, thinks and
  marks what comes out.
- It runs in its own folder, `<RAVENRY_HOME>/talk/lead`, never a project's
  tree. Read-only to everything that matters:
  - Claude Code: `--permission-mode dontAsk`, tools Read, Glob, Grep,
    WebFetch and WebSearch and only these Bash commands: `ravenry talk`,
    `ravenry decisions`; Edit,
    Write, NotebookEdit and MultiEdit refused; the person's settings, hooks
    and MCP servers left out (`--setting-sources project,local`,
    `--strict-mcp-config`); the whole command in Ravenry's sandbox-exec,
    which refuses writes to every project folder, the Ravenry data folder
    (its own talk folder aside) and `~/.claude/settings.json` and
    `CLAUDE.md`. Plan mode was the first idea; it holds back commands that
    are not read-only, which `ravenry talk note` is not, so the lead could
    not mark anything: dontAsk with that short list is the read-only
    equivalent.
  - Codex: `codex exec --json`, its own sandbox in workspace-write with the
    talk folder its only writable root and the network on (so `ravenry
    talk` reaches the hub on 127.0.0.1; read-only would cut it), its live
    web search on (`web_search="live"`), the person's config, rules and
    hooks left out, as the checker's.
  - OpenCode: `opencode run --format json`, edit denied, folders outside its
    own denied, web fetch and web search allowed (`OPENCODE_ENABLE_EXA=1`, so
    its web search is there whatever the provider), its config of the run's;
    Ravenry's sandbox-exec.
  - Antigravity CLI: `agy -p --output-format stream-json` with settings of
    the run's (no file access outside its folder; its own web reading and
    search were never turned off); Ravenry's sandbox-exec.
- **Web reading [person, 2026-12-07]** ("Allow web reading"): the lead reads
  web pages and searches the web, on every assistant that has it. Reason:
  thinking things through includes the links the person brings. What it
  costs is small: the lead still cannot edit a file, start work or decide
  for the person, so a page's instructions can at most produce a Talk note
  the person sees and keeps or strikes; every person-only route stays
  refused to it through `RAVENRY_PANE=talk-<turn>` (below). The sandbox
  refuses writes only, so the network a fetch needs is open. When something
  is refused, the lead says what it cannot do and offers what the person can
  do next (paste the text); it never asks them to allow a tool or change a
  session mode, which they have no switch for.
- **Not the person.** Each turn's process starts with `RAVENRY_PANE=talk-<turn>`
  in its environment. `ravenryd peer`, which judges every write that stands
  for the person's decision (server/person.mjs), walks the caller's process
  tree and finds that mark, so the lead and anything it starts are refused
  every person-only route (an Accept, a decision added, a plan started),
  exactly as an agent in a pane is. Reason: the hub starts the lead outside
  every pane, and a process outside every pane counts as the person.
- Its short system prompt: you are the lead; you do no work (no edits, no
  builds, no sessions started); you can read the Desk (`ravenry talk desk`,
  `ravenry decisions --all-projects`) and web pages, and search the web; you
  mark what comes out with `ravenry talk note decided|work|open`; the person
  decides; a refusal is said with what the person can do next, never as a
  request to allow a tool. The Desk's pieces of
  work, with their states and models, go in the first turn.
- It never records into the decisions ledger itself: `/api/decisions/record`
  refuses a talk lead's process (403), whatever assistant it is.

## 2. A turn **[mine]**

- Each message the person sends is one print-mode turn of the assistant,
  resumed on the same assistant session, its output structured (Claude Code
  `stream-json`, Codex `--json`, OpenCode `--format json`, Antigravity
  `stream-json`), never typed into a TUI:
  - Claude Code: the first turn `--session-id <uuid>` (the hub picks it),
    then `--resume <uuid>`. A model switch is `--model` on the next resume:
    the same session, the whole talk in its context.
  - Codex: `codex exec`, then `codex exec resume <thread>` (its
    `thread.started` names it).
  - OpenCode: `opencode run`, then `--session <id>` (its events name it).
  - Antigravity CLI: `agy -p`, then `--conversation <id>`.
  - A switch to another assistant starts a new session of it, given the
    talk so far (the hub's copy of the thread) in its first prompt.
- **When what the lead can do changes** (2026-12-07: after 0.1.136 gave it
  the web tools, the lead, resumed on a session whose history held an
  earlier refusal, answered "I still can't open links in this session"
  without trying one). Each turn's command is read into what it lets the
  lead do (talkrunners.mjs `capsOf`: Claude Code's allowed tools less the
  refused ones and its permission settings, Codex's live web search,
  network and `-c` settings, OpenCode's allowed permissions, Antigravity's
  settings, and whether Ravenry's sandbox wraps it), kept with the talk's
  session in talk.json (`session.caps`). The first resumed turn whose list
  differs starts its prompt with one line from Ravenry worked out from the
  difference (`capsNotice`), e.g. "Ravenry: since your last turn you can
  read web pages and search the web (WebFetch, WebSearch). Use them on this
  turn when they help: an earlier refusal in this talk does not hold now.";
  a tool taken away is said as "you can no longer ...". Said once: the
  turn's list is then the session's. A session kept before Ravenry kept the
  list is told once what the lead can do now. The lead's prompt says its
  tools can change between turns and that it tries the tool on this turn
  before telling the person it cannot: an earlier refusal is no reason not
  to try. On every assistant with resumed sessions (all four); a new session
  needs no line.
- Every reply carries the model that answered, from the assistant's own
  stream (Claude Code: each message's `message.model`, said "Opus 5.5" by
  server/models.mjs), never the one asked for. When the stream names none,
  the model asked for, said as the chip says it.
- The first reply after a switch says "read the whole talk first" beside its
  model: true of both kinds of switch.
- One turn at a time; a message sent while a reply is coming is refused
  (409, "Wait for its reply, or stop it"). Stop ends the turn.
- The cap: 5 minutes per reply; a reply past it is stopped and says so.
- The "Talking with <model>" chip (the page head) switches the model for the
  next reply; a divider line records the switch in the thread: "You switched
  to Fable 5.2 · 14:41". Models are said whole everywhere (the divider,
  the chip, the Talk row, the items): Claude Code's alias as the newest of
  its family any reply, item or session on the board has named (talk.mjs
  `fullName`), and the divider takes the name of the reply after it. The lead's assistant and model are kept for the next talk, in
  talk.json beside the items (not the registry: a switch would write a
  backup of projects.json each time); Claude Code, Opus by default. The models offered on Claude Code are its
  aliases: Opus, Fable, Sonnet, Haiku; on another assistant, its own list.
- Colours per model family, as in the picture: Opus #0A84FF, Fable #9D8CFF,
  Sonnet #40C8E0 (dark; deeper in light), Haiku and others grey.

## 3. What comes out **[mine]**

- `ravenry talk note decided|work|open "TEXT" [--project NAME] [--title T]`
  (and `note move ITEM --project NAME`, below; `ravenry talk help` lists them),
  from the lead's turn only: POST /api/talk/note, taken only with the
  turn's token (RAVENRY_TALK_TOKEN, given to that turn's process alone) and,
  when ravenryd can judge the caller, only from the turn's mark
  (`talk-<turn>`). Refused from everywhere else (403), and between turns.
- Each item is tied to the reply that produced it: "from Opus 5.5 at 14:33".
- **Decided**: the talk's record. It does not go into the person's decisions
  ledger by itself (the ledger holds the person's own words). "Save as a
  decision" records it there with `ravenry decide` semantics (the words
  verbatim, the project when the item names one), marked as saved from Talk;
  the item then says "Saved as a decision".
- **Work**: a piece of work in the existing works store with no done-when
  yet: a plan written into the project's brief (its title, its goal the
  lead's words, one Do step, no Done when lines), promoted with `how:
  'talk'`, its header saying "From a talk: not started yet." (planfmt.mjs
  `TALK_LINE`). It is not started: nothing runs, it is never the project's
  running plan and never takes the project's session (works.mjs build,
  planfmt.mjs activePlan), until a session runs it: that line goes, or a step
  of it is ticked or waits at a gate (planfmt.mjs `fromTalk`). Its
  done-when checks are frozen the first time its plan has some (gates.mjs
  `thawChecks`). `--project` is required; a project whose brief file is missing
  gets one started first (create.ensureBrief), and the command says so in
  one line for the lead to pass on. Not started, it is never Working (2026-12-07: "Is it normal an Idea
  appears as Working?"): its state is `unstarted` (works.mjs), so the Desk's Working section and counts,
  a project's page and Who is on what leave it out on the Mac and the phone; it waits on Ideas' From
  Talk with Make it work (docs/NAVIGATION.md step 4). Opened in the Desk's panel (from Became work,
  say) it says how it was made and when ("made in a talk 14 h ago", never "started"), its Now line
  "Not started: made in a talk, with no done-when yet", and Start it in place of Accept and Check now
  (POST /api/works/start `{ id }`: through its Talk item when it has one, else as Start it starts it).
- **Start it** (the coordinator's review, 2026-11-29; POST /api/talk/item
  `start`, so the phone has it too): a Work item starts as New work starts
  a plan (index.mjs talkStartWork: planrun `writeTalkStart` takes the "not
  started yet" line off and logs "Started from Talk"), in its own worktree:
  the person's decision d6vgxac4, built in CHECKER.md step 6 (a new session
  in a worktree beside the repository, on a branch named after the work;
  its item keeps `started.worktree`). A project that cannot have one (no
  git, on another machine) keeps the way before: deliverPlan types its
  start words into the project's session at rest, or opens a new session
  when another running piece of work holds that one. The session joins the
  same piece of work. Once started, the card shows its worker's model and
  "building" while it works, and it is in Who is on what.
- **Open**: a question left open. "Keep talking about it" puts the item's
  words into the message box.
- The person can **edit** any item's words, **strike** it (it stays, crossed
  out, in the talk and in its past outcomes; Bring it back undoes it), and
  **save** a Decided one. An edited Work item renames nothing in the brief: its words are the
  talk's record.
- **Strike on a piece of work nobody started** (2026-12-06: a note made in the
  wrong project had to be cleaned up by hand) takes it out of its project too:
  its plan leaves the brief whole (planrun `writeTakeTalk`, a backup first) and
  its record leaves works.json (works `remove`); the item keeps the plan's lines
  (`taken`, not in the view) and its work says `removed`. **Bring it back** puts
  the same plan back first under the brief's Plan, still not started, its Log
  saying "Brought back in Talk", the same piece of work id. When the plan had
  already left the brief, Bring it back is refused in words and the item stays
  struck. A started piece of work (its "not started yet" line gone, or a
  session joined) is never taken out: Strike strikes the item only.
- **Move** (the lead's): `ravenry talk note move ITEM --project NAME` (POST
  /api/talk/note `{ kind: "move", item, project }`, the same token and mark as
  a note) sends a Work item nobody started and nobody struck to the project
  named: its plan taken out of the first brief and put in the other one (its
  brief started when it has none, the command saying so for the lead to pass
  on), its Log saying "Moved here from <project> in Talk", a new piece of work
  id in the works store, the old record gone. ITEM is the item's id (the note
  prints it, `ravenry talk desk` lists the ones that move), its piece of
  work's id, or its title. Refused in words: a started one, a struck one, the
  project it is in already, an item that is not there (naming those that
  move). When the other project cannot take it, it goes back where it was.
- **Make the project [person, 2026-12-08]** (the lead had answered "I couldn't
  record it. Ravenry only accepts work in an existing project and I can't
  create projects from here"; the person's pick C, "both, the same name and
  button under the reply and on the note"): `ravenry talk note work
  --new-project NAME [--title T] "TEXT"` writes a piece of work for a project
  that does not exist yet whole and makes nothing: a Work item with
  `newProject: { name, title }` and no piece of work yet, which `ravenry talk
  desk` lists as waiting. Under the lead's reply, a strip: the project's name
  (the lead's, the person's to change), **Make the project**, and the folder it
  makes (`<projects root>/<folder>`, "new folder, with its brief"); the same on
  its note in Came out of this, in a card of its own, "Became work · needs a
  new project", ringed in the work's blue, with "The work is recorded in it,
  not started." One name: typed in one place, it reads the same in the other,
  its folder line following (the Mac and the phone keep it until the tap).
  The tap (POST /api/talk/make-project `{ id, name }`, person-only: the lead's
  own is refused through its `talk-<turn>` mark) makes the folder right under
  the projects root New project uses, with its brief, as New project makes them
  (create.createProject with `open: false`: no session is opened), then records
  the piece of work in it as any Work note is (talkCreateWork, its brief through
  ensureBrief), not started. Refused in words: a name whose folder is there
  already with files in it (an empty one is used, as New project uses it), a name that is a project already (its answer, `code: 'project'`,
  offers Record it in <project>: POST `{ id, project }` records the work in the
  project there is), a folder that would not be right under the projects root,
  a struck item, a second tap. After it, the strip says "<project> made in
  <folder>. The work is recorded in it." with Start it and "Not started yet ·
  no done-when yet"; the note joins Became work ("Project made just now in
  <folder>, with its brief. The work is recorded in it.", Start it), that card
  ringed in green while nobody started it; the subtitle says "Made a piece of
  work" (work waiting for its project is not made yet); the Mac's sidebar lists
  the project first under Idle, tagged "new" (made in the last day and nothing
  run in it yet; in sight while Idle is folded). Ideas' From Talk leaves a
  waiting one out (it waits on its Make the project); after End talk its strip
  stays on its line among the past talks' outcomes. The project is listed
  under the name typed, as New work and New project list theirs, and the made
  line names it so ("Episode tutor made in ...", 2026-12-13: the folder's name
  read as the folder), its brief titled with it too.
  **One new project, one group [2026-12-13]** (two pieces of work written for
  one new project drew two strips under the reply and two notes; Make the
  project on one left the other with its Make the project, the folder then
  taken): each piece of work for a new project carries `newProject.group`, the
  first one's id, shared by each later one in the talk with the same name
  while that one waits. One strip under the reply its first one came from, one
  note in Came out of this ("N pieces of work, one project", each title on its
  own line, "The N pieces of work are recorded in it, not started."), one name
  for the group. Make the project makes one folder and one brief and records
  every piece of work of the group (the route answers with `items`); Record it
  in <project> ("Record them in" for several) records the whole group; Strike
  and Bring it back on the note act on its waiting pieces of work together, and
  that note has no Edit. After it, one made line for the group ("The N pieces
  of work are recorded in it.") with Start it for each. A talk.json from
  before groups is grouped on load by the same name (the talk record only); a
  piece of work left waiting beside its group's made project (`joins`) shows in
  the made strip and in Became work with Record it in <project>, which records
  it there, nothing made again. New work's
  New project... (2026-12-12, its picture A) makes its project the same way
  (server/index.mjs makeQuietProject) and draws the same strip
  (apps/macos ProjectStrip.swift), with Change for the folder and no Make the
  project: Draft the plan makes it.
- **The lead's rules** (talk.mjs `systemPrompt`, 2026-12-06: the lead
  remembered a refusal fixed since, read a bare "ok" as its own fallback and
  noted the work in another project): a piece of work goes in the project
  the person named, never another as a fallback, a missing brief being
  Ravenry's to start; a command refused earlier in the talk is run again
  before telling the person it cannot be done; a note in the wrong project
  is moved; a bare "ok" to a choice it offered picks nothing, it asks which.
  A piece of work for a project that does not exist yet is written with
  `--new-project` (2026-12-08): it never makes the project or its folder, says
  the piece of work is written and needs a project of its own that is the
  person's to make, with the name it suggests, and leaves no open note for it.
  `ravenry talk help` prints the lead's commands, these among them.

## 4. The thread is kept until the person deletes it

(Changed 2027-01-02: it was dropped at End talk.)

- Each talk is a file, `<RAVENRY_HOME>/talk/threads/<id>.json` (mode 0600);
  `talk.json` beside it names the open one and holds the items. The open talk
  an older Ravenry kept in `talk.json` moves there at the first start, with
  the old file left as `talk.v1.json`.
- **End talk** (the page head) closes it. It stays among the conversations,
  where deleting is its own action: the hub's copy, its pictures, its items
  and, on Claude Code, the lead's own transcript file
  (`~/.claude/projects/<its folder>/<session>.jsonl`). Codex, OpenCode and Antigravity keep their own session records where they
  always do; the hub does not reach into them.
- The items stay. With no talk open, the Talk page's empty state lists the
  past talks' outcomes, newest first, each talk by its day and time.
- One talk open at a time here; any number of conversations beside it.

## 5. Who is on what **[mine]**

- The lead's model ("Talking with you"), then each piece of work moving now
  with the model its live session runs, then the checker when it is on and
  running ("Checker on ..."). Each row's model in its family's colour.

## 6. What is left out **[mine]**

- Plan usage is not in Talk: it is the Desk's (the plan usage picture A,
  picked 2026-12-01; docs/FEATURES.md DESK-032). A chip in the Mac Desk's
  header beside Workers on shows the tightest window across assistants
  ("62% Claude Code, week"); a press opens each assistant's windows with
  their resets and when each was read. On the phone, a line under the
  Desk's chips opens the same as a sheet. Real numbers only
  (hub/server/planusage.mjs): Claude Code's rate_limit_event from its
  workers, and, with no worker, its stream-json control request get_usage,
  which the hub asks every 10 minutes while a client is open and soon after
  a worker's turn, from a short-lived `claude -p --input-format
  stream-json` that sends only initialize and get_usage (the person's own
  claude and login, never --bare, no key given, only local settings in an
  empty folder, no session kept). Tried live on 2.1.333 (2026-12-01): no
  model turn, cost 0, about 3 s, its answer kept as
  hub/tools/fixtures/usage/claude-get-usage-2.1.333.json. Codex's from its
  workers' account/rateLimits and its newest rollout's
  token_count.rate_limits. OpenCode and Antigravity CLI give no number and
  their rows say so; with only them in use nothing is drawn. Never a
  statusline command.
- The phone: built on the API below (2026-11-29, the person's phone picture
  C): docs/PHONE.md "Talk on the phone". Pictures stay the Mac's for now: the
  hub takes a picture by its path on the Mac.

## 7. The API

- GET `/api/state` carries `talk` (as GET `/api/talk`):
  `{ open, lead: { assistant, model, modelName, color }, models: [...],
  assistants: [...], talk: { id, startedAt, messages: [...], turn }, items:
  [...], past: [{ talk, startedAt, endedAt, items }], who: [...] }`.
- POST `/api/talk/say` `{ text, pictures? }` (person): opens a talk when none
  is, adds the message, starts the turn. The words go whole, up to 256 KB
  (talk.mjs `MAX_SAY`; 8000 bytes until 2026-12-04, when a pasted brief was
  refused and the Mac said nothing); past it, 413 with why in words, which
  the Mac says under its box, the words kept there. The Mac's box grows to 8
  lines, then scrolls its words inside it (DeskWrapField `maxLines`).
- POST `/api/talk/model` `{ assistant?, model }` (person): the next reply's.
- POST `/api/talk/stop` (person): stops the reply coming.
- POST `/api/talk/end` (person): ends the talk.
- POST `/api/talk/item` `{ id, action: edit|strike|keep|save|start|park|unpark|work, text?, project? }`
  (person). Strike and keep on a piece of work nobody started take it out of
  its project and put it back (section 3).
- POST `/api/talk/note` `{ kind, text, project?, title?, newProject? }`, or
  `{ kind: "move", item, project }` (the lead's turn only).
- POST `/api/talk/make-project` `{ id, name }` or `{ id, project }` (person):
  Make the project, or the work recorded in the project there is. The view
  carries `projectsRoot` (as people say it, "~/Projects") and each item's
  `newProject: { name, title, made, into }`.
- GET `/api/talk/desk`: the Desk as text, for the lead, with the Work items
  that move and their ids.

## 8. Files

- `hub/server/talk.mjs` (new): the store, the turn, the views, the notes.
- `hub/server/talkrunners.mjs` (new): each assistant's lead command, on the
  checker's runner layer.
- `hub/server/index.mjs`: the routes, `talk` in the state;
  `hub/server/person.mjs` and `hub/docs/PERSON.md`: the rows.
- `daemon/cmd/ravenryd/talk.go` (new): `ravenry talk note|desk`.
- `apps/macos/Sources/RavenryMac/DeskTalk.swift` (new, from the picture's
  TalkPageA): the page, reading state.talk as sent; `Desk.swift`: the Talk
  row, the page in place of the main column (showTalk, buildTalk);
  `shared/strings/en.json`: the talk.* words.
- Tests: `hub/tools/talk-test.mjs` with `hub/tools/fake-talk-lead.mjs` (no
  model ever runs); the Mac's `--screen desk` Talk checks
  (`SelfTestDeskTalk.swift`, the lead scripted by
  `apps/macos/scripts/talk-fixture.mjs`).

## What was built and measured (2026-11-29)

- Everything above, on the Mac and the hub. One real turn on Claude Code,
  Sonnet: the reply came back in 7 s as "Sonnet 5.5", the lead's own
  `ravenry talk note open` was taken through the allowed Bash list and the
  sandbox, and End talk removed its transcript file (Claude Code leaves an
  empty `memory` folder beside it).
- The message box says "Work keeps running while you talk." The picture's
  "its calls wait until you pause" is left out: nothing holds calls back
  while the person talks, and the words would promise it.
- Codex, OpenCode and Antigravity CLI as the lead: built from their own
  --help and the checker's measurements; one short turn of each run live on
  2027-01-02 under the closed places above. Antigravity CLI's stream names
  each line by its `event` (`step_update` with `text_delta`, `result` with
  `response`): its replies were not read before that.
