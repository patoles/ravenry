// What a session says the person does next (the Desk's Needs you next, the
// desk6 picture A): the session runs `ravenry next "..."` from its own pane
// when the next step is the person's (quit the app and open it again, try a
// build), and the hub keeps that one line per session, shown on its panel
// and its Moving line, until:
//   - the session takes it back (`ravenry next --clear`);
//   - the person writes to it again: a message typed through Ravenry (the
//     Desk's field, the composer, the phone) at once, one typed in its
//     terminal once its transcript shows it (settle);
//   - its turn ends on a card: a call stands for what it needs (settle);
//   - the session leaves the board (prune).
//
// Kept in <RAVENRY_HOME>/next-steps.json (mode 0600), keyed by the session's
// surface: its project, the words and when they were said. Nothing here
// decides anything; it is the session's own words, shown as they are.

import fs from 'node:fs';
import path from 'node:path';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';

export const FILE = path.join(RAVENRY_HOME, 'next-steps.json');
/** The most a next step says, in bytes. */
export const MAX_TEXT = 300;

let data = null;

function load() {
  if (data) return data;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    data = { steps: j.steps && typeof j.steps === 'object' ? j.steps : {} };
  } catch { data = { steps: {} }; }
  return data;
}

function save() {
  const d = load();
  try {
    assertDataWrite(FILE);
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, steps: d.steps }, null, 2) + '\n', { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('next steps:', e.message); }
}

/** The words a session sent, on one line. Throws with a status on what cannot be kept. */
export function clean(text) {
  const fail = (m) => { const e = new Error(m); e.status = 400; throw e; };
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) fail('Say what the person does next: ravenry next "Quit the app and open it again".');
  if (Buffer.byteLength(t) > MAX_TEXT) fail(`${MAX_TEXT} bytes at most: say the one step the person takes next.`);
  return t;
}

/** A session says what the person does next (replacing what it said before). */
export function set(projectId, surfaceId, text, at = new Date().toISOString()) {
  const t = clean(text);
  load().steps[surfaceId] = { projectId, surfaceId, text: t, at };
  save();
  return view(surfaceId);
}

/** Taken back, or done with. True when there was one. */
export function drop(surfaceId) {
  const d = load();
  if (!d.steps[surfaceId]) return false;
  delete d.steps[surfaceId];
  save();
  return true;
}

/** A session's next step as the Desk carries it on its row ({ text, at }), or null. */
export function view(surfaceId) {
  const r = load().steps[surfaceId];
  return r ? { text: r.text, at: r.at } : null;
}

/** The sessions that said one (their surfaces). */
export function surfaces() { return Object.keys(load().steps); }

/**
 * Whether a session's next step is done with, from what the tick knows of
 * it: `askAt`, when the person last wrote to it (its transcript); `turnEndAt`,
 * when its last turn ended; `cardOpen`, a card of its open now. Dropped (and
 * true) when the person wrote after it was said, or a turn that ended after
 * it left a card open.
 */
export function settle(surfaceId, { askAt = null, turnEndAt = null, cardOpen = false } = {}) {
  const r = load().steps[surfaceId];
  if (!r) return false;
  const after = (x) => !!x && Date.parse(x) > Date.parse(r.at);
  if (after(askAt) || (cardOpen && after(turnEndAt))) return drop(surfaceId);
  return false;
}

/** Forget the steps of sessions no longer on the Desk (`keep(surfaceId)` false). */
export function prune(keep) {
  const d = load();
  let n = 0;
  for (const sf of Object.keys(d.steps)) if (!keep(sf)) { delete d.steps[sf]; n++; }
  if (n) save();
  return n;
}

// For tests.
export function _reset() { data = null; }
