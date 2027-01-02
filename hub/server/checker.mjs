// The checker runs (docs/CHECKER.md, phase 2 step 3): a separate session
// checks a piece of work's done-when checks and writes their proofs
// (`ravenry proof`, server/proofs.mjs); the worker never does.
//
// When it starts (section 1). Only while the setting "Checker" is on (off
// by default, the person turns it on): nothing here starts a model run
// otherwise. A run is queued when a piece of work turns ready by its
// worker's lines (every frozen check ticked with a Proof line, no session
// of it working) and its checks are not proven by records at its commit;
// once per commit: a run that ended on a commit is not run again on it by
// itself. Check now (the person, POST /api/works/check) queues one on any
// piece of work; Check again one for a single check. One run at a time on
// this machine: the others wait, and their card says how many are ahead.
// Commits only: a worker's folder with changes not committed (its brief
// aside) is not checked; the worker is told once, in one line typed into
// its session, to commit.
//
// What it can touch (section 2), enforced around the model, never by its
// prompt:
// - its own copy of the commit, a shared clone under <RAVENRY_HOME>/checks
//   (worktrees.checkout), removed when the run ends; never the worker's
//   folder, branch or files;
// - Claude Code in print mode with read and run tools only (dontAsk,
//   Read Glob Grep Bash, no Edit Write NotebookEdit MultiEdit), without the
//   person's own settings, hooks and MCP servers (--setting-sources
//   project,local, --strict-mcp-config), with a settings file of its own:
//   `ravenry guard` as its PreToolUse hook (refuses a tool call that names
//   the worker's folder, the project's or Ravenry's data) and the status
//   hooks, so the board follows it;
// - on macOS, inside sandbox-exec: no process it starts may write the
//   worker's folder, the project's folder, Ravenry's data folder (its
//   proofs, the Accept ledger) or the person's Claude settings, its own
//   copy excepted;
// - in a ravenryd pane labelled ravenry.role=checker: the daemon refuses
//   typing, settling, leasing, closing or relabelling from it into any pane
//   it did not start (the worker's included), with no checkpoint to ask;
// - its own port range (RAVENRY_CHECK_PORT), its own address of this hub
//   (RAVENRY_HUB_URL), and only its pane may write the work's proofs
//   (proofs.bind).
//
// Its budget (section 8): 30 min and 200k tokens by default
// (checkerMinutes, checkerTokens), kept by the command the pane runs
// (server/checkerrun.mjs), and by the hub too, which closes the pane two
// minutes past the time. A run that ends leaves every check it said
// nothing on unproven, with why: its budget ran out, the person stopped
// it, the setting was turned off, or it ended with no word on it.
//
// The model (the person's decision): Sonnet by default, switchable per
// project (a project's checkerModel, else the setting checkerModel).
//
// The assistant (the person's pick, "Checker on every assistant we
// support"): Claude Code by default, so nothing changes for anyone who does
// not switch; else Codex, OpenCode or Antigravity CLI, set like the model,
// for every project (checkerAssistant) or one (its checkerAssistant), each
// with its own models. One not installed on this Mac cannot be chosen; a
// run whose assistant has gone fails with why. How each one runs, its guard
// and its tokens: server/checkerrunners.mjs.
//
// Kept in <RAVENRY_HOME>/proofs/runs.json (mode 0600): each run, its state
// (queued, running, done, over, stopped, failed), its commit, model,
// budget, pane, copy, minutes and tokens; and the run's files under
// <RAVENRY_HOME>/proofs/<work>/runs/<run>/ (its prompt, settings, status,
// the raw stream and what its pane showed).

import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';
import * as proofs from './proofs.mjs';
import * as worktrees from './worktrees.mjs';
import * as runners from './checkerrunners.mjs';
import * as guarded from './guarded.mjs';
import { runPath } from './binpath.mjs';
import { nameOf as assistantName } from './assistants.mjs';

export const DIR = path.join(RAVENRY_HOME, 'checks');
const RUNS = path.join(proofs.DIR, 'runs.json');
const RUNNER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'checkerrun.mjs');

/** The models the checker runs on Claude Code, as it names them and as people say them. */
export const MODELS = runners.CLAUDE_MODELS;
export const DEFAULTS = { on: false, assistant: 'claude', model: 'sonnet', minutes: 30, tokens: 200000 };
export const LIMITS = { minutes: [5, 240], tokens: [20000, 2000000] };
const LIVE = ['queued', 'running'];
/** The tools it has on Claude Code: read and run, never edit or write. */
export const TOOLS = runners.CLAUDE_TOOLS;
export const NO_TOOLS = runners.CLAUDE_NO_TOOLS;

const nowIso = () => new Date().toISOString();
// A run's or a setting's model as people say it; an old run with no assistant is Claude Code's.
const nameOf = (m, k = 'claude') => runners.modelSaid(k || 'claude', m);
function fail(status, message) { const e = new Error(message); e.status = status; return e; }

// ------------------------------------------------------------ the setting

/** The setting as the registry keeps it: { on, assistant, model, minutes, tokens }. */
export function settingsOf(s = {}) {
  const n = (v, [lo, hi], d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
  const assistant = runners.isId(s.checkerAssistant) ? s.checkerAssistant : DEFAULTS.assistant;
  const m = s.checkerModel === undefined ? undefined : s.checkerModel;
  return {
    on: s.checkerOn === true,
    assistant,
    model: m !== undefined && runners.modelOk(assistant, m) ? m : runners.defaultModel(assistant),
    minutes: n(s.checkerMinutes, LIMITS.minutes, DEFAULTS.minutes),
    tokens: n(s.checkerTokens, LIMITS.tokens, DEFAULTS.tokens),
  };
}

/**
 * The assistant and model a project's checker runs on: { assistant, model,
 * own }. Its own assistant (with its model, else that assistant's default),
 * else the setting's assistant with the project's own model when it is one
 * of that assistant's (a project set to Opus before there were assistants
 * keeps it), else the setting's model.
 */
export function checkerFor(project, s = {}) {
  const set = settingsOf(s);
  const p = project || {};
  if (runners.isId(p.checkerAssistant)) {
    const k = p.checkerAssistant;
    const m = p.checkerModel === undefined ? undefined : p.checkerModel;
    return { assistant: k, model: m !== undefined && runners.modelOk(k, m) ? m : (k === set.assistant ? set.model : runners.defaultModel(k)), own: true };
  }
  if (p.checkerModel !== undefined && runners.modelOk(set.assistant, p.checkerModel)) return { assistant: set.assistant, model: p.checkerModel, own: true };
  return { assistant: set.assistant, model: set.model, own: false };
}

/** The model a project's checker runs on (its assistant's): checkerFor's model. */
export const modelFor = (project, s = {}) => checkerFor(project, s).model;

/**
 * A change to the setting, checked: null when fine, else why not.
 * `ctx`: { settings (the registry's now), project (the one named), installed ({ id: bool }) }.
 */
export function checkPatch(b, { settings = {}, project = null, installed = null } = {}) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return 'Send an object.';
  const keys = Object.keys(b).filter((k) => b[k] !== undefined);
  if (!keys.length) return 'Nothing to change.';
  for (const k of keys) if (!['on', 'assistant', 'model', 'minutes', 'tokens', 'project', 'projectAssistant', 'projectModel'].includes(k)) return `Not a checker setting: ${k}.`;
  if ('on' in b && typeof b.on !== 'boolean') return 'on must be true or false.';
  const named = (k) => runners.IDS.includes(k);
  const there = (k) => !installed || installed[k];
  const notHere = (a) => `${assistantName(a)} is not installed on this Mac, so the checker cannot run on it.`;
  if ('assistant' in b) {
    if (!named(b.assistant)) return `assistant must be ${runners.IDS.join(', ')}.`;
    if (!there(b.assistant)) return notHere(b.assistant);
  }
  const k = 'assistant' in b ? b.assistant : settingsOf(settings).assistant;
  const said = (a) => (a === 'claude' ? MODELS.map((m) => m.id).join(', ') : `one of ${assistantName(a)}'s models, or null for its default`);
  if ('model' in b && !runners.modelOk(k, b.model)) return `model must be ${said(k)}.`;
  if (('projectModel' in b || 'projectAssistant' in b) && !b.project) return 'Name the project.';
  if ('projectAssistant' in b && b.projectAssistant !== null) {
    if (!named(b.projectAssistant)) return `projectAssistant must be ${runners.IDS.join(', ')}, or null to follow the setting.`;
    if (!there(b.projectAssistant)) return notHere(b.projectAssistant);
  }
  if ('projectModel' in b && b.projectModel !== null) {
    const pk = 'projectAssistant' in b && b.projectAssistant !== null ? b.projectAssistant : (project && runners.isId(project.checkerAssistant) && !('projectAssistant' in b) ? project.checkerAssistant : k);
    if (!runners.modelOk(pk, b.projectModel)) return `projectModel must be ${said(pk)}, or null to follow the setting.`;
  }
  for (const x of ['minutes', 'tokens']) if (x in b && !(Number.isInteger(b[x]) && b[x] >= LIMITS[x][0] && b[x] <= LIMITS[x][1])) return `${x} must be a whole number from ${LIMITS[x][0]} to ${LIMITS[x][1]}.`;
  return null;
}

// ------------------------------------------------------------ the runs

let runs = null;
function load() {
  if (runs) return runs;
  try { const j = JSON.parse(fs.readFileSync(RUNS, 'utf8')); runs = Array.isArray(j.runs) ? j.runs : []; } catch { runs = []; }
  return runs;
}
function save() {
  const list = load();
  // The newest 200 runs are kept; the live ones always.
  const keep = list.length > 200 ? [...list.filter((r) => LIVE.includes(r.state)), ...list.filter((r) => !LIVE.includes(r.state)).slice(-200)] : list;
  runs = keep;
  try {
    assertDataWrite(RUNS);
    fs.mkdirSync(path.dirname(RUNS), { recursive: true, mode: 0o700 });
    const tmp = RUNS + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, runs: keep }, null, 2) + '\n', { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, RUNS);
  } catch (e) { console.error('checker:', e.message); }
}

/** Every run, oldest first (a copy). */
export const list = () => load().map((r) => ({ ...r }));
const runsOf = (work) => load().filter((r) => r.work === work);
const latestOf = (work) => { const rs = runsOf(work); return rs[rs.length - 1] || null; };
const newId = () => 'cr' + crypto.randomBytes(5).readUIntBE(0, 5).toString(36).padStart(8, '0').slice(0, 8);

/** The run a pane is the checker of, live or not, or null. */
export function byPane(pane) {
  const p = String(pane || '').replace(/^ravenry:/, '');
  if (!p) return null;
  const rs = load().filter((r) => r.pane === p);
  return rs[rs.length - 1] || null;
}

/** The project a folder belongs to when it is a checker's copy (for the board's owner of a session), or null. */
export function ownerOf(folder) {
  if (!folder) return null;
  const r = path.resolve(String(folder));
  let real = r;
  try { real = fs.realpathSync(r); } catch { /* gone */ }
  const roots = [DIR];
  try { roots.push(fs.realpathSync(DIR)); } catch { /* none yet */ }
  if (!roots.some((d) => real === d || real.startsWith(d + path.sep) || r.startsWith(d + path.sep))) return null;
  // Its copy, or the empty folder Codex starts in beside it (<copy>-start).
  const inside = (p, c) => p === c || p.startsWith(c + path.sep) || p === `${c}-start` || p.startsWith(`${c}-start${path.sep}`);
  const run = load().find((x) => x.checkout && (inside(r, x.checkout) || inside(real, x.checkout)));
  return run ? run.project : null;
}

/** Whether a folder is inside the checkers' copies (never a project of its own). */
export function isCopy(folder) {
  if (!folder) return false;
  const r = path.resolve(String(folder));
  if (r === DIR || r.startsWith(DIR + path.sep)) return true;
  try { const d = fs.realpathSync(DIR); const x = fs.realpathSync(r); return x === d || x.startsWith(d + path.sep); } catch { return false; }
}

// ------------------------------------------------------------ what the hub gives it

let deps = {
  openPane: async () => ({ ok: false, err: 'no daemon' }),
  closePane: async () => ({ ok: true }),
  tell: async () => ({ ok: false }),
  ravenrydBin: () => null,
  claudeBin: () => 'claude',
  // The binary of an assistant's checker (server/checkerrunners.mjs binOf), or null when it is not on this Mac.
  binOf: (k) => runners.binOf(k, { claudeBin: deps.claudeBin() }),
  hubUrl: () => 'http://127.0.0.1:4600',
  onChange: () => {},
  attach: () => false,
};
/** The hub's ways in: openPane(opts), closePane(surfaceId), tell(workId, text), attach(workId, session), ravenrydBin(), claudeBin(), binOf(assistant), hubUrl(), onChange(). */
export function init(d) { deps = { ...deps, ...d }; }

// ------------------------------------------------------------ queueing

const told = new Map(); // work -> the head it was told to commit at
const dirtyAt = new Map(); // `${folder}\0${head}` -> { at, dirty }

/** The worker's folder has changes not committed (its brief and .inbox aside): the files, or [] (cached 10 s). */
export function changesIn(folder, { brief = null, now = Date.now(), fresh = false } = {}) {
  if (!folder) return [];
  const k = `${folder}\0${brief || ''}`;
  const c = dirtyAt.get(k);
  if (c && !fresh && now - c.at < 10000) return c.files;
  let files = [];
  try {
    const out = execFileSync('git', ['-C', folder, 'status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] });
    const top = execFileSync('git', ['-C', folder, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const b = brief ? path.resolve(brief) : null;
    files = out.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^.* -> /, '')).filter((f) => {
      const abs = path.join(top, f);
      return !(b && (abs === b || (() => { try { return fs.realpathSync(abs) === fs.realpathSync(b); } catch { return false; } })())) && !f.startsWith('.inbox/');
    });
  } catch { files = []; }
  dirtyAt.set(k, { at: now, files });
  return files;
}

/**
 * Queue a run of a piece of work's checks: `w` as works.finish gives it,
 * `folder` its worker's folder, `project` the registry's project, `why`
 * ready (it turned ready), now (Check now) or again (Check again, `check` the one).
 * Returns the run, or throws (status, words) when it cannot be checked.
 */
export function enqueue(w, { folder, project = null, settings = {}, why = 'now', check = null, brief = null, by = 'hub' } = {}) {
  const s = settingsOf(settings);
  if (!s.on) throw fail(409, 'The checker is off. Turn it on in Settings first.');
  if (!w || w.state === 'accepted') throw fail(409, 'This piece of work is accepted already.');
  const live = runsOf(w.id).find((r) => LIVE.includes(r.state));
  if (live) throw fail(409, live.state === 'running' ? 'Its checker runs already.' : 'It waits for the checker already.');
  const frozen = (w.checks || []).filter((c) => c.frozen !== false && c.state !== 'removed');
  const keys = check ? frozen.filter((c) => c.key === check).map((c) => c.key) : frozen.map((c) => c.key);
  if (!keys.length) throw fail(409, check ? 'That check is not one of its done-when checks.' : 'It has no done-when check to prove.');
  const head = proofs.headOf(folder);
  if (!head) throw fail(409, 'Its folder is not a git repository, and the checker checks commits.');
  const changed = changesIn(folder, { brief, fresh: true });
  if (changed.length) throw fail(409, `Its folder has changes not committed (${changed.slice(0, 3).join(', ')}${changed.length > 3 ? ', ...' : ''}): the checker checks commits.`);
  const run = {
    id: newId(), work: w.id, project: w.project, projectName: w.projectName || w.project, title: w.title, why, by, checks: keys,
    commit: head, folder: path.resolve(folder), projectFolder: (project && project.folder) || null, base: null, branch: (w.worktree && w.worktree.branch) || null,
    ...(({ assistant, model }) => ({ assistant, model }))(checkerFor(project, settings)), budget: { minutes: s.minutes, tokens: s.tokens },
    state: 'queued', queuedAt: nowIso(), startedAt: null, endedAt: null, pane: null, surfaceId: null, checkout: null,
    tokens: 0, seconds: 0, reason: null,
  };
  load().push(run);
  save();
  console.log(`checker: "${w.title}" in ${run.projectName} queued (${why}${check ? ', one check' : ''}) at ${head.slice(0, 7)} on ${assistantName(run.assistant)}, ${nameOf(run.model, run.assistant)}`);
  return run;
}

/** The person stops a piece of work's checker (queued or running). */
export async function stop(workId, { reason = 'You stopped the checker before it said anything on this check' } = {}) {
  const r = runsOf(workId).find((x) => LIVE.includes(x.state));
  if (!r) throw fail(409, 'Its checker is not running.');
  if (r.state === 'queued') { r.state = 'stopped'; r.endedAt = nowIso(); r.reason = reason; save(); return r; }
  r.stopping = reason;
  save();
  await end(r, { state: 'stopped', reason });
  return r;
}

// ------------------------------------------------------------ starting one

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(0));
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const sb = (p) => `"${String(p).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/**
 * The sandbox profile (macOS sandbox-exec): writes refused into `deny`
 * folders and `files`, allowed in
 * `allow`, and refused again in `lock` (inside the copy: the guard's own
 * hooks file), the later rule winning. Reading the places macOS guards
 * (the Photos library, Mail, ...: server/guarded.mjs) is refused, but for
 * the known project folders (`projects`) that live inside one.
 */
export function sandboxProfile({ deny = [], files = [], allow = [], lock = [], projects = [], home }) {
  const d = [...new Set(deny.map(real))].map((x) => `(subpath ${sb(x)})`);
  const f = [...new Set(files.map((x) => path.resolve(x)))].map((x) => `(literal ${sb(x)})`);
  const a = [...new Set(allow.map(real))].map((x) => `(subpath ${sb(x)})`);
  const l = [...new Set(lock.map((x) => path.resolve(x)))].flatMap((x) => [...new Set([x, real(x)])]).map((x) => `(literal ${sb(x)})`);
  return ['(version 1)', '(allow default)', d.length || f.length ? `(deny file-write* ${[...d, ...f].join(' ')})` : '', a.length ? `(allow file-write* ${a.join(' ')})` : '', l.length ? `(deny file-write* ${l.join(' ')})` : '', ...guarded.seatbelt({ projects, home })].filter(Boolean).join('\n');
}

const SANDBOX = '/usr/bin/sandbox-exec';
const sandboxed = () => process.platform === 'darwin' && process.env.RAVENRY_CHECKER_SANDBOX !== '0' && fs.existsSync(SANDBOX);

/** The checker's own words (a fresh context: the checks, the outcome and limits, the diff, never the worker's lines). */
export function promptOf(run, { w, copy, bin, port, stat = '', commands = [] }) {
  const checks = run.checks.map((k) => (w.checks || []).find((c) => c.key === k)).filter(Boolean);
  const all = (w.checks || []).filter((c) => c.frozen !== false && c.state !== 'removed');
  const R = bin ? `'${bin.replace(/'/g, `'\\''`)}'` : 'ravenry';
  return [
    `You are the checker of a piece of work in ${run.projectName}: "${run.title}". You did not do this work; another session did. You prove or disprove its done-when checks with evidence, and you change nothing.`,
    '',
    w.outcome ? `Its outcome: ${w.outcome}` : null,
    (w.limits || []).length ? `Its limits: ${w.limits.join('; ')}` : null,
    '',
    `You check commit ${run.commit} (${run.branch ? `branch ${run.branch}` : 'the project\'s folder'}). Your own copy of it is this folder: ${copy}.${run.assistant === 'codex' ? ' You start in an empty folder beside it: cd into your copy first.' : ''} Work only here: build, install and run what you need in it. You cannot write anywhere else that matters: the worker's folder, the project's folder and Ravenry's data are closed to you, and typing into another session is refused.`,
    stat ? `What changed in it:\n${stat}` : null,
    commands.length ? `The project's own commands: ${commands.join('; ')}` : 'Find the project\'s own test and run commands (package.json, a Makefile, its README) and use those.',
    port ? `Ports: use ${port} to ${port + 9} for anything you serve (RAVENRY_CHECK_PORT=${port}); never the project's usual ports.` : null,
    '',
    'The checks to prove, each on its own:',
    ...checks.map((c) => `  ${all.indexOf(c) + 1}. ${c.text}`),
    '',
    'For each check, decide how to prove it, run it, look at the result yourself, then record it with one command:',
    `  ${R} proof pass|fail|unproven --check N --kind picture|flow|test|number|hand --reason "what you saw, in one line" [--cmd "..." --exit N --seconds S --out LOGFILE] [--shot PNG]... [--reading "what the picture shows"] [--before PASSED/FAILED --after PASSED/FAILED] [--value N --unit U --limit N --op "<="]`,
    'Kinds: picture (a screenshot you took and read: `ravenry shot PANE` for a terminal, a headless browser for a page; attach it with --shot), flow (a script you wrote that drives the steps and asserts the end), test (the same test command before the change and after it: --before and --after counts), number (a measured value against its limit, run 3 times, the median), hand (only the person can do it: a phone or a headset in hand; say what they should do with --ask "...", as unproven: one short line in plain words someone who has not followed the work can act on, the technical details in --reason).',
    'Rules: a test run that found no test, or an output that says passed with a non-zero exit, is fail, never pass. Skipped is unproven. Say unproven with why when you cannot prove it. Never open an emulator, a simulator or adb. Never edit the code to make a check pass: you report what is there.',
    `Record every check above, then stop. Your budget: ${run.budget.minutes} min and ${Math.round(run.budget.tokens / 1000)}k tokens; past it you are stopped and what you did not record stays unproven.`,
  ].filter((x) => x !== null).join('\n');
}

/** What changed from the start of the work to the commit checked: git diff --stat, short. */
async function diffStat(copy, run, startedAt) {
  let base = null;
  if (startedAt) {
    const r = await worktrees.git(copy, ['rev-list', '-1', `--before=${startedAt}`, run.commit]);
    if (r.ok && r.out.trim() && r.out.trim() !== run.commit) base = r.out.trim();
  }
  if (!base) return { base: null, stat: '' };
  const d = await worktrees.git(copy, ['diff', '--stat=100', `${base}..${run.commit}`]);
  const lines = d.ok ? d.out.trim().split('\n') : [];
  return { base, stat: (lines.length > 40 ? [...lines.slice(0, 38), '  ...', lines[lines.length - 1]] : lines).join('\n') };
}

function commandsOf(copy) {
  const out = [];
  try {
    const pk = JSON.parse(fs.readFileSync(path.join(copy, 'package.json'), 'utf8'));
    for (const k of Object.keys(pk.scripts || {}).slice(0, 12)) out.push(`npm run ${k}`);
  } catch { /* none */ }
  if (fs.existsSync(path.join(copy, 'Makefile'))) out.push('make (see the Makefile)');
  if (fs.existsSync(path.join(copy, 'go.mod'))) out.push('go test ./...');
  return out;
}

/** The files of a run: under <RAVENRY_HOME>/proofs/<work>/runs/<run>/. */
export function filesOf(run) {
  const dir = path.join(proofs.DIR, run.work, 'runs', run.id);
  return { dir, prompt: path.join(dir, 'prompt.txt'), settings: path.join(dir, 'settings.json'), status: path.join(dir, 'status.json'), log: path.join(dir, 'stream.jsonl') };
}

/**
 * Start a queued run: its copy, its prompt and settings, its pane. `w`: the
 * piece of work now; `workerPanes`: the panes of its own sessions (never
 * its checker). Returns the run (running, or failed with why).
 */
export async function start(run, { w, workerPanes = [], startedAt = null }) {
  const f = filesOf(run);
  const bin = deps.ravenrydBin();
  const failRun = async (why) => {
    run.state = 'failed'; run.reason = why; run.endedAt = nowIso();
    if (run.checkout) await worktrees.removeCheckout(run.checkout);
    removeExtra(run);
    save();
    console.error(`checker: "${run.title}": ${why}`);
    deps.onChange();
    return run;
  };
  if (!bin) return failRun('ravenryd is not on this Mac, so the checker has no pane to run in.');
  run.state = 'running';
  run.startedAt = nowIso();
  save();
  fs.mkdirSync(f.dir, { recursive: true, mode: 0o700 });
  const copy = path.join(DIR, `${run.work}-${run.id}`);
  run.checkout = copy;
  const co = await worktrees.checkout(run.folder, run.commit, copy);
  if (!co.ok) return failRun(co.error);
  const port = await freePort();
  const { base, stat } = await diffStat(copy, run, startedAt);
  run.base = base;
  const deny = [...new Set([run.folder, ...(run.projectFolder ? [run.projectFolder] : []), RAVENRY_HOME].map(real))];
  const k = runners.isId(run.assistant) ? run.assistant : 'claude';
  run.assistant = k;
  const abin = deps.binOf(k);
  if (!abin) return failRun(`${assistantName(k)} is not installed on this Mac, so its checker cannot run. Pick another assistant for the checker in Settings.`);
  const prompt = promptOf(run, { w, copy, bin, port, stat, commands: commandsOf(copy) });
  let c;
  try { c = runners.commandOf(k, { bin: abin, ravenryd: bin, copy, deny, model: run.model, minutes: run.budget.minutes, dir: f.dir }); } catch (e) { return failRun(e.message); }
  run.extraDirs = c.dirs;
  try {
    assertDataWrite(f.prompt);
    fs.writeFileSync(f.prompt, prompt, { mode: 0o600 });
    for (const d of c.dirs) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
    for (const [file, text] of c.files) {
      if (!file.startsWith(copy + path.sep)) assertDataWrite(file);
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(file, text, { mode: 0o600 });
    }
    for (const [target, at] of c.links) { try { fs.symlinkSync(target, at); } catch { /* one less */ } }
    // Files it writes into its copy are never part of what it checks: git leaves them out.
    if ((c.exclude || []).length) fs.appendFileSync(path.join(copy, '.git', 'info', 'exclude'), '\n' + c.exclude.join('\n') + '\n');
  } catch (e) { return failRun(`Its files could not be written: ${e.message}`); }
  const lock = c.lock.flatMap((x) => [x, path.dirname(x)]).filter((x) => x.startsWith(copy + path.sep));
  const profile = sandboxProfile({ deny: [...deny, ...(c.sandboxDirs || [])], files: c.sandboxFiles, allow: [copy], lock, projects: [...deny, copy] });
  const ravenrySandbox = c.sandbox === 'ravenry' && sandboxed();
  const inner = ravenrySandbox ? [SANDBOX, '-p', profile, ...c.argv] : c.argv;
  const command = [process.execPath, RUNNER, '--status', f.status, '--log', f.log, '--prompt', f.prompt, '--minutes', String(run.budget.minutes), '--tokens', String(run.budget.tokens), '--model', nameOf(run.model, k), '--assistant', assistantName(k), ...runners.runnerArgs(c), '--', ...inner];
  run.command = command;
  // The guard around it: Ravenry's sandbox (true), its own ('codex'), or none.
  run.sandbox = ravenrySandbox ? true : c.sandbox === 'own' ? k : false;
  run.guard = c.guard;
  run.tokensFrom = c.tokensFrom;
  run.deny = deny;
  // The pane's PATH runs the assistant's program as the person's terminal
  // would: its own folder first (an npm install under nvm needs the node
  // beside it), then the folders server/binpath.mjs finds programs in.
  const env = { PATH: runPath(abin), ...c.env, RAVENRY_HUB_URL: deps.hubUrl(), RAVENRY_CHECK_PORT: String(port || ''), RAVENRY_CHECK_RUN: run.id, RAVENRY_CHECK_COMMIT: run.commit };
  const labels = { 'ravenry.role': 'checker', 'ravenry.work': run.work, 'ravenry.check': run.id, ...(copy.length <= 256 ? { 'ravenry.copy': copy } : {}), ...(run.project ? { 'ravenry.project': String(run.project).slice(0, 256) } : {}) };
  const made = await deps.openPane({ cwd: c.cwd, label: `Checker: ${run.title}`.slice(0, 60), labels, env, command });
  if (!made || !made.ok) return failRun(`The checker's pane did not open: ${(made && (made.err || made.error)) || 'no daemon'}`);
  run.surfaceId = made.surfaceId;
  run.pane = String(made.surfaceId || '').replace(/^ravenry:/, '');
  try { proofs.bind(run.work, run.pane, { by: 'hub', worker: workerPanes }); } catch (e) { await deps.closePane(run.surfaceId); return failRun(`Its pane could not be named the checker: ${e.message}`); }
  // Listed with its piece of work (its Trace lane), never as its worker.
  try { deps.attach(run.work, { surfaceId: run.surfaceId, how: 'checker' }); } catch { /* listed next time */ }
  save();
  console.log(`checker: "${run.title}" in ${run.projectName} runs in ${run.pane} on ${assistantName(k)}, ${nameOf(run.model, k)}, at ${run.commit.slice(0, 7)} in ${copy}${run.sandbox === true ? ', sandboxed' : run.sandbox ? `, in ${assistantName(k)}'s own sandbox` : ''}`);
  deps.onChange();
  return run;
}

// ------------------------------------------------------------ ending one

// The folders a run made beside its copy (Codex's empty start folder), removed with it; only under the checks folder.
function removeExtra(run) {
  for (const d of run.extraDirs || []) if (isCopy(d)) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* gone */ } }
}

function readStatus(run) {
  try { return JSON.parse(fs.readFileSync(filesOf(run).status, 'utf8')); } catch { return null; }
}

/** A run ends: the checks it said nothing on unproven with why, its pane closed, its copy removed. */
const ending = new Set();
export async function end(run, { state, reason = null, status = null }) {
  if (!LIVE.includes(run.state) || ending.has(run.id)) return run;
  ending.add(run.id);
  try { return await endOnce(run, { state, reason, status }); } finally { ending.delete(run.id); }
}
async function endOnce(run, { state, reason, status }) {
  const st = status || readStatus(run) || {};
  run.tokens = Math.max(run.tokens || 0, Number(st.tokens) || 0);
  run.seconds = st.seconds != null ? Number(st.seconds) : run.startedAt ? Math.round((Date.now() - Date.parse(run.startedAt)) / 1000) : 0;
  run.exit = st.exit != null ? st.exit : null;
  if (st.tokensKnown === false) run.tokensKnown = false;
  const said = reason || st.reason || null;
  // Left: the checks it said nothing on, but a check already proven at this commit (by an earlier run, or by
  // the person by hand) keeps its proof.
  const left = run.checks.filter((k) => !proofs.list(run.work).some((r) => r.check === k && r.by && r.by.run === run.id))
    .filter((k) => { const v = proofs.viewOf(proofs.latestFor(run.work, k), { head: run.commit }); return !(v && v.state === 'proven'); });
  const why = state === 'over' ? `The checker ran out of its budget before this check (${said ? said.replace(/^the checker ran out of its budget:\s*/i, '') : `${run.budget.minutes} min, ${Math.round(run.budget.tokens / 1000)}k tokens`})`
    : state === 'stopped' ? (said || 'The checker was stopped before it said anything on this check')
      : state === 'failed' ? `The checker stopped with an error before this check${said ? `: ${said}` : ''}`
        : 'The checker ended without a proof for this check';
  for (const k of left) proofs.addUnproven(run.work, k, { reason: why, commit: run.commit, run: run.id, model: run.model, pane: run.pane });
  run.left = left.length;
  try { if (run.pane) proofs.bind(run.work, null); } catch { /* unbound */ }
  if (run.surfaceId) await deps.closePane(run.surfaceId).catch(() => null);
  if (run.checkout) await worktrees.removeCheckout(run.checkout);
  removeExtra(run);
  run.state = state;
  run.reason = state === 'done' ? null : said;
  run.endedAt = nowIso();
  save();
  console.log(`checker: "${run.title}" in ${run.projectName} ${state}${run.reason ? ` (${run.reason})` : ''}: ${Math.round(run.seconds / 60)} min, ${Math.round(run.tokens / 1000)}k tokens, ${left.length} check${left.length === 1 ? '' : 's'} left unproven`);
  deps.onChange();
  return run;
}

// ------------------------------------------------------------ each tick

let busy = false;

/**
 * Each tick, after works.finish: follow the running run (its status, its
 * time), queue the pieces of work that turned ready, start the next one.
 * `ctx`: { settings (the registry's), project(pid) (the registry's project),
 * folderOf(w) (its worker's folder), briefOf(w), workerPanes(w), now }.
 */
export async function tick(works, ctx) {
  if (busy) return;
  busy = true;
  try { await tickOnce(works, ctx); } catch (e) { console.error('checker:', e.message); } finally { busy = false; }
}

async function tickOnce(works, { settings = {}, project = () => null, folderOf = () => null, briefOf = () => null, workerPanes = () => [], startedAtOf = () => null, now = Date.now() }) {
  const s = settingsOf(settings);
  const byId = new Map((works || []).map((w) => [w.id, w]));
  // Turned off: nothing more starts, the queue and the running run stop.
  if (!s.on) {
    for (const r of load().filter((x) => LIVE.includes(x.state))) {
      if (r.state === 'queued') { r.state = 'stopped'; r.reason = 'The checker was turned off'; r.endedAt = nowIso(); save(); }
      else await end(r, { state: 'stopped', reason: 'The checker was turned off before it said anything on this check' });
    }
    return;
  }
  // The running one: ended by itself, past its time, or its work gone.
  for (const r of load().filter((x) => x.state === 'running')) {
    const st = readStatus(r);
    if (st) { r.tokens = Number(st.tokens) || 0; r.seconds = Number(st.seconds) || 0; }
    if (st && st.endedAt) await end(r, { state: st.state === 'over' ? 'over' : st.state === 'done' ? 'done' : st.state === 'stopped' ? 'stopped' : 'failed', status: st });
    else if (r.startedAt && now - Date.parse(r.startedAt) > (r.budget.minutes + 2) * 60000) await end(r, { state: 'over', reason: `${r.budget.minutes} min` });
    else if (!byId.has(r.work)) await end(r, { state: 'stopped', reason: 'Its piece of work is no longer on the board' });
  }
  // Ready by its worker's lines, not proven by records at its commit: queued once per commit.
  for (const w of works || []) {
    if (w.state === 'accepted' || w.gate || (w.calls || []).length || w.working) continue;
    if (!w.claimed || !w.claimed.allProven || w.allProven) continue;
    if (runsOf(w.id).some((r) => LIVE.includes(r.state))) continue;
    const folder = folderOf(w);
    const head = proofs.headOf(folder);
    if (!head) continue;
    if (runsOf(w.id).some((r) => r.commit === head)) continue;
    const changed = changesIn(folder, { brief: briefOf(w) });
    if (changed.length) {
      if (told.get(w.id) !== head) {
        told.set(w.id, head);
        const r = await deps.tell(w.id, 'Commit your work; the checker checks commits.').catch(() => ({ ok: false }));
        console.log(`checker: "${w.title}" has changes not committed (${changed.slice(0, 3).join(', ')}): ${r && r.ok ? 'its worker was told to commit' : 'its worker could not be told'}`);
      }
      continue;
    }
    try { enqueue(w, { folder, project: project(w.project), settings, why: 'ready', brief: briefOf(w) }); } catch (e) { console.error(`checker: "${w.title}": ${e.message}`); }
  }
  // One at a time: the oldest queued starts once none runs.
  if (!load().some((r) => r.state === 'running')) {
    const next = load().find((r) => r.state === 'queued');
    if (next) {
      const w = byId.get(next.work);
      if (!w) { next.state = 'stopped'; next.reason = 'Its piece of work is no longer on the board'; next.endedAt = nowIso(); save(); }
      else {
        await start(next, { w, workerPanes: workerPanes(w), startedAt: startedAtOf(w) });
      }
    }
  }
}

// ------------------------------------------------------------ as the Desk shows it

/**
 * A piece of work's checker as the Desk draws it (its latest run), or null:
 * { run, state, model, modelName, startedAt, endedAt, minutes, seconds,
 * tokens, budget, ahead (runs queued before it), reason, surfaceId, checks,
 * commit, left }.
 */
export function viewOf(workId, { now = Date.now() } = {}) {
  const r = latestOf(workId);
  if (!r) return null;
  const queued = load().filter((x) => x.state === 'queued');
  const running = load().some((x) => x.state === 'running');
  const st = r.state === 'running' ? readStatus(r) : null;
  const seconds = r.state === 'running' ? (st && st.seconds != null ? Number(st.seconds) : Math.round((now - Date.parse(r.startedAt || nowIso())) / 1000)) : r.seconds || 0;
  return {
    run: r.id, state: r.state, why: r.why, assistant: r.assistant || 'claude', assistantName: assistantName(r.assistant || 'claude'), model: r.model, modelName: nameOf(r.model, r.assistant),
    // Tokens its assistant never reported (its status says so): only the time cap held.
    tokensKnown: st ? st.tokensKnown !== false : r.tokensKnown !== false,
    startedAt: r.startedAt, endedAt: r.endedAt, queuedAt: r.queuedAt, seconds, minutes: Math.floor(seconds / 60),
    tokens: st ? Number(st.tokens) || 0 : r.tokens || 0, budget: r.budget,
    ahead: r.state === 'queued' ? queued.indexOf(r) + (running ? 1 : 0) : 0,
    reason: r.reason || null, surfaceId: r.surfaceId || null, pane: r.pane || null, checks: r.checks, commit: r.commit ? r.commit.slice(0, 7) : null, left: r.left || 0,
  };
}

/**
 * The checker's line for the Desk's head and its Settings: { on, assistant,
 * assistantName, model, modelName, models (the assistant's), assistants
 * (each: id, name, short, installed, models, default), running, queued,
 * budget }. `installed`: which assistants are on this Mac (the hub's).
 */
export function summary(settings = {}, { installed = null } = {}) {
  const s = settingsOf(settings);
  const all = load();
  const inst = installed || runners.installed({ claudeBin: deps.claudeBin() });
  return {
    on: s.on, assistant: s.assistant, assistantName: assistantName(s.assistant), model: s.model, modelName: nameOf(s.model, s.assistant), models: runners.modelsOf(s.assistant),
    assistants: runners.views(inst), budget: { minutes: s.minutes, tokens: s.tokens },
    running: all.filter((r) => r.state === 'running').length, queued: all.filter((r) => r.state === 'queued').length,
  };
}

// For tests.
export function _reset() { runs = null; told.clear(); dirtyAt.clear(); ending.clear(); busy = false; }
