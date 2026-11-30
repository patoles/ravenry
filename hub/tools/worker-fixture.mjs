// A board with a piece of work to start as a worker on cards (docs/WORKERS.md,
// phase 3 step 1), for hub/tools/worker-test.mjs, the phone's
// apps/phone/tools/worker-web-check.mjs and the Mac's
// apps/macos/scripts/workercheck.mjs: a real ravenryd and a board on scratch
// data (Ravenry mode, its phone port on 127.0.0.1 with a paired phone's
// token, and the tests' phone stand-in when asked), chord-lab's brief with
// the plan "Chord detection" and no session, quiet projects beside it, and a
// stand-in `claude` (tools/fake-stream-claude.mjs) that replays the streams
// recorded from the real Claude Code: never a model run.
import { withStubMachine } from './test-guard.mjs'; // first: keeps the board off the real ~/.ravenry
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const REPO = path.dirname(ROOT);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const freePort = () => new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
export async function until(fn, ms = 15000, every = 120) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}

export const PLAN_TITLE = 'Chord detection';
const QUIET = ['map-sketch', 'song-book', 'bike-shop', 'tide-tables', 'print-shop'];

/**
 * The board. `T`: a scratch folder (under the repository's .tmp for the
 * hub's data guard); `bin`: the ravenryd to run; `phoneStandin`: a port for
 * the tests' phone stand-in (hub/tools/as-phone.mjs phoneEnv), or null.
 * Returns { base, port, pport, ptoken, home, mc, proj, run, sock, dc, bin,
 * flog(), screen(pane), panes(), cli(args), log(), restart(), stop() }.
 */
export async function startWorkerBoard({ T, bin, phoneStandin = null, env: more = {}, briefs = [] }) {
  const HOME = path.join(T, 'home');
  const MC = path.join(HOME, '.ravenry');
  const PROJ = path.join(HOME, 'Projects', 'chord-lab');
  const CLAUDE = path.join(HOME, '.claude', 'projects');
  for (const d of [path.join(MC, 'events'), PROJ, CLAUDE]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(PROJ, 'BRIEF.md'), ['# Chord lab', '', 'Goal: Detect chords.', '', '## Plan',
    `### ${PLAN_TITLE}`, 'Runs on its own. Started: 2026-11-30 10:00. Not in the plan: stop and ask.', 'Goal: "Chords come out right"', '',
    '- [ ] Do: Write the probe', '- [ ] Done when: The probe file says ravenry-probe', '', '## Next step', 'Go.', ''].join('\n'));
  // `briefs`: quiet projects given a brief with no plan yet (where a test starts new work).
  const quiet = QUIET.map((id) => {
    const f = path.join(HOME, 'Projects', id);
    fs.mkdirSync(f, { recursive: true });
    if (briefs.includes(id)) fs.writeFileSync(path.join(f, 'BRIEF.md'), `# ${id}\n\nGoal: Keep it tidy.\n\n## Next step\nNothing yet.\n`);
    return { id, name: id, folder: f, workspaces: [], brief: briefs.includes(id) ? 'BRIEF.md' : null };
  });
  fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false }, projects: [{ id: 'chord-lab', name: 'chord-lab', folder: PROJ, workspaces: [], brief: 'BRIEF.md' }, ...quiet] }, null, 2));
  const SETTINGS = path.join(T, 'claude-settings.json');
  fs.writeFileSync(SETTINGS, '{}');
  const PS = path.join(T, 'stub-ps.json');
  fs.writeFileSync(PS, '[]');

  // A paired phone (the phone port, its device token).
  const ptoken = crypto.randomBytes(32).toString('base64url');
  const b64u = (b) => Buffer.from(b).toString('base64url');
  fs.writeFileSync(path.join(MC, 'phone.json'), JSON.stringify({
    key: b64u(crypto.randomBytes(32)), access: true, away: false,
    tokens: [{ hash: crypto.createHash('sha256').update(ptoken).digest('hex'), id: 'dpixel01', name: 'Pixel', platform: 'android', app: '0.1.0', created: new Date().toISOString(), lastSeen: new Date().toISOString(), push: null }],
  }), { mode: 0o600 });

  // The daemon, in a short folder (its socket's path).
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvwk-'));
  const RUN = path.join(D, 'run');
  const DENV = { HOME, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, SHELL: '/bin/sh', LANG: 'en_US.UTF-8', TERM: 'xterm-256color', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: path.join(D, 'state') };
  let daemon = spawn(bin, ['serve'], { env: DENV, stdio: 'ignore' });
  const { connectSocket, daemonSockets } = await import('../../packages/node-client/index.mjs');
  let sock = null;
  for (let i = 0; i < 200 && !sock; i++) { try { sock = daemonSockets(RUN)[0]?.socket || null; } catch { /* not yet */ } if (!sock) await sleep(50); }
  if (!sock) throw new Error('the daemon did not start');
  let dc = await connectSocket(sock, { name: 'worker-fixture' });
  // The Mac going down and up again, as far as the panes see it: ravenryd ends (SIGTERM, as at a reboot or a logout:
  // its socket closes, then its panes get SIGHUP), then a new one starts on the same folders.
  const daemonDown = async () => { try { dc.close(); } catch { /* gone */ } const gone = new Promise((r) => daemon.once('exit', r)); daemon.kill('SIGTERM'); await Promise.race([gone, sleep(15000)]); };
  // A daemon is up again: the one the hub started itself (as it does when it needs one and none answers), else one
  // started here.
  const daemonUp = async () => {
    for (const x of daemonSockets(RUN)) {
      try { dc = await connectSocket(x.socket, { name: 'worker-fixture' }); sock = x.socket; return sock; } catch { /* a socket left by the one that ended */ }
    }
    daemon = spawn(bin, ['serve'], { env: DENV, stdio: 'ignore' });
    sock = null;
    for (let i = 0; i < 200 && !sock; i++) { try { const ss = daemonSockets(RUN); sock = ss.find((x) => fs.existsSync(x.socket))?.socket || null; } catch { /* not yet */ } if (!sock) await sleep(50); }
    if (!sock) throw new Error('the daemon did not start again');
    dc = await connectSocket(sock, { name: 'worker-fixture' });
    return sock;
  };

  // The stand-in claude, in a sh wrapper (a pane's PATH may have no node).
  const FLOG = path.join(T, 'fake-stream.jsonl');
  const CLAUDE_BIN = path.join(T, 'bin', 'claude');
  fs.mkdirSync(path.dirname(CLAUDE_BIN), { recursive: true });
  // The stand-in's own settings (FAKE_STREAM_SLOW_MS, FAKE_STREAM_FIX) reach it through its wrapper: a pane's environment is its own.
  const own = Object.entries(more).filter(([k]) => /^FAKE_STREAM_[A-Z_]+$/.test(k)).map(([k, v]) => ` ${k}='${String(v).replace(/'/g, '')}'`).join('');
  fs.writeFileSync(CLAUDE_BIN, `#!/bin/sh\nexport FAKE_STREAM_LOG='${FLOG}' FAKE_STREAM_EVENTS='${path.join(MC, 'events')}' FAKE_STREAM_PROJECTS='${CLAUDE}'${own}\nexec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-stream-claude.mjs')}' "$@"\n`, { mode: 0o755 });
  // The stand-in codex (tools/fake-codex-app-server.mjs: its app-server and its TUI), for a Codex worker.
  const CLOG = path.join(T, 'fake-codex.jsonl');
  const CODEX_BIN = path.join(T, 'bin', 'codex');
  const ownCodex = Object.entries(more).filter(([k]) => /^FAKE_CODEX_[A-Z_]+$/.test(k)).map(([k, v]) => ` ${k}='${String(v).replace(/'/g, '')}'`).join('');
  fs.writeFileSync(CODEX_BIN, `#!/bin/sh\nexport FAKE_CODEX_LOG='${CLOG}' FAKE_CODEX_HOME='${path.join(T, 'codex-home')}' FAKE_CODEX_EVENTS='${path.join(MC, 'events')}'${ownCodex}\nexec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-codex-app-server.mjs')}' "$@"\n`, { mode: 0o755 });
  // The stand-in opencode (tools/fake-opencode.mjs: its server and its terminal) and agy (tools/fake-agy.mjs: ACP and
  // its terminal), for an OpenCode and an Antigravity CLI worker (phase 3 step 5).
  const OLOG = path.join(T, 'fake-opencode.jsonl');
  const OPENCODE_BIN = path.join(T, 'bin', 'opencode');
  const ownOc = Object.entries(more).filter(([k]) => /^FAKE_OPENCODE_[A-Z_]+$/.test(k)).map(([k, v]) => ` ${k}='${String(v).replace(/'/g, '')}'`).join('');
  fs.writeFileSync(OPENCODE_BIN, `#!/bin/sh\nexport FAKE_OPENCODE_LOG='${OLOG}' FAKE_OPENCODE_HOME='${path.join(T, 'opencode-home')}'${ownOc}\nexec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-opencode.mjs')}' "$@"\n`, { mode: 0o755 });
  const ALOG = path.join(T, 'fake-agy.jsonl');
  const AGY_BIN = path.join(T, 'bin', 'agy');
  const ownAgy = Object.entries(more).filter(([k]) => /^FAKE_AGY_[A-Z_]+$/.test(k)).map(([k, v]) => ` ${k}='${String(v).replace(/'/g, '')}'`).join('');
  fs.writeFileSync(AGY_BIN, `#!/bin/sh\nexport FAKE_AGY_LOG='${ALOG}' FAKE_AGY_HOME='${path.join(T, 'agy-home')}'${ownAgy}\nexec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-agy.mjs')}' "$@"\n`, { mode: 0o755 });
  const RAVENRY = path.join(T, 'bin', 'ravenry');
  try { fs.symlinkSync(bin, RAVENRY); } catch { /* there */ }

  const port = await freePort();
  const pport = await freePort();
  const env = withStubMachine({
    PATH: process.env.PATH, HOME, LANG: 'en_US.UTF-8', RAVENRY_HOME: MC, PORT: String(port), RAVENRY_TERMINAL: 'ravenry',
    RAVENRY_PHONE_PORT: String(pport), RAVENRY_PHONE_HOSTS: '10.0.2.2', RAVENRY_HUB_BIND: '127.0.0.1', RAVENRY_HUB_NAME: 'MacBook Pro',
    CMUX_BIN: path.join(ROOT, 'tools', 'fake-cmux.mjs'), FAKE_CMUX_STATE: path.join(T, 'fake-cmux.json'),
    MC_PS_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), MC_LSOF_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), STUB_PS_STATE: PS,
    MC_CLAUDE_PROJECTS: CLAUDE, MC_CLAUDE_SETTINGS: SETTINGS, MC_CODEX: '0', MC_NO_AUTOSTART: '1', MC_REPEATS_AUTO: '0', MC_ALERT_PRIME_MS: '0', TEST_RAVENRY: '1', MC_TEST: '1',
    MC_OPEN_COMMAND: JSON.stringify([process.execPath, path.join(ROOT, 'tools', 'stub-open.mjs')]), STUB_OPEN_LOG: path.join(T, 'open.jsonl'),
    MC_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), ITERM_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), STUB_OSASCRIPT_LOG: path.join(T, 'osascript.jsonl'),
    MC_APPS: 'ravenry', CMUX_SURFACE_ID: '', CMUX_WORKSPACE_ID: '',
    RAVENRY_DAEMON_BIN: bin, RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: path.join(D, 'state'),
    RAVENRY_WORKER_CLAUDE: CLAUDE_BIN, RAVENRY_WORKER_CODEX: CODEX_BIN, RAVENRY_WORKER_OPENCODE: OPENCODE_BIN, RAVENRY_WORKER_AGY: AGY_BIN,
    ...(phoneStandin ? { MC_TEST_PHONE_PORT: String(phoneStandin) } : {}),
    ...more,
  });
  fs.writeFileSync(env.FAKE_CMUX_STATE, JSON.stringify({ workspaces: [] }));
  let board = null;
  let boardLog = '';
  let starts = 0;
  const startBoard = () => {
    starts++;
    const b = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    b.stdout.on('data', (d) => { boardLog += d; });
    b.stderr.on('data', (d) => { boardLog += d; });
    return b;
  };
  board = startBoard();
  const base = `http://127.0.0.1:${port}`;
  const ready = await until(async () => { const s = await (await fetch(base + '/api/state')).json(); return (s.works || []).some((w) => w.project === 'chord-lab') ? s : null; }, 30000);
  if (!ready) throw new Error(`the board did not show the piece of work: ${boardLog.slice(-1500)}`);

  const stop = () => {
    try { board.kill('SIGKILL'); } catch { /* gone */ }
    try { daemon.kill('SIGTERM'); } catch { /* gone */ }
    // A daemon the hub started itself (after daemonDown) ends too.
    try { const pid = dc && dc.hello && dc.hello.daemon && dc.hello.daemon.pid; if (pid && pid !== daemon.pid) process.kill(pid, 'SIGTERM'); } catch { /* gone */ }
    try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ }
  };
  process.on('exit', stop);
  return {
    base, port, pport, ptoken, home: HOME, mc: MC, proj: PROJ, run: RUN, bin, claudeBin: CLAUDE_BIN, env, denv: DENV,
    get sock() { return sock; },
    get dc() { return dc; },
    daemonDown, daemonUp,
    get starts() { return starts; },
    log: () => boardLog,
    clearLog: () => { boardLog = ''; },
    // A line being written as it is read is left for the next read.
    clog: () => { let t = ''; try { t = fs.readFileSync(CLOG, 'utf8'); } catch { return []; } return t.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); },
    codexBin: CODEX_BIN,
    olog: () => { let t = ''; try { t = fs.readFileSync(OLOG, 'utf8'); } catch { return []; } return t.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); },
    alog: () => { let t = ''; try { t = fs.readFileSync(ALOG, 'utf8'); } catch { return []; } return t.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); },
    opencodeBin: OPENCODE_BIN, agyBin: AGY_BIN,
    flog: () => { let t = ''; try { t = fs.readFileSync(FLOG, 'utf8'); } catch { return []; } return t.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); },
    panes: async () => (await dc.request('pane.list', { hidden: true })).panes || [],
    screen: (pane) => { try { return execFileSync(bin, ['capture', pane, '--socket', sock], { env: DENV, encoding: 'utf8' }); } catch (e) { return String(e.stdout || ''); } },
    // `ravenry ...` as the person types it in a terminal (the tree's own ravenry, by that name).
    cli: (args) => { try { return { code: 0, out: execFileSync(RAVENRY, args, { env: { ...DENV, RAVENRY_HUB_URL: base }, encoding: 'utf8' }) }; } catch (e) { return { code: e.status, out: String(e.stdout || '') + String(e.stderr || '') }; } },
    restart: async () => { board.kill('SIGTERM'); await new Promise((r) => board.once('exit', r)); boardLog = ''; board = startBoard(); },
    stop,
    state: async () => (await fetch(base + '/api/state')).json(),
    work: async () => ((await (await fetch(base + '/api/state')).json()).works || []).find((w) => w.project === 'chord-lab') || null,
    post: async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; },
    // An answer from the phone's alert: its port, TLS, its device token, as the app posts it.
    answerOnPhone: (body) => new Promise((resolve, reject) => {
      const data = JSON.stringify(body);
      const q = https.request({ host: '127.0.0.1', port: pport, method: 'POST', path: '/api/checkpoints/answer', rejectUnauthorized: false, agent: false,
        headers: { Host: `10.0.2.2:${pport}`, Authorization: `Bearer ${ptoken}`, 'Content-Type': 'application/json', 'X-Ravenry': '1', 'Content-Length': Buffer.byteLength(data) } }, (res) => {
        let b = '';
        res.on('data', (d) => { b += d; });
        res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch { /* not JSON */ } resolve({ status: res.statusCode, body: j, text: b }); });
      });
      q.on('error', reject);
      q.end(data);
    }),
    cards: async () => ((await (await fetch(base + '/api/checkpoints')).json()).checkpoints || []),
  };
}
