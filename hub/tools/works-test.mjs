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
check('every frozen check proven, nothing working: ready to accept', w.state === 'ready' && w.line === '2 of 2 proven', `${w.state} ${w.line}`);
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
  check('desk: a session of a piece of work stays inside it, never listed', !by(S2.surfaceId) && !by(S3.surfaceId), dv.sessions.map((x) => x.surfaceId).join(','));
  check('desk: handed-off, ended and program sessions are not listed', !by(LH.surfaceId) && !by(LE.surfaceId) && !by(LP.surfaceId));
  check('desk: every other live session once', dv.sessions.length === 9 && new Set(dv.sessions.map((x) => x.key)).size === 9, dv.sessions.map((x) => `${x.key}:${x.group}`).join(' '));
  const lw = by(LW.surfaceId);
  check('desk: a working session is Moving, its Now line the live headline', lw.group === 'moving' && lw.now === 'Testing the detector on the recorded strums' && lw.nowFrom === 'live' && lw.since === ago(41));
  check('desk: its model, its context against its hand-off line', lw.model.name === 'Opus 5.5' && lw.model.short === 'Opus' && lw.context.pct === 58 && lw.context.threshold === 70);
  check('desk: the hand-off it came from', lw.origin && lw.origin.topic === 'Chord prototype build' && lw.origin.at === ago(2880), JSON.stringify(lw.origin));
  const busyLine = works.deskView([ticked({ id: 'b', name: 'b', sessions: [sess({ surfaceId: 'ravenry:bb', topic: 'Hull', state: 'working', words: { headline: 'Tilting the hull… (1m 42s · esc to interrupt)' } }), sess({ surfaceId: 'ravenry:bc', topic: 'Quiet one', state: 'working', words: { headline: 'Working' } })] })], [], [], { now: NOW });
  check('desk: a terminal\'s busy line without its timer; no words: its topic', busyLine.sessions[0].now === 'Tilting the hull' && busyLine.sessions[1].now === 'Quiet one' && busyLine.sessions[1].nowFrom === 'topic', busyLine.sessions.map((x) => x.now).join(' | '));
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
  check('make: the session moves under it, off the Desk\'s session list', !dv2.sessions.some((x) => x.surfaceId === S0.surfaceId) && dv2.sessions.length === 8);
}

console.log(failed ? `\n${failed} failed, ${passed} passed` : `\nall ${passed} passed`);
process.exit(failed ? 1 : 0);
