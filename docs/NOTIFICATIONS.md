# Notices: said by the thing they are about (the notifications picture A)

The person's words (2026-12-01): "The notifications are very annoying, they
should be integrated to the design, not be ugly pop ups that hide the view",
and "It should be one coherent app". Picked: picture A (in place, Mac and
phone), with picture C's day timeline as the history that Updates opens.
Pictures and the inventory this table maps: the ravenry repo,
docs/design/notifications/ (A-mac.png, A-phone.png, A-history.png,
C-history.png, INVENTORY.md).

Nothing floats over the content any more, on the Mac or the phone. The Mac's
`ToastView` and the phone's `#toast` are gone; the update-ready alert is an
entry in Updates. The OS notifications (the Mac's banners, the phone's push
alerts) for things that need the person while away stay as they are.

## The five places

| Kind | Where it shows | How long |
|---|---|---|
| **Mine**: a confirmation of what the person just did | The element he used says it: a call's card becomes its **answered line**; a box shows a short **Sent** under it; the button he pressed shows its word with a check (**Copied**, **Saved**, **Greenlit**) for 1.5 s; or nothing more where the change is already on screen (a row moved, a stage changed). Every one is also a line of the day's **Activity** ("by you"). | The answered line: its minute. A box's Sent, a button's word: 1.5 to 2.5 s. |
| **Nudge**: "Type something first" | Under the box it is about, in red (the Desk's and the panel's boxes); a page's own field turns its ring red and says it as its placeholder. | Until he types. |
| **Error** | A red band on the card, row or box where the action failed: its words in red, then **Try again** when the same action can run again and **Open it** when there is somewhere to look. An action with no row of its own (a page's write) has the band at its page's head, in the page, pushing it down. Also an Activity line marked Needs action. | Until Try again works, the element goes, or Dismiss. |
| **Undo** | On the element's changed line: "Undo 0:48" counting down and a green edge draining under the line (the answered card for a decision; the page's head line for Archived, Closed). Pressed: the line says Undone. | Its minute (a decision: the hub's `undo_until`). |
| **From elsewhere** | **Updates · N** at the Desk's head (the phone: the Desk's top row of chips), N the new ones. It opens the day's **Activity** in the Desk's place (picture C's timeline: Now, Earlier today, each line with its action, All / Needs action / Undoable, Back to the Desk). A piece of work that finished also shows on its own row in Ready to accept, or under Done today when it was done by itself (work done in place, docs/CHECKER.md section 7): "finished 1 min ago", ringed blue. | Until seen; its line stays in the day. |

Nothing left floating from elsewhere stays over the Desk either: the phone
card and the plan usage popover close when the Desk comes up.

Activity is kept per device for the day (the Mac in memory and in
`~/Library/Application Support/Ravenry/activity-<day>.json`; the phone in
its storage), newest first: what the person did, what happened elsewhere,
what failed. Opening it marks the new ones seen.

## Each notice, and where it shows now (the parity table)

Codes: **M** mine, **N** nudge, **E** error, **U** undo, **X** from
elsewhere. "Activity" means the line in the day's timeline that every M, E,
U and X also gets. Keys are shared/strings/en.json; quoted words are in the
code. "Mac" and "phone" name where it was said; both now say it the same way.

### 1. Confirmations (M) and nudges (N)

| Words (key) | Was said on | Now |
|---|---|---|
| Sent: {label} (panel.sent), Sent: {choice} (plan.sentChoice), Sent. (plan.sent), Sent to the session. (pg.sent) | Mac panel, plan page, pages | M: **Sent** under the box (panel, plan page); the page's button word (pages) |
| Typed into {name}'s session{files}{later} (panel.typedInto); phone "Typed into {topic}", "Typed into {name}'s session, delivered after its current step" | Mac panel, phone session sheet | M: **Sent** under the box; the "after its current step" part stays as the box's line until the turn ends |
| Typed in the session's box. Press Enter to send it. (pg.typedInBox) | Mac pages | M: the button's word **Typed**, Activity keeps the whole line |
| Sent to {title} (desk.sentTo), Steered {title}: it reads it after the call it is on (desk.steeredToast) | Mac Desk, phone Desk | M: **Sent** / **Steered** under the box |
| Stopped {title}: its turn ended (desk.stoppedToast), Stopped {title}, then said: {words} (desk.stoppedSaidToast), Esc pressed in {title}... (desk.stopToast) | Mac + phone Desk | M: the session's row changes (it is no longer working); the Stop button says **Stopped**; Activity |
| Your draft is sent to / cleared from {title} (desk.draftSentToast, desk.draftClearedToast) | Mac Desk | M: the draft card leaves; Activity |
| Accepted: {title} (desk.acceptedToast), Reopened: {title} (pdesk.reopenedToast), Rolled back: {title} (pdesk.rolledBackToast), Its worktree is removed: {title} (pdesk.worktreeRemovedToast) | Mac + phone Desk | M: the row moves (Done today, Moving, Ready to accept); Activity |
| Started: {title} (newWork.started), Started in {project}. (talk.startedToast) | Mac New work, Talk | M: the new row in Moving; Activity |
| {title}: N checks to prove (desk.madeToast, desk.madeToastOne) | Mac Desk | M: the session becomes its piece of work (selected); Activity |
| Its terminal is open on {title}... (desk.tookOverToast), Back to cards: {title} goes on here (desk.backToCardsToast) | Mac + phone Desk | M: the row's cards or terminal chip changes; Activity |
| The checker takes {title}. / The checker of {title} is stopped. (desk.checkStarted, desk.checkerStopped) | Mac + phone Desk | M: the row's Being checked state; Activity |
| The checker of {scope} runs on ... / follows ... / is off (desk.checkerAssistantSet, desk.checkerModelSet, desk.checkerFollows, desk.checkerTurnedOff) | Mac Desk menu | M: the menu's tick moves; Activity |
| Proven by you: {text} / Not right, noted: {text} (desk.proofProvenToast, desk.proofNotRightToast) | Mac + phone Desk | M: the check's tile changes; Activity |
| Saved. / Saved. Every agent reads it before it asks you. / Removed. / Removed. What it replaced holds again. (dec.edited, dec.added, dec.removed, dec.removedBack) | Mac Decisions | M: the list changes; the button's word **Saved** / **Removed**; Activity |
| Undone. The decision before it holds again. (dec.undone) on the Decisions page | Mac Decisions | M: the row is back; Activity |
| Saved as a decision. Every session follows it now. (talk.savedToast), Talk ended. What came out of it is kept. (talk.endedToast) | Mac + phone Talk | M: the button's word; Talk's page shows it ended; Activity |
| Copied. (pg.copied, mach.copied), Copied (pdesk.copied), The subscribe link is copied. (alerts.copied), The code is copied... (alerts.iphoneCopied), Command copied... (panel.freshCopied), phone "Copied. In ntfy, tap +...", "Copied. Paste it into a session's prompt..." | Mac pages, Machines, Alerts, panel; phone | M: the copy button says **Copied** with its check, 1.5 s (the copied text flashes on the phone's Live screen) |
| Greenlit. / Parked. / {name} killed. Kept in the archive. / Picture attached to the idea. / A mockup round is on its way. / Round stopped... / {key} is the idea's picture now. / Picture added to your next message. (idea.greenlit, idea.parked, idea.killed, idea.pictureSet, idea.mockupSent, idea.roundStopped, idea.pickedToast, idea.refAdded); phone "Moved to {stage}", "Added to Spark", "Picture attached", "3 directions in Spark" | Mac Ideas, phone Ideas | M: the idea's stage, picture or round changes; the button's word; Activity |
| Note tracked in the brief until it is fixed (brief.noteTracked), Brief written to {path} (np.briefWritten), Plan changed... / The plan is in the brief... (newplan.changed, newplan.changedBrief, newplan.started), Stopped / Reopened / Confirmed (plan.stopped, plan.reopened, plan.confirmed, plan.briefOnly) | Mac + phone brief and plan | M: the brief or plan page shows it; the button's word; Activity |
| {name} is in {folder}. {who} is reading the brief in {where}. (np.made), Fresh session started in {where}... (panel.freshStarted), Reopened {label} in a new tab. (sess.reopened), A new session in {name} reads the brief. (project.revived), phone "Started a new session in {name}...", "New tab ... It reads the brief first." | Mac, phone | M: the new session's row or tab appears; Activity |
| Saved {name}. / Sent to {who}. (film.saved, film.sent), Shown in Finder: {path} (gallery.shown) | Mac filmstrip, gallery | M: the button's word; Activity |
| Discarded its copy and the branch {branch}. (review.discarded), Sent {n} comments. | Mac review | M: the review closes / its comments show sent; Activity |
| {who} has {pane} now. / {pane} is yours again. / It asks each time again. (lease.handed, lease.yoursAgain, panes.handedOver, lease.asksAgain) | Mac panes | M: the lease strip over the pane changes; Activity |
| Test sent to {name}. / Test sent. / Test sent to the iPhone. / The iPhone gets alerts now. / macOS showed the test notification. / Sent through macOS's script... / A new topic... / Alerts go through {server} now... / {name} gets alerts through ntfy again. / {name} removed. It is signed out. (alerts.*) | Mac Alerts | M: the button's word (**Sent**); the row changes; Activity keeps the whole line |
| {name} joined {project}... (panel.addedTo) | Mac panel, phone | M: the session's row moves under the project; Activity |
| It hands off after the current task. (session.handOffQueued), phone "{name}: hand-off queued..." | Mac panel, phone | M: the button's word; the session's hand-off line; Activity |
| Remembered: not a rule. / Saved. / Written to {target}. / Hidden until you say it again. / Trusted, for this version... / Your copy is {path}... / Closed {n}. / Thinking up 3 directions... / It waits for your approval: {title}. (pg.*) | Mac pages, phone Rules | M: the page's row changes; the button's word; Activity |
| Signed in. This phone stays signed in... | phone pairing | M: the pairing page turns into the Desk; Activity |
| Mac notifications on / off; New projects go in {path}. | phone settings | M: the switch or field shows it; Activity |
| Switched cmux to {name} / Brought {name}'s {where} tab forward | phone | M: the button's word; Activity |
| All {n} sessions are back. / The session is back. (the restart card's words) | Mac + phone restart card | X: Updates (see 2) |
| Type the note first. (brief.noteFirst, phone too), Say it in words (pdesk.sayItInWords), Type something or add a file first (panel.typeFirst), Type something first, Still saving a file, one moment (panel.stillSaving), Pick a folder first. / Give it a name first. / Write the goal... (np.need*), Write one check at least. (desk.makeNeedsCheck), Wait for its reply, or stop it. (talk.waitForReply), Write your answer first, or pick a choice, Use the mic on your keyboard to say it. (ptalk.micKeyboard), Say what is not right first... (desk.proofNeedsNote), Type the note first, then Add a note for it. (desk.backNeedsNote), Write what it does instead, then Stop and say this. (desk.stopAndSayEmpty), Type an idea, or a seed... (pg.typeSeed), phone "Write a seed first...", "Type the idea in the box first", "Type a message first", "Type the first message, or write the brief first...", "Write the plan first", "Say what you want done first", "Write the comment first", "Say what to change first", "Say what the file is for..." | Mac + phone | N: under its box in red (Desk, panel, Talk, the phone's sheets); a page's field: red ring and its words as the placeholder |
| Only pictures can go on an idea (png, jpg, gif, webp). (idea.notPicture), No session runs in this project now. (plan.noSession), No page called {page}. / No project called {name}. / {plugin} is not installed. (pg.noPage, pg.noProject, pg.notInstalled), No session is open to ask. The request is copied... (page.noSessionToAsk), The message is on the clipboard... (learn.onClipboard), The filmstrip needs a terminal with some history... (learn.filmNeeds), None of its sessions is on the board now. (desk.traceNoSession), It moves here once Claude finishes its turn in {name}. | Mac | N on the button he pressed: its row says it in red under the button's row when it has one (the Desk), else the page's head band (E style, no Try again), Activity |
| phone "This browser has no dictation here...", "The microphone is blocked for this page.", "Dictation stopped." | phone plan sheet | N: under the plan sheet's box |

### 2. From elsewhere (X)

| Words | Was | Now |
|---|---|---|
| {session} · {project} needs you: {question}, with Show (SESS-019); {tab} needs you: ..., with Show | Mac toast until answered, over the Desk too | X: Updates entry with Show, never over the Desk, its chat panel or a project's page (the call is already its card there); Show opens that card on the Desk, selected (its piece of work, the call, or the session); a shell tab's opens the tab; leaves New once answered; the Mac banner as before |
| Saved your decision: the {scope}. / Decision replaced: the {scope}. / Saved 3 decisions, the latest on the {scope}. with Undo and Show (DEC-003, grouped) | Mac + phone toast, a minute | U on the answered card when the decision follows a card answered on this Desk in the last 10 min (same project or session): "Saved as your decision on the {scope}. Agents read it before they ask." with Undo 0:48 and the draining edge; else X: an Updates entry with Undo (its minute) and Show. Undo pressed: the line says Undone (struck through in Activity: "Undone at 13:52. The decision before it holds again."); after the minute: "The minute to undo it is over; you can still remove it on the Decisions page." (dec.undoOver) as the line's words |
| That session has ended. (else.ended) | Mac toast | X: Updates entry; the session's own view already says it ended |
| All {n} sessions are back. / The session is back. | Mac + phone | X: Updates entry (no action); the restart card shows it too |
| gpu-box runs an older ravenryd (0.1.21), with Update it (MACH-008) | Mac toast | X: Updates entry with Update it (opens Machines) |
| It moves here once Claude finishes its turn in {name}. | Mac toast | M on the Move here button (Moves when its turn ends), then X: Updates entry when it has moved |
| A page's kept words joined, with OK | Mac + phone | Gone: a page's error stays on the page as its head band (E); a confirmation is M |
| Ravenry {version} is ready (modal, Restart now / Later) | Mac alert | X: Updates entry "Ravenry {version} is ready" with Restart now (Updater.installNow); Check for Updates opens Activity with it |
| ravenry in your terminals runs {what}... (command.offer, with its choices) | Mac toast | X: Updates entry with its two choices |
| new, now said: a piece of work finished (ready to accept, or done by itself) | (only the row changed) | X: Updates entry "{project} finished: {title}" with Show, under it "{line}: ready to accept." or, done by itself, "{line}, under Done today." (never that it waits on Accept); its row in Ready to accept or Done today says "finished N min ago", ringed blue, for 15 min |
| new, now said: a card answered on another screen | (only the row changed) | X: Updates entry "Answered elsewhere: {question}" (the phone, the terminal or the Mac) |

### 3. Errors (E)

| Words | Was | Now |
|---|---|---|
| The board did not take the answer: {why} / ravenryd did not take the answer: {why} / The daemon did not take the answer (unreachable) / It closed already... / It was not sent. (desk.notSent), every hub error of an answer | Mac + phone toast | E on the call's card: "{what he chose} did not reach it." and the why, Try again (the same answer again) and Open it (its session) |
| A reply, steer, stop, accept, reopen, roll back, worktree, checker, proof, take over, make work, draft, ask checks that failed (the hub's error words) | Mac + phone Desk toast | E on that row's card or box, Try again where the same request can run again |
| The update to {version} did not start after 3 tries..., with Try again (UPD-003) | Mac toast until answered | E: Updates entry marked Needs action with Try again, and the Activity line |
| Could not move it: {why} (move.notDone), It did not resume. (restart.failed), It did not reopen: {why} (sess.reopenFailed), That session could not be opened. (link.notOpened), Nothing was closed. Each one says why. (sess.closeFailed), Left open: {label}. {why} (sess.leftOpen) | Mac + phone | E: the band on the view where it was asked (the session's view, the restart card, Sessions) with Try again where it can |
| Could not save {name}: {why} (desk.chatSaveFailed, panel.couldNotSave), Not saved: {why} (project.notSaved), Could not send them: {why} (review.couldNotSend), The board did not keep the comment. (review.notKept), Could not take it back. (review.couldNotTakeBack), It did not work. (page.didNotWork), Not hidden. / Not trusted. / Not closed. / Not started. (pg.not*), Nothing was typed. (page.nothingTyped) | Mac pages | E: the band at the page's head (the panel's box for the panel's), Dismiss |
| Could not make the GIF: {why} / Could not send it: {why} (film.*), Could not hand it over / Could not take it back / Could not do that (panes.handFailed, lease.revokeFailed, lease.failed) | Mac filmstrip, panes | E: the band on the filmstrip's sheet or the pane's strip (the page head band where the sheet is) |
| Could not start it: {why} / Try it starts a session through Ravenry's board, which is not running. / Try it needs Claude Code, Codex... (learn.*) (ONB-010) | Mac Learn | E: the band at Learn's head, Try again |
| Could not open a shell / That shell is gone / Could not show that shell (term.*) (TERM-070) | Mac terminal | E: the band at the sheet's head over the terminal's top line (pushing the panes down) |
| Copy did not work. Use the phone's own Copy. (pdesk.copyFailed), Copy did not work; select the ... instead, Could not copy the command., Dictation did not start: ... | phone | E under the button that tried (N style) |
| The ravenry command did not change: {why} (command.failed), Needs Ravenry's board running. (set.needsBoard) | Mac setup, settings | E: Updates entry Needs action (command), the settings page head (board) |
| Signed out on this Mac. Tailscale could not be reached... (phone.away.leftListed) | Mac phone card | E in the phone card, under its button |
| The session was not told where its checks are: {why} (desk.madeNotTold) | Mac Desk | E on the new piece of work's row |
| every `say.error(e.message)` on the phone (about 40 call sites: a write that failed) | phone toast, kept with OK | E: the band on the card or row whose button was tapped (`[data-dk-key]`, `.card`, the sheet), else the view's head band |

### 4. Undo (U)

| Words | Now |
|---|---|
| Saved your decision ... with Undo (agent-saved, grouped) | see 2: on the answered card, else in Updates; Undone / Undone, all {n}. on the line |
| Archived {title}. with Undo (pg.archived, PAGE-015) | U: the page's head line "Archived {title}." with Undo 0:48 and the draining edge |
| Closed {label}, freed {mem}. with Reopen (sess.closedOne); Closed {n} sessions, freed {mem}. with Show (sess.closedSome) | U: the head line of the view where he closed them, Reopen (Show) for its minute |
| {name} removed. Its code is forgotten. (alerts.removed) | M: the row leaves; the button's word; Activity (no Undo, as before) |

## Checks

- Mac (`sidetest.mjs --screen notices`, SelfTestNotices.swift): a decision
  saved after a card answered on the Desk shows Undo on its answered line and
  undoes (the hub's ledger is back); an answer that fails shows its band on
  its card with Try again, and Try again answers; something from elsewhere
  (an agent's decision with no card, a session's question) raises Updates ·
  N, and opening it shows the line in Activity; no floating notice view is
  ever in the window, on any page.
- Phone (`apps/phone/tools/notices-web-check.mjs`): the same four, at 412 x
  915 and 360 wide, headless.
- The checks that read toasts before read the same words in their new
  places (`board.noticeTexts`, the log's `notice ` lines, Activity).
