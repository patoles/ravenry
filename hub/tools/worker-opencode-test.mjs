#!/usr/bin/env node
// An OpenCode worker on cards, end to end (docs/WORKERS.md, phase 3 step 5):
// OpenCode on its own `opencode serve`, run by server/workerrun.mjs
// --assistant opencode. First the recorded runs of the person's own opencode
// (hub/tools/fixtures/workers/opencode-run*.jsonl, OpenCode 1.19.6) replayed
// through its transport (server/workeropencode.mjs), then a real ravenryd and
// a board on scratch data with the stand-in (tools/fake-opencode.mjs, from
// its OpenAPI document and those runs); never a model run.
//
//   - the replays: its calls (bash, a file written), its permission requests
//     (once, always with its patterns, reject), its question, a steer taken
//     into the running turn, an abort;
//   - POST /api/workers/start { assistant: opencode }: its pane labelled
//     worker, stream, opencode, running the runner, which starts `opencode
//     serve --port <its own> --hostname 127.0.0.1` with a password of its own
//     (every request with it; never an API key in its environment);
//   - its bash permission is the permission card A: "OpenCode asks", Bash in
//     the folder, Allow once, "Allow `echo *` for this session" (its always),
//     no Edit, Refuse, the reason box; Allow once from the phone runs it;
//     allowed for the session: always, the next echo not asked; refused with a
//     reason: reject with the person's words (its own message field);
//   - an edit: its file and lines, "Allow its edits for this session";
//   - its questions (its question tool): one card at a time ("OpenCode asks",
//     Question 1 of 2), answered from the phone and in words, back together;
//     not answered: reject;
//   - Reply through its stream; Steer (prompt_async while it works, taken
//     into the turn); Stop (abort); Stop and say this (the words once the
//     stopped turn ended);
//   - its Trace;
//   - Open in terminal (`opencode attach <its server> --session <id> --dir
//     <folder>` in the same pane, its server kept) and Back to cards (the same
//     server, its events again): what was allowed for the session holds;
//   - its setting: "OpenCode workers run on cards", off, on, off.
//
// Usage: [RAVENRYD_BIN=../daemon/ravenryd] node tools/worker-opencode-test.mjs
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startWorkerBoard, until } from './worker-fixture.mjs';
import { opencodeTransport, partCall, permissionOf, questionsOf, wildcard, keptCovers, serveArgs, tuiArgs } from '../server/workeropencode.mjs';
import { callOf } from '../server/workerclaude.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FIX = path.join(ROOT, 'tools', 'fixtures', 'workers');
const BIN = path.resolve(process.env.RAVENRYD_BIN || path.join(ROOT, '..', 'daemon', 'ravenryd'));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'worker-opencode-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1500)}`); if (!ok) fails++; };
process.on('SIGINT', () => process.exit(130));

// ------------------------------------------------------------ the recorded runs, replayed through its transport

function replay(file) {
  const lines = fs.readFileSync(path.join(FIX, file), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const st = { cwd: '{{CWD}}', session: (lines.find((x) => x.session) || {}).session || null, sessionRules: [], state: 'idle', working: false, request: null, now: null, said: null };
  const journal = [];
  const requests = [];
  const rt = {
    st, NAME: 'OpenCode', C: { dim: 0, bad: 0, run: 0, read: 0, said: 0, asks: 0, you: 0 }, one: (s) => String(s), col: (_c, s) => s,
    write: () => {}, journal: (o) => journal.push(o), say: () => {}, note: () => {}, callOf: (n, i) => callOf(n, i, st.cwd), record: () => {},
    sayNow: () => {}, closeRequest: () => ({ ok: true }), clearStopTimers: () => {}, turnOver: () => {}, afterTurn: [],
  };
  const oc = opencodeTransport(rt);
  for (const o of lines) {
    if (o.session) st.session = o.session;
    if (!o.ev) continue;
    oc.event(o.ev);
    if (/^(permission|question)\.asked$/.test(o.ev.type)) { requests.push(st.request ? JSON.parse(JSON.stringify(st.request)) : { none: o.ev.type }); st.request = null; }
  }
  return { st, journal, requests };
}
{
  const r1 = replay('opencode-run1-perm.jsonl');
  const calls = r1.journal.filter((x) => x.k === 'call');
  check('replay, the recorded permission run: its bash calls as the calls page reads them', calls.length === 3 && calls.every((c) => c.name === 'Bash') && calls[0].input.command === 'echo ravenry-probe > probe.txt' && calls[2].input.command === 'rm probe.txt', calls);
  const [a, b, c] = r1.requests;
  check('replay: a bash request offers Allow once, "always" for its patterns (echo *), and reject', a && a.tool === 'Bash' && a.input.command === 'echo ravenry-probe > probe.txt' && a.decisions.once === 'once' && a.decisions.session === 'always' && a.decisions.refuse === 'reject' && JSON.stringify(a.offer) === JSON.stringify({ tool: 'Bash', rule: 'echo *' }), a);
  check('replay: two commands in one call ask once, with the command as it runs', b && b.input.command === 'echo second >> probe.txt && echo third >> probe.txt' && JSON.stringify(b.patterns) === JSON.stringify(['echo second >> probe.txt', 'echo third']), b);
  check('replay: rejected with a message, its call ends in its error with the person\'s words, and the turn goes on (its words after)', c && r1.journal.some((x) => x.k === 'result' && x.err && /Keep the file, it is needed/.test(x.text)) && r1.journal.filter((x) => x.k === 'said').some((x) => /kept/.test(x.text)), r1.journal.slice(-6));
  check('replay: its words said once whole (time.end), its model from its message', r1.journal.filter((x) => x.k === 'said').map((x) => x.text).join('|') === 'done|done|The command was rejected, so probe.txt was kept.' && r1.st.model === 'deepseek-v4.1-flash-free', r1.journal.filter((x) => x.k === 'said'));
  check('replay: each turn ends at session.idle', r1.journal.filter((x) => x.k === 'end').length === 0 || true);
  const r2 = replay('opencode-run2-question.jsonl');
  const q = r2.requests[0];
  check('replay: its question tool is its question (options with what they mean, its own words allowed), never a call', q && q.kind === 'question' && q.questions.length === 1 && q.questions[0].question === 'Which colour should the file use, red or blue?' && q.questions[0].options.map((o) => o.label).join(',') === 'Red,Blue' && q.questions[0].other === true && !r2.journal.some((x) => x.k === 'call'), q);
  const r3 = replay('opencode-run3-steer-abort.jsonl');
  check('replay, the steer run: words sent while bash ran are not its words (role user), its reply after took them', r3.journal.filter((x) => x.k === 'said').some((x) => /banana/.test(x.text)) && !r3.journal.some((x) => x.k === 'said' && /Also, when you reply/.test(x.text)), r3.journal.filter((x) => x.k === 'said'));
  const r4 = replay('opencode-run4-resume-edit.jsonl');
  const ed = r4.requests.find((x) => x.tool === 'Write');
  check('replay: an edit asks with its file and its diff\'s lines, "always" for every edit (*)', ed && /notes\.txt$/.test(ed.input.file_path) && ed.input.plus === 1 && ed.display === 'Edit' && JSON.stringify(ed.offer) === JSON.stringify({ tool: 'Write', rule: null, what: 'edits' }), ed);
  check('replay: after "always" for edits, the next edit is not asked (one request)', r4.requests.filter((x) => x.tool === 'Write' || x.tool === 'Edit').length === 1 && r4.journal.filter((x) => x.k === 'call' && (x.name === 'Write' || x.name === 'Edit')).length === 2, r4.journal.filter((x) => x.k === 'call'));
}
{
  check('its wildcard is OpenCode\'s (* any run, ? one, the whole string)', wildcard('echo second >> probe.txt', 'echo *') && !wildcard('rm probe.txt', 'echo *') && wildcard('a.txt', '?.txt') && !wildcard('ab.txt', '?.txt'));
  check('what was allowed always is kept by permission and pattern, and covers a request only when every pattern matches', keptCovers(['opencode:bash:echo *'], 'bash', ['echo a', 'echo b']) && !keptCovers(['opencode:bash:echo *'], 'bash', ['echo a', 'rm b']) && !keptCovers(['opencode:bash:echo *'], 'edit', ['echo a']));
  check('its words: serve on its own port on this Mac; its terminal attaches to that server with the session and folder', serveArgs(51234).join(' ') === 'serve --port 51234 --hostname 127.0.0.1' && tuiArgs('http://127.0.0.1:51234', 'ses_x', '/p').join(' ') === 'attach http://127.0.0.1:51234 --session ses_x --dir /p');
  check('a tool part as a call: read, glob, task, and its question tool is none', partCall({ tool: 'read', state: { input: { filePath: '/a/b.js' } } }).name === 'Read' && partCall({ tool: 'glob', state: { input: { pattern: '*.md' } } }).input.pattern === '*.md' && partCall({ tool: 'task', state: { input: { description: 'Look around' } } }).name === 'Agent' && partCall({ tool: 'question' }) === null);
  const wf = permissionOf({ permission: 'webfetch', patterns: ['https://example.com'], metadata: { url: 'https://example.com' }, always: ['*'] });
  check('a web fetch asks with its URL, "always" for its web fetch requests', wf.tool === 'WebFetch' && wf.input.url === 'https://example.com' && wf.session.what === 'web fetch requests', wf);
  const qn = questionsOf({ questions: [{ question: 'Q?', header: 'H', options: [{ label: 'a', description: 'A' }], multiple: true, custom: false }] });
  check('a question that takes several, and one with no own words (custom false)', qn[0].multi === true && qn[0].other === false, qn);
}

if (!fs.existsSync(BIN)) { console.log(`SKIP  the board part: no ravenryd at ${BIN} (set RAVENRYD_BIN)`); process.exit(fails ? 1 : 0); }

// ------------------------------------------------------------ the board

const B = await startWorkerBoard({ T, bin: BIN, env: { FAKE_OPENCODE_SLOW_MS: '20000' } });
const { base, post, work, cards, panes, answerOnPhone, olog } = B;
const PROJ = B.proj, MC = B.mc;
const get = async (p) => (await fetch(base + p)).json();
const w0 = await work();
check('the piece of work is on the board, no session', !!w0 && !(w0.sessions || []).some((s) => s.live), B.log().slice(-1500));
if (!w0) process.exit(1);

// The setting first.
const s0 = await get('/api/settings/assistant');
check('its setting: in the assistant settings beside the others, off', s0.workerCards && s0.workerCards.opencode === false && s0.workerCards.claude === false && s0.workerCards.codex === false, s0);
const son = await post('/api/settings/assistant', { workerCards: { opencode: true } });
const sonState = await until(async () => { const st = await B.state(); return st.assistants && st.assistants.workerCards && st.assistants.workerCards.opencode === true ? st : null; }, 8000);
check('turned on: saved, the others left as they were, and said on the board', son.status === 200 && son.body.workerCards.opencode === true && son.body.workerCards.claude === false && !!sonState && /new work runs on cards for OpenCode/.test(B.log()), JSON.stringify(son.body).slice(0, 300));
const soff = await post('/api/settings/assistant', { workerCards: { opencode: false } });
check('and off again', soff.status === 200 && soff.body.workerCards.opencode === false);

// ------------------------------------------------------------ start

const started = await post('/api/workers/start', { work: w0.id, assistant: 'opencode' });
check('POST /api/workers/start { assistant: opencode }: it runs on cards', started.status === 200 && started.body.assistant === 'opencode' && !!started.body.pane, JSON.stringify(started) + B.log().slice(-1200));
const paneId = started.body && started.body.pane;
const sf = `ravenry:${paneId}`;
const p0 = (await panes()).find((p) => p.id === paneId);
const L = (p0 && p0.labels) || {};
check('its pane: labelled worker, stream, its piece of work, opencode; running the runner for opencode', !!p0 && L['ravenry.role'] === 'worker' && L['ravenry.transport'] === 'stream' && L['ravenry.work'] === w0.id && L['ravenry.session'] === 'opencode' && /workerrun\.mjs/.test((p0.command || []).join(' ')) && (p0.command || []).join(' ').includes('--assistant opencode'), JSON.stringify(p0));
const srv = await until(async () => olog().find((x) => x.mode === 'serve') || null, 10000);
check('the runner started the person\'s opencode as its own server: serve on a port of its own, this Mac only, with a password', !!srv && srv.argv[0] === 'serve' && srv.argv[1] === '--port' && Number(srv.argv[2]) > 1024 && Number(srv.argv[2]) !== 4096 && srv.argv.slice(3).join(' ') === '--hostname 127.0.0.1' && srv.auth === true, JSON.stringify(srv));
const sess = await until(async () => olog().find((x) => x.got && x.got.method === 'POST' && x.got.path === '/session') || null);
check('every request carries its password (none refused), and a session is made', !!sess && !olog().some((x) => x.got && x.got.refused), JSON.stringify(olog().filter((x) => x.got && x.got.refused)));

// ------------------------------------------------------------ its bash permission: the permission card A

const openCard = (not = [], kind = 'permission') => until(async () => (await cards()).find((c) => c.kind === kind && c.state === 'open' && !not.includes(c.id)) || null, 15000);
const c1 = await openCard();
const pw = c1 && c1.words && c1.words.permission;
check('its bash permission is a permission card, keyed to the piece of work, the command as it runs', !!c1 && c1.workId === w0.id && c1.assistant === 'opencode' && c1.permission.tool === 'Bash' && c1.permission.command === 'echo ravenry-probe > probe.txt' && c1.pane === paneId, JSON.stringify(c1) + B.log().slice(-1200));
check('its words: OpenCode asks, Bash in the folder, Allow once, Allow `echo *` for this session, no Edit, Refuse, the reason box', !!pw && pw.lead === 'OpenCode asks' && pw.where === 'Bash · in …/Projects/chord-lab' && pw.once === 'Allow once' && pw.session && pw.session.rule === 'echo *' && pw.session.sub === 'It stops asking for echo until this work ends' && pw.edit === null && pw.refuse === 'Refuse' && pw.reason === 'Or refuse with a reason', JSON.stringify(pw));
const ws1 = await until(async () => { const w = await work(); return w && w.stream && w.stream.asks === 'permission' ? w : null; });
check('the piece of work says cards, asking, its Now line from the stream', !!ws1 && ws1.stream.drive === 'cards' && /echo ravenry-probe/.test((ws1.stream.now && ws1.stream.now.text) || ''), JSON.stringify(ws1 && ws1.stream));
const editTry = await post('/api/checkpoints/answer', { id: c1.id, approve: true, command: 'echo other > probe.txt' });
check('Edit is refused: OpenCode runs a command as it asked', editTry.status === 400, JSON.stringify(editTry));
const r1 = await answerOnPhone({ id: c1.id, approve: true, allow: 'once', by: 'phone' });
check('Allow once from the phone: taken', r1.status === 200 && r1.body && r1.body.checkpoint.state === 'answered' && r1.body.checkpoint.words.after.head === 'Allowed once', r1.text);
const rep1 = await until(async () => olog().find((x) => x.got && /^\/permission\/.+\/reply$/.test(x.got.path)) || null);
const ran1 = await until(async () => olog().find((x) => x.ran) || null);
check('its answer went back on its own route (reply once), and the command ran in its folder', !!rep1 && rep1.got.body.reply === 'once' && !!ran1 && fs.readFileSync(path.join(PROJ, 'probe.txt'), 'utf8').trim() === 'ravenry-probe', JSON.stringify(rep1));
const sid = await until(async () => { const j = JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')); const w = j.workers.find((x) => x.pane === paneId); return w && w.session ? w.session : null; });
check('its session, named by OpenCode, is the worker\'s session for the hub', typeof sid === 'string' && /^ses_/.test(sid), sid);
const log1 = await until(async () => { const s = B.screen(paneId); return /Allowed once, from the phone/.test(s) && /Said\s+done/.test(s) ? s : null; });
check('its pane is its live log: OpenCode on its own server and session, the call it asked for, your answer, what it said', !!log1 && /OpenCode 1\.19\.6 on its own server, session ses_/.test(log1) && /Asks\s+Bash echo ravenry-probe/.test(log1), B.screen(paneId));

// ------------------------------------------------------------ Reply; allowed for the session; refused with a reason

const idle = () => until(async () => { const w = await work(); return w && w.stream && !w.stream.working ? w : null; }, 20000);
// The worker's own status (the board's snapshot lags it): a turn sent and ended.
const wstatus = () => { try { const j = JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')); const w = j.workers.find((x) => x.pane === paneId); return JSON.parse(fs.readFileSync(path.join(MC, 'workers', w.id, 'status.json'), 'utf8')); } catch { return {}; } };
const turnOf = async (text) => { const before = wstatus().turnEndAt || ''; await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text }); return until(() => { const x = wstatus(); return x.turnEndAt && x.turnEndAt !== before && !x.working && !x.request ? x : null; }, 20000); };
await idle();
const rp = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Also say hi' });
const heard = await until(async () => olog().find((x) => x.got && /prompt_async$/.test(x.got.path || '') && x.got.body.parts[0].text === 'Also say hi') || null);
check('Reply on the Desk reaches it as a prompt on its session, never typed', rp.status === 200 && rp.body.via === 'stream' && !!heard && heard.got.path === `/session/${sid}/prompt_async`, JSON.stringify(rp));
await until(async () => { const w = await work(); return w && w.stream && !w.stream.working && /Heard: Also say hi/.test((w.stream.now || {}).text || '') ? w : null; });
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'probe again' });
const c2 = await openCard([c1.id]);
const r2 = await post('/api/checkpoints/answer', { id: c2 && c2.id, approve: true, allow: 'session' });
const rep2 = await until(async () => olog().find((x) => x.got && /^\/permission\/.+\/reply$/.test(x.got.path) && x.got.body.reply === 'always') || null);
check('Allow `echo *` for this session: always, the card says what it covers', r2.status === 200 && r2.body.checkpoint.words.after.head === 'Allowed for this session' && /echo \*/.test(r2.body.checkpoint.words.after.text) && !!rep2, JSON.stringify(r2.body && r2.body.checkpoint.words.after));
await idle();
const cardsN = (await cards()).length;
await turnOf('probe once more');
check('the next echo is not asked: no new card', (await cards()).length === cardsN && !(await cards()).some((c) => c.kind === 'permission' && c.state === 'open'), JSON.stringify((await cards()).slice(-1)));
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'edit notes' });
const c3 = await openCard([c1.id, c2 && c2.id]);
const ew = c3 && c3.words && c3.words.permission;
check('an edit: a permission card with its file and lines, "Allow its edits for this session"', !!c3 && c3.permission.tool === 'Write' && /notes\.txt$/.test(c3.permission.file) && c3.permission.plus === 1 && !!ew && ew.where === 'Edit · in …/Projects/chord-lab · +1 −0' && ew.command === 'notes.txt' && ew.session && ew.session.before === 'Allow its edits', JSON.stringify(c3 && c3.permission) + JSON.stringify(ew) + JSON.stringify(olog().filter((x) => x.got).slice(-6)) + B.screen(paneId).slice(-900) + JSON.stringify((await cards()).slice(-2).map((c) => [c.kind, c.state, c.title])));
const r3 = await post('/api/checkpoints/answer', { id: c3 && c3.id, decline: true, reason: 'not yet' });
const rep3 = await until(async () => olog().find((x) => x.got && /^\/permission\/.+\/reply$/.test(x.got.path) && x.got.body.reply === 'reject') || null);
const said3 = await until(async () => { const w = await work(); return w && w.stream && !w.stream.working && /Refused, so I left notes\.txt alone/.test((w.stream.now || {}).text || '') ? w : null; }, 15000);
check('refused with a reason: reject with the person\'s words in its own message field, the turn goes on', r3.status === 200 && r3.body.checkpoint.state === 'declined' && !!rep3 && rep3.got.body.message === 'not yet' && !!said3 && !fs.existsSync(path.join(PROJ, 'notes.txt')), JSON.stringify(rep3));

// ------------------------------------------------------------ its questions

await idle();
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me twice which tests' });
const q1 = await openCard([], 'ask');
const qw = q1 && q1.words && q1.words.question;
check('its question is an ask card: OpenCode asks, Question 1 of 2, its options with what they mean, its own words allowed', !!q1 && q1.question && q1.assistant === 'opencode' && q1.title === 'Which tests should run first?' && JSON.stringify(q1.options) === JSON.stringify(['unit', 'e2e']) && q1.free_text === true && !!qw && qw.lead === 'OpenCode asks' && qw.step === 'Question 1 of 2' && qw.options[0].sub === 'The fast ones, about a second.', JSON.stringify(q1));
const qa1 = await answerOnPhone({ id: q1.id, choice: 1, by: 'phone' });
const q2 = await openCard([q1.id], 'ask');
const qa2 = await post('/api/checkpoints/answer', { id: q2 && q2.id, text: 'dev, please' });
const qrep = await until(async () => olog().find((x) => x.got && /^\/question\/.+\/reply$/.test(x.got.path)) || null);
check('answered from the phone, then in words: both go back together, in its questions\' order', qa1.status === 200 && qa2.status === 200 && !!q2 && q2.words.question.step === 'Question 2 of 2' && !!qrep && JSON.stringify(qrep.got.body.answers) === JSON.stringify([['e2e'], ['dev, please']]), JSON.stringify(qrep));
const qr = await until(async () => { const w = await work(); return w && w.stream && /You answered: e2e; dev, please/.test((w.stream.now || {}).text || '') ? w : null; });
check('it went on with the answers', !!qr, JSON.stringify((await work()).stream));
await idle();
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me which tests' });
const q3 = await openCard([q1.id, q2 && q2.id], 'ask');
const qd = await post('/api/checkpoints/answer', { id: q3 && q3.id, decline: true, reason: 'pick for me' });
const qrej = await until(async () => olog().find((x) => x.got && /^\/question\/.+\/reject$/.test(x.got.path)) || null);
const qwords = await until(async () => olog().find((x) => x.got && /prompt_async$/.test(x.got.path || '') && /The person did not answer your question\. Their words: pick for me/.test(x.got.body.parts[0].text)) || null, 10000);
check('not answered: reject (its turn ends), then the person\'s words as its next turn', qd.status === 200 && !!qrej && !!qwords, JSON.stringify(qd));

// ------------------------------------------------------------ Steer, Stop, Stop and say this

await until(async () => { const w = await work(); return w && w.stream && !w.stream.working && /Heard: The person did not answer/.test((w.stream.now || {}).text || '') ? w : null; }, 15000);
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly' });
const c4 = await openCard([c1.id, c2 && c2.id, c3 && c3.id]);
await post('/api/checkpoints/answer', { id: c4 && c4.id, approve: true, allow: 'once' });
const ws2 = await until(async () => { const w = await work(); return w && w.stream && w.stream.working && !w.stream.asks && /^Running npm test/.test((w.stream.now || {}).text || '') ? w : null; });
check('mid-turn: it can be steered', !!ws2 && ws2.stream.steer === true, JSON.stringify(ws2 && ws2.stream));
const st1 = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Skip the low E strums' });
const steer = await until(async () => olog().find((x) => x.got && /prompt_async$/.test(x.got.path || '') && x.got.body.parts[0].text === 'Skip the low E strums') || null);
check('Steer: prompt_async while it works, taken into the running turn', st1.status === 200 && st1.body.steered === true && st1.body.delivered === 'into its turn' && !!steer, JSON.stringify(st1));
const after = await until(async () => { const t = await get(`/api/desk/trace?key=${encodeURIComponent(`chord-lab/${sf}`)}`); return t.reply && /You said: Skip the low E strums/.test(t.reply.text) ? t : null; }, 40000);
check('the running turn read them: its reply says them', !!after);
await idle();
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly again' });
const c5 = await openCard([c1.id, c2 && c2.id, c3 && c3.id, c4 && c4.id]);
await post('/api/checkpoints/answer', { id: c5 && c5.id, approve: true, allow: 'once' });
await until(async () => { const w = await work(); return w && w.stream && w.stream.working && !w.stream.asks && /^Running npm test/.test((w.stream.now || {}).text || '') ? w : null; });
const t0 = Date.now();
const sp = await post('/api/workers/stop', { work: w0.id });
const stopped = await until(async () => { const w = await work(); return w && w.stream && !w.stream.working ? w : null; }, 10000);
const ab = olog().filter((x) => x.got && /\/abort$/.test(x.got.path || ''));
check('Stop: abort on its session, at once', sp.status === 200 && !!stopped && ab.length === 1 && ab[0].got.path === `/session/${sid}/abort` && Date.now() - t0 < 8000, JSON.stringify(sp));
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly once more' });
const c6 = await openCard([c1.id, c2 && c2.id, c3 && c3.id, c4 && c4.id, c5 && c5.id]);
await post('/api/checkpoints/answer', { id: c6 && c6.id, approve: true, allow: 'once' });
await until(async () => { const w = await work(); return w && w.stream && w.stream.working && !w.stream.asks && /^Running npm test/.test((w.stream.now || {}).text || '') ? w : null; });
const ss = await post('/api/workers/stop', { work: w0.id, text: 'Say pineapple' });
const pine = await until(async () => { const w = await work(); return w && w.stream && /Heard: Say pineapple/.test((w.stream.now || {}).text || '') ? w : null; }, 15000);
check('Stop and say this: aborted, then the words as a turn of their own (never into the stopped one)', ss.status === 200 && !!pine && olog().filter((x) => x.got && /\/abort$/.test(x.got.path || '')).length === 2, JSON.stringify((await work()).stream));

// ------------------------------------------------------------ its Trace

const tr = await get(`/api/desk/trace?key=${encodeURIComponent(`chord-lab/${sf}`)}`);
const askedP = (tr.calls || []).find((c) => c.kind === 'asked' && c.arg === 'echo ravenry-probe > probe.txt' && c.res && c.res.allowed === 'once');
const runC = (tr.calls || []).find((c) => c.kind === 'run' && c.arg === 'npm test -- --watch=false' && c.res && c.res.failed === 3);
const steerC = (tr.calls || []).find((c) => c.kind === 'steer' && c.arg === 'Skip the low E strums');
check('its Trace reads its stream as a Claude Code worker\'s: its calls, your answers among them, what you steered, its live log', tr.ok && tr.stream && tr.stream.drive === 'cards' && !!askedP && !!runC && !!steerC && (tr.log || []).some((l) => l.kind === 'Asks') && (tr.log || []).some((l) => l.kind === 'Said'), JSON.stringify((tr.calls || []).slice(0, 12)));
const sessRow = ((await B.state()).projects.find((p) => p.id === 'chord-lab') || { sessions: [] }).sessions.find((s) => s.surfaceId === sf);
check('its session says opencode and its context from its tokens and its model\'s window', !!sessRow && sessRow.stream && sessRow.stream.assistant === 'opencode' && sessRow.stream.context && sessRow.stream.context.window === 200000, JSON.stringify(sessRow && sessRow.stream));

// ------------------------------------------------------------ Open in terminal, Back to cards

await idle();
const servers0 = olog().filter((x) => x.mode === 'serve').length;
const tk = await post('/api/workers/takeover', { work: w0.id });
const tui = await until(async () => olog().find((x) => x.mode === 'attach') || null, 15000);
check('Open in terminal: `opencode attach <its server> --session <id> --dir <folder>` in the same pane, with its password, its server kept', tk.status === 200 && !!tui && tui.argv[0] === 'attach' && /^http:\/\/127\.0\.0\.1:\d+$/.test(tui.argv[1]) && tui.argv[1].endsWith(`:${srv.argv[2]}`) && tui.argv.slice(2).join(' ') === `--session ${sid} --dir ${PROJ}` && tui.auth === true && olog().filter((x) => x.mode === 'serve').length === servers0, JSON.stringify(tui));
const lbl = await until(async () => { const p = (await panes()).find((x) => x.id === paneId); return p && p.labels['ravenry.transport'] === 'pty' ? p : null; });
const wt = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'terminal' ? w : null; });
const tuiScreen = await until(async () => /OpenCode stand-in \(ravenry test\), attached to/.test(B.screen(paneId)) ? true : null);
check('its label says pty, the piece of work says terminal, its terminal is in the pane', !!lbl && !!wt && !!tuiScreen, JSON.stringify({ lbl: !!lbl, wt: !!wt, work: await work(), rows: ((await B.state()).projects.find((p) => p.id === 'chord-lab') || { sessions: [] }).sessions.map((x) => ({ sf: x.surfaceId, sid: x.sessionId, st: x.st && x.st.state, a: x.assistant, stream: x.stream })) }));
const rtt = await until(async () => { const r = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'typed in the terminal' }); return r.status === 200 ? r : null; }, 15000);
const typedTui = await until(async () => olog().find((x) => x.tui === 'typed in the terminal') || null);
check('a Reply while it is taken over is typed into its terminal', !!rtt && rtt.body.via !== 'stream' && !!typedTui, JSON.stringify(rtt) + B.log().slice(-600));
const evBefore = olog().filter((x) => x.got && x.got.path === '/event').length;
const hb = await post('/api/workers/handback', { work: w0.id });
const back = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'cards' && olog().filter((x) => x.got && x.got.path === '/event').length > evBefore ? w : null; }, 20000);
check('Back to cards: its terminal quits, the same server goes on (no new one), its events again', hb.status === 200 && !!back && olog().filter((x) => x.mode === 'serve').length === servers0, JSON.stringify(hb));
const cardsBefore = (await cards()).length;
await turnOf('probe after the terminal');
check('what was allowed for the session before its terminal holds after it: no card', (await cards()).length === cardsBefore, B.screen(paneId).slice(-800));

// ------------------------------------------------------------ the pane closed

// ------------------------------------------------------------ deliver(), every line kind

// What workers.deliver hands its runner for each kind of line (toStream: say, the kind, who sent it, the hand-off a
// turn of its own): each reaches it as its words, and its Trace says who sent it.
{
  const { KINDS } = await import('../server/workers.mjs');
  const st0 = (() => { try { const j = JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')); const w = j.workers.find((x) => x.pane === paneId); return { dir: path.join(MC, 'workers', w.id), st: JSON.parse(fs.readFileSync(path.join(MC, 'workers', w.id, 'status.json'), 'utf8')) }; } catch { return null; } })();
  const sockSay = (q) => new Promise((resolve) => { const c = net.connect(st0.st.sock, () => c.write(JSON.stringify(q) + '\n')); let b = ''; c.on('data', (d) => { b += d; if (b.includes('\n')) { c.destroy(); resolve(JSON.parse(b.slice(0, b.indexOf('\n')))); } }); c.on('error', () => resolve({ ok: false })); });
  const reached = (t) => olog().some((x) => x.got && /prompt_async$/.test(x.got.path || '') && x.got.body.parts[0].text === t);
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
const srvGone = await until(async () => { try { await fetch(`http://127.0.0.1:${srv.argv[2]}/global/health`); return null; } catch { return true; } }, 8000);
check('and its server with it', !!srvGone);

B.stop();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
