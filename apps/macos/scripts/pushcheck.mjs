#!/usr/bin/env node
// The window's work on the hub's states while nothing is pressed (2026-12-12: "Can you also check why Ravenry is
// getting very slow now, it wasnt before": a third of the app's main thread went to the Desk on the hub's states. The
// Desk with a session's chat open built that panel again whenever the session's row changed, its Now line every few
// seconds while it works, and moved its long chat into the new panel: 190 ms each time; a session in front drew its
// whole screen again on every state, for when it was read).
//
// A stand-in hub on 127.0.0.1 pushes a whole state every second, as the board does: every session's screenAt, its
// memKb, the sessions' totals and generatedAt change on each one; one working session's screen line ticks
// ("Running... (Ns)"); every fifth push one Desk session's Now line says the next step; a session's chat is 40 items.
// The app, off every screen on a throwaway daemon, runs SelfTestPushes.swift (--screen pushes): the Desk with that
// session's chat open for PUSH_SECONDS (30 by default), then the ticking session in front. It reports the main
// thread's time per push and checks that every change the window shows was drawn (the Now line in the column and in
// the panel, the chat kept in it, the screen line in the middle).
//
//   node scripts/pushcheck.mjs [--state FILE] [OUT]        (after scripts/build.sh)
//
// The state: built by this tree's hub from hub/tools/fixtures/desk-board-state.json (32 projects, 14 sessions), else
// FILE, a GET /api/state copy. PUSH_REPLAY=FILE: a capture of a hub's stream (curl /api/events), its states pushed in
// turn. SIDETEST_APP: the app to run (build/RavenryMac.app by default).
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
const argv = process.argv.slice(2);
const sAt = argv.indexOf('--state');
const STATE = sAt >= 0 ? path.resolve(argv.splice(sAt, 2)[1]) : null;
fs.mkdirSync(path.join(REPO, '.tmp'), { recursive: true });
const tmp = fs.mkdtempSync(path.join(REPO, '.tmp', 'pushcheck.'));
const OUT = path.resolve(argv[0] || tmp);
fs.mkdirSync(OUT, { recursive: true });
const SECONDS = Number(process.env.PUSH_SECONDS) || 30;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The first state: a real one copied, else this tree's hub's Desk and sidebar built from the fixture's projects.
function firstState() {
  if (STATE) return JSON.parse(fs.readFileSync(STATE, 'utf8'));
  const home = path.join(tmp, 'hub-home');
  fs.mkdirSync(home, { recursive: true });
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', [
    "const fs = await import('node:fs'); const side = await import(process.argv[1]); const works = await import(process.argv[2]);",
    "const f = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); const now = Date.parse(f.generatedAt);",
    'const marks = side.marksOf(f.projects, f.checkpoints, { now }); const sidebar = side.build(f.projects, { marks, now });',
    'const desk = works.deskView(f.projects, f.works || [], f.checkpoints || [], { now, sidebar, marks });',
    "process.stdout.write(JSON.stringify({ generatedAt: f.generatedAt, projects: f.projects, works: f.works || [], checkpoints: f.checkpoints || [], sidebar, desk, pages: [] }));"].join(' '),
  path.join(REPO, 'hub', 'server', 'sidebar.mjs'), path.join(REPO, 'hub', 'server', 'works.mjs'), path.join(REPO, 'hub', 'tools', 'fixtures', 'desk-board-state.json')],
  { env: { PATH: process.env.PATH, RAVENRY_HOME: home }, encoding: 'utf8' });
  const st = JSON.parse(out);
  // Each session with a screen and its memory, as the board reads them.
  for (const p of st.projects) for (const s of p.sessions || []) {
    s.screen = s.screen || ['', `  ${s.topic || p.name}`, '', '> '];
    s.memKb = s.memKb || 200000;
  }
  return st;
}
const state = firstState();
// PUSH_REPLAY: a capture of a hub's stream (curl /api/events), its states pushed in turn in place of the made ones.
const REPLAY = process.env.PUSH_REPLAY ? fs.readFileSync(process.env.PUSH_REPLAY, 'utf8').split('\n').filter((l) => l.startsWith('data: {"generatedAt"')).map((l) => l.slice(6)) : [];
const sessions = state.projects.flatMap((p) => (p.sessions || []).map((s) => ({ p, s })));
// The session whose screen line ticks: a working one with a screen; the Desk session whose Now line moves: a moving one.
const tick = sessions.find(({ s }) => (s.state === 'working' || s.working) && Array.isArray(s.screen) && s.screen.length) || sessions[0];
const nowRow = (state.desk?.sessions || []).find((x) => x.group === 'moving') || (state.desk?.sessions || [])[0];
const tickKey = `${tick.p.id}/${tick.s.surfaceId}`;
if (!tick.s.screen?.length) tick.s.screen = [''];
const tickAt = tick.s.screen.length - 1;

let n = 0;
function next() {
  n++;
  const now = new Date();
  state.generatedAt = now.toISOString();
  for (const { s } of sessions) {
    s.screenAt = now.toISOString();
    if (typeof s.memKb === 'number') s.memKb += (n % 2 ? 1 : -1) * 64;
  }
  for (const r of state.sessions?.rows || []) if (typeof r.memKb === 'number') r.memKb += (n % 2 ? 1 : -1) * 64;
  if (state.sessions && typeof state.sessions.totalKb === 'number') { state.sessions.totalKb += (n % 2 ? 1 : -1) * 64; state.sessions.at = now.toISOString(); }
  tick.s.screen[tickAt] = `* Running push check... (${n}s)`;
  if (nowRow && n % 5 === 0) Object.assign(nowRow, { now: `Push check step ${n / 5}`, nowFrom: 'text', nowAt: now.toISOString(), nowTool: null, nowBg: null });
  if (REPLAY.length) return REPLAY[n % REPLAY.length];
  return JSON.stringify(state);
}

const para = 'The sidebar keeps its place while the rows come and go, and the column under it scrolls on its own. **Done:** the rows are drawn from the hub\'s list, `sidebar.mjs` builds them, and the window only lays them out.';
const CHAT = Array.from({ length: 40 }, (_, i) => ({ kind: i % 2 ? 'reply' : 'you', at: new Date(Date.now() - (40 - i) * 120000).toISOString(),
  text: i % 2 ? Array.from({ length: 1 + (i % 4) }, () => para).join('\n\n') + '\n\n- one point\n- another point\n- a third' : `Step ${i}: can you check the layout again?`, images: [], files: [] }));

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
  // A session's chat: a long conversation, as the person's open chat has (the panel's cost is in laying it out).
  if (u.pathname === '/api/desk/chat') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ items: CHAT, next: 'n1', before: null })); return; }
  if (u.pathname === '/api/state') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(body); return; }
  // Anything else: answered empty (the window asks for its setup, a chat's pages, a project's last words).
  req.resume();
  req.on('end', () => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const hubUrl = `http://127.0.0.1:${server.address().port}`;
const timer = setInterval(() => { body = next(); for (const c of clients) c.write(`event: state\ndata: ${body}\n\n`); }, 1000);

const user = path.join(tmp, 'user'), run = path.join(tmp, 'run'), stdir = path.join(tmp, 'state');
for (const d of [user, run, stdir]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
const env = { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: run, RAVENRY_STATE_DIR: stdir, RAVENRY_DESKTOP_DATA: path.join(tmp, 'desktop') };
const daemon = spawn(path.join(APP, 'Contents', 'MacOS', 'ravenryd'), ['serve'], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'daemon.log'), 'w')] });
let sock;
const found = () => { const f = fs.readdirSync(run).find((x) => /^ravenryd-.+\.sock$/.test(x)); return f ? path.join(run, f) : null; };
for (let i = 0; !(sock = found()); i++) { if (i > 100) throw new Error('the daemon did not start'); await sleep(50); }

const result = path.join(OUT, 'pushcheck.json');
const app = spawn(EXE, ['--offscreen', '--socket', sock, '--sidetest', result, '--screen', 'pushes'], {
  env: { ...env, RAVENRY_HUB_URL: hubUrl, RAVENRY_MAC_PERF_LOG: path.join(OUT, 'perf.log'), RAVENRY_MAC_PUSH_SECONDS: String(SECONDS), RAVENRY_MAC_PUSH_TICK: tickKey, RAVENRY_MAC_PUSH_NOW: nowRow?.key || '' },
  stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'app.log'), 'w')],
});
let exited = false;
app.on('exit', () => { exited = true; });
const deadline = Date.now() + (SECONDS * 2 + 90) * 1000;
while (!exited && Date.now() < deadline) await sleep(250);
if (!exited) app.kill('SIGKILL');
clearInterval(timer);
for (const c of clients) c.end();
server.close();
daemon.kill();

let r = null;
try { r = JSON.parse(fs.readFileSync(result, 'utf8')); } catch { /* none */ }
console.log(`pushcheck: ${STATE ? path.basename(STATE) : 'desk-board-state.json'}, ${sessions.length} sessions, ${SECONDS} s; ticking ${tickKey}, Now line on ${nowRow?.key || 'none'}`);
for (const c of r?.checks || [{ name: 'pushes_ran', ok: false, detail: exited ? 'no result' : 'timed out' }]) console.log(`${c.ok ? 'pass' : 'FAIL'} ${c.name}${c.detail ? `: ${c.detail}` : ''}`);
const failed = (r?.checks || []).filter((c) => !c.ok).length + (r ? 0 : 1);
console.log(failed ? `${failed} checks failed (${OUT})` : `all ${r.checks.length} checks pass (${OUT})`);
process.exit(failed ? 1 : 0);
