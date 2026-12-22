// The clean context hand-off, shared by the Stop hook (hooks/handoff-stop.mjs)
// and the board. Node built-ins only, because the hook runs on every stop of
// every Claude session and must start fast. The whole loop is written up in
// docs/HANDOFF.md.
//
// One marker per Claude session: <RAVENRY_HOME>/handoffs/<session_id>.json.
// States, in order: queued -> requested -> written -> resumed.
//   queued     past the hand-off line (or the user pressed "Hand off now"), and
//              the last stop was not a clean point the hook could see.
//   requested  the hook blocked a stop and asked Claude to hand off.
//   written    the Hand-off section of the brief (or HANDOFF.md) changed
//              after the request.
//   resumed    the board opened a fresh session in the same workspace.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { RAVENRY_HOME, REGISTRY_PATH, DEFAULT_SETTINGS } from './registry.mjs';
import { sessionFolderNow as sessionFolder, ownerOf, isBroadFolder } from './folders.mjs';
import { isCompactSummary } from './compaction.mjs';
import { unwrapPastes } from './pasted.mjs';

export const HANDOFF_DIR = path.join(RAVENRY_HOME, 'handoffs');
// Starts every reason the hook gives Claude, so the board can tell the
// hook's words from the user's in a transcript. OLD_TAGS are the tags it used
// before (Mission Control, the board's name before Ravenry): transcripts of
// sessions asked under that name still hold them.
export const TAG = '[ravenry hand-off]';
export const OLD_TAGS = ['[mission-control hand-off]'];
export const ALL_TAGS = [TAG, ...OLD_TAGS];
export const hasTag = (text) => ALL_TAGS.some((t) => String(text || '').includes(t));
// The one line Claude answers with when it is not at a clean point. The
// board skips it when it reads the transcript, so a question Claude ended
// on stays the last thing on the card.
export const DEFERRED = 'Hand-off deferred: not at a clean point.';
export const STATES = ['queued', 'requested', 'written', 'resumed'];

// ------------------------------------------------------------ settings

export function loadSettings() {
  try {
    const j = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
    return { settings: { ...DEFAULT_SETTINGS, ...(j.settings || {}) }, projects: Array.isArray(j.projects) ? j.projects : [] };
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, projects: [] };
  }
}

// ------------------------------------------------------------ markers

const SAFE_ID = /^[A-Za-z0-9_-]{6,80}$/;

export function markerPath(sessionId) {
  if (!SAFE_ID.test(String(sessionId || ''))) return null;
  return path.join(HANDOFF_DIR, sessionId + '.json');
}

export function readMarker(sessionId) {
  const p = markerPath(sessionId);
  if (!p) return null;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

// Writes atomically and records every state change in `history`.
export function writeMarker(sessionId, next) {
  const p = markerPath(sessionId);
  if (!p) throw new Error('bad session id');
  fs.mkdirSync(HANDOFF_DIR, { recursive: true });
  const prev = readMarker(sessionId);
  const now = new Date().toISOString();
  const m = { ...(prev || {}), ...next, sessionId, updatedAt: now };
  m.history = Array.isArray(prev && prev.history) ? prev.history.slice(-30) : [];
  if (!prev || prev.state !== m.state) m.history.push({ state: m.state, at: now });
  const tmp = p + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(m, null, 2) + '\n');
  fs.renameSync(tmp, p);
  return m;
}

export function listMarkers() {
  const out = new Map();
  let names = [];
  try { names = fs.readdirSync(HANDOFF_DIR); } catch { return out; }
  for (const f of names) {
    if (!f.endsWith('.json')) continue;
    try {
      const m = JSON.parse(fs.readFileSync(path.join(HANDOFF_DIR, f), 'utf8'));
      if (m && m.sessionId) out.set(m.sessionId, m);
    } catch { /* half-written or hand-edited: skip */ }
  }
  return out;
}

export function stateRank(s) {
  return STATES.indexOf(s);
}

// ------------------------------------------------------------ reading files

// Every file read below goes through an `io`: this machine's files
// (localIo), or a view of files fetched from the machine a remote session
// runs on (server/ravenryd.mjs remoteIo), so the same decision works for
// both. tail(file, n) gives { buf, start, size } (start > 0 when the read
// begins inside the file; a remote view may hold less than asked), or
// null when the file cannot be read.
function readAt(file, from, n) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return null; }
  try {
    const { size } = fs.fstatSync(fd);
    const start = from == null ? Math.max(0, size - n) : Math.min(from, size);
    const len = from == null ? size - start : Math.min(n, size - start);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, start);
    return { buf, start, size };
  } catch { return null; } finally { fs.closeSync(fd); }
}

// The repository a folder is in: the nearest folder up with a .git (a
// folder, or a worktree's file). No git process: this runs on the board's
// tick, and a spawn per session held the main thread (2026-11-07).
function gitRootLocal(dir) {
  let d = dir ? path.resolve(dir) : null;
  for (let i = 0; d && i < 64; i++) {
    try { fs.statSync(path.join(d, '.git')); return d; } catch { /* not here */ }
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  return null;
}

export const localIo = {
  remote: false,
  exists: (p) => fs.existsSync(p),
  text: (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } },
  tail: (p, n) => readAt(p, null, n),
  head: (p, n) => { const r = readAt(p, 0, n); return r ? r.buf : null; },
  gitRoot: gitRootLocal,
};

// ------------------------------------------------------------ context

// Context in use, from the last assistant record with `usage`, reading the
// transcript from its end in growing chunks (they reach 100 MB).
export function lastUsage(file, io = localIo) {
  {
    let text = null;
    for (const want of [64 * 1024, 512 * 1024, 4 * 1024 * 1024, 16 * 1024 * 1024]) {
      const t = io.tail(file, want);
      if (!t) return text ? { tokens: null, model: null, lastText: null } : null;
      const start = t.start;
      const lines = t.buf.toString('utf8').split('\n');
      if (start > 0) lines.shift();
      let usage = null; let model = null; let lastText = null;
      for (let i = lines.length - 1; i >= 0; i--) {
        const l = lines[i];
        if (!l.includes('"assistant"')) continue;
        let rec;
        try { rec = JSON.parse(l); } catch { continue; }
        if (rec.type !== 'assistant' || rec.isSidechain || !rec.message) continue;
        if (lastText == null && Array.isArray(rec.message.content)) {
          const t = rec.message.content.filter((c) => c && c.type === 'text' && c.text).map((c) => c.text).join('\n').trim();
          if (t) lastText = t;
        }
        if (rec.message.usage && rec.message.model !== '<synthetic>') { usage = rec.message.usage; model = rec.message.model || null; break; }
      }
      if (usage) {
        const tokens = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
        return { tokens, model, lastText };
      }
      text = lines;
      if (start === 0 || t.buf.length < Math.min(want, t.size)) break;
    }
    return text ? { tokens: null, model: null, lastText: null } : null;
  }
}

// ------------------------------------------------------------ the hand-off file

// The text of the "## Hand-off" section of a brief, or the whole file for a
// HANDOFF.md. null when the file or the section is missing.
export function handoffText(file, io = localIo) {
  const md = file ? io.text(file) : null;
  if (md == null) return null;
  if (!isBriefFile(file)) return md.trim() || null;
  const lines = md.replace(/\r/g, '').split('\n');
  const start = lines.findIndex((l) => /^##\s+(hand-?\s?off)\s*:?\s*$/i.test(l.trim()));
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) if (/^##\s/.test(lines[i]) || /^#\s/.test(lines[i])) { end = i; break; }
  return lines.slice(start + 1, end).join('\n').trim() || null;
}

export function handoffHash(file, io = localIo) {
  const t = handoffText(file, io);
  return t == null ? null : crypto.createHash('sha1').update(t).digest('hex');
}

// Written = the section exists now and is not what it was at the request.
export function handoffWritten(marker, io = localIo) {
  if (!marker || !marker.handoffFile) return false;
  const h = handoffHash(marker.handoffFile, io);
  return h != null && h !== (marker.handoffBase ?? null);
}

// A hand-off written while the marker was still queued: the session wrote
// one on its own, or the user asked it to by hand, before any stop was a clean
// point. handoffWritten() cannot see it, because the hook takes a fresh
// base at every queued stop, so the next stop after the write swallows the
// change. Two things together say it is this session's hand-off: the
// section's newest bullet is dated at or after the minute it was queued,
// and this session's own transcript wrote to the hand-off file since then
// (another session past the line on the same brief did not).
export function writtenWhileQueued(marker, transcriptPath, io = localIo) {
  if (!marker || marker.state !== 'queued' || !marker.handoffFile || !marker.queuedAt) return false;
  return writtenSince(marker.handoffFile, transcriptPath, marker.queuedAt, marker.cwd, io);
}

// This session's hand-off, written at or after `sinceIso`: the section's
// newest bullet is dated at or after that minute, and the session's own
// transcript wrote to the file since then.
export function writtenSince(file, transcriptPath, sinceIso, cwd, io = localIo) {
  const since = Date.parse(sinceIso);
  if (!file || isNaN(since)) return false;
  const top = newestBulletAt(handoffText(file, io));
  if (top == null || top < Math.floor(since / 60000) * 60000) return false;
  return wroteFile(transcriptPath, file, sinceIso, cwd, io);
}

// The time of the section's newest bullet, "- YYYY-MM-DD HH:MM ...", read
// as local time (the hand-off line asks for the clock the user reads).
export function newestBulletAt(text) {
  let best = null;
  for (const m of String(text || '').matchAll(/^\s*-\s+(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/gm)) {
    const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
    if (best == null || t > best) best = t;
  }
  return best;
}

const WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Bash']);

// Did this session (not a subagent) call a tool that writes, naming the
// file, at or after `sinceIso`? Reads the transcript's last 64 MB.
// Locally, a cursor per question: a transcript that grew is read from where
// the last look stopped (the board asks again at each change of it).
// A question answered yes stays yes (a write made since then stays made):
// the cursor has moved past it, so asking again read nothing and said no
// (2026-12-16: `ravenry handoff` found the session's hand-off, and the Stop
// hook that ended the turn, asking the same, did not).
const wroteSeen = new Map(); // `${transcript}|${file}|${since}|${cwd}` -> offset after the last whole line looked at
const wroteYes = new Set(); // the same keys, answered yes
export function wroteFile(transcriptPath, file, sinceIso, cwd, io = localIo) {
  if (!transcriptPath || !file) return false;
  const key = io === localIo ? `${transcriptPath}|${file}|${sinceIso}|${cwd || ''}` : null;
  if (key && wroteYes.has(key)) return true;
  const from = key ? wroteSeen.get(key) : undefined;
  let t = from != null ? readAt(transcriptPath, from, 64 * 1024 * 1024) : null;
  if (t && (t.size < from || t.start + t.buf.length < t.size)) t = null; // rewritten, or grown by more than one read
  if (!t) t = io.tail(transcriptPath, 64 * 1024 * 1024);
  if (!t) return false;
  const last = t.buf.lastIndexOf(0x0a);
  if (key) {
    if (wroteSeen.size > 200) wroteSeen.delete(wroteSeen.keys().next().value);
    wroteSeen.set(key, last >= 0 ? t.start + last + 1 : t.start);
  }
  const text = t.buf.toString('utf8', 0, last >= 0 ? last : 0);
  const names = [file];
  if (cwd) { const rel = path.relative(cwd, file); if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) names.push(rel); }
  const since = Date.parse(sinceIso) || 0;
  const base = path.basename(file);
  for (let i = text.indexOf(base); i >= 0; i = text.indexOf(base, i + base.length)) {
    const a = text.lastIndexOf('\n', i) + 1;
    let b = text.indexOf('\n', i); if (b < 0) b = text.length;
    const line = text.slice(a, b);
    i = b;
    let rec;
    try { rec = JSON.parse(line); } catch { continue; }
    if (rec.type !== 'assistant' || rec.isSidechain || !rec.message || !Array.isArray(rec.message.content)) continue;
    if ((Date.parse(rec.timestamp) || 0) < since) continue;
    for (const c of rec.message.content) {
      if (!c || c.type !== 'tool_use' || !WRITE_TOOLS.has(c.name)) continue;
      const input = JSON.stringify(c.input || {});
      if (names.some((n) => input.includes(JSON.stringify(n).slice(1, -1)))) {
        if (key) { if (wroteYes.size > 200) wroteYes.delete(wroteYes.values().next().value); wroteYes.add(key); }
        return true;
      }
    }
  }
  return false;
}

// The first thing typed into a session, from the head of its transcript: a
// session the hand-off opened starts with "Read the Hand-off section of".
export function firstPrompt(transcriptPath) {
  let fd;
  try { fd = fs.openSync(transcriptPath, 'r'); } catch { return null; }
  try {
    const buf = Buffer.alloc(256 * 1024);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    for (const line of buf.slice(0, n).toString('utf8').split('\n')) {
      if (!line.includes('"user"')) continue;
      let rec;
      try { rec = JSON.parse(line); } catch { continue; }
      if (rec.type !== 'user' || rec.isMeta || rec.isSidechain || !rec.message || isCompactSummary(rec)) continue;
      const t = promptText(rec.message.content).trim();
      if (t && !t.startsWith('<')) return t;
    }
    return null;
  } catch { return null; } finally { fs.closeSync(fd); }
}

export const isResumePrompt = (t) => /^Read the Hand-off section of /.test(String(t || ''));


function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// A hand-off file is the whole file for HANDOFF.md / HANDOFF-<id>.md, and
// the "## Hand-off" section of anything else: the project's brief, wherever
// the registry's "brief" points (~/.ravenry/briefs/<id>.md too).
export function isBriefFile(file) {
  return !!file && !/^HANDOFF/i.test(path.basename(file));
}

// Where this session's hand-off goes. The project's own brief when it has
// one, otherwise HANDOFF.md at the repo root (HANDOFF-<project>.md when two
// projects share that folder, so they cannot overwrite each other).
// The project: the one the board names (projectId), else the one this tab
// belongs to among the projects listing its workspace (by "surfaces", then
// by the repo the session's tool calls work in), else by folder. `started`: the
// project it was started for (server/startedfor.mjs), between projects of one folder.
export function resolveHandoffFile({ cwd, workspaceId, surfaceId, transcriptPath, projectId, projects, root = null, io = localIo, started = null }) {
  const live = (projects || []).filter((p) => !p.hidden);
  let project = projectId ? live.find((p) => p.id === projectId) || null : null;
  if (!project && workspaceId) {
    const owners = live.filter((p) => (p.workspaces || []).includes(workspaceId));
    const real = owners.length > 1 && transcriptPath ? sessionFolder(transcriptPath) : null;
    project = ownerOf(owners, surfaceId, real && real.folder, null, { projects: live, root, started });
  }
  if (!project && cwd) {
    // A too-broad folder (the projects root, home) never claims a session by folder.
    const under = live.filter((p) => p.folder && !isBroadFolder(p.folder, live, root) && isInside(cwd, p.folder)).sort((a, b) => b.folder.length - a.folder.length);
    if (under.length && (under.length === 1 || under[0].folder !== under[1].folder)) project = under[0];
    // Several projects in that folder: the one the session was started for, when it was started for one.
    else if (under.length) project = under.find((p) => p.id === started && p.folder === under[0].folder) || null;
  }
  if (project && project.brief && (project.folder || path.isAbsolute(project.brief))) {
    const b = path.isAbsolute(project.brief) ? project.brief : path.join(project.folder, project.brief);
    if (io.exists(b)) return { file: b, projectId: project.id, folder: project.folder || null };
  }
  let base = (cwd && io.gitRoot(cwd)) || cwd || (project && project.folder) || null;
  // Never a HANDOFF.md dropped into the projects root or the home folder.
  if (base && isBroadFolder(base, live, root)) base = null;
  if (!base) return { file: null, projectId: project ? project.id : null, folder: null };
  const sharers = live.filter((p) => p.folder && path.resolve(p.folder) === path.resolve(base));
  const shared = sharers.length > 1;
  if (!shared && io.exists(path.join(base, 'BRIEF.md'))) return { file: path.join(base, 'BRIEF.md'), projectId: project ? project.id : null, folder: base };
  const name = shared && project ? `HANDOFF-${project.id}.md` : 'HANDOFF.md';
  return { file: path.join(base, name), projectId: project ? project.id : null, folder: base };
}

// The marker fields for a resolved target. The file and the hash of its
// Hand-off section always travel together, so handoffWritten() never
// compares one file's section against another file's base.
export function targetFields(target, io = localIo) {
  const file = (target && target.file) || null;
  return { handoffFile: file, handoffBase: handoffHash(file, io), projectId: (target && target.projectId) || null, folder: (target && target.folder) || null };
}

// ------------------------------------------------------------ clean point

// A question to the user is a clean point: the hand-off carries it in its
// open items, and the fresh session asks it again.

// After a deferral (DEFERRED, or a stop that answered an ask without a
// hand-off), the hook does not ask again until something has changed: the
// user typed a new prompt since, the user pressed Hand off now since, the
// context crossed the ceiling since, or DEFER_COOLDOWN_MS went by.
export const DEFER_COOLDOWN_MS = 10 * 60 * 1000;

const hhmm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// Is the hook holding its ask back after a deferral? null when it may ask,
// else the line the board shows ("deferred at 14:02; asks again after your
// next message or at 14:12"). `promptAt` is the newest prompt the user typed
// (lastPromptAt / codexrollout lastUsage), `over` whether context is past
// the ceiling now.
export function deferralHold(marker, { nowMs = Date.now(), promptAt = null, over = false } = {}) {
  const at = marker && Date.parse(marker.deferredAt);
  if (!at || isNaN(at)) return null;
  if (nowMs - at >= DEFER_COOLDOWN_MS) return null;
  if (marker.manualAt && Date.parse(marker.manualAt) > at) return null;
  if (over && !marker.deferredOver) return null;
  const p = promptAt ? Date.parse(promptAt) : NaN;
  if (!isNaN(p) && p > at) return null;
  return `deferred at ${hhmm(at)}; asks again after your next message or at ${hhmm(at + DEFER_COOLDOWN_MS)}`;
}

// A paste kept in Claude Code's pasted_content tags is the person's words (server/pasted.mjs).
function promptText(content) {
  if (typeof content === 'string') return unwrapPastes(content);
  if (!Array.isArray(content)) return '';
  return content.filter((c) => c && c.type === 'text' && c.text).map((c) => unwrapPastes(c.text)).join('\n');
}

// A prompt the user typed, in a Claude Code transcript: a user record that
// is not meta, not a subagent's, not a tool result, not Claude Code's own
// wrapped text (a task notification, a command, a system reminder), not an
// interrupt, not the hook's own reason fed back, and not a compaction's
// summary (server/compaction.mjs: an idle compaction is no message of theirs).
export function isUserPrompt(rec) {
  if (!rec || rec.type !== 'user' || rec.isMeta || rec.isSidechain || !rec.message || isCompactSummary(rec)) return false;
  const c = rec.message.content;
  if (Array.isArray(c) && c.some((x) => x && x.type === 'tool_result')) return false;
  const t = promptText(c).trim();
  if (!t || hasTag(t)) return false;
  if (/^</.test(t) || /^\[Request interrupted by user/.test(t)) return false;
  return true;
}

// The time of the newest prompt the user typed, from the transcript's end,
// or null. Stops at the first record older than `sinceIso`: nothing before
// it can be newer.
export function lastPromptAt(file, sinceIso = null, io = localIo) {
  const since = sinceIso ? Date.parse(sinceIso) : NaN;
  try {
    for (const want of [256 * 1024, 4 * 1024 * 1024, 16 * 1024 * 1024]) {
      const t = io.tail(file, want);
      if (!t) return null;
      const start = t.start;
      const lines = t.buf.toString('utf8').split('\n');
      if (start > 0) lines.shift();
      for (let i = lines.length - 1; i >= 0; i--) {
        const l = lines[i];
        if (!l) continue;
        let rec;
        try { rec = JSON.parse(l); } catch { continue; }
        if (rec.isSidechain) continue;
        const at = Date.parse(rec.timestamp);
        if (!isNaN(since) && !isNaN(at) && at < since) return null;
        if (isUserPrompt(rec)) return rec.timestamp || null;
      }
      if (start === 0 || t.buf.length < Math.min(want, t.size)) break;
    }
    return null;
  } catch { return null; }
}

// Which background tasks are still running: server/tasks.mjs, shared with
// the events hook. It reads the session's transcript too, because Claude
// Code can keep a finished task listed as running.
export { runningTasks, holdsManual, LEFT_RUNNING } from './tasks.mjs';

// ------------------------------------------------------------ the words

function k(n) {
  return n >= 1e6 ? (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M' : Math.round(n / 1000) + 'k';
}

// `name` and `short` name the assistant the hook asks (Claude Code by
// default; the Codex hook passes 'Codex' for both).
// `decisions`: the project's decisions on record, as server/decisions.mjs
// promptBlock gives them, or empty. `self`: the session asked for its own
// fresh session (`ravenry handoff`, server/handoffnow.mjs selfRequest), so
// it is not offered the deferral line: it chose the moment.
export function reasonText({ pct, tokens, window, threshold, ceiling, manual, file, autoStart, name = 'Claude Code', short = 'Claude', decisions = '', self = false }) {
  const where = file ? file : 'HANDOFF.md at the repo root';
  const isBrief = isBriefFile(file);
  const used = tokens != null ? `${Math.round(pct)}% (${k(tokens)} of ${k(window)})` : 'unknown';
  const over = pct != null && pct >= ceiling;
  const lines = [TAG];
  if (over) {
    lines.push(`Context is at ${used}, past the ${ceiling}% ceiling. Hand off now rather than let ${name} compact this session.`);
    lines.push('Do not start the next step. If a step is half done, finish only that step (or stop where it is safe), then hand off. A work-in-progress commit is fine; say so in its message.');
  } else if (self) {
    lines.push(`You asked for a fresh session with ravenry handoff, with context at ${used}. Hand off now.`);
    lines.push('A server or watcher left running in the background (a dev server, a log tail) is not a task: say in the hand-off that it is running.');
  } else {
    if (manual) lines.push(`The user asked for a hand-off from Ravenry, with context at ${used}. Do it at a clean point.`);
    else lines.push(`Context is at ${used}, past the ${threshold}% hand-off line. Hand off to a fresh session, but only at a clean point.`);
    lines.push(`If you are in the middle of a task, or have background agents, tests or jobs still running, do not hand off yet: reply with exactly this one line and nothing else, then carry on as before: ${DEFERRED} The hook asks again after the user's next message, or in 10 minutes.`);
    // A dev server left running made a request by hand wait for good (server/tasks.mjs LEFT_RUNNING).
    if (manual) lines.push('A server or watcher left running in the background (a dev server, a log tail) is not a task: say in the hand-off that it is running, and hand off.');
    lines.push("Otherwise you are at a clean point, even if you are waiting on the user's answer to a question. Hand off:");
  }
  lines.push(
    `1. Write the hand-off for a fresh session that has none of this context. ${isBrief
      ? `In ${where}, add a new bullet at the top of the "## Hand-off" section (create the section if it is missing):`
      : `Create or replace ${where} with a "## Hand-off" section holding one bullet:`} "- YYYY-MM-DD HH:MM <headline>". The headline is one sentence under 80 characters that says what changed for the user, in plain words ("The pricing page is live; the header fix is next"), with no session names or ids, no commit hashes and no test counts: Ravenry shows it on the hand-off card. Everything else goes in indented sub-bullets under it: "State:", "Next step:", "Open items:" and "Key files:" (absolute paths). If you asked the user a question that is not answered yet, put it word for word in "Open items:" so the fresh session asks it again. ${isBrief ? 'Then replace the whole "## Next step" section (create it if it is missing) with at most 3 one-line bullets, each a next action ("- Fix the header at 390 px"); what happened goes in the Hand-off bullet, never in Next step. ' : ''}Keep the project's writing rules (no em dashes).`,
    file && isInside(path.resolve(file), path.resolve(RAVENRY_HOME))
      ? `2. Commit your work, by pathspec if other agents share this tree, with a message that explains the cause. Do not push. The brief lives in ${RAVENRY_HOME}, outside the repo, so it is saved but not committed.`
      : '2. Commit your work and the hand-off together, by pathspec if other agents share this tree, with a message that explains the cause. Do not push.',
    `3. Reply to the user with one line: Hand-off written to ${where}.`,
    autoStart
      ? `Ravenry then opens a fresh ${short} session in a new tab next to this one that reads it and carries on. Do not open or close any session yourself, and do nothing after that line.`
      : 'The user starts the fresh session from Ravenry. Do not open or close any session yourself, and do nothing after that line.',
  );
  if (decisions) lines.push('', `${decisions}\nThe fresh session reads them from the ledger itself, so do not copy them into the hand-off.`);
  return lines.join('\n');
}
