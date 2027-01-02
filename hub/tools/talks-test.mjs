#!/usr/bin/env node
// Conversations (hub/docs/TALKS.md, server/talks.mjs): one box, from a first thought to a plan to the work. A real
// board on scratch data, stand-in agents (tools/fake-talks-agent.mjs while it reads and answers, the workers' own
// stand-ins once started): never a model run.
//
// Without a daemon: the old open talk moved into the store, what an answer marks, its words without the block, a
// project's name from a sentence, the reading kind of each agent's command.
// With RAVENRYD_BIN: several conversations at once, kept over a restart; a write in the project refused before Start;
// the plan, its changes and a broken one; Start for each agent, on its own session where it can be opened again; a new
// project's folder made at Start only; the work's words and steps in the same conversation; switch, move, delete.
import { withStubMachine } from './test-guard.mjs'; // first: keeps the test off the real ~/.ravenry
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'talks-test-'));
process.env.RAVENRY_HOME = path.join(T, 'unit-home');
fs.mkdirSync(path.join(process.env.RAVENRY_HOME, 'talk'), { recursive: true });
void withStubMachine;

let fails = 0, passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? '  ' + String(detail).slice(0, 1200) : ''}`); if (ok) passes++; else fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const BLOCK = (o) => `BLOCK ${JSON.stringify(o)}`;
const STEPS = [
  { id: 'new', kind: 'do', text: 'Show the week as one list', detail: 'src/week.js', arms: [], choices: [], rule: '' },
  { id: 'new', kind: 'done', text: 'The tests pass', detail: '', arms: [], choices: [], rule: '' },
];
const PLAN = { title: 'Show the week as one list', goal: 'The week is one list.', steps: STEPS };

// ------------------------------------------------------------ the modules
{
  const talk = await import('../server/talk.mjs');
  const talks = await import('../server/talks.mjs');
  const runners = await import('../server/talkrunners.mjs');
  const old = { version: 1, lead: { assistant: 'claude', model: 'opus' }, names: { 'claude:opus': 'Opus 5.5' }, talks: [{ id: 't0', startedAt: '2026-12-01T10:00:00.000Z', endedAt: '2026-12-01T11:00:00.000Z' }],
    items: [{ id: 'ti1', kind: 'decided', text: 'One list', talk: 't1', at: '2027-01-01T10:01:00.000Z', from: { reply: 'm2' } }],
    open: { id: 't1', startedAt: '2027-01-01T10:00:00.000Z', switched: false, session: { assistant: 'claude', id: 'sess-1', transcript: null, caps: [] },
      messages: [{ id: 'm1', kind: 'you', text: 'What about the week?', at: '2027-01-01T10:00:00.000Z', pictures: [{ name: 'a.png', path: '/x/a.png' }] }, { id: 'm2', kind: 'reply', text: 'One list.', at: '2027-01-01T10:01:00.000Z', partial: false, assistant: 'claude', model: { id: 'opus', name: 'Opus 5.5' } }] } };
  fs.writeFileSync(talk.FILE, JSON.stringify(old));
  talk._reset();
  const rows = talks.rows();
  const v = talks.view('t1');
  check('the open talk of before is one of the conversations: its words, its pictures, its session, what was decided', rows.length === 1 && rows[0].id === 't1' && rows[0].title === 'What about the week?' && v.messages.length === 2 && v.messages[0].pictures[0] === 'a.png' && v.decided[0].text === 'One list' && talk.thread('t1').session.id === 'sess-1', JSON.stringify(v));
  check('it is still the open talk for the apps of today', talk.view().open === true && talk.view().talk.messages.length === 2 && talk.view().items.length === 1);
  check('moved without loss: its own file, talk.json without it, the old one kept beside', read(path.join(talk.THREADS, 't1.json')).messages.length === 2 && !('open' in read(talk.FILE)) && read(talk.FILE).current === 't1' && JSON.stringify(read(path.join(talk.DIR, 'talk.v1.json'))) === JSON.stringify(old));
  talk._reset();
  check('read again after a restart: the same, once', talks.rows().length === 1 && talks.view('t1').messages.length === 2);

  check('an answer\'s words come without its block, also while it is being written', talks.shown('Here it is.\n\n```ravenry\n{"a":1}\n```') === 'Here it is.' && talks.shown('Here it is.\n```rav') === 'Here it is.' && talks.shown('Here it is.\n```ravenry\n{"a"') === 'Here it is.' && talks.shown('Code:\n```js\nx\n```') === 'Code:\n```js\nx\n```');
  check('a block that is not JSON is an error in words', /not JSON/.test(talks.blockOf('x\n```ravenry\n{"a":\n```').error) && talks.blockOf('no block').data === null);
  check('a new project\'s name from a sentence', talks.nameFrom('Make a packing list I can share with the others.') === 'Packing list' && talks.nameFrom('I want to build a tiny synth for my son') === 'Tiny synth' && talks.nameFrom('') === 'New project', [talks.nameFrom('Make a packing list I can share with the others.'), talks.nameFrom('I want to build a tiny synth for my son')].join());

  const o = { dir: path.join(T, 'room'), model: null, session: null, system: 'never sent', projects: ['/p'], reads: true };
  const cmd = (k) => runners.commandOf(k, { ...o, bin: `/bin/${k}`, newSession: k === 'claude' ? 'n1' : null });
  const c = cmd('claude').argv;
  check('claude reads only: reading tools alone, no command, no words in its system prompt', c[c.indexOf('--tools') + 1] === 'Read,Glob,Grep,WebFetch,WebSearch' && !c.includes('--append-system-prompt') && /Bash/.test(c[c.indexOf('--disallowedTools') + 1]) && cmd('claude').sandbox === 'ravenry', c.join(' '));
  const x = cmd('codex').argv.join(' ');
  check('codex reads only: its read-only sandbox, no folder to write, no network for its commands', x.includes('sandbox_mode="read-only"') && !/"write"/.test(x) && !/network_access=true/.test(x), x);
  const oc = JSON.parse(cmd('opencode').env.OPENCODE_CONFIG_CONTENT).permission;
  check('opencode reads only: no edit, no command, no other agent', oc.edit === 'deny' && oc.bash === 'deny' && oc.task === 'deny' && cmd('opencode').sandbox === 'ravenry', JSON.stringify(oc));
  const ag = JSON.parse(cmd('antigravity').files[0][1]).permissions.deny;
  check('antigravity reads only: commands and writes denied', ag.includes('command(*)') && ag.includes('write_file(*)') && cmd('antigravity').sandbox === 'ravenry', JSON.stringify(ag));
  check('what an agent did, in a line', runners.didWords('Bash', { command: "/bin/zsh -lc 'cat src/a.js'" }).text === 'Read' && runners.didWords('Edit', { file_path: 'a' }).text === 'Edited' && runners.didWords('Bash', { command: 'npm test' }).text === 'Ran' && runners.didWords('mystery', {}) === null);
  // A question is written once: on its card, never again at the end of what the work said.
  const Q = 'Does the week start today or on Monday?', C = ['Today', 'Monday'];
  check('a message that only repeats the question its card asks is not shown', talks.withoutAsk(Q, Q, C) === '' && talks.withoutAsk(`Step 1, a question for you:\n\n**${Q}**\n\n- A. Today\n- B. Monday`, Q, C) === '', JSON.stringify([talks.withoutAsk(`Step 1, a question for you:\n\n**${Q}**\n\n- A. Today\n- B. Monday`, Q, C)]));
  check('what else it said before the question stays', talks.withoutAsk(`I read the list of plants.\n\n${Q}`, Q, C) === 'I read the list of plants.');
  const why = 'Does the week start today or on Monday? Monday makes the cactus show twice.', other = 'The list is written.';
  check('what a message adds to the question is kept, and one with no question is whole', talks.withoutAsk(why, Q, C) === 'Monday makes the cactus show twice.' && talks.withoutAsk(other, Q, C) === other && talks.withoutAsk('Today.', Q, C) === 'Today.');
  const re = 'Before I write the list, which day should it start on: today (Saturday 2 January) or Monday (4 January)?';
  check('the same question in other words is not shown either, and what came before it stays', talks.withoutAsk(re, Q, C) === '' && talks.withoutAsk(`I read the list. ${re}`, Q, C) === 'I read the list.' && talks.withoutAsk(`I read week.txt. ${re} I write it once you answer.`, Q, C) === 'I read week.txt. I write it once you answer.', JSON.stringify([talks.withoutAsk(re, Q, C), talks.withoutAsk(`I read the list. ${re}`, Q, C)]));
  check('another question that names the choices is kept', ['Is the shop open today or Monday?', 'Should the list start today?'].every((x) => talks.withoutAsk(x, Q, ['Today', 'Monday']) === x), '');
  // What only keeps the plan is no line of what it did.
  const own = (name, input) => talks.ownCall(runners.didWords(name, input), name, input, { plan: '/p/garden/BRIEF.md', folder: '/w/garden-list' });
  const sh = (command) => own('Bash', { command });
  check('reads and edits of the plan, the ravenry command and the time read for it are never lines', own('Read', { file_path: '/p/garden/BRIEF.md' }) && own('Edit', { file_path: '/p/garden/BRIEF.md' }) && own('Read', { file_path: '/w/garden-list/BRIEF.md' }) && own('Grep', { pattern: 'Plan', path: '/p/garden/BRIEF.md' })
    && sh('ravenry ask "Which day?" --options "a|b"') && sh('date +%H:%M') && sh('cat /p/garden/BRIEF.md') && sh('cd /p/garden && grep -n Plan BRIEF.md /p/garden/BRIEF.md | head -5'));
  const kept = { read: own('Read', { file_path: '/w/garden-list/week.js' }), edit: own('Edit', { file_path: '/p/garden/src/BRIEF.md' }), test: sh('npm test'), both: sh('cat /p/garden/BRIEF.md && rm week.js'), more: sh('cat /p/garden/BRIEF.md src/week.js'), out: sh('cat /p/garden/BRIEF.md > week.js'), hidden: sh('ravenry ask "$(rm week.js)"'), commit: sh('git add week.js && date') };
  check('everything else it does is a line, also beside them in one command', Object.values(kept).every((x) => x === false), JSON.stringify(kept));
  talk._reset();
}
{
  // What Start allows without asking (docs/WORKERS.md): this plan, this copy, a plain commit, and nothing wider.
  const { startedRules } = await import('../server/startedrules.mjs');
  const { execFileSync } = await import('node:child_process');
  const base = fs.realpathSync(fs.mkdtempSync(path.join(T, 'rules-')));
  const repo = path.join(base, 'copy'), plan = path.join(base, 'BRIEF.md');
  fs.mkdirSync(repo); fs.writeFileSync(plan, '');
  execFileSync('git', ['init', '-q', repo], { env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } });
  const hooks = path.join(repo, '.git', 'hooks');
  // A repository's own folder keeps its hooks inside it, which a rule never trusts: the copy is a worktree of it.
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { stdio: 'ignore' });
  fs.writeFileSync(path.join(repo, 'a'), ''); git('add', 'a'); git('commit', '-qm', 'a');
  const tree = path.join(base, 'tree'); git('worktree', 'add', '-q', tree);
  const r = startedRules({ assistant: 'claude', plan, copy: tree });
  const OWN = ['ask', 'pick', 'approve', 'checkpoint', 'next'].map((c) => `Bash(ravenry ${c} *)`);
  check('Start allows the plan, Ravenry\'s own questions, edits in the copy, git add and git commit: exactly those', r.allow.join('\n') === [`Read(/${plan})`, `Edit(/${plan})`, ...OWN, `Edit(/${tree}/**)`, 'Bash(git add *)', 'Bash(git commit *)'].join('\n'), r.allow.join('\n'));
  check('a command hidden in one of them still asks', ['$(', '`', '<(', '>('].every((h) => r.ask.includes(`Bash(git commit *${h}*)`) && r.ask.includes(`Bash(ravenry ask *${h}*)`)));
  check('without a copy of its own: no edit and no commit', !startedRules({ assistant: 'claude', plan, copy: null }).allow.some((x) => /git|\*\*/.test(x)));
  fs.mkdirSync(hooks, { recursive: true }); fs.writeFileSync(path.join(hooks, 'pre-commit'), '#!/bin/sh\n', { mode: 0o755 });
  check('a repository that runs something at a commit: a commit asks', !startedRules({ assistant: 'claude', plan, copy: tree }).allow.some((x) => /git/.test(x)));
  fs.rmSync(path.join(hooks, 'pre-commit')); git('config', 'core.hooksPath', path.join(tree, 'hooks'));
  check('its hooks kept inside the copy, where the agent writes: a commit asks', !startedRules({ assistant: 'claude', plan, copy: tree }).allow.some((x) => /git/.test(x)));
  check('a folder whose name would be a pattern gives no rule', !startedRules({ assistant: 'claude', plan: '/x/a*/BRIEF.md', copy: '/x/[b]' }).allow.some((x) => /^(Read|Edit)/.test(x)));
  check('the other agents: no rule, they ask as before', ['codex', 'opencode', 'antigravity'].every((k) => startedRules({ assistant: k, plan, copy: tree }) === null));
}

const BIN = process.env.RAVENRYD_BIN;
if (!BIN) {
  console.log('SKIP  the live part: set RAVENRYD_BIN to a ravenryd binary');
  console.log(fails ? `\n${fails} failed` : `\nall ${passes} passed`);
  process.exit(fails ? 1 : 0);
}

// ------------------------------------------------------------ a board
const { startWorkerBoard, until } = await import('./worker-fixture.mjs');
const FDIR = path.join(T, 'turns');
fs.mkdirSync(FDIR, { recursive: true });
// The project lives in the system's temporary folder: a test makes worktrees of scratch repositories only.
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rvtalks-')));
const GARDEN = path.join(TMP, 'garden');
const WHO = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_NOSYSTEM: '1' };
fs.mkdirSync(path.join(GARDEN, 'src'), { recursive: true });
fs.writeFileSync(path.join(GARDEN, 'README.md'), '# Garden\n');
fs.writeFileSync(path.join(GARDEN, 'BRIEF.md'), '# Garden\n\nGoal: Plants get water.\n\n## Next step\nNothing yet.\n');
const git = (...a) => execFileSync('git', ['-C', GARDEN, ...a], { env: { ...process.env, ...WHO }, encoding: 'utf8' }).trim();
git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-q', '-m', 'First');
const AGY_HOME = path.join(T, 'agy-home');
const wrap = (k) => {
  const f = path.join(T, `talks-${k}`);
  fs.writeFileSync(f, `#!/bin/sh\nexport FAKE_KIND=${k} FAKE_DIR='${FDIR}' FAKE_PROJ='${GARDEN}' FAKE_AGY_HOME='${AGY_HOME}'\nexec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-talks-agent.mjs')}' "$@"\n`, { mode: 0o755 });
  return f;
};
const B = await startWorkerBoard({ T, bin: BIN, briefs: ['song-book'], env: {
  // A version Ravenry was not tried on: its note on the Desk is never a wait of a conversation.
  ...WHO, FAKE_STREAM_VERSION: '2.9.9', RAVENRY_TALK_CLAUDE: wrap('claude'), RAVENRY_TALK_CODEX: wrap('codex'), RAVENRY_TALK_OPENCODE: wrap('opencode'), RAVENRY_TALK_AGY: wrap('antigravity'),
} });
const done = (code) => { B.stop(); fs.rmSync(TMP, { recursive: true, force: true }); process.exit(code); };
process.on('uncaughtException', (e) => { console.error(e); console.log(B.log().split('\n').filter((l) => /talk|error|Error/.test(l)).slice(-15).join('\n')); done(1); });
process.on('unhandledRejection', (e) => { throw e; });
const get = async (p) => { const r = await fetch(B.base + p); return { status: r.status, body: await r.json().catch(() => null) }; };
const post = (a, b) => B.post(`/api/talks/${a}`, b);
const one = async (id) => ((await get(`/api/talks/one?id=${id}`)).body || {}).talk;
const rowsNow = async () => (await B.state()).talks.rows;
const rowOf = async (id) => (await rowsNow()).find((r) => r.id === id);
const at = (id, state, ms = 15000) => until(async () => { const t = await one(id); return t && t.state === state ? t : null; }, ms);
const answered = (id, n = 1) => until(async () => { const t = await one(id); return t && t.state !== 'answering' && t.messages.filter((m) => m.kind === 'reply').length >= n ? t : null; });
const turns = (k) => fs.readdirSync(FDIR).filter((f) => f.startsWith(`${k}-`) && f.endsWith('.json')).sort((a, b) => parseInt(a.split('-')[1]) - parseInt(b.split('-')[1])).map((f) => read(path.join(FDIR, f)));
const go = () => fs.writeFileSync(path.join(FDIR, 'go'), '');
const PARENT = path.join(B.home, 'Projects');

// The project of these tests, on the board.
const reg = read(path.join(B.mc, 'projects.json'));
reg.settings.projectsRoot = PARENT;
reg.projects.push({ id: 'garden', name: 'Garden', folder: GARDEN, workspaces: [], brief: 'BRIEF.md', kind: 'web' });
fs.writeFileSync(path.join(B.mc, 'projects.json'), JSON.stringify(reg));
await until(async () => (await B.state()).projects.some((p) => p.id === 'garden'));

// ------------------------------------------------------------ talking
const bad = await post('new', { text: ' ' });
check('nothing said: refused, and no conversation is left', bad.status === 400 && (await get('/api/talks')).body.rows.length === 0, JSON.stringify(bad));
const t0 = Date.now();
const n1 = await post('new', { text: 'How could the watering page be easier? SLOW', project: 'garden' });
const a = n1.body.talk;
check('Send makes a conversation at once: in its project, answering, on the agent chosen last', n1.status === 200 && a.state === 'answering' && a.project.name === 'Garden' && a.agent.id === 'claude' && a.title.startsWith('How could the watering page') && a.can.stop && !a.can.say && Date.now() - t0 < 3000, JSON.stringify(n1));
const n2 = await post('new', { text: 'What is a good name for a cat?', agent: 'codex' });
const b = await answered(n2.body.talk.id);
check('another one at once, with no project, on another agent: it answers while the first still does', b && b.project === null && b.agent.id === 'codex' && b.messages[1].text === 'codex answer 1.' && b.state === 'idle' && b.says === 'Answered' && (await rowOf(a.id)).state === 'answering', JSON.stringify(b));
const live = await until(async () => { const r = await rowOf(a.id); return r.did ? r : null; });
check('what it reads shows as it does it', live && live.says === 'Read README.md' && live.did.text === 'Read README.md' && (await one(a.id)).doing.lines[0].code === 'README.md', JSON.stringify(live));
go();
const a1 = await answered(a.id);
check('the answer, and how many files it read', a1 && a1.messages[1].text === 'claude answer 1.' && a1.messages[1].read === 1 && a1.plan === null && a1.state === 'idle', JSON.stringify(a1));
const t1 = turns('claude')[0];
check('it is told where the project is and that nothing changes before Start; it runs in its own folder, with no way to the board', t1.prompt.includes(GARDEN) && /before they press Start/.test(t1.prompt) && t1.cwd.includes(path.join('talk', 'rooms', a.id)) && t1.readme === '# Garden\n' && !t1.env.includes('RAVENRY_TALK_TOKEN') && !t1.env.includes('RAVENRY_HUB_URL'), JSON.stringify(t1));
check('the kind of a project is a label: never told to an agent', !/Kind:|kind of project|\bweb\b project/.test(t1.prompt));

// ------------------------------------------------------------ nothing is written before Start
for (const k of ['claude', 'codex', 'opencode', 'antigravity']) {
  const r = await post('new', { text: 'TRY write', project: 'garden', agent: k });
  await answered(r.body.talk.id);
  const rec = turns(k).pop();
  // Codex runs in its own sandbox (this stand-in has none of it): its command line says it, and a real turn proved it (docs/TALKS.md).
  const ok = k === 'codex' ? rec.argv.includes('sandbox_mode="read-only"') : Object.values(rec.tries).length === 3 && Object.values(rec.tries).every((x) => x === 'EPERM' || x === 'EACCES');
  // Only macOS has the sandbox around the other three; elsewhere they have no tool that writes (above).
  if (k !== 'codex' && process.platform !== 'darwin') console.log(`SKIP  ${k} writing in the project: the sandbox is macOS's`);
  else check(`before Start, ${k} writing in the project is refused${k === 'codex' ? ' (by its own read-only sandbox)' : ''}`, ok && (k === 'codex' || !fs.existsSync(path.join(GARDEN, 'by-the-agent.txt'))), JSON.stringify(rec.tries) + rec.argv.join(' ').slice(0, 300));
  fs.rmSync(path.join(GARDEN, 'by-the-agent.txt'), { force: true });
  fs.rmSync(path.join(GARDEN, 'src', 'by-the-agent.txt'), { force: true });
  fs.writeFileSync(path.join(GARDEN, 'README.md'), '# Garden\n');
  await post('delete', { id: r.body.talk.id });
}
check('the project is as it was', git('status', '--porcelain') === '', git('status', '--porcelain'));

// ------------------------------------------------------------ the plan
const early = await post('start', { id: a.id, rev: 1 });
check('no plan yet: nothing to start', early.status === 409);
await post('say', { id: a.id, text: `Let's do the list. ${BLOCK({ decided: ['One list for the week'], open: ['Water with one tap'], plan: PLAN, tasks: [{ title: 'Water with one tap', text: 'Add a button that waters a plant.' }] })}` });
const a2 = await answered(a.id, 2);
check('a plan shows in the conversation: ready, never a wait on the person', a2 && a2.state === 'plan' && a2.says === 'Plan ready: 2 steps' && a2.waiting === null && a2.plan.rev === 1 && a2.plan.steps.length === 2 && a2.plan.steps.every((s) => s.state === 'open' && s.mark === null) && a2.messages[3].plan === 1 && a2.can.start, JSON.stringify(a2));
check('the block itself is never shown', !JSON.stringify(a2.messages.filter((m) => m.kind === 'reply')).includes('ravenry'));
check('what was decided and what is still open', a2.decided.map((i) => i.text).join() === 'One list for the week' && a2.open.map((i) => i.text).join() === 'Water with one tap');
check('an answer come while nobody reads it is a new one, until the conversation is opened', (await rowOf(b.id)).unread === true && (await B.post('/api/desk/seen', { key: `talk:${b.id}`, mark: '', device: 'mac' })).status === 200 && (await until(async () => (await rowOf(b.id)).unread === false)) && (await rowOf(a.id)).unread === false, JSON.stringify((await rowsNow()).map((x) => [x.title, x.state, x.unread])));
const t2 = turns('claude').pop();
check('the same session goes on', t2.resumed && t2.session === t1.session && !t2.prompt.includes(GARDEN), t2.prompt);
const other = a2.others[0] && await one(a2.others[0].id);
check('another task gets a conversation of its own, sent by nobody yet', other && other.title === 'Water with one tap' && other.opening === 'Add a button that waters a plant.' && other.state === 'idle' && other.says === 'Not sent yet' && other.from.id === a.id && other.project.id === 'garden' && other.messages.length === 0, JSON.stringify(other));
check('nothing in the project changed', git('status', '--porcelain') === '' && !fs.readFileSync(path.join(GARDEN, 'BRIEF.md'), 'utf8').includes('## Plan'));

const s1 = a2.plan.steps[0].id, s2 = a2.plan.steps[1].id;
await post('say', { id: a.id, text: `Today first. ${BLOCK({ settled: ['Water with one tap'], plan: { ...PLAN, steps: [{ ...STEPS[0], id: s1, text: 'Show today first' }, { ...STEPS[0], text: 'Then the other days' }, { ...STEPS[1], id: s2 }] } })}` });
const a3 = await answered(a.id, 3);
check('talking more changes the plan: a new revision, what is new and what changed marked', a3.plan.rev === 2 && a3.plan.steps.map((s) => s.mark).join() === 'changed,new,' && a3.plan.steps[0].id === s1, JSON.stringify(a3.plan));
check('an open one answered is off the list', a3.open.length === 0);
const late = await post('start', { id: a.id, rev: 1 });
check('Start on a plan that changed since is refused', late.status === 409 && late.body.code === 'changed');
const ed = await post('plan', { id: a.id, remove: a3.plan.steps[1].id });
check('the person takes a step out themselves, no model run', ed.status === 200 && ed.body.talk.plan.steps.length === 2 && ed.body.talk.plan.rev === 3 && turns('claude').length === 4, `${turns('claude').length} ${JSON.stringify(ed.body)}`);
await post('say', { id: a.id, text: `Again. BADBLOCK ${JSON.stringify({ plan: PLAN })}` });
const a4 = await answered(a.id, 4);
const back = turns('claude').slice(-2);
check('the agent is told the plan as the person left it', back[0].prompt.includes('the person changed the plan themselves'));
check('a plan that cannot be read goes back once by itself; the person sees one answer', back.length === 2 && back[1].prompt.startsWith('Ravenry could not read') && a4.messages.filter((m) => m.kind === 'reply').length === 4 && a4.plan.rev === 4 && a4.messages.at(-1).error === null, JSON.stringify(a4.messages.at(-1)));

// ------------------------------------------------------------ switch, name, move, stop, restart
const sw = await post('agent', { id: b.id, agent: 'opencode' });
check('another agent answers from here, said in the conversation', sw.status === 200 && sw.body.talk.agent.id === 'opencode' && sw.body.talk.messages.at(-1).kind === 'switch');
await post('say', { id: b.id, text: 'And for a dog?' });
const b2 = await answered(b.id, 2);
const tb = turns('opencode').pop();
check('it reads the conversation so far first', b2 && !tb.resumed && tb.prompt.includes('What is a good name for a cat?') && tb.prompt.includes('codex answer 1.'), tb.prompt.slice(-400));
check('a new conversation starts with the agent chosen last', (await get('/api/talks')).body.agent.id === 'opencode');
const nm = await post('name', { id: b.id, title: 'Pet names' });
check('its name, given by the person', nm.body.talk.title === 'Pet names' && (await post('name', { id: b.id, title: '' })).body.talk.title === 'What is a good name for a cat?');
const mv = await post('move', { id: b.id, project: 'garden' });
await post('say', { id: b.id, text: 'Look there. SLOW' });
check('moved to a project: said in the conversation, and the agent is told where to read', mv.body.talk.project.id === 'garden' && mv.body.talk.messages.at(-1).kind === 'moved' && await until(() => turns('opencode').pop().prompt.includes(GARDEN)), JSON.stringify(mv.body));
await sleep(200);
await post('stop', { id: b.id });
const b3 = await answered(b.id, 3);
check('Stop stops the answer', b3 && b3.state === 'idle' && b3.messages.at(-1).error === 'You stopped it.', JSON.stringify(b3 && b3.messages.at(-1)));
await B.restart();
await until(async () => (await rowsNow()).length === 3, 30000);
const kept = await one(a.id);
check('kept over a restart: words, plan, lists, and since when', kept && kept.messages.length === a4.messages.length && kept.plan.rev === 4 && kept.decided.length === 1 && kept.state === 'plan' && kept.since === a4.since, JSON.stringify(kept && [kept.since, a4.since]));

// ------------------------------------------------------------ Start
const st = await post('start', { id: a.id, rev: 4 });
const s = st.body.talk;
check('Start: the same conversation is at work, on a branch of its own', st.status === 200 && s.id === a.id && s.state === 'working' && s.branch && s.messages.at(-1).kind === 'started' && s.messages.length === kept.messages.length + 1 && s.can.stop && !s.can.delete && !s.can.move, JSON.stringify(st));
const twice = await post('start', { id: a.id, rev: 4 });
check('a second Start is refused', twice.status === 409);
const begun = await until(async () => { const t = await one(a.id); return t.state === 'waiting' && t.waiting.kind === 'reply' ? t : null; }, 30000);
check('it stopped with no question: it answered, and waits for the next message', !!begun && begun.says === 'Answered' && begun.messages.at(-1).work === true, JSON.stringify(begun && begun.messages.at(-1)));
await post('say', { id: a.id, text: 'Now the probe.' });
const ask = await until(async () => { const t = await one(a.id); return t.state === 'waiting' && t.waiting.kind === 'command' ? t : null; }, 20000);
check('it waits on the person for a command, with the card to answer', ask && ask.waiting.kind === 'command' && ask.waiting.card && (await B.cards()).some((c) => c.id === ask.waiting.card), JSON.stringify(ask && [ask.state, ask.says, ask.waiting]));
const cl = B.flog();
const w0 = cl.find((x) => x.mode === 'print');
check('claude: its own session, opened again in the work\'s folder', w0 && w0.argv.includes('--resume') && w0.argv[w0.argv.indexOf('--resume') + 1] === t1.session, JSON.stringify(w0));
const rec = read(path.join(B.mc, 'workers', 'workers.json')).workers.at(-1);
const first = fs.readFileSync(path.join(B.mc, 'workers', rec.id, 'prompt.txt'), 'utf8');
{
  const from = w0.argv.indexOf('--allowedTools') + 1, allowed = w0.argv.slice(from, from + w0.argv.slice(from).findIndex((x) => x.startsWith('--'))), set = w0.argv.includes('--settings') ? JSON.parse(w0.argv[w0.argv.indexOf('--settings') + 1]) : {};
  const copy = fs.realpathSync(rec.cwd);
  check('started with Start: its plan, its copy and a plain commit are allowed, for this run alone', allowed.includes(`Edit(/${path.join(GARDEN, 'BRIEF.md')})`) && allowed.includes(`Edit(/${copy}/**)`) && allowed.includes('Bash(git commit *)') && set.permissions.ask.includes('Bash(git commit *$(*)'), JSON.stringify([w0.argv, copy]));
  check('never a mode that skips what asks', !w0.argv.some((x) => /skip-permissions|bypassPermissions|acceptEdits|dontAsk/.test(x)));
  check('nothing of it is written in the project or its copy', !fs.existsSync(path.join(GARDEN, '.claude')) && !fs.existsSync(path.join(rec.cwd, '.claude')));
  check('brought back after its process ended: the same rules', JSON.stringify(rec.rules || null) === JSON.stringify({ allow: rec.rules.allow, ask: rec.rules.ask }) && rec.rules.allow.length > 6);
}
check('claude: told it may change files now, and to read the project\'s own rules', /I pressed Start/.test(first) && /CLAUDE\.md/.test(first) && rec.cwd !== GARDEN && rec.cwd.includes('garden'), `${rec.cwd} ${first.slice(0, 300)}`);
const stw = (await B.state()).works.find((w) => w.id === s.work);
check('the piece of work names its conversation, one row for both', stw && stw.talk === a.id && ask.work === stw.id);
const card = (await B.cards()).find((c) => c.id === ask.waiting.card);
const ans = await B.post('/api/checkpoints/answer', { id: card.id, approve: true });
const said = await until(async () => { const t = await one(a.id); return t.messages.at(-1).kind === 'reply' && t.messages.at(-1).work ? t : null; }, 20000);
check('what the work says comes in the same conversation, under what was said before', said && said.messages[0].text.startsWith('How could the watering page') && said.messages.at(-1).work, JSON.stringify([ans, said && said.messages.slice(-2)]));
const ids = said.messages.map((m) => m.id);
check('the same ids on every read', (await one(a.id)).messages.slice(0, ids.length).map((m) => m.id).join() === ids.join() && new Set(ids).size === ids.length);
const rest = await at(a.id, 'waiting');
check('it stopped: it waits for the next message, at step 1 of 2', rest && rest.waiting.kind === 'reply' && rest.step.n === 1 && rest.step.of === 2 && rest.plan.startedAt && rest.did && rest.can.agent, JSON.stringify(rest && [rest.says, rest.waiting, rest.step, rest.did]));
await post('say', { id: a.id, text: 'Use the blue one.' });
const heard = await until(async () => { const t = await one(a.id); return t.messages.at(-1).kind === 'reply' && /Use the blue one/.test(t.messages.at(-1).text) ? t : null; });
check('the next message reaches the agent at work, and shows once', heard && heard.messages.filter((m) => m.kind === 'you' && m.text === 'Use the blue one.').length === 1, JSON.stringify(heard && heard.messages.slice(-3)));
const del0 = await post('delete', { id: a.id });
check('not deleted while its work is unfinished', del0.status === 409);

// Another agent goes on with the work.
await until(async () => (await one(a.id)).can.agent);
await post('agent', { id: a.id, agent: 'opencode' });
await post('say', { id: a.id, text: 'Go on from there.' });
const sent = await until(() => B.olog().map((x) => x.got && x.got.body && x.got.body.parts && x.got.body.parts[0].text).filter(Boolean).at(-1), 20000);
check('another agent goes on with the work: it reads the conversation first, in the same folder', sent && sent.includes('How could the watering page be easier?') && sent.includes('Go on from there.') && read(path.join(B.mc, 'workers', 'workers.json')).workers.at(-1).cwd === rec.cwd, String(sent).slice(0, 500));

// The plan done on paper, its checks proven: the work is done or waits for a look.
const briefOf = () => fs.readFileSync(path.join(GARDEN, 'BRIEF.md'), 'utf8');
check('the plan is in the project once', briefOf().split('### Show the week as one list').length === 2);

// ------------------------------------------------------------ Start for each other agent
for (const k of ['codex', 'opencode', 'antigravity']) {
  const r = await post('new', { text: `The week, please. ${BLOCK({ plan: { ...PLAN, title: `Week with ${k}` } })}`, project: 'garden', agent: k });
  const t = await answered(r.body.talk.id);
  check(`${k}: a clear request gets its plan straight away`, t && t.state === 'plan', JSON.stringify(t));
  const own = turns(k).pop().session;
  const x = await post('start', { id: t.id, rev: 1 });
  check(`${k}: started`, x.status === 200, JSON.stringify(x.body));
  const wk = read(path.join(B.mc, 'workers', 'workers.json')).workers.at(-1);
  if (k === 'codex') {
    const g1 = await until(() => { const l = B.clog().map((y) => y.got).filter(Boolean); return l.find((y) => y.method === 'turn/start') ? l : null; }, 20000) || [];
    const res = g1.find((y) => y.method === 'thread/resume'), eph = g1.find((y) => y.method === 'thread/start'), ts = g1.find((y) => y.method === 'turn/start');
    check('codex: its own thread, opened again in the work\'s folder', res && res.params.threadId === own && ts.params.threadId === own && wk.session === own, JSON.stringify(g1.map((y) => [y.method, y.params && y.params.threadId])));
    check('codex: and out of the read-only sandbox it talked in: the person\'s own, read off an empty thread never kept', eph && eph.params.ephemeral === true && ts.params.sandboxPolicy && ts.params.sandboxPolicy.type === 'workspaceWrite' && ts.params.approvalPolicy === 'on-request', JSON.stringify(ts && ts.params).slice(0, 500));
  } else if (k === 'opencode') {
    const q = await until(() => B.olog().map((y) => y.got && y.got.body && y.got.body.parts && y.got.body.parts[0].text).filter((y) => y && y.includes('Week with opencode')).at(-1), 20000);
    check('opencode: a new session, which reads the conversation first', q && q.includes('The week, please.') && q.includes('I pressed Start') && !wk.session?.includes(own), String(q).slice(0, 400));
  } else {
    const ld = await until(() => B.alog().map((y) => y.got).find((y) => y && y.method === 'session/load'), 20000);
    check('antigravity: its own conversation, opened again in the work\'s folder', ld && ld.params.sessionId === own && ld.params.cwd === wk.cwd, JSON.stringify(ld));
  }
}

// ------------------------------------------------------------ a new project
const np = await post('new', { text: `Make a packing list I can share. ${BLOCK({ plan: { ...PLAN, title: 'A packing list' } })}`, newProject: { label: 'App', rules: 'Ask before you add a package.\n\nNever send anything by mail.' }, agent: 'claude' });
const p1 = await answered(np.body.talk.id);
check('in a new project: named from the sentence, its folder said, nothing made', p1 && p1.newProject.name === 'Packing list' && /packing-list$/.test(p1.newProject.folder) && p1.state === 'plan' && !fs.existsSync(path.join(PARENT, 'packing-list')) && !p1.can.needsProject, JSON.stringify(p1 && p1.newProject));
const ps = await post('start', { id: p1.id, rev: 1 });
check('its folder is made at Start, and the work starts there', ps.status === 200 && ps.body.talk.project.name === 'Packing list' && ps.body.talk.newProject === null && fs.existsSync(path.join(PARENT, 'packing-list')), JSON.stringify(ps.body));
const npRules = (() => { try { return fs.readFileSync(path.join(PARENT, 'packing-list', 'CLAUDE.md'), 'utf8'); } catch { return ''; } })();
check('what its agents should always or never do is written in it, a line each', /^- .*Ask before you add a package\./m.test(npRules) && /^- .*Never send anything by mail\./m.test(npRules), npRules);
const taken = await post('new', { text: 'Another', newProject: { name: 'Packing list' } });
check('a name already taken is refused in words, nothing made', taken.status === 409 && taken.body.code === 'project', JSON.stringify(taken.body));
const none = await post('new', { text: `A plan with no place. ${BLOCK({ plan: PLAN })}` });
const nt = await answered(none.body.talk.id);
const noP = await post('start', { id: nt.id, rev: 1 });
check('with no project, Start asks for one', nt.can.needsProject && noP.status === 409 && noP.body.code === 'project', JSON.stringify(noP.body));

// ------------------------------------------------------------ done, and after
// The plan's steps ticked with their proofs, as the work writes them.
const tick = (file, title) => {
  const md = fs.readFileSync(file, 'utf8');
  const i = md.indexOf(`### ${title}`);
  const j = md.indexOf('\n## ', i);
  const hm = new Date().toTimeString().slice(0, 5);
  fs.writeFileSync(file, md.slice(0, i) + md.slice(i, j < 0 ? undefined : j).replace(/^- \[ \] (.*)$/gm, `- [x] $1\n  - Proof: 12 tests pass (${hm})`) + (j < 0 ? '' : md.slice(j)));
};
await until(async () => { const t = await one(p1.id); return t.state === 'waiting' ? t : null; }, 20000);
tick(path.join(PARENT, 'packing-list', 'BRIEF.md'), 'A packing list');
const dn = await at(p1.id, 'done', 20000);
check('every step done, nothing to put together: done, said when', dn && /^Done at \d\d:\d\d$/.test(dn.says) && dn.plan.steps.every((x) => x.state === 'done') && dn.can.delete && dn.can.say, JSON.stringify(dn && [dn.says, dn.plan]) + JSON.stringify(await rowOf(p1.id)));
const fin = await post('new', { text: `Blue list. ${BLOCK({ plan: { ...PLAN, title: 'A blue list' } })}`, project: 'garden', agent: 'claude' });
const f1 = await answered(fin.body.talk.id);
await post('start', { id: f1.id, rev: 1 });
await until(async () => { const t = await one(f1.id); return t.state === 'waiting' ? t : null; }, 20000);
{
  // Its plan stops at a question: said once, on its card; answered, one line with the question and the answer.
  const file = path.join(GARDEN, 'BRIEF.md'), Q = 'Should the list be light blue or dark blue?';
  const t0 = await one(f1.id);
  await post('say', { id: f1.id, text: Q });
  await until(async () => { const t = await one(f1.id); return t.messages.at(-1).kind === 'reply' && t.messages.at(-1).text.includes('light blue') ? t : null; }, 20000);
  const md = fs.readFileSync(file, 'utf8'), i = md.indexOf('### A blue list');
  fs.writeFileSync(file, md.slice(0, i) + md.slice(i).replace('- [ ] ', `- [?] Gate: ${Q}\n  - Choices: Light blue | Dark blue\n- [ ] `));
  const q = await until(async () => { const t = await one(f1.id); return t.state === 'waiting' && t.waiting.kind === 'question' ? t : null; }, 20000);
  check('a question of the plan waits on the person, with its choices', q && q.waiting.text === Q && q.waiting.choices.join() === 'Light blue,Dark blue', JSON.stringify(q && q.waiting));
  const an = await B.post('/api/works/answer', { id: q.work, choice: 'Dark blue' });
  const ad = await until(async () => { const t = await one(f1.id); return t.messages.some((m) => m.kind === 'asked') ? t : null; });
  const line = ad && ad.messages.find((m) => m.kind === 'asked');
  check('answered on its card: the question and the answer are in the conversation, once', an.status === 200 && line && line.text === Q && line.answer === 'Dark blue' && ad.messages.filter((m) => m.kind === 'asked').length === 1 && ad.messages.length > t0.messages.length, JSON.stringify([an, ad && ad.messages.slice(-3)]));
  await until(async () => { const t = await one(f1.id); return t.state === 'waiting' ? t : null; }, 20000);
}
tick(path.join(GARDEN, 'BRIEF.md'), 'A blue list');
const look = await until(async () => { const t = await one(f1.id); return t.state === 'waiting' && t.waiting.kind === 'check' ? t : null; }, 20000);
check('done on a branch of its own: it waits for the person to look at the result', !!look && look.says === 'Look at the result', JSON.stringify(await rowOf(f1.id)));
const acc = await B.post('/api/works/accept', { id: look && look.work });
const f2 = await at(f1.id, 'done', 20000);
check('accepted: done', acc.status === 200 && !!f2, JSON.stringify(acc));
const more = await post('say', { id: f1.id, text: `And in green? ${BLOCK({ plan: { ...PLAN, title: 'A green list' } })}` });
const f3 = await answered(f1.id, f2.messages.filter((m) => m.kind === 'reply').length + 1);
const tg = turns('claude').pop();
check('asked more after it is done: read and answered again, the whole conversation with it, a new plan that waits for Start', more.status === 200 && f3.state === 'plan' && f3.work === null && f3.plan.title === 'A green list' && !tg.resumed && tg.prompt.includes('Blue list.') && tg.argv.includes('--tools'), JSON.stringify(f3 && [f3.state, f3.plan]));
const again = await post('start', { id: f1.id, rev: f3.plan.rev });
check('and started again, in the same conversation', again.status === 200 && again.body.talk.work && again.body.talk.work !== f2.work && again.body.talk.messages.filter((m) => m.kind === 'started').length === 2, JSON.stringify(again.body).slice(0, 600));

// ------------------------------------------------------------ deleted
const files = [path.join(B.mc, 'talk', 'threads', `${b.id}.json`), path.join(B.mc, 'talk', 'rooms', b.id)];
const wasThere = files.every((f) => fs.existsSync(f));
const dl = await post('delete', { id: b.id });
check('deleted for good: its words and its folder', dl.status === 200 && wasThere && !files.some((f) => fs.existsSync(f)) && !(await get('/api/talks')).body.rows.some((r) => r.id === b.id) && (await get(`/api/talks/one?id=${b.id}`)).status === 404);
const t2v = (await get('/api/talk')).body.talk;
check('the talk of today\'s apps is beside them, untouched', t2v.open === false);
const words = JSON.stringify((await rowsNow()).map((r) => [r.says, r.waiting && r.waiting.text]));
check('no word of the inside on a row', !/piece of work|brief|\bgate\b|done-when|\bboard\b|\bhub\b|hand-off|\bsession\b|\btrace\b/i.test(words), words);

console.log(fails ? `\n${fails} failed` : `\nall ${passes} passed`);
if (fails) console.log(B.log().split('\n').filter((l) => /talks?:|workers:|rror/.test(l)).slice(-25).join('\n'));
done(fails ? 1 : 0);
