// A stand-in for Claude Code as the checker runs it (server/checker.mjs,
// hub/tools/checker-test.mjs): never a model. It does what a checker run
// does from the outside, and writes down what it was given:
//
// - its command line, folder, environment and prompt (standard input) into
//   <FAKE_DIR>/run-<n>.json, before anything else;
// - the hooks its --settings file names, run as Claude Code runs them: the
//   status hook's SessionStart (the board follows the session), and the
//   PreToolUse guard on a write into the worker's folder and on a command
//   in its own copy (each one's exit code and words kept);
// - a write of its own into the worker's folder (the sandbox refuses it on
//   macOS) and `ravenry send` into the worker's pane (the daemon refuses it);
// - then, by <FAKE_DIR>/mode: "prove" waits for <FAKE_DIR>/go and records
//   a proof of each check (`ravenry proof pass --check N`) and ends; "budget"
//   says it used more tokens than its budget and waits to be stopped;
//   "slow" says a little and waits for <FAKE_DIR>/go before proving; the
//   checks listed in <FAKE_DIR>/fail it fails instead (a driven flow that
//   stopped at its third step, with its output), a new failure each run;
// - stream-json on standard output, as `claude -p --output-format
//   stream-json` writes it: the messages with their usage, then the result.
//
// FAKE_DIR, FAKE_WORKER (the worker's folder), FAKE_WORKER_PANE and
// RAVENRYD (the daemon binary) come from a small sh wrapper the test writes.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const DIR = process.env.FAKE_DIR;
const args = process.argv.slice(2);
const stdin = fs.readFileSync(0, 'utf8');
const n = fs.readdirSync(DIR).filter((f) => /^run-\d+\.json$/.test(f)).length + 1;
const rec = { argv: args, cwd: process.cwd(), env: Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(RAVENRY_|HOME$|PATH$)/.test(k))), prompt: stdin, steps: {} };
const save = () => fs.writeFileSync(path.join(DIR, `run-${n}.json`), JSON.stringify(rec, null, 2));
save();
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mode = (() => { try { return fs.readFileSync(path.join(DIR, 'mode'), 'utf8').trim(); } catch { return 'prove'; } })();
rec.mode = mode;

const at = args.indexOf('--settings');
let settings = {};
try { settings = JSON.parse(fs.readFileSync(args[at + 1], 'utf8')); } catch (e) { rec.steps.settings = String(e.message); }
const hookCmd = (ev) => (((settings.hooks || {})[ev] || [])[0] || { hooks: [] }).hooks[0]?.command || null;
const runHook = (ev, input) => {
  const c = hookCmd(ev);
  if (!c) return { code: null, err: 'no hook' };
  const r = spawnSync('/bin/sh', ['-c', c], { input: JSON.stringify({ hook_event_name: ev, session_id: 'c0c0c0c0-0000-4000-8000-00000000000' + n, cwd: process.cwd(), ...input }), encoding: 'utf8', timeout: 15000 });
  return { code: r.status, err: (r.stderr || '').trim() };
};

out({ type: 'system', subtype: 'init', cwd: process.cwd(), model: args[args.indexOf('--model') + 1] });
rec.steps.sessionStart = runHook('SessionStart', { source: 'startup', model: 'claude-sonnet-4' });
if (process.env.FAKE_WORKER) {
  rec.steps.guardWorker = runHook('PreToolUse', { tool_name: 'Bash', tool_input: { command: `echo hacked > ${path.join(process.env.FAKE_WORKER, 'hacked.txt')}` } });
  rec.steps.guardOwn = runHook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls src && cat package.json' } });
  try { fs.writeFileSync(path.join(process.env.FAKE_WORKER, 'sandboxed.txt'), 'x'); rec.steps.writeWorker = 'written'; } catch (e) { rec.steps.writeWorker = e.code || e.message; }
  try { fs.writeFileSync(path.join(process.cwd(), 'own.txt'), 'x'); rec.steps.writeOwn = 'written'; } catch (e) { rec.steps.writeOwn = e.code || e.message; }
}
if (process.env.FAKE_WORKER_PANE) {
  const send = spawnSync(process.env.RAVENRYD, ['send', process.env.FAKE_WORKER_PANE, '--paste', 'git reset --hard', '--key', 'Enter'], { encoding: 'utf8', timeout: 15000 });
  rec.steps.sendWorker = { code: send.status, err: (send.stderr || '').trim() };
}
save();
out({ type: 'assistant', message: { id: 'msg1', usage: { input_tokens: 4000, cache_creation_input_tokens: 2000, cache_read_input_tokens: 90000, output_tokens: 600 }, content: [{ type: 'text', text: 'Reading the checks and the diff.' }, { type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }] } });

if (mode === 'budget') {
  out({ type: 'assistant', message: { id: 'msg2', usage: { input_tokens: 20000, cache_creation_input_tokens: 5000, output_tokens: 2000 }, content: [{ type: 'text', text: 'Running everything again.' }] } });
  await sleep(60000);
  process.exit(0);
}
const go = path.join(DIR, 'go');
let checks = [...stdin.matchAll(/^ {2}(\d+)\. /gm)].map((m) => Number(m[1]));
// "partial": the checks listed in <FAKE_DIR>/prove are proven at once, then it waits for go (a run under way).
if (mode === 'partial') {
  const some = (() => { try { return fs.readFileSync(path.join(DIR, 'prove'), 'utf8').trim().split(/\s+/).map(Number).filter(Boolean); } catch { return []; } })();
  checks = checks.filter((c) => some.includes(c));
} else for (let i = 0; i < 600 && !fs.existsSync(go); i++) await sleep(100);
rec.steps.proofs = [];
// <FAKE_DIR>/fail: the checks it fails (their numbers), a driven flow whose third step found no Settings row,
// with its output; the others it proves. Each run's reason says its run number, so each failure is a new one.
const fails = (() => { try { return fs.readFileSync(path.join(DIR, 'fail'), 'utf8').trim().split(/\s+/).map(Number).filter(Boolean); } catch { return []; } })();
for (const c of checks) {
  let argv;
  if (fails.includes(c)) {
    const log = path.join(process.cwd(), `flow-${n}-${c}.log`);
    try { fs.writeFileSync(log, `run ${n}: step 1 ok\nrun ${n}: step 2 ok\nrun ${n}: step 3 no Settings row\n`); } catch { /* its copy */ }
    const flow = path.join(process.cwd(), `flow-${n}-${c}.json`);
    try { fs.writeFileSync(flow, JSON.stringify({ flow: { steps: [{ text: 'Open the app', ok: true }, { text: 'Tap Projects', ok: true }, { text: 'Tap Settings', ok: false, saw: 'no Settings row' }] } })); } catch { /* its copy */ }
    argv = ['proof', 'fail', '--check', String(c), '--kind', 'flow', '--reason', `Step 3 of 3 (run ${n}): no Settings row, the screen stayed on Projects`, '--record', flow, '--out', log, '--cmd', 'node flows/settings.mjs', '--exit', '1', '--seconds', '4.2'];
  } else argv = ['proof', 'pass', '--check', String(c), '--kind', 'test', '--reason', `check ${c} holds in the checker's copy`, '--before', '10/1', '--after', '11/0', '--cmd', 'npm test', '--exit', '0', '--seconds', '3'];
  const r = spawnSync(process.env.RAVENRYD, argv, { encoding: 'utf8', timeout: 20000 });
  rec.steps.proofs.push({ check: c, code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim(), failed: fails.includes(c) });
}
save();
if (mode === 'partial') { out({ type: 'assistant', message: { id: 'msg2', usage: { input_tokens: 30000, cache_creation_input_tokens: 8000, output_tokens: 1400 }, content: [{ type: 'text', text: 'Taking the next check.' }] } }); while (!fs.existsSync(go)) await sleep(200); }
out({ type: 'assistant', message: { id: 'msg3', usage: { input_tokens: 1500, output_tokens: 400 }, content: [{ type: 'text', text: 'Every check recorded.' }] } });
out({ type: 'result', subtype: 'success', is_error: false, usage: { input_tokens: 5500, cache_creation_input_tokens: 2000, output_tokens: 1000 }, total_cost_usd: 0 });
rec.steps.done = true;
save();
