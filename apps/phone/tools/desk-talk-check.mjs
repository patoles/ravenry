#!/usr/bin/env node
// Talk on the phone (docs/PHONE.md "Talk on the phone"; the talk1 phone
// picture C, picked 2026-11-29: "reached from a Talk row at the top of the
// Desk (not a new tab); it opens on Came out of this with a Talk tab beside
// it (tap or swipe), each item jumps to its reply, marked with what came out
// of it"), on the made-up board of desk-board.mjs, whose lead is the Mac's
// scripted stand-in (macos/scripts/talk-fixture.mjs: never a model). Driven
// by the person's taps at 412 and 360 wide, dark, signed in as a phone:
//
// - the Talk row sits under the Desk's chips: "Talk", the lead's model, an
//   idle line before any talk; Talk with no talk yet opens on the talk;
// - said from the box: POST /api/talk/say with the words (with a keyboard,
//   Shift+Enter starts a second line, the box growing, nothing sent; Enter
//   sends both lines), the reply in its
//   model's colours with its model and the marks of what came out of it
//   (Decided, Became work: <project>, Still open); the model switched from
//   its sheet (POST /api/talk/model), a divider in the thread; Stop while a
//   reply comes (POST /api/talk/stop); a reply stopped before its first word
//   (the stand-in's HUSH) named in full, "Fable 5.2", once the next Fable
//   reply names it: on that reply, the switch line and the chip;
// - back on the Desk, the row says the last reply with its model, "3 came
//   out" and "1 still open"; a tap opens Talk on Came out of this (its count
//   3), the Desk lit in the bottom bar, the bar "Talk" with its subtitle;
// - a tap and a swipe each way between the tabs;
// - an item's "<model>'s reply at hh:mm" opens the talk at that reply, just
//   under the tabs, ringed, marked with what came out of it;
// - Keep talking about it fills the box with the item's words, focused;
// - Save as a decision, Edit (Enter keeps it), Strike, Bring it back and
//   Start it each post their action to POST /api/talk/item and the page says
//   the result;
// - End talk asks once, posts POST /api/talk/end, and the page then shows
//   what came out of the talk among the past ones;
// - one centre for its box (as the chat's): the mic, the box, its words and
//   Send (and Stop while a reply comes) within 1 px of one another, the box
//   as tall as the mic and in the middle of its row, at 412 and 360, dark
//   and light; no outline on its field or an item's words being edited when
//   focused (the chat's and the cards' boxes have none);
// - nothing cut at 412 and 360 (no sideways scroll, every card, line and
//   button inside the screen, no button's or link's words cut), and each tab
//   ends --dk-end (32 px, give or take 6) over its box or the bottom bar, as
//   the eye sees it;
// - Back returns to the Desk;
// - a piece of work for a project that does not exist yet (the person's pick
//   C, 2026-12-08): the lead's reply has the strip under it (the name, Make
//   the project, ~/Projects/<folder>), Came out of this the same on its note
//   ("Became work · needs a new project"); the name changed in the note reads
//   the same in the strip, its folder following; nothing is made before the
//   tap; the tap posts POST /api/talk/make-project with the name, the project
//   is made with the work in it, not started, and both say
//   "amplification-map made in ~/Projects/amplification-map" with Start it.
//
//   node tools/desk-talk-check.mjs [OUT]       on its own board
//   talkChecks({...}) from desk-web-check.mjs  at its end, on its board
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { TALK_SAYS, TALK_SCRIPT, TALK_NEW_PROJECT_SAYS } from '../../macos/scripts/talk-fixture.mjs';
import { runDir } from './run-dir.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const EN = JSON.parse(fs.readFileSync(path.join(REPO, 'shared', 'strings', 'en.json'), 'utf8'));
const T = (k, v = {}) => String(EN[k]).replace(/\{(\w+)\}/g, (m, x) => (x in v ? String(v[x]) : m));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000, every = 150) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}
const END_GAP = [26, 38];
const endGapOk = (g) => g >= END_GAP[0] && g <= END_GAP[1];
// The Talk box's centres (CSS px, unrounded): the box's, its words' (the field's middle: one line, an input), its
// button's (Send or Stop), the mic's; the box's room in its row above and under it.
const boxLook = (p) => p.evaluate(() => {
  const box = document.querySelector('#dk-tk-foot .tk-box .dk-say'), inp = document.getElementById('tk-in'), btn = document.querySelector('#dk-tk-send button'), mic = document.querySelector('#dk-tk-foot .tk-mic'), row = document.querySelector('#dk-tk-foot .tk-box');
  if (!box || !inp || !btn || !mic || !row) return null;
  const mid = (r) => +((r.top + r.bottom) / 2).toFixed(2);
  const b = box.getBoundingClientRect(), i = inp.getBoundingClientRect(), s = btn.getBoundingClientRect(), m = mic.getBoundingClientRect(), r = row.getBoundingClientRect();
  return { boxCy: mid(b), wordsCy: mid(i), btnCy: mid(s), micCy: mid(m), boxH: +b.height.toFixed(2), micH: +m.height.toFixed(2), above: +(b.top - r.top).toFixed(2), under: +(r.bottom - b.bottom).toFixed(2), stop: btn.dataset.tk === 'stop' };
});
const centredOk = (w) => !!w && [w.wordsCy, w.btnCy, w.micCy].every((y) => Math.abs(y - w.boxCy) <= 1) && Math.abs(w.boxH - w.micH) <= 1 && Math.abs(w.above - w.under) <= 1;

/**
 * The checks. `ctx(w, h)`: a new phone context (desk-web-check.mjs's: the phone's proxy, dark, touch);
 * `url(hash)`: the board's address signed in, at that hash; `check(name, ok, detail)`; `shot(page, name)`.
 */
export async function talkChecks({ board, ctx, url, check, shot }) {
  const { hub } = board;
  const posts = [];
  const watch = (p) => {
    p.on('pageerror', (e) => check('talk_no_page_error', false, e.message));
    p.on('request', (r) => { if (r.method() === 'POST' && /\/api\/talk\//.test(r.url())) posts.push({ path: new URL(r.url()).pathname, body: JSON.parse(r.postData() || '{}') }); });
  };
  const posted = (pth, f = () => true) => until(() => posts.find((x) => x.path === pth && f(x.body)) || null, 8000);
  const talkOf = async () => (await hub.state()).talk;
  // Talk is the bottom bar's own spot (docs/NAVIGATION.md, the navigation picture A), no longer a row on the Desk.
  const deskReady = (p) => p.waitForFunction(() => document.querySelector('#dk .dk-sum') && document.querySelector('#bnav [data-pnav="talk"]') && !/nav\.|ptalk\.|talk\./.test(document.querySelector('#bnav').innerText), null, { timeout: 15000 });
  const open = async (w, h = 915, hash = '#/desk', theme = 'dark') => {
    const c = await ctx(w, h);
    // The board's own Light (its menu's choice, kept on the phone).
    if (theme === 'light') await c.addInitScript(() => { try { localStorage.setItem('mc.theme', '"light"'); } catch { /* none */ } });
    const p = await c.newPage();
    watch(p);
    await p.goto(url(hash));
    await (hash === '#/desk' ? deskReady(p) : p.waitForSelector('#dk-tk:not([hidden]) .tk-seg button', { timeout: 15000 }));
    await sleep(300);
    return { c, p };
  };
  // Nothing cut: no sideways scroll; every card, line and button inside the screen; no button's or link's words cut.
  const fit = (p) => p.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const bad = [];
    for (const el of document.querySelectorAll('.tk-row, .tk-row .out .k, #dk-tk .co, #dk-tk button, #dk-tk .ch-it .bb, #dk-tk .ch-me .bb, #dk-tk .tk-mk, #dk-tk .tk-sw span, #dk-tk .dk-say, #dk-tk .tk-hint, #pbar > *, #bnav .pn-d')) {
      const r = el.getBoundingClientRect();
      if (!r.width || el.closest('[hidden]')) continue;
      if (r.left < -0.5 || r.right > W + 0.5) bad.push(`${el.className || el.tagName} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    for (const el of document.querySelectorAll('#dk-tk button, #dk-tk .co-from > span, #dk-tk .tk-hint, #dk-tk .tk-mk, .tk-row .a .m, .tk-row .out .k, #pbar .dk-cht .a, #pbar .dk-cht .b')) {
      if (el.closest('[hidden]') || !el.getBoundingClientRect().width) continue;
      if (el.scrollWidth > el.clientWidth + 1) bad.push(`words cut in ${el.className}: ${el.innerText.slice(0, 40)}`);
    }
    return { scroll: document.documentElement.scrollWidth, W, bad };
  });
  const fitOk = (f) => f.scroll <= f.W && !f.bad.length;
  const tab = (p) => p.evaluate(() => { const b = document.querySelector('#dk-tk-seg button.on'); return b ? b.dataset.tkTab : null; });
  const tapTk = async (p, sel) => { await p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), sel); await sleep(150); await p.tap(sel); };
  // A swipe across the page, as a finger makes it (CDP touch events).
  const swipe = async (p, c, dx) => {
    const s = await c.newCDPSession(p);
    const W = await p.evaluate(() => innerWidth);
    const x0 = dx < 0 ? W - 40 : 40, y = 420;
    await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
    for (let k = 1; k <= 6; k++) { await s.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (dx * k) / 6, y: y + k }] }); await sleep(16); }
    await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await s.detach();
    await sleep(300);
  };
  // Each tab's end as the eye sees it: Came out of this, its last card's edge to the bottom bar's separator; the talk,
  // its last message (with its marks) to the model row over the box; nothing more to scroll, the foot on the bottom bar.
  const ends = async (p) => { await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await sleep(350); return p.evaluate(() => {
    const nav = document.getElementById('bnav').getBoundingClientRect().top;
    const more = Math.round(document.documentElement.scrollHeight - innerHeight - window.scrollY);
    const out = document.getElementById('dk-tk-out');
    if (!out.hidden) { const last = out.lastElementChild.getBoundingClientRect(); return { tab: 'out', gap: Math.round(nav - 1 - last.bottom), more }; }
    const kids = [...document.getElementById('dk-tk-ch').children].filter((e) => e.getBoundingClientRect().height > 0);
    const last = kids[kids.length - 1].getBoundingClientRect();
    const chip = document.querySelector('#dk-tk-foot .tk-model').getBoundingClientRect(), foot = document.getElementById('dk-tk-foot').getBoundingClientRect();
    return { tab: 'talk', gap: Math.round(chip.top - last.bottom), more, footOnBar: Math.round(nav - foot.bottom), under: last.bottom <= foot.top };
  }); };
  const endOk = (m) => endGapOk(m.gap) && m.more <= 1 && (m.tab === 'out' || (Math.abs(m.footOnBar) <= 1 && m.under));

  // ---------------------------------------------------------------- before any talk
  const { c, p } = await open(412);
  const row0 = await p.evaluate(() => ({ bar: [...document.querySelectorAll('#bnav .pn-d')].map((b) => b.dataset.pnav), row: !!document.querySelector('#dk .tk-row') }));
  check('talk_in_the_bottom_bar', JSON.stringify(row0.bar) === JSON.stringify(['desk', 'talk', 'ideas', 'more']) && !row0.row, JSON.stringify(row0));
  await p.tap('#bnav [data-pnav="talk"]');
  await p.waitForSelector('#dk-tk:not([hidden])', { timeout: 6000 });
  const first = await p.evaluate(() => ({ hash: location.hash, tab: document.querySelector('#dk-tk-seg button.on').dataset.tkTab, intro: document.querySelector('#dk-tk-ch').innerText, lit: document.querySelector('#bnav .pn-d.on').dataset.pnav, sub: document.querySelector('#pbar .dk-cht .b').textContent, end: !!document.querySelector('#pbar [data-tk="end"]') }));
  check('talk_with_nothing_yet_opens_on_the_talk', first.hash === '#/desk/talk' && first.tab === 'talk' && first.intro.includes(T('talk.emptyIntro')) && first.lit === 'talk' && first.sub === T('talk.nothingOpen') && !first.end, JSON.stringify(first));
  // One centre for the box ("nothing is vertically centered in the bar", the chat's, 2026-11-30): its words, Send and
  // the mic on the box's middle, the box as tall as the mic, at 412 and 360, dark and light.
  {
    const w0 = await boxLook(p);
    check('talk_box_one_centre_412_dark', centredOk(w0), JSON.stringify(w0));
    // Focused, no outline (it drew a blue frame inside the box).
    await p.focus('#tk-in');
    const ol = await p.evaluate(() => { const i = document.getElementById('tk-in'); return { focused: document.activeElement === i, outline: getComputedStyle(i).outlineStyle }; });
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    check('talk_box_no_outline_on_focus', ol.focused && ol.outline === 'none', JSON.stringify(ol));
    console.log(`MEASURE  the Talk box at 412: centres box ${w0 && w0.boxCy}, words ${w0 && w0.wordsCy}, Send ${w0 && w0.btnCy}, mic ${w0 && w0.micCy}; the box ${w0 && w0.boxH} px tall, the mic ${w0 && w0.micH}`);
    for (const [W, H, theme] of [[360, 800, 'dark'], [412, 915, 'light'], [360, 800, 'light']]) {
      const { c: cc, p: pc } = await open(W, H, '#/desk/talk', theme);
      const w1 = await boxLook(pc);
      check(`talk_box_one_centre_${W}_${theme}`, centredOk(w1), JSON.stringify(w1));
      if (W === 412) await shot(pc, `talk-412-${theme}-box`);
      await cc.close();
    }
  }

  // ---------------------------------------------------------------- the talk, said from the phone
  const sayIt = async (words) => {
    const n = ((await talkOf()).talk || { messages: [] }).messages.filter((m) => m.kind === 'reply' && !m.partial).length;
    await p.tap('#tk-in');
    await p.fill('#tk-in', words);
    await p.press('#tk-in', 'Enter');
    return until(async () => { const tk = await talkOf(); const rs = ((tk.talk || {}).messages || []).filter((m) => m.kind === 'reply' && !m.partial); return rs.length > n && !tk.talk.replying ? tk : null; }, 20000);
  };
  const r1 = await sayIt(TALK_SAYS[0]);
  const say1 = await posted('/api/talk/say', (b) => b.text === TALK_SAYS[0]);
  check('say_posts_the_words', !!say1 && !!r1 && r1.items.some((i) => i.kind === 'decided'), JSON.stringify(r1 && r1.items));
  // Its words keep their lines (2026-12-07: "in Talk: shift+enter doesnt jump line, it just sends the message"): with a
  // keyboard, Shift+Enter starts a second line in the box, which grows, nothing sent; Enter then sends both lines.
  {
    const [l1, l2] = ['Good.', TALK_SAYS[1].replace(/^Good\. /, '')];
    const n = posts.filter((x) => x.path === '/api/talk/say').length;
    const nr = ((await talkOf()).talk || { messages: [] }).messages.filter((m) => m.kind === 'reply' && !m.partial).length;
    await p.tap('#tk-in');
    await p.fill('#tk-in', '');
    const h0 = await p.evaluate(() => document.getElementById('tk-in').getBoundingClientRect().height);
    await p.keyboard.type(l1);
    await p.keyboard.press('Shift+Enter');
    await p.keyboard.type(l2);
    await sleep(300);
    const box = await p.evaluate(() => { const i = document.getElementById('tk-in'); return { value: i.value, h: i.getBoundingClientRect().height, focused: document.activeElement === i }; });
    check('talk_shift_enter_adds_a_line', box.value === `${l1}\n${l2}` && box.focused && posts.filter((x) => x.path === '/api/talk/say').length === n, JSON.stringify({ box, sent: posts.filter((x) => x.path === '/api/talk/say').length - n }));
    check('talk_box_grows_with_its_lines', box.h >= h0 + 20, JSON.stringify({ before: h0, after: box.h }));
    await shot(p, 'talk-412-dark-two-lines');
    await p.keyboard.press('Enter');
    const two = await posted('/api/talk/say', (b) => b.text === `${l1}\n${l2}`);
    const answered = await until(async () => { const tk = await talkOf(); const rs = ((tk.talk || {}).messages || []).filter((m) => m.kind === 'reply' && !m.partial); return rs.length > nr && !tk.talk.replying ? tk : null; }, 20000);
    const after = await p.evaluate(() => { const i = document.getElementById('tk-in'); return { value: i.value, h: i.getBoundingClientRect().height }; });
    check('talk_enter_sends_both_lines', !!two && !!answered && (answered.talk.messages || []).some((m) => m.kind === 'you' && m.text === `${l1}\n${l2}`) && after.value === '' && Math.abs(after.h - h0) <= 1, JSON.stringify({ posted: two && two.body, after, before: h0 }));
  }
  // The model, from its sheet: Fable answers next.
  await p.tap('#dk-tk-foot .tk-model');
  await p.waitForSelector('#dk-tk-sheet .tk-sheet', { timeout: 4000 });
  const sheet = await p.evaluate(() => ({ opts: [...document.querySelectorAll('#dk-tk-sheet .ck-opt')].map((b) => b.innerText.trim()), on: (document.querySelector('#dk-tk-sheet .ck-opt.on') || {}).innerText }));
  await p.tap('#dk-tk-sheet .ck-opt[data-tk-m="fable"]');
  const mp = await posted('/api/talk/model', (b) => b.model === 'fable');
  const fableNext = await until(() => p.evaluate(() => { const m = document.querySelector('#dk-tk-foot .tk-model'); return !document.querySelector('#dk-tk-sheet .tk-sheet') && m && /Fable/.test(m.innerText) ? m.innerText : null; }), 6000);
  check('model_switched_from_its_sheet', !!mp && mp.body.assistant === 'claude' && sheet.opts.includes('Fable') && /Opus/.test(sheet.on || '') && !!fableNext, JSON.stringify({ sheet, fableNext }));
  // Stopped before its first word, on purpose: the stand-in's HUSH prints nothing (its init line neither) until it is
  // stopped, so the stream never names its model. Fable's version is learned from the next Fable reply; the stopped
  // reply, the switch line and the chip then say it too (held after the third reply, below).
  await p.fill('#tk-in', 'HUSH: say nothing yet');
  await p.press('#tk-in', 'Enter');
  const hushStop = await until(() => p.evaluate(() => !!document.querySelector('#dk-tk-foot [data-tk="stop"]')), 10000);
  if (hushStop) await p.tap('#dk-tk-foot [data-tk="stop"]');
  const hushed = await until(async () => { const tk = await talkOf(); const last = [...tk.talk.messages].reverse().find((m) => m.kind === 'reply'); return !tk.talk.replying && last && !last.text && /stopped/i.test(last.error || '') ? last : null; }, 10000);
  await until(() => p.evaluate(() => !!document.querySelector('#dk-tk-foot button[type="submit"]')), 6000);
  // Stop while a reply comes: the send button is Stop until it ends.
  await p.fill('#tk-in', 'SLOW: think it over first');
  await p.press('#tk-in', 'Enter');
  const stopBtn = await until(() => p.evaluate(() => (document.querySelector('#dk-tk-foot [data-tk="stop"]') ? document.querySelector('#dk-tk-foot .tk-model').innerText : null)), 10000);
  const ws = stopBtn && await boxLook(p);
  check('talk_box_one_centre_with_stop_412', !!ws && ws.stop && centredOk(ws), JSON.stringify(ws));
  if (stopBtn) await p.tap('#dk-tk-foot [data-tk="stop"]');
  const sp = await posted('/api/talk/stop');
  const stopped = await until(async () => { const tk = await talkOf(); const last = [...tk.talk.messages].reverse().find((m) => m.kind === 'reply'); return !tk.talk.replying && last && /stopped/i.test(`${last.error || ''} ${last.text || ''}`) ? last : null; }, 10000);
  const sendBack = await until(() => p.evaluate(() => !!document.querySelector('#dk-tk-foot button[type="submit"]')), 6000);
  check('stop_while_it_answers', !!stopBtn && /answering/.test(stopBtn) && !!sp && !!stopped && !!sendBack, JSON.stringify({ stopBtn, stopped }));
  const r3 = await sayIt(TALK_SAYS[2]);
  check('three_things_came_out', !!r3 && ['decided', 'work', 'open'].every((k) => r3.items.some((i) => i.kind === k)), JSON.stringify(r3 && r3.items.map((i) => i.kind)));
  const thread = await p.evaluate(() => ({
    replies: [...document.querySelectorAll('#dk-tk-ch .ch-it.tk')].map((e) => ({ fam: [...e.classList].find((x) => x.startsWith('f-')), model: e.querySelector('.ch-meta b').textContent, marks: [...e.querySelectorAll('.tk-mk')].map((m) => m.textContent), tint: e.querySelector('.bb') ? getComputedStyle(e.querySelector('.bb')).backgroundColor : null })),
    you: document.querySelectorAll('#dk-tk-ch .ch-me').length,
    sw: [...document.querySelectorAll('#dk-tk-ch .tk-sw')].map((e) => e.innerText),
  }));
  const workItem = r3.items.find((i) => i.kind === 'work');
  const marksOk = thread.replies.some((r) => r.fam === 'f-opus' && r.model === 'Opus 5.5' && r.marks.includes(T('talk.decided')))
    && thread.replies.some((r) => r.fam === 'f-opus' && r.marks.includes(T('ptalk.workMark', { project: workItem.work.projectName })))
    && thread.replies.some((r) => r.fam === 'f-fable' && r.model === 'Fable 5.2' && r.marks.includes(T('talk.stillOpen')));
  check('replies_in_their_models_colours_with_their_marks', marksOk && thread.you === 5 && thread.sw.length === 1 && /Fable 5\.2/.test(thread.sw[0]) && new Set(thread.replies.map((r) => r.tint).filter(Boolean)).size >= 2, JSON.stringify(thread));
  // The reply stopped before its first word: its full name, as the switch line and the chip say it.
  const hushId = hushed && hushed.id;
  const named = await p.evaluate((id) => { const e = id && document.querySelector(`#dk-tk-ch .ch-it.tk[data-tk-reply="${id}"]`); return { reply: e ? e.querySelector('.ch-meta b').textContent : null, bubble: !!(e && e.querySelector('.bb')), sw: [...document.querySelectorAll('#dk-tk-ch .tk-sw')].map((x) => x.innerText), chip: document.querySelector('#dk-tk-foot .tk-model').innerText }; }, hushId);
  const hubHushed = hushId ? (await talkOf()).talk.messages.find((m) => m.id === hushId) : null;
  check('stopped_before_its_first_word_named_in_full', !!hubHushed && !hubHushed.text && !named.bubble && named.reply === 'Fable 5.2' && hubHushed.model.name === 'Fable 5.2' && named.sw.length === 1 && /Fable 5\.2/.test(named.sw[0]) && /Fable 5\.2/.test(named.chip), JSON.stringify({ hushed: hubHushed, named }));
  await shot(p, 'talk-412-talk');
  if (hushId) { await p.evaluate((id) => document.querySelector(`#dk-tk-ch [data-tk-reply="${id}"]`).scrollIntoView({ block: 'center' }), hushId); await shot(p, 'talk-412-stopped-named'); }
  await c.close();

  // ---------------------------------------------------------------- the Desk's row, then Came out of this, at 412 and 360
  for (const W of [412, 360]) {
    const { c: cw, p: pw } = await open(W);
    // What came out is said on Talk's own page now (its head and its Came out of this tab), not on a Desk row.
    const fd = await fit(pw);
    check(`talk_desk_not_cut_${W}`, fitOk(fd), JSON.stringify(fd));
    await shot(pw, `talk-${W}-desk`);
    await pw.tap('#bnav [data-pnav="talk"]');
    await pw.waitForSelector('#dk-tk:not([hidden]) #dk-tk-out:not([hidden]) .co', { timeout: 6000 });
    await sleep(300);
    const o = await pw.evaluate(() => ({
      tab: document.querySelector('#dk-tk-seg button.on').dataset.tkTab, count: (document.querySelector('#dk-tk-seg button.on .c') || {}).textContent,
      kinds: [...document.querySelectorAll('#dk-tk-out .co .co-k')].map((k) => k.textContent), lit: document.querySelector('#bnav .pn-d.on').dataset.pnav,
      bar: document.querySelector('#pbar .dk-cht').innerText, foot: document.getElementById('dk-tk-foot').hidden, links: [...document.querySelectorAll('#dk-tk-out .co-from.lk')].map((l) => l.innerText.trim()),
    }));
    check(`talk_opens_on_came_out_of_this_${W}`, o.tab === 'out' && o.count === '3' && o.lit === 'talk' && o.foot && o.bar.includes(T('talk.title')) && o.bar.includes(T('talk.madeOne'))
      && JSON.stringify(o.kinds) === JSON.stringify([`${T('talk.decided')} · 1`, `${T('talk.becameWork')} · 1`, `${T('talk.stillOpen')} · 1`, T('talk.whoIsOnWhat')]) && o.links.length === 3 && /^Opus 5\.5's reply at \d\d:\d\d$/.test(o.links[0]) && /^Fable 5\.2's reply at/.test(o.links[2]), JSON.stringify(o));
    await shot(pw, `talk-${W}-came-out`);
    const fo = await fit(pw);
    check(`talk_came_out_not_cut_${W}`, fitOk(fo), JSON.stringify(fo));
    const eo = await ends(pw);
    check(`talk_came_out_ends_32_over_the_bar_${W}`, endOk(eo), JSON.stringify(eo));
    await shot(pw, `talk-${W}-came-out-end`);
    await pw.evaluate(() => window.scrollTo(0, 0));
    // An item's reply link: the talk at that reply, under the tabs, ringed, marked Decided.
    const dec = r3.items.find((i) => i.kind === 'decided');
    await tapTk(pw, `#dk-tk-out [data-tk-item="${dec.id}"] .co-from.lk`);
    await sleep(400);
    const hit = await pw.evaluate((rid) => {
      const el = document.querySelector('#dk-tk-ch .ch-it.hit');
      const seg = document.getElementById('dk-tk-seg').getBoundingClientRect();
      return el ? { id: el.dataset.tkReply, want: rid, gap: Math.round(el.getBoundingClientRect().top - seg.bottom), ring: getComputedStyle(el.querySelector('.bb')).boxShadow, marks: [...el.querySelectorAll('.tk-mk')].map((m) => m.textContent), tab: document.querySelector('#dk-tk-seg button.on').dataset.tkTab, newest: !document.getElementById('tk-new').hidden } : null;
    }, dec.from.reply);
    check(`talk_item_jumps_to_its_reply_${W}`, !!hit && hit.id === hit.want && hit.tab === 'talk' && hit.gap >= 8 && hit.gap <= 20 && /rgb\(10, 132, 255\)/.test(hit.ring) && hit.marks.includes(T('talk.decided')) && hit.newest, JSON.stringify(hit));
    await shot(pw, `talk-${W}-jumped`);
    const ft = await fit(pw);
    check(`talk_thread_not_cut_${W}`, fitOk(ft), JSON.stringify(ft));
    const et = await ends(pw);
    check(`talk_thread_ends_32_over_its_box_${W}`, endOk(et), JSON.stringify(et));
    await shot(pw, `talk-${W}-talk-end`);
    // Tap, then swipe, each way.
    await pw.evaluate(() => window.scrollTo(0, 0));
    await pw.tap('#dk-tk-seg [data-tk-tab="out"]');
    const tapOut = await tab(pw);
    await pw.tap('#dk-tk-seg [data-tk-tab="talk"]');
    const tapTalk = await tab(pw);
    await swipe(pw, cw, 160);
    const swOut = await tab(pw);
    await swipe(pw, cw, -160);
    const swTalk = await tab(pw);
    check(`talk_tabs_by_tap_and_swipe_${W}`, tapOut === 'out' && tapTalk === 'talk' && swOut === 'out' && swTalk === 'talk', JSON.stringify({ tapOut, tapTalk, swOut, swTalk }));
    // Back: the Desk.
    await pw.tap('#pbar [data-act="pn-back"]');
    const back = await until(() => pw.evaluate(() => (!document.getElementById('dk').hidden && document.getElementById('dk-tk').hidden ? location.hash : null)), 4000);
    check(`talk_back_to_the_desk_${W}`, back === '#/desk', back);
    await cw.close();
  }

  // ---------------------------------------------------------------- each item's own answer, at 360
  {
    const { c: cx, p: px } = await open(360, 800, '#/desk/talk');
    const items = (await talkOf()).items;
    const it = (k) => items.find((i) => i.kind === k);
    const sel = (i) => `#dk-tk-out [data-tk-item="${i.id}"]`;
    // Keep talking about it: its words in the box, on the talk, the keyboard up.
    await tapTk(px, `${sel(it('open'))} [data-tk="keep-talking"]`);
    const kept = await until(() => px.evaluate(() => { const i = document.getElementById('tk-in'); return document.querySelector('#dk-tk-seg button.on').dataset.tkTab === 'talk' && i && document.activeElement === i ? i.value : null; }), 4000);
    check('keep_talking_fills_the_box', kept === it('open').text, kept);
    await px.fill('#tk-in', '');
    await px.evaluate(() => document.activeElement && document.activeElement.blur());
    await px.tap('#dk-tk-seg [data-tk-tab="out"]');
    await sleep(300);
    // Save as a decision.
    await tapTk(px, `${sel(it('decided'))} [data-tk="save"]`);
    const sv = await posted('/api/talk/item', (b) => b.action === 'save' && b.id === it('decided').id);
    const saved = await until(() => px.evaluate((s) => { const e = document.querySelector(`${s} .co-saved`); return e ? e.textContent : null; }, sel(it('decided'))), 6000);
    check('save_as_a_decision_posts_save', !!sv && !!saved && saved.includes(T('talk.savedAsDecision')), saved);
    // Edit: the ⋯, Edit, new words, Enter.
    await tapTk(px, `${sel(it('open'))} [data-tk="more"]`);
    await tapTk(px, `${sel(it('open'))} [data-tk="edit"]`);
    const words = 'Two pieces of work on the same files: check the second again, or refuse its Accept?';
    await px.fill(`${sel(it('open'))} textarea`, words);
    const eo = await px.evaluate((s) => { const e = document.querySelector(`${s} textarea`); return { focused: document.activeElement === e, outline: getComputedStyle(e).outlineStyle, ring: getComputedStyle(e).boxShadow }; }, sel(it('open')));
    check('edit_words_own_ring_no_outline', eo.focused && eo.outline === 'none' && /inset/.test(eo.ring), JSON.stringify(eo));
    await px.press(`${sel(it('open'))} textarea`, 'Enter');
    const ed = await posted('/api/talk/item', (b) => b.action === 'edit' && b.text === words);
    const edited = await until(() => px.evaluate((s) => { const e = document.querySelector(`${s} .co-t`); return e && !document.querySelector(`${s} textarea`) ? e.textContent : null; }, sel(it('open'))), 6000);
    check('edit_posts_its_words', !!ed && edited === words, edited);
    // Strike, then Bring it back.
    await tapTk(px, `${sel(it('open'))} [data-tk="more"]`);
    await tapTk(px, `${sel(it('open'))} [data-tk="strike"]`);
    const st = await posted('/api/talk/item', (b) => b.action === 'strike');
    const struck = await until(() => px.evaluate((s) => !!document.querySelector(`${s}.struck s`) && !document.querySelector(`${s} [data-tk="keep-talking"]`), sel(it('open'))), 6000);
    const n2 = await px.evaluate(() => (document.querySelector('#dk-tk-seg .c') || {}).textContent);
    await tapTk(px, `${sel(it('open'))} [data-tk="more"]`);
    await tapTk(px, `${sel(it('open'))} [data-tk="bring-back"]`);
    const bb = await posted('/api/talk/item', (b) => b.action === 'keep');
    const back = await until(() => px.evaluate((s) => !document.querySelector(`${s}.struck`) && !!document.querySelector(`${s} [data-tk="keep-talking"]`), sel(it('open'))), 6000);
    check('strike_and_bring_it_back_post', !!st && struck && n2 === '2' && !!bb && back, JSON.stringify({ struck, n2, back }));
    // Start it: the piece of work the talk made starts.
    const startBtn = await px.evaluate((s) => !!document.querySelector(`${s} [data-tk="start"]`), sel(it('work')));
    if (startBtn) {
      await tapTk(px, `${sel(it('work'))} [data-tk="start"]`);
      const sp = await posted('/api/talk/item', (b) => b.action === 'start' && b.id === it('work').id);
      const started = await until(async () => { const w = ((await hub.state()).works || []).find((x) => x.id === it('work').work.id); return w && ((w.sessions || []).length || w.working) ? w : null; }, 15000);
      const drawn = started && await until(() => px.evaluate((s) => { const e = document.querySelector(s); return e && !e.querySelector('[data-tk="start"]') && !e.innerText.includes('Not started yet') ? e.innerText : null; }, sel(it('work'))), 8000);
      check('start_it_posts_start', !!sp && !!started && !!drawn, JSON.stringify({ sp: !!sp, line: started && started.line, drawn }));
    } else check('start_it_posts_start', false, 'no Start it on the Became work item');
    await shot(px, 'talk-360-items');
    // End talk: asked once, then the talk's outcomes among the past ones.
    await px.evaluate(() => window.scrollTo(0, 0));
    await px.tap('#pbar [data-tk="end"]');
    await px.waitForSelector('#dk-tk-sheet .tk-end', { timeout: 4000 });
    await shot(px, 'talk-360-end-ask');
    await px.tap('#dk-tk-sheet [data-tk="end-yes"]');
    const en = await posted('/api/talk/end');
    const ended = await until(() => px.evaluate(() => (!document.querySelector('#dk-tk-sheet .tk-end') && document.querySelector('#dk-tk-out [data-tk-past]') ? { sub: document.querySelector('#pbar .dk-cht .b').textContent, end: !!document.querySelector('#pbar [data-tk="end"]'), links: document.querySelectorAll('#dk-tk-out .co-from.lk').length } : null)), 8000);
    // The page draws the route's answer; the hub's state says it at its next tick (talk.mjs changed()), so it is waited for.
    const tkEnd = (await until(async () => { const t = await talkOf(); return t && !t.open ? t : null; }, 8000)) || (await talkOf());
    check('end_talk_asks_then_ends', !!en && !tkEnd.open && !!ended && ended.sub === T('talk.nothingOpen') && !ended.end && ended.links === 0, JSON.stringify({ posted: !!en, hubOpen: !!tkEnd.open, ...ended }));
    await cx.close();
  }

  // ---------------------------------------------------------------- a talk from before groups (0.1.147 and earlier)
  // 2026-12-13, "Second one didnt disappear": Make the project on one of two strips for one new project left the other
  // with its Make the project. The hub now groups the one left waiting with the made one (`joins`); drawn, it is one
  // made strip naming the project by the name typed, Start it for the one recorded and Record it in <project> for it.
  {
    const tv = await import(path.join(REPO, 'hub', 'public', 'talk-view.js'));
    const at = new Date().toISOString();
    const from = { reply: 'm1', model: 'Opus 5.5', family: 'opus', at };
    const made = { project: 'episode-tutor', projectName: 'episode-tutor', name: 'Episode tutor', folder: '~/Projects/episode-tutor', at };
    const items = [
      { id: 'tiA', kind: 'work', text: 'a', at, from, struck: false, project: 'episode-tutor', work: { id: 'wA', project: 'episode-tutor', projectName: 'episode-tutor', title: 'Competitors and feasibility' }, newProject: { name: 'Episode tutor', title: 'Competitors and feasibility', group: 'tiA', made, into: null, joins: null } },
      { id: 'tiB', kind: 'work', text: 'b', at, from, struck: false, project: null, work: null, newProject: { name: 'Episode tutor', title: 'Mockups of hint and lesson', group: 'tiA', made: null, into: null, joins: { item: 'tiA', project: 'episode-tutor', projectName: 'Episode tutor' } } },
    ];
    const tk = { open: true, items, talk: { messages: [{ id: 'm1', kind: 'reply', text: 'Written.', at, model: { name: 'Opus 5.5', family: 'opus' } }] }, who: [] };
    const o = { t: T, works: [{ id: 'wA', fromTalk: true, sessions: [], total: 0 }], names: {}, root: '~/Projects', busy: new Set(), np: {} };
    const th = tv.talkThreadHtml(tk, o), out = tv.talkOutHtml(tk, o);
    const n = (h, re) => (h.match(re) || []).length;
    check('legacy_made_group_one_made_strip', n(th, /class="tk-np[ "]/g) === 1 && n(th, /tk-np-go/g) === 0 && th.includes(`<b>Episode tutor</b> ${T('talk.npMadeIn', { folder: '<code>~/Projects/episode-tutor</code>' })}`) && n(th, /data-tk="start" data-tk-id="tiA"/g) === 1 && th.includes(`data-tk="np-into" data-tk-id="tiB" data-tk-p="episode-tutor">${T('talk.npRecordInIt', { project: 'Episode tutor' })}`) && th.includes(`Mockups of hint and lesson · ${T('talk.npNotRecordedYet')}`), th.replace(/<svg[\s\S]*?<\/svg>/g, ''));
    check('legacy_made_group_no_waiting_card', !out.includes('data-tk-kind="new-project"') && n(out, /tk-np-go/g) === 0 && n(out, /class="tk-np-ok"/g) === 1 && out.includes(`data-tk="np-into" data-tk-id="tiB"`) && !out.includes('<b>episode-tutor</b>') && out.includes('<b>Episode tutor</b>'), out.replace(/<svg[\s\S]*?<\/svg>/g, '').slice(0, 1500));
  }

  // ---------------------------------------------------------------- a piece of work that needs a new project, at 412
  // 2026-12-08: the lead "couldn't record it", the project not existing; the person's pick C: the same name and Make the
  // project under the reply and on the note; his tap makes the project with its brief and records the work, not started.
  {
    const { c: cn, p: pn } = await open(412, 915, '#/desk/talk');
    if ((await tab(pn)) !== 'talk') { await pn.tap('#dk-tk-seg [data-tk-tab="talk"]'); await sleep(300); }
    const idle = () => until(async () => { const tk = await talkOf(); return tk.talk && !tk.talk.replying ? tk : null; }, 20000);
    for (const words of TALK_NEW_PROJECT_SAYS) {
      await until(async () => { const tk = await talkOf(); return !(tk.talk && tk.talk.replying); }, 15000);
      const n = ((await talkOf()).talk || { messages: [] }).messages.filter((m) => m.kind === 'reply').length;
      await pn.tap('#tk-in');
      await pn.fill('#tk-in', words);
      await pn.tap('#dk-tk-send button');
      await until(async () => { const tk = await talkOf(); const rs = tk.talk ? tk.talk.messages.filter((m) => m.kind === 'reply') : []; return rs.length > n && !rs[n].partial && !tk.talk.replying; }, 20000);
    }
    await idle();
    const pend = await until(async () => (await talkOf()).items.find((i) => i.newProject && !i.work) || null, 15000);
    const id = pend ? pend.id : 'none';
    // Two pieces of work for the one new project (2026-12-13: two strips under the reply, two notes): one group.
    const pends = ((await talkOf()).items || []).filter((i) => i.newProject && i.newProject.name === 'Amplification map');
    const strips = () => pn.evaluate(() => [...document.querySelectorAll('#dk-tk-ch .tk-np')].map((x) => ({ id: x.dataset.tkNp, reply: (x.closest('[data-tk-reply]') || {}).dataset ? x.closest('[data-tk-reply]').dataset.tkReply : null })));
    const stripOf = () => pn.evaluate((x) => {
      const f = document.querySelector(`#dk-tk-ch [data-tk-np="${x}"]`);
      if (!f) return null;
      const i = f.querySelector('.tk-np-in'), d = f.querySelector('[data-tk-dir]');
      return { name: i ? i.value : null, dir: d ? d.textContent : null, make: !!f.querySelector('.tk-np-go'), inReply: !!f.closest('[data-tk-reply]'), text: f.innerText, start: !!f.querySelector('[data-tk="start"]'), sub: document.querySelector('#pbar .dk-cht .b') ? document.querySelector('#pbar .dk-cht .b').textContent : null };
    }, id);
    const s0 = await until(stripOf, 8000);
    const sl0 = await strips();
    check('new_project_two_works_one_strip', pends.length === 2 && pends.every((i) => i.newProject.group === id) && sl0.length === 1 && sl0[0].id === id, JSON.stringify({ groups: pends.map((i) => i.newProject.group), strips: sl0 }));
    check('new_project_strip_under_the_reply', !!pend && !!s0 && s0.name === 'Amplification map' && s0.dir === '~/Projects/amplification-map' && s0.make && s0.inReply && s0.text.includes(T('talk.npNewFolder')) && s0.sub === T('talk.notTied'), JSON.stringify({ pend: pend && pend.newProject, s0 }));
    const st0 = await hub.state();
    check('new_project_nothing_made_before_the_tap', !(st0.projects || []).some((x) => x.id === 'amplification-map') && !(pend && pend.work), JSON.stringify((st0.projects || []).map((x) => x.id).filter((x) => /ampl/.test(x))));
    await pn.evaluate((x) => document.querySelector(`#dk-tk-ch [data-tk-np="${x}"]`).scrollIntoView({ block: 'center' }), id);
    await sleep(200);
    await shot(pn, 'talk-412-new-project-strip');
    const ft0 = await fit(pn);
    check('new_project_strip_not_cut_412', fitOk(ft0), JSON.stringify(ft0));
    // Came out of this: its note, the same name, folder and button.
    await pn.tap('#dk-tk-seg [data-tk-tab="out"]');
    await sleep(300);
    const noteOf = () => pn.evaluate((x) => {
      const it = document.querySelector(`#dk-tk-out [data-tk-item="${x}"]`);
      if (!it) return null;
      const card = it.closest('.co');
      const i = it.querySelector('.tk-np-in'), d = it.querySelector('[data-tk-dir]');
      return { head: card.querySelector('.co-k').textContent, name: i ? i.value : null, dir: d ? d.textContent : null, make: !!it.querySelector('.tk-np-go'), text: it.innerText, start: !!it.querySelector('[data-tk="start"]'), ring: getComputedStyle(card).boxShadow, lines: card.querySelectorAll('.co-it').length, titles: [...it.querySelectorAll('.np-t')].map((x) => x.textContent), made: [...card.querySelectorAll('.tk-np-ok')].length, starts: card.querySelectorAll('[data-tk="start"]').length };
    }, id);
    const n0 = await until(noteOf, 6000);
    check('new_project_note_in_came_out_of_this', !!n0 && n0.head === `${T('talk.becameWork')} · ${T('talk.npNeeds')}` && n0.name === 'Amplification map' && n0.dir === '~/Projects/amplification-map' && n0.make && n0.text.includes(T('talk.npName')) && n0.text.includes(T('talk.npRecordedN', { n: 2 })) && n0.text.includes(T('talk.npWorksN', { n: 2 })) && n0.lines === 1 && n0.titles.join('|') === 'Amplification map|Where accounts post', JSON.stringify(n0));
    await shot(pn, 'talk-412-new-project-note');
    const fo0 = await fit(pn);
    check('new_project_note_not_cut_412', fitOk(fo0), JSON.stringify(fo0));
    // One name: changed on the note, the strip under the reply says it, its folder following; then back.
    await pn.fill(`#dk-tk-out [data-tk-item="${id}"] .tk-np-in`, 'Amp map');
    const n1 = await noteOf();
    await pn.tap('#dk-tk-seg [data-tk-tab="talk"]');
    await sleep(300);
    const s1 = await stripOf();
    check('new_project_one_name_in_the_strip_and_the_note', !!n1 && n1.dir === '~/Projects/amp-map' && !!s1 && s1.name === 'Amp map' && s1.dir === '~/Projects/amp-map', JSON.stringify({ note: n1 && n1.dir, strip: s1 && { name: s1.name, dir: s1.dir } }));
    await pn.fill(`#dk-tk-ch [data-tk-np="${id}"] .tk-np-in`, 'Amplification map');
    // The tap, under the reply.
    await tapTk(pn, `#dk-tk-ch [data-tk-np="${id}"] .tk-np-go`);
    const mp = await posted('/api/talk/make-project', (b) => b.id === id);
    const made = await until(async () => { const st = await hub.state(); const pr = (st.projects || []).find((x) => x.id === 'amplification-map'); const its = (st.talk.items || []).filter((x) => pends.some((p) => p.id === x.id)); const ws = its.map((it) => it.work && (st.works || []).find((x) => x.id === it.work.id)); return pr && ws.length === 2 && ws.every(Boolean) ? { pr: { id: pr.id, name: pr.name, folder: pr.folderShort }, ws: ws.map((w) => ({ state: w.state, fromTalk: w.fromTalk, sessions: (w.sessions || []).length, title: w.title })), projects: (st.projects || []).filter((x) => /ampl/.test(x.id)).length } : null; }, 12000);
    const s2 = await until(async () => { const v = await stripOf(); return v && v.start ? v : null; }, 8000);
    check('make_the_project_posts_its_name_and_the_project_is_made', !!mp && mp.body.name === 'Amplification map' && !!made && made.pr.name === 'Amplification map' && made.projects === 1 && made.ws.every((w) => w.state === 'unstarted' && w.fromTalk === true && w.sessions === 0), JSON.stringify({ posted: mp && mp.body, made }));
    const s2n = await pn.evaluate((x) => document.querySelectorAll(`#dk-tk-ch [data-tk-np="${x}"] [data-tk="start"]`).length, id);
    const sl2 = await strips();
    check('made_the_strip_says_it_with_start_it', !!s2 && s2.text.includes(`Amplification map ${T('talk.npMadeInN', { folder: '~/Projects/amplification-map', n: 2 })}`) && s2.text.includes(`Where accounts post · ${T('talk.notStarted')} · ${T('talk.noDoneWhenYet')}`) && s2n === 2 && sl2.length === 1 && !s2.make && s2.sub === T('talk.madeN', { n: 2 }), JSON.stringify({ s2, starts: s2n, strips: sl2 }));
    await pn.evaluate((x) => document.querySelector(`#dk-tk-ch [data-tk-np="${x}"]`).scrollIntoView({ block: 'center' }), id);
    await sleep(200);
    await shot(pn, 'talk-412-new-project-made');
    await pn.tap('#dk-tk-seg [data-tk-tab="out"]');
    await sleep(300);
    const n2 = await until(async () => { const v = await noteOf(); return v && v.start ? v : null; }, 6000);
    check('made_the_note_says_it_with_start_it', !!n2 && n2.head.startsWith(T('talk.becameWork')) && n2.text.includes('Amplification map') && n2.text.includes(T('talk.npProjectMadeN', { when: T('talk.npJustNow'), folder: '~/Projects/amplification-map', n: 2 })) && n2.made === 1 && n2.starts === 2 && n2.text.includes(T('talk.notStarted')) && !n2.make, JSON.stringify(n2));
    await shot(pn, 'talk-412-new-project-made-note');
    const fo2 = await fit(pn);
    check('made_note_not_cut_412', fitOk(fo2), JSON.stringify(fo2));
    await cn.close();
  }

  // ---------------------------------------------------------------- a long text pasted in the box, at 412
  // 2026-12-04, on the Mac: "Pasting a long text in Talk breaks the UI, also it couldnt send" (a brief of some 7,000
  // characters). Here the box grows to its most (four lines, as the chat's) and scrolls its words inside, keeping their
  // lines (2026-12-07: its words keep their lines, as the Mac's), the page never wider than the screen, and Send posts
  // the words whole (the page cut them at 8,000 characters), the hub has them as posted.
  {
    const { c: cl, p: pl } = await open(412, 915, '#/desk/talk');
    const { longText } = await import('../../macos/scripts/flows-mac.mjs');
    // With a past talk it opens on Came out of this: the talk's tab, as he taps it.
    if ((await tab(pl)) !== 'talk') { await pl.tap('#dk-tk-seg [data-tk-tab="talk"]'); await sleep(300); }
    for (const n of [8000, 100000]) {
      await until(async () => { const tk = await talkOf(); return !(tk.talk && tk.talk.replying); }, 15000);
      const text = longText(n);
      const b0 = await boxLook(pl);
      await pl.tap('#tk-in');
      await pl.fill('#tk-in', '');
      // As a paste lands: the words inserted where the caret is (CDP Input.insertText, the editing path a paste takes).
      const s = await cl.newCDPSession(pl);
      await s.send('Input.insertText', { text });
      await s.detach();
      await sleep(300);
      const held = await pl.evaluate(() => document.getElementById('tk-in').value);
      const b1 = await boxLook(pl);
      const f1 = await fit(pl);
      const inner = await pl.evaluate(() => { const i = document.getElementById('tk-in'); return { h: i.clientHeight, all: i.scrollHeight }; });
      // Grown to its most (102 px: four lines of 22 and 7 over and under them), its words scrolling inside.
      check(`talk_long_paste_box_bounded_${n}`, !!b0 && !!b1 && b1.boxH > b0.boxH && b1.boxH <= 103 && inner.all > inner.h + 100 && fitOk(f1), JSON.stringify({ before: b0 && b0.boxH, after: b1 && b1.boxH, inner, fit: f1 }));
      // Nothing of it lost in the box, its line breaks neither.
      check(`talk_long_paste_held_whole_${n}`, held === text, `${held.length} of ${text.length}, ${held.split('\n').length} of ${text.split('\n').length} lines`);
      const before = posts.length;
      await pl.tap('#dk-tk-send button');
      const sent = await until(() => posts.slice(before).find((x) => x.path === '/api/talk/say') || null, 8000);
      const said = await until(async () => { const tk = await talkOf(); const m = tk.talk && tk.talk.messages.filter((x) => x.kind === 'you').pop(); return m && m.text === held.trim() ? m : null; }, 8000);
      const b2 = await until(async () => { const b = await boxLook(pl); return b && Math.abs(b.boxH - b0.boxH) <= 1 ? b : null; }, 4000);
      check(`talk_long_paste_sent_whole_${n}`, !!sent && sent.body.text === held.trim() && !!said && !!b2 && centredOk(b2), JSON.stringify({ posted: sent && sent.body.text.length, held: held.length, hub: said ? said.text.length : null, boxAfter: b2 && b2.boxH }));
      if (n === 8000) await shot(pl, 'talk-412-long-paste-sent');
    }
    await cl.close();
  }
}

// ---------------------------------------------------------------- on its own board
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  guardSpawns();
  const { lanAddress, phoneProxy } = await import('../../../hub/tools/as-phone.mjs');
  const { startDeskBoard } = await import('./desk-board.mjs');
  const APP = path.resolve(HERE, '..');
  const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'desk-talk-check'));
  // A folder of this run's own, short enough for ravenryd's socket (run-dir.mjs): two runs at once never share a board.
  const WORK = runDir('rvdt-');
  const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
  const LAN = lanAddress();
  if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header).'); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  let failed = 0, passed = 0;
  const pictures = [];
  const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${String(detail).slice(0, 700)}` : ''}`); if (ok) passed++; else failed++; };
  let board = null, browser = null;
  try {
    board = await startDeskBoard(WORK);
    const base = board.hub.url;
    const PH = `http://${LAN}:${new URL(base).port}`;
    await fetch(base + '/api/phone/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
    await fetch(base + '/api/phone');
    const KEY = JSON.parse(fs.readFileSync(path.join(board.hub.home, '.ravenry', 'phone.json'), 'utf8')).key;
    fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
    browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
    // Every card full here, as these checks were written: Seen, still waiting has its own check (seen-web-check.mjs).
    const ctx = (w, h) => browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' }).then(async (c) => { await c.addInitScript(() => { try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ } }); return c; });
    const shot = async (p, name) => { await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; }); await sleep(200); const f = path.join(OUT, name + '.png'); await p.screenshot({ path: f }); pictures.push(f); };
    await talkChecks({ board, ctx, url: (hash) => `${PH}/?k=${encodeURIComponent(KEY)}${hash}`, check, shot });
  } catch (e) {
    check('ran_to_the_end', false, e.stack || e.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (board) board.stop();
  }
  console.log(`\n${passed} passed, ${failed} failed. Pictures in ${OUT}:`);
  for (const f of pictures) console.log('  ' + f);
  // This run's folder: gone when every check passed, kept to look into when one failed.
  if (!failed) { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch { /* left */ } } else console.log(`Its board kept in ${WORK}`);
  process.exit(failed ? 1 : 0);
}
