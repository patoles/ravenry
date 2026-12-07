// A git worktree per session (POST /api/sessions/start with worktree:
// true), and what the review pane reads and does with it: the session's
// diff, and the merge back (hub/docs/SESSIONS.md, Worktrees).
//
// A session started this way works on its own branch, ravenry/<slug>, in a
// sibling folder of the repository, <parent>/<repo folder>-<slug>, so
// parallel sessions of one project never write the same files. The record
// of each one is <RAVENRY_HOME>/worktrees.json:
//
//   { "version": 1, "worktrees": [ {
//       surfaceId, pane, machine (null: this computer), projectId,
//       repo (the main work tree's top folder), folder (the worktree's),
//       cwd (where the session started: the same subfolder of the
//       worktree as the project folder is of the repository),
//       branch, base (the commit it started from), baseBranch (the branch
//       the repository had checked out, or null when detached),
//       name, created_at, state ("open", "merged" or "discarded"),
//       merged? { mode, commit, before, tip, at } (before: the base
//       branch's commit before the merge, tip: the session branch's),
//       unmerged_at?, branch_deleted_at?
//   } ] }
//
// Every git command runs with execFile (no shell), with a timeout.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import os from 'node:os';
import { RAVENRY_HOME, assertDataWrite, isTestEnv, inRepoTmp, inCheckoutTmp, testData } from './home.mjs';

export const FILE = path.join(RAVENRY_HOME, 'worktrees.json');
const GIT_MS = 15000;
export const MAX_DIFF = 2 * 1024 * 1024;
const MAX_FILES = 500;

// On macOS /usr/bin/git is a stand-in that asks xcrun for the real git at
// every call, and in the hub service the first ask took 1.8 s (2026-11-07,
// on a session's start). The real binary is found once, when the hub
// starts, off any click's path, and run directly. RAVENRY_GIT overrides.
let gitBin = process.env.RAVENRY_GIT || 'git';
export const gitFound = (process.platform === 'darwin' && !process.env.RAVENRY_GIT
  ? new Promise((resolve) => {
    execFile('/usr/bin/xcrun', ['--find', 'git'], { timeout: 20000 }, (err, out) => {
      const p = String(out || '').trim();
      if (!err && p.startsWith('/') && fs.existsSync(p)) gitBin = p;
      resolve(gitBin);
    });
  })
  : Promise.resolve(gitBin));

export async function git(cwd, args, opts = {}) {
  await gitFound;
  return gitRun(cwd, args, opts);
}

function gitRun(cwd, args, { timeout = GIT_MS, maxBuffer = 16 * 1024 * 1024, okCodes = [0] } = {}) {
  const t0 = Date.now();
  return new Promise((resolve) => {
    execFile(gitBin, ['-C', cwd, ...args], { timeout, maxBuffer, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' } }, (err, stdout, stderr) => {
      // A slow git shows in the log (a session's start waits on it).
      if (Date.now() - t0 > 400) console.log(`worktrees: git ${args.slice(0, 2).join(' ')} took ${Date.now() - t0} ms`);
      const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0;
      resolve({ ok: okCodes.includes(code), code, out: String(stdout || ''), err: String(stderr || (err && err.killed ? 'git took too long' : '') || (err && typeof err.code !== 'number' ? err.message : '')).trim() });
    });
  });
}

// ------------------------------------------------------------ the record

export function load(file = FILE) {
  try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(j.worktrees) ? j.worktrees : []; } catch { return []; }
}
function save(list, file = FILE) {
  assertDataWrite(file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, worktrees: list }, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}
export function bySurface(surfaceId, file = FILE) { return load(file).find((w) => w.surfaceId === surfaceId) || null; }
export function record(w, file = FILE) { const list = load(file).filter((x) => x.surfaceId !== w.surfaceId); list.push(w); save(list, file); return w; }
function update(surfaceId, patch, file = FILE) {
  const list = load(file);
  const w = list.find((x) => x.surfaceId === surfaceId);
  if (!w) return null;
  Object.assign(w, patch);
  save(list, file);
  return w;
}
// [{ folder, projectId }] of the open worktrees, for decisions.resolveProject.
export const folders = (file = FILE) => load(file).filter((w) => w.state === 'open' && w.projectId).map((w) => ({ folder: w.folder, projectId: w.projectId }));

// ------------------------------------------------------------ making one

export function slug(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

const scratchOnly = () => isTestEnv() || testData();
function testRepo(repo) {
  const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  const r = real(repo);
  const under = (dir) => { const x = path.relative(real(dir), r); return !!x && !x.startsWith('..') && !path.isAbsolute(x); };
  // Any .tmp of the checkout too (the hub's, the repo's, a package's), where the app's harnesses keep their
  // boards and their projects. macOS's own temporary folders (/var/folders) whatever TMPDIR the board was started with.
  return inRepoTmp(r) || inCheckoutTmp(r) || [os.tmpdir(), '/tmp', '/private/tmp', '/var/folders', '/private/var/folders'].some(under);
}

// Where `folder` is in the code a copy of `repo` starts from (`commit`): its path from its work tree's top ('' at
// the top), or null when that commit does not hold it, a folder git ignores or one never committed inside a bigger
// repository. A copy of that repository would not have the project in it, and the session would start at the top
// of someone else's code (2026-12-07: a board's project in an ignored .tmp folder of this source tree got a
// worktree of the whole tree beside the checkout). A project in a committed subfolder of its repository (a
// monorepo's package) is held, and its session starts in the same subfolder of the copy.
async function heldAt(repo, top, folder, commit) {
  const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  const rel = path.relative(real(top), real(folder));
  if (!rel) return '';
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const t = await git(repo, ['cat-file', '-t', `${commit}:${rel.split(path.sep).join('/')}`], { okCodes: [0, 128] });
  return t.code === 0 && t.out.trim() === 'tree' ? rel : null;
}
const notHeld = (folder, repo) => `${folder} is not part of the code of ${repo} (git ignores it, or it was never committed there), so a copy of that repository would not hold it.`;

// Makes the branch and its worktree for a session in `folder` (a git work
// tree). `name` names the session (else a short id). Returns { ok, repo,
// folder, cwd, branch, base, baseBranch, name } or { ok: false, status, error }.
export async function create(folder, { name = null } = {}) {
  if (!folder || !path.isAbsolute(folder) || !fs.existsSync(folder)) return { ok: false, status: 400, error: 'The session\'s folder does not exist here.' };
  const top = await git(folder, ['rev-parse', '--show-toplevel']);
  if (!top.ok) return { ok: false, status: 409, error: `${folder} is not in a git repository, so it cannot have a worktree.` };
  // The main work tree, even when the folder is itself a linked worktree.
  const common = await git(folder, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const repo = common.ok && path.basename(common.out.trim()) === '.git' ? path.dirname(common.out.trim()) : top.out.trim();
  // A test, or a board on scratch data (the app's harness, the demo boards),
  // only ever makes a worktree of a scratch repository: inside a .tmp test
  // folder whose repository is that folder's own, or in the system's
  // temporary folders. On 2026-11-07 a test asked for one in a folder of
  // .tmp that had no repository of its own, and git found this source
  // tree's, so the worktree landed beside the real checkout.
  if (scratchOnly() && !testRepo(repo)) return { ok: false, status: 409, error: `A test makes worktrees of scratch repositories only, not of ${repo}.` };
  const head = await git(repo, ['rev-parse', '--verify', 'HEAD']);
  if (!head.ok) return { ok: false, status: 409, error: 'The repository has no commit yet, so there is nothing to branch from.' };
  const base = head.out.trim();
  const rel = await heldAt(repo, top.out.trim(), folder, base);
  if (rel == null) return { ok: false, status: 409, error: notHeld(folder, repo) };
  const br = await git(repo, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { okCodes: [0, 1] });
  const baseBranch = br.code === 0 ? br.out.trim() : null;
  const id = crypto.randomBytes(3).toString('hex');
  let s = slug(name) || `session-${id}`;
  const parent = path.dirname(repo);
  const repoName = path.basename(repo);
  for (let n = 1; ; n++) {
    const cand = n === 1 ? s : `${s}-${n}`;
    const exists = await git(repo, ['show-ref', '--verify', '--quiet', `refs/heads/ravenry/${cand}`], { okCodes: [0, 1] });
    if (exists.code === 1 && !fs.existsSync(path.join(parent, `${repoName}-${cand}`))) { s = cand; break; }
    if (n > 50) return { ok: false, status: 409, error: 'Too many worktrees with that name already.' };
  }
  const branch = `ravenry/${s}`;
  const wt = path.join(parent, `${repoName}-${s}`);
  const add = await git(repo, ['worktree', 'add', '-b', branch, wt, base], { timeout: 60000 });
  if (!add.ok) return { ok: false, status: 500, error: `git could not make the worktree: ${add.err || add.out}` };
  const cwd = rel && fs.existsSync(path.join(wt, rel)) ? path.join(wt, rel) : wt;
  return { ok: true, repo, folder: wt, cwd, branch, base, baseBranch, name: s };
}

// Takes a worktree and its branch away (a start that failed, a discard).
// `force` also throws away uncommitted changes and an unmerged branch;
// `keepBranch` (after a merge) leaves the branch.
export async function removeTree(w, { force = false, keepBranch = false } = {}) {
  const out = [];
  if (fs.existsSync(w.folder)) {
    const r = await git(w.repo, ['worktree', 'remove', ...(force ? ['--force'] : []), w.folder], { timeout: 60000 });
    if (!r.ok) return { ok: false, error: `git could not remove the worktree: ${r.err}` };
    out.push('worktree');
  } else {
    await git(w.repo, ['worktree', 'prune']);
  }
  if (keepBranch) return { ok: true, removed: out };
  const d = await git(w.repo, ['branch', force ? '-D' : '-d', w.branch]);
  if (d.ok) out.push('branch');
  else if (!/not found/.test(d.err)) return { ok: false, error: `git kept the branch ${w.branch}: ${d.err}` };
  return { ok: true, removed: out };
}

// ------------------------------------------------------------ the diff

// The uncommitted files of a work tree ("M path", "?? path", ...).
async function dirty(folder) {
  const r = await git(folder, ['status', '--porcelain=v1', '-uall']);
  return r.ok ? r.out.split('\n').filter(Boolean).map((l) => ({ status: l.slice(0, 2).trim(), path: l.slice(3) })) : null;
}

// Where the session's work starts: the merge base with the branch it came
// from (what merging brings), else the commit it started on.
export async function diffBase(w) {
  if (w.baseBranch) {
    const mb = await git(w.repo, ['merge-base', w.baseBranch, w.branch]);
    if (mb.ok && mb.out.trim()) return mb.out.trim();
  }
  return w.base;
}

// The session's work against its base, committed and not: { ok, base,
// head, files: [{ path, added, removed, status, binary? }], diff (unified
// text), truncated, uncommitted: [paths] }.
export async function diff(w, { max = MAX_DIFF } = {}) {
  if (!fs.existsSync(w.folder)) return { ok: false, status: 410, error: 'Its worktree is gone.' };
  const base = await diffBase(w);
  const head = (await git(w.folder, ['rev-parse', 'HEAD'])).out.trim();
  const ns = await git(w.folder, ['diff', '--numstat', '-M', base]);
  const ds = await git(w.folder, ['diff', '--name-status', '-M', base]);
  if (!ns.ok || !ds.ok) return { ok: false, status: 500, error: `git diff failed: ${ns.err || ds.err}` };
  const status = new Map(ds.out.split('\n').filter(Boolean).map((l) => { const p = l.split('\t'); return [p[p.length - 1], p[0][0]]; }));
  const files = ns.out.split('\n').filter(Boolean).map((l) => {
    const [a, r, ...rest] = l.split('\t');
    const p = rest.join('\t');
    const name = p.includes(' => ') ? (status.has(p) ? p : [...status.keys()].find((k) => p.endsWith(k.split('/').pop())) || p) : p;
    return { path: name, added: a === '-' ? 0 : Number(a), removed: r === '-' ? 0 : Number(r), status: status.get(name) || 'M', ...(a === '-' ? { binary: true } : {}) };
  });
  let text = (await git(w.folder, ['diff', '-M', base], { maxBuffer: max * 2 + 1024 })).out;
  const st = await dirty(w.folder) || [];
  const untracked = st.filter((x) => x.status === '??').map((x) => x.path);
  for (const f of untracked.slice(0, MAX_FILES)) {
    const u = await git(w.folder, ['diff', '--no-index', '--', '/dev/null', f], { okCodes: [0, 1] });
    const lines = u.out.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).length;
    files.push({ path: f, added: lines, removed: 0, status: 'A', untracked: true, ...(/^Binary files/m.test(u.out) ? { binary: true } : {}) });
    if (text.length < max) text += u.out;
  }
  const truncated = text.length > max || files.length > MAX_FILES;
  return { ok: true, base, head, branch: w.branch, files: files.slice(0, MAX_FILES), diff: text.length > max ? text.slice(0, max) : text, truncated, uncommitted: st.map((x) => x.path), check: await mergeCheck(w, base) };
}

// Whether the session's branch merges cleanly into the branch it came
// from now (git merge-tree, which touches no work tree): { clean,
// conflicts, moved (commits on the base branch since the merge base),
// ahead (the session's commits past it) }, or null without a base branch.
export async function mergeCheck(w, mergeBase = null) {
  if (!w.baseBranch) return null;
  const mb = mergeBase || await diffBase(w);
  const count = async (range) => { const r = await git(w.repo, ['rev-list', '--count', range]); return r.ok ? Number(r.out.trim()) || 0 : 0; };
  const mt = await git(w.repo, ['merge-tree', '--write-tree', '--name-only', '--no-messages', w.baseBranch, w.branch], { okCodes: [0, 1] });
  const conflicts = mt.code === 1 ? mt.out.split('\n').slice(1).map((x) => x.trim()).filter(Boolean) : [];
  return { clean: mt.code === 0, conflicts, moved: await count(`${mb}..${w.baseBranch}`), ahead: await count(`${mb}..${w.branch}`) };
}

// ------------------------------------------------------------ merging

// Merges the session's branch into the branch it came from, in the
// repository's main work tree, then takes the worktree away and keeps the
// branch (the person deletes it, or undoes the merge with it). mode "ff": only when the base branch has not moved since (else
// it says so); "merge": a merge commit. Never a squash: the agent's own
// commits stay in the history either way. Refused, with the files named,
// when the session's worktree has uncommitted changes, when the two
// branches conflict (checked first with `git merge-tree --write-tree`,
// which touches no work tree), or when the main work tree is not on the
// base branch or has changes of its own in the way.
export async function merge(w, { mode = 'ff', message = null } = {}) {
  if (w.state !== 'open') return { ok: false, status: 409, error: `This session's work was ${w.state} already.` };
  if (mode !== 'ff' && mode !== 'merge') return { ok: false, status: 400, error: 'mode is ff or merge.' };
  if (!w.baseBranch) return { ok: false, status: 409, error: 'The repository was on no branch (a detached HEAD) when the session started, so there is no branch to merge into. Merge it by hand.' };
  if (!fs.existsSync(w.folder)) return { ok: false, status: 410, error: 'Its worktree is gone.' };
  const wd = await dirty(w.folder);
  if (wd === null) return { ok: false, status: 500, error: 'git status failed in the worktree.' };
  if (wd.length) return { ok: false, status: 409, error: `The session has uncommitted changes in ${wd.length} file${wd.length > 1 ? 's' : ''}. Ask it to commit them first.`, files: wd.map((x) => x.path), reason: 'uncommitted' };
  const cur = await git(w.repo, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { okCodes: [0, 1] });
  if (cur.out.trim() !== w.baseBranch) return { ok: false, status: 409, error: `The repository has ${cur.code === 0 ? cur.out.trim() : 'no branch'} checked out, not ${w.baseBranch}. Check out ${w.baseBranch} there first.`, reason: 'branch' };
  const tip = (await git(w.repo, ['rev-parse', w.branch])).out.trim();
  const baseTip = (await git(w.repo, ['rev-parse', w.baseBranch])).out.trim();
  const ahead = await git(w.repo, ['rev-list', '--count', `${w.baseBranch}..${w.branch}`]);
  if (ahead.ok && Number(ahead.out.trim()) === 0) return { ok: false, status: 409, error: 'The session made no commit, so there is nothing to merge.', reason: 'empty' };
  const mt = await git(w.repo, ['merge-tree', '--write-tree', '--name-only', '--no-messages', w.baseBranch, w.branch], { okCodes: [0, 1] });
  if (mt.code === 1) {
    const files = mt.out.split('\n').slice(1).map((s) => s.trim()).filter(Boolean);
    return { ok: false, status: 409, error: `Merging would conflict in ${files.length} file${files.length === 1 ? '' : 's'}: ${files.join(', ')}. Nothing was merged.`, files, reason: 'conflict' };
  }
  if (!mt.ok) return { ok: false, status: 500, error: `git merge-tree failed: ${mt.err}` };
  const isAnc = await git(w.repo, ['merge-base', '--is-ancestor', baseTip, tip], { okCodes: [0, 1] });
  const canFf = isAnc.code === 0;
  if (mode === 'ff' && !canFf) return { ok: false, status: 409, error: `${w.baseBranch} moved on since the session started, so it cannot fast-forward. Merge with a merge commit instead.`, reason: 'moved' };
  const args = mode === 'ff'
    ? ['merge', '--ff-only', w.branch]
    : ['merge', '--no-ff', '--no-edit', '-m', String(message || `Merge ${w.branch} (Ravenry session ${w.name})`).slice(0, 2000), w.branch];
  const m = await git(w.repo, args, { timeout: 60000 });
  if (!m.ok) {
    // Changes of the main work tree in the way: git refused before touching
    // anything, and says which files.
    const files = [...m.err.matchAll(/^\t(.+)$/gm)].map((x) => x[1].trim());
    await git(w.repo, ['merge', '--abort'], { okCodes: [0, 128] });
    return { ok: false, status: 409, error: `git did not merge: ${m.err.split('\n')[0]}${files.length ? ` (${files.join(', ')})` : ''}. Nothing was merged.`, files, reason: 'refused' };
  }
  const commit = (await git(w.repo, ['rev-parse', 'HEAD'])).out.trim();
  const rm = await removeTree(w, { keepBranch: true });
  const at = new Date().toISOString();
  update(w.surfaceId, { state: 'merged', merged: { mode, commit, before: baseTip, tip, at } });
  return { ok: true, mode, commit, before: baseTip, branch: w.branch, cleanup: rm.ok ? rm.removed : [], ...(rm.ok ? {} : { cleanupError: rm.error }) };
}

// Undoes a merge: the base branch goes back to where it was before it
// (git reset --keep, which keeps the main work tree's own changes and
// refuses when they are in the way), only while it still points at the
// merge and is checked out there; then the worktree comes back on the
// kept branch (made again at its tip when it was deleted), in the same
// folder, and the session's work is open again.
export async function unmerge(w) {
  if (w.state !== 'merged' || !w.merged || !w.merged.before) return { ok: false, status: 409, error: 'This session\'s work is not merged, or was merged before Ravenry could undo a merge.' };
  const m = w.merged;
  const cur = await git(w.repo, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { okCodes: [0, 1] });
  if (cur.out.trim() !== w.baseBranch) return { ok: false, status: 409, error: `The repository has ${cur.code === 0 ? cur.out.trim() : 'no branch'} checked out, not ${w.baseBranch}. Check out ${w.baseBranch} there first.`, reason: 'branch' };
  const now = (await git(w.repo, ['rev-parse', w.baseBranch])).out.trim();
  if (now !== m.commit) {
    const n = await git(w.repo, ['rev-list', '--count', `${m.commit}..${w.baseBranch}`]);
    return { ok: false, status: 409, error: `${w.baseBranch} moved on since the merge${n.ok && Number(n.out.trim()) ? ` (${n.out.trim()} more commit${n.out.trim() === '1' ? '' : 's'})` : ''}, so undoing it would throw that away. Revert the merge by hand instead.`, reason: 'moved' };
  }
  if (fs.existsSync(w.folder)) return { ok: false, status: 409, error: `${w.folder} exists, so the worktree cannot come back there.`, reason: 'folder' };
  const reset = await git(w.repo, ['reset', '--keep', m.before], { timeout: 60000 });
  if (!reset.ok) return { ok: false, status: 409, error: `git did not undo the merge: ${reset.err.split('\n')[0]}. Nothing changed.`, reason: 'refused' };
  const has = await git(w.repo, ['show-ref', '--verify', '--quiet', `refs/heads/${w.branch}`], { okCodes: [0, 1] });
  if (has.code === 1 && m.tip) await git(w.repo, ['branch', w.branch, m.tip]);
  const add = await git(w.repo, ['worktree', 'add', w.folder, w.branch], { timeout: 60000 });
  if (!add.ok) return { ok: false, status: 500, error: `The merge is undone, but git could not make the worktree again: ${add.err}`, before: m.before };
  update(w.surfaceId, { state: 'open', unmerged_at: new Date().toISOString(), branch_deleted_at: null });
  return { ok: true, before: m.before };
}

// Deletes a merged session's kept branch (git branch -d: refused while it
// holds work the base branch does not have).
export async function deleteBranch(w) {
  if (w.state !== 'merged') return { ok: false, status: 409, error: w.state === 'open' ? 'Its work is not merged yet; discard it instead to throw it away.' : `This session's work was ${w.state}.` };
  if (w.branch_deleted_at) return { ok: false, status: 409, error: `${w.branch} was deleted already.` };
  const d = await git(w.repo, ['branch', '-d', w.branch]);
  if (!d.ok && !/not found/.test(d.err)) return { ok: false, status: 409, error: `git kept ${w.branch}: ${d.err.split('\n')[0]}` };
  update(w.surfaceId, { branch_deleted_at: new Date().toISOString() });
  return { ok: true };
}

// Throws the session's work away: its worktree (uncommitted changes
// included) and its branch.
export async function discard(w) {
  if (w.state !== 'open') return { ok: false, status: 409, error: `This session's work was ${w.state} already.` };
  const rm = await removeTree(w, { force: true });
  if (!rm.ok) return { ok: false, status: 500, error: rm.error };
  update(w.surfaceId, { state: 'discarded', discarded_at: new Date().toISOString() });
  return { ok: true, removed: rm.removed };
}

// Records a session's worktree once its pane is known.
export function remember(made, { surfaceId, pane, projectId, machine = null }) {
  return record({ surfaceId, pane, machine, projectId: projectId || null, repo: made.repo, folder: made.folder, cwd: made.cwd, branch: made.branch, base: made.base, baseBranch: made.baseBranch, name: made.name, created_at: new Date().toISOString(), state: 'open' });
}

// The words a review comment reaches the session with.
export function commentText({ file, line, text, side = null }) {
  const where = `${file}${line ? ` line ${line}` : ''}${side === 'old' ? ' (the old side of the diff)' : ''}`;
  return `Review comment on ${where}: ${String(text).replace(/\s*\n\s*/g, ' ').trim()}`;
}

// ------------------------------------------------------------ the checker's copy
// The checker's own copy of the commit it checks (docs/CHECKER.md section
// 2): a clone of the worker's repository that shares its objects (git clone
// --shared, read-only use of them) with the commit checked out detached, in
// `dir` (under <RAVENRY_HOME>/checks). A clone, not `git worktree add`: a
// linked worktree shares the repository's branches and its .git, so a git
// command in the copy could move the worker's branch, and the checker's
// sandbox (it may not write the worker's folder) would break git there. The
// clone has branches of its own, and nothing of the worker's folder is
// written. Returns { ok, dir, commit } or { ok: false, error }.
export async function checkout(folder, sha, dir) {
  if (!/^[0-9a-f]{7,40}$/.test(String(sha || ''))) return { ok: false, error: 'No commit to check.' };
  if (fs.existsSync(dir)) return { ok: false, error: `${dir} is there already.` };
  fs.mkdirSync(path.dirname(dir), { recursive: true, mode: 0o700 });
  const top = await git(folder, ['rev-parse', '--show-toplevel']);
  if (!top.ok) return { ok: false, error: 'Its folder is not a git repository, and the checker checks commits.' };
  const c = await git(path.dirname(dir), ['clone', '-q', '--shared', '--no-checkout', top.out.trim(), dir], { timeout: 60000 });
  if (!c.ok) { await removeCheckout(dir); return { ok: false, error: `git clone did not make the checker's copy: ${c.err.split('\n')[0]}` }; }
  const co = await git(dir, ['-c', 'advice.detachedHead=false', 'checkout', '-q', '--detach', sha], { timeout: 120000 });
  if (!co.ok) { await removeCheckout(dir); return { ok: false, error: `git did not check out ${sha.slice(0, 7)}: ${co.err.split('\n')[0]}` }; }
  const head = await git(dir, ['rev-parse', 'HEAD']);
  return { ok: true, dir, commit: head.out.trim() };
}

// The checker's copy removed (a folder under <RAVENRY_HOME>/checks only).
export async function removeCheckout(dir) {
  const root = path.join(RAVENRY_HOME, 'checks');
  const r = path.resolve(String(dir || ''));
  if (!r.startsWith(root + path.sep)) return { ok: false, error: 'Not a checker copy.' };
  try { fs.rmSync(r, { recursive: true, force: true }); } catch (e) { return { ok: false, error: e.message }; }
  return { ok: true };
}

// ------------------------------------------------------------ a piece of work's own worktree
// docs/CHECKER.md section 7: new work starts in a worktree of its own (create,
// above, named after its title), and the person's Accept merges it. Its record
// in worktrees.json carries, besides the session's fields:
//   work (the piece of work's id),
//   accepting? { commit, before, at, mode, work, by }: an Accept under way,
//     written before git merges and cleared once the Accept is recorded, so a
//     restart in the middle finishes it (recoverAccepts) and never merges twice;
//   merged.proven (the commit the checks proved: what was merged),
//   removed? [what tidy took away], kept? { why, files }, removed_at?,
//   rolling? { before, at }: a Roll back under way (the same reason),
//   history: [{ merged, undone: 'reopen' | 'rollback', at, revert? }].

// Whether `folder` can have a worktree made of it here: { ok } or { ok: false,
// reason ('nogit', 'nocommit', 'detached', 'test', or 'outside': a folder its
// repository's code does not hold, heldAt above), error }. A folder that cannot keeps
// today's way of starting work (in the project's folder).
export async function probe(folder) {
  if (!folder || !path.isAbsolute(folder) || !fs.existsSync(folder)) return { ok: false, reason: 'nogit', error: 'Its folder does not exist here.' };
  const top = await git(folder, ['rev-parse', '--show-toplevel']);
  if (!top.ok) return { ok: false, reason: 'nogit', error: 'Its folder is not in a git repository.' };
  const common = await git(folder, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const repo = common.ok && path.basename(common.out.trim()) === '.git' ? path.dirname(common.out.trim()) : top.out.trim();
  if (scratchOnly() && !testRepo(repo)) return { ok: false, reason: 'test', error: `A test makes worktrees of scratch repositories only, not of ${repo}.` };
  const head = await git(repo, ['rev-parse', '--verify', 'HEAD']);
  if (!head.ok) return { ok: false, reason: 'nocommit', error: 'The repository has no commit yet.' };
  if (await heldAt(repo, top.out.trim(), folder, head.out.trim()) == null) return { ok: false, reason: 'outside', error: notHeld(folder, repo) };
  const br = await git(repo, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { okCodes: [0, 1] });
  if (br.code !== 0) return { ok: false, reason: 'detached', error: 'The repository is on no branch (a detached HEAD), so there is nothing to merge into.' };
  return { ok: true, repo };
}

// A ref of a repository now, read at most every 5 s (the Desk asks on each tick
// whether the base branch is still at the merge, for Reopen or Roll back).
const refSeen = new Map();
export function refNow(repo, ref, { now = Date.now() } = {}) {
  if (!repo || !ref) return null;
  const k = `${repo}\0${ref}`;
  const h = refSeen.get(k);
  if (h && now - h.at < 5000) return h.sha;
  let sha = null;
  try { sha = execFileSync(gitBin, ['-C', repo, 'rev-parse', '--verify', '--quiet', ref], { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null; } catch { sha = null; }
  refSeen.set(k, { at: now, sha });
  return sha;
}

const short7 = (s) => String(s || '').slice(0, 7);
const listed = (files, max = 6) => (files.length > max ? `${files.slice(0, max).join(', ')} and ${files.length - max} more` : files.join(', '));
const linesOf = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);

// The main work tree's own changes (tracked and untracked) among `files`, and
// what is staged there.
async function inTheWay(repo, files) {
  const st = await dirty(repo) || [];
  const want = new Set(files);
  const hit = st.filter((x) => {
    const p = x.path.includes(' -> ') ? x.path.split(' -> ').pop() : x.path;
    return want.has(p) || [...want].some((f) => f.startsWith(p.endsWith('/') ? p : `${p}/`));
  }).map((x) => (x.path.includes(' -> ') ? x.path.split(' -> ').pop() : x.path));
  const staged = linesOf((await git(repo, ['diff', '--cached', '--name-only'])).out);
  return { files: [...new Set(hit)], staged };
}

async function isAncestor(repo, a, b) {
  const r = await git(repo, ['merge-base', '--is-ancestor', a, b], { okCodes: [0, 1] });
  return r.code === 0;
}
async function onBase(w) {
  const cur = await git(w.repo, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { okCodes: [0, 1] });
  if (cur.out.trim() === w.baseBranch) return null;
  return { ok: false, status: 409, reason: 'branch', error: `Your main folder is on ${cur.code === 0 ? cur.out.trim() : 'no branch'}, not ${w.baseBranch}. Switch it back to ${w.baseBranch}, then try again.` };
}
// A merge or revert half done in the main work tree: { merge: its MERGE_HEAD or null, revert }.
async function halfDone(repo) {
  const gd = (await git(repo, ['rev-parse', '--absolute-git-dir'])).out.trim();
  if (!gd) return { merge: null, revert: false };
  let merge = null;
  try { merge = fs.readFileSync(path.join(gd, 'MERGE_HEAD'), 'utf8').trim().split('\n')[0] || null; } catch { merge = null; }
  return { merge, revert: fs.existsSync(path.join(gd, 'REVERT_HEAD')) || fs.existsSync(path.join(gd, 'sequencer')) };
}
const midWay = (h) => (h.merge || h.revert ? { ok: false, status: 409, reason: 'midway', error: `Your main folder is in the middle of a ${h.merge ? 'merge' : 'revert'}. Finish it or abort it first. Nothing was changed.` } : null);
// A merge or revert of Ravenry's own left half done (a conflict, a crash): undone, so nothing is ever left half
// merged. Only ever called once Ravenry started it (the main work tree had none before: midWay).
async function abortHalf(repo, { merge = null } = {}) {
  const h = await halfDone(repo);
  if (h.merge && (!merge || h.merge === merge)) await git(repo, ['merge', '--abort'], { okCodes: [0, 128] });
  if (h.revert) await git(repo, ['revert', '--abort'], { okCodes: [0, 128] });
}

// The merge commit that brought `commit` into the base branch after `before`:
// the first commit on its first-parent line that holds it (`commit` itself
// for a fast-forward).
async function mergeOf(w, commit, before) {
  const line = linesOf((await git(w.repo, ['rev-list', '--first-parent', '--reverse', `${before}..${w.baseBranch}`])).out);
  for (const c of line) if (c === commit || await isAncestor(w.repo, commit, c)) return c;
  return null;
}

/**
 * Accept: merges the worker's branch at exactly `commit` (the one its checks
 * were proven on) into the base branch, in the repository's main work tree:
 * a fast-forward when it can, else a merge commit. Refused, nothing merged,
 * when its branch moved past that commit (stale), when the main work tree is
 * not on the base branch, when the two conflict, or when the main work tree
 * has changes in the way (named). The intent is written first, so a restart
 * in the middle never merges twice (recoverAccepts). Returns { ok, mode
 * ('ff', 'merge' or 'none' when there was nothing to bring), commit (the base
 * branch after), before, proven } or { ok: false, status, reason, error, files? }.
 */
export async function acceptAt(w, commit, { message = null, work = null, by = 'board', file = FILE } = {}) {
  if (!w) return { ok: false, status: 404, error: 'It has no worktree.' };
  if (w.state === 'merged') return { ok: false, status: 409, reason: 'merged', error: 'It is merged already.' };
  if (w.state !== 'open') return { ok: false, status: 409, reason: w.state, error: `Its worktree was ${w.state}.` };
  if (!w.baseBranch) return { ok: false, status: 409, reason: 'nobase', error: 'The repository was on no branch when the work started, so there is no branch to merge into. Merge it by hand.' };
  const c = await git(w.repo, ['rev-parse', '--verify', '--quiet', `${commit}^{commit}`]);
  if (!c.ok || !c.out.trim()) return { ok: false, status: 409, reason: 'stale', error: 'The commit its checks were proven on is not in the repository any more. Check again.' };
  const proven = c.out.trim();
  const tipR = await git(w.repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${w.branch}`]);
  if (!tipR.ok) return { ok: false, status: 409, reason: 'gone', error: `Its branch ${w.branch} is gone.` };
  const tip = tipR.out.trim();
  if (tip !== proven) return { ok: false, status: 409, reason: 'stale', error: `Changed since it was checked: its branch moved past ${short7(proven)}, the commit its checks were proven on. Check again.` };
  const nb = await onBase(w);
  if (nb) return nb;
  const mid = midWay(await halfDone(w.repo));
  if (mid) return mid;
  const before = (await git(w.repo, ['rev-parse', w.baseBranch])).out.trim();
  // Nothing to bring (no commit of its own), or already in (a restart after git merged): never merged twice.
  if (await isAncestor(w.repo, proven, before)) {
    const m = w.accepting && w.accepting.commit === proven ? await mergeOf(w, proven, w.accepting.before) : null;
    const merged = m ? { mode: m === proven ? 'ff' : 'merge', commit: m, before: w.accepting.before, tip: proven, proven, at: new Date().toISOString() } : { mode: 'none', commit: before, before, tip: proven, proven, at: new Date().toISOString() };
    update(w.surfaceId, { state: 'merged', merged, removed: null, kept: null }, file);
    return { ok: true, ...merged, already: !!m };
  }
  const mt = await git(w.repo, ['merge-tree', '--write-tree', '--name-only', '--no-messages', before, proven], { okCodes: [0, 1] });
  if (mt.code === 1) {
    const files = linesOf(mt.out).slice(1);
    return { ok: false, status: 409, reason: 'conflict', files, error: `Its changes clash with what ${w.baseBranch} has now, in ${listed(files)}. Nothing was merged: ask its worker to merge ${w.baseBranch} into its branch and commit.` };
  }
  if (!mt.ok) return { ok: false, status: 500, error: `git merge-tree failed: ${mt.err}` };
  const tree = linesOf(mt.out)[0];
  const brings = linesOf((await git(w.repo, ['diff', '--name-only', before, tree])).out);
  const canFf = await isAncestor(w.repo, before, proven);
  const way = await inTheWay(w.repo, brings);
  if (way.files.length) return { ok: false, status: 409, reason: 'dirty', files: way.files, error: `Your main folder has changes in the way: ${listed(way.files)}. Commit them or put them aside, then Accept again. Nothing was merged.` };
  if (!canFf && way.staged.length) return { ok: false, status: 409, reason: 'staged', files: way.staged, error: `Your main folder has changes staged for a commit: ${listed(way.staged)}. Commit or unstage them, then Accept again. Nothing was merged.` };
  const mode = canFf ? 'ff' : 'merge';
  update(w.surfaceId, { accepting: { commit: proven, before, at: new Date().toISOString(), mode, work, by } }, file);
  const args = canFf ? ['merge', '--ff-only', '--no-edit', proven]
    : ['merge', '--no-ff', '--no-edit', '-m', String(message || `Merge ${w.branch}`).slice(0, 2000), proven];
  const m = await git(w.repo, args, { timeout: 60000 });
  const after = (await git(w.repo, ['rev-parse', w.baseBranch])).out.trim();
  if (!m.ok || !(await isAncestor(w.repo, proven, after))) {
    await abortHalf(w.repo, { merge: proven });
    const now = (await git(w.repo, ['rev-parse', w.baseBranch])).out.trim();
    if (now !== before) await git(w.repo, ['reset', '--keep', before], { timeout: 60000 });
    update(w.surfaceId, { accepting: null }, file);
    const files = [...m.err.matchAll(/^\t(.+)$/gm)].map((x) => x[1].trim());
    return { ok: false, status: 409, reason: 'refused', files, error: `git did not merge: ${m.err.split('\n')[0]}${files.length ? ` (${listed(files)})` : ''}. Nothing was merged.` };
  }
  const merged = { mode, commit: after, before, tip: proven, proven, at: new Date().toISOString() };
  update(w.surfaceId, { state: 'merged', merged, accepting: { ...bySurface(w.surfaceId, file).accepting, merged: true }, removed: null, kept: null }, file);
  return { ok: true, ...merged };
}

/** The Accept recorded by the hub: its intent cleared. */
export function accepted(w, file = FILE) { return update(w.surfaceId, { accepting: null }, file); }

/**
 * After a restart: each Accept that was under way is finished or forgotten.
 * Merged (its proven commit is in the base branch): the record says merged
 * and the hub records the Accept; not merged: a merge git left half done is
 * undone and the intent forgotten. Returns [{ w, merged, work, by }].
 */
export async function recoverAccepts(file = FILE) {
  const out = [];
  for (const w0 of load(file).filter((x) => x.accepting)) {
    const a = w0.accepting;
    if (!fs.existsSync(w0.repo)) { update(w0.surfaceId, { accepting: null }, file); continue; }
    const tip = (await git(w0.repo, ['rev-parse', '--verify', '--quiet', w0.baseBranch])).out.trim();
    if (tip && await isAncestor(w0.repo, a.commit, tip)) {
      if (w0.state !== 'merged') {
        const m = await mergeOf(w0, a.commit, a.before);
        update(w0.surfaceId, { state: 'merged', merged: { mode: m && m !== a.commit ? 'merge' : 'ff', commit: m || tip, before: a.before, tip: a.commit, proven: a.commit, at: new Date().toISOString() }, removed: null, kept: null }, file);
      }
      out.push({ w: bySurface(w0.surfaceId, file), merged: true, work: a.work || null, by: a.by || 'board' });
    } else {
      const cur = await git(w0.repo, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { okCodes: [0, 1] });
      if (cur.out.trim() === w0.baseBranch) { const h = await halfDone(w0.repo); if (h.merge === a.commit) await git(w0.repo, ['merge', '--abort'], { okCodes: [0, 128] }); }
      update(w0.surfaceId, { accepting: null }, file);
      out.push({ w: bySurface(w0.surfaceId, file), merged: false, work: a.work || null, by: a.by || 'board' });
    }
  }
  for (const w0 of load(file).filter((x) => x.rolling)) {
    // A Roll back under way: its revert commit is there (it names the merge) or not; either way the intent goes.
    const r = w0.rolling;
    const found = linesOf((await git(w0.repo, ['log', '--format=%H', `--grep=^Ravenry-Rollback: ${r.merge}$`, `${r.before}..${w0.baseBranch}`], { okCodes: [0, 128] })).out)[0] || null;
    if (!found && (await halfDone(w0.repo)).revert) await git(w0.repo, ['revert', '--abort'], { okCodes: [0, 128] });
    update(w0.surfaceId, { rolling: null, ...(found && w0.state === 'merged' ? { rollbackCommit: found } : {}) }, file);
  }
  return out;
}

/**
 * After an Accept: the worktree and its branch go, only when it is safe:
 * merged, nothing left uncommitted there, and no live session of the work
 * in it (`busy`: why it stays, else null). Returns { removed: [...], kept: {
 * why, files? } | null } and keeps it on the record.
 */
export async function tidy(w, { busy = null, file = FILE } = {}) {
  if (!w || w.state !== 'merged') return { removed: [], kept: null };
  if (!fs.existsSync(w.folder)) {
    // Its folder gone already: the branch only.
    const out = [];
    const has = await git(w.repo, ['show-ref', '--verify', '--quiet', `refs/heads/${w.branch}`], { okCodes: [0, 1] });
    if (has.code === 0) { const d = await git(w.repo, ['branch', '-d', w.branch]); if (d.ok) out.push('branch'); }
    await git(w.repo, ['worktree', 'prune']);
    const removed = [...new Set([...(w.removed || []), ...out])];
    update(w.surfaceId, { removed, kept: null, ...(out.length ? { removed_at: new Date().toISOString(), branch_deleted_at: out.includes('branch') ? new Date().toISOString() : w.branch_deleted_at || null } : {}) }, file);
    return { removed: out, kept: null };
  }
  const st = (await dirty(w.folder) || []).filter((x) => !x.path.startsWith('.inbox/'));
  const kept = busy ? { why: 'session', said: busy } : st.length ? { why: 'uncommitted', files: st.map((x) => x.path).slice(0, 50), n: st.length } : null;
  if (kept) { update(w.surfaceId, { kept }, file); return { removed: [], kept }; }
  const tipR = await git(w.repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${w.branch}`]);
  // Safe only when what the branch holds is in the base branch (a commit made after the Accept is not).
  if (tipR.ok && !(await isAncestor(w.repo, tipR.out.trim(), w.baseBranch))) {
    const k = { why: 'unmerged', n: Number((await git(w.repo, ['rev-list', '--count', `${w.baseBranch}..${tipR.out.trim()}`])).out.trim()) || 0 };
    update(w.surfaceId, { kept: k }, file);
    return { removed: [], kept: k };
  }
  const rm = await removeTree(w, {});
  if (!rm.ok) { const k = { why: 'git', said: rm.error }; update(w.surfaceId, { kept: k }, file); return { removed: [], kept: k }; }
  update(w.surfaceId, { removed: rm.removed, kept: null, removed_at: new Date().toISOString(), ...(rm.removed.includes('branch') ? { branch_deleted_at: new Date().toISOString() } : {}) }, file);
  return { removed: rm.removed, kept: null };
}

// The worktree back, open, on its branch at `at` (or as it is, when its folder was kept).
async function bringBack(w, at) {
  if (fs.existsSync(w.folder)) {
    const b = await git(w.folder, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { okCodes: [0, 1] });
    if (b.out.trim() !== w.branch) return { ok: false, status: 409, error: `${w.folder} is there, but not on ${w.branch}.` };
    if (at) { const r = await git(w.folder, ['reset', '--keep', at], { timeout: 60000 }); if (!r.ok) return { ok: false, status: 409, error: `git could not move ${w.branch}: ${r.err.split('\n')[0]}` }; }
    return { ok: true };
  }
  const has = await git(w.repo, ['show-ref', '--verify', '--quiet', `refs/heads/${w.branch}`], { okCodes: [0, 1] });
  if (has.code === 1) { const b = await git(w.repo, ['branch', w.branch, at || w.merged.tip]); if (!b.ok) return { ok: false, status: 500, error: `git could not make ${w.branch} again: ${b.err}` }; }
  else if (at) { const b = await git(w.repo, ['branch', '-f', w.branch, at]); if (!b.ok) return { ok: false, status: 500, error: `git could not move ${w.branch}: ${b.err}` }; }
  await git(w.repo, ['worktree', 'prune']);
  const add = await git(w.repo, ['worktree', 'add', w.folder, w.branch], { timeout: 60000 });
  if (!add.ok) return { ok: false, status: 500, error: `git could not make the worktree again: ${add.err}` };
  return { ok: true };
}

/**
 * Reopen after Accept: the base branch back to its commit before the merge
 * (git reset --keep: the main work tree's own changes stay, and git refuses
 * when they are in the way), only while the base branch still points at the
 * merge; the worktree open again on its branch. Once the base branch moved:
 * { ok: false, reason: 'moved', moved: n } (the person's Roll back then).
 */
export async function reopenAt(w, { file = FILE } = {}) {
  if (!w || w.state !== 'merged' || !w.merged) return { ok: false, status: 409, reason: 'open', error: 'It is not merged.' };
  const m = w.merged;
  const nb = await onBase(w);
  if (nb) return nb;
  const now = (await git(w.repo, ['rev-parse', w.baseBranch])).out.trim();
  if (m.mode !== 'none' && now !== m.commit) {
    const n = Number((await git(w.repo, ['rev-list', '--count', `${m.commit}..${w.baseBranch}`])).out.trim()) || 0;
    return { ok: false, status: 409, reason: 'moved', moved: n, error: `${w.baseBranch} moved on since the Accept${n ? ` (${n} more commit${n === 1 ? '' : 's'})` : ''}, so it cannot simply be undone. Roll back makes a commit that reverts it.` };
  }
  if (m.mode !== 'none') {
    const reset = await git(w.repo, ['reset', '--keep', m.before], { timeout: 60000 });
    if (!reset.ok) {
      const files = [...reset.err.matchAll(/^error: Entry '(.+)' (?:not uptodate|would be overwritten)/gm)].map((x) => x[1]);
      return { ok: false, status: 409, reason: 'dirty', files, error: `Your main folder has changes in the way${files.length ? `: ${listed(files)}` : ` (${reset.err.split('\n')[0]})`}. Commit them or put them aside, then Reopen again. Nothing changed.` };
    }
  }
  const back = await bringBack(w, null);
  if (!back.ok) return { ...back, error: `The merge is undone, but ${back.error}` };
  update(w.surfaceId, { state: 'open', merged: null, removed: null, kept: null, removed_at: null, branch_deleted_at: null, unmerged_at: new Date().toISOString(), history: [...(w.history || []), { merged: m, undone: 'reopen', at: new Date().toISOString() }] }, file);
  return { ok: true, before: m.before, mode: m.mode };
}

/**
 * Roll back after Accept, once the base branch moved on: one revert commit on
 * the base branch (`git revert -m 1 <merge>` for a merge commit, a revert of
 * before..proven for a fast-forward), its message naming the merge
 * (Ravenry-Rollback), so a restart never makes it twice. Refused, nothing
 * changed, when the main work tree has changes in the way or the revert
 * conflicts. Then the worktree is open again on its branch at the new base
 * plus one commit bringing its changes back, so its worker can go on and a
 * later Accept merges them again. Returns { ok, revert, back } or a refusal.
 */
export async function rollBack(w, { message = null, file = FILE } = {}) {
  if (!w || w.state !== 'merged' || !w.merged) return { ok: false, status: 409, reason: 'open', error: 'It is not merged.' };
  const m = w.merged;
  if (m.mode === 'none') return { ok: false, status: 409, reason: 'none', error: 'Its Accept merged nothing, so there is nothing to roll back.' };
  const nb = await onBase(w);
  if (nb) return nb;
  const before = (await git(w.repo, ['rev-parse', w.baseBranch])).out.trim();
  const mark = `Ravenry-Rollback: ${m.commit}`;
  const done = linesOf((await git(w.repo, ['log', '--format=%H', `--grep=^${mark}$`, `${m.commit}..${w.baseBranch}`])).out)[0];
  let revert = done || null;
  if (!revert) {
    const files = linesOf((await git(w.repo, ['diff', '--name-only', m.before, m.proven])).out);
    const way = await inTheWay(w.repo, files);
    if (way.files.length) return { ok: false, status: 409, reason: 'dirty', files: way.files, error: `Your main folder has changes in the way: ${listed(way.files)}. Commit them or put them aside, then Roll back again. Nothing changed.` };
    if (way.staged.length) return { ok: false, status: 409, reason: 'staged', files: way.staged, error: `Your main folder has changes staged for a commit: ${listed(way.staged)}. Commit or unstage them, then Roll back again. Nothing changed.` };
    const mid = midWay(await halfDone(w.repo));
    if (mid) return mid;
    update(w.surfaceId, { rolling: { before, merge: m.commit, at: new Date().toISOString() } }, file);
    const r = m.mode === 'merge'
      ? await git(w.repo, ['revert', '--no-commit', '-m', '1', m.commit], { timeout: 60000 })
      : await git(w.repo, ['revert', '--no-commit', `${m.before}..${m.proven}`], { timeout: 60000 });
    const msg = `${String(message || `Roll back ${w.branch}`).slice(0, 1000)}\n\n${mark}`;
    const c = r.ok ? await git(w.repo, ['commit', '-q', '-m', msg], { timeout: 60000 }) : r;
    if (!r.ok || !c.ok) {
      await abortHalf(w.repo);
      const now = (await git(w.repo, ['rev-parse', w.baseBranch])).out.trim();
      if (now !== before) await git(w.repo, ['reset', '--keep', before], { timeout: 60000 });
      else await git(w.repo, ['reset', '--merge'], { okCodes: [0, 128] });
      update(w.surfaceId, { rolling: null }, file);
      const conflicts = [...(r.out + '\n' + r.err).matchAll(/CONFLICT \([^)]*\): .*? in (.+)$/gm)].map((x) => x[1].trim());
      return { ok: false, status: 409, reason: conflicts.length ? 'conflict' : 'refused', files: conflicts, error: conflicts.length ? `Its changes cannot be reverted cleanly: what came after them on ${w.baseBranch} changed ${listed(conflicts)} too. Nothing changed: revert it by hand.` : `git did not revert it: ${(r.err || c.err).split('\n')[0]}. Nothing changed.` };
    }
    revert = (await git(w.repo, ['rev-parse', w.baseBranch])).out.trim();
  }
  // The worktree back on its branch: the base now, then its changes brought back in one commit.
  const back = await bringBack(w, revert);
  let bring = null;
  if (back.ok) {
    const bb = await git(w.folder, ['revert', '--no-commit', revert], { timeout: 60000 });
    const bc = bb.ok ? await git(w.folder, ['commit', '-q', '-m', `Bring back the work rolled back from ${w.baseBranch}`], { timeout: 60000 }) : bb;
    if (bc.ok) bring = (await git(w.folder, ['rev-parse', 'HEAD'])).out.trim();
    else { await git(w.folder, ['revert', '--abort'], { okCodes: [0, 128] }); await git(w.folder, ['reset', '--merge'], { okCodes: [0, 128] }); }
  }
  update(w.surfaceId, { state: back.ok ? 'open' : 'merged', ...(back.ok ? { merged: null, base: revert, removed: null, kept: null, removed_at: null, branch_deleted_at: null } : {}), rolling: null, rollbackCommit: revert, history: [...(w.history || []), { merged: m, undone: 'rollback', revert, bring, at: new Date().toISOString() }] }, file);
  return back.ok ? { ok: true, revert, bring } : { ok: true, revert, bring: null, warning: `Rolled back, but its worktree did not come back: ${back.error}` };
}

/** What throwing a worktree away would lose: its commits not in the base branch, its files not committed. */
export async function wouldLose(w) {
  if (!w || w.state !== 'open') return { commits: 0, files: [] };
  const n = w.baseBranch ? Number((await git(w.repo, ['rev-list', '--count', `${w.baseBranch}..refs/heads/${w.branch}`], { okCodes: [0, 128] })).out.trim()) || 0 : 0;
  const st = fs.existsSync(w.folder) ? (await dirty(w.folder) || []).map((x) => x.path) : [];
  return { commits: n, files: st };
}

/** Tags a record (the piece of work it is, once known). */
export function tag(surfaceId, patch, file = FILE) { return update(surfaceId, patch, file); }
