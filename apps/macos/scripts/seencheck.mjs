#!/usr/bin/env node
// Seen, still waiting on the Mac Desk (the seen-cards picture B), never on
// screen and never on the person's hub or daemon: hub/tools/worker-fixture.mjs's
// board (a real hub and this app's own ravenryd, a worker on cards whose
// stand-in claude asks a permission, never a model run) with a real `ravenry
// pick` and `ravenry ask` (hub/tools/seen-fixture.mjs). First the phone: its
// board page in a headless Chromium at 412 px, signed in as a phone on the
// Mac's Wi-Fi, looks at each of the three for 2 s and goes to another page,
// so the hub keeps them seen. Then two more calls, then the app with its
// window off every screen (--screen seen, SelfTestDeskSeen.swift): what the
// phone saw is folded on the Mac, the Mac's own looks are told to the hub,
// and a folded call opened again is answered. Here: what reached the hub and
// the waiting `ravenry pick`.
//
//   node scripts/seencheck.mjs [OUT]       (after scripts/build.sh)
//   SIDETEST_APP=build/seen/RavenryMac.app node scripts/seencheck.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { testApp } from './testapp.mjs';
import { lanAddress, phoneProxy, freePort } from '../../../hub/tools/as-phone.mjs';
import { startWorkerBoard, until } from '../../../hub/tools/worker-fixture.mjs';
import { seenBoardCalls, NEW_CALLS } from '../../../hub/tools/seen-fixture.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAC = path.resolve(HERE, '..');
const REPO = path.resolve(MAC, '..', '..');
const { app: APP, exe: EXE } = testApp(process.env.SIDETEST_APP || path.join(MAC, 'build', 'RavenryMac.app'));
const RAVENRYD = path.join(APP, 'Contents', 'MacOS', 'ravenryd');
const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const LAN = lanAddress();
if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header; nothing listens there).'); process.exit(1); }
fs.mkdirSync(path.join(REPO, 'hub', '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(REPO, 'hub', '.tmp', 'seencheck-'));
const OUT = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(T, 'out'));
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const add = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail });

const standin = await freePort();
const B = await startWorkerBoard({ T, bin: RAVENRYD, phoneStandin: standin, env: { FAKE_STREAM_SLOW_MS: '90000' } });
const calls = await seenBoardCalls(B, T);
add('seencheck_three_calls', !!calls.permission && !!calls.pick && !!calls.ask);

// ------------------------------------------------------------ the phone looks at the three, then goes elsewhere
fs.mkdirSync(path.join(T, 'browser-home'), { recursive: true });
const browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(T, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' }, ...(process.env.RAVENRY_CHROME ? { executablePath: process.env.RAVENRY_CHROME } : {}) });
try {
  const c = await browser.newContext({ proxy: phoneProxy(standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  const p = await c.newPage();
  const KEY = JSON.parse(fs.readFileSync(path.join(B.mc, 'phone.json'), 'utf8')).key;
  await p.goto(`http://${LAN}:${B.port}/?k=${encodeURIComponent(KEY)}#/desk`);
  const keys = [calls.permission, calls.pick, calls.ask].map((x) => `cp:${x.id}`);
  await until(() => p.$$eval('#dk .dk-card[data-dk-card]', (els) => els.length).then((n) => n === 3), 20000);
  for (const k of keys) {
    await p.evaluate((q) => { const el = document.querySelector(`#dk [data-dk-card="${q}"]`); const sum = document.querySelector('#dk .dk-sum'); for (let i = 0; i < 2; i++) window.scrollBy(0, el.getBoundingClientRect().top - (sum ? sum.getBoundingClientRect().bottom : 0) - 4); }, k);
    await sleep(2700);
  }
  const seen = await until(async () => { const s = (await B.state()).deskSeen || {}; return keys.every((k) => s[k]) ? s : null; }, 8000);
  add('seencheck_phone_saw_the_three', !!seen, JSON.stringify((await B.state()).deskSeen));
  // Elsewhere: More in the bottom bar (navigation step 3; Projects left the bar).
  await p.tap('[data-pnav="more"]');
  await sleep(400);
} finally { await browser.close().catch(() => {}); }

// ------------------------------------------------------------ two more, then the Mac
const fresh = await NEW_CALLS.make(B, T);
add('seencheck_two_new_calls', fresh.length === 2);

const user = path.join(T, 'user');
fs.mkdirSync(user, { recursive: true });
fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
const result = path.join(OUT, 'sidetest.json');
fs.rmSync(result, { force: true });
const env = { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: B.run, RAVENRY_STATE_DIR: path.join(T, 'app-state'), RAVENRY_DESKTOP_DATA: path.join(T, 'desktop'), RAVENRY_HUB_URL: B.base, RAVENRY_MAC_HUB_HOME: B.home };
const appRun = spawn(EXE, ['--offscreen', '--socket', B.sock, '--sidetest', result, '--screen', 'seen'], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(T, 'app.log'), 'w')] });
let exited = false;
appRun.on('exit', () => { exited = true; });
const t0 = Date.now();
while (!exited && Date.now() - t0 < 300000) await sleep(200);
if (!exited) appRun.kill();

let r = null;
try { r = JSON.parse(fs.readFileSync(result, 'utf8')); } catch { console.log(`seencheck: no result; see ${path.join(T, 'app.log')}`); B.stop(); process.exit(1); }
const out = await until(() => { try { const t = fs.readFileSync(calls.pickOut, 'utf8').trim(); return t && !/^waiting/.test(t.split('\n').pop()) ? t : null; } catch { return null; } }, 10000);
add('seencheck_pick_answered_from_the_mac', !!out && out.split('\n').pop().trim() === 'Diagram', out);
const st = await B.state();
add('seencheck_mac_seen_kept_by_the_hub', fresh.every((f) => (st.deskSeen || {})[`cp:${f.id}`]), JSON.stringify(st.deskSeen));
// Kept for every client in the hub's own file, with where it was seen.
let file = {};
try { file = JSON.parse(fs.readFileSync(path.join(B.mc, 'seen.json'), 'utf8')).seen || {}; } catch { /* none */ }
add('seencheck_seen_file_says_where', fresh.every((f) => file[`cp:${f.id}`] && file[`cp:${f.id}`].device === 'mac') && file[`cp:${calls.permission.id}`] && file[`cp:${calls.permission.id}`].device === 'browser', JSON.stringify(file));
B.stop();
for (const c of checks) { r.checks.push(c); if (!c.ok) r.failed++; }
for (const c of r.checks) console.log(`${c.ok ? 'pass' : 'FAIL'} ${c.name}${c.detail && !c.ok ? ': ' + String(c.detail).replace(/\n/g, '\\n').slice(0, 600) : ''}`);
console.log(`seencheck: ${r.checks.length} checks, ${r.failed} failed; pictures in ${OUT}`);
if (!r.failed) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* kept */ } }
process.exit(r.failed ? 1 : 0);
