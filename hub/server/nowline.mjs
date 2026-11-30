// A working session's Now line, and what the person last asked it (the
// Desk's working-session panel, the desk6 picture A; the board's and the
// phone's line for a working session, server/state.mjs describe).
//
// The Now line is what the session is doing, in the best words the hub
// already reads, never its title (2026-11-27: the Desk said "Now: Ravenry
// brief hand-off", the session's title again, while it packaged a release):
//
// 1. its terminal's busy line, when that says something: a spinner line
//    that names the step ("Testing the detector on the strums", a to-do's
//    own words), without its timer; one word ("Working", "Pondering") says
//    nothing;
// 2. else the first sentence of what it last wrote in this turn (after the
//    last prompt it got: a reply to an earlier ask is not what it does now);
// 3. else the description of the tool it runs (or ran in the last 15
//    minutes): "Bump, package, stage and verify 0.1.85";
// 4. else nothing: the client says it is working, in its own words.
//
// `tool` is the description of the tool that runs now (its call made, no
// result yet), said under the line when it is not the line itself. `at` is
// when the line's words were written (the text's time, the tool's call),
// else when the turn began: "for 6 min". `since` is when the turn began
// (its prompt, else when the session started working): the chat's
// "working 40 s". A session still working after its turn ended in its
// transcript (waiting for a background agent it started, a stop hook at
// work) began that busy state when the turn ended, or later as the hub saw
// it (busySince): never its prompt, which may be an hour before (the chat
// said "working 41 min" under a reply written a minute before).
//
// What the person asked is their own last message to it: a prompt they
// typed, one they queued while it worked, or one the Desk typed for them;
// never a line Ravenry typed for them (a card's answer, the ask for a
// done-when, the line that tells a session where its checks are: hubLine).

import { isCardLine } from './cardanswer.mjs';

const TOOL_FRESH_MS = 15 * 60000;
/** The most of a Now line, in characters. */
export const NOW_MAX = 120;
/** The most of the person's ask the Desk quotes, in characters. */
export const ASK_MAX = 240;

// The lines Ravenry types into a session that are not the person talking:
// a card's answer (server/cardanswer.mjs), the ask for a done-when
// (server/checkdrafts.mjs ASK_LINE), the line a session made a piece of
// work is told (server/works.mjs makeLine). Kept here as their openings, so
// the transcript's reader needs neither module; hub tools test they agree.
const HUB_OPENINGS = [
  'Draft a done-when for your current work: ',
  'Your done-when checks are now in the plan "',
];

/** Whether a prompt is a line Ravenry typed, not the person's own words. */
export function isHubLine(text) {
  const t = String(text || '').trimStart();
  return isCardLine(t) || HUB_OPENINGS.some((o) => t.startsWith(o));
}

const one = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/** Words cut at a word under `max` characters, with "..." when cut. */
export function cut(s, max) {
  const t = one(s);
  if (t.length <= max) return t;
  return t.slice(0, max - 3).replace(/\s+\S*$/, '').replace(/[\s,;:.]+$/, '') + '...';
}

// Markdown to plain words: code, emphasis, links, headings and list marks off.
function plainWords(md) {
  return String(md || '')
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, '');
}

/**
 * The first sentence of a text, plain, at most `max` characters. A "." in a
 * number or a file name ("0.1.85", "app.log") does not end a sentence.
 */
export function firstSentence(text, max = NOW_MAX) {
  const para = plainWords(text).split(/\n\s*\n/).map(one).find(Boolean) || '';
  const m = para.match(/^(?:[^.!?]|[.!?]+(?=[^\s.!?"'”’)]))+[.!?]*/);
  const s = (m ? m[0] : para).trim().replace(/:$/, '');
  return cut(s, max);
}

/** A terminal's busy line as words: no timer, no trailing ellipsis; '' when it names no step. */
export function busyWords(line) {
  const t = one(line)
    .replace(/\s*\([^()]*(?:esc to interrupt|\d+s\b)[^()]*\)\s*$/i, '')
    .replace(/(?:…|\.\.\.)$/, '')
    .replace(/^Last:\s*/, '')
    .trim();
  // One word ("Working", "Pondering", "Clauding") is the spinner's, not a step.
  return /\s/.test(t) ? cut(t, NOW_MAX) : '';
}

/** The tool a transcript shows running now (its call, no result yet): its description, or null. */
export function runningTool(t) {
  const lt = t && t.lastTool;
  if (!lt || !lt.what || t.lastToolDoneAt) return null;
  return one(lt.what);
}

const ms = (iso) => { const v = Date.parse(iso || ''); return Number.isFinite(v) ? v : -Infinity; };

/**
 * When a working session's busy state began, from its transcript summary
 * and `since` (when the hub says it began working): its turn's prompt while
 * that turn runs in the transcript; once the turn ended (after its prompt,
 * nothing written since), the latest of that end, a message typed after it
 * and `since`. A background agent is started inside its turn, so waiting
 * for it begins at the latest when the turn ends (seconds after it was
 * started, in the 2026-11-30 session). Null when nothing says.
 */
export function busySince(t, since = null) {
  const end = t && t.lastTurnEndAt;
  const ended = !!end && !t.inTurn && ms(end) >= ms(t.lastPromptAt);
  if (!ended) return (t && t.lastPromptAt) || since || null;
  return [end, t.lastQueuedAt, since].filter(Boolean).reduce((a, b) => (ms(b) > ms(a) ? b : a));
}

/**
 * A working session's Now line from its transcript summary (server/
 * transcript.mjs) and its terminal's busy line: { text, from, at, tool, since }.
 * `from`: live (its terminal's busy line), said, tool, or '' (nothing to say).
 */
export function nowOf(t, busyLine, { now = Date.now(), since = null } = {}) {
  const turnAt = busySince(t, since);
  const running = runningTool(t);
  const tool = running ? cut(running, 160) : null;
  const busy = busyWords(busyLine);
  if (busy) return { text: busy, from: 'live', at: turnAt, tool: tool && tool !== busy ? tool : null, since: turnAt };
  // What it wrote in this turn: after the last prompt it got.
  const fresh = t && t.lastText && (!t.lastPromptAt || (t.lastTextAt && t.lastTextAt >= t.lastPromptAt));
  const said = fresh ? firstSentence(t.lastText) : '';
  if (said) return { text: said, from: 'said', at: t.lastTextAt || turnAt, tool, since: turnAt };
  const lt = t && t.lastTool;
  const recent = lt && lt.what && (running || (t.lastToolAt && now - Date.parse(t.lastToolAt) < TOOL_FRESH_MS));
  if (recent) return { text: cut(lt.what, NOW_MAX), from: 'tool', at: t.lastToolAt || turnAt, tool: null, since: turnAt };
  return { text: '', from: '', at: turnAt, tool: null, since: turnAt };
}

/** What the person last asked the session, from its transcript summary: { text, at, full } or null. */
export function askOf(t) {
  const a = t && t.lastAsk;
  if (!a || !a.text) return null;
  // A pasted screenshot is written as "[Image #7]" (and sometimes its source path):
  // counted, never quoted back as words.
  const pics = (a.text.match(PICTURE_MARK) || []).filter((m) => /^\[Image #/.test(m)).length;
  const full = one(plainWords(a.text.replace(PICTURE_MARK, ' ')));
  if (!full && !pics) return null;
  return { text: cut(full, ASK_MAX), at: a.at || null, cut: full.length > ASK_MAX, pictures: pics };
}
const PICTURE_MARK = /\[Image #\d+\]|\[Image: source: [^\]]*\]/g;
