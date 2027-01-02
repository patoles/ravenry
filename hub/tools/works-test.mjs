#!/usr/bin/env node
// Pieces of work (server/works.mjs, docs/DIRECTION.md phase 1), on crafted
// briefs under .tmp/ and made-up ticks (projects as buildProject gives them):
// - a running plan becomes a piece of work, a finished one does not;
// - its done-when checks are frozen at the start (gates.mjs), so a check
//   ticked, added or taken out in the file later never changes the contract;
// - the sessions: the primary for the active plan, a plan's own session, the
//   fresh session of a hand-off; two pieces of work in one project, each with
//   its sessions;
// - checkpoints keyed to the piece of work their session belongs to; one
//   from a session of no piece of work stays keyed to none;
// - state: needs you, moving, ready to accept, accepted; Accept refused while
//   unproven or while a session works, then accepted, then reopened.
// No board, no model call, no terminal.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const MC = fs.mkdtempSync(path.join(ROOT, '.tmp', 'works-test-'));
process.env.RAVENRY_HOME = MC;

const fmt = await import('../server/planfmt.mjs');
const brief = await import('../server/brief.mjs');
const gates = await import('../server/gates.mjs');
const works = await import('../server/works.mjs');
const planrun = await import('../server/planrun.mjs');
const { projectState } = await import('../server/state.mjs');
const sidebar = await import('../server/sidebar.mjs');

let failed = 0;
let passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (ok) passed++; else failed++; };

const dir = path.join(MC, 'proj');
fs.mkdirSync(dir, { recursive: true });
const bf = path.join(dir, 'BRIEF.md');
const PLAN_A = [
  '### Wind gusts at the arena edge',
  'Runs on its own. Started: 2026-11-26 13:58. Not in the plan: stop and ask.',
  'Goal: "Players near the edge feel gusts that push them back"',
  'Limits: Leave the centre alone; No new dependency',
  '',
  '- [x] Do: Add the gust zone',
  '  - Proof: committed a41c9e2 (14:05)',
  '- [x] Done when: A gust pushes a player back within 2 m of the edge',
  '  - Proof: 40 runs, push back 1.8 to 2.4 m (14:13)',
  '- [ ] Done when: The centre plays as today',
  '- [ ] Do: Tune the push',
].join('\n');
const PLAN_DONE = [
  '### Spectator camera',
  'Runs on its own. Started: 2026-11-20 09:00. Not in the plan: stop and ask.',
  'Goal: "A camera for spectators"',
  '',
  '- [x] Do: Add the camera',
  '  - Proof: committed 1234567 (09:05)',
].join('\n');
fs.writeFileSync(bf, `# Kite Field\n\nGoal: A kite flying game.\n\n## Plan\n${PLAN_A}\n\n${PLAN_DONE}\n\n## Next step\nGo.\n`);
const plansOf = () => brief.parseBrief(fs.readFileSync(bf, 'utf8')).plan;

// A tick's projects, as buildProject gives them.
const S1 = { surfaceId: 'ravenry:pa', sessionId: 'sid-1', topic: 'Gusts', state: 'idle', live: true, handed: false, working: false, modelName: 'Opus 5.5', modelShort: 'Opus 5.5', modelTitle: 'Claude Opus 5.5', model: 'claude-opus-5-5', ctx: { pct: 31.2, tokens: 312000, window: 1000000 }, startedAt: '2026-11-26T12:58:00Z' };
const S0 = { surfaceId: 'ravenry:pz', sessionId: 'sid-0', topic: 'Something else', state: 'idle', live: true, handed: false, working: false, startedAt: '2026-11-26T10:00:00Z' };
const project = (over = {}) => ({ id: 'sky', name: 'kite-field', primary: S1.surfaceId, brief: { file: bf, plan: plansOf() }, sessions: [S0, S1], ...over });

// ---------------------------------------------------------------- frozen checks
const a0 = plansOf()[0];
check('checksOf: the Done when steps, keyed like the gates', fmt.checksOf(a0).map((c) => c.key).join(' / ') === '0|A gust pushes a player back within 2 m of the edge / 0|The centre plays as today');
gates.recordStart(bf, a0);
check('a start freezes the done-when checks in the ledger', gates.forPlan(bf, a0).checks.length === 2 && gates.forPlan(bf, a0).accepted === null);
check('freezeChecks never freezes again what a start froze', gates.freezeChecks(bf, a0) === false);

// ---------------------------------------------------------------- a tick
let pass = works.build([project()]);
const id = works.idOf(bf, a0);
check('a running plan is a piece of work; a finished one, never started here, is not', pass.length === 1 && pass[0].rec.id === id, pass.map((x) => x.o.title).join(', '));
check('the active plan\'s piece of work takes the project\'s primary session', works.workOf('sky', S1.surfaceId) === id && works.workOf('sky', S0.surfaceId) === null);
let list = works.finish(pass, []);
let w = list[0];
check('its outcome, limits, model and context', w.outcome === 'Players near the edge feel gusts that push them back' && w.limits.join('|') === 'Leave the centre alone|No new dependency' && w.model.short === 'Opus 5.5' && w.context.pct === 31);
check('1 of 2 checks proven, with the proof line', w.proven === 1 && w.total === 2 && w.checks[0].state === 'proven' && /1\.8 to 2\.4 m/.test(w.checks[0].proofs[0].text) && w.checks[1].state === 'open');
check('moving, with a Now line on its step', w.state === 'moving' && /^Idle at step 3 of 4: The centre plays as today$/.test(w.line), w.line);
check('the store keeps it, mode 0600', fs.existsSync(works.FILE) && (fs.statSync(works.FILE).mode & 0o777) === 0o600);

// A checkpoint of its session: keyed to it. One of the other session: to none.
const cps = [
  { id: 'c1', state: 'open', projectId: 'sky', surfaceId: S1.surfaceId, title: 'Which gust look?' },
  { id: 'c2', state: 'open', projectId: 'sky', surfaceId: S0.surfaceId, title: 'Something else?' },
];
pass = works.build([project()]);
list = works.finish(pass, cps);
w = list[0];
check('a call of its session is keyed to it and makes it Needs you', w.state === 'you' && w.calls.join() === 'c1' && w.line === 'Waiting on you: Which gust look?', w.line);
check('a call of a session of no piece of work is keyed to none', works.workOf('sky', S0.surfaceId) === null && !list.some((x) => x.calls.includes('c2')));

// ---------------------------------------------------------------- Accept
check('Accept is refused while a check is not proven', (() => { try { works.accept(bf, plansOf()[0]); return false; } catch (e) { return e.status === 409 && /The centre plays as today/.test(e.message); } })());
// The agent ticks the second check without a proof: still refused.
fs.writeFileSync(bf, fs.readFileSync(bf, 'utf8').replace('- [ ] Done when: The centre plays as today', '- [x] Done when: The centre plays as today'));
check('a check ticked with no Proof line is not proven', (() => { try { works.accept(bf, plansOf()[0]); return false; } catch (e) { return e.status === 409 && /ticked with no proof/.test(e.message); } })());
// The agent adds a check of its own: it never counts.
fs.writeFileSync(bf, fs.readFileSync(bf, 'utf8').replace('- [x] Done when: The centre plays as today', '- [x] Done when: The centre plays as today\n  - Proof: 212 passed before and after (14:20)\n- [x] Done when: Agent says it is fine'));
pass = works.build([project()]);
w = works.finish(pass, [])[0];
check('a check added in the file after the start is listed and never counts', w.total === 2 && w.proven === 2 && w.checks.some((c) => c.state === 'added' && !c.frozen));
check('every frozen check proven, nothing working: ready to accept', w.state === 'ready' && w.allProven, `${w.state} ${w.line}`);
// Its count says what its tiles say: the worker's Proof lines with no record (the checker off) are its word, never
// called proven (docs/CHECKER.md section 3).
check('its line and tally say ticked by the worker, not proven', w.line === '2 of 2 ticked by the worker' && w.tally.proven === 0 && w.tally.ticked === 2, `${w.line} ${JSON.stringify(w.tally)}`);
check('Accept is refused while a session of it works', (() => { try { works.accept(bf, plansOf()[0], { working: true }); return false; } catch (e) { return e.status === 409; } })());
const acc = works.accept(bf, plansOf()[0], { by: 'board' });
check('then the person accepts it: in the person-only ledger', acc && acc.by === 'board' && gates.forPlan(bf, plansOf()[0]).accepted);
pass = works.build([project()]);
w = works.finish(pass, [])[0];
check('accepted', w.state === 'accepted' && /^Accepted at \d\d:\d\d$/.test(w.line) && w.accepted.by === 'board');
check('accepting twice is refused', (() => { try { works.accept(bf, plansOf()[0]); return false; } catch (e) { return e.status === 409; } })());
works.reopen(bf, plansOf()[0]);
pass = works.build([project()]);
check('reopened: ready to accept again', works.finish(pass, [])[0].state === 'ready');

// A check taken out of the file: never proven.
fs.writeFileSync(bf, fs.readFileSync(bf, 'utf8').replace('- [x] Done when: The centre plays as today\n  - Proof: 212 passed before and after (14:20)\n', ''));
pass = works.build([project()]);
w = works.finish(pass, [])[0];
check('a frozen check taken out of the file is not proven, and Accept says so', w.checks.some((c) => c.state === 'removed' && c.text === 'The centre plays as today') && w.state === 'moving'
  && (() => { try { works.accept(bf, plansOf()[0]); return false; } catch (e) { return /taken out of the file, not by you/.test(e.message); } })());

// ---------------------------------------------------------------- two pieces of work, a hand-off
// New work beside it (planrun alongside): a second plan in the same brief, in its own session.
const draft = { mode: 'new', title: 'Bots stay off the rail', goal: 'Bots never cross the rail', steps: [
  { id: 's1', kind: 'do', text: 'Teach the bots the rail', detail: '', arms: [], choices: [] },
  { id: 's2', kind: 'done', text: 'No bot crosses the rail in 40 runs', detail: '', arms: [], choices: [] },
] };
check('a second plan while one runs is refused without alongside', (() => { try { planrun.writeStart(bf, draft); return false; } catch (e) { return e.status === 409; } })());
const ws = planrun.writeStart(bf, draft, { alongside: true });
const b2 = plansOf().find((o) => o.title === ws.title);
const S2 = { surfaceId: 'ravenry:pb', sessionId: 'sid-2', topic: 'Bots', state: 'working', live: true, handed: false, working: true, modelShort: 'Sonnet 5.5', startedAt: '2026-11-26T13:30:00Z' };
const id2 = works.promote('sky', bf, b2, { how: 'start', surfaceId: S2.surfaceId });
check('alongside: the new plan is written and frozen at its start', !!b2 && gates.forPlan(bf, b2).checks.length === 1);
pass = works.build([project({ sessions: [S0, S1, S2], primary: S2.surfaceId })]);
list = works.finish(pass, []);
const wa = list.find((x) => x.id === id), wb = list.find((x) => x.id === id2);
check('two pieces of work in one project, each with its own session', wa && wb && works.workOf('sky', S1.surfaceId) === id && works.workOf('sky', S2.surfaceId) === id2);
check('the newer plan does not take the other\'s session, nor the other its own', wb.sessions.length === 1 && wa.sessions.every((s) => s.surfaceId !== S2.surfaceId));
check('the moving one: its model and its working Now line', wb.state === 'moving' && wb.working && wb.model.short === 'Sonnet 5.5' && wb.line === 'Step 1 of 2: Teach the bots the rail', wb.line);
check('liveSession: where each piece of work\'s words go', works.liveSession(id) === S1.surfaceId && works.liveSession(id2) === S2.surfaceId);
check('byPlan finds a piece of work by its plan\'s title', works.byPlan('sky', ws.title) === id2);
// A hand-off: S1 handed, its fresh session S3.
const S1h = { ...S1, handed: true, state: 'handed', freshSurface: 'ravenry:pc', freshSession: 'sid-3' };
const S3 = { surfaceId: 'ravenry:pc', sessionId: 'sid-3', topic: 'Gusts (2)', state: 'working', live: true, handed: false, working: true, modelShort: 'Opus 5.5', startedAt: '2026-11-26T14:05:00Z' };
pass = works.build([project({ sessions: [S0, S1h, S2, S3], primary: S2.surfaceId })]);
list = works.finish(pass, []);
const wa2 = list.find((x) => x.id === id);
check('a hand-off\'s fresh session joins its piece of work, in the Trace list', wa2.sessions.map((s) => `${s.surfaceId}:${s.how}`).join(',') === 'ravenry:pa:primary,ravenry:pc:handoff' && works.workOf('sky', S3.surfaceId) === id && works.liveSession(id) === S3.surfaceId);
check('a call of the fresh session is keyed to the same piece of work', works.finish(pass, [{ id: 'c3', state: 'open', projectId: 'sky', surfaceId: S3.surfaceId, title: 'Approve the build?' }]).find((x) => x.id === id).calls.join() === 'c3');

// ---------------------------------------------------------------- waits on, the store again
fs.writeFileSync(bf, fs.readFileSync(bf, 'utf8').replace('Goal: "Bots never cross the rail"', 'Goal: "Bots never cross the rail"\nWaits on: Wind gusts at the arena edge'));
pass = works.build([project({ sessions: [S0, S1h, S2, S3], primary: S2.surfaceId })]);
const wb2 = works.finish(pass, []).find((x) => x.title === ws.title);
check('a "Waits on:" line names the piece of work it waits on', wb2 && wb2.waitsOn && wb2.waitsOn.id === id && wb2.waitsOn.title === 'Wind gusts at the arena edge');
works._reset();
check('the store survives a restart (sessions kept)', works.get(id) && works.get(id).sessions.length === 2);
// A project with no brief, a loose one: nothing.
check('a project without a brief has no piece of work', works.build([{ id: 'x', name: 'x', sessions: [S0], brief: null }]).length === 0);

const lb_ok = (x) => !!x && x.options.length === 0 && x.draft === null && x.waitsWith === null;

// ---------------------------------------------------------------- the Desk's live sessions
// The person's ordinary sessions beside the pieces of work (deskView): every
// live session of no piece of work once, where the board's sidebar puts it;
// each project's status the sidebar's. Each project as buildProject gives
// it: its state and primary from its sessions (server/state.mjs projectState).
{
  const ticked = (p) => {
    const ps = projectState((p.sessions || []).map((s) => ({ s, st: { state: s.state, since: s.since } })), p.waitingOn || null);
    return { ...p, state: ps.state, primary: p.primary || (ps.primary ? ps.primary.s.surfaceId : null) };
  };
  const NOW = Date.parse('2026-11-26T21:00:00Z');
  const ago = (m) => new Date(NOW - m * 60000).toISOString();
  const sess = (o) => ({ live: true, handed: false, working: o.state === 'working', words: {}, ...o });
  const LW = sess({ surfaceId: 'ravenry:cw', sessionId: 'f-2', topic: 'Chord detection', state: 'working', since: ago(41), modelName: 'Opus 5.5', modelShort: 'Opus', ctx: { pct: 58.4 }, handoff: { state: 'none', threshold: 70 }, words: { headline: 'Testing the detector on the recorded strums' } });
  const LH = sess({ surfaceId: 'ravenry:ch', sessionId: 'f-1', topic: 'Chord prototype build', state: 'handed', handed: true, since: ago(3000), freshSurface: 'ravenry:cw', handoff: { state: 'resumed', resumedAt: ago(2880) } });
  const LQ = sess({ surfaceId: 'ravenry:mq', topic: 'Jump feel', state: 'asked', since: ago(22), words: { headline: 'Coyote time is in.', question: 'Keep coyote time at 120 ms, or try 90 ms?', quick: [{ label: 'Keep coyote time at 120 ms', text: 'Keep coyote time at 120 ms' }, { label: 'Try 90 ms', text: 'Try 90 ms' }] } });
  const LD = sess({ surfaceId: 'ravenry:md', topic: 'Deps', state: 'dialog', since: ago(5), words: { headline: 'Allow npm install?', dialog: ['⏺ The site needs its packages.', '─────', 'Bash command', 'npm install', 'Allow npm install?', '❯ 1. Yes', '2. Yes, and don\'t ask again', '3. No', 'Esc to cancel'], quick: [{ label: 'Yes', choice: 1 }, { label: 'Yes, and don\'t ask again', choice: 2 }, { label: 'No', choice: 3 }] } });
  // The person's own reply half typed in its prompt, two days after its turn ended: the agent's recap is its headline.
  const LR = sess({ surfaceId: 'ravenry:mr', topic: 'Level two', state: 'draft', since: ago(60 * 48), words: { headline: 'You are trying the new level; next, playtest it.', draft: 'make the gap one tile  wider' } });
  const LB = sess({ surfaceId: 'ravenry:ob', topic: 'Demo reel', state: 'handback', since: ago(180), words: { headline: 'Last: Finished: the reel is in docs/reel, music to pick' } });
  const LS = sess({ surfaceId: 'ravenry:os', topic: 'Old idea', state: 'stale', since: ago(60 * 24 * 4), words: { headline: '' } });
  const LC = sess({ surfaceId: 'ravenry:hc', topic: 'Hand menu', state: 'handback', since: ago(8) });
  const LP = sess({ surfaceId: 'ravenry:hp', topic: 'npm run dev', state: 'working', program: { state: 'running' } });
  const LE = sess({ surfaceId: 'ravenry:he', topic: 'Ended', state: 'none' });
  const LX = sess({ surfaceId: 'ravenry:xs', topic: 'Older still', state: 'stale', since: ago(60 * 24 * 8) });
  const projects2 = [
    project({ sessions: [S0, S1h, S2, S3], primary: S2.surfaceId, state: 'work' }),
    { id: 'chords', name: 'chord-lab', sessions: [LH, LW], brief: null },
    { id: 'jump', name: 'jump-game', sessions: [LQ, LD, LR], brief: null },
    { id: 'reel', name: 'reel-maker', sessions: [LB, LS], brief: null },
    { id: 'headset', name: 'headset-app', sessions: [LC, LP, LE], brief: null },
    { id: 'letters', name: 'letters', sessions: [LX], brief: null },
    { id: 'tide', name: 'tide-tables', sessions: [], brief: null },
  ].map(ticked);
  pass = works.build(projects2);
  const wl = works.finish(pass, []);
  const cps2 = [{ id: 'cH', state: 'open', projectId: 'headset', surfaceId: LC.surfaceId, title: 'Install the 0.4.2 build?' }, { id: 'cOld', state: 'answered', projectId: 'reel', surfaceId: LB.surfaceId }];
  const dv = works.deskView(projects2, wl, cps2, { now: NOW, settings: { handbackHours: 36, handoffThreshold: 50 } });
  const by = (sf) => dv.sessions.find((x) => x.surfaceId === sf);
  // Listed inside its piece of work (`inWork`, 2026-12-09): never a row of its own, its chat opening from the work's row.
  check('desk: a session of a piece of work stays inside it, never a row of its own', [S2, S3].every((s) => by(s.surfaceId) && by(s.surfaceId).inWork === true && by(s.surfaceId).work === works.workOf('sky', s.surfaceId)), dv.sessions.map((x) => `${x.surfaceId}${x.inWork ? ':inWork' : ''}`).join(','));
  check('desk: handed-off, ended and program sessions are not listed', !by(LH.surfaceId) && !by(LE.surfaceId) && !by(LP.surfaceId));
  const own = dv.sessions.filter((x) => !x.inWork);
  check('desk: every other live session once', own.length === 9 && new Set(dv.sessions.map((x) => x.key)).size === dv.sessions.length, dv.sessions.map((x) => `${x.key}:${x.group}`).join(' '));
  const lw = by(LW.surfaceId);
  check('desk: a working session is Moving, its Now line the live headline', lw.group === 'moving' && lw.now === 'Testing the detector on the recorded strums' && lw.nowFrom === 'live' && lw.since === ago(41));
  check('desk: its model, its context against its hand-off line', lw.model.name === 'Opus 5.5' && lw.model.short === 'Opus' && lw.context.pct === 58 && lw.context.threshold === 70);
  check('desk: the hand-off it came from', lw.origin && lw.origin.topic === 'Chord prototype build' && lw.origin.at === ago(2880), JSON.stringify(lw.origin));
  const busyLine = works.deskView([ticked({ id: 'b', name: 'b', sessions: [sess({ surfaceId: 'ravenry:bb', topic: 'Hull', state: 'working', words: { headline: 'Tilting the hull… (1m 42s · esc to interrupt)' } }), sess({ surfaceId: 'ravenry:bc', topic: 'Quiet one', state: 'working', words: { headline: 'Working' } })] })], [], [], { now: NOW });
  check('desk: a terminal\'s busy line without its timer; no words: no line, never its title', busyLine.sessions[0].now === 'Tilting the hull' && busyLine.sessions[1].now === '' && busyLine.sessions[1].nowFrom === '', busyLine.sessions.map((x) => x.now).join(' | '));
  const wordless = works.deskView([ticked({ id: 'b', name: 'Bay model', sessions: [sess({ surfaceId: 'ravenry:bb', topic: '9:41: http', state: 'working', words: {} })] })], [], [], { now: NOW, settings: {} });
  check('desk: a name with no word in it gives way to its project\'s', wordless.sessions[0].title === 'Bay model', wordless.sessions[0].title);
  check('desk: no done-when to start from (the hub holds none for a session)', Array.isArray(lw.checks) && lw.checks.length === 0);
  const lq = by(LQ.surfaceId), ld = by(LD.surfaceId);
  check('desk: a question asked in its chat is a call, with words.question', lq.group === 'calls' && lq.ask === 'question' && lq.question === 'Keep coyote time at 120 ms, or try 90 ms?' && lq.waitsWith === lq.question);
  check('desk: a dialog open in its tab is a call, in its own words, no question made up', ld.group === 'calls' && ld.ask === 'dialog' && ld.question === null && ld.waitsWith === 'Allow npm install?');
  check('desk: a question carries its suggested answers, as words to type', JSON.stringify(lq.options) === JSON.stringify([{ label: 'Keep coyote time at 120 ms', text: 'Keep coyote time at 120 ms' }, { label: 'Try 90 ms', text: 'Try 90 ms' }]), JSON.stringify(lq.options));
  check('desk: a dialog carries its options, as numbers to pick', JSON.stringify(ld.options.map((o) => o.choice)) === '[1,2,3]' && ld.options[2].label === 'No' && ld.options.every((o) => !('text' in o)), JSON.stringify(ld.options));
  check('desk: a dialog carries its own lines, not its options, keys, question or the session\'s lines', JSON.stringify(ld.dialog) === JSON.stringify(['Bash command', 'npm install']) && lq.dialog === null, JSON.stringify(ld.dialog));
  const lr = by(LR.surfaceId);
  check('desk: a half-typed draft needs you, as the board says, and is no question: its draft on its card, whatever its age', lr.board === 'you' && lr.group === 'draft' && lr.ask === null && lr.question === null && lr.waitsWith === null && lr.recap === null && lr.draft === 'make the gap one tile  wider' && lr.options.length === 0, JSON.stringify(lr));
  check('desk: no recap is ever a call\'s words', dv.sessions.filter((x) => x.group === 'calls').every((x) => x.waitsWith === x.question || (x.ask === 'dialog' && x.waitsWith === 'Allow npm install?')) && !dv.sessions.some((x) => x.waitsWith && /trying the new level/.test(x.waitsWith)));
  check('desk: a handed-back session has no options and no draft', lb_ok(by(LB.surfaceId)));
  check('desk: a session with an open card is the card, once', by(LC.surfaceId).group === 'card' && by(LC.surfaceId).cards.join() === 'cH');
  const lb = by(LB.surfaceId), ls = by(LS.surfaceId);
  check('desk: a turn finished 3 h ago handed back: Needs you, as the board says, its recap its last words without "Last:"', lb.board === 'you' && lb.group === 'back' && lb.recap === 'Finished: the reel is in docs/reel, music to pick' && lb.ask === null && lb.now === lb.recap && lb.nowFrom === 'headline', JSON.stringify(lb));
  check('desk: idle for days is stale, its topic when it has no words', ls.board === 'idle' && ls.group === 'stale' && ls.now === 'Old idea' && ls.nowFrom === 'topic' && by(S0.surfaceId).group === 'stale');
  const stOf = (id) => dv.projects.find((x) => x.id === id);
  check('desk: a project with an open card: Needs you', stOf('headset').kind === 'you' && stOf('headset').n === 1);
  check('desk: a project whose sessions ask, or hold your draft: Needs you, each a row', stOf('jump').kind === 'you' && stOf('jump').n === 3);
  check('desk: sessions at work: Working, N rows (a piece of work\'s too)', stOf('chords').kind === 'work' && stOf('chords').n === 1 && stOf('sky').kind === 'work' && stOf('sky').n === 2, JSON.stringify(stOf('sky')));
  check('desk: a session that handed back: its project needs you', stOf('reel').kind === 'you' && stOf('reel').n === 1 && stOf('reel').counts.idle === 1, JSON.stringify(stOf('reel')));
  check('desk: live sessions at rest for days: idle', stOf('letters').kind === 'idle' && stOf('letters').group === 'idle' && stOf('letters').days);
  check('desk: nothing runs at all: quiet, in the board\'s Idle', stOf('tide').kind === 'quiet' && stOf('tide').group === 'idle' && stOf('tide').rank > stOf('letters').rank && stOf('headset').rank < stOf('chords').rank);
  check('make: the line a session is told says where its checks are, and to prove each there', works.makeLine('Chord detection', 'BRIEF.md') === 'Your done-when checks are now in the plan "Chord detection" in BRIEF.md. Prove each one there, with a Proof line under it.');
  const sb2 = sidebar.build(projects2, { marks: sidebar.marksOf(projects2, cps2, { now: NOW }), now: NOW });
  check('desk: counts: the sidebar\'s own', JSON.stringify(dv.counts) === JSON.stringify(sb2.counts) && dv.counts.you === 5, JSON.stringify(dv.counts) + ' ' + JSON.stringify(sb2.counts));
  // Back to you carries the session's whole last reply, from its transcript (replyOf), capped; other rows none.
  const REPLY = '**Done.** The reel is in docs/reel.\n\n1. Pick the music\n2. Say the length';
  const asked = [];
  const dvr = works.deskView(projects2, wl, cps2, { now: NOW, settings: { handbackHours: 36 }, replyOf: (pid, sf) => { asked.push(`${pid}/${sf}`); return pid === 'reel' ? REPLY : 'not a reply'; } });
  const lbr = dvr.sessions.find((x) => x.surfaceId === LB.surfaceId);
  check('desk: Back to you carries the whole last reply, its recap beside it', lbr.reply === REPLY && lbr.replyCut === false && lbr.recap === 'Finished: the reel is in docs/reel, music to pick', JSON.stringify(lbr));
  check('desk: only a Back to you row asks for a reply, and carries one', dvr.sessions.filter((x) => x.reply).every((x) => x.group === 'back') && asked.every((k) => dvr.sessions.find((x) => `${x.project}/${x.surfaceId}` === k)?.group === 'back') && dvr.sessions.filter((x) => x.group !== 'back').every((x) => x.reply === null && x.replyCut === false), asked.join(' '));
  check('desk: no reply read: none, the recap stands', by(LB.surfaceId).reply === null && by(LB.surfaceId).recap === lbr.recap);
  const big = Array.from({ length: 900 }, (_, i) => `- line ${i} of a long reply, **bold** é`).join('\n');
  const cr = works.capReply(big);
  check('desk: a reply over 16 KB is cut at a line break, said cut', Buffer.byteLength(cr.text) <= works.REPLY_MAX && cr.cut === true && big.startsWith(cr.text) && /\*\*bold\*\* é$/.test(cr.text), `${Buffer.byteLength(cr.text)} bytes, ends ${JSON.stringify(cr.text.slice(-20))}`);
  check('desk: an empty reply is none', works.capReply('  \n ') === null && works.capReply(null) === null && works.capReply('ok').text === 'ok');

  // A project ready to accept, nothing running: the board's Idle, ready said on it.
  const rdy = works.deskView([ticked({ id: 'booth', name: 'booth-pages', sessions: [], brief: null })], [{ id: 'wr', project: 'booth', state: 'ready', gate: null }], [], { now: NOW });
  check('desk: a piece of work ready to accept, nothing running: quiet, ready', rdy.projects[0].kind === 'quiet' && rdy.projects[0].ready === true);

  // Make it a piece of work: the person's checks written as a plan, frozen now, the session attached as it is.
  const mk = planrun.writeStart(bf, { mode: 'session', title: S0.topic, goal: S0.topic, refs: [], steps: [{ kind: 'done', text: 'The detector names the 12 test chords right' }, { kind: 'done', text: 'Under 10 ms a strum on the Mac' }] }, { alongside: true });
  const mo = plansOf().find((o) => o.title === mk.title);
  const mid = works.promote('sky', bf, mo, { how: 'session', surfaceId: S0.surfaceId, sessionId: S0.sessionId });
  projects2[0] = project({ sessions: [S0, S1h, S2, S3], primary: S2.surfaceId, state: 'work' }); // the next tick reads the brief again
  pass = works.build(projects2);
  const ml = works.finish(pass, []);
  const mw = ml.find((x) => x.id === mid);
  check('make: its checks frozen at that moment, in the ledger', gates.forPlan(bf, mo).checks.length === 2 && mw.total === 2 && mw.proven === 0);
  check('make: the session belongs to it now, how session', works.workOf('sky', S0.surfaceId) === mid && mw.sessions.length === 1 && mw.sessions[0].how === 'session', JSON.stringify({ of: works.workOf('sky', S0.surfaceId), mid, s: mw.sessions }));
  check('make: its plan says where it came from', mo.log.some((l) => /from a running session/.test(l.text)) && mo.steps.every((x) => x.kind === 'done'));
  const dv2 = works.deskView(projects2, ml, [], { now: NOW, settings: { handbackHours: 36 } });
  check('make: the session moves under it, off the Desk\'s session list', dv2.sessions.some((x) => x.surfaceId === S0.surfaceId && x.inWork && x.work === mid) && dv2.sessions.filter((x) => !x.inWork).length === 8);
}

// ---------------------------------------------------------------- a done piece of work lets its session go (2026-12-15)
// A project working, missing from the Desk: its session, at work on a new request, was still held inside its piece of
// work, done by itself an hour before (now a line under Done today). A session is inside its piece of work only while
// that work is not done (accepted, or done by itself); after, it is a row of its own, Working while it works. Reopened,
// the work is not done again, and its session goes back inside it.
{
  const projectpage = await import('../server/projectpage.mjs');
  const NOW = Date.parse('2026-11-26T21:00:00Z');
  const ago = (m) => new Date(NOW - m * 60000).toISOString();
  const rdir = path.join(MC, 'beach');
  fs.mkdirSync(rdir, { recursive: true });
  const rbf = path.join(rdir, 'BRIEF.md');
  fs.writeFileSync(rbf, ['# Beach Game', '', 'Goal: A beach game.', '', '## Plan', '### Pictures of the rethink', 'Runs on its own. Started: 2026-11-26 18:00. Not in the plan: stop and ask.', 'Goal: "Three pictures to pick from"', '',
    '- [x] Do: Draw the three pictures', '  - Proof: shots/a.png, b.png and c.png looked at (18:40)', '- [x] Done when: Three pictures are on the board', '  - Proof: the pick card is on the board (18:45)', '', '## Next step', 'Go.', ''].join('\n'));
  const rplan = () => brief.parseBrief(fs.readFileSync(rbf, 'utf8')).plan.find((o) => o.plan);
  const RS = { surfaceId: 'ravenry:rw', sessionId: 'sid-rw', topic: 'Rethink pictures', state: 'idle', live: true, handed: false, working: false, since: ago(30), startedAt: ago(200), words: { headline: 'The three pictures are on the board.' } };
  const RW = { ...RS, state: 'working', working: true, since: ago(2), words: { headline: 'Making the fish and the banana peel look less cheap' } };
  const rproj = (s) => {
    const p = { id: 'beach', name: 'beach-game', primary: RS.surfaceId, brief: { file: rbf, plan: brief.parseBrief(fs.readFileSync(rbf, 'utf8')).plan }, sessions: [s] };
    const ps = projectState([{ s, st: { state: s.state, since: s.since } }], null);
    return { ...p, state: ps.state };
  };
  const rid = works.promote('beach', rbf, rplan(), { how: 'start', surfaceId: RS.surfaceId, sessionId: RS.sessionId });
  gates.recordStart(rbf, rplan());
  const tick = (s, cps = []) => { const ps = [rproj(s)]; const l = works.finish(works.build(ps), cps); return { l, w: l.find((x) => x.id === rid), dv: works.deskView(ps, l, cps, { now: NOW, settings: { handbackHours: 36 } }), ps }; };
  const rowOf = (dv) => dv.sessions.find((x) => x.surfaceId === RS.surfaceId);
  // The tick it is done by itself, its session at rest: out of the work at once, never one more tick inside it.
  let t = tick(RS);
  check('done-work: done by itself, its session at rest is a row of its own at once', t.w.state === 'accepted' && t.w.autoDone && !!rowOf(t.dv) && !rowOf(t.dv).inWork && rowOf(t.dv).work === null && works.workOf('beach', RS.surfaceId) === null, JSON.stringify({ state: t.w.state, row: rowOf(t.dv) && { group: rowOf(t.dv).group, inWork: rowOf(t.dv).inWork, work: rowOf(t.dv).work } }));
  // Its session at work again, on a new request.
  t = tick(RW);
  const r = rowOf(t.dv);
  check('done-work: its session working again is a Working row of its own, no inWork, no work', !!r && r.group === 'moving' && r.board === 'work' && !r.inWork && r.work === null && r.now === 'Making the fish and the banana peel look less cheap', JSON.stringify(r && { group: r.group, inWork: r.inWork, work: r.work, now: r.now }));
  check('done-work: the work stays done, not working, its session still listed as its worker (its chat on its card)', t.w.state === 'accepted' && t.w.autoDone && t.w.working === false && t.w.sessions.some((x) => x.surfaceId === RS.surfaceId && x.mine && x.live), JSON.stringify({ state: t.w.state, working: t.w.working, sessions: t.w.sessions }));
  check('done-work: its project is Working, counted once', t.dv.projects.find((x) => x.id === 'beach').kind === 'work' && t.dv.counts.work === 1, JSON.stringify(t.dv.counts));
  const t2 = tick(RW, [{ id: 'cR', state: 'open', projectId: 'beach', surfaceId: RS.surfaceId, title: 'Which fish?' }]);
  check('done-work: a card it asks is its own, never the done work\'s', t2.w.calls.length === 0 && t2.w.state === 'accepted', JSON.stringify(t2.w.calls));
  const pg = projectpage.view({ projects: t.ps, works: t.l, desk: t.dv }, 'beach', { now: NOW, read: () => null });
  const pr = pg.sessions.find((x) => x.key === `beach/${RS.surfaceId}`);
  check('done-work: its project\'s page lists it working, of no piece of work, nothing moving', !!pr && pr.state === 'working' && pr.work === null && pr.desk.work === null && pg.moving.length === 0 && pg.done.total === 1, JSON.stringify(pr && { state: pr.state, work: pr.work, moving: pg.moving.length }));
  // Reopen: not done again, so its session goes back inside it (its work moving while it works).
  works.reopen(rbf, rplan(), { id: rid });
  t = tick(RW);
  const r2 = rowOf(t.dv);
  check('done-work: reopened, its session is back inside it', !!r2 && r2.inWork === true && r2.work === rid && works.workOf('beach', RS.surfaceId) === rid && t.w.state === 'moving' && t.w.working === true, JSON.stringify(r2 && { group: r2.group, inWork: r2.inWork, work: r2.work, state: t.w.state }));
}

// ---------------------------------------------------------------- a working session's panel (the desk6 picture A)
// Its Now line is what it does, never its title; You asked is the person's own
// last message, never a line Ravenry typed; Made so far, its commits since that
// message, its picks and its decisions; Needs you next, what it said with
// `ravenry next`, until the person writes to it or its turn ends on a card.
{
  const nl = await import('../server/nowline.mjs');
  const { describe } = await import('../server/state.mjs');
  const { readTranscript } = await import('../server/transcript.mjs');
  const checkdrafts = await import('../server/checkdrafts.mjs');
  const cardanswer = await import('../server/cardanswer.mjs');
  const sofar = await import('../server/sessionsofar.mjs');
  const next = await import('../server/sessionnext.mjs');
  const { execFileSync } = await import('node:child_process');
  const NOW = Date.parse('2026-11-27T20:44:00Z');
  const at = (m) => new Date(NOW - m * 60000).toISOString();

  // nowOf: a spinner word says nothing; what it wrote this turn; the tool it runs, under it.
  const t1 = { title: 'Ravenry brief hand-off', lastPromptAt: at(106), lastText: 'Packaging 0.1.85. Then I tell you to quit and reopen.', lastTextAt: at(6), lastTool: { name: 'Bash', what: 'Bump, package, stage and verify 0.1.85', id: 't1' }, lastToolAt: at(5), lastToolDoneAt: null };
  const n1 = nl.nowOf(t1, 'Pondering… (6m 2s · esc to interrupt)', { now: NOW });
  check('now: a spinner word is no line; its words this turn are, its running tool under them', n1.text === 'Packaging 0.1.85.' && n1.from === 'said' && n1.tool === 'Bump, package, stage and verify 0.1.85' && n1.at === at(6), JSON.stringify(n1));
  const n2 = nl.nowOf({ ...t1, lastTextAt: at(200) }, '', { now: NOW });
  check('now: words from before the last prompt are not what it does now: its tool is', n2.text === 'Bump, package, stage and verify 0.1.85' && n2.from === 'tool' && n2.tool === null, JSON.stringify(n2));
  const n3 = nl.nowOf({ ...t1, lastTextAt: at(200), lastToolDoneAt: at(4) }, 'Working', { now: NOW });
  check('now: a tool that finished is not said as running', n3.tool === null && n3.text === 'Bump, package, stage and verify 0.1.85', JSON.stringify(n3));
  const n4 = nl.nowOf({ title: 'Ravenry brief hand-off', lastPromptAt: at(60) }, 'Working', { now: NOW });
  check('now: nothing known: no line, never the title', n4.text === '' && n4.from === '', JSON.stringify(n4));
  const n5 = nl.nowOf(t1, 'Testing the detector on the strums… (41m 12s · esc to interrupt)', { now: NOW });
  check('now: a busy line that names a step, without its timer, its tool still under it', n5.text === 'Testing the detector on the strums' && n5.from === 'live' && n5.tool === 'Bump, package, stage and verify 0.1.85', JSON.stringify(n5));
  // Its turn ended in the transcript while it still works (waiting for a background agent it started): its busy state
  // began when the turn ended, not at its prompt 41 min before ("working 41 min" under a reply just written).
  const tEnded = { ...t1, lastPromptAt: at(41), lastText: 'An agent is now working on the centring.', lastTextAt: at(2), lastTool: { name: 'Agent', what: 'Centring', id: 'a1' }, lastToolAt: at(2), lastToolDoneAt: at(2), lastTurnEndAt: at(2), lastActivityAt: at(2), inTurn: false };
  const n6 = nl.nowOf(tEnded, 'Waiting for 1 background agent to finish', { now: NOW, since: at(41) });
  // Its agent unknown to the transcript: what it wrote in that turn, never Claude Code's count alone.
  check('now: a turn ended while it still works: since the turn\'s end, not its prompt', n6.since === at(2) && n6.at === at(2) && n6.text === 'An agent is now working on the centring.', JSON.stringify(n6));
  const n7 = nl.nowOf({ ...tEnded, lastQueuedAt: at(1) }, 'Waiting for 1 background agent to finish', { now: NOW, since: at(41) });
  check('now: a message typed after that end: since it', n7.since === at(1), JSON.stringify(n7));
  check('now: a version or a file name does not end its sentence', nl.firstSentence('Bumped to 0.1.85 in app.log and **packaged** it. Next the notes.') === 'Bumped to 0.1.85 in app.log and packaged it.');
  // The board's and the phone's line for a working session: the same, never the title.
  const dw = describe({}, { transcript: t1, screen: { busyLine: 'Working' }, st: { state: 'working', since: at(106) } }, 'work', NOW);
  check('describe: a working session\'s headline is what it does, never its title', dw.headline === 'Packaging 0.1.85.' && dw.now.tool === 'Bump, package, stage and verify 0.1.85', JSON.stringify(dw));
  const dq = describe({}, { transcript: { title: 'Ravenry brief hand-off' }, screen: {}, st: { state: 'working' } }, 'work', NOW);
  check('describe: nothing to say: "Working", not the title', dq.headline === 'Working', dq.headline);
  // The Desk's row: the Now line, when, the tool; the topic never.
  const ws = { live: true, handed: false, working: true, surfaceId: 'ravenry:rv', topic: 'Ravenry brief hand-off', state: 'working', since: at(106), words: { headline: dw.headline, now: dw.now } };
  const wq = { ...ws, surfaceId: 'cmux:q1', words: { headline: 'Working', now: { text: '', from: '', at: at(60), tool: null } } };
  const dvw = works.deskView([{ id: 'rv', name: 'Ravenry', state: 'work', primary: 'ravenry:rv', sessions: [ws, wq], brief: null }], [], [], { now: NOW,
    soFarOf: (pid, sf) => (sf === 'ravenry:rv' ? { asked: { text: 'Better now, what\'s next?', at: at(106), then: null }, made: [{ kind: 'commit', hash: '9ad2647', text: 'Hub: a session drafts its own done-when', at: at(17) }], commits: 1 } : null),
    nextOf: (sf) => (sf === 'ravenry:rv' ? { text: 'Quit Ravenry and reopen it', at: at(30) } : null) });
  const rv = dvw.sessions.find((x) => x.surfaceId === 'ravenry:rv'), q1 = dvw.sessions.find((x) => x.surfaceId === 'cmux:q1');
  check('desk: a working row\'s Now line is what it does, with when and its tool', rv.group === 'moving' && rv.now === 'Packaging 0.1.85.' && rv.nowFrom === 'said' && rv.nowAt === at(6) && rv.nowTool === 'Bump, package, stage and verify 0.1.85', JSON.stringify(rv));
  check('desk: a working row says when its turn began (its prompt, else when it began working), for the chat\'s "working 40 s"', rv.nowSince === at(106) && q1.nowSince === at(106) && n1.since === at(106) && n4.since === at(60), JSON.stringify({ rv: rv.nowSince, q1: q1.nowSince }));
  check('desk: a working row with nothing to say has no line, never its title', q1.now === '' && q1.now !== q1.title && dvw.sessions.every((x) => x.now !== x.title), JSON.stringify(q1));
  check('desk: a working row carries You asked, Made so far and Needs you next', rv.asked.text === 'Better now, what\'s next?' && rv.made.length === 1 && rv.commits === 1 && rv.next.text === 'Quit Ravenry and reopen it' && q1.asked === null && q1.made.length === 0 && q1.next === null);
  check('desk: Stop it now only for a working session in a Ravenry pane', rv.canStop === true && q1.canStop === false);
  const notMoving = works.deskView([{ id: 'rv', name: 'Ravenry', sessions: [{ ...ws, state: 'handback', working: false, since: at(3) }], brief: null }], [], [], { now: NOW, soFarOf: () => { throw new Error('asked for a row at rest'); } });
  check('desk: a session at rest is not asked for any of it, and keeps its look', notMoving.sessions[0].group !== 'moving' && notMoving.sessions[0].asked === null && notMoving.sessions[0].canStop === false && notMoving.sessions[0].nowTool === null && notMoving.sessions[0].nowSince === null);

  // You asked: the person's own last message, from the transcript; never a card's answer, the done-when ask or the make line.
  check('hub lines: the done-when ask, the make line and a card\'s answer are Ravenry\'s, the person\'s words are not', nl.isHubLine(checkdrafts.ASK_LINE) && nl.isHubLine(works.makeLine('Chords', 'BRIEF.md')) && nl.isHubLine(cardanswer.lineFor({ id: 'cabcdefg', kind: 'pick', title: 'Which panel?', state: 'answered', answer: { pick: { label: 'A' } } }))
    && !nl.isHubLine('Better now, what\'s next?') && !nl.isHubLine('Draft a done-when for the docs yourself'));
  const TR = path.join(MC, 'ask.jsonl');
  const rec = (type, m, o = {}) => JSON.stringify({ type, cwd: MC, sessionId: 's', timestamp: at(m), ...o });
  const user = (m, text) => rec('user', m, { message: { role: 'user', content: text } });
  const asst = (m, content) => rec('assistant', m, { message: { model: 'claude-opus-5-5', content, usage: { input_tokens: 1, output_tokens: 1 } } });
  fs.writeFileSync(TR, [user(120, 'Earlier ask'), user(106, 'Better now, what\'s next?'), asst(100, [{ type: 'text', text: 'Sending pictures.' }]),
    user(38, cardanswer.lineFor({ id: 'cabcdefg', kind: 'pick', title: 'Which panel?', state: 'answered', answer: { pick: { label: 'A' } } })),
    user(30, checkdrafts.ASK_LINE), user(20, works.makeLine('Chords', 'BRIEF.md')),
    asst(6, [{ type: 'text', text: 'Packaging 0.1.85.' }, { type: 'tool_use', id: 'tu9', name: 'Bash', input: { command: './package.sh', description: 'Bump, package, stage and verify 0.1.85' } }])].join('\n') + '\n');
  const tr = readTranscript(TR);
  const ask = nl.askOf(tr);
  check('asked: the person\'s own last message, never a line Ravenry typed after it', ask && ask.text === 'Better now, what\'s next?' && ask.at === at(106), JSON.stringify(tr.lastAsk));
  check('transcript: the tool it runs has no result yet', nl.runningTool(tr) === 'Bump, package, stage and verify 0.1.85' && tr.lastToolDoneAt === null);
  fs.appendFileSync(TR, rec('user', 5, { message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu9', content: 'ok' }] } }) + '\n' + JSON.stringify({ type: 'queue-operation', operation: 'enqueue', timestamp: at(4), content: 'Also bump the phone app' }) + '\n');
  const tr2 = readTranscript(TR);
  check('transcript: its result ends it; a message the person queued while it worked is what they asked last', nl.runningTool(tr2) === null && !!tr2.lastToolDoneAt && nl.askOf(tr2).text === 'Also bump the phone app' && nl.askOf(tr2).at === at(4), JSON.stringify(tr2.lastAsk));
  const long = nl.askOf({ lastAsk: { text: 'word '.repeat(80), at: at(1) } });
  check('asked: quoted short', long.text.length <= nl.ASK_MAX && long.text.endsWith('...') && long.cut === true);
  const shot = nl.askOf({ lastAsk: { text: '[Image #7]', at: at(1) } });
  check('asked: a screenshot alone is counted, never quoted as "[Image #7]"', shot && shot.text === '' && shot.pictures === 1, JSON.stringify(shot));
  const shots = nl.askOf({ lastAsk: { text: '[Image #2] [Image #3] how can I work with those info? [Image: source: /x/Shot.png]', at: at(1) } });
  check('asked: words kept, screenshots counted, their marks gone', shots && shots.text === 'how can I work with those info?' && shots.pictures === 2, JSON.stringify(shots));

  // The card answered after it.
  const cards = [
    { id: 'c1', kind: 'pick', state: 'answered', pane: 'p1', created_at: at(70), variants: [1, 2, 3, 4], answer: { at: at(38), pick: { label: 'A', note: 'Agreed. "make it a piece of work" not sure about that formulation though' } } },
    { id: 'c0', kind: 'ask', state: 'answered', pane: 'p1', created_at: at(200), answer: { at: at(150), option: 'Yes' } },
    { id: 'c2', kind: 'secret', state: 'answered', pane: 'p1', created_at: at(10), answer: { at: at(9) } },
    { id: 'c3', kind: 'pick', state: 'open', pane: 'p1', created_at: at(2), variants: [1] },
  ];
  const then = sofar.thenCard(cards, at(106));
  check('asked: then the card answered after it, a pick with its note; a secret never', then && then.kind === 'pick' && then.label === 'A' && then.note.startsWith('Agreed.') && then.at === at(38), JSON.stringify(then));
  check('asked: no card answered after it: none', sofar.thenCard(cards, at(30)) === null && sofar.thenCard([{ ...cards[1] }], at(106)) === null);

  // Made so far: commits since the person's message, in the session's folder (git, in the background).
  const G = path.join(MC, 'repo');
  fs.mkdirSync(G, { recursive: true });
  const git = (args, when) => execFileSync('git', ['-C', G, ...args], { env: { ...process.env, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com', ...(when ? { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } : {}) }, encoding: 'utf8' });
  git(['init', '-q']);
  const iso = (d) => new Date(d).toISOString();
  const T0 = Date.now() - 3 * 3600000;
  for (const [i, msg] of [[0, 'Before you asked'], [1, 'Hub: a session drafts its own done-when'], [2, 'Mac: the panel asks it, Set these checks'], [3, 'Version 0.1.85']]) {
    fs.writeFileSync(path.join(G, `f${i}`), msg);
    git(['add', '.']);
    git(['commit', '-q', '-m', msg], iso(T0 + i * 1800000));
  }
  const askedAt = iso(T0 + 900000);
  const read = await sofar.readCommits(G, askedAt);
  check('made: the commits since the person\'s message, oldest first, with their hash and time', read.map((c) => c.subject).join('|') === 'Hub: a session drafts its own done-when|Mac: the panel asks it, Set these checks|Version 0.1.85' && read.every((c) => /^[0-9a-f]{7,}$/.test(c.hash) && Date.parse(c.at) > Date.parse(askedAt)), JSON.stringify(read));
  check('made: not a repository: none', (await sofar.readCommits(MC + '/nowhere', askedAt)).length === 0);
  sofar._reset();
  let changed = 0;
  const first = sofar.commitsSince(G, askedAt, { onChange: () => changed++ });
  for (let i = 0; i < 50 && changed === 0; i++) await new Promise((r) => setTimeout(r, 50));
  const second = sofar.commitsSince(G, askedAt);
  check('made: read in the background: none at first, the list once git answers, the tick told', first === null && changed === 1 && second && second.length === 3, `${changed} ${JSON.stringify(second)}`);
  const decs = [{ id: 'd1', quote: 'Variant A', at: at(37), by: 'agent', recorded_by: { pane: 'p1' } }, { id: 'd2', quote: 'Not this session', at: at(37), by: 'agent', recorded_by: { pane: 'p9' } }, { id: 'd3', quote: 'Before', at: at(200), by: 'agent', recorded_by: { pane: 'p1' } }, { id: 'd4', quote: 'By the person', at: at(30), by: 'person' }];
  const m = sofar.madeSoFar({ askAt: at(106), commits: [{ hash: 'aaaaaaa', at: at(130), subject: 'old' }, { hash: '9ad2647', at: at(17), subject: 'Hub: a session drafts its own done-when' }], cards, decisions: decs, pane: 'p1' });
  check('made: its commits since, its picks, the decisions it recorded; nothing from before, from another pane or by the person', JSON.stringify(m.items.map((x) => x.kind + ':' + (x.hash || x.n || x.text))) === JSON.stringify(['commit:9ad2647', 'pick:4', 'pick:1', 'decision:Variant A']) && m.commits === 1, JSON.stringify(m.items));
  check('made: nothing since: empty', sofar.madeSoFar({ askAt: at(1), commits: [], cards, decisions: decs, pane: 'p1' }).items.length === 0);

  // Needs you next: kept per session; done with when the person writes after, or a turn that ended after it left a card open.
  next._reset();
  const sAt = at(10);
  next.set('rv', 'ravenry:rv', '  When 0.1.85 is ready,\n quit Ravenry and reopen it  ', sAt);
  check('next: kept on one line, per session', JSON.stringify(next.view('ravenry:rv')) === JSON.stringify({ text: 'When 0.1.85 is ready, quit Ravenry and reopen it', at: sAt }) && next.view('ravenry:other') === null);
  next._reset();
  check('next: survives a restart', next.view('ravenry:rv')?.text === 'When 0.1.85 is ready, quit Ravenry and reopen it' && (fs.statSync(next.FILE).mode & 0o777) === 0o600);
  let threw = null;
  try { next.set('rv', 'ravenry:rv', '   '); } catch (e) { threw = e; }
  let threw2 = null;
  try { next.set('rv', 'ravenry:rv', 'x'.repeat(301)); } catch (e) { threw2 = e; }
  check('next: empty or over 300 bytes refused (400), the old one kept', threw && threw.status === 400 && threw2 && threw2.status === 400 && next.view('ravenry:rv')?.at === sAt);
  check('next: an ask from before it, or a turn that ended with no card open, keeps it', !next.settle('ravenry:rv', { askAt: at(20), turnEndAt: at(5), cardOpen: false }) && !!next.view('ravenry:rv'));
  check('next: a turn ended before it, with a card open, keeps it', !next.settle('ravenry:rv', { askAt: at(20), turnEndAt: at(12), cardOpen: true }) && !!next.view('ravenry:rv'));
  check('next: the turn ended after it on a card: done with', next.settle('ravenry:rv', { askAt: at(20), turnEndAt: at(5), cardOpen: true }) && next.view('ravenry:rv') === null);
  next.set('rv', 'ravenry:rv', 'Try the build', sAt);
  check('next: the person wrote to it after: done with', next.settle('ravenry:rv', { askAt: at(2) }) && next.view('ravenry:rv') === null);
  next.set('rv', 'ravenry:rv', 'Try the build', sAt);
  next.set('ch', 'ravenry:ch', 'Strum the six chords', sAt);
  check('next: forgotten once its session leaves; taken back with drop', next.prune((sf) => sf === 'ravenry:ch') === 1 && next.view('ravenry:rv') === null && next.drop('ravenry:ch') === true && next.drop('ravenry:ch') === false);
}

// ---------------------------------------------------------------- a piece of work in its own worktree
// (docs/CHECKER.md section 7): it never takes the project's session, which runs in the project's folder.
{
  const dir2 = path.join(MC, 'proj-wt');
  fs.mkdirSync(dir2, { recursive: true });
  const bf2 = path.join(dir2, 'BRIEF.md');
  fs.writeFileSync(bf2, `# Pond\n\n## Plan\n${PLAN_A.replace('Wind gusts at the arena edge', 'Ripples')}\n`);
  const o2 = brief.parseBrief(fs.readFileSync(bf2, 'utf8')).plan[0];
  gates.recordStart(bf2, o2);
  const id2 = works.promote('pond', bf2, o2, { how: 'start' });
  works.setWorktree(id2, 'ravenry:pwt');
  const P = { surfaceId: 'ravenry:pmain', sessionId: 'sid-main', topic: 'Main', state: 'idle', live: true, handed: false, working: false, startedAt: '2026-11-26T09:00:00Z' };
  works.build([{ id: 'pond', name: 'pond', primary: P.surfaceId, brief: { file: bf2, plan: brief.parseBrief(fs.readFileSync(bf2, 'utf8')).plan }, sessions: [P] }]);
  check('a piece of work in its own worktree never takes the project\'s session', works.workOf('pond', P.surfaceId) === null && works.get(id2).sessions.length === 0, JSON.stringify(works.get(id2).sessions));
}

// ---------------------------------------------------------------- one session, two plans (2026-12-17)
// A session on its project's first plan wrote a second one into the brief by hand: the hub made it a piece of work
// with no session, and the Desk listed the project twice in Working ("Idle at step 1 of 4"). It is driven by the
// project's live session (drivenBy): the Desk draws it inside that session's row. With no live session, as before.
{
  const dir3 = path.join(MC, 'proj-two');
  fs.mkdirSync(dir3, { recursive: true });
  const bf3 = path.join(dir3, 'BRIEF.md');
  const second = ['### Power-ups', 'Started: 2026-11-26 15:00.', 'Goal: "Power-ups for living players"', '', '- [ ] Do: Item boxes in the sim', '- [ ] Do: Item boxes on screen', '- [?] Gate: The person plays'].join('\n');
  fs.writeFileSync(bf3, `# Side\n\n## Plan\n${PLAN_A.replace('Wind gusts at the arena edge', 'First playable')}\n\n${second}\n`);
  const plans3 = () => brief.parseBrief(fs.readFileSync(bf3, 'utf8')).plan;
  const D = { surfaceId: 'ravenry:pd', sessionId: 'sid-d', topic: 'First playable', state: 'working', live: true, handed: false, working: true, startedAt: '2026-11-26T12:00:00Z' };
  const proj3 = (sessions, over = {}) => ({ id: 'side', name: 'side', primary: D.surfaceId, brief: { file: bf3, plan: plans3() }, sessions, ...over });
  let l3 = works.finish(works.build([proj3([D])]), []);
  const first = l3.find((w) => w.title === 'First playable'), pu = l3.find((w) => w.title === 'Power-ups');
  check('two plans, one session: the first takes the session, the second none', first && pu && first.sessions.length === 1 && pu.sessions.length === 0 && pu.state === 'moving', JSON.stringify(pu && pu.sessions));
  check('the second is driven by that session, inside its piece of work', pu.drivenBy && pu.drivenBy.key === 'side/ravenry:pd' && pu.drivenBy.work === first.id && first.drivenBy === null, JSON.stringify(pu.drivenBy));
  check('its step said as a step, never "Idle at"', pu.drivenBy.line === 'Step 1 of 3: Item boxes in the sim' && pu.line.startsWith('Idle at step 1 of 3'), `${pu.drivenBy.line} | ${pu.line}`);
  // When it last moved orders Working (2026-12-28): its live session's last turn, not its Started line.
  const turned = '2026-11-27T08:00:00Z';
  const lt = works.finish(works.build([proj3([{ ...D, since: turned }])]), []).find((w) => w.id === first.id);
  check('activeAt is its live session\'s last turn', lt.activeAt === turned, String(lt.activeAt));
  // Working shows only what works (2026-12-28): each unfinished plan's place on the Desk, by its session.
  const T0 = Date.parse('2027-01-10T12:00:00Z'), before = (h) => new Date(T0 - h * 3600000).toISOString();
  const placeOf = (over, now = T0) => {
    const one = { ...D, words: {}, working: false, ...over };
    // The project as buildProject gives it: its state from its session's (server/state.mjs projectState).
    const ps = [proj3([one], { state: projectState([{ s: one, st: { state: one.state, since: one.since } }], null).state })];
    const l = works.finish(works.build(ps), []);
    const dv = works.deskView(ps, l, [], { now, settings: { handbackHours: 36 } });
    return [first.id, pu.id].map((i) => dv.plans[i]).join();
  };
  const places = {
    working: placeOf({ state: 'working', working: true, since: before(50) }),
    idle: placeOf({ state: 'stale', since: before(3) }),
    stale: placeOf({ state: 'stale', since: before(72) }),
    back: placeOf({ state: 'handback', since: before(3) }),
    starting: placeOf({ state: 'stale', since: null }, Date.now()),
  };
  check('at work: Working, with the plan its session drives', places.working === 'work,work', places.working);
  check('at rest: Idle, idle for days past the hand-back hours', places.idle === 'idle,idle' && places.stale === 'stale,stale', JSON.stringify(places));
  check('its session back to the person: in Your calls, never under Idle too', places.back === 'you,you', places.back);
  check('a plan just made, its session starting: Working', places.starting === 'work,work', places.starting);
  // Its worker's terminal open and quiet: Back to cards is on its row in Working alone, so the row stays (2027-01-02).
  const streamAt = (stream) => {
    const one = { ...D, words: {}, working: false, state: 'stale', since: before(3) };
    const ps = [proj3([one], { state: 'idle' })], l = works.finish(works.build(ps), []);
    l.find((w) => w.id === first.id).stream = stream;
    return works.deskView(ps, l, [], { now: T0, settings: { handbackHours: 36 } }).plans[first.id];
  };
  check('a worker in its terminal, at rest: Working; on cards or stopped: Idle', streamAt({ drive: 'terminal' }) === 'work' && streamAt({ drive: 'cards' }) === 'idle' && streamAt({ drive: 'terminal', died: true }) === 'idle', `${streamAt({ drive: 'terminal' })} ${streamAt({ drive: 'cards' })}`);
  // No live session in the project: its own row, as before.
  l3 = works.finish(works.build([proj3([{ ...D, live: false, state: 'none', working: false }])]), []);
  const pu3 = l3.find((w) => w.title === 'Power-ups');
  check('no live session in the project: driven by none, its line as before', pu3 && pu3.drivenBy === null && pu3.line.startsWith('Idle at step'), JSON.stringify(pu3 && pu3.drivenBy));
  // A plain program never drives one.
  l3 = works.finish(works.build([proj3([{ ...D, live: false, state: 'none', working: false }, { surfaceId: 'ravenry:pp', state: 'working', live: true, program: { state: 'running' } }])]), []);
  check('a plain program never drives a plan', l3.find((w) => w.title === 'Power-ups').drivenBy === null);
}

console.log(failed ? `\n${failed} failed, ${passed} passed` : `\nall ${passed} passed`);
process.exit(failed ? 1 : 0);
