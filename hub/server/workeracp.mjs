// ACP's transport for a worker (docs/WORKERS.md section 1, phase 3 step 5):
// the Agent Client Protocol over stdio, JSON-RPC 2.0 one line each way, one
// process per worker, the person's own installed CLI on their own login.
// Antigravity CLI is the first to run on it (`agy acp`); an assistant added
// later that speaks ACP takes the same transport with its own words
// (ACP_CLIS). Never an API key, never a credential read or passed, no SDK in
// place of the CLI.
//
// The pure part (its words, what a call is, what a request offers, its
// questions) is shared by the runner (server/workerrun.mjs) and the tests;
// the transport (acpTransport) runs inside the runner, which hands it its
// own state and journal, so an ACP worker writes the same status.json,
// trace.jsonl and pane log as a Claude Code one.
//
// Measured on this Mac with Antigravity CLI 1.5.20 (hub/tools/fixtures/
// workers/antigravity-run*.jsonl, cleaned; its own files in a scratch
// --gemini-dir so the person's hooks never ran, its login the person's):
//   - initialize { protocolVersion 1 } answers agentCapabilities (loadSession,
//     sessionCapabilities close, load, resume) and agentInfo (its version);
//   - session/new { cwd, mcpServers } answers the session (its id is the
//     conversation `agy --conversation <id>` opens) with its model
//     (models.currentModelId) and modes; session/load replays the
//     conversation as session/update before its answer;
//   - session/prompt { sessionId, prompt } runs a turn; its answer ends it
//     with stopReason (end_turn, cancelled) and usage. Meanwhile
//     session/update: agent_message_chunk (its words in pieces),
//     agent_thought_chunk, tool_call and tool_call_update (run_command with
//     rawInput.CommandLine, write_file and edit_file with their Path and a
//     diff; status in_progress, pending while it asks, completed, failed),
//     usage_update (used and size);
//   - a second session/prompt while one runs is taken in: the first is
//     answered end_turn at once, the call in flight goes on, and the second
//     turn's reply took both (Steer);
//   - session/request_permission { toolCall, options }: for a command, a file
//     written and a file edited alike, Allow (allow_once) and Deny
//     (reject_once), never an "always"; answered { outcome: selected,
//     optionId }. Deny fails the call and ends the turn;
//   - its ask_question tool is elicitation/create { mode form, message,
//     requestedSchema: { properties: { q1: { title, oneOf [{ const, title }] },
//     q1_other: { title Other } } } } when the client declares elicitation;
//     answered { action accept, content } (or decline, cancel);
//   - session/cancel (a notification) ends the turn: a permission open is
//     answered cancelled, the prompt answered stopReason cancelled;
//   - session/close { sessionId } answers {}.

import { ACP_PROTOCOL } from './workercompat.mjs';

const one = (s, n = 200) => { const x = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };

/** Its quota spent, in its own words (Antigravity CLI's own pattern for it: RESOURCE_EXHAUSTED, quota, 429, ...). */
export const QUOTA_RE = /RESOURCE_EXHAUSTED|quota|\b429\b|exhausted your capacity|rate.?limit|usage limit/i;
/** Signed out, in its own words (ACP's auth_required, "Authentication required", "not signed in", "not logged in"). */
export const AUTH_RE = /auth_required|authentication required|not signed in|not logged in|sign ?in again|log ?in again|unauthenticated|credentials/i;

/**
 * When its quota comes back, from its own words: "reset after 1h2m3s", "retry in 23.4s", "resets in 2 hours",
 * as an ISO time from `now`; null when it does not say.
 */
export function resetFrom(text, now = Date.now()) {
  const s = String(text || '');
  const m = /(?:reset|retry|try again)\w*\s+(?:after|in)\s+((?:\d+(?:\.\d+)?\s*(?:h|hours?|m|min|minutes?|s|sec|seconds?)\s*)+)/i.exec(s);
  if (!m) return null;
  let ms = 0;
  for (const x of m[1].matchAll(/(\d+(?:\.\d+)?)\s*(h|hours?|m|min|minutes?|s|sec|seconds?)/gi)) {
    const n = Number(x[1]);
    const u = x[2].toLowerCase();
    ms += n * (u.startsWith('h') ? 3600000 : u.startsWith('m') ? 60000 : 1000);
  }
  return ms > 0 ? new Date(now + Math.round(ms)).toISOString() : null;
}

/** Each CLI on ACP: its words for the protocol and for its own terminal on a session. */
export const ACP_CLIS = {
  antigravity: { args: () => ['acp'], tui: (session) => (session ? ['--conversation', session] : []), steer: true },
};

/** A command's own words from its result ("Command exited with code 0.\n\nCommand output:\nslept"): { code, output }. */
export function commandResult(raw) {
  const s = String(raw == null ? '' : raw);
  const m = /Command exited with code (-?\d+)\./.exec(s);
  const o = /\n\nCommand output:\n([\s\S]*)$/.exec(s);
  return { code: m ? Number(m[1]) : null, output: o ? o[1].replace(/\r\n/g, '\n').replace(/\s+$/, '') : /No output from the command\./.test(s) ? '' : m ? '' : s };
}

const pathOf = (u) => {
  const ri = (u && (u.rawInput || u.args)) || {};
  return String(ri.Path || ri.AbsolutePath || ri.TargetFile || ri.FilePath || ri.File || (Array.isArray(u && u.locations) && u.locations[0] && u.locations[0].path) || '');
};

/**
 * A tool call as the calls page and the pane's log name it, in Claude Code's
 * names (server/trace.mjs callOf reads them): { name, input }, or null for
 * its question tool (a question, not a call).
 */
export function toolCall(u = {}) {
  const n = String(u.name || '');
  const ri = (u.rawInput || u.args) || {};
  if (n === 'ask_question') return null;
  if (n === 'run_command' || (!n && u.kind === 'execute')) return { name: 'Bash', input: { command: String(ri.CommandLine || ri.command || u.title || '') } };
  if (/^(write_file|create_file|write_to_file)$/.test(n)) return { name: 'Write', input: { file_path: pathOf(u) } };
  if (/^(edit_file|replace_file_content|multi_replace_file_content|apply_patch)$/.test(n) || (!n && u.kind === 'edit')) return { name: 'Edit', input: { file_path: pathOf(u) } };
  if (/^(view_file|read_file|view_file_outline|view_code_item)$/.test(n) || (!n && u.kind === 'read')) return { name: 'Read', input: { file_path: pathOf(u) } };
  if (/^(grep_search|codebase_search)$/.test(n) || (!n && u.kind === 'search')) return { name: 'Grep', input: { pattern: String(ri.Query || ri.query || ri.Pattern || u.title || '') } };
  if (/^(list_dir|find_by_name)$/.test(n)) return { name: 'Glob', input: { pattern: String(ri.Pattern || ri.DirectoryPath || ri.SearchDirectory || u.title || '.') } };
  if (/^(read_url_content|view_content_chunk)$/.test(n) || (!n && u.kind === 'fetch')) return { name: 'WebFetch', input: { url: String(ri.Url || ri.url || u.title || '') } };
  if (n === 'search_web') return { name: 'WebSearch', input: { query: String(ri.query || ri.Query || u.title || '') } };
  if (u.kind === 'edit') return { name: 'Edit', input: { file_path: pathOf(u) } };
  return { name: n || 'Tool', input: { description: String(u.title || '') } };
}

/** What a finished call says: { err, text }. */
export function toolResult(u = {}) {
  const failed = u.status === 'failed';
  const raw = u.rawOutput && typeof u.rawOutput === 'object' ? u.rawOutput.output : u.rawOutput;
  const fromContent = (Array.isArray(u.content) ? u.content : []).map((c) => (c && c.content && c.content.text) || '').join('\n');
  const text = raw != null ? String(raw) : fromContent;
  if (u.name === 'run_command' || u.kind === 'execute') {
    const r = commandResult(text);
    return { err: failed || (r.code != null && r.code !== 0), text: failed && !r.output && r.code == null ? text : r.output };
  }
  const diffs = (Array.isArray(u.content) ? u.content : []).filter((c) => c && c.type === 'diff');
  if (diffs.length && !failed) return { err: false, text: diffs.map((d) => d.newText || '').join('\n').slice(0, 16000) };
  return { err: failed, text };
}

/** A diff's lines added and taken from ACP's diff content ({ oldText, newText }). */
export function diffLines(content) {
  let plus = 0, minus = 0;
  for (const c of Array.isArray(content) ? content : []) {
    if (!c || c.type !== 'diff') continue;
    const nl = String(c.newText || '').split('\n').filter((l, i, a) => !(i === a.length - 1 && l === '')).length;
    const ol = c.oldText == null ? 0 : String(c.oldText).split('\n').filter((l, i, a) => !(i === a.length - 1 && l === '')).length;
    plus += nl; minus += ol;
  }
  return { plus, minus };
}

/** The options a permission request offers, by what they do: { once, session, refuse } (each an optionId, or null). */
export function optionsOf(options) {
  const os = Array.isArray(options) ? options : [];
  const by = (k) => { const o = os.find((x) => x && x.kind === k); return o ? String(o.optionId) : null; };
  return { once: by('allow_once'), session: by('allow_always'), refuse: by('reject_once') || by('reject_always') };
}

/**
 * Its model as people say it, from its session: its model option's name ("Gemini 4 Hydrogen", its effort apart, as
 * its terminal's footer shows it), else the name of its current model ("Gemini 4 Hydrogen (High)"), else null.
 */
export function modelLabelOf(res = {}) {
  const opt = (Array.isArray(res.configOptions) ? res.configOptions : []).find((o) => o && (o.id === 'model' || o.category === 'model'));
  const cur = opt && Array.isArray(opt.options) ? opt.options.find((x) => x && x.value === opt.currentValue) : null;
  if (cur && cur.name) return String(cur.name).slice(0, 60);
  const m = res.models && Array.isArray(res.models.availableModels) ? res.models.availableModels.find((x) => x && x.modelId === res.models.currentModelId) : null;
  return m && m.name ? String(m.name).slice(0, 60) : null;
}

/** Its tool as the card names it: its own name in words ("Run command", "Write file"). */
export const toolWords = (name) => (name ? String(name).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : 'Tool');

/**
 * An elicitation's form as the runner keeps its questions: one per property
 * (its `<key>_other` the person's own words), its options from oneOf or
 * enum, several when it is an array.
 */
export function formQuestions(params = {}) {
  const props = params.requestedSchema && params.requestedSchema.properties && typeof params.requestedSchema.properties === 'object' ? params.requestedSchema.properties : {};
  const keys = Object.keys(props);
  const out = [];
  for (const key of keys) {
    if (/_other$/.test(key) && keys.includes(key.replace(/_other$/, ''))) continue;
    const v = props[key] || {};
    const items = v.type === 'array' ? v.items || {} : null;
    const src = items || v;
    const opts = Array.isArray(src.oneOf) ? src.oneOf : Array.isArray(src.anyOf) ? src.anyOf : Array.isArray(src.enum) ? src.enum.map((x, i) => ({ const: x, title: Array.isArray(src.enumNames) ? src.enumNames[i] : String(x) })) : v.type === 'boolean' ? [{ const: true, title: 'Yes' }, { const: false, title: 'No' }] : [];
    out.push({
      key, question: String(v.title || v.description || params.message || 'A question').slice(0, 2000), header: null, multi: !!items,
      other: keys.includes(`${key}_other`) || !opts.length, otherKey: keys.includes(`${key}_other`) ? `${key}_other` : null,
      options: opts.slice(0, 8).map((o) => ({ label: String(o.title != null ? o.title : o.const).slice(0, 200), value: o.const, description: o.description ? String(o.description).slice(0, 400) : null, preview: null })),
      type: v.type || 'string',
    });
  }
  return out.slice(0, 8);
}

/**
 * The transport inside the runner. `rt` is the runner's side: { st, NAME,
 * write, journal, say, note, C, one, col, sayNow, closeRequest, callOf,
 * send (a raw line to it), afterTurn, clearStopTimers, turnOver }.
 */
export function acpTransport(rt, { cli = 'antigravity', model = null } = {}) {
  rt = { withCarry: (p) => p, ...rt };
  // What went wrong is said through the runner (step 6); a side without those (the replays) hears nothing of it.
  rt = { beat() {}, badLine() {}, limitHit() {}, signedOut() {}, streamChanged() {}, turnEnded() {}, ...rt };
  const { st } = rt;
  const me = ACP_CLIS[cli] || ACP_CLIS.antigravity;
  let nextId = 1;
  const waits = new Map(); // id -> resolve
  let ready = false;
  let loading = false; // a session/load replays its conversation: never written down again
  let caps = {};
  const queue = []; // words said before its session is there
  let prompts = 0; // prompts not answered yet
  let gen = 0; // its process: a prompt answered by one that ended is not a turn's end
  let stopped = false;
  let text = ''; // its words in pieces, said once whole
  const calls = new Map(); // toolCallId -> { name, input, done }
  const kept = new Map(); // a question's value per option label (its form's consts)

  function call(method, params) {
    const id = nextId++;
    const p = new Promise((resolve) => waits.set(id, resolve));
    rt.send({ jsonrpc: '2.0', id, method, ...(params !== undefined ? { params } : {}) });
    return p;
  }
  const reply = (id, result) => rt.send({ jsonrpc: '2.0', id, result });
  const replyError = (id, message) => rt.send({ jsonrpc: '2.0', id, error: { code: -32601, message } });

  async function begin({ resume, prompt }) {
    ready = false;
    const init = await call('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, elicitation: { form: {} } }, clientInfo: { name: 'ravenry', title: 'Ravenry', version: '1' } });
    if (init.error) { fail(`${rt.NAME} did not start: ${init.error.message || 'its initialize was refused'}`); return; }
    const r0 = init.result || {};
    caps = r0.agentCapabilities || {};
    st.version = (r0.agentInfo && r0.agentInfo.version) || st.version;
    // The protocol it answered with: another version than the runner's moves the work to its terminal.
    if (r0.protocolVersion !== ACP_PROTOCOL) { rt.streamChanged(`it speaks ACP version ${one(JSON.stringify(r0.protocolVersion ?? 'none'), 20)}, Ravenry speaks ${ACP_PROTOCOL}`); return; }
    let r = null;
    const canLoad = !!(caps.loadSession || (caps.sessionCapabilities && caps.sessionCapabilities.load));
    if (resume && st.session && canLoad) {
      loading = true;
      r = await call('session/load', { sessionId: st.session, cwd: st.cwd, mcpServers: [] });
      loading = false;
      if (r.error) { rt.note(`       Its conversation ${st.session} did not load (${one(r.error.message, 120)}): a new one starts.`); r = null; }
    }
    if (!r) {
      r = await call('session/new', { cwd: st.cwd, mcpServers: [] });
      if (r.error || !r.result || !r.result.sessionId) { trouble(r.error); fail(signInWords(r.error) || `${rt.NAME} could not start a session: ${(r.error && r.error.message) || 'no session'}`); return; }
      st.session = r.result.sessionId;
      if (resume) prompt = rt.withCarry(prompt);
    }
    const res = r.result || {};
    st.model = (res.models && res.models.currentModelId) || st.model;
    st.modelLabel = modelLabelOf(res) || st.modelLabel || null;
    // The model the person chose for its conversation, where this one is not on it.
    if (model && model !== st.model) {
      const m = await call('session/set_model', { sessionId: st.session, modelId: model });
      if (m.error) rt.note(`       It stays on ${st.modelLabel || st.model || 'its model'}: ${one(m.error.message, 120)}`);
      else { st.model = model; st.modelLabel = modelLabelOf({ models: { ...(res.models || {}), currentModelId: model } }) || model; }
    }
    rt.note(`${rt.NAME} ${st.version || ''} on ${st.model || 'its model'}, conversation ${st.session}.`);
    ready = true;
    if (st.state === 'starting') st.state = st.working ? 'working' : 'idle';
    rt.write();
    if (prompt) rt.sayNow(prompt, 'you');
    while (queue.length) sendWords(queue.shift());
  }

  // Signed out: it says so, and its own terminal is where the person signs in (Ravenry never sees the login).
  function signInWords(err) {
    if (!err) return null;
    return err.code === -32000 || AUTH_RE.test(String(err.message || '')) ? `${rt.NAME} is not signed in. Sign it in, in its own terminal.` : null;
  }
  // An error it answered with, as a call: its sign-in gone (ACP's auth_required, -32000), its quota spent.
  function trouble(err) {
    if (!err) return;
    const m = String(err.message || '');
    if (err.code === -32000 || AUTH_RE.test(m)) rt.signedOut(m || `${rt.NAME} is not signed in.`);
    else if (QUOTA_RE.test(m)) rt.limitHit({ resetsAt: resetFrom(m), words: m });
  }

  function fail(why) {
    st.state = 'stopped';
    st.error = why;
    rt.say('Error', why, rt.C.bad);
    rt.write();
  }

  // The person's words: a prompt. While a turn runs it is taken into it (measured: Steer).
  async function sendWords(t) {
    if (!ready) { queue.push(t); return; }
    stopped = false;
    prompts++;
    const g = gen;
    const r = await call('session/prompt', { sessionId: st.session, prompt: [{ type: 'text', text: String(t) }] });
    if (g !== gen) return;
    prompts = Math.max(0, prompts - 1);
    if (r.error) {
      st.error = signInWords(r.error) || one(`${rt.NAME} did not take it: ${r.error.message || 'refused'}`, 300);
      rt.say('Error', st.error, rt.C.bad);
      trouble(r.error);
    }
    if (prompts === 0) turnCompleted((r.result && r.result.stopReason) || (r.error ? 'error' : 'end_turn'));
  }

  // ---------------------------------------------------------------- its lines

  function onMessage(e) {
    if (e.id != null && !e.method) { const w = waits.get(e.id); if (w) { waits.delete(e.id); w(e); } return; }
    if (e.id != null && e.method) { onRequest(e); return; }
    if (e.method === 'session/update') {
      const p = e.params || {};
      if (p.sessionId && st.session && p.sessionId !== st.session) return;
      if (loading) return;
      update(p.update || {});
    }
  }

  function flushText() {
    const s = text;
    text = '';
    if (!s.trim()) return;
    st.said = { text: one(s, 600), at: new Date().toISOString() };
    st.now = { text: one(s.split(/(?<=[.!?])\s/)[0], 200), verb: '', code: '', at: st.said.at };
    rt.say('Said', one(s, 600), rt.C.said);
    rt.journal({ k: 'said', text: s.slice(0, 16000) });
  }

  function update(u) {
    switch (u.sessionUpdate) {
      case 'agent_message_chunk': {
        if (u.content && typeof u.content.text === 'string') text += u.content.text;
        if (!st.working) { st.working = true; st.turnAt = new Date().toISOString(); st.state = st.request ? 'asking' : 'working'; }
        return;
      }
      case 'tool_call': return toolStarted(u);
      case 'tool_call_update': return toolUpdated(u);
      case 'usage_update': if (Number.isFinite(u.used)) st.context = { used: u.used, window: Number.isFinite(u.size) ? u.size : (st.context && st.context.window) || null }; return;
      case 'current_mode_update': return;
      default: return; // its thoughts, its commands, its plan, its title: in events.jsonl, nothing changes here
    }
  }

  function toolStarted(u) {
    if (!u.toolCallId || calls.has(u.toolCallId)) return toolUpdated(u);
    const c = toolCall(u);
    if (!c) { calls.set(u.toolCallId, { question: true }); return; }
    flushText();
    calls.set(u.toolCallId, { ...c, done: false });
    if (!st.working) { st.working = true; st.turnAt = new Date().toISOString(); st.state = 'working'; }
    const k = rt.callOf(c.name, c.input);
    rt.journal({ k: 'call', id: u.toolCallId, name: c.name, input: c.input });
    st.now = { text: [k.verb, k.code].filter(Boolean).join(' '), verb: k.verb, code: k.code, tool: c.name, at: new Date().toISOString() };
    rt.say(k.kind, k.code || c.name, k.kind === 'Run' ? rt.C.run : rt.C.read);
    if (u.status === 'completed' || u.status === 'failed') toolUpdated(u);
  }

  function toolUpdated(u) {
    const c = calls.get(u.toolCallId);
    if (!c || c.question || c.done) return;
    if (u.status !== 'completed' && u.status !== 'failed') return;
    c.done = true;
    const res = toolResult({ name: c.name === 'Bash' ? 'run_command' : u.name, ...u });
    rt.journal({ k: 'result', id: u.toolCallId, err: !!res.err, text: String(res.text || '').slice(0, 16000) });
    const first = one(String(res.text || '').split('\n').find((l) => l.trim()) || '', 200);
    if (res.err && stopped) rt.say('', rt.col(rt.C.dim, 'stopped'));
    else if (res.err) rt.say('', rt.col(rt.C.bad, first || 'it failed'));
    else if (c.name === 'Bash' && first) rt.say('', rt.col(rt.C.dim, first));
    if (st.now && st.now.tool) st.now = { ...st.now, done: true };
  }

  function turnCompleted(reason) {
    flushText();
    for (const c of calls.values()) c.done = true;
    calls.clear();
    const wasStopped = reason === 'cancelled' || stopped;
    stopped = false;
    st.working = false;
    st.turnEndAt = new Date().toISOString();
    st.request = null;
    st.state = 'idle';
    rt.clearStopTimers();
    const ms = st.turnAt ? Date.parse(st.turnEndAt) - Date.parse(st.turnAt) : null;
    const error = reason === 'error' ? st.error : reason === 'refusal' ? `${rt.NAME} refused to go on.` : reason === 'max_tokens' ? `${rt.NAME} ran out of room for its reply.` : reason === 'max_turn_requests' ? `${rt.NAME} reached its limit of steps for one turn.` : null;
    if (wasStopped) { rt.say('Stop', 'Stopped.', rt.C.dim); rt.journal({ k: 'stop' }); }
    rt.journal({ k: 'end', ok: !wasStopped && !error, ...(ms != null && ms >= 0 ? { ms } : {}), ...(error ? { error: one(error, 300) } : {}), ...(wasStopped ? { stopped: true } : {}) });
    if (error) { st.error = one(error, 300); if (reason !== 'error') rt.say('Error', st.error, rt.C.bad); } else st.error = null;
    rt.turnEnded(!wasStopped && !error);
    if (st.said) st.now = { text: st.said.text.split(/(?<=[.!?])\s/)[0], verb: '', code: '', at: st.turnEndAt, rest: true };
    rt.note(`       Turn over${ms != null && ms >= 0 ? ` (${Math.round(ms / 1000)} s)` : ''}. Waiting for you.`);
    rt.write();
    rt.turnOver();
  }

  // ---------------------------------------------------------------- its requests

  function onRequest(e) {
    if (e.method === 'session/request_permission') return permission(e);
    if (e.method === 'elicitation/create') return elicitation(e);
    // Its files and its terminals are its own (the client declared neither); anything else is answered with an
    // error, so it never waits on it, and one the runner does not know at all moves the work to its terminal.
    replyError(e.id, `Ravenry does not handle ${e.method}.`);
    if (!/^(fs|terminal)\//.test(String(e.method || ''))) rt.streamChanged(`a request it calls ${one(e.method, 80)}`);
  }

  function permission(e) {
    const p = e.params || {};
    const tc = p.toolCall || {};
    const d = optionsOf(p.options);
    const c = toolCall(tc) || { name: 'Tool', input: {} };
    const input = { ...c.input };
    if (c.name === 'Write' || c.name === 'Edit') { const n = diffLines(tc.content); input.plus = n.plus; input.minus = n.minus; }
    const display = toolWords(tc.name || tc.kind);
    const code0 = c.name === 'Bash' ? input.command : input.file_path || input.url || input.description || '';
    const key = d.session ? `acp:${tc.name || c.name}:${c.name === 'Bash' ? input.command : '*'}` : null;
    // Allowed for this session before (its "always", where it offers one): not asked again in a new process.
    if (key && st.sessionRules.includes(key)) {
      reply(e.id, { outcome: { outcome: 'selected', optionId: d.session } });
      rt.journal({ k: 'asks', request: String(e.id), tool: display, code: one(code0, 400), ...(tc.toolCallId ? { call: tc.toolCallId } : {}) });
      rt.journal({ k: 'answer', request: String(e.id), allow: true, scope: 'session', auto: true });
      rt.say('Asks', `${display} ${one(code0, 200)}`.trim(), rt.C.asks);
      rt.say('', rt.col(rt.C.dim, 'Allowed: you allowed it for this session.'));
      return;
    }
    const k = rt.callOf(c.name, input);
    st.request = {
      id: String(e.id), rpc: e.id, transport: 'acp', tool: c.name, display, input, description: null, decisions: d,
      offer: d.session ? (c.name === 'Bash' ? { tool: 'Bash', rule: one(input.command, 400) } : { tool: c.name, rule: null, what: `${display.toLowerCase()} requests` }) : null,
      sessionKey: key, toolUseId: tc.toolCallId || null, reason: null, at: new Date().toISOString(), verb: k.verb, code: k.code,
    };
    st.state = 'asking';
    st.now = { text: `Asks: ${c.name} ${k.code}`.trim(), verb: k.verb, code: k.code, tool: c.name, asks: true, at: st.request.at };
    rt.say('Asks', `${display} ${one(k.code || code0, 200)}`.trim(), rt.C.asks);
    rt.note('       It waits for you: the card is on your Desk and your phone.');
    rt.journal({ k: 'asks', request: String(e.id), tool: display, code: one(k.code || code0, 400), ...(tc.toolCallId ? { call: tc.toolCallId } : {}) });
    rt.write();
  }

  function elicitation(e) {
    const p = e.params || {};
    const qs = formQuestions(p);
    if (!qs.length) { reply(e.id, { action: 'decline' }); return; }
    for (const q of qs) for (const o of q.options) kept.set(`${q.key}\0${o.label}`, o.value);
    st.request = { id: String(e.id), rpc: e.id, transport: 'acp', tool: 'ask_question', kind: 'question', input: {}, questions: qs.map(({ type, ...q }) => ({ ...q, options: q.options.map(({ value, ...o }) => o), type })), answers: {}, toolUseId: p.toolCallId || null, at: new Date().toISOString(), verb: 'Asks', code: '' };
    st.state = 'asking';
    const q0 = qs[0].question;
    st.now = { text: `Asks: ${one(q0, 200)}`, verb: '', code: '', tool: 'ask_question', asks: true, at: st.request.at };
    rt.say('Asks', qs.length > 1 ? `${one(q0, 300)} (and ${qs.length - 1} more)` : one(q0, 300), rt.C.asks);
    rt.note('       It waits for you: the question is on your Desk and your phone.');
    rt.journal({ k: 'asks', request: String(e.id), tool: 'AskUserQuestion', questions: qs.map((x) => x.question) });
    rt.write();
  }

  /** The person's answer to a permission card: the option it offered for it. */
  function answerPermission(r, a, by) {
    const d = r.decisions || {};
    const why = typeof a.message === 'string' && a.message.trim() ? a.message.trim() : '';
    if (typeof a.command === 'string' && a.command.trim() && a.command.trim() !== String(r.input.command || '').trim()) return { ok: false, error: `${rt.NAME} runs a command as it asked; it cannot be edited.` };
    let optionId, words, rec;
    if (a.allow) {
      const session = a.scope === 'session';
      if (session && !d.session) return { ok: false, error: 'It cannot be allowed for the session.' };
      optionId = session ? d.session : d.once;
      if (!optionId) return { ok: false, error: 'It offers no way to allow it.' };
      if (session && r.sessionKey && !st.sessionRules.includes(r.sessionKey)) st.sessionRules.push(r.sessionKey);
      words = session ? `Allowed for this session${by}` : `Allowed once${by}`;
      rec = { allow: true, scope: session ? 'session' : 'once', by: a.by || null };
    } else {
      optionId = d.refuse;
      if (!optionId) return { ok: false, error: 'It cannot be refused here; stop the turn instead.' };
      words = `Refused${by}${why ? `: ${one(why, 200)}` : ''}`;
      rec = { allow: false, scope: 'once', by: a.by || null, ...(why ? { reason: why.slice(0, 500) } : {}) };
    }
    const out = rt.closeRequest(r, { outcome: { outcome: 'selected', optionId } }, words, rec);
    // Its deny has no words of its own and ends the turn (measured): the reason goes as the next one.
    if (!a.allow && why) rt.afterTurn.push({ text: `The person refused that. Their reason: ${why}`, by: 'you' });
    return out;
  }

  /** Its question's answer: one question's (`question` its index, `answer`), or none (allow false: decline). */
  function answerQuestion(r, a, by) {
    const why = typeof a.message === 'string' && a.message.trim() ? a.message.trim() : '';
    if (a.allow === false) {
      const out = rt.closeRequest(r, { action: 'decline' }, `Did not answer${by}${why ? `: ${one(why, 200)}` : ''}`, { allow: false, by: a.by || null, ...(why ? { reason: why.slice(0, 500) } : {}) });
      if (why) rt.afterTurn.push({ text: `The person did not answer your question. Their words: ${why}`, by: 'you' });
      return out;
    }
    const q = r.questions[Number(a.question)];
    const ans = typeof a.answer === 'string' ? a.answer.trim() : '';
    if (!q) return { ok: false, error: 'It has no such question.' };
    if (!ans) return { ok: false, error: 'Say an answer.' };
    const isOption = q.options.some((o) => o.label === ans);
    if (!isOption && !q.other) return { ok: false, error: 'It takes one of its options.' };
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
    // Its form back: an option as its value, the person's words in its "other" field (or the field itself when it
    // has no options).
    const content = {};
    for (const x of r.questions) {
      const said = r.answers[x.key];
      const has = kept.has(`${x.key}\0${said}`);
      if (has) { const v = kept.get(`${x.key}\0${said}`); content[x.key] = x.multi ? [v] : v; } else if (x.otherKey) content[x.otherKey] = said;
      else content[x.key] = x.type === 'number' || x.type === 'integer' ? Number(said) : x.multi ? [said] : said;
    }
    return rt.closeRequest(r, { action: 'accept', content }, `Answered${by}: ${one(ans, 200)}`, { allow: true, answered: true, by: a.by || null }, true);
  }

  return {
    keepsServer: false,
    args: () => me.args(),
    tuiArgs: (session) => me.tui(session),
    begin,
    onMessage,
    say: (t) => sendWords(t),
    respond: (r, result) => reply(r.rpc, result),
    answerPermission,
    answerQuestion,
    // The words it is saying now, not whole yet (what a quiet turn last said).
    partial: () => (text.trim() ? text : null),
    // Its calls running now (a long command is not stuck).
    running: () => [...calls.values()].filter((c) => !c.question && !c.done).length,
    // Stop: session/cancel; a request it has open is answered cancelled, as the protocol asks.
    interrupt: () => {
      if (!st.session) return;
      stopped = true;
      rt.send({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: st.session } });
      const r = st.request;
      if (r && r.transport === 'acp' && r.rpc != null) reply(r.rpc, r.kind === 'question' ? { action: 'cancel' } : { outcome: { outcome: 'cancelled' } });
    },
    // Before its terminal: its session closed where it offers it, so the conversation is its terminal's alone.
    release: () => (st.session && caps.sessionCapabilities && caps.sessionCapabilities.close ? Promise.race([call('session/close', { sessionId: st.session }), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve()),
    get ready() { return ready; },
    get steer() { return !!me.steer; },
    // Its words said so far, said whole (the tests replay a recorded turn's end through it).
    flush: () => flushText(),
    reset: () => { gen++; for (const w of waits.values()) w({ error: { message: 'it ended' } }); waits.clear(); ready = false; prompts = 0; text = ''; calls.clear(); loading = false; },
    gone: () => {},
  };
}
