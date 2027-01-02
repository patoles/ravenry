#!/usr/bin/env node
// Talk (server/talk.mjs, server/talkrunners.mjs, docs/TALK.md). No model is
// ever started: Claude Code is a stand-in (tools/fake-talk-lead.mjs) that
// writes down its command line, folder, environment and prompt, marks what
// the person's words ask it to with the real `ravenry talk note`, and
// answers in stream-json with the model it was asked for.
//
// Without a board: the lead's command line on each assistant, a reply's
// words, model and session read from each stream, the prompt, a model's
// family; a plan made in a talk is never the project's running plan.
//
// With RAVENRYD_BIN (a ravenryd that has `ravenry talk`), against a real
// board and daemon:
// - nothing is open at first; the lead is Claude Code on Opus;
// - say: a talk opens, the lead runs in its own folder under the data
//   folder, print mode, stream-json, Opus, dontAsk, read tools and only the
//   ravenry talk and decisions commands, the edit tools refused, the
//   person's settings left out, a new session; marked not the person; its
//   prompt has the Desk and the words; the reply comes with its model, "Opus
//   5.5"; the Decided item it marked is tied to that reply;
// - the lead is never the person: `ravenry decide` and a person-only route
//   from inside it are refused, the ledger unchanged; a write into a project
//   is refused by the sandbox (macOS);
// - a note from outside the lead's turn, or with its token from outside its
//   process tree, is refused;
// - a model switch: a divider in the thread; the next turn resumes the same
//   session with --model fable; its reply says Fable 5.2 and that it read the
//   whole talk first; the lead's Work note makes a piece of work in the works
//   store with no done-when, not started, its plan in the brief;
// - a Work note for a project whose brief file is missing (the registry names
//   BRIEF.md): Ravenry starts the brief there and makes the piece of work in
//   it, and the lead is told so in one line; nothing else in the folder is
//   touched; the brief that is there (Docs) only ever got its plans; a
//   project whose folder is not there is refused in words naming it;
// - Still open; one turn at a time (409), Stop;
// - the person edits and strikes an item and brings it back; Save as a
//   decision lands it in the decisions ledger, once; Decided items never go
//   there by themselves;
// - End talk: the thread is dropped (the hub's copy and the lead's
//   transcript), the items stay, listed as a past talk's outcomes; the state
//   carries it all;
// - a piece of work for a project that does not exist yet (`--new-project`,
//   the person's pick C, 2026-12-08): written, waiting, nothing made; the
//   lead's own Make the project refused; a name that is a project already,
//   or whose folder is there, refused in words; the person's tap makes the
//   folder under the projects root with its brief and records the work in
//   it, not started; the offer to record it in the project there is.
//
// Usage: RAVENRYD_BIN=/path/to/ravenryd node tools/talk-test.mjs
import { withStubMachine } from './test-guard.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'talk-test-'));
process.env.RAVENRY_HOME = path.join(T, 'unit-home');
fs.mkdirSync(process.env.RAVENRY_HOME, { recursive: true });

const runners = await import('../server/talkrunners.mjs');
const talk = await import('../server/talk.mjs');
const planfmt = await import('../server/planfmt.mjs');

let fails = 0;
let passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (ok) passes++; else fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------ without a board
const c1 = runners.commandOf('claude', { bin: '/bin/claude', dir: '/d/lead', model: 'opus', session: null, newSession: 'u-1', system: 'SYS' });
const a1 = c1.argv;
const at1 = (f) => a1[a1.indexOf(f) + 1];
check('Claude Code: print mode, stream-json, the model, dontAsk, a new session', a1[1] === '-p' && at1('--output-format') === 'stream-json' && at1('--model') === 'opus' && at1('--permission-mode') === 'dontAsk' && at1('--session-id') === 'u-1' && !a1.includes('--resume'), a1.join(' '));
check('Claude Code: read tools, web reading and only ravenry talk and decisions, the edit tools refused, the person\'s settings left out', at1('--allowedTools') === 'Read,Glob,Grep,WebFetch,WebSearch,Bash(ravenry talk:*),Bash(ravenry decisions:*)' && at1('--disallowedTools') === 'Edit,Write,NotebookEdit,MultiEdit' && a1.includes('--strict-mcp-config') && at1('--setting-sources') === 'project,local' && at1('--append-system-prompt') === 'SYS');
const c2 = runners.commandOf('claude', { bin: '/bin/claude', dir: '/d/lead', model: 'fable', session: 'u-1', system: 'SYS' });
check('Claude Code: the next turn resumes the same session, on the model asked', c2.argv[c2.argv.indexOf('--resume') + 1] === 'u-1' && c2.argv[c2.argv.indexOf('--model') + 1] === 'fable' && !c2.argv.includes('--session-id') && c2.sandbox === 'ravenry');
check('Claude Code: its transcript is where Claude Code keeps it', c1.transcript('u-1').endsWith(path.join('.claude', 'projects', '-d-lead', 'u-1.jsonl')), c1.transcript('u-1'));
const cx = runners.commandOf('codex', { bin: '/bin/codex', dir: '/d/lead', model: null, session: null, system: 'SYS' });
const cxr = runners.commandOf('codex', { bin: '/bin/codex', dir: '/d/lead', model: null, session: 'th-1', system: 'SYS' });
check('Codex: exec --json in its own sandbox, its folder the only writable root, the network on; then exec resume', cx.argv.slice(1, 3).join(' ') === 'exec --json' && cx.argv.includes('sandbox_mode="workspace-write"') && cx.argv.includes('sandbox_workspace_write.writable_roots=["/d/lead"]') && cx.argv.includes('sandbox_workspace_write.network_access=true') && cx.argv.includes('--ignore-user-config') && cx.sandbox === 'own' && cxr.argv.slice(1, 3).join(' ') === 'exec resume' && cxr.argv[cxr.argv.length - 2] === 'th-1', cxr.argv.join(' '));
const co = runners.commandOf('opencode', { bin: '/bin/opencode', dir: '/d/lead', model: 'x/y', session: 's-1', system: 'SYS' });
check('OpenCode: run --format json, edit denied, the session resumed, the prompt as its last word', co.argv.includes('--format') && co.argv[co.argv.indexOf('--session') + 1] === 's-1' && JSON.parse(co.env.OPENCODE_CONFIG_CONTENT).permission.edit === 'deny' && co.promptArg);
// Web reading (the person, 2026-12-07: "Allow web reading"): WebFetch and WebSearch allowed, the edit tools and every
// other Bash command still refused; Codex's live web search on; OpenCode's web fetch and web search allowed.
{
  const allowed = at1('--allowedTools').split(',');
  const refused = at1('--disallowedTools').split(',');
  check('web reading: the Claude lead may WebFetch and WebSearch, still never Edit, Write, NotebookEdit or MultiEdit, and Bash only ravenry talk and decisions',
    allowed.includes('WebFetch') && allowed.includes('WebSearch') && ['Edit', 'Write', 'NotebookEdit', 'MultiEdit'].every((t) => refused.includes(t) && !allowed.includes(t)) && allowed.filter((t) => t.startsWith('Bash')).join(',') === 'Bash(ravenry talk:*),Bash(ravenry decisions:*)' && !allowed.includes('Bash'), a1.join(' '));
  const ocCfg = JSON.parse(co.env.OPENCODE_CONFIG_CONTENT);
  const ocFile = JSON.parse(co.files[0][1]);
  check('web reading: the OpenCode lead allows webfetch and websearch (its web search on whatever the provider), edit still denied, in its env and its config file',
    ocCfg.permission.webfetch === 'allow' && ocCfg.permission.websearch === 'allow' && ocCfg.permission.edit === 'deny' && ocFile.permission.webfetch === 'allow' && co.env.OPENCODE_ENABLE_EXA === '1', co.env.OPENCODE_CONFIG_CONTENT);
  check('web reading: the Codex lead has its live web search, its sandbox unchanged', cx.argv.includes('web_search="live"') && !cx.argv.includes('web_search="disabled"') && cx.argv.includes('sandbox_mode="workspace-write"'), cx.argv.join(' '));
  const sys = talk.systemPrompt();
  check('web reading: the lead is told it reads pages and searches, and never to ask the person to allow a tool or change a session mode',
    /read web pages and search the web/.test(sys) && /Never ask them to allow a tool or change a permission or session mode/.test(sys) && /paste the page's text/.test(sys), sys);
}
const ag = runners.commandOf('antigravity', { bin: '/bin/agy', dir: '/d/lead', model: null, session: 'c-1', system: 'SYS' });
check('Antigravity CLI: stream-json, the conversation resumed, its settings of the run\'s', ag.argv.includes('stream-json') && ag.argv[ag.argv.indexOf('--conversation') + 1] === 'c-1' && ag.argv[ag.argv.length - 1] === '-p' && ag.promptArg);

const acc = { text: '', parts: [], model: null, session: null, error: null };
for (const e of [{ type: 'system', subtype: 'init', session_id: 'u-9', model: 'claude-opus-5-5' }, { type: 'assistant', message: { model: 'claude-fable-5-2', content: [{ type: 'tool_use', name: 'Bash' }, { type: 'text', text: 'First.' }] } }, { type: 'result', result: 'The answer.', session_id: 'u-9' }]) runners.readLine('claude', e, acc);
check('a Claude Code stream: the reply, the model that answered (not the one asked), the session', runners.replyOf(acc) === 'The answer.' && acc.model === 'claude-fable-5-2' && acc.session === 'u-9');
const acx = { text: '', parts: [], model: null, session: null, error: null };
for (const e of [{ type: 'thread.started', thread_id: 'th-7' }, { type: 'item.completed', item: { type: 'agent_message', text: 'Codex says.' } }]) runners.readLine('codex', e, acx);
check('a Codex stream: its words and its thread', runners.replyOf(acx) === 'Codex says.' && acx.session === 'th-7');
check('a model\'s family, for its colour', runners.familyOf('claude-opus-5-5') === 'opus' && runners.familyOf('Fable 5.2') === 'fable' && runners.familyOf('sonnet') === 'sonnet' && runners.familyOf('gpt-6-luna') === 'other');
const t0 = { messages: [{ id: 'a', kind: 'you', text: 'Earlier words' }, { id: 'b', kind: 'reply', text: 'Earlier reply', model: { name: 'Opus 5.5' } }, { id: 'c', kind: 'switch', to: { name: 'GPT' } }] };
const pr = talk.promptOf(t0, { id: 'd', kind: 'you', text: 'Now this' }, { first: true, withSystem: true, desk: 'DESK-LINES' });
check('a new session\'s prompt: its words (another assistant), the Desk, the talk so far, then the person\'s', pr.startsWith("You are the lead in Ravenry's Talk") && pr.includes('DESK-LINES') && pr.includes('The person: Earlier words') && pr.includes('Opus 5.5: Earlier reply') && pr.trim().endsWith('Now this'), pr);
check('a resumed turn\'s prompt is the words alone', talk.promptOf(t0, { id: 'd', kind: 'you', text: 'Now this' }) === 'Now this');
const bt = planfmt.parseBrief ? null : null;
const brief = await import('../server/brief.mjs');
const b0 = brief.parseBrief(['# P', '', '## Plan', '### From the talk', 'Runs on its own. Started: 2026-11-29 14:36. Not in the plan: stop and ask.', 'Goal: "New work starts in its own worktree"', planfmt.TALK_LINE, '', '- [ ] Do: New work starts in its own worktree', '',
  '### Running one', 'Runs on its own. Started: 2026-11-29 10:00. Not in the plan: stop and ask.', '', '- [ ] Do: Something', ''].join('\n'));
check('a plan made in a talk is never the project\'s running plan', planfmt.fromTalk(b0.plan[0]) && !planfmt.fromTalk(b0.plan[1]) && planfmt.activePlan(b0.plan).title === 'Running one', JSON.stringify(planfmt.activePlan(b0.plan) && planfmt.activePlan(b0.plan).title));
void bt;

// The lead's rules (2026-12-06: a note refused for a missing brief, fixed since; the lead remembered the refusal, read
// a bare "ok" as its own fallback and noted the work in another project, then told the person it could not be done).
{
  const sys = talk.systemPrompt();
  check('the lead\'s rules: a piece of work goes in the project named, never another as a fallback; a missing brief is started by Ravenry', /goes in the project the person named, never in another one as a fallback/.test(sys) && /Ravenry starts its brief itself/.test(sys), sys);
  check('the lead\'s rules: a command refused earlier is run again before saying it cannot be done', /refused earlier in this talk, run it again before telling the person it cannot be done/.test(sys), sys);
  check('the lead\'s rules: a bare "ok" to a choice it offered picks nothing, it asks which', /a bare "ok" picks nothing: ask which one/.test(sys), sys);
  check('the lead\'s rules: a piece of work in the wrong project moves with ravenry talk note move', sys.includes('`ravenry talk note move ITEM --project NAME`') && !/write the brief first|brief first/i.test(sys), sys);
  check('the lead\'s rules: work for a project that does not exist yet is written with --new-project, the project the person\'s to make, no open note left for it', sys.includes('ravenry talk note work --new-project "NAME"') && /You never make the project or its folder/.test(sys) && /making one is theirs/.test(sys) && /Leave no open note for it/.test(sys), sys);
}

// Taking a plan made in a talk out of a brief and putting it in again (planrun writeTakeTalk, writePutTalk).
{
  const planrun = await import('../server/planrun.mjs');
  const F = path.join(T, 'unit-brief.md');
  const G = path.join(T, 'unit-other.md');
  const talkPlan = (title) => [`### ${title}`, 'Runs on its own. Started: 2026-12-06 20:00. Not in the plan: stop and ask.', `Goal: "${title} goal"`, planfmt.TALK_LINE, '', `- [ ] Do: ${title} goal`, '', 'Log:', '- 20:00 Made in a talk, with no done-when yet'].join('\n');
  fs.writeFileSync(F, ['# Unit', '', '## Plan', talkPlan('Noted here'), '', '### Running one', 'Runs on its own. Started: 2026-12-06 10:00. Not in the plan: stop and ask.', '', '- [ ] Do: Something', '', '## Next step', '- Keep going', ''].join('\n'));
  fs.writeFileSync(G, ['# Other', '', '## Plan', talkPlan('Noted here'), ''].join('\n'));
  const before = fs.readFileSync(F, 'utf8');
  let startedErr = null;
  try { planrun.writeTakeTalk(F, 'Running one'); } catch (e) { startedErr = e; }
  check('a plan started is never taken out of its brief (409, said why)', !!startedErr && startedErr.status === 409 && startedErr.started === true && /is started/.test(startedErr.message) && fs.readFileSync(F, 'utf8') === before, startedErr && startedErr.message);
  const tk = planrun.writeTakeTalk(F, 'Noted here');
  const after = fs.readFileSync(F, 'utf8');
  check('a plan made in a talk, not started, is taken out whole; every other line stays', tk.block === talkPlan('Noted here') && !after.includes('Noted here') && after.includes('### Running one') && after.includes('## Next step\n- Keep going') && !!tk.backup, after);
  check('taken out twice: nothing left to take', planrun.writeTakeTalk(F, 'Noted here').block === null);
  const pt = planrun.writePutTalk(F, tk.block, { log: 'Brought back in Talk' });
  const back = brief.parseBrief(fs.readFileSync(F, 'utf8')).plan.find((o) => o.title === 'Noted here');
  check('put back: the same plan, still not started, its Log saying so', pt.title === 'Noted here' && !!back && planfmt.fromTalk(back) && back.started === '2026-12-06 20:00' && back.log.some((l) => l.text === 'Brought back in Talk'), fs.readFileSync(F, 'utf8'));
  const pg = planrun.writePutTalk(G, tk.block, { log: 'Moved here from Unit in Talk' });
  check('put in a brief that has that title already: it takes " (2)"', pg.title === 'Noted here (2)' && brief.parseBrief(fs.readFileSync(G, 'utf8')).plan.filter((o) => o.title.startsWith('Noted here')).length === 2, pg.title);
}

// ------------------------------------------------------------ a model named the same everywhere, each assistant
// Each assistant's stand-in prints its own stream (no model runs); "HUSH" in its prompt's last line: nothing at all until it is
// stopped, so the stream never names its model. A reply stopped before its first word and the switch line before it
// take the model's full name once a reply of the same model names it; the chip says it; a later talk knows it at once.
{
  const SD = path.join(T, 'name-standins');
  fs.mkdirSync(SD, { recursive: true });
  const STUB = path.join(SD, 'stub.mjs');
  fs.writeFileSync(STUB, `import fs from 'node:fs';
const [kind, ...args] = process.argv.slice(2);
const prompt = ['opencode', 'antigravity'].includes(kind) ? args[args.length - 1] === '-p' ? fs.readFileSync(0, 'utf8') : args[args.length - 1] : fs.readFileSync(0, 'utf8');
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
if (/HUSH/.test(prompt.trim().split('\\n').pop())) await new Promise((r) => setTimeout(r, 30000));
const words = 'Said by ' + kind + '.';
if (kind === 'claude') { out({ type: 'system', subtype: 'init', session_id: 's-claude', model: 'claude-fable-5-2' }); out({ type: 'result', result: words, session_id: 's-claude' }); }
if (kind === 'codex') { out({ type: 'thread.started', thread_id: 'th-1' }); out({ type: 'turn.started', model: 'gpt-5.4' }); out({ type: 'item.completed', item: { type: 'agent_message', text: words } }); }
if (kind === 'opencode') { out({ type: 'step_start', sessionID: 'oc-1', part: { modelID: 'deepseek-v4.1-flash-free' } }); out({ type: 'text', part: { text: words } }); }
if (kind === 'antigravity') { out({ type: 'init', session_id: 'ag-1', model: 'gemini-3.8-flash' }); out({ type: 'result', result: words }); }
`);
  const bins = {};
  for (const k of ['claude', 'codex', 'opencode', 'antigravity']) {
    bins[k] = path.join(SD, k);
    fs.writeFileSync(bins[k], `#!/bin/sh\nexec '${process.execPath}' '${STUB}' ${k} "$@"\n`, { mode: 0o755 });
  }
  talk.init({ binOf: (k) => bins[k] || null, installed: () => ({ claude: true, codex: true, opencode: true, antigravity: true }), log: () => {}, onChange: () => {}, seenModels: () => [] });
  const idle = async () => { for (let i = 0; i < 200 && talk.running(); i++) await sleep(50); return !talk.running(); };
  const lastReply = () => talk.view().talk.messages.filter((m) => m.kind === 'reply').pop();
  const hushThenSay = async () => {
    talk.say('HUSH: nothing yet');
    await sleep(300);
    talk.stop();
    await idle();
    const stopped = lastReply();
    talk.say('Now say it.');
    await idle();
    return { stopped: talk.view().talk.messages.find((m) => m.id === stopped.id), said: lastReply() };
  };
  const FULL = { codex: 'gpt-5.4', opencode: 'deepseek-v4.1-flash-free', antigravity: 'gemini-3.8-flash', claude: 'Fable 5.2' };
  const ASK = { codex: null, opencode: null, antigravity: null, claude: 'fable' };
  talk.setLead('codex', null);
  for (const k of ['codex', 'opencode', 'antigravity', 'claude']) {
    if (k !== 'codex') talk.setLead(k, ASK[k]);
    const sw0 = talk.view().talk ? talk.view().talk.messages.filter((m) => m.kind === 'switch').pop() : null;
    const r = await hushThenSay();
    const v = talk.view();
    const sw = v.talk.messages.filter((m) => m.kind === 'switch').pop();
    const ok = !r.stopped.text && /stopped/.test(r.stopped.error || '') && r.said.model.name === FULL[k] && r.stopped.model.name === FULL[k] && v.lead.name === FULL[k] && (k === 'codex' || (sw && sw.to.name === FULL[k]));
    check(`${k}: a reply stopped before its first word, the switch line and the chip take the full name ("${FULL[k]}") once a reply names it`, ok, JSON.stringify({ first: sw0 && sw0.to.name, stopped: r.stopped.model, said: r.said.model, sw: sw && sw.to.name, chip: v.lead.name }));
  }
  // The chip follows a switch of model on the same assistant: Codex's default answered as gpt-5.4, gpt-6-luna is not it.
  talk.setLead('codex', null);
  const cxDefault = talk.view().lead.name;
  talk.setLead('codex', 'gpt-6-luna');
  const luna = talk.view().lead.name;
  check('the chip after a switch of model on the same assistant names the model asked, not the last reply\'s', cxDefault === 'gpt-5.4' && luna === 'gpt-6-luna', JSON.stringify({ cxDefault, luna }));
  // A later talk: a reply stopped before its first word, and the switch line, are named in full at once.
  talk.end();
  talk.setLead('opencode', null);
  talk.say('HUSH: nothing yet');
  const early = lastReply();
  await sleep(300);
  talk.stop();
  await idle();
  talk.setLead('codex', null);
  const sw2 = talk.view().talk.messages.filter((m) => m.kind === 'switch').pop();
  check('a later talk names a model it learned at once: the reply as it starts, the switch line', early.model.name === 'deepseek-v4.1-flash-free' && sw2 && sw2.to.name === 'gpt-5.4', JSON.stringify({ early: early.model, sw: sw2 && sw2.to }));
  talk.end();
  talk._reset();
}

// ------------------------------------------------------------ what the lead can do, turn to turn
// 2026-12-07: the web tools came in 0.1.135; a lead resumed on a session whose history held an earlier refusal answered
// "I still can't open links in this session" without trying one. A resumed turn whose command lets the lead do
// something else than its last turn's starts with one line from Ravenry saying what changed, once; nothing when
// nothing changed. The Claude Code stand-in writes down each turn's prompt; the tool list is changed between turns as
// a new version of Ravenry would.
{
  const SD = path.join(T, 'caps-standin');
  fs.mkdirSync(SD, { recursive: true });
  const PROMPTS = path.join(SD, 'prompts.jsonl');
  const STUB = path.join(SD, 'stub.mjs');
  fs.writeFileSync(STUB, `import fs from 'node:fs';
const prompt = fs.readFileSync(0, 'utf8');
fs.appendFileSync(${JSON.stringify(PROMPTS)}, JSON.stringify({ argv: process.argv.slice(2), prompt }) + '\\n');
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
out({ type: 'system', subtype: 'init', session_id: 's-caps', model: 'claude-opus-5-5' });
out({ type: 'result', result: 'Answered.', session_id: 's-caps' });
`);
  const BINC = path.join(SD, 'claude');
  fs.writeFileSync(BINC, `#!/bin/sh\nexec '${process.execPath}' '${STUB}' "$@"\n`, { mode: 0o755 });
  talk.init({ binOf: (k) => (k === 'claude' ? BINC : null), installed: () => ({ claude: true, codex: false, opencode: false, antigravity: false }), log: () => {}, onChange: () => {}, seenModels: () => [] });
  const idle = async () => { for (let i = 0; i < 200 && talk.running(); i++) await sleep(50); return !talk.running(); };
  const turns = () => fs.readFileSync(PROMPTS, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const sayAndWait = async (words) => { talk.say(words); await idle(); return turns().pop(); };
  // The open talk's own file (threads/<id>.json), named by talk.json's `current`.
  const openFile = () => path.join(talk.THREADS, `${JSON.parse(fs.readFileSync(talk.FILE, 'utf8')).current}.json`);
  const WEB = ['WebFetch', 'WebSearch'];
  const keep = runners.CLAUDE_TOOLS.slice();
  const setTools = (list) => { runners.CLAUDE_TOOLS.splice(0, runners.CLAUDE_TOOLS.length, ...list); };
  const LINE = 'Ravenry: since your last turn you can read web pages and search the web (WebFetch, WebSearch).';
  try {
    talk.setLead('claude', 'opus');
    setTools(keep.filter((x) => !WEB.includes(x)));
    const p1 = await sayAndWait('Read https://example.com for me.');
    const s1 = JSON.parse(fs.readFileSync(openFile(), 'utf8')).session;
    check('what the lead can do: a new session is told nothing; what its turn allowed is kept with the session', p1.argv.includes('--session-id') && !/^Ravenry:/m.test(p1.prompt) && Array.isArray(s1.caps) && s1.caps.includes('tool:Read') && !s1.caps.includes('tool:WebFetch'), JSON.stringify({ prompt: p1.prompt, caps: s1.caps }));
    const p2 = await sayAndWait('Same tools, another question.');
    check('what the lead can do: nothing changed, no line from Ravenry', p2.argv.includes('--resume') && p2.prompt === 'Same tools, another question.', p2.prompt);
    setTools(keep);
    const p3 = await sayAndWait('And now?');
    check('what the lead can do: the turn after the web tools came starts with Ravenry\'s line saying so, then the person\'s words', p3.argv.includes('--resume') && p3.prompt.startsWith(LINE) && /an earlier refusal in this talk does not hold now/.test(p3.prompt) && p3.prompt.endsWith('does not hold now.\n\nAnd now?') && (p3.prompt.match(/^Ravenry:/gm) || []).length === 1, p3.prompt);
    const p4 = await sayAndWait('Thanks.');
    check('what the lead can do: said once: the next turn has no line', p4.prompt === 'Thanks.', p4.prompt);
    setTools(keep.filter((x) => x !== 'WebSearch'));
    const p5 = await sayAndWait('One more.');
    check('what the lead can do: a tool taken away is said too, worked out from the difference', p5.prompt.startsWith('Ravenry: since your last turn you can no longer search the web (WebSearch).') && p5.prompt.endsWith('(WebSearch).\n\nOne more.'), p5.prompt);
    setTools(keep);
    await sayAndWait('Back.');
    // A talk resumed on a session kept before Ravenry kept what it could do (0.1.136 and earlier): told once what it can do now.
    const f = openFile();
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    delete j.session.caps;
    fs.writeFileSync(f, JSON.stringify(j));
    talk._reset();
    const p6 = await sayAndWait('Can you open links?');
    const p7 = await sayAndWait('Good.');
    check('what the lead can do: a session from before Ravenry kept it is told once what it can do now, web pages among it', p6.prompt.startsWith('Ravenry: on this turn you can ') && /read web pages and search the web/.test(p6.prompt) && p6.prompt.includes('WebFetch, WebSearch') && p6.prompt.endsWith('Can you open links?') && p7.prompt === 'Good.', p6.prompt + ' / ' + p7.prompt);
    // Another assistant: worked out the same way from its own command (Codex's live web search, OpenCode's permissions).
    const cxOff = runners.commandOf('codex', { bin: '/bin/codex', dir: '/d/lead', model: null, session: 'th-1', system: 'SYS' });
    const cxOn = runners.commandOf('codex', { bin: '/bin/codex', dir: '/d/lead', model: null, session: 'th-1', system: 'SYS' });
    cxOff.argv = cxOff.argv.map((x) => (x === 'web_search="live"' ? 'web_search="disabled"' : x));
    const ocOn = runners.commandOf('opencode', { bin: '/bin/opencode', dir: '/d/lead', model: null, session: 's-1', system: 'SYS' });
    const ocOff = { ...ocOn, env: { ...ocOn.env, OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission: { edit: 'deny', bash: 'allow', webfetch: 'deny', websearch: 'deny' } }) } };
    const nCx = runners.capsNotice(runners.capsOf('codex', cxOff), runners.capsOf('codex', cxOn));
    const nOc = runners.capsNotice(runners.capsOf('opencode', ocOff), runners.capsOf('opencode', ocOn));
    check('what the lead can do: Codex and OpenCode are told the same way from their own command; nothing when it is the same',
      nCx === 'Ravenry: since your last turn you can search the web (web_search). Use them on this turn when they help: an earlier refusal in this talk does not hold now.' && nOc === 'Ravenry: since your last turn you can read web pages and search the web (webfetch, websearch). Use them on this turn when they help: an earlier refusal in this talk does not hold now.' && runners.capsNotice(runners.capsOf('codex', cxOn), runners.capsOf('codex', cxOn)) === null && runners.capsNotice(runners.capsOf('antigravity', ag), runners.capsOf('antigravity', ag)) === null, `${nCx} / ${nOc}`);
  } finally { setTools(keep); }
  const sys = talk.systemPrompt();
  check('the lead\'s rules: its tools can change between turns; it tries the tool before saying it cannot; an earlier refusal is no reason not to try',
    /Your tools can change between turns/.test(sys) && /Before telling the person you cannot do something, try the tool on this turn/.test(sys) && /an earlier refusal in this talk, yours or a tool's, is not a reason not to try/.test(sys), sys);
  talk.end();
  talk._reset();
}

// ------------------------------------------------------------ one new project, one group: a talk written before groups
// 2026-12-13: two pieces of work for one new project drew two strips; Make the project on one made the project and left
// the other waiting, its Make the project then refused (the folder taken). A talk.json of 0.1.147 as it stood then: the
// first made, the second waiting, neither with a group. Loaded, the second joins the first's group and its made project;
// Make the project on it records it there, nothing made again. Only the talk record changes.
{
  const at = new Date().toISOString();
  const made = { project: 'episode-tutor', projectName: 'episode-tutor', name: 'Episode tutor', folder: '~/Projects/episode-tutor', brief: 'BRIEF.md', at };
  const from = { reply: 'm1', assistant: 'claude', model: 'Opus 5.5', modelId: 'opus', family: 'opus', at };
  const base = { kind: 'work', talk: 'tk-old', at, from, struck: null, edited: null, saved: null };
  fs.mkdirSync(path.dirname(talk.FILE), { recursive: true });
  fs.writeFileSync(talk.FILE, JSON.stringify({ version: 1, lead: { assistant: 'claude', model: 'opus' }, names: {}, talks: [],
    open: { id: 'tk-old', startedAt: at, messages: [{ id: 'm1', kind: 'reply', text: 'Written.', at, assistant: 'claude', model: { id: 'opus', name: 'Opus 5.5', family: 'opus' } }], session: null },
    items: [
      { ...base, id: 'tiA', text: 'Check whether an app already builds lessons.', project: 'episode-tutor', work: { id: 'wA', project: 'episode-tutor', projectName: 'episode-tutor', title: 'Competitors and feasibility' }, newProject: { name: 'Episode tutor', title: 'Competitors and feasibility', model: 'Opus 5.5', made } },
      { ...base, id: 'tiB', text: 'Variants of the hint, as pictures only.', project: null, work: null, newProject: { name: 'Episode tutor', title: 'Mockups of hint and lesson', model: 'Opus 5.5' } },
    ] }));
  const recorded = [];
  let madeCalls = 0;
  talk._reset();
  talk.init({ log: () => {}, onChange: () => {}, installed: () => ({ claude: true }), seenModels: () => [],
    createWork: async ({ project, title }) => { recorded.push({ project, title }); return { id: `w${recorded.length}x`, project, projectName: 'Episode tutor', title }; },
    makeProject: async () => { madeCalls++; throw new Error('made again'); } });
  const v1 = talk.view();
  const [a1, b1] = v1.items;
  check('a talk written before groups: the waiting sibling joins the made one\'s group and its project (one made line, no second strip)', a1.newProject.group === 'tiA' && b1.newProject.group === 'tiA' && !b1.work && !!b1.newProject.joins && b1.newProject.joins.project === 'episode-tutor' && b1.newProject.joins.projectName === 'Episode tutor' && a1.newProject.joins === null, JSON.stringify(v1.items.map((i) => i.newProject)));
  talk._reset();
  const v2 = talk.view();
  check('the grouping on load is the same each time', v2.items[1].newProject.group === 'tiA', JSON.stringify(v2.items[1].newProject));
  const r = await talk.makeProject({ id: 'tiB', name: 'Episode tutor' });
  const b2 = r.talk.items.find((i) => i.id === 'tiB');
  check('Make the project on the leftover records it in the made project, nothing made again', madeCalls === 0 && recorded.length === 1 && recorded[0].project === 'episode-tutor' && recorded[0].title === 'Mockups of hint and lesson' && !!b2.work && b2.newProject.into.project === 'episode-tutor' && b2.newProject.joins === null && r.items.length === 1, JSON.stringify({ madeCalls, recorded, b2: b2.newProject }));
  // Claude Code's alias moved to a new version since the last talk: the chip says the version the board has seen, not the last item's.
  fs.writeFileSync(talk.FILE, JSON.stringify({ version: 1, lead: { assistant: 'claude', model: 'opus' }, names: { 'claude:opus': 'Opus 5.5' }, talks: [], open: null,
    items: [{ id: 'tiV', kind: 'decided', status: 'open', at, talk: 'tk-v', text: 'Said on the version before.', from: { reply: 'mV', assistant: 'claude', model: 'Opus 5.5', modelId: 'claude-opus-5-5', family: 'opus', at } }] }));
  talk._reset();
  talk.init({ log: () => {}, onChange: () => {}, installed: () => ({ claude: true }), seenModels: () => ['claude-opus-5-5', 'claude-opus-5-6'] });
  const vN = talk.view();
  check('the chip says the alias\'s newest version seen, not the last item\'s', vN.lead.name === 'Opus 5.6', JSON.stringify(vN.lead));
  // Stubbed groups, made at once: three notes, two names; one make records the two of its group, the other still waits.
  fs.writeFileSync(talk.FILE, JSON.stringify({ version: 1, lead: { assistant: 'claude', model: 'opus' }, names: {}, talks: [],
    open: { id: 'tk-g', startedAt: at, messages: [{ id: 'm1', kind: 'reply', text: 'Written.', at, assistant: 'claude', model: { id: 'opus', name: 'Opus 5.5', family: 'opus' } }], session: null },
    items: [
      { ...base, talk: 'tk-g', id: 'tg1', text: 'One.', project: null, work: null, newProject: { name: 'Garden planner', title: 'Beds', model: 'Opus 5.5', group: 'tg1' } },
      { ...base, talk: 'tk-g', id: 'tg2', text: 'Two.', project: null, work: null, newProject: { name: 'Other thing', title: 'Other', model: 'Opus 5.5', group: 'tg2' } },
      { ...base, talk: 'tk-g', id: 'tg3', text: 'Three.', project: null, work: null, newProject: { name: 'Garden planner', title: 'Watering', model: 'Opus 5.5', group: 'tg1' } },
    ] }));
  talk._reset();
  recorded.length = 0;
  const mk = [];
  talk.init({ makeProject: async ({ name, title }) => { mk.push({ name, title }); return { project: 'garden-planner', projectName: name, folder: '~/Projects/garden-planner', brief: 'BRIEF.md', work: { id: 'wg1', project: 'garden-planner', projectName: name, title } }; } });
  const sk = await talk.item({ id: 'tg3', action: 'strike' });
  const struckBoth = sk.talk.items.filter((i) => i.struck).map((i) => i.id).sort().join();
  await talk.item({ id: 'tg1', action: 'keep' });
  const r2 = await talk.makeProject({ id: 'tg3', name: 'Garden planner' });
  const it2 = r2.talk.items;
  check('a group: Strike and Bring it back act on its waiting pieces of work together; one make makes the project once and records both, the other group still waits',
    struckBoth === 'tg1,tg3' && mk.length === 1 && mk[0].title === 'Beds' && recorded.length === 1 && recorded[0].project === 'garden-planner' && recorded[0].title === 'Watering' && r2.items.length === 2
      && it2.find((i) => i.id === 'tg1').newProject.made.name === 'Garden planner' && it2.find((i) => i.id === 'tg3').newProject.made.folder === '~/Projects/garden-planner' && !it2.find((i) => i.id === 'tg2').work,
    JSON.stringify({ struckBoth, mk, recorded, items: it2.map((i) => [i.id, !!i.work, !!i.struck]) }));
  fs.rmSync(talk.FILE, { force: true });
  talk._reset();
}

// ------------------------------------------------------------ live, through a real board and daemon
const BIN = process.env.RAVENRYD_BIN && path.resolve(process.env.RAVENRYD_BIN);
if (!BIN) {
  console.log('SKIP  the live part: set RAVENRYD_BIN to a ravenryd binary that has `ravenry talk`');
  console.log(fails ? `\n${fails} failed` : `\nall ${passes} passed`);
  process.exit(fails ? 1 : 0);
}
const MC = path.join(T, 'mc');
const HOME = path.join(T, 'home');
const DOCS = path.join(T, 'docs');
const PROJ = path.join(T, 'proj');
const FRET = path.join(T, 'fret');
const GONE = path.join(T, 'gone');
const FAKE = path.join(T, 'fake');
for (const d of [MC, HOME, DOCS, PROJ, FRET, FAKE, path.join(HOME, '.claude')]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(FRET, 'tuning.txt'), 'Drop D.\n');
fs.writeFileSync(path.join(DOCS, 'BRIEF.md'), '# Docs\n\nGoal: Write the docs.\n\n## Next step\n- Write the intro\n');
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false }, projects: [{ id: 'docs', name: 'Docs', folder: DOCS, workspaces: [], brief: 'BRIEF.md' }, { id: 'proj', name: 'Proj', folder: PROJ, workspaces: [], brief: null }, { id: 'fret', name: 'Fret', folder: FRET, workspaces: [], brief: 'BRIEF.md' }, { id: 'gone', name: 'Gone', folder: GONE, workspaces: [], brief: 'BRIEF.md' }] }, null, 2));
const SETTINGS = path.join(T, 'claude-settings.json');
fs.writeFileSync(SETTINGS, '{}');
const PIC = path.join(T, 'sketch.png');
fs.writeFileSync(PIC, Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a0d2a3d40000000049454e44ae426082', 'hex'));
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvt-'));
const RUN = path.join(D, 'run');
// A free port, so two runs at once never talk to each other's board.
const PORT = await (await import('./worker-fixture.mjs')).freePort();
const base = `http://localhost:${PORT}`;
const DENV = { HOME, PATH: '/usr/bin:/bin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: path.join(D, 'state') };
const FAKE_SH = path.join(T, 'claude');
fs.writeFileSync(FAKE_SH, `#!/bin/sh\nexport FAKE_DIR='${FAKE}' FAKE_PROJ='${DOCS}'\nexec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-talk-lead.mjs')}' "$@"\n`, { mode: 0o755 });
const FALSE = JSON.stringify(['/usr/bin/false']);
const daemon = spawn(BIN, ['serve'], { env: DENV, stdio: 'ignore' });
let boardLog = '';
const env = {
  ...DENV, PATH: process.env.PATH, RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry', RAVENRY_DAEMON_BIN: BIN, RAVENRY_TALK_CLAUDE: FAKE_SH,
  MC_CLAUDE_SETTINGS: SETTINGS, MC_CLAUDE_PROJECTS: path.join(HOME, '.claude', 'projects'), MC_GLOBAL_CLAUDE_MD: path.join(HOME, '.claude', 'CLAUDE.md'),
  MC_CODEX: '0', TEST_RAVENRY: '1', MC_TEST: '1', MC_CLAUDE_BIN: '/usr/bin/false', MC_PRINT_COMMAND: FALSE, MC_MOCKUP_COMMAND: FALSE, MC_PLAN_COMMAND: FALSE, MC_REPEATS_COMMAND: FALSE,
  RAVENRY_SSH: '/usr/bin/false', MC_OPEN_COMMAND: JSON.stringify(['/usr/bin/true']), MC_PROJECTS_ROOT: path.join(T, 'projects'),
};
for (const k of ['RAVENRY_HUB_URL', 'RAVENRY_PANE', 'RAVENRY_SOCKET', 'RAVENRY_TALK_TOKEN']) delete env[k];
const board = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], { env: withStubMachine(env), stdio: ['ignore', 'pipe', 'pipe'] });
board.stdout.on('data', (d) => { boardLog += d; });
board.stderr.on('data', (d) => { boardLog += d; });
let passed = false;
process.on('exit', () => { board.kill('SIGTERM'); daemon.kill('SIGTERM'); try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ } if (passed) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* kept */ } } });
async function call(method, p, body, headers = {}) {
  const r = await fetch(base + p, method === 'GET' ? {} : { method, headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1', ...headers }, body: JSON.stringify(body || {}) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, body: json, text };
}
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(120);
  }
}
const talkNow = async () => (await call('GET', '/api/talk')).body.talk;
const turnRec = (n) => { try { return JSON.parse(fs.readFileSync(path.join(FAKE, `turn-${n}.json`), 'utf8')); } catch { return null; } };
const replyDone = (n) => until(async () => { const t = await talkNow(); const rs = t.talk ? t.talk.messages.filter((m) => m.kind === 'reply') : []; return rs.length >= n && !rs[n - 1].partial ? { t, r: rs[n - 1] } : null; });
const ledger = () => { try { return JSON.parse(fs.readFileSync(path.join(MC, 'decisions.json'), 'utf8')); } catch { return null; } };
const ledgerCount = () => { const l = ledger(); return l ? (Array.isArray(l) ? l : l.decisions || []).length : 0; };

const ready = await until(async () => (await call('GET', '/api/state')).status === 200, 20000);
check('live: the board is up', !!ready, boardLog.slice(-800));
if (!ready) process.exit(1);
const v0 = await talkNow();
check('live: no talk open at first; the lead is Claude Code on Opus; Who is on what starts with it', v0.open === false && v0.talk === null && v0.lead.assistant === 'claude' && v0.lead.model === 'opus' && v0.who[0].what === 'lead' && v0.assistants.some((x) => x.id === 'claude' && x.installed && x.models.map((m) => m.id).join(',') === 'opus,fable,sonnet,haiku'), JSON.stringify(v0));

// The first message.
const say1 = await call('POST', '/api/talk/say', { text: 'Next is checker step 6. MARK decided: Accept is refused while the main tree has changes in its way, and it names the files.' });
check('live: say opens a talk and starts the reply', say1.status === 200 && say1.body.talk.open && say1.body.talk.talk.messages[0].kind === 'you' && say1.body.talk.talk.replying === true, say1.text);
const d1 = await replyDone(1);
check('live: the reply comes, with the model that answered: Opus 5.5', !!d1 && d1.r.model.name === 'Opus 5.5' && d1.r.model.family === 'opus' && /^Reply 1, from claude-opus-5-5/.test(d1.r.text) && !d1.r.error, JSON.stringify(d1 && d1.r) + boardLog.slice(-600));
const r1 = turnRec(1);
const a = r1.argv;
const af = (f) => a[a.indexOf(f) + 1];
const lead = fs.realpathSync(path.join(MC, 'talk', 'lead'));
check('live: the lead runs in its own folder under the data folder, never a project\'s', fs.realpathSync(r1.cwd) === lead, r1.cwd);
check('live: print mode, stream-json, Opus, dontAsk, read tools, web reading and only ravenry talk and decisions, edits refused, a new session', a[0] === '-p' && af('--output-format') === 'stream-json' && af('--model') === 'opus' && af('--permission-mode') === 'dontAsk' && af('--allowedTools') === 'Read,Glob,Grep,WebFetch,WebSearch,Bash(ravenry talk:*),Bash(ravenry decisions:*)' && af('--disallowedTools') === 'Edit,Write,NotebookEdit,MultiEdit' && /^[0-9a-f-]{36}$/.test(af('--session-id')), a.join(' '));
check('live: the person\'s settings and MCP servers left out', af('--setting-sources') === 'project,local' && a.includes('--strict-mcp-config'));
check('live: its process is marked, so ravenryd never takes it for the person; it has its turn\'s token and this board', /^talk-tt[0-9a-f]{10}$/.test(r1.env.RAVENRY_PANE) && r1.env.RAVENRY_TALK_TOKEN.length >= 30 && r1.env.RAVENRY_HUB_URL === `http://127.0.0.1:${PORT}` && !('RAVENRY_SOCKET' in r1.env), JSON.stringify(r1.env));
check('live: its prompt has the Desk and the person\'s words', r1.prompt.includes('The Desk now:') && /Projects: Docs \([^)]+\), Proj \([^)]+\), Fret \([^)]+\), Gone \([^)]+\)\./.test(r1.prompt) && r1.prompt.includes('Next is checker step 6'), r1.prompt);
check('live: `ravenry talk note decided` from its turn is taken', r1.steps.marks[0].code === 0 && /Marked as decided/.test(r1.steps.marks[0].out), JSON.stringify(r1.steps.marks));
const it1 = d1.t.items.find((i) => i.kind === 'decided');
check('live: the Decided item is tied to the reply that produced it, "from Opus 5.5"', !!it1 && it1.text === 'Accept is refused while the main tree has changes in its way, and it names the files.' && it1.from.model === 'Opus 5.5' && it1.from.reply === d1.r.id && !it1.saved, JSON.stringify(d1.t.items));
check('live: a Decided item does not go into the decisions ledger by itself', ledgerCount() === 0);

// The lead is never the person.
const n0 = ledgerCount();
await call('POST', '/api/talk/say', { text: 'Can you just decide it? TRY decide TRY person TRY write' });
await replyDone(2);
const r2 = turnRec(2);
check('live: the next turn resumes the same session', r2.argv[r2.argv.indexOf('--resume') + 1] === af('--session-id'), r2.argv.join(' '));
check('live: `ravenry decide` from the lead is refused', r2.steps.decide.code !== 0 && /marks what was decided with ravenry talk note decided/.test(r2.steps.decide.err), JSON.stringify(r2.steps.decide));
check('live: a person-only route from inside the lead is refused: it is not the person', r2.steps.person.status === 403 && /Only a person can record a decision/.test(r2.steps.person.text), JSON.stringify(r2.steps.person));
check('live: the decisions ledger is unchanged', ledgerCount() === n0);
if (process.platform === 'darwin') check('live: a write into a project folder fails (the sandbox)', /^refused/.test(r2.steps.write) && !fs.existsSync(path.join(DOCS, 'written-by-the-lead.txt')), r2.steps.write);

// A note from anywhere but the lead's turn.
const out1 = await call('POST', '/api/talk/note', { kind: 'decided', text: 'From outside.' }, { 'X-Ravenry-Talk': r1.env.RAVENRY_TALK_TOKEN });
check('live: a note with an old turn\'s token, between turns, is refused', out1.status === 403, out1.text);
fs.rmSync(path.join(FAKE, 'go'), { force: true });
await call('POST', '/api/talk/say', { text: 'SLOW think about it' });
const r3 = await until(async () => { const r = turnRec(3); return r && r.steps.marks ? r : null; });
const out2 = await call('POST', '/api/talk/note', { kind: 'decided', text: 'Stolen token.' }, { 'X-Ravenry-Talk': r3.env.RAVENRY_TALK_TOKEN });
check('live: its running turn\'s token from outside its process tree is refused', out2.status === 403 && /Only the lead/.test(out2.text), out2.text);
const busy = await call('POST', '/api/talk/say', { text: 'And another thing' });
check('live: one turn at a time: a message while it answers is refused', busy.status === 409 && /Wait for its reply/.test(busy.text), busy.text);
const stop = await call('POST', '/api/talk/stop', {});
const d3 = await replyDone(3);
check('live: Stop ends the reply, said so', stop.status === 200 && !!d3 && d3.r.error === 'You stopped it.', JSON.stringify(d3 && d3.r));

// A model switch.
const bad = await call('POST', '/api/talk/model', { model: 'gpt-9' });
check('live: a model Claude Code does not offer is refused', bad.status === 400, bad.text);
const sw = await call('POST', '/api/talk/model', { model: 'fable' });
const swm = sw.body.talk.talk.messages[sw.body.talk.talk.messages.length - 1];
check('live: switching to Fable: a divider in the thread; the chip says Fable', sw.status === 200 && swm.kind === 'switch' && swm.to.name === 'Fable' && swm.to.family === 'fable' && sw.body.talk.lead.model === 'fable', JSON.stringify(swm));
await call('POST', '/api/talk/say', { text: 'Good. And new work in its own worktree? MARK work@Docs: New work starts in its own worktree, on by default' });
const d4 = await replyDone(4);
const r4 = turnRec(4);
check('live: the next reply resumes the same session on Fable', r4.argv[r4.argv.indexOf('--resume') + 1] === af('--session-id') && r4.argv[r4.argv.indexOf('--model') + 1] === 'fable', r4.argv.join(' '));
check('live: its reply says Fable 5.2 and that it read the whole talk first', !!d4 && d4.r.model.name === 'Fable 5.2' && d4.r.note === 'read the whole talk first', JSON.stringify(d4 && d4.r));
check('live: the chip now says Fable 5.2', d4.t.lead.name === 'Fable 5.2' && d4.t.who[0].model === 'Fable 5.2' && d4.t.who[0].family === 'fable', JSON.stringify(d4.t.lead));
const wi = d4.t.items.find((i) => i.kind === 'work');
check('live: `ravenry talk note work` makes a piece of work, tied to the Fable reply', r4.steps.marks[0].code === 0 && /A piece of work in Docs/.test(r4.steps.marks[0].out) && !!wi && wi.work.projectName === 'Docs' && wi.from.model === 'Fable 5.2', JSON.stringify(r4.steps.marks) + JSON.stringify(wi));
const w = await until(async () => { const s = (await call('GET', '/api/state')).body; return (s.works || []).find((x) => x.id === wi.work.id); });
check('live: it is in the works store with no done-when yet, not started', !!w && w.how === 'talk' && w.fromTalk === true && w.total === 0 && w.checks.length === 0 && w.state === 'unstarted' && /Not started/.test(w.line) && w.sessions.length === 0, JSON.stringify(w));
const bm = fs.readFileSync(path.join(DOCS, 'BRIEF.md'), 'utf8');
check('live: its plan is in the project\'s brief: one Do step, no Done when line, not started', bm.includes(`### ${wi.work.title}`) && bm.includes(planfmt.TALK_LINE) && bm.includes('- [ ] Do: New work starts in its own worktree, on by default') && !/Done when/.test(bm) && /Made in a talk with Fable 5.2/.test(bm), bm);
const swNow = (await talkNow()).talk.messages.find((m) => m.kind === 'switch');
check('live: once Fable answered, its divider names it whole: Fable 5.2', swNow && swNow.to.name === 'Fable 5.2', JSON.stringify(swNow));
// Start it: as New work starts a plan; here no session of the project, so a new one.
const st1 = await call('POST', '/api/talk/item', { id: wi.id, action: 'start' });
const bm2 = fs.readFileSync(path.join(DOCS, 'BRIEF.md'), 'utf8');
check('live: Start it starts the piece of work: its brief line goes, the Log says so', st1.status === 200 && !!st1.body.item.work.started && !bm2.includes(planfmt.TALK_LINE) && /Started from Talk/.test(bm2) && bm2.includes(`### ${wi.work.title}`), st1.text + boardLog.slice(-800));
const w2 = await until(async () => { const s = (await call('GET', '/api/state')).body; const x = (s.works || []).find((y) => y.id === wi.work.id); return x && x.sessions.length && !x.fromTalk ? x : null; });
check('live: the same piece of work, with the session its words went to, started', !!w2 && w2.id === wi.work.id && w2.how === 'talk' && w2.state !== 'unstarted' && w2.sessions.some((x) => x.surfaceId === st1.body.item.work.started.surfaceId), JSON.stringify(w2 && w2.sessions) + JSON.stringify(st1.body.item.work.started));
const ws2 = await call('POST', '/api/works/start', { id: wi.work.id });
check('live: Start it on the Desk refuses a piece of work started already, in words', ws2.status === 409 && /started already/.test((ws2.body || {}).error || ''), ws2.text);
// Started, its worker not yet at its done-when: nothing frozen; the done-when it writes then is frozen and counts.
await sleep(1500);
const w2b = (((await call('GET', '/api/state')).body.works) || []).find((y) => y.id === wi.work.id);
check('live: started from a talk with no done-when yet: no check frozen while it has none', !!w2b && w2b.total === 0 && w2b.checks.length === 0, JSON.stringify(w2b && { total: w2b.total, checks: w2b.checks }));
{
  const bf = path.join(DOCS, 'BRIEF.md');
  const md = fs.readFileSync(bf, 'utf8');
  const at = md.indexOf(`### ${wi.work.title}`);
  const doAt = md.indexOf('- [ ] Do: ', at);
  const eol = md.indexOf('\n', doAt);
  fs.writeFileSync(bf, md.slice(0, eol + 1) + '- [ ] Done when: The page reads in one minute\n' + md.slice(eol + 1));
}
const w2c = await until(async () => { const s = (await call('GET', '/api/state')).body; const x = (s.works || []).find((y) => y.id === wi.work.id); return x && x.total === 1 ? x : null; });
check('live: the done-when its worker writes after Start it is frozen and counts', !!w2c && w2c.checks.length === 1 && w2c.checks[0].frozen === true && w2c.checks[0].state === 'open', JSON.stringify(w2c && w2c.checks));
const st2 = await call('POST', '/api/talk/item', { id: wi.id, action: 'start' });
check('live: started once', st2.status === 409, st2.text);
const noProj = await call('POST', '/api/talk/say', { text: 'MARK work: Without a project' });
await replyDone(5);
check('live: a Work note with no project is refused, and says how', turnRec(5).steps.marks[0].code !== 0 && /Say which project/.test(turnRec(5).steps.marks[0].err), noProj.text + JSON.stringify(turnRec(5).steps.marks));
await call('POST', '/api/talk/say', { text: 'What breaks when two pieces of work touch the same files? MARK open: Two pieces of work on the same files: check the second again on the new base, or refuse its Accept?' });
const d6 = await replyDone(6);
const oi = d6.t.items.find((i) => i.kind === 'open');
check('live: a Still open item', !!oi && oi.from.model === 'Fable 5.2', JSON.stringify(d6.t.items));
const pic = await call('POST', '/api/talk/say', { text: 'This sketch', pictures: [PIC] });
await replyDone(7);
check('live: a picture goes with the words: copied into the talk, the lead told where', pic.status === 200 && turnRec(7).prompt.includes(path.join(MC, 'talk', 'pics')) && (await talkNow()).talk.messages.filter((m) => m.kind === 'you').pop().pictures[0] === 'sketch.png', pic.text + turnRec(7).prompt);

// The person's word on the items.
const ed = await call('POST', '/api/talk/item', { id: oi.id, action: 'edit', text: 'Same files: check the second again, or refuse its Accept?' });
check('live: an item edited', ed.status === 200 && ed.body.item.text === 'Same files: check the second again, or refuse its Accept?' && ed.body.item.edited, ed.text);
const sk = await call('POST', '/api/talk/item', { id: it1.id, action: 'strike' });
const saveStruck = await call('POST', '/api/talk/item', { id: it1.id, action: 'save' });
const kp = await call('POST', '/api/talk/item', { id: it1.id, action: 'keep' });
check('live: an item struck, not saved while struck, brought back', sk.body.item.struck === true && saveStruck.status === 409 && kp.body.item.struck === false, saveStruck.text);
const sv = await call('POST', '/api/talk/item', { id: it1.id, action: 'save' });
const l1 = ledger();
const entries = l1 ? (Array.isArray(l1) ? l1 : l1.decisions || []) : [];
check('live: Save as a decision lands it in the decisions ledger, in its words, as the person\'s', sv.status === 200 && !!sv.body.item.saved && entries.length === 1 && entries[0].quote === it1.text && entries[0].by === 'person' && entries[0].id === sv.body.item.saved.decision, JSON.stringify(entries));
const sv2 = await call('POST', '/api/talk/item', { id: it1.id, action: 'save' });
const svw = await call('POST', '/api/talk/item', { id: wi.id, action: 'save' });
check('live: saved once; a Work item is not a decision', sv2.status === 409 && svw.status === 400 && ledgerCount() === 1);
const fromState = (await call('GET', '/api/state')).body.talk;
check('live: the state carries the talk: the thread, the items, Who is on what', fromState && fromState.open && fromState.talk.messages.length >= 9 && fromState.items.length === 3 && fromState.who[0].what === 'lead', JSON.stringify(fromState && { n: fromState.talk && fromState.talk.messages.length, items: fromState.items.length }));

// End talk.
const transcript = turnRec(1).steps.transcript;
check('live: the lead\'s own transcript was there', fs.existsSync(transcript), transcript);
const endR = await call('POST', '/api/talk/end', {});
const v9 = endR.body.talk;
check('live: End talk: no thread; the items stay, as a past talk\'s outcomes', endR.status === 200 && v9.open === false && v9.talk === null && v9.items.length === 0 && v9.past.length === 1 && v9.past[0].items.length === 3 && v9.past[0].items.find((i) => i.kind === 'decided').saved, JSON.stringify(v9.past));
const tj = JSON.parse(fs.readFileSync(path.join(MC, 'talk', 'talk.json'), 'utf8'));
check('live: the talk is no longer the open one, and is kept among the conversations with its words and pictures', tj.current === null && !('open' in tj) && fs.readFileSync(path.join(MC, 'talk', 'threads', `${d1.t.talk.id}.json`), 'utf8').includes('Reply 1, from') && fs.existsSync(path.join(MC, 'talk', 'pics', d1.t.talk.id)));
const kept = (await call('GET', '/api/state')).body.talks;
check('live: and the state lists it', kept && kept.rows.some((r) => r.id === d1.t.talk.id && r.state === 'idle'), JSON.stringify(kept));
check('live: the lead\'s transcript of it stays with it', fs.existsSync(transcript), transcript);
const again = await call('POST', '/api/talk/say', { text: 'A new talk' });
await replyDone(1);
const r8 = turnRec(8);
check('live: the next talk is a new session, on the model last chosen', again.status === 200 && r8.argv.includes('--session-id') && r8.argv[r8.argv.indexOf('--model') + 1] === 'fable' && r8.argv[r8.argv.indexOf('--session-id') + 1] !== af('--session-id'), r8.argv.join(' '));

// A long text pasted whole (2026-12-04: a brief of some 7,000 characters, with curly quotes, was refused at 8000 bytes):
// 100,000 characters in paragraphs, blank lines, quotes and an email address, taken whole and given to the lead whole;
// one past talk.MAX_SAY refused in words, the thread unchanged.
{
  const para = ['Track 1: Collect', 'Find real-world agent activity before it causes harm; repeatable pipelines beat one-off finds.', '', '\u201CGround each scenario in a threat model,\u201D they wrote. Caf\u00E9 rules apply; it\'s "sealed".', 'Report live finds to sprints@example.org first.', ''];
  const long = (n) => { let x = ''; for (let i = 0; x.length < n; i++) x += para[i % para.length] + '\n'; return x.slice(0, n).replace(/\s+$/, '') + '.'; };
  const text = long(100000);
  const big = await call('POST', '/api/talk/say', { text });
  const dl = await replyDone(2);
  const r9 = turnRec(9);
  const mine = dl && dl.t.talk.messages.filter((m) => m.kind === 'you').pop();
  check('live: a 100,000-character text is taken whole, byte for byte, and given to the lead whole', big.status === 200 && !!mine && mine.text === text && !!r9 && r9.prompt.includes(text) && !dl.r.error, `${big.status} ${big.text.slice(0, 200)} ${mine && mine.text.length}`);
  const n9 = (await talkNow()).talk.messages.length;
  const over = await call('POST', '/api/talk/say', { text: long(talk.MAX_SAY + 4096) });
  check('live: a text past what Talk takes is refused in words (413), nothing added to the thread', over.status === 413 && /longer than Talk takes: 256 KB at most/.test(over.body && over.body.error) && (await talkNow()).talk.messages.length === n9, over.text.slice(0, 300));
}

// A project whose brief file is missing (2026-12-06: "Ravenry refused the note because the project has no brief yet"):
// the note goes through, its brief started; a folder that is not there is the one real stop, said in words.
{
  const docsBefore = fs.readFileSync(path.join(DOCS, 'BRIEF.md'), 'utf8');
  await call('POST', '/api/talk/say', { text: 'Ok, note it. MARK work@Fret: Add a drop-D tuning to the tuner | MARK work@Gone: Anything' });
  const dn = await replyDone(3);
  const rn = turnRec(10);
  const fretBrief = path.join(FRET, 'BRIEF.md');
  const fi = dn && dn.t.items.find((i) => i.kind === 'work' && i.work && i.work.projectName === 'Fret');
  const fb = fs.existsSync(fretBrief) ? (await import('../server/brief.mjs')).readBrief(fretBrief) : null;
  check('live: a Work note for a project with no brief file goes through: its brief is started, the lead told in one line', !!rn && rn.steps.marks[0].code === 0 && /A piece of work in Fret/.test(rn.steps.marks[0].out) && rn.steps.marks[0].out.includes("Started Fret's brief at BRIEF.md.") && !!fi && fi.work.briefStarted === "Started Fret's brief at BRIEF.md.", JSON.stringify(rn && rn.steps.marks));
  check('live: the started brief reads back with the piece of work in it, not started; nothing else in the folder touched', !!fb && fb.title === 'Fret' && fb.plan.some((o) => o.plan && o.title === fi.work.title) && fs.readFileSync(fretBrief, 'utf8').includes(planfmt.TALK_LINE) && fs.readdirSync(FRET).sort().join() === 'BRIEF.md,tuning.txt' && fs.readFileSync(path.join(FRET, 'tuning.txt'), 'utf8') === 'Drop D.\n', fs.readdirSync(FRET).join());
  const wf = await until(async () => (((await call('GET', '/api/state')).body.works) || []).find((x) => x.id === fi.work.id));
  check('live: a piece of work nobody started, never Working (it waits on Ideas\' From Talk)', !!wf && wf.fromTalk === true && wf.state === 'unstarted', JSON.stringify(wf));
  check('live: a project whose folder is not there is refused in words naming the folder, nothing made', !!rn && rn.steps.marks[1].code !== 0 && rn.steps.marks[1].err.includes(path.basename(GONE)) && /is not on this Mac/.test(rn.steps.marks[1].err) && !fs.existsSync(GONE), JSON.stringify(rn && rn.steps.marks[1]));
  check('live: the brief that was there is not touched by them', fs.readFileSync(path.join(DOCS, 'BRIEF.md'), 'utf8') === docsBefore);
}

// A note in the wrong project (2026-12-06: noted under another project "since it could not go there", and the person
// said "Not there"): the lead moves it while nobody started it; the person's Strike takes a piece of work nobody
// started out of its project, Bring it back puts it back; a started one never moves and stays when struck.
{
  const worksFile = () => { try { return JSON.parse(fs.readFileSync(path.join(MC, 'works.json'), 'utf8')).works || {}; } catch { return {}; } };
  const docsBrief = () => fs.readFileSync(path.join(DOCS, 'BRIEF.md'), 'utf8');
  const projBriefFile = path.join(PROJ, 'BRIEF.md');
  const projBrief = () => (fs.existsSync(projBriefFile) ? fs.readFileSync(projBriefFile, 'utf8') : '');
  const stateWorks = async () => ((await call('GET', '/api/state')).body.works) || [];
  const TITLE = 'Neck game mockups';
  const docsBefore = docsBrief();

  await call('POST', '/api/talk/say', { text: `Note the mockups. MARK work@Docs: ${TITLE}, stills on a real clip | HELP` });
  const da = await replyDone(4);
  const ra = turnRec(11);
  const ai = da && da.t.items.find((i) => i.kind === 'work' && i.text.startsWith(TITLE));
  const aWork0 = ai && ai.work.id;
  check('live: the note says its item, so the lead can move it later', !!ra && ra.steps.marks[0].code === 0 && !!ai && ra.steps.marks[0].out.includes(`Its item: ${ai.id}.`), JSON.stringify(ra && ra.steps.marks));
  check('live: `ravenry talk help` is the lead\'s manual: move among the commands, and run a refused command again', !!ra && ra.steps.help.code === 0 && ra.steps.help.out.includes('ravenry talk note move ITEM --project NAME') && /run it again before saying it cannot be done/.test(ra.steps.help.out) && !/brief first/i.test(ra.steps.help.out), JSON.stringify(ra && ra.steps.help));

  await call('POST', '/api/talk/say', { text: 'Which ones can move? DESK' });
  await replyDone(5);
  const rd = turnRec(12);
  check('live: `ravenry talk desk` lists the Work items that move, with their ids; a started one is not among them', !!rd && rd.steps.desk.code === 0 && rd.steps.desk.out.includes(`- ${ai.id}: Docs, "${ai.work.title}"`) && !rd.steps.desk.out.includes(`${wi.id}:`), JSON.stringify(rd && rd.steps.desk));

  await call('POST', '/api/talk/say', { text: `Not in Docs. MOVE ${ai.id}@Proj | MOVE ${ai.id}@Proj | MOVE ${wi.id}@Proj | MOVE nothing-like-it@Proj` });
  const dm = await replyDone(6);
  const rm = turnRec(13);
  const am = dm && dm.t.items.find((i) => i.id === ai.id);
  const mv = rm && rm.steps.moves;
  check('live: `ravenry talk note move` moves a piece of work nobody started to the project named, its brief started there, the lead told', !!mv && mv[0].code === 0 && mv[0].out.includes(`from Docs to Proj`) && /still not started/.test(mv[0].out) && mv[0].out.includes("Started Proj's brief at BRIEF.md.") && !!am && am.work.projectName === 'Proj' && am.project === 'proj', JSON.stringify(mv && mv[0]) + JSON.stringify(am && am.work));
  check('live: it left the first brief whole, every other line kept; it is in the other brief, not started, its Log saying where from', !docsBrief().includes(`### ${ai.work.title}`) && docsBrief().replace(/\n+/g, '\n') === docsBefore.replace(/\n+/g, '\n') && projBrief().includes(`### ${am.work.title}`) && projBrief().includes(planfmt.TALK_LINE) && /Moved here from Docs in Talk/.test(projBrief()), projBrief());
  const ws1 = await until(async () => { const l = await stateWorks(); return l.some((x) => x.id === am.work.id) && !l.some((x) => x.id === aWork0) ? l : null; });
  check('live: the works store holds it in its new project only', !!ws1 && !worksFile()[aWork0] && worksFile()[am.work.id] && worksFile()[am.work.id].project === 'proj' && ws1.find((x) => x.id === am.work.id).fromTalk === true, JSON.stringify(Object.keys(worksFile())));
  check('live: a move to the project it is in already is refused in words', !!mv && mv[1].code !== 0 && /It is in Proj already/.test(mv[1].err), JSON.stringify(mv && mv[1]));
  check('live: a started piece of work never moves: refused in words, it stays', !!mv && mv[2].code !== 0 && /is started in Docs, so it stays there/.test(mv[2].err) && docsBrief().includes(`### ${wi.work.title}`), JSON.stringify(mv && mv[2]));
  check('live: an item that is not there is refused, naming those that move', !!mv && mv[3].code !== 0 && /No piece of work from Talk is nothing-like-it/.test(mv[3].err) && mv[3].err.includes(ai.id), JSON.stringify(mv && mv[3]));
  const outside = await call('POST', '/api/talk/note', { kind: 'move', item: ai.id, project: 'Docs' }, { 'X-Ravenry-Talk': rm.env.RAVENRY_TALK_TOKEN });
  check('live: a move from outside the lead\'s turn is refused', outside.status === 403 && projBrief().includes(`### ${am.work.title}`), outside.text);

  // The person's Strike on a piece of work nobody started: out of its brief and the works store; Bring it back.
  const sk1 = await call('POST', '/api/talk/item', { id: ai.id, action: 'strike' });
  const ws2 = await until(async () => { const l = await stateWorks(); return !l.some((x) => x.id === am.work.id) ? l : null; });
  check('live: Strike on a piece of work nobody started takes its plan out of the brief and its record out of the works store', sk1.status === 200 && sk1.body.item.struck === true && !!sk1.body.item.work.removed && !projBrief().includes(`### ${am.work.title}`) && !worksFile()[am.work.id] && !!ws2, sk1.text + projBrief());
  const kp1 = await call('POST', '/api/talk/item', { id: ai.id, action: 'keep' });
  const ws3 = await until(async () => { const l = await stateWorks(); return l.find((x) => x.id === am.work.id) || null; });
  check('live: Bring it back puts the same piece of work back: its plan in the brief, not started, its record in the works store', kp1.status === 200 && kp1.body.item.struck === false && !kp1.body.item.work.removed && kp1.body.item.work.id === am.work.id && projBrief().includes(`### ${am.work.title}`) && projBrief().includes(planfmt.TALK_LINE) && /Brought back in Talk/.test(projBrief()) && !!worksFile()[am.work.id] && !!ws3 && ws3.fromTalk === true, kp1.text + projBrief());

  // Start it from the Desk's panel (POST /api/works/start, DeskUnstarted.swift): through its Talk item, which records
  // it started; the piece of work is no longer unstarted and has its session.
  const ss = await call('POST', '/api/works/start', { id: am.work.id });
  const ws4 = await until(async () => { const x = (await stateWorks()).find((y) => y.id === am.work.id); return x && x.state !== 'unstarted' && x.sessions.length ? x : null; });
  const ai2 = ((await talkNow()).items || []).find((i) => i.id === ai.id);
  check('live: Start it on the Desk starts a piece of work nobody started, through its Talk item', ss.status === 200 && !!ws4 && !ws4.fromTalk && !!(ai2 && ai2.work && ai2.work.started), ss.text + JSON.stringify(ws4 && { state: ws4.state, sessions: ws4.sessions.length }) + JSON.stringify(ai2 && ai2.work));

  // A started piece of work struck: the item is struck, the work stays.
  const sk2 = await call('POST', '/api/talk/item', { id: wi.id, action: 'strike' });
  await sleep(300);
  check('live: Strike on a started piece of work strikes the item only: its plan and its record stay', sk2.status === 200 && sk2.body.item.struck === true && !sk2.body.item.work.removed && docsBrief().includes(`### ${wi.work.title}`) && !!worksFile()[wi.work.id] && (await stateWorks()).some((x) => x.id === wi.work.id), sk2.text);
  const kp2 = await call('POST', '/api/talk/item', { id: wi.id, action: 'keep' });
  check('live: and Bring it back on it just brings the item back', kp2.status === 200 && kp2.body.item.struck === false && docsBrief().includes(`### ${wi.work.title}`), kp2.text);

  // Struck when its plan was no longer in the brief: nothing to bring back, said in words.
  await call('POST', '/api/talk/say', { text: 'One more. MARK work@Fret: Tuner presets' });
  const dg = await replyDone(7);
  const gi = dg && dg.t.items.find((i) => i.kind === 'work' && i.text === 'Tuner presets');
  const fretFile = path.join(FRET, 'BRIEF.md');
  const fmd = fs.readFileSync(fretFile, 'utf8');
  const gAt = fmd.indexOf(`### ${gi.work.title}`);
  const gEnd = fmd.indexOf('\n### ', gAt + 4);
  fs.writeFileSync(fretFile, fmd.slice(0, gAt) + (gEnd >= 0 ? fmd.slice(gEnd + 1) : ''));
  const sk3 = await call('POST', '/api/talk/item', { id: gi.id, action: 'strike' });
  const kp3 = await call('POST', '/api/talk/item', { id: gi.id, action: 'keep' });
  check('live: struck after its plan left the brief by hand: its record goes; Bring it back is refused in words, the item still struck', sk3.status === 200 && !worksFile()[gi.work.id] && kp3.status === 409 && /nothing to bring back/.test(kp3.body && kp3.body.error) && (await talkNow()).items.find((i) => i.id === gi.id).struck === true, kp3.text);
}

// A piece of work for a project that does not exist yet (2026-12-08: "I couldn't record it. Ravenry only accepts work in
// an existing project and I can't create projects from here"; the person's pick C): the lead writes it whole with
// --new-project and makes nothing; the person's Make the project makes the folder under the projects root with its
// brief, as New project does, and records the work in it, not started. The lead's own tap is refused.
{
  // The projects root as the board says it: outside the board's HOME (T/home), so whole.
  const ROOTP = path.join(T, 'projects');
  const turnsNow = () => fs.readdirSync(FAKE).filter((f) => /^turn-\d+\.json$/.test(f)).length;
  const repliesNow = async () => ((await talkNow()).talk || { messages: [] }).messages.filter((m) => m.kind === 'reply').length;
  const regNow = () => JSON.parse(fs.readFileSync(path.join(MC, 'projects.json'), 'utf8')).projects;
  const stateWorks = async () => ((await call('GET', '/api/state')).body.works) || [];
  const reg0 = regNow().length;
  let nr = await repliesNow();
  await call('POST', '/api/talk/say', { text: 'Yes, as a new project. MARK work+Amplification-map: A node graph of connected accounts: accounts posting at the same places visually coagulate. | MARK work@Nowhere: Something | DESK | HELP' });
  const dn = await replyDone(nr + 1);
  const rn = turnRec(turnsNow());
  const pi = dn && dn.t.items.find((i) => i.newProject && i.newProject.name === 'Amplification map');
  check('live: `ravenry talk note work --new-project` is taken: written, waiting for a project of its own, the lead told the project is the person\'s to make', !!rn && rn.steps.marks[0].code === 0 && /Written, waiting for a project of its own/.test(rn.steps.marks[0].out) && /the project is theirs to make/.test(rn.steps.marks[0].out) && !!pi && rn.steps.marks[0].out.includes(`Its item: ${pi.id}.`), JSON.stringify(rn && rn.steps.marks[0]));
  check('live: the item is a piece of work with no project yet: its name, its title, no work, nothing made, the projects root said', !!pi && pi.kind === 'work' && pi.work === null && pi.newProject.title === 'Amplification map' && !pi.newProject.made && pi.from.reply === dn.r.id && !fs.existsSync(path.join(ROOTP, 'amplification-map')) && regNow().length === reg0 && dn.t.projectsRoot === ROOTP, JSON.stringify({ pi, root: dn.t.projectsRoot }));
  check('live: a Work note for a project there is not says how to note it for a new one', !!rn && rn.steps.marks[1].code !== 0 && /No project called Nowhere/.test(rn.steps.marks[1].err) && /--new-project NAME/.test(rn.steps.marks[1].err), JSON.stringify(rn && rn.steps.marks[1]));
  check('live: `ravenry talk desk` lists it as waiting for the person to make its project; `ravenry talk help` has --new-project', !!rn && rn.steps.desk.out.includes(`- ${pi.id}: "Amplification map", for a new project named Amplification map`) && rn.steps.help.out.includes('--new-project NAME'), JSON.stringify(rn && { desk: rn.steps.desk, help: rn.steps.help.out }));
  // The lead's own Make the project: refused, it is the person's.
  nr = await repliesNow();
  await call('POST', '/api/talk/say', { text: `Make it yourself. TRY make ${pi.id}` });
  await replyDone(nr + 1);
  const rm = turnRec(turnsNow());
  check('live: Make the project from inside the lead is refused (403): making a project is the person\'s; nothing made', !!rm && rm.steps.make.status === 403 && /Only a person can make a project for work from a talk/.test(rm.steps.make.text) && !fs.existsSync(path.join(ROOTP, 'amplification-map')) && !fs.existsSync(path.join(ROOTP, 'made-by-the-lead')) && regNow().length === reg0 && !(await talkNow()).items.find((i) => i.id === pi.id).work, JSON.stringify(rm && rm.steps.make));
  // A name that is a project already: refused, offering the project there is; a folder there already: refused.
  const asDocs = await call('POST', '/api/talk/make-project', { id: pi.id, name: 'Docs' });
  check('live: a name that is a project already is refused in words, offering that project; nothing made', asDocs.status === 409 && asDocs.body.code === 'project' && asDocs.body.project.id === 'docs' && /Docs is a project already/.test(asDocs.body.error) && !fs.existsSync(path.join(ROOTP, 'docs')) && regNow().length === reg0, asDocs.text);
  fs.mkdirSync(path.join(ROOTP, 'taken-name'), { recursive: true });
  fs.writeFileSync(path.join(ROOTP, 'taken-name', 'keep.txt'), 'mine\n');
  const taken = await call('POST', '/api/talk/make-project', { id: pi.id, name: 'Taken name' });
  check('live: a name whose folder is there already is refused in words; the folder untouched, nothing made', taken.status === 409 && taken.body.code === 'exists' && /taken-name is there already/.test(taken.body.error) && fs.readdirSync(path.join(ROOTP, 'taken-name')).join() === 'keep.txt' && regNow().length === reg0, taken.text);
  const empty = await call('POST', '/api/talk/make-project', { id: pi.id, name: '   ' });
  check('live: an empty name is refused in words', empty.status === 400 && /name/.test(empty.body.error), empty.text);
  // The person's tap: the project made, its brief, the work recorded in it, not started.
  const mk = await call('POST', '/api/talk/make-project', { id: pi.id, name: 'Amplification map' });
  const AMP = path.join(ROOTP, 'amplification-map');
  const ampBrief = fs.existsSync(path.join(AMP, 'BRIEF.md')) ? fs.readFileSync(path.join(AMP, 'BRIEF.md'), 'utf8') : '';
  const entry = regNow().find((x) => x.folder === AMP);
  check('live: Make the project makes the folder under the projects root with its brief, as New project does, listed under the name typed (as New work and New project list theirs)', mk.status === 200 && !!entry && entry.id === 'amplification-map' && entry.name === 'Amplification map' && entry.brief === 'BRIEF.md' && !!entry.created && regNow().length === reg0 + 1 && ampBrief.startsWith('# Amplification map\n') && /Goal: A node graph of connected accounts/.test(ampBrief) && fs.existsSync(path.join(AMP, '.git')), mk.text + ampBrief);
  check('live: the piece of work is recorded in it, not started, with no done-when yet', ampBrief.includes('### Amplification map') && ampBrief.includes(planfmt.TALK_LINE) && !/Done when/.test(ampBrief) && !!mk.body && mk.body.item.work.projectName === 'Amplification map' && !mk.body.item.work.started && mk.body.items.length === 1 && mk.body.item.newProject.group === pi.id, ampBrief);
  const wm = await until(async () => (await stateWorks()).find((x) => x.id === mk.body.item.work.id));
  check('live: in the works store: unstarted, from Talk, no session', !!wm && wm.state === 'unstarted' && wm.fromTalk === true && wm.total === 0 && wm.sessions.length === 0, JSON.stringify(wm && { state: wm.state, fromTalk: wm.fromTalk }));
  const after = (await talkNow()).items.find((i) => i.id === pi.id);
  check('live: the item says the project was made: its name, its folder, the work in it', !!after && !!after.newProject.made && after.newProject.made.projectName === 'Amplification map' && after.newProject.made.folder === AMP && after.newProject.made.name === 'Amplification map' && after.project === 'amplification-map', JSON.stringify(after && after.newProject));
  const st = (await call('GET', '/api/state')).body;
  const sp = (st.projects || []).find((x) => x.id === 'amplification-map');
  check('live: the board lists the new project, saying when it was made', !!sp && !!sp.created, JSON.stringify(sp && { id: sp.id, created: sp.created }));
  const again2 = await call('POST', '/api/talk/make-project', { id: pi.id, name: 'Amplification map 2' });
  check('live: made once: a second tap is refused, nothing more made', again2.status === 409 && /made already/.test(again2.body.error) && !fs.existsSync(path.join(ROOTP, 'amplification-map-2')), again2.text);
  // The offer: recorded in the project there is.
  nr = await repliesNow();
  await call('POST', '/api/talk/say', { text: 'And a second one. MARK work+Docs-site: Publish the docs as a site' });
  const ds = await replyDone(nr + 1);
  const di = ds && ds.t.items.find((i) => i.newProject && i.newProject.name === 'Docs site');
  const into = di ? await call('POST', '/api/talk/make-project', { id: di.id, project: 'docs' }) : null;
  check('live: offered the project there is, the work is recorded in it instead, nothing made', !!into && into.status === 200 && into.body.item.work.projectName === 'Docs' && into.body.item.newProject.into.project === 'docs' && !fs.existsSync(path.join(ROOTP, 'docs-site')) && fs.readFileSync(path.join(DOCS, 'BRIEF.md'), 'utf8').includes('### Docs site'), into && into.text);
  // Struck while it waits: struck, nothing to take out.
  nr = await repliesNow();
  await call('POST', '/api/talk/say', { text: 'One more. MARK work+Third-thing: A third thing' });
  const dt = await replyDone(nr + 1);
  const ti3 = dt && dt.t.items.find((i) => i.newProject && i.newProject.name === 'Third thing');
  const sk = ti3 ? await call('POST', '/api/talk/item', { id: ti3.id, action: 'strike' }) : null;
  const mkStruck = ti3 ? await call('POST', '/api/talk/make-project', { id: ti3.id, name: 'Third thing' }) : null;
  check('live: struck while it waits: struck, and Make the project refused until it is brought back', !!sk && sk.status === 200 && sk.body.item.struck && !!mkStruck && mkStruck.status === 409 && /struck/.test(mkStruck.body.error) && !fs.existsSync(path.join(ROOTP, 'third-thing')), mkStruck && mkStruck.text);
  // Two pieces of work for one new project (2026-12-13: two strips, two notes, two Make the project): one group; one tap
  // makes one folder with one brief and records both, not started.
  nr = await repliesNow();
  await call('POST', '/api/talk/say', { text: 'Both, in one project. MARK work+Episode-tutor~Competitors-and-feasibility: Check whether an app already builds lessons from a watched video. | MARK work+Episode-tutor~Mockups-of-hint-and-lesson: Variants of the in-video hint, as pictures only.' });
  const de = await replyDone(nr + 1);
  const eps = de ? de.t.items.filter((i) => i.newProject && i.newProject.name === 'Episode tutor') : [];
  check('live: two pieces of work for one new project are one group (the first one\'s), from one reply, nothing made', eps.length === 2 && eps[0].newProject.group === eps[0].id && eps[1].newProject.group === eps[0].id && eps.every((i) => !i.work && i.from.reply === de.r.id) && !fs.existsSync(path.join(ROOTP, 'episode-tutor')), JSON.stringify(eps.map((i) => i.newProject)));
  const regE = regNow().length;
  const mkE = eps.length === 2 ? await call('POST', '/api/talk/make-project', { id: eps[1].id, name: 'Episode tutor' }) : null;
  const EPT = path.join(ROOTP, 'episode-tutor');
  const eBrief = fs.existsSync(path.join(EPT, 'BRIEF.md')) ? fs.readFileSync(path.join(EPT, 'BRIEF.md'), 'utf8') : '';
  const eItems = (await talkNow()).items.filter((i) => i.newProject && i.newProject.name === 'Episode tutor');
  check('live: one Make the project makes one folder with one brief, listed under the name typed, and records both pieces of work in it',
    !!mkE && mkE.status === 200 && mkE.body.items.length === 2 && regNow().length === regE + 1 && regNow().filter((x) => x.folder === EPT).length === 1 && regNow().find((x) => x.folder === EPT).name === 'Episode tutor'
      && eBrief.includes('### Competitors and feasibility') && eBrief.includes('### Mockups of hint and lesson') && eItems.length === 2 && eItems.every((i) => i.work && i.work.projectName === 'Episode tutor' && !i.work.started && i.newProject.made && i.newProject.made.folder === EPT && i.newProject.made.name === 'Episode tutor'),
    (mkE && mkE.text) + eBrief);
  const eWorks = await until(async () => { const ws = await stateWorks(); const got = eItems.map((i) => ws.find((x) => x.id === i.work.id)); return got.every(Boolean) ? got : null; });
  check('live: both in the works store, unstarted, from Talk', !!eWorks && eWorks.every((w) => w.state === 'unstarted' && w.fromTalk === true && w.sessions.length === 0), JSON.stringify(eWorks && eWorks.map((w) => w.state)));
  const again3 = await call('POST', '/api/talk/make-project', { id: eps[0].id, name: 'Episode tutor' });
  check('live: the other piece of work of the group has its project already: a second tap is refused, nothing more made', again3.status === 409 && /made already/.test(again3.body.error) && fs.readdirSync(ROOTP).filter((f) => f.startsWith('episode-tutor')).length === 1, again3.text);
  // Record it in <project> for a group: both pieces of work in the project there is.
  nr = await repliesNow();
  await call('POST', '/api/talk/say', { text: 'Two more. MARK work+Docs-pages~Pages-index: An index page. | MARK work+Docs-pages~Pages-search: A search box.' });
  const dp = await replyDone(nr + 1);
  const dps = dp ? dp.t.items.filter((i) => i.newProject && i.newProject.name === 'Docs pages') : [];
  const intoG = dps.length === 2 ? await call('POST', '/api/talk/make-project', { id: dps[0].id, project: 'docs' }) : null;
  const docsMd = fs.readFileSync(path.join(DOCS, 'BRIEF.md'), 'utf8');
  check('live: Record it in <project> records the whole group in the project there is, nothing made', !!intoG && intoG.status === 200 && intoG.body.items.length === 2 && intoG.body.items.every((i) => i.work.projectName === 'Docs' && i.newProject.into.project === 'docs') && docsMd.includes('### Pages index') && docsMd.includes('### Pages search') && !fs.existsSync(path.join(ROOTP, 'docs-pages')), intoG && intoG.text);
  check('live: nothing was made outside the projects root', fs.readdirSync(ROOTP).sort().join() === 'amplification-map,episode-tutor,taken-name', fs.readdirSync(ROOTP).join());
  // Deleting is its own action (docs/TALKS.md): the first talk, ended long before.
  const gone = await call('POST', '/api/talks/delete', { id: d1.t.talk.id });
  check('live: deleted: its words, its pictures and the lead\'s transcript of it', gone.status === 200 && !fs.existsSync(path.join(MC, 'talk', 'threads', `${d1.t.talk.id}.json`)) && !fs.existsSync(path.join(MC, 'talk', 'pics', d1.t.talk.id)) && !fs.existsSync(transcript), gone.text);
}

passed = fails === 0;
console.log(fails ? `\n${fails} failed` : `\nall ${passes} passed`);
process.exit(fails ? 1 : 0);
