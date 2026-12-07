// A check's board kept inside its own folder (the demo boards, the phone's
// end-to-end check): every folder it makes, every project and every pane's
// folder inside it, and this repository's worktrees, its ravenry/* branches
// and the folders beside the checkout the same at the end as at the start.
//
// On 2026-12-07 the phone's end-to-end board, whose folder was in
// apps/phone/.tmp, started a New session in a project folder with no git of
// its own: git found this source tree, and the hub made a worktree of it
// beside the checkout (<repo>-session-<id>) on a branch ravenry/session-<id>.
//
//   const marks = repoMarks();          // before anything starts
//   assertInside(dir, folder, 'portfolio\'s folder');
//   ... the run ...
//   const changed = repoChanges(marks); // [] when nothing changed
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO, isTestPath } from './test-env.mjs';

const realOr = (p) => {
  let cur = path.resolve(p);
  const rest = [];
  for (;;) {
    try { return path.join(fs.realpathSync(cur), ...rest.reverse()); } catch { /* up */ }
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    rest.push(path.basename(cur));
    cur = up;
  }
};
const under = (p, dir) => { const r = path.relative(dir, p); return r === '' || (!!r && !r.startsWith('..') && !path.isAbsolute(r)); };

/** Whether `p` is inside `dir` (symlinks resolved as far as they exist). */
export function isInside(dir, p) {
  if (typeof p !== 'string' || !path.isAbsolute(p)) return false;
  return under(path.resolve(p), path.resolve(dir)) && under(realOr(p), realOr(dir));
}

/** Throws unless `p` is inside `dir`. */
export function assertInside(dir, p, what) {
  if (!isInside(dir, p)) throw new Error(`Refused: ${what} is ${p}, outside this check's own folder ${dir}. A check never makes anything outside its own folder.`);
  return p;
}

/** Throws unless `dir` may hold a check's board: a .tmp folder of this repository, a test root or a temporary folder, never the person's own folders. */
export function assertScratchDir(dir, what = 'the board\'s folder') {
  if (!path.isAbsolute(dir) || !isTestPath(dir)) throw new Error(`Refused: ${what} is ${dir}, not a .tmp folder of this repository, a test root or a temporary folder.`);
  return dir;
}

/**
 * The environment's GIT_CEILING_DIRECTORIES for a board in `dir`: git run
 * there (by the hub, the daemon, a pane) never looks above `dir` for a
 * repository, so a project folder with no git of its own is not taken for a
 * part of the repository the folder sits in (this one).
 */
export function gitCeiling(dir, env = process.env) {
  return [path.resolve(dir), realOr(dir), ...String(env.GIT_CEILING_DIRECTORIES || '').split(':')].filter((d, i, a) => d && a.indexOf(d) === i).join(':');
}

const git = (repo, ...a) => {
  try { return execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }); } catch { return ''; }
};

/** What a stray worktree would change: the repository's worktrees, its ravenry/* branches and the folders named like it beside it. */
export function repoMarks(repo = REPO) {
  const parent = path.dirname(repo);
  const name = path.basename(repo);
  let beside = [];
  try { beside = fs.readdirSync(parent).filter((f) => f.startsWith(`${name}-`)).sort(); } catch { /* none */ }
  return {
    repo,
    worktrees: git(repo, 'worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9)).sort(),
    branches: git(repo, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/ravenry/').split('\n').filter(Boolean).sort(),
    beside,
  };
}

/** The lines that say what changed since `before` (repoMarks), [] when nothing did. */
export function repoChanges(before, repo = before.repo || REPO) {
  const now = repoMarks(repo);
  const added = (k) => now[k].filter((x) => !before[k].includes(x));
  const out = [];
  for (const w of added('worktrees')) out.push(`a new worktree of ${repo}: ${w}`);
  for (const b of added('branches')) out.push(`a new branch in ${repo}: ${b}`);
  for (const f of added('beside')) out.push(`a new folder beside the checkout: ${path.join(path.dirname(repo), f)}`);
  return out;
}

/** The worktrees a board's hub made (its RAVENRY_HOME's worktrees.json) that are not inside `dir`. */
export function strayWorktrees(ravenryHome, dir) {
  let list = [];
  try { list = JSON.parse(fs.readFileSync(path.join(ravenryHome, 'worktrees.json'), 'utf8')).worktrees || []; } catch { return []; }
  return list.filter((w) => ![w.folder, w.cwd, w.repo].every((p) => !p || isInside(dir, p))).map((w) => `${w.branch} in ${w.folder} (of ${w.repo})`);
}
