#!/usr/bin/env node
// The box under a question's answers, for the person's own words, and a name said once, on the made-up board of
// desk-board.mjs, signed in as a phone and as the board in a browser:
//
// - a question, a picture choice, a plan's question and a question with no answers each have the box: lighter than its
//   card, a visible border, a pencil at its left, "Something else? Type it here" ("Type your answer" with no answers)
//   in the text colour, no arrow while it is empty; typed in, the border is the text colour's and the arrow is there;
//   nothing cut, at 412 dark and light, at 360, and on the board at 1280;
// - Return with nothing in it says what is missing under it; the words stay, with the keyboard, when the Desk is drawn
//   again; Shift+Enter starts a line;
// - a session named after its project has the name once in its row under Working.
//
//   node tools/answer-box-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { lanAddress, phoneProxy } from '../../../hub/tools/as-phone.mjs';
import { startDeskBoard, BIN } from './desk-board.mjs';
import { runDir } from './run-dir.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const REPO = path.resolve(APP, '..', '..');
const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'answer-box-web-check'));
const WORK = runDir('rvab-');
const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const LAN = lanAddress();
if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header).'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail && !ok ? `: ${String(detail).slice(0, 900)}` : ''}`); if (ok) passed++; else failed++; };
async function until(fn, ms = 15000, every = 150) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}
const OPEN = 'What should the calendar say on the first day?';
// The first working session of no piece of work, named after its project, as one nobody titled is.
const sameName = () => {
  const on = EventSource.prototype.addEventListener;
  EventSource.prototype.addEventListener = function (type, fn, ...more) {
    return on.call(this, type, type !== 'state' ? fn : (ev) => {
      const s = JSON.parse(ev.data);
      const d = s.desk || {};
      window.__named = [];
      for (const k of Object.keys(d)) for (const r of Array.isArray(d[k]) ? d[k] : []) if (r && r.key && r.projectName && !r.work && 'title' in r) { r.title = r.projectName; window.__named.push(r.key); }
      for (const w of s.works || []) { w.title = w.projectName; }
      fn({ data: JSON.stringify(s) });
    }, ...more);
  };
};
let board = null, browser = null;
try {
  board = await startDeskBoard(WORK);
  const base = board.hub.url;
  const PH = `http://${LAN}:${new URL(base).port}`;
  spawnSync(BIN, ['ask', OPEN, '--text', '--no-wait'], { env: board.env, encoding: 'utf8' });
  await fetch(base + '/api/phone/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
  await fetch(base + '/api/phone');
  const KEY = JSON.parse(fs.readFileSync(path.join(board.hub.home, '.ravenry', 'phone.json'), 'utf8')).key;
  const cps = await until(async () => { const l = ((await board.hub.state()).checkpoints || []).filter((c) => c.state === 'open'); return l.some((c) => c.title === OPEN) ? l : null; }, 20000);
  const key = (f) => { const c = (cps || []).find(f); return c ? `cp:${c.id}` : null; };
  const KINDS = { question: key((c) => c.kind === 'ask' && (c.options || []).length), pictures: key((c) => c.kind === 'pick'), noAnswers: key((c) => c.title === OPEN) };
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
  const open = async ({ width, theme, phone = true, init = null }) => {
    const c = await browser.newContext({ ...(phone ? { proxy: phoneProxy(board.standin), isMobile: true, hasTouch: true } : {}), viewport: { width, height: 915 }, deviceScaleFactor: 2, colorScheme: theme });
    await c.addInitScript((light) => { try { localStorage.setItem('ravenry.seenOff', '1'); if (light) localStorage.setItem('mc.theme', '"light"'); } catch { /* none */ } }, theme === 'light');
    if (init) await c.addInitScript(init);
    const p = await c.newPage();
    p.on('pageerror', (e) => check('no_page_error', false, e.message));
    await p.goto(phone ? `${PH}/?k=${encodeURIComponent(KEY)}#/desk` : `${base}/#/desk`);
    await p.waitForSelector('#dk form.dk-say', { timeout: 20000 });
    return { c, p };
  };
  const look = (p, card) => p.evaluate((k) => {
    const a = document.querySelector(`#dk [data-dk-card="${k}"]`), f = a && a.querySelector('form.dk-say');
    if (!f) return null;
    const lum = (s) => { const [r, g, b] = (s.match(/[\d.]+/g) || []).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ta = f.querySelector('textarea'), b = f.querySelector('button'), svg = [...f.querySelectorAll('svg')].find((x) => !x.closest('button'));
    const r = f.getBoundingClientRect(), c = a.getBoundingClientRect(), t = ta.getBoundingClientRect(), pen = svg && svg.getBoundingClientRect();
    const cv = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(ta);
    cv.font = `${cs.fontSize} ${cs.fontFamily}`;
    return { ph: ta.placeholder, fill: lum(getComputedStyle(f).backgroundColor), card: lum(getComputedStyle(a).backgroundColor), ring: (getComputedStyle(f).boxShadow.match(/rgba?\([^)]*\)/) || ['none'])[0], ringW: Number((getComputedStyle(f).boxShadow.match(/([\d.]+)px inset/) || [0, 0])[1]),
      tx: cs.color, words: getComputedStyle(ta, '::placeholder').color, opacity: getComputedStyle(ta, '::placeholder').opacity, pencil: !!pen && pen.right <= t.left && pen.width >= 14, arrow: getComputedStyle(b).visibility === 'visible' && b.getClientRects().length > 0, h: Math.round(r.height), inCard: r.left >= c.left && r.right <= c.right, whole: cv.measureText(ta.placeholder).width <= t.width };
  }, card);
  const seen = (l, want) => !!l && l.ph === want && l.fill >= l.card + (l.card > 250 ? 0 : 5) && l.ringW === 1.5 && l.ring !== 'none' && l.words === l.tx && l.opacity === '1' && l.pencil && !l.arrow && l.h === 48 && l.inCard && l.whole;
  const shot = async (p, card, name) => { const f = path.join(OUT, name); const l = p.locator(`#dk [data-dk-card="${card}"]`); await l.scrollIntoViewIfNeeded(); await sleep(300); await l.screenshot({ path: f }); console.log('  ' + f); };
  const WANT = { question: 'Something else? Type it here', pictures: 'Something else? Type it here', noAnswers: 'Type your answer', plan: 'Something else? Type it here' };
  for (const o of [{ width: 412, theme: 'dark' }, { width: 412, theme: 'light' }, { width: 360, theme: 'dark' }, { width: 1280, theme: 'dark', phone: false }, { width: 1280, theme: 'light', phone: false }]) {
    const at = `${o.width}_${o.theme}${o.phone === false ? '_browser' : ''}`;
    const { c, p } = await open(o);
    const gate = await p.evaluate(() => { const f = document.querySelector('#dk form[data-dk-form="gate-text"]'); return f ? f.closest('[data-dk-card]').dataset.dkCard : null; });
    for (const [kind, k] of Object.entries({ ...KINDS, plan: gate })) {
      if (k) await p.waitForSelector(`#dk [data-dk-card="${k}"] form.dk-say`, { timeout: 10000 }).catch(() => null);
      const l = k && await look(p, k);
      check(`${kind}_box_is_seen_${at}`, seen(l, WANT[kind]), JSON.stringify(l));
      if (k) await shot(p, k, `${kind}-${at}.png`);
    }
    const k = KINDS.question, box = `#dk [data-dk-card="${k}"] form.dk-say textarea`;
    await p.click(box);
    await p.keyboard.press('Enter');
    check(`return_with_nothing_says_so_${at}`, !!(await until(() => p.evaluate((q) => { const u = document.querySelector(`#dk [data-dk-card="${q}"] .nt-under.bad`); return u && u.innerText.trim(); }, k), 4000)));
    await p.keyboard.type('Two weeks before');
    await p.keyboard.press('Shift+Enter');
    await p.keyboard.type('sowing');
    const l = await look(p, k);
    check(`typed_in_brighter_with_the_arrow_${at}`, !!l && l.ring === l.tx && l.ringW === 2 && l.arrow && l.h > 48, JSON.stringify(l));
    await shot(p, k, `question-typed-${at}.png`);
    await p.evaluate(() => window.dispatchEvent(new Event('resize')));
    await sleep(2500);
    const kept = await p.evaluate((q) => { const t = document.querySelector(q); return { v: t.value, on: document.activeElement === t }; }, box);
    check(`words_and_keyboard_kept_${at}`, kept.v === 'Two weeks before\nsowing' && kept.on, JSON.stringify(kept));
    await c.close();
  }
  for (const o of [{ width: 412, theme: 'dark' }, { width: 1280, theme: 'dark', phone: false }]) {
    const at = `${o.width}${o.phone === false ? '_browser' : ''}`;
    const { c, p } = await open({ ...o, init: sameName });
    await p.evaluate(() => { const b = document.querySelector('#dk [data-dk="idle"], #dk .dk-idle button, #dk [aria-expanded="false"]'); if (b) b.click(); });
    await sleep(600);
    const rows = await p.evaluate(() => [...document.querySelectorAll('#dk .dk-mv')].map((r) => { const n = (r.querySelector('.p') || {}).firstChild; const name = n ? n.textContent.trim() : ''; return { name, n: [...r.querySelectorAll('.p, .l2')].filter((e) => (e.firstChild ? e.firstChild.textContent : '').trim() === name).length }; }).filter((r) => r.name));
    check(`name_once_in_the_rows_${at}`, rows.length > 1 && rows.every((r) => r.n === 1), JSON.stringify(rows));
    const row = p.locator('#dk .dk-mv').first();
    await row.scrollIntoViewIfNeeded();
    const f = path.join(OUT, `rows-${at}.png`);
    await p.screenshot({ path: f });
    console.log('  ' + f);
    await c.close();
  }
} catch (e) { check('ran_to_the_end', false, e.stack || e.message); } finally {
  if (browser) await browser.close().catch(() => {});
  if (board) board.stop();
}
console.log(`\n${passed} passed, ${failed} failed.`);
if (!failed) { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch { /* left */ } } else console.log(`Its board kept in ${WORK}`);
process.exit(failed ? 1 : 0);
