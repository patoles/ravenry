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
//
//   node tools/ask-words-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runDir } from './run-dir.mjs';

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
const { startDeskBoard, ASK } = await import('./desk-board.mjs');
const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'ask-words-web-check'));
const WORK = runDir('rvaw-');
const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const LAN = lanAddress();
if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header).'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (ok) passed++; else failed++; };
let board = null, browser = null;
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
} catch (e) {
  check('ran', false, e.stack || e.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (board) { try { board.stop(); } catch { /* gone */ } }
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
