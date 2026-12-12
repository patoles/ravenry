#!/usr/bin/env node
// The approved-run flow on crafted state (server/approvedrun.mjs), as the
// hub's tick builds it: each session's state with the approved command it
// runs (withRun), its project's state and words (server/state.mjs
// projectState, describe), the marks, the sidebar and the Desk
// (server/sidebar.mjs, server/works.mjs deskView). Three moments of one
// session of jump-game (as the person's board had them on 2026-12-12):
//
//   asked    it asks to run `bash build.sh` (an open approve card) and its
//            turn ends: Needs you, "Wants to run: bash build.sh"
//   running  the card answered, the command running in the pane Ravenry
//            opened for it (state running, run.pane): Working, "Running
//            bash build.sh", no mark
//   ended    the command ended, the card closed: its own state again
//            (handed back: Needs you, Back to you)
//
// beside map-sketch (idle with a session at rest, days ago), song-book
// (idle, its session ended, a time all the same) and tide-tables (nothing
// ever ran). Used by hub/tools/approvedrun-test.mjs; run as a script it
// prints the three states as the board sends them (projects, checkpoints,
// sidebar, desk), against now (or --now ISO), for the Mac's self-test
// (apps/macos/scripts/sidetest.mjs --screen runflow, SelfTestRunFlow.swift).
import './test-guard.mjs'; // first: keeps it off the real ~/.ravenry
import { fileURLToPath } from 'node:url';

const works = await import('../server/works.mjs');
const sidebar = await import('../server/sidebar.mjs');
const { projectState, describe } = await import('../server/state.mjs');
const { runsOf, withRun } = await import('../server/approvedrun.mjs');

export const PANE = 'pjmpg001';
export const RUN_PANE = 'pbld0001';
export const TAB = `ravenry:${PANE}`;
export const COMMAND = 'bash build.sh';
const SESSION_TO_PROJECT = { dialog: 'you', asked: 'you', draft: 'you', handback: 'you', blocked: 'you', working: 'work' };

/**
 * One project as buildProject makes it (server/index.mjs): each session's
 * state, with an approved command it runs; the project's state, primary,
 * since and words; each session's view with its words and run.
 */
function project(def, runs, now) {
  const sessions = def.sessions.map((raw) => ({ raw, transcript: raw.transcript || null, screen: { body: [], draft: null, dialog: null }, st: withRun({ state: raw.state, since: raw.since || null, reasons: [] }, runs.get(raw.surfaceId)) }));
  const ps = projectState(sessions, def.waitingOn || null);
  const primary = ps.primary;
  const words = describe(def, primary, ps.state, now);
  let since = ps.state === 'work' ? null : primary ? primary.st.since || null : null;
  if (ps.state === 'idle') { const ts = sessions.map((s) => s.transcript && s.transcript.lastTurnEndAt).filter(Boolean).sort(); since = ts.length ? ts[ts.length - 1] : null; }
  return {
    id: def.id, name: def.name, state: ps.state, since, primary: primary ? primary.raw.surfaceId : null, line: words.line, headline: words.headline,
    sessions: sessions.map((s) => {
      const w = s === primary ? words : describe(def, s, SESSION_TO_PROJECT[s.st.state] || 'idle', now);
      return { surfaceId: s.raw.surfaceId, topic: s.raw.topic, live: s.raw.live !== false, assistant: 'claude', modelName: 'Opus 5.5', modelShort: 'Opus',
        state: s.st.state, since: s.st.since || null, reasons: s.st.reasons, run: s.st.run || null, handed: false, words: { state: SESSION_TO_PROJECT[s.st.state] || 'idle', ...w } };
    }),
  };
}

/** The board's state at one moment: projects, checkpoints, sidebar and Desk, as the tick builds them. */
function moment(name, checkpoints, now) {
  const ago = (m) => new Date(now - m * 60000).toISOString();
  const defs = [
    // Its turn ended after asking (as the person's did: "It runs in a pane Ravenry opened, so you'll see its output there").
    { id: 'jump-game', name: 'jump-game', sessions: [{ surfaceId: TAB, topic: 'Level editor', state: 'handback', since: ago(3),
      transcript: { lastText: 'It runs in a pane Ravenry opened, so you\'ll see its output there.', lastTurnEndAt: ago(3) } }] },
    { id: 'map-sketch', name: 'map-sketch', sessions: [{ surfaceId: 'ravenry:pmaps001', topic: 'Trail colours', state: 'stale', since: ago(60 * 49), transcript: { lastText: 'Done.', lastTurnEndAt: ago(60 * 49) } }] },
    // Its session ended (not live): idle, its time from its last turn all the same.
    { id: 'song-book', name: 'song-book', sessions: [{ surfaceId: 'ravenry:psong001', topic: 'Chords', state: 'none', live: false, since: ago(60 * 24 * 4), transcript: { lastText: 'Pushed.', lastTurnEndAt: ago(60 * 24 * 4) } }] },
    { id: 'tide-tables', name: 'tide-tables', sessions: [] },
  ];
  const runs = runsOf(checkpoints, (pane) => `ravenry:${pane}`);
  const projects = sidebar.withGroups(defs.map((d) => project(d, runs, now)));
  const marks = sidebar.marksOf(projects, checkpoints, { now });
  const sb = sidebar.build(projects, { marks, now });
  const desk = works.deskView(projects, [], checkpoints, { now, sidebar: sb, marks, settings: { handbackHours: 36 } });
  return { name, generatedAt: new Date(now).toISOString(), projects, checkpoints, works: [], sidebar: sb, desk, marks: Object.fromEntries(marks) };
}

/** The three moments, against `now` (ms). */
export function runFlow(now) {
  const ago = (m) => new Date(now - m * 60000).toISOString();
  const card = { id: 'cbuild01', kind: 'approve', title: `Run ${COMMAND}`, command: COMMAND, cwd: '/tmp/jump-game', pane: PANE, machine: null, created_at: ago(4), projectId: 'jump-game', surfaceId: TAB };
  const answer = { at: ago(2), approved: true, by: 'desktop' };
  return [
    moment('asked', [{ ...card, state: 'open' }], now),
    moment('running', [{ ...card, state: 'running', answer, run: { pane: RUN_PANE } }], now),
    // Closed once the command ended: the hub lists only open and running cards.
    moment('ended', [], now),
  ];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const i = process.argv.indexOf('--now');
  const now = i > 0 ? Date.parse(process.argv[i + 1]) : Date.now();
  process.stdout.write(JSON.stringify({ phases: runFlow(now) }));
}
