#!/usr/bin/env node
// The window over a long run: its memory flat and its presses as quick at the end as at the start (2026-12-19, a
// window up two days at 1.9 GB: "Most clicks (unwrap idle, swap between desk and terminal view) show a spinner and take
// like 10 seconds. Could there be something like a memory leak").
//
// A stand-in hub on 127.0.0.1 pushes a whole state of the person's size (about 750 KB) every PUSH_MS (250 by
// default, hours of pushes in minutes), as the board does: generatedAt, each session's screenAt and memory on every
// one, a Desk session's Now line every third and a piece of work's line every fourth, so the Desk is built again as
// it is on a working day. A throwaway daemon runs three panes: one with 10,000 rows of scrollback that a Desk session
// runs in, two that print all the while (the daemon's events). The app, off every screen, runs SelfTestSoak.swift (--screen soak): at each of
// LAPS laps (3 by default) it times the swap between the Desk and that session's terminal and Idle unfolded and
// folded, then this driver reads its heap (heap PID: the classes below, the physical footprint); between laps,
// SOAK_SECONDS (200 by default) of pushes, the swap made every SWAP_EVERY seconds (1 by default). Last, the swap while
// the long pane prints its 10,000 rows again (as an agent told its size draws its whole transcript again).
//
// The checks: from the first lap to the last, at most a few of each class kept per lap whatever the pushes (the parsed
// JSON of the daemon's events, the observers, the views), the footprint within 40 MB of lap 1's; past the first lap, at most 50
// of the AppKit records a control leaves on the view it is added to kept per swap; the presses no slower at the last
// lap than at the first, and the swap no slower while the long pane prints (the app's own checks).
//
//   node scripts/leakcheck.mjs [OUT]        (after scripts/build.sh)
//
// SIDETEST_APP: the app to run (build/RavenryMac.app by default). LEAK_STATE=FILE: a GET /api/state copy in place of
// the fixture's (a session of it moved into the daemon's long pane). LEAK_MSL=1: the app logs its allocations' stacks
// (MallocStackLogging=lite), for malloc_history and leaks --traceTree on its pid while it runs. LEAK_OLDER_HUB=1: the
// checkpoints without their words, as a hub from before 2026-11-09 sends them, so a packaged app (which bundles the
// hub's files) fills them itself in JavaScriptCore on every push (OlderHub.swift).
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { testApp } from './testapp.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAC = path.resolve(HERE, '..');
const REPO = path.resolve(MAC, '..', '..');
const { app: APP, exe: EXE } = testApp(process.env.SIDETEST_APP || path.join(MAC, 'build', 'RavenryMac.app'));
fs.mkdirSync(path.join(REPO, '.tmp'), { recursive: true });
const tmp = fs.mkdtempSync(path.join(REPO, '.tmp', 'leakcheck.'));
const OUT = path.resolve(process.argv[2] || tmp);
fs.mkdirSync(OUT, { recursive: true });
const SECONDS = Number(process.env.SOAK_SECONDS) || 200;
const LAPS = Number(process.env.LAPS) || 3;
const PUSH_MS = Number(process.env.PUSH_MS) || 250;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The daemon first: the long pane's id goes in the state.
const user = path.join(tmp, 'user'), run = path.join(tmp, 'run'), stdir = path.join(tmp, 'state'), desktop = path.join(tmp, 'desktop');
for (const d of [user, run, stdir, desktop]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
// The Desk is where the window opens, as on the person's Mac.
fs.writeFileSync(path.join(desktop, 'settings.json'), JSON.stringify({ version: 1, openOn: 'desk' }));
const env = { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: run, RAVENRY_STATE_DIR: stdir, RAVENRY_DESKTOP_DATA: desktop };
const RD = path.join(APP, 'Contents', 'MacOS', 'ravenryd');
const daemon = spawn(RD, ['serve'], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'daemon.log'), 'w')] });
let sock;
const found = () => { const f = fs.readdirSync(run).find((x) => /^ravenryd-.+\.sock$/.test(x)); return f ? path.join(run, f) : null; };
for (let i = 0; !(sock = found()); i++) { if (i > 100) throw new Error('the daemon did not start'); await sleep(50); }
const pane = (name, sh) => JSON.parse(execFileSync(RD, ['new', '--socket', sock, '--label', 'ravenry.kind=shell', '--cwd', user, '--json', '--name', name, '--', '/bin/sh', '-c', sh], { env, encoding: 'utf8' }));
// The long pane: 10,000 rows, then each time the app asks (REPRINT appears) all of them again at once, as an agent
// draws its whole transcript again when told its size.
const REPRINT = path.join(tmp, 'reprint');
const rows = "awk 'BEGIN { for (i = 0; i < 10000; i++) print \"row \" i \" of the long scrollback, words to fill the row out\" }'";
const long = pane('long', `${rows}; while :; do if [ -f '${REPRINT}' ]; then rm -f '${REPRINT}'; printf '\\033[2J\\033[H'; ${rows}; fi; sleep 0.1; done`);
pane('chatter', 'while :; do date; sleep 0.1; done');
pane('ticks', 'while :; do echo tick; sleep 0.25; done');
const longId = long.id || long.pane?.id || long.pane;
if (!/^p[a-z2-7]{7}$/.test(String(longId))) throw new Error(`the long pane's id: ${JSON.stringify(long)}`);

// The state: this tree's hub's Desk and sidebar built from the fixture's projects, made the person's size.
function firstState() {
  if (process.env.LEAK_STATE) return JSON.parse(fs.readFileSync(process.env.LEAK_STATE, 'utf8'));
  const home = path.join(tmp, 'hub-home');
  fs.mkdirSync(home, { recursive: true });
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', [
    "const fs = await import('node:fs'); const side = await import(process.argv[1]); const works = await import(process.argv[2]); const cpw = await import(process.argv[4]);",
    "const f = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); const now = Date.parse(f.generatedAt);",
    // Each checkpoint with its words, as a hub hands it out: without them the app takes the state for an older hub's
    // and fills them itself in JavaScriptCore on every push (OlderHub.swift), which no current hub makes it do.
    "if (!process.env.LEAK_OLDER_HUB) f.checkpoints = (f.checkpoints || []).map((c) => cpw.withWords(c, { platform: 'darwin', hubName: 'Mac', paneName: (p) => side.paneNameIn(f.projects, p) }));",
    'const marks = side.marksOf(f.projects, f.checkpoints, { now }); const sidebar = side.build(f.projects, { marks, now });',
    'const desk = works.deskView(f.projects, f.works || [], f.checkpoints || [], { now, sidebar, marks });',
    "process.stdout.write(JSON.stringify({ generatedAt: f.generatedAt, projects: f.projects, works: f.works || [], checkpoints: f.checkpoints || [], sidebar, desk, pages: [] }));"].join(' '),
  path.join(REPO, 'hub', 'server', 'sidebar.mjs'), path.join(REPO, 'hub', 'server', 'works.mjs'), path.join(REPO, 'hub', 'tools', 'fixtures', 'desk-board-state.json'), path.join(REPO, 'hub', 'server', 'cpwords.mjs')],
  { env: { PATH: process.env.PATH, RAVENRY_HOME: home, ...(process.env.LEAK_OLDER_HUB ? { LEAK_OLDER_HUB: '1' } : {}) }, encoding: 'utf8' });
  const st = JSON.parse(out);
  // The person's size: each session's screen and its last turns, as the board carries them (about 900 KB in all).
  for (const p of st.projects) for (const s of p.sessions || []) {
    s.screen = Array.from({ length: 40 }, (_, i) => `  ${i % 7 ? 'Read' : 'Edit'} ${s.topic || p.name} line ${i}: the words a screen row holds`);
    s.memKb = s.memKb || 200000;
    s.turns = Array.from({ length: 300 }, (_, i) => ({ at: new Date(Date.now() - i * 60000).toISOString(), kind: i % 2 ? 'reply' : 'you', words: `Turn ${i} of ${s.topic || p.name}: what was asked and what came back`, tools: [{ name: 'Read', file: `src/file-${i}.ts` }] }));
  }
  return st;
}
const state = firstState();
// The Desk's first session runs in the long pane.
const row = (state.desk?.sessions || [])[0];
if (!row) throw new Error('no Desk session in the state');
const [pid, oldSurface] = [row.project, row.key.slice(row.project.length + 1)];
const proj = state.projects.find((p) => p.id === pid);
const sess = proj?.sessions?.find((s) => s.surfaceId === oldSurface);
if (!sess) throw new Error(`the Desk's session ${row.key} is not in its project`);
const surface = `ravenry:${longId}`;
const KEY = `${pid}/${surface}`;
const swapKeys = (o) => JSON.parse(JSON.stringify(o).split(row.key).join(KEY).split(oldSurface).join(surface));
Object.assign(state, swapKeys({ projects: state.projects, desk: state.desk, sidebar: state.sidebar, works: state.works }));
const sessions = state.projects.flatMap((p) => (p.sessions || []).map((s) => ({ p, s })));

let n = 0;
function next() {
  n++;
  const now = new Date().toISOString();
  state.generatedAt = now;
  for (const { s } of sessions) { s.screenAt = now; if (typeof s.memKb === 'number') s.memKb += (n % 2 ? 1 : -1) * 64; }
  const ds = state.desk?.sessions || [];
  if (n % 3 === 0 && ds.length) Object.assign(ds[n % ds.length], { now: `Soak step ${n}`, nowFrom: 'text', nowAt: now, nowTool: null, nowBg: null });
  const ws = state.works || [];
  if (n % 4 === 0 && ws.length) ws[n % ws.length].line = `Soak line ${n}`;
  return JSON.stringify(state);
}
const clients = new Set();
let body = next();
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(`event: state\ndata: ${body}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (u.pathname === '/api/state') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(body); return; }
  req.resume();
  req.on('end', () => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const hubUrl = `http://127.0.0.1:${server.address().port}`;
const timer = setInterval(() => { body = next(); for (const c of clients) c.write(`event: state\ndata: ${body}\n\n`); }, PUSH_MS);

// The classes read at each lap: the parsed JSON (the reader, its dictionaries and strings), the records AppKit keeps
// for a control added to a view (NSKeyValueDependency*, their blocks), the observers, the views and their constraints.
const CLASSES = ['_NSJSONReader', 'NSDictionary', 'CFString', 'NSKeyValueDependencyContext', 'NSKeyValueDependency', '__NSMallocBlock__', '__NSExactBlockVariable__', '__NSObserver', '_NSViewLayoutAux', 'NSLayoutConstraint', 'NSStackView', 'LinkField'];
const MB = (s) => { const m = /([\d.]+)([KMG])/.exec(s || ''); return m ? Number(m[1]) * { K: 1 / 1024, M: 1, G: 1024 }[m[2]] : NaN; };
function heapOf(pid, label) {
  let out = '';
  try { out = execFileSync('/usr/bin/heap', [String(pid)], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { out = e.stdout || ''; }
  fs.writeFileSync(path.join(OUT, `heap-${label}.txt`), out);
  const counts = { footprintMb: MB((out.match(/Physical footprint:\s+(\S+)/) || [])[1]) };
  for (const l of out.split('\n')) {
    const m = l.match(/^\s+(\d+)\s+(\d+)\s+[\d.]+\s+(.+?)\s{2,}/);
    if (m && CLASSES.includes(m[3].trim())) counts[m[3].trim()] = (counts[m[3].trim()] || 0) + Number(m[1]);
  }
  return counts;
}

const result = path.join(OUT, 'leakcheck.json');
const app = spawn(EXE, ['--offscreen', '--socket', sock, '--sidetest', result, '--screen', 'soak'], {
  env: { ...env, RAVENRY_HUB_URL: hubUrl, RAVENRY_MAC_SOAK_SECONDS: String(SECONDS), RAVENRY_MAC_SOAK_LAPS: String(LAPS), RAVENRY_MAC_SOAK_KEY: KEY, RAVENRY_MAC_SOAK_REPRINT: REPRINT, RAVENRY_MAC_SOAK_SWAP_EVERY: process.env.SWAP_EVERY || '1', RAVENRY_MAC_EVENTS_LOG: path.join(tmp, 'events.log'), ...(process.env.LEAK_MSL ? { MallocStackLogging: 'lite' } : {}) },
  stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'app.log'), 'w')],
});
let exited = false;
app.on('exit', () => { exited = true; });
const laps = [];
const deadline = Date.now() + ((SECONDS + 150) * LAPS + 120) * 1000;
while (!exited && Date.now() < deadline) {
  const lap = laps.length;
  if (fs.existsSync(`${result}.mark-${lap}`)) {
    const c = heapOf(app.pid, `lap${lap}`);
    c.pushes = n;
    const [states, swaps] = fs.readFileSync(`${result}.mark-${lap}`, 'utf8').trim().split(' ').map(Number);
    c.states = states || 0;
    c.swaps = swaps || 0;
    laps.push(c);
    console.log(`lap ${lap}: ${n} pushes, ${c.states} states handled, ${c.swaps} swaps; footprint ${c.footprintMb.toFixed(1)} MB; ${CLASSES.map((k) => `${k} ${c[k] || 0}`).join(', ')}`);
    fs.writeFileSync(`${result}.marked-${lap}`, '1');
  }
  await sleep(250);
}
if (!exited) app.kill('SIGKILL');
clearInterval(timer);
for (const c of clients) c.end();
server.close();
daemon.kill();

let r = null;
try { r = JSON.parse(fs.readFileSync(result, 'utf8')); } catch { /* none */ }
const checks = [...(r?.checks || [{ name: 'soak_ran', ok: false, detail: exited ? 'no result' : 'timed out' }])];
// Flat: what the first lap held, at most a few more per lap at the last, however many states came between.
if (laps.length >= 2) {
  const a = laps[0], b = laps[laps.length - 1], k = laps.length - 1;
  const grew = (c) => (b[c] || 0) - (a[c] || 0);
  const said = (c) => `${a[c] || 0} at lap 0, ${b[c] || 0} at lap ${k} (${b.pushes - a.pushes} pushes, ${b.states - a.states} states handled between)`;
  const limits = { _NSJSONReader: 10, NSDictionary: 1500, CFString: 3000, __NSObserver: 10, _NSViewLayoutAux: 60, NSLayoutConstraint: 300 };
  for (const [c, lim] of Object.entries(limits)) checks.push({ name: `leak_${c.replace(/^_+/, '')}_flat`, ok: grew(c) <= lim * k, detail: said(c) });
  // AppKit's records of a control added to a view stay on that view until it goes: the stacks the Desk and the panel
  // fill on every build are made new now and then (StackScroll.renew). Past the first lap (their first stacks filling)
  // about 30 a swap stay (the Desk built twice, the panel once: the views around the stacks, the top bar, Trace's
  // strip, the bar over the terminal); before, about 140.
  if (laps.length >= 3) {
    const l1 = laps[1], sw = b.swaps - l1.swaps;
    for (const c of ['NSKeyValueDependencyContext', '__NSExactBlockVariable__']) {
      const g = (b[c] || 0) - (l1[c] || 0);
      checks.push({ name: `leak_${c.replace(/^_+/, '')}_per_swap`, ok: sw > 0 && g / sw <= 50, detail: `${l1[c] || 0} at lap 1, ${b[c] || 0} at lap ${k}: ${(g / Math.max(1, sw)).toFixed(1)} a swap over ${sw} swaps` });
    }
  }
  // The footprint from the end of the warm-up (lap 1, the first stacks and caches filled; lap 0 when there are two):
  // a steady leak shows there, a cache filling to its size does not.
  const w = laps.length >= 3 ? laps[1] : a, wi = laps.length >= 3 ? 1 : 0;
  checks.push({ name: 'leak_footprint_flat', ok: b.footprintMb - w.footprintMb <= 40, detail: `${a.footprintMb.toFixed(1)} MB at lap 0, ${w.footprintMb.toFixed(1)} MB at lap ${wi}, ${b.footprintMb.toFixed(1)} MB at lap ${k}` });
} else checks.push({ name: 'leak_laps_read', ok: false, detail: `${laps.length} laps read` });
fs.writeFileSync(path.join(OUT, 'laps.json'), JSON.stringify(laps, null, 2));
try { console.log(fs.readFileSync(result + '.perf', 'utf8')); } catch { /* none */ }
console.log(`leakcheck: ${state.projects.length} projects, ${sessions.length} sessions, a state ${Math.round(body.length / 1024)} KB every ${PUSH_MS} ms, ${LAPS} laps ${SECONDS} s apart; the session in the long pane ${KEY}`);
for (const c of checks) console.log(`${c.ok ? 'pass' : 'FAIL'} ${c.name}${c.detail ? `: ${c.detail}` : ''}`);
const failed = checks.filter((c) => !c.ok).length;
console.log(failed ? `${failed} checks failed (${OUT})` : `all ${checks.length} checks pass (${OUT})`);
process.exit(failed ? 1 : 0);
