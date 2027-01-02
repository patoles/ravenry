# Navigation: the Desk first (picture A)

Picked 2026-12-01 by the maintainer ("Yes, the whole map", then A). The pictures:
`docs/design/navigation/A-home-mac.png`, `A-project-mac.png`,
`A-ideas-mac.png`, `A-rules-mac.png`, their `-phone` twins and `sheet-A.png`
in the npm repo. B and C were not chosen. The direction behind it:
docs/DIRECTION.md in the npm repo (work, decisions, evidence).

## The new Desk (being built, the Mac)

The Mac app's Desk as picked from the first run pictures (direction A):
the box first, what works in the middle, what waits for the person on the
right with one open at a time, the projects as folders with their tasks.
Until it is whole the Desk before it is kept behind a setting nobody is
shown: `RAVENRY_MAC_OLD_DESK=1`, or the default `oldDesk` set to true.
Everything below this section describes the Desk before it, which the phone
still has.

| Press | Opens |
|---|---|
| The box, one line high | the box whole, in its place |
| Send | the conversation in the middle, under the box; nothing in the project changes before Start |
| More options, New project (also at the side) | a new project's name, folder, label and rules, in the box; Use a folder you have picks one on disk |
| Claude Code, Opus 5.6 (the quiet label) | the agents signed in on this Mac and their models |
| Start, on a plan in a conversation | the same conversation, at work: its steps, what it did last, its question at the end, its result with Accept |
| A conversation's dots | rename it, move it to another project, everything it did, its task, delete it |
| A line under Waiting for you | its card, in its place; the one open folds in its own |
| An open card, anywhere but on an answer (Return too) | its conversation in the middle; its question is then at the conversation's end and not at the right |
| A card at work | its conversation, else the task |
| A plan under Ready to start | its conversation, else the task, with its plan and Start |
| A line that waits for somebody else, under Working | its conversation, else its task, else the project's page |
| A past conversation | what was said, to read, with Continue at its foot |
| Continue, Move here | the same conversation, in the same folder; a folder not in Ravenry is added as a project first |
| The chevron at the top of an open conversation, Esc | the Desk as it was |
| A project at the side | its tasks under it, with the project's page on its last line; right-click for its menu |
| The folder icon (a window under 1240 points) | every project by name, to its page, and New project |
| Settings, and the dots beside it | Settings; usage, the checker, Updates, the phone, Learn, Machines, Alerts (the dots are an icon of their own above Settings in a small window) |

The Desk's number counts what waits for the person: a question, a command to
allow, a pick, a finished task to check. A plan ready to start is not in it,
nor an agent that only answered: its task says Answered at the side with a
bright dot, in no colour (on one line, its project does), and so does its row under Pick
up where you left off, until the conversation is opened. While the open conversation
holds a question it is the only open card, where the reply box was; the title
at the right then says Also waiting for you. A press on a line there opens it
and folds the conversation's question to "Waiting for your answer".

The first launch is a page of its own: the agents on this Mac (Ready, Not
signed in, Not on this Mac), the projects found in the person's history with
the recent ones ticked, the phone if they want it, and one button.

Nothing on the new Desk leads to the Talk page: what led there (an idea's
talk, a shortcut, a talk about a task or a project) fills the box or opens
the conversation. An older talk opens as a conversation.

## The map

| Where | Mac | Phone |
|---|---|---|
| Home | the Desk, the window opens on it | the Desk, the first spot of the bottom bar |
| Pages | the sidebar's top: Desk, Talk, Ideas, Rules, Ship, Pages, each with its small count | the bottom bar: Desk, Talk, Ideas, More (Rules, Ship, Pages, Settings) |
| Projects | the sidebar under the pages, grouped Needs you, Working, Idle; New project | a strip of projects on the Desk with "All N" |
| A project | its page, opened by its row | its page, opened by its chip or its row in All N |
| Settings | the sidebar's foot, with "Open on: Desk" beside it | More, Settings |

The sidebar is the Desk's own left column: it is the same on every page the
Desk shows (Desk, Talk, Ideas, Rules, Ship, Pages, a project), the page
named in the top bar with the counts that are the Desk's today (plan usage,
Workers on, N working, N calls wait for you, New work).

### Counts in the sidebar

- Desk: the calls that wait for you (Your calls), in the "you" colour.
- Talk: the lead's model with its family's dot.
- Ideas: what Talk found that waits here ("N from Talk", in Talk's
  purple), else the ideas' count.
- Rules: the suggested rules not answered yet ("N new").
- Ship: the commits not pushed ("N to push").
- Pages: the pages besides the shipped ones.

## Open on: Desk / Projects

A setting (Mac: Settings, Behavior, "Open on"; `openOn` in the settings
file, `desk` or `projects`, default `desk`), shown at the sidebar's foot.
Desk: the window opens on the Desk. Projects: it opens on today's view, the
terminal with its tabs, the sessions' sidebar and the panel, as before the
switch. Either way the other is one key away (View, Show the Desk,
Shift+Cmd+E) and the terminal is one press from the Desk (Open in terminal,
Trace). A test run (off every screen) opens on Projects unless its settings
file says `desk`, so the checks written for the board still start there.

## A project's page

Its head: the folder, the name, "N needs you", "N moving", "N done", Open in
terminal, New work in <project>. Then, in one column with the brief and the
objectives beside it on a wide window (under it on a phone):

- **Waiting on you**: the project's calls, one line each, Answer opens it.
- **Moving**: each piece of work with its step bars, "Step N of M: <step>",
  its current line, "N of M proven", Chat, Trace and Steer.
- **Sessions**: Sessions as Trace, one row a session with its assistant and
  model, the newest line, Chat and Open in terminal.
- **Brief**: CLAUDE.md's first lines, Open the brief.
- **Objectives**: the plan files, done of total with their age (what the
  Objectives page showed for this project).
- **Done**: the accepted pieces of work, newest first, "N of M proven",
  each opening its piece of work (its steps and proofs); "All N done, with
  their plans".

Chat first, terminal second (the maintainer, 2026-12-01: "I didnt see the
chat on the mac version?"): pressing a session's or a piece of work's row opens its
chat in the panel beside the page, on its Chat tab, as the Desk does; each
also has a Chat link beside Trace or Open in terminal. Same on the phone.

The hub composes it (`GET /api/project/page?id=`, hub/server/projectpage.mjs):
the clients draw it.

## What moves where

| Was | Now |
|---|---|
| The Mac Desk's projects column (All projects, the projects with their status, Idle, Quiet) and its Talk row | the sidebar: pages on top, projects grouped under them, Settings at the foot |
| The Desk's switcher "All projects" and the Board button | the page's name in the top bar; the terminal through Open in terminal, Trace and Shift+Cmd+E |
| A project picked in the Desk's column (the Desk filtered to it) | the project's page |
| Plans (a page of its own, Mac sidebar, phone Pages, the board's tab) | gone as a page: a plan is the steps of a piece of work; the accepted ones are the project page's Done, the running ones its Moving |
| Objectives (the board's view, the phone's Pages, Board) | a section of each project page |
| Decisions (the Mac's sidebar row and page) | Rules: the decisions merged with the rules, Undo in place |
| Ideas (a board of lanes) | Ideas tied to Talk: From Talk (new work, still open, each linking to its Talk reply), Your ideas (Talk it through, Make it work, the Idea, Talk, Work strip), Became work |
| The phone's bottom bar Desk, Projects, Ideas, Rules, Ship, Pages | Desk, Talk, Ideas, More |
| The phone's Projects home | All N, from the Desk's strip of projects |
| Ship, Pages | kept as they are, under the new sidebar (Mac) and in More (phone) |

## Routes kept

Every old way into a retired page still lands somewhere that shows it:

- Mac `plan:<project>` (a sidebar or panel link, a page's plan row, the
  Desk's plan link): the project's page, its piece of work for that plan
  opened in the panel.
- Mac page key `plans`: the Desk. `objectives`: the project page of the
  project used last, else the Desk.
- Mac `decisions`: Rules, on Decisions.
- Phone and browser `#/plan/<project>`: the project's page; `#/plans`,
  `#/objectives`: the Desk; `#/projects`: All N.
- `newplan:<project>` (New work's full plan) stays: it is New work's form,
  not a page.

## Ways into a project on the phone

The maintainer, 2026-12-06, after updating the phone app from 0.1.78 to
0.1.132 on Android: it reopened on the old project view (Projects with its
chips, notes-app's strip with Context, Hand off now, Show on Mac, Working
now, New session and its assistant picker, the Live screen with Move to
Ravenry). 0.1.78 had left the board on its old route and the update brought
it back. The rule: no route on the phone shows the old project view. At
phone width (700 px or less, `phoneNav` in hub/public/app.js) it is never
drawn: a project always opens its page on the Desk
(`#/desk/project/<id>`, the picture A-project-phone.png), and Projects
(`#/projects`) is All N, the list of projects (their chips, the idle ones
behind the idle chip's sheet), none of them marked as chosen. The wide
board in a browser keeps its old view for Open on: Projects. The iPad never
shows it, held either way (The iPad, below).

What 0.1.78's board wrote or was sent (its app.js, `git show
c1902522:hub/public/app.js`), and where each lands now on the phone, cold
(the app opened or reloaded on it) and while open:

| Address | Who wrote it | Lands on |
|---|---|---|
| `#<project>` | `select()`, a new project, a session joining a project, Move or Continue landing, the openOn pick; the app's saved page keeps it | the project's page; with Projects stored as the last view (0.1.78's own state) too |
| `#<project>/<session>` | an alert's link (hub/server/alerts.mjs `sessionUrl`, still sent) | the project's page, that session's chat over it once the board has it (by its Claude session id or its tab; not there in 30 s, the page alone) |
| `#/projects/<project>` | none in 0.1.78; a typed or guessed address | the project's page |
| `?p=<project>` | a link with the project as a query | the project's page |
| `#/projects` | the Projects view of 0.1.78's bottom bar | All N |
| no address, last view `projects` stored | 0.1.78's home was Projects | the Desk (the phone's home); a new phone with nothing stored, the Desk |
| `#/plan/<project>`, `#/plans`, `#/objectives` | 0.1.78's plan and objectives pages | as Routes kept says |

Every way in inside the app goes through the same place: `select(id)`
(All N's chips and its idle sheet's rows, Search's projects, the keyboard's
row moves, a `data-goto` link) and the other paths that set the old view's
project (a session started from New session, `psLanded`; a project made
from New project; a session added to a project; the plan's back path, which
retired `plan` makes unreachable) open the project's page
(`openProjectPage`). Back from a Live screen, a Trace, a proof or a chat
opened over a project's page keeps the page's address.

The old project view on the phone, each of its parts and where it is now:

| The old view gave | Where it is now | Check |
|---|---|---|
| Context (the meter, the hand-off line) and Memory of the session shown | a session's sheet: its row's "..." on the project page, or the "..." in its Live screen's and its chat's bar (a session the page does not list, one just started, is reached there) | `nav-web-check` pp_session_sheet_has_the_old_views_controls |
| Hand off now, Start fresh session, Retry, Copy command, and the hand-off's card | the same sheet (the hand-off for that session) | the same |
| Show on Mac (Open in the session's terminal) | the same sheet | `sessions-web-check` show_on_mac |
| Move to Ravenry for a session in another terminal (cmux), its wait, Keep it in Ravenry or in cmux when open in both | the same sheet (the band as the Live screen card had it) | `sessions-web-check` move_band_words, waiting_band, move_band_at_rest, also_open_band |
| The Live screen (Tap to expand) | the row's Terminal, and Live screen in the sheet: the Desk's Live screen (docs/PHONE.md), at now and following, Back to now when scrolled up | `nav-web-check` route_hash_project; `phone-back-test`; `live-screen-test` (webkit 390, chromium 412) |
| On the Live screen: a tap opens a web link (plain or OSC 8), a tap on a file's path copies it ringing green, words selected hold it still with Held on its top line, Copy flashes Copied in place, Select All selects the screen only (TERM-021, TERM-028) | the Desk's Live screen, the same (the text read carries the pane's OSC 8 links) | `phone-links-test` |
| The Live card's full screen with the message box and key bar, its freshness chip (Slow, Not updating), its default height, code copied from it, a Claude menu's rows tapped in it | retire on the phone, as the trace picture B settled (2026-11-28): the Live screen is read only, Keys for a Ravenry pane; words go in the session's chat (its code copies with a tap), a dialog is a call on the Desk; the board in a browser keeps them | `live-screen-test` (chromium 1440) |
| A watch-only session's Live card ("Watch only", why) | its Live screen says why it shows nothing | `iterm-mode-test` |
| Where the app opens (NAV-009: the session used last) | the Desk, the phone's home in the navigation picture A; a project opened from All N still tells the hub, which the Mac's next window opens on | `phone-e2e` openOnSection (by reading) |
| The "sessions were running before the restart" card (SESS-053) | A call in Your calls, first (the restart picture C): "Restart · 4 stopped", what stopped on one line, Resume all 4 and Review, the whole card as a sheet on the phone and in the panel on the Mac; answered, its answered line ("Resuming 2 of 4", then "All 4 back"); the Mac comes to the Desk for it whatever Open on says, never a Start page framed | `restart-web-check`, `sidetest --screen restart`, flow `restart-call-on-desk` |
| Working now, its reason line | the session's row: its dot, its verb and newest line | `project-web-check` |
| New session (the project picked) with the assistant cards and model | New session on the project page, under its pills; started, its Live screen over the page | `nav-web-check` pp_new_session_opens_its_form, new_session_lands_on_project_page; `sessions-web-check` project_page_picks_its_project, live_screen_and_toast, back_from_live_to_its_project_page |
| New sessions: the project's assistant switch and its model menu | the same place, the switch the width of the line | `nav-web-check` pp_new_session_and_assistant_switch |
| New plan (the plan card), Open the draft | New work on the project page (the planning page, its draft kept) | by reading `ppToolsHtml` |
| The plan's card, its steps, its gate | Moving's card; a gate is a call in Waiting on you | `project-web-check` |
| Objectives | the page's Objectives | `project-web-check` |
| The answer card (a question, a permission, a pick, quick answers) | Waiting on you, answered in place or in the session's chat | `desk-web-check` |
| The composer: words to the session, attach | the session's chat box | `desk-chat-check` |
| The composer's New session switch | New session (above) | as above |
| Add as note, Notes | translate: Ideas (an idea names its project), Talk about it | by reading |
| Sessions (choose which one the view shows) | Sessions as Trace, one row each with Chat, Terminal and "..." | `project-web-check` |
| Hand-backs (the brief's hand-off entries) | the session's chat holds what it handed back; the brief whole on the page | `nav-web-check` pp_brief_opens_whole_in_place |
| Write the brief (no brief yet) | the brief card says there is none, with Draft it in Talk (as on the Mac) | `nav-web-check` pp_talk_about_it_and_draft_the_brief |
| Revive from the brief | an idle page's Talk about it (as on the Mac), and its Last conversation | the same |
| Open the brief (it used to open this view) | the brief whole in its card, Show less folds it | `nav-web-check` pp_brief_opens_whole_in_place, pp_brief_folds_again |
| Pictures and the gallery (PANEL-007) | the project's page, Pictures (the same card, a tap opens the gallery); and the chat: the pictures a reply names, a pick's pictures, the files sent and made | `gallery-card-test`, `gallery-test` (phone); `desk-chat-check` attach_*, `chat-calls-web-check` pick_answered_* |
| Last conversation (an idle project with no session): Continue this conversation, Move to Ravenry, New session here | the project page, under its pills; Continue or Move opens the session's Live screen over it | `sessions-web-check` last_conversation_card, continue_*, still_open_in_iterm2, move_last_* |
| Not in a project: Add to a project, New project from this folder | that session's page, under its pills | by reading `ppToolsHtml` |
| The breadcrumb, the folder and stage, Shared folder | retire on the phone: the head names the project; the folder opens in Finder on the Mac only | n/a |

The Mac, updated from 0.1.78: 0.1.78 had no Open on, so its settings.json
holds no `openOn`, and the window opens on the Desk; the first setting
changed writes the file back with `openOn: desk` (every key is written with
its value), the same. A Mac's last front session (`frontSession`) opens as
its chat beside the Desk. So an upgrading tester's Open on is the Desk;
only one who picks Open on: Projects gets the old window. Board.json holds
the hub's port, not a page. Check: `sidetest --screen home`
home_upgraded_from_0_1_78_opens_on_desk (a settings.json as 0.1.78 wrote
it, read, changed, read again).

## The iPad

Picked 2026-12-08 by the maintainer, on the pick card "Which layout for the
iPad?" (A: the Mac carried over, B: the phone widened, C: lanes): "Mac
carried over on landscape, and phone on portrait". The pictures:
ipad-A-desk-sideways.png, ipad-A-project-sideways.png and board-A.png of
that round. The rule goes by how the iPad is held, not by its size:

- **Sideways** (any iPad, the 11-inch and the 13-inch alike): the Mac's Desk
  carried over. The sidebar (Desk, Talk, Ideas, Rules, Ship, Pages with
  their counts as the Mac counts them; the projects grouped Needs you with
  their calls, Working, Waiting on others, Idle folded under its head; New
  project; This iPad and the ··· menu, the theme and Settings, at its foot),
  the top bar (the page's name, "a project" after a project's, the
  connection chip, the plan usage's tightest window, N working, the calls
  that wait, New work), the page in the middle (the Desk, a project's page
  with its brief and objectives in a column beside the rest, Talk, Ideas,
  Rules, Ship, Pages, a proof, a call alone, the day's Activity) and a
  session as the panel on the right: its Chat, its Live screen (read only)
  and its Trace as tabs, its model, its ··· sheet, Close, the context on
  Chat, the box at its foot. The Desk stays beside the panel, its cards
  answered in place, and at the chat's foot as on the phone.
- **Upright** (any iPad, the 13-inch too), **in Split View and in Slide
  Over**: the phone's board exactly as the phone draws it (bottom bar Desk,
  Talk, Ideas, More), in a centred column of 700 pt at most.

The app gives the board the whole width only sideways (apps/ios
`BoardController.width`: a room wider than tall, from 1000 pt), and only to
a board whose page says it draws the Mac's Desk carried over (An older Mac,
below); else the column. The board draws the Mac's Desk carried over when
it is told it is on an iPad (`html[data-form=ipad]`, the app's layer) and
has more than the phone's 700 px (`padA` in hub/public/app.js;
hub/public/pad-view.js draws the sidebar, the top bar and the panel's head;
the rest is the phone's own desk-view.js). A rotation or a Split View switches live, the same page:
what was open stays open (a session's chat as the panel or as the phone's
page over the Desk, a project's page, Talk, a page), the Desk where it was
scrolled. The app tells the board its form a moment after the board's first
draw: a board that drew the browser's wide board first moves to the Desk
carried over then, a project's old address (`#<project>`) to its page,
Projects, More and Search to the Desk.

A browser on a computer keeps its own wide board (and Open on: Projects its
old view); the Android app on a tablet keeps the phone board at the
tablet's width.

**An older Mac** (2026-12-08, an iPad on 0.1.138 paired with a Mac on
0.1.136: "iPad TestFlight uses same design for both orientation (phone) and
no way to leave chat on landscape"). The board is the Mac's: an iPad app
newer than its Mac gets the Mac's older board, which has no Mac's Desk
carried over. Given the whole width sideways, such a board drew its old wide
board, and there a session's chat opens at its foot under a head (Back to
the Desk) and a top bar (the Desk tab) that are not sticky: a long chat
scrolls both off the screen and leaves only the box. So the app gives the
board the whole width sideways only when the board says, before it draws,
that it draws the Mac's Desk carried over:

- The board's page says it: hub/public/index.html has `<meta
  name="ravenry-board" content="ipad-desk">` (words added to that list as
  boards learn more, never taken out). The 0.1.138 board, which came before
  the meta, is known by its sidebar (`id="ipd-side"`).
- The app reads it in the page as it serves it (apps/ios `SchemeHandler`
  `drawsPadDesk`, at every load: a Mac updated with the page open loads the
  page again) and lays the board out by it (`BoardController.width`'s
  `desk`).
- A board that does not say it (0.1.137 and before) stays in the phone's
  column of 700 pt sideways too, where Back stays in the phone's bar and the
  bottom bar's Desk is on the screen; upright, Split View and Slide Over are
  the column already. It gets the new layout once the Mac is updated.

Covered by ipad-nav-check (the 0.1.136 and 0.1.137 boards from git, in the
column sideways on both sizes and upright, a long chat left by Back; this
board's long chat left by the panel's X sideways and by Back upright),
`LayoutTests` (the rule, and what each board's page says) and ios-e2e
`--pad-boards` test9m (the app on an iPad simulator with each board swapped
in, both ways held, and a chat turned sideways).

Where each part of the wide board the iPad drew up to now went:

| The old wide board on an iPad | Sideways | Upright, Split View |
|---|---|---|
| Its tabs: Desk, Projects, Ideas, Rules, Ship, a page's own | the sidebar: Desk, Ideas, Rules, Ship, Pages (each page in Pages); Projects is the sidebar's projects | the bottom bar: Desk, Ideas, More (Rules, Ship, Pages) |
| The Desk's Talk row | the sidebar's Talk, with the lead's model | the bottom bar's Talk |
| The connection chip beside the name | the top bar, beside the page's name | the phone's top bar |
| This iPad, the theme, Settings among its tools | the sidebar's foot: This iPad, and ··· (the theme, This iPad, Settings) | More |
| New project among its tools | the sidebar's New project; New work's menu (New session, New project) | the top bar's + |
| The projects' list beside the open project, Idle folded | the sidebar's projects, grouped, Idle folded with its count | the Desk's strip of projects, All N |
| The old project view: its sessions, the Live screen with its keys, the message box, New session, Hand off now, Show on Mac | the project's page in the middle (Moving, Sessions as Trace, Objectives, Brief, Done, New work, New session and the assistant they start with); a session's Chat, Live screen (read only) and Trace in the panel; its ··· sheet (context, memory, Hand off now, Move to Ravenry) | the phone's project page and a session's pages |
| The memory readout and its Sessions page | a session's memory in its ··· sheet, as on the phone | the same |
| The Desk in two columns, its count chips, the strip of projects, the plan usage line | the Desk in the middle, two columns with no panel and one beside it; N working and the calls as the top bar's chips; the plan usage as its chip (the sheet on a tap); Updates beside Your calls | the phone's Desk |
| A card answered on the Desk, in a chat, a call alone, a proof, the restart call | the same cards, in the middle or at the chat's foot in the panel | the same |
| Search (the phone's) | the sidebar lists every project and page | the top bar's Search |

Covered by apps/phone/tools/ipad-nav-check.mjs (the board in WebKit at the
iPad's widths, the app's width rule applied) and the iOS app's
`LayoutTests` (the rule) and ios-e2e test9c (the real app turned).

## Steps

Each step is committed and checked before the next; the maintainer's daily flow (his
terminal tabs and sessions one press away, the old view through Open on:
Projects) works at every commit.

1. **Mac: the Desk home, the sidebar and Open on.** The Desk's column
   becomes the sidebar (pages, projects grouped, New project, Settings and
   Open on); Ideas, Rules, Ship and Pages open under it; the top bar names
   the page; the window opens on the Desk unless Open on says Projects.
   Checks: `sidetest --screen home`.
2. **The project page, Mac and phone.** The hub's project page view; the
   Mac draws it under the sidebar, the phone as a page of its own; chat
   first on both. Checks: `sidetest --screen home` (project), the phone's
   `project-web-check`.
3. **The phone's bottom bar and More.** Desk, Talk, Ideas, More; the
   projects strip with All N. Checks: `nav-web-check`.
4. **Ideas tied to Talk.** Mac and phone. Checks: `sidetest --screen home`
   (ideas), `nav-web-check` (ideas).
5. **Rules with the decisions.** Mac and phone; Undo through the decisions
   ledger (`ravenry decisions`). Checks: `sidetest --screen home` (rules),
   `nav-web-check` (rules).
6. **Plans and Objectives retired.** Their rows and tabs go, the routes
   above redirect. Checks: the redirects on both.

The existing checks follow the map as each step moves a page.

### Step 4: Ideas tied to Talk

Drawn by the Desk on the Mac (`DeskIdeas.swift`, a page of the Desk's own
like the project page and Activity, never the Ideas page file) and by the
phone's board (`renderIdeas` in hub/public/app.js); the hub composes it
(`GET /api/ideas/page`, hub/server/deskpages.mjs):

- **From Talk**: what Talk found that waits here, new work not started and
  questions still open (neither struck nor parked), each with "From Talk:
  <model>'s reply at <time> ›", which opens Talk at that reply. Make it
  work: new work is started (Talk's Start it); an open question becomes a
  piece of work with no done-when in its project, started (`POST
  /api/talk/item` `work`; which project is asked when the question names
  none). Talk it through: Talk with its words in the box. Park: off the
  page, kept in what Talk kept (`park`).
- **Your ideas**: the project and age, the Idea, Talk, Work strip (Talk
  once the idea was taken into Talk), the idea and its line, its last
  mockup round with the one picked ringed. Talk it through (`POST
  /api/ideas/<id>/talk`: counted, Talk's box filled), Make it work (`POST
  /api/ideas/<id>/work`: a piece of work with no done-when in its project,
  started; which project asked first when it has none with a brief). A
  press opens the idea's own page; Parked ideas fold under "Parked · N".
- **Became work**: the pieces of work an idea or a talk became, each with
  how it stands; a press opens it on the Desk (the phone: its project's
  page).
- The sidebar's Ideas says "N from Talk" in Talk's purple, else the ideas'
  count; the phone's Ideas spot the same number.

Decided where the picture says nothing: Talk it through on an idea goes to
Talk (the lead), as on a Talk item, since the page is "Ideas tied to Talk";
the idea's own thread with its agent and its mockup rounds stays on the
idea's page, a press on the card. Make it work starts the piece of work at
once, as Talk's Start it does, rather than opening New work's planner: the
same on the Mac and the phone, which has no New work. The phone's cards
keep Park (the picture's phone cards show two buttons; Park is a third, so
nothing the Mac does is missing there).

Parity with the old Ideas page (the page file on the Mac, the lanes on the
phone, the hub's routes), each kept in the new view:

| Old behaviour | Where it is now | |
|---|---|---|
| Lanes Spark, Mockup, Greenlit, Parked with their counts (IDEA-001) | the strip on each card; Mockup and Greenlit a tag on the card; Parked folded under "Parked · N" with Bring it back | translated |
| Drag a card to another lane (Mac drag; phone drag) | Mac: the card's right-click menu, Move to Spark, Mockup, Greenlit, Parked; phone: the idea's Stage buttons | translated |
| A card's picture whole (IDEA-001) | the idea's own page; the card shows the last mockup round small | kept on the idea's page |
| Add idea (IDEA-002) | New idea in the head (Mac), the bar's + (phone): its name, a line, its project | kept |
| Brainstorm from a seed, the line while it runs, its error with Clear (IDEA-002, IDEA-009) | Brainstorm from a seed in the head (Mac), under the page's line (phone) | kept |
| A card opens its thread: talk with the agent, a mockup round, Greenlight, Park (IDEA-003) | a press on the card: the idea's own page in the Desk's main area, "‹ Ideas" at its head (Mac), the idea's view with Back (phone) | kept |
| Pick a mockup, stop a round (IDEA-004) | the idea's page; the card shows the round with its pick | kept |
| References and pictures (IDEA-005) | the idea's page; a picture pasted with the idea open (phone) | kept |
| A project from an idea (IDEA-006) | the idea's page, Promote to project | kept |
| Archive, Undo brings it back (IDEA-007) | Mac: the card's menu Archive, Undo in the band at the page's head (`POST /api/ideas/<id>/restore`); phone: Kill on the idea's view | kept |
| Kill, kept in the archive (IDEA-008) | the idea's page | kept |
| The idea's "‹ Ideas" | back to the Desk's Ideas when opened from them | kept |
| Ideas' count in the sidebar | "N from Talk", else the ideas' count | kept |

Checks: `hub/tools/deskpages-test.mjs`, `sidetest --screen home` ideas_* (and home_ideas_under_sidebar),
the phone's `nav-web-check` ideas_*, the flows ideas-desk-page,
ideas-talk-it-through and ideas-item-opens-in-desk.

### Step 5: Rules with the decisions

Drawn by the Desk on the Mac (`DeskRules.swift`, never the Rules page file
or the Decisions page) and by the phone's board (`renderRules` in
hub/public/app.js); the hub composes it (`GET /api/rules/page`,
hub/server/deskpages.mjs): what agents must follow, your rules and the
decisions you said, in one list.

- The head: Search (every word in a row's words), the project menu (All
  projects, then each project with a row: its rows and the ones for every
  project), Add a rule (a rule, written at the end of CLAUDE.md under
  "Added from the board" after a backup, `POST /api/rules/add`; or a
  decision in your words, `POST /api/decisions/add`). The phone: Search and
  + in its bar, the project menu beside the tabs.
- The tabs: All (every row, the replaced ones last; its count what holds
  and what waits for an answer), Rules, Decisions ("N hold"), Suggested,
  Replaced.
- A rule: its words, Rule, its scope, its file and heading; Edit in place
  (that line alone rewritten after a backup, only while it reads as shown,
  `POST /api/rules/edit`; the Mac's edit box also opens the file).
- A decision: its words, Decision, its project or Every project, when, who
  saved it, where it was said, how often agents read it, what it replaced;
  Edit in place (its words and project) and Undo: taken back through the
  ledger at once (`ravenry decisions`' own: Undo inside an agent's minute,
  Remove after it), crossed out in its place with Bring it back (the same
  words, project and scope written again, replacing what they replaced)
  until the page is left. A notice's Show lands on Rules, Decisions, that
  decision lit.
- Replaced: crossed out, with what replaced it and when.
- Suggested: what you said in several sessions (its own button, Add rule,
  Add to every project or Reword rule, opening what will be written in
  place, Save or Cancel; Not now) and the rules found in project memory
  (Every project, This project, Not a rule).

Decided where the picture says nothing: All lists what waits for an answer
first (the sidebar's "N new"), then the decisions, the rules, the replaced
ones last (the picture's list shows one; its "All 33" counts none); Undo needs no
ask, since Bring it back is beside it; the rules' "read N times" is left
out (nothing counts a rules file's reads, and the page says only what is
measured); decisions get Edit beside Undo (DEC-004 keeps it).

Parity with the old Rules page file, the Decisions page and the phone's
Rules, each kept in the new view:

| Old behaviour | Where it is now | |
|---|---|---|
| Your rules: each scope's CLAUDE.md beside its AGENTS.md, by heading (the page file's documents, the phone's columns) | a row a rule line: Rule, its scope, its file and heading | translated |
| A rules file opened (the document's Open) | the Mac's Edit box: Open the file | kept |
| Suggested: a repeat's Add rule, Add to every project or Reword rule, what will be written, Save, Cancel; Not now | the same buttons on its row, what will be written in place | kept |
| Reading your sessions for the first time; suggestions off | the Suggested tab's line | kept |
| From project memory, behind "N more" with Show: Every project, This project, Not a rule | Suggested rows of their own, the same three buttons | kept, unfolded |
| Decisions in the sidebar with the active count and the undo dot (DEC-001) | Rules' Decisions tab, "N hold"; Rules stays the Desk's only row for them | translated |
| The Decisions page: newest first, words, when, where, who, reads, replaced crossed out, what each replaced (DEC-002) | a decision's row, the Replaced tab | kept |
| The project menu, the search, Holds now, Replaced, All (DEC-002) | the project menu, Search, the tabs | kept |
| Add a decision (DEC-004) | Add a rule, A decision | kept |
| Edit: its words, project, what it is about (DEC-004) | Edit in place: its words and project (what it is about kept as it was) | kept |
| Remove, asked first (DEC-004) | Undo after the minute removes it, crossed out in place with Bring it back | translated |
| Undo inside an agent's minute (DEC-003) | Undo | kept |
| A notice's Show lights the decision (DEC-003) | Rules on Decisions, it lit (Mac and phone) | kept |
| The phone: no decisions | the phone's Rules has them, Undo, Edit, Bring it back | new |

Checks: `hub/tools/deskpages-test.mjs`, `sidetest --screen home` rules_*
(and home_rules_under_sidebar, route_decisions_lands_on_rules), `--screen
decisions` dec_desk_*, the phone's `nav-web-check` rules_*, the flows
rules-desk-page, rules-undo-a-decision, phone-rules-page and
phone-rules-undo-a-decision.

### Step 6: Plans and Objectives retired

A plan is a piece of work (Moving, its steps; Done once accepted) and an
objective a project's (its page's Objectives): their own pages go.

- The Mac: the foot's menu has no Plans or Objectives; a way in lands in
  the Desk (`Board.deskRoute`, taken by every `openPage` while Open on is
  Desk, by the Desk's own `showPage` and by `plan:` links): `plan:<project>`
  the project's page with its piece of work in the panel, `plans` the Desk,
  `objectives` the page of the project used last (else the Desk),
  `decisions` Rules on Decisions. `newplan:<project>` (New work's full
  plan) stays, inside the Desk's window.
- The phone and the browser: `#/plan/<project>` (and a plan's links, a
  gate's "Open the plan") the project's page; `#/plans` and `#/objectives`
  the Desk; `#/projects` All N; Pages lists no Objectives; the wide board's
  tabs have neither (`retiredView` in hub/public/app.js, at a cold start
  too).
- The old board's own window (Open on: Projects) keeps its pages until it
  is retired itself (Routes from the Desk, the last step).

The route check: `sidetest --screen home` route_* walks each sidebar page
and a project's row (route_sidebar_*), the routes kept (route_plan_*,
route_page_plans_the_desk, route_page_objectives_project_page,
route_page_decisions_rules, route_desk_page_key_*,
route_newplan_inside_the_desk, route_decisions_lands_on_rules) and the
routes from the Desk (route_trace_*, route_open_in_terminal_*,
route_pick_viewer_*, route_brief_*, route_board_page_*, route_new_project_*,
route_pick_session_anywhere_*, route_shift_cmd_e_*,
route_sidebar_press_unframes, route_idea_page_*, route_updates_activity),
each landing inside the Desk's window (its sidebar and top bar the Desk's,
the board's own sidebar and panel hidden, never a retired page);
`nav-web-check` route_hash_* walks every address (the retired ones, each
bottom bar spot, More's pages, a project's page, Talk) and
route_cold_* opens the retired ones cold.

## Carried over from the old view

The maintainer, 2026-12-01: "Idle projects should be collapse. Dont make me
give all the same feedbacks I already gave on the old version", then on the
sweep's list: ""New session" "Write the brief" don't forget the reason why we
made a new version". The Desk exists for the direction (the main repo's
docs/DIRECTION.md): the person manages pieces of work, not sessions
(sessions, tabs and hand-offs are allocated behind a piece of work); intent
is an outcome, done-when and limits; decisions are a queue; evidence comes
from the checker; the terminal is Trace, the black box; Talk is where
exploration happens. So the old view's behaviours are not ported one for
one. Each is kept where it still serves that model, translated into it, or
retired to Trace. Keyboard and behaviour parity (Cmd+W, Esc, the idle fold,
the counts, the sidebar, nothing leaving the Desk) is kept as it was.

| Behaviour (row, decision) | Keep, translate, retire: why | Mac, the Desk | Phone | Check |
|---|---|---|---|---|
| Idle folds: folded by default, "Idle ›" with its count, a press opens and folds for that launch only (every launch starts folded), open with no chevron when all are idle, the project shown keeps its line (SESS-049) | keep: how the list reads, not the session model | the sidebar's Idle head, the same choice as the board's sidebar, never saved | the strip shows only the projects with calls and at work; All N is the old list with its own idle sheet | `sidetest --screen idlefold` deskIdleFold (desk_idle_*), `--screen home` home_idle_folded_first; `phone-back-test` Idle sheet |
| Undated idle projects listed last, never "now" (2026-11-30) | keep | the Idle group sorts an unknown time last and says nothing for it (DeskSide.swift) | the old list | `--screen idlefold` idle_no_time_*; `--screen desk` desk_projects_order |
| Needs you, Working, Waiting on others, Idle, the most first (SESS-001, SESS-002) | keep | the sidebar's groups, Waiting on others its own | the strip: needs you, then working | `--screen desk` desk_projects_order, desk_project_groups_are_the_sidebars; `nav-web-check` desk_strip_of_projects |
| Empty sections not drawn, no count at 0 (DESK, 2026-11-30) | keep | a group with nothing in it is not drawn | the strip with nothing in it shows only All N | `--screen desk` desk_empty_sections_not_drawn; `desk-web-check` zero_sections_and_chips_not_drawn |
| Counts are the calls shown (DESK-006) | keep: decisions are one queue, counted once | the Desk row's count, a project's count and the top bar's are `shownCalls` | the strip's count is the Desk's calls of that project | `--screen desk` desk_needs_you_count_is_the_boards; `nav-web-check` desk_strip_of_projects |
| The project name is the headline, the title grey under it (decision 2026-11-28) | keep | the project page's head is the project; its Moving cards and rows the work and session under it | the same | `--screen desk` desk_project_leads_*; `project-web-check` |
| One press opens what a row stands for (SESS-005) | keep | a project row opens its page; a session row its chat (chat first) | a chip opens the page; a session row its chat | `--screen home` pp_*; `project-web-check` |
| An idle project on one line (SESS-004) | keep | one line with how long | the old list | `--screen home` home_side_project_words |
| A row's right-click menu (SESS-030) | keep, its items translated: Open, Open the brief, New work in it, Open in terminal (Trace) | a project row's menu | n/a | `--screen home` home_project_row_menu |
| A project on another machine says where it runs (SESS-034) | keep | its row's tooltip "Runs on <machine>" | the old list | by reading DeskSide.swift (no remote project in the fixtures) |
| The list's last row is New project (SESS-033) | keep | New project, the list's last row | the + on the Desk's bar | `--screen home` home_side_new_project |
| Empty state with New project (SESS-032) | keep | the board's words over New project | the Desk's own | by reading DeskSide.swift |
| The memory line opens Sessions (SESS-027) | keep as a budget (the direction keeps budgets visible) | the foot's menu, "Sessions and memory · Claude 2.8 GB" | More, the old list's chip | `--screen home` home_foot_menu |
| Settings, the phone, Alerts, Learn, Machines at the foot | keep | the foot: Settings, the phone (its card over the Desk above it, lit while open), the menu with the rest, Machines' dot | More | `--screen home` home_foot_three_controls, home_foot_phone_opens_card, home_foot_menu, home_foot_menu_learn; `nav-web-check` more_* |
| Decisions (the sidebar's row) | translate: the decisions are Rules' (step 5) | Rules, on Decisions | Rules, on Decisions | `--screen home` home_foot_menu, route_decisions_lands_on_rules; `nav-web-check` rules_* |
| Plans and Objectives (the sidebar's rows) | translate: a plan is a piece of work (Moving, its steps), an objective a project's (the project page); retired in step 6, their ways in redirect (Routes kept) | the project page | the project page | `--screen home` home_foot_menu_no_plans_objectives, route_*; `nav-web-check` route_* |
| The pages never scroll away | keep | pinned; only the projects scroll | the bottom bar | `--screen home` home_side_pages_pinned |
| The sidebar folds (Cmd+Ctrl+S) and its width drags (NAV-007) | keep the fold (Ctrl+Cmd+S folds the Desk's own sidebar); its width stays fixed. Never folded by itself: a panel too wide for the window lies over the main column | Ctrl+Cmd+S | n/a | `--screen home` gap_ctrl_cmd_s_*, gap_900_panel_keeps_the_sidebar |
| Talk from a row at the top of the phone Desk (decision 2026-11-29) | translate: Talk is a page of its own (picture A) | Talk in the sidebar | the bottom bar's Talk | `desk-talk-check` talk_in_the_bottom_bar |
| **The old project view** | | | | |
| New session here | translate: New work in <project> (an outcome and its done-when; its session is started behind it) | the project page's head: New work | the same | `--screen home` pp_head |
| Continue the last conversation, Revive from the brief | translate: a piece of work continues from its own card (Continue, Steer in its chat); a session that is no piece of work answers in its chat; to think about where the project goes next, Talk about it | the project page: each session's Chat, each work's Steer; Talk about <project> on an idle page | the same | `--screen home` pp_talk_about_it |
| Write the brief (no brief yet) | translate: the project's intent is drafted with the Talk lead (Talk about <project>, asked to draft the brief), or comes from New work's outcome; never a prompt typed into a session | the brief card says it has none, with Draft it in Talk | the same | `--screen home` pp_no_brief_draft_in_talk |
| The folder over the name opens in Finder (SESS-046) | keep: the project's files, not session plumbing | the folder under the name is a link | n/a | `--screen home` pp_folder_opens_finder |
| An idle project's page | translate: what was accepted, its sessions and Talk about it, never empty | the done work, the sessions, New work and Talk about it | the same | `--screen home` pp_idle_page |
| **The old session panel** (beside a session on the board) | | | | |
| Hand off now, Close session (SESS-025, SESS-020) | keep: allocating the session behind a piece of work is still the person's call when it is stuck or done | the session panel's Working tab foot | Hand off now in the session's sheet (its row's "...", Ways into a project on the phone) | `--screen home` pp_panel_hand_off_close; `nav-web-check` pp_session_sheet_has_the_old_views_controls |
| The latest picture and Gallery (PANEL-007) | keep as evidence: what the work shows, opened large | Back to you cards show the pictures a reply names; the panel's Working tab its latest picture | Back to you cards and the session's chat | `--screen home` home_back_card_picture |
| Files changed, Review and Merge (worktree) | translate: accepting a piece of work (Ready's Accept with its proofs and changes) | Ready on the Desk and the project page | Accept | `--screen desk` (Accept) |
| Open the plan | translate: the piece of work is the plan (its card, its steps) | Moving's card and its panel | the same | `--screen home` pp_moving_card |
| A plan's card, gate and New plan (PANEL-008) | translate: Moving with its steps; New work; the gate is a call on the page | the same | the same | `--screen home` pp_moving_card |
| Pin a session to the tabs (SESS-012) | retire: session plumbing; Trace keeps it | Trace (Open in terminal) | n/a | n/a |
| This session (hooks, skill: Set up, Install) | retire to Settings and Trace: set once, not per piece of work | Settings; Trace | n/a | n/a |
| Who can type here, Typed here | retire to Trace: who types into a pane is the black box's | Trace | n/a | n/a |
| Move here | retire to Trace: moving a session between hosts is plumbing | Trace | n/a | n/a |

## Routes from the Desk

The maintainer, 2026-12-01: "opening an image opens the old app... You give
me half done work, this is not a usable product" and "It should be one
coherent app". Nothing the Desk opens leaves its window: it shows in the
Desk's main area, the Desk's top bar and sidebar staying (the Desk frames
the board's sheet: `Board.openFramed`, `RootView.deskHole`), with
"‹ <where it came from>" at its head (Cmd+[ too); the board's own sidebar
and panel are never shown while Open on is Desk. A press in the Desk's
sidebar goes back to the Desk's own pages.

| Route | Opens now | Back | Check (`sidetest --screen home`) |
|---|---|---|---|
| Trace (the Desk's bar, a piece of work's Trace, a project's Trace) | the project's sessions as tabs with their splits in the main area; its head: ‹ the project, the work or session with its line, Chat, Working, Steer (the trace picture A); Esc stays with the terminal | ‹ or Cmd+[: where it came from | route_trace_bar_*, route_trace_work_*, route_trace_cmd_bracket_* |
| Open in terminal (the project page's head, a session row) | the same, on that session's tab | the same | route_open_in_terminal_* |
| The pick viewer (a card's pictures large, A/B/C, Circle a part, Pick) | in the main area, "‹ Back to the Desk" at its head | its head's link, Close | route_pick_viewer_* |
| The brief (Open the brief, a project's menu) | in the main area | its head's link | route_brief_* |
| A plan (a work's plan link, `plan:<project>`) | the project's page, its piece of work in the panel (step 6) | the sidebar, Esc | route_plan_project_page_its_work, route_plan_link_project_page |
| Learn, Machines, Alerts, Sessions and memory (the foot's menu) | in the main area | its head's link | route_board_page_* |
| Decisions (`decisions`, a notice's Show) | Rules, on Decisions (step 5), the one lit | the sidebar | route_decisions_lands_on_rules |
| New project (the sidebar, a project's menu) | in the main area | its Close | route_new_project_* |
| A session picked from anywhere (a toast's Show, a notification, a link) | in the main area, as Trace | ‹ | route_pick_session_anywhere_* |
| Shift+Cmd+E | between the Desk and what it frames | Shift+Cmd+E | route_shift_cmd_e_* |
| Updates (the Desk's head; Check for Updates) | the day's Activity in the Desk's place, drawn by the Desk (never a page file): the top bar says Activity, the Desk row stays lit, Pages does not | its head's ‹ Desk, Esc, Cmd+[, Cmd+W | `--screen notices` and `--screen nav` *_activity_* |
| A page's items (Ideas, Rules, Ship, Pages) | Ideas drawn by the Desk (step 4), Rules, Ship and Pages under the sidebar (Board.deskFiles); what an item opens (an idea, a plan, a session) in the main area | its head's link ("‹ Ideas") | home_*_under_sidebar, ideas_card_opens_its_page_inside_the_desk |
| Settings | its own window, as before | its close | home_foot_opens_behavior |
| A press in the sidebar while it frames | the Desk's own page | n/a | route_sidebar_press_unframes |

Last step, after every row above and the carried-over table hold: Open on:
Projects and the board's own window are retired; the Desk is the only shell
(the condition: `sidetest --screen home`, `--screen desk`, `--screen
idlefold` and the phone checks pass with Open on: Desk, and the maintainer
has worked a full day on it without landing in the old window).

## The panel's tab: the one chosen last

2026-12-17: "projects without [a plan] show Chat and Last Reply and reopen on
the last tab selected. Projects with a plan like [one project] have Chat
and Details and always open on Details when clicking on the card". One rule
on the Mac: the side of the panel's switch the person pressed last (Chat, or
its other side: Working, Last reply, Details; `DeskView.tabChosen`) is where
every row of Working and Idle opens its panel, a piece of work's row and a
session's alike, opened anew or moved from another row. A piece of work's
row on Chat opens its worker's chat (with Details beside it), on its other
side its Details. A call's, a Back to you card's and a gate's press, and
Open its chat, open where they always did and leave the choice as it is.
The phone opens every row on its chat, a plan or not, as before. Check:
`sidetest --screen desk` desk_tab_*.

## One session, one row in Working

2026-12-17: "[One project] appears twice". A plan with no live session of
its own, in a project with a live session, is drawn inside that session's
row (the hub's `drivenBy`, docs/FEATURES.md DESK-044): a line under the
row's title with the plan mark, the plan's title and its step (or what it
waits on). A press on that line opens that plan: on the Mac its panel
(Details, its Chat the driving session's), on the phone its project's page.
Working's count counts rows. In a project with no live session, the plan
keeps its own row.

Working holds only what works (2026-12-28). The hub says where each
unfinished plan goes (`desk.plans`, hub/server/works.mjs deskView): `work`
while its session works or is starting; `idle` or `stale` (idle for days) at
rest, drawn under Idle with its step; `you` or `wait` when its session is
already on the Desk there, so it is in neither. The phone's Idle is folded to
its head, as Done today. Both sections: the last to move first. Checks:
`works-test`, `working-order-test`, desk_working_order; and for driven plans
`sidetest --screen desk` desk_driven_*, `desk-web-check`
driven_plan_*.

## The Desk's column holds its place

2026-12-08, found while fixing a flaky flow check (3139ec81): a session
handed back while a pick was being read, its Back to you card arrived at the
top of Your calls and pushed the pick 265 points down, under the Trace bar,
out of sight. Every draw of the Desk kept the column's scroll offset, never
what was at it.

The rule, the same on the Mac's Desk column (`DeskView.holdPlace`) and the
board's Desk on the phone, the iPad held sideways and a browser (`app.js`
`deskHoldPlace`), at each draw of the page that was already shown:

- **Scrolled down**: what the person reads stays where it is on the screen,
  whatever arrives, goes or grows above it (a new call, a Back to you, a card
  answered, a card folding under "Seen, still waiting" or opened again, a
  notice's band, the cards growing taller as a panel narrows the column).
  What holds: the card with the keyboard, else the card under the mouse
  pointer, else the first card whose top is in sight; one answered and gone
  gives its place to the next; a card taller than the screen, across its
  top, holds by its own top. A section's head never holds the place: it
  moves with what is above it.
- **At the column's very top**: what arrives above shows in place, as before
  (a new call just under Your calls' head, an answered line with its Undo),
  as long as every card that had most of it in sight (60%, the seen watch's
  measure of a card he can be reading) still has most of it in sight. When it
  would push one of them out, the column holds as when scrolled down: the
  new card arrives above, out of sight, and the counts say it (the Desk row,
  the top bar and the Dock on the Mac; the chip and the badge on the phone).
- **Another page**, or the Desk coming back from one, opens where it always
  did; the rule holds only from one draw of the same page to the next.

Why this rule: a card that moves while it is read loses the person's place,
turns a press into a press on another card, and, pushed out of sight, is
folded by the seen watch as left. A rule keyed on the card in the middle of
the screen alone was not enough: in the case that found it the column was at
its top and the pick sat at its foot, 74% in sight, below the middle; the
middle card would have stayed in sight while the pick left. The 60% is the
seen watch's own, so the cards the Desk already counts as being read are the
ones it keeps in sight. At the top with room, nothing read moves, and a new
call still shows where the eye is. Typing is never interrupted: the Desk is
not drawn while a key is fresh (the Mac's Typing hold, the phone's focused
field), and the box with the keyboard holds the place at the next draw. A
card folding because it was left never holds the place (it is leaving
sight); the first card still in sight does (`DeskSeen.swift` seenRefold, the
phone's `deskRefold`).

Checks: `flowcheck --only desk-holds-its-place` (the Mac: a call in the
middle of the column, its box with the keyboard, a new call then a Back to
you arriving above it, its question read every 300 ms, never more than 4
points from where it was); `apps/phone/tools/seen-web-check.mjs`
new_calls_above_keep_the_card_read_in_place (the phone at 412: two new calls
above the call read while he is at it, read every 100 ms, within 2 px). Still
for 5 s, the Desk then goes up to the new call by itself ("A call that
arrives above: up by itself" below).

### A call that arrives above: said on the pinned head

The maintainer's pick, 2026-12-08 (the new-above picture B: "the Your calls
head stays at the top while you are in your calls; its count goes to 6 and
says 1 new above; a click goes up"). Held in place, a call arriving above
the card read lands out of sight; the counts alone said it.

- **The head pinned**: once the column is scrolled past a section's head,
  that head stays at the column's top while its section is read: "Your
  calls · 6" with Updates at its right (the notifications picture A) while
  in Your calls, and read further down, Ready to accept, Being checked,
  Sent back, Moving, Waiting on others or Idle, whichever section the top
  of the screen is in. On the Mac the column starts under it (a bar in the
  window's colour, a line at its foot; nothing is drawn over a card); on the
  phone, the iPad held sideways and a browser it is the section's own head,
  sticky under the count chips (the iPad's top bar), a line under it once
  pinned.
- **The words**: a call that arrives while the column holds, its card's top
  above the screen's (under the pinned head), is said on the head pinned
  then, whichever section's it is, in the calls' colour: "1 new above ·
  notes-app ↑" (the project of the one call; on a phone "1 new above ↑"),
  "2 new above ↑" for more. Nothing floats: the words are part of the head.
- **Going up**: a press or a tap on them scrolls to the newest of those
  calls, its top just under the pinned head (the column at its top when that
  is where it lies). A call that came above is no longer said once it is in
  sight (its top on the screen, or the card across the whole screen) or below
  it, by that press or by a scroll; the words go with the last.
- Another page and back, the column opens where it always did: only what
  arrives while the Desk's column is shown is said.

Checks: `flowcheck --only desk-new-above-marker` (the Mac at 1440 x 900: a
call read mid-column, a call asked above it: "Your calls · N+1", "1 new
above", the call's project as its card says it, "↑" and Updates on the
pinned head's row; a press
brings the call into sight and the words go; read below Your calls, a call
asked above is said on that section's pinned head, a press goes up to it);
`apps/phone/tools/seen-web-check.mjs` new_above_* (the phone at 412 x 520:
"1 new above" then "2 new above" on Your calls' head pinned under the chips,
no project name at a phone's width, a tap brings the newest in sight under
the head and the words go); `apps/phone/tools/desk-web-check.mjs`
new_above_rides_on_the_section_head_read, new_above_tap_goes_up_from_below
(412 x 700: read in the right-hand column's first section, a call asked
above is said on that section's pinned head, a tap goes up to it);
`apps/phone/tools/ipad-nav-check.mjs` *_calls_head_pinned_under_the_top_bar
(sideways: Your calls' head with Updates held under the top bar).

### A call that arrives above: up by itself

The maintainer, 2026-12-16: "when a new card appears the desk doesnt scroll
back up, so I miss most cards because I don't see them". The words on the
pinned head were not enough: he did not see them either.

- **Still**: a call that arrives above, out of sight, brings the Desk up to
  it by itself, a short smooth scroll (0.35 s on the Mac), its card's top
  just under the pinned head, where a press on the words puts it.
- **Never from under him**: while the box with the keyboard holds words not
  sent, or a box in sight on the Desk's list does, or he scrolled, clicked,
  touched or typed on the Desk in the last 5 s, the Desk stays where it is
  (the column holds its place) and the words on the pinned head say the call
  meanwhile. Once he has been still 5 s, it goes up. An empty box with the
  keyboard holds nothing once he is still: a box keeps the keyboard until
  another takes it, so one pressed and left would hold the Desk for good (it
  keeps the keyboard; the box may go out of sight). A press or a tap on the
  words still goes up at once. A scroll, a click or a key during the scroll
  up stops it.
- **Only the list moves**: the panel beside (a chat, Trace, a call's card)
  keeps its own scroll; on the Mac only the Desk's column scrolls, on the
  phone and in a browser only the page.
- **Put away**: on the phone, the app in the background (or another tab
  shown) while a call came, the Desk shows its top when he is back.

Mac `DeskPin.swift` (upSoon, upGo; the wheel, a click or a key on the Desk
is his, heard as the app takes them: overriding the column's scrollWheel
turned its scrolling off), the board's `app.js` (deskUpSoon, deskUpWait). Checks: `flowcheck
--only desk-new-above-marker` (still 5 s, the new call in sight within 2 s,
the panel's words where they were; a key just pressed, the words on the
head and the read card still until 5 s after it, then up; the read card's
empty box pressed and left, up after 5 s, the box keeping the keyboard;
words typed in it and not sent, nothing moves for 7.5 s, a press on the
words goes up); `apps/phone/tools/desk-web-check.mjs` new_above_* and
back_from_the_background_shows_the_top (412 x 700: the same, an empty box
tapped and left, words typed then taken out, the app hidden while a call
came).

## Labels and controls

The maintainer, 2026-12-01: "nothing happens when I click on Opus", then "Is
it a button or not? If not why use the same style as the button next to
it?". On every Desk surface, Mac and phone, a control and a label never
share a style. Controls (Open its chat, Chat, Trace, Steer, Answer, Open in
terminal, Show) are the Desk's control style: the blue link (`RButton .link`
in "work", the phone's `.dk-lk`) or a button chip, with hover and a pointer.
Labels (the model, "for 1 min", step counts, ages) are plain secondary
metadata: grey ("tx3"), regular weight, no hover, joined with a dot as
"for 1 min · Opus". Checks: `sidetest --screen home`
home_model_label_not_a_control, `--screen desk` desk_chat_link_on_moving_line,
the phone's `nav-web-check` model_label_not_styled_as_a_control.

## Where it stands

- Step 1 done: the Mac's Desk home, sidebar and Open on (`sidetest --screen home`).
- Step 2 done: the project page on the Mac and the phone, chat first
  (`hub/tools/projectpage-test.mjs`, `sidetest --screen home` pp_*,
  `apps/phone/tools/project-web-check.mjs`). The phone reaches it by
  `#/desk/project/<id>` until step 3 gives the Desk its strip of projects.
- Review fixes done: the Mac sidebar's pages and foot pinned (only the
  projects scroll), the foot's menu (Learn Ravenry, Machines, Open on your
  phone, Alerts), Objectives on whole lines with aligned bars (Mac and
  phone), Chat on every session and piece of work on the phone.
- Step 3 done, the phone (`nav-web-check`, `desk-talk-check`, `seen-web-check`,
  `phone-back-test`, `phone-bar-test`, `desk-web-check`): the bottom bar Desk, Talk,
  Ideas, More (`renderPhoneNav`, `navSpot`); More a list of Rules, Ship,
  Pages, then the theme, This phone and Settings (the menu's items); Rules,
  Ship and Pages with a back arrow to More; Back from More, Projects and
  every top view lands on the Desk; the Desk's bar Search and +; the Desk's
  strip of projects (needs you with their calls, then working) with All N
  (`#/projects`) in place of its Talk row, Talk being the bar's; no focus
  ring after a touch, the keyboard's kept. The checks that tapped
  `[data-pnav="projects"]` or the Talk row moved with it.
- Done before step 3 (the maintainer's notes of 2026-12-01): idle projects
  folded under Idle on the Desk's sidebar, Mac and phone (`sidetest --screen
  idlefold`), the carried-over table above, every route from the Desk inside
  its window with Trace as in the trace picture A (`sidetest --screen home`
  route_*), and labels never styled as controls (the section above).
- The sweep of 2026-12-01 (22 gaps, its own pictures): every key and way in
  acts on the Desk (Cmd+W, Esc, a notification, the palette, Shift+Cmd+N,
  Show on Mac, Cmd+T, Cmd+1..9, Cmd+D, the tab keys), the sidebar stays at
  every width and folds only on Ctrl+Cmd+S, one count for the Desk and the
  Dock, the Trace bar counts the terminal's tabs, Plans and Objectives in the
  foot's menu until step 6, the session panel's "···" (Hand off now, Close
  session, Open in terminal), the project page's folder, Talk about it and
  Draft it in Talk, a Back to you card's pictures, the chat saying its
  question once, the sidebar's edge and fade, Answer at the row's edge, the
  asking dots, a page of your own going back to Pages (`sidetest --screen
  home` gap_*, pp_*, home_*). Left to the agents on them: the chat box's
  lines (6), the needs-you notice (9), and a file page's chrome under the
  sidebar (20, being reworked in FilePage.swift).
- Step 4 done: Ideas tied to Talk on the Mac and the phone (the section
  above), drawn by the Desk, never the page file.
- Step 5 done: Rules with the decisions on the Mac and the phone (the
  section above); the foot's menu no longer has Decisions, a way into them
  (`decisions`, a notice's Show) lands on Rules.
- Step 6 done: Plans and Objectives retired (the section below); every
  way in listed in Routes kept and Routes from the Desk walked by the route
  check, Mac and phone.
- Done after the update from 0.1.78 reopened the phone on the old project
  view (Ways into a project on the phone): every address and way in opens
  the project's page, All N is the list alone, the old view's controls
  live on the page and a session's sheet; a Mac updated from 0.1.78 opens
  on the Desk.
