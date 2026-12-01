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
- Steps 3 to 6 are next, in that order. The Desk on the phone still has its
  Talk row and the old bottom bar (Desk, Projects, Ideas, Rules, Ship,
  Pages) until step 3; the Mac's Ideas and Rules are their page files until
  steps 4 and 5; Plans and Objectives keep their pages until step 6.
