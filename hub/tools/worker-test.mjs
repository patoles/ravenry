#!/usr/bin/env node
// A worker on cards, end to end (docs/WORKERS.md, phase 3 step 1): a real
// ravenryd and a board on scratch data, and a stand-in `claude`
// (tools/fake-stream-claude.mjs) that replays the streams recorded from the
// real Claude Code; never a model run.
//
//   - `ravenry work start --stream <words of its title>` (the tree's own
//     ravenry): its pane opens labelled ravenry.role=worker and
//     ravenry.transport=stream, running server/workerrun.mjs, which starts
//     the stand-in with -p, stream-json in and out, --permission-prompt-tool
//     stdio and the session id the hub chose; never --bare;
//   - its first turn asks to run a Bash command: a card of kind
//     `permission`, held by the hub, keyed to the piece of work, worded
//     (Claude Code asks, Allow once, Allow `echo ravenry-probe *` for this
//     session, Edit then allow, Refuse, the reason box); the work's stream
//     says cards, its Now line the call; the pane's log says what it does;
//   - Allow once from the phone (its port, its device token, as the app's
//     alert posts it): the command runs, the card closes answered, the log
//     says so;
//   - Reply on the Desk reaches it through its stream (never typed into its
//     pane), and so does the chat's send;
//   - Refuse with a reason: the reason reaches it; Edit then allow: the
//     edited command is the one that runs;
//   - a hub restart with a card open: the runner and its pane go on, the
//     card comes back with the same id, unalerted, and is answered (Allow
//     for this session); the next request that rule covers is not asked;
//   - Open in terminal: the stream ends and the real TUI (the stand-in's)
//     runs in the same pane on the same session, the label says pty, the
//     work's stream says terminal; a Reply then is typed into the TUI;
//   - Back to cards: the TUI quits, the stream resumes the same session with
//     the rules allowed for it, the label says stream again, a Reply goes
//     through the stream;
//   - closing its pane ends the worker.
//
// Usage: [RAVENRYD_BIN=../daemon/ravenryd] node tools/worker-test.mjs
import { withStubMachine } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BIN = path.resolve(process.env.RAVENRYD_BIN || path.join(ROOT, '..', 'daemon', 'ravenryd'));
if (!fs.existsSync(BIN)) { console.log(`SKIP  worker-test: no ravenryd at ${BIN} (set RAVENRYD_BIN)`); process.exit(0); }

fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'worker-'));
const HOME = path.join(T, 'home');
const MC = path.join(HOME, '.ravenry');
const PROJ = path.join(HOME, 'Projects', 'chord-lab');
const CLAUDE = path.join(HOME, '.claude', 'projects');
for (const d of [path.join(MC, 'events'), PROJ, CLAUDE]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(PROJ, 'BRIEF.md'), ['# Chord lab', '', 'Goal: Detect chords.', '', '## Plan',
  '### Chord detection', 'Runs on its own. Started: 2026-11-30 10:00. Not in the plan: stop and ask.', 'Goal: "Chords come out right"', '',
  '- [ ] Do: Write the probe', '- [ ] Done when: The probe file says ravenry-probe', '', '## Next step', 'Go.', ''].join('\n'));
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false }, projects: [{ id: 'chord-lab', name: 'chord-lab', folder: PROJ, workspaces: [], brief: 'BRIEF.md' }] }, null, 2));
const SETTINGS = path.join(T, 'claude-settings.json');
fs.writeFileSync(SETTINGS, '{}');
const PS = path.join(T, 'stub-ps.json');
fs.writeFileSync(PS, '[]');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1500)}`); if (!ok) fails++; };
const freePort = () => new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(120);
  }
}

// ------------------------------------------------------------ a paired phone

const PTOKEN = crypto.randomBytes(32).toString('base64url');
const b64u = (b) => Buffer.from(b).toString('base64url');
fs.writeFileSync(path.join(MC, 'phone.json'), JSON.stringify({
  key: b64u(crypto.randomBytes(32)), access: true, away: false,
  tokens: [{ hash: crypto.createHash('sha256').update(PTOKEN).digest('hex'), id: 'dpixel01', name: 'Pixel', platform: 'android', app: '0.1.0', created: new Date().toISOString(), lastSeen: new Date().toISOString(), push: null }],
}), { mode: 0o600 });

// ------------------------------------------------------------ the daemon

const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvwk-'));
const RUN = path.join(D, 'run');
const STATE = path.join(D, 'state');
const DENV = { HOME, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: STATE };
const daemon = spawn(BIN, ['serve'], { env: DENV, stdio: 'ignore' });
let board = null;
let boardLog = '';
process.on('exit', () => {
  if (board) board.kill('SIGKILL');
  daemon.kill('SIGTERM');
  try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ }
});
process.on('SIGINT', () => process.exit(130));
const { connectSocket, daemonSockets } = await import('../../packages/node-client/index.mjs');
let sock = null;
for (let i = 0; i < 100 && !sock; i++) { try { sock = daemonSockets(RUN)[0]?.socket || null; } catch { /* not yet */ } if (!sock) await sleep(50); }
check('the daemon is up', !!sock);
if (!sock) process.exit(1);
const dc = await connectSocket(sock, { name: 'worker-test' });
const panes = async () => (await dc.request('pane.list', { hidden: true })).panes || [];
const screen = async (pane) => { try { return execFileSync(BIN, ['capture', pane, '--socket', sock], { env: DENV, encoding: 'utf8' }); } catch (e) { return String(e.stdout || ''); } };

// ------------------------------------------------------------ the stand-in claude

const FLOG = path.join(T, 'fake-stream.jsonl');
const CLAUDE_BIN = path.join(T, 'bin', 'claude');
fs.mkdirSync(path.dirname(CLAUDE_BIN), { recursive: true });
fs.writeFileSync(CLAUDE_BIN, `#!/bin/sh\nexport FAKE_STREAM_LOG='${FLOG}' FAKE_STREAM_EVENTS='${path.join(MC, 'events')}' FAKE_STREAM_PROJECTS='${CLAUDE}'\nexec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-stream-claude.mjs')}' "$@"\n`, { mode: 0o755 });
const flog = () => { try { return fs.readFileSync(FLOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };

// ------------------------------------------------------------ the board

const PORT = await freePort();
const PPORT = await freePort();
const env = withStubMachine({
  PATH: process.env.PATH, HOME, LANG: 'en_US.UTF-8', RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry',
  RAVENRY_PHONE_PORT: String(PPORT), RAVENRY_PHONE_HOSTS: '10.0.2.2', RAVENRY_HUB_BIND: '127.0.0.1',
  CMUX_BIN: path.join(ROOT, 'tools', 'fake-cmux.mjs'), FAKE_CMUX_STATE: path.join(T, 'fake-cmux.json'),
  MC_PS_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), MC_LSOF_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), STUB_PS_STATE: PS,
  MC_CLAUDE_PROJECTS: CLAUDE, MC_CLAUDE_SETTINGS: SETTINGS, MC_CODEX: '0', MC_NO_AUTOSTART: '1', MC_REPEATS_AUTO: '0', MC_ALERT_PRIME_MS: '0', TEST_RAVENRY: '1', MC_TEST: '1',
  MC_OPEN_COMMAND: JSON.stringify([process.execPath, path.join(ROOT, 'tools', 'stub-open.mjs')]), STUB_OPEN_LOG: path.join(T, 'open.jsonl'),
  MC_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), ITERM_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), STUB_OSASCRIPT_LOG: path.join(T, 'osascript.jsonl'),
  MC_APPS: 'ravenry', CMUX_SURFACE_ID: '', CMUX_WORKSPACE_ID: '',
  RAVENRY_DAEMON_BIN: BIN, RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: STATE,
  RAVENRY_WORKER_CLAUDE: CLAUDE_BIN,
});
fs.writeFileSync(env.FAKE_CMUX_STATE, JSON.stringify({ workspaces: [] }));
let hubStarts = 0;
function startBoard() {
  hubStarts++;
  const b = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  b.stdout.on('data', (d) => { boardLog += d; });
  b.stderr.on('data', (d) => { boardLog += d; });
  return b;
}
board = startBoard();
const base = `http://127.0.0.1:${PORT}`;
const get = async (p) => (await fetch(base + p)).json();
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const answerOnPhone = (body) => new Promise((resolve, reject) => {
  const data = JSON.stringify(body);
  const q = https.request({ host: '127.0.0.1', port: PPORT, method: 'POST', path: '/api/checkpoints/answer', rejectUnauthorized: false, agent: false,
    headers: { Host: `10.0.2.2:${PPORT}`, Authorization: `Bearer ${PTOKEN}`, 'Content-Type': 'application/json', 'X-Ravenry': '1', 'Content-Length': Buffer.byteLength(data) } }, (res) => {
    let b = '';
    res.on('data', (d) => { b += d; });
    res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch { /* not JSON */ } resolve({ status: res.statusCode, body: j, text: b }); });
  });
  q.on('error', reject);
  q.end(data);
});
const work = async () => ((await get('/api/state')).works || []).find((w) => w.project === 'chord-lab') || null;
const w0 = await until(async () => { const w = await work(); return w ? w : null; }, 25000);
check('the piece of work is on the board, no session', !!w0 && !(w0.sessions || []).some((s) => s.live), boardLog.slice(-1500));
if (!w0) process.exit(1);

// ------------------------------------------------------------ ravenry work start --stream

const RAVENRY = path.join(T, 'bin', 'ravenry');
fs.symlinkSync(BIN, RAVENRY);
const cli = (args) => { try { return { code: 0, out: execFileSync(RAVENRY, args, { env: { ...DENV, RAVENRY_HUB_URL: base }, encoding: 'utf8' }) }; } catch (e) { return { code: e.status, out: String(e.stdout || '') + String(e.stderr || '') }; } };
const refused = cli(['work', 'start', 'Chord']);
check('ravenry work start without --stream starts nothing and says why', refused.code !== 0 && /needs --stream/.test(refused.out), refused.out);
const started = cli(['work', 'start', '--stream', 'Chord']);
check('ravenry work start --stream "Chord": it runs on cards, in a pane of its own', started.code === 0 && /"Chord detection" in chord-lab runs on cards, in pane p/.test(started.out), started.out + boardLog.slice(-1500));
const again = cli(['work', 'start', '--stream', 'Chord']);
check('a second start of the same piece of work is refused', again.code !== 0, again.out);
const paneId = (started.out.match(/in pane (p\w+)/) || [])[1];
const sid = (started.out.match(/session ([0-9a-f-]{36})/) || [])[1];
const p0 = (await panes()).find((p) => p.id === paneId);
const L = (p0 && p0.labels) || {};
check('its pane: labelled worker, stream, its piece of work, claude; running the runner', !!p0 && L['ravenry.role'] === 'worker' && L['ravenry.transport'] === 'stream' && L['ravenry.work'] === w0.id && L['ravenry.session'] === 'claude' && /workerrun\.mjs/.test((p0.command || []).join(' ')), JSON.stringify(p0));
const start = await until(async () => flog().find((x) => x.mode === 'print'), 10000);
const a = (start && start.argv) || [];
check('the runner started claude in print mode on stream-json, permissions over stdio, the hub\'s session id; never --bare', a[0] === '-p' && a.join(' ').includes('--input-format stream-json --output-format stream-json --verbose --permission-prompt-tool stdio') && a.includes('--session-id') && a[a.indexOf('--session-id') + 1] === sid && !a.includes('--bare'), JSON.stringify(a));

// ------------------------------------------------------------ the permission card

const cards = async () => (await get('/api/checkpoints')).checkpoints || [];
const openCard = () => until(async () => (await cards()).find((c) => c.kind === 'permission' && c.state === 'open') || null, 15000);
const c1 = await openCard();
const pw = c1 && c1.words && c1.words.permission;
check('its Bash request is a permission card, keyed to the piece of work, with the command and its folder', !!c1 && c1.workId === w0.id && c1.permission.tool === 'Bash' && c1.permission.command === 'echo ravenry-probe > probe.txt' && c1.pane === paneId, JSON.stringify(c1) + boardLog.slice(-1500));
check('its words: Claude Code asks, Bash in the folder, Allow once, for this session with its rule, Edit then allow, Refuse, the reason box, its own request', !!pw && pw.lead === 'Claude Code asks' && pw.where === 'Bash · in …/Projects/chord-lab' && pw.once === 'Allow once' && pw.session && pw.session.rule === 'echo ravenry-probe *' && pw.edit === 'Edit, then allow' && pw.refuse === 'Refuse' && pw.reason === 'Or refuse with a reason' && /Ravenry runs nothing/.test(pw.own.text), JSON.stringify(pw));
const ws1 = await until(async () => { const w = await work(); return w && w.stream ? w : null; });
check('the piece of work says cards, and its Now line from the stream', !!ws1 && ws1.stream.drive === 'cards' && /echo ravenry-probe/.test((ws1.stream.now && ws1.stream.now.text) || ''), JSON.stringify(ws1 && ws1.stream));
const log1 = await until(async () => { const s = await screen(paneId); return /Asks\s+Bash echo ravenry-probe/.test(s) ? s : null; });
check('its pane is its live log: the call it asks for, in words', !!log1 && /You\s+Run the plan "Chord detection"/.test(log1) && /It waits for you/.test(log1), await screen(paneId));
// A card that opens alerts (server/alerts.mjs checkpointAlert): the Mac's notification is logged as the checkpoint's.
const alertLines = () => (boardLog.match(/desktop: chord-lab needs you \(checkpoint\)/g) || []).length;
await until(async () => alertLines() >= 1, 5000);
await sleep(1500);
check('the card alerted, once', alertLines() === 1, boardLog.split('\n').filter((l) => /desktop:|push:/.test(l)).join('\n'));

// ------------------------------------------------------------ Allow once, from the phone

const r1 = await answerOnPhone({ id: c1.id, approve: true, allow: 'once', by: 'phone' });
check('Allow once from the phone: taken', r1.status === 200 && r1.body && r1.body.checkpoint.state === 'answered' && r1.body.checkpoint.words.after.head === 'Allowed once', r1.text);
const ran1 = await until(async () => flog().find((x) => x.ran) || null);
check('the command ran (in its folder), as allowed', !!ran1 && ran1.ran === 'echo ravenry-probe > probe.txt' && fs.readFileSync(path.join(PROJ, 'probe.txt'), 'utf8').trim() === 'ravenry-probe', JSON.stringify(ran1));
const allowSent = flog().find((x) => x.got && x.got.type === 'control_response');
check('its answer went back on the same request, allow with its input', !!allowSent && allowSent.got.response.response.behavior === 'allow' && allowSent.got.response.response.updatedInput.command === 'echo ravenry-probe > probe.txt' && !allowSent.got.response.response.updatedPermissions, JSON.stringify(allowSent));
const log2 = await until(async () => { const s = await screen(paneId); return /Allowed once, from the phone/.test(s) && /Said\s+done/.test(s) ? s : null; });
check('its log: Allowed once, from the phone; then what it said', !!log2, await screen(paneId));
check('the card is closed on the board', !(await cards()).some((c) => c.id === c1.id));

// ------------------------------------------------------------ Reply, through the stream

const sf = `ravenry:${paneId}`;
const rp = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Also say hi' });
check('Reply on the Desk is taken', rp.status === 200 && rp.body && rp.body.via === 'stream', JSON.stringify(rp) + boardLog.slice(-800));
const heard = await until(async () => flog().find((x) => x.got && x.got.type === 'user' && x.got.message.content === 'Also say hi') || null);
check('it reached the worker as a user message on its stream', !!heard);
const typedInPane = await dc.request('pane.inputs', { pane: paneId }).catch(() => null);
check('nothing was typed into its pane', !typedInPane || !(typedInPane.inputs || []).some((x) => /Also say hi/.test(JSON.stringify(x))), JSON.stringify(typedInPane).slice(0, 400));
const cs = await post('/api/send', { projectId: 'chord-lab', surfaceId: sf, text: 'From the chat too' });
check('the chat\'s send goes through the stream as well', cs.status === 200 && cs.body.via === 'stream' && !!(await until(async () => flog().find((x) => x.got && x.got.type === 'user' && x.got.message.content === 'From the chat too'))), JSON.stringify(cs));

// ------------------------------------------------------------ Refuse with a reason, Edit then allow

await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'probe: refuse me' });
const c2 = await openCard();
const r2 = await post('/api/checkpoints/answer', { id: c2 && c2.id, decline: true, reason: 'not on this branch' });
const refusedLog = await until(async () => flog().find((x) => x.refused != null) || null);
check('Refuse with a reason: its deny carries the reason', r2.status === 200 && r2.body.checkpoint.state === 'declined' && !!refusedLog && /not on this branch/.test(refusedLog.refused), JSON.stringify(r2) + JSON.stringify(refusedLog));
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'probe: edit me' });
const c3 = await until(async () => (await cards()).find((c) => c.kind === 'permission' && c.state === 'open' && c.id !== (c2 && c2.id)) || null);
const r3 = await post('/api/checkpoints/answer', { id: c3 && c3.id, approve: true, command: 'echo edited-probe > probe.txt' });
const ran3 = await until(async () => flog().find((x) => x.ran === 'echo edited-probe > probe.txt') || null);
check('Edit then allow: the edited command is the one that runs', r3.status === 200 && r3.body.checkpoint.words.after.head === 'Allowed as edited' && !!ran3 && fs.readFileSync(path.join(PROJ, 'probe.txt'), 'utf8').trim() === 'edited-probe', JSON.stringify(r3));

// ------------------------------------------------------------ a hub restart with a card open

await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'probe again' });
const c4 = await until(async () => (await cards()).find((c) => c.kind === 'permission' && c.state === 'open' && ![c2, c3].some((x) => x && x.id === c.id)) || null);
const runnerPid = JSON.parse(fs.readFileSync(path.join(MC, 'workers', fs.readdirSync(path.join(MC, 'workers')).find((d) => d.startsWith('w')), 'status.json'), 'utf8')).pid;
await until(async () => alertLines() >= 4, 5000);
const alertsBefore = alertLines();
board.kill('SIGTERM');
await new Promise((r) => board.once('exit', r));
boardLog = '';
board = startBoard();
const back4 = await until(async () => (await cards()).find((c) => c.id === (c4 && c4.id) && c.state === 'open') || null, 25000);
let runnerAlive = false;
try { process.kill(runnerPid, 0); runnerAlive = true; } catch { /* gone */ }
check('a hub restart: the runner and its pane go on, its open card comes back with the same id', !!c4 && !!back4 && runnerAlive && (await panes()).some((p) => p.id === paneId), boardLog.slice(-1500));
await sleep(1500);
check('the card that came back was not alerted again', alertLines() === 0 && alertsBefore === 4, `${alertsBefore} before; after: ${boardLog.split('\n').filter((l) => /desktop:/.test(l)).join(' | ')}`);
const r4 = await post('/api/checkpoints/answer', { id: back4 && back4.id, approve: true, allow: 'session' });
const ran4 = await until(async () => flog().filter((x) => x.ran === 'echo ravenry-probe > probe.txt').length >= 2 ? flog().filter((x) => x.ran).pop() : null);
check('Allow for this session, after the restart: it runs, and the rule goes with the answer at the session level', r4.status === 200 && r4.body.checkpoint.words.after.head === 'Allowed for this session' && !!ran4 && JSON.stringify(ran4.permissions) === JSON.stringify([{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'echo ravenry-probe *' }], behavior: 'allow', destination: 'session' }]), JSON.stringify(r4) + JSON.stringify(ran4));
const n5 = flog().filter((x) => x.ran).length;
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'probe three' });
const ran5 = await until(async () => flog().filter((x) => x.ran).length > n5 ? flog().filter((x) => x.ran).pop() : null);
await sleep(500);
check('the next request that rule covers is not asked: no card, it runs', !!ran5 && ran5.covered === true && !(await cards()).some((c) => c.kind === 'permission' && c.state === 'open'), JSON.stringify(ran5));

// ------------------------------------------------------------ Open in terminal

const tk = await post('/api/workers/takeover', { work: w0.id });
const tui = await until(async () => flog().find((x) => x.mode === 'tui') || null, 15000);
check('Open in terminal: its claude TUI runs on the same session (--resume <id>)', tk.status === 200 && !!tui && tui.argv.join(' ') === `--resume ${sid}`, JSON.stringify(tk) + JSON.stringify(tui));
const tuiScreen = await until(async () => { const s = await screen(paneId); return /Claude Code stand-in \(ravenry test\), resumed/.test(s) ? s : null; });
check('in the same pane', !!tuiScreen, await screen(paneId));
const lbl = await until(async () => { const p = (await panes()).find((x) => x.id === paneId); return p && p.labels['ravenry.transport'] === 'pty' ? p : null; });
check('its label says pty while its terminal runs', !!lbl);
const wt = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'terminal' ? w : null; });
check('the piece of work says terminal, since when', !!wt && !!wt.stream.since, JSON.stringify((await work()).stream));
const printEnded = flog().filter((x) => x.mode === 'print').length === 1;
check('the print-mode process ended first: one driver at a time', printEnded);
const rt = await until(async () => { const r = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'typed in the terminal' }); return r.status === 200 ? r : null; }, 15000);
const typedTui = await until(async () => flog().find((x) => x.tui === 'typed in the terminal') || null);
check('a Reply while it is taken over is typed into its terminal', !!rt && rt.body.via !== 'stream' && !!typedTui, JSON.stringify(rt) + boardLog.slice(-600));

// ------------------------------------------------------------ Back to cards

const hb = await post('/api/workers/handback', { work: w0.id });
const resumed = await until(async () => flog().filter((x) => x.mode === 'print')[1] || null, 20000);
const ra = (resumed && resumed.argv) || [];
check('Back to cards: its terminal quits, the stream resumes the same session with the rule allowed for it', hb.status === 200 && !!resumed && ra.includes('--resume') && ra[ra.indexOf('--resume') + 1] === sid && ra.includes('--allowedTools') && ra.includes('Bash(echo ravenry-probe *)'), JSON.stringify(hb) + JSON.stringify(ra));
const lbl2 = await until(async () => { const p = (await panes()).find((x) => x.id === paneId); return p && p.labels['ravenry.transport'] === 'stream' ? p : null; });
const wc = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'cards' ? w : null; });
check('its label says stream again, the piece of work says cards', !!lbl2 && !!wc);
const rb = await until(async () => { const r = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Hello again' }); return r.status === 200 && r.body.via === 'stream' ? r : null; }, 15000);
const heard2 = await until(async () => flog().filter((x) => x.got && x.got.type === 'user' && x.got.message.content === 'Hello again').length ? true : null);
check('a Reply after it goes through the stream again', !!rb && !!heard2);
const log3 = await screen(paneId);
check('its log says it is back on cards', /Back to cards/.test(log3) && /Heard: Hello again/.test(log3), log3);

// ------------------------------------------------------------ closing its pane

await dc.request('pane.close', { pane: paneId, grace_ms: 500 }).catch(() => null);
const ended = await until(async () => { const w = await work(); return w && !w.stream ? w : null; }, 20000);
check('closing its pane ends the worker: the piece of work has no stream any more', !!ended, JSON.stringify((await work() || {}).stream));
check('no hub error about workers', !/workers: .*(TypeError|ReferenceError)/.test(boardLog), boardLog.split('\n').filter((l) => /workers/.test(l)).join('\n'));

console.log(fails ? `\n${fails} failed (${T})` : `\nall passed (hub started ${hubStarts} times)`);
if (!fails) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* kept */ } }
process.exit(fails ? 1 : 0);
