// The places macOS guards with a question to the person ("Allow Ravenry to access your photo library?") and no
// project needs: the Photos, Music and TV libraries, and the person's mail, messages, calendars, reminders, contacts,
// Safari, other apps' own folders and iCloud Drive. An assistant Ravenry starts by itself (the lead in Talk, the
// checker) never reads them: one search over the home folder walks into all of them, and macOS asks in Ravenry's
// name, since Ravenry started the process (2027-01-02, a search the lead ran). Documents, Desktop and Downloads stay
// open: projects live there. A project that lives inside a guarded place stays readable.
//
// Claude Code, OpenCode and Antigravity CLI run in Ravenry's sandbox-exec: seatbelt() gives its lines. Codex runs in
// its own sandbox, whose workspace-write reads the whole disk (measured, 0.166.0): codexArgs() gives it a permission
// profile with the same writes and these places closed (measured with `codex sandbox`: a find is refused there, the
// project read). Given beside sandbox_mode, the profile wins; a Codex that does not know profiles keeps sandbox_mode.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const IN_HOME = [
  'Music/Music', 'Music/iTunes', 'Movies/TV',
  'Library/Mail', 'Library/Messages', 'Library/Calendars', 'Library/Reminders', 'Library/Application Support/AddressBook',
  'Library/Safari', 'Library/Containers', 'Library/Group Containers', 'Library/Mobile Documents',
];
// A library is a folder with one of these endings, wherever it is kept (the Pictures folder, another disk).
const PACKAGES = ['photoslibrary', 'musiclibrary', 'tvlibrary'];

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const inside = (p, dir) => p === dir || p.startsWith(dir + path.sep);
const sb = (p) => `"${String(p).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** The guarded folders of a home folder. Named, never touched: not even asked whether they are there. */
export const places = (home = os.homedir()) => IN_HOME.map((x) => path.join(real(home), x));

/** The folders among `folders` that live inside a guarded place, each with the guarded folder around it. */
function within(folders, home) {
  const dirs = places(home);
  const pack = new RegExp(`^(.*?\\.(?:${PACKAGES.join('|')}))(?:/|$)`, 'i');
  const out = new Map();
  for (const f of folders || []) {
    if (typeof f !== 'string' || !path.isAbsolute(f)) continue;
    const p = real(f);
    const d = dirs.find((x) => inside(p, x)) || (pack.exec(p) || [])[1];
    if (d) out.set(p, d);
  }
  return [...out];
}

/** sandbox-exec's lines: reading the guarded places refused, the known project folders inside one allowed again. */
export function seatbelt({ projects = [], home = os.homedir() } = {}) {
  const keep = within(projects, home);
  // The folders on the way to such a project can be passed through, never listed.
  const way = new Set();
  for (const [p, d] of keep) for (let x = path.dirname(p); inside(x, d); x = path.dirname(x)) way.add(x);
  return [
    `(deny file-read* ${places(home).map((x) => `(subpath ${sb(x)})`).join(' ')} (regex #"\\.(${PACKAGES.join('|')})(/|$)"))`,
    keep.length ? `(allow file-read* ${keep.map(([p]) => `(subpath ${sb(p)})`).join(' ')})` : '',
    way.size ? `(allow file-read-metadata ${[...way].map((x) => `(literal ${sb(x)})`).join(' ')})` : '',
  ].filter(Boolean);
}

/** Codex's own sandbox with the same places closed: `writable` and the temp folders the only writes, the network on.
 * `reads`: a conversation that only reads (docs/TALKS.md): nothing writable, the network off. */
export function codexArgs({ writable = [], projects = [], home = os.homedir(), reads = false } = {}) {
  const fsys = reads ? { ':root': 'read' } : { ':root': 'read', ':tmpdir': 'write', ':slash_tmp': 'write' };
  for (const d of writable) fsys[d] = 'write';
  for (const d of places(home)) fsys[d] = 'deny';
  // Patterns, never a walk of the folders (measured: 90,000 folders in the home change nothing in its start).
  for (const top of [real(home), '/Volumes']) for (const x of PACKAGES) { fsys[`${top}/**/*.${x}`] = 'deny'; fsys[`${top}/**/*.${x}/**`] = 'deny'; }
  for (const [p] of within(projects, home)) if (!(p in fsys)) fsys[p] = 'read';
  const table = Object.entries(fsys).map(([k, v]) => `${JSON.stringify(k)}=${JSON.stringify(v)}`).join(',');
  return ['-c', 'default_permissions="ravenry"', '-c', `permissions.ravenry={filesystem={${table}},network={enabled=${!reads}}}`];
}
