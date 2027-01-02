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
// - answer(): a person's answer on a permission card, or on its own
//   question's card (kind `ask`, one per question, one at a time), to the
//   runner.
// - stop(): Stop, and Stop and say this (phase 3 step 2, the steer
//   picture A); words sent while a turn runs go into it (Steer).
// - takeover() and handback(): Open in terminal and Back to cards.
// - revive(): a runner that died (killed, crashed; never one whose pane the
//   person closed) starts again in a new pane on the same session
//   (--resume), the rules allowed for the session kept; one that died
//   mid-turn is told so first. Three deaths in ten minutes stop the
//   revives; the next words sent, or Open in terminal, try again.
// - callsOf(): what it did, from its trace.jsonl, for the calls page.
//
// Records: <RAVENRY_HOME>/workers/workers.json, one folder per worker
// beside it (the runner's events.jsonl, status.json and socket).

import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';
import { callOf as traceCallOf } from './trace.mjs';
import * as checkpoints from './checkpoints.mjs';
import * as events from './events.mjs';
import { callOf, sessionRulesOf } from './workerclaude.mjs';
import { usageOf } from './workercodex.mjs';
import { modelName } from './models.mjs';
import { callWords, callActs } from './cpwords.mjs';

export const DIR = path.join(RAVENRY_HOME, 'workers');
const FILE = path.join(DIR, 'workers.json');
export const RUNNER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'workerrun.mjs');
export const HELD_BY = 'hub:worker';
const STALE_MS = 15000;

// The words a worker that died mid-turn reads first (docs/WORKERS.md section 5).
export const RESTART_WORDS = 'Ravenry restarted while you worked. Look at where you were and go on.';
const DEATHS = 3;
const DEATHS_MS = 10 * 60000;

let deps = {
  openPane: async () => ({ ok: false, err: 'not wired' }),
  closePane: async () => ({ ok: false }),
  claudeBin: () => null,
  // The person's own binary for an assistant on cards (claude, codex), as their terminal finds it.
  binOf: (assistant) => (assistant === 'claude' ? deps.claudeBin() : null),
  // Codex's model when the one its config names is known refused, and the one to go on with if it is refused now.
  codexModels: () => ({ model: null, fallback: null }),
  moved: () => {},
  labelPane: async () => ({ ok: false }),
  onChange: () => {},
  alert: () => {},
  // When the oldest ravenryd on this Mac started (its hello's started_at): a worker the Mac ended goes on once one
  // started after it.
  daemonSince: async () => null,
  turnEnded: () => {},
  log: (s) => console.log(s),
};
export function init(d) { deps = { ...deps, ...d }; }

/** The assistants that run on cards, by the name people say (docs/WORKERS.md: Claude Code, step 1; Codex, step 4;
 * OpenCode and Antigravity CLI, step 5). */
export const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode', antigravity: 'Antigravity CLI' };
const nameOf = (rec) => NAMES[(rec && rec.assistant) || 'claude'] || 'Claude Code';
const binFor = (assistant) => (assistant === 'claude' ? deps.claudeBin() : deps.binOf(assistant));

// ------------------------------------------------------------ records

let data = null;
function load() {
  if (data) return data;
  try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { data = null; }
  if (!data || !Array.isArray(data.workers)) data = { v: 1, workers: [] };
  // The untested versions the board said once (`claude@2.1.333`), never said again.
  if (!Array.isArray(data.told)) data.told = [];
  // What a start under way kept in memory never outlives the hub that started it.
  for (const w of data.workers) { delete w.reviving; delete w.waking; }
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
/** The live worker of a piece of work, else null (one that handed off is over, its pane still open or not). */
export function byWork(work) {
  const ws = load().workers.filter((w) => w.work === work && !w.endedAt && !w.handedOff);
  return ws[ws.length - 1] || null;
}
/** The worker on this session (its Claude Code session id, its Codex thread), the newest. */
export function bySession(session) {
  if (!session) return null;
  const ws = load().workers.filter((w) => w.session === session);
  return ws[ws.length - 1] || null;
}
/** Ends a worker: its pane closed (the runner ends, as when the person closes it). */
export async function end(rec, why = 'it ended') {
  if (!rec) return { ok: false };
  deps.log(`workers: "${rec.title}" in pane ${rec.pane} ends (${why})`);
  const r = await deps.closePane(rec.surfaceId || `ravenry:${rec.pane}`).catch((e) => ({ ok: false, err: e.message }));
  return r || { ok: false };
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

/** Whether its runner runs: its status not ended, and its process alive (else, with no pid, fresh: it beats every 2 s). */
export function alive(rec, st = statusOf(rec)) {
  if (!rec || !st || st.endedAt || st.state === 'ended' || st.state === 'failed') return false;
  if (Number.isInteger(st.pid) && st.pid > 0) { try { process.kill(st.pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
  return Date.now() - Date.parse(st.updatedAt || 0) < STALE_MS;
}

/** Whether its runner died by itself (killed, crashed): not ended by a signal (its pane closed) and its process gone. */
export function died(rec, st = statusOf(rec)) {
  if (!rec || !st || rec.endedAt || rec.handedOff || st.endedAt || st.state === 'ended' || st.state === 'failed') return false;
  return !alive(rec, st);
}

/**
 * Whether its runner was ended with the Mac, not by the person: a reboot, a
 * logout, ravenryd quitting. The runner tells them apart as it ends
 * (workerrun.mjs end: a SIGTERM that is not its pane closing, or its
 * daemon's socket gone when its pane's SIGHUP came); a pane the person
 * closed is `closed` and is never started again.
 */
export function systemEnded(rec, st = statusOf(rec)) {
  if (!rec || !st || rec.endedAt || rec.handedOff) return false;
  return !!st.endedAt && st.endedBy === 'system';
}

// ------------------------------------------------------------ the runner's socket

/** One request to a runner: resolves its answer, or { ok: false, error }. One that is starting is waited for (8 s). */
export async function ask(rec, q, timeoutMs = 5000) {
  let st = statusOf(rec);
  for (let i = 0; i < 80 && st && !st.sock && st.state === 'starting' && !st.pid; i++) { await new Promise((r) => setTimeout(r, 100)); st = statusOf(rec); }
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
 * From a conversation (server/talks.mjs): `resume` its session's id, so the
 * work goes on in it; `carry` the conversation in words, which go first when
 * that session does not open again (or none is given); `model` its model.
 */
export async function start({ work, project, projectName = null, title, cwd, prompt, bin, env = null, replaces = null, assistant = 'claude', model = null, resume = null, carry = null, rules = null }) {
  if (!NAMES[assistant]) return { ok: false, status: 400, error: `${assistant} does not run on cards.` };
  if (!bin) return { ok: false, status: 409, error: `${NAMES[assistant]} is not installed on this Mac, so it has nothing to run.` };
  // One worker per piece of work: one that runs, or has just started and has not written its status yet. A
  // hand-off's fresh worker (`replaces`: the one handing off) is the one exception, and the old one is over.
  const old = replaces ? get(replaces) : null;
  const live = byWork(work);
  if (live && live !== old) {
    const st = statusOf(live);
    if (alive(live, st) || (!st && Date.now() - Date.parse(live.startedAt) < 60000)) return { ok: false, status: 409, error: 'It runs on cards already.' };
  }
  const id = 'w' + crypto.randomBytes(5).toString('hex');
  // Claude Code's session id is the hub's to choose; a Codex thread's, an OpenCode session's and an ACP
  // conversation's are the assistant's (its runner writes it once started).
  const session = resume || (assistant === 'claude' ? crypto.randomUUID() : null);
  const rec = { ...(model ? { model } : {}), ...(rules && assistant === 'claude' ? { rules } : {}), id, work, project, projectName, title: String(title || '').slice(0, 200), cwd, session, assistant, bin, path: (env && env.PATH) || null, startedAt: new Date().toISOString(), pane: null, surfaceId: null, endedAt: null };
  const dir = dirOf(rec);
  const promptFile = path.join(dir, 'prompt.txt');
  try {
    assertDataWrite(dir);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(promptFile, String(prompt || ''), { mode: 0o600 });
    if (carry) fs.writeFileSync(path.join(dir, 'carry.txt'), String(carry), { mode: 0o600 });
  } catch (e) { return { ok: false, status: 500, error: `Its folder could not be written: ${e.message}` }; }
  const command = [process.execPath, RUNNER, '--dir', dir, ...(session ? ['--session', session] : []), ...(resume ? ['--resume', '--opened'] : []), ...(carry ? ['--carry', path.join(dir, 'carry.txt')] : []), ...assistantArgs(rec), '--prompt', promptFile, '--', bin];
  const made = await deps.openPane({ cwd, label: String(title || 'Worker').slice(0, 60), labels: labelsOf(rec), env: withKnobs(env), command });
  if (!made || !made.ok) return { ok: false, status: 502, error: `Its pane did not open: ${(made && (made.err || made.error)) || 'no daemon'}` };
  rec.surfaceId = made.surfaceId;
  rec.pane = paneId(made.surfaceId);
  load().workers.push(rec);
  if (old) { old.handedOff = rec.startedAt; rec.from = old.id; }
  data.workers = data.workers.slice(-50);
  save();
  deps.log(`workers: "${rec.title}" runs on cards in pane ${rec.pane}${assistant === 'claude' ? `, session ${session}` : `, ${NAMES[assistant]}`}`);
  deps.onChange();
  return { ok: true, ...rec };
}

// The runner's words for its assistant: Codex's name, and its models (the configured one known refused, the fallback).
function assistantArgs(rec) {
  // The model the person chose for its conversation, kept for each time it starts again.
  const own = rec.model ? ['--model', rec.model] : [];
  // What the person's Start allows (server/startedrules.mjs): the same each time it starts again.
  if (!rec.assistant || rec.assistant === 'claude') return rec.rules ? [...own, '--rules', JSON.stringify(rec.rules)] : own;
  const out = ['--assistant', rec.assistant, ...own];
  if (rec.assistant === 'codex') {
    const m = deps.codexModels() || {};
    if (m.model && !rec.model) out.push('--model', m.model);
    if (m.fallback) out.push('--fallback', m.fallback);
  }
  return out;
}

// The runner's own timings, when the hub was started with them (the tests: a turn quiet for seconds, not minutes):
// handed to its pane, whose environment is its daemon's.
const KNOBS = ['RAVENRY_WORKER_STUCK_MS', 'RAVENRY_WORKER_GOON_GRACE_MS', 'RAVENRY_WORKER_STOP_MS'];
function withKnobs(env) {
  const k = Object.fromEntries(KNOBS.filter((x) => process.env[x]).map((x) => [x, process.env[x]]));
  return Object.keys(k).length ? { ...(env || {}), ...k } : env;
}

const labelsOf = (rec) => ({ 'ravenry.role': 'worker', 'ravenry.work': String(rec.work).slice(0, 256), 'ravenry.session': rec.assistant || 'claude', 'ravenry.transport': 'stream', 'ravenry.worker': rec.id, ...(rec.project ? { 'ravenry.project': String(rec.project).slice(0, 256) } : {}) });

// ------------------------------------------------------------ a runner that died

/** Its deaths in the last ten minutes. */
const recentDeaths = (rec) => (rec.deaths || []).filter((t) => Date.now() - Date.parse(t) < DEATHS_MS);

/**
 * A runner that died, started again on the same session in a new pane (its
 * old one closed if it is still there): `prompt` its first words (the
 * person's, or RESTART_WORDS when it died mid-turn), `terminal` to start in
 * its terminal (Open in terminal). The rules allowed for the session go with it.
 */
export async function revive(rec, { prompt = null, terminal = false, why = 'it had stopped' } = {}) {
  if (!rec) return { ok: false, status: 404, error: 'No such worker.' };
  if (rec.reviving) return { ok: false, status: 409, error: 'It is starting again already.' };
  const old = statusOf(rec);
  if (alive(rec, old)) return { ok: true, already: true };
  const bin = rec.bin || binFor(rec.assistant || 'claude');
  if (!bin) return { ok: false, status: 409, error: `${nameOf(rec)} is not installed on this Mac, so it has nothing to run.` };
  rec.reviving = true;
  try {
    const dir = dirOf(rec);
    // Its session (a Codex thread once Codex named it): resumed; a Codex worker that died before it had one starts a new one.
    const session = rec.session || (old && old.session) || null;
    if (session) rec.session = session;
    const args = ['--dir', dir, ...(session ? ['--session', session, '--resume'] : []), ...assistantArgs(rec)];
    if (prompt) {
      const f = path.join(dir, 'prompt.txt');
      try { assertDataWrite(f); fs.writeFileSync(f, String(prompt), { mode: 0o600 }); args.push('--prompt', f); } catch (e) { return { ok: false, status: 500, error: `Its folder could not be written: ${e.message}` }; }
    }
    if (terminal) args.push('--terminal');
    const allowed = (old && Array.isArray(old.sessionRules) ? old.sessionRules : []).filter((x) => typeof x === 'string');
    if (allowed.length) args.push('--allowed', JSON.stringify(allowed));
    const oldSurface = rec.surfaceId;
    if (oldSurface) await deps.closePane(oldSurface).catch(() => null);
    // Until the new runner writes its own, its status says it starts (so a tick never takes the old one for a second death).
    try { const f = path.join(dir, 'status.json'); fs.writeFileSync(f + '.tmp', JSON.stringify({ v: 1, pid: null, state: 'starting', drive: terminal ? 'terminal' : 'cards', session: rec.session, sessionRules: allowed, cwd: rec.cwd, working: false, updatedAt: new Date().toISOString() }) + '\n', { mode: 0o600 }); fs.renameSync(f + '.tmp', f); } catch { /* the runner writes it */ }
    const made = await deps.openPane({ cwd: rec.cwd, label: String(rec.title || 'Worker').slice(0, 60), labels: { ...labelsOf(rec), 'ravenry.transport': terminal ? 'pty' : 'stream' }, env: withKnobs(rec.path ? { PATH: rec.path } : null), command: [process.execPath, RUNNER, ...args, '--', bin] });
    if (!made || !made.ok) return { ok: false, status: 502, error: `Its pane did not open: ${(made && (made.err || made.error)) || 'no daemon'}` };
    rec.surfaceId = made.surfaceId;
    rec.pane = paneId(made.surfaceId);
    rec.died = null;
    rec.endedBy = null;
    rec.revivedAt = new Date().toISOString();
    statusCache.delete(rec.id);
    lastDrive.delete(rec.id);
    save();
    deps.log(`workers: "${rec.title}" started again in pane ${rec.pane} on session ${rec.session} (${why})`);
    try { deps.moved(rec, oldSurface); } catch (e) { console.error('workers: moved:', e.message); }
    deps.onChange();
    return { ok: true, revived: true, surfaceId: rec.surfaceId, pane: rec.pane };
  } finally { rec.reviving = false; }
}

/** What the Desk says of a worker whose runner died and was not started again (three deaths), else null. */
function diedWords(rec) {
  if (!rec || !rec.died) return null;
  return recentDeaths(rec).length >= DEATHS ? `${nameOf(rec)} keeps stopping. Write to it to try again, or open its terminal.` : 'Its runner stopped. Write to it to start it again, or open its terminal.';
}

/**
 * A piece of work whose worker died and has no pane on the board: its
 * `stream` for the Desk (cards, the words of what happened), else null.
 */
export function streamOfWork(work) {
  const rec = byWork(work);
  if (rec && rec.endedBy === 'system' && !rec.died) return { worker: rec.id, work: rec.work, drive: 'cards', since: rec.startedAt, died: true, error: 'It stopped with the Mac. It goes on when Ravenry starts again, or when you write to it.', model: null, modelName: null };
  if (!rec || !rec.died) return null;
  return { worker: rec.id, work: rec.work, drive: 'cards', since: rec.startedAt, died: true, error: diedWords(rec), model: null, modelName: null };
}

// ------------------------------------------------------------ deliver

/**
 * Every line the hub gives a session, by kind (docs/WORKERS.md section 3,
 * step 3): the person's own words, and each line Ravenry sends for the
 * person. Each goes through deliver(): a worker on cards gets it through its
 * stream, any other session has it typed as today.
 */
export const KINDS = {
  person: 'the person\'s words',
  card: 'an answer nobody waited on',
  checker: 'the checker\'s line',
  handoff: 'the hand-off request',
  plan: 'a plan\'s words',
  talk: 'Talk\'s Start it',
  review: 'a review note',
  page: 'a page\'s button',
  filmstrip: 'a filmstrip',
  checks: 'where its checks are',
  program: 'a reply to a program',
};
/** A caller's `by` (who sends it, server/index.mjs sendMessage) as its line kind. */
export function kindOf(by) {
  const b = String(by || '');
  if (b === 'composer' || b === 'phone' || b === 'desk' || !b) return 'person';
  return KINDS[b] ? b : b === 'hand-off' ? 'handoff' : 'person';
}

/**
 * The one way a line reaches a session. A worker on cards: through its
 * stream (a runner that died is started again, the line its first words);
 * `fresh` makes it a turn of its own, never steered into a running one (the
 * hand-off request). Any other session, or a worker whose terminal is open:
 * `type()`, the caller's typing as today, and its answer; null when no
 * `type` is given. Each line is logged with its kind and its path.
 */
export async function deliver(surfaceId, text, { by = null, kind = null, type = null, fresh = false } = {}) {
  const k = KINDS[kind] ? kind : kindOf(by);
  const rec = byPane(surfaceId);
  const r = rec ? await toStream(rec, text, { by, kind: k, fresh }) : null;
  if (r) {
    if (r.ok) deps.log(`deliver: ${k} to ${surfaceId} through its stream (${r.delivered})`);
    return { ...r, kind: k };
  }
  if (!type) return null;
  const t = await type();
  // A session that was never a worker: its answer exactly as the typed path gives it.
  if (!rec) return t;
  if (t && t.ok) deps.log(`deliver: ${k} to ${surfaceId} typed into its terminal`);
  return t ? { ...t, via: t.via || 'typed', kind: k } : t;
}

// Through the runner's socket, or null when it is not a worker on cards now (its terminal is open: typed).
async function toStream(rec, text, { by, kind, fresh }) {
  const st = statusOf(rec);
  // Its runner died: the words start it again on the same session, and go first.
  if (died(rec, st) || systemEnded(rec, st)) {
    const r = await revive(rec, { prompt: String(text), why: kind === 'person' ? 'the person wrote to it' : `${KINDS[kind]} came` });
    return r.ok ? { ok: true, delivered: 'now', via: 'stream', restarted: true, sent: String(text) } : r;
  }
  if (!alive(rec, st)) return { ok: false, status: 409, gone: true, error: 'Its worker is not running, so nothing was sent.' };
  if (st.drive !== 'cards') return null;
  const r = await ask(rec, { op: 'say', text: String(text), by: kind === 'person' ? by : kind, kind, ...(fresh ? { fresh: true } : {}) });
  if (!r.ok) return { ok: false, status: 409, error: r.error || 'Its worker did not take it.' };
  return { ok: true, delivered: r.delivered || 'now', via: 'stream', sent: String(text), ...(r.steered ? { steered: true } : {}) };
}

/**
 * A line for a piece of work whose worker ran on cards (a plan's words,
 * Talk's Start it, the checker's line), whether its runner runs, died, or
 * ended with the Mac (a reboot): through its stream, started again when it
 * must be. Null when the piece of work has no such worker (the caller goes
 * on as today), or when its terminal is open (typed there by the caller).
 */
export async function deliverToWork(work, text, { by = null, kind = null, fresh = false } = {}) {
  const rec = lastOfWork(work);
  if (!rec) return null;
  const st = statusOf(rec);
  if (!(alive(rec, st) || died(rec, st) || systemEnded(rec, st))) return null;
  if (alive(rec, st) && st.drive !== 'cards') return null;
  return deliver(rec.surfaceId || `ravenry:${rec.pane}`, text, { by, kind, fresh });
}
/** The newest worker of a piece of work: its live one, else one a reboot ended (it goes on at the next start). */
function lastOfWork(work) {
  const live = byWork(work);
  if (live) return live;
  const ws = load().workers.filter((w) => w.work === work && !w.handedOff);
  const w = ws[ws.length - 1];
  return w && w.endedBy === 'system' ? w : null;
}

/** Whether new work for this assistant starts on cards: the person's setting (off until they turn it on). */
export function onCards(settings, assistant = 'claude') {
  const s = settings && settings.workerCards;
  return !!(s && typeof s === 'object' && s[assistant] === true);
}
/** The assistants that can run on cards now (step 3: Claude Code; step 4: Codex; step 5: OpenCode, Antigravity CLI),
 * for the setting's rows. */
export const CARD_ASSISTANTS = ['claude', 'codex', 'opencode', 'antigravity'];

/**
 * Stop (the steer picture A, Stop beside the box): its turn interrupted. With
 * `text`, Stop and say this: the words go at once after, as a new turn,
 * and a card it had open is withdrawn with the turn.
 */
export async function stop(rec, { text = null, by = null } = {}) {
  const st = statusOf(rec);
  if ((died(rec, st) || systemEnded(rec, st)) && text) return deliverRec(rec, text);
  if (!alive(rec, st)) return { ok: false, status: 409, error: 'Its worker is not running.' };
  if (st.drive !== 'cards') return { ok: false, status: 409, error: 'Its terminal is open: stop it there.' };
  const r = await ask(rec, { op: 'stop', ...(text ? { text: String(text) } : {}), by });
  if (!r.ok) return { ok: false, status: 409, error: r.error || 'Its worker did not take it.' };
  deps.log(`workers: "${rec.title}": ${text ? 'Stop and say this' : 'Stop'}${r.idle ? ' (no turn ran)' : ''}`);
  return { ok: true, ...(r.idle ? { idle: true } : {}), ...(text ? { sent: String(text) } : {}) };
}
const deliverRec = (rec, text) => deliver(rec.surfaceId || `ravenry:${rec.pane}`, text);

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
  s.stream = { worker: rec.id, work: rec.work, drive: st.drive, since: st.drive === 'terminal' ? st.takeoverAt : rec.startedAt, model: st.model || null, modelName: st.modelLabel || (st.model && modelName(st.model)) || null,
    // Mid-turn (the steer picture A): Send becomes Steer, Stop beside the box. Claude Code takes words into its turn,
    // Codex too (turn/steer), and OpenCode (prompt_async) and Antigravity CLI (a second session/prompt), measured.
    working: !!(st.working || st.state === 'asking'), steer: true, ...(st.request ? { asks: st.request.kind === 'question' ? 'question' : 'permission' } : {}),
    assistant: rec.assistant || 'claude',
    // Its plan's window, from its stream (Claude Code's rate_limit_event, Codex's rate limits), and its context.
    ...(usageOf(st.limit) ? { usage: usageOf(st.limit) } : {}),
    ...(st.context && st.context.window ? { context: { used: st.context.used || 0, window: st.context.window } } : {}),
    // The line over the box (the steer picture A): "It is running npm test."
    ...(st.working || st.state === 'asking' ? { line: boxLine(st) } : {}) };
  if (!s.sessionId) s.sessionId = st.session || rec.session;
  // Moved to its terminal because its stream changed (docs/WORKERS.md section 8): why, for the terminal row's words.
  if (st.drive === 'terminal' && st.fallback) s.stream.moved = { at: st.fallback.at, what: st.fallback.what, version: st.fallback.version || null };
  // In its own sign-in, in its pane: its session lives on (no screen of its own to read there), the Desk says so.
  if (st.drive === 'terminal' && st.signingIn) {
    s.stream.signingIn = true;
    s.live = true;
    // It is not back to the person with its last words: it waits on its sign-in, which its row says.
    s.st = { ...(s.st || {}), state: 'working', since: st.takeoverAt || null, reasons: ['its own sign-in runs in its pane'], source: 'stream' };
  }
  if (st.drive !== 'cards') return s;
  s.live = true;
  // What it said went wrong (a sign-in it lacks, a stop by itself), for the Desk to say in place of its Now line.
  if (st.error) s.stream.error = String(st.error).slice(0, 300);
  // Its tool by the name its assistant gives it: Codex runs a shell, not Bash (the runner keeps Claude Code's names).
  const tool = st.now && st.now.tool && rec.assistant === 'codex' ? CODEX_TOOLS[st.now.tool] || st.now.tool : st.now && st.now.tool;
  if (st.now && st.now.text) s.stream.now = { text: st.now.text, verb: st.now.verb || '', code: st.now.code || '', tool: tool || null, at: st.now.at || null, asks: !!st.now.asks, rest: !!st.now.rest };
  const prev = s.st || {};
  if (st.working || st.state === 'starting' || st.state === 'asking') {
    s.st = { ...prev, state: 'working', since: st.turnAt || prev.since || null, reasons: ['its stream says it works'], source: 'stream' };
  } else if (prev.state === 'working' || !prev.state || prev.state === 'none' || prev.state === 'unknown') {
    s.st = { ...prev, state: 'handback', since: st.turnEndAt || prev.since || null, reasons: ['its stream says the turn ended'], source: 'stream' };
  }
  return s;
}

const CODEX_TOOLS = { Bash: 'Shell', Read: 'Shell', Grep: 'Shell', Glob: 'Shell', Edit: 'File change', Write: 'File change', requestUserInput: 'Question' };

/** What it does now, in a sentence over the message box: "It is running npm test.", "It waits for your answer." */
export function boxLine(st) {
  if (st.request) return st.request.kind === 'question' ? 'It waits for your answer.' : 'It waits for you to allow it.';
  const n = st.now || {};
  if (n.tool && n.verb && !n.done) {
    const code = n.tool === 'Bash' ? String(n.code || '').split(/\s+/).filter((w) => w && !w.startsWith('-') && !/[|;&<>]/.test(w)).slice(0, 2).join(' ') : one(n.code, 60);
    return `It is ${n.verb.charAt(0).toLowerCase()}${n.verb.slice(1)}${code ? ` ${code}` : ''}.`;
  }
  return 'It is working.';
}

/** The Now line words of a stream session, as server/works.mjs nowLine reads them, or null. */
export function nowWords(s) {
  const n = s && s.stream && s.stream.drive === 'cards' && s.stream.now;
  if (!n) return null;
  return { text: n.text, from: 'stream', at: n.at || null, tool: n.tool || null, since: (s.st && s.st.since) || null };
}

// ------------------------------------------------------------ the calls page

/**
 * What it did, from its trace.jsonl (the runner's one shape), in the calls
 * page's shape (server/trace.mjs: { id, at, kind, arg, mono, res, cls, out,
 * end }), oldest first, and the person's answers and steers among them
 * (the trace picture A): kind `asked` ("Asked: npm test", res you allowed,
 * you refused, you answered) and `steer` ("You steered: ..."). Also its last
 * reply and the person's first words. Null when it has none.
 */
export function callsOf(rec, { limit = 300 } = {}) {
  if (!rec) return null;
  const f = path.join(dirOf(rec), 'trace.jsonl');
  let text = '';
  try { text = fs.readFileSync(f, 'utf8'); } catch { return null; }
  const cwd = (statusOf(rec) || {}).cwd || rec.cwd;
  const calls = [];
  const byId = new Map();
  const asks = new Map();
  let first = null, reply = null, said = [];
  // Its live log (the trace picture A, the Mac's right half): one line each, as its pane prints them.
  const log = [];
  const logOf = new Map(); // call id -> its log line
  const held = new Map(); // request -> the log line of the call it asks for, until it is answered
  let turnAt = 0; // where this turn's calls start (the last words that were not steered)
  const LOGK = { run: 'Run', read: 'Read', edit: 'Edit', search: 'Find', commit: 'Commit', agent: 'Agent', shot: 'Shot' };
  const outOf = (t) => { const ls = String(t || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n'); if (ls.length === 1 && !ls[0]) return null; const cut = (l) => (l.length > 240 ? l.slice(0, 237) + '...' : l); return ls.length <= 10 ? { lines: ls.map(cut), more: false, total: ls.length } : { lines: [...ls.slice(0, 4), '...', ...ls.slice(-5)].map(cut), more: true, total: ls.length }; };
  for (const line of text.split('\n')) {
    if (!line) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.k === 'you') {
      if (!first && !e.steer) first = { at: e.at, text: String(e.text || '').slice(0, 4000) };
      if (e.steer) calls.push({ id: `s${calls.length}`, at: e.at, kind: 'steer', arg: one(e.text, 300), mono: false, res: {}, cls: '', out: null });
      else turnAt = calls.length;
      // The person's words, or a line Ravenry sent for them (the checker's, a plan's, the hand-off request).
      const by = e.by && KINDS[e.by] && e.by !== 'person' && e.by !== 'card' ? e.by : null;
      log.push({ at: e.at, kind: by ? 'Sent' : 'You', text: e.steer ? `Steered: "${one(e.text, 400)}"` : one(e.text, 600), ...(by ? { by: KINDS[by] } : {}), cls: 'you' });
      said = [];
    } else if (e.k === 'call') {
      const c = traceCallOf(e.name, e.input || {}, cwd);
      const v = { id: e.id, at: e.at, kind: c.kind, arg: c.arg, mono: !!c.mono, res: { running: true }, cls: 'run', out: null };
      byId.set(e.id, v);
      calls.push(v);
      const l = { at: e.at, kind: LOGK[c.kind] || 'Run', text: one(c.arg, 400), mono: true, cls: c.kind === 'run' ? 'run' : 'read', running: true };
      logOf.set(e.id, l);
      log.push(l);
      said = [];
    } else if (e.k === 'result') {
      const v = byId.get(e.id);
      if (!v) continue;
      v.end = e.at;
      v.out = outOf(e.text);
      const lines = String(e.text || '').split('\n').filter((l) => l.trim());
      const m = /(\d+)\s+passed\b.*?(\d+)\s+failed/i.exec(e.text || '') || null;
      if (e.err) { v.res = m ? { failed: Number(m[2]) } : { failed: true }; v.cls = 'bad'; }
      else if (m && Number(m[2]) > 0) { v.res = { failed: Number(m[2]) }; v.cls = 'bad'; }
      else if (v.kind === 'run') { v.res = { text: 'ok' }; v.cls = 'ok'; }
      else if (v.kind === 'read') { v.res = { lines: lines.length }; v.cls = ''; }
      else { v.res = {}; v.cls = ''; }
      if (v.kind === 'run' && m && !e.err && Number(m[2]) === 0) { v.res = { passed: Number(m[1]) }; v.cls = 'ok'; }
      const l = logOf.get(e.id);
      if (l) {
        delete l.running;
        // A run's first line of output under it, green or red ("9 passed, 3 failed").
        const top = one(lines[0] || '', 300);
        if (v.kind === 'run' && top && !/^\(Bash completed with no output\)$/.test(top)) log.push({ at: e.at, kind: '', text: top, mono: true, cls: v.cls === 'bad' ? 'bad' : v.cls === 'ok' ? 'ok' : 'dim' });
        else if (e.err) log.push({ at: e.at, kind: '', text: top || 'it failed', mono: true, cls: 'bad' });
      }
    } else if (e.k === 'asks') {
      const v = { id: `a${calls.length}`, at: e.at, kind: 'asked', arg: e.tool === 'AskUserQuestion' ? one((e.questions || [])[0] || 'a question', 300) : one(e.code || e.tool, 300), mono: e.tool !== 'AskUserQuestion', res: { asking: true }, cls: 'you', out: null, question: e.tool === 'AskUserQuestion' };
      asks.set(e.request, v);
      // Asked before its call ran: its row goes just before that call's.
      const at = e.call ? calls.indexOf(byId.get(e.call)) : -1;
      if (at >= 0) calls.splice(at, 0, v); else calls.push(v);
      // In its log as its terminal reads: what it asks, your answer, then the call it asked for.
      const callLine = e.call ? logOf.get(e.call) : null;
      if (callLine && log.includes(callLine)) { log.splice(log.indexOf(callLine), 1); held.set(e.request, callLine); }
      log.push({ at: e.at, kind: 'Asks', text: v.question ? one(v.arg, 400) : `${e.tool} ${one(e.code || '', 400)}`.trim(), mono: !v.question, cls: 'asks' });
    } else if (e.k === 'answer') {
      const v = asks.get(e.request);
      if (!v) continue;
      v.end = e.at;
      // Its questions' answers one after another ("smoke, dev"); a permission's: allowed (once, for the session, edited) or refused.
      v.res = v.question && e.secret ? { secret: true } : v.question ? (e.allow === false ? { refused: true } : { answered: [v.res && typeof v.res.answered === 'string' ? v.res.answered : null, e.text ? one(e.text, 120) : null].filter(Boolean).join(', ') || true }) : e.allow ? { allowed: e.scope === 'session' ? 'session' : e.command ? 'edited' : 'once' } : { refused: true };
      v.cls = 'you';
      const from = e.by === 'phone' ? ', from the phone' : '';
      log.push({ at: e.at, kind: 'You', cls: 'you', text: v.question ? (e.allow === false ? `Did not answer${from}` : e.secret ? `Sent the secret${from}` : `Answered${from}: ${one(e.text || '', 200)}`)
        : e.allow ? (e.scope === 'session' ? `Allowed for this session${from}` : e.command ? `Allowed with your edit${from}: ${one(e.command, 200)}` : `Allowed once${from}`) : `Refused${from}${e.reason ? `: ${one(e.reason, 200)}` : ''}` });
      const callLine = held.get(e.request);
      if (callLine) { held.delete(e.request); log.push(callLine); }
    } else if (e.k === 'said') {
      said.push({ at: e.at, text: String(e.text || '') });
      log.push({ at: e.at, kind: 'Said', text: one(e.text, 600), cls: 'said' });
    } else if (e.k === 'stop') {
      log.push({ at: e.at, kind: 'Stop', text: e.then ? `Stopping the turn, then: "${one(e.then, 300)}"` : 'Stopping the turn.', cls: 'dim' });
    } else if (e.k === 'end') {
      for (const v of byId.values()) if (v.res && v.res.running) { v.res = { stopped: true }; v.cls = ''; }
      for (const l of logOf.values()) delete l.running;
      for (const l of held.values()) log.push(l);
      held.clear();
      for (const v of asks.values()) if (v.res && v.res.asking) { v.res = { withdrawn: true }; v.cls = ''; }
      if (said.length) reply = { at: said[said.length - 1].at, text: said.map((x) => x.text).join('\n\n').slice(0, 16 * 1024) };
      said = [];
    }
  }
  // This turn: the calls since its last words that were not steered (the trace picture A, "this turn · 6 calls").
  const turn = calls.slice(turnAt);
  return { calls: calls.slice(-Math.max(1, Math.min(2000, Number(limit) || 300))), first, reply, more: calls.length > limit, turn: turn.slice(-200), turnCalls: turn.filter((c) => c.kind !== 'steer' && c.kind !== 'asked').length, log: log.slice(-300) };
}

/**
 * What a worker's trace says since `pos` (a byte in its trace.jsonl): { entries, pos }. Its file is renamed once it is
 * large (workerrun.mjs journal): what was left of the one before is read first.
 */
export function traceSince(rec, pos = 0) {
  const f = path.join(dirOf(rec), 'trace.jsonl');
  const read = (file, from) => {
    let fd;
    try { fd = fs.openSync(file, 'r'); } catch { return { text: '', size: 0 }; }
    try {
      const size = fs.fstatSync(fd).size;
      const b = Buffer.alloc(Math.max(0, size - from));
      if (b.length) fs.readSync(fd, b, 0, b.length, from);
      return { text: b.toString('utf8'), size };
    } finally { fs.closeSync(fd); }
  };
  let size = 0;
  try { size = fs.statSync(f).size; } catch { return { entries: [], pos }; }
  if (size === pos) return { entries: [], pos };
  let text = '';
  if (size < pos) { text = read(f.replace(/\.jsonl$/, '.1.jsonl'), pos).text; pos = 0; }
  const now = read(f, pos);
  // A line half written is read whole next time.
  const end = now.text.lastIndexOf('\n') + 1;
  text += now.text.slice(0, end);
  const entries = [];
  for (const l of text.split('\n')) if (l) { try { entries.push(JSON.parse(l)); } catch { /* not a line */ } }
  return { entries, pos: pos + Buffer.byteLength(now.text.slice(0, end)) };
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

/**
 * The card its own question becomes (docs/WORKERS.md section 3): kind `ask`,
 * held by the hub, one per question and one at a time (the first not
 * answered yet), its options as buttons, its own words allowed (as its
 * terminal allows them). Null when every question has its answer.
 */
export function questionCardOf(rec, st) {
  const r = st.request;
  const qs = r.questions || [];
  const i = qs.findIndex((q) => !(r.answers && r.answers[q.key || q.question] != null));
  if (i < 0) return null;
  const q = qs[i];
  const id = cardId(rec.id, `${r.id}#${i}`, r.at);
  // Options with previews (AskUserQuestion's `preview`): a pick card, each option a variant drawn from its preview
  // (a picture or a page it names, else its words on a page), as `ravenry pick` shows them.
  const variants = q.options.some((o) => o.preview) ? previewVariants(rec, id, q) : null;
  // Codex's question that asks for a secret (isSecret): ravenry's secret card, its value to Codex and nowhere else.
  const secret = !!q.secret;
  return {
    id, kind: secret ? 'secret' : variants ? 'pick' : 'ask', state: 'open',
    ...(variants && !secret ? { variants } : {}),
    ...(secret ? { secret: { to: 'worker' } } : {}),
    title: one(q.question, 2000), ...(secret ? {} : { options: q.options.map((o) => o.label).filter(Boolean), free_text: q.other !== false }),
    pane: rec.pane, assistant: rec.assistant || 'claude', created_at: r.at || new Date().toISOString(), cwd: st.cwd || rec.cwd || null,
    question: {
      request: r.id, worker: rec.id, index: i, count: qs.length, header: q.header || null, multi: !!q.multi,
      options: q.options.map((o) => ({ label: o.label, ...(o.description ? { description: o.description } : {}) })),
      model: st.modelLabel || (st.model && modelName(st.model)) || st.model || null,
      // Codex's MCP server that asks through it (mcpServer/elicitation/request).
      ...(r.mcp && r.mcp.server ? { from: r.mcp.server } : {}),
    },
  };
}

const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const PICTURE = /\.(png|jpe?g|gif|webp)$/i;
/**
 * A question's options as a pick's variants: a preview that names a picture
 * or a page on this Mac (an absolute path that is there) is that file; any
 * other preview is its words, set on a page of its own in the worker's
 * folder (previews/<card>-<n>.html), drawn as the pick draws a page. Two
 * to four, as a pick shows them.
 */
export function previewVariants(rec, cardIdOf, q) {
  const dir = path.join(dirOf(rec), 'previews');
  const out = [];
  for (const [n, o] of q.options.slice(0, 4).entries()) {
    const pv = typeof o.preview === 'string' ? o.preview.trim() : '';
    const file = pv && !pv.includes('\n') && path.isAbsolute(pv) && (PICTURE.test(pv) || /\.html?$/i.test(pv)) && fs.existsSync(pv) ? pv : null;
    let at = file;
    if (!at) {
      at = path.join(dir, `${cardIdOf}-${n}.html`);
      const words = pv || o.description || o.label;
      try {
        assertDataWrite(at);
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        if (!fs.existsSync(at)) fs.writeFileSync(at, previewPage(o.label, words), { mode: 0o600 });
      } catch { /* the pick says it could not be kept */ }
    }
    out.push({ label: o.label, path: at, type: file && PICTURE.test(file) ? 'image' : 'html', ...(o.description ? { description: o.description } : {}) });
  }
  return out.length >= 2 ? out : null;
}
// An option's preview as a page: its words as written (a sketch, a layout, code), light on dark, nothing loaded. A
// pick shows a page as a tile, the top 1024 x 640 CSS pixels of it (pagepicture.mjs): the words are set as large as
// fits that box whole (by their longest line and their number of lines) and centred in it, so the preview fills its
// tile and reads there, kept clear of the top and bottom a wider tile crops (the Mac's); the option's name is on its
// row, not on the page.
export function previewFont(words) {
  const lines = String(words).replace(/\t/g, '  ').replace(/\n+$/, '').split('\n');
  const cols = Math.max(1, ...lines.map((l) => [...l].length));
  return Math.max(16, Math.min(140, Math.floor(Math.min((1024 - 72) / (cols * 0.62), (640 - 136) / (lines.length * 1.25)))));
}
function previewPage(label, words) {
  const text = String(words).replace(/\t/g, '  ').replace(/\n+$/, '');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=1024"><title>${esc(label)}</title>
<style>html,body{margin:0;background:#16161a;color:#e8e8ea}body{min-height:640px;display:flex;align-items:center;justify-content:center;padding:68px 36px;box-sizing:border-box}
pre{margin:0;font:${previewFont(text)}px/1.25 ui-monospace,Menlo,monospace;white-space:pre-wrap;word-break:break-word}</style></head>
<body><pre>${esc(text)}</pre></body></html>
`;
}

/** The card a permission request becomes (kind `permission`, held by the hub). */
export function cardOf(rec, st) {
  const r = st.request;
  if (r.kind === 'question') return questionCardOf(rec, st);
  // A request Ravenry cannot show (Codex's MCP form it cannot map): a call to answer it in its terminal, or decline.
  if (r.kind === 'call') return callCard(rec, st, { type: 'mcp', at: r.at, key: r.id, request: r.id, ...(r.call || {}) });
  const k = callOf(r.tool, r.input, st.cwd || rec.cwd);
  const codex = r.transport === 'codex';
  // Codex, OpenCode, ACP: no Edit (each runs a command as it asked), "for this session" only where the request
  // offers it (the runner names what it covers: `offer`).
  const other = !!r.transport;
  const rules = other ? [] : sessionRulesOf(r);
  const rule = rules[0] || null;
  const input = r.input || {};
  const what = r.tool === 'Bash' ? one(input.command, 2000) : r.tool === 'Permissions' ? one(r.reason || 'more access', 300) : k.code || r.tool;
  // Codex's "for this session" (acceptForSession) only when its request offers it: this command, or its file changes.
  const codexSession = codex && r.decisions && r.decisions.session ? (r.tool === 'Bash' ? { tool: 'Bash', rule: one(input.command, 400) } : r.tool === 'Permissions' ? { tool: 'Permissions', rule: null, what: 'extra access' } : { tool: 'Edit', rule: null, what: 'file changes' }) : null;
  return {
    id: cardId(rec.id, r.id, r.at), kind: 'permission', state: 'open',
    // With no words of its own, what it asks for as a request says it ("Run npm test", "Write notes.txt"), never as if it ran.
    title: one(r.description || (r.tool === 'Permissions' ? what : `${asked(k.verb)} ${k.code}`), 200),
    pane: rec.pane, assistant: rec.assistant || 'claude', created_at: r.at || new Date().toISOString(),
    cwd: st.cwd || rec.cwd || null, command: what,
    permission: {
      request: r.id, worker: rec.id, tool: r.tool, display: r.display || r.tool,
      verb: k.verb, code: k.code,
      ...(r.tool === 'Bash' ? { command: one(input.command, 4000) } : {}),
      ...(input.file_path ? { file: String(input.file_path) } : {}),
      ...(other && Number.isFinite(input.plus) ? { plus: input.plus, minus: input.minus || 0 } : {}),
      ...(r.blocked ? { blocked: String(r.blocked) } : {}),
      ...(r.reason ? { reason: one(typeof r.reason === 'string' ? r.reason : JSON.stringify(r.reason), 300) } : {}),
      session: codex ? codexSession : other ? r.offer || null : rule ? { tool: rule.toolName, rule: rule.ruleContent || null } : null,
      // Edit, then allow: only where the edit is really run (Claude Code's updatedInput), never on the others.
      edit: !other && r.tool === 'Bash',
      // Its model as people say it ("Opus 5.5", "Gemini 4 Hydrogen"), from its stream.
      model: st.modelLabel || (st.model && modelName(st.model)) || st.model || null,
    },
  };
}

// ------------------------------------------------------------ its failure calls (docs/WORKERS.md section 8)

/** A failure call's card (kind `call`, held by the hub): its words from cpwords callWords, its id from what and when. */
function callCard(rec, st, { type, at, key = null, ...data }) {
  const cp = {
    id: cardId(rec.id, key || `call:${type}`, at), kind: 'call', state: 'open', title: '', pane: rec.pane, assistant: rec.assistant || 'claude',
    created_at: at || new Date().toISOString(), cwd: st.cwd || rec.cwd || null,
    call: { type, worker: rec.id, at, version: st.version || null, model: st.modelLabel || (st.model && modelName(st.model)) || st.model || null, ...data },
  };
  // Its title as the board, the sidebar and the alert say it: the call's own, its reset as a time left out.
  cp.title = one(callWords(cp).title.replace(/ until \{reset\}/, '').replace(/\{reset\}/g, 'its reset'), 200);
  return cp;
}

/** Whether the board said this untested version once already. */
const toldOf = (assistant, version) => load().told.includes(`${assistant}@${version}`);

/**
 * The failure calls a worker's status asks for now (docs/WORKERS.md section 8, phase 3 step 6), each a card:
 * a turn gone quiet (stuck), its plan's limit reached, its sign-in gone, its stream changed (it moved to its
 * terminal), its version not tried (said once).
 */
export function troubleOf(rec, st) {
  if (!rec || !st) return [];
  const out = [];
  const cards = st.drive === 'cards';
  if (cards && st.stuck) out.push(callCard(rec, st, { type: 'stuck', at: st.stuck.at, since: st.stuck.since, mins: st.stuck.mins, waitMins: st.stuck.waitMins || null, last: st.stuck.last ? st.stuck.last.text : null }));
  if (st.limitHit && !st.limitHit.chosen) out.push(callCard(rec, st, { type: 'limit', at: st.limitHit.at, resetsAt: st.limitHit.resetsAt || null, window: st.limitHit.window || null, words: st.limitHit.words || null, retrying: !!st.limitHit.retrying }));
  if (st.signIn && !st.signIn.chosen && !st.signingIn) out.push(callCard(rec, st, { type: 'signin', at: st.signIn.at, words: st.signIn.words || null, command: st.signIn.command || null }));
  if (st.drive === 'terminal' && st.fallback && !st.fallback.seen) out.push(callCard(rec, st, { type: 'fallback', at: st.fallback.at, what: st.fallback.what, version: st.fallback.version || st.version || null }));
  const c = st.compat;
  if (c && c.status === 'untested' && c.version && !toldOf(rec.assistant || 'claude', c.version)) out.push(callCard(rec, st, { type: 'untested', at: rec.startedAt, key: `call:untested:${c.version}`, version: c.version, tested: c.tested || null, older: c.newer === false }));
  return out;
}

const WHY_OVER = { stuck: 'it is moving again', limit: 'its limit is over', signin: 'it is signed in again', fallback: 'it is back on cards', untested: 'it was said', mcp: 'it was answered or withdrawn in its terminal' };

const asked = (verb) => String(verb || '').replace(/^Running\b/, 'Run').replace(/^Writing\b/, 'Write').replace(/^Editing\b/, 'Edit').replace(/^Reading\b/, 'Read').replace(/^Searching\b/, 'Search');

const open = new Map(); // worker id -> the card id open for it
const openCalls = new Map(); // worker id -> Map(card id -> its type), its failure calls open
const told = new Set(); // `${worker} ${session} ${pane}` the board was told of

/**
 * The board learns a session from its hooks' events. A worker's session is
 * told by its stream instead (its runner names it), so a worker of an
 * assistant whose Ravenry hooks are not installed (OpenCode's plugin,
 * Antigravity CLI's hook group) is on the board all the same: its
 * SessionStart, in its pane, as its hook would have said it.
 */
function tellBoard(rec, st) {
  const sid = st && st.session;
  // In its own sign-in (docs/WORKERS.md section 8) its process ended (its hooks said SessionEnd) and none of its
  // own runs in the pane: the board is told again that the session is there, once per sign-in.
  const again = st && st.signingIn ? ` signin ${st.takeoverAt || ''}` : '';
  const key = `${rec.id} ${sid} ${rec.pane}${again}`;
  if (!sid || !rec.pane || told.has(key)) return;
  const kind = rec.assistant || 'claude';
  const ok = events.ingest({ at: again ? new Date().toISOString() : rec.revivedAt || rec.startedAt || new Date().toISOString(), event: 'SessionStart', session_id: sid, assistant: kind, cwd: st.cwd || rec.cwd || undefined, terminal: 'ravenry', terminal_id: rec.pane, pane: rec.pane, source: 'worker', ...(st.model ? { model: st.model } : {}), ...(kind === 'codex' && st.rollout ? { transcript_path: st.rollout } : {}) });
  if (ok) told.add(key);
}
let lastDrive = new Map(); // worker id -> drive seen last
let lastTurn = new Map(); // worker id -> the end of its turn seen last ('' none yet)
let cardsSeen = false;

/** A worker's failure calls made to match `want` (cards), the others closed with `why` (or the type's own reason). */
function syncCalls(rec, want, why = null) {
  let changed = false;
  const had = openCalls.get(rec.id) || new Map();
  const ids = new Set(want.map((c) => c.id));
  for (const [id, type] of had) {
    if (ids.has(id)) continue;
    const cp = checkpoints.get(id);
    if (cp && cp.state === 'open') { checkpoints.takeHub({ ...cp, state: 'cancelled', reason: why || WHY_OVER[type] || 'it is over', closed_at: new Date().toISOString() }); changed = true; }
    had.delete(id);
  }
  for (const c of want) {
    const cur = checkpoints.get(c.id);
    if (!cur || cur.state === 'lost') {
      if (checkpoints.takeHub(c)) {
        deps.log(`workers: "${rec.title}": a call, ${c.call.type}${c.call.type === 'untested' ? ` (${nameOf(rec)} ${c.call.version})` : ''}`);
        // The untested note is said on the board, quietly: never an alert.
        if (c.call.type !== 'untested') { try { deps.alert(checkpoints.get(c.id), rec); } catch (e) { console.error('workers: alert:', e.message); } }
      }
      changed = true;
    }
    if (!cur || cur.state === 'open' || cur.state === 'lost') had.set(c.id, c.call.type);
  }
  if (had.size) openCalls.set(rec.id, had); else openCalls.delete(rec.id);
  return changed;
}

/** Each tick: every worker's status, its card opened or closed, its pane's label. */
export async function poll() {
  const ws = load().workers;
  let changed = false;
  // Cards a hub restart left in the store with no runner behind them are found again here.
  if (!cardsSeen) {
    cardsSeen = true;
    for (const cp of checkpoints.list()) {
      if (cp.daemon !== HELD_BY) continue;
      // A failure call (not a request's): kept with the worker's others.
      if (cp.kind === 'call' && cp.call && cp.call.worker && !cp.call.request) { if (!openCalls.has(cp.call.worker)) openCalls.set(cp.call.worker, new Map()); openCalls.get(cp.call.worker).set(cp.id, cp.call.type); continue; }
      const w = (cp.permission && cp.permission.worker) || (cp.question && cp.question.worker) || (cp.call && cp.call.worker);
      if (w) open.set(w, cp.id);
    }
  }
  for (const rec of ws) {
    if (rec.endedAt && !open.has(rec.id) && !openCalls.has(rec.id)) continue;
    const st = statusOf(rec);
    const up = alive(rec, st);
    // A Codex thread (an OpenCode session, an ACP conversation) is named by its assistant once started: kept, so a
    // revive and Open in terminal resume it.
    if (st && st.session && rec.session !== st.session && ((rec.assistant && rec.assistant !== 'claude') || !rec.session)) { rec.session = st.session; changed = true; }
    if (!up && systemEnded(rec, st)) {
      // Ended with the Mac (a reboot, a logout, ravenryd quitting): it goes on at the next start, once a daemon
      // started after it ended answers; never while the Mac is still going down.
      if (rec.endedBy !== 'system') { rec.endedBy = 'system'; changed = true; deps.log(`workers: "${rec.title}" in pane ${rec.pane} ended with the Mac (${st.endSignal || 'a signal'}); it goes on at the next start`); }
      if (!rec.reviving && !rec.waking) {
        const since = await deps.daemonSince().catch(() => null);
        if (since && Date.parse(since) > Date.parse(st.endedAt)) {
          rec.waking = true;
          const mid = !!(st.working || st.request || st.state === 'working' || st.state === 'asking');
          revive(rec, { prompt: mid ? RESTART_WORDS : null, why: 'the Mac started again' }).catch((e) => console.error('workers: revive:', e.message)).finally(() => { rec.waking = false; });
        }
      }
    } else if (!up && !rec.endedAt && st && (st.endedAt || st.state === 'ended' || st.state === 'failed')) {
      rec.endedAt = st.endedAt || new Date().toISOString();
      rec.endedBy = st.endedBy || (st.state === 'failed' ? 'failed' : 'closed');
      changed = true;
      // Its stream told the board the session started (tellBoard); its end is said the same way, so a session whose
      // worker is gone is never left on the board as one back to the person (its pane closed, its process killed
      // before its own hook could say so).
      const sid = rec.session || st.session;
      if (sid) events.ingest({ at: rec.endedAt, event: 'SessionEnd', session_id: sid, assistant: rec.assistant || 'claude', terminal: 'ravenry', terminal_id: rec.pane, pane: rec.pane, reason: 'its worker ended', source: 'worker' });
      deps.log(`workers: "${rec.title}" in pane ${rec.pane} ended${rec.endedBy === 'closed' ? ', its pane closed' : ''}${st.error ? ` (${st.error})` : ''}`);
    } else if (!up && !rec.endedAt && st && !rec.died && !rec.reviving && !rec.handedOff) {
      // Its runner died (killed, crashed): started again on its session, unless it keeps dying.
      rec.died = new Date().toISOString();
      rec.deaths = [...recentDeaths(rec), rec.died];
      changed = true;
      const mid = !!(st.working || st.request || st.state === 'working' || st.state === 'asking');
      deps.log(`workers: "${rec.title}" in pane ${rec.pane}: its runner died${mid ? ' mid-turn' : ''} (${rec.deaths.length} in ten minutes)`);
      if (rec.deaths.length < DEATHS) revive(rec, { prompt: mid ? RESTART_WORDS : null, why: mid ? 'it died mid-turn' : 'it died' }).catch((e) => console.error('workers: revive:', e.message));
    }
    if (up) tellBoard(rec, st);
    const want = up && st.drive === 'cards' && st.request ? cardOf(rec, st) : null;
    const had = open.get(rec.id) || null;
    if (had && (!want || want.id !== had)) {
      const cp = checkpoints.get(had);
      if (cp && cp.state === 'open') {
        const stopped = st && st.stoppedAt && Date.now() - Date.parse(st.stoppedAt) < 60000;
        const why = !up ? 'its worker stopped' : st.drive === 'terminal' ? 'you took it over in its terminal' : stopped ? 'the turn was stopped' : 'it was answered or withdrawn in its terminal';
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
    // Its failure calls: each one the status asks for is a card (alerted once, but the untested note), each one it
    // no longer asks for is withdrawn with why.
    if (syncCalls(rec, up ? troubleOf(rec, st) : [], up ? null : 'its worker stopped')) changed = true;
    // A turn on cards that ended (never one ended before the hub saw it): the hub's turn-end work (the hand-off at
    // the context line, docs/WORKERS.md section 7), as a Stop hook would do it in a terminal.
    if (up && st.drive === 'cards') {
      const was = lastTurn.get(rec.id);
      if (was === undefined) lastTurn.set(rec.id, st.turnEndAt || '');
      else if (st.turnEndAt && was !== st.turnEndAt && !st.working && !st.request) {
        lastTurn.set(rec.id, st.turnEndAt);
        try { deps.turnEnded(rec, st); } catch (e) { console.error('workers: turn ended:', e.message); }
      }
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
  if (cp && (cp.kind === 'ask' || cp.kind === 'pick' || cp.kind === 'secret') && cp.question) return answerQuestion(cp, params, fail);
  if (cp && cp.kind === 'call' && cp.call) return answerCall(cp, params, fail);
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

// Its own question's card: an option (choice), the person's words (text), or none (decline, its reason).
async function answerQuestion(cp, params, fail) {
  const qd = cp.question;
  const rec = get(qd.worker);
  const st = statusOf(rec);
  if (!rec || !alive(rec, st) || !st.request || st.request.id !== qd.request) fail('not_found', 'It was answered or withdrawn already.');
  let q;
  let said = null;
  if (params.decline) q = { op: 'answer', request: qd.request, allow: false, ...(params.reason ? { message: String(params.reason).slice(0, 2000) } : {}), by: params.by || null };
  else if (cp.kind === 'secret') {
    // Its secret: to its worker, and nowhere else (never logged, never in the card's answer).
    if (typeof params.secret !== 'string' || !params.secret) fail('bad_request', 'Type the secret.');
    q = { op: 'answer', request: qd.request, question: qd.index, answer: params.secret, by: params.by || null };
  } else {
    // A pick's variant is its option (the person's note on it after it), as its terminal takes the option's label.
    const pk = params.pick && typeof params.pick.label === 'string' ? params.pick : null;
    // An option by its own words, as the worker gave them (the card shows them without "(Recommended)").
    const own = (st.request.questions || [])[qd.index];
    const ownLabel = params.choice != null && own && Array.isArray(own.options) && own.options[params.choice] ? own.options[params.choice].label : null;
    said = pk ? (pk.note ? `${pk.label}. ${String(pk.note).trim()}` : pk.label) : params.choice != null ? ownLabel || (cp.options || [])[params.choice] : params.text != null ? String(params.text).trim() : null;
    if (pk && !(cp.variants || []).some((v) => v.label === pk.label)) fail('bad_request', 'It has no such option.');
    if (said == null || said === '') fail('bad_request', params.choice != null ? 'It has no such option.' : 'Say an answer.');
    q = { op: 'answer', request: qd.request, question: qd.index, answer: said, by: params.by || null };
  }
  const r = await ask(rec, q);
  if (!r.ok) fail('not_found', r.error || 'Its worker did not take the answer.');
  const at = new Date().toISOString();
  if (!r.more) open.delete(rec.id);
  deps.log(`workers: "${rec.title}": its question ${params.decline ? 'not answered' : 'answered'} (${params.by || 'someone'})${r.more ? `, ${r.more} more to answer` : ''}`);
  return {
    checkpoint: {
      ...cp, state: params.decline ? 'declined' : 'answered', closed_at: at,
      answer: { at, ...(params.decline ? { declined: true } : cp.kind === 'secret' ? { delivered: true } : params.pick ? { pick: { label: params.pick.label, ...(params.pick.note ? { note: String(params.pick.note) } : {}) } } : params.choice != null ? { choice: params.choice, option: said } : { text: said }), ...(params.reason ? { reason: String(params.reason) } : {}), ...(params.by ? { by: params.by } : {}) },
    },
  };
}

/**
 * A person's answer to a failure call (`act`, one of its own answers): Stop, Wait, Open in terminal (and Open its
 * terminal), Go on at its reset, Try again, Open its terminal to sign in, Try cards again, Decline, OK. The card closes
 * with what was chosen; the runner (or the hub, for the untested note) does it.
 */
async function answerCall(cp, params, fail) {
  const c = cp.call;
  const rec = get(c.worker);
  const st = statusOf(rec);
  const act = params.act;
  if (!act || !callActs(cp).includes(act)) fail('bad_request', 'It has no such answer.');
  if (!rec) fail('not_found', 'Its worker is gone.');
  let r = { ok: true };
  // The untested note, answered either way, is said: never again for that version.
  if (c.type === 'untested') {
    const k = `${rec.assistant || 'claude'}@${c.version}`;
    if (!load().told.includes(k)) { data.told = [...data.told, k].slice(-100); save(); }
  }
  if (act === 'dismiss' && c.type === 'untested') {
    // said, above
  } else if (!alive(rec, st) && act !== 'terminal' && act !== 'show' && act !== 'dismiss') fail('not_found', 'Its worker is not running.');
  else if (c.request) {
    // A request it holds open (Codex's MCP form): answered on it, then its terminal when asked.
    if (!st.request || st.request.id !== c.request) fail('not_found', 'It was answered or withdrawn already.');
    r = await ask(rec, { op: 'answer', request: c.request, act, by: params.by || null });
  } else if (act === 'stop') r = await stop(rec, { by: params.by || null });
  else if (act === 'terminal') r = await takeover(rec);
  else if (act === 'cards') r = await handback(rec);
  else if (act === 'wait' || act === 'goon' || act === 'retry' || act === 'signin') r = await ask(rec, { op: act });
  else if (act === 'dismiss' || act === 'show') r = alive(rec, st) ? await ask(rec, { op: 'dismiss', type: c.type }) : { ok: true };
  if (!r || !r.ok) fail(r && r.status === 409 ? 'not_found' : 'bad_request', (r && r.error) || 'Its worker did not take it.');
  const at = new Date().toISOString();
  const had = openCalls.get(rec.id);
  if (had) had.delete(cp.id);
  if (c.request) open.delete(rec.id);
  deps.log(`workers: "${rec.title}": its ${c.type} call answered: ${act} (${params.by || 'someone'})`);
  return { checkpoint: { ...cp, state: 'answered', closed_at: at, answer: { at, act, ...(params.by ? { by: params.by } : {}) } } };
}

// ------------------------------------------------------------ Open in terminal, Back to cards

/** Open in terminal: the stream process ends, the real claude TUI runs in the same pane on the same session. */
export async function takeover(rec) {
  const st = statusOf(rec);
  // Its runner died, or ended with the Mac: it starts again, in its terminal, on the same session.
  if (died(rec, st) || systemEnded(rec, st)) { const r = await revive(rec, { terminal: true, why: 'Open in terminal' }); return r.ok ? { ok: true } : r; }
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
export function _reset() { data = null; statusCache.clear(); open.clear(); openCalls.clear(); told.clear(); lastDrive = new Map(); lastTurn = new Map(); cardsSeen = false; }
