#!/usr/bin/env node
// A session's chat on the phone as a chat app (2026-12-01: "The chat feels a
// bit sluggish, when sending a message there's a delay before it appears, it
// should feel like a real chat app"), on the made-up board of desk-board.mjs,
// in headless Chromium at 412 x 915, signed in as a phone. garden-planner's
// chat; the reply route is answered here (no session is typed into) and its
// transcript is written here as Claude Code writes it. Measured, with the
// targets:
//
// - Send: his bubble on screen (the frame after the tap) under 50 ms, with its
//   quiet sending mark; the box empty while his bubble shows, still focused
//   (0.1.123: "When sending a message the message stays in the input while it
//   already appeared in the feed"); the view at its foot. The mark goes when
//   the hub says it was typed; refused, the bubble says so with Try again and
//   his words come back into the box; Try again sends it, the box empty again.
// - A reply written to the transcript: its bubble on screen under 500 ms (five
//   writes, the slowest counted), its steps and the working bubble too.
// - No full redraw: the items already shown are the same elements after an
//   update (only the new or changed ones are drawn).
// - Reading older items (scrolled up): an update under the view moves nothing
//   (the item at the top stays where it was, to the pixel).
// - Opened again: its last items at once, from what this page kept.
// - Typing while the session writes: each key in the box under 16 ms (median), 33 ms at worst, the box the same
//   element, focused, its caret where it was; a word being composed kept.
//
//   node tools/chat-fast-check.mjs [OUT]
//   CHAT_FAST_PUBLIC=DIR node tools/chat-fast-check.mjs [OUT]   the page's app.js, desk-view.js and app.css from DIR
//                                                                 (an earlier version, to measure it the same way)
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
async function until(fn, ms = 15000, every = 20) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  guardSpawns();
  const { lanAddress, phoneProxy } = await import('../../../hub/tools/as-phone.mjs');
  const { startDeskBoard } = await import('./desk-board.mjs');
  const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'chat-fast-check'));
  const WORK = runDir('rvcf-');
  const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
  const LAN = lanAddress();
  if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header).'); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  let failed = 0, passed = 0;
  const pictures = [];
  const numbers = {};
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
    const st = await hub.state();
    const proj = (st.projects || []).find((x) => x.id === 'garden-planner');
    const sess = proj && (proj.sessions || []).find((x) => x.surfaceId && x.transcript);
    const sf = sess ? sess.surfaceId : ((st.checkpoints || []).find((c) => c.projectId === 'garden-planner' && c.surfaceId) || {}).surfaceId;
    check('garden_planner_session_on_the_board', !!sf);
    const CHAT = `garden-planner/${sf}`;
    const TR = hub.transcript('garden-planner');
    const head = JSON.parse(fs.readFileSync(TR, 'utf8').split('\n')[0]);
    let un = 0;
    const rec = (o) => fs.appendFileSync(TR, JSON.stringify({ isSidechain: false, cwd: head.cwd, sessionId: head.sessionId, uuid: `cf${++un}`, timestamp: new Date().toISOString(), ...o }) + '\n');
    const user = (content) => rec({ type: 'user', message: { role: 'user', content } });
    const said = (text) => rec({ type: 'assistant', message: { model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text }] } });
    const tool = (id, command, description) => rec({ type: 'assistant', message: { model: 'claude-opus-5-5', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name: 'Bash', input: { command, description } }] } });
    const result = (id) => user([{ type: 'tool_result', tool_use_id: id, content: 'ok', is_error: false }]);
    const end = () => rec({ type: 'system', subtype: 'turn_duration', durationMs: 2000 });
    // Enough earlier exchanges for older items to read above the view.
    for (let i = 1; i <= 14; i++) {
      user(`Earlier question number ${i}, about the beds and the watering times`);
      tool(`cf-e${i}`, 'ls', `Look at bed ${i}`); result(`cf-e${i}`);
      said(`Earlier answer number ${i}.\n\nThe beds are watered at dawn, and the shade cloth stays up until noon on the south side.`);
      end();
    }

    fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
    browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
    const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    const p = await c.newPage();
    p.on('pageerror', (e) => check('no_page_error', false, e.message));
    if (process.env.CHAT_FAST_PUBLIC) {
      for (const f of ['app.js', 'desk-view.js', 'app.css']) {
        const body = fs.readFileSync(path.join(process.env.CHAT_FAST_PUBLIC, f), 'utf8');
        await p.route(new RegExp(`/${f.replace('.', '\\.')}(\\?.*)?$`), (r) => r.fulfill({ status: 200, contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body }));
      }
    }
    const shot = async (name) => { await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; }); await sleep(250); const f = path.join(OUT, name + '.png'); await p.screenshot({ path: f }); pictures.push(f); };
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
    await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
    // When each piece of words first shows in the chat (this page's clock, Date.now: the same clock as this process),
    // and every element that left the chat (a redraw takes all of them).
    await p.evaluate(() => {
      window.__seen = {};
      window.__want = [];
      window.__gone = 0;
      const look = () => {
        const el = document.getElementById('dk-ch');
        if (!el) return;
        const txt = el.innerText;
        for (const w of window.__want) if (!(w in window.__seen) && txt.includes(w)) window.__seen[w] = Date.now();
      };
      new MutationObserver((ms) => {
        for (const m of ms) for (const n of m.removedNodes) if (n.nodeType === 1 && m.target.id === 'dk-ch') window.__gone++;
        look();
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    const openChat = () => p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); b.remove(); }, CHAT);
    await openChat();
    await until(() => p.evaluate(() => !document.getElementById('dk-chat').hidden && document.querySelectorAll('#dk-ch .ch-it, #dk-ch .ch-me').length > 5), 15000);
    await sleep(400);

    // ---- Send: his bubble in the frame after the tap, its sending mark until the hub says it was typed.
    const replies = [];
    let hold = 400, refuse = false, refuseBody = null;
    const drafts = [];
    await p.route('**/api/desk/draft', async (route) => {
      let b = {};
      try { b = JSON.parse(route.request().postData() || '{}'); } catch { /* none */ }
      drafts.push(b);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, cleared: String(b.draft || '').length }) });
    });
    await p.route('**/api/desk/reply', async (route) => {
      let b = {};
      try { b = JSON.parse(route.request().postData() || '{}'); } catch { /* none */ }
      replies.push(b);
      b.got = Date.now();
      await sleep(hold);
      b.answered = Date.now();
      if (refuse) await route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify(refuseBody || { error: 'That session has ended or handed off, so nothing was typed.' }) });
      else await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, delivered: 'now', sent: '' }) });
    });
    // Typed, then Send pressed: the time from the press to his bubble painted (a frame after it is in the page).
    const sendTimed = (words) => p.evaluate((w) => new Promise((ok) => {
      const ta = document.querySelector('#dk-ch-foot textarea');
      ta.focus();
      ta.value = w;
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      const btn = document.querySelector('#dk-ch-foot button[type=submit]');
      const t0 = performance.now();
      btn.click();
      const has = () => [...document.querySelectorAll('#dk-ch .ch-me .bb')].some((b) => b.innerText.trim() === w);
      const sync = has();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const t1 = performance.now();
        const me = [...document.querySelectorAll('#dk-ch .ch-me')].filter((m) => (m.querySelector('.bb') || {}).innerText === w).pop();
        const r = me ? me.getBoundingClientRect() : null;
        ok({
          ms: has() ? t1 - t0 : null, sync,
          boxEmpty: !ta.isConnected ? (document.querySelector('#dk-ch-foot textarea') || {}).value === '' : ta.value === '',
          focused: document.activeElement === document.querySelector('#dk-ch-foot textarea'),
          inView: !!r && r.bottom <= window.innerHeight - (document.getElementById('dk-ch-foot') || { offsetHeight: 0 }).offsetHeight + 2 && r.top >= 0,
          sending: !!(me && me.querySelector('.ch-sending')),
        });
      }));
    }), words);
    const sendMs = [];
    let s1 = null;
    for (let i = 1; i <= 5; i++) {
      const w = `Water the tomatoes at six, number ${i}`;
      const r = await sendTimed(w);
      if (i === 1) s1 = r;
      if (r.ms != null) sendMs.push(r.ms);
      await until(() => replies.some((x) => x.text === w), 5000);
      await sleep(hold + 200);
    }
    numbers.sendToBubbleMs = { median: +median(sendMs).toFixed(1), max: +Math.max(...sendMs).toFixed(1), n: sendMs.length };
    check('send_bubble_under_50ms', sendMs.length === 5 && Math.max(...sendMs) < 50, JSON.stringify(numbers.sendToBubbleMs));
    check('send_box_empty_focused_bubble_in_view', !!s1 && s1.boxEmpty && s1.focused && s1.inView, JSON.stringify(s1));
    check('send_shows_sending_mark', !!s1 && s1.sending, JSON.stringify(s1));
    const markGone = await until(() => p.evaluate(() => !document.querySelector('#dk-ch .ch-sending')), 3000);
    check('sending_mark_goes_when_typed', !!markGone);
    await shot('chatfast-phone-sent');
    // Refused: the bubble says so with Retry; Retry sends it again.
    refuse = true; hold = 50;
    const bad = 'Move the bean poles to the north bed';
    await sendTimed(bad);
    const err = await until(() => p.evaluate((w) => { const me = [...document.querySelectorAll('#dk-ch .ch-me')].filter((m) => (m.querySelector('.bb') || {}).innerText === w).pop(); const e = me && me.querySelector('.ch-failed'); return e ? { text: e.innerText, retry: !!e.querySelector('[data-dk="chat-retry"]') } : null; }, bad), 4000);
    check('refused_says_so_with_retry', !!err && err.retry && /ended or handed off/.test(err.text), JSON.stringify(err));
    const back = await p.evaluate(() => (document.querySelector('#dk-ch-foot textarea') || {}).value);
    check('refused_words_back_in_the_box', back === bad, JSON.stringify(back));
    await shot('chatfast-phone-refused');
    refuse = false;
    const n0 = replies.filter((x) => x.text === bad).length;
    if (err) await p.tap('#dk-ch .ch-failed [data-dk="chat-retry"]');
    const again = await until(() => replies.filter((x) => x.text === bad).length > n0 && p.evaluate(() => !document.querySelector('#dk-ch .ch-failed') && !document.querySelector('#dk-ch .ch-sending')), 4000);
    check('retry_sends_it_again', !!again);
    const after = await p.evaluate(() => (document.querySelector('#dk-ch-foot textarea') || {}).value);
    check('retry_takes_the_words_from_the_box', after === '', JSON.stringify(after));
    // Not sent (2026-12-02: "Unsent or failed messages keep accumulating as most recent message so they hide our
    // conversation"): it stays where it was sent, above what the session wrote after it; the same words not sent
    // again are that one bubble with the newest why, never a second copy; its x dismisses it.
    const bubbles = (w) => p.evaluate((x) => [...document.querySelectorAll('#dk-ch .ch-me')].filter((m) => (m.querySelector('.bb') || {}).innerText === x).length, w);
    const failedWhy = (w) => p.evaluate((x) => { const me = [...document.querySelectorAll('#dk-ch .ch-me')].filter((m) => (m.querySelector('.bb') || {}).innerText === x).pop(); const e = me && me.querySelector('.ch-failed'); return e ? e.innerText : null; }, w);
    refuse = true; hold = 50;
    refuseBody = { error: 'Claude did not take it: it stayed in its prompt, so Ravenry took it back out. Try again.', notSent: true };
    const lost = 'Cover the seedlings tonight, frost is coming';
    await sendTimed(lost);
    await until(() => failedWhy(lost), 4000);
    await sleep(300);
    said('The frost cover is on the list for this evening.');
    end();
    const later = await until(() => p.evaluate((x) => {
      const all = [...document.querySelectorAll('#dk-ch .ch-me, #dk-ch .ch-it')];
      const me = all.findIndex((m) => m.classList.contains('ch-me') && (m.querySelector('.bb') || {}).innerText === x);
      const reply = all.findIndex((m) => /frost cover is on the list/.test(m.innerText));
      return me >= 0 && reply >= 0 ? { me, reply, last: all.length - 1 } : null;
    }, lost), 6000);
    check('not_sent_stays_at_its_place_in_time', !!later && later.me < later.reply, JSON.stringify(later));
    refuseBody = { error: 'Claude did not take it again.', notSent: true };
    await sendTimed(lost);
    await until(async () => /again/.test((await failedWhy(lost)) || ''), 4000);
    check('same_words_not_sent_again_one_bubble_newest_why', (await bubbles(lost)) === 1 && /did not take it again/.test((await failedWhy(lost)) || ''), JSON.stringify({ n: await bubbles(lost), why: await failedWhy(lost) }));
    await shot('chatfast-phone-not-sent-in-place');
    await p.tap('#dk-ch .ch-failed [data-dk="chat-dismiss"]');
    check('not_sent_dismissed_by_its_x', !!(await until(async () => (await bubbles(lost)) === 0, 3000)));
    await p.evaluate(() => { const ta = document.querySelector('#dk-ch-foot textarea'); ta.value = ''; ta.dispatchEvent(new Event('input', { bubbles: true })); });
    // His own half-typed words in its prompt: Clear it and send clears them (the words the hub named), then sends.
    refuseBody = { error: 'There is half-typed text in its prompt, typed in its terminal. Finish it in Ravenry, or clear it, so it is not mixed in.', draft: 'my own half reply' };
    const mixed = 'Pick the beans on Friday';
    await sendTimed(mixed);
    const offer = await until(() => p.evaluate(() => !!document.querySelector('#dk-ch .ch-failed [data-dk="chat-clear-send"]')), 4000);
    check('half_typed_offers_clear_and_send', !!offer);
    refuse = false;
    const nm = replies.filter((x) => x.text === mixed).length;
    if (offer) await p.tap('#dk-ch .ch-failed [data-dk="chat-clear-send"]');
    const sentAfter = await until(() => replies.filter((x) => x.text === mixed).length > nm && p.evaluate(() => !document.querySelector('#dk-ch .ch-failed') && !document.querySelector('#dk-ch .ch-sending')), 4000);
    check('clear_and_send_clears_those_words_then_sends', !!sentAfter && drafts.some((d) => d.act === 'clear' && d.draft === 'my own half reply'), JSON.stringify(drafts));
    refuseBody = null;
    await p.evaluate(() => { const ta = document.querySelector('#dk-ch-foot textarea'); ta.value = ''; ta.dispatchEvent(new Event('input', { bubbles: true })); });
    // Two sent back to back: the second goes once the first was typed (the hub types one at a time), in order.
    hold = 300;
    const q1 = 'Quick one: thin the carrots', q2 = 'Quick two: net the berries';
    await p.evaluate(([a, b]) => {
      const ta = document.querySelector('#dk-ch-foot textarea'), btn = () => document.querySelector('#dk-ch-foot button[type=submit]');
      for (const w of [a, b]) { ta.value = w; ta.dispatchEvent(new Event('input', { bubbles: true })); btn().click(); }
    }, [q1, q2]);
    await until(() => replies.some((x) => x.text === q2 && x.answered), 6000);
    const r1 = replies.find((x) => x.text === q1), r2 = replies.find((x) => x.text === q2);
    check('back_to_back_typed_in_turn', !!r1 && !!r2 && r2.got >= r1.answered && replies.indexOf(r1) < replies.indexOf(r2), JSON.stringify({ r1, r2 }));

    // ---- A reply written to its transcript: on screen within 500 ms.
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await sleep(300);
    const writeMs = [];
    let goneBefore = await p.evaluate(() => window.__gone);
    let shownBefore = await p.evaluate(() => { for (const e of document.querySelectorAll('#dk-ch > *')) e.__old = true; return document.querySelectorAll('#dk-ch > *').length; });
    let keptWorst = Infinity;
    for (let i = 1; i <= 5; i++) {
      const q = `Next question ${i}: when do the peppers go out?`;
      const a = `Answer ${i}: the peppers go out after the last frost, in two weeks.`;
      await p.evaluate((ws) => { window.__want.push(...ws); }, [q, a]);
      user(q);
      tool(`cf-n${i}`, 'date', `Check the frost dates ${i}`);
      result(`cf-n${i}`);
      const t0 = Date.now();
      said(a);
      end();
      const seen = await until(() => p.evaluate((w) => window.__seen[w], a), 6000);
      writeMs.push(seen ? seen - t0 : 9999);
      await sleep(250);
      // The items shown before this update, still the same elements (no redraw of what did not change).
      const k = await p.evaluate(() => { const all = [...document.querySelectorAll('#dk-ch > *')]; const kept = all.filter((e) => e.__old).length; for (const e of all) e.__old = true; return kept; });
      keptWorst = Math.min(keptWorst, k / Math.max(1, shownBefore));
      shownBefore = await p.evaluate(() => document.querySelectorAll('#dk-ch > *').length);
    }
    numbers.writeToBubbleMs = { median: median(writeMs), max: Math.max(...writeMs), n: writeMs.length };
    check('transcript_reply_under_500ms', Math.max(...writeMs) < 500, JSON.stringify(numbers.writeToBubbleMs));
    const goneAfter = await p.evaluate(() => window.__gone);
    numbers.keptOnUpdate = +(keptWorst * 100).toFixed(0) + '%';
    numbers.elementsReplacedFor5Updates = goneAfter - goneBefore;
    check('no_full_redraw_per_update', keptWorst >= 0.8, `kept at worst ${numbers.keptOnUpdate} of the items shown, ${goneAfter - goneBefore} elements left the chat over 5 updates`);
    await shot('chatfast-phone-replies');

    // ---- Typing while the session writes (2026-12-03: "The app seems very slowed down, typing is lagging"): 40 keys in
    // the box while a step is written every 250 ms; each key timed from its event to its words in the box, laid out;
    // the box the same element all along, focused, its words whole, its caret at the end; then a word being composed
    // (an input method's marked text) kept across the steps.
    await p.evaluate(() => {
      const ta = document.querySelector('#dk-ch-foot textarea');
      ta.value = ''; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.focus(); ta.__mine = true;
      window.__keyMs = [];
      document.addEventListener('keydown', (e) => { const t = e.timeStamp; document.addEventListener('input', () => { void document.body.offsetHeight; window.__keyMs.push(performance.now() - t); }, { once: true, capture: true }); }, true);
    });
    let step = 0;
    const steps = setInterval(() => { tool(`cf-type${step}`, 'date', `Check step ${step}`); result(`cf-type${step}`); step++; }, 250);
    const typedWords = 'the peppers go out after the last frost.'.slice(0, 40);
    for (const ch of typedWords) { await p.keyboard.type(ch); await sleep(90); }
    const typed = await p.evaluate(() => { const ta = document.querySelector('#dk-ch-foot textarea'); return { same: !!ta && ta.__mine === true, focused: document.activeElement === ta, value: ta && ta.value, caret: ta && ta.selectionStart, ms: window.__keyMs }; });
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Input.imeSetComposition', { text: 'ka', selectionStart: 2, selectionEnd: 2 });
    await sleep(1500);
    const ime = await p.evaluate(() => { const ta = document.querySelector('#dk-ch-foot textarea'); return { same: !!ta && ta.__mine === true, focused: document.activeElement === ta, value: ta && ta.value }; });
    await cdp.send('Input.insertText', { text: '' });
    clearInterval(steps);
    const kms = typed.ms || [];
    numbers.typingKeyMs = { median: median(kms), max: Math.max(...kms), n: kms.length, steps: step };
    check('typing_box_kept_while_steps_come', typed.same && typed.focused && typed.value === typedWords && typed.caret === typedWords.length, JSON.stringify({ ...typed, ms: undefined }));
    check('typing_key_under_16ms_median_33_worst', kms.length === 40 && median(kms) < 16 && Math.max(...kms) < 33, JSON.stringify(numbers.typingKeyMs));
    check('typing_composed_word_kept', ime.same && ime.focused && /ka$/.test(ime.value || ''), JSON.stringify(ime));
    await p.evaluate(() => { const ta = document.querySelector('#dk-ch-foot textarea'); ta.value = ''; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.blur(); });

    // ---- Reading older items: an update under the view moves nothing.
    await p.evaluate(() => window.scrollTo(0, Math.max(0, document.documentElement.scrollHeight * 0.35)));
    await sleep(400);
    const anchor = () => p.evaluate(() => {
      const it = [...document.querySelectorAll('#dk-ch > *')].find((e) => e.getBoundingClientRect().top >= 60);
      return it ? { y: window.scrollY, top: it.getBoundingClientRect().top, text: it.innerText.slice(0, 40), el: !!(window.__anchorEl = it) } : null;
    });
    const a0 = await anchor();
    const late = 'A reply written while he reads older items.';
    await p.evaluate((w) => window.__want.push(w), late);
    user('And the lettuce?');
    said(late);
    end();
    await until(() => p.evaluate((w) => window.__seen[w], late), 6000);
    await sleep(500);
    const a1 = await p.evaluate(() => { const it = window.__anchorEl; return it && it.isConnected ? { y: window.scrollY, top: it.getBoundingClientRect().top } : { y: window.scrollY, top: null, gone: true }; });
    numbers.scrollMoveWhileReadingPx = a1.top == null ? 'its item redrawn' : Math.round(Math.abs(a1.top - a0.top));
    check('no_scroll_jump_reading_older', !!a0 && a1.top != null && Math.abs(a1.top - a0.top) <= 1, JSON.stringify({ a0, a1 }));

    // ---- Opened again: its last items at once.
    await p.evaluate(() => { const b = document.querySelector('#dk-ch-head [data-act="pn-back"]'); if (b) b.click(); });
    await sleep(500);
    const reopen = await p.evaluate((k) => new Promise((ok) => {
      const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b);
      const t0 = performance.now();
      b.click(); b.remove();
      const n = () => document.querySelectorAll('#dk-ch .ch-it, #dk-ch .ch-me').length;
      requestAnimationFrame(() => ok({ items: n(), ms: performance.now() - t0 }));
    }), CHAT);
    numbers.reopenItemsFirstFrame = reopen.items;
    check('reopen_shows_last_items_at_once', reopen.items > 5, JSON.stringify(reopen));
    await sleep(800);
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await shot('chatfast-phone-reopened');
    const fit = await p.evaluate(() => ({ scroll: document.documentElement.scrollWidth, W: document.documentElement.clientWidth }));
    check('nothing_cut_412', fit.scroll <= fit.W, JSON.stringify(fit));
    await p.unroute('**/api/desk/reply');
    await c.close();
  } catch (e) {
    check('ran_to_the_end', false, e.stack || e.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (board) board.stop();
  }
  console.log(`\nnumbers ${JSON.stringify(numbers)}`);
  console.log(`\n${passed} passed, ${failed} failed. Pictures in ${OUT}:`);
  for (const f of pictures) console.log('  ' + f);
  if (!failed) { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch { /* left */ } } else console.log(`Its board kept in ${WORK}`);
  process.exit(failed ? 1 : 0);
}
