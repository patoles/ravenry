// Work on a machine that is away (docs/REMOTE.md, F4, the asleep picture A):
// a machine asleep or not answering is a state of the work there, said on its
// Desk row, its panel's head and the end of its chat, never a frozen row in
// Moving. What the hub knows is kept here:
//   - each session's last Now line while its machine answered, so the row
//     says "Last seen: <it>" once the machine is gone;
//   - Wait: the sessions whose machine the person waits for (an alert when
//     it is back), until it is back;
//   - the words the person sent meanwhile, in order, with the files added to
//     them (held in the hub's copy of the .inbox there, index.mjs
//     holdForInbox), each sent once the machine is back ("Waits for devbox,
//     goes when it is back").
// Waits and words are kept in <RAVENRY_HOME>/away-work.json (mode 0600): a
// hub restarted while the machine sleeps still sends them. Nothing is sent
// from here; the hub's tick does that (index.mjs, awayTick).

import fs from 'node:fs';
import path from 'node:path';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';

export const FILE = path.join(RAVENRY_HOME, 'away-work.json');
/** At most this many messages wait for one session. */
export const MAX_WAITING = 20;

let data = null;
// Each session's last Now line while its machine answered: key -> { text, at }.
const lastNow = new Map();

function load() {
  if (data) return data;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    data = { waits: j.waits && typeof j.waits === 'object' ? j.waits : {}, words: j.words && typeof j.words === 'object' ? j.words : {} };
  } catch { data = { waits: {}, words: {} }; }
  return data;
}

function save() {
  const d = load();
  try {
    assertDataWrite(FILE);
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, waits: d.waits, words: d.words }, null, 2) + '\n', { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('away work:', e.message); }
}

/**
 * After the Desk's rows are built: a row whose machine answers keeps its Now
 * line as the last seen one; a row whose machine is away gets the rest of its
 * state: { machine, how, since, lastNow, waiting, queued }. Returns the rows
 * whose machine is back since the last look (each once): { key, machine,
 * project, projectName, since (when it went), waited (Wait was on) }, for
 * Updates' line and, when waited for, the alert.
 */
const awaySince = new Map(); // key -> when its machine went (rows seen away)
export function note(rows, now = Date.now()) {
  const d = load();
  const back = [];
  for (const r of rows || []) {
    if (!r || !r.machine) continue;
    if (!r.away) {
      if (r.now) lastNow.set(r.key, { text: r.now, at: now });
      const waited = !!d.waits[r.key];
      if (awaySince.has(r.key) || waited) back.push({ key: r.key, machine: r.machine, project: r.project, projectName: r.projectName, since: awaySince.get(r.key) || (waited && d.waits[r.key].since) || null, waited });
      awaySince.delete(r.key);
      if (waited) delete d.waits[r.key];
      continue;
    }
    awaySince.set(r.key, r.away.since || null);
    const seen = lastNow.get(r.key);
    r.away = { ...r.away, lastNow: (seen && seen.text) || r.now || null, waiting: !!d.waits[r.key], queued: (d.words[r.key] || []).length };
  }
  if (back.some((b) => b.waited)) save();
  return back;
}

/** Wait (on) or stop waiting (off) for a session's machine to be back. */
export function wait(key, on, { machine = null, since = null } = {}) {
  const d = load();
  if (on) d.waits[key] = { machine, since, at: new Date().toISOString() };
  else delete d.waits[key];
  save();
  return !!d.waits[key];
}

/** Whether the person waits for a session's machine. */
export const waiting = (key) => !!load().waits[key];

/** Words for a session that wait for its machine: kept in order. Throws with a status when too many wait. */
export function queue(key, { text, paths = [], by = null, machine = null }) {
  const d = load();
  const list = d.words[key] || (d.words[key] = []);
  if (list.length >= MAX_WAITING) { const e = new Error(`${MAX_WAITING} messages wait for it already; send more once ${machine || 'its machine'} is back.`); e.status = 409; throw e; }
  const item = { text, paths: paths || [], by, machine, at: new Date().toISOString() };
  list.push(item);
  save();
  return item;
}

/** The words waiting for a session ({ text, paths, at }), oldest first; `paths`: the files held with them. */
export function queued(key) { return (load().words[key] || []).map((x) => ({ text: x.text, paths: x.paths || [], at: x.at })); }

/** The sessions with words waiting. */
export function queuedKeys() { return Object.keys(load().words).filter((k) => (load().words[k] || []).length); }

/** The oldest word waiting for a session, taken off once `sent` (true) or dropped. */
export function first(key) { const l = load().words[key]; return l && l.length ? l[0] : null; }
export function shift(key) {
  const d = load();
  const l = d.words[key];
  if (!l || !l.length) return null;
  const x = l.shift();
  if (!l.length) delete d.words[key];
  save();
  return x;
}

/**
 * Forget what waits for sessions no longer on the Desk: `keep(key, machine)` false. The caller keeps every key of a
 * machine still away (a hub started while it sleeps lists none of its sessions yet). Returns the words dropped.
 */
export function prune(keep) {
  const d = load();
  let n = 0;
  const dropped = [];
  for (const k of Object.keys(d.waits)) if (!keep(k, d.waits[k].machine || null)) { delete d.waits[k]; n++; }
  for (const k of Object.keys(d.words)) {
    const l = d.words[k] || [];
    if (keep(k, (l[0] && l[0].machine) || null)) continue;
    dropped.push(...l.map((x) => ({ key: k, ...x })));
    delete d.words[k];
    n++;
  }
  for (const k of lastNow.keys()) if (!keep(k, null)) lastNow.delete(k);
  for (const k of awaySince.keys()) if (!keep(k, null)) awaySince.delete(k);
  if (n) save();
  return dropped;
}

// For tests.
export function _reset() { data = null; lastNow.clear(); awaySince.clear(); }
