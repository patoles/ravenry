// The name a session shows when Ravenry typed its first message (2026-11-29,
// the maintainer: "every handed off session has a similar name that has no
// relation to the actual topic").
//
// An assistant names a conversation after its first message: Claude Code's
// title (the transcript's ai-title, which it also puts on its terminal tab)
// is written once from it and never again (measured: 919 ai-title records
// in an 11-day transcript, every one the same words); Codex's thread is that
// message's own words; OpenCode's title is made from it. A session the
// board started after a hand-off, from a project's brief or for a new
// project begins with Ravenry's own words ("Read the Hand-off section of
// HANDOFF.md and continue from it."), so every such session was called
// "HANDOFF.md hand-off section", "Ravenry brief hand-off", "BRIEF.md first
// milestone". The hub names it after the work instead, in this order:
//
// 1. A name of its own: a Claude Code conversation renamed (its transcript's
//    custom-title, /rename or --name), or any assistant's title that changed
//    after the board first saw it (not the one its first message gave).
// 2. The piece of work it belongs to (server/works.mjs): its plan's title.
// 3. The hand-off it continues: the headline of the newest entry in the
//    Hand-off section of the file its first message names, cut to a name.
//    The brief's Hand-off log is the chain itself: each session that hands
//    off adds a dated entry at its top, so the newest entry is where the
//    work stands. A session that handed off is named by the newest entry
//    up to its last activity (its own hand-off), not by its successor's.
// 4. The brief's Goal (a new project's first session, or a brief with no
//    hand-off yet).
// Nothing found (the file is gone or on another machine): null, and the
// caller names it after its worktree or project, never after the prompt.
//
// Every client (the Mac's sidebar and Desk, the phone, notifications and
// push) shows the state's session `topic`, so this is the one place.
// Node built-ins plus the brief and hand-off line parsers; tested in
// hub/tools/session-topic-test.mjs.

import fs from 'node:fs';
import path from 'node:path';
import { parseBrief } from './brief.mjs';
import { sentencesOf, onlyNamesASession, cutAtWord } from './handoffline.mjs';

/** The longest name, in characters ("…" at a cut). */
export const MAX = 72;

// Ravenry's own first messages (server/index.mjs resumePrompt, server/
// sessionstart.mjs plan, server/create.mjs), each with the file it names.
const FORMS = [
  { kind: 'handoff', re: /^Read the Hand-off section of (.+?) and continue from it\./ },
  { kind: 'brief', re: /^Read (.+?) \(Hand-off section first\) and continue\./ },
  { kind: 'milestone', re: /^Read (.+?) and start on the first milestone\./ },
  { kind: 'worktree', re: /^You work in your own git worktree, / },
];

/** Whether a first message is one Ravenry typed: { kind, file } (file null when it names none), or null. */
export function ravenryPrompt(text) {
  const t = String(text || '').trim();
  for (const f of FORMS) {
    const m = f.re.exec(t);
    if (m) return { kind: f.kind, file: m[1] ? m[1].trim() : null };
  }
  return null;
}

// The files a prompt's file stands for: "BRIEF.md (or HANDOFF.md)" when the
// hand-off recorded none; relative to the session's folder, then the project's.
function candidates(file, folders) {
  if (!file) return [];
  const names = /^BRIEF\.md \(or HANDOFF\.md\)$/.test(file) ? ['BRIEF.md', 'HANDOFF.md'] : [file];
  const out = [];
  for (const n of names) {
    if (path.isAbsolute(n)) out.push(n);
    else for (const d of folders) if (d) out.push(path.resolve(d, n));
  }
  return [...new Set(out)];
}

// Each file read once per change (size and time), as the board ticks.
const briefs = new Map();
function readParsed(file) {
  let st;
  try { st = fs.statSync(file); } catch { briefs.delete(file); return null; }
  if (!st.isFile()) return null;
  const hit = briefs.get(file);
  if (hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs) return hit.value;
  let value = null;
  try {
    const md = fs.readFileSync(file, 'utf8');
    value = parseBrief(md);
    // A HANDOFF.md with no "## Hand-off" heading is the hand-off itself:
    // its bullets are the entries.
    if (!value.handoff.length && /^HANDOFF/i.test(path.basename(file))) value = parseBrief('## Hand-off\n' + md.replace(/^#.*$/gm, ''));
  } catch { value = null; }
  briefs.set(file, { size: st.size, mtimeMs: st.mtimeMs, value });
  if (briefs.size > 200) briefs.delete(briefs.keys().next().value);
  return value;
}

// An entry's date ("2026-11-26" or "2026-11-26 00:16"), local time as the
// sessions write it; a date alone is that day's start. NaN when none.
export function entryTime(when) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(String(when || ''));
  if (!m) return NaN;
  return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0).getTime();
}

/**
 * The entry a session is named by: the newest dated one at or before
 * `until` (ms; null for now), else the first one listed when none has a date.
 */
export function entryFor(entries, until = null) {
  const list = (entries || []).filter((e) => e && String(e.text || '').trim());
  const dated = list.filter((e) => Number.isFinite(entryTime(e.when)));
  if (!dated.length) return list[0] || null;
  const fit = dated.filter((e) => until == null || entryTime(e.when) <= until);
  // Nothing written by then (a clock or a date off): the oldest one.
  const pool = fit.length ? fit : [dated.reduce((a, b) => (entryTime(b.when) < entryTime(a.when) ? b : a))];
  return pool.reduce((a, b) => (entryTime(b.when) > entryTime(a.when) ? b : a));
}

const plainText = (md) => String(md || '')
  .replace(/```[\s\S]*?```/g, ' ')
  .replace(/\*\*([^*]+)\*\*/g, '$1')
  .replace(/__([^_]+)__/g, '$1')
  .replace(/`([^`]+)`/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .replace(/\s+/g, ' ')
  .trim();

// The text before the first "; " (or a dash between words) outside brackets.
function firstClause(s) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if ((c === ')' || c === ']' || c === '}') && depth > 0) depth--;
    else if (depth === 0 && i > 0 && ((c === ';' && s[i + 1] === ' ') || ((c === '\u2014' || c === '\u2013') && s[i - 1] === ' '))) return s.slice(0, i);
  }
  return s;
}

// A bracketed part at the end ("... Payments (local code; not deployed)"): off.
function withoutTrailingBrackets(s) {
  let t = s.trim();
  for (let n = 0; n < 3 && /[)\]]$/.test(t); n++) {
    const close = t[t.length - 1];
    const open = close === ')' ? '(' : '[';
    let depth = 0, at = -1;
    for (let i = t.length - 1; i >= 0; i--) {
      if (t[i] === close) depth++;
      else if (t[i] === open && --depth === 0) { at = i; break; }
    }
    if (at <= 0) break;
    t = t.slice(0, at).trim();
  }
  return t;
}

// Every bracketed part off (balanced; an unclosed one runs to the end).
function withoutBrackets(s) {
  let out = '', depth = 0;
  for (const c of s) {
    if (c === '(' || c === '[') { depth++; continue; }
    if ((c === ')' || c === ']') && depth > 0) { depth--; continue; }
    if (!depth) out += c;
  }
  return out.replace(/\s+([,;:.])/g, '$1').replace(/\s+/g, ' ').trim();
}

/**
 * A name from a line of words (a Hand-off headline, a Goal): its first
 * sentence that says more than a session's name, up to its first "; ",
 * without a bracketed part at the end, cut at a word to MAX. '' when none.
 */
export function nameOfText(text, { names = null, max = MAX } = {}) {
  const sent = sentencesOf(plainText(text)).find((x) => !onlyNamesASession(x, names)) || '';
  let t = withoutTrailingBrackets(firstClause(sent)).replace(/^(?:this|the) session\s+/i, '').replace(/[\s.:;,]+$/, '');
  // Too long with its bracketed parts: without them, so a cut never ends inside one.
  if (t.length > max) t = withoutBrackets(t);
  // Still too long: up to its first comma, when that leaves a few words.
  if (t.length > max) { const c = t.indexOf(', ', 20); if (c > 0 && c <= max) t = t.slice(0, c); }
  if (!t) return '';
  return cutAtWord(t.charAt(0).toUpperCase() + t.slice(1), max);
}

// ------------------------------------------------------------ a title of its own

// The first title the board saw for each session (this hub's run): one the
// assistant shows later that differs from it is a rename.
const born = new Map();
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().replace(/(?:…|\.\.\.)$/, '').trim().toLowerCase();

/**
 * The session's own name, when it has one beyond what its first message
 * gave it: `custom` (Claude Code's custom-title) as it is; else `title` (its
 * tab's topic or its transcript's title) once it differs from the first one
 * seen, is not the ai-title its first message made (`aiTitle`) and is not
 * that message's own words (`prompt`, a Codex thread). Null otherwise.
 */
export function ownTitle(sessionId, { custom = null, title = null, aiTitle = null, prompt = null } = {}) {
  if (custom && String(custom).trim()) return String(custom).trim();
  const t = String(title || '').trim();
  if (!t) return null;
  if (aiTitle && norm(t) === norm(aiTitle)) return null;
  if (prompt && norm(prompt).startsWith(norm(t))) return null;
  if (!sessionId) return null;
  if (!born.has(sessionId)) {
    born.set(sessionId, norm(t));
    if (born.size > 2000) born.delete(born.keys().next().value);
    return null;
  }
  return norm(t) !== born.get(sessionId) ? t : null;
}

// ------------------------------------------------------------ the name

/**
 * The name of a session whose first message `prompt` is Ravenry's own, or
 * undefined when it is not (the caller keeps its usual name). null: Ravenry's,
 * but nothing to name it by (the caller says its worktree or project).
 *
 * opts: sessionId; own ({ custom, title, aiTitle }, see ownTitle); work (its
 * piece of work's title, or null); folders (the session's folder, then its
 * project's: where a relative file is); until (ms: a handed-off session's
 * last activity, null for one still going); names (the session names the
 * board knows, skipped in a headline); remote (its files are on another
 * machine: no file is read).
 */
export function topicFor(prompt, { sessionId = null, own = {}, work = null, folders = [], until = null, names = null, remote = false } = {}) {
  const rp = ravenryPrompt(prompt);
  if (!rp) return undefined;
  const mine = ownTitle(sessionId, { ...own, prompt });
  if (mine) return mine;
  if (work && String(work).trim()) return cutAtWord(String(work).trim(), MAX);
  if (remote) return null;
  for (const file of candidates(rp.file, folders)) {
    const b = readParsed(file);
    if (!b) continue;
    const e = entryFor(b.handoff, until);
    const fromEntry = e ? nameOfText(e.text, { names }) : '';
    if (fromEntry) return fromEntry;
    const goal = b.goal ? nameOfText(b.goal, { names }) : '';
    if (goal) return goal;
  }
  return null;
}

// For tests.
export function _reset() { born.clear(); briefs.clear(); }
