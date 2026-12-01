// Plan usage (the plan usage picture A, docs/TALK.md section 6): each
// assistant's own numbers for its plan's windows, as it last said them,
// for the chip in the Desk's header (the tightest window across them) and
// its popover (each assistant's windows, their resets, when read and in
// which project). Real numbers only, from what each assistant says itself:
//
// - Claude Code on cards: its rate_limit_event (server/workerrun.mjs keeps
//   every window it names, `unifiedWindows`, utilization 0 to 1).
// - Claude Code, no worker needed: its stream-json control request
//   get_usage (skip_behaviors: true), answered with `rate_limits`
//   (five_hour, seven_day, ...: utilization 0 to 100, resets_at) and the
//   plan (`subscription_type`), measured on 2.1.333 on 2026-12-01: no model
//   turn, cost 0, about 3 s. The hub asks it from a short-lived
//   `claude -p --input-format stream-json` that sends only initialize and
//   get_usage and ends: the person's own claude and login (never --bare,
//   no API key given, no credentials read by the hub), only local settings
//   in an empty folder (so no hook of theirs runs and no session is kept).
//   Every 10 minutes while a client is open, and after a worker's turn.
// - Codex on cards: account/rateLimits (server/workercodex.mjs setLimit).
// - Codex in its terminal: its rollout's token_count.rate_limits
//   (server/codexrollout.mjs), the newest rollout's.
//
// OpenCode and Antigravity CLI give no number: their rows say so. Nothing
// is guessed: an assistant that said nothing has no row of numbers.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { RAVENRY_HOME, assertDataWrite, isTestEnv } from './home.mjs';
import { codexHome } from './codexrollout.mjs';

export const FILE = path.join(RAVENRY_HOME, 'usage.json');
export const EVERY_MS = 10 * 60 * 1000;
const AFTER_TURN_MS = 2 * 60 * 1000;

const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode', antigravity: 'Antigravity CLI' };
const NONE = {
  opencode: 'OpenCode gives no number. It says so only when it runs out, with when it tries again.',
  antigravity: 'Antigravity CLI gives no number. Only its quota words when it runs out.',
};
export const WORDS = {
  title: 'Plan usage',
  sub: "Each assistant's own numbers, as it last said them",
  empty: 'Plan usage',
  emptyLine: "Plan usage: no number yet. Ravenry reads it from Claude Code every 10 minutes.",
  emptyWhy: "No assistant has said one yet (Ravenry reads Claude Code's every 10 minutes, Codex's when its worker starts or a Codex session answers).",
  read: 'read {time}', readIn: 'read {time}, {project}', resets: 'resets {when}',
};

// ------------------------------------------------------------ windows, as each says them

const pct = (x) => Math.max(0, Math.min(100, Math.round(x)));
const iso = (x) => (typeof x === 'string' && Number.isFinite(Date.parse(x)) ? new Date(Date.parse(x)).toISOString() : Number.isFinite(x) ? new Date(x * 1000).toISOString() : null);
// Its words for a window: the popover's ("5-hour", "Weekly", "30-day"), and the chip's and the phone line's ("5 h", "week", "30 d").
function named(mins) {
  if (mins === 300) return { label: '5-hour', short: '5 h' };
  if (mins === 10080) return { label: 'Weekly', short: 'week' };
  if (mins % 1440 === 0) return { label: `${mins / 1440}-day`, short: `${mins / 1440} d` };
  if (mins % 60 === 0) return { label: `${mins / 60}-hour`, short: `${mins / 60} h` };
  return { label: `${mins}-minute`, short: `${mins} min` };
}
const CLAUDE_WINDOWS = { five_hour: 300, seven_day: 10080, seven_day_opus: 10080, seven_day_sonnet: 10080 };
function claudeWindow(key, percent, resetsAt, scope = null) {
  const n = named(CLAUDE_WINDOWS[key] || 10080);
  // A window of one model ("seven_day_opus", get_usage's model_scoped): its model after the window's word.
  const model = scope || (key.startsWith('seven_day_') ? key.slice(10).replace(/^./, (c) => c.toUpperCase()) : null);
  return { key: scope ? `${key}:${scope}` : key, label: model ? `${n.label}, ${model}` : n.label, short: model ? `${n.short}, ${model}` : n.short, percent: pct(percent), resetsAt: iso(resetsAt) };
}

/** Claude Code's rate_limit_event (rate_limit_info): every window it names, utilization 0 to 1. */
export function fromClaudeLimit(info) {
  if (!info || typeof info !== 'object') return [];
  const ws = info.unifiedWindows && typeof info.unifiedWindows === 'object' ? Object.entries(info.unifiedWindows) : [];
  const out = ws.filter(([k, w]) => w && Number.isFinite(w.utilization) && CLAUDE_WINDOWS[k]).map(([k, w]) => claudeWindow(k, w.utilization * 100, w.resetsAt));
  // An event that names only its window (rateLimitType, utilization at its top).
  if (!out.length && CLAUDE_WINDOWS[info.rateLimitType] && Number.isFinite(info.utilization)) out.push(claudeWindow(info.rateLimitType, info.utilization * 100, info.resetsAt));
  return order(out);
}

const PLANS = { max: 'Max plan', pro: 'Pro plan', team: 'Team plan', enterprise: 'Enterprise plan', free: 'Free plan', plus: 'Plus plan', business: 'Business plan', edu: 'Edu plan' };
const planOf = (t) => (t ? PLANS[String(t).toLowerCase()] || `${String(t).charAt(0).toUpperCase()}${String(t).slice(1)} plan` : null);

/** Claude Code's get_usage answer: { plan, windows } or null when it has no plan's numbers (an API key's account). */
export function fromClaudeUsage(r) {
  if (!r || typeof r !== 'object' || !r.rate_limits || r.rate_limits_available === false) return null;
  const rl = r.rate_limits;
  const out = [];
  for (const k of Object.keys(CLAUDE_WINDOWS)) {
    const w = rl[k];
    if (w && Number.isFinite(w.utilization)) out.push(claudeWindow(k, w.utilization, w.resets_at));
  }
  // A model's own weekly window, named as it names the model.
  for (const m of Array.isArray(rl.model_scoped) ? rl.model_scoped : []) {
    if (!m || !Number.isFinite(m.utilization) || !m.display_name) continue;
    if (out.some((w) => w.label === `Weekly, ${m.display_name}`)) continue;
    out.push(claudeWindow('seven_day', m.utilization, m.resets_at, String(m.display_name).slice(0, 40)));
  }
  return { plan: planOf(r.subscription_type), windows: order(out) };
}

/** Codex's rate limits from its worker (account/rateLimits: usedPercent, windowDurationMins, resetsAt in seconds). */
export function fromCodexLimit(limit) {
  if (!limit || typeof limit !== 'object') return null;
  const out = [limit.primary, limit.secondary].filter((w) => w && Number.isFinite(w.usedPercent) && Number.isFinite(w.windowDurationMins))
    .map((w) => ({ key: `w${w.windowDurationMins}`, ...named(w.windowDurationMins), percent: pct(w.usedPercent), resetsAt: iso(w.resetsAt) }));
  return out.length ? { plan: planOf(limit.planType), windows: order(out) } : null;
}

/** Codex's rate limits in its rollout (token_count.rate_limits: used_percent, window_minutes, resets_at in seconds). */
export function fromCodexRollout(rl) {
  if (!rl || typeof rl !== 'object') return null;
  const out = [rl.primary, rl.secondary].filter((w) => w && Number.isFinite(w.used_percent) && Number.isFinite(w.window_minutes))
    .map((w) => ({ key: `w${w.window_minutes}`, ...named(w.window_minutes), percent: pct(w.used_percent), resetsAt: iso(w.resets_at) }));
  return out.length ? { plan: planOf(rl.plan_type), windows: order(out) } : null;
}

// The shorter window first, as the picture: 5-hour over Weekly.
const LEN = (w) => (w.label.startsWith('5-hour') ? 0 : w.label.startsWith('Weekly') ? 2 : 1);
const order = (ws) => ws.sort((a, b) => LEN(a) - LEN(b) || (a.label.length - b.label.length));

// ------------------------------------------------------------ readings

// assistant -> { plan, windows, at (ISO), project, from: 'worker' | 'usage' | 'rollout' }
let readings = null;
function load() {
  if (readings) return readings;
  readings = new Map();
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const [k, v] of Object.entries(j.readings || {})) if (NAMES[k] && v && Array.isArray(v.windows) && v.at) readings.set(k, v);
  } catch { /* none yet */ }
  return readings;
}
function save() {
  try {
    assertDataWrite(FILE);
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ readings: Object.fromEntries(load()) }, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('usage:', e.message); }
}

/** A reading of an assistant's numbers: kept when it is newer than the one kept. Returns whether it changed anything. */
export function note(assistant, { plan = null, windows, at, project = null, from }) {
  if (!NAMES[assistant] || !Array.isArray(windows) || !windows.length || !at) return false;
  const had = load().get(assistant);
  if (had && Date.parse(had.at) >= Date.parse(at)) {
    // The same reading again: its plan may come later (Claude Code's worker says it at initialize).
    if (had.at === at && plan && !had.plan) { had.plan = plan; save(); return true; }
    return false;
  }
  load().set(assistant, { plan: plan || (had && had.plan) || null, windows, at, project: project || null, from });
  save();
  return true;
}

/**
 * Readings from what the hub follows already, each tick: its workers'
 * status (Claude Code's rate_limit_event, Codex's rate limits) and the
 * newest Codex rollout. `workers`: [{ assistant, st, project }]. `projectOf`:
 * a folder's project name.
 */
export function collect({ workers = [], projectOf = () => null, home = codexHome() } = {}) {
  let changed = false;
  for (const { assistant, st, project } of workers) {
    if (!st || !st.limit || !st.limitAt) continue;
    if (assistant === 'codex') {
      const r = fromCodexLimit(st.limit);
      if (r && note('codex', { ...r, at: st.limitAt, project, from: 'worker' })) changed = true;
    } else if (assistant === 'claude' || !assistant) {
      const ws = fromClaudeLimit(st.limit);
      if (ws.length && note('claude', { windows: ws, plan: planOf(st.account && st.account.subscriptionType), at: st.limitAt, project, from: 'worker' })) changed = true;
    }
  }
  const ro = newestRollout(home);
  if (ro) {
    const r = fromCodexRollout(ro.rateLimits);
    if (r && note('codex', { ...r, at: ro.at, project: projectOf(ro.cwd) || (ro.cwd ? path.basename(ro.cwd) : null), from: 'rollout' })) changed = true;
  }
  return changed;
}

// The newest rollout with rate limits: { rateLimits, at, cwd }, read from its end. Checked when a rollout changed.
let roCache = { file: null, size: -1, value: null, scannedAt: 0, dirs: null };
export function newestRollout(home = codexHome()) {
  const root = path.join(home, 'sessions');
  const list = (d) => { try { return fs.readdirSync(d).sort().reverse(); } catch { return []; } };
  // The last two day folders hold the newest; a scan at most every 10 s.
  const now = Date.now();
  if (now - roCache.scannedAt < 10000 && roCache.value) return roCache.value;
  roCache.scannedAt = now;
  let best = null;
  let days = 0;
  for (const y of list(root)) for (const m of list(path.join(root, y))) for (const d of list(path.join(root, y, m))) {
    if (++days > 2) break;
    const dir = path.join(root, y, m, d);
    for (const f of list(dir)) {
      if (!f.endsWith('.jsonl')) continue;
      let st; try { st = fs.statSync(path.join(dir, f)); } catch { continue; }
      if (!best || st.mtimeMs > best.mtimeMs) best = { file: path.join(dir, f), mtimeMs: st.mtimeMs, size: st.size };
    }
  }
  if (!best) return roCache.value;
  if (roCache.file === best.file && roCache.size === best.size) return roCache.value;
  const v = rolloutLimits(best.file, best.size);
  roCache = { ...roCache, file: best.file, size: best.size, value: v || roCache.value };
  return roCache.value;
}

function rolloutLimits(file, size) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const n = Math.min(size, 512 * 1024);
    const buf = Buffer.alloc(n);
    fs.readSync(fd, buf, 0, n, size - n);
    const lines = buf.toString('utf8').split('\n');
    let cwd = null;
    let out = null;
    for (const line of lines) {
      if (!line.includes('"rate_limits"') && !line.includes('"cwd"')) continue;
      let r; try { r = JSON.parse(line); } catch { continue; }
      const p = r.payload || {};
      if ((r.type === 'turn_context' || r.type === 'session_meta') && p.cwd) cwd = p.cwd;
      if (r.type === 'event_msg' && p.type === 'token_count' && p.rate_limits && r.timestamp) out = { rateLimits: p.rate_limits, at: new Date(Date.parse(r.timestamp)).toISOString() };
    }
    if (out && !cwd) {
      // Its folder is on its first line (session_meta), past its instructions.
      const head = Buffer.alloc(Math.min(size, 16384));
      fs.readSync(fd, head, 0, head.length, 0);
      const m = head.toString('utf8').match(/"cwd":("(?:[^"\\]|\\.)*")/);
      try { cwd = m ? JSON.parse(m[1]) : null; } catch { cwd = null; }
    }
    return out ? { ...out, cwd } : null;
  } catch { return null; } finally { if (fd != null) try { fs.closeSync(fd); } catch { /* closed */ } }
}

// ------------------------------------------------------------ Claude Code's get_usage

/**
 * Asks Claude Code for its plan's numbers (get_usage), from a short-lived
 * stream-json process that sends only initialize and get_usage and ends.
 * Resolves { ok, usage } (its answer) or { ok: false, error }.
 */
export function askClaude({ bin, cwd, env = process.env, timeoutMs = 30000 }) {
  return new Promise((resolve) => {
    fs.mkdirSync(cwd, { recursive: true });
    // Its own login: no key given (one in the hub's environment would bill that key instead), no hook of Ravenry's.
    const e = { ...env };
    for (const k of Object.keys(e)) if (k === 'ANTHROPIC_API_KEY' || k === 'ANTHROPIC_AUTH_TOKEN' || k.startsWith('RAVENRY_') || k === 'CLAUDECODE') delete e[k];
    let child;
    try {
      child = spawn(bin, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources', 'local', '--strict-mcp-config', '--no-session-persistence'], { cwd, env: e, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch (err) { resolve({ ok: false, error: err.message }); return; }
    let done = false;
    let buf = '';
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { child.stdin.end(); } catch { /* gone */ }
      setTimeout(() => { try { child.kill(); } catch { /* gone */ } }, 1500).unref();
      resolve(r);
    };
    const timer = setTimeout(() => finish({ ok: false, error: 'it did not answer get_usage in time' }), timeoutMs);
    const send = (o) => { try { child.stdin.write(JSON.stringify(o) + '\n'); } catch { /* gone */ } };
    child.on('error', (err) => finish({ ok: false, error: err.message }));
    child.on('exit', (code) => finish({ ok: false, error: `it ended (${code}) before answering get_usage` }));
    child.stdin.on('error', () => {});
    child.stdout.on('data', (b) => {
      buf += b;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let m; try { m = JSON.parse(line); } catch { continue; }
        if (m.type !== 'control_response' || !m.response) continue;
        if (m.response.request_id === 'ravenry-init') send({ type: 'control_request', request_id: 'ravenry-usage', request: { subtype: 'get_usage', skip_behaviors: true } });
        else if (m.response.request_id === 'ravenry-usage') {
          if (m.response.subtype === 'success') finish({ ok: true, usage: m.response.response || null });
          else finish({ ok: false, error: String(m.response.error || 'get_usage failed').slice(0, 300) });
        }
      }
    });
    send({ type: 'control_request', request_id: 'ravenry-init', request: { subtype: 'initialize' } });
  });
}

let reading = null; // the read under way
let lastAsk = 0;
let lastError = null;

/** Whether the hub may ask Claude Code itself: a test's stand-in, or the person's own Mac account (never a test's HOME). */
export function mayAsk(env = process.env) {
  if (env.RAVENRY_USAGE_CLAUDE) return true;
  if (env.RAVENRY_USAGE === 'off' || isTestEnv(env)) return false;
  try { return os.homedir() === os.userInfo().homedir; } catch { return false; }
}

/** Reads Claude Code's numbers now (one at a time). `bin`: its claude. Resolves whether a reading came. */
export async function readClaude({ bin, env = process.env } = {}) {
  if (reading) return reading;
  const b = env.RAVENRY_USAGE_CLAUDE || bin;
  if (!b || !mayAsk(env)) return false;
  lastAsk = Date.now();
  reading = (async () => {
    const r = await askClaude({ bin: b, cwd: path.join(RAVENRY_HOME, 'usage-read'), env });
    if (!r.ok) { if (lastError !== r.error) console.log(`usage: Claude Code's get_usage: ${r.error}`); lastError = r.error; return false; }
    lastError = null;
    const u = fromClaudeUsage(r.usage);
    if (!u || !u.windows.length) return false;
    return note('claude', { ...u, at: new Date().toISOString(), project: null, from: 'usage' });
  })().finally(() => { reading = null; });
  return reading;
}

/**
 * The slow schedule: every 10 minutes while a client is open (`active()`),
 * and soon after a worker's turn (afterTurn). `changed()` asks for the
 * state to be built again.
 */
let timer = null;
let wantSoon = false;
export function start({ bin, active = () => true, changed = () => {}, env = process.env }) {
  if (timer || !mayAsk(env)) return;
  const due = () => (wantSoon && Date.now() - lastAsk > AFTER_TURN_MS) || (active() && Date.now() - lastAsk > EVERY_MS);
  const go = () => { if (!due()) return; wantSoon = false; readClaude({ bin: bin(), env }).then((c) => { if (c) changed(); }).catch(() => {}); };
  timer = setInterval(go, 30000);
  timer.unref();
  setTimeout(go, 5000).unref();
}
export function afterTurn() { wantSoon = true; }
export function stop() { if (timer) clearInterval(timer); timer = null; }

// ------------------------------------------------------------ the view

/**
 * What the Desk shows. `inUse`: the assistants of the board's sessions and
 * workers. Null when nothing is known and only OpenCode or Antigravity CLI
 * work (or none): the chip is not drawn.
 *
 *   { title, sub, tightest: { assistant, name, short, percent } | null,
 *     empty: { chip, line, why } | null,
 *     assistants: [{ id, name, plan, at, project, from, windows: [{ key,
 *       label, short, percent, resetsAt }] } | { id, name, none }] }
 */
export function view({ inUse = [], now = Date.now() } = {}) {
  const used = new Set(inUse);
  const rs = load();
  const rows = [];
  for (const id of ['claude', 'codex']) {
    const r = rs.get(id);
    // A window whose reset has passed says nothing true any more: left out.
    const ws = r ? r.windows.filter((w) => !w.resetsAt || Date.parse(w.resetsAt) > now) : [];
    if (r && ws.length) rows.push({ id, name: NAMES[id], plan: r.plan || null, at: r.at, project: r.project || null, from: r.from, windows: ws });
  }
  const known = rows.length > 0;
  if (!known && !used.has('claude') && !used.has('codex')) return null;
  for (const id of ['opencode', 'antigravity']) if (used.has(id)) rows.push({ id, name: NAMES[id], none: NONE[id] });
  let tightest = null;
  for (const r of rows) for (const w of r.windows || []) if (!tightest || w.percent > tightest.percent) tightest = { assistant: r.id, name: r.name, short: w.short, label: w.label, percent: w.percent };
  return {
    title: WORDS.title, sub: WORDS.sub, tightest,
    empty: known ? null : { chip: WORDS.empty, line: WORDS.emptyLine, why: WORDS.emptyWhy },
    read: WORDS.read, readIn: WORDS.readIn, resets: WORDS.resets,
    assistants: rows,
  };
}

export function _reset() { readings = null; roCache = { file: null, size: -1, value: null, scannedAt: 0, dirs: null }; lastAsk = 0; reading = null; wantSoon = false; stop(); }
