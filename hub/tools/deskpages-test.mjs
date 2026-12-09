#!/usr/bin/env node
// Ideas and Rules as the Desk draws them (hub/server/deskpages.mjs,
// docs/NAVIGATION.md steps 4 and 5): what each page holds, composed from
// made-up ideas, talk items, pieces of work, rules files and decisions;
// Add a rule and Edit on rules files in a throwaway folder.
//
//   node hub/tools/deskpages-test.mjs
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ideasPage, rulesPage, ruleLines, addRule, editRule, workWords } from '../server/deskpages.mjs';

let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); if (!ok) fails++; };

// ------------------------------------------------------------ Ideas
const now = Date.parse('2026-12-06T12:00:00Z');
const works = [
  { id: 'w1', project: 'firefret', projectName: 'firefret', title: 'Neck tracked', state: 'moving', plan: { current: 1, total: 3 }, sessions: [{ live: true, mine: true }] },
  { id: 'w2', project: 'notes-app', projectName: 'notes-app', title: 'Sync settings', state: 'you', sessions: [] },
  { id: 'w3', project: 'firefret', projectName: 'firefret', title: 'A share page', state: 'unstarted', fromTalk: true, sessions: [] },
];
const talk = {
  talk: { messages: [{ id: 'r1', kind: 'reply' }] },
  items: [
    { id: 'i1', kind: 'work', text: 'A share page for each render', from: { model: 'Fable 5.2', family: 'fable', at: '2026-12-06T11:42:00Z', reply: 'r1' }, work: { id: 'w3', project: 'firefret', projectName: 'firefret', title: 'A share page' }, at: '2026-12-06T11:42:00Z' },
    { id: 'i2', kind: 'open', text: 'Check the second again on the new base?', project: 'ravenry', from: { model: 'Opus 5.5', family: 'opus', at: '2026-12-06T11:36:00Z', reply: 'r0' }, at: '2026-12-06T11:36:00Z' },
    { id: 'i3', kind: 'decided', text: 'Accept is refused', at: '2026-12-06T11:30:00Z' },
    { id: 'i4', kind: 'open', text: 'Parked one', parked: true, at: '2026-12-06T11:20:00Z' },
    { id: 'i5', kind: 'open', text: 'Struck one', struck: true, at: '2026-12-06T11:20:00Z' },
    { id: 'i6', kind: 'open', text: 'Made into work', work: { id: 'w2', project: 'notes-app', projectName: 'notes-app', title: 'Sync settings', started: { at: '2026-12-06T11:00:00Z' } }, at: '2026-12-06T11:00:00Z' },
  ],
  past: [],
};
const ideas = { ideas: [
  { id: 'a', name: 'Practice mode', pitch: 'Half speed', stage: 'spark', project: 'firefret', created: '2026-12-04T12:00:00Z', talks: 0 },
  { id: 'b', name: 'Chord names', pitch: '', status: 'Talked through', stage: 'mock', project: null, created: '2026-12-05T12:00:00Z', talks: 3, mockups: { rounds: [{ n: 2, picked: 'b', variants: [{ key: 'a', title: 'A', img: '/x/a' }, { key: 'b', title: 'B', img: '/x/b' }] }] } },
  { id: 'c', name: 'Parked idea', stage: 'park', created: '2026-12-01T12:00:00Z' },
  { id: 'd', name: 'Neck tracking', stage: 'green', became: { work: 'w1', project: 'firefret', at: '2026-12-06T10:00:00Z' } },
], brainstorm: null, brainstormError: null };
const pg = ideasPage({ ideas, talk, works, names: { ravenry: 'ravenry', firefret: 'firefret', 'notes-app': 'notes-app' }, now });
check('From Talk: new work not started and what is still open, newest first', JSON.stringify(pg.fromTalk.map((x) => x.id)) === '["i1","i2"]', pg.fromTalk.map((x) => x.id));
check('From Talk: each with its reply, open when the talk still has it', pg.fromTalk[0].from.reply === 'r1' && pg.fromTalk[0].from.open && !pg.fromTalk[1].from.open && pg.fromTalk[1].projectName === 'ravenry');
check('Your ideas: not parked, not became work; the strip', JSON.stringify(pg.ideas.map((x) => [x.id, x.step])) === '[["a","idea"],["b","talk"]]', pg.ideas.map((x) => [x.id, x.step]));
check('Your ideas: age and the last round with its pick', pg.ideas[0].age === '2 d' && pg.ideas[1].round && pg.ideas[1].round.picked === 'b' && pg.ideas[1].round.variants.length === 2);
check('Parked apart', pg.parked.length === 1 && pg.parked[0].id === 'c');
check('Became work: an idea and an open question made work, with how each stands', pg.became.some((x) => x.idea === 'd' && x.words === 'moving · step 1 of 3' && x.tone === 'work') && pg.became.some((x) => x.item === 'i6' && x.words === 'needs you' && x.tone === 'you'), pg.became);
check('counts', pg.counts.fromTalk === 2 && pg.counts.ideas === 2 && pg.counts.parked === 1 && pg.counts.became === 2, pg.counts);
check('a piece of work from Talk not started says so; once started, never', workWords(works[2]).words === 'not started' && workWords(works[2], { started: true }).words !== 'not started');

// ------------------------------------------------------------ Rules
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpages-'));
const G = path.join(T, 'home', '.claude', 'CLAUDE.md');
const P = path.join(T, 'Projects', 'boat');
fs.mkdirSync(path.dirname(G), { recursive: true });
fs.mkdirSync(P, { recursive: true });
fs.writeFileSync(G, '# Global\n\n## Writing\n- Never use em dashes. (no-em-dashes)\n- Short commit titles.\n');
fs.writeFileSync(path.join(P, 'CLAUDE.md'), '# Boat\n\n- Tilt the hull, never the deck.\n');
const cfg = { globalClaudeMd: G, backupDir: path.join(T, 'backups') };
let lines = ruleLines({ globalClaude: G, codexHome: path.join(T, 'home', '.codex'), projects: [{ id: 'boat', name: 'boat', folder: P }] });
check('every rule line of every file, its scope and path', lines.length === 3 && lines[0].path === '~/.claude/CLAUDE.md' && lines[0].heading === 'Writing' && lines[2].projects[0] === 'boat' && lines[2].path === 'CLAUDE.md', lines.map((l) => [l.text, l.path]));
check('a rule shown without its memory citation', lines[0].text === 'Never use em dashes.');
const ledger = [
  { id: 'dnew', quote: 'Free plan: 30 s', at: '2026-11-25T10:00:00Z', project: 'boat', by: 'agent', recorded_by: { assistant: 'claude' }, overrides: ['dold'], reads_total: 4 },
  { id: 'dold', quote: 'Free plan: 20 s', at: '2026-11-24T10:00:00Z', project: 'boat', by: 'person', overrides: [], overridden_by: 'dnew' },
  { id: 'dall', quote: 'No push during dev', at: '2026-12-06T11:00:00Z', project: null, by: 'person', overrides: [], undo_until: '2026-12-06T12:01:00Z' },
];
const rp = rulesPage({ rules: lines, ledger, repeats: { seeded: true, rows: [{ id: 'rp', rule: 'test the app', messages: 4, sessions: 3, sessionsText: '3 sessions', last: '5 Dec', button: 'Add rule', kind: 'add', preview: { next: 'Test the app.' } }] }, memory: { rules: [{ id: 'm1', text: 'Keep it short', why: 'Only in boat memory', pending: true, localLabel: 'boat only' }] }, names: { boat: 'boat' }, assistantName: (k) => (k === 'claude' ? 'Claude Code' : k), now });
const tabs = (t) => rp.rows.filter((r) => r.tab === t);
check('counts: All is what holds and waits (no replaced), each tab its own', rp.counts.all === 7 && rp.counts.rules === 3 && rp.counts.decisions === 2 && rp.counts.suggested === 2 && rp.counts.replaced === 1, rp.counts);
check('suggestions first, then decisions, rules, the replaced last', rp.rows[0].tab === 'suggested' && rp.rows[2].tab === 'decisions' && rp.rows[rp.rows.length - 1].tab === 'replaced');
const dn = tabs('decisions').find((r) => r.id === 'dnew');
check('a decision: who saved it, its reads, what it replaced', dn.meta.some((m) => /saved by Claude Code from your words/.test(m)) && dn.meta.some((m) => /Read 4 times/.test(m)) && dn.replaces[0].id === 'dold' && dn.projects[0] === 'boat');
check('a decision for every project, its Undo minute', tabs('decisions').find((r) => r.id === 'dall').projects.length === 0 && !!tabs('decisions').find((r) => r.id === 'dall').undoUntil);
check('a replaced one says by what', tabs('replaced')[0].meta.some((m) => /by "Free plan: 30 s"/.test(m)), tabs('replaced')[0].meta);
check('a repeat says how often you said it; a memory rule its why', tabs('suggested')[0].text === 'You said 4 times: "test the app"' && tabs('suggested')[1].localLabel === 'boat only');
check('the project menu: the projects with a row', JSON.stringify(rp.projects) === '[{"id":"boat","name":"boat"}]');

// Add a rule: one line under "Added from the board", a backup first; Edit: that line alone, the citation kept.
const a = addRule({ text: 'Run the tests before a commit', file: G, tag: 'global', cfg });
const g1 = fs.readFileSync(G, 'utf8');
check('Add a rule appends under "## Added from the board" after a backup', /## Added from the board\n- Run the tests before a commit\n$/.test(g1) && a.backup && fs.existsSync(a.backup), g1);
lines = ruleLines({ globalClaude: G, projects: [] });
const em = lines.find((l) => l.text === 'Never use em dashes.');
const e = editRule({ id: em.id, text: 'Never use em dashes, anywhere.', lines, cfg });
const g2 = fs.readFileSync(G, 'utf8');
check('Edit rewrites that line alone, keeping its citation, after a backup', g2.includes('- Never use em dashes, anywhere. (no-em-dashes)') && g2.includes('- Short commit titles.') && g2.includes('- Run the tests before a commit') && e.backup && fs.existsSync(e.backup), g2);
let refused = null;
try { editRule({ id: em.id, text: 'Again', lines, cfg }); } catch (x) { refused = x; }
check('Edit refuses a line that changed since the page was drawn', refused && refused.status === 409 && !fs.readFileSync(G, 'utf8').includes('Again'));
let empty = null;
try { addRule({ text: '  ', file: G, tag: 'global', cfg }); } catch (x) { empty = x; }
check('an empty rule is refused', empty && empty.status === 400);
fs.rmSync(T, { recursive: true, force: true });
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
