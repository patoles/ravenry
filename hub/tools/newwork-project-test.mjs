#!/usr/bin/env node
// New work's New project... (the person's picture A, 2026-12-12: "New work handles both"): POST /api/plan/draft with
// `newProject` { name, parentFolder? } in place of a project makes the project as Talk's Make the project does
// (server/index.mjs makeQuietProject: the folder with its brief, nothing opened), then drafts the plan in it. On a test
// board (fake cmux, the stub planner, its projects root in .tmp):
// - the project made under the projects root with its brief (the sentence its goal), listed under the name typed, in
//   git, no session opened; the draft started in it and drafted;
// - a folder there with files in it is refused (code exists, its slug), nothing made, the folder untouched; an empty
//   one is used, as New project uses it;
// - a name that is a project already is refused (code project, that project); no name, no sentence: refused;
// - Change: a parent folder in the home folder makes it there; one outside is refused, nothing made;
// - a draft that fails after the project was made leaves it made, and the answer says so (`made`);
// - without the board's header the write guard refuses it, nothing made.
// No model call, no real cmux. Touches only .tmp/.
//
// Usage: node tools/newwork-project-test.mjs
import { withTestHome } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { freePort } from './as-phone.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const T = path.join(ROOT, '.tmp', 'newwork-project');
fs.rmSync(T, { recursive: true, force: true });
const MC = path.join(T, 'mc');
const HOME = path.join(T, 'home');
const PROJECTS = path.join(HOME, 'Projects');
const SCRATCH = path.join(PROJECTS, 'scratch');
for (const d of [MC, SCRATCH, path.join(HOME, 'Elsewhere')]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(SCRATCH, 'BRIEF.md'), '# Scratch\n\nGoal: Try things.\n');
// A folder with files in it, not a project: New project's taken rule.
fs.mkdirSync(path.join(PROJECTS, 'watering-app'), { recursive: true });
fs.writeFileSync(path.join(PROJECTS, 'watering-app', 'keep.txt'), 'mine\n');
// An empty folder: used, as New project uses it.
fs.mkdirSync(path.join(PROJECTS, 'seed-swap'), { recursive: true });
fs.writeFileSync(path.join(HOME, 'CLAUDE.md'), '# Rules\n');
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, ruleSources: [], globalClaudeMd: path.join(HOME, 'CLAUDE.md'), backupDir: path.join(T, 'backups'), projectsRoot: PROJECTS, launchCommand: 'claude' }, projects: [
  { id: 'scratch', name: 'Scratch', folder: SCRATCH, workspaces: [], brief: 'BRIEF.md' },
] }, null, 2));
const FAKE = path.join(T, 'fake-cmux.json');
fs.writeFileSync(FAKE, JSON.stringify({ workspaces: [], screens: {}, newWorkspaces: true }));
const ARGV = path.join(T, 'plan-argv.jsonl');

let fails = 0, passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  ' + detail}`); if (ok) passes++; else fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const regNow = () => JSON.parse(fs.readFileSync(path.join(MC, 'projects.json'), 'utf8')).projects;
const planCalls = () => { try { return fs.readFileSync(ARGV, 'utf8').trim().split('\n').filter(Boolean).length; } catch { return 0; } };
const listing = (d) => fs.readdirSync(d).sort().join(',');

const port = await freePort();
const env = {
  ...process.env, RAVENRY_HOME: MC, PORT: String(port), MC_NO_EVENTS: '1', MC_REPEATS_AUTO: '0', MC_NO_AUTOSTART: '1',
  CMUX_BIN: path.join(ROOT, 'tools/fake-cmux.mjs'), FAKE_CMUX_STATE: FAKE, MC_CLAUDE_PROJECTS: path.join(T, 'claude'),
  MC_PROJECTS_ROOT: PROJECTS, MC_GLOBAL_CLAUDE_MD: path.join(HOME, 'CLAUDE.md'), MC_BACKUP_DIR: path.join(T, 'backups'),
  MC_PLAN_COMMAND: JSON.stringify([process.execPath, path.join(ROOT, 'tools/stub-plan-claude.mjs')]), STUB_PLAN_ARGV_FILE: ARGV,
};
const srv = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], { env: withTestHome(env, HOME), stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
srv.stdout.on('data', (d) => { log += d; });
srv.stderr.on('data', (d) => { log += d; });
const base = `http://127.0.0.1:${port}`;
const post = async (p, body, headers = { 'X-Ravenry': '1' }) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
const get = async (p) => { const r = await fetch(base + p); return { status: r.status, j: await r.json().catch(() => ({})) }; };
async function drafted(pid) {
  for (let i = 0; i < 100; i++) { const r = await get(`/api/plan/draft?projectId=${pid}`); if (r.j && r.j.draft && !r.j.draft.busy && r.j.draft.steps.length) return r.j.draft; await sleep(100); }
  return null;
}

try {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(base + '/api/state')).ok) break; } catch { /* not yet */ } await sleep(250); }
  await sleep(1500);
  const SENT = 'The garden planner shows this week\'s watering on the phone';
  const reg0 = regNow().length;

  // Refusals first: each makes nothing.
  const taken = await post('/api/plan/draft', { goal: SENT, newProject: { name: 'Watering app' } });
  check('a folder there with files in it is refused (409, code exists, its slug); the folder untouched, nothing made, no draft', taken.status === 409 && taken.j.code === 'exists' && taken.j.slug === 'watering-app' && listing(path.join(PROJECTS, 'watering-app')) === 'keep.txt' && regNow().length === reg0 && planCalls() === 0, JSON.stringify(taken));
  const asProject = await post('/api/plan/draft', { goal: SENT, newProject: { name: 'Scratch' } });
  check('a name that is a project already is refused (409, code project, that project); nothing made', asProject.status === 409 && asProject.j.code === 'project' && asProject.j.project.id === 'scratch' && regNow().length === reg0, JSON.stringify(asProject));
  const noName = await post('/api/plan/draft', { goal: SENT, newProject: { name: '   ' } });
  check('no name is refused in words; nothing made', noName.status === 400 && /name/.test(noName.j.error) && regNow().length === reg0, JSON.stringify(noName));
  const noGoal = await post('/api/plan/draft', { goal: '  ', newProject: { name: 'Quiet one' } });
  check('no sentence is refused before anything is made', noGoal.status === 400 && /sentence/.test(noGoal.j.error) && !fs.existsSync(path.join(PROJECTS, 'quiet-one')) && regNow().length === reg0, JSON.stringify(noGoal));
  const outside = await post('/api/plan/draft', { goal: SENT, newProject: { name: 'Far away', parentFolder: '/etc' } });
  check('a parent folder outside the home folder is refused; nothing made', outside.status === 400 && !fs.existsSync('/etc/far-away') && regNow().length === reg0, JSON.stringify(outside));
  const guarded = await post('/api/plan/draft', { goal: SENT, newProject: { name: 'Sneaky' } }, {});
  check('without the board\'s header the write guard refuses it; nothing made', guarded.status === 403 && !fs.existsSync(path.join(PROJECTS, 'sneaky')) && regNow().length === reg0, JSON.stringify(guarded));

  // Draft the plan: the project made, then the plan drafted in it.
  const mk = await post('/api/plan/draft', { goal: SENT, newProject: { name: 'Garden planner' } });
  const GP = path.join(PROJECTS, 'garden-planner');
  const brief = fs.existsSync(path.join(GP, 'BRIEF.md')) ? fs.readFileSync(path.join(GP, 'BRIEF.md'), 'utf8') : '';
  const entry = regNow().find((x) => x.id === 'garden-planner');
  check('Draft the plan makes the project under the projects root: its folder, its BRIEF.md with the sentence as its goal, in git', mk.status === 200 && fs.existsSync(GP) && brief.startsWith('# Garden planner\n') && brief.includes(`Goal: ${SENT}`) && fs.existsSync(path.join(GP, '.git')), JSON.stringify(mk.j).slice(0, 300) + brief);
  check('listed under the name typed, with when it was made; the answer names it (made: id, name, folder)', !!entry && entry.name === 'Garden planner' && entry.folder === GP && !!entry.created && regNow().length === reg0 + 1 && mk.j.made && mk.j.made.id === 'garden-planner' && mk.j.made.name === 'Garden planner' && mk.j.made.folder.endsWith('Projects/garden-planner'), JSON.stringify(mk.j.made));
  check('nothing opened: no workspace, no session', JSON.parse(fs.readFileSync(FAKE, 'utf8')).workspaces.length === 0 && (entry?.workspaces || []).length === 0);
  const d = await drafted('garden-planner');
  check('the draft started in the new project and came back drafted (the stub planner called once)', !!d && d.projectId === 'garden-planner' && d.goal === SENT && d.steps.length > 0 && planCalls() === 1, JSON.stringify(d).slice(0, 200));
  // /api/state is the board's last look (every 2 s, later on a busy machine): the one after the project was made.
  let listed = false;
  for (let i = 0; i < 100 && !listed; i++) { listed = ((await get('/api/state')).j.projects || []).some((x) => x.id === 'garden-planner'); if (!listed) await sleep(150); }
  check('the board lists the new project', listed);
  const again = await post('/api/plan/draft', { goal: SENT, newProject: { name: 'Garden planner' } });
  check('the same name again is a project now: refused, nothing more made', again.status === 409 && again.j.code === 'project' && regNow().length === reg0 + 1, JSON.stringify(again));

  // An unfinished plan is never written over unasked: the answer is that plan, and Start over names it (over).
  const one = (await get('/api/plan/draft?projectId=garden-planner')).j.draft;
  const second = await post('/api/plan/draft', { goal: 'The pump says when it is dry', projectId: 'garden-planner' });
  const still = (await get('/api/plan/draft?projectId=garden-planner')).j.draft;
  check('a second plan asked for while one is unfinished: refused with that plan, nothing thrown away', second.status === 409 && second.j.code === 'unfinished' && second.j.draft && second.j.draft.id === one.id && still && still.id === one.id && still.steps.length === one.steps.length, JSON.stringify(second.j).slice(0, 300));
  const stale = await post('/api/plan/draft', { goal: 'The pump says when it is dry', projectId: 'garden-planner', over: 'not-it' });
  check('...nor over another one than it names', stale.status === 409 && (await get('/api/plan/draft?projectId=garden-planner')).j.draft.id === one.id, JSON.stringify(stale.j).slice(0, 200));
  const over = await post('/api/plan/draft', { goal: 'The pump says when it is dry', projectId: 'garden-planner', over: one.id });
  const anew = await drafted('garden-planner');
  check('Start over: the new sentence drafted in its place', over.status === 200 && anew && anew.id !== one.id && anew.goal === 'The pump says when it is dry', JSON.stringify(over.j).slice(0, 200));

  // An empty folder of that name: used, as New project uses it.
  const empty = await post('/api/plan/draft', { goal: 'Neighbours swap seeds in spring', newProject: { name: 'Seed swap' } });
  check('an empty folder of that name is used, with its brief', empty.status === 200 && fs.existsSync(path.join(PROJECTS, 'seed-swap', 'BRIEF.md')) && empty.j.made.id === 'seed-swap', JSON.stringify(empty.j).slice(0, 200));
  await drafted('seed-swap');

  // Change: another parent folder, in the home folder.
  const EL = path.join(HOME, 'Elsewhere');
  const there = await post('/api/plan/draft', { goal: 'A tide clock for the harbour', newProject: { name: 'Tide clock', parentFolder: EL } });
  check('Change: made in the parent folder picked, not the projects root', there.status === 200 && fs.existsSync(path.join(EL, 'tide-clock', 'BRIEF.md')) && !fs.existsSync(path.join(PROJECTS, 'tide-clock')) && regNow().find((x) => x.id === 'tide-clock')?.folder === path.join(fs.realpathSync(EL), 'tide-clock'), JSON.stringify(there.j).slice(0, 300));
  await drafted('tide-clock');

  // A draft that fails after the project was made: the project stays, the answer says so.
  const half = await post('/api/plan/draft', { goal: 'Kites fly on windy days', newProject: { name: 'Kite log' }, files: ['/etc/hosts'] });
  check('a draft refused after the project was made: refused in words, the project made and named in the answer (made), listed', half.status === 400 && half.j.made && half.j.made.id === 'kite-log' && fs.existsSync(path.join(PROJECTS, 'kite-log', 'BRIEF.md')) && regNow().some((x) => x.id === 'kite-log'), JSON.stringify(half));
  const retry = await post('/api/plan/draft', { goal: 'Kites fly on windy days', projectId: 'kite-log' });
  check('it then drafts as an existing project', retry.status === 200 && !!(await drafted('kite-log')), JSON.stringify(retry).slice(0, 200));

  check('nothing was made outside the projects root and the folder picked', listing(PROJECTS) === 'garden-planner,kite-log,scratch,seed-swap,watering-app' && listing(EL) === 'tide-clock', listing(PROJECTS) + ' | ' + listing(EL));
} finally {
  srv.kill();
}
if (fails) console.log(log.split('\n').slice(-30).join('\n'));
console.log(fails ? `\n${fails} failed` : `\nall ${passes} passed`);
process.exit(fails ? 1 : 0);
