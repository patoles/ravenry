// Where the hub finds a program (an assistant, a tool) the way the person's
// own terminal does, and the PATH it runs it with.
//
// A Mac app started from the Finder gets launchd's short PATH. On
// 2026-11-29 the 0.1.106 hub, with
// /usr/bin:/bin:/usr/sbin:/sbin:~/.local/bin:~/.claude/local:/opt/homebrew/bin:/usr/local/bin,
// said Codex and OpenCode were not installed while both were, in
// ~/.nvm/versions/node/v22.22.0/bin. So every lookup looks, in order, in:
//
// 1. the PATH of the person's login shell ($SHELL -l -i, as a new terminal
//    tab starts it), read once per process with a time limit and kept; a
//    shell that fails or is too slow gives nothing, silently;
// 2. the process's own PATH;
// 3. the folders the installers use (~/.local/bin, ~/.claude/local,
//    Homebrew's, ~/.npm-global/bin, ~/.opencode/bin);
// 4. the version managers' folders: every nvm Node (newest first), fnm's
//    Nodes (newest first), Volta, asdf and mise shims, Bun, pnpm.
//
// A program found there may be a Node script (`#!/usr/bin/env node`, as an
// npm install under nvm is), so it runs with runPath(): its own folder
// first (an nvm or fnm Node's bin folder holds that `node`), then the
// same folders.
//
// Tests never see the person's assistants through it: in a test
// (TEST_RAVENRY=1 or MC_TEST=1) the login shell is never read, and the
// version managers' folders count only under a test's own HOME (never the
// account's). Outside a test, the login shell is read only when HOME is
// the account's own (a scratch HOME's shell is not the person's).
//
// Node built-ins only and no import of home.mjs: server/assistantfind.mjs
// reads it, and the desktop app runs that in process.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

export const LOGIN_TIMEOUT_MS = 3000;

export const isTest = (env = process.env) => env.TEST_RAVENRY === '1' || env.MC_TEST === '1';

/** The account's own home folder (not HOME, which a test changes), or null. */
export function accountHome() {
  try { return os.userInfo().homedir || null; } catch { return null; }
}

/** The person's login shell: the account's, else SHELL, else zsh. */
export function userShell(env = process.env) {
  try { const s = os.userInfo().shell; if (s && path.isAbsolute(s)) return s; } catch { /* below */ }
  return env.SHELL && path.isAbsolute(env.SHELL) ? env.SHELL : '/bin/zsh';
}

const same = (a, b) => !!a && !!b && path.resolve(a) === path.resolve(b);
const isDir = (d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };
const isExec = (f) => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } };
const absDirs = (p) => String(p || '').split(path.delimiter).filter((d) => d && path.isAbsolute(d));
const uniq = (xs) => [...new Set(xs)];

// ------------------------------------------------------------ the login shell

// The shell's environment: the process's, without the RAVENRY_, CMUX_ and
// MC_ variables (a pane's integration, or the shims a cmux tab puts on its
// PATH, would answer for the person's shell), with its ZDOTDIR given back
// as a Ravenry pane does, and nothing that waits on a question (the
// oh-my-zsh update prompt).
function shellEnv(env, home, out) {
  const e = {};
  for (const [k, v] of Object.entries(env || {})) if (!/^(RAVENRY_|CMUX_|MC_)/.test(k) && v != null) e[k] = String(v);
  if (env && 'RAVENRY_ZSH_ZDOTDIR' in env) { if (env.RAVENRY_ZSH_ZDOTDIR) e.ZDOTDIR = env.RAVENRY_ZSH_ZDOTDIR; else delete e.ZDOTDIR; }
  e.HOME = home;
  if (!e.TERM) e.TERM = 'dumb';
  e.DISABLE_AUTO_UPDATE = 'true';
  e.RAVENRY_LOGIN_PATH_OUT = out;
  return e;
}

// The shell writes its PATH into a file, not to a pipe: a program its
// startup files leave running in the background would hold a pipe open,
// and the read would wait for it.
const SCRIPT = '/usr/bin/printenv PATH > "$RAVENRY_LOGIN_PATH_OUT"';

function loginArgs(shell, env, home) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ravenry-loginpath-'));
  const out = path.join(dir, 'path');
  return { dir, out, argv: [shell, ['-l', '-i', '-c', SCRIPT], { cwd: isDir(home) ? home : '/', env: shellEnv(env, home, out), stdio: 'ignore' }] };
}

function readOut(dir, out) {
  try { return absDirs(fs.readFileSync(out, 'utf8').trim()).join(path.delimiter) || null; } catch { return null; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/**
 * The PATH `shell` gives as a login, interactive shell (a new terminal
 * tab's), or null when it fails or takes longer than `timeoutMs`. Read
 * now, waiting for it; no cache and no test guard (loginPath has both).
 */
export function readLoginPath({ shell = userShell(), env = process.env, home = os.homedir(), timeoutMs = LOGIN_TIMEOUT_MS } = {}) {
  let a;
  try { a = loginArgs(shell, env, home); } catch { return null; }
  try {
    const r = spawnSync(a.argv[0], a.argv[1], { ...a.argv[2], timeout: timeoutMs, killSignal: 'SIGKILL' });
    if (r.error || r.signal) { fs.rmSync(a.dir, { recursive: true, force: true }); return null; }
  } catch { fs.rmSync(a.dir, { recursive: true, force: true }); return null; }
  return readOut(a.dir, a.out);
}

/** The same without waiting: a promise of the PATH or null. */
export function readLoginPathAsync({ shell = userShell(), env = process.env, home = os.homedir(), timeoutMs = LOGIN_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    let a;
    try { a = loginArgs(shell, env, home); } catch { resolve(null); return; }
    let child;
    let done = false;
    const end = (ok) => { if (done) return; done = true; clearTimeout(timer); if (ok) resolve(readOut(a.dir, a.out)); else { fs.rmSync(a.dir, { recursive: true, force: true }); resolve(null); } };
    const timer = setTimeout(() => { try { child && child.kill('SIGKILL'); } catch { /* gone */ } end(false); }, timeoutMs);
    if (timer.unref) timer.unref();
    try { child = spawn(a.argv[0], a.argv[1], a.argv[2]); } catch { end(false); return; }
    child.on('error', () => end(false));
    child.on('exit', (code, signal) => end(!signal));
  });
}

// Kept per shell and HOME: { value, at, ms } once read; a promise while an
// early read (primeLoginPath) is on its way.
const seen = new Map();
const keyOf = (shell, home) => `${shell}\n${home}`;

/** Whether this process may read the person's login shell for this HOME. */
export function mayReadLogin(env = process.env, home = os.homedir()) {
  return !isTest(env) && same(home, accountHome()) && (process.platform === 'darwin' || process.platform === 'linux');
}

/**
 * The login shell's PATH, kept once read; null in a test, under another
 * HOME, or when the shell gave none. Read now (waiting at most
 * LOGIN_TIMEOUT_MS) on the first call, unless primeLoginPath is reading it,
 * when it is null until that read ends (the hub never waits on it).
 */
export function loginPath({ env = process.env, home = os.homedir(), shell = userShell(env) } = {}) {
  if (!mayReadLogin(env, home)) return null;
  const k = keyOf(shell, home);
  const hit = seen.get(k);
  if (hit && hit.pending) return null;
  if (hit) return hit.value;
  const t0 = Date.now();
  const value = readLoginPath({ shell, env, home });
  seen.set(k, { value, at: Date.now(), ms: Date.now() - t0 });
  return value;
}

/** Starts the read without waiting (the hub, at its start). A promise of { value, ms }. */
export function primeLoginPath({ env = process.env, home = os.homedir(), shell = userShell(env) } = {}) {
  if (!mayReadLogin(env, home)) return Promise.resolve({ value: null, ms: 0, skipped: true });
  const k = keyOf(shell, home);
  const hit = seen.get(k);
  if (hit && hit.pending) return hit.pending;
  if (hit) return Promise.resolve(hit);
  const t0 = Date.now();
  const pending = readLoginPathAsync({ shell, env, home }).then((value) => {
    const r = { value, at: Date.now(), ms: Date.now() - t0 };
    seen.set(k, r);
    return r;
  });
  seen.set(k, { pending });
  return pending;
}

/** Forgets what was read (tests). */
export const forgetLoginPath = () => seen.clear();

// ------------------------------------------------------------ the folders

// "v22.22.0" -> [22, 22, 0]; anything else sorts last.
const version = (n) => { const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(n); return m ? m.slice(1).map(Number) : null; };
function newestFirst(names) {
  return names.map((n) => ({ n, v: version(n) })).filter((x) => x.v).sort((a, b) => b.v[0] - a.v[0] || b.v[1] - a.v[1] || b.v[2] - a.v[2]).map((x) => x.n);
}
const list = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
const envDir = (env, k) => (env[k] && path.isAbsolute(env[k]) ? env[k] : null);

/** The folders the installers put programs in, under `home`. */
export function installDirs(home = os.homedir()) {
  return [path.join(home, '.local', 'bin'), path.join(home, '.claude', 'local'), '/opt/homebrew/bin', '/usr/local/bin', path.join(home, '.npm-global', 'bin'), path.join(home, '.opencode', 'bin')];
}

/**
 * The version managers' folders that are there under `home`: every nvm
 * Node's bin (newest first), fnm's (newest first, its default first),
 * Volta's, asdf's and mise's shims, Bun's and pnpm's.
 */
export function managerDirs(home = os.homedir(), env = process.env) {
  const out = [];
  const nvm = envDir(env, 'NVM_DIR') || path.join(home, '.nvm');
  for (const v of newestFirst(list(path.join(nvm, 'versions', 'node')))) out.push(path.join(nvm, 'versions', 'node', v, 'bin'));
  for (const fnm of uniq([envDir(env, 'FNM_DIR'), path.join(home, 'Library', 'Application Support', 'fnm'), path.join(home, '.local', 'share', 'fnm'), path.join(home, '.fnm')].filter(Boolean))) {
    out.push(path.join(fnm, 'aliases', 'default', 'bin'));
    for (const v of newestFirst(list(path.join(fnm, 'node-versions')))) out.push(path.join(fnm, 'node-versions', v, 'installation', 'bin'));
  }
  out.push(path.join(envDir(env, 'VOLTA_HOME') || path.join(home, '.volta'), 'bin'));
  const asdf = envDir(env, 'ASDF_DATA_DIR') || path.join(home, '.asdf');
  out.push(path.join(asdf, 'shims'), path.join(asdf, 'bin'));
  out.push(path.join(envDir(env, 'MISE_DATA_DIR') || path.join(home, '.local', 'share', 'mise'), 'shims'));
  out.push(path.join(envDir(env, 'BUN_INSTALL') || path.join(home, '.bun'), 'bin'));
  out.push(envDir(env, 'PNPM_HOME') || path.join(home, 'Library', 'pnpm'));
  return uniq(out).filter(isDir);
}

/**
 * Every folder to look in, in order: the login shell's PATH, the
 * process's PATH, the installers' folders, the version managers'.
 * `login`: a PATH to use as the login shell's (tests), or false for none.
 */
export function searchDirs(env = process.env, home = os.homedir(), { login } = {}) {
  const lp = login === false ? null : login !== undefined ? login : loginPath({ env, home });
  // In a test, the version managers' folders under the account's own HOME are the person's.
  const managers = isTest(env) && same(home, accountHome()) ? [] : managerDirs(home, env);
  return uniq([...absDirs(lp), ...absDirs(env.PATH), ...installDirs(home), ...managers]);
}

/**
 * The first executable `name` in searchDirs, or null. `skip(file)` passes
 * over one (the shims a cmux tab puts first); `dirs` replaces the folders (already searched).
 */
export function findIn(name, { env = process.env, home = os.homedir(), skip = null, login, dirs = null } = {}) {
  if (!name || name.includes('/')) return null;
  for (const d of dirs || searchDirs(env, home, { login })) {
    const p = path.join(d, name);
    if (skip && skip(p)) continue;
    if (isExec(p)) return p;
  }
  return null;
}

/**
 * The PATH a found program runs with: its own folder first (where an nvm
 * or fnm Node's `node` is, for a Node script), then searchDirs. `bin` may
 * be a bare command, then searchDirs alone.
 */
export function runPath(bin, { env = process.env, home = os.homedir(), login } = {}) {
  const own = bin && path.isAbsolute(String(bin)) ? [path.dirname(String(bin))] : [];
  return uniq([...own, ...searchDirs(env, home, { login })]).join(path.delimiter);
}
