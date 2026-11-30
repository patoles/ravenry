#!/usr/bin/env node
// The phone's file menu in the Android app (the attach picture A: the chat's
// photo button opens "its photos, the camera or a file"), on a headless
// emulator: the app's instrumented ChooserTest (apps/android/app/src/
// androidTest/.../ChooserTest.kt) calls the WebView's file chooser as the
// chat's photo button does (an input with no accept, several files) and
// reads Android's chooser on screen: the phone's photos and Camera beside
// Files, the photos opening from it; an input for PDFs
// only opens the files alone; a photo taken comes back as its bytes; Back
// gives the page nothing. The chooser's picture lands in OUT.
//
//   (cd ../android && ./gradlew assembleDebug assembleDebugAndroidTest)
//   node tools/chooser-android.mjs <outDir> [--port 5592] [--avd ravenry-pixel]
//
// Only an emulator: it starts its own, headless (-no-window), read-only, on
// the port given, names it on every adb command (`-s emulator-<port>`),
// checks it says ro.kernel.qemu=1, and stops it at the end. Never a phone.
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(args[0] && !args[0].startsWith('--') ? args[0] : path.join(HERE, '..', '.tmp', 'chooser-android'));
const PORT = Number(opt('--port', '5592'));
const AVD = opt('--avd', 'ravenry-pixel');
const SERIAL = `emulator-${PORT}`;
const SDK = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'Library/Android/sdk');
const ADB = path.join(SDK, 'platform-tools', 'adb');
const EMULATOR = path.join(SDK, 'emulator', 'emulator');
const BUILT = path.join(REPO, 'apps', 'android', 'app', 'build', 'outputs', 'apk');
const APK = path.join(BUILT, 'debug', 'app-debug.apk');
const TEST_APK = path.join(BUILT, 'androidTest', 'debug', 'app-debug-androidTest.apk');
const APP = 'dev.ravenry.app';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms, every = 500) { const end = Date.now() + ms; for (;;) { const v = await Promise.resolve().then(fn).catch(() => null); if (v || Date.now() > end) return v; await sleep(every); } }
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (!ok) failed++; };
const adb = (...a) => execFileSync(ADB, ['-s', SERIAL, ...a], { encoding: 'utf8', timeout: 180000, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
let emu = null;
try {
  for (const f of [APK, TEST_APK]) if (!fs.existsSync(f)) throw new Error(`build it first: ${f}`);
  emu = spawn(EMULATOR, ['-avd', AVD, '-port', String(PORT), '-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot', '-read-only'], { stdio: 'ignore' });
  const up = await until(() => { try { return adb('shell', 'getprop', 'sys.boot_completed').trim() === '1'; } catch { return false; } }, 240000, 2000);
  if (!up) throw new Error(`${SERIAL} did not boot`);
  if (adb('shell', 'getprop', 'ro.kernel.qemu').trim() !== '1') throw new Error(`${SERIAL} does not say ro.kernel.qemu=1: not an emulator`);
  adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
  adb('shell', 'wm', 'dismiss-keyguard');
  for (const f of [APK, TEST_APK]) {
    try { adb('install', '-r', '-t', f); } catch (x) { if (!/INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(String(x.stderr || x.message))) throw x; adb('uninstall', f === APK ? APP : `${APP}.test`); adb('install', '-t', f); }
  }
  const camApp = adb('shell', 'cmd', 'package', 'query-activities', '-a', 'android.media.action.IMAGE_CAPTURE').match(/packageName=\S+/g) || [];
  check('emulator_has_a_camera_app', camApp.length > 0, camApp.join(' '));
  let run = '';
  try { run = adb('shell', 'am', 'instrument', '-w', '-r', '-e', 'class', `${APP}.ChooserTest`, `${APP}.test/androidx.test.runner.AndroidJUnitRunner`); } catch (x) { run = String(x.stdout || '') + String(x.stderr || x.message); }
  fs.writeFileSync(path.join(OUT, 'chooser-android.log'), run);
  const tests = [...run.matchAll(/INSTRUMENTATION_STATUS: test=(\w+)[\s\S]*?INSTRUMENTATION_STATUS_CODE: (-?\d+)/g)].map((m) => [m[1], Number(m[2])]);
  const ends = {};
  for (const [t, code] of tests) if (code !== 1) ends[t] = code;
  for (const t of ['thePhotoButtonOpensTheMenuWithTheCamera', 'anInputForPdfsOnlyOpensTheFilesAlone', 'aPhotoTakenComesBackToThePage']) {
    const why = (run.split(`test=${t}`).slice(1).join('').match(/stack=([^\n]+(?:\n\t[^\n]+){0,3})/) || [])[1] || '';
    check(`android_${t}`, ends[t] === 0, ends[t] === 0 ? '' : `code ${ends[t]} ${why}`);
  }
  check('android_instrumentation_ok', /OK \(3 tests\)/.test(run), (run.match(/(OK \(\d+ tests?\)|FAILURES!!![\s\S]{0,200})/) || [''])[0]);
  try {
    const png = execFileSync(ADB, ['-s', SERIAL, 'exec-out', 'run-as', APP, 'cat', 'files/chooser.png'], { maxBuffer: 64 << 20, timeout: 30000 });
    if (png.length > 1000) fs.writeFileSync(path.join(OUT, 'android-chooser.png'), png);
    check('android_chooser_picture', png.length > 1000, `${png.length} bytes`);
    const ph = execFileSync(ADB, ['-s', SERIAL, 'exec-out', 'run-as', APP, 'cat', 'files/photos.png'], { maxBuffer: 64 << 20, timeout: 30000 });
    if (ph.length > 1000) fs.writeFileSync(path.join(OUT, 'android-photos.png'), ph);
    const words = execFileSync(ADB, ['-s', SERIAL, 'exec-out', 'run-as', APP, 'cat', 'files/chooser.txt'], { encoding: 'utf8', timeout: 30000 });
    fs.writeFileSync(path.join(OUT, 'android-chooser-words.txt'), words);
    console.log(`  the chooser said: ${words.split('\n').join(' | ')}`);
  } catch (x) { check('android_chooser_picture', false, x.message); }
} catch (e) {
  check('ran', false, e.stack || e.message);
} finally {
  try { if (emu) execFileSync(ADB, ['-s', SERIAL, 'emu', 'kill'], { timeout: 20000, stdio: 'ignore' }); } catch { /* gone */ }
  try { emu?.kill(); } catch { /* gone */ }
}
console.log(`chooser-android: ${results.length} checks, ${failed} failed; output in ${OUT}`);
process.exit(failed ? 1 : 0);
