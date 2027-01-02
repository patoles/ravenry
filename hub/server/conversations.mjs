// "Pick up where you left off": the person's past conversations with Claude
// Code and Codex on this Mac, every project together, newest first, and the
// project folders found in them for the first launch.
//
//   GET /api/conversations         list()      (the routes: index.mjs)
//   GET /api/setup/projects        projects()
//
// The history is read by a process of its own (server/conversationscan.mjs),
// never here: this module keeps its rows, one small record per conversation,
// by file, size and time, so a second reading reads only what changed. A
// request never waits for a reading once there is a list: it answers what is
// known and starts one when the last is older than FRESH_MS (`reading: true`
// says one runs, so the client asks again). The first one ever waits up to
// FIRST_MS for it.
//
// Left out: what Ravenry or another program started (print mode, its own
// folders), subagents, and conversations with no message of the person's.
//
// A git worktree belongs to the project it is a copy of, wherever it is.

import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { breatheLow as breathe } from './slice.mjs';
import { looker, readOne } from './conversationscan.mjs';

const SCAN = path.join(path.dirname(fileURLToPath(import.meta.url)), 'conversationscan.mjs');
const FRESH_MS = 10 * 1000;
const FIRST_MS = 2500;
const SCAN_MS = 3 * 60 * 1000;
/** "Recent": moved in the last 14 days. */
export const RECENT_DAYS = 14;
const RECENT_MS = RECENT_DAYS * 24 * 3600 * 1000;
export const LIMIT = 50;
export const LIMIT_MAX = 500;
/** What each state says to the person. */
export const SAYS = { continue: 'Can be continued', open: 'Open in Ravenry', running: 'Still open in {where}', gone: 'Its folder is gone' };

/** The assistants whose history is read. */
export const KINDS = ['claude', 'codex'];

const under = (child, parent) => child === parent || child.startsWith(parent.endsWith('/') ? parent : parent + '/');

/** A folder's name as a project's: "garden-planner" is "Garden planner"; one with capitals or dots stays as it is. */
export function sayName(folder) {
  const b = path.basename(folder || '') || folder || '';
  if (/[A-Z.]/.test(b)) return b;
  const w = b.replace(/[-_]+/g, ' ').trim();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : b;
}

// Scratch and system folders, and the ones macOS asks for one by one: a
// conversation there is listed, its folder is never offered as a project.
const NOT_OFFERED = ['/tmp', '/private', '/var', '/usr', '/opt', '/etc', '/bin', '/System', '/Applications', '/Library'];
const NOT_OFFERED_HOME = ['Library', 'Pictures', 'Music', 'Movies', '.Trash'];
export function offered(folder, { home = os.homedir() } = {}) {
  const rel = under(folder, home) ? path.relative(home, folder) : null;
  if (rel != null) return !!rel && !rel.startsWith('.') && !NOT_OFFERED_HOME.includes(rel.split('/')[0]);
  return !NOT_OFFERED.some((d) => under(folder, d));
}

/**
 * The store. `deps`: claude and codex (the history folders), ravenryHome,
 * home, standing() (server/access.mjs), log(line).
 */
export function store({ claude, codex, ravenryHome, home = os.homedir(), standing = () => ({ guarded: [], allowed: [] }), log = () => {} }) {
  const rows = new Map(); // file -> row ({ ..., skip } for one left out)
  let folders = {}, copies = {}, names = {}, over = 0;
  let at = 0, running = null, child = null, error = null, allowedThen = '', stats = null, failedAt = 0;

  const job = () => {
    const known = {};
    const cwds = new Set();
    for (const r of rows.values()) { known[r.file] = [r.size, r.mtimeMs]; if (!r.skip) cwds.add(r.cwd); }
    const s = standing();
    allowedThen = s.allowed.join('\n');
    return { home, ravenryHome, claude, codex, ...s, known, folders: [...cwds] };
  };

  async function reading() {
    const c = spawn(process.execPath, ['--max-old-space-size=256', SCAN], { stdio: ['pipe', 'pipe', 'ignore'], cwd: '/', env: { PATH: process.env.PATH || '/usr/bin:/bin', HOME: home, ELECTRON_RUN_AS_NODE: '1' } });
    child = c;
    const died = new Promise((r) => { c.once('error', (e) => r(String(e.message || e))); c.once('close', (code) => r(code ? `it ended with ${code}` : null)); });
    // Behind everything the person does on this Mac.
    try { if (c.pid) os.setPriority(c.pid, 10); } catch { /* as it is */ }
    const late = setTimeout(() => { try { c.kill('SIGKILL'); } catch { /* gone */ } }, SCAN_MS);
    late.unref();
    let done = null;
    try {
      c.stdin.on('error', () => {});
      c.stdin.end(JSON.stringify(job()));
      let rest = '';
      c.stdout.setEncoding('utf8');
      for await (const d of c.stdout) {
        const lines = (rest + d).split('\n');
        rest = lines.pop();
        for (const l of lines) {
          const x = JSON.parse(l);
          if (x.row) rows.set(x.row.file, x.row);
          else if (x.gone) for (const f of x.gone) rows.delete(f);
          else if (x.done) done = x;
          await breathe();
        }
      }
      const why = await died;
      if (!done) throw new Error(why || 'it ended early');
      ({ folders, copies, names, over } = done);
      const first = !at;
      at = Date.now();
      error = null;
      stats = { files: done.files, read: done.read, over, bytes: done.bytes, ms: done.ms };
      if (first) log(`conversations: read ${done.files} in ${done.ms} ms (${Math.round(done.bytes / 1048576)} MB of their files)`);
    } catch (e) {
      error = String(e.message || e);
      // Not again at once: a history that cannot be read is no reason to keep trying.
      failedAt = Date.now();
      log(`conversations: the history was not read: ${error}`);
    } finally {
      clearTimeout(late);
      child = null;
      if (c.exitCode == null) { try { c.kill('SIGKILL'); } catch { /* gone */ } }
    }
  }

  /** Reads what changed, unless it just did. One reading at a time. */
  function refresh({ force = false } = {}) {
    if (running) return running;
    const s = standing();
    // A folder the person just allowed changes what is known of its projects.
    const stale = force || !at || Date.now() - at > FRESH_MS || s.allowed.join('\n') !== allowedThen;
    if (!stale || (!force && Date.now() - failedAt < FRESH_MS)) return Promise.resolve();
    running = reading().finally(() => { running = null; });
    return running;
  }
  /** For a request: at once when there is a list, else the first reading for a moment. */
  async function ready() {
    const r = refresh();
    if (at || !running) return;
    let t;
    await Promise.race([r, new Promise((ok) => { t = setTimeout(ok, FIRST_MS); })]);
    clearTimeout(t);
  }

  /** Every conversation kept, one per id (the file that moved last), newest first. */
  function all() {
    const by = new Map();
    for (const r of rows.values()) {
      if (r.skip || !r.id) continue;
      const f = folders[r.cwd];
      // Ravenry's own folders: its planner's, its checker's copies, Talk's.
      if (f ? f.ravenry : under(r.cwd, ravenryHome)) continue;
      const was = by.get(r.id);
      if (!was || Date.parse(r.at) > Date.parse(was.at)) by.set(r.id, r);
    }
    return [...by.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (a.id < b.id ? -1 : 1));
  }

  return {
    refresh, ready, all,
    placeOf: (cwd) => folders[cwd] || { there: null, real: cwd, root: null, main: null, copy: false },
    copiesOf: (main) => copies[main] || [],
    nameOf: (r) => r.custom || names[r.id] || r.ai || null,
    /** The row of one conversation, when the history read so far has it. */
    find: (id) => { let v = null; for (const r of rows.values()) if (!r.skip && r.id === id && (!v || Date.parse(r.at) > Date.parse(v.at))) v = r; return v; },
    /** Folders as they are on the disk now: folder -> { there, real, ... } (server/conversationscan.mjs looker). */
    look: (list) => { const see = looker({ home, ...standing() }); return new Map(list.map((f) => [f, see.look(f)])); },
    status: () => ({ ready: !!at, reading: !!running, over, error, stats }),
    /** One conversation's file read now, and its folder looked at now (its Continue): { row, place }, or null. */
    now(kind, file) {
      const row = readOne(kind, file);
      if (!row || !row.cwd) return null;
      const place = looker({ home, ...standing() }).look(row.cwd);
      // Gone from the disk: whose copy it was is what its repository last said.
      const was = folders[row.cwd];
      return { row, place: !place.main && was && was.main ? { ...place, root: was.root, main: was.main, copy: was.copy } : place };
    },
    stop() { if (child) { try { child.kill('SIGKILL'); } catch { /* gone */ } } },
  };
}

const EMPTY = /\b(brief|hand-?offs?|continu\w*|resum\w*|pick\w*|up|read\w*|sessions?|works?|working|from|the|an?|and|of|in|on|to|for|this|tasks?|projects?|next|steps?|start\w*|follow\w*|instructions?|files?|md|previous|new|fresh|where|it|left|off)\b/gi;
/** No word in it: a time, a number, the start of a link ("9:41: http", a name cut out of a message). */
export const noWords = (t) => !String(t || '').replace(/https?\b/gi, '').replace(/[^\p{L}]+/gu, '');
/** Says only that it goes on from a file or from another conversation ("BRIEF.md hand-off continuation"). */
export const namesNothing = (t) => noWords(t) || /\b(brief|hand-?off|continu\w*|resum\w*)/i.test(t) && !String(t).replace(EMPTY, ' ').replace(/[^\p{L}\p{N}]+/gu, '');
const cut = (t) => (t.length > 70 ? t.slice(0, 67).replace(/\s+\S*$/, '') + '...' : t);
const lineOf = (text, ok = () => true) => String(text || '').split('\n').map((l) => l.replace(/^[#>*\s-]+/, '').replace(/\s+/g, ' ').trim()).find((l) => l && ok(l)) || '';

/**
 * What a conversation is called: the name it was given, else its first words.
 * Where those say nothing of what it is about, the last thing said in it: the
 * person's words, or the first sentence of the reply.
 */
export function titleOf(st, row, { named = () => undefined, shown = (x) => x } = {}) {
  // One whose first message Ravenry typed is named after the work (server/sessiontopic.mjs).
  const own = named(row);
  if (own) return own;
  const given = st.nameOf(row);
  if (given && (row.custom || !namesNothing(given))) return given;
  const first = own === null ? '' : lineOf(row.prompt ? shown(row.prompt) : row.slash);
  if (first && !namesNothing(first)) return cut(first);
  const said = lineOf(row.lastBy === 'you' ? shown(row.last || '') : row.last, (l) => !namesNothing(l)).replace(/[*`]/g, '');
  return cut((/^.{12,70}?(?=[.!?](\s|$))/.exec(said) || [said])[0]) || given || first || 'Conversation';
}

/**
 * The project of each conversation. `projects`: the ones on the board here,
 * each { id, name, folder, real }; `started(id)`, `known(id)`: the project
 * one was started for, and the one the board shows it in; `kept`: the copies
 * Ravenry made ([{ folder, projectId }]); `broad(folder)`: too wide to be a
 * project (the home folder, ~/Documents).
 */
export function placer(st, { projects = [], started = () => null, known = () => null, kept = [], broad = () => false }) {
  const live = new Map(projects.map((p) => [p.id, p]));
  const near = [...projects].filter((p) => p.folder).sort((a, b) => b.folder.length - a.folder.length);
  const memo = new Map();
  const around = (...paths) => {
    for (const x of paths) {
      const p = x && near.find((q) => under(x, q.folder) || under(x, q.real));
      if (p) return near.filter((q) => q.real === p.real);
    }
    return [];
  };
  const byFolder = (cwd) => {
    if (memo.has(cwd)) return memo.get(cwd);
    const f = st.placeOf(cwd);
    const made = kept.find((w) => under(cwd, w.folder) || under(f.real, w.folder));
    // The same subfolder of the repository it is a copy of.
    const there = f.copy && f.main ? path.join(f.main, under(f.real, f.root) ? path.relative(f.root, f.real) : '') : null;
    const own = made && live.has(made.projectId) ? [live.get(made.projectId)] : around(cwd, f.real, there);
    // Not on the board: its repository, else the folder itself.
    const main = f.main && !broad(f.main) ? f.main : f.real;
    const v = { f, own, folder: broad(main) ? null : main };
    memo.set(cwd, v);
    return v;
  };
  return (row) => {
    const { f, own, folder } = byFolder(row.cwd);
    const s = started(row.id);
    // Between projects of one folder, the one it was started for; its folder wins over that otherwise.
    const p = live.get(known(row.id)) || own.find((x) => x.id === s) || own.find((x) => x.main) || own[0] || live.get(s) || null;
    return { place: f, project: p, folder: p ? p.folder : folder };
  };
}
