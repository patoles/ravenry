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
// The fixture's "other machine" shares this Mac's disk, so the hub runs in a
// sandbox (sandbox-exec) that cannot read devbox's project folder or its
// ~/.claude: the hub sees what it would see on a real other machine, and a
// reader that went to this Mac's disk fails here. devbox's daemon runs
// outside it (started by this test), and the fake ssh's `ravenryd proxy`
// only carries bytes to its socket.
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
//   F4  devbox gone mid-turn: the row stays in Moving and says it is not
//       answering, since when and what it did last; words wait and go once
//       Try again now brings it back; Wait gives one alert; the phone too.
// Then the phone's Desk and chat in headless Chromium (pictures in OUT).
//
//   node tools/remote-parity-test.mjs [OUT]
//
// RAVENRYD_BIN names the ravenryd (default ../daemon/ravenryd).
import { withTestHome, TEST_HOME } from './test-guard.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { freePort, phoneEnv, phoneProxy, lanAddress } from './as-phone.mjs';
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
// drops every link that is open and makes every new one fail, as a machine
// gone to sleep or off the network does (F4); its panes go on there.
const DOWN = path.join(D, 'devbox-down');
fs.writeFileSync(path.join(FAKE, 'ssh'), `#!/bin/sh
[ -e '${DOWN}' ] && { sleep 1; echo "ssh: connect to host devbox port 22: Operation timed out" >&2; exit 255; }
while [ $# -gt 0 ]; do
  case "$1" in
    -o) shift 2 ;;
    -T) shift ;;
    --) shift; break ;;
    -*) shift ;;
    *) host=$1; shift; [ "$1" = "--" ] && shift; break ;;
  esac
done
env -i ${Object.entries(REMOTE_ENV).map(([k, v]) => `${k}='${v}'`).join(' ')} SSH_CONNECTION='127.0.0.1 50022 127.0.0.1 22' SSH_CLIENT='127.0.0.1 50022 22' /bin/sh -c "$*" 0<&0 | cat &
P=$!
while kill -0 $P 2>/dev/null; do [ -e '${DOWN}' ] && { kill -9 $P; exit 255; }; sleep 0.2; done
wait $P
`, { mode: 0o755 });

const SID = 'd0d0d0d0-0000-4000-8000-0000000000aa';
const PROJ = path.join(R.home, 'code', 'far-garden');
fs.mkdirSync(path.join(PROJ, 'design'), { recursive: true });
fs.writeFileSync(path.join(PROJ, 'BRIEF.md'), '# far-garden\n\nGoal: Grow things far away.\n');
// A picture the session made on devbox (a 64 x 40 PNG made here) and a PDF beside it.
function png(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([60 + Math.round(150 * x / w), 30, 14], y * (w * 3 + 1) + 1 + x * 3);
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PNG = png(64, 40);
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
  line({ type: 'user', uuid: 'u2', timestamp: iso(49000), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: `File created successfully at: ${path.join(PROJ, 'design', 'hero-v3.png')}` }] }, toolUseResult: { type: 'create', filePath: path.join(PROJ, 'design', 'hero-v3.png'), content: '(png)' } }),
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
// A phone on this Mac's Wi-Fi, through the board's stand-in (as-phone.mjs).
const STANDIN = await freePort();
const LAN = lanAddress();
const hubEnv = withTestHome({
  ...phoneEnv(STANDIN),
  PATH: process.env.PATH, HOME: TEST_HOME, RAVENRY_HOME: MC, PORT: String(PORT), MC_NO_EVENTS: '0', MC_REPEATS_AUTO: '0', MC_NO_AUTOSTART: '1',
  RAVENRY_TERMINAL: 'ravenry', MC_APPS: 'cmux,ravenry', RAVENRY_RUNTIME_DIR: L.run, RAVENRY_STATE_DIR: L.state,
  RAVENRY_SSH: path.join(FAKE, 'ssh'), RAVENRY_DAEMON_BIN: BIN, RAVENRY_MACHINE_RETRY_MS: '60000',
  // Dialed again only after a minute: Try again now (F4) is what brings devbox back within the check's time.
  // devbox is a server (the Mac's round has testbox as a Mac): its mark, and "No answer" rather than asleep (F4).
  MC_MACHINE_OS: JSON.stringify({ devbox: 'linux' }),
  CMUX_BIN: path.join(T, 'fake-cmux.mjs'), FAKE_CMUX_STATE: FAKECMUX, MC_CLAUDE_PROJECTS: path.join(W, 'claude-projects'), MC_CODEX_HOME: path.join(W, 'codex'),
  MC_PROJECTS_ROOT: path.join(W, 'projects'), MC_GLOBAL_CLAUDE_MD: path.join(W, 'CLAUDE.md'), MC_BACKUP_DIR: path.join(W, 'backups'), MC_SCRATCH_ROOT: path.join(W, 'scratch'),
  MC_OPEN_COMMAND: JSON.stringify([process.execPath, path.join(T, 'stub-open.mjs')]), STUB_OPEN_LOG: path.join(W, 'open.jsonl'), CMUX_SURFACE_ID: '', CMUX_WORKSPACE_ID: '',
  MC_PS_BIN: path.join(T, 'stub-ps.mjs'), MC_LSOF_BIN: path.join(T, 'stub-ps.mjs'), STUB_PS_STATE: PS,
  MC_OSASCRIPT_BIN: path.join(T, 'stub-osascript.mjs'), ITERM_OSASCRIPT_BIN: path.join(T, 'stub-osascript.mjs'), STUB_OSASCRIPT_LOG: path.join(W, 'osascript.jsonl'),
  RAVENRY_HUB_BIND: '127.0.0.1', MC_CLAUDE_BIN: path.join(T, 'stub-claude.mjs'), MC_PRINT_COMMAND: JSON.stringify([process.execPath, path.join(T, 'stub-claude.mjs')]),
  MC_REPEATS_COMMAND: JSON.stringify(['/usr/bin/false']), MC_COPY_COMMAND: JSON.stringify(['/usr/bin/true']), LANG: 'en_US.UTF-8', TEST_RAVENRY: '1', MC_TEST: '1',
});
function cleanup() {
  for (const e of [REMOTE_ENV, { ...REMOTE_ENV, HOME: TEST_HOME, RAVENRY_RUNTIME_DIR: L.run, RAVENRY_STATE_DIR: L.state }]) {
    try { const ds = JSON.parse(execFileSync(BIN, ['daemons', '--json', '--no-start'], { env: e, encoding: 'utf8' }) || '[]'); for (const d of ds) { try { process.kill(d.pid, 'SIGTERM'); } catch {} } } catch {}
  }
  try { fs.rmSync(D, { recursive: true, force: true }); } catch {}
}
// devbox's daemon, outside the hub's sandbox: it reads devbox's files.
const remoteDaemon = spawn(BIN, ['serve'], { env: REMOTE_ENV, stdio: ['ignore', 'ignore', fs.openSync(path.join(D, 'devbox-daemon.log'), 'w')] });
for (let i = 0; !fs.readdirSync(R.run).some((n) => /^ravenryd-.+\.sock$/.test(n)); i++) { if (i > 200) throw new Error('devbox\'s daemon did not start'); await sleep(50); }
// The hub cannot read devbox's project folder or its ~/.claude.
const HIDDEN = [PROJ, path.join(R.home, '.claude')];
const SANDBOX = `(version 1)(allow default)(deny file-read* file-write* ${HIDDEN.map((p) => `(subpath ${JSON.stringify(p)})`).join(' ')})`;
const peek = spawnSync('/usr/bin/sandbox-exec', ['-p', SANDBOX, '/bin/cat', TP], { encoding: 'utf8' });
check('hub_cannot_read_devbox', peek.status !== 0 && !peek.stdout, { status: peek.status, err: (peek.stderr || '').trim() });
let hubLog = '';
const hub = spawn('/usr/bin/sandbox-exec', ['-p', SANDBOX, process.execPath, path.join(HUBDIR, 'server', 'index.mjs')], { cwd: TEST_HOME, env: hubEnv, stdio: ['ignore', 'pipe', 'pipe'] });
hub.stdout.on('data', (d) => { hubLog += d; });
hub.stderr.on('data', (d) => { hubLog += d; });
process.on('exit', () => { try { hub.kill('SIGTERM'); } catch {} try { remoteDaemon.kill('SIGTERM'); } catch {} cleanup(); });
process.on('SIGINT', () => process.exit(130));
const base = `http://127.0.0.1:${PORT}`;
const getJson = async (p) => { const r = await fetch(base + p); return { status: r.status, body: await r.json().catch(() => null) }; };
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const state = async () => (await getJson('/api/state')).body;

// The phone's Desk, the session's chat with its files, and its Trace's files, in headless Chromium at 412 x 915.
async function phone() {
  const pw = createRequire(path.join(HUBDIR, 'package.json'))('playwright');
  await post('/api/phone/access', { on: true });
  await fetch(base + '/api/phone');
  const PKEY = JSON.parse(fs.readFileSync(path.join(MC, 'phone.json'), 'utf8')).key;
  const PH = `http://${LAN}:${PORT}`;
  fs.mkdirSync(path.join(W, 'browser-home'), { recursive: true });
  const browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(W, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
  try {
    const c = await browser.newContext({ proxy: phoneProxy(STANDIN), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    const p = await c.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(`${PH}/?k=${encodeURIComponent(PKEY)}#/desk`);
    await p.waitForSelector('#dk .dk-card, #dk .dk-mv', { timeout: 20000 }).catch(() => null);
    const tag = await until(() => p.evaluate(() => [...document.querySelectorAll('#dk .mtag')].map((x) => x.textContent.trim())), 15000, 300);
    check('phone_row_machine_tag', Array.isArray(tag) && tag.includes('devbox'), tag);
    await p.screenshot({ path: path.join(OUT, 'phone-1-desk.png') });
    await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); b.remove(); }, KEY);
    const made = await until(() => p.evaluate(() => { const el = document.getElementById('dk-ch'); return el && el.querySelectorAll('.ch-made').length >= 2 ? [...el.querySelectorAll('.ch-made')].map((x) => x.className + ' ' + (x.querySelector('.w b') || {}).textContent) : null; }), 20000, 300);
    check('phone_chat_files', !!made && made.some((x) => /pic hero-v3\.png/.test(x)) && made.some((x) => /doc hero-v3-proof\.pdf/.test(x)), made);
    // Drawn once in view (it loads lazily, as every picture of the chat).
    await p.evaluate(() => { const el = document.querySelector('#dk-ch .ch-made.mpic'); if (el) el.scrollIntoView({ block: 'center' }); });
    const pic = await until(() => p.evaluate(() => { const im = document.querySelector('#dk-ch .ch-made.mpic img'); return im && im.complete && im.naturalWidth ? { w: im.naturalWidth, done: im.complete } : null; }), 10000, 200)
      || await p.evaluate(() => { const im = document.querySelector('#dk-ch .ch-made.mpic img'); return im ? { w: im.naturalWidth, done: im.complete } : null; });
    check('phone_chat_picture_drawn', !!pic && pic.done && pic.w === 64, pic);
    const picSub = await p.evaluate(() => (document.querySelector('#dk-ch .ch-made.mpic .w span') || {}).textContent || null);
    check('phone_chat_picture_pixels', /^64 × 40 · \d+ B · on devbox$/.test(picSub || ''), picSub);
    const acts = await p.evaluate(() => [...document.querySelectorAll('#dk-ch .ch-made a.mf-b')].map((a) => [a.textContent.trim(), a.getAttribute('href'), a.getAttribute('download')]));
    check('phone_chat_open_download', acts.some((a) => a[0] === 'Open' && /\/api\/desk\/file\?/.test(a[1]) && a[2] == null) && acts.some((a) => a[0] === 'Download' && /download=1/.test(a[1]) && a[2] === 'hero-v3.png'), acts);
    const dl = acts.find((a) => a[0] === 'Download');
    if (dl) { const r = await p.evaluate(async (u) => { const x = await fetch(u); return [x.status, x.headers.get('content-disposition'), (await x.arrayBuffer()).byteLength]; }, dl[1]); check('phone_download_answered', r[0] === 200 && /attachment/.test(r[1] || '') && r[2] === PNG.length, r); }
    const sent = await p.evaluate(() => [...document.querySelectorAll('#dk-ch .ch-sent')].map((x) => x.textContent.trim()));
    check('phone_sent_to_devbox', sent.includes('Sent to devbox, beside its work'), sent);
    const there = await until(() => p.evaluate(() => (document.querySelector('#dk-ch-foot .ch-there') || {}).textContent || null), 5000, 200);
    check('phone_box_says_where_pictures_go', there === 'Pictures you add go to devbox.', there);
    await p.evaluate(() => { const el = document.querySelector('#dk-ch .ch-made.mpic'); if (el) el.scrollIntoView({ block: 'center' }); });
    await sleep(500);
    await p.screenshot({ path: path.join(OUT, 'phone-2-chat-files.png') });
    // Trace: its files there.
    await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'trace'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); b.remove(); }, KEY);
    const rows = await until(() => p.evaluate(() => { const r = [...document.querySelectorAll('.tr-files .tf-row')]; return r.length ? r.map((x) => [(x.querySelector('.w b') || {}).textContent, (x.querySelector('.st') || {}).textContent]) : null; }), 15000, 300);
    check('phone_trace_files', !!rows && rows.some((r) => r[0] === 'design/hero-v3.png' && r[1] === 'new') && rows.some((r) => r[0] === '.inbox/neck-photo.png' && r[1] === 'yours'), rows);
    await p.evaluate(() => { const el = document.querySelector('.tr-files'); if (el) el.scrollIntoView({ block: 'start' }); });
    await sleep(400);
    await p.screenshot({ path: path.join(OUT, 'phone-3-trace-files.png') });
    check('phone_no_page_error', !errs.length, errs);
  } finally { await browser.close(); }
}

// The phone while devbox is away (F4, the asleep picture A, the phone's): its Moving row says so with when and what
// it did last, Wait pressed there is kept by the hub; its chat ends with the state, then the words that wait.
async function phoneAway() {
  const remoteId = KEY.split('/')[0];
  const pw = createRequire(path.join(HUBDIR, 'package.json'))('playwright');
  const PKEY = JSON.parse(fs.readFileSync(path.join(MC, 'phone.json'), 'utf8')).key;
  const PH = `http://${LAN}:${PORT}`;
  const browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(W, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
  let kept = null;
  try {
    for (const scheme of ['light', 'dark']) {
      const c = await browser.newContext({ proxy: phoneProxy(STANDIN), viewport: { width: scheme === 'dark' ? 412 : 360, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme });
      if (scheme === 'light') await c.addInitScript(() => { try { localStorage.setItem('mc.theme', '"light"'); } catch { /* none */ } });
      const p = await c.newPage();
      const errs = [];
      p.on('pageerror', (e) => errs.push(e.message));
      await p.goto(`${PH}/?k=${encodeURIComponent(PKEY)}#/desk`);
      const row = await until(() => p.evaluate(() => { const el = document.querySelector('#dk .dk-awayw'); return el ? { cls: el.className, line: (el.querySelector('.aw-l') || {}).textContent, seen: (el.querySelector('.aw-s') || {}).textContent, tag: (el.querySelector('.mtag') || {}).className, mark: !!el.querySelector('.mtag svg rect + rect'), dot: getComputedStyle(el.querySelector('.dk-mv .d')).backgroundColor, acts: [...el.querySelectorAll('.aw-b')].map((b) => b.textContent.trim()), right: (el.querySelector('.l1 .r') || {}).textContent } : null; }), 15000, 300);
      if (scheme === 'dark') {
        check('phone_away_row', !!row && /silent/.test(row.cls) && /^No answer from devbox since \d\d:\d\d$/.test(row.line || '') && /^It may still be working\. Last seen: Write design\/hero-v3@2x\.png$/.test(row.seen || '') && /no answer/.test(row.right || ''), row);
        check('phone_away_tag_server_mark', !!row && /silent/.test(row.tag || '') && row.mark, row && [row.tag, row.mark]);
        check('phone_away_actions', !!row && row.acts.join('|') === 'Wait|Try again now', row && row.acts);
        await p.screenshot({ path: path.join(OUT, 'phone-4-away-row.png') });
        // Wait, pressed on the phone: the hub keeps it, the button says so.
        await p.click('#dk .dk-awayw [data-dk="away-wait"]');
        const kept = await until(async () => { const r = rowOf(await state()); return r && r.away && r.away.waiting ? r : null; }, 5000, 200);
        const pressed = await until(() => p.evaluate(() => { const b = document.querySelector('#dk .dk-awayw [data-dk="away-unwait"]'); return b ? b.textContent.trim() : null; }), 5000, 200);
        check('phone_away_wait_kept', !!kept && pressed === 'You hear when it is back', [kept && kept.away, pressed]);
        // The Desk's head: Working counts what works; the projects strip says far-garden does not answer.
        const head = await p.evaluate((pid) => ({ chips: [...document.querySelectorAll('#dk .dk-sum .dk-chip, #dk .dk-sum button')].map((b) => b.textContent.trim()), strip: (() => { const c = document.querySelector(`#dk .dk-pj[data-dk-key="${pid}"]`); return c ? { cls: c.className, dot: c.querySelector('i').className, words: (c.querySelector('em') || {}).textContent || null } : null; })() }), remoteId);
        check('phone_away_working_chip_leaves_it_out', !head.chips.some((x) => /working/.test(x)), head.chips);
        check('phone_away_project_strip', !!head.strip && /silent/.test(head.strip.cls) && head.strip.dot === 'silent' && head.strip.words === 'no answer', head.strip);
        // Its project page: its session says it does not answer, with what it was doing last.
        await p.evaluate((pid) => { const b = document.createElement('button'); b.dataset.dk = 'pp-open'; b.dataset.dkKey = pid; document.getElementById('dk').appendChild(b); b.click(); b.remove(); }, remoteId);
        const pps = await until(() => p.evaluate((k) => { const el = document.querySelector(`[data-pp-session="${k}"]`); return el ? { dot: el.querySelector('.d').className, line: el.querySelector('.ln').textContent.replace(/\s+/g, ' ').trim() } : null; }, KEY), 10000, 300);
        check('phone_away_project_page', !!pps && /silent/.test(pps.dot) && /No answer from devbox\. Last seen: Write design\/hero-v3@2x\.png/.test(pps.line), pps);
        await p.screenshot({ path: path.join(OUT, 'phone-6-away-project.png') });
        await p.goto(`${PH}/?k=${encodeURIComponent(PKEY)}#/desk`);
        await until(() => p.evaluate(() => !!document.querySelector('#dk .dk-awayw')), 10000, 300);
      } else check('phone_away_row_light', !!row && /silent/.test(row.cls) && row.acts.length === 2, row);
      // Its chat: the state at its end, then his words that wait for devbox.
      await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); b.remove(); }, KEY);
      const end = await until(() => p.evaluate(() => { const a = document.querySelector('#dk-ch .ch-away'); const w = [...document.querySelectorAll('#dk-ch .ch-waits')]; if (w.length < 2) return null; const ph = (document.querySelector('#dk-ch-foot textarea') || {}).placeholder; return a && w.length ? { card: a.className, words: a.querySelector('p').textContent, acts: [...a.querySelectorAll('.aw-b')].map((b) => b.textContent.trim()), waits: w.map((x) => [x.querySelector('.ch-wait-l').textContent, x.querySelector('.bb').textContent]), last: (document.querySelector('#dk-ch > :last-child') || {}).className, box: ph, under: (document.querySelector('#dk-ch-foot .ch-there') || {}).textContent, think: !!document.querySelector('#dk-ch .ch-think, #dk-ch [data-ch-since]') } : null; }), 15000, 300);
      if (scheme === 'dark') {
        check('phone_away_chat_end', !!end && /silent/.test(end.card) && /^No answer from devbox since \d\d:\d\d\. It may still be working\. Last seen: Write design\/hero-v3@2x\.png\./.test(end.words) && !end.think, end);
        check('phone_away_chat_words_wait', !!end && end.waits.length === 2 && end.waits[0][0] === 'Waits for devbox, goes when it is back' && end.waits[0][1] === 'Also one with the button on the left' && /^screen-recording\.mov20 MBLike this one$/.test(end.waits[1][1]) && /ch-waits/.test(end.last || ''), end && [end.waits, end.last]);
        check('phone_away_box_says_so', !!end && end.box === 'Goes when devbox is back' && end.under === 'Pictures you add wait here and go to devbox with your words.', end && [end.box, end.under]);
        // The picture held with its words, drawn from the hub's copy.
        await p.evaluate(() => { const el = [...document.querySelectorAll('#dk-ch .ch-waits')].pop(); if (el) el.scrollIntoView({ block: 'center' }); });
        const heldPic = await until(() => p.evaluate(() => { const im = document.querySelector('#dk-ch .ch-waits img.ch-pic'); return im && im.complete && im.naturalWidth ? im.naturalWidth : null; }), 10000, 300);
        check('phone_away_held_picture_drawn', heldPic === 48, heldPic);
      } else check('phone_away_chat_light', !!end && end.waits.length === 2, end && end.waits);
      await p.evaluate(() => { const el = document.querySelector('#dk-ch .ch-away'); if (el) el.scrollIntoView({ block: 'center' }); });
      await sleep(400);
      await p.screenshot({ path: path.join(OUT, `phone-5-away-chat-${scheme}.png`) });
      check(`phone_away_no_page_error_${scheme}`, !errs.length, errs);
      if (scheme === 'dark') { await p.goto(`${PH}/?k=${encodeURIComponent(PKEY)}#/desk`); kept = { browser, p, errs, PH, PKEY }; } else await c.close();
    }
  } finally { if (!kept) await browser.close(); }
  return kept;
}

// The phone once devbox is back (its Desk page open while it came back): Updates says so with Show; its Trace's
// files have cd there in a new tab, which opens a shell on devbox in that folder, its Live screen in front.
async function phoneBack({ browser, p, errs }, rc) {
  try {
    await p.tap('#dk [data-nt-updates]').catch(() => null);
    const ups = await until(() => p.evaluate(() => { const pg = document.querySelector('#dk .nt-page'); return pg ? [...pg.querySelectorAll('.nt-row')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()) : null; }), 8000, 300);
    check('phone_back_in_updates', !!ups && ups.some((x) => /devbox is back: far-garden goes on there/.test(x) && /Show/.test(x)), ups);
    await p.screenshot({ path: path.join(OUT, 'phone-7-back-updates.png') });
    await p.tap('#dk [data-nt-back]').catch(() => null);
    await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'trace'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); b.remove(); }, KEY);
    const cd = await until(() => p.evaluate(() => { const b = document.querySelector('.tr-files .tf-cd'); return b ? { words: b.textContent.trim(), dir: b.dataset.dkKey } : null; }), 15000, 300);
    check('phone_trace_cd_there', !!cd && cd.words === 'cd there in a new tab' && /\/design$/.test(cd.dir), cd);
    await p.evaluate(() => { const el = document.querySelector('.tr-files .tf-ft'); if (el) el.scrollIntoView({ block: 'center' }); });
    await sleep(300);
    await p.screenshot({ path: path.join(OUT, 'phone-8-trace-cd.png') });
    const before = new Set(((await rc.request('pane.list', {})).panes || []).map((x) => x.id));
    await p.tap('.tr-files .tf-cd');
    const live = await until(() => p.evaluate(() => (/#\/desk\/live\//.test(location.hash) ? location.hash : null)), 10000, 300);
    const shell = await until(async () => ((await rc.request('pane.list', {})).panes || []).find((x) => !before.has(x.id)) || null, 10000, 300);
    check('phone_trace_cd_opens_shell_there', !!live && !!shell && fs.realpathSync(shell.cwd) === fs.realpathSync(path.join(PROJ, 'design')) && live.includes(shell.id), { live, shell: shell && { id: shell.id, cwd: shell.cwd } });
    // A command typed in its box runs there, in that folder.
    const box = await until(() => p.evaluate(() => !!document.querySelector('#dk-ls-foot .ls-cmd textarea')), 8000, 300);
    if (box) { await p.fill('#dk-ls-foot .ls-cmd textarea', 'echo cd-there-ok > from-the-phone.txt'); await p.tap('#dk-ls-foot .ls-cmd button[type="submit"]'); }
    const ran = await until(() => { try { return fs.readFileSync(path.join(PROJ, 'design', 'from-the-phone.txt'), 'utf8').trim() === 'cd-there-ok'; } catch { return null; } }, 10000, 300);
    check('phone_shell_box_types_there', !!box && !!ran, { box, ran });
    await sleep(1500);
    await p.screenshot({ path: path.join(OUT, 'phone-9-cd-live.png') });
    if (shell) rc.request('pane.close', { pane: shell.id }).catch(() => {});
    check('phone_back_no_page_error', !errs.length, errs);
  } finally { await browser.close(); }
}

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
  // Listed and at rest.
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

  // ---------------------------------------------------------------- F1
  // Its transcript is on devbox only: everything it gives comes through devbox's daemon.
  const r1 = await until(async () => { const r = rowOf(await state()); return r && r.model && r.context && r.reply ? r : null; }, 15000) || rowOf(await state()) || {};
  check('f1_row_question', r1.group === 'calls' && /tomatoes/.test(r1.question || ''), { question: r1.question, group: r1.group });
  check('f1_row_model_context', !!(r1.model && r1.model.name) && !!(r1.context && r1.context.pct > 0), { model: r1.model, context: r1.context });
  check('f1_mirror_not_this_disk', !!r1.key && fs.existsSync(path.join(MC, 'mirror', 'devbox')) , { mirror: fs.existsSync(path.join(MC, 'mirror', 'devbox')) });
  const chat1 = await getJson(`/api/desk/chat?key=${encodeURIComponent(KEY)}`);
  const items1 = (chat1.body && chat1.body.items) || [];
  check('f1_chat_reads', chat1.status === 200 && items1.some((x) => x.kind === 'you' && /Draw the hero/.test(x.text || '')) && items1.some((x) => x.kind === 'reply' && /print proof/.test(x.text || '')), [chat1.status, chat1.body && (chat1.body.error || items1.map((x) => x.kind))]);
  const tr1 = await getJson(`/api/desk/trace?key=${encodeURIComponent(KEY)}`);
  check('f1_trace_calls', tr1.status === 200 && tr1.body.local === true && tr1.body.machine === 'devbox' && (tr1.body.calls || []).length >= 1, [tr1.status, tr1.body && { local: tr1.body.local, machine: tr1.body.machine, calls: (tr1.body.calls || []).length, err: tr1.body.error }]);
  // A `!` command and its output, written there later: the chat has it within a few seconds.
  fs.appendFileSync(TP, [
    line({ type: 'user', uuid: 'u3', timestamp: new Date().toISOString(), message: { role: 'user', content: '<bash-input>ls beds</bash-input>' } }),
    line({ type: 'user', uuid: 'u4', timestamp: new Date().toISOString(), message: { role: 'user', content: '<bash-stdout>bed1 bed2 bed3</bash-stdout><bash-stderr></bash-stderr>' } }),
  ].join('\n') + '\n');
  const t0 = Date.now();
  const bang = await until(async () => { const c = await getJson(`/api/desk/chat?key=${encodeURIComponent(KEY)}`); return ((c.body && c.body.items) || []).find((x) => x.shell && /ls beds/.test(x.text || '')) || null; }, 15000, 250);
  check('f1_bang_output', !!bang && bang.run && /bed1 bed2 bed3/.test(bang.run.out || ''), { ms: Date.now() - t0, bang });
  check('f1_written_there_reaches_chat_fast', !!bang && Date.now() - t0 < 8000, { ms: Date.now() - t0 });

  // ---------------------------------------------------------------- F2
  // A picture pasted in its chat: to devbox's .inbox through its daemon (the hub cannot write there).
  const remoteId = KEY.split('/')[0];
  const ib = await fetch(base + `/api/inbox/${encodeURIComponent(remoteId)}`, { method: 'POST', headers: { 'x-filename': 'neck-photo.png', 'X-Ravenry': '1' }, body: PNG });
  const ibBody = await ib.json().catch(() => null);
  const SENT = path.join(PROJ, '.inbox', 'neck-photo.png');
  check('f2_inbox_to_devbox', ib.status === 200 && ibBody.path === SENT && ibBody.machine === 'devbox' && fs.existsSync(SENT) && fs.readFileSync(SENT).equals(PNG), [ib.status, ibBody]);
  check('f2_inbox_kept_out_of_git_there', /\*/.test((() => { try { return fs.readFileSync(path.join(PROJ, '.inbox', '.gitignore'), 'utf8'); } catch { return ''; } })()));
  const again = await fetch(base + `/api/inbox/${encodeURIComponent(remoteId)}`, { method: 'POST', headers: { 'x-filename': 'neck-photo.png', 'X-Ravenry': '1' }, body: PNG });
  const againBody = await again.json().catch(() => null);
  check('f2_inbox_same_name_kept_both', again.status === 200 && againBody.path === path.join(PROJ, '.inbox', 'neck-photo-2.png'), [again.status, againBody]);
  // A video of 40 MB, more than one file.put takes (the daemon reads a message of 16 MiB at most): to devbox's .inbox in
  // parts as it comes (file.part), whole, with no hidden part left there.
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const VID = crypto.randomBytes(40 << 20);
  const vb = await fetch(base + `/api/inbox/${encodeURIComponent(remoteId)}`, { method: 'POST', headers: { 'x-filename': 'walkthrough.mp4', 'X-Ravenry': '1' }, body: VID });
  const vbBody = await vb.json().catch(() => null);
  const VID_AT = path.join(PROJ, '.inbox', 'walkthrough.mp4');
  check('f2_large_file_to_devbox_in_parts', vb.status === 200 && vbBody.path === VID_AT && vbBody.size === VID.length && fs.existsSync(VID_AT) && sha(fs.readFileSync(VID_AT)) === sha(VID), [vb.status, vbBody, fs.existsSync(VID_AT) && fs.statSync(VID_AT).size]);
  check('f2_large_file_no_part_left_there', !fs.readdirSync(path.join(PROJ, '.inbox')).some((n) => n.endsWith('.part')), fs.readdirSync(path.join(PROJ, '.inbox')));
  const said = 'Ember, but the neck less tilted, like my photo';
  const rp = await post('/api/desk/reply', { projectId: remoteId, surfaceId: SURFACE, text: said, paths: [SENT] });
  check('f2_reply_with_file_accepted', rp.status === 200, [rp.status, rp.body]);
  const typed = await until(() => { const l = fs.existsSync(LOGF) ? fs.readFileSync(LOGF, 'utf8') : ''; return l.split('\n').find((x) => x.includes('less tilted')) || null; }, 10000);
  check('f2_session_gets_its_path_there', !!typed && typed.includes(SENT), typed);
  // Claude Code writes the message it got; the chat shows his picture from the hub's copy.
  fs.appendFileSync(TP, line({ type: 'user', uuid: 'u5', timestamp: new Date().toISOString(), message: { role: 'user', content: `${said} ${SENT}` } }) + '\n');
  const you = await until(async () => { const c = await getJson(`/api/desk/chat?key=${encodeURIComponent(KEY)}`); return ((c.body && c.body.items) || []).find((x) => x.kind === 'you' && /less tilted/.test(x.text || '')) || null; }, 10000, 250);
  const yf = you && you.files && you.files[0];
  check('f2_sent_picture_in_chat', !!yf && yf.name === 'neck-photo.png' && yf.size === PNG.length && !!yf.ref, you && { text: you.text, files: you.files });
  if (yf && yf.ref) {
    const img = await fetch(base + `/api/desk/chat/image?key=${encodeURIComponent(KEY)}&ref=${encodeURIComponent(yf.ref)}`);
    const bytes = Buffer.from(await img.arrayBuffer());
    check('f2_sent_picture_bytes', img.status === 200 && bytes.equals(PNG), [img.status, bytes.length]);
  }
  // The files its reply made there, listed under the reply with what they are.
  const chat2 = await getJson(`/api/desk/chat?key=${encodeURIComponent(KEY)}`);
  const reply = ((chat2.body && chat2.body.items) || []).find((x) => x.kind === 'reply' && /print proof/.test(x.text || ''));
  const rf = (reply && reply.files) || [];
  const hero = rf.find((x) => x.name === 'hero-v3.png');
  const proof = rf.find((x) => x.name === 'hero-v3-proof.pdf');
  check('f2_reply_files_listed', rf.length === 2 && !!hero && hero.picture === true && hero.size === PNG.length && hero.machine === 'devbox' && !!proof && proof.picture === false && proof.type === 'application/pdf', rf);
  check('f2_picture_pixels', !!hero && hero.width === 64 && hero.height === 40, hero && [hero.width, hero.height]);
  if (hero) {
    const g = await fetch(base + hero.url);
    const bytes = Buffer.from(await g.arrayBuffer());
    check('f2_made_file_fetched_through_daemon', g.status === 200 && bytes.equals(PNG) && g.headers.get('content-type') === 'image/png', [g.status, g.headers.get('content-type'), bytes.length]);
    const dl = await fetch(base + hero.url + '&download=1');
    await dl.arrayBuffer();
    check('f2_download_is_attachment', dl.status === 200 && /^attachment; filename="hero-v3.png"/.test(dl.headers.get('content-disposition') || ''), dl.headers.get('content-disposition'));
  }
  const outside = await fetch(base + `/api/desk/file?key=${encodeURIComponent(KEY)}&path=${encodeURIComponent(path.join(R.home, '.ssh', 'id_ed25519'))}`);
  check('f2_file_outside_its_folder_refused', outside.status === 403, outside.status);
  const tr2 = await getJson(`/api/desk/trace?key=${encodeURIComponent(KEY)}`);
  const tf = (tr2.body && tr2.body.files) || [];
  check('f2_trace_files', tf.some((x) => x.name === 'hero-v3.png' && x.state === 'new') && tf.some((x) => x.name === 'neck-photo.png' && x.state === 'yours'), tf.map((x) => [x.name, x.state, x.size]));

  // ---------------------------------------------------------------- F3
  // A card opened on devbox, as `ravenry ask` there opens one, answered from the hub: its chat has it.
  let cpId = null;
  try { const cp = await rc.request('checkpoint.new', { pane: pane.id, kind: 'ask', title: 'Tomatoes or peppers?', options: ['Tomatoes', 'Peppers'], recommended: 0, because: 'They like the sun there' }); cpId = cp && (cp.id || (cp.checkpoint && cp.checkpoint.id));
    // Waited on, as `ravenry ask` there waits.
    rc.request('checkpoint.wait', { checkpoint: cpId, timeout_ms: 60000 }, { timeoutMs: 65000 }).catch(() => {}); } catch (e) { check('f3_card_opened', false, e.message); }
  const card = await until(async () => { const s2 = await state(); return (s2.checkpoints || []).find((x) => x.machine === 'devbox' && x.state === 'open') || null; }, 10000);
  check('f3_card_on_desk', !!card && card.recommended === 0 && /sun/.test(card.because || ''), card && { machine: card.machine, recommended: card.recommended, because: card.because });
  if (card) {
    const ans = await post('/api/checkpoints/answer', { id: card.id, choice: 1 });
    check('f3_answered', ans.status === 200, [ans.status, ans.body && ans.body.error]);
    const inChat = await until(async () => { const c = await getJson(`/api/desk/chat?key=${encodeURIComponent(KEY)}`); return ((c.body && c.body.items) || []).find((x) => x.kind === 'card' && x.checkpoint === card.id) || null; }, 10000, 300);
    check('f3_answered_card_in_chat', !!inChat, inChat && { kind: inChat.kind, chosen: inChat.chosen, from: inChat.from });
  }

  // ---------------------------------------------------------------- the phone
  if (!LAN) check('phone_needs_a_wifi_address', false, 'no private Wi-Fi address on this Mac (only named in the Host header)');
  else await phone();

  // ---------------------------------------------------------------- F4
  // It works again (a prompt, then a Write it runs), then devbox drops off the network mid-turn: the row stays in
  // Moving and says so with when, what it was doing last, Wait and Try again now; words sent meanwhile wait; back,
  // they go in order and the wait is over.
  const hook = (x) => execFileSync(BIN, ['hook', '--assistant', 'claude'], { env: REMOTE_ENV, input: JSON.stringify({ session_id: SID, cwd: PROJ, transcript_path: TP, ...x }) });
  hook({ hook_event_name: 'UserPromptSubmit', prompt: 'Render it at 2x too' });
  fs.appendFileSync(TP, [
    line({ type: 'user', uuid: 'u6', timestamp: new Date().toISOString(), message: { role: 'user', content: 'Render it at 2x too' } }),
    line({ type: 'assistant', uuid: 'a6', timestamp: new Date().toISOString(), message: { role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 't6', name: 'Write', input: { file_path: path.join(PROJ, 'design', 'hero-v3@2x.png'), content: '(png)' } }], usage: { input_tokens: 121000, output_tokens: 10 } } }),
  ].join('\n') + '\n');
  hook({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: path.join(PROJ, 'design', 'hero-v3@2x.png') } });
  const moving = await until(async () => { const r = rowOf(await state()); return r && r.group === 'moving' && /hero-v3@2x/.test(r.now || '') ? r : null; }, 20000, 300);
  check('f4_working_first', !!moving && !moving.away && moving.machineKind === 'server', (() => { const r = moving; return r && { group: r.group, now: r.now, away: r.away, kind: r.machineKind }; })());
  const lostAt = Date.now();
  fs.writeFileSync(DOWN, '');
  const gone = await until(async () => { const r = rowOf(await state()); return r && r.away ? r : null; }, 20000, 250);
  check('f4_row_says_away', !!gone && gone.away.how === 'silent' && gone.away.machine === 'devbox' && Math.abs(Date.parse(gone.away.since) - lostAt) < 10000, gone && gone.away);
  const lostState = ((await state()).machines || []).find((m) => m.name === 'devbox');
  check('f4_link_lost', !!lostState && lostState.state !== 'connected' && lostState.kind === 'server', lostState && [lostState.state, lostState.error, lostState.kind]);
  check('f4_row_stays_in_its_group', !!gone && gone.group === 'moving', gone && gone.group);
  check('f4_last_seen_is_its_now_line', !!gone && /hero-v3@2x/.test(gone.away.lastNow || ''), gone && gone.away.lastNow);
  check('f4_machine_kind_on_row', !!gone && gone.machineKind === 'server', gone && gone.machineKind);
  const SAY = 'Also one with the button on the left';
  const q = await post('/api/desk/reply', { projectId: remoteId, surfaceId: SURFACE, text: SAY });
  check('f4_words_wait_for_it', q.status === 200 && q.body.queued === true && q.body.machine === 'devbox', [q.status, q.body]);
  const pick = await post('/api/desk/reply', { projectId: remoteId, surfaceId: SURFACE, choice: 1 });
  check('f4_a_pick_waits_for_no_one', pick.status === 409 && /not answering/.test(pick.body.error || ''), [pick.status, pick.body]);
  const ch4 = await getJson(`/api/desk/chat?key=${encodeURIComponent(KEY)}`);
  check('f4_chat_ends_with_the_state', ch4.status === 200 && ch4.body.away && ch4.body.away.how === 'silent' && ch4.body.machineKind === 'server' && (ch4.body.waiting || []).map((x) => x.text).join('|') === SAY, [ch4.status, ch4.body && { away: ch4.body.away, waiting: ch4.body.waiting, kind: ch4.body.machineKind }]);
  // Every place that says a session's state says it the same way: the project (its line), the Desk's project status
  // and counts (Working leaves it out), the board's sidebar row, the project page.
  const st4 = await state();
  const pj4 = (st4.projects || []).find((x) => x.id === remoteId) || {};
  check('f4_project_says_away', !!pj4.away && pj4.away.how === 'silent' && pj4.state === 'work' && /^No answer from devbox since \d\d:\d\d$/.test(pj4.line || ''), { away: pj4.away, state: pj4.state, line: pj4.line });
  const ds4 = ((st4.desk || {}).projects || []).find((x) => x.id === remoteId) || {};
  check('f4_desk_status_away', ds4.kind === 'work' && !!ds4.away && ds4.counts && ds4.counts.away === 1 && ds4.counts.work === 0, { kind: ds4.kind, away: ds4.away, counts: ds4.counts });
  check('f4_working_count_leaves_it_out', st4.desk.counts.away === 1 && st4.desk.counts.work === 0, st4.desk.counts);
  const sbRow = ((st4.sidebar || {}).sections || []).flatMap((x) => x.projects.flatMap((y) => y.rows)).find((r) => r.key === KEY);
  check('f4_sidebar_row_away', !!sbRow && !!sbRow.away && sbRow.away.how === 'silent', sbRow && { group: sbRow.group, away: sbRow.away });
  const pp4 = await getJson(`/api/project/page?id=${encodeURIComponent(remoteId)}`);
  const ppRow = (((pp4.body || {}).page || {}).sessions || []).find((x) => x.key === KEY);
  check('f4_project_page_away', !!ppRow && ppRow.state === 'away' && ppRow.away.how === 'silent' && /hero-v3@2x/.test(ppRow.text || '') && ppRow.desk.away && !ppRow.desk.canStop, ppRow ? { state: ppRow.state, away: ppRow.away, text: ppRow.text } : [pp4.status, pp4.body && (pp4.body.error || (pp4.body.sessions || []).map((x) => x.key))]);
  // A picture added while it is away: held here, shown with the words that wait, sent there once it is back.
  const HELD = png(48, 30);
  const hb = await fetch(base + `/api/inbox/${encodeURIComponent(remoteId)}`, { method: 'POST', headers: { 'x-filename': 'button-left.png', 'X-Ravenry': '1' }, body: HELD });
  const hbBody = await hb.json().catch(() => null);
  const HELD_AT = path.join(PROJ, '.inbox', 'button-left.png');
  check('f4_picture_held_here', hb.status === 200 && hbBody.held === true && hbBody.path === HELD_AT && !fs.existsSync(HELD_AT), [hb.status, hbBody, fs.existsSync(HELD_AT)]);
  // A recording of 20 MB too: held here whole, sent there in parts once it is back.
  const REC = crypto.randomBytes(20 << 20);
  const rb = await fetch(base + `/api/inbox/${encodeURIComponent(remoteId)}`, { method: 'POST', headers: { 'x-filename': 'screen-recording.mov', 'X-Ravenry': '1' }, body: REC });
  const rbBody = await rb.json().catch(() => null);
  const REC_AT = path.join(PROJ, '.inbox', 'screen-recording.mov');
  check('f4_large_file_held_here', rb.status === 200 && rbBody.held === true && rbBody.path === REC_AT && !fs.existsSync(REC_AT), [rb.status, rbBody]);
  const SAY2 = 'Like this one';
  const q2 = await post('/api/desk/reply', { projectId: remoteId, surfaceId: SURFACE, text: SAY2, paths: [HELD_AT, REC_AT] });
  const ch4b = await getJson(`/api/desk/chat?key=${encodeURIComponent(KEY)}`);
  const w2 = ((ch4b.body || {}).waiting || []).find((x) => x.text === SAY2);
  check('f4_picture_waits_with_its_words', q2.status === 200 && q2.body.queued === true && !!w2 && w2.files.length === 2 && w2.files[0].picture && w2.files[0].name === 'button-left.png', [q2.status, q2.body, w2]);
  if (w2 && w2.files[0]) {
    const g2 = await fetch(base + w2.files[0].url);
    const b2 = Buffer.from(await g2.arrayBuffer());
    check('f4_held_picture_served_from_here', g2.status === 200 && b2.equals(HELD), [g2.status, b2.length]);
  }
  // The phone's Desk, project page and chat while devbox is away (the asleep picture A, the phone's); it presses Wait
  // there; its page stays open to hear devbox come back (Updates).
  const ph = LAN ? await phoneAway() : null;
  const w1 = await post('/api/desk/away', { key: KEY, act: 'wait' });
  const rw = await until(async () => { const r = rowOf(await state()); return r && r.away && r.away.waiting ? r : null; }, 5000, 200);
  check('f4_wait_kept', w1.status === 200 && w1.body.waiting === true && !!rw && rw.away.queued === 2, [w1.status, w1.body, rw && rw.away]);
  const nosay = await until(() => (fs.readFileSync(LOGF, 'utf8').includes(SAY) ? 'typed' : null), 2500, 250);
  check('f4_nothing_typed_while_away', !nosay);
  // Try again now while it is still gone: still away, nothing lost.
  const t1 = await post('/api/desk/away', { key: KEY, act: 'retry' });
  await sleep(2500);
  const still = rowOf(await state());
  check('f4_try_again_while_gone', t1.status === 200 && !!still && !!still.away && still.away.waiting && still.away.queued === 2, [t1.status, still && still.away]);
  // Back: Try again now dials it at once (the retry is a minute away otherwise).
  fs.rmSync(DOWN, { force: true });
  const t2 = await post('/api/desk/away', { key: KEY, act: 'retry' });
  const back = await until(async () => { const r = rowOf(await state()); return r && !r.away ? r : null; }, 20000, 250);
  check('f4_try_again_brings_it_back', t2.status === 200 && !!back, back && { group: back.group, away: back.away });
  const went = await until(() => (fs.readFileSync(LOGF, 'utf8').split('\n').find((x) => x.includes(SAY)) || null), 15000, 250);
  check('f4_words_go_when_back', !!went && JSON.parse(went).submitted === SAY, went);
  const went2 = await until(() => (fs.readFileSync(LOGF, 'utf8').split('\n').find((x) => x.includes(SAY2)) || null), 15000, 250);
  check('f4_held_picture_went_there', !!went2 && JSON.parse(went2).submitted.includes(HELD_AT) && fs.existsSync(HELD_AT) && fs.readFileSync(HELD_AT).equals(HELD), [went2, fs.existsSync(HELD_AT)]);
  check('f4_held_large_file_went_there_whole', !!went2 && JSON.parse(went2).submitted.includes(REC_AT) && fs.existsSync(REC_AT) && sha(fs.readFileSync(REC_AT)) === sha(REC), [went2, fs.existsSync(REC_AT) && fs.statSync(REC_AT).size]);
  check('f4_words_in_order', !!went && !!went2 && fs.readFileSync(LOGF, 'utf8').indexOf(SAY) < fs.readFileSync(LOGF, 'utf8').indexOf(SAY2));
  const st5 = await state();
  check('f4_back_everywhere', !((st5.projects || []).find((x) => x.id === remoteId) || {}).away && !st5.desk.counts.away && (st5.desk.backs || []).some((b) => b.key === KEY && b.machine === 'devbox'), { counts: st5.desk.counts, backs: st5.desk.backs });
  if (ph) await phoneBack(ph, rc);
  const ch5 = await until(async () => { const c = await getJson(`/api/desk/chat?key=${encodeURIComponent(KEY)}`); return c.body && !c.body.away && !(c.body.waiting || []).length ? c.body : null; }, 10000, 300);
  check('f4_chat_waits_no_more', !!ch5, ch5 && { away: ch5.away, waiting: ch5.waiting });
  check('f4_back_alert_once', /desk: devbox is back for .*, the person waited for it/.test(hubLog) && hubLog.split('the person waited for it').length === 2 && (hubLog.match(/desktop: devbox is back/g) || []).length === 1, hubLog.split('\n').filter((l) => /waited|is back|waits for/.test(l)));
  const kept = (() => { try { return JSON.parse(fs.readFileSync(path.join(MC, 'away-work.json'), 'utf8')); } catch { return null; } })();
  check('f4_nothing_left_waiting', !!kept && !Object.keys(kept.waits || {}).length && !Object.keys(kept.words || {}).length, kept);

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
