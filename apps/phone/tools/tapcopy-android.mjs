#!/usr/bin/env node
// A tap on selected text copies it, in the Android app's own WebView, on a
// headless emulator (2026-12-01, on the phone: "tapping highlighted text
// should copy it, like it used to work in the console version"). The app
// pairs with the made-up board of desk-board.mjs and opens a session's chat;
// then, as the person, by touch only:
//
//   0. a tap on code copies it (2026-12-03, on his phone, a reply's
//      "! sh launch-sq.sh" block: "Didn't you fix the tap to copy
//      already?"): a tap on a reply's code block, on code in a sentence and
//      on a waiting card's command each puts exactly that code on the
//      phone's clipboard, read back with Android's own Paste; the code
//      says Copied with its check, ringed green; the chat stays and the
//      card waits;
//   1. a hold on a word of Claude's reply selects it (the phone's own
//      selection, its handles and menu);
//   2. a tap on the highlight copies it: "Copied" shows, the selection goes,
//      the chat stays (no link or card opens);
//   3. the phone's clipboard has the word: the reply box takes it from
//      Android's own Paste (KEYCODE_PASTE), and is emptied again;
//   4. a tap on the reply with nothing selected copies nothing;
//   5. a hold, then the system's own Copy in its menu: the clipboard has the
//      word (read the same way).
//
// Pictures in OUT: the word selected in the reply, the words copied
// flashing green after the tap.
//
//   (cd ../android && ./gradlew assembleDebug)
//   node tools/tapcopy-android.mjs <outDir> [--port 5596] [--avd ravenry-pixel]
//
// Only an emulator: it starts its own, headless (-no-window), read-only, on
// the port given, names it on every adb command (`-s emulator-<port>`),
// checks it says ro.kernel.qemu=1, and stops it at the end. Never a phone.
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runDir } from './run-dir.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const REPO = path.resolve(APP_DIR, '..', '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(args[0] && !args[0].startsWith('--') ? args[0] : path.join(APP_DIR, '.tmp', 'tapcopy-android'));
const PORT = Number(opt('--port', 5596));
const SERIAL = `emulator-${PORT}`;
const AVD = opt('--avd', 'ravenry-pixel');
const SDK = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'Library/Android/sdk');
const ADB = path.join(SDK, 'platform-tools', 'adb');
const EMULATOR = path.join(SDK, 'emulator', 'emulator');
const APK = path.resolve(opt('--apk', path.join(REPO, 'apps/android/app/build/outputs/apk/debug/app-debug.apk')));
const APP = 'dev.ravenry.app';
const CODE = { block: '! sh launch-sq.sh', inline: 'git checkout 423426c6' };
if (!fs.existsSync(APK)) { console.error(`missing the debug APK (./gradlew assembleDebug in apps/android): ${APK}`); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function until(fn, ms = 15000, every = 300) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (!ok) failed++; };
const adb = (...a) => execFileSync(ADB, ['-s', SERIAL, ...a], { encoding: 'utf8', timeout: 120000, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
const adbBin = (...a) => execFileSync(ADB, ['-s', SERIAL, ...a], { timeout: 60000, maxBuffer: 64 << 20 });

let board = null, emu = null;
try {
  const { startDeskBoard, ASK } = await import('./desk-board.mjs');
  board = await startDeskBoard(runDir('rvtc-'), { env: { RAVENRY_PHONE_HOSTS: '10.0.2.2', RAVENRY_PHONE_PORT: String(await freePort()) } });
  const { hub } = board;
  const r = await fetch(`${hub.url}/api/phone/access`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
  const card = await r.json();
  if (!r.ok || !card.app) throw new Error(`phone access did not turn on: ${JSON.stringify(card)}`);
  const st = await hub.state();
  const ask = (st.checkpoints || []).find((c) => c.state === 'open' && c.kind === 'ask' && c.surfaceId);
  if (!ask) throw new Error('no ask on the board');
  const CHAT = `${ask.projectId}/${ask.surfaceId}`;
  // A reply of Claude's with code in it, as in his chat (the firefret session, 2026-12-03): a command alone in a
  // block, code in a sentence.
  const tr = hub.transcript(ask.projectId);
  if (!tr) throw new Error(`no transcript for ${ask.projectId}`);
  fs.appendFileSync(tr, JSON.stringify({ type: 'assistant', cwd: path.join(hub.root, ask.projectId), sessionId: path.basename(tr, '.jsonl'), isSidechain: false, uuid: `tapcopy-${Date.now()}`, timestamp: new Date().toISOString(), message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'text', text: `The fixes are committed and built. Run this to deploy:\n\n\`\`\`\n${CODE.block}\n\`\`\`\n\nIf anything goes wrong, the rollback is \`${CODE.inline}\`, the current live version.` }], usage: { input_tokens: 6, output_tokens: 40 } } }) + '\n');

  // ------------------------------------------------------------ the emulator
  emu = spawn(EMULATOR, ['-avd', AVD, '-port', String(PORT), '-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot', '-read-only'], { stdio: 'ignore' });
  await until(() => { try { return adb('shell', 'getprop', 'sys.boot_completed').trim() === '1'; } catch { return false; } }, 240000, 2000);
  if (adb('shell', 'getprop', 'ro.kernel.qemu').trim() !== '1') throw new Error(`${SERIAL} does not say ro.kernel.qemu=1: not an emulator`);
  console.log(`${SERIAL} booted, API ${adb('shell', 'getprop', 'ro.build.version.sdk').trim()}`);
  adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
  adb('shell', 'wm', 'dismiss-keyguard');
  adb('shell', 'settings', 'put', 'system', 'screen_off_timeout', '1800000');
  try { adb('install', '-r', APK); } catch (x) { if (!/INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(String(x.stderr || x.message))) throw x; adb('uninstall', APP); adb('install', APK); }
  adb('shell', 'pm', 'clear', APP);
  adb('shell', 'pm', 'grant', APP, 'android.permission.POST_NOTIFICATIONS');
  adb('shell', 'cmd', 'uimode', 'night', 'yes');

  function screen() {
    for (let i = 0; i < 4; i++) {
      try {
        adb('shell', 'uiautomator', 'dump', '/sdcard/rv-ui.xml');
        const xml = adb('exec-out', 'cat', '/sdcard/rv-ui.xml');
        return [...xml.matchAll(/<node [^>]*>/g)].map((m) => {
          const g = (k) => ((new RegExp(` ${k}="([^"]*)"`).exec(m[0]) || [])[1] || '').replace(/&amp;/g, '&');
          const b = (/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(g('bounds')) || [0, 0, 0, 0, 0]).slice(1).map(Number);
          return { text: g('text'), desc: g('content-desc'), cls: g('class'), pkg: g('package'), b, x: (b[0] + b[2]) >> 1, y: (b[1] + b[3]) >> 1 };
        });
      } catch { /* moving */ }
    }
    return [];
  }
  // The system's selection menu is a window of its own: read every window's nodes.
  function menuNodes() {
    try {
      adb('shell', 'uiautomator', 'dump', '--windows', '/sdcard/rv-uw.xml');
      const xml = adb('exec-out', 'cat', '/sdcard/rv-uw.xml');
      return [...xml.matchAll(/<node [^>]*>/g)].map((m) => {
        const g = (k) => ((new RegExp(` ${k}="([^"]*)"`).exec(m[0]) || [])[1] || '');
        const b = (/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(g('bounds')) || [0, 0, 0, 0, 0]).slice(1).map(Number);
        return { text: g('text'), desc: g('content-desc'), x: (b[0] + b[2]) >> 1, y: (b[1] + b[3]) >> 1 };
      }).filter((n) => ['Copy', 'Share', 'Select all'].includes(n.text || n.desc));
    } catch (e) { return [{ text: `(no dump: ${String(e.stderr || e.message).trim().slice(0, 120)})` }]; }
  }
  const menuNow = () => menuNodes().map((n) => n.text || n.desc);
  const find = (want, nodes = screen()) => nodes.find((n) => (typeof want === 'function' ? want(n) : n.text === want || n.desc === want)) || null;
  const shot = (name) => { const f = path.join(OUT, name); fs.writeFileSync(f, adbBin('exec-out', 'screencap', '-p')); return f; };
  async function page(expression) {
    const pid = adb('shell', 'pidof', APP).trim();
    if (!pid) return null;
    const port = adb('forward', 'tcp:0', `localabstract:webview_devtools_remote_${pid}`).trim();
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const pg = pages.find((p) => p.type === 'page' && /^https:\/\/appassets\.androidplatform\.net\//.test(p.url) && !/\/phone\//.test(p.url));
      if (!pg) return null;
      const ws = new WebSocket(pg.webSocketDebuggerUrl);
      await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
      const reply = new Promise((ok) => { ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) ok(m.result && m.result.result ? m.result.result.value : null); }; });
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
      const v = await Promise.race([reply, sleep(6000).then(() => null)]);
      ws.close();
      return v;
    } catch { return null; } finally {
      try { adb('forward', '--remove', `tcp:${port}`); } catch { /* gone */ }
    }
  }
  let webAt = null;
  const webView = () => { const w = find((n) => n.cls === 'android.webkit.WebView'); if (w) webAt = w; return webAt; };
  // A page point (CSS px) on the emulator's screen (px).
  const toScreen = (p) => { const w = webView(); return { x: Math.round(w.b[0] + p.x * p.dpr), y: Math.round(w.b[1] + p.y * p.dpr) }; };

  // Pair through the link, as from the Mac's QR code.
  adb('shell', `am start -a android.intent.action.VIEW -d '${card.app.link}' ${APP}`);
  const pairB = await until(() => find('Pair'), 30000, 800);
  if (!pairB) throw new Error('no Pair button');
  adb('shell', 'input', 'tap', String(pairB.x), String(pairB.y));
  const pairedNow = () => until(async () => { const d = await (await fetch(`${hub.url}/api/phone/devices`)).json(); return d && d.devices && d.devices.find((x) => x.platform === 'android'); }, 30000);
  let paired = await pairedNow();
  // A first boot can take the tap before the screen is ready for it (Android 16): Pair pressed again if it is still there.
  if (!paired) {
    shot('pair-not-taken.png');
    const again = find('Pair');
    console.log(`  not paired after 30 s; Pair ${again ? 'pressed again' : 'gone'}; on screen: ${screen().map((n) => n.text || n.desc).filter(Boolean).slice(0, 12).join(' | ')}`);
    if (again) { adb('shell', 'input', 'tap', String(again.x), String(again.y)); paired = await pairedNow(); }
  }
  check('paired', !!paired);
  if (!paired) throw new Error('the app did not pair');
  const deskUp = await until(() => page(`(() => { if (location.hash !== '#/desk') location.hash = '#/desk'; return document.querySelectorAll('#dk .dk-card').length > 0; })()`), 40000, 1000);
  if (!deskUp) throw new Error('the Desk did not show');

  // The session's chat, with a reply of Claude's in it (opened again if the board's first draws took it away).
  await sleep(3000);
  const chatOpen = () => page(`!document.getElementById('dk-chat').hidden && document.querySelectorAll('#dk-ch .ch-it[data-ch-reply] .bb').length > 0`);
  const openChat = async () => {
    for (let i = 0; i < 3; i++) {
      if (await chatOpen()) return true;
      await page(`(() => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = ${JSON.stringify(`s:${CHAT}`)}; document.getElementById('dk').appendChild(b); b.click(); b.remove(); return true; })()`);
      if (await until(chatOpen, 10000, 500)) { await sleep(1500); if (await chatOpen()) return true; }
    }
    return false;
  };
  const chatUp = await openChat();
  check('chat_with_a_reply_open', !!chatUp);
  if (!chatUp) throw new Error('no reply in the chat');
  // What the page says, recorded as it says it (public/notices.js keeps each in window.__notices; "Copied" is said by
  // the words copied, which flash green in place: docs/NOTIFICATIONS.md, nothing floats).
  await page(`(() => { window.__toasts = []; const n = window.__notices || (window.__notices = []); const push = n.push.bind(n); n.push = (...x) => { for (const y of x) window.__toasts.push(y.text); return push(...x); }; return true; })()`);

  // What is on the phone's clipboard: the reply box takes it from Android's own Paste, and is emptied again. The
  // box's right half, at its top: Android's own clipboard preview (13 and later) sits at the screen's foot on the
  // left for a few seconds after a copy, and a tap on it would open its editor.
  // Whether the keyboard is up, as Android says (on Android 16 the whole dump can fail: its line alone).
  function keyboardState() {
    try { return adb('shell', 'dumpsys input_method | grep -E "InputShown"'); } catch (x) { console.log(`  (the keyboard's state not read: ${String(x.stderr || x.message).trim().slice(0, 160)})`); return ''; }
  }
  async function pasted() {
    const boxAt = await page(`(() => { const f = document.querySelector('#dk-ch-foot textarea'); if (!f) return null; f.value = ''; const r = f.getBoundingClientRect(); return { x: r.left + r.width * 0.7, y: r.top + 10, dpr: devicePixelRatio }; })()`);
    if (!boxAt) return null;
    const b = toScreen(boxAt);
    adb('shell', 'input', 'tap', String(b.x), String(b.y));
    await sleep(700);
    adb('shell', 'input', 'keyevent', 'KEYCODE_PASTE');
    const v = await until(() => page(`(() => { const f = document.querySelector('#dk-ch-foot textarea'); return f && f.value ? f.value : null; })()`), 4000, 200);
    await page(`(() => { const f = document.querySelector('#dk-ch-foot textarea'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); f.blur(); return true; })()`);
    await sleep(600);
    // The keyboard down, if the blur left it up (Back with no keyboard would leave the chat).
    if (/(mInputShown|InputShown)=true/.test(keyboardState())) { adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await sleep(800); }
    return v;
  }

  // 0. A tap on code copies it: a reply's code block, code in a sentence, a waiting card's command. Each is tapped
  // as he would (no hold, nothing selected); the phone's clipboard then has exactly that code.
  const codeAt = (expr) => page(`(() => {
    const el = (${expr})();
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    // Its first line's piece: code in a sentence can wrap, and its box then spans words that are not code.
    const r = el.getClientRects()[0] || el.getBoundingClientRect();
    return { text: el.textContent, x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2, dpr: devicePixelRatio };
  })()`);
  const tapCode = async (name, expr, want, more = async () => true) => {
    await page('(() => { getSelection().removeAllRanges(); window.__toasts.length = 0; return true; })()');
    const c0 = await until(() => codeAt(expr), 8000, 400);
    if (!c0) { check(`${name}_on_screen`, false, expr); return; }
    await sleep(600);
    const c = await codeAt(expr);
    const hash0 = await page('location.hash');
    // The ring lasts 1.5 s, about what a read of the page and a picture take on a slow emulator: it is recorded in the
    // page as it starts (the element's text and its check), and read after.
    await page(`(() => { window.__ring = null; const mo = new MutationObserver(() => { const el = document.querySelector('.tc-done'); if (el && !window.__ring) { window.__ring = { text: el.textContent, check: getComputedStyle(el, '::after').content !== 'none' }; mo.disconnect(); } }); mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] }); return true; })()`);
    const p = toScreen(c);
    adb('shell', 'input', 'tap', String(p.x), String(p.y));
    await sleep(350);
    shot(`0-${name}-tapped.png`);
    const said = await until(() => page(`(() => window.__toasts.length && window.__ring ? { toasts: window.__toasts.slice(), ringed: window.__ring.text === ${JSON.stringify(want)} || ${want == null}, check: window.__ring.check, rang: window.__ring.text, sel: String(getSelection()), chat: !document.getElementById('dk-chat').hidden, hash: location.hash } : null)()`), 4000, 150);
    check(`a_tap_on_${name}_says_copied_on_it`, !!said && said.toasts.includes('Copied') && said.ringed && said.check, JSON.stringify(said));
    check(`a_tap_on_${name}_opens_nothing`, !!said && said.chat && said.hash === hash0 && !said.sel.trim() && (await more()), JSON.stringify({ said, hash0 }));
    await sleep(1600);
    const got = await pasted();
    check(`the_phone_clipboard_has_exactly_${name}`, got === want, JSON.stringify({ got, want }));
    console.log(`  clipboard after a tap on ${name}: ${JSON.stringify(got)}`);
  };
  const codeUp = await until(() => page(`!!document.querySelector('#dk-ch .ch-it[data-ch-reply] .md pre.dk-code')`), 15000, 500);
  check('the_reply_with_code_is_in_the_chat', !!codeUp);
  await tapCode('the_reply_code_block', `() => [...document.querySelectorAll('#dk-ch .ch-it[data-ch-reply] .md pre.dk-code')].find((e) => e.textContent === ${JSON.stringify(CODE.block)})`, CODE.block);
  await tapCode('code_in_a_sentence', `() => [...document.querySelectorAll('#dk-ch .ch-it[data-ch-reply] .md code')].find((e) => e.textContent === ${JSON.stringify(CODE.inline)})`, CODE.inline);
  const approveCp = ((await hub.state()).checkpoints || []).find((c) => c.state === 'open' && c.kind === 'approve' && c.projectId === ask.projectId);
  if (approveCp) {
    await tapCode('a_waiting_card_command', `() => document.querySelector('#dk-ch [data-dk-card="cp:${approveCp.id}"] .dk-cmd')`, approveCp.command || null, async () => (((await hub.state()).checkpoints || []).find((c) => c.id === approveCp.id) || {}).state === 'open');
  } else console.log('  (no approve waiting in this chat: its command is not tapped)');
  // This app copies through its own clipboard (the shell's clipboard.write); an app without it (0.1.70 and older)
  // leaves the copy to the page, in this WebView: the same tap with the bridge taken away.
  const bridge = await page('typeof (window.ravenryApp && window.ravenryApp.copy) === "function"');
  check('the_app_gives_the_page_its_clipboard', bridge === true, String(bridge));
  await page('(() => { delete window.ravenryApp.copy; return true; })()');
  await tapCode('the_reply_code_block_with_no_bridge', `() => [...document.querySelectorAll('#dk-ch .ch-it[data-ch-reply] .md pre.dk-code')].find((e) => e.textContent === ${JSON.stringify(CODE.block)})`, CODE.block);
  await page('(() => { window.__toasts.length = 0; return true; })()');
  // A word of the reply, at least six letters, in the screen's middle.
  const target = await until(() => page(`(() => {
    const bb = [...document.querySelectorAll('#dk-ch .ch-it[data-ch-reply] .bb')].pop();
    bb.scrollIntoView({ block: 'center' });
    const w = document.createTreeWalker(bb, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const m = /[A-Za-z]{6,}/.exec(n.data);
      if (!m) continue;
      const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
      const r = rg.getBoundingClientRect();
      if (r.top < 80 || r.bottom > innerHeight - 160) continue;
      return { word: m[0], x: r.left + r.width / 2, y: r.top + r.height / 2, dpr: devicePixelRatio };
    }
    return null;
  })()`), 8000, 500);
  if (!target) throw new Error('no word of the reply on screen');
  await sleep(600);
  const at = toScreen(target);
  const sel = () => page('String(getSelection())');
  const hold = async () => { adb('shell', 'input', 'swipe', String(at.x), String(at.y), String(at.x), String(at.y), '900'); return until(async () => { const s = await sel(); return s && s.trim() ? s : null; }, 4000, 200); };

  // 1. A hold selects the word, with the phone's own handles and menu.
  const held = await hold();
  check('a_hold_selects_a_word_of_the_reply', held && held.trim() === target.word, JSON.stringify({ held, word: target.word }));
  await sleep(700);
  shot('1-reply-word-selected.png');
  console.log(`  the system's menu shows: ${menuNow().join(', ') || 'nothing read'}`);

  // 2. A tap on the highlight copies it: Copied, the selection gone, the chat still open.
  const hash0 = await page('location.hash');
  // The words flash green for 0.9 s, less than a read of the page takes on a slow emulator: the flash is recorded in
  // the page as it starts (its box then), and read after.
  await page(`(() => { window.__flash = null; const mo = new MutationObserver(() => { const f = document.querySelector('.nt-copied'); if (f && !window.__flash) { const r = f.getBoundingClientRect(); window.__flash = { bottom: r.bottom, text: f.textContent.slice(0, 80) }; mo.disconnect(); } }); mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] }); return true; })()`);
  adb('shell', 'input', 'tap', String(at.x), String(at.y));
  const after = await until(() => page(`(() => window.__toasts.length && window.__flash ? { toasts: window.__toasts.slice(), sel: String(getSelection()), chat: !document.getElementById('dk-chat').hidden, hash: location.hash, check: !!window.__flash, toastBottom: window.__flash.bottom, boxTop: document.getElementById('dk-ch-foot').getBoundingClientRect().top } : null)()`), 4000, 150);
  check('a_tap_on_the_highlight_says_copied', !!after && after.toasts.includes('Copied') && after.check, JSON.stringify(after));
  check('the_copied_words_flash_over_the_reply_box', !!after && after.toastBottom <= after.boxTop, JSON.stringify(after));
  shot('2-copied-toast.png');
  check('the_selection_goes_after_the_copy', !!after && !after.sel.trim(), JSON.stringify(after && after.sel));
  check('the_chat_stays_open_nothing_else_opens', !!after && after.chat && after.hash === hash0, JSON.stringify({ after, hash0 }));
  await sleep(1500);
  shot('2b-after-the-copy.png');
  console.log(`  the system's menu after the copy: ${menuNow().join(', ') || 'none'}`);

  // 3. Android's clipboard has the word: the reply box takes it from Android's own Paste.
  const clip1 = await pasted();
  check('the_phone_clipboard_has_the_word', clip1 === target.word, JSON.stringify({ clip1, word: target.word }));

  // 4. A tap on the reply with nothing selected copies nothing.
  await page(`(() => { getSelection().removeAllRanges(); window.__toasts.length = 0; const bb = [...document.querySelectorAll('#dk-ch .ch-it[data-ch-reply] .bb')].pop(); bb.scrollIntoView({ block: 'center' }); return true; })()`);
  await sleep(500);
  const t2 = await page(`(() => { const bb = [...document.querySelectorAll('#dk-ch .ch-it[data-ch-reply] .bb')].pop(); const w = document.createTreeWalker(bb, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const i = n.data.indexOf(${JSON.stringify(target.word)}); if (i < 0) continue; const rg = document.createRange(); rg.setStart(n, i); rg.setEnd(n, i + ${target.word.length}); const r = rg.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, dpr: devicePixelRatio }; } return null; })()`);
  const at2 = toScreen(t2);
  adb('shell', 'input', 'tap', String(at2.x), String(at2.y));
  await sleep(1200);
  const none = await page('({ toasts: window.__toasts.slice(), sel: String(getSelection()), chat: !document.getElementById("dk-chat").hidden })');
  check('a_tap_with_nothing_selected_copies_nothing', !!none && !none.toasts.length && none.chat, JSON.stringify(none));

  // 5. The system's own Copy, in its menu, still copies.
  at.x = at2.x; at.y = at2.y;
  const held2 = await hold();
  const copyBtn = held2 ? await until(() => menuNodes().find((n) => n.text === 'Copy' || n.desc === 'Copy'), 4000, 400) : null;
  if (copyBtn) { adb('shell', 'input', 'tap', String(copyBtn.x), String(copyBtn.y)); await sleep(700); }
  const clip2 = copyBtn ? await pasted() : null;
  check('the_system_copy_in_its_menu_still_copies', !!copyBtn && clip2 === target.word, JSON.stringify({ held2, menu: !!copyBtn, clip2 }));

  // 6. The other words of the chat: his own, the waiting card's question and an option's. A hold selects a
  // word; a tap on it copies it and answers nothing (the card still waits at the hub).
  const wordIn = (sel) => page(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const m = /[A-Za-z]{5,}/.exec(n.data);
      if (!m) continue;
      const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
      const r = rg.getBoundingClientRect();
      return { word: m[0], x: r.left + r.width / 2, y: r.top + r.height / 2, dpr: devicePixelRatio };
    }
    return null;
  })()`);
  await openChat();
  for (const [name, selector] of [['his_words', '#dk-ch .ch-me .bb'], ['the_card_question', `#dk-ch [data-dk-card="cp:${ask.id}"] .dk-q`], ['an_option', `#dk-ch [data-dk-card="cp:${ask.id}"] .i-row .t`]]) {
    await page('(() => { getSelection().removeAllRanges(); window.__toasts.length = 0; return true; })()');
    const wd = await wordIn(selector);
    if (!wd) { check(`${name}_on_screen`, false, selector); continue; }
    await sleep(600);
    const p = toScreen(await wordIn(selector));
    at.x = p.x; at.y = p.y;
    const h = await hold();
    check(`a_hold_selects_a_word_of_${name}`, !!h && h.trim() === wd.word, JSON.stringify({ h, word: wd.word }));
    if (!h) continue;
    await sleep(500);
    if (name === 'an_option') shot('3-option-word-selected.png');
    adb('shell', 'input', 'tap', String(at.x), String(at.y));
    const got = await until(() => page('window.__toasts.length ? { toasts: window.__toasts.slice(), sel: String(getSelection()), chat: !document.getElementById("dk-chat").hidden } : null'), 3000, 150);
    const still = ((await hub.state()).checkpoints || []).find((c) => c.id === ask.id);
    check(`a_tap_on_the_highlight_in_${name}_copies_it_and_answers_nothing`, !!got && got.toasts.includes('Copied') && !got.sel.trim() && got.chat && still && still.state === 'open', JSON.stringify({ got, ask: still && still.state }));
    await sleep(1600);
  }
  const clip3 = await pasted();
  check('the_phone_clipboard_has_the_option_word', !!clip3 && clip3 === (await wordIn(`#dk-ch [data-dk-card="cp:${ask.id}"] .i-row .t`) || {}).word, JSON.stringify({ clip3 }));
  console.log(`  ${OUT}`);
} catch (e) {
  check('ran', false, e.stack || e.message);
} finally {
  try { if (emu) execFileSync(ADB, ['-s', SERIAL, 'emu', 'kill'], { timeout: 20000, stdio: 'ignore' }); } catch { /* gone */ }
  try { emu?.kill(); } catch { /* gone */ }
  try { board?.stop(); } catch { /* gone */ }
}
console.log(`tapcopy-android: ${failed ? `${failed} failed` : 'all passed'}; pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
