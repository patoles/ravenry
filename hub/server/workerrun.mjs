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
//   trace.jsonl    what it did in one shape, each with its time (the calls
//                  page reads it): you (the person's words, steered or
//                  not), call, result, said, asks, answer, stop, end
//   sock           a unix socket for the hub, one JSON line each way:
//                  status, say, answer, stop (with words: Stop and say
//                  this), takeover, handback
// and prints one readable line per thing said and per call in its pane, so
// the pane is the worker's live log.
//
// Its own questions (AskUserQuestion) come as a request too: each question
// is answered on its own (the hub makes one card at a time), and once every
// one has an answer they go back together, as its TUI sends them. Words
// sent while a turn runs go into that turn (Steer: Claude Code reads them
// after the call it is on); Stop interrupts the turn, and Stop with words
// sends them at once after (Stop and say this).
//
// Take over: T in the pane, or `takeover` on the socket (the Desk's Open in
// terminal): the turn is stopped, the print-mode process ends (its stdin
// closed), and the real `claude --resume <id>` TUI runs in this same pane on
// the same session. Quitting it, or `handback` (Back to cards), resumes the
// session in print mode here. One driver at a time, always.
//
//   node workerrun.mjs --dir D --session ID [--resume] [--terminal] [--prompt FILE]
//                      [--allowed JSON] [--name WORDS] -- CLAUDE
//
// --resume with --prompt: a runner that died started again on its session
// (the hub's words for it go first); --terminal: it starts in its terminal
// (Open in terminal on a worker whose runner had died); --allowed: the rules
// the person allowed for this session, kept from the runner before.

import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { callOf as callWords, sessionRulesOf, printArgs, tuiArgs } from './workerclaude.mjs';
import { codexTransport } from './workercodex.mjs';
import { opencodeTransport } from './workeropencode.mjs';
import { acpTransport, ACP_CLIS } from './workeracp.mjs';

const argv = process.argv.slice(2);
const dash = argv.indexOf('--');
const opts = {};
for (let i = 0; i < (dash < 0 ? argv.length : dash); i++) {
  const k = argv[i].replace(/^--/, '');
  if (k === 'resume' || k === 'terminal') { opts[k] = true; continue; }
  opts[k] = argv[i + 1];
  i++;
}
const BIN = dash < 0 ? null : argv[dash + 1];
const DIR = opts.dir;
const EVENTS = DIR ? path.join(DIR, 'events.jsonl') : null;
const STATUS = DIR ? path.join(DIR, 'status.json') : null;
const TRACE = DIR ? path.join(DIR, 'trace.jsonl') : null;
// A unix socket's path is short on macOS (104 bytes): a long data folder's
// socket goes in this user's own temporary folder, and status.json says where.
export function sockPath(dir) {
  const p = path.join(dir, 'sock');
  return Buffer.byteLength(p) < 100 ? p : path.join(os.tmpdir(), `ravenry-worker-${crypto.createHash('sha256').update(dir).digest('hex').slice(0, 12)}.sock`);
}
const SOCK = DIR ? sockPath(DIR) : null;
const ROTATE = 20 * 1024 * 1024;
// Which assistant it runs: Claude Code on stream-json; Codex on its app-server (step 4, server/workercodex.mjs);
// OpenCode on its own `opencode serve` (step 5, server/workeropencode.mjs); Antigravity CLI on ACP (step 5,
// server/workeracp.mjs).
const ASSISTANT = opts.assistant || 'claude';
const CODEX = ASSISTANT === 'codex';
const OPENCODE = ASSISTANT === 'opencode';
const ACP = !!ACP_CLIS[ASSISTANT];
const NAME = opts.name || ({ codex: 'Codex', opencode: 'OpenCode', antigravity: 'Antigravity CLI' }[ASSISTANT] || 'Claude Code');
// The person's own account names, which their claude needs to find their own sign-in (macOS's keychain item is the
// account's: with no USER it says "Not logged in"); a pane started with a short environment may lack them. Nothing
// else of the environment is changed, and no credential is ever read or passed.
const ME = (() => { try { return os.userInfo().username; } catch { return null; } })();
const ENV = { ...process.env, ...(!process.env.USER && ME ? { USER: ME } : {}), ...(!process.env.LOGNAME && ME ? { LOGNAME: ME } : {}) };
// Its print-mode process is told it runs on cards, so the hand-off's Stop hook stands down there (the hub sends the
// hand-off as a turn of its own, docs/WORKERS.md section 7); its terminal after a takeover is a terminal, as today.
const STREAM_ENV = { ...ENV, RAVENRY_TRANSPORT: 'stream' };

// ------------------------------------------------------------ the state

const st = {
  v: 1, pid: process.pid, child: null, state: 'starting', drive: 'cards', sock: SOCK,
  session: opts.session || null, model: null, version: null, cwd: process.cwd(),
  startedAt: new Date().toISOString(), updatedAt: null,
  working: false, turnAt: null, turnEndAt: null,
  now: null, said: null, request: null, answers: [], queued: 0,
  sessionRules: (() => { try { const a = JSON.parse(opts.allowed || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string').slice(0, 50) : []; } catch { return []; } })(),
  limit: null, error: null, stoppedAt: null, steeredAt: null,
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

// What it did, in one shape with its time, for the calls page (server/workers.mjs callsOf).
let traceBytes = 0;
try { traceBytes = TRACE ? fs.statSync(TRACE).size : 0; } catch { traceBytes = 0; }
function journal(o) {
  if (!TRACE) return;
  try {
    const line = JSON.stringify({ at: new Date().toISOString(), ...o });
    if (traceBytes > ROTATE / 4) { fs.renameSync(TRACE, TRACE.replace(/\.jsonl$/, '.1.jsonl')); traceBytes = 0; }
    fs.appendFileSync(TRACE, line + '\n', { mode: 0o600 });
    traceBytes += Buffer.byteLength(line) + 1;
  } catch { /* the stream goes on */ }
}
// A call's input as the calls page names it: its own words, never a whole file written.
function inputOf(i = {}) {
  const out = {};
  for (const k of ['command', 'file_path', 'notebook_path', 'path', 'pattern', 'glob', 'url', 'query', 'description', 'run_in_background']) if (i[k] != null) out[k] = typeof i[k] === 'string' ? i[k].slice(0, 2000) : i[k];
  if (typeof i.prompt === 'string') out.prompt = i.prompt.slice(0, 300);
  return out;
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
const afterTurn = []; // lines that are a turn of their own (the hand-off request): sent once the turn running ends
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

let prepared = false;
function startStream({ resume, prompt = null }) {
  if (!BIN) { st.state = 'failed'; st.error = `No ${path.basename(BIN || ASSISTANT)} to run.`; write(); return; }
  // A server that outlived its terminal (OpenCode, Back to cards): the same server, its events again.
  if (tp && tp.keepsServer && child) {
    st.drive = 'cards'; st.state = 'starting'; st.request = null; write();
    tp.begin({ resume: true, prompt }).catch((e) => { st.state = 'stopped'; st.error = `${NAME} did not start: ${e.message}`; write(); });
    return;
  }
  // OpenCode's server: a port of its own, chosen before each start.
  if (tp && tp.prepare && !prepared) {
    prepared = true;
    tp.prepare().then(() => startStream({ resume, prompt }), (e) => { prepared = false; st.state = 'stopped'; st.error = `${NAME} did not start: ${e.message}`; write(); });
    return;
  }
  prepared = false;
  buf = '';
  calls = new Map();
  st.state = 'starting';
  st.drive = 'cards';
  st.request = null;
  write();
  if (tp) tp.reset();
  child = spawn(BIN, tp ? tp.args(resume) : claudeArgs(resume), { stdio: ['pipe', 'pipe', 'pipe'], env: tp && tp.env ? tp.env(STREAM_ENV) : STREAM_ENV });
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
      // A server's own words (OpenCode says where it listens): its transport's.
      if (tp && tp.onText && line[0] !== '{' && tp.onText(line)) continue;
      let e = null;
      try { e = JSON.parse(line); } catch { note(one(line)); continue; }
      if (e && typeof e === 'object') { if (tp) tp.onMessage(e); else onEvent(e); }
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
    if (tp) { tp.reset(); if (tp.gone) tp.gone(); }
    if (st.request) { st.request = null; }
    if (takingOver) return; // the TUI comes next
    if (ending) return;
    // A Stop it did not honour (section 4): ended, and the session goes on in a new process.
    if (forced) { forced = false; const then = forcedSay; forcedSay = null; say('Stop', 'It did not stop, so Ravenry ended it; it goes on on the same session.', C.dim); startStream({ resume: true, prompt: then }); return; }
    // It ended by itself (a sign-in it lacks, a crash): the runner stays, says why on the Desk, and the next words sent
    // start it again on the same session; Open in terminal gives the person its own terminal to put it right.
    st.state = 'stopped';
    st.error = st.error || (code === 0 ? `${NAME} stopped.` : `${NAME} stopped (${code == null ? sig : `exit ${code}`}).`);
    say('Ended', `${st.error} Write to it on the Desk to start it again, or press T for its terminal.`, C.bad);
    write();
  });
  // Codex, OpenCode, ACP: its own start (initialize, its session started or resumed), then the first words.
  if (tp) { tp.begin({ resume, prompt }).catch((e) => { st.state = 'stopped'; st.error = `${NAME} did not start: ${e.message}`; write(); }); return; }
  send({ type: 'control_request', request_id: `init-${Date.now()}`, request: { subtype: 'initialize' } });
  if (prompt) sayNow(prompt, 'you');
}

// Who sent a line Ravenry sent for the person, as its pane's log says it (the person's own words are "You").
const SENT = { checker: 'the checker', handoff: 'the hand-off', plan: 'its plan', talk: 'Talk', review: 'a review', page: 'a page', filmstrip: 'a filmstrip', checks: 'the Desk' };

// The person's words (or Ravenry's line for them) as the next user message.
// Said while a turn runs, they go into that turn (Steer): Claude Code reads them after the call it is on.
function sayNow(text, by, { fresh = false } = {}) {
  const steer = !fresh && st.working && st.state !== 'starting';
  st.working = true;
  st.turnAt = st.turnAt && st.state === 'working' ? st.turnAt : new Date().toISOString();
  st.state = 'working';
  if (!st.now) st.now = { text: 'Working', verb: 'Working', code: '', at: st.turnAt };
  if (steer) st.steeredAt = new Date().toISOString();
  if (SENT[by]) say('Sent', `${col(C.dim, `(${SENT[by]})`)} ${one(text, 400)}`, C.you);
  else say('You', steer ? `Steered: "${one(text, 400)}"` : one(text, 400), C.you);
  journal({ k: 'you', text: String(text).slice(0, 4000), ...(steer ? { steer: true } : {}), ...(by && by !== 'you' ? { by } : {}) });
  // Codex: turn/steer into the running turn, else turn/start; OpenCode: prompt_async (taken in after the call in
  // flight); ACP: session/prompt (taken in, measured); Claude Code: a user message on its stdin.
  if (tp) tp.say(String(text), steer);
  else send(userMessage(text));
  write();
  return steer;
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
        journal({ k: 'said', text: String(c.text).slice(0, 16000) });
      }
      if (c.type === 'tool_use') {
        const k = callOf(c.name, c.input);
        calls.set(c.id, { name: c.name, input: c.input, at: new Date().toISOString(), k });
        // Its question is said as its request (asks), not as a call.
        if (c.name !== 'AskUserQuestion') journal({ k: 'call', id: c.id, name: c.name, input: inputOf(c.input) });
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
        if (!call || call.name !== 'AskUserQuestion') journal({ k: 'result', id: c.tool_use_id, err: !!c.is_error, text: String(text).slice(0, 16000) });
        if (c.is_error) say('', col(C.bad, first || 'it failed'));
        else if (call && call.name === 'Bash' && first && !/^\(Bash completed with no output\)$/.test(first)) say('', col(C.dim, first));
        if (!calls.size && st.now && st.now.tool) st.now = { ...st.now, done: true };
      }
      if (c.type === 'text' && /^\[Request interrupted/.test(c.text || '')) { say('Stop', 'Stopped.', C.dim); journal({ k: 'stop' }); }
    }
    return;
  }
  if (e.type === 'control_request' && e.request) {
    const r = e.request;
    if (r.subtype === 'can_use_tool' && r.tool_name === 'AskUserQuestion') {
      // Its own question(s): each one a card, one at a time; the answers go back together.
      const qs = (Array.isArray(r.input && r.input.questions) ? r.input.questions : []).slice(0, 8).map((q) => ({
        question: String((q && q.question) || '').slice(0, 2000), header: q && q.header ? String(q.header).slice(0, 60) : null, multi: !!(q && q.multiSelect),
        options: (Array.isArray(q && q.options) ? q.options : []).slice(0, 8).map((o) => ({ label: String((o && o.label) || '').slice(0, 200), description: o && o.description ? String(o.description).slice(0, 400) : null, preview: o && typeof o.preview === 'string' && o.preview.trim() ? o.preview.slice(0, 20000) : null })),
      }));
      st.request = { id: e.request_id, tool: 'AskUserQuestion', kind: 'question', input: r.input || {}, questions: qs, answers: {}, toolUseId: r.tool_use_id || null, at: new Date().toISOString(), verb: 'Asks', code: '' };
      st.state = 'asking';
      const q0 = qs[0] ? qs[0].question : 'a question';
      st.now = { text: `Asks: ${one(q0, 200)}`, verb: '', code: '', tool: 'AskUserQuestion', asks: true, at: st.request.at };
      say('Asks', qs.length > 1 ? `${one(q0, 300)} (and ${qs.length - 1} more)` : one(q0, 300), C.asks);
      note('       It waits for you: the question is on your Desk and your phone.');
      journal({ k: 'asks', request: e.request_id, tool: 'AskUserQuestion', questions: qs.map((q) => q.question) });
      write();
      return;
    }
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
      journal({ k: 'asks', request: e.request_id, tool: r.tool_name, code: k.code, ...(r.tool_use_id ? { call: r.tool_use_id } : {}) });
      write();
      return;
    }
    // A request this runner does not know: answered with an error, so the assistant never hangs on it.
    if (r.subtype === 'interrupt' || r.subtype === 'cancel') return;
    send({ type: 'control_response', response: { subtype: 'error', request_id: e.request_id, error: `Ravenry does not handle ${r.subtype}.` } });
    return;
  }
  // A request the assistant withdrew itself (a stop while it asked): its card closes.
  if (e.type === 'control_cancel_request') {
    if (st.request && (!e.request_id || e.request_id === st.request.id)) { st.request = null; st.state = st.working ? 'working' : 'idle'; write(); }
    return;
  }
  if (e.type === 'result') {
    st.working = false;
    st.turnEndAt = new Date().toISOString();
    // A turn that ended holds no request open any more (one withdrawn by a stop).
    st.request = null;
    st.state = 'idle';
    calls.clear();
    clearStopTimers();
    turnOver();
    journal({ k: 'end', ok: !e.is_error, ...(typeof e.duration_ms === 'number' ? { ms: e.duration_ms } : {}), ...(e.is_error && e.subtype !== 'error_during_execution' ? { error: one(e.result || e.subtype, 300) } : {}), ...(e.subtype === 'error_during_execution' ? { stopped: true } : {}) });
    if (e.is_error && e.subtype !== 'error_during_execution') { st.error = one(e.result || e.subtype, 300); say('Error', st.error, C.bad); }
    else st.error = null;
    if (st.said) st.now = { text: st.said.text.split(/(?<=[.!?])\s/)[0], verb: '', code: '', at: st.turnEndAt, rest: true };
    note(`       Turn over${typeof e.duration_ms === 'number' ? ` (${Math.round(e.duration_ms / 1000)} s)` : ''}. Waiting for you.`);
    write();
  }
  // Anything else (stream deltas, status) is in events.jsonl and changes nothing here.
}

// A line that is a turn of its own, held while a turn ran, goes once it ended (after that turn's end is written).
function turnOver() {
  if (afterTurn.length) setImmediate(() => { if (!st.working && !st.request && child && st.drive === 'cards') { const x = afterTurn.shift(); st.queued = waiting.length + afterTurn.length; sayNow(x.text, x.by, { fresh: true }); } });
}

// ------------------------------------------------------------ the person's answers

// `answer`: { request, allow, scope: once|session, command?, message?, by }; for its question:
// { request, question (its index), answer (an option's label or the person's words), by }, or
// { request, allow: false, message } to answer none.
function answerRequest(a) {
  const r = st.request;
  if (!r || !a || a.request !== r.id) return { ok: false, error: 'That request is not open any more.' };
  const by = a.by === 'phone' ? ', from the phone' : '';
  if (tp) return r.kind === 'question' ? tp.answerQuestion(r, a, by) : tp.answerPermission(r, a, by);
  if (r.kind === 'question') return answerQuestion(r, a, by);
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
  return closeRequest(r, response, words, { allow: !!a.allow, scope: a.scope || 'once', by: a.by || null, ...(response.updatedInput && response.updatedInput.command !== r.input.command ? { command: response.updatedInput.command } : {}), ...(!a.allow && a.message ? { reason: String(a.message).slice(0, 500) } : {}) });
}

function answerQuestion(r, a, by) {
  if (a.allow === false) {
    const why = typeof a.message === 'string' && a.message.trim() ? a.message.trim() : '';
    const response = { behavior: 'deny', message: why ? `The person did not answer. Their words: ${why}` : 'The person did not answer the question.' };
    return closeRequest(r, response, `Did not answer${by}${why ? `: ${one(why, 200)}` : ''}`, { allow: false, by: a.by || null, ...(why ? { reason: why.slice(0, 500) } : {}) });
  }
  const q = r.questions[Number(a.question)];
  const ans = typeof a.answer === 'string' ? a.answer.trim() : '';
  if (!q) return { ok: false, error: 'It has no such question.' };
  if (!ans) return { ok: false, error: 'Say an answer.' };
  r.answers[q.question] = ans.slice(0, 4000);
  const left = r.questions.filter((x) => r.answers[x.question] == null);
  journal({ k: 'answer', request: r.id, question: q.question, text: ans.slice(0, 2000), ...(a.by ? { by: a.by } : {}) });
  if (left.length) {
    say('You', `Answered${by}: ${one(ans, 200)} (${left.length} more to answer)`, C.you);
    st.now = { ...st.now, text: `Asks: ${one(left[0].question, 200)}` };
    write();
    return { ok: true, more: left.length };
  }
  const response = { behavior: 'allow', updatedInput: { ...r.input, answers: { ...r.answers } } };
  return closeRequest(r, response, `Answered${by}: ${one(ans, 200)}`, { allow: true, answered: true, by: a.by || null }, true);
}

// The answer goes back on its request; what was said while it asked goes after it.
function closeRequest(r, response, words, rec, journaled = false) {
  if (tp) tp.respond(r, response);
  else send({ type: 'control_response', response: { subtype: 'success', request_id: r.id, response } });
  say('You', words, C.you);
  if (!journaled) journal({ k: 'answer', request: r.id, ...rec });
  st.answers = [...st.answers, { request: r.id, ...rec, at: new Date().toISOString() }].slice(-5);
  st.request = null;
  st.state = st.working ? 'working' : 'idle';
  if (st.now && st.now.asks) st.now = { ...st.now, asks: false, text: [st.now.verb, st.now.code].filter(Boolean).join(' ') };
  // What the person said while it asked goes now.
  while (waiting.length) sayNow(waiting.shift(), 'you');
  st.queued = waiting.length;
  write();
  return { ok: true };
}

// ------------------------------------------------------------ stop

// Stop (section 4): its interrupt; a turn that has not ended 10 s later gets SIGINT, and 10 s after that the
// process ends and the session goes on in a new one (with the words of Stop and say this, if any).
let stopTimers = [];
let forced = false;
let forcedSay = null;
function clearStopTimers() { for (const t of stopTimers) clearTimeout(t); stopTimers = []; }
function stopTurn(then = null) {
  st.stoppedAt = new Date().toISOString();
  journal({ k: 'stop', ...(then ? { then: String(then).slice(0, 4000) } : {}) });
  say('Stop', then ? `Stopping the turn, then: "${one(then, 300)}"` : 'Stopping the turn.', C.dim);
  if (tp) tp.interrupt();
  else send({ type: 'control_request', request_id: `stop-${Date.now()}`, request: { subtype: 'interrupt' } });
  clearStopTimers();
  const c = child;
  stopTimers.push(setTimeout(() => { if (child === c && st.working) { try { c.kill('SIGINT'); } catch { /* gone */ } } }, Number(process.env.RAVENRY_WORKER_STOP_MS || 10000)));
  stopTimers.push(setTimeout(() => { if (child === c && st.working) { forced = true; forcedSay = then; try { c.kill('SIGTERM'); } catch { /* gone */ } } }, 2 * Number(process.env.RAVENRY_WORKER_STOP_MS || 10000)));
  write();
}

// ------------------------------------------------------------ take over, hand back

let takingOver = false;
let ending = false;

async function takeover() {
  if (st.drive !== 'cards' || takingOver) return { ok: false, error: 'Its terminal is open already.' };
  takingOver = true;
  if (st.working && child) {
    if (tp) tp.interrupt();
    else send({ type: 'control_request', request_id: `stop-${Date.now()}`, request: { subtype: 'interrupt' } });
    await waitFor(() => !st.working, 4000);
  }
  // Its session let go of first (Codex thread/unsubscribe, ACP session/close, OpenCode its events), so the session
  // is its terminal's alone.
  if (child && tp && tp.release) await tp.release();
  // OpenCode's server stays: its terminal attaches to it.
  if (child && !(tp && tp.keepsServer)) {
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
  tui = spawn(BIN, tp ? (st.session || !CODEX ? tp.tuiArgs(st.session) : ['--no-daemon']) : tuiArgs(st.session), { stdio: 'inherit', env: tp && tp.tuiEnv ? tp.tuiEnv(ENV) : ENV });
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
  // Ctrl-C or Esc, as in its terminal: the turn stops.
  if (s === '\x03' || s === '\x1b') {
    if (st.working && child) stopTurn();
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

// ------------------------------------------------------------ the other transports

// Codex on its app-server (server/workercodex.mjs), OpenCode on its own server (server/workeropencode.mjs), an
// ACP CLI (server/workeracp.mjs): the runner's own state, journal and log handed to each, so its status.json,
// trace.jsonl and pane read as a Claude Code worker's.
const side = {
  st, NAME, C, one, col, write, journal, say, note, callOf, sayNow, closeRequest, clearStopTimers, turnOver, afterTurn, record,
  send: (o) => { if (!child || !child.stdin || child.stdin.destroyed) return false; const s = JSON.stringify(o); record(JSON.stringify({ sent: redact(o) })); try { child.stdin.write(s + '\n'); return true; } catch { return false; } },
};
const cx = CODEX ? codexTransport(side, { model: opts.model || null, fallback: opts.fallback || null }) : null;
const tp = cx || (OPENCODE ? opencodeTransport(side) : ACP ? acpTransport(side, { cli: ASSISTANT }) : null);
// A line it sent, as events.jsonl keeps it: a secret answer never written down.
function redact(o) {
  const a = o && o.result && o.result.answers;
  if (!a || typeof a !== 'object' || !st.request || st.request.kind !== 'question' || !(st.request.questions || []).some((q) => q.secret)) return o;
  const out = {};
  for (const [k, v] of Object.entries(a)) out[k] = (st.request.questions.find((q) => q.key === k) || {}).secret ? { answers: ['(a secret)'] } : v;
  return { ...o, result: { ...o.result, answers: out } };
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
    // A turn of its own (the hand-off request): never steered into the turn that runs; it waits for its end.
    if (q.fresh && st.working) { afterTurn.push({ text, by: q.by || 'you' }); st.queued = waiting.length + afterTurn.length; note(`       ${SENT[q.by] ? `A line from ${SENT[q.by]}` : 'Your words'} wait${SENT[q.by] ? 's' : ''} for this turn to end.`); write(); return { ok: true, delivered: 'after its turn', queued: true }; }
    const steered = sayNow(text, q.by || 'you');
    return { ok: true, delivered: steered ? 'into its turn' : 'now', ...(steered ? { steered: true } : {}) };
  }
  if (op === 'answer') return answerRequest(q);
  // Stop, and Stop and say this (`text`): the turn is interrupted, the words sent at once after it.
  if (op === 'stop') {
    const text = typeof q.text === 'string' && q.text.trim() ? q.text.trim() : null;
    if (st.drive !== 'cards') return { ok: false, error: 'Its terminal is open: stop it there.' };
    if (!child) { if (text) { st.error = null; startStream({ resume: true, prompt: text }); return { ok: true, restarted: true }; } return { ok: true, idle: true }; }
    const was = st.working;
    if (was) stopTurn(text);
    if (text) {
      // Its card, if one was open, is withdrawn with the turn: the words never answer it.
      if (st.request) { st.request = null; st.state = 'working'; }
      waiting.length = 0;
      st.queued = 0;
      // Codex, OpenCode and ACP take words sent while a turn is still active into that turn: they wait for its end.
      if (tp && was) { afterTurn.unshift({ text, by: q.by || 'you' }); st.queued = afterTurn.length; write(); }
      else sayNow(text, q.by || 'you', { fresh: true });
    }
    return { ok: true, ...(was ? {} : { idle: true }) };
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

// Who ended it (docs/WORKERS.md section 5): `closed`, its pane closed by the person (ravenryd sends SIGHUP, its
// daemon still there), or `system`, the Mac ending it (a reboot, a logout, ravenryd quitting: SIGTERM first, or
// SIGHUP with its daemon's socket already gone, ravenryd closes it before its panes). A worker the Mac ended goes on
// at the next start; one whose pane the person closed does not.
function whoEnded(sig) {
  if (sig === 'SIGTERM') return Promise.resolve('system');
  const sock = process.env.RAVENRY_SOCKET;
  if (!sock) return Promise.resolve('closed');
  return new Promise((resolve) => {
    const c = net.connect(sock);
    const t = setTimeout(() => { c.destroy(); resolve('system'); }, 250);
    c.on('connect', () => { clearTimeout(t); c.destroy(); resolve('closed'); });
    c.on('error', () => { clearTimeout(t); resolve('system'); });
  });
}

async function end(sig) {
  if (ending) return;
  ending = true;
  const by = await whoEnded(sig).catch(() => 'closed');
  st.state = 'ended';
  st.endedAt = new Date().toISOString();
  st.endedBy = by;
  st.endSignal = sig || null;
  write();
  for (const c of [child, tui]) if (c) { try { c.kill('SIGTERM'); } catch { /* gone */ } }
  try { if (SOCK) fs.unlinkSync(SOCK); } catch { /* gone */ }
  setTimeout(() => process.exit(sig ? 0 : 0), 1500).unref();
}
for (const s of ['SIGTERM', 'SIGHUP']) process.on(s, () => end(s));
process.on('exit', () => { for (const c of [child, tui]) if (c) { try { c.kill('SIGTERM'); } catch { /* gone */ } } });

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  // A Codex thread, an OpenCode session and an ACP conversation are theirs to name: none before the first start.
  if (!DIR || (!st.session && !tp) || !BIN) {
    process.stderr.write('usage: workerrun.mjs --dir D --session ID [--assistant claude|codex|opencode|antigravity] [--resume] [--prompt FILE] -- BIN\n');
    process.exit(2);
  }
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  let prompt = null;
  try { if (opts.prompt) prompt = fs.readFileSync(opts.prompt, 'utf8').trim() || null; } catch { prompt = null; }
  if (tty) process.stdout.write(`\x1b]0;${NAME}: cards\x07`);
  head();
  listen();
  keys(true);
  if (opts.terminal) { st.drive = 'cards'; takeover(); } else startStream({ resume: !!opts.resume, prompt });
  // A heartbeat, so the hub tells a live runner from one that died without a word.
  setInterval(() => { if (Date.now() - writeAt > 2000) write(); }, 2000);
}
