// What a session did, call by call: the phone's Trace page (docs/PHONE.md,
// "Trace on the phone"; the trace picture A, picked 2026-11-28). Read from
// its Claude Code transcript (~/.claude/projects/<dir>/<sessionId>.jsonl),
// newest first, in pages, as server/chat.mjs reads a chat: a transcript
// reaches 150 MB and is never read whole for a page.
//
// A call is one tool use and what came back:
//
// - kind: read (a file read), search (Grep, Glob), edit (Edit, MultiEdit,
//   NotebookEdit, Write), run (Bash), commit (a Bash `git commit` that
//   printed its commit), shot (a picture it looked at: a Read of an image,
//   or any tool that gave one back), agent (an agent it started), other;
// - arg: what it acted on, as the line shows it: a path relative to the
//   session's folder, a search's pattern and where, a command's first line;
// - res: what came of it, as numbers the page words (lines, files, the
//   lines added and taken out, a new file's length, tests passed or failed,
//   a commit's hash and message), else a run's own last line, cut at its
//   first clause; `cls` ok, bad or none;
// - why: the session's short note right before it in the same turn (its
//   first sentence), the page shows it under an edit;
// - marks: an edit's plan lines (marksOf): the Proof lines it wrote and the
//   branch arms it marked taken, by which the page knows the call that
//   ticked a step (docs/PHONE.md, the rule for where a call goes);
// - out: a preview of what came back (a run's output, a read file, an
//   edit's diff): whole up to PREVIEW_LINES lines, else its first 4 and
//   last 5 lines; `ref` fetches it whole (traceOutput) or its picture
//   (traceImage). Nothing of a secret is in a transcript's tool results
//   that the session did not already see.
//
// Paging. A page holds the newest `limit` calls before `before` (a byte
// offset, the cursor the previous page gave; null at the transcript's
// start). The file is read backwards in chunks, each line parsed once into
// small events (a tool result as its summary and preview, never its whole
// text), kept per file by its size and inode: a transcript that grew is read
// from where the last read stopped. The person's first message is read from
// the file's head (the "You, started it" bubble of a session with no plan),
// the session's last reply from its newest events.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chatEvents, toolLine } from './chat.mjs';
import { firstSentence, cut } from './nowline.mjs';
import { splitAt } from './planfmt.mjs';

/** Calls a page holds at most, newest first. */
export const LIMIT = 300;
export const LIMIT_MAX = 2000;
/** An output shown whole up to this many lines, else its head and tail. */
export const PREVIEW_LINES = 10;
const PREVIEW_HEAD = 4;
const PREVIEW_TAIL = 5;
const LINE_CUT = 240;
/** The most of one output traceOutput gives, in characters (said cut). */
export const OUTPUT_MAX = 128 * 1024;
/** The most of the last reply a page carries, in characters. */
export const REPLY_MAX = 16 * 1024;
/** The largest picture traceImage serves, in bytes. */
export const IMAGE_MAX = 15 * 1024 * 1024;

const CHUNK = 512 * 1024;
const LINE_MAX = 64 * 1024 * 1024;
const HEAD_MAX = 1024 * 1024;
const FILES_KEPT = 4;
const GROWN_MAX = 16 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const IMAGE_FILE = /\.(png|jpe?g|gif|webp)$/i;
const COMMIT_CMD = /\bgit\b(?:\s+-[cC]\s+(?:"[^"]*"|'[^']*'|\S+))*\s+commit\b/;
const COMMIT_OUT = /^\[[^\]\s]+(?: \([^)]*\))? ([0-9a-f]{7,40})\] (.+)$/m;
const NOMAP = { set() {}, get() { return undefined; } };
const PROOF_LINE = /^\s*[-*+]\s+Proof\s*:\s*(.*)$/i;
const ARM_LINE = /^\s*[-*+]\s+\[[xX]\]\s*If\s+(.*?)\s*:/i;
const MARK_TEXT_MAX = 2000;
const MARKS_MAX = 20;

const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// ------------------------------------------------------------ a call's words

function relPath(p, cwd) {
  const f = String(p || '');
  if (!f) return '';
  if (cwd && path.isAbsolute(f)) {
    const r = path.relative(cwd, f);
    if (r && !r.startsWith('..') && !path.isAbsolute(r)) return f.endsWith('/') ? r + '/' : r;
  }
  const home = os.homedir();
  if (home && f.startsWith(home + path.sep)) return '~' + f.slice(home.length);
  return f;
}

/**
 * The plan lines among the lines an edit wrote, as server/planfmt.mjs reads
 * them: { proofs (each Proof line's words without its time), arms (each
 * branch arm marked taken, its condition) }, or null when there are none.
 */
export function marksOf(lines) {
  const proofs = [], arms = [];
  for (const l of lines || []) {
    if (l.length > MARK_TEXT_MAX) continue;
    let m;
    if ((m = PROOF_LINE.exec(l))) { const t = splitAt(m[1]).text; if (t && proofs.length < MARKS_MAX) proofs.push(t); }
    else if ((m = ARM_LINE.exec(l)) && m[1].trim() && arms.length < MARKS_MAX) arms.push(m[1].trim());
  }
  return proofs.length || arms.length ? { proofs, arms } : null;
}

// The lines an Edit or MultiEdit puts in that its old text did not have.
const MARKISH = /Proof\s*:|\[[xX]\]/;
function addedLines(edits) {
  const out = [];
  for (const e of edits) {
    const nw = String((e && e.new_string) ?? '');
    if (!MARKISH.test(nw)) continue;
    const old = new Set(String((e && e.old_string) ?? '').split('\n'));
    for (const l of nw.split('\n')) if (!old.has(l)) out.push(l);
  }
  return out;
}

/** A tool use as the line shows it: { kind, arg, mono, commit, marks }. */
export function callOf(name, input, cwd) {
  const i = input && typeof input === 'object' ? input : {};
  const file = i.file_path || i.notebook_path || '';
  switch (name) {
    case 'Read': return { kind: IMAGE_FILE.test(file) ? 'shot' : 'read', arg: relPath(file, cwd), mono: true };
    case 'Edit': case 'MultiEdit': return { kind: 'edit', arg: relPath(file, cwd), mono: true, marks: marksOf(addedLines(name === 'Edit' ? [i] : Array.isArray(i.edits) ? i.edits : [])) };
    case 'NotebookEdit': return { kind: 'edit', arg: relPath(file, cwd), mono: true };
    case 'Write': return { kind: 'edit', arg: relPath(file, cwd), mono: true, write: true };
    case 'Grep': {
      const where = i.path ? relPath(i.path, cwd) : '';
      return { kind: 'search', arg: cut(`"${String(i.pattern || '')}"${where ? ` in ${where}` : ''}${i.glob ? ` (${i.glob})` : ''}`, 300), mono: true };
    }
    case 'Glob': {
      const where = i.path ? relPath(i.path, cwd) : '';
      return { kind: 'search', arg: cut(`${String(i.pattern || '')}${where ? ` in ${where}` : ''}`, 300), mono: true };
    }
    case 'Bash': {
      const cmd = String(i.command || '').trim();
      const lines = cmd.split('\n');
      return { kind: 'run', arg: cut(lines[0], 300) + (lines.length > 1 ? ' ...' : ''), mono: true, commit: COMMIT_CMD.test(cmd) };
    }
    case 'Agent': case 'Task': return { kind: 'agent', arg: cut(one(i.description || String(i.prompt || '').split('\n')[0]) || 'An agent', 160), mono: false };
    default: return { kind: 'other', arg: toolLine(name, i), mono: false };
  }
}

const linesOfText = (s) => String(s || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
const cutLine = (l) => (l.length > LINE_CUT ? l.slice(0, LINE_CUT - 3) + '...' : l);

/** The first lines and the last of a list, for the preview: { lines, more, total }. */
function preview(lines) {
  const all = lines.length === 1 && lines[0] === '' ? [] : lines;
  if (!all.length) return null;
  if (all.length <= PREVIEW_LINES) return { lines: all.map(cutLine), more: false, total: all.length };
  return { lines: [...all.slice(0, PREVIEW_HEAD), '...', ...all.slice(-PREVIEW_TAIL)].map(cutLine), more: true, total: all.length };
}

function contentText(c) {
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n');
  return '';
}
const hasImage = (c) => Array.isArray(c) && c.some((b) => b && b.type === 'image' && b.source && b.source.type === 'base64' && IMAGE_TYPES.has(b.source.media_type));

// An edit's diff lines (Claude Code's structuredPatch): the hunk heads and the lines.
function patchLines(sp) {
  const out = [];
  for (const h of sp || []) {
    if (!h || !Array.isArray(h.lines)) continue;
    out.push(`@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@`);
    for (const l of h.lines) out.push(String(l));
  }
  return out;
}
function diffCount(lines) {
  let add = 0, del = 0;
  for (const l of lines) { if (l.startsWith('+')) add++; else if (l.startsWith('-')) del++; }
  return { add, del };
}

/**
 * What came back, as the page needs it, and the whole text it shows on
 * Whole output: { text, sum }. `tur` is the record's toolUseResult (only
 * when the record holds this one result).
 */
function resultParts(block, tur) {
  const c = block.content;
  const err = block.is_error === true;
  const sum = { err };
  let text = '';
  if (hasImage(c) || (tur && tur.type === 'image')) sum.img = true;
  if (tur && typeof tur === 'object') {
    if (tur.file && typeof tur.file.content === 'string') {
      text = tur.file.content;
      sum.lines = Number.isFinite(tur.file.numLines) ? tur.file.numLines : linesOfText(text).length;
    } else if (Array.isArray(tur.structuredPatch) && (tur.structuredPatch.length || tur.type === 'update')) {
      const pl = patchLines(tur.structuredPatch);
      text = pl.join('\n');
      Object.assign(sum, diffCount(pl.filter((l) => !l.startsWith('@@'))));
    } else if (tur.type === 'create' && typeof tur.content === 'string') {
      text = tur.content;
      sum.created = true;
      sum.lines = linesOfText(text).length;
    } else if (typeof tur.stdout === 'string' || typeof tur.stderr === 'string') {
      text = [tur.stdout || '', tur.stderr || ''].filter(Boolean).join('\n');
      if (tur.interrupted) sum.err = true;
    } else if (Number.isFinite(tur.numFiles) || Array.isArray(tur.filenames)) {
      if (tur.mode === 'content' && Number.isFinite(tur.numLines)) sum.lines = tur.numLines;
      else if (tur.mode === 'count' && Number.isFinite(tur.numMatches)) sum.matches = tur.numMatches;
      else sum.files = Number.isFinite(tur.numFiles) ? tur.numFiles : tur.filenames.length;
      text = typeof tur.content === 'string' && tur.content ? tur.content : Array.isArray(tur.filenames) ? tur.filenames.join('\n') : '';
    }
  }
  if (!text) text = contentText(c);
  return { text, sum };
}

// A run's result line: tests passed or failed, else its last line's first clause.
function runResult(text, err) {
  const t = String(text || '');
  const failed = [...t.matchAll(/(\d+)\s+(?:tests?\s+)?failed\b/gi)].pop();
  if (failed && Number(failed[1]) > 0) return { res: { failed: Number(failed[1]) }, cls: 'bad' };
  const passed = [...t.matchAll(/(\d+)\s+(?:tests?\s+)?pass(?:ed|ing)\b/gi)].pop();
  if (passed) return { res: { passed: Number(passed[1]) }, cls: err ? 'bad' : 'ok' };
  const last = linesOfText(t).map((l) => l.trim()).filter(Boolean).pop() || '';
  if (!last) return { res: err ? { failed: true } : {}, cls: err ? 'bad' : '' };
  const clause = last.split(/:\s|;\s|\.\s|\s[-–]\s/)[0].replace(/[.:;]+$/, '');
  const good = !err && (/\b(\d+) of \1\b/.test(clause) || /\b(ok|success(?:ful)?|passed|done)\b/i.test(clause));
  return { res: { text: cut(clause, 60) }, cls: err ? 'bad' : good ? 'ok' : '' };
}

// ------------------------------------------------------------ one record, as events

// A tool result: its summary and preview, never its whole text.
function resultOf(block, tur, off, at) {
  const { text, sum } = resultParts(block, tur);
  const lines = linesOfText(text);
  const commit = COMMIT_OUT.exec(text);
  // What an edit wrote: its diff's added lines, a new file's every line.
  const added = sum.err ? null : sum.add != null ? lines.filter((l) => l.startsWith('+')).map((l) => l.slice(1)) : sum.created ? lines : null;
  const marks = added ? marksOf(added) : null;
  return { o: off, at, sum, marks, out: preview(lines), text: sum.lines == null && !sum.created && sum.add == null && sum.files == null ? text.slice(-4000) : '', commit: commit ? { hash: commit[1].slice(0, 7), msg: cut(commit[2], 120) } : null };
}

function eventsOf(rec, off, st) {
  if (!rec || typeof rec !== 'object' || rec.isSidechain) return [];
  const c = rec.type === 'user' && rec.message ? rec.message.content : null;
  if (Array.isArray(c) && c.some((b) => b && b.type === 'tool_result')) {
    const blocks = c.filter((b) => b && b.type === 'tool_result' && b.tool_use_id);
    for (const b of blocks) st.results.set(b.tool_use_id, resultOf(b, blocks.length === 1 ? rec.toolUseResult : null, off, rec.timestamp || null));
    return [];
  }
  let evs;
  try { evs = chatEvents(rec, off, NOMAP); } catch { return []; }
  if (rec.type === 'assistant' && rec.message && Array.isArray(rec.message.content)) {
    const uses = new Map(rec.message.content.filter((b) => b && b.type === 'tool_use').map((b) => [b.id, b]));
    for (const e of evs) {
      if (e.k === 'tool') { const b = uses.get(e.id) || {}; e.call = callOf(b.name, b.input, rec.cwd); delete e.line; delete e.commits; delete e.agent; }
      else if (e.k === 'text' && e.text.length > REPLY_MAX) e.text = e.text.slice(0, REPLY_MAX);
    }
  }
  // The person's words are kept short: the page shows only the first ones and none after.
  for (const e of evs) if (e.k === 'you') { e.text = String(e.text || '').slice(0, 4000); delete e.pics; }
  return evs;
}

// ------------------------------------------------------------ a file's events, read backwards (as server/chat.mjs)

const files = new Map();

function fresh(st) {
  return { ino: st.ino, size: 0, end: 0, from: 0, events: [], results: new Map(), first: undefined, started: false };
}

function linesOf(buf, base, fromIdx, toIdx) {
  const out = [];
  let i = fromIdx;
  while (i < toIdx) {
    let j = buf.indexOf(0x0a, i);
    if (j < 0 || j > toIdx) j = toIdx;
    if (j > i && !(buf[i] === 0x7b && buf.toString('latin1', i, Math.min(j, i + 28)).startsWith('{"type":"api-request-blob"'))) out.push({ off: base + i, line: buf.toString('utf8', i, j) });
    i = j + 1;
  }
  return out;
}

function parseLines(st, lines) {
  const evs = [];
  for (const { off, line } of lines) {
    let rec;
    try { rec = JSON.parse(line); } catch { continue; }
    for (const e of eventsOf(rec, off, st)) evs.push(e);
  }
  return evs;
}

function scanBack(st, fd) {
  if (st.from <= 0) return false;
  let size = CHUNK;
  for (;;) {
    const start = Math.max(0, st.from - size);
    const buf = Buffer.alloc(st.from - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    let nl = start === 0 ? -1 : buf.indexOf(0x0a);
    if (nl === buf.length - 1) nl = -1;
    if (start > 0 && nl < 0) {
      if (size >= LINE_MAX) { st.from = start; return true; }
      size *= 4;
      continue;
    }
    st.events = parseLines(st, linesOf(buf, start, nl + 1, buf.length)).concat(st.events);
    st.from = start + nl + 1;
    return true;
  }
}

function scanForward(st, fd, size) {
  if (size <= st.end) return;
  const buf = Buffer.alloc(size - st.end);
  fs.readSync(fd, buf, 0, buf.length, st.end);
  const last = buf.lastIndexOf(0x0a);
  if (last < 0) return;
  for (const e of parseLines(st, linesOf(buf, st.end, 0, last))) st.events.push(e);
  st.end += last + 1;
}

// The person's first message, from the file's head (its first MB).
function firstYou(fd, size) {
  const buf = Buffer.alloc(Math.min(size, HEAD_MAX));
  const n = fs.readSync(fd, buf, 0, buf.length, 0);
  let i = 0;
  while (i < n) {
    let j = buf.indexOf(0x0a, i);
    if (j < 0 || j > n) break;
    if (j > i) {
      let rec = null;
      try { rec = JSON.parse(buf.toString('utf8', i, j)); } catch { /* a line cut by the head's end */ }
      if (rec) {
        let evs = [];
        try { evs = chatEvents(rec, i, NOMAP); } catch { /* none */ }
        const y = evs.find((e) => e.k === 'you' && String(e.text || '').trim());
        if (y) return { at: y.at || null, text: String(y.text).replace(/\[Image #\d+\]|\[Image: source: [^\]]*\]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, 4000) };
      }
    }
    i = j + 1;
  }
  return null;
}

function stateOf(file, fd) {
  const st = fs.fstatSync(fd);
  let s = files.get(file);
  if (!s || s.ino !== st.ino || st.size < s.size || st.size - s.end > GROWN_MAX) s = fresh(st);
  if (!s.started) {
    let end = 0;
    for (let n = 64 * 1024; ; n *= 4) {
      const len = Math.min(st.size, n);
      const probe = Buffer.alloc(len);
      fs.readSync(fd, probe, 0, len, st.size - len);
      const last = probe.lastIndexOf(0x0a);
      if (last >= 0) { end = st.size - len + last + 1; break; }
      if (len >= st.size || n >= LINE_MAX) break;
    }
    s.end = end;
    s.from = end;
    s.started = true;
  } else scanForward(s, fd, st.size);
  if (s.first === undefined) s.first = firstYou(fd, st.size);
  s.size = st.size;
  files.delete(file);
  files.set(file, s);
  while (files.size > FILES_KEPT) files.delete(files.keys().next().value);
  return s;
}

function lowerBound(events, o) {
  let lo = 0, hi = events.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (events[m].o < o) lo = m + 1; else hi = m; }
  return lo;
}

// ------------------------------------------------------------ a page

// One call as the page draws it, from its tool event, its result and the note before it.
function callView(e, r, why) {
  const c = e.call || { kind: 'other', arg: '', mono: false };
  const v = { id: e.id, at: e.at, kind: c.kind, arg: c.arg, mono: !!c.mono, res: {}, cls: '', why: null, out: null, pic: null, ref: null };
  if (!r) { v.res = { running: true }; v.cls = 'run'; return v; }
  v.end = r.at;
  const s = r.sum;
  v.ref = e.id ? `${r.o}.${e.id}` : null;
  v.out = r.out;
  if (s.img) { v.kind = 'shot'; v.res = { looked: true }; v.pic = v.ref; v.out = null; return v; }
  if (c.kind === 'shot') { v.kind = 'read'; }
  switch (v.kind) {
    case 'read': v.res = s.lines != null ? { lines: s.lines } : {}; break;
    case 'search': v.res = s.files != null ? { files: s.files } : s.lines != null ? { lines: s.lines } : s.matches != null ? { matches: s.matches } : {}; break;
    case 'edit':
      v.res = s.created ? { created: true, lines: s.lines } : s.add != null ? { add: s.add, del: s.del } : {};
      v.why = why || null;
      if (!s.err && (r.marks || c.marks)) v.marks = r.marks || c.marks;
      break;
    case 'run': {
      if (c.commit && r.commit && !s.err) { v.kind = 'commit'; v.arg = r.commit.hash; v.res = { msg: r.commit.msg }; v.cls = 'ok'; v.mono = false; break; }
      const rr = runResult(r.text || (r.out ? r.out.lines.join('\n') : ''), s.err);
      v.res = rr.res; v.cls = rr.cls;
      break;
    }
    default: if (s.err) { v.res = { failed: true }; v.cls = 'bad'; }
  }
  if (s.err && v.cls !== 'bad') v.cls = 'bad';
  return v;
}

// The session's last reply: the words after the last tool call of its last turn.
function lastReply(events) {
  const texts = [];
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.k === 'end' || e.k === 'nudge') { if (texts.length) break; continue; }
    // A compaction after it (server/compaction.mjs) said nothing: the reply before it stands.
    if (e.k === 'compact' || e.k === 'compactidle') continue;
    if (e.k === 'text') { texts.unshift(e); continue; }
    break;
  }
  if (!texts.length) return null;
  const md = texts.map((x) => x.text).join('\n\n');
  return { at: texts[texts.length - 1].at || texts[0].at, text: md.length > REPLY_MAX ? md.slice(0, REPLY_MAX) : md, cut: md.length > REPLY_MAX };
}

/**
 * One page of a transcript's calls: { calls (oldest first), before, first,
 * reply, newest }. `before`: the cursor a previous page gave (null or
 * absent: the newest page). Null when the file cannot be read or the
 * cursor is not one.
 */
export function tracePage(file, { before = null, limit = LIMIT } = {}) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return null; }
  try {
    const st = stateOf(file, fd);
    const lim = Math.max(1, Math.min(LIMIT_MAX, Number(limit) || LIMIT));
    let hi = st.end;
    if (before != null && before !== '') {
      if (!/^\d+$/.test(String(before))) return null;
      hi = Number(before);
      if (hi > st.end) return null;
    }
    const newest = hi === st.end;
    // The tool events before `hi`, newest first, one more than a page to know whether there are earlier ones.
    const picked = [];
    let j = lowerBound(st.events, hi) - 1;
    for (;;) {
      while (j >= 0 && picked.length <= lim) { if (st.events[j].k === 'tool') picked.push(st.events[j]); j--; }
      if (picked.length > lim || st.from <= 0) break;
      const had = st.events.length;
      if (!scanBack(st, fd)) break;
      j += st.events.length - had;
    }
    let cursor = null;
    if (picked.length > lim) {
      // A page never splits one record's calls: the next page starts with the whole record.
      const dropped = picked.pop();
      const keep = picked.filter((e) => e.o !== dropped.o);
      if (keep.length) picked.splice(0, picked.length, ...keep);
      cursor = String(dropped.o + 1);
    }
    picked.reverse();
    const idxOf = (e) => { let k = lowerBound(st.events, e.o); while (k < st.events.length && st.events[k] !== e) k++; return k; };
    // The note before each call: a text event right before it in the same turn.
    const calls = picked.map((e) => {
      const k = idxOf(e);
      const prev = k > 0 ? st.events[k - 1] : null;
      const why = prev && prev.k === 'text' ? firstSentence(prev.text, 160).replace(/\.$/, '') || null : null;
      return callView(e, e.id ? st.results.get(e.id) : null, why);
    });
    return { calls, before: cursor, first: st.first || null, reply: newest ? lastReply(st.events) : null, newest };
  } catch {
    return null;
  } finally { fs.closeSync(fd); }
}

// ------------------------------------------------------------ a call whole, its picture

// The tool result record a ref names ("<its line's offset>.<tool use id>"): { block, tur } or null.
function resultAt(file, ref) {
  const m = /^(\d{1,15})\.([A-Za-z0-9_-]{1,128})$/.exec(String(ref || ''));
  if (!m) return null;
  const off = Number(m[1]), id = m[2];
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return null; }
  try {
    const { size } = fs.fstatSync(fd);
    if (off >= size) return null;
    if (off > 0) {
      const b = Buffer.alloc(1);
      fs.readSync(fd, b, 0, 1, off - 1);
      if (b[0] !== 0x0a) return null;
    }
    const parts = [];
    let pos = off, len = 0;
    for (;;) {
      const buf = Buffer.alloc(Math.min(4 * 1024 * 1024, size - pos));
      if (!buf.length) break;
      fs.readSync(fd, buf, 0, buf.length, pos);
      const nl = buf.indexOf(0x0a);
      parts.push(nl >= 0 ? buf.subarray(0, nl) : buf);
      len += nl >= 0 ? nl : buf.length;
      if (nl >= 0) break;
      pos += buf.length;
      if (len > LINE_MAX) return null;
    }
    let rec;
    try { rec = JSON.parse(Buffer.concat(parts, len).toString('utf8')); } catch { return null; }
    if (!rec || rec.type !== 'user' || rec.isSidechain || !rec.message || !Array.isArray(rec.message.content)) return null;
    const blocks = rec.message.content.filter((b) => b && b.type === 'tool_result' && b.tool_use_id);
    const block = blocks.find((b) => b.tool_use_id === id);
    if (!block) return null;
    return { block, tur: blocks.length === 1 ? rec.toolUseResult : null };
  } catch { return null; } finally { fs.closeSync(fd); }
}

/** A call's output whole, by its ref: { text, lines, cut } or null. */
export function traceOutput(file, ref) {
  const r = resultAt(file, ref);
  if (!r) return null;
  const { text } = resultParts(r.block, r.tur);
  const t = String(text || '');
  return { text: t.length > OUTPUT_MAX ? t.slice(0, OUTPUT_MAX) : t, lines: linesOfText(t).length, cut: t.length > OUTPUT_MAX };
}

/** A picture a call looked at, by its ref: { type, bytes } or null. */
export function traceImage(file, ref) {
  const r = resultAt(file, ref);
  if (!r) return null;
  const c = r.block.content;
  const b = Array.isArray(c) ? c.find((x) => x && x.type === 'image' && x.source && x.source.type === 'base64' && IMAGE_TYPES.has(x.source.media_type)) : null;
  if (!b) return null;
  const data = String(b.source.data || '');
  if (data.length > Math.ceil(IMAGE_MAX / 3) * 4 + 4) return null;
  const bytes = Buffer.from(data, 'base64');
  if (!bytes.length || bytes.length > IMAGE_MAX) return null;
  return { type: b.source.media_type, bytes };
}

// For tests.
export function _reset() { files.clear(); }
export const _internal = { runResult, preview, files };
