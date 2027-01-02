#!/usr/bin/env node
// A pick answered in words on the phone (2026-11-30: "I notice on mobile
// there's no way to reply text on the image picker card"), on the made-up
// board of desk-board.mjs, signed in as a phone, by taps:
//
// - the pick card has the ask card's box under its pictures (the same form,
//   the same look, "Something else? Type it here"), at 412 dark and light;
// - a real `ravenry pick` run against this board's ravenryd waits; words
//   typed in its card's box and sent: the card goes to its one line, the hub
//   has the words as the answer, and the waiting `ravenry pick` prints them
//   and exits 0, as an ask's free text comes back;
// - words typed first, then a row tapped: the pick goes with the words as
//   its note ("this, but..."), as on the Mac's Desk.
//
//   node tools/pick-words-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { lanAddress, phoneProxy } from '../../../hub/tools/as-phone.mjs';
import { startDeskBoard, BIN, PICK } from './desk-board.mjs';
import { png } from '../../macos/scripts/deskchat-fixture.mjs';
import { runDir } from './run-dir.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const REPO = path.resolve(APP, '..', '..');
const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'pick-words-check'));
// A folder of this run's own, short enough for ravenryd's socket (run-dir.mjs): two runs at once never share a board.
const WORK = runDir('rvpw-');
const EN = JSON.parse(fs.readFileSync(path.join(REPO, 'shared', 'strings', 'en.json'), 'utf8'));
const T = (k, v = {}) => String(EN[k]).replace(/\{(\w+)\}/g, (m, x) => (x in v ? String(v[x]) : m));
const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const LAN = lanAddress();
if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header; nothing listens there).'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${String(detail).slice(0, 700)}` : ''}`); if (ok) passed++; else failed++; };
async function until(fn, ms = 15000, every = 150) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}

const QUESTION = 'Which header reads best on the phone?';
const WORDS = 'Neither: keep the old header, only darker, and the title one size up';
const NOTE = 'This one, but with the sun a little lower';

let board = null, browser = null, cli = null;
const pictures = [];
try {
  board = await startDeskBoard(WORK);
  const { hub } = board;
  const base = hub.url;
  const PH = `http://${LAN}:${new URL(base).port}`;
  await fetch(base + '/api/phone/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
  await fetch(base + '/api/phone');
  const KEY = JSON.parse(fs.readFileSync(path.join(hub.home, '.ravenry', 'phone.json'), 'utf8')).key;

  // A real `ravenry pick` against this board's ravenryd, waiting for the person.
  const pics = [['Dark', [30, 34, 48]], ['Light', [236, 232, 220]]].map(([l, c]) => { const f = path.join(WORK, `header-${l}.png`); fs.writeFileSync(f, png(400, 240, (x, y) => (y < 60 ? [240, 140, 70] : c))); return [l, f]; });
  let out = '', err = '';
  cli = spawn(BIN, ['pick', QUESTION, ...pics.flatMap(([l, f]) => ['--variant', `${l}=${f}`])], { env: board.env, stdio: ['ignore', 'pipe', 'pipe'] });
  cli.stdout.on('data', (b) => { out += b; });
  cli.stderr.on('data', (b) => { err += b; });
  const exited = new Promise((r) => cli.on('exit', (code) => r(code)));
  const cp = await until(async () => ((await hub.state()).checkpoints || []).find((c) => c.kind === 'pick' && c.state === 'open' && c.title === QUESTION) || null, 20000);
  check('ravenry_pick_waits_on_the_board', !!cp, err.slice(-400));
  if (!cp) throw new Error('no pick card');
  const boatPick = ((await hub.state()).checkpoints || []).find((c) => c.kind === 'pick' && c.state === 'open' && c.id !== cp.id);

  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
  const open = async (theme) => {
    const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, colorScheme: theme });
    // Every card full here, as these checks were written: Seen, still waiting has its own check (seen-web-check.mjs).
    await c.addInitScript(() => { try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ } });
    if (theme === 'light') await c.addInitScript(() => { try { localStorage.setItem('mc.theme', '"light"'); } catch { /* none */ } });
    const p = await c.newPage();
    p.on('pageerror', (e) => check(`no_page_error_${theme}`, false, e.message));
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
    await p.waitForSelector(`[data-dk-card="cp:${cp.id}"]`, { timeout: 20000 });
    return { c, p };
  };
  const shotCard = async (p, id, name) => {
    await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; });
    const card = p.locator(`[data-dk-card="cp:${id}"]`);
    await card.scrollIntoViewIfNeeded();
    await until(() => p.evaluate((k) => [...document.querySelectorAll(`[data-dk-card="cp:${k}"] .dk-pic img`)].every((i) => i.complete && i.naturalWidth > 0), id), 8000);
    await sleep(250);
    const f = path.join(OUT, `${name}.png`);
    await card.screenshot({ path: f });
    pictures.push(f);
  };
  // The box a card holds: its form, placeholder and look (the ask card's, for the same look).
  const boxOf = (p, key) => p.evaluate((k) => {
    const f = document.querySelector(`[data-dk-card="${k}"] form.dk-say`);
    if (!f) return null;
    const ta = f.querySelector('textarea'), b = f.querySelector('button'), s = getComputedStyle(f), r = f.getBoundingClientRect(), card = f.closest('[data-dk-card]').getBoundingClientRect();
    const last = f.closest('[data-dk-card]').querySelector('.i-rows').getBoundingClientRect();
    // Centres (CSS px): the box's, its line of words' (or the placeholder's), Send's.
    const t = ta.getBoundingClientRect(), sb = b.getBoundingClientRect(), cs = getComputedStyle(ta);
    const cy = +((r.top + r.bottom) / 2).toFixed(2), line = +(t.bottom - parseFloat(cs.paddingBottom) - parseFloat(cs.lineHeight) / 2).toFixed(2), sendCy = +((sb.top + sb.bottom) / 2).toFixed(2);
    return { act: f.dataset.dkForm, cp: f.dataset.dkCp || null, ph: ta && ta.placeholder, send: !!b && b.type === 'submit', bg: s.backgroundColor, radius: s.borderRadius, h: Math.round(r.height), w: Math.round(r.width), inCard: r.left >= card.left && r.right <= card.right, underRows: r.top >= last.bottom, cy, line, sendCy };
  }, key);

  // Light first, for its look; then dark, answered.
  for (const theme of ['light', 'dark']) {
    const { c, p } = await open(theme);
    const pick = await boxOf(p, `cp:${cp.id}`);
    const ask = await boxOf(p, `cp:${((await hub.state()).checkpoints || []).find((x) => x.kind === 'ask' && x.state === 'open').id}`);
    const same = !!pick && !!ask && pick.act === ask.act && pick.bg === ask.bg && pick.radius === ask.radius && pick.h === ask.h && pick.w === ask.w;
    check(`pick_card_has_the_ask_cards_box_${theme}`, !!pick && pick.act === 'cp-text' && pick.cp === cp.id && pick.ph === 'Something else? Type it here' && pick.send && pick.inCard && pick.underRows && same, JSON.stringify({ pick, ask }));
    // One centre at one line ("nothing is vertically centered"): the box 48 px, its placeholder on its middle (Send comes with the words).
    check(`pick_card_box_one_centre_${theme}`, !!pick && pick.h === 48 && Math.abs(pick.line - pick.cy) <= 1, JSON.stringify(pick));
    await shotCard(p, cp.id, `pick-card-412-${theme}`);
    if (theme === 'dark') {
      // Words typed: the box shows them and Send comes, as on an ask's card.
      await p.tap(`[data-dk-card="cp:${cp.id}"] form.dk-say textarea`);
      await p.keyboard.type(WORDS);
      await p.evaluate(() => document.activeElement && document.activeElement.blur());
      await sleep(200);
      const has = await p.evaluate((k) => document.querySelector(`[data-dk-card="cp:${k}"] form.dk-say`).classList.contains('has'), cp.id);
      check('pick_card_box_takes_words', has);
      const typed = await boxOf(p, `cp:${cp.id}`);
      check('pick_card_send_comes_with_words_centred', !!typed && typed.sendCy > 0 && (typed.h > 48 || Math.abs(typed.sendCy - typed.cy) <= 1), JSON.stringify(typed));
      await shotCard(p, cp.id, 'pick-card-412-dark-words');
      // Sent: the card goes to its one line; the hub has the words; the waiting `ravenry pick` prints them.
      await p.tap(`[data-dk-card="cp:${cp.id}"] form.dk-say textarea`);
      await p.keyboard.press('End');
      await p.keyboard.press('Enter');
      const line = await until(() => p.evaluate((k) => { const e = document.querySelector(`[data-dk-sent="${k}"]`); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, `cp:${cp.id}`), 10000);
      check('pick_words_card_one_line', !!line && line.includes(T('pdesk.sent', { what: WORDS })), String(line));
      const done = await until(async () => { const r = await (await fetch(`${base}/api/checkpoints?all=1`)).json(); return (r.checkpoints || []).find((x) => x.id === cp.id && x.state !== 'open') || null; }, 10000);
      check('pick_words_answered_at_the_hub', !!done && done.state === 'answered' && done.answer && done.answer.text === WORDS && !done.answer.pick && done.answer.by === 'phone', JSON.stringify(done && { state: done.state, answer: done.answer }));
      const code = await Promise.race([exited, sleep(10000).then(() => 'still waiting')]);
      check('ravenry_pick_prints_the_words', code === 0 && out === `${WORDS}\n`, JSON.stringify({ code, out, err: err.slice(-300) }));
      console.log(`ROUND TRIP  ravenry pick exited ${code}, printed ${JSON.stringify(out)}`);
      // Words first, then a row: the pick with the words as its note.
      if (boatPick) {
        await p.tap(`[data-dk-card="cp:${boatPick.id}"] form.dk-say textarea`);
        await p.keyboard.type(NOTE);
        await p.evaluate(() => document.activeElement && document.activeElement.blur());
        await sleep(200);
        await p.tap(`[data-dk-card="cp:${boatPick.id}"] .i-pick .i-row[data-dk="pick"][data-k="1"]`);
        const pk = await until(async () => { const r = await (await fetch(`${base}/api/checkpoints?all=1`)).json(); return (r.checkpoints || []).find((x) => x.id === boatPick.id && x.state !== 'open') || null; }, 10000);
        check('pick_row_takes_the_words_as_its_note', !!pk && pk.state === 'answered' && pk.answer && pk.answer.pick && pk.answer.pick.label === PICK.labels[1] && pk.answer.pick.note === NOTE, JSON.stringify(pk && pk.answer));
      } else check('pick_row_takes_the_words_as_its_note', false, 'no board pick');
    }
    await c.close();
  }
} catch (e) {
  check('ran_to_the_end', false, e.stack || e.message);
} finally {
  if (cli && cli.exitCode === null) cli.kill();
  if (browser) await browser.close().catch(() => {});
  if (board) board.stop();
}
console.log(`\n${passed} passed, ${failed} failed. Pictures in ${OUT}:`);
for (const f of pictures) console.log('  ' + f);
// This run's folder: gone when every check passed, kept to look into when one failed.
if (!failed) { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch { /* left */ } } else console.log(`Its board kept in ${WORK}`);
process.exit(failed ? 1 : 0);
