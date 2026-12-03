// Proves the route for a file the person adds in a chat (POST /api/inbox/<project>, server/index.mjs inboxUpload) and
// every refusal of a body, on a real board (no ravenryd here):
//   - a file of 300 MB is streamed to the project's .inbox, never held whole: it lands whole (same size, same SHA-256)
//     and the board's memory grows by far less than the file while it comes;
//   - it is written under a hidden name and put at its own name only once whole: mid-way nothing is at its name, and an
//     upload cut off leaves neither part of a file at its name nor the hidden one;
//   - a name taken gets -2, the first file never replaced;
//   - a refusal is an answer with words, never a connection cut (2026-12-03: a video pasted on the Mac said only "The
//     network connection was lost"): no such project (404), no room on the disk (507, said before a byte is written),
//     and any route's body past its limit (413), each read by the sender while it still sends, and the connection
//     still serving the next request.
// Usage: node tools/inbox-upload-test.mjs
import './test-guard.mjs';
import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'inbox-upload-'));
const MC = path.join(T, 'mc');
const HOME = path.join(T, 'home');
const PROJ = path.join(T, 'proj');
for (const d of [MC, HOME, PROJ]) fs.mkdirSync(d, { recursive: true });
const INBOX = path.join(PROJ, '.inbox');

let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false }, projects: [{ id: 'proj', name: 'Proj', folder: PROJ, workspaces: [], brief: null }] }, null, 2));
const DD = fs.mkdtempSync(path.join(os.tmpdir(), 'rvi-'));
const DENV = { HOME, PATH: '/usr/bin:/bin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: path.join(DD, 'run'), RAVENRY_STATE_DIR: path.join(DD, 'state') };
const PORT = 4797;
let boardLog = '';
const env = {
  ...DENV, PATH: process.env.PATH, RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'iterm', RAVENRY_DAEMON_BIN: 'none',
  MC_NO_EVENTS: '1', MC_NO_AUTOSTART: '1', MC_CODEX: '0', TEST_RAVENRY: '1', MC_TEST: '1',
  MC_CLAUDE_SETTINGS: path.join(T, 'settings.json'), MC_CLAUDE_PROJECTS: path.join(HOME, '.claude', 'projects'), MC_GLOBAL_CLAUDE_MD: path.join(HOME, '.claude', 'CLAUDE.md'),
  ITERM_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), MC_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), STUB_OSASCRIPT_LOG: path.join(T, 'osascript.jsonl'),
  MC_PS_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), MC_LSOF_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), STUB_PS_STATE: path.join(T, 'ps.json'),
};
fs.writeFileSync(path.join(T, 'ps.json'), '[]');
fs.writeFileSync(path.join(T, 'settings.json'), '{}');
const board = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
board.stdout.on('data', (d) => { boardLog += d; });
board.stderr.on('data', (d) => { boardLog += d; });
const cleanup = () => { board.kill('SIGTERM'); try { fs.rmSync(DD, { recursive: true, force: true }); } catch { /* gone */ } try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* gone */ } };
process.on('exit', cleanup);
const base = `http://localhost:${PORT}`;
async function until(fn, ms = 10000) { const end = Date.now() + ms; for (;;) { const x = await fn().catch(() => null); if (x || Date.now() > end) return x; await sleep(100); } }
const up = await until(async () => { const r = await fetch(base + '/api/state'); return r.ok ? r : null; }, 20000);
check('the board answers', !!up, boardLog.slice(-600));
const rssKB = () => Number(execFileSync('/bin/ps', ['-o', 'rss=', '-p', String(board.pid)], { encoding: 'utf8' }).trim()) || 0;

// One request on its own connection (agent), the body written by `send(req)`; resolves with the answer, or with the
// error the sender saw (a connection cut). `agent` lets a second request ride the same connection.
function request(p, { headers = {}, send, agent } = {}) {
  return new Promise((resolve) => {
    const req = http.request(base + p, { method: 'POST', agent, headers: { 'X-Ravenry': '1', ...headers } }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { text += d; });
      res.on('end', () => { let body = null; try { body = JSON.parse(text); } catch { /* not JSON */ } resolve({ status: res.statusCode, body, text }); });
    });
    req.on('error', (e) => resolve({ error: e.code || e.message }));
    send(req);
  });
}
// A body of `n` bytes made as it is sent (never all in memory here), its SHA-256 taken as it goes.
function stream(req, n, { piece = 1 << 20, stopAt = Infinity, hash = null } = {}) {
  let sent = 0;
  const block = crypto.randomBytes(piece);
  const more = () => {
    while (sent < n) {
      if (sent >= stopAt) return;
      const len = Math.min(piece, n - sent);
      // Each piece differs (its offset written into it), so a piece lost or doubled changes the hash.
      const b = Buffer.from(block.subarray(0, len));
      b.writeUInt32BE(sent >>> 0, 0);
      if (hash) hash.update(b);
      sent += len;
      if (!req.write(b)) { req.once('drain', more); return; }
    }
    req.end();
  };
  more();
  return () => sent;
}

// ------------------------------------------------------------ 300 MB, streamed, whole
{
  const N = 300 * 1024 * 1024;
  const hash = crypto.createHash('sha256');
  const rss0 = rssKB();
  let peak = rss0;
  const watch = setInterval(() => { try { peak = Math.max(peak, rssKB()); } catch { /* gone */ } }, 100);
  const t0 = Date.now();
  const r = await request('/api/inbox/proj', { headers: { 'X-Filename': encodeURIComponent('site walkthrough.mp4'), 'Content-Type': 'application/octet-stream', 'Content-Length': String(N) }, send: (req) => stream(req, N, { hash }) });
  const ms = Date.now() - t0;
  clearInterval(watch);
  const want = hash.digest('hex');
  const at = r.body && r.body.path;
  const got = at && fs.existsSync(at) ? crypto.createHash('sha256').update(fs.readFileSync(at)).digest('hex') : null;
  check('300 MB: saved in the project\'s .inbox at its name', r.status === 200 && !!at && fs.realpathSync(path.dirname(at)) === fs.realpathSync(INBOX) && path.basename(at) === 'site-walkthrough.mp4', { status: r.status, body: r.body, error: r.error });
  check('300 MB: whole (same size, same SHA-256)', !!at && fs.statSync(at).size === N && got === want && r.body.size === N, { size: at && fs.statSync(at).size, got, want, ms });
  const grew = (peak - rss0) / 1024;
  check('300 MB: never held whole (the board grew by less than 100 MB while it came)', grew < 100, `grew ${Math.round(grew)} MB (from ${Math.round(rss0 / 1024)} MB), ${ms} ms`);
  check('300 MB: no hidden part left', !fs.readdirSync(INBOX).some((n) => n.endsWith('.part')), fs.readdirSync(INBOX));
  fs.rmSync(at, { force: true });
}

// ------------------------------------------------------------ hidden until whole; cut off, nothing left
{
  const N = 64 * 1024 * 1024;
  let req0 = null;
  let sent = null;
  const done = request('/api/inbox/proj', { headers: { 'X-Filename': 'cut.mov', 'Content-Length': String(N) }, send: (req) => { req0 = req; sent = stream(req, N, { stopAt: 20 * 1024 * 1024 }); } });
  const mid = await until(async () => (fs.existsSync(INBOX) && fs.readdirSync(INBOX).some((n) => /^\.upload-.*\.part$/.test(n)) && sent() >= 20 * 1024 * 1024 ? fs.readdirSync(INBOX) : null), 10000);
  check('mid-way: a hidden file, nothing at its name', !!mid && !mid.includes('cut.mov'), mid);
  await sleep(300);
  req0.destroy();
  await done;
  const after = await until(async () => { const l = fs.readdirSync(INBOX); return !l.some((n) => n.endsWith('.part')) ? l : null; }, 5000);
  check('cut off: neither its name nor the hidden file left', !!after && !after.includes('cut.mov'), after || fs.readdirSync(INBOX));
  check('cut off: the board says so in its log', /an upload to proj was cut off/.test(boardLog), boardLog.slice(-300));
}

// ------------------------------------------------------------ a name taken
{
  const send = (body) => request('/api/inbox/proj', { headers: { 'X-Filename': 'notes.txt', 'Content-Length': String(body.length) }, send: (req) => req.end(body) });
  const a = await send(Buffer.from('first'));
  const b = await send(Buffer.from('second'));
  check('a name taken gets -2, the first kept', a.status === 200 && b.status === 200 && path.basename(b.body.path) === 'notes-2.txt' && fs.readFileSync(a.body.path, 'utf8') === 'first' && fs.readFileSync(b.body.path, 'utf8') === 'second', [a.body, b.body]);
}

// ------------------------------------------------------------ refusals: answers with words, never a cut
{
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  // No such project, 20 MB on its way: 404 with words, read while it still sends.
  const nope = await request('/api/inbox/no-such-project', { agent, headers: { 'X-Filename': 'a.bin', 'Content-Length': String(20 << 20) }, send: (req) => stream(req, 20 << 20) });
  check('no such project: 404 with words, never a cut', nope.status === 404 && nope.body && nope.body.error === 'No such project.', nope);
  // No room: a size past the disk's free space, said before a byte is written.
  const free = (() => { const s = fs.statfsSync(PROJ); return s.bavail * s.bsize; })();
  const huge = free + 50 * 1024 ** 3;
  const before = fs.readdirSync(INBOX);
  const room = await request('/api/inbox/proj', { headers: { 'X-Filename': 'film.mov', 'Content-Length': String(huge) }, send: (req) => { stream(req, huge, { stopAt: 8 << 20 }); setTimeout(() => req.destroy(), 4000); } });
  check('no room: 507 with words saying the size and what is free', room.status === 507 && /There is not room for film\.mov on this Mac's disk: it is \d+(\.\d)? GB, and .* is free \(Ravenry leaves 1 GB\)\. Free some space, then add it again\./.test((room.body && room.body.error) || ''), room.error || room.body);
  check('no room: nothing written', JSON.stringify(fs.readdirSync(INBOX)) === JSON.stringify(before), fs.readdirSync(INBOX));
  // A JSON route past its limit (POST /api/send takes 1 MB): 413 with words, then the same connection serves again.
  const big = Buffer.alloc(3 << 20, 0x20);
  const over = await request('/api/send', { agent, headers: { 'Content-Type': 'application/json', 'Content-Length': String(big.length) }, send: (req) => { const half = big.length / 2; req.write(big.subarray(0, half)); setTimeout(() => req.end(big.subarray(half)), 50); } });
  check('a body past its route\'s limit: 413 with words, never a cut', over.status === 413 && /^That is too large to send here: at most 1 MB\.$/.test((over.body && over.body.error) || ''), over.error || over.body);
  // Chunked (no Content-Length): refused as it passes the limit.
  const chunked = await request('/api/send', { agent, headers: { 'Content-Type': 'application/json' }, send: (req) => stream(req, 3 << 20, { piece: 256 << 10 }) });
  check('a chunked body past its limit: 413 with words', chunked.status === 413 && /too large/.test((chunked.body && chunked.body.error) || ''), chunked.error || chunked.body);
  const next = await new Promise((resolve) => { http.get(base + '/api/whoami', { agent }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }).on('error', (e) => resolve(e.code)); });
  check('the board still serves after each refusal', next === 200, next);
  const ideas = await request('/api/ideas/x1/image', { headers: { 'X-Filename': 'p.png', 'Content-Length': String(40 << 20) }, send: (req) => stream(req, 40 << 20) });
  check('a picture for an idea past 32 MB: 413 in its own words', ideas.status === 413 && ideas.body && ideas.body.error === 'A picture for an idea is at most 32 MB.', ideas.error || ideas.body);
  agent.destroy();
}

board.kill('SIGTERM');
console.log(fails ? `inbox-upload-test: ${fails} failed` : 'inbox-upload-test: all passed');
process.exit(fails ? 1 : 0);
