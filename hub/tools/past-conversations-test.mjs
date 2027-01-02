// Past conversations across projects ("Pick up where you left off",
// server/conversations.mjs): GET /api/conversations, GET /api/setup/projects
// and continuing one in the folder it was in. Everything runs on a made-up
// home folder and history; tools/stub-ps.mjs stands in for ps.
//
// 1. The list: both assistants, every project, newest first, complete page
//    by page, each with its title, branch, folder and last message.
// 2. A git worktree, beside the project or inside it, is its project's.
// 3. Left out: print mode, subagents, empty ones, Ravenry's own folders.
// 4. States: can be continued, open in another terminal (one the hooks and
//    the arguments never named too), its folder gone.
// 5. Continue (with RAVENRYD_BIN): a copy outside the project's folder that
//    the board has no events for continues in its own folder; asked twice at
//    once, one process; a folder that is gone says so and starts nothing.
// 6. The first launch's projects: recent ones, copies, both assistants.
// 7. Nothing of the history is written, and a folder macOS guards is never
//    asked for.
//
// Usage: [RAVENRYD_BIN=../daemon/ravenryd] node tools/past-conversations-test.mjs
import { withStubMachine } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { claude, codex, iso, stamp, uuid } from './history-fixture.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.realpathSync(fs.mkdtempSync(path.join(ROOT, '.tmp', 'pastconv-')));
const BIN = process.env.RAVENRYD_BIN ? path.resolve(process.env.RAVENRYD_BIN) : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  ' + String(detail).slice(0, 900)}`); if (!ok) fails++; };
const freePort = () => new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

const HOME = path.join(T, 'home');
const MC = path.join(HOME, '.ravenry');
const C = (n) => path.join(HOME, 'code', n);
const GUARDED = path.join(HOME, 'Documents');
for (const d of [path.join(MC, 'events'), path.join(MC, 'planner'), path.join(T, 'bin'), path.join(HOME, '.claude', 'sessions'), C('tax-notes'), C('plain/app'), path.join(GUARDED, 'diary')]) fs.mkdirSync(d, { recursive: true });
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd, stdio: 'ignore', env: { PATH: process.env.PATH, HOME } });
const repo = (n) => { fs.mkdirSync(path.join(C(n), 'web'), { recursive: true }); fs.writeFileSync(path.join(C(n), 'web', 'a.txt'), 'a'); git(C(n), 'init', '-q', '-b', 'main'); git(C(n), 'add', '.'); git(C(n), 'commit', '-qm', 'start'); };
repo('garden-planner'); repo('recipe-box');
const COPY = C('garden-planner-reminders');
const INNER = path.join(C('garden-planner'), '.claude', 'worktrees', 'calendar');
const LOST = C('garden-planner-lost');
git(C('garden-planner'), 'worktree', 'add', '-qb', 'reminders', COPY);
git(C('garden-planner'), 'worktree', 'add', '-qb', 'calendar', INNER);
git(C('garden-planner'), 'worktree', 'add', '-qb', 'lost', LOST);
// On another disk: outside the home folder, where no walk up a folder's parents finds its project.
const AWAY = path.join(T, 'disk', 'box-photos');
fs.mkdirSync(path.dirname(AWAY), { recursive: true });
git(C('recipe-box'), 'worktree', 'add', '-qb', 'photo-import', AWAY);
fs.rmSync(LOST, { recursive: true });

const DAY = 1440;
const [S1, S2, S3, S4, S5, S6, S7, S8, S9, S10, S11] = Array.from({ length: 11 }, (_, i) => uuid(i + 1));
// Its last command went to a subfolder: it still continues from the folder it started in.
claude(HOME, { id: S1, cwd: COPY, went: path.join(COPY, 'web'), branch: 'reminders', minAgo: 20, title: 'The reminder comes twice', says: [['you', 'The watering reminder comes twice. Find out why.'], ['it', 'Fixed. It was set **once** when the app opens and again when the list loads.']], pad: 300000 });
claude(HOME, { id: S2, cwd: AWAY, branch: 'photo-import', minAgo: DAY, title: 'Import a recipe from a photo', says: [['you', 'Read a recipe from a photo'], ['it', 'It reads the title and the steps now.']] });
codex(HOME, { id: S3, cwd: C('garden-planner'), minAgo: 2 * DAY, says: [['you', '# Context from my IDE setup:\n\n## Open tabs:\n- a.txt\n\n## My request for Codex:\nPrint the planting calendar'], ['it', 'It prints on one page.']] });
claude(HOME, { id: S4, cwd: INNER, branch: 'calendar', minAgo: 3 * DAY, says: [['you', 'Start the week on Monday'], ['it', 'Done.']] });
// The board saw this one end: its events name the folder its last command went to, where Claude Code would not find it.
fs.writeFileSync(path.join(MC, 'events', `${S4}.jsonl`), [['SessionStart', INNER], ['SessionEnd', path.join(INNER, 'web')]].map(([event, cwd], i) => JSON.stringify({ at: iso(3 * DAY + 2 - i), event, session_id: S4, assistant: 'claude', cwd, transcript_path: path.join(HOME, '.claude', 'projects', INNER.replace(/[^A-Za-z0-9]/g, '-'), `${S4}.jsonl`) })).join('\n') + '\n');
claude(HOME, { id: S5, cwd: LOST, branch: 'lost', minAgo: 4 * DAY, says: [['you', 'Try another colour'], ['it', 'Green.']] });
claude(HOME, { id: S6, cwd: C('recipe-box'), minAgo: 5 * DAY, title: 'Shopping list', says: [['you', 'Make a shopping list'], ['it', 'Here it is.'], ['you', 'Sort it by shop']] });
claude(HOME, { id: S7, cwd: C('tax-notes'), minAgo: 60 * DAY, says: [['you', 'Add up the receipts'], ['it', 'Added up.']] });
claude(HOME, { id: S8, cwd: path.join(GUARDED, 'diary'), minAgo: 6 * DAY, says: [['you', 'Write the week up'], ['it', 'Written.']] });
claude(HOME, { id: S9, cwd: HOME, minAgo: 7 * DAY, says: [['you', 'What is in this folder?'], ['it', 'Your home folder.']] });
claude(HOME, { id: S10, cwd: C('never-there'), minAgo: 8 * DAY, says: [['you', 'Hello'], ['it', 'Hello.']] });
claude(HOME, { id: S11, cwd: C('garden-planner'), minAgo: 9 * DAY, says: [['you', '<command-message>review</command-message>\n<command-name>/review</command-name>\n<command-args>the plan</command-args>'], ['it', 'Reviewed.']] });
const ORDER = [S1, S2, S3, S4, S5, S6, S8, S9, S10, S11, S7];
// Claude Code writes into old files: a file's time is not when it last moved.
fs.utimesSync(path.join(HOME, '.claude', 'projects', C('tax-notes').replace(/[^A-Za-z0-9]/g, '-'), `${S7}.jsonl`), new Date(), new Date());
// Left out.
const talk = [['you', 'Left out'], ['it', 'Left out.']];
claude(HOME, { id: uuid(50), cwd: C('recipe-box'), minAgo: 1, entrypoint: 'sdk-cli', says: talk });
claude(HOME, { id: uuid(51), cwd: path.join(MC, 'planner'), minAgo: 1, says: talk });
claude(HOME, { id: uuid(52), cwd: C('recipe-box'), minAgo: 1, sidechain: true, says: talk });
claude(HOME, { id: uuid(53), cwd: C('recipe-box'), minAgo: 1, says: [] });
codex(HOME, { id: uuid(54), cwd: C('recipe-box'), minAgo: 1, originator: 'codex_exec', source: 'exec', says: talk });
codex(HOME, { id: uuid(55), cwd: C('recipe-box'), minAgo: 1, originator: 'ravenry', source: 'vscode', says: talk });
codex(HOME, { id: uuid(56), cwd: C('recipe-box'), minAgo: 1, source: { subagent: { other: 'review' } }, says: talk });
fs.mkdirSync(path.join(HOME, '.claude', 'projects', 'x', uuid(57), 'subagents'), { recursive: true });
fs.writeFileSync(path.join(HOME, '.claude', 'projects', 'x', uuid(57), 'subagents', `agent-${uuid(57)}.jsonl`), '{}\n');
fs.writeFileSync(path.join(HOME, '.codex', 'session_index.jsonl'), JSON.stringify({ id: S3, thread_name: 'The planting calendar', updated_at: iso(0) }) + '\n');

fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false, launchCommand: path.join(T, 'bin', 'fake-claude') }, projects: [
  { id: 'garden', name: 'Garden planner', folder: C('garden-planner') },
  { id: 'recipes', name: 'Recipe box', folder: C('recipe-box') },
] }));
// S6 is open in a terminal Ravenry has no hooks in, started with no id: only its own process file names it.
const holder = spawn('/bin/sleep', ['600'], { stdio: 'ignore' });
fs.writeFileSync(path.join(HOME, '.claude', 'sessions', `${holder.pid}.json`), JSON.stringify({ pid: holder.pid, sessionId: S6, cwd: C('recipe-box'), startedAt: Date.now() - 60000, kind: 'interactive' }));
// A file a crash left: its pid is another process since.
const other = spawn('/bin/sleep', ['600'], { stdio: 'ignore' });
fs.writeFileSync(path.join(HOME, '.claude', 'sessions', `${other.pid}.json`), JSON.stringify({ pid: other.pid, sessionId: S2, startedAt: Date.now() - 9 * 3600000 }));
const PS = path.join(T, 'ps.json');
fs.writeFileSync(PS, JSON.stringify([
  { pid: holder.pid, ppid: 1, rssKb: 1000, startedAt: iso(2), command: 'claude', cwd: C('recipe-box') },
  { pid: other.pid, ppid: 1, rssKb: 1000, startedAt: iso(2), command: 'claude', cwd: C('tax-notes') },
]));
const LOG = path.join(T, 'fake-claude.log');
fs.writeFileSync(path.join(T, 'bin', 'fake-claude'), `#!/bin/sh\necho "$PWD|$*" >> '${LOG}'\nexec sleep 300\n`, { mode: 0o755 });

const PORT = await freePort();
const D = BIN ? fs.mkdtempSync(path.join(os.tmpdir(), 'rvp-')) : null;
const RUN = D ? path.join(D, 'run') : null;
const env = withStubMachine({
  PATH: process.env.PATH, HOME, LANG: 'en_US.UTF-8', RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry',
  CMUX_BIN: path.join(ROOT, 'tools', 'fake-cmux.mjs'), FAKE_CMUX_STATE: path.join(T, 'fake-cmux.json'), MC_PS_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), MC_LSOF_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), STUB_PS_STATE: PS,
  MC_CLAUDE_PROJECTS: path.join(HOME, '.claude', 'projects'), MC_CLAUDE_SETTINGS: path.join(T, 'claude-settings.json'), MC_CODEX_HOME: path.join(HOME, '.codex'), MC_NO_AUTOSTART: '1', MC_REPEATS_AUTO: '0', TEST_RAVENRY: '1', MC_TEST: '1',
  // The guarded folder refuses whoever asks, and each asking is in the log.
  MC_ACCESS_PROBE: JSON.stringify({ [GUARDED]: '!EPERM' }),
  MC_OPEN_COMMAND: JSON.stringify([process.execPath, path.join(ROOT, 'tools', 'stub-open.mjs')]), STUB_OPEN_LOG: path.join(T, 'open.jsonl'),
  MC_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), ITERM_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), STUB_OSASCRIPT_LOG: path.join(T, 'osascript.jsonl'),
  MC_APPS: 'cmux,ravenry', CMUX_SURFACE_ID: '', CMUX_WORKSPACE_ID: '',
  ...(BIN ? { RAVENRY_DAEMON_BIN: BIN, RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: path.join(D, 'state') } : {}),
});
fs.writeFileSync(path.join(T, 'fake-cmux.json'), JSON.stringify({ workspaces: [], screens: {} }));
fs.writeFileSync(env.MC_CLAUDE_SETTINGS, '{}');
const before = stamp(path.join(HOME, '.claude'), path.join(HOME, '.codex'));

const daemon = BIN ? spawn(BIN, ['serve'], { env: { HOME, PATH: '/usr/bin:/bin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: path.join(D, 'state') }, stdio: 'ignore' }) : null;
let boardLog = '';
const board = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
board.stdout.on('data', (d) => { boardLog += d; });
board.stderr.on('data', (d) => { boardLog += d; });
process.on('exit', () => { for (const c of [board, daemon]) if (c) c.kill('SIGTERM'); for (const c of [holder, other]) c.kill('SIGKILL'); if (D) { try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ } } });

const base = `http://127.0.0.1:${PORT}`;
const get = async (p) => { try { const r = await fetch(base + p); return { status: r.status, body: { conversations: [], projects: [], ...(await r.json()) } }; } catch { return { status: 0, body: null }; } };
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } return { status: r.status, body: json, text }; };
for (let i = 0; i < 200; i++) { const st = await get('/api/state'); if (st.status === 200 && (st.body.projects || []).length >= 2) break; await sleep(100); }
await sleep(1500);

// ------------------------------------------------------------ the list
let L = (await get('/api/conversations')).body || {};
for (let i = 0; i < 50 && !L.ready; i++) { await sleep(100); L = (await get('/api/conversations')).body || {}; }
const list = L.conversations || [];
const of = (id) => list.find((c) => c.sessionId === id) || {};
check('every conversation of the person\'s and no other, newest first by when it last moved', JSON.stringify(list.map((c) => c.sessionId)) === JSON.stringify(ORDER) && L.total === ORDER.length, JSON.stringify(list.map((c) => [c.sessionId.slice(4, 8), c.title])) + boardLog.slice(-600));
const pages = [];
for (let o = 0; o < 12; o += 4) pages.push(...((await get(`/api/conversations?limit=4&offset=${o}`)).body.conversations || []));
check('page by page: the same list, none twice, none missing', JSON.stringify(pages.map((c) => c.sessionId)) === JSON.stringify(ORDER));
const a = of(S1);
check('what one says: title, assistant, project, folder, branch, a copy, when, its last message as plain words', a.title === 'The reminder comes twice' && a.assistant === 'claude' && a.assistantName === 'Claude Code' && a.project && a.project.id === 'garden' && a.folder === COPY && a.branch === 'reminders' && a.copy === true && Math.abs(Date.parse(a.lastAt) - (Date.now() - 20 * 60000)) < 60000 && a.lastMessage === 'Fixed. It was set once when the app opens and again when the list loads.' && a.lastFrom === 'assistant' && a.state === 'continue', JSON.stringify(a));
check('a copy inside the project, and one beside it with another name: each its project\'s', of(S4).project?.id === 'garden' && of(S4).copy === true && of(S2).project?.id === 'recipes' && of(S2).copy === true, JSON.stringify([of(S4), of(S2)]));
check('Codex: its own title for it, its project, not a copy', of(S3).title === 'The planting calendar' && of(S3).assistant === 'codex' && of(S3).project?.id === 'garden' && of(S3).copy === false, JSON.stringify(of(S3)));
{
  const { titleOf, noWords } = await import('../server/conversations.mjs');
  check('a name with no word in it (a time and the start of a link) is none; a version with words, or one not in Latin letters, is', noWords('9:41: http') && noWords('1.1.0') && !noWords('1.1.0 released') && !noWords('買い物'), '');
  const st = { nameOf: (r) => r.custom || r.ai || null };
  const got = [{ ai: 'BRIEF.md hand-off continuation', prompt: 'Read BRIEF.md and continue', last: 'The reminder no longer comes twice. I added a test.', lastBy: 'assistant' },
    { ai: 'Session continuation', prompt: 'continue', last: 'Make the buttons bigger', lastBy: 'you' }, { ai: 'Continue the timer page', prompt: 'x', last: 'Done.', lastBy: 'assistant' },
    { custom: 'Hand-off', ai: null, prompt: 'x', last: 'Done.', lastBy: 'assistant' }].map((r) => titleOf(st, r));
  check('a title that says only that it goes on gives way to the last thing said; one that says more, or given by hand, stays', JSON.stringify(got) === JSON.stringify(['The reminder no longer comes twice', 'Make the buttons bigger', 'Continue the timer page', 'Hand-off']), JSON.stringify(got));
}
check('no title given: the person\'s first words, or the command they gave', of(S4).title === 'Start the week on Monday' && of(S11).title === '/review the plan', JSON.stringify([of(S4).title, of(S11).title]));
check('a folder that is gone says so, and is still its project\'s', of(S5).state === 'gone' && of(S5).stateWords === 'Its folder is gone' && of(S5).project?.id === 'garden' && of(S10).state === 'gone', JSON.stringify(of(S5)));
check('open in a terminal with no hooks and no id in its arguments: still running there', of(S6).state === 'running' && of(S6).openIn?.ravenry === false && of(S6).lastFrom === 'you', JSON.stringify(of(S6)));
check('a process file a crash left is not believed', of(S2).state === 'continue', JSON.stringify(of(S2)));
check('a project not on the board is named by its folder; the home folder is none', of(S7).project?.id === null && of(S7).project?.name === 'Tax notes' && of(S9).project === null, JSON.stringify([of(S7).project, of(S9).project]));
const P1 = (await get('/api/conversations?projectId=garden')).body;
check('one project\'s: its copies\' conversations with its own', JSON.stringify(P1.conversations.map((c) => c.sessionId)) === JSON.stringify([S1, S3, S4, S5, S11]), JSON.stringify(P1.conversations.map((c) => c.title)));
const P2 = (await get('/api/conversations?added=1&recent=1')).body;
check('the projects on the board only, the last 14 days', P2.total === 7 && P2.recent === 7 && P2.conversations.every((c) => c.project?.id), JSON.stringify([P2.total, P2.recent]));

// ------------------------------------------------------------ the first launch
const F = (await get('/api/setup/projects')).body;
const fp = (n) => F.projects.find((p) => p.path === n) || {};
check('the projects found, last used first, a copy under its project, nothing for home or a folder that is gone', JSON.stringify(F.projects.map((p) => p.path)) === JSON.stringify([C('garden-planner'), C('recipe-box'), path.join(GUARDED, 'diary'), C('tax-notes')]), JSON.stringify(F));
check('each one: its recent conversations, its assistants, its copies, whether it is recent', fp(C('garden-planner')).conversations === 5 && JSON.stringify(fp(C('garden-planner')).assistants) === '["claude","codex"]' && fp(C('garden-planner')).copies === 2 && fp(C('garden-planner')).recent === true && fp(C('recipe-box')).copies === 1 && fp(C('tax-notes')).recent === false && fp(C('tax-notes')).conversations === 0 && fp(C('tax-notes')).allConversations === 1 && fp(C('tax-notes')).name === 'Tax notes', JSON.stringify(F));
check('a folder macOS guards is listed and never asked for', of(S8).state === 'continue' && !boardLog.includes(`for ${GUARDED}`), boardLog.split('\n').filter((l) => /access/.test(l)).join('\n'));

// ------------------------------------------------------------ what was said
const X = (await get(`/api/conversations/chat?sessionId=${S3}`)).body;
check('a past Codex conversation\'s messages: the person\'s words alone, its step, its reply', JSON.stringify((X.items || []).map((i) => [i.kind, i.kind === 'steps' ? i.what : i.text])) === JSON.stringify([['you', 'Print the planting calendar'], ['steps', 'Run npm'], ['reply', 'It prints on one page.']]), JSON.stringify(X));
const Y = (await get(`/api/conversations/chat?sessionId=${S2}`)).body;
check('a past Claude Code one\'s, and nothing for one that is not there', JSON.stringify((Y.items || []).map((i) => i.text)) === JSON.stringify(['Read a recipe from a photo', 'It reads the title and the steps now.']) && (await get(`/api/conversations/chat?sessionId=${uuid(99)}`)).status === 404, JSON.stringify(Y));

// ------------------------------------------------------------ continue
const resume = (projectId, sessionId) => post('/api/sessions/resume', { projectId, sessionId, cols: 100, rows: 30 });
const ran = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n') : []);
const r1 = await resume('recipes', S6);
check('Continue while another terminal has it: refused, and it says it is open', r1.status === 409 && r1.body.open === true && !ran().length, r1.text);
const r2 = await resume('garden', S5);
check('Continue where the folder is gone: says so, starts nothing', r2.status === 409 && /folder is gone/.test(r2.body.error) && !ran().length, r2.text);
const r3 = await resume('recipes', S1);
check('Continue in another project: refused', r3.status === 404 && !ran().length, r3.text);
if (BIN) {
  const two = await Promise.all([resume('garden', S1), resume('garden', S1)]);
  for (let i = 0; i < 100 && !ran().length; i++) await sleep(100);
  await sleep(1000);
  check('a copy outside the project\'s folder continues in its own folder, the same conversation', two.some((r) => r.status === 200 && r.body.projectId === 'garden' && /^ravenry:p/.test(r.body.surfaceId)) && ran()[0] === `${COPY}|--resume ${S1}`, JSON.stringify([two.map((r) => r.text), ran()]));
  const again = await resume('garden', S1);
  check('asked twice at once, then again: one process, the same pane', ran().length === 1 && again.status === 200 && again.body.already === true, JSON.stringify([ran(), again.text]));
  const now = ((await get('/api/conversations')).body.conversations || []).find((c) => c.sessionId === S1) || {};
  check('then it says it is open in Ravenry, and where', now.state === 'open' && now.openIn?.ravenry === true && now.openIn.surfaceId === again.body.surfaceId, JSON.stringify(now));
  const mv = await post('/api/sessions/move', { projectId: 'recipes', sessionId: S6, keep: 'ravenry', cols: 100, rows: 30 });
  for (let i = 0; i < 100 && ran().length < 2; i++) await sleep(100);
  let gone = false; try { process.kill(holder.pid, 0); } catch { gone = true; }
  check('Move here: the other terminal\'s process ends, then it continues here', mv.status === 200 && gone && ran()[1] === `${C('recipe-box')}|--resume ${S6}`, JSON.stringify([mv.text, gone, ran()]));
  const r4 = await resume('garden', S4);
  for (let i = 0; i < 100 && ran().length < 3; i++) await sleep(100);
  check('one the board has events for: in the folder it started in, not the one its last command went to', r4.status === 200 && ran()[2] === `${INNER}|--resume ${S4}`, JSON.stringify([r4.text, ran()]));
  // Its process and its hooks as the real ones report them. Its copy has a name of its own and sits in no project's folder.
  const r5 = await resume('recipes', S2), at = new Date().toISOString(), box = AWAY;
  fs.writeFileSync(PS, JSON.stringify([...JSON.parse(fs.readFileSync(PS, 'utf8')), { pid: 7701, ppid: 1, rssKb: 300000, startedAt: at, command: `claude --resume ${S2}`, cwd: box, env: `TERM_PROGRAM=ravenry RAVENRY_PANE=${String(r5.body.surfaceId).replace('ravenry:', '')}` }]));
  fs.mkdirSync(path.join(MC, 'events'), { recursive: true });
  for (const event of ['SessionStart', 'Stop']) fs.appendFileSync(path.join(MC, 'events', `${S2}.jsonl`), JSON.stringify({ at: new Date(Date.now() + 1500).toISOString(), event, session_id: S2, assistant: 'claude', cwd: box, claude_pid: 7701 }) + '\n');
  let mine = null;
  for (let i = 0; i < 100 && !mine; i++) { await sleep(200); mine = ((await get('/api/state')).body.projects || []).find((p) => (p.sessions || []).some((x) => x.sessionId === S2 && x.surfaceId === r5.body.surfaceId)) || null; }
  check('continued, a copy in no project\'s folder is on the board under its project', mine?.id === 'recipes', JSON.stringify([r5.text.slice(0, 200), mine && mine.id]));
} else console.log('SKIP  Continue in a real pane: set RAVENRYD_BIN to a ravenryd binary');

// A Codex process is known by the conversation file it holds open (lsof), its newest.
const { parseRollouts } = await import('../server/sessions.mjs');
const held = parseRollouts(`p77\nfcwd\nn/x\nf12\nn/h/.codex/sessions/2026/12/30/rollout-2026-12-30T10-00-00-${S3}.jsonl\np78\nfcwd\nn/y\n`);
check('a Codex process names its conversation by the file it holds open', held.get(77) === S3 && !held.has(78));
check('nothing of the history was written', stamp(path.join(HOME, '.claude'), path.join(HOME, '.codex')) === before);
board.kill('SIGTERM');
if (fails) console.log(boardLog.slice(-2000));
else fs.rmSync(T, { recursive: true, force: true });
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
