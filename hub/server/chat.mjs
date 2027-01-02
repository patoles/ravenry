// A session's conversation as a chat (the Desk's Chat tab, the desk7
// picture A): what the person and the session said to each other, never a
// command's output or a file's contents. Read from its Claude Code
// transcript (~/.claude/projects/<dir>/<sessionId>.jsonl), newest first, in
// pages: a transcript reaches 150 MB and is never read whole for a page.
//
// The items, oldest first in a page:
//
// A Codex conversation is read the same way from its rollout (codexEventsOf):
// its records become the same events, so every rule below holds for both.
//
// - you: the person's own message (typed, queued while it worked, or sent
//   from the Desk or the phone), its words with the "[Image #N]" and
//   "[Image: source: ...]" marks taken out, and the pictures they pasted
//   (`ref` for GET /api/desk/chat/image, their media type); the files they
//   sent from the chat (`files`: the paths into a project's .inbox typed
//   after their words, taken out of them: each one's name, size, and a
//   picture's type and `ref`); a prompt Ravenry sent for them (server/
//   sentby.mjs: a plan's start, their answer at a gate, a check sent back),
//   `text` their own words or what they did, `sent` { full: the whole text,
//   what, auto when it was the hub's own line }; a command they ran at its prompt ("! ...",
//   `shell`) and a slash command they gave Claude Code ("/compact",
//   `slash`), each with `run`, what it gave back (runOf): `state` running
//   while the transcript has its words and nothing after them yet, then ok
//   or failed, its exit `code` when the output says it, its output (`out`)
//   and errors (`err`) as the terminal showed them, plain text, how many
//   `lines` in all, `cut` past OUT_MAX. Their own command's output, the one
//   output a chat shows (a tool's stays in Trace);
// - card: a line Ravenry typed for the person (server/nowline.mjs
//   isHubLine): a card's answer (server/cardanswer.mjs: pick, ask, approve,
//   secret, never a secret's value), the done-when ask (doneWhen) or the
//   make line (plan); with the checkpoint it answers when the hub's store
//   still has it, and from it the card as it was asked: an ask's `options`,
//   a pick's `variants`, the one `chosen`, an approve's `command` and `why`. A card the
//   person answered while the session waited on it
//   (no line was typed: the command printed the answer) is a card item too,
//   from the store, placed at its answer's time (from: 'board');
// - steps: the work between two things said, as one quiet line: how many
//   tool calls, each one's one-line description (its `description`, else
//   the tool and its file), the last one as `what`, the commits it made
//   (each `git commit` in a Bash call that did not fail) and the agents it
//   started; the session's short notes between tool calls fold in here;
// - stopped: the person stopped its turn (Esc in its terminal, Stop on the
//   Desk or the phone: Claude Code's "[Request interrupted by user]");
// - reply: what the session said back, Markdown as written;
// - live: the step it is on, while its turn runs (server/nowline.mjs nowOf),
//   the tool it runs and `since`, when the turn began;
// - earlier: the session began from a hand-off; the session it came from,
//   when the hand-off markers name it;
// - compacted: Claude Code compacted its context here (server/compaction.mjs),
//   a quiet line at its time; `idle` when it compacted a session at rest
//   ("Compacted while idle"). Its summary is never the person's message and
//   starts no turn; a compaction inside a running turn leaves it running.
//
// The step-note rule. A turn runs from a prompt (the person's, a card
// line, a task's notification, another session's message) to its end
// (Claude Code's turn_duration record, or an Esc). In a turn, a text block
// followed by another tool call in the same turn is a step note: it folds
// into the steps, as its first sentence. The text blocks after the turn's
// last tool call are its reply, merged into one (blank line between).
// While a turn still runs, the text after its last tool call is shown as
// its reply until a tool call follows it. Steps of turns with no reply
// between them merge into one item. Claude Code's updates to the person as
// it works (a thinking block it shows as words, thinkingDisplay "updates")
// are words too: a step note before a tool call, and its reply when it wrote
// nothing else after its last step (a reply cut short when the person's next
// message came in keeps only its update).
//
// Paging. A page holds whole exchanges (a person's message or a card line
// and everything after it until the next one), newest first, until it holds
// `limit` items or more; `before` is the byte offset where its oldest
// exchange starts (null at the transcript's start), the cursor for the page
// before it. The file is read backwards from its end in chunks, each line
// parsed once into a small event (never kept as text), so a page reads only
// as far back as it shows. The events are kept per file (by its size and
// inode): a transcript that grew is read from where the last read stopped,
// only its new lines; one that shrank, was replaced or grew by more than
// 16 MB since is read again from its end. The cursors stay byte offsets, so
// a page's cursor still works after the file grew.

import fs from 'node:fs';
import path from 'node:path';
import { hasTag, DEFERRED, isResumePrompt } from './handoff.mjs';
import { isCompactBoundary, isCompactSummary, isIdleCompactNote, compactTrigger } from './compaction.mjs';
import { personText } from './codespans.mjs';
import { isCardLine, lineFor } from './cardanswer.mjs';
import { placeOf, localPath } from './places.mjs';
import { typeOf, namedIn } from './madefiles.mjs';
import { isHubLine, nowOf, firstSentence, cut } from './nowline.mjs';
import { sentOf } from './sentby.mjs';
import { readTranscript, PROJECTS_DIR } from './transcript.mjs';
import { readMark, recommendedAfter, cutLabel } from './recommend.mjs';
import { codexHome, readRollout } from './codexrollout.mjs';
import { codexWords } from './conversationscan.mjs';

/** Items a page holds at least (whole exchanges, so a page may hold more). */
export const LIMIT = 40;
export const LIMIT_MAX = 200;
/** The most of one reply a page carries, in characters (said cut). */
export const REPLY_MAX = 32 * 1024;
/** The most of one message of the person's, in characters. */
export const YOU_MAX = 16 * 1024;
/** The most step lines one steps item lists (the newest; `more` counts the rest). */
export const STEP_LINES = 200;
/** The largest pasted picture GET /api/desk/chat/image serves, in bytes. */
export const IMAGE_MAX = 15 * 1024 * 1024;
/** The most of a command's output (and of its errors) a page carries, in characters (its run `cut`). */
export const OUT_MAX = 64 * 1024;

const CHUNK = 512 * 1024;
const LINE_MAX = 64 * 1024 * 1024;
const FILES_KEPT = 6;
const GROWN_MAX = 16 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const PICTURE_MARK = /\[Image #\d+\]|\[Image: source: [^\]]*\]/g;
const DONE_WHEN = 'Draft a done-when for your current work: ';
const PLAN_LINE = /^Your done-when checks are now in the plan "(.*)" in [^\s]+\. /;
const ANSWER = 'Answer to your card "';
const SHELL = /^<bash-input>([\s\S]*?)<\/bash-input>/;
const SHELL_OUT = /^<bash-(?:stdout|stderr)>/;
const SLASH = /<command-name>\s*(\/?[^<\s]+)\s*<\/command-name>/;
const SLASH_ARGS = /<command-args>([\s\S]*?)<\/command-args>/;
const SLASH_OUT = /^<local-command-(?:stdout|stderr)>/;
const STOPPED = /^\[Request interrupted by user/;
const SECRET = /^Your secret for "(.*)" is ready: run ravenry checkpoint (c[a-z2-7]{7}) --wait to read it\.$/;
const AGENT_TOOLS = new Set(['Agent', 'Task']);
const COMMIT = /\bgit\b(?:\s+-[cC]\s+(?:"[^"]*"|'[^']*'|\S+))*\s+commit\b/g;

const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// ------------------------------------------------------------ what a command gave back

const tagged = (t, tag) => { const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(t); return m ? m[1] : ''; };
// The terminal's colours and cursor moves out, the shell's escaped < > & back (Claude Code keeps a command's
// output with them escaped), its carriage-return redraws as their last state.
const plainOut = (s, unescape) => {
  let t = String(s || '').replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\x1b[()][A-Z0-9]|\x1b[=>]/g, '');
  t = t.replace(/\r\n/g, '\n').split('\n').map((l) => l.slice(l.lastIndexOf('\r') + 1)).join('\n');
  if (unescape) t = t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
  return t.replace(/^\s*\n/, '').replace(/\s+$/, '');
};
const lineCount = (s) => (s ? s.split('\n').length : 0);

/**
 * What a command the person ran gave back, as its chat item's `run`: its
 * output and errors (Claude Code's <bash-stdout> and <bash-stderr>, or a
 * slash command's <local-command-stdout> and <local-command-stderr>) as
 * plain text, at most OUT_MAX each. Claude Code keeps no exit code: a "! ..."
 * that failed has its whole output under its errors and none under its
 * output, so that is failed; an "Exit code N" line at its errors' end is its
 * code. Its "(Bash completed with no output)" is no output; its "Shell cwd
 * was reset" note is its own, not the command's.
 */
export function runOf(out, err, { slash = false } = {}) {
  let o = plainOut(out, !slash), e = plainOut(err, !slash);
  if (!slash && o === '(Bash completed with no output)') o = '';
  if (!slash) e = e.replace(/(^|\n)Shell cwd was reset to [^\n]*/g, '').replace(/^\s*\n/, '').replace(/\s+$/, '');
  // A slash command's hint about the terminal's keys (ctrl+o): no such key in a chat.
  if (slash) o = o.replace(/\s*\((?:ctrl|shift|esc|tab)\+?[^)]*\)/gi, '').replace(/\s+$/, '');
  let code = null;
  const cm = /(?:^|\n)Exit code (\d{1,3})$/.exec(e);
  if (cm) { code = Number(cm[1]); e = e.slice(0, cm.index).replace(/\s+$/, ''); }
  const failed = code != null ? code !== 0 : !!e && !o;
  const lines = lineCount(o) + lineCount(e);
  const cut = o.length > OUT_MAX || e.length > OUT_MAX;
  return { state: failed ? 'failed' : 'ok', code, out: o.slice(0, OUT_MAX), err: e.slice(0, OUT_MAX), lines, ...(cut ? { cut: true } : {}) };
}

/** Whether a file is one of Codex's conversations (<CODEX_HOME>/sessions/.../rollout-<time>-<id>.jsonl). */
export function isCodexRollout(file) {
  if (typeof file !== 'string' || !/^rollout-.*\.jsonl$/.test(path.basename(file))) return false;
  const rel = path.relative(path.join(codexHome(), 'sessions'), path.resolve(file));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}
/** Whether a file is read as a chat: Claude Code's or Codex's. */
export const isChatFile = (file) => isClaudeTranscript(file) || isCodexRollout(file);

/** Whether a file is a Claude Code transcript. */
export function isClaudeTranscript(file) {
  if (typeof file !== 'string' || !file.endsWith('.jsonl')) return false;
  const rel = path.relative(PROJECTS_DIR, path.resolve(file));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

// ------------------------------------------------------------ one record, as events

function contentOf(rec) {
  if (rec.type === 'user' && rec.message) return rec.message.content;
  if (rec.type === 'attachment' && rec.attachment && rec.attachment.type === 'queued_command') return rec.attachment.prompt;
  return null;
}

// The pictures a person's message carries: [{ ref, type, n }].
function picturesOf(rec, off) {
  const c = contentOf(rec);
  if (!Array.isArray(c)) return [];
  const ids = Array.isArray(rec.imagePasteIds) ? rec.imagePasteIds : [];
  const out = [];
  c.forEach((b, i) => {
    if (b && b.type === 'image' && b.source && b.source.type === 'base64' && IMAGE_TYPES.has(b.source.media_type)) {
      out.push({ ref: `${off}.${i}`, type: b.source.media_type, n: Number.isInteger(ids[out.length]) ? ids[out.length] : null });
    }
  });
  return out;
}

const isToolResults = (c) => Array.isArray(c) && c.some((b) => b && b.type === 'tool_result');

function stripMarks(t) {
  return String(t || '').replace(PICTURE_MARK, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// The files the person sent from the chat (the phone's photo button: POST
// /api/desk/reply `paths`): each one's path typed after their words, a file
// in a project's .inbox, with a backslash before a space and the like (the
// hub's withPaths). Their words without the paths, and the paths, in order.
const INBOX_PATH = /(^|\s)(\/(?:\\.|[^\s\\])*?\/\.inbox\/(?:\\.|[^\s\\/])+)(?=\s|$)/g;
const IMAGE_EXT = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
function inboxOf(words) {
  const paths = [];
  const text = String(words || '').replace(INBOX_PATH, (m, lead, p) => { paths.push(p.replace(/\\(.)/g, '$1')); return lead; });
  return { text: paths.length ? text.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim() : text, paths };
}
// A sent file as a page lists it: its name, its size, a picture's type and ref
// (GET /api/desk/chat/image), from the file as it is now (gone: no size).
function inboxFile(p, ref, machine = null) {
  let size = null;
  // On another machine: the copy the hub kept when it sent it there (server/places.mjs).
  const here = machine ? localPath(machine, p) : p;
  try { const st = fs.statSync(here); if (st.isFile()) size = st.size; } catch { /* gone */ }
  const type = IMAGE_EXT[path.extname(p).toLowerCase()] || null;
  return { name: path.basename(p), size, type, ref: type && size != null && size <= IMAGE_MAX ? ref : null };
}

// The person's message in a record, or null: their words (marks kept) and pictures.
function personOf(rec, off) {
  if (!rec || rec.isSidechain || rec.isMeta || isCompactSummary(rec)) return null;
  const c = contentOf(rec);
  if (c == null || isToolResults(c)) return null;
  if (rec.type === 'attachment') {
    const a = rec.attachment;
    if (!(a.humanTurn || (a.origin && a.origin.kind === 'human'))) return null;
    if (a.commandMode && a.commandMode !== 'prompt') return null;
  }
  const pics = picturesOf(rec, off);
  let t = personText(rec);
  if (t == null) {
    // Pictures and no words at all.
    if (!pics.length) return null;
    const words = Array.isArray(c) ? c.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n').trim() : '';
    if (words) return null;
    t = '';
  }
  return { text: t, pics };
}

// A picture or document a tool call wrote (Write, NotebookEdit): { made: <its path> }.
function madeBy(name, input) {
  if (name !== 'Write' && name !== 'NotebookEdit') return {};
  const f = input && typeof input === 'object' ? input.file_path || input.notebook_path : null;
  return typeof f === 'string' && typeOf(f) ? { made: f } : {};
}

function toolLine(name, input) {
  const i = input && typeof input === 'object' ? input : {};
  const d = typeof i.description === 'string' ? one(i.description) : '';
  if (AGENT_TOOLS.has(name)) return cut('Agent: ' + (d || one(String(i.prompt || '').split('\n')[0]) || 'a task'), 160);
  if (d) return cut(d, 160);
  const file = i.file_path || i.notebook_path || i.path;
  const base = typeof file === 'string' && file ? path.basename(file) : '';
  switch (name) {
    case 'Read': return base ? `Read ${base}` : 'Read a file';
    case 'Edit': case 'MultiEdit': case 'NotebookEdit': return base ? `Edit ${base}` : 'Edit a file';
    case 'Write': return base ? `Write ${base}` : 'Write a file';
    case 'Grep': return `Search for ${cut(i.pattern || '', 60)}`;
    case 'Glob': return `Find ${cut(i.pattern || 'files', 60)}`;
    case 'WebFetch': { try { return `Fetch a page on ${new URL(i.url).host}`; } catch { return 'Fetch a page'; } }
    case 'WebSearch': return `Search the web for ${cut(i.query || '', 60)}`;
    case 'TodoWrite': return 'Update the to-do list';
    case 'Skill': return `Use the ${cut(i.skill || i.command || '', 40)} skill`;
    case 'Bash': {
      const w = String(i.command || '').trim().split(/\s+/).find((x) => !/^\w+=/.test(x)) || '';
      return w ? `Run ${cut(path.basename(w.replace(/^["']|["']$/g, '')), 40)}` : 'Run a command';
    }
    default: {
      const m = /^mcp__(.+?)__(.+)$/.exec(String(name || ''));
      if (m) return `${m[1].replace(/[_-]+/g, ' ')}: ${m[2].replace(/[_-]+/g, ' ')}`;
      return String(name || 'A tool');
    }
  }
}

function commitsIn(name, input) {
  if (name !== 'Bash' || !input || typeof input.command !== 'string') return 0;
  return (input.command.match(COMMIT) || []).length;
}

// A slash command's record (a user record, or a system local_command one):
// the command as typed ("/compact", "/model haiku"), or what it printed.
function slashEvents(t, off, at) {
  if (SLASH_OUT.test(t)) return [{ o: off, k: 'slashout', at, out: tagged(t, 'local-command-stdout').slice(0, OUT_MAX * 2), err: tagged(t, 'local-command-stderr').slice(0, OUT_MAX * 2) }];
  const m = SLASH.exec(t);
  if (!m || !/^\s*<command-(?:name|message)>/.test(t)) return [];
  const name = m[1].startsWith('/') ? m[1] : `/${m[1]}`;
  const args = one(tagged(t, 'command-args') || (SLASH_ARGS.exec(t) || [])[1] || '');
  return [{ o: off, k: 'slash', at, text: args ? `${name} ${args}` : name }];
}

// A record's events, each { o: its line's offset, k, at, ... }; tool
// results go to `results` (tool id -> failed).
function eventsOf(rec, off, results) {
  if (!rec || typeof rec !== 'object' || rec.isSidechain) return [];
  const at = rec.timestamp || null;
  const out = [];
  if (rec.type === 'system' && rec.subtype === 'turn_duration') return [{ o: off, k: 'end', at }];
  // Its context compacted (server/compaction.mjs): a quiet line, never a turn's start or end.
  if (isCompactBoundary(rec)) return [{ o: off, k: 'compact', at, trigger: compactTrigger(rec) }];
  if (isIdleCompactNote(rec)) return [{ o: off, k: 'compactidle', at }];
  // A slash command the person gave Claude Code ("/context", "/model"), and what it printed: a system record of its own.
  if (rec.type === 'system' && rec.subtype === 'local_command' && typeof rec.content === 'string' && !rec.isMeta) return slashEvents(rec.content.trim(), off, at);
  if (rec.type === 'assistant' && rec.message && Array.isArray(rec.message.content)) {
    for (const b of rec.message.content) {
      if (!b) continue;
      if (b.type === 'text' && typeof b.text === 'string') {
        const t = b.text.trim();
        // `lead`: its message goes on to a tool call (Claude Code writes each block as a record of its own, each
        // with the message's stop_reason), so these words lead into a step and are never a reply.
        if (t && !t.startsWith(DEFERRED)) out.push({ o: off, k: 'text', at, text: t, ...(rec.message.stop_reason === 'tool_use' ? { lead: true } : {}) });
      } else if (b.type === 'thinking' && rec.thinkingDisplay === 'updates' && typeof b.thinking === 'string' && b.thinking.trim()) {
        // Its update to the person (Claude Code shows these words in the terminal as it works): words like a text
        // block's, a step note before a tool call, and its reply when the turn has no other words after its last
        // step (a reply cut short when the person's next message came in keeps only this update).
        out.push({ o: off, k: 'text', at, text: b.thinking.trim(), update: true, lead: true });
      } else if (b.type === 'tool_use') {
        out.push({ o: off, k: 'tool', at, id: b.id || null, line: toolLine(b.name, b.input), agent: AGENT_TOOLS.has(b.name), commits: commitsIn(b.name, b.input), ...madeBy(b.name, b.input) });
      }
    }
    return out;
  }
  if (rec.type !== 'user' && rec.type !== 'attachment') return out;
  const c = contentOf(rec);
  if (c == null) return out;
  if (isToolResults(c)) {
    for (const b of c) if (b && b.type === 'tool_result' && b.tool_use_id) results.set(b.tool_use_id, b.is_error === true);
    return out;
  }
  // A compaction's summary: not the person's words, nothing the chat shows (the boundary's line says it).
  if (isCompactSummary(rec)) return out;
  const p = personOf(rec, off);
  if (p) {
    const t = p.text.trim();
    // The hand-off hook's ask is not the person: a turn of its own.
    if (hasTag(t)) return [{ o: off, k: 'nudge', at }];
    if (isResumePrompt(t)) return [{ o: off, k: 'earlier', at }];
    if (isHubLine(t)) return [{ o: off, k: 'card', at, line: t }];
    if (STOPPED.test(t)) return [{ o: off, k: 'end', at, stop: true }];
    return [{ o: off, k: 'you', at, text: t, pics: p.pics }];
  }
  if (rec.type !== 'user') return out;
  const text = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b && b.type === 'text').map((b) => b.text || '').join('\n') : '';
  const t = text.trim();
  // A command the person ran at its prompt ("! cf zones ..." typed, or sent from the Desk or the phone): theirs, as
  // they typed it, never its output (the <bash-stdout> record after it).
  const sh = !rec.isMeta && SHELL.exec(t);
  if (sh && sh[1].trim()) return [{ o: off, k: 'shell', at, text: `! ${sh[1].trim()}` }];
  // What it gave back (the record after it): shown under it (runOf).
  if (!rec.isMeta && SHELL_OUT.test(t)) return [{ o: off, k: 'shellout', at, out: tagged(t, 'bash-stdout').slice(0, OUT_MAX * 2), err: tagged(t, 'bash-stderr').slice(0, OUT_MAX * 2) }];
  if (!rec.isMeta) { const sl = slashEvents(t, off, at); if (sl.length) return sl; }
  if (STOPPED.test(t)) return [{ o: off, k: 'end', at, stop: true }];
  // A turn not the person's: a task's notification, another session's message.
  if (/^<task-notification/.test(t) || (rec.origin && rec.origin.kind === 'peer') || /^Another Claude session sent a message/.test(t)) return [{ o: off, k: 'nudge', at }];
  return out;
}

// ------------------------------------------------------------ one of Codex's records, as the same events

// A pasted picture as Codex keeps it: a data URL in an input_image.
function codexPicture(b) {
  const u = b && b.type === 'input_image' ? (typeof b.image_url === 'string' ? b.image_url : b.image_url && b.image_url.url) : null;
  const m = typeof u === 'string' ? /^data:(image\/[a-z]+);base64,/.exec(u.slice(0, 64)) : null;
  return m && IMAGE_TYPES.has(m[1]) ? { type: m[1], data: u.slice(m[0].length) } : null;
}
// A tool call's one line, in the words Claude Code's get: what a command runs, the file a patch changes.
function codexTool(p) {
  const raw = typeof p.arguments === 'string' ? p.arguments : typeof p.input === 'string' ? p.input : '';
  let a = {};
  try { a = JSON.parse(raw) || {}; } catch { /* a script, or a patch */ }
  const name = String(p.name || '');
  if (name === 'apply_patch') {
    const patched = [...raw.matchAll(/^\*\*\* (Add|Update|Delete) File: (.+)$/gm)];
    const first = patched[0];
    return { line: first ? `${{ Add: 'Write', Update: 'Edit', Delete: 'Delete' }[first[1]]} ${path.basename(first[2].trim())}${patched.length > 1 ? ` and ${patched.length - 1} more` : ''}` : 'Edit a file', commits: 0 };
  }
  if (p.type === 'web_search_call') return { line: toolLine('WebSearch', { query: (p.action && p.action.query) || '' }).replace(/ for $/, ''), commits: 0 };
  if (name === 'update_plan') return { line: 'Update the to-do list', commits: 0 };
  // Waiting on a command it started, or typing into it: no step of its own.
  if (name === 'write_stdin' || name === 'wait') return null;
  const inScript = /\bcmd"?\s*:\s*("(?:[^"\\]|\\.)*")/.exec(raw);
  let cmd = a.cmd || a.command || (p.action && p.action.command) || null;
  if (!cmd && inScript) { try { cmd = JSON.parse(inScript[1]); } catch { /* not a string */ } }
  // ["bash", "-lc", "npm test"]: what the shell runs.
  if (Array.isArray(cmd)) cmd = cmd.length > 2 && /^-\w*c$/.test(cmd[1]) ? cmd[2] : cmd.join(' ');
  if (typeof cmd === 'string' && cmd) return { line: toolLine('Bash', { command: cmd }), commits: commitsIn('Bash', { command: cmd }) };
  return { line: toolLine(name || 'A tool', a), commits: 0 };
}
const codexFailed = (out) => {
  const m = /(?:Exit code: |exited with code |"exit_code":\s*)(-?\d+)/.exec((typeof out === 'string' ? out : JSON.stringify(out) || '').slice(0, 4000));
  return !!m && Number(m[1]) !== 0;
};
function codexEventsOf(rec, off, results) {
  const p = rec && rec.payload;
  if (!p || typeof p !== 'object') return [];
  const at = rec.timestamp || null;
  if (rec.type === 'compacted') return [{ o: off, k: 'compact', at, trigger: null }];
  if (rec.type === 'event_msg') return p.type === 'task_complete' ? [{ o: off, k: 'end', at }] : p.type === 'turn_aborted' ? [{ o: off, k: 'end', at, stop: true }] : [];
  if (rec.type !== 'response_item') return [];
  if (/_output$/.test(p.type || '')) { if (p.call_id) results.set(p.call_id, codexFailed(p.output)); return []; }
  if (/^(?:custom_tool|function|local_shell|web_search)_call$/.test(p.type || '')) {
    const t = codexTool(p);
    return t ? [{ o: off, k: 'tool', at, id: p.call_id || p.id || null, agent: false, ...t }] : [];
  }
  if (p.type !== 'message' || !Array.isArray(p.content)) return [];
  const text = p.content.filter((b) => b && (b.type === 'input_text' || b.type === 'output_text') && typeof b.text === 'string').map((b) => b.text).join('\n').trim();
  if (p.role === 'assistant') return text && !text.startsWith(DEFERRED) ? [{ o: off, k: 'text', at, text, ...(p.phase === 'commentary' ? { lead: true } : {}) }] : [];
  if (p.role !== 'user') return [];
  // A command the person ran at its prompt ("!ls"), with what it gave back.
  const sh = /^<user_shell_command>\s*<command>\n?([\s\S]*?)\n?<\/command>(?:\s*<result>\n?([\s\S]*?)\n?<\/result>)?/.exec(text);
  if (sh) {
    const back = sh[2] || '', bad = codexFailed(back), out = back.replace(/^[\s\S]*?\nOutput:\n/, '').slice(0, OUT_MAX * 2);
    return [{ o: off, k: 'shell', at, text: `! ${sh[1].trim()}` }, { o: off, k: 'shellout', at, out: bad ? '' : out, err: bad ? out : '' }];
  }
  if (/^<hook_prompt/.test(text)) return [{ o: off, k: 'nudge', at }];
  const t = codexWords(text);
  const pics = p.content.map((b, i) => { const x = codexPicture(b); return x ? { ref: `${off}.${i}`, type: x.type, n: null } : null; }).filter(Boolean);
  if (!t && !pics.length) return [];
  if (hasTag(t)) return [{ o: off, k: 'nudge', at }];
  if (isResumePrompt(t)) return [{ o: off, k: 'earlier', at }];
  if (isHubLine(t)) return [{ o: off, k: 'card', at, line: t }];
  return [{ o: off, k: 'you', at, text: t, pics }];
}

const BOUNDARY = new Set(['you', 'shell', 'slash', 'card', 'earlier']);
const TURN_START = new Set(['you', 'slash', 'card', 'earlier', 'nudge']);

// When the session's busy state began (the live item's `since`, the chat's
// "working 40 s"): the prompt that started the transcript's last turn while
// that turn runs; once it ended, the latest of its end and `desk` (when the
// Desk says it began working, server/nowline.mjs busySince), never the
// prompt before: waiting for a background agent it started (inside that
// turn) or for its stop hooks begins at the latest when the turn ended.
function busyStart(st, desk) {
  for (let i = st.events.length - 1; i >= 0; i--) {
    const e = st.events[i];
    if (e.k === 'end') return e.at && !(desk && Date.parse(desk) > Date.parse(e.at)) ? e.at : desk || null;
    if (TURN_START.has(e.k)) return e.at || desk || null;
  }
  return desk || null;
}

// Where the transcript's running turn began: the offset of the prompt that
// started its last turn, or Infinity when that turn ended (a session the
// Desk says works with its last turn ended, as when it waits for a
// background agent, has nothing of its own running in the transcript).
function runningFrom(st) {
  for (let i = st.events.length - 1; i >= 0; i--) {
    const e = st.events[i];
    if (e.k === 'end') return Infinity;
    if (TURN_START.has(e.k)) return e.o;
  }
  return -Infinity;
}

// ------------------------------------------------------------ a file's events, read backwards

const files = new Map(); // path -> state

function fresh(st, file) {
  return { codex: isCodexRollout(file), ino: st.ino, size: 0, mtimeMs: 0, end: 0, from: 0, events: [], results: new Map(), began: null, started: false };
}

// Whole lines of a buffer read at `base`: [{ off, line }] (line a string).
function linesOf(buf, base, fromIdx, toIdx) {
  const out = [];
  let i = fromIdx;
  while (i < toIdx) {
    let j = buf.indexOf(0x0a, i);
    if (j < 0 || j > toIdx) j = toIdx;
    if (j > i) {
      // Claude Code's copies of whole API requests: never a chat's.
      if (!(buf[i] === 0x7b && buf.toString('latin1', i, Math.min(j, i + 28)).startsWith('{"type":"api-request-blob"'))) out.push({ off: base + i, line: buf.toString('utf8', i, j) });
    }
    i = j + 1;
  }
  return out;
}

function parseLines(st, lines) {
  const evs = [];
  for (const { off, line } of lines) {
    let rec;
    try { rec = JSON.parse(line); } catch { continue; }
    for (const e of (st.codex ? codexEventsOf : eventsOf)(rec, off, st.results)) evs.push(e);
  }
  return evs;
}

// Reads one more chunk backwards: the whole lines before `from`.
function scanBack(st, fd) {
  if (st.from <= 0) return false;
  let size = CHUNK;
  for (;;) {
    const start = Math.max(0, st.from - size);
    const buf = Buffer.alloc(st.from - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    // The first whole line starts after the first newline (or at the file's
    // start); the chunk's last byte is the newline that ends the line before
    // `from`, so a newline there alone means no whole line yet.
    let nl = start === 0 ? -1 : buf.indexOf(0x0a);
    if (nl === buf.length - 1) nl = -1;
    if (start > 0 && nl < 0) {
      if (size >= LINE_MAX) { st.from = start; return true; } // one line too long to read: skipped
      size *= 4;
      continue;
    }
    const evs = parseLines(st, linesOf(buf, start, nl + 1, buf.length));
    st.events = evs.concat(st.events);
    st.from = start + nl + 1;
    return true;
  }
}

// Reads the lines added since the last read (whole lines only).
function scanForward(st, fd, size) {
  if (size <= st.end) return;
  const buf = Buffer.alloc(size - st.end);
  fs.readSync(fd, buf, 0, buf.length, st.end);
  const last = buf.lastIndexOf(0x0a);
  if (last < 0) return;
  const evs = parseLines(st, linesOf(buf, st.end, 0, last));
  for (const e of evs) st.events.push(e);
  st.end += last + 1;
}

function firstTime(fd) {
  const buf = Buffer.alloc(64 * 1024);
  const n = fs.readSync(fd, buf, 0, buf.length, 0);
  for (const l of buf.toString('utf8', 0, n).split('\n')) {
    const m = /"timestamp":"([^"]+)"/.exec(l);
    if (m && !Number.isNaN(Date.parse(m[1]))) return m[1];
  }
  return null;
}

// The file's state, brought up to date with its end; null when unreadable.
function stateOf(file, fd) {
  const st = fs.fstatSync(fd);
  let s = files.get(file);
  // Replaced, shrunk, or grown by more than a page would read: read again from its end.
  if (!s || s.ino !== st.ino || st.size < s.size || st.size - s.end > GROWN_MAX) s = fresh(st, file);
  if (!s.started) {
    // First read: from its end backwards, nothing forward.
    // The end of its last whole line (a line still being written is left for later).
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
    s.began = firstTime(fd);
    s.started = true;
  } else scanForward(s, fd, st.size);
  s.size = st.size;
  s.mtimeMs = st.mtimeMs;
  files.delete(file);
  files.set(file, s);
  while (files.size > FILES_KEPT) files.delete(files.keys().next().value);
  return s;
}

// The first event at or after offset `o` (binary search).
function lowerBound(events, o) {
  let lo = 0, hi = events.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (events[m].o < o) lo = m + 1; else hi = m; }
  return lo;
}

// ------------------------------------------------------------ cards

function parseCardLine(t) {
  if (t.startsWith(DONE_WHEN)) return { card: 'doneWhen', title: null, answer: null, note: null, declined: false, id: null };
  const pm = PLAN_LINE.exec(t);
  if (pm) return { card: 'plan', title: pm[1], answer: null, note: null, declined: false, id: null };
  const sm = SECRET.exec(t.trim());
  if (sm) return { card: 'secret', title: sm[1], answer: 'ready', note: null, declined: false, id: sm[2] };
  if (!t.startsWith(ANSWER)) return { card: 'other', title: null, answer: null, note: null, declined: false, id: null };
  const rest = t.slice(ANSWER.length);
  const i = rest.indexOf('": ');
  const title = rest.slice(0, i);
  const body = rest.slice(i + 3).trim();
  const dm = /^declined(?:\. Their reason: ([\s\S]*))?$/.exec(body);
  if (dm) return { card: null, title, answer: 'declined', note: dm[1] ? dm[1].trim() : null, declined: true, id: null };
  if (/^approved/.test(body)) {
    const id = (/ravenry checkpoint (c[a-z2-7]{7}) --wait/.exec(body) || [])[1] || null;
    return { card: 'approve', title, answer: body.replace(/\s*\((?:what ran and )?its output: ravenry checkpoint c[a-z2-7]{7} --wait\)/, '').trim(), note: null, declined: false, id };
  }
  const km = /^([\s\S]*?)(\s\(region [^)]*\))?(?:\. Their note: ([\s\S]*))?$/.exec(body);
  const isPick = !!(km && (km[2] || km[3] != null));
  return { card: isPick ? 'pick' : null, title, answer: km ? km[1].trim() : body, note: km && km[3] != null ? km[3].trim() : null, declined: false, id: null };
}

const answerAt = (cp) => (cp.answer && cp.answer.at) || cp.closed_at || cp.created_at || null;

// The checkpoint a card line answers: the one whose own line is these
// words (else whose title is this one), answered last before the line was typed.
function matchCard(line, parsed, at, cards) {
  if (!cards || !cards.length) return null;
  if (parsed.id) return cards.find((c) => c.id === parsed.id) || null;
  if (parsed.title == null) return null;
  const closed = cards.filter((c) => c && (c.state === 'answered' || c.state === 'declined') && ['ask', 'pick', 'approve'].includes(c.kind));
  const head = `${ANSWER}${parsed.title}": `;
  const sameLine = closed.filter((c) => { try { return lineFor(c) === line.trim(); } catch { return false; } });
  const sameTitle = sameLine.length ? sameLine : closed.filter((c) => { try { return lineFor(c).startsWith(head); } catch { return false; } });
  const t = at ? Date.parse(at) : Infinity;
  let best = null, bestAt = -Infinity;
  for (const c of sameTitle) {
    const ca = Date.parse(answerAt(c) || '') || 0;
    // Typed after the answer (a minute's slack for clocks).
    if (ca > t + 60000) continue;
    if (ca > bestAt) { best = c; bestAt = ca; }
  }
  return best;
}

function variantsOf(cp) {
  return cp && cp.kind === 'pick' && Array.isArray(cp.variants) ? cp.variants.map((v) => ({ label: String(v.label || ''), ...(cutLabel(v.label) !== String(v.label || '') ? { name: cutLabel(v.label) } : {}), ...(v.description ? { description: v.description } : {}), ...(v.type ? { type: String(v.type) } : {}) })) : null;
}

function cardFromStore(cp) {
  const a = cp.answer || {};
  const declined = cp.state === 'declined' || !!a.declined;
  let answer = null, note = null, said = false;
  if (declined) { answer = 'declined'; note = a.reason || cp.reason || null; }
  // A pick answered in words instead of a variant (the phone's pick card): the words, said, not picked.
  else if (cp.kind === 'pick') { answer = a.pick ? one(cutLabel(a.pick.label)) : a.text != null ? one(a.text) : null; note = a.pick && a.pick.note ? a.pick.note : null; said = !a.pick && a.text != null; }
  else if (cp.kind === 'approve') answer = a.command ? 'approved with their edit' : 'approved';
  else answer = a.option != null ? one(cutLabel(a.option)) : a.text != null ? one(a.text) : null;
  // The card as it was asked (the Desk's card, drawn small in the chat): its options and the one chosen, the
  // command an approve ran.
  const options = cp.kind === 'ask' && Array.isArray(cp.options) ? cp.options.slice(0, 12).map((x) => cut(one(cutLabel(x)), 200)) : null;
  let chosen = null;
  if (!declined && cp.kind === 'ask' && options && Number.isInteger(a.choice) && a.choice >= 0 && a.choice < options.length) chosen = a.choice;
  else if (!declined && cp.kind === 'pick' && a.pick && Array.isArray(cp.variants)) { const k = cp.variants.findIndex((v) => v && v.label === a.pick.label); if (k >= 0) chosen = k; }
  // The option the agent recommended (the recommended mark picture B): "Recommended B, you took it" or "you chose C".
  const rec = cp.kind === 'ask' || cp.kind === 'pick' ? recommendedAfter(readMark({ ...cp })) : null;
  return {
    card: cp.kind, title: one(cp.title).slice(0, 300) || null, answer, note: note ? cut(note, 600) : null, declined, ...(said ? { said: true } : {}),
    ...(rec ? { recommended: rec } : {}),
    ...(options && options.length ? { options } : {}), ...(chosen != null ? { chosen } : {}), ...(cp.kind === 'approve' && cp.command ? { command: cut(String(cp.command), 600) } : {}), ...(cp.kind === 'approve' && cp.why ? { why: cut(one(cp.why), 300) } : {}),
  };
}

function cardItem(e, cards) {
  const p = parseCardLine(e.line);
  const cp = matchCard(e.line, p, e.at, cards);
  const base = cp && cp.kind !== 'secret' ? { ...p, ...cardFromStore(cp) } : p;
  // The line's own words stand when no checkpoint is matched; a secret's value is never in either.
  return {
    kind: 'card', at: e.at, card: base.card || (cp ? cp.kind : 'ask'), title: base.title, answer: base.answer, note: base.note, declined: !!base.declined, ...(base.said ? { said: true } : {}),
    ...(base.options ? { options: base.options } : {}), ...(base.chosen != null ? { chosen: base.chosen } : {}), ...(base.command ? { command: base.command } : {}), ...(base.why ? { why: base.why } : {}),
    ...(base.recommended ? { recommended: base.recommended } : {}),
    checkpoint: cp ? cp.id : p.id, ...(cp && variantsOf(cp) ? { variants: variantsOf(cp) } : {}), from: 'line',
  };
}

// ------------------------------------------------------------ an exchange's items

// `cut`: where the running turn began (runningFrom), Infinity when none
// runs. Its steps so far are marked `running` (the phone draws them as its
// bubble until the turn ends); its words after its last step are a reply
// like any other, shown as soon as they are written, unless they lead into
// a step still to be written.
// `machine`: the machine the session runs on (null on this Mac); there its
// replies carry the files they made (`made`: the paths, docs/REMOTE.md).
function build(st, i0, i1, cards, cut = Infinity, machine = null) {
  const items = [];
  let turn = [];
  // The person's commands still waiting for what they gave back, and each one's event.
  const runs = [];
  const flush = () => {
    if (!turn.length) return;
    const running = turn[0].o > cut;
    if (running) while (turn.length && turn[turn.length - 1].k === 'text' && turn[turn.length - 1].lead) turn.pop();
    if (!turn.length) return;
    let lastTool = -1;
    turn.forEach((e, i) => { if (e.k === 'tool') lastTool = i; });
    const lines = [];
    const texts = [];
    let count = 0, commits = 0, agents = 0, what = null, first = null;
    const made = [];
    turn.forEach((e, i) => {
      if (e.made && !made.includes(e.made)) made.push(e.made);
      if (e.k === 'tool') {
        count++;
        if (!first) first = e.at;
        lines.push({ text: e.line, at: e.at });
        what = e.line;
        if (e.agent) agents++;
        if (e.commits && st.results.get(e.id) === false) commits += e.commits;
      } else if (e.k === 'text') {
        if (i < lastTool) { const s = firstSentence(e.text, 160); if (s) lines.push({ text: s, at: e.at, note: true }); if (!first) first = e.at; }
        else texts.push(e);
      }
    });
    // Its own words after its last step are its reply; its updates there only when it wrote none (cut short).
    if (texts.some((x) => !x.update)) for (let k = texts.length - 1; k >= 0; k--) if (texts[k].update) texts.splice(k, 1);
    if (lines.length) {
      const prev = items[items.length - 1];
      if (prev && prev.kind === 'steps' && !!prev.running === running) {
        prev.count += count; prev.commits += commits; prev.agents += agents; if (what) prev.what = what;
        prev.lines.push(...lines);
        prev.end = turn[turn.length - 1].at || prev.end;
      } else items.push({ kind: 'steps', at: first, end: turn[turn.length - 1].at || first, count, what, commits, agents, lines, ...(running ? { running: true } : {}) });
    }
    if (texts.length) {
      const md = texts.map((x) => x.text).join('\n\n');
      const it = { kind: 'reply', at: texts[0].at, text: md.length > REPLY_MAX ? md.slice(0, REPLY_MAX) : md, cut: md.length > REPLY_MAX };
      // The files it made there and the ones its words name: the hub looks them up on that machine (index.mjs deskChat).
      if (machine) { const named = [...made, ...namedIn(md)].filter((p, k, a) => a.indexOf(p) === k).slice(0, 20); if (named.length) it.made = named; }
      items.push(it);
    }
    turn = [];
  };
  for (let i = i0; i < i1; i++) {
    const e = st.events[i];
    if (e.k === 'you') {
      flush();
      const words = stripMarks(e.text);
      const sent = inboxOf(words);
      // A prompt Ravenry sent for the person (server/sentby.mjs): their words, or what they did, as the bubble; the
      // whole text folded under "Sent by Ravenry".
      const by = sentOf(words);
      const text = by ? by.said : sent.text;
      items.push({ kind: 'you', at: e.at, text: text.length > YOU_MAX ? text.slice(0, YOU_MAX) : text, images: e.pics.map((p) => ({ ...p })), files: sent.paths.map((p, k) => inboxFile(p, `${e.o}.f${k}`, machine)), ...(by ? { sent: { full: words.trim().slice(0, YOU_MAX), what: by.what, ...(by.auto ? { auto: true } : {}) } } : {}) });
    } else if (e.k === 'shell' || e.k === 'slash') {
      flush();
      const it = { kind: 'you', at: e.at, text: e.text.length > YOU_MAX ? e.text.slice(0, YOU_MAX) : e.text, [e.k]: true, images: [], files: [] };
      items.push(it);
      runs.push({ it, i });
    } else if (e.k === 'shellout' || e.k === 'slashout') {
      // Under the newest command of its kind that has nothing back yet.
      const r = [...runs].reverse().find((x) => !x.it.run && !!x.it.shell === (e.k === 'shellout'));
      if (r) r.it.run = runOf(e.out, e.err, { slash: e.k === 'slashout' });
    } else if (e.k === 'card') { flush(); items.push(cardItem(e, cards)); }
    else if (e.k === 'earlier') { flush(); items.push({ kind: 'earlier', at: e.at, sessionId: null }); }
    else if (e.k === 'compact') { flush(); items.push({ kind: 'compacted', at: e.at, idle: false, ...(e.trigger === 'manual' ? { manual: true } : {}) }); }
    else if (e.k === 'compactidle') {
      // Claude Code's note after it compacted a session at rest: its line says so.
      const c = items.length && items[items.length - 1].kind === 'compacted' ? items[items.length - 1] : null;
      if (c) c.idle = true;
    }
    else if (e.k === 'end' || e.k === 'nudge') {
      flush();
      // Its turn stopped by the person: said, once, after what it did.
      if (e.stop && !(items.length && items[items.length - 1].kind === 'stopped')) items.push({ kind: 'stopped', at: e.at });
    } else turn.push(e);
  }
  flush();
  // A command with nothing after it in the transcript yet runs still; one with more after it and nothing back gave
  // nothing the transcript kept.
  for (const r of runs) if (!r.it.run && r.i === st.events.length - 1 && i1 === st.events.length) r.it.run = { state: 'running' };
  for (const it of items) if (it.kind === 'steps' && it.lines.length > STEP_LINES) { it.more = it.lines.length - STEP_LINES; it.lines = it.lines.slice(-STEP_LINES); }
  return items;
}

// ------------------------------------------------------------ a page

/**
 * One page of a transcript's chat: { items, before, began, newest }.
 * `before`: the cursor a previous page gave (null or absent: the newest
 * page). `cards`: the session's checkpoints (server/checkpoints.mjs, of its
 * pane). `earlierOf(sessionId)`: the session a hand-off came from. `running`:
 * whether its turn runs (else read from the transcript); `live`: the Desk's
 * own Now line for it ({ text, at, tool, since }), else one read from the
 * transcript; `since`: when the Desk says its turn began. The live item's
 * `since` is when the turn began: the prompt that started it (the person's,
 * a card line, a notification), else the Desk's word; once that turn ended
 * in the transcript while the Desk says it still works (a background agent
 * running), when it ended or later (busyStart). The steps of the
 * transcript's running turn are marked `running`; every reply is shown as
 * written, also one written while the Desk still says it works (its turn
 * ended with a background agent running, a stop hook still at work).
 * `now`: the hub's clock, so a client counts "working 40 s" on it. Null
 * when the file cannot be read or the cursor is not one.
 *
 * `tail`: what is new since a client's last read, in place of a page (a chat
 * open while its session writes, server/chatwatch.mjs): the newest
 * exchanges back to the one holding that offset (the `next` its last read
 * gave), whatever their count; `before` is where they start, and the client
 * keeps what it has from before that and takes these for the rest. Each
 * item's `x` is where its exchange starts (a card answered on the board,
 * placed by its time, has none). `next`: the offset to send as `tail` next
 * time, the start of the newest exchange (or of the turn still running,
 * when it began earlier). A tail further back than LIMIT_MAX items reads
 * the newest page instead, `reset` (the client takes it whole). A tail past
 * the file's end (a transcript replaced) is null, as a bad cursor is.
 */
export function chatPage(file, { before = null, limit = LIMIT, cards = [], earlierOf = null, running = null, live = null, since = null, busyLine = '', now = Date.now(), tail = null } = {}) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return null; }
  // A mirror of a session on another machine (server/places.mjs): its sent files and made files are there.
  const where = placeOf(file);
  try {
    const st = stateOf(file, fd);
    const lim = Math.max(1, Math.min(LIMIT_MAX, Number(limit) || LIMIT));
    let hi = st.end;
    if (before != null && before !== '') {
      if (!/^\d+$/.test(String(before))) return null;
      hi = Number(before);
      if (hi > st.end) return null;
    }
    let tailAt = null;
    if (tail != null && tail !== '') {
      if (!/^\d+$/.test(String(tail)) || before != null && before !== '') return null;
      tailAt = Number(tail);
      if (tailAt > st.end) return null;
    }
    let reset = false;
    const newest = hi === st.end;
    // Whether its turn runs (else read from the transcript), and where the transcript's running turn began.
    let run = running;
    let t = null;
    if (newest && (run == null || !live)) { t = (st.codex ? readRollout : readTranscript)(file); if (run == null) run = !!(t && t.inTurn); }
    let cut = null;
    let items = [];
    let lo = hi;
    for (;;) {
      if (lo <= 0) break;
      // The last exchange that starts before `lo`.
      let j = lowerBound(st.events, lo) - 1;
      while (j >= 0 && !BOUNDARY.has(st.events[j].k)) j--;
      if (j < 0 && st.from > 0) { scanBack(st, fd); continue; }
      const start = j >= 0 ? st.events[j].o : 0;
      const i0 = j >= 0 ? j : 0;
      if (cut == null) cut = newest && run ? runningFrom(st) : Infinity;
      const got = build(st, i0, lowerBound(st.events, lo), cards, cut, where ? where.machine : null);
      for (const it of got) it.x = start;
      items = got.concat(items);
      lo = start;
      if (tailAt == null ? items.length >= lim : lo <= tailAt) break;
      // A tail too far back: the newest page, taken whole.
      if (items.length >= LIMIT_MAX) { reset = true; if (items.length >= lim) break; }
    }
    // The page's time span, for the cards answered while the session waited.
    const firstEv = st.events[lowerBound(st.events, lo)];
    const nextEv = newest ? null : st.events[lowerBound(st.events, hi)];
    const fromT = lo <= 0 ? -Infinity : Date.parse((firstEv && firstEv.at) || '') || -Infinity;
    const toT = newest ? Infinity : Date.parse((nextEv && nextEv.at) || '') || Infinity;
    const began = Date.parse(st.began || '') || -Infinity;
    const shown = new Set(items.filter((x) => x.kind === 'card' && x.checkpoint).map((x) => x.checkpoint));
    for (const cp of cards || []) {
      if (!cp || shown.has(cp.id) || cp.nobody_waiting === true || !['ask', 'pick', 'approve'].includes(cp.kind)) continue;
      if (cp.state !== 'answered' && cp.state !== 'declined') continue;
      const at = answerAt(cp);
      const t = Date.parse(at || '');
      if (!Number.isFinite(t) || t < began || t < fromT || t >= toT) continue;
      const item = { kind: 'card', at, ...cardFromStore(cp), checkpoint: cp.id, ...(variantsOf(cp) ? { variants: variantsOf(cp) } : {}), from: 'board' };
      let k = items.length;
      while (k > 0 && (Date.parse(items[k - 1].at || '') || 0) > t) k--;
      items.splice(k, 0, item);
    }
    for (const it of items) if (it.kind === 'earlier' && earlierOf) { try { it.sessionId = earlierOf(st.codex ? path.basename(file, '.jsonl').slice(-36) : path.basename(file, '.jsonl')) || null; } catch { /* none */ } }
    if (newest && run) {
      const n = live && live.text ? { text: live.text, at: live.at || null, tool: live.tool || null, from: live.from || null, bg: live.bg || null } : nowOf(t, busyLine, { now });
      // When its busy state began: the prompt that started its turn in the transcript, the turn's end once it
      // ended (busyStart), else what the Desk knows.
      const began = busyStart(st, since || (live && live.since) || null) || (n && n.since) || null;
      // Its Now line, the same words the Desk's row and the chat's head say (2026-12-02: the head said "Thinking about
      // ..." while the bubble said "Working, nothing said yet"): one line, never blanked into a vaguer one. The
      // background work it waits on (server/nowline.mjs bgOf): the bubble's line opens their list.
      items.push({ kind: 'live', text: n.text || '', at: n.at || null, tool: n.tool || null, since: began, ...(n.bg ? { bg: n.bg } : {}) });
    }
    // Where the next tail starts: the newest exchange, or the turn still running when it began before it.
    let next = null;
    for (let k = items.length - 1; k >= 0; k--) if (items[k].x != null) { next = items[k].x; break; }
    if (next != null && newest && run && cut != null && Number.isFinite(cut) && cut < next) {
      let j = lowerBound(st.events, cut + 1) - 1;
      while (j >= 0 && !BOUNDARY.has(st.events[j].k)) j--;
      next = j >= 0 ? st.events[j].o : 0;
    }
    return { items, before: lo > 0 ? String(lo) : null, began: st.began, newest, now, ...(newest ? { next: next == null ? String(lo) : String(next) } : {}), ...(tailAt != null ? { tail: true, ...(reset ? { reset: true } : {}) } : {}) };
  } catch {
    return null;
  } finally { fs.closeSync(fd); }
}

// ------------------------------------------------------------ a pasted picture

/**
 * A picture the person pasted or sent from the chat, by its ref from a page:
 * { type, bytes } or null (not one of theirs, or too big). A pasted one is
 * in their message ("<offset>.<n>"); a sent one is a file in the project's
 * .inbox their message names ("<offset>.f<n>"), read as it is now, a
 * picture by its first bytes too.
 */
export function chatImage(file, ref) {
  const m = /^(\d{1,15})\.(f?)(\d{1,4})$/.exec(String(ref || ''));
  if (!m) return null;
  const off = Number(m[1]), sent = m[2] === 'f', idx = Number(m[3]);
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return null; }
  try {
    const { size } = fs.fstatSync(fd);
    if (off >= size) return null;
    // A line's start: the file's, or right after a newline.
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
    const cx = isCodexRollout(file);
    const ev = (cx ? codexEventsOf : eventsOf)(rec, off, new Map());
    if (!ev.length || ev[0].k !== 'you') return null;
    if (sent) { const p = inboxOf(stripMarks(ev[0].text)).paths[idx]; const where = placeOf(file); return sentImage(p, where ? localPath(where.machine, p) : p); }
    const c = cx ? rec.payload.content : contentOf(rec);
    const pic = cx && Array.isArray(c) ? codexPicture(c[idx]) : null;
    const b = pic ? { type: 'image', source: { type: 'base64', media_type: pic.type, data: pic.data } } : Array.isArray(c) ? c[idx] : null;
    if (!b || b.type !== 'image' || !b.source || b.source.type !== 'base64' || !IMAGE_TYPES.has(b.source.media_type)) return null;
    const data = String(b.source.data || '');
    if (data.length > Math.ceil(IMAGE_MAX / 3) * 4 + 4) return null;
    const bytes = Buffer.from(data, 'base64');
    if (!bytes.length || bytes.length > IMAGE_MAX) return null;
    return { type: b.source.media_type, bytes };
  } catch { return null; } finally { fs.closeSync(fd); }
}

// A sent picture's bytes: a file in a folder named .inbox, a picture by its
// name and its first bytes, at most IMAGE_MAX.
function sentImage(p, here = p) {
  if (!p || !here || path.basename(path.dirname(p)) !== '.inbox') return null;
  const type = IMAGE_EXT[path.extname(p).toLowerCase()];
  if (!type) return null;
  let bytes;
  try { const st = fs.statSync(here); if (!st.isFile() || st.size > IMAGE_MAX || !st.size) return null; bytes = fs.readFileSync(here); } catch { return null; }
  const head = bytes.subarray(0, 12).toString('latin1');
  const real = head.startsWith('\x89PNG') ? 'image/png' : bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : head.startsWith('GIF8') ? 'image/gif' : head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP' ? 'image/webp' : null;
  return real ? { type: real, bytes } : null;
}

// For Trace (server/trace.mjs): one record's events as the chat reads
// them (the person's words, card lines, turn ends), and a tool call's one
// line.
export { eventsOf as chatEvents, toolLine };

// For tests.
export function _reset() { files.clear(); }
export const _internal = { parseCardLine, toolLine, files };
