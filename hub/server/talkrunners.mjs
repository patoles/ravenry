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
// Only Claude Code's was run live (docs/TALK.md); the other three are built
// from their own --help and the checker's measurements, as the checker's are.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as cr from './checkerrunners.mjs';
import * as assistants from './assistants.mjs';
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
 * null), newSession (Claude Code's first turn), system, prompt, minutes, env }.
 */
export function commandOf(k, o) {
  const { bin, dir, model, session, system } = o;
  const env = o.env || process.env;
  const home = env.HOME || os.homedir();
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
      '-c', 'approval_policy="never"', '-c', 'web_search="live"', ...cr.CODEX_OFF.flatMap((f) => ['--disable', f]), ...(model ? ['-m', model] : [])];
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
      argv: [bin, '--output-format', 'stream-json', '--settings', settings, '--disable-slash-commands', '--print-timeout', `${Math.max(1, Number(o.minutes) || 5)}m`,
        ...(model ? ['--model', model] : []), ...(session ? ['--conversation', session] : []), '-p'],
      env: {}, cwd: dir, files: [[settings, JSON.stringify(set, null, 2) + '\n']], sandbox: 'ravenry', format: 'antigravity', promptArg: true,
      sandboxFiles: [path.join(gem, 'antigravity-cli', 'settings.json'), path.join(gem, 'GEMINI.md'), path.join(gem, 'AGENTS.md')], sandboxDirs: [path.join(gem, 'config')],
    };
  }
  throw new Error(`The lead does not run on ${k}.`);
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
  // Antigravity CLI: its stream's fields are not documented; the usual names.
  const sid = e.session_id || e.sessionId || e.conversation_id || e.conversationId;
  if (sid) acc.session = String(sid);
  if (typeof e.model === 'string') acc.model = e.model;
  if (e.is_error || e.type === 'error') { acc.error = String((e.error && (e.error.message || e.error)) || e.message || e.result || 'It ended with an error').slice(0, 400); return true; }
  if (e.type === 'result' && typeof e.result === 'string' && e.result.trim()) { acc.text = e.result.trim(); return true; }
  const t = typeof e.text === 'string' ? e.text : typeof e.content === 'string' ? e.content : null;
  if (t && t.trim() && e.role !== 'user') { acc.parts.push(t.trim()); return true; }
  return false;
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
