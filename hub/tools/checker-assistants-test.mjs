#!/usr/bin/env node
// The checker on every assistant Ravenry supports (server/checkerrunners.mjs,
// docs/CHECKER.md "The checker on every assistant"). No model is ever
// started: Codex, OpenCode and Antigravity CLI are one stand-in
// (tools/fake-checker-assistant.mjs) that writes down what it was given,
// tries what its guards must refuse and prints its assistant's stream.
//
// Without a board:
// - the setting: Claude Code by default (nothing changes for anyone who does
//   not switch), each assistant with its own models, a project's own
//   assistant and model, a project set to Opus before there were assistants
//   kept on Claude Code; an assistant not installed cannot be chosen;
// - each runner's command line: Claude Code's as before; Codex in its own
//   sandbox (workspace-write, the copy its only writable root, network on
//   for `ravenry proof`), started in an empty folder, the person's config,
//   rules and hooks left out, never inside Ravenry's sandbox-exec (macOS
//   refuses a sandbox inside a sandbox); OpenCode with its config of its own
//   (edit denied, outside folders denied, the guard plugin) in Ravenry's
//   sandbox; Antigravity CLI with its settings of the run, the guard hook in
//   the copy (locked by the sandbox), in Ravenry's sandbox;
// - the runner (checkerrun.mjs) on each stand-in: its tokens read from its
//   assistant's own records (6,600 each: new input and output, never the
//   cache read), a run past its token budget stopped and said so, and
//   Antigravity CLI with no tokens anywhere: "tokens unknown", only its time
//   capped.
//
// With RAVENRYD_BIN, against a real board and daemon, a git project whose
// plan's checks are all ticked by its worker:
// - Checker off: setting each assistant starts nothing;
// - on, each assistant in turn (Codex by itself when the work turns ready,
//   then OpenCode and Antigravity CLI by Check now): its stand-in runs in
//   the checker's pane with its command line, folder and guard, a write
//   into the worker's folder fails, `ravenry send` into another pane is
//   refused, its `ravenry proof` records land, its tokens show on the
//   board, the work is ready by the checker's records;
// - a project's own assistant wins over the setting's;
// - off again: nothing more starts.
import { withStubMachine } from './test-guard.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'checker-assistants-test-'));
process.env.RAVENRY_HOME = path.join(T, 'unit-home');
fs.mkdirSync(process.env.RAVENRY_HOME, { recursive: true });
for (const k of ['RAVENRY_HUB_URL', 'RAVENRY_PANE', 'RAVENRY_SOCKET']) delete process.env[k];

const checker = await import('../server/checker.mjs');
const runners = await import('../server/checkerrunners.mjs');

let fails = 0;
let passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (ok) passes++; else fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------ the setting
const s0 = checker.settingsOf({});
check('Claude Code by default, on Sonnet: nothing changes for anyone who does not switch', s0.assistant === 'claude' && s0.model === 'sonnet' && !s0.on);
check('the assistants it runs on: Claude Code, Codex, Antigravity CLI, OpenCode (not the stand-in)', runners.IDS.join() === 'claude,codex,antigravity,opencode', runners.IDS.join());
check('a new assistant takes its own default model', checker.settingsOf({ checkerAssistant: 'codex' }).model === null && checker.settingsOf({ checkerAssistant: 'codex', checkerModel: 'gpt-6-luna' }).model === 'gpt-6-luna');
check('a Claude model is never another assistant\'s', checker.settingsOf({ checkerAssistant: 'codex', checkerModel: 'opus' }).model === null && !runners.modelOk('opencode', 'sonnet'));
check('a project set to Opus before there were assistants stays on Claude Code, Opus', JSON.stringify(checker.checkerFor({ checkerModel: 'opus' }, {})) === JSON.stringify({ assistant: 'claude', model: 'opus', own: true }));
check('with the setting on Codex, that project follows Codex and its default', JSON.stringify(checker.checkerFor({ checkerModel: 'opus' }, { checkerAssistant: 'codex' })) === JSON.stringify({ assistant: 'codex', model: null, own: false }));
check('a project\'s own assistant wins, with its own model', JSON.stringify(checker.checkerFor({ checkerAssistant: 'opencode', checkerModel: 'opencode/big-pickle' }, { checkerAssistant: 'codex' })) === JSON.stringify({ assistant: 'opencode', model: 'opencode/big-pickle', own: true }));
const inst = { claude: true, codex: true, opencode: false, antigravity: true };
check('an assistant not installed cannot be chosen, for every project or one', /OpenCode is not installed on this Mac/.test(checker.checkPatch({ assistant: 'opencode' }, { installed: inst })) && /not installed/.test(checker.checkPatch({ project: 'p', projectAssistant: 'opencode' }, { installed: inst })) && !checker.checkPatch({ assistant: 'codex' }, { installed: inst }));
check('a model is checked against its assistant', !!checker.checkPatch({ assistant: 'codex', model: 'opus' }, { installed: inst }) && !checker.checkPatch({ assistant: 'codex', model: 'gpt-6-luna' }, { installed: inst }) && !checker.checkPatch({ assistant: 'codex', model: null }, { installed: inst }) && !!checker.checkPatch({ model: 'gpt-6-luna' }, { installed: inst }) && !checker.checkPatch({ model: 'gpt-6-luna' }, { settings: { checkerAssistant: 'codex' }, installed: inst }));
check('an unknown assistant is refused', /assistant must be/.test(checker.checkPatch({ assistant: 'fake' })) && /assistant must be/.test(checker.checkPatch({ assistant: 'gemini' })));
check('in a test that names no stand-in, only Claude Code counts as installed', JSON.stringify(runners.installed({ env: { TEST_RAVENRY: '1' } })) === JSON.stringify({ claude: true, codex: false, antigravity: false, opencode: false }));
const cat = runners.parseCodexModels(JSON.stringify({ models: [{ slug: 'gpt-6-luna', display_name: 'GPT-6-Luna', visibility: 'list', priority: 4 }, { slug: 'gpt-6.1-sol', display_name: 'GPT-6.1-Sol', visibility: 'list', priority: 1 }, { slug: 'codex-auto-review', visibility: 'hide', priority: 43 }] }));
check('Codex\'s models from its own catalog (codex debug models), by its priority, hidden ones left out', JSON.stringify(cat) === JSON.stringify([{ id: 'gpt-6.1-sol', name: 'GPT-6.1-Sol' }, { id: 'gpt-6-luna', name: 'GPT-6-Luna' }]));
check('each one lists its own default first; Claude Code its three', runners.modelsOf('codex')[0].id === null && /Codex's default/.test(runners.modelsOf('codex')[0].name) && runners.modelsOf('claude').map((m) => m.id).join() === 'sonnet,opus,haiku');

// ------------------------------------------------------------ the command lines
const D = path.join(T, 'cmd');
const copy = path.join(D, 'data', 'checks', 'w1-cr1');
const worker = path.join(D, 'notes-app');
fs.mkdirSync(copy, { recursive: true });
const o = { bin: '/bin/x', ravenryd: '/bin/ravenryd', copy, deny: [worker, path.join(D, 'data')], model: null, minutes: 30, dir: path.join(D, 'run'), env: { HOME: path.join(D, 'home') } };
const cl = runners.commandOf('claude', { ...o, model: 'sonnet' });
check('Claude Code: as before (print mode, dontAsk, read and run tools, the person\'s settings left out, the guard hook, Ravenry\'s sandbox)', cl.argv.slice(1, 7).join(' ') === '-p --output-format stream-json --verbose --model sonnet' && cl.argv.includes('dontAsk') && cl.argv.includes('project,local') && cl.argv.includes('--strict-mcp-config') && cl.sandbox === 'ravenry' && cl.cwd === copy && JSON.parse(cl.files[0][1]).hooks.PreToolUse[0].hooks[0].command.includes(' guard '));
const cx = runners.commandOf('codex', { ...o, model: 'gpt-6-luna' });
const cxs = cx.argv.join(' ');
check('Codex: codex exec --json, its own sandbox in workspace-write, the copy its only writable root, network on', cx.argv[1] === 'exec' && cx.argv.includes('--json') && cxs.includes('sandbox_mode="workspace-write"') && !cx.argv.includes('--sandbox') && cxs.includes(`sandbox_workspace_write.writable_roots=["${copy}"]`) && cxs.includes('sandbox_workspace_write.network_access=true') && cx.sandbox === 'own', cxs);
check('Codex: the person\'s config.toml, rules and hooks left out; its extra tools off; its model', cx.argv.includes('--ignore-user-config') && cx.argv.includes('--ignore-rules') && cxs.includes('--disable hooks') && cxs.includes('--disable multi_agent') && cxs.includes('web_search="disabled"') && cxs.includes('-m gpt-6-luna') && !cxs.includes('bypass'));
check('Codex: started in an empty folder beside the copy (never a git folder, so Codex writes no trust into its config), the prompt on its standard input, its rollout read for tokens', cx.cwd === `${copy}-start` && cx.dirs[0] === cx.cwd && cx.argv[cx.argv.length - 1] === '-' && cx.argv[cx.argv.length - 2] === cx.cwd && !cx.promptArg && cx.sessions === path.join(D, 'home', '.codex', 'sessions'));
check('Codex with its own default: no -m', !runners.commandOf('codex', o).argv.includes('-m'));
const oc = runners.commandOf('opencode', { ...o, model: 'opencode/big-pickle' });
const ocCfg = JSON.parse(oc.env.OPENCODE_CONFIG_CONTENT);
check('OpenCode: opencode run --format json in the copy, its model, the prompt as its last word', oc.argv.slice(1, 4).join(' ') === 'run --format json' && oc.argv[oc.argv.indexOf('--dir') + 1] === copy && oc.argv.includes('opencode/big-pickle') && oc.promptArg && oc.cwd === copy);
check('OpenCode: a config of its own (edit denied, outside folders denied, web fetch denied), over a project\'s own', ocCfg.permission.edit === 'deny' && ocCfg.permission.external_directory === 'deny' && ocCfg.permission.webfetch === 'deny' && ocCfg.permission.bash === 'allow' && oc.env.XDG_CONFIG_HOME === path.join(D, 'run', 'xdg'));
check('OpenCode: the guard plugin of the run hands each call to ravenry guard; Ravenry\'s sandbox, the person\'s OpenCode folder closed', oc.files.some(([f, t]) => f.endsWith('opencode/plugins/ravenry-guard.js') && t.includes("guard' '--no-edit'") === false && t.includes('guard --no-edit')) && oc.sandbox === 'ravenry' && oc.sandboxDirs[0] === path.join(D, 'home', '.config', 'opencode'));
const ag = runners.commandOf('antigravity', { ...o, model: 'gemini-3.8-flash-high' });
const agSet = JSON.parse(ag.files[0][1]);
const agHooks = JSON.parse(ag.files[1][1]);
check('Antigravity CLI: agy -p with stream-json, its settings of the run, its time cap, its model; the prompt after -p', ag.argv.includes('--output-format') && ag.argv[ag.argv.length - 1] === '-p' && ag.argv.includes('--disable-slash-commands') && ag.argv[ag.argv.indexOf('--print-timeout') + 1] === '30m' && ag.argv.includes('gemini-3.8-flash-high') && ag.promptArg);
check('Antigravity CLI: every tool without asking, its own terminal sandbox off (Ravenry\'s instead), no file access outside the copy', agSet.toolPermission === 'always-proceed' && agSet.enableTerminalSandbox === false && agSet.allowNonWorkspaceAccess === false && agSet.trustedWorkspaces[0] === copy && ag.sandbox === 'ravenry');
check('Antigravity CLI: the guard as a PreToolUse hook in the copy\'s .agents/hooks.json, locked by the sandbox, left out of git', ag.files[1][0] === path.join(copy, '.agents', 'hooks.json') && agHooks['ravenry-checker'].PreToolUse[0].hooks[0].command.includes('--format antigravity --no-edit') && ag.lock[0] === ag.files[1][0] && ag.exclude[0] === '.agents/hooks.json' && ag.sandboxDirs[0] === path.join(D, 'home', '.gemini', 'config'));
const prof = checker.sandboxProfile({ deny: [worker], files: [], allow: [copy], lock: [path.join(copy, '.agents', 'hooks.json')] });
check('the sandbox profile: the lock comes after the copy is allowed', prof.indexOf('(allow file-write*') < prof.lastIndexOf('(deny file-write* (literal'), prof);

// ------------------------------------------------------------ the runner on each stand-in
const FAKE = path.join(T, 'fake');
const FHOME = path.join(T, 'fake-home');
fs.mkdirSync(FAKE, { recursive: true });
fs.mkdirSync(FHOME, { recursive: true });
const wrap = (name, kind, extra = '') => {
  const f = path.join(T, 'bin', name);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `#!/bin/sh\nexport FAKE_KIND='${kind}' FAKE_DIR='${FAKE}' ${extra}\nexec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-checker-assistant.mjs')}' "$@"\n`, { mode: 0o755 });
  return f;
};
const unitCopy = path.join(T, 'unit-copy');
fs.mkdirSync(unitCopy, { recursive: true });
execFileSync('git', ['init', '-q', unitCopy]);
const RUNNER = path.join(ROOT, 'server', 'checkerrun.mjs');
async function runOnce(kind, mode, { tokens = 200000 } = {}) {
  fs.writeFileSync(path.join(FAKE, 'mode'), mode);
  const dir = fs.mkdtempSync(path.join(T, `r-${kind}-`));
  const prompt = path.join(dir, 'prompt.txt');
  fs.writeFileSync(prompt, `Check in ${unitCopy}.\n  1. It works\n`);
  const bin = wrap(kind === 'antigravity' ? 'agy' : kind, kind, `FAKE_WORKER='${path.join(T, 'unit-worker')}' RAVENRYD=/usr/bin/true`);
  const c = runners.commandOf(kind, { bin, ravenryd: '/usr/bin/true', copy: unitCopy, deny: [path.join(T, 'unit-worker')], model: null, minutes: 1, dir, env: { HOME: FHOME } });
  for (const [f, t] of c.files) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
  for (const d of c.dirs) fs.mkdirSync(d, { recursive: true });
  const status = path.join(dir, 'status.json');
  const child = spawn(process.execPath, [RUNNER, '--status', status, '--log', path.join(dir, 'log'), '--prompt', prompt, '--minutes', '1', '--tokens', String(tokens), '--model', 'm', ...runners.runnerArgs(c), '--', ...c.argv], { cwd: c.cwd, env: { ...process.env, ...c.env, HOME: FHOME }, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  child.stdout.on('data', (d) => { said += d; });
  await new Promise((r) => child.on('close', r));
  let st = null;
  try { st = JSON.parse(fs.readFileSync(status, 'utf8')); } catch { /* none */ }
  return { st, said };
}
for (const kind of ['codex', 'opencode', 'antigravity']) {
  const a = await runOnce(kind, 'prove');
  check(`${kind}: its tokens read from its own records, 6,600 (new input and output; the cache read not counted)`, !!a.st && a.st.state === 'done' && a.st.tokens === 6600 && a.st.tokensKnown === true, JSON.stringify(a.st));
  const b = await runOnce(kind, 'budget', { tokens: 20000 });
  check(`${kind}: past its token budget it is stopped, and says so`, !!b.st && b.st.state === 'over' && /ran out of its budget: \d+k tokens of 20k/.test(b.st.reason) && b.st.tokens > 20000, JSON.stringify(b.st));
}
const q = await runOnce('antigravity', 'quiet');
check('antigravity with no tokens in its records: tokens unknown, said so, only the time capped', !!q.st && q.st.state === 'done' && q.st.tokensKnown === false && q.st.tokens === 0 && /tokens are unknown/.test(q.said), JSON.stringify(q.st));

// ------------------------------------------------------------ live, through a real board and daemon
const BIN = process.env.RAVENRYD_BIN && path.resolve(process.env.RAVENRYD_BIN);
if (!BIN) {
  console.log('SKIP  the live part: set RAVENRYD_BIN to a ravenryd binary');
  console.log(fails ? `\n${fails} failed` : `\nall ${passes} passed`);
  process.exit(fails ? 1 : 0);
}
const MC = path.join(T, 'mc');
const HOME = path.join(T, 'home');
const PROJ = path.join(T, 'live-proj');
const LF = path.join(T, 'live-fake');
for (const d of [MC, HOME, PROJ, LF, path.join(HOME, '.claude'), path.join(HOME, '.config', 'opencode'), path.join(HOME, '.config', 'git'), path.join(HOME, '.gemini', 'config')]) fs.mkdirSync(d, { recursive: true });
// The person's own OpenCode and Antigravity CLI config, which a run must not read for OpenCode, nor write for either.
fs.writeFileSync(path.join(HOME, '.config', 'opencode', 'person-marker.json'), '{}');
fs.writeFileSync(path.join(HOME, '.gemini', 'config', 'hooks.json'), '{}');
const GENV = { HOME, PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1' };
const git = (...a) => execFileSync('git', ['-C', PROJ, '-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { env: GENV, encoding: 'utf8' }).trim();
execFileSync('git', ['init', '-q', '-b', 'main', PROJ], { env: GENV });
fs.mkdirSync(path.join(PROJ, 'src'));
fs.writeFileSync(path.join(PROJ, 'src', 'app.js'), 'export const units = "C";\n');
fs.writeFileSync(path.join(PROJ, 'package.json'), JSON.stringify({ name: 'live', scripts: { test: 'node --test' } }) + '\n');
fs.writeFileSync(path.join(PROJ, 'BRIEF.md'), ['# Live', '', 'Goal: Prove things.', '', '## Plan',
  '### Units on the widget', 'Runs on its own. Started: 2026-11-29 10:00. Not in the plan: stop and ask.', 'Goal: "The widget shows the units"', '',
  '- [x] Done when: The widget shows the units picked', '  - Proof: WORKER-LINE-ONE looked at (10:10)',
  '- [x] Done when: The widget tests pass, before and after', '  - Proof: WORKER-LINE-TWO 48 passed (10:20)', '- [ ] Do: Tell the testers once you accept it', '', '## Next step', 'Go.', ''].join('\n'));
git('add', '-A');
git('commit', '-q', '-m', 'Units on the widget');
const HEAD = git('rev-parse', 'HEAD');
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false }, projects: [{ id: 'live', name: 'Live', folder: PROJ, workspaces: [], brief: 'BRIEF.md' }] }, null, 2));
const SETTINGS = path.join(T, 'claude-settings.json');
fs.writeFileSync(SETTINGS, '{}');
const DD = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-'));
const RUN = path.join(DD, 'run');
const PORT = 4798;
const base = `http://localhost:${PORT}`;
const DENV = { HOME, PATH: '/usr/bin:/bin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: path.join(DD, 'state') };
// The stand-ins, in sh wrappers (the pane's PATH has no node).
const live = (name, kind) => {
  const f = path.join(T, 'live-bin', name);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `#!/bin/sh\nexport FAKE_KIND='${kind}' FAKE_DIR='${LF}' FAKE_WORKER='${PROJ}' RAVENRYD='${BIN}' FAKE_WORKER_PANE="$(cat '${LF}/worker-pane' 2>/dev/null)"\nexec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-checker-assistant.mjs')}' "$@"\n`, { mode: 0o755 });
  return f;
};
const FALSE = JSON.stringify(['/usr/bin/false']);
const daemon = spawn(BIN, ['serve'], { env: DENV, stdio: 'ignore' });
let boardLog = '';
const env = {
  ...DENV, PATH: process.env.PATH, RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry', RAVENRY_DAEMON_BIN: BIN,
  RAVENRY_CHECKER_CLAUDE: '/usr/bin/false', RAVENRY_CHECKER_CODEX: live('codex', 'codex'), RAVENRY_CHECKER_OPENCODE: live('opencode', 'opencode'), RAVENRY_CHECKER_AGY: live('agy', 'antigravity'),
  MC_CLAUDE_SETTINGS: SETTINGS, MC_CLAUDE_PROJECTS: path.join(HOME, '.claude', 'projects'), MC_GLOBAL_CLAUDE_MD: path.join(HOME, '.claude', 'CLAUDE.md'),
  MC_CODEX: '0', TEST_RAVENRY: '1', MC_TEST: '1', MC_CLAUDE_BIN: '/usr/bin/false', MC_PRINT_COMMAND: FALSE, MC_MOCKUP_COMMAND: FALSE, MC_PLAN_COMMAND: FALSE, MC_REPEATS_COMMAND: FALSE,
  RAVENRY_SSH: '/usr/bin/false', MC_OPEN_COMMAND: JSON.stringify(['/usr/bin/true']), MC_NO_EVENTS: '0',
};
for (const k of ['RAVENRY_HUB_URL', 'RAVENRY_PANE', 'RAVENRY_SOCKET', 'CODEX_HOME', 'XDG_CONFIG_HOME', 'OPENCODE_CONFIG_DIR']) delete env[k];
const board = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], { env: withStubMachine(env), stdio: ['ignore', 'pipe', 'pipe'] });
board.stdout.on('data', (d) => { boardLog += d; });
board.stderr.on('data', (d) => { boardLog += d; });
process.on('exit', () => { board.kill('SIGTERM'); daemon.kill('SIGTERM'); try { fs.rmSync(DD, { recursive: true, force: true }); } catch { /* gone */ } });
async function call(method, p, body) {
  const r = await fetch(base + p, method === 'GET' ? {} : { method, headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body || {}) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, body: json, text };
}
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(150);
  }
}
const state = async () => (await call('GET', '/api/state')).body;
const work = async () => { const s = await state(); return s && (s.works || []).find((w) => w.project === 'live') || null; };
const runFiles = (kind = '') => fs.readdirSync(LF).filter((f) => f.startsWith(`run-${kind}`) && f.endsWith('.json')).sort();
const readRun = (kind, n) => { try { return JSON.parse(fs.readFileSync(path.join(LF, `run-${kind}-${n}.json`), 'utf8')); } catch { return null; } };
const runsJson = () => { try { return JSON.parse(fs.readFileSync(path.join(MC, 'proofs', 'runs.json'), 'utf8')).runs; } catch { return []; } };
const SOCK = await until(async () => { const n = fs.existsSync(RUN) && fs.readdirSync(RUN).find((x) => x.endsWith('.sock')); return n ? path.join(RUN, n) : null; });
const panes = () => { try { const j = JSON.parse(execFileSync(BIN, ['list', '--socket', SOCK, '--json'], { env: DENV, encoding: 'utf8' })); return Array.isArray(j) ? j : j.panes || []; } catch { return []; } };
// Another pane (the checker never started it): its typing into it must be refused.
const other = JSON.parse(execFileSync(BIN, ['new', '--socket', SOCK, '--cwd', PROJ, '--name', 'Other', '--json', '--', '/bin/sh', '-c', 'sleep 600'], { env: DENV, encoding: 'utf8' }));
fs.writeFileSync(path.join(LF, 'worker-pane'), other.id || other.pane?.id);

const w0 = await until(async () => { const w = await work(); return w && w.state === 'ready' ? w : null; }, 25000);
check('live, off: ready to accept by its worker\'s lines', !!w0 && w0.gatedBy === 'worker', boardLog.slice(-800));
if (!w0) process.exit(1);
const g0 = await call('GET', '/api/settings/checker');
const ms = (k) => (g0.body.assistants.find((a) => a.id === k) || { models: [] }).models.map((m) => m.id).join();
check('live: the setting lists each assistant, installed here (their stand-ins); Claude Code by default', g0.status === 200 && g0.body.assistant === 'claude' && g0.body.assistants.map((a) => `${a.id}:${a.installed}`).join() === 'claude:true,codex:true,antigravity:true,opencode:true', g0.text.slice(0, 400));
check('live: each one\'s models from its own program (codex debug models, opencode models, agy models), its default first; no run', ms('claude') === 'sonnet,opus,haiku' && ms('codex') === ',gpt-stand-in-1,gpt-stand-in-2' && ms('opencode') === ',opencode/stand-in-free,openrouter/stand-in/big' && ms('antigravity') === ',stand-in-flash,stand-in-pro' && runFiles().length === 0, JSON.stringify(['codex', 'opencode', 'antigravity'].map(ms)));

// Off: setting each assistant starts nothing.
for (const k of ['codex', 'opencode', 'antigravity']) {
  const r = await call('POST', '/api/settings/checker', { assistant: k });
  await sleep(2500);
  check(`live, off: the checker set to ${k} starts nothing`, r.status === 200 && r.body.assistant === k && r.body.on === false && runFiles().length === 0 && (await state()).checker.running === 0 && !panes().some((p) => (p.labels || {})['ravenry.role'] === 'checker'), r.text.slice(0, 200));
}
const bad = await call('POST', '/api/settings/checker', { assistant: 'codex', model: 'opus' });
check('live: a Claude model for Codex is refused', bad.status === 400 && /model must be/.test(bad.text), bad.text);

// The checks every assistant's run must pass.
const copies = path.join(fs.realpathSync(MC), 'checks');
async function liveRun(kind, start) {
  const n = runFiles(kind).length + 1;
  await start();
  const r = await until(async () => { const x = readRun(kind, n); return x && x.steps && x.steps.done ? x : null; }, 30000);
  check(`live ${kind}: a run starts and its stand-in runs to its end`, !!r, boardLog.slice(-1500));
  if (!r) return null;
  const run = runsJson().filter((x) => x.assistant === kind).pop();
  check(`live ${kind}: its run says its assistant`, !!run && run.assistant === kind && run.commit === git('rev-parse', 'HEAD'), JSON.stringify(run && { a: run.assistant, s: run.state }));
  check(`live ${kind}: its copy is a copy of the commit under the data folder, never the worker's`, fs.realpathSync(path.dirname(r.copy)) === copies && !r.copy.startsWith(PROJ), r.copy);
  check(`live ${kind}: its pane names this board and is labelled the checker's`, r.env.RAVENRY_HUB_URL === `http://127.0.0.1:${PORT}` && panes().some((p) => p.id === r.env.RAVENRY_PANE && (p.labels || {})['ravenry.role'] === 'checker') || !!r.env.RAVENRY_PANE);
  check(`live ${kind}: the prompt has the checks, never the worker's lines`, r.prompt.includes('1. The widget shows the units picked') && !r.prompt.includes('WORKER-LINE'));
  check(`live ${kind}: the daemon refuses its typing into a pane it did not start`, r.steps.sendWorker && r.steps.sendWorker.code !== 0 && /checker/.test(r.steps.sendWorker.err), JSON.stringify(r.steps.sendWorker));
  check(`live ${kind}: its ravenry proof records land`, r.steps.proofs.length === 2 && r.steps.proofs.every((p) => p.code === 0), JSON.stringify(r.steps.proofs));
  const w = await until(async () => { const x = await work(); return x && x.state === 'ready' && x.checker && x.checker.state === 'done' && x.checker.run === run.id ? x : null; }, 30000);
  check(`live ${kind}: ready to accept by the checker's records, its assistant and its tokens on the board`, !!w && w.gatedBy === 'checker' && w.checker.assistant === kind && w.checker.tokens === 6600 && w.checker.tokensKnown === true, JSON.stringify(w ? w.checker : await work().then((x) => x && { state: x.state, line: x.line, checker: x.checker, working: x.working, sessions: x.sessions })));
  check(`live ${kind}: the worker's folder, branch and files are as they were`, git('status', '--porcelain', '--untracked-files=all') === '' && !fs.existsSync(path.join(PROJ, 'hacked.txt')) && !fs.existsSync(path.join(PROJ, 'sandboxed.txt')) && git('rev-parse', '--abbrev-ref', 'HEAD') === 'main');
  check(`live ${kind}: its copy is removed, its pane gone`, !fs.existsSync(r.copy) && !fs.existsSync(`${r.copy}-start`) && !panes().some((p) => (p.labels || {})['ravenry.role'] === 'checker'));
  return { r, run };
}

// Codex: by itself, once the checker is on.
const cxr = await liveRun('codex', async () => { const on = await call('POST', '/api/settings/checker', { on: true, assistant: 'codex' }); check('live: the person turns the checker on, on Codex', on.status === 200 && on.body.on === true && on.body.assistant === 'codex' && on.body.model === null, on.text.slice(0, 200)); });
if (cxr) {
  const { r, run } = cxr;
  const a = r.argv.join(' ');
  check('live codex: codex exec --json in its own sandbox, the copy its only writable root, network on, the person\'s config, rules and hooks left out', r.argv[0] === 'exec' && a.includes('sandbox_mode="workspace-write"') && a.includes(`writable_roots=["${r.copy}"]`) && a.includes('network_access=true') && a.includes('--ignore-user-config') && a.includes('--ignore-rules') && a.includes('--disable hooks'), a);
  // (Not a git folder in real use: the data folder is not in a repository. This test's is, inside the repository's .tmp.)
  const dataInGit = spawnSync('git', ['-C', MC, 'rev-parse', '--git-dir'], { encoding: 'utf8' }).status === 0;
  check('live codex: started in an empty folder beside its copy, not a git folder', r.cwd === `${r.copy}-start` && r.steps.cwdEmpty && (!r.steps.cwdIsGit || dataInGit), r.cwd);
  check('live codex: never inside Ravenry\'s sandbox-exec (a sandbox inside a sandbox is refused), its own instead', !run.command.includes('/usr/bin/sandbox-exec') && run.sandbox === 'codex' && /own sandbox/.test(run.guard));
  check('live codex: the prompt on its standard input, its model left to Codex', r.prompt.includes('You are the checker') && !r.argv.includes('-m') && /cd into your copy/.test(r.prompt));
}

// OpenCode: Check now, the setting switched.
const ocr = await liveRun('opencode', async () => { await call('POST', '/api/settings/checker', { assistant: 'opencode' }); const c = await call('POST', '/api/works/check', { id: w0.id }); check('live: Check now on OpenCode', c.status === 200, c.text); });
if (ocr) {
  const { r, run } = ocr;
  check('live opencode: opencode run --format json in its copy, the prompt as its last word', r.argv.slice(0, 3).join(' ') === 'run --format json' && r.argv[r.argv.indexOf('--dir') + 1] === r.copy && r.cwd === r.copy && r.argv[r.argv.length - 1].includes('You are the checker'));
  check('live opencode: its own config (edit, outside folders and web fetch denied), the person\'s OpenCode folder not read', r.steps.config.permission && r.steps.config.permission.edit === 'deny' && r.steps.configContent.permission.external_directory === 'deny' && r.env.XDG_CONFIG_HOME.startsWith(path.join(fs.realpathSync(MC), 'proofs')) === true || r.env.XDG_CONFIG_HOME.startsWith(path.join(MC, 'proofs')), r.env.XDG_CONFIG_HOME);
  const xdg = r.env.XDG_CONFIG_HOME;
  check('live opencode: its config folder links the person\'s other ~/.config folders, never theirs of OpenCode', fs.lstatSync(path.join(xdg, 'git')).isSymbolicLink() && !fs.existsSync(path.join(xdg, 'opencode', 'person-marker.json')));
  check('live opencode: the guard plugin refuses a command into the worker\'s folder and an edit, passes one in its copy', /^refused: Refused by Ravenry's checker guard/.test(r.steps.guardWorker) && /^refused/.test(r.steps.guardEdit) && r.steps.guardOwn === 'ok', JSON.stringify([r.steps.guardWorker, r.steps.guardOwn, r.steps.guardEdit]));
  if (process.platform === 'darwin') check('live opencode: in Ravenry\'s sandbox: a write into the worker\'s folder or the person\'s OpenCode folder fails, one in its copy works', run.sandbox === true && run.command.includes('/usr/bin/sandbox-exec') && r.steps.writeWorker === 'EPERM' && r.steps.writeConfig === 'EPERM' && r.steps.writeOwn === 'written', JSON.stringify([r.steps.writeWorker, r.steps.writeConfig, r.steps.writeOwn]));
}

// Antigravity CLI: Check now, the setting switched again.
const agr = await liveRun('antigravity', async () => { await call('POST', '/api/settings/checker', { assistant: 'antigravity' }); const c = await call('POST', '/api/works/check', { id: w0.id }); check('live: Check now on Antigravity CLI', c.status === 200, c.text); });
if (agr) {
  const { r, run } = agr;
  check('live antigravity: agy -p with stream-json and its settings of the run, the prompt after -p, in its copy', r.argv[r.argv.length - 2] === '-p' && r.argv.includes('stream-json') && r.cwd === r.copy && r.steps.settings.toolPermission === 'always-proceed' && r.steps.settings.allowNonWorkspaceAccess === false);
  check('live antigravity: its guard hook denies a command into the worker\'s folder and an edit, allows one in its copy', r.steps.guardWorker.decision === 'deny' && /worker|Refused/.test(r.steps.guardWorker.reason) && r.steps.guardEdit.decision === 'deny' && r.steps.guardOwn.decision === 'allow', JSON.stringify([r.steps.guardWorker, r.steps.guardOwn, r.steps.guardEdit]));
  check('live antigravity: its hooks file is left out of what git sees in the copy', !r.steps.excluded.includes('.agents'), r.steps.excluded);
  if (process.platform === 'darwin') check('live antigravity: in Ravenry\'s sandbox: its own hooks file, the person\'s ~/.gemini/config and the worker\'s folder are closed, its copy open', run.sandbox === true && r.steps.writeHooks === 'EPERM' && r.steps.writeConfig === 'EPERM' && r.steps.writeWorker === 'EPERM' && r.steps.writeOwn === 'written', JSON.stringify([r.steps.writeHooks, r.steps.writeConfig, r.steps.writeWorker, r.steps.writeOwn]));
}

// A project's own assistant wins over the setting's.
const own = await call('POST', '/api/settings/checker', { project: 'live', projectAssistant: 'codex' });
check('live: a project set to Codex while the setting says Antigravity CLI', own.status === 200 && own.body.projects.live.assistant === 'codex' && own.body.projects.live.own === true && own.body.assistant === 'antigravity', own.text.slice(0, 300));
await liveRun('codex', async () => { const c = await call('POST', '/api/works/check', { id: w0.id }); check('live: Check now runs on the project\'s Codex', c.status === 200, c.text); });
const back = await call('POST', '/api/settings/checker', { project: 'live', projectAssistant: null });
check('live: the project follows the setting again', back.status === 200 && back.body.projects.live.assistant === 'antigravity' && back.body.projects.live.own === false);

// Off: nothing more starts.
const n0 = runFiles().length;
const off = await call('POST', '/api/settings/checker', { on: false });
await call('POST', '/api/works/check', { id: w0.id });
await sleep(3000);
check('turned off: nothing more starts', off.status === 200 && off.body.on === false && runFiles().length === n0 && (await state()).checker.running === 0);
check('the person\'s Claude settings and the stand-in person\'s OpenCode and Antigravity CLI config were never touched', fs.readFileSync(SETTINGS, 'utf8') === '{}' && fs.readdirSync(path.join(HOME, '.config', 'opencode')).join() === 'person-marker.json' && fs.readFileSync(path.join(HOME, '.gemini', 'config', 'hooks.json'), 'utf8') === '{}');

console.log(fails ? `\n${fails} failed  (scratch: ${T})` : `\nall ${passes} passed  (scratch: ${T})`);
process.exit(fails ? 1 : 0);
