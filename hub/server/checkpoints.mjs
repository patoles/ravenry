// Checkpoints (PROTOCOL.md section 4): an agent waits for a person. Each
// ravenryd holds its own; the hub follows every daemon it reaches, this
// machine's and the remote ones (server/ravenryd.mjs), keeps them here for
// the board, the app and the phone, alerts the phone when one opens
// (server/alerts.mjs), and passes a person's answer back to the daemon
// that holds it.
//
// A secret a person types goes through answer() to the daemon and nowhere
// else: it is never kept here, written to checkpoints.json, put in the
// board's state, an alert or a log line. The daemon's Checkpoint never
// holds one either (its answer says only `delivered`).
//
// <RAVENRY_HOME>/checkpoints.json keeps the last closed ones, for the
// board's history; the open ones come back from the daemons' own lists
// when the hub restarts.

import fs from 'node:fs';
import path from 'node:path';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';
import { readMark } from './recommend.mjs';

export const FILE = path.join(RAVENRY_HOME, 'checkpoints.json');
const KEEP_CLOSED = 100;
// lost: the daemon that held it went away while it was open (dropDaemon); it opens again if that daemon lists it again.
const FINAL = new Set(['answered', 'declined', 'cancelled', 'expired', 'lost']);
// permission: a worker's own permission request (docs/WORKERS.md section 3),
// held by the hub, never a daemon (takeHub, server/workers.mjs); call: a
// worker's failure (section 8: stuck, its limit, its sign-in, its stream
// changed, its version untested, a form it cannot show), answered by `act`.
const KINDS = new Set(['ask', 'approve', 'secret', 'drive', 'pick', 'permission', 'call']);
// How long a drive grant lasts (checkpoint.answer `allow`): this input,
// or the rest of the asking agent's session.
const ALLOW = new Set(['once', 'session']);
// What the person's own words on a card may be (an ask's or a pick's words, a pick's note): a long text pasted whole
// (2026-12-06: they were cut or refused at 4,000 characters, as Talk's and a session chat's were before 2026-12-04).
// 200 KB, the most a session takes from a chat (SAY_MAX, server/index.mjs): an answer nobody waited on is typed into
// the asking session as a message is (server/cardanswer.mjs), and ravenryd takes as much (maxAnswerText).
export const ANSWER_MAX = 200 * 1024;
export const MAX_NOTE = ANSWER_MAX;
/** Words past ANSWER_MAX, said plainly: `n` their size in bytes (none: the cap alone). */
export const tooLong = (n) => `That is longer than a card takes: ${ANSWER_MAX / 1024} KB at most${n ? `, and this is ${Math.ceil(n / 1024)} KB` : ''}.`;

// id -> checkpoint (the daemon's object) plus { machine, daemon }
let byId = null;
let seen = null; // ids alerted or known closed, so a re-listed one does not alert again

function load() {
  if (byId) return;
  byId = new Map();
  seen = new Set();
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const cp of Array.isArray(j.closed) ? j.closed : []) if (cp && cp.id) { byId.set(cp.id, cp); seen.add(cp.id); }
    for (const id of Array.isArray(j.seen) ? j.seen : []) seen.add(id);
  } catch { /* none yet */ }
}

function save() {
  const closed = [...byId.values()].filter((c) => FINAL.has(c.state)).sort((a, b) => (a.closed_at || '') < (b.closed_at || '') ? -1 : 1).slice(-KEEP_CLOSED);
  const open = [...byId.values()].filter((c) => !FINAL.has(c.state)).map((c) => c.id);
  try {
    assertDataWrite(FILE);
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ closed: closed.map(clean), seen: open }, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('checkpoints:', e.message); }
}

// Only the fields the protocol defines, so nothing else a daemon might send
// is ever stored or shown.
// `delivered` is the hub's own (deliver): how a card nobody waited on
// reached its session.
const FIELDS = ['id', 'kind', 'state', 'title', 'pane', 'assistant', 'options', 'about', 'free_text', 'command', 'cwd', 'why', 'warning', 'env', 'secret', 'drive', 'variants', 'created_at', 'expires_at', 'closed_at', 'reason', 'answered_in', 'nobody_waiting', 'answer', 'run', 'machine', 'daemon', 'delivered', 'permission', 'question', 'call', 'recommended', 'because'];
const DELIVERED = new Set(['session', 'ended', 'failed']);
function clean(cp) {
  const out = {};
  for (const k of FIELDS) if (cp[k] !== undefined) out[k] = cp[k];
  if (out.answered_in !== undefined && out.answered_in !== 'terminal') delete out.answered_in;
  if (out.nobody_waiting !== undefined && out.nobody_waiting !== true) delete out.nobody_waiting;
  if (out.delivered !== undefined && !DELIVERED.has(out.delivered)) delete out.delivered;
  if (out.secret) out.secret = { to: out.secret.to, ...(out.secret.pane ? { pane: out.secret.pane } : {}), ...(out.secret.env ? { env: out.secret.env } : {}), ...(out.secret.enter === false ? { enter: false } : {}) };
  if (out.answer) {
    const a = out.answer;
    out.answer = { at: a.at, ...(a.choice != null ? { choice: a.choice, option: a.option } : {}), ...(a.text != null ? { text: a.text } : {}), ...(a.approved ? { approved: true } : {}), ...(typeof a.command === 'string' && a.command ? { command: a.command } : {}), ...(a.delivered ? { delivered: true } : {}), ...(a.declined ? { declined: true } : {}), ...(typeof a.allow === 'string' && a.allow ? { allow: a.allow } : {}), ...(a.pick && typeof a.pick === 'object' ? { pick: cleanPick(a.pick) } : {}), ...(typeof a.reason === 'string' && a.reason ? { reason: a.reason } : {}), ...(typeof a.act === 'string' && a.act ? { act: a.act.slice(0, 20) } : {}), ...(a.by ? { by: a.by } : {}) };
  }
  if (out.variants) out.variants = (Array.isArray(out.variants) ? out.variants : []).slice(0, 4).map((v) => ({ label: String(v && v.label || ''), path: String(v && v.path || ''), type: v && (v.type === 'html' || v.type === 'video') ? v.type : 'image', ...(Number.isFinite(v && v.size) ? { size: v.size } : {}), ...(v && typeof v.pane === 'string' ? { pane: v.pane } : {}), ...(v && typeof v.description === 'string' && v.description ? { description: v.description.slice(0, 200) } : {}) }));
  if (out.about !== undefined) { const a = (Array.isArray(out.about) ? out.about : []).slice(0, 12).map((x) => (typeof x === 'string' ? x.slice(0, 200) : '')); if (a.some(Boolean)) out.about = a; else delete out.about; }
  if (out.permission) out.permission = cleanPermission(out.permission);
  if (out.call) out.call = cleanCall(out.call);
  if (out.question) out.question = cleanQuestion(out.question);
  if (out.drive) { const d = out.drive; out.drive = { pane: String(d.pane || ''), ...(d.agent && typeof d.agent === 'object' ? { agent: cleanSource(d.agent) } : {}), ...(typeof d.input === 'string' ? { input: d.input } : {}), ...(['input', 'close', 'restart', 'override'].includes(d.action) ? { action: d.action } : {}), ...(typeof d.reason === 'string' && d.reason ? { reason: d.reason.slice(0, 1000) } : {}) }; }
  // The option or variant the agent recommends (an index, why with it): read from a label's "(recommended)" too.
  readMark(out);
  return out;
}

// A worker's permission request (server/workers.mjs cardOf): only its own fields.
const PERMISSION = ['request', 'worker', 'tool', 'display', 'verb', 'code', 'command', 'file', 'blocked', 'reason', 'edit', 'model'];
function cleanPermission(p) {
  const out = {};
  for (const k of PERMISSION) if (p[k] !== undefined && p[k] !== null) out[k] = k === 'edit' ? !!p[k] : String(p[k]).slice(0, 4000);
  // A file change's lines added and taken (Codex's diff).
  for (const k of ['plus', 'minus']) if (Number.isInteger(p[k]) && p[k] >= 0) out[k] = p[k];
  // `what`: what "for this session" covers when it is no rule (Codex: its file changes).
  out.session = p.session && typeof p.session === 'object' ? { tool: String(p.session.tool || ''), rule: p.session.rule ? String(p.session.rule).slice(0, 500) : null, ...(p.session.what ? { what: String(p.session.what).slice(0, 60) } : {}) } : null;
  return out;
}

// A worker's failure call (server/workers.mjs troubleOf): only its own fields.
const CALL_STR = ['type', 'worker', 'request', 'at', 'version', 'tested', 'since', 'last', 'resetsAt', 'window', 'words', 'command', 'what', 'server', 'message', 'url', 'model'];
function cleanCall(c) {
  const out = {};
  for (const k of CALL_STR) if (c[k] !== undefined && c[k] !== null) out[k] = String(c[k]).slice(0, k === 'url' ? 2000 : 600);
  for (const k of ['mins', 'waitMins']) if (Number.isInteger(c[k]) && c[k] >= 0 && c[k] < 100000) out[k] = c[k];
  for (const k of ['retrying', 'older']) if (c[k]) out[k] = true;
  return out;
}

// A worker's own question (server/workers.mjs questionCardOf): only its own fields.
function cleanQuestion(q) {
  const n = (x) => (Number.isInteger(x) && x >= 0 && x < 100 ? x : 0);
  return {
    request: String(q.request || '').slice(0, 200), worker: String(q.worker || '').slice(0, 64), index: n(q.index), count: Math.max(1, n(q.count)),
    header: q.header ? String(q.header).slice(0, 60) : null, multi: !!q.multi, model: q.model ? String(q.model).slice(0, 80) : null, ...(q.from ? { from: String(q.from).slice(0, 80) } : {}),
    options: (Array.isArray(q.options) ? q.options : []).slice(0, 8).map((o) => ({ label: String((o && o.label) || '').slice(0, 200), ...(o && o.description ? { description: String(o.description).slice(0, 400) } : {}) })),
  };
}

// An input source (PROTOCOL.md: person, an agent's pane, an API client).
function cleanSource(s) {
  return { kind: String(s.kind || ''), ...(typeof s.pane === 'string' ? { pane: s.pane } : {}), ...(typeof s.client === 'string' ? { client: s.client } : {}), ...(typeof s.by === 'string' ? { by: s.by } : {}) };
}

// A pick answer: the variant's label, a region on it (each 0 to 1; on a
// video, t: the second of the frame it was drawn on), a note.
function cleanPick(p) {
  const r = p.region;
  return { label: String(p.label || ''), ...(r && typeof r === 'object' ? { region: { x: +r.x, y: +r.y, w: +r.w, h: +r.h, ...(Number.isFinite(r.t) ? { t: +r.t } : {}) } } : {}), ...(typeof p.note === 'string' && p.note ? { note: p.note } : {}) };
}

// A pick from a client: { label, region?, note? }, checked against the
// checkpoint's variants. Returns the params' pick or an error string.
export function checkPick(cp, p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return 'pick is { label, region?, note? }.';
  const extra = Object.keys(p).filter((k) => !['label', 'region', 'note'].includes(k));
  if (extra.length) return `This board does not know pick.${extra.join(', pick.')}, so it did not pass the answer on.`;
  if (typeof p.label !== 'string' || !(cp.variants || []).some((v) => v.label === p.label)) return 'Pick one of the variants by its label.';
  const out = { label: p.label };
  if (p.region != null) {
    const r = p.region;
    const ok = r && typeof r === 'object' && ['x', 'y', 'w', 'h'].every((k) => typeof r[k] === 'number' && r[k] >= 0 && r[k] <= 1) && r.x + r.w <= 1.000001 && r.y + r.h <= 1.000001 && r.w > 0 && r.h > 0;
    if (!ok) return 'The region is { x, y, w, h }, each from 0 to 1 of the picture, inside it.';
    const extraR = Object.keys(r).filter((k) => !['x', 'y', 'w', 'h', 't'].includes(k));
    if (extraR.length) return `This board does not know pick.region.${extraR.join(', pick.region.')}, so it did not pass the answer on.`;
    if (r.t != null && !(typeof r.t === 'number' && Number.isFinite(r.t) && r.t >= 0 && r.t <= 86400)) return 'The region\'s t is the second of the video\'s frame it was drawn on, from 0.';
    out.region = { x: r.x, y: r.y, w: r.w, h: r.h, ...(r.t != null ? { t: Math.round(r.t * 1000) / 1000 } : {}) };
  }
  if (p.note != null) {
    if (typeof p.note !== 'string') return 'The note is text.';
    if (Buffer.byteLength(p.note) > MAX_NOTE) return tooLong(Buffer.byteLength(p.note));
    if (p.note.trim()) out.note = p.note.trim();
  }
  return out;
}

// A checkpoint a daemon reported (an event, or its list). Returns true
// when it opened and nobody was told yet: the caller alerts.
export function take(cp, { machine = null, daemon = null } = {}) {
  load();
  if (!cp || typeof cp.id !== 'string') return false;
  const had = byId.get(cp.id);
  // Withdrawn by the hub as answered in the terminal, through a daemon too
  // old to keep answered_in (withdrawAnswered): said here instead.
  const mark = cp.state === 'cancelled' && !cp.answered_in && withdrawnHere.has(cp.id) ? { answered_in: 'terminal' } : {};
  // How it was delivered is the hub's alone: never a daemon's word, kept as the daemon's copy changes.
  const { delivered: _d, ...from } = cp;
  const next = clean({ ...from, ...mark, machine, daemon, ...(had && had.delivered ? { delivered: had.delivered } : {}) });
  byId.set(cp.id, next);
  const fresh = next.state === 'open' && !seen.has(cp.id);
  const closed = FINAL.has(next.state) && !(had && FINAL.has(had.state));
  if (fresh || closed) { seen.add(cp.id); save(); }
  // A card the hub showed open has just closed: its listeners (the
  // delivery of an answer nobody waited on, server/cardanswer.mjs).
  if (closed && had) for (const fn of closedListeners) { try { fn(next); } catch (e) { console.error('checkpoints:', e.message); } }
  return fresh;
}

/**
 * A card the hub holds itself (a worker's permission request,
 * server/workers.mjs): taken as a daemon's would be, its `daemon` the
 * hub's mark, so an answer goes back to the worker (server/index.mjs).
 * Returns true when it opened and nobody was told yet.
 */
export const HUB_HELD = 'hub:worker';
export function takeHub(cp) { return take(cp, { machine: null, daemon: HUB_HELD }); }

const closedListeners = [];
/** `fn(cp)` once each card the hub knew open closes (answered, declined, cancelled, expired or lost). */
export function onClosed(fn) { closedListeners.push(fn); }

/** How a card's answer reached the asking session (server/cardanswer.mjs): session, ended (its session was gone) or failed. Kept in its record. */
export function markDelivered(id, how) {
  load();
  const cp = byId.get(id);
  if (!cp || !DELIVERED.has(how)) return false;
  byId.set(id, { ...cp, delivered: how });
  save();
  return true;
}

// The open checkpoints of a daemon the hub lost are lost: kept closed, so
// every client's card says why it can no longer be answered instead of
// vanishing; they open again from its list when it connects again (take).
export function dropDaemon(daemon, now = new Date()) {
  load();
  let any = false;
  // A machine's link (ssh:<name>) holds its daemons of each version (ssh:<name>@<version>).
  const ours = (d) => d === daemon || (typeof d === 'string' && d.startsWith(`${daemon}@`));
  for (const [id, cp] of byId) if (ours(cp.daemon) && !FINAL.has(cp.state)) { byId.set(id, { ...cp, state: 'lost', closed_at: now.toISOString() }); any = true; }
  if (any) save();
}

export function get(id) { load(); return byId.get(id) || null; }

// The ids the hub withdrew because the person answered in the terminal
// (server/terminalanswer.mjs), for a daemon that does not keep answered_in.
const withdrawnHere = new Set();

// Withdraws an open checkpoint the person answered in its agent's terminal
// instead: `cancel(daemon, params)` reaches the daemon that holds it
// (checkpoint.cancel with answered_in terminal). A daemon older than
// answered_in refuses the field: it is withdrawn with the reason alone, and
// the hub keeps how it ended. Resolves { ok, checkpoint } or { ok: false,
// code, error }.
export const ANSWERED_IN_TERMINAL_REASON = 'the person answered you in the terminal instead: read their message there';
export async function withdrawAnswered(id, cancel) {
  load();
  const cp = byId.get(id);
  if (!cp || cp.state !== 'open') return { ok: false, code: 'not_open', error: 'It is not open.' };
  const base = { checkpoint: id, reason: ANSWERED_IN_TERMINAL_REASON };
  let r;
  try {
    r = await cancel(cp.daemon, { ...base, answered_in: 'terminal' });
  } catch (e) {
    if (!(e && e.code === 'bad_request' && /answered_in/.test(e.message || ''))) return { ok: false, code: (e && e.code) || 'unreachable', error: (e && e.message) || 'unreachable' };
    withdrawnHere.add(id);
    try { r = await cancel(cp.daemon, base); } catch (e2) { withdrawnHere.delete(id); return { ok: false, code: (e2 && e2.code) || 'unreachable', error: (e2 && e2.message) || 'unreachable' }; }
  }
  withdrawnHere.add(id);
  if (withdrawnHere.size > 500) withdrawnHere.delete(withdrawnHere.values().next().value);
  if (r && r.checkpoint) take(r.checkpoint, { machine: cp.machine, daemon: cp.daemon });
  return { ok: true, checkpoint: byId.get(id) };
}

// Open and running ones, oldest first; with all, the recent closed ones too.
export function list({ all = false } = {}) {
  load();
  return [...byId.values()].filter((c) => all || !FINAL.has(c.state)).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
}

// A person's answer, from the board's API: { id, choice | text | approve |
// secret | pick | decline, by }, with `allow` (approve on a drive: once
// or session), `command` (approve: the command as the
// person edited it, which runs instead) or `reason` (decline: why, for the
// agent). Every field the person gave reaches the daemon or the answer is
// refused: an edited command never runs as proposed because a field was
// dropped on the way. `send(daemon, params)` reaches the daemon that holds
// it. The reply never echoes a secret back.
export async function answer(body, send) {
  load();
  const b = body && typeof body === 'object' ? body : {};
  const cp = typeof b.id === 'string' ? byId.get(b.id) : null;
  if (!cp) return { ok: false, status: 404, error: 'No such checkpoint. It may have closed already.' };
  if (cp.state === 'lost') return { ok: false, status: 409, error: `${cp.machine ? `ravenryd on ${cp.machine}` : 'The daemon that asked'} is not reachable any more, so nothing was answered.` };
  if (cp.state !== 'open') return { ok: false, status: 409, error: `It was ${cp.state === 'running' ? 'approved already and is running' : cp.state} already.` };
  const keys = ['choice', 'text', 'approve', 'secret', 'pick', 'decline', 'act'].filter((k) => b[k] !== undefined && b[k] !== null && b[k] !== false);
  if (keys.length !== 1) return { ok: false, status: 400, error: 'Answer with exactly one of choice, text, approve, secret, pick, decline or act.' };
  const k = keys[0];
  // A worker's failure call is answered with one of its own answers (act), nothing else; act answers nothing else.
  if (cp.kind === 'call' && k !== 'act') return { ok: false, status: 400, error: 'Answer it with one of its own answers (act).' };
  if (k === 'act' && cp.kind !== 'call') return { ok: false, status: 400, error: 'act answers a worker\'s call only.' };
  if (k === 'act' && (typeof b.act !== 'string' || !/^[a-z]{2,20}$/.test(b.act))) return { ok: false, status: 400, error: 'act is one of its answers, a word.' };
  // Fields this board does not know are refused, not dropped.
  const known = new Set(['id', 'by', 'choice', 'text', 'approve', 'secret', 'pick', 'decline', 'command', 'reason', 'allow', 'act']);
  const unknown = Object.keys(b).filter((x) => !known.has(x));
  if (unknown.length) return { ok: false, status: 400, error: `This board does not know ${unknown.join(', ')}, so it did not pass the answer on.` };
  const hasCommand = b.command !== undefined && b.command !== null;
  const hasReason = b.reason !== undefined && b.reason !== null;
  if (hasCommand && k !== 'approve') return { ok: false, status: 400, error: 'An edited command goes with approve.' };
  if (hasReason && k !== 'decline') return { ok: false, status: 400, error: 'A reason goes with decline.' };
  if (hasCommand && (typeof b.command !== 'string' || !b.command.trim())) return { ok: false, status: 400, error: 'The edited command is empty.' };
  if (hasReason && typeof b.reason !== 'string') return { ok: false, status: 400, error: 'The reason is text.' };
  const hasAllow = b.allow !== undefined && b.allow !== null;
  if (hasAllow && (k !== 'approve' || (cp.kind !== 'drive' && cp.kind !== 'permission'))) return { ok: false, status: 400, error: 'allow goes with approve, on a request to type into a pane or a worker\'s request.' };
  // A worker's request is allowed (once, for the session, edited) or refused, nothing else.
  if (cp.kind === 'permission' && k !== 'approve' && k !== 'decline') return { ok: false, status: 400, error: 'Allow it or refuse it.' };
  if (hasAllow && !ALLOW.has(b.allow)) return { ok: false, status: 400, error: 'allow is once or session.' };
  if (hasCommand && cp.kind !== 'approve' && !(cp.kind === 'permission' && cp.permission && cp.permission.edit)) return { ok: false, status: 400, error: 'Only a command to approve can be edited.' };
  // The person's words whole, or refused in words before anything reaches the daemon: never cut.
  const said = k === 'text' ? Buffer.byteLength(String(b.text)) : k === 'pick' && b.pick && typeof b.pick.note === 'string' ? Buffer.byteLength(b.pick.note) : 0;
  if (said > ANSWER_MAX) return { ok: false, status: 413, error: tooLong(said) };
  const params = { checkpoint: cp.id, ...(typeof b.by === 'string' && b.by ? { by: b.by.slice(0, 64) } : {}) };
  if (k === 'choice') {
    if (!Number.isInteger(b.choice)) return { ok: false, status: 400, error: 'choice is a number.' };
    params.choice = b.choice;
  } else if (k === 'text') params.text = String(b.text);
  else if (k === 'act') params.act = b.act;
  else if (k === 'secret') {
    if (typeof b.secret !== 'string' || b.secret.length < 4) return { ok: false, status: 400, error: 'Type the whole secret (at least 4 characters).' };
    params.secret = b.secret;
  } else if (k === 'pick') {
    if (cp.kind !== 'pick') return { ok: false, status: 400, error: 'Only a pick is answered with a pick.' };
    const pk = checkPick(cp, b.pick);
    if (typeof pk === 'string') return { ok: false, status: 400, error: pk };
    params.pick = pk;
  } else params[k] = true;
  if (hasAllow) params.allow = b.allow;
  if (hasCommand) params.command = b.command;
  // An empty reason is no reason.
  if (hasReason && b.reason.trim()) params.reason = b.reason.trim();
  if (!KINDS.has(cp.kind) && k !== 'decline') return { ok: false, status: 400, error: 'This board does not know that kind of checkpoint; it can only decline it.' };
  try {
    let r;
    try { r = await send(cp.daemon, params); } catch (e) {
      // A ravenryd older than a video's frame time (Go's decoder: unknown field "t"): the region without it.
      if (!(e && e.code === 'bad_request' && params.pick && params.pick.region && params.pick.region.t != null && /unknown field "t"/.test(e.message || ''))) throw e;
      const { t: _t, ...region } = params.pick.region;
      params.pick = { ...params.pick, region };
      r = await send(cp.daemon, params);
    }
    take(r.checkpoint, { machine: cp.machine, daemon: cp.daemon });
    return { ok: true, checkpoint: byId.get(cp.id) };
  } catch (e) {
    // The daemon's own words, never the request (it may hold the secret).
    if (e && e.code === 'forbidden') return { ok: false, status: 403, error: `${cp.machine ? cp.machine : 'The daemon'} did not take the answer from this hub: ${e.message}` };
    // A daemon older than the field refuses it (Go's decoder: unknown field "command"): nothing ran.
    // Any other refusal is of what was written (a command over 8 KiB, a reason too long), in its own words.
    // A ravenryd older than these long words (it took 4 KiB of them): "text is at most 4096 bytes",
    // "pick.note is at most 4000 bytes". Said plainly, the words kept on the card.
    const words = params.text != null ? params.text : params.pick && params.pick.note ? params.pick.note : null;
    const capped = e && e.code === 'bad_request' && words != null ? /(?:text is (?:1 to|at most)|pick\.note is at most) (\d+) bytes/.exec(e.message || '') : null;
    if (capped && Buffer.byteLength(words) > Number(capped[1])) return { ok: false, status: 413, error: `${cp.machine ? `ravenryd on ${cp.machine}` : 'This ravenryd'} takes at most ${Math.max(1, Math.floor(Number(capped[1]) / 1024))} KB of words on a card, and this is ${Math.ceil(Buffer.byteLength(words) / 1024)} KB. Update it there, or say it shorter.` };
    // A ravenryd older than a pick answered in words: "a pick is answered with pick or decline".
    // A ravenryd older than words on every ask: "this ask takes one of its options, not text".
    if (e && e.code === 'bad_request' && cp.kind === 'ask' && params.text != null) return { ok: false, status: 400, error: `${cp.machine ? `ravenryd on ${cp.machine}` : 'ravenryd'} did not take your words: ${e.message}. An older ravenryd takes words only where the agent asked for them; pick an option, or update it there.` };
    if (e && e.code === 'bad_request' && cp.kind === 'pick' && params.text != null) return { ok: false, status: 400, error: `${cp.machine ? `ravenryd on ${cp.machine}` : 'ravenryd'} did not take the answer: ${e.message}. An older ravenryd takes only a picked variant; pick one, or update it there.` };
    if (e && e.code === 'bad_request' && (params.command || params.reason || params.allow || params.pick)) return { ok: false, status: 400, error: `${cp.machine ? `ravenryd on ${cp.machine}` : 'ravenryd'} did not take the answer, so nothing ran: ${e.message}.${/unknown field/.test(e.message || '') ? ' An older ravenryd cannot take every field of this answer; update it there.' : ''}` };
    const why = e && e.code === 'not_found' ? 'It closed already: answered somewhere else, cancelled or expired.' : `The daemon did not take the answer (${e && e.code ? e.code : 'unreachable'}).`;
    return { ok: false, status: e && e.code === 'not_found' ? 409 : 502, error: why };
  } finally {
    if (params.secret) params.secret = '';
  }
}

// For tests.
export function _reset() { byId = null; seen = null; withdrawnHere.clear(); }
