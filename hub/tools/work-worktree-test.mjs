#!/usr/bin/env node
// New work in its own worktree, Accept merges the proven commit, Reopen
// unmerges, Roll back reverts (docs/CHECKER.md section 7, step 6). Every
// repository is a throwaway one under the system's temporary folder; nothing
// of the person's repositories is ever touched.
//
// Without a board (server/worktrees.mjs, on scratch repositories):
// - a worktree for a piece of work: beside the repository, on its own
//   branch named after the work;
// - Accept, fast-forward: the base branch at exactly the proven commit;
// - Accept with a merge commit once the base branch moved, its first parent
//   the base, its second the proven commit;
// - refused, nothing merged: a stale proof (its branch moved past the proven
//   commit), changes in the way in the main folder (named), a conflict, the
//   main folder on another branch, a merge of the person's half done;
// - Reopen while the base has not moved: the base back where it was, the
//   worktree open again on its branch;
// - Roll back once the base moved: one revert commit (`-m 1` for a merge
//   commit, the range for a fast-forward), the moved-on work kept, the
//   worktree open again with the work brought back; a later Accept merges it
//   again;
// - a restart in the middle of an Accept (git merged, the record not yet)
//   never merges twice; one before git merged forgets it;
// - after Accept the worktree and branch go only when safe (a live session
//   or files not committed keep them, said why).
//
// With RAVENRYD_BIN, against a real board and daemon (the live part, below).
import { withStubMachine } from './test-guard.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'work-worktree-test-'));
process.env.RAVENRY_HOME = path.join(T, 'unit-home');
fs.mkdirSync(process.env.RAVENRY_HOME, { recursive: true });
// Who commits in the scratch repositories (the test's HOME has no git config).
const WHO = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_NOSYSTEM: '1' };
Object.assign(process.env, WHO);

const wt = await import('../server/worktrees.mjs');

let fails = 0;
let passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (ok) passes++; else fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Scratch repositories live in the system's temporary folder (worktrees.mjs makes worktrees of those only in a test).
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rvwt-')));
const GENV = { ...process.env, ...WHO, HOME: path.join(T, 'home'), PATH: '/usr/bin:/bin' };
fs.mkdirSync(GENV.HOME, { recursive: true });
const g = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { env: GENV, encoding: 'utf8' }).trim();
const gOk = (dir, ...a) => { try { g(dir, ...a); return true; } catch { return false; } };
const write = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const RECS = path.join(T, 'unit-home', 'worktrees.json');

// A repository with one commit on main.
function repo(name) {
  const dir = path.join(TMP, name);
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main', dir], { env: GENV });
  write(path.join(dir, 'src', 'app.js'), 'export const a = 1;\n');
  write(path.join(dir, 'README.md'), '# Scratch\n');
  g(dir, 'add', '-A');
  g(dir, 'commit', '-q', '-m', 'First');
  return dir;
}
// A piece of work's worktree, recorded as the hub records one.
let nSurf = 0;
async function work(dir, name) {
  const made = await wt.create(dir, { name });
  if (!made.ok) throw new Error(made.error);
  const surfaceId = `ravenry:p${++nSurf}`;
  wt.remember(made, { surfaceId, pane: `p${nSurf}`, projectId: 'scratch' });
  wt.tag(surfaceId, { work: `w${nSurf}` });
  return wt.bySurface(surfaceId);
}
// The worker commits in its worktree.
function commitIn(w, file, text, msg) { write(path.join(w.folder, file), text); g(w.folder, 'add', '-A'); g(w.folder, 'commit', '-q', '-m', msg); return g(w.folder, 'rev-parse', 'HEAD'); }
const rec = (w) => wt.bySurface(w.surfaceId);

// ------------------------------------------------------------ making one
const R1 = repo('game');
check('probe: a git repository with a commit on a branch can have a worktree', (await wt.probe(R1)).ok);
const plain = path.join(TMP, 'plain');
fs.mkdirSync(plain);
check('probe: a folder with no git keeps today\'s way, said why', (await wt.probe(plain)).reason === 'nogit');
const w1 = await work(R1, 'Wind gusts at the edge');
check('new work: its worktree beside the repository, on its own branch named after it', w1.folder === path.join(TMP, 'game-wind-gusts-at-the-edge') && w1.branch === 'ravenry/wind-gusts-at-the-edge' && fs.existsSync(path.join(w1.folder, 'src', 'app.js')) && g(w1.folder, 'symbolic-ref', '--short', 'HEAD') === w1.branch && w1.baseBranch === 'main' && w1.base === g(R1, 'rev-parse', 'main'), JSON.stringify(w1));

// ------------------------------------------------------------ Accept, fast-forward
const c1 = commitIn(w1, 'src/gust.js', 'export const gust = 2;\n', 'Gust zone');
const c2 = commitIn(w1, 'src/gust.js', 'export const gust = 2.4;\n', 'Tune the push');
const before1 = g(R1, 'rev-parse', 'main');
// The person's own unrelated change in the main folder does not stop it.
write(path.join(R1, 'notes.txt'), 'mine\n');
const a1 = await wt.acceptAt(rec(w1), c2, { message: 'Accept "Wind gusts"', work: 'w1' });
check('Accept fast-forwards main to exactly the proven commit', a1.ok && a1.mode === 'ff' && g(R1, 'rev-parse', 'main') === c2 && a1.before === before1 && a1.proven === c2, JSON.stringify(a1));
check('the main folder shows the merged files, the person\'s own file kept', fs.readFileSync(path.join(R1, 'src', 'gust.js'), 'utf8').includes('2.4') && fs.readFileSync(path.join(R1, 'notes.txt'), 'utf8') === 'mine\n');
check('its record says merged, with the commit before and the proven one; the intent kept until the hub records the Accept', rec(w1).state === 'merged' && rec(w1).merged.before === before1 && rec(w1).merged.proven === c2 && rec(w1).accepting && rec(w1).accepting.merged === true);
wt.accepted(rec(w1));
check('the Accept recorded: the intent goes', !rec(w1).accepting);
const again = await wt.acceptAt(rec(w1), c2);
check('a second Accept merges nothing', !again.ok && again.reason === 'merged' && g(R1, 'rev-parse', 'main') === c2);

// ------------------------------------------------------------ tidy
const t1 = await wt.tidy(rec(w1), { busy: 'its session is still open there' });
check('tidy with a live session in it: kept, said why', t1.removed.length === 0 && t1.kept.why === 'session' && fs.existsSync(w1.folder) && rec(w1).kept.why === 'session');
const t2 = await wt.tidy(rec(w1));
check('tidy once safe: the worktree and its branch removed, said what', t2.removed.join(',') === 'worktree,branch' && !fs.existsSync(w1.folder) && !gOk(R1, 'show-ref', '--verify', '--quiet', `refs/heads/${w1.branch}`) && rec(w1).removed.join(',') === 'worktree,branch' && !rec(w1).kept, JSON.stringify(t2));

// ------------------------------------------------------------ Reopen (the base has not moved)
const ro = await wt.reopenAt(rec(w1));
check('Reopen: main back to its commit before the merge', ro.ok && g(R1, 'rev-parse', 'main') === before1, JSON.stringify(ro));
check('Reopen: the worktree open again on its branch, at the proven commit', fs.existsSync(w1.folder) && g(w1.folder, 'symbolic-ref', '--short', 'HEAD') === w1.branch && g(w1.folder, 'rev-parse', 'HEAD') === c2 && rec(w1).state === 'open' && rec(w1).history.length === 1 && rec(w1).history[0].undone === 'reopen');
check('Reopen: the person\'s own file in the main folder kept', fs.readFileSync(path.join(R1, 'notes.txt'), 'utf8') === 'mine\n' && !fs.existsSync(path.join(R1, 'src', 'gust.js')));

// ------------------------------------------------------------ refusals, nothing merged
// Stale: the branch moved past the proven commit.
const c3 = commitIn(w1, 'src/gust.js', 'export const gust = 2.6;\n', 'After the checks');
const st1 = await wt.acceptAt(rec(w1), c2);
check('refused: a stale proof (its branch moved past the proven commit), said in words, nothing merged', !st1.ok && st1.reason === 'stale' && /Changed since it was checked/.test(st1.error) && st1.error.includes(c2.slice(0, 7)) && g(R1, 'rev-parse', 'main') === before1, st1.error);
// Changes in the way: the person edited a file the merge brings.
write(path.join(R1, 'src', 'gust.js'), 'my own gust\n');
write(path.join(R1, 'README.md'), '# Scratch, edited\n');
const dw = await wt.acceptAt(rec(w1), c3);
check('refused: changes in the way in the main folder, the files named, nothing merged', !dw.ok && dw.reason === 'dirty' && dw.files.join(',') === 'src/gust.js' && /changes in the way: src\/gust\.js/.test(dw.error) && g(R1, 'rev-parse', 'main') === before1 && fs.readFileSync(path.join(R1, 'src', 'gust.js'), 'utf8') === 'my own gust\n', dw.error);
fs.rmSync(path.join(R1, 'src', 'gust.js'));
g(R1, 'checkout', '--', 'README.md');
// Another branch checked out in the main folder.
g(R1, 'checkout', '-q', '-b', 'side');
const ob = await wt.acceptAt(rec(w1), c3);
check('refused: the main folder on another branch, said which', !ob.ok && ob.reason === 'branch' && /on side, not main/.test(ob.error), ob.error);
g(R1, 'checkout', '-q', 'main');
g(R1, 'branch', '-D', 'side');

// ------------------------------------------------------------ Accept with a merge commit (main moved)
write(path.join(R1, 'src', 'menu.js'), 'export const menu = 1;\n');
g(R1, 'add', 'src/menu.js');
g(R1, 'commit', '-q', '-m', 'Menu, on main meanwhile');
const moved = g(R1, 'rev-parse', 'main');
const a2 = await wt.acceptAt(rec(w1), c3, { message: 'Accept "Wind gusts" (Ravenry)', work: 'w1' });
const mc = g(R1, 'rev-parse', 'main');
check('Accept with a merge commit once main moved: its parents main and the proven commit', a2.ok && a2.mode === 'merge' && a2.commit === mc && g(R1, 'rev-parse', `${mc}^1`) === moved && g(R1, 'rev-parse', `${mc}^2`) === c3 && g(R1, 'log', '-1', '--format=%s', mc) === 'Accept "Wind gusts" (Ravenry)', JSON.stringify(a2));
wt.accepted(rec(w1));
await wt.tidy(rec(w1));
// Reopen while main is still at the merge: undone.
const ro2 = await wt.reopenAt(rec(w1));
check('Reopen after a merge commit: main back to before it', ro2.ok && g(R1, 'rev-parse', 'main') === moved && fs.existsSync(w1.folder) && g(w1.folder, 'rev-parse', 'HEAD') === c3);

// ------------------------------------------------------------ Roll back after the base moved (merge commit)
const a3 = await wt.acceptAt(rec(w1), c3, { message: 'Accept again' });
wt.accepted(rec(w1));
await wt.tidy(rec(w1));
write(path.join(R1, 'src', 'later.js'), 'export const later = 1;\n');
g(R1, 'add', '-A');
g(R1, 'commit', '-q', '-m', 'Later work on main');
const later = g(R1, 'rev-parse', 'main');
const ro3 = await wt.reopenAt(rec(w1));
check('Reopen once main moved: refused, it says Roll back, nothing changed', !ro3.ok && ro3.reason === 'moved' && ro3.moved === 1 && /Roll back/.test(ro3.error) && g(R1, 'rev-parse', 'main') === later, ro3.error);
check('the refusal leaves the record merged', rec(w1).state === 'merged' && a3.mode === 'merge');
// Changes in the way of the revert.
write(path.join(R1, 'src', 'gust.js'), 'mine again\n');
const rb0 = await wt.rollBack(rec(w1), { message: 'Roll back "Wind gusts"' });
check('Roll back refused with changes in the way, the files named, nothing changed', !rb0.ok && rb0.reason === 'dirty' && rb0.files.includes('src/gust.js') && g(R1, 'rev-parse', 'main') === later, rb0.error);
g(R1, 'checkout', '--', 'src/gust.js');
const rb = await wt.rollBack(rec(w1), { message: 'Roll back "Wind gusts"' });
const rv = g(R1, 'rev-parse', 'main');
check('Roll back: one revert commit on main (-m 1 of the merge), naming it', rb.ok && rb.revert === rv && g(R1, 'rev-parse', `${rv}^`) === later && g(R1, 'log', '-1', '--format=%B', rv).includes(`Ravenry-Rollback: ${a3.commit}`) && g(R1, 'rev-list', '--count', `${later}..main`) === '1', JSON.stringify(rb));
check('Roll back: the work\'s files are gone from main, the later work kept', !fs.existsSync(path.join(R1, 'src', 'gust.js')) && fs.existsSync(path.join(R1, 'src', 'later.js')) && fs.existsSync(path.join(R1, 'src', 'menu.js')));
check('Roll back: the worktree open again, from main now, with the work brought back in one commit', rec(w1).state === 'open' && fs.existsSync(w1.folder) && g(w1.folder, 'rev-parse', 'HEAD^') === rv && fs.readFileSync(path.join(w1.folder, 'src', 'gust.js'), 'utf8').includes('2.6') && rb.bring === g(w1.folder, 'rev-parse', 'HEAD') && rec(w1).base === rv && rec(w1).history.pop().undone === 'rollback');
const rb2 = await wt.rollBack(rec(w1));
check('Roll back twice: refused, it is open', !rb2.ok && g(R1, 'rev-parse', 'main') === rv);
// A later Accept merges it again.
const a4 = await wt.acceptAt(rec(w1), rb.bring, { message: 'Accept once more' });
check('a later Accept merges the work again (fast-forward onto the revert)', a4.ok && a4.mode === 'ff' && fs.readFileSync(path.join(R1, 'src', 'gust.js'), 'utf8').includes('2.6'), JSON.stringify(a4));
wt.accepted(rec(w1));

// ------------------------------------------------------------ Roll back of a fast-forward
const R2 = repo('kite');
const w2 = await work(R2, 'Spectator camera');
commitIn(w2, 'cam.js', 'one\n', 'Camera one');
const k2 = commitIn(w2, 'cam.js', 'two\n', 'Camera two');
const kb = g(R2, 'rev-parse', 'main');
const a5 = await wt.acceptAt(rec(w2), k2);
wt.accepted(rec(w2));
await wt.tidy(rec(w2));
write(path.join(R2, 'other.js'), 'x\n');
g(R2, 'add', '-A');
g(R2, 'commit', '-q', '-m', 'Other');
const rb3 = await wt.rollBack(rec(w2), { message: 'Roll back "Spectator camera"' });
check('Roll back of a fast-forward: one revert commit of the range, the files back as before', a5.mode === 'ff' && rb3.ok && g(R2, 'rev-list', '--count', 'main') === '5' && !fs.existsSync(path.join(R2, 'cam.js')) && fs.existsSync(path.join(R2, 'other.js')) && g(R2, 'diff', '--stat', kb, 'main', '--', 'cam.js') === '', JSON.stringify(rb3));

// ------------------------------------------------------------ a conflict, and the person's own merge half done
const R3 = repo('cards');
const w3 = await work(R3, 'Card faces');
const f3 = commitIn(w3, 'src/app.js', 'export const a = 2;\n', 'Faces');
write(path.join(R3, 'src', 'app.js'), 'export const a = 3;\n');
g(R3, 'commit', '-q', '-am', 'Main changed the same line');
const m3 = g(R3, 'rev-parse', 'main');
const cf = await wt.acceptAt(rec(w3), f3);
check('refused: a conflict with main, the files named, nothing merged', !cf.ok && cf.reason === 'conflict' && cf.files.join(',') === 'src/app.js' && /clash/.test(cf.error) && g(R3, 'rev-parse', 'main') === m3 && g(R3, 'status', '--porcelain') === '', cf.error);
g(R3, 'branch', 'theirs', m3);
g(R3, 'reset', '-q', '--hard', 'HEAD^');
write(path.join(R3, 'src', 'app.js'), 'export const a = 4;\n');
g(R3, 'commit', '-q', '-am', 'Mine');
try { g(R3, 'merge', 'theirs'); } catch { /* conflict, left half done */ }
const half = await wt.acceptAt(rec(w3), f3);
check('refused: the person\'s own merge half done in the main folder; theirs left as it was', !half.ok && half.reason === 'midway' && fs.existsSync(path.join(R3, '.git', 'MERGE_HEAD')), half.error);
g(R3, 'merge', '--abort');

// ------------------------------------------------------------ a restart in the middle
const R4 = repo('arena');
const w4 = await work(R4, 'Arena lights');
const l1 = commitIn(w4, 'lights.js', 'on\n', 'Lights');
write(path.join(R4, 'stage.js'), 'x\n');
g(R4, 'add', '-A');
g(R4, 'commit', '-q', '-m', 'Stage on main');
const lb = g(R4, 'rev-parse', 'main');
// Git merged, then the hub stopped before its record said so.
wt.tag(w4.surfaceId, { accepting: { commit: l1, before: lb, at: new Date().toISOString(), mode: 'merge', work: 'w4', by: 'board' } });
g(R4, 'merge', '--no-ff', '--no-edit', '-m', 'Merge (then the hub stopped)', l1);
const lm = g(R4, 'rev-parse', 'main');
const rc = await wt.recoverAccepts();
const one = rc.find((x) => x.w.surfaceId === w4.surfaceId);
check('restart: an Accept git had merged is finished: merged, with its merge commit, for the hub to record', !!one && one.merged && one.work === 'w4' && rec(w4).state === 'merged' && rec(w4).merged.commit === lm && rec(w4).merged.mode === 'merge' && rec(w4).merged.before === lb, JSON.stringify(rc.map((x) => ({ m: x.merged, s: x.w.state }))));
const dbl = await wt.acceptAt(rec(w4), l1);
check('restart: Accept again never merges twice', !dbl.ok && g(R4, 'rev-parse', 'main') === lm && g(R4, 'rev-list', '--count', '--merges', 'main') === '1');
// The record merged, the main folder still before: Accept from a fresh record pointing at a commit already in.
const R5 = repo('boats');
const w5 = await work(R5, 'Boat wakes');
const b1 = commitIn(w5, 'wake.js', 'w\n', 'Wakes');
const bb = g(R5, 'rev-parse', 'main');
wt.tag(w5.surfaceId, { accepting: { commit: b1, before: bb, at: new Date().toISOString(), mode: 'ff', work: 'w5', by: 'board' } });
g(R5, 'merge', '--ff-only', b1);
const again5 = await wt.acceptAt(rec(w5), b1);
check('restart: Accept again after git fast-forwarded: recorded as that fast-forward, no new commit', again5.ok && again5.already && again5.mode === 'ff' && g(R5, 'rev-parse', 'main') === b1 && g(R5, 'rev-list', '--count', 'main') === '2', JSON.stringify(again5));
// An intent from before git merged: forgotten, nothing merged.
const R6 = repo('trains');
const w6 = await work(R6, 'Train horns');
const h1 = commitIn(w6, 'horn.js', 'h\n', 'Horn');
const hb = g(R6, 'rev-parse', 'main');
wt.tag(w6.surfaceId, { accepting: { commit: h1, before: hb, at: new Date().toISOString(), mode: 'ff', work: 'w6', by: 'board' } });
const rc2 = await wt.recoverAccepts();
const two = rc2.find((x) => x.w.surfaceId === w6.surfaceId);
check('restart: an Accept git had not merged is forgotten, nothing merged, the worktree still open', !!two && !two.merged && !rec(w6).accepting && rec(w6).state === 'open' && g(R6, 'rev-parse', 'main') === hb);

// ------------------------------------------------------------ tidy keeps a worktree with files not committed
const R7 = repo('sails');
const w7 = await work(R7, 'Sail colours');
const s1 = commitIn(w7, 'sail.js', 's\n', 'Sails');
await wt.acceptAt(rec(w7), s1);
wt.accepted(rec(w7));
write(path.join(w7.folder, 'scratch.txt'), 'left over\n');
const t7 = await wt.tidy(rec(w7));
check('tidy keeps a worktree with files not committed, and names them', t7.removed.length === 0 && t7.kept.why === 'uncommitted' && t7.kept.files.join(',') === 'scratch.txt' && fs.existsSync(w7.folder));
const lose = await wt.wouldLose(rec(w6));
check('throwing a worktree away: what it would lose, said first (commits not merged, files not committed)', lose.commits === 1 && lose.files.length === 0, JSON.stringify(lose));

if (!process.env.RAVENRYD_BIN) {
  console.log('SKIP  the live part: set RAVENRYD_BIN to a ravenryd binary');
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* kept */ }
  console.log(fails ? `\n${fails} failed` : `\nall ${passes} passed`);
  process.exit(fails ? 1 : 0);
}

// ------------------------------------------------------------ the live part
// LIVE_PART
