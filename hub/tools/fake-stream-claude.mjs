#!/usr/bin/env node
// A stand-in for the person's `claude`, for the worker tests (docs/WORKERS.md
// step 1, hub/tools/worker-test.mjs): never a model run. It replays the
// streams recorded from the real Claude Code 2.1.332 on 2026-11-30
// (hub/tools/fixtures/workers/, cleaned: made-up ids, the folder as {{CWD}}).
//
// In print mode (`-p --input-format stream-json ...`), as the runner starts it:
//   - initialize: the recorded answer; then the recorded system/init, with
//     this run's session id and folder;
//   - the first message of a new session, or one that names "probe": the
//     recorded permission run (claude-run1-perm.jsonl): a Bash call, its
//     can_use_tool request, and it waits for the answer. Allowed: the command
//     it was allowed (edited or not) runs with sh in its folder, then the
//     recorded result and "done". Refused: a tool error with the message, and
//     "Refused, so I stopped." Allow for this session: the rules are kept, and
//     the next request a rule covers is not asked;
//   - a message that says "count slowly": the recorded interrupt run
//     (claude-run2-resume-interrupt.jsonl), its numbers one every 400 ms until
//     an interrupt comes, then the recorded "[Request interrupted by user]"
//     and its error_during_execution result;
//   - a message that says "tests slowly": a Bash call of the tests its
//     settings allow (no card), running FAKE_STREAM_SLOW_MS (20 s) or until
//     an interrupt, then "Nine of twelve chords come out right so far.";
//   - a message that says "ask me": the recorded question run
//     (claude-run3-question-steer-stop.jsonl): its AskUserQuestion call and
//     can_use_tool request (unit, e2e, smoke), and it waits for the answer,
//     which goes back in updatedInput's answers as the real one takes it;
//     then "Your questions have been answered: ..." and the answer as its
//     reply. "ask me twice": a second question in the same request (main,
//     dev). Refused: a tool error with the message, and "No answer, so I
//     stopped.";
//   - words that come while a "tests slowly" or "ask me" turn runs go into
//     that turn (as the real one took "Add a third option to your
//     question: smoke." in the recorded run): logged { steered }, and its
//     reply ends with them ("You said: ..."); once a stop came, words wait
//     for the next turn (Stop and say this: the recorded interrupt, then
//     the words as a new turn);
//   - "ask with previews": an AskUserQuestion whose options have previews
//     (Letters, Diagram, Staff, each a sketch in words), answered as above;
//   - "probe, then the tests slowly": the permission run, then the slow
//     tests, in one turn (what a turn with your answer and a steer in it looks
//     like on the Mac's Trace);
//   - a line from the checker ("The checker failed ..."): it fixes it, a Bash
//     call its settings allow (no card) running FAKE_STREAM_FIX (a script the
//     test writes: the fix and its commit) in its folder, then "Fixed it and
//     committed: done.";
//   - the hand-off request (its "## Hand-off" section words): it writes a
//     dated bullet at the top of that section of the file named, then
//     "Hand-off written to <file>."; "Read the Hand-off section ..." (a fresh
//     worker's first words) is heard;
//   - a message that says "signed out": the words and the error result the
//     real one gives with no sign-in ("Not logged in · Please run /login");
//     with FAKE_STREAM_AUTH (a file) saying "out", every turn says so, until
//     `claude auth login` (below) writes "in" there;
//   - "hit the limit": its plan's window refused, as Claude Code 2.1.333 says it
//     (read in its own code): a rate_limit_event with status rejected, its
//     reset (FAKE_STREAM_RESET_S from now, 7200 by default) and rateLimitType
//     five_hour, then its own message with error rate_limit, "You've hit your
//     session limit · resets 6:30pm", and an error result; every turn says
//     so until that reset has passed;
//   - "go quiet": "Looking at the chords first." then nothing (a turn gone
//     quiet) until an interrupt, or FAKE_STREAM_QUIET_MS;
//   - "new protocol": a control_request of a kind no Claude Code sent so far
//     (review_plan_v9), as a later version could; "garble": six lines that
//     are not JSON;
//   - FAKE_STREAM_VERSION: the version its system/init says (2.1.332 by
//     default, the recorded one);
//   - "crash now": it exits 3 at once;
//   - any other message: "Heard: <the words>.", a result;
//   - stdin closed: it exits 0.
// Run as a TUI (`--resume <id>` with no -p): a prompt box the screen readers
// know, each line typed logged; /exit, Ctrl-C (SIGINT) or EOF quits.
// Run as `auth login`: its own sign-in in a terminal, as the person sees it
// (a browser to sign in with); a line typed (the person, back from the
// browser) writes "in" to FAKE_STREAM_AUTH and it ends. Logged { login }.
//
// What it does, for the test to read, in FAKE_STREAM_LOG (one JSON line each):
// { mode, argv } at start, { got } for each line read, { tui } for a line
// typed into the TUI, { ran } for a command run. As Claude Code's hooks
// would, it writes the session's events (FAKE_STREAM_EVENTS: SessionStart,
// UserPromptSubmit, Stop, with RAVENRY_PANE) and its transcript
// (FAKE_STREAM_PROJECTS/<folder slug>/<id>.jsonl).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = process.env.FAKE_STREAM_FIXTURES || path.join(HERE, 'fixtures', 'workers');
const LOG = process.env.FAKE_STREAM_LOG || '';
const EVENTS = process.env.FAKE_STREAM_EVENTS || '';
const PROJECTS = process.env.FAKE_STREAM_PROJECTS || '';
const REC_SESSION = '7e57c1a0-0000-4000-8000-000000000001';
const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const PRINT = argv.includes('-p');
const SID = flag('--session-id') || flag('--resume') || crypto.randomUUID();
const RESUMED = !!flag('--resume');
const CWD = process.cwd();
const PANE = process.env.RAVENRY_PANE || null;
const log = (o) => { if (LOG) fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...o }) + '\n'); };
const iso = () => new Date().toISOString();

function hook(event, extra = {}) {
  if (!EVENTS) return;
  fs.mkdirSync(EVENTS, { recursive: true });
  const tp = transcriptPath();
  fs.appendFileSync(path.join(EVENTS, `${SID}.jsonl`), JSON.stringify({ at: iso(), event, session_id: SID, assistant: 'claude', cwd: CWD, ...(PANE ? { terminal: 'ravenry', terminal_id: PANE, pane: PANE } : {}), ...(tp ? { transcript_path: tp } : {}), ...extra }) + '\n');
}
function transcriptPath() { return PROJECTS ? path.join(PROJECTS, CWD.replace(/[^A-Za-z0-9-]/g, '-'), `${SID}.jsonl`) : null; }
function transcript(rec) {
  const tp = transcriptPath();
  if (!tp) return;
  fs.mkdirSync(path.dirname(tp), { recursive: true });
  fs.appendFileSync(tp, JSON.stringify({ sessionId: SID, cwd: CWD, timestamp: iso(), uuid: crypto.randomUUID(), ...rec }) + '\n');
}
const said = (text) => transcript({ type: 'assistant', message: { role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 5 } } });

log({ mode: PRINT ? 'print' : argv[0] === 'auth' ? 'login' : 'tui', argv });
const AUTH = process.env.FAKE_STREAM_AUTH || '';
const signedOutNow = () => { if (!AUTH) return false; try { return fs.readFileSync(AUTH, 'utf8').trim() === 'out'; } catch { return false; } };

// ------------------------------------------------------------ its sign-in

if (argv[0] === 'auth') {
  process.stdout.write('Opening your browser to sign in to your Anthropic account...\nIf it did not open, visit: https://claude.ai/oauth/authorize?code=true (stand-in, ravenry test)\n\nPaste the code here once you are signed in, or press Enter: ');
  const rl = readline.createInterface({ input: process.stdin });
  const quit = (ok) => { log({ login: ok ? 'done' : 'quit' }); if (ok && AUTH) fs.writeFileSync(AUTH, 'in'); process.stdout.write(ok ? '\nLogin successful.\n' : '\nLogin cancelled.\n'); process.exit(ok ? 0 : 1); };
  rl.on('line', () => quit(true));
  rl.on('close', () => quit(false));
  process.on('SIGINT', () => quit(false));
} else if (!PRINT) {
  const W = Math.max(40, Math.min(process.stdout.columns || 100, 140));
  const RULE = '─'.repeat(W);
  const got = [];
  const draw = () => {
    process.stdout.write('\x1b[2J\x1b[H');
    process.stdout.write(`Claude Code stand-in (ravenry test), resumed ${SID}\n\n`);
    for (const l of got.slice(-10)) process.stdout.write(`⏺ received: ${l}\n`);
    process.stdout.write(`\n${RULE}\n❯ \n${RULE}\n  ⏵⏵ stand-in prompt (ravenry test)\x1b[2A\x1b[3G`);
  };
  hook('SessionStart', { source: 'resume' });
  draw();
  const quit = (why) => { log({ tui: null, quit: why }); hook('SessionEnd', { reason: why }); process.stdout.write('\x1b[2J\x1b[H'); process.exit(0); };
  process.on('SIGINT', () => quit('sigint'));
  process.on('SIGTERM', () => quit('sigterm'));
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    log({ tui: line });
    if (line.trim() === '/exit') return quit('exit');
    got.push(line);
    transcript({ type: 'user', message: { role: 'user', content: line } });
    hook('UserPromptSubmit');
    said(`Heard in the terminal: ${line}`);
    hook('Stop');
    draw();
  });
  rl.on('close', () => quit('eof'));
} else if (PRINT) {
  printMode();
}

// ------------------------------------------------------------ print mode

function printMode() {
  const load = (f) => fs.readFileSync(path.join(FIX, f), 'utf8').split('\n')
    .filter((l) => l && !l.startsWith('>> ') && !/^(EXIT|ERR|TIMEOUT)/.test(l))
    .map((l) => JSON.parse(l.split('{{CWD}}').join(CWD).split(REC_SESSION).join(SID)));
  const run1 = load('claude-run1-perm.jsonl');
  const run2 = load('claude-run2-resume-interrupt.jsonl');
  const run3 = load('claude-run3-question-steer-stop.jsonl');
  const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  const init0 = run1.find((e) => e.type === 'system' && e.subtype === 'init');
  const init = process.env.FAKE_STREAM_VERSION ? { ...init0, claude_code_version: process.env.FAKE_STREAM_VERSION } : init0;
  let limitUntil = 0; // its plan's window refused until then (ms)
  const initAnswer = run1.find((e) => e.type === 'control_response');
  let inited = false;
  let turn = 0;
  let busy = null;       // the turn running: { kind, stop() }
  const queue = [];
  const rules = [];      // "Allow for this session" rules: [{ toolName, ruleContent }]
  for (let i = 0; i < argv.length; i++) if (argv[i] === '--allowedTools') for (let k = i + 1; k < argv.length && !argv[k].startsWith('--'); k++) { const m = argv[k].match(/^(\w+)(?:\((.*)\))?$/); if (m) rules.push({ toolName: m[1], ruleContent: m[2] || null }); }
  let pending = null;    // the open can_use_tool: { id, resolve }
  hook('SessionStart', { source: RESUMED ? 'resume' : 'startup' });
  const sayInit = () => { if (!inited) { inited = true; out({ ...init, session_id: SID, cwd: CWD }); } };
  const covered = (cmd) => rules.some((r) => r.toolName === 'Bash' && (!r.ruleContent || cmd.startsWith(r.ruleContent.replace(/\s*\*$/, ''))));

  // A turn stopped while it asked (its request withdrawn): the recorded "[Request interrupted by user]" and its result.
  async function interruptedTail() {
    const tail = run2.slice(run2.findIndex((e) => e.type === 'user' && e.message && Array.isArray(e.message.content) && e.message.content.some((c) => c.type === 'text' && /interrupted/.test(c.text || ''))));
    for (const e of tail) { out(e); await sleep(5); }
  }

  // `more`: the turn goes on after it (no result of its own): "probe, then the tests slowly" in one turn.
  async function permTurn({ more = false } = {}) {
    const n = ++turn;
    const reqLine = run1.find((e) => e.type === 'control_request');
    const at = run1.indexOf(reqLine);
    const resultAt = run1.findIndex((e) => e.type === 'user' && e.message && Array.isArray(e.message.content) && e.message.content.some((c) => c.type === 'tool_result'));
    for (const e of run1.slice(0, at)) if (e.type !== 'control_response' && !(e.type === 'system' && e.subtype === 'init')) { out(e); await sleep(5); }
    const input = reqLine.request.input;
    let ans;
    if (covered(input.command)) ans = { behavior: 'allow', updatedInput: input, covered: true };
    else {
      const id = `${reqLine.request_id}-${process.pid}-t${n}`;
      out({ ...reqLine, request_id: id });
      ans = await new Promise((resolve) => { pending = { id, resolve }; });
      pending = null;
    }
    if (ans === 'interrupted') { await interruptedTail(); return; }
    const tr = run1[resultAt];
    const tid = tr.message.content[0].tool_use_id;
    if (ans.behavior === 'allow') {
      const cmd = String((ans.updatedInput && ans.updatedInput.command) || input.command);
      let output = '';
      try { output = execFileSync('/bin/sh', ['-c', cmd], { cwd: CWD, encoding: 'utf8', timeout: 10000 }); } catch (e) { output = String(e.stdout || e.message); }
      log({ ran: cmd, covered: !!ans.covered, permissions: ans.updatedPermissions || null });
      for (const p of ans.updatedPermissions || []) if (p.type === 'addRules' && p.destination === 'session') rules.push(...p.rules);
      out({ ...tr, message: { ...tr.message, content: [{ ...tr.message.content[0], content: output.trim() || '(Bash completed with no output)' }] } });
      for (const e of run1.slice(resultAt + 1)) { if (more && e.type === 'result') continue; out(e); await sleep(5); }
      said('done');
    } else {
      log({ refused: ans.message || '' });
      out({ type: 'user', message: { role: 'user', content: [{ tool_use_id: tid, type: 'tool_result', content: ans.message || 'Permission denied', is_error: true }] }, parent_tool_use_id: null, session_id: SID });
      out({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: 'msg_refused', type: 'message', role: 'assistant', content: [{ type: 'text', text: 'Refused, so I stopped.' }] }, parent_tool_use_id: null, session_id: SID });
      const res = run1[run1.length - 1];
      out({ ...res, result: 'Refused, so I stopped.' });
      said('Refused, so I stopped.');
    }
  }

  async function countTurn() {
    ++turn;
    const msgs = run2.filter((e) => e.type === 'assistant');
    const tail = run2.slice(run2.findIndex((e) => e.type === 'user' && e.message && Array.isArray(e.message.content) && e.message.content.some((c) => c.type === 'text' && /interrupted/.test(c.text || ''))));
    let stopped = false;
    busy.stop = () => { stopped = true; };
    for (let k = 1; k <= 200 && !stopped; k++) {
      const m = msgs[0] || { type: 'assistant', message: { content: [] } };
      out({ ...m, message: { ...m.message, content: [{ type: 'text', text: String(k) }] } });
      await sleep(400);
    }
    if (stopped) for (const e of tail) { out(e); await sleep(5); }
    else out({ ...run1[run1.length - 1], result: '200' });
  }

  // A long Bash call its settings allow (no card): the recorded call, its command the tests', running until it ends
  // (FAKE_STREAM_SLOW_MS, 20 s by default) or an interrupt comes.
  async function slowTurn() {
    ++turn;
    const call = run1.find((e) => e.type === 'assistant' && e.message.content.some((c) => c.type === 'tool_use'));
    const tu = call.message.content.find((c) => c.type === 'tool_use');
    const cmd = 'npm test -- --watch=false';
    out({ ...call, message: { ...call.message, content: [{ ...tu, id: `${tu.id}-slow${turn}`, input: { command: cmd, description: 'Run the tests after the pitch fix' } }] } });
    let stopped = false;
    busy.stop = () => { stopped = true; };
    const end = Date.now() + Number(process.env.FAKE_STREAM_SLOW_MS || 20000);
    while (!stopped && Date.now() < end) await sleep(100);
    log({ ran: cmd, slow: true, stopped });
    const tr = run1.find((e) => e.type === 'user' && e.message && Array.isArray(e.message.content) && e.message.content.some((c) => c.type === 'tool_result'));
    out({ ...tr, message: { ...tr.message, content: [{ ...tr.message.content[0], tool_use_id: `${tu.id}-slow${turn}`, content: '9 passed, 3 failed (low-e, low-a, drop-d)' }] } });
    const words = `Nine of twelve chords come out right so far.${busy.steers.length ? ` You said: ${busy.steers.join('; ')}` : ''}`;
    const m = run1.find((e) => e.type === 'assistant' && e.message.content.some((c) => c.type === 'text'));
    out({ ...m, message: { ...m.message, content: [{ type: 'text', text: words }] } });
    out({ ...run1[run1.length - 1], result: words });
    said(words);
  }

  // Its own question (the recorded AskUserQuestion), and a second one when asked "twice".
  async function askTurn(text) {
    const n = ++turn;
    const call = run3.find((e) => e.type === 'assistant' && e.message.content.some((c) => c.type === 'tool_use' && c.name === 'AskUserQuestion'));
    const req = run3.find((e) => e.type === 'control_request' && e.request.tool_name === 'AskUserQuestion');
    const tr = run3.find((e) => e.type === 'user' && e.message && Array.isArray(e.message.content) && e.message.content.some((c) => c.type === 'tool_result' && /questions have been answered/.test(String(c.content))));
    const tu = call.message.content.find((c) => c.type === 'tool_use');
    // With previews (AskUserQuestion's option `preview`): one question, each option a sketch in words.
    const previews = /with previews/i.test(text) ? [{ question: 'Which chord readout?', header: 'Readout', multiSelect: false, options: [
      { label: 'Letters', description: 'The chord name in big letters', preview: '+-----------+\n|   C maj   |\n|  C  E  G  |\n+-----------+' },
      { label: 'Diagram', description: 'Six strings, the frets lit', preview: 'E |---0---\nB |---1---\nG |---0---\nD |---2---\nA |---3---\nE |---x---' },
      { label: 'Staff', description: 'The notes on a staff', preview: '--o--------\n-----o-----\n--------o--\n  C  E  G' },
    ] }] : null;
    // "ask me twice": its first question marks smoke "(Recommended)", as Claude Code marks the option it recommends.
    const own = /twice/i.test(text) ? req.request.input.questions.map((q, i) => (i ? q : { ...q, options: q.options.map((o) => (o.label === 'smoke' ? { ...o, label: 'smoke (Recommended)' } : o)) })) : req.request.input.questions;
    const questions = previews || [...own, ...(/twice/i.test(text) ? [{ question: 'Which branch should they run on?', header: 'Branch', options: [{ label: 'main', description: 'The main branch' }, { label: 'dev', description: 'The dev branch' }], multiSelect: false }] : [])];
    const input = { questions };
    const tid = `${tu.id}-t${n}`;
    out({ ...call, message: { ...call.message, content: [{ ...tu, id: tid, input }] } });
    const id = `${req.request_id}-${process.pid}-t${n}`;
    out({ ...req, request_id: id, request: { ...req.request, input, tool_use_id: tid } });
    const ans = await new Promise((resolve) => { pending = { id, resolve }; });
    pending = null;
    if (ans === 'interrupted') { await interruptedTail(); return; }
    log({ answered: ans.behavior === 'allow' ? (ans.updatedInput && ans.updatedInput.answers) || null : null, refused: ans.behavior === 'allow' ? undefined : ans.message || '' });
    if (ans.behavior !== 'allow') {
      out({ type: 'user', message: { role: 'user', content: [{ tool_use_id: tid, type: 'tool_result', content: ans.message || 'Permission denied', is_error: true }] }, parent_tool_use_id: null, session_id: SID });
      const m = run3.find((e) => e.type === 'assistant' && e.message.content.some((c) => c.type === 'text'));
      out({ ...m, message: { ...m.message, content: [{ type: 'text', text: 'No answer, so I stopped.' }] } });
      out({ ...run3.find((e) => e.type === 'result'), result: 'No answer, so I stopped.' });
      said('No answer, so I stopped.');
      return;
    }
    const answers = (ans.updatedInput && ans.updatedInput.answers) || {};
    const words = `Your questions have been answered: ${Object.entries(answers).map(([q, a]) => `"${q}"="${a}"`).join(', ')}. You can now continue with these answers in mind.`;
    out({ ...tr, message: { ...tr.message, content: [{ ...tr.message.content[0], tool_use_id: tid, content: words }] } });
    const reply = [Object.values(answers).join(', '), ...(busy.steers.length ? [`You said: ${busy.steers.join('; ')}`] : [])].join('. ');
    const m = run3.find((e) => e.type === 'assistant' && e.message.content.some((c) => c.type === 'text'));
    out({ ...m, message: { ...m.message, content: [{ type: 'text', text: reply }] } });
    out({ ...run3.find((e) => e.type === 'result'), result: reply });
    said(reply);
  }

  // A Bash call its settings allow (no card), its output the result: the checker's fix (FAKE_STREAM_FIX) or any other.
  async function bashTurn(cmd, desc, words) {
    ++turn;
    const call = run1.find((e) => e.type === 'assistant' && e.message.content.some((c) => c.type === 'tool_use'));
    const tu = call.message.content.find((c) => c.type === 'tool_use');
    const tid = `${tu.id}-bash${turn}`;
    out({ ...call, message: { ...call.message, content: [{ ...tu, id: tid, input: { command: cmd, description: desc } }] } });
    let output = '';
    let failed = false;
    try { output = execFileSync('/bin/sh', ['-c', cmd], { cwd: CWD, encoding: 'utf8', timeout: 20000 }); } catch (e) { output = String(e.stdout || '') + String(e.stderr || e.message); failed = true; }
    log({ ran: cmd, allowed: true, failed });
    const tr = run1.find((e) => e.type === 'user' && e.message && Array.isArray(e.message.content) && e.message.content.some((c) => c.type === 'tool_result'));
    out({ ...tr, message: { ...tr.message, content: [{ ...tr.message.content[0], tool_use_id: tid, content: output.trim() || '(Bash completed with no output)', ...(failed ? { is_error: true } : {}) }] } });
    const m = run1.find((e) => e.type === 'assistant' && e.message.content.some((c) => c.type === 'text'));
    out({ ...m, message: { ...m.message, content: [{ type: 'text', text: words }] } });
    out({ ...run1[run1.length - 1], result: words });
    said(words);
  }

  // Its plan's window refused, as Claude Code says it: the rate_limit_event (rejected, its reset), its own message
  // with error rate_limit, an error result.
  async function limitTurn() {
    ++turn;
    if (Date.now() >= limitUntil) limitUntil = Math.floor((Date.now() + Number(process.env.FAKE_STREAM_RESET_S || 7200) * 1000) / 1000) * 1000;
    const resetsAt = Math.floor(limitUntil / 1000);
    const d = new Date(limitUntil);
    const h = d.getHours() % 12 || 12;
    const words = `You've hit your session limit · resets ${h}${d.getMinutes() ? `:${String(d.getMinutes()).padStart(2, '0')}` : ''}${d.getHours() < 12 ? 'am' : 'pm'}`;
    const rl0 = run1.find((e) => e.type === 'rate_limit_event');
    out({ ...rl0, rate_limit_info: { status: 'rejected', resetsAt, rateLimitType: 'five_hour', utilization: 1, overageStatus: 'rejected', overageDisabledReason: 'org_level_disabled', isUsingOverage: false, unifiedWindows: { five_hour: { utilization: 1, resetsAt, status: 'rejected' }, seven_day: { utilization: 0.61, resetsAt: resetsAt + 4 * 86400, status: 'allowed' } } } });
    const m = run1.find((e) => e.type === 'assistant' && e.message.content.some((c) => c.type === 'text'));
    out({ ...m, error: 'rate_limit', message: { ...m.message, model: '<synthetic>', content: [{ type: 'text', text: words }] } });
    out({ ...run1[run1.length - 1], is_error: true, subtype: 'success', result: words });
    log({ limit: words, resetsAt });
  }

  // A turn that goes quiet: its first words, then nothing until an interrupt (or FAKE_STREAM_QUIET_MS).
  async function quietTurn() {
    ++turn;
    const m = run1.find((e) => e.type === 'assistant' && e.message.content.some((c) => c.type === 'text'));
    out({ ...m, message: { ...m.message, content: [{ type: 'text', text: 'Looking at the chords first.' }] } });
    let stopped = false;
    busy.stop = () => { stopped = true; };
    const end = Date.now() + Number(process.env.FAKE_STREAM_QUIET_MS || 3600000);
    while (!stopped && Date.now() < end) await sleep(100);
    log({ quiet: true, stopped });
    if (stopped) { await interruptedTail(); return; }
    out({ ...m, message: { ...m.message, content: [{ type: 'text', text: 'Done looking.' }] } });
    out({ ...run1[run1.length - 1], result: 'Done looking.' });
  }

  // The hand-off request: a dated bullet at the top of the "## Hand-off" section of the file it names.
  async function handoffTurn(text) {
    const f = (text.match(/In (\/\S+?), add a new bullet/) || text.match(/Create or replace (\/\S+?) with/) || [])[1];
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const bullet = `- ${stamp} The probe is written; checking it is next\n  - State: probe.txt says ravenry-probe.\n  - Next step: tick the done-when check.\n`;
    if (f) {
      let md = '';
      try { md = fs.readFileSync(f, 'utf8'); } catch { md = ''; }
      const at = md.indexOf('## Hand-off');
      md = at >= 0 ? md.slice(0, md.indexOf('\n', at) + 1) + bullet + md.slice(md.indexOf('\n', at) + 1) : `${md.replace(/\n*$/, '\n\n')}## Hand-off\n${bullet}`;
      fs.writeFileSync(f, md);
      log({ handoff: f });
    }
    await heardTurn(`Hand-off written to ${f || 'nowhere'}`, true);
  }

  async function heardTurn(text, plain = false) {
    ++turn;
    const m = run1.find((e) => e.type === 'assistant' && e.message.content.some((c) => c.type === 'text'));
    const words = plain ? `${text}.` : `Heard: ${text.replace(/\s+/g, ' ').trim()}.`;
    out({ ...m, message: { ...m.message, content: [{ type: 'text', text: words }] } });
    out({ ...run1[run1.length - 1], result: words });
    said(words);
  }

  async function next() {
    if (busy || !queue.length) return;
    const text = queue.shift();
    transcript({ type: 'user', message: { role: 'user', content: text } });
    hook('UserPromptSubmit');
    // "crash now": it ends at once, exit 3, as a crash would.
    if (/crash now/i.test(text)) { log({ crashed: true }); process.exit(3); }
    const kind = /signed out/i.test(text) || signedOutNow() ? 'out' : /hit the limit/i.test(text) || Date.now() < limitUntil ? 'limit' : /go quiet/i.test(text) ? 'quiet' : /new protocol/i.test(text) ? 'proto' : /garble/i.test(text) ? 'garble' : /count slowly/i.test(text) ? 'count' : /probe, then (run )?the tests slowly/i.test(text) ? 'permslow' : /tests slowly/i.test(text) ? 'slow' : /ask me|ask with previews/i.test(text) ? 'ask'
      : /^The checker failed|^The person sends this failed check back/.test(text) ? 'fix' : /"## Hand-off" section/.test(text) ? 'handoff' : /^Read the Hand-off section/.test(text) ? 'heard'
        : (turn === 0 && !RESUMED) || /probe/i.test(text) ? 'perm' : 'heard';
    busy = { kind, stop: null, steers: [], stopped: false };
    try {
      if (kind === 'count') await countTurn();
      else if (kind === 'ask') await askTurn(text);
      else if (kind === 'perm') await permTurn();
      else if (kind === 'slow') await slowTurn();
      else if (kind === 'permslow') { await permTurn({ more: true }); busy.kind = 'slow'; await slowTurn(); }
      else if (kind === 'fix') await bashTurn(process.env.FAKE_STREAM_FIX ? `sh '${process.env.FAKE_STREAM_FIX}'` : 'true', 'Fix what the checker found, and commit', 'Fixed it and committed: done.');
      else if (kind === 'handoff') await handoffTurn(text);
      // As the real one answers with no sign-in (measured 2026-11-30 with no USER): its words and an error result.
      else if (kind === 'limit') await limitTurn();
      else if (kind === 'quiet') await quietTurn();
      else if (kind === 'proto') { ++turn; out({ type: 'control_request', request_id: `rv9-${process.pid}-${turn}`, request: { subtype: 'review_plan_v9', plan: 'Check the chords', tool_use_id: null } }); log({ proto: 'review_plan_v9' }); await new Promise((r) => { busy.stop = r; }); }
      else if (kind === 'garble') { ++turn; for (let i = 0; i < 6; i++) process.stdout.write(`<<chunk ${i} of a stream Ravenry does not know>>\n`); log({ garbled: 6 }); await new Promise((r) => { busy.stop = r; }); }
      else if (kind === 'out') { ++turn; const m = run1.find((e) => e.type === 'assistant' && e.message.content.some((c) => c.type === 'text')); out({ ...m, message: { ...m.message, model: '<synthetic>', content: [{ type: 'text', text: 'Not logged in · Please run /login' }] } }); out({ ...run1[run1.length - 1], is_error: true, subtype: 'success', result: 'Not logged in · Please run /login' }); }
      else await heardTurn(text);
    } finally {
      busy = null;
      hook('Stop');
    }
    next();
  }

  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let e;
    try { e = JSON.parse(line); } catch { return; }
    log({ got: e });
    if (e.type === 'control_request' && e.request && e.request.subtype === 'initialize') { out({ ...initAnswer, response: { ...initAnswer.response, request_id: e.request_id } }); sayInit(); return; }
    if (e.type === 'control_request' && e.request && e.request.subtype === 'interrupt') {
      out({ type: 'control_response', response: { subtype: 'success', request_id: e.request_id, response: { still_queued: [] } } });
      if (busy) busy.stopped = true;
      if (busy && busy.stop) busy.stop();
      if (pending) { const p = pending; pending = null; p.resolve('interrupted'); }
      return;
    }
    if (e.type === 'control_response' && pending && e.response && e.response.request_id === pending.id) {
      const p = pending;
      p.resolve(e.response.response || { behavior: 'deny', message: 'no answer' });
      return;
    }
    if (e.type === 'user' && e.message) {
      sayInit();
      const c = e.message.content;
      const text = typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x.text || '').join(' ') : '';
      // Words while a steerable turn runs go into it, as the real one takes them; after a stop they wait.
      if (busy && !busy.stopped && (busy.kind === 'slow' || busy.kind === 'ask')) { busy.steers.push(text.replace(/\s+/g, ' ').trim()); log({ steered: text }); return; }
      queue.push(text);
      next();
    }
  });
  rl.on('close', () => { hook('SessionEnd', { reason: 'other' }); setTimeout(() => process.exit(0), 50); });
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
