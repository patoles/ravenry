// How fast a big history is read (server/conversationscan.mjs), and that the
// hub answers while it is: a made-up history of 2,000 conversations (1,400 of
// Claude Code's, 600 of Codex's) in 40 projects, 8 with a copy beside them,
// each file `--kb` KB or so (200 by default) and five of 150 MB.
//
//   first    the first reading, every file new
//   again    a reading when nothing changed, then when one file grew
//   request  GET /api/conversations once the list is there
//   meanwhile  the longest other read of the hub while the first reading ran
//
// Prints each as MEASURE; fails past bounds ten times what was measured.
//
// Usage: node tools/past-conversations-load-test.mjs [--many 2000] [--kb 200]
import { withStubMachine } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { claude, codex, uuid } from './history-fixture.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const opt = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? Number(process.argv[i + 1]) : d; };
const MANY = opt('--many', 2000), KB = opt('--kb', 200);
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.realpathSync(fs.mkdtempSync(path.join(ROOT, '.tmp', 'pastload-')));
process.on('exit', () => fs.rmSync(T, { recursive: true, force: true }));
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HOME = path.join(T, 'home'), MC = path.join(HOME, '.ravenry');
fs.mkdirSync(MC, { recursive: true });
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd, stdio: 'ignore', env: { PATH: process.env.PATH, HOME } });
const folders = [], projects = [];
for (let i = 0; i < 40; i++) {
  const f = path.join(HOME, 'code', `project-${i}`);
  fs.mkdirSync(f, { recursive: true });
  git(f, 'init', '-q', '-b', 'main'); git(f, 'commit', '-qm', 'start', '--allow-empty');
  projects.push({ id: `p${i}`, name: `Project ${i}`, folder: f });
  folders.push(f);
  if (i % 5 === 0) { git(f, 'worktree', 'add', '-qb', 'side', `${f}-side`); folders.push(`${f}-side`); }
}
let bytes = 0, one = null;
for (let n = 1; n <= MANY; n++) {
  const c = { id: uuid(n), cwd: folders[n % folders.length], minAgo: n * 7, says: [['you', `Ask number ${n}`], ['it', 'Looking.'], ['you', 'Go on'], ['it', `Answer ${n}.`]], pad: KB * 512 };
  const f = n % 10 < 7 ? claude(HOME, { ...c, title: `Conversation ${n}` }) : codex(HOME, c);
  if (n === 3) one = { f, c };
  // Five of them very long: 150 MB in the middle (a hole on the disk, read as zeros).
  if (n % Math.ceil(MANY / 5) === 1) { const t = fs.readFileSync(f); const fd = fs.openSync(f, 'a'); fs.ftruncateSync(fd, t.length + 150 * 1048576); fs.closeSync(fd); fs.appendFileSync(f, '\n' + t.toString()); }
  bytes += fs.statSync(f).size;
}
console.log(`history: ${MANY} conversations, ${(bytes / 1073741824).toFixed(2)} GB`);

// ------------------------------------------------------------ the reading alone
const SCAN = path.join(ROOT, 'server', 'conversationscan.mjs');
const job = { home: HOME, ravenryHome: MC, claude: path.join(HOME, '.claude', 'projects'), codex: path.join(HOME, '.codex'), guarded: [], allowed: [], known: {}, folders: [] };
const read = (j) => {
  const t0 = Date.now();
  const r = spawnSync('/usr/bin/time', [process.platform === 'darwin' ? '-l' : '-v', process.execPath, SCAN], { input: JSON.stringify(j), encoding: 'utf8', maxBuffer: 256 * 1048576 });
  const lines = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  const m = /(\d+)\s+maximum resident|Maximum resident set size \(kbytes\): (\d+)/.exec(r.stderr);
  return { ms: Date.now() - t0, rows: lines.filter((x) => x.row).map((x) => x.row), done: lines.find((x) => x.done), mb: m ? Math.round(m[1] ? m[1] / 1048576 : m[2] / 1024) : null };
};
const a = read(job);
console.log(`MEASURE  first: ${a.ms} ms, ${Math.round(a.done.bytes / 1048576)} MB read, ${a.mb} MB of memory at most, in its own process`);
check('every conversation read', a.rows.filter((r) => !r.skip).length === MANY, String(a.rows.filter((r) => !r.skip).length));
check('the first reading is under 20 s and 400 MB', a.ms < 20000 && (a.mb == null || a.mb < 400));
const known = { ...job, known: Object.fromEntries(a.rows.map((r) => [r.file, [r.size, r.mtimeMs]])), folders: [...new Set(a.rows.map((r) => r.cwd))] };
const b = read(known);
fs.appendFileSync(one.f, fs.readFileSync(one.f, 'utf8').trim().split('\n').slice(-2).join('\n') + '\n');
const c = read(known);
console.log(`MEASURE  again: ${b.ms} ms with nothing changed (${b.done.read} read), ${c.ms} ms with one changed (${c.done.read} read)`);
check('only what changed is read again', b.done.read === 0 && c.done.read === 1);

// ------------------------------------------------------------ through the hub
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false }, projects }));
const PS = path.join(T, 'ps.json');
fs.writeFileSync(PS, '[]');
fs.writeFileSync(path.join(T, 'fake-cmux.json'), JSON.stringify({ workspaces: [], screens: {} }));
fs.writeFileSync(path.join(T, 'claude-settings.json'), '{}');
const PORT = await new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const env = withStubMachine({
  PATH: process.env.PATH, HOME, LANG: 'en_US.UTF-8', RAVENRY_HOME: MC, PORT: String(PORT),
  CMUX_BIN: path.join(ROOT, 'tools', 'fake-cmux.mjs'), FAKE_CMUX_STATE: path.join(T, 'fake-cmux.json'), MC_PS_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), MC_LSOF_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), STUB_PS_STATE: PS,
  MC_CLAUDE_PROJECTS: job.claude, MC_CLAUDE_SETTINGS: path.join(T, 'claude-settings.json'), MC_CODEX_HOME: job.codex, MC_NO_AUTOSTART: '1', MC_REPEATS_AUTO: '0', TEST_RAVENRY: '1', MC_TEST: '1',
  MC_OPEN_COMMAND: JSON.stringify([process.execPath, path.join(ROOT, 'tools', 'stub-open.mjs')]), STUB_OPEN_LOG: path.join(T, 'open.jsonl'),
  MC_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), ITERM_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), STUB_OSASCRIPT_LOG: path.join(T, 'osascript.jsonl'),
  MC_APPS: 'cmux', CMUX_SURFACE_ID: '', CMUX_WORKSPACE_ID: '',
});
const board = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], { env, stdio: 'ignore' });
process.on('exit', () => board.kill('SIGTERM'));
const base = `http://127.0.0.1:${PORT}`;
const timed = async (p) => { const t0 = performance.now(); const r = await fetch(base + p); const body = await r.json(); return { ms: performance.now() - t0, body }; };
for (let i = 0; i < 200; i++) { try { if ((await timed('/api/state')).body.projects.length >= 40) break; } catch { /* not up */ } await sleep(100); }
await sleep(3000);
const pings = async (until) => { const out = []; while (!until()) { out.push((await timed('/api/session-names')).ms); await sleep(5); } return out.sort((x, y) => y - x); };
let n = 0;
const quiet = await pings(() => ++n > 100);
let over = false;
const first = (async () => { const t0 = performance.now(); let r = await timed('/api/conversations'); const ms0 = r.ms; while (!r.body.ready) { await sleep(50); r = await timed('/api/conversations'); } over = true; return { ms0, ms: performance.now() - t0, body: r.body }; })();
const busy = await pings(() => over);
const f = await first;
console.log(`MEASURE  through the hub: the first list ${Math.round(f.ms)} ms after it was asked; another read took ${busy[0].toFixed(0)} ms at most meanwhile (${quiet[0].toFixed(0)} ms at most before)`);
check('the whole list', f.body.total === MANY, String(f.body.total));
check('the hub answers while the history is read: never held 250 ms', busy[0] < 250, `${busy.length} reads`);
const rs = [];
for (let i = 0; i < 20; i++) rs.push((await timed('/api/conversations')).ms);
rs.sort((x, y) => x - y);
const pr = await timed('/api/setup/projects');
console.log(`MEASURE  request: ${rs[10].toFixed(0)} ms at the median, ${rs[19].toFixed(0)} ms at most; the projects ${pr.ms.toFixed(0)} ms`);
check('a request is under 300 ms', rs[19] < 300);
check('40 projects, 8 with a copy', pr.body.projects.length === 40 && pr.body.projects.filter((p) => p.copies === 1).length === 8);
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
