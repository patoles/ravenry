#!/usr/bin/env node
// The cards' and the machines' round (SelfTestRemote.swift, --screen
// remote), never on the person's hub, daemons or machines: a throwaway
// ravenryd (HOME, runtime and state folders of its own), the demo hub of the
// desktop's screenshots following it (it holds and words its checkpoints, as
// the person's board does), and a second throwaway ravenryd standing in for
// a machine called testbox, reached through a fake `ssh` that runs `ravenryd
// proxy` here with that machine's environment (as hub/tools/machines-test.mjs
// does). The board knows a project there, remote-lab, and the `claude` it
// starts there is a stand-in shell. Then the app, with its window off every
// screen, on both; it prints a line a check and leaves pictures in OUT.
//
//   node scripts/machinetest.mjs [OUT]      (after scripts/build.sh)
//   node scripts/machinetest.mjs --parity [OUT]
//
// --parity (docs/REMOTE.md, the parity gate; SelfTestRemoteParity.swift):
// a Claude Code shaped session in far-garden on testbox (the hook's start,
// prompt and stop with a real transcript there, then the stand-in
// hub/tools/fake-desk-claude.mjs), whose last turn made a picture and a PDF
// there and asks a question; this Mac's board also has a far-garden of the
// very same path. The app's Desk, the session's chat with its files, Open
// and Download, the machine tag.
//
// MACHINETEST_APP names another build (default build/RavenryMac.app).
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import zlib from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startDemoHub, freePort } from '../../desktop/tools/demo-hub.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAC = path.resolve(HERE, '..');
const REPO = path.resolve(MAC, '..', '..');
const APP = process.env.MACHINETEST_APP || path.join(MAC, 'build', 'RavenryMac.app');
const EXE = ['RavenryMac', 'Ravenry'].map((n) => path.join(APP, 'Contents', 'MacOS', n)).find((f) => fs.existsSync(f));
const RD = path.join(APP, 'Contents', 'MacOS', 'ravenryd');
if (!EXE || !fs.existsSync(RD)) { console.log(`machinetest: no app at ${APP}`); process.exit(1); }
fs.mkdirSync(path.join(REPO, '.tmp'), { recursive: true });
const tmp = fs.mkdtempSync(path.join(REPO, '.tmp', 'macos-machinetest.'));
const PARITY = process.argv.includes('--parity');
const OUT = path.resolve(process.argv.filter((a) => a !== '--parity')[2] || tmp);
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const result = path.join(OUT, 'machinetest.json');
fs.rmSync(result, { force: true });

// This Mac's test daemon. Short folders: unix socket paths are short.
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvmt-'));
const user = path.join(tmp, 'user'), run = path.join(D, 'run'), state = path.join(D, 'state');
for (const d of [user, run, state]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
fs.writeFileSync(path.join(user, '.zshenv'), 'skip_global_compinit=1\n');
const env = { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: run, RAVENRY_STATE_DIR: state, RAVENRY_DESKTOP_DATA: path.join(tmp, 'desktop') };
const daemon = spawn(RD, ['serve'], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'daemon.log'), 'w')] });
let sock;
for (let i = 0; !sock; i++) { const f = fs.readdirSync(run).find((n) => /^ravenryd-.+\.sock$/.test(n)); if (f) sock = path.join(run, f); else { if (i > 200) throw new Error('the daemon did not start'); await sleep(50); } }

// testbox: a second daemon with its own HOME, runtime and state, behind a fake ssh.
const R = { home: path.join(D, 'rhome'), run: path.join(D, 'rrun'), state: path.join(D, 'rstate') };
for (const d of Object.values(R)) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
const FAKE = path.join(D, 'fakebin');
fs.mkdirSync(FAKE);
fs.symlinkSync(RD, path.join(FAKE, 'ravenryd'));
fs.symlinkSync(RD, path.join(FAKE, 'ravenry'));
// The assistant the hub starts there: a shell that says it is ready.
// It reports to the board through its pane's daemon as Claude Code's hooks do (a session start and a prompt), so the board lists it.
fs.writeFileSync(path.join(FAKE, 'claude'), `#!/bin/sh
SID=$(/usr/bin/uuidgen | tr A-Z a-z)
TR="$HOME/transcript-$SID.jsonl"
printf '{"type":"user","cwd":"%s","sessionId":"%s","timestamp":"%s","message":{"role":"user","content":"Launch the boat"}}\\n' "$PWD" "$SID" "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)" > "$TR"
for ev in SessionStart UserPromptSubmit; do
  printf '{"session_id":"%s","hook_event_name":"%s","cwd":"%s","transcript_path":"%s","source":"startup","prompt":"go"}' "$SID" "$ev" "$PWD" "$TR" | ravenryd hook --assistant claude >/dev/null 2>&1
done
echo 'stand-in ready'
PS1='testbox$ ' exec /bin/sh
`, { mode: 0o755 });
// --parity: a stop file drops every link to testbox that is open and makes every new one fail, as a Mac gone to sleep
// does (docs/REMOTE.md, F4); its panes go on there.
const DOWN = path.join(D, 'testbox-down');
fs.writeFileSync(path.join(FAKE, 'ssh'), `#!/bin/sh
[ -e '${DOWN}' ] && { sleep 1; echo "ssh: connect to host testbox port 22: Operation timed out" >&2; exit 255; }
while [ $# -gt 0 ]; do
  case "$1" in
    -o) shift 2 ;;
    -T) shift ;;
    --) shift; break ;;
    -*) shift ;;
    *) host=$1; shift; [ "$1" = "--" ] && shift; break ;;
  esac
done
[ "$host" = testbox ] || { echo "ssh: Could not resolve hostname $host" >&2; exit 255; }
env -i HOME='${R.home}' PATH='${FAKE}:/usr/bin:/bin' SHELL=/bin/sh LANG=en_US.UTF-8 RAVENRY_RUNTIME_DIR='${R.run}' RAVENRY_STATE_DIR='${R.state}' SSH_CONNECTION='127.0.0.1 50022 127.0.0.1 22' SSH_CLIENT='127.0.0.1 50022 22' /bin/sh -c "$*" 0<&0 | cat &
P=$!
while kill -0 $P 2>/dev/null; do [ -e '${DOWN}' ] && { kill -9 $P; exit 255; }; sleep 0.2; done
wait $P
`, { mode: 0o755 });
const RPROJ = path.join(R.home, 'remote-lab');
fs.mkdirSync(path.join(RPROJ, '.git'), { recursive: true });
fs.writeFileSync(path.join(RPROJ, 'BRIEF.md'), '# Remote lab\n\nGoal: Launch the paper boat from another machine.\n');
// What the stand-in runs when the test types `sh ask.sh` into it (MACH-005).
fs.writeFileSync(path.join(RPROJ, 'ask.sh'), "ravenry ask 'Launch the boat from testbox?' --option 'Launch' --option 'Wait' > ans.txt 2>&1\n");
const REMOTE_ENV = { HOME: R.home, PATH: `${FAKE}:/usr/bin:/bin`, SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: R.run, RAVENRY_STATE_DIR: R.state };

// A PNG made here, no file of this Mac's read: a dark warm gradient, and six strings across it.
function heroPng(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      const k = x / w, string = [0, 1, 2, 3, 4, 5].some((i) => Math.abs(y - (h * 0.45 + i * 18 - x * 0.12)) < 1.2 && x > w * 0.35);
      raw[o] = string ? 235 : Math.round(60 + 90 * k); raw[o + 1] = string ? 225 : Math.round(22 + 30 * k); raw[o + 2] = string ? 200 : 14;
    }
  }
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// --parity: far-garden on testbox, a session there that made a picture and a PDF.
const FAR = fs.realpathSync(R.home) + '/code/far-garden';
const SID = 'd0d0d0d0-0000-4000-8000-0000000000bb';
if (PARITY) {
  fs.mkdirSync(path.join(FAR, 'design'), { recursive: true });
  fs.writeFileSync(path.join(FAR, 'BRIEF.md'), '# far-garden\n\nGoal: Grow things far away.\n');
  // A picture drawn there (the test's own hero, 640 x 400: a warm gradient with a neck of strings) and a PDF beside it.
  fs.writeFileSync(path.join(FAR, 'design', 'hero-v3.png'), heroPng(640, 400));
  fs.writeFileSync(path.join(FAR, 'design', 'hero-v3-proof.pdf'), '%PDF-1.4\n% far-garden proof\n');
  const TDIR = path.join(R.home, '.claude', 'projects', FAR.replace(/[/.]/g, '-'));
  fs.mkdirSync(TDIR, { recursive: true });
  const TP = path.join(TDIR, SID + '.jsonl');
  const iso = (d) => new Date(Date.now() - d).toISOString();
  const SAID = 'Here is the hero, full size: design/hero-v3.png. The print proof is design/hero-v3-proof.pdf. Do you want tomatoes too?';
  const line = (x) => JSON.stringify({ sessionId: SID, cwd: FAR, ...x });
  const HERO = path.join(FAR, 'design', 'hero-v3.png');
  fs.writeFileSync(TP, [
    line({ type: 'user', uuid: 'u1', timestamp: iso(60000), message: { role: 'user', content: 'Draw the hero for the garden page' } }),
    line({ type: 'assistant', uuid: 'a1', timestamp: iso(50000), message: { role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 't1', name: 'Write', input: { file_path: HERO, content: '(png)' } }], usage: { input_tokens: 1000, output_tokens: 10 } } }),
    line({ type: 'user', uuid: 'u2', timestamp: iso(49000), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: `File created successfully at: ${HERO}` }] }, toolUseResult: { type: 'create', filePath: HERO, content: '(png)' } }),
    line({ type: 'assistant', uuid: 'a2', timestamp: iso(40000), message: { role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: SAID }], usage: { input_tokens: 120000, output_tokens: 20 } } }),
    line({ type: 'system', subtype: 'turn_duration', timestamp: iso(39000), durationMs: 21000 }),
  ].join('\n') + '\n');
  fs.symlinkSync(process.execPath, path.join(FAKE, 'node'));
  const STATE = path.join(D, 'fake-state.json');
  fs.writeFileSync(STATE, JSON.stringify({ said: SAID }));
  fs.writeFileSync(path.join(FAKE, 'fakesess'), `#!/bin/sh
printf '{"hook_event_name":"SessionStart","session_id":"${SID}","cwd":"%s","transcript_path":"${TP}","source":"startup","model":"claude-opus-5-5"}' "$PWD" | ravenryd hook --assistant claude >/dev/null 2>&1
printf '{"hook_event_name":"UserPromptSubmit","session_id":"${SID}","cwd":"%s","transcript_path":"${TP}","prompt":"Draw the hero for the garden page"}' "$PWD" | ravenryd hook --assistant claude >/dev/null 2>&1
printf '{"hook_event_name":"Stop","session_id":"${SID}","cwd":"%s","transcript_path":"${TP}","last_assistant_message":"Do you want tomatoes too?","stop_hook_active":false}' "$PWD" | ravenryd hook --assistant claude >/dev/null 2>&1
exec node '${path.join(REPO, 'hub', 'tools', 'fake-desk-claude.mjs')}' '${STATE}' '${path.join(D, 'fake-log.jsonl')}'
`, { mode: 0o755 });
  // It works again (F4): a prompt, then the Write it runs, as its hooks and transcript say there; the self-test runs it.
  const HERO2 = path.join(FAR, 'design', 'hero-v3@2x.png');
  fs.writeFileSync(path.join(FAKE, 'gowork'), `#!${process.execPath}
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const hook = (x) => execFileSync(${JSON.stringify(RD)}, ['hook', '--assistant', 'claude'], { env: ${JSON.stringify(REMOTE_ENV)}, input: JSON.stringify({ session_id: ${JSON.stringify(SID)}, cwd: ${JSON.stringify(FAR)}, transcript_path: ${JSON.stringify(TP)}, ...x }) });
const line = (x) => JSON.stringify({ sessionId: ${JSON.stringify(SID)}, cwd: ${JSON.stringify(FAR)}, timestamp: new Date().toISOString(), ...x });
hook({ hook_event_name: 'UserPromptSubmit', prompt: 'Render it at 2x too' });
fs.appendFileSync(${JSON.stringify(TP)}, line({ type: 'user', uuid: 'u6', message: { role: 'user', content: 'Render it at 2x too' } }) + '\\n'
  + line({ type: 'assistant', uuid: 'a6', message: { role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 't6', name: 'Write', input: { file_path: ${JSON.stringify(HERO2)}, content: '(png)' } }], usage: { input_tokens: 121000, output_tokens: 10 } } }) + '\\n');
hook({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: ${JSON.stringify(HERO2)} } });
`, { mode: 0o755 });
}

const DEPLOYS = `version: 1
id: deploys
title: Deploys
nav: { label: Deploys, icon: ship }
source:
  folder: deploys/
  fields:
    title: { type: string }
sections:
  - view: list
    item:
      title: title
actions:
  - { label: Build, run: { argv: [/bin/sh, -c, "echo built-by-page > page-run.txt"] } }
`;
let RUNFILE = '';
const port = await freePort();
const hub = await startDemoHub({
  dir: path.join(tmp, 'hub'), port, runtime: run,
  settings: { machines: [{ name: 'testbox', host: 'testbox' }] },
  // Phone alerts on (ntfy on this Mac, which takes nothing), so a card says On your phone too (PANEL-025).
  alerts: true,
  // An HTML variant drawn as a picture (PANEL-030): Playwright's Chromium where this Mac keeps it (the test's HOME has none).
  // --parity: testbox dialed again only after 30 s, so Try again now (F4) is what brings it back within the check's time.
  env: { RAVENRY_DAEMON_BIN: RD, RAVENRY_SSH: path.join(FAKE, 'ssh'), MC_NO_EVENTS: '0', MC_PHONE_LAN: 'none', RAVENRY_MACHINE_RETRY_MS: PARITY ? '30000' : '500', PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright') },
  prepare: ({ ROOT, MC }) => {
    const d = path.join(ROOT, 'garden-planner', '.ravenry', 'pages');
    fs.mkdirSync(path.join(d, 'deploys'), { recursive: true });
    fs.writeFileSync(path.join(d, 'deploys.page.yaml'), DEPLOYS);
    fs.writeFileSync(path.join(d, 'deploys', 'first.md'), '---\ntitle: First deploy\n---\n');
    RUNFILE = path.join(ROOT, 'garden-planner', 'page-run.txt');
    const f = path.join(MC, 'projects.json');
    const reg = JSON.parse(fs.readFileSync(f, 'utf8'));
    reg.projects.push({ id: 'remote-lab', name: 'remote-lab', folder: RPROJ, machine: 'testbox', brief: 'BRIEF.md', workspaces: [] });
    // --parity: this Mac's far-garden at the very same path as testbox's (one folder layout on two Macs).
    // And testbox's own far-garden (the demo board is cmux-driven, where a folder is not made a project by itself).
    if (PARITY) reg.projects.push({ id: 'far-garden', name: 'far-garden', folder: FAR, brief: 'BRIEF.md', workspaces: [] }, { id: 'far-garden-testbox', name: 'far-garden', folder: FAR, machine: 'testbox', brief: 'BRIEF.md', workspaces: [] });
    fs.writeFileSync(f, JSON.stringify(reg, null, 2));
  },
});
// --parity: the session on testbox, once the hub's link started testbox's daemon.
if (PARITY) {
  let rs = null;
  for (let i = 0; i < 600 && !rs; i++) { const f = fs.existsSync(R.run) && fs.readdirSync(R.run).find((n) => /^ravenryd-.+\.sock$/.test(n)); if (f) rs = path.join(R.run, f); else await sleep(50); }
  if (!rs) { console.log('machinetest: testbox\'s daemon did not start'); process.exit(1); }
  execFileSync(RD, ['new', '--socket', rs, '--label', 'ravenry.session=claude', '--cwd', FAR, '--name', 'far-garden', '--json', '--', path.join(FAKE, 'fakesess')], { env: REMOTE_ENV });
}
const app = spawn(EXE, ['--offscreen', '--socket', sock, '--sidetest', result, '--screen', PARITY ? 'remoteparity' : 'remote'], {
  env: { ...env, RAVENRY_HUB_URL: hub.url, RAVENRY_MAC_EVENTS_LOG: path.join(tmp, 'events.log'),
    RAVENRY_MAC_REMOTE: JSON.stringify({ rd: RD, env: REMOTE_ENV, rproj: RPROJ, out: OUT, runFile: RUNFILE, down: DOWN, gowork: path.join(FAKE, 'gowork'), fakeLog: path.join(D, 'fake-log.jsonl') }) },
  stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'app.log'), 'w')],
});
let exited = false;
app.on('exit', () => { exited = true; });
const t0 = Date.now();
while (!exited && Date.now() - t0 < 300000) await sleep(100);
if (!exited) app.kill();
fs.writeFileSync(path.join(tmp, 'hub.log'), hub.log ? hub.log() : '');
hub.stop();
daemon.kill();
try {
  const ds = JSON.parse(execFileSync(RD, ['daemons', '--json', '--no-start'], { env: REMOTE_ENV, encoding: 'utf8' }) || '[]');
  for (const d of ds) { try { process.kill(d.pid, 'SIGTERM'); } catch { /* gone */ } }
} catch { /* none */ }
await sleep(300);
fs.rmSync(D, { recursive: true, force: true });
let r;
try { r = JSON.parse(fs.readFileSync(result, 'utf8')); } catch { console.log(`machinetest: no result; see ${path.join(tmp, 'app.log')}`); process.exit(1); }
for (const c of r.checks) console.log(`${c.ok ? 'pass' : 'FAIL'} ${c.name}${c.detail ? ': ' + String(c.detail).replace(/\n/g, '\\n') : ''}`);
console.log(`machinetest: ${r.checks.length} checks, ${r.failed} failed; pictures in ${OUT}, logs in ${tmp}`);
process.exit(r.failed ? 1 : 0);
