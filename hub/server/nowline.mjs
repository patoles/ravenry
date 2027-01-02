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

import fs from 'node:fs';
import path from 'node:path';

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

// ------------------------------------------------------------ background work
//
// A session waiting on the agents (or the commands) it started in the
// background said only "Waiting for 5 background agents to finish" (Claude
// Code's spinner; 2026-12-01: "this bring no useful info"). Its transcript
// knows each one (server/transcript.mjs bg): what it does, when it started,
// and when it finished, was stopped or failed. The Now line says what they
// do and how far along they are: "5 agents working: Fix image paste on the
// Mac, Build notifications A, +3", or once some are done "3 of 5 agents done
// · Fix image paste on the Mac, +1": the ones still at work, the most
// recently started first, cut by whole names to the room.
//
// The ones counted are this wave: every one still at work, and those that
// finished after the oldest of them started (they ran beside it). An agent
// waiting on its own background work is still at work.

const BG_SHOW = 12;
const atWork = (x) => x.state === 'running' || x.state === 'waiting';

// An agent the transcript still has at work that has given no sign for
// QUIET_MS (no notification, no report, and its own transcript,
// <session>/subagents/agent-<id>.jsonl, not written since): its end never
// reached the session (a session restarted, a notification lost). It is not
// said to be done, nor still running for days: "silent for 18 hours", its
// state `quiet`, `lastAt` its last sign, and the line no longer counts it at
// work (2026-12-09: "some seem unrelated to the current tasks").
export const QUIET_MS = 60 * 60 * 1000;

/** When an agent last showed it was at work: its own transcript's last write (ms), or null. */
export function agentSign(t, x) {
  if (!t || !t.path || !x || !x.agentId || !/^[\w-]+$/.test(x.agentId)) return null;
  try { return fs.statSync(path.join(t.path.replace(/\.jsonl$/, ''), 'subagents', `agent-${x.agentId}.jsonl`)).mtimeMs; } catch { return null; }
}

// The rows as they stand at `now`: one at work with no sign for QUIET_MS, quiet.
function bgNow(all, t, now, signOf) {
  return all.map((x) => {
    if (!x || x.kind !== 'agent' || !atWork(x)) return x;
    let last = Math.max(ms(x.at), ms(x.lastAt));
    if (now - last < QUIET_MS) return x;
    const own = signOf(t, x);
    if (Number.isFinite(own)) last = Math.max(last, own);
    if (now - last < QUIET_MS) return x;
    return { ...x, state: 'quiet', lastAt: new Date(last).toISOString() };
  });
}

/**
 * The background work a session waits on, from its transcript summary: the
 * agents when any is at work, else the commands; null when nothing runs.
 * { kind: 'agent' | 'command', running, done, total, head, short, names, items }:
 * `head` the line's opening ("5 agents working: ", "3 of 5 agents done · "),
 * `short` the same where room is short ("2 of 5 done · "), `names` the
 * ones at work, newest first (the line puts them after it, as many whole
 * names as fit, then "+N"), `items` the wave newest first, at
 * most BG_SHOW: { id, what, state (running, waiting, done, stopped,
 * failed, quiet), at, endAt, resultAt, lastAt }. A quiet one is in the
 * wave when its last sign came after the oldest at work started, and is
 * counted neither at work nor done. A command that only runs (a dev server,
 * a log tail: server/bgjobs.mjs onlyRuns) is never waited on, so never in
 * it; `waits`, the task ids a session whose turn ended waits on, leaves out
 * any other command at work too (its end never reached the transcript).
 */
export function bgOf(t, { agents = null, now = Date.now(), signOf = agentSign, waits = null } = {}) {
  const all = bgNow((t && Array.isArray(t.bg)) ? t.bg : [], t, now, signOf)
    .filter((x) => !(x && x.kind === 'command' && atWork(x) && (x.only || (waits && !waits.includes(x.task)))));
  for (const kind of ['agent', 'command']) {
    let list = all.filter((x) => x && x.kind === kind);
    // Claude Code counts the agents it waits on: one the transcript still has at work past that count (its
    // notification never read) is left out, the oldest first.
    if (kind === 'agent' && Number.isInteger(agents) && agents > 0) {
      const old = list.filter(atWork).sort((a, b) => ms(b.at) - ms(a.at)).slice(agents);
      if (old.length) list = list.filter((x) => !old.includes(x));
    }
    const live = list.filter(atWork);
    if (!live.length) continue;
    const from = Math.min(...live.map((x) => ms(x.at)));
    const wave = list.filter((x) => atWork(x) || ms(x.endAt) >= from || (x.state === 'quiet' && ms(x.lastAt) >= from)).sort((a, b) => ms(b.at) - ms(a.at));
    const quiet = wave.filter((x) => x.state === 'quiet').length;
    const running = live.length, total = wave.length, done = total - running - quiet;
    const noun = kind === 'agent' ? ['agent', 'agents'] : ['command', 'commands'];
    const head = done > 0 ? `${done} of ${total} ${noun[1]} done · `
      : running === 1 ? (kind === 'agent' ? 'Agent working: ' : 'Command running: ')
        : `${running} ${noun[1]} ${kind === 'agent' ? 'working' : 'running'}: `;
    // Where room is short: "2 of 5 done · ", "5 working: ".
    const short = done > 0 ? `${done} of ${total} done · ` : running === 1 ? head : `${running} ${kind === 'agent' ? 'working' : 'running'}: `;
    const names = wave.filter(atWork).map((x) => one(x.what));
    const items = wave.slice(0, BG_SHOW).map((x) => ({ id: x.id, what: one(x.what), state: x.state, at: x.at || null, endAt: x.endAt || null, resultAt: x.resultAt || null, lastAt: x.lastAt || null }));
    return { kind, running, done, total, head, short, names, items };
  }
  return null;
}

/**
 * The line for `bg` in at most `max` characters: its head, then as many of
 * the names as fit whole, then "+N" for the rest; never only the count (one
 * name cut short when even that does not fit).
 */
export function bgLine(bg, max = NOW_MAX) {
  if (!bg || !bg.names || !bg.names.length) return '';
  const n = bg.names.length;
  for (let k = n; k >= 1; k--) {
    const s = bg.head + bg.names.slice(0, k).join(', ') + (k < n ? `, +${n - k}` : '');
    if (s.length <= max) return s;
  }
  const more = n > 1 ? `, +${n - 1}` : '';
  const head = bg.short && (bg.head + bg.names[0] + more).length > max ? bg.short : bg.head;
  if ((head + bg.names[0] + more).length <= max) return head + bg.names[0] + more;
  return head + cut(bg.names[0], Math.max(12, max - head.length - more.length)) + more;
}

/** Whether a terminal's busy line is Claude Code's wait for its background work ("Waiting for 5 background agents to finish"). */
export const isBgWait = (line) => /^(?:[^\w\s]\s+)?Waiting for \d+ background/i.test(one(line));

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

// What a turn that a notification started does first.
const readingLine = (x) => cut(x.kind === 'agent' ? `Reading the report of ${x.what}` : `Reading the output of ${x.what}`, NOW_MAX);

/**
 * A working session's Now line from its transcript summary (server/
 * transcript.mjs) and its terminal's busy line: { text, from, at, tool, since }.
 * `from`: live (its terminal's busy line), said, tool, or '' (nothing to say).
 * `waits`: the background work it waits on, its turn over ({ ids, n },
 * server/bgjobs.mjs waitsOn): the line says that, never its last words.
 */
export function nowOf(t, busyLine, { now = Date.now(), since = null, waits = null } = {}) {
  const turnAt = busySince(t, since);
  const running = runningTool(t);
  const tool = running ? cut(running, 160) : null;
  // Waiting on its background work (Claude Code's "Waiting for 5 background agents to finish", or its turn
  // over while they run): what they do and how far along they are, never only their count.
  const waitN = /Waiting for (\d+) background agents?/i.exec(one(busyLine));
  const bg = bgOf(t, { agents: waitN ? Number(waitN[1]) : null, now, waits: waits ? waits.ids : null });
  if (bg && (waits || isBgWait(busyLine) || (t && !t.inTurn && !running))) {
    return { text: bgLine(bg), from: 'bg', at: turnAt, tool: null, since: turnAt, bg };
  }
  if (waits && waits.reading) return { text: readingLine(waits.reading), from: 'notice', at: waits.reading.at, tool: null, since: turnAt };
  if (waits) return { text: waits.n > 1 ? `Waiting on ${waits.n} background tasks` : 'Waiting on a background task', from: 'bg', at: turnAt, tool: null, since: turnAt };
  const busy = busyWords(busyLine);
  // `next`: the line without the busy line, for where that names a step it is not on (a to-do of its own list that is
  // its plan's gate, waiting on the person: server/works.mjs pastGate).
  if (busy && !isBgWait(busyLine)) return { text: busy, from: 'live', at: turnAt, tool: tool && tool !== busy ? tool : null, since: turnAt, next: nowOf(t, '', { now, since }) };
  // This turn began at its prompt, or later at a notification that started it (an agent or a command reported back):
  // what it wrote or ran before that is not what it does now.
  const notice = t && t.lastNotice && ms(t.lastNotice.at) > ms(t.lastPromptAt) ? t.lastNotice : null;
  const turnStart = notice ? notice.at : t && t.lastPromptAt;
  // What it wrote in this turn: after the last prompt it got.
  const fresh = t && t.lastText && (!turnStart || (t.lastTextAt && t.lastTextAt >= turnStart));
  const said = fresh ? firstSentence(t.lastText) : '';
  if (said) return { text: said, from: 'said', at: t.lastTextAt || turnAt, tool, since: turnAt };
  const lt = t && t.lastTool;
  const recent = lt && lt.what && (running || (t.lastToolAt && now - Date.parse(t.lastToolAt) < TOOL_FRESH_MS && (!notice || ms(t.lastToolAt) >= ms(notice.at))));
  if (recent) return { text: cut(lt.what, NOW_MAX), from: 'tool', at: t.lastToolAt || turnAt, tool: null, since: turnAt };
  // Nothing written or run yet in this turn: what started it, an agent's report or a command's end, or the
  // person's own message (Claude Code's spinner says only "Thinking").
  if (notice && t.inTurn) {
    return { text: readingLine(notice), from: 'notice', at: notice.at, tool: null, since: turnAt };
  }
  const ask = t && t.lastAsk && t.inTurn && t.lastAsk.at && t.lastAsk.at === t.lastPromptAt ? firstSentence(t.lastAsk.text, 80) : '';
  if (ask) return { text: `Thinking about "${ask}"`, from: 'ask', at: turnAt, tool: null, since: turnAt };
  // Its wait for background work the transcript did not show: Claude Code's own words, the last resort.
  if (busy) return { text: busy, from: 'live', at: turnAt, tool: null, since: turnAt };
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
