#!/usr/bin/env node
// Ready to accept says what is accepted (the accept-what picture A, picked 2026-12-13 after "It asks me to accept
// but I don't know what, tapping the card opens the chat"): the hub's board at a phone's 390 x 844, headless
// Chromium, dark, on the demo board with a finished plan's piece of work (apps/macos/scripts/accept-fixture.mjs: a
// real plan's copy, 5 steps, a gate answered, a step skipped, a branch taken) and a piece of work of one done-when
// check. By the person's taps:
//
//   - the plan's card: "plan done", "5 steps: 4 done, 1 skipped by you", THE RESULT with the arm taken, then one row
//     per step (Do, Gate, Do, Do, Branch) with its result in a line, the skipped one in the skipped look; no proof
//     lines yet, no Its chat;
//   - a tap on its text opens it in place: the goal and done when, each step's proof lines and file, the gate's
//     question with "You answered:", the arms with the taken one lit and "Taken:"; no chat opened, no page change;
//   - Less closes it; Each step's proof opens it again; Its chat (at the foot, open) opens its session's chat;
//   - the checked piece of work's card as before: its proof tile, its tap opens its chat, no rows;
//   - the second plan ("Models in the browser", its proofs starting with their file, its Log's "Steps 1 to 3 done:
//     a, b, c"): each row's result is its own part of that line, none starts with a file or a command; its open card
//     still names each file under the proof lines;
//   - "finished N min ago" says when the plan really finished (the hub's readyAt): none on plans finished hours ago,
//     even seen ready again after not being ready; "finished just now" on one whose plan's last line is now;
//   - Accept still accepts: the hub has it accepted, its Accepted line shows;
//   - nothing wider than the screen, no page errors.
// Pictures in OUT (closed and open). Nothing real is read or touched; it never opens a window.
//
//   node tools/accept-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startDemoHub } from '../../desktop/tools/demo-hub.mjs';
import { ACCEPT_SESSION, ACCEPT_TITLE, BROWSER_TITLE, CHECKED_TITLE, acceptPrepare } from '../../macos/scripts/accept-fixture.mjs';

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
  hub = await startDemoHub({ dir: path.join(WORK, 'hub'), port: await freePort(), more: [ACCEPT_SESSION], prepare: (a) => { ids = acceptPrepare(a); ROOT = a.ROOT; } });
  const st = await until(async () => { const s = await hub.state(); return (s.works || []).filter((w) => w.state === 'ready').length >= 3 ? s : null; }, 20000);
  const w = st && st.works.find((x) => x.title === ACCEPT_TITLE);
  const bw = st && st.works.find((x) => x.title === BROWSER_TITLE);
  const c = st && st.works.find((x) => x.title === CHECKED_TITLE);
  check('two_pieces_of_work_ready', !!w && !!c && w.id === ids.accept && c.id === ids.checked && w.steps && w.steps.length === 5 && !c.steps, JSON.stringify((st && st.works || []).map((x) => [x.title, x.state, !!x.steps])));
  const ses = w && w.sessions.find((s) => s.mine && s.shown);
  const chatKey = ses ? `${w.project}/${ses.surfaceId}` : null;

  browser = await pw.chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'dark' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const gets = [];
  p.on('request', (r) => { if (r.method() === 'GET' && /\/api\/desk\/chat\?/.test(r.url())) gets.push(new URL(r.url()).searchParams.get('key')); });
  await p.goto(`${hub.url}/#/desk`);
  const card = `#dk article.dk-acc[data-dk-work="${w.id}"]`;
  const ccard = `#dk article.dk-acc[data-dk-work="${c.id}"]`;
  await p.waitForSelector(card, { timeout: 20000 });
  const read = () => p.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const sp = (x) => String(x || '').replace(/\u00a0/g, ' ');
    const tx = (q) => sp((e.querySelector(q) || {}).innerText);
    return {
      open: e.classList.contains('open'), prov: tx('.dk-prov'), count: tx('.ac-cnt'), resK: tx('.ac-res .k'), resT: tx('.ac-res .t'), resW: tx('.ac-res .w'),
      rows: [...e.querySelectorAll('.ac-rw')].map((r) => ({ cls: r.className, tag: (r.querySelector('.ac-tag') || {}).innerText || '', n: sp((r.querySelector('.ac-n') || {}).innerText), r: sp((r.querySelector('.ac-r') || {}).innerText) })),
      subs: e.querySelectorAll('.ac-sub').length, goal: [...e.querySelectorAll('.ac-goal')].map((g) => sp(g.innerText)),
      evs: [...e.querySelectorAll('.ac-ev')].map((x) => sp(x.innerText)), q: tx('.ac-q'), armOn: tx('.ac-arm.on'), armOff: tx('.ac-arm.off'),
      toggle: tx('.ac-tg'), chat: !!e.querySelector('.ac-lks [data-dk="chat"]'), trace: !!e.querySelector('.ac-lks a.dk-lk'), accept: !!e.querySelector('[data-dk="accept"]:not([disabled])'),
      dkChat: e.dataset.dkChat || null,
    };
  }, card);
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

  // Closed: the result and one row per step.
  const r0 = await read();
  const kinds = [T('desk.stepKindDo'), T('desk.stepKindGate'), T('desk.stepKindDo'), T('desk.stepKindDo'), T('desk.stepKindBranch')];
  check('card_says_plan_done_and_its_count', !!r0 && r0.prov === T('desk.planDone') && r0.count === T('desk.stepsCount', { n: 5, list: `${T('desk.stepsCountDone', { n: 4 })}, ${T('desk.stepsCountSkippedYou', { n: 1 })}` }), JSON.stringify(r0 && { prov: r0.prov, count: r0.count }));
  check('card_the_result_on_top', !!r0 && r0.resK.toLowerCase() === T('desk.theResult').toLowerCase() && r0.resT === 'Lessons use filtered lines only' && /^Best single source is turbo/.test(r0.resW), JSON.stringify(r0 && { k: r0.resK, t: r0.resT, w: r0.resW }));
  check('card_five_step_rows_with_kinds', !!r0 && r0.rows.length === 5 && r0.rows.every((x, i) => x.tag === kinds[i]), JSON.stringify(r0 && r0.rows.map((x) => x.tag)));
  check('card_each_step_its_result', !!r0 && r0.rows[1].r === 'You chose: skip cloud, go to the line filter with local models' && /^Skipped: you chose/.test(r0.rows[2].r) && /skip/.test(r0.rows[2].cls) && /^Filter keeps 78/.test(r0.rows[3].r) && r0.rows[4].r === 'No: lessons use filtered lines only' && /^Whisper large-v3-turbo best everywhere/.test(r0.rows[0].r), JSON.stringify(r0 && r0.rows));
  check('card_closed_no_proofs_no_chat_link', !!r0 && !r0.open && r0.subs === 0 && r0.goal.length === 0 && !r0.chat && r0.trace && r0.toggle.trim() === T('desk.eachStepProof') && !r0.dkChat, JSON.stringify(r0 && { open: r0.open, subs: r0.subs, chat: r0.chat, toggle: r0.toggle, dkChat: r0.dkChat }));
  check('nothing_wider_than_the_screen_closed', (await wide()).length === 0, JSON.stringify(await wide()));
  await shotCard('accept-phone-closed.png');
  await p.screenshot({ path: path.join(OUT, 'accept-phone-desk.png') });

  // A tap on its text: opened in place, no chat.
  gets.length = 0;
  const h0 = await p.evaluate(() => location.hash);
  await p.tap(`${card} .ac-res .t`);
  const r1 = await until(async () => { const r = await read(); return r && r.open ? r : null; }, 4000);
  await sleep(600);
  const opened = await chatOpen();
  check('tap_opens_the_card_in_place_no_chat', !!r1 && !opened && !gets.length && (await p.evaluate(() => location.hash)) === h0, JSON.stringify({ open: !!r1, opened, gets }));
  check('open_goal_and_done_when', !!r1 && r1.goal.length === 2 && r1.goal[0].startsWith(T('desk.goal').toUpperCase()) && /every model below is scored/.test(r1.goal[1]), JSON.stringify(r1 && r1.goal));
  check('open_each_step_its_proof_and_file', !!r1 && r1.subs >= 4 && r1.evs.some((x) => /^in-cue kana CER on the same VAD 0\.2 segments/.test(x)) && r1.evs.includes('bench/asr/scores/table.md') && r1.evs.some((x) => x.startsWith('`.venv/bin/python -I linefilter.py`')) && r1.evs.includes('scores/linefilter.md'), JSON.stringify(r1 && r1.evs.map((x) => x.slice(0, 60))));
  check('open_the_gate_question_and_your_answer', !!r1 && /^Local turbo is at 6 %/.test(r1.q) && r1.evs.includes(`${T('desk.youAnsweredLabel')} skip cloud, go to the line filter with local models`), JSON.stringify(r1 && { q: r1.q.slice(0, 80) }));
  check('open_the_arms_the_taken_one_lit', !!r1 && /^If no: lessons use filtered lines only/.test(r1.armOn) && r1.armOn.includes(T('desk.armTaken', { why: 'Best single source is turbo' })) && /^If yes: lessons can use the full transcript/.test(r1.armOff), JSON.stringify(r1 && { on: r1.armOn, off: r1.armOff }));
  check('open_its_chat_at_the_foot_less', !!r1 && r1.chat && r1.trace && r1.toggle.trim() === T('desk.less'), JSON.stringify(r1 && { chat: r1.chat, toggle: r1.toggle }));
  check('nothing_wider_than_the_screen_open', (await wide()).length === 0, JSON.stringify(await wide()));
  await shotCard('accept-phone-open.png');

  // Less closes it; Each step's proof opens it again.
  await p.tap(`${card} .ac-tg`);
  const r2 = await until(async () => { const r = await read(); return r && !r.open ? r : null; }, 4000);
  check('less_closes_it', !!r2 && r2.subs === 0 && !r2.chat);
  await p.tap(`${card} .ac-tg`);
  const r3 = await until(async () => { const r = await read(); return r && r.open ? r : null; }, 4000);
  check('each_steps_proof_opens_it', !!r3 && r3.subs >= 4 && !(await chatOpen()));
  // A tap on a step's row: closes it again, still no chat.
  gets.length = 0;
  await p.tap(`${card} .ac-rw[data-ac-step="1"] .ac-n`);
  const r4 = await until(async () => { const r = await read(); return r && !r.open ? r : null; }, 4000);
  check('a_tap_on_a_row_closes_it_no_chat', !!r4 && !gets.length && !(await chatOpen()));
  await p.tap(`${card} .ac-tg`);
  await until(async () => { const r = await read(); return r && r.open ? r : null; }, 4000);

  // Its chat: its session's chat.
  gets.length = 0;
  await p.tap(`${card} .ac-lks [data-dk="chat"]`);
  const ok = await until(chatOpen, 6000);
  check('its_chat_opens_its_sessions_chat', !!ok && !!chatKey && gets.includes(chatKey), JSON.stringify({ ok, gets, chatKey }));
  await p.evaluate(() => (window.ravenryBack ? window.ravenryBack() : (location.hash = '#/desk')));
  await until(() => p.evaluate(() => !document.getElementById('dk').hidden), 5000);
  await p.waitForSelector(ccard, { timeout: 8000 });

  // The checked piece of work: as before.
  const cr = await p.evaluate((sel) => { const e = document.querySelector(sel); return { tiles: e.querySelectorAll('.pf-tile').length, rows: e.querySelectorAll('.ac-rw').length, res: !!e.querySelector('.ac-res'), chat: e.dataset.dkChat || null, acc: e.hasAttribute('data-dk-acc'), prov: (e.querySelector('.dk-prov') || {}).innerText || '' }; }, ccard);
  check('checked_card_keeps_its_tile_no_rows', cr.tiles === 1 && cr.rows === 0 && !cr.res && !cr.acc && !!cr.chat, JSON.stringify(cr));
  gets.length = 0;
  await p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), `${ccard} .dk-ttl`);
  await p.tap(`${ccard} .dk-ttl`);
  const cok = await until(chatOpen, 6000);
  check('checked_card_tap_still_opens_its_chat', !!cok && gets.includes(cr.chat.slice(2)), JSON.stringify({ cok, gets, key: cr.chat }));
  await p.evaluate(() => (window.ravenryBack ? window.ravenryBack() : (location.hash = '#/desk')));
  await until(() => p.evaluate(() => !document.getElementById('dk').hidden), 5000);

  // The second plan: each step's result its own part of the Log's "Steps 1 to 3 done: a, b, c", never a file first.
  const bcard = `#dk article.dk-acc[data-dk-work="${bw.id}"]`;
  await p.waitForSelector(bcard, { timeout: 8000 });
  const readB = () => p.evaluate((sel) => {
    const e = document.querySelector(sel);
    const sp = (x) => String(x || '').replace(/\u00a0/g, ' ');
    return e ? { rows: [...e.querySelectorAll('.ac-rw .ac-r')].map((r) => sp(r.innerText)), evs: [...e.querySelectorAll('.ac-ev')].map((x) => sp(x.innerText)), fin: (e.querySelector('.nt-fin') || {}).innerText || '' } : null;
  }, bcard);
  const b0 = await readB();
  check('browser_rows_each_its_part_of_the_log_line', !!b0 && b0.rows.join(' | ') === 'Turbo 241 s at 15.3 % | SenseVoice 249 s at 22.1 % | Filter 79 kept at 94.9 % | Yes: the extension runs everything locally, no server', JSON.stringify(b0 && b0.rows));
  check('browser_no_result_starts_with_a_file', !!b0 && b0.rows.every((r) => !/^[`'"]|^[\w.@+-]*\/|^[\w.-]+\.(json|md|py)\b/i.test(r)), JSON.stringify(b0 && b0.rows));
  await shotCard('accept-phone-browser-closed.png', bcard);
  await p.tap(`${bcard} .ac-tg`);
  const b1 = await until(async () => { const r = await readB(); return r && r.evs.length ? r : null; }, 4000);
  check('browser_open_names_each_file_under_its_proof', !!b1 && b1.evs.includes('bench/asr/scores/-dUOzVp6-Y0.vad02.turbo-web.json') && b1.evs.includes('bench/asr/scores/-dUOzVp6-Y0.linefilter-web.json'), JSON.stringify(b1 && b1.evs.map((x) => x.slice(0, 60))));
  await shotCard('accept-phone-browser-open.png', bcard);
  await p.tap(`${bcard} .ac-tg`);
  await until(async () => { const r = await readB(); return r && !r.evs.length ? r : null; }, 4000);

  // "finished N min ago" from when the plan really finished: none on these (finished hours ago), not even after the
  // plan is seen not ready, then ready again (2026-12-13: "finished just now" on a plan finished at 11:32).
  const fins = () => p.evaluate(() => [...document.querySelectorAll('#dk .dk-acc .nt-fin')].map((e) => e.innerText));
  check('finished_long_ago_no_finished_chip', (await fins()).length === 0, JSON.stringify(await fins()));
  const bf = path.join(ROOT, 'episode-tutor', 'BRIEF.md');
  const md0 = fs.readFileSync(bf, 'utf8');
  const ARM = '- [x] Branch: do both models together finish';
  const stateOf = async (id) => { const s = await hub.state(); return ((s.works || []).find((x) => x.id === id) || {}).state; };
  fs.writeFileSync(bf, md0.replace(ARM, '- [ ] Branch: do both models together finish'));
  const off = await until(async () => ((await stateOf(bw.id)) !== 'ready' ? true : null), 15000);
  await until(() => p.evaluate((sel) => !document.querySelector(sel), bcard), 8000);
  fs.writeFileSync(bf, md0);
  const on = await until(async () => ((await stateOf(bw.id)) === 'ready' ? true : null), 15000);
  await p.waitForSelector(bcard, { timeout: 8000 });
  await sleep(600);
  check('seen_ready_again_still_no_finished_chip', !!off && !!on && (await fins()).length === 0, JSON.stringify({ off, on, fins: await fins() }));
  // Its plan's last line now: "finished just now".
  fs.writeFileSync(bf, md0.replace(ARM, '- [ ] Branch: do both models together finish'));
  await until(async () => ((await stateOf(bw.id)) !== 'ready' ? true : null), 15000);
  await until(() => p.evaluate((sel) => !document.querySelector(sel), bcard), 8000);
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  fs.writeFileSync(bf, md0.replace('- 13:40 Plan complete: all steps done', `- 13:40 Plan complete: all steps done\n- ${stamp} Step 4 checked again: still 8.4 min`));
  const fresh = await until(async () => { const r = await readB(); return r && r.fin ? r.fin : null; }, 15000);
  // The Log's time is to the minute: "just now", or "1 min ago" when the minute turned since.
  check('finished_now_says_finished_just_now', [T('notice.finishedAgo', { ago: T('notice.justNow') }), T('notice.finishedAgo', { ago: '1 min ago' })].includes(fresh), JSON.stringify({ fresh }));
  fs.writeFileSync(bf, md0);
  await until(async () => { const r = await readB(); return r && !r.fin ? true : null; }, 15000);

  // Accept still accepts.
  await p.waitForSelector(`${card} [data-dk="accept"]:not([disabled])`, { timeout: 8000 });
  await p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), `${card} [data-dk="accept"]`);
  await p.tap(`${card} [data-dk="accept"]`);
  const acc = await until(async () => { const s = await hub.state(); const x = (s.works || []).find((y) => y.id === w.id); return x && x.state === 'accepted' ? x : null; }, 10000);
  const line = await until(() => p.evaluate((id) => { const e = document.querySelector(`[data-dk-accepted="${id}"]`); return e ? e.innerText.replace(/\s+/g, ' ') : null; }, w.id), 8000);
  check('accept_still_accepts', !!acc && !!line && /Accepted at \d\d:\d\d/.test(line), JSON.stringify({ state: acc && acc.state, line }));
  check('no_page_errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('the check ran', false, String(e && e.stack || e).slice(0, 800));
} finally {
  try { await browser?.close(); } catch { /* gone */ }
  hub?.stop();
  fs.rmSync(WORK, { recursive: true, force: true });
}
console.log(`accept-web-check: ${passed} passed, ${failed} failed; pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
