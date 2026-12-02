// Claude Code's compaction, as its transcript writes it: a system
// compact_boundary record ("Conversation compacted", compactMetadata.trigger
// auto or manual), then a user record holding the summary of what came
// before ("This session is being continued from a previous conversation
// ...", isCompactSummary), and, when it compacted a session at rest before
// its prompt cache expired, a system informational record "Compacted while
// idle". None of it is the person talking, and none of it starts a turn: a
// session whose last turn ended stays at rest after an idle compaction
// (2026-12-02: two sessions at rest read as working, their Now line
// "Thinking about" the summary). A compaction inside a running turn
// (auto, or a /compact typed while it worked) leaves that turn running.

const SUMMARY_WORDS = /^This session is being continued from a previous conversation/;
const IDLE_WORDS = /^Compacted while idle\b/;

function textOf(c) {
  if (typeof c === 'string') return c;
  if (!Array.isArray(c)) return '';
  return c.filter((x) => x && x.type === 'text' && typeof x.text === 'string').map((x) => x.text).join('\n');
}

/** Whether a record is a compaction's boundary. */
export function isCompactBoundary(rec) {
  return !!rec && rec.type === 'system' && rec.subtype === 'compact_boundary';
}

/** The boundary's trigger ('auto', 'manual') or null. */
export function compactTrigger(rec) {
  const m = rec && rec.compactMetadata;
  return m && typeof m.trigger === 'string' ? m.trigger : null;
}

/**
 * Whether a user record is a compaction's summary: marked so, or (a
 * reader going forward that saw the boundary, `afterBoundary`) the first
 * user record after it that is words, not a tool's result, or a record that
 * opens with the summary's own words (a reader going backward, or an
 * older transcript that did not mark it).
 */
export function isCompactSummary(rec, afterBoundary = false) {
  if (!rec || rec.type !== 'user') return false;
  if (rec.isCompactSummary === true) return true;
  const c = rec.message && rec.message.content;
  if (Array.isArray(c) && c.some((x) => x && x.type === 'tool_result')) return false;
  const t = textOf(c).trim();
  // Claude Code's own wrapped lines (a command's output) are never the summary.
  if (afterBoundary) return !!t && !t.startsWith('<');
  return SUMMARY_WORDS.test(t);
}

/** Whether a record is Claude Code's note that it compacted a session at rest. */
export function isIdleCompactNote(rec) {
  return !!rec && rec.type === 'system' && rec.subtype === 'informational' && typeof rec.content === 'string' && IDLE_WORDS.test(rec.content.trim());
}
