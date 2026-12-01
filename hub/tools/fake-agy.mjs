#!/usr/bin/env node
// A stand-in for the person's `agy` (Antigravity CLI), for the ACP worker
// tests (docs/WORKERS.md step 5, hub/tools/worker-antigravity-test.mjs): never
// a model run. It speaks `agy acp` as Antigravity CLI 1.5.20 does, from the
// Agent Client Protocol's schema and the runs recorded with the person's agy
// on 2026-11-30 (hub/tools/fixtures/workers/antigravity-run*.jsonl, cleaned):
// JSON-RPC 2.0, one JSON object per line, its own requests with string ids.
//
//   initialize       protocolVersion 1, agentCapabilities (loadSession, sessionCapabilities close, load, resume),
//                    agentInfo { name: "Antigravity ACP Server", version: "1.5.20" }, authMethods
//   session/new      { sessionId (a UUID, the conversation), models.currentModelId gemini-4-hydrogen-high, modes }
//   session/load     its conversation (kept in FAKE_AGY_HOME) replayed as session/update, then its answer
//   session/prompt   a turn: session/update agent_message_chunk, tool_call, tool_call_update, usage_update; its
//                    answer { stopReason end_turn | cancelled, usage }. A second prompt while one runs is taken in:
//                    the first is answered end_turn at once, the call in flight goes on, the second's reply says
//                    both ("You said: ..."), as measured
//   session/cancel   the turn ends: a request open is answered cancelled by the client, the call fails, the prompt
//                    answered cancelled
//   session/close    {}
//   its requests     session/request_permission { toolCall, options [Allow allow_once, Deny reject_once] }: every
//                    command, file written or file edited, as measured (never an "always"); Deny fails the call
//                    and ends the turn with no words. elicitation/create (mode form) for its ask_question tool,
//                    when the client declared elicitation: { action accept, content } | decline | cancel
// What a turn does follows its words:
//   - the first turn of a new conversation, or words that say "probe": run_command `echo ravenry-probe > probe.txt`;
//   - "edit notes": write_file notes.txt ("hello"), with its diff;
//   - "ask me": ask_question (Which tests should run first? unit, e2e, and its Other); "ask me twice": two;
//   - "tests slowly": run_command `npm test -- --watch=false` (asked), running FAKE_AGY_SLOW_MS (20 s) or until
//     a cancel;
//   - "hit the limit": its quota spent, as Antigravity CLI says it (its own pattern: RESOURCE_EXHAUSTED, "exhausted
//     your capacity"): session/prompt answered with an error, "RESOURCE_EXHAUSTED: You have exhausted your capacity
//     on this model. Your quota will reset after 2h0m0s."; every turn so until that reset has passed
//     (FAKE_AGY_RESET_S, 7200);
//   - FAKE_AGY_AUTH (a file) saying "out": session/new and session/prompt answered ACP's auth_required (-32000,
//     "Authentication required"), until `agy acp --login` (below) writes "in" there;
//   - "go quiet": its words begun, then nothing until a cancel;
//   - "new protocol": a request no agy sent so far (session/request_review); "garble": six lines not JSON;
//   - any other words: "Heard: <the words>."
// FAKE_AGY_VERSION: its agentInfo.version (1.5.20); FAKE_AGY_PROTOCOL: the protocolVersion it answers (1).
// Run as `acp --login`: its own Google sign-in in a terminal, its words as its binary has them; a line typed
// writes "in" to FAKE_AGY_AUTH.
// Run as `--conversation <id>` (its terminal on the same conversation): an Antigravity-like screen, each line
// typed logged; /exit, Ctrl-C (SIGINT) or EOF quits.
// For the test, in FAKE_AGY_LOG (one JSON line each): { mode, argv } at start, { got } for each message read,
// { ran } for a command run, { tui } for a line typed in its terminal.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const LOG = process.env.FAKE_AGY_LOG || '';
const SLOW = Number(process.env.FAKE_AGY_SLOW_MS || 20000);
const CWD = process.cwd();
const HOME = process.env.FAKE_AGY_HOME || path.join(CWD, '.fake-agy');
const log = (o) => { if (LOG) fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...o }) + '\n'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOGIN = argv[0] === 'acp' && argv.includes('--login');
const ACP = argv[0] === 'acp' && !LOGIN;
log({ mode: LOGIN ? 'login' : ACP ? 'acp' : 'tui', argv });
const AUTH = process.env.FAKE_AGY_AUTH || '';
const signedOutNow = () => { if (!AUTH) return false; try { return fs.readFileSync(AUTH, 'utf8').trim() === 'out'; } catch { return false; } };
fs.mkdirSync(path.join(HOME, 'conversations'), { recursive: true });
const convFile = (id) => path.join(HOME, 'conversations', `${String(id).replace(/[^\w-]/g, '')}.json`);
const loadConv = (id) => { try { return JSON.parse(fs.readFileSync(convFile(id), 'utf8')); } catch { return null; } };
const saveConv = (c) => fs.writeFileSync(convFile(c.id), JSON.stringify(c));

if (LOGIN) {
  process.stdout.write('Authentication required. Please visit the URL to log in:\n\n  https://accounts.google.com/o/oauth2/auth?client=stand-in (ravenry test)\n\nWaiting for authentication (timeout 60s)... press Enter once you are signed in\n');
  const rl = readline.createInterface({ input: process.stdin });
  const quit = (ok) => { log({ login: ok ? 'done' : 'quit' }); if (ok && AUTH) fs.writeFileSync(AUTH, 'in'); process.stdout.write(ok ? 'Signed in.\n' : 'Sign-in cancelled.\n'); process.exit(ok ? 0 : 1); };
  rl.on('line', () => quit(true));
  rl.on('close', () => quit(false));
  process.on('SIGINT', () => quit(false));
} else if (!ACP) {
  const ci = Math.max(argv.indexOf('--conversation'), argv.indexOf('-r'), argv.indexOf('--resume'));
  const conv = ci >= 0 ? argv[ci + 1] : null;
  const got = [];
  const draw = () => {
    process.stdout.write('\x1b[2J\x1b[H');
    process.stdout.write(`Antigravity CLI stand-in (ravenry test)${conv && loadConv(conv) ? ', resumed' : ''}\n  conversation ${conv || 'a new one'}\n\n`);
    for (const l of got.slice(-8)) process.stdout.write(`> ${l}\n\n  Heard in the terminal: ${l}\n\n`);
    // Its foot as Antigravity CLI 1.5 draws it (server/antigravity.mjs reads it: the box between rules, the model and effort).
    const RULE = '─'.repeat(80);
    process.stdout.write([RULE, '>', RULE, '? for shortcuts' + ' '.repeat(41) + 'Gemini 4 Hydrogen · high'].join('\n') + '\n');
  };
  draw();
  const quit = (why) => { log({ tui: null, quit: why }); process.stdout.write('\x1b[2J\x1b[H'); process.exit(0); };
  process.on('SIGINT', () => quit('sigint'));
  process.on('SIGTERM', () => quit('sigterm'));
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => { log({ tui: line }); if (line.trim() === '/exit') return quit('exit'); got.push(line); draw(); });
  rl.on('close', () => quit('eof'));
} else {
  acp();
}

function acp() {
  const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
  const update = (sessionId, u) => send({ method: 'session/update', params: { sessionId, update: u } });
  const pending = new Map(); // our request id -> resolve
  let rid = 0;
  const request = (method, params) => { const id = String(++rid); send({ id, method, params }); return new Promise((r) => pending.set(id, { r, method, sessionId: params.sessionId })); };
  let elicit = false;
  let limitUntil = 0; // its quota spent until then (ms)
  let conv = null; // { id, history: [{ user, said }], turns }
  let turn = null; // { id (the prompt's request id), steers, cancelled, done, sid }
  const usage = (n) => ({ inputTokens: 10529 + n, outputTokens: 25, cachedReadTokens: 0, cachedWriteTokens: 0, thoughtTokens: 23, totalTokens: 10554 + n });
  const models = { availableModels: [{ modelId: 'gemini-4-hydrogen-high', name: 'Gemini 4 Hydrogen (High)' }, { modelId: 'gemini-3.8-flash-high', name: 'Gemini 3.8 Flash (High)' }], currentModelId: 'gemini-4-hydrogen-high' };
  // As recorded: its model option names the model without its effort, as its terminal's footer does.
  const configOptions = [{ id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: 'gemini-4-hydrogen', options: [{ value: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen' }, { value: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash' }] }];
  const modes = { currentModeId: 'default', availableModes: [{ id: 'default', name: 'Default', description: 'Ask before edits and commands, per your permission settings.' }] };
  const OPTIONS = [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }];

  function answer(t, stopReason) {
    if (t.answered) return;
    t.answered = true;
    send({ id: t.id, result: { stopReason, usage: usage(0) } });
  }
  function end(t, stopReason = 'end_turn') {
    if (t.done) return;
    t.done = true;
    update(conv.id, { sessionUpdate: 'usage_update', used: 10767, size: 1048576 });
    answer(t, t.cancelled ? 'cancelled' : stopReason);
    saveConv(conv);
    if (turn === t) turn = null;
  }
  const say = (t, words) => { update(conv.id, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: words } }); t.said = (t.said || '') + words; };

  // A call: its tool_call, asked (pending, the permission), then run; 'denied', 'cancelled' or a done(status, out).
  async function tool(t, name, kind, title, rawInput, content = null) {
    const toolCallId = `call_${BigInt('0x' + crypto.randomBytes(8).toString('hex')).toString()}`;
    const base = { toolCallId, name, args: rawInput, kind, title, rawInput, ...(content ? { content, locations: [{ path: content[0].path }] } : {}) };
    update(conv.id, { sessionUpdate: 'tool_call', ...base, status: 'in_progress' });
    await sleep(40);
    update(conv.id, { sessionUpdate: 'tool_call_update', ...base, status: 'pending' });
    const r = await request('session/request_permission', { sessionId: conv.id, toolCall: { sessionUpdate: 'tool_call', ...base, status: 'pending' }, options: OPTIONS });
    const o = r.result && r.result.outcome;
    if (!o || o.outcome === 'cancelled' || t.cancelled) { update(conv.id, { sessionUpdate: 'tool_call_update', ...base, status: 'failed', rawOutput: { output: '' }, content: [{ type: 'content', content: { type: 'text', text: '' } }] }); return 'cancelled'; }
    if (o.optionId !== 'allow') {
      if (!OPTIONS.some((x) => x.optionId === o.optionId)) process.stderr.write(`stand-in: an option not offered: ${o.optionId}\n`);
      const why = kind === 'execute' ? `permission check failed for unsandboxed "${rawInput.CommandLine}": user denied permission to run command:\n${rawInput.CommandLine}\nDo not attempt to circumvent this denial.` : `user denied permission to write ${title}`;
      update(conv.id, { sessionUpdate: 'tool_call_update', ...base, status: 'in_progress' });
      update(conv.id, { sessionUpdate: 'tool_call_update', ...base, status: 'failed', rawOutput: why, content: [{ type: 'content', content: { type: 'text', text: why } }] });
      return 'denied';
    }
    update(conv.id, { sessionUpdate: 'tool_call_update', ...base, status: 'in_progress' });
    return { done: (status, out) => update(conv.id, { sessionUpdate: 'tool_call_update', ...base, status, rawOutput: kind === 'execute' ? { output: out } : {}, ...(kind === 'execute' ? { content: [{ type: 'content', content: { type: 'text', text: out } }] } : {}) }) };
  }
  const cmdOut = (code, out) => `Created At: ${new Date().toISOString()}\nCompleted At: ${new Date().toISOString()}\nCommand exited with code ${code}.\n\n${out ? `Command output:\n${out}` : 'No output from the command.'}`;
  const sh = (cmd) => { let out = '', code = 0; try { out = execFileSync('/bin/sh', ['-c', cmd], { cwd: CWD, encoding: 'utf8' }); } catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); code = e.status || 1; } log({ ran: cmd, code }); return { out, code }; };
  const you = (t) => (t.steers.length ? ` You said: ${t.steers.join(' ')}` : '');

  async function run(t, text) {
    if (signedOutNow()) { t.done = true; send({ id: t.id, error: { code: -32000, message: 'Authentication required' } }); if (turn === t) turn = null; return; }
    if (/hit the limit/i.test(text) || Date.now() < limitUntil) {
      if (Date.now() >= limitUntil) limitUntil = Date.now() + Number(process.env.FAKE_AGY_RESET_S || 7200) * 1000;
      const left = Math.max(0, Math.round((limitUntil - Date.now()) / 1000));
      const message = `RESOURCE_EXHAUSTED: You have exhausted your capacity on this model. Your quota will reset after ${Math.floor(left / 3600)}h${Math.floor((left % 3600) / 60)}m${left % 60}s.`;
      log({ limit: message });
      t.done = true;
      send({ id: t.id, error: { code: -32603, message } });
      if (turn === t) turn = null;
      return;
    }
    conv.turns = (conv.turns || 0) + 1;
    conv.history.push({ user: text });
    update(conv.id, { sessionUpdate: 'usage_update', used: 10654, size: 1048576 });
    await sleep(60);
    const first = conv.turns === 1;
    if (first || /probe/i.test(text)) {
      const cmd = 'echo ravenry-probe > probe.txt';
      const r = await tool(t, 'run_command', 'execute', cmd, { CommandLine: cmd, WaitMsBeforeAsync: 5000, toolSummary: 'Write probe file' });
      if (r === 'cancelled') return end(t, 'cancelled');
      if (r === 'denied') return end(t);
      const x = sh(cmd);
      r.done(x.code === 0 ? 'completed' : 'failed', cmdOut(x.code, x.out.trim()));
      say(t, `done${you(t)}`);
      return end(t);
    }
    if (/edit notes/i.test(text)) {
      const f = path.join(CWD, 'notes.txt');
      const r = await tool(t, 'write_file', 'edit', 'File notes.txt', { Content: 'hello', Path: f }, [{ type: 'diff', path: f, newText: 'hello' }]);
      if (r === 'cancelled') return end(t, 'cancelled');
      if (r === 'denied') return end(t);
      fs.writeFileSync(f, 'hello\n');
      r.done('completed', '');
      say(t, `done${you(t)}`);
      return end(t);
    }
    if (/ask me/i.test(text)) {
      const toolCallId = `call_${Date.now()}`;
      update(conv.id, { sessionUpdate: 'tool_call', toolCallId, name: 'ask_question', kind: 'other', title: 'Run ask_question', status: 'in_progress' });
      if (!elicit) { update(conv.id, { sessionUpdate: 'tool_call_update', toolCallId, name: 'ask_question', kind: 'other', status: 'failed', rawOutput: 'AskQuestion cancelled by user' }); say(t, 'I could not ask: this client takes no questions.'); return end(t); }
      const props = { q1: { type: 'string', title: 'Which tests should run first?', oneOf: [{ const: '1', title: 'unit' }, { const: '2', title: 'e2e' }] }, q1_other: { type: 'string', title: 'Other', description: 'Optional free-form answer to: Which tests should run first?' } };
      if (/twice/i.test(text)) Object.assign(props, { q2: { type: 'string', title: 'Which branch?', oneOf: [{ const: '1', title: 'main' }, { const: '2', title: 'dev' }] }, q2_other: { type: 'string', title: 'Other', description: 'Optional free-form answer to: Which branch?' } });
      update(conv.id, { sessionUpdate: 'tool_call_update', toolCallId, name: 'ask_question', kind: 'other', title: 'Run ask_question', status: 'pending' });
      const r = await request('elicitation/create', { sessionId: conv.id, toolCallId, mode: 'form', message: 'The agent has a question.', requestedSchema: { type: 'object', properties: props } });
      const res = r.result || {};
      if (res.action !== 'accept' || t.cancelled) { update(conv.id, { sessionUpdate: 'tool_call_update', toolCallId, name: 'ask_question', status: 'failed', rawOutput: 'AskQuestion cancelled by user' }); if (t.cancelled || res.action === 'cancel') return end(t, 'cancelled'); say(t, `You did not answer.${you(t)}`); return end(t); }
      update(conv.id, { sessionUpdate: 'tool_call_update', toolCallId, name: 'ask_question', status: 'completed' });
      const c = res.content || {};
      const pick = (k) => { const o = (props[k].oneOf || []).find((x) => x.const === c[k]); return c[`${k}_other`] || (o ? o.title : 'nothing'); };
      say(t, `You answered: ${['q1', 'q2'].filter((k) => props[k]).map(pick).join('; ')}.${you(t)}`);
      return end(t);
    }
    if (/go quiet/i.test(text)) {
      say(t, 'Looking at the chords first.');
      while (!t.cancelled) await sleep(100);
      log({ quiet: true, stopped: true });
      return end(t, 'cancelled');
    }
    if (/new protocol/i.test(text)) {
      const r = await request('session/request_review', { sessionId: conv.id, plan: 'Check the chords' });
      log({ proto: 'session/request_review', answered: r.error ? 'error' : 'result' });
      while (!t.cancelled) await sleep(100);
      return end(t, 'cancelled');
    }
    if (/garble/i.test(text)) {
      for (let i = 0; i < 6; i++) process.stdout.write(`<<chunk ${i} of a stream Ravenry does not know>>\n`);
      log({ garbled: 6 });
      while (!t.cancelled) await sleep(100);
      return end(t, 'cancelled');
    }
    if (/tests slowly/i.test(text)) {
      say(t, 'Running the tests.');
      const cmd = 'npm test -- --watch=false';
      const r = await tool(t, 'run_command', 'execute', cmd, { CommandLine: cmd, WaitMsBeforeAsync: 10000, toolSummary: 'Run the tests' });
      if (r === 'cancelled') return end(t, 'cancelled');
      if (r === 'denied') return end(t);
      const endAt = Date.now() + SLOW;
      while (Date.now() < endAt && !t.cancelled) await sleep(100);
      if (t.cancelled) { r.done('failed', ''); return end(t, 'cancelled'); }
      r.done('failed', cmdOut(1, '9 passed, 3 failed (low-e, low-a, drop-d)'));
      // A prompt taken in meanwhile ends here: its reply says it.
      say(t, `Nine of twelve chords come out right so far.${you(t)}`);
      return end(t);
    }
    say(t, `Heard: ${text.replace(/\s+/g, ' ').slice(0, 300)}.${you(t)}`);
    return end(t);
  }

  function onClient(m) {
    const p = m.params || {};
    const ok = (result) => send({ id: m.id, result });
    const err = (code, message) => send({ id: m.id, error: { code, message } });
    switch (m.method) {
      case 'initialize':
        elicit = !!(p.clientCapabilities && p.clientCapabilities.elicitation);
        return ok({ protocolVersion: process.env.FAKE_AGY_PROTOCOL ? Number(process.env.FAKE_AGY_PROTOCOL) : 1, agentCapabilities: { loadSession: true, promptCapabilities: { image: true, audio: false, embeddedContext: true }, sessionCapabilities: { resume: {}, close: {}, load: {}, list: {}, additionalDirectories: {} }, auth: { logout: {} } }, agentInfo: { name: 'Antigravity ACP Server', version: process.env.FAKE_AGY_VERSION || '1.5.20' }, authMethods: [{ id: 'oauth-personal', name: 'Log in with Google', description: 'Log in with your Google account' }] });
      case 'session/new':
        if (signedOutNow()) return err(-32000, 'Authentication required');
        conv = { id: crypto.randomUUID(), cwd: p.cwd || CWD, history: [], turns: 0 };
        saveConv(conv);
        return ok({ sessionId: conv.id, models, modes, configOptions });
      case 'session/load': {
        const c = loadConv(p.sessionId);
        if (!c) return err(-32002, `conversation not found: ${p.sessionId}`);
        conv = c;
        for (const h of c.history) { update(c.id, { sessionUpdate: 'user_message_chunk', content: { type: 'text', text: h.user } }); if (h.said) update(c.id, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: h.said } }); }
        return ok({ sessionId: c.id, models, modes, configOptions });
      }
      case 'session/prompt': {
        if (!conv || p.sessionId !== conv.id) return err(-32602, 'no such session');
        const text = (p.prompt || []).map((x) => x.text || '').join('\n');
        // While one runs: taken in. The first prompt is answered now; the turn goes on under this one.
        if (turn && !turn.done) { turn.steers.push(text); answer(turn, 'end_turn'); turn.id = m.id; turn.answered = false; return; }
        turn = { id: m.id, steers: [], cancelled: false, done: false, answered: false };
        const t = turn;
        run(t, text).then(() => { const h = conv.history[conv.history.length - 1]; if (h && t.said) h.said = t.said; saveConv(conv); }).catch((e) => { process.stderr.write(`stand-in: ${e.stack}\n`); end(t); });
        return;
      }
      case 'session/close': return ok({});
      default: return err(-32601, `method not found: ${m.method}`);
    }
  }

  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let m;
    try { m = JSON.parse(line); } catch { return send({ id: null, error: { code: -32700, message: 'Parse error' } }); }
    log({ got: m });
    if (m.id != null && !m.method) { const w = pending.get(String(m.id)); if (w) { pending.delete(String(m.id)); w.r(m); } return; }
    if (m.method === 'session/cancel') { if (turn && !turn.done) turn.cancelled = true; return; }
    if (m.id != null) return onClient(m);
  });
  rl.on('close', () => process.exit(0));
}
