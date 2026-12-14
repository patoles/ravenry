#!/usr/bin/env node
// What a finished plan came to, on its Ready to accept card (server/plansteps.mjs, the accept-what picture A,
// 2026-12-13: "It asks me to accept but I don't know what, tapping the card opens the chat"). On a real plan's
// copy (fixtures/plans/accept-transcripts.md: 5 steps, a gate answered, a step skipped, a branch taken, its Log),
// made a piece of work and finished, as the Desk gets it from works.finish(), and a second real plan's
// (fixtures/plans/accept-browser.md: proofs that start with their file, "Steps 1 to 3 done: a, b, c" in its Log):
// - a step's result never starts with a file or a command, never capitalises one, and is cut at a word;
// - readyAt: when the plan really finished (its last time), for "finished N min ago"; never after now, a time written
//   out of order (fixtures/plans/out-of-order-times.md) read as the day before, not hours ahead;
// - its steps: kind, mark, state, a short name, its result in a line (from the Log, the answer, the skip, the arm);
// - each step's proof lines and file, the gate's question and answer, the skipped words, the arms with the one taken;
// - the result on top (the arm taken, with why), the count ("4 done, 1 skipped", by the person), its Done when line;
// - bounded: proof lines cut, at most four a step;
// - a piece of work with only done-when checks has none (its tiles say it); one not ready carries none;
// - done in place (no worktree of its own), these finished plans are done by themselves (docs/CHECKER.md section 7)
//   and carry the same steps on their Done today card; the card's content is read here on the Ready to accept path
//   (finish's autoDone off), the path a reopened one or one in its own worktree takes.
// No board, no model call, no terminal.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const MC = fs.mkdtempSync(path.join(ROOT, '.tmp', 'accept-steps-test-'));
process.env.RAVENRY_HOME = MC;

const brief = await import('../server/brief.mjs');
const gates = await import('../server/gates.mjs');
const works = await import('../server/works.mjs');
const { deskSteps } = await import('../server/plansteps.mjs');
const fmt = await import('../server/planfmt.mjs');

let failed = 0;
let passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (ok) passed++; else failed++; };

const PLAN = fs.readFileSync(path.join(ROOT, 'tools', 'fixtures', 'plans', 'accept-transcripts.md'), 'utf8').trim();
const CHECKED = [
  '### Spectator camera',
  'Runs on its own. Started: 2026-12-12 09:00. Not in the plan: stop and ask.',
  'Goal: "A camera for spectators"',
  '',
  '- [x] Done when: The camera follows the ball',
  '  - Proof: 20 goals, the ball in frame each time (09:20)',
].join('\n');
const BOTH = [
  '### Units on the widget',
  'Runs on its own. Started: 2026-12-12 10:00. Not in the plan: stop and ask.',
  'Goal: "The widget shows the units you picked"',
  '',
  '- [x] Do: Read the units setting',
  '  - Proof: committed 0b2c4d1 (10:10)',
  '- [x] Done when: The widget switches units',
  '  - Proof: 10 switches (10:20)',
].join('\n');
const dir = path.join(MC, 'tutor');
fs.mkdirSync(dir, { recursive: true });
const bf = path.join(dir, 'BRIEF.md');
fs.writeFileSync(bf, `# Tutor\n\nGoal: Lessons from episodes.\n\n## Plan\n${PLAN}\n\n${CHECKED}\n\n${BOTH}\n\n## Next step\nGo.\n`);
const plans = () => brief.parseBrief(fs.readFileSync(bf, 'utf8')).plan;
const [tp, cp, bp] = plans();
check('the fixture parses as a plan of 5 steps', tp && tp.plan && tp.steps.length === 5 && tp.title === 'Better Japanese transcripts', tp && tp.steps.length);

// Both started on the board (a piece of work each), the gate passed by the person.
works.promote('tutor', bf, tp, { how: 'start', surfaceId: 'ravenry:t1', sessionId: 'sid-t1' });
works.promote('tutor', bf, cp, { how: 'start', surfaceId: 'ravenry:t2', sessionId: 'sid-t2' });
gates.recordStart(bf, tp);
gates.recordStart(bf, cp);
works.promote('tutor', bf, bp, { how: 'start', surfaceId: 'ravenry:t3', sessionId: 'sid-t3' });
gates.recordStart(bf, bp);
const g = fmt.gatesOf(tp)[0];
gates.recordPass(bf, tp, g.key, { answer: 'skip cloud, go to the line filter with local models', by: 'board' });
const S = (sf, sid) => ({ surfaceId: sf, sessionId: sid, topic: 'Models in the browser', state: 'idle', live: true, handed: false, working: false, startedAt: '2026-12-13T10:00:00Z' });
const project = { id: 'tutor', name: 'episode-tutor', primary: 'ravenry:t1', brief: { file: bf, plan: plans() }, sessions: [S('ravenry:t1', 'sid-t1'), S('ravenry:t2', 'sid-t2'), S('ravenry:t3', 'sid-t3')] };
// The Ready to accept path (as a reopened one, or one in its own worktree): nothing done by itself here.
const list = works.finish(works.build([project]), [], { autoDone: false });
const w = list.find((x) => x.title === 'Better Japanese transcripts');
const c = list.find((x) => x.title === 'Spectator camera');
check('the finished plan is ready to accept, with no done-when checks', w && w.state === 'ready' && w.total === 0, w && `${w.state} ${w.total} ${w.line}`);
const st = (w && w.steps) || [];
check('five steps, in order, with their kinds', st.map((s) => s.kind).join(',') === 'do,gate,do,do,branch', st.map((s) => s.kind).join(','));
check('their marks and states', st.map((s) => s.mark).join('') === 'xx-xx' && st.map((s) => s.state).join(',') === 'done,done,skip,done,done', st.map((s) => `${s.mark}:${s.state}`).join(' '));
check('a Do step named by its words before the colon, the rest under it', st[0] && st[0].name === 'Local strong models on One-Punch Man, Marginal Prince, Monster Strike' && /^Whisper large-v3/.test(st[0].more || ''), st[0] && `${st[0].name} | ${st[0].more}`);
check('a gate named by its question', st[1] && st[1].name === 'Which services, with which key?' && /^Cloud models need an API key/.test(st[1].more || ''), st[1] && st[1].name);
check('a branch named by its question, capital first', st[4] && /^Does the best single source reach <= 10 %/.test(st[4].name), st[4] && st[4].name);
// Each step's result in a line.
check('a Do step\'s result from its Log line', st[0] && st[0].res === 'Whisper large-v3-turbo best everywhere, 15.4 / 6.0 / 6.3 % in-cue kana CER (SenseVoice 22.5 / 8.0 / 9.7)', st[0] && st[0].res);
check('the gate\'s result: You chose, with the answer', st[1] && st[1].res === 'You chose: skip cloud, go to the line filter with local models' && st[1].answer === 'skip cloud, go to the line filter with local models', st[1] && st[1].res);
check('the gate\'s question whole', st[1] && /^Local turbo is at 6 % on the two calm episodes/.test(st[1].question || '') && /permission check blocked my search\.$/.test(st[1].question || ''), st[1] && st[1].question);
check('the skipped step: Skipped, in its own words', st[2] && st[2].res === 'Skipped: you chose "skip cloud, go to the line filter with local models" at the gate' && /^you chose/.test(st[2].skipped || ''), st[2] && st[2].res);
check('the line filter\'s result from its Log line', st[3] && st[3].res === 'Filter keeps 78 / 116 / 167 lines at 99 / 96 / 91 % hand-checked precision', st[3] && st[3].res);
check('the branch\'s result: the arm taken', st[4] && st[4].res === 'No: lessons use filtered lines only', st[4] && st[4].res);
// What opens in place.
check('a Do step\'s proof and its file', st[0] && st[0].proofs.length === 7 && /kotoba v2 20.4 \/ 10.1 \/ 10.1$/.test(st[0].proofs[0]) && /^in-cue kana CER on the same VAD 0\.2 segments/.test(st[0].proofs[0]) && st[0].proofs[1] === 'Turbo is best on all 3; clean scenes 7 %, loud music 18 to 27 %' && st[0].file === 'bench/asr/scores/table.md', st[0] && st[0].file);
check('the line filter\'s file', st[3] && st[3].file === 'scores/linefilter.md', st[3] && st[3].file);
check('proofs as their sentences, at most 8 lines of 320 characters', st.every((s) => s.proofs.length <= 8 && s.proofs.every((p) => p.length <= 320)) && st[3].proofs.length >= 4, st.map((s) => s.proofs.length).join(','));
const arms = (st[4] && st[4].arms) || [];
check('the branch arms: Yes not taken, No taken, with why', arms.length === 2 && arms[0].cond === 'Yes' && arms[0].state === 'skip' && arms[1].cond === 'No' && arms[1].state === 'taken' && arms[1].then === 'lessons use filtered lines only' && arms[1].why === 'Best single source is turbo at 15.4 / 6.0 / 6.3 % in-cue kana CER; One-Punch Man misses 10 %', JSON.stringify(arms));
check('the arm\'s proof is not the branch\'s own', st[4] && st[4].proofs.length === 0, st[4] && st[4].proofs.length);
check('each step has its time', st.every((s) => typeof s.at === 'string' && !Number.isNaN(Date.parse(s.at))), st.map((s) => s.at).join(' '));
// On top.
check('the result: the arm taken, in its words, with why', w && w.result && w.result.title === 'Lessons use filtered lines only' && w.result.line === 'Best single source is turbo at 15.4 / 6.0 / 6.3 % in-cue kana CER; One-Punch Man misses 10 %', w && JSON.stringify(w.result));
check('the count: 5 steps, 4 done, 1 skipped by the person', w && w.stepCount && w.stepCount.total === 5 && w.stepCount.done === 4 && w.stepCount.skipped === 1 && w.stepCount.left === 0 && w.stepCount.byYou === true, w && JSON.stringify(w.stepCount));
check('its Done when line (a plain line, no check)', w && /^every model below is scored on the 3 episodes/.test(w.doneWhen || ''), w && w.doneWhen);
check('bounded: under 10 KB of JSON', JSON.stringify({ steps: w.steps, result: w.result }).length < 10000, JSON.stringify(w.steps).length);
check('no em dash in what the card says', !/\u2014/.test(JSON.stringify(w.steps)));
// A piece of work with only done-when checks: its tiles say it, no steps.
check('a checked work with no Do, Gate or Branch carries no steps', c && c.state === 'ready' && c.total === 1 && c.steps === null && c.result === null, c && `${c.state} ${c.total} ${JSON.stringify(c.steps)}`);
const b = list.find((x) => x.title === 'Units on the widget');
check('a checked work with a Do step: its step rows, no result on top (its tiles say it)', b && b.state === 'ready' && b.total === 1 && b.steps && b.steps.length === 1 && b.result === null, b && `${b.state} ${b.total} ${JSON.stringify(b.result)}`);
// A plan with both: its Do steps beside its checks.
const both = deskSteps(fmt.parsePlanBlock('Units', ['Runs on its own. Started: 2026-12-12 09:00.', '- [x] Do: Read the units setting', '  - Proof: committed 0b2c4d1 (09:10)', '- [x] Done when: The widget switches units', '  - Proof: 10 switches (09:20)', '- [ ] Do: Tell the testers']), fmt.derive(fmt.parsePlanBlock('Units', ['Runs on its own. Started: 2026-12-12 09:00.', '- [x] Do: Read the units setting', '  - Proof: committed 0b2c4d1 (09:10)', '- [x] Done when: The widget switches units', '  - Proof: 10 switches (09:20)', '- [ ] Do: Tell the testers'])));
check('a plan with checks and steps: its Do steps alone as rows', both && both.steps.length === 2 && both.steps[0].res === 'Committed 0b2c4d1' && both.steps[1].state !== 'done' && both.count.left === 1, both && JSON.stringify(both.steps.map((s) => [s.name, s.res, s.state])));
// When it really finished: its plan's last time (the Log's "Plan complete" at 11:32), never when a screen saw it ready
// (2026-12-13: "finished just now" on a plan finished at 11:32, after the 15:17 update).
check('readyAt: the plan\'s last time (11:32 on its day), sent with the ready work', w && w.readyAt === new Date('2026-12-13T11:32').toISOString(), w && w.readyAt);
check('readyAt only when ready (a checked work: its last proof)', c && c.readyAt === new Date('2026-12-12T09:20').toISOString(), c && c.readyAt);

// The second real plan (fixtures/plans/accept-browser.md, "Models in the browser"): each proof starts with the file it
// was read from ("bench/asr/scores/x.json: in-cue kana CER 15.3 % ..."), its Log says "Steps 1 to 3 done: a, b, c".
const BROWSER = fs.readFileSync(path.join(ROOT, 'tools', 'fixtures', 'plans', 'accept-browser.md'), 'utf8').trim();
const parseOne = (md) => brief.parseBrief(`# Tutor\n\n## Plan\n${md}\n\n## Next step\nGo.\n`).plan[0];
const bo = parseOne(BROWSER);
const bv = deskSteps(bo, fmt.derive(bo));
const bs = (bv && bv.steps) || [];
const PATHY = /^[`'"]|^[\w.@+-]*\/[\w.@+-]|^[\w.-]+\.(json|md|py|mjs|js|txt|csv)\b/i;
check('browser plan: 4 steps, do do do branch', bs.map((s) => s.kind).join(',') === 'do,do,do,branch', bs.map((s) => s.kind).join(','));
check('browser plan: "Steps 1 to 3 done: a, b, c" gives each step its own part', bs[0] && bs[0].res === 'Turbo 241 s at 15.3 %' && bs[1].res === 'SenseVoice 249 s at 22.1 %' && bs[2].res === 'Filter 79 kept at 94.9 %', bs.map((s) => s.res).join(' | '));
check('browser plan: each step\'s time from that Log line', bs.slice(0, 3).every((s) => s.at === new Date('2026-12-13T13:40').toISOString()), bs.map((s) => s.at).join(' '));
check('browser plan: the branch says the arm taken', bs[3] && bs[3].res === 'Yes: the extension runs everything locally, no server', bs[3] && bs[3].res);
check('browser plan: the file still on each step, for its open card', bs[0] && bs[0].file === 'bench/asr/scores/-dUOzVp6-Y0.vad02.turbo-web.json' && bs[2].file === 'bench/asr/scores/-dUOzVp6-Y0.linefilter-web.json', bs.map((s) => s.file).join(' '));
check('browser plan: the proof lines keep their file (the open card says where)', bs[0] && /^bench\/asr\/scores\/-dUOzVp6-Y0\.vad02\.turbo-web\.json: in-cue kana CER 15\.3 %/.test(bs[0].proofs[0] || ''), bs[0] && bs[0].proofs[0]);
check('browser plan: the result on top, the arm taken', bv && bv.result && bv.result.title === 'The extension runs everything locally, no server' && /^8\.4 min one after the other/.test(bv.result.line || ''), bv && JSON.stringify(bv.result));
// With no Log line for a step: its proof's first sentence, without the file it starts with, never a capital on a path.
const nolog = parseOne(BROWSER.replace(/\nLog:[\s\S]*$/, ''));
const ns = deskSteps(nolog, fmt.derive(nolog)).steps;
check('no Log: a proof\'s leading "path:" dropped', ns[0].res.startsWith('In-cue kana CER 15.3 % (Python 15.4), rtf_asr 0.165 = 241 s') && ns[1].res.startsWith('In-cue kana CER 22.1 % (Python 22.5)') && ns[2].res === 'Browser + browser 79 kept at 94.9 % automatic precision (Python 78 at 93.6 %); not hand-checked', ns.map((s) => s.res).join(' | '));
check('no Log: never starts with a path or a command, never "Bench/"', ns.concat(bs).every((s) => !PATHY.test(s.res) && !/^Bench\//.test(s.res)), ns.map((s) => s.res.slice(0, 40)).join(' | '));
check('no Log: a long result cut at a word, at most 160', ns.every((s) => s.res.length <= 160) && ns.filter((s) => s.res.endsWith('...')).every((s) => /[\w%)]\.\.\.$/.test(s.res)) && ns.some((s) => s.res.endsWith('...')), ns.map((s) => s.res.slice(-24)).join(' | '));
// The first fixture with no Log: its line filter's proof starts with a command in backticks and its folder.
const tnolog = parseOne(PLAN.replace(/\nLog:[\s\S]*$/, ''));
const ts = deskSteps(tnolog, fmt.derive(tnolog)).steps;
check('no Log: "`cmd` (folder, file): ..." dropped to what it found', ts[3] && ts[3].res.startsWith('Rule = no stock phrase, SenseVoice agrees within 10 %'), ts[3] && ts[3].res);
// A path is never given a capital; other Log forms.
const mk = (proof, log = []) => { const o = fmt.parsePlanBlock('P', ['Runs on its own. Started: 2026-12-12 09:00.', '- [x] Do: Write the scores', `  - Proof: ${proof} (09:10)`, '- [ ] Do: Tell the testers', ...(log.length ? ['', 'Log:', ...log.map((l) => `- ${l}`)] : [])]); return deskSteps(o, fmt.derive(o)).steps[0].res; };
check('a path alone is kept as it is, never capitalised', mk('scores/table.md written') === 'scores/table.md written', mk('scores/table.md written'));
check('a command in backticks keeps its case', mk('`npm test` passes, 42 tests') === '`npm test` passes, 42 tests', mk('`npm test` passes, 42 tests'));
check('"path says: ..." gives what it says', mk('bench/out.json says: CER 9 %') === 'CER 9 %', mk('bench/out.json says: CER 9 %'));
check('a Log line "Step 1 done: path: ..." drops the path too', mk('x', ['09:10 Step 1 done: scores/table.md: CER 9 %']) === 'CER 9 %', mk('x', ['09:10 Step 1 done: scores/table.md: CER 9 %']));
check('"Steps 1-2 done: a; b" and "Steps 1 and 2 done: a, b"', mk('x', ['09:10 Steps 1-2 done: scores in; testers told']) === 'Scores in' && mk('x', ['09:10 Steps 1 and 2 done: scores in, testers told']) === 'Scores in', `${mk('x', ['09:10 Steps 1-2 done: scores in; testers told'])} / ${mk('x', ['09:10 Steps 1 and 2 done: scores in, testers told'])}`);
check('a Log line for several steps with fewer parts: its whole line for each', mk('x', ['09:10 Steps 1 to 2 done: all scored']) === 'All scored', mk('x', ['09:10 Steps 1 to 2 done: all scored']));
check('a comma inside brackets never splits a part', mk('x', ['09:10 Steps 1 to 2 done: scored (2 runs, 3 files), told']) === 'Scored (2 runs, 3 files)', mk('x', ['09:10 Steps 1 to 2 done: scored (2 runs, 3 files), told']));

// Not ready: no steps sent.
const md0 = fs.readFileSync(bf, 'utf8');
fs.writeFileSync(bf, md0.replace('- [x] Do: Line filter over', '- [ ] Do: Line filter over'));
const w2 = works.finish(works.build([{ ...project, brief: { file: bf, plan: plans() } }]), [], { autoDone: false }).find((x) => x.title === 'Better Japanese transcripts');
check('a piece of work not ready carries no steps', w2 && w2.state !== 'ready' && w2.steps === null, w2 && w2.state);
fs.writeFileSync(bf, md0);

// Done in place, as the board's tick has it: each finished plan done by itself at the time it finished, its card's
// steps and result carried (the newest twelve done by themselves carry theirs).
const done = works.finish(works.build([{ ...project, brief: { file: bf, plan: plans() } }]), []);
const dw = done.find((x) => x.title === 'Better Japanese transcripts');
const dc = done.find((x) => x.title === 'Spectator camera');
check('done in place: the finished plan done by itself at 11:32, its line says so', dw && dw.state === 'accepted' && dw.autoDone === true && dw.accepted.by === 'auto' && dw.accepted.at === new Date('2026-12-13T11:32').toISOString() && dw.line === 'Done at 11:32', dw && `${dw.state} ${dw.line} ${JSON.stringify(dw.accepted)}`);
check('done by itself today: its steps, result and count as on its Ready card, readyAt its done time', dw && dw.steps && dw.steps.length === 5 && dw.result && dw.result.title === 'Lessons use filtered lines only' && dw.stepCount.total === 5 && dw.readyAt === dw.accepted.at, dw && JSON.stringify({ n: dw.steps && dw.steps.length, r: dw.result, at: dw.readyAt }));
check('done by itself, only done-when checks: done at its last proof, no step rows (its tiles say it)', dc && dc.state === 'accepted' && dc.autoDone && dc.steps === null && dc.accepted.at === new Date('2026-12-12T09:20').toISOString(), dc && `${dc.state} ${JSON.stringify(dc.steps)} ${dc.accepted && dc.accepted.at}`);

// Times out of order (a real plan's copy, fixtures/plans/out-of-order-times.md, 2026-12-14): started 23:54, finished
// 00:22, a fix logged at 01:15, then an answer's "23:56" written under them. Read at 01:19 the next day (the hub's clock,
// planfmt.mjs planNow), its "finished" time was 23:56 that evening, 22 hours ahead. Local times, none after now.
const SEEN = new Date('2026-12-14T01:19:00');
const OOO = parseOne(fs.readFileSync(path.join(ROOT, 'tools', 'fixtures', 'plans', 'out-of-order-times.md'), 'utf8').trim());
const od = fmt.derive(OOO, { now: SEEN.getTime() });
check('times out of order: its answer\'s 23:56 is the evening before, its proof 00:22, its last time 01:15', od.steps[0].answer.at === new Date('2026-12-13T23:56').toISOString() && od.steps[0].proofs[0].at === new Date('2026-12-14T00:22').toISOString() && od.lastAt === new Date('2026-12-14T01:15').toISOString(), JSON.stringify({ answer: od.steps[0].answer.at, proof: od.steps[0].proofs[0].at, last: od.lastAt }));
check('a time with no date is never after now (every step and Log time)', [...od.steps.flatMap((s) => [s.at, ...s.proofs.map((p) => p.at), s.answer && s.answer.at]), ...od.log.map((e) => e.at)].filter(Boolean).every((t) => Date.parse(t) <= SEEN.getTime()));
const rdir = path.join(MC, 'room');
fs.mkdirSync(rdir, { recursive: true });
const rbf = path.join(rdir, 'BRIEF.md');
fs.writeFileSync(rbf, `# Room\n\nGoal: A room in miniature.\n\n## Plan\n${fs.readFileSync(path.join(ROOT, 'tools', 'fixtures', 'plans', 'out-of-order-times.md'), 'utf8').trim()}\n\n## Next step\nGo.\n`);
const room = { id: 'room', name: 'tiny-room', primary: 'ravenry:r1', brief: { file: rbf, plan: brief.parseBrief(fs.readFileSync(rbf, 'utf8')).plan }, sessions: [S('ravenry:r1', 'sid-r1')] };
works.promote('room', rbf, room.brief.plan[0], { how: 'start', surfaceId: 'ravenry:r1', sessionId: 'sid-r1' });
process.env.RAVENRY_NOW = SEEN.toISOString();
const rw = works.finish(works.build([room]), [], { autoDone: false }).find((x) => x.title === 'First pictures of a scanned room');
delete process.env.RAVENRY_NOW;
check('times out of order, ready to accept: readyAt its last real time (01:15), never after now', rw && rw.state === 'ready' && rw.readyAt === new Date('2026-12-14T01:15').toISOString(), rw && `${rw.state} ${rw.readyAt}`);

fs.rmSync(MC, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
