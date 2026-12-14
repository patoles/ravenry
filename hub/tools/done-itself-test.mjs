#!/usr/bin/env node
// Work done in place is done by itself (docs/CHECKER.md section 7, 2026-12-13: asked "When work is done in its own
// folder with nothing to merge, should the Desk still ask you to Accept it?", the answer "No Accept: show it under
// Done today, with Reopen"). On crafted briefs under .tmp/ and made-up ticks (server/works.mjs build and finish):
// - a plan run in the project's folder, finished: recorded done by itself (gates.recordAccept, by 'auto') at the time
//   it finished, its line "Done at hh:mm", never ready to accept;
// - a session given a done-when, every check proven: the same;
// - in its own worktree (an Accept merges its branch): ready to accept, as before;
// - not while a session of it works; not with a check ticked with no proof; not with a step of its plan still open;
// - with the checker on: only once its checker's records prove every check, never on the worker's lines;
// - Reopen sticks: ready to accept, never done by itself again while its plan stays as it was; the person's Accept
//   then accepts it as before;
// - a new proof after the Reopen (or a new step) lets it be done by itself again;
// - times out of order (a real plan's answer "23:56" written under its "01:15"): done at its last real time, never after
//   now; a done time kept after now heals to its real finish; none is recorded after the moment it is recorded.
// No board, no model call, no terminal.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const MC = fs.mkdtempSync(path.join(ROOT, '.tmp', 'done-itself-test-'));
process.env.RAVENRY_HOME = MC;

const brief = await import('../server/brief.mjs');
const gates = await import('../server/gates.mjs');
const works = await import('../server/works.mjs');
const proofs = await import('../server/proofs.mjs');
const worktrees = await import('../server/worktrees.mjs');

let failed = 0;
let passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (ok) passed++; else failed++; };

const pad = (x) => String(x).padStart(2, '0');
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
// Times today, a little before now, so "Done at" is a time of today whatever the clock.
const at = (minAgo) => new Date(Date.now() - minAgo * 60000);
const T1 = at(40), T2 = at(30);
const day = `${T1.getFullYear()}-${pad(T1.getMonth() + 1)}-${pad(T1.getDate())}`;

const dir = path.join(MC, 'kite');
fs.mkdirSync(dir, { recursive: true });
const bf = path.join(dir, 'BRIEF.md');
const PLAN = [
  '### Wind gusts at the edge',
  `Runs on its own. Started: ${day} ${hm(at(60))}. Not in the plan: stop and ask.`,
  'Goal: "Gusts push players back near the edge"',
  '',
  '- [x] Do: Add the gust zone',
  `  - Proof: committed a41c9e2 (${hm(T1)})`,
  '- [x] Done when: A gust pushes a player back within 2 m of the edge',
  `  - Proof: 40 runs, push back 1.8 to 2.4 m (${hm(T2)})`,
].join('\n');
// A running session given a done-when on the Desk (POST /api/works/make): its checks written as a plan.
const MADE = [
  '### Tidy the settings screen',
  `Runs on its own. Started: ${day} ${hm(at(50))}. Not in the plan: stop and ask.`,
  'Goal: "The settings screen fits on one page"',
  '',
  '- [x] Done when: Every setting shows without a scroll on a 13 inch screen',
  `  - Proof: shots/settings.png looked at, nothing below the fold (${hm(T2)})`,
].join('\n');
// In its own worktree: its Accept merges its branch.
const OWN = [
  '### Feels-like temperature',
  `Runs on its own. Started: ${day} ${hm(at(55))}. Not in the plan: stop and ask.`,
  'Goal: "The widget shows the feels-like temperature"',
  '',
  '- [x] Done when: The widget shows feels-like beside the temperature',
  `  - Proof: shots/feels.png looked at (${hm(T2)})`,
].join('\n');
let EXTRA = '';
let last = [];
const write = (plan = PLAN, made = MADE) => { last = [plan, made]; fs.writeFileSync(bf, `# Kite\n\nGoal: A kite game.\n\n## Plan\n${plan}\n\n${made}\n\n${OWN}${EXTRA ? `\n\n${EXTRA}` : ''}\n\n## Next step\nGo.\n`); };
write();
const plans = () => brief.parseBrief(fs.readFileSync(bf, 'utf8')).plan.filter((o) => o.plan);
const byTitle = (t) => plans().find((o) => o.title === t);

const S = (sf, sid, over = {}) => ({ surfaceId: sf, sessionId: sid, topic: 'Kite', state: 'idle', live: true, handed: false, working: false, startedAt: at(70).toISOString(), ...over });
const sessions = { a: S('ravenry:ka', 'sid-a'), m: S('ravenry:km', 'sid-m'), o: S('ravenry:ko', 'sid-o') };
const project = () => ({ id: 'kite', name: 'kite', folder: dir, primary: null, brief: { file: bf, plan: brief.parseBrief(fs.readFileSync(bf, 'utf8')).plan }, sessions: Object.values(sessions) });

const pA = byTitle('Wind gusts at the edge'), pM = byTitle('Tidy the settings screen'), pO = byTitle('Feels-like temperature');
const idA = works.promote('kite', bf, pA, { how: 'start', surfaceId: 'ravenry:ka', sessionId: 'sid-a' });
const idM = works.promote('kite', bf, pM, { how: 'session', surfaceId: 'ravenry:km', sessionId: 'sid-m' });
const idO = works.promote('kite', bf, pO, { how: 'start', surfaceId: 'ravenry:ko', sessionId: 'sid-o' });
for (const p of [pA, pM, pO]) gates.recordStart(bf, p);
// Feels-like's own worktree, as server/worktrees.mjs records one (the folder need not hold a repository here).
worktrees.record({ surfaceId: 'ravenry:ko', pane: 'ko', machine: null, projectId: 'kite', repo: dir, folder: path.join(MC, 'kite-feels-like'), cwd: path.join(MC, 'kite-feels-like'), branch: 'feels-like', base: 'a'.repeat(40), baseBranch: 'main', name: 'kite-feels-like', created_at: new Date().toISOString(), state: 'open' });
works.setWorktree(idO, 'ravenry:ko');

const fin = (opts = {}) => works.finish(works.build([project()]), [], opts);
const get = (list, id) => list.find((w) => w.id === id);

// ---------------------------------------------------------------- not while working, nor unproven
sessions.a.working = true; sessions.a.state = 'working';
sessions.m.working = true; sessions.m.state = 'working';
let list = fin();
check('not while a session of it works: moving, nothing recorded', get(list, idA).state === 'moving' && !gates.forPlan(bf, pA).accepted && get(list, idM).state === 'moving' && !gates.forPlan(bf, pM).accepted, `${get(list, idA).state} ${get(list, idM).state}`);
sessions.a.working = false; sessions.a.state = 'idle';
sessions.m.working = false; sessions.m.state = 'idle';
// A check ticked with no Proof line: not proven, so not done.
write(PLAN.replace(/\n {2}- Proof: 40 runs[^\n]*/, ''), MADE.replace(/\n {2}- Proof: shots\/settings[^\n]*/, ''));
list = fin();
check('not with a check ticked with no proof', get(list, idA).state === 'moving' && get(list, idM).state === 'moving' && !gates.forPlan(bf, byTitle('Wind gusts at the edge')).accepted, `${get(list, idA).state} ${get(list, idM).state}`);
// Every check proven, a step still open: ready to accept (its plan is not complete), never done by itself.
write(`${PLAN}\n- [ ] Do: Tell the testers`);
list = fin();
check('not with a step of its plan still open: ready to accept, as before', get(list, idA).state === 'ready' && !get(list, idA).autoDone && !gates.forPlan(bf, byTitle('Wind gusts at the edge')).accepted, get(list, idA).state);

// ---------------------------------------------------------------- done by itself
write();
list = fin();
const a = get(list, idA), m = get(list, idM), o = get(list, idO);
check('a plan run in the project folder, finished: done by itself', a.state === 'accepted' && a.autoDone === true && a.accepted.by === 'auto', `${a.state} ${JSON.stringify(a.accepted)}`);
check('at the time it finished (its last proof), its line "Done at hh:mm"', a.accepted.at === new Date(`${day}T${hm(T2)}`).toISOString() && a.line === `Done at ${hm(T2)}` && a.readyAt === a.accepted.at, `${a.accepted.at} ${a.line}`);
check('in the person-only ledger, told apart from an Accept', gates.forPlan(bf, pA).accepted && gates.forPlan(bf, pA).accepted.by === 'auto');
check('its card carried while under Done today: its step rows', Array.isArray(a.steps) && a.steps.length === 1 && a.steps[0].name === 'Add the gust zone', JSON.stringify(a.steps));
check('a session given a done-when, every check proven: done by itself', m.state === 'accepted' && m.autoDone && m.accepted.by === 'auto' && m.line === `Done at ${hm(T2)}`, `${m.state} ${m.line}`);
check('in its own worktree: ready to accept, its Accept still the person\'s (it merges)', o.state === 'ready' && !o.autoDone && !gates.forPlan(bf, pO).accepted && o.worktree && o.worktree.own && o.worktree.branch === 'feels-like', `${o.state} ${JSON.stringify(o.worktree)}`);
check('the Desk: no project says ready for work done by itself', works.deskView([{ ...project(), sessions: [] }], list.filter((w) => w.id !== idO), [], {}).projects[0].ready === false);
check('done twice is never recorded twice: the next tick keeps its time', get(fin(), idA).accepted.at === a.accepted.at);

// ---------------------------------------------------------------- Reopen sticks
works.reopen(bf, byTitle('Wind gusts at the edge'), { id: idA });
list = fin();
check('Reopen: no longer done, kept as reopened', !gates.forPlan(bf, pA).accepted && gates.forPlan(bf, pA).reopened && typeof gates.forPlan(bf, pA).reopened.sig === 'string');
check('Reopen sticks: ready to accept on the next tick, not done by itself again', get(list, idA).state === 'ready' && !get(list, idA).autoDone && get(fin(), idA).state === 'ready', get(list, idA).state);
// The person's Accept, as before: accepted by the board, not by itself.
works.accept(bf, byTitle('Wind gusts at the edge'), { by: 'board' });
const acc = get(fin(), idA);
check('then the person accepts it: accepted, its line "Accepted at"', acc.state === 'accepted' && !acc.autoDone && acc.accepted.by === 'board' && /^Accepted at \d\d:\d\d$/.test(acc.line) && !gates.forPlan(bf, pA).reopened, `${acc.state} ${acc.line}`);
check('an accepted one carries no card', acc.steps === null);

// ---------------------------------------------------------------- reopened, then a new proof
works.reopen(bf, byTitle('Wind gusts at the edge'), { id: idA });
check('reopened again: ready', get(fin(), idA).state === 'ready');
const T3 = at(5);
write(PLAN.replace(/(push back 1\.8 to 2\.4 m \()[^)]*\)/, `$1${hm(T2)})\n  - Proof: 40 more runs after the fix, 1.9 to 2.3 m (${hm(T3)})`));
list = fin();
const a2 = get(list, idA);
check('a new proof after the Reopen: done by itself again, at the new proof\'s time', a2.state === 'accepted' && a2.autoDone && a2.accepted.at === new Date(`${day}T${hm(T3)}`).toISOString() && !gates.forPlan(bf, byTitle('Wind gusts at the edge')).reopened, `${a2.state} ${a2.accepted && a2.accepted.at}`);
// A new step after a Reopen, done: done by itself again too.
works.reopen(bf, byTitle('Tidy the settings screen'), { id: idM });
check('the done-when work reopened: ready', get(fin(), idM).state === 'ready');
write(undefined, `${MADE}\n- [x] Do: Shrink the headings\n  - Proof: committed 77e1f00 (${hm(T3)})`);
check('a new step after the Reopen, done: done by itself again', get(fin(), idM).state === 'accepted' && get(fin(), idM).autoDone);

// ---------------------------------------------------------------- the checker on
// Its own plan, run in place: ready only once its checker's records prove each check; done by itself only then.
const CK = [
  '### Units on the widget',
  `Runs on its own. Started: ${day} ${hm(at(45))}. Not in the plan: stop and ask.`,
  'Goal: "The widget shows the units you picked"',
  '',
  '- [x] Done when: The widget shows the units picked',
  `  - Proof: WORKER-SAYS-IT-LOOKED (${hm(T1)})`,
].join('\n');
EXTRA = CK;
write(...last);
const pC = byTitle('Units on the widget');
const idC = works.promote('kite', bf, pC, { how: 'start', surfaceId: 'ravenry:kc', sessionId: 'sid-c' });
gates.recordStart(bf, pC);
sessions.c = S('ravenry:kc', 'sid-c');
const on = { checker: { on: true, viewOf: () => null } };
const c0 = get(fin(on), idC);
check('checker on, the worker\'s lines alone: not done, not ready', c0.state === 'moving' && !gates.forPlan(bf, pC).accepted, c0.state);
check('with the checker off the same lines would make it ready (the worker\'s word)', get(fin({ autoDone: false }), idC).state === 'ready');
const key = c0.checks[0].key;
proofs.add(idC, { kind: 'picture', verdict: 'fail', reason: 'the units do not change' }, { check: key, by: { pane: 'pc', run: 'cr1' } });
check('checker on, its record failed: not done', get(fin(on), idC).state !== 'accepted' && !gates.forPlan(bf, pC).accepted);
proofs.add(idC, { kind: 'number', verdict: 'pass', reason: '41 s', number: { value: 41, unit: 's' } }, { check: key, by: { pane: 'pc', run: 'cr2' } });
const c2 = get(fin(on), idC);
check('checker on, every check proven by its records: done by itself', c2.state === 'accepted' && c2.autoDone && c2.gatedBy === 'checker' && gates.forPlan(bf, pC).accepted.by === 'auto', `${c2.state} ${c2.line}`);

// ---------------------------------------------------------------- times out of order (2026-12-14)
// A real plan's copy (fixtures/plans/out-of-order-times.md): started 23:54, finished 00:22, a fix logged at 01:15, then
// an answer's "23:56" written under them. Seen at 01:19 the next day, it was done by itself "at 23:56" that evening, 22
// hours ahead ("Done at 23:56"). Its times are local, none read after now: done at 01:15, its last real time.
const OOO = fs.readFileSync(path.join(ROOT, 'tools', 'fixtures', 'plans', 'out-of-order-times.md'), 'utf8').trim();
const rdir = path.join(MC, 'tiny-room');
fs.mkdirSync(rdir, { recursive: true });
const rbf = path.join(rdir, 'BRIEF.md');
fs.writeFileSync(rbf, `# Tiny Room\n\nGoal: A room in miniature.\n\n## Plan\n${OOO}\n\n## Next step\nGo.\n`);
const rplan = () => brief.parseBrief(fs.readFileSync(rbf, 'utf8')).plan.find((o) => o.plan);
const room = () => ({ id: 'tiny-room', name: 'tiny-room', folder: rdir, primary: null, brief: { file: rbf, plan: brief.parseBrief(fs.readFileSync(rbf, 'utf8')).plan }, sessions: [S('ravenry:tr', 'sid-r')] });
const idR = works.promote('tiny-room', rbf, rplan(), { how: 'start', surfaceId: 'ravenry:tr', sessionId: 'sid-r' });
gates.recordStart(rbf, rplan());
const finR = () => works.finish(works.build([room()]), []);
// The hub's clock (planfmt.mjs planNow) held at the moment it saw the plan finished, in local time as the plan's are.
const SEEN = new Date('2026-12-14T01:19:00');
const END = new Date('2026-12-14T01:15').toISOString();
process.env.RAVENRY_NOW = SEEN.toISOString();
const r = get(finR(), idR);
check('times out of order: done by itself at its last real time (01:15), not 22 hours ahead', r && r.state === 'accepted' && r.autoDone && r.accepted.at === END && r.line === 'Done at 01:15' && r.readyAt === END, r && `${r.state} ${r.accepted && r.accepted.at} ${r.line}`);
check('times out of order: no time of its plan after now (its last time 01:15, its answer 23:56 the day before)', r && r.plan.lastAt === END && Date.parse(gates.forPlan(rbf, rplan()).accepted.at) <= SEEN.getTime(), r && r.plan.lastAt);
// A record kept by a hub before this fix (the ledger as the real one had it): healed when the hub reads it.
gates.forgetAccept(rbf, rplan());
process.env.RAVENRY_NOW = new Date('2026-12-14T23:59').toISOString();
gates.recordAccept(rbf, rplan(), { by: 'auto', at: new Date('2026-12-14T23:56').toISOString() });
process.env.RAVENRY_NOW = SEEN.toISOString();
const r2 = get(finR(), idR);
const onDisk = Object.values(JSON.parse(fs.readFileSync(gates.FILE, 'utf8')).plans).find((e) => e.file === fs.realpathSync(rbf));
check('a done time kept after now heals: its real finish, in the ledger too, its line "Done at 01:15"', r2 && r2.accepted.at === END && r2.line === 'Done at 01:15' && r2.accepted.by === 'auto' && onDisk && onDisk.accepted.at === END, r2 && `${r2.accepted.at} ${r2.line} ${onDisk && JSON.stringify(onDisk.accepted)}`);
check('healed once: the next tick keeps it', get(finR(), idR).accepted.at === END);
// A finish time given after the moment it is recorded (a dated time ahead of the clock): recorded at that moment.
gates.forgetAccept(rbf, rplan());
const ahead = gates.recordAccept(rbf, rplan(), { by: 'auto', at: new Date('2026-12-14T03:00').toISOString() });
check('a done time is never after the moment it is recorded', ahead.at === SEEN.toISOString(), ahead.at);
delete process.env.RAVENRY_NOW;

check('no em dash in what the hub says', !list.some((w) => /\u2014/.test(w.line || '')));
fs.rmSync(MC, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
