#!/usr/bin/env node
// An Antigravity CLI worker on cards, end to end (docs/WORKERS.md, phase 3
// step 5): Antigravity CLI over ACP (`agy acp`), run by server/workerrun.mjs
// --assistant antigravity. First the recorded runs of the person's own agy
// (hub/tools/fixtures/workers/antigravity-run*.jsonl, 1.5.20) replayed
// through its transport (server/workeracp.mjs), then a real ravenryd and a
// board on scratch data with the stand-in (tools/fake-agy.mjs, from the
// protocol's schema and those runs); never a model run.
//
//   - the replays: its calls (run_command, write_file, edit_file), its
//     permission requests (Allow and Deny only, never an "always"), its
//     ask_question as an elicitation form, a cancel with a request open;
//   - POST /api/workers/start { assistant: antigravity }: its pane labelled
//     worker, stream, antigravity, running the runner, which starts `agy acp`
//     (initialize with elicitation declared, session/new in its folder);
//   - its permission is the permission card A: "Antigravity CLI asks", Run
//     command in the folder, Allow once, no "for this session" (it offers
//     none), no Edit, Refuse, the reason box; Allow once from the phone runs
//     it; refused with a reason: Deny (its turn ends), the reason as its next
//     turn;
//   - a file written: its file and lines;
//   - its questions (elicitation/create): one card at a time ("Antigravity
//     CLI asks", Question 1 of 2), an option and words back as one form (its
//     option's value, its "other" field); not answered: decline;
//   - Reply through its stream; Steer (a second session/prompt, taken in);
//     Stop (session/cancel); Stop and say this;
//   - its Trace and its context from usage_update;
//   - Open in terminal (session/close, its process ends, `agy --conversation
//     <id>` in the same pane) and Back to cards (session/load of the same
//     conversation on a new process, never written down twice);
//   - its setting: "Antigravity CLI workers run on cards", off, on, off.
//
// Usage: [RAVENRYD_BIN=../daemon/ravenryd] node tools/worker-antigravity-test.mjs
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startWorkerBoard, until } from './worker-fixture.mjs';
import { acpTransport, toolCall, toolResult, optionsOf, formQuestions, commandResult, diffLines, ACP_CLIS } from '../server/workeracp.mjs';
import { callOf } from '../server/workerclaude.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FIX = path.join(ROOT, 'tools', 'fixtures', 'workers');
const BIN = path.resolve(process.env.RAVENRYD_BIN || path.join(ROOT, '..', 'daemon', 'ravenryd'));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'worker-agy-'));
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1500)}`); if (!ok) fails++; };
process.on('SIGINT', () => process.exit(130));

// ------------------------------------------------------------ the recorded runs, replayed through its transport

function replay(file, only = null) {
  const lines = fs.readFileSync(path.join(FIX, file), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const st = { cwd: '{{CWD}}', session: null, sessionRules: [], state: 'idle', working: false, request: null, now: null, said: null };
  const journal = [];
  const requests = [];
  const sent = [];
  const rt = {
    st, NAME: 'Antigravity CLI', C: { dim: 0, bad: 0, run: 0, read: 0, said: 0, asks: 0, you: 0 }, one: (s) => String(s), col: (_c, s) => s,
    write: () => {}, journal: (o) => journal.push(o), say: () => {}, note: () => {}, callOf: (n, i) => callOf(n, i, st.cwd), record: () => {},
    sayNow: () => {}, closeRequest: () => ({ ok: true }), clearStopTimers: () => {}, turnOver: () => {}, afterTurn: [], send: (o) => { sent.push(o); return true; },
  };
  const acp = acpTransport(rt);
  let part = null;
  for (const o of lines) {
    if (o.part) { part = o.part; continue; }
    if (only && !only.test(part)) continue;
    if (!o.got) continue;
    const e = o.got;
    if (e.result && e.result.sessionId) st.session = e.result.sessionId;
    // Answers to the recording's own client; a prompt's answer ends its turn (its words said whole).
    if (e.id != null && !e.method) { if (e.result && e.result.stopReason) acp.flush(); continue; }
    acp.onMessage(e);
    if (e.id != null && e.method) { requests.push(st.request ? JSON.parse(JSON.stringify(st.request)) : { none: e.method }); st.request = null; }
  }
  return { st, journal, requests, sent };
}
{
  const r1 = replay('antigravity-run1-perm-edit.jsonl');
  const calls = r1.journal.filter((x) => x.k === 'call');
  check('replay, the recorded permission run: its calls as the calls page reads them (the command, the files written and edited)', calls.length === 7 && calls[0].name === 'Bash' && calls[0].input.command === 'echo ravenry-probe > probe.txt' && calls[3].input.command === 'rm probe.txt' && calls[4].name === 'Write' && /notes\.txt$/.test(calls[4].input.file_path) && calls[5].name === 'Edit', calls);
  const reqs = r1.requests;
  check('replay: every request offers Allow (allow_once) and Deny (reject_once), never an "always"', reqs.length === 7 && reqs.every((r) => r.decisions && r.decisions.once === 'allow' && r.decisions.refuse === 'deny' && r.decisions.session === null && r.offer === null), reqs.map((r) => r.decisions));
  check('replay: a command asks as "Run command" with the command; a file as "Write file" with its lines', reqs[0].display === 'Run command' && reqs[0].input.command === 'echo ravenry-probe > probe.txt' && reqs[4].display === 'Write file' && reqs[4].input.plus === 1 && reqs[4].input.minus === 0 && reqs[5].display === 'Edit file' && reqs[5].input.plus === 1 && reqs[5].input.minus === 1, reqs.map((r) => [r.display, r.input]));
  const res = r1.journal.filter((x) => x.k === 'result');
  check('replay: its command\'s result is its output (none here, exit 0); a denied one fails with its words', res[0] && !res[0].err && res[0].text === '' && res[2] && res[2].err && /user denied permission/.test(res[2].text), res.slice(0, 3));
  check('replay: its words said whole, once each', r1.journal.filter((x) => x.k === 'said').length >= 4 && r1.journal.filter((x) => x.k === 'said').every((x) => x.text === 'done'), r1.journal.filter((x) => x.k === 'said'));
  const r2 = replay('antigravity-run2-question-cancel.jsonl');
  const q = r2.requests[0];
  check('replay: its ask_question is an elicitation form: one question, its options (Red, Blue), its own words (its "other" field), never a call', q && q.kind === 'question' && q.questions.length === 1 && q.questions[0].question === 'Which colour should the file use?' && q.questions[0].options.map((o) => o.label).join(',') === 'Red,Blue' && q.questions[0].other === true && q.questions[0].otherKey === 'q1_other' && !r2.journal.some((x) => x.k === 'call' && x.name === 'ask_question'), q);
  check('replay: a request open when the turn was cancelled: its call failed, nothing said', r2.journal.some((x) => x.k === 'result' && x.err) && r2.requests.length === 2, r2.journal.slice(-3));
  const r3 = replay('antigravity-run3-steer-load-close.jsonl', /^steer/);
  check('replay, the steer run: the command\'s output kept (slept), its reply after took the second prompt (banana)', r3.journal.some((x) => x.k === 'result' && x.text === 'slept') && r3.journal.some((x) => x.k === 'said' && /banana/.test(x.text)), r3.journal);
}
{
  check('its words: `agy acp`, its terminal `agy --conversation <id>`, and it takes words mid-turn', ACP_CLIS.antigravity.args().join(' ') === 'acp' && ACP_CLIS.antigravity.tui('abc').join(' ') === '--conversation abc' && ACP_CLIS.antigravity.steer === true);
  check('a command\'s result: its exit code and output', JSON.stringify(commandResult('Created At: x\nCompleted At: y\nCommand exited with code 2.\n\nCommand output:\nboom\r\n')) === JSON.stringify({ code: 2, output: 'boom' }) && commandResult('Command exited with code 0.\n\nNo output from the command.').output === '');
  check('a failed command is an error, with its output', toolResult({ name: 'run_command', status: 'completed', rawOutput: { output: 'Command exited with code 1.\n\nCommand output:\n3 failed' } }).err === true);
  check('options by what they do; an "always" only when offered', JSON.stringify(optionsOf([{ optionId: 'a', kind: 'allow_once' }, { optionId: 'b', kind: 'allow_always' }, { optionId: 'c', kind: 'reject_once' }])) === JSON.stringify({ once: 'a', session: 'b', refuse: 'c' }));
  const fq = formQuestions({ message: 'm', requestedSchema: { properties: { size: { type: 'array', title: 'Which sizes?', items: { anyOf: [{ const: 's', title: 'Small' }, { const: 'l', title: 'Large' }] } }, name: { type: 'string', title: 'Its name?' } } } });
  check('a form: a question that takes several (array), and one of free words (no options)', fq.length === 2 && fq[0].multi && fq[0].options.length === 2 && fq[1].other === true && fq[1].options.length === 0, fq);
  check('a diff\'s lines', JSON.stringify(diffLines([{ type: 'diff', path: '/a', oldText: 'a\nb\n', newText: 'a\nb\nc\n' }])) === JSON.stringify({ plus: 3, minus: 2 }));
  check('its tools as calls: read, grep, its question none', toolCall({ name: 'view_file', rawInput: { AbsolutePath: '/x.js' } }).name === 'Read' && toolCall({ name: 'grep_search', rawInput: { Query: 'foo' } }).input.pattern === 'foo' && toolCall({ name: 'ask_question' }) === null);
}

if (!fs.existsSync(BIN)) { console.log(`SKIP  the board part: no ravenryd at ${BIN} (set RAVENRYD_BIN)`); process.exit(fails ? 1 : 0); }

// ------------------------------------------------------------ the board

const B = await startWorkerBoard({ T, bin: BIN, env: { FAKE_AGY_SLOW_MS: '20000' } });
const { base, post, work, cards, panes, answerOnPhone, alog } = B;
const PROJ = B.proj, MC = B.mc;
const get = async (p) => (await fetch(base + p)).json();
const w0 = await work();
check('the piece of work is on the board, no session', !!w0 && !(w0.sessions || []).some((s) => s.live), B.log().slice(-1500));
if (!w0) process.exit(1);

const s0 = await get('/api/settings/assistant');
check('its setting: in the assistant settings beside the others, off', s0.workerCards && s0.workerCards.antigravity === false && s0.workerCards.opencode === false, s0);
const son = await post('/api/settings/assistant', { workerCards: { antigravity: true } });
const sonState = await until(async () => { const st = await B.state(); return st.assistants && st.assistants.workerCards && st.assistants.workerCards.antigravity === true ? st : null; }, 8000);
check('turned on: saved, the others left as they were, and said on the board', son.status === 200 && son.body.workerCards.antigravity === true && son.body.workerCards.claude === false && !!sonState && /new work runs on cards for Antigravity CLI/.test(B.log()), JSON.stringify(son.body).slice(0, 300));
const soff = await post('/api/settings/assistant', { workerCards: { antigravity: false } });
check('and off again', soff.status === 200 && soff.body.workerCards.antigravity === false);

const started = await post('/api/workers/start', { work: w0.id, assistant: 'antigravity' });
check('POST /api/workers/start { assistant: antigravity }: it runs on cards', started.status === 200 && started.body.assistant === 'antigravity' && !!started.body.pane, JSON.stringify(started) + B.log().slice(-1200));
const paneId = started.body && started.body.pane;
const sf = `ravenry:${paneId}`;
const p0 = (await panes()).find((p) => p.id === paneId);
const L = (p0 && p0.labels) || {};
check('its pane: labelled worker, stream, its piece of work, antigravity; running the runner for antigravity', !!p0 && L['ravenry.role'] === 'worker' && L['ravenry.transport'] === 'stream' && L['ravenry.work'] === w0.id && L['ravenry.session'] === 'antigravity' && (p0.command || []).join(' ').includes('--assistant antigravity'), JSON.stringify(p0));
const srv = await until(async () => alog().find((x) => x.mode === 'acp') || null, 10000);
const init = await until(async () => alog().find((x) => x.got && x.got.method === 'initialize') || null);
const snew = await until(async () => alog().find((x) => x.got && x.got.method === 'session/new') || null);
check('the runner started the person\'s agy as `agy acp`: initialize (its questions declared), then session/new in its folder', !!srv && srv.argv.join(' ') === 'acp' && !!init && init.got.params.protocolVersion === 1 && !!init.got.params.clientCapabilities.elicitation && init.got.params.clientCapabilities.terminal === false && !!snew && snew.got.params.cwd === PROJ, JSON.stringify(init));

const wstatus = () => { try { const j = JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')); const w = j.workers.find((x) => x.pane === paneId); return JSON.parse(fs.readFileSync(path.join(MC, 'workers', w.id, 'status.json'), 'utf8')); } catch { return {}; } };
const turnEnded = (before) => until(() => { const x = wstatus(); return x.turnEndAt && x.turnEndAt !== before && !x.working && !x.request ? x : null; }, 25000);
const openCard = (not = [], kind = 'permission') => until(async () => (await cards()).find((c) => c.kind === kind && c.state === 'open' && !not.includes(c.id)) || null, 15000);
const reply = (text) => post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text });

// ------------------------------------------------------------ its permission: the permission card A

const c1 = await openCard();
const pw = c1 && c1.words && c1.words.permission;
check('its permission is a permission card, keyed to the piece of work, the command as it runs', !!c1 && c1.workId === w0.id && c1.assistant === 'antigravity' && c1.permission.tool === 'Bash' && c1.permission.command === 'echo ravenry-probe > probe.txt' && c1.pane === paneId, JSON.stringify(c1) + B.log().slice(-1200));
check('its words: Antigravity CLI asks, Run command in the folder, Allow once, no "for this session" (it offers none), no Edit, Refuse, the reason box', !!pw && pw.lead === 'Antigravity CLI asks' && pw.where === 'Run command · in …/Projects/chord-lab' && pw.once === 'Allow once' && pw.session === null && pw.edit === null && pw.refuse === 'Refuse' && pw.reason === 'Or refuse with a reason', JSON.stringify(pw));
const sessTry = await post('/api/checkpoints/answer', { id: c1.id, approve: true, allow: 'session' });
check('Allow for this session is refused on it', sessTry.status >= 400, JSON.stringify(sessTry));
const b1 = wstatus().turnEndAt || '';
const r1 = await answerOnPhone({ id: c1.id, approve: true, allow: 'once', by: 'phone' });
const sel1 = await until(async () => alog().find((x) => x.got && x.got.result && x.got.result.outcome) || null);
const ran1 = await until(async () => alog().find((x) => x.ran) || null);
check('Allow once from the phone: its Allow option back on the same request, the command ran in its folder', r1.status === 200 && r1.body.checkpoint.words.after.head === 'Allowed once' && !!sel1 && JSON.stringify(sel1.got.result.outcome) === JSON.stringify({ outcome: 'selected', optionId: 'allow' }) && !!ran1 && fs.readFileSync(path.join(PROJ, 'probe.txt'), 'utf8').trim() === 'ravenry-probe', JSON.stringify(sel1));
await turnEnded(b1);
const sid = await until(async () => { const j = JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')); const w = j.workers.find((x) => x.pane === paneId); return w && w.session ? w.session : null; });
check('its conversation, named by Antigravity CLI, is the worker\'s session for the hub', typeof sid === 'string' && /^[0-9a-f-]{36}$/.test(sid), sid);
const log1 = await until(async () => { const s = B.screen(paneId); return /Allowed once, from the phone/.test(s) && /Said\s+done/.test(s) ? s : null; });
check('its pane is its live log: Antigravity CLI on its model and conversation, the call it asked for, your answer, what it said', !!log1 && /Antigravity CLI 1\.5\.20 on gemini-4-hydrogen-high, conversation /.test(log1) && /Asks\s+Run command echo ravenry-probe/.test(log1), B.screen(paneId));

// ------------------------------------------------------------ Reply; refused with a reason; a file

let b = wstatus().turnEndAt || '';
const rp = await reply('Also say hi');
const heard = await until(async () => alog().find((x) => x.got && x.got.method === 'session/prompt' && x.got.params.prompt[0].text === 'Also say hi') || null);
check('Reply on the Desk reaches it as a prompt on its conversation, never typed', rp.status === 200 && rp.body.via === 'stream' && !!heard && heard.got.params.sessionId === sid, JSON.stringify(rp));
await turnEnded(b);
b = wstatus().turnEndAt || '';
await reply('probe again');
const c2 = await openCard([c1.id]);
const r2 = await post('/api/checkpoints/answer', { id: c2 && c2.id, decline: true, reason: 'not on this branch' });
const deny = await until(async () => alog().find((x) => x.got && x.got.result && x.got.result.outcome && x.got.result.outcome.optionId === 'deny') || null);
const reason2 = await until(async () => alog().find((x) => x.got && x.got.method === 'session/prompt' && /The person refused that\. Their reason: not on this branch/.test(x.got.params.prompt[0].text)) || null, 15000);
check('refused with a reason: Deny (its turn ends), then the reason as its next turn', r2.status === 200 && r2.body.checkpoint.state === 'declined' && !!deny && !!reason2, JSON.stringify(r2) + JSON.stringify(deny));
await until(() => { const x = wstatus(); return x.said && /Heard: The person refused that/.test(x.said.text) && !x.working ? x : null; }, 15000);
b = wstatus().turnEndAt || '';
await reply('edit notes');
const c3 = await openCard([c1.id, c2 && c2.id]);
const fw = c3 && c3.words && c3.words.permission;
check('a file written: a permission card with its file and lines, Write file, no "for this session"', !!c3 && c3.permission.tool === 'Write' && /notes\.txt$/.test(c3.permission.file) && c3.permission.plus === 1 && !!fw && fw.where === 'Write file · in …/Projects/chord-lab · +1 −0' && fw.command === 'notes.txt' && fw.session === null, JSON.stringify(c3 && c3.permission) + JSON.stringify(fw));
await post('/api/checkpoints/answer', { id: c3 && c3.id, approve: true, allow: 'once' });
await turnEnded(b);
check('allowed: the file is written', fs.existsSync(path.join(PROJ, 'notes.txt')) && fs.readFileSync(path.join(PROJ, 'notes.txt'), 'utf8') === 'hello\n');

// ------------------------------------------------------------ its questions

b = wstatus().turnEndAt || '';
await reply('ask me twice which tests');
const q1 = await openCard([], 'ask');
const qw = q1 && q1.words && q1.words.question;
check('its question (elicitation/create) is an ask card: Antigravity CLI asks, Question 1 of 2, its options, its own words allowed', !!q1 && q1.question && q1.assistant === 'antigravity' && q1.title === 'Which tests should run first?' && JSON.stringify(q1.options) === JSON.stringify(['unit', 'e2e']) && q1.free_text === true && !!qw && qw.lead === 'Antigravity CLI asks' && qw.step === 'Question 1 of 2', JSON.stringify(q1));
const qa1 = await answerOnPhone({ id: q1.id, choice: 1, by: 'phone' });
const q2 = await openCard([q1.id], 'ask');
const qa2 = await post('/api/checkpoints/answer', { id: q2 && q2.id, text: 'dev, please' });
const form = await until(async () => alog().find((x) => x.got && x.got.result && x.got.result.action === 'accept') || null);
check('answered from the phone, then in words: back as one form, the option as its value, the words in its "other" field', qa1.status === 200 && qa2.status === 200 && !!q2 && q2.words.question.step === 'Question 2 of 2' && !!form && JSON.stringify(form.got.result.content) === JSON.stringify({ q1: '2', q2_other: 'dev, please' }), JSON.stringify(form));
const qr = await turnEnded(b);
check('it went on with the answers', !!qr && qr.said && /You answered: e2e; dev, please/.test(qr.said.text), JSON.stringify(qr && qr.said));
b = wstatus().turnEndAt || '';
await reply('ask me which tests');
const q3 = await openCard([q1.id, q2 && q2.id], 'ask');
await post('/api/checkpoints/answer', { id: q3 && q3.id, decline: true });
const dec = await until(async () => alog().find((x) => x.got && x.got.result && x.got.result.action === 'decline') || null);
await turnEnded(b);
check('not answered: decline', !!dec, JSON.stringify(dec));

// ------------------------------------------------------------ Steer, Stop, Stop and say this

const slow = async () => {
  await reply('run the tests slowly');
  const c = await until(async () => (await cards()).find((x) => x.kind === 'permission' && x.state === 'open' && /npm test/.test(x.permission.command || '')) || null, 15000);
  await post('/api/checkpoints/answer', { id: c && c.id, approve: true, allow: 'once' });
  return until(() => { const x = wstatus(); return x.working && !x.request && x.now && /^Running npm test/.test(x.now.text || '') ? x : null; }, 15000);
};
b = wstatus().turnEndAt || '';
const ws2 = await slow();
const row2 = await until(async () => { const w = await work(); return w && w.stream && w.stream.working ? w : null; });
check('mid-turn: it can be steered', !!ws2 && !!row2 && row2.stream.steer === true, JSON.stringify(row2 && row2.stream));
const st1 = await reply('Skip the low E strums');
const steer = await until(async () => alog().find((x) => x.got && x.got.method === 'session/prompt' && x.got.params.prompt[0].text === 'Skip the low E strums') || null);
check('Steer: a second session/prompt while it works, taken in', st1.status === 200 && st1.body.steered === true && st1.body.delivered === 'into its turn' && !!steer, JSON.stringify(st1));
const after = await turnEnded(b);
check('the running turn read them: its reply says them, one turn (its first prompt answered at once is not its end)', !!after && /You said: Skip the low E strums/.test(after.said.text), JSON.stringify(after && after.said));
await slow();
const t0 = Date.now();
const sp = await post('/api/workers/stop', { work: w0.id });
const stopped = await until(() => { const x = wstatus(); return !x.working ? x : null; }, 10000);
const cancel = alog().filter((x) => x.got && x.got.method === 'session/cancel');
check('Stop: session/cancel on its conversation, at once', sp.status === 200 && !!stopped && cancel.length === 1 && cancel[0].got.params.sessionId === sid && Date.now() - t0 < 8000, JSON.stringify(sp));
await slow();
const ss = await post('/api/workers/stop', { work: w0.id, text: 'Say pineapple' });
const pine = await until(() => { const x = wstatus(); return x.said && /Heard: Say pineapple/.test(x.said.text) ? x : null; }, 15000);
check('Stop and say this: cancelled, then the words as a turn of their own', ss.status === 200 && !!pine && alog().filter((x) => x.got && x.got.method === 'session/cancel').length === 2, JSON.stringify(wstatus().said));

// ------------------------------------------------------------ its Trace

await until(() => { const x = wstatus(); return !x.working ? x : null; });
const tr = await get(`/api/desk/trace?key=${encodeURIComponent(`chord-lab/${sf}`)}`);
const askedP = (tr.calls || []).find((c) => c.kind === 'asked' && c.arg === 'echo ravenry-probe > probe.txt' && c.res && c.res.allowed === 'once');
const runC = (tr.calls || []).find((c) => c.kind === 'run' && c.arg === 'npm test -- --watch=false' && c.res && c.res.failed === 3);
const steerC = (tr.calls || []).find((c) => c.kind === 'steer' && c.arg === 'Skip the low E strums');
check('its Trace reads its stream as a Claude Code worker\'s: its calls, your answers among them, what you steered, its live log', tr.ok && tr.stream && tr.stream.drive === 'cards' && !!askedP && !!runC && !!steerC && (tr.log || []).some((l) => l.kind === 'Asks') && (tr.log || []).some((l) => l.kind === 'Said'), JSON.stringify((tr.calls || []).slice(0, 14)));
const sessRow = await until(async () => ((await B.state()).projects.find((p) => p.id === 'chord-lab') || { sessions: [] }).sessions.find((s) => s.surfaceId === sf && s.stream && s.stream.context) || null);
check('its session says antigravity, its context from usage_update (used of its size)', !!sessRow && sessRow.stream.assistant === 'antigravity' && sessRow.stream.context.window === 1048576 && sessRow.stream.context.used > 0, JSON.stringify(sessRow && sessRow.stream));

// ------------------------------------------------------------ Open in terminal, Back to cards

const procs0 = alog().filter((x) => x.mode === 'acp').length;
const tk = await post('/api/workers/takeover', { work: w0.id });
const tui = await until(async () => alog().find((x) => x.mode === 'tui') || null, 15000);
const closed = alog().find((x) => x.got && x.got.method === 'session/close');
check('Open in terminal: session/close, its process ends, `agy --conversation <id>` in the same pane', tk.status === 200 && !!closed && closed.got.params.sessionId === sid && !!tui && tui.argv.join(' ') === `--conversation ${sid}`, JSON.stringify(tk) + JSON.stringify(tui));
const lbl = await until(async () => { const p = (await panes()).find((x) => x.id === paneId); return p && p.labels['ravenry.transport'] === 'pty' ? p : null; });
const wt = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'terminal' ? w : null; });
const tuiScreen = await until(async () => /Antigravity CLI stand-in \(ravenry test\), resumed/.test(B.screen(paneId)) && B.screen(paneId).replace(/\n/g, '').includes(sid) ? true : null);
check('its label says pty, the piece of work says terminal, its terminal is in the pane on the same conversation', !!lbl && !!wt && !!tuiScreen, JSON.stringify({ lbl: !!lbl, wt: !!wt, screen: B.screen(paneId).slice(-400) }));
const rtt = await until(async () => { const r = await reply('typed in the terminal'); return r.status === 200 ? r : null; }, 15000);
const typedTui = await until(async () => alog().find((x) => x.tui === 'typed in the terminal') || null);
check('a Reply while it is taken over is typed into its terminal', !!rtt && rtt.body.via !== 'stream' && !!typedTui, JSON.stringify(rtt) + B.log().slice(-600));
const said0 = wstatus().said && wstatus().said.text;
const tr0 = (fs.readFileSync(path.join(MC, 'workers', JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')).workers.find((x) => x.pane === paneId).id, 'trace.jsonl'), 'utf8').match(/"k":"said"/g) || []).length;
const hb = await post('/api/workers/handback', { work: w0.id });
const loaded = await until(async () => alog().filter((x) => x.mode === 'acp').length > procs0 ? alog().find((x) => x.got && x.got.method === 'session/load') : null, 20000);
check('Back to cards: its terminal quits, a new `agy acp` loads the same conversation', hb.status === 200 && !!loaded && loaded.got.params.sessionId === sid, JSON.stringify(hb) + JSON.stringify(loaded));
await until(() => { const x = wstatus(); return x.drive === 'cards' && x.state === 'idle' ? x : null; }, 15000);
const tr1 = (fs.readFileSync(path.join(MC, 'workers', JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')).workers.find((x) => x.pane === paneId).id, 'trace.jsonl'), 'utf8').match(/"k":"said"/g) || []).length;
check('its conversation replayed by session/load is never written down twice (its Trace, its Now line)', tr1 === tr0 && (wstatus().said || {}).text === said0, JSON.stringify({ tr0, tr1 }));
b = wstatus().turnEndAt || '';
await reply('after the terminal');
const aft = await turnEnded(b);
check('and it goes on on cards', !!aft && /Heard: after the terminal/.test(aft.said.text), JSON.stringify(aft && aft.said));

// ------------------------------------------------------------ deliver(), every line kind

// What workers.deliver hands its runner for each kind of line (toStream: say, the kind, who sent it, the hand-off a
// turn of its own): each reaches it as its words, and its Trace says who sent it.
{
  const { KINDS } = await import('../server/workers.mjs');
  const st0 = (() => { try { const j = JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')); const w = j.workers.find((x) => x.pane === paneId); return { dir: path.join(MC, 'workers', w.id), st: JSON.parse(fs.readFileSync(path.join(MC, 'workers', w.id, 'status.json'), 'utf8')) }; } catch { return null; } })();
  const sockSay = (q) => new Promise((resolve) => { const c = net.connect(st0.st.sock, () => c.write(JSON.stringify(q) + '\n')); let b = ''; c.on('data', (d) => { b += d; if (b.includes('\n')) { c.destroy(); resolve(JSON.parse(b.slice(0, b.indexOf('\n')))); } }); c.on('error', () => resolve({ ok: false })); });
  const reached = (t) => alog().some((x) => x.got && x.got.method === 'session/prompt' && x.got.params.prompt[0].text === t);
  const bad = [];
  for (const k of Object.keys(KINDS)) {
    await until(() => { const j = JSON.parse(fs.readFileSync(path.join(st0.dir, 'status.json'), 'utf8')); return !j.working && !j.request ? j : null; }, 15000);
    const r = await sockSay({ op: 'say', text: `line ${k}`, by: k === 'person' ? 'phone' : k, kind: k, ...(k === 'handoff' ? { fresh: true } : {}) });
    const ok = r.ok && await until(() => reached(`line ${k}`) || null, 10000);
    if (!ok) bad.push(k);
  }
  await until(() => { const j = JSON.parse(fs.readFileSync(path.join(st0.dir, 'status.json'), 'utf8')); return !j.working ? j : null; }, 15000);
  const trace = fs.readFileSync(path.join(st0.dir, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.k === 'you' && /^line /.test(x.text));
  check('deliver(): every line kind (the person\'s words, a card nobody waited on, the checker, the hand-off, a plan, Talk, a review, a page, a filmstrip, its checks, a program) reaches it through its stream', !bad.length && Object.keys(KINDS).length === 11, bad);
  check('deliver(): its Trace says who sent each line (the person\'s from the phone)', trace.length === 11 && trace.find((x) => x.text === 'line checker').by === 'checker' && trace.find((x) => x.text === 'line handoff').by === 'handoff' && trace.find((x) => x.text === 'line person').by === 'phone', trace.map((x) => [x.text, x.by]));
}

await B.dc.request('pane.close', { pane: paneId }).catch(() => null);
const ended = await until(async () => { const j = JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')); const w = j.workers.find((x) => x.pane === paneId); return w && w.endedAt ? w : null; }, 15000);
check('closing its pane ends the worker', !!ended && ended.endedBy === 'closed', JSON.stringify(ended));

B.stop();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
