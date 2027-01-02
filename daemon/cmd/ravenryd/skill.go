package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// `ravenry skill` prints the guide an agent reads before it drives
// Ravenry's terminals. The prose below is written once; the command
// reference at its end is generated from the command table
// (commands.go), so it always describes this binary's own commands and
// flags.

const skillIntro = `# Ravenry

Drive the terminals of Ravenry (its panes) from the command line: start
programs, read their screens, type into them, wait for what you expect,
and stop to ask the person you work for when you need them.

This guide is printed by the installed binary (` + "`ravenry skill`" + `), so it
describes the version you are running: VERSION.

## Where you are

Ravenry sets these in every pane it runs:

- ` + "`RAVENRY_PANE`" + `: your own pane's id ("p" and 7 characters).
- ` + "`RAVENRY_SOCKET`" + `: the daemon that runs your pane. Every command uses it,
  so you reach the right machine and version without looking.

If they are not set, you are not in a Ravenry pane: commands then use the
newest daemon on this machine (and start one if none runs).

**Your commands reach only this Mac's panes.** The person's app also shows
the sessions of their other machines (Machines, under What Ravenry does).
To work on one, go over ssh by the full path (` + "`ravenry`" + ` is not on an ssh
command's PATH): ` + "`~/.ravenry/bin/ravenry`" + ` where the Machines page installed
it, ` + "`\"$HOME/Library/Application Support/Ravenry/bin/ravenry\"`" + ` on a Mac that
has the app itself.

    ssh studio '~/.ravenry/bin/ravenry ls'

Every ssh call is a new client there, so a pane you started in one call
is not yours in the next: ` + "`send`" + `, ` + "`settle`" + `, ` + "`close`" + ` and ` + "`restart`" + ` on it
ask the person (exit 125 with ` + "`--no-wait`" + `). Give the pane its whole job
as its command, then read it (` + "`ls`" + `, ` + "`capture`" + `, ` + "`read`" + ` and ` + "`wait`" + ` work on
any pane there):

    id=$(ssh studio "~/.ravenry/bin/ravenry new --hidden --ttl 30m --cwd ~/app -- sh -c 'npm test'")
    ssh studio "~/.ravenry/bin/ravenry wait $id --exit --timeout 10m --json"   # exit.code

Ask the person from here, with this Mac's ` + "`ravenry ask`" + `.

## Words

| The person says | Ravenry |
| --- | --- |
| terminal, tab, pane, shell | a pane: ` + "`ravenry new`" + ` |
| what is on screen | ` + "`ravenry capture PANE`" + ` |
| type, press, paste | ` + "`ravenry send PANE --paste TEXT --key Enter`" + ` |
| wait until it is done | ` + "`ravenry wait PANE --prompt`" + `, ` + "`--text`" + `, ` + "`--quiet`" + `, ` + "`--exit`" + ` |
| when that finishes, when X happens | ` + "`ravenry events --once --kind pane.exited --pane NAME`" + ` |
| ask me, check with me | ` + "`ravenry ask --wait \"...\" --option Done`" + ` |
| I'll run it myself / needs my OK | ` + "`ravenry approve 'COMMAND'`" + ` |
| a password, a token, a one-time code | ` + "`ravenry secret \"...\" -- PROGRAM ARGS`" + ` |
| a page in Ravenry's sidebar (playtest notes, a reading list) | write ` + "`~/.ravenry/pages/<id>.page.yaml`" + ` and its items, then ` + "`ravenry page check FILE`" + `; ` + "`ravenry page docs`" + ` has the format |

## Rules that save you

- **Never type into your own pane.** ` + "`send`" + ` and ` + "`settle`" + ` to ` + "`$RAVENRY_PANE`" + `
  type into the program running you. Start a pane for the work instead:
  ` + "`id=$(ravenry new --cwd \"$PWD\")`" + `.
- **Wait for a condition, never sleep.** ` + "`ravenry send`" + ` prints a mark; pass it
  to ` + "`wait --since`" + ` and the wait sees exactly what your input caused:

      mark=$(ravenry send "$id" --paste 'npm test' --key Enter)
      ravenry wait "$id" --prompt --since "$mark" --timeout 10m --json

  ` + "`--prompt`" + ` holds when the shell is back at its prompt and gives the
  command's exit status; ` + "`--quiet 800ms`" + ` holds once the screen stops
  changing, for programs that draw their own screen.
- **One call instead of press, sleep, read.** ` + "`ravenry settle PANE --key Down`" + `
  sends the key, waits for the screen to settle and prints the rows that
  changed.
- **Pick the typing mode.** ` + "`--paste`" + ` is one paste; ` + "`--typed`" + ` is key by key
  (Claude Code's ` + "`!`" + ` bash mode only works typed); ` + "`--raw`" + ` is bytes.
- **Read only what is new.** ` + "`ravenry read PANE --since MARK`" + ` reads the pane's
  log from a mark, instead of capturing the whole screen again.
- **Dim text is information.** ` + "`capture --styles`" + ` shows it: a greyed
  suggestion is not typed text.
- **A timed-out wait is not a failure of the command.** It exits 124; look
  at the pane (` + "`capture`" + `) before you send anything again.
- **Check what runs before you say a fix is live.** A server or board
  started before your change still runs the old code. ` + "`ravenry process PANE`" + `
  gives its command, executable, start, the git HEAD it started on and
  ` + "`changed`" + ` with why (HEAD moved, files edited, executable rebuilt). When it
  changed, ` + "`ravenry restart PANE --command`" + ` reruns the shell's command in the
  same pane (` + "`ravenry restart PANE`" + ` restarts a pane that runs it directly).
- **Clean up.** ` + "`ravenry close PANE`" + ` ends the pane and every process it
  started, including ones that detached. For a pane only you need, use
  ` + "`new --hidden --ttl 30m`" + ` so it goes by itself.
- **Do not stop or restart the daemon** (` + "`ravenryd serve`" + `): it holds every
  terminal of the person, and other versions may run beside it on purpose.

## Follow what happens instead of polling

` + "`ravenry events`" + ` prints one line per event as it happens: a pane started,
its command ended (` + "`pane.prompt`" + `), it exited, an agent reported, a card was
opened or answered, a session needs the person or stopped needing them, a
hand-off is ready, a daemon or the board went away or came back. It
follows every daemon on this Mac, the board, and the person's other
machines through the board, merged; each line says its machine. When you
would loop on ` + "`ls`" + `, ` + "`agents`" + ` or ` + "`capture`" + ` to see whether something happened,
follow events instead.

- **Wait for one thing, then act.** ` + "`--once`" + ` prints the first match and
  exits 0; ` + "`--timeout`" + ` exits 124 when nothing matched:

      ravenry events --once --kind pane.exited --pane build --timeout 30m && npm test

- **Filter.** ` + "`--pane`" + ` takes a pane's id or its name; ` + "`--kind`" + ` an event
  (` + "`pane.exited`" + `) or a group (` + "`pane`" + `, ` + "`checkpoint`" + `, ` + "`session`" + `); both repeat.
  ` + "`ravenry events --help`" + ` lists every event and its fields; ` + "`--json`" + ` gives
  one object a line to branch on.
- **Start it before what you wait for.** It says only what happens after
  it started (its line on standard error, ` + "`following ...`" + `, says it is
  reading). For something already over, look (` + "`ls`" + `, ` + "`checkpoint ID`" + `).
- **Cards.** Your own cards come with the person's answer (run it in your
  pane); another agent's come without; a secret's value never comes.
- **One pane's output is still ` + "`wait`" + `.** Text on a screen, or the command
  you typed ending (` + "`wait --prompt --since MARK`" + `), is ` + "`ravenry wait`" + `; events
  is for what happens across panes, agents, the board and machines.

## Checkpoints: when you need the person

` + "`ask`" + `, ` + "`approve`" + ` and ` + "`secret`" + ` show a card in the Ravenry app and an alert on
the person's phone, and wait (by default) until they answer there. The
person never needs to come back to your chat.

- **Ask and wait.** Arm it before they act, with a timeout:

      ravenry ask --wait "Put on the headset and open the game" --option Done --option "Didn't work" --timeout 20m

  It prints the button they pressed, or the words they typed: every
  card has a box for their own words, so an answer may be words you did
  not offer (` + "`--text`" + ` asks for words). Branch on that output, and
  read words as their answer.
- **Ask one short question in plain words,** that someone who has not
  followed the work can answer; each answer is a few plain words. Never
  put a branch, a command or a file name in the question: the lines after
  the first are its details, shown smaller, and they go there:

      ravenry ask --wait $'Add the new tilt to the game now?\nMerges feat/tilt into main, 3 commits.' --option "Add it" --option "Not yet"

- **Say what an answer means** when its few words are not enough, in one
  short line under it: ` + "`--about A=\"The week starts in full sun\"`" + ` (A is
  the first ` + "`--option`" + `; repeat it for the others).
- **Say which you recommend.** When you have a view, mark it, with why in
  one line: ` + "`--recommended B --because \"It never names a chord wrong\"`" + `
  (B is the second ` + "`--option`" + `; a number or the option's text works too).
  Its letter turns blue on the card and the line under the question says
  "Recommended: <option>." and why. Never write "(recommended)" into an
  option's words: say it with the flag.
- **Approve and run.** For a command you must not run yourself (a push, a
  publish, anything the person keeps for themselves):

      ravenry approve 'git push && npm publish' --why "Release 0.4.1" --warn "Publishing to npm can't be undone"

  They see the exact text, and it runs only if they approve, in a new pane
  in your folder they can watch. You get its output and its exit status,
  as if you had run it. ` + "`--warn`" + ` says what can't be undone; it shows as
  your warning, beside Ravenry's own guess. The person may edit the
  command before approving it: then the edited one runs, and you are told
  so with its final text. A declined command comes with their reason when
  they gave one. Never retry a declined command another way.
- **Secrets.** Never ask the person to paste a password, token or code into
  your chat. Ask for it here; it goes to the program, never to you, and is
  masked in the pane's output, logs and captures:

      ravenry secret "Mail service API key" -- npx wrangler secret put MAIL_API_KEY
      ravenry secret "npm one-time code" --pane "$id"     # a program already waiting in that pane
      ravenry secret "npm token" --env NPM_TOKEN -- npm publish

  With a command, it starts in a new pane and the secret is typed once it
  waits for input (or given in ` + "`--env`" + `); you get the command's output and
  status. ` + "`--pane`" + ` can never be your own pane.
- **Exit status** of ask, approve, secret and ` + "`checkpoint ID --wait`" + `:
  0 answered (for a command: the command's own status), 123 the person
  answered you in the terminal instead (Ravenry withdrew the card: read
  their message and go on from it), 124 nobody answered in time, 125 the
  person declined (or it was cancelled), 1 anything else.
- ` + "`--no-wait`" + ` prints the checkpoint id and returns: arm it, do other work,
  then ` + "`ravenry checkpoint ID --wait`" + `. If you are not waiting on it when
  the person answers, the answer comes back as a message in your session:
  ` + "`Answer to your card \"TITLE\": THEIR ANSWER`" + ` (for a secret, only that it
  is ready). Go on from it as from their reply. Withdraw one you no
  longer need with ` + "`ravenry checkpoint ID --cancel`" + `.
- **If the person answers in the chat instead, withdraw the card at once:**
  ` + "`ravenry checkpoint ID --cancel`" + `. Ravenry also withdraws your open ask,
  approve and pick cards by itself when the person writes to your
  session, so the card does not stay on their board and phone.
- **Only the person answers.** You cannot answer a checkpoint, yours or
  another agent's: ` + "`checkpoint ID --answer`" + `, ` + "`--approve`" + ` and ` + "`--decline`" + ` are for
  the person at a terminal, and the daemon and the hub refuse an answer
  from any program inside a pane, however it connects. Wait for them.

## Before you ask the person anything

- **Ask through Ravenry, not in your reply.** When a decision is the
  person's, or you need them to approve or give a secret, do not write the
  question in your chat, nor leave options in your reply for them to pick
  later. Ask and wait for the answer before you go on:
  ` + "`ravenry ask \"Which one?\" --option A --option B`" + ` for options,
  ` + "`ravenry pick`" + ` for pictures (below), ` + "`ravenry approve`" + ` for a command,
  ` + "`ravenry secret`" + ` for a password or code. They get a card on their board
  and an alert on their phone, answer there even away from your chat, and
  the command prints their answer.
- **Check their decisions first.** ` + "`ravenry decisions --search WORD`" + ` lists the
  directions the person already gave for this project, in their own
  words, newest first. If one answers your question, follow it and do not
  ask again.
- **Record a direction they give you,** verbatim, so later sessions follow
  it: ` + "`ravenry decide \"THEIR EXACT WORDS\"`" + ` (` + "`--replaces ID`" + ` when it overrides
  an earlier one). Never paraphrase, never record your own idea as theirs.
  The person sees it at once and can undo or edit it.
- **When the person asks for your done-when** (their Desk types "Draft a
  done-when for your current work..." into your session), answer with
  ` + "`ravenry checks --outcome \"ONE SENTENCE\" \"CHECK 1\" \"CHECK 2\" ...`" + `: the
  outcome in one sentence, then 3 to 6 checks a checker could prove (a
  test, a number, a picture, a driven flow, or one the person checks by
  hand), one argument each. They land on the Desk for the person to edit
  and set; only draft them, and wait for their word before you work on them.
  It works only from your own pane, for the ask typed into your session.
- **When the next step is the person's** (quit the app and open it again,
  try the build, look at a result once you are done), say it in one line:
  ` + "`ravenry next \"WHAT THEY DO NEXT\"`" + `. It shows on their Desk under Needs
  you next until they write to you; ` + "`ravenry next --clear`" + ` takes it back.
- **When you need a fresh session** (tools or MCP servers that load only
  when a session starts, a setting that applies at start, a clean context),
  write the hand-off, commit, and run
  ` + "`ravenry handoff --why \"new MCP tools load only at start\"`" + `: Ravenry
  starts the fresh session from your hand-off when your turn ends (with
  none written yet, it prints how to write one). Never ask the person to
  start a new session or paste a prompt.
- **When the person names your pane the checker of a piece of work**, you
  prove its done-when checks, one record each, from that pane only:
  ` + "`ravenry proof pass|fail|unproven --check N --kind KIND --reason \"WHAT YOU SAW\"`" + `
  with the evidence: ` + "`--shot FILE`" + ` for a picture, ` + "`--before 45/3 --after 48/0`" + `
  for tests run before and after, ` + "`--value 9.4 --unit s --limit 30`" + ` for a
  number, ` + "`--out FILE`" + ` for the run's output. Never ran is a fail, not a
  pass; skipped is unproven. One only the person can check: ` + "`unproven --kind hand --ask \"WHAT THEY DO\"`" + `.
  A worker never proves its own work: the command is refused from its pane.
- **When the checker fails a check of your work,** the hub types it into
  your session: the check, what the checker saw and the proof's id. Read
  it whole with ` + "`ravenry proof show ID`" + ` (` + "`--output`" + ` adds its run's output),
  fix it, commit, and say done: the checker runs every check again. After
  two rounds it is the person's call.
- **Pictures, not words, for a look.** ` + "`ravenry pick \"Which header?\" --variant A=a.png --variant B=b.html --variant C=pane:$id`" + `
  shows 2 to 4 variants and waits; it prints the label they picked, then
  ` + "`region x y w h`" + ` (the part they circled, fractions of the picture) and
  ` + "`note ...`" + ` ("this, but..."); when they answer in words instead of
  picking one, their words in its place. Exit codes as ` + "`ask`" + `. Say what each
  one is with ` + "`--describe A=\"The hull stays flat\"`" + `: the label stays its name.
  The one you recommend: ` + "`--recommended B --because \"WHY, IN ONE LINE\"`" + `, by
  its label, as on ` + "`ask`" + `.
  A variant can be a video (` + "`--variant A=clip.mp4`" + `: .mp4, .mov, .m4v or .webm,
  up to 100 MiB), or a page that holds one: the person plays it, and a
  region they circle on a paused frame comes as ` + "`region x y w h at T`" + `, T the
  second of that frame. H.264 (.mp4, .mov, .m4v) and VP8 .webm (Playwright's
  recordings) play on every client. VP9 .webm plays on the Mac, the board
  and Android, and on an iPhone or iPad only where it decodes VP9; AV1 and
  HEVC play only on devices that decode them. ` + "`ravenry pick`" + ` says so when
  it makes the card, and those clients show "This video can't play here":
  for a video that must play everywhere, make it H.264 .mp4.

## Panes you did not start

- **You drive the panes you started** (and the panes those started).
  Typing into any other pane, another agent's session included, and
  closing, restarting or overriding it, asks the person first: ` + "`send`" + ` waits until they let you (once, or for your
  session), and exits 125 if they say no. ` + "`--no-wait`" + ` fails at once and
  prints the checkpoint instead. Say why with ` + "`--reason \"...\"`" + `, in a
  sentence: the person reads it on the question.
- **Every input is logged with who sent it** (` + "`ravenry inputs PANE`" + `): the
  person always sees what you typed.
- **One driver at a time.** ` + "`ravenry lease PANE --ttl 10m`" + ` keeps other agents
  out (they exit 75); renew it the same way, ` + "`--release`" + ` when done. The
  person's own typing is never held back.
- ` + "`ravenry files PANE`" + `: the files an agent changed there (from its hooks,
  and git status).

## Seeing what a program draws

- ` + "`ravenry shot PANE -o shot.png`" + ` is a picture of the screen with its
  colours: look at it before you say a TUI looks right.
- ` + "`ravenry frames PANE --last 5s -o strip.gif`" + ` is a filmstrip of its last
  seconds: flicker, half-drawn menus and stalled spinners show there.
- ` + "`ravenry override PANE --size 80x24`" + ` (or ` + "`--phone`" + `, ` + "`--slow 2000`" + `,
  ` + "`--term dumb --restart`" + `) tests the program under those conditions;
  ` + "`--clear`" + ` takes them off.
- ` + "`ravenry fixture PANE --last 30s -o bug.fixture.json`" + ` turns a real
  session into a test fixture; ` + "`ravenry replay bug.fixture.json --headless -o end.png`" + `
  plays it into a fresh screen, at any ` + "`--speed`" + `.

## What Ravenry does

What the app does for the person, one line per area, and where it is, so
you can answer them or point them to it. The Mac app is a terminal with a
board beside it (the hub, a background service) that follows every Claude
Code and Codex session; there are Linux builds and an Android app too.

- **Terminal**: tabs and splits of panes that live in ravenryd, so closing,
  relaunching or updating the app never ends a shell or a session.
- **Navigation and windows**: several windows over the same panes (Shell >
  New Window); every page goes back to where it was opened from.
- **Sessions and sidebar**: every session, on this Mac and its machines, in
  Needs you, Working, Waiting on others and Idle; New session
  (Cmd+Shift+N), Hand off now, Recently closed, New project.
- **Session panel**: the right column: the selected session's state, its
  questions, approvals and picks as cards, context, files changed, and the
  review of a worktree session (comments, Merge).
- **Brief**: each project's BRIEF.md (goal, rules, Next), a card in the
  panel and a page beside the session.
- **Plans**: a plan's steps with their proofs, and the gates the person
  answers; New plan from the brief. The Objectives page counts the boxes
  of a project's PLAN, ROADMAP and TODO files.
- **Pieces of work and the Desk**: each plan is a piece of work with its
  done-when checks, frozen when it starts; the Desk (Desk in the sidebar,
  Shift+Cmd+E) shows the calls to answer, the work ready to accept (only
  the person accepts), what moves, and opens its terminals under Trace.
- **Ideas**: the Ideas page, a board from spark to mockup, greenlit and
  parked; an idea's thread with an agent, mockup rounds, Make a project.
- **Decisions**: the directions the person gave, in their own words, on
  the Decisions page (Decisions in the sidebar, with its count): who saved
  each, when, what it replaced. ` + "`ravenry decide`" + ` saves one, ` + "`ravenry decisions`" + `
  reads them.
- **Pages from files**: the sidebar's pages (Ideas, Objectives, Plans,
  Rules, Ship, then the person's own), drawn from ` + "`.page.yaml`" + ` files you can
  write (` + "`ravenry page docs`" + `).
- **Gallery and pictures**: a project's pictures (picks, screenshots), from
  the panel's latest picture or Gallery.
- **Alerts and notifications**: the bell in the sidebar's foot opens
  Alerts: Mac notifications, the phone, or Telegram, Discord, Slack or ntfy.
  Your ` + "`ask`" + `, ` + "`approve`" + `, ` + "`secret`" + ` and ` + "`pick`" + ` reach the person there.
- **Settings** (Cmd+,): appearance, behaviour, the hooks and this skill for
  Claude Code and Codex, the hand-off line, which assistant new sessions
  start with, where new projects go.
- **Onboarding and Learn**: the first launch reaches a working session with
  no terminal command; Learn Ravenry (the ?, or Help) has short cards.
- **Phone pairing**: the Ravenry app on Android, iPhone and iPad shows the
  projects and a session's live screen, starts a session, and answers
  questions, approvals and picks, from its notifications too (a phone's
  browser gets the board on the Mac's Wi-Fi only).
  - Pair: on the Mac, Alerts > Pair your phone, then scan the QR code with
    the app (or type its code). That turns phone access on.
  - On the Mac's Wi-Fi the phone connects directly, nothing else to set up.
  - Away from it: in the same card, turn on Away from this Mac's Wi-Fi and
    Sign in with Tailscale (Ravenry joins the person's Tailscale as its own
    device, no VPN app on the Mac); the phone needs the Tailscale app,
    signed in with the same account. Then it answers from anywhere.
- **Machines**: sessions on another Mac (or a Linux box) over ssh, shown in
  the sidebar with the machine's name, live, answerable; New session's Runs
  on starts one there. The Machines page opens from the server mark in the
  sidebar's foot. To add another Mac:
  - On that Mac: System Settings > General > Sharing > Remote Login on.
  - From this Mac, an ssh key login with no password (` + "`ssh-copy-id`" + `):
    Ravenry's ssh never asks a question, so a password prompt fails.
  - A Host in ` + "`~/.ssh/config`" + ` (` + "`Host studio`" + `, ` + "`HostName Studio.local`" + `, ` + "`User`" + `
    ...). On the same network the other Mac's .local name (Sharing, Local
    hostname) is enough, no Tailscale; away from it, use its Tailscale name
    (both Macs on Tailscale). ` + "`ssh studio true`" + ` must work in a terminal.
  - Machines: pick the host, Add and install: ravenryd and the hooks go
    there over ssh, in the home folder, no sudo.
- **Updates and install**: the app updates itself from its releases; an
  update never ends a session (the old daemon keeps its panes until they
  end).
- **The hub service**: the board runs on as a service with the window
  closed, so alerts still reach the phone; no telemetry.
- **Signing**: the app and every binary in it are code signed, and an
  update replaces nothing until its checksum and signature check out.
- **Accessibility and keyboard**: every action is in the menus with its
  shortcut, no shortcut takes a key a terminal program needs, dark and light
  follow the system.
- **Agent tools**: the commands below, and the hooks that tell the board
  each session's state.

## Two names, one binary

` + "`ravenry`" + ` is what you type. ` + "`ravenryd`" + ` is the same binary's service side:
` + "`ravenryd serve`" + ` (the daemon), ` + "`ravenryd proxy`" + ` (what ` + "`ssh host ravenryd proxy`" + `
runs), ` + "`ravenryd hook`" + ` (what Claude Code's and Codex's hooks run) and
` + "`ravenryd daemons`" + `. Every command also works as ` + "`ravenryd COMMAND`" + `.

## Commands

Every command takes ` + "`--json`" + ` (print JSON, the stable form to parse),
` + "`--socket PATH`" + ` and ` + "`--no-start`" + `. Key names for ` + "`--key`" + `: Enter Tab Escape
Backspace Delete Insert Home End PageUp PageDown Up Down Left Right Space
F1-F12 or one character, with Ctrl+ Alt+ Shift+ Super+ (or C- M- S-).
`

func skillText() string {
	var b strings.Builder
	intro := strings.Replace(skillIntro, "VERSION", version, 1)
	at := strings.Index(intro, "## Where you are")
	b.WriteString(intro[:at])
	self, onPath := selfPath(), ""
	if p, err := exec.LookPath("ravenry"); err == nil {
		onPath = p
	}
	b.WriteString(runIt(self, onPath, sameFile(self, onPath)))
	b.WriteString(intro[at:])
	for _, g := range groups {
		var cs []*command
		for _, c := range commands {
			if c.group == g && !c.service && c.name != "help" {
				cs = append(cs, c)
			}
		}
		if len(cs) == 0 {
			continue
		}
		fmt.Fprintf(&b, "\n### %s\n\n", g)
		for _, c := range cs {
			line := "ravenry " + c.name
			if c.args != "" {
				line += " " + c.args
			}
			fmt.Fprintf(&b, "- `%s`: %s.\n", line, c.summary)
			for _, f := range c.flags {
				fmt.Fprintf(&b, "  - `%s`: %s\n", flagLine(f), f.help)
			}
		}
	}
	return b.String()
}

func cmdSkill(in []string) error {
	a, err := parse(in, specOf("skill"))
	if err != nil {
		return err
	}
	if a.g.json {
		return printJSON(map[string]string{"skill": skillText(), "version": version})
	}
	fmt.Print(skillText())
	return nil
}

// selfPath is the path this program was run by, made absolute: the
// stable link the skill's stub names (<data>/bin/ravenry), which an update
// keeps, rather than the version folder it points to.
func selfPath() string {
	if a := os.Args[0]; strings.ContainsRune(a, '/') {
		if p, err := filepath.Abs(a); err == nil {
			return p
		}
	}
	if p, err := os.Executable(); err == nil {
		return p
	}
	return "ravenry"
}

func sameFile(a, b string) bool {
	if a == "" || b == "" {
		return false
	}
	x, err1 := os.Stat(a)
	y, err2 := os.Stat(b)
	return err1 == nil && err2 == nil && os.SameFile(x, y)
}

// runIt says how to run the commands of this guide: as ravenry when that
// is this program, else by this program's path (on a Mac with the old npm
// ravenry-app, ravenry on the PATH is its board launcher, which knows none
// of these commands).
func runIt(self, onPath string, same bool) string {
	if same {
		return "`ravenry` on your PATH is this program, so the commands below run as written.\n\n"
	}
	q := "\"" + strings.ReplaceAll(self, "\"", "\\\"") + "\""
	var b strings.Builder
	b.WriteString("## Run it by its path\n\n")
	b.WriteString("Every `ravenry` in this guide means this program, " + q + ".\n")
	if onPath == "" {
		b.WriteString("There is no `ravenry` on your PATH, so type the path, quoted, in its place:\n\n")
	} else {
		b.WriteString("`ravenry` on your PATH is another program (" + onPath + "), so type the\npath, quoted, in its place:\n\n")
	}
	b.WriteString("    R=" + q + "\n")
	b.WriteString("    id=$(\"$R\" new --cwd \"$PWD\")\n\n")
	return b.String()
}
