#!/usr/bin/env node
// The checker's run in its pane (docs/CHECKER.md section 8, server/checker.mjs
// starts it): the command the pane runs. It starts the assistant in its
// print mode (server/checkerrunners.mjs) with the prompt on its standard
// input (or, --prompt-arg, as its last word), reads its stream, and keeps
// the run to its budget whatever the model does:
//
// - the time: --minutes; the tokens: --tokens, counted as each model
//   request's new input (input and cache writes) and its output, once each;
//   the context read again from the cache is not counted. Where each one's
//   are read (--format):
//     claude       its stream-json: each message's usage (it repeats on each
//                  of a message's parts), and the result's;
//     codex        its rollout (--sessions: <CODEX_HOME>/sessions, the file
//                  of the thread its stream names): each token_count's total
//                  (input less cached, cache writes, output), one per
//                  request; its stream's turn.completed only at the end;
//     opencode     each step_finish part: tokens.input, cache.write,
//                  output, reasoning;
//     antigravity  its transcript (--brain, the conversation whose words
//                  name --workspace): each PLANNER_RESPONSE's input_tokens
//                  and output_tokens; else any usage in its stream. None
//                  seen: tokensKnown false, "tokens unknown", and only the
//                  time cap holds;
// - a run past either cap is stopped (SIGTERM, then SIGKILL), and its status
//   says so: "over", with which cap;
// - its status (--status, JSON: state, tokens, seconds, exit, reason) is
//   written as it goes, so the hub shows minutes and tokens live; the raw
//   stream goes to --log; the pane shows one line per tool and per thing
//   said, so the person can watch it from Trace.
//
//   node checkerrun.mjs --status F --log F --prompt F --minutes 30 --tokens 200000 --model sonnet -- CMD ARGS...

import fs from 'node:fs';
import { spawn } from 'node:child_process';

const argv = process.argv.slice(2);
const dash = argv.indexOf('--');
const opts = {};
for (let i = 0; i < (dash < 0 ? argv.length : dash); i += 2) opts[argv[i].replace(/^--/, '')] = argv[i + 1];
const cmd = dash < 0 ? [] : argv.slice(dash + 1);
const maxS = Math.max(1, Number(opts.minutes) || 30) * 60;
const maxT = Math.max(1000, Number(opts.tokens) || 200000);
const t0 = Date.now();
const FORMAT = ['claude', 'codex', 'opencode', 'antigravity'].includes(opts.format) ? opts.format : 'claude';
// Antigravity CLI's tokens are known only once its records show some.
const st = { state: 'running', pid: process.pid, child: null, startedAt: new Date(t0).toISOString(), tokens: 0, seconds: 0, exit: null, reason: null, endedAt: null, model: opts.model || null, assistant: opts.assistant || null, format: FORMAT, tokensKnown: FORMAT !== 'antigravity', cost: null };

function write() {
  st.seconds = Math.round((Date.now() - t0) / 1000);
  if (!opts.status) return;
  try {
    const tmp = opts.status + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(st) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, opts.status);
  } catch { /* the hub reads the next one */ }
}
const say = (s) => process.stdout.write(s + '\n');
const short = (s, n = 160) => { const x = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };

if (!cmd.length) { st.state = 'failed'; st.reason = 'No command to run.'; st.endedAt = new Date().toISOString(); write(); process.exit(1); }
let prompt = '';
try { prompt = fs.readFileSync(opts.prompt, 'utf8'); } catch { /* none */ }
const log = opts.log ? fs.createWriteStream(opts.log, { flags: 'a', mode: 0o600 }) : null;

say(`The checker, on ${opts.assistant ? `${opts.assistant}, ` : ''}${opts.model || 'its model'}: ${Math.round(maxS / 60)} min and ${Math.round(maxT / 1000)}k tokens at most${FORMAT === 'antigravity' ? ' (its tokens counted once it reports them)' : ''}.`);
const argvOf = opts['prompt-arg'] ? [...cmd.slice(1), prompt] : cmd.slice(1);
const child = spawn(cmd[0], argvOf, { stdio: ['pipe', 'pipe', 'pipe'] });
st.child = child.pid || null;
write();
child.stdin.on('error', () => {});
child.stdin.end(opts['prompt-arg'] ? '' : prompt);
child.on('error', (e) => { st.state = 'failed'; st.reason = `It did not start: ${e.message}`; });

const seen = new Map(); // message id -> its tokens
function count() { let n = 0; for (const v of seen.values()) n += v; return n; }
const tok = (u) => (u ? (Number(u.input_tokens) || 0) + (Number(u.cache_creation_input_tokens) || 0) + (Number(u.output_tokens) || 0) : 0);

let over = null;
function stop(why) {
  if (over) return;
  over = why;
  st.state = 'over';
  st.reason = why;
  say(`Stopped: ${why}.`);
  write();
  try { child.kill('SIGTERM'); } catch { /* gone */ }
  setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } }, 5000).unref();
}

const what = (o) => short((o && (o.command || o.cmd || o.CommandLine || o.file_path || o.filePath || o.pattern || o.path || o.TargetFile || o.AbsolutePath)) || '');
const n = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : 0);
const overCheck = () => { if (st.tokens > maxT) stop(`the checker ran out of its budget: ${Math.round(st.tokens / 1000)}k tokens of ${Math.round(maxT / 1000)}k`); };

// Codex: its rollout, read as it grows.
let thread = null;
let rollout = null;
let rolled = 0;
let rollTokens = 0;
function findRollout() {
  if (!opts.sessions || !thread) return null;
  const out = [];
  const walk = (d, depth) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const p = `${d}/${e.name}`; if (e.isDirectory() && depth < 3) walk(p, depth + 1); else if (e.isFile() && e.name.endsWith(`-${thread}.jsonl`)) out.push(p); } };
  walk(opts.sessions, 0);
  return out[0] || null;
}
function readRollout() {
  if (!rollout) rollout = findRollout();
  if (!rollout) return;
  let text = '';
  try { const b = fs.readFileSync(rollout); if (b.length <= rolled) return; text = b.subarray(rolled).toString('utf8'); const cut = text.lastIndexOf('\n'); if (cut < 0) return; text = text.slice(0, cut + 1); rolled += Buffer.byteLength(text); } catch { return; }
  for (const line of text.split('\n')) {
    let e; try { e = JSON.parse(line); } catch { continue; }
    const u = e && e.type === 'event_msg' && e.payload && e.payload.type === 'token_count' && e.payload.info && e.payload.info.total_token_usage;
    if (u) rollTokens = Math.max(rollTokens, Math.max(0, n(u.input_tokens) - n(u.cached_input_tokens)) + n(u.cache_write_input_tokens) + n(u.output_tokens));
  }
}

// Antigravity CLI: its transcript, found by the words of the run (they name the workspace).
let brainFile = null;
let brainTried = 0;
function brainTokens() {
  if (!opts.brain) return null;
  if (!brainFile && Date.now() - brainTried > 2000) {
    brainTried = Date.now();
    let ids = [];
    try { ids = fs.readdirSync(opts.brain); } catch { ids = []; }
    for (const id of ids) {
      const f = `${opts.brain}/${id}/.system_generated/logs/transcript_full.jsonl`;
      // Made by this run: born after it started (an older conversation in the same folder is not it).
      try { const s0 = fs.statSync(f); if ((s0.birthtimeMs || s0.ctimeMs) < t0 - 1000) continue; const head = fs.readFileSync(f, 'utf8').slice(0, 200000); if (!opts.workspace || head.includes(opts.workspace)) { brainFile = f; break; } } catch { /* not it */ }
    }
  }
  if (!brainFile) return null;
  let sum = 0;
  try {
    for (const line of fs.readFileSync(brainFile, 'utf8').split('\n')) {
      let j; try { j = JSON.parse(line); } catch { continue; }
      if (j && j.type === 'PLANNER_RESPONSE') sum += n(j.input_tokens) + n(j.output_tokens);
    }
  } catch { return null; }
  return sum;
}

// Usage anywhere in a line (Antigravity CLI's stream, whose fields it does not document): its own names or the usual ones.
function usageIn(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 6) return 0;
  const u = o.usage || o.usageMetadata || o.usage_metadata || null;
  if (u && typeof u === 'object') {
    const v = n(u.input_tokens ?? u.inputTokens ?? u.promptTokenCount) - n(u.cached_input_tokens ?? u.cachedContentTokenCount) * (u.promptTokenCount != null ? 1 : 0) + n(u.cache_creation_input_tokens) + n(u.output_tokens ?? u.outputTokens ?? u.candidatesTokenCount);
    if (v > 0) return v;
  }
  for (const v of Object.values(o)) if (v && typeof v === 'object') { const x = usageIn(v, depth + 1); if (x) return x; }
  return 0;
}

let lines = 0;
function onLine(e) {
  lines++;
  if (FORMAT === 'claude') {
    if (e.type === 'assistant' && e.message) {
      const id = e.message.id || `m${seen.size}`;
      seen.set(id, Math.max(seen.get(id) || 0, tok(e.message.usage)));
      for (const c of e.message.content || []) {
        if (c.type === 'text' && c.text) say(`  ${short(c.text)}`);
        if (c.type === 'tool_use') say(`> ${c.name}: ${what(c.input)}`);
      }
    } else if (e.type === 'result') {
      const t = tok(e.usage);
      if (t > count()) { seen.clear(); seen.set('result', t); }
      if (typeof e.total_cost_usd === 'number') st.cost = e.total_cost_usd;
      if (e.is_error) st.reason = short(e.result || e.subtype || 'It ended with an error', 300);
    }
    st.tokens = count();
  } else if (FORMAT === 'codex') {
    if (e.type === 'thread.started' && e.thread_id) thread = String(e.thread_id).replace(/[^\w-]/g, '');
    const it = e.item || {};
    if (e.type === 'item.started' && it.type === 'command_execution') say(`> shell: ${short(it.command)}`);
    if (e.type === 'item.completed' && it.type === 'agent_message' && it.text) say(`  ${short(it.text)}`);
    if (e.type === 'item.completed' && it.type === 'error' && it.message) say(`! ${short(it.message, 300)}`);
    if (e.type === 'turn.failed' || e.type === 'error') st.reason = short((e.error && e.error.message) || e.message || 'It ended with an error', 300);
    if (e.type === 'turn.completed' && e.usage) seen.set('turn', Math.max(0, n(e.usage.input_tokens) - n(e.usage.cached_input_tokens)) + n(e.usage.cache_write_input_tokens) + n(e.usage.output_tokens));
    readRollout();
    st.tokens = Math.max(rollTokens, count());
  } else if (FORMAT === 'opencode') {
    const p = e.part || {};
    if (e.type === 'step_finish' && p.tokens) {
      const t = p.tokens;
      seen.set(p.id || `s${seen.size}`, n(t.input) + n(t.output) + n(t.reasoning) + n(t.cache && t.cache.write));
      if (typeof p.cost === 'number') st.cost = (st.cost || 0) + p.cost;
    }
    if (e.type === 'tool_use' && p.tool) say(`> ${p.tool}: ${what(p.state && p.state.input)}`);
    if (e.type === 'text' && p.text) say(`  ${short(p.text)}`);
    if (e.type === 'error') st.reason = short((e.error && (e.error.data && e.error.data.message || e.error.message || e.error.name)) || 'It ended with an error', 300);
    st.tokens = count();
  } else {
    const u = usageIn(e);
    if (u) { seen.set(e.id || e.message_id || `l${lines}`, u); st.tokensKnown = true; }
    const t = typeof e.text === 'string' ? e.text : typeof e.content === 'string' ? e.content : typeof e.result === 'string' ? e.result : null;
    if (t) say(`  ${short(t)}`);
    if (e.is_error || e.type === 'error') st.reason = short(e.error && (e.error.message || e.error) || e.message || e.result || 'It ended with an error', 300);
    st.tokens = count();
  }
  overCheck();
}

let buf = '';
child.stdout.on('data', (d) => {
  if (log) log.write(d);
  buf += d;
  let nl;
  while ((nl = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, nl);
    buf = buf.slice(nl + 1);
    let e = null;
    try { e = JSON.parse(line); } catch { if (line.trim()) say(short(line)); continue; }
    if (!e || typeof e !== 'object') continue;
    onLine(e);
  }
  write();
});
// The records the stream does not carry, read each second: Codex's rollout, Antigravity CLI's transcript.
function poll() {
  if (FORMAT === 'codex') { readRollout(); st.tokens = Math.max(rollTokens, count()); overCheck(); }
  if (FORMAT === 'antigravity') { const b = brainTokens(); if (b != null && b > 0) { st.tokensKnown = true; st.tokens = Math.max(b, count()); overCheck(); } }
}
child.stderr.on('data', (d) => { const s = short(d, 300); if (s) say(`! ${s}`); });

const timer = setInterval(() => {
  poll();
  write();
  if ((Date.now() - t0) / 1000 > maxS) stop(`the checker ran out of its budget: ${Math.round(maxS / 60)} min`);
}, 1000);

child.on('close', (code, sig) => {
  clearInterval(timer);
  poll();
  if (!st.tokensKnown) say('Its tokens are unknown: it reported none, so only its time was capped.');
  st.exit = code == null ? null : code;
  st.endedAt = new Date().toISOString();
  if (!over) {
    if (st.state !== 'failed') st.state = code === 0 ? 'done' : 'failed';
    if (st.state === 'failed' && !st.reason) st.reason = sig ? `It was stopped (${sig})` : `It ended with exit ${code}`;
  }
  write();
  say(over ? 'The checker stopped.' : `The checker is done (exit ${code == null ? sig : code}).`);
  if (log) log.end();
  setTimeout(() => process.exit(0), 100);
});
for (const s of ['SIGTERM', 'SIGHUP', 'SIGINT']) process.on(s, () => { if (!over) { over = 'stopped'; st.state = 'stopped'; st.reason = 'It was stopped'; write(); } try { child.kill('SIGTERM'); } catch { /* gone */ } setTimeout(() => process.exit(0), 3000).unref(); });
