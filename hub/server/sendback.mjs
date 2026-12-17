// Back to the worker (docs/CHECKER.md, phase 2 step 5): a failed check goes
// back to the session that did the work, without the person, up to ROUNDS
// rounds; after that it is the person's call on the Desk.
//
// A failure is a frozen check whose latest proof record says failed: the
// checker's verdict (a run the hub started, or a pane the person named its
// checker), or the person's Not right on it. Each one is known by its
// record and the person's word on it (`fid`), so the same failure is never
// sent twice, and a new run's record is a new failure.
//
// With the setting "Checker" on (the person's decision of 2026-11-29: "A
// failed check goes back to the worker automatically up to 2 rounds, then
// it is the person's call"), each tick:
// - a failure said since the checker was turned on, not sent yet, goes back
//   as a round: one line typed into the work's own worker session (the
//   check, what the checker saw, the proof's ref and `ravenry proof show`
//   to read it whole), through the composer's way in, which waits like
//   typed input while it works and never mixes in the person's draft. Only
//   the session the piece of work runs in: never its checker, never another
//   session (index.mjs tellWorker checks it again);
// - the worker fixes it, commits and says done (its checks ticked, its
//   session at rest, a new commit): the checker runs every check again
//   (checker.mjs, as for any piece of work that turned ready);
// - a new failure once ROUNDS rounds were sent is not typed: it waits for
//   the person (a call in Your calls, on the Mac and the phone): Send back
//   again (with a note), Drop this check (the person changes what was
//   frozen, recorded in plan-gates.json), or Not a real failure (the
//   person's word on the record, its verdict and history kept). Accept as
//   it is is never offered: only proven work is accepted.
// - the person's Not right is sent at once, as a round of the person's, even
//   past the automatic rounds: the person said it.
// - once no check fails (proven again, dropped, or said not a real
//   failure), the rounds end: a later failure starts at round 1.
//
// With the checker off, nothing is typed by itself: the person's Not right
// is recorded and shown as before, and goes back only when the person
// presses Send it back (act 'send').
//
// Kept in <RAVENRY_HOME>/proofs/<work>/back.json (mode 0600): the rounds,
// oldest first, each with its series (the run of rounds since no check
// failed), who sent it, the failures it carried, the line typed, when it
// was typed or why not, and the person's notes; the failures that wait for
// the person (`calls`, with when they were first seen).

import fs from 'node:fs';
import path from 'node:path';
import { assertDataWrite } from './home.mjs';
import * as proofs from './proofs.mjs';

/** The automatic rounds before a failure is the person's call (the person's decision). */
export const ROUNDS = 2;
const RETRY_MS = 15000;
const TRIES = 40;

const nowIso = () => new Date().toISOString();
const words = (x, max = 1000) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, max);
const validWork = (w) => /^w[0-9a-f]{6,40}$/.test(String(w || ''));
function fail(status, message) { const e = new Error(message); e.status = status; return e; }

// ------------------------------------------------------------ the store

const cache = new Map();
const fileOf = (work) => path.join(proofs.DIR, work, 'back.json');

function load(work) {
  if (cache.has(work)) return cache.get(work);
  let d = { series: 1, rounds: [], calls: {} };
  if (validWork(work)) {
    try {
      const j = JSON.parse(fs.readFileSync(fileOf(work), 'utf8'));
      d = { series: Number(j.series) || 1, rounds: Array.isArray(j.rounds) ? j.rounds : [], calls: j.calls && typeof j.calls === 'object' ? j.calls : {} };
    } catch { /* none yet */ }
  }
  cache.set(work, d);
  return d;
}

function save(work) {
  if (!validWork(work)) return;
  const d = load(work);
  const f = fileOf(work);
  try {
    assertDataWrite(f);
    fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
    const tmp = f + '.tmp';
    // The newest 100 rounds are kept.
    if (d.rounds.length > 100) d.rounds = d.rounds.slice(-100);
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, work, series: d.series, rounds: d.rounds, calls: d.calls }, null, 2) + '\n', { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, f);
  } catch (e) { console.error('sendback:', e.message); }
}

/** Every round of a piece of work, oldest first (a copy). */
export const rounds = (work) => load(work).rounds.map((r) => ({ ...r }));

// ------------------------------------------------------------ what fails

/**
 * The failures of a piece of work, from its checks as works.finish gives
 * them (each frozen check with its latest record's view, `proof`): every
 * frozen check, not dropped, whose record says failed (the checker's
 * verdict, or the person's Not right). [{ key, text, n, proof, kind, reason,
 * by ('checker' | 'person'), at, fid }]
 */
export function failuresOf(w) {
  const cs = (w && w.checks || []).filter((c) => c.frozen !== false);
  const out = [];
  cs.forEach((c, i) => {
    const p = c.proof;
    if (!p || c.state === 'dropped' || c.state === 'removed' || p.verdict !== 'failed') return;
    const mine = !!(p.person && p.person.verdict === 'failed');
    out.push({
      key: c.key, text: c.text, n: i + 1, proof: p.id, kind: p.kind,
      reason: mine ? p.person.note || 'the person says it is not right' : (p.checker && p.checker.reason) || p.reason || 'it failed',
      by: mine ? 'person' : 'checker', at: mine ? p.person.at : p.checkedAt || p.at, fid: `${p.id}:${mine ? p.person.at : ''}`,
    });
  });
  return out;
}

const seriesOf = (d) => d.rounds.filter((r) => r.series === d.series);
const covered = (d, fid) => seriesOf(d).some((r) => (r.checks || []).some((c) => c.fid === fid));

// ------------------------------------------------------------ the line typed

const q = (s) => `"${words(s, 300).replace(/"/g, "'")}"`;
const showOf = (id) => `ravenry proof show ${id}`;

/**
 * The line typed into the worker for a round: each failed check, what the
 * checker saw (or the person's note), its proof and how to read it whole;
 * then what to do. One line: the composer types it as one message.
 */
export function lineOf(failures, { n = 1, by = 'checker', note = null } = {}) {
  const one = failures.length === 1;
  const each = failures.map((f) => `${q(f.text)}: ${words(f.reason, 600)} (proof ${f.proof}: ${showOf(f.proof)})`);
  const head = by === 'person'
    ? (failures.every((f) => f.by === 'person') ? `The person says ${one ? 'this check is' : `${failures.length} checks are`} not right` : `The person sends ${one ? 'this failed check' : `${failures.length} failed checks`} back to you`)
    : `The checker failed ${one ? 'a done-when check' : `${failures.length} done-when checks`}`;
  const said = note ? ` The person adds: ${words(note, 800)}.` : '';
  const round = by === 'person' && n > ROUNDS ? `Round ${n}, sent by the person.` : `Round ${n} of ${ROUNDS}.`;
  return `${head}: ${each.join('; ')}.${said} Fix ${one ? 'it' : 'them'}, commit, and say done: the checker then runs every check again. ${round}`;
}

/** The line for a note the person adds to a round. */
export const noteLine = (f, note) => `A note from the person on the failed check ${q(f.text)}: ${words(note, 800)}`;
/** The line when the person drops a check the worker was sent. */
export const dropLine = (text) => `The person dropped the done-when check ${q(text)}: it no longer counts, so leave it.`;
/** The line when the person says a failure the worker was sent is not a real one. */
export const realLine = (text) => `The person says the failure of ${q(text)} is not a real failure: leave it as it is.`;

// ------------------------------------------------------------ a round

let deps = { tell: async () => ({ ok: false, error: 'not wired' }), headOf: () => null, onChange: () => {} };

// A round or a note on its first try, while the hub types it: neither typed nor kept yet, so the Desk does not show it
// until that try ends (viewOf). Shown in between, a note the worker got a moment later read "typed once its prompt is
// free" on the phone, and a new round "not typed into its worker yet" with no reason. In memory only: one left by a
// hub that stopped mid-try shows as not typed, and the tick tries it again.
const firstTry = new WeakSet();
async function tryFirst(x, go) {
  const first = !x.tries;
  if (first) firstTry.add(x);
  try { return await go(); } finally { if (first) firstTry.delete(x); }
}
/** The hub's ways in: tell(workId, text) -> { ok, surfaceId, delivered, error }, headOf(w), onChange(). */
export function init(d) { deps = { ...deps, ...d }; }

const deliver = (w, r) => tryFirst(r, () => deliverNow(w, r));
async function deliverNow(w, r) {
  r.tries = (r.tries || 0) + 1;
  r.triedAt = nowIso();
  let res;
  try { res = await deps.tell(w.id, r.line); } catch (e) { res = { ok: false, error: e.message }; }
  if (res && res.ok) {
    r.typed = { at: nowIso(), surfaceId: res.surfaceId || null, delivered: res.delivered || null };
    r.error = null;
    console.log(`sendback: "${w.title}" in ${w.projectName}: round ${r.n} typed into its worker ${res.surfaceId || ''} (${res.delivered || 'now'})`);
  } else {
    r.error = words((res && res.error) || 'its worker could not be reached', 300);
    if (r.tries === 1) console.log(`sendback: "${w.title}" in ${w.projectName}: round ${r.n} not typed yet: ${r.error}`);
  }
  return r;
}

/** A new round: the failures sent back, typed into the worker now. */
async function send(w, fails, { by, note = null, how = 'auto' }) {
  const d = load(w.id);
  const n = seriesOf(d).length + 1;
  const r = {
    n, series: d.series, at: nowIso(), by, how, note: note ? words(note, 1000) : null, commit: deps.headOf(w) || null,
    checks: fails.map((f) => ({ key: f.key, text: f.text, proof: f.proof, reason: words(f.reason, 600), by: f.by, fid: f.fid })),
    line: lineOf(fails, { n, by, note }), typed: null, error: null, tries: 0, notes: [],
  };
  d.rounds.push(r);
  save(w.id);
  await deliver(w, r);
  // The person's call on these failures ends once the round's first try did (the call stays on the Desk till then).
  for (const f of fails) delete d.calls[f.fid];
  save(w.id);
  deps.onChange();
  return r;
}

// ------------------------------------------------------------ each tick

let busy = false;

/**
 * Each tick, after works.finish: `works` the pieces of work as the board
 * shows them, `on` the Checker setting, `onSince` when it was last turned
 * on (a failure said before it is not sent by itself).
 */
export async function tick(works, { on = false, onSince = null, now = Date.now() } = {}) {
  if (busy) return;
  busy = true;
  try { for (const w of works || []) await tickOne(w, { on, onSince, now }); } catch (e) { console.error('sendback:', e.message); } finally { busy = false; }
}

async function tickOne(w, { on, onSince, now }) {
  if (!w || !validWork(w.id) || w.state === 'accepted') return;
  const fails = failuresOf(w);
  const d = load(w.id);
  const ser = seriesOf(d);
  // Nothing fails: the rounds end (a later failure starts at round 1).
  if (!fails.length) {
    if (ser.length || Object.keys(d.calls).length) {
      d.series += 1; d.calls = {};
      save(w.id);
      console.log(`sendback: "${w.title}" in ${w.projectName}: no check fails now, its rounds end`);
    }
    return;
  }
  // A call left for a failure that is gone.
  for (const fid of Object.keys(d.calls)) if (!fails.some((f) => f.fid === fid)) { delete d.calls[fid]; save(w.id); }
  // The latest round not typed yet, or a note of the person's on it: again, now and then.
  const last = ser[ser.length - 1];
  if (last && !last.typed && (last.tries || 0) < TRIES && now - Date.parse(last.triedAt || last.at) >= RETRY_MS) { await deliver(w, last); save(w.id); deps.onChange(); }
  for (const x of last && last.typed ? last.notes || [] : []) {
    if (x.typed || (x.tries || 1) >= TRIES || now - Date.parse(x.triedAt || x.at) < RETRY_MS) continue;
    await typeNote(w, x);
    save(w.id);
    deps.onChange();
  }
  // Off, nothing goes back by itself.
  if (!on) return;
  const since = onSince ? Date.parse(onSince) : 0;
  const fresh = fails.filter((f) => !covered(d, f.fid) && !d.calls[f.fid] && (!since || (Date.parse(f.at || '') || 0) >= since - 1000));
  if (!fresh.length) return;
  // The person's Not right goes at once, even while a run is under way: the person said it.
  const person = fresh.filter((f) => f.by === 'person');
  if (person.length) { await send(w, person, { by: 'person', how: 'not-right' }); return; }
  // A run under way decides next.
  if (w.state === 'checking' || (w.checker && (w.checker.state === 'queued' || w.checker.state === 'running'))) return;
  if (ser.length < ROUNDS) { await send(w, fresh, { by: 'checker' }); return; }
  // Past the automatic rounds: the person's call.
  for (const f of fresh) d.calls[f.fid] = nowIso();
  save(w.id);
  console.log(`sendback: "${w.title}" in ${w.projectName}: ${fresh.length} check${fresh.length === 1 ? '' : 's'} failed after ${ROUNDS} rounds, the person's call`);
  deps.onChange();
}

// ------------------------------------------------------------ the person's answers

/**
 * The person sends a failed check back (Send back again after the rounds,
 * or Send it back with the checker off): a round of the person's, with
 * their note. `w` as the board shows it, `key` the check.
 */
export async function sendAgain(w, key, { note = null } = {}) {
  const f = failuresOf(w).find((x) => x.key === key);
  if (!f) throw fail(409, 'That check has not failed, so there is nothing to send back.');
  return send(w, [f], { by: 'person', note, how: 'again' });
}

/** The person adds a note to the round that carries a check: typed into the worker, now or once its prompt is free. */
export async function addNote(w, key, note) {
  const n = words(note, 1000);
  if (!n) throw fail(400, 'Type the note first.');
  const d = load(w.id);
  const r = [...seriesOf(d)].reverse().find((x) => (x.checks || []).some((c) => c.key === key));
  if (!r) throw fail(409, 'That check has not been sent back to its worker.');
  const f = r.checks.find((c) => c.key === key);
  const entry = { at: nowIso(), key, note: n, line: noteLine(f, n), typed: false, error: null, tries: 0 };
  (r.notes = r.notes || []).push(entry);
  await typeNote(w, entry);
  save(w.id);
  deps.onChange();
  return entry;
}

// A line of the person's into the worker (a note, the word that a check is
// dropped or not a real failure): typed now, or kept and typed again later
// (its prompt holds the person's draft, a dialog is open).
const typeNote = (w, x) => tryFirst(x, () => typeNoteNow(w, x));
async function typeNoteNow(w, x) {
  x.tries = (x.tries || 0) + 1;
  x.triedAt = nowIso();
  let res;
  try { res = await deps.tell(w.id, x.line); } catch (e) { res = { ok: false, error: e.message }; }
  x.typed = !!(res && res.ok);
  x.error = x.typed ? null : words((res && res.error) || 'its worker could not be reached', 300);
  if (x.typed) x.typedAt = nowIso();
  return x.typed;
}

/**
 * After the person dropped a check or said its failure is not a real one:
 * the worker that was sent it is told so in one line (it may still be
 * fixing it). Returns whether a line was typed (false when it was never sent).
 */
export async function tellResolved(w, key, line) {
  const d = load(w.id);
  const r = [...seriesOf(d)].reverse().find((x) => (x.checks || []).some((c) => c.key === key));
  if (!r) return false;
  const x = { at: nowIso(), key, note: null, line, typed: false, error: null, tries: 0 };
  (r.notes = r.notes || []).push(x);
  await typeNote(w, x);
  save(w.id);
  return x.typed;
}

// ------------------------------------------------------------ as the Desk shows it

/**
 * A piece of work's rounds as the Desk draws them, from its checks as
 * finish gives them, or null when none are on: { round (the latest round's
 * number), of (ROUNDS), at, by, typed, typedAt, error, failed (checks that
 * fail now), open (a failure sent back still fails), checks (the keys of
 * the latest round), byCheck ({ key: { round, at, by, typed, error, notes } }),
 * calls ([{ check, text, n, proof, reason, at, rounds }]) }.
 */
export function viewOf(workId, checks) {
  if (!validWork(workId)) return null;
  const d = load(workId);
  const fails = failuresOf({ checks });
  // Once no check fails the rounds end (tickOne starts a new series): said at once, not one tick later, when the
  // board's first state after the last failure went (ready) still showed the rounds.
  if (!fails.length) return null;
  // A round on its first try is not shown yet (firstTry): the Desk keeps what it showed until the try ends.
  const ser = seriesOf(d).filter((r) => !firstTry.has(r));
  const shown = (fid) => ser.some((r) => (r.checks || []).some((c) => c.fid === fid));
  const calls = fails.filter((f) => d.calls[f.fid] && !shown(f.fid)).map((f) => ({ check: f.key, text: f.text, n: f.n, proof: f.proof, reason: f.reason, at: d.calls[f.fid], rounds: ser.length }));
  if (!ser.length && !calls.length) return null;
  const last = ser[ser.length - 1] || null;
  const byCheck = {};
  for (const r of ser) for (const c of r.checks || []) byCheck[c.key] = { round: r.n, at: r.at, by: r.by, typed: !!r.typed, typedAt: r.typed ? r.typed.at : null, error: r.typed ? null : r.error || null, notes: (r.notes || []).filter((x) => x.key === c.key && x.note && !firstTry.has(x)).map((x) => ({ at: x.at, note: x.note, typed: x.typed })) };
  const open = fails.some((f) => shown(f.fid));
  return {
    round: last ? last.n : 0, of: ROUNDS, at: last ? last.at : null, by: last ? last.by : null,
    typed: !!(last && last.typed), typedAt: last && last.typed ? last.typed.at : null, error: last && !last.typed ? last.error || null : null,
    commit: last && last.commit ? last.commit.slice(0, 7) : null,
    failed: fails.length, open, checks: last ? (last.checks || []).map((c) => c.key) : [], byCheck, calls,
  };
}

// For tests.
export function _reset() { cache.clear(); busy = false; }
