#!/usr/bin/env node
// A tap on selected text copies it, on the phone's pages (2026-12-01, on the
// phone: "tapping highlighted text should copy it, like it used to work in
// the console version"), in headless Chromium at 412 x 915 with touch,
// signed in as a phone, on the made-up board of desk-board.mjs. The
// clipboard is in memory (the Mac's is never written). The Android app's
// own WebView is driven by tapcopy-android.mjs.
//
// It checks, by taps and what lands on the clipboard:
// - the words are selectable where they are content: Claude's replies and
//   his words in a chat, a card's question and its options' words, Trace,
//   the Live screen;
// - a tap on the highlight copies the selected words, says "Copied" with its
//   check over the screen's foot, lets the selection go, and goes no further:
//   a card's text tapped opens no chat, a card's option answers nothing;
// - a tap with nothing selected copies nothing (a card's text opens its chat
//   as before); a tap off the selection copies nothing; words selected in the
//   reply box are the box's;
// - a tap on code copies it, with nothing selected (2026-12-03, on his phone,
//   a reply's "! sh launch-sq.sh": "Didn't you fix the tap to copy
//   already?"): a reply's code block, code in a sentence, a waiting card's
//   command in its chat and on the Desk; exactly that code is copied, the code
//   rings green with its check, no chat opens and no card is answered. The
//   page is on plain http, as on the LAN (not a secure page: no
//   navigator.clipboard), so the copy is the page's own execCommand inside
//   the tap; the Android app's own clipboard is driven by tapcopy-android.mjs;
// - a chat drawn again while words are selected in it waits: the selection
//   stays until the tap, then the chat catches up.
//
//   node tools/tapcopy-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runDir } from './run-dir.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const APP = path.resolve(HERE, '..');
const { lanAddress, phoneProxy } = await import('../../../hub/tools/as-phone.mjs');
const { startDeskBoard, ZONE } = await import('./desk-board.mjs');
const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'tapcopy-web-check'));
const WORK = runDir('rvtw-');
const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const LAN = lanAddress();
if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header).'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000, every = 150) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (ok) passed++; else failed++; };

let board = null, browser = null;
try {
  board = await startDeskBoard(WORK);
  const { hub } = board;
  const PH = `http://${LAN}:${new URL(hub.url).port}`;
  await fetch(hub.url + '/api/phone/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
  await fetch(hub.url + '/api/phone');
  const KEY = JSON.parse(fs.readFileSync(path.join(hub.home, '.ravenry', 'phone.json'), 'utf8')).key;
  const st = await hub.state();
  const open = (kind) => (st.checkpoints || []).find((c) => c.state === 'open' && c.kind === kind && c.surfaceId);
  const ask = open('ask'), approve = open('approve');
  const CHAT = `${ask.projectId}/${ask.surfaceId}`;
  // A reply of Claude's with code in it, as in his chat (the firefret session, 2026-12-03).
  const CODE = { block: '! sh launch-sq.sh', inline: 'git checkout 423426c6' };
  const tr = hub.transcript(ask.projectId);
  fs.appendFileSync(tr, JSON.stringify({ type: 'assistant', cwd: path.join(hub.root, ask.projectId), sessionId: path.basename(tr, '.jsonl'), isSidechain: false, uuid: `tapcopy-${Date.now()}`, timestamp: new Date().toISOString(), message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'text', text: `The fixes are committed and built. Run this to deploy:\n\n\`\`\`\n${CODE.block}\n\`\`\`\n\nIf anything goes wrong, the rollback is \`${CODE.inline}\`, the current live version.` }], usage: { input_tokens: 6, output_tokens: 40 } } }) + '\n');
  const readyWork = (st.works || []).find((w) => w.state === 'ready');
  const TRACE = `${readyWork.project}/${(st.projects.find((x) => x.id === readyWork.project).sessions[0] || {}).surfaceId}`;

  fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
  const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark', timezoneId: ZONE });
  // The clipboard in memory: navigator.clipboard and execCommand('copy') (the page's way on plain http).
  await c.addInitScript(() => {
    window.__copied = [];
    window.__via = [];
    const clip = { writeText: (t) => { window.__via.push('clipboard'); window.__copied.push(String(t)); return Promise.resolve(); }, readText: () => Promise.resolve(window.__copied.at(-1) || '') };
    Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => clip, configurable: true });
    const exec = Document.prototype.execCommand;
    Document.prototype.execCommand = function (cmd, ...rest) {
      if (String(cmd).toLowerCase() !== 'copy') return exec.call(this, cmd, ...rest);
      const el = document.activeElement;
      const field = el && typeof el.value === 'string' && el.selectionStart != null;
      window.__via.push('execCommand');
      window.__copied.push(field ? el.value.slice(el.selectionStart, el.selectionEnd) : String(getSelection()));
      return true;
    };
  });
  const p = await c.newPage();
  p.on('pageerror', (e) => check('no_page_error', false, e.message));
  await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
  await p.waitForSelector('#dk .dk-card .dk-q', { timeout: 20000 });
  await sleep(800);

  // Selects the first word of at least `min` letters in `sel` (its n-th match), as a hold does; its centre.
  const select = (sel, n = 0, min = 5) => p.evaluate(({ sel, n, min }) => {
    for (const el of [...document.querySelectorAll(sel)].slice(n)) {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        const m = new RegExp(`[A-Za-z]{${min},}`).exec(t.data);
        if (!m) continue;
        el.scrollIntoView({ block: 'center' });
        const rg = document.createRange(); rg.setStart(t, m.index); rg.setEnd(t, m.index + m[0].length);
        const s = getSelection(); s.removeAllRanges(); s.addRange(rg);
        const r = rg.getBoundingClientRect();
        return { word: m[0], x: r.left + r.width / 2, y: r.top + r.height / 2, us: getComputedStyle(el).userSelect };
      }
    }
    return null;
  }, { sel, n, min });
  // "Copied" is said where the words are (docs/NOTIFICATIONS.md: nothing floats): the words copied flash green in
  // place, over the screen's foot, and the notice is kept (window.__notices, since the last reset).
  const state = () => p.evaluate(() => {
    const n = (window.__notices || []).slice(window.__noticesAt || 0).filter((x) => x.text === 'Copied').pop();
    const fl = document.querySelector('.nt-copied');
    const foot = [...document.querySelectorAll('#dk-ch-foot, #dk-tk-foot, #dk-ls-foot, #bnav')].map((e) => e.getBoundingClientRect()).filter((r) => r.height && r.bottom > innerHeight - 200).reduce((m, r) => Math.min(m, r.top), innerHeight);
    return { copied: window.__copied.slice(), toast: n ? n.text : null, tick: !!fl, over: fl ? Math.round(foot - fl.getBoundingClientRect().bottom) : null, sel: String(getSelection()), chat: !document.getElementById('dk-chat').hidden, desk: !document.getElementById('dk').hidden, hash: location.hash };
  });
  const reset = () => p.evaluate(() => { window.__copied.length = 0; window.__via.length = 0; getSelection().removeAllRanges(); window.__noticesAt = (window.__notices || []).length; });
  const copiedBy = async (name, sel, extra = () => true, n = 0) => {
    await reset();
    const s = await select(sel, n);
    if (!s) { check(`${name}_on_screen`, false, sel); return null; }
    check(`${name}_words_are_selectable`, s.us !== 'none', s.us);
    await p.touchscreen.tap(s.x, s.y);
    const v = await until(async () => { const x = await state(); return x.copied.length ? x : null; }, 3000);
    const ok = !!v && JSON.stringify(v.copied) === JSON.stringify([s.word]) && v.toast === 'Copied' && v.tick && !v.sel && v.over >= 8 && (await extra(v));
    check(`a_tap_on_the_highlight_in_${name}_copies_it`, ok, JSON.stringify({ word: s.word, ...(v || await state()) }));
    return v;
  };

  // ---- The Desk: a card's command tapped copies it; its chat does not open (its question's tap still opens it).
  {
    await reset();
    const at = await p.evaluate(() => { const el = document.querySelector('#dk .dk-card .g-cmd .dk-cmd:not(.words)'); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getClientRects()[0]; return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2, text: el.textContent }; });
    if (!at) check('a_desk_card_command_on_screen', false);
    else {
      await p.touchscreen.tap(at.x, at.y);
      const v = await until(async () => { const x = await state(); return x.copied.length ? x : null; }, 3000);
      check('a_tap_on_a_desk_card_command_copies_it_and_opens_no_chat', !!v && JSON.stringify(v.copied) === JSON.stringify([at.text]) && v.toast === 'Copied' && !v.chat && v.desk, JSON.stringify({ want: at.text, ...(v || await state()) }));
      await sleep(1700);
    }
  }
  // ---- The Desk: a card's question. Selected and tapped: copied, no chat opens. Not selected: its chat opens.
  await copiedBy('a_desk_card_question', '#dk .dk-card .dk-q', (v) => !v.chat && v.desk);
  await p.screenshot({ path: path.join(OUT, 'desk-card-copied.png') });
  await sleep(1700);
  await reset();
  const q = await p.evaluate(() => { const e = document.querySelector('#dk .dk-card[data-dk-chat] .dk-q'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; });
  await p.touchscreen.tap(q.x, q.y);
  const plain = await until(async () => { const x = await state(); return x.chat ? x : null; }, 5000);
  check('a_tap_with_nothing_selected_copies_nothing_and_opens_the_chat_as_before', !!plain && !plain.copied.length && !plain.toast, JSON.stringify(plain || await state()));
  await p.evaluate(() => window.ravenryBack && window.ravenryBack());
  await until(async () => (await state()).desk, 5000);

  // ---- The chat: Claude's reply, his words, the waiting card's question and an option's words.
  const openChat = async (key) => {
    await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); b.remove(); }, key);
    await until(() => p.evaluate(() => !document.getElementById('dk-chat').hidden && document.querySelectorAll('#dk-ch .ch-it[data-ch-reply] .bb').length > 0), 15000);
  };
  await openChat(CHAT);
  await sleep(600);
  // ---- A tap on code, nothing selected: exactly that code, by the page's own copy (plain http, not a secure page).
  const tapCode = async (name, sel, want, extra = async () => true) => {
    await reset();
    const at = await p.evaluate(({ sel, want }) => {
      const el = [...document.querySelectorAll(sel)].find((e) => want == null || e.textContent === want);
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getClientRects()[0];
      return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2, text: el.textContent, secure: window.isSecureContext };
    }, { sel, want });
    if (!at) { check(`${name}_on_screen`, false, sel); return; }
    await p.touchscreen.tap(at.x, at.y);
    const v = await until(async () => { const x = await state(); return x.copied.length ? x : null; }, 3000);
    const ringed = await p.evaluate(({ sel, text }) => { const el = [...document.querySelectorAll(sel)].find((e) => e.textContent === text); return !!el && el.classList.contains('tc-done') && getComputedStyle(el, '::after').content !== 'none'; }, { sel, text: at.text });
    const via = await p.evaluate(() => window.__via.slice());
    const ok = !!v && JSON.stringify(v.copied) === JSON.stringify([at.text]) && (want == null || at.text === want) && v.toast === 'Copied' && ringed && !at.secure && JSON.stringify(via) === '["execCommand"]' && (await extra(v));
    check(`a_tap_on_${name}_copies_exactly_it`, ok, JSON.stringify({ want: at.text, ringed, via, secure: at.secure, ...(v || await state()) }));
    if (name === 'a_reply_code_block') await p.screenshot({ path: path.join(OUT, 'code-block-copied.png') });
    await sleep(1700);
  };
  const cardOpen = async () => (((await hub.state()).checkpoints || []).find((x) => x.id === approve.id) || {}).state === 'open';
  await until(() => p.evaluate(() => !!document.querySelector('#dk-ch .md pre.dk-code')), 10000);
  await tapCode('a_reply_code_block', '#dk-ch .ch-it[data-ch-reply] .md pre.dk-code', CODE.block, async (v) => v.chat);
  await tapCode('code_in_a_sentence', '#dk-ch .ch-it[data-ch-reply] .md code', CODE.inline, async (v) => v.chat);
  if (approve.projectId === ask.projectId) await tapCode('a_waiting_card_command_in_its_chat', `#dk-ch [data-dk-card="cp:${approve.id}"] .dk-cmd`, null, async (v) => v.chat && (await cardOpen()));
  await copiedBy('a_reply', '#dk-ch .ch-it[data-ch-reply] .bb', (v) => v.chat);
  await sleep(1700);
  await copiedBy('his_words', '#dk-ch .ch-me .bb', (v) => v.chat);
  await sleep(1700);
  await copiedBy('the_waiting_card_question', `#dk-ch [data-dk-card="cp:${ask.id}"] .dk-q`, async (v) => v.chat && ((await hub.state()).checkpoints || []).find((x) => x.id === ask.id).state === 'open');
  await sleep(1700);
  await copiedBy('an_option', `#dk-ch [data-dk-card="cp:${ask.id}"] .i-row .t`, async (v) => v.chat && ((await hub.state()).checkpoints || []).find((x) => x.id === ask.id).state === 'open');
  await sleep(1700);

  // A tap off the selection copies nothing and lets it go, as ever.
  await reset();
  await select('#dk-ch .ch-it[data-ch-reply] .bb');
  const off = await p.evaluate(() => { const e = document.querySelector('#dk-ch .ch-me .ch-meta'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + 5, y: r.top + r.height / 2 }; });
  await p.touchscreen.tap(off.x, off.y);
  await sleep(500);
  const offS = await state();
  check('a_tap_off_the_selection_copies_nothing', !offS.copied.length && !offS.toast && offS.chat, JSON.stringify(offS));

  // Words selected in the reply box are the box's: a tap in it copies nothing.
  await reset();
  await p.evaluate(() => { const f = document.querySelector('#dk-ch-foot textarea'); f.focus(); f.value = 'words in the box'; f.setSelectionRange(0, 5); });
  const box = await p.evaluate(() => { const r = document.querySelector('#dk-ch-foot textarea').getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; });
  await p.touchscreen.tap(box.x, box.y);
  await sleep(500);
  const boxS = await state();
  check('words_selected_in_the_reply_box_are_the_box_s', !boxS.copied.length && !boxS.toast, JSON.stringify(boxS));
  await p.evaluate(() => { const f = document.querySelector('#dk-ch-foot textarea'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); f.blur(); });

  // A chat drawn again under a selection waits for it: the approve answered at the hub meanwhile.
  await reset();
  const s1 = await select('#dk-ch .ch-it[data-ch-reply] .bb');
  const ans = await p.evaluate((id) => fetch('/api/checkpoints/answer', { method: 'POST', headers: { 'X-Ravenry': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ id, decline: true }) }).then((r) => r.status), approve.id);
  await until(async () => (((await hub.state()).checkpoints || []).find((x) => x.id === approve.id) || {}).state !== 'open', 8000);
  await sleep(5000); // more than the chat's reads
  const kept = await p.evaluate((id) => ({ sel: String(getSelection()), card: !!document.querySelector(`#dk-ch [data-dk-card="cp:${id}"]`) }), approve.id);
  check('a_chat_drawn_again_keeps_the_selection_until_the_tap', ans === 200 && kept.sel === s1.word && kept.card, JSON.stringify({ ans, kept, word: s1.word }));
  const s1b = await p.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await p.touchscreen.tap(s1b.x, s1b.y);
  const caught = await until(() => p.evaluate((id) => (!document.querySelector(`#dk-ch [data-dk-card="cp:${id}"]`) ? { copied: window.__copied.slice(), sel: String(getSelection()) } : null), approve.id), 6000);
  check('after_the_copy_the_chat_catches_up', !!caught && JSON.stringify(caught.copied) === JSON.stringify([s1.word]) && !caught.sel, JSON.stringify(caught));
  await p.evaluate(() => window.ravenryBack && window.ravenryBack());
  await sleep(600);

  // ---- Trace: a call's line selected and tapped copies it and does not open the call.
  await p.evaluate((k) => { location.hash = `#/desk/trace/${encodeURIComponent(k)}`; }, TRACE);
  const trUp = await until(() => p.evaluate(() => !document.getElementById('dk-tr').hidden && document.querySelectorAll('#dk-tr .tr-step').length > 0), 10000);
  check('trace_opens', !!trUp, trUp ? '' : JSON.stringify(await p.evaluate(() => ({ hash: location.hash, hidden: document.getElementById('dk-tr').hidden, text: document.getElementById('dk-tr').innerText.slice(0, 300) }))));
  await sleep(500);
  await copiedBy('a_trace_step', '#dk-tr .tr-step .t', (v) => v.hash.startsWith('#/desk/trace/') && p.evaluate(() => !document.getElementById('dk-tr').hidden));
  await sleep(1700);

  // ---- The Live screen.
  await p.evaluate((k) => { location.hash = `#/desk/live/${encodeURIComponent(k)}`; }, TRACE);
  check('live_screen_opens', !!(await until(() => p.evaluate(() => !document.getElementById('dk-ls').hidden && document.querySelectorAll('#dk-ls-body .tl').length > 0), 10000)));
  await sleep(500);
  await copiedBy('the_live_screen', '#dk-ls-body .tl', (v) => v.hash.startsWith('#/desk/live/'), 3);
} catch (e) {
  check('ran', false, e.stack || e.message);
} finally {
  try { await browser?.close(); } catch { /* gone */ }
  try { board?.stop(); } catch { /* gone */ }
}
console.log(`tapcopy-web-check: ${passed} passed, ${failed} failed; pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
