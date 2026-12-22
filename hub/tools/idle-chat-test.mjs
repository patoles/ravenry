#!/usr/bin/env node
// An idle session's chat after the hub started again (2026-12-22: a project
// left idle for days showed "No chat for that session" until its session was
// ended and resumed by hand).
//
// ravenryd keeps the newest 2,048 reports of all its panes together. A
// session idle beside busy ones loses every one of its own, and a hand-off's
// fresh session names no session id in its arguments (it is started with a
// prompt), so a hub started after that had nothing that named its session:
// a row with no session id, no transcript and no chat. The daemon still knows
// it: each pane's `agent.session` (server/sessions.mjs paneSession).
//
// A real ravenryd (RAVENRYD_BIN, else ../daemon/ravenryd) runs stand-in
// Claude Code processes in panes of a project's folder:
//   idle     a hand-off's fresh session (a prompt, no id); its reports are
//            pushed out by 2,100 of a busy pane;
//   unheard  the same, whose session only the pane's own state names (its
//            report kept no hook data, so no event ever tells of it);
//   cleared  resumed with --resume <old id>, then moved on by a /clear;
//   new      a process with no report since it started: no session id, and
//            never the session its pane ran before it.
// The board starts, stops and starts again; each time the chats are asked as
// the Mac app and the phone ask them (GET /api/desk/chat).
//
// Usage: [RAVENRYD_BIN=../daemon/ravenryd] node tools/idle-chat-test.mjs
import { withStubMachine } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BIN = path.resolve(process.env.RAVENRYD_BIN || path.join(ROOT, '..', 'daemon', 'ravenryd'));
if (!fs.existsSync(BIN)) { console.log(`SKIP  idle-chat-test: no ravenryd at ${BIN} (set RAVENRYD_BIN)`); process.exit(0); }
const STAND_IN = path.join(ROOT, '..', 'apps', 'desktop', 'tools', 'stand-in-claude.mjs');

fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'idle-chat-'));
const HOME = path.join(T, 'home');
const MC = path.join(HOME, '.ravenry');
const PROJ = path.join(HOME, 'Projects', 'kite');
const CLAUDE = path.join(HOME, '.claude', 'projects');
for (const d of [path.join(MC, 'events'), PROJ, CLAUDE]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false }, projects: [{ id: 'kite', name: 'kite', folder: PROJ, workspaces: [], brief: null }] }, null, 2));
const PS = path.join(T, 'stub-ps.json'); // the stand-ins write <HOME>/../stub-ps.json
fs.writeFileSync(PS, '[]');
const SETTINGS = path.join(T, 'claude-settings.json');
fs.writeFileSync(SETTINGS, '{}');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) fails++; };
const freePort = () => new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

// The daemon: its folders short and outside the repo (a socket path is
// limited to about 100 bytes).
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvic-'));
const RUN = path.join(D, 'run');
const STATE = path.join(D, 'state');
const DENV = { HOME, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: STATE };
const daemon = spawn(BIN, ['serve'], { env: DENV, stdio: 'ignore' });
let board = null;
let boardLog = '';
const cleanup = () => {
  if (board) board.kill('SIGKILL');
  daemon.kill('SIGTERM');
  // The stand-ins end with their panes; any left over are ended here.
  try { for (const p of JSON.parse(fs.readFileSync(PS, 'utf8'))) { try { process.kill(p.pid, 'SIGTERM'); } catch { /* gone */ } } } catch { /* none */ }
  try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ }
};
process.on('exit', cleanup);
process.on('SIGINT', () => process.exit(130));

const { connectSocket, daemonSockets } = await import('../../packages/node-client/index.mjs');
let sock = null;
for (let i = 0; i < 100 && !sock; i++) { try { sock = daemonSockets(RUN)[0]?.socket || null; } catch { /* not yet */ } if (!sock) await sleep(50); }
check('the daemon is up', !!sock);
if (!sock) process.exit(1);
const c = await connectSocket(sock, { name: 'idle-chat-test' });
const IDLE = '1d1e0000-0000-4000-8000-000000000001';
const UNHEARD = '1d1e0000-0000-4000-8000-000000000002';
const OLD = '1d1e0000-0000-4000-8000-000000000003';
const CLEARED = '1d1e0000-0000-4000-8000-000000000004';
const BEFORE = '1d1e0000-0000-4000-8000-000000000005';
const BUSY = '1d1e0000-0000-4000-8000-000000000006';
const PROMPT = 'Read the Hand-off section of HANDOFF.md and continue from it.';
const DIR = path.join(CLAUDE, PROJ.replace(/[^A-Za-z0-9-]/g, '-'));
fs.mkdirSync(DIR, { recursive: true });
const tr = (sid) => path.join(DIR, `${sid}.jsonl`);
// Each session's transcript, its last turn six days ago.
const days = (n, s = 0) => new Date(Date.now() - n * 86400000 + s * 1000).toISOString();
for (const [i, sid] of [IDLE, UNHEARD, OLD, CLEARED, BEFORE, BUSY].entries()) {
  const at = (s) => days(6, i * 100 + s);
  fs.writeFileSync(tr(sid), [
    { type: 'user', cwd: PROJ, sessionId: sid, timestamp: at(0), uuid: `u${i}`, message: { role: 'user', content: `the question of ${sid}` } },
    { type: 'assistant', cwd: PROJ, sessionId: sid, timestamp: at(5), uuid: `a${i}`, message: { id: `m${i}`, role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: `the reply of ${sid}` }], usage: { input_tokens: 5, cache_read_input_tokens: 40000, output_tokens: 20 } } },
    { type: 'system', subtype: 'turn_duration', durationMs: 5000, cwd: PROJ, sessionId: sid, timestamp: at(6), uuid: `s${i}` },
  ].map((x) => JSON.stringify(x)).join('\n') + '\n');
}
const newPane = async (...args) => (await c.request('pane.new', { cwd: PROJ, name: 'kite', command: [process.execPath, STAND_IN, ...args] })).pane.id;
const listed = () => { try { return JSON.parse(fs.readFileSync(PS, 'utf8')); } catch { return []; } };
const procOf = (pane) => listed().find((p) => p.env.includes(`RAVENRY_PANE=${pane}`)) || null;
const report = (pane, sid, event, state, { hook = true, pid = (procOf(pane) || {}).pid || 0 } = {}) => c.request('agent.report', {
  pane, assistant: 'claude', event, session: sid, state, cwd: PROJ, pid,
  ...(hook ? { data: { hook_event_name: event, session_id: sid, cwd: PROJ, transcript_path: tr(sid) } } : {}),
});
const panes = { new: await newPane(PROMPT) };
// The pane's last session: its process gone (killed, so it never said it ended) before the one listed below.
const dead = spawn('/usr/bin/true'); await new Promise((r) => dead.once('exit', r));
await report(panes.new, BEFORE, 'Stop', 'idle', { pid: dead.pid });
Object.assign(panes, { idle: await newPane(PROMPT), unheard: await newPane(PROMPT), cleared: await newPane('--resume', OLD), busy: await newPane('--session-id', BUSY) });
for (let i = 0; i < 100 && listed().length < 5; i++) await sleep(50);
check('five stand-ins run in their panes', listed().length === 5, String(listed().length));
// The process in "new" started after that report: its start in the stub list is moved past it.
fs.writeFileSync(PS, JSON.stringify(listed().map((p) => (p.env.includes(`RAVENRY_PANE=${panes.new}`) ? { ...p, startedAt: new Date(Date.now() + 60000).toISOString() } : p))));
for (const e of ['SessionStart', 'UserPromptSubmit', 'Stop']) {
  const st = e === 'UserPromptSubmit' ? 'working' : 'idle';
  await report(panes.idle, IDLE, e, st);
  await report(panes.unheard, UNHEARD, e, st, { hook: false });
}
await report(panes.cleared, OLD, 'SessionEnd', 'ended');
await report(panes.cleared, CLEARED, 'SessionStart', 'idle');
for (let i = 0; i < 2100; i += 100) await Promise.all(Array.from({ length: 100 }, (_, k) => report(panes.busy, BUSY, k % 2 ? 'PostToolUse' : 'UserPromptSubmit', 'working')));
const page = await c.request('agent.events', { since: 0, limit: 250 });
console.log(`the daemon's oldest report is number ${page.reports[0].seq}; ${page.reports.filter((r) => r.pane === panes.idle).length} of the idle pane's 3 are left`);
check('the idle session\'s first reports are gone from the daemon', !page.reports.some((r) => r.pane === panes.idle && r.event === 'SessionStart'));

const PORT = await freePort();
const env = withStubMachine({
  PATH: process.env.PATH, HOME, LANG: 'en_US.UTF-8', RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry',
  CMUX_BIN: path.join(ROOT, 'tools', 'fake-cmux.mjs'), FAKE_CMUX_STATE: path.join(T, 'fake-cmux.json'),
  MC_PS_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), MC_LSOF_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), STUB_PS_STATE: PS,
  MC_CLAUDE_PROJECTS: CLAUDE, MC_CLAUDE_SETTINGS: SETTINGS, MC_CODEX: '0', MC_NO_AUTOSTART: '1', MC_REPEATS_AUTO: '0', TEST_RAVENRY: '1', MC_TEST: '1',
  MC_OPEN_COMMAND: JSON.stringify([process.execPath, path.join(ROOT, 'tools', 'stub-open.mjs')]), STUB_OPEN_LOG: path.join(T, 'open.jsonl'),
  MC_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), ITERM_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), STUB_OSASCRIPT_LOG: path.join(T, 'osascript.jsonl'),
  MC_APPS: 'ravenry', CMUX_SURFACE_ID: '', CMUX_WORKSPACE_ID: '',
  RAVENRY_DAEMON_BIN: BIN, RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: STATE,
});
fs.writeFileSync(env.FAKE_CMUX_STATE, JSON.stringify({ workspaces: [] }));
const base = `http://127.0.0.1:${PORT}`;
const rowsNow = async () => {
  const st = await (await fetch(base + '/api/state')).json();
  const p = (st.projects || []).find((x) => x.id === 'kite');
  return p ? p.sessions : [];
};
const chatOf = async (pane) => {
  const r = await fetch(`${base}/api/desk/chat?key=${encodeURIComponent(`kite/ravenry:${pane}`)}`);
  return { status: r.status, body: await r.json() };
};

for (const run of ['first start', 'restart']) {
  board = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  board.stdout.on('data', (d) => { boardLog += d; });
  board.stderr.on('data', (d) => { boardLog += d; });
  let rows = [];
  const row = (k) => rows.find((s) => s.surfaceId === `ravenry:${panes[k]}`) || {};
  const t0 = Date.now();
  while (Date.now() - t0 < 10000) {
    try { rows = await rowsNow(); } catch { rows = []; }
    if (Object.keys(panes).every((k) => row(k).surfaceId) && row('idle').sessionId) break;
    await sleep(100);
  }
  await sleep(500);
  rows = await rowsNow();
  check(`${run}: each pane is one row`, Object.values(panes).every((p) => rows.filter((s) => s.surfaceId === `ravenry:${p}`).length === 1), JSON.stringify(rows.map((s) => [s.surfaceId, s.sessionId, s.method])) + (rows.length ? '' : boardLog.slice(-1500)));
  for (const [k, sid, what] of [['idle', IDLE, 'an idle hand-off session whose reports were pushed out'], ['unheard', UNHEARD, 'a session only its pane\'s state names'], ['cleared', CLEARED, 'a session a /clear moved on from its launch argument']]) {
    check(`${run}: ${what} keeps its session id`, row(k).sessionId === sid, JSON.stringify({ sessionId: row(k).sessionId, method: row(k).method }));
    const ch = await chatOf(panes[k]);
    check(`${run}: and its chat`, ch.status === 200 && ch.body.sessionId === sid && JSON.stringify(ch.body.items).includes(`the reply of ${sid}`), `${ch.status} ${ch.body.error || ch.body.sessionId}`);
  }
  const ch = await chatOf(panes.new);
  check(`${run}: a new process in a pane never gets the session that ran there before`, !row('new').sessionId && ch.status === 404, JSON.stringify({ sessionId: row('new').sessionId, status: ch.status }));
  board.kill('SIGTERM');
  await new Promise((r) => { if (board.exitCode !== null) r(); else board.once('exit', r); });
  board = null;
}
c.close();
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
