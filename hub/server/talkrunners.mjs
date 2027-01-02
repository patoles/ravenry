// The lead's command on each assistant (docs/TALK.md, sections 1 and 2):
// one print-mode turn per message the person sends, resumed on the same
// assistant session, its output structured, in the lead's own folder under
// the data folder, read-only to everything that matters. Built on the
// checker's runner layer (server/checkerrunners.mjs): which assistants are
// on this Mac, their models and how they are said, the person's config left
// out the same ways.
//
// claude       `claude -p --output-format stream-json`, dontAsk, tools Read,
//              Glob, Grep, WebFetch and WebSearch and only `ravenry talk` and
//              `ravenry decisions` as Bash, the edit tools refused, --setting-sources project,local
//              and --strict-mcp-config; the first turn --session-id (the hub
//              picks it), then --resume; Ravenry's sandbox-exec.
// codex        `codex exec --json` then `codex exec resume <thread>`: its own
//              sandbox in workspace-write with the lead's folder its only
//              writable root, the network on (`ravenry talk` reaches the hub),
//              its live web search on; the person's config, rules and hooks
//              left out.
// opencode     `opencode run --format json`, then --session <id>: edit
//              denied, web fetch and web search allowed (its web search on
//              whatever the provider), its config of the run's; Ravenry's
//              sandbox-exec.
// antigravity  `agy -p --output-format stream-json`, then --conversation <id>,
//              settings of the run's (its own web reading and search were
//              never turned off); Ravenry's sandbox-exec.
//
// On every assistant, a resumed turn whose command lets the lead do something
// else than its last turn's starts with one line from Ravenry saying what
// changed (capsOf, capsNotice).
//
// Only Claude Code's was run live (docs/TALK.md); the other three are built
// from their own --help and the checker's measurements, as the checker's are.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as cr from './checkerrunners.mjs';
import * as assistants from './assistants.mjs';
import * as guarded from './guarded.mjs';
import { modelName } from './models.mjs';

export const IDS = cr.IDS;
export const DEFAULT = { assistant: 'claude', model: 'opus' };

// The env a test names a stand-in with, per assistant.
const TEST_BIN = { claude: 'RAVENRY_TALK_CLAUDE', codex: 'RAVENRY_TALK_CODEX', opencode: 'RAVENRY_TALK_OPENCODE', antigravity: 'RAVENRY_TALK_AGY' };

/** The lead's binary on an assistant, or null when it is not on this Mac (a test's stand-in first). */
export function binOf(k, { env = process.env, claudeBin = null } = {}) {
  if (!cr.isId(k)) return null;
  if (env[TEST_BIN[k]] === '0') return null;
  if (env[TEST_BIN[k]]) return env[TEST_BIN[k]];
  return cr.binOf(k, { env, claudeBin });
}

// Antigravity CLI can hand a turn to a shared server it finds running (1.6.0 on), whose tools would run outside the
// sandbox its command is put in here: `--no-server` keeps the turn in its own process. Asked once per binary.
const alone = new Map();
function noServer(bin) {
  if (process.env[TEST_BIN.antigravity]) return [];
  if (!alone.has(bin)) { let help = ''; try { help = execFileSync(bin, ['--help'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { /* an older one, or none */ } alone.set(bin, /--no-server\b/.test(help)); }
  return alone.get(bin) ? ['--no-server'] : [];
}

export function installed(opts = {}) {
  return Object.fromEntries(IDS.map((k) => [k, !!binOf(k, opts)]));
}

/** Claude Code's models for the lead, by its aliases (`claude --help`: 'fable', 'opus', 'sonnet'). */
export const CLAUDE_MODELS = [{ id: 'opus', name: 'Opus' }, { id: 'fable', name: 'Fable' }, { id: 'sonnet', name: 'Sonnet' }, { id: 'haiku', name: 'Haiku' }];

/** The models the chip offers on an assistant: [{ id, name }] (another assistant: its own default first). */
export function modelsOf(k) {
  if (k === 'claude') return CLAUDE_MODELS.slice();
  return cr.modelsOf(k);
}

export function modelOk(k, m) {
  if (k === 'claude') return CLAUDE_MODELS.some((x) => x.id === m);
  return cr.modelOk(k, m);
}

/** The model as the chip says it before a reply names one: "Opus", "Codex's default". */
export function modelSaid(k, m) {
  if (k === 'claude') return (CLAUDE_MODELS.find((x) => x.id === m) || { name: modelName(m) || m || 'Opus' }).name;
  return cr.modelSaid(k, m);
}

/** A model's family, for its colour: opus, fable, sonnet, haiku, else other. */
export function familyOf(id) {
  const m = String(id || '').toLowerCase().match(/(?:^|[^a-z])(opus|fable|sonnet|haiku)(?:[^a-z]|$)/);
  return m ? m[1] : 'other';
}

// Web reading (docs/TALK.md section 1): thinking things through includes the
// links the person brings. The edit tools stay refused (CLAUDE_NO_TOOLS, the
// checker's list too) and Bash stays these two commands.
export const CLAUDE_TOOLS = ['Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Bash(ravenry talk:*)', 'Bash(ravenry decisions:*)'];
export const CLAUDE_NO_TOOLS = cr.CLAUDE_NO_TOOLS;

/**
 * One turn's command on `k`: { argv, env, cwd, files: [[path, text]], sandbox:
 * 'ravenry' | 'own', format, promptArg, sandboxFiles, sandboxDirs }.
 * `o`: { bin, dir (the lead's folder), model, session (to resume, else
 * null), newSession (Claude Code's first turn), system, prompt, minutes, env,
 * projects (the known projects' folders) }.
 */
export function commandOf(k, o) {
  const { bin, dir, model, session, system } = o;
  const env = o.env || process.env;
  const home = env.HOME || os.homedir();
  if (o.reads) return readingOf(k, o, { env, home });
  if (k === 'claude') {
    return {
      argv: [bin, '-p', '--output-format', 'stream-json', '--verbose', '--model', model || DEFAULT.model, '--permission-mode', 'dontAsk',
        '--allowedTools', CLAUDE_TOOLS.join(','), '--disallowedTools', CLAUDE_NO_TOOLS.join(','), '--strict-mcp-config', '--setting-sources', 'project,local',
        '--append-system-prompt', system, ...(session ? ['--resume', session] : ['--session-id', o.newSession])],
      env: {}, cwd: dir, files: [], sandbox: 'ravenry', format: 'claude', promptArg: false,
      sandboxFiles: [path.join(home, '.claude', 'settings.json'), path.join(home, '.claude', 'CLAUDE.md')], sandboxDirs: [],
      // Its transcript, removed when the talk ends (the thread is not kept).
      transcript: (sid) => path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'projects', dir.replace(/[^A-Za-z0-9]/g, '-'), `${sid}.jsonl`),
    };
  }
  if (k === 'codex') {
    const common = ['--json', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules',
      '-c', 'sandbox_mode="workspace-write"', '-c', `sandbox_workspace_write.writable_roots=[${JSON.stringify(dir)}]`, '-c', 'sandbox_workspace_write.network_access=true',
      '-c', 'approval_policy="never"', '-c', 'web_search="live"', ...guarded.codexArgs({ writable: [dir], projects: [...(o.projects || []), dir], home }), ...cr.CODEX_OFF.flatMap((f) => ['--disable', f]), ...(model ? ['-m', model] : [])];
    return {
      argv: session ? [bin, 'exec', 'resume', ...common, session, '-'] : [bin, 'exec', ...common, '-C', dir, '-'],
      env: { CMUX_CODEX_HOOKS_DISABLED: '1' }, cwd: dir, files: [], sandbox: 'own', format: 'codex', promptArg: false, sandboxFiles: [], sandboxDirs: [],
    };
  }
  if (k === 'opencode') {
    const xdg = path.join(dir, '.xdg');
    const config = { $schema: 'https://opencode.ai/config.json', autoupdate: false, share: 'disabled', permission: { edit: 'deny', bash: 'allow', webfetch: 'allow', websearch: 'allow' } };
    return {
      argv: [bin, 'run', '--format', 'json', '--dir', dir, '--title', 'Ravenry talk', ...(model ? ['-m', model] : []), ...(session ? ['--session', session] : [])],
      env: { XDG_CONFIG_HOME: xdg, OPENCODE_CONFIG_CONTENT: JSON.stringify(config), OPENCODE_DISABLE_AUTOUPDATE: '1', OPENCODE_DISABLE_CLAUDE_CODE: '1', OPENCODE_ENABLE_EXA: '1' },
      cwd: dir, files: [[path.join(xdg, 'opencode', 'opencode.json'), JSON.stringify(config, null, 2) + '\n']], sandbox: 'ravenry', format: 'opencode', promptArg: true,
      sandboxFiles: [], sandboxDirs: [],
    };
  }
  if (k === 'antigravity') {
    const settings = path.join(dir, '.agy-settings.json');
    const set = { toolPermission: 'always-proceed', enableTerminalSandbox: false, allowNonWorkspaceAccess: false, trustedWorkspaces: [dir] };
    const gem = path.join(home, '.gemini');
    return {
      argv: [bin, '--output-format', 'stream-json', '--settings', settings, '--disable-slash-commands', '--print-timeout', `${Math.max(1, Number(o.minutes) || 5)}m`, ...noServer(bin),
        ...(model ? ['--model', model] : []), ...(session ? ['--conversation', session] : []), '-p'],
      env: {}, cwd: dir, files: [[settings, JSON.stringify(set, null, 2) + '\n']], sandbox: 'ravenry', format: 'antigravity', promptArg: true,
      sandboxFiles: [path.join(gem, 'antigravity-cli', 'settings.json'), path.join(gem, 'GEMINI.md'), path.join(gem, 'AGENTS.md')], sandboxDirs: [path.join(gem, 'config')],
    };
  }
  throw new Error(`The lead does not run on ${k}.`);
}

// The tools of a conversation (docs/TALKS.md): reading files and the web, and nothing else. No command of any kind: a
// project's own permission rules are never loaded either (it runs in its own folder), so nothing widens this.
export const READ_TOOLS = ['Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch'];

/**
 * One turn of a conversation that reads and changes nothing (docs/TALKS.md, server/talks.mjs), on `k`: the lead's
 * command (commandOf) with every way to write or run something closed, on top of the sandbox the lead has.
 * What it is told is in its first message, never in its system prompt: Claude Code sends the system prompt a
 * conversation began with again on every resume (2.1.358, --system-prompt-snapshot), so "you change nothing" would
 * follow it into the work.
 */
function readingOf(k, o, { env, home }) {
  const c = commandOf(k, { ...o, system: '', reads: false, env });
  const drop = (f, n = 2) => { const i = c.argv.indexOf(f); if (i >= 0) c.argv.splice(i, n); };
  if (k === 'claude') {
    drop('--append-system-prompt');
    drop('--allowedTools');
    drop('--disallowedTools');
    c.argv.push('--tools', READ_TOOLS.join(','), '--allowedTools', READ_TOOLS.join(','), '--disallowedTools', [...CLAUDE_NO_TOOLS, 'Bash'].join(','));
    return c;
  }
  if (k === 'codex') {
    // Its own sandbox: no folder writable, not even the temporary ones, and no network for its commands.
    const common = ['--json', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '-c', 'sandbox_mode="read-only"', '-c', 'approval_policy="never"', '-c', 'web_search="live"',
      ...guarded.codexArgs({ writable: [], projects: [...(o.projects || []), o.dir], home, reads: true }), ...cr.CODEX_OFF.flatMap((f) => ['--disable', f]), ...(o.model ? ['-m', o.model] : [])];
    c.argv = o.session ? [o.bin, 'exec', 'resume', ...common, o.session, '-'] : [o.bin, 'exec', ...common, '-C', o.dir, '-'];
    return c;
  }
  if (k === 'opencode') {
    const config = JSON.parse(c.env.OPENCODE_CONFIG_CONTENT);
    config.permission = { ...config.permission, bash: 'deny', task: 'deny', external_directory: 'allow' };
    c.env.OPENCODE_CONFIG_CONTENT = JSON.stringify(config);
    c.files = c.files.map(([f]) => [f, JSON.stringify(config, null, 2) + '\n']);
    return c;
  }
  if (k === 'antigravity') {
    c.files = c.files.map(([f, text]) => [f, JSON.stringify({ ...JSON.parse(text), permissions: { deny: ['command(*)', 'write_file(*)'] } }, null, 2) + '\n']);
    return c;
  }
  return c;
}

// ------------------------------------------------------------ what the lead can do, turn to turn
// A resumed session remembers what the lead could do on its earlier turns
// (2026-12-07: the web tools came in 0.1.135, and a lead whose history held an
// earlier refusal answered "I still can't open links in this session" without
// trying one). Each turn's command is read into what it lets the lead do
// (`capsOf`); the hub keeps that with the talk's session and, when the next
// turn's differs, starts that turn's prompt with one line from Ravenry saying
// what changed (`capsNotice`, docs/TALK.md section 2).

/**
 * What a turn's command `c` on `k` lets the lead do: sorted keys, `tool:<name>`
 * for a tool it may use, `set:<name>=<value>` for a setting it runs under.
 * `sandboxed`: whether Ravenry's sandbox-exec wraps it this turn.
 */
export function capsOf(k, c, { sandboxed = c.sandbox === 'ravenry' } = {}) {
  const out = new Set();
  const argv = c.argv || [];
  const val = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };
  if (k === 'claude') {
    const refused = new Set(String(val('--disallowedTools') || '').split(',').filter(Boolean));
    for (const t of String(val('--allowedTools') || '').split(',')) if (t && !refused.has(t)) out.add(`tool:${t}`);
    for (const f of ['--permission-mode', '--setting-sources']) if (val(f)) out.add(`set:${f.slice(2)}=${val(f)}`);
    if (argv.includes('--strict-mcp-config')) out.add('set:strict-mcp-config=on');
  } else if (k === 'codex') {
    for (let i = 0; i < argv.length - 1; i++) {
      if (argv[i] === '--disable') out.add(`set:${argv[i + 1]}=off`);
      if (argv[i] !== '-c') continue;
      const [key, ...rest] = argv[i + 1].split('=');
      const v = rest.join('=');
      // Its permission profile, a long table of folders: said as what it closes.
      if (key === 'default_permissions') continue;
      if (key.startsWith('permissions.')) { out.add('set:reading Photos, Mail and the other places macOS guards=off'); continue; }
      if (key === 'web_search') { if (v !== '"disabled"') out.add('tool:web_search'); }
      else if (key === 'sandbox_workspace_write.network_access') { if (v === 'true') out.add('tool:network'); }
      else out.add(`set:${key}=${v}`);
    }
    for (const f of ['--ignore-user-config', '--ignore-rules']) if (argv.includes(f)) out.add(`set:${f.slice(2)}=on`);
  } else if (k === 'opencode') {
    let cfg = {};
    try { cfg = JSON.parse((c.env || {}).OPENCODE_CONFIG_CONTENT || '{}'); } catch { /* none */ }
    for (const [name, v] of Object.entries(cfg.permission || {})) if (v === 'allow') out.add(`tool:${name}`);
    for (const e of ['OPENCODE_ENABLE_EXA', 'OPENCODE_DISABLE_CLAUDE_CODE']) if ((c.env || {})[e]) out.add(`set:${e}=${c.env[e]}`);
  } else if (k === 'antigravity') {
    for (const [, text] of c.files || []) {
      let s = {};
      try { s = JSON.parse(text); } catch { continue; }
      for (const [name, v] of Object.entries(s)) if (name !== 'trustedWorkspaces') out.add(`set:${name}=${typeof v === 'string' ? v : JSON.stringify(v)}`);
    }
  }
  if (c.sandbox === 'ravenry') out.add(`set:Ravenry's sandbox=${sandboxed ? 'on' : 'off'}`);
  return [...out].sort();
}

// A tool as the lead's line says it; another one is "use <its name>".
const TOOL_SAID = {
  WebFetch: 'read web pages', WebSearch: 'search the web', Read: 'read files', Glob: 'find files by name', Grep: 'search inside files',
  'Bash(ravenry talk:*)': 'run `ravenry talk`', 'Bash(ravenry decisions:*)': 'run `ravenry decisions`',
  web_search: 'search the web', network: 'reach the network', webfetch: 'read web pages', websearch: 'search the web', edit: 'edit files', bash: 'run commands',
};
const and = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const toolsSaid = (keys) => { const names = keys.map((x) => x.slice(5)); return `${and([...new Set(names.map((n) => TOOL_SAID[n] || `use ${n}`))])} (${names.join(', ')})`; };
const TRY = 'Use them on this turn when they help: an earlier refusal in this talk does not hold now.';

/**
 * The line a resumed turn's prompt starts with when what the lead can do
 * changed since its last turn (`prev`, `cur`: `capsOf` lists), else null.
 * `prev` not a list (a session from before Ravenry kept it): what it can do now.
 */
export function capsNotice(prev, cur) {
  const now = Array.isArray(cur) ? cur : [];
  if (!Array.isArray(prev)) {
    const tools = now.filter((x) => x.startsWith('tool:'));
    return tools.length ? `Ravenry: on this turn you can ${toolsSaid(tools)}. ${TRY}` : null;
  }
  const was = new Set(prev);
  const is = new Set(now);
  const added = now.filter((x) => !was.has(x));
  const gone = prev.filter((x) => !is.has(x));
  if (!added.length && !gone.length) return null;
  const parts = [];
  const tAdd = added.filter((x) => x.startsWith('tool:'));
  const tGone = gone.filter((x) => x.startsWith('tool:'));
  if (tAdd.length) parts.push(`you can ${toolsSaid(tAdd)}`);
  if (tGone.length) parts.push(`you can no longer ${toolsSaid(tGone)}`);
  const setOf = (xs) => new Map(xs.filter((x) => x.startsWith('set:')).map((x) => { const s = x.slice(4); const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; }));
  const sAdd = setOf(added);
  const sGone = setOf(gone);
  for (const name of new Set([...sAdd.keys(), ...sGone.keys()])) {
    if (sAdd.has(name)) parts.push(`${name} is now ${sAdd.get(name)}${sGone.has(name) ? ` (was ${sGone.get(name)})` : ''}`);
    else parts.push(`${name} is no longer ${sGone.get(name)}`);
  }
  return `Ravenry: since your last turn ${parts.join('; ')}.${tAdd.length ? ` ${TRY}` : ''}`;
}

/**
 * Reads one line of a turn's stream into `acc` ({ text, parts, model,
 * session, error }): the reply's words, the model that answered, the
 * session to resume. Returns true when it said something new.
 */
export function readLine(format, e, acc) {
  if (!e || typeof e !== 'object') return false;
  if (format === 'claude') {
    if (e.type === 'system' && e.subtype === 'init') { if (e.session_id) acc.session = String(e.session_id); if (e.model) acc.model = String(e.model); return false; }
    if (e.type === 'assistant' && e.message) {
      if (e.message.model && e.message.model !== '<synthetic>') acc.model = String(e.message.model);
      let said = false;
      for (const c of e.message.content || []) if (c.type === 'text' && c.text && c.text.trim()) { acc.parts.push(c.text.trim()); said = true; }
      return said;
    }
    if (e.type === 'result') {
      if (e.session_id) acc.session = String(e.session_id);
      if (e.is_error) acc.error = String(e.result || e.subtype || 'It ended with an error').slice(0, 400);
      else if (typeof e.result === 'string' && e.result.trim()) acc.text = e.result.trim();
      return true;
    }
    return false;
  }
  if (format === 'codex') {
    if (e.type === 'thread.started' && e.thread_id) { acc.session = String(e.thread_id); return false; }
    const it = e.item || {};
    if (e.type === 'item.completed' && it.type === 'agent_message' && it.text) { acc.parts.push(String(it.text).trim()); return true; }
    if (e.type === 'turn.failed' || e.type === 'error') { acc.error = String((e.error && e.error.message) || e.message || 'It ended with an error').slice(0, 400); return true; }
    if (e.model) acc.model = String(e.model);
    return false;
  }
  if (format === 'opencode') {
    const p = e.part || {};
    const sid = e.sessionID || p.sessionID;
    if (sid) acc.session = String(sid);
    if (p.modelID || e.modelID) acc.model = String(p.modelID || e.modelID);
    if (e.type === 'text' && p.text && p.text.trim()) { acc.parts.push(p.text.trim()); return true; }
    if (e.type === 'error') { acc.error = String((e.error && (e.error.data && e.error.data.message || e.error.message || e.error.name)) || 'It ended with an error').slice(0, 400); return true; }
    return false;
  }
  // Antigravity CLI: each line { event, <event>: {...} }, the reply in an agent_response step's text_delta, whole in
  // the result (measured, agy 1.5.14, 2027-01-02).
  if (typeof e.event === 'string') {
    const x = e[e.event] || {};
    if (e.conversation_id || x.conversation_id) acc.session = String(e.conversation_id || x.conversation_id);
    if (typeof x.model === 'string') acc.model = x.model;
    if (e.event === 'step_update' && x.step_type === 'agent_response' && typeof x.text_delta === 'string') {
      acc.steps = acc.steps || new Map();
      acc.steps.set(x.step_index, (acc.steps.get(x.step_index) || '') + x.text_delta);
      acc.parts = [...acc.steps.values()].map((s) => s.trim()).filter(Boolean);
      return true;
    }
    if (e.event === 'result') {
      if (x.status && x.status !== 'SUCCESS') acc.error = String((x.error && x.error.message) || x.error || x.response || 'It ended with an error').slice(0, 400);
      else if (typeof x.response === 'string' && x.response.trim()) acc.text = x.response.trim();
      return true;
    }
    return false;
  }
  // Another version's: the usual names.
  const sid = e.session_id || e.sessionId || e.conversation_id || e.conversationId;
  if (sid) acc.session = String(sid);
  if (typeof e.model === 'string') acc.model = e.model;
  if (e.is_error || e.type === 'error') { acc.error = String((e.error && (e.error.message || e.error)) || e.message || e.result || 'It ended with an error').slice(0, 400); return true; }
  if (e.type === 'result' && typeof e.result === 'string' && e.result.trim()) { acc.text = e.result.trim(); return true; }
  const t = typeof e.text === 'string' ? e.text : typeof e.content === 'string' ? e.content : null;
  if (t && t.trim() && e.role !== 'user') { acc.parts.push(t.trim()); return true; }
  return false;
}

// ------------------------------------------------------------ what an agent did, in a line

const shortCmd = (c) => { const m = /^(?:\S*\/)?(?:ba|z|da)?sh\s+-l?c\s+(['"]?)([\s\S]*)\1$/.exec(String(c || '').trim()); return oneLine(m ? m[2] : c); };
const oneLine = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
// A shell command that only shows a file: the file it shows.
const shows = (c) => { const m = /^(?:cat|head|tail|nl|less|bat|sed -n)\b((?:\s+(?:-\S+|\d+|'[\d,$p; ]+'|"[\d,$p; ]+"))*)\s+(?:'([^']+)'|"([^"]+)"|([^\s|;&<>'"]+))\s*$/.exec(c); return m ? m[2] || m[3] || m[4] : null; };

/**
 * A call as a conversation says it, done: { text, code, file } ("Read", "src/week.js"); `file` when it read one.
 * `name` and `input` as Claude Code names them (the workers' trace too), or an agent's own.
 */
export function didWords(name, input = {}) {
  const i = input || {};
  const n = String(name || '').toLowerCase().replace(/[^a-z]/g, '');
  const file = i.file_path || i.filePath || i.notebook_path || i.Path || i.AbsolutePath || i.TargetFile || i.path || null;
  if (['read', 'readfile', 'viewfile', 'viewfileoutline'].includes(n)) return { text: 'Read', code: oneLine(file), file: file || null };
  if (['edit', 'multiedit', 'notebookedit', 'editfile', 'filechange', 'applypatch', 'patch'].includes(n)) return { text: 'Edited', code: oneLine(file), file: null };
  if (['write', 'writefile', 'writetofile', 'createfile'].includes(n)) return { text: 'Wrote', code: oneLine(file), file: null };
  if (['grep', 'glob', 'grepsearch', 'findbyname', 'codebasesearch', 'search'].includes(n)) return { text: 'Looked for', code: oneLine(i.pattern || i.Query || i.Pattern || i.query), file: null };
  if (['list', 'ls', 'listdir', 'listdirectory'].includes(n)) return { text: 'Looked in', code: oneLine(file || i.DirectoryPath), file: null };
  if (['webfetch', 'readurlcontent', 'readurl'].includes(n)) return { text: 'Read', code: oneLine(i.url || i.Url), file: null };
  if (['websearch', 'searchweb'].includes(n)) return { text: 'Searched the web for', code: oneLine(i.query || i.Query), file: null };
  if (['bash', 'shell', 'runcommand', 'commandexecution'].includes(n)) {
    const c = shortCmd(i.command || i.CommandLine);
    const f = shows(c);
    return f ? { text: 'Read', code: f, file: f } : { text: 'Ran', code: c.slice(0, 200), file: null };
  }
  return null;
}

/** What one line of a turn's stream says the agent did, or null (each call said once). */
export function didOf(format, e, acc) {
  if (!e || typeof e !== 'object') return null;
  acc.seen = acc.seen || new Set();
  const once = (id, name, input) => { if (id && acc.seen.has(id)) return null; const w = didWords(name, input); if (w && id) acc.seen.add(id); return w; };
  if (format === 'claude') {
    for (const c of (e.type === 'assistant' && e.message && e.message.content) || []) if (c.type === 'tool_use') return once(c.id, c.name, c.input);
    return null;
  }
  if (format === 'codex') {
    const it = e.item || {};
    if (e.type !== 'item.completed') return null;
    if (it.type === 'command_execution') return once(it.id, 'Bash', { command: it.command });
    if (it.type === 'web_search') return once(it.id, 'WebSearch', { query: it.query });
    return null;
  }
  if (format === 'opencode') {
    const p = e.part || {};
    return e.type === 'tool_use' && p.state ? once(p.callID, p.tool, p.state.input) : null;
  }
  if (format === 'antigravity') {
    const x = e.step_update || {};
    return e.event === 'step_update' && x.step_type === 'tool' && x.tool_info ? once(`s${x.step_index}`, x.tool_info.name, x.tool_info.parameters) : null;
  }
  return null;
}

/** The reply's words so far: the final result when the stream gave one, else what it said, in order. */
export function replyOf(acc) {
  if (acc.text) return acc.text;
  return acc.parts.join('\n\n');
}

/** Writes a turn's own files (its config), once. */
export function writeFiles(c) {
  for (const [f, text] of c.files || []) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text, { mode: 0o600 });
  }
}

/** What the chip menu is sent of each assistant: { id, name, installed, models }. */
export function views(inst) {
  return IDS.map((k) => ({ id: k, name: assistants.nameOf(k), installed: !!inst[k], models: modelsOf(k) }));
}
