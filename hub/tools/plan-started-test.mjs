#!/usr/bin/env node
// Not started, one rule (server/planfmt.mjs fromTalk). 2026-12-25: a project
// was Idle in the sidebar while its plan waited on the person on the Desk.
// The plan was made in a talk and run without Start it: nine steps ticked, a
// gate open, and its "From a talk: not started yet." line still there, which
// hid it from the project and not from its piece of work.
//
// Without a board: the rule, the project's plan, the works store, the
// take-out refusal.
// With a real board and daemon (RAVENRYD_BIN, else ../daemon/ravenryd), each
// project with one session at rest that runs none of its plans:
//   arena   the plan above: Needs you on the sidebar, the Desk, the project
//           and its work alike; the gate's answer is written in the brief,
//           never typed into that session, and goes to a new session that is
//           the plan's own from then on; a hand-off of the other session is
//           never sent on this plan;
//   fresh   a plan of a talk nobody started: Idle, unstarted, no gate;
//   two     a first plan at rest, a second one at its gate: Needs you.
//
// Usage: node tools/plan-started-test.mjs
import { withStubMachine } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'plan-started-'));
process.env.RAVENRY_HOME = path.join(T, 'unit-home');
fs.mkdirSync(process.env.RAVENRY_HOME, { recursive: true });
const fmt = await import('../server/planfmt.mjs');
const brief = await import('../server/brief.mjs');
const planrun = await import('../server/planrun.mjs');
const gates = await import('../server/gates.mjs');
const works = await import('../server/works.mjs');

let fails = 0, passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  ' + detail}`); if (ok) passes++; else fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const plan = (title, steps, line = true) => [`### ${title}`, 'Runs on its own. Started: 2026-12-22 16:51. Not in the plan: stop and ask.', 'Goal: "Make it good"', ...(line ? [fmt.TALK_LINE] : []), '', ...steps, '', 'Log:', '- 16:51 Made in a talk'].join('\n');
const md = (...plans) => `# P\n\nGoal: G.\n\n## Plan\n${plans.join('\n\n')}\n\n## Next step\nGo.\n`;
const GATE = ['- [?] Gate: Get your call on the direction', '  - Question: Which direction?', '  - Choices: Build it | Adjust it first'];
const TICKED = ['- [x] Do: Compare the hands', '  - Proof: both read (17:00)'];
const RUN = plan('Fight hands', [...TICKED, ...GATE, '- [ ] Do: Build it']);
const NEW = plan('Weather widget', ['- [ ] Do: A widget', '- [ ] Gate: Ask me before the store']);
const FIRST = plan('First plan', [...TICKED, '- [ ] Do: The rest'], false);
const SECOND = plan('Second plan', [...TICKED, ...GATE], false);

// ------------------------------------------------------------ the rule
const read = (s) => brief.parseBrief(s).plan;
check('a ticked step and an open gate under the line: started', !fmt.fromTalk(read(md(RUN))[0]));
check('a ticked step alone: started', !fmt.fromTalk(read(md(plan('A', [...TICKED, '- [ ] Do: B'])))[0]));
check('an open gate alone: started', !fmt.fromTalk(read(md(plan('A', GATE)))[0]));
check('no step ticked, no gate open: not started', fmt.fromTalk(read(md(NEW))[0]));
const act = fmt.activePlan(read(md(NEW, RUN)));
check('the project\'s plan is the started one, at its gate', !!act && act.title === 'Fight hands' && !!act.gate, JSON.stringify(act && act.title));
check('a plan nobody started is no project\'s plan', fmt.activePlan(read(md(NEW))) === null);
{
  const f = path.join(T, 'unit.md');
  fs.writeFileSync(f, md(RUN, NEW));
  gates.recordStart(f, read(md(RUN))[0]);
  const s = { surfaceId: 'ravenry:pother', sessionId: 'other', state: 'stale', live: true, startedAt: '2026-12-24T10:00:00.000Z' };
  const list = works.finish(works.build([{ id: 'u', name: 'U', primary: s.surfaceId, brief: { file: f, plan: read(fs.readFileSync(f, 'utf8')) }, sessions: [s] }]), []);
  const a = list.find((w) => w.title === 'Fight hands'), b = list.find((w) => w.title === 'Weather widget');
  check('works: the started one waits on the person, not "from a talk"', a.state === 'you' && a.fromTalk === false && !!a.gate, JSON.stringify(a.state));
  check('works: it never takes the project\'s session', a.sessions.length === 0 && works.liveSession(a.id) === null && works.workOf('u', s.surfaceId) === null, JSON.stringify(a.sessions));
  check('works: the other stays unstarted', b.state === 'unstarted' && b.fromTalk === true && b.sessions.length === 0, b.state);
  let refused = null;
  try { planrun.writeTakeTalk(f, 'Fight hands'); } catch (e) { refused = e; }
  check('taking the started one out of its brief is refused', !!refused && refused.status === 409 && refused.started === true && fs.readFileSync(f, 'utf8').includes('### Fight hands'));
  check('taking out the one nobody started still works', /^### Weather widget/.test(planrun.writeTakeTalk(f, 'Weather widget').block || '') && !fs.readFileSync(f, 'utf8').includes('### Weather widget'));
}

// ------------------------------------------------------------ the live part
const BIN = path.resolve(process.env.RAVENRYD_BIN || path.join(ROOT, '..', 'daemon', 'ravenryd'));
const end = () => { console.log(fails ? `\n${fails} failed, ${passes} passed` : `\nall ${passes} passed`); process.exit(fails ? 1 : 0); };
if (!fs.existsSync(BIN)) { console.log(`SKIP  the live part: no ravenryd at ${BIN} (set RAVENRYD_BIN)`); end(); }

const MC = path.join(T, 'mc'), HOME = path.join(T, 'home'), FAKE = path.join(T, 'fake');
for (const d of [MC, FAKE, path.join(HOME, '.claude')]) fs.mkdirSync(d, { recursive: true });
const PROJ = { arena: md(RUN), fresh: md(NEW), two: md(FIRST, SECOND) };
const dirOf = (id) => path.join(T, 'projects', id);
const briefOf = (id) => path.join(dirOf(id), 'BRIEF.md');
for (const [id, text] of Object.entries(PROJ)) { fs.mkdirSync(dirOf(id), { recursive: true }); fs.writeFileSync(briefOf(id), text); }
// The stand-in session: writes down its words, its folder and what is typed into it, and stays at its prompt.
const WORKER = path.join(T, 'worker.mjs');
fs.writeFileSync(WORKER, `import fs from 'node:fs';import crypto from 'node:crypto';import {spawnSync,spawn} from 'node:child_process';
const sid=crypto.randomUUID();const f=${JSON.stringify(FAKE)}+'/'+(process.env.RAVENRY_PANE||process.pid);
fs.writeFileSync(f+'.json',JSON.stringify({argv:process.argv.slice(2),cwd:process.cwd(),sid,pane:process.env.RAVENRY_PANE||null}));
for(const e of ['SessionStart','Stop'])spawnSync(${JSON.stringify(BIN)},['hook','--assistant','claude'],{input:JSON.stringify({hook_event_name:e,session_id:sid,cwd:process.cwd(),...(e==='SessionStart'?{source:'startup',model:'claude-opus-5-5'}:{last_assistant_message:'All of it is built and checked.'})})});
fs.writeFileSync(f+'.desk',JSON.stringify({said:'All of it is built and checked.'}));
const c=spawn(process.execPath,[${JSON.stringify(path.join(ROOT, 'tools', 'fake-desk-claude.mjs'))},f+'.desk',f+'.log'],{stdio:'inherit'});c.on('exit',(x)=>process.exit(x||0));\n`);
const WORKER_SH = path.join(T, 'claude-worker');
fs.writeFileSync(WORKER_SH, `#!/bin/sh\nexec '${process.execPath}' '${WORKER}' "$@"\n`, { mode: 0o755 });
fs.writeFileSync(path.join(T, 'claude-settings.json'), '{}');
// handbackHours near 0: a session at rest is idle at once, as the one of the report was after a day.
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false, launchCommand: WORKER_SH, handoffAutoStart: false, handbackHours: 0.0001 }, projects: Object.keys(PROJ).map((id) => ({ id, name: id, folder: dirOf(id), workspaces: [], brief: 'BRIEF.md' })) }, null, 2));
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvps-'));
const RUND = path.join(D, 'run');
const PORT = await new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const base = `http://127.0.0.1:${PORT}`;
const DENV = { HOME, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUND, RAVENRY_STATE_DIR: path.join(D, 'state') };
const FALSE = JSON.stringify(['/usr/bin/false']);
const daemon = spawn(BIN, ['serve'], { env: DENV, stdio: 'ignore' });
let board = null, boardLog = '';
process.on('exit', () => { if (board) board.kill('SIGKILL'); daemon.kill('SIGTERM'); try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ } if (!fails) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* kept */ } } });
process.on('SIGINT', () => process.exit(130));
async function until(fn, ms = 15000) {
  const stop = Date.now() + ms;
  for (;;) { let v = null; try { v = await fn(); } catch { /* not yet */ } if (v || Date.now() > stop) return v; await sleep(120); }
}
const { connectSocket, daemonSockets } = await import('../../packages/node-client/index.mjs');
const sock = await until(() => daemonSockets(RUND)[0]?.socket || null);
check('live: the daemon is up', !!sock);
if (!sock) end();
const c = await connectSocket(sock, { name: 'plan-started-test' });
const other = {};
for (const id of Object.keys(PROJ)) other[id] = (await c.request('pane.new', { cwd: dirOf(id), name: id, command: [WORKER_SH] })).pane.id;
const rec = (pane) => { try { return JSON.parse(fs.readFileSync(path.join(FAKE, `${pane}.json`), 'utf8')); } catch { return null; } };
const typed = (pane) => { try { return fs.readFileSync(path.join(FAKE, `${pane}.log`), 'utf8'); } catch { return ''; } };
const started = (id) => fs.readdirSync(FAKE).filter((f) => f.endsWith('.json')).map((f) => rec(f.slice(0, -5))).filter((x) => x && x.pane !== other[id] && fs.realpathSync(x.cwd) === fs.realpathSync(dirOf(id)));
await until(() => Object.values(other).every((p) => fs.existsSync(path.join(FAKE, `${p}.desk`))));

const env = {
  ...DENV, PATH: process.env.PATH, TMPDIR: os.tmpdir(), RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry', RAVENRY_DAEMON_BIN: BIN,
  MC_CLAUDE_SETTINGS: path.join(T, 'claude-settings.json'), MC_CLAUDE_PROJECTS: path.join(HOME, '.claude', 'projects'), MC_GLOBAL_CLAUDE_MD: path.join(HOME, '.claude', 'CLAUDE.md'),
  MC_CODEX: '0', TEST_RAVENRY: '1', MC_TEST: '1', MC_CLAUDE_BIN: '/usr/bin/false', MC_PRINT_COMMAND: FALSE, MC_MOCKUP_COMMAND: FALSE, MC_REPEATS_COMMAND: FALSE, MC_PLAN_COMMAND: FALSE,
  RAVENRY_SSH: '/usr/bin/false', MC_OPEN_COMMAND: JSON.stringify(['/usr/bin/true']),
};
for (const k of ['RAVENRY_HUB_URL', 'RAVENRY_PANE', 'RAVENRY_SOCKET', 'RAVENRY_TALK_TOKEN']) delete env[k];
board = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], { env: withStubMachine(env), stdio: ['ignore', 'pipe', 'pipe'] });
for (const o of [board.stdout, board.stderr]) o.on('data', (d) => { boardLog += d; });
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) }); const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* not JSON */ } return { status: r.status, body: j || {}, text }; };
const state = async () => (await fetch(base + '/api/state')).json();
// Where each place says a project is: its own state, the sidebar's sections, the Desk's group, its pieces of work.
const at = (st, id) => {
  const p = (st.projects || []).find((x) => x.id === id) || { sessions: [] };
  return {
    state: p.state, gate: p.planGate ? p.planGate.question : null, plan: p.plan ? p.plan.title : null, primary: p.primary,
    sidebar: ((st.sidebar || {}).sections || []).filter((x) => x.projects.some((y) => y.id === id)).map((x) => x.group).join(','),
    desk: (((st.desk || {}).projects || []).find((x) => x.id === id) || {}).group,
    works: (st.works || []).filter((w) => w.project === id).map((w) => `${w.title}:${w.state}`).join(','),
    sessions: p.sessions.map((s) => `${s.surfaceId}:${s.state}`),
  };
};
const rested = (st, id) => ((st.projects || []).find((x) => x.id === id) || { sessions: [] }).sessions.some((s) => s.surfaceId === `ravenry:${other[id]}` && ['idle', 'stale'].includes(s.state));
const s0 = await until(async () => { const s = await state(); return Object.keys(PROJ).every((id) => rested(s, id)) && (s.works || []).length >= 4 ? s : null; }, 25000);
check('live: the board is up, each project with its one session at rest', !!s0, boardLog.slice(-1200) + JSON.stringify(await state().then((s) => Object.keys(PROJ).map((id) => at(s, id))).catch(() => null)));
if (!s0) end();
const J = JSON.stringify;
const a0 = at(s0, 'arena'), f0 = at(s0, 'fresh'), t0 = at(s0, 'two');
check('live: started under its line, at its gate: Needs you on the project, the sidebar, the Desk and its work alike', a0.state === 'you' && a0.sidebar === 'you' && a0.desk === 'you' && a0.works === 'Fight hands:you' && a0.gate === 'Which direction?', J(a0));
check('live: nobody started it: Idle everywhere, unstarted, no gate', f0.state === 'idle' && f0.sidebar === 'idle' && f0.desk === 'idle' && f0.works === 'Weather widget:unstarted' && !f0.plan && !f0.gate, J(f0));
check('live: a second plan at its gate beside a first at rest: Needs you everywhere, with that gate', t0.state === 'you' && t0.sidebar === 'you' && t0.desk === 'you' && t0.plan === 'Second plan' && t0.gate === 'Which direction?', J(t0));

const w0 = s0.works.find((w) => w.project === 'arena');
check('live: the unrelated session is not the plan\'s', a0.primary === `ravenry:${other.arena}` && w0.sessions.length === 0, J(w0.sessions));

// The answer.
const r = await post('/api/works/answer', { id: w0.id, choice: 'Adjust it first' });
const b1 = fs.readFileSync(briefOf('arena'), 'utf8');
check('live: the answer is taken and written under its step, the gate passed', r.status === 200 && /- \[x\] Gate: Get your call on the direction[\s\S]*?- Answer: Adjust it first \(/.test(b1) && /you chose "Adjust it first"/.test(b1), r.text);
const k = await until(() => started('arena')[0] || null, 8000);
await sleep(1500);
check('live: nothing is typed into the session that is not the plan\'s', typed(other.arena) === '', typed(other.arena));
const words = k ? k.argv.join(' ') : '';
check('live: a new session takes it, told the answer, the plan and its rules', r.body.via === 'revive' && !!k && r.body.surfaceId === `ravenry:${k.pane}` && words.includes('my answer: "Adjust it first"') && words.includes('The plan "Fight hands" is in BRIEF.md') && words.includes('Rules for running a plan:'), `${r.text} ${words}`);
const w1 = await until(async () => { const w = (await state()).works.find((x) => x.id === w0.id); return w && k && w.sessions.some((s) => s.live && s.surfaceId === `ravenry:${k.pane}`) ? w : null; });
check('live: that session is the plan\'s own, and the only one', !!w1 && w1.sessions.length === 1 && w1.sessions[0].mine, J(w1 && w1.sessions));

// The next words about the plan go to it, never to the other one, and open no third.
const pz = await post('/api/plan/pause', { projectId: 'arena' });
const got = k ? await until(() => /Pause the plan/.test(typed(k.pane)), 8000) : false;
check('live: a pause is typed into the plan\'s own session', pz.status === 200 && !!got && typed(other.arena) === '' && started('arena').length === 1, `${pz.text} ${typed(other.arena)}`);
check('live: Start it on the one that runs is refused', (await post('/api/works/start', { id: w0.id })).status === 409);

// The other session hands off: its fresh one goes on with its own work, never sent on this plan.
const osid = rec(other.arena).sid, now = new Date().toISOString();
fs.mkdirSync(path.join(MC, 'handoffs'), { recursive: true });
fs.writeFileSync(path.join(MC, 'handoffs', `${osid}.json`), J({ sessionId: osid, projectId: 'arena', state: 'written', writtenAt: now, cwd: dirOf('arena'), folder: dirOf('arena'), surfaceId: `ravenry:${other.arena}`, handoffFile: briefOf('arena'), history: [{ state: 'written', at: now }] }));
const ho = await until(async () => { const x = await post('/api/handoff/start', { projectId: 'arena', sessionId: osid }); return x.status === 200 ? x : null; }, 8000);
let fresh = '';
try { fresh = JSON.parse(fs.readFileSync(path.join(MC, 'handoffs', `${osid}.json`), 'utf8')).resumeCommand || ''; } catch { /* none */ }
check('live: a hand-off of the other session is not sent on this plan', !!ho && /Hand-off section/.test(fresh) && !/running plan/.test(fresh) && !/Picked up after a hand-off/.test(fs.readFileSync(briefOf('arena'), 'utf8')), fresh);

c.close?.();
end();
