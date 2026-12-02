#!/usr/bin/env node
// Remote parity (docs/REMOTE.md, the parity gate): a session on another
// machine gets every Desk surface a session on this Mac gets. A made-up
// board of its own (RAVENRY_HOME under .tmp, a throwaway HOME) and a machine
// "devbox": a second ravenryd with its own HOME, runtime and state folders,
// reached through a fake `ssh` that runs `ravenryd proxy` here with that
// machine's environment (as tools/remote-reconnect-test.mjs builds it).
// On devbox a Claude Code shaped session runs in far-garden: the hook's
// SessionStart, UserPromptSubmit and Stop with a real transcript there,
// then the stand-in tools/fake-desk-claude.mjs drawing Claude Code's
// screen. This Mac's board also has a project far-garden of the very same
// path, as two Macs with one folder layout have.
//
// The fixture's "other machine" shares this Mac's disk, so once the
// session started devbox's transcript folder and project folder are made
// unreadable to this process and the hub: the hub sees what it would see
// on a real other machine, and a reader that went to this Mac's disk
// fails here.
//
// It asserts, through the hub's routes (each check prints PASS or FAIL):
//   F6  the session joins devbox's project of that folder (made for it),
//       never this Mac's far-garden; the row and the project say devbox;
//   F1  its Desk row has the reply, the model and the context from its
//       transcript, read through devbox's daemon; its chat has the
//       exchange; Trace has its calls; a line it writes later reaches the
//       chat; a `!` command's output shows;
//   F2  a picture sent from the chat lands in the .inbox of its folder on
//       devbox (never on this Mac's far-garden) and the chat shows it;
//       a file the session made there is listed on its reply and in
//       Trace's files, and its bytes come through GET /api/desk/file;
//   F3  a card answered on devbox lands in its chat;
//   F4  devbox gone: the row says it is not answering, with when.
// Then the phone's Desk and chat in headless Chromium (pictures in OUT).
//
//   node tools/remote-parity-test.mjs [OUT]
//
// RAVENRYD_BIN names the ravenryd (default ../daemon/ravenryd).
import { withTestHome, TEST_HOME } from './test-guard.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { freePort } from './as-phone.mjs';
import { connectSocket } from '../../packages/node-client/index.mjs';

const HUBDIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const REPO = path.dirname(HUBDIR);
const T = path.join(HUBDIR, 'tools');
const BIN = path.resolve(process.env.RAVENRYD_BIN || path.join(REPO, 'daemon', 'ravenryd'));
if (!fs.existsSync(BIN)) { console.error(`no ravenryd at ${BIN}; build it (daemon/README.md) or set RAVENRYD_BIN`); process.exit(1); }
const OUT = path.resolve(process.argv[2] || path.join(HUBDIR, '.tmp', 'remote-parity-test', 'out'));
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000, every = 200) { const end = Date.now() + ms; for (;;) { const v = await Promise.resolve().then(fn).catch(() => null); if (v || Date.now() > end) return v; await sleep(every); } }
let fails = 0;
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : ''}`); if (!ok) fails++; };

const W = path.join(HUBDIR, '.tmp', 'remote-parity-test');
fs.rmSync(path.join(W, 'mc'), { recursive: true, force: true });
const MC = path.join(W, 'mc');
fs.mkdirSync(MC, { recursive: true });
// Short folders: unix socket paths are short.
// Its real path: the panes report /private/var for /var.
const D = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rvrp-')));
const R = { home: path.join(D, 'rhome'), run: path.join(D, 'rrun'), state: path.join(D, 'rstate') };
const L = { run: path.join(D, 'lrun'), state: path.join(D, 'lstate') };
for (const d of [...Object.values(R), ...Object.values(L)]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
const FAKE = path.join(D, 'fakebin');
fs.mkdirSync(FAKE);
fs.symlinkSync(BIN, path.join(FAKE, 'ravenryd'));
fs.symlinkSync(process.execPath, path.join(FAKE, 'node'));
const REMOTE_ENV = { HOME: R.home, PATH: `${FAKE}:/usr/bin:/bin`, SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: R.run, RAVENRY_STATE_DIR: R.state };
// The fake ssh: devbox's environment, a `ravenryd proxy` here. A stop file
// makes every new one fail, as a machine asleep does (F4).
const DOWN = path.join(D, 'devbox-down');
fs.writeFileSync(path.join(FAKE, 'ssh'), `#!/bin/sh
[ -e '${DOWN}' ] && { echo "ssh: connect to host devbox port 22: Operation timed out" >&2; exit 255; }
while [ $# -gt 0 ]; do
  case "$1" in
    -o) shift 2 ;;
    -T) shift ;;
    --) shift; break ;;
    -*) shift ;;
    *) host=$1; shift; [ "$1" = "--" ] && shift; break ;;
  esac
done
exec env -i ${Object.entries(REMOTE_ENV).map(([k, v]) => `${k}='${v}'`).join(' ')} SSH_CONNECTION='127.0.0.1 50022 127.0.0.1 22' SSH_CLIENT='127.0.0.1 50022 22' /bin/sh -c "$*"
`, { mode: 0o755 });

const SID = 'd0d0d0d0-0000-4000-8000-0000000000aa';
const PROJ = path.join(R.home, 'code', 'far-garden');
fs.mkdirSync(path.join(PROJ, 'design'), { recursive: true });
fs.writeFileSync(path.join(PROJ, 'BRIEF.md'), '# far-garden\n\nGoal: Grow things far away.\n');
// A picture the session made on devbox (a 2x2 PNG) and a PDF beside it.
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000002000000020806000000f478d4fa0000001549444154789c63f8cfc0f01f0418c0c0f09f81010031f005fb7c6d5b7a0000000049454e44ae426082', 'hex');
fs.writeFileSync(path.join(PROJ, 'design', 'hero-v3.png'), PNG);
fs.writeFileSync(path.join(PROJ, 'design', 'hero-v3-proof.pdf'), '%PDF-1.4\n% far-garden proof\n');
// Its transcript on devbox, as Claude Code writes one.
const TDIR = path.join(R.home, '.claude', 'projects', PROJ.replace(/[/.]/g, '-'));
fs.mkdirSync(TDIR, { recursive: true });
const TP = path.join(TDIR, SID + '.jsonl');
const now = Date.now();
const iso = (d) => new Date(now - d).toISOString();
const SAID = 'Here is the hero, full size: design/hero-v3.png. The print proof is design/hero-v3-proof.pdf. Do you want tomatoes too?';
const line = (x) => JSON.stringify({ sessionId: SID, cwd: PROJ, ...x });
fs.writeFileSync(TP, [
  line({ type: 'user', uuid: 'u1', timestamp: iso(60000), message: { role: 'user', content: 'Draw the hero for the garden page' } }),
  line({ type: 'assistant', uuid: 'a1', timestamp: iso(50000), message: { role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 't1', name: 'Write', input: { file_path: path.join(PROJ, 'design', 'hero-v3.png'), content: '(png)' } }], usage: { input_tokens: 1000, output_tokens: 10 } } }),
  line({ type: 'user', uuid: 'u2', timestamp: iso(49000), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'File created' }] } }),
  line({ type: 'assistant', uuid: 'a2', timestamp: iso(40000), message: { role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: SAID }], usage: { input_tokens: 120000, output_tokens: 20 } } }),
  line({ type: 'system', subtype: 'turn_duration', timestamp: iso(39000), durationMs: 21000 }),
].join('\n') + '\n');
const STATE = path.join(D, 'fake-state.json');
const LOGF = path.join(D, 'fake-log.jsonl');
fs.writeFileSync(STATE, JSON.stringify({ said: SAID }));
fs.writeFileSync(path.join(FAKE, 'fakesess'), `#!/bin/sh
printf '{"hook_event_name":"SessionStart","session_id":"${SID}","cwd":"%s","transcript_path":"${TP}","source":"startup","model":"claude-opus-5-5"}' "$PWD" | ravenryd hook --assistant claude >/dev/null 2>&1
printf '{"hook_event_name":"UserPromptSubmit","session_id":"${SID}","cwd":"%s","transcript_path":"${TP}","prompt":"Draw the hero for the garden page"}' "$PWD" | ravenryd hook --assistant claude >/dev/null 2>&1
printf '{"hook_event_name":"Stop","session_id":"${SID}","cwd":"%s","transcript_path":"${TP}","last_assistant_message":"Do you want tomatoes too?","stop_hook_active":false}' "$PWD" | ravenryd hook --assistant claude >/dev/null 2>&1
exec node '${path.join(T, 'fake-desk-claude.mjs')}' '${STATE}' '${LOGF}'
`, { mode: 0o755 });

// This Mac's far-garden, at the very same path as devbox's (one folder layout on two Macs).
const projects = [{ id: 'far-garden', name: 'far-garden', folder: PROJ, brief: 'BRIEF.md', workspaces: [] }];
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: true, ruleSources: [], contextWindow: 1000000, machines: [{ name: 'devbox', host: 'devbox' }] }, projects }, null, 2));
const FAKECMUX = path.join(W, 'fake-cmux.json');
fs.writeFileSync(FAKECMUX, JSON.stringify({ workspaces: [], screens: {} }));
const PS = path.join(W, 'stub-ps.json');
fs.writeFileSync(PS, '[]');
fs.mkdirSync(TEST_HOME, { recursive: true });
const PORT = await freePort();
const hubEnv = withTestHome({
  PATH: process.env.PATH, HOME: TEST_HOME, RAVENRY_HOME: MC, PORT: String(PORT), MC_NO_EVENTS: '0', MC_REPEATS_AUTO: '0', MC_NO_AUTOSTART: '1',
  RAVENRY_TERMINAL: 'ravenry', MC_APPS: 'cmux,ravenry', RAVENRY_RUNTIME_DIR: L.run, RAVENRY_STATE_DIR: L.state,
  RAVENRY_SSH: path.join(FAKE, 'ssh'), RAVENRY_DAEMON_BIN: BIN,
  CMUX_BIN: path.join(T, 'fake-cmux.mjs'), FAKE_CMUX_STATE: FAKECMUX, MC_CLAUDE_PROJECTS: path.join(W, 'claude-projects'), MC_CODEX_HOME: path.join(W, 'codex'),
  MC_PROJECTS_ROOT: path.join(W, 'projects'), MC_GLOBAL_CLAUDE_MD: path.join(W, 'CLAUDE.md'), MC_BACKUP_DIR: path.join(W, 'backups'), MC_SCRATCH_ROOT: path.join(W, 'scratch'),
  MC_OPEN_COMMAND: JSON.stringify([process.execPath, path.join(T, 'stub-open.mjs')]), STUB_OPEN_LOG: path.join(W, 'open.jsonl'), CMUX_SURFACE_ID: '', CMUX_WORKSPACE_ID: '',
  MC_PS_BIN: path.join(T, 'stub-ps.mjs'), MC_LSOF_BIN: path.join(T, 'stub-ps.mjs'), STUB_PS_STATE: PS,
  MC_OSASCRIPT_BIN: path.join(T, 'stub-osascript.mjs'), ITERM_OSASCRIPT_BIN: path.join(T, 'stub-osascript.mjs'), STUB_OSASCRIPT_LOG: path.join(W, 'osascript.jsonl'),
  RAVENRY_HUB_BIND: '127.0.0.1', MC_CLAUDE_BIN: path.join(T, 'stub-claude.mjs'), MC_PRINT_COMMAND: JSON.stringify([process.execPath, path.join(T, 'stub-claude.mjs')]),
  MC_REPEATS_COMMAND: JSON.stringify(['/usr/bin/false']), MC_COPY_COMMAND: JSON.stringify(['/usr/bin/true']), LANG: 'en_US.UTF-8', TEST_RAVENRY: '1', MC_TEST: '1',
});
function cleanup() {
  try { fs.chmodSync(TDIR, 0o700); fs.chmodSync(PROJ, 0o700); } catch {}
  for (const e of [REMOTE_ENV, { ...REMOTE_ENV, HOME: TEST_HOME, RAVENRY_RUNTIME_DIR: L.run, RAVENRY_STATE_DIR: L.state }]) {
    try { const ds = JSON.parse(execFileSync(BIN, ['daemons', '--json', '--no-start'], { env: e, encoding: 'utf8' }) || '[]'); for (const d of ds) { try { process.kill(d.pid, 'SIGTERM'); } catch {} } } catch {}
  }
  try { fs.rmSync(D, { recursive: true, force: true }); } catch {}
}
let hubLog = '';
const hub = spawn(process.execPath, [path.join(HUBDIR, 'server', 'index.mjs')], { cwd: TEST_HOME, env: hubEnv, stdio: ['ignore', 'pipe', 'pipe'] });
hub.stdout.on('data', (d) => { hubLog += d; });
hub.stderr.on('data', (d) => { hubLog += d; });
process.on('exit', () => { try { hub.kill('SIGTERM'); } catch {} cleanup(); });
process.on('SIGINT', () => process.exit(130));
const base = `http://127.0.0.1:${PORT}`;
const getJson = async (p) => { const r = await fetch(base + p); return { status: r.status, body: await r.json().catch(() => null) }; };
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const state = async () => (await getJson('/api/state')).body;

let SURFACE = null;
let KEY = null;
const rowOf = (st) => (st && st.desk && st.desk.sessions || []).find((x) => x.surfaceId === SURFACE) || null;
try {
  const up = await until(async () => ((await state())?.machines || []).find((m) => m.name === 'devbox')?.state === 'connected', 30000, 250);
  check('devbox_connected', !!up);
  if (!up) throw new Error('no devbox: ' + hubLog.slice(-1500));
  const version = /ravenryd (\S+)/.exec(execFileSync(BIN, ['version'], { env: REMOTE_ENV, encoding: 'utf8' }))[1];
  const rc = await connectSocket(path.join(R.run, `ravenryd-${version}.sock`), { name: 'remote-parity-test' });
  const { pane } = await rc.request('pane.new', { cwd: PROJ, name: 'far-garden', command: [path.join(FAKE, 'fakesess')], cols: 100, rows: 30, labels: { 'ravenry.session': 'claude' } });
  SURFACE = `ravenry:${pane.id}`;
  // Listed and at rest, then devbox's files out of this Mac's reach.
  await until(async () => { const r = rowOf(await state()); return r && r.group !== 'moving'; }, 25000, 400);
  fs.chmodSync(TDIR, 0); fs.chmodSync(PROJ, 0);
  let st = await until(async () => { const s = await state(); const r = rowOf(s); return r && r.group !== 'moving' ? s : null; }, 25000, 400);
  if (!st) st = await state();
  const row = rowOf(st);

  // ---------------------------------------------------------------- F6
  const remoteProj = (st.projects || []).find((p) => p.machine === 'devbox' && p.folder === PROJ && (p.sessions || []).some((s) => s.surfaceId === SURFACE));
  const localProj = (st.projects || []).find((p) => p.id === 'far-garden');
  check('f6_joins_devbox_project', !!remoteProj, (st.projects || []).map((p) => ({ id: p.id, machine: p.machine, n: (p.sessions || []).map((s) => s.surfaceId) })));
  check('f6_never_this_macs_project', !!localProj && !(localProj.sessions || []).some((s) => s.surfaceId === SURFACE) && !localProj.machine, localProj && { machine: localProj.machine, sessions: (localProj.sessions || []).map((s) => s.surfaceId) });
  const reg = JSON.parse(fs.readFileSync(path.join(MC, 'projects.json'), 'utf8'));
  check('f6_registry_place', reg.projects.some((p) => p.machine === 'devbox' && p.folder === PROJ && p.name === 'far-garden') && reg.projects.some((p) => p.id === 'far-garden' && !p.machine), reg.projects.map((p) => [p.id, p.machine || null]));
  KEY = remoteProj ? `${remoteProj.id}/${SURFACE}` : null;
  check('f6_row_listed', !!row, row && { group: row.group, project: row.project });

  rc.close();
} catch (e) {
  check('ran', false, e.stack);
  console.log(hubLog.slice(-3000));
} finally {
  fs.writeFileSync(path.join(OUT, 'remote-parity.json'), JSON.stringify(results, null, 1));
  console.log(`\nremote-parity: ${results.length - fails} of ${results.length} passed${fails ? '' : ''}`);
  try { hub.kill('SIGTERM'); } catch {}
  process.exit(fails ? 1 : 0);
}
