// The checker running (docs/CHECKER.md step 3), on the desk fixture's
// board, for --screen desk (SelfTestDeskChecker.swift) and the phone's
// desk-web-check.mjs. No model ever runs: Claude Code is the stand-in
// hub/tools/fake-checker-claude.mjs in its "partial" mode, behind a sh
// wrapper (the checker's pane has no node on its PATH): it proves the
// checks listed in its folder's `prove` file at once, says what it spent,
// and keeps running until the person stops it, so the Desk shows a run
// under way: a tile proven, the others "taking it", its line and budget.
//
//   checkerStandIn(tmp, rd)  the stand-in; its env for the board
//                            (RAVENRY_CHECKER_CLAUDE, and Codex's and
//                            Antigravity CLI's: RAVENRY_CHECKER_CODEX,
//                            RAVENRY_CHECKER_AGY) and its folder
//   checkerRepo(folder)      the project made a git repository with one
//                            commit (the checker checks commits); before
//                            the proofs fixture, whose records then name
//                            that commit
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const sq = (x) => `'${String(x).replace(/'/g, `'\\''`)}'`;

/** The stand-in for the checker's Claude Code: { env, dir }. `prove`: the checks it proves at once (their numbers). */
export function checkerStandIn(tmp, rd, { prove = [2] } = {}) {
  const dir = path.join(tmp, 'checker');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'mode'), 'partial');
  fs.writeFileSync(path.join(dir, 'prove'), prove.join(' '));
  const sh = path.join(dir, 'claude');
  fs.writeFileSync(sh, `#!/bin/sh\nexport FAKE_DIR=${sq(dir)} RAVENRYD=${sq(rd)}\nexec ${sq(process.execPath)} ${sq(path.join(REPO, 'hub', 'tools', 'fake-checker-claude.mjs'))} "$@"\n`, { mode: 0o755 });
  // Codex and Antigravity CLI as stand-ins too (hub/tools/fake-checker-assistant.mjs: their model lists, never a
  // model), so the checker's assistant can be chosen; OpenCode stays not installed.
  const other = (name, kind) => {
    const d = path.join(dir, `${kind}-runs`);
    fs.mkdirSync(d, { recursive: true });
    const f = path.join(dir, name);
    fs.writeFileSync(f, `#!/bin/sh\nexport FAKE_KIND=${sq(kind)} FAKE_DIR=${sq(d)} FAKE_WORKER=${sq(d)} RAVENRYD=${sq(rd)}\nexec ${sq(process.execPath)} ${sq(path.join(REPO, 'hub', 'tools', 'fake-checker-assistant.mjs'))} "$@"\n`, { mode: 0o755 });
    return f;
  };
  return { env: { RAVENRY_CHECKER_CLAUDE: sh, RAVENRY_CHECKER_CODEX: other('codex', 'codex'), RAVENRY_CHECKER_AGY: other('agy', 'antigravity'), RAVENRY_CHECKER_OPENCODE: '0' }, dir };
}

/** A project's folder made a git repository with everything in one commit (main). */
export function checkerRepo(folder, home) {
  const env = { HOME: home || path.dirname(folder), PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
  const git = (...a) => execFileSync('git', ['-C', folder, '-c', 'user.name=Ravenry Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...a], { env, encoding: 'utf8' }).trim();
  if (!fs.existsSync(path.join(folder, '.git'))) git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '--allow-empty', '-m', 'Settings sync');
  return git('rev-parse', 'HEAD');
}
