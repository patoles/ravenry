#!/usr/bin/env node
// A stand-in for the person's `codex`, for the Codex worker tests (docs/
// WORKERS.md step 4, hub/tools/worker-codex-test.mjs): never a model run. It
// speaks `codex app-server --listen stdio://` as Codex 0.166.0 does, from its
// own schema (`codex app-server generate-json-schema`, generate-ts) and the
// runs recorded with the person's codex on 2026-11-30 (hub/tools/fixtures/
// workers/codex-run*.jsonl, cleaned): JSON-RPC, one JSON object per line,
// server requests with an id the client answers, notifications with
// emittedAtMs.
//
//   initialize               { userAgent "ravenry/0.166.0 ...", codexHome, platformFamily, platformOs }
//   account/rateLimits/read  the recorded snapshot (codex, 2% of 43200 min, plan free)
//   thread/start, /resume    the thread (its id, its rollout's path), the model (-c model="X", the params' model,
//                            else gpt-6-luna); thread/started
//   turn/start               { turn } inProgress, then turn/started, item/started userMessage ..., turn/completed;
//                            with a turn active it is taken into that turn, as the real one does
//   turn/steer               { turnId }, its words a userMessage item inside the running turn; refused with no
//                            active turn or another expectedTurnId
//   turn/interrupt           {}; the turn ends interrupted (an approval open is resolved with it)
//   thread/unsubscribe       {}
// What a turn does follows its words:
//   - the first turn of a new thread, or words that say "probe": a commandExecution `echo ravenry-probe > probe.txt`
//     (as /bin/zsh -lc '...') and its approval, availableDecisions accept, acceptWithExecpolicyAmendment and
//     cancel, as every command approval recorded (0.166.0, under on-request and untrusted): no acceptForSession,
//     no decline. accept runs it with sh in its folder; cancel: the item declined and the turn interrupted;
//   - "edit notes": a fileChange item (notes.txt added, "hello") and its approval, which names only the item and
//     takes accept, acceptForSession, decline or cancel (FileChangeApprovalDecision); accepted, the file is written;
//     allowed for the session, the next file change in this app-server is not asked; declined, "Refused, so I left
//     notes.txt alone." (words steered in meanwhile after it);
//   - "ask me": item/tool/requestUserInput, one question (Which tests should run first? unit, e2e; isOther);
//     "ask me twice": two (and Which branch? main, dev); "ask for a token": one isSecret question. The answers
//     come back by question id: "You answered: ..." (a secret is never said or logged: its sha256 is);
//   - "tests slowly": a commandExecution `npm test -- --watch=false` running FAKE_CODEX_SLOW_MS (20 s) or
//     until an interrupt; words steered in meanwhile end its reply ("You said: ...");
//   - "crash now": it exits 3;
//   - "hit the limit": its usage limit, as Codex 0.166.0 says it (its schema, the words in its binary):
//     account/rateLimits/updated at 100% with its reset (FAKE_CODEX_RESET_S from now, 7200 by default) and
//     rateLimitReachedType, an error { codexErrorInfo usageLimitExceeded, "You've hit your usage limit. ...
//     try again at 6:12 PM." }, the turn failed; every turn fails so until that reset has passed;
//   - FAKE_CODEX_AUTH (a file) saying "out": account/read answers no account (requiresOpenaiAuth), and every
//     turn fails unauthorized ("Your access token could not be refreshed. Please log out and sign in again."),
//     until `codex login` (below) writes "in" there;
//   - "go quiet": its commentary, then nothing until an interrupt (FAKE_CODEX_QUIET_MS);
//   - "new protocol": a server request no Codex sent so far (item/tool/requestHumanReview); the turn waits;
//   - "mcp form": mcpServer/elicitation/request from its MCP server "linear", a form (a choice of team, a yes or
//     no), answered with its content: "Filed it for <team>, urgent: <yes|no>."; "mcp link": one in url mode
//     (a sign-in page to open), which Ravenry cannot show: declined, "Went on without github.";
//   - any other words: "Heard: <the words>."
// FAKE_CODEX_VERSION: the version its initialize says (0.166.0). `app-server generate-json-schema --out DIR`:
// the method names of 0.166.0's schema (hub/tools/fixtures/workers/codex-schema-methods.json), less those
// FAKE_CODEX_SCHEMA_DROP names (comma-separated). `login`: its own sign-in in a terminal; a line typed writes
// "in" to FAKE_CODEX_AUTH and it ends.
// FAKE_CODEX_REFUSE=<model>: a turn on that model fails at once as the real one does ("The '<model>' model is
// not supported when using Codex with a ChatGPT account."), unless the turn names another model.
// Run as its TUI (`--no-daemon resume <thread>`): a Codex-like composer, each line typed logged; /exit,
// Ctrl-C (SIGINT) or EOF quits. `debug models`: a catalogue.
//
// As the person's own Codex hooks do in its app-server (measured on 0.166.0: SessionStart, UserPromptSubmit for
// each turn and each steer, Stop, SessionEnd, the thread's id as the session's), it writes the session's events
// (FAKE_CODEX_EVENTS, in the shape Ravenry's events hook records, with RAVENRY_PANE: a worker's own app-server keeps
// its pane, server/assistanthook.mjs codexDaemon).
// For the test, in FAKE_CODEX_LOG (one JSON line each): { mode, argv } at start, { got } for each message read
// (a secret answer only as { secretSha }), { ran } for a command run, { tui } for a line typed in its TUI.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const LOG = process.env.FAKE_CODEX_LOG || '';
const SLOW = Number(process.env.FAKE_CODEX_SLOW_MS || 20000);
const REFUSE = process.env.FAKE_CODEX_REFUSE || '';
const CWD = process.cwd();
const HOME = process.env.FAKE_CODEX_HOME || path.join(CWD, '.fake-codex');
const EVENTS = process.env.FAKE_CODEX_EVENTS || '';
const PANE = process.env.RAVENRY_PANE || null;
function hook(event, thread, extra = {}) {
  if (!EVENTS || !thread) return;
  fs.mkdirSync(EVENTS, { recursive: true });
  fs.appendFileSync(path.join(EVENTS, `${thread.id}.jsonl`), JSON.stringify({ at: new Date().toISOString(), event, session_id: thread.id, assistant: 'codex', cwd: CWD, transcript_path: thread.path, codex_pid: process.pid, ...(PANE ? { terminal: 'ravenry', terminal_id: PANE, pane: PANE } : {}), ...extra }) + '\n');
}
const log = (o) => { if (LOG) fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...o }) + '\n'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const uuid7 = () => { const h = crypto.randomBytes(16).toString('hex'); return `${Date.now().toString(16).padStart(12, '0').slice(-12, -4)}-${h.slice(0, 4)}-7${h.slice(5, 8)}-8${h.slice(9, 12)}-${h.slice(12, 24)}`; };

if (argv[0] === 'debug' && argv[1] === 'models') {
  process.stdout.write(JSON.stringify({ models: [{ slug: 'gpt-6-luna', visibility: 'list', priority: 5 }, { slug: 'gpt-5.6-luna', visibility: 'list', priority: 9 }] }));
  process.exit(0);
}
const VERSION = process.env.FAKE_CODEX_VERSION || '0.166.0';
const AUTH = process.env.FAKE_CODEX_AUTH || '';
const signedOutNow = () => { if (!AUTH) return false; try { return fs.readFileSync(AUTH, 'utf8').trim() === 'out'; } catch { return false; } };
if (argv[0] === 'app-server' && argv[1] === 'generate-json-schema') {
  const out = argv[argv.indexOf('--out') + 1];
  const m = JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'workers', 'codex-schema-methods.json'), 'utf8'));
  const drop = new Set(String(process.env.FAKE_CODEX_SCHEMA_DROP || '').split(',').filter(Boolean));
  fs.mkdirSync(out, { recursive: true });
  for (const k of ['ClientRequest', 'ServerRequest', 'ServerNotification']) fs.writeFileSync(path.join(out, `${k}.json`), JSON.stringify({ title: k, oneOf: m[k].filter((x) => !drop.has(x)).map((x) => ({ type: 'object', properties: { method: { type: 'string', enum: [x] } } })) }));
  log({ mode: 'schema', argv });
  process.exit(0);
}
if (argv[0] === 'login') {
  log({ mode: 'login', argv });
  process.stdout.write('Starting local login server on http://localhost:1455. If your browser did not open, navigate to this URL to authenticate:\n\nhttps://auth.openai.com/oauth/authorize?client_id=stand-in (ravenry test)\n\nOn a remote or headless machine? Use `codex login --device-auth` instead.\n');
  const rl0 = readline.createInterface({ input: process.stdin });
  const quit = (ok) => { log({ login: ok ? 'done' : 'quit' }); if (ok && AUTH) fs.writeFileSync(AUTH, 'in'); process.stdout.write(ok ? 'Successfully logged in\n' : 'Login cancelled\n'); process.exit(ok ? 0 : 1); };
  rl0.on('line', () => quit(true));
  rl0.on('close', () => quit(false));
  process.on('SIGINT', () => quit(false));
}
const SERVER = argv[0] === 'app-server';
if (argv[0] !== 'login') log({ mode: SERVER ? 'app-server' : 'tui', argv });

// ------------------------------------------------------------ the TUI

if (argv[0] === 'login') {
  // its own sign-in, above
} else if (!SERVER) {
  const ri = argv.indexOf('resume');
  const thread = ri >= 0 ? argv.filter((a, i) => i > ri && !a.startsWith('-') && argv[i - 1] !== '-m').pop() || null : null;
  const W = Math.max(40, Math.min(process.stdout.columns || 100, 140));
  const got = [];
  const draw = () => {
    process.stdout.write('\x1b[2J\x1b[H');
    process.stdout.write(`Codex stand-in (ravenry test), resumed ${thread || 'a new thread'}\n\n`);
    for (const l of got.slice(-8)) process.stdout.write(`› ${l}\n\n• Heard in the terminal: ${l}\n\n`);
    process.stdout.write(`› Ask Codex to do anything\n\n  gpt-6-luna low · ${CWD.slice(-Math.max(10, W - 40))}\n  ? for shortcuts\n`);
  };
  // Its hooks run in its own process (--no-daemon), with this pane's environment.
  const th = thread ? { id: thread, path: '' } : null;
  hook('SessionStart', th, { source: 'resume' });
  draw();
  const quit = (why) => { log({ tui: null, quit: why }); hook('SessionEnd', th); process.stdout.write('\x1b[2J\x1b[H'); if (thread) process.stdout.write(`To continue this session, run: codex resume ${thread}\n`); process.exit(0); };
  process.on('SIGINT', () => quit('sigint'));
  process.on('SIGTERM', () => quit('sigterm'));
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => { log({ tui: line }); if (line.trim() === '/exit') return quit('exit'); got.push(line); hook('UserPromptSubmit', th); hook('Stop', th); draw(); });
  rl.on('close', () => quit('eof'));
} else {
  server();
}

// ------------------------------------------------------------ the app-server

function server() {
  const cfgModel = (() => { for (let i = 0; i < argv.length; i++) if (argv[i] === '-c' && /^model=/.test(argv[i + 1] || '')) return argv[i + 1].replace(/^model=/, '').replace(/^"|"$/g, ''); return null; })();
  const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  const notify = (method, params) => send({ method, params, emittedAtMs: Date.now() });
  const pending = new Map(); // our request id -> resolve
  const secretQs = new Map(); // request id -> the ids of its secret questions
  let rid = 0;
  const request = (method, params) => { const id = rid++; send({ method, id, params }); return new Promise((r) => pending.set(id, { r, method, threadId: params.threadId, turnId: params.turnId })); };
  let thread = null; // { id, path, model }
  let turn = null; // { id, interrupted, steers, done }
  const sessionAllowed = new Set();
  let filesAllowed = false;
  let limitUntil = 0; // its usage limit reached until then (ms)
  // Its windows while the limit holds: the 5-hour one full, until its reset.
  const limited = () => ({ primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: Math.floor(limitUntil / 1000) }, secondary: { usedPercent: 34, windowDurationMins: 10080, resetsAt: Math.floor(limitUntil / 1000) + 5 * 86400 }, planType: 'plus', rateLimitReachedType: 'rate_limit_reached' });
  const LIMITS = { limitId: 'codex', limitName: null, normalModelSlug: null, primary: { usedPercent: 2, windowDurationMins: 43200, resetsAt: Math.floor(Date.now() / 1000) + 5 * 86400 }, secondary: null, credits: { hasCredits: false, unlimited: false, balance: null }, individualLimit: null, spendControlReached: false, planType: 'free', rateLimitReachedType: null };

  function threadOf(id, model) {
    const day = new Date().toISOString().slice(0, 10).split('-');
    const p = path.join(HOME, 'sessions', ...day, `rollout-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`);
    try { fs.mkdirSync(path.dirname(p), { recursive: true }); if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify({ type: 'session_meta', payload: { id, cwd: CWD } }) + '\n'); } catch { /* best */ }
    return { id, path: p, model };
  }
  const threadJson = (t) => ({ id: t.id, sessionId: t.id, forkedFromId: null, parentThreadId: null, preview: '', ephemeral: false, section: null, sectionEnteredAt: null, projectId: null, historyMode: 'paginated', modelProvider: 'openai', model: t.model, reasoningEffort: null, createdAt: Math.floor(Date.now() / 1000), updatedAt: Math.floor(Date.now() / 1000), status: { type: 'idle' }, path: t.path, cwd: CWD, cliVersion: '0.166.0', originator: 'ravenry', source: 'vscode', turns: [] });
  const turnJson = (t, status, error = null) => ({ id: t.id, rootTurnId: t.id, items: [], itemsView: 'notLoaded', status, error, startedAt: Math.floor(t.at / 1000), completedAt: status === 'inProgress' ? null : Math.floor(Date.now() / 1000), durationMs: status === 'inProgress' ? null : Date.now() - t.at });
  const itemEv = (kind, item) => notify(kind, { item, threadId: thread.id, turnId: turn.id, [kind === 'item/started' ? 'startedAtMs' : 'completedAtMs']: Date.now() });
  const userItem = (text) => { const it = { type: 'userMessage', id: uuid7(), clientId: null, content: [{ type: 'text', text, text_elements: [] }] }; itemEv('item/started', it); itemEv('item/completed', it); };
  const agent = (text, phase = 'final_answer') => { const it = { type: 'agentMessage', id: `msg_${crypto.randomBytes(12).toString('hex')}`, text: '', phase, memoryCitation: null, delivery: null, questions: null }; itemEv('item/started', it); notify('item/agentMessage/delta', { threadId: thread.id, turnId: turn.id, itemId: it.id, delta: text }); itemEv('item/completed', { ...it, text }); };
  const status = (s) => notify('thread/status/changed', { threadId: thread.id, status: s });

  function finish(t, st, error = null) {
    if (t.done) return;
    t.done = true;
    notify('thread/tokenUsage/updated', { threadId: thread.id, turnId: t.id, tokenUsage: { total: { totalTokens: 28355, inputTokens: 28236, cachedInputTokens: 21760, cacheWriteInputTokens: 0, outputTokens: 119, reasoningOutputTokens: 0 }, last: { totalTokens: 14192, inputTokens: 14187, cachedInputTokens: 10880, cacheWriteInputTokens: 0, outputTokens: 5, reasoningOutputTokens: 0 }, modelContextWindow: 258400 } });
    notify('account/rateLimits/updated', { rateLimits: { ...LIMITS, spendControlReached: null, ...(Date.now() < limitUntil ? limited() : {}) } });
    status({ type: 'idle' });
    notify('turn/completed', { threadId: thread.id, turn: turnJson(t, st, error) });
    hook('Stop', thread);
    if (turn === t) turn = null;
  }

  // An approval asked and waited for; resolved by its answer, or by an interrupt.
  async function ask(method, params) {
    status({ type: 'active', activeFlags: ['waitingOnApproval'] });
    const r = await request(method, params);
    status({ type: 'active', activeFlags: [] });
    return r;
  }

  async function command(t, cmd, available, slow = 0) {
    const item = { type: 'commandExecution', id: `exec-${crypto.randomUUID()}`, pluginId: null, scriptPath: null, command: `/bin/zsh -lc '${cmd.replace(/'/g, "'\\''")}'`, cwd: CWD, processId: null, source: 'agent', status: 'inProgress', commandActions: [{ type: 'unknown', command: cmd }], aggregatedOutput: null, exitCode: null, durationMs: null };
    itemEv('item/started', item);
    let decision = available ? null : 'accept';
    if (!decision && sessionAllowed.has(cmd)) decision = 'acceptForSession';
    if (!decision) {
      const r = await ask('item/commandExecution/requestApproval', { kind: 'command', threadId: thread.id, turnId: t.id, itemId: item.id, startedAtMs: Date.now(), environmentId: 'local', command: item.command, cwd: CWD, commandActions: item.commandActions, proposedExecpolicyAmendment: ['/bin/zsh', '-lc', cmd], availableDecisions: available });
      if (r.interrupted) { itemEv('item/completed', { ...item, status: 'declined' }); return 'interrupted'; }
      decision = r.result && r.result.decision;
      const ok = typeof decision === 'string' ? available.includes(decision) : !!decision;
      if (!ok) { process.stderr.write(`stand-in: a decision not offered: ${JSON.stringify(decision)}\n`); decision = 'decline'; }
    }
    if (decision === 'acceptForSession') sessionAllowed.add(cmd);
    if (decision === 'decline' || decision === 'cancel') { itemEv('item/completed', { ...item, status: 'declined' }); return decision; }
    const t0 = Date.now();
    let out = '', code = 0;
    if (slow) {
      const end = Date.now() + slow;
      while (Date.now() < end && !t.interrupted) await sleep(100);
      if (t.interrupted) { itemEv('item/completed', { ...item, status: 'failed', aggregatedOutput: '', exitCode: 130, durationMs: Date.now() - t0 }); return 'interrupted'; }
      out = '9 passed, 3 failed (low-e, low-a, drop-d)\n';
      code = 1;
    } else {
      try { out = execFileSync('/bin/sh', ['-c', cmd], { cwd: CWD, encoding: 'utf8' }); } catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); code = e.status || 1; }
      log({ ran: cmd, code });
    }
    itemEv('item/completed', { ...item, processId: String(process.pid), status: code === 0 ? 'completed' : 'failed', aggregatedOutput: out || null, exitCode: code, durationMs: Date.now() - t0 });
    return 'ran';
  }

  async function run(t, text, first = false) {
    status({ type: 'active', activeFlags: [] });
    notify('turn/started', { threadId: thread.id, turn: turnJson(t, 'inProgress') });
    userItem(text);
    const model = t.model || thread.model;
    if (REFUSE && model === REFUSE) {
      const error = { message: `The '${model}' model is not supported when using Codex with a ChatGPT account.`, codexErrorInfo: 'modelNotFound', additionalDetails: null, misalignment: null };
      status({ type: 'systemError' });
      notify('error', { error, willRetry: false, threadId: thread.id, turnId: t.id });
      return finish(t, 'failed', error);
    }
    if (/crash now/i.test(text)) process.exit(3);
    // Signed out: the turn fails as Codex says it (unauthorized).
    if (signedOutNow()) {
      const error = { message: 'Your access token could not be refreshed. Please log out and sign in again.', codexErrorInfo: 'unauthorized', additionalDetails: null, misalignment: null };
      notify('error', { error, willRetry: false, threadId: thread.id, turnId: t.id });
      return finish(t, 'failed', error);
    }
    // Its usage limit: its rate limits at 100% with their reset, then the turn fails usageLimitExceeded.
    if (/hit the limit/i.test(text) || Date.now() < limitUntil) {
      if (Date.now() >= limitUntil) limitUntil = Math.floor((Date.now() + Number(process.env.FAKE_CODEX_RESET_S || 7200) * 1000) / 1000) * 1000;
      const d = new Date(limitUntil);
      const at = `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
      notify('account/rateLimits/updated', { rateLimits: { ...LIMITS, ...limited() } });
      const error = { message: `You've hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/codex/settings/usage to purchase more credits or try again at ${at}.`, codexErrorInfo: 'usageLimitExceeded', additionalDetails: null, misalignment: null };
      notify('error', { error, willRetry: false, threadId: thread.id, turnId: t.id });
      log({ limit: error.message });
      return finish(t, 'failed', error);
    }
    await sleep(60);
    if (/go quiet/i.test(text)) {
      agent('Looking at the chords first.', 'commentary');
      const end = Date.now() + Number(process.env.FAKE_CODEX_QUIET_MS || 3600000);
      while (Date.now() < end && !t.interrupted) await sleep(100);
      log({ quiet: true, stopped: t.interrupted });
      if (t.interrupted) return finish(t, 'interrupted');
      agent('Done looking.');
      return finish(t, 'completed');
    }
    if (/new protocol/i.test(text)) {
      const r = await request('item/tool/requestHumanReview', { threadId: thread.id, turnId: t.id, itemId: `call_${crypto.randomBytes(6).toString('hex')}`, plan: 'Check the chords' });
      log({ proto: 'item/tool/requestHumanReview', answered: r.error ? 'error' : 'result' });
      while (!t.interrupted) await sleep(100);
      return finish(t, 'interrupted');
    }
    if (/mcp form|mcp link/i.test(text)) {
      const link = /mcp link/i.test(text);
      const params = link
        ? { threadId: thread.id, turnId: t.id, serverName: 'github', mode: 'url', elicitationId: `el_${crypto.randomBytes(6).toString('hex')}`, message: 'Sign in to GitHub so its MCP server can read your repositories.', url: 'https://github.com/login/device' }
        : { threadId: thread.id, turnId: t.id, serverName: 'linear', mode: 'form', message: 'Which team should the issue go to?', requestedSchema: { type: 'object', properties: { team: { type: 'string', title: 'Which team should the issue go to?', oneOf: [{ const: 'eng', title: 'Engineering' }, { const: 'design', title: 'Design' }] }, urgent: { type: 'boolean', title: 'Mark it urgent?' } }, required: ['team'] } };
      const r = await ask('mcpServer/elicitation/request', params);
      if (r.interrupted) return finish(t, 'interrupted');
      const res = r.result || {};
      log({ mcp: link ? 'link' : 'form', action: res.action || null, content: res.content || null });
      if (res.action === 'cancel') return finish(t, 'interrupted');
      if (res.action !== 'accept') { agent(`Went on without ${params.serverName}.`); return finish(t, 'completed'); }
      const team = (params.requestedSchema.properties.team.oneOf.find((o) => o.const === res.content.team) || {}).title || res.content.team;
      agent(`Filed it for ${team}, urgent: ${res.content.urgent === true ? 'yes' : 'no'}.`);
      return finish(t, 'completed');
    }
    if (first || /probe/i.test(text)) {
      agent('I will run the requested command in the workspace.', 'commentary');
      // As recorded: a command's approval offers accept, a rule kept in the person's files, and cancel.
      const available = ['accept', { acceptWithExecpolicyAmendment: { execpolicy_amendment: ['/bin/zsh', '-lc', 'echo ravenry-probe > probe.txt'] } }, 'cancel'];
      const r = await command(t, 'echo ravenry-probe > probe.txt', available);
      if (r === 'interrupted' || r === 'cancel') return finish(t, 'interrupted');
      if (/tests slowly/i.test(text) && r === 'ran') { const r2 = await command(t, 'npm test -- --watch=false', null, SLOW); if (r2 === 'interrupted' || t.interrupted) return finish(t, 'interrupted'); }
      await sleep(40);
      // A reason sent after a decline is taken into the turn (turn/steer), as the real one does.
      await sleep(250);
      agent(r === 'decline' ? `Refused, so I stopped.${t.steers.length ? ` You said: ${t.steers.join(' ')}` : ''}` : 'done');
      return finish(t, 'completed');
    }
    if (/edit notes/i.test(text)) {
      const f = path.join(CWD, 'notes.txt');
      const item = { type: 'fileChange', id: `exec-${crypto.randomUUID()}`, changes: [{ path: f, kind: { type: 'add' }, diff: 'hello\n' }], status: 'inProgress' };
      itemEv('item/started', item);
      // Its file changes allowed for the session: not asked again in this app-server.
      const r = filesAllowed ? { result: { decision: 'acceptForSession' } } : await ask('item/fileChange/requestApproval', { threadId: thread.id, turnId: t.id, itemId: item.id, startedAtMs: Date.now(), reason: null, grantRoot: null });
      if (r.interrupted) { itemEv('item/completed', { ...item, status: 'declined' }); return finish(t, 'interrupted'); }
      const d = r.result && r.result.decision;
      if (d === 'acceptForSession') filesAllowed = true;
      if (d === 'accept' || d === 'acceptForSession') { fs.writeFileSync(f, 'hello\n'); itemEv('item/completed', { ...item, status: 'completed' }); notify('turn/diff/updated', { threadId: thread.id, turnId: t.id, diff: 'diff --git a/notes.txt b/notes.txt\nnew file mode 100644\n--- /dev/null\n+++ b/notes.txt\n@@ -0,0 +1 @@\n+hello\n' }); agent('done'); return finish(t, 'completed'); }
      itemEv('item/completed', { ...item, status: 'declined' });
      if (d === 'cancel') return finish(t, 'interrupted');
      await sleep(250);
      agent(`Refused, so I left notes.txt alone.${t.steers.length ? ` You said: ${t.steers.join(' ')}` : ''}`);
      return finish(t, 'completed');
    }
    if (/ask me|ask for a token/i.test(text)) {
      const qs = /ask for a token/i.test(text)
        ? [{ id: 'token', header: 'Token', question: 'Paste the deploy token for the staging server.', isOther: false, isSecret: true, options: null }]
        : [{ id: 'suite', header: 'Tests', question: 'Which tests should run first?', isOther: true, isSecret: false, options: [{ label: 'unit', description: 'The fast ones, about a second.' }, { label: 'e2e', description: 'In a browser, about two minutes.' }] },
          ...(/twice/i.test(text) ? [{ id: 'branch', header: 'Branch', question: 'Which branch?', isOther: true, isSecret: false, options: [{ label: 'main', description: 'Where releases come from.' }, { label: 'dev', description: 'Where work lands first.' }] }] : [])];
      const itemId = `call_${crypto.randomBytes(8).toString('hex')}`;
      const r = await ask('item/tool/requestUserInput', { threadId: thread.id, turnId: t.id, itemId, questions: qs, isBlocking: true, autoResolutionMs: null });
      if (r.interrupted) return finish(t, 'interrupted');
      const ans = (r.result && r.result.answers) || {};
      const words = qs.map((q) => (q.isSecret ? ((ans[q.id] && ans[q.id].answers || [])[0] ? 'the token (kept to myself)' : 'nothing') : ((ans[q.id] && ans[q.id].answers) || []).join(', ') || 'nothing')).join('; ');
      await sleep(250);
      agent(`You answered: ${words}.${t.steers.length ? ` You said: ${t.steers.join(' ')}` : ''}`);
      return finish(t, 'completed');
    }
    if (/tests slowly/i.test(text)) {
      agent('Running the tests.', 'commentary');
      const r = await command(t, 'npm test -- --watch=false', null, SLOW);
      if (r === 'interrupted' || t.interrupted) return finish(t, 'interrupted');
      agent(`Nine of twelve chords come out right so far.${t.steers.length ? ` You said: ${t.steers.join(' ')}` : ''}`);
      return finish(t, 'completed');
    }
    agent(`Heard: ${text.replace(/\s+/g, ' ').slice(0, 300)}.`);
    return finish(t, 'completed');
  }

  function onClientRequest(m) {
    const p = m.params || {};
    const ok = (result) => send({ id: m.id, result });
    const err = (code, message) => send({ id: m.id, error: { code, message } });
    switch (m.method) {
      case 'initialize': return ok({ userAgent: `${(p.clientInfo && p.clientInfo.name) || 'client'}/${VERSION} (Mac OS 26.6.2; arm64) stand-in`, codexHome: HOME, platformFamily: 'unix', platformOs: 'macos' });
      // Its account (GetAccountResponse): none, and one needed, when signed out.
      case 'account/read': return ok(signedOutNow() ? { account: null, requiresOpenaiAuth: true } : { account: { type: 'chatgpt', planType: 'plus' }, requiresOpenaiAuth: true });
      case 'account/rateLimits/read': return ok({ ordinaryUsageAllowed: true, rateLimits: LIMITS, rateLimitsByLimitId: { codex: LIMITS }, rateLimitResetCredits: { availableCount: 0, credits: [] } });
      case 'thread/start': case 'thread/resume': {
        if (m.method === 'thread/resume' && !p.threadId) return err(-32602, 'threadId is required');
        thread = threadOf(m.method === 'thread/resume' ? p.threadId : uuid7(), p.model || cfgModel || 'gpt-6-luna');
        thread.fresh = m.method === 'thread/start';
        ok({ thread: threadJson(thread), model: thread.model, modelProvider: 'openai', serviceTier: null, disabledPluginIds: [], cwd: CWD, instructionSources: [], approvalPolicy: 'on-request', approvalsReviewer: 'user', sandbox: { type: 'workspaceWrite', writableRoots: [], networkAccess: false }, reasoningEffort: null });
        if (m.method === 'thread/start') notify('thread/started', { thread: threadJson(thread) });
        hook('SessionStart', thread, { source: m.method === 'thread/start' ? 'startup' : 'resume', model: thread.model });
        return status({ type: 'idle' });
      }
      case 'turn/start': {
        if (!thread || p.threadId !== thread.id) return err(-32602, 'no such thread');
        const text = (p.input || []).map((x) => x.text || '').join('\n');
        if (p.model) thread.model = p.model;
        // With a turn active, its words go into that turn.
        if (turn && !turn.done) { turn.steers.push(text); userItem(text); return ok({ turn: turnJson(turn, 'inProgress') }); }
        hook('UserPromptSubmit', thread);
        turn = { id: uuid7(), at: Date.now(), interrupted: false, steers: [], done: false, model: p.model || null };
        ok({ turn: turnJson(turn, 'inProgress') });
        const t = turn;
        const first = !!thread.fresh && !thread.turned;
        thread.turned = true;
        run(t, text, first).catch((e) => { process.stderr.write(`stand-in: ${e.stack}\n`); finish(t, 'failed', { message: e.message }); });
        return;
      }
      case 'turn/steer': {
        if (!turn || turn.done || !thread || p.threadId !== thread.id) return err(-32600, 'no active turn to steer');
        if (p.expectedTurnId !== turn.id) return err(-32600, `expected active turn id ${p.expectedTurnId} but found ${turn.id}`);
        const text = (p.input || []).map((x) => x.text || '').join('\n');
        turn.steers.push(text);
        userItem(text);
        hook('UserPromptSubmit', thread);
        return ok({ turnId: turn.id });
      }
      case 'turn/interrupt': {
        if (!turn || turn.done || p.turnId !== turn.id) return ok({});
        const t = turn;
        t.interrupted = true;
        // An approval or a question open is resolved with the stop.
        for (const [id, w] of pending) { pending.delete(id); notify('serverRequest/resolved', { threadId: thread.id, requestId: id }); w.r({ interrupted: true }); }
        ok({});
        setTimeout(() => finish(t, 'interrupted'), 150);
        return;
      }
      case 'thread/unsubscribe': return ok({ status: 'unsubscribed' });
      default: return err(-32601, `method not found: ${m.method}`);
    }
  }

  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let m;
    try { m = JSON.parse(line); } catch { return send({ id: null, error: { code: -32700, message: 'Parse error' } }); }
    if (m.id != null && !m.method) {
      const w = pending.get(m.id);
      // A secret's answer is never logged as said: only its sha256.
      if (w && w.method === 'item/tool/requestUserInput' && m.result && m.result.answers) {
        const ans = m.result.answers;
        const secret = ans.token && ans.token.answers && ans.token.answers[0];
        if (secret) log({ secretSha: crypto.createHash('sha256').update(secret).digest('hex'), got: { id: m.id, result: { answers: { ...ans, token: { answers: ['(secret)'] } } } } });
        else log({ got: m });
      } else log({ got: m });
      if (w) { pending.delete(m.id); notify('serverRequest/resolved', { threadId: thread && thread.id, requestId: m.id }); w.r(m); }
      return;
    }
    log({ got: m });
    if (m.id != null) return onClientRequest(m);
    // A notification (initialized): nothing to answer.
  });
  rl.on('close', () => { hook('SessionEnd', thread); process.exit(0); });
}
