#!/usr/bin/env node
// The places macOS guards (server/guarded.mjs): what the lead in Talk and the checker start never reads them, whatever
// it searches, and a project inside one stays readable. On a stand-in home folder with stand-in libraries, never the
// person's: no search leaves .tmp/, so macOS has nothing to ask. Whether the refusal comes before macOS would ask
// cannot be seen here. Codex's own sandbox is not run here (a test never starts
// the person's assistant): its arguments are checked, measured by hand with `codex sandbox` (server/guarded.mjs).
// Usage: node tools/guarded-test.mjs
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const T = path.join(ROOT, '.tmp', 'guarded');
fs.rmSync(T, { recursive: true, force: true });
fs.mkdirSync(T, { recursive: true });
const checker = await import('../server/checker.mjs');
const runners = await import('../server/talkrunners.mjs');
const cr = await import('../server/checkerrunners.mjs');
const talk = await import('../server/talk.mjs');
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + detail}`); if (!ok) fails++; };

const H = path.join(fs.realpathSync(T), 'home');
const put = (rel) => { const f = path.join(H, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'words\n'); return f; };
const CLOSED = ['Pictures/Photos Library.photoslibrary/originals/a.heic', 'Pictures/Trips/Old.photoslibrary/database/b.db', 'Music/Music/Media/c.m4a', 'Music/Mine.musiclibrary/c2', 'Movies/TV/d.m4v',
  'Library/Mail/e.emlx', 'Library/Messages/f.db', 'Library/Calendars/g.ics', 'Library/Reminders/h', 'Library/Application Support/AddressBook/i.abcddb', 'Library/Safari/j.plist',
  'Library/Containers/com.x/k', 'Library/Group Containers/l', 'Library/Mobile Documents/com~apple~CloudDocs/m.txt'].map(put);
const OPEN = ['Documents/code/harbour/readme.md', 'Desktop/lamp/notes.txt', 'Downloads/n.txt', 'Pictures/drawing.png', 'Music/harbour-songs/o.txt', 'Library/Application Support/Tool/p.json', 'Library/Keychains/q'].map(put);
const INSIDE = put('Library/Mobile Documents/com~apple~CloudDocs/tide-clock/src/r.js');
const PROJECTS = [path.join(H, 'Documents/code/harbour'), path.join(H, 'Library/Mobile Documents/com~apple~CloudDocs/tide-clock')];
const LEAD = path.join(T, 'lead');
fs.mkdirSync(LEAD, { recursive: true });

const search = (argv) => { const r = spawnSync(argv[0], [...argv.slice(1), '/usr/bin/find', H, '-type', 'f'], { cwd: LEAD, encoding: 'utf8' }); return { seen: (r.stdout || '').split('\n').filter(Boolean), err: r.stderr || '' }; };
const read = (argv, f) => spawnSync(argv[0], [...argv.slice(1), '/bin/cat', f], { cwd: LEAD, encoding: 'utf8' }).stdout === 'words\n';
function judge(who, argv) {
  const { seen, err } = search(argv);
  check(`${who}: a search over the whole home folder sees nothing in a guarded place`, CLOSED.every((f) => !seen.includes(f)) && /Operation not permitted/.test(err), CLOSED.filter((f) => seen.includes(f)).map((f) => path.relative(H, f)).join(', '));
  check(`${who}: it cannot read one of their files by name either`, CLOSED.every((f) => !read(argv, f)), CLOSED.filter((f) => read(argv, f)).map((f) => path.relative(H, f)).join(', '));
  check(`${who}: it still finds and reads the projects, Documents, Desktop, Downloads and the keychain's folder`, OPEN.every((f) => seen.includes(f) && read(argv, f)), OPEN.filter((f) => !seen.includes(f)).map((f) => path.relative(H, f)).join(', '));
  check(`${who}: a known project inside a guarded place is read`, read(argv, INSIDE));
}

if (process.platform === 'darwin') {
  const profile = checker.sandboxProfile({ deny: [PROJECTS[0]], files: [], allow: [LEAD], projects: PROJECTS, home: H });
  const sb = ['/usr/bin/sandbox-exec', '-p', profile];
  judge("Ravenry's sandbox (Claude Code, OpenCode, Antigravity CLI)", sb);
  const cd = spawnSync(sb[0], [...sb.slice(1), '/bin/sh', '-c', `cd '${PROJECTS[1]}' && /bin/pwd -P && /bin/ls src`], { encoding: 'utf8' });
  check("Ravenry's sandbox: a command works in the folder of a project inside a guarded place", cd.status === 0 && /tide-clock\nr\.js/.test(cd.stdout), cd.stderr);
  const w = spawnSync(sb[0], [...sb.slice(1), '/bin/sh', '-c', `echo x > '${PROJECTS[0]}/w.txt'; echo x > '${LEAD}/w.txt'`], { encoding: 'utf8' });
  check("Ravenry's sandbox: writes as before, none in a project, its own folder open", !fs.existsSync(path.join(PROJECTS[0], 'w.txt')) && fs.existsSync(path.join(LEAD, 'w.txt')), w.stderr);
}

// Codex: its own sandbox, the arguments the lead and the checker give it.
const env = { ...process.env, HOME: H };
const lead = runners.commandOf('codex', { bin: 'codex', dir: LEAD, model: null, session: null, system: '', projects: PROJECTS, env });
const chk = cr.commandOf('codex', { bin: 'codex', ravenryd: 'ravenryd', copy: LEAD, deny: PROJECTS, model: null, minutes: 5, dir: path.join(T, 'run'), env });
const perms = (c) => c.argv.flatMap((a, i) => (c.argv[i - 1] === '-c' && /^(default_permissions|permissions\.)/.test(a) ? ['-c', a] : []));
check('Codex, the lead and the checker: its permission profile is given, and never --sandbox, which would win over it', [lead, chk].every((c) => perms(c).length === 4 && !c.argv.includes('--sandbox') && c.argv.includes('sandbox_mode="workspace-write"')));
check('Codex: what the lead can do names the closed places in a few words, never the table', (() => { const caps = runners.capsOf('codex', lead); return caps.some((x) => /Photos, Mail/.test(x)) && !caps.some((x) => /filesystem|default_permissions/.test(x)); })());
const table = perms(chk)[3] || '';
check('Codex: every guarded place is closed in it, the copy and the temp folders its only writes, a project inside one readable', ['Music/Music', 'Library/Mail', 'Library/Containers', 'Library/Mobile Documents'].every((x) => table.includes(`"${path.join(H, x)}"="deny"`)) && table.includes('.photoslibrary/**"="deny"') && (table.match(/"[^"]+"="write"/g) || []).join() === `":tmpdir"="write",":slash_tmp"="write","${LEAD}"="write"` && table.includes(`"${PROJECTS[1]}"="read"`) && table.includes('network={enabled=true}'), table);

check('the lead is told where to look: the projects by their folders, never the whole home folder', /only in the folders of the projects Ravenry knows/.test(talk.systemPrompt()) && /Never search the whole home folder/.test(talk.systemPrompt()));

// Antigravity CLI's stream, as agy 1.5.14 writes it (measured 2027-01-02): its reply was never read.
const acc = { text: '', parts: [] };
for (const l of [{ event: 'init', conversation_id: 'c-1', init: { cwd: '/x' } }, { event: 'step_update', step_update: { conversation_id: 'c-1', step_index: 0, state: 'DONE', step_type: 'user_input' } },
  { event: 'step_update', step_update: { step_index: 1, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'The lamp ' } }, { event: 'step_update', step_update: { step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: 'is lit.\n' } }]) runners.readLine('antigravity', l, acc);
check('Antigravity CLI: its reply is read as it comes', runners.replyOf(acc) === 'The lamp is lit.' && acc.session === 'c-1', JSON.stringify(acc));
runners.readLine('antigravity', { event: 'result', result: { conversation_id: 'c-1', status: 'SUCCESS', response: 'The lamp is lit.\n' } }, acc);
check('Antigravity CLI: and whole at the end', acc.text === 'The lamp is lit.' && !acc.error, JSON.stringify(acc));

fs.rmSync(T, { recursive: true, force: true });
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
