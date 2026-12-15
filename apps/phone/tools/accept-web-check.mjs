#!/usr/bin/env node
// Finished work on the phone Desk (the accept-what picture A, picked 2026-12-13 after "It asks me to accept but I don't
// know what, tapping the card opens the chat"; and "No Accept: show it under Done today, with Reopen", the same day,
// for work done in place with nothing to merge). The hub's board at a phone's 390 x 844, headless Chromium, dark, on
// the demo board with finished plans' pieces of work (apps/macos/scripts/accept-fixture.mjs: a real plan's copy, 5
// steps, a gate answered, a step skipped, a branch taken; a second real plan; a piece of work of one done-when check;
// and one in its own worktree), the page's clock held at 18:00 on the plans' day. By the person's taps:
//
//   - the three run in their project's folder are done by themselves (the hub's ledger says by 'auto') and sit under
//     "Done today · 3"; the one in its own worktree alone under "Ready to accept · 1", its Accept live, where it runs
//     said; one "1 to accept" chip;
//   - Done today comes after Working, folded on load to its head, its count and a chevron, no line under it (2026-12-15:
//     "it should be collapsed, it's secondary info"); a press opens it, a press folds it again;
//   - under Done today each one is one compact line, the accepted line's look: its result's headline in green ("1 step
//     done" with none), "Done at 11:32 · Reopen", What was done; no card, no Accept; Working within the first screen
//     from Ready to accept down;
//   - a tap on the plan's line opens it in place into its result card: "plan done", "5 steps: 4 done, 1 skipped by
//     you", THE RESULT with the arm taken, one row per step (Do, Gate, Do, Do, Branch) with its result, the goal and
//     done when, each step's proof lines and file, the gate's question with "You answered:", the arms with the taken
//     one lit and "Taken:", "Done at 11:32 · Reopen" where Accept was; no chat opened, no page change;
//   - Less closes it back to its line; What was done opens it again; Its chat (at the foot) opens its session's chat;
//   - the checked piece of work opened: its proof tile, no rows, done, no Accept, Less; its title opens its chat;
//   - the second plan ("Models in the browser", its proofs starting with their file, its Log's "Steps 1 to 3 done:
//     a, b, c"): each row's result is its own part of that line, none starts with a file or a command; its open card
//     still names each file under the proof lines;
//   - no "finished N min ago" on plans finished hours before;
//   - Reopen sticks: the plan leaves Done today for Ready to accept, with Accept, and stays there; Accept accepts it,
//     its "Accepted at" line under Done today;
//   - reopened, then a new proof on its plan: done by itself again, "finished just now", back under Done today;
//   - nothing wider than the screen, no page errors.
// Pictures in OUT (closed and open, the Desk with both sections). Nothing real is read or touched; no window opens.
//
//   node tools/accept-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startDemoHub } from '../../desktop/tools/demo-hub.mjs';
import { ACCEPT_SESSION, ACCEPT_TITLE, BROWSER_TITLE, CHECKED_TITLE, WORKTREE_TITLE, FIXTURE_DAY, FIXTURE_NOW, FIXTURE_ENV, acceptPrepare } from '../../macos/scripts/accept-fixture.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const REPO = path.resolve(APP_DIR, '..', '..');
const OUT = path.resolve(process.argv[2] || path.join(APP_DIR, '.tmp', 'accept-web-check'));
const WORK = path.join(APP_DIR, '.tmp', 'accept-web-work');
const pw = createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const EN = JSON.parse(fs.readFileSync(path.join(REPO, 'shared', 'strings', 'en.json'), 'utf8'));
const T = (k, v = {}) => String(EN[k]).replace(/\{(\w+)\}/g, (m, x) => (x in v ? String(v[x]) : m));
fs.rmSync(WORK, { recursive: true, force: true });
fs.mkdirSync(WORK, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function until(fn, ms = 15000, every = 150) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${!ok && detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (ok) passed++; else failed++; };

let hub = null, browser = null;
try {
  let ids = null;
  let ROOT = null;
  hub = await startDemoHub({ dir: path.join(WORK, 'hub'), port: await freePort(), more: [ACCEPT_SESSION], env: FIXTURE_ENV, prepare: (a) => { ids = acceptPrepare(a); ROOT = a.ROOT; } });
  const stOf = async (id) => ((await hub.state()).works || []).find((x) => x.id === id) || null;
  const st = await until(async () => { const s = await hub.state(); const ws = s.works || []; return ws.filter((w) => w.state === 'accepted' && w.autoDone).length >= 3 && ws.some((w) => w.state === 'ready') ? s : null; }, 20000);
  const w = st && st.works.find((x) => x.title === ACCEPT_TITLE);
  const bw = st && st.works.find((x) => x.title === BROWSER_TITLE);
  const c = st && st.works.find((x) => x.title === CHECKED_TITLE);
  const wt = st && st.works.find((x) => x.title === WORKTREE_TITLE);
  check('in_place_work_done_by_itself', !!w && !!bw && !!c && [w, bw, c].every((x) => x.state === 'accepted' && x.autoDone && x.accepted.by === 'auto') && w.id === ids.accept && c.id === ids.checked && w.steps && w.steps.length === 5 && !c.steps && w.line === 'Done at 11:32', JSON.stringify((st && st.works || []).map((x) => [x.title, x.state, x.accepted && x.accepted.by, x.line])));
  check('worktree_work_waits_on_accept', !!wt && wt.id === ids.worktree && wt.state === 'ready' && !wt.autoDone && wt.worktree && wt.worktree.own && wt.worktree.branch === 'feels-like', JSON.stringify(wt && [wt.state, wt.worktree]));
  const ses = w && w.sessions.find((s) => s.mine && s.shown);
  const chatKey = ses ? `${w.project}/${ses.surfaceId}` : null;

  browser = await pw.chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'dark' });
  const p = await ctx.newPage();
  // 18:00 on the plans' day, after every plan finished: "Done today" and "finished N min ago" read the same at any hour.
  await p.clock.setFixedTime(FIXTURE_NOW);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const gets = [];
  p.on('request', (r) => { if (r.method() === 'GET' && /\/api\/desk\/chat\?/.test(r.url())) gets.push(new URL(r.url()).searchParams.get('key')); });
  await p.goto(`${hub.url}/#/desk`);
  const card = `#dk article.dk-acc[data-dk-work="${w.id}"]`;
  const ccard = `#dk article.dk-acc[data-dk-work="${c.id}"]`;
  const wcard = `#dk article.dk-acc[data-dk-work="${wt.id}"]`;
  await p.waitForSelector('#dk #dk-done [data-dk="done-fold"]', { timeout: 20000 });
  const read = (sel = card) => p.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const sp = (x) => String(x || '').replace(/\u00a0/g, ' ');
    const tx = (q) => sp((e.querySelector(q) || {}).innerText);
    return {
      open: e.classList.contains('open'), prov: tx('.dk-prov'), count: tx('.ac-cnt'), resK: tx('.ac-res .k'), resT: tx('.ac-res .t'), resW: tx('.ac-res .w'),
      rows: [...e.querySelectorAll('.ac-rw')].map((r) => ({ cls: r.className, tag: (r.querySelector('.ac-tag') || {}).innerText || '', n: sp((r.querySelector('.ac-n') || {}).innerText), r: sp((r.querySelector('.ac-r') || {}).innerText) })),
      subs: e.querySelectorAll('.ac-sub').length, goal: [...e.querySelectorAll('.ac-goal')].map((g) => sp(g.innerText)),
      evs: [...e.querySelectorAll('.ac-ev')].map((x) => sp(x.innerText)), q: tx('.ac-q'), armOn: tx('.ac-arm.on'), armOff: tx('.ac-arm.off'),
      toggle: tx('.ac-tg'), chat: !!e.querySelector('.ac-lks [data-dk="chat"]'), trace: !!e.querySelector('.ac-lks a.dk-lk'),
      acceptBtn: !!e.querySelector('[data-dk="accept"]'), accept: !!e.querySelector('[data-dk="accept"]:not([disabled])'),
      done: sp((e.querySelector('.dk-donel') || {}).innerText).replace(/\s+/g, ' ').trim(), reopen: !!e.querySelector('.dk-donel [data-dk="reopen"]'), where: tx('.dk-where'),
      section: (() => { const sec = e.closest('.dk-sec'); const h = sec && sec.querySelector('h2.dk-h'); return h ? sp(h.innerText).replace(/\s+/g, ' ').trim() : ''; })(),
      dkChat: e.dataset.dkChat || null,
    };
  }, sel);
  const heads = () => p.evaluate(() => [...document.querySelectorAll('#dk h2.dk-h')].map((h) => h.innerText.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()));
  const chips = () => p.evaluate(() => [...document.querySelectorAll('#dk .dk-chip')].map((x) => x.innerText.trim()));
  const wide = () => p.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const out = [];
    if (document.documentElement.scrollWidth > W + 1) out.push(`page ${document.documentElement.scrollWidth}`);
    for (const el of document.querySelectorAll('#dk .dk-acc, #dk .dk-acc *')) { const r = el.getBoundingClientRect(); if (r.width && (r.right > W + 1 || r.left < -1)) out.push(`${el.className || el.tagName} ${Math.round(r.left)}..${Math.round(r.right)}`); }
    return out.slice(0, 6);
  });
  const chatOpen = () => p.evaluate(() => !!document.getElementById('dk-chat') && !document.getElementById('dk-chat').hidden && document.getElementById('dk').hidden);
  // The card whole, as the person scrolls through it: the screen made as tall as the Desk, so nothing sticks over it.
  const shotCard = async (name, sel = card) => {
    const h = await p.evaluate(() => document.documentElement.scrollHeight);
    await p.setViewportSize({ width: 390, height: Math.min(6000, h + 40) });
    await sleep(300);
    await p.locator(sel).screenshot({ path: path.join(OUT, name) });
    await p.setViewportSize({ width: 390, height: 844 });
    await sleep(200);
  };
  const shotDesk = async (name) => {
    const h = await p.evaluate(() => document.documentElement.scrollHeight);
    await p.setViewportSize({ width: 390, height: Math.min(6000, h + 40) });
    await sleep(300);
    await p.screenshot({ path: path.join(OUT, name), fullPage: true });
    await p.setViewportSize({ width: 390, height: 844 });
    await sleep(200);
  };

  // The sections: Ready to accept holds the worktree's work alone, Done today the three done by themselves.
  const h0 = await heads();
  const RA = `${T('desk.readyToAccept')} · 1`, DT = `${T('desk.doneToday')} · 3`;
  check('ready_to_accept_holds_only_the_worktree_work', h0.includes(RA) && h0.includes(DT) && h0.indexOf(RA) < h0.indexOf(DT), JSON.stringify(h0));
  // Done today after Working, folded on every load: its head, its count and a chevron, no line under it; a press opens
  // it into its lines, a press folds it again.
  const fold = () => p.evaluate(() => {
    const h = document.getElementById('dk-done'), m = document.getElementById('dk-moving'), b = h && h.querySelector('[data-dk="done-fold"]');
    const sec = h && h.closest('.dk-sec');
    return h ? { head: h.innerText.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(), expanded: b ? b.getAttribute('aria-expanded') : null, chev: !!(b && b.querySelector('svg')),
      lines: sec ? sec.querySelectorAll('.dk-dl, .dk-acc, [data-dk-accepted]').length : -1, below: !!m && !!(m.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING) } : null;
  });
  const f0 = await fold();
  check('done_today_folded_on_load_under_working', !!f0 && f0.head === DT && f0.expanded === 'false' && f0.chev && f0.lines === 0 && f0.below, JSON.stringify(f0));
  await p.evaluate(() => { const m = document.getElementById('dk-moving'); const s = document.querySelector('#dk .dk-sum'); window.scrollTo(0, m.getBoundingClientRect().top + window.scrollY - (s ? s.getBoundingClientRect().height + 10 : 10)); });
  await sleep(300);
  await p.screenshot({ path: path.join(OUT, 'done-today-phone-folded.png') });
  await p.tap('#dk-done [data-dk="done-fold"]');
  const f1 = await until(async () => { const f = await fold(); return f && f.expanded === 'true' && f.lines === 3 ? f : null; }, 4000);
  check('done_today_press_opens_it', !!f1 && f1.head === DT && f1.below, JSON.stringify(f1 || await fold()));
  // Opened: Working's last row above it, its lines under it.
  await p.evaluate(() => { const h = document.getElementById('dk-done'); window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - 260); });
  await sleep(300);
  await p.screenshot({ path: path.join(OUT, 'done-today-phone-unfolded.png') });
  await p.tap('#dk-done [data-dk="done-fold"]');
  const f2 = await until(async () => { const f = await fold(); return f && f.expanded === 'false' && f.lines === 0 ? f : null; }, 4000);
  check('done_today_press_again_folds_it', !!f2, JSON.stringify(await fold()));
  await p.tap('#dk-done [data-dk="done-fold"]');
  await p.waitForSelector(`#dk .dk-dl[data-dk-done="${w.id}"]`, { timeout: 4000 });
  check('one_to_accept_chip', (await chips()).includes(T('pdesk.toAccept', { n: 1 })), JSON.stringify(await chips()));
  const wr = await read(wcard);
  check('worktree_card_accept_live_where_it_runs', !!wr && wr.accept && !wr.done && wr.section === RA && wr.where === T('desk.runsIn', { folder: 'weather-widget-feels-like', branch: 'feels-like' }), JSON.stringify(wr && { accept: wr.accept, done: wr.done, section: wr.section, where: wr.where }));

  // Closed under Done today: one compact line each, the accepted line's look: its result's headline in green, "Done
  // at 11:32 · Reopen", What was done; no card, no Accept.
  const lineSel = (id) => `#dk .dk-dl[data-dk-done="${id}"]`;
  const readLine = (id) => p.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const sp = (x) => String(x || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    const h = e.closest('.dk-sec') && e.closest('.dk-sec').querySelector('h2.dk-h');
    return { proj: sp((e.querySelector('.x b') || {}).innerText), title: sp((e.querySelector('.x .t2') || {}).innerText), head: sp((e.querySelector('.dl-r') || {}).innerText), headColor: getComputedStyle(e.querySelector('.dl-r')).color, act: sp((e.querySelector('.dl-a') || {}).innerText), fin: sp((e.querySelector('.nt-fin') || {}).innerText), reopen: !!e.querySelector('[data-dk="reopen"]'), open: !!e.querySelector('[data-dk="acc-open"]'), accept: !!e.querySelector('[data-dk="accept"]'), height: Math.round(e.getBoundingClientRect().height), section: h ? sp(h.innerText) : '' };
  }, lineSel(id));
  // The green of the Desk (--ok), read where the line is.
  const okColor = await p.evaluate(() => { const d = document.createElement('span'); d.style.color = 'var(--ok)'; document.getElementById('dk').appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; });
  const doneAct = (time) => `${T('desk.doneAt', { time })} · ${T('desk.reopen')} ${T('desk.whatWasDone')}`;
  const l0 = await readLine(w.id), lb = await readLine(bw.id), lc = await readLine(c.id);
  check('done_line_compact_with_its_result_headline', !!l0 && l0.section === DT && l0.proj === 'episode-tutor' && l0.title === ACCEPT_TITLE && l0.head === 'Lessons use filtered lines only' && l0.headColor === okColor && l0.act === doneAct('11:32') && l0.reopen && l0.open && !l0.accept && !(await p.$(card)), JSON.stringify({ ...l0, okColor }));
  check('done_line_second_plan_its_headline', !!lb && lb.head === 'The extension runs everything locally, no server' && lb.act === doneAct('13:40'), JSON.stringify(lb));
  check('done_line_no_headline_says_steps_done', !!lc && lc.head === T('desk.oneStepDone') && lc.act === doneAct('09:40'), JSON.stringify(lc));
  check('done_lines_compact', [l0, lb, lc].every((x) => x && x.height <= 110), JSON.stringify([l0, lb, lc].map((x) => x && x.height)));
  // Working within the first screen from the top of the finished work (Ready to accept), Done today under it.
  const span = await p.evaluate(() => { const r = document.getElementById('dk-accept'), m = document.getElementById('dk-moving'); if (!r || !m) return null; const a = r.getBoundingClientRect().top, b = m.getBoundingClientRect().bottom; return Math.round(b - a); });
  check('working_within_the_first_screen_under_three_done', span != null && span <= 844 - 140, JSON.stringify({ span }));
  check('nothing_wider_than_the_screen_closed', (await wide()).length === 0, JSON.stringify(await wide()));
  await shotDesk('done-today-phone-desk.png');
  // The first screen from Ready to accept down: the worktree's card, Done today's three lines, Working.
  await p.evaluate(() => { const h = document.getElementById('dk-accept'); const s = document.querySelector('#dk .dk-sum'); window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - (s ? s.getBoundingClientRect().height + 10 : 10)); });
  await sleep(300);
  await p.screenshot({ path: path.join(OUT, 'done-today-phone-screen.png') });
  await p.locator(lineSel(w.id)).screenshot({ path: path.join(OUT, 'done-today-phone-line.png') });
  await shotCard('done-today-phone-worktree-ready.png', wcard);

  // A tap on its line: opened in place into its result card, no chat.
  gets.length = 0;
  const hash0 = await p.evaluate(() => location.hash);
  await p.tap(`${lineSel(w.id)} .t2`);
  const r1 = await until(async () => { const r = await read(); return r && r.open ? r : null; }, 4000);
  await sleep(600);
  const opened = await chatOpen();
  check('tap_opens_it_in_place_into_its_card_no_chat', !!r1 && !opened && !gets.length && (await p.evaluate(() => location.hash)) === hash0 && !(await p.$(lineSel(w.id))), JSON.stringify({ open: !!r1, opened, gets }));
  const kinds = [T('desk.stepKindDo'), T('desk.stepKindGate'), T('desk.stepKindDo'), T('desk.stepKindDo'), T('desk.stepKindBranch')];
  const doneWords = `${T('desk.doneAt', { time: '11:32' })} · ${T('desk.reopen')}`;
  check('card_under_done_today_no_accept_its_done_line', !!r1 && r1.section === DT && !r1.acceptBtn && r1.done === doneWords && r1.reopen, JSON.stringify(r1 && { section: r1.section, acceptBtn: r1.acceptBtn, done: r1.done }));
  check('card_says_plan_done_and_its_count', !!r1 && r1.prov === T('desk.planDone') && r1.count === T('desk.stepsCount', { n: 5, list: `${T('desk.stepsCountDone', { n: 4 })}, ${T('desk.stepsCountSkippedYou', { n: 1 })}` }), JSON.stringify(r1 && { prov: r1.prov, count: r1.count }));
  check('card_the_result_on_top', !!r1 && r1.resK.toLowerCase() === T('desk.theResult').toLowerCase() && r1.resT === 'Lessons use filtered lines only' && /^Best single source is turbo/.test(r1.resW), JSON.stringify(r1 && { k: r1.resK, t: r1.resT, w: r1.resW }));
  check('card_five_step_rows_with_kinds', !!r1 && r1.rows.length === 5 && r1.rows.every((x, i) => x.tag === kinds[i]), JSON.stringify(r1 && r1.rows.map((x) => x.tag)));
  check('card_each_step_its_result', !!r1 && r1.rows[1].r === 'You chose: skip cloud, go to the line filter with local models' && /^Skipped: you chose/.test(r1.rows[2].r) && /skip/.test(r1.rows[2].cls) && /^Filter keeps 78/.test(r1.rows[3].r) && r1.rows[4].r === 'No: lessons use filtered lines only' && /^Whisper large-v3-turbo best everywhere/.test(r1.rows[0].r), JSON.stringify(r1 && r1.rows));
  check('open_goal_and_done_when', !!r1 && r1.goal.length === 2 && r1.goal[0].startsWith(T('desk.goal').toUpperCase()) && /every model below is scored/.test(r1.goal[1]), JSON.stringify(r1 && r1.goal));
  check('open_each_step_its_proof_and_file', !!r1 && r1.subs >= 4 && r1.evs.some((x) => /^in-cue kana CER on the same VAD 0\.2 segments/.test(x)) && r1.evs.includes('bench/asr/scores/table.md') && r1.evs.some((x) => x.startsWith('`.venv/bin/python -I linefilter.py`')) && r1.evs.includes('scores/linefilter.md'), JSON.stringify(r1 && r1.evs.map((x) => x.slice(0, 60))));
  check('open_the_gate_question_and_your_answer', !!r1 && /^Local turbo is at 6 %/.test(r1.q) && r1.evs.includes(`${T('desk.youAnsweredLabel')} skip cloud, go to the line filter with local models`), JSON.stringify(r1 && { q: r1.q.slice(0, 80) }));
  check('open_the_arms_the_taken_one_lit', !!r1 && /^If no: lessons use filtered lines only/.test(r1.armOn) && r1.armOn.includes(T('desk.armTaken', { why: 'Best single source is turbo' })) && /^If yes: lessons can use the full transcript/.test(r1.armOff), JSON.stringify(r1 && { on: r1.armOn, off: r1.armOff }));
  check('open_its_chat_and_trace_at_the_foot_less', !!r1 && r1.chat && r1.trace && r1.toggle.trim() === T('desk.less'), JSON.stringify(r1 && { chat: r1.chat, toggle: r1.toggle }));
  check('nothing_wider_than_the_screen_open', (await wide()).length === 0, JSON.stringify(await wide()));
  await shotCard('done-today-phone-open.png');

  // Less closes it back to its line; What was done opens it again; a tap on a step's row closes it, still no chat.
  await p.tap(`${card} .ac-tg`);
  const back1 = await until(async () => ((await readLine(w.id)) && !(await p.$(card)) ? true : null), 4000);
  check('less_closes_it_back_to_its_line', !!back1);
  await p.tap(`${lineSel(w.id)} [data-dk="acc-open"]`);
  const r3 = await until(async () => { const r = await read(); return r && r.open ? r : null; }, 4000);
  check('what_was_done_opens_it_again', !!r3 && r3.subs >= 4 && !(await chatOpen()));
  gets.length = 0;
  await p.tap(`${card} .ac-rw[data-ac-step="1"] .ac-n`);
  const back2 = await until(async () => ((await readLine(w.id)) ? true : null), 4000);
  check('a_tap_on_a_row_closes_it_to_its_line_no_chat', !!back2 && !gets.length && !(await chatOpen()));
  await p.tap(`${lineSel(w.id)} .t2`);
  await until(async () => { const r = await read(); return r && r.open ? r : null; }, 4000);

  // Its chat: its session's chat.
  gets.length = 0;
  await p.tap(`${card} .ac-lks [data-dk="chat"]`);
  const ok = await until(chatOpen, 6000);
  check('its_chat_opens_its_sessions_chat', !!ok && !!chatKey && gets.includes(chatKey), JSON.stringify({ ok, gets, chatKey }));
  await p.evaluate(() => (window.ravenryBack ? window.ravenryBack() : (location.hash = '#/desk')));
  await until(() => p.evaluate(() => !document.getElementById('dk').hidden), 5000);
  if (await p.$(`${card} .ac-tg`)) { await p.tap(`${card} .ac-tg`); await until(async () => ((await readLine(w.id)) ? true : null), 4000); }

  // The checked piece of work (frozen checks, no step rows): its line, opened its tile, Less back; its title its chat.
  await p.tap(`${lineSel(c.id)} [data-dk="acc-open"]`);
  await p.waitForSelector(ccard, { timeout: 8000 });
  const cr = await p.evaluate((sel) => { const e = document.querySelector(sel); return { tiles: e.querySelectorAll('.pf-tile').length, rows: e.querySelectorAll('.ac-rw').length, res: !!e.querySelector('.ac-res'), chat: e.dataset.dkChat || null, accept: !!e.querySelector('[data-dk="accept"]'), done: ((e.querySelector('.dk-donel') || {}).innerText || '').replace(/\s+/g, ' '), less: !!e.querySelector('[data-dk="acc-open"]') }; }, ccard);
  check('checked_opened_its_tile_no_rows_done_less', cr.tiles === 1 && cr.rows === 0 && !cr.res && !!cr.chat && !cr.accept && /Done at 09:40/.test(cr.done) && cr.less, JSON.stringify(cr));
  await shotCard('done-today-phone-checked-open.png', ccard);
  gets.length = 0;
  await p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), `${ccard} .dk-ttl`);
  await p.tap(`${ccard} .dk-ttl`);
  const cok = await until(chatOpen, 6000);
  check('checked_card_tap_still_opens_its_chat', !!cok && gets.includes(cr.chat.slice(2)), JSON.stringify({ cok, gets, key: cr.chat }));
  await p.evaluate(() => (window.ravenryBack ? window.ravenryBack() : (location.hash = '#/desk')));
  await until(() => p.evaluate(() => !document.getElementById('dk').hidden), 5000);
  await p.tap(`${ccard} [data-dk="acc-open"]`);
  check('checked_less_back_to_its_line', !!(await until(async () => ((await readLine(c.id)) && !(await p.$(ccard)) ? true : null), 4000)));

  // The second plan: each step's result its own part of the Log's "Steps 1 to 3 done: a, b, c", never a file first.
  const bcard = `#dk article.dk-acc[data-dk-work="${bw.id}"]`;
  await p.tap(`${lineSel(bw.id)} [data-dk="acc-open"]`);
  await p.waitForSelector(bcard, { timeout: 8000 });
  const readB = () => p.evaluate((sel) => {
    const e = document.querySelector(sel);
    const sp = (x) => String(x || '').replace(/\u00a0/g, ' ');
    return e ? { rows: [...e.querySelectorAll('.ac-rw .ac-r')].map((r) => sp(r.innerText)), evs: [...e.querySelectorAll('.ac-ev')].map((x) => sp(x.innerText)), fin: (e.querySelector('.nt-fin') || {}).innerText || '', section: (() => { const h = e.closest('.dk-sec') && e.closest('.dk-sec').querySelector('h2.dk-h'); return h ? sp(h.innerText).replace(/\s+/g, ' ').trim() : ''; })(), accept: !!e.querySelector('[data-dk="accept"]:not([disabled])'), done: !!e.querySelector('.dk-donel') } : null;
  }, bcard);
  const b0 = await readB();
  check('browser_rows_each_its_part_of_the_log_line', !!b0 && b0.rows.join(' | ') === 'Turbo 241 s at 15.3 % | SenseVoice 249 s at 22.1 % | Filter 79 kept at 94.9 % | Yes: the extension runs everything locally, no server', JSON.stringify(b0 && b0.rows));
  check('browser_no_result_starts_with_a_file', !!b0 && b0.rows.every((r) => !/^[`'"]|^[\w.@+-]*\/|^[\w.-]+\.(json|md|py)\b/i.test(r)), JSON.stringify(b0 && b0.rows));
  check('browser_open_names_each_file_under_its_proof', !!b0 && b0.evs.includes('bench/asr/scores/-dUOzVp6-Y0.vad02.turbo-web.json') && b0.evs.includes('bench/asr/scores/-dUOzVp6-Y0.linefilter-web.json'), JSON.stringify(b0 && b0.evs.map((x) => x.slice(0, 60))));
  await shotCard('done-today-phone-browser-open.png', bcard);
  await p.tap(`${bcard} .ac-tg`);
  await until(async () => ((await readLine(bw.id)) ? true : null), 4000);

  // No "finished N min ago" on plans finished hours before.
  const fins = () => p.evaluate(() => [...document.querySelectorAll('#dk .nt-fin')].map((e) => e.innerText));
  check('finished_long_ago_no_finished_chip', (await fins()).length === 0, JSON.stringify(await fins()));

  // Reopen sticks: from its line, the plan goes to Ready to accept with Accept, and stays there tick after tick.
  await p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), `${lineSel(bw.id)} [data-dk="reopen"]`);
  await p.tap(`${lineSel(bw.id)} [data-dk="reopen"]`);
  const re = await until(async () => { const x = await stOf(bw.id); return x && x.state === 'ready' ? x : null; }, 10000);
  await sleep(4000);
  const re2 = await stOf(bw.id);
  const b2 = await until(async () => { const r = await readB(); return r && r.accept ? r : null; }, 8000);
  check('reopen_sticks_ready_to_accept_with_accept', !!re && re2 && re2.state === 'ready' && !re2.autoDone && !!b2 && !b2.done && b2.section === `${T('desk.readyToAccept')} · 2`, JSON.stringify({ re: re && re.state, re2: re2 && re2.state, b2: b2 && { s: b2.section, a: b2.accept, d: b2.done } }));
  await shotCard('done-today-phone-reopened.png', bcard);

  // A new proof on its plan after the Reopen: done by itself again, finished just now (the page's clock: 18:00), back
  // to its line under Done today.
  const bf = path.join(ROOT, 'episode-tutor', 'BRIEF.md');
  const md0 = fs.readFileSync(bf, 'utf8');
  const P1 = /(  - Proof: bench\/asr\/scores\/-dUOzVp6-Y0\.vad02\.turbo-web\.json:[^\n]*\(13:40\))/;
  // Its worker checks step 1 again at 18:00: a proof under it, and its Log's line last (the plan's times read in order).
  fs.writeFileSync(bf, md0.replace(P1, '$1\n  - Proof: checked again in Chrome, still 15.3 % (13:40)').replace('- 13:40 Plan complete: all steps done', `- 13:40 Plan complete: all steps done\n- ${FIXTURE_DAY} 18:00 Step 1 checked again in Chrome: still 15.3 %`));
  const again = await until(async () => { const x = await stOf(bw.id); return x && x.state === 'accepted' && x.autoDone ? x : null; }, 15000);
  const b3 = await until(async () => { const r = await readLine(bw.id); return r && r.fin ? r : null; }, 8000);
  check('new_proof_after_reopen_done_by_itself_again', !!again && again.line === 'Done at 18:00' && !!b3 && b3.section.startsWith(T('desk.doneToday')), JSON.stringify({ again: again && again.line, b3 }));
  check('finished_now_says_finished_just_now', !!b3 && b3.fin === T('notice.finishedAgo', { ago: T('notice.justNow') }), JSON.stringify({ fin: b3 && b3.fin }));

  // Reopen the first plan, then Accept: accepted by the person, its line under Done today.
  await p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), `${lineSel(w.id)} [data-dk="reopen"]`);
  await p.tap(`${lineSel(w.id)} [data-dk="reopen"]`);
  await until(async () => { const x = await stOf(w.id); return x && x.state === 'ready' ? x : null; }, 10000);
  await p.waitForSelector(`${card} [data-dk="accept"]:not([disabled])`, { timeout: 8000 });
  await p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), `${card} [data-dk="accept"]`);
  await p.tap(`${card} [data-dk="accept"]`);
  const acc = await until(async () => { const x = await stOf(w.id); return x && x.state === 'accepted' ? x : null; }, 10000);
  const line = await until(() => p.evaluate((id) => { const e = document.querySelector(`[data-dk-accepted="${id}"]`); const h = e && e.closest('.dk-sec') && e.closest('.dk-sec').querySelector('h2.dk-h'); return e ? { t: e.innerText.replace(/\s+/g, ' '), h: h ? h.innerText.replace(/\s+/g, ' ').trim() : '' } : null; }, w.id), 8000);
  check('accept_still_accepts_line_under_done_today', !!acc && !acc.autoDone && acc.accepted.by !== 'auto' && !!line && /Accepted at \d\d:\d\d/.test(line.t) && line.h.startsWith(T('desk.doneToday')), JSON.stringify({ state: acc && acc.state, by: acc && acc.accepted && acc.accepted.by, line }));
  check('no_page_errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('the check ran', false, String(e && e.stack || e).slice(0, 800));
} finally {
  try { await browser?.close(); } catch { /* gone */ }
  hub?.stop();
  // The board may still write its files a moment after it is told to stop: tried again rather than thrown.
  fs.rmSync(WORK, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
console.log(`accept-web-check: ${passed} passed, ${failed} failed; pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
