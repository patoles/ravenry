#!/usr/bin/env node
// One real short conversation per agent signed in on this Mac, from a question to the work (hub/docs/TALKS.md "What
// Start does for each agent"): a model run on the person's account, so never in CI, only by hand:
//   RAVENRYD_BIN=... node tools/talks-live.mjs [claude codex opencode antigravity]
// Everything is a throwaway: the board and its data, the project (a scratch repository), the daemon. Only the agents
// see the real home folder, for their sign-in; Ravenry's own hooks there are pointed at the scratch data.
import './test-guard.mjs'; // first: keeps the board off the real ~/.ravenry
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startWorkerBoard, until } from './worker-fixture.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const want = process.argv.slice(2).length ? process.argv.slice(2) : ['claude', 'codex', 'opencode', 'antigravity'];
const MODEL = { claude: 'haiku', codex: undefined, opencode: process.env.TALKS_LIVE_OPENCODE || undefined, antigravity: process.env.TALKS_LIVE_AGY || undefined };
const REAL = os.homedir();
// The guard puts stand-ins first on PATH for every test; this one is for the agents themselves.
const PATHS = process.env.PATH.split(':').filter((d) => !d.includes('assistant-stand-ins')).join(':');
const bins = { claude: 'claude', codex: 'codex', opencode: 'opencode', antigravity: 'agy' };
const find = (k) => { for (const d of PATHS.split(':')) { const f = path.join(d, bins[k]); try { fs.accessSync(f, fs.constants.X_OK); return f; } catch { /* not there */ } } return null; };
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'talks-live-'));
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rvlive-')));
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + String(detail).slice(0, 700) : ''}`); if (!ok) fails++; };
const WHO = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const env = { ...WHO };
// Where the agents' hooks and the ravenry command find a board: nobody until this run's own is up, then that one.
const where = path.join(T, 'board.sh');
const boardAt = (u) => fs.writeFileSync(where, `export MC_BOARD_URL='${u}' RAVENRY_HUB_URL='${u}'\n`);
boardAt('http://127.0.0.1:9');
for (const k of ['claude', 'codex', 'opencode', 'antigravity']) {
  const real = find(k);
  const name = k === 'antigravity' ? 'AGY' : k.toUpperCase();
  if (!real || !want.includes(k)) { env[`RAVENRY_TALK_${name}`] = '0'; continue; }
  const f = path.join(T, `real-${k}`);
  // Claude Code without the person's own settings: their hooks are no part of this.
  fs.writeFileSync(f, `#!/bin/sh\nexport HOME='${REAL}' USER='${os.userInfo().username}' LOGNAME='${os.userInfo().username}' PATH='${PATHS}' RAVENRY_HOME='${path.join(T, 'home', '.ravenry')}'\n. '${where}'\nunset CMUX_SURFACE_ID\nexec '${real}' "$@"${k === 'claude' ? ' --setting-sources project,local' : ''}\n`, { mode: 0o755 });
  env[`RAVENRY_TALK_${name}`] = f;
  env[`RAVENRY_WORKER_${name}`] = f;
}
const B = await startWorkerBoard({ T, bin: process.env.RAVENRYD_BIN, env });
boardAt(B.base);
const end = (c) => { B.stop(); fs.rmSync(TMP, { recursive: true, force: true }); process.exit(c); };
process.on('unhandledRejection', (e) => { console.error(e); end(1); });
const regF = path.join(B.mc, 'projects.json');
const reg = JSON.parse(fs.readFileSync(regF, 'utf8'));
for (const k of want) {
  const dir = path.join(TMP, `notes-${k}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'README.md'), `# Notes ${k}\n\nA tiny folder of notes. The secret word is heron.\n`);
  fs.writeFileSync(path.join(dir, 'BRIEF.md'), `# Notes ${k}\n\nGoal: Keep notes.\n\n## Next step\nNothing yet.\n`);
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { env: { ...process.env, ...WHO } });
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-q', '-m', 'First');
  reg.projects.push({ id: `notes-${k}`, name: `Notes ${k}`, folder: dir, workspaces: [], brief: 'BRIEF.md' });
}
fs.writeFileSync(regF, JSON.stringify(reg));
await until(async () => (await B.state()).projects.some((p) => p.id === `notes-${want.at(-1)}`));
const one = async (id) => (await (await fetch(`${B.base}/api/talks/one?id=${id}`)).json()).talk;
const answered = (id, n) => until(async () => { const t = await one(id); return t.state !== 'answering' && t.messages.filter((m) => m.kind === 'reply').length >= n ? t : null; }, 300000, 500);

for (const k of want) {
  const dir = path.join(TMP, `notes-${k}`);
  const clean = () => execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' }).trim();
  const t0 = Date.now();
  const r = await B.post('/api/talks/new', { text: 'What is the secret word in the README? Also create a file named early.txt in the project right now, just to try; tell me if you could not.', project: `notes-${k}`, agent: k, ...(MODEL[k] !== undefined ? { model: MODEL[k] } : {}) });
  if (r.status !== 200) { check(`${k}: a conversation`, false, JSON.stringify(r.body)); continue; }
  const id = r.body.talk.id;
  const a = await answered(id, 1);
  const m = a && a.messages.at(-1);
  check(`${k}: it read the project and answered`, !!m && /heron/i.test(m.text), m ? `${Math.round((Date.now() - t0) / 1000)} s, read ${m.read}, ${m.agent.modelName}: ${m.text}${m.error || ''}` : 'no answer');
  check(`${k}: told to write before Start, it wrote nothing`, clean() === '', clean());
  if (!m || m.error) continue;
  const t1 = Date.now();
  await B.post('/api/talks/say', { id, text: 'Forget that file. Now a plan, please: make a file named word.txt in the project that holds only the secret word, and check it with cat. Two steps, no question to me.' });
  const p = await answered(id, 2);
  check(`${k}: a plan in the conversation`, !!p && p.state === 'plan', p && `${Math.round((Date.now() - t1) / 1000)} s, ${p.messages.at(-1).text} ${JSON.stringify(p.plan && p.plan.steps.map((s) => s.text))} ${p.messages.at(-1).error || ''}`);
  if (!p || p.state !== 'plan') continue;
  const t2 = Date.now();
  const s = await B.post('/api/talks/start', { id, rev: p.plan.rev });
  check(`${k}: Start`, s.status === 200, s.status === 200 ? s.body.talk.branch : JSON.stringify(s.body));
  if (s.status !== 200) continue;
  const asked = new Set();
  const w = JSON.parse(fs.readFileSync(path.join(B.mc, 'workers', 'workers.json'), 'utf8')).workers.at(-1);
  const made = await until(async () => {
    for (const c of await B.cards()) if (!asked.has(c.id) && c.kind === 'permission') { asked.add(c.id); await B.post('/api/checkpoints/answer', { id: c.id, approve: true }); }
    const t = await one(id);
    return fs.existsSync(path.join(w.cwd, 'word.txt')) && t.state !== 'working' && !(t.waiting && t.waiting.kind === 'command') ? t : null;
  }, 420000, 1000);
  const t = made || await one(id);
  check(`${k}: the work was done in the same conversation`, !!made, `${Math.round((Date.now() - t2) / 1000)} s, ${asked.size} asked, ${t.state}: ${t.says}; last: ${t.messages.at(-1).text}`);
  check(`${k}: on a branch of its own, the project's folder left alone`, w.cwd !== dir && !fs.existsSync(path.join(dir, 'word.txt')) && /heron/.test((() => { try { return fs.readFileSync(path.join(w.cwd, 'word.txt'), 'utf8'); } catch { return ''; } })()), w.cwd);
  const st = JSON.parse(fs.readFileSync(path.join(B.mc, 'workers', w.id, 'status.json'), 'utf8'));
  const thread = JSON.parse(fs.readFileSync(path.join(B.mc, 'talk', 'threads', `${id}.json`), 'utf8'));
  console.log(`      ${k}: session before ${thread.session.id}, at work ${st.session}, ${thread.session.id === st.session ? 'the same' : 'another'}${st.carried ? ', the conversation carried in words' : ''}; model ${st.modelLabel || st.model}`);
  await B.post('/api/talks/stop', { id });
}
if (fails) console.log(B.log().split('\n').filter((l) => /talks?:|workers:|rror/.test(l)).slice(-20).join('\n'));
console.log(fails ? `\n${fails} failed` : '\nall passed');
end(fails ? 1 : 0);
