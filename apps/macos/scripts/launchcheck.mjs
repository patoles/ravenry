#!/usr/bin/env node
// The launch check: the app, off every screen, started the way the person
// starts it after a day of use, on a throwaway daemon and the demo hub
// (apps/desktop/tools/demo-hub.mjs), never the person's. The daemon holds
// three shells; the saved layout (window-<daemon>.json) lists only one of
// them, a split whose guest is gone, a tab in front that is gone and a
// pinned session no board has: the shapes a real file has, which the last
// launch crash came from (a pane missing from the saved order). It passes
// when the app is still running 8 seconds after launch, with its tabs and
// the hub's sidebar drawn (it says so in its log).
//
// With Open on: Desk (the default; its settings file says so off every
// screen) and garden-planner's session typed to just before: the window shows
// the Desk and keeps it in front, that session's chat open beside it, never
// its terminal tab or its view (app.log: "desk: shown", "open on
// garden-planner/sf-1 (typed): its chat beside the Desk", no "desk: framed").
// Then the app again on the same data (a relaunch, as after an update's
// swap), paper-boat typed to meanwhile: the same, with paper-boat's chat.
//
//   node scripts/launchcheck.mjs [APP]     (default build/RavenryMac.app)
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { testApp } from './testapp.mjs';
import { startDemoHub, freePort } from '../../desktop/tools/demo-hub.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAC = path.resolve(HERE, '..');
const REPO = path.resolve(MAC, '..', '..');
const { app: APP, exe: EXE } = testApp(process.argv[2] || path.join(MAC, 'build', 'RavenryMac.app'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(path.join(REPO, '.tmp'), { recursive: true });
const tmp = fs.mkdtempSync(path.join(REPO, '.tmp', 'macos-launch.'));
const user = path.join(tmp, 'user'), run = path.join(tmp, 'run'), state = path.join(tmp, 'state'), data = path.join(tmp, 'desktop');
for (const d of [user, run, state, data]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
const env = { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: run, RAVENRY_STATE_DIR: state, RAVENRY_DESKTOP_DATA: data };
const BIN = path.join(APP, 'Contents', 'MacOS', 'ravenryd');

const daemon = spawn(BIN, ['serve'], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'daemon.log'), 'w')] });
// Named after the daemon's version: 0.0.0-dev from build.sh, the release's in a package.
const version = JSON.parse(execFileSync(BIN, ['version', '--json'], { env, encoding: 'utf8' })).version;
const sock = path.join(run, `ravenryd-${version.replace(/[^A-Za-z0-9._-]/g, '_')}.sock`);
for (let i = 0; !fs.existsSync(sock); i++) { if (i > 100) throw new Error('the daemon did not start'); await sleep(50); }
const panes = ['one', 'two', 'three'].map((n) => execFileSync(BIN, ['new', '--name', n, '--size', '100x30', '--label', 'ravenry.kind=shell', '--', '/bin/zsh', '-f'], { env, encoding: 'utf8' }).trim().split(/\s+/)[0]);
const folder = fs.realpathSync(run);
const id = crypto.createHash('sha256').update(folder).digest('hex').slice(0, 12);
fs.writeFileSync(path.join(data, `window-${id}.json`), JSON.stringify({
  order: [`s:${panes[1]}`, 's:pgonegone'],
  splits: [{ host: `s:${panes[1]}`, guest: 's:pgonetoo', side: 'right', size: 50, focus: 0 }],
  active: 's:pgonegone', pinned: ['nowhere/sf-9'], hintsDone: { pick: true },
}, null, 2));

fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ version: 1, openOn: 'desk' }));
const hub = await startDemoHub({ dir: path.join(tmp, 'hub'), port: await freePort(), extra: [{ id: 'old-notes', name: 'old-notes' }] });
// The person types to a demo session in its terminal: its transcript and its hook event (sidetest.mjs typeTo).
const DEMO = { 'garden-planner': ['a1a1a1a1-0000-4000-8000-000000000001', 'ws-1', 'sf-1'], 'paper-boat': ['b2b2b2b2-0000-4000-8000-000000000002', 'ws-3', 'sf-3'] };
async function typeTo(pid) {
  const [sid, ws, sf] = DEMO[pid];
  const at = new Date().toISOString(), cwd = path.join(hub.root, pid), tr = hub.transcript(pid);
  fs.appendFileSync(tr, JSON.stringify({ type: 'user', cwd, sessionId: sid, timestamp: at, message: { role: 'user', content: 'Go on.' } }) + '\n');
  fs.appendFileSync(path.join(hub.home, '.ravenry', 'events', sid + '.jsonl'), JSON.stringify({ at, event: 'UserPromptSubmit', session_id: sid, cwd, transcript_path: tr, workspace_id: ws, surface_id: sf }) + '\n');
  for (let i = 0; i < 100 && (await hub.state()).openOn?.key !== `${pid}/${sf}`; i++) await sleep(150);
  return (await hub.state()).openOn;
}
const appLog = path.join(user, 'Library', 'Logs', 'Ravenry', 'app.log');
const logLines = () => { try { return fs.readFileSync(appLog, 'utf8').split('\n').filter(Boolean); } catch { return []; } };
const results = [];
const say = (name, ok, detail) => { results.push(ok); console.log(`${ok ? 'pass' : 'FAIL'} ${name}: ${detail}`); };
// One start: alive for 8 s, the Desk in front with the typed session's chat; its own lines of app.log.
async function start(n, pid) {
  const oo = await typeTo(pid);
  const from = logLines().length;
  const log = path.join(tmp, `app-${n}.log`);
  const app = spawn(EXE, ['--offscreen', '--socket', sock], {
    env: { ...env, RAVENRY_HUB_URL: hub.url, RAVENRY_MAC_EVENTS_LOG: path.join(tmp, `events-${n}.log`) },
    stdio: ['ignore', 'ignore', fs.openSync(log, 'w')],
  });
  let exit = null;
  app.on('exit', (code, sig) => { exit = sig || code; });
  await sleep(8000);
  const alive = exit === null;
  const lines = logLines().slice(from).filter((l) => l.includes(' window: '));
  if (alive) { app.kill(); for (let i = 0; i < 50 && exit === null; i++) await sleep(100); }
  const key = `${pid}/${DEMO[pid][2]}`;
  const shown = lines.some((l) => l.includes('window: desk: shown (open on the Desk)'));
  const chat = lines.find((l) => l.includes(`window: open on ${key} (typed): its `));
  const left = lines.filter((l) => /window: desk: (framed|board in front)|window: session open on/.test(l));
  say(`${n}_alive_8s`, alive, alive ? 'running' : `exited ${exit}; see ${log}`);
  say(`${n}_typed_is_open_on`, oo?.key === key && oo?.why === 'typed', JSON.stringify(oo));
  say(`${n}_desk_in_front`, shown && left.length === 0, left.length ? left.join(' | ') : (shown ? 'desk: shown, nothing framed over it' : `no "desk: shown" in ${appLog}`));
  say(`${n}_chat_beside_desk`, !!chat && /its (chat beside the Desk|piece of work|chat beside its project)/.test(chat), chat || lines.slice(0, 8).join(' | '));
}
await start('launch', 'garden-planner');
const saved = JSON.parse(fs.readFileSync(path.join(data, `window-${id}.json`), 'utf8'));
const tabs = (saved.order || []).filter((x) => panes.some((p) => x === `s:${p}`)).length;
say('launch_tabs_kept', tabs === 3, `${tabs} of 3 shells in the saved order (${(saved.order || []).join(', ')})`);
// The app again, as after an update's swap: the same data folder and daemon, paper-boat typed to meanwhile.
await start('relaunch', 'paper-boat');
hub.stop();
daemon.kill();
process.exit(results.every(Boolean) ? 0 : 1);
