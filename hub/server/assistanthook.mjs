// The hook side of the assistant interface (server/assistant.mjs): which
// assistant ran hooks/events.mjs, and its event in the board's shape. No
// imports: the hook loads this on every event and must start fast (as
// server/termenv.mjs for the terminal).
//
//   claude  Claude Code's hooks: the event as it comes (docs/STATE-RULES.md).
//   codex   OpenAI Codex's hooks (0.166.0): the same names for SessionStart,
//           SessionEnd, UserPromptSubmit and Stop. Codex has no Notification
//           event; PermissionRequest (an approval about to be asked) is
//           recorded as Claude Code's permission_prompt Notification, so every
//           rule that reads one (Needs you, the alert) reads it the same.
//           Interrupt (Esc, or a refused approval) is its own event: the turn
//           ended without a Stop.

export const ASSISTANTS = ['claude', 'codex'];

// `--assistant=<kind>` in the hook's command; none is Claude Code.
export function assistantOf(argv = process.argv) {
  const a = (argv.find((x) => String(x).startsWith('--assistant=')) || '').slice('--assistant='.length);
  return ASSISTANTS.includes(a) ? a : 'claude';
}

const cap = (s, n) => {
  if (typeof s !== 'string') return undefined;
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 3) + '...' : t;
};

// The event name and the fields particular to this assistant's input.
// Returns { event, extra } or null for an event the board does not record.
export function shape(assistant, input) {
  const ev = input.hook_event_name;
  if (assistant !== 'codex') return { event: ev, extra: {} };
  if (ev === 'PermissionRequest') {
    const ti = input.tool_input || {};
    const what = (typeof ti.description === 'string' && ti.description) || (typeof ti.command === 'string' ? `Run ${ti.command}` : null) || `Codex asks to use ${input.tool_name || 'a tool'}`;
    return { event: 'Notification', extra: { notification_type: 'permission_prompt', message: cap(what, 300), title: cap(input.tool_name, 100), source_event: 'PermissionRequest' } };
  }
  if (['SessionStart', 'SessionEnd', 'UserPromptSubmit', 'Stop', 'Interrupt'].includes(ev)) return { event: ev, extra: {} };
  return null;
}

// An assistant that reports its state through `ravenryd hook --assistant
// <id> --state <state>` (its registry `hooks` is 'state', server/
// assistants.mjs): the daemon's report as the input of the board's event
// with that meaning, so every rule that reads Claude Code's events reads
// it the same. working is a turn going on (UserPromptSubmit), needs_you a
// Notification (a permission, or a question for any other need), idle the
// turn's end (Stop; SessionStart at its start) and ended SessionEnd.
// `rep` is the daemon's agent report; null when it says no state.
export function stateInput(rep) {
  if (!rep || !rep.data || typeof rep.data.session_id !== 'string') return null;
  const ev = rep.event;
  const base = { ...rep.data };
  if (rep.state === 'working') return { ...base, hook_event_name: 'UserPromptSubmit' };
  if (rep.state === 'needs_you') {
    const need = rep.need && rep.need.kind === 'permission' ? 'permission_prompt' : 'agent_needs_input';
    const msg = (rep.need && rep.need.message) || rep.message || undefined;
    return { ...base, hook_event_name: 'Notification', notification_type: need, ...(msg ? { message: msg } : {}) };
  }
  if (rep.state === 'idle') return { ...base, hook_event_name: ev === 'SessionStart' ? 'SessionStart' : 'Stop' };
  if (rep.state === 'ended') return { ...base, hook_event_name: 'SessionEnd' };
  return null;
}

// The process that ran this hook: the assistant (Claude Code or Codex, or
// Codex's app-server). Claude Code and Codex run a hook through `sh -c`,
// which execs the single command, so that is the hook's parent, except
// when the command is the Mac app's executable run as Node (the hooks the
// Electron app wrote, `ELECTRON_RUN_AS_NODE=1 .../Contents/MacOS/Ravenry
// <script>`): the native app's NodeRunner.swift starts Node as its child
// and stays its parent, so it says in RAVENRY_RELAY="<its pid>:<its
// parent's pid>" whose process it stands in for. Taken only when this
// process's parent is that relay, so a value inherited from further up
// (a pane started under the hub) is never believed.
export function hookParent(ppid = process.ppid, env = process.env) {
  const m = /^(\d+):(\d+)$/.exec(String(env.RAVENRY_RELAY || ''));
  return m && Number(m[1]) === ppid && Number(m[2]) > 1 ? Number(m[2]) : ppid;
}

// Is this Codex hook run by Codex's shared app-server daemon? Codex started
// outside cmux runs its sessions in one daemon (`codex app-server`), and its
// hooks run there with the environment of whichever terminal started the
// daemon, so CMUX_SURFACE_ID, ITERM_SESSION_ID and the like may name another
// session's tab (measured on 0.166.0: a second session in a new cmux tab
// reported the first tab's surface). Inside cmux, cmux's wrapper starts
// Codex with its hooks in the session's own process, which is not the
// daemon. A worker's own app-server (`codex app-server --listen stdio://`,
// Ravenry's worker on cards, docs/WORKERS.md step 4) is not the daemon: it
// serves one client and runs in its pane's own environment. `ps` costs about
// 10 ms; only Codex's hooks ask.
export async function codexDaemon(ppid = hookParent()) {
  try {
    const { execFileSync } = await import('node:child_process');
    const cmd = execFileSync('/bin/ps', ['-o', 'command=', '-p', String(ppid)], { encoding: 'utf8', timeout: 500, stdio: ['ignore', 'pipe', 'ignore'] });
    return sharedAppServer(cmd);
  } catch { return false; }
}
/** An app-server's command line: shared unless it listens on its own stdio. */
export const sharedAppServer = (cmd) => /\sapp-server(\s|$)/.test(cmd) && !/\s(--stdio|--listen[ =]stdio:\/\/)(\s|$)/.test(cmd);
