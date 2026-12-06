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
//   carries it all.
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
check('Claude Code: read tools and only ravenry talk and decisions, the edit tools refused, the person\'s settings left out', at1('--allowedTools') === 'Read,Glob,Grep,Bash(ravenry talk:*),Bash(ravenry decisions:*)' && at1('--disallowedTools') === 'Edit,Write,NotebookEdit,MultiEdit' && a1.includes('--strict-mcp-config') && at1('--setting-sources') === 'project,local' && at1('--append-system-prompt') === 'SYS');
const c2 = runners.commandOf('claude', { bin: '/bin/claude', dir: '/d/lead', model: 'fable', session: 'u-1', system: 'SYS' });
check('Claude Code: the next turn resumes the same session, on the model asked', c2.argv[c2.argv.indexOf('--resume') + 1] === 'u-1' && c2.argv[c2.argv.indexOf('--model') + 1] === 'fable' && !c2.argv.includes('--session-id') && c2.sandbox === 'ravenry');
check('Claude Code: its transcript is where Claude Code keeps it', c1.transcript('u-1').endsWith(path.join('.claude', 'projects', '-d-lead', 'u-1.jsonl')), c1.transcript('u-1'));
const cx = runners.commandOf('codex', { bin: '/bin/codex', dir: '/d/lead', model: null, session: null, system: 'SYS' });
const cxr = runners.commandOf('codex', { bin: '/bin/codex', dir: '/d/lead', model: null, session: 'th-1', system: 'SYS' });
check('Codex: exec --json in its own sandbox, its folder the only writable root, the network on; then exec resume', cx.argv.slice(1, 3).join(' ') === 'exec --json' && cx.argv.includes('sandbox_mode="workspace-write"') && cx.argv.includes('sandbox_workspace_write.writable_roots=["/d/lead"]') && cx.argv.includes('sandbox_workspace_write.network_access=true') && cx.argv.includes('--ignore-user-config') && cx.sandbox === 'own' && cxr.argv.slice(1, 3).join(' ') === 'exec resume' && cxr.argv[cxr.argv.length - 2] === 'th-1', cxr.argv.join(' '));
const co = runners.commandOf('opencode', { bin: '/bin/opencode', dir: '/d/lead', model: 'x/y', session: 's-1', system: 'SYS' });
check('OpenCode: run --format json, edit denied, the session resumed, the prompt as its last word', co.argv.includes('--format') && co.argv[co.argv.indexOf('--session') + 1] === 's-1' && JSON.parse(co.env.OPENCODE_CONFIG_CONTENT).permission.edit === 'deny' && co.promptArg);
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
const PORT = 4798;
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
  RAVENRY_SSH: '/usr/bin/false', MC_OPEN_COMMAND: JSON.stringify(['/usr/bin/true']),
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
check('live: print mode, stream-json, Opus, dontAsk, read tools and only ravenry talk and decisions, edits refused, a new session', a[0] === '-p' && af('--output-format') === 'stream-json' && af('--model') === 'opus' && af('--permission-mode') === 'dontAsk' && af('--allowedTools') === 'Read,Glob,Grep,Bash(ravenry talk:*),Bash(ravenry decisions:*)' && af('--disallowedTools') === 'Edit,Write,NotebookEdit,MultiEdit' && /^[0-9a-f-]{36}$/.test(af('--session-id')), a.join(' '));
check('live: the person\'s settings and MCP servers left out', af('--setting-sources') === 'project,local' && a.includes('--strict-mcp-config'));
check('live: its process is marked, so ravenryd never takes it for the person; it has its turn\'s token and this board', /^talk-tt[0-9a-f]{10}$/.test(r1.env.RAVENRY_PANE) && r1.env.RAVENRY_TALK_TOKEN.length >= 30 && r1.env.RAVENRY_HUB_URL === `http://127.0.0.1:${PORT}` && !('RAVENRY_SOCKET' in r1.env), JSON.stringify(r1.env));
check('live: its prompt has the Desk and the person\'s words', r1.prompt.includes('The Desk now:') && r1.prompt.includes('Projects: Docs, Proj, Fret, Gone.') && r1.prompt.includes('Next is checker step 6'), r1.prompt);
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
check('live: it is in the works store with no done-when yet, not started', !!w && w.how === 'talk' && w.fromTalk === true && w.total === 0 && w.checks.length === 0 && w.state === 'moving' && /Not started/.test(w.line) && w.sessions.length === 0, JSON.stringify(w));
const bm = fs.readFileSync(path.join(DOCS, 'BRIEF.md'), 'utf8');
check('live: its plan is in the project\'s brief: one Do step, no Done when line, not started', bm.includes(`### ${wi.work.title}`) && bm.includes(planfmt.TALK_LINE) && bm.includes('- [ ] Do: New work starts in its own worktree, on by default') && !/Done when/.test(bm) && /Made in a talk with Fable 5.2/.test(bm), bm);
const swNow = (await talkNow()).talk.messages.find((m) => m.kind === 'switch');
check('live: once Fable answered, its divider names it whole: Fable 5.2', swNow && swNow.to.name === 'Fable 5.2', JSON.stringify(swNow));
// Start it: as New work starts a plan; here no session of the project, so a new one.
const st1 = await call('POST', '/api/talk/item', { id: wi.id, action: 'start' });
const bm2 = fs.readFileSync(path.join(DOCS, 'BRIEF.md'), 'utf8');
check('live: Start it starts the piece of work: its brief line goes, the Log says so', st1.status === 200 && !!st1.body.item.work.started && !bm2.includes(planfmt.TALK_LINE) && /Started from Talk/.test(bm2) && bm2.includes(`### ${wi.work.title}`), st1.text + boardLog.slice(-800));
const w2 = await until(async () => { const s = (await call('GET', '/api/state')).body; const x = (s.works || []).find((y) => y.id === wi.work.id); return x && x.sessions.length && !x.fromTalk ? x : null; });
check('live: the same piece of work, with the session its words went to', !!w2 && w2.id === wi.work.id && w2.how === 'talk' && w2.sessions.some((x) => x.surfaceId === st1.body.item.work.started.surfaceId), JSON.stringify(w2 && w2.sessions) + JSON.stringify(st1.body.item.work.started));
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
check('live: the thread is gone from the hub\'s file, and its pictures', tj.open === null && !JSON.stringify(tj).includes('Reply 1, from') && !fs.existsSync(path.join(MC, 'talk', 'pics', d1.t.talk.id)));
check('live: and the lead\'s transcript of it is removed', !fs.existsSync(transcript), transcript);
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
  check('live: it is a piece of work on the Desk like any other', !!wf && wf.fromTalk === true && wf.state === 'moving', JSON.stringify(wf));
  check('live: a project whose folder is not there is refused in words naming the folder, nothing made', !!rn && rn.steps.marks[1].code !== 0 && rn.steps.marks[1].err.includes(path.basename(GONE)) && /is not on this Mac/.test(rn.steps.marks[1].err) && !fs.existsSync(GONE), JSON.stringify(rn && rn.steps.marks[1]));
  check('live: the brief that was there is not touched by them', fs.readFileSync(path.join(DOCS, 'BRIEF.md'), 'utf8') === docsBefore);
}

passed = fails === 0;
console.log(fails ? `\n${fails} failed` : `\nall ${passes} passed`);
process.exit(fails ? 1 : 0);
