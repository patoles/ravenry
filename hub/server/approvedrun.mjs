// An approved command still running. A session asks to run a command
// (`ravenry approve`, a checkpoint of kind approve or a secret typed into
// one); the person approves it; ravenryd runs it in a pane of its own and
// the checkpoint says state 'running', run.pane, until the command ends
// and it closes (daemon/internal/server/checkpoints.go startRun and
// finishRun). All that time the session that asked is at work on it: its
// state is Working, its words say the command, and the card it asked is
// answered, never a "Wants to run" mark. Once the run ends the session's
// own state applies again (2026-12-12: a session handed back while
// its approved Aseprite build ran; the hub kept the approve mark and said
// Needs you, the Mac put the project in Idle with no time).
//
// Pure functions, tested in hub/tools/approvedrun-test.mjs.
import { t } from './strings.mjs';

// The states a run stands in for: at rest (handed back, idle for long,
// nothing known). A question, a dialog, a draft or a blocked program still
// needs the person; a working session and a handed-off one keep their own.
const AT_REST = new Set(['handback', 'stale', 'idle', 'unknown', 'none']);

/**
 * The approved commands running now, by the tab id of the session that
 * asked (`tabOf(pane)`: "ravenry:<pane>", as checkpointsView keys a
 * checkpoint to its session): { id, command, pane, since }, the latest
 * approved when one session has more than one.
 */
export function runsOf(checkpoints, tabOf) {
  const out = new Map();
  for (const cp of checkpoints || []) {
    if (!cp || cp.state !== 'running' || !cp.pane || !cp.run || !cp.run.pane) continue;
    const tab = tabOf(cp.pane, cp.machine || null);
    if (!tab) continue;
    const command = String((cp.answer && cp.answer.command) || cp.command || '').split('\n')[0].replace(/\s+/g, ' ').trim();
    const since = (cp.answer && cp.answer.at) || cp.created_at || null;
    const prev = out.get(tab);
    if (!prev || String(since || '') > String(prev.since || '')) out.set(tab, { id: cp.id, command, pane: cp.run.pane, since });
  }
  return out;
}

/** A session's state with the approved command it runs: Working since it was approved, the run on it; else as it was. */
export function withRun(st, run) {
  if (!run || !st || !AT_REST.has(st.state)) return st;
  return { ...st, state: 'working', since: run.since || st.since || null, run, reasons: [`runs the command approved on card ${run.id} in pane ${run.pane}`, ...(st.reasons || [])] };
}

/** What a session running an approved command says it does: "Running bash build.sh", cut to one line. */
export function runLine(run) {
  const c = String((run && run.command) || '');
  return t('side.running', { command: c.length > 120 ? c.slice(0, 117).replace(/\s+\S*$/, '') + '...' : c });
}
