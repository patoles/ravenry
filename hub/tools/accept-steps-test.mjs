#!/usr/bin/env node
// What a finished plan came to, on its Ready to accept card (server/plansteps.mjs, the accept-what picture A,
// 2026-12-13: "It asks me to accept but I don't know what, tapping the card opens the chat"). On a real plan's
// copy (fixtures/plans/accept-transcripts.md: 5 steps, a gate answered, a step skipped, a branch taken, its Log),
// made a piece of work and finished, as the Desk gets it from works.finish():
// - its steps: kind, mark, state, a short name, its result in a line (from the Log, the answer, the skip, the arm);
// - each step's proof lines and file, the gate's question and answer, the skipped words, the arms with the one taken;
// - the result on top (the arm taken, with why), the count ("4 done, 1 skipped", by the person), its Done when line;
// - bounded: proof lines cut, at most four a step;
// - a piece of work with only done-when checks has none (its tiles say it); one not ready carries none.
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
const list = works.finish(works.build([project]), []);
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
// Not ready: no steps sent.
fs.writeFileSync(bf, fs.readFileSync(bf, 'utf8').replace('- [x] Do: Line filter over', '- [ ] Do: Line filter over'));
const w2 = works.finish(works.build([{ ...project, brief: { file: bf, plan: plans() } }]), []).find((x) => x.title === 'Better Japanese transcripts');
check('a piece of work not ready carries no steps', w2 && w2.state !== 'ready' && w2.steps === null, w2 && w2.state);

fs.rmSync(MC, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
