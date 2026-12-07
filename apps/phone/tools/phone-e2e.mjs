#!/usr/bin/env node
// The phone app end to end, on a headless emulator against a made-up board
// (tools/demo.mjs --phone --e2e: its own HOME, its own daemons, 127.0.0.1),
// every step driven by touch and checked where it lands:
//
//   - a pairing link whose only host is a tailnet name that does not
//     resolve: the pairing screen says Tailscale, never the host;
//   - Android's Back on the pairing screen goes one step up, and leaves only
//     from the camera;
//   - the stand-in tailnet name answering (a debug build's DebugNet): it
//     pairs, and the top bar's connection chip says Tailscale;
//   - the real link pairs, and the home is the board (PhoneProjects C);
//   - a chip swaps the project's detail in place; the idle chip's sheet
//     opens an idle project;
//   - the live screen of a 140 x 40 pane, full screen: its lines laid out at
//     the phone's width (a soft-wrapped paragraph joined, no sideways
//     scroll), a touch drag scrolls back, new lines bring the jump pill,
//     which goes back to the bottom; text typed with the soft keyboard and
//     a key bar key reach the pane; the pane stays 140 x 40 before, during
//     (keyboard open) and after;
//   - an answer in the question card reaches the hub (a checkpoint's);
//   - New session (NewSession D) starts a real pane in the project's folder
//     running the stand-in claude with the words, shown as Starting; the
//     Sessions card then opens the other session;
//   - Sign out: the time from the tap to the pairing screen, and the device
//     gone from the hub (its token refused);
//   - pictures of each screen, dark and light, at 412 x 915;
//   - the way back: Android's Back on every screen, sheet and modal goes one
//     level up (the rows of hub/tools/phone-back-test.mjs, by touch), a sheet
//     closes on a swipe down, Settings is the menu's only;
//   - the connection chip says Wi-Fi; Reconnecting then Offline while
//     the board's process is stopped, Wi-Fi again when it runs; the
//     details sheet's Reconnect reconnects;
//   - the launch (docs/PHONE.md, The launch): a cold start from the
//     launcher, recorded (launch-cold.webm), gfxinfo's frames; none on a
//     warm start; the still mark and the board at once with animations off.
//     Android 13 and later (the Mac's Ink as a shader): its first frames
//     within the GPU budget, the 3.4 s played and the mark landing on the
//     top bar's; a touch ends it; Reaching your Mac... once the raven has
//     formed (2.15 s) with the board stopped, then the landing; a GPU over
//     the budget (a debug build's ravenry_ink_budget) plays today's version.
//     Under 13 (today's version): the splash ending within 1 s (12; 8 to 11
//     the window's still mark), the mark flying to the top bar's;
//     Reaching your Mac... only after 1.4 s with the board stopped.
//
//   node build.mjs && (cd ../android && ./gradlew assembleDebug)
//   node tools/phone-e2e.mjs <outDir> [--port 5584] [--avd ravenry-pixel] [--keep] [--launch-only] [--stuck-only] [--watch-only] [--glow-only] [--first-frame-only] [--renderer-only] [--resume-only]
//
// --openon-only: pair with the real link, then where the app opens only
// (docs/FEATURES.md NAV-009, hub/server/openon.mjs): the first open is the
// hub's openOn; a chip tapped tells the hub (opened, phone); a project the
// person opened on the Mac since, with the app in the background for over a
// minute, is the one shown when it comes back (the launcher's warm start),
// not after 5 s only; a cold start opens on the hub's openOn too.
// --hub DIR: the board's hub folder (an older tree's, to see the checks fail there).
//
// --privacy-only: pair with the real link, then Settings' Privacy row only:
// a tap hands the privacy page (shared/strings/en.json privacy.url) to the
// phone's browser (an ACTION_VIEW of that address, the app no longer in
// front).
//
// --dp N: the emulator's screen N dp wide for the run (360 for a narrow phone),
// through its density; --apk FILE: another build (the release APK).
//
// --attach-only: pair with the real link, then the board's Attach only
// (docs/FEATURES.md PHONE-038): a document and a photo picked together in
// Android's own document picker (driven by touch, from its Downloads), then a
// picker cancelled, then a photo from its Images, then a plan's box: each
// file lands in the project's .inbox on the hub byte for byte (sha256), as
// the Mac's Attach puts it, and shows as a chip; a cancel changes nothing.
//
// --gallery-only: pair with the real link, then a project's picture (a PNG
// the session showed) opened from its card: the viewer shows it as a picture
// (the <img> decoded and on top at the viewer's centre, no video player
// drawn), as a tester's phone did not on 2026-11-17 (a dead video over it).
//
// --chooser-only: pair with the real link, then by touch alone (no DevTools,
// so a release build too) the board's Attach: the phone's own menu shows its
// photos (Media), the camera and its files; Back closes it, the board again.
//
// --launch-only: pair with the real link, then the launch's checks only (an
// AVD of Android 12 or older for today's version, where the rest is not run).
//
// --stuck-only: pair with the real link, then only the launch onto a screen
// whose top bar has no mark (stuckSection: a light/dark switch in the
// background on Pages, the process ended in the background on Talk, and the
// kill from the recents that starts on the home): the launch ends each time,
// never "Reaching your Mac..." for good.
//
// --watch-only: pair with the real link, then the launch's 12 s watch only
// (watchSection): it ends once the board has drawn, with its bar's mark
// (the home) or without (Talk, restored after Android ended the process),
// and never trips over the board after; with the board stopped it trips at
// 12 s (why the Mac did not answer, Try again), and the board comes once the
// Mac answers again.
//
// --glow-only: pair with the real link, then the eye's glow in the launch's
// hold (glowSection), dark and light, with the board stopped: pictures of the
// shader's hold and of the hold after a touch (the drawing a phone with no
// shader holds), and along a line up from the eye, never a pixel darker than
// the window or the ink under it, and no hard edge on the window (the glow
// was a navy disc there, and a grey ring on the light window).
//
// --first-frame-only: pair with the real link, then every kind of start from
// the launcher's icon, filmed (firstFrameSection), dark and light: a first
// start after an install over the app, a force-stop, the process ended in
// the background, a warm start; the first frame with more than the window's
// colour within 1 s of the tap, a start over it taken again once before it
// fails (needs ffmpeg). The board's alerts' heads-up is off while filming.
//
// --resume-only: pair with the real link, then back from the background with
// the board's renderer stopped meanwhile while the hub's state changes
// (resumeSection): the page handed the newest state, none held back, never
// a run of states at once.
//
// --renderer-only: pair with the real link, then the board's renderer ended
// in the background (rendererSection: the app running, and frozen as a
// phone's freezer holds it), dark and light, the app brought back as the
// connection's notification does, filmed: no blank window over 0.5 s, the
// launch's hold, then the board (needs ffmpeg).
//
// Only an emulator: it starts its own, headless, read-only, names it on
// every adb command (`-s emulator-<port>`), checks ro.kernel.qemu=1, and
// stops it at the end (with the board and its daemons). Never a phone.
import { guardSpawns } from '../../../tools/test-env.mjs';
import { assertScratchDir, isInside, repoMarks, repoChanges, strayWorktrees } from '../../../tools/confine.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

guardSpawns();

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const REPO = path.resolve(APP_DIR, '..', '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(args[0] && !args[0].startsWith('--') ? args[0] : path.join(APP_DIR, '.tmp', 'phone-e2e'));
// The board's own folder (its HOME, projects, panes and data): a test's, and
// nothing of the run outside it (tools/confine.mjs, checked at the end).
const WORK = assertScratchDir(path.resolve(opt('--work', path.join(APP_DIR, '.tmp', 'phone-e2e-work'))), 'the board\'s folder (--work)');
// This repository's worktrees, ravenry/* branches and the folders beside it, before the run.
const MARKS = repoMarks();
const PORT = Number(opt('--port', 5584));
const SERIAL = `emulator-${PORT}`;
const AVD = opt('--avd', 'ravenry-pixel');
const LAUNCH_ONLY = args.includes('--launch-only');
const STUCK_ONLY = args.includes('--stuck-only');
const WATCH_ONLY = args.includes('--watch-only');
const GLOW_ONLY = args.includes('--glow-only');
const FIRST_ONLY = args.includes('--first-frame-only');
const RENDERER_ONLY = args.includes('--renderer-only');
const RESUME_ONLY = args.includes('--resume-only');
const OPENON_ONLY = args.includes('--openon-only');
const PRIVACY_ONLY = args.includes('--privacy-only');
const ATTACH_ONLY = args.includes('--attach-only');
const CHOOSER_ONLY = args.includes('--chooser-only');
const GALLERY_ONLY = args.includes('--gallery-only');
const HUB_DIR = opt('--hub', null);
// The host's GPU, headless all the same (no window): frame times mean something.
const GPU = opt('--gpu', 'host');
const SDK = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'Library/Android/sdk');
const ADB = path.join(SDK, 'platform-tools', 'adb');
const EMULATOR = path.join(SDK, 'emulator', 'emulator');
const APK = path.resolve(opt('--apk', path.join(REPO, 'apps/android/app/build/outputs/apk/debug/app-debug.apk')));
const BIN = path.resolve(process.env.RAVENRYD || path.join(REPO, 'daemon', 'ravenryd'));
const APP = 'dev.ravenry.app';
for (const [f, what] of [[BIN, 'ravenryd (daemon/README.md)'], [APK, 'the debug APK (./gradlew assembleDebug in apps/android)']]) if (!fs.existsSync(f)) { console.error(`missing ${what}: ${f}`); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000, every = 300) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}
const results = [];
const check = (ok, what, detail = '') => { results.push({ ok: !!ok, what }); console.log(ok ? 'PASS' : 'FAIL', what, detail ? `  ${detail}` : ''); };
const t0 = Date.now();

let demo = null;
let emu = null;
const adbRaw = (...a) => execFileSync(ADB, ['-s', SERIAL, ...a], { encoding: 'utf8', timeout: 120000, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
const adb = (...a) => adbRaw(...a);
const adbBin = (...a) => execFileSync(ADB, ['-s', SERIAL, ...a], { timeout: 60000, maxBuffer: 64 << 20 });
let info = null;
let panesNow = null;
try {
  // ------------------------------------------------------------ the board
  demo = spawn(process.execPath, [path.join(HERE, 'demo.mjs'), '--phone', '--e2e', '--dir', WORK, ...(HUB_DIR ? ['--hub', path.resolve(HUB_DIR)] : [])], { env: { ...process.env, RAVENRYD: BIN }, stdio: ['ignore', 'pipe', 'pipe'] });
  let demoLog = '';
  demo.stdout.on('data', (d) => { demoLog += d; });
  demo.stderr.on('data', (d) => { demoLog += d; });
  info = await until(() => (/demo hub on/.test(demoLog) ? JSON.parse(fs.readFileSync(path.join(WORK, 'demo.json'), 'utf8')) : null), 90000, 500);
  if (!info || !info.wide) throw new Error(`the demo board did not start:\n${demoLog}`);
  const HUB = info.url;
  const dEnv = { HOME: WORK, PATH: '/usr/bin:/bin', RAVENRY_RUNTIME_DIR: info.runtime, RAVENRY_STATE_DIR: path.join(WORK, 'state') };
  const panes = () => { const j = JSON.parse(execFileSync(BIN, ['ls', '--json'], { env: dEnv, encoding: 'utf8' })); return Array.isArray(j) ? j : j.panes || []; };
  panesNow = panes;
  const sizeOf = (id) => { const p = panes().find((x) => x.id === id); return p ? `${p.cols}x${p.rows}` : null; };
  const capture = (id) => execFileSync(BIN, ['capture', id, '--history', '200'], { env: dEnv, encoding: 'utf8' });
  const WIDE = info.wide.pane;
  console.log(`board ${HUB}, wide pane ${WIDE} ${sizeOf(WIDE)}`);

  // ------------------------------------------------------------ the emulator
  const booted = () => { try { return adb('shell', 'getprop', 'sys.boot_completed').trim() === '1'; } catch { return false; } };
  if (!booted()) {
    emu = spawn(EMULATOR, ['-avd', AVD, '-port', String(PORT), '-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot', '-read-only', '-gpu', GPU], { stdio: 'ignore' });
    await until(booted, 240000, 2000);
  }
  if (adb('shell', 'getprop', 'ro.kernel.qemu').trim() !== '1') throw new Error(`${SERIAL} does not say ro.kernel.qemu=1: not an emulator`);
  // Another build (--apk, a release one): adb's shell as root on this emulator (checked above), so a check can end
  // the app's process as Android does, where a release build has no run-as.
  if (args.includes('--apk') && adb('shell', 'id', '-u').trim() !== '0') {
    try { adbRaw('root'); } catch { /* said below */ }
    await sleep(2000);
    execFileSync(ADB, ['-s', SERIAL, 'wait-for-device'], { timeout: 60000 });
    await until(booted, 60000, 1000);
  }
  const API = Number(adb('shell', 'getprop', 'ro.build.version.sdk').trim());
  adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
  adb('shell', 'wm', 'dismiss-keyguard');
  adb('shell', 'settings', 'put', 'system', 'screen_off_timeout', '1800000');
  // An APK of another key there (a release over a debug build, or the other
  // way): uninstalled first, on this read-only emulator only.
  try { adb('install', '-r', APK); } catch (e) {
    if (!/INSTALL_FAILED_UPDATE_INCOMPATIBLE|INSTALL_FAILED_VERSION_DOWNGRADE/.test(String(e.stderr || e.message))) throw e;
    adb('uninstall', APP);
    adb('install', APK);
  }
  adb('shell', 'pm', 'clear', APP);
  // A release build (--apk): no run-as and no debug-only test settings (ShaderInk's budget); said where it matters.
  const DEBUGGABLE = /\bflags=\[[^\]]*\bDEBUGGABLE\b/i.test(adb('shell', 'dumpsys', 'package', APP));
  console.log(`${APP}: ${DEBUGGABLE ? 'a debug build' : 'a release build'}`);
  if (API >= 33) adb('shell', 'pm', 'grant', APP, 'android.permission.POST_NOTIFICATIONS');
  adb('shell', 'pm', 'grant', APP, 'android.permission.CAMERA');
  adb('shell', 'cmd', 'uimode', 'night', 'yes');
  adb('shell', 'settings', 'put', 'global', 'sysui_demo_allowed', '1');
  const demoBar = (cmd, extra = []) => adb('shell', 'am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', cmd, ...extra);
  demoBar('enter'); demoBar('clock', ['-e', 'hhmm', '1755']); demoBar('notifications', ['-e', 'visible', 'false']); demoBar('battery', ['-e', 'level', '80', '-e', 'plugged', 'false']); demoBar('network', ['-e', 'wifi', 'show', '-e', 'level', '4']);
  // --dp N: the screen N dp wide (a narrow phone is 360), by the display's density.
  if (opt('--dp', null)) { const px = Number((/(\d+)x\d+/.exec(adb('shell', 'wm', 'size')) || [])[1]); if (px) adb('shell', 'wm', 'density', String(Math.round((px * 160) / Number(opt('--dp', 412))))); }
  const size = adb('shell', 'wm', 'size').trim();
  const dens = adb('shell', 'wm', 'density').trim();
  console.log(`${SERIAL}: API ${API}, ${size}, ${dens}`);

  function screen() {
    for (let i = 0; i < 4; i++) {
      try {
        adb('shell', 'uiautomator', 'dump', '/sdcard/rv-ui.xml');
        const xml = adb('exec-out', 'cat', '/sdcard/rv-ui.xml');
        return [...xml.matchAll(/<node [^>]*>/g)].map((m) => {
          const g = (k) => ((new RegExp(` ${k}="([^"]*)"`).exec(m[0]) || [])[1] || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
          const b = (/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(g('bounds')) || [0, 0, 0, 0, 0]).slice(1).map(Number);
          return { text: g('text'), desc: g('content-desc'), cls: g('class'), pkg: g('package'), b, x: (b[0] + b[2]) >> 1, y: (b[1] + b[3]) >> 1 };
        });
      } catch { /* moving */ }
    }
    return [];
  }
  const find = (want, nodes = screen()) => nodes.find((n) => (typeof want === 'function' ? want(n) : n.text === want || n.desc === want)) || null;
  const tap = (n) => adb('shell', 'input', 'tap', String(n.x), String(n.y));
  async function tapWhen(want, ms = 15000) {
    const n = await until(() => find(want), ms, 500);
    if (!n) throw new Error(`not on the screen: ${want}\n${screen().map((x) => x.text || x.desc).filter(Boolean).join(' | ')}`);
    tap(n);
    return n;
  }
  const shot = (name) => { const f = path.join(OUT, name); fs.writeFileSync(f, adbBin('exec-out', 'screencap', '-p')); console.log('shot', f); return f; };
  // A fingerprint, enrolled as a person does in Settings after a PIN (as
  // tools/pick-shots.mjs does; the sensor is touched with `adb emu finger touch`).
  if (!LAUNCH_ONLY && !STUCK_ONLY && !WATCH_ONLY && !GLOW_ONLY && !FIRST_ONLY && !RENDERER_ONLY && !RESUME_ONLY && !OPENON_ONLY && !PRIVACY_ONLY && !ATTACH_ONLY && !GALLERY_ONLY && !CHOOSER_ONLY) {
    const fp = () => screen();
    adb('shell', 'locksettings', 'set-pin', '1234');
    adb('shell', 'am', 'start', '-a', 'android.settings.FINGERPRINT_ENROLL');
    await until(() => find('Re-enter your PIN') || find('Enter your PIN'), 15000, 800);
    adb('shell', 'input', 'text', '1234'); adb('shell', 'input', 'keyevent', 'KEYCODE_ENTER');
    for (let i = 0; i < 6 && !find('I AGREE'); i++) { const more = find('MORE'); if (more) tap(more); await sleep(800); }
    const agree = await until(() => find('I AGREE'), 10000, 600);
    if (agree) tap(agree);
    await until(() => find('Touch the sensor'), 15000, 800);
    for (let i = 0; i < 12 && !find('Fingerprint added'); i++) { adb('emu', 'finger', 'touch', '1'); await sleep(900); }
    check(!!find('Fingerprint added', fp()), 'a fingerprint is enrolled on the emulator');
    const done = await until(() => find('DONE'), 10000, 600);
    if (done) tap(done);
    adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
  }

  // The page in the WebView, through DevTools (a debug build allows it).
  async function page(expression) {
    const pid = adb('shell', 'pidof', APP).trim();
    if (!pid) return null;
    const port = adb('forward', 'tcp:0', `localabstract:webview_devtools_remote_${pid}`).trim();
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const pg = pages.find((p) => p.type === 'page' && p.url.startsWith('https://appassets.androidplatform.net/'));
      if (!pg) return null;
      const ws = new WebSocket(pg.webSocketDebuggerUrl);
      await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
      const reply = new Promise((ok) => { ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) ok(m.result && m.result.result ? m.result.result.value : null); }; });
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
      const v = await Promise.race([reply, sleep(6000).then(() => null)]);
      ws.close();
      return v;
    } finally {
      try { adb('forward', '--remove', `tcp:${port}`); } catch { /* gone */ }
    }
  }
  // The WebView's corner on the screen, found once: it never moves, and
  // uiautomator can stall for a while after the fingerprint prompt.
  let webAt = null;
  const webView = () => { if (!webAt) webAt = find((n) => n.cls === 'android.webkit.WebView'); return webAt; };
  async function rectOf(selector) {
    const r = await until(() => page(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e || e.disabled) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); if (!r.width) return null; return { x: r.x, y: r.y, w: r.width, h: r.height, dpr: devicePixelRatio }; })()`), 15000, 400);
    const web = webView();
    if (!web || !r) throw new Error(`not on the page: ${selector}`);
    return { x: web.b[0] + r.x * r.dpr, y: web.b[1] + r.y * r.dpr, w: r.w * r.dpr, h: r.h * r.dpr };
  }
  async function tapPage(selector) { const r = await rectOf(selector); adb('shell', 'input', 'tap', String(Math.round(r.x + r.w / 2)), String(Math.round(r.y + r.h / 2))); }
  // A tap that must show something: tapped again (at most three times) when the board drew itself anew under the first.
  // A project's page (docs/NAVIGATION.md: a project opens its page on the Desk, never the old project view), and All N.
  const pageOf = () => page('(() => { const m = location.hash.match(/^#\\/desk\\/project\\/(.+)$/); return m ? decodeURIComponent(m[1]) : null; })()');
  const toAllN = () => page('location.hash = "#/projects"; 1').then(() => until(() => page('document.querySelector("#pchips .pchip") ? 1 : null'), 8000, 400));
  const openProject = async (id) => { await page(`location.hash = "#/desk/project/" + encodeURIComponent(${JSON.stringify(id)}); 1`); return until(() => page(`document.querySelector('#dk .pp[data-pp="${id}"]') ? 1 : null`), 10000, 400); };
  // A project's call on the Desk, as the person reaches it: once seen and left it is folded to two lines under
  // "Seen, still waiting" (the seen-cards picture B), and on the phone a tap on it opens its session's chat with the
  // whole card in it (#dk-ch). Fresh, it is whole on the Desk already (#dk). Its card's key.
  const openCall = async (project) => {
    // Out of a chat opened before (its Back, as the person leaves it), then the Desk.
    if (await page('(() => { const c = document.querySelector("#dk-chat"); return !!c && !c.hidden; })()')) await tapUntil('#pbar [data-act="pn-back"]', () => page('(() => { const c = document.querySelector("#dk-chat"); return !c || c.hidden ? 1 : null; })()'));
    await page('location.hash = "#/desk"; 1');
    await until(() => page('document.querySelector("#dk .dk-card") ? 1 : null'), 10000, 400);
    const key = await until(() => page(`(() => { const f = [...document.querySelectorAll('#dk .dk-fold')].find((e) => ((e.querySelector('.fd-p') || {}).textContent || '').includes(${JSON.stringify(project)})); return f ? f.dataset.dkCard : null; })()`), 4000, 400);
    if (!key) return null;
    await tapPage(`#dk .dk-fold[data-dk-card="${key}"] .fd`);
    await until(() => page(`(() => { const c = document.querySelector('#dk-chat'); return (c && !c.hidden && document.querySelector('#dk-ch .dk-card')) || document.querySelector('#dk [data-dk-card="${key}"]:not(.dk-fold)') ? 1 : null; })()`), 8000, 400);
    await sleep(600);
    return key;
  };
  async function tapUntil(selector, done, ms = 4000) {
    for (let i = 0; i < 3; i++) {
      await tapPage(selector);
      const v = await until(done, ms, 300);
      if (v) return v;
    }
    return null;
  }
  const typeText = (text) => { for (const word of text.split(' ').map((w, i) => (i ? ' ' : '') + w)) adb('shell', 'input', 'text', word.replace(/ /g, '%s').replace(/([,.;'"()&!?])/g, '\\$1')); };
  const keyboardUp = () => /mInputShown=true/.test(adb('shell', 'dumpsys', 'input_method'));

  // The resumed activity (Android 10 and later say topResumedActivity; Android 11's dump may carry only mResumedActivity).
  const resumed = () => { const d = adb('shell', 'dumpsys', 'activity', 'activities'); return (d.match(/topResumedActivity=.*?\/(\.\w+)/) || d.match(/mResumedActivity: .*?\/(\.\w+)/) || [])[1] || null; };

  // The launch (docs/PHONE.md, The launch), from the launcher; the app in the background to begin with.
  async function launchSection() {
    const inkLog = () => adb('logcat', '-d', '-s', 'RavenryInk');
    const msOf = (re, log) => { const m = re.exec(log); return m ? Number(m[1]) : null; };
    async function launch({ record = null, waitFor = /exit done|board ready/, ms: wait = 20000, during = null } = {}) {
      adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
      await sleep(800);
      adb('shell', 'input', 'swipe', '540', '2000', '540', '600', '300');
      await sleep(1500);
      const icon = await until(() => find((n) => n.text === 'Ravenry' && n.pkg !== APP), 10000, 800); // a busy emulator opens its app list late
      if (!icon) throw new Error('the launcher shows no Ravenry');
      adb('logcat', '-c');
      try { adb('shell', 'dumpsys', 'gfxinfo', APP, 'reset'); } catch { /* not running */ }
      if (record) { adb('emu', 'screenrecord', 'start', '--time-limit', '8', '--fps', '60', path.join(OUT, record)); await sleep(400); }
      const at = Date.now();
      tap(icon);
      if (during) await during();
      const log = await until(() => { const l = inkLog(); return waitFor.test(l) ? l : null; }, wait, 300) || inkLog();
      if (record) { await sleep(1500); try { adb('emu', 'screenrecord', 'stop'); } catch { /* done */ } await sleep(1500); }
      return { log, at };
    }
    const SHADER = API >= 33;
    const last = (log, n = 2) => log.trim().split('\n').slice(-n).map((l) => l.replace(/^.*RavenryInk: /, '')).join(' | ');
    // The bar's mark where the page draws it (screen px): its glyph centre, as InkLaunch.barMark.
    const barMark = async () => { const r = await rectOf('#pbar .pn-ttl svg'); const k = r.w / 100; return { x: r.x + k * (4.77 + 0.8954 * 50.5), y: r.y + k * (-2.10 + 0.8954 * 58.5) }; };
    // Warm: the app is in the background: no launch.
    const warm = await launch({ waitFor: /never/, ms: 2500 });
    const warmSplash = /SplashScreenView: Build/.test(adb('logcat', '-d', '-s', 'SplashScreenView'));
    check(!/cold start/.test(warm.log) && !warmSplash && resumed() === '.MainActivity', 'a warm start (the app in the background): no splash and no Ink, the board at once', `${warm.log.trim().split('\n').pop() || 'no Ink log'}; splash ${warmSplash}`);
    // Cold, recorded.
    adb('shell', 'am', 'force-stop', APP);
    const cold = await launch({ record: 'launch-cold.webm', waitFor: SHADER ? /shader ink: ended|exit done/ : /exit done/ });
    const gfx = adb('shell', 'dumpsys', 'gfxinfo', APP);
    const g2 = (re) => (re.exec(gfx) || [])[1];
    if (SHADER) {
      // Android 13 and later: the Mac's Ink as a shader over the board.
      const guard = /shader ink: first frames ([\d.]+) ms on the GPU, ([\d.]+) ms in all \(budget ([\d.]+) ms\): (\w+ ?\w*)/.exec(cold.log);
      check(/launch path: shader/.test(cold.log) && guard && guard[4] === 'fine', 'Android 13 and later: a cold start plays the Mac\'s Ink as a shader, its first frames within the GPU budget', guard ? `${guard[1]} ms a frame on the GPU, ${guard[2]} ms in all (budget ${guard[3]} ms)` : last(cold.log, 4));
      const ended = /shader ink: ended \((\w+)\) after (\d+) frames, (\d+) ms/.exec(cold.log);
      const lands = /shader ink lands at ([\d.]+),([\d.]+)/.exec(cold.log);
      const want = await barMark();
      check(ended && ended[1] === 'done' && Number(ended[2]) >= 60 && Number(ended[3]) >= 3400 && lands && Math.abs(lands[1] - want.x) < 2 && Math.abs(lands[2] - want.y) < 2, 'the Ink plays its 3.4 s and the mark lands on the top bar\'s mark, the board washed in from there', ended && lands ? `${ended[2]} frames in ${ended[3]} ms (board ready at ${msOf(/board ready at (\d+) ms/, cold.log)} ms); landed at ${Math.round(lands[1])},${Math.round(lands[2])} (the bar's mark at ${Math.round(want.x)},${Math.round(want.y)})` : last(cold.log, 4));
    } else {
      const splashGo = msOf(/splash let go at (\d+) ms/, cold.log);
      const splashEnd = msOf(/splash ended at (\d+) ms/, cold.log);
      if (API >= 31) {
        // The app lets the splash go once the Ink has played (800 ms); the system
        // then takes it down at the app's next frame (the hold under it draws the
        // same picture, so nothing shows the step).
        check(/AnimatableIconAnimateListener/.test(adb('logcat', '-d', '-s', 'SplashScreenView')) && splashGo !== null && splashGo <= 1000, 'a cold start from the launcher plays the Ink (the splash\'s animated icon) and the app lets the splash go within 1 s', `let go ${splashGo} ms after the process started, taken down by the system at ${splashEnd} ms`);
      } else {
        check(/launch path: today's \(api \d+\)/.test(cold.log) && splashEnd !== null && splashEnd <= 1500, 'Android 8 to 11: a cold start shows the window\'s still mark (no splash API), held by the app from its first frame', `held from ${splashEnd} ms after the process started`);
      }
      const exitM = /exit: (\d+) frames.*the mark at (\d+),(\d+) scale ([\d.]+) \(target ([\d.]+),([\d.]+) scale ([\d.]+)\)/.exec(cold.log);
      check(/launch path: today's/.test(cold.log) && exitM && Number(exitM[1]) >= 10 && Math.abs(exitM[2] - exitM[5]) < 2 && Math.abs(exitM[3] - exitM[6]) < 2, 'today\'s version: the mark flies to the top bar\'s mark and lands on it, the board revealed from there', exitM ? `${exitM[1]} frames in ${msOf(/exit done at (\d+)/, cold.log) - msOf(/exit from .* at (\d+) ms/, cold.log)} ms, landed at ${exitM[2]},${exitM[3]} (the bar's mark at ${Math.round(exitM[5])},${Math.round(exitM[6])})` : cold.log);
    }
    check(fs.existsSync(path.join(OUT, 'launch-cold.webm')), 'the cold start is recorded (launch-cold.webm, frames to compare with the approved strip)');
    console.log(`gfxinfo over the launch: ${g2(/Total frames rendered: (\d+)/)} frames, janky ${g2(/Janky frames: ([^\n]+)/)}, 50th ${g2(/50th percentile: (\d+ms)/)}, 90th ${g2(/90th percentile: (\d+ms)/)}, 99th ${g2(/99th percentile: (\d+ms)/)}, GPU 50th ${g2(/50th gpu percentile: (\d+ms)/)}, 90th ${g2(/90th gpu percentile: (\d+ms)/)}`);
    if (SHADER) {
      // Any touch ends it: a tap once the ink is drawing (its first frames timed), the board then as it is
      // (or, before it is there, the hold and the flight). Before the app's first frame the system's splash
      // window is on the screen, and a touch there never reaches the app.
      adb('shell', 'am', 'force-stop', APP);
      const touched = await launch({ waitFor: /exit done|the board as it is/, during: async () => { await until(() => /shader ink: first frames/.test(inkLog()), 6000, 100); adb('shell', 'input', 'tap', '540', '1500'); } });
      const tEnd = /shader ink: ended \(touch\) after (\d+) frames, (\d+) ms/.exec(touched.log);
      check(tEnd && Number(tEnd[2]) < 3000 && /exit done|the board as it is/.test(touched.log), 'a touch ends the Ink at once, and the board comes', tEnd ? `ended ${tEnd[2]} ms in (${tEnd[1]} frames); ${last(touched.log, 1)}` : last(touched.log, 3));
      await sleep(1500);
    }
    // The Mac slow to answer: the board stopped for 6 s.
    adb('shell', 'am', 'force-stop', APP);
    process.kill(info.pid, 'SIGSTOP');
    let holdWords = null;
    try {
      const p0 = launch({ waitFor: /hold words/, ms: 12000 });
      holdWords = await until(() => find((n) => /Reaching your Mac/.test(n.text)), 15000, 300);
      if (holdWords) shot('launch-hold-dark.png');
      await p0;
    } finally { setTimeout(() => process.kill(info.pid, 'SIGCONT'), 1500); }
    const held = await until(() => { const l = inkLog(); return (SHADER ? /shader ink: ended/ : /exit done/).test(l) ? l : null; }, 30000, 500) || inkLog();
    const wordsAt = msOf(/hold words at (\d+) ms/, held);
    if (SHADER) {
      const heldMs = msOf(/shader ink: held (\d+) ms/, held);
      check(holdWords && /holding for the board/.test(held) && wordsAt >= 2150 && heldMs > 0 && /shader ink: ended \(done\)/.test(held), 'the Mac slow to answer: the raven formed holds (its eye on), Reaching your Mac... from then (after 2.15 s), then the landing', `words at ${wordsAt} ms, board at ${msOf(/board ready at (\d+) ms/, held)} ms, held ${heldMs} ms`);
    } else {
      check(holdWords && wordsAt >= 1400 && /exit done/.test(held), 'the Mac slow to answer: the same drawing holds, Reaching your Mac... only after 1.4 s, then the same exit', `words at ${wordsAt} ms, board at ${msOf(/board ready at (\d+) ms/, held)} ms`);
    }
    // Animations off: the still mark, then the board at once.
    const scales = ['animator_duration_scale', 'transition_animation_scale', 'window_animation_scale'];
    for (const k of scales) adb('shell', 'settings', 'put', 'global', k, '0');
    adb('shell', 'am', 'force-stop', APP);
    let still;
    try { still = await launch({ waitFor: /board ready/ }); await sleep(1000); still.log = inkLog(); } finally { for (const k of scales) adb('shell', 'settings', 'put', 'global', k, '1'); }
    check(/animations off/.test(still.log) && /launch path: today's \(animations off\)/.test(still.log) && /board ready/.test(still.log) && !/exit:|shader ink/.test(still.log), 'with the phone\'s animations off: the still mark, then the board at once (no flight, no shader)', last(still.log));
    if (SHADER && !DEBUGGABLE) console.log('SKIP a GPU over the budget: a release build reads no test budget (ShaderInk reads ravenry_ink_budget in a debug build only)');
    if (SHADER && DEBUGGABLE) {
      // A GPU too slow for the shader (the debug build's budget at 0.5 ms): today's version plays in its place.
      adb('shell', 'settings', 'put', 'global', 'ravenry_ink_budget', '0.5');
      adb('shell', 'am', 'force-stop', APP);
      let slow;
      try { slow = await launch({ waitFor: /exit done/ }); } finally { adb('shell', 'settings', 'delete', 'global', 'ravenry_ink_budget'); }
      const exitS = /exit: (\d+) frames.*the mark at (\d+),(\d+) scale ([\d.]+) \(target ([\d.]+),([\d.]+) scale ([\d.]+)\)/.exec(slow.log);
      const gs = /shader ink: first frames ([\d.]+) ms on the GPU.*: too slow/.exec(slow.log);
      check(gs && /shader ink: ended \(slow\)/.test(slow.log) && /launch path: today's \(the shader too slow here\)/.test(slow.log) && /vector ink played/.test(slow.log) && exitS && Math.abs(exitS[2] - exitS[5]) < 2 && Math.abs(exitS[3] - exitS[6]) < 2, 'a GPU over the budget: the shader stops after its first frames and today\'s version plays (the vector Ink, the hold, the flight to the bar\'s mark)', gs && exitS ? `${gs[1]} ms a frame over a 0.5 ms budget; ended ${msOf(/shader ink: ended \(slow\) after \d+ frames, (\d+) ms/, slow.log)} ms in; flight landed at ${exitS[2]},${exitS[3]}` : last(slow.log, 4));
    }
    await until(() => page('document.querySelector("#bnav .pn-d") ? 1 : null'), 15000, 500);
  }

  // The launch never stays on "Reaching your Mac..." (2026-11-30, the
  // Android app on a phone: "sometimes when opening it stays stuck on
  // Reaching your mac. Killing and reopening loads properly"). The launch's
  // hold ended only when the board said where its top bar's mark is, and
  // only the home bars (Projects, the Desk) have one: a board that comes
  // back on Pages, a page, Search, a session's Trace or Live, Talk or a
  // proof never said it, so the hold stayed, its 12 s give-up said "Your Mac
  // didn't answer" over a board that answered, and Try again went back to
  // "Reaching your Mac..." for good. The board comes back on such a screen
  // when the activity is rebuilt (a light/dark switch while the app is in
  // the background) or when Android ended the process in the background
  // (the page saved with the activity); killing the app from the recents
  // starts on the home again, which is why that "fixed" it.
  async function stuckSection() {
    const inkLog = () => adb('logcat', '-d', '-s', 'RavenryInk');
    const front = () => adb('shell', 'am', 'start', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-f', '0x10200000', '-n', `${APP}/.MainActivity`);
    // The hold on the screen: its words (alpha or not, they are its own view) while it is there.
    const holdOn = () => screen().some((n) => n.pkg === APP && /Reaching your Mac|didn.t answer/.test(n.text || ''));
    const ended = /exit done|the board as it is/;
    async function watch(ms = 20000) {
      const at = Date.now();
      const l = await until(() => { const x = inkLog(); return ended.test(x) ? x : null; }, ms, 400);
      const s = Math.round((Date.now() - at) / 100) / 10;
      await sleep(800);
      return { ended: !!l, s, log: l || inkLog(), held: holdOn() };
    }
    const lastLines = (log, n = 3) => log.trim().split('\n').slice(-n).map((l) => l.replace(/^.*RavenryInk: /, '')).join(' | ');
    const barText = () => page('(document.querySelector("#pbar .pn-ttl") || {}).textContent || null');
    const go = async (hash, want) => {
      await page(`location.hash = ${JSON.stringify(hash)}; 1`);
      return until(async () => { const t = await barText(); return t && want.test(t) ? t : null; }, 15000, 400);
    };
    await until(() => page('document.querySelector("#bnav .pn-d, #pbar .pn-ttl svg") ? 1 : null'), 20000, 500);

    // 1. A light/dark switch while the app is in the background, on Pages
    // (its bar has no mark): the activity is rebuilt as it comes back.
    const onPages = await go('#/pages', /^Pages$/);
    adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
    await sleep(1200);
    adb('logcat', '-c');
    adb('shell', 'cmd', 'uimode', 'night', 'no');
    await sleep(1500);
    front();
    const w1 = await watch();
    shot('stuck-1-theme-switch-pages-light.png');
    const bar1 = await barText();
    check(onPages && w1.ended && w1.s < 8 && !w1.held && bar1 === 'Pages', 'a light/dark switch in the background on Pages (a bar with no mark): back in front, the launch ends on Pages, never "Reaching your Mac..." for good', `${w1.ended ? `ended ${w1.s} s after the app came back` : `still held after ${w1.s} s`}, the hold's words ${w1.held ? 'on the screen' : 'gone'}, the bar "${bar1}"; ${lastLines(w1.log)}`);
    adb('shell', 'cmd', 'uimode', 'night', 'yes');
    await sleep(2500);
    await go('#/desk', /Desk/);
    await sleep(1000);

    // 2. Android ends the process in the background with the board on
    // Talk; the app opened again restores that page (cold start).
    const onTalk = await go('#/desk/talk', /Talk/);
    const saved = await page('location.hash');
    adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
    await sleep(1500);
    const pid = adb('shell', 'pidof', APP).trim();
    // Ended as Android ends an app in the background: its process killed. A release build has no run-as, and am kill
    // spares it (its connection service): killed from adb's shell, root on this emulator (--apk, below).
    if (pid) {
      if (DEBUGGABLE) adb('shell', 'run-as', APP, 'kill', '-9', pid);
      else adb('shell', 'kill', '-9', pid);
    }
    await until(() => (adb('shell', 'pidof', APP).trim() !== pid ? 1 : null), 10000, 400);
    adb('logcat', '-c');
    front();
    const w2 = await watch(25000);
    shot('stuck-2-process-ended-talk.png');
    const bar2 = await barText();
    check(onTalk && w2.ended && w2.s < 10 && !w2.held && /Talk/.test(bar2 || ''), 'the process ended in the background on Talk (a bar with no mark): opened again on Talk, the launch ends, never "Reaching your Mac..." for good', `left on ${saved}; ${w2.ended ? `ended ${w2.s} s after the tap` : `still held after ${w2.s} s`}, the hold's words ${w2.held ? 'on the screen' : 'gone'}, the bar "${bar2}"; ${lastLines(w2.log)}`);

    // 3. The same board on Talk, the app killed from the recents (a
    // force-stop): it starts on the Desk's home, as the person saw.
    adb('shell', 'am', 'force-stop', APP);
    await sleep(1000);
    adb('logcat', '-c');
    front();
    const w3 = await watch(25000);
    const bar3 = await barText();
    check(w3.ended && !w3.held && /Desk|Ravenry/.test(bar3 || ''), 'killed from the recents and opened again: the board starts on its home and the launch ends (what made the stuck launch look fixed)', `${w3.ended ? `ended ${w3.s} s after the tap` : `still held after ${w3.s} s`}, the bar "${bar3}"`);
  }

  // The launch's 12 s watch (InkLaunch.kt arm(), overdue()): it ends once the
  // board has said it drew (ready, with its bar's mark or `mark: false`), so it
  // never trips over a board that is there; with no board it trips at 12 s
  // and says why, and the board comes once the Mac answers again.
  async function watchSection() {
    const inkLog = () => adb('logcat', '-d', '-s', 'RavenryInk');
    const front = () => adb('shell', 'am', 'start', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-f', '0x10200000', '-n', `${APP}/.MainActivity`);
    const holdWords = () => screen().filter((n) => n.pkg === APP && /Reaching your Mac|didn.t answer|Try again/.test(n.text || n.desc || '')).map((n) => n.text || n.desc);
    const tripped = /gave up at|held to \d+ ms/;
    const barText = () => page('(document.querySelector("#pbar .pn-ttl") || {}).textContent || null');
    const lastLines = (log, n = 4) => log.trim().split('\n').slice(-n).map((l) => l.replace(/^.*RavenryInk: /, '')).join(' | ');
    const go = async (hash, want) => {
      await page(`location.hash = ${JSON.stringify(hash)}; 1`);
      return until(async () => { const t = await barText(); return t && want.test(t) ? t : null; }, 15000, 400);
    };
    await until(() => page('document.querySelector("#bnav .pn-d, #pbar .pn-ttl svg") ? 1 : null'), 20000, 500);
    // A cold start that ends on the board; then on to 12 s and more after the hold began (the watch's time).
    async function quietAfter(label) {
      const ready = await until(() => { const l = inkLog(); return /board ready at \d+ ms/.test(l) ? l : null; }, 25000, 300) || inkLog();
      const begun = /cold start|warm start/.exec(ready);
      const readyAt = Number((/board ready at (\d+) ms/.exec(ready) || [])[1] || 0);
      // 12 s from the hold's start, and 2 s more: the watch would have tripped by then.
      await sleep(Math.max(0, 12000 + 2000 - readyAt));
      const log = inkLog();
      const words = holdWords();
      const ended = /watch ended at (\d+) ms: ([^\n]+)/.exec(log);
      return { begun: !!begun, readyAt, log, words, ended, tripped: tripped.test(log), label };
    }
    // 1. The home (its bar has a mark): a cold start from the launcher.
    adb('shell', 'am', 'force-stop', APP);
    await sleep(800);
    adb('logcat', '-c');
    front();
    const a = await quietAfter('home');
    check(a.readyAt > 0 && a.ended && /the board drew$/.test(a.ended[2]) && !a.tripped && a.words.length === 0, 'the watch ends once the board has drawn, its bar with the mark (the home): 14 s on, it never tripped and the hold is gone', `board ready at ${a.readyAt} ms; ${a.ended ? `watch ended at ${a.ended[1]} ms (${a.ended[2]})` : 'no watch ended'}; ${a.tripped ? 'TRIPPED' : 'never tripped'}; hold's words ${a.words.length ? JSON.stringify(a.words) : 'none'}; ${lastLines(a.log)}`);
    // 2. Talk (its bar has no mark): the process ended in the background there, the app opened again on it.
    const onTalk = await go('#/desk/talk', /Talk/);
    adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
    await sleep(1500);
    const pid = adb('shell', 'pidof', APP).trim();
    if (pid) { if (DEBUGGABLE) adb('shell', 'run-as', APP, 'kill', '-9', pid); else adb('shell', 'kill', '-9', pid); }
    await until(() => (adb('shell', 'pidof', APP).trim() !== pid ? 1 : null), 10000, 400);
    adb('logcat', '-c');
    front();
    const b = await quietAfter('talk');
    const bar = await barText();
    check(onTalk && b.readyAt > 0 && /its bar has no mark/.test(b.log) && b.ended && /no mark$/.test(b.ended[2]) && !b.tripped && b.words.length === 0 && /Talk/.test(bar || ''), 'the watch ends once the board has drawn with no mark (Talk, `mark: false`): 14 s on, it never tripped, the hold is gone and the board stays on Talk', `board ready at ${b.readyAt} ms; ${b.ended ? `watch ended at ${b.ended[1]} ms (${b.ended[2]})` : 'no watch ended'}; ${b.tripped ? 'TRIPPED' : 'never tripped'}; hold's words ${b.words.length ? JSON.stringify(b.words) : 'none'}; the bar "${bar}"`);
    await go('#/desk', /Desk/);
    // 3. No board: the Mac stopped. The watch trips at 12 s and says why (Try again); the Mac answering again brings the board.
    adb('shell', 'am', 'force-stop', APP);
    await sleep(800);
    adb('logcat', '-c');
    process.kill(info.pid, 'SIGSTOP');
    let trip = null; let shown = [];
    try {
      front();
      trip = await until(() => { const l = inkLog(); return tripped.test(l) ? l : null; }, 20000, 300);
      shown = await until(() => { const w = holdWords(); return w.some((x) => /Try again/.test(x)) ? w : null; }, 5000, 400) || holdWords();
      shot('watch-tripped.png');
    } finally { process.kill(info.pid, 'SIGCONT'); }
    const at = trip ? Number((/(?:gave up at|held to) (\d+) ms/.exec(trip) || [])[1]) : null;
    check(trip && at >= 12000 && at < 14500 && !/board ready/.test(trip) && shown.some((x) => /Try again/.test(x)), 'with no board (the Mac stopped) the watch trips 12 s after the hold began: why the Mac did not answer, with Try again', `${trip ? `${(/gave up at|held to/.exec(trip) || [''])[0]} ${at} ms` : 'never tripped'}; on the screen ${JSON.stringify(shown)}`);
    const back = await until(() => { const l = inkLog(); return /exit done|the board as it is/.test(l) ? l : null; }, 45000, 500) || inkLog();
    await sleep(1200);
    const left = holdWords();
    const bar3 = await barText();
    check(/board ready/.test(back) && /exit done|the board as it is/.test(back) && left.length === 0 && !!bar3, 'and it recovers: the Mac answering again, the board loads and the hold ends on it', `${lastLines(back, 3)}; hold's words ${left.length ? JSON.stringify(left) : 'none'}; the bar "${bar3}"`);
    shot('watch-recovered.png');
  }

  // The eye's glow in the hold, dark and light (2026-11-30: a navy disc past
  // the head on the dark window, a grey ring on the light one). With the
  // board stopped: the shader's hold, then a touch ends the shader and the
  // hold draws the mark itself (what a phone without the shader holds on).
  async function glowSection() {
    const inkLog = () => adb('logcat', '-d', '-s', 'RavenryInk');
    const front = () => adb('shell', 'am', 'start', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-f', '0x10200000', '-n', `${APP}/.MainActivity`);
    const COL = { dark: { win: [0x16, 0x16, 0x18], ink: [0xf2, 0xf2, 0xf4], eye: [0x0a, 0x84, 0xff] }, light: { win: [0xf1, 0xf0, 0xed], ink: [0x1d, 0x1d, 0x1f], eye: [0x2f, 0x6f, 0xeb] } };
    const raw = () => { const b = adbBin('exec-out', 'screencap'); const w = b.readUInt32LE(0), h = b.readUInt32LE(4); return { w, h, px: b.subarray(b.length - w * h * 4) }; };
    const png = (img, name) => {
      const { w, h, px } = img;
      const rows = Buffer.alloc((w * 3 + 1) * h);
      for (let y = 0; y < h; y++) { rows[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = y * (w * 3 + 1) + 1 + x * 3; rows[o] = px[i]; rows[o + 1] = px[i + 1]; rows[o + 2] = px[i + 2]; } }
      const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
      const crc = (buf) => { let c = 0xffffffff; for (const v of buf) c = crcT[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
      const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
      const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
      const f = path.join(OUT, name);
      fs.writeFileSync(f, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
      console.log('shot', f);
    };
    // The eye: the pixels of its colour (within 12 a channel) near where the mark puts it (centred on the screen,
    // InkLaunch.S dp a glyph unit, the eye at 65,32 of a glyph centred at 50.5,58.5), their centre and radius.
    const k = (Number((/(\d+)\s*$/.exec(dens) || [])[1]) / 160) * 1.55;
    const eyeOf = (img, eye) => {
      let n = 0, sx = 0, sy = 0;
      const ex = img.w / 2 + 14.5 * k, ey = img.h / 2 - 26.5 * k, box = 16 * k;
      for (let y = Math.max(0, Math.round(ey - box)); y < Math.min(img.h, ey + box); y++) for (let x = Math.max(0, Math.round(ex - box)); x < Math.min(img.w, ex + box); x++) { const i = (y * img.w + x) * 4; if (Math.abs(img.px[i] - eye[0]) <= 12 && Math.abs(img.px[i + 1] - eye[1]) <= 12 && Math.abs(img.px[i + 2] - eye[2]) <= 12) { n++; sx += x; sy += y; } }
      return n > 200 ? { x: sx / n, y: sy / n, r: Math.sqrt(n / Math.PI), n } : null;
    };
    // Up from the eye's centre, from its edge to past the glow's reach (2.3 times its radius): each pixel on the
    // window or on the ink (by its lightness), never darker than that colour; on the window no step between two
    // pixels over 12 (the three channels' sum): a disc's edge.
    const judge = (img, e, c) => {
      const lum = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
      const winLight = lum(c.win) > 128;
      const line = [];
      for (let d = Math.ceil(e.r + 4); d <= Math.ceil(e.r * 2.3 + 8); d++) { const x = Math.round(e.x), y = Math.round(e.y - d); const i = (y * img.w + x) * 4; const p = [img.px[i], img.px[i + 1], img.px[i + 2]]; line.push({ d, p, onWin: (lum(p) > 128) === winLight }); }
      let darker = 0, worst = null, step = 0, stepAt = null;
      for (let k = 0; k < line.length; k++) {
        const near = line.slice(Math.max(0, k - 3), k + 4);
        if (near.some((q) => q.onWin !== line[k].onWin)) continue; // an edge's anti-aliasing
        const under = line[k].onWin ? c.win : c.ink;
        const dk = Math.max(...under.map((v, j) => v - line[k].p[j]));
        if (dk > darker) { darker = dk; worst = line[k]; }
        if (line[k].onWin && k > 0 && line[k - 1].onWin && !near.slice(0, 3).some((q) => !q.onWin)) { const st = line[k].p.reduce((a, v, j) => a + Math.abs(v - line[k - 1].p[j]), 0); if (st > step) { step = st; stepAt = line[k]; } }
      }
      return { darker, worst, step, stepAt, onWin: line.filter((q) => q.onWin).length, onInk: line.filter((q) => !q.onWin).length };
    };
    for (const theme of ['dark', 'light']) {
      adb('shell', 'cmd', 'uimode', 'night', theme === 'dark' ? 'yes' : 'no');
      await sleep(2000);
      adb('shell', 'am', 'force-stop', APP);
      await sleep(800);
      adb('logcat', '-c');
      process.kill(info.pid, 'SIGSTOP');
      let best = null; let e = null; let path_ = '';
      try {
        front();
        const shader = await until(() => { const l = inkLog(); return /holding for the board/.test(l) ? 'shader' : /hold words/.test(l) ? 'today' : null; }, 20000, 200);
        await sleep(900);
        if (shader === 'shader') {
          png(raw(), `glow-shader-hold-${theme}.png`);
          // A touch ends the shader: the hold draws the mark itself, the eye breathing.
          for (let n = 0; n < 3 && !/today's hold|the board as it is/.test(inkLog()); n++) {
            adb('shell', 'input', 'tap', '540', '2000');
            await until(() => (/today's hold|the board as it is/.test(inkLog()) ? 1 : null), 3000, 150);
          }
          path_ = /today's hold/.test(inkLog()) ? 'the shader, then the hold after a touch' : 'the shader went on';
          await sleep(500);
        }
        if (shader !== 'shader') path_ = shader || 'none';
        // Through a breath (1.8 s): the frame where the eye is at its full colour (the most of its pixels).
        const full = Math.PI * (6.5 * k) ** 2 * 0.97;
        for (let n = 0; n < 6 && !(e && e.n >= full); n++) { const img = raw(); const f = eyeOf(img, COL[theme].eye); if (f && (!e || f.n > e.n)) { e = f; best = img; } await sleep(150); }
      } finally { process.kill(info.pid, 'SIGCONT'); }
      if (best) png(best, `glow-hold-${theme}.png`);
      const j = best && e ? judge(best, e, COL[theme]) : null;
      check(j && j.darker <= 3 && j.onWin >= 8 && j.onInk >= 4, `${theme}: the eye's glow in the hold is light, never darker than the window or the ink under it`, j ? `up from the eye (${Math.round(e.x)},${Math.round(e.y)}, r ${e.r.toFixed(1)} px; ${j.onInk} px on the ink, ${j.onWin} on the window): at most ${j.darker} darker${j.worst ? ` (${j.worst.p.join(',')} at ${j.worst.d} px, on the ${j.worst.onWin ? 'window' : 'ink'})` : ''}; ${path_}` : `no eye found (${path_})`);
      check(j && j.step <= 12, `${theme}: and it fades on the window, no disc's edge`, j ? `the largest step between two pixels on the window ${j.step}${j.stepAt ? ` (to ${j.stepAt.p.join(',')} at ${j.stepAt.d} px)` : ''}` : 'no eye found');
      await until(() => (/exit done|the board as it is/.test(inkLog()) ? 1 : null), 45000, 500);
      await sleep(1000);
    }
    adb('shell', 'cmd', 'uimode', 'night', 'yes');
    await sleep(1500);
  }

  // The launch's first frame, and coming back to a board that must load again (2026-11-30, the Android app on a
  // folding phone, 0.1.112: "Opening the mobile app stays on a black screen for around 5 seconds before showing
  // the app", from the connection's notification: the activity was there, but Android had ended the board's
  // renderer in the background, so the WebView came back with no page and nothing over it). Each start recorded
  // (the emulator's own screenrecord, 60 fps), every frame from the tap judged: L the launcher (or its
  // animation), . the window's colour alone (or black), R something drawn on it (the raven, its words), A the
  // board coming in over it, B the board settled (no frame changing after it). A frame every 250 ms for 8 s in a contact sheet each.
  const W = 108, H = 240;
  const WIN = { dark: 0.2126 * 0x16 + 0.7152 * 0x16 + 0.0722 * 0x18, light: 0.2126 * 0xf1 + 0.7152 * 0xf0 + 0.0722 * 0xed };
  // The recording's frames, 60 a second, grey and small (108 x 240).
  const framesOf = (vid) => {
    const buf = execFileSync('ffmpeg', ['-v', 'error', '-i', vid, '-vf', `fps=60,scale=${W}:${H},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
    const out = [];
    for (let o = 0; o + W * H <= buf.length; o += W * H) out.push(buf.subarray(o, o + W * H));
    return out;
  };
  const fdiff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 3) s += Math.abs(a[i] - b[i]); return s / (a.length / 3); };
  // The app's window over the whole screen: its four corners (under the status bar, over the nav bar) one colour, the window's or black.
  const plain = (f, win) => { for (const c of [win, 0]) { let ok = true; for (const [x0, y0] of [[2, 12], [96, 12], [2, 218], [96, 218]]) for (let y = y0; y < y0 + 8 && ok; y++) for (let x = x0; x < x0 + 10; x++) if (Math.abs(f[y * W + x] - c) > 14) { ok = false; break; } if (ok) return c; } return null; };
  // Something drawn where the raven is (the middle of the screen): more than that colour.
  const drawn = (f, c) => { let n = 0; for (let y = 80; y < 160; y++) for (let x = 24; x < 84; x++) if (Math.abs(f[y * W + x] - c) > 40) n++; return n >= 25; };
  const msOf60 = (i) => Math.round((i * 1000) / 60);
  // Record a start: `go` taps or starts the app; the frames judged from the first that moves off the screen before.
  async function filmed(name, theme, go, { keepLog = false } = {}) {
    if (!keepLog) adb('logcat', '-c');
    const vid = path.join(OUT, `${name}.webm`);
    try { fs.rmSync(vid); } catch { /* none */ }
    adb('emu', 'screenrecord', 'start', '--time-limit', '14', '--fps', '60', vid);
    await sleep(1500);
    await go();
    await sleep(12000);
    try { adb('emu', 'screenrecord', 'stop'); } catch { /* done */ }
    await until(() => { try { return fs.statSync(vid).size > 0 && execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', vid], { encoding: 'utf8' }).trim() ? 1 : null; } catch { return null; } }, 10000, 500);
    await sleep(800);
    const log = adb('logcat', '-d', '-v', 'time', '-s', 'RavenryInk', 'Ravenry', 'ActivityTaskManager');
    const f = framesOf(vid);
    const win = WIN[theme];
    // The tap: the first frame that moves well off the screen before (the launch's animation; not a ripple or a blink).
    let tapI = 1; while (tapI < f.length && fdiff(f[tapI], f[0]) < 4) tapI++;
    const last = f[f.length - 1];
    // The board: the film's last picture when it is not the hold (one colour at its corners), and from where the film stays on it.
    let settled = f.length;
    if (plain(last, win) === null) { settled = f.length - 1; while (settled > tapI && fdiff(f[settled - 1], last) < 2.5) settled--; }
    // After the first thing drawn, a frame not one colour at its corners is the app's (A: the board washing in), no longer the launcher.
    // The app's window: one colour at the corners and its middle no longer the launcher's (a dark app list is
    // near the dark window's colour at its corners, with icons in its middle). Before it, the launcher (or its animation).
    const mid = (a, b) => { let d = 0, n = 0; for (let y = 80; y < 160; y += 2) for (let x = 24; x < 84; x += 2) { d += Math.abs(a[y * W + x] - b[y * W + x]); n++; } return d / n; };
    let up = false, seen = false;
    const kindOf = (i) => {
      if (i >= settled) return 'B';
      const c = plain(f[i], win);
      if (!up && c !== null && mid(f[i], f[0]) > 6) up = true;
      const k = !up ? 'L' : c === null ? (seen ? 'A' : 'L') : drawn(f[i], c) ? 'R' : '.';
      if (k === 'R') seen = true;
      return k;
    };
    const kinds = []; for (let i = tapI; i < f.length; i++) kinds.push(kindOf(i));
    // The first frame with something drawn once the app's window covers the screen: after its first frame of the
    // window's colour alone when there is one (a cold start's splash; the launch's zoom from a dark app list can read
    // as drawn on for a frame or two before it).
    const blank0 = kinds.indexOf('.');
    const from = blank0 >= 0 && (kinds.indexOf('B') < 0 || blank0 < kinds.indexOf('B')) ? blank0 : 0;
    const first = kinds.findIndex((k, i) => i >= from && (k === 'R' || k === 'B'));
    // The longest run of frames with nothing but the window's colour (or black) on the whole screen.
    let blank = 0, run = 0; for (const k of kinds) { run = k === '.' ? run + 1 : 0; blank = Math.max(blank, run); }
    let strip = ''; for (let i = 0; i < Math.min(kinds.length, 12 * 60); i += 15) strip += kinds[i];
    const sheet = path.join(OUT, `${name}.png`);
    try { execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', (tapI / 60).toFixed(3), '-i', vid, '-t', '8', '-vf', 'fps=4,scale=180:-1,tile=8x4:padding=4', '-frames:v', '1', sheet]); } catch { /* said below */ }
    const lines = log.split('\n').filter((l) => /RavenryInk|Ravenry +\(|Ravenry\(|Displayed dev\.ravenry/.test(l)).map((l) => l.replace(/^\d+-\d+ (\S+) \w\/(\w+)\(\s*\d+\): /, '$1 $2: '));
    // A film that did not start well before the tap (a busy emulator starts its recording late), or a broken one, is no measure.
    const valid = tapI >= 20 && f.length - tapI >= 6 * 60;
    const r = { name, valid, firstMs: first < 0 ? null : msOf60(first), boardMs: settled >= f.length ? null : msOf60(settled - tapI), blankMs: msOf60(blank), sawHold: kinds.slice(0, Math.max(0, settled - tapI)).includes('R'), strip, log: lines };
    if (!valid) console.log(`${name}: no measure (the tap ${tapI} frames into a film of ${f.length})`);
    console.log(`${name}: something drawn ${r.firstMs} ms after the tap, the board settled at ${r.boardMs} ms, the longest blank ${r.blankMs} ms; every 250 ms ${strip}`);
    for (const l of lines) console.log(`    ${l}`);
    return r;
  }
  const toFront = () => adb('shell', 'am', 'start', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-f', '0x10200000', '-n', `${APP}/.MainActivity`);
  const killPid = (pid) => { if (DEBUGGABLE && pid === adb('shell', 'pidof', APP).trim()) adb('shell', 'run-as', APP, 'kill', '-9', pid); else adb('shell', 'kill', '-9', pid); };

  // The launch's first frame: each kind of start from the launcher's icon. Kinds: a first start after an install
  // over the app (Android empties its code cache, the GPU's shaders with it, as after an update), a force-stop
  // (killed from the recents), the process ended in the background (as Android ends it) and a warm start (in the
  // background). The first frame with more than the window's colour within 1 s of the tap.
  // The board's own alerts drop down over the top of the screen as heads-up notifications, which a film would read as drawn: off while filming.
  const headsUp = (on) => adb('shell', 'settings', 'put', 'global', 'heads_up_notifications_enabled', on ? '1' : '0');
  async function firstFrameSection(kinds = ['install', 'force-stop', 'killed', 'warm'], themes = ['dark', 'light']) {
    headsUp(false);
    try { return await firstFrames(kinds, themes); } finally { headsUp(true); }
  }
  async function firstFrames(kinds, themes) {
    const out = [];
    for (const theme of themes) {
      adb('shell', 'cmd', 'uimode', 'night', theme === 'dark' ? 'yes' : 'no');
      await sleep(2000);
      for (const kind of kinds) for (let attempt = 0; attempt < 2; attempt++) {
        // The app in front, on its home, settled; then into the background (or ended) as the kind says.
        toFront();
        await sleep(6000);
        adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
        await sleep(1200);
        if (kind === 'force-stop') adb('shell', 'am', 'force-stop', APP);
        if (kind === 'install') adb('install', '-r', APK);
        if (kind === 'killed') {
          const pid = adb('shell', 'pidof', APP).trim();
          if (pid) killPid(pid);
          await until(() => (adb('shell', 'pidof', APP).trim() !== pid ? 1 : null), 10000, 300);
        }
        await sleep(1500);
        adb('shell', 'input', 'swipe', '540', '2000', '540', '600', '300');
        await sleep(2500);
        const icon = await until(() => find((n) => n.text === 'Ravenry' && n.pkg !== APP), 10000, 800); // a busy emulator opens its app list late
        if (!icon) throw new Error('the launcher shows no Ravenry');
        await sleep(800);
        const r = await filmed(`first-frame-${theme}-${kind}`, theme, () => tap(icon));
        // Over 1 s once is taken again (the emulator's own launch animation alone has taken 750 ms on a busy host): over it twice fails.
        if ((!r.valid || r.firstMs === null || r.firstMs > 1000) && attempt === 0) { console.log(`${theme}, ${kind}: again`); continue; }
        out.push({ kind, theme, ...r });
        const what = { install: 'the first start after an install over the app (the GPU\'s shaders gone, as after an update)', killed: 'a cold start after the process ended in the background', 'force-stop': 'a cold start after a force-stop', warm: 'a warm start (the app in the background)' }[kind];
        check(r.valid && r.firstMs !== null && r.firstMs <= 1000, `${theme}, ${what}: the first frame with more than the window's colour within 1 s of the tap`, `${r.firstMs} ms, the board settled at ${r.boardMs} ms; every 250 ms ${r.strip}`);
        break;
      }
    }
    adb('shell', 'cmd', 'uimode', 'night', 'yes');
    await sleep(1500);
    fs.writeFileSync(path.join(OUT, 'first-frame.json'), JSON.stringify(out, null, 2));
    return out;
  }

  // Back to the board after Android ended its renderer in the background (the WebView's sandboxed process: the
  // app's own process lives on, so it is a hot start, as from the connection's notification): never a blank
  // window; the launch's hold (the raven, its words if it takes long) from the first frames, then the board.
  async function rendererSection(themes = ['dark', 'light']) {
    headsUp(false);
    try { return await rendererGone(themes); } finally { headsUp(true); }
  }
  async function rendererGone(themes) {
    // The renderers of this app: the WebView's sandboxed processes running for its uid (Android's "u0a192i6": the app's u0a192, isolated).
    const renderers = () => {
      let app = ''; try { app = adb('shell', 'pidof', APP).trim(); } catch { /* not running */ }
      const user = app ? adb('shell', 'ps', '-o', 'USER=', '-p', app).trim().replace('_', '') : '';
      if (!user) return [];
      const d = adb('shell', 'dumpsys', 'activity', 'processes');
      return [...new Set([...d.matchAll(new RegExp(`ProcessRecord\\{\\w+ (\\d+):[^/}]*sandboxed_process[^/}]*/${user}i\\d+\\}`, 'g'))].map((m) => m[1]))];
    };
    const out = [];
    for (const theme of themes) {
      adb('shell', 'cmd', 'uimode', 'night', theme === 'dark' ? 'yes' : 'no');
      await sleep(2000);
      // running: the app's process runs on while its renderer ends (it hears of it at once, in the background);
      // frozen: Android's freezer holds the app's process meanwhile (a phone's, for an app in the background), so it hears of it only as it comes back.
      for (const how of ['running', 'frozen']) for (let attempt = 0; attempt < 2; attempt++) {
        toFront();
        await sleep(7000);
        adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
        await sleep(1500);
        const app = adb('shell', 'pidof', APP).trim();
        adb('logcat', '-c');
        if (how === 'frozen') { adb('shell', 'am', 'freeze', '--sticky', APP); await sleep(500); }
        const gone = renderers();
        // Android's freezer may end a frozen app outright (binder calls to it while frozen): no renderer of a live app to end, so again.
        if (!gone.length && attempt === 0) { try { adb('shell', 'am', 'unfreeze', '--sticky', APP); } catch { /* gone */ } continue; }
        for (const pid of gone) killPid(pid);
        await sleep(2500);
        const left = renderers().filter((p) => gone.includes(p));
        // Back as the connection's notification brings it (its PendingIntent: the activity, no flags of its own).
        const r = await filmed(`renderer-gone-${theme}-${how}`, theme, async () => { adb('shell', `${how === 'frozen' ? `am unfreeze --sticky ${APP}; ` : ''}am start -n ${APP}/.MainActivity`); }, { keepLog: true });
        if (!r.valid && attempt === 0) continue;
        let same = false; try { same = adb('shell', 'pidof', APP).trim() === app; } catch { /* gone */ }
        const ready = r.log.some((l) => /board ready|exit done|the board as it is/.test(l));
        out.push({ theme, how, ...r });
        check(gone.length > 0 && left.length === 0 && same, `${theme}, ${how}: the board's renderer ended in the background, the app's process alive`, `renderer ${gone.join(',') || 'not found'} ended, the app ${app} ${same ? 'the same' : 'not the same'} after`);
        check(r.valid && r.blankMs <= 500 && r.sawHold && ready, `${theme}, ${how}: back from the notification, no blank window over 0.5 s, the launch's hold, then the board`, `the longest blank ${r.blankMs} ms, the hold ${r.sawHold ? 'seen' : 'never seen'}, something drawn ${r.firstMs} ms after, the board settled at ${r.boardMs} ms; every 250 ms ${r.strip}`);
        break;
      }
    }
    adb('shell', 'cmd', 'uimode', 'night', 'yes');
    await sleep(1500);
    fs.writeFileSync(path.join(OUT, 'renderer-gone.json'), JSON.stringify(out, null, 2));
    return out;
  }

  // Back from the background with the board's page frozen meanwhile (2026-11-30, the Android app: "seems to catch up
  // every status changes because it keeps changing what's displayed"). The app in the background, its WebView's
  // renderer stopped as a phone's freezer holds it, while the hub's state changes every tick; then let go and the app
  // brought back. What the page was handed meanwhile (the shell's channel, heard beside the board's own listener):
  // the shell posts no state while the app is in the background and the newest as it comes back, so the page gets
  // no state held back (each was drawn in turn before), never a run of states at once.
  async function resumeSection() {
    const renderers = () => {
      let app = ''; try { app = adb('shell', 'pidof', APP).trim(); } catch { /* not running */ }
      const user = app ? adb('shell', 'ps', '-o', 'USER=', '-p', app).trim().replace('_', '') : '';
      if (!user) return [];
      const d = adb('shell', 'dumpsys', 'activity', 'processes');
      return [...new Set([...d.matchAll(new RegExp(`ProcessRecord\\{\\w+ (\\d+):[^/}]*sandboxed_process[^/}]*/${user}i\\d+\\}`, 'g'))].map((m) => m[1]))];
    };
    toFront();
    await sleep(6000);
    const hooked = await page(`(() => { window.__rs = []; window.__dr = []; ravenryShell.addEventListener('message', (e) => { try { const m = JSON.parse(typeof e.data === 'string' ? e.data : ''); if (m.event === 'hub' && m.name === 'state') window.__rs.push({ t: Date.now(), g: Date.parse(m.data.generatedAt) }); } catch { /* not one */ } }); new MutationObserver(() => window.__dr.push(Date.now())).observe(document.getElementById('mc'), { childList: true, subtree: true, characterData: true }); return true; })()`);
    await sleep(5000);
    const before = JSON.parse(await page('JSON.stringify(window.__rs)') || '[]');
    check(hooked && before.length >= 2, 'in front: the page is handed each state as it comes', `${before.length} states in 5 s`);
    adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
    await sleep(1500);
    const stopped = renderers();
    for (const pid of stopped) adb('shell', 'kill', '-STOP', pid);
    const away = 30000;
    const t0 = Date.now();
    const st0 = await (await fetch(`${HUB}/api/state`)).json();
    await sleep(away);
    const st1 = await (await fetch(`${HUB}/api/state`)).json();
    for (const pid of stopped) adb('shell', 'kill', '-CONT', pid);
    toFront();
    await sleep(5000);
    shot('resume-back-dark.png');
    const rs = JSON.parse(await page('JSON.stringify(window.__rs)') || '[]').filter((x) => x.t > t0);
    const dr = JSON.parse(await page('JSON.stringify(window.__dr)') || '[]').filter((x) => x > t0);
    const first = rs.length ? rs[0].t : 0;
    const held = rs.filter((x) => x.t - x.g > 10000);
    const firstDraws = dr.filter((x) => x - first < 3000).length;
    console.log(`MEASURE  back after ${away / 1000} s with the renderer stopped: the hub's state changed (${st0.generatedAt} to ${st1.generatedAt}); the page was handed ${rs.length} states since, ${held.length} of them held back over 10 s, the first ${rs.length ? Math.round((rs[0].t - rs[0].g) / 100) / 10 : '-'} s old; ${firstDraws} draws in its first 3 s`);
    check(stopped.length > 0 && st1.generatedAt !== st0.generatedAt, 'the board\'s renderer stopped in the background while the hub\'s state changed', `renderers ${stopped.join(',') || 'not found'}`);
    check(rs.length >= 1 && held.length === 0 && rs[0].t - rs[0].g < 5000, 'back in front: the page is handed the newest state, none held back while it was away', JSON.stringify(rs.slice(0, 6).map((x) => Math.round((x.t - x.g) / 100) / 10)));
    // Then each new one as it comes (one a tick, 2 s; the next tick may follow the held one closely), never a run of
    // them handed over at once: no three in a second (a page frozen 30 s was handed about 15 at once).
    const gaps = rs.slice(1).map((x, i) => x.t - rs[i].t);
    const run = rs.some((x, i) => i >= 2 && x.t - rs[i - 2].t < 1000);
    check(rs.length >= 1 && !run, 'back in front: the newest state, then each new one as it comes, never a run of states at once', `${rs.length} states, gaps ${JSON.stringify(gaps)} ms`);
  }

  // Where the app opens (docs/NAVIGATION.md): the Desk, its home, at the first open and at a cold start; a project
  // opened from All N tells the hub (NAV-009's openOn: opened, on the phone), which the Mac's next window opens on.
  async function openOnSection() {
    const openOn = async () => ((await (await fetch(`${HUB}/api/state`)).json()).openOn || null);
    const onDesk = () => page('location.hash.replace(/^#\\/desk$/, "") === "" && document.querySelector("#dk .dk-pjs, #dk .dk-card") ? 1 : null');
    // As the launcher's icon does: MAIN and LAUNCHER, a new task reset if needed (the running one comes to the front).
    const front = () => adb('shell', 'am', 'start', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-f', '0x10200000', '-n', `${APP}/.MainActivity`);
    check(await until(onDesk, 15000, 500), 'Android, the first open after pairing: the Desk', await page('location.hash'));
    await toAllN();
    const ids = JSON.parse(await page('JSON.stringify([...document.querySelectorAll("#pchips .pchip[data-id]")].map((e) => e.dataset.id))') || '[]');
    const [a, b] = ids;
    await tapUntil(`#pchips .pchip[data-id="${a}"]`, async () => ((await pageOf()) === a ? 1 : null));
    const o1 = await until(async () => { const o = await openOn(); return o && o.projectId === a ? o : null; }, 10000, 500);
    check(o1 && o1.why === 'opened' && o1.device === 'phone', `a project opened from All N (${a}) tells the hub: opened, on the phone`, JSON.stringify(o1));
    shot('openon-tapped-dark.png');
    const openOnMac = (id) => fetch(`${HUB}/api/opened`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ projectId: id, device: 'mac' }) });
    // Opened on the Mac; the app back after 5 s: it stays on the page it showed.
    await openOnMac(b);
    adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
    await sleep(5000);
    front();
    await sleep(4000);
    const c2 = await pageOf();
    check(c2 === a, `back in front after 5 s, ${b} opened on the Mac meanwhile: it stays on ${a}'s page`, String(c2));
    // A cold start: the Desk, whatever the Mac opened last.
    adb('shell', 'am', 'force-stop', APP);
    await sleep(1000);
    front();
    check(await until(onDesk, 30000, 700), 'a cold start: the Desk', await page('location.hash'));
  }

  // The board's Attach (PHONE-038): Android's own document picker, files into the project's .inbox.
  async function attachSection() {
    const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
    const state = await (await fetch(`${HUB}/api/state`)).json();
    const proj = (state.projects || []).find((p) => p.folder === info.wide.folder);
    if (!proj) throw new Error(`no project holds ${info.wide.folder}`);
    const inbox = path.join(info.wide.folder, '.inbox');
    const inboxNow = () => (fs.existsSync(inbox) ? fs.readdirSync(inbox).filter((f) => !f.startsWith('.')).sort() : []);
    // A document and a photo on the phone, as a person's Downloads holds them.
    const doc = Buffer.concat([Buffer.from('%PDF-1.4\n% Ravenry attach check\n'), crypto.randomBytes(300 * 1024)]);
    const photo = adbBin('exec-out', 'screencap', '-p');
    const files = { 'site-notes.pdf': doc, 'garden-photo.png': photo };
    const src = path.join(OUT, 'attach-src');
    fs.mkdirSync(src, { recursive: true });
    for (const [n, b] of Object.entries(files)) { fs.writeFileSync(path.join(src, n), b); adb('push', path.join(src, n), `/sdcard/Download/${n}`); }
    adb('shell', 'content', 'call', '--uri', 'content://media', '--method', 'scan_volume', '--arg', 'external_primary');
    // A chip is the saved path; "Saving <name>..." while it goes (fileChip).
    // What was picked, over the chat's box (the attach picture A): each file's name, "Saving " while it goes.
    const chips = () => page('JSON.stringify([...document.querySelectorAll("#dk-ch-picks .ch-pk")].map((e) => (e.classList.contains("saving") ? "Saving " : "") + ((e.querySelector(".nm") || {}).textContent || (e.querySelector("img") || {}).alt || "")))').then((v) => JSON.parse(v || '[]'));
    const settled = (c) => !c.some((t) => t.startsWith('Saving '));
    const picker = () => find((n) => /documentsui/.test(n.pkg));
    const named = (re, nodes) => nodes.find((n) => re.test(n.text) && /documentsui/.test(n.pkg)) || null;
    // A root of the picker (its drawer: Recent, Images, Downloads...). The
    // drawer can be slow to show in uiautomator's dump: asked again until it is.
    async function toRoot(word) {
      const inDrawer = () => (find('Open from') ? find((n) => n.text === word && /documentsui/.test(n.pkg) && n.x < 700) : null);
      let r = null;
      for (let i = 0; i < 4 && !r; i++) {
        const roots = await until(() => find((n) => n.desc === 'Show roots'), 8000, 500);
        if (roots && !find('Open from')) tap(roots);
        r = await until(inDrawer, 5000, 700);
      }
      if (!r) throw new Error(`the picker shows no ${word}: ${screen().map((x) => x.text || x.desc).filter(Boolean).join(' | ')}`);
      tap(r);
      await sleep(1500);
    }
    // The phone's own menu comes first (its photos, the camera, its files: MainActivity's FileChooser); Files
    // opens Android's document picker as before.
    let menu = null;
    async function openPicker(selector) {
      await tapPage(selector);
      const first = await until(() => picker() || find((n) => n.text === 'Files' && !/documentsui/.test(n.pkg)), 10000, 400);
      if (first && !/documentsui/.test(first.pkg)) {
        if (!menu) { menu = screen().filter((n) => n.text && n.pkg === first.pkg).map((n) => n.text); shot('attach-menu.png'); }
        tap(first);
      }
      const up = await until(picker, 10000, 400);
      return !!up;
    }

    // The project's session's chat (its Live screen's Chat), where words and files go to it (docs/NAVIGATION.md).
    const wideSf = ((proj.sessions || []).find((x) => x.surfaceId && x.surfaceId.endsWith(WIDE)) || (proj.sessions || [])[0] || {}).surfaceId;
    await page(`location.hash = "#/desk/live/" + encodeURIComponent(${JSON.stringify(`${proj.id}/${wideSf}`)}); 1`);
    await tapUntil('#pbar [data-dk="chat"]', () => page('document.querySelector("#dk-ch-foot label.ch-attach") ? 1 : null'), 10000);
    await sleep(800);
    const before = inboxNow();
    // 1. A document and a photo together (the picker's own multiple select).
    const shown = await openPicker('#dk-ch-foot label.ch-attach');
    check(!!menu && ['Media', 'Camera', 'Files'].every((w) => menu.includes(w)), 'Attach opens the phone\'s own menu: its photos (Media), the camera and its files', JSON.stringify(menu));
    check(shown, 'the photo button in the session\'s chat opens Android\'s document picker (Files in the menu)', shown ? picker().pkg : 'no picker');
    if (!shown) { shot('attach-no-picker.png'); return; }
    shot('attach-picker.png');
    await toRoot('Downloads');
    const a = await until(() => { const sc = screen(); return named(/^garden-photo\.png$/, sc) && named(/^site-notes\.pdf$/, sc); }, 15000, 700);
    if (!a) throw new Error(`Downloads shows no site-notes.pdf and garden-photo.png: ${screen().map((x) => x.text || x.desc).filter(Boolean).join(' | ')}`);
    adb('shell', 'input', 'swipe', String(a.x), String(a.y), String(a.x), String(a.y), '900');
    await sleep(800);
    const b = await until(() => named(/^garden-photo\.png$/, screen()), 5000, 400);
    tap(b);
    await sleep(600);
    const sel = await until(() => find((n) => /^select$/i.test(n.text) || /^select$/i.test(n.desc)), 5000, 400);
    shot('attach-picker-two.png');
    tap(sel);
    const back = await until(async () => { const c = await chips(); return c.length >= 2 && settled(c) ? c : null; }, 30000, 500);
    const got = inboxNow().filter((f) => !before.includes(f));
    const same = (n) => fs.existsSync(path.join(inbox, n)) && sha(fs.readFileSync(path.join(inbox, n))) === sha(files[n]);
    check(back && back.some((t) => /site-notes\.pdf$/.test(t)) && back.some((t) => /garden-photo\.png$/.test(t)), 'the two files show over the chat\'s box, as on the Mac', JSON.stringify(back));
    check(got.length === 2 && same('site-notes.pdf') && same('garden-photo.png'), 'both land in the project\'s .inbox on the hub, byte for byte (sha256)', `${got.join(', ')}: ${got.map((n) => `${n} ${files[n] ? sha(fs.readFileSync(path.join(inbox, n))).slice(0, 12) + (same(n) ? ' =' : ' !=') : '?'}`).join('; ')}`);
    await sleep(600);
    shot('attach-card-dark.png');

    // 2. Cancel: the picker opened and closed with Back changes nothing.
    const c0 = await chips(); const i0 = inboxNow();
    const shown2 = await openPicker('#dk-ch-foot label.ch-attach');
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
    const gone = await until(() => (!picker() ? 1 : null), 8000, 400);
    await sleep(1500);
    const c1 = await chips(); const i1 = inboxNow();
    check(shown2 && gone && JSON.stringify(c0) === JSON.stringify(c1) && JSON.stringify(i0) === JSON.stringify(i1), 'a cancelled picker changes nothing: the same chips, nothing new in the .inbox', `${c1.length} chips, ${i1.length} files`);

    // 3. After a cancel, Attach still opens; one photo by itself (a single tap picks it).
    const shown3 = await openPicker('#dk-ch-foot label.ch-attach');
    if (shown3) {
      await toRoot('Downloads');
      const ph = await until(() => named(/^garden-photo\.png$/, screen()), 10000, 500);
      if (ph) tap(ph);
    }
    const one = await until(async () => { const c = await chips(); return c.length >= 3 && settled(c) ? c : null; }, 30000, 500);
    const got3 = inboxNow().filter((f) => !i1.includes(f));
    check(shown3 && one && got3.length === 1 && sha(fs.readFileSync(path.join(inbox, got3[0]))) === sha(photo), 'after a cancel Attach opens again: the photo picked by itself lands too (garden-photo-2.png, as the Mac names a second copy), byte for byte, as a third chip', `${got3.join(', ')}; ${one ? one.length : 0} chips`);

    // --attach-mb N[,M]: a file of N MB through the same box, timed: up to the hub's 64 MB it lands byte
    // for byte (sent to the shell in parts, src/board.ts); over it the box says so and nothing is sent.
    for (const MB of String(opt('--attach-mb', '')).split(',').filter(Boolean).map(Number)) {
      const big = crypto.randomBytes(MB * 1024 * 1024);
      const name = `big-${MB}mb.bin`;
      fs.writeFileSync(path.join(src, name), big);
      adb('push', path.join(src, name), `/sdcard/Download/${name}`);
      adb('shell', 'content', 'call', '--uri', 'content://media', '--method', 'scan_volume', '--arg', 'external_primary');
      const i5 = inboxNow(); const c5 = await chips();
      adb('logcat', '-c');
      let picked5 = false;
      if (await openPicker('#dk-ch-foot label.ch-attach')) {
        await toRoot('Downloads');
        const d = await until(() => named(new RegExp(`^${name.replace('.', '\\.')}$`), screen()), 10000, 500);
        if (d) { tap(d); picked5 = true; }
      }
      const at = Date.now();
      let said = '';
      const end = await until(async () => {
        const c = await chips();
        const t = await page('((window.__notices || []).filter((n) => n.kind === "error").pop() || {}).text || ""');
        if (t && /Could not save/.test(t)) said = t;
        return c.some((x) => x.includes(name) && !x.startsWith('Saving ')) || said ? c : null;
      }, 240000, 1000);
      const secs = Math.round((Date.now() - at) / 100) / 10;
      const got5 = inboxNow().filter((f) => !i5.includes(f));
      const log = adb('logcat', '-d');
      const reachBar = await page('(() => { const b = document.querySelector(".rv-reach"); return b && !b.hidden && b.offsetParent ? b.textContent.trim() : ""; })()');
      const alive = !!adb('shell', 'pidof', APP).trim();
      const crashed = /Renderer process \(\d+\) crash detected|OutOfMemoryError/.test(log);
      if (MB <= 64) {
        const ok5 = got5.length === 1 && sha(fs.readFileSync(path.join(inbox, got5[0]))) === sha(big);
        check(picked5 && ok5 && !crashed, `a ${MB} MB file through Attach lands byte for byte (the hub's limit is 64 MB a file)`, `${secs} s from the pick to its chip; ${got5.join(', ')}; the page crashed: ${crashed}; app alive: ${alive}`);
      } else {
        check(picked5 && got5.length === 0 && /64 MB at most/.test(said) && !reachBar && !crashed && JSON.stringify(await chips()) === JSON.stringify(c5), `a ${MB} MB file: the box says so and nothing is sent (no chip, nothing in the .inbox, no "Mac didn't answer")`, `${secs} s; said ${JSON.stringify(said)}; reach bar ${JSON.stringify(reachBar)}`);
      }
      fs.writeFileSync(path.join(OUT, `attach-${MB}mb-logcat.txt`), log.split('\n').filter((l) => /ravenry|chromium|OutOfMemory|FATAL/i.test(l)).join('\n'));
      shot(`attach-${MB}mb-dark.png`);
      adb('shell', 'rm', '-f', `/sdcard/Download/${name}`);
      fs.rmSync(path.join(src, name), { force: true });
    }

    // 4. A plan's box (New plan's goal), in a project with a brief: the same picker, its .inbox.
    await toAllN();
    const shownIds = JSON.parse(await page('JSON.stringify([...document.querySelectorAll("#pchips .pchip[data-id]")].map((e) => e.dataset.id))') || '[]');
    const pp = (state.projects || []).find((p) => p.brief && p.folder && fs.existsSync(p.folder) && shownIds.includes(p.id) && p.id !== proj.id);
    if (!pp) throw new Error('no project on the phone has a brief and a folder here');
    const pinbox = path.join(pp.folder, '.inbox');
    const pinboxNow = () => (fs.existsSync(pinbox) ? fs.readdirSync(pinbox).filter((f) => !f.startsWith('.')).sort() : []);
    await tapUntil(`#pchips .pchip[data-id="${pp.id}"]`, () => page(`document.querySelector('#dk .pp-tools [data-act="plan-new"][data-pid="${pp.id}"]') ? 1 : null`), 6000);
    await tapUntil(`[data-act="plan-new"][data-pid="${pp.id}"]`, () => page('document.querySelector(\'[data-plbox="goal"] label.attach\') ? 1 : null'));
    const i2 = pinboxNow();
    const shown4 = await openPicker('[data-plbox="goal"] label.attach');
    if (shown4) {
      await toRoot('Downloads');
      const d = await until(() => named(/^site-notes\.pdf$/, screen()), 8000, 500);
      if (d) tap(d);
    }
    const plChip = await until(() => page('(() => { const c = [...document.querySelectorAll(\'[data-plbox="goal"] .chip\')].map((e) => e.textContent.trim()); return c.length && !c.some((t) => t.startsWith("Saving ")) ? JSON.stringify(c) : null; })()'), 30000, 500);
    const got4 = pinboxNow().filter((f) => !i2.includes(f));
    check(shown4 && plChip && got4.length === 1 && sha(fs.readFileSync(path.join(pinbox, got4[0]))) === sha(doc), `a plan's box (New plan's goal, ${pp.name}): Attach opens the same picker and the document lands in that project's .inbox, byte for byte, as its chip`, `${got4.join(', ')}; ${plChip}`);
    await sleep(500);
    shot('attach-plan-dark.png');
    for (const n of Object.keys(files)) adb('shell', 'rm', '-f', `/sdcard/Download/${n}`);
  }

  sections: {
  if (OPENON_ONLY) {
    adb('shell', `am start -a android.intent.action.VIEW -d '${info.phone.link}' ${APP}`);
    await tapWhen('Pair', 30000);
    const paired = await until(() => page('document.querySelector("#bnav .pn-d") ? location.pathname : null'), 40000, 1000);
    check(paired === '/', 'the real link pairs, and the home is the board (the Desk)', String(paired));
    await sleep(1500);
    await openOnSection();
    break sections;
  }
  if (PRIVACY_ONLY) {
    adb('shell', `am start -a android.intent.action.VIEW -d '${info.phone.link}' ${APP}`);
    await tapWhen('Pair', 30000);
    const paired = await until(() => page('document.querySelector("#bnav .pn-d") ? location.pathname : null'), 40000, 1000);
    check(paired === '/', 'the real link pairs, and the home is the board (the Desk)', String(paired));
    await sleep(1500);
    await tapUntil('#bnav [data-pnav="more"]', () => page('document.querySelector("#pn-more .pn-li") ? 1 : null'));
    await tapPage('#pn-more [data-act="pn-app"]');
    const row = await until(() => page('location.hash === "#/settings" && document.querySelector(\'a.setr[data-k="privacy"]\') ? 1 : null'), 10000);
    await sleep(1500);
    await page('document.querySelector(\'a.setr[data-k="privacy"]\').scrollIntoView({ block: "center" })');
    await sleep(600);
    shot('settings-privacy-light.png');
    const href = await page('document.querySelector(\'a.setr[data-k="privacy"]\').getAttribute("href")');
    const URL_ = JSON.parse(fs.readFileSync(path.join(REPO, 'shared', 'strings', 'en.json'), 'utf8'))['privacy.url'];
    check(!!row && href === URL_, 'Settings has the Privacy row, a link to the privacy page', String(href));
    adb('logcat', '-c');
    await tapPage('a.setr[data-k="privacy"]');
    const host = new URL(URL_).host;
    const started = await until(() => (adb('logcat', '-d', '-s', 'ActivityTaskManager').split('\n').find((l) => /START u0 \{act=android\.intent\.action\.VIEW/.test(l) && l.includes(host)) || null), 10000, 400);
    const top = await until(() => { const m = /topResumedActivity[^\n]*? ([\w.]+)\/[\w.$]+/.exec(adb('shell', 'dumpsys', 'activity', 'activities')); return m && m[1] !== APP ? m[1] : null; }, 10000, 500);
    check(!!started, 'a tap on Privacy hands the privacy page to the phone\'s browser (ACTION_VIEW of its address)', started ? started.replace(/^.*START/, 'START').slice(0, 220) : 'no VIEW intent for ' + host);
    check(!!top, 'the browser comes to the front, not the app', String(top));
    await sleep(2500);
    shot('privacy-browser.png');
    adb('shell', 'am', 'force-stop', top || 'com.android.chrome');
    break sections;
  }
  if (GALLERY_ONLY) {
    adb('shell', `am start -a android.intent.action.VIEW -d '${info.phone.link}' ${APP}`);
    await tapWhen('Pair', 30000);
    const paired = await until(() => page('document.querySelector("#bnav .pn-d") ? location.pathname : null'), 40000, 1000);
    check(paired === '/', 'the real link pairs, and the home is the board (the Desk)', String(paired));
    await sleep(1500);
    const withPic = await until(async () => ((await (await fetch(`${HUB}/api/state`)).json()).projects || []).find((p) => p.brief && (p.brief.pictures || []).some((x) => x.auto)), 30000, 1000);
    if (!withPic) throw new Error('no project on the demo board has a session picture');
    await openProject(withPic.id);
    await until(() => page('document.querySelector("#pp-pics .picard img") && document.querySelector("#pp-pics .picard img").naturalWidth > 0 ? 1 : null'), 15000, 500);
    await tapUntil('.picard', () => page('(() => { const l = document.querySelector("#gl-fs"); return l && !l.hidden ? 1 : null; })()'));
    const seen = await until(() => page(`(() => {
      const v = document.querySelector('#gl-view'), i = document.querySelector('#gl-im'), vid = document.querySelector('#gl-vid');
      if (!v || !i || !i.complete || !i.naturalWidth) return null;
      const r = v.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return JSON.stringify({ src: i.getAttribute('src'), natural: i.naturalWidth + 'x' + i.naturalHeight, top: top ? (top.id || top.tagName) : null, player: getComputedStyle(vid).display });
    })()`), 15000, 500);
    const sn = seen ? JSON.parse(seen) : null;
    check(sn && sn.top === 'gl-im' && sn.player === 'none' && /^\/api\/pic\//.test(sn.src), `${withPic.name}'s PNG opens in the viewer as a picture: decoded, on top, no video player drawn`, JSON.stringify(sn));
    await sleep(600);
    shot('gallery-png-dark.png');
    break sections;
  }
  if (ATTACH_ONLY) {
    adb('shell', `am start -a android.intent.action.VIEW -d '${info.phone.link}' ${APP}`);
    await tapWhen('Pair', 30000);
    const paired = await until(() => page('document.querySelector("#bnav .pn-d") ? location.pathname : null'), 40000, 1000);
    check(paired === '/', 'the real link pairs, and the home is the board (the Desk)', String(paired));
    await sleep(1500);
    await attachSection();
    break sections;
  }
  if (CHOOSER_ONLY) {
    // Paired with the real link, then the file menu by touch alone (uiautomator, no DevTools: a release build too):
    // the board's Attach opens the phone's own menu, its photos, the camera and its files; Back closes it.
    adb('shell', `am start -a android.intent.action.VIEW -d '${info.phone.link}' ${APP}`);
    await tapWhen('Pair', 30000);
    const proj = (((await (await fetch(`${HUB}/api/state`)).json()).projects) || []).find((p) => p.folder === info.wide.folder);
    const shown = (n) => n.pkg === APP && n.b[2] - n.b[0] > 10 && n.b[3] - n.b[1] > 10 && n.b[1] > 0;
    // Above the bottom bar (its tabs): uiautomator lists the page's Attach under it too, where a tap opens a tab.
    const navTop = () => Math.min(...screen().filter((n) => n.pkg === APP && /^(Desk|Projects|Pages)\b/.test(n.text || n.desc || '') && n.b[1] > 1000).map((n) => n.b[1]), Infinity);
    const attach = async () => { const sc = screen(); const top = navTop(); return find((n) => shown(n) && /^Attach/.test(n.text || n.desc) && n.b[3] < top, sc); };
    // The board drawn (its project chips), then down the page to its message box, by finger.
    await until(() => find((n) => shown(n) && n.text === 'Projects'), 40000, 1000);
    let at = await attach();
    for (let i = 0; i < 8 && !at; i++) { adb('shell', 'input', 'swipe', '540', '1400', '540', '500', '400'); await sleep(900); at = await attach(); }
    if (!at && proj) { const chip = await until(() => find((n) => shown(n) && (n.text === proj.name || n.text.startsWith(`${proj.name},`))), 20000, 1000); if (chip) tap(chip); at = await until(attach, 15000, 1000); }
    check(!!at, 'paired with the real link: the board, its message box with Attach', at ? `${at.text || at.desc} at ${at.x},${at.y}` : screen().map((x) => `${x.text || x.desc}@${x.b.join(',')}`).filter((x) => !x.startsWith('@')).join(' | '));
    if (at) {
      tap(at);
      const files = await until(() => find((n) => n.text === 'Files' && n.pkg !== APP), 15000, 500);
      await sleep(1200);
      const words = screen().filter((n) => n.text && files && n.pkg === files.pkg).map((n) => n.text);
      shot('chooser-menu.png');
      check(!!files && ['Media', 'Camera', 'Files'].every((w) => words.includes(w)), 'Attach opens the phone\'s own menu: its photos (Media), the camera and its files', JSON.stringify(words));
      adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
      const gone = await until(() => (!find((n) => n.text === 'Files' && n.pkg !== APP) ? 1 : null), 8000, 500);
      const again = gone && await until(attach, 8000, 500);
      check(!!gone && !!again && !!adb('shell', 'pidof', APP).trim(), 'Back closes the menu: the board again, the app running', `${!!gone} ${!!again}`);
    }
    break sections;
  }
  if (LAUNCH_ONLY) {
    // Paired with the real link, then the launch only.
    adb('shell', `am start -a android.intent.action.VIEW -d '${info.phone.link}' ${APP}`);
    await tapWhen('Pair', 30000);
    const paired = await until(() => page('document.querySelector("#bnav .pn-d") ? location.pathname : null'), 40000, 1000);
    check(paired === '/', 'the real link pairs, and the home is the board (the Desk)', String(paired));
    await sleep(1500);
    await launchSection();
    await stuckSection();
    break sections;
  }
  if (FIRST_ONLY || RENDERER_ONLY || RESUME_ONLY) {
    // Paired with the real link, then the launch's first frame (every kind of start), or the board back after its renderer ended, dark and light.
    adb('shell', `am start -a android.intent.action.VIEW -d '${info.phone.link}' ${APP}`);
    await tapWhen('Pair', 30000);
    const paired = await until(() => page('document.querySelector("#bnav .pn-d") ? location.pathname : null'), 40000, 1000);
    check(paired === '/', 'the real link pairs, and the home is the board (the Desk)', String(paired));
    await sleep(1500);
    if (RENDERER_ONLY) await rendererSection();
    if (RESUME_ONLY) await resumeSection();
    if (FIRST_ONLY) await firstFrameSection();
    break sections;
  }
  if (WATCH_ONLY || GLOW_ONLY) {
    // Paired with the real link, then the launch's watch, or the eye's glow, only.
    adb('shell', `am start -a android.intent.action.VIEW -d '${info.phone.link}' ${APP}`);
    await tapWhen('Pair', 30000);
    const paired = await until(() => page('document.querySelector("#bnav .pn-d") ? location.pathname : null'), 40000, 1000);
    check(paired === '/', 'the real link pairs, and the home is the board (the Desk)', String(paired));
    await sleep(1500);
    if (WATCH_ONLY) await watchSection();
    if (GLOW_ONLY) await glowSection();
    break sections;
  }
  if (STUCK_ONLY) {
    // Paired with the real link, then the launch onto a screen with no mark only.
    adb('shell', `am start -a android.intent.action.VIEW -d '${info.phone.link}' ${APP}`);
    await tapWhen('Pair', 30000);
    const paired = await until(() => page('document.querySelector("#bnav .pn-d") ? location.pathname : null'), 40000, 1000);
    check(paired === '/', 'the real link pairs, and the home is the board (the Desk)', String(paired));
    await sleep(1500);
    await stuckSection();
    break sections;
  }

  // ------------------------------------------------------------ 1. Tailscale off
  const real = info.phone.link;
  const q = new URL(real.replace('ravenry://', 'https://'));
  const tsLink = `ravenry://pair?v=1&name=${encodeURIComponent('MacBook Pro')}&hosts=ravenry.tail0000.ts.net&port=${q.searchParams.get('port')}&pin=${q.searchParams.get('pin')}&code=${q.searchParams.get('code')}`;
  adb('shell', `am start -a android.intent.action.VIEW -d '${tsLink}' ${APP}`);
  await tapWhen('Pair', 30000);
  const words = await until(() => find((n) => /Tailscale/.test(n.text) && /phone/.test(n.text)), 20000, 600);
  const texts = screen().map((n) => n.text).filter(Boolean);
  check(words && !texts.some((t) => /ts\.net|tail0000|\d+\.\d+\.\d+\.\d+/.test(t)) && texts.some((t) => /^(Get|Open) Tailscale$/.test(t)), 'a link whose tailnet host does not resolve: the pairing screen says Tailscale, no host or address, with a button for it', words ? words.text : texts.join(' | '));
  check(!texts.some((t) => /didn.t answer/.test(t)), 'and no "<name> didn\'t answer" line', texts.join(' | '));
  shot('pair-tailscale-dark.png');

  // ------------------------------------------------------------ 1b. Back on the pairing screen
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  const scan = await until(() => find('Pair with your Mac'), 6000, 400);
  await tapWhen((n) => /Type the code instead/.test(n.text));
  await until(() => find("The Mac's address"), 6000, 400);
  await sleep(800);
  if (keyboardUp()) { adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await sleep(600); }
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  const scan2 = await until(() => find('Pair with your Mac'), 6000, 400);
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  const left = await until(() => (resumed() !== '.PairActivity' ? 1 : null), 6000, 400);
  check(scan && scan2 && left, "Android's Back on the pairing screen goes one step up (Pair with... to the camera, Type the code to the camera) and leaves only from the camera", `${!!scan} ${!!scan2} ${!!left}`);

  // ------------------------------------------------------------ 1c. through the stand-in tailnet name: Tailscale
  // The debug build's stand-in network (Reach.kt DebugNet): the tailnet name
  // answers at this machine, and a VPN counts as up.
  adb('shell', `run-as ${APP} sh -c 'mkdir -p files && echo "{\\"dns\\":{\\"ravenry.tail0000.ts.net\\":\\"10.0.2.2\\"},\\"vpn\\":true}" > files/debug-net.json'`);
  adb('shell', `am start -a android.intent.action.VIEW -d '${tsLink}' ${APP}`);
  await tapWhen('Pair', 30000);
  const tsChip = await until(() => page('(document.querySelector("#cx-chip .cx-w") || {}).textContent || null'), 40000, 1000);
  await sleep(800);
  await tapPage('#cx-chip');
  const tsHow = await until(() => page('(document.querySelectorAll(".cx-row .v")[1] || {}).textContent || null'), 6000);
  await sleep(500);
  shot('chip-tailscale-sheet-dark.png');
  check(tsChip === 'Tailscale' && /Tailscale/.test(tsHow || ''), 'paired through the tailnet name (the stand-in), the chip says Tailscale and its sheet how', `${tsChip}; ${tsHow}`);
  // Signed out here for the real link (a fresh code: the one above is used),
  // and this device taken off the hub as the Mac's Sign out does. Android removes the cleared app's task a moment
  // later and kills its uid's process then: a link opened before that is killed with it, its splash left on the
  // screen ("Destroy timeout of remove-task", 3 runs of 5 on 2026-12-07), so the old task is waited out first.
  adb('shell', 'pm', 'clear', APP);
  const ownTask = new RegExp(`^\\* Task\\{.* A=\\d+:${APP.replace(/\./g, '\\.')}\\b`);
  const taskGone = await until(() => (adb('shell', 'dumpsys', 'activity', 'activities').split('\n').some((l) => ownTask.test(l.trim())) ? null : 1), 15000, 500);
  if (!taskGone) console.log(`the cleared app's task was still listed after 15 s: ${adb('shell', 'dumpsys', 'activity', 'activities').split('\n').filter((l) => ownTask.test(l.trim())).slice(0, 6).map((l) => l.trim()).join(' / ')}`);
  await sleep(3000); // its remove-task timeout (1.2 s after the clear in the log) gone by
  for (const d of ((await (await fetch(`${info.url}/api/phone/devices`)).json()).devices || [])) {
    await fetch(`${info.url}/api/phone/devices/revoke`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ id: d.id }) });
  }
  adb('shell', 'pm', 'grant', APP, 'android.permission.POST_NOTIFICATIONS');
  adb('shell', 'pm', 'grant', APP, 'android.permission.CAMERA');
  const freshLink = (await (await fetch(`${info.url}/api/phone?code=new`)).json()).app.link;

  // ------------------------------------------------------------ 2. pairs, home is the board
  adb('shell', `am start -a android.intent.action.VIEW -d '${freshLink}' ${APP}`);
  await tapWhen('Pair', 30000);
  const board = await until(() => page('document.querySelector("#bnav .pn-d") ? location.pathname : null'), 40000, 1000);
  check(board === '/', 'the real link pairs, and the home is the board (the Desk)', String(board));
  await sleep(1500);

  // ------------------------------------------------------------ 3. All N, a project's page, the idle sheet
  // (docs/NAVIGATION.md, Ways into a project on the phone: the old project view is never drawn on a phone)
  const before = sizeOf(WIDE);
  check(before === '140x40', 'the wide pane is 140x40 before the phone looks at it', before);
  const title = pageOf;
  await toAllN();
  const t1 = await tapUntil('#pchips .pchip[data-id="weather-widget"]', async () => ((await title()) === 'weather-widget' ? 'weather-widget' : null));
  await toAllN();
  const t2 = await tapUntil('#pchips .pchip[data-id="portfolio"]', async () => ((await title()) === 'portfolio' ? 'portfolio' : null));
  const where = await page('location.pathname');
  const oldView = await page('!!document.querySelector("#d-strip")');
  check(t1 && t2 && where === '/' && !oldView, 'a chip of All N opens its project\'s page (weather-widget, then portfolio), never the old project view', `${t1} ${t2} ${where} ${oldView}`);
  await toAllN();
  const machines = await page('JSON.stringify({ line: document.querySelector("#memchip-m").innerText.replace(/\\s+/g, " ").trim(), chip: (document.querySelector("#pchips .pchip[data-id=recipe-box] .mtag") || {}).textContent || null })');
  const mj = JSON.parse(machines || '{}');
  check(/This Mac/.test(mj.line || '') && /devbox/.test(mj.line || '') && mj.chip === 'devbox', 'several machines: the machines line names this Mac and devbox, and recipe-box\'s chip says devbox', machines);
  shot('home-chip-tapped-dark.png');
  // Its call on the Desk carries the quiet machine tag beside its project (docs/REMOTE.md, the machine tag: the Desk row).
  await openCall('recipe-box');
  const deskTag = await until(() => page('(() => { const h = [...document.querySelectorAll(":is(#dk, #dk-ch) .dk-proj")].find((e) => e.textContent.startsWith("recipe-box")); const m = h && h.querySelector(".mtag"); return m ? m.textContent.trim() : null; })()'), 10000, 400);
  check(deskTag === 'devbox', 'several machines: recipe-box\'s call (on the Desk, or in its chat once seen) says devbox beside its project', String(deskTag));
  await toAllN();
  await tapPage('#pchips [data-idle-open]');
  const sheetRows = await until(() => page('document.querySelectorAll("#idle-sheet .bsheet .row[data-id]").length || null'), 8000);
  await sleep(600);
  shot('home-idle-sheet-dark.png');
  await tapPage('#idle-sheet .row[data-id="notes-cli"]');
  const t3 = await until(async () => ((await title()) === 'notes-cli' ? 'notes-cli' : null), 8000);
  const closed = await page('!document.querySelector("#idle-sheet .bsheet")');
  check(sheetRows >= 2 && t3 === 'notes-cli' && closed, 'the idle chip opens the sheet with every idle project, and picking one opens its page', `${sheetRows} rows, ${t3}`);

  // ------------------------------------------------------------ 4. the Live screen of a 140 x 40 pane
  // (docs/PHONE.md, Live screen on the phone: read only, the pane's lines joined and wrapped to the phone)
  const wideSurface = `ravenry:${WIDE}`;
  await openProject('portfolio');
  shot('home-chips-dark.png');
  await page(`location.hash = "#/desk/live/" + encodeURIComponent(${JSON.stringify(`portfolio/${wideSurface}`)}); 1`);
  const full = await until(() => page('(() => { const l = document.querySelector("#dk-ls"); return l && !l.hidden && document.querySelectorAll("#dk-ls-body .tl").length > 10 ? 1 : null; })()'), 15000, 500);
  await sleep(800);
  const lay = await page(`(() => {
    const rows = [...document.querySelectorAll('#dk-ls-body .tl')];
    const para = rows.find((e) => e.textContent.includes('The intro now opens'));
    const lh = para ? parseFloat(getComputedStyle(para).lineHeight) : 0;
    const cut = rows.filter((e) => e.scrollWidth > e.clientWidth + 1).length;
    return { page: document.documentElement.scrollWidth - innerWidth, joined: !!para && para.textContent.includes('scrolling; the old about page folds into it.'), lines: para ? Math.round(para.getBoundingClientRect().height / lh) : 0, width: para ? Math.round(para.getBoundingClientRect().width) : 0, cut };
  })()`);
  check(full && lay && lay.page <= 0 && lay.cut === 0, 'the Live screen fits the phone: no sideways scroll, no line cut', JSON.stringify(lay));
  check(lay && lay.joined && lay.lines >= 4, 'the paragraph the pane\'s 140 columns wrapped is one line again, laid out at the phone\'s width', `${lay && lay.lines} lines at ${lay && lay.width} px`);
  check(sizeOf(WIDE) === '140x40', 'the pane is still 140x40 while the phone shows it', sizeOf(WIDE));
  shot('live-full-keybar-dark.png');

  // A touch drag scrolls back: the screen holds still, Back to now shows.
  const yBefore = await page('scrollY');
  adb('shell', 'input', 'swipe', '540', '700', '540', '1600', '400');
  await sleep(900);
  const yAfter = await page('scrollY');
  const nowShown = await page('(() => { const b = document.querySelector("#dk-ls-foot [data-ls=now]"); return !!b && !b.hidden; })()');
  check(yAfter < yBefore - 50 && nowShown, 'a touch drag scrolls back through the history, and Back to now shows', `${yBefore} -> ${yAfter}, Back to now ${nowShown}`);

  // Typed with the soft keyboard in its chat, sent: it reaches the pane; the pane keeps its size with the keyboard up.
  await tapUntil('#pbar [data-dk="chat"]', () => page('document.querySelector("#dk-ch-foot textarea[name=say]") ? 1 : null'), 8000);
  await tapPage('#dk-ch-foot textarea[name=say]');
  const kb = await until(keyboardUp, 8000, 400);
  const word = `hello from the phone ${Date.now() % 10000}`;
  typeText(word);
  await sleep(500);
  const during = sizeOf(WIDE);
  shot('live-full-typing-dark.png');
  await tapPage('#dk-ch-foot .dk-say button');
  const typed = await until(() => (capture(WIDE).includes(`You said: ${word}`) ? 1 : null), 15000, 500);
  check(kb && typed, 'text typed with the soft keyboard in the session\'s chat and sent reaches the pane', word);
  check(during === '140x40', 'the pane is still 140x40 with the phone\'s keyboard up', during);
  if (keyboardUp()) { adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await sleep(600); } // the keyboard goes
  // Back on its Live screen, scrolled back: new lines bring Back to now, which goes to the foot.
  await page(`location.hash = "#/desk/live/" + encodeURIComponent(${JSON.stringify(`portfolio/${wideSurface}`)}); 1`);
  await until(() => page('document.querySelector("#dk-ls:not([hidden]) #dk-ls-body .tl") ? 1 : null'), 8000, 400);
  adb('shell', 'input', 'swipe', '540', '700', '540', '1600', '400');
  const pill = await until(() => page('(() => { const b = document.querySelector("#dk-ls-foot [data-ls=now]"); return b && !b.hidden ? b.textContent : null; })()'), 20000, 600);
  shot('live-full-jump-dark.png');
  if (pill) await tapPage('#dk-ls-foot [data-ls="now"]');
  await sleep(800);
  const bottom = await page('document.documentElement.scrollHeight - scrollY - innerHeight < 30 && document.querySelector("#dk-ls-foot [data-ls=now]").hidden');
  check(pill && bottom, 'scrolled back, Back to now shows, and it goes back to the newest line', String(pill));
  // Keys (a Ravenry pane): Up, then Enter, reach the pane's program (it reads ESC [ A and says it).
  await tapUntil('#dk-ls-foot [data-ls="keys"]', () => page('document.querySelector(".ls-sheet [data-ls-key=up]") ? 1 : null'), 6000);
  await tapPage('.ls-sheet [data-ls-key="up"]');
  await sleep(300);
  await tapPage('.ls-sheet [data-ls-key="enter"]');
  const upKey = await until(() => (/You said: \[A\s*$/m.test(capture(WIDE)) ? 1 : null), 10000, 500);
  check(upKey, 'Keys\' Up and Enter reach the pane\'s program', upKey ? 'it read ESC [ A, then Enter' : capture(WIDE).split('\n').slice(-6).join(' | '));
  await page('(document.querySelector("[data-ls=keys-close]") || {}).click?.(); 1');
  await tapPage('#pbar [data-act="pn-back"]');
  await sleep(600);

  // ------------------------------------------------------------ 5. the question card, on the Desk
  await page('location.hash = "#/desk"; 1');
  // notes-app's ravenry ask (a checkpoint's card; weather-widget's choice in its tab, first of Your calls, has none).
  await openCall('notes-app');
  const askId = await until(() => page('(() => { const e = document.querySelector(":is(#dk, #dk-ch) [data-dk=choice][data-dk-cp]"); if (!e) return null; e.scrollIntoView({ block: "center" }); return e.dataset.dkCp; })()'), 10000);
  await sleep(500);
  shot('card-ask-dark.png');
  await tapPage(`:is(#dk, #dk-ch) [data-dk="choice"][data-dk-cp="${askId}"][data-k="0"]`);
  const answered = await until(async () => { const r = await (await fetch(`${HUB}/api/checkpoints?all`)).json(); const c = (r.checkpoints || []).find((x) => x.id === askId); return c && c.state !== 'open' ? c : null; }, 15000, 500);
  check(answered && answered.answer && answered.answer.choice === 0 && answered.answer.by === 'phone', 'an answer in the question card on the Desk reaches the hub, as the phone\'s', JSON.stringify(answered && answered.answer));
  await openCall('recipe-box');
  await until(() => page('document.querySelector(":is(#dk, #dk-ch) [data-dk=approve]") ? 1 : null'), 10000);
  await sleep(600);
  await page('document.querySelector(":is(#dk, #dk-ch) [data-dk=approve]").scrollIntoView({ block: "center" })');
  await sleep(500);
  shot('card-approve-dark.png');

  // ------------------------------------------------------------ 6. New session, from the project's page
  await openProject('portfolio');
  const panesBefore = panes().map((p) => p.id);
  const nsForm = await tapUntil('#dk .pp-tools [data-act="ps-new"]', () => page('document.querySelector("#ps-text") ? 1 : null'), 8000);
  check(nsForm, 'New session on the project\'s page opens its form, that project picked');
  await tapPage('#ps-text');
  await until(keyboardUp, 8000, 400);
  const first = 'Check the contact line on small phones';
  typeText(first);
  if (keyboardUp()) adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  await sleep(500);
  // This step starts the session in the project's own folder, never its own
  // copy: where the form offers a copy (another session works there and the
  // folder is a repository's), its Work in the folder instead is tapped.
  const copyLink = () => page('(() => { const l = document.querySelector("#ps-why [data-ps-infolder]"); return l ? l.textContent.trim() : ""; })()');
  const offered = await copyLink();
  if (offered === 'Work in the folder instead') await tapUntil('#ps-why [data-ps-infolder]', async () => ((await copyLink()) !== offered ? 1 : null), 6000);
  const inFolder = await copyLink();
  shot('newsession-on-dark.png');
  await tapPage('#ps-go');
  const fresh = await until(() => panes().find((p) => !panesBefore.includes(p.id)) || null, 20000, 500);
  const freshScreen = fresh ? await until(() => { const c = capture(fresh.id); return c.includes('claude stand-in') ? c : null; }, 15000, 500) : null;
  check(fresh && fresh.cwd === info.wide.folder && isInside(WORK, fresh.cwd) && inFolder !== 'Work in the folder instead' && freshScreen && freshScreen.includes(`claude stand-in: ${first}`), 'New session starts a real pane in the project\'s folder (inside the board\'s own), running claude with the words', fresh ? `${fresh.id} in ${fresh.cwd}${offered ? `; the form offered its own copy, then: ${inFolder}` : '; no copy offered'}` : 'no new pane');
  const itsLive = await until(() => page('(() => { const l = document.querySelector("#dk-ls"); return l && !l.hidden && /^#\\/desk\\/live\\/portfolio/.test(location.hash) ? 1 : null; })()'), 15000, 500);
  check(!!itsLive, 'and its Live screen opens over the project\'s page', await page('location.hash'));
  shot('newsession-started-dark.png');
  await tapPage('#pbar [data-act="pn-back"]');
  const backPage = await until(async () => ((await title()) === 'portfolio' ? 1 : null), 6000, 400);
  check(!!backPage, 'Back from it is the project\'s page', await page('location.hash'));
  check(sizeOf(WIDE) === '140x40', 'the wide pane is still 140x40 after all of it', sizeOf(WIDE));

  // ------------------------------------------------------------ 7. the menu (PhoneMenu A)
  // The view the bar shows: the projects' list is under the Desk's spot now (its All N, docs/NAVIGATION.md), told by its hash.
  const navOn = () => page('location.hash === "#/projects" || /^#[^/]/.test(location.hash) ? "projects" : (document.querySelector("#bnav .pn-d.on") || {}).dataset?.pnav || null');
  const seen = [];
  for (const [k, ok] of [['ideas', 'location.hash === "#/ideas"'], ['more', '!!document.querySelector("#pn-more .pn-li")'], ['talk', 'location.hash === "#/desk/talk"'], ['desk', 'location.hash === "#/desk" || location.hash === ""']]) {
    const v = await tapUntil(`#bnav [data-pnav="${k}"]`, async () => ((await navOn()) === k && (await page(ok)) ? k : null));
    seen.push(`${k}:${v ? 'ok' : 'no'}`);
  }
  check(seen.every((x) => x.endsWith(':ok')), 'each item of the bottom bar shows its view, lit (Ideas, More, Talk, Desk)', seen.join(' '));
  await tapUntil('#bnav [data-pnav="more"]', () => page('document.querySelector("#pn-more .pn-li") ? 1 : null')).then(() => tapUntil('#pn-more [data-more="pages"]', () => page('document.querySelector("#pn-pages .pn-li") ? 1 : null')));
  const pageName = await page('(document.querySelector("#pn-pages [data-view^=\'page/\'] .pn-t1") || {}).textContent || null');
  const opened = await tapUntil('#pn-pages [data-view^="page/"]', async () => ((await page('(document.querySelector("#pv-t") || {}).textContent || null')) === pageName && (await navOn()) === 'more' && (await page('!!document.querySelector("#pbar [data-act=pn-back]")')) ? 1 : null), 6000);
  await sleep(1500);
  shot('menu-page-dark.png');
  // A keyboard left up takes the first Back for itself (the walk below does the same).
  if (keyboardUp()) { adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await sleep(600); }
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  const backList = await until(() => page('(() => { const l = document.querySelector("#pn-pages .pn-li"); const t = document.querySelector("#pv-t"); return l && l.getClientRects().length && !(t && t.getClientRects().length) ? 1 : null; })()'), 6000);
  await tapUntil('#pn-pages [data-view^="page/"]', () => page('document.querySelector("#pv-t") ? 1 : null'));
  const backBtn = await tapUntil('#pbar [data-act="pn-back"]', () => page('document.querySelector("#pn-pages .pn-li") ? 1 : null'));
  check(pageName && opened && backList && backBtn, 'Pages opens one of the sidebar\'s pages with More still lit; Back (the phone\'s and the arrow) returns to the list', String(pageName));
  await tapUntil('#bnav [data-pnav="desk"]', async () => ((await navOn()) === 'desk' ? 1 : null)).then(() => tapUntil('#dk [data-dk-all]', async () => ((await navOn()) === 'projects' ? 1 : null)));
  await tapUntil('#bnav [data-pnav="more"]', () => page('document.querySelector("#pn-more .pn-li") ? 1 : null'));
  await sleep(400);
  shot('menu-more-dark.png');
  await tapPage('[data-theme-pick="light"]');
  const lit = await until(() => page('document.body.classList.contains("light") ? 1 : null'), 4000);
  await tapPage('[data-theme-pick="dark"]');
  const dark = await until(() => page('!document.body.classList.contains("light") ? 1 : null'), 4000);
  const saved = await page('localStorage.getItem("mc.theme")');
  check(lit && dark && saved === '"dark"', 'the menu\'s theme switch changes the theme (Light, then Dark), and keeps it', String(saved));
  // More is a page of the bottom bar (navigation step 3): the Desk again, nothing to close.
  await tapPage('#bnav [data-pnav="desk"]');

  // ------------------------------------------------------------ 7b. the way back (Android's Back on every row)
  const back = () => adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  const look = async () => JSON.parse(await page(`JSON.stringify((() => {
    const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const layers = [...document.querySelectorAll('[role="dialog"], [role="menu"], #plan-phone:not(:empty)')].filter((e) => !e.hidden && vis(e));
    const tl = [...document.querySelectorAll('button, a, [data-act="pn-back"]')].filter((e) => e.matches('[aria-label^="Back"], [data-act="pn-back"]') || /^back$/i.test((e.textContent || '').trim())).filter(vis).filter((e) => { const r = e.getBoundingClientRect(); return r.left < 80 && r.top < 120; });
    const done = [...document.querySelectorAll('.bs-done, [aria-label="Close"], [data-act="pn-menu-close"], [data-lv-close]')].filter(vis);
    return { hash: location.hash, layers: layers.length, way: tl.length > 0 ? 'arrow' : done.length ? 'done' : 'none', lvFull: !!(history.state && history.state.lvFull), pnav: (document.querySelector('#bnav .pn-d.on') || {}).dataset?.pnav || null, title: ((document.querySelector('#pbar .pn-ttl') || {}).textContent || '').trim(), sug: !!document.querySelector('[data-rtab="sug"].on, [data-rtab="sug"][aria-selected="true"]'), stuck: window.ravenryBackStuck || 0 };
  })())`) || 'null');
  const toProjects = async () => { if ((await navOn()) !== 'projects') await tapUntil('#bnav [data-pnav="desk"]', async () => ((await navOn()) === 'desk' ? 1 : null)).then(() => tapUntil('#dk [data-dk-all]', async () => ((await navOn()) === 'projects' ? 1 : null))); };
  const nav = (k) => tapUntil(`#bnav [data-pnav="${k}"]`, async () => ((await navOn()) === k ? 1 : null));
  // The walk's home: All N, the projects' list (its title Projects, under the Desk's spot); a layer over it goes back to it.
  const home = (t) => t && !t.layers && t.hash === '#/projects' && /Projects/.test(t.title);
  const atDesk = (t) => t && !t.layers && (t.hash === '#/desk' || t.hash === '') && t.pnav === 'desk';
  const atPage = (id) => (t) => t && !t.layers && t.hash === `#/desk/project/${id}`;
  // Pages is under More (navigation step 3): More stays lit there.
  const atPages = (t) => t && !t.layers && t.pnav === 'more' && t.title === 'Pages';
  const walked = [];
  async function backRow(name, open, want, way) {
    try {
      await open();
      await sleep(800);
      const before = await look();
      if (keyboardUp()) { back(); await sleep(600); }
      back();
      const after = await until(async () => { const t = await look(); return t && !t.stuck && want(t, before) ? t : null; }, 6000, 400);
      const wayOk = way === 'any' || (before && (before.way === way || (way === 'done' && before.way === 'arrow')));
      walked.push(`${name}:${after && wayOk ? 'ok' : `NO (${JSON.stringify(before)} -> ${JSON.stringify(await look())})`}`);
    } catch (e) { walked.push(`${name}:NO (${e.message.split('\n')[0]})`); }
    await toProjects().catch(() => {});
  }
  await toProjects();
  await backRow('idle sheet', () => tapPage('#pchips [data-idle-open]'), home, 'done');
  await backRow('a project\'s page (All N\'s chip)', () => tapUntil('#pchips .pchip[data-id="portfolio"]', async () => ((await pageOf()) === 'portfolio' ? 1 : null)), atDesk, 'arrow');
  await backRow('its Live screen (a session\'s Terminal)', async () => { await openProject('portfolio'); await page(`location.hash = "#/desk/live/" + encodeURIComponent(${JSON.stringify(`portfolio/ravenry:${WIDE}`)}); 1`); await until(() => page('document.querySelector("#dk-ls:not([hidden])") ? 1 : null'), 8000, 400); }, atPage('portfolio'), 'arrow');
  await backRow('a session\'s sheet (its ...)', async () => { await page(`location.hash = "#/desk/live/" + encodeURIComponent(${JSON.stringify(`portfolio/ravenry:${WIDE}`)}); 1`); await tapUntil('#pbar [data-dk="pp-ses-more"]', () => page('document.querySelector(".pp-ss") ? 1 : null')); }, (t) => t && !t.layers && /^#\/desk\/live\//.test(t.hash), 'done');
  // The bottom bar is Desk, Talk, Ideas, More; Rules, Ship and Pages under More, each with Back to More; Back from More
  // and every top view lands on the Desk (docs/NAVIGATION.md, step 3).
  const atMore = (t) => t && !t.layers && t.pnav === 'more' && /More/.test(t.title);
  const underMore = (k) => tapUntil('#bnav [data-pnav="more"]', () => page('document.querySelector("#pn-more .pn-li") ? 1 : null')).then(() => tapUntil(`#pn-more [data-more="${k}"]`, async () => ((await look()).title !== 'More' ? 1 : null)));
  await backRow('More', () => nav('more'), atDesk, 'any');
  await backRow('Settings', async () => { await nav('more'); await tapUntil('#pn-more [data-act="pn-settings"]', () => page('document.querySelector("#hs-pop") ? 1 : null')); }, atMore, 'arrow');
  await backRow('Sessions', () => tapUntil('#memchip-m', async () => ((await look()).title === 'Sessions' ? 1 : null)), (t) => home(t) || atDesk(t), 'arrow');
  await backRow('Search', async () => { await nav('desk'); await tapUntil('[data-act="pn-search"]', () => page('document.querySelector("#pn-q") ? 1 : null')); }, atDesk, 'arrow');
  await backRow('Pages', () => underMore('pages'), atMore, 'arrow');
  await backRow('a page', async () => { await underMore('pages'); await tapUntil('#pn-pages [data-view^="page/"]', () => page('document.querySelector("#pv-t") ? 1 : null')); }, atPages, 'arrow');
  await backRow('Ideas', () => nav('ideas'), atDesk, 'any');
  await backRow('an idea, open', async () => { await nav('ideas'); await tapUntil('.id-idea .id-ttl', async () => ((await look()).way === 'arrow' ? 1 : null)); }, (t) => t && !t.layers && t.pnav === 'ideas' && /Ideas/.test(t.title), 'arrow');
  await backRow('Rules', () => underMore('rules'), atMore, 'arrow');
  await backRow('Rules, Add a rule', async () => { await underMore('rules'); await tapUntil('#pbar [data-rl="add"]', () => page('document.querySelector("#rl-add") ? 1 : null')); }, (t) => t && t.pnav === 'more', 'any');
  await backRow('Ship', () => underMore('ship'), atMore, 'arrow');
  await backRow('New project', async () => { await tapUntil('#pbar [data-act="pn-new"]', () => page('document.querySelector("#pmenu [data-act=pn-new-project]") ? 1 : null')); await tapUntil('#pmenu [data-act="pn-new-project"]', () => page('document.querySelector("#modal-title") ? 1 : null')); }, home, 'arrow');
  await backRow('New session', async () => { await tapUntil('#pbar [data-act="pn-new"]', () => page('document.querySelector("#pmenu [data-act=pn-new-session]") ? 1 : null')); await tapUntil('#pmenu [data-act="pn-new-session"]', () => page('document.querySelector("#modal-title") ? 1 : null')); }, home, 'arrow');
  await backRow('New session (a project\'s page)', async () => { await openProject('portfolio'); await tapUntil('#dk .pp-tools [data-act="ps-new"]', () => page('document.querySelector("#modal-title") ? 1 : null')); }, atPage('portfolio'), 'arrow');
  await backRow('New work (a project\'s page)', async () => { await openProject('garden-planner'); await tapUntil('#dk .pp-tools [data-act="plan-new"]', () => page('document.querySelector("#plan-phone .body") ? 1 : null')); }, atPage('garden-planner'), 'arrow');
  // A plan's address is its project's page now (docs/NAVIGATION.md step 6): Back is the Desk.
  await backRow('a plan (its project\'s page)', () => page('location.hash = "#/plan/garden-planner"; 1'), atDesk, 'arrow');
  check(walked.every((x) => x.endsWith(':ok')), `Android's Back goes one level up on every row (${walked.length}): each with its way out on the screen (a back arrow at the top left, or Done on a sheet)`, walked.filter((x) => !x.endsWith(':ok')).join(' | ') || walked.map((x) => x.split(':')[0]).join(', '));
  const noSettings = await underMore('pages').then(() => page('document.querySelector("#pn-pages [data-act=pn-settings]") ? "listed" : "not listed"'));
  check(noSettings === 'not listed', 'Settings is not in Pages (the menu\'s only)', noSettings);
  await toProjects();
  // A sheet closes on a swipe down.
  await tapPage('#pchips [data-idle-open]');
  await until(() => page('document.querySelector("#idle-sheet .bsheet") ? 1 : null'), 5000);
  await sleep(500);
  const g = await rectOf('#idle-sheet .grab');
  adb('shell', 'input', 'swipe', String(Math.round(g.x + g.w / 2)), String(Math.round(g.y + g.h / 2)), String(Math.round(g.x + g.w / 2)), String(Math.round(g.y + g.h / 2 + 600)), '250');
  const swiped = await until(() => page('!document.querySelector("#idle-sheet .bsheet") ? 1 : null'), 5000);
  check(swiped, 'a sheet closes on a swipe down (the idle sheet, from its handle)');
  // Home, the Desk: Back leaves the app (the warm start below brings it back).
  await nav('desk');
  await sleep(500);
  back();
  const leftHome = await until(() => (resumed() !== '.MainActivity' ? 1 : null), 5000, 400);
  check(leftHome, 'at home (the Desk), Android\'s Back leaves the app', String(resumed()));

  // ------------------------------------------------------------ 7c. the launch (docs/PHONE.md, The launch)
  await launchSection();
  await stuckSection();

  // ------------------------------------------------------------ 7d. the connection chip
  const chipWord = () => page('(document.querySelector("#cx-chip .cx-w") || {}).textContent || null');
  const homeWifi = await until(async () => ((await chipWord()) === 'Wi-Fi' ? 1 : null), 15000, 500);
  check(homeWifi, 'the top bar\'s chip says Wi-Fi (the phone reaches the Mac at a Wi-Fi address)', String(await chipWord()));
  const stopAt = Date.now();
  process.kill(info.pid, 'SIGSTOP');
  let reAt = null, offAt = null, reach = null;
  try {
    reAt = await until(async () => ((await chipWord()) === 'Reconnecting' ? Date.now() : null), 60000, 700);
    offAt = await until(async () => ((await chipWord()) === 'Offline' ? Date.now() : null), 60000, 700);
    reach = await page('(() => { const r = document.querySelector(".rv-reach"); return r && r.getBoundingClientRect().height ? r.innerText.replace(/\\s+/g, " ").trim() : null; })()');
    await sleep(600);
    shot('chip-offline-dark.png');
  } finally { process.kill(info.pid, 'SIGCONT'); }
  const contAt = Date.now();
  const upAt = await until(async () => ((await chipWord()) === 'Wi-Fi' ? Date.now() : null), 30000, 700);
  check(reAt && offAt && upAt, 'the board\'s process stopped: the chip goes Reconnecting, then Offline (the reason words under it), and Wi-Fi again once it runs', `Reconnecting after ${reAt && Math.round((reAt - stopAt) / 100) / 10} s, Offline after ${offAt && Math.round((offAt - stopAt) / 100) / 10} s; "${reach}"; back ${upAt && Math.round((upAt - contAt) / 100) / 10} s after it ran again`);
  await page('window.__cx = []; window.addEventListener("ravenry:conn", () => window.__cx.push(window.ravenryApp.conn.state)); 1');
  await tapUntil('#cx-chip', () => page('document.querySelector(".cx-sheet") ? 1 : null'));
  await sleep(500);
  shot('chip-sheet-dark.png');
  await tapPage('[data-act="cx-reconnect"]');
  const recon = await until(async () => { const v = JSON.parse(await page('JSON.stringify(window.__cx)') || '[]'); return v.includes('reconnecting') && v[v.length - 1] === 'up' ? v : null; }, 15000, 500);
  check(recon, 'the details sheet\'s Reconnect reconnects (reconnecting, then up)', JSON.stringify(recon));

  // ------------------------------------------------------------ 8. pictures in light
  await page('localStorage.setItem("mc.theme", JSON.stringify("light")); location.reload()');
  adb('shell', 'cmd', 'uimode', 'night', 'no');
  await sleep(3500);
  await until(() => page('document.querySelector("#bnav .pn-d") ? 1 : null'), 15000);
  await openProject('portfolio');
  await sleep(1500);
  shot('home-chip-tapped-light.png');
  await toAllN();
  await tapPage('#pchips [data-idle-open]');
  await sleep(1000);
  shot('home-idle-sheet-light.png');
  await page('document.querySelector("[data-idle-close].bs-done").click()');
  await page(`location.hash = "#/desk/live/" + encodeURIComponent(${JSON.stringify(`portfolio/ravenry:${WIDE}`)}); 1`);
  await sleep(1500);
  shot('live-full-keybar-light.png');
  await tapPage('#pbar [data-act="pn-back"]');
  await openCall('recipe-box');
  await until(() => page('document.querySelector(":is(#dk, #dk-ch) [data-dk=approve]") ? 1 : null'), 10000);
  await sleep(1200);
  await page('document.querySelector(":is(#dk, #dk-ch) [data-dk=approve]").scrollIntoView({ block: "center" })');
  await sleep(500);
  shot('card-approve-light.png');
  // Run from the card on the Desk: the fingerprint prompt first, then the command runs.
  const runId = await page('document.querySelector(":is(#dk, #dk-ch) [data-dk=approve]").dataset.dkCp');
  await tapPage(`:is(#dk, #dk-ch) [data-dk="approve"][data-dk-cp="${runId}"]`);
  const prompt = await until(() => find((n) => n.pkg === 'com.android.systemui' && /fingerprint|Run this command/i.test(n.text || n.desc)), 15000, 700);
  const notYet = (await (await fetch(`${HUB}/api/checkpoints?all`)).json()).checkpoints.find((x) => x.id === runId);
  adb('emu', 'finger', 'touch', '1');
  const ran = await until(async () => { const c = (await (await fetch(`${HUB}/api/checkpoints?all`)).json()).checkpoints.find((x) => x.id === runId); return c && c.state !== 'open' ? c : null; }, 20000, 500);
  check(prompt && notYet && notYet.state === 'open' && ran && ran.answer && ran.answer.approved && ran.answer.by === 'phone', 'Run in the command\'s card asks for the fingerprint first (nothing sent before), then the command runs', JSON.stringify(ran && ran.answer));
  await sleep(1500);
  const after = await page('JSON.stringify({ path: location.pathname, hash: location.hash })');
  console.log('after Run:', after);
  // The board again from its start (the prompt's window came and went over it).
  await page('location.replace("/")');
  await until(() => page('document.querySelector("#bnav .pn-d") ? 1 : null'), 15000, 500);
  await openProject('weather-widget');
  await tapUntil('#dk .pp-tools [data-act="ps-new"]', () => page('document.querySelector("#ps-text") ? 1 : null'), 8000);
  await sleep(500);
  shot('newsession-on-light.png');
  await page('(document.querySelector("#modal .m-back") || {}).click?.(); 1');
  await tapUntil('#bnav [data-pnav="more"]', () => page('document.querySelector("#pn-more .pn-li") ? 1 : null')).then(() => tapUntil('#pn-more [data-more="pages"]', () => page('document.querySelector("#pn-pages .pn-li") ? 1 : null')));
  await sleep(500);
  shot('menu-pages-light.png');
  await tapUntil('#pn-pages [data-view^="page/"]', () => page('document.querySelector("#pv-t") ? 1 : null'));
  await sleep(1500);
  shot('menu-page-light.png');
  await tapUntil('#bnav [data-pnav="desk"]', async () => ((await navOn()) === 'desk' ? 1 : null)).then(() => tapUntil('#dk [data-dk-all]', async () => ((await navOn()) === 'projects' ? 1 : null)));
  await tapUntil('#bnav [data-pnav="more"]', () => page('document.querySelector("#pn-more .pn-li") ? 1 : null'));
  await sleep(400);
  shot('menu-more-light.png');

  // ------------------------------------------------------------ 9. settings and Sign out
  await tapPage('#pn-more [data-act="pn-app"]');
  await until(() => page('location.hash === "#/settings" && document.querySelector(".setr.red") ? 1 : null'), 10000);
  await sleep(1200);
  shot('settings-light.png');
  await tapPage('.setr.red');
  await until(() => page('document.querySelector(".sheet .sheet-r.danger") ? 1 : null'), 5000);
  const r = await rectOf('.sheet .sheet-r.danger');
  adb('logcat', '-c');
  // The Mac out of reach: the phone in airplane mode while it signs out.
  adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable');
  await sleep(2500);
  const tapAt = Date.now();
  adb('shell', 'input', 'tap', String(Math.round(r.x + r.w / 2)), String(Math.round(r.y + r.h / 2)));
  const pairUp = await until(() => (/mResumedActivity.*PairActivity|topResumedActivity.*PairActivity/.test(adb('shell', 'dumpsys', 'activity', 'activities')) ? Date.now() : null), 10000, 100);
  const shown = (adb('logcat', '-d', '-s', 'ActivityTaskManager').match(/Displayed dev\.ravenry\.app\/\.PairActivity[^+]*\+(\d+)s?(\d+)?ms/) || []);
  const ms = pairUp ? pairUp - tapAt : null;
  check(ms !== null && ms < 1500, 'Sign out changes the screen on the tap: the pairing screen shows', `${ms} ms from the tap (adb and dumpsys included)${shown[0] ? `; Android: ${shown[0].replace(/^.*Displayed /, '')}` : ''}`);
  await sleep(4000);
  const listed = ((await (await fetch(`${HUB}/api/phone/devices`)).json()).devices || []).some((x) => x.platform === 'android');
  const onAt = Date.now();
  adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable');
  const gone = await until(async () => { const d = await (await fetch(`${HUB}/api/phone/devices`)).json(); return !(d.devices || []).some((x) => x.platform === 'android') ? Date.now() : null; }, 60000, 300);
  check(listed && gone, 'with the Mac out of reach the device stays on the hub; back in reach, the retried unpair revokes it (its token then gets 401: phone-app-test, a phone signing itself out)', gone ? `still listed ${Math.round((onAt - tapAt) / 1000)} s after the tap in airplane mode; revoked ${Math.round((gone - onAt) / 100) / 10} s after the network came back` : 'still listed');
  await sleep(1000);
  shot('pair-after-signout-light.png');
  }
} catch (e) {
  console.error(e);
  try { fs.writeFileSync(path.join(OUT, 'error.png'), adbBin('exec-out', 'screencap', '-p')); } catch { /* gone */ }
  // What Android said up to it (the app's, the WebView's, the system's), to read why a screen never came.
  try { fs.writeFileSync(path.join(OUT, 'error-logcat.txt'), adb('logcat', '-d', '-v', 'time')); } catch { /* gone */ }
  results.push({ ok: false, what: String(e.message || e) });
} finally {
  // Nothing of the run outside the board's folder: every pane's folder in it,
  // and this repository's worktrees, ravenry/* branches and the folders beside
  // it as they were (2026-12-07: a New session made a worktree of this source
  // tree beside the checkout). Said loudly, and a FAIL.
  let outside = [];
  if (panesNow) { try { outside = panesNow().filter((p) => !isInside(WORK, p.cwd)).map((p) => `the pane ${p.id}'s folder ${p.cwd}`); } catch { /* the daemon gone */ } }
  if (!args.includes('--keep')) {
    try { adb('shell', 'am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', 'exit'); } catch { /* gone */ }
    if (emu) { try { adb('emu', 'kill'); } catch { /* gone */ } await sleep(3000); try { emu.kill('SIGTERM'); } catch { /* gone */ } }
    if (demo) { demo.kill('SIGTERM'); await sleep(2500); }
  }
  const leaks = [...outside, ...repoChanges(MARKS), ...strayWorktrees(path.join(WORK, 'hub', 'home', '.ravenry'), WORK)];
  for (const l of leaks) console.error(`LEAK ${l}`);
  check(!leaks.length, 'nothing of the run outside the board\'s own folder: every pane\'s folder in it, this repository\'s worktrees, ravenry/* branches and the folders beside it unchanged', leaks.length ? leaks.join('; ') : `${MARKS.worktrees.length} worktrees, ${MARKS.branches.length} ravenry/* branches, as before`);
  const fails = results.filter((x) => !x.ok).length;
  console.log(`${results.length - fails} pass, ${fails} fail in ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exitCode = fails ? 1 : 0;
}
