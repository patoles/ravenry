#!/usr/bin/env node
// A Codex worker on cards, end to end (docs/WORKERS.md, phase 3 step 4): Codex
// on its app-server, run by server/workerrun.mjs --assistant codex. First the
// recorded runs of the person's own codex (hub/tools/fixtures/workers/
// codex-run*.jsonl, Codex 0.166.0) replayed through its transport
// (server/workercodex.mjs), then a real ravenryd and a board on scratch data
// with the stand-in (tools/fake-codex-app-server.mjs, from the protocol's own
// schema and those runs); never a model run.
//
//   - the replays: its calls (the command as its shell's inner words, a file
//     written, a command refused), its requests (the decisions each offers:
//     the measured command approval has no "for this session" and refuses
//     with cancel), its question (id, options, isOther), its plan's window;
//   - a model the account refuses: the same words again on the fallback;
//   - POST /api/workers/start { assistant: codex }: its pane labelled worker,
//     stream, codex, running the runner, which starts `codex app-server
//     --listen stdio://` (never an API key in its environment);
//   - its command's approval is the permission card A: "Codex asks", Shell in
//     the folder, Allow once, no "for this session" (no command approval
//     recorded offers it), no Edit, Refuse, the reason box; Allow once from
//     the phone runs it; refused with a reason: cancel, then the reason as its
//     next turn;
//   - a file change: its file and lines, "Allow its file changes for this
//     session"; refused with a reason: decline, the reason steered into its
//     turn; allowed for the session: the file is written;
//   - its questions (requestUserInput): one card at a time ("Codex asks",
//     Question 1 of 2), answered from the phone and in words, both back by
//     question id; a secret: ravenry's secret card, its value to Codex and
//     nowhere else (not in Ravenry's files, its log, the board's state);
//   - Reply through its stream; Steer (turn/steer with the running turn's
//     id); Stop (turn/interrupt); Stop and say this (the words as the next
//     turn, after the stopped one ended);
//   - its plan's window on its session (stream.usage) and the Trace's calls;
//   - Open in terminal (`codex --no-daemon resume <thread>` in the same pane,
//     thread/unsubscribe first) and Back to cards (thread/resume of the same
//     thread): its file changes allowed for the session are not asked again
//     in the new app-server;
//   - its setting: "Codex workers run on cards", off, on, off.
//
// Usage: [RAVENRYD_BIN=../daemon/ravenryd] node tools/worker-codex-test.mjs
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startWorkerBoard, until } from './worker-fixture.mjs';
import { codexTransport, usageOf, innerCommand, tuiArgs, decisionsOf, isRefusal } from '../server/workercodex.mjs';
import { callOf } from '../server/workerclaude.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FIX = path.join(ROOT, 'tools', 'fixtures', 'workers');
const BIN = path.resolve(process.env.RAVENRYD_BIN || path.join(ROOT, '..', 'daemon', 'ravenryd'));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'worker-codex-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1500)}`); if (!ok) fails++; };
process.on('SIGINT', () => process.exit(130));

// ------------------------------------------------------------ the recorded runs, replayed through its transport

function replay(file) {
  const st = { cwd: '{{CWD}}', session: null, sessionRules: [], state: 'idle', working: false, request: null, now: null, said: null, limit: null };
  const journal = [];
  const sent = [];
  const requests = [];
  const rt = {
    st, NAME: 'Codex', C: { dim: 0, bad: 0, run: 0, read: 0, said: 0, asks: 0, you: 0 }, one: (s) => String(s), col: (_c, s) => s,
    write: () => {}, journal: (o) => journal.push(o), say: () => {}, note: () => {}, callOf: (n, i) => callOf(n, i, st.cwd),
    sayNow: () => {}, closeRequest: () => ({ ok: true }), clearStopTimers: () => {}, turnOver: () => {}, afterTurn: [], send: (o) => { sent.push(o); return true; },
  };
  const cx = codexTransport(rt);
  for (const line of fs.readFileSync(path.join(FIX, file), 'utf8').split('\n')) {
    if (!line || line.startsWith('>>')) continue;
    const e = JSON.parse(line);
    if (e.id != null && !e.method) continue; // answers to the recording's own client
    cx.onMessage(e);
    if (e.id != null && e.method) { requests.push(st.request ? JSON.parse(JSON.stringify(st.request)) : { none: e.method }); st.request = null; }
  }
  return { st, journal, sent, requests };
}
{
  const r1 = replay('codex-run1-perm-filechange-cancel.jsonl');
  const calls = r1.journal.filter((x) => x.k === 'call');
  check('replay, the recorded permission run: its calls as the calls page reads them (the shell\'s inner command, the file it wrote)', calls.length === 3 && calls[0].name === 'Bash' && calls[0].input.command === 'echo ravenry-probe > probe.txt' && calls[1].name === 'Write' && /notes\.txt$/.test(calls[1].input.file_path) && calls[2].input.command === 'rm probe.txt', calls);
  const [a, b, c] = r1.requests;
  check('replay: the measured command request offers Allow once and Refuse (cancel), no "for this session"', a && a.codexKind === 'command' && a.decisions.once === 'accept' && a.decisions.session === null && a.decisions.refuse === 'cancel' && a.input.command === 'echo ravenry-probe > probe.txt', a);
  check('replay: the file change request names its file from the item started before it, with its lines', b && b.codexKind === 'fileChange' && /notes\.txt$/.test(b.input.file_path) && b.input.plus === 1 && b.decisions.session === 'acceptForSession' && b.decisions.refuse === 'decline', b);
  check('replay: the third, refused with cancel, ends its item declined and the turn interrupted', c && c.input.command === 'rm probe.txt' && r1.journal.some((x) => x.k === 'result' && x.err && /refused/.test(x.text)) && r1.journal.some((x) => x.k === 'end' && x.stopped), r1.journal.slice(-4));
  check('replay: its plan\'s window, from its rate limits (2% of 30 days, plan free)', JSON.stringify(usageOf(r1.st.limit)) === JSON.stringify({ percent: 2, window: '30 days', resetsAt: usageOf(r1.st.limit).resetsAt, plan: 'free', reached: false, words: '2% of its 30-day limit' }), usageOf(r1.st.limit));
  const r2 = replay('codex-run2-resume-steer.jsonl');
  check('replay, the recorded steer: one turn, the steered words a user item inside it (not a call), its reply says them', r2.journal.filter((x) => x.k === 'end').length === 1 && r2.journal.some((x) => x.k === 'said' && /banana/.test(x.text)) && r2.journal.filter((x) => x.k === 'call').length === 1, r2.journal);
  const r3 = replay('codex-run3-question.jsonl');
  const q = r3.requests[0];
  check('replay, the recorded question (requestUserInput): its id, its options with what they mean, its own words allowed', q && q.kind === 'question' && q.questions[0].key === 'test_suite' && q.questions[0].options.map((o) => o.label).join() === 'unit,e2e' && q.questions[0].other === true && q.questions[0].secret === false, q);
  check('its terminal: codex --no-daemon resume <thread>, measured to parse on 0.166.0', JSON.stringify(tuiArgs('t1')) === JSON.stringify(['--no-daemon', 'resume', 't1']));
  check('a shell call\'s own words', innerCommand("/bin/zsh -lc 'echo it'\\''s > a.txt'") === "echo it's > a.txt" && innerCommand('/bin/zsh -lc "ls -la"') === 'ls -la');
  check('decisions: never the rule kept in the person\'s files (acceptWithExecpolicyAmendment)', JSON.stringify(decisionsOf('command', ['accept', { acceptWithExecpolicyAmendment: {} }, 'cancel'])) === JSON.stringify({ once: 'accept', session: null, refuse: 'cancel' }));
  check('a refused model is told by its words', isRefusal("The 'gpt-5.4' model is not supported when using Codex with a ChatGPT account.") && !isRefusal('rate limited'));
  check('Claude Code\'s window too (its rate_limit_event), in the same shape', JSON.stringify(usageOf({ status: 'allowed', unifiedWindows: { seven_day: { utilization: 0.58, resetsAt: 1796184000, status: 'allowed' } } })) === JSON.stringify({ percent: 58, window: '7 days', resetsAt: new Date(1796184000 * 1000).toISOString(), plan: null, reached: false, words: '58% of its 7-day limit' }));
}

// ------------------------------------------------------------ a model the account refuses (the runner alone)
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvcx-'));
  const W = path.join(T, 'refuse');
  fs.mkdirSync(W, { recursive: true });
  const LOG = path.join(T, 'refuse.jsonl');
  const bin = path.join(T, 'codex-refuse');
  fs.writeFileSync(bin, `#!/bin/sh\nexport FAKE_CODEX_LOG='${LOG}' FAKE_CODEX_REFUSE=gpt-5.4 FAKE_CODEX_HOME='${path.join(T, 'ch2')}'\nexec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-codex-app-server.mjs')}' "$@"\n`, { mode: 0o755 });
  const pf = path.join(T, 'refuse-prompt.txt');
  fs.writeFileSync(pf, 'Say hello');
  const r = spawn(process.execPath, [path.join(ROOT, 'server', 'workerrun.mjs'), '--dir', D, '--assistant', 'codex', '--model', 'gpt-5.4', '--fallback', 'gpt-6-luna', '--prompt', pf, '--', bin], { cwd: W, stdio: 'ignore' });
  const st = () => { try { return JSON.parse(fs.readFileSync(path.join(D, 'status.json'), 'utf8')); } catch { return {}; } };
  const done = await until(() => (st().said && /Heard: Say hello/.test(st().said.text) ? st() : null), 15000);
  const lines = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  const starts = lines.filter((x) => x.got && x.got.method === 'turn/start');
  check('a model the account refuses: the turn fails, and the same words go again on the fallback (codexModel, else Codex\'s default)', !!done && done.model === 'gpt-6-luna' && starts.length === 2 && !starts[0].got.params.model && starts[1].got.params.model === 'gpt-6-luna' && !done.error && lines[0].argv.join(' ').includes('-c model="gpt-5.4"'), JSON.stringify({ starts: starts.map((x) => x.got.params), st: st() }));
  r.kill('SIGTERM');
  await sleep(300);
  try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ }
}

if (!fs.existsSync(BIN)) { console.log(`SKIP  the board part: no ravenryd at ${BIN} (set RAVENRYD_BIN)`); process.exit(fails ? 1 : 0); }

// ------------------------------------------------------------ the board

const B = await startWorkerBoard({ T, bin: BIN, env: { FAKE_CODEX_SLOW_MS: '20000' } });
const { base, post, work, cards, panes, answerOnPhone, clog } = B;
const PROJ = B.proj, MC = B.mc;
const get = async (p) => (await fetch(base + p)).json();
const w0 = await work();
check('the piece of work is on the board, no session', !!w0 && !(w0.sessions || []).some((s) => s.live), B.log().slice(-1500));
if (!w0) process.exit(1);

// The setting first: "Codex workers run on cards", off until the person turns it on.
const s0 = await get('/api/settings/assistant');
check('its setting: in the assistant settings beside Claude Code\'s, off', s0.workerCards && s0.workerCards.codex === false && s0.workerCards.claude === false, s0);
const son = await post('/api/settings/assistant', { workerCards: { codex: true } });
const sonState = await until(async () => { const st = await B.state(); return st.assistants && st.assistants.workerCards && st.assistants.workerCards.codex === true ? st : null; }, 8000);
check('turned on: saved, Claude Code\'s left as it was, and said on the board', son.status === 200 && son.body.workerCards.codex === true && son.body.workerCards.claude === false && !!sonState && /new work runs on cards for Codex/.test(B.log()), JSON.stringify(son.body).slice(0, 300));
const soff = await post('/api/settings/assistant', { workerCards: { codex: false } });
check('and off again', soff.status === 200 && soff.body.workerCards.codex === false);

// ------------------------------------------------------------ start

const started = await post('/api/workers/start', { work: w0.id, assistant: 'codex' });
check('POST /api/workers/start { assistant: codex }: it runs on cards', started.status === 200 && started.body.assistant === 'codex' && !!started.body.pane, JSON.stringify(started) + B.log().slice(-1200));
const paneId = started.body && started.body.pane;
const sf = `ravenry:${paneId}`;
const p0 = (await panes()).find((p) => p.id === paneId);
const L = (p0 && p0.labels) || {};
check('its pane: labelled worker, stream, its piece of work, codex; running the runner for codex', !!p0 && L['ravenry.role'] === 'worker' && L['ravenry.transport'] === 'stream' && L['ravenry.work'] === w0.id && L['ravenry.session'] === 'codex' && /workerrun\.mjs/.test((p0.command || []).join(' ')) && (p0.command || []).join(' ').includes('--assistant codex'), JSON.stringify(p0));
const srv = await until(async () => clog().find((x) => x.mode === 'app-server') || null, 10000);
check('the runner started the person\'s codex as `codex app-server --listen stdio://`, its own (never the shared daemon)', !!srv && srv.argv.slice(0, 3).join(' ') === 'app-server --listen stdio://', JSON.stringify(srv));
const init = await until(async () => clog().find((x) => x.got && x.got.method === 'initialize') || null);
const tstart = await until(async () => clog().find((x) => x.got && x.got.method === 'thread/start') || null);
check('initialize, then thread/start in its folder (no approval policy or sandbox of Ravenry\'s: the person\'s config decides)', !!init && !!tstart && tstart.got.params.cwd === PROJ && tstart.got.params.approvalPolicy === undefined && tstart.got.params.sandbox === undefined, JSON.stringify(tstart));

// ------------------------------------------------------------ its command's approval: the permission card A

const openCard = (not = [], kind = 'permission') => until(async () => (await cards()).find((c) => c.kind === kind && c.state === 'open' && !not.includes(c.id)) || null, 15000);
const c1 = await openCard();
const pw = c1 && c1.words && c1.words.permission;
check('its command\'s approval is a permission card, keyed to the piece of work, the command as its shell runs it', !!c1 && c1.workId === w0.id && c1.assistant === 'codex' && c1.permission.tool === 'Bash' && c1.permission.command === 'echo ravenry-probe > probe.txt' && c1.pane === paneId, JSON.stringify(c1) + B.log().slice(-1200));
check('its words: Codex asks, Shell in the folder, Allow once, no "for this session" (no command approval recorded offers it), no Edit, Refuse, the reason box', !!pw && pw.lead === 'Codex asks' && pw.where === 'Shell · in …/Projects/chord-lab' && pw.once === 'Allow once' && pw.session === null && pw.edit === null && pw.refuse === 'Refuse' && pw.reason === 'Or refuse with a reason' && /Codex runs it itself/.test(pw.own.text), JSON.stringify(pw));
const ws1 = await until(async () => { const w = await work(); return w && w.stream && w.stream.asks === 'permission' ? w : null; });
check('the piece of work says cards, asking, its Now line from the stream', !!ws1 && ws1.stream.drive === 'cards' && /echo ravenry-probe/.test((ws1.stream.now && ws1.stream.now.text) || ''), JSON.stringify(ws1 && ws1.stream));
const editTry = await post('/api/checkpoints/answer', { id: c1.id, approve: true, command: 'echo other > probe.txt' });
check('Edit is refused: Codex runs a command as it asked', editTry.status === 400, JSON.stringify(editTry));
const r1 = await answerOnPhone({ id: c1.id, approve: true, allow: 'once', by: 'phone' });
check('Allow once from the phone: taken', r1.status === 200 && r1.body && r1.body.checkpoint.state === 'answered' && r1.body.checkpoint.words.after.head === 'Allowed once', r1.text);
const dec1 = await until(async () => clog().find((x) => x.got && x.got.result && x.got.result.decision) || null);
const ran1 = await until(async () => clog().find((x) => x.ran) || null);
check('its answer went back on the same request (accept), and the command ran in its folder', !!dec1 && dec1.got.result.decision === 'accept' && !!ran1 && fs.readFileSync(path.join(PROJ, 'probe.txt'), 'utf8').trim() === 'ravenry-probe', JSON.stringify(dec1));
const sid = await until(async () => { const j = JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')); const w = j.workers.find((x) => x.pane === paneId); return w && w.session ? w.session : null; });
check('its thread, named by Codex, is the worker\'s session for the hub', typeof sid === 'string' && sid.length > 20, sid);
const log1 = await until(async () => { const s = B.screen(paneId); return /Allowed once, from the phone/.test(s) && /Said\s+done/.test(s) ? s : null; });
check('its pane is its live log: Codex on its model and thread, the call it asked for, your answer, what it said', !!log1 && /Codex 0\.166\.0 on gpt-6-luna, thread/.test(log1) && /Asks\s+Shell echo ravenry-probe/.test(log1), B.screen(paneId));

// ------------------------------------------------------------ Reply through its stream

const rp = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Also say hi' });
const heard = await until(async () => clog().find((x) => x.got && x.got.method === 'turn/start' && x.got.params.input[0].text === 'Also say hi') || null);
check('Reply on the Desk reaches it as a turn (turn/start on its thread), never typed', rp.status === 200 && rp.body.via === 'stream' && !!heard && heard.got.params.threadId === sid, JSON.stringify(rp));

// ------------------------------------------------------------ a command refused with a reason

await until(async () => { const w = await work(); return w && w.stream && !w.stream.working && /Heard: Also say hi/.test((w.stream.now || {}).text || '') ? w : null; });
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'probe again' });
const c2 = await openCard([c1.id]);
check('the next command asks again (allowed once): its card, again with no "for this session"', !!c2 && c2.words.permission.session === null, JSON.stringify(c2 && c2.words.permission));
const sess2 = await post('/api/checkpoints/answer', { id: c2 && c2.id, approve: true, allow: 'session' });
check('and Allow for this session is refused on it', sess2.status >= 400, JSON.stringify(sess2));
const r2 = await post('/api/checkpoints/answer', { id: c2 && c2.id, decline: true, reason: 'not on this branch' });
const dec2 = await until(async () => clog().find((x) => x.got && x.got.result && x.got.result.decision === 'cancel') || null);
const reason2 = await until(async () => clog().find((x) => x.got && x.got.method === 'turn/start' && /The person refused that\. Their reason: not on this branch/.test(x.got.params.input[0].text)) || null, 10000);
check('refused with a reason: cancel (its turn ends), then the reason as its next turn', r2.status === 200 && r2.body.checkpoint.state === 'declined' && !!dec2 && !!reason2, JSON.stringify(r2) + JSON.stringify(dec2));

// ------------------------------------------------------------ a file change

await until(async () => { const w = await work(); return w && w.stream && !w.stream.working && /Heard: The person refused that/.test((w.stream.now || {}).text || '') ? w : null; }, 15000);
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'edit notes' });
const c3r = await openCard([c1.id, c2 && c2.id]);
check('its file change offers "for this session" (FileChangeApprovalDecision)', !!c3r && c3r.permission.tool === 'Write' && !!c3r.words.permission.session, JSON.stringify(c3r && c3r.words.permission));
const r3r = await post('/api/checkpoints/answer', { id: c3r && c3r.id, decline: true, reason: 'not yet' });
const dec3r = await until(async () => clog().find((x) => x.got && x.got.result && x.got.result.decision === 'decline') || null);
const steer3r = await until(async () => clog().find((x) => x.got && x.got.method === 'turn/steer' && /The person refused that\. Their reason: not yet/.test(x.got.params.input[0].text)) || null, 10000);
const said3r = await until(async () => { const t = await (await fetch(`${base}/api/desk/trace?key=${encodeURIComponent(`chord-lab/${sf}`)}`)).json(); return t.reply && /Refused, so I left notes\.txt alone\. You said: The person refused that\. Their reason: not yet/.test(t.reply.text) ? t : null; }, 15000);
check('a file change refused with a reason: decline (its turn goes on), the reason steered into it', r3r.status === 200 && !!dec3r && !!steer3r && !!said3r && !fs.existsSync(path.join(PROJ, 'notes.txt')), JSON.stringify(r3r) + JSON.stringify((await work()).stream));
await until(async () => { const w = await work(); return w && w.stream && !w.stream.working ? w : null; });
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'edit notes' });
const c3 = await openCard([c1.id, c2 && c2.id, c3r && c3r.id]);
const fw = c3 && c3.words && c3.words.permission;
check('its file change: a permission card with the file, its lines, "Allow its file changes for this session"', !!c3 && c3.permission.tool === 'Write' && /notes\.txt$/.test(c3.permission.file) && c3.permission.plus === 1 && !!fw && fw.where === 'File change · in …/Projects/chord-lab · +1 \u22120' && fw.command === 'notes.txt' && fw.session && fw.session.before === 'Allow its file changes' && fw.edit === null, JSON.stringify(c3));
const r3 = await post('/api/checkpoints/answer', { id: c3 && c3.id, approve: true, allow: 'session' });
const dec3 = await until(async () => clog().find((x) => x.got && x.got.result && x.got.result.decision === 'acceptForSession') || null);
const wrote = await until(async () => (fs.existsSync(path.join(PROJ, 'notes.txt')) ? fs.readFileSync(path.join(PROJ, 'notes.txt'), 'utf8') : null));
check('allowed for this session: acceptForSession, the file written', r3.status === 200 && r3.body.checkpoint.words.after.head === 'Allowed for this session' && /its file changes/.test(r3.body.checkpoint.words.after.text) && !!dec3 && wrote === 'hello\n', JSON.stringify(r3.body && r3.body.checkpoint.words.after));

// ------------------------------------------------------------ its questions

await until(async () => { const w = await work(); return w && w.stream && !w.stream.working ? w : null; });
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me twice which tests' });
const q1 = await openCard([], 'ask');
const qw = q1 && q1.words && q1.words.question;
check('its question (requestUserInput) is an ask card: Codex asks, Question 1 of 2, its options with what they mean, its own words allowed', !!q1 && q1.question && q1.assistant === 'codex' && q1.title === 'Which tests should run first?' && JSON.stringify(q1.options) === JSON.stringify(['unit', 'e2e']) && q1.free_text === true && !!qw && qw.lead === 'Codex asks' && qw.step === 'Question 1 of 2' && qw.options[1].sub === 'In a browser, about two minutes.', JSON.stringify(q1));
const qa1 = await answerOnPhone({ id: q1.id, choice: 1, by: 'phone' });
const q2 = await openCard([q1.id], 'ask');
const qa2 = await post('/api/checkpoints/answer', { id: q2 && q2.id, text: 'dev, please' });
const ans = await until(async () => clog().find((x) => x.got && x.got.result && x.got.result.answers && x.got.result.answers.suite) || null);
check('answered from the phone, then in words: both go back together, by question id', qa1.status === 200 && qa2.status === 200 && !!q2 && q2.words.question.step === 'Question 2 of 2' && !!ans && JSON.stringify(ans.got.result.answers) === JSON.stringify({ suite: { answers: ['e2e'] }, branch: { answers: ['dev, please'] } }), JSON.stringify(ans));
const qr = await until(async () => { const w = await work(); return w && w.stream && /You answered: e2e; dev, please/.test((w.stream.now || {}).text || '') ? w : null; });
check('it went on with the answers', !!qr, JSON.stringify((await work()).stream));

// A secret.
await until(async () => { const w = await work(); return w && w.stream && !w.stream.working ? w : null; });
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask for a token' });
const sc = await openCard([], 'secret');
check('a question that asks for a secret (isSecret) is ravenry\'s secret card: Codex needs a secret, its question', !!sc && sc.question && sc.assistant === 'codex' && sc.title === 'Paste the deploy token for the staging server.' && sc.words.heading === 'Codex needs a secret' && sc.workId === w0.id, JSON.stringify(sc));
const TOKEN = `tok-${crypto.randomBytes(9).toString('hex')}`;
const sa = await answerOnPhone({ id: sc && sc.id, secret: TOKEN, by: 'phone' });
const sha = crypto.createHash('sha256').update(TOKEN).digest('hex');
const gotSecret = await until(async () => clog().find((x) => x.secretSha) || null);
check('the secret reaches Codex (its answer by question id), and the card says so without it', sa.status === 200 && sa.body.checkpoint.state === 'answered' && !JSON.stringify(sa.body).includes(TOKEN) && /Sent to Codex/.test(sa.body.checkpoint.words.after.text) && !!gotSecret && gotSecret.secretSha === sha, sa.text);
await until(async () => { const w = await work(); return w && w.stream && !w.stream.working ? w : null; });
const grepTree = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) { if (grepTree(f)) return f; } else if (e.isFile()) { try { if (fs.readFileSync(f).includes(TOKEN)) return f; } catch { /* a socket */ } } } return null; };
const leaked = grepTree(MC) || (B.log().includes(TOKEN) ? 'the board\'s log' : null) || (JSON.stringify(await B.state()).includes(TOKEN) ? 'the board\'s state' : null) || (B.screen(paneId).includes(TOKEN) ? 'its pane' : null);
check('the secret is nowhere else: not in Ravenry\'s files (status, trace, events, checkpoints), its log, its pane, the board\'s state', !leaked, leaked);

// ------------------------------------------------------------ Steer, Stop, Stop and say this

await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly' });
const ws2 = await until(async () => { const w = await work(); return w && w.stream && w.stream.working && /^Running npm test/.test((w.stream.now || {}).text || '') ? w : null; });
check('mid-turn: it can be steered', !!ws2 && ws2.stream.steer === true, JSON.stringify(ws2 && ws2.stream));
const st1 = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Skip the low E strums' });
const steer = await until(async () => clog().find((x) => x.got && x.got.method === 'turn/steer' && x.got.params.input[0].text === 'Skip the low E strums') || null);
check('Steer: turn/steer into the running turn, with its id', st1.status === 200 && st1.body.steered === true && st1.body.delivered === 'into its turn' && !!steer && steer.got.params.input[0].text === 'Skip the low E strums' && !!steer.got.params.expectedTurnId, JSON.stringify(st1) + JSON.stringify(steer));
const after = await until(async () => { const w = await work(); return w && w.stream && !w.stream.working && /You said: Skip the low E strums/.test(((await get(`/api/desk/trace?key=${encodeURIComponent(`chord-lab/${sf}`)}`)).reply || {}).text || '') ? w : null; }, 40000);
check('the running turn read them: its reply says them', !!after);
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly again' });
await until(async () => { const w = await work(); return w && w.stream && w.stream.working && /^Running npm test/.test((w.stream.now || {}).text || '') ? w : null; });
const t0 = Date.now();
const sp = await post('/api/workers/stop', { work: w0.id });
const stopped = await until(async () => { const w = await work(); return w && w.stream && !w.stream.working ? w : null; }, 10000);
const intr = clog().filter((x) => x.got && x.got.method === 'turn/interrupt');
check('Stop: turn/interrupt on the running turn, at once', sp.status === 200 && !!stopped && intr.length === 1 && !!intr[0].got.params.turnId && Date.now() - t0 < 8000, JSON.stringify(sp));
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly once more' });
await until(async () => { const w = await work(); return w && w.stream && w.stream.working && /^Running npm test/.test((w.stream.now || {}).text || '') ? w : null; });
const ss = await post('/api/workers/stop', { work: w0.id, text: 'Say pineapple' });
const pine = await until(async () => { const w = await work(); return w && w.stream && /Heard: Say pineapple/.test((w.stream.now || {}).text || '') ? w : null; }, 15000);
check('Stop and say this: interrupted, then the words as a turn of their own (never steered into the stopped one)', ss.status === 200 && !!pine && !clog().some((x) => x.got && x.got.method === 'turn/steer' && /pineapple/.test(JSON.stringify(x.got.params))) && clog().filter((x) => x.got && x.got.method === 'turn/interrupt').length === 2, JSON.stringify(ss));

// ------------------------------------------------------------ its plan's window, its Trace

const row = ((await B.state()).desk.sessions || []).find((r) => r.surfaceId === sf) || null;
const sess = ((await B.state()).projects.find((p) => p.id === 'chord-lab') || { sessions: [] }).sessions.find((s) => s.surfaceId === sf);
check('its plan\'s window on its session, where Claude Code\'s shows: 2% of 30 days, plan free; its context', !!sess && sess.stream && sess.stream.assistant === 'codex' && sess.stream.usage && sess.stream.usage.percent === 2 && sess.stream.usage.window === '30 days' && sess.stream.usage.plan === 'free' && sess.stream.usage.words === '2% of its 30-day limit' && sess.stream.context && sess.stream.context.window === 258400, JSON.stringify(sess && sess.stream) + JSON.stringify(row && row.stream));
const tr = await get(`/api/desk/trace?key=${encodeURIComponent(`chord-lab/${sf}`)}`);
const askedP = (tr.calls || []).find((c) => c.kind === 'asked' && c.arg === 'echo ravenry-probe > probe.txt' && c.res && c.res.allowed === 'once');
const editC = (tr.calls || []).find((c) => c.kind === 'edit' && /notes\.txt/.test(c.arg));
const runC = (tr.calls || []).find((c) => c.kind === 'run' && c.arg === 'npm test -- --watch=false' && c.res && c.res.failed === 3);
const steerC = (tr.calls || []).find((c) => c.kind === 'steer' && c.arg === 'Skip the low E strums');
check('its Trace reads its stream as a Claude Code worker\'s: its calls, your answers among them, what you steered, its live log', tr.ok && tr.stream && tr.stream.drive === 'cards' && !!askedP && !!editC && !!runC && !!steerC && (tr.log || []).some((l) => l.kind === 'Asks') && (tr.log || []).some((l) => l.kind === 'Said'), JSON.stringify(tr).slice(0, 1500));

// ------------------------------------------------------------ Open in terminal, Back to cards (its file changes allowed for the session)

await until(async () => { const w = await work(); return w && w.stream && !w.stream.working ? w : null; });
const servers0 = clog().filter((x) => x.mode === 'app-server').length;
const tk = await post('/api/workers/takeover', { work: w0.id });
const tui = await until(async () => clog().find((x) => x.mode === 'tui') || null, 15000);
const unsub = clog().find((x) => x.got && x.got.method === 'thread/unsubscribe');
check('Open in terminal: thread/unsubscribe, its app-server ends, `codex --no-daemon resume <thread>` in the same pane', tk.status === 200 && !!unsub && !!tui && tui.argv.join(' ') === `--no-daemon resume ${sid}`, JSON.stringify(tk) + JSON.stringify(tui && tui.argv));
const lbl = await until(async () => { const p = (await panes()).find((x) => x.id === paneId); return p && p.labels['ravenry.transport'] === 'pty' ? p : null; });
const wt = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'terminal' ? w : null; });
const tuiScreen = await until(async () => /Codex stand-in \(ravenry test\), resumed/.test(B.screen(paneId)) ? true : null);
check('its label says pty, the piece of work says terminal, its terminal is in the pane', !!lbl && !!wt && !!tuiScreen, JSON.stringify({ lbl: !!lbl, wt: !!wt, tuiScreen: !!tuiScreen, screen: B.screen(paneId).slice(-600), stream: (await work()).stream }));
const rtt = await until(async () => { const r = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'typed in the terminal' }); return r.status === 200 ? r : null; }, 15000);
const typedTui = await until(async () => clog().find((x) => x.tui === 'typed in the terminal') || null);
check('a Reply while it is taken over is typed into its terminal', !!rtt && rtt.body.via !== 'stream' && !!typedTui, JSON.stringify(rtt) + B.log().slice(-600));
const hb = await post('/api/workers/handback', { work: w0.id });
const resumed = await until(async () => clog().filter((x) => x.mode === 'app-server').length > servers0 ? clog().find((x) => x.got && x.got.method === 'thread/resume') : null, 20000);
check('Back to cards: its terminal quits, a new app-server resumes the same thread', hb.status === 200 && !!resumed && resumed.got.params.threadId === sid, JSON.stringify(hb) + JSON.stringify(resumed));
await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'cards' ? w : null; });
const cardsBefore = (await cards()).length;
const decBefore = clog().filter((x) => x.got && x.got.result && x.got.result.decision === 'acceptForSession').length;
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'edit notes after the terminal' });
const auto = await until(async () => clog().filter((x) => x.got && x.got.result && x.got.result.decision === 'acceptForSession').length > decBefore ? true : null, 10000);
await sleep(600);
check('its file changes, allowed for this session before its terminal, are not asked again in the new app-server: no card, the runner answers', !!auto && !(await cards()).some((c) => c.kind === 'permission' && c.state === 'open') && (await cards()).length === cardsBefore, B.screen(paneId).slice(-800));

// ------------------------------------------------------------ the pane closed

await B.dc.request('pane.close', { pane: paneId }).catch(() => null);
const ended = await until(async () => { const j = JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')); const w = j.workers.find((x) => x.pane === paneId); return w && w.endedAt ? w : null; }, 15000);
check('closing its pane ends the worker', !!ended && ended.endedBy === 'closed', JSON.stringify(ended));

B.stop();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
