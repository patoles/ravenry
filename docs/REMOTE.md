# Work on other machines (direction A)

Picked 2026-12-02 by the maintainer: direction A on all six pictures. The
pictures, the audit with file and line, and the research behind them: the
ravenry repo, docs/design/remote/ (REMOTE-research.md, s1-A to s5-A).

The maintainer's words, the requirement: "it should be like all the rework
we made: proposing something new and adapted to the new way of working with
LLM. Working with remote session is a common pain point for people using
those kind of features". The pain that started it: a design file a session
made on another machine, which had to be copied to this Mac by hand to be
seen.

So: **the Desk does not care where a piece of work runs.** A session on
another machine has its chat, its Now line, its cards, its evidence and its
Trace like one on this Mac. The files it makes are seen in the app directly
(a picture in its reply, any other file opened or downloaded in one press),
and the files the person gives it travel to the machine it runs on.

## The model

- **A place is a machine and a folder.** A project lives in one place:
  `machine` in its registry entry (null for this Mac) and its `folder`
  there. A session joins only a project of its own machine. Two Macs with
  the same folder layout keep two projects (each with its machine tag),
  never one that mixes the files of both.
- **The hub keeps the record; the daemon there touches the files.** Every
  read or write of a work's files goes through the daemon of the machine
  the work runs on, over the link the hub already keeps
  (`ssh host ravenryd proxy`, server/machines.mjs). Nothing reads a remote
  path on this Mac's disk.
- **One seam.** The hub's `places.mjs` says where a session's files are and
  gives the readers a local path: the transcript's mirror, a sent file's
  copy, a made file fetched once. Every reader that worked on a local
  session (chat, Now line, reply, model and context, background agents,
  Trace, `!` output, compaction) reads the mirror with the same code.
- **The machine shows only when it is not this Mac**: a quiet tag beside
  the session's name (its icon and the machine's name), on the Desk row,
  in the panel's head, on the phone.

## Phase 1: daily parity (this phase)

What a session on another machine gets, and how.

| Surface | How it works there |
| --- | --- |
| Which project it joins (F6) | `eventOwnerOf` matches only projects of the session's machine. A remote session in a folder no project there holds becomes a project of that folder on that machine (as a local one does), its name the folder's. |
| Chat, Now line, Back to you reply, model and context, background agents, `!` and slash command output, compaction, Trace's calls (F1) | The hub mirrors the session's transcript into `<RAVENRY_HOME>/mirror/<machine>/<the remote path>`, appended through the daemon's `file.read` with an offset: about once a second while the session works or its chat is open, every 5 s otherwise, and no more once it ended. `transcriptOf` gives the mirror for a session on a machine, so every reader is unchanged. A transcript that shrank or was replaced is read again from its start. |
| Pictures and files the person adds (F2) | `POST /api/inbox/<project>` takes the session; for a session on a machine the hub writes the file into the `.inbox` of the session's folder there with the daemon's `file.part`, passed on in parts of 4 MiB as the upload comes (the upload waits for each, so a video of any size goes), and keeps a copy in the mirror, so the chat shows it without reading it back; a daemon from before `file.part` takes one `file.put` of at most 11 MB, and a larger file is refused in words naming that limit and the Machines page. The session gets the path on its own machine. His bubble says "Sent to devbox, beside its work"; the box says "Pictures you add go to devbox". |
| Files the work makes (F2) | Each reply of a session on a machine lists the pictures and documents its turn wrote (Write and NotebookEdit, and the paths its reply names), each with its size and machine; a picture also its size in pixels ("2880 × 1800 · 2.1 MB · on studio Mac"), read from its first 64 KiB through the daemon once per version of it. A picture is drawn in the chat; every file has Open (Mac: the default app; phone: full screen) and Download (Mac: Downloads; phone: saved to the phone). The bytes come through `GET /api/desk/file` (the daemon's `file.read`), at most 32 MiB, cached in the mirror. |
| Trace's files (F2) | Mac: a column beside the session's live terminal there (`RemoteFilesColumn`, at 900 pt and wider), "Its files on devbox": what the session made (new), changed (+added -removed) and was given (yours), newest first, the picked one previewed with Open and Download, Download all and cd there in a new tab at the foot (a shell on that machine in the picked file's folder, `POST /api/desk/shell`, a tab beside the session's own over its terminal). The phone's Trace has cd there too: its Live screen of that shell, with a box that types a line into it and Keys. Phone: the same list on its Trace page, the first picture it made under it. |
| Answered cards in its chat (F3) | Cards are matched on their machine and pane, so a remote session's answered cards land in its chat as a local one's. |
| The machine tag | The Desk row and the panel head (Mac), the Desk row and the chat head (phone). Never for this Mac. Its mark by kind: a screen for a Mac, the server mark for any other (the os its daemon last said, kept while it is away; `machines.kindOf`). |
| Asleep or not answering (F4) | The hub keeps a remote session's pane while its machine is away (MACH-011) and the session stays live. Its Desk row keeps its group; `away` on the row says how and since when: asleep (a Mac whose link went quiet: a ping that never came back, a connect that timed out, a host down or with no route) or not answering (any other machine, or a refusal), from `machines.lostOf` and a listing that stopped answering. The hub keeps each session's last Now line while its machine answers, so the row says "studio Mac is asleep since 14:02" (purple dot and tag) or "No answer from devbox since 14:20" (red), then "Last seen: <its Now line then>" ("It may still be working." first when it does not answer). The panel's head says it; the chat ends with the state in a card and has no live step. Wait (`POST /api/desk/away`): one alert when it is back (the phone channel and the Mac's notifications, never what the work said). Try again now: the hub dials it at once (or pings a link whose listing stopped answering). Words sent meanwhile wait in the hub (`<RAVENRY_HOME>/away-work.json`, mode 0600, kept across a restart): "Waits for devbox, goes when it is back" at the chat's end, sent in order once it is back. Pictures and files added meanwhile are held in the hub's copy of that folder's .inbox (marked held, served from there), drawn with the words that wait, and put there with `file.put` once it is back, before the words they go with ("Pictures you add wait here and go to devbox with your words."). A pick is refused until then. Every place that says a session's state says it the same way: the project (its line "No answer from devbox since 14:20", `away` on the project), the Desk's project rows (asleep, no answer), the Working counts (an away session is counted as away, never as working: the header chip, Trace's bar "1 away"), the board's sidebar rows, the project page's sessions, the phone's projects strip and list. Once it is back, a line in Updates on the Mac and the phone ("devbox is back: far-garden goes on there", Show opening its chat; `desk.backs`, 10 minutes). Move here and Keep it awake come with phase 3. |

The daemon's new verb, `file.put` (protocol v1, section 10):

- create only: a file that exists is refused, never replaced;
- only in a folder named `.inbox` (created when missing, mode 0700), whose
  parent exists; the name has no slash and does not start with a dot;
- sent as base64 in one request, whose message the daemon reads only up to
  16 MiB: about 11 MiB of file (the hub's `PUT_ONCE_MAX`);
- only from a connection that gave the answer key the daemon trusts (the
  person's hub), as checkpoint answers are.

And `file.part`, the same file in parts for any size (a video): each part
(at most 8 MiB) at its offset of a hidden file of the upload in the
`.inbox` (`.<upload>.part`), the last one putting the whole file at its
name, a name taken there getting `-2`, `-3`; a part out of order refused.
The hub sends it 4 MiB at a time as the person's upload comes, so a cut-off
upload never leaves part of a file under a name a session could open there
(the hidden file goes a day later). Held files go the same way once their
machine is back.

A daemon from before `file.put` (it does not list the method in hello)
gets nothing written: the box says "devbox runs an older Ravenry; update it
on the Machines page to send files there."

Why `file.read` with an offset and not a pushed `file.follow` for the
mirror: it works with every daemon already installed (nothing to update on
the other machine to see a chat), it rides the one link that is already
open, and one small request a second costs nothing next to the terminal
stream the same link carries. A pushed follow is phase 2, when the daemon
changes anyway.

### The parity gate

`hub/tools/remote-parity-test.mjs` builds a made-up board and a second
throwaway ravenryd as the machine devbox, behind a fake `ssh`. A Claude
Code shaped session runs there with a real transcript, and devbox's files
are made unreadable from the hub once it started (the fixture shares this
Mac's disk; a real other machine does not). It drives every Desk surface
through the hub (rows, chat, Trace, files in both directions, cards, the
machine tag and its mark, asleep: devbox dropped off the network mid-turn,
the row and the chat say so, words wait and go once Try again now brings it
back) and then the phone's pages in headless Chromium; the
Mac's are driven by `apps/macos/scripts/machinetest.mjs --parity`
(`SelfTestRemoteParity.swift`). A new Desk feature that reads a session's
files on this Mac's disk fails it. It is step 28 of the release check
(`apps/desktop/tools/release-check.mjs`, RC-28, docs/FEATURES.md MACH-012
to MACH-018).

## Phase 2: work and evidence there

- F5: the `ravenry` CLI on that machine reaches the hub through its daemon
  (`hub.call`), so `ravenry proof`, `checks`, `next`, `decide`, `page`,
  `review`, `talk` and `work` work from a remote session.
- F7: the brief where the project is: read through the daemon, written with
  `file.put` replace-if-unchanged (the expected hash).
- F8: the checker on that machine: its copy and its assistant in a pane
  there, proofs back through F5.
- F9: workers on cards on any machine: a pipe process under the remote
  daemon.
- Worktrees there (`exec` for git).
- A pushed `file.follow` for the mirror.
- The files a local session makes, shown the same way (today only a session
  on another machine lists them under its replies).

## Phase 3: moving and staying awake

- Move (to this Mac or another place), at a turn's end, confirmed on a card
  (s5-A): the branch and the uncommitted work as a git bundle, a fresh
  session there from Ravenry's own hand-off, the old place read only in
  Trace. The agent may propose it.
- Keep it awake while a turn runs: a sleep assertion held by the daemon
  only while a turn runs there.
- Move here and Keep it awake on the asleep state (s4-A).
- New work's place tiles (s1-A): the project there, awake, on power.
- A preview of a dev server there, its port forwarded through the link.
- Other machines' problems as cards: a login needed, a locked keychain.
- F11: plan usage per account when a machine uses another one.

## Keeping it from coming back

The class of bug is "a feature reads a session's files on this Mac's
disk". The seam (`places.mjs`) is the only place that decides where a
file is, and the parity gate drives every Desk surface against a session
whose files this Mac cannot read.
