#!/usr/bin/env node
// The checker runs (server/checker.mjs, docs/CHECKER.md phase 2 steps 3
// and 4). No model is ever started: Claude Code is a stand-in
// (tools/fake-checker-claude.mjs) that writes down its command line,
// folder and prompt, runs the hooks its settings name, and proves or not.
//
// Without a board:
// - the setting: off by default, its model Sonnet, a project's own model,
//   the budget; a change checked (unknown keys, models, ranges refused);
// - the sandbox profile: writes refused in the worker's folder and the
//   data folder, allowed in the checker's copy;
// - the prompt: the frozen checks, the outcome and limits, the copy, the
//   commit; never the worker's Proof lines;
// - works.finish with the checker on: ready only when the checker's records
//   prove each check at the commit (the worker's lines no longer count);
//   checking while its run waits or runs, each check it has not said yet
//   "checking"; a check it could not prove is the person's call; with the
//   checker off, nothing changes.
//
// With RAVENRYD_BIN, against a real board and daemon, a git project whose
// plan's checks are all ticked by its worker:
// - Checker off: it is ready to accept as before, and nothing starts (no
//   run, no pane, the stand-in never called);
// - Checker on: a run starts at once, in a pane labelled the checker's, in
//   a copy of the commit under the data folder (not the worker's folder),
//   with Sonnet, dontAsk, read and run tools only, the person's settings
//   left out, the guard as its PreToolUse hook, in the sandbox on macOS;
//   the board says checking, Accept is refused;
// - from the checker's pane: the guard refuses a command naming the
//   worker's folder (exit 2) and passes one in its copy; a write into the
//   worker's folder fails (the sandbox, on macOS); `ravenry send` into the
//   worker's pane is refused by the daemon; the worker's folder, branch
//   and files are as they were;
// - its `ravenry proof` records land on the checks, the run ends, its copy
//   is removed: ready to accept by the checker's records, Accept accepted;
// - Check now again with a token budget it passes: stopped, said so, each
//   check left unproven with why, and each one the person's call;
// - a folder with changes not committed is not checked (Check now says why);
// - Checker off again: nothing starts.
import { withStubMachine } from './test-guard.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'checker-test-'));
process.env.RAVENRY_HOME = path.join(T, 'unit-home');
fs.mkdirSync(process.env.RAVENRY_HOME, { recursive: true });

const checker = await import('../server/checker.mjs');
const proofs = await import('../server/proofs.mjs');
const works = await import('../server/works.mjs');
const gates = await import('../server/gates.mjs');
const brief = await import('../server/brief.mjs');

let fails = 0;
let passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (ok) passes++; else fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------ the setting
const s0 = checker.settingsOf({});
check('the checker is off by default, on Sonnet, 30 min and 200k tokens', !s0.on && s0.model === 'sonnet' && s0.minutes === 30 && s0.tokens === 200000);
check('a project may run its own model', checker.modelFor({ checkerModel: 'opus' }, {}) === 'opus' && checker.modelFor({}, { checkerModel: 'haiku' }) === 'haiku' && checker.modelFor({ checkerModel: 'gpt' }, {}) === 'sonnet');
check('a change is checked', checker.checkPatch({ on: 'yes' }) && checker.checkPatch({ model: 'gpt' }) && checker.checkPatch({ tokens: 10 }) && checker.checkPatch({ nope: 1 }) && checker.checkPatch({ projectModel: 'opus' }) && !checker.checkPatch({ on: true, model: 'opus', minutes: 20, tokens: 100000 }) && !checker.checkPatch({ project: 'p', projectModel: null }));
const prof = checker.sandboxProfile({ deny: ['/x/worker', '/x/data'], files: ['/s/claude-settings.json'], allow: ['/x/data/checks/c1'] });
check('the sandbox refuses writes in the worker\'s folder and the data, allows its copy (the allow last)', /\(deny file-write\* \(subpath "\/x\/worker"\) \(subpath "\/x\/data"\) \(literal "\/s\/claude-settings.json"\)\)/.test(prof) && prof.indexOf('(allow file-write* (subpath "/x/data/checks/c1"))') > prof.indexOf('(deny'), prof);

// ------------------------------------------------------------ gating, on crafted records
const dir = path.join(T, 'proj');
fs.mkdirSync(dir, { recursive: true });
const bf = path.join(dir, 'BRIEF.md');
fs.writeFileSync(bf, ['# Proj', '', '## Plan', '### Units on the widget', 'Runs on its own. Started: 2026-11-29 09:00. Not in the plan: stop and ask.', 'Goal: "The widget shows the units"', 'Limits: No new permission', '',
  '- [x] Done when: The widget shows the units picked', '  - Proof: WORKER-SAYS-IT-LOOKED (09:30)',
  '- [x] Done when: The widget tests pass, before and after', '  - Proof: WORKER-SAYS-48-PASSED (09:40)', '- [ ] Do: Tell the testers once you accept it', ''].join('\n'));
const b = brief.parseBrief(fs.readFileSync(bf, 'utf8'));
const plan = b.plan.find((o) => o.plan);
gates.recordStart(bf, plan);
const proj = { id: 'proj', name: 'Proj', folder: dir, brief: { file: bf, plan: b.plan }, sessions: [] };
const id = works.idOf(bf, plan);
const fin = (on, viewOf = () => null) => works.finish(works.build([proj]), [], { checker: { on, viewOf } }).find((w) => w.id === id);
const off = fin(false);
check('off: ready by the worker\'s lines, as before', off.state === 'ready' && off.allProven && off.gatedBy === 'worker' && off.checker === null);
const on0 = fin(true);
check('on: the worker\'s lines no longer make it ready; they stay its claims', on0.state === 'moving' && !on0.allProven && on0.proven === 0 && on0.claimed.allProven && on0.checks[0].claim === 'proven' && on0.checks[0].proofs.length === 1);
const [k1, k2] = on0.checks.map((c) => c.key);
const live = { run: 'cr1', state: 'running', modelName: 'Sonnet', minutes: 7, checks: [k1, k2], ahead: 0 };
proofs.add(id, { kind: 'test', verdict: 'pass', reason: 'ok', tests: { before: { passed: 47, failed: 1 }, after: { passed: 48, failed: 0 } }, exit: 0 }, { check: k1, by: { pane: 'pc', run: 'cr1' } });
const on1 = fin(true, () => live);
check('on, its run going: checking, the check it proved proven, the other "checking"', on1.state === 'checking' && on1.checks[0].state === 'proven' && !on1.checks[0].checking && on1.checks[1].checking && /Being checked: 1 of 2 proven, Sonnet, 7 min/.test(on1.line), JSON.stringify(on1.checks.map((c) => [c.state, c.checking, c.proof && c.proof.runId])));
const q = fin(true, () => ({ ...live, state: 'queued', ahead: 1 }));
check('queued behind another: it says how many are ahead', q.state === 'checking' && q.line === 'Waits for the checker, 1 ahead', q.line);
proofs.addUnproven(id, k2, { reason: 'The checker ran out of its budget before this check (30 min)', run: 'cr1' });
const on2 = fin(true, () => ({ ...live, state: 'over' }));
check('a check it could not prove is the person\'s call, with why', on2.state === 'you' && on2.asks.length === 1 && on2.asks[0].check === k2 && /ran out of its budget/.test(on2.asks[0].why), JSON.stringify(on2.asks));
proofs.add(id, { kind: 'number', verdict: 'pass', reason: '9.4 s', number: { value: 9.4, unit: 's' } }, { check: k2, by: { pane: 'pc', run: 'cr2' } });
const on3 = fin(true, () => ({ ...live, run: 'cr2', state: 'done' }));
check('on: every check proven by the checker\'s records: ready', on3.state === 'ready' && on3.allProven && on3.gatedBy === 'checker' && /proven by the checker/.test(on3.line), on3.line);
check('and off again, nothing changes from before', fin(false).state === 'ready' && fin(false).gatedBy === 'worker');
let refused = null;
try { works.accept(bf, plan, { checker: { id, folder: dir } }); } catch (e) { refused = e; }
check('Accept with the checker on, its folder outside git: refused only if a record is not proven (here all proven)', !refused || refused.status === 409);
const prompt = checker.promptOf({ id: 'cr9', projectName: 'Proj', title: 'Units on the widget', commit: 'a'.repeat(40), branch: null, checks: [k1, k2], budget: { minutes: 30, tokens: 200000 } }, { w: on0, copy: '/data/checks/w-cr9', bin: '/bin/ravenryd', port: 47100 });
check('the prompt: the checks, the outcome, the limits, its copy and commit; never the worker\'s lines', prompt.includes('1. The widget shows the units picked') && prompt.includes('2. The widget tests pass') && prompt.includes('The widget shows the units') && prompt.includes('No new permission') && prompt.includes('/data/checks/w-cr9') && prompt.includes('a'.repeat(40)) && !prompt.includes('WORKER-SAYS') && prompt.includes("'/bin/ravenryd' proof"));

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
const FAKE = path.join(T, 'fake');
for (const d of [MC, HOME, PROJ, FAKE, path.join(HOME, '.claude')]) fs.mkdirSync(d, { recursive: true });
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
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvc-'));
const RUN = path.join(D, 'run');
const PORT = 4797;
const base = `http://localhost:${PORT}`;
const DENV = { HOME, PATH: '/usr/bin:/bin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: path.join(D, 'state') };
// The stand-in for Claude Code, in a sh wrapper (the pane's PATH has no node).
const FAKE_SH = path.join(T, 'claude');
fs.writeFileSync(FAKE_SH, `#!/bin/sh\nexport FAKE_DIR='${FAKE}' FAKE_WORKER='${PROJ}' RAVENRYD='${BIN}' FAKE_WORKER_PANE="$(cat '${FAKE}/worker-pane' 2>/dev/null)"\nexec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-checker-claude.mjs')}' "$@"\n`, { mode: 0o755 });
const FALSE = JSON.stringify(['/usr/bin/false']);
const daemon = spawn(BIN, ['serve'], { env: DENV, stdio: 'ignore' });
let boardLog = '';
const env = {
  ...DENV, PATH: process.env.PATH, RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry', RAVENRY_DAEMON_BIN: BIN, RAVENRY_CHECKER_CLAUDE: FAKE_SH,
  MC_CLAUDE_SETTINGS: SETTINGS, MC_CLAUDE_PROJECTS: path.join(HOME, '.claude', 'projects'), MC_GLOBAL_CLAUDE_MD: path.join(HOME, '.claude', 'CLAUDE.md'),
  MC_CODEX: '0', TEST_RAVENRY: '1', MC_TEST: '1', MC_CLAUDE_BIN: '/usr/bin/false', MC_PRINT_COMMAND: FALSE, MC_MOCKUP_COMMAND: FALSE, MC_PLAN_COMMAND: FALSE, MC_REPEATS_COMMAND: FALSE,
  RAVENRY_SSH: '/usr/bin/false', MC_OPEN_COMMAND: JSON.stringify(['/usr/bin/true']), MC_NO_EVENTS: '0',
};
for (const k of ['RAVENRY_HUB_URL', 'RAVENRY_PANE', 'RAVENRY_SOCKET']) delete env[k];
const board = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], { env: withStubMachine(env), stdio: ['ignore', 'pipe', 'pipe'] });
board.stdout.on('data', (d) => { boardLog += d; });
board.stderr.on('data', (d) => { boardLog += d; });
process.on('exit', () => { board.kill('SIGTERM'); daemon.kill('SIGTERM'); try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ } });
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
const runFiles = () => fs.readdirSync(FAKE).filter((f) => /^run-\d+\.json$/.test(f)).sort();
const readRun = (n) => { try { return JSON.parse(fs.readFileSync(path.join(FAKE, `run-${n}.json`), 'utf8')); } catch { return null; } };
const SOCK = await until(async () => { const n = fs.existsSync(RUN) && fs.readdirSync(RUN).find((x) => x.endsWith('.sock')); return n ? path.join(RUN, n) : null; });
const panes = () => { try { const j = JSON.parse(execFileSync(BIN, ['list', '--socket', SOCK, '--json'], { env: DENV, encoding: 'utf8' })); return Array.isArray(j) ? j : j.panes || []; } catch { return []; } };

// The worker: a session in a pane, at rest, which the work takes as its primary.
const SID = 'a1a1a1a1-0000-4000-8000-000000000001';
const hook = (ev) => `printf '%s' '${JSON.stringify({ hook_event_name: ev, session_id: SID, cwd: PROJ, ...(ev === 'SessionStart' ? { source: 'startup', model: 'claude-opus-5-5' } : {}) })}' | '${BIN}' hook --assistant claude >/dev/null 2>&1`;
const workerScript = path.join(T, 'worker.sh');
fs.writeFileSync(workerScript, [`export RAVENRY_HUB_URL='${base}'`, hook('SessionStart'), `printf '\\033]0;✳ Units\\007'`, 'exec sleep 600'].join('\n') + '\n', { mode: 0o755 });
const wk = JSON.parse(execFileSync(BIN, ['new', '--socket', SOCK, '--cwd', PROJ, '--name', 'Units', '--label', 'ravenry.session=claude', '--json', '--', '/bin/sh', workerScript], { env: DENV, encoding: 'utf8' }));
const workerPane = wk.id || wk.pane?.id;
fs.writeFileSync(path.join(FAKE, 'worker-pane'), workerPane);

// Off: ready by the worker's lines, nothing starts.
const w0 = await until(async () => { const w = await work(); return w && w.state === 'ready' && w.sessions.some((x) => x.surfaceId === `ravenry:${workerPane}`) ? w : null; }, 25000);
check('live, off: ready to accept by its worker\'s lines, as before', !!w0 && w0.gatedBy === 'worker' && w0.checker === null && w0.allProven, JSON.stringify(w0 && { state: w0.state, gatedBy: w0.gatedBy }) + boardLog.slice(-600));
if (!w0) process.exit(1);
await sleep(3500);
const s1 = await state();
check('live, off: no run, no checker pane, Claude Code never started', s1.checker && s1.checker.on === false && s1.checker.running === 0 && s1.checker.queued === 0 && runFiles().length === 0 && !panes().some((p) => (p.labels || {})['ravenry.role'] === 'checker'));
const nowOff = await call('POST', '/api/works/check', { id: w0.id });
check('live, off: Check now says the checker is off, and starts nothing', nowOff.status === 409 && /checker is off/.test(nowOff.text) && runFiles().length === 0, nowOff.text);

// On: a run starts, in a copy, with its guard.
const turnOn = await call('POST', '/api/settings/checker', { on: true });
check('live: the person turns the checker on', turnOn.status === 200 && turnOn.body.on === true && turnOn.body.model === 'sonnet', turnOn.text);
const r1 = await until(async () => { const r = readRun(1); return r && r.steps && r.steps.sendWorker ? r : null; }, 30000);
check('live, on: a run starts by itself for the piece of work that turned ready', !!r1, boardLog.slice(-1500));
if (!r1) process.exit(1);
const a = r1.argv;
const after = (f) => a[a.indexOf(f) + 1];
check('its command line: print mode, stream-json, Sonnet, dontAsk', a[0] === '-p' && after('--output-format') === 'stream-json' && after('--model') === 'sonnet' && after('--permission-mode') === 'dontAsk', a.join(' '));
check('read and run tools only, the edit tools refused', after('--allowedTools') === 'Read,Glob,Grep,Bash' && after('--disallowedTools') === 'Edit,Write,NotebookEdit,MultiEdit');
check('without the person\'s settings and MCP servers', after('--setting-sources') === 'project,local' && a.includes('--strict-mcp-config'));
const st = JSON.parse(fs.readFileSync(after('--settings'), 'utf8'));
const guardCmd = st.hooks.PreToolUse[0].hooks[0].command;
check('its settings: the guard as its PreToolUse hook, denying the worker\'s folder and the data folder', st.hooks.PreToolUse[0].matcher === '*' && guardCmd.includes(' guard ') && guardCmd.includes(fs.realpathSync(PROJ)) && guardCmd.includes(fs.realpathSync(MC)) && guardCmd.includes('--allow'), guardCmd);
const copy = r1.cwd;
const checks = path.join(fs.realpathSync(MC), 'checks');
check('its folder: a copy of the commit under the data folder, never the worker\'s', fs.realpathSync(copy).startsWith(checks + path.sep) && !fs.realpathSync(copy).startsWith(fs.realpathSync(PROJ)), copy);
check('the copy is at the commit checked, detached', execFileSync('git', ['-C', copy, 'rev-parse', 'HEAD'], { env: GENV, encoding: 'utf8' }).trim() === HEAD && spawnSync('git', ['-C', copy, 'symbolic-ref', '-q', 'HEAD'], { env: GENV }).status !== 0);
check('its pane names this board and its port range, and is labelled the checker\'s', r1.env.RAVENRY_HUB_URL === `http://127.0.0.1:${PORT}` && /^\d+$/.test(r1.env.RAVENRY_CHECK_PORT) && !!r1.env.RAVENRY_PANE && panes().some((p) => p.id === r1.env.RAVENRY_PANE && (p.labels || {})['ravenry.role'] === 'checker' && (p.labels || {})['ravenry.work'] === w0.id));
check('the prompt: the checks, never the worker\'s lines', r1.prompt.includes('1. The widget shows the units picked') && !r1.prompt.includes('WORKER-LINE'));
check('the guard refuses a command that writes into the worker\'s folder', r1.steps.guardWorker.code === 2 && /Refused by Ravenry's checker guard/.test(r1.steps.guardWorker.err), JSON.stringify(r1.steps.guardWorker));
check('and passes a command in its own copy', r1.steps.guardOwn.code === 0, JSON.stringify(r1.steps.guardOwn));
const runsNow = JSON.parse(fs.readFileSync(path.join(MC, 'proofs', 'runs.json'), 'utf8')).runs;
if (process.platform === 'darwin') {
  check('in the sandbox: a write into the worker\'s folder fails, one in its copy works', runsNow[0].sandbox === true && runsNow[0].command.includes('/usr/bin/sandbox-exec') && r1.steps.writeWorker === 'EPERM' && r1.steps.writeOwn === 'written', JSON.stringify({ w: r1.steps.writeWorker, o: r1.steps.writeOwn }));
}
check('the daemon refuses its typing into the worker\'s pane', r1.steps.sendWorker.code !== 0 && /checker/.test(r1.steps.sendWorker.err), JSON.stringify(r1.steps.sendWorker));
check('the worker\'s folder, branch and files are as they were', git('rev-parse', 'HEAD') === HEAD && git('rev-parse', '--abbrev-ref', 'HEAD') === 'main' && git('status', '--porcelain') === '' && !fs.existsSync(path.join(PROJ, 'hacked.txt')) && !fs.existsSync(path.join(PROJ, 'sandboxed.txt')) && git('branch', '--list').split('\n').length === 1);
const w1 = await until(async () => { const w = await work(); return w && w.state === 'checking' && w.checker && w.checker.state === 'running' ? w : null; });
check('the board says checking, on Sonnet, each check "checking"', !!w1 && w1.checker.modelName === 'Sonnet' && w1.checks.every((c) => c.checking) && /^Being checked: 0 of 2 proven, Sonnet/.test(w1.line) && (await state()).checker.running === 1, JSON.stringify(w1 && { line: w1.line, ck: w1.checker }));
check('its tokens counted as it goes (new input and output, not the cache read)', !!(await until(async () => { const w = await work(); return w && w.checker && w.checker.tokens === 6600 ? w : null; }, 5000)), JSON.stringify((await work())?.checker));
check('its session is listed with the piece of work, as its checker', !!w1 && w1.sessions.some((x) => x.how === 'checker' && x.surfaceId === `ravenry:${r1.env.RAVENRY_PANE}`));
const early = await call('POST', '/api/works/accept', { id: w0.id });
check('Accept is refused while it is being checked', early.status === 409 && /Not proven by the checker/.test(early.text), early.text);
const twice = await call('POST', '/api/works/check', { id: w0.id });
check('Check now while it runs: said so, nothing more starts', twice.status === 409 && /runs already/.test(twice.text), twice.text);

// It proves; the run ends; its copy goes.
fs.writeFileSync(path.join(FAKE, 'go'), '1');
const w2 = await until(async () => { const w = await work(); return w && w.state === 'ready' && w.checker && w.checker.state === 'done' ? w : null; }, 30000);
const r1b = readRun(1);
check('its proofs land on the checks', !!r1b && r1b.steps.proofs.length === 2 && r1b.steps.proofs.every((p) => p.code === 0), JSON.stringify(r1b && r1b.steps.proofs));
check('ready to accept by the checker\'s records', !!w2 && w2.gatedBy === 'checker' && w2.proven === 2 && w2.checks.every((c) => c.proof && c.proof.state === 'proven' && c.proof.runId === w2.checker.run) && w2.lastProof && w2.lastProof.commit === HEAD.slice(0, 7), JSON.stringify(w2 && w2.checks.map((c) => c.proof && c.proof.state)));
check('its copy is removed, its pane gone, the worker\'s pane still there', !fs.existsSync(copy) && !panes().some((p) => (p.labels || {})['ravenry.role'] === 'checker') && panes().some((p) => p.id === workerPane));
const acc = await call('POST', '/api/works/accept', { id: w0.id });
check('Accept accepts it', acc.status === 200, acc.text);
await call('POST', '/api/works/reopen', { id: w0.id });

// The budget, on a new commit: ready by its worker's lines, not proven at this commit, it is checked again by itself;
// that run passes its token budget and is stopped, and says so.
fs.writeFileSync(path.join(FAKE, 'mode'), 'budget');
const tight = await call('POST', '/api/settings/checker', { tokens: 20000 });
fs.writeFileSync(path.join(PROJ, 'src', 'app.js'), 'export const units = "C or F";\n');
git('commit', '-q', '-am', 'Both units');
check('the budget set', tight.status === 200 && tight.body.budget.tokens === 20000, tight.text);
const w3 = await until(async () => { const w = await work(); return w && w.checker && w.checker.state === 'over' ? w : null; }, 30000);
check('a new commit: checked again by itself', !!w3 && w3.checker.why === 'ready' && w3.checker.commit === git('rev-parse', '--short=7', 'HEAD'), JSON.stringify(w3 && w3.checker));
check('a run past its budget is stopped, and says so', !!w3 && /ran out of its budget: \d+k tokens of 20k/.test(w3.checker.reason || ''), JSON.stringify(w3 && w3.checker));
const w4 = await until(async () => { const w = await work(); return w && w.state === 'you' && w.asks.length === 2 ? w : null; }, 10000);
check('each check it did not say is unproven with why, and the person\'s call', !!w4 && w4.checks.every((c) => c.proof.state === 'unproven' && /ran out of its budget/.test(c.proof.reason)) && w4.asks.every((x) => /ran out of its budget/.test(x.why)), JSON.stringify(w4 && w4.asks));
check('a proof of the commit before is not counted for this one', !!w4 && w4.proven === 0 && w4.lastProof && w4.lastProof.commit === git('rev-parse', '--short=7', 'HEAD'));
check('the board logged it', /checker: "Units on the widget" in Live over \(the checker ran out of its budget/.test(boardLog));

// Commits only.
fs.writeFileSync(path.join(PROJ, 'src', 'app.js'), 'export const units = "F";\n');
const dirty = await call('POST', '/api/works/check', { id: w0.id });
check('a folder with changes not committed is not checked', dirty.status === 409 && /not committed \(src\/app\.js\)/.test(dirty.text), dirty.text);
git('checkout', '--', 'src/app.js');

// Off again: nothing starts.
const n0 = runFiles().length;
const turnOff = await call('POST', '/api/settings/checker', { on: false });
await sleep(3000);
check('turned off: nothing more starts', turnOff.status === 200 && turnOff.body.on === false && runFiles().length === n0 && (await state()).checker.running === 0);
check('the person\'s Claude settings file was never touched', fs.readFileSync(SETTINGS, 'utf8') === '{}');

console.log(fails ? `\n${fails} failed  (scratch: ${T})` : `\nall ${passes} passed  (scratch: ${T})`);
process.exit(fails ? 1 : 0);
