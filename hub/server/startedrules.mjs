// What a task started from a conversation (the person pressed Start, server/index.mjs talksStartWork) may do without
// asking, in Claude Code's own permission rules, for that one process only: never written in a settings file, never a
// mode that skips permissions. docs/WORKERS.md "What Start allows".
//
//   - its plan file: read and edit, that one file;
//   - Ravenry's own commands that ask the person or say what comes next (never `secret`: it can run a program);
//   - in a copy of its own (a worktree): edit inside it, `git add` and `git commit`.
//
// Everything else asks as before: a push, a switch of branch, a delete, any other command, any file elsewhere. A
// commit asks too where the repository runs a hook at a commit, or keeps its hooks inside the copy: the agent may
// write there, so a commit could then run what nobody saw. A command that hides another in it ($(...), `...`, <(...))
// asks, whatever it starts with.
//
// Claude Code alone: Codex, OpenCode and Antigravity CLI cannot say "this file, this folder, this command" for one run
// in a way measured safe here, so they ask as before.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const OWN_COMMANDS = ['ask', 'pick', 'approve', 'checkpoint', 'next'];
const AT_COMMIT = ['pre-commit', 'prepare-commit-msg', 'commit-msg', 'post-commit', 'post-index-change', 'reference-transaction'];
const HIDES = ['$(', '`', '<(', '>('];

const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
const inside = (p, dir) => { const r = path.relative(dir, p); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };
/** A path as a rule spells it from the disk's root, or null when a character of it means something else in a pattern. */
const spelled = (p) => (path.isAbsolute(p) && !/[*?[\]{}!#\\\n\r"]/.test(p) ? `/${p}` : null);
/** As written and as it really is: a rule holds only when both match. */
const both = (p) => { const all = [...new Set([path.resolve(p), real(path.resolve(p))])].map(spelled); return all.includes(null) ? [] : all; };

/** Whether a commit in `folder` runs nothing but git: no hook at a commit, and none that could be written in the copy. */
export function commitIsPlain(folder) {
  try {
    const said = execFileSync('git', ['-C', folder, 'rev-parse', '--git-path', 'hooks'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).trim();
    if (!said) return false;
    const dir = real(path.resolve(folder, said));
    if (inside(dir, real(folder))) return false;
    return !AT_COMMIT.some((h) => fs.existsSync(path.join(dir, h)));
  } catch { return false; }
}

/** { allow, ask } for a task of `assistant`: `plan` its plan's file, `copy` its own copy's folder (null: none). */
export function startedRules({ assistant = 'claude', plan = null, copy = null } = {}) {
  if (assistant !== 'claude') return null;
  const allow = [];
  const ask = [];
  const command = (c) => { allow.push(`Bash(${c} *)`); for (const h of HIDES) ask.push(`Bash(${c} *${h}*)`); };
  if (plan) for (const p of both(plan)) allow.push(`Read(${p})`, `Edit(${p})`);
  for (const c of OWN_COMMANDS) command(`ravenry ${c}`);
  if (copy) {
    for (const p of both(copy)) allow.push(`Edit(${p}/**)`);
    if (commitIsPlain(copy)) { command('git add'); command('git commit'); }
  }
  return { allow, ask };
}
