// Reads the tail of a Claude Code transcript
// (~/.claude/projects/<cwd with / as ->/<sessionId>.jsonl) and pulls out
// what the board needs: context use, the last thing Claude said, the last
// recap, turn ends, and whether a turn is still in flight.
//
// Transcripts reach 100 MB, so only the tail is read, and results are cached
// by size and mtime.

import fs from 'node:fs';
import { breatheLow as breathe } from './slice.mjs'; // behind the tick (server/slice.mjs)
import path from 'node:path';
import os from 'node:os';
import { hasTag, DEFERRED } from './handoff.mjs';
import { isCardLine } from './cardanswer.mjs';
import { isHubLine } from './nowline.mjs';
import { shownWords } from './sentby.mjs';
import { isCompactBoundary, isCompactSummary } from './compaction.mjs';
import { unwrapPastes } from './pasted.mjs';
import { onlyRuns } from './bgjobs.mjs';

// MC_CLAUDE_PROJECTS points a test server at fake transcripts.
export const PROJECTS_DIR = process.env.MC_CLAUDE_PROJECTS || path.join(os.homedir(), '.claude', 'projects');
const cache = new Map();

export function slugForCwd(cwd) {
  return cwd.replace(/[^A-Za-z0-9-]/g, '-');
}

// Finds <sessionId>.jsonl, first under the cwd's folder, then anywhere.
export function findTranscript(sessionId, cwd) {
  if (!sessionId) return null;
  if (cwd) {
    const p = path.join(PROJECTS_DIR, slugForCwd(cwd), sessionId + '.jsonl');
    if (fs.existsSync(p)) return p;
  }
  try {
    for (const d of fs.readdirSync(PROJECTS_DIR)) {
      const p = path.join(PROJECTS_DIR, d, sessionId + '.jsonl');
      if (fs.existsSync(p)) return p;
    }
  } catch { /* no projects dir */ }
  return null;
}

// Every transcript of a folder (its sessions' conversations, newest first by
// file time; the caller orders them by their last turn).
export function transcriptsFor(cwd) {
  if (!cwd) return [];
  const dir = path.join(PROJECTS_DIR, slugForCwd(cwd));
  try { return fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl') && /^[0-9a-f-]{36}\.jsonl$/i.test(f)).map((f) => ({ path: path.join(dir, f), sessionId: f.slice(0, -6) })); } catch { return []; }
}

// Newest transcript for a cwd: the fallback when a surface names no session.
export function newestTranscriptFor(cwd, exclude = new Set()) {
  if (!cwd) return null;
  const dir = path.join(PROJECTS_DIR, slugForCwd(cwd));
  let best = null;
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.jsonl')) continue;
      const id = f.slice(0, -6);
      if (exclude.has(id)) continue;
      const st = fs.statSync(path.join(dir, f));
      if (!best || st.mtimeMs > best.mtimeMs) best = { path: path.join(dir, f), sessionId: id, mtimeMs: st.mtimeMs };
    }
  } catch { return null; }
  return best;
}

function readTail(file, bytes) {
  const fd = fs.openSync(file, 'r');
  try {
    const { size } = fs.fstatSync(fd);
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    // Whole lines only: the cursor (readTranscript) goes on after the last.
    const from = start > 0 ? buf.indexOf(0x0a) + 1 : 0;
    const last = buf.lastIndexOf(0x0a);
    const text = last >= from ? buf.toString('utf8', from, last) : '';
    return { text, whole: start === 0, end: last >= 0 ? start + last + 1 : start };
  } finally {
    fs.closeSync(fd);
  }
}

// A paste kept in Claude Code's pasted_content tags is the person's words (server/pasted.mjs).
function textOf(content) {
  if (typeof content === 'string') return unwrapPastes(content);
  if (!Array.isArray(content)) return '';
  return content.filter((c) => c && c.type === 'text' && c.text).map((c) => unwrapPastes(c.text)).join('\n');
}

function isRealPrompt(rec) {
  if (rec.type !== 'user' || rec.isMeta || rec.isSidechain) return false;
  // A compaction's summary (server/compaction.mjs) is not the person talking.
  if (isCompactSummary(rec)) return false;
  const c = rec.message && rec.message.content;
  // The hand-off hook's request is not the user talking.
  if (hasTag(textOf(c))) return false;
  if (typeof c === 'string') return !/^<(command|local-command|system-reminder|bash-|task-notification)/.test(c.trim());
  if (Array.isArray(c)) return c.some((x) => x.type === 'text' && x.text && !/^<(command|local-command|system-reminder|task-notification)/.test(x.text.trim())) && !c.some((x) => x.type === 'tool_result');
  return false;
}

// The parse state of a transcript, fed its lines in order (feed): what it
// read up to, kept per file, so a transcript that grew is read from where
// the last read stopped, not from its tail again.
function fresh() {
  return {
    usage: null, model: null, usageAt: null,
    lastText: null, lastTextAt: null,
    // The agent's whole last reply: the text it wrote after its last tool
    // call or prompt, every text block of it joined (the Desk's Back to you).
    reply: null, replyOpen: false,
    lastPromptAt: null, lastPrompt: null,
    // The last prompt the person wrote: one Ravenry typed with a card's
    // answer (server/cardanswer.mjs) is not theirs.
    lastPersonPromptAt: null,
    // A message the person typed while a turn ran (Claude Code queues it,
    // `queue-operation` enqueue): when, never what. A card's answer
    // Ravenry typed is not one.
    lastQueuedAt: null,
    // The person's own last message, its words and when (the Desk's "You
    // asked"): a prompt or a queued message, never a line Ravenry typed
    // (server/nowline.mjs isHubLine).
    lastAsk: null,
    lastTurnEndAt: null, lastActivityAt: null,
    lastTool: null, lastToolAt: null,
    // The last tool call's result came back (null while it runs).
    lastToolDoneAt: null,
    lastInterruptAt: null,
    recap: null, recapAt: null, title: null, cwd: null,
    // The title Claude Code made from the first message, and the one the
    // person gave it (/rename, --name), each as last written
    // (server/sessiontopic.mjs tells them apart).
    aiTitle: null, customTitle: null,
    turns: [],
    pendingText: null,
    turnAsk: null, // the prompt the turn under way answers
    // The background work it started (an Agent call, a Bash command with
    // run_in_background) and what became of each (bgFeed): the newest BG_KEEP.
    bg: [],
    // Bash calls with no result yet: Claude Code can move a long one to the
    // background by itself, and only its result says so.
    shells: [],
    // The last task notification that started a turn (an agent or a command
    // it left running reported back): { id, what, kind, at }.
    lastNotice: null,
    // Notifications and reports of calls made before what was read: kept by
    // the call's id (an agent's report by `agent:<its id>`), for when the
    // earlier part is read (bgBackfill, mergeBg).
    bgLate: {},
    // A compaction's boundary was read and its summary not yet: the next
    // user record of words is that summary (server/compaction.mjs).
    compactPending: false,
  };
}

// ------------------------------------------------------------ background work
//
// A session that started agents or commands in the background keeps working
// until they finish: Claude Code's spinner says only "Waiting for 5
// background agents to finish" (2026-12-01: "this bring no useful info").
// The transcript knows each one: the call's `description` ("Fix image paste
// on the Mac"), and the task notification each sends when it stops
// (<status> completed, killed or failed; an agent that stopped with work of
// its own still running says "is waiting on its own background work" and
// runs on), and an agent's report handed back as another session's message
// (origin.kind peer, handback).

const BG_KEEP = 40;
const AGENT_TOOLS = new Set(['Agent', 'Task']);
const tagOf = (s, tag) => { const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(s); return m ? m[1].trim() : null; };
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// A background call it made: an agent, or a command left running.
function bgStart(r, c, at) {
  const i = c.input || {};
  const bgOn = i.run_in_background === true || i.run_in_background === 'true' || c.name === 'Monitor';
  if (!c.id) return;
  if (!bgOn) { if (c.name === 'Bash') r.shells = r.shells.concat({ c, at }).slice(-16); return; }
  let kind = null, what = '';
  if (AGENT_TOOLS.has(c.name)) { kind = 'agent'; what = oneLine(i.description) || oneLine(String(i.prompt || '').split('\n')[0]); }
  else if (c.name === 'Bash') { kind = 'command'; what = oneLine(i.description) || oneLine(String(i.command || '').split('\n')[0]); }
  else if (c.name === 'Monitor') { kind = 'command'; what = oneLine(i.description) || 'A watch'; }
  if (!kind) return;
  // `only`: it only runs (a dev server, a log tail), nothing waits for its end (server/bgjobs.mjs). `until`: a
  // monitor's own time limit.
  const only = kind === 'command' && (c.name === 'Monitor' ? i.persistent === true || i.persistent === 'true' : onlyRuns(i.command, i.description));
  const until = c.name === 'Monitor' && !only && Number.isFinite(msOf(at)) ? new Date(msOf(at) + (Number(i.timeout_ms) || 300000)).toISOString() : null;
  r.bg = r.bg.filter((x) => x.id !== c.id);
  r.bg.push({ id: c.id, kind, what: what.slice(0, 200) || (kind === 'agent' ? 'An agent' : 'A command'), at, state: 'running', endAt: null, resultAt: null, agentId: null, lastAt: at, ...(only ? { only } : {}), ...(until ? { until } : {}) });
  if (r.bg.length > BG_KEEP) r.bg = r.bg.slice(-BG_KEEP);
}

// A task notification's words: what it says of which call, or null. `id`
// the call's tool-use id, `task` the task's own id (an agent's agentId).
// An agent that ended after waiting on its own work, or ran again on a
// message, notifies under its task id alone, or under the id of the
// SendMessage call that resumed it (seen 2026-12-09, Claude Code 2.1.335).
function noticeOf(text) {
  const s = String(text || '');
  const at = s.indexOf('<task-notification>');
  if (at < 0) return null;
  const body = s.slice(at);
  const id = tagOf(body, 'tool-use-id');
  const task = tagOf(body, 'task-id');
  if (!id && !task) return null;
  return { id: id || null, task: task || null, status: (tagOf(body, 'status') || '').toLowerCase(), summary: tagOf(body, 'summary') || '' };
}

// The row a notification speaks of: by the call that started it, else by
// the agent's own id (its task id).
const bgFor = (r, n) => (n.id && r.bg.find((b) => b.id === n.id)) || (n.task && r.bg.find((b) => b.agentId === n.task || b.task === n.task)) || null;
const msOf = (iso) => { const v = Date.parse(iso || ''); return Number.isFinite(v) ? v : NaN; };
// An event sent before the row's current run began (a notification queued
// before a SendMessage resumed it, delivered after): of the run before.
const stale = (x, sent) => Number.isFinite(msOf(sent)) && Number.isFinite(msOf(x.at)) && msOf(sent) < msOf(x.at);
const signed = (x, at) => { if (at && !(msOf(x.lastAt) >= msOf(at))) x.lastAt = at; };

// What a notification says of a background call: still at work (an agent
// waiting on its own background work), else done, stopped or failed.
// `sent`: when it was sent, if it says (the delivered copy of a queued one).
function bgNotice(r, n, at, sent = at) {
  const x = bgFor(r, n);
  if (!x) {
    if (n.id) lateKeep(r, n.id, { n, at, sent });
    if (n.task) lateKeep(r, `task:${n.task}`, { n, at, sent });
    return null;
  }
  if (stale(x, sent)) return x;
  signed(x, at);
  if (/is waiting on its own background work/.test(n.summary)) {
    // Its report already handed back in this run: it has ended, whatever
    // its own background work still does.
    if (x.state === 'done' && x.resultAt && !stale(x, x.resultAt)) return x;
    x.state = 'waiting'; x.endAt = null; return x;
  }
  const state = n.status === 'killed' || /was stopped/.test(n.summary) ? 'stopped' : n.status === 'failed' ? 'failed' : n.status === 'completed' ? 'done' : null;
  if (!state) return x;
  // The same stop read twice (queued, then delivered): its first time stands.
  if (x.state !== state || !x.endAt) { x.state = state; x.endAt = at; }
  return x;
}

// An agent's report handed back (SubagentHandback): its run is over, its
// report in the chat from then.
function bgReport(r, agentId, at, sent = at) {
  const x = r.bg.find((b) => b.agentId === agentId);
  if (!x) { lateKeep(r, `agent:${agentId}`, { at, sent }); return; }
  if (stale(x, sent)) return;
  signed(x, at);
  if (!x.resultAt) x.resultAt = at;
  if (x.state === 'running' || x.state === 'waiting') { x.state = 'done'; x.endAt = at; }
}

// An agent that had ended, sent another message (SendMessage said
// "Resuming agent"): at work again from then.
function bgResume(r, agentId, at) {
  const x = r.bg.find((b) => b.agentId === agentId);
  if (!x) { lateKeep(r, `resume:${agentId}`, { at }); return; }
  if (x.state === 'running' || x.state === 'waiting') { signed(x, at); return; }
  Object.assign(x, { state: 'running', at, endAt: null, resultAt: null, lastAt: at });
}

function lateKeep(r, key, v) {
  if (r.bgLate[key]) { if (v.n || !r.bgLate[key].n) r.bgLate[key] = v; return; }
  r.bgLate[key] = v;
  const keys = Object.keys(r.bgLate);
  if (keys.length > 120) delete r.bgLate[keys[0]];
}

/**
 * The background calls read before `into`'s (an earlier part of the file,
 * or the state a tail re-read replaced) put under its own, oldest first:
 * a call it has stands as it has it; an earlier one takes what `into` read
 * of it when it did not know the call (its last notification by its call or
 * its task id, its report, its resume), in the order they came.
 */
export function mergeBg(into, earlier) {
  if (!into || !earlier || !Array.isArray(earlier.bg) || !earlier.bg.length) return into;
  const have = new Set(into.bg.map((x) => x.id));
  const add = [];
  for (const b0 of earlier.bg) {
    if (have.has(b0.id)) continue;
    const b = { ...b0 };
    const tmp = { bg: [b], bgLate: {} };
    const ev = [];
    const late = into.bgLate[b.id];
    if (late) ev.push({ v: late, f: () => bgNotice(tmp, late.n, late.at, late.sent || late.at) });
    if (b.agentId || b.task) {
      const lt = into.bgLate[`task:${b.agentId || b.task}`];
      if (lt) ev.push({ v: lt, f: () => bgNotice(tmp, lt.n, lt.at, lt.sent || lt.at) });
      const rep = into.bgLate[`agent:${b.agentId}`];
      if (rep) ev.push({ v: rep, f: () => bgReport(tmp, b.agentId, rep.at, rep.sent || rep.at) });
      const res = into.bgLate[`resume:${b.agentId}`];
      if (res) ev.push({ v: res, f: () => bgResume(tmp, b.agentId, res.at) });
    }
    // In the order they were sent (a notification delivered late counts from when it was sent).
    const when = (e) => msOf(e.v.sent || e.v.at) || 0;
    ev.sort((p, q) => when(p) - when(q)).forEach((e) => e.f());
    add.push(b);
  }
  into.bg = add.concat(into.bg).slice(-BG_KEEP);
  return into;
}

// A tool's call in a few words, when it gives no description of its own:
// "Edit server/chat.mjs", "Search for \"busyLine\"", the to-do it works on.
function shortPath(f) {
  const parts = String(f || '').split('/').filter(Boolean);
  return parts.slice(-2).join('/');
}
export function toolWhat(name, input) {
  const i = input && typeof input === 'object' ? input : {};
  const d = i.description || (i.prompt && String(i.prompt).split('\n')[0]) || i.command;
  if (d) return oneLine(d).slice(0, 200);
  const file = i.file_path || i.notebook_path || '';
  const q = (s, n = 60) => { const t = oneLine(s); return t.length > n ? t.slice(0, n - 3) + '...' : t; };
  switch (name) {
    case 'Read': return file ? `Read ${shortPath(file)}` : null;
    case 'Edit': case 'MultiEdit': case 'NotebookEdit': return file ? `Edit ${shortPath(file)}` : null;
    case 'Write': return file ? `Write ${shortPath(file)}` : null;
    case 'Grep': return i.pattern ? `Search for "${q(i.pattern)}"${i.path ? ` in ${shortPath(i.path)}` : ''}` : null;
    case 'Glob': return i.pattern ? `Find ${q(i.pattern)}` : null;
    case 'WebFetch': { try { return `Fetch a page on ${new URL(i.url).host}`; } catch { return null; } }
    case 'WebSearch': return i.query ? `Search the web for "${q(i.query)}"` : null;
    case 'Skill': return i.skill || i.command ? `Use the ${q(i.skill || i.command, 40)} skill` : null;
    case 'TodoWrite': {
      // The to-do it is on, in its own words ("Running the tests"), as Claude Code's spinner says it.
      const on = Array.isArray(i.todos) ? i.todos.find((x) => x && x.status === 'in_progress') : null;
      return on ? q(on.activeForm || on.content, 120) : null;
    }
    case 'SendMessage': return i.summary ? q(i.summary, 120) : null;
    default: {
      const m = /^mcp__(.+?)__(.+)$/.exec(String(name || ''));
      return m ? `${m[2].replace(/_/g, ' ')} (${m[1].replace(/_/g, ' ')})` : null;
    }
  }
}

function parse(text) {
  const r = fresh();
  feed(r, text);
  return r;
}

function feed(r, text) {
  let { pendingText, turnAsk } = r;
  for (const line of text.split('\n')) {
    if (!line) continue;
    let rec;
    try { rec = JSON.parse(line); } catch { continue; }
    if (rec.isSidechain) continue;
    const at = rec.timestamp || null;
    if (rec.cwd) r.cwd = rec.cwd;
    if (rec.type === 'ai-title' && rec.aiTitle) { r.title = rec.aiTitle; r.aiTitle = rec.aiTitle; }
    if (rec.type === 'custom-title' && rec.customTitle) { r.title = rec.customTitle; r.customTitle = rec.customTitle; }
    if (rec.type === 'last-prompt' && rec.lastPrompt) r.lastPrompt = rec.lastPrompt;
    // The person typed while the agent worked: queued, read once the turn
    // can take it. A task's notification queues the same way, as a tag.
    // A background call's notification or an agent's report, queued while a turn ran: when it came.
    if (rec.type === 'queue-operation' && rec.operation === 'enqueue' && at && typeof rec.content === 'string') {
      const n = noticeOf(rec.content);
      if (n) bgNotice(r, n, at);
      // Its report, with any note the harness puts above the hand-back's frame.
      const hb = /^<agent-message from="([^"]+)">[\s\S]*?\[Subagent hand-back\]/.exec(rec.content);
      if (hb) bgReport(r, hb[1], at);
    }
    // A long text pasted comes in Claude Code's pasted_content tags: his words all the same (server/pasted.mjs).
    const queuedWords = rec.type === 'queue-operation' && rec.operation === 'enqueue' && typeof rec.content === 'string' ? unwrapPastes(rec.content) : null;
    if (queuedWords != null && at && queuedWords.trim() && !/^\s*</.test(queuedWords) && !hasTag(queuedWords) && !isCardLine(queuedWords)) {
      r.lastQueuedAt = at;
      if (!isHubLine(queuedWords)) r.lastAsk = { text: shownWords(queuedWords.trim()).slice(0, 4000), at };
    }
    if (rec.type === 'system' && rec.subtype === 'away_summary' && rec.content) { r.recap = String(rec.content); r.recapAt = at; }
    if (isCompactBoundary(rec)) r.compactPending = true;
    if (rec.type === 'system' && rec.subtype === 'turn_duration') {
      r.lastTurnEndAt = at;
      r.turns.push({ at, text: pendingText, ask: turnAsk });
      turnAsk = null;
    }
    if (rec.type === 'assistant' && rec.message) {
      const m = rec.message;
      if (m.usage && m.model !== '<synthetic>') { r.usage = m.usage; r.model = m.model || r.model; r.usageAt = at; }
      const t = textOf(m.content).trim();
      // "Hand-off deferred" is the hook's bookkeeping, not news: keep the
      // message before it (often a question) as the last thing said.
      if (t && !t.startsWith(DEFERRED)) {
        r.lastText = t; r.lastTextAt = at; pendingText = t;
        // A text block right after another (one message, written block by
        // block) belongs to the same reply.
        r.reply = r.replyOpen && r.reply ? r.reply + '\n\n' + t : t;
        r.replyOpen = true;
      }
      if (Array.isArray(m.content)) {
        for (const c of m.content) {
          if (c.type === 'tool_use') {
            // Words before a tool call are not its last reply.
            r.reply = null; r.replyOpen = false;
            const d = toolWhat(c.name, c.input);
            r.lastTool = { name: c.name, what: d ? String(d).slice(0, 200) : null, id: c.id || null };
            r.lastToolAt = at;
            r.lastToolDoneAt = null;
            bgStart(r, c, at);
          }
        }
      }
      if (at) r.lastActivityAt = at;
    }
    if (rec.type === 'user') {
      const c = rec.message && rec.message.content;
      const isToolResult = Array.isArray(c) && c.some((x) => x.type === 'tool_result');
      // A compaction's summary: never a prompt, never activity, never a
      // turn's start (an idle compaction leaves the session at rest), and
      // the notifications it quotes are not news.
      const summary = isCompactSummary(rec, r.compactPending);
      if (!isToolResult && !rec.isMeta) r.compactPending = false;
      if (summary) continue;
      if (at && (isToolResult || isRealPrompt(rec))) r.lastActivityAt = at;
      if (!rec.isMeta) r.replyOpen = false;
      // A background call launched (an agent's id, to know its report and its messages by), or refused.
      if (isToolResult) {
        for (const x of c) {
          if (!x || x.type !== 'tool_result') continue;
          const tur = rec.toolUseResult && typeof rec.toolUseResult === 'object' ? rec.toolUseResult : null;
          // A SendMessage that resumed an agent that had ended ("Resuming agent"): at work again. One
          // queued to an agent still at work changes nothing.
          const resumed = tur && (tur.resumedAgentId || tur.revivedAgentId);
          if (resumed && at) bgResume(r, String(resumed), at);
          const moved = r.shells.find((y) => y.c.id === x.tool_use_id);
          if (moved) {
            r.shells = r.shells.filter((y) => y !== moved);
            if (tur && tur.backgroundTaskId) bgStart(r, { ...moved.c, input: { ...moved.c.input, run_in_background: true } }, moved.at);
          }
          const b = r.bg.find((y) => y.id === x.tool_use_id);
          if (!b) continue;
          if (tur && tur.agentId) b.agentId = String(tur.agentId);
          // A shell's or a monitor's own id, as the Stop hook lists it.
          const task = tur && (tur.backgroundTaskId || tur.taskId);
          if (task && b.kind === 'command') b.task = String(task);
          if (x.is_error) r.bg = r.bg.filter((y) => y !== b);
        }
      }
      // A notification delivered as a turn's start, or an agent's report as another session's message (a meta record).
      if (!isToolResult) {
        // Delivered after it was queued: `sentAtMs` says when it was sent.
        const sent = Number.isFinite(rec.sentAtMs) ? new Date(rec.sentAtMs).toISOString() : at;
        const n = rec.isMeta ? null : noticeOf(textOf(c));
        const x = n ? bgNotice(r, n, at, sent) : null;
        if (x && at) r.lastNotice = { id: x.id, what: x.what, kind: x.kind, at };
        const o = rec.origin;
        if (o && o.kind === 'peer' && o.handback && o.from) bgReport(r, String(o.from), at, sent);
      }
      // The last tool call's result: it no longer runs.
      if (isToolResult && r.lastTool && !r.lastToolDoneAt && c.some((x) => x.type === 'tool_result' && (!r.lastTool.id || x.tool_use_id === r.lastTool.id))) r.lastToolDoneAt = at || r.lastActivityAt || 'done';
      // Esc mid-turn writes this and no Stop hook runs (docs/STATE-RULES.md).
      if (at && /^\[Request interrupted by user/.test(textOf(c).trim())) r.lastInterruptAt = at;
      if (isRealPrompt(rec)) {
        r.lastPromptAt = at;
        const t = textOf(rec.message.content).trim();
        if (t) { r.lastPrompt = t; turnAsk = t; }
        if (!isCardLine(t)) r.lastPersonPromptAt = at;
        // A prompt Ravenry sent for the person: what they said or did, never its whole text (server/sentby.mjs).
        if (t && !isHubLine(t)) r.lastAsk = { text: shownWords(t).slice(0, 4000), at };
      }
    }
  }
  r.pendingText = pendingText;
  r.turnAsk = turnAsk;
  if (r.turns.length > 60) r.turns = r.turns.slice(-60);
}

// Summary of one transcript; null if unreadable. Read once from its tail,
// then only the lines added since (a cursor per file).
export function readTranscript(file) {
  let st;
  try { st = fs.statSync(file); } catch { return null; }
  const hit = cache.get(file);
  if (hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs) return hit.value;
  let value = null;
  let state = null;
  let offset = 0;
  try {
    if (hit && hit.state && st.size >= hit.offset && st.size - hit.offset <= TAIL) {
      // Grown: only the bytes added since, whole lines.
      state = hit.state;
      offset = hit.offset;
      if (st.size > offset) {
        const fd = fs.openSync(file, 'r');
        try {
          const buf = Buffer.alloc(st.size - offset);
          fs.readSync(fd, buf, 0, buf.length, offset);
          const last = buf.lastIndexOf(0x0a);
          if (last >= 0) { feed(state, buf.toString('utf8', 0, last)); offset += last + 1; }
        } finally { fs.closeSync(fd); }
      }
    } else {
      // First read, rewritten, or grown by more than a tail: its tail.
      const t = readTail(file, TAIL);
      state = parse(t.text);
      // Grown by more than a tail: the background calls it knew stay known.
      if (hit && hit.state && st.size >= hit.offset) mergeBg(state, hit.state);
      // No usage in its tail: the last 6 MB are read after, in pieces (deeper).
      if (!state.usage && !t.whole) void deeper(file);
      // The background calls made before its tail: read after, from the part before it (bgBackfill).
      if (!t.whole && !hit) void bgBackfill(file, st.size - TAIL);
      offset = t.end;
    }
    value = summary(state);
    value.path = file;
    value.mtimeMs = st.mtimeMs;
  } catch {
    value = null;
    state = null;
  }
  cache.set(file, { size: st.size, mtimeMs: st.mtimeMs, value, state, offset });
  return value;
}

const TAIL = 768 * 1024;

// A transcript whose last 768 KB say nothing of the model's usage is read
// again from its last 6 MB, for the context size. Done at once it held the
// board's main thread 100 to 230 ms per session at start (2026-11-08, the
// start-up load test): now the tail is read asynchronously and fed in
// pieces of whole lines, the event loop given back every 15 ms, and the
// cache takes it when the file has not changed since (readTranscript goes
// on from there; the next tick shows the context size).
const deep = new Set();
async function deeper(file) {
  if (deep.has(file)) return;
  deep.add(file);
  try {
    const st = await fs.promises.stat(file);
    const fh = await fs.promises.open(file, 'r');
    let t;
    try {
      const start = Math.max(0, st.size - 6 * 1024 * 1024);
      const buf = Buffer.alloc(st.size - start);
      await fh.read(buf, 0, buf.length, start);
      const from = start > 0 ? buf.indexOf(0x0a) + 1 : 0;
      const last = buf.lastIndexOf(0x0a);
      t = { text: last >= from ? buf.toString('utf8', from, last) : '', end: last >= 0 ? start + last + 1 : start };
    } finally { await fh.close(); }
    const state = fresh();
    let at = Date.now();
    for (let i = 0; i < t.text.length;) {
      let j = t.text.indexOf('\n', i + 64 * 1024);
      if (j < 0) j = t.text.length;
      feed(state, t.text.slice(i, j));
      i = j + 1;
      await breathe();
    }
    const hit = cache.get(file);
    if (!hit || hit.size !== st.size || hit.mtimeMs !== st.mtimeMs) return; // changed meanwhile: read again as usual
    if (hit.state) mergeBg(state, hit.state);
    const value = summary(state);
    value.path = file;
    value.mtimeMs = st.mtimeMs;
    cache.set(file, { size: st.size, mtimeMs: st.mtimeMs, value, state, offset: t.end });
  } catch { /* the tail's reading stands */ } finally { deep.delete(file); }
}

// The background calls a session made before the part of its transcript the
// board read (a 164 MB transcript's last 768 KB hold a few minutes; its
// agents were started an hour before): the BG_BACK bytes before `upto` read
// once per file, after, in pieces, and only the lines that start, report or
// resume one parsed (the api-request records that quote them skipped by
// their first bytes). What it finds goes under what the board read (mergeBg).
const BG_BACK = 48 * 1024 * 1024;
const BG_LINE = /run_in_background|<task-notification>|\[Subagent hand-back\]|async_launched|backgroundTaskId|"name":"Monitor"|Monitor started|resumedAgentId|revivedAgentId/;
const backfilled = new Set();
async function bgBackfill(file, upto) {
  if (backfilled.has(file) || upto <= 0) return;
  backfilled.add(file);
  try {
    const from = Math.max(0, upto - BG_BACK);
    const fh = await fs.promises.open(file, 'r');
    const state = fresh();
    try {
      const CH = 2 * 1024 * 1024;
      let rest = '';
      let first = from > 0;
      for (let pos = from; pos < upto; pos += CH) {
        const n = Math.min(CH, upto - pos);
        const buf = Buffer.alloc(n);
        await fh.read(buf, 0, n, pos);
        const lines = (rest + buf.toString('utf8')).split('\n');
        rest = lines.pop();
        if (first) { lines.shift(); first = false; }
        const keep = lines.filter((l) => !l.startsWith('{"type":"api-request') && BG_LINE.test(l));
        if (keep.length) feed(state, keep.join('\n'));
        await breathe();
      }
    } finally { await fh.close(); }
    if (!state.bg.length) return;
    const hit = cache.get(file);
    if (!hit || !hit.state) return;
    mergeBg(hit.state, state);
    if (hit.value) hit.value.bg = hit.state.bg;
  } catch { /* the part read stands */ }
}

function summary(state) {
  const { pendingText, turnAsk, replyOpen, bgLate, compactPending, shells, ...value } = state;
  const u = value.usage;
  value.contextTokens = u ? (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) : null;
  // A turn is in flight when activity came after the last turn end.
  value.inTurn = !!(value.lastActivityAt && (!value.lastTurnEndAt || value.lastActivityAt > value.lastTurnEndAt));
  value.turns = value.turns.filter((t) => t.text).slice(-12).reverse();
  return value;
}
