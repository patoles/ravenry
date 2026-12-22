#!/usr/bin/env node
// Whose a session is when two projects share a folder (server/startedfor.mjs, server/index.mjs eventOwner), on a test
// board with its own ravenryd and a stand-in Claude Code that reports through `ravenryd hook`:
//   - New project in a folder another project uses: its first session is the new project's, not the first listed one's;
//   - a session started for either project (POST /api/sessions/start), and one opened by Revive, is that project's;
//   - New project on that folder and name again makes no twin: its session starts in the project there, and it says so;
//   - one nobody started for a project keeps the folder rule: the first project of the folder;
//   - all of it the same after the hub starts again;
//   - a hand-off's fresh session is the same project's, and so is one continued in a new pane;
//   - the hand-off's file, resolved with no marker, is the started project's brief.
// Everything in .tmp/ and a temp folder; no model. Usage: RAVENRYD_BIN=../daemon/ravenryd node tools/session-project-test.mjs
import { withStubMachine } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { freePort } from './as-phone.mjs';
import { connectSocket } from '../../packages/node-client/index.mjs';

const BIN = process.env.RAVENRYD_BIN && path.resolve(process.env.RAVENRYD_BIN);
if (!BIN) { console.log('SKIP  session-project-test: set RAVENRYD_BIN to a ravenryd binary'); process.exit(0); }
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'sessproj-'));
const HOME = path.join(T, 'home'), MC = path.join(T, 'mc'), SHARED = path.join(HOME, 'Projects', 'kite');
for (const d of [MC, SHARED, path.join(HOME, '.claude'), path.join(T, 'bin')]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(SHARED, 'BRIEF.md'), '# Kite\n\nGoal: Fly.\n\n## Hand-off\n');
const CLAUDE = path.join(T, 'bin', 'fake-claude.cjs');
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false, handoffAutoStart: false, projectsRoot: path.join(HOME, 'Projects'), launchCommand: CLAUDE, handoffCommand: CLAUDE }, projects: [
  { id: 'kite', name: 'Kite', folder: SHARED, workspaces: [], brief: 'BRIEF.md' },
] }, null, 2));
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvs-')), RUN = path.join(D, 'run');
// Reports its start, a prompt and a finished turn from its pane, then stays, as an assistant at rest does.
fs.writeFileSync(CLAUDE, `#!${process.execPath}
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const a = process.argv.slice(2), i = a.indexOf('--resume');
const sid = i >= 0 ? a[i + 1] : require('crypto').randomUUID(), cwd = process.cwd();
const tp = path.join(${JSON.stringify(path.join(HOME, '.claude', 'projects'))}, cwd.replace(/[^A-Za-z0-9-]/g, '-'), sid + '.jsonl');
fs.mkdirSync(path.dirname(tp), { recursive: true });
const rec = (o) => JSON.stringify({ cwd, sessionId: sid, timestamp: new Date().toISOString(), ...o }) + '\\n';
if (i < 0) fs.writeFileSync(tp, rec({ type: 'user', message: { role: 'user', content: a[a.length - 1] || 'hi' } }) + rec({ type: 'assistant', message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Done.' }], usage: { input_tokens: 5, output_tokens: 8 } } }) + rec({ type: 'system', subtype: 'turn_duration' }));
for (const e of ['SessionStart', 'UserPromptSubmit', 'Stop']) spawnSync(${JSON.stringify(BIN)}, ['hook', '--assistant', 'claude'], { input: JSON.stringify({ hook_event_name: e, session_id: sid, cwd, transcript_path: tp, ...(e === 'SessionStart' ? { source: 'startup' } : e === 'Stop' ? { last_assistant_message: 'Done.' } : { prompt: 'hi' }) }) });
process.stdout.write('\\x1b[2J\\x1b[H\\u23fa Done.\\r\\n' + '\\u2500'.repeat(60) + '\\r\\n\\u276f \\r\\n' + '\\u2500'.repeat(60) + '\\r\\n  ? for shortcuts\\r\\n');
setInterval(() => {}, 1e6);
`, { mode: 0o755 });

let fails = 0, passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700)}`); if (ok) passes++; else fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 20000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v || Date.now() > end) return v; await sleep(150); } }

const PORT = await freePort();
const DENV = { HOME, PATH: '/usr/bin:/bin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: path.join(D, 'state') };
const daemon = spawn(BIN, ['serve'], { env: DENV, stdio: 'ignore' });
let log = '', board = null;
const startBoard = async () => {
  board = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], { env: withStubMachine({
    ...DENV, PATH: process.env.PATH, RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry', RAVENRY_DAEMON_BIN: BIN, MC_CLAUDE_SETTINGS: path.join(T, 'claude-settings.json'),
    MC_CLAUDE_PROJECTS: path.join(HOME, '.claude', 'projects'), MC_CODEX: '0', MC_REPEATS_AUTO: '0', TEST_RAVENRY: '1', MC_TEST: '1',
  }), stdio: ['ignore', 'pipe', 'pipe'] });
  for (const s of [board.stdout, board.stderr]) s.on('data', (d) => { log += d; });
  return until(async () => (await state()).generatedAt, 30000);
};
const stopBoard = () => new Promise((r) => { board.once('exit', r); board.kill('SIGTERM'); });
const base = `http://127.0.0.1:${PORT}`;
const state = async () => (await fetch(base + '/api/state')).json();
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
// The projects a tab's session is listed under, once the board knows its session id.
const rowOf = async (sf) => { const st = await state(); const at = st.projects.filter((p) => p.sessions.some((s) => s.surfaceId === sf && s.sessionId)); return at.length ? { in: at.map((p) => p.id).join(), sid: at[0].sessions.find((s) => s.surfaceId === sf).sessionId } : null; };
const seen = async (sf) => (await until(() => rowOf(sf))) || { in: 'nowhere', sid: null };

try {
  check('the board answers', !!(await startBoard()), log.slice(-600));

  const made = await post('/api/project/new', { name: 'Kite shop', goal: 'Sell kites.', existingFolder: SHARED });
  check('New project in a folder another project uses: made, its session started', made.status === 200 && made.j.id === 'kite-shop' && !!made.j.surfaceId, made);
  const first = await seen(made.j.surfaceId);
  check('its first session is the new project\'s, not the other one\'s of that folder', first.in === 'kite-shop', first);

  const tabs = { [made.j.surfaceId]: 'kite-shop' };
  for (const id of ['kite-shop', 'kite']) {
    const s = await post('/api/sessions/start', { projectId: id, assistant: 'claude', worktree: false });
    const at = await seen(s.j.surfaceId);
    check(`New session for ${id}: it is ${id}'s`, s.status === 200 && at.in === id, { at, s });
    tabs[s.j.surfaceId] = id;
  }
  const rv = await post('/api/project/revive', { projectId: 'kite-shop' });
  const rvAt = await seen(rv.j.surfaceId);
  check('Revive for kite-shop: it is kite-shop\'s', rv.status === 200 && rvAt.in === 'kite-shop', { rvAt, rv });
  tabs[rv.j.surfaceId] = 'kite-shop';

  // New project on the same folder and name again: no twin, the session starts in the project there, told what was asked.
  const again = await post('/api/project/new', { name: 'kite SHOP', goal: 'Sell string too.', milestones: 'Price list', existingFolder: SHARED });
  const againAt = await seen(again.j.surfaceId);
  const listed = (await state()).projects.map((p) => p.id).join();
  check('the same name in that folder again: no second project, no second brief, its session in the one there', again.status === 200 && again.j.id === 'kite-shop' && listed === 'kite,kite-shop' && againAt.in === 'kite-shop' && !fs.existsSync(path.join(SHARED, 'BRIEF-kite-shop-2.md')), { again, againAt, listed });
  check('...the answer says it used the project already there', /^Kite shop is a project in .* already, so it is used and no second one was made\. Claude is reading its brief/.test(again.j.message || ''), again.j);
  const told = fs.readFileSync(path.join(HOME, '.claude', 'projects', fs.realpathSync(SHARED).replace(/[^A-Za-z0-9-]/g, '-'), `${againAt.sid}.jsonl`), 'utf8');
  check('...and the session is told its brief and what was asked', told.includes('Read BRIEF-kite-shop.md (Hand-off section first), then start on this: Sell string too. First milestones: Price list'), told.slice(0, 400));
  tabs[again.j.surfaceId] = 'kite-shop';

  const sock = fs.readdirSync(RUN).filter((n) => n.endsWith('.sock')).map((n) => path.join(RUN, n))[0];
  const dc = await connectSocket(sock, { name: 'session-project-test' });
  const { pane } = await dc.request('pane.new', { command: [CLAUDE, 'hello'], cwd: SHARED, cols: 100, rows: 24 });
  const own = await seen(`ravenry:${pane.id}`);
  check('a session nobody started for a project keeps the folder rule: the first project there', own.in === 'kite', own);
  tabs[`ravenry:${pane.id}`] = 'kite';

  await stopBoard();
  check('the board starts again', !!(await startBoard()));
  for (const [sf, id] of Object.entries(tabs)) { const at = await seen(sf); check(`after the hub started again: ${sf.slice(0, 14)} is still ${id}'s`, at.in === id, at); }

  // A hand-off written by kite-shop's first session: its fresh one is started by the board.
  const at = new Date().toISOString();
  fs.mkdirSync(path.join(MC, 'handoffs'), { recursive: true });
  fs.writeFileSync(path.join(MC, 'handoffs', `${first.sid}.json`), JSON.stringify({ sessionId: first.sid, state: 'written', writtenAt: at, cwd: SHARED, folder: SHARED, surfaceId: made.j.surfaceId, projectId: 'kite-shop', handoffFile: path.join(SHARED, 'BRIEF-kite-shop.md'), history: [{ state: 'written', at }] }));
  await until(async () => (await state()).projects.some((p) => p.sessions.some((s) => s.handoff && s.handoff.state === 'written')));
  const ho = await post('/api/handoff/start', { sessionId: first.sid, projectId: 'kite-shop' });
  const fresh = await until(async () => { for (const p of (await state()).projects) for (const s of p.sessions) if (s.sessionId && !tabs[s.surfaceId]) return { in: p.id, sf: s.surfaceId }; return null; });
  check('a hand-off\'s fresh session is the same project\'s', ho.status === 200 && !!fresh && fresh.in === 'kite-shop', { ho, fresh });

  // Its pane gone, the conversation continued in a new one: by its session id.
  const old = await seen(rv.j.surfaceId);
  await dc.request('pane.close', { pane: rv.j.surfaceId.replace('ravenry:', '') });
  const last = await until(async () => { const r = await post('/api/sessions/resume', { projectId: 'kite-shop', sessionId: old.sid }); return r.status === 200 && r.j.surfaceId !== rv.j.surfaceId ? r : null; });
  const cont = last ? await seen(last.j.surfaceId) : null;
  check('continued in a new pane: still its project\'s', !!cont && cont.in === 'kite-shop' && cont.sid === old.sid, { cont, old, last });

  const handoff = await import('../server/handoff.mjs');
  const projects = JSON.parse(fs.readFileSync(path.join(MC, 'projects.json'), 'utf8')).projects;
  check('the hand-off\'s file, with no marker yet: the started project\'s brief', handoff.resolveHandoffFile({ cwd: SHARED, projects, started: 'kite-shop' }).file === path.join(SHARED, 'BRIEF-kite-shop.md'), handoff.resolveHandoffFile({ cwd: SHARED, projects, started: 'kite-shop' }));
  dc.close?.();
} catch (e) {
  check('the test ran', false, String(e.stack || e));
} finally {
  if (fails) console.log(log.split('\n').slice(-25).join('\n'));
  board && board.kill('SIGTERM');
  daemon.kill('SIGTERM');
  await sleep(500);
  fs.rmSync(D, { recursive: true, force: true });
  if (!fails) fs.rmSync(T, { recursive: true, force: true });
}
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
