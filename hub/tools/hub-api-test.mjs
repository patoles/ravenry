// Proves the hub's API for the app's slice 3 seams against a real board
// (server/index.mjs) and a real ravenryd (RAVENRYD_BIN), on scratch data:
//   - /api/state carries `machines`, `checkpoints`, and `machine` on every
//     project and session;
//   - POST /api/sessions/start starts a session in a labelled pane;
//   - a checkpoint an agent opens shows in /api/checkpoints and the state,
//     with its words (server/cpwords.mjs), and POST /api/checkpoints/answer
//     answers it (the agent goes on), its answer worded too, as are closed
//     ones (?all) and a window's copies (POST /api/checkpoints/words);
//   - an edited command runs instead of the proposed one through the hub,
//     a refusal carries its reason, and the agent's warning reaches it;
//   - only a person answers: from inside a real pane, the command line, a
//     raw call on the daemon's socket and curl to the API are refused and
//     the checkpoint stays open; from outside every pane it is taken;
//   - a secret typed through the API reaches the program, masked, and is
//     in no response, no file of the hub and no line it logs;
//   - the Desk talks to sessions without their terminal (Claude stand-ins
//     in panes, reporting through `ravenryd hook`, tools/fake-desk-claude.mjs):
//     a question answered (the reply typed, then Enter), a dialog's option
//     picked (arrows, Enter), the person's draft sent or cleared, a reply
//     from a session's detail; POST /api/works/make makes a session a piece
//     of work with the person's done-when checks, frozen, written in the
//     brief, the session under it, and tells the session so in one line;
//   - /api/machines refuses a bad host; /api/setup/hooks works on scratch
//     settings.
// HOME, the board's data, Claude's settings and the daemon's folders are
// all scratch; the board listens on its own port.
// Usage: RAVENRYD_BIN=../daemon/ravenryd node tools/hub-api-test.mjs
import { withStubMachine } from './test-guard.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = process.env.RAVENRYD_BIN && path.resolve(process.env.RAVENRYD_BIN);
if (!BIN) {
  console.log('SKIP  hub-api-test: set RAVENRYD_BIN to a ravenryd binary');
  process.exit(0);
}
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'hub-api-'));
const MC = path.join(T, 'mc');
const HOME = path.join(T, 'home');
const PROJ = path.join(T, 'proj');
for (const d of [MC, HOME, PROJ, path.join(HOME, '.claude')]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false }, projects: [{ id: 'proj', name: 'Proj', folder: PROJ, workspaces: [], brief: null }, { id: 'docs', name: 'Docs', folder: path.join(T, 'docs'), workspaces: [], brief: 'BRIEF.md' }] }, null, 2));
fs.mkdirSync(path.join(T, 'docs'), { recursive: true });
const BRIEF_TEXT = '# Docs\n\nGoal: Write the docs.\n\n## Next step\n- Write the intro\n';
fs.writeFileSync(path.join(T, 'docs', 'BRIEF.md'), BRIEF_TEXT);
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-'));
const RUN = path.join(D, 'run');
const PORT = 4791;
const SETTINGS = path.join(T, 'claude-settings.json');
fs.writeFileSync(SETTINGS, '{}');
const DENV = { HOME, PATH: '/usr/bin:/bin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: path.join(D, 'state') };

let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 10000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(100);
  }
}

const daemon = spawn(BIN, ['serve'], { env: DENV, stdio: 'ignore' });
let boardLog = '';
const env = {
  ...DENV, PATH: process.env.PATH, RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry', RAVENRY_DAEMON_BIN: BIN,
  MC_CLAUDE_SETTINGS: SETTINGS, MC_CLAUDE_PROJECTS: path.join(HOME, '.claude', 'projects'), MC_CODEX: '0', TEST_RAVENRY: '1', MC_TEST: '1',
};
const board = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], { env: withStubMachine(env), stdio: ['ignore', 'pipe', 'pipe'] });
board.stdout.on('data', (d) => { boardLog += d; });
board.stderr.on('data', (d) => { boardLog += d; });
process.on('exit', () => { board.kill('SIGTERM'); daemon.kill('SIGTERM'); try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ } });

const base = `http://localhost:${PORT}`;
const get = async (p) => { const r = await fetch(base + p); return { status: r.status, body: await r.json(), text: '' }; };
const post = async (p, body) => {
  const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, body: json, text };
};

const first = await until(async () => { const r = await get('/api/state'); return r.body && r.body.generatedAt ? r.body : null; }, 20000);
check('the board answers', !!first, boardLog.slice(-800));
// The app's Brief page reads a brief as written (GET /api/brief).
{
  const b = await get('/api/brief?project=docs');
  check('GET /api/brief: the brief as written, with its file and when it changed', b.status === 200 && b.body.text === BRIEF_TEXT && b.body.file === path.join(T, 'docs', 'BRIEF.md') && !isNaN(Date.parse(b.body.updatedAt)), JSON.stringify(b.body).slice(0, 300));
  check('GET /api/brief: its Next step split (nextParts)', JSON.stringify(b.body.nextParts) === JSON.stringify({ items: ['Write the intro'], older: 0, entries: [] }), JSON.stringify(b.body.nextParts));
  const none = await get('/api/brief?project=proj');
  const bad = await get('/api/brief?project=nope');
  check('GET /api/brief: 404 for a project with no brief and for no such project', none.status === 404 && bad.status === 404, `${none.status} ${bad.status}`);
}
check('state: the sidebar ready to draw, each session with its group', !!first && first.sidebar && Array.isArray(first.sidebar.sections) && first.sidebar.counts && first.projects.every((p) => p.sessions.every((x) => ['you', 'work', 'wait', 'idle'].includes(x.group))), JSON.stringify(first && first.sidebar));
{ const sb = await get('/api/sidebar'); check('GET /api/sidebar answers the same sections', sb.status === 200 && Array.isArray(sb.body.sections) && !!sb.body.counts, sb.text); }
check('state: machines and checkpoints, machine on each project', !!first && Array.isArray(first.machines) && Array.isArray(first.checkpoints) && first.projects.every((p) => 'machine' in p), JSON.stringify(first && { m: first.machines, c: first.checkpoints }));

// ------------------------------------------------------------ start a session
const bad = await post('/api/sessions/start', { folder: 'relative' });
check('start: a relative folder is refused', bad.status === 400, bad.text);
const st = await post('/api/sessions/start', { projectId: 'proj', assistant: 'claude', text: 'hello' });
check('start: a session in a labelled pane in the project folder', st.status === 200 && st.body.ok && /^ravenry:p/.test(st.body.surfaceId) && st.body.pane.labels['ravenry.project'] === 'proj' && st.body.pane.cwd === PROJ && st.body.machine === null, st.text);
const PANE = st.body && st.body.pane ? st.body.pane.id : null;
const SOCK = fs.readdirSync(RUN).filter((n) => n.endsWith('.sock')).map((n) => path.join(RUN, n))[0];

// ------------------------------------------------------------ a checkpoint
const agentEnv = { ...DENV, RAVENRY_PANE: PANE, RAVENRY_SOCKET: SOCK };
const ask = spawn(BIN, ['ask', '--wait', 'Ship it?', '--option', 'Yes', '--option', 'Not yet'], { env: agentEnv });
let askOut = '';
ask.stdout.on('data', (d) => { askOut += d; });
const askDone = new Promise((r) => ask.on('exit', r));
const listed = await until(async () => { const r = await get('/api/checkpoints'); return r.body.checkpoints.find((c) => c.title === 'Ship it?'); });
check('the checkpoint shows in /api/checkpoints, with no daemon internals', !!listed && listed.state === 'open' && !('daemon' in listed) && listed.machine === null, JSON.stringify(listed));
const inState = await until(async () => (await get('/api/state')).body.checkpoints.find((c) => c.id === listed.id));
check('and in the state', !!inState);
check('it carries its words, for its state', !!listed.words && listed.words.state === 'open' && listed.words.heading === 'The agent asks' && listed.words.head === 'Ship it?' && listed.words.after === null && !!inState.words && inState.words.mark.label === 'Checkpoint:', JSON.stringify(listed.words));
const a = await post('/api/checkpoints/answer', { id: listed.id, choice: 1 });
check('answer: taken, by the desktop', a.status === 200 && a.body.checkpoint.state === 'answered' && a.body.checkpoint.answer.by === 'desktop', a.text);
check('the answer comes worded', !!a.body.checkpoint.words && a.body.checkpoint.words.state === 'answered' && a.body.checkpoint.words.after.head === 'Answered' && a.body.checkpoint.words.after.text === 'You answered {where}.' && a.body.checkpoint.words.after.where.by === 'desktop', JSON.stringify(a.body.checkpoint.words));
const closedAll = (await get('/api/checkpoints?all')).body.checkpoints.find((c) => c.id === listed.id);
check('a closed one in ?all comes worded', !!closedAll && closedAll.words && closedAll.words.state === 'answered' && closedAll.words.after.big === 'Not yet', JSON.stringify(closedAll && closedAll.words));
// A window's copy from its own daemon (no words, or ones for an earlier state): the hub words it as sent, and never reads a secret.
const notWorded = ['never', 'worded', '1234'].join('-');
const wr = await post('/api/checkpoints/words', { checkpoints: [{ ...listed, words: undefined, state: 'expired', closed_at: new Date().toISOString() }, { id: 'csec9', kind: 'secret', state: 'answered', title: 'GitHub token', command: 'gh auth login --with-token', answer: { delivered: true, secret: notWorded }, created_at: new Date().toISOString() }] });
check('POST /api/checkpoints/words words a window\'s copies', wr.status === 200 && wr.body.words[listed.id].state === 'expired' && wr.body.words[listed.id].after.head === 'Nobody answered' && wr.body.words.csec9.secret.noun === 'token' && !wr.text.includes(notWorded), wr.text);
check('POST /api/checkpoints/words wants a list', (await post('/api/checkpoints/words', { id: 'x' })).status === 400);
check('the agent goes on with the answer', (await askDone) === 0 && askOut.trim() === 'Not yet', askOut);
const twice = await post('/api/checkpoints/answer', { id: listed.id, choice: 0 });
check('a second answer is refused', twice.status === 409, twice.text);

// ------------------------------------------------------------ only a person answers
// From inside a real pane (where an agent runs), an answer is refused
// however it is sent: the command line, a raw call on the daemon's
// socket, and curl to this API. The checkpoint stays open and its command
// does not run. The same answer from this test process, outside every
// pane (as the board page and the desktop app send it), is taken.
const { connectSocket } = await import('../../packages/node-client/index.mjs');
const ran = path.join(T, 'approved-ran');
const appr = spawnSync(BIN, ['approve', '--no-wait', '--cwd', T, `touch '${ran}'`], { env: agentEnv, encoding: 'utf8' });
const apprId = appr.stdout.trim();
await until(async () => (await get('/api/checkpoints')).body.checkpoints.find((c) => c.id === apprId));
const RAW = path.join(T, 'raw-answer.mjs');
fs.writeFileSync(RAW, `import { connectSocket } from ${JSON.stringify(path.resolve(ROOT, '../packages/node-client/index.mjs'))};
const c = await connectSocket(process.env.RAVENRY_SOCKET, { name: 'raw' });
let code = 'ok';
try { await c.request('checkpoint.answer', { checkpoint: process.argv[2], approve: true }); } catch (e) { code = e.code; }
console.log('raw=' + code + ' person=' + c.hello.person);
c.close();
`);
const script = [
  `'${BIN}' checkpoint ${apprId} --approve; echo "cli=$?"`,
  `'${process.execPath}' '${RAW}' ${apprId}`,
  `curl -s -o '${T}/curl.json' -w 'curl=%{http_code}\\n' -X POST -H 'Content-Type: application/json' -H 'X-Ravenry: 1' --data '{"id":"${apprId}","approve":true}' http://localhost:${PORT}/api/checkpoints/answer`,
  'echo all-tried', 'exec sleep 60',
].join('; ');
const dc = await connectSocket(SOCK, { name: 'hub-api-test' });
const inPane = (await dc.request('pane.new', { command: ['/bin/sh', '-c', script], cols: 300, rows: 20 })).pane;
await dc.request('pane.wait', { pane: inPane.id, text: 'all-tried', since: 0, timeout_ms: 20000 });
const screen = (await dc.request('pane.capture', { pane: inPane.id })).lines.map((l) => l.text).join('\n');
dc.request('pane.close', { pane: inPane.id }).catch(() => {});
const curlBody = (() => { try { return JSON.parse(fs.readFileSync(path.join(T, 'curl.json'), 'utf8')); } catch { return null; } })();
check('from a pane, the command line is refused with a plain message', /only a person can answer c\w+, in the Ravenry app or on the phone/.test(screen) && screen.includes('cli=1'), screen);
check('from a pane, a raw call on the daemon\'s socket is refused (forbidden)', screen.includes('raw=forbidden person=false'), screen);
check('from a pane, curl to the hub is refused (403, a plain message)', screen.includes('curl=403') && !!curlBody && /Only a person can answer a checkpoint/.test(curlBody.error) && /inside pane/.test(curlBody.error), JSON.stringify({ curlBody }));
const still = (await get('/api/checkpoints')).body.checkpoints.find((c) => c.id === apprId);
check('the checkpoint stays open and its command did not run', !!still && still.state === 'open' && !fs.existsSync(ran), JSON.stringify(still));
check('the board logged the refusal', /refused a checkpoint answer: process \d+ \(curl\) runs inside pane/.test(boardLog), boardLog.slice(-500));
const pa = await post('/api/checkpoints/answer', { id: apprId, approve: true });
check('the same answer from outside every pane is taken, and the command runs', pa.status === 200 && ['running', 'answered'].includes(pa.body.checkpoint.state) && !!(await until(async () => fs.existsSync(ran))), pa.text);
dc.close();

// ------------------------------------------------------------ edit then run, refuse with a reason, the agent's warning
// The person edits the command in the app: through the hub, the edited
// one runs and the proposed one never does, and the agent is told so with
// the final text. A refusal carries the person's reason to the agent. The
// agent's own warning reaches the board as its own field.
const proposedRan = path.join(T, 'proposed-ran');
const editedRan = path.join(T, 'edited-ran');
const edAgent = spawn(BIN, ['approve', '--cwd', T, '--warn', 'Publishing to npm can\'t be undone', `touch '${proposedRan}'`], { env: agentEnv });
let edOut = '';
edAgent.stdout.on('data', (d) => { edOut += d; });
edAgent.stderr.on('data', (d) => { edOut += d; });
const edDone = new Promise((r) => edAgent.on('exit', r));
const ecp = await until(async () => (await get('/api/checkpoints')).body.checkpoints.find((c) => c.command === `touch '${proposedRan}'` && c.state === 'open'));
check('the agent\'s warning reaches the board as its own field', !!ecp && ecp.warning === 'Publishing to npm can\'t be undone', JSON.stringify(ecp));
const wrongField = await post('/api/checkpoints/answer', { id: ecp.id, approve: true, edited: `touch '${editedRan}'` });
check('a field the board does not know is refused, not dropped', wrongField.status === 400 && /does not know edited/.test(wrongField.body.error), wrongField.text);
const cmdOnDecline = await post('/api/checkpoints/answer', { id: ecp.id, decline: true, command: 'true' });
check('an edited command with decline is refused', cmdOnDecline.status === 400, cmdOnDecline.text);
const edited = await post('/api/checkpoints/answer', { id: ecp.id, approve: true, command: `touch '${editedRan}' && echo edited-output` });
check('edit then run through the hub: taken, answer.command holds the edit', edited.status === 200 && edited.body.checkpoint.answer.command === `touch '${editedRan}' && echo edited-output`, edited.text);
check('the agent is told it was edited, with the final text, and gets its output', (await edDone) === 0 && edOut.includes(`a person edited the command before approving it; it ran as:\ntouch '${editedRan}' && echo edited-output`) && edOut.includes('edited-output'), edOut);
check('the edited command ran and the proposed one did not', fs.existsSync(editedRan) && !fs.existsSync(proposedRan));
const rfAgent = spawn(BIN, ['approve', '--cwd', T, `touch '${proposedRan}'`], { env: agentEnv });
let rfOut = '';
rfAgent.stderr.on('data', (d) => { rfOut += d; });
const rfDone = new Promise((r) => rfAgent.on('exit', r));
const rcp = await until(async () => (await get('/api/checkpoints')).body.checkpoints.find((c) => c.command === `touch '${proposedRan}'` && c.state === 'open'));
const refused = await post('/api/checkpoints/answer', { id: rcp.id, decline: true, reason: 'Run the tests first' });
check('refuse with a reason through the hub', refused.status === 200 && refused.body.checkpoint.state === 'declined' && refused.body.checkpoint.answer.reason === 'Run the tests first', refused.text);
check('the agent reads the reason', (await rfDone) === 125 && rfOut.includes('Run the tests first'), rfOut);
check('the refused command did not run', !fs.existsSync(proposedRan));

// ------------------------------------------------------------ a secret through the API
const TYPED = 'api-s3cret-90210';
const sec = spawn(BIN, ['secret', 'Deploy token', '--', 'sh', '-c', "printf 'token: '; read v; echo got-$v"], { env: agentEnv });
let secOut = '';
sec.stdout.on('data', (d) => { secOut += d; });
const secDone = new Promise((r) => sec.on('exit', r));
const scp = await until(async () => (await get('/api/checkpoints')).body.checkpoints.find((c) => c.title === 'Deploy token'));
const broken = await fetch(base + '/api/checkpoints/answer', { method: 'POST', headers: { 'X-Ravenry': '1' }, body: `{"id":"${scp.id}","secret":"${TYPED}` });
const brokenText = await broken.text();
check('a broken request does not echo the secret back', broken.status === 400 && !brokenText.includes(TYPED), brokenText);
const sa = await post('/api/checkpoints/answer', { id: scp.id, secret: TYPED });
check('the secret is delivered, and not in the answer', sa.status === 200 && sa.body.checkpoint.answer.delivered && !sa.text.includes(TYPED), sa.text);
check('the program got it; its output shows it masked', (await secDone) === 0 && secOut.includes('got-****') && !secOut.includes(TYPED), secOut);
await sleep(1200);
const state = JSON.stringify((await get('/api/state')).body) + JSON.stringify((await get('/api/checkpoints?all')).body);
check('the secret is not in the state or the checkpoints', !state.includes(TYPED));
const files = spawnSync('grep', ['-rl', TYPED, MC, HOME], { encoding: 'utf8' }).stdout.trim();
check('the secret is in no file of the hub or its home', !files, files);
check('the secret is in nothing the board logged', !boardLog.includes(TYPED));

// ------------------------------------------------------------ the Desk: talked to without the terminal
// Claude stand-ins in panes of the daemon, in the docs folder (tools/fake-desk-claude.mjs):
// each reports through `ravenryd hook` (its start, a prompt and a Stop with its last message),
// draws Claude Code's screen and logs what it gets. No model.
//   - a question in its chat is a call with its suggested answers; POST /api/desk/reply types the
//     person's reply at its prompt and presses Enter;
//   - a dialog is a call with its options; a pick goes as the arrow keys and Enter;
//   - a half-typed draft is no call: it is on its row, sent (Enter) or cleared (Backspace) through
//     POST /api/desk/draft, and only when the words are the ones the Desk showed;
//   - a reply from the session's detail goes through the same route;
//   - POST /api/works/make makes a session a piece of work with the person's done-when checks,
//     frozen, written in the brief, the session under it, and the session is told so in one line.
{
  const DOCS = path.join(T, 'docs');
  const FAKE = path.join(ROOT, 'tools', 'fake-desk-claude.mjs');
  const dc2 = await connectSocket(SOCK, { name: 'hub-api-test desk' });
  const panes = [];
  let n = 0;
  async function standIn({ said, draft = '', dialog = null, turn = null, run = null }) {
    n++;
    const SID = `dddddddd-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
    const TR = path.join(HOME, '.claude', 'projects', DOCS.replace(/[^A-Za-z0-9-]/g, '-'), SID + '.jsonl');
    fs.mkdirSync(path.dirname(TR), { recursive: true });
    const at = new Date(Date.now() - 60000).toISOString();
    // `turn`: its turn's records between the prompt and the turn's end (else one message saying `said`).
    const rec = (o) => JSON.stringify({ cwd: DOCS, sessionId: SID, timestamp: at, ...o });
    const mid = turn ? turn.map(rec) : [rec({ type: 'assistant', message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: said }], usage: { input_tokens: 5, cache_read_input_tokens: 40000, output_tokens: 80 } } })];
    fs.writeFileSync(TR, [rec({ type: 'user', message: { role: 'user', content: 'Write the intro' } }), ...mid, rec({ type: 'system', subtype: 'turn_duration' })].join('\n') + '\n');
    const STATE = path.join(T, `desk-${n}.json`), LOG = path.join(T, `desk-${n}.log`);
    fs.writeFileSync(STATE, JSON.stringify({ said, draft, dialog, run }));
    fs.writeFileSync(LOG, '');
    const ev = (e) => JSON.stringify({ hook_event_name: e, session_id: SID, cwd: DOCS, transcript_path: TR, ...(e === 'SessionStart' ? { source: 'startup', model: 'claude-opus-5-5' } : e === 'Stop' ? { last_assistant_message: said } : { prompt: '' }) }).replace(/'/g, `'\\''`);
    const hk = (e) => `printf '%s' '${ev(e)}' | '${BIN}' hook --assistant claude >/dev/null 2>&1`;
    const pane = (await dc2.request('pane.new', { command: ['/bin/sh', '-c', [hk('SessionStart'), hk('UserPromptSubmit'), hk('Stop'), `exec '${process.execPath}' '${FAKE}' '${STATE}' '${LOG}'`].join('; ')], cwd: DOCS, cols: 100, rows: 24, labels: { 'ravenry.session': 'claude', 'ravenry.project': 'docs' } })).pane;
    panes.push(pane.id);
    return { sf: `ravenry:${pane.id}`, log: () => fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
  }
  const deskRow = async (sf, ok) => until(async () => { const b = (await get('/api/state')).body; const r = b.desk && b.desk.sessions.find((x) => x.surfaceId === sf); return r && ok(r) ? r : null; }, 20000);

  const Q = await standIn({ said: 'The intro is drafted. Keep it at one page, or split it in two?' });
  const D = await standIn({ said: 'The docs need the site generator.', dialog: { question: 'Do you want to run npm install?', options: ['Yes', "Yes, and don't ask again for npm", 'No'] } });
  const R = await standIn({ said: 'You are trying the new intro; next, read it once more.', draft: 'make the intro shorter' });
  const C = await standIn({ said: 'The links are checked.', draft: 'throw this away' });
  const M = await standIn({ said: 'The intro is drafted in docs/intro.md.' });
  // Back to you with its whole last reply: words, a tool call, then a reply in Markdown written in two blocks.
  const REPLY1 = 'The intro is **drafted** and the links are checked.\n\nTo judge it:\n\n1. **Read it aloud.** It should take one minute.\n2. **Click every link.** Each one opens the right page.';
  const REPLY2 = '- [ ] the table of contents is next\n\n```\nnpm run docs\n```\n\nTell me if the tone is right.';
  const asst = (content) => ({ type: 'assistant', message: { model: 'claude-opus-5-5', content, usage: { input_tokens: 5, cache_read_input_tokens: 40000, output_tokens: 80 } } });
  const B = await standIn({ said: 'Tell me if the tone is right.', turn: [
    asst([{ type: 'text', text: 'Let me check the links first.' }]),
    asst([{ type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'npm run links', description: 'Check the links' } }]),
    { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '12 links, all fine' }] } },
    asst([{ type: 'text', text: REPLY1 }]),
    asst([{ type: 'text', text: REPLY2 }]),
  ] });

  // Back to you: the session's whole last reply, Markdown as written, from its transcript; never the words before its tool call.
  const br = await deskRow(B.sf, (r) => r.group === 'back' && !!r.reply);
  check('state.desk: Back to you carries the whole last reply, as Markdown', !!br && br.reply === REPLY1 + '\n\n' + REPLY2 && br.replyCut === false && !br.reply.includes('Let me check the links'), JSON.stringify(br && { reply: br.reply, recap: br.recap, cut: br.replyCut }));
  check('state.desk: its recap stays beside it, and only a Back to you row carries a reply', !!br && typeof br.recap === 'string' && br.recap.length > 0 && (await get('/api/state')).body.desk.sessions.filter((x) => x.reply).every((x) => x.group === 'back'), JSON.stringify(br && br.recap));

  // A session's chat (server/chat.mjs, GET /api/desk/chat): the person's message, the steps with the note before the
  // tool call folded in, the whole reply; a picture pasted in another session served from that session's key only;
  // from inside a pane, refused.
  {
    const kindsOf = (items) => items.map((x) => x.kind).join(',');
    const key = `docs/${B.sf}`;
    const ch = await get(`/api/desk/chat?key=${encodeURIComponent(key)}`);
    const it = ch.body && ch.body.items;
    check('GET /api/desk/chat: the message, its steps (the note folded in), its whole reply', ch.status === 200 && Array.isArray(it) && kindsOf(it) === 'you,steps,reply' && it[0].text === 'Write the intro' && it[1].count === 1 && it[1].lines.map((x) => x.text).join('|') === 'Let me check the links first.|Check the links' && it[1].lines[0].note === true && it[2].text === REPLY1 + '\n\n' + REPLY2 && ch.body.before === null && ch.body.key === key, JSON.stringify(ch.body).slice(0, 600));
    const PIC = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
    const P = await standIn({ said: 'Seen.', turn: [
      { type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Image #1] the header is too big' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PIC.toString('base64') } }] }, imagePasteIds: [1] },
      asst([{ type: 'text', text: 'Seen.' }]),
    ] });
    await deskRow(P.sf, () => true);
    const pkey = `docs/${P.sf}`;
    const pc = await until(async () => { const r = await get(`/api/desk/chat?key=${encodeURIComponent(pkey)}`); return r.status === 200 && r.body.items.some((x) => x.kind === 'you' && x.images.length) ? r : null; }, 10000);
    const you = pc && pc.body.items.filter((x) => x.kind === 'you')[1];
    check('GET /api/desk/chat: words and a screenshot, its mark taken out, the picture listed', !!you && you.text === 'the header is too big' && you.images.length === 1 && you.images[0].type === 'image/png' && you.images[0].n === 1, JSON.stringify(pc && pc.body.items));
    const ref = you ? you.images[0].ref : '0.1';
    const img = await fetch(`${base}/api/desk/chat/image?key=${encodeURIComponent(pkey)}&ref=${encodeURIComponent(ref)}`);
    const bytes = Buffer.from(await img.arrayBuffer());
    check('GET /api/desk/chat/image: the pasted picture\'s bytes, with its type', img.status === 200 && img.headers.get('content-type') === 'image/png' && bytes.equals(PIC), `${img.status} ${img.headers.get('content-type')} ${bytes.length}`);
    const other = await fetch(`${base}/api/desk/chat/image?key=${encodeURIComponent(key)}&ref=${encodeURIComponent(ref)}`);
    const nokey = await get('/api/desk/chat?key=docs/ravenry:pnothere');
    const badCursor = await get(`/api/desk/chat?key=${encodeURIComponent(key)}&before=12x`);
    check('GET /api/desk/chat/image: 404 for that ref through another session; no chat for a session not on the board; a bad cursor refused', other.status === 404 && nokey.status === 404 && badCursor.status === 400, `${other.status} ${nokey.status} ${badCursor.status}`);
    const cp = (await dc2.request('pane.new', { command: ['/bin/sh', '-c', `c=$(curl -s -o /dev/null -w '%{http_code}' '${base}/api/desk/chat?key=${encodeURIComponent(key)}'); i=$(curl -s -o /dev/null -w '%{http_code}' '${base}/api/desk/chat/image?key=${encodeURIComponent(pkey)}&ref=${encodeURIComponent(ref)}'); echo "chat=$c image=$i"; exec sleep 60`], cwd: DOCS, cols: 200, rows: 10 })).pane;
    panes.push(cp.id);
    await dc2.request('pane.wait', { pane: cp.id, text: 'image=', since: 0, timeout_ms: 20000 }).catch(() => {});
    const cscreen = (await dc2.request('pane.capture', { pane: cp.id })).lines.map((l) => l.text).join('\n');
    check('GET /api/desk/chat and its image: refused from inside a pane (403)', /chat=403 image=403/.test(cscreen), cscreen.trim().slice(0, 300));
  }

  // A question: a call, its suggested answers; the reply typed at its prompt, then Enter.
  const q = await deskRow(Q.sf, (r) => r.group === 'calls');
  check('desk: a question in its chat is a call, with its words and its suggested answers', !!q && q.ask === 'question' && q.question === 'Keep it at one page, or split it in two?' && q.waitsWith === q.question && q.options.map((o) => o.text).join('|') === 'Keep it at one page|Split it in two', JSON.stringify(q));
  const qa = await post('/api/desk/reply', { projectId: 'docs', surfaceId: Q.sf, text: 'Split it in two' });
  check('desk reply: taken, typed now', qa.status === 200 && qa.body.ok && qa.body.delivered === 'now', qa.text);
  check('desk reply: the session got the reply, then Enter', !!(await until(async () => Q.log().some((x) => x.submitted === 'Split it in two'))), JSON.stringify(Q.log()));
  const empty = await post('/api/desk/reply', { projectId: 'docs', surfaceId: Q.sf, text: '   ' });
  const nobody = await post('/api/desk/reply', { projectId: 'docs', surfaceId: 'ravenry:pnothere', text: 'x' });
  check('desk reply: refused with nothing to say, and for a session not on the board', empty.status === 400 && nobody.status === 404, `${empty.status} ${nobody.status}`);

  // A dialog: a call, its options; a pick as the arrow keys and Enter.
  const d = await deskRow(D.sf, (r) => r.group === 'calls');
  check('desk: a dialog is a call, in its own question, with its options to pick', !!d && d.ask === 'dialog' && d.waitsWith === 'Do you want to run npm install?' && d.options.map((o) => `${o.choice}:${o.label}`).join('|') === "1:Yes|2:Yes, and don't ask again for npm|3:No", JSON.stringify(d));
  const words = await post('/api/desk/reply', { projectId: 'docs', surfaceId: D.sf, text: 'yes' });
  check('desk reply: words into an open dialog are refused, nothing typed', words.status === 409 && /choice is open/.test(words.body.error) && D.log().length === 0, words.text);
  const da = await post('/api/desk/reply', { projectId: 'docs', surfaceId: D.sf, choice: 3 });
  check('desk reply: the pick taken', da.status === 200 && da.body.sent === 'No', da.text);
  check('desk reply: the dialog got down, down, Enter on "No"', JSON.stringify(D.log()) === JSON.stringify([{ key: 'down' }, { key: 'down' }, { picked: 'No', n: 3 }]), JSON.stringify(D.log()));

  // A draft: no question; in Needs you, as the board's sidebar puts it; sent with Enter, only when the words are the ones shown.
  const r = await deskRow(R.sf, (x) => x.draft === 'make the intro shorter');
  check('desk: a half-typed draft is no question: its own card, the agent\'s recap never its words', !!r && r.board === 'you' && r.group === 'draft' && r.ask === null && r.waitsWith === null && r.question === null && r.recap === null, JSON.stringify(r));
  const st1 = (await get('/api/state')).body;
  check('desk: its counts are the sidebar\'s, a draft in Needs you as there', JSON.stringify(st1.desk.counts) === JSON.stringify(st1.sidebar.counts) && st1.sidebar.sections.find((x) => x.group === 'you').projects.some((p) => p.rows.some((x) => x.surfaceId === R.sf)), JSON.stringify(st1.desk.counts) + ' ' + JSON.stringify(st1.sidebar.counts));
  const changed = await post('/api/desk/draft', { projectId: 'docs', surfaceId: R.sf, act: 'send', draft: 'make the intro longer' });
  check('desk draft: other words than the prompt holds are refused, nothing pressed', changed.status === 409 && /changed/.test(changed.body.error) && R.log().length === 0, changed.text);
  const sent = await post('/api/desk/draft', { projectId: 'docs', surfaceId: R.sf, act: 'send', draft: 'make the intro shorter' });
  check('desk draft: Send', sent.status === 200 && sent.body.sent === 'make the intro shorter', sent.text);
  // The hub answers once the daemon took the Enter; the session reads it a moment later in its own process, so wait
  // for it there (as the replies do), then hold it to exactly that one line.
  const sentLog = await until(async () => { const l = R.log(); return l.length ? l : null; });
  check('desk draft: the session got Enter on the draft, as typed', JSON.stringify(sentLog) === JSON.stringify([{ submitted: 'make the intro shorter' }]), JSON.stringify(R.log()));
  const c = await deskRow(C.sf, (x) => x.draft === 'throw this away');
  const cl = await post('/api/desk/draft', { projectId: 'docs', surfaceId: C.sf, act: 'clear', draft: c && c.draft });
  const clog = C.log();
  // The cursor to its end first (one Right a character), then one Backspace a character (2026-12-04: the cursor
  // left before a closing quote kept that quote).
  const rights = clog.findIndex((x) => x.key !== 'right');
  check('desk draft: Clear: the cursor to its end, one Backspace a character, nothing sent', cl.status === 200 && cl.body.cleared === 15 && rights === 15 && clog.length === 30 && clog.slice(15).every((x) => x.key === 'backspace'), cl.text + ' ' + JSON.stringify(clog.map((x) => x.key || x.submitted).join(' ')));
  check('desk draft: cleared, its row has no draft', !!(await deskRow(C.sf, (x) => x.draft === null)));
  // The session's detail: a reply to a session at rest, through the same route.
  const ra = await post('/api/desk/reply', { projectId: 'docs', surfaceId: R.sf, text: 'Also add a table of contents' });
  check('desk reply from the detail: typed into the session at rest, then Enter', ra.status === 200 && !!(await until(async () => R.log().some((x) => x.submitted === 'Also add a table of contents'))), ra.text + ' ' + JSON.stringify(R.log()));
  // A photo and a file from the phone chat's photo button: saved by the inbox route, then sent with the words; the
  // session gets the words and each saved path (whole and real, as Send types them), so it reads them.
  {
    const up = async (name, bytes) => { const r = await fetch(`${base}/api/inbox/docs`, { method: 'POST', headers: { 'X-Filename': encodeURIComponent(name), 'X-Ravenry': '1' }, body: bytes }); return r.json(); };
    const shot = await up('IMG 0412.png', Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));
    const doc = await up('notes.pdf', Buffer.from('%PDF-1.4\n'));
    check('chat attach: the inbox route saves each file in the project\'s .inbox', !!shot.path && !!doc.path && path.basename(path.dirname(shot.path)) === '.inbox' && fs.existsSync(shot.path) && fs.existsSync(doc.path), JSON.stringify({ shot, doc }));
    const at = await post('/api/desk/reply', { projectId: 'docs', surfaceId: R.sf, text: 'The title runs off the edge, see the screenshot', paths: [shot.path, doc.path] });
    const want = `The title runs off the edge, see the screenshot ${fs.realpathSync(shot.path)} ${fs.realpathSync(doc.path)}`;
    check('chat attach: the words and the saved paths typed into the session, then Enter', at.status === 200 && !!(await until(async () => R.log().some((x) => x.submitted === want))), at.text + ' ' + JSON.stringify(R.log().slice(-2)));
    const only = await post('/api/desk/reply', { projectId: 'docs', surfaceId: R.sf, text: '', paths: [shot.path] });
    check('chat attach: a picture alone, no words, goes too', only.status === 200 && !!(await until(async () => R.log().some((x) => x.submitted === fs.realpathSync(shot.path)))), only.text);
    const n0 = R.log().length;
    const stray = await post('/api/desk/reply', { projectId: 'docs', surfaceId: R.sf, text: 'Read this', paths: [path.join(DOCS, 'BRIEF.md')] });
    const many = await post('/api/desk/reply', { projectId: 'docs', surfaceId: R.sf, text: 'x', paths: Array(11).fill(shot.path) });
    await sleep(600);
    check('chat attach: a path not saved in the project\'s .inbox, or more than 10, is refused and nothing typed', stray.status === 400 && /not one this chat saved/.test(stray.text) && many.status === 400 && R.log().length === n0, `${stray.status} ${stray.text} ${many.status}`);
  }

  // Make it a piece of work, and the session told in one line.
  const listed = await until(async () => { const b = (await get('/api/state')).body; return b.desk && b.desk.sessions.find((x) => x.surfaceId === M.sf) ? b : null; }, 15000);
  const row = listed && listed.desk.sessions.find((x) => x.surfaceId === M.sf);
  check('state.desk: a live session of no piece of work is listed once, with its group and Now line', !!row && row.project === 'docs' && ['moving', 'calls', 'back', 'idle', 'stale'].includes(row.group) && typeof row.now === 'string' && Array.isArray(row.checks) && !!listed.desk.counts && listed.desk.projects.some((x) => x.id === 'docs' && x.kind !== 'quiet'), JSON.stringify(row).slice(0, 600));
  const none = await post('/api/works/make', { projectId: 'docs', surfaceId: M.sf, checks: ['  '] });
  const gone = await post('/api/works/make', { projectId: 'docs', surfaceId: 'ravenry:pnothere', checks: ['x'] });
  check('make: refused with no check, and for a session not on the board', none.status === 400 && gone.status === 404, `${none.status} ${gone.status}`);
  const mk = await post('/api/works/make', { projectId: 'docs', surfaceId: M.sf, checks: ['The intro reads in one minute', 'Every link in it works'] });
  check('make: a piece of work, from the person', mk.status === 200 && mk.body.ok && /^w/.test(mk.body.workId) && mk.body.checks === 2, mk.text);
  // The session under it: off the Desk's lists, but where the board says it needs you (it handed back): there, with its piece of work.
  const after = await until(async () => { const b = (await get('/api/state')).body; const w = b.works.find((x) => x.id === mk.body.workId); return w && b.desk.sessions.filter((x) => x.surfaceId === M.sf).every((x) => x.work === w.id && x.board === 'you') ? { b, w } : null; }, 10000);
  check('make: it is listed with its two checks frozen, the session under it, on the Desk only where it needs you', !!after && after.w.total === 2 && after.w.checks.every((x) => x.frozen && x.state === 'open') && after.w.sessions.some((x) => x.surfaceId === M.sf && x.how === 'session'), JSON.stringify(after && after.w).slice(0, 500));
  // Read until whole: the board may be writing the brief at that moment.
  const inBrief = (m) => /- \[ \] Done when: The intro reads in one minute/.test(m) && /- \[ \] Done when: Every link in it works/.test(m) && /from a running session/.test(m);
  const md = (await until(async () => { const m = fs.readFileSync(path.join(T, 'docs', 'BRIEF.md'), 'utf8'); return inBrief(m) ? m : null; }, 5000)) || fs.readFileSync(path.join(T, 'docs', 'BRIEF.md'), 'utf8');
  check('make: the plan is in the brief, its checks as Done when steps', inBrief(md), md.slice(-900));
  const line = `Your done-when checks are now in the plan "${mk.body.title}" in BRIEF.md. Prove each one there, with a Proof line under it.`;
  const toldLog = await until(async () => { const l = M.log(); return l.length ? l : null; });
  check('make: the session is told in one line where its checks are, and to prove each there', mk.body.told === true && JSON.stringify(toldLog) === JSON.stringify([{ submitted: line }]), mk.text + ' ' + JSON.stringify(M.log()));
  const again = await post('/api/works/make', { projectId: 'docs', surfaceId: M.sf, checks: ['x'] });
  check('make: a session of a piece of work already is refused', again.status === 409, again.text);
  check('desk: the board logged each act, never the words typed', /desk: a reply typed into ravenry:/.test(boardLog) && /desk: option 3 typed into/.test(boardLog) && /draft sent in/.test(boardLog) && /draft cleared in/.test(boardLog) && !/desk:.*Split it in two/.test(boardLog));

  // Give it a done-when: the session drafts its own (server/checkdrafts.mjs). The Desk's ask is typed into it as one
  // line; it answers with `ravenry checks` from its own pane, and the draft lands on its row of state.desk. The same
  // command from another pane, or a POST from outside every pane, is refused; Stop asking forgets the draft.
  const K = await standIn({ said: 'The glossary is drafted in docs/glossary.md.', run: { when: '^Draft a done-when', argv: [BIN, 'checks', '--outcome', 'The glossary explains every term the intro uses', 'Every term in the intro has a glossary entry', 'npm run docs builds with no warning', 'You read the glossary and it reads plainly'], env: { RAVENRY_HUB_URL: base } } });
  await deskRow(K.sf, () => true);
  const notAsked = await post('/api/desk/checks', { outcome: 'x', checks: ['y'] });
  check('checks: from outside every pane, refused (403)', notAsked.status === 403 && /own pane/.test(notAsked.body.error), notAsked.text);
  const dk = await post('/api/desk/draft-checks', { projectId: 'docs', surfaceId: K.sf });
  check('draft-checks: the ask typed into the session', dk.status === 200 && dk.body.ok && dk.body.drafted && dk.body.drafted.answeredAt === null && !!dk.body.drafted.askedAt, dk.text);
  const askLine = await until(async () => K.log().find((x) => x.submitted)?.submitted);
  check('draft-checks: one line, then Enter, asking for an outcome and 3 to 6 checks sent back with ravenry checks', !!askLine && askLine === dk.body.drafted.line && /^Draft a done-when for your current work: the outcome in one sentence, and 3 to 6 checks a checker could prove \(a test, a number, a picture, a driven flow, or one I check by hand\)\. Send them with ravenry checks --outcome/.test(askLine) && !askLine.includes('\n'), askLine);
  const ran = await until(async () => K.log().find((x) => 'ran' in x), 20000);
  check('checks: run from the session\'s own pane, taken', !!ran && ran.ran === 0 && /3 checks are on the person's Desk/.test(ran.out), JSON.stringify(ran));
  const kd = await deskRow(K.sf, (r) => r.drafted && r.drafted.answeredAt);
  check('state.desk: the draft on that session\'s row, with when it was asked and answered', !!kd && kd.drafted.outcome === 'The glossary explains every term the intro uses' && kd.drafted.checks.join('|') === 'Every term in the intro has a glossary entry|npm run docs builds with no warning|You read the glossary and it reads plainly'
    && kd.drafted.line === askLine && Date.parse(kd.drafted.answeredAt) >= Date.parse(kd.drafted.askedAt) && kd.checks.length === 3, JSON.stringify(kd && kd.drafted));
  const others = (await get('/api/state')).body.desk.sessions.filter((x) => x.surfaceId !== K.sf && x.drafted);
  check('state.desk: no other session carries it', others.length === 0, JSON.stringify(others.map((x) => x.surfaceId)));
  // Another pane (a shell, no session asked) runs the same command: refused, the draft unchanged.
  const other = (await dc2.request('pane.new', { command: ['/bin/sh', '-c', `RAVENRY_HUB_URL='${base}' '${BIN}' checks --outcome 'Not mine' 'A check of another session'; echo "other=$?"; exec sleep 60`], cwd: DOCS, cols: 200, rows: 10 })).pane;
  panes.push(other.id);
  await dc2.request('pane.wait', { pane: other.id, text: 'other=', since: 0, timeout_ms: 20000 }).catch(() => {});
  const oscreen = (await dc2.request('pane.capture', { pane: other.id })).lines.map((l) => l.text).join('\n');
  const kd2 = (await get('/api/state')).body.desk.sessions.find((x) => x.surfaceId === K.sf);
  check('checks: from another pane, refused, and the draft is unchanged', /Nobody asked this session for its done-when/.test(oscreen) && oscreen.includes('other=1') && !!kd2 && kd2.drafted.outcome === 'The glossary explains every term the intro uses' && kd2.drafted.checks.length === 3, oscreen.trim().slice(0, 300));
  check('desk: the board logged the ask and the answer, never the words', /desk: asked ravenry:\S+ of \S+ to draft its done-when/.test(boardLog) && /desk: ravenry:\S+ sent its done-when, 3 checks/.test(boardLog) && !/glossary explains/.test(boardLog));
  const stop = await post('/api/desk/draft-checks', { projectId: 'docs', surfaceId: K.sf, act: 'stop' });
  check('draft-checks stop: the draft forgotten, nothing typed', stop.status === 200 && stop.body.stopped === true && !!(await deskRow(K.sf, (r) => r.drafted === null && r.checks.length === 0)) && K.log().filter((x) => x.submitted).length === 1, stop.text);

  // Needs you next (server/sessionnext.mjs): the session says what the person does next with `ravenry next` from its
  // own pane; it lands on its row of state.desk. From outside every pane, or from a pane with no session on the board,
  // refused (403). Taken back with --clear; done with once the person writes to it again.
  const NX = 'When the build is ready, open it and try the intro page';
  const N = await standIn({ said: 'The intro page is built.', run: [
    { when: '^What is next', argv: [BIN, 'next', NX], env: { RAVENRY_HUB_URL: base } },
    { when: '^Say it, then take it back', argv: ['/bin/sh', '-c', `'${BIN}' next 'Open the build'; sleep 4; '${BIN}' next --clear`], env: { RAVENRY_HUB_URL: base } },
  ] });
  await deskRow(N.sf, () => true);
  const nOut = await post('/api/desk/next', { text: 'From outside' });
  check('next: from outside every pane, refused (403)', nOut.status === 403 && /own pane/.test(nOut.body.error), nOut.text);
  const nOther = (await dc2.request('pane.new', { command: ['/bin/sh', '-c', `RAVENRY_HUB_URL='${base}' '${BIN}' next 'Not my session'; echo "nother=$?"; exec sleep 60`], cwd: DOCS, cols: 200, rows: 10 })).pane;
  panes.push(nOther.id);
  await dc2.request('pane.wait', { pane: nOther.id, text: 'nother=', since: 0, timeout_ms: 20000 }).catch(() => {});
  const nScreen = (await dc2.request('pane.capture', { pane: nOther.id })).lines.map((l) => l.text).join('\n');
  check('next: from a pane with no session on the board, refused, and no row carries it', /Only a session on the board/.test(nScreen) && nScreen.includes('nother=1') && !(await get('/api/state')).body.desk.sessions.some((x) => x.next), nScreen.trim().slice(0, 300));
  await post('/api/desk/reply', { projectId: 'docs', surfaceId: N.sf, text: 'What is next?' });
  const nr = await deskRow(N.sf, (r) => r.next && r.next.text === NX);
  check('next: from the session\'s own pane, on its row, with when; on no other row', !!nr && !!Date.parse(nr.next.at) && (await get('/api/state')).body.desk.sessions.filter((x) => x.next).length === 1, JSON.stringify(nr && nr.next));
  check('next: the board logged it, never its words', /desk: ravenry:\S+ said what the person does next/.test(boardLog) && !boardLog.includes(NX));
  await post('/api/desk/reply', { projectId: 'docs', surfaceId: N.sf, text: 'Thanks, opening it now' });
  check('next: done with once the person writes to it again', !!(await deskRow(N.sf, (r) => r.next === null)));
  await post('/api/desk/reply', { projectId: 'docs', surfaceId: N.sf, text: 'Say it, then take it back' });
  check('next: said again from its pane', !!(await deskRow(N.sf, (r) => r.next && r.next.text === 'Open the build')));
  check('next: --clear takes it back', !!(await deskRow(N.sf, (r) => r.next === null)) && !!(await until(async () => N.log().find((x) => x.when === '^Say it, then take it back' && x.ran === 0 && /Taken back/.test(x.out)), 15000)), JSON.stringify(N.log().slice(-1)));
  for (const id of panes) dc2.request('pane.close', { pane: id }).catch(() => {});
  dc2.close();
}

// ------------------------------------------------------------ machines and hooks
const mbad = await post('/api/machines/add', { host: '-oProxyCommand=evil' });
check('machines: a host that is an ssh option is refused', mbad.status === 400, mbad.text);
const ms = await get('/api/machines');
check('machines: listed (none yet)', ms.status === 200 && Array.isArray(ms.body.machines) && ms.body.machines.length === 0);
const hdry = await post('/api/setup/hooks', { ravenryd: BIN, dry: true });
check('setup/hooks: a dry run on the scratch settings lists the changes', hdry.status === 200 && hdry.body.claude.changes.some((c) => /ravenryd hook/.test(c)) && fs.readFileSync(SETTINGS, 'utf8') === '{}', hdry.text);
const hst = await get('/api/setup/hooks');
check('setup/hooks: status', hst.status === 200 && hst.body.claude.ravenryd.state === 'missing', JSON.stringify(hst.body.claude && hst.body.claude.ravenryd));

console.log(fails ? `\n${fails} failed  (scratch kept: ${T})\n--- board log ---\n${boardLog.slice(-3000)}` : '\nall passed');
// A passing run leaves nothing behind; a failing one keeps its scratch to look at.
if (!fails) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* gone */ } }
process.exit(fails ? 1 : 0);
