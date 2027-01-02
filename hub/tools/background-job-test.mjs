#!/usr/bin/env node
// A session whose own background job runs is at work, and says what it
// waits on. On 2027-01-02 a session ended its turn while a packaging command
// it had started in the background ran on. A minute later Claude Code sent
// its idle notice, as it does a minute after every turn, and the board read
// the session as back to the person until the command ended 25 minutes
// after. The rule: docs/STATE-RULES.md, "Waiting on its own background job".
//
// 1. Each event goes through the real events hook, beside transcripts of the
//    shapes Claude Code writes: a Stop with a job running, the idle notice,
//    then the job's end. And what must not show as working: a server, a log
//    tail or a persistent monitor left running, a question at the end, loops
//    that finished subagents left, an interrupted turn, a job past the limit,
//    one that ended, one whose process is gone.
// 2. Which commands only run (server/bgjobs.mjs onlyRuns).
// 3. Hand off now is not held by a shell after the idle notice either.
// 4. A test board on the same files: the session's state, its Desk row and
//    its list, the sidebar, the chat a phone opens, and the alerts (none
//    while the job runs, one when the session is really back).
// Usage: node tools/background-job-test.mjs
import { withStubMachine } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'background-job-'));
const HOME = path.join(T, 'home');
const MC = path.join(HOME, '.ravenry');
const PROJ = path.join(HOME, 'Projects', 'kite');
const CLAUDE = path.join(HOME, '.claude', 'projects');
const DIR = path.join(CLAUDE, PROJ.replace(/[^A-Za-z0-9-]/g, '-'));
for (const d of [path.join(MC, 'events'), PROJ, DIR]) fs.mkdirSync(d, { recursive: true });
process.env.RAVENRY_HOME = MC;
const { summarize } = await import('../server/events.mjs');
const { eventState, describe } = await import('../server/state.mjs');
const { readTranscript } = await import('../server/transcript.mjs');
const { restOf } = await import('../server/handoffnow.mjs');
const { classify } = await import('../server/sessions.mjs');
const { recordOf } = await import('../server/ravenryd.mjs');
const jobs = await import('../server/bgjobs.mjs').catch(() => null);

let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn().catch(() => null); if (v || Date.now() > end) return v; await sleep(150); }
}

// ------------------------------------------------------------ the files
const MIN = 60000;
const T0 = Date.now();
const iso = (minAgo) => new Date(T0 - minAgo * MIN).toISOString();
const settings = { questionHours: 12, handbackHours: 24, eventWorkingHours: 3 };
let count = 0;
function session() {
  const sid = `b6000000-0000-4000-8000-${String(++count).padStart(12, '0')}`;
  const file = path.join(DIR, `${sid}.jsonl`);
  const evf = path.join(MC, 'events', `${sid}.jsonl`);
  const add = (o, at) => fs.appendFileSync(file, JSON.stringify({ cwd: PROJ, sessionId: sid, timestamp: at, ...o }) + '\n');
  const use = (name, id, input, at) => add({ type: 'assistant', message: { role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'tool_use', id, name, input }] } }, at);
  const result = (id, content, toolUseResult, at) => add({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] }, toolUseResult }, at);
  const s = {
    sid, file, evf,
    ask: (text, at) => { add({ type: 'user', message: { role: 'user', content: text } }, at); s.event('UserPromptSubmit', at); },
    say: (text, at) => { add({ type: 'assistant', message: { role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text }] } }, at); add({ type: 'system', subtype: 'turn_duration', durationMs: 1000 }, at); },
    shell: (id, command, description, at, { moved = false } = {}) => {
      use('Bash', `tu-${id}`, { command, description, ...(moved ? {} : { run_in_background: true }) }, at);
      result(`tu-${id}`, moved ? `Command was moved to the background (ID: ${id}) after running for 180s. You will be notified when it completes.` : `Command running in background with ID: ${id}. Output is being written to: /tmp/${id}.output.`, { stdout: '', stderr: '', interrupted: false, backgroundTaskId: id }, at);
    },
    monitor: (id, input, at) => { use('Monitor', `tu-${id}`, input, at); result(`tu-${id}`, `Monitor started (task ${id}, expires in 30m unless the source ends first)`, { taskId: id, timeoutMs: input.timeout_ms || 300000, persistent: !!input.persistent }, at); },
    agent: (id, description, at) => { use('Agent', `tu-${id}`, { description, prompt: description, run_in_background: true }, at); result(`tu-${id}`, `Async agent launched. agentId: ${id}`, { isAsync: true, status: 'async_launched', agentId: id }, at); },
    ended: (id, status, at) => add({ type: 'queue-operation', operation: 'enqueue', content: `<task-notification>\n<task-id>${id}</task-id>\n<tool-use-id>tu-${id}</tool-use-id>\n<status>${status}</status>\n<summary>Background command ${status}</summary>\n</task-notification>` }, at),
    interrupt: (at) => add({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] } }, at),
    // The real events hook writes the line; its time is then set to when the event happened.
    event: (hook_event_name, at, extra = {}) => {
      const env = { ...process.env, HOME, RAVENRY_HOME: MC, MC_BOARD_URL: 'http://127.0.0.1:9' };
      for (const k of Object.keys(env)) if (/^(CMUX_|RAVENRY_PANE|RAVENRY_SOCKET|TERM_PROGRAM|ITERM_|TMUX)/.test(k)) delete env[k];
      spawnSync(process.execPath, [path.join(ROOT, 'hooks', 'events.mjs')], { env, encoding: 'utf8', input: JSON.stringify({ session_id: sid, transcript_path: file, cwd: PROJ, hook_event_name, ...extra }) });
      const lines = fs.readFileSync(evf, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
      Object.assign(lines[lines.length - 1], { at }, s.tab || {});
      fs.writeFileSync(evf, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    },
    stop: (tasks, at, last = 'Started; I will report when it is done.') => s.event('Stop', at, { stop_hook_active: false, last_assistant_message: last, background_tasks: tasks.map(([id, type = 'shell']) => ({ id, type, status: 'running', description: 'x' })) }),
    idle: (at) => s.event('Notification', at, { notification_type: 'idle_prompt', message: 'Claude is waiting for your input' }),
    ev: () => summarize(sid, fs.readFileSync(evf, 'utf8').trim().split('\n').map((l) => JSON.parse(l))),
    st: (now = T0) => eventState({ ev: s.ev(), screen: null, screenAt: null, title: null, transcript: readTranscript(file) }, settings, now),
    line: (now = T0) => { const st = s.st(now); return describe({}, { st, transcript: readTranscript(file), screen: null }, 'work', now).now; },
  };
  return s;
}
const words = (st) => (st ? `${st.state}: ${st.reasons.join('; ')}` : 'no state');
const PACK = ['./scripts/package.sh && node tools/release-check.mjs', 'Package, then run the release checks'];

// ------------------------------------------------------------ 1. the rule
{
  const s = session();
  s.ask('Package it and check the release', iso(40));
  s.shell('bpack', ...PACK, iso(31));
  s.say('Packaging now. I will report when the checks are done.', iso(30));
  s.stop([['bpack']], iso(30));
  check('a Stop with its job running: working', s.st().state === 'working', words(s.st()));
  s.idle(iso(29));
  const st = s.st();
  check('then Claude Code\'s idle notice, the job still running: working still', st.state === 'working' && st.reasons.includes('waiting on 1 background task'), words(st));
  check('its Now line names the job', s.line() && s.line().text === 'Command running: Package, then run the release checks' && s.line().bg && s.line().bg.kind === 'command', JSON.stringify(s.line()));
  const g = classify({ st, t: readTranscript(s.file), ev: s.ev(), marker: null, screen: null, startedAt: null }, MIN, T0);
  check('the Sessions page: in use, never closed as idle', g.group === 'use', JSON.stringify(g));
  check('Hand off now: a shell holds it no more after the notice than before it', jobs && restOf({ live: true, working: true, dialog: false, last: jobs.endedStop(s.ev()) }).atRest === true);
  s.ended('bpack', 'completed', iso(5));
  check('the job ended: working while its turn starts, and says so (no moment back to the person, so no early alert)', s.st(T0 - 4.5 * MIN).state === 'working' && s.line(T0 - 4.5 * MIN).text === 'Reading the output of Package, then run the release checks', `${words(s.st(T0 - 4.5 * MIN))} | ${s.line(T0 - 4.5 * MIN).text}`);
  check('... and let go within minutes when no turn comes', s.st().state === 'handback', words(s.st()));
  s.say('The package is ready and every check passed.', iso(4));
  check('its turn on the job\'s end: working', s.st().state === 'working', words(s.st()));
  s.stop([], iso(4), 'The package is ready and every check passed.');
  check('that turn over, nothing running: back to the person', s.st().state === 'handback', words(s.st()));
}
for (const status of ['killed', 'failed']) {
  const s = session();
  s.ask('Package it', iso(40)); s.shell('bdead', ...PACK, iso(31)); s.say('Packaging.', iso(30)); s.stop([['bdead']], iso(30)); s.idle(iso(29));
  const before = s.st().state;
  s.ended('bdead', status, iso(3.5));
  const soon = s.st(T0 - 3 * MIN).state;
  check(`a job ${status}: let go${status === 'killed' ? ' at once' : ' once its turn had time to start'}`, before === 'working' && soon === (status === 'killed' ? 'handback' : 'working') && s.st().state === 'handback', `${before}, ${soon}, then ${words(s.st())}`);
}
{
  const s = session();
  s.ask('Start the site', iso(40)); s.shell('bdev', 'cd site && npm run dev', 'Start the dev server', iso(31)); s.say('It runs on port 5300.', iso(30)); s.stop([['bdev']], iso(30), 'It runs on port 5300.');
  check('a dev server left running: back to the person at the Stop', s.st().state === 'handback', words(s.st()));
  s.idle(iso(29));
  check('... and after the idle notice', s.st().state === 'handback', words(s.st()));
  s.ask('Now package it', iso(20)); s.shell('bpack2', ...PACK, iso(19)); s.say('Packaging.', iso(18)); s.stop([['bdev'], ['bpack2']], iso(18)); s.idle(iso(17));
  check('a job beside the server: working, and the line names the job alone', s.st().state === 'working' && s.line().text === 'Command running: Package, then run the release checks', `${words(s.st())} | ${s.line() && s.line().text}`);
}
{
  const s = session();
  s.ask('Package it', iso(40)); s.shell('bq', ...PACK, iso(31)); s.say('Packaging. Should I publish it after?', iso(30)); s.stop([['bq']], iso(30), 'Packaging. Should I publish it after?');
  check('a turn that ended on a question, its job running: the question waits for the person', s.st().state === 'asked' && /publish it after/.test(s.st().question), words(s.st()));
  s.idle(iso(29));
  check('... and after the idle notice', s.st().state === 'asked', words(s.st()));
  const dialog = { readable: true, claudeLive: true, dialog: { question: 'Run it?', options: [], lines: [] } };
  check('a dialog open on screen wins over the job', eventState({ ev: s.ev(), screen: dialog, screenAt: T0, title: null, transcript: readTranscript(s.file) }, settings, T0).state === 'dialog');
}
{
  // Two subagents done; the loops they left are in their own transcripts.
  const s = session();
  s.ask('Sweep it', iso(90)); s.agent('aold1', 'Sweep the Desk', iso(80)); s.ended('aold1', 'completed', iso(60));
  const sub = path.join(DIR, s.sid, 'subagents'); fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(sub, 'agent-aold1.jsonl'), JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'Command running in background with ID: bloop1.' }] } }) + '\n');
  s.say('The sweep is done.', iso(30)); s.stop([['bloop1'], ['bloop2']], iso(30), 'The sweep is done.');
  const a = s.st().state; s.idle(iso(29));
  check('loops that finished subagents left: at rest, as in 0.1.162', a === 'handback' && s.st().state === 'handback', words(s.st()));
}
{
  const s = session();
  s.ask('Sweep it', iso(50)); s.agent('alive1', 'Sweep the phone pages', iso(45)); s.say('The agent is at work.', iso(44)); s.stop([['alive1', 'subagent']], iso(44)); s.idle(iso(43));
  check('a subagent running: working, named', s.st().state === 'working' && s.line().text === 'Agent working: Sweep the phone pages', `${words(s.st())} | ${s.line() && s.line().text}`);
  check('... one silent for over an hour holds it no more', s.st(T0 + 30 * MIN).state === 'handback', words(s.st(T0 + 30 * MIN)));
  s.ended('alive1', 'completed', iso(5));
  check('... nor one that reported', s.st().state === 'handback', words(s.st()));
}
{
  const s = session();
  s.ask('Package it', iso(40)); s.shell('bint', ...PACK, iso(31)); s.say('Packaging.', iso(30)); s.stop([['bint']], iso(30)); s.idle(iso(29));
  s.ask('Wait, one thing', iso(20)); s.interrupt(iso(19));
  check('a later turn interrupted, the job running on: the person has it', s.st().state === 'handback' && /interrupted/.test(words(s.st())), words(s.st()));
  s.idle(iso(18));
  check('... and after the idle notice', s.st().state === 'handback', words(s.st()));
  const n = session();
  n.ask('Package it', iso(40)); n.shell('bn1', ...PACK, iso(31)); n.shell('bn2', 'sh ./long.sh', 'Run the long one', iso(31)); n.say('Packaging.', iso(30)); n.stop([['bn1'], ['bn2']], iso(30)); n.idle(iso(29));
  n.ended('bn1', 'completed', iso(2)); n.interrupt(iso(1));
  check('Esc on the turn a job\'s end started: the person has it', n.st().state === 'handback', words(n.st()));
}
{
  const s = session();
  s.ask('Package it', iso(40)); s.shell('bslow', 'sh ./run.sh', 'Run it', iso(31)); s.say('Running.', iso(30)); s.stop([['bslow']], iso(30)); s.idle(iso(29));
  check('a job nothing tells the end of: 2 h in, working; past 3 h, back to the person', s.st(T0 + 90 * MIN).state === 'working' && s.st(T0 + 160 * MIN).state === 'handback', `${words(s.st(T0 + 90 * MIN))} | ${words(s.st(T0 + 160 * MIN))}`);
  const m = session();
  m.ask('Build it', iso(40)); m.shell('bmoved', 'sh ./build.sh', 'Build the app', iso(34), { moved: true }); m.say('Still building.', iso(30)); m.stop([['bmoved']], iso(30)); m.idle(iso(29));
  check('a command Claude Code moved to the background itself: working, named', m.st().state === 'working' && m.line().text === 'Command running: Build the app', `${words(m.st())} | ${m.line() && m.line().text}`);
  const w = session();
  w.ask('Watch it', iso(40)); w.monitor('mrun', { command: 'sh ./wait.sh', description: 'The run on the device', timeout_ms: 1800000 }, iso(25)); w.say('Watching.', iso(24)); w.stop([['mrun', 'monitor']], iso(24)); w.idle(iso(23));
  check('a monitor with a time limit: working until then', w.st().state === 'working' && w.st(T0 + 10 * MIN).state === 'handback', `${words(w.st())} | ${words(w.st(T0 + 10 * MIN))}`);
  const p = session();
  p.ask('Watch it', iso(40)); p.monitor('mever', { command: 'tail -f log', description: 'Errors in the log', persistent: true }, iso(25)); p.say('Watching.', iso(24)); p.stop([['mever', 'monitor']], iso(24)); p.idle(iso(23));
  check('a persistent monitor only runs: back to the person', p.st().state === 'handback', words(p.st()));
}
{
  const s = session();
  s.ask('Package it', iso(40)); s.shell('bgone', ...PACK, iso(31)); s.say('Packaging.', iso(30)); s.stop([['bgone']], iso(30)); s.idle(iso(29));
  const ev = s.ev();
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  ev.lastStop.claude_pid = child.pid;
  const st = () => eventState({ ev, screen: null, screenAt: null, title: null, transcript: readTranscript(s.file) }, settings, T0).state;
  const alive = st();
  child.kill('SIGKILL'); await new Promise((r) => child.once('exit', r));
  check('its Claude process gone with no word of it: let go', alive === 'working' && st() === 'handback', `${alive}, then ${st()}`);
  ev.lastStop.claude_pid = undefined;
  const up = os.uptime;
  const held = st();
  os.uptime = () => 600; // the Mac started 10 minutes ago, the Stop is 30 minutes old
  const after = st();
  os.uptime = up;
  check('the Mac restarted since: let go', held === 'working' && after === 'handback', `${held}, then ${after}`);
  // The same Stop as a daemon reports it: ids and kinds, no command.
  const r = recordOf({ source: 'hook', assistant: 'claude', pane: 'pabcdefg', at: iso(1), event: 'Stop', data: { hook_event_name: 'Stop', session_id: s.sid, transcript_path: s.file, background_tasks: [{ id: 'bgone', type: 'shell', status: 'running' }] } });
  check('a Stop from a Ravenry pane names its tasks the same', r && JSON.stringify(r.background) === '[{"id":"bgone","type":"shell"}]', JSON.stringify(r && r.background));
  check('no command or description is kept in the events', !fs.readFileSync(s.evf, 'utf8').includes('package'));
}

// ------------------------------------------------------------ 2. what only runs
if (!jobs) check('server/bgjobs.mjs is there', false);
else {
  const RUNS = ['npm run dev', 'cd app && npx vite --port 5300 --strictPort', 'exec npx -y vite@6 preview', 'PORT=4 pnpm dev', 'yarn start', 'npm run start:web', 'node --import tsx .local/trial-server.mts > out.log 2>&1', 'python3 -m http.server 8000', 'exec python3 watch.py',
    'tail -f app.log | grep --line-buffered ERROR', 'tail -F app.log', 'tsc -w', 'vitest --watch', 'docker compose up', 'adb logcat -v time > x.log', 'npm run dev & wait', 'zsh -lc "npm run dev"', 'while true; do date; sleep 5; done', 'ssh -N -L 1:localhost:1 host', './serve.sh', 'next dev -p 3000', 'python manage.py runserver'];
  const JOBS = ['./scripts/package.sh && node tools/release-check.mjs', 'npm test', 'npm run build', 'npx vite build', 'node tools/server-test.mjs', 'npm run dev & sleep 5; node check.mjs; kill %1', 'tail -f app.log | grep -m1 ready', 'timeout 60 tail -f app.log', 'until curl -s localhost:3000; do sleep 1; done',
    'while true; do [ -f done ] && break; sleep 5; done', 'while pgrep -f build.sh; do sleep 5; done', 'gh run watch 12', 'docker compose up -d', "python3 - <<'X'\nnpm run dev\nX\necho ok", 'echo "then npm run dev; tail -f x"', 'adb logcat -d', 'adb logcat -c && adb install a.apk', 'sleep 600', 'sh ./run-watch.sh', 'git log # npm run dev'];
  const a = RUNS.filter((c) => !jobs.onlyRuns(c)), b = JOBS.filter((c) => jobs.onlyRuns(c));
  check(`${RUNS.length} servers, tails and watchers only run`, !a.length, a.join(' | '));
  check(`${JOBS.length} jobs end by themselves`, !b.length, b.join(' | '));
  check('a program whose name says nothing: its description does', jobs.onlyRuns('cd x && python3 main.py', 'Start the local server') && !jobs.onlyRuns('python3 main.py', 'Start the server, then run the tests') && !jobs.onlyRuns('python3 main.py', 'Render the film'));
}

// ------------------------------------------------------------ 4. the board
const freePort = () => new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
for (const f of fs.readdirSync(path.join(MC, 'events'))) fs.unlinkSync(path.join(MC, 'events', f));
const sent = [];
const hook = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { sent.push(b); res.end('ok'); }); });
await new Promise((r) => hook.listen(0, '127.0.0.1', r));
fs.writeFileSync(path.join(MC, 'alerts.json'), JSON.stringify({ enabled: true, channel: 'ntfy', telegram: {}, webhook: {}, ntfy: { server: `http://127.0.0.1:${hook.address().port}`, topic: 'ravenry-background-job-test' } }), { mode: 0o600 });
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false }, projects: [{ id: 'kite', name: 'kite', folder: PROJ, workspaces: ['AAAA1111-0000-4000-8000-00000000AAAA'], brief: null }] }));
fs.writeFileSync(path.join(T, 'ps.json'), '[]');
fs.writeFileSync(path.join(T, 'settings.json'), '{}');
// Its tab: a cmux one (the stand-in), at its prompt with a shell still running, as Claude Code draws it.
const WS = 'AAAA1111-0000-4000-8000-00000000AAAA', SF = 'BBBB2222-0000-4000-8000-00000000BBBB';
fs.writeFileSync(path.join(T, 'cmux.json'), JSON.stringify({ workspaces: [{ id: WS, ref: 'workspace:1', title: 'kite', cwd: PROJ, surfaces: [{ id: SF, ref: 'surface:1', title: '✳ Kite release' }] }], screens: { [SF]: `⏺ Packaging now.\n\n✻ Worked for 9m · 1 shell still running\n\n${'─'.repeat(60)}\n❯ \n${'─'.repeat(60)}\n  1 shell · ? for shortcuts\n` } }));
const s = session();
s.tab = { workspace_id: WS, surface_id: SF, terminal: 'cmux' };
s.ask('Package it and check the release', iso(40));
s.shell('bboard', ...PACK, iso(31));
s.say('Packaging now.', iso(30));
s.stop([['bboard']], iso(30));
const PORT = await freePort();
const stub = (f) => path.join(ROOT, 'tools', f);
const env = withStubMachine({
  PATH: process.env.PATH, HOME, LANG: 'en_US.UTF-8', RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry', CMUX_BIN: stub('fake-cmux.mjs'), FAKE_CMUX_STATE: path.join(T, 'cmux.json'),
  MC_PS_BIN: stub('stub-ps.mjs'), MC_LSOF_BIN: stub('stub-ps.mjs'), STUB_PS_STATE: path.join(T, 'ps.json'), MC_CLAUDE_PROJECTS: CLAUDE, MC_CLAUDE_SETTINGS: path.join(T, 'settings.json'), MC_CODEX: '0', MC_NO_AUTOSTART: '1', MC_REPEATS_AUTO: '0', TEST_RAVENRY: '1', MC_TEST: '1',
  MC_OPEN_COMMAND: JSON.stringify([process.execPath, stub('stub-open.mjs')]), STUB_OPEN_LOG: path.join(T, 'open.jsonl'), MC_OSASCRIPT_BIN: stub('stub-osascript.mjs'), ITERM_OSASCRIPT_BIN: stub('stub-osascript.mjs'), STUB_OSASCRIPT_LOG: path.join(T, 'osascript.jsonl'),
  MC_APPS: 'cmux,ravenry', CMUX_SURFACE_ID: '', CMUX_WORKSPACE_ID: '',
});
let log = '';
const board = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
board.stdout.on('data', (d) => { log += d; }); board.stderr.on('data', (d) => { log += d; });
process.on('exit', () => board.kill('SIGKILL'));
const base = `http://127.0.0.1:${PORT}`;
const look = async () => {
  const d = await (await fetch(base + '/api/state')).json();
  const p = (d.projects || []).find((x) => x.id === 'kite');
  const x = p && p.sessions.find((y) => y.sessionId === s.sid);
  const row = ((d.desk && d.desk.sessions) || []).find((y) => y.sessionId === s.sid);
  const side = ((d.sidebar && d.sidebar.sections) || []).find((sec) => (sec.projects || []).some((q) => q.id === 'kite' && q.rows.length));
  return { state: x && x.state, project: p && p.state, group: row && row.group, now: row && row.now, bg: row && row.nowBg, key: row && row.key, side: side && side.group, reasons: x && x.reasons };
};
const first = await until(async () => { const v = await look(); return v.state ? v : null; }, 30000);
check('board: at the Stop, working', !!first && first.state === 'working', JSON.stringify(first) + (first ? '' : log.slice(-800)));
await sleep(6000); // past the alerts' first looks, which never send
s.idle(iso(29));
await until(async () => { const v = await look(); return (v.reasons || []).join().includes('idle prompt') ? v : null; });
await sleep(2500);
const during = await look();
check('board: after the idle notice, its project and its session are working', during.state === 'working' && during.project === 'work', JSON.stringify(during));
check('board: its Desk row is at work, names the job and lists it', during.group === 'moving' && during.now === 'Command running: Package, then run the release checks' && !!during.bg && during.bg.items.length === 1, JSON.stringify(during));
check('board: the sidebar says Working', during.side === 'work', String(during.side));
const chat = await (await fetch(`${base}/api/desk/chat?key=${encodeURIComponent(during.key)}`)).json().catch(() => null);
const live = chat && JSON.stringify(chat);
check('board: its chat, as a phone opens it, says the job at the end', !!live && /"kind":"live"/.test(live) && live.includes('Command running: Package, then run the release checks'), live && live.slice(-400));
check('board: no alert while the job runs', sent.length === 0, sent.join(' | '));
// A session that wrote its hand-off is handed off, its shell running or not.
const marker = path.join(MC, 'handoffs', `${s.sid}.json`);
fs.mkdirSync(path.dirname(marker), { recursive: true });
fs.writeFileSync(marker, JSON.stringify({ sessionId: s.sid, state: 'written', writtenAt: iso(1), history: [] }));
const handed = await until(async () => { const v = await look(); return v.state === 'handed' ? v : null; }, 8000);
check('board: once it wrote its hand-off it is handed off, its shell still running', !!handed, JSON.stringify(handed || await look()));
fs.unlinkSync(marker);
await until(async () => ((await look()).group === 'moving'), 8000);
s.ended('bboard', 'completed', new Date().toISOString());
const reading = await until(async () => { const v = await look(); return /^Reading the output/.test(v.now || '') ? v : null; });
await sleep(4500);
const still = await look();
check('board: the job ended, its turn not begun yet: still working, no alert', !!reading && reading.group === 'moving' && still.group === 'moving' && sent.length === 0, JSON.stringify(still) + sent.join());
s.say('The package is ready and every check passed.', new Date().toISOString());
s.stop([], new Date().toISOString(), 'The package is ready and every check passed.');
const back = await until(async () => { const v = await look(); return v.project === 'you' ? v : null; });
check('board: the job over and its turn ended, back to the person', !!back && back.state === 'handback' && back.group === 'back' && !back.bg, JSON.stringify(back || await look()));
await until(async () => sent.length > 0, 6000);
await sleep(2500);
check('board: one alert then', sent.length === 1, sent.join(' | '));
board.kill('SIGTERM');
hook.close();

if (!fails) fs.rmSync(T, { recursive: true, force: true });
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
