#!/usr/bin/env node
// Notices on the phone, said by the thing they are about (docs/NOTIFICATIONS.md,
// the notifications picture A, picked 2026-12-01: "The notifications are very
// annoying, they should be integrated to the design, not be ugly pop ups that
// hide the view"). The hub's board at a phone's 412 x 915 and 360 x 800,
// headless Chromium, dark, signed in as a phone on the Mac's Wi-Fi
// (hub/tools/as-phone.mjs), on hub/tools/worker-fixture.mjs's board with the
// three calls of hub/tools/seen-fixture.mjs (a worker's permission in
// chord-lab, a real `ravenry pick` in song-book, a real `ravenry ask` in
// map-sketch). By the person's taps and what lands at the hub:
//
//   - from elsewhere: a decision recorded for a project with no card answered
//     here raises "Updates 1" in the Desk's chips; tapped, the day's Activity
//     opens in the Desk's place with its line (Undo and Show), the count is
//     seen; Back to the Desk;
//   - an error: an answer the hub refuses (its route made to fail once) is a
//     red band on its own card, "Allowed once did not reach it." and the why,
//     Try again and Open it; Try again, the route working again, answers it
//     at the hub and the band goes;
//   - a decision saved after a card answered here: the pick answered (B) is
//     its answered line ("Answered", "You picked B: ..."), and a decision
//     recorded for its project puts Undo with its minute on that line, a green
//     edge draining under it; Undo takes the decision back at the hub and the
//     line says Undone;
//   - a card answered on another screen (the phone's alert): "Answered
//     elsewhere" in Updates and Activity;
//   - a call that comes while the Desk is open: its card on the Desk and only
//     its Updates line ("tide-tables needs you: ..."), whose Show brings
//     the Desk to that card; nothing floats for it;
//   - a nudge: Send with an empty box says it under the box, in red;
//   - nothing floats: no #toast, no .toast, no notice with position fixed or
//     absolute over the page (the draining edge, inside its line, aside), no
//     sheet or menu left open over the Desk,
//     every notice inside its card or view, nothing past the screen's width.
// Pictures in OUT (phone-A.png: the picture A's three at once).
//
//   node tools/notices-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { lanAddress, phoneProxy, freePort } from '../../../hub/tools/as-phone.mjs';
import { startWorkerBoard, until } from '../../../hub/tools/worker-fixture.mjs';
import { seenBoardCalls, ASK, NEW_CALLS } from '../../../hub/tools/seen-fixture.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const REPO = path.resolve(APP, '..', '..');
const OUT = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(APP, '.tmp', 'notices-web-check'));
const BIN = path.resolve(process.env.RAVENRYD || path.join(REPO, 'daemon', 'ravenryd'));
const EN = JSON.parse(fs.readFileSync(path.join(REPO, 'shared', 'strings', 'en.json'), 'utf8'));
const T_ = (k, v = {}) => String(EN[k]).replace(/\{(\w+)\}/g, (m, x) => (x in v ? String(v[x]) : m));
const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const LAN = lanAddress();
if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header; nothing listens there).'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${!ok && detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (ok) passed++; else failed++; };

// Every notice in the flow of its element: nothing fixed or absolute over the page, no toast element at all.
const FLOATING = () => {
  const out = [];
  for (const el of document.querySelectorAll('#toast, #ps-toast, .toast, .ps-toast')) out.push(`toast element ${el.id || el.className}`);
  for (const el of document.querySelectorAll('.nt-band, .nt-under, .nt-ans, .nt-page, .nt-row, .nt-fin, .nt-up, [role="status"]:not(.sr-only):not(#announce)')) {
    const st = getComputedStyle(el);
    if (st.position === 'fixed' || st.position === 'absolute') out.push(`${el.className} is ${st.position}`);
  }
  // No sheet or menu left over the Desk (the usage sheet, the idle projects' sheet, a menu, a modal).
  for (const el of document.querySelectorAll('#usage-sheet, #idle-sheet, #pmenu, #cx, #modal')) {
    const r = el.getBoundingClientRect();
    if (r.width && r.height && getComputedStyle(el).visibility !== 'hidden' && (el.innerText || '').trim()) out.push(`leftover ${el.id}: ${(el.innerText || '').trim().slice(0, 40)}`);
  }
  // Anything fixed with words in it, over the Desk, that is not one of the app's own bars and sheets.
  for (const el of document.querySelectorAll('body *')) {
    const st = getComputedStyle(el);
    if (st.position !== 'fixed' || el.closest('#bnav, #lv-fs, #modal, #pmenu, #cx, #usage-sheet, #idle-sheet, .idle-sheet, #pbar, .mc-sheet, #dk-ls-sheet, #dk-tk-sheet, #announce')) continue;
    const r = el.getBoundingClientRect();
    if (r.width && r.height && (el.innerText || '').trim()) out.push(`fixed ${el.id || el.className}: ${(el.innerText || '').trim().slice(0, 40)}`);
  }
  return out;
};

fs.mkdirSync(path.join(REPO, 'hub', '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(REPO, 'hub', '.tmp', 'notices-web-'));
const standin = await freePort();
let B = null, browser = null, calls = null;
try {
  B = await startWorkerBoard({ T, bin: BIN, phoneStandin: standin, env: { FAKE_STREAM_SLOW_MS: '90000' } });
  const PH = `http://${LAN}:${B.port}`;
  const KEY = JSON.parse(fs.readFileSync(path.join(B.mc, 'phone.json'), 'utf8')).key;
  calls = await seenBoardCalls(B, T);
  check('three_calls_at_the_hub', !!calls.permission && !!calls.pick && !!calls.ask, JSON.stringify(Object.keys(calls)));
  const K = { perm: `cp:${calls.permission.id}`, pick: `cp:${calls.pick.id}`, ask: `cp:${calls.ask.id}` };
  const cpState = async (id) => ((await (await fetch(`${B.base}/api/checkpoints?all=1`)).json()).checkpoints || []).find((c) => c.id === id) || null;

  fs.mkdirSync(path.join(T, 'browser-home'), { recursive: true });
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(T, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' }, ...(process.env.RAVENRY_CHROME ? { executablePath: process.env.RAVENRY_CHROME } : {}) });
  const ctx = async (width, height) => {
    const c = await browser.newContext({ proxy: phoneProxy(standin), viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    // Every card full (no look watched): this check is about notices, not Seen, still waiting.
    await c.addInitScript(() => { try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ } });
    return c;
  };
  const c = await ctx(412, 915);
  const p = await c.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const floats = [];
  const noFloat = async (where) => { const f = await p.evaluate(FLOATING); if (f.length) floats.push(`${where}: ${f.join(' | ')}`); };
  const wide = (page) => page.evaluate(() => {
    const W = document.documentElement.clientWidth, out = [];
    if (document.documentElement.scrollWidth > W + 1) out.push(`page ${document.documentElement.scrollWidth}`);
    for (const el of document.querySelectorAll('.nt-band, .nt-under, .nt-ans, .nt-act, .nt-row, .nt-up, .nt-seg')) { const r = el.getBoundingClientRect(); if (r.width && (r.right > W + 1 || r.left < -1)) out.push(`${el.className} ${Math.round(r.left)}..${Math.round(r.right)}`); }
    return out;
  });
  const shot = async (page, name, { full = false } = {}) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(350);
    await page.screenshot({ path: path.join(OUT, name), fullPage: full });
  };
  await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
  await until(() => p.evaluate((ks) => ks.every((k) => document.querySelector(`#dk [data-dk-card="${k}"]`)), [K.perm, K.pick, K.ask]), 20000);
  await noFloat('desk at first');

  // ------------------------------------------------------------ from elsewhere: Updates, then Activity
  const r1 = await B.post('/api/decisions/record', { quote: 'Keep the map sketch in pencil grey.', project: 'chord-lab', scope: 'sketch colour' });
  check('elsewhere_decision_recorded', r1.status === 200, JSON.stringify(r1));
  const up = await until(() => p.evaluate(() => { const b = document.querySelector('#dk .dk-sum .nt-up'); return b && b.querySelector('b') ? b.innerText.replace(/\s+/g, ' ').trim() : null; }), 8000);
  check('elsewhere_raises_updates_1', up === `${T_('notice.updates')} 1`, String(up));
  await noFloat('updates raised');
  // The same thing said twice in a row is one line of Activity, "x2", at the newest time.
  await p.evaluate(() => { window.__nt.mine('Copied the same twice.', null); window.__nt.mine('Copied the same twice.', null); });
  check('repeat_merged_x2', await p.evaluate(() => { const l = window.__nt.day.filter((d) => d.text === 'Copied the same twice.'); return l.length === 1 && l[0].times === 2; }));
  await p.tap('#dk .dk-sum .nt-up');
  const act = await until(() => p.evaluate(() => { const pg = document.querySelector('#dk .nt-page'); return pg ? { rows: [...pg.querySelectorAll('.nt-row')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()), cards: document.querySelectorAll('#dk [data-dk-card]').length } : null; }), 5000);
  check('updates_opens_activity_in_the_desks_place', !!act && act.cards === 0, JSON.stringify(act));
  // Activity is the Desk's own view: the bottom bar keeps Desk lit, never More (where Pages lives).
  const litBar = await p.evaluate(() => (document.querySelector('#bnav .pn-d.on') || {}).dataset?.pnav || '');
  check('activity_keeps_desk_lit_in_the_bar', litBar === 'desk', litBar);
  check('activity_has_the_decision_with_undo_and_show', !!act && act.rows.some((r) => r.includes('Saved your decision: the sketch colour.') && r.includes(T_('notice.undo')) && r.includes(T_('dec.show'))), JSON.stringify(act));
  check('activity_repeat_says_x2', !!act && act.rows.some((r) => r.includes('Copied the same twice.') && /x2/.test(r)), JSON.stringify(act && act.rows));
  await shot(p, 'phone-activity.png');
  check('activity_nothing_past_412', !(await wide(p)).length, JSON.stringify(await wide(p)));
  await noFloat('activity');
  await p.tap('#dk [data-nt-back]');
  const backAt = await until(() => p.evaluate(() => (document.querySelector('#dk [data-dk-card]') && !document.querySelector('#dk .nt-page') ? (document.querySelector('#dk .nt-up') || {}).innerText || '' : null)), 5000);
  check('back_to_the_desk_updates_seen', backAt !== null && !/\d/.test(backAt), String(backAt));

  // ------------------------------------------------------------ an error on its own card, Try again
  let failOnce = true;
  await p.route('**/api/checkpoints/answer', async (route) => {
    if (failOnce) { failOnce = false; await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'ravenryd did not take the answer (unreachable).' }) }); return; }
    await route.continue();
  });
  await p.evaluate((k) => document.querySelector(`#dk [data-dk-card="${k}"]`).scrollIntoView({ block: 'center' }), K.perm);
  await p.tap(`#dk [data-dk-card="${K.perm}"] [data-dk="perm-once"]`);
  const band = await until(() => p.evaluate((k) => { const b = document.querySelector(`#dk [data-dk-card="${k}"] .nt-band`); return b ? { text: b.innerText.replace(/\s+/g, ' ').trim(), retry: !!b.querySelector('[data-nt-retry]'), open: !!b.querySelector('[data-nt-open]') } : null; }, K.perm), 6000);
  check('error_band_on_its_own_card', !!band && band.text.includes(T_('notice.didNotReach', { said: T_('pdesk.sentAllowedOnce') })) && band.text.includes('ravenryd did not take the answer') && band.retry, JSON.stringify(band));
  check('error_band_only_there', await p.evaluate(() => document.querySelectorAll('.nt-band').length === 1));
  // Kept through a new state of the board (the Desk drawn again).
  await B.post('/api/decisions/record', { quote: 'A second thing from elsewhere.', project: 'chord-lab', scope: 'second' }).catch(() => null);
  await sleep(1500);
  check('error_band_stays_through_a_redraw', await p.evaluate((k) => !!document.querySelector(`#dk [data-dk-card="${k}"] .nt-band`), K.perm));
  await noFloat('error band');

  // ------------------------------------------------------------ the pick answered, then a decision: Undo in place
  await p.evaluate((k) => document.querySelector(`#dk [data-dk-card="${k}"]`).scrollIntoView({ block: 'center' }), K.pick);
  await p.tap(`#dk [data-dk-card="${K.pick}"] .i-row[data-dk="pick"][data-k="1"]`);
  const line = await until(() => p.evaluate((k) => { const e = document.querySelector(`#dk [data-dk-sent="${k}"]`); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, K.pick), 10000);
  check('answered_line_in_place_of_the_card', !!line && line.includes(T_('notice.answered')) && line.includes('You picked B') && line.includes('song-book'), String(line));
  const r2 = await B.post('/api/decisions/record', { quote: 'The readout shows six strings, the frets lit.', project: 'song-book', scope: 'chord readout' });
  const decId = r2.body && r2.body.decision && r2.body.decision.id;
  const undoLine = await until(() => p.evaluate((k) => { const e = document.querySelector(`#dk [data-dk-sent="${k}"]`); const u = e && e.querySelector('[data-nt-undo]'); const d = e && e.querySelector('.nt-drain'); return u && d ? { text: e.innerText.replace(/\s+/g, ' ').trim(), undo: u.innerText.trim(), drain: parseFloat(d.style.width) } : null; }, K.pick), 8000);
  check('decision_shows_undo_on_the_answered_line', !!undoLine && undoLine.text.includes(T_('notice.decisionOn', { scope: 'chord readout' })) && /^Undo\s+(1:00|0:[0-5]\d)$/.test(undoLine.undo) && undoLine.drain > 50, JSON.stringify(undoLine));
  check('decision_not_in_updates_as_new', await p.evaluate((id) => !window.__nt.fresh().some((d) => d.key === `decision:${id}`), decId));
  // Updates counts what waits there: the new ones and the error still on its card.
  check('updates_counts_waiting', await p.evaluate(() => { const b = document.querySelector('#dk .nt-up b'); const fr = window.__nt.fresh().length; const er = window.__nt.day.filter((d) => d.kind === 'error' && d.needs && !d.resolved).length; return !!b && Number(b.innerText) === fr + er && er >= 1; }));
  await noFloat('undo line');
  // The picture A: the answered line with Undo, the band on its card, the next call.
  await shot(p, 'phone-A.png', { full: true });
  check('desk_nothing_past_412', !(await wide(p)).length, JSON.stringify(await wide(p)));
  const undoAt = Date.now();
  await p.tap(`#dk [data-dk-sent="${K.pick}"] [data-nt-undo]`);
  const undone = await until(async () => { const j = await (await fetch(`${B.base}/api/decisions?page=1`)).json(); const all = [...(j.decisions || j.entries || j.list || [])]; const d = all.find((x) => x.id === decId); return d && (d.undone || d.undone_at || d.state === 'undone' || d.removed) ? d : (d ? null : { gone: true }); }, 6000);
  check('undo_takes_the_decision_back_at_the_hub', !!undone, JSON.stringify(undone));
  const saysUndone = await until(() => p.evaluate((k) => { const e = document.querySelector(`#dk [data-dk-sent="${k}"]`); return e && e.innerText.includes('Undone') && !e.querySelector('[data-nt-undo]') ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, K.pick), 5000);
  check('answered_line_says_undone', !!saysUndone, String(saysUndone));
  void undoAt;

  // ------------------------------------------------------------ Try again answers the call that failed
  await p.evaluate((k) => document.querySelector(`#dk [data-dk-card="${k}"]`).scrollIntoView({ block: 'center' }), K.perm);
  await p.tap(`#dk [data-dk-card="${K.perm}"] .nt-band [data-nt-retry]`);
  const permDone = await until(async () => { const cp = await cpState(calls.permission.id); return cp && cp.state !== 'open' ? cp : null; }, 10000);
  check('try_again_answers_it_at_the_hub', !!permDone && permDone.state === 'answered', JSON.stringify(permDone && { state: permDone.state, answer: permDone.answer }));
  check('band_goes_once_it_worked', await until(() => p.evaluate(() => !document.querySelector('.nt-band')), 5000));

  // ------------------------------------------------------------ a card answered on another screen
  const ph = await B.answerOnPhone({ id: calls.ask.id, choice: 2 });
  check('ask_answered_from_the_alert', ph.status === 200, JSON.stringify(ph.body));
  const up2 = await until(() => p.evaluate((w) => (window.__notices || []).some((n) => n.kind === 'elsewhere' && n.text.startsWith(w)) ? Number((document.querySelector('#dk .nt-up b') || {}).innerText || 0) : null, T_('notice.answeredElsewhere', { title: '' }).trim()), 12000);
  check('answered_elsewhere_raises_updates', up2 >= 1, String(up2));
  await p.tap('#dk .dk-sum .nt-up');
  const act2 = await until(() => p.evaluate(() => { const pg = document.querySelector('#dk .nt-page'); return pg ? [...pg.querySelectorAll('.nt-row')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()) : null; }), 5000);
  check('answered_elsewhere_in_activity', !!act2 && act2.some((r) => r.includes(T_('notice.answeredElsewhere', { title: ASK.question }).slice(0, 40))), JSON.stringify(act2));
  check('activity_keeps_what_was_done_here', !!act2 && act2.some((r) => r.includes('You picked B')) && act2.some((r) => r.includes('did not take the answer')), JSON.stringify(act2));
  await shot(p, 'phone-activity-day.png');
  await p.tap('#dk [data-nt-back]');
  await sleep(500);

  // ------------------------------------------------------------ a call that comes: its card, and only its Updates line
  const made = await NEW_CALLS.make(B, T);
  const tide = made.find((x) => x.kind === 'ask');
  check('new_call_at_the_hub', !!tide, JSON.stringify(made.map((x) => x && x.kind)));
  if (tide) {
    const tk = `cp:${tide.id}`;
    const said = await until(() => p.evaluate((k) => { const n = (window.__notices || []).find((x) => x.kind === 'elsewhere' && x.where === `needs:${k.slice(3)}`); return n && document.querySelector(`#dk [data-dk-card="${k}"]`) ? n.text : null; }, tk), 15000);
    check('new_call_its_card_and_its_updates_line', !!said && said.startsWith('tide-tables needs you: ') && said.includes(NEW_CALLS.ask.question.slice(0, 20)), String(said));
    check('new_call_said_nowhere_else', await p.evaluate(() => !document.querySelector('.nt-band, .nt-under') && (window.__notices || []).filter((n) => /needs you/.test(n.text)).every((n) => n.kind === 'elsewhere')));
    await noFloat('a call came');
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.tap('#dk .dk-sum .nt-up');
    await until(() => p.evaluate(() => !!document.querySelector('#dk .nt-page')), 5000);
    // Found by its row each time: the list is drawn again as the other new calls arrive (newest first), so a mark
    // put on the button goes with the old drawing.
    const show = p.locator(`#dk .nt-row[data-nt-row="needs:${tide.id}"] [data-nt-act]`).filter({ hasText: /^\s*Show\s*$/ });
    const showAt = !!(await until(() => show.count().then((n) => n === 1), 5000));
    check('its_activity_line_has_show', showAt);
    await shot(p, 'phone-activity-needs.png');
    if (showAt) await show.tap();
    const onCard = await until(() => p.evaluate((k) => { const el = document.querySelector(`#dk [data-dk-card="${k}"]`); if (!el || document.querySelector('#dk .nt-page')) return null; const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 ? { top: Math.round(r.top), lit: el.classList.contains('nt-lit') } : null; }, tk), 5000);
    check('show_brings_the_desk_to_that_card', !!onCard, JSON.stringify(onCard));
    await noFloat('show a call');
  }

  // ------------------------------------------------------------ a nudge under its box
  const box = await p.evaluate(() => { const f = document.querySelector('#dk form.dk-say'); if (!f) return null; f.scrollIntoView({ block: 'center' }); return f.dataset.dkKey || 'form'; });
  if (box) {
    // Return with nothing in it: a question's box has no arrow until there are words.
    await p.tap('#dk form.dk-say textarea');
    await p.keyboard.press('Enter');
    const nudge = await until(() => p.evaluate(() => { const u = document.querySelector('#dk form.dk-say + .nt-under.bad'); return u ? u.innerText.trim() : null; }), 4000);
    check('nudge_under_its_box', !!nudge, String(nudge));
    await p.type('#dk form.dk-say textarea', 'x');
    check('nudge_goes_when_typing', await until(() => p.evaluate(() => !document.querySelector('.nt-under.bad')), 3000));
  } else console.log('skip nudge_under_its_box: no reply box left on the Desk');

  check('nothing_floats_at_412', !floats.length, floats.join(' || '));
  check('no_page_errors_412', !errors.length, errors.join(' | '));

  // ------------------------------------------------------------ 360 wide: Updates and Activity fit
  const c3 = await ctx(360, 800);
  const p3 = await c3.newPage();
  const err3 = [];
  p3.on('pageerror', (e) => err3.push(e.message));
  await p3.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
  await until(() => p3.evaluate(() => !!document.querySelector('#dk .dk-h')), 15000);
  await B.post('/api/decisions/record', { quote: 'Narrow screens keep every word.', project: 'map-sketch', scope: 'narrow screens' });
  const up3 = await until(() => p3.evaluate(() => (document.querySelector('#dk .nt-up b') || {}).innerText || null), 8000);
  check('360_updates_raised', !!up3, String(up3));
  check('360_desk_nothing_past', !(await wide(p3)).length, JSON.stringify(await wide(p3)));
  await shot(p3, 'phone-360-desk.png');
  await p3.tap('#dk .dk-sum .nt-up');
  await until(() => p3.evaluate(() => !!document.querySelector('#dk .nt-page')), 5000);
  check('360_activity_nothing_past', !(await wide(p3)).length, JSON.stringify(await wide(p3)));
  await shot(p3, 'phone-360-activity.png');
  const f3 = await p3.evaluate(FLOATING);
  check('nothing_floats_at_360', !f3.length, f3.join(' | '));
  check('no_page_errors_360', !err3.length, err3.join(' | '));
} catch (e) {
  check('ran_to_the_end', false, e.stack || e.message);
} finally {
  try { if (browser) await browser.close(); } catch { /* gone */ }
  try { if (B) B.stop(); } catch { /* gone */ }
}
console.log(`${failed ? 'FAIL' : 'pass'}: ${passed} passed, ${failed} failed. Pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
