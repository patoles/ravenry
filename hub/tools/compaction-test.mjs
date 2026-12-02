#!/usr/bin/env node
// Claude Code's compaction (server/compaction.mjs) on made-up transcripts of
// the shapes it writes: a compact_boundary, a user record holding the
// summary ("This session is being continued from a previous conversation
// ...", isCompactSummary), and, for a session compacted at rest before its
// prompt cache expired, the informational note "Compacted while idle".
//
// 1. Idle compaction after a finished turn (2026-12-02: two sessions at rest
//    read as working, their Now line "Thinking about" the summary): at rest
//    by its transcript, its hook events and its screen alike; no Now line;
//    the person's last words are still their own; the hand-off hook's
//    "newest prompt" is theirs, not the summary; the chat shows a quiet
//    "Compacted while idle" line at its time, never their bubble; Trace's
//    last reply stands. The same with the summary unmarked (the record
//    right after the boundary), and read in pieces as the file grows.
// 2. Auto compaction inside a running turn: the turn runs on, its Now line
//    is what it does, the chat shows "Context compacted" between its steps
//    and its live item; the turn's end puts it at rest.
// 3. A manual /compact at rest: the person's /compact is theirs, the
//    summary is not; at rest.
// 4. The hook path: a SessionStart (source compact) after the Stop leaves
//    the Stop as the session's state.
// No board, no model, no terminal.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const TMP = fs.mkdtempSync(path.join(ROOT, '.tmp', 'compaction-test-'));

const { readTranscript } = await import('../server/transcript.mjs');
const nl = await import('../server/nowline.mjs');
const chat = await import('../server/chat.mjs');
const trace = await import('../server/trace.mjs');
const handoff = await import('../server/handoff.mjs');
const state = await import('../server/state.mjs');
const events = await import('../server/events.mjs');
const { DEFAULT_SETTINGS } = await import('../server/registry.mjs');

let failed = 0, passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (ok) passed++; else failed++; };
const NOW = Date.now();
const at = (m) => new Date(NOW - m * 60000).toISOString();
const SETTINGS = { ...DEFAULT_SETTINGS };
const CWD = '/tmp/clip-maker';
const SID = 'compact-test-session';
const write = (name, lines) => { const f = path.join(TMP, name); fs.writeFileSync(f, lines.map((l) => JSON.stringify(l)).join('\n') + '\n'); return f; };
const append = (f, lines) => fs.appendFileSync(f, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');

const base = { isSidechain: false, cwd: CWD, sessionId: SID, userType: 'external' };
const prompt = (m, text) => ({ ...base, type: 'user', timestamp: at(m), promptSource: 'typed', origin: { kind: 'human' }, message: { role: 'user', content: text } });
const tool = (m, id, name, input) => ({ ...base, type: 'assistant', timestamp: at(m), message: { role: 'assistant', model: 'claude-test', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }], usage: { input_tokens: 10, cache_read_input_tokens: 1000, output_tokens: 5 } } });
const result = (m, id, text) => ({ ...base, type: 'user', timestamp: at(m), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text }] } });
const says = (m, text) => ({ ...base, type: 'assistant', timestamp: at(m), message: { role: 'assistant', model: 'claude-test', stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 10, cache_read_input_tokens: 1000, output_tokens: 5 } } });
const turnEnd = (m) => ({ ...base, type: 'system', subtype: 'turn_duration', timestamp: at(m), durationMs: 16000, isMeta: false });
const stopHooks = (m) => ({ ...base, type: 'system', subtype: 'stop_hook_summary', timestamp: at(m), hookCount: 1, level: 'suggestion' });
const boundary = (m, trigger) => ({ ...base, type: 'system', subtype: 'compact_boundary', timestamp: at(m), content: 'Conversation compacted', isMeta: false, level: 'info', compactMetadata: { trigger, preTokens: 200000 } });
// Its words quote a task notification and an earlier prompt, as a real summary does: neither is news.
const SUMMARY = 'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.\n\nSummary:\n1. Primary Request and Intent: download the clips.\n<task-notification>\n<tool-use-id>toolu_old</tool-use-id>\n<status>completed</status>\n<summary>Agent "Old sweep" completed</summary>\n</task-notification>';
const summary = (m, marked = true) => ({ ...base, type: 'user', timestamp: at(m), ...(marked ? { isVisibleInTranscriptOnly: true, isCompactSummary: true } : {}), message: { role: 'user', content: SUMMARY } });
const fileRef = (m) => ({ ...base, type: 'attachment', timestamp: at(m), attachment: { type: 'compact_file_reference', filename: `${CWD}/HANDOFF.md`, displayPath: 'HANDOFF.md' } });
const idleNote = (m) => ({ ...base, type: 'system', subtype: 'informational', timestamp: at(m), isMeta: false, level: 'notice', content: 'Compacted while idle, before the prompt cache expired · turn off with "idleCompaction": false in settings.json' });
const lastPrompt = (text) => ({ type: 'last-prompt', lastPrompt: text, sessionId: SID });

const ASK = 'Can you download this one too: https://example.com/p/clip-two/';
const REPLY = 'I downloaded the second clip too. It is in design/clips.';
const finishedTurn = [
  prompt(60, ASK),
  tool(59.9, 'toolu_dl', 'Bash', { command: 'yt-dlp -o clips/%(id)s.%(ext)s https://example.com/p/clip-two/', description: 'Download the second clip' }),
  result(59.8, 'toolu_dl', '[download] Destination: clips/clip-two.mp4'),
  says(59.75, REPLY),
  stopHooks(59.74),
  turnEnd(59.73),
  lastPrompt(ASK),
];
const idleCompaction = (marked = true) => [
  boundary(5, 'auto'),
  summary(5.0001, marked),
  fileRef(4.99),
  idleNote(4.98),
  lastPrompt(ASK),
];

// The hook events of a session at rest: its Stop, then Claude Code's idle_prompt a minute later.
const restEvents = (stopAt) => events.summarize(SID, [
  { session_id: SID, event: 'UserPromptSubmit', at: at(60) },
  { session_id: SID, event: 'Stop', at: stopAt },
  { session_id: SID, event: 'Notification', notification_type: 'idle_prompt', at: at(58.7), message: 'Claude is waiting for your input' },
]);
const screenAtRest = { readable: true, claudeLive: true, working: false, agentsRunning: 0 };

function atRest(name, file) {
  const t = readTranscript(file);
  check(`${name}: not in a turn`, t && t.inTurn === false, JSON.stringify({ inTurn: t && t.inTurn, lastActivityAt: t && t.lastActivityAt, lastTurnEndAt: t && t.lastTurnEndAt }));
  check(`${name}: its last activity is the turn's, not the compaction's`, t.lastActivityAt === at(59.75), t.lastActivityAt);
  check(`${name}: the last prompt is the person's`, t.lastPromptAt === at(60) && t.lastPersonPromptAt === at(60) && t.lastPrompt === ASK, `${t.lastPromptAt} ${String(t.lastPrompt).slice(0, 60)}`);
  check(`${name}: the person's last words are theirs`, t.lastAsk && t.lastAsk.text === ASK && t.lastAsk.at === at(60), JSON.stringify(t.lastAsk && t.lastAsk.text).slice(0, 80));
  check(`${name}: the notification the summary quotes is not news`, t.lastNotice === null, JSON.stringify(t.lastNotice));
  check(`${name}: the reply still the one before`, t.reply === REPLY, String(t.reply).slice(0, 60));
  const n = nl.nowOf(t, '', { now: NOW });
  check(`${name}: no Now line, never "Thinking about" the summary`, !/Thinking about/.test(n.text) && !/continued from a previous/.test(n.text), n.text);
  // By its hook events (the live board's path: "idle prompt, transcript moved on after it").
  const ev = restEvents(at(59.73));
  const s1 = state.eventState({ ev, screen: null, screenAt: null, title: null, transcript: t }, SETTINGS, NOW);
  check(`${name}: events: at rest, not working`, s1 && s1.state !== 'working', JSON.stringify(s1));
  const s2 = state.eventState({ ev: { ...ev, last: ev.lastStop }, screen: null, screenAt: null, title: null, transcript: t }, SETTINGS, NOW);
  check(`${name}: events (its Stop last): at rest`, s2 && s2.state !== 'working', JSON.stringify(s2 && { state: s2.state, reasons: s2.reasons }));
  // By its screen and transcript alone (no hook events).
  const s3 = state.sessionState({ screen: screenAtRest, title: {}, transcript: t }, SETTINGS, NOW);
  check(`${name}: screen and transcript: at rest`, s3 && s3.state !== 'working', JSON.stringify(s3 && { state: s3.state, reasons: s3.reasons }));
  // The hand-off hook's "after the person's next message".
  check(`${name}: hand-off: the newest prompt is the person's`, handoff.lastPromptAt(file) === at(60), handoff.lastPromptAt(file));
  // The chat.
  chat._reset();
  const page = chat.chatPage(file, { running: false });
  const items = (page && page.items) || [];
  const kinds = items.map((x) => x.kind).join(',');
  const yous = items.filter((x) => x.kind === 'you');
  check(`${name}: chat: the person's one message, never the summary`, yous.length === 1 && yous[0].text === ASK, kinds);
  const last = items[items.length - 1];
  check(`${name}: chat: a quiet "Compacted while idle" line at its time, last`, last && last.kind === 'compacted' && last.idle === true && last.at === at(5), JSON.stringify(last));
  check(`${name}: chat: its reply before it, no live item`, items.some((x) => x.kind === 'reply' && x.text === REPLY) && !items.some((x) => x.kind === 'live'), kinds);
  const tr = trace.tracePage(file, {});
  check(`${name}: Trace: its last reply stands`, tr && tr.reply && tr.reply.text === REPLY, JSON.stringify(tr && tr.reply).slice(0, 80));
}

// 1. Idle compaction after a finished turn.
const f1 = write('idle.jsonl', [...finishedTurn, ...idleCompaction(true)]);
atRest('idle compaction', f1);
check('the summary is never the person\'s prompt (hand-off hook)', !handoff.isUserPrompt(summary(5)) && !handoff.isUserPrompt(summary(5, false)) && handoff.isUserPrompt(prompt(60, ASK)));

// The summary unmarked: the user record right after the boundary.
const f1b = write('idle-unmarked.jsonl', [...finishedTurn, ...idleCompaction(false).map((r) => (r.type === 'user' ? { ...r, message: { role: 'user', content: 'Summary of the earlier work: the clips were downloaded.' } } : r))]);
{
  const t = readTranscript(f1b);
  check('unmarked summary right after the boundary: at rest, the person\'s words theirs', t.inTurn === false && t.lastPromptAt === at(60) && t.lastAsk.text === ASK, JSON.stringify({ inTurn: t.inTurn, lastPromptAt: t.lastPromptAt }));
}
const f1c = write('idle-unmarked-words.jsonl', [...finishedTurn, ...idleCompaction(false)]);
atRest('idle compaction, summary unmarked', f1c);

// Read as the file grows: the turn, then the boundary alone, then the rest (the cursor goes on from each read).
const f1d = write('idle-grown.jsonl', finishedTurn);
check('grown: at rest after its turn', readTranscript(f1d).inTurn === false);
const [bd, ...afterBd] = idleCompaction(false);
append(f1d, [bd]);
readTranscript(f1d);
append(f1d, afterBd);
{
  const t = readTranscript(f1d);
  check('grown: boundary and unmarked summary read in two pieces: at rest', t.inTurn === false && t.lastPromptAt === at(60) && t.lastAsk.text === ASK, JSON.stringify({ inTurn: t.inTurn, lastPromptAt: t.lastPromptAt, ask: t.lastAsk && t.lastAsk.text.slice(0, 40) }));
}

// 2. Auto compaction inside a running turn.
const GO = 'Run the whole sweep and fix what fails';
const f2 = write('midturn.jsonl', [
  ...finishedTurn,
  prompt(10, GO),
  tool(9.5, 'toolu_t1', 'Bash', { command: 'npm test', description: 'Run the tests' }),
  result(9, 'toolu_t1', '3 failed'),
  boundary(8, 'auto'),
  summary(8.0001),
  fileRef(7.99),
  tool(1, 'toolu_e1', 'Edit', { file_path: `${CWD}/server/sweep.mjs`, old_string: 'a', new_string: 'b' }),
]);
{
  const t = readTranscript(f2);
  check('mid-turn: the turn runs on', t.inTurn === true && t.lastPromptAt === at(10) && t.lastAsk.text === GO, JSON.stringify({ inTurn: t.inTurn, lastPromptAt: t.lastPromptAt }));
  const n = nl.nowOf(t, '', { now: NOW });
  check('mid-turn: its Now line is what it does, never the summary', n.text === 'Edit server/sweep.mjs' && n.since === at(10), JSON.stringify(n));
  const ev = events.summarize(SID, [{ session_id: SID, event: 'UserPromptSubmit', at: at(10) }, { session_id: SID, event: 'SessionStart', source: 'compact', at: at(8) }]);
  const s = state.eventState({ ev, screen: null, screenAt: null, title: null, transcript: t }, SETTINGS, NOW);
  check('mid-turn: events: working, since the person\'s prompt', s && s.state === 'working' && s.since === at(10), JSON.stringify(s && { state: s.state, since: s.since }));
  chat._reset();
  const page = chat.chatPage(f2, { running: true, now: NOW });
  const items = page.items;
  const kinds = items.map((x) => x.kind).join(',');
  check('mid-turn chat: "Context compacted" between its steps, its live item last', /you,steps,compacted,steps,live$/.test(kinds) && items.find((x) => x.kind === 'compacted').idle === false, kinds);
  check('mid-turn chat: the person\'s two messages, never the summary', items.filter((x) => x.kind === 'you').map((x) => x.text).join('|') === `${ASK}|${GO}`, kinds);
  check('mid-turn chat: the live item since the person\'s prompt', items[items.length - 1].since === at(10), JSON.stringify(items[items.length - 1]));
  append(f2, [result(0.9, 'toolu_e1', 'ok'), says(0.8, 'All green now.'), turnEnd(0.79)]);
  const t2 = readTranscript(f2);
  check('mid-turn: its end puts it at rest', t2.inTurn === false && t2.reply === 'All green now.', JSON.stringify({ inTurn: t2.inTurn }));
}

// 3. A manual /compact at rest.
const f3 = write('manual.jsonl', [
  ...finishedTurn,
  { ...base, type: 'user', timestamp: at(3), message: { role: 'user', content: '<command-name>/compact</command-name>\n            <command-message>compact</command-message>\n            <command-args></command-args>' } },
  boundary(2, 'manual'),
  summary(2.0001),
  { ...base, type: 'user', timestamp: at(1.99), message: { role: 'user', content: '<local-command-stdout>Compacted. ctrl+o to see full summary</local-command-stdout>' } },
]);
{
  const t = readTranscript(f3);
  check('manual /compact: at rest, the person\'s words theirs', t.inTurn === false && t.lastPromptAt === at(60) && t.lastAsk.text === ASK, JSON.stringify({ inTurn: t.inTurn, lastPromptAt: t.lastPromptAt }));
  const n = nl.nowOf(t, '', { now: NOW });
  check('manual /compact: no Now line', !/Thinking about/.test(n.text), n.text);
  chat._reset();
  const items = chat.chatPage(f3, { running: false }).items;
  const kinds = items.map((x) => x.kind).join(',');
  const slash = items.find((x) => x.kind === 'you' && x.slash);
  check('manual /compact chat: their /compact, then the quiet line, never the summary', slash && slash.text === '/compact' && items[items.length - 1].kind === 'compacted' && items[items.length - 1].manual === true && items[items.length - 1].idle === false
    && !items.some((x) => x.kind === 'you' && /continued from a previous/.test(x.text)), kinds);
  check('manual /compact: hand-off\'s newest prompt the person\'s', handoff.lastPromptAt(f3) === at(60), handoff.lastPromptAt(f3));
}

// 4. The hook path: SessionStart (compact) after the Stop.
{
  const ev = events.summarize(SID, [
    { session_id: SID, event: 'UserPromptSubmit', at: at(60) },
    { session_id: SID, event: 'Stop', at: at(59.73) },
    { session_id: SID, event: 'SessionStart', source: 'compact', at: at(5) },
  ]);
  check('hooks: a compaction\'s SessionStart leaves the Stop as its state', ev.last && ev.last.event === 'Stop', JSON.stringify(ev.last));
  const s = state.eventState({ ev, screen: null, screenAt: null, title: null, transcript: readTranscript(f1) }, SETTINGS, NOW);
  check('hooks: at rest after an idle compaction', s && s.state !== 'working', JSON.stringify(s && { state: s.state, reasons: s.reasons }));
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
