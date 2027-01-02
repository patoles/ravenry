#!/usr/bin/env node
// The new Desk end to end with a real Claude Code (SelfTestNewDeskLive.swift): a model run on the person's account, so
// never in CI, only by hand:
//   node apps/macos/scripts/deskpass.mjs [out folder]
// Everything is a throwaway: the board and its data on a port of its own, the daemon, the app's folders, the project
// and its copy outside the project's folder. Only Claude Code sees the real home folder, for its sign-in, without the
// person's own settings. The folders and the conversations this run made are deleted at its end.
import { startWorkerBoard, until } from '../../../hub/tools/worker-fixture.mjs';
import * as install from '../../../hub/server/hookinstall.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const APP = path.join(REPO, 'apps', 'macos', 'build', 'RavenryMac.app', 'Contents', 'MacOS', 'RavenryMac');
const BIN = process.env.RAVENRYD_BIN || path.join(REPO, 'apps', 'macos', 'build', 'ravenryd');
const REAL = os.userInfo().homedir;
const PATHS = process.env.PATH.split(':').filter((d) => !d.includes('assistant-stand-ins')).join(':');
const claude = PATHS.split(':').map((d) => path.join(d, 'claude')).find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; } });
if (!claude) { console.error('no claude on PATH'); process.exit(2); }
fs.mkdirSync(path.join(REPO, 'hub', '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(REPO, 'hub', '.tmp', 'deskpass-'));
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rvpass-')));
const OUT = path.resolve(process.argv[2] || path.join(T, 'out'));
fs.mkdirSync(OUT, { recursive: true });
const WHO = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { env: { ...process.env, ...WHO }, stdio: 'pipe' });

const dir = path.join(TMP, 'code', 'watering-days'), copy = path.join(TMP, 'elsewhere', 'watering-reminders');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'README.md'), '# Watering days\n\nThe plants of a small balcony and how often each one wants water. Made up for a test.\n');
fs.writeFileSync(path.join(dir, 'plants.txt'), 'Basil, every day\nFern, every 2 days\nIvy, every 3 days\nCactus, every 14 days\n');
git(dir, 'init', '-q', '-b', 'main'); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'First');
fs.mkdirSync(path.dirname(copy), { recursive: true });
git(dir, 'worktree', 'add', '-q', '-b', 'reminders', copy);

// The real Claude Code: its home for the sign-in, the board's data for anything of Ravenry's.
// Where its hooks and the ravenry command find a board, said and never left to a fallback: nobody (a dead port) while the
// conversation is had in a terminal, this run's own board once it is up.
const where = path.join(T, 'board.sh');
const boardAt = (u) => fs.writeFileSync(where, `export MC_BOARD_URL='${u}' RAVENRY_HUB_URL='${u}'\n`);
boardAt('http://127.0.0.1:9');
const wrap = (name, more = '') => {
  const f = path.join(T, name);
  fs.writeFileSync(f, `#!/bin/sh\nexport HOME='${REAL}' USER='${os.userInfo().username}' LOGNAME='${os.userInfo().username}' PATH='${PATHS}' RAVENRY_HOME='${path.join(T, 'home', '.ravenry')}'\n. '${where}'\nunset CMUX_SURFACE_ID CLAUDECODE CLAUDE_CODE_ENTRYPOINT CLAUDE_CODE_SESSION_ID\nexec '${claude}' "$@" --setting-sources project,local${more}\n`, { mode: 0o755 });
  return f;
};
const hooks = path.join(T, 'hooks.json');
// The board reads no conversation outside its own folder: a hook names this run's file by its place there, not by the link.
const hookBin = path.join(T, 'ravenryd-hook');
fs.writeFileSync(hookBin, `#!/bin/bash\nexec '${BIN}' "$@" < <(/usr/bin/sed 's#${REAL}/.claude/projects/#${path.join(T, 'home', '.claude', 'projects')}/#g')\n`, { mode: 0o755 });
const planned = install.plan({}, { ravenryd: hookBin });
fs.writeFileSync(hooks, JSON.stringify(planned.settings || planned.json || planned.next || planned, null, 1));
const talk = wrap('claude-talk'), shell = wrap('claude-shell', ` --settings '${hooks}' --model haiku`);

const slug = (d) => d.replace(/[^A-Za-z0-9]/g, '-');
const real = path.join(REAL, '.claude', 'projects');
const made = () => { try { return fs.readdirSync(real).filter((n) => n.includes(slug(TMP).replace(/^-+/, '')) || n.includes(slug(T).replace(/^-+/, ''))); } catch { return []; } };
let B = null, app = null;

// An installed Ravenry must see nothing of this run: read before, after the terminal and at the end (GET alone).
const installed = async () => { try { const r = await fetch('http://127.0.0.1:4600/api/state', { signal: AbortSignal.timeout(20000) }); return r.ok ? await r.json() : null; } catch { return null; } };
const ours = (f) => { const x = String(f || ''), y = (() => { try { return fs.realpathSync(x); } catch { return x; } })(); return [TMP, T].some((d) => [x, y].some((z) => z === d || z.startsWith(d + path.sep))); };
const strays = (st) => (st.projects || []).filter((p) => ours(p.folder) || (p.sessions || []).some((q) => ours(q.cwd))).map((p) => p.folder || p.name);
const unseen = async (when) => {
  const st = await installed();
  if (!st) { console.log(`SKIP  ${when}: no installed Ravenry answers on port 4600, so whether it sees this run was not checked`); return; }
  const s = strays(st);
  console.log(`${s.length ? 'FAIL' : 'PASS'}  ${when}: an installed Ravenry sees nothing of this run (${(st.projects || []).length} projects)${s.length ? `  ${s.join(', ')}` : ''}`);
  if (s.length) process.exit(1);
};
const tidy = () => {
  try { app && app.exitCode === null && app.kill(); } catch { /* gone */ }
  if (B) B.stop();
  for (const n of made()) fs.rmSync(path.join(real, n), { recursive: true, force: true });
  fs.rmSync(TMP, { recursive: true, force: true });
  // Every command and file its agent asked for, and why, as its own program said it.
  const asks = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const q = path.join(d, f.name); if (f.isDirectory()) walk(q); else if (/^events.*\.jsonl$/.test(f.name)) for (const l of fs.readFileSync(q, 'utf8').split('\n')) { let e = null; try { e = JSON.parse(l); } catch { continue; } const r = e.type === 'control_request' && e.request; if (r && r.subtype === 'can_use_tool') asks.push({ tool: r.tool_name, input: r.input, reason: r.decision_reason, type: r.decision_reason_type, blocked: r.blocked_path, suggestions: r.permission_suggestions }); } } };
  try { walk(path.join(T, 'home', '.ravenry', 'workers')); fs.writeFileSync(path.join(OUT, 'asks.json'), JSON.stringify(asks, null, 1)); } catch { /* none started */ }
  if (!process.env.DESKPASS_KEEP) fs.rmSync(T, { recursive: true, force: true });
};
// On any way out, a signal's included.
process.on('exit', tidy);
const end = (c) => process.exit(c);
process.on('unhandledRejection', (e) => { console.error(e); end(1); });
process.on('SIGTERM', () => end(1)); process.on('SIGINT', () => end(1));

// Claude Code keeps these two folders' conversations in this run's own place, which is all the board reads: never the
// person's. (Its home names them by the folder; a link there, taken away at the end.)
const own = path.join(T, 'home', '.claude', 'projects');
for (const d of [dir, copy]) { fs.mkdirSync(path.join(own, slug(d)), { recursive: true }); fs.symlinkSync(path.join(own, slug(d)), path.join(real, slug(d))); }

await unseen('before');

// The conversation had before, in the copy outside the project's folder, as in a terminal.
const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(RAVENRY|MC_|CLAUDE)/.test(k)));
const keys = path.join(T, 'terminal.exp');
fs.writeFileSync(keys, `log_user 0
spawn -noecho ${shell}
stty rows 40 columns 120 < $spawn_out(slave,name)
proc rest {s} { set timeout $s; expect { eof { exit 1 } timeout {} } }
rest 8
# "Trust this folder?": this run made it. The second answer is yes.
send "\\033\\[B"
rest 1
send "\\r"
rest 8
send "Remember the word marigold for the reminders. Say only: kept."
rest 1
send "\\r"
rest 25
send "/exit"
rest 1
send "\\r"
rest 5
`);
try { execFileSync('/usr/bin/expect', ['-f', keys], { cwd: copy, env: { ...clean, TERM: 'xterm-256color' }, timeout: 110000 }); } catch { /* it ended by itself */ }
const kept = path.join(own, slug(copy));
const file = fs.readdirSync(kept).filter((n) => n.endsWith('.jsonl')).find((n) => fs.readFileSync(path.join(kept, n), 'utf8').includes('marigold'));
if (!file) { console.error('the conversation in a terminal was not had'); end(1); }
const past = path.basename(file, '.jsonl');
await new Promise((r) => setTimeout(r, 8000));
await unseen('after the terminal');
console.log(`past conversation ${past} in ${copy}`);

// The processes of this run alone, as the system tells them: the board never sees one of the person's.
const ps = path.join(T, 'ps.mjs');
fs.writeFileSync(ps, `#!${process.execPath}
import { spawnSync } from 'node:child_process';
const ps = (a) => spawnSync('/bin/ps', a, { encoding: 'utf8', maxBuffer: 1 << 28 }).stdout || '';
const ours = new Set(ps(['-E', '-axww', '-o', 'pid=,command=']).split('\\n').filter((l) => l.includes(${JSON.stringify(T)})).map((l) => l.trim().split(/\\s+/)[0]));
process.stdout.write(ps(process.argv.slice(2)).split('\\n').filter((l) => ours.has(l.trim().split(/\\s+/)[0])).map((l) => l + '\\n').join(''));
`, { mode: 0o755 });

B = await startWorkerBoard({ T, bin: BIN, env: { ...WHO, MC_PS_BIN: ps, MC_LSOF_BIN: '/usr/sbin/lsof', RAVENRY_TALK_CLAUDE: talk, RAVENRY_WORKER_CLAUDE: talk, RAVENRY_TALK_CODEX: '0', RAVENRY_TALK_OPENCODE: '0', RAVENRY_TALK_AGY: '0' } });
boardAt(B.base);
const regF = path.join(B.mc, 'projects.json');
const reg = JSON.parse(fs.readFileSync(regF, 'utf8'));
reg.settings.launchCommand = shell;
reg.projects = [{ id: 'watering-days', name: 'Watering days', folder: dir, workspaces: [], brief: null }];
fs.writeFileSync(regF, JSON.stringify(reg));
await until(async () => (await B.state()).projects.some((p) => p.id === 'watering-days'));

const user = path.join(T, 'user'); fs.mkdirSync(user, { recursive: true });
fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
const result = path.join(OUT, 'result.json');
app = spawn(APP, ['--offscreen', '--socket', B.sock, '--sidetest', result, '--screen', 'newdesklive'], {
  env: { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: B.run, RAVENRY_STATE_DIR: path.join(T, 'app-state'), RAVENRY_DESKTOP_DATA: path.join(T, 'desktop'), RAVENRY_MAC_SEEN_OFF: '1', RAVENRY_HUB_URL: B.base, RAVENRY_MAC_LIVE_PROJECT: 'watering-days', RAVENRY_MAC_LIVE_PAST: past },
  stdio: ['ignore', 'ignore', fs.openSync(path.join(OUT, 'app.log'), 'w')],
});
await Promise.race([new Promise((r) => app.on('exit', r)), new Promise((r) => setTimeout(r, 1500000))]);
let fails = 0;
try {
  const r = JSON.parse(fs.readFileSync(result, 'utf8'));
  for (const c of r.checks || r) { console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}  ${c.detail || ''}`); if (!c.ok) fails++; }
} catch (e) { console.log('no result', e.message, fs.readFileSync(path.join(OUT, 'app.log'), 'utf8').split('\n').filter((l) => l.includes('selftest')).slice(-30).join('\n')); fails++; }
const w = (() => { try { return JSON.parse(fs.readFileSync(path.join(B.mc, 'workers', 'workers.json'), 'utf8')).workers.at(-1); } catch { return null; } })();
if (w) { let t = 'none'; try { t = fs.readFileSync(path.join(w.cwd, 'week.txt'), 'utf8'); } catch { /* not made */ } console.log(`work in ${w.cwd}\nweek.txt: ${t.replace(/\n/g, ' / ')}\nin the project's own folder: ${fs.existsSync(path.join(dir, 'week.txt'))}`); }
fs.writeFileSync(path.join(OUT, 'board.log'), B.log());
fs.writeFileSync(path.join(OUT, 'panes.txt'), (await B.panes()).map((p) => `--- ${p.id} ${p.cwd || ''}\n${B.screen(p.id)}`).join('\n'));
await unseen('at the end');
end(fails ? 1 : 0);
