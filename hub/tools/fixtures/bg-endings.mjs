// Every way a background agent ends, as Claude Code 2.1.335 writes it in the
// session that started it (the shapes read from real transcripts on
// 2026-12-09, where finished agents stayed "running for 1 day" or "waiting
// on its own work, 16 hours"). Nothing real is read.
//
//   endingsLines({ cwd, sessionId, now, pad }) -> [JSON lines]
//
// - handback: its report handed back (SubagentHandback) and no notification at
//   all; the queued copy opens with the harness's artifact note.
// - waitfinish: it stopped with its own background work running ("is waiting
//   on its own background work", under its call's id), notified again with
//   its task id alone, then handed back and "finished" under its task id.
// - resumed: finished, was sent another message (SendMessage: "Resuming
//   agent", toolUseResult.resumedAgentId), then finished again under the
//   SendMessage call's id.
// - stalefinish: finished (queued), resumed before that notification was
//   delivered, the delivery read after the resume (sentAtMs before it).
// - stopped: stopped by TaskStop, notified "killed" under its task id alone.
// - old: started three days ago, waiting on its own work three hours ago,
//   no end ever written.
// - live: started three days ago, no end, its own transcript written a
//   minute ago (the test writes that file).
//
// `pad`: bytes of api-request records after the launches, so the board's
// tail read holds none of them and finds them in the part before it.

export const ENDINGS = {
  handback: { id: 'toolu_end_hb', agent: 'ae000000000000001', what: 'Report handed back only', startMin: 50 },
  waitfinish: { id: 'toolu_end_wf', agent: 'ae000000000000002', what: 'Waited on its own work, then finished', startMin: 48 },
  resumed: { id: 'toolu_end_rs', agent: 'ae000000000000003', what: 'Finished, resumed, finished again', startMin: 46 },
  stalefinish: { id: 'toolu_end_sf', agent: 'ae000000000000004', what: 'Resumed before its finish was read', startMin: 44 },
  stopped: { id: 'toolu_end_st', agent: 'ae000000000000005', what: 'Stopped by TaskStop', startMin: 42 },
  old: { id: 'toolu_end_old', agent: 'ae000000000000006', what: 'Started days ago, never heard end', startMin: 3 * 24 * 60 },
  live: { id: 'toolu_end_live', agent: 'ae000000000000007', what: 'Started days ago, still writing', startMin: 3 * 24 * 60 - 1 },
};

export function endingsLines({ cwd, sessionId, now = Date.now(), pad = 0 } = {}) {
  const at = (m) => new Date(now - m * 60000).toISOString();
  const atMs = (m) => now - m * 60000;
  let n = 0;
  const base = (timestamp) => ({ parentUuid: null, isSidechain: false, userType: 'external', entrypoint: 'cli', cwd, sessionId, version: '2.1.335', gitBranch: 'main', uuid: `bg-end-${++n}`, timestamp });
  const usage = { input_tokens: 8, cache_creation_input_tokens: 3000, cache_read_input_tokens: 120000, output_tokens: 60 };
  const out = [];
  const push = (r) => out.push(JSON.stringify(r));
  const say = (m, text) => push({ ...base(at(m)), type: 'assistant', message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'text', text }], usage } });
  const launch = (a) => {
    push({ ...base(at(a.startMin)), type: 'assistant', message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'tool_use', id: a.id, name: 'Agent', input: { description: a.what, prompt: `${a.what}. The brief.`, run_in_background: true } }], usage } });
    push({ ...base(at(a.startMin)), type: 'user', message: { role: 'user', content: [{ tool_use_id: a.id, type: 'tool_result', content: [{ type: 'text', text: `Async agent launched successfully.\nagentId: ${a.agent} (internal ID)` }] }] }, toolUseResult: { isAsync: true, status: 'async_launched', agentId: a.agent, description: a.what } });
  };
  // A notification: queued, then delivered as a turn's prompt (sentAtMs when it was sent). `useId` null: its task id alone.
  const notice = (a, m, { useId = a.id, status = 'completed', summary = 'finished', deliverMin = m } = {}) => {
    const body = `<task-notification>\n<task-id>${a.agent}</task-id>\n${useId ? `<tool-use-id>${useId}</tool-use-id>\n` : ''}<output-file>/tmp/tasks/${a.agent}.output</output-file>\n<status>${status}</status>\n<summary>Agent "${a.what}" ${summary}</summary>\n<note>A task-notification fires each time this agent stops.</note>\n<result>This agent's report was delivered to you as a message from "${a.agent}".</result>\n</task-notification>`;
    push({ type: 'queue-operation', operation: 'enqueue', timestamp: at(m), sessionId, content: body });
    push({ ...base(at(deliverMin)), type: 'user', message: { role: 'user', content: body }, origin: { kind: 'task-notification', producer: 'session-task' }, promptSource: 'system', sentAtMs: atMs(m) });
  };
  const handback = (a, m, { note = false, meta = true } = {}) => {
    const pre = note ? '<artifact-content-authored-by-others/>\nThis agent read Artifact content written by people other than you.\n' : '';
    push({ type: 'queue-operation', operation: 'enqueue', timestamp: at(m), sessionId, content: `<agent-message from="${a.agent}">\n${pre}[Subagent hand-back] The text below is the final report of a subagent.\n  Done.\n</agent-message>` });
    if (meta) push({ ...base(at(m)), type: 'user', message: { role: 'user', content: `Another Claude session sent a message:\n<agent-message from="${a.agent}">\n[Subagent hand-back] Done.\n</agent-message>` }, isMeta: true, promptSource: 'system', origin: { kind: 'peer', from: a.agent, senderTaskId: a.agent, handback: true }, sentAtMs: atMs(m) });
  };
  const sendMessage = (a, m, id) => {
    push({ ...base(at(m)), type: 'assistant', message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'tool_use', id, name: 'SendMessage', input: { to: a.agent, summary: 'One more thing', message: 'One more thing.' } }], usage } });
    const tur = { success: true, message: `Resuming agent ${a.agent.slice(0, 7)}`, resumedAgentId: a.agent, revivedAgentId: a.agent };
    push({ ...base(at(m)), type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: [{ type: 'text', text: JSON.stringify(tur) }] }] }, toolUseResult: tur });
  };
  const E = ENDINGS;

  push({ ...base(at(3 * 24 * 60 + 5)), type: 'user', message: { role: 'user', content: 'Start the agents.' } });
  launch(E.old); launch(E.live);
  for (const k of ['handback', 'waitfinish', 'resumed', 'stalefinish', 'stopped']) launch(E[k]);
  say(40, 'They are at work.');
  push({ ...base(at(40)), type: 'system', subtype: 'turn_duration', durationMs: 2000 });
  if (pad > 0) {
    const filler = 'x'.repeat(64 * 1024);
    for (let size = 0; size < pad;) {
      const line = JSON.stringify({ type: 'api-request-blob', sessionId, hash: `h${size}`, message: { role: 'system', content: `run_in_background async_launched ${filler}` } });
      out.push(line);
      size += line.length + 1;
    }
  }
  // handback: the report alone, the queued copy with the artifact note, its meta copy too.
  handback(E.handback, 35, { note: true });
  // waitfinish: waiting under its call's id, waiting again under its task id, then its report and "finished".
  notice(E.waitfinish, 34, { summary: 'is waiting on its own background work' });
  notice(E.waitfinish, 30, { useId: null, summary: 'is waiting on its own background work' });
  handback(E.waitfinish, 25);
  notice(E.waitfinish, 25, { useId: null });
  // resumed: finished, resumed, finished again under the SendMessage's id.
  handback(E.resumed, 33); notice(E.resumed, 33);
  sendMessage(E.resumed, 31, 'toolu_end_send_rs');
  handback(E.resumed, 20, { note: true }); notice(E.resumed, 20, { useId: 'toolu_end_send_rs' });
  // stalefinish: its finish queued at 29, resumed at 28, that finish delivered at 27 (sent at 29): it runs.
  push({ type: 'queue-operation', operation: 'enqueue', timestamp: at(29), sessionId, content: `<task-notification>\n<task-id>${E.stalefinish.agent}</task-id>\n<tool-use-id>${E.stalefinish.id}</tool-use-id>\n<status>completed</status>\n<summary>Agent "${E.stalefinish.what}" finished</summary>\n</task-notification>` });
  sendMessage(E.stalefinish, 28, 'toolu_end_send_sf');
  push({ ...base(at(27)), type: 'user', message: { role: 'user', content: `<task-notification>\n<task-id>${E.stalefinish.agent}</task-id>\n<tool-use-id>${E.stalefinish.id}</tool-use-id>\n<status>completed</status>\n<summary>Agent "${E.stalefinish.what}" finished</summary>\n</task-notification>` }, origin: { kind: 'task-notification' }, promptSource: 'system', sentAtMs: atMs(29) });
  // old: waiting on its own work three hours ago, then nothing.
  notice(E.old, 180, { summary: 'is waiting on its own background work' });
  // stopped: TaskStop, "killed" under its task id alone.
  notice(E.stopped, 22, { useId: null, status: 'killed', summary: 'was stopped' });
  say(5, 'Noted.');
  push({ ...base(at(5)), type: 'system', subtype: 'turn_duration', durationMs: 2000 });
  return out;
}
