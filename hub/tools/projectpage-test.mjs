#!/usr/bin/env node
// A project's page (server/projectpage.mjs, docs/NAVIGATION.md): from a
// state shaped as the snapshot is, its moving and ready work with their
// step, model and newest line; its sessions as Trace rows (working, then
// asking, then at rest), each line's verb; the brief's first lines (its goal,
// its file's first paragraph, CLAUDE.md's when there is no brief), the
// first sentence apart when short; the plan files as objectives; the work
// accepted, newest first. Never touches the real ~/.ravenry.
//
// Usage: node tools/projectpage-test.mjs
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import * as pp from '../server/projectpage.mjs';

let fails = 0, passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : ''}`); if (ok) passes++; else fails++; };

const now = Date.parse('2026-12-01T14:30:00');
const iso = (min) => new Date(now - min * 60000).toISOString();
const state = {
  projects: [{
    id: 'firefret', name: 'firefret', folder: '/x/firefret', folderShort: '~/Projects/firefret',
    brief: { file: '/x/firefret/BRIEF.md', path: '~/Projects/firefret/BRIEF.md', goal: 'Firefret. A browser app that turns a guitarist\'s own performance video into a cinematic video.' },
    plans: [{ title: 'Firefret prototype build plan', source: 'PLAN.md', done: 18, total: 22, updatedAt: iso(2 * 1440) }, { title: 'Launch day', source: 'TODO.md', done: 5, total: 7, updatedAt: iso(30) }],
    sessions: [
      { surfaceId: 's1', topic: 'export-4k', state: 'working', since: iso(38), assistant: 'claude', modelName: 'Opus 5.5', words: { now: { text: 'Encoding the 4K frames', tool: 'Run npm run e2e -- --safari 4k', at: iso(2) } } },
      { surfaceId: 's2', topic: 'main', state: 'idle', since: iso(130), assistant: 'claude', modelName: 'Opus 5.5', words: { headline: 'Last: Launch checklist accepted; nothing left in the tree.' } },
      { surfaceId: 's3', topic: 'pro-page', state: 'you', since: iso(12), assistant: 'claude', modelName: 'Opus 5.5', words: { question: 'Pro at 6 € a month, or 49 € a year shown first?' } },
      { surfaceId: 's4', topic: 'old', state: 'handed', handed: true, since: iso(300) },
    ],
  }, { id: 'tuner', name: 'tuner', folder: '/x/tuner', folderShort: '~/tuner', sessions: [] }],
  works: [
    { id: 'w1', project: 'firefret', title: 'Export at 4K on Safari', state: 'moving', startedAt: iso(38), line: 'Step 2 of 4: Encode the 4K frames with WebCodecs, HEVC first', plan: { current: 2, total: 4 }, proven: 1, total: 3,
      model: { name: 'Opus 5.5' }, sessions: [{ surfaceId: 's1', live: true, mine: true, shown: true, assistant: 'claude', modelName: 'Opus 5.5' }] },
    { id: 'w2', project: 'firefret', title: 'Ready one', state: 'ready', line: 'Every step is done', plan: { current: 3, total: 3 }, proven: 2, total: 2, sessions: [] },
    { id: 'w3', project: 'firefret', title: 'Launch checklist: landing, free plan, export', state: 'accepted', accepted: { at: '2026-12-01T09:00:00Z' }, proven: 4, total: 4, sessions: [] },
    { id: 'w4', project: 'firefret', title: 'Free plan: 30 s, with the Pro hook', state: 'accepted', accepted: { at: '2026-11-25T09:00:00Z' }, proven: 5, total: 5, sessions: [] },
    { id: 'w5', project: 'tuner', title: 'Not mine', state: 'moving', sessions: [] },
  ],
};

const v = pp.view(state, 'firefret', { now, read: () => { throw new Error('not read'); } });
check('head', v.id === 'firefret' && v.folder === '~/Projects/firefret' && v.counts.moving === 1 && v.counts.ready === 1 && v.counts.done === 2, v.counts);
const m = v.moving[0];
check('moving_row', m.id === 'w1' && m.step === 2 && m.steps === 4 && m.stepText === 'Encode the 4K frames with WebCodecs, HEVC first' && m.model === 'Claude Code, Opus 5.5' && m.session === 'firefret/s1'
  && m.now.verb === 'Run' && m.now.text === 'npm run e2e -- --safari 4k' && m.proven === 1 && m.total === 3, m);
check('ready_apart', v.ready.length === 1 && v.ready[0].id === 'w2');
check('sessions_order_and_lines', v.sessions.map((s) => s.name).join() === 'export-4k,pro-page,main' && v.sessions[1].verb === 'Asks' && v.sessions[1].state === 'you'
  && v.sessions[2].verb === 'Said' && v.sessions[2].text === 'Launch checklist accepted; nothing left in the tree.' && v.sessions[2].idle === '2 h' && /^\d\d:\d\d:\d\d$/.test(v.sessions[0].at) && v.sessions[0].work === 'w1',
  v.sessions.map((s) => [s.name, s.state, s.verb, s.idle]));
check('handed_session_left_out', !v.sessions.some((s) => s.name === 'old'));
check('brief_goal_lead', v.brief.lead === 'Firefret.' && v.brief.text.startsWith('A browser app') && v.brief.file === 'BRIEF.md', v.brief);
check('objectives', v.objectives.length === 2 && v.objectives[0].source === 'PLAN.md' && v.objectives[0].done === 18 && v.objectives[0].ago === '2 d', v.objectives);
check('done_newest_first', v.done.total === 2 && v.done.rows[0].id === 'w3' && v.done.rows[1].proven === 5, v.done);
check('no_such_project', pp.view(state, 'nope') === null);

// No goal: the brief file's first paragraph (no heading, no list); no brief: CLAUDE.md's.
const files = { '/x/a/BRIEF.md': '---\nkind: app\n---\n# A\n\n- a list\n\nThe first real paragraph,\nover two lines.\n\nMore.', '/x/b/CLAUDE.md': '# Rules\n\nWorking with this repo: keep it small. Ask first.' };
const read = (f) => { if (files[f] == null) throw new Error('none'); return files[f]; };
const a = pp.briefLines({ brief: { file: '/x/a/BRIEF.md', path: '~/a/BRIEF.md' }, folder: '/x/a' }, read);
check('brief_first_paragraph', a.text === 'The first real paragraph, over two lines.' && a.lead === null, a);
const b = pp.briefLines({ folder: '/x/b', folderShort: '~/b' }, read);
check('claude_md_when_no_brief', b.file === 'CLAUDE.md' && b.path === '~/b/CLAUDE.md' && b.text.startsWith('Working with this repo'), b);
check('nothing_when_none', pp.briefLines({ folder: '/x/c' }, read) === null);
const t = pp.view(state, 'tuner', { now, read });
check('empty_project', t.moving.length === 1 && t.sessions.length === 0 && t.brief === null && t.done.total === 0);

console.log(`\n${fails ? `${fails} failed` : 'all passed'} (${passes} passed)`);
process.exit(fails ? 1 : 0);
