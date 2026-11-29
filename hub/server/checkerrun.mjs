#!/usr/bin/env node
// The checker's run in its pane (docs/CHECKER.md section 8, server/checker.mjs
// starts it): the command the pane runs. It starts Claude Code in print mode
// with the prompt on its standard input, reads its stream (stream-json), and
// keeps the run to its budget whatever the model does:
//
// - the time: --minutes; the tokens: --tokens, counted as each message's new
//   input (input and cache writes) and its output, once per message (a
//   message's usage repeats on each of its parts); the context read again
//   from the cache at each turn is not counted;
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
const st = { state: 'running', pid: process.pid, child: null, startedAt: new Date(t0).toISOString(), tokens: 0, seconds: 0, exit: null, reason: null, endedAt: null, model: opts.model || null, cost: null };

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

say(`The checker, on ${opts.model || 'its model'}: ${Math.round(maxS / 60)} min and ${Math.round(maxT / 1000)}k tokens at most.`);
const child = spawn(cmd[0], cmd.slice(1), { stdio: ['pipe', 'pipe', 'pipe'] });
st.child = child.pid || null;
write();
child.stdin.on('error', () => {});
child.stdin.end(prompt);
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
    if (e.type === 'assistant' && e.message) {
      const id = e.message.id || `m${seen.size}`;
      seen.set(id, Math.max(seen.get(id) || 0, tok(e.message.usage)));
      for (const c of e.message.content || []) {
        if (c.type === 'text' && c.text) say(`  ${short(c.text)}`);
        if (c.type === 'tool_use') say(`> ${c.name}: ${short((c.input && (c.input.command || c.input.file_path || c.input.pattern || c.input.path)) || '')}`);
      }
    } else if (e.type === 'result') {
      const n = tok(e.usage);
      if (n > count()) { seen.clear(); seen.set('result', n); }
      if (typeof e.total_cost_usd === 'number') st.cost = e.total_cost_usd;
      if (e.is_error) st.reason = short(e.result || e.subtype || 'It ended with an error', 300);
    }
    st.tokens = count();
    if (st.tokens > maxT) stop(`the checker ran out of its budget: ${Math.round(st.tokens / 1000)}k tokens of ${Math.round(maxT / 1000)}k`);
  }
  write();
});
child.stderr.on('data', (d) => { const s = short(d, 300); if (s) say(`! ${s}`); });

const timer = setInterval(() => {
  write();
  if ((Date.now() - t0) / 1000 > maxS) stop(`the checker ran out of its budget: ${Math.round(maxS / 60)} min`);
}, 1000);

child.on('close', (code, sig) => {
  clearInterval(timer);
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
