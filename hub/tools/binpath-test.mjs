#!/usr/bin/env node
// Finding a program the way the person's terminal does (server/binpath.mjs).
// On 2026-11-29 the installed 0.1.106 hub, started from the Finder with
// /usr/bin:/bin:/usr/sbin:/sbin:~/.local/bin:~/.claude/local:/opt/homebrew/bin:/usr/local/bin,
// said Codex and OpenCode were not installed while both were in
// ~/.nvm/versions/node/v22.22.0/bin.
//
// A made-up HOME in .tmp with an nvm tree (three Nodes, `codex` and
// `opencode` as Node scripts beside their `node`), fnm, Volta and pnpm
// folders, and made-up login shells:
//
// - the version managers' folders, nvm's newest first; findBin (the hub's
//   assistant lookup), codexexec.realBin and claude.installed find what is
//   in them with the short Finder PATH;
// - the login shell's PATH comes first; a fake shell's PATH is read, its
//   Ravenry and cmux variables taken out; a slow shell gives nothing within
//   the time limit (sync and async); a shell leaving a program running in
//   the background is not waited for; a failing or missing shell gives
//   nothing;
// - in a test, or under another HOME, the login shell is never read, and
//   the account's own version manager folders never count;
// - a found Node script runs with runPath (its own folder first: the node
//   beside it), and does not with the short PATH alone; codexexec.childEnv
//   and a models list run (modellists.ask) give it that PATH;
// - checkerrunners.binOf still finds nothing in a test (the guards stay).
//
// Touches only .tmp/binpath-test.
//
//   node tools/binpath-test.mjs
import './test-guard.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const T = path.join(ROOT, '.tmp', 'binpath-test');
fs.rmSync(T, { recursive: true, force: true });
fs.mkdirSync(T, { recursive: true });
process.env.RAVENRY_HOME = path.join(T, 'data');
fs.mkdirSync(process.env.RAVENRY_HOME, { recursive: true });

const bp = await import('../server/binpath.mjs');
const { findBin } = await import('../server/assistantfind.mjs');
const codexexec = await import('../server/codexexec.mjs');
const lists = await import('../server/modellists.mjs');
const checkerRunners = await import('../server/checkerrunners.mjs');

let fails = 0;
let passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  ' + String(detail).slice(0, 800) : ''}`); if (ok) passes++; else fails++; return ok; };

const SHORT = '/usr/bin:/bin:/usr/sbin:/sbin';
const H = path.join(T, 'home');
const nvm = (v) => path.join(H, '.nvm', 'versions', 'node', v, 'bin');
const write = (f, text, mode = 0o755) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text, { mode }); return f; };
const nodeScript = (name) => `#!/usr/bin/env node\nconsole.log(process.argv[2] === '--version' ? '${name} 9.9.9 on node ' + process.version : '${name} ran');\n`;

// The nvm tree: v20 has codex, v22.22.0 opencode, v9 nothing; each its node.
for (const v of ['v20.18.3', 'v22.22.0', 'v9.11.2']) { fs.mkdirSync(nvm(v), { recursive: true }); fs.symlinkSync(process.execPath, path.join(nvm(v), 'node')); }
const codexJs = write(path.join(H, '.nvm', 'versions', 'node', 'v20.18.3', 'lib', 'node_modules', '@openai', 'codex', 'bin', 'codex.js'), nodeScript('codex'));
fs.symlinkSync(path.relative(nvm('v20.18.3'), codexJs), path.join(nvm('v20.18.3'), 'codex'));
write(path.join(nvm('v22.22.0'), 'opencode'), nodeScript('opencode'));
fs.mkdirSync(path.join(H, '.nvm', 'versions', 'node', 'not-a-version'), { recursive: true });
fs.mkdirSync(path.join(H, 'Library', 'Application Support', 'fnm', 'node-versions', 'v21.0.0', 'installation', 'bin'), { recursive: true });
fs.mkdirSync(path.join(H, '.volta', 'bin'), { recursive: true });
fs.mkdirSync(path.join(H, 'Library', 'pnpm'), { recursive: true });
fs.mkdirSync(path.join(H, '.bun', 'bin'), { recursive: true });

const ENV = { PATH: SHORT, TEST_RAVENRY: '1', MC_TEST: '1' };

// ---------------------------------------------------------------- the folders
{
  const m = bp.managerDirs(H, {});
  check('nvm: every Node\'s bin, newest first', JSON.stringify(m.slice(0, 3)) === JSON.stringify([nvm('v22.22.0'), nvm('v20.18.3'), nvm('v9.11.2')]), m.join('\n'));
  check('fnm, Volta, Bun and pnpm folders that are there count; missing ones do not', [path.join(H, 'Library', 'Application Support', 'fnm', 'node-versions', 'v21.0.0', 'installation', 'bin'), path.join(H, '.volta', 'bin'), path.join(H, '.bun', 'bin'), path.join(H, 'Library', 'pnpm')].every((d) => m.includes(d)) && !m.some((d) => d.includes('.asdf') || d.includes('mise')), m.join('\n'));
  const d = bp.searchDirs(ENV, H, { login: false });
  check('order: the PATH, the installers\' folders, then the version managers\'', d[0] === '/usr/bin' && d.indexOf(path.join(H, '.local', 'bin')) > d.indexOf('/sbin') && d.indexOf(nvm('v22.22.0')) > d.indexOf('/opt/homebrew/bin'), d.join('\n'));
  check('the hub\'s findBin finds Codex in nvm with the short Finder PATH', findBin('codex', ENV, H) === path.join(nvm('v20.18.3'), 'codex'), findBin('codex', ENV, H));
  check('and OpenCode', findBin('opencode', ENV, H) === path.join(nvm('v22.22.0'), 'opencode'), findBin('opencode', ENV, H));
  check('an assistant in none of them is not found', findBin('antigravity', ENV, H) === null);
  check('before: the short PATH alone found neither', !bp.findIn('codex', { env: ENV, home: H, dirs: SHORT.split(':') }) && !bp.findIn('opencode', { env: ENV, home: H, dirs: SHORT.split(':') }));
}

// ---------------------------------------------------------------- the login shell first
{
  const loginBin = path.join(T, 'login-bin');
  write(path.join(loginBin, 'codex'), nodeScript('login codex'));
  const d = bp.searchDirs(ENV, H, { login: `${loginBin}:relative/dir:~/.dotnet/tools` });
  check('the login shell\'s PATH comes first (only its absolute folders)', d[0] === loginBin && !d.includes('relative/dir') && !d.includes('~/.dotnet/tools'), d.slice(0, 3).join(' '));
  check('so Codex is the one the terminal finds first', bp.findIn('codex', { env: ENV, home: H, login: loginBin }) === path.join(loginBin, 'codex'));
}

// ---------------------------------------------------------------- reading it
const shell = (name, body) => write(path.join(T, 'shells', name), `#!/bin/sh\n${body}\n`);
{
  const good = shell('good', `[ "$1" = -l ] && [ "$2" = -i ] && [ "$3" = -c ] || exit 3
[ -n "$RAVENRY_PANE$CMUX_SURFACE_ID$MC_TEST" ] && exit 4
[ "$DISABLE_AUTO_UPDATE" = true ] || exit 5
PATH=/fake/login/bin:$HOME/.nvm/versions/node/v22.22.0/bin:/usr/bin:/bin; export PATH
exec /bin/sh -c "$4"`);
  const env = { PATH: SHORT, RAVENRY_PANE: 'p1', CMUX_SURFACE_ID: 's', MC_TEST: '1', HOME: H };
  const v = bp.readLoginPath({ shell: good, env, home: H, timeoutMs: 3000 });
  check('a login shell\'s PATH is read (its Ravenry, cmux and MC_ variables taken out)', v === `/fake/login/bin:${nvm('v22.22.0')}:/usr/bin:/bin`, v);
  const va = await bp.readLoginPathAsync({ shell: good, env, home: H, timeoutMs: 3000 });
  check('the same without waiting', va === v, va);

  const slow = shell('slow', 'exec /bin/sleep 5');
  let t0 = Date.now();
  const s1 = bp.readLoginPath({ shell: slow, env, home: H, timeoutMs: 400 });
  const ms1 = Date.now() - t0;
  check('a slow shell gives nothing within the time limit', s1 === null && ms1 < 2000, `${s1} in ${ms1} ms`);
  t0 = Date.now();
  const s2 = await bp.readLoginPathAsync({ shell: slow, env, home: H, timeoutMs: 400 });
  const ms2 = Date.now() - t0;
  check('the same without waiting', s2 === null && ms2 < 2000, `${s2} in ${ms2} ms`);

  const bg = shell('background', `/bin/sleep 30 &
PATH=/bg/bin:/usr/bin; export PATH
exec /bin/sh -c "$4"`);
  t0 = Date.now();
  const b = bp.readLoginPath({ shell: bg, env, home: H, timeoutMs: 3000 });
  check('a program its startup files leave running is not waited for', b === '/bg/bin:/usr/bin' && Date.now() - t0 < 2000, `${b} in ${Date.now() - t0} ms`);

  check('a failing shell gives nothing', bp.readLoginPath({ shell: shell('fail', 'exit 1'), env, home: H, timeoutMs: 2000 }) === null);
  check('a missing shell gives nothing', bp.readLoginPath({ shell: path.join(T, 'shells', 'none'), env, home: H, timeoutMs: 2000 }) === null);
  check('no temporary folder is left behind', !fs.readdirSync(os.tmpdir()).some((n) => n.startsWith('ravenry-loginpath-') && fs.statSync(path.join(os.tmpdir(), n)).mtimeMs > Date.now() - 60000));
}

// ---------------------------------------------------------------- never in a test
{
  bp.forgetLoginPath();
  check('in a test the login shell is never read', bp.loginPath({ env: { ...ENV, HOME: os.homedir() }, home: bp.accountHome() || os.homedir() }) === null && !bp.mayReadLogin(ENV, bp.accountHome()));
  check('nor under a HOME that is not the account\'s', !bp.mayReadLogin({ PATH: SHORT }, H) && bp.loginPath({ env: { PATH: SHORT }, home: H }) === null);
  check('outside a test, under the account\'s HOME, it may be', bp.mayReadLogin({ PATH: SHORT }, bp.accountHome()) === (process.platform === 'darwin' || process.platform === 'linux'));
  const real = bp.searchDirs(ENV, bp.accountHome(), {});
  check('in a test the account\'s own version manager folders never count', !real.some((d) => d.startsWith(path.join(bp.accountHome(), '.nvm')) || d.startsWith(path.join(bp.accountHome(), 'Library', 'pnpm'))), real.join('\n'));
  check('the checker\'s and Talk\'s lookup still finds nothing in a test', checkerRunners.binOf('codex', { env: { ...process.env } }) === null && checkerRunners.binOf('opencode', { env: { ...process.env } }) === null);
  check('codexexec.realBin goes through the same lookup', codexexec.realBin({}, { ...ENV, PATH: `${nvm('v20.18.3')}:${SHORT}` }) === path.join(nvm('v20.18.3'), 'codex'));
}

// ---------------------------------------------------------------- run with the node beside it
{
  const codex = findBin('codex', ENV, H);
  const p = bp.runPath(codex, { env: ENV, home: H, login: false });
  check('runPath: the program\'s own folder first', p.split(':')[0] === nvm('v20.18.3'), p);
  let out = '';
  try { out = execFileSync(codex, ['--version'], { env: { HOME: H, PATH: p }, encoding: 'utf8', timeout: 10000 }).trim(); } catch (e) { out = 'failed: ' + e.message; }
  check('the nvm Node script runs with it, on the node beside it', out === `codex 9.9.9 on node ${process.version}`, out);
  let bare = '';
  try { execFileSync(codex, ['--version'], { env: { HOME: H, PATH: SHORT }, encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] }); bare = 'ran'; } catch (e) { bare = String(e.stderr || e.message); }
  check('and does not with the short PATH alone (env: node not found)', /node/.test(bare) && bare !== 'ran', bare);
  const ce = codexexec.childEnv({ ...ENV, HOME: H }, {}, codex);
  check('codexexec.childEnv gives a Codex run that PATH', ce.PATH.split(':')[0] === nvm('v20.18.3') && ce.CMUX_CODEX_HOOKS_DISABLED === '1', ce.PATH);
  const oc = findBin('opencode', ENV, H);
  write(path.join(nvm('v22.22.0'), 'opencode'), '#!/usr/bin/env node\nconsole.log("anthropic/claude-x\\nopenai/gpt-y");\n');
  const got = await lists.ask('binpath-test-opencode', { bin: oc, args: ['models'], env: { ...ENV, HOME: H }, parse: (t) => String(t).split('\n').filter(Boolean), retryMs: 0 });
  check('a models list (modellists.ask) runs the nvm program on its node', JSON.stringify(got) === JSON.stringify(['anthropic/claude-x', 'openai/gpt-y']), JSON.stringify(got));
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
