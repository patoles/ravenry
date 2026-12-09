#!/usr/bin/env node
// A working session's Now line while it waits on its background work
// (server/nowline.mjs bgOf, bgLine; server/transcript.mjs bg), on a made-up
// transcript of the shapes Claude Code writes (tools/fixtures/bg-agents.mjs:
// five agents started in the background, one finished with its report, one
// stopped, one waiting on its own work, two running, and a command that
// finished):
// - the line says what they do and how far along, never only a count:
//   "2 of 5 agents done · <the three at work, newest first>", cut by whole
//   names to the room with "+N", one name at the least;
// - its list: each one's words, state, when it started and ended, a done
//   one's report time (its result in the chat);
// - the launches before the part of the file the board reads first (a big
//   transcript's tail) are found after, from the part before it, with the
//   notifications the tail had for them; Claude Code's own count of the
//   agents it waits on leaves out one the transcript never heard end;
// - the same line on the Desk's row (works.mjs nowLine, `nowBg`), the
//   project page (projectpage.mjs lineOf) and the chat's live item
//   (chat.mjs chatPage);
// - the other lines of the same kind say the most the transcript knows: a
//   tool with no description by its file or its words ("Edit server/x.mjs",
//   the to-do it is on), a turn a notification started ("Reading the report
//   of ..."), a turn that has only the person's message ("Thinking about").
// No board, no model, no terminal.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bgAgentsLines, BG_AGENTS } from './fixtures/bg-agents.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const TMP = fs.mkdtempSync(path.join(ROOT, '.tmp', 'nowline-bg-test-'));

const { readTranscript } = await import('../server/transcript.mjs');
const nl = await import('../server/nowline.mjs');
const works = await import('../server/works.mjs');
const pp = await import('../server/projectpage.mjs');
const chat = await import('../server/chat.mjs');

let failed = 0, passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (ok) passed++; else failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NOW = Date.now();
const at = (m) => new Date(NOW - m * 60000).toISOString();
const write = (name, lines) => { const f = path.join(TMP, name); fs.writeFileSync(f, lines.join('\n') + '\n'); return f; };

// 1. Read whole: the line and the list.
const f1 = write('small.jsonl', bgAgentsLines({ cwd: '/tmp/reel-maker', sessionId: 'small', now: NOW }));
const t1 = readTranscript(f1);
const agents = (t1.bg || []).filter((x) => x.kind === 'agent');
check('transcript: the five agents, each by its description', agents.length === 5 && BG_AGENTS.every((a) => agents.some((x) => x.what === a.what)), agents.map((x) => x.what).join(' | '));
const st = Object.fromEntries(agents.map((x) => [x.what, x.state]));
check('transcript: finished, stopped, waiting on its own work, running', st['Fix image paste on the Mac'] === 'done' && st['Pictures: notifications in the design'] === 'stopped' && st['Build notifications A in place'] === 'waiting'
  && st['Desk-first full gap sweep'] === 'running' && st['Make the chat feel instant'] === 'running', JSON.stringify(st));
const paste = agents.find((x) => x.what === 'Fix image paste on the Mac');
check('transcript: a finished agent: when it ended and when its report came', paste.endAt === at(12) && paste.resultAt === at(12) && paste.agentId === 'a1111111111111111', JSON.stringify(paste));
// Its report delivered with no queue record before it (another session's message, a meta record): known the same.
const f1b = write('noqueue.jsonl', bgAgentsLines({ cwd: '/tmp/reel-maker', sessionId: 'noqueue', now: NOW }).filter((l) => !l.includes('"queue-operation","operation":"enqueue","timestamp":' ) || !l.includes('agent-message')));
const pasteB = (readTranscript(f1b).bg || []).find((x) => x.what === 'Fix image paste on the Mac');
check('transcript: a report delivered as another session\'s message alone', pasteB && pasteB.resultAt === at(12), JSON.stringify(pasteB));
const cmd = (t1.bg || []).find((x) => x.kind === 'command');
check('transcript: the command left running, by its description, done', cmd && cmd.what === 'Warm-up build of the app' && cmd.state === 'done', JSON.stringify(cmd));

const n1 = nl.nowOf(t1, 'Waiting for 3 background agents to finish', { now: NOW });
const LINE = '2 of 5 agents done · Make the chat feel instant, Desk-first full gap sweep, Build notifications A in place';
check('now: what they do and how far along, never the count alone', n1.text === LINE && n1.from === 'bg', n1.text);
check('now: its list, the wave newest first, each one\'s state', n1.bg && n1.bg.total === 5 && n1.bg.done === 2 && n1.bg.running === 3
  && n1.bg.items.map((x) => x.what).join('|') === 'Make the chat feel instant|Desk-first full gap sweep|Build notifications A in place|Pictures: notifications in the design|Fix image paste on the Mac'
  && n1.bg.items.map((x) => x.state).join('|') === 'running|running|waiting|stopped|done', JSON.stringify(n1.bg && n1.bg.items));
check('now: a done one carries when its result came (its chat opens there)', n1.bg.items[4].resultAt === at(12) && n1.bg.items[4].endAt === at(12));
// Its turn over with no spinner line (its Stop listed the tasks): the same line.
const n1b = nl.nowOf(t1, '', { now: NOW });
check('now: its turn over, nothing on screen: the same line', n1b.text === LINE, n1b.text);
// Cut by whole names to the room.
check('line: cut by whole names, "+N" for the rest', nl.bgLine(n1.bg, 70) === '2 of 5 agents done · Make the chat feel instant, +2', nl.bgLine(n1.bg, 70));
check('line: two names fit, the third counted', nl.bgLine(n1.bg, 98) === '2 of 5 agents done · Make the chat feel instant, Desk-first full gap sweep, +1', nl.bgLine(n1.bg, 98));
check('line: short of room, the short head keeps the name whole', nl.bgLine(n1.bg, 44) === '2 of 5 done · Make the chat feel instant, +2', nl.bgLine(n1.bg, 44));
check('line: never only the count, one name cut short at the least', /^2 of 5 done · Make the.*\.\.\., \+2$/.test(nl.bgLine(n1.bg, 36)), nl.bgLine(n1.bg, 36));
const first = nl.bgOf({ bg: agents.filter((x) => x.what === 'Make the chat feel instant' || x.what === 'Desk-first full gap sweep').map((x) => ({ ...x })) });
check('line: none done yet: "N agents working: ..."', nl.bgLine(first) === '2 agents working: Make the chat feel instant, Desk-first full gap sweep', nl.bgLine(first));
check('line: one: "Agent working: ..."', nl.bgLine(nl.bgOf({ bg: [{ ...agents[4] }] })) === 'Agent working: Make the chat feel instant');
// Claude Code says it waits on 2: the one the transcript never heard end (the oldest at work) is left out.
const n1c = nl.nowOf(t1, 'Waiting for 2 background agents to finish', { now: NOW });
check('now: Claude Code\'s own count bounds the ones at work', n1c.bg.running === 2 && !n1c.bg.names.includes('Build notifications A in place'), n1c.text);
// Commands, when no agent runs.
const cmds = nl.bgOf({ bg: [{ id: 'c1', kind: 'command', what: 'Run the e2e suite', at: at(3), state: 'running' }, { id: 'c2', kind: 'command', what: 'Warm-up build', at: at(5), state: 'done', endAt: at(1) }], inTurn: false });
check('line: background commands: "1 of 2 commands done · Run the e2e suite"', nl.bgLine(cmds) === '1 of 2 commands done · Run the e2e suite', nl.bgLine(cmds));

// 2. A big transcript: the launches before the tail the board reads first, found from the part before it.
const f2 = write('big.jsonl', bgAgentsLines({ cwd: '/tmp/reel-maker', sessionId: 'big', now: NOW, pad: 1.5 * 1024 * 1024 }));
const t2a = readTranscript(f2);
check('big: the tail holds none of the launches', !(t2a.bg || []).some((x) => x.kind === 'agent'), String((t2a.bg || []).length));
let t2 = t2a;
for (let i = 0; i < 40 && !(t2.bg || []).some((x) => x.kind === 'agent'); i++) { await sleep(100); fs.utimesSync(f2, new Date(), new Date(NOW + i * 1000)); t2 = readTranscript(f2) || t2; }
const n2 = nl.nowOf(t2, 'Waiting for 3 background agents to finish', { now: NOW });
check('big: found after, from the part before the tail, with what the tail said of them', n2.text === LINE, n2.text);
check('big: the api-request records that quote them are not read as the session\'s own', n2.bg && n2.bg.done === 2 && n2.bg.items.find((x) => x.what === 'Fix image paste on the Mac').state === 'done' && n2.bg.items.find((x) => x.what === 'Fix image paste on the Mac').resultAt === at(12));

// 3. The same line on the Desk's row, the project page, the chat.
const s = { surfaceId: 'ravenry:rm', topic: 'Notifications and paste', state: 'working', since: at(45), live: true, words: { headline: n1.text, now: n1 } };
const row = works.nowLine(s);
check('desk row: its Now line and the list it opens', row.text === LINE && row.bg && row.bg.items.length === 5, JSON.stringify(row).slice(0, 200));
const line = pp.lineOf(s);
check('project page: the line, no verb, its list', line.text === LINE && line.verb === '' && line.bg && line.bg.total === 5, JSON.stringify(line).slice(0, 160));
const page = chat.chatPage(f1, { running: true, now: NOW, busyLine: 'Waiting for 3 background agents to finish' });
const live = page && page.items[page.items.length - 1];
check('chat: the bubble says it, its list with it', live && live.kind === 'live' && live.text === LINE && live.bg && live.bg.total === 5, JSON.stringify(live).slice(0, 200));

// 4. The other generic lines: the most specific thing the transcript knows.
const tool = (name, input) => nl.nowOf({ lastPromptAt: at(3), lastAsk: { text: 'x', at: at(3) }, inTurn: true, lastTool: { name, what: (readTool(name, input)), id: 't' }, lastToolAt: at(1), lastToolDoneAt: null }, 'Pondering… (3s · esc to interrupt)', { now: NOW }).text;
const { toolWhat } = await import('../server/transcript.mjs');
function readTool(name, input) { return toolWhat(name, input); }
check('tool: an edit by its file', tool('Edit', { file_path: '/Users/x/ravenry-app/hub/server/chat.mjs', old_string: 'a', new_string: 'b' }) === 'Edit server/chat.mjs');
check('tool: a search by its words', tool('Grep', { pattern: 'busyLine', path: '/Users/x/ravenry-app/hub/server' }) === 'Search for "busyLine" in hub/server');
check('tool: the to-do it is on, in its words', tool('TodoWrite', { todos: [{ content: 'Run tests', activeForm: 'Running the tests', status: 'in_progress' }, { content: 'Ship', activeForm: 'Shipping', status: 'pending' }] }) === 'Running the tests');
check('tool: a command by its description', tool('Bash', { command: 'npm test', description: 'Run the hub tests' }) === 'Run the hub tests');
const tN = { lastPromptAt: at(30), lastText: 'Five agents are at work.', lastTextAt: at(20), lastNotice: { id: 'x', what: 'Fix image paste on the Mac', kind: 'agent', at: at(1) }, inTurn: true, bg: [] };
const nN = nl.nowOf(tN, 'Thinking… (3s · esc to interrupt)', { now: NOW });
check('notice: a turn an agent\'s report started, nothing said yet: what it reads', nN.text === 'Reading the report of Fix image paste on the Mac' && nN.from === 'notice', nN.text);
const tA = { lastPromptAt: at(1), lastAsk: { text: 'Fix the image paste on the Mac. It drops the picture.', at: at(1) }, inTurn: true };
const nA = nl.nowOf(tA, 'Thinking… (3s · esc to interrupt)', { now: NOW });
check('ask: only his message so far: "Thinking about" it, never just "Thinking"', nA.text === 'Thinking about "Fix the image paste on the Mac."' && nA.from === 'ask', nA.text);

// 5. A busy line that names its plan's gate (the worker's to-do list still on the person's step, 2026-12-09): what it
// wrote this turn instead, else that it waits on the person there (server/works.mjs pastGate).
{
  const w = await import('../server/works.mjs');
  const STEP = 'The person names the real candidate for the one-candidate test and sets YOUTUBE_API_KEY.';
  const tG = { lastPromptAt: at(10), lastText: 'So before scoring, the agent first adjusts the method.', lastTextAt: at(1), inTurn: true };
  const nG = nl.nowOf(tG, `${STEP.slice(0, 70)}… (6m · esc to interrupt)`, { now: NOW });
  check('gate: the busy line read first, what it wrote kept as next', nG.from === 'live' && nG.next && nG.next.from === 'said', JSON.stringify(nG).slice(0, 200));
  const s = { state: 'working', words: { now: nG } };
  const gate = { n: 4, question: STEP, fileOnly: 'ticked' };
  check('gate: the Now line is what it wrote, never the gate\'s words', w.nowLine(s, gate).text === 'So before scoring, the agent first adjusts the method.', w.nowLine(s, gate).text);
  check('gate: without its gate, the busy line as before', w.nowLine(s).text === nG.text);
  const sB = { state: 'working', words: { now: nl.nowOf({ lastPromptAt: at(10), inTurn: true }, `${STEP} (6m · esc to interrupt)`, { now: NOW }) } };
  check('gate: nothing else said: it waits on the person at that step', w.nowLine(sB, gate).text === 'Waiting for you to confirm step 4' && w.nowLine(sB, { ...gate, fileOnly: null }).text === 'Waiting for your answer at step 4', w.nowLine(sB, gate).text);
  const sO = { state: 'working', words: { now: nl.nowOf(tG, 'Running the pipeline on the second control… (6m · esc to interrupt)', { now: NOW }) } };
  check('gate: a busy line naming another step stays', w.nowLine(sO, gate).text === 'Running the pipeline on the second control', w.nowLine(sO, gate).text);
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log(failed ? `${failed} failed, ${passed} passed` : `all ${passed} passed`);
process.exit(failed ? 1 : 0);
