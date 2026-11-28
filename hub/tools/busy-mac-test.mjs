#!/usr/bin/env node
// The hub answers the person at once on a busy Mac, while its tick runs
// (2026-11-28: on a Mac at a load of 80 to 120, 0.1.87's hub had its main
// thread held for a third of its life, the Desk's chat took 5 to 9 s to
// answer even a refusal, and 0.1.88's first state came 36.7 s after start).
//
// A made-up board of the size the person runs: 23 projects (git
// repositories with plan files), 20 sessions with 20 MB transcripts in
// iTerm2 (the stand-in), and a session in a Ravenry pane whose 60 MB
// transcript holds a long chat with pasted pictures; a ravenryd beside it
// with 4 panes that print without a pause (so the board ticks all the
// time) and a report ring full of the chat session's reports. The Mac is
// made busy on purpose: BUSY_MAC_SPINNERS processes (the cores, by
// default) that spin at the person's own priority for the whole run, and
// are stopped at its end. Then, for BUSY_MAC_SECS (30) after the first
// state, a request every 150 ms on each of the person's routes:
//   - the Mac: GET /api/state, the Desk's chat (its newest page, an older
//     page, and a pasted picture: GET /api/desk/chat, /api/desk/chat/image,
//     the person's only, judged by `ravenryd peer`);
//   - a phone (the test's stand-in for the Wi-Fi, with a signed-in
//     cookie): its board page, GET /api/state, /api/project/last and
//     /api/live, what the app loads when the person opens it from a
//     notification.
// It fails if:
//   - the first state is not built within 10 s of the listen line;
//   - any route's 95th percentile is over 500 ms, or any answer over 2 s;
//   - the hub's main thread is held over 200 ms by the wall clock (its own
//     stall lines, RAVENRY_STALL_MS=200) for more than 5% of the run;
//   - the chat session's open card is missing from its Desk row, or the
//     card from every project, in any state the hub serves while its
//     daemon is stopped for 5 s and just after (a daemon slow to list its
//     panes dropped them for a tick: the Desk's rows and an open pick card
//     vanished, 2026-11-28).
//
// --clamp runs the hub as macOS runs a launchd job whose ProcessType is
// Standard (taskpolicy -c utility: the utility QoS ceiling, priority 20,
// under every app and session at 31), to show what the person met before
// the service became Interactive; its numbers are reported, not gated.
//
// Usage: node hub/tools/busy-mac-test.mjs [--clamp] [--ravenryd BIN]
//   BUSY_MAC_SPINNERS=N (0 for a quiet Mac), BUSY_MAC_SECS=S
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import { guardSpawns } from '../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lanAddress, phoneEnv, phoneRequest, freePort } from './as-phone.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const HUB = path.join(HERE, '..');
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const CLAMP = args.includes('--clamp');
const SPINNERS = process.env.BUSY_MAC_SPINNERS != null ? Number(process.env.BUSY_MAC_SPINNERS) : os.cpus().length;
const SECS = Number(process.env.BUSY_MAC_SECS) || 30;
const BIN = path.resolve(opt('--ravenryd') || process.env.RAVENRYD_BIN || path.join(HERE, '..', '..', 'daemon', 'ravenryd'));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rvbusy-'));
const home = path.join(root, 'h');
const MC = path.join(home, '.ravenry');
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) fails++; };
const git = (dir, ...a) => execFileSync('/usr/bin/git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { stdio: 'ignore' });
const spinners = [];
let dcOpen = null; // the test's daemon connection, open while its card waits
const stopSpinners = () => { for (const s of spinners.splice(0)) { try { s.kill('SIGKILL'); } catch { /* gone */ } } };
process.on('exit', stopSpinners);

try {
  const t0 = Date.now();
  fs.mkdirSync(path.join(MC, 'events'), { recursive: true });
  // The projects, made once per machine and kept (as startup-load-test's:
  // made at each run, macOS's file-event service would take the cores).
  const CACHE = path.join(os.tmpdir(), 'rvbusy-projects-v1');
  const whole = fs.existsSync(path.join(CACHE, 'done'));
  if (!whole) fs.rmSync(CACHE, { recursive: true, force: true });
  const projects = [];
  for (let i = 0; i < 23; i++) {
    const name = `project-${i}`;
    const dir = path.join(CACHE, name);
    projects.push({ id: name, name, folder: dir, brief: 'BRIEF.md' });
    if (whole) continue;
    for (let f = 0; f < 600; f++) { const d = path.join(dir, 'src', `d${f % 30}`); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, `f${f}.ts`), `export const x${f} = ${f};\n`); }
    fs.mkdirSync(path.join(dir, 'docs', 'plans'), { recursive: true });
    for (let k = 0; k < 40; k++) fs.writeFileSync(path.join(dir, 'docs', k < 20 ? '' : 'plans', `PLAN-${k}.md`), `# Plan ${k}\n\n${Array.from({ length: 12 }, (_, j) => `- [${j % 3 ? ' ' : 'x'}] step ${j}`).join('\n')}\n`);
    fs.writeFileSync(path.join(dir, 'BRIEF.md'), `# ${name}\n\nGoal: A thing that works.\n\n## Next step\n- Make it faster.\n`);
    git(dir, 'init', '-q', '-b', 'main'); git(dir, 'add', '.'); git(dir, 'commit', '-q', '-m', 'start');
  }
  if (!whole) fs.writeFileSync(path.join(CACHE, 'done'), '');
  fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: {}, projects }, null, 2));

  // 20 sessions of 20 MB in iTerm2 (the stand-in), live.
  const procs = [];
  const at = (m) => new Date(Date.now() - m * 60000).toISOString();
  const tline = (cwd, sid, k) => JSON.stringify({ type: 'assistant', cwd, sessionId: sid, timestamp: new Date(Date.now() - 3600e3 + k).toISOString(), message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Read', input: { file_path: path.join(cwd, 'src', `d${k % 30}`, `f${k % 600}.ts`) } }, { type: 'text', text: 'x'.repeat(400) }] } });
  const tdirOf = (cwd) => path.join(home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9-]/g, '-'));
  for (let i = 0; i < 20; i++) {
    const sid = `b05e1000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    const cwd = projects[i].folder;
    fs.mkdirSync(tdirOf(cwd), { recursive: true });
    const tr = path.join(tdirOf(cwd), `${sid}.jsonl`);
    const fd = fs.openSync(tr, 'w');
    let size = 0;
    for (let k = 0; size < 20 * 1024 * 1024; k++) { const l = tline(cwd, sid, k) + '\n'; fs.writeSync(fd, l); size += l.length; }
    fs.closeSync(fd);
    const ev = (event, m) => JSON.stringify({ at: at(m), event, session_id: sid, assistant: 'claude', cwd, transcript_path: tr, claude_pid: 91000 + i, terminal: 'iterm' });
    fs.writeFileSync(path.join(MC, 'events', `${sid}.jsonl`), [ev('SessionStart', 60), ev('UserPromptSubmit', 5), ev('Stop', 4)].join('\n') + '\n');
    procs.push({ pid: 91000 + i, ppid: 1, rssKb: 400000, startedAt: at(60), command: `claude --resume ${sid}`, cwd, env: 'TERM_PROGRAM=iTerm.app' });
  }

  // The chat: a session in a Ravenry pane, 60 MB of exchanges (the
  // person's message, tool calls and their output, the reply, the turn's
  // end), a pasted picture of 400 KB in every 25th message.
  const chatSid = 'b05e1000-0000-4000-8000-0000000000cc';
  const chatCwd = projects[21].folder;
  fs.mkdirSync(tdirOf(chatCwd), { recursive: true });
  const chatTr = path.join(tdirOf(chatCwd), `${chatSid}.jsonl`);
  {
    const fd = fs.openSync(chatTr, 'w');
    let size = 0, k = 0, ex = 0;
    const base = { cwd: chatCwd, sessionId: chatSid, isSidechain: false };
    const put = (o) => { const l = JSON.stringify({ ...base, timestamp: new Date(Date.now() - 7200e3 + (k++) * 50).toISOString(), ...o }) + '\n'; fs.writeSync(fd, l); size += l.length; };
    const pic = Buffer.alloc(300 * 1024, 0x5a).toString('base64');
    while (size < 60 * 1024 * 1024) {
      ex++;
      put({ type: 'user', uuid: `u${ex}`, message: { role: 'user', content: ex % 25 === 0 ? [{ type: 'text', text: `Look at this, step ${ex}.` }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: pic } }] : `Do step ${ex} of the plan, then say what changed.` } });
      for (let t = 0; t < 12; t++) {
        put({ type: 'assistant', uuid: `a${ex}.${t}`, message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: `toolu_${ex}_${t}`, name: t % 3 ? 'Read' : 'Bash', input: t % 3 ? { file_path: path.join(chatCwd, 'src', `f${t}.ts`) } : { command: `npm test -- part ${t}`, description: `Run part ${t}` } }], usage: { input_tokens: 3, output_tokens: 9 } } });
        put({ type: 'user', uuid: `r${ex}.${t}`, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu_${ex}_${t}`, content: 'line of output\n'.repeat(150) }] } });
      }
      put({ type: 'assistant', uuid: `s${ex}`, message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: `Step ${ex} is done: ${'the change, said plainly. '.repeat(20)}` }], usage: { input_tokens: 3, output_tokens: 9 } } });
      put({ type: 'system', subtype: 'turn_duration', durationMs: 4000 });
    }
    fs.closeSync(fd);
  }
  // The chat session's own process is the stand-in Claude in its pane
  // (tools/fake-screen-claude.mjs), which lists itself here.
  fs.writeFileSync(path.join(root, 'stub-ps.json'), JSON.stringify(procs));
  fs.writeFileSync(path.join(root, 'screen.json'), JSON.stringify({ lines: ['⏺ Step 40 is done: the change, said plainly.', '', '  Ship the beta to the testers?'] }));
  fs.writeFileSync(path.join(root, 'cmux.json'), JSON.stringify({ workspaces: [], screens: {} }));
  fs.writeFileSync(path.join(root, 'iterm.json'), JSON.stringify({ running: true, sessions: [], screens: {} }));
  console.log(`made the data in ${Math.round((Date.now() - t0) / 1000)} s: 23 projects, 20 sessions of 20 MB, a chat of ${Math.round(fs.statSync(chatTr).size / 1048576)} MB`);

  // The daemon: the chat session's pane, 4 panes that print all the time,
  // and its report ring full.
  const rt = path.join(root, 'run');
  fs.mkdirSync(rt, { mode: 0o700 });
  const denv = { HOME: home, PATH: '/usr/bin:/bin', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: rt, RAVENRY_STATE_DIR: path.join(root, 'dstate') };
  execFileSync(BIN, ['serve', '--detach'], { env: denv, stdio: 'ignore' });
  const { connectSocket } = await import(path.join(HERE, '..', '..', 'packages', 'node-client', 'index.mjs'));
  let sock = null;
  for (let i = 0; i < 100 && !sock; i++) { const n = fs.readdirSync(rt).find((x) => x.endsWith('.sock')); if (n) sock = path.join(rt, n); else await new Promise((r) => setTimeout(r, 50)); }
  const dc = await connectSocket(sock, { name: 'busy-mac-test' });
  dcOpen = dc;
  const { pane } = await dc.request('pane.new', { cwd: chatCwd, cols: 100, rows: 30, command: [process.execPath, path.join(HERE, 'fake-screen-claude.mjs'), path.join(root, 'screen.json'), '--session-id', chatSid] });
  let chatPid = null;
  for (let i = 0; i < 100 && !chatPid; i++) { try { chatPid = (JSON.parse(fs.readFileSync(path.join(root, 'stub-ps.json'), 'utf8')).find((x) => x.command === `claude --session-id ${chatSid}`) || {}).pid || null; } catch { /* not yet */ } if (!chatPid) await new Promise((r) => setTimeout(r, 50)); }
  for (let i = 0; i < 4; i++) await dc.request('pane.new', { command: ['/bin/sh', '-c', 'while :; do head -c 600 /dev/urandom | base64; done'], cols: 120, rows: 40 });
  const kinds = ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUse', 'Stop'];
  for (let i = 0; i < 2100; i++) {
    const event = kinds[(i + 4) % 5];
    if (i === 2099) await new Promise((r) => setTimeout(r, 1100));
    const data = { hook_event_name: event, session_id: chatSid, cwd: chatCwd, transcript_path: chatTr, ...(event.endsWith('ToolUse') ? { tool_name: 'Bash', tool_input: { command: 'x'.repeat(3000) } } : {}), ...(event === 'Stop' ? { last_assistant_message: 'Done.' } : {}) };
    await dc.request('agent.report', { pane: pane.id, assistant: 'claude', event, session: chatSid, pid: chatPid, cwd: chatCwd, data });
  }
  // An open card from the chat session's pane, waiting for the person.
  const openCard = (await dc.request('checkpoint.new', { kind: 'ask', title: 'Ship the beta to the testers?', options: ['Ship it', 'Not yet'], free_text: true, pane: pane.id })).checkpoint;

  // The busy Mac.
  for (let i = 0; i < SPINNERS; i++) spinners.push(spawn(process.execPath, ['-e', 'for(;;){}'], { stdio: 'ignore' }));
  console.log(`the Mac made busy: ${SPINNERS} processes spinning at the person's priority, on ${os.cpus().length} cores${CLAMP ? '; the hub under the utility QoS ceiling (a Standard launchd job)' : ''}`);

  const port = await freePort();
  const phonePort = await freePort();
  const T = (p) => path.join(HERE, p);
  const env = {
    HOME: home, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`, LANG: 'en_US.UTF-8', PORT: String(port), RAVENRY_PHONE_PORT: String(await freePort()),
    RAVENRY_TERMINAL: 'ravenry', RAVENRY_RUNTIME_DIR: rt, RAVENRY_STATE_DIR: path.join(root, 'state'), RAVENRY_DAEMON_BIN: BIN,
    MC_PS_BIN: T('stub-ps.mjs'), MC_LSOF_BIN: T('stub-ps.mjs'), STUB_PS_STATE: path.join(root, 'stub-ps.json'), CMUX_BIN: T('fake-cmux.mjs'), FAKE_CMUX_STATE: path.join(root, 'cmux.json'),
    ITERM_OSASCRIPT_BIN: T('fake-iterm.mjs'), RAVENRY_ITERM_PYTHON: T('fake-iterm.mjs'), FAKE_ITERM_STATE: path.join(root, 'iterm.json'), MC_OSASCRIPT_BIN: T('stub-osascript.mjs'), STUB_OSASCRIPT_LOG: path.join(root, 'osascript.jsonl'),
    MC_OPEN_COMMAND: JSON.stringify([process.execPath, T('stub-open.mjs')]), STUB_OPEN_LOG: path.join(root, 'open.jsonl'), MC_CODEX: '0',
    RAVENRY_STALL_MS: '200', RAVENRY_SLOW_MS: process.env.RAVENRY_SLOW_MS || '500', ...phoneEnv(phonePort),
  };
  const started = Date.now();
  let listenAt = null;
  let out = '';
  const cmd = CLAMP ? ['/usr/sbin/taskpolicy', ['-c', 'utility', process.execPath, path.join(HUB, 'server', 'index.mjs')]] : [process.execPath, [path.join(HUB, 'server', 'index.mjs')]];
  const child = spawn(cmd[0], cmd[1], { env, cwd: HUB, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (d) => { out += d; if (!listenAt && /Ravenry on http/.test(out)) listenAt = Date.now(); });
  child.stderr.on('data', (d) => { out += d; });
  // One GET: its status, its time, its body (gunzipped).
  const get = (p, { phone = false, headers = {} } = {}) => new Promise((resolve) => {
    const a = Date.now();
    const done = (status, body) => resolve({ status, ms: Date.now() - a, body });
    const h = { 'Accept-Encoding': 'gzip', ...headers };
    if (phone) {
      phoneRequest(phonePort, `http://${LAN}:${port}${p}`, { headers: h, stream: true }).then(({ status, headers: rh, res }) => {
        const bufs = [];
        res.on('data', (d) => bufs.push(d));
        res.on('end', () => { let b = Buffer.concat(bufs); try { if (rh['content-encoding'] === 'gzip') b = zlib.gunzipSync(b); } catch { /* as is */ } done(status, b); });
      }, () => done(null, null));
      return;
    }
    const q = http.get({ host: '127.0.0.1', port, path: p, headers: h, timeout: 20000 }, (res) => {
      const bufs = [];
      res.on('data', (d) => bufs.push(d));
      res.on('end', () => { let b = Buffer.concat(bufs); try { if (res.headers['content-encoding'] === 'gzip') b = zlib.gunzipSync(b); } catch { /* as is */ } done(res.statusCode, b); });
    });
    q.on('error', () => done(null, null));
    q.on('timeout', () => { q.destroy(); done(null, null); });
  });
  const LAN = lanAddress() || '192.168.1.2';
  try {
    while (!listenAt && Date.now() - started < 60000) await new Promise((r) => setTimeout(r, 5));
    check('the hub listens', !!listenAt, `${listenAt ? listenAt - started : '-'} ms after it started`);
    let state = null;
    while (listenAt && !state && Date.now() - listenAt < 60000) {
      const r = await get('/api/state');
      if (r.status === 200) state = JSON.parse(r.body.toString('utf8'));
      else await new Promise((res) => setTimeout(res, 100));
    }
    const built = Number((out.match(/start: first state built, (\d+) ms after start/) || [])[1]);
    const readyAfterListen = state ? Date.now() - listenAt : null;
    check('its first state is built within 10 s of its listen line', readyAfterListen != null && readyAfterListen <= 10000, `${readyAfterListen} ms after listen (${built} ms after start)`);
    if (state) {
      // The chat session's key, once the board shows it in its pane (before
      // the daemon's reports are taken in, it shows from its events only).
      let key = null;
      for (let i = 0; i < 150 && !key; i++) {
        const s = i ? JSON.parse((await get('/api/state')).body.toString('utf8')) : state;
        for (const pr of s.projects || []) for (const x of pr.sessions || []) if (x.sessionId === chatSid && /^ravenry:/.test(x.surfaceId || '')) key = `${pr.id}/${x.surfaceId}`;
        if (!key) await new Promise((r) => setTimeout(r, 200));
      }
      check('the chat session is on the board', !!key, key || 'not found');
      // A phone, signed in with the key, phone access on.
      await new Promise((resolve) => {
        const body = JSON.stringify({ on: true });
        const q = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/api/phone/access', headers: { Host: `localhost:${port}`, 'X-Ravenry': '1', 'Content-Type': 'application/json', Origin: `http://localhost:${port}`, 'Content-Length': Buffer.byteLength(body) } }, (res) => { res.resume(); res.on('end', resolve); });
        q.on('error', resolve);
        q.end(body);
      });
      const card = await get('/api/phone');
      // The card shows the code; the key itself is in phone.json (made by that first look).
      let k = null;
      try { k = JSON.parse(fs.readFileSync(path.join(MC, 'phone.json'), 'utf8')).key || null; } catch { /* none */ }
      if (k) k = encodeURIComponent(k);
      let cookie = null, said = `GET /api/phone: ${card.status}`;
      if (k) {
        const r = await phoneRequest(phonePort, `http://${LAN}:${port}/?k=${k}`, { headers: { 'User-Agent': 'busy-mac-test/1 (iPhone)' } });
        cookie = [].concat(r.headers['set-cookie'] || []).map((c) => c.split(';')[0]).filter((c) => !c.startsWith('mc_new=')).join('; ') || null;
        said = `the sign-in: HTTP ${r.status}, cookies ${[].concat(r.headers['set-cookie'] || []).map((c) => c.split('=')[0]).join(', ') || 'none'}`;
      }
      check('a phone is signed in', !!cookie, said);
      const first = key ? await get(`/api/desk/chat?key=${encodeURIComponent(key)}`) : null;
      const page = first && first.status === 200 ? JSON.parse(first.body.toString('utf8')) : null;
      check('the chat\'s newest page is read', !!page, first ? `HTTP ${first.status}, ${first.ms} ms (the first read of the transcript)` : '');
      // A picture and an older page, from the newest page and the one before it.
      let pic = null, older = page && page.before;
      if (page) {
        let p = page;
        for (let i = 0; i < 6 && !pic && p; i++) {
          for (const it of p.items || []) for (const x of it.images || []) if (!pic && x.ref) pic = x.ref;
          if (!pic && p.before) { const r = await get(`/api/desk/chat?key=${encodeURIComponent(key)}&before=${p.before}`); p = r.status === 200 ? JSON.parse(r.body.toString('utf8')) : null; } else break;
        }
      }
      const phone = { phone: true, headers: cookie ? { Cookie: cookie } : {} };
      const surface = key ? key.slice(key.indexOf('/') + 1) : '';
      const routes = [
        ['Mac  /api/state', () => get('/api/state')],
        ['Mac  /api/desk/chat (newest page)', () => get(`/api/desk/chat?key=${encodeURIComponent(key)}`)],
        ...(older ? [['Mac  /api/desk/chat (older page)', () => get(`/api/desk/chat?key=${encodeURIComponent(key)}&before=${older}`)]] : []),
        ...(pic ? [['Mac  /api/desk/chat/image', () => get(`/api/desk/chat/image?key=${encodeURIComponent(key)}&ref=${encodeURIComponent(pic)}`)]] : []),
        ['phone /api/state', () => get('/api/state', phone)],
        ['phone /  (the board page)', () => get('/', phone)],
        ['phone /api/project/last', () => get(`/api/project/last?projectId=${encodeURIComponent(key.slice(0, key.indexOf('/')))}`, phone)],
        ['phone /api/live', () => get(`/api/live?surface=${encodeURIComponent(surface)}`, phone)],
      ];
      check('the chat\'s pictures and older pages are there to ask for', !!pic && !!older, `picture ${pic || 'none'}, older page ${older || 'none'}`);
      // Each route on its own loop, a request every 150 ms, for SECS.
      const from = Date.now();
      const stats = new Map(routes.map(([n]) => [n, { ms: [], codes: new Map() }]));
      await Promise.all(routes.map(async ([n, f]) => {
        const s = stats.get(n);
        while (Date.now() - from < SECS * 1000) {
          const r = await f();
          s.ms.push(r.ms);
          s.codes.set(r.status, (s.codes.get(r.status) || 0) + 1);
          if (r.status !== 200 && !s.said) { s.said = true; console.log(`${n}: HTTP ${r.status} ${String(r.body || "").slice(0, 300)}`); }
          await new Promise((res) => setTimeout(res, 150));
        }
      }));
      const wall = Date.now() - from;
      const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
      for (const [n, s] of stats) {
        const p50 = q(s.ms, 0.5), p95 = q(s.ms, 0.95), max = Math.max(...s.ms);
        const codes = [...s.codes].map(([c, m]) => `${c}x${m}`).join(' ');
        const ok = !CLAMP ? p95 <= 500 && max <= 2000 && [...s.codes.keys()].every((c) => c === 200) : true;
        check(`${n}: p50 ${p50} ms, p95 ${p95} ms, max ${max} ms (${s.ms.length} answers: ${codes})`, ok);
        console.log(`MEASURE busy-mac route="${n}" clamp=${CLAMP ? 1 : 0} spinners=${SPINNERS} p50=${p50} p95=${p95} max=${max} n=${s.ms.length}`);
      }
      // The stall share, from the hub's own lines in the measured stretch.
      const since = from - started;
      const lines = out.split('\n').filter((l) => /^stall:/.test(l)).map((l) => ({ held: Number((l.match(/held (\d+) ms/) || [])[1]), ran: Number((l.match(/it ran (\d+) ms of/) || [])[1]), after: Number((l.match(/(\d+) ms after start/) || [])[1]), phase: (l.match(/in "([^"]*)"/) || [])[1] })).filter((x) => x.after >= since && x.after <= since + wall + 500);
      const held = lines.reduce((a, x) => a + x.held, 0);
      const ran = lines.reduce((a, x) => a + x.ran, 0);
      const share = held / wall;
      const byPhase = new Map();
      for (const x of lines) { const p = String(x.phase).replace(/^tick \d+: /, '').replace(/^projects: .*/, 'projects').replace(/^daemon .*: /, 'daemon '); const v = byPhase.get(p) || [0, 0]; byPhase.set(p, [v[0] + 1, v[1] + x.held]); }
      check(`the main thread is held over 200 ms for at most 5% of the run (${lines.length} stalls, ${held} ms held, the hub ran ${ran} ms of it, ${(share * 100).toFixed(1)}% of ${wall} ms)`, CLAMP || share <= 0.05, [...byPhase].sort((a, b) => b[1][1] - a[1][1]).slice(0, 6).map(([p, [n, h]]) => `${p} ${n}/${h} ms`).join(', '));
      const ticks = (out.match(/^tick \d+: \d+ ms/gm) || []).join('; ');
      const replay = (out.match(/start: daemon [^\n]*: (\d+) reports taken in (\d+) ms/g) || []).map((l) => l.replace(/^.*: (\d+ reports)/, '$1')).join('; ');
      console.log(`MEASURE busy-mac start clamp=${CLAMP ? 1 : 0} spinners=${SPINNERS} listenMs=${listenAt - started} firstStateMs=${built} stallShare=${(share * 100).toFixed(1)}% replay="${replay}" ticks="${ticks}"`);

      // A daemon slow to answer (an old version's, draining, on a busy Mac:
      // 2026-11-28): stopped for 5 s, longer than the hub waits for its pane
      // listing. The session's Desk row and its open card stay in every
      // state the hub serves, during and after.
      const dpid = (() => { try { return JSON.parse(execFileSync(BIN, ['daemons', '--json', '--no-start'], { env: denv, encoding: 'utf8' }))[0].pid; } catch { return null; } })();
      const rowSeen = (st) => { const r = ((st.desk || {}).sessions || []).find((x) => x.key === key); return !!r && (r.cards || []).includes(openCard.id); };
      const cardOf = (st) => (st.checkpoints || []).find((c) => c.id === openCard.id);
      const before0 = JSON.parse((await get('/api/state')).body.toString('utf8'));
      check('the open card is in its session\'s Desk row', rowSeen(before0) && cardOf(before0) && cardOf(before0).projectId === key.slice(0, key.indexOf('/')), JSON.stringify(((before0.desk || {}).sessions || []).map((x) => [x.key, x.cards])).slice(0, 300));
      let samples = 0, missing = 0, unowned = 0;
      if (dpid) {
        process.kill(dpid, 'SIGSTOP');
        const t1 = Date.now();
        try {
          while (Date.now() - t1 < 11000) {
            if (Date.now() - t1 > 5000 && dpid) { process.kill(dpid, 'SIGCONT'); }
            const r = await get('/api/state');
            if (r.status === 200) { const st = JSON.parse(r.body.toString('utf8')); samples++; if (!rowSeen(st)) missing++; const c = cardOf(st); if (!c || !c.projectId) unowned++; }
            await new Promise((res) => setTimeout(res, 300));
          }
        } finally { process.kill(dpid, 'SIGCONT'); }
      }
      check(`with its daemon stopped for 5 s, the session's row and its open card stay on the Desk (${samples} states, ${missing} without the row or card, ${unowned} with the card in no project)`, !!dpid && samples > 10 && missing === 0 && unowned === 0, dpid ? '' : 'no daemon pid');
    }
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 500));
    if (fails || process.env.BUSY_MAC_LOG) console.log(out.split('\n').filter((l) => /^(start:|stall:|slow:|tick \d|refused|Error|error)/.test(l)).slice(-60).join('\n'));
  }
} finally {
  stopSpinners();
  try { dcOpen && dcOpen.close(); } catch { /* gone */ }
  try { const ds = JSON.parse(execFileSync(BIN, ['daemons', '--json', '--no-start'], { env: { HOME: home, PATH: '/usr/bin:/bin', RAVENRY_RUNTIME_DIR: path.join(root, 'run'), RAVENRY_STATE_DIR: path.join(root, 'dstate') }, encoding: 'utf8' })); for (const d of ds) process.kill(d.pid, 'SIGTERM'); } catch { /* none */ }
  await new Promise((r) => setTimeout(r, 300));
  fs.rmSync(root, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
