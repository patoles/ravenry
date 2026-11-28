// Each project's latest picture, shown after the brief's own "## Pictures",
// and the gallery behind it: the current session's last 6 pictures, each
// with its time, who made it (the tool call or command, when the transcript
// says), its pixel size and its path (docs/design/Gallery.dc.html, B).
//
// Source: the project's current session only (the one the board shows for
// the project, its primary), and only the pictures that were in front of the
// person in its MAIN transcript: (a) an image path the main session wrote in
// its own text to the user (outside tool calls), or (b) an image the person
// attached to their own message, which the transcript records as user text
// "[Image: source: <path>]" (a pasted image with no file has nothing to show).
// Nothing else counts: never the session's own Read of an image (the agent
// looking at something for itself, a contact sheet of a recording or a
// verification render, which the person never sees; 2026-11-11), never a
// subagent's transcript (its own verification shots), never a path in a tool
// call's input (a Bash command, a Write target, a script's arguments) or in
// tool output (files a command or a test script wrote), no older sessions,
// no scan of the project's folder: those were how stray images got into the
// gallery. Both kinds pass the privacy rule below, so a screenshot the person
// attached from the Desktop is never shown. When
// the current session showed no image, the project has no picture. When the
// current session changes, the old pick is dropped at once. A hand-off's
// fresh session is the exception (decided 2026-11-17: "Yes, keep them across
// hand-offs"): it carries the session it continues (and that one's own
// predecessor, a few hand-offs back) until it shows pictures of its own, then
// its own lead, newest first, the old ones after, 6 in all. Each carried
// picture passed the same rule for the session that showed it, and is checked
// against that session's roots again whenever it is served.
//
// Who made a picture (the gallery's caption) may still come from the main
// transcript's tool calls and their output: the call that wrote the file.
// That lookup only names an admitted picture's maker; it never admits one.
//
// Privacy (hard rule): a picture is used only when its real path (symlinks
// resolved) is inside the project's own folder, or inside the Claude
// scratchpad of the current session
// (/private/tmp/claude-<uid>/<cwd key>/<session id>/...). Never Downloads,
// Desktop, the rest of Documents or anything else. Files over 15 MB or older
// than 30 days are skipped. The picture route serves only the current pick
// and the gallery's other pictures, each re-checked on every request; every
// one of the 6 passes the same rule as the pick.
//
// Node built-ins only.

import fs from 'node:fs';
import { breatheLow as breathe } from './slice.mjs'; // behind the tick (server/slice.mjs)
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

const HOME = os.homedir();
const UID = typeof process.getuid === 'function' ? process.getuid() : 501;
export const IMAGE = /\.(png|jpe?g|webp|gif)$/i;
const IMAGE_IN = /\.(?:png|jpe?g|webp|gif)/i;
const ATTACHED = /^\[Image: source: (.+)\]$/;

export const LIMITS = {
  maxBytes: 15 * 1024 * 1024,
  maxAgeMs: 30 * 24 * 3600 * 1000,
  refreshMs: 60 * 1000,                // one pick per project per minute at most (sooner when the session changes)
  tailBytes: 8 * 1024 * 1024,          // first read back from a transcript's end
  gallery: 6,                          // the pictures kept per project (the newest is the pick)
};

// MC_SCRATCH_ROOT points a test board at fake scratchpads.
export function scratchRoots() {
  const list = process.env.MC_SCRATCH_ROOT ? [process.env.MC_SCRATCH_ROOT] : [`/private/tmp/claude-${UID}`, `/tmp/claude-${UID}`];
  const out = new Set();
  for (const r of list) {
    try { out.add(fs.realpathSync(r)); } catch { /* not there */ }
  }
  return [...out];
}

// Never a picture source, whatever folder a project claims.
const DENY = ['Downloads', 'Desktop', 'Library', '.Trash', 'Pictures', 'Movies', '.ssh'].map((d) => path.join(HOME, d));
// Folders too broad to be a project's own: everything in them would pass.
const TOO_BROAD = new Set(['/', '/Users', '/private', '/tmp', '/private/tmp', HOME, path.join(HOME, 'Documents'), ...DENY]);

export function inside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function real(p) {
  try { return fs.realpathSync(p); } catch { return null; }
}

// The roots a project's pictures may come from. `folder` is the project's
// folder, `sessionIds` the sessions whose scratchpads count (the current one).
export function rootsFor(folder, sessionIds = [], scratch = scratchRoots()) {
  const f = folder ? real(folder) : null;
  const ok = f && !TOO_BROAD.has(f) && !DENY.some((d) => inside(f, d)) && !inside(HOME, f);
  return { folder: ok ? f : null, sessionIds: new Set(sessionIds), scratch };
}

// The real path of `abs` when it may be shown for these roots, else null.
export function allowedPath(abs, roots) {
  if (!abs || typeof abs !== 'string' || !path.isAbsolute(abs) || !IMAGE.test(abs)) return null;
  const r = real(abs);
  if (!r || !IMAGE.test(r)) return null;
  if (DENY.some((d) => inside(r, d))) return null;
  if (roots.folder && inside(r, roots.folder)) return r;
  for (const t of roots.scratch) {
    if (!inside(r, t)) continue;
    // <scratch root>/<cwd key>/<session id>/... and only the project's own sessions.
    const parts = path.relative(t, r).split(path.sep);
    if (parts.length >= 3 && roots.sessionIds.has(parts[1])) return r;
  }
  return null;
}

// { abs, size, mtimeMs } when the file passes the root guard, the size and
// the age limit; else null.
export function checkFile(abs, roots, now = Date.now(), maxAgeMs = LIMITS.maxAgeMs) {
  const r = allowedPath(abs, roots);
  if (!r) return null;
  let st;
  try { st = fs.statSync(r); } catch { return null; }
  if (!st.isFile() || st.size <= 0 || st.size > LIMITS.maxBytes) return null;
  if (now - st.mtimeMs > maxAgeMs || st.mtimeMs - now > 24 * 3600 * 1000) return null;
  return { abs: r, size: st.size, mtimeMs: st.mtimeMs };
}

// ------------------------------------------------------------ transcripts

function expand(p, cwd) {
  if (!p || typeof p !== 'string') return null;
  let s = p.trim().replace(/^file:\/\//, '');
  if (s.startsWith('~/')) s = path.join(HOME, s.slice(2));
  if (!path.isAbsolute(s)) { if (!cwd) return null; s = path.join(cwd, s); }
  return path.normalize(s);
}

// Image paths written in a piece of text: quoted (spaces allowed), bare
// absolute or ~/ paths, and markdown links (relative ones against cwd).
export function pathsInText(text, cwd) {
  const out = [];
  if (!text || typeof text !== 'string' || !IMAGE_IN.test(text)) return out;
  let m;
  const quoted = /["'`]((?:~|\/)[^"'`\n]*?\.(?:png|jpe?g|webp|gif))["'`]/gi;
  while ((m = quoted.exec(text))) out.push(expand(m[1]));
  const bare = /(?:^|[\s(=:[,>])((?:~\/|\/|file:\/\/\/)[^\s"'`()<>[\],;|*?$]*\.(?:png|jpe?g|webp|gif))(?![\w/])/gim;
  while ((m = bare.exec(text))) out.push(expand(m[1]));
  const link = /\]\(([^)\s]+\.(?:png|jpe?g|webp|gif))\)/gi;
  while ((m = link.exec(text))) out.push(expand(m[1], cwd));
  return out.filter(Boolean);
}

function textsOf(content) {
  if (typeof content === 'string') return [content];
  if (!Array.isArray(content)) return [];
  const out = [];
  for (const c of content) {
    if (!c) continue;
    if (c.type === 'text' && c.text) out.push(c.text);
    if (c.type === 'tool_result') out.push(...textsOf(c.content));
  }
  return out;
}

const PATH_KEYS = ['file_path', 'path', 'filename', 'filePath', 'output', 'outputPath'];
const CODE_KEYS = ['command', 'code', 'function'];

// Calls fn(key, text) for each string in a tool call's input (nested a few
// levels deep).
function inputTexts(v, fn, k = '', depth = 0) {
  if (typeof v === 'string') { fn(k, v); return; }
  if (!v || typeof v !== 'object' || depth > 4) return;
  if (Array.isArray(v)) { for (const x of v) inputTexts(x, fn, k, depth + 1); return; }
  for (const [kk, x] of Object.entries(v)) inputTexts(x, fn, kk, depth + 1);
}

// ------------------------------------------------------------ who made it

const RUNNERS = new Set(['node', 'python', 'python3', 'bash', 'sh', 'zsh', 'npx', 'bunx', 'deno', 'bun', 'tsx', 'ts-node', 'ruby', 'perl', 'uv', 'pnpm', 'yarn', 'npm']);
const VERBS = new Set(['npm', 'pnpm', 'yarn', 'uv']);
const SKIP_HEAD = new Set(['cd', 'time', 'env', 'exec', 'sudo', 'nice', 'timeout']);
const lastTwo = (t) => t.replace(/^\.\//, '').split('/').filter(Boolean).slice(-2).join('/');

// A shell command as a short name for the caption: the script it runs
// ("tools/shoot.mjs" for "cd x && node tools/shoot.mjs --wave 3"), else its
// first word. A path keeps its last two parts only, never a home folder.
// `target`: the picture, so the part of a chain that names it is the one.
export function commandLabel(cmd, target = null) {
  if (typeof cmd !== 'string' || !cmd.trim()) return null;
  const segs = cmd.split(/&&|\|\||;|\n|\|/).map((x) => x.trim()).filter(Boolean);
  const base = target ? path.basename(target) : null;
  const notCd = (x) => !/^cd(\s|$)/.test(x);
  const seg = (base && segs.find((x) => x.includes(base) && notCd(x))) || segs.find(notCd) || segs[0];
  if (!seg) return null;
  const toks = seg.split(/\s+/).map((t) => t.replace(/^["']+|["']+$/g, '')).filter(Boolean);
  let i = 0;
  while (i < toks.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(toks[i]) || SKIP_HEAD.has(toks[i]))) i++;
  if (i >= toks.length) return null;
  const head = path.basename(toks[i]);
  let label = toks[i].includes('/') ? lastTwo(toks[i]) : head;
  if (RUNNERS.has(head)) {
    let j = i + 1;
    // "npm run shoot", "uv run x.py": the verb goes with the name.
    const verb = VERBS.has(head) && toks[j] && /^(run|exec|x)$/.test(toks[j]);
    if (verb) j++;
    while (j < toks.length && toks[j].startsWith('-') && !/^-(e|c)$/.test(toks[j])) j++;
    if (toks[j] && /^-(e|c)$/.test(toks[j])) label = `${head} ${toks[j]}`;
    else if (toks[j] && toks[j].includes('/')) label = lastTwo(toks[j]);
    else if (toks[j]) label = verb || VERBS.has(head) ? `${head} ${toks.slice(i + 1, j + 1).join(' ')}` : toks[j];
  }
  label = label.replace(/["'`]/g, '');
  return label.length > 48 ? label.slice(0, 47) + '…' : label;
}

// Commands that only look at a file, list it or open it: they name a
// picture without making it, so they say nothing about who made it.
const LOOKS = new Set(['ls', 'cat', 'file', 'stat', 'du', 'find', 'open', 'echo', 'head', 'tail', 'wc', 'test', 'identify', 'sips', 'mdls', 'xattr', 'cp', 'mv', 'rm', 'git']);

// The name a tool call goes by in the caption; null when it only looked.
export function callLabel(part, target = null) {
  const name = String((part && part.name) || '');
  const input = (part && part.input) || {};
  if (name === 'Bash') { const l = commandLabel(input.command, target); return l && LOOKS.has(l) ? null : l || 'a shell command'; }
  if (/^(Agent|Task|SubagentHandback|SendMessage)$/.test(name)) return 'a subagent';
  const m = name.match(/^mcp__.+?__(.+)$/);
  if (m) return m[1];
  return name || null;
}

// The image paths one main-session transcript record names, with who named
// them. `shown` marks the two that admit a picture: a path in the session's
// own text to the user, and an image the person attached to their message
// ("[Image: source: <path>]"). The rest (a Read, a path in a tool call's
// input, in a command or script, or printed back in tool output) only says
// who made a picture, for the caption. Any other path in the person's
// prompts is left out, and so is a sidechain (subagent) record. `calls` (tool_use id ->
// label) is filled from the calls and read for the results, so a path a
// script printed is made by that script. `made` is false for a Read: the
// session looked at the picture, which says nothing about who made it.
export function mentionsInRecord(rec, calls = null) {
  const out = [];
  if (!rec || rec.isSidechain) return out;
  const cwd = rec.cwd || null;
  const c = rec.message && rec.message.content;
  if (rec.type === 'assistant' && typeof c === 'string') {
    for (const p of pathsInText(c, cwd)) out.push({ p, by: null, made: false, shown: true });
  }
  if (rec.type === 'assistant' && Array.isArray(c)) {
    for (const part of c) {
      // The session's own words to the user (never its thinking).
      if (part && part.type === 'text' && typeof part.text === 'string') {
        for (const p of pathsInText(part.text, cwd)) out.push({ p, by: null, made: false, shown: true });
        continue;
      }
      if (!part || part.type !== 'tool_use' || !part.input || typeof part.input !== 'object') continue;
      const read = part.name === 'Read';
      const found = [];
      for (const k of PATH_KEYS) {
        const v = part.input[k];
        if (typeof v === 'string' && IMAGE.test(v)) { const e = expand(v, cwd); if (e) found.push(e); }
      }
      // Every other text the agent wrote in the call: a command or script,
      // a subagent's brief. Caption only.
      inputTexts(part.input, (k, v) => { if (!PATH_KEYS.includes(k)) found.push(...pathsInText(v, CODE_KEYS.includes(k) ? null : cwd)); });
      // A Read is the session looking for itself: never shown, never made.
      for (const p of found) out.push({ p, by: callLabel(part, p), made: !read, shown: false });
      if (calls && part.id) {
        calls.set(part.id, callLabel(part));
        if (calls.size > 2000) calls.delete(calls.keys().next().value);
      }
    }
  }
  // An image the person attached: Claude Code records its file as a text
  // part of exactly this form beside the image itself.
  if (rec.type === 'user' && Array.isArray(c) && !c.some((x) => x && x.type === 'tool_result')) {
    for (const x of c) {
      const m = x && x.type === 'text' && typeof x.text === 'string' && x.text.trim().match(ATTACHED);
      const p = m && expand(m[1]);
      if (p && IMAGE.test(p)) out.push({ p, by: null, made: false, shown: true });
    }
  }
  if (rec.type === 'user' && Array.isArray(c) && c.some((x) => x && x.type === 'tool_result')) {
    for (const x of c) {
      if (!x || x.type !== 'tool_result') continue;
      const by = (calls && x.tool_use_id && calls.get(x.tool_use_id)) || null;
      for (const t of textsOf(x.content)) for (const p of pathsInText(t, cwd)) out.push({ p, by, made: true, shown: false });
    }
  }
  return out;
}

// The image paths one record shows the user (the ones that admit a picture).
export function pathsInRecord(rec) {
  return mentionsInRecord(rec).filter((m) => m.shown).map((m) => m.p);
}

const tcache = new Map(); // transcript path -> { offset, cands: Map<abs, { at, by, made, shown }>, calls }
const KEEP = 400;

// Who made a picture: the first call that made it wins; a Read only stands
// in while nothing has made it. A mention with no known call says nothing.
function merge(was, m) {
  const cand = { by: m.by || null, made: !!(m.made && m.by) };
  if (!was) return cand;
  if (was.made) return { by: was.by, made: true };
  if (cand.made || !was.by) return cand.by ? cand : { by: was.by, made: was.made };
  return { by: was.by, made: false };
}

// The newest mention moves the path to the end. Once shown, a path stays
// shown. Over the cap, the oldest path that was never shown goes first.
function remember(entry, m, at) {
  const was = entry.cands.get(m.p);
  entry.cands.delete(m.p);
  entry.cands.set(m.p, { at, ...merge(was, m), shown: !!((was && was.shown) || m.shown) });
  if (entry.cands.size > KEEP) {
    let drop = null;
    for (const [k, v] of entry.cands) if (!v.shown) { drop = k; break; }
    entry.cands.delete(drop != null ? drop : entry.cands.keys().next().value);
  }
}

// The lines of a transcript's text that can name an image, folded into its entry.
function foldText(e, text) {
  for (const line of text.split('\n')) {
    if (!line) continue;
    const named = IMAGE_IN.test(line);
    // A call that names no image is still remembered by id when it
    // could print one (its result is matched to it by that id).
    if (!named && !line.includes('"tool_use"')) continue;
    let rec;
    try { rec = JSON.parse(line); } catch { continue; }
    const at = Date.parse(rec.timestamp) || 0;
    for (const m of mentionsInRecord(rec, e.calls)) remember(e, m, at);
  }
}

// The board's main thread never reads a transcript's 8 MB tail at once
// (2026-11-07: a project's first build held it 282 ms on a transcript of
// tool calls): with background reads on (the hub, scanInBackground), more
// than SYNC_MAX to read is read in 1 MB chunks off the tick, the event loop
// given back between them, one transcript at a time, and the tick runs
// again when one is done; until then the mentions known so far stand.
const SYNC_MAX = 512 * 1024;
let background = null; // { onDone } when on
const scanQueue = [];
const scanning = new Set();
export function scanInBackground(onDone) { background = { onDone: typeof onDone === 'function' ? onDone : () => {} }; }

function queueScan(file) {
  if (scanning.has(file)) return;
  scanning.add(file);
  scanQueue.push(file);
  if (scanQueue.length === 1) void runScans();
}

async function runScans() {
  while (scanQueue.length) {
    const file = scanQueue[0];
    try { await scanTail(file); } catch { /* read again at the next ask */ }
    scanQueue.shift();
    scanning.delete(file);
    if (background) background.onDone(file);
  }
}

async function scanTail(file) {
  const size = (await fs.promises.stat(file)).size;
  let e = tcache.get(file);
  if (!e || size < e.offset) { e = { offset: Math.max(0, size - LIMITS.tailBytes), fresh: true, cands: new Map(), calls: new Map() }; tcache.set(file, e); }
  let start = e.offset;
  if (size - start > LIMITS.tailBytes) { start = size - LIMITS.tailBytes; e.fresh = true; }
  const fh = await fs.promises.open(file, 'r');
  try {
    let pos = start;
    let carry = Buffer.alloc(0);
    let skip = e.fresh && start > 0; // a read that starts mid-file drops its first, partial line
    let done = start;
    let slice = Date.now();
    while (pos < size) {
      const n = Math.min(1024 * 1024, size - pos);
      const buf = Buffer.alloc(n);
      await fh.read(buf, 0, n, pos);
      let all = carry.length ? Buffer.concat([carry, buf]) : buf;
      let base = pos - carry.length;
      pos += n;
      if (skip) { const nl = all.indexOf(0x0a); if (nl < 0) { carry = all; continue; } all = all.subarray(nl + 1); base += nl + 1; skip = false; }
      const last = all.lastIndexOf(0x0a);
      if (last < 0) { carry = all; continue; }
      foldText(e, all.toString('utf8', 0, last));
      done = base + last + 1;
      carry = all.subarray(last + 1);
      await breathe();
    }
    e.offset = done;
    e.fresh = false;
  } finally { await fh.close().catch(() => {}); }
}

// Image paths a transcript names (a Map in mention order, newest mention
// last, each with { at, by, made, shown }). Reads the tail once, then only
// the bytes added since.
export function transcriptMentions(file) {
  let st;
  try { st = fs.statSync(file); } catch { return new Map(); }
  let e = tcache.get(file);
  if (scanning.has(file)) return e ? e.cands : new Map();
  if (!e || st.size < e.offset) { e = { offset: Math.max(0, st.size - LIMITS.tailBytes), fresh: true, cands: new Map(), calls: new Map() }; tcache.set(file, e); }
  if (st.size > e.offset) {
    let start = e.offset;
    if (st.size - start > LIMITS.tailBytes) { start = st.size - LIMITS.tailBytes; e.fresh = true; }
    if (background && st.size - start > SYNC_MAX) { queueScan(file); return e.cands; }
    let fd;
    try {
      fd = fs.openSync(file, 'r');
      const buf = Buffer.alloc(st.size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      const last = buf.lastIndexOf(0x0a);
      if (last >= 0) {
        let from = 0;
        // A read that starts mid-file drops its first, partial line.
        if (e.fresh && start > 0) from = buf.indexOf(0x0a) + 1;
        foldText(e, buf.toString('utf8', from, last));
        e.offset = start + last + 1;
        e.fresh = false;
      }
    } catch { /* unreadable this time */ } finally { if (fd != null) fs.closeSync(fd); }
  }
  return e.cands;
}

// Image paths a transcript showed the user (the ones that can be a picture),
// newest mention last.
export function transcriptImages(file) {
  return [...transcriptMentions(file)].filter(([, m]) => m.shown).map(([p]) => p);
}

// ------------------------------------------------------------ pixel size

const sizes = new Map(); // `${abs}|${mtimeMs}` -> { w, h } or null

// Width and height from the file's own header (PNG, GIF, JPEG, WebP), read
// once per file version; null when the header says nothing readable.
export function imageSize(abs, mtimeMs = 0) {
  const k = `${abs}|${mtimeMs}`;
  if (sizes.has(k)) return sizes.get(k);
  let out = null;
  let fd;
  try {
    fd = fs.openSync(abs, 'r');
    const buf = Buffer.alloc(256 * 1024);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    out = headerSize(buf.subarray(0, n));
  } catch { out = null; } finally { if (fd != null) fs.closeSync(fd); }
  sizes.set(k, out);
  if (sizes.size > 500) sizes.delete(sizes.keys().next().value);
  return out;
}

export function headerSize(b) {
  const ok = (w, h) => (w > 0 && h > 0 ? { w, h } : null);
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('ascii', 12, 16) === 'IHDR') return ok(b.readUInt32BE(16), b.readUInt32BE(20));
  if (b.length >= 10 && b.toString('ascii', 0, 3) === 'GIF') return ok(b.readUInt16LE(6), b.readUInt16LE(8));
  if (b.length >= 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8 ') return ok(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
    if (kind === 'VP8L') { const v = b.readUInt32LE(21); return ok((v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1); }
    if (kind === 'VP8X') return ok(1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3));
    return null;
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const mk = b[i + 1];
      if (mk === 0xff) { i++; continue; }
      if (mk === 0xd8 || mk === 0x01 || (mk >= 0xd0 && mk <= 0xd7)) { i += 2; continue; }
      const len = b.readUInt16BE(i + 2);
      if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return ok(b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
      i += 2 + len;
    }
  }
  return null;
}

// ------------------------------------------------------------ the pick

// The allowed images these transcripts showed the user, newest file first, at
// most `n`. Only a shown mention admits a picture; any mention of an
// admitted one (a tool call that wrote it, a script that printed it) can
// still say who made it.
export function listFromTranscripts(files, roots, now = Date.now(), n = LIMITS.gallery) {
  const byReal = new Map(); // real path -> picture
  const realOf = new Map(); // mentioned path -> real path, or null when refused
  const fold = (x, m) => { const g = merge({ by: x.by, made: x.made }, m); x.by = g.by; x.made = g.made; };
  const all = files.map((f) => [f, transcriptMentions(f)]);
  for (const [f, mentions] of all) {
    for (const [p, m] of mentions) {
      if (!m.shown) continue;
      if (realOf.has(p)) {
        const r = realOf.get(p);
        if (r) fold(byReal.get(r), m);
        continue;
      }
      const c = checkFile(p, roots, now);
      realOf.set(p, c ? c.abs : null);
      if (!c) continue;
      const was = byReal.get(c.abs);
      if (was) { fold(was, m); continue; }
      byReal.set(c.abs, { ...c, from: 'session', transcript: f, by: m.by || null, made: !!(m.made && m.by) });
    }
  }
  // Who made each admitted picture, from the mentions that did not admit it.
  for (const [, mentions] of all) {
    for (const [p, m] of mentions) {
      if (m.shown) continue;
      let r = realOf.get(p);
      if (r === undefined) { r = real(p); realOf.set(p, r && byReal.has(r) ? r : null); r = realOf.get(p); }
      if (r) fold(byReal.get(r), m);
    }
  }
  return [...byReal.values()].sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, n);
}

// The newest allowed image among these transcripts' mentions.
export function pickFromTranscripts(files, roots, now = Date.now()) {
  return listFromTranscripts(files, roots, now, 1)[0] || null;
}

// The transcripts a session's pictures come from: its main transcript only.
// Its subagents' transcripts (<session id>/subagents/*.jsonl) are never
// read: what a subagent shot for itself was not shown to the user.
export function sessionTranscripts(session) {
  if (!session || !session.sessionId || !session.path) return [];
  return [session.path];
}

const picks = new Map(); // project id -> { at, sessionId, pick, list, roots, ms, transcripts }

// A picture's key in the route: a hash of its real path, so two pictures
// with the same file name in different folders stay apart.
const keyOf = (abs) => crypto.createHash('sha1').update(abs).digest('hex').slice(0, 12);

function urlFor(id, pic) {
  return `/api/pic/${encodeURIComponent(id)}?auto=${encodeURIComponent(path.basename(pic.abs))}&k=${pic.key}&v=${Math.round(pic.mtimeMs)}`;
}

// The path the caption shows: relative to the project's folder, or to the
// session's own scratchpad folder (<scratch root>/<cwd key>/<session id>/).
function relFor(abs, roots) {
  if (roots.folder && inside(abs, roots.folder)) return path.relative(roots.folder, abs);
  for (const t of roots.scratch) {
    if (!inside(abs, t)) continue;
    const parts = path.relative(t, abs).split(path.sep);
    if (parts.length >= 3) return parts.slice(2).join('/');
  }
  return path.basename(abs);
}

const sidOf = (session) => (session && session.sessionId) || null;
// The sessions a project's current one carries pictures from (hand-offs), as a key.
const prevKey = (session) => ((session && session.prev) || []).map((x) => x.sessionId).join(',');

// How many hand-offs back a fresh session's gallery reaches.
export const CARRY_DEPTH = 3;

// The sessions a hand-off's fresh session continues, nearest first, from the
// hand-off markers (server/handoff.mjs: sessionId -> marker): the marker whose
// fresh session is this one, by its session id (resumeSessionId), or, when it
// was seen only on its tab's screen, by that tab (resumeSurfaceId) for a
// session started after the board started it there. Only a hand-off of the
// same project. Each: { sessionId, path } (path: the old transcript).
// `transcript(sid, marker)` finds a transcript the marker does not name.
export function handedFrom(markers, session, projectId, transcript = () => null, depth = CARRY_DEPTH) {
  const out = [];
  if (!markers || !session || !session.sessionId) return out;
  const all = markers instanceof Map ? [...markers.values()] : Object.values(markers);
  const seen = new Set([session.sessionId]);
  let cur = session;
  while (out.length < depth) {
    const sid = cur.sessionId;
    const start = Date.parse(cur.startedAt || '') || 0;
    const of = (m) => m && m.sessionId && !seen.has(m.sessionId) && m.state === 'resumed' && (!projectId || !m.projectId || m.projectId === projectId);
    let m = all.filter((x) => of(x) && x.resumeSessionId === sid).sort((a, b) => (Date.parse(b.resumedAt || '') || 0) - (Date.parse(a.resumedAt || '') || 0))[0];
    if (!m && cur.surfaceId) {
      m = all.filter((x) => of(x) && !x.resumeSessionId && x.resumeSurfaceId === cur.surfaceId
        && (!start || start >= (Date.parse(x.resumeLaunchedAt || x.resumeStartedAt || '') || 0) - 2000))
        .sort((a, b) => (Date.parse(b.resumedAt || '') || 0) - (Date.parse(a.resumedAt || '') || 0))[0];
    }
    if (!m) break;
    let p = null;
    try { p = m.transcriptPath && fs.existsSync(m.transcriptPath) ? m.transcriptPath : null; } catch { p = null; }
    if (!p) p = transcript(m.sessionId, m) || null;
    seen.add(m.sessionId);
    if (p) out.push({ sessionId: m.sessionId, path: p });
    // The old session's own predecessor: its tab, by the surface the marker names.
    cur = { sessionId: m.sessionId, surfaceId: m.surfaceId || null, startedAt: null };
  }
  return out;
}

// True when the project's pick should be worked out again: never worked out,
// a minute old, or the current session is not the one it was worked out for.
export function due(id, session, now = Date.now()) {
  const c = picks.get(id);
  return !c || c.sessionId !== sidOf(session) || c.prev !== prevKey(session) || now - c.at >= LIMITS.refreshMs;
}

// Works out a project's pictures now, from what its current session's main
// transcript showed the user: the last 6 (oldest first) and the pick, the
// newest of them.
// `session`: { sessionId, path } (path = its transcript), or null when the
// project has no current session (then no picture).
// `session.prev`: the sessions it continues after hand-offs (handedFrom),
// nearest first: their pictures follow its own, 6 in all.
export function refresh(project, session, now = Date.now()) {
  const t0 = performance.now();
  const sid = sidOf(session);
  const roots = rootsFor(project.folder, sid ? [sid] : []);
  const files = sid ? sessionTranscripts(session) : [];
  const newest = files.length ? listFromTranscripts(files, roots, now) : [];
  for (const pic of newest) pic.roots = roots;
  // Carried: each old session's pictures under that session's own roots.
  const seen = new Set(newest.map((x) => x.abs));
  for (const old of (sid && session.prev) || []) {
    if (newest.length >= LIMITS.gallery) break;
    const oroots = rootsFor(project.folder, [old.sessionId]);
    for (const pic of listFromTranscripts(sessionTranscripts(old), oroots, now)) {
      if (newest.length >= LIMITS.gallery) break;
      if (seen.has(pic.abs)) continue;
      seen.add(pic.abs);
      newest.push({ ...pic, roots: oroots, carried: old.sessionId });
    }
  }
  const list = newest.slice().reverse();
  for (const pic of list) {
    pic.key = keyOf(pic.abs);
    pic.name = path.basename(pic.abs);
    pic.alt = `Latest picture: ${pic.name}`;
    pic.url = urlFor(project.id, pic);
    pic.rel = relFor(pic.abs, pic.roots || roots);
    const d = imageSize(pic.abs, pic.mtimeMs);
    pic.w = d ? d.w : null;
    pic.h = d ? d.h : null;
  }
  const pick = list.length ? list[list.length - 1] : null;
  const entry = { at: now, sessionId: sid, prev: prevKey(session), pick, list, roots, ms: performance.now() - t0, transcripts: files.length + ((sid && session.prev) || []).length };
  picks.set(project.id, entry);
  return entry;
}

// The cached pick (no disk work), or null. A pick worked out for a session
// that is no longer the project's current one is dropped here, so a hand-off
// never shows the old session's picture, even before the next refresh.
export function current(id, session) {
  const c = picks.get(id);
  if (!c) return null;
  if (c.sessionId !== sidOf(session)) { picks.delete(id); return null; }
  return c.pick;
}

// The cached last 6, oldest first (no disk work); [] for none, or when the
// current session is not the one they were worked out for.
export function gallery(id, session) {
  const c = picks.get(id);
  if (!c) return [];
  if (c.sessionId !== sidOf(session)) { picks.delete(id); return []; }
  return c.list || [];
}

// The pictures as the page gets them: what the caption shows, never the
// roots. `short` turns the real path into the board's short form (~/...).
export function galleryJson(list, short = (p) => p) {
  return list.map((g) => ({ key: g.key, name: g.name, url: g.url, at: new Date(g.mtimeMs).toISOString(), by: g.by || null, made: !!g.made, w: g.w, h: g.h, rel: g.rel, path: short(g.abs) }));
}

// A project's pictures as its gallery shows them, newest first: its
// session's last ones (the card's picture carries them, oldest first),
// else that picture alone, then the brief's own. Each { url, name, at, by,
// key, from }: from 'session' or 'brief'; key names one of the session's
// (for Show in Finder). Sent as each project's brief.gallery, so a client
// draws the list as it comes (the Electron app worked it out itself).
export function galleryList(pics) {
  const all = Array.isArray(pics) ? pics : [];
  const base = (p) => String(p || '').split('/').pop();
  const auto = all.find((x) => x && x.auto);
  const out = [];
  if (auto && Array.isArray(auto.gallery) && auto.gallery.length) {
    for (const g of [...auto.gallery].reverse()) out.push({ url: g.url, name: g.name, at: g.at || null, by: g.by || null, key: g.key || null, from: 'session' });
  } else if (auto && auto.url) out.push({ url: auto.url, name: auto.alt || base(auto.path), at: null, by: null, key: null, from: 'session' });
  for (const x of all) if (x && !x.auto && x.url) out.push({ url: x.url, name: x.alt || base(x.path), at: null, by: null, key: null, from: 'brief' });
  return out;
}

// One of the project's current pictures, re-checked now: its real path, or
// null. `key` names one of the 6; with no key, only the pick (the card's
// picture, as before the gallery) answers to its file name.
function served(id, name, key, now) {
  const c = picks.get(id);
  if (!c || !c.pick) return null;
  let pic = null;
  if (key) pic = (c.list || []).find((x) => x.key === key) || null;
  else pic = c.pick;
  if (!pic || (name != null && name !== path.basename(pic.abs))) return null;
  const f = checkFile(pic.abs, pic.roots || c.roots, now);
  return f ? f.abs : null;
}

// The file to serve for /api/pic/<id>?auto=<name>[&k=<key>]: only one of
// the current 6 (the pick without a key), and only while it still passes
// every check.
export function serveable(id, name, key = null, now = Date.now()) {
  if (typeof name !== 'string') return null;
  return served(id, name, key || null, now);
}

// The file Show in Finder may reveal: only one of the current 6, by key,
// re-checked now; never a path from the page.
export function revealable(id, key, now = Date.now()) {
  if (typeof key !== 'string' || !/^[0-9a-f]{12}$/.test(key)) return null;
  return served(id, null, key, now);
}

export function forget(id) { picks.delete(id); }
