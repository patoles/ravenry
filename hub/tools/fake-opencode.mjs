#!/usr/bin/env node
// A stand-in for the person's `opencode`, for the OpenCode worker tests (docs/
// WORKERS.md step 5, hub/tools/worker-opencode-test.mjs): never a model run.
// It serves `opencode serve` as OpenCode 1.19.6 does, from its own OpenAPI
// document (GET /doc) and the runs recorded with the person's opencode on
// 2026-11-30 (hub/tools/fixtures/workers/opencode-run*.jsonl, cleaned):
//
//   serve --port P --hostname 127.0.0.1   "opencode server listening on http://127.0.0.1:P"; with
//                            OPENCODE_SERVER_PASSWORD every route asks for it (basic auth, 401 without)
//   POST /session            the session (ses_..., version 1.19.6), kept in FAKE_OPENCODE_HOME so a new
//                            server goes on with it; GET /session/<id>, 404 for one it never had
//   GET /session/status      { <id>: { type: busy } } for a session at work
//   POST .../prompt_async    204; the turn's events on GET /event: session.status busy, message.updated (user,
//                            then assistant with its model and tokens), message.part.updated (tool pending,
//                            running with its input, completed with its output or error; text with time.end),
//                            session.idle. Words sent while a turn runs are taken into it after the call in
//                            flight, as measured (its reply says them: "You said: ...")
//   POST .../abort           session.error MessageAbortedError, then idle
//   permission.asked         { id, permission, patterns, metadata, always, tool }; POST /permission/<id>/reply
//                            once | always | reject (+ message: its tool's error with those words, the turn goes
//                            on; without: the turn ends); always holds for this server only
//   question.asked           { id, questions [{ question, header, options [{ label, description }] }] };
//                            POST /question/<id>/reply { answers: [[...]] }, or /reject (the turn ends)
// What a turn does follows its words:
//   - the first turn of a new session, or words that say "probe": bash `echo ravenry-probe > probe.txt`, asked
//     with always `echo *`;
//   - "edit notes": an edit of notes.txt ("hello"), asked with its diff and always `*`;
//   - "ask me": its question tool, one question (Which tests should run first? unit, e2e); "ask me twice": two
//     (and Which branch? main, dev);
//   - "tests slowly": bash `npm test -- --watch=false`, asked, then running FAKE_OPENCODE_SLOW_MS (20 s) or until
//     an abort;
//   - "hit the limit": its plan's limit, as OpenCode 1.19.6 says it (read in its own code): session.status retry
//     { action: { reason account_rate_limit, title "Go limit reached", message "Usage limit reached. It will reset
//     in 2 hours. ..." }, next } and it tries again by itself at next (FAKE_OPENCODE_RESET_S from now, 7200), or
//     until an abort; then it goes on;
//   - FAKE_OPENCODE_AUTH (a file) saying "out": every turn fails with its provider's ProviderAuthError, until
//     `opencode providers login` (below) writes "in" there;
//   - "go quiet": its words begun, then nothing until an abort (its server's heartbeat goes on meanwhile:
//     server.heartbeat every FAKE_OPENCODE_HEARTBEAT_MS, 30 s by default);
//   - "new protocol": an event no OpenCode sent so far, review.asked (a request it waits on); "garble": six
//     events whose data is not JSON;
//   - any other words: "Heard: <the words>."
// GET /doc: its OpenAPI document as 1.19.6 serves it (hub/tools/fixtures/workers/opencode-doc.json, version and
// paths), less the paths FAKE_OPENCODE_DOC_DROP names (comma-separated). FAKE_OPENCODE_VERSION: the version its
// sessions say (1.19.6).
// Run as `providers login`: its own sign-in in a terminal; a line typed writes "in" to FAKE_OPENCODE_AUTH.
// Run as `attach <url> --session <id> --dir <folder>` (its terminal on the worker's server): an OpenCode-like
// screen, each line typed logged; /exit, Ctrl-C (SIGINT) or EOF quits.
// For the test, in FAKE_OPENCODE_LOG (one JSON line each): { mode, argv, auth } at start, { got: { method, path,
// body } } for each request, { ran } for a command run, { tui } for a line typed in its terminal.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const LOG = process.env.FAKE_OPENCODE_LOG || '';
const SLOW = Number(process.env.FAKE_OPENCODE_SLOW_MS || 20000);
const CWD = process.cwd();
const HOME = process.env.FAKE_OPENCODE_HOME || path.join(CWD, '.fake-opencode');
const PW = process.env.OPENCODE_SERVER_PASSWORD || '';
const log = (o) => { if (LOG) fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...o }) + '\n'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = (p) => `${p}_${Date.now().toString(16)}${crypto.randomBytes(8).toString('base64url').replace(/[-_]/g, 'x').slice(0, 14)}`;
const MODEL = { providerID: 'opencode', modelID: 'deepseek-v4.1-flash-free' };
const mode = argv[0] === 'serve' ? 'serve' : argv[0] === 'attach' ? 'attach' : argv[0] === 'providers' && argv[1] === 'login' ? 'login' : 'other';
log({ mode, argv, auth: !!PW });
const VERSION = process.env.FAKE_OPENCODE_VERSION || '1.19.6';
const AUTH = process.env.FAKE_OPENCODE_AUTH || '';
const signedOutNow = () => { if (!AUTH) return false; try { return fs.readFileSync(AUTH, 'utf8').trim() === 'out'; } catch { return false; } };

// ------------------------------------------------------------ its terminal (attach)

if (mode === 'attach') {
  const url = argv[1];
  const si = argv.indexOf('--session');
  const session = si >= 0 ? argv[si + 1] : null;
  const got = [];
  const draw = () => {
    process.stdout.write('\x1b[2J\x1b[H');
    process.stdout.write(`OpenCode stand-in (ravenry test), attached to ${url}\n  session ${session || 'a new one'}\n\n`);
    for (const l of got.slice(-8)) process.stdout.write(`> ${l}\n\n  Heard in the terminal: ${l}\n\n`);
    // Its prompt box's foot as OpenCode 1.19.6 draws it (server/opencode.mjs reads it: the box's bottom edge, ctrl+p).
    process.stdout.write(['  ┃', '  ┃  Ask anything...', '  ┃', '  ┃  Build · DeepSeek V4.1 Flash Free OpenCode', '  ╹' + '▀'.repeat(30), '   ~/chord-lab                    8.4K (1%)  ctrl+p commands'].join('\n') + '\n');
  };
  draw();
  const quit = (why) => { log({ tui: null, quit: why }); process.stdout.write('\x1b[2J\x1b[H'); process.exit(0); };
  process.on('SIGINT', () => quit('sigint'));
  process.on('SIGTERM', () => quit('sigterm'));
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => { log({ tui: line }); if (line.trim() === '/exit') return quit('exit'); got.push(line); draw(); });
  rl.on('close', () => quit('eof'));
} else if (mode === 'serve') {
  serve();
} else if (mode === 'login') {
  process.stdout.write('\u250c  Add credential\n\u2502\n\u25c6  Select provider\n\u2502  \u25cf OpenCode Zen (stand-in, ravenry test)\n\u2502\n\u2502  Press Enter once you have signed in\n');
  const rl = readline.createInterface({ input: process.stdin });
  const quit = (ok) => { log({ login: ok ? 'done' : 'quit' }); if (ok && AUTH) fs.writeFileSync(AUTH, 'in'); process.stdout.write(ok ? '\u2514  Login successful\n' : '\u2514  Cancelled\n'); process.exit(ok ? 0 : 1); };
  rl.on('line', () => quit(true));
  rl.on('close', () => quit(false));
  process.on('SIGINT', () => quit(false));
} else {
  process.stdout.write('opencode stand-in: serve or attach\n');
  process.exit(argv[0] === '--version' ? 0 : 2);
}

// ------------------------------------------------------------ the server

function serve() {
  const pi = argv.indexOf('--port');
  const want = pi >= 0 ? Number(argv[pi + 1]) : 0;
  const clients = new Set(); // SSE responses
  const allowed = []; // { permission, pattern } "always" on this server
  const perms = new Map(); // id -> { info, resolve }
  const questions = new Map(); // id -> { info, resolve }
  const turns = new Map(); // session id -> the turn running
  fs.mkdirSync(path.join(HOME, 'sessions'), { recursive: true });
  const sessFile = (sid) => path.join(HOME, 'sessions', `${sid.replace(/[^\w-]/g, '')}.json`);
  const loadSess = (sid) => { try { return JSON.parse(fs.readFileSync(sessFile(sid), 'utf8')); } catch { return null; } };
  const saveSess = (s) => fs.writeFileSync(sessFile(s.id), JSON.stringify(s));

  const emit = (type, properties) => { const d = `data: ${JSON.stringify({ id: id('evt'), type, properties })}\n\n`; for (const c of clients) { try { c.write(d); } catch { /* gone */ } } };
  const wild = (s, p) => new RegExp('^' + String(p).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 's').test(s);

  function sessionJson(s) {
    return { id: s.id, slug: 'quiet-moon', projectID: 'global', directory: s.directory, path: '', cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }, title: s.title || 'New session', version: VERSION, time: { created: s.created, updated: Date.now() } };
  }

  // ---------------------------------------------------------------- a turn

  async function runTurn(s, text) {
    const t = { sid: s.id, steers: [], aborted: false, msg: id('msg') };
    turns.set(s.id, t);
    s.turns = (s.turns || 0) + 1;
    saveSess(s);
    const userMsg = id('msg');
    emit('message.updated', { sessionID: s.id, info: { id: userMsg, role: 'user', sessionID: s.id, time: { created: Date.now() }, agent: 'build', model: MODEL } });
    emit('message.part.updated', { sessionID: s.id, part: { type: 'text', text, messageID: userMsg, sessionID: s.id, id: id('prt') }, time: Date.now() });
    emit('session.status', { sessionID: s.id, status: { type: 'busy' } });
    const info = (extra = {}) => ({ id: t.msg, role: 'assistant', sessionID: s.id, mode: 'build', agent: 'build', path: { cwd: CWD, root: '/' }, cost: 0, tokens: { total: 13867, input: 40, output: 3, reasoning: 0, cache: { write: 0, read: 13824 } }, modelID: MODEL.modelID, providerID: MODEL.providerID, time: { created: Date.now() }, ...extra });
    emit('message.updated', { sessionID: s.id, info: info() });
    const said = async (words) => {
      const pid = id('prt');
      const start = Date.now();
      emit('message.part.updated', { sessionID: s.id, part: { id: pid, messageID: t.msg, sessionID: s.id, type: 'text', text: '', time: { start } }, time: start });
      await sleep(30);
      emit('message.part.updated', { sessionID: s.id, part: { id: pid, messageID: t.msg, sessionID: s.id, type: 'text', text: words, time: { start, end: Date.now() } }, time: Date.now() });
    };
    const finish = () => {
      if (t.done) return;
      t.done = true;
      emit('message.updated', { sessionID: s.id, info: info({ finish: t.aborted ? undefined : 'stop', ...(t.aborted ? { error: { name: 'MessageAbortedError', data: { message: 'Aborted' } } } : {}) }) });
      emit('session.status', { sessionID: s.id, status: { type: 'idle' } });
      emit('session.idle', { sessionID: s.id });
      turns.delete(s.id);
    };
    // A tool call: pending, its permission (asked unless an "always" covers it), running, then its end.
    const tool = async (name, input, perm) => {
      const pid = id('prt');
      const callID = `call-${crypto.randomUUID()}`;
      const part = (state) => ({ id: pid, messageID: t.msg, sessionID: s.id, type: 'tool', tool: name, callID, state });
      emit('message.part.updated', { sessionID: s.id, part: part({ status: 'pending', input: {}, raw: '' }), time: Date.now() });
      emit('message.part.updated', { sessionID: s.id, part: part({ status: 'running', input, time: { start: Date.now() } }), time: Date.now() });
      if (perm && !perm.patterns.every((x) => allowed.some((a) => a.permission === perm.permission && wild(x, a.pattern)))) {
        const pr = { id: id('per'), sessionID: s.id, permission: perm.permission, patterns: perm.patterns, metadata: perm.metadata, always: perm.always, tool: { messageID: t.msg, callID } };
        const r = await new Promise((resolve) => { perms.set(pr.id, { info: pr, resolve }); emit('permission.asked', pr); });
        if (r.aborted) { emit('message.part.updated', { sessionID: s.id, part: part({ status: 'error', input, error: 'Tool execution aborted' }), time: Date.now() }); return 'aborted'; }
        if (r.reply === 'always') for (const p of perm.always) allowed.push({ permission: perm.permission, pattern: p });
        if (r.reply === 'reject') {
          const error = r.message ? `The user rejected permission to use this specific tool call with the following feedback: ${r.message}` : 'The user rejected permission to use this specific tool call.';
          emit('message.part.updated', { sessionID: s.id, part: part({ status: 'error', input, error }), time: Date.now() });
          return r.message ? 'corrected' : 'rejected';
        }
      }
      return { done: (status, out) => emit('message.part.updated', { sessionID: s.id, part: part({ status, input, ...(status === 'completed' ? { output: out, metadata: { output: out, exit: 0, truncated: false } } : { error: out }) }), time: Date.now() }) };
    };
    const sh = (cmd) => { let out = '', code = 0; try { out = execFileSync('/bin/sh', ['-c', cmd], { cwd: CWD, encoding: 'utf8' }); } catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); code = e.status || 1; } log({ ran: cmd, code }); return { out, code }; };
    const you = () => (t.steers.length ? ` You said: ${t.steers.join(' ')}` : '');
    try {
      await sleep(60);
      // Signed out of its provider: the turn fails with ProviderAuthError, as OpenCode says it.
      if (signedOutNow()) {
        emit('session.error', { sessionID: s.id, error: { name: 'ProviderAuthError', data: { providerID: 'opencode', message: 'No credentials for OpenCode Zen. Run opencode providers login.' } } });
        return finish();
      }
      // Its plan's limit: it says so with its own action and when it tries again, and waits for it (or an abort).
      if (/hit the limit/i.test(text)) {
        const next = Date.now() + Number(process.env.FAKE_OPENCODE_RESET_S || 7200) * 1000;
        const words = 'Usage limit reached. It will reset in 2 hours. To continue using this model now, enable usage from your available balance';
        emit('session.status', { sessionID: s.id, status: { type: 'retry', attempt: 1, message: `${words} - https://opencode.ai/workspace/stand-in/go`, action: { reason: 'account_rate_limit', provider: 'opencode', title: 'Go limit reached', message: words, label: 'Enable usage' }, next } });
        log({ limit: words, next });
        while (Date.now() < next && !t.aborted) await sleep(100);
        if (t.aborted) return finish();
        emit('session.status', { sessionID: s.id, status: { type: 'busy' } });
        await said(`Heard: ${text.replace(/\s+/g, ' ').slice(0, 300)}.${you()}`);
        return finish();
      }
      if (/go quiet/i.test(text)) {
        const pid = id('prt');
        emit('message.part.updated', { sessionID: s.id, part: { id: pid, messageID: t.msg, sessionID: s.id, type: 'text', text: 'Looking at the chords first.', time: { start: Date.now() } }, time: Date.now() });
        while (!t.aborted) await sleep(100);
        log({ quiet: true, stopped: true });
        return finish();
      }
      if (/new protocol/i.test(text)) {
        emit('review.asked', { id: id('rev'), sessionID: s.id, plan: 'Check the chords' });
        log({ proto: 'review.asked' });
        while (!t.aborted) await sleep(100);
        return finish();
      }
      if (/garble/i.test(text)) {
        for (let i = 0; i < 6; i++) for (const c of clients) { try { c.write(`data: <<chunk ${i} of a stream Ravenry does not know>>\n\n`); } catch { /* gone */ } }
        log({ garbled: 6 });
        while (!t.aborted) await sleep(100);
        return finish();
      }
      const first = s.turns === 1;
      if (first || /probe/i.test(text)) {
        const cmd = 'echo ravenry-probe > probe.txt';
        const r = await tool('bash', { command: cmd }, { permission: 'bash', patterns: [cmd], metadata: { command: cmd }, always: ['echo *'] });
        if (r === 'aborted' || t.aborted) return finish();
        if (r === 'rejected') return finish();
        if (r === 'corrected') { await sleep(200); await said(`Refused, so I left probe.txt alone.${you()}`); return finish(); }
        const x = sh(cmd);
        r.done('completed', x.out || '(no output)');
        await sleep(200);
        await said(`done${you()}`);
        return finish();
      }
      if (/edit notes/i.test(text)) {
        const f = path.join(CWD, 'notes.txt');
        const diff = `Index: ${f}\n===================================================================\n--- ${f}\n+++ ${f}\n@@ -0,0 +1,1 @@\n+hello\n\\ No newline at end of file\n`;
        const r = await tool('write', { filePath: f, content: 'hello' }, { permission: 'edit', patterns: ['notes.txt'], metadata: { filepath: f, diff }, always: ['*'] });
        if (r === 'aborted' || t.aborted || r === 'rejected') return finish();
        if (r === 'corrected') { await sleep(200); await said(`Refused, so I left notes.txt alone.${you()}`); return finish(); }
        fs.writeFileSync(f, 'hello\n');
        r.done('completed', 'Wrote file successfully.');
        await said(`done${you()}`);
        return finish();
      }
      if (/ask me/i.test(text)) {
        const qs = [{ question: 'Which tests should run first?', header: 'Tests', options: [{ label: 'unit', description: 'The fast ones, about a second.' }, { label: 'e2e', description: 'In a browser, about two minutes.' }] },
          ...(/twice/i.test(text) ? [{ question: 'Which branch?', header: 'Branch', options: [{ label: 'main', description: 'Where releases come from.' }, { label: 'dev', description: 'Where work lands first.' }] }] : [])];
        const pid = id('prt');
        const callID = `call-${crypto.randomUUID()}`;
        const part = (state) => ({ id: pid, messageID: t.msg, sessionID: s.id, type: 'tool', tool: 'question', callID, state });
        emit('message.part.updated', { sessionID: s.id, part: part({ status: 'pending', input: {}, raw: '' }), time: Date.now() });
        const q = { id: id('que'), sessionID: s.id, questions: qs, tool: { messageID: t.msg, callID } };
        const r = await new Promise((resolve) => { questions.set(q.id, { info: q, resolve }); emit('question.asked', q); emit('message.part.updated', { sessionID: s.id, part: part({ status: 'running', input: { questions: qs } }), time: Date.now() }); });
        if (r.aborted || t.aborted) return finish();
        if (r.rejected) { emit('message.part.updated', { sessionID: s.id, part: part({ status: 'error', input: { questions: qs }, error: 'The user dismissed this question' }), time: Date.now() }); return finish(); }
        const words = qs.map((x, i) => `"${x.question}"="${(r.answers[i] || []).join(', ')}"`).join(', ');
        emit('message.part.updated', { sessionID: s.id, part: part({ status: 'completed', input: { questions: qs }, output: `User has answered your questions: ${words}. You can now continue with the user's answers in mind.` }), time: Date.now() });
        await said(`You answered: ${qs.map((x, i) => (r.answers[i] || []).join(', ')).join('; ')}.${you()}`);
        return finish();
      }
      if (/tests slowly/i.test(text)) {
        await said('Running the tests.');
        const cmd = 'npm test -- --watch=false';
        const r = await tool('bash', { command: cmd }, { permission: 'bash', patterns: [cmd], metadata: { command: cmd }, always: ['npm test *'] });
        if (r === 'aborted' || t.aborted || r === 'rejected') return finish();
        if (r === 'corrected') { await said(`Refused, so I did not run the tests.${you()}`); return finish(); }
        const end = Date.now() + SLOW;
        while (Date.now() < end && !t.aborted) await sleep(100);
        if (t.aborted) { r.done('error', 'Tool execution aborted'); return finish(); }
        r.done('completed', '9 passed, 3 failed (low-e, low-a, drop-d)\n');
        await sleep(100);
        await said(`Nine of twelve chords come out right so far.${you()}`);
        return finish();
      }
      await said(`Heard: ${text.replace(/\s+/g, ' ').slice(0, 300)}.${you()}`);
      return finish();
    } catch (e) {
      process.stderr.write(`stand-in: ${e.stack}\n`);
      finish();
    }
  }

  // ---------------------------------------------------------------- its routes

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (code, body) => { res.writeHead(code, body === undefined ? {} : { 'content-type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)); };
    if (PW && req.headers.authorization !== 'Basic ' + Buffer.from(`opencode:${PW}`).toString('base64')) { log({ got: { method: req.method, path: u.pathname, refused: 401 } }); return send(401, { error: 'unauthorized' }); }
    if (u.pathname === '/event') {
      log({ got: { method: req.method, path: u.pathname } });
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ id: id('evt'), type: 'server.connected', properties: {} })}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    let b = '';
    req.on('data', (d) => { b += d; });
    req.on('end', () => {
      let body = null;
      try { body = b ? JSON.parse(b) : null; } catch { return send(400, { error: 'bad json' }); }
      log({ got: { method: req.method, path: u.pathname, ...(body != null ? { body } : {}) } });
      const m = (re) => re.exec(u.pathname);
      let x;
      if (req.method === 'POST' && u.pathname === '/session') {
        const s = { id: id('ses'), directory: u.searchParams.get('directory') || CWD, created: Date.now(), turns: 0, title: (body && body.title) || null };
        saveSess(s);
        emit('session.created', { sessionID: s.id, info: sessionJson(s) });
        return send(200, sessionJson(s));
      }
      if (req.method === 'GET' && u.pathname === '/session/status') { const o = {}; for (const k of turns.keys()) o[k] = { type: 'busy' }; return send(200, o); }
      if (req.method === 'GET' && (x = m(/^\/session\/([^/]+)$/))) { const s = loadSess(decodeURIComponent(x[1])); return s ? send(200, sessionJson(s)) : send(404, { name: 'NotFoundError', data: { message: `Session not found: ${x[1]}` } }); }
      if (req.method === 'POST' && (x = m(/^\/session\/([^/]+)\/prompt_async$/))) {
        const s = loadSess(decodeURIComponent(x[1]));
        if (!s) return send(404, { name: 'NotFoundError', data: { message: 'Session not found' } });
        const text = ((body && body.parts) || []).map((p) => p.text || '').join('\n');
        send(204);
        const t = turns.get(s.id);
        // While it works: taken into the turn after the call in flight (measured), its user message shown now.
        if (t && !t.done) { t.steers.push(text); const um = id('msg'); emit('message.updated', { sessionID: s.id, info: { id: um, role: 'user', sessionID: s.id, time: { created: Date.now() }, agent: 'build', model: MODEL } }); emit('message.part.updated', { sessionID: s.id, part: { type: 'text', text, messageID: um, sessionID: s.id, id: id('prt') }, time: Date.now() }); return; }
        runTurn(s, text);
        return;
      }
      if (req.method === 'POST' && (x = m(/^\/session\/([^/]+)\/abort$/))) {
        const sid = decodeURIComponent(x[1]);
        const t = turns.get(sid);
        if (t && !t.done) {
          t.aborted = true;
          for (const [k, w] of perms) if (w.info.sessionID === sid) { perms.delete(k); emit('permission.replied', { sessionID: sid, requestID: k, reply: 'reject' }); w.resolve({ aborted: true }); }
          for (const [k, w] of questions) if (w.info.sessionID === sid) { questions.delete(k); emit('question.rejected', { sessionID: sid, requestID: k }); w.resolve({ aborted: true }); }
          emit('session.error', { sessionID: sid, error: { name: 'MessageAbortedError', data: { message: 'Aborted' } } });
        }
        return send(200, true);
      }
      if (req.method === 'GET' && u.pathname === '/permission') return send(200, [...perms.values()].map((w) => w.info));
      if (req.method === 'GET' && u.pathname === '/question') return send(200, [...questions.values()].map((w) => w.info));
      if (req.method === 'POST' && (x = m(/^\/permission\/([^/]+)\/reply$/))) {
        const w = perms.get(decodeURIComponent(x[1]));
        const reply = body && body.reply;
        if (!w) return send(404, { _tag: 'PermissionNotFoundError', requestID: x[1], message: 'not found' });
        if (!['once', 'always', 'reject'].includes(reply)) return send(400, { error: 'reply is once, always or reject' });
        perms.delete(w.info.id);
        emit('permission.replied', { sessionID: w.info.sessionID, requestID: w.info.id, reply });
        w.resolve({ reply, message: body.message || null });
        return send(200, true);
      }
      if (req.method === 'POST' && (x = m(/^\/question\/([^/]+)\/(reply|reject)$/))) {
        const w = questions.get(decodeURIComponent(x[1]));
        if (!w) return send(404, { _tag: 'QuestionNotFoundError', requestID: x[1], message: 'not found' });
        questions.delete(w.info.id);
        if (x[2] === 'reject') { emit('question.rejected', { sessionID: w.info.sessionID, requestID: w.info.id }); w.resolve({ rejected: true }); return send(200, true); }
        const answers = (body && body.answers) || [];
        emit('question.replied', { sessionID: w.info.sessionID, requestID: w.info.id, answers });
        w.resolve({ answers });
        return send(200, true);
      }
      if (req.method === 'GET' && u.pathname === '/doc') {
        const doc = JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'workers', 'opencode-doc.json'), 'utf8'));
        const drop = new Set(String(process.env.FAKE_OPENCODE_DOC_DROP || '').split(',').filter(Boolean));
        const paths = {};
        for (const [k, ms] of Object.entries(doc.paths)) if (!drop.has(k)) paths[k] = Object.fromEntries(ms.map((x) => [x, { operationId: `${k}.${x}` }]));
        return send(200, { openapi: doc.openapi, info: doc.info, paths });
      }
      if (req.method === 'GET' && u.pathname === '/config/providers') return send(200, { providers: [{ id: 'opencode', name: 'OpenCode Zen', models: { [MODEL.modelID]: { id: MODEL.modelID, name: 'DeepSeek V4.1 Flash Free', limit: { context: 200000, output: 32000 } } } }], default: { opencode: MODEL.modelID } });
      return send(404, { error: `no route ${req.method} ${u.pathname}` });
    });
  });
  // Its server's heartbeat, while it lives (never a sign the turn moves).
  setInterval(() => emit('server.heartbeat', {}), Number(process.env.FAKE_OPENCODE_HEARTBEAT_MS || 30000)).unref();
  server.listen(want || 4096, '127.0.0.1', () => {
    if (!PW) process.stdout.write('Warning: OPENCODE_SERVER_PASSWORD is not set; server is unsecured.\n');
    process.stdout.write(`opencode server listening on http://127.0.0.1:${server.address().port}\n`);
  });
  const quit = () => { for (const c of clients) { try { c.end(); } catch { /* gone */ } } server.close(); process.exit(0); };
  process.on('SIGTERM', quit);
  process.on('SIGINT', quit);
}
