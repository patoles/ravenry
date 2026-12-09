// A Claude Code session that started five agents in the background, as its
// transcript writes them (the shapes read from real transcripts, 2.1.332):
// each Agent call with run_in_background and its description, the result
// that launched it (toolUseResult async_launched, its agentId), the turn's
// end, then the task notifications: one agent finished (queued, then
// delivered as a turn's prompt, with its report handed back as another
// session's message before it), one stopped by the session, one waiting on
// its own background work (still at work); two still running. A background
// command ran and finished beside them. Nothing real is read.
//
//   bgAgentsLines({ cwd, sessionId, now, pad, silent }) -> [JSON lines]
//
// `silent`: a sixth agent we have not heard from since 100 minutes ago
// (waiting on its own work then, nothing since: hub/server/nowline.mjs
// QUIET_MS, "silent for 1 h"), and the one waiting on its own work started
// 150 minutes ago, so the silent one falls in the same wave.
//
// `pad`: bytes of api-request records after the agents started (each one
// quoting the calls, as Claude Code's own records do), so the board's tail
// read holds none of the launches and finds them in the part before it.

export const BG_AGENTS = [
  { id: 'toolu_bg_1', agent: 'a1111111111111111', what: 'Fix image paste on the Mac', startMin: 41, end: { min: 12, status: 'completed', summary: 'finished' }, report: true },
  { id: 'toolu_bg_2', agent: 'a2222222222222222', what: 'Pictures: notifications in the design', startMin: 38, end: { min: 20, status: 'killed', summary: 'was stopped by Claude' } },
  { id: 'toolu_bg_3', agent: 'a3333333333333333', what: 'Build notifications A in place', startMin: 30, end: { min: 6, status: 'completed', summary: 'is waiting on its own background work' } },
  { id: 'toolu_bg_4', agent: 'a4444444444444444', what: 'Desk-first full gap sweep', startMin: 22 },
  { id: 'toolu_bg_5', agent: 'a5555555555555555', what: 'Make the chat feel instant', startMin: 9 },
];

export const SILENT_AGENT = { id: 'toolu_bg_6', agent: 'a6060606060606060', what: 'Re-render the landing loops', startMin: 120, end: { min: 100, status: 'completed', summary: 'is waiting on its own background work' } };

export function bgAgentsLines({ cwd, sessionId, now = Date.now(), pad = 0, silent = false } = {}) {
  const AGENTS = silent ? [...BG_AGENTS.map((a) => (a.id === 'toolu_bg_3' ? { ...a, startMin: 150 } : a)), SILENT_AGENT] : BG_AGENTS;
  const at = (m) => new Date(now - m * 60000).toISOString();
  let n = 0;
  const uuid = () => `bg-fixture-${++n}`;
  const base = (timestamp) => ({ parentUuid: null, isSidechain: false, userType: 'external', entrypoint: 'cli', cwd, sessionId, version: '2.1.332', gitBranch: 'main', uuid: uuid(), timestamp });
  const usage = { input_tokens: 8, cache_creation_input_tokens: 3000, cache_read_input_tokens: 120000, output_tokens: 60 };
  const out = [];
  const push = (r) => out.push(JSON.stringify(r));
  push({ ...base(at(45)), type: 'user', message: { role: 'user', content: 'Build the notifications, fix the paste, sweep the Desk and make the chat feel instant.' } });
  push({ ...base(at(44)), type: 'assistant', message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'text', text: 'I am starting the agents now.' }], usage } });
  for (const a of AGENTS) {
    push({ ...base(at(a.startMin)), type: 'assistant', message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'tool_use', id: a.id, name: 'Agent', input: { description: a.what, model: 'opus', prompt: `${a.what}. The brief follows.\nKeep to the scope.`, run_in_background: 'true' } }], usage } });
    push({ ...base(at(a.startMin)), type: 'user', message: { role: 'user', content: [{ tool_use_id: a.id, type: 'tool_result', content: [{ type: 'text', text: `Async agent launched successfully.\nagentId: ${a.agent} (internal ID)\nThe agent is working in the background.` }] }] }, toolUseResult: { isAsync: true, status: 'async_launched', agentId: a.agent, description: a.what } });
  }
  // A command left running, and its end.
  push({ ...base(at(40)), type: 'assistant', message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_bg_cmd', name: 'Bash', input: { command: 'npm run build', description: 'Warm-up build of the app', run_in_background: true } }], usage } });
  push({ ...base(at(40)), type: 'user', message: { role: 'user', content: [{ tool_use_id: 'toolu_bg_cmd', type: 'tool_result', content: 'Command running in background with ID: bcmd1.' }] } });
  push({ ...base(at(8)), type: 'assistant', message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'text', text: 'Five agents are at work; I will report when they are done.' }], usage } });
  push({ ...base(at(8)), type: 'system', subtype: 'turn_duration', durationMs: 2000000 });
  // The api-request records Claude Code writes, each quoting the calls (never read as the session's own).
  if (pad > 0) {
    const quote = JSON.stringify({ role: 'user', content: AGENTS.map((a) => `<task-notification><tool-use-id>${a.id}</tool-use-id><status>killed</status><summary>Agent "${a.what}" was stopped</summary></task-notification> run_in_background`).join('\n') });
    const filler = 'x'.repeat(64 * 1024);
    for (let size = 0; size < pad;) {
      const line = JSON.stringify({ type: 'api-request-blob', sessionId, hash: `h${size}`, message: { role: 'system', content: quote + filler } });
      out.push(line);
      size += line.length + 1;
    }
  }
  const notice = (a, m) => `<task-notification>\n<task-id>${a.agent}</task-id>\n<tool-use-id>${a.id}</tool-use-id>\n<output-file>/tmp/tasks/${a.agent}.output</output-file>\n<status>${a.end.status}</status>\n<summary>Agent "${a.what}" ${a.end.summary}</summary>\n</task-notification>`;
  for (const a of AGENTS.filter((x) => x.end).sort((x, y) => y.end.min - x.end.min)) {
    const m = a.end.min;
    if (a.report) {
      push({ type: 'queue-operation', operation: 'enqueue', timestamp: at(m), sessionId, content: `<agent-message from="${a.agent}">\n[Subagent hand-back] The text below is the final report of a subagent.\n  Done: paste works.\n</agent-message>` });
      push({ ...base(at(m)), type: 'user', message: { role: 'user', content: `Another Claude session sent a message:\n<agent-message from="${a.agent}">\n[Subagent hand-back] Done: paste works.\n</agent-message>` }, isMeta: true, promptSource: 'system', origin: { kind: 'peer', from: a.agent, senderTaskId: a.agent, handback: true } });
    }
    push({ type: 'queue-operation', operation: 'enqueue', timestamp: at(m), sessionId, content: notice(a, m) });
    push({ ...base(at(m)), type: 'user', message: { role: 'user', content: notice(a, m) }, origin: { kind: 'task-notification' }, promptSource: 'system' });
    push({ ...base(at(m)), type: 'assistant', message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'text', text: a.report ? 'The paste fix is in: pictures paste on the Mac now.' : 'Noted.' }], usage } });
    push({ ...base(at(m)), type: 'system', subtype: 'turn_duration', durationMs: 4000 });
  }
  const cmdNotice = '<task-notification>\n<task-id>bcmd1</task-id>\n<tool-use-id>toolu_bg_cmd</tool-use-id>\n<status>completed</status>\n<summary>Background command "Warm-up build of the app" completed (exit code 0)</summary>\n</task-notification>';
  push({ type: 'queue-operation', operation: 'enqueue', timestamp: at(30), sessionId, content: cmdNotice });
  return out;
}

// A turn that ended with one agent still at work in the background (2026-12-02: the session's turn ended with "started
// an agent", the Desk said it was working, its chat showed nothing at work): his message, the Agent call with
// run_in_background and its launch, the reply, the turn's end. No notification yet: the agent runs.
//
//   oneAgentLines({ cwd, sessionId, now, what, startMin }) -> [JSON lines]
export const ONE_AGENT = { id: 'toolu_bg_one', agent: 'a6666666666666666', what: 'Android P5 onboarding, ranking, You', startMin: 46 };

export function oneAgentLines({ cwd, sessionId, now = Date.now(), what = ONE_AGENT.what, startMin = ONE_AGENT.startMin } = {}) {
  const at = (m) => new Date(now - m * 60000).toISOString();
  let n = 0;
  const base = (timestamp) => ({ parentUuid: null, isSidechain: false, userType: 'external', entrypoint: 'cli', cwd, sessionId, version: '2.1.332', gitBranch: 'main', uuid: `one-agent-${++n}`, timestamp });
  const usage = { input_tokens: 8, cache_creation_input_tokens: 3000, cache_read_input_tokens: 120000, output_tokens: 60 };
  const a = ONE_AGENT;
  return [
    { ...base(at(startMin + 4)), type: 'user', message: { role: 'user', content: 'Merge phase 4, then start phase 5 on Android.' } },
    { ...base(at(startMin)), type: 'assistant', message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'tool_use', id: a.id, name: 'Agent', input: { description: what, model: 'opus', prompt: `${what}. The brief follows.`, run_in_background: true } }], usage } },
    { ...base(at(startMin)), type: 'user', message: { role: 'user', content: [{ tool_use_id: a.id, type: 'tool_result', content: [{ type: 'text', text: `Async agent launched successfully.\nagentId: ${a.agent} (internal ID)\nThe agent is working in the background.` }] }] }, toolUseResult: { isAsync: true, status: 'async_launched', agentId: a.agent, description: what } },
    { ...base(at(startMin - 1)), type: 'assistant', message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'text', text: 'Phase 5 is running: onboarding, rankings, streak and the You tab. It follows the pictures you approved.' }], usage } },
    { ...base(at(startMin - 1)), type: 'system', subtype: 'turn_duration', durationMs: 300000 },
  ].map((r) => JSON.stringify(r));
}
