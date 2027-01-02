// The checker's runner on each assistant (docs/CHECKER.md, "The checker on
// every assistant"): how server/checker.mjs starts a run on Claude Code,
// Codex, OpenCode or Antigravity CLI, never interactive, in the run's copy
// of the commit, read-only to the worker's tree, with the strongest guard
// that assistant offers, its tokens read from its own records, and without
// the person's own config for it.
//
// Measured on this Mac (2026-11-29) with the real programs against a
// stand-in model server on 127.0.0.1 (never a real model) and scratch homes:
// Claude Code 2.1.332, Codex 0.166.0, OpenCode 1.19.6; Antigravity CLI
// 1.5.14 from its own --help, its embedded docs and its transcript format
// (a run of it needs its Google sign-in, so none was made).
//
// macOS refuses a Seatbelt sandbox inside another one ("sandbox_apply:
// Operation not permitted", measured with /usr/bin/sandbox-exec nested in
// itself), so an assistant that sandboxes its own commands with Seatbelt
// cannot also run inside Ravenry's sandbox-exec: each runner takes one.
//
// claude       `claude -p` as before (steps 3 to 5): dontAsk, read and run
//              tools only, --setting-sources project,local and
//              --strict-mcp-config (the person's settings, hooks and MCP
//              servers left out), its own settings file with `ravenry
//              guard` as its PreToolUse hook; Ravenry's sandbox-exec. Tokens
//              from its stream-json (each message's usage).
// codex        `codex exec --json`, Codex's own Seatbelt sandbox in
//              workspace-write with the copy as its only writable root
//              (measured: a write into a folder outside it fails with
//              "operation not permitted", one in the copy works; temp
//              folders stay writable), network on (`ravenry proof` reaches
//              the hub on 127.0.0.1: measured off it does not). Its folder
//              is an empty one beside the copy, never the copy: run in a git
//              folder with workspace-write, `codex exec` writes that folder's
//              trust into config.toml in its home (measured, even with
//              --ignore-user-config), which would be the person's. The
//              person's config.toml, rules and hooks are left out
//              (--ignore-user-config, --ignore-rules, --disable hooks), so
//              no `ravenry guard` hook: Codex runs a hook it was not told to
//              trust only with --dangerously-bypass-hook-trust, which also
//              runs every hook of the person's hooks.json (measured), and a
//              trust given with -c is not taken (measured). Tokens from its
//              rollout's token_count events, one per model request (its
//              --json stream says them only once the turn ends), so the
//              rollout is kept: the run is not --ephemeral.
// opencode     `opencode run --format json`, its config of its own
//              (XDG_CONFIG_HOME of the run: the person's ~/.config/opencode
//              and its plugins are not read, measured; their other ~/.config
//              folders are linked in, so git and the rest read theirs) and
//              OPENCODE_CONFIG_CONTENT over a project's own: edit denied
//              (no edit or write tool is offered, measured), bash allowed,
//              web fetch denied, folders outside the copy denied; a plugin
//              of the run's that hands each tool call to `ravenry guard`
//              (a refusal stops the call, measured); Ravenry's sandbox-exec
//              (OpenCode has no sandbox of its own). Tokens from each
//              step_finish (tokens.input, cache.write, output, reasoning).
// antigravity  `agy -p --output-format stream-json` with --settings of the
//              run (every tool without asking, the terminal sandbox off,
//              no file access outside its workspace, the copy trusted),
//              `ravenry guard --format antigravity --no-edit` as a
//              PreToolUse hook in the copy's .agents/hooks.json (closed to
//              the run by the sandbox), Ravenry's sandbox-exec. Not its own
//              terminal sandbox: it has no network (its docs), so `ravenry
//              proof` could not reach the hub, and it is Seatbelt too. Its
//              config cannot be left out: a HOME of the run's loses its
//              sign-in (measured with `agy models`), and it has no flag to
//              skip ~/.gemini; the sandbox closes ~/.gemini/config and its
//              settings to writes. Tokens from its transcript
//              (brain/<id>/.system_generated/logs/transcript_full.jsonl,
//              each PLANNER_RESPONSE's input_tokens and output_tokens), else
//              from usage in its stream; none seen: "tokens unknown", and
//              only the time cap holds.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as assistants from './assistants.mjs';
import * as guarded from './guarded.mjs';
import { findBin, homeDir } from './assistantfind.mjs';
import { realBin as codexRealBin } from './codexexec.mjs';
import { MODEL_ID, modelName } from './models.mjs';
import * as lists from './modellists.mjs';

const H = () => os.homedir();
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/** The assistants the checker runs on, in the registry's order (the stand-in has no print mode). */
export const IDS = ['claude', 'codex', 'antigravity', 'opencode'].filter((k) => assistants.get(k));
export const DEFAULT = 'claude';
export const isId = (k) => IDS.includes(k);

// ------------------------------------------------------------ binaries

// The env a test names a stand-in with, per assistant.
const TEST_BIN = { claude: 'RAVENRY_CHECKER_CLAUDE', codex: 'RAVENRY_CHECKER_CODEX', opencode: 'RAVENRY_CHECKER_OPENCODE', antigravity: 'RAVENRY_CHECKER_AGY' };

/**
 * The binary the checker runs for an assistant, or null when it is not on
 * this Mac. A test's stand-in (RAVENRY_CHECKER_<NAME>, or "0" for none) first; a test that
 * names none counts only Claude Code (by its command), so an assistant on
 * the test's Mac never changes what it sees.
 */
export function binOf(k, { env = process.env, claudeBin = null } = {}) {
  if (!isId(k)) return null;
  // "0": a test says it is not on this Mac, whatever its PATH finds.
  if (env[TEST_BIN[k]] === '0') return null;
  if (env[TEST_BIN[k]]) return env[TEST_BIN[k]];
  if (k === 'claude') return claudeBin || 'claude';
  if (env.TEST_RAVENRY === '1' || env.MC_TEST === '1') return null;
  if (k === 'codex') return codexRealBin({}, env);
  return findBin(k, env);
}

/** { claude: true, codex: false, ... }: which ones the checker can run here. */
export function installed(opts = {}) {
  return Object.fromEntries(IDS.map((k) => [k, !!binOf(k, opts)]));
}

// ------------------------------------------------------------ models

/** Claude Code's, by its aliases (the newest of a family). */
export const CLAUDE_MODELS = [{ id: 'sonnet', name: 'Sonnet' }, { id: 'opus', name: 'Opus' }, { id: 'haiku', name: 'Haiku' }];

// Codex's catalog: `codex debug models` (no model run), the ones it lists, by its priority.
export function parseCodexModels(text) {
  try {
    const j = JSON.parse(text);
    const ms = (Array.isArray(j) ? j : j.models || []).filter((m) => m && m.slug && m.visibility !== 'hide' && MODEL_ID.test(m.slug));
    ms.sort((a, b) => (a.priority ?? 1e9) - (b.priority ?? 1e9));
    return ms.map((m) => ({ id: m.slug, name: m.display_name || m.slug }));
  } catch { return []; }
}

// The lists each one's own program gave last (server/modellists.mjs): never run on a read.
const LIST = { codex: 'checker-codex', opencode: 'opencode', antigravity: 'antigravity' };
const asItems = (k, list) => (list || []).map((m) => (typeof m === 'string' ? { id: m, name: k === 'opencode' ? m : modelName(m) || m } : { id: m.id, name: m.name || m.label || m.id })).filter((m) => m.id && MODEL_ID.test(m.id));

/** The models the checker offers for an assistant: [{ id, name }], its own default first (id null). Never runs a program. */
export function modelsOf(k) {
  if (k === 'claude') return CLAUDE_MODELS.slice();
  const own = { id: null, name: `${assistants.nameOf(k)}'s default` };
  return [own, ...asItems(k, lists.cached(LIST[k]))];
}

/** The person opens the setting: read the lists that are old (each program's own list; never a model run). */
export function askModels(k, { env = process.env } = {}) {
  const bin = binOf(k, { env });
  if (!bin || k === 'claude') return Promise.resolve([]);
  if (k === 'codex') return lists.ask(LIST.codex, { bin, args: ['debug', 'models'], env: { ...env, CMUX_CODEX_HOOKS_DISABLED: '1' }, parse: parseCodexModels, retryMs: 60000, maxBuffer: 8 << 20 });
  if (k === 'opencode') return lists.ask(LIST.opencode, { bin, args: ['models'], env, parse: (t) => String(t || '').split('\n').map((l) => l.trim()).filter((l) => /^[A-Za-z0-9][\w.-]*\/[\w.:/@+-]+$/.test(l) && l.length <= 120), retryMs: 10000, maxBuffer: 4 << 20 });
  if (k === 'antigravity') return lists.ask(LIST.antigravity, { bin, args: ['models'], env, parse: (t) => String(t || '').split('\n').map((l) => /^([a-z0-9][\w.-]{1,79})\t+(\S.{0,99}?)\s*$/.exec(l)).filter(Boolean).map((m) => ({ id: m[1], label: m[2] })), retryMs: 60000 });
  return Promise.resolve([]);
}

/** The default model of an assistant's checker: Sonnet for Claude Code, else the assistant's own (null). */
export const defaultModel = (k) => (k === 'claude' ? 'sonnet' : null);

/** May this model be set for this assistant's checker? null (its own default) for all but Claude Code. */
export function modelOk(k, m) {
  if (k === 'claude') return CLAUDE_MODELS.some((x) => x.id === m);
  if (m === null) return true;
  // Claude Code's aliases are never another assistant's model (a project set to Opus before there were assistants).
  if (typeof m !== 'string' || !MODEL_ID.test(m) || CLAUDE_MODELS.some((x) => x.id === m)) return false;
  // A list not read yet takes any well-formed id; once read, one it lists.
  const listed = modelsOf(k).filter((x) => x.id);
  return !listed.length || listed.some((x) => x.id === m);
}

/** The model as the Desk says it: "Sonnet", "gpt-6-luna", "Codex's default". */
export function modelSaid(k, m) {
  if (k === 'claude') return (CLAUDE_MODELS.find((x) => x.id === m) || { name: m }).name;
  if (!m) return `${assistants.nameOf(k)}'s default`;
  const it = modelsOf(k).find((x) => x.id === m);
  return it ? it.name : (k === 'opencode' ? m : modelName(m) || m);
}

// ------------------------------------------------------------ the commands

const STATUS_EVENTS = ['SessionStart', 'SessionEnd', 'UserPromptSubmit', 'PostToolUse', 'Notification'];
export const CLAUDE_TOOLS = ['Read', 'Glob', 'Grep', 'Bash'];
export const CLAUDE_NO_TOOLS = ['Edit', 'Write', 'NotebookEdit', 'MultiEdit'];
// Codex's tools a checker has no use for (Codex 0.166.0's feature names): what reaches past the copy and the shell.
export const CODEX_OFF = ['hooks', 'plugins', 'apps', 'multi_agent', 'browser_use', 'computer_use', 'image_generation', 'in_app_browser', 'goals', 'tool_suggest', 'skill_search', 'sleep_tool'];

const guardWords = (bin, { copy, deny, extra = [] }) => [q(bin), 'guard', ...extra, '--allow', q(copy), ...deny.flatMap((d) => ['--deny', q(d)])].join(' ');

/** The OpenCode plugin of a run: each tool call goes to `ravenry guard`; exit 2 stops it with its words. */
export function opencodePlugin(guard) {
  return `// Ravenry's checker guard (server/checkerrunners.mjs): written for one run, removed with it.
import { spawnSync } from 'node:child_process';
const GUARD = ${JSON.stringify(guard)};
const SHELL = ['bash', 'shell'];
const EDIT = ['edit', 'write', 'patch', 'multiedit'];
export const RavenryCheckerGuard = async ({ directory }) => ({
  'tool.execute.before': async (input, output) => {
    const a = (output && output.args) || {};
    const tool = String(input && input.tool || '');
    let hook = null;
    if (SHELL.includes(tool)) hook = { tool_name: 'Bash', tool_input: { command: String(a.command || '') }, cwd: a.workdir || directory };
    else if (EDIT.includes(tool)) hook = { tool_name: 'Edit', tool_input: { file_path: String(a.filePath || a.path || '') }, cwd: directory };
    else return;
    const r = spawnSync('/bin/sh', ['-c', GUARD], { input: JSON.stringify(hook), encoding: 'utf8', timeout: 10000 });
    if (r.status !== 0) throw new Error((r.stderr || '').trim() || "Refused by Ravenry's checker guard.");
  },
});
`;
}

/**
 * The run's command on `k`: { argv, env, cwd, files: [[path, text, mode]],
 * dirs (made, then removed with the run), links: [[target, path]],
 * sandbox: 'ravenry' | 'own', sandboxDirs and sandboxFiles (more writes refused), lock
 * (refused even in the copy), format (its stream), promptArg (the prompt
 * goes on the command line, else its standard input), tokensFrom, guard }.
 * `o`: { bin (the assistant's), ravenryd, copy, deny, model, minutes, dir
 * (the run's files), env }.
 */
export function commandOf(k, o) {
  const { bin, ravenryd, copy, deny, model, minutes, dir } = o;
  const env = o.env || process.env;
  const home = env.HOME || H();
  if (k === 'claude') {
    const settings = path.join(dir, 'settings.json');
    const hooks = { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: guardWords(ravenryd, { copy, deny }), timeout: 10 }] }] };
    for (const ev of STATUS_EVENTS) hooks[ev] = [{ hooks: [{ type: 'command', command: `${q(ravenryd)} hook --assistant claude`, timeout: 10 }] }];
    return {
      argv: [bin, '-p', '--output-format', 'stream-json', '--verbose', '--model', model || 'sonnet', '--permission-mode', 'dontAsk', '--allowedTools', CLAUDE_TOOLS.join(','), '--disallowedTools', CLAUDE_NO_TOOLS.join(','), '--strict-mcp-config', '--setting-sources', 'project,local', '--settings', settings],
      env: {}, cwd: copy, files: [[settings, JSON.stringify({ hooks }, null, 2) + '\n']], dirs: [], links: [],
      sandbox: 'ravenry', sandboxDirs: [], sandboxFiles: [path.join(home, '.claude', 'settings.json'), path.join(home, '.claude', 'CLAUDE.md')], lock: [],
      format: 'claude', promptArg: false, tokensFrom: 'its stream-json (each message\'s usage)', guard: 'ravenry guard as its PreToolUse hook',
    };
  }
  if (k === 'codex') {
    // An empty folder beside the copy (never a git folder: see above), removed with the run.
    const start = `${copy}-start`;
    const sessions = path.join(env.CODEX_HOME || path.join(home, '.codex'), 'sessions');
    return {
      argv: [bin, 'exec', '--json', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules',
        // As a setting, never --sandbox: the flag wins over the permission profile that closes the guarded places (measured).
        '-c', 'sandbox_mode="workspace-write"', '-c', `sandbox_workspace_write.writable_roots=[${JSON.stringify(copy)}]`, '-c', 'sandbox_workspace_write.network_access=true', '-c', 'approval_policy="never"', '-c', 'web_search="disabled"',
        ...guarded.codexArgs({ writable: [copy], projects: [...deny, copy], home }), ...CODEX_OFF.flatMap((f) => ['--disable', f]), ...(model ? ['-m', model] : []), '-C', start, '-'],
      env: { CMUX_CODEX_HOOKS_DISABLED: '1' }, cwd: start, files: [], dirs: [start], links: [],
      sandbox: 'own', sandboxDirs: [], sandboxFiles: [], lock: [], format: 'codex', promptArg: false, sessions,
      tokensFrom: 'its rollout\'s token_count events (one per model request)', guard: 'its own sandbox (workspace-write, the copy its only writable root); no ravenry guard hook',
    };
  }
  if (k === 'opencode') {
    const xdg = path.join(dir, 'xdg');
    const guard = guardWords(ravenryd, { copy, deny, extra: ['--no-edit'] });
    const config = { $schema: 'https://opencode.ai/config.json', autoupdate: false, share: 'disabled', permission: { edit: 'deny', bash: 'allow', webfetch: 'deny', external_directory: 'deny' } };
    // The person's other ~/.config folders, linked in (git, gh and the rest read theirs); never OpenCode's.
    const links = [];
    const cfgHome = env.XDG_CONFIG_HOME && path.isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : path.join(home, '.config');
    try { for (const n of fs.readdirSync(cfgHome)) if (n !== 'opencode') links.push([path.join(cfgHome, n), path.join(xdg, n)]); } catch { /* none */ }
    return {
      argv: [bin, 'run', '--format', 'json', '--dir', copy, '--title', 'Ravenry checker', ...(model ? ['-m', model] : [])],
      env: { XDG_CONFIG_HOME: xdg, OPENCODE_CONFIG_CONTENT: JSON.stringify(config), OPENCODE_DISABLE_AUTOUPDATE: '1', OPENCODE_DISABLE_CLAUDE_CODE: '1' },
      cwd: copy,
      files: [[path.join(xdg, 'opencode', 'opencode.json'), JSON.stringify(config, null, 2) + '\n'], [path.join(xdg, 'opencode', 'plugins', 'ravenry-guard.js'), opencodePlugin(guard)]],
      dirs: [], links, sandbox: 'ravenry', sandboxDirs: [homeDir('opencode', env, home)], sandboxFiles: [], lock: [],
      format: 'opencode', promptArg: true, tokensFrom: 'each step_finish of its json stream (input, cache writes, output, reasoning)',
      guard: 'its permissions (edit denied, folders outside the copy denied) and a plugin running ravenry guard on each tool call',
    };
  }
  if (k === 'antigravity') {
    const settings = path.join(dir, 'agy-settings.json');
    const hooksFile = path.join(copy, '.agents', 'hooks.json');
    let hooks = {};
    try { hooks = JSON.parse(fs.readFileSync(hooksFile, 'utf8')) || {}; } catch { hooks = {}; }
    hooks['ravenry-checker'] = { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: guardWords(ravenryd, { copy, deny, extra: ['--format', 'antigravity', '--no-edit'] }), timeout: 10 }] }] };
    const set = { toolPermission: 'always-proceed', enableTerminalSandbox: false, allowNonWorkspaceAccess: false, trustedWorkspaces: [copy] };
    const gem = path.join(home, '.gemini');
    return {
      argv: [bin, '--output-format', 'stream-json', '--settings', settings, '--disable-slash-commands', '--print-timeout', `${Math.max(1, Number(minutes) || 30)}m`, ...(model ? ['--model', model] : []), '-p'],
      env: {}, cwd: copy, files: [[settings, JSON.stringify(set, null, 2) + '\n'], [hooksFile, JSON.stringify(hooks, null, 2) + '\n']], dirs: [], links: [],
      exclude: ['.agents/hooks.json'],
      sandbox: 'ravenry', sandboxDirs: [path.join(gem, 'config')], sandboxFiles: [path.join(gem, 'antigravity-cli', 'settings.json'), path.join(gem, 'GEMINI.md'), path.join(gem, 'AGENTS.md')], lock: [hooksFile],
      format: 'antigravity', promptArg: true, brain: path.join(homeDir('antigravity', env, home), 'brain'),
      tokensFrom: 'its transcript (each PLANNER_RESPONSE\'s input and output tokens), else usage in its stream; none: tokens unknown',
      guard: 'ravenry guard as a PreToolUse hook in the copy\'s .agents/hooks.json (no edit tool; its settings: no file access outside the copy)',
    };
  }
  throw new Error(`The checker does not run on ${k}.`);
}

/** The runner's own options for this assistant's stream and tokens (checkerrun.mjs). */
export function runnerArgs(c) {
  return ['--format', c.format, ...(c.promptArg ? ['--prompt-arg', '1'] : []), ...(c.sessions ? ['--sessions', c.sessions] : []), ...(c.brain ? ['--brain', c.brain, '--workspace', c.cwd] : [])];
}

/** What the Settings and the Desk are sent of each: { id, name, short, installed, models, default }. */
export function views(inst) {
  return IDS.map((k) => ({ id: k, name: assistants.nameOf(k), short: assistants.shortOf(k), installed: !!inst[k], models: modelsOf(k), default: defaultModel(k) }));
}
