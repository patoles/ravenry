// The calls the person has seen and left unanswered (the seen-cards picture
// B, 2026-12-01, the maintainer: "after opening a first time a card but
// closing it without making a choice should display it in a collapsed
// version so it doesn't take all the space until the user actually answers
// it"). One record for every client: a card read on the phone folds on the
// Mac too, and the other way round. The hub only keeps what a client said;
// when a card counts as seen and when it folds are the clients' (the phone's
// public/desk-view.js and app.js, the Mac's DeskSeen.swift).
//
// A call is named by the Desk's key (public/desk-view.js deskModel): `cp:<id>`
// a checkpoint, `gate:<work>` a plan's gate, `s:<project>/<surface>` a
// session that needs the person, `hand:<work>:<i>` a check by hand,
// `back:<work>:<i>` a failure after its worker's rounds. Its mark is what
// the call says now (desk-view.js seenMark): a card that changes (another
// question of the same worker, a new step) has another mark, so it counts
// as new again. Sent in the state as `deskSeen`: { <key>: <mark> }.
//
//   POST /api/desk/seen  { key, mark, device? }   (the person's only, server/person.mjs)
//
// Kept in RAVENRY_HOME/seen.json; a record whose call is gone (answered,
// ended) is dropped after a while.

import fs from 'node:fs';
import path from 'node:path';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';

export const FILE = path.join(RAVENRY_HOME, 'seen.json');
const KEY = /^(cp|gate|s|hand|back):[^\s]{1,400}$/;
const DEVICE = /^[a-z][a-z0-9-]{0,31}$/;
const MAX = 400;
/** A record whose call is no longer listed is kept this long (a state a moment old may not list a call just made). */
export const GONE_MS = 10 * 60000;

let seen; // Map key -> { mark, at, device }

function load() {
  if (seen) return;
  seen = new Map();
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const [k, v] of Object.entries((j && j.seen) || {})) if (KEY.test(k) && v && typeof v.mark === 'string' && Number.isFinite(Date.parse(v.at))) seen.set(k, { mark: v.mark, at: v.at, device: typeof v.device === 'string' ? v.device : null });
  } catch { /* none yet */ }
}

function save() {
  try {
    assertDataWrite(FILE);
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ seen: Object.fromEntries(seen) }) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('seen:', e.message); }
}

/**
 * A client says the person saw a call and has not answered it. `body`:
 * { key, mark, device? }. Returns { ok, changed } or { ok: false, status, error }.
 */
export function noteSeen(body, now = Date.now()) {
  load();
  const b = body && typeof body === 'object' ? body : {};
  if (typeof b.key !== 'string' || !KEY.test(b.key) || typeof b.mark !== 'string' || b.mark.length > 2000) return { ok: false, status: 400, error: 'Send { key, mark, device? }.' };
  const had = seen.get(b.key);
  if (had && had.mark === b.mark) return { ok: true, changed: false };
  seen.set(b.key, { mark: b.mark, at: new Date(now).toISOString(), device: typeof b.device === 'string' && DEVICE.test(b.device) ? b.device : null });
  // The oldest go first past MAX.
  if (seen.size > MAX) for (const k of [...seen.keys()].slice(0, seen.size - MAX)) seen.delete(k);
  save();
  return { ok: true, changed: true };
}

/**
 * The state's `deskSeen`: { key: mark } of the calls still listed. `live(key)`
 * says whether the Desk lists that call now; a record of one it no longer
 * lists goes once it is GONE_MS old.
 */
export function view(live = () => true, now = Date.now()) {
  load();
  const out = {};
  let dropped = false;
  for (const [k, v] of seen) {
    if (live(k)) { out[k] = v.mark; continue; }
    if (now - Date.parse(v.at) > GONE_MS) { seen.delete(k); dropped = true; }
  }
  if (dropped) save();
  return out;
}

/**
 * Whether the Desk lists a call now, from the state the hub just made:
 * its open checkpoints, its pieces of work (their gates, their checks by
 * hand and failures), its sessions that need the person.
 */
export function liveKeys({ checkpoints = [], works = [], desk = null } = {}) {
  const keys = new Set();
  for (const c of checkpoints || []) if (c && c.state === 'open' && c.id) keys.add(`cp:${c.id}`);
  const workIds = new Set();
  for (const w of works || []) { if (!w || !w.id) continue; workIds.add(w.id); if (w.gate) keys.add(`gate:${w.id}`); }
  for (const r of (desk && desk.sessions) || []) if (r && r.key && ['calls', 'draft', 'back'].includes(r.group)) keys.add(`s:${r.key}`);
  return (k) => keys.has(k) || (/^(hand|back):/.test(k) && workIds.has(k.slice(k.indexOf(':') + 1).replace(/:\d+$/, '')));
}

// For tests.
export function _reset() { seen = undefined; }
