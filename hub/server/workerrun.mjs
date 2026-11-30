#!/usr/bin/env node
// A worker on a structured transport (docs/WORKERS.md section 2, phase 3
// step 1): the command its pane runs. server/workers.mjs starts it in a
// ravenryd pane labelled ravenry.role=worker, ravenry.transport=stream, so it
// lives through a hub restart and an app quit, and the worker's own `ravenry`
// calls and hooks keep their pane (RAVENRY_PANE).
//
// It runs the person's own, unmodified `claude` in print mode with
// stream-json in and out, and its permission prompts sent here over stdio:
//
//   claude -p --input-format stream-json --output-format stream-json
//          --verbose --permission-prompt-tool stdio
//          --session-id <id> | --resume <id>  [--allowedTools <rules>]
//
// Never --bare, never an API key, never a credential read or passed: it is
// the person's claude on the person's login, as the terminal runs it.
//
// It keeps, in --dir:
//   events.jsonl   every line the stream said, raw (0600, rotated at 20 MB)
//   status.json    the state the hub reads (state, drive, session, model,
//                  the call it makes now, the request open, the turn)
//   sock           a unix socket for the hub, one JSON line each way:
//                  status, say, answer, stop, takeover, handback
// and prints one readable line per thing said and per call in its pane, so
// the pane is the worker's live log.
//
// Take over: T in the pane, or `takeover` on the socket (the Desk's Open in
// terminal): the turn is stopped, the print-mode process ends (its stdin
// closed), and the real `claude --resume <id>` TUI runs in this same pane on
// the same session. Quitting it, or `handback` (Back to cards), resumes the
// session in print mode here. One driver at a time, always.
//
//   node workerrun.mjs --dir D --session ID [--resume] [--prompt FILE] [--name WORDS] -- CLAUDE

import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { callOf as callWords, sessionRulesOf, printArgs, tuiArgs } from './workerclaude.mjs';

const argv = process.argv.slice(2);
const dash = argv.indexOf('--');
const opts = {};
for (let i = 0; i < (dash < 0 ? argv.length : dash); i++) {
  const k = argv[i].replace(/^--/, '');
  if (k === 'resume') { opts.resume = true; continue; }
  opts[k] = argv[i + 1];
  i++;
}
const BIN = dash < 0 ? null : argv[dash + 1];
const DIR = opts.dir;
const EVENTS = DIR ? path.join(DIR, 'events.jsonl') : null;
const STATUS = DIR ? path.join(DIR, 'status.json') : null;
// A unix socket's path is short on macOS (104 bytes): a long data folder's
// socket goes in this user's own temporary folder, and status.json says where.
export function sockPath(dir) {
  const p = path.join(dir, 'sock');
  return Buffer.byteLength(p) < 100 ? p : path.join(os.tmpdir(), `ravenry-worker-${crypto.createHash('sha256').update(dir).digest('hex').slice(0, 12)}.sock`);
}
const SOCK = DIR ? sockPath(DIR) : null;
const ROTATE = 20 * 1024 * 1024;
const NAME = opts.name || 'Claude Code';
// The person's own account names, which their claude needs to find their own sign-in (macOS's keychain item is the
// account's: with no USER it says "Not logged in"); a pane started with a short environment may lack them. Nothing
// else of the environment is changed, and no credential is ever read or passed.
const ME = (() => { try { return os.userInfo().username; } catch { return null; } })();
const ENV = { ...process.env, ...(!process.env.USER && ME ? { USER: ME } : {}), ...(!process.env.LOGNAME && ME ? { LOGNAME: ME } : {}) };

// ------------------------------------------------------------ the state

const st = {
  v: 1, pid: process.pid, child: null, state: 'starting', drive: 'cards', sock: SOCK,
  session: opts.session || null, model: null, version: null, cwd: process.cwd(),
  startedAt: new Date().toISOString(), updatedAt: null,
  working: false, turnAt: null, turnEndAt: null,
  now: null, said: null, request: null, answers: [], queued: 0,
  sessionRules: [], limit: null, error: null,
  takeoverAt: null, handbackAt: null, endedAt: null,
};

let writeAt = 0;
function write() {
  st.updatedAt = new Date().toISOString();
  writeAt = Date.now();
  if (!STATUS) return;
  try {
    const tmp = STATUS + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(st) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, STATUS);
  } catch { /* the hub reads the next one */ }
}

let logBytes = 0;
try { logBytes = EVENTS ? fs.statSync(EVENTS).size : 0; } catch { logBytes = 0; }
function record(line) {
  if (!EVENTS) return;
  try {
    if (logBytes > ROTATE) { fs.renameSync(EVENTS, EVENTS.replace(/\.jsonl$/, '.1.jsonl')); logBytes = 0; }
    fs.appendFileSync(EVENTS, line + '\n', { mode: 0o600 });
    logBytes += Buffer.byteLength(line) + 1;
  } catch { /* the stream goes on */ }
}

// ------------------------------------------------------------ the pane's log

const tty = !!process.stdout.isTTY;
const C = { dim: 90, you: 33, run: 34, said: 35, asks: 33, read: 37, bad: 31, ok: 32 };
const col = (c, s) => (tty ? `\x1b[${c}m${s}\x1b[0m` : s);
const bold = (c, s) => (tty ? `\x1b[1;${c}m${s}\x1b[0m` : s);
const clock = () => new Date().toTimeString().slice(0, 8);
const one = (s, n = 200) => { const x = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
function say(kind, text, c = C.read) {
  if (st.drive !== 'cards') return;
  process.stdout.write(`${col(C.dim, clock())}  ${bold(c, kind.padEnd(5))} ${text}\n`);
}
const note = (text) => { if (st.drive === 'cards') process.stdout.write(`${col(C.dim, text)}\n`); };

// ------------------------------------------------------------ the stream process

let child = null;
let tui = null;
let buf = '';
let started = false;
const waiting = []; // what the person said while a request was open: sent once it is answered
let calls = new Map(); // tool_use_id -> the call, while it runs

// The person's "Allow for this session" answers are kept for as long as this
// work runs: a takeover and a hand back start a new process.
const claudeArgs = (resume) => printArgs({ session: st.session, resume, allowed: st.sessionRules });
const callOf = (name, input) => callWords(name, input, st.cwd);

function send(o) {
  if (!child || !child.stdin || child.stdin.destroyed) return false;
  const s = JSON.stringify(o);
  record(JSON.stringify({ sent: o }));
  try { child.stdin.write(s + '\n'); return true; } catch { return false; }
}

function userMessage(text) {
  return { type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null, session_id: st.session };
}

function startStream({ resume, prompt = null }) {
  if (!BIN) { st.state = 'failed'; st.error = 'No claude to run.'; write(); return; }
  buf = '';
  calls = new Map();
  st.state = 'starting';
  st.drive = 'cards';
  st.request = null;
  write();
  child = spawn(BIN, claudeArgs(resume), { stdio: ['pipe', 'pipe', 'pipe'], env: ENV });
  st.child = child.pid || null;
  child.stdin.on('error', () => {});
  child.on('error', (e) => { st.state = 'failed'; st.error = `${NAME} did not start: ${e.message}`; say('Error', st.error, C.bad); write(); });
  child.stdout.on('data', (d) => {
    buf += d;
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      if (!line.trim()) continue;
      record(line);
      let e = null;
      try { e = JSON.parse(line); } catch { note(one(line)); continue; }
      if (e && typeof e === 'object') onEvent(e);
    }
    write();
  });
  child.stderr.on('data', (d) => { const s = one(d, 300); if (s) note(`! ${s}`); });
  const me = child;
  child.on('close', (code, sig) => {
    if (child !== me) return;
    child = null;
    st.child = null;
    st.working = false;
    calls.clear();
    if (st.request) { st.request = null; }
    if (takingOver) return; // the TUI comes next
    if (ending) return;
    // It ended by itself (a sign-in it lacks, a crash): the runner stays, says why on the Desk, and the next words sent
    // start it again on the same session; Open in terminal gives the person its own terminal to put it right.
    st.state = 'stopped';
    st.error = st.error || (code === 0 ? `${NAME} stopped.` : `${NAME} stopped (${code == null ? sig : `exit ${code}`}).`);
    say('Ended', `${st.error} Write to it on the Desk to start it again, or press T for its terminal.`, C.bad);
    write();
  });
  send({ type: 'control_request', request_id: `init-${Date.now()}`, request: { subtype: 'initialize' } });
  if (prompt) sayNow(prompt, 'you');
}

// The person's words (or Ravenry's line for them) as the next user message.
function sayNow(text, by) {
  st.working = true;
  st.turnAt = st.turnAt && st.state === 'working' ? st.turnAt : new Date().toISOString();
  st.state = 'working';
  if (!st.now) st.now = { text: 'Working', verb: 'Working', code: '', at: st.turnAt };
  say('You', one(text, 400), C.you);
  send(userMessage(text));
  write();
  return by;
}

function onEvent(e) {
  if (e.type === 'control_response') {
    const r = e.response && e.response.response;
    if (r && r.account && !st.account) st.account = { subscriptionType: r.account.subscriptionType || null };
    return;
  }
  if (e.type === 'system' && e.subtype === 'init') {
    if (e.session_id) st.session = e.session_id;
    st.model = e.model || st.model;
    st.version = e.claude_code_version || st.version;
    if (!started) { started = true; note(`${NAME} ${st.version || ''} on ${st.model || 'its model'}, session ${st.session}.`); }
    if (st.state === 'starting') st.state = st.working ? 'working' : 'idle';
    return;
  }
  if (e.type === 'system' && e.subtype === 'api_retry') { say('Retry', one(e.error || 'the API asked to wait'), C.bad); return; }
  if (e.type === 'rate_limit_event' && e.rate_limit_info) { st.limit = e.rate_limit_info; return; }
  if (e.type === 'assistant' && e.message) {
    if (!st.working) { st.working = true; st.turnAt = new Date().toISOString(); }
    st.state = st.request ? 'asking' : 'working';
    // A message the CLI made itself (an error it says) names a model of its own ("<synthetic>"): not the worker's.
    if (e.message.model && !String(e.message.model).startsWith('<')) st.model = e.message.model;
    for (const c of e.message.content || []) {
      if (c.type === 'text' && c.text && c.text.trim()) {
        st.said = { text: one(c.text, 600), at: new Date().toISOString() };
        st.now = { text: one(c.text.split(/(?<=[.!?])\s/)[0], 200), verb: '', code: '', at: st.said.at };
        say('Said', one(c.text, 600), C.said);
      }
      if (c.type === 'tool_use') {
        const k = callOf(c.name, c.input);
        calls.set(c.id, { name: c.name, input: c.input, at: new Date().toISOString(), k });
        st.now = { text: [k.verb, k.code].filter(Boolean).join(' '), verb: k.verb, code: k.code, tool: c.name, at: new Date().toISOString() };
        say(k.kind, k.code || c.name, k.kind === 'Run' ? C.run : C.read);
      }
    }
    return;
  }
  if (e.type === 'user' && e.message && Array.isArray(e.message.content)) {
    for (const c of e.message.content) {
      if (c.type === 'tool_result') {
        const call = calls.get(c.tool_use_id);
        calls.delete(c.tool_use_id);
        const text = typeof c.content === 'string' ? c.content : Array.isArray(c.content) ? c.content.map((x) => x.text || '').join(' ') : '';
        const first = one(String(text).split('\n').find((l) => l.trim()) || '', 200);
        if (c.is_error) say('', col(C.bad, first || 'it failed'));
        else if (call && call.name === 'Bash' && first && !/^\(Bash completed with no output\)$/.test(first)) say('', col(C.dim, first));
        if (!calls.size && st.now && st.now.tool) st.now = { ...st.now, done: true };
      }
      if (c.type === 'text' && /^\[Request interrupted/.test(c.text || '')) say('Stop', 'Stopped.', C.dim);
    }
    return;
  }
  if (e.type === 'control_request' && e.request) {
    const r = e.request;
    if (r.subtype === 'can_use_tool') {
      const k = callOf(r.tool_name, r.input);
      st.request = {
        id: e.request_id, tool: r.tool_name, display: r.display_name || r.tool_name, input: r.input || {},
        description: r.description || (r.input && r.input.description) || null,
        suggestions: Array.isArray(r.permission_suggestions) ? r.permission_suggestions : [],
        blocked: r.blocked_path || null, toolUseId: r.tool_use_id || null, reason: r.decision_reason || null,
        at: new Date().toISOString(), verb: k.verb, code: k.code,
      };
      st.state = 'asking';
      st.now = { text: `Asks: ${r.tool_name} ${k.code}`.trim(), verb: k.verb, code: k.code, tool: r.tool_name, asks: true, at: st.request.at };
      say('Asks', `${r.tool_name} ${k.code}`.trim(), C.asks);
      note('       It waits for you: the card is on your Desk and your phone.');
      write();
      return;
    }
    // A request this runner does not know: answered with an error, so the assistant never hangs on it.
    send({ type: 'control_response', response: { subtype: 'error', request_id: e.request_id, error: `Ravenry does not handle ${r.subtype}.` } });
    return;
  }
  if (e.type === 'result') {
    st.working = false;
    st.turnEndAt = new Date().toISOString();
    if (!st.request) st.state = 'idle';
    calls.clear();
    if (e.is_error && e.subtype !== 'error_during_execution') { st.error = one(e.result || e.subtype, 300); say('Error', st.error, C.bad); }
    else st.error = null;
    if (st.said) st.now = { text: st.said.text.split(/(?<=[.!?])\s/)[0], verb: '', code: '', at: st.turnEndAt, rest: true };
    note(`       Turn over${typeof e.duration_ms === 'number' ? ` (${Math.round(e.duration_ms / 1000)} s)` : ''}. Waiting for you.`);
    write();
  }
  // Anything else (stream deltas, status) is in events.jsonl and changes nothing here.
}

// ------------------------------------------------------------ the person's answers

// `answer`: { request, allow, scope: once|session, command?, message?, by }.
function answerRequest(a) {
  const r = st.request;
  if (!r || !a || a.request !== r.id) return { ok: false, error: 'That request is not open any more.' };
  const by = a.by === 'phone' ? ', from the phone' : '';
  let response;
  let words;
  if (a.allow) {
    const input = { ...r.input };
    const edited = typeof a.command === 'string' && a.command.trim() && r.tool === 'Bash' && a.command.trim() !== String(r.input.command || '').trim();
    if (edited) input.command = a.command.trim();
    response = { behavior: 'allow', updatedInput: input };
    if (a.scope === 'session') {
      const rules = sessionRulesOf(r);
      if (rules.length) {
        response.updatedPermissions = [{ type: 'addRules', rules, behavior: 'allow', destination: 'session' }];
        for (const x of rules) { const w = x.ruleContent ? `${x.toolName}(${x.ruleContent})` : x.toolName; if (!st.sessionRules.includes(w)) st.sessionRules.push(w); }
      }
      words = `Allowed for this session${by}`;
    } else words = edited ? `Allowed with your edit${by}: ${one(input.command, 200)}` : `Allowed once${by}`;
  } else {
    const why = typeof a.message === 'string' && a.message.trim() ? a.message.trim() : '';
    response = { behavior: 'deny', message: why ? `The person refused this. Their reason: ${why}` : 'The person refused this.' };
    words = `Refused${by}${why ? `: ${one(why, 200)}` : ''}`;
  }
  send({ type: 'control_response', response: { subtype: 'success', request_id: r.id, response } });
  say('You', words, C.you);
  st.answers = [...st.answers, { request: r.id, allow: !!a.allow, scope: a.scope || 'once', at: new Date().toISOString(), by: a.by || null }].slice(-5);
  st.request = null;
  st.state = st.working ? 'working' : 'idle';
  if (st.now && st.now.asks) st.now = { ...st.now, asks: false, text: [st.now.verb, st.now.code].filter(Boolean).join(' ') };
  // What the person said while it asked goes now.
  while (waiting.length) sayNow(waiting.shift(), 'you');
  st.queued = waiting.length;
  write();
  return { ok: true };
}

// ------------------------------------------------------------ take over, hand back

let takingOver = false;
let ending = false;

async function takeover() {
  if (st.drive !== 'cards' || takingOver) return { ok: false, error: 'Its terminal is open already.' };
  takingOver = true;
  if (st.working && child) {
    send({ type: 'control_request', request_id: `stop-${Date.now()}`, request: { subtype: 'interrupt' } });
    await waitFor(() => !st.working, 4000);
  }
  if (child) {
    const c = child;
    try { c.stdin.end(); } catch { /* gone */ }
    const gone = await waitFor(() => child !== c, 5000);
    if (!gone) { try { c.kill('SIGTERM'); } catch { /* gone */ } await waitFor(() => child !== c, 3000); }
  }
  st.request = null;
  st.working = false;
  st.drive = 'terminal';
  st.state = 'terminal';
  st.takeoverAt = new Date().toISOString();
  write();
  process.stdout.write(`\n${col(C.dim, `${clock()}  Its terminal, on the same session. Quit it (or Back to cards on the Desk) to give it back to the cards.`)}\n\n`);
  keys(false);
  tui = spawn(BIN, tuiArgs(st.session), { stdio: 'inherit', env: ENV });
  st.child = tui.pid || null;
  write();
  const me = tui;
  tui.on('error', (e) => { process.stdout.write(`${NAME} did not start: ${e.message}\n`); });
  tui.on('exit', () => {
    if (tui !== me) return;
    tui = null;
    takingOver = false;
    if (ending) return;
    st.handbackAt = new Date().toISOString();
    // Its terminal's screen goes; the log starts again under its head.
    process.stdout.write('\x1b[2J\x1b[3J\x1b[H');
    head();
    st.drive = 'cards';
    keys(true);
    say('Back', `Back to cards: ${NAME} goes on here, on the same session.`, C.ok);
    startStream({ resume: true });
  });
  return { ok: true };
}

let handingBack = false;
function handback() {
  if (!tui) return { ok: false, error: 'Its terminal is not open.' };
  if (handingBack) return { ok: true };
  handingBack = true;
  const t = tui;
  // Its own quit (Ctrl-C twice), then harder if it does not go.
  try { t.kill('SIGINT'); } catch { /* gone */ }
  setTimeout(() => { if (tui === t) { try { t.kill('SIGINT'); } catch { /* gone */ } } }, 500);
  setTimeout(() => { if (tui === t) { try { t.kill('SIGTERM'); } catch { /* gone */ } } }, 6000);
  setTimeout(() => { if (tui === t) { try { t.kill('SIGKILL'); } catch { /* gone */ } } }, 12000);
  const done = () => { handingBack = false; };
  t.on('exit', done);
  return { ok: true };
}

function waitFor(fn, ms) {
  return new Promise((resolve) => {
    const end = Date.now() + ms;
    const go = () => { if (fn()) return resolve(true); if (Date.now() > end) return resolve(false); setTimeout(go, 50); };
    go();
  });
}

// ------------------------------------------------------------ the pane's keys

function onKey(d) {
  const s = String(d);
  if (st.drive !== 'cards') return;
  if (s === 't' || s === 'T') { takeover(); return; }
  if (s === '\x03') {
    if (st.working && child) { send({ type: 'control_request', request_id: `stop-${Date.now()}`, request: { subtype: 'interrupt' } }); note('       Stopping the turn.'); }
    else note(`       Nothing runs. Close the pane to end the worker, or press T for its terminal.`);
  }
}
function keys(on) {
  if (!process.stdin.isTTY) return;
  try {
    if (on) { process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.on('data', onKey); }
    else { process.stdin.off('data', onKey); process.stdin.setRawMode(false); process.stdin.pause(); }
  } catch { /* not a terminal */ }
}

// ------------------------------------------------------------ the hub's socket

function onRequest(q) {
  const op = q && q.op;
  if (op === 'status') return { ok: true, status: st };
  if (op === 'say') {
    const text = typeof q.text === 'string' ? q.text : '';
    if (!text.trim()) return { ok: false, error: 'Nothing to say.' };
    if (st.drive !== 'cards') return { ok: false, error: 'Its terminal is open: type there, or give it back to the cards first.' };
    // Stopped by itself: the person's words start it again on the same session.
    if (!child) { st.error = null; startStream({ resume: true, prompt: text }); return { ok: true, delivered: 'now', restarted: true }; }
    if (st.request) { waiting.push(text); st.queued = waiting.length; say('You', `${one(text, 300)} ${col(C.dim, '(sent once the card is answered)')}`, C.you); write(); return { ok: true, delivered: 'after the card', queued: true }; }
    const was = st.working;
    sayNow(text, q.by || 'you');
    return { ok: true, delivered: was ? 'after its current step' : 'now' };
  }
  if (op === 'answer') return answerRequest(q);
  if (op === 'stop') {
    if (!st.working || !child) return { ok: true, idle: true };
    send({ type: 'control_request', request_id: `stop-${Date.now()}`, request: { subtype: 'interrupt' } });
    return { ok: true };
  }
  if (op === 'takeover') { if (st.drive !== 'cards') return { ok: false, error: 'Its terminal is open already.' }; takeover(); return { ok: true }; }
  if (op === 'handback') return handback();
  return { ok: false, error: `Unknown: ${op}` };
}

let server = null;
function listen() {
  if (!SOCK) return;
  try { fs.unlinkSync(SOCK); } catch { /* none */ }
  server = net.createServer((c) => {
    let b = '';
    c.on('data', (d) => {
      b += d;
      let nl;
      while ((nl = b.indexOf('\n')) >= 0) {
        const line = b.slice(0, nl);
        b = b.slice(nl + 1);
        let q = null;
        try { q = JSON.parse(line); } catch { c.write(JSON.stringify({ ok: false, error: 'Send JSON.' }) + '\n'); continue; }
        let r;
        try { r = onRequest(q); } catch (e) { r = { ok: false, error: e.message }; }
        c.write(JSON.stringify(r) + '\n');
      }
    });
    c.on('error', () => {});
  });
  server.listen(SOCK, () => { try { fs.chmodSync(SOCK, 0o600); } catch { /* best */ } });
  server.on('error', (e) => note(`! The hub's socket: ${e.message}`));
}

// ------------------------------------------------------------ start

/** The log's head: what this pane is and how to take it over. */
function head() {
  process.stdout.write(`${bold(C.said, NAME)} ${col(C.dim, 'on cards: its permission requests come to your Desk and your phone as cards.')}\n`);
  process.stdout.write(`${col(C.dim, 'Press T here, or Open in terminal on the Desk, for its own terminal on the same session.')}\n\n`);
}

function end(sig) {
  if (ending) return;
  ending = true;
  st.state = 'ended';
  st.endedAt = new Date().toISOString();
  write();
  for (const c of [child, tui]) if (c) { try { c.kill('SIGTERM'); } catch { /* gone */ } }
  try { if (SOCK) fs.unlinkSync(SOCK); } catch { /* gone */ }
  setTimeout(() => process.exit(sig ? 0 : 0), 1500).unref();
}
for (const s of ['SIGTERM', 'SIGHUP']) process.on(s, () => end(s));
process.on('exit', () => { for (const c of [child, tui]) if (c) { try { c.kill('SIGTERM'); } catch { /* gone */ } } });

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  if (!DIR || !st.session || !BIN) {
    process.stderr.write('usage: workerrun.mjs --dir D --session ID [--resume] [--prompt FILE] -- CLAUDE\n');
    process.exit(2);
  }
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  let prompt = null;
  try { if (opts.prompt) prompt = fs.readFileSync(opts.prompt, 'utf8').trim() || null; } catch { prompt = null; }
  if (tty) process.stdout.write(`\x1b]0;${NAME}: cards\x07`);
  head();
  listen();
  keys(true);
  startStream({ resume: !!opts.resume, prompt });
  // A heartbeat, so the hub tells a live runner from one that died without a word.
  setInterval(() => { if (Date.now() - writeAt > 2000) write(); }, 2000);
}
