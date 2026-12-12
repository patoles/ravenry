#!/usr/bin/env node
// An approved command running (server/approvedrun.mjs), end to end on
// crafted state (approvedrun-fixture.mjs): a session asks to run a command,
// the card is answered, the command runs in the pane Ravenry opened for
// it, then ends. 2026-12-12: a project of the person's showed "Wants to run" on
// a card answered minutes before, Needs you on the board, and Idle with
// no time on the Mac. Pure functions; no hub, no terminal.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import { runFlow, TAB, COMMAND, RUN_PANE } from './approvedrun-fixture.mjs';
import { runsOf, withRun, runLine } from '../server/approvedrun.mjs';

let failed = 0;
let passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra && !ok ? '  ' + extra : ''}`); if (ok) passed++; else failed++; };

const NOW = Date.parse('2026-12-12T00:53:00Z');
const [asked, running, ended] = runFlow(NOW);
const KEY = `jump-game/${TAB}`;
// Where the board puts a project: its first section, and its row of that session.
const sectionOf = (m, id) => (m.sidebar.sections.find((s) => s.projects.some((p) => p.id === id)) || {}).group || null;
const rowOf = (m) => { for (const s of m.sidebar.sections) for (const p of s.projects) for (const r of p.rows) if (r.key === KEY) return { ...r, section: s.group }; return null; };
const deskOf = (m, id) => m.desk.projects.find((x) => x.id === id);
const deskRow = (m) => m.desk.sessions.find((x) => x.key === KEY);
const sessOf = (m) => m.projects.find((p) => p.id === 'jump-game').sessions[0];
const RUNNING = runLine({ command: COMMAND });

// 1. It asks: Needs you, its card's mark.
{
  const r = rowOf(asked);
  check('asked: jump-game needs you, its row "Wants to run: bash build.sh"', sectionOf(asked, 'jump-game') === 'you' && r && r.mark && r.mark.kind === 'approve' && r.mark.text === COMMAND && r.mark.label === 'Wants to run:', JSON.stringify(r));
  check('asked: the Desk the same (Needs you, its card)', deskOf(asked, 'jump-game').kind === 'you' && deskRow(asked).group === 'card' && deskRow(asked).cards.length === 1, JSON.stringify(deskRow(asked)));
}

// 2. Answered, the command running in its pane: Working, the command said, no mark.
{
  const r = rowOf(running);
  check('running: jump-game is Working, nowhere in Needs you', sectionOf(running, 'jump-game') === 'work' && !running.sidebar.sections.find((s) => s.group === 'you'), JSON.stringify(running.sidebar.counts));
  check(`running: its row says "${RUNNING}"`, RUNNING === `Running ${COMMAND}` && r && r.section === 'work' && r.line === RUNNING && r.group === 'work', JSON.stringify(r));
  check('running: the answered card is no mark (no "Wants to run")', r && r.mark === null && !running.marks[KEY], JSON.stringify(running.marks));
  check('running: the session is working on the run, since it was approved', sessOf(running).state === 'working' && sessOf(running).run && sessOf(running).run.pane === RUN_PANE && sessOf(running).since === running.checkpoints[0].answer.at, JSON.stringify(sessOf(running)));
  const d = deskRow(running);
  check('running: the Desk agrees (Working, Moving, its Now line the command)', deskOf(running, 'jump-game').kind === 'work' && deskOf(running, 'jump-game').rank === 1 && d && d.group === 'moving' && d.now === RUNNING && d.cards.length === 0, JSON.stringify(d));
  check('running: the counts are the sidebar\'s on the Desk', JSON.stringify(running.desk.counts) === JSON.stringify({ you: 0, work: 0, wait: 0, idle: 0, ...running.sidebar.counts }) && running.sidebar.counts.work === 1 && !running.sidebar.counts.you, JSON.stringify(running.desk.counts));
}

// 3. The command ended, the card closed: the session's own state (it handed back).
{
  const r = rowOf(ended);
  check('ended: its own state again, Needs you, Back to you', sectionOf(ended, 'jump-game') === 'you' && r && r.mark === null && r.line && r.line !== RUNNING && deskRow(ended).group === 'back' && sessOf(ended).state === 'handback' && sessOf(ended).run === null, JSON.stringify(r));
}

// An idle project with past activity shows its time, sorted by it, in every moment; one that never ran none, after.
for (const m of [asked, running, ended]) {
  const idle = m.sidebar.sections.find((s) => s.group === 'idle');
  const ids = idle.projects.map((p) => p.id);
  const t = (id) => idle.projects.find((p) => p.id === id).time.at;
  const ok = ids.join(',') === 'map-sketch,song-book,tide-tables' && t('map-sketch') && t('song-book') && t('map-sketch') > t('song-book') && t('tide-tables') === null
    && deskOf(m, 'map-sketch').idleSince === t('map-sketch') && deskOf(m, 'song-book').idleSince === t('song-book') && deskOf(m, 'song-book').kind === 'quiet' && deskOf(m, 'tide-tables').idleSince === null;
  check(`${m.name}: idle projects with past activity carry their time on the sidebar and the Desk (an ended session's too), newest first; none for one that never ran`, ok,
    JSON.stringify(idle.projects.map((p) => [p.id, p.time.at])) + ' ' + JSON.stringify(m.desk.projects.map((p) => [p.id, p.kind, p.idleSince])));
}

// The class: what a run stands in for, and what it never hides.
{
  const run = { id: 'c', command: 'x', pane: 'p', since: '2026-12-12T00:50:00Z' };
  check('a question, a dialog, a draft or a blocked program still needs you while a run goes on', ['asked', 'dialog', 'draft', 'blocked'].every((s) => withRun({ state: s }, run).state === s));
  check('a session at rest (handed back, stale, nothing known) is working on its run', ['handback', 'stale', 'unknown', 'none', 'idle'].every((s) => withRun({ state: s }, run).state === 'working'));
  check('a working or handed-off session keeps its own state', withRun({ state: 'working', since: 'a' }, run).since === 'a' && !withRun({ state: 'working' }, run).run && withRun({ state: 'handed' }, run).state === 'handed');
  const cps = [
    { id: 'a', state: 'open', pane: 'p1', command: 'one' },
    { id: 'b', state: 'running', pane: 'p2', command: 'two', answer: { at: '2026-12-12T00:50:00Z', command: 'two --edited' }, run: { pane: 'r2' } },
    { id: 'c', state: 'answered', pane: 'p3', command: 'three', run: { pane: 'r3' } },
    { id: 'd', state: 'running', pane: 'p4', command: 'secret', run: { pane: 'r4' } },
  ];
  const runs = runsOf(cps, (p) => `ravenry:${p}`);
  check('only a running card with its pane is a run, the command as approved (edited)', [...runs.keys()].join(',') === 'ravenry:p2,ravenry:p4' && runs.get('ravenry:p2').command === 'two --edited' && runs.get('ravenry:p2').pane === 'r2', JSON.stringify([...runs]));
}

console.log(failed ? `\n${failed} failed, ${passed} passed` : `\nall ${passed} passed`);
process.exit(failed ? 1 : 0);
