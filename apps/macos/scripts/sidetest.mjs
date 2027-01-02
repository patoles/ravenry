#!/usr/bin/env node
// The sidebar's and the panel's self-test (SelfTestBoard.swift), never on
// screen and never on the person's hub or daemon: a throwaway ravenryd
// (HOME, runtime and state folders in the repository's .tmp), the demo hub
// of the desktop's screenshots (apps/desktop/tools/demo-hub.mjs: five
// made-up projects, a fake cmux that refuses every write), then the app
// with its window off every screen on both (RAVENRY_HUB_URL). It adds the
// two arrivals the app waits on, prints a line a check, and leaves the
// pictures in OUT.
//
//   node scripts/sidetest.mjs [OUT]      (after scripts/build.sh)
//   node scripts/sidetest.mjs --screen brief [OUT]
//
// --screen start also gets the assistant registry, OpenCode third
// (RAVENRY_MAC_ASSISTANTS, SelfTestStart.swift screenStartThird).
//
// With --screen, one screen's checks only (SelfTestScreens.swift), on the
// demo hub with its running plan, its idea and the lighthouse project, whose
// brief has every shape a brief takes (LIGHTHOUSE_BRIEF below).
//
//   SIDETEST_OLD_RAVENRYD=PATH node scripts/sidetest.mjs --screen daemons [OUT]
//
// SIDETEST_HUB_DIR: the hub folder the demo board runs in place of the
// tree's hub/, run by the node running this script: a package's own
// (Contents/Resources/hub, with its Contents/MacOS/node), to check the app
// on the board as it ships.
//
// --screen strip: SIDETEST_FILM_CONTENT=PATH runs that zsh script in the
// filmstrip's picked-frame panes (SelfTestFilmPick.swift) in place of
// their own scrolling output (a replayed Claude tab, say).
//
// --screen daemons (SelfTestDaemons.swift): the window on two daemons, as
// after an update. An older ravenryd (PATH: a release's, 0.1.23 or later)
// runs with two shells, one busy, and the app starts on it with no
// --socket; at arrival 1 this tree's ravenryd, built as the desktop app's
// version (or SIDETEST_NEW_RAVENRYD), starts beside it with two shells of
// its own. Then the app is started again on both, and its report must list
// every shell of both as a tab, in the order the first run saved. A Claude
// stand-in runs mid-turn in a pane of the older daemon as recipe-box's
// session (it reports through that daemon's `ravenryd hook`; the demo hub
// follows the runtime folder, tells the person by this tree's ravenryd and
// lists the stand-in as the session's process); the
// panel's Move here goes to the hub's own move, which ends it and resumes
// the conversation with a stand-in launch command in a pane of the newer.
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startDemoHub, freePort } from '../../desktop/tools/demo-hub.mjs';
import { writeLedger, recordLive } from './decisions-fixture.mjs';
import { cardFixtures, boatPng } from './cards-fixture.mjs';
import { galleryPictures } from './gallery-fixture.mjs';
import { testApp } from './testapp.mjs';
import { pagesPrepare } from './pages-fixture.mjs';
import { sessbHub, sessbDriver, sessbSecond, sessbThird } from './sessb-fixture.mjs';
import { deskPrepare, deskStandIn, deskAgentResult, deskOneAgent, deskPrompts, deskReact, deskTyped, deskWorker, deskPickWords, chatCards, deskRecommended, deskUsage, DESK_QUIET, DESK_SESSIONS, PERF_SESSIONS, perfPrepare, perfCalls, perfTick } from './desk-fixture.mjs';
import { writeHub, writeEnv, writeArrive, trafficProxy } from './write-fixture.mjs';
import { deskProofs, deskProofAgain } from './proofs-fixture.mjs';
import { checkerStandIn, checkerRepo } from './checker-fixture.mjs';
import { talkStandIn } from './talk-fixture.mjs';
import { restartBoard } from './restart-fixture.mjs';
import { worktreeWork } from './worktree-fixture.mjs';
import { ACCEPT_SESSION, ACCEPT_PROJECT, FIXTURE_ENV, acceptPrepare } from './accept-fixture.mjs';
import { machineCard } from '../../../hub/server/machineview.mjs';
import { SHAPES, HOSTS, BUILDS } from '../../../hub/tools/machine-shapes.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAC = path.resolve(HERE, '..');
const REPO = path.resolve(MAC, '..', '..');
// RavenryMac from build.sh, Ravenry in the packaged app's test twin (scripts/package.mjs; testapp.mjs).
const { app: APP, exe: EXE } = testApp(process.env.SIDETEST_APP || path.join(MAC, 'build', 'RavenryMac.app'));
const argv = process.argv.slice(2);
const sAt = argv.indexOf('--screen');
const SCREEN = sAt >= 0 ? argv.splice(sAt, 2)[1] : null;
const tmp = fs.mkdtempSync(path.join(REPO, '.tmp', 'sidetest.'));
const OUT = path.resolve(argv[0] || tmp);
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const user = path.join(tmp, 'user'), run = path.join(tmp, 'run'), state = path.join(tmp, 'state');
for (const d of [user, run, state]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
fs.writeFileSync(path.join(user, '.zshenv'), 'skip_global_compinit=1\n');
// Every Desk card full, as these screens were written: Seen, still waiting has its own check (seencheck.mjs).
const env = { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: run, RAVENRY_STATE_DIR: state, RAVENRY_DESKTOP_DATA: path.join(tmp, 'desktop'), RAVENRY_MAC_SEEN_OFF: '1' };
// Every screen written before the new Desk runs on the Desk it checks; --screen newdesk on the new one (SelfTestNewDesk.swift).
if (SCREEN !== 'newdesk' || process.env.SIDETEST_DESK_OLD) env.RAVENRY_MAC_OLD_DESK = '1';
// The Desk drawn from a state kept in a file, to look at (ndCopy): SIDETEST_DESK_COPY, and SIDETEST_DESK_OLD=1 for the Desk before.
if (process.env.SIDETEST_DESK_COPY) env.RAVENRY_MAC_DESK_COPY = process.env.SIDETEST_DESK_COPY;
// SIDETEST_DESK_ONLY=boxes: --screen desk runs only its cards' boxes taking their clicks (SelfTestDeskBoxClick.swift).
if (process.env.SIDETEST_DESK_ONLY) env.SIDETEST_DESK_ONLY = process.env.SIDETEST_DESK_ONLY;

// --screen daemons: an older daemon first, a newer one at arrival 1 (below).
const DAEMONS = SCREEN === 'daemons';
const OLD = process.env.SIDETEST_OLD_RAVENRYD;
if (DAEMONS && !OLD) throw new Error('sidetest --screen daemons: SIDETEST_OLD_RAVENRYD names an older release\'s ravenryd');
const versionOf = (bin) => JSON.parse(execFileSync(bin, ['version', '--json'], { env, encoding: 'utf8' })).version;
const daemonsUp = [];
async function serve(bin, log) {
  const v = versionOf(bin);
  const d = spawn(bin, ['serve'], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, log), 'w')] });
  daemonsUp.push(d);
  const s = path.join(run, `ravenryd-${v.replace(/[^A-Za-z0-9._-]/g, '_')}.sock`);
  for (let i = 0; !fs.existsSync(s); i++) { if (i > 200) throw new Error(`the daemon ${v} did not start`); await sleep(50); }
  return { v, s, bin };
}
// Two shells in a daemon, as its tabs: one prints 30 lines a second.
const BUSY = 'i=0; while :; do i=$((i+1)); echo "busy $i the quick brown fox jumps over the lazy dog"; sleep 0.033; done';
function shells(d, tag) {
  const opt = ['--socket', d.s, '--label', 'ravenry.kind=shell', '--cwd', user, '--json'];
  execFileSync(d.bin, ['new', ...opt, '--name', `${tag}-busy`, '--', '/bin/sh', '-c', BUSY], { env });
  execFileSync(d.bin, ['new', ...opt, '--name', `${tag}-shell`, '--', '/bin/zsh', '-l'], { env });
}
const goEnv = () => Object.fromEntries(['GOCACHE', 'GOPATH', 'GOMODCACHE', 'GOROOT'].map((k, i) => [k, execFileSync('go', ['env', k], { encoding: 'utf8' }).trim()]));
// This tree's ravenryd as the next version (build.sh's way, with the version):
// the desktop app's version, or (past) the one after it, which no app's own
// ravenryd is: a package's (SIDETEST_APP) is the desktop app's version, so
// --screen daemongone's B beside it must be past it to be a second daemon.
function buildNew(past = false) {
  if (process.env.SIDETEST_NEW_RAVENRYD) return process.env.SIDETEST_NEW_RAVENRYD;
  let ver = JSON.parse(fs.readFileSync(path.join(REPO, 'apps', 'desktop', 'package.json'), 'utf8')).version;
  if (past) ver = ver.replace(/(\d+)$/, (n) => String(Number(n) + 1));
  const out = path.join(tmp, 'new-ravenryd');
  execFileSync('/bin/sh', ['-c', 'pc=$(scripts/libghostty.sh) && PKG_CONFIG_PATH=$pc CGO_CPPFLAGS="-DRAVENRY_LIBGHOSTTY=$(basename "$(dirname "$(dirname "$pc")")")" go build -ldflags "-X main.version=$VER" -o "$OUT" ./cmd/ravenryd'],
    // The test's folders (the spawn guard's rule), Go's own caches as they are.
    { cwd: path.join(REPO, 'daemon'), env: { ...env, PATH: process.env.PATH, ...goEnv(), VER: ver, OUT: out }, stdio: ['ignore', 'ignore', 'inherit'] });
  return out;
}
let sock, daemon, NEW;
if (DAEMONS) {
  NEW = buildNew();
  const old = await serve(OLD, 'daemon-old.log');
  shells(old, 'old');
  sock = old.s;
} else {
  daemon = spawn(path.join(APP, 'Contents', 'MacOS', 'ravenryd'), ['serve'], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'daemon.log'), 'w')] });
  // Its socket is named after its version: 0.0.0-dev from build.sh, the release's in a packaged app (SIDETEST_APP).
  const found = () => { const f = fs.readdirSync(run).find((n) => /^ravenryd-.+\.sock$/.test(n)); return f ? path.join(run, f) : null; };
  for (let i = 0; !(sock = found()); i++) { if (i > 100) throw new Error('the daemon did not start'); await sleep(50); }
}
// --screen daemongone (SelfTestDaemonGone.swift, TERM-070): this daemon (A) and this tree's built as the
// version after the desktop app's (B) beside it, each with two shells; at arrival 1, A is killed for good.
const GONE = SCREEN === 'daemongone';
if (GONE) {
  NEW = buildNew(true);
  shells(await serve(NEW, 'daemon-b.log'), 'b');
  shells({ s: sock, bin: path.join(APP, 'Contents', 'MacOS', 'ravenryd') }, 'a');
}

// A port the system gives (never one a check beside it took).
const port = await freePort();
// A brief with every shape: fields, headings, nested lists, a checklist of
// each mark, code, links (the web, a file beside it, a scheme never opened),
// a bare URL, a long word and a Next step of dated entries.
const LIGHTHOUSE_BRIEF = `# Lighthouse

Goal: A lighthouse model whose **lamp** turns at the real speed.
Done means: The lamp turns once every ten seconds, and the beam sweeps the rocks.

## Next step
2026-11-08: Fitted the new lamp. The beam is too narrow. Next: widen it, then test at dusk.
2026-11-07: Printed the gallery rail. It needed a second try.
2026-11-05: Started the model from the harbour photos.

## Notes
Read [the lamp makers](https://example.com/lamps) first, then [the notes](notes/lamp.md), or [mail the keeper](mailto:keeper@example.com). Tides: https://example.org/tides.
A long word: LlanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogochLlanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch.

### Parts
- The tower, in three rings
  - The inner ring, *printed* in white
  - The outer ring
- The lamp, with \`a 10 s turn\`
1. Glue
2. Paint

## Plan
- [x] Print the tower
- [>] Fit the lamp
- [?] Pick the beam colour
- [-] Drop the fog horn
- [ ] Test at dusk

\`\`\`
ravenryd serve --lamp 10s
echo "a very long line of code that goes on and on past the edge of the column to show how a code block wraps"
\`\`\`
`;
// The pages from files (--screen pages): the demo hub the Electron
// references were made on (plan, ideas, lighthouse, outside any git repo, so
// Ship shows the same projects), with a copy of the shipped pages as its
// defaults. After the five pages, the app asks for the shapes the demo has
// not (arrive-1): a board, a table, stats, a form and a document with boxes
// in pages of their own, a project's page not trusted, a page with a
// mistake under its last good version, and a copy of Plans whose default
// changed since.
const PAGES = SCREEN === 'pages';
const SESSIONS_SCREEN = SCREEN === 'sessions';
const PD = PAGES ? fs.mkdtempSync(path.join(os.tmpdir(), 'rvn-pages-')) : null;
if (PAGES) fs.cpSync(path.join(REPO, 'hub', 'pages', 'defaults'), path.join(PD, 'defaults'), { recursive: true });
const BUGS = `version: 1
id: bugs
title: Bugs
nav: { label: Bugs, icon: bug, count: { status: [new, fixing] }, count_label: open }
source:
  folder: bugs/
  fields:
    title: { type: string, required: true }
    status: { type: enum, values: [new, fixing, fixed], default: new }
    size: { type: number, default: 1 }
    due: { type: date }
    tags: { type: list }
tabs:
  - label: Board
    count: { status: [new, fixing] }
    sections:
      - view: board
        group_by: status
        item:
          title: title
          badges: [tags]
          excerpt: body
          time: due
          actions:
            - { label: Mark fixed, set: { status: fixed }, when: { status: [new, fixing] } }
            - { label: Archive, archive: true, confirm: "Archive {title}? Undo brings it back." }
            - { label: Ask later, ask: { session: garden-planner, background: "Look at the bug {title}" } }
  - label: Table
    sections:
      - view: table
        columns: [title, status, { field: size, label: Size, align: end }, due]
        item: { actions: [{ label: Copy, copy: "{title}: {status}" }] }
  - label: Numbers
    sections:
      - view: stats
        stats:
          - { label: Open, count: { status: [new, fixing] }, note: New or fixing }
          - { label: Size, sum: size, note: Every bug }
          - { label: Next due, min: due }
actions:
  - { label: New bug, create: { status: new } }
`;
const NOTES = `version: 1
id: notes
title: Release notes
nav: { label: Notes, icon: doc }
source:
  folder: notes/
  fields:
    title: { type: string }
    kind: { type: enum, values: [release, idea] }
sections:
  - view: document
    group_by: kind
    item:
      title: title
      badges: [kind]
      actions:
        - { label: Tick, toggle: body }
`;
const BROKEN_GOOD = `version: 1
id: broken
title: Broken page
nav: { label: Broken, icon: flag }
source: { folder: broken/ }
sections:
  - view: list
    item: { title: title }
`;
const DEPLOYS = `version: 1
id: deploys
title: Deploys
nav: { label: Deploys, icon: ship }
source:
  folder: deploys/
  fields:
    title: { type: string }
    status: { type: enum, values: [waiting, done] }
sections:
  - view: list
    item:
      title: title
      badges: [status]
      actions:
        - { label: Ask, ask: { prefill: "Check {title}" } }
actions:
  - { label: Build, run: { argv: [npm, run, build] } }
`;
const md = (front, body) => `---\n${Object.entries(front).map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : v}`).join('\n')}\n---\n${body}\n`;
async function writeFixtures() {
  const P = path.join(hub.home, '.ravenry', 'pages');
  const w = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  w(path.join(P, 'bugs.page.yaml'), BUGS);
  w(path.join(P, 'bugs', 'dock-clip.md'), md({ title: 'Boat clips through the dock', status: 'new', size: 3, due: '2026-11-12', tags: ['physics', 'left turn'] }, 'Turning left past the dock at half speed, the bow goes inside the planks.'));
  w(path.join(P, 'bugs', 'rain-flicker.md'), md({ title: 'Rain flickers on the menu', status: 'fixing', size: 2, due: '2026-11-20', tags: ['render'] }, 'Only with the reduced motion setting on.'));
  w(path.join(P, 'bugs', 'save-lost.md'), md({ title: 'Save lost after a crash', status: 'fixed', size: 5 }, 'Fixed by writing to a temp file first.'));
  w(path.join(P, 'notes.page.yaml'), NOTES);
  w(path.join(P, 'notes', 'release-04.md'), md({ title: 'Release 0.4', kind: 'release' }, '# Release 0.4\n\n- [x] Bump the version\n- [ ] Write the changelog\n- [ ] Tag the release\n\n> Ship on a Tuesday.\n\n\`\`\`\nnpm run release\n\`\`\`'));
  w(path.join(P, 'notes', 'wish.md'), md({ title: 'A lighter boat', kind: 'idea' }, 'The boat could be **lighter** in the rain, with \`drag: 0.2\`.\n\n- [ ] Try it'));
  w(path.join(P, 'broken.page.yaml'), BROKEN_GOOD);
  w(path.join(P, 'broken', 'one.md'), md({ title: 'Still listed' }, ''));
  w(path.join(hub.root, 'garden-planner', '.ravenry', 'pages', 'deploys.page.yaml'), DEPLOYS);
  w(path.join(hub.root, 'garden-planner', '.ravenry', 'pages', 'deploys', 'first.md'), md({ title: 'First deploy', status: 'waiting' }, ''));
  // Plans customized, then its default moves on a revision.
  await sleep(2500);
  await fetch(hub.url + '/api/pages/customize', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ key: 'plans' }) });
  const def = path.join(PD, 'defaults', 'plans.page.yaml');
  w(path.join(PD, 'history', 'plans-r1.page.yaml'), fs.readFileSync(def, 'utf8'));
  fs.writeFileSync(def, fs.readFileSync(def, 'utf8').replace('revision: 1', 'revision: 2').replace('    empty: No plan is running.', '    limit: 20\n    empty: No plan is running.'));
  // The good version seen, then a mistake: the page keeps it under the problem.
  w(path.join(P, 'broken.page.yaml'), BROKEN_GOOD.replace('    item:', '    sort: [titel]\n    item:'));
  await sleep(3000);
}
const IDEA_STOP_MS = 6000;
// --screen openon (SelfTestOpenOn.swift, NAV-009): the board shaped like the
// person's: weather-widget waits on the designer (for days: its last events
// are 74 h old) and is first in the list, above the projects in use.
const OPENON = SCREEN === 'openon';
function waitingFirst(MC) {
  const f = path.join(MC, 'projects.json');
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const w = j.projects.find((p) => p.id === 'weather-widget');
  w.waitingOn = 'the designer';
  j.projects = [w, ...j.projects.filter((p) => p !== w)];
  fs.writeFileSync(f, JSON.stringify(j, null, 2));
}
// The person types to a demo project's session in its terminal: its transcript and its hook event.
const DEMO_SESSIONS = { 'garden-planner': ['a1a1a1a1-0000-4000-8000-000000000001', 'ws-1', 'sf-1'], 'paper-boat': ['b2b2b2b2-0000-4000-8000-000000000002', 'ws-3', 'sf-3'] };
function typeTo(id) {
  const [sid, ws, sf] = DEMO_SESSIONS[id];
  const tr = hub.transcript(id);
  const at = new Date().toISOString();
  const cwd = path.join(hub.root, id);
  fs.appendFileSync(tr, JSON.stringify({ type: 'user', cwd, sessionId: sid, timestamp: at, message: { role: 'user', content: 'Go on.' } }) + '\n');
  fs.appendFileSync(path.join(hub.home, '.ravenry', 'events', sid + '.jsonl'), JSON.stringify({ at, event: 'UserPromptSubmit', session_id: sid, cwd, transcript_path: tr, workspace_id: ws, surface_id: sf }) + '\n');
}
const screenHub = PAGES ? {
  plan: true, ideas: true, env: { RAVENRY_PAGE_DEFAULTS: path.join(PD, 'defaults') },
  // harbour-light has the lighthouse's brief (its goal in Markdown: "whose **lamp** turns"); lighthouse has none (Write the brief).
  prepare: (a) => { fs.mkdirSync(path.join(a.ROOT, 'harbour-light'), { recursive: true }); fs.writeFileSync(path.join(a.ROOT, 'harbour-light', 'BRIEF.md'), LIGHTHOUSE_BRIEF); return pagesPrepare(a); },
  extra: [{ id: 'harbour-light', name: 'harbour-light' }, { id: 'lighthouse', name: 'lighthouse', conversation: { sid: '1a9b0001-0000-4000-8000-0000000000aa', title: 'Lamp rotation speed', ask: 'How fast should the lamp turn?', answer: 'One turn every ten seconds, like the real one at the harbour.', ago: 600 } }],
} : SCREEN ? {
  plan: true, ideas: true,
  // --screen machines: ssh never reaches anything from this board.
  // --screen settings: the projects' folder is the registry's setting (not
  // MC_PROJECTS_ROOT), so the Hand-off tab's Change can change it.
  env: { RAVENRY_SSH: '/usr/bin/false', ...(SCREEN === 'settings' ? { MC_PROJECTS_ROOT: '', PATH: `${stubCodex()}:${process.env.PATH}`, MC_REPEATS_AUTO: '' } : {}), ...(SCREEN === 'settingsroot' ? { MC_PROJECTS_ROOT: lockedRoot() } : {}), ...(SCREEN === 'phone' ? { RAVENRY_PHONE_HOSTS: '100.101.102.103', RAVENRY_HUB_BIND: 'phone' } : {}) },
  // --screen sessions: each session's process in its cmux tab (closable), quiet for 36 s is idle.
  ...(SESSIONS_SCREEN ? { cmuxIds: true, settings: { idleHours: 0.01 } } : {}),
  // --screen ideastop (SelfTestIdeaStop.swift): the board stops an idea's reply and a brainstorm at IDEA_STOP_MS, not 3 minutes.
  ...(SCREEN === 'ideastop' ? { settings: { claudeTimeoutMs: IDEA_STOP_MS } } : {}),
  extra: [{ id: 'old-notes', name: 'old-notes' }, { id: 'lighthouse', name: 'lighthouse', conversation: { sid: '1a9b0001-0000-4000-8000-0000000000aa', title: 'Lamp rotation speed', ask: 'How fast should the lamp turn?', answer: 'One turn every ten seconds, like the real one at the harbour.', ago: 600 } }],
  // --screen decisions: a ledger of every shape (decisions-fixture.mjs).
  // --screen gallery: lighthouse's brief lists a tall, a wide and a small picture (gallery-fixture.mjs).
  prepare: ({ ROOT, MC }) => { fs.writeFileSync(path.join(ROOT, 'lighthouse', 'BRIEF.md'), LIGHTHOUSE_BRIEF); if (SCREEN === 'gallery') galleryPictures(path.join(ROOT, 'lighthouse')); if (SCREEN === 'decisions' || SCREEN === 'notices') writeLedger(MC); if (SCREEN === 'review' || SCREEN === 'controls') reviewRepo(ROOT); if (OPENON) waitingFirst(MC); },
} : { extra: [{ id: 'old-notes', name: 'old-notes' }] };
// --screen machines: the hub carries a build to install (a few bytes, never run:
// ssh is /usr/bin/false), so Install and Update get the hub's 200 and start a job
// on the machines the screen registers after the empty page (SelfTestLearn.swift).
if (SCREEN === 'machines') {
  const dir = path.join(tmp, 'remote-builds');
  fs.mkdirSync(dir, { recursive: true });
  const raw = Buffer.from('#!/bin/sh\necho stand-in ravenryd\n');
  const builds = {};
  for (const k of ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64']) {
    fs.writeFileSync(path.join(dir, `ravenryd-${k}.gz`), zlib.gzipSync(raw));
    builds[k] = { file: `ravenryd-${k}.gz`, sha256: crypto.createHash('sha256').update(raw).digest('hex'), size: raw.length };
  }
  fs.writeFileSync(path.join(dir, 'builds.json'), JSON.stringify({ version: '0.1.24', builds }));
  screenHub.env = { ...screenHub.env, RAVENRY_REMOTE_BUILDS: dir };
}
// --screen review: notes-app is a git repository; its session works in a
// worktree on its own branch (as POST /api/sessions/start with worktree
// makes one), with two commits of work; the main folder has a change of the
// person's and one another session made to the same file.
const GENV = { HOME: user, PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
const git = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { env: GENV, encoding: 'utf8' }).trim();
let REVIEW = null;
function reviewRepo(ROOT) {
  const repo = path.join(ROOT, 'notes-app');
  const put = (dir, f, text) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); };
  if (!fs.existsSync(path.join(repo, '.git'))) git(repo, 'init', '-q', '-b', 'main');
  for (const [k, v] of [['user.name', 'Ravenry Test'], ['user.email', 'test@example.invalid'], ['commit.gpgsign', 'false']]) git(repo, 'config', k, v);
  put(repo, 'app/sync.js', 'export function sync(settings) {\n  const every = 60;\n  return push(settings, every);\n}\n');
  put(repo, 'app/settings.js', 'export const defaults = { theme: "light", sync: true };\n');
  git(repo, 'add', '-A'); git(repo, 'commit', '-q', '-m', 'Notes app');
  const wt = path.join(ROOT, 'notes-app-sync-settings');
  git(repo, 'worktree', 'add', '-q', '-b', 'ravenry/sync-settings', wt, 'HEAD');
  const base = git(repo, 'rev-parse', 'HEAD');
  put(wt, 'app/sync.js', 'export function sync(settings) {\n  const every = 30;\n  if (!settings.sync) return null;\n  return push(settings, every);\n}\n');
  git(wt, 'commit', '-q', '-am', 'Sync every 30 s, and not at all when it is off');
  put(wt, 'app/settings-screen.js', 'export function settingsScreen(s) {\n  return [toggle("Sync", s.sync), choice("Theme", s.theme)];\n}\n');
  git(wt, 'add', '-A'); git(wt, 'commit', '-q', '-m', 'The settings screen');
  // In the main folder: another session's change to the same file, and the person's own.
  put(repo, 'app/sync.js', 'export function sync(settings) {\n  const every = 60;\n  log("sync");\n  return push(settings, every);\n}\n');
  put(repo, 'NOTES.md', 'Ask the testers about offline.\n');
  REVIEW = { repo, wt, base };
}
// --screen daemons: the stand-ins of Claude, on the older daemon and as the
// launch command a move resumes with.
const STAND = path.join(tmp, 'stand');
const RESUMED = path.join(STAND, 'resumed.log');
const NEW_CLAUDE = path.join(STAND, 'claude-resumed');
const NEW_PID = path.join(STAND, 'new-claude.pid');
// Each resume's session id and pane (the move's, the Continue's).
const PANES = path.join(STAND, 'resumed-panes.log');
const CONTINUED = '1a9b0001-0000-4000-8000-0000000000aa';
// The resumed stand-in's process, listed as ps would once it started.
let newListed = false;
function listResumed() {
  if (newListed || !fs.existsSync(NEW_PID)) return;
  const [pid, pane] = fs.readFileSync(NEW_PID, 'utf8').trim().split(' ');
  if (!pid || !pane) return;
  const ps = JSON.parse(fs.readFileSync(hub.ps, 'utf8'));
  ps.push({ pid: Number(pid), ppid: 1, rssKb: 280000, startedAt: new Date().toISOString(), command: `claude --resume ${OLDER.sid}`, cwd: OLDER.folder, env: `TERM_PROGRAM=ravenry RAVENRY_PANE=${pane}` });
  fs.writeFileSync(hub.ps, JSON.stringify(ps));
  newListed = true;
}
// --screen links (SelfTestLinks.swift): Claude's name files for three of the
// demo's sessions (the pids its ps lists), and lighthouse's conversation as a
// named session that ended (its events, and the name the board kept), which a
// click continues in a pane of this test's daemon with a stand-in of Claude.
const LINKS = SCREEN === 'links';
const STAND_IN = path.join(tmp, 'claude-continued');
// The whole run (no --screen): Move here really moves (the hub follows this
// test's daemon and resumes with a stand-in of Claude), so move_here_posted
// gets the hub's 200, not "a test board does not reach the real ravenryd".
// --screen sessions too (SelfTestSessFns.swift: Move here and Keep it in for
// real); each stand-in says its pid, pane, session and folder in STAND_IN.log,
// so the driver can list it as ps would (doRequests below).
if (!SCREEN || SESSIONS_SCREEN) {
  fs.writeFileSync(STAND_IN, `#!/bin/sh\necho "$$ $RAVENRY_PANE $2 $PWD" >> '${STAND_IN}.log'\nprintf 'Claude Code (a stand-in), moved here\\n\\n> '\nexec sleep 100000\n`, { mode: 0o755 });
  Object.assign(screenHub, { runtime: run, settings: { ...(screenHub.settings || {}), launchCommand: STAND_IN }, env: { ...(screenHub.env || {}), RAVENRY_DAEMON_BIN: path.join(APP, 'Contents', 'MacOS', 'ravenryd') } });
}
// --screen answers (SelfTestAnswers.swift): New session with a Model starts a
// stand-in of Claude in a pane of this test's daemon; it writes the command
// line it was started with (its argv) in STAND_IN.argv, never a real claude.
const ANSWERS = SCREEN === 'answers';
if (ANSWERS) {
  fs.writeFileSync(STAND_IN, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${STAND_IN}.argv'\nprintf 'Claude Code (a stand-in)\\n\\n> '\nexec sleep 100000\n`, { mode: 0o755 });
  Object.assign(screenHub, { runtime: run, settings: { ...(screenHub.settings || {}), launchCommand: STAND_IN }, env: { ...(screenHub.env || {}), RAVENRY_DAEMON_BIN: path.join(APP, 'Contents', 'MacOS', 'ravenryd') } });
}
// --screen answers: arrival 1, paper-boat hands back the real "B, C, or keep A?"
// message of the pictures round (A, B and C described above it); arrival 2,
// garden-planner's transcript gets a /model switch (Claude Code's records)
// and a reply on Sonnet 4.6.
async function answersArrive(n) {
  if (n === 1) {
    const t = fs.readFileSync(path.join(REPO, 'hub', 'tools', 'fixtures', 'answers', 'handback-1.txt'), 'utf8').trim().split(/\n\s*\n/);
    await hub.arrive('paper-boat', t.pop(), t.join('\n\n'));
    return;
  }
  const TR = hub.transcript('garden-planner');
  const at = new Date().toISOString();
  const rec = (type, extra) => JSON.stringify({ type, cwd: path.join(hub.root, 'garden-planner'), sessionId: 'a1a1a1a1-0000-4000-8000-000000000001', timestamp: at, ...extra });
  const user = (content) => rec('user', { message: { role: 'user', content } });
  fs.appendFileSync(TR, [rec('system', { subtype: 'local_command', content: '<command-name>/model</command-name>' }),
    user('<command-name>/model</command-name>\n            <command-message>model</command-message>\n            <command-args>claude-sonnet-4-6</command-args>'),
    user('<local-command-stdout>Set model to `Sonnet 4.6` and saved as your default for new sessions</local-command-stdout>'),
    user('Use the frost date'),
    rec('assistant', { message: { model: 'claude-sonnet-4-6', role: 'assistant', content: [{ type: 'text', text: 'The first reminder goes out on the first frost-free day.' }], usage: { input_tokens: 5, cache_read_input_tokens: 300000, output_tokens: 60 } } }),
    rec('system', { subtype: 'turn_duration' })].join('\n') + '\n');
}
// --screen sessb (sessb-fixture.mjs): the board in Ravenry mode, its sessions stand-ins in panes of this test's daemon.
const SESSB = SCREEN === 'sessb';
const SB = SESSB ? sessbHub({ tmp, APP, run, base: screenHub }) : null;
if (SB) Object.assign(screenHub, SB.hub);
if (LINKS) {
  fs.writeFileSync(STAND_IN, "#!/bin/sh\nprintf 'Claude Code (a stand-in), continued\\n\\n> '\nexec sleep 100000\n", { mode: 0o755 });
  const first = screenHub.prepare;
  Object.assign(screenHub, {
    runtime: run, settings: { launchCommand: STAND_IN },
    env: { ...screenHub.env, RAVENRY_DAEMON_BIN: path.join(APP, 'Contents', 'MacOS', 'ravenryd') },
    prepare: (a) => { first(a); linksPrepare(a); },
  });
}
function linksPrepare({ HOME, ROOT, MC }) {
  const dir = path.join(HOME, '.claude', 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  const named = [[4107, 'a1a1a1a1-0000-4000-8000-000000000001', 'garden-planner', 'garden-planner-3f'], [4121, 'b2b2b2b2-0000-4000-8000-000000000002', 'paper-boat', 'paper-boat-7c'], [4128, 'c3c3c3c3-0000-4000-8000-000000000003', 'notes-app', 'notes-app-b2']];
  for (const [pid, sessionId, id, name] of named) fs.writeFileSync(path.join(dir, `${pid}.json`), JSON.stringify({ pid, sessionId, cwd: path.join(ROOT, id), startedAt: Date.now() - 3600000, kind: 'interactive', name, nameSource: 'derived' }));
  const at = (m) => new Date(Date.now() - m * 60000).toISOString();
  const cwd = path.join(ROOT, 'lighthouse');
  fs.writeFileSync(path.join(MC, 'events', `${CONTINUED}.jsonl`), [{ at: at(620), event: 'SessionStart', session_id: CONTINUED, cwd, source: 'startup', claude_pid: 4999 }, { at: at(600), event: 'SessionEnd', session_id: CONTINUED, cwd, reason: 'prompt_input_exit', claude_pid: 4999 }].map((e) => JSON.stringify(e)).join('\n') + '\n');
  fs.writeFileSync(path.join(MC, 'session-names.json'), JSON.stringify({ version: 1, records: [{ name: 'lighthouse-4d', sessionId: CONTINUED, pid: 4999, firstAt: Date.now() - 620 * 60000, lastAt: Date.now() - 600 * 60000 }] }));
  // paper-boat's brief names sessions in its goal, its next step, a hand-off,
  // a code span, bold and the Plan (paper-boat-7c three times, a link once).
  fs.writeFileSync(path.join(ROOT, 'paper-boat', 'BRIEF.md'), '# Paper Boat\n\nGoal: A calm little game, steered as garden-planner-3f planned it.\n\n'
    + '## Next step\n2026-11-11: Handed the sail to garden-planner-3f. Next: ask `lighthouse-4d` about the tide.\n\n'
    + '## Hand-off\nWritten by paper-boat-7c for the next session. Not links: /tmp/paper-boat-7c/notes, paper-boat-7c.json, ravenry-99 and garden-planner.\n\n'
    + '## Plan\n### Rock with the waves\n- [x] Tilt the hull\n- [>] Ask **garden-planner-3f** about the wind\n');
}
// --screen away (SelfTestAway.swift): a tailnet of this Mac for Away from home
// (daemon/tools/tailnetlab: Tailscale's test control server on 127.0.0.1,
// never a real one); the board runs this app's ravenryd tailnet against it
// (MC_TEST_TAILNET_CONTROL, a test's board only) and waits 6 s for a sign-in,
// phone access already on, Pixel 8 signed in.
const AWAY = SCREEN === 'away';
let LAB = null;
if (AWAY) {
  const bin = path.join(tmp, 'tailnetlab');
  execFileSync('go', ['build', '-o', bin, './tools/tailnetlab'], { cwd: path.join(REPO, 'daemon'), stdio: ['ignore', 'ignore', 'inherit'] });
  const lab = spawn(bin, [], { stdio: ['pipe', 'pipe', fs.openSync(path.join(tmp, 'tailnetlab.log'), 'w')] });
  daemonsUp.push(lab);
  LAB = await new Promise((resolve, reject) => { let b = ''; lab.stdout.on('data', (d) => { b += d; const i = b.indexOf('\n'); if (i >= 0) resolve(JSON.parse(b.slice(0, i))); }); lab.on('exit', () => reject(new Error('tailnetlab did not start'))); });
  screenHub.env = { ...screenHub.env, MC_TEST_TAILNET_CONTROL: LAB.control, MC_TAILNET_SIGNIN_MS: '6000', RAVENRY_DAEMON_BIN: path.join(APP, 'Contents', 'MacOS', 'ravenryd') };
}
// --screen phone: the two devices the card lists (SelfTestLearn.swift) are the
// board's own, so Rename and Sign out reach real ones (the hub's 200, not 404).
if (AWAY) {
  const first = screenHub.prepare;
  screenHub.prepare = (a) => {
    first?.(a);
    const at = (h) => new Date(Date.now() - h * 3600000).toISOString();
    fs.writeFileSync(path.join(a.MC, 'phone.json'), JSON.stringify({ key: 'k'.repeat(48), access: true, away: false, tokens: [
      { hash: 'a'.repeat(64), id: 'd1a2', name: 'Pixel 8', platform: 'android', app: '0.4.2', created: at(48), lastSeen: at(0.05) },
    ] }), { mode: 0o600 });
  };
}
if (SCREEN === 'phone') {
  const first = screenHub.prepare;
  screenHub.prepare = (a) => {
    first?.(a);
    const at = (h) => new Date(Date.now() - h * 3600000).toISOString();
    fs.writeFileSync(path.join(a.MC, 'phone.json'), JSON.stringify({ key: 'k'.repeat(48), access: false, tokens: [
      { hash: 'a'.repeat(64), id: 'd1a2', name: 'Pixel 8', platform: 'android', app: '0.4.2', created: at(48), lastSeen: at(0.05) },
      { hash: 'b'.repeat(64), id: 'd3b4', name: null, platform: 'browser', created: at(72), lastSeen: at(26) },
    ] }), { mode: 0o600 });
  };
}
// --screen alerts: the Phones card (docs/PHONE.md section 4) lists the board's own
// Pixel 8, and phone access is on so Add an iPhone shows its code (a test board's
// ports stay on 127.0.0.1: home.mjs hubBind).
if (SCREEN === 'alerts') {
  const first = screenHub.prepare;
  screenHub.prepare = (a) => {
    first?.(a);
    const at = (h) => new Date(Date.now() - h * 3600000).toISOString();
    // The iPhone app's rows (docs/PHONE.md section 4): one that moved from ntfy to the app (APNs), an iPad whose
    // app Apple says is gone (its old ntfy topic kept: Use ntfy again), an iPhone gone with nothing to go back to.
    // Their relay and ntfy server are a closed port on this Mac: nothing is ever sent anywhere.
    const nowhere = 'http://127.0.0.1:2';
    const keys = { p256dh: 'BNGIu6zvEX-BrX_v7FnpK3mNzn3cJ-nvy722PWmz-cLYg0l2jYAhi8TkdZxd45qLimk3fAZ8rRlNyWP50sxRdow', auth: 'Hd9b1ePuupUVsWIDUb-8NQ' };
    const was = (topic) => ({ kind: 'ntfy', server: nowhere, topic, confirmed: at(30) });
    fs.writeFileSync(path.join(a.MC, 'phone.json'), JSON.stringify({ key: 'k'.repeat(48), access: true, away: false, tokens: [
      { hash: 'a'.repeat(64), id: 'd1a2', name: 'Pixel 8', platform: 'android', app: '0.4.2', created: at(48), lastSeen: at(0.05) },
      { hash: 'b'.repeat(64), id: 'dmoved1', name: 'Work iPhone', platform: 'ios', form: 'iphone', app: '0.1.71', created: at(30), lastSeen: at(0.1),
        push: { kind: 'apns', relay: nowhere, token: '0'.repeat(64), environment: 'production', ...keys, at: at(0.5), moved: at(0.5), was: was('ravenry-standinmovedtopic01') } },
      { hash: 'c'.repeat(64), id: 'dgone01', name: 'iPad', platform: 'ios', form: 'ipad', app: '0.1.71', created: at(30), lastSeen: at(20), push: null,
        gone: { at: at(2), was: was('ravenry-standingonetopic001') } },
      { hash: 'e'.repeat(64), id: 'dgone02', name: 'Old iPhone', platform: 'ios', form: 'iphone', app: '0.1.71', created: at(30), lastSeen: at(20), push: null, gone: { at: at(3), was: null } },
    ] }), { mode: 0o600 });
  };
}
// --screen cards: the hub follows a second test daemon, the agents', whose
// panes hold real checkpoints (realCheckpoints below). The app is on the
// first only (--socket), so the agents' checkpoints reach it from the hub,
// as the fixture's cards, never as loose ones of its own daemon.
const AGENT_RUN = path.join(tmp, 'arun');
let agentSock = null;
if (SCREEN === 'cards' || SCREEN === 'pickzoom' || SCREEN === 'pickvideo' || SCREEN === 'pickbig') {
  fs.mkdirSync(AGENT_RUN, { recursive: true, mode: 0o700 });
  daemonsUp.push(spawn(path.join(APP, 'Contents', 'MacOS', 'ravenryd'), ['serve'], { env: { ...env, RAVENRY_RUNTIME_DIR: AGENT_RUN }, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'daemon-agents.log'), 'w')] }));
  for (let i = 0; !agentSock; i++) { const f = fs.readdirSync(AGENT_RUN).find((n) => /^ravenryd-.+\.sock$/.test(n)); if (f) agentSock = path.join(AGENT_RUN, f); else { if (i > 100) throw new Error('the agents\' daemon did not start'); await sleep(50); } }
}
if (SCREEN === 'cards' || SCREEN === 'pickzoom' || SCREEN === 'pickvideo' || SCREEN === 'pickbig') Object.assign(screenHub, { runtime: AGENT_RUN, env: { ...screenHub.env, MC_NO_EVENTS: '0', RAVENRY_DAEMON_BIN: path.join(APP, 'Contents', 'MacOS', 'ravenryd') } });
// --screen programs (SelfTestPrograms.swift, SESS-056): the board follows this test's daemon, whose
// shells run "npm run deploy" in recipe-box and "make release" in star-map (a project of its own here).
if (SCREEN === 'programs') Object.assign(screenHub, { runtime: run, extra: [...(screenHub.extra || []), { id: 'star-map', name: 'star-map' }], env: { ...screenHub.env, MC_NO_EVENTS: '0', RAVENRY_DAEMON_BIN: path.join(APP, 'Contents', 'MacOS', 'ravenryd') } });
// --screen deskaccept (SelfTestDeskAccept.swift, accept-fixture.mjs): a finished plan with its steps on Ready to accept
// (episode-tutor, the accept-what picture A), and a piece of work of one done-when check (weather-widget). At its
// arrival 1, episode-tutor's session (its pieces of work done) is asked something new and works on it.
if (SCREEN === 'deskaccept') { const p0 = screenHub.prepare; Object.assign(screenHub, { more: [...(screenHub.more || []), ACCEPT_SESSION], env: { ...(screenHub.env || {}), ...FIXTURE_ENV }, prepare: (a) => { if (p0) p0(a); acceptPrepare(a); } }); }
// --screen desk (SelfTestDesk.swift, desk-fixture.mjs): plans of every state in the demo briefs, and
// garden-planner's session in a pane of this test's daemon, which the board follows.
// --screen home (SelfTestHome.swift, docs/NAVIGATION.md): the same board, the window opening on the Desk (its
// settings file says Open on: Desk) with the sidebar of the navigation picture A.
// --screen nowline (SelfTestNowLine.swift): the home screen's board, the Desk on launch.
// Every screen but the timed ones (perf, chatfast) builds each Desk part it uses again a second time and compares the
// two (DeskView.part, RAVENRY_MAC_PARTS_CHECK): a part drawn from a stale key fails parts_never_stale.
// SIDETEST_TYPING_BEFORE=1: the app draws typing as 0.1.125 did (RAVENRY_MAC_TYPING_BEFORE), for --screen perf's before.
// --screen perf (SelfTestPerf.swift): the home screen's board at the person's scale (desk-fixture.mjs PERF_SESSIONS:
// 46 projects, 21 sessions, ledger-sync's 140 MB transcript, 7 calls), each press timed; then --screen perf2, the app
// again on the same data folder.
const PERF = SCREEN === 'perf';
// --screen pplayout (SelfTestProjectLayout.swift): the home screen's board, map-sketch with six plan files (the
// project layout picture A's quiet case) and recipe-box's page as a busy one.
const PPLAYOUT = SCREEN === 'pplayout';
const HOME = SCREEN === 'home' || SCREEN === 'nowline' || PPLAYOUT || PERF;
// --screen paste (SelfTestPaste.swift): the same board, pictures pasted, dropped and chosen in reel-maker's chat box and
// pasted into a terminal pane; reel-maker answers what it gets, as on --screen desk.
const PASTE = SCREEN === 'paste';
// --screen bang (SelfTestBang.swift): the same board, "! command"s and a "/compact" sent from reel-maker's chat; reel-maker
// writes each into its transcript as Claude Code does, then what it printed (desk-fixture.mjs deskReact).
const BANG = SCREEN === 'bang';
// --screen chatfast (SelfTestChatFast.swift): the same board, reel-maker's chat measured as a chat app (Send to his
// bubble, a transcript write to its bubble, no redraw, no scroll jump); reel-maker answers what it gets.
const CHATFAST = SCREEN === 'chatfast';
const DESK = SCREEN === 'desk' || HOME || PASTE || BANG || CHATFAST;
if (HOME) { fs.mkdirSync(env.RAVENRY_DESKTOP_DATA, { recursive: true }); fs.writeFileSync(path.join(env.RAVENRY_DESKTOP_DATA, 'settings.json'), JSON.stringify({ version: 1, openOn: 'desk' })); }
// SIDETEST_OPEN_ON=desk|projects: any screen's window opens there, as the person's setting says (--screen restart with
// desk: the card after a restart where the Desk shows it).
if (!HOME && /^(desk|projects)$/.test(process.env.SIDETEST_OPEN_ON || '')) { fs.mkdirSync(env.RAVENRY_DESKTOP_DATA, { recursive: true }); fs.writeFileSync(path.join(env.RAVENRY_DESKTOP_DATA, 'settings.json'), JSON.stringify({ version: 1, openOn: process.env.SIDETEST_OPEN_ON })); }
// Beside them, quiet projects (no work, no call): 32 projects in all, as a real hub holds.
// And the person's ordinary sessions, of no piece of work, one in each state (DESK_SESSIONS).
// The checker's Claude Code (checker-fixture.mjs): a stand-in that never calls a model.
const DESK_CK = DESK ? checkerStandIn(tmp, path.join(APP, 'Contents', 'MacOS', 'ravenryd')) : null;
// Talk's lead (talk-fixture.mjs): a stand-in that never calls a model, scripted with the picture A's talk.
const DESK_TALK = DESK ? talkStandIn(tmp) : null;
// The sessions the board starts (New work and Start it, each in its own worktree): a Claude stand-in (deskWorker).
const DESK_W = DESK ? deskWorker(tmp, path.join(APP, 'Contents', 'MacOS', 'ravenryd')) : null;
// A real `ravenry pick` the self-test asks for, answered in words on the Desk (SelfTestDeskPickWords.swift).
const DESK_PW = DESK ? deskPickWords({ tmp, rd: path.join(APP, 'Contents', 'MacOS', 'ravenryd'), sock, env }) : null;
// The recommended mark (SelfTestDeskRecommended.swift): a real ask and pick with --recommended.
const DESK_REC = DESK ? deskRecommended({ tmp, rd: path.join(APP, 'Contents', 'MacOS', 'ravenryd'), sock, env }) : null;
// The plan usage meter (SelfTestDeskUsage.swift): a stand-in for Claude Code's get_usage and a Codex rollout's limits.
const DESK_USE = DESK ? deskUsage(tmp) : null;
if (DESK) { const prev = screenHub.prepare; Object.assign(screenHub, { plan: false, runtime: run, panes: ['garden-planner'], more: PERF ? [...DESK_SESSIONS, ...PERF_SESSIONS] : DESK_SESSIONS, extra: [...(screenHub.extra || []), ...DESK_QUIET], settings: { ...(screenHub.settings || {}), launchCommand: DESK_W.sh }, env: { ...screenHub.env, MC_NO_EVENTS: '0', RAVENRY_DAEMON_BIN: path.join(APP, 'Contents', 'MacOS', 'ravenryd'), ...DESK_CK.env, ...DESK_TALK.env, ...DESK_USE.env }, prepare: (a) => { if (prev) prev(a); deskPrepare(a); DESK_USE.prepare(a); if (HOME) homePages(a.MC, a.ROOT); if (PPLAYOUT) ppLayoutPlans(a.ROOT); if (PERF) perfPrepare(a); } }); }
// --screen home: a page of the person's own beside the shipped ones, for Pages to list.
function homePages(MC, ROOT) {
  // paper-boat's plan files, for its project page's Objectives (done of total).
  fs.writeFileSync(path.join(ROOT, 'paper-boat', 'TODO.md'), '# Launch day\n\n- [x] Store page\n- [x] Screenshots\n- [ ] Press kit\n');
  fs.writeFileSync(path.join(ROOT, 'paper-boat', 'ROADMAP.md'), '# After launch: sharing, sounds\n\n- [x] Share a boat\n- [ ] Sounds\n- [ ] Rain\n- [ ] Night\n');
  fs.mkdirSync(path.join(MC, 'pages', 'reading'), { recursive: true });
  fs.writeFileSync(path.join(MC, 'pages', 'reading.page.yaml'), 'version: 1\nid: reading\ntitle: Reading list\nnav: { icon: doc, count: true }\nsource:\n  folder: reading/\n  fields:\n    author: { type: string }\nsections:\n  - view: list\n    item: { title: title, subtitle: author }\n');
  fs.writeFileSync(path.join(MC, 'pages', 'reading', 'dune.md'), '---\ntitle: Dune\nauthor: Frank Herbert\n---\n');
  fs.writeFileSync(path.join(MC, 'pages', 'reading', 'solaris.md'), '---\ntitle: Solaris\nauthor: Stanislaw Lem\n---\n');
}
// --screen pplayout: map-sketch's six plan files, as a project with many (his screenshot's): done of total and how
// long since each changed, oldest last.
function ppLayoutPlans(ROOT) {
  const plans = [['docs/marketing-plan.md', 'Trail maps: go-to-market plan', 0, 6, 27], ['PLAN-PRINT.md', 'The printed map and the shop', 4, 6, 45],
    ['PLAN-MAP-IOS.md', 'Trail maps native iOS plan', 119, 141, 64], ['PLAN-IOS-SUBMISSION.md', 'Passing App Review', 0, 6, 109],
    ['PLAN-AUTH.md', 'Accounts and shared trails, with an agent check harness', 0, 34, 141], ['PLAN.md', 'Hand-drawn trail maps from a GPS track', 1, 17, 178]];
  for (const [file, title, done, total, days] of plans) {
    const f = path.join(ROOT, 'map-sketch', file);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const boxes = Array.from({ length: total }, (_, i) => `- [${i < done ? 'x' : ' '}] Step ${i + 1}`);
    fs.writeFileSync(f, `# ${title}\n\n${boxes.join('\n')}\n`);
    const at = new Date(Date.now() - days * 86400000);
    fs.utimesSync(f, at, at);
  }
}
if (DAEMONS) Object.assign(screenHub, { runtime: run, panes: ['recipe-box'], env: { ...screenHub.env, MC_NO_EVENTS: '0', RAVENRY_DAEMON_BIN: NEW }, settings: { launchCommand: NEW_CLAUDE } });
// --screen write (write-fixture.mjs): the board in Ravenry mode on this test's daemon, the app behind a proxy that logs the hub's answers.
const WRITE = SCREEN === 'write';
if (WRITE) Object.assign(screenHub, writeHub({ APP, run, tmp }));
// --screen proofs (SelfTestProofs.swift): the audit's unproven rows on a
// board that holds what they act on: rules from two projects' memory and
// a repeated ask in two sessions' transcripts (the repeats seed, as a model
// run leaves its cluster), a slow plan stub (5 s) to press Stop in, and
// (after the start) a finished hand-off, a page to change under the
// screen, recipe-box's session at its prompt (the fake cmux's prompt box).
// Then --screen proofs2: the app again on the same board (ONB-006).
const PROOFS = SCREEN === 'proofs';
const PROOFS_FILE = path.join(OUT, 'proofs.json');
const PH = path.join(tmp, 'hub', 'home'), PROOT = path.join(PH, 'Projects');
const cpd = (folder) => path.join(PH, '.claude', 'projects', folder.replace(/[^A-Za-z0-9-]/g, '-'));
if (PROOFS) {
  const src = (id) => ({ label: id, folder: path.join(PROOT, id), memory: path.join(cpd(path.join(PROOT, id)), 'memory'), claudeMd: path.join(PROOT, id, 'CLAUDE.md'), agentsMd: path.join(PROOT, id, 'AGENTS.md') });
  const seedFile = path.join(tmp, 'repeats-seed.json');
  const first = screenHub.prepare;
  Object.assign(screenHub, {
    env: { ...screenHub.env, STUB_PLAN_DELAY_MS: '5000', MC_REPEATS_SEED: seedFile },
    settings: { ruleSources: [src('paper-boat'), src('garden-planner')] },
    prepare: (a) => {
      first(a);
      // A repeated ask: typed in a paper-boat session and a garden-planner one.
      const said = [['e1e1e1e1-0000-4000-8000-0000000000e1', 'paper-boat', 'Use pnpm, not npm, for every install here.', 50], ['e2e2e2e2-0000-4000-8000-0000000000e2', 'garden-planner', 'Again: use pnpm, not npm.', 30]];
      const refs = [];
      for (const [sid, id, text, h] of said) {
        const ts = new Date(Date.now() - h * 3600000).toISOString();
        const dir = cpd(path.join(PROOT, id));
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${sid}.jsonl`), JSON.stringify({ type: 'user', uuid: `u-${sid}`, sessionId: sid, timestamp: ts, cwd: path.join(PROOT, id), isSidechain: false, message: { role: 'user', content: text } }) + '\n');
        refs.push([sid, ts]);
      }
      fs.writeFileSync(seedFile, JSON.stringify({ cutoff: null, clusters: [{ id: 'use-pnpm', rule: 'Use pnpm, not npm', line: '- Use pnpm, not npm. (use-pnpm)', match: null, quote: { session: 'e1e1e1e1', excerpt: 'Use pnpm, not npm', name: 'paper-boat' }, refs }] }));
      // Rules only in paper-boat's memory.
      const mem = path.join(cpd(path.join(PROOT, 'paper-boat')), 'memory');
      fs.mkdirSync(mem, { recursive: true });
      for (const [id, text] of [['short-commits', 'Keep commit titles under 60 characters'], ['tilt-hull', 'Tilt the hull, never the deck']]) fs.writeFileSync(path.join(mem, `${id}.md`), `---\nname: ${id}\ndescription: ${text}\ntype: feedback\n---\n${text}.\n`);
    },
  });
}
// --screen pages: Rules on what the board really holds (PAGE-010): two
// repeated asks, each typed in a paper-boat and a garden-planner session (the
// repeats seed, loaded at the first look as a board loads it at its start),
// and paper-boat's memory, where the check writes its notes once it saw the
// empty state. The page's Run starts a real approval in this test's daemon,
// and its asks type into garden-planner's session at its prompt (the fake
// cmux's prompt box): every POST the screen makes gets the hub's 2xx.
const RULES_FILE = path.join(OUT, 'rules-env.json');
if (PAGES) {
  const PHP = path.join(PD, 'hub', 'home'), PR = path.join(PHP, 'Projects');
  const cpdP = (f) => path.join(PHP, '.claude', 'projects', f.replace(/[^A-Za-z0-9-]/g, '-'));
  const src = (id) => ({ label: id, folder: path.join(PR, id), memory: path.join(cpdP(path.join(PR, id)), 'memory'), claudeMd: path.join(PR, id, 'CLAUDE.md'), agentsMd: path.join(PR, id, 'AGENTS.md') });
  const seedFile = path.join(PD, 'repeats-seed.json');
  const first = screenHub.prepare;
  Object.assign(screenHub, {
    runtime: run,
    env: { ...screenHub.env, RAVENRY_DAEMON_BIN: path.join(APP, 'Contents', 'MacOS', 'ravenryd'), MC_REPEATS_SEED: seedFile },
    settings: { ruleSources: [src('paper-boat'), src('garden-planner')] },
    prepare: (a) => {
      const r = first(a);
      const said = { 'rp-run-tests': ['Run the tests before a commit, please.', 'Again: run the tests before a commit.'], 'use-pnpm': ['Use pnpm, not npm, here.', 'Use pnpm, not npm, again.'] };
      const sessions = [['f1f1f1f1-0000-4000-8000-0000000000f1', 'paper-boat', 0], ['f2f2f2f2-0000-4000-8000-0000000000f2', 'garden-planner', 1]];
      const refs = {};
      for (const [sid, id, k] of sessions) {
        const dir = cpdP(path.join(PR, id));
        fs.mkdirSync(dir, { recursive: true });
        const lines = [];
        Object.entries(said).forEach(([cid, texts], j) => {
          const ts = new Date(Date.now() - (60 - 10 * k - j) * 3600000).toISOString();
          lines.push(JSON.stringify({ type: 'user', uuid: `u-${sid}-${cid}`, sessionId: sid, timestamp: ts, cwd: path.join(PR, id), isSidechain: false, message: { role: 'user', content: texts[k] } }));
          (refs[cid] ||= []).push([sid, ts]);
        });
        fs.writeFileSync(path.join(dir, `${sid}.jsonl`), lines.join('\n') + '\n');
      }
      fs.writeFileSync(seedFile, JSON.stringify({ cutoff: null, clusters: [
        { id: 'rp-run-tests', rule: 'Run the tests before a commit', line: '- Run the tests before a commit. (run-tests)', match: null, quote: { session: 'f1f1f1f1', excerpt: 'Run the tests before a commit', name: 'paper-boat' }, refs: refs['rp-run-tests'] },
        { id: 'use-pnpm', rule: 'Use pnpm, not npm', line: '- Use pnpm, not npm. (use-pnpm)', match: null, quote: { session: 'f1f1f1f1', excerpt: 'Use pnpm, not npm', name: 'paper-boat' }, refs: refs['use-pnpm'] },
      ] }));
      return r;
    },
  });
  fs.writeFileSync(RULES_FILE, JSON.stringify({ memory: path.join(cpdP(path.join(PR, 'paper-boat')), 'memory'), global: path.join(PHP, '.claude', 'CLAUDE.md'), projectClaudeMd: path.join(PR, 'paper-boat', 'CLAUDE.md'), fake: path.join(PD, 'hub', 'fake-cmux.json') }));
}
// --screen restart (SelfTestRestart.swift, SESS-053, the restart picture C):
// the board's running file is from an older boot (MC_BOOT_TIME stands in for
// this Mac's start), with four sessions that ran before it in paper-boat,
// notes-app, harbour-light and garden-planner (restart-fixture.mjs; nothing
// runs them now). Resume all starts stand-ins of claude and codex, first on
// the board's PATH, in panes of this test's daemon; each says its
// SessionStart through `ravenryd hook` 1.5 s after it starts, so a resume is
// seen going.
const RESTART = SCREEN === 'restart';
if (RESTART) {
  const R = restartBoard({ dir: tmp, rd: path.join(APP, 'Contents', 'MacOS', 'ravenryd') });
  const first = screenHub.prepare;
  Object.assign(screenHub, {
    runtime: run,
    extra: [...(screenHub.extra || []), ...R.extra],
    env: { ...screenHub.env, ...R.env },
    prepare: (a) => { first?.(a); R.prepare(a); },
  });
}
const hub = await startDemoHub({ dir: PAGES ? path.join(PD, 'hub') : path.join(tmp, 'hub'), port, ...screenHub, ...(process.env.SIDETEST_HUB_DIR ? { hubDir: path.resolve(process.env.SIDETEST_HUB_DIR) } : {}) });
// --screen home: the person typed to garden-planner's session in its terminal tab just before the launch (the
// relaunch of 2026-12-02 opened on that tab): the hub's openOn, which the Desk shows as that session's chat.
if (SCREEN === 'home') {
  const g = hub.sessions?.['garden-planner'];
  if (g?.transcript) fs.appendFileSync(g.transcript, JSON.stringify({ type: 'user', cwd: g.folder, sessionId: g.sid, timestamp: new Date().toISOString(), message: { role: 'user', content: 'Go on.' } }) + '\n');
  for (let i = 0; i < 100 && (await hub.state()).openOn?.projectId !== 'garden-planner'; i++) await sleep(150);
}
const sbDrive = SB ? sessbDriver({ hub: { current: hub }, sb: SB, sock, APP, env }) : null;
if (SB) { const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8')); fs.writeFileSync(hub.fake, JSON.stringify({ ...f, closeSurfaces: true, newSurfaces: true })); }
const proxy = WRITE ? await trafficProxy(hub.url, path.join(OUT, 'hub-traffic.jsonl')) : null;
// --screen sessions: the fake cmux closes a tab when asked (its Claude ends) and opens one for Reopen.
// --screen plan, review and pages: each session's cmux tab plays Claude's prompt box, so a
// message the board types there (a plan paused or resumed, review comments sent, a page's ask) is taken
// (fake-cmux "prompts", what was sent kept in its "sent"), not refused.
if (SCREEN === 'plan' || SCREEN === 'review' || SCREEN === 'controls' || SCREEN === 'reply' || PAGES || ANSWERS) { const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8')); f.prompts = Object.fromEntries((f.workspaces || []).flatMap((w) => (w.surfaces || []).map((s) => [s.id, { body: '', ...(SCREEN === 'reply' && s.id === 'sf-3' ? { typed: 'abc' } : {}) }]))); fs.writeFileSync(hub.fake, JSON.stringify(f)); }
if (SESSIONS_SCREEN || !SCREEN) { const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8')); fs.writeFileSync(hub.fake, JSON.stringify({ ...f, closeSurfaces: true, newSurfaces: true, ...(SESSIONS_SCREEN ? { focusLog: true } : {}) })); }
// --screen desk: the sessions the Desk types into play Claude's prompt box (a draft typed in letter-press's),
// site-builder's tab its permission dialog, and the ones asked answer with a turn of their own (desk-fixture.mjs).
const DESK_SF = SCREEN === 'desk' || PASTE || BANG || CHATFAST ? deskPrompts(hub) : null;
const deskReactStop = SCREEN === 'desk' || PASTE || BANG || CHATFAST ? deskReact(hub) : null;
// --screen sessions: a project with a brief and no earlier conversation (the project page's New session here and Open brief).
if (SESSIONS_SCREEN) { fs.mkdirSync(path.join(hub.root, 'old-notes'), { recursive: true }); fs.writeFileSync(path.join(hub.root, 'old-notes', 'BRIEF.md'), '# Old notes\n\nGoal: Keep the notes from before the app.\n'); }
// --screen sessions: what the app asks the driver for (<result>.do-N, answered in <result>.done-N):
// "cmux" a process of session `sid` in cmux (a sleep of ours, listed as ps would list it) and every
// stand-in that started, listed with its pane; then a pane the hub has not seen, so it reads the
// processes again at once. "read" the fake cmux's focus log. "arrive" a question on a session.
const ours = new Set(), sleeps = [];
let doSeen = 0;
let WT = null;
async function doRequests() {
  const f = `${result}.do-${doSeen + 1}`;
  if (!fs.existsSync(f)) return;
  doSeen++;
  let req = {};
  try { req = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* empty */ }
  let ans = { ok: true };
  // "arrive": a question arrives on the first of these projects whose session still reports (the screen closed some).
  if (req.do === 'arrive') for (const id of req.projects || []) { try { await hub.arrive(id, req.question); ans.project = id; break; } catch (e) { (ans.errors ||= []).push(`${id}: ${e.message}`); } }
  // "unowned": a session at work in a cmux workspace whose folder no project holds (Not in a project, Add to a project);
  // "end": that session ends (its process gone, its SessionEnd), its tab closed.
  const UW = '3A000000-0000-4000-8000-0000000000B1', US = '5F000000-0000-4000-8000-0000000000B1', USID = 'f6f6f6f6-0000-4000-8000-000000000006';
  const evOf = (sid) => path.join(hub.home, '.ravenry', 'events', `${sid}.jsonl`);
  if (req.do === 'unowned') {
    const folder = path.join(hub.home, 'Scratch', 'tide-notes');
    fs.mkdirSync(folder, { recursive: true });
    const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8'));
    f.workspaces.push({ id: UW, ref: 'workspace:9', title: 'tide-notes', cwd: folder, surfaces: [{ id: US, ref: 'surface:9', title: '✳ Sort the tide notes' }] });
    f.screens[US] = 'Claude Code\n\n> Sort the tide notes by harbour\n\n  Working...\n';
    fs.writeFileSync(hub.fake, JSON.stringify(f));
    const s = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
    sleeps.push(s); ours.add(s.pid);
    const ps = JSON.parse(fs.readFileSync(hub.ps, 'utf8'));
    ps.push({ pid: s.pid, ppid: 1, rssKb: 300000, startedAt: new Date().toISOString(), command: `claude --resume ${USID}`, cwd: folder, env: `TERM_PROGRAM=ghostty CMUX_WORKSPACE_ID=${UW} CMUX_SURFACE_ID=${US}` });
    fs.writeFileSync(hub.ps, JSON.stringify(ps));
    const ev = (event, extra = {}) => JSON.stringify({ at: new Date().toISOString(), event, session_id: USID, cwd: folder, workspace_id: UW, surface_id: US, terminal: 'cmux', claude_pid: s.pid, ...extra });
    fs.writeFileSync(evOf(USID), [ev('SessionStart', { source: 'startup', model: 'claude-opus-5-5' }), ev('UserPromptSubmit', { prompt: 'Sort the tide notes by harbour' })].join('\n') + '\n');
    Object.assign(ans, { project: `ws:${UW}`, surface: US, sid: USID, pid: s.pid });
  }
  if (req.do === 'end') {
    for (const s of sleeps) if (s.pid && JSON.parse(fs.readFileSync(hub.ps, 'utf8')).some((p) => p.pid === s.pid && p.cwd.endsWith('tide-notes'))) { try { s.kill(); } catch { /* gone */ } }
    fs.appendFileSync(evOf(req.sid), JSON.stringify({ at: new Date().toISOString(), event: 'SessionEnd', session_id: req.sid, reason: 'prompt_input_exit', terminal: 'cmux', workspace_id: UW, surface_id: US }) + '\n');
    const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8'));
    f.workspaces = f.workspaces.filter((w) => w.id !== UW);
    fs.writeFileSync(hub.fake, JSON.stringify(f));
  }
  // --screen chatfast, a hand-off (SelfTestDeskHandOff.swift): a session hands off (its fresh session started at once, or
  // its tab waiting until "fresh-starts"), and a session ends, its tab closed (demo-hub.mjs handoff, freshStarts, end).
  if (req.do === 'handoff') Object.assign(ans, await hub.handoff(req.project, { start: req.start !== false, topic: req.topic || null }));
  if (req.do === 'fresh-starts') await hub.freshStarts(req.project);
  if (req.do === 'session-end') await hub.end(req.project);
  if (req.do === 'read') ans.text = (() => { try { return fs.readFileSync(hub.fake + '.focus.log', 'utf8'); } catch { return ''; } })();
  // --screen desk, back to the worker (SelfTestDeskSendBack.swift, docs/CHECKER.md step 5): paper-boat's session plays
  // Claude Code's prompt box (what the board types into it kept in its "sent"); its checker pane fails its test check
  // again, the k-th time (proofs-fixture.mjs deskProofAgain); what was typed into it.
  // --screen nowline: letter-press's turn ends with one agent still at work (desk-fixture.mjs deskOneAgent).
  if (req.do === 'one-agent') Object.assign(ans, deskOneAgent(hub, 'letter-press'));
  if (req.do === 'boat-prompt') {
    const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8'));
    const id = DEMO_SESSIONS['paper-boat'][2];
    const scr = (f.screens && f.screens[id]) || '';
    const at = scr.lastIndexOf('\n❯ \n');
    const body = at > 0 ? scr.slice(0, scr.lastIndexOf('\n', at - 1) + 1) : scr;
    f.prompts = f.prompts || {};
    if (!f.prompts[id]) f.prompts[id] = { body, typed: '' };
    fs.writeFileSync(hub.fake, JSON.stringify(f));
    ans.surface = id;
  }
  if (req.do === 'checker-fail') ans.out = await deskProofAgain({ tmp, k: Number(req.k) || 1, sleep });
  // --screen desk, a pick answered in words (SelfTestDeskPickWords.swift): a real `ravenry pick` started, waiting; then
  // what it printed once it ended, and its exit code (up to 20 s).
  if (req.do === 'usage-asked' && DESK_USE) ans.asked = (() => { try { return fs.readFileSync(DESK_USE.log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } })();
  if (req.do === 'rec-start' && DESK_REC) ans.pid = DESK_REC.start(req.kind);
  if (req.do === 'rec-out' && DESK_REC) { for (let i = 0; i < 200 && !DESK_REC.result(req.kind); i++) await sleep(100); Object.assign(ans, DESK_REC.result(req.kind) || { out: null, code: null }); }
  if (req.do === 'pick-words' && DESK_PW) ans.pid = DESK_PW.start();
  // --screen desk, a session's pick and long ask in its chat (SelfTestDeskChatCalls.swift deskChatCardsFit): asked from
  // garden-planner's pane, each waiting until answered.
  if (req.do === 'chat-cards' && DESK_CC) ans.pids = DESK_CC.start();
  if (req.do === 'chat-cards-stop' && DESK_CC) DESK_CC.stop();
  if (req.do === 'pick-words-out' && DESK_PW) { for (let i = 0; i < 200 && !DESK_PW.result(); i++) await sleep(100); Object.assign(ans, DESK_PW.result() || { out: null, code: null }); }
  // --screen desk, a piece of work in its own worktree (SelfTestDeskWorktree.swift, worktree-fixture.mjs, docs/CHECKER.md
  // step 6): made through Talk's Start it in bike-shop, a repository of its own; changes in the main folder in its
  // Accept's way, and gone; a commit on main after its Accept.
  if (req.do === 'wt-make') { try { WT = await worktreeWork({ url: hub.url, root: hub.root, home: hub.home }); Object.assign(ans, { id: WT.id, title: WT.title, folder: WT.folder }); } catch (e) { Object.assign(ans, { ok: false, error: e.message }); } }
  if (req.do === 'wt-dirty' && WT) WT.dirty();
  if (req.do === 'wt-clean' && WT) WT.clean();
  if (req.do === 'wt-move' && WT) ans.commit = WT.moveMain();
  if (req.do === 'boat-typed') { const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8')); const pr = (f.prompts || {})[DEMO_SESSIONS['paper-boat'][2]]; ans.sent = (pr && pr.sent) || []; }
  if (req.do === 'cmux') {
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    // A stand-in a move just started: its shell may take a moment to say so.
    const fresh = () => (fs.existsSync(STAND_IN + '.log') ? fs.readFileSync(STAND_IN + '.log', 'utf8').trim().split('\n') : []).some((l) => { const pid = Number(l.split(' ')[0]); return pid && !ours.has(pid) && alive(pid); });
    for (let i = 0; req.standin && i < 100 && !fresh(); i++) await sleep(100);
    let ps = JSON.parse(fs.readFileSync(hub.ps, 'utf8')).filter((p) => !ours.has(p.pid) || alive(p.pid));
    const s = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
    sleeps.push(s);
    ours.add(s.pid);
    ps.push({ pid: s.pid, ppid: 1, rssKb: 250000, startedAt: new Date().toISOString(), command: `claude --resume ${req.sid}`, cwd: path.join(hub.root, req.project), env: `TERM_PROGRAM=ghostty CMUX_WORKSPACE_ID=3A000000-0000-4000-8000-00000000AAAA CMUX_SURFACE_ID=5F000000-0000-4000-8000-${String(s.pid).padStart(12, '0')}` }); // ids as cmux gives them (36 characters)
    for (const l of (fs.existsSync(STAND_IN + '.log') ? fs.readFileSync(STAND_IN + '.log', 'utf8').trim().split('\n') : [])) {
      const [pid, pane, sid, cwd] = l.split(' ');
      (ans.standins ||= []).push(`${pid} ${pane} ${ours.has(Number(pid)) ? 'listed' : alive(Number(pid)) ? 'alive' : 'gone'}`);
      if (!pid || ours.has(Number(pid)) || !alive(Number(pid))) continue;
      ours.add(Number(pid));
      ps.push({ pid: Number(pid), ppid: 1, rssKb: 280000, startedAt: new Date().toISOString(), command: `claude --resume ${sid}`, cwd, env: `TERM_PROGRAM=ravenry RAVENRY_PANE=${pane}` });
      // Its hook's SessionStart, as Claude's would say it: the session is this process's now.
      fs.appendFileSync(path.join(hub.home, '.ravenry', 'events', `${sid}.jsonl`), JSON.stringify({ at: new Date().toISOString(), event: 'SessionStart', session_id: sid, cwd, source: 'resume', claude_pid: Number(pid), terminal: 'ravenry', terminal_id: pane }) + '\n');
    }
    fs.writeFileSync(hub.ps, JSON.stringify(ps));
    execFileSync(path.join(APP, 'Contents', 'MacOS', 'ravenryd'), ['new', '--socket', sock, '--json', '--', '/bin/sleep', '20'], { env });
    ans.pid = s.pid;
  }
  // Whole or not at all (written aside, then renamed): the app reads it as soon as it is there.
  fs.writeFileSync(`${result}.done-${doSeen}.part`, JSON.stringify(ans));
  fs.renameSync(`${result}.done-${doSeen}.part`, `${result}.done-${doSeen}`);
}
const sq = (x) => `'${String(x).replace(/'/g, `'\\''`)}'`;
const hookLine = (bin, S, ev, sid = S.sid) => `printf '%s' ${sq(JSON.stringify({ hook_event_name: ev, session_id: sid, cwd: S.folder, transcript_path: S.transcript, ...(ev === 'SessionStart' ? { source: 'startup', model: 'claude-opus-5-5' } : { prompt: '' }) }))} | ${sq(bin)} hook --assistant claude >/dev/null 2>&1`;
let OLDER = null;
if (DAEMONS) {
  const S = hub.sessions['recipe-box'];
  fs.mkdirSync(STAND, { recursive: true });
  const pidFile = path.join(STAND, 'old-claude.pid');
  // Mid-turn on the older daemon: a prompt with no Stop after it.
  const old = path.join(STAND, 'claude-old');
  fs.writeFileSync(old, [`echo $$ > ${sq(pidFile)}`, hookLine(OLD, S, 'SessionStart'), hookLine(OLD, S, 'UserPromptSubmit'),
    `printf '\\033]0;Old recipe import\\007'`, `printf 'Claude Code (a stand-in) on the older ravenryd\\n\\n> Import the old recipes\\n\\n  Working...\\n'`, 'exec sleep 100000'].join('\n') + '\n');
  // The resume: logged, then it says it runs in its new pane.
  // The moved one says it started (its folder's hook, its process listed); a continued one only runs.
  fs.writeFileSync(NEW_CLAUDE, ['#!/bin/sh', `echo "$PWD|$*" >> ${sq(RESUMED)}`, `echo "$2 $RAVENRY_PANE" >> ${sq(PANES)}`,
    `if [ "$2" = ${sq(S.sid)} ]; then`, `echo "$$ $RAVENRY_PANE" > ${sq(NEW_PID)}`, hookLine(NEW, S, 'SessionStart').replace(`"session_id":"${S.sid}"`, `"session_id":"'"$2"'"`), 'fi',
    `printf 'Claude Code (a stand-in), resumed on the newer ravenryd\\n\\n> '`, 'exec sleep 100000'].join('\n') + '\n', { mode: 0o755 });
  const out = execFileSync(OLD, ['new', '--socket', sock, '--cwd', S.folder, '--name', 'Old recipe import', '--label', 'ravenry.session=claude', '--json', '--',
    '/bin/sh', '-c', `/bin/sh ${sq(old)}; exec /bin/zsh -f -i`], { env, encoding: 'utf8' });
  const j = JSON.parse(out);
  const pane = j.id || j.pane?.id;
  let pid = 0;
  for (let i = 0; i < 100 && !pid; i++) { try { pid = Number(fs.readFileSync(pidFile, 'utf8').trim()); } catch { await sleep(50); } }
  if (!pane || !pid) throw new Error(`the older Claude stand-in did not start: ${out}`);
  // Its process, as ps lists one in a Ravenry pane.
  const ps = JSON.parse(fs.readFileSync(hub.ps, 'utf8'));
  ps.push({ pid, ppid: 1, rssKb: 310000, startedAt: new Date(Date.now() - 120000).toISOString(), command: `claude --resume ${S.sid}`, cwd: S.folder, env: `TERM_PROGRAM=ravenry RAVENRY_PANE=${pane}` });
  fs.writeFileSync(hub.ps, JSON.stringify(ps));
  OLDER = { pane, pid, sid: S.sid, folder: S.folder };
}
// --screen desk: garden-planner's Claude stand-in in its pane, at its prompt.
const DESK_R = DESK ? await deskStandIn({ hub, sock, rd: path.join(APP, 'Contents', 'MacOS', 'ravenryd'), env, tmp, hookLine, sleep }) : null;
const DESK_CC = DESK_R ? chatCards({ tmp, rd: path.join(APP, 'Contents', 'MacOS', 'ravenryd'), sock, env, pane: DESK_R.pane, cwd: path.join(hub.root, 'garden-planner') }) : null;
// --screen desk: the proofs (proofs-fixture.mjs, docs/CHECKER.md): checker panes named by the person write their records
// with `ravenry proof`; a pane that checks nothing is refused, and so is a pane that tries the person's Proven by me.
// --screen desk: notes-app in git, for its checker (SelfTestDeskChecker.swift); before its proofs, which name its commit.
if (DESK) { const st = await hub.state(); const f = ((st.projects || []).find((x) => x.id === 'notes-app') || {}).folder; if (f) checkerRepo(f, user); }
const DESK_P = DESK ? await deskProofs({ hub, sock, rd: path.join(APP, 'Contents', 'MacOS', 'ravenryd'), env, tmp, sleep }) : null;
// --screen perf: seven calls waiting.
const PERF_CALLS = PERF ? perfCalls({ tmp, rd: path.join(APP, 'Contents', 'MacOS', 'ravenryd'), sock, env, root: hub.root }) : null;
const result = path.join(OUT, 'sidetest.json');
// --screen chatfast: reel-maker's transcript, for the app to write into as Claude Code does.
if (CHATFAST) { fs.writeFileSync(result + '.transcript', hub.transcript('reel-maker')); fs.writeFileSync(result + '.fake', hub.fake); }
// --screen machines: every shape the page draws, with the hub's own cards.
const FIXTURE = path.join(OUT, 'machines-fixture.json');
// --screen cards: one checkpoint of each kind with the hub's words, on the demo's sessions.
const CARDS = path.join(OUT, 'cards-fixture.json');
// --screen cards: agents in panes of the test daemon ask, propose a command, ask
// for a secret and show a pick (ravenry ask/approve/secret/pick), each waiting
// for its answer into a file; the cards' fixture keeps its words and lists
// these real ids (`real`), which the self-test answers when an answer should
// land (SelfTestCardsReal.swift); its made-up ids stay for the refusals.
const CP = path.join(tmp, 'cp');
const AGENTS = { ask: [], approve: [], secret: [], pick: [] };
async function realCheckpoints() {
  fs.mkdirSync(path.join(CP, 'bin'), { recursive: true });
  const rd = path.join(APP, 'Contents', 'MacOS', 'ravenryd');
  fs.symlinkSync(rd, path.join(CP, 'bin', 'ravenry'));
  const pics = [[0, [196, 86, 64]], [0.12, [72, 120, 190]], [-0.08, [90, 160, 96]]].map(([tilt, hull], n) => { const f = path.join(CP, `boat-${n}.png`); fs.writeFileSync(f, boatPng(tilt, hull)); return f; });
  const make = (kind, n, before, after = '') => {
    const name = `${kind}-${n}`, id = path.join(CP, `${name}.id`), out = path.join(CP, `${name}.out`);
    const sh = `export PATH=${sq(path.join(CP, 'bin'))}:/usr/bin:/bin; ${before} --no-wait ${after} > ${sq(id)} 2>&1; ravenry checkpoint "$(cat ${sq(id)})" --wait > ${sq(out)} 2>&1; echo "EXIT $?" >> ${sq(out)}; exec sleep 100000`;
    execFileSync(rd, ['new', '--socket', agentSock, '--cwd', user, '--name', name, '--json', '--', '/bin/sh', '-c', sh], { env: { ...env, RAVENRY_RUNTIME_DIR: AGENT_RUN } });
    AGENTS[kind].push({ name, idFile: id, out, file: path.join(CP, `${name}.file`) });
  };
  for (let n = 0; n < 3; n++) make('ask', n, `ravenry ask ${sq('Tilt the hull with the slope too, or keep it level?')} --option ${sq('Tilt it with the slope')} --option ${sq('Keep it level')} --option ${sq('Try both and show me')} --text`);
  for (let n = 0; n < 4; n++) make('approve', n, `ravenry approve --why ${sq('The settings screen is done.')} --warn ${sq('It publishes the beta.')}`, `-- /bin/sh -c ${sq(`echo approved-${n} > ${path.join(CP, `approve-${n}.file`)}`)}`);
  for (let n = 0; n < 3; n++) make('secret', n, `ravenry secret ${sq('Paste the Cloudflare API token for the map tiles')} --env TILES_TOKEN`, `-- /bin/sh -c ${sq(`printf %s "$TILES_TOKEN" > ${path.join(CP, `secret-${n}.file`)}`)}`);
  for (let n = 0; n < 3; n++) make('pick', n, `ravenry pick ${sq('Which hull shape for the boat?')} ${['Flat hull', 'V hull', 'Round hull'].map((l, i) => `--variant ${sq(`${l}=${pics[i]}`)}`).join(' ')}`);
  const ids = () => Object.values(AGENTS).flat().map((a) => { try { return fs.readFileSync(a.idFile, 'utf8').trim(); } catch { return ''; } });
  for (let i = 0; i < 100 && !ids().every((x) => /^c[a-z0-9]{6,}$/.test(x)); i++) await sleep(100);
  for (const a of Object.values(AGENTS).flat()) a.id = fs.readFileSync(a.idFile, 'utf8').trim();
  // The hub lists them (it follows this daemon) before the app starts.
  let listed = [];
  for (let i = 0; i < 100; i++) { const st = await hub.state(); listed = (st.checkpoints || []).map((c) => c.id); if (Object.values(AGENTS).flat().every((a) => listed.includes(a.id))) break; await sleep(200); }
  const missing = Object.values(AGENTS).flat().filter((a) => !listed.includes(a.id));
  if (missing.length) console.log(`sidetest: the hub does not list ${missing.map((a) => `${a.name} ${a.id}`).join(', ')}; it lists ${listed.join(', ') || 'none'}\n${hub.log().split('\n').filter((l) => /daemon|checkpoint|ravenryd/i.test(l)).slice(-8).join('\n')}`);
}
if (SCREEN === 'cards') {
  await realCheckpoints();
  const cps = cardFixtures(await hub.state(), path.join(hub.home, '.ravenry'));
  for (const c of cps) c.real = (AGENTS[c.kind] || []).map((a) => a.id);
  fs.writeFileSync(CARDS, JSON.stringify(cps));
}
// --screen pickzoom (SelfTestPickZoom.swift): an agent in a pane of the test
// daemon waits on a real `ravenry pick` of four big pictures, each with its
// words; the fixture is the hub's own copy of it, put on a demo session so
// the panel shows its card. SIDETEST_PICK_PICTURES (four paths, ":" between)
// picks the pictures; else four are drawn here, three wide and one tall.
const PZ = { name: 'pickzoom', out: path.join(tmp, 'pickzoom.out'), idFile: path.join(tmp, 'pickzoom.id') };
/** A w x h PNG: bands of colour with a grid every 100 px, so a crop or a squeeze shows. */
function gridPng(w, h, a, b) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const c = x % 100 < 3 || y % 100 < 3 ? [240, 240, 240] : (Math.floor(x / 300) + Math.floor(y / 300)) % 2 ? a : b;
      raw.set(c, y * (w * 3 + 1) + 1 + x * 3);
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// --screen pickbig (SelfTestPickBig.swift): the same, with three sheets of
// 3520 x 4600 (a pick of pictures that size showed three blank tiles).
// pickzoom's third is recommended, with a reason longer than two lines; pickbig recommends none.
const LONG_WHY = 'It is the one screen the others wait on: nothing runs from the phone before Face ID says yes, the secret field is the part people hesitate over, and building it first shows early whether the wait on the Mac feels right with the phone in your hand and the app in the background';
if (SCREEN === 'pickzoom' || SCREEN === 'pickbig') {
  const big = SCREEN === 'pickbig';
  const dir = path.join(tmp, 'pz');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  const rd = path.join(APP, 'Contents', 'MacOS', 'ravenryd');
  fs.symlinkSync(rd, path.join(dir, 'bin', 'ravenry'));
  let pics = (process.env.SIDETEST_PICK_PICTURES || '').split(':').filter(Boolean);
  if (big) pics = [[70, 110, 170], [180, 90, 60], [80, 150, 90]].map((a, n) => { const f = path.join(dir, `tall-${n}.png`); fs.writeFileSync(f, gridPng(3520, 4600, a, a.map((c) => c >> 1))); return f; });
  else if (pics.length !== 4) pics = [[3030, 2364, [70, 110, 170], [40, 60, 90]], [3030, 2364, [180, 90, 60], [90, 45, 30]], [1530, 2364, [80, 150, 90], [40, 75, 45]], [2530, 2364, [150, 150, 60], [75, 75, 30]]].map(([w, h, a, b], n) => { const f = path.join(dir, `sheet-${n}.png`); fs.writeFileSync(f, gridPng(w, h, a, b)); return f; });
  const labels = big ? ['Harbour', 'Tide table', 'Lighthouse'] : ['Pairing', 'Alerts', 'Run and secret', 'Launch Ink'];
  const says = big ? ['The harbour map, full height.', 'The week\u2019s tides in one column.', 'The lighthouse page, its photo on top.'] : ['Scan the QR code, or type the code, then Connected.', 'The ask, the iOS sheet, and alerts on the lock screen.', 'Face ID before Run, and the secret field.', 'The Mac\u2019s Ink on the iPhone, dark and light.'];
  const pick = `ravenry pick ${sq(big ? 'Which tall page should I build?' : 'Which iPhone screens should I build first?')} ${labels.map((l, i) => `--variant ${sq(`${l}=${pics[i]}`)} --describe ${sq(`${l}=${says[i]}`)}`).join(' ')}${big ? '' : ` --recommended ${sq('Run and secret')} --because ${sq(LONG_WHY)}`}`;
  const sh = `export PATH=${sq(path.join(dir, 'bin'))}:/usr/bin:/bin; ${pick} --no-wait > ${sq(PZ.idFile)} 2>&1; ravenry checkpoint "$(cat ${sq(PZ.idFile)})" --wait > ${sq(PZ.out)} 2>&1; echo "EXIT $?" >> ${sq(PZ.out)}; exec sleep 100000`;
  execFileSync(rd, ['new', '--socket', agentSock, '--cwd', user, '--name', 'pickzoom', '--json', '--', '/bin/sh', '-c', sh], { env: { ...env, RAVENRY_RUNTIME_DIR: AGENT_RUN } });
  for (let i = 0; i < 100 && !/^c[a-z0-9]{6,}$/.test((() => { try { return fs.readFileSync(PZ.idFile, 'utf8').trim(); } catch { return ''; } })()); i++) await sleep(100);
  PZ.id = fs.readFileSync(PZ.idFile, 'utf8').trim();
  let cp = null;
  for (let i = 0; i < 100 && !cp; i++) { const st = await hub.state(); cp = (st.checkpoints || []).find((c) => c.id === PZ.id) || null; if (!cp) await sleep(200); }
  if (!cp) console.log(`sidetest: the hub does not list the pick ${PZ.id}`);
  const st = await hub.state();
  const p = (st.projects || []).find((x) => (x.sessions || []).length) || {};
  const s = (p.sessions || [])[0] || {};
  fs.writeFileSync(CARDS, JSON.stringify(cp ? [{ ...cp, projectId: p.id, project: p.name, surfaceId: s.surfaceId }] : []));
}
// --screen pickvideo (SelfTestPickVideo.swift): an agent waits on a real
// `ravenry pick` of a video (A, 640x360, 6 s, H.264, made here with ffmpeg
// or SIDETEST_PICK_VIDEO), a page that holds the same video as a data: URI
// (B), a picture (C) and a second video (D, SIDETEST_PICK_VIDEO2 or made
// here); the fixture is the hub's copy of it once the hub has kept every
// variant and found B's video, on a demo session. Then the agent's files
// change and go (A cut short, as a render rewriting it in place, B and D
// removed): the hub's copies are the only source from then on.
// The card reaches the window first as the agent's daemon holds it (its own
// copy, `ravenryd checkpoints --json`: no `video`, no `videoType`), as the
// app gets it from a daemon of its own before the hub's (the webm round's
// second part, 2026-11-17: on the Mac a VP8 next to an AV1 that copy's
// first frames showed "This video can't play here").
//
// SIDETEST_PICK_MIX=VP9,VP8,AV1 (three .webm paths): the card is those three
// videos only, A B C, as the one sent to the person's Mac that day
// (SelfTestPickVideo.swift screenPickVideoMix): each that this Mac decodes
// shows its first frame and plays, the one it cannot shows the still.
const PV_MIME = { mp4: 'video/mp4', m4v: 'video/x-m4v', mov: 'video/quicktime', webm: 'video/webm' };
const PV = { name: 'pickvideo', out: path.join(tmp, 'pickvideo.out'), idFile: path.join(tmp, 'pickvideo.id') };
if (SCREEN === 'pickvideo') {
  const dir = path.join(tmp, 'pv');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  const rd = path.join(APP, 'Contents', 'MacOS', 'ravenryd');
  fs.symlinkSync(rd, path.join(dir, 'bin', 'ravenry'));
  const ff = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f)) || 'ffmpeg';
  // A clip given keeps its own type (.webm, .mov): the variant and the page's data: URI say it.
  const made = (name, src) => { const f = path.join(dir, src ? name.replace(/\.mp4$/, path.extname(src).toLowerCase()) : name); if (src) fs.copyFileSync(src, f); else execFileSync(ff, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-y', f]); return f; };
  const sizeOf = (f) => { try { return execFileSync(ff.replace(/ffmpeg$/, 'ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=s=x:p=0', f], { encoding: 'utf8' }).trim(); } catch { return '640x360'; } };
  const codecOf = (f) => { try { return execFileSync(ff.replace(/ffmpeg$/, 'ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim(); } catch { return ''; } };
  PV.mix = (process.env.SIDETEST_PICK_MIX || '').split(',').filter(Boolean);
  let vars, gone;
  if (PV.mix.length) {
    // The card sent to the person's Mac: three videos, labelled by their codec.
    const clips = PV.mix.map((src, k) => made(`clip-${'abc'[k]}.mp4`, src));
    vars = clips.map((f) => [codecOf(f).toUpperCase(), f, `A ${codecOf(f).toUpperCase()} WebM.`]);
    PV.sizes = clips.map(sizeOf);
    PV.codecs = vars.map(([l, f]) => [l, path.basename(f), codecOf(f)]);
    gone = () => clips.forEach((f) => fs.rmSync(f));
  } else {
    const clip = made('take-one.mp4', process.env.SIDETEST_PICK_VIDEO || '');
    const clip2 = made('take-three.mp4', process.env.SIDETEST_PICK_VIDEO2 || '');
    PV.sizes = [sizeOf(clip), sizeOf(clip2)];
    const page = path.join(dir, 'take-two.html');
    fs.writeFileSync(page, `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#0d0f12;height:100%;display:flex;align-items:center;justify-content:center}video{max-width:100%;max-height:100vh}</style></head><body><video src="data:${PV_MIME[path.extname(clip).slice(1)] || 'video/mp4'};base64,${fs.readFileSync(clip).toString('base64')}" controls autoplay muted loop playsinline></video></body></html>`);
    const pic = path.join(dir, 'still.png');
    fs.writeFileSync(pic, gridPng(1280, 720, [70, 110, 170], [40, 60, 90]));
    vars = [['Take one', clip, 'The clip as it is.'], ['Take two', page, 'The same clip in a page.'], ['Still', pic, 'A picture, for once.'], ['Take three', clip2, 'Another clip.']];
    PV.codecs = [['Take one', path.basename(clip), codecOf(clip)], ['Take three', path.basename(clip2), codecOf(clip2)]];
    // A render rewriting A in place (cut short, no moov), B and D removed.
    gone = () => { fs.writeFileSync(clip, fs.readFileSync(clip).subarray(0, 4096)); fs.rmSync(page); fs.rmSync(clip2); };
  }
  const pick = `ravenry pick ${sq('Which take should I keep?')} ${vars.map(([l, f, w]) => `--variant ${sq(`${l}=${f}`)} --describe ${sq(`${l}=${w}`)}`).join(' ')}${PV.mix.length ? '' : ` --recommended ${sq('Take two')} --because ${sq('It plays the same and the page keeps its own controls')}`}`;
  // What pick says on stderr when it makes the card (a video some clients cannot play) apart from the id it prints.
  PV.notes = path.join(tmp, 'pickvideo.notes');
  const sh = `export PATH=${sq(path.join(dir, 'bin'))}:/usr/bin:/bin; ${pick} --no-wait > ${sq(PV.idFile)} 2> ${sq(PV.notes)}; ravenry checkpoint "$(cat ${sq(PV.idFile)})" --wait > ${sq(PV.out)} 2>&1; echo "EXIT $?" >> ${sq(PV.out)}; exec sleep 100000`;
  execFileSync(rd, ['new', '--socket', agentSock, '--cwd', user, '--name', 'pickvideo', '--json', '--', '/bin/sh', '-c', sh], { env: { ...env, RAVENRY_RUNTIME_DIR: AGENT_RUN } });
  for (let i = 0; i < 100 && !/^c[a-z0-9]{6,}$/.test((() => { try { return fs.readFileSync(PV.idFile, 'utf8').trim(); } catch { return ''; } })()); i++) await sleep(100);
  PV.id = fs.readFileSync(PV.idFile, 'utf8').trim();
  let cp = null;
  for (let i = 0; i < 300 && !cp; i++) { const st = await hub.state(); cp = (st.checkpoints || []).find((c) => c.id === PV.id && c.variants && c.variants[1] && c.variants[1].video && c.pick_record && c.pick_record.variants.every((v) => v.kept)) || null; if (!cp) await sleep(200); }
  if (!cp) console.log(`sidetest: the hub does not list the pick ${PV.id} with its page's video and every variant kept`);
  // The daemon's own copy, as the app gets it from a daemon of its own (checkpoint.list), before the hub's.
  let own = null;
  try { own = JSON.parse(execFileSync(rd, ['checkpoints', '--json', '--socket', agentSock], { env: { ...env, RAVENRY_RUNTIME_DIR: AGENT_RUN }, encoding: 'utf8' })).find((c) => c.id === PV.id) || null; } catch (e) { console.log(`sidetest: the agents' daemon did not list its checkpoints: ${e.message}`); }
  // The agent's files change and go: the hub's copies are the only source.
  gone();
  const st = await hub.state();
  const p = (st.projects || []).find((x) => (x.sessions || []).length) || {};
  const s = (p.sessions || [])[0] || {};
  const at = { projectId: p.id, project: p.name, surfaceId: s.surfaceId };
  fs.writeFileSync(CARDS, JSON.stringify(cp ? [{ ...cp, ...at, _daemon: own ? { ...own, ...at } : null, _want: { sizes: PV.sizes, cant: !!process.env.SIDETEST_PICK_CANT, mix: PV.mix.length > 0 } }] : []));
}
// --screen review: the worktree's record, as the hub keeps it, and the project's files as the hub works them out.
const FILES = path.join(OUT, 'review-files.json');
// --screen controls sweeps the review, the cards and the picker too (A11Y-003), on the same fixtures.
if (SCREEN === 'controls') fs.writeFileSync(CARDS, JSON.stringify(cardFixtures(await hub.state(), path.join(hub.home, '.ravenry'))));
if (SCREEN === 'review' || SCREEN === 'controls') {
  const st = await hub.state();
  const p = st.projects.find((x) => x.id === 'notes-app');
  const s = p.sessions[0];
  const MC = path.join(hub.home, '.ravenry');
  const rec = { surfaceId: s.surfaceId, pane: null, machine: null, projectId: 'notes-app', repo: REVIEW.repo, folder: REVIEW.wt, cwd: REVIEW.wt, branch: 'ravenry/sync-settings', base: REVIEW.base, baseBranch: 'main', name: 'sync-settings', created_at: new Date(Date.now() - 40 * 60000).toISOString(), state: 'open' };
  fs.writeFileSync(path.join(MC, 'worktrees.json'), JSON.stringify({ version: 1, worktrees: [rec] }, null, 2));
  process.env.RAVENRY_HOME = MC;
  const { projectFiles } = await import('../../../hub/server/filesview.mjs');
  const at = (m) => new Date(Date.now() - m * 60000).toISOString();
  const touches = { pwork001: [['app/sync.js', 12], ['app/settings-screen.js', 8], ['app/settings.js', 20, true]], pmain001: [['app/sync.js', 3]] };
  const answer = await projectFiles({
    projectId: 'notes-app', folder: REVIEW.repo,
    sessions: [{ surfaceId: s.surfaceId, topic: s.topic, assistant: 'claude', pane: 'pwork001', machine: null, worktree: rec }, { surfaceId: 'offline-mode', topic: 'Offline mode', assistant: 'codex', pane: 'pmain001', machine: null, worktree: null }],
    filesOf: async (pane) => touches[pane].map(([f, m, read]) => ({ path: path.join(pane === 'pwork001' ? REVIEW.wt : REVIEW.repo, f), sources: read ? ['git'] : ['hook'], at: at(m) })),
  });
  // A file it only read: the hub's files say so (read), as the panel shows it.
  answer.sessions[0].files.push({ path: 'app/settings.js', added: 0, removed: 0, read: true });
  const { withClashes } = await import('../../../hub/server/reviewview.mjs');
  fs.writeFileSync(FILES, JSON.stringify({ path: '/api/projects/notes-app/files', answer: withClashes(answer) }));
  // That other session's change was saved elsewhere since: the main folder's sync.js is back, so the merge goes through.
  git(REVIEW.repo, 'checkout', '--', 'app/sync.js');
}
// --screen alerts: an ntfy server of the person's own on this Mac (ALERT-014); what it is sent goes to ntfy-received.jsonl.
let NTFY = null;
if (SCREEN === 'alerts') {
  const http = await import('node:http');
  const log = path.join(OUT, 'ntfy-received.jsonl');
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { fs.appendFileSync(log, JSON.stringify({ method: req.method, url: req.url, body: b }) + '\n'); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"id":"stand-in"}'); }); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  srv.unref();
  NTFY = { url: `http://127.0.0.1:${srv.address().port}`, log };
}
if (SCREEN === 'machines') fs.writeFileSync(FIXTURE, JSON.stringify({ ok: true, machines: SHAPES.map((m) => ({ ...m, card: machineCard(m) })), hosts: HOSTS, builds: BUILDS }));
if (PROOFS) {
  const st = await hub.state();
  const MC = path.join(hub.home, '.ravenry');
  // A hand-off finished an hour ago, read by the project's session, its old session ended once the fresh one
  // started (hub/server/handoff.mjs markers, oldEndedAt: hub/server/handoffend.mjs). The check rewrites it kept open.
  const hp = st.projects.find((p) => (p.timeline || []).some((t) => t.from === 'brief') && (p.sessions || []).some((s) => s.sessionId));
  const hsid = hp ? hp.sessions.find((s) => s.sessionId).sessionId : null;
  const handoffMarker = hsid ? path.join(MC, 'handoffs', `${hsid}.json`) : '';
  if (hsid) { fs.mkdirSync(path.join(MC, 'handoffs'), { recursive: true }); fs.writeFileSync(handoffMarker, JSON.stringify({ sessionId: hsid, state: 'resumed', writtenAt: new Date(Date.now() - 3900000).toISOString(), resumedAt: new Date(Date.now() - 3600000).toISOString(), oldEndedAt: new Date(Date.now() - 3500000).toISOString(), oldEnded: { how: 'ended', pids: [], signals: [], tab: 'closed' } })); }
  // recipe-box's session at its prompt (it stopped on a question): the fake cmux's prompt box, which keeps what is typed.
  const pb = st.projects.find((p) => p.id === 'recipe-box');
  const sf = pb && (pb.sessions.find((s) => s.surfaceId === pb.primary) || pb.sessions[0])?.surfaceId;
  const fk = JSON.parse(fs.readFileSync(hub.fake, 'utf8'));
  fs.writeFileSync(hub.fake, JSON.stringify({ ...fk, prompts: { ...(fk.prompts || {}), [sf]: { body: '', sent: [] } } }));
  // A page whose item the check changes under the screen.
  const P = path.join(MC, 'pages');
  fs.mkdirSync(path.join(P, 'bugs'), { recursive: true });
  fs.writeFileSync(path.join(P, 'bugs.page.yaml'), BUGS);
  fs.writeFileSync(path.join(P, 'bugs', 'dock-clip.md'), md({ title: 'Boat clips through the dock', status: 'new', size: 3, due: '2026-11-12', tags: ['physics'] }, 'Turning left past the dock.'));
  fs.writeFileSync(CARDS, JSON.stringify(cardFixtures(st, MC)));
  fs.writeFileSync(PROOFS_FILE, JSON.stringify({
    handoffProject: hp ? hp.id : '', handoffMarker, bugFile: path.join(P, 'bugs', 'dock-clip.md'), globalClaudeMd: path.join(hub.home, '.claude', 'CLAUDE.md'),
    memGlobal: 'short-commits', memLocal: 'tilt-hull', projectClaudeMd: path.join(hub.root, 'paper-boat', 'CLAUDE.md'),
    planProject: 'recipe-box', planBrief: path.join(hub.root, 'recipe-box', 'BRIEF.md'), fakeCmux: hub.fake, planSurface: sf || '',
  }));
  // The repeats seed loads at the first look, as a real board loads it at its start (repeatsAuto).
  for (let i = 0; i < 100; i++) { const j = await (await fetch(hub.url + '/api/rules/repeats')).json(); if (j.seeded && j.count > 0) break; await sleep(100); }
}
for (const f of [result, ...[1, 2].flatMap((n) => [`${result}.arrive-${n}`, `${result}.go-${n}`])]) fs.rmSync(f, { force: true });
for (const f of fs.readdirSync(path.dirname(result))) if (/^sidetest\.json\.(do|done)-\d+$/.test(f)) fs.rmSync(path.join(path.dirname(result), f), { force: true });
// --screen settings: the folder the Hand-off tab's Change picks for new projects (in the demo board's HOME).
// --screen settings: Codex found on the hub's PATH (a stand-in that never runs), so Skills has its row (SET-014).
function stubCodex() { const d = path.join(tmp, 'stub-bin'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'codex'), '#!/bin/sh\nexit 0\n', { mode: 0o755 }); return d; }
// --screen settingsroot: the board started with MC_PROJECTS_ROOT (SET-015).
function lockedRoot() { const d = path.join(tmp, 'p'); fs.mkdirSync(d, { recursive: true }); return d; }
function settingsRoot() { const d = path.join(hub.home, 'Work'); fs.mkdirSync(d, { recursive: true }); return d; }
// --screen daemons: no --socket (every daemon of the runtime folder).
// --screen openon (SelfTestOpenOn.swift, NAV-009): two shells in the daemon, the window's tabs.
if (OPENON) for (const n of ['oo-1', 'oo-2']) execFileSync(path.join(APP, 'Contents', 'MacOS', 'ravenryd'), ['new', '--socket', sock, '--label', 'ravenry.kind=shell', '--cwd', user, '--json', '--name', n, '--', '/bin/zsh', '-l'], { env });
// --screen start: the assistant registry as a hub has it (hub/server/assistants.mjs: Claude Code,
// Codex and OpenCode third), read in a process of its own.
function testAssistants() {
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', "const a = await import(process.argv[1]); process.stdout.write(JSON.stringify(a.views()));", path.join(REPO, 'hub', 'server', 'assistants.mjs')],
    { env: { PATH: process.env.PATH }, encoding: 'utf8' });
  return out;
}
// --screen runflow (SelfTestRunFlow.swift): an approved command asked, running, ended, as this tree's hub builds
// each state (hub/tools/approvedrun-fixture.mjs, read in a process of its own against now), in a file.
function runStates() {
  const f = path.join(tmp, 'run-states.json');
  fs.writeFileSync(f, execFileSync(process.execPath, [path.join(REPO, 'hub', 'tools', 'approvedrun-fixture.mjs')], { env: { PATH: process.env.PATH }, encoding: 'utf8' }));
  return f;
}
// --screen idlefold: Idle as this tree's hub builds it from a GET /api/state copy, anonymized
// (hub/tools/fixtures/idle-times-state.json: 21 idle projects with no time), and one more with a time that
// does not parse at its end, read in a process of its own (SelfTestIdleFold.swift, RAVENRY_MAC_IDLE_TIMES).
function idleTimes() {
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', [
    "const fs = await import('node:fs'); const { build } = await import(process.argv[1]);",
    "const f = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));",
    "const idle = build(f.projects, { now: Date.parse(f.generatedAt) }).sections.find((g) => g.group === 'idle');",
    "idle.projects.push({ id: 'project-bad-time', name: 'Project with a bad time', machine: null, time: { at: 'not a time', style: 'ago' }, rows: [] }); idle.count++;",
    'process.stdout.write(JSON.stringify(idle));'].join(' '),
  path.join(REPO, 'hub', 'server', 'sidebar.mjs'), path.join(REPO, 'hub', 'tools', 'fixtures', 'idle-times-state.json')], { env: { PATH: process.env.PATH }, encoding: 'utf8' });
  return out;
}
const app = spawn(EXE, ['--offscreen', ...(DAEMONS || GONE ? [] : ['--socket', sock]), '--sidetest', result, ...(SCREEN ? ['--screen', SCREEN] : [])], {
  env: { ...env, RAVENRY_HUB_URL: proxy ? proxy.url : hub.url, ...(SCREEN && !PERF && SCREEN !== 'chatfast' ? { RAVENRY_MAC_PARTS_CHECK: '1' } : {}), ...(process.env.SIDETEST_TYPING_BEFORE ? { RAVENRY_MAC_TYPING_BEFORE: '1' } : {}), ...(WRITE ? { RAVENRY_MAC_WRITE: writeEnv(hub, OUT, path.join(OUT, 'hub-traffic.jsonl')) } : {}), RAVENRY_MAC_EVENTS_LOG: path.join(tmp, 'events.log'), ...(SCREEN === 'machines' ? { RAVENRY_MAC_FIXTURE: FIXTURE } : {}), ...(SCREEN === 'cards' || SCREEN === 'controls' || SCREEN === 'pickzoom' || SCREEN === 'pickvideo' || SCREEN === 'pickbig' ? { RAVENRY_MAC_CARDS: CARDS } : {}), ...(PROOFS ? { RAVENRY_MAC_CARDS: CARDS, RAVENRY_MAC_PROOFS: PROOFS_FILE } : {}), ...(PAGES ? { RAVENRY_MAC_RULES: RULES_FILE } : {}), ...(ANSWERS ? { RAVENRY_MAC_ANSWERS: JSON.stringify({ fake: hub.fake, argv: STAND_IN + '.argv' }) } : {}), ...(process.env.SIDETEST_FILM_CONTENT ? { RAVENRY_MAC_FILM_CONTENT: process.env.SIDETEST_FILM_CONTENT } : {}), ...(SCREEN === 'review' || SCREEN === 'controls' ? { RAVENRY_MAC_FILES: FILES } : {}), ...(SCREEN === 'settings' || SCREEN === 'controls' ? { RAVENRY_SETTINGS_IMPORT: path.join(tmp, 'Harbour_Night.conf'), RAVENRY_SETTINGS_PROJECTS_ROOT: settingsRoot() } : {}), RAVENRY_MAC_HUB_HOME: hub.home, ...(SCREEN === 'start' ? { RAVENRY_MAC_ASSISTANTS: testAssistants() } : {}), ...(SCREEN === 'idlefold' ? { RAVENRY_MAC_IDLE_TIMES: idleTimes() } : {}), ...(SCREEN === 'runflow' ? { RAVENRY_MAC_RUN_STATES: runStates() } : {}), ...(SCREEN === 'ideastop' ? { RAVENRY_MAC_IDEA_STOP_MS: String(IDEA_STOP_MS) } : {}), ...(SCREEN === 'settingsroot' ? { RAVENRY_MAC_LOCKED_ROOT: lockedRoot() } : {}), ...(NTFY ? { RAVENRY_MAC_NTFY_SERVER: NTFY.url, RAVENRY_MAC_NTFY_LOG: NTFY.log } : {}), ...(LAB ? { RAVENRY_MAC_TAILNET_LAB: LAB.admin } : {}) },
  stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'app.log'), 'w')],
});
let exited = false;
app.on('exit', () => { exited = true; });
const arrivals = [['paper-boat', 'Tilt the hull with the slope too, or keep it level?'], ['notes-app', 'The settings screen is done. Ship the beta to the testers?']];
const t0 = Date.now();
let n = 1;
let perfAt = 0, perfN = 0;
// --screen settings turns each of its switches by a click and by Space (SelfTestSwitches.swift): 420 s too. --screen
// desk ran to 380 s before its cards' boxes were each clicked, typed in and sent (SelfTestDeskBoxClick.swift): 540 s.
while (!exited && Date.now() - t0 < (SCREEN === 'controls' ? 1200000 : SCREEN === 'desk' || SCREEN === 'newdesk' ? 540000 : PAGES || WRITE || SESSB || AWAY || DESK || SCREEN === 'settings' ? 420000 : 240000)) {
  if (n <= 2 && fs.existsSync(`${result}.arrive-${n}`)) {
    // Decisions: an agent saves one now (inside its undo minute). --screen panel: the board goes down.
    if (PAGES) await writeFixtures(); else if (ANSWERS) await answersArrive(n); else if (WRITE) writeArrive(hub, n); else if (SCREEN === 'decisions' || SCREEN === 'notices') await recordLive(hub.url, n); else if (DAEMONS) shells(await serve(NEW, 'daemon-new.log'), 'new'); else if (GONE) daemon.kill('SIGKILL'); else if (SCREEN === 'reply') { const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8')); f.prompts['sf-3'].typed = ''; fs.writeFileSync(hub.fake, JSON.stringify(f)); } else if (SCREEN === 'panel') hub.stop(); else if (SCREEN === 'deskaccept') await hub.work(ACCEPT_PROJECT, 'Some lessons still read stiff, smooth the wording', 'Smoothing the lesson wording.'); else await hub.arrive(...arrivals[n - 1]);
    fs.writeFileSync(`${result}.go-${n}`, '1');
    n++;
  }
  if (DAEMONS) listResumed();
  if (SESSIONS_SCREEN || DESK) await doRequests();
  // --screen perf: the working sessions write a step every second.
  if (PERF && Date.now() - perfAt >= 1000) { perfAt = Date.now(); perfTick(hub, perfN++); }
  if (sbDrive) await sbDrive(result);
  await sleep(50);
}
for (const s of sleeps) { try { s.kill(); } catch { /* gone */ } }
DESK_PW?.stop();
DESK_CC?.stop();
PERF_CALLS?.stop();
if (!exited) app.kill();
// --screen daemons: the app again on both daemons (a launch after the
// update): its report lists every tab of both, in the saved order: the
// shells, the session moved here and the one continued.
let again = null;
if (DAEMONS) {
  const report = path.join(OUT, 'report.json');
  fs.rmSync(report, { force: true });
  const a2 = spawn(EXE, ['--offscreen'], {
    env: { ...env, RAVENRY_HUB_URL: hub.url, RAVENRY_MAC_REPORT: report }, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'app-again.log'), 'w')],
  });
  for (let i = 0; i < 200 && !again; i++) {
    await sleep(100);
    try { const j = JSON.parse(fs.readFileSync(report, 'utf8')); if (j.daemons?.length === 2 && j.tabs?.length >= 4) again = j; } catch {}
  }
  await sleep(1500);
  try { again = JSON.parse(fs.readFileSync(report, 'utf8')); } catch {}
  a2.kill();
}
// --screen sessb: the app again with no board, which comes up later (sessb2).
const sessb2 = SESSB ? [...await sessbThird({ EXE, env, sock, url: hub.url, OUT, tmp, spawn, sleep }), ...await sessbSecond({ EXE, APP, env, tmp, OUT, startDemoHub, spawn, sleep })] : null;
// --screen proofs: the app again on the same board and daemon (ONB-006), and a second client's read of the marks.
// --screen termnav (SelfTestTermNav.swift): a session pane's process ends
// while Ravenry is not running, then the app again on the same board and
// daemon (--screen termnav2): that tab closes quietly, the one in front
// comes back in front, the sidebar's width is the one dragged.
let termnav2 = null;
if (SCREEN === 'termnav') {
  let note = {};
  try { note = JSON.parse(fs.readFileSync(`${result}.termnav`, 'utf8')); } catch { /* none */ }
  if (note.deadPid) { try { process.kill(note.deadPid, 'SIGKILL'); } catch { /* gone */ } }
  await sleep(1500);
  const r2 = path.join(OUT, 'sidetest-termnav2.json');
  fs.rmSync(r2, { force: true });
  const a4 = spawn(EXE, ['--offscreen', '--socket', sock, '--sidetest', r2, '--screen', 'termnav2'], { env: { ...env, RAVENRY_HUB_URL: hub.url, RAVENRY_MAC_EVENTS_LOG: path.join(tmp, 'events-termnav2.log') }, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'app-termnav2.log'), 'w')] });
  let done4 = false;
  a4.on('exit', () => { done4 = true; });
  for (let i = 0; i < 1200 && !done4; i++) await sleep(100);
  if (!done4) a4.kill();
  try { termnav2 = JSON.parse(fs.readFileSync(r2, 'utf8')); } catch { /* none */ }
}
// --screen idlefold (SelfTestIdleFold.swift): Idle opened by a press, then
// the app again on the same data folder (--screen idlefold2): still open.
// --screen openon (SelfTestOpenOn.swift): the person types to garden-planner
// while Ravenry is not running, then the app again on the same board, daemon
// and data folder (--screen openon2); at its arrival 1 they type to paper-boat.
let openon2 = null;
if (OPENON) {
  typeTo('garden-planner');
  for (let i = 0; i < 100 && (await hub.state()).openOn?.projectId !== 'garden-planner'; i++) await sleep(150);
  const r2 = path.join(OUT, 'sidetest-openon2.json');
  for (const f of [r2, `${r2}.arrive-1`, `${r2}.go-1`]) fs.rmSync(f, { force: true });
  const a6 = spawn(EXE, ['--offscreen', '--socket', sock, '--sidetest', r2, '--screen', 'openon2'], { env: { ...env, RAVENRY_HUB_URL: hub.url, RAVENRY_MAC_EVENTS_LOG: path.join(tmp, 'events-openon2.log') }, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'app-openon2.log'), 'w')] });
  let done6 = false;
  a6.on('exit', () => { done6 = true; });
  for (let i = 0; i < 2400 && !done6; i++) {
    if (fs.existsSync(`${r2}.arrive-1`) && !fs.existsSync(`${r2}.go-1`)) { typeTo('paper-boat'); fs.writeFileSync(`${r2}.go-1`, '1'); }
    await sleep(50);
  }
  if (!done6) a6.kill();
  try { openon2 = JSON.parse(fs.readFileSync(r2, 'utf8')); } catch { /* none */ }
}
// --screen openon (SelfTestOpenOn.swift): Open on: Desk now; the person types to
// paper-boat while Ravenry is not running, then the app again (--screen
// openon3): the Desk in front with that session's chat; at its arrival 1 they
// type to garden-planner (a session of a piece of work).
let openon3 = null;
if (OPENON) {
  const sf = path.join(env.RAVENRY_DESKTOP_DATA, 'settings.json');
  let was = {};
  try { was = JSON.parse(fs.readFileSync(sf, 'utf8')); } catch { /* none */ }
  fs.writeFileSync(sf, JSON.stringify({ version: 1, ...was, openOn: 'desk' }));
  await sleep(1100);
  typeTo('paper-boat');
  for (let i = 0; i < 100 && (await hub.state()).openOn?.projectId !== 'paper-boat'; i++) await sleep(150);
  const r3 = path.join(OUT, 'sidetest-openon3.json');
  for (const f of [r3, `${r3}.arrive-1`, `${r3}.go-1`]) fs.rmSync(f, { force: true });
  const a7 = spawn(EXE, ['--offscreen', '--socket', sock, '--sidetest', r3, '--screen', 'openon3'], { env: { ...env, RAVENRY_HUB_URL: hub.url, RAVENRY_MAC_EVENTS_LOG: path.join(tmp, 'events-openon3.log') }, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'app-openon3.log'), 'w')] });
  let done7 = false;
  a7.on('exit', () => { done7 = true; });
  for (let i = 0; i < 2400 && !done7; i++) {
    if (fs.existsSync(`${r3}.arrive-1`) && !fs.existsSync(`${r3}.go-1`)) { typeTo('garden-planner'); fs.writeFileSync(`${r3}.go-1`, '1'); }
    await sleep(50);
  }
  if (!done7) a7.kill();
  try { openon3 = JSON.parse(fs.readFileSync(r3, 'utf8')); } catch { /* none */ }
}
let idlefold2 = null;
// --screen perf: the same, at the person's scale (--screen perf2).
if (SCREEN === 'idlefold' || PERF) {
  await sleep(1500);
  const r2 = path.join(OUT, `sidetest-${SCREEN}2.json`);
  fs.rmSync(r2, { force: true });
  const a5 = spawn(EXE, ['--offscreen', '--socket', sock, '--sidetest', r2, '--screen', `${SCREEN}2`], { env: { ...env, RAVENRY_HUB_URL: hub.url, RAVENRY_MAC_EVENTS_LOG: path.join(tmp, `events-${SCREEN}2.log`) }, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, `app-${SCREEN}2.log`), 'w')] });
  let done5 = false;
  a5.on('exit', () => { done5 = true; });
  for (let i = 0; i < 1200 && !done5; i++) await sleep(100);
  if (!done5) a5.kill();
  try { idlefold2 = JSON.parse(fs.readFileSync(r2, 'utf8')); } catch { /* none */ }
}
// --screen palette (SelfTestPalette.swift, NAV-011, SET-018): keys changed
// in Settings, Keys, then the app again on the same data folder (--screen
// palette2): the keys as the person left them.
let palette2 = null;
if (SCREEN === 'palette') {
  await sleep(1000);
  const r2 = path.join(OUT, 'sidetest-palette2.json');
  fs.rmSync(r2, { force: true });
  const a7 = spawn(EXE, ['--offscreen', '--socket', sock, '--sidetest', r2, '--screen', 'palette2'], { env: { ...env, RAVENRY_HUB_URL: hub.url, RAVENRY_MAC_EVENTS_LOG: path.join(tmp, 'events-palette2.log') }, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'app-palette2.log'), 'w')] });
  let done7 = false;
  a7.on('exit', () => { done7 = true; });
  for (let i = 0; i < 1200 && !done7; i++) await sleep(100);
  if (!done7) a7.kill();
  try { palette2 = JSON.parse(fs.readFileSync(r2, 'utf8')); } catch { /* none */ }
}
let proofs2 = null, marks2 = null;
if (PROOFS) {
  const r2 = path.join(OUT, 'sidetest-proofs2.json');
  fs.rmSync(r2, { force: true });
  const a3 = spawn(EXE, ['--offscreen', '--socket', sock, '--sidetest', r2, '--screen', 'proofs2'], { env: { ...env, RAVENRY_HUB_URL: hub.url, RAVENRY_MAC_CARDS: CARDS, RAVENRY_MAC_EVENTS_LOG: path.join(tmp, 'events2.log') }, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'app-proofs2.log'), 'w')] });
  let done2 = false;
  a3.on('exit', () => { done2 = true; });
  for (let i = 0; i < 1200 && !done2; i++) await sleep(100);
  if (!done2) a3.kill();
  try { proofs2 = JSON.parse(fs.readFileSync(r2, 'utf8')); } catch { /* none */ }
  try { marks2 = (await (await fetch(hub.url + '/api/onboarding')).json()).hints || null; } catch { /* none */ }
}
if (WRITE) { try { fs.writeFileSync(path.join(OUT, 'hub.log'), hub.log()); } catch { /* gone */ } proxy.close(); }
// The demo hub's own log, kept beside the app's.
try { fs.writeFileSync(path.join(tmp, 'hub.log'), hub.log()); } catch { /* none */ }
// --screen cards: what each agent printed, read before its daemon stops: an
// agent still waiting (PANEL-027's) then ends with "the daemon is stopping",
// which a check read after the stop took for an answer (2026-11-12).
if (SCREEN === 'pickzoom' || SCREEN === 'pickbig') { try { PZ.seen = fs.readFileSync(PZ.out, 'utf8').trim(); } catch { PZ.seen = ''; } }
if (SCREEN === 'pickvideo') { for (let i = 0; i < 30 && !/EXIT/.test((() => { try { return fs.readFileSync(PV.out, 'utf8'); } catch { return ''; } })()); i++) await sleep(100); try { PV.seen = fs.readFileSync(PV.out, 'utf8').trim(); } catch { PV.seen = ''; } }
if (SCREEN === 'cards') for (const a of Object.values(AGENTS).flat()) { try { a.seen = fs.readFileSync(a.out, 'utf8').trim(); } catch { a.seen = ''; } }
const deskAgent = DESK && !HOME && !PASTE && !BANG && !CHATFAST ? deskAgentResult(DESK_R) : null;
const deskSent = DESK && !HOME ? deskTyped(hub, DESK_SF) : null;
// The line Give it a done-when types into a session (hub/server/checkdrafts.mjs ASK_LINE).
const DESK_ASK = /^Draft a done-when for your current work: the outcome in one sentence, and 3 to 6 checks .* ravenry checks --outcome /;
deskReactStop?.();
hub.stop();
daemon?.kill();
for (const d of daemonsUp) d.kill();
if (PD) fs.rmSync(PD, { recursive: true, force: true });
let r;
try { r = JSON.parse(fs.readFileSync(result, 'utf8')); } catch { console.log(`sidetest: no result; see ${path.join(tmp, 'app.log')}`); process.exit(1); }
if (sessb2) for (const c of sessb2) { if (c.name === 'hub_state') continue; r.checks.push(c); if (!c.ok) r.failed++; }
// --screen desk: the board saw the pane's session, New work's plan reached it, and the agent got the Desk's answer.
// --screen paste: reel-maker's prompt got the words and the path of each file added, each one in its project's .inbox
// as the Mac sent it (the hub's inbox route saved it); the terminal's picture is a PNG in Ravenry's cache (the app checks it).
if (PASTE) {
  let paths = [];
  try { paths = fs.readFileSync(result + '.paste-paths', 'utf8').split('\n').filter(Boolean); } catch { /* none */ }
  const got = (deskSent['reel-maker']?.sent || [])[0] || '';
  const unq = (x) => x.replace(/\\(.)/g, '$1');
  const inbox = path.join(hub.root, 'reel-maker', '.inbox') + path.sep;
  const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
  for (const c of [
    { name: 'paste_reel_got_words_and_paths', ok: paths.length === 4 && got.startsWith('The title runs off the edge on the phone, see the screenshot ') && paths.every((p) => unq(got).includes(p)), detail: JSON.stringify({ got, paths }).slice(0, 700) },
    { name: 'paste_hub_saved_each_file', ok: paths.length === 4 && paths.every((p) => real(p).startsWith(real(inbox)) && fs.statSync(p).size > 0) && fs.readFileSync(paths[0]).subarray(1, 4).toString() === 'PNG' && /harbour first/.test(fs.readFileSync(paths[3], 'utf8')), detail: JSON.stringify(paths.map((p) => { try { return [path.basename(p), fs.statSync(p).size]; } catch { return [p, 'gone']; } })) },
  ]) { r.checks.push(c); if (!c.ok) r.failed++; }
}
// --screen bang: each command reached reel-maker's prompt as Claude Code's bash mode takes it (the "!" typed, then the
// command), the slash command as typed.
if (BANG) {
  const got = deskSent['reel-maker']?.sent || [];
  const c = { name: 'bang_commands_reached_reel_maker', ok: JSON.stringify(got) === JSON.stringify(['!echo hi', '!ls /nowhere', '!seq 1 30', '/compact', '!sh launch-fp.sh', 'Show me the build log']), detail: JSON.stringify(got) };
  r.checks.push(c); if (!c.ok) r.failed++;
}
if (DESK && !HOME && !PASTE && !BANG && !CHATFAST) {
  for (const c of [
    { name: 'desk_pane_session_on_board', ok: !!DESK_R.seen, detail: DESK_R.pane },
    // New work starts in its own worktree (docs/CHECKER.md section 7): a new session there, its words its plan's.
    { name: 'desk_plan_started_in_its_worktree', ok: DESK_W.starts().some((x) => /\/garden-planner-[\w-]+$/.test(x.cwd) && /Run the plan "[^"]+" in \/\S+\/garden-planner\/BRIEF\.md/.test(x.words) && /You work in your own git worktree/.test(x.words)), detail: JSON.stringify(DESK_W.starts().map((x) => [x.cwd, x.words.slice(0, 120)])).slice(0, 600) },
    { name: 'desk_agent_got_the_desks_answer', ok: /Sow the carrots today/.test(DESK_W.answer()) && /EXIT 0/.test(DESK_W.answer()), detail: DESK_W.answer().slice(0, 300) },
    { name: 'desk_plan_not_typed_into_the_old_session', ok: !/Run the plan/.test(deskAgent.typed), detail: deskAgent.typed.slice(0, 160) },
    // What the Desk typed, as each session's prompt got it (the fake cmux's "sent" and "keys").
    { name: 'desk_chat_reply_reached_its_session', ok: JSON.stringify(deskSent['jump-game']?.sent) === JSON.stringify(['Try 90 ms,\nand keep the test level as it is']), detail: JSON.stringify(deskSent['jump-game']) },
    { name: 'desk_dialog_answered_with_its_keys', ok: JSON.stringify(deskSent['site-builder']?.keys) === JSON.stringify(['enter']), detail: JSON.stringify(deskSent['site-builder']) },
    { name: 'desk_draft_sent_as_typed', ok: JSON.stringify(deskSent['letter-press']?.sent) === JSON.stringify(['add the footer to every page, not just the first']) && deskSent['letter-press']?.typed === '', detail: JSON.stringify(deskSent['letter-press']) },
    // Back to you's card, then the session's detail: both typed into it.
    { name: 'desk_back_and_detail_replies_reached_its_session', ok: JSON.stringify((deskSent['reel-maker']?.sent || []).slice(0, 2)) === JSON.stringify(['Put the music on the second track', 'Fade the music out at the end']), detail: JSON.stringify(deskSent['reel-maker']) },
    // Give it a done-when: one line typed into the session, asking it to draft its checks (then Write them myself on reel-maker).
    { name: 'desk_done_when_ask_reached_its_session', ok: (deskSent['reel-maker']?.sent || []).length >= 3 && DESK_ASK.test(deskSent['reel-maker'].sent[2]) && DESK_ASK.test((deskSent['chord-lab']?.sent || [])[0] || ''), detail: JSON.stringify({ reel: deskSent['reel-maker'], chord: deskSent['chord-lab'] }) },
    // Its chat's reply field (SelfTestDeskChat.swift deskChatSend): typed into it, after the rest.
    { name: 'desk_chat_tab_message_reached_its_session', ok: JSON.stringify((deskSent['reel-maker']?.sent || []).slice(3, 4)) === JSON.stringify(['Keep the fade, and send me the cut']), detail: JSON.stringify(deskSent['reel-maker']) },
    // Talk's Start it (SelfTestDeskTalk.swift): the piece of work the talk made in reel-maker starts in its own worktree, a
    // new session there with its start words; nothing more typed into reel-maker's own session after the chat's.
    // Its fifth line is the gate answer the run gives it last (SelfTestSentBy.swift), never Talk's start.
    { name: 'sent_gate_answer_reached_its_session', ok: (deskSent['reel-maker']?.sent || [])[4] === 'At the gate at step 2 of "Cut the demo reel", my answer: "The second track". Carry on with the plan.', detail: JSON.stringify((deskSent['reel-maker']?.sent || []).slice(4)).slice(0, 400) },
    { name: 'talk_start_it_in_its_worktree', ok: (deskSent['reel-maker']?.sent || []).length === 5 && DESK_W.starts().some((x) => /\/reel-maker-new-work-starts-in-its-own-worktree$/.test(x.cwd) && /Run the plan "New work starts in its own worktree" in \/\S+\/reel-maker\/BRIEF\.md/.test(x.words)), detail: JSON.stringify({ sent: (deskSent['reel-maker']?.sent || []).slice(5), starts: DESK_W.starts().map((x) => x.cwd) }).slice(0, 400) },
    // The proofs, written before the app started (SelfTestDeskProofs.swift draws and answers them).
    { name: 'desk_proof_records_from_checker_panes', ok: Object.values(DESK_P.out).every((x) => /EXIT 0/.test(x)) && /is proven/.test(DESK_P.out['weather-widget:1']) && /is failed/.test(DESK_P.out['paper-boat:2']) && /is unproven/.test(DESK_P.out['notes-app:1']), detail: JSON.stringify(DESK_P.out) },
    { name: 'desk_proof_refused_from_a_pane_checking_nothing', ok: /EXIT 1/.test(DESK_P.stray) && /This pane checks no piece of work/.test(DESK_P.stray), detail: DESK_P.stray },
    { name: 'desk_prove_refused_from_a_pane', ok: DESK_P.prove.code === '403' && /Only a person can prove a check by hand/.test(DESK_P.prove.body), detail: JSON.stringify(DESK_P.prove) },
    { name: 'desk_made_session_told_one_line', ok: (deskSent['chord-lab']?.sent || []).length === 2 && /^Your done-when checks are now in the plan ".+" in BRIEF\.md\. Prove each one there, with a Proof line under it\.$/.test(deskSent['chord-lab'].sent[1]), detail: JSON.stringify(deskSent['chord-lab']) },
  ]) { r.checks.push(c); if (!c.ok) r.failed++; }
}
if (PROOFS) {
  for (const c of proofs2?.checks || [{ name: 'onb_relaunch_ran', ok: false, detail: 'no result' }]) { if (c.name === 'hub_state') continue; r.checks.push(c); if (!c.ok) r.failed++; }
  const ok = marks2 && marks2.pick === true && marks2['needs-you'] === true;
  r.checks.push({ name: 'onb_second_client_reads_marks', ok: !!ok, detail: JSON.stringify(marks2) });
  if (!ok) r.failed++;
}
if (SCREEN === 'palette') for (const c of palette2?.checks || [{ name: 'palette2_ran', ok: false, detail: 'no result' }]) { if (c.name === 'hub_state') continue; r.checks.push(c); if (!c.ok) r.failed++; }
if (SCREEN === 'idlefold' || PERF) for (const c of idlefold2?.checks || [{ name: `${SCREEN}2_ran`, ok: false, detail: 'no result' }]) { if (c.name === 'hub_state') continue; r.checks.push(c); if (!c.ok) r.failed++; }
if (OPENON) for (const c of openon2?.checks || [{ name: 'openon2_ran', ok: false, detail: 'no result' }]) { if (c.name === 'hub_state') continue; r.checks.push(c); if (!c.ok) r.failed++; }
if (OPENON) for (const c of openon3?.checks || [{ name: 'openon3_ran', ok: false, detail: 'no result' }]) { if (c.name === 'hub_state') continue; r.checks.push(c); if (!c.ok) r.failed++; }
if (SCREEN === 'termnav') for (const c of termnav2?.checks || [{ name: 'termnav2_ran', ok: false, detail: 'no result' }]) { if (c.name === 'hub_state') continue; r.checks.push(c); if (!c.ok) r.failed++; }
// The layout file is kept by daemon: this test's daemon is not the Electron
// app's, so the window writes window-<daemon>.json, never window.json.
const files = fs.existsSync(env.RAVENRY_DESKTOP_DATA) ? fs.readdirSync(env.RAVENRY_DESKTOP_DATA) : [];
if (!SCREEN) r.checks.push({ name: 'layout_file_by_daemon', ok: files.some((f) => /^window-[0-9a-f]{12}\.json$/.test(f)) && !files.includes('window.json'), detail: files.join(', ') });
if (!SCREEN) r.failed += r.checks[r.checks.length - 1].ok ? 0 : 1;
// HUB-008: the app's quit is a line in its app.log (the test's HOME), and the hub's log says the move it was asked for.
if (!SCREEN) {
  const al = (() => { try { return fs.readFileSync(path.join(user, 'Library', 'Logs', 'Ravenry', 'app.log'), 'utf8'); } catch { return ''; } })();
  const quit = al.split('\n').filter((l) => / quit: /.test(l));
  const moves = hub.log().split('\n').filter((l) => l.startsWith('sessions: move ') && l.includes('asked by this Mac'));
  for (const [name, ok, detail] of [['applog_quit', quit.length > 0, quit.slice(-1)[0] || al.split('\n').slice(-3).join(' | ')], ['hub_log_move', moves.length > 0, moves.slice(-2).join(' | ')]]) { r.checks.push({ name, ok, detail }); if (!ok) r.failed++; }
}
if (DAEMONS) {
  const files = fs.existsSync(env.RAVENRY_DESKTOP_DATA) ? fs.readdirSync(env.RAVENRY_DESKTOP_DATA).filter((f) => /^window.*\.json$/.test(f)) : [];
  const saved = files.length === 1 ? JSON.parse(fs.readFileSync(path.join(env.RAVENRY_DESKTOP_DATA, files[0]), 'utf8')) : {};
  const order = (saved.order || []).map((s) => s.replace(/^s:/, ''));
  const tabs = (again?.tabs || []).map((t) => t.host);
  const by = Object.fromEntries((again?.tabs || []).map((t) => [t.host, t.daemon]));
  const add = (name, ok, detail) => { r.checks.push({ name, ok, detail }); if (!ok) r.failed++; };
  add('daemons_again_both', again?.daemons?.length === 2, JSON.stringify(again?.daemons || []));
  add('daemons_again_tabs_of_both', new Set(Object.values(by)).size === 2 && tabs.length === order.length, tabs.map((h) => `${h}@${by[h]}`).join(', '));
  add('daemons_again_saved_order', tabs.join(',') === order.join(','), `saved ${order.join(',')}; restored ${tabs.join(',')}; one layout file: ${files.join(', ')}`);
  add('daemons_again_front_drawn', (again?.focused?.frames || 0) > 0, `front ${again?.front} frames ${again?.focused?.frames}`);
  // The moved session and the continued one: tabs again, each in its saved place.
  const resumedPanes = Object.fromEntries((fs.existsSync(PANES) ? fs.readFileSync(PANES, 'utf8').trim().split('\n') : []).map((l) => l.split(' ')));
  for (const [what, sid] of [['moved', OLDER.sid], ['continued', CONTINUED]]) {
    const p = resumedPanes[sid];
    add(`daemons_again_${what}_session_tab`, !!p && tabs.includes(p) && tabs.indexOf(p) === order.indexOf(p) && by[p] === versionOf(NEW),
      `pane ${p || 'none'} at ${p ? tabs.indexOf(p) : -1} (saved at ${p ? order.indexOf(p) : -1}) on ${p ? by[p] : '?'}`);
  }
  // The move: the stand-in on the older daemon ended, the conversation resumed by id in its folder.
  let alive = true; try { process.kill(OLDER.pid, 0); } catch { alive = false; }
  add('older_move_old_process_ended', !alive, `pid ${OLDER.pid}`);
  const resumed = fs.existsSync(RESUMED) ? fs.readFileSync(RESUMED, 'utf8').trim().split('\n') : [];
  const moves = resumed.filter((l) => l.endsWith(`|--resume ${OLDER.sid}`));
  add('older_move_resumed_once', moves.length === 1 && fs.realpathSync(moves[0].split('|')[0]) === fs.realpathSync(OLDER.folder), resumed.join(' / '));
  const conts = resumed.filter((l) => l.endsWith(`|--resume ${CONTINUED}`));
  add('continue_resumed_once', conts.length === 1 && conts[0].split('|')[0].endsWith(`${path.sep}lighthouse`), conts.join(' / '));
}
// --screen pickzoom: the agent got Alerts, the ring the app sent (in fractions of the whole picture) and the note.
if (SCREEN === 'pickzoom') {
  const sent = (r.checks.find((c) => c.name.startsWith('pz_region_for_agent ')) || { name: '' }).name.replace('pz_region_for_agent ', '');
  let want = null; try { want = JSON.parse(sent); } catch { /* none */ }
  const seen = PZ.seen || '';
  const nums = want ? ['x', 'y', 'w', 'h'].every((k) => seen.includes(String(want[k]))) : false;
  const ok = /Alerts/.test(seen) && /Make Allow the bigger button/.test(seen) && nums && /EXIT 0/.test(seen);
  r.checks.push({ name: 'pz_agent_got_pick_region_note', ok, detail: `${seen.replace(/\n/g, ' / ').slice(0, 300)} | region sent ${sent}` });
  if (!ok) r.failed++;
}
// --screen pickbig: the Desk's row B picked (a click on its picture only opened it large): the agent got Tide table.
if (SCREEN === 'pickbig') {
  const seen = PZ.seen || '';
  const ok = /Tide table/.test(seen) && /EXIT 0/.test(seen);
  r.checks.push({ name: 'pb_agent_got_the_row_pick', ok, detail: seen.replace(/\n/g, ' / ').slice(0, 300) || '(nothing)' });
  if (!ok) r.failed++;
}
// --screen pickvideo: pick named a video some clients cannot play (VP9, AV1, HEVC) when it made the card, and no other.
if (SCREEN === 'pickvideo') {
  const notes = (() => { try { return fs.readFileSync(PV.notes, 'utf8'); } catch { return ''; } })();
  // Take two is a page that holds Take one's clip: said too when Take one is.
  const SOME = { vp9: 'VP9', av1: 'AV1', hevc: 'HEVC' };
  const want = PV.codecs.flatMap(([l, f, c]) => (SOME[c] ? [`${l}: ${f} is ${SOME[c]} video`, ...(l === 'Take one' ? [`Take two: the video in take-two.html is ${SOME[c]} video`] : [])] : []));
  const lines = notes.split('\n').filter(Boolean);
  const ok = lines.length === want.length && want.every((w) => lines.some((x) => x.includes(w) && x.includes("This video can't play here")));
  r.checks.push({ name: 'pv_pick_says_where_it_cannot_play', ok, detail: `${PV.codecs.map((c) => c[2]).join(', ')}: ${lines.length} lines, want ${want.length}: ${notes.replace(/\n/g, ' / ').slice(0, 400) || '(nothing)'}` });
  if (!ok) r.failed++;
}
// --screen pickvideo: the agent got Take two, the ring on the paused frame with its second ("region x y w h at t") and the note.
// (With SIDETEST_PICK_CANT, videos this Mac cannot decode, and SIDETEST_PICK_MIX: no answer is sent.)
if (SCREEN === 'pickvideo' && !process.env.SIDETEST_PICK_CANT && !process.env.SIDETEST_PICK_MIX) {
  const sent = (r.checks.find((c) => c.name.startsWith('pv_region_for_agent ')) || { name: '' }).name.replace('pv_region_for_agent ', '');
  let want = null; try { want = JSON.parse(sent); } catch { /* none */ }
  const seen = PV.seen || '';
  const line = want ? `region ${['x', 'y', 'w', 'h'].map((k) => Number(want[k]).toFixed(4)).join(' ')} at ${Number(want.t).toFixed(2)}` : '(no region sent)';
  const ok = /^Take two$/m.test(seen) && seen.includes(line) && /Slower here/.test(seen) && /EXIT 0/.test(seen);
  r.checks.push({ name: 'pv_agent_got_pick_region_at_t_note', ok, detail: `${seen.replace(/\n/g, ' / ').slice(0, 300)} | want "${line}"` });
  if (!ok) r.failed++;
}
// --screen cards: what each agent got, where it lands (its command's output, the file its program wrote).
if (SCREEN === 'cards') {
  const out = (a) => a.seen ?? '';
  const file = (a) => { try { return fs.readFileSync(a.file, 'utf8').trim(); } catch { return null; } };
  const [ask0, ask1, ask2] = AGENTS.ask, [ap0, ap1, ap2, ap3] = AGENTS.approve, [se0, se1, se2] = AGENTS.secret, [pk0, pk1, pk2] = AGENTS.pick;
  const add = (name, ok, detail) => { r.checks.push({ name, ok, detail }); if (!ok) r.failed++; };
  const say = (...as) => as.map((a) => `${a.name}: ${out(a).replace(/\n/g, ' / ').slice(0, 160)}${file(a) != null ? ` [file: ${file(a)}]` : ''}`).join(' | ');
  add('cards_agent_ask_got_option', /Try both and show me/.test(out(ask0)) && /EXIT 0/.test(out(ask0)), say(ask0));
  add('cards_agent_ask_got_words', /Tilt it, but only half the slope/.test(out(ask1)) && /EXIT 0/.test(out(ask1)), say(ask1));
  // A long text pasted whole as the answer (SelfTestCards.swift longAnswer): the agent prints it whole.
  const LONG_ANSWER = (() => { const lines = ['Keep the bow, but rounder; caf\u00E9 rules apply, \u201Cless contrast\u201D.', '', '- the keel deeper', '- the mast 2 cm shorter']; let s = 'Long answer:\n'; for (let i = 0; s.length < 20000; i++) s += lines[i % lines.length] + '\n'; s = s.slice(0, 20000); return /[ \n]$/.test(s) ? s.slice(0, -1) + 'x' : s; })();
  // Its line breaks with it: printed byte for byte, as the waiting command prints the words.
  add('cards_agent_ask_got_long_words', out(ask2).includes(LONG_ANSWER + '\n') && /EXIT 0/.test(out(ask2)), `${ask2.name}: ${out(ask2).length} characters, ${out(ask2).includes(LONG_ANSWER + '\n') ? 'whole' : 'not whole'} (${LONG_ANSWER.split('\n').length} lines); ${out(ask2).slice(-80)}`);
  add('cards_agent_approve_ran', file(ap0) === 'approved-0', say(ap0));
  add('cards_agent_approve_refused_with_reason', file(ap1) == null && /Wait for the release notes/.test(out(ap1)), say(ap1));
  add('cards_agent_approve_refused', file(ap2) == null && /declined/.test(out(ap2)), say(ap2));
  // PANEL-027: the edited command the daemon refused never ran, and the agent still waits for an answer.
  add('cards_agent_approve_edited_refused_nothing_ran', file(ap3) == null && !/EXIT/.test(out(ap3)), say(ap3));
  add('cards_agent_secret_got_it', file(se0) === 'abc_tiles_9f8e7d' && !out(se0).includes('abc_tiles_9f8e7d'), say(se0));
  add('cards_agent_secret_enter_got_it', file(se1) === 'typed_then_enter', say(se1));
  add('cards_agent_secret_declined', file(se2) == null && /declined/.test(out(se2)), say(se2));
  add('cards_agent_pick_got_v_hull', /V hull/.test(out(pk0)) && /0\.3/.test(out(pk0)) && /Keep this bow, but rounder/.test(out(pk0)), say(pk0));
  add('cards_agent_pick_declined', !/V hull|Flat hull|Round hull/.test(out(pk1).split('\n')[0] || '') && /blue paper/.test(out(pk1)), say(pk1));
  // Answered in words in the Picker, with Return: the agent gets the words, as an ask's free text.
  add('cards_agent_pick_got_words', /Flat, but with a deeper keel/.test(out(pk2)) && !/V hull|Flat hull|Round hull/.test(out(pk2)) && /EXIT 0/.test(out(pk2)), say(pk2));
}
// --screen reply: what cmux's prompt boxes got (fake-cmux "sent"), and the dropped file in garden-planner's .inbox.
if (SCREEN === 'reply') {
  const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8'));
  const sent = (id) => (f.prompts?.[id]?.sent || []).map(String);
  const inbox = path.join(hub.root, 'garden-planner', '.inbox');
  const files = fs.existsSync(inbox) ? fs.readdirSync(inbox) : [];
  const add = (name, ok, detail) => { r.checks.push({ name, ok, detail }); if (!ok) r.failed++; };
  add('reply_lands_in_prompt', sent('sf-1').some((x) => x.includes('Use the photo of the old page') && x.includes('.inbox/old-page')), JSON.stringify(sent('sf-1')));
  add('reply_file_in_inbox', files.some((x) => x.startsWith('old-page')), `${inbox}: ${files.join(', ')}`);
  add('reply_refused_nothing_typed_then_goes', sent('sf-3').length === 1 && sent('sf-3')[0].includes('Go ahead') && !sent('sf-3')[0].includes('abc'), JSON.stringify(sent('sf-3')));
}
for (const c of r.checks) console.log(`${c.ok ? 'pass' : 'FAIL'} ${c.name}${c.detail ? ': ' + String(c.detail).replace(/\n/g, '\\n') : ''}`);
console.log(`sidetest: ${r.checks.length} checks, ${r.failed} failed; pictures in ${OUT}`);
process.exit(r.failed ? 1 : 0);
