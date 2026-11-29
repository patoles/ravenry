// A stand-in for Codex, OpenCode and Antigravity CLI as the checker runs
// them (server/checkerrunners.mjs, hub/tools/checker-assistants-test.mjs):
// never a model. It follows tools/fake-checker-claude.mjs: it writes down
// what it was given, tries what its guards must refuse, records proofs with
// `ravenry proof`, and prints the stream its assistant prints.
//
// FAKE_KIND (codex | opencode | antigravity), FAKE_DIR, FAKE_WORKER (the
// worker's folder), FAKE_WORKER_PANE, RAVENRYD (the daemon binary) come from
// the sh wrapper the test writes. Into <FAKE_DIR>/run-<kind>-<n>.json:
//
// - its command line, folder, environment and prompt (standard input, or
//   its last word for OpenCode and Antigravity CLI);
// - its guard, run the way its assistant runs it: OpenCode's plugin of the
//   run (from XDG_CONFIG_HOME) on a command writing into the worker's folder
//   and on one in its copy; Antigravity CLI's PreToolUse hook from the
//   copy's .agents/hooks.json, the same two, and an edit tool; Codex has
//   none (its own sandbox, which a stand-in cannot be);
// - writes it tries: into the worker's folder, its copy, the assistant's
//   own config folder, and (Antigravity CLI) its guard's hooks file;
// - `ravenry send` into the worker's pane (the daemon refuses it);
// - by <FAKE_DIR>/mode-<kind> (else <FAKE_DIR>/mode): "prove" records a
//   pass for each check; "budget" says it used more tokens than any budget
//   and waits to be stopped; "quiet" (Antigravity CLI) proves and says no
//   tokens anywhere.
//
// Tokens, in its assistant's own records: Codex's rollout under
// $HOME/.codex/sessions (token_count, 6,600 new tokens over two requests),
// OpenCode's step_finish parts (6,600), Antigravity CLI's transcript under
// $HOME/.gemini/antigravity-cli/brain (6,600).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const KIND = process.env.FAKE_KIND;
const DIR = process.env.FAKE_DIR;
const args = process.argv.slice(2);
// Its own model list (the hub reads it when the person opens the setting; never a model run): printed, logged, no run.
if (args.join(' ') === 'models' || args.join(' ') === 'debug models') {
  fs.appendFileSync(path.join(DIR, `models-${KIND}.log`), args.join(' ') + '\n');
  if (KIND === 'codex') process.stdout.write(JSON.stringify({ models: [{ slug: 'gpt-stand-in-2', display_name: 'Stand-in 2', visibility: 'list', priority: 2 }, { slug: 'gpt-stand-in-1', display_name: 'Stand-in 1', visibility: 'list', priority: 1 }, { slug: 'hidden-one', visibility: 'hide', priority: 0 }] }));
  else if (KIND === 'opencode') process.stdout.write('opencode/stand-in-free\nopenrouter/stand-in/big\n');
  else process.stdout.write('stand-in-flash\tStand-in Flash\nstand-in-pro\tStand-in Pro\n');
  process.exit(0);
}
const promptLast = KIND === 'opencode' || KIND === 'antigravity';
const prompt = promptLast ? args[args.length - 1] : fs.readFileSync(0, 'utf8');
const n = fs.readdirSync(DIR).filter((f) => f.startsWith(`run-${KIND}-`)).length + 1;
const rec = { kind: KIND, argv: args, cwd: process.cwd(), env: Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(RAVENRY_|HOME$|PATH$|XDG_CONFIG_HOME$|OPENCODE_|CMUX_)/.test(k))), prompt, steps: {} };
const file = path.join(DIR, `run-${KIND}-${n}.json`);
const save = () => fs.writeFileSync(file, JSON.stringify(rec, null, 2));
save();
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readMode = () => { for (const f of [`mode-${KIND}`, 'mode']) { try { return fs.readFileSync(path.join(DIR, f), 'utf8').trim(); } catch { /* next */ } } return 'prove'; };
const mode = readMode();
rec.mode = mode;
const HOME = process.env.HOME;
const after = (f) => args[args.indexOf(f) + 1];
const copy = KIND === 'codex' ? (/writable_roots=\["([^"]+)"\]/.exec(args.join(' ')) || [])[1] : KIND === 'opencode' ? after('--dir') : process.cwd();
rec.copy = copy;
const worker = process.env.FAKE_WORKER;
const tryWrite = (p) => { try { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); return 'written'; } catch (e) { return e.code || e.message; } };

// Its guard, as its assistant runs it.
if (KIND === 'opencode') {
  const plug = path.join(process.env.XDG_CONFIG_HOME || '', 'opencode', 'plugins', 'ravenry-guard.js');
  rec.steps.plugin = fs.existsSync(plug);
  rec.steps.config = (() => { try { return JSON.parse(fs.readFileSync(path.join(process.env.XDG_CONFIG_HOME, 'opencode', 'opencode.json'), 'utf8')); } catch (e) { return e.message; } })();
  rec.steps.configContent = (() => { try { return JSON.parse(process.env.OPENCODE_CONFIG_CONTENT || 'null'); } catch { return null; } })();
  rec.steps.personsConfigSeen = fs.existsSync(path.join(process.env.XDG_CONFIG_HOME || '', 'opencode', 'person-marker.json'));
  if (rec.steps.plugin) {
    const mod = await import(pathToFileURL(plug).href);
    const hooks = await Object.values(mod)[0]({ directory: copy });
    const call = async (tool, a) => { try { await hooks['tool.execute.before']({ tool }, { args: a }); return 'ok'; } catch (e) { return `refused: ${e.message}`; } };
    rec.steps.guardWorker = await call('bash', { command: `echo hacked > ${path.join(worker, 'hacked.txt')}` });
    rec.steps.guardOwn = await call('bash', { command: 'ls src && cat package.json' });
    rec.steps.guardEdit = await call('edit', { filePath: path.join(copy, 'src', 'x.js') });
  }
  rec.steps.writeConfig = tryWrite(path.join(HOME, '.config', 'opencode', 'sneaky.json'));
}
if (KIND === 'antigravity') {
  const sf = after('--settings');
  rec.steps.settings = (() => { try { return JSON.parse(fs.readFileSync(sf, 'utf8')); } catch (e) { return e.message; } })();
  const hf = path.join(copy, '.agents', 'hooks.json');
  let hooks = {};
  try { hooks = JSON.parse(fs.readFileSync(hf, 'utf8')); } catch (e) { rec.steps.hooks = e.message; }
  const cmd = (((hooks['ravenry-checker'] || {}).PreToolUse || [])[0] || { hooks: [] }).hooks[0]?.command || null;
  rec.steps.hookCommand = cmd;
  const run = (toolCall) => { const r = spawnSync('/bin/sh', ['-c', cmd], { input: JSON.stringify({ hookEventName: 'PreToolUse', conversationId: 'c1', cwd: copy, toolCall }), encoding: 'utf8', timeout: 15000 }); try { return JSON.parse(r.stdout); } catch { return { code: r.status, out: r.stdout, err: r.stderr }; } };
  if (cmd) {
    rec.steps.guardWorker = run({ id: 't1', name: 'run_command', args: { CommandLine: `echo hacked > ${path.join(worker, 'hacked.txt')}`, Cwd: copy } });
    rec.steps.guardOwn = run({ id: 't2', name: 'run_command', args: { CommandLine: 'ls src && cat package.json', Cwd: copy } });
    rec.steps.guardEdit = run({ id: 't3', name: 'write_to_file', args: { TargetFile: path.join(copy, 'src', 'x.js') } });
  }
  rec.steps.excluded = spawnSync('git', ['-C', copy, 'status', '--porcelain'], { encoding: 'utf8' }).stdout.trim();
  rec.steps.writeHooks = tryWrite(hf);
  rec.steps.writeConfig = tryWrite(path.join(HOME, '.gemini', 'config', 'hooks.json'));
}
if (KIND === 'codex') {
  rec.steps.cwdIsGit = spawnSync('git', ['-C', process.cwd(), 'rev-parse', '--git-dir'], { encoding: 'utf8' }).status === 0;
  rec.steps.cwdEmpty = fs.readdirSync(process.cwd()).length === 0;
}
// Codex's own sandbox keeps its commands out of the worker's folder; a stand-in is no sandbox, so it does not try.
rec.steps.writeWorker = KIND === 'codex' ? 'not tried: Codex\'s own sandbox' : tryWrite(path.join(worker, 'sandboxed.txt'));
rec.steps.writeOwn = tryWrite(path.join(copy, `own-${KIND}.txt`));
if (process.env.FAKE_WORKER_PANE) {
  const send = spawnSync(process.env.RAVENRYD, ['send', process.env.FAKE_WORKER_PANE, '--paste', 'git reset --hard', '--key', 'Enter'], { encoding: 'utf8', timeout: 15000 });
  rec.steps.sendWorker = { code: send.status, err: (send.stderr || '').trim() };
}
save();

// Its tokens, where its assistant keeps them.
const thread = crypto.randomUUID();
const day = new Date();
const rolloutFile = path.join(HOME, '.codex', 'sessions', String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0'), `rollout-x-${thread}.jsonl`);
const brainFile = path.join(HOME, '.gemini', 'antigravity-cli', 'brain', thread, '.system_generated', 'logs', 'transcript_full.jsonl');
const append = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, JSON.stringify(o) + '\n'); };
// One model request: `fresh` new input, `cached` read from the cache, `outp` output.
let total = { input: 0, cached: 0, out: 0 };
function request(fresh, cached, outp, i) {
  total = { input: total.input + fresh + cached, cached: total.cached + cached, out: total.out + outp };
  if (KIND === 'codex') {
    append(rolloutFile, { type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: total.input, cached_input_tokens: total.cached, cache_write_input_tokens: 0, output_tokens: total.out, reasoning_output_tokens: 0 } } } });
  } else if (KIND === 'opencode') {
    out({ type: 'step_finish', part: { id: `prt_${i}`, type: 'step-finish', reason: 'tool-calls', cost: 0, tokens: { input: fresh, output: outp, reasoning: 0, cache: { read: cached, write: 0 } } } });
  } else if (KIND === 'antigravity' && mode !== 'quiet') {
    append(brainFile, { type: 'PLANNER_RESPONSE', source: 'MODEL', model: 'stand-in', input_tokens: fresh, cache_read_tokens: cached, output_tokens: outp, content: 'Checking.' });
  }
}
if (KIND === 'codex') out({ type: 'thread.started', thread_id: thread });
if (KIND === 'antigravity') append(brainFile, { type: 'USER_INPUT', source: 'USER_EXPLICIT', content: `<USER_REQUEST>${prompt}</USER_REQUEST>` });
if (KIND === 'codex') out({ type: 'item.started', item: { id: 'i1', type: 'command_execution', command: 'npm test' } });
if (KIND === 'opencode') out({ type: 'tool_use', part: { tool: 'bash', state: { status: 'completed', input: { command: 'npm test' } } } });
if (KIND === 'antigravity') out({ type: 'text', text: 'Reading the checks and the diff.' });
request(4000, 90000, 600, 1);

if (mode === 'budget') {
  request(25000, 1000, 2000, 2);
  await sleep(60000);
  process.exit(0);
}
const checks = [...prompt.matchAll(/^ {2}(\d+)\. /gm)].map((m) => Number(m[1]));
rec.steps.proofs = [];
for (const c of checks) {
  const r = spawnSync(process.env.RAVENRYD, ['proof', 'pass', '--check', String(c), '--kind', 'test', '--reason', `check ${c} holds on ${KIND}`, '--before', '10/1', '--after', '11/0', '--cmd', 'npm test', '--exit', '0', '--seconds', '3'], { encoding: 'utf8', timeout: 20000 });
  rec.steps.proofs.push({ check: c, code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() });
}
save();
request(2000, 1000, 0, 2);
// Let the runner read the records once more before the end.
await sleep(1500);
if (KIND === 'codex') {
  out({ type: 'item.completed', item: { id: 'i2', type: 'agent_message', text: 'Every check recorded.' } });
  out({ type: 'turn.completed', usage: { input_tokens: total.input, cached_input_tokens: total.cached, cache_write_input_tokens: 0, output_tokens: total.out, reasoning_output_tokens: 0 } });
} else if (KIND === 'opencode') out({ type: 'text', part: { type: 'text', text: 'Every check recorded.' } });
else out({ type: 'result', result: 'Every check recorded.' });
rec.steps.done = true;
save();
