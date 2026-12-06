#!/usr/bin/env node
// An ask with options only, answered in the person's own words on the phone
// (2026-12-01: "Sending text answer doesn't work": the card's "Or say it in
// words" box sent "Show me" and the phone said "The daemon did not take the
// answer (bad_request)"). On the made-up board of desk-board.mjs (garden-
// planner's real ask, options only, from this check's own ravenryd), in
// headless Chromium at 412 x 915, signed in as a phone:
// - the ask's card on the Desk has its words box; "Show me" typed there and
//   sent (Enter) is taken: the hub has the ask answered with the words, no
//   error toast, and the card leaves the Desk's calls.
// - a long text pasted as an answer (2026-12-06: the page cut a card's words
//   at 4,096 characters): 20,000 characters pasted in a waiting `ravenry
//   ask`'s card grow its box to its most (4 lines), then scroll inside it,
//   the page no wider than the screen, every line break kept (Shift+Enter
//   adds one), and Enter answers it whole: the asker prints them byte for
//   byte; past what a card takes (200 KB) the page says why, keeps the words
//   and sends nothing.
//
//   node tools/ask-words-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runDir } from './run-dir.mjs';
import { spawn } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const APP = path.resolve(HERE, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000, every = 150) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}

guardSpawns();
const { lanAddress, phoneProxy } = await import('../../../hub/tools/as-phone.mjs');
const { startDeskBoard, ASK, BIN } = await import('./desk-board.mjs');
const { longText } = await import('../../macos/scripts/flows-mac.mjs');
const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'ask-words-web-check'));
const WORK = runDir('rvaw-');
const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const LAN = lanAddress();
if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header).'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (ok) passed++; else failed++; };
let board = null, browser = null;
const kids = [];
try {
  board = await startDeskBoard(WORK);
  const { hub } = board;
  const base = hub.url;
  const PH = `http://${LAN}:${new URL(base).port}`;
  await fetch(base + '/api/phone/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
  await fetch(base + '/api/phone');
  const KEY = JSON.parse(fs.readFileSync(path.join(hub.home, '.ravenry', 'phone.json'), 'utf8')).key;
  const ask = ((await hub.state()).checkpoints || []).find((c) => c.state === 'open' && c.kind === 'ask' && c.title === ASK.question);
  check('an_options_only_ask', !!ask && ask.options.length === ASK.options.length && !ask.free_text, JSON.stringify(ask && { options: ask.options, free_text: ask.free_text }));
  fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
  const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  // Every card full here, as these checks were written: Seen, still waiting has its own check (seen-web-check.mjs).
  await c.addInitScript(() => { try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ } });
  const p = await c.newPage();
  p.on('pageerror', (e) => check('no_page_error', false, e.message));
  await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
  await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
  const box = `#dk [data-dk-card="cp:${ask.id}"] [data-dk-form="cp-text"] textarea`;
  const el = await until(() => p.$(box), 10000);
  check('its_card_has_the_words_box', !!el);
  await el.scrollIntoViewIfNeeded();
  await p.tap(box);
  await p.keyboard.type('Show me');
  const card = await p.$(`#dk [data-dk-card="cp:${ask.id}"]`);
  if (card) { const f = path.join(OUT, 'ask-words-typed.png'); await card.screenshot({ path: f }); console.log(`  ${f}`); }
  await p.keyboard.press('Enter');
  const done = await until(async () => { const r = await fetch(base + '/api/checkpoints?all=1'); const j = await r.json(); const x = (j.checkpoints || []).find((y) => y.id === ask.id); return x && x.state !== 'open' ? x : null; }, 10000);
  check('taken_by_the_daemon_answered_in_words', !!done && done.state === 'answered' && done.answer && done.answer.text === 'Show me', JSON.stringify(done && { state: done.state, answer: done.answer }));
  const toast = await p.evaluate(() => [...document.querySelectorAll('.nt-band')].map((t) => t.innerText).concat((window.__notices || []).filter((n) => n.kind === 'error').map((n) => n.text)).join(' | '));
  check('no_refusal_said', !/did not take/i.test(toast), toast);
  check('the_card_leaves_the_calls', !!(await until(() => p.evaluate((id) => !document.querySelector(`#dk [data-dk-card="cp:${id}"] [data-dk-form="cp-text"]`), ask.id), 8000)));
  const f = path.join(OUT, 'ask-words-sent.png');
  await p.screenshot({ path: f });
  console.log(`  ${f}`);

  // A long text pasted as the answer of a waiting `ravenry ask`, as an agent runs it.
  const asker = (q) => {
    const k = spawn(BIN, ['ask', q, '--option', 'As it is', '--option', 'Shorter'], { env: board.env, stdio: ['ignore', 'pipe', 'ignore'] });
    kids.push(k);
    const heard = { out: '', code: null };
    k.stdout.on('data', (x) => { heard.out += x; });
    k.on('exit', (code) => { heard.code = code; });
    return heard;
  };
  const openAsk = (q) => until(async () => ((await hub.state()).checkpoints || []).find((x) => x.state === 'open' && x.title === q) || null, 20000);
  const longBox = (id) => `#dk [data-dk-card="cp:${id}"] [data-dk-form="cp-text"] textarea`;
  const look = (id) => p.evaluate((k) => {
    const ta = document.querySelector(`#dk [data-dk-card="cp:${k}"] [data-dk-form="cp-text"] textarea`);
    const card = document.querySelector(`#dk [data-dk-card="cp:${k}"]`);
    if (!ta || !card) return null;
    return { boxH: Math.round(ta.getBoundingClientRect().height), scrolls: ta.scrollHeight > ta.clientHeight + 20, cardW: Math.round(card.getBoundingClientRect().width), wide: document.documentElement.scrollWidth, screen: window.innerWidth };
  }, id);
  const paste = async (sel, text) => {
    await p.tap(sel);
    await p.fill(sel, '');
    // As a paste lands: the words inserted where the caret is (CDP Input.insertText, the editing path a paste takes).
    const s = await c.newCDPSession(p);
    await s.send('Input.insertText', { text });
    await s.detach();
    await sleep(300);
    return p.evaluate((q) => document.querySelector(q).value, sel);
  };
  {
    const q = 'Long words: how should the onboarding brief read?';
    const heard = asker(q);
    const cp = await openAsk(q);
    check('a_waiting_ask_for_the_long_words', !!cp);
    const el2 = await until(() => p.$(longBox(cp.id)), 10000);
    await el2.scrollIntoViewIfNeeded();
    const b0 = await look(cp.id);
    const text = longText(20000);
    const held = await paste(longBox(cp.id), text);
    const b1 = await look(cp.id);
    // The box grows to its most (4 lines, 102 px: app.css .dk-card .dk-say textarea) and scrolls its words inside; the
    // card keeps its width, the page no wider than the screen.
    check('long_paste_box_grows_to_its_most_then_scrolls', !!b0 && !!b1 && b1.boxH > b0.boxH && b1.boxH <= 102 && b1.scrolls && b1.cardW === b0.cardW && b1.wide <= b1.screen, JSON.stringify({ before: b0, after: b1 }));
    // Every line break kept (2026-12-06: the box joined a paste's lines into one).
    check('long_paste_held_whole_every_line', held === text, `${held.length} of ${text.length} characters, ${held.split('\n').length} of ${text.split('\n').length} lines`);
    // Shift+Enter adds a line (a keyboard with Shift), never sends; Backspace takes it back.
    await p.keyboard.press('Shift+Enter');
    await sleep(200);
    const shifted = await p.evaluate((q) => document.querySelector(q).value, longBox(cp.id));
    check('shift_enter_adds_a_line', shifted === text + '\n' && ((await hub.state()).checkpoints || []).some((x) => x.id === cp.id && x.state === 'open'), `${shifted.length} of ${text.length + 1}`);
    await p.keyboard.press('Backspace');
    await sleep(200);
    const card2 = await p.$(`#dk [data-dk-card="cp:${cp.id}"]`);
    if (card2) { const f2 = path.join(OUT, 'ask-long-words-pasted.png'); await card2.screenshot({ path: f2 }); console.log(`  ${f2}`); }
    await p.keyboard.press('Enter');
    const done2 = await until(async () => { const r = await fetch(base + '/api/checkpoints?all=1'); const j = await r.json(); const x = (j.checkpoints || []).find((y) => y.id === cp.id); return x && x.state !== 'open' ? x : null; }, 10000);
    check('long_words_taken_whole_by_the_hub', !!done2 && done2.state === 'answered' && done2.answer && done2.answer.text === held.trim(), JSON.stringify(done2 && { state: done2.state, length: done2.answer && done2.answer.text && done2.answer.text.length, held: held.trim().length }));
    await until(() => heard.code != null, 10000);
    check('long_words_reach_the_asker_whole', heard.code === 0 && heard.out === held.trim() + '\n', `exit ${heard.code}, ${heard.out.length} of ${held.trim().length + 1} characters`);
  }
  {
    const q = 'Long words: and the welcome page?';
    asker(q);
    const cp = await openAsk(q);
    const el3 = await until(() => p.$(longBox(cp.id)), 10000);
    await el3.scrollIntoViewIfNeeded();
    const big = longText(300000);
    const held = await paste(longBox(cp.id), big);
    await p.keyboard.press('Enter');
    const why = await until(() => p.evaluate(() => (document.body.innerText.match(/Not sent: this is \d+ KB, and a card takes 200 KB at most\. Your words are still in the box\./) || [])[0] || null), 5000);
    const kept = await p.evaluate((q) => document.querySelector(q) && document.querySelector(q).value, longBox(cp.id));
    const still = ((await hub.state()).checkpoints || []).some((x) => x.id === cp.id && x.state === 'open');
    const f3 = path.join(OUT, 'ask-long-words-too-long.png');
    await p.screenshot({ path: f3 });
    console.log(`  ${f3}`);
    check('too_long_says_why_keeps_the_words_sends_nothing', !!why && kept === held && still, JSON.stringify({ why, kept: kept && kept.length, held: held.length, still }));
  }
} catch (e) {
  check('ran', false, e.stack || e.message);
} finally {
  for (const k of kids) { try { if (k.exitCode === null) k.kill(); } catch { /* gone */ } }
  if (browser) await browser.close().catch(() => {});
  if (board) { try { board.stop(); } catch { /* gone */ } }
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
