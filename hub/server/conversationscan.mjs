// Reads the assistants' own history on this Mac into one small row per
// conversation, for "Pick up where you left off" (server/conversations.mjs).
//
// It runs as a process of its own, started by the hub for one reading and
// gone after it: a history holds thousands of files and gigabytes, and none
// of that is read, parsed or held in the hub. The hub writes it one JSON
// object on stdin:
//
//   { home, ravenryHome, claude: <projects folder>, codex: <CODEX_HOME>,
//     guarded: [<folder macOS asks for>], allowed: [<the ones it allowed>],
//     known: { <file>: [size, mtimeMs] }, folders: [<those of known>] }
//
// and it answers one JSON object per line: { row } for each file new or
// changed since `known`, { gone: [<file>] }, and last { done, folders,
// names, files, read, bytes, ms, over }.
//
// What it reads, and nothing else:
//   - the two history folders: each file's first 64 KB and last 64 KB (up to
//     512 KB and 1 MB when those hold no message), never a file whole;
//   - for each folder a conversation ran in: whether it is there, and its
//     repository's .git file or folder (look, below). A folder macOS guards
//     is not looked at unless the person allowed it already, so no
//     permission question can come from here. Never a folder's listing.
//
// Nothing is ever written. Node built-ins and pure modules only.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isCompactSummary } from './compaction.mjs';
import { isHubLine } from './nowline.mjs';
import { unwrapPastes } from './pasted.mjs';

/** The most conversations read, the newest files first (the rest are counted). */
export const MAX_FILES = 10000;
const KB = 1024;
const HEAD = [64 * KB, 512 * KB];
const TAIL = [64 * KB, 256 * KB, 1024 * KB];
const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CLAUDE_FILE = new RegExp(`^(${ID})\\.jsonl$`, 'i');
const CODEX_FILE = new RegExp(`^rollout-.*-(${ID})\\.jsonl$`, 'i');
const HAND_OFF = /\[(?:ravenry|mission-control) hand-off\]/;
const DEFERRED = 'Hand-off deferred: not at a clean point.';

// ------------------------------------------------------------ the two ends of a file

let bytesRead = 0;
function range(fd, start, len) {
  const buf = Buffer.allocUnsafe(len);
  const n = fs.readSync(fd, buf, 0, len, start);
  bytesRead += n;
  return n === len ? buf : buf.subarray(0, n);
}
// The whole lines of the file's first `n` bytes; the last one may be cut (`cut`).
function headLines(fd, size, n) {
  const len = Math.min(size, n);
  const lines = range(fd, 0, len).toString('utf8').split('\n');
  const cut = len < size ? lines.pop() : null;
  return { lines, cut, whole: len >= size };
}
function tailLines(fd, size, n) {
  const len = Math.min(size, n);
  const lines = range(fd, size - len, len).toString('utf8').split('\n');
  if (len < size) lines.shift();
  return { lines, whole: len >= size };
}
const parse = (l) => { try { const r = JSON.parse(l); return r && typeof r === 'object' ? r : null; } catch { return null; } };
const short = (s, n) => {
  const t = String(s || '').slice(0, n * 8).replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 3).replace(/\s+\S*$/, '') + '...' : t;
};
// A reply's Markdown as one line of words.
const words = (s, n) => short(String(s || '').slice(0, n * 20).replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/^#+\s*/gm, ''), n);
const LAST_MAX = 200;
const PROMPT_MAX = 400;

// ------------------------------------------------------------ Claude Code

/** The folder name Claude Code keeps a folder's conversations under. */
export const slugOf = (cwd) => String(cwd).replace(/[^A-Za-z0-9]/g, '-');
// A very long folder's name is cut there, with a mark after it.
const isSlugOf = (dir, cwd) => { const s = slugOf(cwd); const d = slugOf(dir); return d === s || (s.length > 190 && d.length > 190 && d.startsWith(s.slice(0, 190))); };

const textIn = (c) => (typeof c === 'string' ? unwrapPastes(c) : Array.isArray(c) ? c.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => unwrapPastes(b.text)).filter((t) => !/^\s*<(?:system-reminder|local-command)/.test(t)).join('\n') : '').replace(/\[Image #\d+\]/g, ' ').trim();

// What a record says: { you } the person's words, { slash } a command they
// gave the assistant, { it } the assistant's words, or null.
function claudeSays(r) {
  if (!r || r.isSidechain || r.isMeta) return null;
  if (r.type === 'assistant' && r.message && Array.isArray(r.message.content)) {
    if (r.message.model === '<synthetic>') return null;
    const t = r.message.content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n').trim();
    return { it: t.startsWith(DEFERRED) ? '' : t };
  }
  if (r.type !== 'user' || !r.message || isCompactSummary(r)) return null;
  const c = r.message.content;
  if (Array.isArray(c) && c.some((b) => b && b.type === 'tool_result')) return null;
  const t = textIn(c);
  if (!t) return Array.isArray(c) && c.some((b) => b && b.type === 'image') ? { you: 'A picture' } : null;
  const m = /<command-name>\s*\/?([^<\s]+)\s*<\/command-name>/.exec(t);
  if (m && /^<command-/.test(t)) return { slash: `/${m[1]} ${(/<command-args>([\s\S]*?)<\/command-args>/.exec(t) || [])[1] || ''}`.trim() };
  if (t.startsWith('<') || /^Caveat:/.test(t) || /^\[Request interrupted/.test(t) || HAND_OFF.test(t) || /^Another Claude session sent/.test(t)) return null;
  return { you: t };
}

// Started by a program in print mode, by its records' `entrypoint` ("cli" in
// a terminal; "sdk-cli", "sdk-ts" and "sdk-py" are programs). One the person
// opened again in a terminal since is theirs.
const isPrint = (entries) => entries.size > 0 && [...entries].every((e) => e.startsWith('sdk'));

export function readClaude(file, size) {
  const fd = fs.openSync(file, 'r');
  try {
    const dir = path.basename(path.dirname(file));
    const r = { kind: 'claude', id: path.basename(file, '.jsonl').toLowerCase(), cwd: null, branch: null, at: null, custom: null, ai: null, prompt: null, slash: null, last: null, lastBy: null, skip: null };
    const entries = new Set();
    const cwds = [];
    let main = false, replied = false;
    const note = (x) => {
      if (typeof x.entrypoint === 'string') entries.add(x.entrypoint);
      if (typeof x.cwd === 'string' && path.isAbsolute(x.cwd) && !cwds.includes(x.cwd) && cwds.length < 50) cwds.push(x.cwd);
      if (x.type === 'custom-title' && typeof x.customTitle === 'string') r.custom = short(x.customTitle, 120) || r.custom;
      if (x.type === 'ai-title' && typeof x.aiTitle === 'string') r.ai = short(x.aiTitle, 120) || r.ai;
      if ((x.type === 'user' || x.type === 'assistant') && !x.isSidechain) main = true;
    };
    // The start: where it ran, who started it, its first words.
    for (const n of HEAD) {
      const h = headLines(fd, size, n);
      for (const l of h.lines) {
        if (!l) continue;
        const x = parse(l);
        if (!x) continue;
        note(x);
        const s = claudeSays(x);
        if (!s) continue;
        if (s.it != null) replied = true;
        if (s.you && !r.prompt) r.prompt = s.you.slice(0, PROMPT_MAX);
        if (s.slash && !r.slash) r.slash = short(s.slash, 120);
      }
      // A first record too long for the block still names its folder.
      if (!cwds.length && h.cut) { const m = /"cwd":("(?:[^"\\]|\\.)*")/.exec(h.cut); if (m) { const c = parse(`[${m[1]}]`); if (c) cwds.push(c[0]); } }
      if (h.whole || (r.prompt && cwds.length)) break;
    }
    // The end, backwards: when it last moved, its last words, its branch, its titles.
    let custom = null, ai = null, branchSeen = false;
    for (const n of TAIL) {
      const t = tailLines(fd, size, n);
      custom = null; ai = null; r.at = null; r.last = null; branchSeen = false; r.branch = null;
      for (let i = t.lines.length - 1; i >= 0; i--) {
        const l = t.lines[i];
        // Only the kinds read here; the rest (whole requests, file copies) are never parsed.
        if (!/"type":"(?:user|assistant|ai-title|custom-title)"/.test(l)) continue;
        const x = parse(l);
        if (!x) continue;
        if (x.type === 'custom-title') { if (!custom) custom = short(x.customTitle, 120); continue; }
        if (x.type === 'ai-title') { if (!ai) ai = short(x.aiTitle, 120); continue; }
        if (x.isSidechain || (x.type !== 'user' && x.type !== 'assistant')) continue;
        note(x);
        if (!r.at && x.timestamp && !Number.isNaN(Date.parse(x.timestamp))) r.at = x.timestamp;
        if (!branchSeen && typeof x.gitBranch === 'string') { branchSeen = true; r.branch = x.gitBranch && x.gitBranch !== 'HEAD' ? x.gitBranch : null; }
        if (r.last) continue;
        const s = claudeSays(x);
        if (!s) continue;
        if (s.it != null) replied = true;
        const said = s.you && !isHubLine(s.you) ? s.you : s.it || null;
        if (said) { r.last = words(said, LAST_MAX); r.lastBy = s.you ? 'you' : 'assistant'; if (s.you && !r.prompt) r.prompt = s.you.slice(0, PROMPT_MAX); }
      }
      if (t.whole || (r.last && r.at)) break;
    }
    if (custom) r.custom = custom;
    if (ai) r.ai = ai;
    // Where it continues: Claude Code finds a conversation only from the
    // folder it keeps it under, the one it started in, whatever its
    // commands changed to since.
    r.cwd = cwds.find((c) => isSlugOf(dir, c)) || cwds[0] || null;
    if (isPrint(entries)) r.skip = 'print';
    else if (!main) r.skip = 'subagent';
    else if (!r.prompt && !(r.slash && replied)) r.skip = 'empty';
    else if (!r.cwd) r.skip = 'nofolder';
    return r;
  } finally { fs.closeSync(fd); }
}

// ------------------------------------------------------------ Codex

/** The person's words in a Codex prompt, '' for a message Codex wrote itself (its context, AGENTS.md, a hook). */
export function codexWords(text) {
  let t = String(text || '').trim();
  if (/^# (?:AGENTS\.md|CLAUDE\.md) instructions/.test(t)) return '';
  // Typed in an editor: its open files first, then what the person asked.
  const ide = /^# Context from my IDE setup:/.test(t) ? /\n## My request for Codex:\s*\n?([\s\S]*)$/.exec(t) : null;
  if (ide) t = ide[1].trim();
  return t.startsWith('<') ? '' : t;
}
const codexText = (c, kind) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b && b.type === kind && typeof b.text === 'string').map((b) => b.text).join('\n') : '').trim();

// A rollout the person did not start at Codex's own prompt: `codex exec`, a
// program through its app-server (Ravenry's own workers, another assistant's
// plugin), a subagent.
function codexSkip(meta) {
  const src = meta.source;
  if ((src && typeof src === 'object' && ('subagent' in src || 'subAgent' in src)) || meta.thread_source === 'subagent') return 'subagent';
  if (src === 'exec' || src === 'mcp') return 'print';
  return /^(?:codex[_-]exec|codex_sdk.*|ravenry|claude code)$/i.test(String(meta.originator || '')) ? 'print' : null;
}

export function readCodex(file, size) {
  const fd = fs.openSync(file, 'r');
  try {
    const m = CODEX_FILE.exec(path.basename(file));
    const r = { kind: 'codex', id: m ? m[1].toLowerCase() : null, cwd: null, branch: null, at: null, custom: null, ai: null, prompt: null, slash: null, last: null, lastBy: null, skip: null };
    let meta = null;
    const says = (x) => {
      const p = x.payload || {};
      if (x.type !== 'response_item' || p.type !== 'message') return null;
      if (p.role === 'assistant') { const t = codexText(p.content, 'output_text'); return t && !t.startsWith(DEFERRED) ? { it: t } : null; }
      if (p.role !== 'user') return null;
      const t = codexWords(codexText(p.content, 'input_text'));
      if (t && !HAND_OFF.test(t)) return { you: t };
      return !t && Array.isArray(p.content) && p.content.some((b) => b && b.type === 'input_image') ? { you: 'A picture' } : null;
    };
    const title = (x) => { const p = x.payload || {}; return x.type === 'event_msg' && p.type === 'thread_name_updated' && typeof p.thread_name === 'string' ? short(p.thread_name, 120) : ''; };
    for (const n of HEAD) {
      const h = headLines(fd, size, n);
      for (const l of h.lines) {
        const x = l && parse(l);
        if (!x) continue;
        if (x.type === 'session_meta' && !meta) meta = x.payload || {};
        r.ai = title(x) || r.ai;
        const s = says(x);
        if (s && s.you && !r.prompt) r.prompt = s.you.slice(0, PROMPT_MAX);
      }
      if (h.whole || (meta && r.prompt) || (meta && codexSkip(meta))) break;
      // Its first line alone is longer than the block: its first fields say enough.
      if (!meta && n === HEAD[HEAD.length - 1] && h.cut && !h.lines.length) {
        const f = (k) => { const q = new RegExp(`"${k}":("(?:[^"\\\\]|\\\\.)*")`).exec(h.cut); const v = q && parse(`[${q[1]}]`); return v ? v[0] : null; };
        meta = { cwd: f('cwd'), originator: f('originator'), source: f('source') };
      }
    }
    if (!meta) { r.skip = 'empty'; return r; }
    r.skip = codexSkip(meta);
    if (r.skip) return r;
    r.cwd = typeof meta.cwd === 'string' && path.isAbsolute(meta.cwd) ? meta.cwd : null;
    r.branch = (meta.git && typeof meta.git.branch === 'string' && meta.git.branch) || null;
    for (const n of TAIL) {
      const t = tailLines(fd, size, n);
      r.at = null; r.last = null;
      let cwd = null, name = null;
      for (let i = t.lines.length - 1; i >= 0; i--) {
        const l = t.lines[i];
        if (!/"type":"(?:message|turn_context|thread_name_updated|task_complete|turn_aborted|function_call|custom_tool_call)"/.test(l)) continue;
        const x = parse(l);
        if (!x) continue;
        if (!r.at && x.type !== 'turn_context' && !title(x) && x.timestamp && !Number.isNaN(Date.parse(x.timestamp))) r.at = x.timestamp;
        if (!name) name = title(x) || null;
        if (x.type === 'turn_context' && !cwd && x.payload && typeof x.payload.cwd === 'string' && path.isAbsolute(x.payload.cwd)) cwd = x.payload.cwd;
        const s = says(x);
        if (!s) continue;
        if (s.you && !r.prompt) r.prompt = s.you.slice(0, PROMPT_MAX);
        if (r.last || (s.you && isHubLine(s.you))) continue;
        r.last = words(s.you || s.it, LAST_MAX); r.lastBy = s.you ? 'you' : 'assistant';
      }
      // Continued in another folder since: its last one.
      if (cwd) r.cwd = cwd;
      if (name) r.ai = name;
      if (t.whole || (r.last && r.at)) break;
    }
    if (!r.prompt) r.skip = 'empty';
    else if (!r.cwd) r.skip = 'nofolder';
    return r;
  } finally { fs.closeSync(fd); }
}

/** One history file as its row (size and mtimeMs on it), or null when it cannot be read. */
export function readOne(kind, file) {
  try {
    const st = fs.statSync(file);
    const r = kind === 'codex' ? readCodex(file, st.size) : readClaude(file, st.size);
    // No record says when: the file's own time.
    if (!r.at) r.at = new Date(st.mtimeMs).toISOString();
    return { ...r, file, size: st.size, mtimeMs: st.mtimeMs };
  } catch { return null; }
}

// ------------------------------------------------------------ the folders

// Folders of a home folder macOS keeps behind a question of their own
// (Photos, Music, Mail, other apps' data), which Ravenry never asks for.
const NEVER = ['Pictures', 'Music', 'Movies', 'Library', '.Trash'];

/**
 * look(folder): what a conversation's folder is, from the disk:
 *   { there: true | false | null, real, root, main, copy }
 * `there` is null for a folder macOS guards that the person has not allowed
 * (`guarded` and not in `allowed`): nothing of it is touched, links into one
 * included. `root`: its repository's work tree; `main`: the repository it is
 * a copy of (its own root when it is not a copy); `copy`: whether it is a
 * git worktree. Every step is an lstat, a readlink or a read of a .git file.
 */
export function looker({ home, guarded = [], allowed = [] } = {}) {
  const darwin = process.platform === 'darwin';
  const fold = (p) => (darwin ? p.toLowerCase() : p);
  const under = (p, r) => fold(p) === fold(r) || fold(p).startsWith(fold(r) + '/');
  const closed = [...guarded.filter((g) => !allowed.includes(g)), ...(darwin ? NEVER.map((n) => path.join(home, n)) : [])];
  const isClosed = (p) => closed.some((c) => under(p, c)) || (darwin && /^\/volumes\/[^/]/i.test(p) && !allowed.some((a) => under(p, a)));
  const kinds = new Map(); // path -> { d, l }: a folder (d), or a link and where it goes (l); null when nothing is there
  const lstat = (p) => {
    if (kinds.has(p)) return kinds.get(p);
    let v = null;
    try { const st = fs.lstatSync(p); v = st.isSymbolicLink() ? { l: path.resolve(path.dirname(p), fs.readlinkSync(p)) } : { d: st.isDirectory() }; } catch { v = null; }
    kinds.set(p, v);
    return v;
  };
  // The folder's real path, each step checked before it is touched:
  // { real } , { gone: true } or { closed: true }.
  const resolve = (p) => {
    let rest = path.resolve(p).split('/').filter(Boolean);
    let at = '/';
    let links = 0;
    while (rest.length) {
      const next = path.join(at, rest.shift());
      if (isClosed(next)) return { closed: true };
      const k = lstat(next);
      if (!k) return { gone: true };
      if (k.l) {
        if (++links > 20) return { gone: true };
        rest = [...k.l.split('/').filter(Boolean), ...rest];
        at = '/';
      } else if (!k.d) return { gone: true };
      else at = next;
    }
    return { real: at };
  };
  const repos = new Map();
  // The repository holding a real folder: { root, main, copy }, or null.
  const repoOf = (real) => {
    if (repos.has(real)) return repos.get(real);
    let v = null;
    let st = null;
    try { st = fs.lstatSync(path.join(real, '.git')); } catch { st = null; }
    if (st && st.isDirectory()) v = { root: real, main: real, copy: false };
    else if (st && st.isFile() && st.size < 8192) {
      v = { root: real, main: real, copy: false };
      try {
        // "gitdir: <repository>/.git/worktrees/<name>"; a submodule's goes to .git/modules and is its own.
        const g = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(path.join(real, '.git'), 'utf8'));
        const w = g && /^(.*)\/worktrees\/[^/]+\/?$/.exec(path.resolve(real, g[1]));
        // A bare repository kept in a hidden folder beside its copies: the folder that holds them all.
        if (w && path.basename(w[1]).startsWith('.')) v = { root: real, main: path.dirname(w[1]), copy: true };
      } catch { /* unreadable: its own */ }
    } else {
      const up = path.dirname(real);
      // Never as far as the home folder: a repository of dotfiles there is no project.
      v = real === '/' || up === '/' || fold(real) === fold(home) || fold(up) === fold(home) ? null : repoOf(up);
    }
    repos.set(real, v);
    return v;
  };
  // A copy an assistant keeps inside its project (<project>/.claude/worktrees/<name>), by its path alone.
  const byName = (p) => { const m = /^(.+?)\/\.(?:claude|codex)\/worktrees\/[^/]+/.exec(p); return m && fold(m[1]) !== fold(home) ? { root: m[0], main: m[1], copy: true } : null; };
  const look = (folder) => {
    const r = resolve(folder);
    const plain = path.resolve(folder);
    if (!r.real) return { there: r.closed ? null : false, real: plain, root: null, main: null, copy: false, ...byName(plain) };
    return { there: true, real: r.real, root: null, main: null, copy: false, ...(repoOf(r.real) || {}) };
  };
  // The copies a repository knows of (.git/worktrees/*/gitdir), a folder that is gone included.
  const copiesOf = (main) => {
    const r = resolve(main);
    if (!r.real) return [];
    const out = [];
    for (const g of ['.git', '.bare']) {
      const dir = path.join(r.real, g, 'worktrees');
      let names = [];
      try { names = fs.readdirSync(dir).slice(0, 500); } catch { continue; }
      for (const n of names) {
        try { const t = fs.readFileSync(path.join(dir, n, 'gitdir'), 'utf8').trim(); if (t) out.push(path.dirname(path.resolve(dir, n, t))); } catch { /* half made */ }
      }
    }
    return out.map((f) => ({ folder: f, there: resolve(f) }));
  };
  return { look, copiesOf, isClosed };
}

// ------------------------------------------------------------ the whole reading

function claudeFiles(dir) {
  const out = [];
  let dirs = [];
  try { dirs = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const d of dirs) {
    if (!d.isDirectory()) continue;
    let names = [];
    try { names = fs.readdirSync(path.join(dir, d.name)); } catch { continue; }
    // Its subagents are in folders of their own, and older ones are "agent-<id>.jsonl": neither matches.
    for (const n of names) if (CLAUDE_FILE.test(n)) out.push({ kind: 'claude', file: path.join(dir, d.name, n) });
  }
  return out;
}
function codexFiles(home) {
  const out = [];
  const root = path.join(home, 'sessions');
  const list = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
  const num = (d) => list(d).filter((n) => /^\d+$/.test(n));
  for (const y of num(root)) for (const m of num(path.join(root, y))) for (const d of num(path.join(root, y, m))) {
    const dir = path.join(root, y, m, d);
    for (const n of list(dir)) if (CODEX_FILE.test(n)) out.push({ kind: 'codex', file: path.join(dir, n) });
  }
  return out;
}
// The names Codex gave its conversations (<CODEX_HOME>/session_index.jsonl, one line per change, the last one wins).
function codexNames(home) {
  const out = {};
  let fd;
  try { fd = fs.openSync(path.join(home, 'session_index.jsonl'), 'r'); } catch { return out; }
  try {
    for (const l of tailLines(fd, fs.fstatSync(fd).size, 2048 * KB).lines) {
      const x = l && parse(l);
      if (x && typeof x.id === 'string' && typeof x.thread_name === 'string' && x.thread_name.trim()) out[x.id.toLowerCase()] = short(x.thread_name, 120);
    }
  } catch { /* unreadable */ } finally { fs.closeSync(fd); }
  return out;
}

/** One reading: `emit` gets each line's object (see the top). */
export async function scan(job, emit) {
  const t0 = Date.now();
  bytesRead = 0;
  const known = new Map(Object.entries(job.known || {}));
  let files = [...claudeFiles(job.claude), ...codexFiles(job.codex)];
  for (const f of files) { try { const st = fs.statSync(f.file); f.size = st.size; f.mtimeMs = st.mtimeMs; } catch { f.size = -1; } }
  files = files.filter((f) => f.size >= 0).sort((a, b) => b.mtimeMs - a.mtimeMs);
  const over = Math.max(0, files.length - MAX_FILES);
  files.length = Math.min(files.length, MAX_FILES);
  const here = new Set(files.map((f) => f.file));
  const gone = [...known.keys()].filter((f) => !here.has(f));
  if (gone.length) await emit({ gone });
  const cwds = new Set(job.folders || []);
  let read = 0;
  for (const f of files) {
    const k = known.get(f.file);
    if (k && k[0] === f.size && k[1] === f.mtimeMs) continue;
    let row = f.size ? readOne(f.kind, f.file) : null;
    if (!row) row = { kind: f.kind, id: null, file: f.file, size: f.size, mtimeMs: f.mtimeMs, skip: f.size ? 'unreadable' : 'empty' };
    read++;
    if (!row.skip) cwds.add(row.cwd);
    // What is left out is kept by its size and time only, so it is not read again.
    await emit({ row: row.skip ? { kind: row.kind, file: row.file, size: row.size, mtimeMs: row.mtimeMs, skip: row.skip } : row });
  }
  const see = looker(job);
  const folders = {};
  const inRavenry = (p) => !!job.ravenryHome && (p === job.ravenryHome || p.startsWith(job.ravenryHome + '/'));
  for (const c of cwds) folders[c] = { ...see.look(c), ...(inRavenry(c) ? { ravenry: true } : {}) };
  // Each repository's own list of its copies: how many there are, and whose a folder that is gone was.
  const copies = {};
  const listed = new Map();
  for (const main of new Set(Object.values(folders).map((f) => f.main).filter(Boolean))) {
    const list = see.copiesOf(main);
    for (const c of list) listed.set(c.folder, main);
    copies[main] = list.filter((c) => c.there.real && !inRavenry(c.folder)).map((c) => c.there.real);
  }
  for (const [c, f] of Object.entries(folders)) {
    if (f.main) continue;
    for (const [folder, main] of listed) if (c === folder || c.startsWith(folder + '/')) Object.assign(f, { root: folder, main, copy: true });
  }
  await emit({ done: true, folders, copies, names: codexNames(job.codex), files: files.length, read, over, bytes: bytesRead, ms: Date.now() - t0 });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const d of process.stdin) text += d;
  // Waits while the hub is behind, so nothing piles up here either.
  await scan(JSON.parse(text), (x) => (process.stdout.write(JSON.stringify(x) + '\n') ? null : new Promise((r) => process.stdout.once('drain', r))));
}
