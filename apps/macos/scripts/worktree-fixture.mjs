// New work in its own worktree (docs/CHECKER.md section 7, step 6) on the
// desk fixture's board, for --screen desk (SelfTestDeskWorktree.swift) and the
// phone's desk-web-check. No model runs: Talk's scripted lead stand-in
// (talk-fixture.mjs) marks a piece of work in bike-shop, an idle project
// made a git repository of its own here (inside the checkout's .tmp, so the
// board makes a worktree of it and of nothing else); Start it starts it in
// its own worktree; the stand-in worker commits there and ticks its plan in
// the project's brief, so it is ready to accept.
//
//   const k = await worktreeWork({ url, root, home })   { id, title, repo, folder }
//   k.dirty() / k.clean()   a change in the main folder in the Accept's way, and gone
//   k.moveMain()            a commit on main after the Accept (Reopen becomes Roll back)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hm = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export async function worktreeWork({ url, root, home, project = 'bike-shop', words = 'Tails that stream in the wind' }) {
  const repo = path.join(root, project);
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  const env = { HOME: home || path.dirname(repo), PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
  const git = (dir, ...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=Ravenry Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...a], { env, encoding: 'utf8' }).trim();
  const brief = path.join(repo, 'BRIEF.md');
  if (!fs.existsSync(brief)) fs.writeFileSync(brief, '# Bike Shop\n\nGoal: Kites and bikes for the spring.\n\n## Next step\nThe tails.\n');
  fs.writeFileSync(path.join(repo, 'src', 'kite.js'), 'export const kite = { span: 1.2 };\n');
  if (!fs.existsSync(path.join(repo, '.git'))) git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'The kite');
  const call = async (method, p, body) => {
    const r = await fetch(url + p, method === 'GET' ? {} : { method, headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body || {}) });
    let j = null;
    try { j = await r.json(); } catch { /* none */ }
    return { status: r.status, j };
  };
  const until = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v || Date.now() > end) return v; await sleep(150); } };
  // The talk's lead marks it (its turn may still be on an earlier message: said again until taken).
  let last = null;
  const said = await until(async () => { const r = await call('POST', '/api/talk/say', { text: `MARK work@${project}: ${words}` }); last = r; return r.status === 200 ? r : null; });
  if (!said) throw new Error(`the talk did not take the message: ${last && last.status} ${JSON.stringify(last && last.j)}`);
  const item = await until(async () => { const t = (await call('GET', '/api/talk')).j.talk; return (t.items || []).find((i) => i.kind === 'work' && i.work && i.work.project === project && !i.work.started) || null; });
  if (!item) throw new Error('no piece of work came out of the talk');
  const st = await call('POST', '/api/talk/item', { id: item.id, action: 'start' });
  const started = st.j && st.j.item && st.j.item.work.started;
  if (!started || started.via !== 'worktree') throw new Error(`Start it did not start it in a worktree: ${JSON.stringify(st.j)}`);
  const folder = started.worktree.folder;
  const title = item.work.title;
  // The worker: a commit in its worktree, its plan ticked in the project's brief, a done-when proven.
  fs.writeFileSync(path.join(folder, 'src', 'tail.js'), 'export const tail = { length: 3, streams: true };\n');
  git(folder, 'add', '-A');
  git(folder, 'commit', '-q', '-m', 'Tails that stream');
  const text = fs.readFileSync(brief, 'utf8');
  const i = text.indexOf(`### ${title}`);
  const j = text.indexOf('\n## ', i + 4) > 0 ? text.indexOf('\n## ', i + 4) : text.length;
  const block = text.slice(i, j).replace(/^- \[ \] Do: (.*)$/m, (m, x) => `- [x] Do: ${x}\n  - Proof: committed in its worktree (${hm()})\n- [x] Done when: The tail streams behind the kite in the test scene\n  - Proof: shots/tail.png looked at (${hm()})`);
  fs.writeFileSync(brief, text.slice(0, i) + block + text.slice(j));
  const id = item.work.id;
  const ready = await until(async () => { const s = (await call('GET', '/api/state')).j; const w = (s.works || []).find((x) => x.id === id); return w && w.state === 'ready' ? w : null; }, 30000);
  if (!ready) throw new Error('it did not turn ready to accept');
  return {
    id, title, repo, folder,
    dirty: () => fs.writeFileSync(path.join(repo, 'src', 'tail.js'), 'my own tail\n'),
    clean: () => fs.rmSync(path.join(repo, 'src', 'tail.js'), { force: true }),
    moveMain: () => { fs.writeFileSync(path.join(repo, 'src', 'reel.js'), 'export const reel = 30;\n'); git(repo, 'add', 'src/reel.js'); git(repo, 'commit', '-q', '-m', 'The line reel, on main'); return git(repo, 'rev-parse', 'HEAD'); },
  };
}
