#!/usr/bin/env node
// The recommended mark (server/recommend.mjs, picture B): read from the
// checkpoint's `recommended` and `because`, or from a label's
// "(recommended)" / "(my pick)" ending (cut from the label); said in the
// card's words (its letter, "Recommended: <option>." and why) and, once
// answered, "Recommended B" with "you took it" or "you chose C", in the
// words and in the chat's card. A worker's own question marks an option
// "(Recommended)" and gets the same. Pure functions; no hub.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import { cutMark, readMark, recommendedWords, recommendedAfter } from '../server/recommend.mjs';
import { wordsOf } from '../server/cpwords.mjs';
import { parseScreen } from '../server/screen.mjs';
import { take, list, _reset } from '../server/checkpoints.mjs';

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const is = (name, got, want) => check(name, eq(got, want), eq(got, want) ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

is('cutMark: "(recommended)"', cutMark('The notes it hears (recommended)'), { label: 'The notes it hears', marked: true });
is('cutMark: "(Recommended)", Claude Code\'s own', cutMark('Diagram (Recommended)'), { label: 'Diagram', marked: true });
is('cutMark: "(MY PICK)", any case', cutMark('Staff (MY PICK)'), { label: 'Staff', marked: true });
is('cutMark: a label that is only the mark stays', cutMark('(recommended)'), { label: '(recommended)', marked: false });
is('cutMark: "Recommended" inside the words is no mark', cutMark('Recommended settings'), { label: 'Recommended settings', marked: false });

const ask = { id: 'c1', kind: 'ask', state: 'open', title: 'A chord it cannot name: what should the readout show?', options: ['The closest chord, greyed', 'The notes it hears', 'Nothing until it is sure'], recommended: 1, because: 'It never names a chord wrong, and you still see what it heard' };
is('ask: its words', wordsOf(ask).recommended, { index: 1, letter: 'B', name: 'The notes it hears', line: 'Recommended: the notes it hears.', because: 'It never names a chord wrong, and you still see what it heard.', lead: 'Recommended B', took: 'you took it', chose: 'you chose {letter}' });
is('the line: a name stays as written', recommendedWords({ ...ask, options: ['A', 'Claude Code worker'], recommended: 1 }).line, 'Recommended: Claude Code worker.');
is('ask: open, nothing answered yet', wordsOf(ask).answered, null);
is('ask: none recommended, no words', wordsOf({ ...ask, recommended: undefined, because: undefined }).recommended, null);
is('ask: an index out of range is dropped', readMark({ ...ask, recommended: 7 }).recommended, undefined);

const old = { id: 'c2', kind: 'ask', state: 'open', title: 'Which?', options: ['One', 'Two (recommended)', 'Three (my pick)'] };
const m = readMark({ ...old });
is('ask: the older words read as the mark, the first that says it', [m.options, m.recommended], [['One', 'Two', 'Three'], 1]);
is('ask: the older words, its line', wordsOf(old).recommended.line, 'Recommended: Two.');
is('ask: given and in a label, the given one wins', readMark({ ...old, recommended: 0 }).recommended, 0);

const pick = { id: 'c3', kind: 'pick', state: 'open', title: 'Which chord readout?', variants: [{ label: 'Letters', path: '/a.png' }, { label: 'Diagram', path: '/b.png' }, { label: 'Staff', path: '/c.png' }], recommended: 1, because: 'Six strings read at a glance with a guitar in your hands.' };
is('pick: its words', wordsOf(pick).recommended, { index: 1, letter: 'B', name: 'Diagram', line: 'Recommended: Diagram.', because: 'Six strings read at a glance with a guitar in your hands.', lead: 'Recommended B', took: 'you took it', chose: 'you chose {letter}' });
const oldPick = { ...pick, recommended: undefined, because: undefined, variants: [{ label: 'Letters', path: '/a.png' }, { label: 'Diagram (Recommended)', path: '/b.png' }] };
const pw = wordsOf(oldPick);
is('pick: a variant label\'s words read as the mark, its name cut', [pw.recommended && pw.recommended.letter, pw.variants[1].name], ['B', 'Diagram']);
is('pick: its label kept as its daemon holds it (an answer names it)', readMark({ ...oldPick }).variants[1].label, 'Diagram (Recommended)');

// Answered: you took it, you chose another, in words, refused.
const took = { ...ask, state: 'answered', answer: { at: '2026-12-01T14:31:00Z', choice: 1, option: 'The notes it hears' } };
is('answered: you took it', recommendedAfter(took), { index: 1, letter: 'B', lead: 'Recommended B', you: 'you took it', took: true, chosen: 1 });
is('answered: in its words too', wordsOf(took).answered.you, 'you took it');
const chose = { ...pick, state: 'answered', answer: { at: '2026-12-01T14:31:00Z', pick: { label: 'Staff' } } };
is('answered: you chose C', recommendedAfter(chose), { index: 1, letter: 'B', lead: 'Recommended B', you: 'you chose C', took: false, chosen: 2 });
is('answered in words: Recommended B alone', recommendedAfter({ ...ask, state: 'answered', answer: { at: 'x', text: 'Something else' } }).you, null);
is('refused: Recommended B alone', recommendedAfter({ ...ask, state: 'declined', answer: { at: 'x', declined: true } }).you, null);
is('answered option words cut', readMark({ ...old, state: 'answered', answer: { choice: 1, option: 'Two (recommended)' } }).answer.option, 'Two');

// A worker's own question (Claude Code marks an option "(Recommended)"): the store reads it as the mark.
_reset();
take({ id: 'w1', kind: 'ask', state: 'open', title: 'Which database?', options: ['SQLite (Recommended)', 'Postgres'], pane: 'p1', assistant: 'claude', created_at: '2026-12-01T10:00:00Z', expires_at: '2026-12-01T11:00:00Z',
  question: { request: 'r1', worker: 'k1', index: 0, count: 1, options: [{ label: 'SQLite (Recommended)', description: 'One file' }, { label: 'Postgres' }] } }, { daemon: 'hub' });
const held = list().find((c) => c.id === 'w1');
is('worker question: options cut, the mark kept', [held.options, held.question.options[0].label, held.recommended], [['SQLite', 'Postgres'], 'SQLite', 0]);
is('worker question: its words', wordsOf(held).recommended.line, 'Recommended: SQLite.');
is('worker question: its question words cut', wordsOf(held).question.options.map((o) => o.label), ['SQLite', 'Postgres']);
// From the daemon: recommended and because come through the store.
take({ id: 'd1', kind: 'pick', state: 'open', title: 'Which?', variants: pick.variants, recommended: 2, because: 'Plain.', created_at: '2026-12-01T10:00:00Z', expires_at: '2026-12-01T11:00:00Z' }, { daemon: 'local' });
const d1 = list().find((c) => c.id === 'd1');
is('the store keeps recommended and because', [d1.recommended, d1.because], [2, 'Plain.']);

// What each choice means (ask --about, an agent's own question): one line under it, through the store.
take({ id: 'ab1', kind: 'ask', state: 'open', title: 'Which day comes first?', options: ['Monday', 'Today'], about: ['The week stays still', 'You see the next seven days'], created_at: '2026-12-01T10:00:00Z', expires_at: '2026-12-01T11:00:00Z' }, { daemon: 'd' });
is('about: the ask command\'s, kept and worded', wordsOf(list().find((c) => c.id === 'ab1')).about, ['The week stays still', 'You see the next seven days']);
is('about: none said, none', wordsOf(ask).about, null);
is('about: an agent\'s own question, its descriptions', wordsOf(held).about, ['One file', null]);
is('about: a line that repeats its choice says nothing', wordsOf({ ...ask, options: ['60 cm', '80 cm'], about: ['60 cm', ''] }).about, null);
const menu = (rows) => parseScreen(['', '─'.repeat(99), ' ☐ Board size ', '', 'Which board size?', '', ...rows, '─'.repeat(99), '  5. Chat about this', '', 'Enter to select · ↑/↓ to navigate · Esc to cancel'].join('\n')).dialog.options.map((o) => [o.label, o.sub || null]);
is('about: read under each choice of its menu in the terminal', menu(['❯ 1. 60 cm', '     Fits a small table', '  2. 80 cm', '     The usual size, with room', '     for a border', '  3. Type something.']).slice(0, 3), [['60 cm', 'Fits a small table'], ['80 cm', 'The usual size, with room for a border'], ['Type something.', null]]);
is('about: a choice whose own words wrap has none', menu([`❯ 1. ${'word '.repeat(18)}end`, '     wrapped again', '  2. Type something.'])[0][1], null);

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
