#!/usr/bin/env node
// The Desk and the board's sidebar never disagree (2026-11-27: the board
// said Needs you 3, Waiting on others 1, and the Desk showed one call and
// the rest idle). The Desk's groups and counts come from the sidebar's own
// classification (server/sidebar.mjs build and marksOf, used by
// server/works.mjs deskView); this test holds them equal:
//
// - crafted projects, one for every session state the sidebar knows (asked,
//   dialog, draft, handback, handed, working, waiting on others, idle,
//   stale, unknown, ended), a session with an open card, a plan gate, a
//   blocked program, a worktree to review, a session of a piece of work
//   that handed back, mixed projects and a quiet one: each project's group
//   on the Desk is the sidebar's, its rows in each section the same, every
//   session listed on the Desk sits in the sidebar's section, every Needs
//   you row has its card on the Desk, and the counts are equal;
// - a copy of a real GET /api/state, anonymized (fixtures/desk-board-state.json:
//   the hub's own sidebar beside the projects it built it from), the same;
// - with --state <file>: any GET /api/state copy, the same.
// Pure functions; no hub, no terminal.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const MC = fs.mkdtempSync(path.join(ROOT, '.tmp', 'desk-board-test-'));
process.env.RAVENRY_HOME = MC;

const works = await import('../server/works.mjs');
const sidebar = await import('../server/sidebar.mjs');
const { projectState } = await import('../server/state.mjs');

let failed = 0;
let passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (ok) passed++; else failed++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The Desk against the sidebar, for one state: every project's group and
 * rows, every listed session's section, Needs you's cards, the waits and
 * the counts. Returns what differs, as lines (empty: they agree).
 */
function compare(label, projects, sb, dv, { list = [], checkpoints = [], marks = new Map() } = {}) {
  const out = [];
  const first = new Map(), rows = new Map(), sec = new Map();
  for (const s of sb.sections) for (const pr of s.projects) {
    if (!first.has(pr.id)) first.set(pr.id, s.group);
    const c = rows.get(pr.id) || { you: 0, work: 0, wait: 0, idle: 0 };
    c[s.group] += Math.max(pr.rows.length, 1);
    rows.set(pr.id, c);
    for (const r of pr.rows) sec.set(r.key, s.group);
  }
  if (!eq(dv.counts, { you: 0, work: 0, wait: 0, idle: 0, ...sb.counts })) out.push(`${label}: counts ${JSON.stringify(dv.counts)} vs the sidebar's ${JSON.stringify(sb.counts)}`);
  for (const p of projects) {
    const st = dv.projects.find((x) => x.id === p.id);
    if (!st) { out.push(`${label}: ${p.id} has no status on the Desk`); continue; }
    const g = first.get(p.id) || 'idle';
    if (st.group !== g) out.push(`${label}: ${p.id} is ${st.group} on the Desk, ${g} on the sidebar`);
    if (!eq(st.counts, rows.get(p.id))) out.push(`${label}: ${p.id} rows ${JSON.stringify(st.counts)} vs ${JSON.stringify(rows.get(p.id))}`);
    if (g === 'idle' ? !['idle', 'quiet'].includes(st.kind) : st.kind !== g) out.push(`${label}: ${p.id} drawn as ${st.kind}, the sidebar's ${g}`);
  }
  const DRAWN = { you: ['card', 'gate', 'calls', 'draft', 'back'], work: ['moving'], wait: ['wait'], idle: ['idle', 'stale'] };
  for (const r of dv.sessions) {
    const g = sec.get(r.key) || 'idle';
    if (r.board !== g) out.push(`${label}: ${r.key} sits in ${r.board} on the Desk, ${g} on the sidebar`);
    if (!DRAWN[g].includes(r.group)) out.push(`${label}: ${r.key} drawn as ${r.group} in ${g}`);
  }
  // Needs you: each of the sidebar's rows has its card on the Desk.
  const open = checkpoints.filter((c) => c && c.state === 'open');
  for (const s of sb.sections.filter((x) => x.group === 'you')) for (const pr of s.projects) {
    const keys = pr.rows.length ? pr.rows.map((r) => r.key) : [null];
    for (const k of keys) {
      const d = k && dv.sessions.find((x) => x.key === k);
      const m = k && marks.get(k);
      const shown = d ? (['calls', 'draft', 'back'].includes(d.group)
        || (d.group === 'card' && (d.cards.length || (m && m.kind !== 'review')))
        || (d.group === 'gate' && list.some((w) => w.project === pr.id && w.gate)))
        : (m && m.kind !== 'review' && open.length) || list.some((w) => w.project === pr.id && w.gate);
      if (!shown) out.push(`${label}: ${k || pr.id} needs you on the sidebar, no card on the Desk`);
    }
  }
  const wsec = sb.sections.find((x) => x.group === 'wait');
  const wkeys = wsec ? wsec.projects.flatMap((pr) => (pr.rows.length ? pr.rows.map((r) => r.key) : [null])) : [];
  if (!eq(dv.waits.map((x) => x.key), wkeys)) out.push(`${label}: waits ${JSON.stringify(dv.waits.map((x) => x.key))} vs the sidebar's ${JSON.stringify(wkeys)}`);
  return out;
}

// ---------------------------------------------------------------- crafted: every state
const NOW = Date.parse('2026-11-27T01:50:00Z');
const ago = (m) => new Date(NOW - m * 60000).toISOString();
const sess = (surfaceId, state, o = {}) => ({ surfaceId, sessionId: surfaceId + '-id', topic: surfaceId, state, live: state !== 'none', handed: state === 'handed', working: state === 'working', words: {}, ...o });
// As buildProject gives a project: its state and primary from its sessions (server/state.mjs), a gate on top.
const proj = (id, sessions, o = {}) => {
  const ps = projectState(sessions.map((s) => ({ s, st: { state: s.state, since: s.since } })), o.waitingOn || null);
  return { id, name: id, sessions, brief: null, since: ps.primary ? ps.primary.s.since || null : null, primary: ps.primary ? ps.primary.s.surfaceId : null, ...o, state: o.gate ? 'you' : ps.state };
};

// A running plan in one brief: its project's primary session (handed back) belongs to that piece of work.
const bdir = path.join(MC, 'plan-proj');
fs.mkdirSync(bdir, { recursive: true });
const bf = path.join(bdir, 'BRIEF.md');
fs.writeFileSync(bf, ['# Plan project', '', 'Goal: A plan.', '', '## Plan', '### Tune the jump', 'Runs on its own. Started: 2026-11-26 13:58. Not in the plan: stop and ask.', 'Goal: "The jump feels fair"', '',
  '- [x] Do: Add coyote time', '  - Proof: committed a41c9e2 (14:05)', '- [ ] Done when: Ten players say it feels fair', ''].join('\n'));
const brief = await import('../server/brief.mjs');

const PROJECTS = [
  proj('asked', [sess('ravenry:paskd01', 'asked', { since: ago(22), words: { question: 'Keep 120 ms or try 90 ms?', headline: 'Coyote time is in.', quick: [{ label: 'Keep 120 ms', text: 'Keep 120 ms' }] } })]),
  proj('dialog', [sess('ravenry:pdial01', 'dialog', { since: ago(4), words: { headline: 'Do you want to proceed?', quick: [{ label: 'Yes', choice: 1 }] } })]),
  proj('draft', [sess('ravenry:pdraf01', 'draft', { since: ago(50), words: { headline: 'The footer is on page one.', draft: 'every page please' } })]),
  // The screenshot's firefret: its turn finished minutes ago, handed back.
  proj('handback', [sess('ravenry:phand01', 'handback', { since: ago(5), words: { headline: 'The full report is in research/REPORT.md.' } })]),
  proj('handed', [sess('ravenry:phdd001', 'handed', { since: ago(300), freshSurface: 'ravenry:phdd002' }), sess('ravenry:phdd002', 'working', { since: ago(40) })]),
  proj('working', [sess('ravenry:pwork01', 'working', { since: ago(41), words: { headline: 'Testing the detector' } })]),
  // The screenshot's Agent-flow review: waiting on someone, its session idle for days.
  proj('waits', [sess('ravenry:pwait01', 'stale', { since: ago(60 * 24 * 6) })], { waitingOn: 'the contributor\'s PR' }),
  // Waiting on others with a session that handed back: the board shows it under Waiting on others.
  proj('waits-back', [sess('ravenry:pwtb001', 'handback', { since: ago(90) })], { waitingOn: 'the printer\'s proofs' }),
  proj('idle', [sess('ravenry:pidle01', 'stale', { since: ago(60 * 40) })]),
  proj('stale', [sess('ravenry:pstal01', 'stale', { since: ago(60 * 24 * 9) })]),
  proj('unknown', [sess('ravenry:punkn01', 'unknown'), sess('ravenry:pnone01', 'none')]),
  // An open card on a working session, and one on a session that handed back (the screenshot's momentum-platformer).
  proj('card', [sess('ravenry:pcard01', 'working', { since: ago(10) })]),
  proj('card-back', [sess('ravenry:pcdb001', 'handback', { since: ago(60 * 26) })]),
  proj('gate', [sess('ravenry:pgate01', 'stale', { since: ago(60 * 3) })], { gate: true }),
  proj('mixed', [sess('ravenry:pmix001', 'working', { since: ago(12) }), sess('ravenry:pmix002', 'handback', { since: ago(30), words: { headline: 'Last: It\'s committed on this Mac only.' } }), sess('ravenry:pmix003', 'stale', { since: ago(60 * 50) })]),
  proj('program', [sess('ravenry:pprg001', 'blocked', { since: ago(3), program: { state: 'blocked', progress: 40, message: 'Press y to go on' }, words: { line: 'Press y to go on' } }), sess('ravenry:pprg002', 'working', { program: { state: 'working', progress: null } }), sess('ravenry:pprg003', 'stale', { since: ago(60 * 30) })]),
  proj('review', [sess('ravenry:prev001', 'handback', { since: ago(20), worktree: { state: 'open', branch: 'ravenry/fix' } })]),
  proj('plan', [sess('ravenry:pplan01', 'handback', { since: ago(15), words: { headline: 'Coyote time is in; the playtest is next.' } }), sess('ravenry:pplan02', 'working', { since: ago(5) })],
    { brief: { file: bf, plan: brief.parseBrief(fs.readFileSync(bf, 'utf8')).plan } }),
  proj('quiet', []),
];
// The plan project's primary: its session that handed back (the active plan's piece of work claims it).
PROJECTS.find((p) => p.id === 'plan').primary = 'ravenry:pplan01';
PROJECTS.find((p) => p.id === 'plan').state = 'you';

const CPS = [
  { id: 'c1', state: 'open', kind: 'ask', projectId: 'card', surfaceId: 'ravenry:pcard01', title: 'Install the build?', created_at: ago(9) },
  { id: 'c2', state: 'open', kind: 'ask', projectId: 'card-back', surfaceId: 'ravenry:pcdb001', title: 'Keep HOLD, or the plain arrow?', created_at: ago(60 * 26) },
  { id: 'c3', state: 'answered', kind: 'ask', projectId: 'handback', surfaceId: 'ravenry:phand01', title: 'Old', created_at: ago(90) },
];
const pass = works.build(PROJECTS);
const LIST = works.finish(pass, CPS).concat([{ id: 'wgate', project: 'gate', state: 'you', gate: { question: 'Keep the old format?' } }]);
const reviewFiles = (s) => (s.worktree && s.surfaceId === 'ravenry:prev001' ? 3 : null);
const MARKS = sidebar.marksOf(PROJECTS, CPS, { reviewFiles, now: NOW });
const SB = sidebar.build(PROJECTS, { marks: MARKS, now: NOW });
const DV = works.deskView(PROJECTS, LIST, CPS, { now: NOW, sidebar: SB, marks: MARKS, settings: { handbackHours: 36 } });

const diff = compare('crafted', PROJECTS, SB, DV, { list: LIST, checkpoints: CPS, marks: MARKS });
check('crafted: every project in the same group on the Desk as on the sidebar, the same rows, the same counts', diff.length === 0, diff.join('\n      '));
check('crafted: the sidebar has all four sections, Needs you the most', SB.sections.map((s) => s.group).join(',') === 'you,work,wait,idle' && SB.counts.you >= 8, JSON.stringify(SB.counts));
const by = (k) => DV.sessions.find((x) => x.key.endsWith('/' + k));
const stOf = (id) => DV.projects.find((x) => x.id === id);
check('a session that handed back needs you, as the board says: a Back to you card with its recap, no question', by('ravenry:phand01').group === 'back' && by('ravenry:phand01').recap === 'The full report is in research/REPORT.md.' && by('ravenry:phand01').waitsWith === null && stOf('handback').kind === 'you', JSON.stringify(by('ravenry:phand01')));
check('its recap without "Last:"', by('ravenry:pmix002').recap === 'It\'s committed on this Mac only.' && stOf('mixed').kind === 'you' && stOf('mixed').counts.work === 1 && stOf('mixed').counts.idle === 1, JSON.stringify(stOf('mixed')));
check('a question and a dialog: calls, answered in place', by('ravenry:paskd01').group === 'calls' && by('ravenry:paskd01').ask === 'question' && by('ravenry:pdial01').group === 'calls' && by('ravenry:pdial01').ask === 'dialog');
check('a draft: in Needs you, as the board puts it; never a question', by('ravenry:pdraf01').group === 'draft' && by('ravenry:pdraf01').ask === null && by('ravenry:pdraf01').draft === 'every page please' && stOf('draft').kind === 'you');
check('an open card: the card, under Your calls', by('ravenry:pcard01').group === 'card' && by('ravenry:pcdb001').group === 'card' && stOf('card').kind === 'you' && stOf('card-back').kind === 'you');
check('waiting on others, its session idle for days: Waiting on others, never stale', by('ravenry:pwait01').board === 'wait' && by('ravenry:pwait01').group === 'wait' && by('ravenry:pwait01').waitingOn === 'the contributor\'s PR' && stOf('waits').kind === 'wait');
check('waiting on others with a session that handed back: Waiting on others, as the board shows it', by('ravenry:pwtb001').group === 'wait' && stOf('waits-back').kind === 'wait' && stOf('waits-back').n === 1);
check('the waits: each with what its project waits on', DV.waits.length === 2 && DV.waits.every((x) => x.waitingOn && x.key) && DV.waits.some((x) => x.waitingOn === 'the printer\'s proofs'), JSON.stringify(DV.waits));
check('a plan gate: the gate stands for its project\'s session', by('ravenry:pgate01').group === 'gate' && stOf('gate').kind === 'you');
check('a blocked program needs you: on the Desk as a card that handed back; a running one is not listed', by('ravenry:pprg001').group === 'back' && by('ravenry:pprg001').program === true && by('ravenry:pprg001').recap === 'Press y to go on' && !by('ravenry:pprg002'));
check('a worktree to review needs you: Back to you', by('ravenry:prev001').group === 'back');
check('a session of a piece of work that handed back: listed under Needs you, with its piece of work', !!by('ravenry:pplan01') && by('ravenry:pplan01').group === 'back' && by('ravenry:pplan01').work === works.workOf('plan', 'ravenry:pplan01') && !!by('ravenry:pplan01').work && by('ravenry:pplan02').group === 'moving' && by('ravenry:pplan02').work === null, JSON.stringify(DV.sessions.filter((x) => x.project === 'plan').map((x) => [x.key, x.group, x.work])));
// A piece of work's worker at work in its terminal, or at rest (2026-12-09: a piece of work started from Talk had no
// way to its chat on the Desk): listed inside its piece of work (`inWork`), its chat opening from the work's row; the
// groups and counts still the sidebar's.
for (const [state, groups] of [['working', ['moving']], ['stale', ['idle', 'stale']]]) {
  const PW = PROJECTS.map((p) => (p.id === 'plan' ? { ...p, state: state === 'working' ? 'work' : 'idle', sessions: p.sessions.map((x) => (x.surfaceId === 'ravenry:pplan01' ? { ...x, state, since: ago(state === 'working' ? 4 : 60 * 30), words: {} } : x)) } : p));
  const passW = works.build(PW);
  const LW = works.finish(passW, CPS).concat([{ id: 'wgate', project: 'gate', state: 'you', gate: { question: 'Keep the old format?' } }]);
  const MW = sidebar.marksOf(PW, CPS, { reviewFiles, now: NOW });
  const SW = sidebar.build(PW, { marks: MW, now: NOW });
  const DW = works.deskView(PW, LW, CPS, { now: NOW, sidebar: SW, marks: MW, settings: { handbackHours: 36 } });
  const r = DW.sessions.find((x) => x.key.endsWith('/ravenry:pplan01'));
  check(`a piece of work's worker ${state === 'working' ? 'at work in its terminal' : 'at rest'}: listed inside its piece of work, for its chat`, !!r && groups.includes(r.group) && r.inWork === true && !!r.work && r.work === works.workOf('plan', 'ravenry:pplan01') && !r.stream, JSON.stringify(r && { group: r.group, inWork: r.inWork, work: r.work }));
  check(`  and the Desk still agrees with the sidebar (${state})`, compare(`worker ${state}`, PW, SW, DW, { list: LW, checkpoints: CPS, marks: MW }).length === 0 && eq(DW.counts, SW.counts), JSON.stringify(DW.counts));
}
check('working: Moving; idle: idle, then stale; nothing at all: quiet', by('ravenry:pwork01').group === 'moving' && by('ravenry:pidle01').group === 'stale' && by('ravenry:pstal01').group === 'stale' && stOf('idle').kind === 'idle' && stOf('quiet').kind === 'quiet' && stOf('quiet').group === 'idle');
check('handed off and ended sessions are not listed', !by('ravenry:phdd001') && !by('ravenry:pnone01') && by('ravenry:phdd002').group === 'moving');
check('the counts are the sidebar\'s', eq(DV.counts, SB.counts), JSON.stringify(DV.counts));
// Without the sidebar handed in, deskView builds the same one.
const DV2 = works.deskView(PROJECTS, LIST, CPS, { now: NOW, settings: { handbackHours: 36 } });
check('deskView alone builds the sidebar the same way', eq(DV2.counts, sidebar.build(PROJECTS, { marks: sidebar.marksOf(PROJECTS, CPS, { now: NOW }), now: NOW }).counts));

// A done-when a session drafted when asked (server/checkdrafts.mjs): on its row, its checks to start from; never on a
// session of a piece of work; the counts and groups unchanged.
const DRAFT = { askedAt: ago(1), line: 'Draft a done-when...', answeredAt: ago(0.5), outcome: 'The report reads in five minutes', checks: ['Every section has a source', 'You read it and it reads plainly'] };
const DV3 = works.deskView(PROJECTS, LIST, CPS, { now: NOW, sidebar: SB, marks: MARKS, settings: { handbackHours: 36 }, draftOf: (sf) => (sf === 'ravenry:phand01' || sf === 'ravenry:pplan01' ? DRAFT : null) });
const h3 = DV3.sessions.find((x) => x.surfaceId === 'ravenry:phand01');
check('a drafted done-when rides on its session\'s row, its checks to start from; none elsewhere', !!h3 && h3.drafted.outcome === DRAFT.outcome && eq(h3.checks, DRAFT.checks) && DV3.sessions.filter((x) => x.drafted).length === 1, JSON.stringify(h3 && h3.drafted));
check('never on a session of a piece of work', DV3.sessions.find((x) => x.surfaceId === 'ravenry:pplan01').drafted === null);
check('a draft changes no group and no count', eq(DV3.counts, DV.counts) && eq(DV3.sessions.map((x) => [x.key, x.group]), DV.sessions.map((x) => [x.key, x.group])));
const asking = works.deskView(PROJECTS, LIST, CPS, { now: NOW, sidebar: SB, marks: MARKS, settings: { handbackHours: 36 }, draftOf: (sf) => (sf === 'ravenry:pwork01' ? { ...DRAFT, answeredAt: null, outcome: null, checks: [] } : null) }).sessions.find((x) => x.surfaceId === 'ravenry:pwork01');
check('while asked and not answered: asked, no checks yet', !!asking && asking.drafted.answeredAt === null && asking.checks.length === 0 && asking.group === 'moving');

// ---------------------------------------------------------------- a real state, anonymized
function real(label, st) {
  const now = Date.parse(st.generatedAt) || Date.now();
  const marks = sidebar.marksOf(st.projects, st.checkpoints, { now });
  const sb = sidebar.build(st.projects, { marks, now });
  const dv = works.deskView(st.projects, st.works || [], st.checkpoints || [], { now, settings: { handbackHours: 36 } });
  const d1 = compare(label, st.projects, sb, dv, { list: st.works || [], checkpoints: st.checkpoints || [], marks });
  check(`${label}: the Desk agrees with the sidebar built from it`, d1.length === 0, d1.join('\n      '));
  // And with the sidebar the hub itself sent beside it.
  const d2 = compare(label + ' (the hub\'s sidebar)', st.projects, st.sidebar, dv, { list: st.works || [], checkpoints: st.checkpoints || [], marks });
  check(`${label}: the Desk agrees with the sidebar the hub sent`, d2.length === 0 && eq(dv.counts, { you: 0, work: 0, wait: 0, idle: 0, ...st.sidebar.counts }), d2.join('\n      ') + ' ' + JSON.stringify(dv.counts));
  return dv;
}
const FIX = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'fixtures', 'desk-board-state.json'), 'utf8'));
const dvr = real('a real state', FIX);
check('a real state: Needs you 2, Working 1, Waiting on others 1, Idle 28, as its board said', eq(dvr.counts, { you: 2, work: 1, wait: 1, idle: 28 }), JSON.stringify(dvr.counts));
check('a real state: the session that handed back is Back to you, the one waiting on others is not stale', dvr.sessions.some((x) => x.group === 'back' && x.board === 'you') && dvr.sessions.some((x) => x.group === 'wait') && !dvr.sessions.some((x) => x.board === 'wait' && x.group === 'stale'));

const ai = process.argv.indexOf('--state');
if (ai > 0 && process.argv[ai + 1]) real(path.basename(process.argv[ai + 1]), JSON.parse(fs.readFileSync(process.argv[ai + 1], 'utf8')));

console.log(failed ? `\n${failed} failed, ${passed} passed` : `\nall ${passed} passed`);
process.exit(failed ? 1 : 0);
