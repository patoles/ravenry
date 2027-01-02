// OpenCode's transport for a worker (docs/WORKERS.md section 1, phase 3
// step 5): `opencode serve`, HTTP and server-sent events, one server per
// worker on a port of its own and a password of its own (never a server of
// the person's), the person's own installed `opencode` with its own config
// and its own providers. Never an API key, never a credential read or
// passed, no SDK in place of the CLI.
//
// The pure part (its words, what a call is, what a request offers) is
// shared by the runner (server/workerrun.mjs) and the tests; the transport
// (opencodeTransport) runs inside the runner, which hands it its own state
// and journal, so an OpenCode worker writes the same status.json,
// trace.jsonl and pane log as a Claude Code one.
//
// Measured on this Mac with OpenCode 1.19.6 (hub/tools/fixtures/workers/
// opencode-run*.jsonl, cleaned):
//   - `opencode serve --port P --hostname 127.0.0.1` says "opencode server
//     listening on http://127.0.0.1:P"; with OPENCODE_SERVER_PASSWORD set
//     every route asks for it (basic auth, user opencode: 401 without);
//     with --port 0 it takes 4096 when free, so the runner names a free port;
//   - POST /session answers the session (ses_..., its version); a session
//     lives in OpenCode's own store and goes on on a new server by its id;
//   - POST /session/<id>/prompt_async { parts } answers 204; the events
//     (GET /event): session.status busy, message.updated (role, model,
//     tokens, error), message.part.updated (text with time.end once said;
//     tool with state pending, running with its input, completed with its
//     output, error), session.idle at the turn's end;
//   - words sent with prompt_async while it works are read after the call
//     in flight, in the same run (its reply took them, no idle between):
//     that is Steer;
//   - permission.asked { id, permission (bash, edit, ...), patterns,
//     metadata (the command; an edit's filepath and diff), always (the
//     patterns "always" allows: `echo *`, `*` for edits) };
//     POST /permission/<id>/reply { reply once | always | reject, message }:
//     a reject with a message is its tool's error with the person's words,
//     and the turn goes on; "always" holds for that server only (a new
//     server asked again);
//   - question.asked { id, questions: [{ question, header, options [{ label,
//     description }], multiple, custom }] } from its question tool;
//     POST /question/<id>/reply { answers: [[labels]] } in the questions'
//     order, or /reject (the turn ends);
//   - POST /session/<id>/abort: session.error MessageAbortedError, then idle.

import crypto from 'node:crypto';
import net from 'node:net';
import { diffCounts } from './workercodex.mjs';
import { opencodeGaps } from './workercompat.mjs';

const one = (s, n = 200) => { const x = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
const arr = (x) => (Array.isArray(x) ? x.filter((v) => typeof v === 'string') : []);

/** The server's words: its own port, this Mac only. */
export const serveArgs = (port) => ['serve', '--port', String(port), '--hostname', '127.0.0.1'];

/** Its own terminal on the same session (Open in terminal): `opencode attach <its server> --session <id> --dir <folder>`. */
export const tuiArgs = (url, session, cwd = null) => ['attach', url, ...(session ? ['--session', session] : []), ...(cwd ? ['--dir', cwd] : [])];

/** A port nothing listens on, on this Mac (the server is told it; its own pick would take 4096, OpenCode's default). */
export function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

/** OpenCode's wildcard (its permission patterns): `*` any run of characters, `?` one, the whole string. */
export function wildcard(str, pattern) {
  const re = '^' + String(pattern).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$';
  try { return new RegExp(re, 's').test(String(str)); } catch { return false; }
}

/**
 * A tool part as the calls page and the pane's log name it, in Claude Code's
 * names (server/trace.mjs callOf reads them): { name, input }, or null for
 * its question tool (a question, not a call).
 */
export function partCall(part = {}) {
  const t = String(part.tool || '');
  const i = (part.state && part.state.input) || {};
  const file = i.filePath || i.filepath || i.path || '';
  switch (t) {
    case 'bash': return { name: 'Bash', input: { command: String(i.command || ''), ...(i.description ? { description: String(i.description) } : {}) } };
    case 'read': return { name: 'Read', input: { file_path: file } };
    case 'write': return { name: 'Write', input: { file_path: file } };
    case 'edit': case 'multiedit': case 'patch': case 'apply_patch': return { name: 'Edit', input: { file_path: file } };
    case 'glob': return { name: 'Glob', input: { pattern: String(i.pattern || ''), ...(i.path ? { path: String(i.path) } : {}) } };
    case 'grep': return { name: 'Grep', input: { pattern: String(i.pattern || ''), ...(i.path ? { path: String(i.path) } : {}) } };
    case 'list': return { name: 'Glob', input: { pattern: String(i.path || '.') } };
    case 'webfetch': return { name: 'WebFetch', input: { url: String(i.url || '') } };
    case 'websearch': return { name: 'WebSearch', input: { query: String(i.query || '') } };
    case 'task': return { name: 'Agent', input: { description: String(i.description || 'An agent'), ...(i.prompt ? { prompt: String(i.prompt).slice(0, 300) } : {}) } };
    case 'question': return null;
    default: return { name: t || 'Tool', input: {} };
  }
}

/**
 * A permission request as the card shows it: { tool, display, input,
 * session } where `session` is what "always" covers ({ tool, rule } for its
 * patterns, { tool, what } for every one of a kind), or null when it offers
 * none. OpenCode asks by permission (bash, edit, webfetch,
 * external_directory, ...).
 */
export function permissionOf(p = {}) {
  const kind = String(p.permission || '');
  const md = p.metadata && typeof p.metadata === 'object' ? p.metadata : {};
  const patterns = arr(p.patterns);
  const always = arr(p.always);
  let tool, display, input;
  if (kind === 'bash') {
    tool = 'Bash'; display = 'Bash';
    input = { command: String(md.command || patterns.join(' && ')) };
  } else if (kind === 'edit' || kind === 'write') {
    const diff = typeof md.diff === 'string' ? md.diff : '';
    const n = diffCounts(diff);
    const add = /^@@ -0,0 /m.test(diff);
    tool = add ? 'Write' : 'Edit'; display = 'Edit';
    input = { file_path: String(md.filepath || md.filePath || patterns[0] || ''), diff: diff.slice(0, 8000), plus: n.plus, minus: n.minus };
  } else if (kind === 'webfetch') {
    tool = 'WebFetch'; display = 'Web fetch';
    input = { url: String(md.url || patterns[0] || '') };
  } else if (kind === 'external_directory') {
    tool = 'Read'; display = 'Outside its folder';
    input = { file_path: String(md.filepath || md.path || patterns[0] || '') };
  } else {
    tool = kind || 'Tool'; display = kind || 'Tool';
    input = { description: patterns.join(', ') };
  }
  const whole = always.length === 1 && always[0] === '*';
  const session = !always.length ? null : whole ? { tool, rule: null, what: kind === 'edit' || kind === 'write' ? 'edits' : `${display.toLowerCase()} requests` } : { tool, rule: always.join(', ') };
  return { kind, tool, display, input, patterns, always, session };
}

/** The person's "always" kept by the runner: `opencode:<permission>:<pattern>`. */
export const keptRule = (kind, pattern) => `opencode:${kind}:${pattern}`;
/** Whether a request is covered by what the person allowed for this session before (a new server asks again). */
export function keptCovers(rules, kind, patterns) {
  const mine = (rules || []).filter((r) => typeof r === 'string' && r.startsWith(`opencode:${kind}:`)).map((r) => r.slice(`opencode:${kind}:`.length));
  return !!mine.length && (patterns || []).length > 0 && patterns.every((x) => mine.some((m) => wildcard(x, m)));
}

/** Its questions as the runner keeps them: one card each, its options, its own words where it allows them. */
export function questionsOf(p = {}) {
  return (Array.isArray(p.questions) ? p.questions : []).slice(0, 8).map((q, i) => ({
    key: String(i), question: String((q && q.question) || '').slice(0, 2000), header: q && q.header ? String(q.header).slice(0, 60) : null, multi: !!(q && q.multiple),
    // Its own words unless the question says not (`custom`, true unless false).
    other: !(q && q.custom === false),
    options: (Array.isArray(q && q.options) ? q.options : []).slice(0, 8).map((o) => ({ label: String((o && o.label) || '').slice(0, 200), description: o && o.description ? String(o.description).slice(0, 400) : null, preview: null })),
  }));
}

/**
 * The transport inside the runner. `rt` is the runner's side: { st, NAME,
 * write, journal, say, note, C, one, col, sayNow, closeRequest, callOf,
 * afterTurn, clearStopTimers, turnOver, record (an event into events.jsonl) }.
 */
export function opencodeTransport(rt, { model = null } = {}) {
  rt = { withCarry: (p) => p, ...rt };
  // The model the person chose for its conversation ("provider/model"); none, their own default.
  const pick = /^([^/]+)\/(.+)$/.exec(model || '');
  // What went wrong is said through the runner (step 6); a side without those (the replays) hears nothing of it.
  rt = { beat() {}, badLine() {}, limitHit() {}, signedOut() {}, streamChanged() {}, turnEnded() {}, ...rt };
  const { st } = rt;
  const pw = crypto.randomBytes(18).toString('hex'); // its server's password: in this process and its children only
  let port = null;
  let url = null;
  let ready = false;
  let listening = null; // resolves once the server says where it listens
  let sse = null; // the AbortController of the events stream
  const queue = []; // words said before its session is there
  const roles = new Map(); // message id -> user | assistant
  const texts = new Map(); // text part id -> { text, said }
  const calls = new Map(); // tool part id -> { name, input, started, done }
  let aborted = false;
  let providers = null; // its providers' models (names, windows), read once at its start
  let modelSeen = null;

  const auth = () => 'Basic ' + Buffer.from(`opencode:${pw}`).toString('base64');
  const q = () => `directory=${encodeURIComponent(st.cwd)}`;
  async function http(method, p, body) {
    if (!url) return { status: 0, error: 'no server' };
    try {
      const r = await fetch(`${url}${p}${p.includes('?') ? '&' : '?'}${q()}`, { method, headers: { authorization: auth(), 'content-type': 'application/json' }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
      const t = await r.text();
      let j = null;
      try { j = t ? JSON.parse(t) : null; } catch { j = t; }
      rt.record(JSON.stringify({ sent: { method, path: p, ...(body !== undefined ? { body } : {}) }, status: r.status }));
      return { status: r.status, body: j };
    } catch (e) { return { status: 0, error: e.message }; }
  }

  function prepare() {
    return freePort().then((p) => { port = p; });
  }

  // ---------------------------------------------------------------- start

  async function begin({ resume, prompt }) {
    ready = false;
    if (!url) {
      const t = await Promise.race([listening, new Promise((r) => setTimeout(() => r(false), 30000))]);
      if (!t || !url) { fail(`${rt.NAME} did not start its server.`); return; }
    }
    // What its server offers (its OpenAPI document): a route the runner calls that is gone moves the work to its
    // terminal before anything is sent.
    const doc = await http('GET', '/doc');
    const gaps = doc.status === 200 ? opencodeGaps(doc.body) : ['its OpenAPI document (GET /doc)'];
    if (gaps.length) { rt.streamChanged(`its server no longer offers ${gaps.slice(0, 2).join(', ')}${gaps.length > 2 ? ` and ${gaps.length - 2} more` : ''}`); return; }
    openEvents();
    await readProviders();
    let s = null;
    if (resume && st.session) {
      const r = await http('GET', `/session/${encodeURIComponent(st.session)}`);
      if (r.status === 200 && r.body && r.body.id) s = r.body;
      else rt.note(`       Its session ${st.session} is not in OpenCode's store: a new one starts.`);
    }
    if (!s) {
      const r = await http('POST', '/session', {});
      if (r.status !== 200 || !r.body || !r.body.id) { fail(`${rt.NAME} could not start a session: ${(r.body && (r.body.message || r.body.error)) || r.error || `HTTP ${r.status}`}`); return; }
      s = r.body;
      if (resume) prompt = rt.withCarry(prompt);
    }
    st.session = s.id;
    st.version = s.version || st.version;
    rt.note(`${rt.NAME} ${st.version || ''} on its own server, session ${st.session}.`);
    // A turn already moving (Back to cards while its terminal had one running), and anything it asked meanwhile.
    const ss = await http('GET', '/session/status');
    const mine = ss.body && typeof ss.body === 'object' ? ss.body[st.session] : null;
    if (mine && mine.type === 'busy') { st.working = true; st.turnAt = st.turnAt || new Date().toISOString(); st.state = 'working'; }
    else if (st.state === 'starting') st.state = 'idle';
    ready = true;
    rt.write();
    const perms = await http('GET', '/permission');
    for (const p of Array.isArray(perms.body) ? perms.body : []) if (p && p.sessionID === st.session && !st.request) permission(p);
    const qs = await http('GET', '/question');
    for (const x of Array.isArray(qs.body) ? qs.body : []) if (x && x.sessionID === st.session && !st.request) question(x);
    if (prompt) rt.sayNow(prompt, 'you');
    while (queue.length) sendWords(queue.shift());
  }

  function fail(why) {
    st.state = 'stopped';
    st.error = why;
    rt.say('Error', why, rt.C.bad);
    rt.write();
  }

  // Its server's own lines: where it listens (said once), its warnings (to the pane's log).
  function onText(line) {
    const m = /listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(line);
    if (m) { url = m[1]; if (listening && listening.done) listening.done(true); return true; }
    return /OPENCODE_SERVER_PASSWORD/.test(line);
  }

  function openEvents() {
    closeEvents();
    const ac = new AbortController();
    sse = ac;
    (async () => {
      let buf = '';
      try {
        const r = await fetch(`${url}/event?${q()}`, { headers: { authorization: auth(), accept: 'text/event-stream' }, signal: ac.signal });
        if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
        const dec = new TextDecoder();
        for await (const chunk of r.body) {
          buf += dec.decode(chunk, { stream: true });
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const block = buf.slice(0, i);
            buf = buf.slice(i + 2);
            const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
            if (!data) continue;
            let e = null;
            try { e = JSON.parse(data); } catch { rt.badLine(); continue; }
            if (!e || typeof e !== 'object') continue;
            // Its server's heartbeat says the server lives, not the turn; anything else says the turn moves.
            if (e.type !== 'server.heartbeat') rt.beat();
            // Its pieces of words and its heartbeat change nothing here, and are not kept.
            if (e.type === 'message.part.delta' || e.type === 'server.heartbeat') continue;
            rt.record(data);
            try { onEvent(e); } catch (err) { rt.note(`! ${err.message}`); }
            rt.write();
          }
        }
      } catch { /* closed, or its server went */ }
      // Dropped while it still drives on cards and its server lives: again in a second.
      if (sse === ac && !ac.signal.aborted && st.drive === 'cards' && url) setTimeout(() => { if (sse === ac && st.drive === 'cards') openEvents(); }, 1000);
    })();
  }
  function closeEvents() { if (sse) { try { sse.abort(); } catch { /* gone */ } } sse = null; }

  // ---------------------------------------------------------------- its words

  async function sendWords(t) {
    if (!ready) { queue.push(t); return; }
    aborted = false;
    const r = await http('POST', `/session/${encodeURIComponent(st.session)}/prompt_async`, { ...(pick ? { model: { providerID: pick[1], modelID: pick[2] } } : {}), parts: [{ type: 'text', text: String(t) }] });
    if (r.status !== 204 && r.status !== 200) {
      st.working = false; st.state = 'idle';
      st.error = `${rt.NAME} did not take it: ${(r.body && (r.body.message || (r.body.data && r.body.data.message))) || r.error || `HTTP ${r.status}`}`;
      rt.say('Error', st.error, rt.C.bad);
      rt.write();
    }
  }

  // ---------------------------------------------------------------- its events

  function onEvent(e) {
    const p = e.properties || {};
    const sid = p.sessionID || (p.info && p.info.sessionID) || (p.part && p.part.sessionID) || null;
    if (sid && st.session && sid !== st.session) return;
    if (!sid && !/^(permission|question)\./.test(e.type)) return;
    switch (e.type) {
      case 'session.status': {
        const s = p.status || {};
        if (s.type === 'busy' && !st.working) { st.working = true; st.turnAt = new Date().toISOString(); st.state = st.request ? 'asking' : 'working'; }
        if (s.type === 'retry') {
          // Its plan's limit (OpenCode's own action: account_rate_limit, "Usage limit reached. It will reset in ..."):
          // it tries again by itself at `next`; the Desk says so with that time, never a silent wait.
          const act = s.action && typeof s.action === 'object' ? s.action : null;
          if ((act && /rate_limit|limit/i.test(String(act.reason || ''))) || /usage limit|rate limit|\b429\b|quota/i.test(String(s.message || ''))) {
            rt.limitHit({ resetsAt: Number.isFinite(s.next) ? new Date(s.next).toISOString() : null, words: (act && act.message) || s.message || null, retrying: true });
          } else rt.say('Retry', one(s.message || 'its provider asked to wait'), rt.C.bad);
        }
        return;
      }
      case 'message.updated': return messageUpdated(p.info || {});
      case 'message.part.updated': return partUpdated(p.part || {});
      case 'permission.asked': return permission(p);
      case 'permission.replied': return resolved(p.requestID);
      case 'question.asked': return question(p);
      case 'question.replied': case 'question.rejected': return resolved(p.requestID);
      case 'session.error': {
        const er = p.error || {};
        if (er.name === 'MessageAbortedError') { aborted = true; return; }
        const m = (er.data && er.data.message) || er.message || er.name || 'an error';
        st.error = one(`${rt.NAME}: ${m}`, 300);
        rt.say('Error', st.error, rt.C.bad);
        // Its provider's sign-in gone (ProviderAuthError, a 401), its limit reached (a 429): calls on the Desk.
        const code = er.data && Number(er.data.statusCode);
        if (er.name === 'ProviderAuthError' || code === 401 || code === 403) rt.signedOut(er.data && er.data.providerID ? `${er.data.providerID}: ${m}` : m);
        else if (code === 429 || /usage limit/i.test(m)) rt.limitHit({ words: m });
        return;
      }
      case 'session.idle': return turnCompleted();
      default:
        // A request of a kind the runner does not know (it waits for an answer Ravenry cannot give): its terminal.
        if (/\.asked$/.test(String(e.type || ''))) rt.streamChanged(`a request it calls ${one(e.type, 80)}`);
        return; // deltas, diffs, status: in events.jsonl, nothing changes here
    }
  }

  function messageUpdated(info) {
    if (!info.id) return;
    roles.set(info.id, info.role);
    if (info.role !== 'assistant') return;
    if (info.modelID) {
      st.model = info.modelID;
      st.provider = info.providerID || st.provider || null;
      if (info.providerID && modelSeen !== `${info.providerID}/${info.modelID}`) { modelSeen = `${info.providerID}/${info.modelID}`; modelKnown(info.providerID, info.modelID); }
    }
    const tk = info.tokens || {};
    const used = (tk.input || 0) + (tk.output || 0) + (tk.reasoning || 0) + ((tk.cache && tk.cache.read) || 0) + ((tk.cache && tk.cache.write) || 0);
    if (used > 0) st.context = { used, window: (st.context && st.context.window) || null };
    const er = info.error;
    if (er && er.name !== 'MessageAbortedError') { st.error = one(`${rt.NAME}: ${(er.data && er.data.message) || er.name}`, 300); }
  }

  // Its model's window, from its providers' list (best effort; none when it does not say).
  // Its model by the name its terminal gives it ("DeepSeek V4.1 Flash Free") and its window, from its providers'
  // list read at its start (read again once for a model it did not list).
  async function readProviders() {
    const r = await http('GET', '/config/providers');
    if (r.status === 200 && r.body && Array.isArray(r.body.providers)) providers = r.body.providers;
  }
  function modelKnown(provider, model, again = true) {
    const pv = (providers || []).find((x) => x && x.id === provider);
    const m = pv && pv.models && pv.models[model];
    if (!m) { if (again) readProviders().then(() => { modelKnown(provider, model, false); rt.write(); }); return; }
    if (m.name) st.modelLabel = String(m.name).slice(0, 60);
    const w = m.limit && Number(m.limit.context);
    if (w > 0) st.context = { used: (st.context && st.context.used) || 0, window: w };
  }

  function flushText(id) {
    const t = texts.get(id);
    if (!t || t.said || !String(t.text || '').trim()) return;
    t.said = true;
    const s = String(t.text);
    st.said = { text: one(s, 600), at: new Date().toISOString() };
    st.now = { text: one(s.split(/(?<=[.!?])\s/)[0], 200), verb: '', code: '', at: st.said.at };
    rt.say('Said', one(s, 600), rt.C.said);
    rt.journal({ k: 'said', text: s.slice(0, 16000) });
  }

  function partUpdated(part) {
    if (!part.id) return;
    if (part.type === 'text') {
      if (roles.get(part.messageID) !== 'assistant') return; // its own words back (the person's, a steer)
      const t = texts.get(part.id) || { text: '', said: false };
      t.text = String(part.text || '');
      texts.set(part.id, t);
      if (part.time && part.time.end) flushText(part.id);
      return;
    }
    if (part.type !== 'tool') return;
    const c = partCall(part);
    if (!c) return;
    const s = part.state || {};
    let k = calls.get(part.id);
    const start = () => {
      for (const id of texts.keys()) flushText(id);
      k = { ...c, started: true };
      calls.set(part.id, k);
      if (!st.working) { st.working = true; st.turnAt = new Date().toISOString(); st.state = 'working'; }
      const w = rt.callOf(c.name, c.input);
      rt.journal({ k: 'call', id: part.callID || part.id, name: c.name, input: c.input });
      st.now = { text: [w.verb, w.code].filter(Boolean).join(' '), verb: w.verb, code: w.code, tool: c.name, at: new Date().toISOString() };
      rt.say(w.kind, w.code || c.name, w.kind === 'Run' ? rt.C.run : rt.C.read);
    };
    if (s.status === 'running' && !k && Object.keys(s.input || {}).length) start();
    if ((s.status === 'completed' || s.status === 'error') && !(k && k.done)) {
      if (!k) start();
      k.done = true;
      const err = s.status === 'error';
      const text = err ? String(s.error || 'it failed') : String(s.output || '');
      const shown = /^\(no output\)$/.test(text.trim()) ? '' : text;
      rt.journal({ k: 'result', id: part.callID || part.id, err, text: shown.slice(0, 16000) });
      const first = one(shown.split('\n').find((l) => l.trim()) || '', 200);
      if (err && aborted) rt.say('', rt.col(rt.C.dim, 'stopped'));
      else if (err) rt.say('', rt.col(rt.C.bad, first || 'it failed'));
      else if (c.name === 'Bash' && first) rt.say('', rt.col(rt.C.dim, first));
      if (st.now && st.now.tool) st.now = { ...st.now, done: true };
    }
  }

  function turnCompleted() {
    for (const id of texts.keys()) flushText(id);
    texts.clear();
    calls.clear();
    if (!st.working && !st.request) return;
    const stopped = aborted;
    aborted = false;
    st.working = false;
    st.turnEndAt = new Date().toISOString();
    st.request = null;
    st.state = 'idle';
    rt.clearStopTimers();
    const ms = st.turnAt ? Date.parse(st.turnEndAt) - Date.parse(st.turnAt) : null;
    if (stopped) { rt.say('Stop', 'Stopped.', rt.C.dim); rt.journal({ k: 'stop' }); }
    const error = !stopped && st.error ? st.error : null;
    rt.journal({ k: 'end', ok: !stopped && !error, ...(ms != null && ms >= 0 ? { ms } : {}), ...(error ? { error: one(error, 300) } : {}), ...(stopped ? { stopped: true } : {}) });
    if (!error) st.error = null;
    rt.turnEnded(!stopped && !error);
    if (st.said) st.now = { text: st.said.text.split(/(?<=[.!?])\s/)[0], verb: '', code: '', at: st.turnEndAt, rest: true };
    rt.note(`       Turn over${ms != null && ms >= 0 ? ` (${Math.round(ms / 1000)} s)` : ''}. Waiting for you.`);
    rt.write();
    rt.turnOver();
  }

  // ---------------------------------------------------------------- its requests

  function resolved(id) {
    // Answered elsewhere (its terminal), or withdrawn: its card closes.
    if (st.request && st.request.id === id) { st.request = null; st.state = st.working ? 'working' : 'idle'; rt.write(); }
  }

  function permission(p) {
    if (!p.id || (st.request && st.request.id === p.id)) return;
    const o = permissionOf(p);
    const code0 = o.tool === 'Bash' ? o.input.command : o.input.file_path || o.input.url || o.input.description || '';
    // Allowed for this session before, on a server this work ran before (a revive): not asked again.
    if (o.always.length && keptCovers(st.sessionRules, o.kind, o.patterns)) {
      http('POST', `/permission/${encodeURIComponent(p.id)}/reply`, { reply: 'always' });
      rt.journal({ k: 'asks', request: p.id, tool: o.display, code: one(code0, 400), ...(p.tool && p.tool.callID ? { call: p.tool.callID } : {}) });
      rt.journal({ k: 'answer', request: p.id, allow: true, scope: 'session', auto: true });
      rt.say('Asks', `${o.display} ${one(code0, 200)}`.trim(), rt.C.asks);
      rt.say('', rt.col(rt.C.dim, 'Allowed: you allowed it for this session.'));
      return;
    }
    const k = rt.callOf(o.tool, o.input);
    st.request = {
      id: p.id, transport: 'opencode', permission: o.kind, tool: o.tool, display: o.display, input: o.input,
      description: null, decisions: { once: 'once', session: o.always.length ? 'always' : null, refuse: 'reject' }, offer: o.session,
      patterns: o.patterns, always: o.always, toolUseId: (p.tool && p.tool.callID) || null, reason: null,
      at: new Date().toISOString(), verb: k.verb, code: k.code,
    };
    st.state = 'asking';
    st.now = { text: `Asks: ${o.tool} ${k.code}`.trim(), verb: k.verb, code: k.code, tool: o.tool, asks: true, at: st.request.at };
    rt.say('Asks', `${o.display} ${one(k.code || code0, 200)}`.trim(), rt.C.asks);
    rt.note('       It waits for you: the card is on your Desk and your phone.');
    rt.journal({ k: 'asks', request: p.id, tool: o.display, code: one(k.code || code0, 400), ...(p.tool && p.tool.callID ? { call: p.tool.callID } : {}) });
    rt.write();
  }

  function question(p) {
    if (!p.id || (st.request && st.request.id === p.id)) return;
    const qs = questionsOf(p);
    st.request = { id: p.id, transport: 'opencode', tool: 'question', kind: 'question', input: {}, questions: qs, answers: {}, toolUseId: (p.tool && p.tool.callID) || null, at: new Date().toISOString(), verb: 'Asks', code: '' };
    st.state = 'asking';
    const q0 = qs[0] ? qs[0].question : 'a question';
    st.now = { text: `Asks: ${one(q0, 200)}`, verb: '', code: '', tool: 'question', asks: true, at: st.request.at };
    rt.say('Asks', qs.length > 1 ? `${one(q0, 300)} (and ${qs.length - 1} more)` : one(q0, 300), rt.C.asks);
    rt.note('       It waits for you: the question is on your Desk and your phone.');
    rt.journal({ k: 'asks', request: p.id, tool: 'AskUserQuestion', questions: qs.map((x) => x.question) });
    rt.write();
  }

  /** The person's answer to a permission card: once, always (for this session), or reject with their reason. */
  function answerPermission(r, a, by) {
    const why = typeof a.message === 'string' && a.message.trim() ? a.message.trim() : '';
    if (typeof a.command === 'string' && a.command.trim() && a.command.trim() !== String(r.input.command || '').trim()) return { ok: false, error: `${rt.NAME} runs a command as it asked; it cannot be edited.` };
    let body, words, rec;
    if (a.allow) {
      const session = a.scope === 'session';
      if (session && !r.decisions.session) return { ok: false, error: 'It cannot be allowed for the session.' };
      body = { reply: session ? 'always' : 'once' };
      if (session) for (const x of r.always || []) { const k = keptRule(r.permission, x); if (!st.sessionRules.includes(k)) st.sessionRules.push(k); }
      words = session ? `Allowed for this session${by}` : `Allowed once${by}`;
      rec = { allow: true, scope: session ? 'session' : 'once', by: a.by || null };
    } else {
      // Its reject takes the person's words: its tool fails with them and the turn goes on.
      body = { reply: 'reject', ...(why ? { message: why } : {}) };
      words = `Refused${by}${why ? `: ${one(why, 200)}` : ''}`;
      rec = { allow: false, scope: 'once', by: a.by || null, ...(why ? { reason: why.slice(0, 500) } : {}) };
    }
    return rt.closeRequest(r, body, words, rec);
  }

  /** Its question's answer: one question's (`question` its index, `answer`), or none (allow false: its reject). */
  function answerQuestion(r, a, by) {
    const why = typeof a.message === 'string' && a.message.trim() ? a.message.trim() : '';
    if (a.allow === false) {
      const out = rt.closeRequest(r, { reject: true }, `Did not answer${by}${why ? `: ${one(why, 200)}` : ''}`, { allow: false, by: a.by || null, ...(why ? { reason: why.slice(0, 500) } : {}) });
      // Its reject ends the turn (measured): the person's words go as the next one.
      if (why) rt.afterTurn.push({ text: `The person did not answer your question. Their words: ${why}`, by: 'you' });
      return out;
    }
    const q = r.questions[Number(a.question)];
    const ans = typeof a.answer === 'string' ? a.answer.trim() : '';
    if (!q) return { ok: false, error: 'It has no such question.' };
    if (!ans) return { ok: false, error: 'Say an answer.' };
    if (!q.other && q.options.length && !q.options.some((o) => o.label === ans)) return { ok: false, error: 'It takes one of its options.' };
    // Whole: the hub took at most checkpoints.ANSWER_MAX of the person's words (2026-12-06; it cut them at 4,000 before).
    r.answers[q.key] = ans;
    const left = r.questions.filter((x) => r.answers[x.key] == null);
    rt.journal({ k: 'answer', request: r.id, question: q.question, text: ans.slice(0, 2000), ...(a.by ? { by: a.by } : {}) });
    if (left.length) {
      rt.say('You', `Answered${by}: ${one(ans, 200)} (${left.length} more to answer)`, rt.C.you);
      st.now = { ...st.now, text: `Asks: ${one(left[0].question, 200)}` };
      rt.write();
      return { ok: true, more: left.length };
    }
    const answers = r.questions.map((x) => [r.answers[x.key]]);
    return rt.closeRequest(r, { answers }, `Answered${by}: ${one(ans, 200)}`, { allow: true, answered: true, by: a.by || null }, true);
  }

  // The answer on its own route: a permission's reply, a question's reply or reject.
  function respond(r, body) {
    if (r.kind === 'question') {
      if (body && body.reject) return http('POST', `/question/${encodeURIComponent(r.id)}/reject`, {});
      return http('POST', `/question/${encodeURIComponent(r.id)}/reply`, { answers: body.answers });
    }
    return http('POST', `/permission/${encodeURIComponent(r.id)}/reply`, body);
  }

  return {
    // Its server keeps running across Open in terminal: its terminal attaches to it, so what was allowed for
    // the session there holds in its terminal too.
    keepsServer: true,
    prepare,
    get port() { return port; },
    args: () => serveArgs(port),
    env: (base) => ({ ...base, OPENCODE_SERVER_PASSWORD: pw }),
    tuiArgs: (session) => tuiArgs(url, session, st.cwd),
    tuiEnv: (base) => ({ ...base, OPENCODE_SERVER_PASSWORD: pw }),
    onText,
    onMessage: () => {},
    // One of its events, as its stream gives it (the tests replay the recorded runs through it).
    event: (e) => onEvent(e),
    begin,
    say: (t) => sendWords(t),
    respond,
    answerPermission,
    answerQuestion,
    // The words it is saying now, not whole yet (what a quiet turn last said).
    partial: () => { const t = [...texts.values()].filter((x) => !x.said && String(x.text || '').trim()).pop(); return t ? String(t.text) : null; },
    // Its calls running now (a long command is not stuck).
    running: () => [...calls.values()].filter((c) => c.started && !c.done).length,
    interrupt: () => { if (st.session && url) { aborted = true; http('POST', `/session/${encodeURIComponent(st.session)}/abort`, {}); } },
    // Before its terminal: the events let go of (its terminal drives), its server kept.
    release: async () => { closeEvents(); ready = false; },
    get ready() { return ready; },
    // A new server process: where it listens is known once it says so.
    reset: () => {
      closeEvents();
      ready = false;
      url = null;
      let done;
      listening = new Promise((r) => { done = r; });
      listening.done = done;
      roles.clear(); texts.clear(); calls.clear();
    },
    // The server ended (by itself, or the runner's end): nothing listens any more.
    gone: () => { closeEvents(); ready = false; url = null; },
  };
}
