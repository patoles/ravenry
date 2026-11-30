// Workers on a structured transport, the hub's side (docs/WORKERS.md,
// phase 3 step 1): Claude Code on stream-json, run by server/workerrun.mjs in
// a ravenryd pane of its own. Only `ravenry work start --stream <work>`
// starts one; every session started any other way is untouched.
//
// - start(): the runner's pane, labelled ravenry.role=worker,
//   ravenry.work, ravenry.session=claude, ravenry.transport=stream, its
//   session id chosen here (so the hub knows the session from its first
//   second), the start words in a file only the runner reads.
// - deliver(surfaceId, text): the one way in for words meant for a worker
//   (the Desk's Reply, the chat, a card nobody waited on): through the
//   runner's socket when the session is a stream worker on cards, `null`
//   otherwise, and the caller types as it does today. After a takeover the
//   worker is its terminal again, so `null`: typed into its TUI.
// - poll(): each tick, every runner's status.json; its open permission
//   request is a card (kind `permission`, held by the hub, server/
//   checkpoints.mjs takeHub), alerted once; a request answered in the
//   terminal, withdrawn by a stop or gone with a takeover closes its card.
//   The pane's label follows who drives (transport stream or pty).
// - overlay(session): the stream wins over the screen for a stream pane's
//   state (the screen is the readable log, never a TUI) and gives its Now
//   line, and `stream` ({ drive: cards | terminal, since, now }) for the
//   Desk's chip and its links.
// - answer(): a person's answer on a permission card, to the runner.
// - takeover() and handback(): Open in terminal and Back to cards.
//
// Records: <RAVENRY_HOME>/workers/workers.json, one folder per worker
// beside it (the runner's events.jsonl, status.json and socket).

import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';
import * as checkpoints from './checkpoints.mjs';
import { callOf, sessionRulesOf } from './workerclaude.mjs';
import { modelName } from './models.mjs';

export const DIR = path.join(RAVENRY_HOME, 'workers');
const FILE = path.join(DIR, 'workers.json');
export const RUNNER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'workerrun.mjs');
export const HELD_BY = 'hub:worker';
const STALE_MS = 15000;

let deps = {
  openPane: async () => ({ ok: false, err: 'not wired' }),
  labelPane: async () => ({ ok: false }),
  onChange: () => {},
  alert: () => {},
  log: (s) => console.log(s),
};
export function init(d) { deps = { ...deps, ...d }; }

// ------------------------------------------------------------ records

let data = null;
function load() {
  if (data) return data;
  try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { data = null; }
  if (!data || !Array.isArray(data.workers)) data = { v: 1, workers: [] };
  return data;
}
function save() {
  try {
    assertDataWrite(FILE);
    fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('workers:', e.message); }
}
const dirOf = (rec) => path.join(DIR, rec.id);
export const list = () => load().workers.slice();
export const get = (id) => load().workers.find((w) => w.id === id) || null;
const paneId = (sf) => String(sf || '').replace(/^ravenry:/, '');
/** The worker whose pane this is (a surface id or a pane id), live or not; the newest. */
export function byPane(sf) {
  const p = paneId(sf);
  if (!p) return null;
  const ws = load().workers.filter((w) => w.pane === p);
  return ws[ws.length - 1] || null;
}
/** The live worker of a piece of work, else null. */
export function byWork(work) {
  const ws = load().workers.filter((w) => w.work === work && !w.endedAt);
  return ws[ws.length - 1] || null;
}

// ------------------------------------------------------------ its status

const statusCache = new Map(); // id -> { mtimeMs, st }
export function statusOf(rec) {
  if (!rec) return null;
  const f = path.join(dirOf(rec), 'status.json');
  let s;
  try { s = fs.statSync(f); } catch { return null; }
  const c = statusCache.get(rec.id);
  if (c && c.mtimeMs === s.mtimeMs) return c.st;
  let st = null;
  try { st = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return c ? c.st : null; }
  statusCache.set(rec.id, { mtimeMs: s.mtimeMs, st });
  return st;
}

/** Whether its runner runs: its status not ended, and fresh (it beats every 2 s) or its process alive. */
export function alive(rec, st = statusOf(rec)) {
  if (!rec || !st || st.endedAt || st.state === 'ended' || st.state === 'failed') return false;
  if (Date.now() - Date.parse(st.updatedAt || 0) < STALE_MS) return true;
  try { process.kill(st.pid, 0); return true; } catch { return false; }
}

// ------------------------------------------------------------ the runner's socket

/** One request to a runner: resolves its answer, or { ok: false, error }. */
export function ask(rec, q, timeoutMs = 5000) {
  const st = statusOf(rec);
  const sock = st && st.sock;
  if (!sock) return Promise.resolve({ ok: false, error: 'Its worker is not running.' });
  return new Promise((resolve) => {
    let b = '';
    let done = false;
    const finish = (r) => { if (done) return; done = true; try { c.destroy(); } catch { /* gone */ } resolve(r); };
    const c = net.connect(sock, () => c.write(JSON.stringify(q) + '\n'));
    c.on('data', (d) => { b += d; const nl = b.indexOf('\n'); if (nl >= 0) { try { finish(JSON.parse(b.slice(0, nl))); } catch { finish({ ok: false, error: 'Its worker answered something else.' }); } } });
    c.on('error', (e) => finish({ ok: false, error: `Its worker did not answer (${e.code || e.message}).` }));
    setTimeout(() => finish({ ok: false, error: 'Its worker did not answer in time.' }), timeoutMs).unref();
  });
}

// ------------------------------------------------------------ starting one

/**
 * A new worker: { work, project (its id), title, cwd, prompt, bin (the
 * person's claude), env (the pane's PATH) }. Opens its pane; returns the
 * record ({ id, pane, surfaceId, session, ... }) or { ok: false, error }.
 */
export async function start({ work, project, projectName = null, title, cwd, prompt, bin, env = null }) {
  if (!bin) return { ok: false, status: 409, error: 'Claude Code is not installed on this Mac, so it has nothing to run.' };
  // One worker per piece of work: one that runs, or has just started and has not written its status yet.
  const live = byWork(work);
  if (live) {
    const st = statusOf(live);
    if (alive(live, st) || (!st && Date.now() - Date.parse(live.startedAt) < 60000)) return { ok: false, status: 409, error: 'It runs on cards already.' };
  }
  const id = 'w' + crypto.randomBytes(5).toString('hex');
  const session = crypto.randomUUID();
  const rec = { id, work, project, projectName, title: String(title || '').slice(0, 200), cwd, session, assistant: 'claude', startedAt: new Date().toISOString(), pane: null, surfaceId: null, endedAt: null };
  const dir = dirOf(rec);
  const promptFile = path.join(dir, 'prompt.txt');
  try {
    assertDataWrite(dir);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(promptFile, String(prompt || ''), { mode: 0o600 });
  } catch (e) { return { ok: false, status: 500, error: `Its folder could not be written: ${e.message}` }; }
  const command = [process.execPath, RUNNER, '--dir', dir, '--session', session, '--prompt', promptFile, '--', bin];
  const labels = { 'ravenry.role': 'worker', 'ravenry.work': String(work).slice(0, 256), 'ravenry.session': 'claude', 'ravenry.transport': 'stream', 'ravenry.worker': id, ...(project ? { 'ravenry.project': String(project).slice(0, 256) } : {}) };
  const made = await deps.openPane({ cwd, label: String(title || 'Worker').slice(0, 60), labels, env, command });
  if (!made || !made.ok) return { ok: false, status: 502, error: `Its pane did not open: ${(made && (made.err || made.error)) || 'no daemon'}` };
  rec.surfaceId = made.surfaceId;
  rec.pane = paneId(made.surfaceId);
  load().workers.push(rec);
  data.workers = data.workers.slice(-50);
  save();
  deps.log(`workers: "${rec.title}" runs on cards in pane ${rec.pane}, session ${session}`);
  deps.onChange();
  return { ok: true, ...rec };
}

// ------------------------------------------------------------ deliver

/**
 * Words meant for a session (Reply, the chat, a card's answer nobody waited
 * on): through the stream when it is a worker on cards, else null (the
 * caller types them as today).
 */
export async function deliver(surfaceId, text, { by = null } = {}) {
  const rec = byPane(surfaceId);
  if (!rec) return null;
  const st = statusOf(rec);
  if (!alive(rec, st)) return { ok: false, status: 409, gone: true, error: 'Its worker is not running, so nothing was sent.' };
  if (st.drive !== 'cards') return null;
  const r = await ask(rec, { op: 'say', text: String(text), by });
  if (!r.ok) return { ok: false, status: 409, error: r.error || 'Its worker did not take it.' };
  return { ok: true, delivered: r.delivered || 'now', via: 'stream', sent: String(text) };
}

// ------------------------------------------------------------ the session's state

/**
 * A session the tick built (server/index.mjs buildProject): when its pane
 * is a worker's, the stream says its state and Now line (the screen is
 * the runner's log), and `stream` says who drives.
 */
export function overlay(s) {
  if (!s || !s.surfaceId) return s;
  const rec = byPane(s.surfaceId);
  if (!rec) return s;
  const st = statusOf(rec);
  if (!alive(rec, st)) return s;
  s.stream = { worker: rec.id, work: rec.work, drive: st.drive, since: st.drive === 'terminal' ? st.takeoverAt : rec.startedAt, model: st.model || null, modelName: (st.model && modelName(st.model)) || null };
  if (!s.sessionId) s.sessionId = st.session || rec.session;
  if (st.drive !== 'cards') return s;
  s.live = true;
  // What it said went wrong (a sign-in it lacks, a stop by itself), for the Desk to say in place of its Now line.
  if (st.error) s.stream.error = String(st.error).slice(0, 300);
  if (st.now && st.now.text) s.stream.now = { text: st.now.text, verb: st.now.verb || '', code: st.now.code || '', tool: st.now.tool || null, at: st.now.at || null, asks: !!st.now.asks, rest: !!st.now.rest };
  const prev = s.st || {};
  if (st.working || st.state === 'starting' || st.state === 'asking') {
    s.st = { ...prev, state: 'working', since: st.turnAt || prev.since || null, reasons: ['its stream says it works'], source: 'stream' };
  } else if (prev.state === 'working' || !prev.state || prev.state === 'none' || prev.state === 'unknown') {
    s.st = { ...prev, state: 'handback', since: st.turnEndAt || prev.since || null, reasons: ['its stream says the turn ended'], source: 'stream' };
  }
  return s;
}

/** The Now line words of a stream session, as server/works.mjs nowLine reads them, or null. */
export function nowWords(s) {
  const n = s && s.stream && s.stream.drive === 'cards' && s.stream.now;
  if (!n) return null;
  return { text: n.text, from: 'stream', at: n.at || null, tool: n.tool || null, since: (s.st && s.st.since) || null };
}

// ------------------------------------------------------------ its cards

// A card's id from the worker and its request (its id and when the runner
// saw it, so a request id an assistant gives again later is a new card): the
// same across hub restarts (so a card that comes back is the card that was
// there, never alerted twice), in the daemons' shape (c + 7 of base32).
export function cardId(workerId, requestId, at = '') {
  const h = crypto.createHash('sha256').update(`${workerId}\0${requestId}\0${at}`).digest();
  const A = 'abcdefghijklmnopqrstuvwxyz234567';
  let s = 'c';
  for (let i = 0; i < 7; i++) s += A[h[i] % 32];
  return s;
}

const one = (x, n = 300) => { const v = String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); return v.length > n ? v.slice(0, n - 1) + '…' : v; };

/** The card a permission request becomes (kind `permission`, held by the hub). */
export function cardOf(rec, st) {
  const r = st.request;
  const k = callOf(r.tool, r.input, st.cwd || rec.cwd);
  const rules = sessionRulesOf(r);
  const rule = rules[0] || null;
  const input = r.input || {};
  const what = r.tool === 'Bash' ? one(input.command, 2000) : k.code || r.tool;
  return {
    id: cardId(rec.id, r.id, r.at), kind: 'permission', state: 'open',
    title: one(r.description || `${k.verb} ${k.code}`, 200),
    pane: rec.pane, assistant: 'claude', created_at: r.at || new Date().toISOString(),
    cwd: st.cwd || rec.cwd || null, command: what,
    permission: {
      request: r.id, worker: rec.id, tool: r.tool, display: r.display || r.tool,
      verb: k.verb, code: k.code,
      ...(r.tool === 'Bash' ? { command: one(input.command, 4000) } : {}),
      ...(input.file_path ? { file: String(input.file_path) } : {}),
      ...(r.blocked ? { blocked: String(r.blocked) } : {}),
      ...(r.reason ? { reason: one(typeof r.reason === 'string' ? r.reason : JSON.stringify(r.reason), 300) } : {}),
      session: rule ? { tool: rule.toolName, rule: rule.ruleContent || null } : null,
      edit: r.tool === 'Bash',
      // Its model as people say it ("Opus 5.5"), from its stream.
      model: (st.model && modelName(st.model)) || st.model || null,
    },
  };
}

const open = new Map(); // worker id -> the card id open for it
let lastDrive = new Map(); // worker id -> drive seen last
let cardsSeen = false;

/** Each tick: every worker's status, its card opened or closed, its pane's label. */
export async function poll() {
  const ws = load().workers;
  let changed = false;
  // Cards a hub restart left in the store with no runner behind them are found again here.
  if (!cardsSeen) {
    cardsSeen = true;
    for (const cp of checkpoints.list()) if (cp.kind === 'permission' && cp.daemon === HELD_BY && cp.permission && cp.permission.worker) open.set(cp.permission.worker, cp.id);
  }
  for (const rec of ws) {
    if (rec.endedAt && !open.has(rec.id)) continue;
    const st = statusOf(rec);
    const up = alive(rec, st);
    if (!up && !rec.endedAt && st && (st.endedAt || st.state === 'ended' || st.state === 'failed' || Date.now() - Date.parse(st.updatedAt || 0) > STALE_MS)) {
      rec.endedAt = st.endedAt || new Date().toISOString();
      changed = true;
      deps.log(`workers: "${rec.title}" in pane ${rec.pane} ended${st.error ? ` (${st.error})` : ''}`);
    }
    const want = up && st.drive === 'cards' && st.request ? cardOf(rec, st) : null;
    const had = open.get(rec.id) || null;
    if (had && (!want || want.id !== had)) {
      const cp = checkpoints.get(had);
      if (cp && cp.state === 'open') {
        const why = !up ? 'its worker stopped' : st.drive === 'terminal' ? 'you took it over in its terminal' : 'it was answered or withdrawn in its terminal';
        checkpoints.takeHub({ ...cp, state: 'cancelled', reason: why, closed_at: new Date().toISOString() });
        changed = true;
      }
      open.delete(rec.id);
    }
    if (want) {
      const cur = checkpoints.get(want.id);
      if (!cur || cur.state === 'lost') {
        if (checkpoints.takeHub(want)) { try { deps.alert(checkpoints.get(want.id), rec); } catch (e) { console.error('workers: alert:', e.message); } }
        changed = true;
      }
      if (!cur || cur.state === 'open' || cur.state === 'lost') open.set(rec.id, want.id);
    }
    // Who drives, on its pane's label: stream on cards, pty while its terminal runs.
    if (up && lastDrive.get(rec.id) !== st.drive) {
      const transport = st.drive === 'terminal' ? 'pty' : 'stream';
      lastDrive.set(rec.id, st.drive);
      deps.labelPane(rec.surfaceId, { 'ravenry.transport': transport }).catch(() => null);
      if (st.drive === 'terminal') deps.log(`workers: "${rec.title}" taken over in its terminal`);
      changed = true;
    }
  }
  if (changed) { save(); deps.onChange(); }
  return changed;
}

// ------------------------------------------------------------ the person's answer

/**
 * A person's answer to a worker's card, as server/checkpoints.mjs answer
 * hands it to the one that holds the card: { checkpoint, approve | decline,
 * allow (once | session), command (edited), reason, by }. Resolves
 * { checkpoint } (closed) or throws { code, message } as a daemon would.
 */
export async function answer(params) {
  const cp = checkpoints.get(params.checkpoint);
  const fail = (code, message) => { const e = new Error(message); e.code = code; throw e; };
  if (!cp || cp.kind !== 'permission' || !cp.permission) fail('not_found', 'No such card.');
  const rec = get(cp.permission.worker);
  const st = statusOf(rec);
  if (!rec || !alive(rec, st) || !st.request || st.request.id !== cp.permission.request) fail('not_found', 'It was answered or withdrawn already.');
  if (params.approve && params.allow === 'session' && !cp.permission.session) fail('bad_request', 'This request cannot be allowed for the session.');
  if (params.command != null && !cp.permission.edit) fail('bad_request', 'Only a command can be edited.');
  const q = { op: 'answer', request: st.request.id, allow: !!params.approve, scope: params.allow === 'session' ? 'session' : 'once', by: params.by || null };
  if (params.command != null) q.command = String(params.command);
  if (params.reason) q.message = String(params.reason).slice(0, 2000);
  const r = await ask(rec, q);
  if (!r.ok) fail('not_found', r.error || 'Its worker did not take the answer.');
  const at = new Date().toISOString();
  const edited = params.command != null && String(params.command).trim() !== String(cp.permission.command || '').trim();
  open.delete(rec.id);
  const closed = {
    ...cp, state: params.approve ? 'answered' : 'declined', closed_at: at,
    answer: { at, ...(params.approve ? { approved: true } : { declined: true }), ...(params.approve && params.allow ? { allow: params.allow } : {}), ...(edited ? { command: String(params.command).trim() } : {}), ...(params.reason ? { reason: String(params.reason) } : {}), ...(params.by ? { by: params.by } : {}) },
  };
  deps.log(`workers: "${rec.title}": ${params.approve ? (edited ? 'allowed with an edit' : params.allow === 'session' ? 'allowed for the session' : 'allowed once') : 'refused'} (${params.by || 'someone'})`);
  return { checkpoint: closed };
}

// ------------------------------------------------------------ Open in terminal, Back to cards

/** Open in terminal: the stream process ends, the real claude TUI runs in the same pane on the same session. */
export async function takeover(rec) {
  const st = statusOf(rec);
  if (!alive(rec, st)) return { ok: false, status: 409, error: 'Its worker is not running.' };
  if (st.drive === 'terminal') return { ok: true, already: true };
  const r = await ask(rec, { op: 'takeover' });
  if (!r.ok) return { ok: false, status: 409, error: r.error };
  deps.log(`workers: "${rec.title}": Open in terminal`);
  return { ok: true };
}

/** Back to cards: its TUI is quit and the session resumes on the stream. */
export async function handback(rec) {
  const st = statusOf(rec);
  if (!alive(rec, st)) return { ok: false, status: 409, error: 'Its worker is not running.' };
  if (st.drive === 'cards') return { ok: true, already: true };
  const r = await ask(rec, { op: 'handback' });
  if (!r.ok) return { ok: false, status: 409, error: r.error };
  deps.log(`workers: "${rec.title}": Back to cards`);
  return { ok: true };
}

/** For tests. */
export function _reset() { data = null; statusCache.clear(); open.clear(); lastDrive = new Map(); cardsSeen = false; }
