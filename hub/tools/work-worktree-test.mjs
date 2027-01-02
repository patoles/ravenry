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
// - New work (POST /api/plan/start, alongside) in a git project: its own
//   worktree and branch, named after its title, beside the repository; its
//   session started there (its folder, the brief by its full path in its
//   words); the hooks from that folder count as the project's; the Desk's
//   work says where it runs;
// - Accept refused with changes in the way, the files named on the card;
//   then Accept: main fast-forwarded to the commit, the Accept recorded with
//   it; the worktree kept while its session is open, removed once it closes;
// - Reopen: main back, the worktree open again, not accepted;
// - main moved: Accept makes a merge commit; main moved again: Reopen
//   refused and the card offers Roll back; Roll back makes a revert commit,
//   the worktree comes back with the work;
// - a restart in the middle of an Accept (git merged, the record not):
//   the board finishes it, and Accept never merges twice;
// - Start it from a talk gets its own worktree too; stopped, Remove its
//   worktree throws it away;
// - a project that is not a git repository keeps today's way: no worktree,
//   and today's Accept (recorded, nothing merged).
{
const BIN = path.resolve(process.env.RAVENRYD_BIN);
const MC = path.join(T, 'mc');
const HOME = path.join(T, 'home');
const FAKE = path.join(T, 'fake');
const PLAIN = path.join(T, 'plain-proj');
for (const d of [MC, FAKE, PLAIN, path.join(HOME, '.claude')]) fs.mkdirSync(d, { recursive: true });
const G = repo('pond');
write(path.join(G, 'BRIEF.md'), '# Pond\n\nGoal: A pond game.\n\n## Next step\nGo.\n');
g(G, 'add', '-A');
g(G, 'commit', '-q', '-m', 'Brief');
write(path.join(PLAIN, 'BRIEF.md'), '# Notes\n\nGoal: Notes.\n\n## Next step\nGo.\n');
// The planner's stand-in: a plan with one Do step and one done-when check, no questions.
const PLANNER = path.join(T, 'planner.mjs');
fs.writeFileSync(PLANNER, `let i='';process.stdin.on('data',(d)=>{i+=d;});process.stdin.on('end',()=>{const t=(i.match(/Their words: "([^"]+)"|His words: "([^"]+)"/)||[])[1]||'Work';const out={title:t,reply:'Here are your steps.',steps:[{id:'new',kind:'do',text:'Build it',detail:'',arms:[],choices:[],rule:''},{id:'new',kind:'done',text:'It works in the editor',detail:'',arms:[],choices:[],rule:''}],questions:[]};process.stdout.write(JSON.stringify({type:'result',subtype:'success',is_error:false,result:JSON.stringify(out),structured_output:out,usage:{input_tokens:1,output_tokens:1},total_cost_usd:0}));});\n`);
// The worker's stand-in: writes down its words and folder, says SessionStart and Stop from there, then waits.
const WORKER = path.join(T, 'worker.mjs');
fs.writeFileSync(WORKER, `import fs from 'node:fs';import crypto from 'node:crypto';import {spawnSync,spawn} from 'node:child_process';
const sid=crypto.randomUUID();const n=Date.now()+'-'+process.pid;
fs.writeFileSync(${JSON.stringify(FAKE)}+'/worker-'+n+'.json',JSON.stringify({argv:process.argv.slice(2),cwd:process.cwd(),sid,pane:process.env.RAVENRY_PANE||null}));
for(const e of ['SessionStart','Stop'])spawnSync(${JSON.stringify(BIN)},['hook','--assistant','claude'],{input:JSON.stringify({hook_event_name:e,session_id:sid,cwd:process.cwd(),...(e==='SessionStart'?{source:'startup',model:'claude-opus-5-5'}:{last_assistant_message:'Done.'})})});
const st=${JSON.stringify(FAKE)}+'/desk-'+n+'.json';fs.writeFileSync(st,JSON.stringify({said:'Done.'}));
const c=spawn(process.execPath,[${JSON.stringify(path.join(ROOT, 'tools', 'fake-desk-claude.mjs'))},st,${JSON.stringify(FAKE)}+'/desk-'+n+'.log'],{stdio:'inherit'});c.on('exit',(x)=>process.exit(x||0));\n`);
const WORKER_SH = path.join(T, 'claude-worker');
fs.writeFileSync(WORKER_SH, `#!/bin/sh\nexec '${process.execPath}' '${WORKER}' "$@"\n`, { mode: 0o755 });
const LEAD_SH = path.join(T, 'claude-lead');
fs.writeFileSync(LEAD_SH, `#!/bin/sh\nexport FAKE_DIR='${FAKE}' FAKE_PROJ='${G}'\nexec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-talk-lead.mjs')}' "$@"\n`, { mode: 0o755 });
const SETTINGS = path.join(T, 'claude-settings.json');
fs.writeFileSync(SETTINGS, '{}');
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false, launchCommand: WORKER_SH, handoffAutoStart: false }, projects: [
  { id: 'pond', name: 'Pond', folder: G, workspaces: [], brief: 'BRIEF.md' },
  { id: 'notes', name: 'Notes', folder: PLAIN, workspaces: [], brief: 'BRIEF.md' },
] }, null, 2));
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvw-'));
const RUN = path.join(D, 'run');
// A free port, so two runs at once never talk to each other's board.
const PORT = await (await import('./worker-fixture.mjs')).freePort();
const base = `http://localhost:${PORT}`;
const DENV = { HOME, PATH: '/usr/bin:/bin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: path.join(D, 'state') };
const FALSE = JSON.stringify(['/usr/bin/false']);
const daemon = spawn(BIN, ['serve'], { env: DENV, stdio: 'ignore' });
const env = {
  ...DENV, ...WHO, TMPDIR: os.tmpdir(), PATH: process.env.PATH, RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry', RAVENRY_DAEMON_BIN: BIN, RAVENRY_TALK_CLAUDE: LEAD_SH,
  MC_CLAUDE_SETTINGS: SETTINGS, MC_CLAUDE_PROJECTS: path.join(HOME, '.claude', 'projects'), MC_GLOBAL_CLAUDE_MD: path.join(HOME, '.claude', 'CLAUDE.md'),
  MC_CODEX: '0', TEST_RAVENRY: '1', MC_TEST: '1', MC_CLAUDE_BIN: '/usr/bin/false', MC_PRINT_COMMAND: FALSE, MC_MOCKUP_COMMAND: FALSE, MC_REPEATS_COMMAND: FALSE,
  MC_PLAN_COMMAND: JSON.stringify([process.execPath, PLANNER]),
  RAVENRY_SSH: '/usr/bin/false', MC_OPEN_COMMAND: JSON.stringify(['/usr/bin/true']), MC_NO_EVENTS: '0',
};
for (const k of ['RAVENRY_HUB_URL', 'RAVENRY_PANE', 'RAVENRY_SOCKET', 'RAVENRY_TALK_TOKEN']) delete env[k];
let board = null;
let boardLog = '';
const startBoard = () => {
  board = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], { env: withStubMachine(env), stdio: ['ignore', 'pipe', 'pipe'] });
  board.stdout.on('data', (d) => { boardLog += d; });
  board.stderr.on('data', (d) => { boardLog += d; });
};
startBoard();
let done = false;
process.on('exit', () => { if (board) board.kill('SIGTERM'); daemon.kill('SIGTERM'); try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ } if (done) { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* kept */ } } });
async function call(method, p, body) {
  const r = await fetch(base + p, method === 'GET' ? {} : { method, headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body || {}) });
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
    await sleep(150);
  }
}
const state = async () => (await call('GET', '/api/state')).body;
const workBy = async (id) => ((await state()).works || []).find((w) => w.id === id) || null;
const workers = () => fs.readdirSync(FAKE).filter((f) => /^worker-.*\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(FAKE, f), 'utf8')));
const SOCK = await until(async () => { const n = fs.existsSync(RUN) && fs.readdirSync(RUN).find((x) => x.endsWith('.sock')); return n ? path.join(RUN, n) : null; });
const up = await until(async () => (await call('GET', '/api/state')).status === 200, 20000);
check('live: the board is up', !!up && !!SOCK, boardLog.slice(-600));
if (!up) process.exit(1);
await sleep(2500);
const BRIEF = path.join(G, 'BRIEF.md');
// The worker ticks its plan in the project's brief, with a Proof line under each step.
const tickAll = (file, title) => {
  const t = fs.readFileSync(file, 'utf8');
  const i = t.indexOf(`### ${title}`);
  const j = t.indexOf('\n### ', i + 4) > 0 ? t.indexOf('\n### ', i + 4) : t.indexOf('\n## ', i + 4) > 0 ? t.indexOf('\n## ', i + 4) : t.length;
  const block = t.slice(i, j).replace(/^- \[ \] (Do|Done when): (.*)$/gm, (m, k, x) => `- [x] ${k}: ${x}\n  - Proof: looked at it (10:00)`);
  fs.writeFileSync(file, t.slice(0, i) + block + t.slice(j));
};
async function newWork(project, words) {
  const d = await call('POST', '/api/plan/own', { projectId: project, text: words });
  await until(async () => { const r = await call('GET', `/api/plan/draft?projectId=${project}`); return r.body && r.body.draft && !r.body.draft.busy && r.body.draft.steps.length ? r.body.draft : null; });
  const st = await call('POST', '/api/plan/start', { projectId: project, alongside: true });
  return { d, st };
}

// ------------------------------------------------------------ New work: its own worktree
const n1 = await newWork('pond', 'Ripples when a stone lands');
const s1 = n1.st;
const WT1 = path.join(TMP, 'pond-ripples-when-a-stone-lands');
check('live, New work: started in its own worktree beside the repository, on its own branch named after it', s1.status === 200 && s1.body.via === 'worktree' && s1.body.worktree.branch === 'ravenry/ripples-when-a-stone-lands' && s1.body.worktree.folder === WT1 && fs.existsSync(WT1) && g(WT1, 'symbolic-ref', '--short', 'HEAD') === 'ravenry/ripples-when-a-stone-lands' && g(G, 'rev-parse', 'main') === g(WT1, 'rev-parse', 'HEAD'), s1.text + boardLog.slice(-800));
const k1 = await until(async () => workers().find((x) => fs.realpathSync(x.cwd) === WT1) || null);
check('live: its session runs inside the worktree folder, a pane of its own', !!k1 && !!k1.pane && s1.body.surfaceId === `ravenry:${k1.pane}`, JSON.stringify(workers()));
const words1 = k1 ? k1.argv.join(' ') : '';
check('live: its words name the plan in the project\'s brief by its full path, and the worktree to commit in', words1.includes(`Run the plan "Ripples when a stone lands" in ${BRIEF}`) && words1.includes(`You work in your own git worktree, ${WT1}, on the branch ravenry/ripples-when-a-stone-lands: commit your work there. The plan stays in ${BRIEF}`), words1.slice(0, 400));
const id1 = s1.body.workId;
const v1 = await until(async () => { const w = await workBy(id1); return w && w.sessions.some((x) => x.live && x.mine) ? w : null; });
check('live: the Desk\'s piece of work says where it runs: its folder and branch, its own', !!v1 && v1.worktree && v1.worktree.own && v1.worktree.folder === WT1 && v1.worktree.branch === 'ravenry/ripples-when-a-stone-lands' && v1.worktree.name === 'pond-ripples-when-a-stone-lands' && v1.worktree.state === 'open' && v1.worktree.baseBranch === 'main', JSON.stringify(v1 ? v1.worktree : { w: await workBy(id1), p: ((await state()).projects || []).map((p) => p.sessions.map((x) => [x.surfaceId, x.sessionId, x.live, x.state])) }));
const sp1 = await until(async () => { const p = ((await state()).projects || []).find((x) => x.id === 'pond'); return p && p.sessions.find((x) => x.sessionId === k1.sid) ? p : null; });
check('live: its hooks, sent from the worktree folder, count as the project\'s session', !!sp1, JSON.stringify(((await state()).projects || []).map((p) => [p.id, p.sessions.map((x) => x.sessionId)])));
check('live: worktrees.json names the piece of work', JSON.parse(fs.readFileSync(path.join(MC, 'worktrees.json'), 'utf8')).worktrees.some((x) => x.folder === WT1 && x.work === id1 && x.projectId === 'pond'));

// The worker commits in its worktree and ticks its plan in the brief.
write(path.join(WT1, 'src', 'ripple.js'), 'export const ripple = 1;\n');
g(WT1, 'add', '-A');
g(WT1, 'commit', '-q', '-m', 'Ripples');
const P1 = g(WT1, 'rev-parse', 'HEAD');
tickAll(BRIEF, 'Ripples when a stone lands');
const r1 = await until(async () => { const w = await workBy(id1); return w && w.state === 'ready' ? w : null; }, 20000);
check('live: ticked by its worker, at rest: ready to accept', !!r1, JSON.stringify(await workBy(id1)));

// Changes in the way, then Accept.
write(path.join(G, 'src', 'ripple.js'), 'my own ripple\n');
const main0 = g(G, 'rev-parse', 'main');
const ref1 = await call('POST', '/api/works/accept', { id: id1 });
const rv1 = await until(async () => { const w = await workBy(id1); return w && w.refused ? w : null; });
check('live: Accept refused with changes in the way, the files named, nothing merged', ref1.status === 409 && ref1.body.reason === 'dirty' && ref1.body.files.join(',') === 'src/ripple.js' && g(G, 'rev-parse', 'main') === main0, ref1.text);
check('live: the card keeps the reason in plain words', !!rv1 && rv1.refused.act === 'accept' && /Your main folder has changes in the way: src\/ripple\.js/.test(rv1.refused.error) && rv1.state === 'ready', JSON.stringify(rv1 && rv1.refused));
fs.rmSync(path.join(G, 'src', 'ripple.js'));
const acc1 = await call('POST', '/api/works/accept', { id: id1 });
check('live: Accept fast-forwards main to exactly the proven commit', acc1.status === 200 && acc1.body.merge.mode === 'ff' && g(G, 'rev-parse', 'main') === P1 && acc1.body.merge.proven === P1, acc1.text);
const gl = JSON.parse(fs.readFileSync(path.join(MC, 'plan-gates.json'), 'utf8'));
const accRec = Object.values(gl.plans || gl).map((x) => x && x.accepted).find((a) => a && a.commit === P1);
check('live: the Accept is recorded with that commit', !!accRec && accRec.merge.mode === 'ff' && accRec.merge.into === 'main', JSON.stringify(accRec));
check('live: its worktree kept while its session is open there, said why', acc1.body.kept && acc1.body.kept.why === 'session' && fs.existsSync(WT1));
const va1 = await until(async () => { const w = await workBy(id1); return w && w.state === 'accepted' ? w : null; });
check('live: accepted; the card says what was merged and that Reopen undoes it; the refusal gone', !!va1 && va1.worktree.merged.mode === 'ff' && va1.worktree.merged.proven === P1.slice(0, 7) && va1.worktree.undo === 'reopen' && va1.worktree.kept.why === 'session' && !va1.refused, JSON.stringify(va1 && va1.worktree));
execFileSync(BIN, ['close', '--socket', SOCK, k1.pane], { env: DENV });
const vt1 = await until(async () => { const w = await workBy(id1); return w && w.worktree && w.worktree.removed ? w : null; }, 40000);
check('live: once its session closed, its worktree and branch are removed, and the card says so', !!vt1 && vt1.worktree.removed.join(',') === 'worktree,branch' && !fs.existsSync(WT1) && !gOk(G, 'show-ref', '--verify', '--quiet', 'refs/heads/ravenry/ripples-when-a-stone-lands'), JSON.stringify(vt1 && vt1.worktree) + boardLog.slice(-400));

// Reopen while main has not moved.
const ro1 = await call('POST', '/api/works/reopen', { id: id1 });
const vr1 = await until(async () => { const w = await workBy(id1); return w && w.state !== 'accepted' ? w : null; });
check('live: Reopen: main back to its commit before, the worktree open again on its branch, not accepted', ro1.status === 200 && g(G, 'rev-parse', 'main') === main0 && fs.existsSync(WT1) && g(WT1, 'rev-parse', 'HEAD') === P1 && !!vr1 && vr1.worktree.state === 'open' && !vr1.accepted, ro1.text);

// Main moves: Accept makes a merge commit.
write(path.join(G, 'src', 'lily.js'), 'export const lily = 1;\n');
g(G, 'add', 'src/lily.js');
g(G, 'commit', '-q', '-m', 'Lily pads, on main');
const moved = g(G, 'rev-parse', 'main');
await until(async () => { const w = await workBy(id1); return w && w.state === 'ready' ? w : null; });
const acc2 = await call('POST', '/api/works/accept', { id: id1 });
const mc2 = g(G, 'rev-parse', 'main');
check('live: main moved: Accept makes a merge commit of main and the proven commit', acc2.status === 200 && acc2.body.merge.mode === 'merge' && g(G, 'rev-parse', `${mc2}^1`) === moved && g(G, 'rev-parse', `${mc2}^2`) === P1 && g(G, 'log', '-1', '--format=%s') === 'Accept "Ripples when a stone lands" (Ravenry)', acc2.text);
// Main moves again: Reopen refused, Roll back offered, then made.
write(path.join(G, 'src', 'frog.js'), 'export const frog = 1;\n');
g(G, 'add', 'src/frog.js');
g(G, 'commit', '-q', '-m', 'Frogs, on main');
const later = g(G, 'rev-parse', 'main');
const vb = await until(async () => { const w = await workBy(id1); return w && w.state === 'accepted' && w.worktree.undo === 'rollback' ? w : null; }, 20000);
check('live: main moved on since the Accept: the card offers Roll back', !!vb, JSON.stringify((await workBy(id1))?.worktree));
const ro2 = await call('POST', '/api/works/reopen', { id: id1 });
check('live: Reopen refused once main moved, it says Roll back, nothing changed', ro2.status === 409 && ro2.body.reason === 'moved' && /Roll back/.test(ro2.body.error) && g(G, 'rev-parse', 'main') === later, ro2.text);
const rb = await call('POST', '/api/works/reopen', { id: id1, rollBack: true });
const rvc = g(G, 'rev-parse', 'main');
const vrb = await until(async () => { const w = await workBy(id1); return w && w.state !== 'accepted' && w.worktree.rolledBack ? w : null; });
check('live: Roll back: one revert commit on main (of the merge), the later work kept', rb.status === 200 && rb.body.revert === rvc && g(G, 'rev-parse', `${rvc}^`) === later && !fs.existsSync(path.join(G, 'src', 'ripple.js')) && fs.existsSync(path.join(G, 'src', 'frog.js')) && /Ravenry-Rollback/.test(g(G, 'log', '-1', '--format=%B')), rb.text);
check('live: after Roll back the worktree is open again with the work, not accepted, the card says rolled back', !!vrb && vrb.worktree.state === 'open' && vrb.worktree.rolledBack.revert === rvc.slice(0, 7) && fs.existsSync(path.join(WT1, 'src', 'ripple.js')) && !vrb.accepted, JSON.stringify(vrb && vrb.worktree));

// A restart in the middle of an Accept: git merged, the board stopped before it recorded it.
const P2 = g(WT1, 'rev-parse', 'HEAD');
const before2 = g(G, 'rev-parse', 'main');
board.kill('SIGTERM');
await until(async () => board.exitCode !== null || board.signalCode !== null || null, 10000);
const wj = JSON.parse(fs.readFileSync(path.join(MC, 'worktrees.json'), 'utf8'));
const r2 = wj.worktrees.find((x) => x.work === id1);
r2.accepting = { commit: P2, before: before2, at: new Date().toISOString(), mode: 'ff', work: id1, by: 'board' };
fs.writeFileSync(path.join(MC, 'worktrees.json'), JSON.stringify(wj, null, 2));
g(G, 'merge', '--ff-only', '-q', P2);
const commitsAt = g(G, 'rev-list', '--count', 'main');
startBoard();
const vrs = await until(async () => { const w = await workBy(id1); return w && w.state === 'accepted' ? w : null; }, 30000);
check('live, restart: the Accept git had merged is finished and recorded, nothing merged again', !!vrs && g(G, 'rev-parse', 'main') === P2 && g(G, 'rev-list', '--count', 'main') === commitsAt && /its Accept recorded after the restart/.test(boardLog), JSON.stringify(vrs && vrs.worktree) + boardLog.slice(-600));
const acc3 = await call('POST', '/api/works/accept', { id: id1 });
check('live, restart: Accept again is refused, never a second merge', acc3.status === 409 && g(G, 'rev-list', '--count', 'main') === commitsAt, acc3.text);

// ------------------------------------------------------------ Start it from a talk: a worktree too
await call('POST', '/api/talk/say', { text: 'MARK work@Pond: Herons scare the fish' });
const ti = await until(async () => { const t = (await call('GET', '/api/talk')).body.talk; return (t.items || []).find((i) => i.kind === 'work' && i.work && i.work.projectName === 'Pond') || null; }, 20000);
const ts = ti ? await call('POST', '/api/talk/item', { id: ti.id, action: 'start' }) : { status: 0, text: 'no item' };
const WT2 = path.join(TMP, `pond-${wt.slug(ti ? ti.work.title : '')}`);
check('live, Start it from a talk: started in its own worktree and branch, named after it', ts.status === 200 && ts.body.item.work.started.via === 'worktree' && ts.body.item.work.started.worktree.folder === WT2 && fs.existsSync(WT2) && g(WT2, 'symbolic-ref', '--short', 'HEAD') === `ravenry/${wt.slug(ti.work.title)}`, ts.text + boardLog.slice(-600));
const k2 = await until(async () => workers().find((x) => fs.realpathSync(x.cwd) === WT2) || null);
const v2 = await until(async () => { const w = await workBy(ti.work.id); return w && w.worktree && w.worktree.own ? w : null; });
check('live, Start it: its session runs in the worktree; the work says where it runs', !!k2 && !!v2 && v2.worktree.folder === WT2, JSON.stringify(v2 && v2.worktree));
// Talk goes on while a worktree is open (its folder denied to the lead, as a project's).
const say2 = await call('POST', '/api/talk/say', { text: 'And what comes after the herons?' });
check('live: Talk takes the next message while a worktree is open', say2.status === 200, say2.text);
// Stopped, its worktree can be thrown away.
execFileSync(BIN, ['close', '--socket', SOCK, k2.pane], { env: DENV });
const tb = fs.readFileSync(BRIEF, 'utf8');
fs.writeFileSync(BRIEF, tb.replace(`### ${ti.work.title}\n`, `### ${ti.work.title}\nStopped: 2026-11-29 12:00.\n`));
const stp = await call('POST', '/api/plan/stop', { projectId: 'pond' });
const vs = await until(async () => { const w = await workBy(ti.work.id); return w && w.worktree && w.worktree.removable ? w : null; }, 20000);
check('live: a stopped piece of work offers to remove its worktree', !!vs, stp.text + JSON.stringify((await workBy(ti.work.id))?.plan));
const rm = await call('POST', '/api/works/worktree', { id: ti.work.id, act: 'remove' });
check('live: Remove its worktree: its folder and branch gone', rm.status === 200 && !fs.existsSync(WT2) && !gOk(G, 'show-ref', '--verify', '--quiet', `refs/heads/ravenry/${wt.slug(ti.work.title)}`), rm.text);

// ------------------------------------------------------------ a project with no git: done by itself
// Nothing to merge, so nothing to accept (docs/CHECKER.md section 7, since 2026-12-13): under Done today with its result
// and Reopen. Reopened, it waits for the person's Accept, which merges nothing.
const n3 = await newWork('notes', 'Tidy the notes');
const s3 = n3.st;
check('live, no git: New work runs in the project\'s folder, no worktree', s3.status === 200 && s3.body.via !== 'worktree' && !s3.body.worktree, s3.text);
const id3 = s3.body.workId;
await until(async () => workers().find((x) => fs.realpathSync(x.cwd) === fs.realpathSync(PLAIN)) || null);
tickAll(path.join(PLAIN, 'BRIEF.md'), 'Tidy the notes');
const r3 = await until(async () => { const w = await workBy(id3); return w && w.state === 'accepted' ? w : null; }, 20000);
check('live, no git: every step proven, it is done by itself, its result there to read under Done today, no worktree on its card',
  !!r3 && r3.autoDone === true && r3.accepted.by === 'auto' && /^Done at \d\d:\d\d$/.test(r3.line) && Array.isArray(r3.steps) && r3.steps.length > 0 && !(r3.worktree && r3.worktree.own), JSON.stringify(r3 && [r3.line, r3.accepted, r3.steps, r3.worktree]));
const acc4 = await call('POST', '/api/works/accept', { id: id3 });
check('live, no git: an Accept has nothing left to say: refused', acc4.status === 409 && /accepted already/.test(acc4.body.error), acc4.text);
const ro4 = await call('POST', '/api/works/reopen', { id: id3 });
const r4 = await until(async () => { const w = await workBy(id3); return w && w.state === 'ready' ? w : null; }, 20000);
await sleep(3000);
check('live, no git: Reopen: ready to accept, and never done by itself again while its plan stays as it was', ro4.status === 200 && !!r4 && (await workBy(id3)).state === 'ready', ro4.text);
const acc5 = await call('POST', '/api/works/accept', { id: id3 });
check('live, no git: then the person\'s Accept: recorded as theirs, nothing merged', acc5.status === 200 && !acc5.body.merge && !!acc5.body.accepted && acc5.body.accepted.by === 'board', acc5.text);

check('the person\'s Claude settings file was never touched', fs.readFileSync(SETTINGS, 'utf8') === '{}');
done = !fails;
console.log(fails ? `\n${fails} failed  (scratch: ${T})` : `\nall ${passes} passed`);
process.exit(fails ? 1 : 0);
}
