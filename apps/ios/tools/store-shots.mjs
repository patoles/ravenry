#!/usr/bin/env node
// The App Store's screenshots, from the real app's demo on a simulator,
// headless (`xcrun simctl boot`, never Simulator.app): dark, the status bar
// at 9:41 with a full battery, numbered in the store's order.
//
//   node tools/store-shots.mjs --udid <booted simulator> --out <dir> [--prefix iphone] [--sideways]
//
// It builds the app (scripts/build.sh), runs Tests/RavenryUITests/StoreShots
// (which opens the demo and does the finger work), drives the board by
// script in its page (TestDrive) and takes each picture with `simctl io
// screenshot` into <out>/<prefix>-<n>-<name>.png. It fails (exit 1) when a
// moment was not reached. A simulator of the size
// the store asks for: iPhone 17 Pro Max (1320 x 2868) or iPad Pro 13-inch
// (2064 x 2752).
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { opaquePng } from '../../../tools/png-opaque.mjs';

const IOS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const UDID = opt('--udid');
const OUT = path.resolve(opt('--out', path.join(IOS, 'build', 'store-shots')));
const PREFIX = opt('--prefix', 'iphone');
if (!UDID) { console.error('give --udid of a booted simulator'); process.exit(2); }
const SIG = path.join(IOS, 'build', `store-sig-${UDID}`);
fs.rmSync(SIG, { recursive: true, force: true });
fs.mkdirSync(path.join(SIG, 'drive'), { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const simctl = (...a) => execFileSync('xcrun', ['simctl', ...a], { encoding: 'utf8' });
const env = { ...process.env };
for (const k of ['RAVENRY_SOCKET', 'RAVENRY_PANE', 'RAVENRY_HUB_URL']) delete env[k];

// A line of script in the board's page; its answer as JSON text.
let n = 0;
async function js(code, secs = 8) {
  const base = path.join(SIG, 'drive', `${++n}`);
  fs.writeFileSync(base + '.tmp', code);
  fs.renameSync(base + '.tmp', base + '.js');
  for (let i = 0; i < secs * 10; i++) { await sleep(100); if (fs.existsSync(base + '.out')) return fs.readFileSync(base + '.out', 'utf8'); }
  return null;
}
async function until(secs, code) { for (let i = 0; i < secs * 4; i++) { if ((await js(code)) === 'true') return true; await sleep(250); } return false; }
// What only a finger does (StoreShots.swift): its answer.
async function cmd(line, secs = 30) {
  fs.rmSync(path.join(SIG, 'ack'), { force: true });
  fs.writeFileSync(path.join(SIG, 'cmd.tmp'), line);
  fs.renameSync(path.join(SIG, 'cmd.tmp'), path.join(SIG, 'cmd'));
  for (let i = 0; i < secs * 10; i++) { await sleep(100); const p = path.join(SIG, 'ack'); if (fs.existsSync(p)) { const a = fs.readFileSync(p, 'utf8'); fs.rmSync(p); return a; } }
  return 'no answer';
}
const shots = [];
function shot(k, name) {
  const to = path.join(OUT, `${PREFIX}-${k}-${name}.png`);
  execFileSync('xcrun', ['simctl', 'io', UDID, 'screenshot', to], { stdio: 'ignore' });
  // No alpha channel: the store refuses one.
  opaquePng(to);
  shots.push(to);
  console.log(to);
}
const click = (sel) => js(`const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true;`);

execFileSync(path.join(IOS, 'scripts', 'build.sh'), [], { env, stdio: ['ignore', 'ignore', 'inherit'] });
try { simctl('uninstall', UDID, 'dev.ravenry.ios'); } catch { /* not there */ }
simctl('ui', UDID, 'appearance', 'dark');
simctl('status_bar', UDID, 'override', '--time', '9:41', '--batteryState', 'charged', '--batteryLevel', '100', '--wifiBars', '3', '--cellularMode', 'notSupported', '--operatorName', '');

const test = spawn('xcodebuild', ['-project', path.join(IOS, 'Ravenry.xcodeproj'), '-scheme', 'RavenryE2E', '-configuration', 'Debug',
  '-destination', `id=${UDID}`, '-derivedDataPath', path.join(IOS, 'build', 'DerivedData'),
  '-only-testing:RavenryUITests/StoreShots/testTheDemoForTheStore', 'test', '-quiet'],
{ env: { ...env, TEST_RUNNER_RAVENRY_STORE_SHOTS: '1', TEST_RUNNER_RAVENRY_SIG: SIG }, stdio: ['ignore', fs.openSync(path.join(SIG, 'test.log'), 'w'), fs.openSync(path.join(SIG, 'test.err'), 'w')] });
let exited = false;
test.on('exit', () => { exited = true; });
for (let i = 0; i < 600 && !fs.existsSync(path.join(SIG, 'ready')); i++) { if (exited) break; await sleep(500); }
if (!fs.existsSync(path.join(SIG, 'ready'))) { console.error(`the test did not open the demo (${SIG}/test.log)`); test.kill(); process.exit(1); }
let failed = 0;
const ok = (what, v) => { if (!v) { failed++; console.error(`store-shots: ${what}`); } return v; };
ok('the demo board', await until(30, "return !!document.querySelector('.rv-demo') && document.body.innerText.includes('paper-boat');"));
// --sideways: an iPad turned, which draws the Mac's Desk carried over (docs/NAVIGATION.md, "The iPad"); simctl takes
// the pictures sideways too.
const SIDEWAYS = args.includes('--sideways');
// Turned each time: a simulator keeps the way it was left.
ok('the way it is held', (await cmd(SIDEWAYS ? 'sideways' : 'upright')) === 'ok');
await sleep(1500);
// Sideways: the sidebar, the top bar and the Desk in the middle, never the old wide board (its tabs, its project
// list, its project view, the live screen's keys). Upright: the phone's board.
const PAD = "const v = (s) => [...document.querySelectorAll(s)].some((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'); const pad = document.querySelector('#mc').classList.contains('ipd') && v('#ipd-side .ipd-row') && v('#ipd-head .ipd-title'); const old = v('#views') || v('#list') || v('#pchips') || v('#sheet .lv') || v('#d-strip') || v('.kb, [data-ls=\"keys\"], .ls-kb');";
const layout = (secs = 8) => until(secs, SIDEWAYS ? `${PAD} return pad && !old;` : "return !document.querySelector('#mc').classList.contains('ipd');");
ok(SIDEWAYS ? 'the Desk carried over' : 'the phone\'s board', await layout(15));

// The pictures, numbered in the store's order (docs/store/apple/UPLOAD.md),
// taken in the order the demo allows: its question comes once, 6 s in, with
// its alert; the pick last, since it is answered on its own screen. The same
// moments on the phone (navigation picture A) and on the iPad sideways (the
// Mac's Desk carried over, its sidebar and top bar on each): 1 the Desk as
// it first meets a person, its calls new, the question open on top, its
// plan usage (the phone's card, the iPad's top bar chip; on the iPad
// Working beside Your calls); 2 the question as its alert opens it, alone,
// the recommended mark on Ship it; 3 the pick, B with the spray circled and
// a note; 4 the command to approve; 5 the question's alert; 6 a session's
// chat with words written to it (on the iPad the panel on the right, the
// Desk beside it).
const callAlone = async (id) => { await js(`location.hash = '#/desk/cp:' + ${JSON.stringify(id)}; return true;`); };
const ids = JSON.parse(await js('return { ask: window.ravenryDemo.sample.ask, approve: window.ravenryDemo.sample.approve, pick: window.ravenryDemo.sample.pick };'));

// 5. The question (notes-app) as its alert shows it, with its answers.
ok('the question', await until(20, 'return window.ravenryDemo.asked();'));
const banner = await cmd('banner Demo: notes-app needs you');
if (ok(`the alert (${banner})`, banner === 'ok')) { await sleep(800); shot(5, 'alert'); }
await cmd('front');
await sleep(1000);

// 1. The Desk as it first meets a person: its calls new, the newest (the question) open on top, then the others
// and Working under them (beside them on the iPad); nothing opened yet, so nothing under "Seen, still waiting".
await js('window.scrollTo(0, 0); return true;');
const usage = SIDEWAYS ? '#ipd-head .ipd-usage' : '#dk .dk-usage:not(.none)';
ok('the Desk, its calls new', await until(8, `const c = document.querySelector('#dk .dk-card'); return !!c && c.dataset.dkCard === 'cp:${ids.ask}' && !c.classList.contains('dk-fold') && !document.querySelector('#dk-seen') && !!document.querySelector('${usage}');`));
await sleep(1200);
ok('the layout on the Desk', await layout());
shot(1, 'desk');

// 2. The question alone, as a tap on its alert opens it (the notification picture A).
await callAlone(ids.ask);
ok('the question alone', await until(8, `return !!document.querySelector('#dk [data-dk="choice"][data-dk-cp="${ids.ask}"]') && !!document.querySelector('#dk .rline');`));
await js('window.scrollTo(0, 0); return true;');
await sleep(2600);
ok('the layout on the question', await layout());
shot(2, 'question');

// 4. The command to approve: recipe-box's, Ravenry's guess, Approve (Face ID first) and Deny.
await callAlone(ids.approve);
ok('the command alone', await until(8, `return !!document.querySelector('#dk [data-dk="approve"][data-dk-cp="${ids.approve}"]');`));
await js('window.scrollTo(0, 0); return true;');
await sleep(2600);
ok('the layout on the command', await layout());
shot(4, 'approve');
await click('#dk [data-dk="one-desk"]');
await sleep(1000);

// 6. weather-widget's chat with words written in its box: on the phone from its row on its project's page; on the
// iPad from its Working row on the Desk, the chat the panel on the right and the Desk beside it.
if (SIDEWAYS) {
  await js("location.hash = '#/desk'; return true;");
  await sleep(800);
  ok('weather-widget\'s Working row', (await js("const b = [...document.querySelectorAll('#dk .dk-mv[data-dk=\"chat\"]')].find((x) => /weather-widget/.test(x.textContent)); if (!b) return false; b.click(); return true;")) === 'true');
} else {
  await js("location.hash = '#/desk/project/weather-widget'; return true;");
  ok('weather-widget\'s page', await until(8, "return !!document.querySelector('[data-pp-session] .pp-ses-b');"));
  await click('[data-pp-session] .pp-ses-b');
}
ok('its chat', await until(10, `const c = document.querySelector('#dk-chat'); return !!c && !c.hidden && /Cache the forecast calls/.test(c.innerText)${SIDEWAYS ? " && document.querySelector('#mc').classList.contains('ipd-panel') && !document.querySelector('#dk').hidden" : ''};`));
await js("const t = [...document.querySelectorAll('#dk-ch-foot textarea')].find((x) => x.offsetParent); if (!t) return false; t.value = 'Keep the last forecast on screen when the provider is down.'; t.dispatchEvent(new Event('input', { bubbles: true })); window.scrollTo(0, 0); return true;");
await sleep(1500);
ok('the layout with the chat', await layout());
shot(6, 'chat');
if (SIDEWAYS) await click('#dk-ch-head [data-ipd="close"]');
await js("location.hash = '#/desk'; return true;");
await sleep(1000);

// 3. The pick: three renders, B, the spray circled and a note pinned to it.
await callAlone(ids.pick);
await sleep(1200);
await click(`#dk [data-dk="compare"][data-dk-cp="${ids.pick}"]`);
ok('the pick', await until(10, "return document.querySelectorAll('.ptrack img').length === 3 && [...document.querySelectorAll('.ptrack img')].every((i) => i.complete && i.naturalWidth > 0);"));
await js("const t = document.querySelector('.ptrack'); t.scrollLeft = t.clientWidth; return true;");
ok('B', await until(5, 'return /B, 2 of 3/.test(document.body.innerText);'));
await js("[...document.querySelectorAll('button')].find((x) => /Circle a part/.test(x.textContent)).click(); return true;");
await sleep(1200);
// A ring round the spray, drawn as a finger draws it (pointer events on the picture's stage).
ok('the circle', (await js(`
  const st = document.querySelector('.pzv-stage'); const img = st && st.querySelector('img');
  if (!img) return false;
  const r = img.getBoundingClientRect(), cx = r.left + 0.545 * r.width, cy = r.top + 0.33 * r.height, rad = 0.1 * r.width;
  const at = (k) => ({ clientX: cx + rad * Math.cos(k) * 1.15, clientY: cy + rad * Math.sin(k), pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true });
  st.dispatchEvent(new PointerEvent('pointerdown', at(-2)));
  for (let k = -2; k <= -2 + 2 * Math.PI * 1.04; k += 0.12) st.dispatchEvent(new PointerEvent('pointermove', at(k)));
  st.dispatchEvent(new PointerEvent('pointerup', at(-2 + 2 * Math.PI * 1.04)));
  return true;`)) === 'true');
await sleep(1000);
await js("const f = document.querySelector('.pnote'); if (!f) return false; f.value = 'This, but less spray at the bow. It hides the boat.'; f.dispatchEvent(new Event('input', { bubbles: true })); f.blur(); return true;");
await sleep(1000);
shot(3, 'pick');
const misses = await js('return window.ravenryDemo ? window.ravenryDemo.misses : [];');
ok(`the demo answered every request (${misses})`, misses === '[]');

await cmd('done');
for (let i = 0; i < 120 && !exited; i++) await sleep(500);
simctl('status_bar', UDID, 'clear');
console.log(`${shots.length} pictures in ${OUT}`);
if (failed) process.exit(1);
