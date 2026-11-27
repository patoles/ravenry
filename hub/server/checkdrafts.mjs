// A session drafts its own done-when (the Desk, desk5 picture A): the person
// presses Give it a done-when on a session of no piece of work, the hub types
// one line into that session (ASK_LINE, through the composer's way in, as a
// reply from the Desk), and the session answers with `ravenry checks`, which
// posts its outcome and checks to POST /api/desk/checks from its own pane.
// The draft is kept here, per session, until the person sets the checks
// (POST /api/works/make), stops asking, or the session leaves the board; the
// Desk shows it as editable lines on that session's row (state.desk).
//
// Kept in <RAVENRY_HOME>/check-drafts.json (mode 0600), keyed by the
// session's surface: its project, when it was asked and the line typed, and,
// once it answered, when, its outcome and its checks. Nothing here decides
// anything: the person edits the lines and sets them.

import fs from 'node:fs';
import path from 'node:path';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';
import { oneLine } from './planfmt.mjs';

export const FILE = path.join(RAVENRY_HOME, 'check-drafts.json');

/** The one line typed into the session to ask for its checks. */
export const ASK_LINE = 'Draft a done-when for your current work: the outcome in one sentence, and 3 to 6 checks a checker could prove (a test, a number, a picture, a driven flow, or one I check by hand). Send them with ravenry checks --outcome "<outcome>" "<check>" "<check>" ... and only draft them for now.';

/** The most checks a draft holds (POST /api/works/make takes twelve). */
export const MAX_CHECKS = 12;
export const MAX_TEXT = 300;

let data = null;

function load() {
  if (data) return data;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    data = { drafts: j.drafts && typeof j.drafts === 'object' ? j.drafts : {} };
  } catch { data = { drafts: {} }; }
  return data;
}

function save() {
  const d = load();
  try {
    assertDataWrite(FILE);
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, drafts: d.drafts }, null, 2) + '\n', { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('check drafts:', e.message); }
}

/** The person asked a session for its checks (again: what it drafted before is dropped). */
export function asked(projectId, surfaceId, { line = ASK_LINE, at = new Date().toISOString() } = {}) {
  load().drafts[surfaceId] = { projectId, surfaceId, askedAt: at, line, answeredAt: null, outcome: null, checks: [] };
  save();
  return view(surfaceId);
}

/**
 * The words a session sent, cleaned: its outcome on one line, its checks one
 * line each, empty ones dropped. Throws with a status on what cannot be kept.
 */
export function clean({ outcome, checks } = {}) {
  const fail = (m) => { const e = new Error(m); e.status = 400; throw e; };
  const list = (Array.isArray(checks) ? checks : []).map((c) => oneLine(String(c ?? '')).slice(0, MAX_TEXT)).filter(Boolean);
  if (!list.length) fail('Send at least one check: ravenry checks --outcome "..." "check 1" "check 2".');
  if (list.length > MAX_CHECKS) fail(`${MAX_CHECKS} checks at most; 3 to 6 is the aim.`);
  const o = oneLine(String(outcome ?? '')).slice(0, MAX_TEXT);
  return { outcome: o || null, checks: list };
}

/** The session's answer, for the draft it was asked for. Null when it was not asked (or the person stopped asking). */
export function answered(surfaceId, words, at = new Date().toISOString()) {
  const r = load().drafts[surfaceId];
  if (!r) return null;
  const c = clean(words);
  Object.assign(r, { answeredAt: at, outcome: c.outcome, checks: c.checks });
  save();
  return view(surfaceId);
}

/** Stop asking, or forget a draft (set, or its session gone). True when there was one. */
export function drop(surfaceId) {
  const d = load();
  if (!d.drafts[surfaceId]) return false;
  delete d.drafts[surfaceId];
  save();
  return true;
}

/** A session's draft as the Desk carries it on its row, or null. */
export function view(surfaceId) {
  const r = load().drafts[surfaceId];
  if (!r) return null;
  return { askedAt: r.askedAt, line: r.line, answeredAt: r.answeredAt || null, outcome: r.outcome || null, checks: Array.isArray(r.checks) ? r.checks.slice() : [] };
}

/** The sessions asked (their surfaces), for the route that takes an answer. */
export function surfaces() { return Object.keys(load().drafts); }

/** Forget the drafts of sessions no longer live on the Desk (`keep(surfaceId)` false). */
export function prune(keep) {
  const d = load();
  let n = 0;
  for (const sf of Object.keys(d.drafts)) if (!keep(sf)) { delete d.drafts[sf]; n++; }
  if (n) save();
  return n;
}

// For tests.
export function _reset() { data = null; }
