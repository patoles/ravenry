// Codex's transport for a worker (docs/WORKERS.md section 1, phase 3 step
// 4): `codex app-server --listen stdio://`, JSON-RPC one line each way, one
// app-server per worker (never the person's shared daemon), the person's own
// installed `codex` on their own login. Never an API key, never a credential
// read or passed, no SDK in place of the CLI.
//
// The pure part (args, what a call is, the card's words) is shared by the
// runner (server/workerrun.mjs) and the hub (server/workers.mjs); the
// transport (codexTransport) runs inside the runner, which hands it its own
// state and its journal, so a Codex worker writes the same status.json,
// trace.jsonl and pane log as a Claude Code one.
//
// Measured on this Mac with Codex 0.166.0 (hub/tools/fixtures/workers/
// codex-run*.jsonl, cleaned):
//   - initialize, then initialized; thread/start { cwd } answers the thread
//     (its id, its rollout's path) and the model; thread/resume { threadId }
//     the same for one that ran before;
//   - turn/start { threadId, input } answers the turn's id; turn/started,
//     item/started and item/completed (userMessage, agentMessage with phase
//     commentary or final_answer, reasoning, commandExecution, fileChange,
//     webSearch, mcpToolCall), deltas, thread/tokenUsage/updated,
//     account/rateLimits/updated, turn/completed with its status (completed,
//     interrupted, failed and its error);
//   - a command's approval (item/commandExecution/requestApproval) names the
//     command, its folder and the decisions it takes (availableDecisions):
//     under the policies measured, accept, acceptWithExecpolicyAmendment (a
//     rule kept in the person's own files, never offered here) and cancel;
//     acceptForSession and decline only when it lists them. A file change's
//     (item/fileChange/requestApproval) names only its item: the file and its
//     diff are in the item started just before. cancel ends the turn
//     (interrupted); decline lets it go on;
//   - turn/steer { threadId, input, expectedTurnId } goes into the running
//     turn; turn/interrupt { threadId, turnId } ends it within 3 s.
// A model the account refuses fails the turn at once ("The 'gpt-5.4' model
// is not supported when using Codex with a ChatGPT account."): with the
// fallback the hub names (the codexModel setting, else Codex's own default,
// as server/codexexec.mjs does), the same words go again on that model.

import { CODEX_KNOWN_REQUESTS } from './workercompat.mjs';
import { formQuestions } from './workeracp.mjs';

const one = (s, n = 200) => { const x = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };

/**
 * Where its plan's window that ran out resets, from its own rate limits (account/rateLimits): { resetsAt (ISO),
 * window ("5 h") } of the window at its limit, else of the fullest, else nulls.
 */
export function limitReset(limit) {
  const ws = limit && limit.kind === 'codex' ? [limit.primary, limit.secondary].filter((w) => w && Number.isFinite(w.resetsAt)) : [];
  if (!ws.length) return { resetsAt: null, window: null };
  const full = ws.filter((w) => Number(w.usedPercent) >= 100);
  const w = (full.length ? full : ws).sort((a, b) => (full.length ? b.resetsAt - a.resetsAt : (b.usedPercent || 0) - (a.usedPercent || 0)))[0];
  const m = Number(w.windowDurationMins);
  return { resetsAt: new Date(w.resetsAt * 1000).toISOString(), window: !Number.isFinite(m) ? null : m % 1440 === 0 ? `${m / 1440} days` : m % 60 === 0 ? `${m / 60} h` : `${m} min` };
}

/**
 * An MCP server's form (mcpServer/elicitation/request) as questions, when it maps to cards: mode form, every field
 * a choice, a yes or no, or words (formQuestions, as ACP's elicitation), none nested. Null when it does not (a link
 * to open, a form of its own kind): then the Desk asks the person to answer it in its terminal.
 */
export function mcpQuestions(p = {}) {
  if (p.mode !== 'form' || !p.requestedSchema || typeof p.requestedSchema !== 'object') return null;
  const props = p.requestedSchema.properties && typeof p.requestedSchema.properties === 'object' ? p.requestedSchema.properties : null;
  if (!props || !Object.keys(props).length) return null;
  for (const v of Object.values(props)) {
    if (!v || typeof v !== 'object') return null;
    const t = v.type;
    if (!['string', 'number', 'integer', 'boolean', 'array'].includes(t)) return null;
    if (t === 'array' && !(v.items && (Array.isArray(v.items.enum) || Array.isArray(v.items.oneOf) || Array.isArray(v.items.anyOf)))) return null;
  }
  const qs = formQuestions({ ...p, message: p.message });
  if (!qs.length) return null;
  // One field with no words of its own: the form's message is its question.
  if (qs.length === 1 && !(props[qs[0].key].title || props[qs[0].key].description)) qs[0].question = String(p.message || qs[0].question).slice(0, 2000);
  return qs;
}

/** The app-server's words: stdio, the model when the hub names one (the configured one known refused). */
export function serverArgs({ model = null } = {}) {
  const a = ['app-server', '--listen', 'stdio://'];
  if (model) a.push('-c', `model="${String(model).replace(/"/g, '')}"`);
  return a;
}

/**
 * Its own terminal on the same thread (Open in terminal): `codex
 * --no-daemon resume <thread>`, in this pane's own process (the shared
 * daemon would run its hooks with another pane's environment), measured on
 * Codex 0.166.0 (`--no-daemon` parses before `resume` and after it).
 */
export function tuiArgs(thread, { model = null } = {}) {
  return ['--no-daemon', 'resume', ...(model ? ['-m', model] : []), thread];
}

/** A shell call's own command: `/bin/zsh -lc 'echo hi > p.txt'` is `echo hi > p.txt`. */
export function innerCommand(command, actions = null) {
  const acts = Array.isArray(actions) ? actions : [];
  if (acts.length === 1 && acts[0] && typeof acts[0].command === 'string' && acts[0].command.trim()) return acts[0].command.trim();
  const c = String(command || '').trim();
  const m = /^(?:\/\S*\/)?(?:ba|z|da|k)?sh\s+-l?c\s+(['"])([\s\S]*)\1$/.exec(c);
  if (m) return m[1] === "'" ? m[2].replace(/'\\''/g, "'") : m[2];
  return c;
}

/**
 * An item as the calls page and the pane's log name it, in Claude Code's
 * names (server/trace.mjs callOf reads them): { name, input }, or null for
 * an item that is not a call (what it said, its reasoning, your words).
 */
export function itemCall(item = {}) {
  const t = item.type;
  if (t === 'commandExecution') {
    const acts = Array.isArray(item.commandActions) ? item.commandActions : [];
    const cmd = innerCommand(item.command, acts);
    if (acts.length === 1 && acts[0].type === 'read' && acts[0].path) return { name: 'Read', input: { file_path: acts[0].path, command: cmd } };
    if (acts.length === 1 && acts[0].type === 'search' && acts[0].query) return { name: 'Grep', input: { pattern: acts[0].query, ...(acts[0].path ? { path: acts[0].path } : {}), command: cmd } };
    if (acts.length === 1 && acts[0].type === 'listFiles') return { name: 'Glob', input: { pattern: acts[0].path || '.', command: cmd } };
    return { name: 'Bash', input: { command: cmd } };
  }
  if (t === 'fileChange') {
    const ch = Array.isArray(item.changes) ? item.changes : [];
    const f = ch[0] || {};
    const add = f.kind && f.kind.type === 'add';
    return { name: add && ch.length === 1 ? 'Write' : 'Edit', input: { file_path: f.path || '', ...(ch.length > 1 ? { description: `${ch.length} files` } : {}) } };
  }
  if (t === 'webSearch') return { name: 'WebSearch', input: { query: item.query || (item.action && (item.action.query || item.action.url)) || '' } };
  if (t === 'mcpToolCall') return { name: `mcp__${item.server || 'tool'}__${item.tool || 'call'}`, input: {} };
  if (t === 'dynamicToolCall') return { name: String(item.tool || item.name || 'Tool'), input: {} };
  if (t === 'collabAgentToolCall' || t === 'subAgentActivity') return { name: 'Agent', input: { description: item.prompt || item.description || 'An agent' } };
  if (t === 'imageView' && item.path) return { name: 'Read', input: { file_path: item.path } };
  return null;
}

/** What a finished item says: { err, text } for its result. */
export function itemResult(item = {}) {
  if (item.type === 'commandExecution') {
    const declined = item.status === 'declined';
    const err = declined || item.status === 'failed' || (Number.isInteger(item.exitCode) && item.exitCode !== 0);
    const text = declined ? 'You refused it, so it did not run.' : String(item.aggregatedOutput || '');
    return { err, text };
  }
  if (item.type === 'fileChange') {
    const declined = item.status === 'declined';
    const ch = Array.isArray(item.changes) ? item.changes : [];
    return { err: declined || item.status === 'failed', text: declined ? 'You refused it, so nothing changed.' : ch.map((c) => c.diff || '').join('\n').slice(0, 16000) };
  }
  if (item.type === 'mcpToolCall') return { err: !!item.error, text: item.error ? String(item.error.message || 'it failed') : '' };
  return { err: item.status === 'failed', text: '' };
}

/** A diff's added and taken lines: { plus, minus }. */
export function diffCounts(diff) {
  let plus = 0, minus = 0;
  const ls = String(diff || '').split('\n');
  const unified = ls.some((l) => l.startsWith('@@'));
  for (const l of ls) {
    if (unified) { if (l.startsWith('+') && !l.startsWith('+++')) plus++; else if (l.startsWith('-') && !l.startsWith('---')) minus++; } else if (l) plus++;
  }
  return { plus, minus };
}

/**
 * Its decisions for a request, from what the request offers: { once,
 * session, refuse } (each a decision, or null when not offered). A command's
 * request lists them (availableDecisions); a file change's takes accept,
 * acceptForSession, decline and cancel. acceptWithExecpolicyAmendment
 * writes a rule into the person's own files and is never offered: "for this
 * session" means this work only.
 */
export function decisionsOf(kind, available) {
  const av = Array.isArray(available) ? available : null;
  const has = (d) => !av || av.some((x) => x === d);
  if (kind === 'permissions') return { once: 'turn', session: 'session', refuse: 'none' };
  return { once: has('accept') ? 'accept' : null, session: has('acceptForSession') ? 'acceptForSession' : null, refuse: has('decline') ? 'decline' : has('cancel') ? 'cancel' : null };
}

/** "2% of its 30-day limit", "Its 5-hour limit is reached": a usage as the Trace's head says it. */
export function usageWords(u) {
  if (!u) return null;
  const w = String(u.window || '').replace(/^(\d+) days?$/, '$1-day').replace(/^(\d+) h$/, '$1-hour').replace(/^(\d+) min$/, '$1-minute');
  return u.reached ? `Its ${w || 'plan'} limit is reached` : `${u.percent}% of its ${w ? `${w} ` : ''}limit`;
}

/** Its plan's window, said the same for Claude Code and Codex: { percent, window, resetsAt, plan, reached, words } or null. */
export function usageOf(limit) {
  const u = usageOfRaw(limit);
  return u ? { ...u, words: usageWords(u) } : null;
}
function usageOfRaw(limit) {
  if (!limit || typeof limit !== 'object') return null;
  const mins = (m) => (!Number.isFinite(m) ? null : m % 1440 === 0 ? `${m / 1440} days` : m % 60 === 0 ? `${m / 60} h` : `${m} min`);
  if (limit.kind === 'codex') {
    const ws = [limit.primary, limit.secondary].filter((w) => w && Number.isFinite(w.usedPercent));
    if (!ws.length) return null;
    const w = ws.sort((a, b) => b.usedPercent - a.usedPercent)[0];
    return { percent: Math.round(w.usedPercent), window: mins(w.windowDurationMins), resetsAt: Number.isFinite(w.resetsAt) ? new Date(w.resetsAt * 1000).toISOString() : null, plan: limit.planType || null, reached: !!limit.reached };
  }
  // Claude Code's rate_limit_event: its windows' utilization (0 to 1).
  const ws = limit.unifiedWindows && typeof limit.unifiedWindows === 'object' ? Object.entries(limit.unifiedWindows) : [];
  if (!ws.length) return null;
  const [name, w] = ws.sort((a, b) => (b[1].utilization || 0) - (a[1].utilization || 0))[0];
  const words = { five_hour: '5 h', seven_day: '7 days', seven_day_opus: '7 days', seven_day_sonnet: '7 days' };
  return { percent: Math.round((w.utilization || 0) * 100), window: words[name] || name.replace(/_/g, ' '), resetsAt: Number.isFinite(w.resetsAt) ? new Date(w.resetsAt * 1000).toISOString() : null, plan: null, reached: w.status === 'rejected' || limit.status === 'rejected' };
}

/** A turn's failure that says the account cannot use its model (server/codexexec.mjs isRefusal's words). */
export const isRefusal = (msg) => /model is not supported|not supported when using Codex|model[^.]*does not exist|unknown model|model_not_found|invalid model/i.test(String(msg || ''));

const text = (t) => [{ type: 'text', text: String(t), text_elements: [] }];

/**
 * The transport inside the runner. `rt` is the runner's side: { st, NAME,
 * write, journal, say, note, C, one, sayNow, closeRequest, callOf, send
 * (a raw line to the app-server), afterTurn (lines that wait for the turn's
 * end), clearStopTimers, ended (the process ended by itself) }.
 */
export function codexTransport(rt, { model = null, fallback = null, opened = false } = {}) {
  // What went wrong is said through the runner (step 6); a side without those (the replays) hears nothing of it.
  rt = { beat() {}, badLine() {}, limitHit() {}, signedOut() {}, streamChanged() {}, turnEnded() {}, withCarry: (p) => p, ...rt };
  const { st } = rt;
  // What the person's own settings allow, for a thread begun where it could only read (`opened`): sent with its next turn.
  let own = null;
  let nextId = 1;
  const waits = new Map(); // id -> resolve
  let thread = null; // its id once known
  let ready = false;
  const queue = []; // words said before its thread is there: { text, steer }
  const items = new Map(); // item id -> the item started (a file change's request names only it)
  let turn = null; // the running turn's id
  let lastInput = null; // the words of the turn that runs (sent again on the fallback model)
  let fellBack = false;
  let useModel = model;
  const secrets = new Map(); // question key -> its secret answer, never in status.json, the journal or the log

  function call(method, params) {
    const id = nextId++;
    const p = new Promise((resolve) => waits.set(id, resolve));
    rt.send({ id, method, ...(params !== undefined ? { params } : {}) });
    return p;
  }
  const reply = (id, result) => rt.send({ id, result });
  const replyError = (id, message) => rt.send({ id, error: { code: -32601, message } });

  async function begin({ resume, prompt }) {
    ready = false;
    thread = null;
    turn = null;
    items.clear();
    const init = await call('initialize', { clientInfo: { name: 'ravenry', title: 'Ravenry', version: '1' }, capabilities: { experimentalApi: true, requestAttestation: false } });
    if (init.error) { fail(`${rt.NAME} did not start: ${init.error.message || 'its initialize was refused'}`); return; }
    const ua = init.result && init.result.userAgent ? String(init.result.userAgent) : '';
    const v = /\/(\d+\.\d+\.\d+)/.exec(ua);
    st.version = v ? v[1] : st.version;
    rt.send({ method: 'initialized', params: {} });
    // Its plan's window, read once now and kept as it moves (account/rateLimits/updated).
    call('account/rateLimits/read').then((r) => { if (r.result && r.result.rateLimits) setLimit(r.result.rateLimits); });
    // Signed out (no account, and its provider needs one): said now, before a turn fails on it.
    call('account/read', { refreshToken: false }).then((r) => { const a = r.result; if (a && a.account == null && a.requiresOpenaiAuth) rt.signedOut('No account is signed in to Codex.'); });
    const params = { cwd: st.cwd, ...(useModel ? { model: useModel } : {}) };
    // A conversation's thread (server/talks.mjs) ran in a sandbox that writes nothing, and a resumed thread keeps the
    // sandbox of its last turn (measured, 0.166.0: "operation not permitted" in the work's own folder). The one the
    // person's settings give here is read off an empty thread that is never kept, and goes with the first turn.
    if (opened && resume && st.session) {
      opened = false;
      const e = await call('thread/start', { ...params, ephemeral: true });
      const x = e.result;
      if (x && x.sandbox) own = { sandboxPolicy: x.sandbox, ...(x.approvalPolicy != null ? { approvalPolicy: x.approvalPolicy } : {}), ...(x.approvalsReviewer != null ? { approvalsReviewer: x.approvalsReviewer } : {}) };
    }
    let r = resume && st.session ? await call('thread/resume', { threadId: st.session, excludeTurns: true, ...params }) : null;
    // The conversation's thread does not open: a new one, the conversation in words first.
    const words = r && r.error ? rt.withCarry(null) : null;
    if (words) { rt.note(`       Its conversation ${st.session} did not open (${one((r.error && r.error.message) || '', 120)}): a new one starts.`); prompt = `${words}\n\n${prompt || ''}`.trim(); r = null; }
    if (!r) r = await call('thread/start', params);
    if (r.error || !r.result || !r.result.thread) { fail(`${rt.NAME} could not ${resume ? 'resume its thread' : 'start a thread'}: ${(r.error && r.error.message) || 'no thread'}`); return; }
    thread = r.result.thread.id;
    st.session = thread;
    st.rollout = r.result.thread.path || st.rollout || null;
    st.model = r.result.model || st.model;
    rt.note(`${rt.NAME} ${st.version || ''} on ${st.model || 'its model'}, thread ${thread}.`);
    ready = true;
    if (st.state === 'starting') st.state = st.working ? 'working' : 'idle';
    rt.write();
    if (prompt) rt.sayNow(prompt, 'you');
    while (queue.length) { const q = queue.shift(); sendWords(q.text, q.steer); }
  }

  function fail(why) {
    st.state = 'stopped';
    st.error = why;
    rt.say('Error', why, rt.C.bad);
    rt.write();
  }

  // The person's words: into the running turn (turn/steer), else a new turn.
  async function sendWords(t, steer) {
    if (!ready) { queue.push({ text: t, steer }); return; }
    if (steer && turn) {
      const r = await call('turn/steer', { threadId: thread, input: text(t), expectedTurnId: turn });
      if (!r.error) return;
      // The turn ended between: a turn of its own.
    }
    lastInput = t;
    const r = await call('turn/start', { threadId: thread, input: text(t), ...(useModel && fellBack ? { model: useModel } : {}), ...(own || {}) });
    if (!r.error) own = null;
    if (r.error) { st.working = false; st.state = 'idle'; st.error = `${rt.NAME} did not take it: ${r.error.message || 'refused'}`; rt.say('Error', st.error, rt.C.bad); rt.write(); return; }
    if (r.result && r.result.turn && r.result.turn.id && !turn) turn = r.result.turn.id;
  }

  function setLimit(s) {
    if (!s || typeof s !== 'object') return;
    const prev = st.limit && st.limit.kind === 'codex' ? st.limit : { kind: 'codex' };
    // A rolling update is sparse: what it does not say is kept.
    st.limit = {
      kind: 'codex',
      primary: s.primary || prev.primary || null,
      secondary: s.secondary !== undefined && s.secondary !== null ? s.secondary : prev.secondary || null,
      planType: s.planType || prev.planType || null,
      reached: s.rateLimitReachedType != null ? !!s.rateLimitReachedType : !!prev.reached,
    };
    st.limitAt = new Date().toISOString();
  }

  // ---------------------------------------------------------------- its lines

  function onMessage(e) {
    // An answer to one of ours.
    if (e.id != null && !e.method) { const w = waits.get(e.id); if (w) { waits.delete(e.id); w(e); } return; }
    // A request of its own: an approval, a question; anything else is answered with an error so it never waits on it.
    if (e.id != null && e.method) { onRequest(e); return; }
    const p = e.params || {};
    if (p.threadId && thread && p.threadId !== thread) return;
    switch (e.method) {
      case 'turn/started': {
        turn = p.turn && p.turn.id ? p.turn.id : turn;
        if (!st.working) { st.working = true; st.turnAt = new Date().toISOString(); }
        st.state = st.request ? 'asking' : 'working';
        return;
      }
      case 'item/started': return itemStarted(p.item || {});
      case 'item/completed': return itemCompleted(p.item || {});
      case 'serverRequest/resolved': {
        // Answered elsewhere, or withdrawn (a stop): its card closes.
        if (st.request && String(st.request.id) === String(p.requestId)) { st.request = null; st.state = st.working ? 'working' : 'idle'; rt.write(); }
        return;
      }
      case 'thread/tokenUsage/updated': {
        const u = p.tokenUsage || {};
        if (u.last) st.context = { used: u.last.totalTokens || 0, window: u.modelContextWindow || null };
        return;
      }
      case 'account/rateLimits/updated': setLimit(p.rateLimits); return;
      case 'error': {
        const m = p.error && p.error.message ? p.error.message : 'an error';
        if (p.willRetry) rt.say('Retry', one(m), rt.C.bad);
        return;
      }
      case 'model/rerouted': if (p.toModel || p.model) st.model = p.toModel || p.model; return;
      case 'turn/completed': return turnCompleted(p.turn || {});
      default: return; // deltas, status, metadata: in events.jsonl, nothing changes here
    }
  }

  function itemStarted(it) {
    if (!it.id) return;
    items.set(it.id, it);
    const c = itemCall(it);
    if (!c) return;
    if (!st.working) { st.working = true; st.turnAt = new Date().toISOString(); st.state = 'working'; }
    const k = rt.callOf(c.name, c.input);
    rt.journal({ k: 'call', id: it.id, name: c.name, input: c.input });
    st.now = { text: [k.verb, k.code].filter(Boolean).join(' '), verb: k.verb, code: k.code, tool: c.name, at: new Date().toISOString() };
    rt.say(k.kind, k.code || c.name, k.kind === 'Run' ? rt.C.run : rt.C.read);
  }

  function itemCompleted(it) {
    if (it.type === 'agentMessage') {
      const t = String(it.text || '');
      if (!t.trim()) return;
      st.said = { text: one(t, 600), at: new Date().toISOString() };
      st.now = { text: one(t.split(/(?<=[.!?])\s/)[0], 200), verb: '', code: '', at: st.said.at };
      rt.say('Said', one(t, 600), rt.C.said);
      rt.journal({ k: 'said', text: t.slice(0, 16000) });
      return;
    }
    const c = itemCall(it);
    if (!c) return;
    items.delete(it.id);
    const res = itemResult(it);
    rt.journal({ k: 'result', id: it.id, err: !!res.err, text: res.text.slice(0, 16000) });
    const first = one(String(res.text).split('\n').find((l) => l.trim()) || '', 200);
    // A call ended by a stop says so, not that it failed.
    const stopped = res.err && !first && st.stoppedAt && Date.now() - Date.parse(st.stoppedAt) < 30000;
    if (stopped) rt.say('', rt.col(rt.C.dim, 'stopped'));
    else if (res.err) rt.say('', rt.col(rt.C.bad, first || 'it failed'));
    else if (c.name === 'Bash' && first) rt.say('', rt.col(rt.C.dim, first));
    if (st.now && st.now.tool) st.now = { ...st.now, done: true };
  }

  function turnCompleted(t) {
    const status = t.status || 'completed';
    const err = t.error && t.error.message ? String(t.error.message) : null;
    turn = null;
    // A model the account refuses: once, the same words again on the fallback the hub named.
    if (status === 'failed' && isRefusal(err) && fallback && !fellBack && lastInput != null) {
      fellBack = true;
      useModel = fallback;
      st.model = fallback;
      rt.say('Model', `${one(err, 200)} It goes on with ${fallback}.`, rt.C.dim);
      const again = lastInput;
      setImmediate(() => sendWords(again, false));
      return;
    }
    st.working = false;
    st.turnEndAt = new Date().toISOString();
    st.request = null;
    st.state = 'idle';
    rt.clearStopTimers();
    const ms = Number.isFinite(t.durationMs) ? t.durationMs : null;
    if (status === 'interrupted') { rt.say('Stop', 'Stopped.', rt.C.dim); rt.journal({ k: 'stop' }); }
    rt.journal({ k: 'end', ok: status === 'completed', ...(ms != null ? { ms } : {}), ...(status === 'failed' ? { error: one(err || 'it failed', 300) } : {}), ...(status === 'interrupted' ? { stopped: true } : {}) });
    if (status === 'failed') { st.error = one(err || 'The turn failed.', 300); rt.say('Error', st.error, rt.C.bad); } else st.error = null;
    // Its usage limit (usageLimitExceeded, "You've hit your usage limit ..."), its sign-in gone (unauthorized): calls.
    const info = t.error && t.error.codexErrorInfo;
    if (status === 'failed' && (info === 'usageLimitExceeded' || /hit your usage limit/i.test(err || ''))) rt.limitHit({ ...limitReset(st.limit), words: err });
    if (status === 'failed' && (info === 'unauthorized' || /sign in again|log out and sign in|codex login/i.test(err || ''))) rt.signedOut(err);
    rt.turnEnded(status === 'completed');
    if (st.said) st.now = { text: st.said.text.split(/(?<=[.!?])\s/)[0], verb: '', code: '', at: st.turnEndAt, rest: true };
    rt.note(`       Turn over${ms != null ? ` (${Math.round(ms / 1000)} s)` : ''}. Waiting for you.`);
    rt.write();
    rt.turnOver();
  }

  // ---------------------------------------------------------------- its requests

  function onRequest(e) {
    const p = e.params || {};
    const m = e.method;
    if (m === 'item/commandExecution/requestApproval' || m === 'item/fileChange/requestApproval' || m === 'item/permissions/requestApproval') return permission(e);
    if (m === 'item/tool/requestUserInput') return question(e);
    if (m === 'mcpServer/elicitation/request') return mcpForm(e);
    // Never answered for the person: a login refresh, an attestation, a tool of the client's.
    replyError(e.id, `Ravenry does not handle ${m}.`);
    // One the runner does not know at all: its stream changed; the work goes on in its terminal.
    if (!CODEX_KNOWN_REQUESTS.has(m)) rt.streamChanged(`a request it calls ${one(m, 80)}`);
    void p;
  }

  // An MCP server's form: its questions as cards when they map, else a call to answer it in its terminal.
  function mcpForm(e) {
    const p = e.params || {};
    const server = one(p.serverName || 'an MCP server', 60);
    const qs = mcpQuestions(p);
    if (qs) {
      st.request = { id: String(e.id), rpc: e.id, transport: 'codex', tool: 'mcpElicitation', kind: 'question', mcp: { server }, input: {}, questions: qs.map(({ type, ...q }) => ({ ...q, header: q.header || null, secret: false, options: q.options.map(({ value, ...o }) => o) })), answers: {}, types: Object.fromEntries(qs.map((q) => [q.key, { type: q.type, multi: q.multi, otherKey: q.otherKey, values: Object.fromEntries(q.options.map((o) => [o.label, o.value])) }])), toolUseId: null, at: new Date().toISOString(), verb: 'Asks', code: '' };
      st.state = 'asking';
      st.now = { text: `Asks: ${one(qs[0].question, 200)}`, verb: '', code: '', tool: 'mcpElicitation', asks: true, at: st.request.at };
      rt.say('Asks', `${server}: ${one(qs[0].question, 300)}${qs.length > 1 ? ` (and ${qs.length - 1} more)` : ''}`, rt.C.asks);
      rt.note('       It waits for you: the question is on your Desk and your phone.');
      rt.journal({ k: 'asks', request: String(e.id), tool: 'AskUserQuestion', questions: qs.map((x) => x.question) });
      rt.write();
      return;
    }
    st.request = { id: String(e.id), rpc: e.id, transport: 'codex', tool: 'mcpElicitation', kind: 'call', call: { type: 'mcp', server, message: one(p.message || '', 600), url: p.mode === 'url' && p.url ? String(p.url).slice(0, 2000) : null, mode: String(p.mode || '') }, input: {}, at: new Date().toISOString(), verb: 'Asks', code: '' };
    st.state = 'asking';
    st.now = { text: `Asks: ${one(p.message || server, 200)}`, verb: '', code: '', tool: 'mcpElicitation', asks: true, at: st.request.at };
    rt.say('Asks', `${server}: ${one(p.message || 'a form', 300)}`, rt.C.asks);
    rt.note('       Ravenry cannot show this as a card: the Desk asks you to answer it in its terminal, or decline it.');
    rt.journal({ k: 'asks', request: String(e.id), tool: 'AskUserQuestion', questions: [one(p.message || `${server} asks`, 300)] });
    rt.write();
  }

  /** An MCP form Ravenry cannot show: declined (Codex goes on without it), or cancelled before its terminal opens. */
  function answerCall(r, a, by) {
    if (a.act === 'decline') return rt.closeRequest(r, { action: 'decline', content: null }, `Declined${by}`, { allow: false, by: a.by || null });
    if (a.act === 'terminal') return rt.closeRequest(r, { action: 'cancel', content: null }, `To its terminal${by}`, { allow: false, by: a.by || null });
    return { ok: false, error: 'It has no such answer.' };
  }

  function permission(e) {
    const p = e.params || {};
    const kind = e.method === 'item/commandExecution/requestApproval' ? 'command' : e.method === 'item/fileChange/requestApproval' ? 'fileChange' : 'permissions';
    const it = items.get(p.itemId) || {};
    let tool, input, rule = null;
    if (kind === 'command') {
      const cmd = innerCommand(p.command || it.command, p.commandActions || it.commandActions);
      tool = 'Bash';
      input = { command: cmd, ...(p.cwd ? { cwd: p.cwd } : {}) };
      rule = cmd;
    } else if (kind === 'fileChange') {
      const ch = Array.isArray(it.changes) ? it.changes : [];
      const f = ch[0] || {};
      tool = ch.length === 1 && f.kind && f.kind.type === 'add' ? 'Write' : 'Edit';
      const d = ch.reduce((a, c) => { const n = diffCounts(c.diff); return { plus: a.plus + n.plus, minus: a.minus + n.minus }; }, { plus: 0, minus: 0 });
      input = { file_path: f.path || '', files: ch.map((c) => c.path).slice(0, 20), diff: ch.map((c) => c.diff || '').join('\n').slice(0, 8000), plus: d.plus, minus: d.minus, ...(p.grantRoot ? { grantRoot: p.grantRoot } : {}) };
    } else {
      tool = 'Permissions';
      input = { permissions: p.permissions || {}, cwd: p.cwd || null };
    }
    const decisions = decisionsOf(kind, p.availableDecisions);
    // Its log and Trace say what Codex calls it: a shell, a file change (the runner keeps Claude Code's names for the rest).
    const shown = kind === 'command' ? 'Shell' : kind === 'fileChange' ? 'File change' : 'Permissions';
    // Allowed for this session before (in this process or one before it: a takeover, a hand back): not asked again.
    const key = kind === 'command' ? `Bash(${rule})` : kind === 'fileChange' ? 'Edit' : null;
    if (key && st.sessionRules.includes(key)) {
      reply(e.id, { decision: decisions.session || 'accept' });
      rt.journal({ k: 'asks', request: String(e.id), tool: shown, code: rule || input.file_path || '', ...(p.itemId ? { call: p.itemId } : {}) });
      rt.journal({ k: 'answer', request: String(e.id), allow: true, scope: 'session', auto: true });
      rt.say('Asks', `${shown} ${one(rule || input.file_path || '', 200)}`.trim(), rt.C.asks);
      rt.say('', rt.col(rt.C.dim, 'Allowed: you allowed it for this session.'));
      return;
    }
    const k = rt.callOf(tool === 'Permissions' ? 'Permissions' : tool, input);
    st.request = {
      id: String(e.id), rpc: e.id, transport: 'codex', codexKind: kind, tool, display: kind === 'command' ? 'Shell' : kind === 'fileChange' ? 'File change' : 'Permissions', input,
      description: p.reason || null, decisions, itemId: p.itemId || null, toolUseId: p.itemId || null,
      reason: p.reason || null, at: new Date().toISOString(), verb: k.verb, code: kind === 'permissions' ? one(p.reason || 'more access', 200) : k.code,
    };
    st.state = 'asking';
    const code = kind === 'permissions' ? one(p.reason || 'more access', 200) : k.code;
    st.now = { text: `Asks: ${tool} ${code}`.trim(), verb: k.verb, code, tool, asks: true, at: st.request.at };
    rt.say('Asks', `${shown} ${code}`.trim(), rt.C.asks);
    rt.note('       It waits for you: the card is on your Desk and your phone.');
    rt.journal({ k: 'asks', request: String(e.id), tool: shown, code, ...(p.itemId ? { call: p.itemId } : {}) });
    rt.write();
  }

  function question(e) {
    const p = e.params || {};
    const qs = (Array.isArray(p.questions) ? p.questions : []).slice(0, 8).map((q, i) => ({
      key: String((q && q.id) || `q${i}`), question: String((q && q.question) || '').slice(0, 2000), header: q && q.header ? String(q.header).slice(0, 60) : null, multi: false,
      other: q ? q.isOther !== false : true, secret: !!(q && q.isSecret),
      options: (Array.isArray(q && q.options) ? q.options : []).slice(0, 8).map((o) => ({ label: String((o && o.label) || '').slice(0, 200), description: o && o.description ? String(o.description).slice(0, 400) : null, preview: null })),
    }));
    st.request = { id: String(e.id), rpc: e.id, transport: 'codex', tool: 'requestUserInput', kind: 'question', input: {}, questions: qs, answers: {}, toolUseId: p.itemId || null, at: new Date().toISOString(), verb: 'Asks', code: '' };
    st.state = 'asking';
    const q0 = qs[0] ? qs[0].question : 'a question';
    st.now = { text: `Asks: ${one(q0, 200)}`, verb: '', code: '', tool: 'requestUserInput', asks: true, at: st.request.at };
    rt.say('Asks', qs.length > 1 ? `${one(q0, 300)} (and ${qs.length - 1} more)` : one(q0, 300), rt.C.asks);
    rt.note('       It waits for you: the question is on your Desk and your phone.');
    rt.journal({ k: 'asks', request: String(e.id), tool: 'AskUserQuestion', questions: qs.map((q) => q.question) });
    rt.write();
  }

  /** The person's answer to a permission card: { allow, scope, message }. Returns { ok } or { ok: false, error }. */
  function answerPermission(r, a, by) {
    const d = r.decisions || {};
    const why = typeof a.message === 'string' && a.message.trim() ? a.message.trim() : '';
    let result, words, rec;
    if (a.allow) {
      if (a.scope === 'session' && !d.session) return { ok: false, error: 'It cannot be allowed for the session.' };
      if (typeof a.command === 'string' && a.command.trim() && a.command.trim() !== String(r.input.command || '').trim()) return { ok: false, error: `${rt.NAME} runs a command as it asked; it cannot be edited.` };
      const session = a.scope === 'session';
      if (r.codexKind === 'permissions') result = { permissions: r.input.permissions || {}, scope: session ? 'session' : 'turn' };
      else result = { decision: session ? d.session : d.once || 'accept' };
      if (session) {
        const key = r.codexKind === 'command' ? `Bash(${r.input.command})` : r.codexKind === 'fileChange' ? 'Edit' : null;
        if (key && !st.sessionRules.includes(key)) st.sessionRules.push(key);
      }
      words = session ? `Allowed for this session${by}` : `Allowed once${by}`;
      rec = { allow: true, scope: session ? 'session' : 'once', by: a.by || null };
    } else {
      if (!d.refuse) return { ok: false, error: 'It cannot be refused here; stop the turn instead.' };
      result = r.codexKind === 'permissions' ? { permissions: {}, scope: 'turn' } : { decision: d.refuse };
      words = `Refused${by}${why ? `: ${one(why, 200)}` : ''}`;
      rec = { allow: false, scope: 'once', by: a.by || null, ...(why ? { reason: why.slice(0, 500) } : {}) };
    }
    const out = rt.closeRequest(r, result, words, rec);
    // Its answer has no words of its own: the reason goes to it as a message, into the turn when it goes on
    // (decline), else as the next turn (cancel ends the turn).
    if (!a.allow && why) {
      const msg = `The person refused that. Their reason: ${why}`;
      if (d.refuse === 'decline' && st.working) rt.sayNow(msg, 'you');
      else rt.afterTurn.push({ text: msg, by: 'you' });
    }
    return out;
  }

  /** Its question's answer: one question's (`question` its index, `answer`), or none (allow false). */
  function answerQuestion(r, a, by) {
    const why = typeof a.message === 'string' && a.message.trim() ? a.message.trim() : '';
    if (a.allow === false && r.tool === 'mcpElicitation') return rt.closeRequest(r, { action: 'decline', content: null }, `Did not answer${by}${why ? `: ${one(why, 200)}` : ''}`, { allow: false, by: a.by || null, ...(why ? { reason: why.slice(0, 500) } : {}) });
    if (a.allow === false) {
      const answers = {};
      for (const q of r.questions) answers[q.key] = { answers: [] };
      const out = rt.closeRequest(r, { answers }, `Did not answer${by}${why ? `: ${one(why, 200)}` : ''}`, { allow: false, by: a.by || null, ...(why ? { reason: why.slice(0, 500) } : {}) });
      for (const q of r.questions) secrets.delete(q.key);
      rt.sayNow(why ? `The person did not answer your question. Their words: ${why}` : 'The person did not answer your question.', 'you');
      return out;
    }
    const q = r.questions[Number(a.question)];
    const ans = typeof a.answer === 'string' ? (q && q.secret ? a.answer : a.answer.trim()) : '';
    if (!q) return { ok: false, error: 'It has no such question.' };
    if (!ans) return { ok: false, error: 'Say an answer.' };
    if (!q.secret && !q.other && q.options.length && !q.options.some((o) => o.label === ans)) return { ok: false, error: 'It takes one of its options.' };
    // A secret goes to Codex and nowhere else: never in status.json, the journal or the pane's log.
    if (q.secret) { secrets.set(q.key, ans.slice(0, 8000)); r.answers[q.key] = '(secret)'; } else r.answers[q.key] = ans;
    const left = r.questions.filter((x) => r.answers[x.key] == null);
    rt.journal({ k: 'answer', request: r.id, question: q.question, ...(q.secret ? { secret: true } : { text: ans.slice(0, 2000) }), ...(a.by ? { by: a.by } : {}) });
    const said = q.secret ? 'the secret, sent to it only' : one(ans, 200);
    if (left.length) {
      rt.say('You', `Answered${by}: ${said} (${left.length} more to answer)`, rt.C.you);
      st.now = { ...st.now, text: `Asks: ${one(left[0].question, 200)}` };
      rt.write();
      return { ok: true, more: left.length };
    }
    // An MCP server's form: its content back as its schema takes it (an option as its value, a number, a yes or no).
    if (r.tool === 'mcpElicitation') {
      const content = {};
      for (const x of r.questions) {
        const ty = (r.types || {})[x.key] || {};
        const v = r.answers[x.key];
        const val = ty.values && Object.prototype.hasOwnProperty.call(ty.values, v) ? ty.values[v] : v;
        if (ty.values && !Object.prototype.hasOwnProperty.call(ty.values, v) && ty.otherKey) content[ty.otherKey] = v;
        else content[x.key] = ty.type === 'number' || ty.type === 'integer' ? Number(val) : ty.multi ? [val] : val;
      }
      return rt.closeRequest(r, { action: 'accept', content }, `Answered${by}: ${said}`, { allow: true, answered: true, by: a.by || null }, true);
    }
    const answers = {};
    for (const x of r.questions) answers[x.key] = { answers: [x.secret ? secrets.get(x.key) || '' : r.answers[x.key]] };
    const out = rt.closeRequest(r, { answers }, `Answered${by}: ${said}`, { allow: true, answered: true, by: a.by || null }, true);
    for (const x of r.questions) secrets.delete(x.key);
    return out;
  }

  return {
    args: () => serverArgs({ model: useModel }),
    tuiArgs: (session) => tuiArgs(session, { model: useModel }),
    begin,
    onMessage,
    say: (t, steer) => sendWords(t, steer),
    respond: (r, result) => reply(r.rpc, result),
    answerPermission,
    answerQuestion,
    answerCall,
    // Its calls running now (a long command is not stuck).
    running: () => [...items.values()].filter((it) => itemCall(it)).length,
    interrupt: () => { if (thread && turn) call('turn/interrupt', { threadId: thread, turnId: turn }); },
    // Before its app-server ends (a takeover): the thread let go of, so its rollout is the TUI's alone.
    unsubscribe: () => (thread ? Promise.race([call('thread/unsubscribe', { threadId: thread }), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve()),
    // The runner's name for it (every transport lets its session go before its terminal).
    release: () => (thread ? Promise.race([call('thread/unsubscribe', { threadId: thread }), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve()),
    get ready() { return ready; },
    reset: () => { for (const w of waits.values()) w({ error: { message: 'it ended' } }); waits.clear(); ready = false; turn = null; },
  };
}
