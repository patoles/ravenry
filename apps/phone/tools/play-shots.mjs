#!/usr/bin/env node
// Google Play's phone screenshots (docs/store/play/README.md), from the real
// Android app's demo (src/demo.ts, the shell's Demo.kt) on a headless
// emulator: 1080 x 1920 at density 420, dark, the status bar in demo mode
// (9:41, a full battery, Wi-Fi only), no frame and no added text. The same
// moments as the App Store's phone pictures (apps/ios/tools/store-shots.mjs),
// numbered in the store's order:
//
//   1 the Desk: the calls looked at, folded under "Seen, still waiting", and
//     the sessions at work;
//   2 the question alone, as its alert opens it, the recommended mark on
//     Ship it;
//   3 the pick: B, the spray circled and a note pinned to it;
//   4 the command to approve, Approve behind a fingerprint;
//   5 the shade with the question's alert and its answers.
//
//   node tools/play-shots.mjs <outDir> [--port 5594] [--avd ravenry-pixel]   (after ./gradlew assembleDebug)
//
// It starts its own read-only emulator (-no-window), names it on every adb
// command, refuses anything that is not an emulator (ro.kernel.qemu), and
// stops it at the end. Nothing is uploaded.
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { opaquePng } from '../../../tools/png-opaque.mjs';

guardSpawns();

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const REPO = path.resolve(APP_DIR, '..', '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(args[0] && !args[0].startsWith('--') ? args[0] : path.join(APP_DIR, '.tmp', 'play-shots'));
const PORT = Number(opt('--port', 5594));
const SERIAL = `emulator-${PORT}`;
const AVD = opt('--avd', 'ravenry-pixel');
const SDK = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'Library/Android/sdk');
const ADB = path.join(SDK, 'platform-tools', 'adb');
const EMULATOR = path.join(SDK, 'emulator', 'emulator');
const APK = path.resolve(opt('--apk', path.join(REPO, 'apps/android/app/build/outputs/apk/debug/app-debug.apk')));
const APP = 'dev.ravenry.app';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000, every = 300) {
  const end = Date.now() + ms;
  for (;;) { const v = await Promise.resolve().then(fn).catch(() => null); if (v || Date.now() > end) return v; await sleep(every); }
}
let failed = 0;
const ok = (what, v) => { if (!v) { failed++; console.error(`play-shots: ${what}`); } return v; };
const adb = (...a) => execFileSync(ADB, ['-s', SERIAL, ...a], { encoding: 'utf8', timeout: 120000, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
const adbBin = (...a) => execFileSync(ADB, ['-s', SERIAL, ...a], { timeout: 60000, maxBuffer: 64 << 20 });

let emu = null;
try {
  const booted = () => { try { return adb('shell', 'getprop', 'sys.boot_completed').trim() === '1'; } catch { return false; } };
  if (!booted()) {
    emu = spawn(EMULATOR, ['-avd', AVD, '-port', String(PORT), '-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot', '-read-only', '-gpu', 'host'], { stdio: 'ignore' });
    await until(booted, 240000, 2000);
  }
  if (adb('shell', 'getprop', 'ro.kernel.qemu').trim() !== '1') throw new Error(`${SERIAL} is not an emulator`);
  adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
  adb('shell', 'wm', 'dismiss-keyguard');
  adb('shell', 'settings', 'put', 'system', 'screen_off_timeout', '1800000');
  try { adb('install', '-r', APK); } catch (e) {
    if (!/INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(String(e.stderr || e.message))) throw e;
    adb('uninstall', APP); adb('install', APK);
  }
  adb('shell', 'pm', 'clear', APP);
  adb('shell', 'pm', 'grant', APP, 'android.permission.POST_NOTIFICATIONS');
  // The pairing screen's camera without Android's dialog over it (never in a picture).
  adb('shell', 'pm', 'grant', APP, 'android.permission.CAMERA');
  // The store's size: 1080 x 1920 (9:16) at density 420, dark.
  adb('shell', 'wm', 'size', '1080x1920');
  adb('shell', 'wm', 'density', '420');
  adb('shell', 'cmd', 'uimode', 'night', 'yes');
  // The status bar in demo mode: 9:41, a full battery, Wi-Fi only, no notification icons.
  adb('shell', 'settings', 'put', 'global', 'sysui_demo_allowed', '1');
  const demo = (command, extra = []) => adb('shell', 'am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', command, ...extra);
  // Set once the screen's size, density and night mode have settled (the status bar is drawn again after each,
  // and demo mode applied before that drew the Wi-Fi icon twice); again before the pictures.
  const statusBar = () => {
    demo('exit');
    demo('enter');
    demo('clock', ['-e', 'hhmm', '0941']);
    demo('battery', ['-e', 'level', '100', '-e', 'plugged', 'false']);
    demo('network', ['-e', 'wifi', 'show', '-e', 'level', '4', '-e', 'fully', 'true']);
    demo('network', ['-e', 'mobile', 'hide']);
    demo('notifications', ['-e', 'visible', 'false']);
  };
  // The emulator's own notices (no screen lock, its serial console) out of the shade: snoozed for two hours.
  const quiet = () => {
    const d = adb('shell', 'dumpsys', 'notification', '--noredact');
    const keys = [...new Set([...d.matchAll(/NotificationRecord\([^)]*?key=([^\s:]+\|[^\s:]+\|[^\s:]+\|[^\s:]*\|\d+)/g)].map((m) => m[1]))].filter((k) => !k.includes(`|${APP}|`));
    for (const k of keys) { try { adb('shell', 'cmd', 'notification', 'snooze', '--for', '7200000', `'${k}'`); } catch { /* not snoozable */ } }
    return keys.length;
  };

  // ------------------------------------------------------------ helpers
  function screen() {
    for (let i = 0; i < 4; i++) {
      try {
        adb('shell', 'uiautomator', 'dump', '/sdcard/rv-ui.xml');
        const xml = adb('exec-out', 'cat', '/sdcard/rv-ui.xml');
        return [...xml.matchAll(/<node [^>]*>/g)].map((m) => {
          const g = (k) => ((new RegExp(` ${k}="([^"]*)"`).exec(m[0]) || [])[1] || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
          const b = (/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(g('bounds')) || [0, 0, 0, 0, 0]).slice(1).map(Number);
          return { text: g('text'), desc: g('content-desc'), cls: g('class'), b, x: (b[0] + b[2]) >> 1, y: (b[1] + b[3]) >> 1 };
        });
      } catch { /* moving */ }
    }
    return [];
  }
  const find = (want, nodes = screen()) => nodes.find((n) => (typeof want === 'function' ? want(n) : n.text === want || n.desc === want)) || null;
  const shot = (k, name) => { demo('notifications', ['-e', 'visible', 'false']); const f = path.join(OUT, `screenshot-${k}-${name}.png`); fs.writeFileSync(f, adbBin('exec-out', 'screencap', '-p')); opaquePng(f); console.log(f); return f; };
  const resumed = () => { const d = adb('shell', 'dumpsys', 'activity', 'activities'); return (d.match(/topResumedActivity=.*?\/(\.\w+)/) || d.match(/mResumedActivity: .*?\/(\.\w+)/) || [])[1] || null; };
  // A line of script in the app's page (its WebView's devtools socket, a debug build's): its value.
  async function page(expression) {
    const pid = adb('shell', 'pidof', APP).trim();
    if (!pid) return null;
    const port = adb('forward', 'tcp:0', `localabstract:webview_devtools_remote_${pid}`).trim();
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const pg = pages.find((p) => p.type === 'page' && p.url.startsWith('https://appassets.androidplatform.net/'));
      if (!pg) return null;
      const ws = new WebSocket(pg.webSocketDebuggerUrl);
      await new Promise((res, no) => { ws.onopen = res; ws.onerror = no; });
      const reply = new Promise((res) => { ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) res(m.result && m.result.result ? m.result.result.value : null); }; });
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
      const v = await Promise.race([reply, sleep(6000).then(() => null)]);
      ws.close();
      return v;
    } catch { return null; } finally {
      try { adb('forward', '--remove', `tcp:${port}`); } catch { /* gone */ }
    }
  }
  const shade = { open: () => adb('shell', 'cmd', 'statusbar', 'expand-notifications'), close: () => adb('shell', 'cmd', 'statusbar', 'collapse') };
  const callAlone = (id) => page(`(() => { location.hash = '#/desk/cp:' + ${JSON.stringify(id)}; window.scrollTo(0, 0); return true; })()`);

  // ------------------------------------------------------------ the demo
  adb('shell', 'am', 'start', '-n', `${APP}/.MainActivity`);
  // The demo's line is at the pairing screen's foot: scrolled to when the screen is shorter than the phone it was made for.
  const entry = await until(() => {
    if (resumed() !== '.PairActivity') return null;
    const n = find((x) => /Try the demo/.test(x.text));
    if (n && n.b[3] < 1800) return n;
    adb('shell', 'input', 'swipe', '540', '1500', '540', '500', '300');
    return null;
  }, 30000, 800);
  if (!entry) { fs.writeFileSync(path.join(OUT, 'debug-pairing.png'), adbBin('exec-out', 'screencap', '-p')); throw new Error(`no "Try the demo" on the pairing screen (${resumed()}): ${screen().map((x) => x.text || x.desc).filter(Boolean).join(' | ')}`); }
  adb('shell', 'input', 'tap', String(entry.x), String(entry.y));
  if (!ok('the demo opens on the Desk', await until(() => page('!!document.querySelector(".rv-demo") && !!document.querySelector("#dk .dk-card")'), 30000, 500))) {
    fs.writeFileSync(path.join(OUT, 'debug-demo.png'), adbBin('exec-out', 'screencap', '-p'));
    console.error(`on ${resumed()}, the page says: ${await page('location.href + " " + document.body.innerText.slice(0, 300)')}`);
  }
  statusBar();
  const ids = await page('({ ask: window.ravenryDemo.sample.ask, approve: window.ravenryDemo.sample.approve, pick: window.ravenryDemo.sample.pick })');
  if (!ids) throw new Error('the demo\'s cards are not known');

  // 5. The question arrives, with its alert: the shade, the alert open with its answers.
  ok('the question arrives', await until(() => page('window.ravenryDemo.asked()'), 20000, 500));
  ok('its alert is posted', await until(() => /tag=demo:/.test(adb('shell', 'dumpsys', 'notification', '--noredact')), 10000, 500));
  quiet();
  shade.open();
  await sleep(1500);
  const title = await until(() => find((n) => /^Demo: notes-app need/.test(n.text)), 8000, 500);
  if (ok('the alert in the shade', title)) {
    // Open whole: its title and words, its answers.
    const exp = find((n) => /^(Expand|Développer)/i.test(n.desc) && Math.abs(n.y - title.y) < 160);
    if (exp) { adb('shell', 'input', 'tap', String(exp.x), String(exp.y)); await sleep(1200); }
  }
  ok('the alert\'s answers', await until(() => find('Ship it'), 5000, 500));
  const others = screen().filter((n) => /screen lock|Serial console/i.test(n.text));
  ok(`only the demo's alert in the shade (${others.map((n) => n.text).join(', ')})`, others.length === 0);
  shot(5, 'alert');
  shade.close();
  await sleep(1200);

  // 2. The question alone, as a tap on its alert opens it.
  await callAlone(ids.ask);
  ok('the question alone', await until(() => page(`!!document.querySelector('#dk [data-dk="choice"][data-dk-cp="${ids.ask}"]') && !!document.querySelector('#dk .rline')`), 8000, 400));
  await sleep(2600);
  shot(2, 'question');

  // 4. The command to approve.
  await callAlone(ids.approve);
  ok('the command alone', await until(() => page(`!!document.querySelector('#dk [data-dk="approve"][data-dk-cp="${ids.approve}"]')`), 8000, 400));
  await sleep(2600);
  shot(4, 'approve');

  // The pick looked at too, so the Desk folds all three.
  await callAlone(ids.pick);
  await until(() => page(`!!document.querySelector('#dk [data-dk="compare"][data-dk-cp="${ids.pick}"]')`), 8000, 400);
  await sleep(2600);

  // 1. The Desk.
  await page('document.querySelector(\'#dk [data-dk="one-desk"]\').click()');
  ok('the Desk folded', await until(() => page("document.querySelectorAll('#dk .dk-card.dk-fold').length === 3 && !!document.querySelector('#dk-seen')"), 8000, 400));
  await page('window.scrollTo(0, 0)');
  await sleep(1500);
  shot(1, 'desk');

  // 3. The pick, on the app's own screen: B, a ring round the spray, a note.
  await callAlone(ids.pick);
  await sleep(1200);
  await page(`document.querySelector('#dk [data-dk="compare"][data-dk-cp="${ids.pick}"]').click()`);
  ok('the pick', await until(() => page('location.pathname.startsWith("/phone/") && document.querySelectorAll(".ptrack img").length === 3 && [...document.querySelectorAll(".ptrack img")].every((i) => i.complete && i.naturalWidth > 0)'), 10000, 500));
  await page('(() => { const t = document.querySelector(".ptrack"); t.scrollLeft = t.clientWidth; return true; })()');
  ok('B', await until(() => page('/B, 2 of 3/.test(document.body.innerText)'), 5000, 400));
  await page('[...document.querySelectorAll("button")].find((x) => /Circle a part/.test(x.textContent)).click()');
  await sleep(1200);
  ok('the circle', await page(`(() => {
    const st = document.querySelector('.pzv-stage'); const img = st && st.querySelector('img');
    if (!img) return false;
    const r = img.getBoundingClientRect(), cx = r.left + 0.545 * r.width, cy = r.top + 0.33 * r.height, rad = 0.1 * r.width;
    const at = (k) => ({ clientX: cx + rad * Math.cos(k) * 1.15, clientY: cy + rad * Math.sin(k), pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true });
    st.dispatchEvent(new PointerEvent('pointerdown', at(-2)));
    for (let k = -2; k <= -2 + 2 * Math.PI * 1.04; k += 0.12) st.dispatchEvent(new PointerEvent('pointermove', at(k)));
    st.dispatchEvent(new PointerEvent('pointerup', at(-2 + 2 * Math.PI * 1.04)));
    return true; })()`));
  await sleep(1000);
  await page("(() => { const f = document.querySelector('.pnote'); if (!f) return false; f.value = 'This, but less spray at the bow. It hides the boat.'; f.dispatchEvent(new Event('input', { bubbles: true })); f.blur(); return true; })()");
  await sleep(1000);
  shot(3, 'pick');
  const misses = await page('window.ravenryDemo ? JSON.stringify(window.ravenryDemo.misses) : "[]"');
  ok(`the demo answered every request (${misses})`, misses === '[]');
} catch (e) {
  ok(e.stack || String(e), false);
} finally {
  try { adb('shell', 'am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', 'exit'); } catch { /* gone */ }
  try { adb('shell', 'wm', 'size', 'reset'); adb('shell', 'wm', 'density', 'reset'); } catch { /* gone */ }
  if (emu) { try { adb('emu', 'kill'); } catch { /* gone */ } }
}
console.log(failed ? `${failed} moment(s) not reached; pictures in ${OUT}` : `5 pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
