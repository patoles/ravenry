// The old session of a hand-off ends once its fresh session has started
// (2026-11-29, the person: "End it now, and from now on end the old session once
// the new one has started"). Before, the old one stayed open by design and
// idled for ever, still listed as running, holding its background shells.
//
// This module is the decision, from what the board already has (the
// marker, the hook events of both sessions); server/index.mjs
// (endOldSessions) reads the old session's screen and does the ending.
//
// "Started" is the fresh session's first turn, by its hook events (every
// assistant that hands off sends them: Claude Code, Codex, OpenCode,
// Antigravity CLI): its prompt went in and either its turn ended (a Stop)
// or it finished a tool call in that turn (reading the hand-off is its
// first). A fresh session told to "continue from it" often works on for a
// long time in that first turn, so waiting for its Stop alone would keep
// the old one up all that time and run into the timeout below.
//
// Never ended:
//   - a hand-off whose fresh session did not start (still `written`: a
//     resumeError, a question its tab asked): today's behaviour, the board
//     says it stays open;
//   - no first turn within FIRST_TURN_MS of the start, or the fresh session
//     ended before one: kept, and said (oldKeptAt, oldKeptWhy);
//   - an old session the person went back to (a prompt after its hand-off
//     was written): kept, and said;
//   - while the old session is mid-turn, or has text typed in its prompt
//     (index.mjs reads its screen): it waits until it is at rest;
//   - hand-offs older than RECENT_MS (done before this rule, or left for
//     hours): left as they are, nothing written.
// The marker records it (oldEndingAt before anything is signalled, then
// oldEndedAt or oldKeptAt), so a restart or a second board never acts twice.

export const FIRST_TURN_MS = Number(process.env.MC_FIRST_TURN_MS) || 10 * 60000;
export const RECENT_MS = 6 * 3600 * 1000;

const t = (x) => Date.parse(x || '') || 0;

// The fresh session's first turn from its events (hooks/events.mjs
// summary): { at, by: 'stop' | 'tool' } or null.
export function firstTurn(fresh) {
  if (!fresh || fresh.endedAt) return null;
  const start = t(fresh.startedAt);
  if (fresh.lastStop && t(fresh.lastStop.at) >= start) return { at: fresh.lastStop.at, by: 'stop' };
  // Mid-turn (its last state event is the prompt) with a later event: a
  // tool call it finished in that turn.
  if (fresh.lastPromptAt && t(fresh.lastPromptAt) >= start && fresh.last && fresh.last.event === 'UserPromptSubmit' && t(fresh.lastEventAt) > t(fresh.lastPromptAt)) return { at: fresh.lastEventAt, by: 'tool' };
  return null;
}

// What to do with one marker now:
//   { act: 'none' }                 not this rule's (not resumed, done, old)
//   { act: 'wait', why }            not yet: 'fresh' (no first turn yet), 'busy'
//   { act: 'keep', why }            never: the words the board shows after "stays open: "
//   { act: 'end', turn }            end it (index.mjs still checks its prompt)
// `old`: the old session's events summary (or null); `busy`: mid-turn or a
// dialog by the board's state.
export function decide({ m, fresh, old, busy = false, now = Date.now() }) {
  if (!m || m.state !== 'resumed' || m.oldEndedAt || m.oldKeptAt || m.oldEndingAt) return { act: 'none' };
  const since = t(m.resumedAt) || t(m.resumeLaunchedAt) || t(m.resumeStartedAt);
  if (!since || now - since > RECENT_MS) return { act: 'none' };
  const turn = firstTurn(fresh);
  if (!turn) {
    if (fresh && fresh.endedAt) return { act: 'keep', why: 'the fresh session ended before it answered' };
    if (now - since > FIRST_TURN_MS) return { act: 'keep', why: `the fresh session hadn't answered after ${Math.round(FIRST_TURN_MS / 60000) || 1} minute${Math.round(FIRST_TURN_MS / 60000) > 1 ? 's' : ''}` };
    return { act: 'wait', why: 'fresh' };
  }
  // A prompt typed into the old session after its hand-off was written: the
  // person went back to it, so it is theirs now.
  if (old && old.lastPromptAt && m.writtenAt && t(old.lastPromptAt) > t(m.writtenAt) + 1000) return { act: 'keep', why: 'you went back to it' };
  if (old && old.endedAt) return { act: 'end', turn, gone: true };
  if (busy) return { act: 'wait', why: 'busy' };
  return { act: 'end', turn };
}

// What the board says while it waits (handoffView oldWaits).
export const WAIT_WORDS = {
  fresh: 'The old session closes once the fresh one has read the hand-off.',
  busy: 'The old session closes once its turn ends.',
  typed: "The old session closes once its prompt is empty. There's text typed in it.",
  unread: 'The old session closes once Ravenry can read its tab.',
};
