#!/usr/bin/env node
// A worker on cards, end to end (docs/WORKERS.md, phase 3 step 1): a real
// ravenryd and a board on scratch data, and a stand-in `claude`
// (tools/fake-stream-claude.mjs) that replays the streams recorded from the
// real Claude Code; never a model run.
//
//   - `ravenry work start --stream <words of its title>` (the tree's own
//     ravenry): its pane opens labelled ravenry.role=worker and
//     ravenry.transport=stream, running server/workerrun.mjs, which starts
//     the stand-in with -p, stream-json in and out, --permission-prompt-tool
//     stdio and the session id the hub chose; never --bare;
//   - its first turn asks to run a Bash command: a card of kind
//     `permission`, held by the hub, keyed to the piece of work, worded
//     (Claude Code asks, Allow once, Allow `echo ravenry-probe *` for this
//     session, Edit then allow, Refuse, the reason box); the work's stream
//     says cards, its Now line the call; the pane's log says what it does;
//   - Allow once from the phone (its port, its device token, as the app's
//     alert posts it): the command runs, the card closes answered, the log
//     says so;
//   - Reply on the Desk reaches it through its stream (never typed into its
//     pane), and so does the chat's send;
//   - Refuse with a reason: the reason reaches it; Edit then allow: the
//     edited command is the one that runs;
//   - a hub restart with a card open: the runner and its pane go on, the
//     card comes back with the same id, unalerted, and is answered (Allow
//     for this session); the next request that rule covers is not asked;
//   - Open in terminal: the stream ends and the real TUI (the stand-in's)
//     runs in the same pane on the same session, the label says pty, the
//     work's stream says terminal; a Reply then is typed into the TUI;
//   - Back to cards: the TUI quits, the stream resumes the same session with
//     the rules allowed for it, the label says stream again, a Reply goes
//     through the stream;
//   - closing its pane ends the worker.
// Step 2 (before the pane closes):
//   - its own questions (the recorded AskUserQuestion): "ask me twice" is
//     two ask cards, one at a time ("Claude Code asks", Question 1 of 2,
//     each option with what it means), the first answered from the phone's
//     alert, the second in words on the board; both go back together in
//     updatedInput's answers; one not answered carries its reason; one open
//     over a hub restart comes back, not alerted again;
//   - Steer: words sent mid-turn go into the running turn (its reply says
//     them, no turn of their own); its session row is on the Desk inside its
//     piece of work (inWork); Stop interrupts the turn; Stop and say this
//     sends the words as the next turn, never into the stopped one; Stop
//     with its question open withdraws the card ("the turn was stopped");
//   - the calls page reads its stream: its calls with the person's answers
//     (Asked: ... allowed, answered) and what was steered among them;
//   - its runner killed (SIGKILL): idle, it starts again by itself in a new
//     pane on the same session with the rules allowed for it; mid-turn, it
//     is told first that Ravenry restarted while it worked; the third death
//     in ten minutes is not started again and the piece of work says so; the
//     next words, and Open in terminal, start it again.
//
// Usage: [RAVENRYD_BIN=../daemon/ravenryd] node tools/worker-test.mjs
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startWorkerBoard, until } from './worker-fixture.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BIN = path.resolve(process.env.RAVENRYD_BIN || path.join(ROOT, '..', 'daemon', 'ravenryd'));
if (!fs.existsSync(BIN)) { console.log(`SKIP  worker-test: no ravenryd at ${BIN} (set RAVENRYD_BIN)`); process.exit(0); }
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'worker-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1500)}`); if (!ok) fails++; };
process.on('SIGINT', () => process.exit(130));

const B = await startWorkerBoard({ T, bin: BIN });
const { base, post, work, cards, flog, panes, cli, answerOnPhone, dc } = B;
const PROJ = B.proj, MC = B.mc;
const screen = async (pane) => B.screen(pane);
const get = async (p) => (await fetch(base + p)).json();
const w0 = await work();
check('the piece of work is on the board, no session', !!w0 && !(w0.sessions || []).some((s) => s.live), B.log().slice(-1500));
if (!w0) process.exit(1);

// ------------------------------------------------------------ ravenry work start --stream

const refused = cli(['work', 'start', 'Chord']);
check('ravenry work start without --stream starts nothing and says why', refused.code !== 0 && /needs --stream/.test(refused.out), refused.out);
const started = cli(['work', 'start', '--stream', 'Chord']);
check('ravenry work start --stream "Chord": it runs on cards, in a pane of its own', started.code === 0 && /"Chord detection" in chord-lab runs on cards, in pane p/.test(started.out), started.out + B.log().slice(-1500));
const again = cli(['work', 'start', '--stream', 'Chord']);
check('a second start of the same piece of work is refused', again.code !== 0, again.out);
const paneId = (started.out.match(/in pane (p\w+)/) || [])[1];
const sid = (started.out.match(/session ([0-9a-f-]{36})/) || [])[1];
const p0 = (await panes()).find((p) => p.id === paneId);
const L = (p0 && p0.labels) || {};
check('its pane: labelled worker, stream, its piece of work, claude; running the runner', !!p0 && L['ravenry.role'] === 'worker' && L['ravenry.transport'] === 'stream' && L['ravenry.work'] === w0.id && L['ravenry.session'] === 'claude' && /workerrun\.mjs/.test((p0.command || []).join(' ')), JSON.stringify(p0));
const start = await until(async () => flog().find((x) => x.mode === 'print'), 10000);
const a = (start && start.argv) || [];
check('the runner started claude in print mode on stream-json, permissions over stdio, the hub\'s session id; never --bare', a[0] === '-p' && a.join(' ').includes('--input-format stream-json --output-format stream-json --verbose --permission-prompt-tool stdio') && a.includes('--session-id') && a[a.indexOf('--session-id') + 1] === sid && !a.includes('--bare'), JSON.stringify(a));

// ------------------------------------------------------------ the permission card

const openCard = () => until(async () => (await cards()).find((c) => c.kind === 'permission' && c.state === 'open') || null, 15000);
const c1 = await openCard();
const pw = c1 && c1.words && c1.words.permission;
check('its Bash request is a permission card, keyed to the piece of work, with the command and its folder', !!c1 && c1.workId === w0.id && c1.permission.tool === 'Bash' && c1.permission.command === 'echo ravenry-probe > probe.txt' && c1.pane === paneId, JSON.stringify(c1) + B.log().slice(-1500));
check('its words: Claude Code asks, Bash in the folder, Allow once, for this session with its rule, Edit then allow, Refuse, the reason box, its own request', !!pw && pw.lead === 'Claude Code asks' && pw.where === 'Bash · in …/Projects/chord-lab' && pw.once === 'Allow once' && pw.session && pw.session.rule === 'echo ravenry-probe *' && pw.edit === 'Edit, then allow' && pw.refuse === 'Refuse' && pw.reason === 'Or refuse with a reason' && /Ravenry runs nothing/.test(pw.own.text), JSON.stringify(pw));
const ws1 = await until(async () => { const w = await work(); return w && w.stream ? w : null; });
check('the piece of work says cards, and its Now line from the stream', !!ws1 && ws1.stream.drive === 'cards' && /echo ravenry-probe/.test((ws1.stream.now && ws1.stream.now.text) || ''), JSON.stringify(ws1 && ws1.stream));
const log1 = await until(async () => { const s = await screen(paneId); return /Asks\s+Bash echo ravenry-probe/.test(s) ? s : null; });
check('its pane is its live log: the call it asks for, in words', !!log1 && /You\s+Run the plan "Chord detection"/.test(log1) && /It waits for you/.test(log1), await screen(paneId));
// A card that opens alerts (server/alerts.mjs checkpointAlert): the Mac's notification is logged as the checkpoint's.
const alertLines = () => (B.log().match(/desktop: chord-lab needs you \(checkpoint\)/g) || []).length;
await until(async () => alertLines() >= 1, 5000);
await sleep(1500);
check('the card alerted, once', alertLines() === 1, B.log().split('\n').filter((l) => /desktop:|push:/.test(l)).join('\n'));

// ------------------------------------------------------------ Allow once, from the phone

const r1 = await answerOnPhone({ id: c1.id, approve: true, allow: 'once', by: 'phone' });
check('Allow once from the phone: taken', r1.status === 200 && r1.body && r1.body.checkpoint.state === 'answered' && r1.body.checkpoint.words.after.head === 'Allowed once', r1.text);
const ran1 = await until(async () => flog().find((x) => x.ran) || null);
check('the command ran (in its folder), as allowed', !!ran1 && ran1.ran === 'echo ravenry-probe > probe.txt' && fs.readFileSync(path.join(PROJ, 'probe.txt'), 'utf8').trim() === 'ravenry-probe', JSON.stringify(ran1));
const allowSent = flog().find((x) => x.got && x.got.type === 'control_response');
check('its answer went back on the same request, allow with its input', !!allowSent && allowSent.got.response.response.behavior === 'allow' && allowSent.got.response.response.updatedInput.command === 'echo ravenry-probe > probe.txt' && !allowSent.got.response.response.updatedPermissions, JSON.stringify(allowSent));
const log2 = await until(async () => { const s = await screen(paneId); return /Allowed once, from the phone/.test(s) && /Said\s+done/.test(s) ? s : null; });
check('its log: Allowed once, from the phone; then what it said', !!log2, await screen(paneId));
check('the card is closed on the board', !(await cards()).some((c) => c.id === c1.id));

// ------------------------------------------------------------ Reply, through the stream

const sf = `ravenry:${paneId}`;
const rp = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Also say hi' });
check('Reply on the Desk is taken', rp.status === 200 && rp.body && rp.body.via === 'stream', JSON.stringify(rp) + B.log().slice(-800));
const heard = await until(async () => flog().find((x) => x.got && x.got.type === 'user' && x.got.message.content === 'Also say hi') || null);
check('it reached the worker as a user message on its stream', !!heard);
const typedInPane = await dc.request('pane.inputs', { pane: paneId }).catch(() => null);
check('nothing was typed into its pane', !typedInPane || !(typedInPane.inputs || []).some((x) => /Also say hi/.test(JSON.stringify(x))), JSON.stringify(typedInPane).slice(0, 400));
const cs = await post('/api/send', { projectId: 'chord-lab', surfaceId: sf, text: 'From the chat too' });
check('the chat\'s send goes through the stream as well', cs.status === 200 && cs.body.via === 'stream' && !!(await until(async () => flog().find((x) => x.got && x.got.type === 'user' && x.got.message.content === 'From the chat too'))), JSON.stringify(cs));

// ------------------------------------------------------------ an error the stream says
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'act as if signed out' });
const we = await until(async () => { const w = await work(); return w && w.stream && w.stream.error ? w : null; });
check('an error its stream says is on the piece of work, in place of its Now line; its model is not the error\'s', !!we && we.stream.error === 'Not logged in · Please run /login' && we.stream.model !== '<synthetic>', JSON.stringify(we && we.stream));
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Say hi again' });
const wok = await until(async () => { const w = await work(); return w && w.stream && !w.stream.error && /Heard: Say hi again/.test((w.stream.now || {}).text || '') ? w : null; });
check('the next turn that goes well clears it', !!wok, JSON.stringify((await work()).stream));

// ------------------------------------------------------------ claude stopping by itself
const nPrint = flog().filter((x) => x.mode === 'print').length;
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'crash now' });
const wcr = await until(async () => { const w = await work(); return w && w.stream && /stopped \(exit 3\)/.test(w.stream.error || '') ? w : null; });
check('claude stopping by itself: the runner stays, the piece of work says so', !!wcr, JSON.stringify((await work()).stream));
const rs = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Back again' });
const again2 = await until(async () => { const p2 = flog().filter((x) => x.mode === 'print'); return p2.length > nPrint && p2[p2.length - 1].argv.includes('--resume') && flog().some((x) => x.got && x.got.type === 'user' && x.got.message.content === 'Back again') ? true : null; });
check('the next words start it again on the same session (--resume)', rs.status === 200 && !!again2, JSON.stringify(rs));

// ------------------------------------------------------------ Refuse with a reason, Edit then allow

await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'probe: refuse me' });
const c2 = await openCard();
const r2 = await post('/api/checkpoints/answer', { id: c2 && c2.id, decline: true, reason: 'not on this branch' });
const refusedLog = await until(async () => flog().find((x) => x.refused != null) || null);
check('Refuse with a reason: its deny carries the reason', r2.status === 200 && r2.body.checkpoint.state === 'declined' && !!refusedLog && /not on this branch/.test(refusedLog.refused), JSON.stringify(r2) + JSON.stringify(refusedLog));
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'probe: edit me' });
const c3 = await until(async () => (await cards()).find((c) => c.kind === 'permission' && c.state === 'open' && c.id !== (c2 && c2.id)) || null);
const r3 = await post('/api/checkpoints/answer', { id: c3 && c3.id, approve: true, command: 'echo edited-probe > probe.txt' });
const ran3 = await until(async () => flog().find((x) => x.ran === 'echo edited-probe > probe.txt') || null);
check('Edit then allow: the edited command is the one that runs', r3.status === 200 && r3.body.checkpoint.words.after.head === 'Allowed as edited' && !!ran3 && fs.readFileSync(path.join(PROJ, 'probe.txt'), 'utf8').trim() === 'edited-probe', JSON.stringify(r3));

// ------------------------------------------------------------ a hub restart with a card open

await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'probe again' });
const c4 = await until(async () => (await cards()).find((c) => c.kind === 'permission' && c.state === 'open' && ![c2, c3].some((x) => x && x.id === c.id)) || null);
const runnerPid = JSON.parse(fs.readFileSync(path.join(MC, 'workers', fs.readdirSync(path.join(MC, 'workers')).find((d) => d.startsWith('w')), 'status.json'), 'utf8')).pid;
await until(async () => alertLines() >= 4, 5000);
const alertsBefore = alertLines();
await B.restart();
const back4 = await until(async () => (await cards()).find((c) => c.id === (c4 && c4.id) && c.state === 'open') || null, 25000);
let runnerAlive = false;
try { process.kill(runnerPid, 0); runnerAlive = true; } catch { /* gone */ }
check('a hub restart: the runner and its pane go on, its open card comes back with the same id', !!c4 && !!back4 && runnerAlive && (await panes()).some((p) => p.id === paneId), B.log().slice(-1500));
await sleep(1500);
check('the card that came back was not alerted again', alertLines() === 0 && alertsBefore === 4, `${alertsBefore} before; after: ${B.log().split('\n').filter((l) => /desktop:/.test(l)).join(' | ')}`);
const r4 = await post('/api/checkpoints/answer', { id: back4 && back4.id, approve: true, allow: 'session' });
const ran4 = await until(async () => flog().filter((x) => x.ran === 'echo ravenry-probe > probe.txt').length >= 2 ? flog().filter((x) => x.ran).pop() : null);
check('Allow for this session, after the restart: it runs, and the rule goes with the answer at the session level', r4.status === 200 && r4.body.checkpoint.words.after.head === 'Allowed for this session' && !!ran4 && JSON.stringify(ran4.permissions) === JSON.stringify([{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'echo ravenry-probe *' }], behavior: 'allow', destination: 'session' }]), JSON.stringify(r4) + JSON.stringify(ran4));
const n5 = flog().filter((x) => x.ran).length;
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'probe three' });
const ran5 = await until(async () => flog().filter((x) => x.ran).length > n5 ? flog().filter((x) => x.ran).pop() : null);
await sleep(500);
check('the next request that rule covers is not asked: no card, it runs', !!ran5 && ran5.covered === true && !(await cards()).some((c) => c.kind === 'permission' && c.state === 'open'), JSON.stringify(ran5));

// ------------------------------------------------------------ Open in terminal

const printsBefore = flog().filter((x) => x.mode === 'print').length;
const tk = await post('/api/workers/takeover', { work: w0.id });
const tui = await until(async () => flog().find((x) => x.mode === 'tui') || null, 15000);
check('Open in terminal: its claude TUI runs on the same session (--resume <id>)', tk.status === 200 && !!tui && tui.argv.join(' ') === `--resume ${sid}`, JSON.stringify(tk) + JSON.stringify(tui));
const tuiScreen = await until(async () => { const s = await screen(paneId); return /Claude Code stand-in \(ravenry test\), resumed/.test(s) ? s : null; });
check('in the same pane', !!tuiScreen, await screen(paneId));
const lbl = await until(async () => { const p = (await panes()).find((x) => x.id === paneId); return p && p.labels['ravenry.transport'] === 'pty' ? p : null; });
check('its label says pty while its terminal runs', !!lbl);
const wt = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'terminal' ? w : null; });
check('the piece of work says terminal, since when', !!wt && !!wt.stream.since, JSON.stringify((await work()).stream));
// No print-mode process started while its terminal runs, and the last one ended before (the stand-in logs its stdin's end).
const printEnded = flog().filter((x) => x.mode === 'print').length === printsBefore;
check('the print-mode process ended first: one driver at a time', printEnded);
const rt = await until(async () => { const r = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'typed in the terminal' }); return r.status === 200 ? r : null; }, 15000);
const typedTui = await until(async () => flog().find((x) => x.tui === 'typed in the terminal') || null);
check('a Reply while it is taken over is typed into its terminal', !!rt && rt.body.via !== 'stream' && !!typedTui, JSON.stringify(rt) + B.log().slice(-600));

// ------------------------------------------------------------ Back to cards

const hb = await post('/api/workers/handback', { work: w0.id });
const resumed = await until(async () => flog().filter((x) => x.mode === 'print')[printsBefore] || null, 20000);
const ra = (resumed && resumed.argv) || [];
check('Back to cards: its terminal quits, the stream resumes the same session with the rule allowed for it', hb.status === 200 && !!resumed && ra.includes('--resume') && ra[ra.indexOf('--resume') + 1] === sid && ra.includes('--allowedTools') && ra.includes('Bash(echo ravenry-probe *)'), JSON.stringify(hb) + JSON.stringify(ra));
const lbl2 = await until(async () => { const p = (await panes()).find((x) => x.id === paneId); return p && p.labels['ravenry.transport'] === 'stream' ? p : null; });
const wc = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'cards' ? w : null; });
check('its label says stream again, the piece of work says cards', !!lbl2 && !!wc);
const rb = await until(async () => { const r = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Hello again' }); return r.status === 200 && r.body.via === 'stream' ? r : null; }, 15000);
const heard2 = await until(async () => flog().filter((x) => x.got && x.got.type === 'user' && x.got.message.content === 'Hello again').length ? true : null);
check('a Reply after it goes through the stream again', !!rb && !!heard2);
const log3 = await screen(paneId);
check('its log says it is back on cards', /Back to cards/.test(log3) && /Heard: Hello again/.test(log3), log3);

// ------------------------------------------------------------ step 2: its own questions

const deskRow = async () => ((await B.state()).desk.sessions || []).find((r) => r.surfaceId === sf) || null;
const flogN = (f) => flog().filter(f).length;
const askCard = (not = []) => until(async () => (await cards()).find((c) => c.kind === 'ask' && c.state === 'open' && c.question && !not.includes(c.id)) || null, 15000);
const alertsBeforeQ = alertLines();
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me twice which tests' });
const q1 = await askCard();
const qw = q1 && q1.words && q1.words.question;
check('its own question is an ask card, held by the hub, keyed to the piece of work: the question, its options, its own words allowed', !!q1 && q1.workId === w0.id && q1.title === 'Which tests should run first?' && JSON.stringify(q1.options) === JSON.stringify(['unit', 'e2e', 'smoke']) && q1.free_text === true && q1.question.count === 2 && q1.question.index === 0, JSON.stringify(q1));
check('its words: Claude Code asks, Question 1 of 2, each option with what it means, its own question', !!qw && qw.lead === 'Claude Code asks' && qw.step === 'Question 1 of 2' && qw.options[2].label === 'smoke' && qw.options[2].sub === 'Run the smoke tests first' && /as if you typed it in its terminal/.test(qw.own.text) && q1.words.heading === 'Claude Code asks', JSON.stringify(q1 && q1.words));
await until(async () => alertLines() > alertsBeforeQ, 5000);
check('the question alerted', alertLines() > alertsBeforeQ);
const wq = await work();
check('the piece of work says it asks, from its stream', !!wq.stream && wq.stream.asks === 'question' && /^Asks: Which tests/.test((wq.stream.now || {}).text || ''), JSON.stringify(wq.stream));
const qa1 = await answerOnPhone({ id: q1.id, choice: 2, by: 'phone' });
check('answered from the phone (its alert\'s button): the card closes answered with the option', qa1.status === 200 && qa1.body.checkpoint.state === 'answered' && qa1.body.checkpoint.answer.option === 'smoke', qa1.text);
const q2 = await askCard([q1.id]);
check('then its second question, a card of its own: Question 2 of 2', !!q2 && q2.title === 'Which branch should they run on?' && q2.words.question.step === 'Question 2 of 2' && !(await cards()).some((c) => c.id === q1.id && c.state === 'open'), JSON.stringify(q2));
const qa2 = await post('/api/checkpoints/answer', { id: q2 && q2.id, text: 'dev, please' });
const answered = await until(async () => flog().find((x) => x.answered) || null);
check('in its own words on the board; both answers go back together on the same request, as its terminal sends them', qa2.status === 200 && !!answered && answered.answered['Which tests should run first?'] === 'smoke' && answered.answered['Which branch should they run on?'] === 'dev, please', JSON.stringify(qa2) + JSON.stringify(answered));
const qr = await until(async () => { const w = await work(); return w && w.stream && /smoke, dev, please/.test((w.stream.now || {}).text || '') ? w : null; });
check('it went on with the answers: its reply says them', !!qr, JSON.stringify((await work()).stream));
const logQ = await screen(paneId);
check('its log: what it asks, and the answers', /Asks\s+Which tests should run first\? \(and 1 more\)/.test(logQ) && /Answered, from the phone: smoke \(1 more to answer\)/.test(logQ) && /Answered: dev, please/.test(logQ), logQ.slice(-1500));
// Not answered: its reason goes back.
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me once more' });
const q3 = await askCard([q1.id, q2 && q2.id]);
const qd = await post('/api/checkpoints/answer', { id: q3 && q3.id, decline: true, reason: 'decide it yourself' });
const qref = await until(async () => flog().find((x) => x.refused && /decide it yourself/.test(x.refused)) || null);
check('not answered, with a reason: it is told, in its words', qd.status === 200 && qd.body.checkpoint.state === 'declined' && !!qref, JSON.stringify(qd) + JSON.stringify(qref));
// A hub restart with a question open: the same card comes back, not alerted again.
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me after a restart' });
const q4 = await askCard([q1.id, q2 && q2.id, q3 && q3.id]);
await sleep(1200);
await B.restart();
const q4b = await until(async () => (await cards()).find((c) => c.id === (q4 && q4.id) && c.state === 'open') || null, 25000);
await sleep(1500);
check('a hub restart with its question open: the same card comes back, not alerted again', !!q4 && !!q4b && alertLines() === 0, `${q4 && q4.id} ${B.log().split('\n').filter((l) => /desktop:/.test(l)).join(' | ')}`);
await post('/api/checkpoints/answer', { id: q4b && q4b.id, choice: 0 });
await until(async () => { const w = await work(); return w && w.stream && !w.stream.working ? w : null; });

// ------------------------------------------------------------ step 2: Steer, Stop, Stop and say this

const nTurns = () => flogN((x) => x.got && x.got.type === 'user');
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly' });
const ws2 = await until(async () => { const w = await work(); return w && w.stream && w.stream.working && /^Running npm test/.test((w.stream.now || {}).text || '') ? w : null; });
const row2 = await deskRow();
check('mid-turn: its piece of work says it works and can be steered; its session is on the Desk inside its piece of work', !!ws2 && ws2.stream.steer === true && !!row2 && row2.inWork === true && row2.group === 'moving' && row2.stream && row2.stream.working === true, JSON.stringify(row2));
const st1 = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'Skip the low E strums, that recording clips' });
const steered = await until(async () => flog().find((x) => x.steered === 'Skip the low E strums, that recording clips') || null);
check('Steer: the words go into the running turn (taken by it, not queued as a turn of their own)', st1.status === 200 && st1.body.via === 'stream' && st1.body.steered === true && st1.body.delivered === 'into its turn' && !!steered, JSON.stringify(st1));
const turnsAtSteer = flogN((x) => x.got && x.got.type === 'user');
const traceKey = `/api/desk/trace?key=${encodeURIComponent(`chord-lab/${sf}`)}`;
const after = await until(async () => { const w = await work(); const t = w && w.stream && !w.stream.working ? await get(traceKey) : null; return t && t.reply && /You said: Skip the low E strums, that recording clips/.test(t.reply.text) ? t : null; }, 40000);
check('the running turn read them: its reply says what was steered, and no other turn ran for them', !!after && flogN((x) => x.got && x.got.type === 'user') === turnsAtSteer, `${JSON.stringify((await work()).stream)} ${JSON.stringify(after && after.reply)}`);
const logS = await screen(paneId);
check('its log: You Steered: "..."', /You\s+Steered: "Skip the low E strums, that recording clips"/.test(logS), logS.slice(-1200));
// Stop.
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly again' });
await until(async () => { const w = await work(); return w && w.stream && w.stream.working && /^Running npm test/.test((w.stream.now || {}).text || '') ? w : null; });
const t0 = Date.now();
const sp = await post('/api/workers/stop', { work: w0.id });
const stopped = await until(async () => { const w = await work(); return w && w.stream && !w.stream.working ? w : null; }, 10000);
const intr = flog().filter((x) => x.got && x.got.type === 'control_request' && x.got.request.subtype === 'interrupt');
check('Stop: its turn is interrupted (its own interrupt), at once', sp.status === 200 && !!stopped && intr.length >= 1 && Date.now() - t0 < 8000 && flog().some((x) => x.ran === 'npm test -- --watch=false' && x.stopped), JSON.stringify(sp));
// Stop and say this.
const turnsBefore = nTurns();
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly once more' });
await until(async () => { const w = await work(); return w && w.stream && w.stream.working && /^Running npm test/.test((w.stream.now || {}).text || '') ? w : null; });
const ss = await post('/api/workers/stop', { work: w0.id, text: 'Say pineapple' });
const pine = await until(async () => { const w = await work(); return w && w.stream && /Heard: Say pineapple/.test((w.stream.now || {}).text || '') ? w : null; }, 15000);
check('Stop and say this: the turn stops and the words go at once after, as a turn of their own (never steered into the stopped one)', ss.status === 200 && ss.body.via === 'stream' && !!pine && !flog().some((x) => x.steered === 'Say pineapple') && nTurns() === turnsBefore + 2, JSON.stringify(ss) + ` ${nTurns()} ${turnsBefore}`);
// Stop with a card open: the card is withdrawn with the turn.
// (Its question: the probe's command is allowed for this session by now, so it asks no permission for it.)
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me, then be stopped' });
const c5 = await askCard([q1.id, q2 && q2.id, q3 && q3.id, q4 && q4.id]);
await post('/api/workers/stop', { work: w0.id });
const gone5 = await until(async () => { const all = await (await fetch(base + '/api/checkpoints?all=1')).json(); const x = (all.checkpoints || []).find((c) => c.id === (c5 && c5.id)); return x && x.state !== 'open' ? x : null; }, 10000);
check('Stop with its card open: the card is withdrawn, "the turn was stopped"', !!c5 && !!gone5 && gone5.state === 'cancelled' && gone5.reason === 'the turn was stopped', JSON.stringify(gone5) + JSON.stringify(c5 && c5.id) + JSON.stringify(((await (await fetch(base + '/api/checkpoints?all=1')).json()).checkpoints || []).map((c) => [c.id, c.kind, c.state, c.reason])) + B.log().split('\n').filter((l) => /workers|checkpoint/.test(l)).slice(-8).join(' | '));
await until(async () => { const w = await work(); return w && w.stream && !w.stream.working ? w : null; });

// ------------------------------------------------------------ step 2: the calls page from its stream

const tr = await get(`/api/desk/trace?key=${encodeURIComponent(`chord-lab/${sf}`)}`);
const kinds = (tr.calls || []).map((c) => c.kind);
const askedP = (tr.calls || []).find((c) => c.kind === 'asked' && c.arg === 'echo ravenry-probe > probe.txt' && c.res && c.res.allowed === 'once');
const askedQ = (tr.calls || []).find((c) => c.kind === 'asked' && c.arg === 'Which tests should run first?' && c.res && c.res.answered === 'smoke, dev, please');
const steerC = (tr.calls || []).find((c) => c.kind === 'steer' && c.arg === 'Skip the low E strums, that recording clips');
const runC = (tr.calls || []).find((c) => c.kind === 'run' && c.arg === 'npm test -- --watch=false' && c.res && c.res.failed === 3);
check('the calls page reads its stream: its calls, the person\'s answers among them (Asked: ... you allowed, you answered) and what was steered', tr.ok && tr.local && tr.stream && tr.stream.drive === 'cards' && !!askedP && !!askedQ && !!steerC && !!runC && kinds.includes('run'), JSON.stringify(tr).slice(0, 1500));
check('its first words and its last reply, from its stream', !!tr.first && /Run the plan "Chord detection"/.test(tr.first.text) && !!tr.reply && !!tr.reply.text, JSON.stringify({ first: tr.first, reply: tr.reply }));

// ------------------------------------------------------------ step 2: a runner that died

const statusFile = () => JSON.parse(fs.readFileSync(path.join(MC, 'workers', fs.readdirSync(path.join(MC, 'workers')).find((d) => d.startsWith('w')), 'status.json'), 'utf8'));
const printsN = () => flogN((x) => x.mode === 'print');
let p1 = printsN();
process.kill(statusFile().pid, 'SIGKILL');
const rv1 = await until(async () => { const st = statusFile(); return st.pid && st.state !== 'starting' && printsN() > p1 ? st : null; }, 25000);
const newPrint = flog().filter((x) => x.mode === 'print').pop();
const na = (newPrint && newPrint.argv) || [];
const newPane = await until(async () => (await panes()).find((p) => p.labels['ravenry.role'] === 'worker' && p.labels['ravenry.work'] === w0.id && p.id !== paneId) || null);
check('its runner killed while idle: it starts again by itself, in a new pane labelled as before, on the same session (--resume) with the rule allowed for it', !!rv1 && na.includes('--resume') && na[na.indexOf('--resume') + 1] === sid && na.includes('Bash(echo ravenry-probe *)') && !!newPane && newPane.labels['ravenry.transport'] === 'stream', JSON.stringify(na) + B.log().split('\n').filter((l) => /workers/.test(l)).slice(-5).join(' | '));
const sf2 = newPane ? `ravenry:${newPane.id}` : sf;
const wr = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'cards' && (w.sessions || []).some((x) => x.surfaceId === sf2) ? w : null; });
const rr = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf2, text: 'Still there?' });
const heardR = await until(async () => flog().find((x) => x.got && x.got.type === 'user' && x.got.message.content === 'Still there?') || null);
check('its piece of work follows it; the next Reply reaches it through its stream', !!wr && rr.status === 200 && rr.body.via === 'stream' && !!heardR, JSON.stringify(rr));
// Killed mid-turn: started again, told so first.
await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf2, text: 'run the tests slowly after' });
await until(async () => { const w = await work(); return w && w.stream && w.stream.working ? w : null; });
p1 = printsN();
process.kill(statusFile().pid, 'SIGKILL');
const told = await until(async () => flog().find((x) => x.got && x.got.type === 'user' && /^Ravenry restarted while you worked\. Look at where you were and go on\.$/.test(x.got.message.content)) || null, 25000);
check('killed mid-turn: it starts again on its session and is told first that Ravenry restarted while it worked', !!told && printsN() > p1, B.log().split('\n').filter((l) => /workers/.test(l)).slice(-5).join(' | '));
await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'cards' && !w.stream.died ? w : null; });
await sleep(1500);
// The third death in ten minutes: not started again; the Desk says so; the next words try again.
p1 = printsN();
process.kill(statusFile().pid, 'SIGKILL');
const wd = await until(async () => { const w = await work(); return w && w.stream && w.stream.died ? w : null; }, 20000);
await sleep(2500);
check('a third death in ten minutes: not started again, its piece of work says so on cards', !!wd && wd.stream.drive === 'cards' && /keeps stopping/.test(wd.stream.error || '') && printsN() === p1, JSON.stringify(wd && wd.stream));
const deadSf = `ravenry:${JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')).workers.pop().pane}`;
const rt3 = await post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: deadSf, text: 'Try again please' });
const back3 = await until(async () => flog().find((x) => x.got && x.got.type === 'user' && x.got.message.content === 'Try again please') || null, 25000);
check('the next words sent start it again on its session, and go first', rt3.status === 200 && !!back3 && flog().filter((x) => x.mode === 'print').pop().argv.includes('--resume'), JSON.stringify(rt3));
// Dead again: Open in terminal starts it in its terminal on the same session.
await until(async () => { const w = await work(); return w && w.stream && !w.stream.working && !w.stream.died ? w : null; });
await sleep(1000);
const tuis = flogN((x) => x.mode === 'tui');
process.kill(statusFile().pid, 'SIGKILL');
await until(async () => { const w = await work(); return w && w.stream && w.stream.died ? w : null; }, 20000);
const tk2 = await post('/api/workers/takeover', { work: w0.id });
const tui2 = await until(async () => flogN((x) => x.mode === 'tui') > tuis ? flog().filter((x) => x.mode === 'tui').pop() : null, 20000);
const wt2 = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'terminal' ? w : null; });
check('dead, Open in terminal: its terminal on the same session', tk2.status === 200 && !!tui2 && tui2.argv.join(' ') === `--resume ${sid}` && !!wt2, JSON.stringify(tk2));
const hb2 = await post('/api/workers/handback', { work: w0.id });
const wc2 = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'cards' ? w : null; }, 20000);
check('and Back to cards from there', hb2.status === 200 && !!wc2);
const lastPane = JSON.parse(fs.readFileSync(path.join(MC, 'workers', 'workers.json'), 'utf8')).workers.pop().pane;

// ------------------------------------------------------------ closing its pane

await dc.request('pane.close', { pane: lastPane || paneId, grace_ms: 500 }).catch(() => null);
const ended = await until(async () => { const w = await work(); return w && !w.stream ? w : null; }, 20000);
check('closing its pane ends the worker: the piece of work has no stream any more', !!ended, JSON.stringify((await work() || {}).stream));
check('no hub error about workers', !/workers: .*(TypeError|ReferenceError)/.test(B.log()), B.log().split('\n').filter((l) => /workers/.test(l)).join('\n'));

console.log(fails ? `\n${fails} failed (${T})` : `\nall passed (hub started ${B.starts} times)`);
B.stop();
if (!fails) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* kept */ } }
process.exit(fails ? 1 : 0);
