# Changelog

## Unreleased

- Conversations: say what is on your mind, a question, half an idea or
  something to do, in a project, a new one or none. The agent reads the
  project and answers, and changes nothing. When there is something to do its
  plan shows in the conversation; Start turns that same conversation into the
  work, with its steps and its words in it. Several run at once, each with
  its own agent and model, and they are kept until you delete them. For now
  through the hub's routes (docs/TALKS.md); the screens come next.
- A talk you end is kept with your conversations. It was deleted.
- A new project's folder is made when you press Start, not when its plan is
  drafted (conversations; New work is as it was).
- What kind of project it is stays a label in Ravenry. It is no longer
  written in the project for its agents to read.
- Antigravity CLI, in Talk and in conversations, always runs its turn itself.
  It could hand it to a shared server already running on the Mac, outside
  the limits Ravenry puts on it.
- A Codex conversation has its chat, as a Claude Code one does: your
  messages and pictures, its replies, and its steps in one quiet line. A
  past conversation of either can be read before it is continued.
- Your past conversations with Claude Code and Codex are listed across every
  project, newest first, each with its title, branch, last message and
  whether it can be continued, is open already, or its folder is gone.
- A conversation that ran in a git worktree continues in that worktree, and
  belongs to the project it is a copy of, wherever the folder is. Continue
  answered that there was no such one in the project when the worktree was
  outside its folder.
- Continue opens a conversation in the folder it started in, not the one its
  last command went to, and says so when that folder is gone. One still open
  in a terminal Ravenry has no hooks in is never started a second time.
- The first launch can offer the projects found in that history: how many
  recent conversations, when last used, with which assistants, how many
  copies.
- A worker whose terminal you opened stays in Working while that terminal is
  quiet, with Back to cards on its row. Since 0.1.170 the row went under Idle.
- Working shows only what works. A plan with steps left whose session rests
  is under Idle, with its step and since when; the phone's Desk has Idle too,
  folded. When its session waits on you, it is in Your calls and not in Idle.
- Working lists the sessions at work now first, then the last active. It
  went by when a plan was started, and a plan with no start date sank below
  ones idle for days.
- A project is never Idle while a plan of it waits on you. A plan made in a
  talk and run without Start it kept its "not started yet" line, so its gate
  showed on the Desk's work and nowhere else. A ticked step or an open gate
  now means started, everywhere; a second plan at its gate counts too. The
  answer goes to that plan's own session, or to a new one, never to another
  session of the project.
- New work starts in the project its menu shows. With two projects of the
  same name, the Mac's menu dropped one of the two rows and every row after
  it stood for the project before, so a plan could be drafted and started in
  another project. Each row now carries its own project, and two of the same
  name show their id in parentheses. The new idea's project menu, New
  session's Model menu and a page form's choices are made the same way.
- A session started for a project is that project's, even when another
  project shares its folder: New project, New session, Revive, New work, a
  hand-off's fresh session, one continued or reopened, and all of them after
  the board starts again. It showed under the first project of the folder,
  so the project just made sat in Idle with no session. A session nobody
  started for a project still goes by its folder.
- New project on a folder that is already a project of that name (case and
  spaces ignored) uses that project instead of making a second one: its
  session starts there with what the form says, no second brief is written,
  and the form and the answer say so. A hidden one comes back on the board.
  Another name in a shared folder is still a project of its own.
- A pick's pictures and videos opened large show which one the agent
  recommends, as its card does: the letter on blue side by side, in the
  close-up's name and in the strip, and "Recommended: ..." with why,
  whichever one is shown, on the Mac, in the phone app and on the board. The
  board's card on a project's page says it too, for a question as well. A
  long reason is cut at a line's end, never over the picture or the buttons.
- A session left idle for days beside busy ones keeps its chat when the
  board starts again. The terminal daemon keeps its panes' newest 2,048
  reports together, so a quiet session's were pushed out; one started by a
  hand-off then had no session on its row and its chat said "No chat for
  that session", and one moved on by /clear showed the chat before it,
  until something was typed into it. The board now takes the session from
  what the daemon knows of its pane, and the daemon keeps each open pane's
  newest report.
- The Mac app no longer grows the longer it runs. Each event of the
  terminal daemon (a pane printing, a bell) left its read copy in memory
  for the app's life: a window up two days held 90,000 of them, 1.9 GB.
  Each is now let go once read. The session panel's context bar no longer
  leaves a watcher behind each time it is drawn, the window's own logs
  keep their newest 2,000 lines, and the Desk's lists start fresh now and
  then instead of keeping what AppKit notes for every row they ever
  showed.
- A note added to a failed check sent back to its worker no longer reads
  "typed once its prompt is free" on the phone for a moment while it is
  being typed, and a new round no longer reads "not typed into its worker
  yet" with no reason: the Desk says typed, or kept and why, once the
  first try ends, and the person's call stays on until then. Once no
  check fails, its rounds are gone from the Desk in the same moment,
  not one refresh later.
- A session whose turn ended no longer shows as working because of
  background shells nothing waits on. A shell or a monitor counts at a
  Stop only while the session itself started it or a subagent still
  running did; one a finished subagent left behind (an endless wait loop,
  say), or one named nowhere, does not. Before, such shells kept a row,
  its phone row and its chat's live bubble on working after every turn's
  end until Claude Code's idle notice, and held its hand-off queued.
- An idea's mockup rounds draw their pictures in the installed app too:
  Quick Look draws each page at 800x500, in a frame of exactly that size,
  with no script, no network and only the page's own data: pictures.
  Before, every round there failed asking for Playwright. `ravenry doctor`
  says whether Quick Look is there, and no longer asks for Playwright.
- The phone's strip under a pick shows an .html variant as its picture,
  as the board and the Mac app do; it was an empty place.
- A phone that pairs again no longer piles up on the Mac's phones list:
  the app sends its install id (and the token it still holds), a phone
  browser its `mc_install` cookie, and the new pairing takes over that
  device's own row (its name and alerts kept) while the old token stops
  working. Two devices of the same name stay two rows. The iOS app on an
  iPad says "iPad app" there, not "iPhone app".
- A pick's .html variants show as pictures again in the installed app
  (the Mac app's card and picker, the board's tiles and Compare): they
  are drawn by the Mac's Quick Look, not by Playwright, which the app does
  not ship, so every page variant came back empty (a dark well). Still no
  script, no network, and only the page's own data: pictures.
- The gallery shows only what the session showed you: an image path it
  wrote in its text to you, or an image you attached to your message (from
  the project's folder or the session's scratchpad). Its own Read of an
  image no longer counts: those were pictures it looked at for itself,
  such as contact sheets of a recording and check renders.
- `GET /api/project/last?projectId=` names a project's last conversation by
  its last turn (never a file's time): the sessions the board gives the
  project, ended ones too, else its folder's Claude Code transcripts and
  Codex rollouts, without the ones another project sharing the folder
  owns; with its title, your last message and the answer, where it is
  still open, and the command that continues it. `/api/sessions/resume`
  and `/api/sessions/move` take a conversation found that way.
- The sidebar's pages are page files (docs/PAGES.md): Objectives, Plans,
  Ideas, Rules and Ship ship as defaults, and you or your agent can copy
  one (Customize) or write a new one in `~/.ravenry/pages/`. A project can
  bring its own in `.ravenry/pages/`; its buttons stay off until you trust
  it. The board reads them live, serves them to the app and the phone, and
  writes their items field by field, never over a change made meanwhile.
- The board's tabs come from the page files: their labels and numbers, and
  the pages you or an agent added, as read-only lists.
- Ideas are one markdown file per idea in `~/.ravenry/pages/ideas/`. The
  first start moves `ideas.json` there once, with its threads, mockup
  rounds and pictures, after a backup; `ideas.json` stays as it was.
- `ravenry page check FILE` and `ravenry page docs [TOPIC]`.
- The Ship page's line for each repository ("3 commits to push", "Pushed
  and clean") is the git provider's `status_text`.
- In Ravenry mode (the desktop app's hub), a session in cmux is tied to its
  cmux tab and its screen read, read only, with Open in cmux; when cmux
  lets only programs it started read its tabs, the session says so in one
  line and shows its conversation from the transcript.
- `POST /api/sessions/resume` continues a session from another terminal in
  a Ravenry pane once its process there has ended, never two at once.
- While macOS asks whether the board may read a protected folder
  (~/Documents and the like) it answers every request with 503 and the
  folder, instead of waiting with no answer, and starts once it may.
- From the Wi-Fi, the board's port opens to phone browsers only while
  phone access is on; off, they get 403.
- A session start says in the log how long each part took; on macOS the
  hub runs the real git rather than /usr/bin/git's stand-in, which asked
  xcrun at every call (1.8 s on a session's start).
- The hub reads the processes at start and again when a pane it has not
  seen appears, so a pane's session is tied to it in seconds.
- A session in a Ravenry pane says when another process holds the same
  session in cmux, iTerm2 or Rex (`alsoOpen`), and `/api/open` can bring
  that tab, or the cmux app, forward.

## 0.4.0

- Rex is the third terminal the board drives, beside cmux and iTerm2. A
  Claude Code session in a Rex tab shows with its tab's title as its
  topic, its screen read by the state rules and on the Live screen, and
  the board types into it: messages (one with line breaks arrives as one
  message), a menu's option chosen with the arrows and Enter, "Open in
  Rex", Hand off now (the fresh session opens in a new tab of the old
  tab's Rex session), Close idle sessions, and Reopen in a new Rex tab.
  The board asks Rex only while a session runs there, never starts a Rex
  server, and finds Rex's `rex` command where Rex Beta keeps it (it is
  not on the PATH).
- Without Rex's command, with its server not running or speaking an API
  revision the board was not built for (it knows 11), Rex sessions are
  watch only and say why. "Open in Rex" needs Remote Control on in Rex's
  Settings; with it off the board says so.
- A board started in a Rex tab runs in Rex mode, as one started in iTerm2
  runs in iTerm2 mode: no cmux, New project opens a new Rex session named
  after the project, Revive a new tab in the project's Rex session, and
  the page says Rex where it said cmux. `ravenry` in a Rex tab does the
  same, with the page in the default browser.
- `ravenry doctor` reports Rex when it is installed: where its command
  is, whether its server answers and its API revision, with the Remote
  Control note. `This terminal: Rex` when run inside Rex.
- Codex sessions in Rex are watch only, as in iTerm2: outside cmux Codex
  runs its hooks in a shared daemon, so they cannot say which Rex tab a
  session is in (docs/ASSISTANTS.md).

## 0.3.2

- On a phone the gallery's thumbnails stay small whatever the number of
  pictures: each is a sixth of the strip, centred. Before, they split the
  strip's width between them, so with one picture its thumbnail was a
  full-width square that took more room than the picture above it.

## 0.3.1

- A new session for a project (Revive from its brief, New session, a
  plan's start) starts the project's own assistant, else Settings' "Start
  new sessions with", else Claude Code, and its "New sessions:" switch
  shows the same; before, a project with no assistant of its own took the
  assistant of its newest session, so a throwaway Codex check run in its
  folder made Revive start Codex. A hand-off's fresh session still
  continues on the assistant of the session it hands off from.
- After Start session with the New session switch on, the sheet moves to
  the new session as soon as it shows on the board (its Live screen, the
  message box back to Send for it), on a desktop and a phone. Until then
  the message box's card reads "Starting a new session..."; after 30 s it
  says the session has not shown and the sheet stays where it was. Picking
  another session in the meantime keeps that pick. Revive from the brief
  and a plan that opens a new session follow the same rule. The board
  reads a tab it just opened every 2 s for a minute, until Claude shows in
  it, instead of every 10 s as for a plain shell, so the move does not wait
  on the tab's title. Before, the sheet stayed on the session that was
  selected, so the new one had to be found by hand.
- On a phone the Live screen has no Copy button: a tap on highlighted code,
  a code block or an inline chip, copies it and rings it green with a
  check, and a code block takes the whole width the pill used to take. A
  desktop keeps the Copy icon inside a code block.

## 0.3.0

- Code on the Live screen: a fenced block is now one code block, however
  the terminal or the screen width wraps it, with one Copy at its end that
  copies the block's own text (a command with `&&`, quotes or a `<code>`
  placeholder exactly; a block of several lines with its indentation and
  blank lines). A `! ` command alone on its line is a code block too.
  Inline code in a sentence is a chip at the text's line height with no
  button in the line: on a desktop a Copy floats over it on hover, on a
  phone a tap copies it. Before, a fenced line was drawn as an inline chip,
  so a long command wrapped into pieces that looked like separate chips,
  and every `! ` span, even mid-sentence, carried a 32 px Copy pill on a
  phone that pushed its line apart.
- The hand-off no longer asks at every stop. After a session defers, the
  hook waits for a new prompt from the user, Hand off now, the ceiling, or
  10 minutes before it asks again; task notifications and its own reason
  fed back do not count. The board says when it asks next. Waiting on the
  user's answer is now a clean point: the hand-off carries the open
  question in its open items.
- The board can start Codex as well as Claude Code. A registry setting,
  `startWith` (`claude` or `codex`, Claude Code by default), picks the
  assistant New project starts, and a project created with its own
  `assistant` keeps it. Revive, New session and a plan's start continue a
  project with its own assistant, else the one of its newest session. When
  the chosen assistant is not installed the board starts the other one and
  says so. Settings opens on an Assistant section, "Start new sessions
  with" Claude or Codex; New project has an Assistant row under Folder,
  set from Settings; in a Codex project the New session switch says it
  opens Codex. `GET` and `POST /api/settings/assistant` read and write the
  setting.
- Plans, the Ideas thread, Get 3 directions and idea mockups follow the same
  setting: with Codex they run `codex exec` (read-only, no tools, no hooks),
  so a Codex-only Mac keeps them. They log tokens only, since Codex reports
  no cost.
- When the model in Codex's `config.toml` is one the account refuses, the
  board's calls run again on `codexModel` (a registry setting) or Codex's own
  default, and the sessions it starts get `-m` with that model. Codex's
  config is never edited.
- Rule suggestions read Codex's sessions too (its rollouts, the user's own
  prompts only), with the same clustering and thresholds. A suggestion says
  whose sessions it came from, and accepting it writes to CLAUDE.md for
  Claude Code's, AGENTS.md (`~/.codex/AGENTS.md`, or the project's) for
  Codex's, both when both, with the same backups and guards. The
  detector's calls run on `codex exec` when new sessions start with Codex.
- In Ideas, a reply Codex wrote is stored and shown as Codex's. Busy,
  restart and error lines in Ideas and Plans, and the page's lines about a
  project's sessions, name the assistant actually running (for example
  "Codex is still answering the last one.").
- `POST /api/project/assistant` sets a project's assistant after it was
  created (or clears it); the next New session, Revive and plan start use
  it.
- The project sheet's meta line ends on "New sessions:" and a Claude /
  Codex switch: the assistant this project's new sessions start with (New
  session, Revive, a plan's start), saved at once. Running sessions keep
  theirs. Its words sit on the meta line's baseline and the line keeps its
  height; on a phone the label and the switch move to a row together.
- Nothing changes for Claude Code: the same commands, the same `claude -p`
  calls (docs/ASSISTANTS.md).
- A session in a cmux workspace no project lists is on the board: in Needs
  you by its folder name when it waits on you (Codex's "Trust this folder?"
  included), else in a "Not in a project" group under Idle. Its sheet
  answers like any other and offers Add to a project and New project from
  this folder.
- Every session carries a small "Claude" or "Codex" tag: the Sessions card,
  the Live screen header, the Sessions page and folder rows. The top bar
  reads Sessions, and the Sessions page lists Codex sessions with their
  memory (Close idle still ends Claude Code sessions only).
- Your rules shows each scope's CLAUDE.md beside its AGENTS.md.
- A Codex menu's text showed twice on the Live screen; it shows once. The
  Live screen's tooltip names the session's assistant.
- The Live screen shows a run of the same background notice once, with a
  count: 16 rows of `Agent "X" is waiting on its own background work` are
  one row ending in "×16". Another agent's notice, another text such as
  "finished", or any other line in between starts a new row.

## 0.2.0

- The board follows OpenAI Codex sessions too, beside Claude Code's: their
  state (Needs you, Working, Idle), the Live screen, the context bar (with the
  model's own window), alerts, replies from the board, Codex's approval and
  folder-trust menus, and the hand-off at half context. `ravenry setup` adds
  the board's hooks to `~/.codex/hooks.json`, with the trust entries Codex
  needs in `~/.codex/config.toml`, only when Codex is installed; every other
  entry stays, and `ravenry uninstall` takes out only Ravenry's.
- Not shown for a Codex session: the pictures it showed, background tasks,
  its memory on the Sessions page (Close idle is Claude Code only), recaps,
  and its AGENTS.md in the Rules view. Codex started outside cmux runs in a
  shared daemon whose hooks cannot say which tab a session is in, so there
  the board finds the tab from the screen and the folder (cmux) or shows the
  session watch only.
- Nothing changes for Claude Code: its sessions read exactly as before
  (docs/ASSISTANTS.md).
- In Ideas, a seed typed while Add idea was still on its way is no longer
  wiped when its answer arrives, nor sent into the new idea's pitch box.
- A New session switch in the project's message box: on, Start session opens a new tab in the project's folder running Claude with your words and files as its first message (empty, it reads the brief like Revive).

## 0.1.2

- Replying from the board works again while Claude Code shows its dim
  suggested reply in the prompt. A plain read of the screen cannot tell that
  suggestion from typed text, so the board refused to send ("There is
  half-typed text in its prompt") and showed the session as half typed. The
  board now reads the prompt's styles in cmux, and elsewhere types one
  character to look before it sends or closes (taken back at once), so a
  suggestion is typed over and a real half-typed reply is still refused and
  left as it was.
- The gallery's picture zooms: pinch, the wheel or a trackpad pinch, or a
  double tap or click, and a drag pans while zoomed. Fit or the first Esc goes
  back to the whole picture, and each picture opens whole.
- The README shows the Ravenry logo at the top.

## 0.1.1

- The hand-off no longer waits forever on watches Claude Code keeps for itself: a
  monitor counts as running work only when a Monitor call started it. Pages
  published with the Artifact tool each keep such a watch, and six of them held
  a session past its hand-off line for hours.

## 0.1.0

The first package.

- `npm i -g ravenry-app`, then `ravenry`: starts the board on :4600 and opens it
  (in a cmux browser pane, an iTerm2 tab, or the default browser).
- `ravenry setup`: checks macOS, Node, Claude Code and the terminal, shows the
  two hooks it adds to `~/.claude/settings.json`, and asks first (backup
  before writing). `ravenry doctor` and `ravenry uninstall` (`--purge`).
- Supported terminals: cmux and iTerm2. Sessions in any other terminal are
  watch only, with a one-line suggestion to install iTerm2.
- A new board starts empty: projects appear from their running sessions.
- Rule suggestions (a daily `claude -p` on your own login) are off until
  setup asks.
- Playwright is optional, only for idea mockup pictures.
- Licensed under Apache 2.0 (LICENSE, NOTICE). The name "Ravenry" and its
  logo are trademarks (TRADEMARK.md).
