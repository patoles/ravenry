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
// - back to the worker (step 5): the worker, a Claude Code stand-in at its
//   prompt (tools/fake-desk-claude.mjs) that logs what is typed into it,
//   commits; the checker fails check 1 and proves check 2; the failure line
//   (the check, what the checker saw, the proof and `ravenry proof show`) is
//   typed at the worker's prompt, round 1 then 2 of 2, each after its next
//   commit, into its own session only; the worker reads the proof whole from
//   its pane, another pane may not; after round 2 the new failure is not
//   typed, it is the person's call; Send back again with a note and Add a
//   note for it are typed; Not a real failure makes it ready, the checker's
//   verdict kept, the worker told; Accept accepts;
// - Checker off: the person's Not right is recorded and shown, nothing typed;
//   Send it back types it and the work is sent back; then nothing starts.
//
// Without a board, on crafted records (server/sendback.mjs): off nothing is
// typed; a failure from before the checker was turned on is not sent; round
// 1 and 2 typed, the same failure never twice, nothing while a run goes; the
// call after round 2; the person's rounds (while one or a note is being
// typed, the Desk keeps what it showed, never "not typed yet" or "typed once
// its prompt is free"); the rounds end once nothing
// fails; the person's Not right goes at once; Drop this check (it no longer
// counts, its failure no longer goes back) and bringing it back.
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

// ------------------------------------------------------------ back to the worker (step 5), on crafted records
const sendback = await import('../server/sendback.mjs');
const told = [];
// `held`: the worker's typing held open (holdTell), to look at the Desk while a line is being typed.
let held = null;
const holdTell = () => { let open; held = new Promise((r) => { open = r; }); return () => { held = null; open(); }; };
sendback.init({ tell: async (wid, text) => { told.push({ wid, text }); if (held) await held; return { ok: true, surfaceId: 'ravenry:pworker', delivered: 'now' }; }, headOf: () => null });
const finB = (on, cv = null) => works.finish(works.build([proj]), [], { checker: { on, viewOf: () => cv }, back: (wid, cs) => sendback.viewOf(wid, cs) }).find((w) => w.id === id);
const doneRun = (run) => ({ run, state: 'done', modelName: 'Sonnet', minutes: 3, checks: [k1, k2], ahead: 0 });
const failK1 = (run, why = 'Step 3 of 3: no Settings row') => proofs.add(id, { kind: 'flow', verdict: 'fail', reason: why, flow: { steps: [{ text: 'Open', ok: true }, { text: 'Tap Settings', ok: false, saw: 'no Settings row' }] }, exit: 1 }, { check: k1, by: { pane: 'pc', run } });
gates.forgetAccept(bf, plan);
const before = new Date(Date.now() - 2000).toISOString();
const f1 = failK1('cr3');
let wb = finB(false);
await sendback.tick([wb], { on: false, onSince: before });
check('back, off: a failure is recorded and shown, nothing is typed into the worker', told.length === 0 && wb.back === null && wb.checks[0].proof.state === 'failed');
await sendback.tick([finB(true, doneRun('cr3'))], { on: true, onSince: new Date(Date.now() + 60000).toISOString() });
check('back, on: a failure said before the checker was turned on is not sent by itself', told.length === 0);
await sendback.tick([finB(true, doneRun('cr3'))], { on: true, onSince: before });
check('back, round 1: the failure line typed into the worker: the check, what the checker saw, its proof and how to read it', told.length === 1 && told[0].wid === id && told[0].text.includes('"The widget shows the units picked": Step 3 of 3: no Settings row') && told[0].text.includes(`(proof ${f1.id}: ravenry proof show ${f1.id})`) && /Fix it, commit, and say done: the checker then runs every check again\. Round 1 of 2\.$/.test(told[0].text), told[0] && told[0].text);
wb = finB(true, doneRun('cr3'));
check('back, round 1: the work is sent back, round 1 of 2, on its failed check too', wb.state === 'back' && wb.back.round === 1 && wb.back.of === 2 && wb.back.typed && wb.back.failed === 1 && wb.checks[0].back && wb.checks[0].back.round === 1 && !wb.checks[1].back && /^1 failed: back to its worker at \d\d:\d\d, round 1 of 2$/.test(wb.line), JSON.stringify({ s: wb.state, l: wb.line, b: wb.back }));
await sendback.tick([wb], { on: true, onSince: before });
check('back: the same failure is never sent twice', told.length === 1);
const f2 = failK1('cr4', 'Step 3 of 3 again: no Settings row');
await sendback.tick([finB(true, { ...doneRun('cr4'), state: 'running' })], { on: true, onSince: before });
check('back: while its checker runs, nothing goes back', told.length === 1);
await sendback.tick([finB(true, doneRun('cr4'))], { on: true, onSince: before });
check('back, round 2: a new failure after the rerun goes back, round 2 of 2', told.length === 2 && told[1].text.includes(f2.id) && /Round 2 of 2\.$/.test(told[1].text), told[1] && told[1].text);
const f3 = failK1('cr5', 'Still no Settings row');
await sendback.tick([finB(true, doneRun('cr5'))], { on: true, onSince: before });
wb = finB(true, doneRun('cr5'));
check('back, after the last round: nothing typed, the person\'s call with the check and its rounds', told.length === 2 && wb.state === 'you' && wb.back.calls.length === 1 && wb.back.calls[0].check === k1 && wb.back.calls[0].rounds === 2 && wb.back.calls[0].proof === f3.id && wb.checks[0].call === true && wb.line === 'Waiting on you: failed after 2 rounds: The widget shows the units picked', JSON.stringify({ s: wb.state, l: wb.line, c: wb.back && wb.back.calls }));
let release = holdTell();
const againP = sendback.sendAgain(wb, k1, { note: 'The row is under Advanced' });
await new Promise((r) => setImmediate(r));
const midR = finB(true, doneRun('cr5'));
check('back: while the person\'s round is being typed, the Desk keeps the call, never "not typed into its worker yet"', midR.state === 'you' && midR.back.calls.length === 1 && midR.back.round === 2 && !/not typed/.test(midR.line), JSON.stringify({ s: midR.state, l: midR.line, b: midR.back && { r: midR.back.round, c: midR.back.calls.length } }));
release();
const again = await againP;
wb = finB(true, doneRun('cr5'));
check('back: the person sends it back again with a note: typed, round 3 sent by the person, the call gone', told.length === 3 && told[2].text.startsWith('The person sends this failed check back to you') && told[2].text.includes('The person adds: The row is under Advanced.') && /Round 3, sent by the person\.$/.test(told[2].text) && again.n === 3 && wb.state === 'back' && wb.back.calls.length === 0 && wb.back.by === 'person', told[2] && told[2].text);
release = holdTell();
const noteP = sendback.addNote(wb, k1, 'Look at the menu file');
await new Promise((r) => setImmediate(r));
const midN = finB(true, doneRun('cr5'));
check('back: a note being typed is not shown as kept for later ("typed once its prompt is free")', told.length === 4 && midN.checks[0].back.notes.length === 0, JSON.stringify(midN.checks[0].back.notes));
release();
await noteP;
check('back: a note the person adds is typed into the worker that has it', told.length === 4 && told[3].text === 'A note from the person on the failed check "The widget shows the units picked": Look at the menu file' && finB(true, doneRun('cr5')).checks[0].back.notes.length === 1 && finB(true, doneRun('cr5')).checks[0].back.notes[0].typed === true);
proofs.prove(id, k1, { verdict: 'proven', note: 'The flow taps the old menu', override: true });
wb = finB(true, doneRun('cr5'));
check('back: Not a real failure is the person\'s word on the record, the checker\'s verdict kept: the check proven, ready', wb.checks[0].proof.state === 'proven' && wb.checks[0].proof.person.override === true && wb.checks[0].proof.checker.verdict === 'failed' && wb.state === 'ready', JSON.stringify({ s: wb.state, p: wb.checks[0].proof }));
check('back: no check fails, its rounds no longer shown, before the next tick ends them', wb.back === null, JSON.stringify(wb.back));
await sendback.tick([wb], { on: true, onSince: before });
wb = finB(true, doneRun('cr5'));
check('back: once no check fails, the rounds end', wb.back === null && sendback.rounds(id).every((r) => r.series === 1));
proofs.prove(id, k2, { verdict: 'failed', note: 'The tests list is empty' });
await sendback.tick([finB(true, { ...doneRun('cr5'), state: 'running' })], { on: true, onSince: before });
check('back: the person\'s Not right with the checker on goes back at once, as round 1 of the new rounds', told.length === 5 && told[4].text.startsWith('The person says this check is not right: "The widget tests pass, before and after": The tests list is empty') && /Round 1 of 2\.$/.test(told[4].text), told[4] && told[4].text);
gates.dropCheck(bf, plan, k2, { by: 'board' });
wb = finB(true, doneRun('cr5'));
check('Drop this check: it stays listed as dropped and no longer counts', wb.checks[1].state === 'dropped' && wb.checks[1].dropped && wb.total === 1 && wb.proven === 1 && wb.allProven && finB(false).total === 1, JSON.stringify({ t: wb.total, p: wb.proven, c: wb.checks[1].state }));
await sendback.tick([wb], { on: true, onSince: before });
check('a dropped check\'s failure no longer goes back, and its rounds end', told.length === 5 && finB(true, doneRun('cr5')).back === null);
gates.keepCheck(bf, plan, k2);
check('a dropped check brought back counts again', finB(false).total === 2);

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

// The worker: a session in a pane, at rest, which the work takes as its primary: a Claude Code stand-in at its
// prompt (tools/fake-desk-claude.mjs) that logs each line typed into it. A line naming `ravenry proof show` makes it
// run that command from its pane, as a worker would, on the last proof id it was given.
const SID = 'a1a1a1a1-0000-4000-8000-000000000001';
const hook = (ev) => `printf '%s' '${JSON.stringify({ hook_event_name: ev, session_id: SID, cwd: PROJ, ...(ev === 'SessionStart' ? { source: 'startup', model: 'claude-opus-5-5' } : {}) })}' | '${BIN}' hook --assistant claude >/dev/null 2>&1`;
const WLOG = path.join(T, 'worker.log');
const WSTATE = path.join(T, 'worker.json');
fs.writeFileSync(WLOG, '');
fs.writeFileSync(WSTATE, JSON.stringify({ said: 'The units are in.', run: { when: 'ravenry proof show pf', argv: ['/bin/sh', '-c', `id=$(grep -o 'ravenry proof show pf[0-9a-z]*' '${WLOG}' | tail -1 | sed 's/.* //'); '${BIN}' proof show "$id"`] } }));
const workerScript = path.join(T, 'worker.sh');
fs.writeFileSync(workerScript, [`export RAVENRY_HUB_URL='${base}'`, hook('SessionStart'), `printf '\\033]0;✳ Units\\007'`, `exec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-desk-claude.mjs')}' '${WSTATE}' '${WLOG}'`].join('\n') + '\n', { mode: 0o755 });
const typedIn = () => fs.readFileSync(WLOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const submitted = () => typedIn().filter((x) => 'submitted' in x).map((x) => x.submitted);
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

// ------------------------------------------------------------ back to the worker (step 5), live
// The checker fails check 1 (a driven flow stopped at its third step) and proves check 2. Each run's failure goes
// back to the worker's session, typed at its prompt, round 1 then 2 of 2; the worker reads the proof with `ravenry
// proof show`; after the second round the failure is the person's call, nothing typed; the person's answers.
await call('POST', '/api/settings/checker', { tokens: 200000 });
fs.writeFileSync(path.join(FAKE, 'mode'), 'prove');
fs.writeFileSync(path.join(FAKE, 'fail'), '1');
let commits = 0;
const workerCommits = () => { commits++; fs.writeFileSync(path.join(PROJ, 'src', 'app.js'), `export const units = "C"; // fix ${commits}\n`); git('commit', '-q', '-am', `Fix ${commits}`); return git('rev-parse', 'HEAD'); };
const nRuns = runFiles().length;
const c1 = workerCommits();
const wr1 = await until(async () => { const w = await work(); return w && w.state === 'back' && w.back && w.back.round === 1 && w.back.typed ? w : null; }, 40000);
const line1 = submitted().find((x) => x.startsWith('The checker failed')) || '';
const pf1 = (line1.match(/ravenry proof show (pf[0-9a-z]+)/) || [])[1];
check('live, round 1: the worker said done on a new commit, the checker ran every check again', runFiles().length === nRuns + 1 && (readRun(nRuns + 1) || {}).steps?.proofs?.length === 2, JSON.stringify(readRun(nRuns + 1)?.steps?.proofs));
check('live, round 1: the failure line is typed at the worker\'s prompt: the check, what the checker saw, its proof and how to read it', !!pf1 && line1.includes('"The widget shows the units picked": Step 3 of 3') && line1.includes('no Settings row') && /Round 1 of 2\.$/.test(line1) && submitted().filter((x) => /^The (checker|person)/.test(x)).length === 1, JSON.stringify(typedIn()));
check('live, round 1: sent back, round 1 of 2, the check that held proven', !!wr1 && /^1 failed: back to its worker at \d\d:\d\d, round 1 of 2$/.test(wr1.line) && wr1.checks[0].state === 'failed' && wr1.checks[0].back.round === 1 && wr1.checks[1].state === 'proven' && wr1.back.commit === c1.slice(0, 7), JSON.stringify(wr1 && { l: wr1.line, b: wr1.back }) + boardLog.slice(-800));
check('live: typed into the worker\'s own session, nothing else', /sendback: "Units on the widget" in Live: round 1 typed into its worker ravenry:/.test(boardLog) && [...boardLog.matchAll(/typed into its worker (\S+)/g)].every((m) => m[1] === `ravenry:${workerPane}`), boardLog.match(/sendback:.*$/gm)?.join(' | '));
const ran = await until(async () => typedIn().find((x) => 'ran' in x) || null, 15000);
check('live: the worker reads the proof whole from its pane (ravenry proof show)', !!ran && ran.ran === 0 && ran.out.includes(`${pf1}: check 1 "The widget shows the units picked"`) && ran.out.includes('step 3 FAILED: Tap Settings (saw: no Settings row)') && /output: \S+\.log/.test(ran.out) && ran.out.includes('exit 1, 4.2 s'), JSON.stringify(ran));
const stray = path.join(T, 'stray-show.out');
execFileSync(BIN, ['new', '--socket', SOCK, '--cwd', T, '--name', 'stray', '--json', '--', '/bin/sh', '-c', `RAVENRY_HUB_URL='${base}' '${BIN}' proof show ${pf1} > '${stray}' 2>&1; echo "EXIT $?" >> '${stray}'; exec sleep 600`], { env: DENV });
const strayOut = await until(async () => { const t = fs.existsSync(stray) ? fs.readFileSync(stray, 'utf8') : ''; return /EXIT/.test(t) ? t : null; }, 15000);
check('live: another pane may not read the proof', !!strayOut && /Only the sessions of its piece of work/.test(strayOut) && !/EXIT 0/.test(strayOut), strayOut);
const asPerson = await call('GET', `/api/works/proof/show?id=${pf1}`);
check('live: the person reads it from outside every pane', asPerson.status === 200 && asPerson.body.record.verdict === 'failed' && asPerson.body.n === 1, asPerson.text.slice(0, 300));

// Round 2, then the person's call.
const c2 = workerCommits();
const wr2 = await until(async () => { const w = await work(); return w && w.state === 'back' && w.back && w.back.round === 2 && w.back.typed ? w : null; }, 40000);
const line2 = submitted().filter((x) => x.startsWith('The checker failed'))[1] || '';
check('live, round 2: fixed and done again, every check ran again and the new failure went back, round 2 of 2', !!wr2 && /Round 2 of 2\.$/.test(line2) && !line2.includes(pf1) && wr2.back.commit === c2.slice(0, 7), line2);
const typed2 = submitted().length;
workerCommits();
const wc = await until(async () => { const w = await work(); return w && w.state === 'you' && w.back && w.back.calls.length === 1 ? w : null; }, 40000);
await sleep(2500);
check('live, after round 2: the new failure is not typed, it is the person\'s call', !!wc && submitted().length === typed2 && wc.line === 'Waiting on you: failed after 2 rounds: The widget shows the units picked' && wc.checks[0].call === true, JSON.stringify(wc && { l: wc.line, b: wc.back }));
const sendAgainR = await call('POST', '/api/works/back', { id: w0.id, check: wc.checks[0].key, act: 'send', note: 'The row is under Advanced' });
const line3 = await until(async () => submitted().find((x) => x.startsWith('The person sends')) || null, 10000);
const wr3 = await until(async () => { const w = await work(); return w && w.state === 'back' ? w : null; }, 10000) || {};
// The worker reads that proof too (its stand-in runs `ravenry proof show` and draws its prompt again after).
await until(async () => typedIn().filter((x) => 'ran' in x).length >= 3 || null, 20000);
check('live: Send back again with a note: typed into the worker, round 3 sent by the person', sendAgainR.status === 200 && sendAgainR.body.round === 3 && sendAgainR.body.typed && !!line3 && line3.includes('The person adds: The row is under Advanced.') && /Round 3, sent by the person\.$/.test(line3) && wr3.state === 'back', sendAgainR.text + ' ' + line3);
const noteR = await call('POST', '/api/works/back', { id: w0.id, check: wc.checks[0].key, act: 'note', note: 'The menu file is src/menu.js' });
check('live: Add a note for it: typed into the worker', noteR.status === 200 && noteR.body.typed && submitted().some((x) => x === 'A note from the person on the failed check "The widget shows the units picked": The menu file is src/menu.js'), noteR.text);
const typed3 = submitted().length;
workerCommits();
const wc2 = await until(async () => { const w = await work(); return w && w.state === 'you' && w.back && w.back.calls.length === 1 ? w : null; }, 40000);
check('live: the rerun after the person\'s round fails again: the person\'s call again, nothing typed', !!wc2 && submitted().length === typed3, JSON.stringify(wc2 && wc2.back));
const realR = await call('POST', '/api/works/back', { id: w0.id, check: wc2.checks[0].key, act: 'override', note: 'The flow taps the old menu' });
const wok = await until(async () => { const w = await work(); return w && w.state === 'ready' ? w : null; }, 15000);
check('live: Not a real failure: the person\'s word, the checker\'s verdict kept, the worker told, ready to accept', realR.status === 200 && realR.body.told && !!wok && wok.checks[0].proof.person.override && wok.checks[0].proof.checker.verdict === 'failed' && wok.back === null && submitted().some((x) => x === 'The person says the failure of "The widget shows the units picked" is not a real failure: leave it as it is.'), realR.text + JSON.stringify(wok && wok.back));
const acc5 = await call('POST', '/api/works/accept', { id: w0.id });
check('live: only proven work is accepted, and this one is', acc5.status === 200, acc5.text);
await call('POST', '/api/works/reopen', { id: w0.id });

// Checker off: the person's Not right is recorded and shown, not typed; Send it back types it.
fs.writeFileSync(path.join(FAKE, 'fail'), '');
await call('POST', '/api/settings/checker', { on: false });
const typedOff = submitted().length;
const wOff = await work();
const nr = await call('POST', '/api/works/prove', { id: w0.id, check: wOff.checks[1].key, verdict: 'failed', note: 'The test list prints nothing' });
await sleep(3500);
const wOff2 = await work();
check('live, off: Not right is recorded and shown, nothing typed into the worker', nr.status === 200 && submitted().length === typedOff && wOff2.checks[1].proof.state === 'failed' && wOff2.back === null, JSON.stringify(wOff2 && wOff2.back));
const sendIt = await call('POST', '/api/works/back', { id: w0.id, check: wOff.checks[1].key, act: 'send' });
const lineOff = await until(async () => submitted().find((x) => x.startsWith('The person says this check is not right')) || null, 10000);
const wOff3 = await until(async () => { const w = await work(); return w && w.state === 'back' ? w : null; }, 10000);
check('live, off: Send it back types it into the worker, and the work is sent back', sendIt.status === 200 && !!lineOff && lineOff.includes('"The widget tests pass, before and after": The test list prints nothing') && !!wOff3, sendIt.text + ' ' + lineOff);

// Off: nothing starts.
const n0 = runFiles().length;
const turnOff = await call('POST', '/api/settings/checker', { on: false });
await sleep(3000);
check('turned off: nothing more starts', turnOff.status === 200 && turnOff.body.on === false && runFiles().length === n0 && (await state()).checker.running === 0);
check('the person\'s Claude settings file was never touched', fs.readFileSync(SETTINGS, 'utf8') === '{}');

console.log(fails ? `\n${fails} failed  (scratch: ${T})` : `\nall ${passes} passed  (scratch: ${T})`);
process.exit(fails ? 1 : 0);
