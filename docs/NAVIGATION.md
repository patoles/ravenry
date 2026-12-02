# Navigation: the Desk first (picture A)

Picked 2026-12-01 by the maintainer ("Yes, the whole map", then A). The pictures:
`docs/design/navigation/A-home-mac.png`, `A-project-mac.png`,
`A-ideas-mac.png`, `A-rules-mac.png`, their `-phone` twins and `sheet-A.png`
in the npm repo. B and C were not chosen. The direction behind it:
docs/DIRECTION.md in the npm repo (work, decisions, evidence).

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

## Carried over from the old view

The maintainer, 2026-12-01: "Idle projects should be collapse. Dont make me
give all the same feedbacks I already gave on the old version". Every
behaviour of the board's sidebar and its project view that the Desk's
sidebar and the project page replace, with where it lives now and how it is
checked. The board itself (Open on: Projects, Open in terminal, Trace) keeps
all of them as they were.

| Behaviour (row, decision) | Mac, the Desk | Phone | Check |
|---|---|---|---|
| Idle folds: folded by default, "Idle ›" with its count, a press opens and folds, kept for the next launch, open with no chevron when all are idle, the project shown keeps its line (SESS-049) | ported: the sidebar's Idle head, the same choice as the board's sidebar (`sidebarIdleOpen`) | the strip shows only the projects with calls and at work; All N is the old list with its own idle sheet | `sidetest --screen idlefold` deskIdleFold (desk_idle_*), `--screen home` home_idle_folded_first; `phone-back-test` Idle sheet |
| Undated idle projects listed last, never "now" (2026-11-30) | the Idle group sorts an unknown time last and says nothing for it (DeskSide.swift) | the old list | `--screen idlefold` idle_no_time_* (the board's sidebar); the Desk's order: `--screen desk` desk_projects_order |
| Needs you, Working, Waiting on others, Idle, the most first (SESS-001, SESS-002) | the sidebar's groups, Waiting on others its own | the strip: needs you, then working | `--screen desk` desk_projects_order, desk_project_groups_are_the_sidebars; `nav-web-check` desk_strip_of_projects |
| Empty sections not drawn, no count at 0 (DESK, 2026-11-30) | a group with nothing in it is not drawn | the strip with nothing in it shows only All N | `--screen desk` desk_empty_sections_not_drawn; `desk-web-check` zero_sections_and_chips_not_drawn |
| Counts are the calls shown (DESK-006) | the Desk row's count, a project's count and the top bar's are `shownCalls` | the strip's count is the Desk's calls of that project | `--screen desk` desk_needs_you_count_is_the_boards; `nav-web-check` desk_strip_of_projects |
| The project name is the headline, the title grey under it (decision 2026-11-28) | the project page's head is the project; its Moving cards and rows the work and session under it | the same | `--screen desk` desk_project_leads_*; `project-web-check` |
| One press opens what a row stands for (SESS-005) | a project row opens its page; a session row its chat (chat first) | a chip opens the page; a session row its chat | `--screen home` pp_*; `project-web-check` |
| An idle project on one line (SESS-004) | one line with how long | the old list | `--screen home` home_side_project_words |
| A row's right-click menu (SESS-030) | ported: a project row's menu (Open, Open the brief, Open in terminal, New work in it, Sessions and memory, New project) | n/a | `--screen home` home_project_row_menu |
| A project on another machine says where it runs (SESS-034) | ported: its row's tooltip "Runs on <machine>" | the old list | by reading DeskSide.swift (no remote project in the fixtures) |
| The list's last row is New project (SESS-033) | New project, the list's last row | the + on the Desk's bar | `--screen home` home_side_new_project |
| Empty state with New project (SESS-032) | ported: the board's words over New project | the Desk's own | by reading DeskSide.swift |
| The memory line opens Sessions (SESS-027) | ported: the foot's menu, "Sessions and memory · Claude 2.8 GB" | More, the old list's chip | `--screen home` home_foot_menu |
| Settings, the phone, Alerts, Learn, Machines at the foot | the foot: Settings and Open on, the menu with the rest, Machines' dot | More | `--screen home` home_foot_menu, home_foot_menu_learn; `nav-web-check` more_* |
| Decisions (the sidebar's row) | ported for now: the foot's menu; step 5 merges them into Rules | Rules, step 5 | `--screen home` home_foot_menu |
| The pages never scroll away | pinned; only the projects scroll | the bottom bar | `--screen home` home_side_pages_pinned |
| Pin, Hand off now, Close session (SESS-012, 025, 020) | on the board (Open in terminal) and the project page's chat panel | the old project view | `--screen desk` (the board's) |
| The latest picture and Gallery (PANEL-007) | on the board's project panel (Open in terminal) | the old project view | `--screen gallery` |
| A plan's card, gate and New plan (PANEL-008) | Moving with its steps; New work; the gate is a call on the page | the same | `--screen home` pp_moving_card |
| Talk from a row at the top of the phone Desk (decision 2026-11-29) | Talk in the sidebar | replaced by picture A (2026-12-01): Talk is the bottom bar's spot | `desk-talk-check` talk_in_the_bottom_bar |
| The sidebar folds (Cmd+Ctrl+S) and its width drags (NAV-007) | not ported: the Desk's sidebar folds by itself when the chat panel needs the room; the board's sidebar keeps both | n/a | `--screen desk` desk_fit_* |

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
| A plan (a work's plan link, `plan:<project>`) | in the main area (step 6: the project page) | its head's link | route_plan_* |
| Learn, Machines, Alerts, Sessions and memory, Decisions (the foot's menu) | in the main area | its head's link | route_board_page_* |
| New project (the sidebar, a project's menu) | in the main area | its Close | route_new_project_* |
| A session picked from anywhere (a toast's Show, a notification, a link) | in the main area, as Trace | ‹ | route_pick_session_anywhere_* |
| Shift+Cmd+E | between the Desk and what it frames | Shift+Cmd+E | route_shift_cmd_e_* |
| A page's items (Ideas, Rules, Ship, Pages) | under the sidebar already (Board.deskFiles); what an item opens (an idea, a plan, a session) in the main area | its head's link | home_*_under_sidebar |
| Settings | its own window, as before | its close | home_foot_opens_behavior |
| A press in the sidebar while it frames | the Desk's own page | n/a | route_sidebar_press_unframes |

Last step, after every row above and the carried-over table hold: Open on:
Projects and the board's own window are retired; the Desk is the only shell
(the condition: `sidetest --screen home`, `--screen desk`, `--screen
idlefold` and the phone checks pass with Open on: Desk, and the maintainer
has worked a full day on it without landing in the old window).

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
- Step 3's map for the phone (not started): the bottom bar Desk, Talk,
  Ideas, More (`renderPhoneNav`, `navSpot`); More a list of Rules, Ship,
  Pages, then the theme, This phone and Settings (the menu's items); Rules,
  Ship and Pages with a back arrow to More; Back from More, Projects and
  every top view lands on the Desk; the Desk's bar Search and +; the Desk's
  strip of projects (needs you with their calls, then working) with All N
  (`#/projects`) in place of its Talk row, Talk being the bar's. Its checks
  to move: `desk-talk-check` (the Talk row's checks become the Talk page's),
  `seen-web-check`, `demo-check`, `demo-sample`, `phone-e2e` (they tap
  `[data-pnav="projects"]`).
- Done before step 3 (the maintainer's notes of 2026-12-01): idle projects
  folded under Idle on the Desk's sidebar, Mac and phone (`sidetest --screen
  idlefold`), the carried-over table above, every route from the Desk inside
  its window with Trace as in the trace picture A (`sidetest --screen home`
  route_*), and labels never styled as controls (the section above).
- Steps 3 to 6 are next, in that order. The Desk on the phone still has its
  Talk row and the old bottom bar (Desk, Projects, Ideas, Rules, Ship,
  Pages) until step 3; the Mac's Ideas and Rules are their page files until
  steps 4 and 5; Plans and Objectives keep their pages until step 6.
