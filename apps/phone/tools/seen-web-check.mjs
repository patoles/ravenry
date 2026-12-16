#!/usr/bin/env node
// Seen, still waiting on the phone (the seen-cards picture B, 2026-12-01:
// "after opening a first time a card but closing it without making a choice
// should display it in a collapsed version so it doesn't take all the space
// until the user actually answers it"): the hub's board at a phone's 412 x
// 915, headless Chromium, dark, signed in as a phone on the Mac's Wi-Fi
// (hub/tools/as-phone.mjs), on hub/tools/worker-fixture.mjs's board: a real
// ravenryd, a worker on cards whose stand-in claude asks a permission
// (never a model run), and real `ravenry pick` and `ravenry ask` from panes
// of quiet projects. By the person's scrolls and taps:
//
//   - three calls, none seen: each card full, no "Seen, still waiting";
//   - each looked at for 2 s (most of it on the screen): told to the hub as
//     seen (state.deskSeen, its mark), still full while it is looked at;
//     the first scrolled out of sight folds at once, the screen staying on
//     the card read;
//   - another page, then the Desk again: all three folded under "Seen,
//     still waiting · 3", the newest first, two lines each (kind in its
//     colour, project, waiting, the whole question in bold, cut only at its
//     end), the pick with its strip of pictures, B blue;
//   - two new calls: full, above the rule;
//   - the two arriving above the call read, out of sight, while he is at
//     it (a key now and then; the column holds its place): Your calls' head pinned at the top under the chips says
//     "Your calls · 5" and "1 new above", then "2 new above" (the new-above
//     picture B); a tap on it goes up to the newest, in sight under the
//     head, the words gone (read below Your calls: desk-web-check.mjs);
//   - the counts still count the folded ones: the badge, the calls chip and
//     Your calls say 5;
//   - the pick tapped once: its chat at once, the pick at its foot with its
//     three pictures; B tapped there: its waiting `ravenry pick` gets it;
//   - a folded call of a session (the permission) tapped: its chat opens at
//     once, the call at its foot with its answers;
//   - an open call card of a session tapped on its words: its chat, the call
//     at its foot with its answers;
//   - a card that changes counts as new again (a seen mark with another
//     question is not this card's);
//   - the app put away: a card looked at folds.
// Each screen: nothing past 412, no page errors. Pictures in OUT.
//
//   node tools/seen-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lanAddress, phoneProxy, freePort } from '../../../hub/tools/as-phone.mjs';
import { startWorkerBoard, until } from '../../../hub/tools/worker-fixture.mjs';
import { seenBoardCalls, NEW_CALLS } from '../../../hub/tools/seen-fixture.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const REPO = path.resolve(APP, '..', '..');
const OUT = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(APP, '.tmp', 'seen-web-check'));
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

fs.mkdirSync(path.join(REPO, 'hub', '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(REPO, 'hub', '.tmp', 'seen-web-'));
const standin = await freePort();
let B = null, browser = null, calls = null;
try {
  B = await startWorkerBoard({ T, bin: BIN, phoneStandin: standin, env: { FAKE_STREAM_SLOW_MS: '90000' } });
  const PH = `http://${LAN}:${B.port}`;
  const KEY = JSON.parse(fs.readFileSync(path.join(B.mc, 'phone.json'), 'utf8')).key;
  calls = await seenBoardCalls(B, T);
  check('three_calls_at_the_hub', !!calls.permission && !!calls.pick && !!calls.ask, JSON.stringify(Object.keys(calls)));

  fs.mkdirSync(path.join(T, 'browser-home'), { recursive: true });
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(T, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' }, ...(process.env.RAVENRY_CHROME ? { executablePath: process.env.RAVENRY_CHROME } : {}) });
  const c = await browser.newContext({ proxy: phoneProxy(standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  const p = await c.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const posts = [];
  p.on('request', (r) => { if (r.method() === 'POST' && /\/api\//.test(r.url())) posts.push({ path: new URL(r.url()).pathname, body: r.postData() }); });
  const answers = [];
  p.on('response', async (r) => { if (r.request().method() === 'POST' && /\/api\/checkpoints\/answer/.test(r.url())) answers.push({ status: r.status(), body: await r.text().catch(() => '') }); });
  await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
  const cut = () => p.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const out = [];
    if (document.documentElement.scrollWidth > W + 1) out.push(`page ${document.documentElement.scrollWidth}`);
    for (const el of document.querySelectorAll('#dk .dk-card, #dk .dk-card .fd, #dk .dk-card .fd-s, #dk .dk-seen, #dk .dk-card .i-fold')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > W + 1 || r.left < -1)) out.push(`${el.className || el.tagName} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    return out;
  });
  // The Desk as drawn: each card's key, folded or not, and where the rule is.
  const desk = () => p.evaluate(() => {
    const col = document.querySelector('#dk [data-dk-col="calls"]');
    if (!col) return null;
    const out = { order: [], rule: null, head: (col.querySelector('.dk-h') || {}).innerText || '' };
    for (const el of col.children) {
      if (el.classList.contains('dk-seen')) out.rule = { at: out.order.length, text: el.innerText.trim() };
      else if (el.dataset.dkCard) out.order.push({ key: el.dataset.dkCard, folded: el.dataset.dkFolded === '1', fold: !!el.querySelector('.i-fold'), text: el.innerText });
    }
    return out;
  });
  const keyOf = (cp) => `cp:${cp.id}`;
  const K = { perm: keyOf(calls.permission), pick: keyOf(calls.pick), ask: keyOf(calls.ask) };
  const cardSel = (k) => `#dk [data-dk-card="${k}"]`;
  const seenAt = async () => (await B.state()).deskSeen || {};

  // ------------------------------------------------------------ three calls, none seen
  const d0 = await until(async () => { const d = await desk(); return d && d.order.length === 3 ? d : null; }, 20000);
  check('none_seen_all_full_no_rule', !!d0 && d0.order.every((x) => !x.folded) && !d0.rule, JSON.stringify(d0 && d0.order.map((x) => [x.key, x.folded])));
  // Looked at, one at a time, 2.5 s each, the newest (top) first; a field never touched.
  await p.evaluate(() => window.scrollTo(0, 0));
  const order0 = d0 ? d0.order.map((x) => x.key) : [];
  await sleep(2600);
  const firstSeen = await until(async () => (await seenAt())[order0[0]], 6000);
  check('looked_at_2s_told_to_the_hub', !!firstSeen && posts.some((x) => x.path === '/api/desk/seen' && JSON.parse(x.body).key === order0[0]), JSON.stringify(await seenAt()));
  const still = await desk();
  check('looked_at_stays_full_while_looked_at', !!still && still.order.find((x) => x.key === order0[0]) && !still.order.find((x) => x.key === order0[0]).folded && !still.rule, JSON.stringify(still && still.order.map((x) => [x.key, x.folded])));
  // The second card brought to the top: the first goes out of sight, left, and folds; the screen stays on the second.
  // A card just under the count chips (held at the top once the page scrolls: measured again after the first move).
  const toTop = (sel) => p.evaluate((q) => { const el = document.querySelector(q); const sum = document.querySelector('#dk .dk-sum'); for (let i = 0; i < 2; i++) window.scrollBy(0, el.getBoundingClientRect().top - (sum ? sum.getBoundingClientRect().bottom : 0) - 4); return el.getBoundingClientRect().top; }, sel);
  const y1 = await toTop(cardSel(order0[1]));
  const folded1 = await until(async () => { const d = await desk(); const x = d && d.order.find((o) => o.key === order0[0]); return x && x.folded ? d : null; }, 5000);
  const y1b = await p.evaluate((sel) => document.querySelector(sel).getBoundingClientRect().top, cardSel(order0[1]));
  check('scrolled_past_folds_under_the_rule', !!folded1 && !!folded1.rule && folded1.order.findIndex((o) => o.key === order0[0]) >= folded1.rule.at, JSON.stringify(folded1));
  check('fold_keeps_the_card_read_in_place', Math.abs(y1b - y1) <= 2, `${y1} -> ${y1b}`);
  await sleep(2600);
  // The third: the second scrolled out of sight.
  await toTop(cardSel(order0[2]));
  await sleep(2800);
  const all3 = await until(async () => { const s = await seenAt(); return [K.perm, K.pick, K.ask].every((k) => s[k]) ? s : null; }, 6000);
  check('all_three_seen_at_the_hub', !!all3, JSON.stringify(await seenAt()));
  // Another page, then the Desk again.
  await p.tap('[data-pnav="more"]');
  await sleep(500);
  await p.tap('[data-pnav="desk"]');
  const d1 = await until(async () => { const d = await desk(); return d && d.order.length === 3 && d.order.every((x) => x.folded) ? d : null; }, 8000);
  check('another_page_then_desk_all_three_folded', !!d1 && !!d1.rule && d1.rule.at === 0 && d1.rule.text === `${T_('desk.seenWaiting')} · 3`, JSON.stringify(d1));
  // The newest first, as the calls above: the ask, then the pick, then the permission (asked first).
  check('folded_newest_first', !!d1 && d1.order.map((x) => x.key).join(' ') === [K.ask, K.pick, K.perm].join(' '), JSON.stringify(d1 && d1.order.map((x) => x.key)));

  // ------------------------------------------------------------ the folded rows
  const rows = await p.evaluate(() => [...document.querySelectorAll('#dk .dk-fold')].map((a) => {
    const fd = a.querySelector('.fd');
    const kd = a.querySelector('.fd-l .kd');
    const q = a.querySelector('.fd-q');
    const r = a.getBoundingClientRect();
    return { key: a.dataset.dkCard, line1: a.querySelector('.fd-l').innerText.replace(/\s+/g, ' ').trim(), kind: kd.innerText.trim(), kindColor: getComputedStyle(kd).color, mark: !!kd.querySelector('svg'),
      pCut: a.querySelector('.fd-p').scrollWidth > a.querySelector('.fd-p').clientWidth, q: q.innerText, qWeight: getComputedStyle(q).fontWeight, qCut: q.scrollWidth > q.clientWidth, qEllipsis: getComputedStyle(q).textOverflow, h: Math.round(r.height), chev: !!a.querySelector('.fd-c svg'),
      strip: [...a.querySelectorAll('.fd-t')].map((t) => ({ letter: t.querySelector('b').innerText, bg: getComputedStyle(t.querySelector('b')).backgroundColor, img: t.querySelector('img').naturalWidth })) };
  }));
  const row = (k) => rows.find((x) => x.key === k) || {};
  check('folded_perm_line1', row(K.perm).kind === 'Claude Code asks' && row(K.perm).kindColor === 'rgb(191, 90, 242)' && /·\s*chord-lab/.test(row(K.perm).line1) && new RegExp(`(${T_('pdesk.isNew')}|waiting \\d+ min)$`).test(row(K.perm).line1) && row(K.perm).mark, JSON.stringify(row(K.perm)));
  check('folded_projects_whole_at_412', rows.every((x) => !x.pCut), JSON.stringify(rows.map((x) => [x.line1, x.pCut])));
  check('folded_perm_question_bold', row(K.perm).q === 'Write probe text to probe.txt' && Number(row(K.perm).qWeight) >= 700, JSON.stringify(row(K.perm)));
  check('folded_pick_line1', row(K.pick).kind === T_('pdesk.kindPick') && row(K.pick).kindColor === 'rgb(255, 159, 10)' && /·\s*song-book/.test(row(K.pick).line1), JSON.stringify(row(K.pick)));
  check('folded_pick_strip_b_blue', row(K.pick).strip && row(K.pick).strip.map((x) => x.letter).join('') === 'ABC' && row(K.pick).strip[1].bg === 'rgb(10, 132, 255)' && row(K.pick).strip[0].bg !== 'rgb(10, 132, 255)' && row(K.pick).strip.every((x) => x.img > 0), JSON.stringify(row(K.pick).strip));
  check('folded_ask_question_cut_only_at_its_end', row(K.ask).q === NEW_CALLS.longAsk && row(K.ask).qCut && row(K.ask).qEllipsis === 'ellipsis', JSON.stringify(row(K.ask)));
  check('folded_two_lines_and_chevron', rows.length === 3 && rows.filter((x) => x.key !== K.pick).every((x) => x.h >= 50 && x.h <= 64 && x.chev) && row(K.pick).h <= 120, JSON.stringify(rows.map((x) => [x.key, x.h])));

  // ------------------------------------------------------------ two new calls, full above the rule
  // They arrive while the person reads the last folded call in the middle of a shorter screen (412 x 520, the page
  // scrolled to it): it stays where it is on the screen, the new cards above it out of sight (docs/NAVIGATION.md,
  // "The Desk's column holds its place"; 2026-12-08, a Back to you arriving on the Mac pushed the card read away).
  await p.setViewportSize({ width: 412, height: 520 });
  await sleep(300);
  const readAt = (sel) => p.evaluate((q) => { const el = document.querySelector(q); return el ? { y: Math.round(window.scrollY), top: Math.round(el.getBoundingClientRect().top) } : null; }, sel);
  await p.evaluate((q) => { const el = document.querySelector(q); for (let i = 0; i < 2; i++) window.scrollBy(0, el.getBoundingClientRect().top - 260); }, cardSel(K.ask));
  await sleep(400);
  const held0 = await readAt(cardSel(K.ask));
  const heldReads = [];
  let heldOn = true;
  // What the head pinned at the top says meanwhile (the new-above picture B).
  const pinNow = () => p.evaluate(() => {
    const pin = document.querySelector('#dk .dk-pin.stuck');
    const mark = document.querySelector('#dk [data-dk-new]');
    const sum = document.querySelector('#dk .dk-sum');
    const r = pin && pin.getBoundingClientRect();
    return { pin: pin ? pin.dataset.dkPin : null, head: pin ? pin.querySelector('.dk-h, .dk-sub').innerText.replace(/\s+/g, ' ').trim() : null, top: r ? Math.round(r.top) : null, bottom: r ? Math.round(r.bottom) : null,
      under: sum ? Math.round(sum.getBoundingClientRect().bottom) : 0, mark: mark ? mark.innerText.replace(/\s+/g, ' ').trim() : null, inPin: !!(mark && pin && pin.contains(mark)), arrow: !!(mark && mark.querySelector('svg')),
      markColor: mark ? getComputedStyle(mark).color : null, nameShown: !!(mark && mark.querySelector('.nm') && mark.querySelector('.nm').offsetWidth) };
  });
  const marks = [];
  // He is at it meanwhile (a key now and then: the Desk never goes up by itself within 5 s of a touch, desk-web-check
  // new_above_*), so the card read holds.
  let keyAt = 0;
  const heldWatch = (async () => { while (heldOn) { if (Date.now() - keyAt > 1000) { keyAt = Date.now(); await p.keyboard.press('Shift').catch(() => null); } heldReads.push(await readAt(cardSel(K.ask)).catch(() => null)); marks.push((await pinNow().catch(() => ({}))).mark || null); await sleep(100); } })();
  const fresh = await NEW_CALLS.make(B, T);
  check('two_new_calls_at_the_hub', fresh.length === 2, JSON.stringify(fresh.map((x) => x && x.kind)));
  const d2 = await until(async () => { const d = await desk(); return d && d.order.length === 5 ? d : null; }, 20000);
  await sleep(800);
  heldOn = false;
  await heldWatch;
  const heldMoved = heldReads.filter(Boolean).map((r) => r.top - held0.top);
  const heldNow = await readAt(cardSel(K.ask));
  check('new_calls_above_keep_the_card_read_in_place', !!held0 && held0.y > 0 && heldMoved.length > 5 && heldMoved.every((d) => Math.abs(d) <= 2) && !!heldNow && heldNow.y > held0.y,
    JSON.stringify({ held0, moved: [...new Set(heldMoved)], now: heldNow }));
  // ------------------------------------------------------------ said on the head pinned at the top (picture B)
  const pin1 = await pinNow();
  const saidSeen = [...new Set(marks.filter(Boolean))];
  check('new_above_on_your_calls_pinned_head', pin1.pin === 'calls' && /^Your calls\s*·\s*5$/.test(pin1.head || '') && Math.abs(pin1.top - pin1.under) <= 1 && pin1.inPin && pin1.arrow && pin1.markColor === 'rgb(255, 159, 10)',
    JSON.stringify(pin1));
  check('new_above_counts_each_call_no_name_on_a_phone', saidSeen.includes(T_('desk.newAboveOne')) && pin1.mark === T_('desk.newAboveN', { n: 2 }) && !pin1.nameShown, JSON.stringify({ saidSeen, now: pin1.mark, name: pin1.nameShown }));
  await p.screenshot({ path: path.join(OUT, 'phone-new-above.png') });
  // A tap on it: up to the newest (the first of Your calls), its top in sight under the head; the words gone.
  const newest = d2 ? d2.order[0].key : null;
  await p.tap('#dk [data-dk-new]').catch(() => null);
  await sleep(400);
  const up = await p.evaluate((sel) => { const el = document.querySelector(sel); const pin = document.querySelector('#dk [data-dk-pin="calls"]'); const line = pin.getBoundingClientRect().bottom; return el ? { top: Math.round(el.getBoundingClientRect().top), line: Math.round(line), mark: !!document.querySelector('#dk [data-dk-new]'), y: Math.round(window.scrollY) } : null; }, cardSel(newest));
  check('new_above_tap_goes_up_to_the_newest', !!up && up.top >= up.line - 1 && up.top <= up.line + 40 && !up.mark, JSON.stringify(up));
  await p.screenshot({ path: path.join(OUT, 'phone-new-above-gone-up.png') });
  await p.setViewportSize({ width: 412, height: 915 });
  await sleep(300);
  check('new_calls_full_above_the_rule', !!d2 && d2.rule && d2.rule.at === 2 && d2.order.slice(0, 2).every((x) => !x.folded) && d2.order.slice(2).every((x) => x.folded), JSON.stringify(d2 && { rule: d2.rule, o: d2.order.map((x) => [x.key, x.folded]) }));
  // The counts count the folded ones too.
  const counts = await p.evaluate(() => ({ head: (document.querySelector('#dk .dk-h') || {}).innerText || '', chip: (document.querySelector('#dk .dk-chip.you') || {}).innerText || '', badge: (document.querySelector('[data-pnav="desk"] .pn-badge') || {}).innerText || '' }));
  check('counts_still_count_folded', /·\s*5/.test(counts.head) && /^5\b/.test(counts.chip.trim()) && counts.badge.trim() === '5', JSON.stringify(counts));
  check('nothing_cut_412_folded', (await cut()).length === 0, (await cut()).join(' | '));
  // The whole of Your calls in one picture: the page as tall as its calls (the bottom bar at its foot, as on a phone).
  const tall = await p.evaluate(() => { const r = document.querySelector('#dk-seen'); const last = [...document.querySelectorAll('#dk [data-dk-col="calls"] > *')].pop(); return Math.ceil(last.getBoundingClientRect().bottom + window.scrollY + 110); });
  await p.setViewportSize({ width: 412, height: Math.max(915, tall) });
  await p.evaluate(() => window.scrollTo(0, 0));
  await sleep(500);
  await p.screenshot({ path: path.join(OUT, 'phone-your-calls-seen.png') });
  await p.setViewportSize({ width: 412, height: 915 });
  await sleep(300);
  // Its Seen part alone, as on the screen.
  await p.evaluate(() => { const r = document.querySelector('#dk .dk-seen'); const sum = document.querySelector('#dk .dk-sum'); window.scrollBy(0, r.getBoundingClientRect().top - (sum ? sum.getBoundingClientRect().bottom : 0) - 8); });
  await sleep(300);
  await p.screenshot({ path: path.join(OUT, 'phone-seen-rule.png') });

  // ------------------------------------------------------------ one tap: its chat, the call at its foot
  // A folded call of a session (the pick, from song-book's pane) tapped once: its chat opens at once (what its full
  // card's tap opens), the call waiting at the chat's foot with its answers (2026-12-02: "tapping a collapsed card
  // should already open the working/chat part, no need to tap a second time on the uncollapsed card").
  const inChatCard = (k) => p.evaluate((key) => {
    const c = document.getElementById('dk-chat');
    const card = c && !c.hidden ? document.querySelector(`#dk-ch .ch-call [data-dk-card="${CSS.escape(key)}"]`) : null;
    return card && card.offsetParent ? { picks: card.querySelectorAll('[data-dk="pick"]').length, text: card.innerText.slice(0, 120) } : null;
  }, k);
  await p.tap(`${cardSel(K.pick)} .fd`);
  const pc = await until(() => inChatCard(K.pick), 5000);
  check('folded_tap_opens_its_chat_at_once', !!pc && pc.picks === 3 && /Which chord readout\?/.test(pc.text), JSON.stringify(pc));
  check('nothing_cut_412_chat', (await cut()).length === 0, (await cut()).join(' | '));
  await p.screenshot({ path: path.join(OUT, 'phone-folded-pick-chat.png') });
  // Answered there: B.
  const n0 = posts.length;
  await p.evaluate((key) => document.querySelector(`#dk-ch .ch-call [data-dk-card="${CSS.escape(key)}"] [data-dk="pick"][data-k="1"]`)?.click(), K.pick);
  const ans = await until(() => posts.slice(n0).find((x) => x.path === '/api/checkpoints/answer'), 8000);
  check('answered_from_its_chat', !!ans && JSON.parse(ans.body).pick && JSON.parse(ans.body).pick.label === 'Diagram', JSON.stringify(ans));
  const got = await until(() => { try { const t = fs.readFileSync(calls.pickOut, 'utf8').trim(); return t && !/^waiting/.test(t.split('\n').pop()) ? t : null; } catch { return null; } }, 15000);
  check('its_ravenry_pick_got_the_answer', !!got && got.split('\n').pop().trim() === 'Diagram', `${got} ${JSON.stringify(answers)}`);
  await p.evaluate(() => [...document.querySelectorAll('[data-act="pn-back"]')].find((b) => b.offsetParent)?.click());
  await until(() => p.evaluate(() => (document.getElementById('dk-chat').hidden ? true : null)), 4000);
  const d5 = await until(async () => { const d = await desk(); return d && !d.order.some((o) => o.key === K.pick) ? d : null; }, 10000);
  check('answered_goes_counts_follow', !!d5 && d5.rule && d5.rule.text === `${T_('desk.seenWaiting')} · 2` && d5.order.length === 4, JSON.stringify(d5 && { rule: d5.rule, n: d5.order.length }));

  // ------------------------------------------------------------ a card that changes counts as new again
  // The hub keeps the seen mark; a mark said of another question is not this card's (desk-view.js seenMark).
  const other = await B.post('/api/desk/seen', { key: `cp:${fresh[0].id}`, mark: `${fresh[0].id}|Another question|` });
  const d6 = await until(async () => { const s = await seenAt(); return s[`cp:${fresh[0].id}`] ? desk() : null; }, 5000);
  check('another_mark_is_new_again', other.status === 200 && !!d6 && !d6.order.find((o) => o.key === `cp:${fresh[0].id}`).folded, JSON.stringify(other) + JSON.stringify(d6 && d6.order.map((x) => [x.key, x.folded])));
  // The route is the person's: a program in a pane is refused (server/person.mjs).
  const bad = await B.post('/api/desk/seen', { key: 'nope', mark: 'x' });
  check('seen_route_refuses_a_bad_key', bad.status === 400, JSON.stringify(bad));

  // ------------------------------------------------------------ the app put away
  await p.evaluate(() => window.scrollTo(0, 0));
  const top = fresh.map((f) => `cp:${f.id}`);
  await sleep(2800);
  const seenTop = await until(async () => { const s = await seenAt(); return top.some((k) => s[k] && !/Another question/.test(s[k])) ? s : null; }, 6000);
  const dHeld = await desk();
  const heldKey = top.find((k) => seenTop && seenTop[k] && !/Another question/.test(seenTop[k]));
  check('top_card_seen_held_full', !!heldKey && !dHeld.order.find((o) => o.key === heldKey).folded, JSON.stringify(seenTop));
  // Put away (visibilitychange hidden), then back.
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(300);
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  const d7 = await until(async () => { const d = await desk(); const x = d && d.order.find((o) => o.key === heldKey); return x && x.folded ? d : null; }, 5000);
  check('app_put_away_folds_the_card_looked_at', !!d7, JSON.stringify((await desk()).order.map((x) => [x.key, x.folded])));

  // ------------------------------------------------------------ a folded call of a session: one tap opens its chat
  // The permission is chord-lab's worker's: its chat opens at once, the call waiting at its foot, answerable there.
  const dP = await until(async () => { const d = await desk(); const x = d && d.order.find((o) => o.key === K.perm); return x && x.folded ? d : null; }, 5000);
  if (dP) await p.tap(`${cardSel(K.perm)} .fd`);
  const inChat = await until(() => p.evaluate((k) => {
    const card = document.querySelector(`#dk-ch .ch-call [data-dk-card="${CSS.escape(k)}"]`);
    // At the foot: nothing of the chat drawn after its calls.
    const kids = [...document.querySelectorAll('#dk-ch > *')];
    const at = kids.findIndex((e) => e.contains(card));
    const after = at < 0 ? [] : kids.slice(at + 1).filter((e) => !e.classList.contains('ch-call') && (e.matches('.ch-it, .ch-me, .ch-st') || e.querySelector('.ch-it, .ch-me')));
    return card && card.offsetParent && at >= 0 && !after.length ? { buttons: card.querySelectorAll('button').length, text: card.innerText.slice(0, 80) } : null;
  }, K.perm), 8000);
  const was = await p.evaluate(() => ({ chat: !!document.querySelector('#dk-ch'), calls: document.querySelectorAll('#dk-ch .ch-call').length, hash: location.hash }));
  check('folded_session_call_tap_opens_its_chat', !!dP && !!inChat && inChat.buttons > 0, `folded before ${!!dP}; ${JSON.stringify(inChat)} ${JSON.stringify(was)}`);
  if (inChat) await p.screenshot({ path: path.join(OUT, 'phone-folded-opens-chat.png') });

  // ------------------------------------------------------------ an open call card tapped: its session's chat
  // A call of a session (no piece of work: a pane's own ask) open on the Desk, its words tapped (not an answer): its
  // chat, the call at its foot answerable there, never a panel that only repeats the question (2026-12-02).
  await p.evaluate(() => [...document.querySelectorAll('[data-act="pn-back"]')].find((b) => b.offsetParent)?.click());
  await until(() => p.evaluate(() => (document.getElementById('dk-chat').hidden ? true : null)), 4000);
  const openKey = await p.evaluate(() => { const c = [...document.querySelectorAll('#dk article.dk-card[data-dk-chat]')].find((a) => a.dataset.dkFolded !== '1' && a.querySelector('.dk-q')); if (!c) return null; c.scrollIntoView({ block: 'center' }); return c.dataset.dkCard; });
  if (openKey) await p.tap(`${cardSel(openKey)} .dk-q`);
  const openChat = openKey ? await until(() => inChatCard(openKey), 6000) : null;
  check('open_call_card_tap_opens_its_chat', !!openChat && openChat.text.length > 0 && (await p.evaluate((k) => document.querySelectorAll(`#dk-ch .ch-call [data-dk-card="${CSS.escape(k)}"] button`).length, openKey)) > 0, `${openKey} ${JSON.stringify(openChat)}`);
  check('no_page_errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('ran', false, e.stack || e.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (calls && calls.stop) calls.stop();
  if (B) B.stop();
}
console.log(`seen-web-check: ${passed} passed, ${failed} failed; pictures in ${OUT}`);
if (!failed) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* kept */ } }
process.exit(failed ? 1 : 0);
