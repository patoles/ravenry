#!/usr/bin/env node
// A new Claude Code session's chat (2027-01-02: a session just started, its
// first question open, said "No chat for that session: Ravenry reads the
// chats of Claude Code sessions."). Its chat comes by itself:
//   quiet    no hooks report it (a Mac where they are not installed): only
//            Claude Code's own file of the process (~/.claude/sessions/
//            <pid>.json) names its session, and comes after the process;
//   hooked   its hooks name a transcript that is not written yet, a question
//            open.
// Until the transcript is there, GET /api/desk/chat says it comes (`soon`,
// which the Mac app and the browser read again on), then gives the chat. A
// file left by an older process of the same pid names nothing.
//
// Usage: [RAVENRYD_BIN=../daemon/ravenryd] node tools/new-chat-test.mjs
import { withStubMachine } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BIN = path.resolve(process.env.RAVENRYD_BIN || path.join(ROOT, '..', 'daemon', 'ravenryd'));
if (!fs.existsSync(BIN)) { console.log(`SKIP  new-chat-test: no ravenryd at ${BIN} (set RAVENRYD_BIN)`); process.exit(0); }
const STAND_IN = path.join(ROOT, '..', 'apps', 'desktop', 'tools', 'stand-in-claude.mjs');

fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'new-chat-'));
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
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvnc-'));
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
const c = await connectSocket(sock, { name: 'new-chat-test' });
const QUIET = '2d2e0000-0000-4000-8000-000000000001';
const HOOKED = '2d2e0000-0000-4000-8000-000000000002';
const STALE = '2d2e0000-0000-4000-8000-000000000003';
const DIR = path.join(CLAUDE, PROJ.replace(/[^A-Za-z0-9-]/g, '-'));
fs.mkdirSync(DIR, { recursive: true });
const NAMES = path.join(HOME, '.claude', 'sessions');
fs.mkdirSync(NAMES, { recursive: true });
const tr = (sid) => path.join(DIR, `${sid}.jsonl`);
const write = (sid) => fs.writeFileSync(tr(sid), [
  { type: 'user', cwd: PROJ, sessionId: sid, timestamp: new Date().toISOString(), uuid: 'u1', message: { role: 'user', content: `the question of ${sid}` } },
  { type: 'assistant', cwd: PROJ, sessionId: sid, timestamp: new Date().toISOString(), uuid: 'a1', message: { id: 'm1', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'tool_use', content: [{ type: 'text', text: `the reply of ${sid}` }, { type: 'tool_use', id: 't1', name: 'AskUserQuestion', input: { questions: [{ question: 'Which one first?', header: 'First', options: [{ label: 'A' }, { label: 'B' }] }] } }], usage: { input_tokens: 5, output_tokens: 20 } } },
].map((x) => JSON.stringify(x)).join('\n') + '\n');
const listed = () => { try { return JSON.parse(fs.readFileSync(PS, 'utf8')); } catch { return []; } };
const newPane = async () => (await c.request('pane.new', { cwd: PROJ, name: 'kite', command: [process.execPath, STAND_IN, 'Read BRIEF.md'] })).pane.id;
const panes = { quiet: await newPane(), hooked: await newPane() };
for (let i = 0; i < 100 && listed().length < 2; i++) await sleep(50);
const procOf = (k) => listed().find((p) => p.env.includes(`RAVENRY_PANE=${panes[k]}`)) || {};
check('two stand-ins run in their panes', !!procOf('quiet').pid && !!procOf('hooked').pid);
const nameFile = (sessionId, startedAt) => fs.writeFileSync(path.join(NAMES, `${procOf('quiet').pid}.json`), JSON.stringify({ pid: procOf('quiet').pid, sessionId, cwd: PROJ, startedAt, kind: 'interactive' }));
nameFile(STALE, Date.now() - 3 * 86400000);
write(STALE);
const report = (event, state, data = {}) => c.request('agent.report', { pane: panes.hooked, assistant: 'claude', event, session: HOOKED, state, cwd: PROJ, pid: procOf('hooked').pid, data: { hook_event_name: event, session_id: HOOKED, cwd: PROJ, transcript_path: tr(HOOKED), ...data } });
await report('SessionStart', 'idle');
await report('UserPromptSubmit', 'working', { prompt: 'Read BRIEF.md' });
await report('PreToolUse', 'needs_you', { tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Which one first?', options: [{ label: 'A' }, { label: 'B' }] }] } });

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
const chatOf = async (k) => {
  const r = await fetch(`${base}/api/desk/chat?key=${encodeURIComponent(`kite/ravenry:${panes[k]}`)}`);
  return { status: r.status, body: await r.json() };
};
const SOON = 'Its chat shows up here in a moment.';
const rowOf = async (k) => { const st = await (await fetch(base + '/api/state')).json(); return ((st.projects.find((x) => x.id === 'kite') || {}).sessions || []).find((s) => s.surfaceId === `ravenry:${panes[k]}`) || null; };
const until = async (fn, ms = 10000) => { const t0 = Date.now(); let v = null; while (Date.now() - t0 < ms) { try { v = await fn(); } catch { v = null; } if (v) return v; await sleep(150); } return null; };

board = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
board.stdout.on('data', (d) => { boardLog += d; });
board.stderr.on('data', (d) => { boardLog += d; });
check('both sessions are on the board', !!(await until(async () => (await rowOf('quiet')) && (await rowOf('hooked')), 15000)), boardLog.slice(-800));
for (const k of ['quiet', 'hooked']) {
  const ch = await chatOf(k);
  check(`${k}: no transcript yet, its chat comes in a moment`, ch.status === 404 && ch.body.soon === true && ch.body.error === SOON, `${ch.status} ${JSON.stringify(ch.body)}`);
}
check('quiet: a file left by an older process names nothing', !(await rowOf('quiet')).sessionId);
nameFile(QUIET, Date.parse(procOf('quiet').startedAt) + 900);
const named = await until(async () => { const r = await rowOf('quiet'); return r && r.sessionId === QUIET ? r : null; }, 8000);
check('quiet: Claude Code\'s own file names its session', !!named, JSON.stringify(await rowOf('quiet')).slice(0, 200));
let ch = await chatOf('quiet');
check('quiet: still on its way', ch.status === 404 && ch.body.soon === true, `${ch.status} ${JSON.stringify(ch.body)}`);
write(QUIET); write(HOOKED);
for (const [k, sid] of [['quiet', QUIET], ['hooked', HOOKED]]) {
  ch = await until(async () => { const x = await chatOf(k); return x.status === 200 ? x : null; }) || await chatOf(k);
  check(`${k}: its chat is there once written`, ch.status === 200 && JSON.stringify(ch.body.items).includes(`the reply of ${sid}`), `${ch.status} ${ch.body.error || ''}`);
}
c.close();
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
