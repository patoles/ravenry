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
// 2. The piece of work it belongs to (server/works.mjs): its plan's title,
//    made short the same way.
// 3. The hand-off it continues: the headline of the newest entry in the
//    Hand-off section of the file its first message names, made a short
//    name of a few words (shortName: "Paddle Billing", not its status).
//    The brief's Hand-off log is the chain itself: each session that hands
//    off adds a dated entry at its top, so the newest entry is where the
//    work stands. A session that handed off is named by the newest entry
//    up to its last activity (its own hand-off), not by its successor's.
// 4. The brief's Goal, made short the same way (a new project's first
//    session, or a brief with no hand-off yet).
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
import { sentencesOf, onlyNamesASession } from './handoffline.mjs';

// Ravenry's own first messages (server/index.mjs resumePrompt, server/
// sessionstart.mjs plan, server/create.mjs), each with the file it names.
const FORMS = [
  { kind: 'handoff', re: /^Read the Hand-off section of (.+?) and continue from it\./ },
  { kind: 'brief', re: /^Read (.+?) \(Hand-off section first\) and continue\./ },
  { kind: 'milestone', re: /^Read (.+?)(?: and start on the first milestone\.| and look through this project\.|, write its first milestone from the goal )/ },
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

// The words a short name is made by (2026-11-29, the maintainer picked
// "Short headline": "Paddle Billing", "Pipeline board by batch"). Plain
// lists, no model: a name says what the work is, never how it stands.
const set = (s) => new Set(s.split(' '));
// Where a name ends: a verb or a word of status, a relative word, a link.
const STOP = set('is are was were be been being has have had will would can could should may might ' +
  'now still then so but because after before until while when where which who whom whose that ' +
  'runs run running works work working replaces replace replaced saves save loads load loaded ready live done ' +
  'installed install shipped ships ship deployed deploys deploy merged merges passes pass passed fails failed ' +
  'follows follow followed shows show shown reads read lands landed landing-in looks look needs need waits wait ' +
  'goes go went keeps keep kept stays stay opens open opened starts start started stops stopped ' +
  'handled fixed added built moved made taking using inspired based covering including left next pending');
// Said after "is" or "are" and before "by", "for" or "per": dropped with
// it, the rest kept ("Pipeline board is split by batch" -> by batch).
// "with" too: "The app is built with the new sparks" -> App with new sparks.
const PARTICIPLE = /^(?:[a-z]+(?:ed|en)|split|set|cut|put|run|built|made|done|shown|sent|kept|left|read|laid|sorted)$/i;
const KEEP_AFTER = set('by for per with');
// A first word that only says what was done ("Moved", "Making", "Fix").
const LEAD = set('moved move moving made make making built build building shipped ship shipping added add adding ' +
  'fixed fix fixing wrote write writing created create creating finished finish finishing started start starting ' +
  'reworked rework reworking set setting ported port porting wired wire wiring redid redo cleaned clean ' +
  'discuss discussing explore exploring plan planning track tracking try trying improve improving');
// Words a name does without: articles and possessives.
const DROP = set('the a an your our my their its his her this these those');
// A goal's "project to" / "app for" before what it is about.
const GENERIC = set('project app tool game place space site page');
// A last word a cut must not leave behind.
const DANGLING = set('and or of to for in on at with by from into the a an per vs + & -');
// Little words a long phrase is cut before, and words that never end a name.
const PREP = set('of to for in on at with by from into per');
const TAIL = set('when while where that which who whose because so but then now');
// Said between a project's name and its status ("Ravenry is now signed").
const AUX = set('is are was were has have had been being now still also already');
const low = (x) => String(x || '').toLowerCase().replace(/[.,;:!?"'`]+$/g, '');
const possessive = (x) => /^[A-Za-z][\w-]*['\u2019]s$/.test(x.replace(/[.,;:]+$/, ''));

/** The longest short name, in characters. */
export const SHORT = 32;

/**
 * A short name of a few words for a line (a Hand-off headline, a Goal, a
 * piece of work's title): what the work is, not its status. Its first
 * sentence that says more than a session's name, up to its first "; ",
 * without brackets, a "Label:" in front, "I'd like to", a first verb,
 * articles and possessives; ended at the first verb or status word (a
 * participle after "is" before "by"/"for" is dropped and the rest kept);
 * past SHORT characters, cut at " and ", a comma or "/", then at a word,
 * never inside one. Only `project` (its name) or one word left: the status
 * kept instead. '' when nothing is left.
 */
export function shortName(text, { names = null, max = SHORT, project = null } = {}) {
  const sent = sentencesOf(plainText(text)).find((x) => !onlyNamesASession(x, names)) || '';
  let t = withoutBrackets(firstClause(sent)).replace(/[\s.:;,!?]+$/, '');
  // "Paddle (sandbox): Paddle Billing ...", "Round 17: legal pages ...": the label off.
  const colon = /^([^:]{1,40}):\s+(\S.*)$/.exec(t);
  if (colon && colon[1].split(/\s+/).length <= 4) t = colon[2];
  t = t.replace(/^(?:i'd|i would|i|we'd|we|let's)\s+(?:like|want|love|need|would like)?\s*(?:to\s+)?/i, '')
    .replace(/^(?:this|the) session\s+/i, '');
  const w = t.split(/\s+/).filter(Boolean);
  // Its first verbs, articles and possessives, a goal's "project to".
  for (let n = 0; n < 4 && w.length > 1; n++) {
    const x = low(w[0]);
    if (LEAD.has(x) || DROP.has(x) || possessive(w[0])) { w.shift(); continue; }
    if (GENERIC.has(x) && /^(?:to|for|that|which|where)$/.test(low(w[1])) && w.length > 2) { w.splice(0, 2); continue; }
    break;
  }
  // Ended at the first verb or status word.
  const out = [];
  for (let i = 0; i < w.length; i++) {
    const x = low(w[i]);
    if (out.length && (x === 'is' || x === 'are') && PARTICIPLE.test(low(w[i + 1])) && KEEP_AFTER.has(low(w[i + 2]))) { i++; continue; }
    if (out.length && STOP.has(x)) break;
    if (DROP.has(x) || possessive(w[i])) continue;
    out.push(w[i].replace(/[,;:]+$/, (m) => (i === w.length - 1 ? '' : m)));
  }
  const name = fit(out.join(' '), max);
  // Only the project's own name, or one vague word ("Ravenry", "Landing"):
  // the status kept, made short the same way ("Signed by Apple", "Landing
  // shows the account"). The project's name in front goes, with the "is
  // now" after it.
  const isProject = !!(project && name && name.toLowerCase() === String(project).trim().toLowerCase());
  if (name && (isProject || !/\s/.test(name))) {
    let rest = w.slice();
    if (isProject) {
      const pw = String(project).trim().split(/\s+/).length;
      let i = pw;
      while (i < rest.length && AUX.has(low(rest[i]))) i++;
      if (i > pw && i < rest.length) rest = rest.slice(i);
    }
    const whole = fit(rest.join(' '), max);
    if (whole && /\s/.test(whole) && (!project || whole.toLowerCase() !== String(project).trim().toLowerCase())) return whole;
  }
  return name;
}

// A name to at most `max` characters: up to " and ", a comma, a slash or a
// plus when a few words are before it; then whole words, a phrase cut short
// ("... for new payment") going whole up to its little word; never a word
// cut, never a little word left at its end. Capitalised; '' when empty.
function fit(text, max) {
  let t = String(text || '').replace(/[\s,;:]+$/, '');
  if (t.length > max) {
    const at = [' and ', ', ', ' / ', '/', ' + ', ' & '].map((sep) => t.indexOf(sep)).filter((i) => i >= 3).sort((a, b) => a - b)[0];
    if (at != null) t = t.slice(0, at);
  }
  if (t.length > max) {
    const ws = t.split(' ');
    while (ws.length > 1 && ws.join(' ').length > max) ws.pop();
    const small = ws.map((x, i) => (i >= 2 && PREP.has(low(x)) ? i : -1)).filter((i) => i > 0).pop();
    t = (small ? ws.slice(0, small) : ws).join(' ');
  }
  const ws = t.split(' ').filter(Boolean);
  while (ws.length > 1 && (DANGLING.has(low(ws[ws.length - 1])) || TAIL.has(low(ws[ws.length - 1])))) ws.pop();
  t = ws.join(' ').replace(/[\s,;:/-]+$/, '');
  if (!t || DANGLING.has(low(t))) return '';
  return t.charAt(0).toUpperCase() + t.slice(1);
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
 * machine: no file is read); project (its project's name, never a name alone).
 */
export function topicFor(prompt, { sessionId = null, own = {}, work = null, folders = [], until = null, names = null, remote = false, project = null } = {}) {
  const rp = ravenryPrompt(prompt);
  if (!rp) return undefined;
  const mine = ownTitle(sessionId, { ...own, prompt });
  if (mine) return mine;
  if (work && String(work).trim()) return shortName(work, { names, project }) || String(work).trim().slice(0, SHORT).replace(/\s+\S*$/, '');
  if (remote) return null;
  for (const file of candidates(rp.file, folders)) {
    const b = readParsed(file);
    if (!b) continue;
    const e = entryFor(b.handoff, until);
    const fromEntry = e ? shortName(e.text, { names, project }) : '';
    if (fromEntry) return fromEntry;
    const goal = b.goal ? shortName(b.goal, { names, project }) : '';
    if (goal) return goal;
  }
  return null;
}

// For tests.
export function _reset() { born.clear(); briefs.clear(); }
