#!/usr/bin/env node
// A worker on cards on the Mac Desk (docs/WORKERS.md, phase 3 step 1; the
// card and permission pictures A), never on screen and never on the
// person's hub or daemon: hub/tools/worker-fixture.mjs's board (a real hub
// and this app's own ravenryd, a stand-in claude replaying the streams
// recorded from Claude Code, never a model run), `ravenry work start
// --stream Chord` typed as the person types it, then the app with its window
// off every screen (--screen workers, SelfTestWorkers.swift), which clicks
// the Desk as the person would. Here: what landed at the worker; for step 2
// (the steer picture A, the question card) the script also starts the turns
// the self-test steers and stops and asks it its question, and reads that the
// steered words reached the running turn, both answers went back together,
// Stop interrupted and Stop and say this sent its words after.
//
// --codex (phase 3 step 4): a Codex worker instead, on its app-server (the
// stand-in hub/tools/fake-codex-app-server.mjs), the self-test --screen
// workers-codex (SelfTestWorkersCodex.swift): its permission card, its
// question, Steer and Stop, its Trace with its plan's window, its setting.
//
// --opencode, --antigravity (phase 3 step 5): an OpenCode worker on its own
// server (the stand-in hub/tools/fake-opencode.mjs), an Antigravity CLI worker
// on ACP (hub/tools/fake-agy.mjs), the self-test --screen workers-opencode or
// workers-antigravity (SelfTestWorkersMore.swift): its permission card (only
// what it offers), its question, Steer and Stop, its Trace, its setting.
//
// --failures (phase 3 step 6): a Claude Code worker on a version newer than the
// one tried, then a Codex one, their stand-ins failing as the real CLIs say
// it, the self-test --screen workers-failures (SelfTestWorkersFail.swift):
// the untested note, a turn gone quiet, its stream changed (moved to its
// terminal), signed out (its own sign-in in its pane), its plan's limit, and
// Codex's MCP forms, each the call card A with its assistant's lead.
//
//   node scripts/workercheck.mjs [--codex | --opencode | --antigravity | --failures] [OUT]       (after scripts/build.sh)
//   SIDETEST_APP=build/package-p3s1/release-test/Ravenry.app node scripts/workercheck.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { testApp } from './testapp.mjs';
import { startWorkerBoard, until } from '../../../hub/tools/worker-fixture.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAC = path.resolve(HERE, '..');
const REPO = path.resolve(MAC, '..', '..');
const { app: APP, exe: EXE } = testApp(process.env.SIDETEST_APP || path.join(MAC, 'build', 'RavenryMac.app'));
const RAVENRYD = path.join(APP, 'Contents', 'MacOS', 'ravenryd');
fs.mkdirSync(path.join(REPO, 'hub', '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(REPO, 'hub', '.tmp', 'workercheck-'));
const CODEX = process.argv.includes('--codex');
const MORE = process.argv.includes('--opencode') ? 'opencode' : process.argv.includes('--antigravity') ? 'antigravity' : null;
const FAILURES = process.argv.includes('--failures');
const OUT = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(T, 'out'));
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const add = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail });

const AUTH = path.join(T, 'auth-claude');
fs.writeFileSync(AUTH, 'in');
const B = await startWorkerBoard({ T, bin: RAVENRYD, env: { ...(FAILURES ? { RAVENRY_WORKER_STUCK_MS: '3000', FAKE_STREAM_VERSION: '2.1.400', FAKE_STREAM_AUTH: AUTH, FAKE_STREAM_RESET_S: '5400', MC_CODEX: '1', MC_CODEX_HOME: path.join(T, 'codex-home'), MC_CODEX_BIN: path.join(T, 'bin', 'codex') } : {}), FAKE_STREAM_SLOW_MS: '90000', FAKE_CODEX_SLOW_MS: '90000', FAKE_OPENCODE_SLOW_MS: '90000', FAKE_AGY_SLOW_MS: '90000', ...(MORE === 'opencode' ? { MC_OPENCODE: '1' } : {}), ...(MORE === 'antigravity' ? { MC_ANTIGRAVITY: '1', MC_ANTIGRAVITY_HOME: path.join(T, 'gemini') } : {}), ...(CODEX ? { MC_CODEX: '1', MC_CODEX_HOME: path.join(T, 'codex-home'), MC_CODEX_BIN: path.join(T, 'bin', 'codex') } : {}) } });
if (FAILURES) await failuresCheck();
if (CODEX) await codexCheck();
if (MORE) await moreCheck(MORE);
const started = B.cli(['work', 'start', '--stream', 'Chord']);
add('workercheck_started_on_cards', started.code === 0, started.out);
const paneId = (started.out.match(/in pane (p\w+)/) || [])[1];
const sf = `ravenry:${paneId}`;
await until(async () => (await B.cards()).some((c) => c.kind === 'permission' && c.state === 'open'), 20000);

const user = path.join(T, 'user');
fs.mkdirSync(user, { recursive: true });
fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
const result = path.join(OUT, 'sidetest.json');
fs.rmSync(result, { force: true });
const env = { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: B.run, RAVENRY_STATE_DIR: path.join(T, 'app-state'), RAVENRY_DESKTOP_DATA: path.join(T, 'desktop'), RAVENRY_HUB_URL: B.base, RAVENRY_MAC_HUB_HOME: B.home, RAVENRY_MAC_SEEN_OFF: '1' };
const appRun = spawn(EXE, ['--offscreen', '--socket', B.sock, '--sidetest', result, '--screen', 'workers'], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(T, 'app.log'), 'w')] });
let exited = false;
appRun.on('exit', () => { exited = true; });
let said = '';
const t0 = Date.now();
while (!exited && Date.now() - t0 < 600000) {
  let note = '';
  try { note = fs.readFileSync(`${result}.workers`, 'utf8'); } catch { /* not yet */ }
  if (note !== said) {
    said = note;
    // Allowed on the Desk: the person asks it to run the tests (the Desk's Reply route), so it works while the Desk is looked at.
    if (/^allowed/.test(note)) { const r = await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly' }); add('workercheck_reply_through_stream', r.status === 200 && r.body && r.body.via === 'stream', JSON.stringify(r)); }
    // Step 2: its own question once it is back on cards; a turn to stop, then one to stop and say this.
    if (note === 'back to cards') { await until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working ? w : null; }, 20000); await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me twice which tests' }); }
    if (note === 'answered') { await until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working ? w : null; }, 20000); await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly again' }); }
    if (note === 'stopped') { await until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working ? w : null; }, 20000); await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly once more' }); }
    // Step 3: a turn with your answer and a steer in it, for the Mac's Trace: the probe (allowed here), then the tests
    // slowly, steered; the self-test is told once it runs.
    if (note === 'stopped and said') {
      await until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working ? w : null; }, 20000);
      const n0 = (await B.cards()).filter((c) => c.kind === 'permission').length;
      await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Check the probe, then run the tests slowly' });
      const pc = await until(async () => (await B.cards()).filter((c) => c.kind === 'permission').length > n0 && (await B.cards()).find((c) => c.kind === 'permission' && c.state === 'open'), 20000);
      if (pc) await B.post('/api/checkpoints/answer', { id: pc.id, approve: true, allow: 'once', by: 'phone' });
      await until(async () => { const w = await B.work(); return w && w.stream && w.stream.working && /^Running npm test/.test((w.stream.now || {}).text || '') ? w : null; }, 20000);
      const st = await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Skip the low E strums, that recording clips' });
      add('workercheck_trace_turn_steered', st.status === 200 && st.body && st.body.steered === true, JSON.stringify(st));
      await sleep(4000);
      fs.writeFileSync(`${result}.script`, 'trace ready');
    }
    // Step 3: its question whose options have previews, once its turn is stopped.
    if (note === 'trace shown') {
      const w0 = await B.work();
      await B.post('/api/workers/stop', { work: w0 && w0.id });
      await until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working ? w : null; }, 30000);
      await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask with previews which readout' });
    }
  }
  await sleep(100);
}
if (!exited) appRun.kill();

let r = null;
try { r = JSON.parse(fs.readFileSync(result, 'utf8')); } catch { console.log(`workercheck: no result; see ${path.join(T, 'app.log')}`); B.stop(); process.exit(1); }
const flog = B.flog();
add('workercheck_allow_once_reached_the_worker', flog.some((x) => x.ran === 'echo ravenry-probe > probe.txt') && fs.readFileSync(path.join(B.proj, 'probe.txt'), 'utf8').trim() === 'ravenry-probe');
add('workercheck_open_in_terminal_ran_its_tui', flog.some((x) => x.mode === 'tui' && x.argv[0] === '--resume'));
// Step 2: what reached the worker from the Desk's presses.
add('workercheck_steer_reached_the_running_turn', flog.some((x) => x.steered === 'Skip the low E strums, that recording clips'));
add('workercheck_question_answers_went_back_together', flog.some((x) => x.answered && x.answered['Which tests should run first?'] === 'smoke (Recommended)' && x.answered['Which branch should they run on?'] === 'dev'), JSON.stringify(flog.filter((x) => x.answered)));
add('workercheck_stop_interrupted_its_turn', flog.filter((x) => x.got && x.got.type === 'control_request' && x.got.request.subtype === 'interrupt').length >= 3);
add('workercheck_stop_and_say_this_sent_the_words_after', flog.some((x) => x.got && x.got.type === 'user' && x.got.message.content === 'Say pineapple') && !flog.some((x) => x.steered === 'Say pineapple'));
// Step 3: the preview pick, picked on the Desk, went back as its answer.
add('workercheck_preview_pick_answer_went_back', flog.some((x) => x.answered && x.answered['Which chord readout?'] === 'Diagram'), JSON.stringify(flog.filter((x) => x.answered)));
add('workercheck_back_to_cards_resumed_the_stream', flog.filter((x) => x.mode === 'print').length >= 2 && flog.filter((x) => x.mode === 'print')[1].argv.includes('--resume'));
B.stop();
for (const c of checks) { r.checks.push(c); if (!c.ok) r.failed++; }
for (const c of r.checks) console.log(`${c.ok ? 'pass' : 'FAIL'} ${c.name}${c.detail && !c.ok ? ': ' + String(c.detail).replace(/\n/g, '\\n').slice(0, 600) : ''}`);
console.log(`workercheck: ${r.checks.length} checks, ${r.failed} failed; pictures in ${OUT}`);
if (!r.failed) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* kept */ } }
process.exit(r.failed ? 1 : 0);

// ------------------------------------------------------------ --codex

async function codexCheck() {
  const w0 = await B.work();
  const started = await B.post('/api/workers/start', { work: w0 && w0.id, assistant: 'codex' });
  add('codex_started_on_cards', started.status === 200 && started.body && started.body.assistant === 'codex', JSON.stringify(started));
  const sf = `ravenry:${started.body && started.body.pane}`;
  await until(async () => (await B.cards()).some((c) => c.kind === 'permission' && c.state === 'open'), 20000);
  const user = path.join(T, 'user');
  fs.mkdirSync(user, { recursive: true });
  fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
  const result = path.join(OUT, 'sidetest.json');
  fs.rmSync(result, { force: true });
  const env = { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: B.run, RAVENRY_STATE_DIR: path.join(T, 'app-state'), RAVENRY_DESKTOP_DATA: path.join(T, 'desktop'), RAVENRY_HUB_URL: B.base, RAVENRY_MAC_HUB_HOME: B.home, RAVENRY_MAC_SEEN_OFF: '1' };
  const appRun = spawn(EXE, ['--offscreen', '--socket', B.sock, '--sidetest', result, '--screen', 'workers-codex'], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(T, 'app.log'), 'w')] });
  let exited = false;
  appRun.on('exit', () => { exited = true; });
  const idle = () => until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working ? w : null; }, 20000);
  let said = '';
  const t0 = Date.now();
  while (!exited && Date.now() - t0 < 600000) {
    let note = '';
    try { note = fs.readFileSync(`${result}.workers`, 'utf8'); } catch { /* not yet */ }
    if (note !== said) {
      said = note;
      if (note === 'allowed') { await idle(); await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'edit notes' }); }
      if (note === 'files allowed') { await idle(); await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me twice which tests' }); }
      // A turn with your answer in it, then the tests slowly: the self-test steers it, reads its Trace, stops it.
      if (note === 'answered') {
        await idle();
        const n0 = (await B.cards()).filter((c) => c.kind === 'permission').length;
        await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Check the probe, then run the tests slowly' });
        const pc = await until(async () => (await B.cards()).filter((c) => c.kind === 'permission').length > n0 && (await B.cards()).find((c) => c.kind === 'permission' && c.state === 'open'), 20000);
        if (pc) await B.post('/api/checkpoints/answer', { id: pc.id, approve: true, allow: 'once', by: 'phone' });
      }
    }
    await sleep(100);
  }
  if (!exited) appRun.kill();
  let r = null;
  try { r = JSON.parse(fs.readFileSync(result, 'utf8')); } catch { console.log(`workercheck --codex: no result; see ${path.join(T, 'app.log')}`); B.stop(); process.exit(1); }
  const clog = B.clog();
  add('codex_allow_once_reached_codex', clog.some((x) => x.got && x.got.result && x.got.result.decision === 'accept') && fs.readFileSync(path.join(B.proj, 'probe.txt'), 'utf8').trim() === 'ravenry-probe');
  add('codex_file_change_allowed_for_the_session', clog.some((x) => x.got && x.got.result && x.got.result.decision === 'acceptForSession') && fs.existsSync(path.join(B.proj, 'notes.txt')));
  add('codex_question_answers_went_back_together', clog.some((x) => x.got && x.got.result && x.got.result.answers && JSON.stringify(x.got.result.answers) === JSON.stringify({ suite: { answers: ['e2e'] }, branch: { answers: ['dev'] } })), JSON.stringify(clog.filter((x) => x.got && x.got.result && x.got.result.answers)));
  add('codex_steer_reached_the_running_turn', clog.some((x) => x.got && x.got.method === 'turn/steer' && x.got.params.input[0].text === 'Skip the low E strums' && x.got.params.expectedTurnId));
  add('codex_stop_interrupted_its_turn', clog.some((x) => x.got && x.got.method === 'turn/interrupt'));
  B.stop();
  for (const c of checks) { r.checks.push(c); if (!c.ok) r.failed++; }
  for (const c of r.checks) console.log(`${c.ok ? 'pass' : 'FAIL'} ${c.name}${c.detail && !c.ok ? ': ' + String(c.detail).replace(/\n/g, '\\n').slice(0, 600) : ''}`);
  console.log(`workercheck --codex: ${r.checks.length} checks, ${r.failed} failed; pictures in ${OUT}`);
  if (!r.failed) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* kept */ } }
  process.exit(r.failed ? 1 : 0);
}

// ------------------------------------------------------------ --opencode, --antigravity

async function moreCheck(kind) {
  const w0 = await B.work();
  const started = await B.post('/api/workers/start', { work: w0 && w0.id, assistant: kind });
  add(`${kind}_started_on_cards`, started.status === 200 && started.body && started.body.assistant === kind, JSON.stringify(started));
  const sf = `ravenry:${started.body && started.body.pane}`;
  await until(async () => (await B.cards()).some((c) => c.kind === 'permission' && c.state === 'open'), 20000);
  const user = path.join(T, 'user');
  fs.mkdirSync(user, { recursive: true });
  fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
  const result = path.join(OUT, 'sidetest.json');
  fs.rmSync(result, { force: true });
  const env = { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: B.run, RAVENRY_STATE_DIR: path.join(T, 'app-state'), RAVENRY_DESKTOP_DATA: path.join(T, 'desktop'), RAVENRY_HUB_URL: B.base, RAVENRY_MAC_HUB_HOME: B.home, RAVENRY_MAC_SEEN_OFF: '1' };
  const appRun = spawn(EXE, ['--offscreen', '--socket', B.sock, '--sidetest', result, '--screen', `workers-${kind}`], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(T, 'app.log'), 'w')] });
  let exited = false;
  appRun.on('exit', () => { exited = true; });
  const idle = () => until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working ? w : null; }, 20000);
  let said = '';
  const t0 = Date.now();
  while (!exited && Date.now() - t0 < 600000) {
    let note = '';
    try { note = fs.readFileSync(`${result}.workers`, 'utf8'); } catch { /* not yet */ }
    if (note !== said) {
      said = note;
      if (note === 'allowed') { await idle(); await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me twice which tests' }); }
      // The tests slowly, allowed from the phone: the self-test steers it, reads its Trace, stops it.
      if (note === 'answered') {
        await idle();
        const n0 = (await B.cards()).filter((c) => c.kind === 'permission').length;
        await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly' });
        const pc = await until(async () => (await B.cards()).filter((c) => c.kind === 'permission').length > n0 && (await B.cards()).find((c) => c.kind === 'permission' && c.state === 'open'), 20000);
        if (pc) await B.post('/api/checkpoints/answer', { id: pc.id, approve: true, allow: 'once', by: 'phone' });
      }
    }
    await sleep(100);
  }
  if (!exited) appRun.kill();
  let r = null;
  try { r = JSON.parse(fs.readFileSync(result, 'utf8')); } catch { console.log(`workercheck --${kind}: no result; see ${path.join(T, 'app.log')}`); B.stop(); process.exit(1); }
  const log = kind === 'opencode' ? B.olog() : B.alog();
  const got = log.filter((x) => x.got).map((x) => x.got);
  if (kind === 'opencode') {
    add('opencode_allow_once_reached_opencode', got.some((g) => /^\/permission\/.+\/reply$/.test(g.path || '') && g.body.reply === 'once') && fs.readFileSync(path.join(B.proj, 'probe.txt'), 'utf8').trim() === 'ravenry-probe');
    add('opencode_question_answers_went_back_together', got.some((g) => /^\/question\/.+\/reply$/.test(g.path || '') && JSON.stringify(g.body.answers) === JSON.stringify([['e2e'], ['dev']])), JSON.stringify(got.filter((g) => /question/.test(g.path || ''))));
    add('opencode_steer_reached_the_running_turn', got.some((g) => /prompt_async$/.test(g.path || '') && g.body.parts[0].text === 'Skip the low E strums'));
    add('opencode_stop_aborted_its_turn', got.some((g) => /\/abort$/.test(g.path || '')));
  } else {
    add('antigravity_allow_once_reached_agy', got.some((g) => g.result && g.result.outcome && g.result.outcome.optionId === 'allow') && fs.readFileSync(path.join(B.proj, 'probe.txt'), 'utf8').trim() === 'ravenry-probe');
    add('antigravity_question_answers_went_back_together', got.some((g) => g.result && g.result.action === 'accept' && JSON.stringify(g.result.content) === JSON.stringify({ q1: '2', q2: '2' })), JSON.stringify(got.filter((g) => g.result && g.result.action)));
    add('antigravity_steer_reached_the_running_turn', got.some((g) => g.method === 'session/prompt' && g.params.prompt[0].text === 'Skip the low E strums'));
    add('antigravity_stop_cancelled_its_turn', got.some((g) => g.method === 'session/cancel'));
  }
  B.stop();
  for (const c of checks) { r.checks.push(c); if (!c.ok) r.failed++; }
  for (const c of r.checks) console.log(`${c.ok ? 'pass' : 'FAIL'} ${c.name}${c.detail && !c.ok ? ': ' + String(c.detail).replace(/\n/g, '\\n').slice(0, 600) : ''}`);
  console.log(`workercheck --${kind}: ${r.checks.length} checks, ${r.failed} failed; pictures in ${OUT}`);
  if (!r.failed) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* kept */ } }
  process.exit(r.failed ? 1 : 0);
}

// ------------------------------------------------------------ --failures

async function failuresCheck() {
  const w0 = await B.work();
  const started = await B.post('/api/workers/start', { work: w0 && w0.id, assistant: 'claude' });
  add('failures_started_on_cards', started.status === 200, JSON.stringify(started));
  let paneId = started.body && started.body.pane;
  let sf = `ravenry:${paneId}`;
  // Its first turn (the probe), allowed: then the Desk has only its calls.
  const p0 = await until(async () => (await B.cards()).find((c) => c.kind === 'permission' && c.state === 'open'), 20000);
  if (p0) await B.post('/api/checkpoints/answer', { id: p0.id, approve: true, allow: 'once' });
  const idle = () => until(async () => { const w = await B.work(); return w && w.stream && w.stream.drive === 'cards' && !w.stream.working ? w : null; }, 30000);
  await idle();
  const user = path.join(T, 'user');
  fs.mkdirSync(user, { recursive: true });
  fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
  const result = path.join(OUT, 'sidetest.json');
  fs.rmSync(result, { force: true });
  const env = { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: B.run, RAVENRY_STATE_DIR: path.join(T, 'app-state'), RAVENRY_DESKTOP_DATA: path.join(T, 'desktop'), RAVENRY_HUB_URL: B.base, RAVENRY_MAC_HUB_HOME: B.home, RAVENRY_MAC_SEEN_OFF: '1' };
  const appRun = spawn(EXE, ['--offscreen', '--socket', B.sock, '--sidetest', result, '--screen', 'workers-failures'], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(T, 'app.log'), 'w')] });
  let exited = false;
  appRun.on('exit', () => { exited = true; });
  const reply = (text) => B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text });
  let said = '';
  const t0 = Date.now();
  while (!exited && Date.now() - t0 < 600000) {
    let note = '';
    try { note = fs.readFileSync(`${result}.workers`, 'utf8'); } catch { /* not yet */ }
    if (note !== said) {
      said = note;
      if (note === 'untested') { await idle(); await reply('go quiet now'); }
      if (note === 'stuck') { await idle(); await reply('new protocol, please'); }
      if (note === 'fallback') { await idle(); fs.writeFileSync(AUTH, 'out'); await reply('Say hi'); }
      // Signing in, in its pane: the person types there (through the pane's daemon).
      if (note === 'signing in') {
        await until(() => /Paste the code/.test(B.screen(paneId)) || null, 10000);
        await B.dc.request('pane.send', { pane: paneId, input: [{ text: 'signed in', mode: 'typed' }, { key: 'Enter' }] }).catch(() => null);
      }
      if (note === 'signed in') { await idle(); await reply('hit the limit'); }
      // Codex next, for its MCP forms: the Claude Code worker's pane closed, a Codex one started on the same work.
      if (note === 'limit') {
        await B.dc.request('pane.close', { pane: paneId }).catch(() => null);
        await until(async () => { const w = await B.work(); return w && !(w.stream && w.stream.drive === 'cards' && !w.stream.died) ? w : null; }, 20000);
        await sleep(1500);
        const cx = await B.post('/api/workers/start', { work: w0 && w0.id, assistant: 'codex' });
        add('failures_codex_started', cx.status === 200, JSON.stringify(cx));
        paneId = cx.body && cx.body.pane;
        sf = `ravenry:${paneId}`;
        const pc = await until(async () => (await B.cards()).find((c) => c.kind === 'permission' && c.state === 'open'), 20000);
        if (pc) await B.post('/api/checkpoints/answer', { id: pc.id, approve: true, allow: 'once' });
        await idle();
        await reply('mcp form');
      }
      if (note === 'mcp form') { await idle(); await reply('mcp link'); }
    }
    await sleep(100);
  }
  if (!exited) appRun.kill();
  let r = null;
  try { r = JSON.parse(fs.readFileSync(result, 'utf8')); } catch { console.log(`workercheck --failures: no result; see ${path.join(T, 'app.log')}`); B.stop(); process.exit(1); }
  const flog = B.flog();
  const clog = B.clog();
  add('failures_stop_interrupted_the_quiet_turn', flog.some((x) => x.quiet && x.stopped));
  add('failures_signin_ran_its_own_login_in_its_pane', flog.some((x) => x.mode === 'login' && x.argv.join(' ') === 'auth login') && flog.some((x) => x.login === 'done') && fs.readFileSync(AUTH, 'utf8') === 'in');
  add('failures_fallback_ran_its_terminal', flog.some((x) => x.mode === 'tui'));
  add('failures_mcp_form_content_went_back', clog.some((x) => x.mcp === 'form' && JSON.stringify(x.content) === JSON.stringify({ team: 'design', urgent: true })), JSON.stringify(clog.filter((x) => x.mcp)));
  add('failures_mcp_link_declined', clog.some((x) => x.mcp === 'link' && x.action === 'decline'));
  B.stop();
  for (const c of checks) { r.checks.push(c); if (!c.ok) r.failed++; }
  for (const c of r.checks) console.log(`${c.ok ? 'pass' : 'FAIL'} ${c.name}${c.detail && !c.ok ? ': ' + String(c.detail).replace(/\n/g, '\\n').slice(0, 600) : ''}`);
  console.log(`workercheck --failures: ${r.checks.length} checks, ${r.failed} failed; pictures in ${OUT}`);
  if (!r.failed) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* kept */ } }
  process.exit(r.failed ? 1 : 0);
}
