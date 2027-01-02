// Which project each session was started for.
//
// Two projects can share a folder, and a session's folder is then no answer
// to whose it is: until 2026-12-22 one started for the second project showed
// under the first (the folder rule takes the first listed). So every start
// that names its project is kept here, by the tab it opened (terminal.mjs
// openTab, ravenryd.mjs openTab), and the session seen in that tab takes the
// tab's project (bind, every tick). index.mjs eventOwner asks it between
// projects of one folder, and for a session in no project's folder (a copy of
// one on another disk, its conversation continued from Ravenry). A session
// nobody started for a project, and one that went to work in another
// project's folder, keep the folder rule.
//
// <RAVENRY_HOME>/session-projects.json:
//   { "version": 1,
//     "tabs":     { "<surface id>": { "project": "<id>", "at": ISO } },
//     "sessions": { "<session id>": { "project": "<id>", "at": ISO } } }
//
// By session id too, so it stays the project's in another tab (a hub or a Mac
// started again, Reopen, Continue). A later start of the same session for
// another project wins (its `at` is newer).
//
// Node built-ins only: the hand-off's Stop hook reads it (handoffstop.mjs).

import fs from 'node:fs';
import path from 'node:path';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';

export const FILE = path.join(RAVENRY_HOME, 'session-projects.json');
// The newest kept, of each.
export const KEEP = 2000;

let data = null;
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});

function read() {
  let j = null;
  try { j = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* none yet */ }
  return { tabs: new Map(Object.entries(obj(j && j.tabs))), sessions: new Map(Object.entries(obj(j && j.sessions))) };
}
const load = () => (data ||= read());

const newest = (m) => [...m].sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, KEEP);
function save() {
  // A session's owner is not worth failing its start: said in the log.
  try {
    assertDataWrite(FILE);
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = `${FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, tabs: Object.fromEntries(newest(data.tabs)), sessions: Object.fromEntries(newest(data.sessions)) }, null, 1) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('session projects: not saved:', e.message); }
}

/** A tab opened for a project's session. */
export function record(surfaceId, projectId) {
  if (!surfaceId || !projectId) return;
  load().tabs.set(String(surfaceId), { project: String(projectId), at: new Date().toISOString() });
  save();
}

/** The sessions seen now, [[sessionId, surfaceId]]: each takes its tab's project. True when one did. */
export function bind(pairs) {
  const d = load();
  let n = 0;
  for (const [sid, surfaceId] of pairs) {
    const t = sid && surfaceId ? d.tabs.get(surfaceId) : null;
    if (!t) continue;
    const s = d.sessions.get(sid);
    if (s && String(s.at) >= String(t.at)) continue;
    d.sessions.set(sid, { project: t.project, at: t.at });
    n++;
  }
  if (n) save();
  return n > 0;
}

/** The project a session was started for, by its id, else by its tab; null when nobody started it for one. */
export function projectOf(sessionId, surfaceId = null) {
  const d = load();
  const s = (sessionId && d.sessions.get(sessionId)) || (surfaceId && d.tabs.get(surfaceId)) || null;
  return s ? s.project : null;
}
