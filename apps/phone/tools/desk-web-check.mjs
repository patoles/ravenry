#!/usr/bin/env node
// The phone Desk (docs/FEATURES.md DESK-011, the Phone web column; the
// phone1 picture A, picked 2026-11-28): the hub's board at a foldable
// phone's cover width (412 x 915) and unfolded (750 x 800, and 690 x 830
// where the phone's bars still show), in headless Chromium, signed in as a
// phone on the Mac's Wi-Fi (hub/tools/as-phone.mjs: every request meets the
// checks a phone meets, so the phone acts as the person), on the made-up
// board of tools/desk-board.mjs (the Mac Desk's fixture, and a real pick,
// ask and approve from panes of this check's own ravenryd). Nothing real is
// read or touched; it never opens a window.
//
//   node tools/desk-web-check.mjs [OUT]
//
// It checks, by the person's taps and what lands at the hub:
// - the Desk is the bottom bar's first destination, its calls the orange
//   badge (Projects without one); the count chips say the Desk's numbers;
//   a section with nothing in it and a chip at 0 are not drawn, each
//   appears with its first, Your calls stays, no chip row with every count
//   at 0; the plan usage line keeps every window whole at 412 and 360, a
//   model's own week too, one row per window, every bar the same width at
//   the same x and every percent ending at the same x;
// - each chip jumps to its section, its head just under the chips that
//   stay at the top;
// - nothing is cut at 412 wide, at 750 (two columns: calls on the left,
//   Ready to accept and Moving on the right) and at 690 (two columns under
//   the phone's bars): no page scrolls sideways, every card and button is
//   inside the screen and no button's words run past it;
// - a notification's link (apps/phone/src/landing.ts, as the app's
//   board.ts sets it; its hashes as before) shows its call alone (the
//   notification picture A): an ask's, a pick's, an approve's, a plan
//   gate's (its project only), a session's question, a dialog's and a
//   by-hand check's, on a warm board and a cold start, "1 of N calls" of
//   the board's count, the Desk lit with its badge, "Answer it and the
//   next call opens here." under it, nothing cut at 412, 360 and unfolded
//   at 750 (its own head there), its end --dk-end over the bottom bar; the
//   next arrow walks the Desk's calls in its order from there, round to
//   the first; answered, the next call opens in its place, one less, what
//   was sent said; after the last, "Nothing else needs you" with Back to
//   the Desk; a tap on its text opens its chat and Back returns to it; a
//   link to a call answered already says "Already answered" over the next
//   call; "< Desk", Android's Back and the Desk tab open the Desk at its
//   top; a secret still opens the app's own screen;
// - a pick's pictures open the board's viewer in a browser, and the app's
//   compare screen in the Ravenry app (window.ravenryApp.openCheckpoint);
// - the call cards (the cards picture I, docs/PHONE.md "The Desk's call
//   cards"): each leads with its band (its kind, its piece of work's
//   progress or "No piece of work", "new" or how long it waited, the plan's
//   steps as a bar); the answers are keyed rows (a letter or a mark, a
//   chevron; Approve and Send blue, Deny and Clear quiet) and answer from
//   there; a pick's picture sits beside its row and compares, the row picks;
// - the reply box (D): a field that sends on Enter, grows one line to four
//   then scrolls, its arrow blue once there are words, no ring or outline
//   when tapped; words on several lines become one; typing keeps its field,
//   words and caret through board refreshes, and the redraw after it brings
//   the field back with its words, its blue arrow and its height;
// - a tap on a card's text (its project, its title, its question, its last
//   reply, its draft) opens its session's chat (a card ready to accept with
//   its plan's steps opens in place, its chat a link at its foot once open),
//   the one its Open its chat link opens; its head is a link Enter opens;
//   an answer button, Accept, the Trace link and a typed field keep their
//   own action and open no chat, nor do words selected;
// - each call answered in place reaches the hub: a pick (B), an ask's
//   option, an approve, a plan gate's choice (written in the brief, the
//   gate gone), a question's suggested answer and a dialog's option and a
//   back-to-you reply typed into their sessions, a draft sent; each card
//   goes to one line saying what was sent, and the count goes down;
// - Accept accepts (the hub's works say so), the card becomes "Accepted at
//   hh:mm" with Reopen, and Reopen takes it back; Done today comes after
//   Working, folded to its head, its count and a chevron, opened and folded
//   again by a press on it;
// - Read it all in its chat opens the session's chat as bubbles (GET
//   /api/desk/chat from the phone: the person's), at its last reply, with
//   the bar on top; a line said there reaches the session; a phone not
//   signed in gets 401 for the chat;
// - the chat while its session works (the think picture A;
//   desk-chat-check.mjs, which runs on its own too): the session's bubble
//   within 1 s of Send ("Thinking"), then its step, the tool it runs and
//   "working N s", the reply in its place, gone when the turn ends with no
//   reply, the same from the board's row for a chat the hub cannot read;
//   nothing cut at 412 and 360, dark and light;
// - Trace (the trace picture A, docs/PHONE.md "Trace on the phone"), on
//   the weather widget's work as its transcript holds it (desk-board.mjs
//   writeTraceFixture): the Ready card's Trace link and the chat's open
//   the Trace page (GET /api/desk/trace from the phone), the Desk still lit;
//   it shows the plan's steps in order with their calls under each (7, 7,
//   none; step 1's commit made in the minute after its Proof's, step 2's
//   picture exactly on the minute after its Proof's, both kept), their proofs, what the person asked, the last reply and where it
//   is; a tap on a call opens its output in place, Whole output the rest;
//   no field, key or tab anywhere; Chat opens its chat, Back the Desk at
//   the card it came from; a session with no plan shows its calls under
//   one heading; a phone not signed in gets 401; the time to open the
//   Trace of a 4000-call transcript;
// - Live screen (the trace picture B, docs/PHONE.md "Live screen on the
//   phone"): the Trace's link opens the session's screen alone on the Desk
//   (GET /api/live?as=text), never the old session page; its bar (the
//   project, the title, Chat, a LIVE SCREEN line); no Keys for a session in
//   a cmux tab; Back and Android's Back return to the Trace where it was;
//   Chat opens its chat; on paper-boat's pane with a long scrollback
//   (desk-board.mjs LIVE_SCREEN): the time from the tap to its newest line
//   drawn, its text wrapped with its colours, nothing cut at 412, opened at
//   now, read only (no composer, field, tab, chip, hand-off or toolbar),
//   Back to now when scrolled up, the Keys sheet's keys and one key
//   reaching that pane alone (the daemon's record, by the phone), Back
//   closing the sheet then going to the Trace; the Desk's Moving line of a
//   piece of work and its Waiting line open their session's Live screen,
//   Back the Desk where it was, and that Moving line's Open its chat its
//   worker's chat; a phone not signed in gets 401.
// - a chat open when its session hands off (demo-hub.mjs handoff): it
//   stays on the old session while the fresh one starts, even once the
//   old one left the board, then is the fresh session's (its key read, its
//   title on top), the words typed and not sent still in its box; a chat
//   whose session ends with no hand-off stays on it;
// - every page ending in a foot (a chat, a Trace, a Live screen, short or
//   long) leaves the same room under its last words as the eye sees it
//   (app.css --dk-end, 32 px, give or take 6) to its box, its foot or the
//   bottom bar, nothing under them, nothing more to scroll; the planning
//   conversation the same over its pinned bar, with a file's chip or without.
// - the checker's assistant (the checker picture A): Settings lists Claude
//   Code, Codex, Antigravity CLI and OpenCode, OpenCode (not installed here)
//   greyed and refused by the hub; Codex picked, its model a sheet of its own
//   list (stand-ins, never a model), one picked, the hint says it; back to
//   Claude Code, Sonnet;
// - back to the worker (docs/CHECKER.md step 5): with the checker on, a
//   failure of paper-boat's checker is typed at its worker's prompt, round 1
//   of 2; the "1 back" chip and Sent back with its line; the line opens the
//   failed proof with its round's box and Add a note for it, Drop this
//   check, Not a real failure; a note reaches the worker; round 2; then the
//   person's call in Your calls, nothing typed; Send back again with a note
//   from the card; failed again, Drop this check: a grey tile.
// - Talk (the talk1 phone picture C, docs/PHONE.md "Talk on the phone";
//   desk-talk-check.mjs, which runs on its own too): the Talk row under the
//   chips, opened on Came out of this, a tap and a swipe to the talk, an
//   item's reply link landing on its reply ringed, say, the model, Stop,
//   Keep talking about it, Save as a decision, Edit, Strike, Bring it back,
//   Start it and End talk each posting their route, nothing cut at 412 and
//   360, each tab's end --dk-end over its box or the bottom bar.
// - one centre for each box with a button ("nothing is vertically centered in the bar", the chat's, 2026-11-30): the
//   by-hand call's note, its words and its photo button on one centre, the note as tall as the button and in the
//   middle of its row; the planning conversation's box, its words, the clip and the mic on one centre at one line,
//   the clip and Send level with its last line as it grows; at 412 and 360, dark and light; no outline on a box's
//   field when focused (the by-hand note, a proof's note, the planning box), as the chat's and the cards' boxes;
// - the words arriving late (GET /api/strings held 4 s): once they are in, no key of theirs shows on the Desk, Talk,
//   a chat, a proof's page or the New session sheet ("ptalk.placeholder" stayed in Talk's box, drawn once before
//   they came); Talk's box and the chat's, redrawn with them, keep the words typed in them, the focus and the caret;
// - a proof tile's words whole at 412 and 360 (reported: "NOT CHE...", "PICTU..." beside its tick, "droppe / d"): its
//   kind and its big words, on the Desk's own tiles (the Ready card, Being checked, a dropped one, a worktree's), a
//   call band's kind, and every kind with every state a tile can say in a Ready card's strips and on its proof's
//   head: no ellipsis, nothing past its tile or under its mark, no word broken in two, no tile hidden in a strip of 3.
// Pictures in OUT: the Desk at 412 (its screens, top to bottom), answered,
// accepted, the chat, unfolded at 750 and 690; Trace at 412: its top, a
// call opened, its foot; Live screen at 412: a cmux tab's, a long
// session's at now, scrolled up, its Keys; Talk at 412 and 360: the Desk's row,
// Came out of this (its top and its end), the talk at a reply an item opened and
// at its end; at 360 the items answered and End talk asked.
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { lanAddress, phoneProxy, phoneFetch } from '../../../hub/tools/as-phone.mjs';
import { startDeskBoard, writeTraceFixture, ZONE, writeLongTranscript, PICK, ASK, LIVE_SCREEN, NEXT_STEP, BIN as DESK_BIN } from './desk-board.mjs';
import { execFileSync } from 'node:child_process';
import { landing } from '../src/landing.ts';
import { png } from '../../macos/scripts/deskchat-fixture.mjs';
import { TALK_TITLE } from '../../macos/scripts/desk-fixture.mjs';
import { talkChecks } from './desk-talk-check.mjs';
import { chatChecks } from './desk-chat-check.mjs';
import { runDir } from './run-dir.mjs';
import { worktreeWork } from '../../macos/scripts/worktree-fixture.mjs';
import { countOf, tileHtml, proofPageHtml } from '../../../hub/public/proof-view.js';
import { usageWhen } from '../../../hub/public/desk-view.js';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const REPO = path.resolve(APP, '..', '..');
const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'desk-web-check'));
// A folder of this run's own, short enough for ravenryd's socket (run-dir.mjs): two runs at once never share a board.
const WORK = runDir('rvdw-');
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

let board = null, browser = null;
const pictures = [];
try {
  board = await startDeskBoard(WORK);
  const { hub } = board;
  const base = hub.url;
  const PH = `http://${LAN}:${new URL(base).port}`;
  await fetch(base + '/api/phone/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
  await fetch(base + '/api/phone');
  const KEY = JSON.parse(fs.readFileSync(path.join(hub.home, '.ravenry', 'phone.json'), 'utf8')).key;
  const st0 = await hub.state();
  const open0 = (st0.checkpoints || []).filter((c) => c.state === 'open');
  const cpOf = (kind) => open0.find((c) => c.kind === kind);
  const gateWork = (st0.works || []).find((w) => w.gate);
  const readyWork = (st0.works || []).find((w) => w.state === 'ready');
  const row = (pid) => st0.desk.sessions.find((s) => s.project === pid);
  // With the checks a checker says only the person can prove (docs/CHECKER.md: notes-app's, desk-board.mjs proofs).
  const nHand = (st0.works || []).reduce((n, w) => n + (w.asks || []).length, 0);
  const nCalls = open0.length + (st0.works || []).filter((w) => w.gate).length + st0.desk.sessions.filter((s) => ['calls', 'draft', 'back'].includes(s.group)).length + nHand;
  const handWork = (st0.works || []).find((w) => (w.asks || []).length);
  check('proofs_written_by_checker_panes', Object.values(board.proofs.out).every((x) => /EXIT 0/.test(x)) && nHand === 1 && !!handWork, JSON.stringify(board.proofs.out));
  check('proof_refused_from_a_pane_checking_nothing', /EXIT 1/.test(board.proofs.stray) && /This pane checks no piece of work/.test(board.proofs.stray), board.proofs.stray);
  check('prove_refused_from_a_pane', board.proofs.prove.code === '403' && /Only a person can prove a check by hand/.test(board.proofs.prove.body), JSON.stringify(board.proofs.prove));
  check('board_has_every_kind_of_call', !!(cpOf('pick') && cpOf('ask') && cpOf('approve') && gateWork && readyWork && row('jump-game')?.group === 'calls' && row('site-builder')?.ask === 'dialog' && row('letter-press')?.group === 'draft' && row('reel-maker')?.group === 'back'),
    `calls ${nCalls}, works ${(st0.works || []).map((w) => `${w.project}:${w.state}`).join(' ')}`);

  fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' }, ...(process.env.RAVENRY_CHROME ? { executablePath: process.env.RAVENRY_CHROME } : {}) });
  // Every page of every view this check opens (the Desk, a call alone, a chat, a Trace, a Live screen, a proof, Talk,
  // the sheets) is watched for "[object Object]" in its words or its attributes (reported 2026-11-30: "Then you:
  // [object Object]" on a Working card), and for the pages' own guard saying a hub object reached a place for words
  // (sessions-view.js shown). Each is said on the console; `objSeen` keeps them for the check at the end.
  const objSeen = [];
  const OBJ_WATCH = () => {
    let due = 0;
    const said = new Set();
    const look = () => {
      due = 0;
      const h = document.documentElement ? document.documentElement.innerHTML : '';
      for (let i = h.indexOf('[object Object]'); i >= 0; i = h.indexOf('[object Object]', i + 1)) {
        const near = h.slice(Math.max(0, i - 140), i + 15).replace(/\s+/g, ' ');
        if (said.has(near)) continue;
        said.add(near);
        console.warn(`ravenry-check: [object Object] shown at ${location.hash || '/'}: ${near}`);
      }
    };
    new MutationObserver(() => { if (!due) due = setTimeout(look, 120); }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  };
  // The phone keeps the board's time zone (desk-board.mjs ZONE: this check's TZ when set): the board writes its times
  // in it and the pages say them back in it. Chromium takes the system's zone otherwise, never TZ.
  const ctx = async (w, h, more = {}) => {
    const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark', timezoneId: ZONE, ...more });
    // Every card full here, as these checks were written: Seen, still waiting has its own check (seen-web-check.mjs).
    await c.addInitScript(() => { try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ } });
    await c.addInitScript(OBJ_WATCH);
    c.on('console', (m) => { const x = m.text(); if (/^ravenry-check: \[object Object\]|^ravenry: an object where words go/.test(x) && !objSeen.includes(x)) objSeen.push(x); });
    return c;
  };
  // A page's words and attributes now (or one view's, `root`): none says "[object Object]".
  const noObject = (pg, root = null) => pg.evaluate((root) => { const h = (root ? document.querySelector(root) : document.documentElement).innerHTML; const i = h.indexOf('[object Object]'); return i < 0 ? null : h.slice(Math.max(0, i - 160), i + 15); }, root);
  const posts = [];
  // `ready`: what shows once the page is drawn (the Desk's cards and chips; a call alone: its card).
  const opened = async (w, h, hash = '#/desk', init = null, ready = null) => {
    const c = await ctx(w, h);
    if (init) await c.addInitScript(init);
    const p = await c.newPage();
    p.on('pageerror', (e) => check(`no_page_error_${w}`, false, e.message));
    p.on('request', (r) => { if (r.method() === 'POST' && /\/api\/(checkpoints\/answer|works\/|desk\/)/.test(r.url())) posts.push({ path: new URL(r.url()).pathname, body: r.postData() }); });
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}${hash}`);
    await p.waitForSelector(ready || '#dk .dk-card', { timeout: 20000 });
    await p.waitForFunction((one) => (one || document.querySelector('#dk .dk-sum')) && !/pdesk\./.test(document.querySelector('#dk').innerText), !!ready, { timeout: 10000 });
    await sleep(300);
    return { c, p };
  };
  const shot = async (p, name, { full = false } = {}) => {
    await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; });
    await sleep(200);
    const f = path.join(OUT, name + '.png');
    await p.screenshot({ path: f, fullPage: full });
    pictures.push(f);
  };
  // A chat at its end: the gap from its newest message to the box, where they sit, and the box's ring and outline.
  const chatFoot = async (pg) => { await pg.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await sleep(300); return pg.evaluate(() => {
    const kids = [...document.getElementById('dk-ch').children].filter((e) => e.getBoundingClientRect().height > 0);
    const last = kids[kids.length - 1].getBoundingClientRect(), box = document.querySelector('#dk-ch-foot .dk-say'), b = box.getBoundingClientRect();
    const top = document.getElementById('pbar').getBoundingClientRect().bottom, nav = document.getElementById('bnav').getBoundingClientRect().top;
    const f = document.getElementById('dk-ch-foot').getBoundingClientRect();
    return { gap: Math.round(b.top - last.bottom), lastBottom: Math.round(last.bottom), footTop: Math.round(f.top), footBottom: Math.round(f.bottom), barBottom: Math.round(top), nav: Math.round(nav), ring: getComputedStyle(box).boxShadow, outline: getComputedStyle(box.querySelector('textarea')).outlineStyle };
  }); };
  // The room a page leaves under its last words (app.css --dk-end, 32 px as the eye sees it), give or take 6.
  const END_GAP = [26, 38];
  const endGapOk = (g) => g >= END_GAP[0] && g <= END_GAP[1];
  // A box with a button, its centres (CSS px, unrounded): the box's, its words' (an input: its middle; a textarea: its
  // last line's), each button's, and the box's room above and under it in its row (`row`, when it has one).
  const centres = (pg, s) => pg.evaluate((s) => {
    const box = document.querySelector(s.box), f = document.querySelector(s.field), row = s.row ? document.querySelector(s.row) : null;
    if (!box || !f) return null;
    const mid = (r) => +((r.top + r.bottom) / 2).toFixed(2);
    const b = box.getBoundingClientRect(), r = f.getBoundingClientRect(), cs = getComputedStyle(f);
    const words = f.tagName === 'TEXTAREA' ? +(r.bottom - parseFloat(cs.paddingBottom) - parseFloat(cs.lineHeight) / 2).toFixed(2) : mid(r);
    const btns = s.btns.map((x) => document.querySelector(x)).filter(Boolean).map((e) => { const x = e.getBoundingClientRect(); return { cy: mid(x), h: +x.height.toFixed(2) }; });
    const w = row ? row.getBoundingClientRect() : null;
    return { boxCy: mid(b), boxH: +b.height.toFixed(2), wordsCy: words, lines: f.tagName === 'TEXTAREA' ? Math.round((f.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) / parseFloat(cs.lineHeight)) : 1, btns, n: s.btns.length, above: w ? +(b.top - w.top).toFixed(2) : 0, under: w ? +(w.bottom - b.bottom).toFixed(2) : 0 };
  }, s);
  // One centre at one line: its words and every button within 1 px of the box's middle, the box in the middle of its
  // row; `tall`: the box as tall as its button. Grown: every button within 1 px of its last line.
  const oneCentre = (m, tall = false) => !!m && m.btns.length === m.n && Math.abs(m.wordsCy - m.boxCy) <= 1 && m.btns.every((x) => Math.abs(x.cy - m.boxCy) <= 1) && Math.abs(m.above - m.under) <= 1 && (!tall || m.btns.every((x) => Math.abs(x.h - m.boxH) <= 1));
  const lastLineLevel = (m) => !!m && m.btns.length === m.n && m.lines >= 2 && m.btns.every((x) => Math.abs(x.cy - m.wordsCy) <= 1);
  const LIGHT = () => { try { localStorage.setItem('mc.theme', '"light"'); } catch { /* none */ } };
  const chatFootOk = (m) => endGapOk(m.gap) && m.lastBottom <= m.footTop && m.lastBottom > m.barBottom && m.footBottom <= m.nav && m.ring === 'none' && m.outline === 'none';
  // A Trace's or a Live screen's end as the eye sees it: from the bottom of its last words (a Range on its last text, not
  // a line's box or a link's row) to the next line under them (the foot's or the bottom bar's separator, 1 px over it);
  // nothing of it under that line, the foot on the bottom bar.
  const endGap = async (pg, body, under) => { await pg.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); }); await sleep(300); return pg.evaluate(({ body, under }) => {
    const w = document.createTreeWalker(document.querySelector(body), NodeFilter.SHOW_TEXT);
    let t = null;
    while (w.nextNode()) if (w.currentNode.textContent.trim() && w.currentNode.parentElement.getClientRects().length) t = w.currentNode;
    const r = document.createRange();
    r.selectNodeContents(t);
    const words = Math.max(...[...r.getClientRects()].map((x) => x.bottom));
    const edge = document.querySelector(under).getBoundingClientRect().top - 1, nav = document.getElementById('bnav').getBoundingClientRect().top;
    return { gap: Math.round((edge - words) * 10) / 10, words: Math.round(words), edge: Math.round(edge), nav: Math.round(nav), footOnBar: under === '#bnav' ? 0 : Math.round(nav - document.querySelector(under).getBoundingClientRect().bottom), more: Math.round(document.documentElement.scrollHeight - innerHeight - window.scrollY), what: t.textContent.trim().slice(0, 40) };
  }, { body, under }); };
  const endGapAt = (m) => endGapOk(m.gap) && m.words <= m.edge && Math.abs(m.footOnBar) <= 1 && m.more <= 1;
  // Nothing cut: no sideways scroll, every card, line and button inside the screen, no button's words past it.
  const fit = (p) => p.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const bad = [];
    for (const el of document.querySelectorAll('#dk .dk-card, #dk .dk-acc, #dk .dk-mv, #dk .dk-sent, #dk .dk-chip, #dk button, #dk .dk-say, #bnav .pn-d, #pbar > *')) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      // The strip of projects scrolls sideways in its own row (docs/NAVIGATION.md): its chips past the screen are its own.
      if (el.closest('.dk-pjs')) continue;
      if (r.left < -0.5 || r.right > W + 0.5) bad.push(`${el.className || el.tagName} ${Math.round(r.left)}..${Math.round(r.right)}`);
      if ((el.tagName === 'BUTTON' || el.classList.contains('dk-chip')) && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible') bad.push(`words past ${el.className}: ${el.innerText.slice(0, 40)}`);
    }
    for (const el of document.querySelectorAll('#dk .dk-q, #dk .dk-proj, #dk .dk-ttl, #dk .dk-opt, #dk .l1, #dk .l2, #dk .l3')) if (el.scrollWidth > el.clientWidth + 1) bad.push(`overflow ${el.className}: ${el.innerText.slice(0, 40)}`);
    return { scroll: document.documentElement.scrollWidth, W, bad };
  });
  // A proof tile's words whole (reported at 412 and 360: "NOT CHE...", "PICTU..." beside its tick, "droppe / d"): every
  // tile's kind and its big words, a proof's state chip and kind (its head on the full screen), a call band's kind;
  // none cut (no ellipsis, nothing past its box or its tile), none under the tile's mark, no word broken in two (each
  // letter of a word on its word's line), and with three tiles or fewer none hidden in its strip.
  // `put`: the sweep's tiles or heads (SWEEP) put in first, in the same turn as they are read: the Desk drawn again
  // between the two (any hub state, a time ticking) takes them out with the rest of its words.
  const tileWords = (pg, put = null) => pg.evaluate((put) => {
    if (put && document.querySelectorAll(put.has).length < put.count) {
      const at = put.at.map((x) => document.querySelector(x)).find(Boolean);
      if (at) at.insertAdjacentHTML('afterend', put.html);
    }
    if (put && put.scroll) { const e = document.querySelector(put.scroll); if (e) e.scrollIntoView({ block: 'start' }); }
    const bad = [];
    let n = 0;
    const said = (el) => `${el.className} "${el.textContent.trim()}"`;
    const broken = (el) => {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const tn = w.currentNode, s = tn.textContent;
        let top = null;
        for (let i = 0; i < s.length; i++) {
          if (/\s/.test(s[i])) { top = null; continue; }
          const r = document.createRange(); r.setStart(tn, i); r.setEnd(tn, i + 1);
          const b = r.getClientRects()[0];
          if (!b) continue;
          if (top != null && Math.abs(b.top - top) > 2) return true;
          top = b.top;
        }
      }
      return false;
    };
    const words = (el) => { const r = document.createRange(); r.selectNodeContents(el); return [...r.getClientRects()].filter((x) => x.width > 0); };
    for (const el of document.querySelectorAll('.pf-tile .pf-k, .pf-tile .pf-big, .pf-st .pf-chip, .pf-st .pf-k, [data-dk-card] > .i-lead .kd')) {
      if (!el.textContent.trim() || !el.getClientRects().length) continue;
      if (el.matches('.pf-big') && el.querySelector('.ar')) continue; // tests, "3 -> 0": numbers, not words
      n++;
      const cs = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible') bad.push(`cut ${said(el)} ${el.scrollWidth}/${el.clientWidth}${cs.textOverflow === 'ellipsis' ? ' with an ellipsis' : ''}`);
      if (broken(el)) bad.push(`broken mid-word ${said(el)}`);
      const box = (el.closest('.pf-tile') || el.closest('.pf-st') || el.closest('.i-lead')).getBoundingClientRect();
      const tile = el.closest('.pf-tile');
      const mk = tile && tile.querySelector('.pf-mk');
      const m = mk && mk.getBoundingClientRect();
      for (const x of words(el)) {
        if (x.left < box.left - 0.5 || x.right > box.right + 0.5) { bad.push(`past its ${tile ? 'tile' : 'row'} ${said(el)}`); break; }
        if (m && el.matches('.pf-k') && x.right > m.left + 0.5 && x.top < m.bottom && x.bottom > m.top) { bad.push(`under its mark ${said(el)}`); break; }
      }
    }
    for (const st of document.querySelectorAll('.pf-tiles')) {
      const ts = st.querySelectorAll(':scope > .pf-tile');
      if (!ts.length || ts.length > 3 || !st.getClientRects().length) continue;
      const r = st.getBoundingClientRect();
      for (const t of ts) { const b = t.getBoundingClientRect(); if (b.left < r.left - 0.5 || b.right > r.right + 0.5) bad.push(`tile hidden in its strip "${t.querySelector('.pf-k').textContent}" ${Math.round(b.left)}..${Math.round(b.right)} of ${Math.round(r.left)}..${Math.round(r.right)}`); }
    }
    return { n, tiles: document.querySelectorAll('.pf-tile').length, bad };
  }, put);
  const wordsOk = (x) => x.n > 0 && !x.bad.length;
  // Every kind a tile can say with every state it can say (proof-view.js proofLook: proven, failed, unproven, needs you,
  // older commit, not right, not a failure, taking it, dropped; by you, a number, a flow's steps; and with no record,
  // ticked and no proof), three a strip
  // as the Ready card draws them; and each one's head as its proof full screen draws it.
  const SWEEP = (() => {
    const text = 'The hull tilts with the slope and keeps level';
    const cs = [];
    for (const kind of ['picture', 'flow', 'test', 'number', 'hand']) {
      for (const state of ['proven', 'failed', 'unproven', 'hand', 'stale']) cs.push({ key: `${kind}-${state}`, text, proof: { kind, state } });
      cs.push({ key: `${kind}-notright`, text, proof: { kind, state: 'failed', person: { verdict: 'failed' } } });
      cs.push({ key: `${kind}-notreal`, text, proof: { kind, state: 'proven', person: { verdict: 'proven', override: true } } });
      cs.push({ key: `${kind}-checking`, text, checking: true, proof: { kind, state: 'proven' } });
      cs.push({ key: `${kind}-dropped`, text, state: 'dropped', proof: { kind, state: 'failed' } });
    }
    // What a record shows in place of its state word: by you, a number, a flow's steps.
    cs.push({ key: 'hand-byyou', text, proof: { kind: 'hand', state: 'proven', person: { verdict: 'proven' } } }, { key: 'number-value', text, proof: { kind: 'number', state: 'proven', number: { value: 9.4, unit: 's', limit: 12, op: '<=' } } },
      { key: 'flow-steps', text, proof: { kind: 'flow', state: 'proven', flow: { steps: [{ ok: true }, { ok: true }, { ok: true }] } } }, { key: 'flow-step', text, proof: { kind: 'flow', state: 'failed', flow: { failedAt: 2, steps: [{ ok: true }, { ok: false }] } } });
    cs.push({ key: 'none-claimed', text, state: 'proven' }, { key: 'none-none', text }, { key: 'none-dropped', text, state: 'dropped' }, { key: 'none-checking', text, checking: true });
    const w = { id: 'sweep', checks: cs };
    const tiles = cs.map((c, i) => tileHtml(w, c, i, { t: T }));
    const strips = [];
    for (let i = 0; i < tiles.length; i += 3) strips.push(`<div class="pf-tw"><div class="pf-tiles" role="list">${tiles.slice(i, i + 3).join('')}</div></div>`);
    const heads = cs.map((c, i) => (proofPageHtml(w, i, { t: T }).match(/<div class="pf-st [^]*?<\/div>/) || [''])[0]);
    return { n: cs.length, strips: `<div class="sweep" style="display:flex;flex-direction:column;gap:10px">${strips.join('')}</div>`, heads: heads.join('') };
  })();

  // ---------------------------------------------------------------- 412 x 915, the cover screen
  const { c: c412, p } = await opened(412, 915);
  const bar = await p.evaluate(() => [...document.querySelectorAll('#bnav .pn-d')].map((d) => ({ k: d.dataset.pnav, on: d.classList.contains('on'), badge: (d.querySelector('.pn-badge') || {}).textContent || '', you: !!d.querySelector('.pn-badge.you'), label: d.innerText.trim() })));
  check('desk_first_with_its_badge', bar[0] && bar[0].k === 'desk' && bar[0].on && bar[0].you && bar[0].badge === String(nCalls) && bar[0].label.endsWith('Desk'), JSON.stringify(bar[0]));
  check('bar_keeps_the_rest', bar.map((b) => b.k).join(',') === 'desk,talk,ideas,more' && !bar[1].badge, bar.map((b) => `${b.k}:${b.badge}`).join(' '));
  const chips = await p.evaluate(() => [...document.querySelectorAll('#dk .dk-chip:not(.nt-up)')].map((c) => c.innerText.trim()));
  // A worker listed inside its piece of work (`inWork`) is its piece of work's row, never counted again.
  // A plan its session drives with another (`drivenBy`) is a line inside that session's row, never a row (mergeDriven).
  const insideRow = (w) => !!w.drivenBy && (w.drivenBy.work ? st0.works.some((h) => h.id === w.drivenBy.work && h.state === 'moving' && !h.drivenBy) : st0.desk.sessions.some((s) => s.key === w.drivenBy.key && s.group === 'moving' && !s.inWork));
  const nMoving = st0.works.filter((w) => w.state === 'moving' && !insideRow(w)).length + st0.desk.sessions.filter((s) => s.group === 'moving' && !s.inWork).length;
  check('chips_say_the_counts', JSON.stringify(chips) === JSON.stringify([T('desk.nCalls', { n: nCalls }), T('pdesk.toAccept', { n: 1 }), T('pdesk.moving', { n: nMoving }), T('pdesk.waits', { n: st0.desk.waits.length })]), JSON.stringify(chips));
  // A piece of work made in a talk that nobody started (desk-fixture.mjs TALK_TITLE): the hub says unstarted, and the
  // phone never draws it under Working nor counts it there (2026-12-07: "Is it normal an Idea appears as Working?").
  const unst = st0.works.find((w) => w.title === TALK_TITLE);
  const mvSeen = await p.evaluate((title) => ({ head: ((document.getElementById('dk-moving') || {}).innerText || '').replace(/\s+/g, ' ').trim(), rows: [...document.querySelectorAll('#dk .dk-mv, #dk .dk-mvw')].filter((e) => e.innerText.includes(title)).length, anywhere: document.getElementById('dk').innerText.includes(title) }), TALK_TITLE);
  check('unstarted_work_not_working', !!unst && unst.state === 'unstarted' && !mvSeen.rows && !mvSeen.anywhere && mvSeen.head === `${T('desk.moving')} · ${nMoving}`
    && !st0.works.some((w) => w.id === unst.id && w.state === 'moving'), JSON.stringify({ state: unst && unst.state, ...mvSeen, nMoving }));
  // ---------------------------------------------------------------- one session, one row (2026-12-17)
  // "Side Out Roblox appears twice": notes-app's second plan has no session of its own; the hub says its project's
  // live session drives it (drivenBy, inside "Sync settings across devices"), and Working draws it as a line inside
  // that row: notes-app once in Working, its second plan's title and what it waits on under the first's, a tap on that
  // line opening its project's page.
  {
    const sync = st0.works.find((w) => w.title === 'Sync settings across devices'), scr = st0.works.find((w) => w.title === 'Settings screen on the phone');
    const seen = await p.evaluate((id) => {
      const list = document.getElementById('dk-moving').closest('.dk-sec').querySelector('.dk-list');
      const rows = [...list.children].filter((e) => /notes-app/.test((e.querySelector('.dk-mv .p') || {}).innerText || ''));
      const al = list.querySelector(`.dk-al[data-dk-work="${id}"]`);
      const host = al && al.closest('.dk-mvw');
      const r = al && al.getBoundingClientRect(), hr = host && host.querySelector('.dk-mv .l2').getBoundingClientRect();
      return { rows: rows.length, ownRow: [...list.querySelectorAll('.dk-mv .l2')].some((e) => e.innerText.trim() === 'Settings screen on the phone'), host: host ? host.querySelector('.dk-mv .l2').innerText.trim() : null, words: al ? al.innerText.replace(/\s+/g, ' ').trim() : null, under: !!(r && hr && r.top >= hr.bottom - 1 && r.left >= hr.left - 1), w: r ? Math.round(r.width) : 0, vw: innerWidth };
    }, scr && scr.id);
    check('driven_plan_inside_its_session_row', !!sync && !!scr && !!scr.drivenBy && scr.drivenBy.work === sync.id && seen.rows === 1 && !seen.ownRow && seen.host === sync.title && seen.under
      && seen.words === `Settings screen on the phone · ${T('desk.waitsOn', { title: sync.title })}`, JSON.stringify({ drivenBy: scr && scr.drivenBy, ...seen }));
    const el = p.locator(`#dk .dk-al[data-dk-work="${scr && scr.id}"]`).locator('xpath=ancestor::div[contains(@class,"dk-mvw")][1]');
    if (await el.count()) { await el.scrollIntoViewIfNeeded(); await sleep(250); const f = path.join(OUT, 'working-one-row-two-plans.png'); await el.screenshot({ path: f }); pictures.push(f); }
    // A tap on that line: its project's page, as its own row with no session opened it.
    const { c: ca, p: pa } = await opened(412, 915);
    const sel = `#dk .dk-al[data-dk-work="${scr && scr.id}"]`;
    let went = null;
    if (await pa.locator(sel).count()) {
      await pa.locator(sel).scrollIntoViewIfNeeded();
      await pa.tap(sel);
      for (let i = 0; i < 40 && !went; i++) { const h = await pa.evaluate(() => decodeURIComponent(location.hash)); if (h.includes('desk/project/notes-app')) went = h; else await sleep(100); }
    }
    check('driven_plan_line_opens_its_project', !!went, went || 'no project page');
    await ca.close();
  }
  const order = await p.evaluate(() => [...document.querySelectorAll('#dk [data-dk-card]')].map((e) => e.dataset.dkCard));
  check('every_call_has_its_card', order.length === nCalls && order.includes(`cp:${cpOf('pick').id}`) && order.includes(`gate:${gateWork.id}`) && order.includes(`s:${row('reel-maker').key}`), order.join(' '));
  // ---------------------------------------------------------------- a working session's next step
  // chord-lab said what the person does next (`ravenry next`, desk-board.mjs NEXT_STEP; the hub's row carries it as
  // { text, at }): its Working card says "Then you: " and those words (reported: "Then you: [object Object]"), and
  // nothing on the Desk, its chat or its Trace says "[object Object]".
  {
    const cl = row('chord-lab');
    check('next_step_on_its_row', !!cl && cl.group === 'moving' && !!cl.next && cl.next.text === NEXT_STEP && !!Date.parse(cl.next.at), JSON.stringify(cl && { group: cl.group, next: cl.next }));
    const youLine = await p.evaluate((k) => { const e = document.querySelector(`#dk .dk-mv[data-dk-key="${k}"] .l3.you`); return e ? e.innerText.trim() : null; }, `s:${cl.key}`);
    check('working_card_then_you_its_words', youLine === T('desk.thenYou', { next: NEXT_STEP }), youLine);
    const onDesk = await noObject(p);
    check('desk_says_no_object_object', !onDesk, onDesk);
    const { c: cn, p: pn } = await opened(412, 915);
    await pn.evaluate((k) => document.querySelector(`#dk .dk-mv[data-dk-key="${k}"]`).scrollIntoView({ block: 'center' }), `s:${cl.key}`);
    await sleep(200);
    await pn.tap(`#dk .dk-mv[data-dk-key="s:${cl.key}"] .l2`);
    const chatUp = await until(() => pn.evaluate(() => !document.getElementById('dk-chat').hidden && document.querySelectorAll('#dk-ch .ch-it, #dk-ch .ch-me').length > 0), 10000);
    const inChat = await noObject(pn, '#dk-chat');
    check('working_chat_says_no_object_object', !!chatUp && !inChat, inChat || `chat open ${!!chatUp}`);
    await pn.evaluate((k) => { location.hash = `#/desk/trace/${encodeURIComponent(k)}`; }, cl.key);
    const trUp = await until(() => pn.evaluate(() => !document.getElementById('dk-tr').hidden && document.querySelectorAll('#dk-tr .tr-c').length > 0), 10000);
    const inTrace = await noObject(pn, '#dk-tr');
    check('working_trace_says_no_object_object', !!trUp && !inTrace, inTrace || `trace open ${!!trUp}`);
    await cn.close();
  }
  // ---------------------------------------------------------------- the cards (the cards picture I, the reply box D)
  // Each call leads with its band: its kind in orange, its piece of work's progress (or "No piece of work"), how long
  // it waited ("new" under a minute), and the plan's steps as a bar, green done, orange the current one.
  {
    const workOf = (id) => (st0.works || []).find((w) => w.id === id) || null;
    const progOf = (w, alone) => (w && w.plan && w.plan.total ? [T('pdesk.stepOf', { n: w.plan.current || 0, of: w.plan.total }), w.total ? countOf(w, T).words : ''].filter(Boolean).join(' · ') : alone ? T('pdesk.noWork') : '');
    const barOf = (w) => (w && w.plan && w.plan.total ? Array.from({ length: w.plan.total }, (_, k) => (k + 1 < w.plan.current ? 'd' : k + 1 === w.plan.current ? 'c' : '-')).join('') : '');
    const rowWant = (name, kind) => { const r = row(name); const w = workOf(r.work); return [`s:${r.key}`, kind, progOf(w, !r.work), barOf(w)]; };
    const cpWant = (kind, words) => { const cp = cpOf(kind); const w = workOf(cp.workId); return [`cp:${cp.id}`, words, progOf(w, !w), barOf(w)]; };
    const want = [
      cpWant('pick', T('pdesk.kindPick')), cpWant('ask', T('pdesk.kindQuestion')), cpWant('approve', T('pdesk.kindApprove')),
      [`gate:${gateWork.id}`, T('pdesk.kindGate'), progOf(gateWork, false), barOf(gateWork)],
      rowWant('jump-game', T('pdesk.kindQuestion')), rowWant('site-builder', T('pdesk.kindDialog')), rowWant('letter-press', T('pdesk.kindDraft')), rowWant('reel-maker', T('desk.backToYou')),
      // A check only the person can prove (the checker's by-hand ask): its own call, the same band.
      ...(st0.works || []).flatMap((w) => (w.asks || []).map((a) => { const cs = (w.checks || []).filter((c) => c.frozen !== false); const i = cs.findIndex((c) => c.key === a.check); return i < 0 ? null : [`hand:${w.id}:${i}`, T('pdesk.kindHand'), progOf(w, false), barOf(w)]; }).filter(Boolean)),
    ];
    const leads = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#dk [data-dk-card]')].map((e) => {
      const l = e.querySelector(':scope > .i-lead');
      const q = (x) => (l && l.querySelector(x) ? l.querySelector(x).innerText.trim() : '');
      const col = (x) => (l && l.querySelector(x) ? getComputedStyle(l.querySelector(x)).backgroundColor : null);
      return [e.dataset.dkCard, l ? { first: e.firstElementChild === l, kd: q('.kd'), mark: !!l.querySelector('.kd svg'), kdColor: getComputedStyle(l.querySelector('.kd')).color, pg: q('.i-pg'), w: q('.w'), old: !!l.querySelector('.w.old'), bar: [...l.querySelectorAll('.i-bar i')].map((i) => i.className || '-').join(''), done: col('.i-bar i.d'), cur: col('.i-bar i.c') } : null];
    })));
    const bad = [];
    for (const [key, kd, pg, bar] of want) {
      const g = leads[key];
      if (!g || !g.first || g.kd !== kd || !g.mark || g.kdColor !== 'rgb(255, 159, 10)' || g.pg !== pg || g.bar !== bar || (bar && (g.done !== 'rgb(48, 209, 88)' || g.cur !== 'rgb(255, 159, 10)'))) bad.push({ key, want: { kd, pg, bar }, got: g });
    }
    const words = Object.values(leads).map((g) => g && g.w);
    const waitOk = Object.values(leads).every((g) => g && /^(new|waiting \d+ (min|h|days?))$/.test(g.w) && g.old === g.w.startsWith('waiting'));
    check('lead_band_words_and_step_bar', !bad.length && want.length === nCalls && waitOk && words.includes(T('pdesk.isNew')) && (leads[`s:${row('letter-press').key}`] || {}).old && want.some((x) => x[3].includes('d') && x[3].includes('c')), JSON.stringify({ bad, words }));
    // The answers as big keyed rows (a letter, or a mark), a chevron; Approve and Send blue, Deny and Clear quiet.
    const rowsOf = (key) => p.evaluate((k) => [...document.querySelectorAll(`[data-dk-card="${k}"] .i-row`)].map((b) => ({ key: b.querySelector('.k').innerText.trim(), mark: !!b.querySelector('.k svg'), t: b.querySelector('.t').childNodes[0].textContent.trim(), small: b.querySelector('.t small') ? b.querySelector('.t small').innerText.trim() : '', chev: !!b.querySelector('.c svg'), h: Math.round(b.getBoundingClientRect().height), pri: b.classList.contains('pri'), no: b.classList.contains('no'), bg: getComputedStyle(b).backgroundColor, dk: b.dataset.dk || '', inPick: !!b.closest('.i-pick') })), key);
    const askRows = await rowsOf(`cp:${cpOf('ask').id}`);
    const gateRows = await rowsOf(`gate:${gateWork.id}`);
    const apRows = await rowsOf(`cp:${cpOf('approve').id}`);
    const drRows = await rowsOf(`s:${row('letter-press').key}`);
    const keyed = (rs, labels, dk) => rs.length === labels.length && rs.every((r, k) => r.key === String.fromCharCode(65 + k) && r.t === labels[k] && r.chev && r.h >= 58 && r.dk === dk && !r.pri && !r.no);
    const blueQuiet = (rs, a, b) => rs.length === 2 && rs[0].dk === a && rs[0].pri && rs[0].mark && rs[0].bg === 'rgb(10, 132, 255)' && rs[1].dk === b && rs[1].no && rs[1].mark && rs[1].bg !== rs[0].bg && rs.every((r) => r.chev && r.h >= 58);
    check('answers_are_keyed_rows', keyed(askRows, ASK.options, 'choice') && keyed(gateRows, gateWork.gate.choices, 'gate') && blueQuiet(apRows, 'approve', 'deny') && blueQuiet(drRows, 'draft-send', 'draft-clear'), JSON.stringify({ askRows, gateRows, apRows, drRows }));
    // A pick: each picture beside its row (letter, name, what it does); the picture compares, the row picks.
    const pkRows = await rowsOf(`cp:${cpOf('pick').id}`);
    const pkGeo = await p.evaluate((k) => [...document.querySelectorAll(`[data-dk-card="${k}"] .i-pick`)].map((e) => { const a = e.querySelector('.dk-pic').getBoundingClientRect(), b = e.querySelector('.i-row').getBoundingClientRect(), im = e.querySelector('.dk-pic img'); return { picRight: Math.round(a.right), rowLeft: Math.round(b.left), top: Math.round(a.top - b.top), h: Math.round(a.height - b.height), w: Math.round(a.width), n: e.querySelector('.dk-pic').dataset.n, img: im.complete && im.naturalWidth > 0 }; }), `cp:${cpOf('pick').id}`);
    // The recommended mark (picture B): the recommended row's letter on a blue tile, ringed, the others orange; a line
    // under the question with its letter, "Recommended: <option>." and why.
    const recOf = (key) => p.evaluate((k) => {
      const c = document.querySelector(`[data-dk-card="${k}"]`);
      const l = c && c.querySelector('.rline');
      const q = c && c.querySelector('.dk-q');
      return { tiles: [...c.querySelectorAll('.i-row .k')].map((x) => ({ rk: x.classList.contains('rk'), bg: getComputedStyle(x).backgroundColor, ring: getComputedStyle(x).boxShadow })), line: l ? l.innerText.replace(/\s+/g, ' ').trim() : null, mk: l ? getComputedStyle(l.querySelector('.mk')).backgroundColor : null, bold: l && l.querySelector('b') ? l.querySelector('b').innerText : null, under: !!(l && q && (q.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING) && l.getBoundingClientRect().top >= q.getBoundingClientRect().bottom - 1) };
    }, key);
    const recAsk = await recOf(`cp:${cpOf('ask').id}`);
    const recPick = await recOf(`cp:${cpOf('pick').id}`);
    const blueAt = (r, k) => r.tiles.length > k && r.tiles.every((x, i) => x.rk === (i === k)) && r.tiles[k].bg === 'rgb(10, 132, 255)' && /rgba\(10, 132, 255, 0\.22\)/.test(r.tiles[k].ring) && r.tiles.filter((x, i) => i !== k).every((x) => x.bg !== 'rgb(10, 132, 255)');
    check('recommended_mark_ask_and_pick', blueAt(recAsk, 1) && recAsk.under && recAsk.mk === 'rgb(10, 132, 255)' && recAsk.line === `B Recommended: on the first frost-free day. ${ASK.because}.` && recAsk.bold === 'Recommended: on the first frost-free day.'
      && blueAt(recPick, 1) && recPick.under && recPick.line === `B Recommended: Gentle. ${PICK.because}.`, JSON.stringify({ recAsk, recPick }));
    for (const [k, name] of [[`cp:${cpOf('ask').id}`, 'rec-412-ask'], [`cp:${cpOf('pick').id}`, 'rec-412-pick']]) {
      const el = await p.$(`[data-dk-card="${k}"]`);
      if (el) { await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; }); await el.scrollIntoViewIfNeeded(); await sleep(250); const f = path.join(OUT, `${name}.png`); await el.screenshot({ path: f }); pictures.push(f); }
    }
    check('pick_rows_picture_beside_its_words', pkRows.length === PICK.labels.length && pkRows.every((r, k) => r.inPick && r.dk === 'pick' && r.key === String.fromCharCode(65 + k) && r.t === PICK.labels[k] && r.small === PICK.says[k] && !r.chev) && pkGeo.length === PICK.labels.length && pkGeo.every((g, k) => g.picRight <= g.rowLeft + 1 && Math.abs(g.top) <= 1 && Math.abs(g.h) <= 1 && g.w >= 100 && g.n === String(k) && g.img), JSON.stringify({ pkRows, pkGeo }));
  }
  // The band's words, nothing cut (reported at 412: "tep 3 of 4 · 1 of 2 prove", cut at both ends): the kind and the
  // wait whole, the progress from its first letter, its parts each whole: a part with no room goes out of sight whole.
  const bandCut = (pg) => pg.evaluate(() => [...document.querySelectorAll('#dk [data-dk-card] > .i-lead')].map((l) => {
    const card = l.closest('[data-dk-card]').dataset.dkCard;
    const kd = l.querySelector('.kd'), g = l.querySelector('.i-pg'), w = l.querySelector('.w');
    const r = (e) => e.getBoundingClientRect();
    const whole = (e) => !e || e.scrollWidth <= e.clientWidth + 1;
    const out = { card, kd: kd.innerText.trim(), pg: g ? g.innerText.trim() : '', w: w ? w.innerText.trim() : '' };
    const bad = [];
    if (!whole(kd)) bad.push('kind cut');
    if (w && !whole(w)) bad.push('wait cut');
    if (r(kd).right > r(l).right || (w && (r(w).right > r(l).right - 13 || r(w).left < r(kd).right))) bad.push('outside the band');
    if (g && g.textContent) {
      const range = document.createRange(); range.selectNodeContents(g);
      const rs = [...range.getClientRects()];
      const first = rs.length ? rs[0].left : r(g).left;
      if (first < r(g).left - 0.5 || g.scrollLeft !== 0) bad.push('progress cut at its start');
      if (r(g).left < r(kd).right || (w && r(g).right > r(w).left)) bad.push('progress over its neighbours');
      // Each part whole or out of sight (wrapped under the band's one line), never cut inside ("0 o...").
      for (const s of g.children) { const sr = r(s); if (sr.top < r(g).bottom - 0.5 && sr.right > r(g).right + 0.5) bad.push(`part cut inside: ${s.textContent}`); }
      out.cut = [...g.children].some((s) => r(s).top >= r(g).bottom - 0.5);
    }
    out.bad = bad;
    return out;
  }));
  {
    const b412 = await bandCut(p);
    const full = b412.filter((x) => x.pg.includes('·') && x.w);
    check('band_not_clipped_at_412', full.length > 0 && b412.every((x) => !x.bad.length), JSON.stringify(b412.filter((x) => x.bad.length || x.pg.includes('·'))));
    const { c, p: p360 } = await opened(360, 800, '#/desk');
    await sleep(500);
    const b360 = await bandCut(p360);
    check('band_not_clipped_at_360', b360.filter((x) => x.pg.includes('·') && x.w).length > 0 && b360.every((x) => !x.bad.length), JSON.stringify(b360.filter((x) => x.bad.length || x.pg.includes('·'))));
    await shot(p360, 'desk-360-1');
    await c.close();
  }
  // The proof tiles' words whole at 412 and 360: the Desk's own (the Ready card's tiles, the call bands), then every
  // kind with every state in a Ready card's strips, and every proof's head on the full screen.
  for (const [W, H] of [[412, 915], [360, 800]]) {
    const { c, p: pg } = await opened(W, H, '#/desk');
    const own = await tileWords(pg);
    check(`tiles_words_whole_on_the_desk_at_${W}`, wordsOk(own) && own.tiles > 0, JSON.stringify(own));
    const card = `#dk article.dk-acc[data-dk-work="${readyWork.id}"]`;
    const strips = { at: [`${card} .pf-tw`, `${card} .pf-tiles`], has: `${card} .sweep`, count: 1, html: SWEEP.strips, scroll: `${card} .sweep` };
    const all = await tileWords(pg, strips);
    check(`tiles_every_kind_and_state_whole_at_${W}`, wordsOk(all) && all.tiles >= SWEEP.n, JSON.stringify({ tiles: all.tiles, words: all.n, bad: all.bad }));
    await tileWords(pg, strips);
    await shot(pg, `tiles-${W}-every-kind`);
    await pg.evaluate((card) => window.scrollTo(0, document.querySelector(card).getBoundingClientRect().top + window.scrollY + document.querySelector(card).offsetHeight - innerHeight + 90), card);
    await shot(pg, `tiles-${W}-every-kind-end`);
    await pg.evaluate((h) => { location.hash = h; }, `#/desk/proof/${encodeURIComponent(readyWork.id)}/0`);
    const head = await until(() => pg.evaluate(() => !!document.querySelector('#dk-pf:not([hidden]) .pf-page .pf-st')), 8000);
    const heads = await tileWords(pg, { at: ['#dk-pf .pf-page .pf-st'], has: '#dk-pf .pf-page .pf-st', count: SWEEP.n + 1, html: SWEEP.heads });
    check(`proof_heads_every_kind_and_state_whole_at_${W}`, !!head && wordsOk(heads) && heads.n >= SWEEP.n * 2, JSON.stringify({ words: heads.n, bad: heads.bad }));
    await shot(pg, `tiles-${W}-proof-heads`);
    await c.close();
  }
  const f412 = await fit(p);
  check('nothing_cut_at_412', f412.scroll <= f412.W && !f412.bad.length, JSON.stringify(f412));
  // The plan usage line under the chips (the plan usage picture A), from the hub's readings (desk-board.mjs: a stand-in
  // for Claude Code's get_usage, a Codex rollout): each assistant's windows short, a tap opens its sheet.
  {
    await p.evaluate(() => window.scrollTo(0, 0));
    // Both assistants' readings: the hub reads each on its own (the Claude stand-in a process it runs, slower under a
    // loaded machine), the line drawn with the first one in until the second comes.
    const ul = await until(() => p.evaluate(() => {
      const u = document.querySelector('#dk .dk-usage');
      const sum = document.querySelector('#dk .dk-sum');
      if (!u || u.classList.contains('none') || u.querySelectorAll('.ur').length < 2) return null;
      const r = u.getBoundingClientRect(), s = sum.getBoundingClientRect();
      return { rows: [...u.querySelectorAll('.ur')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()), under: r.top >= s.bottom - 1 && (u.previousElementSibling === sum || u.previousElementSibling.classList.contains('dk-pjs')), right: Math.round(r.right), W: innerWidth, bars: [...u.querySelectorAll('.ubar i')].map((i) => i.style.width) };
    }), 20000);
    check('usage_line_under_the_chips', !!ul && ul.under && ul.right <= ul.W && ul.rows.length === 2 && ul.rows[0] === 'Claude Code 5 h 34% week 62%' && ul.rows[1] === 'Codex 30 d 2%' && ul.bars.join() === '34%,62%,6%', JSON.stringify(ul));
    const ush = async (name) => { await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; }); await sleep(200); const f = path.join(OUT, `${name}.png`); await p.screenshot({ path: f }); pictures.push(f); };
    await ush('usage-412-line');
    await p.tap('#dk .dk-usage');
    const sh = await until(() => p.evaluate(() => {
      const s = document.querySelector('#usage-sheet .bsheet');
      if (!s) return null;
      return { title: s.querySelector('.bs-title').innerText, sub: s.querySelector('.us-sub').innerText, heads: [...s.querySelectorAll('.us-hd')].map((h) => h.innerText.replace(/\s+/g, ' ').trim()), wins: [...s.querySelectorAll('.us-win')].map((w) => w.innerText.replace(/\s+/g, ' ').trim()), resets: [...s.querySelectorAll('.us-rs')].map((x) => x.innerText) };
    }), 8000);
    // Each reset in the words the page gives it for the time it is (usageWhen: a time today, the day and time this
    // week, else the date): late in the day the 5-hour window resets tomorrow, so its words are worked out from the
    // hub's reading, never assumed to be today's.
    const us = await p.evaluate(() => fetch('/api/state').then((r) => r.json()).then((j) => j.usage));
    const wantResets = ((us && us.assistants) || []).flatMap((a) => (a.windows || []).filter((w) => w.resetsAt).map((w) => (us.resets || 'resets {when}').replace('{when}', usageWhen(w.resetsAt))));
    check('usage_sheet_each_assistant', !!sh && sh.title === 'Plan usage' && sh.sub === "Each assistant's own numbers, as it last said them" && sh.heads.length === 2 && /^Claude Code Max plan read (?:[A-Z][a-z]{2} )?\d\d:\d\d$/.test(sh.heads[0]) && /^Codex Free plan read (?:[A-Z][a-z]{2} )?\d\d:\d\d, notes-app$/.test(sh.heads[1])
      && sh.wins.join('|') === '5-hour 34%|Weekly 62%|30-day 2%' && sh.resets.length === 3 && sh.resets.join('|') === wantResets.join('|'), JSON.stringify({ sh, wantResets }));
    await ush('usage-412-sheet');
    await p.tap('#usage-sheet .bs-done');
    check('usage_sheet_closes', !!(await until(() => p.evaluate(() => !document.querySelector('#usage-sheet .bsheet')), 4000)));
    // Nothing known (the same code, the hub's words for none): the gauge and "Plan usage: no number yet...".
    await p.evaluate(async () => {
      const m = await import('/desk-view.js');
      const u = document.querySelector('#dk .dk-usage');
      window.__usageWas = u.outerHTML;
      u.outerHTML = m.usageRowHtml({ title: 'Plan usage', assistants: [], tightest: null, empty: { chip: 'Plan usage', line: "Plan usage: no number yet. Ravenry reads it from Claude Code every 10 minutes.", why: '' } });
    });
    const none = await p.evaluate(() => { const u = document.querySelector('#dk .dk-usage.none'); return u ? { t: u.innerText.trim(), gauge: !!u.querySelector('svg.ug') } : null; });
    check('usage_line_no_number', !!none && none.gauge && none.t === "Plan usage: no number yet. Ravenry reads it from Claude Code every 10 minutes.", JSON.stringify(none));
    await ush('usage-412-no-number');
    await p.evaluate(() => { const u = document.querySelector('#dk .dk-usage'); if (u && window.__usageWas) u.outerHTML = window.__usageWas; });
  }
  // A section with nothing in it is not drawn, nor a count chip at 0; each appears with its first. Your calls stays,
  // "Nothing waits for you." under it when empty; every count at 0, no chip row at all. The plan usage line with a
  // model's own weekly window ("week, Fable") keeps every window whole at 412 and 360: one that does not fit goes
  // under the others. The board shaped by the page's own handler of the hub's state: "his" (nothing ready, checked or
  // sent back, the checker on, one waits), "one" (one ready, one at work, one waits), "none" (nothing at all).
  {
    const shapeInit = () => {
      const ES = window.EventSource;
      window.__shape = 'his';
      const usage = { title: 'Plan usage', sub: '', tightest: { assistant: 'claude', name: 'Claude Code', short: 'week', label: 'Weekly', percent: 84 }, assistants: [
        { id: 'claude', name: 'Claude Code', plan: 'Max plan', at: new Date().toISOString(), windows: [{ key: 'seven_day', label: 'Weekly', short: 'week', percent: 84, resetsAt: null }, { key: 'seven_day:Fable', label: 'Weekly, Fable', short: 'week, Fable', percent: 8, resetsAt: null }] },
        { id: 'codex', name: 'Codex', plan: 'Free plan', at: new Date().toISOString(), windows: [{ key: 'w43200', label: '30-day', short: '30 d', percent: 2, resetsAt: null }] }] };
      const shape = (data) => {
        const st = JSON.parse(data);
        const m = window.__shape;
        st.usage = usage;
        st.desk = st.desk || {};
        if (m === 'his') {
          st.works = (st.works || []).filter((w) => !['ready', 'accepted', 'checking', 'back'].includes(w.state));
          st.checker = { ...(st.checker || {}), on: true };
          st.desk.waits = (st.desk.waits || []).slice(0, 1);
        } else if (m === 'one') {
          const ws = st.works || [];
          const ready = ws.find((w) => w.state === 'ready'), moving = ws.find((w) => w.state === 'moving');
          st.works = [ready, moving].filter(Boolean);
          st.checker = { ...(st.checker || {}), on: false };
          st.desk.waits = (st.desk.waits || []).slice(0, 1);
          st.desk.sessions = (st.desk.sessions || []).filter((r) => r.group !== 'moving');
        } else if (m === 'rest') {
          // Every plan at work at rest instead, its session idle three hours (hub deskView `plans`).
          for (const w of st.works || []) if (w.state === 'moving') { w.working = false; w.activeAt = new Date(Date.now() - 3 * 3600000).toISOString(); st.desk.plans[w.id] = 'idle'; }
        } else if (m === 'none') {
          st.works = []; st.checkpoints = []; st.desk.waits = []; st.desk.sessions = [];
          st.checker = { ...(st.checker || {}), on: false };
        }
        return JSON.stringify(st);
      };
      window.EventSource = class extends ES {
        addEventListener(type, fn, o) {
          if (type !== 'state') return super.addEventListener(type, fn, o);
          window.__reshape = (m) => { window.__shape = m; fn({ data: shape(window.__snap) }); };
          return super.addEventListener(type, (ev) => { window.__snap = ev.data; fn({ data: shape(ev.data) }); }, o);
        }
      };
    };
    const look = (pg) => pg.evaluate(() => {
      const sum = document.querySelector('#dk .dk-sum');
      const has = (id) => !!document.getElementById(`dk-${id}`);
      return {
        chips: [...document.querySelectorAll('#dk .dk-chip:not(.nt-up)')].map((c) => c.innerText.trim()),
        sumShown: !!sum && getComputedStyle(sum).display !== 'none' && sum.getBoundingClientRect().height > 0,
        heads: { calls: has('calls'), accept: has('accept'), checking: has('checking'), back: has('back'), moving: has('moving'), waits: has('waits') },
        acceptHead: (document.getElementById('dk-accept') || {}).innerText || '',
        empties: [...document.querySelectorAll('#dk .dk-empty')].map((e) => e.innerText.trim()),
        zeroHeads: [...document.querySelectorAll('#dk .dk-h, #dk .dk-sub')].map((h) => h.innerText.replace(/\s+/g, ' ').trim()).filter((x) => /· 0$/.test(x)),
        firstGap: (() => { const dk = document.getElementById('dk').getBoundingClientRect(); const u = document.querySelector('#dk .dk-pjs-h') || document.querySelector('#dk .dk-usage'); return u ? Math.round(u.getBoundingClientRect().top - dk.top) : -1; })(),
      };
    });
    // Every window of the usage line whole: inside the line, none over another, its words on one line, the model's
    // window there with its percent.
    const usageWhole = (pg) => pg.evaluate(() => {
      const u = document.querySelector('#dk .dk-usage');
      if (!u) return null;
      const box = u.querySelector('.urs').getBoundingClientRect();
      const ws = [...u.querySelectorAll('.uw')].map((w) => { const r = w.getBoundingClientRect(), l = w.querySelector('.ul'); const lr = l.getBoundingClientRect(); return { t: w.innerText.replace(/\s+/g, ' ').trim(), l: Math.round(r.left), r: Math.round(r.right), top: Math.round(r.top), b: Math.round(r.bottom), oneLine: lr.height < 24 && l.scrollWidth <= l.clientWidth + 1 }; });
      const over = ws.some((a, i) => ws.some((b, j) => i < j && a.l < b.r && b.l < a.r && a.top < b.b && b.top < a.b));
      // The table: each window its own row, its bar and percent where every other row has them.
      const bars = [...u.querySelectorAll('.ubar')].map((b) => { const r = b.getBoundingClientRect(); return { l: Math.round(r.left * 10) / 10, w: Math.round(r.width * 10) / 10, top: Math.round(r.top) }; });
      const pcts = [...u.querySelectorAll('.uw > b')].map((b) => Math.round(b.getBoundingClientRect().right * 10) / 10);
      const labsEnd = [...u.querySelectorAll('.uw .ul')].map((l) => Math.round(l.getBoundingClientRect().right));
      const names = [...u.querySelectorAll('.an')].map((n) => ({ r: Math.round(n.getBoundingClientRect().right), cut: n.scrollWidth > n.clientWidth + 1 }));
      return { W: innerWidth, right: Math.round(u.getBoundingClientRect().right), boxL: Math.round(box.left), boxR: Math.round(box.right), ws, over, bars, pcts, labsEnd, names, rows: [...u.querySelectorAll('.ur')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()) };
    });
    const wholeOk = (x) => !!x && x.right <= x.W && !x.over && x.ws.length === 3 && x.ws.every((w) => w.l >= x.boxL - 1 && w.r <= x.boxR + 1 && w.oneLine)
      && x.ws.map((w) => w.t).join('|') === 'week 84%|week, Fable 8%|30 d 2%' && x.rows[0] === 'Claude Code week 84% week, Fable 8%';
    // Three windows of three label lengths: three rows, every bar at one left x and one width (at least 36), every
    // percent ending at one x, every bar after the widest label and after every name, no name cut.
    const alignedOk = (x) => !!x && x.bars.length === 3 && new Set(x.bars.map((b) => b.top)).size === 3
      && x.bars.every((b) => Math.abs(b.l - x.bars[0].l) < 0.5 && Math.abs(b.w - x.bars[0].w) < 0.5) && x.bars[0].w >= 36
      && x.pcts.length === 3 && x.pcts.every((r) => Math.abs(r - x.pcts[0]) < 0.5) && x.pcts[0] <= x.boxR + 1
      && x.labsEnd.every((r) => r <= x.bars[0].l) && x.names.every((n) => n.r <= x.bars[0].l && !n.cut);
    // The line alone, close up, as the person sees it.
    const usageShot = async (pg, name) => { const u = pg.locator('#dk .dk-usage'); const f = path.join(OUT, `${name}.png`); await u.screenshot({ path: f }); pictures.push(f); };
    const { c, p: pz } = await opened(412, 915, '#/desk', shapeInit);
    await pz.evaluate(() => window.scrollTo(0, 0));
    const his = await look(pz);
    check('zero_sections_and_chips_not_drawn', !his.heads.accept && !his.heads.checking && !his.heads.back && his.heads.moving && his.heads.waits && his.heads.calls
      && !his.chips.some((x) => /^0 /.test(x)) && !his.chips.includes(T('pdesk.toAccept', { n: 0 })) && !his.chips.includes(T('desk.nChecking', { n: 0 })) && his.chips.includes(T('pdesk.waits', { n: 1 }))
      && !his.empties.includes(T('pdesk.noReady')) && !his.zeroHeads.length, JSON.stringify(his));
    const u412 = await usageWhole(pz);
    check('usage_model_window_whole_at_412', wholeOk(u412), JSON.stringify(u412));
    check('usage_bars_aligned_at_412', alignedOk(u412), JSON.stringify(u412));
    await usageShot(pz, 'usage-align-412-line');
    await shot(pz, 'zero-412-desk');
    // Where Ready to accept and Being checked were: the end of the calls, then Working.
    await pz.evaluate(() => { const h = document.getElementById('dk-moving'); const s = document.querySelector('#dk .dk-sum'); window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - (s ? s.getBoundingClientRect().height : 0) - 260); });
    await shot(pz, 'zero-412-desk-working');
    await pz.evaluate(() => window.__reshape('one'));
    await sleep(400);
    const one = await look(pz);
    check('sections_and_chips_appear_at_one', one.heads.accept && one.heads.moving && one.heads.waits && !one.heads.checking && one.acceptHead.replace(/\s+/g, ' ').trim() === `${T('desk.readyToAccept')} · 1`
      && one.chips.includes(T('pdesk.toAccept', { n: 1 })) && one.chips.includes(T('pdesk.moving', { n: 1 })) && one.chips.includes(T('pdesk.waits', { n: 1 })) && !one.chips.some((x) => /^0 /.test(x)), JSON.stringify(one));
    // Working holds only what works (2026-12-28): the plans at rest under Idle, folded to its head; a press opens it.
    await pz.evaluate(() => window.__reshape('rest'));
    await sleep(400);
    const restOf = () => pz.evaluate(() => {
      const h = document.getElementById('dk-idle'), m = document.getElementById('dk-moving');
      const sec = h && h.closest('.dk-sec');
      return { head: h ? h.innerText.replace(/\s+/g, ' ').trim() : null, open: h ? h.querySelector('button').getAttribute('aria-expanded') : null, rows: sec ? sec.querySelectorAll('.dk-mv').length : 0,
        dot: sec && sec.querySelector('.dk-mv .d') ? getComputedStyle(sec.querySelector('.dk-mv .d')).backgroundColor : null,
        busy: m && m.closest('.dk-sec').querySelector('.dk-mv .d') ? getComputedStyle(m.closest('.dk-sec').querySelector('.dk-mv .d')).backgroundColor : null,
        idleInWorking: m ? /Idle at step/.test(m.closest('.dk-sec').innerText) : false };
    });
    const r0 = await restOf();
    check('plans_at_rest_folded_under_idle', !!r0.head && r0.head.startsWith(`${T('desk.idle')} · `) && r0.open === 'false' && r0.rows === 0 && !r0.idleInWorking, JSON.stringify(r0));
    await pz.tap('#dk-idle [data-dk="idle-fold"]');
    await sleep(300);
    const r1 = await restOf();
    check('plans_at_rest_open_on_a_press', r1.open === 'true' && r1.rows === Number(r1.head.split('· ')[1]) && r1.rows > 0 && r1.dot !== r1.busy, JSON.stringify(r1));
    await pz.evaluate(() => { const h = document.getElementById('dk-idle'); window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - 360); });
    await shot(pz, 'desk-412-plans-at-rest');
    await pz.tap('#dk-idle [data-dk="idle-fold"]');
    await pz.evaluate(() => window.__reshape('none'));
    await sleep(400);
    await pz.evaluate(() => window.scrollTo(0, 0));
    const none = await look(pz);
    check('every_count_zero_no_chip_row_your_calls_stays', !none.chips.length && !none.sumShown && none.heads.calls && !none.heads.accept && !none.heads.moving && !none.heads.waits && !none.heads.checking
      && none.empties.length === 1 && none.empties[0] === T('desk.noCalls') && none.firstGap >= 0 && none.firstGap <= 12, JSON.stringify(none));
    await shot(pz, 'zero-412-nothing');
    await c.close();
    const { c: c3, p: p3 } = await opened(360, 800, '#/desk', shapeInit);
    await p3.evaluate(() => window.scrollTo(0, 0));
    const u360 = await usageWhole(p3);
    check('usage_model_window_whole_at_360', wholeOk(u360), JSON.stringify(u360));
    check('usage_bars_aligned_at_360', alignedOk(u360), JSON.stringify(u360));
    await usageShot(p3, 'usage-align-360-line');
    await shot(p3, 'zero-360-desk');
    await c3.close();
  }
  // The screens, top to bottom, as the person scrolls.
  await shot(p, 'desk-412-1');
  const H = await p.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 700, n = 2; y < H - 200 && n <= 6; y += 700, n++) { await p.evaluate((yy) => window.scrollTo(0, yy), y); await shot(p, `desk-412-${n}`); }
  await p.evaluate(() => window.scrollTo(0, 0));
  await shot(p, 'desk-412-full', { full: true });

  // The chips jump to their sections, which land just under them.
  for (const [to, words] of [['moving', T('desk.moving')], ['waits', T('desk.waitingOnOthers')], ['accept', T('desk.readyToAccept')], ['calls', T('desk.yourCalls')]]) {
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.tap(`#dk [data-dk-jump="${to}"]`);
    await sleep(250);
    const g = await p.evaluate((id) => { const h = document.getElementById(`dk-${id}`).getBoundingClientRect(); const s = document.querySelector('#dk .dk-sum').getBoundingClientRect(); return { head: Math.round(h.top), chips: Math.round(s.bottom), chipsTop: Math.round(s.top), y: Math.round(window.scrollY), end: window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2, vh: window.innerHeight, text: document.getElementById(`dk-${id}`).innerText }; }, to);
    // Just under the chips; a section near the page's end as high as the page scrolls, on the screen.
    const landed = g.head >= g.chips - 1 && (g.head <= g.chips + 30 || (g.end && g.head < g.vh - 120));
    check(`chip_jumps_to_${to}`, g.text.startsWith(words) && landed && (to === 'calls' || g.chipsTop <= 1), JSON.stringify(g));
  }
  await p.evaluate(() => window.scrollTo(0, 0));

  // A pick's pictures: the board's viewer in a browser, large, at the picture tapped (every picture of every pick
  // opens it); no "See them whole" link anywhere (the person's note, 2026-11-29: a picture opens large first).
  const pick = cpOf('pick');
  await p.evaluate(() => window.scrollTo(0, 0));
  const pics = await p.evaluate(() => [...document.querySelectorAll('#dk .i-pick .dk-pic')].map((b) => ({ card: b.closest('[data-dk-card]').dataset.dkCard, view: b.dataset.pickView || '', n: b.dataset.n })));
  const picks = (st0.checkpoints || []).filter((c) => c.state === 'open' && c.kind === 'pick');
  check('every_pick_picture_opens_large', picks.length > 0 && picks.every((c) => (c.variants || []).every((_, k) => pics.some((x) => x.card === `cp:${c.id}` && x.view === c.id && x.n === String(k)))), JSON.stringify(pics));
  check('no_see_them_whole', await p.evaluate(() => !/See them whole/i.test(document.body.innerText) && !document.querySelector('#dk .dk-foot [data-pick-view], #dk .dk-foot [data-dk="compare"]')));
  await p.tap(`[data-dk-card="cp:${pick.id}"] .dk-pic[data-n="1"]`);
  const viewer = await until(() => p.evaluate(() => { const l = document.getElementById('gl-fs'); const im = document.getElementById('gl-im'); return l && !l.hidden && im && /\/variants\/1/.test(im.getAttribute('src') || '') && im.complete && im.naturalWidth > 0; }), 10000);
  check('pick_pictures_open_the_viewer', !!viewer);
  check('pick_picture_tap_does_not_pick', await p.evaluate((id) => !!document.querySelector(`#dk [data-dk-card="cp:${id}"]`), pick.id) && ((await (await fetch(`${base}/api/checkpoints`)).json()).checkpoints || []).some((c) => c.id === pick.id && c.state === 'open'));
  if (viewer) { await shot(p, 'desk-412-pick-viewer'); await p.keyboard.press('Escape'); await p.evaluate(() => window.ravenryBack && document.getElementById('gl-fs') && !document.getElementById('gl-fs').hidden && window.ravenryBack()); await sleep(300); }

  // ---------------------------------------------------------------- the notification's link: its call alone
  // The notification picture A (picked 2026-11-29: "On phone opening the notification opens the desk instead of
  // showing the full card directly"): #/desk/<key> shows that call alone, full width, answered in place; the bar
  // "< Desk", "1 of N calls" (the walk: the Desk's calls in its order from that call on, of the board's real count)
  // and the next call's arrow; under the card "Answer it and the next call opens here."
  const secret = landing({ id: 'cp:s1', checkpoint: { id: 's1', kind: 'secret' } });
  check('secret_alert_opens_the_apps_screen', !!secret && 'screen' in secret && secret.screen === 's1', JSON.stringify(secret));
  check('landing_hashes_unchanged', landing({ id: 'cp:a1', checkpoint: { id: 'a1', kind: 'ask' } }).hash === '#/desk/cp%3Aa1' && landing({ project: { id: 'jump-game' }, session: { surfaceId: 'surface:7' } }).hash === '#/desk/s%3Ajump-game%2Fsurface%3A7' && landing({ project: { id: 'notes-app' } }).hash === '#/desk/p%3Anotes-app' && landing(null) === null && landing({}) === null);
  const oneAt = (pg) => pg.evaluate(() => {
    const one = document.querySelector('#dk .dk1');
    if (!one || document.getElementById('dk').hidden) return null;
    const card = one.querySelector('[data-dk-card]');
    const q = (s, r = document) => ((r.querySelector(s) || {}).innerText || '').trim();
    return { key: card ? card.dataset.dkCard : null, cards: document.querySelectorAll('#dk [data-dk-card]').length, n: q('#pbar .dk1-n'), back: q('#pbar .dk1-back'), backBlue: getComputedStyle(document.querySelector('#pbar .dk1-back') || document.body).color, next: !!document.querySelector('#pbar .dk1-next'), hint: q('.dk1-hint', one), said: q('.dk1-said', one), end: q('.dk1-end .h', one), endBack: q('.dk1-end .dk1-desk', one), chips: !!document.querySelector('#dk .dk-sum'), ring: !!document.querySelector('#dk .dk-focus'), nav: ((document.querySelector('#bnav .pn-d.on') || {}).dataset || {}).pnav || null, badge: (document.querySelector('#bnav [data-pnav="desk"] .pn-badge') || {}).textContent || '', hash: location.hash, y: Math.round(window.scrollY), cardW: card ? Math.round(card.getBoundingClientRect().width) : 0, W: document.documentElement.clientWidth };
  });
  const deskBack = (pg) => pg.evaluate(() => ({ desk: !!document.querySelector('#dk .dk-sum') && !document.querySelector('#dk .dk1') && !document.getElementById('dk').hidden, cards: document.querySelectorAll('#dk [data-dk-card]').length, y: Math.round(window.scrollY), hash: location.hash, nav: ((document.querySelector('#bnav .pn-d.on') || {}).dataset || {}).pnav || null, bar: !!document.querySelector('#pbar .pn-word') }));
  const nOf = (n, of) => T('pdesk.oneOf', { n, of });
  // The landed call alone, "1 of N": one card, no chips and no ring, the Desk lit with its badge, the hint under it.
  const aloneOk = (g, key) => !!g && g.key === key && g.cards === 1 && g.n === nOf(1, nCalls) && g.back === T('pdesk.oneDesk') && g.backBlue === 'rgb(10, 132, 255)' && g.next && g.hint === T('pdesk.oneHint') && !g.said && !g.chips && !g.ring && g.nav === 'desk' && g.badge === String(nCalls) && g.hash === '#/desk' && g.y === 0 && g.cardW >= g.W - 26;
  const handKey0 = `hand:${handWork.id}:0`;
  const land = [
    // [name, the hash (as landing.ts makes it, or the key itself), the call it shows, cold start]
    ['ask', landing({ id: `cp:${cpOf('ask').id}`, kind: 'ask', project: { id: 'garden-planner' }, session: { surfaceId: cpOf('ask').surfaceId }, checkpoint: { id: cpOf('ask').id, kind: 'ask' } }).hash, `cp:${cpOf('ask').id}`, false],
    ['pick', landing({ id: `cp:${cpOf('pick').id}`, kind: 'pick', checkpoint: { id: cpOf('pick').id, kind: 'pick' } }).hash, `cp:${cpOf('pick').id}`, true],
    ['approve', landing({ id: `cp:${cpOf('approve').id}`, kind: 'approve', checkpoint: { id: cpOf('approve').id, kind: 'approve' } }).hash, `cp:${cpOf('approve').id}`, false],
    ['gate', landing({ id: 'gate:x', kind: 'gate', project: { id: gateWork.project } }).hash, `gate:${gateWork.id}`, true],
    ['session_question', landing({ id: 's:jump-game', kind: 'question', project: { id: 'jump-game' }, session: { surfaceId: row('jump-game').surfaceId } }).hash, `s:${row('jump-game').key}`, false],
    ['dialog', landing({ id: 's:site-builder', kind: 'permission', project: { id: 'site-builder' }, session: { surfaceId: row('site-builder').surfaceId } }).hash, `s:${row('site-builder').key}`, false],
    ['by_hand', `#/desk/${encodeURIComponent(handKey0)}`, handKey0, false],
  ];
  for (const [name, hash, want, cold] of land) {
    let pg = p, cx = null;
    if (cold) ({ c: cx, p: pg } = await opened(412, 915, hash, null, '#dk .dk1 [data-dk-card]'));
    else {
      // As board.ts does it: the board already open on another destination (a warm tap).
      await p.evaluate(() => { document.querySelector('#bnav [data-pnav="ideas"]').click(); });
      await sleep(300);
      await p.evaluate((h) => { location.hash = h; }, hash);
    }
    const g = (await until(async () => { const x = await oneAt(pg); return x && x.key === want ? x : null; }, 8000)) || (await oneAt(pg));
    check(`alert_${name}_shows_its_call_alone`, aloneOk(g, want), `${hash} -> ${JSON.stringify(g)}`);
    if (name === 'ask' || name === 'pick') {
      await shot(pg, `one-412-${name}`);
      const f = await fit(pg);
      check(`one_${name}_nothing_cut_at_412`, f.scroll <= f.W && !f.bad.length && (await bandCut(pg)).every((x) => !x.bad.length), JSON.stringify(f));
    }
    if (cx) await cx.close();
  }
  // The Desk tab: the Desk at its top (and the next landing still opens its call alone).
  await p.evaluate(() => window.scrollTo(0, 300));
  await p.tap('#bnav [data-pnav="desk"]');
  const viaTab = await until(async () => { const d = await deskBack(p); return d.desk ? d : null; }, 5000);
  check('desk_tab_returns_to_the_desk_top', !!viaTab && viaTab.cards === nCalls && viaTab.y === 0 && viaTab.nav === 'desk' && viaTab.hash === '#/desk' && viaTab.bar, JSON.stringify(viaTab));
  // At 360 wide: a pick alone, nothing cut (the band rule).
  {
    const { c, p: p360 } = await opened(360, 800, landing({ id: `cp:${cpOf('pick').id}`, checkpoint: { id: cpOf('pick').id, kind: 'pick' } }).hash, null, '#dk .dk1 [data-dk-card]');
    await sleep(400);
    const f = await fit(p360);
    const b = await bandCut(p360);
    check('one_pick_nothing_cut_at_360', f.scroll <= f.W && !f.bad.length && b.length === 1 && b.every((x) => !x.bad.length), JSON.stringify({ f, b }));
    await shot(p360, 'one-360-pick');
    await c.close();
  }
  // Unfolded (750 wide, the board's wide layout, no phone bar): the call alone with its own head.
  {
    const { c, p: pu } = await opened(750, 800, land[0][1], null, '#dk .dk1 [data-dk-card]');
    const h = await pu.evaluate(() => { const hw = document.querySelector('#dk .dk1-hw'); const r = hw && hw.getBoundingClientRect(); return hw ? { shown: r.height > 0, words: hw.innerText.replace(/\s+/g, ' ').trim(), next: !!hw.querySelector('.dk1-next'), cards: document.querySelectorAll('#dk [data-dk-card]').length, scroll: document.documentElement.scrollWidth, W: document.documentElement.clientWidth } : null; });
    check('one_unfolded_has_its_own_head', !!h && h.shown && h.words === `${T('pdesk.oneDesk')} ${nOf(1, nCalls)}` && h.next && h.cards === 1 && h.scroll <= h.W, JSON.stringify(h));
    await shot(pu, 'one-750-ask');
    await pu.tap('#dk .dk1-hw .dk1-back');
    const d = await until(async () => { const x = await deskBack(pu); return x.desk ? x : null; }, 5000);
    check('one_unfolded_back_to_the_desk', !!d && d.cards === nCalls && d.y === 0, JSON.stringify(d));
    await c.close();
  }
  // Its end: the line under the card --dk-end over the bottom bar, nothing more to scroll (a short screen, so it scrolls).
  {
    const { c, p: ps } = await opened(412, 480, landing({ id: `cp:${cpOf('pick').id}`, checkpoint: { id: cpOf('pick').id, kind: 'pick' } }).hash, null, '#dk .dk1 [data-dk-card]');
    const e = await endGap(ps, '#dk .dk1', '#bnav');
    check('one_end_gap_32', endGapAt(e) && e.what === T('pdesk.oneHint'), JSON.stringify(e));
    await c.close();
  }
  // Walking and answering, on a page of its own whose answers are taken at the page (the hub keeps every call).
  {
    const { c, p: pw2 } = await opened(412, 915, land[0][1], null, '#dk .dk1 [data-dk-card]');
    const faked = [];
    await pw2.route(/\/api\/(checkpoints\/answer|works\/answer|works\/prove|desk\/reply|desk\/draft)$/, (r) => { faked.push(new URL(r.request().url()).pathname); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
    const walk = [...order.slice(order.indexOf(land[0][2])), ...order.slice(0, order.indexOf(land[0][2]))];
    // The next arrow: the Desk's calls in its order from the ask on, round to the ones before it, then the ask again.
    const seen = [];
    for (let k = 0; k < nCalls; k++) {
      const g = await oneAt(pw2);
      seen.push(`${g && g.key}|${g && g.n}`);
      await pw2.tap('#pbar .dk1-next');
      await until(async () => { const x = await oneAt(pw2); return x && x.key !== (g && g.key) ? x : null; }, 4000);
    }
    const again = await oneAt(pw2);
    const wantSeen = walk.map((k, i) => `${k}|${nOf(i + 1, nCalls)}`);
    check('next_arrow_walks_the_calls_in_order', JSON.stringify(seen) === JSON.stringify(wantSeen) && again && again.key === walk[0] && again.n === nOf(1, nCalls) && again.y === 0, JSON.stringify({ seen, wantSeen, again: again && again.key }));
    // A tap on the card's text opens its chat; Back returns to this call alone.
    await pw2.tap('#dk .dk1 [data-dk-card] .dk-q');
    const inChat = await until(() => pw2.evaluate(() => !document.getElementById('dk-chat').hidden && document.getElementById('dk').hidden), 5000);
    await pw2.evaluate(() => window.ravenryBack());
    const backOne = await until(async () => { const x = await oneAt(pw2); return x && x.key === walk[0] ? x : null; }, 5000);
    check('text_tap_chat_back_returns_to_the_call_alone', !!inChat && !!backOne && backOne.n === nOf(1, nCalls) && backOne.cards === 1, JSON.stringify(backOne));
    // Answered: the next call opens in its place, the count one less, what was sent said over it (its answered line,
    // docs/NOTIFICATIONS.md: nothing floats).
    await pw2.tap('#dk .dk1 .i-row[data-dk="choice"][data-k="1"]');
    const nextUp = await until(async () => { const x = await oneAt(pw2); return x && x.key === walk[1] ? x : null; }, 6000);
    const toastSaid = await pw2.evaluate(() => { const t = document.querySelector('#dk .dk1 [data-dk-sent]'); return t ? t.innerText : ''; });
    check('answering_opens_the_next_call', !!nextUp && nextUp.n === nOf(1, nCalls - 1) && nextUp.cards === 1 && !nextUp.said && nextUp.badge === String(nCalls - 1) && toastSaid.includes(T('pdesk.sent', { what: ASK.options[1] })), JSON.stringify({ nextUp, toastSaid }));
    await shot(pw2, 'one-412-next-after-answer');
    // A notification for that call now (answered here; its close missed): "Already answered", the next call under it.
    const firstLeft = order.find((k) => k !== walk[0]);
    await pw2.evaluate((h) => { location.hash = h; }, land[0][1]);
    const gone = await until(async () => { const x = await oneAt(pw2); return x && x.said ? x : null; }, 6000);
    check('answered_key_says_already_answered', !!gone && gone.said === T('pdesk.oneAnswered') && gone.key === firstLeft && gone.n === nOf(1, nCalls - 1) && gone.cards === 1, JSON.stringify({ gone, firstLeft }));
    await shot(pw2, 'one-412-already-answered');
    // Every call answered from here, one after the other: then "Nothing else needs you", with Back to the Desk.
    const answeredKeys = [walk[0]];
    for (let k = 1; k < nCalls; k++) {
      const g = await oneAt(pw2);
      if (!g || !g.key) break;
      answeredKeys.push(g.key);
      const how = await pw2.evaluate(() => {
        const card = document.querySelector('#dk .dk1 [data-dk-card]');
        const b = card.querySelector('.i-row[data-dk="choice"], .i-row[data-dk="pick"], .i-row[data-dk="approve"], .i-row[data-dk="gate"], .i-row[data-dk="reply"], .i-row[data-dk="draft-send"], [data-dk="prove"][data-dk-v="proven"]');
        if (b) { b.setAttribute('data-one-tap', '1'); return 'tap'; }
        return card.querySelector('.dk-say textarea') ? 'type' : 'none';
      });
      if (how === 'tap') await pw2.tap('[data-one-tap="1"]');
      else if (how === 'type') { await pw2.tap('#dk .dk1 .dk-say textarea'); await pw2.keyboard.type('Go on'); await pw2.keyboard.press('Enter'); }
      await until(async () => { const x = await oneAt(pw2); return x && x.key !== g.key ? x : null; }, 6000);
    }
    const end = await oneAt(pw2);
    check('last_shows_nothing_else_needs_you', !!end && !end.key && end.end === T('pdesk.oneDone') && end.endBack === T('desk.backToDesk') && !end.n && !end.next && end.badge === '' && new Set(answeredKeys).size === nCalls && faked.length >= nCalls, JSON.stringify({ end, answered: answeredKeys.length, faked: faked.length }));
    await shot(pw2, 'one-412-nothing-else');
    await pw2.tap('#dk .dk1-end .dk1-desk');
    const d = await until(async () => { const x = await deskBack(pw2); return x.desk ? x : null; }, 5000);
    check('nothing_else_back_to_the_desk', !!d && d.y === 0 && d.hash === '#/desk' && d.cards === 0, JSON.stringify(d));
    await c.close();
  }
  // Android's Back and "< Desk": the Desk at its top.
  for (const [name, how] of [['android_back', (pg) => pg.evaluate(() => window.ravenryBack())], ['desk_link', (pg) => pg.tap('#pbar .dk1-back')]]) {
    const { c, p: pb } = await opened(412, 915, land[2][1], null, '#dk .dk1 [data-dk-card]');
    await pb.evaluate(() => window.scrollTo(0, 200));
    await how(pb);
    const d = await until(async () => { const x = await deskBack(pb); return x.desk ? x : null; }, 5000);
    check(`${name}_returns_to_the_desk_top`, !!d && d.cards === nCalls && d.y === 0 && d.nav === 'desk' && d.hash === '#/desk' && d.bar, JSON.stringify(d));
    await c.close();
  }

  // In the Ravenry app, a pick's pictures open its own compare screen.
  {
    const { c, p: pa } = await opened(412, 915, '#/desk', () => { window.ravenryApp = { platform: 'android', openCheckpoint: (id) => { window.__opened = id; }, openSettings() {}, openTailscale() {}, reconnect() {}, conn: null }; });
    // Every picture opens the compare screen; nothing says "See them whole".
    const n = await pa.evaluate((id) => document.querySelectorAll(`[data-dk-card="cp:${id}"] .dk-pic`).length, pick.id);
    const ids = [];
    for (let k = 0; k < n; k++) {
      await pa.evaluate(() => { window.__opened = null; });
      await pa.tap(`[data-dk-card="cp:${pick.id}"] .i-pick:nth-child(${k + 1}) .dk-pic`);
      ids.push(await pa.evaluate(() => window.__opened || null));
    }
    const none = await pa.evaluate(() => !/See them whole/i.test(document.body.innerText));
    check('app_pick_opens_compare', n === PICK.labels.length && ids.every((x) => x === pick.id) && none, `${n} pictures: ${ids.join(' ')}; no link ${none}`);
    await c.close();
  }

  // ---------------------------------------------------------------- a card's text opens its chat
  // On a board of its own page, before anything is answered. What would reach the hub (an answer, Accept) is
  // stopped at the page and answered there, so the board stays as it is for the checks after.
  {
    const before = posts.length;
    const { c, p: pt } = await opened(412, 915);
    const gets = [];
    const hits = [];
    pt.on('request', (r) => { if (r.method() === 'GET' && /\/api\/desk\/chat\?/.test(r.url())) gets.push(new URL(r.url()).searchParams.get('key')); });
    await pt.route(/\/api\/(checkpoints\/answer|works\/accept)$/, (r) => { hits.push(new URL(r.request().url()).pathname); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
    const chatOpen = () => pt.evaluate(() => !!document.getElementById('dk-chat') && !document.getElementById('dk-chat').hidden && document.getElementById('dk').hidden);
    const backToDesk = async () => { await pt.evaluate(() => window.ravenryBack && window.ravenryBack()); return until(() => pt.evaluate(() => !document.getElementById('dk').hidden && !!document.querySelector('#dk .dk-card')), 5000); };
    const at = async (sel) => { await pt.waitForSelector(sel, { timeout: 8000 }); await pt.evaluate((x) => document.querySelector(x).scrollIntoView({ block: 'center' }), sel); };
    // The checkpoints as the hub has them now (a pane's project can be named a moment after its call first shows).
    const stT = await until(async () => { const x = await hub.state(); return (x.checkpoints || []).filter((k) => k.state === 'open').every((k) => k.projectId) ? x : null; }, 10000) || await hub.state();
    const cpNow = (id) => (stT.checkpoints || []).find((k) => k.id === id) || {};
    const readyChat = await pt.evaluate((id) => (document.querySelector(`.dk-acc[data-dk-work="${id}"]`) || {}).dataset?.dkChat || null, readyWork.id);
    // Each part of a card's text: the chat of its session, the one Open its chat opens.
    const taps = [
      ['question_of_an_ask', `cp:${cpOf('ask').id}`, '.dk-q', `${cpNow(cpOf('ask').id).projectId}/${cpNow(cpOf('ask').id).surfaceId}`],
      ['project_line_of_a_pick', `cp:${pick.id}`, '.dk-proj', `${cpNow(pick.id).projectId}/${cpNow(pick.id).surfaceId}`],
      ['title_line_of_a_question', `s:${row('jump-game').key}`, '.dk-ttl', row('jump-game').key],
      ['last_reply_of_back_to_you', `s:${row('reel-maker').key}`, '.dk-reply', row('reel-maker').key],
      ['draft_of_a_draft', `s:${row('letter-press').key}`, '.dk-draft', row('letter-press').key],
    ];
    for (const [name, card, sel, key] of taps) {
      const s = card ? `[data-dk-card="${card}"] ${sel}` : sel;
      gets.length = 0;
      await at(s);
      await pt.tap(s);
      const ok = await until(chatOpen, 5000);
      const title = ok ? await pt.evaluate(() => (document.querySelector('#pbar .dk-cht') || document.getElementById('dk-ch-head') || {}).innerText || '') : '';
      check(`text_tap_opens_chat_${name}`, !!key && !!ok && gets.includes(key), JSON.stringify({ key, gets, title: title.replace(/\s+/g, ' ').slice(0, 80) }));
      if (name === 'question_of_an_ask') await shot(pt, 'desk-412-text-tap-chat');
      await backToDesk();
    }
    // Ready to accept with its plan's steps (the accept-what picture A, 2026-12-13: "tapping the card opens the chat",
    // which had moved on to the next plan): a tap on its text opens it in place, never its chat; once open, Its chat
    // at its foot opens its session's chat; Less closes it.
    {
      const sel = `.dk-acc[data-dk-work="${readyWork.id}"]`;
      const rs = (readyWork.sessions || []).find((x) => x.mine && x.shown) || (readyWork.sessions || [])[0];
      const key = rs ? `${readyWork.project}/${rs.surfaceId}` : null;
      gets.length = 0;
      await at(`${sel} .dk-ttl`);
      await pt.tap(`${sel} .dk-ttl`);
      const open = await until(() => pt.evaluate((x) => document.querySelector(x).classList.contains('open'), sel), 4000);
      await sleep(500);
      check('text_tap_on_ready_to_accept_opens_it_in_place', !!open && !readyChat && !(await chatOpen()) && !gets.length, JSON.stringify({ open, readyChat, gets }));
      gets.length = 0;
      await at(`${sel} .ac-lks [data-dk="chat"]`);
      await pt.tap(`${sel} .ac-lks [data-dk="chat"]`);
      const ok = await until(chatOpen, 5000);
      check('ready_to_accept_its_chat_opens_its_chat', !!ok && !!key && gets.includes(key), JSON.stringify({ ok, key, gets }));
      await backToDesk();
      await at(`${sel} .ac-tg`);
      await pt.tap(`${sel} .ac-tg`);
      check('ready_to_accept_less_closes_it', !!(await until(() => pt.evaluate((x) => !document.querySelector(x).classList.contains('open'), sel), 4000)));
    }
    // The same chat as the card's own Open its chat link.
    {
      const k = `s:${row('jump-game').key}`;
      // The reads each open makes, counted until its chat has come (and a moment after): one each. An open chat is read
      // again every 4 s while the board changes (app.js deskChatTick), on a loaded Mac between the two taps too; that
      // is not the tap's, so each tap's reads are counted on their own. (A chat opened again from what the page kept
      // was read twice for each open: openDeskChat read it, and its own render read it again at once, deskChatTick.)
      const opens = [];
      const openBy = async (sel) => {
        gets.length = 0;
        await pt.tap(sel);
        await until(chatOpen, 5000);
        await until(() => pt.evaluate(() => !!document.querySelector('#dk-ch .ch-it, #dk-ch .ch-me')), 5000);
        await sleep(600);
        opens.push(gets.slice());
        return pt.evaluate(() => document.getElementById('dk-ch-head').innerText);
      };
      await at(`[data-dk-card="${k}"] [data-dk="chat"]`);
      const viaLink = await openBy(`[data-dk-card="${k}"] [data-dk="chat"]`);
      await backToDesk();
      const viaText = await openBy(`[data-dk-card="${k}"] .dk-q`);
      check('text_tap_same_chat_as_its_link', viaLink === viaText && opens.length === 2 && opens.every((g) => g.length === 1 && g[0] === k.slice(2)), JSON.stringify({ viaLink, viaText, opens }));
      await backToDesk();
    }
    // The keyboard: the card's head is a link with a name, Enter opens the chat.
    {
      const h = `[data-dk-card="cp:${pick.id}"] .dk-hd`;
      const a11y = await pt.evaluate((x) => { const e = document.querySelector(x); return { role: e.getAttribute('role'), tab: e.tabIndex, name: e.getAttribute('aria-label') }; }, h);
      gets.length = 0;
      await pt.focus(h);
      await pt.keyboard.press('Enter');
      const ok = await until(chatOpen, 5000);
      check('text_link_by_keyboard', a11y.role === 'link' && a11y.tab === 0 && (a11y.name || '').startsWith(T('pdesk.openChatOf', { what: 'paper-boat' })) && !!ok && gets.includes(`${cpNow(pick.id).projectId}/${cpNow(pick.id).surfaceId}`), JSON.stringify({ a11y, ok, gets }));
      await backToDesk();
    }
    // The controls keep their own action and never open the chat.
    const noChat = async (name, s, did) => {
      gets.length = 0;
      await at(s);
      const hash0 = await pt.evaluate(() => location.hash);
      await pt.tap(s);
      await sleep(700);
      const opened2 = await chatOpen();
      const res = await did(hash0);
      check(`tap_${name}_keeps_its_action_no_chat`, !opened2 && !gets.length && !!res, JSON.stringify({ opened: opened2, gets, res }));
    };
    await noChat('answer_button', `[data-dk-card="cp:${cpOf('ask').id}"] [data-dk="choice"][data-k="0"]`, async () => (hits.includes('/api/checkpoints/answer') ? 'answered' : null));
    await noChat('accept', `.dk-acc[data-dk-work="${readyWork.id}"] [data-dk="accept"]`, async () => (hits.includes('/api/works/accept') ? 'accepted' : null));
    await noChat('trace_link', `.dk-acc[data-dk-work="${readyWork.id}"] a.dk-lk`, async (h0) => { const h1 = await pt.evaluate(() => location.hash); return h1 !== h0 && /^#\/desk\/trace\//.test(h1) && (await pt.evaluate(() => !document.getElementById('dk-tr').hidden)) ? h1 : null; });
    await pt.goto(`${PH}/#/desk`);
    await pt.waitForSelector('#dk .dk-card', { timeout: 20000 });
    await noChat('typed_field', `[data-dk-card="s:${row('reel-maker').key}"] .dk-say textarea`, async () => pt.evaluate(() => document.activeElement && document.activeElement.tagName === 'TEXTAREA' ? 'focused' : null));
    // Every box on every Desk card takes its own tap, and the words typed there are answered in place (2026-12-13: a
    // click in a plan gate's box opened its chat on the Working tab): each card's box (an ask's, a pick's, an
    // approve's reason, a plan gate's, a question's, a back to you's), tapped in it and on its edge, takes the
    // keyboard, says what it is for, keeps what is typed, opens no chat; Enter sends the words on the card's own route.
    {
      const posted = [];
      await pt.route(/\/api\/(checkpoints\/answer|works\/answer|desk\/reply)$/, (r) => { posted.push({ path: new URL(r.request().url()).pathname, body: r.request().postData() || '' }); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
      const boxes = await pt.evaluate(() => {
        const out = [];
        for (const t of document.querySelectorAll('#dk [data-dk-card] .dk-say textarea')) {
          const card = t.closest('[data-dk-card]').dataset.dkCard;
          if (!out.some((x) => x.card === card)) out.push({ card, act: t.closest('form').dataset.dkForm, ph: t.placeholder, chat: !!t.closest('[data-dk-chat]') });
        }
        return out;
      });
      const acts = new Set(boxes.map((b) => b.act));
      check('every_card_box_found', ['cp-text', 'gate-text', 'reply'].every((a) => acts.has(a)) && boxes.some((b) => b.chat), JSON.stringify(boxes.map((b) => `${b.card} ${b.act}`)));
      const bad = [];
      let n = 0;
      for (const b of boxes) {
        const ta = `[data-dk-card="${b.card}"] .dk-say textarea`;
        if (!(await pt.$(ta))) continue;
        n++;
        const words = `typed in box ${n}`;
        gets.length = 0;
        posted.length = 0;
        await at(ta);
        await pt.tap(ta);
        const fb = await pt.locator(ta).first().locator('xpath=ancestor::form[1]').boundingBox();
        // Its edge too: the well's room left of and under the words.
        await pt.touchscreen.tap(fb.x + 4, fb.y + fb.height - 4);
        await pt.keyboard.type(words);
        await sleep(400);
        const st1 = await pt.evaluate((x) => { const e = document.querySelector(x); return { focus: document.activeElement === e, value: e ? e.value : null }; }, ta);
        const chat1 = await chatOpen();
        await pt.keyboard.press('Enter');
        const sent = await until(() => posted.find((x) => x.body.includes(words)), 4000);
        const ok = st1.focus && st1.value === words && !chat1 && !gets.length && !!b.ph && !!sent;
        if (!ok) bad.push({ card: b.card, act: b.act, ph: b.ph, ...st1, chat: chat1, gets: gets.slice(), sent: sent ? sent.path : null });
      }
      check('every_card_box_takes_its_tap_types_and_sends_no_chat', n >= 4 && !bad.length, JSON.stringify({ n, bad }));
      await pt.unroute(/\/api\/(checkpoints\/answer|works\/answer|desk\/reply)$/);
      // The hub never had them (each send answered here): the Desk as the hub has it again, every card in place.
      await pt.reload();
      await pt.waitForSelector(`[data-dk-card="s:${row('reel-maker').key}"] .dk-say textarea`, { timeout: 20000 });
    }
    // Words selected in a typed field (a drag of the pointer): no chat. Then, with a mouse (the board in a narrow
    // window), words selected in a card's question: no chat either.
    const { c: cm, p: pm } = await (async () => { const c2 = await ctx(412, 915, { isMobile: false, hasTouch: false }); const p2 = await c2.newPage(); await p2.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`); await p2.waitForSelector('#dk .dk-card', { timeout: 20000 }); p2.on('request', (r) => { if (r.method() === 'GET' && /\/api\/desk\/chat\?/.test(r.url())) gets.push(new URL(r.url()).searchParams.get('key')); }); return { c: c2, p: p2 }; })();
    for (const [name, s, pg] of [['in_a_field', `[data-dk-card="s:${row('reel-maker').key}"] .dk-say textarea`, pt], ['in_a_question', `[data-dk-card="s:${row('jump-game').key}"] .dk-q`, pm]]) {
      gets.length = 0;
      await pg.waitForSelector(s, { timeout: 8000 });
      await pg.evaluate((x) => document.querySelector(x).scrollIntoView({ block: 'center' }), s);
      if (name === 'in_a_field') { await pg.fill(s, 'some words to select'); }
      const b = await pg.locator(s).boundingBox();
      const y = b.y + (name === 'in_a_field' ? b.height / 2 : Math.min(12, b.height / 2));
      await pg.mouse.move(b.x + 6, y);
      await pg.mouse.down();
      await pg.mouse.move(b.x + Math.min(b.width - 6, 160), y, { steps: 8 });
      await pg.mouse.up();
      await sleep(600);
      const sel = await pg.evaluate((x) => { const e = document.querySelector(x); return e && (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') ? e.value.slice(e.selectionStart, e.selectionEnd) : String(window.getSelection()); }, s);
      const shown = await pg.evaluate(() => !document.getElementById('dk-chat').hidden);
      check(`selecting_words_${name}_no_chat`, !!sel.trim() && !shown && !gets.length, JSON.stringify({ sel, gets }));
    }
    // The same page's plain click on the question still opens it.
    gets.length = 0;
    await pm.click(`[data-dk-card="s:${row('jump-game').key}"] .dk-q`);
    check('mouse_click_on_text_opens_chat', !!(await until(() => pm.evaluate(() => !document.getElementById('dk-chat').hidden), 5000)) && gets.includes(row('jump-game').key), JSON.stringify(gets));
    await cm.close();
    await c.close();
    posts.length = before;
  }

  // ---------------------------------------------------------------- unfolded, before anything is answered
  for (const [w, h, name, bars] of [[750, 800, 'unfolded-750', false], [690, 830, 'unfolded-690', true]]) {
    const { c, p: pu } = await opened(w, h);
    const g = await pu.evaluate(() => {
      const a = document.querySelector('[data-dk-col="calls"]').getBoundingClientRect();
      const b = document.querySelector('[data-dk-col="rest"]').getBoundingClientRect();
      const acc = document.getElementById('dk-accept').getBoundingClientRect();
      const mv = document.getElementById('dk-moving').getBoundingClientRect();
      return { a: [Math.round(a.left), Math.round(a.right)], b: [Math.round(b.left), Math.round(b.right)], accTop: Math.round(acc.top), callsTop: Math.round(document.getElementById('dk-calls').getBoundingClientRect().top), mvLeft: Math.round(mv.left), bnav: getComputedStyle(document.getElementById('bnav')).display, list: getComputedStyle(document.getElementById('list')).display };
    });
    check(`${name}_two_columns`, g.a[1] <= g.b[0] && g.mvLeft >= g.b[0] && Math.abs(g.accTop - g.callsTop) <= 2 && (g.bnav !== 'none') === bars && g.list === 'none', JSON.stringify(g));
    const f = await fit(pu);
    check(`nothing_cut_${name}`, f.scroll <= f.W && !f.bad.length, JSON.stringify(f));
    await shot(pu, `desk-${name}`);
    await shot(pu, `desk-${name}-full`, { full: true });
    await c.close();
  }

  // ---------------------------------------------------------------- the reply box (D)
  // On a page of its own, nothing sent. The field grows from one line to four (then scrolls inside), its arrow turns
  // blue once there are words, no ring and no outline when tapped, the well a touch lighter; words on several lines
  // keep them. Typing goes on through board refreshes (the page's own handler of the hub's state, with a
  // snapshot that changes the Desk): the same field keeps the focus, the words and the caret, and the Desk draws the
  // refreshes once the field lets go, the field drawn with its words, its blue arrow and its height from the start.
  {
    const before = posts.length;
    const { c, p: pf } = await opened(412, 915, '#/desk', () => {
      const ES = window.EventSource;
      window.__real = 0;
      window.EventSource = class extends ES {
        addEventListener(type, fn, o) {
          if (type !== 'state') return super.addEventListener(type, fn, o);
          // Each refresh adds a line to Waiting on others, kept in the hub's own pushes after it.
          window.__extra = 0;
          const more = (data) => { const snap = JSON.parse(data); snap.desk.waits = [...(snap.desk.waits || []), ...Array.from({ length: window.__extra }, (_, k) => ({ project: 'weather-widget', projectName: 'weather-widget', title: `Refresh ${k + 1}`, since: '2026-01-01T00:00:00.000Z', waitingOn: 'a review' }))]; return JSON.stringify(snap); };
          window.__refresh = (n) => { window.__extra = n; fn({ data: more(window.__snap) }); };
          return super.addEventListener(type, (ev) => { window.__real++; window.__snap = ev.data; fn({ data: more(ev.data) }); }, o);
        }
      };
    });
    const fsel = `[data-dk-card="cp:${cpOf('ask').id}"] .dk-say`;
    const tsel = `${fsel} textarea`;
    await pf.evaluate((x) => document.querySelector(x).scrollIntoView({ block: 'center' }), fsel);
    const look = () => pf.evaluate((x) => {
      const f = document.querySelector(x), ta = f.querySelector('textarea'), b = f.querySelector('button');
      const cs = getComputedStyle(f), ts = getComputedStyle(ta), bs = getComputedStyle(b);
      return { tag: ta.tagName, hint: ta.getAttribute('enterkeyhint'), h: Math.round(ta.getBoundingClientRect().height), sh: ta.scrollHeight, ch: ta.clientHeight, has: f.classList.contains('has'), well: cs.backgroundColor, ring: cs.boxShadow, outline: ts.outlineStyle, formOutline: cs.outlineStyle, btn: bs.backgroundColor, btnColor: bs.color, focused: document.activeElement === ta, value: ta.value, caret: ta.selectionStart, kept: !!ta.__kept };
    }, fsel);
    const rest = await look();
    check('reply_box_a_field_that_sends', rest.tag === 'TEXTAREA' && rest.hint === 'send' && rest.h === 36 && !rest.has && rest.btn === 'rgba(0, 0, 0, 0)', JSON.stringify(rest));
    await pf.tap(tsel);
    await sleep(300);
    const empty = await look();
    check('reply_box_no_outline_on_focus', empty.focused && empty.outline === 'none' && empty.formOutline === 'none' && /^rgb\(242, 242, 244\).* 2px inset$/.test(empty.ring) && /^rgb\(161, 161, 168\).* 1\.5px inset$/.test(rest.ring), JSON.stringify({ rest: rest.ring, focused: empty }));
    await pf.keyboard.type('Hi');
    await sleep(300);
    const woke = await look();
    check('send_button_wakes_with_words', !empty.has && woke.has && woke.btn === 'rgb(242, 242, 244)' && woke.btnColor === 'rgb(30, 30, 33)' && woke.h === 36, JSON.stringify({ empty: [empty.has, empty.btn], woke }));
    await shot(pf, 'desk-412-reply-words');
    // Word by word: the heights it goes through, up to four lines, then it scrolls inside.
    const hs = new Set([36]);
    for (const w of 'there is more to say about the first reminder than one line holds so it wraps and the box grows with each line until four lines show and the rest scrolls inside the box'.split(' ')) { await pf.keyboard.type(' ' + w); hs.add((await look()).h); }
    const full = await look();
    check('reply_box_grows_one_to_four_lines', JSON.stringify([...hs].sort((a, b) => a - b)) === JSON.stringify([36, 58, 80, 102]) && full.h === 102 && full.sh > full.ch, JSON.stringify({ heights: [...hs], full }));
    await shot(pf, 'desk-412-reply-grown');
    await pf.keyboard.press('ControlOrMeta+A');
    await pf.keyboard.press('Backspace');
    const cleared = await look();
    await pf.fill(tsel, 'one\ntwo\nthree');
    const lines = await look();
    check('reply_box_cleared_and_keeps_lines', !cleared.has && cleared.h === 36 && cleared.value === '' && lines.value === 'one\ntwo\nthree' && lines.h === 80, JSON.stringify({ cleared, lines }));
    // Typing through board refreshes.
    await pf.fill(tsel, '');
    await pf.tap(tsel);
    const words = 'Half a sentence long enough to wrap onto a second line';
    await pf.keyboard.type(words);
    await pf.evaluate((x) => { document.querySelector(x).__kept = 1; }, tsel);
    for (let i = 0; i < 8; i++) await pf.keyboard.press('ArrowLeft');
    const chipsBefore = await pf.evaluate(() => document.querySelector('#dk [data-dk-jump="waits"]').innerText.trim());
    const real0 = await pf.evaluate(() => window.__real);
    for (let n = 1; n <= 4; n++) {
      await pf.evaluate((k) => window.__refresh(k), n);
      await sleep(250);
      await pf.keyboard.type(String(n));
    }
    // And the hub's own pushes meanwhile, for a few seconds.
    await sleep(2500);
    const through = await look();
    const wantWords = words.slice(0, words.length - 8) + '1234' + words.slice(words.length - 8);
    const held = await pf.evaluate(() => document.querySelector('#dk [data-dk-jump="waits"]').innerText.trim());
    const real1 = await pf.evaluate(() => window.__real);
    check('typing_kept_across_board_refreshes', through.kept && through.focused && through.value === wantWords && through.caret === wantWords.length - 8 && through.has && through.h === 58 && held === chipsBefore, JSON.stringify({ through, held, chipsBefore, refreshes: 4, hubPushes: real1 - real0 }));
    await shot(pf, 'desk-412-reply-through-refreshes');
    // Let go of the field: the Desk draws the refreshes, the field again with its words, its arrow and its height.
    await pf.evaluate(() => window.scrollTo(0, 0));
    const hb = await pf.evaluate(() => { const r = document.getElementById('dk-calls').getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; });
    await pf.touchscreen.tap(hb.x, hb.y);
    const after = await until(() => pf.evaluate(({ x, b }) => {
      const chip = document.querySelector('#dk [data-dk-jump="waits"]').innerText.trim();
      if (chip === b) return null;
      const f = document.querySelector(x), ta = f.querySelector('textarea');
      return { chip, kept: !!ta.__kept, value: ta.value, has: f.classList.contains('has'), h: Math.round(ta.getBoundingClientRect().height), sh: ta.scrollHeight, ch: ta.clientHeight, btn: getComputedStyle(f.querySelector('button')).backgroundColor };
    }, { x: fsel, b: chipsBefore }), 5000);
    check('field_redrawn_with_its_words_state_and_height', !!after && !after.kept && after.value === wantWords && after.has && after.h === 58 && after.sh <= after.ch + 1 && after.btn === 'rgb(242, 242, 244)' && after.chip !== chipsBefore, JSON.stringify({ after, chipsBefore }));
    await c.close();
    check('reply_box_checks_sent_nothing', posts.length === before, JSON.stringify(posts.slice(before)));
    posts.length = before;
  }

  // ---------------------------------------------------------------- each call answered in place
  const answered = async (all = false) => (await (await fetch(`${base}/api/checkpoints${all ? '?all=1' : ''}`)).json()).checkpoints || [];
  const tapIn = async (key, sel) => { const s = `[data-dk-card="${key}"] ${sel}`; await p.waitForSelector(s, { timeout: 8000 }); await p.evaluate((x) => document.querySelector(x).scrollIntoView({ block: 'center' }), s); await p.tap(s); };
  const sentLine = (key) => until(() => p.evaluate((k) => { const e = document.querySelector(`[data-dk-sent="${k}"]`); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, key), 10000);
  const cpDone = (id) => until(async () => (await answered(true)).find((c) => c.id === id && c.state !== 'open') || null, 10000);
  await p.goto(`${PH}/#/desk`);
  await p.waitForSelector('#dk .dk-card', { timeout: 20000 });

  // A pick: B, by its row (the picture beside it compares; the row picks).
  await tapIn(`cp:${pick.id}`, '.i-pick .i-row[data-dk="pick"][data-k="1"]');
  check('pick_row_picks_not_compares', await p.evaluate(() => { const l = document.getElementById('gl-fs'); return !l || l.hidden; }));
  const pk = await cpDone(pick.id);
  const pkLine = await sentLine(`cp:${pick.id}`);
  check('pick_answered_at_the_hub', !!pk && pk.state === 'answered' && pk.answer && pk.answer.pick && pk.answer.pick.label === PICK.labels[1], JSON.stringify(pk && { state: pk.state, answer: pk.answer, by: pk.answered_by }));
  check('pick_card_one_line', !!pkLine && pkLine.includes(T('notice.answered')) && pkLine.includes(T('notice.youPicked', { said: 'B' })) && pkLine.includes('paper-boat'), pkLine);
  // An ask: its second option.
  const ask = cpOf('ask');
  await tapIn(`cp:${ask.id}`, '.i-row[data-dk="choice"][data-k="1"]');
  const ak = await cpDone(ask.id);
  check('ask_answered_at_the_hub', !!ak && ak.state === 'answered' && ak.answer && (ak.answer.option === ASK.options[1] || ak.answer.choice === 1), JSON.stringify(ak && ak.answer));
  check('ask_card_one_line', ((await sentLine(`cp:${ask.id}`)) || '').includes(T('pdesk.sent', { what: ASK.options[1] })));
  // An approve.
  const ap = cpOf('approve');
  await tapIn(`cp:${ap.id}`, '.i-row.pri[data-dk="approve"]');
  const apk = await cpDone(ap.id);
  check('approve_answered_at_the_hub', !!apk && apk.state !== 'open' && apk.state !== 'declined', JSON.stringify(apk && { state: apk.state, answer: apk.answer }));
  check('approve_card_one_line', ((await sentLine(`cp:${ap.id}`)) || '').includes(T('pdesk.sentApproved')));
  // A plan gate: its first choice, written in the brief.
  const gateAnswer = p.waitForResponse((r) => /\/api\/works\/answer$/.test(r.url()), { timeout: 15000 });
  await tapIn(`gate:${gateWork.id}`, '.i-row[data-dk="gate"][data-k="0"]');
  const ga = await gateAnswer.then(async (r) => ({ status: r.status(), body: await r.json().catch(() => ({})) }), () => null);
  const gateGone = await until(async () => { const w = ((await hub.state()).works || []).find((x) => x.id === gateWork.id); return w && !w.gate ? w : null; }, 10000);
  const brief = fs.readFileSync(path.join(hub.root, gateWork.project, 'BRIEF.md'), 'utf8');
  check('gate_answered_in_the_brief', !!gateGone && brief.includes(gateWork.gate.choices[0]) && /\[x\] Gate: Keep the old import format working\?/.test(brief), brief.split('\n').filter((l) => /Gate|Answer|chose/.test(l)).join(' | '));
  // Its session answers it as delivered (a line), or the hub says it is in the brief but did not reach the session (in the
  // demo it runs on a machine this check does not reach): the hub's words in a red band on the Desk (its card gone
  // with its gate, at the Desk's head), the card gone.
  if (ga && ga.status === 200) check('gate_card_one_line', ((await sentLine(`gate:${gateWork.id}`)) || '').includes(T('pdesk.sent', { what: gateWork.gate.choices[0] })));
  else {
    const toastText = await until(() => p.evaluate(() => { const t = document.querySelector('#dk .nt-band'); return t ? t.innerText : null; }), 5000);
    const gone = await until(() => p.evaluate((k) => !document.querySelector(`[data-dk-card="${k}"]`), `gate:${gateWork.id}`), 8000);
    check('gate_not_delivered_said', !!ga && /written in the brief/.test(ga.body.error || '') && (toastText || '').includes('written in the brief') && gone, JSON.stringify({ ga, toastText }));
  }
  // A question in its chat: its second suggested answer.
  const jg = row('jump-game');
  await tapIn(`s:${jg.key}`, '.i-row[data-dk="reply"][data-k="1"]');
  check('question_card_one_line', ((await sentLine(`s:${jg.key}`)) || '').includes('Try 90 ms in the next build'));
  // A dialog in its tab: Yes.
  const sb = row('site-builder');
  await tapIn(`s:${sb.key}`, '.i-row[data-dk="reply"][data-k="0"]');
  check('dialog_card_one_line', ((await sentLine(`s:${sb.key}`)) || '').includes(T('pdesk.sent', { what: 'Yes' })));
  // The person's draft: sent.
  const lp = row('letter-press');
  await tapIn(`s:${lp.key}`, '.i-row.pri[data-dk="draft-send"]');
  check('draft_card_one_line', ((await sentLine(`s:${lp.key}`)) || '').includes(T('pdesk.sentDraft')));
  // Back to you: a reply typed in its field.
  const rm = row('reel-maker');
  await tapIn(`s:${rm.key}`, '.dk-say textarea');
  await p.keyboard.type('Put the music on the second track');
  await p.keyboard.press('Enter');
  check('back_card_one_line', ((await sentLine(`s:${rm.key}`)) || '').includes('Put the music on the second track'));
  const typed = await until(() => { const t = board.typed(); return t['jump-game'].sent.length && t['site-builder'].keys.length && t['letter-press'].sent.length && t['reel-maker'].sent.length ? t : null; }, 10000) || board.typed();
  check('question_reached_its_session', JSON.stringify(typed['jump-game'].sent) === JSON.stringify(['Try 90 ms in the next build']), JSON.stringify(typed['jump-game']));
  check('dialog_answered_with_its_keys', JSON.stringify(typed['site-builder'].keys) === JSON.stringify(['enter']), JSON.stringify(typed['site-builder']));
  check('draft_sent_as_typed', JSON.stringify(typed['letter-press'].sent) === JSON.stringify(['add the footer to every page, not just the first']) && typed['letter-press'].typed === '', JSON.stringify(typed['letter-press']));
  check('back_reply_reached_its_session', JSON.stringify(typed['reel-maker'].sent) === JSON.stringify(['Put the music on the second track']), JSON.stringify(typed['reel-maker']));
  // A check only the person can prove (docs/CHECKER.md, by hand): Not right with no note is refused here, nothing
  // posted; a note, then Proven by me: the hub's record says proven by the person, the card one line.
  const handKey = `hand:${handWork.id}:0`;
  const nPosts = posts.length;
  await tapIn(handKey, '[data-dk="prove"][data-dk-v="failed"]');
  // Said under the box it is about, in red (docs/NOTIFICATIONS.md, a nudge).
  const noNote = await until(() => p.evaluate(() => { const t = document.querySelector('#dk .nt-under.bad, #dk .nt-band.nudge'); return t ? t.innerText : null; }), 4000);
  check('hand_not_right_needs_a_note', (noNote || '').includes(T('desk.proofNeedsNote')) && posts.length === nPosts, JSON.stringify({ noNote, posts: posts.slice(nPosts) }));
  await shot(p, 'desk-412-hand-call');
  // Its note (by hand) on one centre with its photo button, as tall as it (it was 54 px beside the 46 px button), at
  // 412 and 360, dark and light.
  {
    const card = `#dk [data-dk-card="${handKey}"]`;
    const S = { box: `${card} .pf-note`, field: `${card} .pf-note input`, btns: [`${card} .pf-photo`], row: `${card} .pf-say` };
    const h0 = await centres(p, S);
    await p.focus(S.field);
    const ho = await p.evaluate((x) => { const i = document.querySelector(x); return { focused: document.activeElement === i, outline: getComputedStyle(i).outlineStyle }; }, S.field);
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    check('hand_note_no_outline_on_focus', ho.focused && ho.outline === 'none', JSON.stringify(ho));
    check('hand_note_one_centre_412_dark', oneCentre(h0, true), JSON.stringify(h0));
    console.log(`MEASURE  the by-hand note at 412: centres box ${h0 && h0.boxCy}, words ${h0 && h0.wordsCy}, photo button ${h0 && h0.btns[0] && h0.btns[0].cy}; the box ${h0 && h0.boxH} px tall`);
    for (const [W, H, theme] of [[360, 800, 'dark'], [412, 915, 'light'], [360, 800, 'light']]) {
      const { c: ch, p: ph } = await opened(W, H, '#/desk', theme === 'light' ? LIGHT : null);
      await ph.evaluate((x) => { const e = document.querySelector(x); if (e) e.scrollIntoView({ block: 'center' }); }, S.box);
      await sleep(200);
      const h1 = await centres(ph, S);
      check(`hand_note_one_centre_${W}_${theme}`, oneCentre(h1, true), JSON.stringify(h1));
      if (W === 412) await shot(ph, `desk-412-${theme}-hand-note`);
      await ch.close();
    }
  }
  await tapIn(handKey, '.pf-note input');
  await p.keyboard.type('Instant on my phone');
  await p.keyboard.press('Enter');
  await tapIn(handKey, '[data-dk="prove"][data-dk-v="proven"]');
  const handDone = await until(async () => { const w = ((await hub.state()).works || []).find((x) => x.id === handWork.id); const pr = w && w.checks[0].proof; return pr && pr.state === 'proven' && pr.person && pr.person.note === 'Instant on my phone' && pr.person.by === 'phone' ? pr : null; }, 10000);
  check('hand_proven_by_me_reaches_the_hub', !!handDone, JSON.stringify(handDone));
  check('hand_card_one_line', ((await sentLine(handKey)) || '').includes(T('desk.proofProvenToast', { text: handWork.checks[0].text })));
  const viaRoutes = [...new Set(posts.map((x) => x.path))].sort().join(' ');
  check('answers_through_the_existing_routes', viaRoutes === '/api/checkpoints/answer /api/desk/draft /api/desk/reply /api/works/answer /api/works/prove', viaRoutes);
  const left = await p.evaluate(() => ({ badge: (document.querySelector('#bnav [data-pnav="desk"] .pn-badge') || {}).textContent || '', cards: document.querySelectorAll('#dk [data-dk-card]').length, keys: [...document.querySelectorAll('#dk [data-dk-card]')].map((e) => `${e.dataset.dkCard} ${e.querySelector('.dk-q, .dk-back, .dk-note') ? e.querySelector('.dk-q, .dk-back, .dk-note').innerText : ''}`), lines: document.querySelectorAll('#dk [data-dk-sent]').length }));
  // A gate's answer that did not reach its session leaves that session asking: the hub lists it as its own call, rightly.
  const still = ga && ga.status === 200 ? [] : [`s:${gateWork.project}/`];
  const leftOk = left.keys.length === still.length && left.keys.every((k, i) => k.startsWith(still[i])) && left.badge === (still.length ? String(still.length) : '');
  check('count_goes_down', leftOk && left.lines === (ga && ga.status === 200 ? 9 : 8), JSON.stringify(left));
  await p.evaluate(() => window.scrollTo(0, 0));
  await shot(p, 'desk-412-answered');
  // A notification for a call answered already (its close missed): "Already answered", with what is left (the
  // gate's session when its answer did not reach it), else "Nothing else needs you"; then the Desk tab, the Desk.
  await p.evaluate((h) => { location.hash = h; }, landing({ id: `cp:${pick.id}`, checkpoint: { id: pick.id, kind: 'pick' } }).hash);
  const said = await until(async () => { const x = await oneAt(p); return x && x.said ? x : null; }, 6000);
  // What is left on the board by now (a session that asked meanwhile too): its first call alone, counted of the badge's number.
  const leftN = said ? Number(said.badge || 0) : -1;
  check('alert_for_an_answered_call_says_so', !!said && said.said === T('pdesk.oneAnswered') && (said.key ? said.cards === 1 && said.hint === T('pdesk.oneHint') && said.n === (leftN === 1 ? T('pdesk.oneOnly') : nOf(1, leftN)) : said.end === T('pdesk.oneDone')), JSON.stringify(said));
  await shot(p, 'one-412-answered-elsewhere');
  await p.tap('#bnav [data-pnav="desk"]');
  await until(async () => (await deskBack(p)).desk, 5000);

  // ---------------------------------------------------------------- Accept, then Reopen
  await p.evaluate(() => document.getElementById('dk-accept').scrollIntoView());
  await p.tap(`[data-dk="accept"][data-dk-work="${readyWork.id}"]`);
  const acc = await until(async () => ((await hub.state()).works || []).find((w) => w.id === readyWork.id && w.state === 'accepted'), 10000);
  check('accept_reaches_the_hub', !!acc && acc.accepted && acc.accepted.by === 'phone', JSON.stringify(acc && acc.accepted));
  // Done today after Working, folded on load (2026-12-15: "it should be collapsed, it's secondary info"): its head, its
  // count and a chevron, no line under it; a press opens it, a press folds it again.
  const doneFold = () => p.evaluate(() => {
    const h = document.getElementById('dk-done'), m = document.getElementById('dk-moving'), b = h && h.querySelector('[data-dk="done-fold"]');
    const sec = h && h.closest('.dk-sec');
    return h ? { head: h.innerText.replace(/\s+/g, ' ').trim(), expanded: b ? b.getAttribute('aria-expanded') : null, chev: !!(b && b.querySelector('svg')), lines: sec ? sec.querySelectorAll('.dk-dl, .dk-acc, [data-dk-accepted]').length : -1, below: !!m && !!(m.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING) } : null;
  });
  const fd0 = await until(async () => { const f = await doneFold(); return f && f.head === `${T('desk.doneToday')} · 1` ? f : null; }, 10000);
  check('done_today_folded_under_working', !!fd0 && fd0.expanded === 'false' && fd0.chev && fd0.lines === 0 && fd0.below, JSON.stringify(fd0 || await doneFold()));
  await p.evaluate(() => { const h = document.getElementById('dk-moving'); const s = document.querySelector('#dk .dk-sum'); window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - (s ? s.getBoundingClientRect().height + 10 : 10)); });
  await shot(p, 'desk-412-done-today-folded');
  await p.tap('#dk-done [data-dk="done-fold"]');
  const fd1 = await until(async () => { const f = await doneFold(); return f && f.expanded === 'true' && f.lines === 1 ? f : null; }, 5000);
  await p.tap('#dk-done [data-dk="done-fold"]');
  const fd2 = await until(async () => { const f = await doneFold(); return f && f.expanded === 'false' && f.lines === 0 ? f : null; }, 5000);
  check('done_today_opens_and_folds_on_a_press', !!fd1 && !!fd2, JSON.stringify({ fd1, fd2 }));
  await p.tap('#dk-done [data-dk="done-fold"]');
  const accLine = await until(() => p.evaluate((id) => { const e = document.querySelector(`[data-dk-accepted="${id}"]`); return e ? e.innerText.replace(/\s+/g, ' ') : null; }, readyWork.id), 10000);
  // Nothing ready now: no "0 to accept" chip, no Ready to accept section, the accepted line under "Done today · 1".
  const accHead = await p.evaluate(() => ({ head: ((document.getElementById('dk-done') || {}).innerText || '').replace(/\s+/g, ' ').trim(), ready: !!document.getElementById('dk-accept'), chip: !!document.querySelector('#dk [data-dk-jump="accept"]') }));
  check('accepted_line_with_reopen', !!accLine && /Accepted at \d\d:\d\d · Reopen/.test(accLine) && !(await p.$(`.dk-acc[data-dk-work="${readyWork.id}"]`)) && accHead.head === `${T('desk.doneToday')} · 1` && !accHead.ready && !accHead.chip, JSON.stringify({ accLine, accHead }));
  await p.evaluate(() => { const h = document.getElementById('dk-done'); const s = document.querySelector('#dk .dk-sum'); window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - (s ? s.getBoundingClientRect().height + 10 : 10)); });
  await shot(p, 'desk-412-accepted');
  await p.tap(`[data-dk="reopen"][data-dk-work="${readyWork.id}"]`);
  const re = await until(async () => ((await hub.state()).works || []).find((w) => w.id === readyWork.id && w.state === 'ready'), 10000);
  const back = await until(() => p.$(`.dk-acc[data-dk-work="${readyWork.id}"] [data-dk="accept"]:not([disabled])`), 10000);
  check('reopen_takes_it_back', !!re && !!back, JSON.stringify({ atHub: !!re, acceptBack: !!back, state: (((await hub.state()).works || []).find((w) => w.id === readyWork.id) || {}).state, toast: await p.evaluate(() => { const t = document.getElementById('toast'); return t && !t.hidden ? t.innerText : null; }) }));

  // ---------------------------------------------------------------- done by itself, a compact line under Done today
  // Its worker ticks the plan's last step (docs/CHECKER.md section 7): run in its project's folder with nothing to
  // merge, it is done by itself once its plan changed since the Reopen. Under Done today it is one compact line (its
  // headline, "Done at hh:mm · Reopen", What was done), opened in place into its card, Less back to its line; Reopen
  // from its line puts it back on Ready to accept.
  {
    const wf = path.join(hub.root, readyWork.project, 'BRIEF.md');
    const md0 = fs.readFileSync(wf, 'utf8');
    fs.writeFileSync(wf, md0.replace('- [ ] Do: Tell the testers once you accept it', `- [x] Do: Tell the testers once you accept it\n  - Proof: told in the testers' channel (${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')})`));
    const dn = await until(async () => ((await hub.state()).works || []).find((w) => w.id === readyWork.id && w.state === 'accepted' && w.autoDone), 15000);
    const dl = `#dk .dk-dl[data-dk-done="${readyWork.id}"]`;
    const line = await until(() => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const h = e.closest('.dk-sec') && e.closest('.dk-sec').querySelector('h2.dk-h'); return { t: e.innerText.replace(/\s+/g, ' ').trim(), r: (e.querySelector('.dl-r') || {}).innerText || '', h: h ? h.innerText.replace(/\s+/g, ' ').trim() : '', ht: Math.round(e.getBoundingClientRect().height), card: !!document.querySelector(`#dk article.dk-acc[data-dk-work="${e.dataset.dkDone}"]`) }; }, dl), 10000);
    check('done_by_itself_compact_line', !!dn && !!line && !line.card && line.h === `${T('desk.doneToday')} · 1` && !!line.r && new RegExp(`${T('desk.doneAt', { time: '\\d\\d:\\d\\d' })} · ${T('desk.reopen')}`).test(line.t) && line.t.includes(T('desk.whatWasDone')) && line.ht <= 110, JSON.stringify({ dn: !!dn, line }));
    await p.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), dl);
    await shot(p, 'desk-412-done-line');
    await p.tap(`${dl} [data-dk="acc-open"]`);
    const opened = await until(() => p.$(`#dk article.dk-acc[data-dk-work="${readyWork.id}"] .dk-donel [data-dk="reopen"]`), 5000);
    check('done_line_opens_in_place_into_its_card', !!opened && !(await p.$(dl)) && !(await p.$(`#dk article.dk-acc[data-dk-work="${readyWork.id}"] [data-dk="accept"]`)));
    await p.tap(`#dk article.dk-acc[data-dk-work="${readyWork.id}"] [data-dk="acc-open"]`);
    check('done_card_less_back_to_its_line', !!(await until(() => p.$(dl), 5000)) && !(await p.$(`#dk article.dk-acc[data-dk-work="${readyWork.id}"]`)));
    // Its plan as it was, then Reopen from its line: Ready to accept with Accept, as the checks below want it.
    fs.writeFileSync(wf, md0);
    await sleep(2500);
    await p.tap(`${dl} [data-dk="reopen"]`);
    const re2 = await until(async () => ((await hub.state()).works || []).find((w) => w.id === readyWork.id && w.state === 'ready'), 10000);
    const back2 = await until(() => p.$(`.dk-acc[data-dk-work="${readyWork.id}"] [data-dk="accept"]:not([disabled])`), 10000);
    check('done_line_reopen_back_to_ready', !!re2 && !!back2);
  }

  // ---------------------------------------------------------------- the proofs (docs/CHECKER.md; the checker picture C)
  // The Ready card's tiles where its checks were; a tap opens the proof full screen: its picture through the person's
  // route, the checker's reading, what the worker says, Accept the work; a photo saved through the composer's route
  // and Not right: the hub's record keeps the checker's verdict and says the person's; nothing gates on it.
  {
    const tile = `.dk-acc[data-dk-work="${readyWork.id}"] .pf-tile[data-dk="proof"]`;
    await p.goto(`${PH}/#/desk`);
    await p.waitForSelector(tile, { timeout: 15000 });
    await p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), tile);
    const tl = await p.evaluate((s) => { const t = document.querySelector(s); const img = t.querySelector('img'); return { label: t.getAttribute('aria-label'), k: t.querySelector('.pf-k').innerText, img: !!img, by: (t.closest('.dk-acc').querySelector('.pf-by') || {}).innerText || '' }; }, tile);
    const loaded = await until(() => p.evaluate((s) => { const i = document.querySelector(`${s} img`); return i && i.complete && i.naturalWidth > 0; }, tile), 8000);
    check('ready_card_tile_with_its_picture', tl.label === T('desk.proofTileA11y', { kind: 'Picture', state: 'proven', text: readyWork.checks[0].text }) && tl.img && !!loaded && /^By the checker/.test(tl.by), JSON.stringify(tl));
    const f2 = await fit(p);
    check('tiles_nothing_cut_at_412', f2.scroll <= f2.W && !f2.bad.length, JSON.stringify(f2));
    await shot(p, 'desk-412-tiles');
    await p.tap(tile);
    const page = await until(() => p.evaluate(() => { const e = document.getElementById('dk-pf'); return e && !e.hidden && document.getElementById('dk').hidden ? { hash: location.hash, bar: document.getElementById('pbar').innerText.replace(/\s+/g, ' '), h: (e.querySelector('.pf-h') || {}).innerText, pics: [...e.querySelectorAll('.pf-big-pics img')].map((i) => i.complete && i.naturalWidth > 0), box: (e.querySelector('.pf-box') || {}).innerText || '', worker: [...e.querySelectorAll('.pf-worker')].map((x) => x.innerText), acc: !!e.querySelector('[data-dk="accept"]:not([disabled])'), scroll: document.documentElement.scrollWidth, W: document.documentElement.clientWidth } : null; }), 8000);
    check('proof_opens_full_screen', !!page && /^#\/desk\/proof\//.test(page.hash) && page.bar.includes(readyWork.projectName) && page.bar.includes(T('desk.proofOfN', { n: 1, of: 1 })) && page.h === readyWork.checks[0].text && page.scroll <= page.W, JSON.stringify(page));
    check('proof_shows_the_checkers_pictures_and_reading', !!page && page.pics.length === 2 && page.pics.every(Boolean) && page.box.includes(T('desk.proofReading', { reading: 'Both show the units picked; no other difference' })), JSON.stringify(page && { pics: page.pics, box: page.box }));
    check('proof_shows_what_the_worker_says', !!page && page.worker.length === 1 && /slowest 41 s/.test(page.worker[0]), JSON.stringify(page && page.worker));
    check('proof_accept_the_work_there', !!page && page.acc);
    await shot(p, 'proof-412');
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await shot(p, 'proof-412-foot');
    // A photo, then Not right.
    await p.setInputFiles('#dk-pf input[data-dk-photo]', { name: 'widget-on-phone.png', mimeType: 'image/png', buffer: png(240, 160, (x, y) => (x > 60 && x < 180 && y > 30 && y < 130 ? [48, 209, 88] : [30, 30, 33])) });
    const photoOn = await until(() => p.evaluate(() => { const l = document.querySelector('#dk-pf .pf-photo'); return l && l.classList.contains('on') ? l.innerText : null; }), 8000);
    check('photo_saved_through_the_composers_route', (photoOn || '').includes('widget-on-phone.png'), photoOn);
    await p.tap('#dk-pf [data-dk="prove"][data-dk-v="failed"]');
    const nr = await until(async () => { const w = ((await hub.state()).works || []).find((x) => x.id === readyWork.id); const pr = w && w.checks[0].proof; return pr && pr.state === 'failed' && pr.person && pr.person.photo && pr.checker.verdict === 'proven' ? { pr, state: w.state } : null; }, 10000);
    check('not_right_with_a_photo_reaches_the_hub', !!nr, JSON.stringify(nr));
    check('nothing_gates_on_proofs_still_ready', !!nr && nr.state === 'ready', JSON.stringify(nr && nr.state));
    const said2 = await until(() => p.evaluate(() => { const y = document.querySelector('#dk-pf .pf-you'); const ph = document.querySelector('#dk-pf .pf-big-pics.n1 img[alt]'); return y ? { you: y.innerText, photo: !!ph && ph.complete && ph.naturalWidth > 0 } : null; }), 8000);
    check('not_right_said_on_the_page_with_the_photo', !!said2 && said2.you.startsWith('You said not right at') && said2.photo, JSON.stringify(said2));
    await p.evaluate(() => window.scrollTo(0, 0));
    await shot(p, 'proof-412-not-right');
    await p.tap('#pbar [data-act="pn-back"]');
    const tileNow = await until(() => p.evaluate((s) => { const t = document.querySelector(s); return t && !document.getElementById('dk').hidden ? t.getAttribute('aria-label') : null; }, tile), 8000);
    check('back_to_the_desk_tile_says_failed', (tileNow || '').startsWith('Picture, failed'), tileNow);
    await shot(p, 'desk-412-tiles-after');
  }

  // ---------------------------------------------------------------- a session's chat
  const unsigned = await phoneFetch(board.standin, `${PH}/api/desk/chat?key=${encodeURIComponent(rm.key)}`);
  check('chat_refused_to_a_phone_not_signed_in', unsigned.status === 401, String(unsigned.status));
  const chatAnswers = [];
  p.on('response', (r) => { if (/\/api\/desk\/chat\?/.test(r.url())) chatAnswers.push(r.status()); });
  // Its card went to a line once answered: the chat opens from a working session's Moving line, or from a fresh board's Read it all.
  const { c: cc, p: pc } = await opened(412, 915, '#/desk', null).catch(() => ({}));
  if (pc) {
    pc.on('response', (r) => { if (/\/api\/desk\/chat\?/.test(r.url())) chatAnswers.push(r.status()); });
    const card = await pc.$(`[data-dk-card="s:${rm.key}"] [data-dk="chat"]`);
    if (card) await card.tap(); else await pc.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; b.dataset.dkLast = '1'; document.getElementById('dk').appendChild(b); b.click(); }, rm.key);
    const ch = await until(() => pc.evaluate(() => { const its = document.querySelectorAll('#dk-ch .ch-it'); const me = document.querySelectorAll('#dk-ch .ch-me'); return its.length && me.length ? { its: its.length, me: me.length } : null; }), 15000);
    check('chat_opens_as_bubbles', !!ch && chatAnswers.includes(200), JSON.stringify({ ch, chatAnswers }));
    const look = await pc.evaluate(() => {
      const me = document.querySelector('#dk-ch .ch-me .bb'), it = document.querySelector('#dk-ch .ch-it .bb');
      const bar = document.getElementById('pbar').getBoundingClientRect();
      return { meRight: Math.round(me.getBoundingClientRect().right), itLeft: Math.round(it.getBoundingClientRect().left), W: document.documentElement.clientWidth, meBg: getComputedStyle(me).backgroundColor, itBg: getComputedStyle(it).backgroundColor, barTop: Math.round(bar.top), title: document.querySelector('#pbar .dk-cht') ? document.querySelector('#pbar .dk-cht').innerText.replace(/\s+/g, ' ') : '', trace: !!document.querySelector('#pbar .dk-trace') };
    });
    check('chat_bubbles_his_right_its_left', look.meRight >= look.W - 20 && look.itLeft <= 20 && look.meBg !== look.itBg && look.barTop === 0 && look.title.includes('reel-maker') && look.trace, JSON.stringify(look));
    await shot(pc, 'desk-412-chat');
    // At its end the newest message sits just over the box (no empty room between), its foot in view, and the box has
    // no ring around it, nor an outline once tapped.
    const rest = await chatFoot(pc);
    check('chat_newest_just_over_its_box', chatFootOk(rest), JSON.stringify(rest));
    await pc.tap('#dk-ch-foot textarea');
    const typing = await chatFoot(pc);
    check('chat_box_no_outline_when_tapped', typing.outline === 'none' && typing.ring === 'none' && endGapOk(typing.gap), JSON.stringify(typing));
    await pc.keyboard.type('Fade the music out at the end');
    await pc.keyboard.press('Enter');
    const said = await until(() => { const t = board.typed()['reel-maker'].sent; return t.includes('Fade the music out at the end') ? t : null; }, 10000);
    check('chat_line_reaches_its_session', !!said, JSON.stringify(board.typed()['reel-maker']));
    const shown = await until(() => pc.evaluate(() => [...document.querySelectorAll('#dk-ch .ch-me')].some((e) => e.innerText.includes('Fade the music out at the end'))), 8000);
    check('chat_line_shown_at_once', !!shown);
    await pc.evaluate(() => window.ravenryBack());
    const backTo = await until(() => pc.evaluate(() => !document.getElementById('dk').hidden && document.querySelector('#bnav .pn-d.on').dataset.pnav === 'desk'), 5000);
    check('back_closes_the_chat', !!backTo);
    await cc.close();
  }
  // ---------------------------------------------------------------- the chat while its session works (desk-chat-check.mjs)
  // Its bubble on Send, its step, tool and seconds, the reply in its place, gone with no reply, at 412 and 360.
  await chatChecks({ board, ctx: (w, h) => ctx(w, h), url: (hash) => `${PH}/?k=${encodeURIComponent(KEY)}${hash}`, check, shot });

  // ---------------------------------------------------------------- Trace (the trace picture A)
  {
    const fx = writeTraceFixture(hub);
    const trKey = `${readyWork.project}/${(st0.projects.find((x) => x.id === readyWork.project).sessions[0] || {}).surfaceId}`;
    // The board has read it: the work is ready again, its session at rest, the route lists its calls.
    const fed = await until(async () => {
      const x = await hub.state();
      const w = (x.works || []).find((k) => k.id === readyWork.id);
      if (!w || w.state !== 'ready') return null;
      // Its session read again from the fixture's records (its turn ended minutes ago), not still the demo's
      // "stale" of days before: the Trace's head says what the board's state says.
      const ss = ((x.projects || []).find((k) => k.id === readyWork.project) || { sessions: [] }).sessions[0];
      if (!ss || ss.state === 'stale' || !ss.since || Date.now() - Date.parse(ss.since) > 3 * 3600000) return null;
      const r = await fetch(`${base}/api/desk/trace?key=${encodeURIComponent(trKey)}`);
      const j = await r.json();
      return j.calls && j.calls.length === fx.calls ? j : null;
    }, 20000);
    check('trace_route_reads_the_work', !!fed && fed.plan && fed.plan.steps.length === 3 && fed.title === readyWork.title, JSON.stringify(fed && { steps: fed.plan && fed.plan.steps.length, calls: fed.calls.length, title: fed.title }));
    // The fixture meets the rule's edges on every run: step 1's commit in the minute after its Proof's, step 2's picture exactly on the minute after its Proof's.
    if (fed) {
      const cm = fed.calls.find((x) => x.kind === 'commit' && x.arg === '0b2c4d1'), pc = fed.calls.find((x) => x.kind === 'shot');
      const [s1, s2] = fed.plan.steps.map((x) => Date.parse(x.at));
      check('trace_fixture_on_the_minute_edges', !!cm && !!pc && Date.parse(cm.at) >= s1 + 60000 && Date.parse(pc.at) === s2 + 60000, JSON.stringify({ commit: cm && cm.at, pic: pc && pc.at, steps: fed.plan.steps.map((x) => x.at) }));
    }
    const unsignedT = await phoneFetch(board.standin, `${PH}/api/desk/trace?key=${encodeURIComponent(trKey)}`);
    check('trace_refused_to_a_phone_not_signed_in', unsignedT.status === 401, String(unsignedT.status));

    const { c, p: pt } = await opened(412, 915);
    const gets = [];
    pt.on('response', (r) => { if (/\/api\/desk\/(trace|chat)\?/.test(r.url())) gets.push(`${new URL(r.url()).pathname} ${new URL(r.url()).searchParams.get('key')} ${r.status()}`); });
    const trOpen = () => pt.evaluate(() => !document.getElementById('dk-tr').hidden && document.getElementById('dk').hidden && document.querySelectorAll('#dk-tr .tr-step').length > 0);
    const viaCard = async () => {
      const link = `.dk-acc[data-dk-work="${readyWork.id}"] a.dk-lk`;
      await pt.waitForSelector(link, { timeout: 10000 });
      await pt.evaluate((x) => document.querySelector(x).scrollIntoView({ block: 'center' }), link);
      await sleep(200);
      const y = await pt.evaluate(() => window.scrollY);
      await pt.tap(link);
      await until(trOpen, 8000);
      return y;
    };
    // The Ready card's Trace link opens the page, the Desk still lit in the bottom bar.
    const cardY = await viaCard();
    const look = await pt.evaluate(() => ({
      hash: location.hash, nav: (document.querySelector('#bnav .pn-d.on') || {}).dataset?.pnav, bar: document.querySelector('#pbar .dk-cht') ? document.querySelector('#pbar .dk-cht').innerText.replace(/\s+/g, ' ') : '',
      chat: !!document.querySelector('#pbar [data-dk="chat"]'), status: (document.querySelector('#dk-tr .tr-st') || {}).innerText || '',
    }));
    check('trace_link_opens_the_page', /^#\/desk\/trace\//.test(look.hash) && look.nav === 'desk' && look.bar.includes(readyWork.projectName) && look.bar.includes(readyWork.title) && look.chat && /^TRACE/i.test(look.status.trim()) && look.status.includes('Opus 5.5') && look.status.includes('61k of 1M') && gets.some((g) => g.startsWith(`/api/desk/trace ${trKey} 200`)), JSON.stringify({ look, gets }));
    // The steps in order, each with its calls, its proof; what was asked, the last reply, where it is.
    const steps = await pt.evaluate(() => [...document.querySelectorAll('#dk-tr .tr-step')].map((e) => ({ k: e.querySelector('.k').firstChild.textContent.trim(), right: e.querySelector('.k span').innerText.trim(), t: e.querySelector('.t') ? e.querySelector('.t').innerText : '', pv: e.querySelector('.tr-pv') ? e.querySelector('.tr-pv').innerText.trim() : '', calls: [...e.querySelectorAll('.tr-c')].map((x) => x.querySelector('.l').innerText.replace(/\s+/g, ' ').trim()) })));
    const plan = fed.plan.steps;
    check('trace_shows_the_steps_in_order', steps.length === 3 && steps.every((x, i) => x.t === plan[i].text) && steps.map((x) => x.k).join('|') === [T('ptrace.kindDo'), T('ptrace.kindDone'), T('ptrace.kindDo')].join('|') && steps[0].pv === 'Committed 0b2c4d1' && steps[1].pv === 'Switched 10 times, slowest 41 s' && /^7 calls · done \d\d:\d\d$/.test(steps[0].right) && steps[2].right === T('ptrace.afterAccept'), JSON.stringify(steps.map(({ calls, ...x }) => x)));
    const want0 = ['app/settings/Units.kt 48 lines', '"unit" in widget/ 6 files', 'widget/WeatherWidget.kt 212 lines', 'widget/WeatherWidget.kt +18 -4', 'widget/UnitsReceiver.kt new, 42 lines', './gradlew :widget:test 23 passed', '0b2c4d1 Widget reads the units setting'];
    check('trace_shows_the_calls_under_each_step', JSON.stringify(steps[0].calls) === JSON.stringify(want0) && steps[1].calls.length === 7 && steps[1].calls[0].endsWith('3 of 10 late') && steps[1].calls[6].startsWith('shots/widget-units.png') && steps[2].calls.length === 0, JSON.stringify(steps.map((x) => x.calls)));
    const rest = await pt.evaluate(() => ({
      you: (document.querySelector('#dk-tr .tr-you') || {}).innerText || '', why: [...document.querySelectorAll('#dk-tr .why')].map((e) => e.innerText),
      pic: (() => { const i = document.querySelector('#dk-tr img.tr-pic'); return i ? { ok: i.complete && i.naturalWidth > 0, src: i.getAttribute('src') } : null; })(),
      end: (document.querySelector('#dk-tr .tr-end') || {}).innerText || '', now: (document.querySelector('#dk-tr .tr-now') || {}).innerText || '',
      foot: [...document.querySelectorAll('#dk-tr .tr-foot .dk-lk')].map((e) => e.innerText.trim()),
    }));
    // Idle since its time of day when that was today, else for how long (desk-view.js traceState): its turn ended about
    // 35 minutes before the board started, yesterday on a board started in a day's first half hour.
    const restSince = Date.parse((((await hub.state()).projects || []).find((k) => k.id === readyWork.project) || { sessions: [] }).sessions[0]?.since || '');
    const idleWords = Number.isFinite(restSince) && new Date(restSince).toDateString() !== new Date().toDateString() ? /^Idle for \d[^.]*\. Nothing is running\.$/ : /^Idle since \d\d:\d\d\. Nothing is running\.$/;
    check('trace_starts_with_the_ask_ends_with_the_reply', rest.you.includes(T('ptrace.startedIt')) && rest.end.startsWith(T('ptrace.lastReply')) && rest.end.includes('Two commits on this Mac') && idleWords.test(rest.now.trim()) && JSON.stringify(rest.foot) === JSON.stringify([T('ptrace.liveScreen'), T('ptrace.sayInChat')]) && JSON.stringify(rest.why) === JSON.stringify(['Refresh the widget when the setting changes, not on the hourly tick']), JSON.stringify(rest));
    await until(() => pt.evaluate(() => { const i = document.querySelector('#dk-tr img.tr-pic'); return i && i.complete && i.naturalWidth > 0; }), 5000);
    check('trace_shows_the_picture_it_looked_at', !!(await pt.evaluate(() => { const i = document.querySelector('#dk-tr img.tr-pic'); return i && i.complete && i.naturalWidth > 0; })), JSON.stringify(rest.pic));
    // Like the chat, it opens at the newest: the foot in view, its picture loaded and all.
    await sleep(300);
    const foot = await pt.evaluate(() => { const r = document.querySelector('#dk-tr .tr-end').getBoundingClientRect(); return { y: window.scrollY, h: document.documentElement.scrollHeight, vh: window.innerHeight, endTop: Math.round(r.top), endBottom: Math.round(r.bottom) }; });
    check('trace_opens_at_the_newest', foot.y > 0 && foot.vh + foot.y >= foot.h - 40 && foot.endTop >= 0 && foot.endTop < foot.vh, JSON.stringify(foot));
    // Read only: no field, no key, no tab anywhere on the screen; nothing cut.
    const ro = await pt.evaluate(() => {
      const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
      return {
        fields: [...document.querySelectorAll('input, textarea, select, [contenteditable="true"]')].filter(vis).length,
        forms: document.querySelectorAll('#dk-tr form, #dk-tr .dk-say').length,
        keys: [...document.querySelectorAll('.kb, .keys, [data-key], [data-keys], .tr-keysbar')].filter(vis).length,
        tabs: [...document.querySelectorAll('[role="tab"], [role="tablist"]')].filter(vis).length,
        hand: /hand-off/i.test(document.getElementById('dk-tr').innerText),
        scroll: document.documentElement.scrollWidth, W: document.documentElement.clientWidth,
      };
    });
    check('trace_is_read_only', ro.fields === 0 && ro.forms === 0 && ro.keys === 0 && ro.tabs === 0 && !ro.hand, JSON.stringify(ro));
    check('trace_nothing_cut_at_412', ro.scroll <= ro.W, JSON.stringify(ro));
    await pt.evaluate(() => window.scrollTo(0, 0));
    await shot(pt, 'trace-412-top');
    // A tap on a call opens its output in place; Whole output the rest.
    const runLine = '#dk-tr [data-tr-step="2"] .tr-c[data-tr-call]:first-child > .l';
    await pt.evaluate((x) => document.querySelector(x).scrollIntoView({ block: 'center' }), runLine);
    await pt.tap(runLine);
    const out = await until(() => pt.evaluate(() => { const o = document.querySelector('#dk-tr [data-tr-step="2"] .tr-c.open'); return o ? { pre: o.querySelector('pre').innerText, meta: (o.querySelector('.meta') || {}).innerText || '', whole: !!o.querySelector('[data-tr-whole]'), exp: o.querySelector('.l').getAttribute('aria-expanded') } : null; }), 5000);
    check('tapping_a_call_opens_its_output', !!out && out.pre.includes('switch  3  C to F   widget 58 min  LATE') && out.pre.includes('...') && /^Ran at \d\d:\d\d · 41 s$/.test(out.meta) && out.whole && out.exp === 'true', JSON.stringify(out));
    await pt.evaluate(() => { const e = document.querySelector('[data-tr-step="2"]'); const top = document.getElementById('pbar').getBoundingClientRect().height + document.getElementById('dk-tr-st').getBoundingClientRect().height; window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - top - 12); });
    await sleep(250);
    await shot(pt, 'trace-412-call');
    await pt.tap('#dk-tr [data-tr-whole]');
    const whole = await until(() => pt.evaluate(() => { const o = document.querySelector('#dk-tr [data-tr-step="2"] .tr-c.open pre'); return o && o.innerText.includes('switch  6') ? o.innerText : null; }), 6000);
    check('whole_output_shows_the_rest', !!whole && whole.split('\n').length === 11 && !(await pt.$('#dk-tr [data-tr-whole]')), whole);
    await pt.tap(runLine);
    check('a_second_tap_folds_it', !!(await until(() => pt.evaluate(() => !document.querySelector('#dk-tr [data-tr-step="2"] .tr-c.open')), 3000)));
    await pt.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await sleep(250);
    await shot(pt, 'trace-412-foot');
    // At its end its foot's links sit just over the bottom bar, as the chat's newest message over its box.
    const trEnd = await endGap(pt, '#dk-tr-body', '#bnav');
    check('trace_end_just_over_the_bottom_bar', endGapAt(trEnd) && /Say something/.test(trEnd.what), JSON.stringify(trEnd));
    // Back: the Desk, at the card the Trace was opened from.
    await pt.tap('#pbar [data-act="pn-back"]');
    const backAt0 = (id) => pt.evaluate((id) => { if (document.getElementById('dk').hidden) return null; const r = document.querySelector(`.dk-acc[data-dk-work="${id}"]`).getBoundingClientRect(); return { hash: location.hash, y: Math.round(window.scrollY), h: document.documentElement.scrollHeight, top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight }; }, id);
    // The Desk first, then its place (the next frame): the place it lands on.
    const backAt = (await until(async () => { const g = await backAt0(readyWork.id); return g && Math.abs(g.y - cardY) <= 4 ? g : null; }, 5000)) || (await backAt0(readyWork.id));
    check('back_returns_to_the_desk_at_its_card', !!backAt && backAt.hash === '#/desk' && Math.abs(backAt.y - cardY) <= 4 && backAt.bottom > 0 && backAt.top < backAt.vh, JSON.stringify({ backAt, cardY }));
    // Chat (the bar's) opens its chat.
    await viaCard();
    gets.length = 0;
    await pt.tap('#pbar [data-dk="chat"]');
    // A chat opened before shows its kept items at once, then reads what is new: both are waited for.
    const chatUp = await until(async () => (await pt.evaluate(() => !document.getElementById('dk-chat').hidden && document.getElementById('dk-tr').hidden && document.querySelectorAll('#dk-ch .ch-it, #dk-ch .ch-me').length > 0)) && gets.some((g) => g.startsWith(`/api/desk/chat ${trKey} 200`)), 8000);
    check('trace_chat_opens_its_chat', !!chatUp && gets.some((g) => g.startsWith(`/api/desk/chat ${trKey} 200`)), JSON.stringify(gets));
    // This chat too: its newest message just over its box.
    await sleep(600);
    const trFoot = await chatFoot(pt);
    check('trace_chat_newest_just_over_its_box', chatFootOk(trFoot), JSON.stringify(trFoot));
    await shot(pt, 'desk-412-trace-chat');
    // The chat's own Trace link opens the Trace again.
    gets.length = 0;
    await pt.tap('#pbar a.dk-trace');
    check('chat_trace_link_opens_the_trace', !!(await until(trOpen, 8000)) && gets.some((g) => g.startsWith(`/api/desk/trace ${trKey} 200`)), JSON.stringify(gets));
    // Say something in its chat, at the foot: its chat too.
    await pt.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    gets.length = 0;
    await pt.tap('#dk-tr .tr-foot [data-dk="chat"]');
    const said = await until(async () => (await pt.evaluate(() => !document.getElementById('dk-chat').hidden)) && gets.some((g) => g.startsWith(`/api/desk/chat ${trKey} 200`)), 8000);
    check('say_something_opens_its_chat', !!said, JSON.stringify(gets));
    await pt.evaluate(() => window.ravenryBack());
    await until(() => pt.evaluate(() => !document.getElementById('dk').hidden), 5000);
    // Live screen (the trace picture B): the session's screen alone, on the Desk, never the old session page.
    const lsGets = [];
    pt.on('response', (r) => { if (/\/api\/live\?/.test(r.url())) lsGets.push(`${new URL(r.url()).searchParams.get('surface')} ${new URL(r.url()).searchParams.get('as')} ${r.status()}`); });
    const trSf = trKey.slice(trKey.indexOf('/') + 1);
    const lsOpen = () => pt.evaluate(() => { const ls = document.getElementById('dk-ls'); return !!ls && !ls.hidden && document.getElementById('dk').hidden && document.getElementById('dk-tr').hidden && document.querySelectorAll('#dk-ls-body .tl').length > 0; });
    const toTraceFoot = async () => { await pt.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await sleep(250); return pt.evaluate(() => Math.round(window.scrollY)); };
    await viaCard();
    const trY = await toTraceFoot();
    await pt.tap('#dk-tr [data-tr-screen]');
    const live = await until(async () => (await lsOpen()) ? pt.evaluate(() => ({ hash: location.hash, nav: (document.querySelector('#bnav .pn-d.on') || {}).dataset?.pnav, desk: document.getElementById('mc').classList.contains('dk-on'), old: !!document.querySelector('#lv-card, #lv') && [...document.querySelectorAll('#lv-card, #lv')].some((e) => e.getBoundingClientRect().height > 0), text: document.getElementById('dk-ls-body').innerText, bar: document.querySelector('#pbar .dk-cht') ? document.querySelector('#pbar .dk-cht').innerText.replace(/\s+/g, ' ') : '', chat: !!document.querySelector('#pbar [data-dk="chat"]'), status: (document.querySelector('#dk-ls-st .tr-st') || {}).innerText || '', keys: !!document.querySelector('#dk-ls [data-ls="keys"]') })) : null, 8000);
    check('live_screen_opens_its_own_page', !!live && /^#\/desk\/live\//.test(live.hash) && live.nav === 'desk' && live.desk && !live.old && live.text.includes('Round the temperatures') && live.bar.includes(readyWork.projectName) && live.bar.includes(readyWork.title) && live.chat && /^LIVE SCREEN/i.test(live.status.trim()) && live.status.includes('Opus 5.5') && lsGets.some((g) => g === `${trSf} text 200`), JSON.stringify({ live, lsGets }));
    // Its session is in a cmux tab here: the hub sends keys only to a Ravenry pane, so no Keys.
    check('live_screen_keys_only_for_a_ravenry_pane', !!live && !live.keys, JSON.stringify(live && live.keys));
    await shot(pt, 'live-412-cmux');
    // A short screen keeps its lines at its foot: its newest line just over it, the empty room above.
    const lsShort = await endGap(pt, '#dk-ls-body', '#dk-ls-foot');
    check('live_screen_short_newest_just_over_its_foot', endGapAt(lsShort), JSON.stringify(lsShort));
    // Back: the Trace it came from, where it was.
    await pt.tap('#pbar [data-act="pn-back"]');
    const backTr = await until(async () => { const g = await pt.evaluate(() => ({ tr: !document.getElementById('dk-tr').hidden && document.getElementById('dk-ls').hidden, hash: location.hash, y: Math.round(window.scrollY) })); return g.tr && Math.abs(g.y - trY) <= 4 ? g : null; }, 5000);
    check('live_screen_back_returns_to_its_trace', !!backTr && /^#\/desk\/trace\//.test(backTr.hash), JSON.stringify({ backTr, trY }));
    // Android's Back, the same.
    await pt.tap('#dk-tr [data-tr-screen]');
    await until(lsOpen, 8000);
    await pt.evaluate(() => window.ravenryBack());
    const backTr2 = await until(async () => { const g = await pt.evaluate(() => ({ tr: !document.getElementById('dk-tr').hidden && document.getElementById('dk-ls').hidden, hash: location.hash, y: Math.round(window.scrollY) })); return g.tr && Math.abs(g.y - trY) <= 4 ? g : null; }, 5000);
    check('live_screen_android_back_returns_to_its_trace', !!backTr2 && /^#\/desk\/trace\//.test(backTr2.hash), JSON.stringify({ backTr2, trY }));
    // Chat opens its chat.
    await pt.tap('#dk-tr [data-tr-screen]');
    await until(lsOpen, 8000);
    gets.length = 0;
    await pt.tap('#pbar [data-dk="chat"]');
    // Opened before here, so its kept items show at once and its read follows: both are waited for.
    const lsChat = await until(async () => (await pt.evaluate(() => !document.getElementById('dk-chat').hidden && document.getElementById('dk-ls').hidden && document.querySelectorAll('#dk-ch .ch-it, #dk-ch .ch-me').length > 0)) && gets.some((g) => g.startsWith(`/api/desk/chat ${trKey} 200`)), 8000);
    check('live_screen_chat_opens_its_chat', !!lsChat && gets.some((g) => g.startsWith(`/api/desk/chat ${trKey} 200`)), JSON.stringify(gets));
    await pt.evaluate(() => window.ravenryBack());
    await until(() => pt.evaluate(() => !document.getElementById('dk').hidden), 5000);
    // A session with no plan: its calls under one heading, in time order.
    const cl = st0.desk.sessions.find((r) => r.project === 'chord-lab');
    gets.length = 0;
    await pt.evaluate((h) => { location.hash = h; }, `#/desk/trace/${encodeURIComponent(cl.key)}`);
    const np = await until(() => pt.evaluate(() => { const g = document.querySelectorAll('#dk-tr .tr-step'); return g.length && document.querySelectorAll('#dk-tr .tr-c').length ? { groups: g.length, head: g[0].querySelector('.k').firstChild.textContent.trim(), calls: document.querySelectorAll('#dk-tr .tr-c').length, steps: document.querySelectorAll('#dk-tr [data-tr-step]').length, you: (document.querySelector('#dk-tr .tr-you') || {}).innerText || '', nav: (document.querySelector('#bnav .pn-d.on') || {}).dataset?.pnav } : null; }), 8000);
    check('no_plan_one_heading_in_time_order', !!np && np.groups === 1 && np.steps === 0 && np.head === T('ptrace.allCalls') && np.calls >= 30 && np.you.includes('Start a chord detector') && np.nav === 'desk', JSON.stringify(np));
    await shot(pt, 'trace-412-no-plan');
    // A long session: 4000 calls, the time from the link to its calls drawn.
    const ms = st0.desk.sessions.find((r) => r.project === 'map-sketch') || { key: `map-sketch/${(st0.projects.find((x) => x.id === 'map-sketch').sessions[0] || {}).surfaceId}` };
    const size = writeLongTranscript(hub.transcript('map-sketch'), path.join(hub.root, 'map-sketch'), 4000);
    await until(async () => { const r = await fetch(`${base}/api/desk/trace?key=${encodeURIComponent(ms.key)}&limit=1`); const j = await r.json(); return j.calls && j.calls.length === 1 && /tile/.test(j.calls[0].arg + JSON.stringify(j.calls[0].res)) ? j : null; }, 20000);
    const { c: cl2, p: pl } = await opened(412, 915);
    const t0 = Date.now();
    await pl.evaluate((h) => { location.hash = h; }, `#/desk/trace/${encodeURIComponent(ms.key)}`);
    const drawn = await until(() => pl.evaluate(() => document.querySelectorAll('#dk-tr .tr-c').length >= 300), 15000, 20);
    const took = Date.now() - t0;
    const t1 = Date.now();
    const r1 = await fetch(`${base}/api/desk/trace?key=${encodeURIComponent(ms.key)}`);
    const body = await r1.text();
    const routeMs = Date.now() - t1;
    console.log(`MEASURE  Trace of a ${(size / 1048576).toFixed(1)} MB transcript of 4000 calls: link to 300 calls drawn at 412 in ${took} ms; the route again ${routeMs} ms, ${(body.length / 1024).toFixed(0)} KB`);
    const older = await pl.evaluate(() => !!document.querySelector('#dk-tr [data-tr-older]'));
    check('long_session_trace_fast_and_paged', !!drawn && took < 3000 && older, `${took} ms, earlier calls button ${older}`);
    await cl2.close();
    await c.close();
  }

  // ---------------------------------------------------------------- Live screen (the trace picture B), a long session
  // paper-boat's session in a pane of this check's own ravenryd, its long scrollback (desk-board.mjs LIVE_SCREEN).
  {
    // The two panes' sessions as the hub has them now (a pane's session can be listed a moment after its call first shows).
    const sfOf = (x, id) => ((x.projects.find((p) => p.id === id) || {}).sessions || [])[0]?.surfaceId;
    const stL = (await until(async () => { const x = await hub.state(); return sfOf(x, 'paper-boat') && sfOf(x, 'garden-planner') ? x : null; }, 15000)) || st0;
    const pbSf = sfOf(stL, 'paper-boat');
    const gpSf = sfOf(stL, 'garden-planner');
    const pbKey = `paper-boat/${pbSf}`;
    const unsignedL = await phoneFetch(board.standin, `${PH}/api/live?surface=${encodeURIComponent(pbSf)}&as=text`);
    check('live_screen_refused_to_a_phone_not_signed_in', unsignedL.status === 401, String(unsignedL.status));
    await until(async () => { const j = await (await fetch(`${base}/api/live?surface=${encodeURIComponent(pbSf)}&as=text`)).json(); return (j.text || '').includes(LIVE_SCREEN.last) ? j : null; }, 15000);
    const { c, p: pl } = await opened(412, 915);
    await pl.evaluate((h) => { location.hash = h; }, `#/desk/trace/${encodeURIComponent(pbKey)}`);
    await until(() => pl.evaluate(() => !document.getElementById('dk-tr').hidden && !!document.querySelector('#dk-tr [data-tr-screen]')), 10000);
    await pl.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await sleep(300);
    // The time from the tap to its screen drawn: the newest line of a long scrollback on the page.
    const t0 = Date.now();
    await pl.tap('#dk-tr [data-tr-screen]');
    const drawn = await until(() => pl.evaluate((last) => document.querySelectorAll('#dk-ls-body .tl').length >= 150 && document.getElementById('dk-ls-body').innerText.includes(last), LIVE_SCREEN.last), 15000, 10);
    const took = Date.now() - t0;
    const lines = await pl.evaluate(() => document.querySelectorAll('#dk-ls-body .tl').length);
    console.log(`MEASURE  Live screen of a ${LIVE_SCREEN.rounds * 14 + 2}-line scrollback (the board reads its last 200): tap to its newest line drawn at 412 in ${took} ms, ${lines} lines on the page`);
    check('live_screen_long_scrollback_fast', !!drawn && took < 1500, `${took} ms, ${lines} lines`);
    await sleep(400);
    // Its screen's text, wrapped to the phone, its colours: the session's calls bold, a diff's lines green and red, a web address a link.
    const look = await pl.evaluate((url) => ({
      tool: document.querySelectorAll('#dk-ls-body .tl.tool').length, add: document.querySelectorAll('#dk-ls-body .tl.add').length, del: document.querySelectorAll('#dk-ls-body .tl.del').length, dim: document.querySelectorAll('#dk-ls-body .tl.dim').length,
      link: !!document.querySelector(`#dk-ls-body a.lnk[href="${url}"]`), wrapped: [...document.querySelectorAll('#dk-ls-body .tl')].some((e) => e.getBoundingClientRect().height > 30),
    }), LIVE_SCREEN.url);
    check('live_screen_shows_its_screen_text', !!drawn && look.tool > 10 && look.add > 5 && look.del > 3 && look.dim > 10 && look.link && look.wrapped, JSON.stringify(look));
    // Nothing cut at 412: no sideways scroll, every line inside the screen and whole, the head's state line whole.
    const cut = await pl.evaluate(() => {
      const W = document.documentElement.clientWidth;
      const bad = [];
      for (const el of document.querySelectorAll('#dk-ls-body .tl, #dk-ls-body .tb, #dk-ls-foot button, #dk-ls-foot .hint, #pbar > *, #dk-ls-st .tr-st > span')) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
      // The strip of projects scrolls sideways in its own row (docs/NAVIGATION.md): its chips past the screen are its own.
      if (el.closest('.dk-pjs')) continue;
        if (r.left < -0.5 || r.right > W + 0.5) bad.push(`${el.className} ${Math.round(r.left)}..${Math.round(r.right)}`);
        if (el.scrollWidth > el.clientWidth + 1) bad.push(`past ${el.className}: ${el.innerText.slice(0, 40)}`);
      }
      return { scroll: document.documentElement.scrollWidth, W, bad: bad.slice(0, 8) };
    });
    check('live_screen_nothing_cut_at_412', cut.scroll <= cut.W && !cut.bad.length, JSON.stringify(cut));
    // It opens at now: its newest words just over its foot (the room the chat leaves over its box), the foot on the
    // bottom bar, nothing more to scroll; no Back to now.
    const now0 = await pl.evaluate(() => {
      const w = document.createTreeWalker(document.getElementById('dk-ls-body'), NodeFilter.SHOW_TEXT);
      let t = null;
      while (w.nextNode()) if (w.currentNode.textContent.trim()) t = w.currentNode;
      const r = document.createRange();
      r.selectNodeContents(t);
      const words = Math.max(...[...r.getClientRects()].map((x) => x.bottom)), foot = document.getElementById('dk-ls-foot').getBoundingClientRect(), bnav = document.getElementById('bnav').getBoundingClientRect();
      return { gap: Math.round((foot.top - 1 - words) * 10) / 10, words: Math.round(words), footTop: Math.round(foot.top), footBottom: Math.round(foot.bottom), bnavTop: Math.round(bnav.top), more: Math.round(document.documentElement.scrollHeight - innerHeight - window.scrollY), now: !document.querySelector('#dk-ls-foot [data-ls="now"]').hidden };
    });
    check('live_screen_opens_at_now', endGapOk(now0.gap) && now0.words <= now0.footTop && Math.abs(now0.footBottom - now0.bnavTop) <= 1 && now0.more <= 1 && !now0.now, JSON.stringify(now0));
    // Read only: no composer, no field, no tab strip, no project chips, no hand-off, no toolbar; the foot says so.
    const ro = await pl.evaluate(() => {
      const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
      return {
        fields: [...document.querySelectorAll('input, textarea, select, [contenteditable="true"]')].filter(vis).length,
        composer: [...document.querySelectorAll('#composer, .composer, form')].filter(vis).length,
        tabs: [...document.querySelectorAll('[role="tab"], [role="tablist"], .tabs, .stabs')].filter(vis).length,
        chips: [...document.querySelectorAll('#pchips, .pchips .pchip')].filter(vis).length,
        toolbar: [...document.querySelectorAll('[role="toolbar"], #lv-keys, .kb')].filter(vis).length,
        hand: /hand-off/i.test(document.getElementById('dk-ls').innerText),
        foot: document.querySelector('#dk-ls-foot .hint').innerText,
      };
    });
    check('live_screen_read_only', ro.fields === 0 && ro.composer === 0 && ro.tabs === 0 && ro.chips === 0 && ro.toolbar === 0 && !ro.hand && ro.foot === T('plive.readOnly'), JSON.stringify(ro));
    await shot(pl, 'live-412-now');
    // Scrolled up: Back to now; it takes the screen back to its foot.
    await pl.evaluate(() => window.scrollTo(0, Math.max(0, document.documentElement.scrollHeight - 2600)));
    const up = await until(() => pl.evaluate(() => !document.querySelector('#dk-ls-foot [data-ls="now"]').hidden), 3000);
    await shot(pl, 'live-412-scrolled-up');
    await pl.tap('#dk-ls-foot [data-ls="now"]');
    const atNow = await until(() => pl.evaluate(() => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40 && document.querySelector('#dk-ls-foot [data-ls="now"]').hidden), 3000);
    check('back_to_now_when_scrolled_up_returns_to_the_foot', !!up && !!atNow, JSON.stringify({ up, atNow }));
    // Keys: the sheet, its keys in order; a key goes to this session's pane alone (what the daemon recorded), from the phone.
    await pl.tap('#dk-ls-foot [data-ls="keys"]');
    const sheet = await until(() => pl.evaluate(() => { const d = document.querySelector('#dk-ls-sheet [role="dialog"]'); return d ? { title: d.getAttribute('aria-label'), keys: [...d.querySelectorAll('[data-ls-key]')].map((b) => b.innerText.trim()), close: (d.querySelector('[data-ls="keys-close"].ls-close') || {}).innerText } : null; }), 3000);
    check('keys_sheet_opens', !!sheet && sheet.title === T('plive.keysTitle') && JSON.stringify(sheet.keys) === JSON.stringify(['1', '2', '3', 'Enter', 'Esc', 'Up', 'Down', 'Ctrl C']) && sheet.close === T('plive.close'), JSON.stringify(sheet));
    await shot(pl, 'live-412-keys');
    const pb0 = board.inputs(pbSf).length, gp0 = board.inputs(gpSf).length, typed0 = JSON.stringify(board.typed());
    const keyPosts = [];
    pl.on('request', (r) => { if (r.method() === 'POST' && /\/api\/keys$/.test(r.url())) keyPosts.push(r.postData()); });
    await pl.tap('#dk-ls-sheet [data-ls-key="2"]');
    const got = await until(() => { const x = board.inputs(pbSf).slice(pb0); return x.length ? x : null; }, 8000);
    const sentLine = await until(() => pl.evaluate(() => (document.querySelector('#dk-ls-sheet .ls-sent') || {}).innerText || null), 3000);
    await sleep(500);
    check('keys_sheet_sends_the_key_to_its_session_only', !!got && got.length === 1 && got[0].text === '<2>' && got[0].source && got[0].source.by === 'phone' && board.inputs(gpSf).length === gp0 && JSON.stringify(board.typed()) === typed0 && keyPosts.length === 1 && JSON.parse(keyPosts[0]).surfaceId === pbSf && sentLine === T('plive.sentKey', { key: '2' }), JSON.stringify({ got, keyPosts, sentLine, gp: board.inputs(gpSf).length - gp0 }));
    // Android's Back closes the sheet first, then the page goes back to its Trace.
    await pl.evaluate(() => window.ravenryBack());
    const closed = await until(() => pl.evaluate(() => !document.querySelector('#dk-ls-sheet [role="dialog"]') && !document.getElementById('dk-ls').hidden), 3000);
    await pl.evaluate(() => window.ravenryBack());
    const toTrace = await until(() => pl.evaluate((k) => !document.getElementById('dk-tr').hidden && document.getElementById('dk-ls').hidden && decodeURIComponent(location.hash) === `#/desk/trace/${k}`, pbKey), 5000, 100);
    check('back_closes_the_keys_then_returns_to_the_trace', !!closed && !!toTrace, JSON.stringify({ closed, toTrace }));
    // The Desk's Moving line of a piece of work and its Waiting line open the session's chat, as a session's row does; Back, the Desk.
    await pl.evaluate(() => window.ravenryBack());
    await until(() => pl.evaluate(() => !document.getElementById('dk').hidden && !!document.querySelector('#dk .dk-mv')), 5000);
    // The Desk settles at its place first (closing the Trace puts it back on the next frame).
    await sleep(600);
    for (const [name, sel, want] of [['moving_work', '#dk .dk-mvw:not(.dk-bgw) .dk-mv[data-dk="chat"]', null], ['waiting', `#dk .dk-mv[data-dk="chat"][data-dk-key="s:${(st0.desk.waits[0] || {}).key}"]`, st0.desk.waits[0] && st0.desk.waits[0].key]]) {
      const key = await pl.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'center' }); return e.dataset.dkKey; }, sel);
      await sleep(400);
      const y0 = await pl.evaluate(() => Math.round(window.scrollY));
      if (key) await pl.tap(sel);
      const on = key && await until(() => pl.evaluate(() => !document.getElementById('dk-chat').hidden), 6000);
      await pl.evaluate(() => window.ravenryBack());
      let lastG = null;
      const back = await until(async () => { const g = lastG = await pl.evaluate(() => ({ desk: !document.getElementById('dk').hidden, hash: location.hash, y: Math.round(window.scrollY) })); return g.desk && g.hash === '#/desk' && Math.abs(g.y - y0) <= 4 ? g : null; }, 5000);
      check(`${name}_line_opens_its_chat`, !!key && (!want || key === `s:${want}`) && !!on && !!back, JSON.stringify({ key, on, back, lastG, y0 }));
      await sleep(400);
    }
    // A piece of work's worker's chat from its Moving line (2026-12-09: "I cant see the chat of amplification-map from
    // the desk"): Open its chat under the line opens its worker's chat, its messages; Back, the Desk where it was.
    {
      const sel = '#dk .dk-mvw .dk-mvls [data-dk="chat"]';
      const live = (st0.works || []).filter((w) => w.state === 'moving' && (w.sessions || []).some((s) => s.live && s.mine)).map((w) => `s:${w.project}/${(w.sessions || []).filter((s) => s.live && s.mine).pop().surfaceId}`);
      const key = await pl.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'center' }); return e.dataset.dkKey; }, sel);
      await sleep(400);
      const y0 = await pl.evaluate(() => Math.round(window.scrollY));
      if (key) await pl.tap(sel);
      const on = key && await until(() => pl.evaluate(() => !document.getElementById('dk-chat').hidden && document.querySelectorAll('#dk-ch .ch-it, #dk-ch .ch-me').length > 0), 8000);
      if (on) await pl.screenshot({ path: path.join(OUT, 'moving-work-chat.png') });
      await pl.evaluate(() => window.ravenryBack());
      const back = await until(async () => { const g = await pl.evaluate(() => ({ desk: !document.getElementById('dk').hidden, hash: location.hash, y: Math.round(window.scrollY) })); return g.desk && g.hash === '#/desk' && Math.abs(g.y - y0) <= 4 ? g : null; }, 5000);
      check('moving_work_line_opens_its_workers_chat', !!key && live.includes(key) && !!on && !!back, JSON.stringify({ key, live, on, back, y0 }));
    }
    await c.close();
  }
  // ---------------------------------------------------------------- The planning conversation (a chat too)
  // Its last words (the plan's Always on box) --dk-end over the line of its pinned bar (the chat box, Write it yourself,
  // Start), with a file's chip in the bar too, nothing under the bar, nothing more to scroll. The draft is the hub's
  // answer stood in by the page's own route (drafting one calls a model).
  {
    const draft = { mode: 'new', title: 'Snappier jump', goal: 'Make the jump feel snappier', refs: [], questions: [], marks: {}, busy: null, error: null, canStart: true,
      thread: ['Make the jump feel snappier on the phone.', 'I read the brief and the input code. The jump waits for the touch to end, which adds about 80 ms. I can start it on touch down.', 'Keep the double jump as it is.', 'Revised. The double jump stays; only the first jump starts on touch down.'].map((text, i) => ({ who: i % 2 ? 'claude' : 'you', text, revised: i === 3 })),
      steps: ['Start the jump on touch down', 'Tie the height to how long the finger stays', 'The jump test passes on the phone size'].map((text, i) => ({ id: `s${i + 1}`, kind: 'do', text, detail: '', arms: [], choices: [] })) };
    const { c, p: pp } = await opened(412, 915);
    await pp.route('**/api/plan/draft?*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, draft }) }));
    await pp.evaluate(() => { location.hash = '#/projects'; });
    await sleep(500);
    await pp.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'plan-new'; b.dataset.pid = 'jump-game'; document.body.appendChild(b); b.click(); b.remove(); });
    const up = await until(() => pp.evaluate(() => document.getElementById('mc').classList.contains('planning') && !!document.querySelector('#plan-phone .cv-pbar')), 8000);
    const planEnd = async () => { await pp.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await sleep(400); return pp.evaluate(() => {
      const kids = [...document.querySelectorAll('#plan-phone .body > *')].filter((e) => e.getBoundingClientRect().height > 0);
      const last = kids[kids.length - 1].getBoundingClientRect(), bar = document.querySelector('#plan-phone .cv-pbar').getBoundingClientRect();
      return { gap: Math.round(bar.top - 1 - last.bottom), last: kids[kids.length - 1].className, lastBottom: Math.round(last.bottom), barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom), vh: innerHeight, more: Math.round(document.documentElement.scrollHeight - innerHeight - window.scrollY), chips: document.querySelectorAll('#plan-phone .cv-pbar .pl-chips .chip').length };
    }); };
    const planOk = (m) => endGapOk(m.gap) && m.lastBottom <= m.barTop && m.barBottom === m.vh && m.more <= 1;
    const pe = up && await planEnd();
    check('plan_chat_last_words_just_over_its_bar', !!pe && planOk(pe) && pe.last === 'wr-rule' && !pe.chips, JSON.stringify(pe));
    await shot(pp, 'plan-412-end');
    // Its box on one centre ("nothing is vertically centered in the bar"): its words, the clip and the mic at one
    // line; typed onto two lines, the clip and Send level with the last line (they sat on the box's middle).
    const PS = { box: '#plan-phone .cv-pbar .cv-chat', field: '#pl-chat', btns: ['#plan-phone .cv-pbar .cv-chat .attach', '#plan-phone .cv-pbar .cv-chat .btn'] };
    const pc1 = up && await centres(pp, PS);
    check('plan_box_one_centre_412_dark', oneCentre(pc1) && pc1.lines === 1, JSON.stringify(pc1));
    if (up) {
      await pp.tap('#pl-chat');
      await pp.keyboard.type('Keep the double jump, and make the first one start on touch down please');
      await sleep(300);
      const po = await pp.evaluate(() => { const i = document.getElementById('pl-chat'); return { focused: document.activeElement === i, outline: getComputedStyle(i).outlineStyle }; });
      check('plan_box_no_outline_on_focus', po.focused && po.outline === 'none', JSON.stringify(po));
      const pc2 = await centres(pp, PS);
      check('plan_box_grown_buttons_on_its_last_line_412', lastLineLevel(pc2), JSON.stringify(pc2));
      console.log(`MEASURE  the planning box at 412: one line, centres box ${pc1 && pc1.boxCy}, words ${pc1 && pc1.wordsCy}, clip and mic ${pc1 && pc1.btns.map((x) => x.cy).join(' and ')}; two lines, last line ${pc2 && pc2.wordsCy}, clip and Send ${pc2 && pc2.btns.map((x) => x.cy).join(' and ')}`);
      await shot(pp, 'plan-412-dark-box-grown');
      await pp.fill('#pl-chat', '');
      await pp.evaluate(() => document.activeElement && document.activeElement.blur());
      await sleep(300);
    }
    if (up) await pp.setInputFiles('#plan-phone input[data-plfile="chat"]', { name: 'snappy-jump.png', mimeType: 'image/png', buffer: fs.readFileSync(path.join(APP, 'tools', 'agent-glyphs.txt')) });
    const chipped = up && await until(() => pp.evaluate(() => document.querySelectorAll('#plan-phone .cv-pbar .pl-chips .chip').length > 0), 8000);
    const pf = chipped && await planEnd();
    check('plan_chat_with_a_file_just_over_its_bar', !!pf && planOk(pf) && pf.chips === 1 && pf.barTop < pe.barTop, JSON.stringify({ pf, pe }));
    await shot(pp, 'plan-412-end-file');
    await c.close();
    // The same box at one line at 360, and in light.
    for (const [W, H, theme] of [[360, 800, 'dark'], [412, 915, 'light'], [360, 800, 'light']]) {
      const { c: cq, p: pq } = await opened(W, H, '#/desk', theme === 'light' ? LIGHT : null);
      await pq.route('**/api/plan/draft?*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, draft }) }));
      await pq.evaluate(() => { location.hash = '#/projects'; });
      await sleep(500);
      await pq.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'plan-new'; b.dataset.pid = 'jump-game'; document.body.appendChild(b); b.click(); b.remove(); });
      const upq = await until(() => pq.evaluate(() => !!document.querySelector('#plan-phone .cv-pbar .cv-chat')), 8000);
      await sleep(300);
      const m = upq && await centres(pq, PS);
      check(`plan_box_one_centre_${W}_${theme}`, oneCentre(m) && m.lines === 1, JSON.stringify(m));
      if (W === 412) await shot(pq, `plan-412-${theme}-box`);
      await cq.close();
    }
  }
  // ---------------------------------------------------------------- The words arriving late
  // GET /api/strings held 4 s: what a page drew before they came said their keys; a part drawn once and kept (Talk's
  // box, the chat's box, the New session sheet) kept them ("ptalk.placeholder" in Talk's box). Once they are in, no
  // key of theirs shows, in words or in a placeholder, label, title or alt of what is on screen; Talk's box keeps
  // what was typed in it, its focus and its caret.
  {
    const KEYS = /\b(?:psess|pstart|desk|pdesk|ptrace|plive|ck|talk|ptalk)\.[a-z][A-Za-z0-9]*\b/;
    // What shows: a page under another (the Desk under a chat, hidden) is drawn again when it shows.
    const rawKeys = (pg) => pg.evaluate((src) => {
      const re = new RegExp(src);
      const shows = (el) => !el.closest('[hidden]') && el.getClientRects().length > 0;
      const out = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const n = w.currentNode, el = n.parentElement;
        if (!el || /^(SCRIPT|STYLE)$/.test(el.tagName) || !shows(el)) continue;
        const m = n.textContent.match(re);
        if (m) out.push(`${el.id || el.className || el.tagName}: ${m[0]}`);
      }
      for (const e of document.querySelectorAll('[placeholder],[aria-label],[title],[alt]')) {
        if (!shows(e)) continue;
        for (const a of ['placeholder', 'aria-label', 'title', 'alt']) { const m = (e.getAttribute(a) || '').match(re); if (m) out.push(`${e.id || e.className || e.tagName} @${a}: ${m[0]}`); }
      }
      return out;
    }, KEYS.source);
    const late = async (name, hash, before) => {
      const c = await ctx(412, 915);
      const pg = await c.newPage();
      pg.on('pageerror', (e) => check(`late_words_no_page_error_${name}`, false, e.message));
      let held = 0;
      await pg.route('**/api/strings*', async (r) => { held++; await sleep(4000); await r.continue(); });
      const got = pg.waitForResponse((r) => /\/api\/strings/.test(r.url()), { timeout: 25000 });
      await pg.goto(`${PH}/?k=${encodeURIComponent(KEY)}${hash}`);
      const early = await before(pg).catch((e) => ({ error: e.message }));
      await got;
      await sleep(800);
      return { c, pg, held, early, keys: await rawKeys(pg) };
    };
    const cardUp = (pg) => pg.waitForSelector('#dk .dk-card', { timeout: 15000 });
    // The Desk.
    {
      const r = await late('desk', '#/desk', async (pg) => { await cardUp(pg); return (await rawKeys(pg)).length; });
      check('late_words_desk_no_key', r.held === 1 && !r.keys.length, JSON.stringify({ early: r.early, keys: r.keys.slice(0, 8) }));
      await r.c.close();
    }
    // Talk, typed in before they came.
    {
      const r = await late('talk', '#/desk/talk', async (pg) => {
        await pg.waitForSelector('#tk-in', { timeout: 15000 });
        await pg.tap('#tk-in');
        await pg.keyboard.type('Hi there');
        return pg.evaluate(() => document.getElementById('tk-in').placeholder);
      });
      const box = await r.pg.evaluate(() => { const i = document.getElementById('tk-in'); return i && { ph: i.placeholder, value: i.value, focused: document.activeElement === i, caret: i.selectionStart }; });
      check('late_words_talk_box_reads_them', r.early === 'ptalk.placeholder' && !!box && box.ph === T('ptalk.placeholder') && !r.keys.length, JSON.stringify({ early: r.early, box, keys: r.keys.slice(0, 8) }));
      check('late_words_talk_box_keeps_its_words_focus_caret', !!box && box.value === 'Hi there' && box.focused && box.caret === 8, JSON.stringify(box));
      await shot(r.pg, 'late-words-412-talk');
      await r.c.close();
    }
    // A chat, opened before they came.
    {
      const r = await late('chat', '#/desk', async (pg) => {
        await cardUp(pg);
        await pg.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; b.dataset.dkLast = '1'; document.getElementById('dk').appendChild(b); b.click(); }, row('reel-maker').key);
        await pg.waitForSelector('#dk-ch-foot textarea', { timeout: 15000 });
        await pg.tap('#dk-ch-foot textarea');
        await pg.keyboard.type('Hi there');
        return pg.evaluate(() => document.querySelector('#dk-ch-foot textarea').placeholder);
      });
      const box = await r.pg.evaluate(() => { const i = document.querySelector('#dk-ch-foot textarea'); return i && { ph: i.placeholder, value: i.value, focused: document.activeElement === i, caret: i.selectionStart }; });
      check('late_words_chat_box_reads_them_keeps_its_words', r.early === 'pdesk.sayToSession' && !!box && box.ph === T('pdesk.sayToSession') && box.value === 'Hi there' && box.focused && box.caret === 8 && !r.keys.length, JSON.stringify({ early: r.early, box, keys: r.keys.slice(0, 8) }));
      await r.c.close();
    }
    // A proof's page.
    {
      const r = await late('proof', `#/desk/proof/${encodeURIComponent(readyWork.id)}/0`, async (pg) => { await pg.waitForSelector('#dk-pf .pf-note', { timeout: 15000 }); return (await rawKeys(pg)).length; });
      check('late_words_proof_page_no_key', r.held === 1 && !r.keys.length, JSON.stringify({ early: r.early, keys: r.keys.slice(0, 8) }));
      await r.c.close();
    }
    // The New session sheet, opened before they came.
    {
      const r = await late('start', '#/desk', async (pg) => {
        await cardUp(pg);
        await pg.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'ps-new'; b.dataset.pid = 'jump-game'; document.body.appendChild(b); b.click(); b.remove(); });
        await pg.waitForSelector('#ps-go', { timeout: 15000 });
        return pg.evaluate(() => [document.getElementById('modal-title').textContent, document.getElementById('ps-go').textContent]);
      });
      check('late_words_new_session_no_key', r.held === 1 && !r.keys.length, JSON.stringify({ early: r.early, keys: r.keys.slice(0, 8) }));
      await r.c.close();
    }
  }
  // ---------------------------------------------------------------- The checker (docs/CHECKER.md step 3)
  // Off: nothing of it on the Desk. On from the phone's Settings; Check now on notes-app's piece of work starts its
  // checker (a stand-in, checker-fixture.mjs: it proves the second check and runs on); Being checked with its tiles
  // (taking it, proven), "1 checking", its line and budget bar; a tile taken opens full screen; Stop leaves the other
  // unproven with why, a call; off again from Settings.
  {
    const { c, p: pc } = await opened(412, 915);
    const sync = (st0.works || []).find((w) => w.project === 'notes-app' && w.title === 'Sync settings across devices');
    const off = await pc.evaluate(() => ({ chip: !!document.querySelector('#dk .dk-chip.ck'), head: !!document.getElementById('dk-checking'), now: !!document.querySelector('#dk .dk-cknow') }));
    check('checker_off_draws_nothing', !!sync && !off.chip && !off.head && !off.now, JSON.stringify(off));
    const settings = async () => {
      // Settings: More's (docs/NAVIGATION.md).
      await pc.tap('#bnav [data-pnav="more"]');
      await until(() => pc.evaluate(() => !!document.querySelector('#pn-more [data-act="pn-settings"]')), 4000);
      await pc.tap('#pn-more [data-act="pn-settings"]');
      return until(() => pc.evaluate(() => !!document.getElementById('ck-on')), 6000);
    };
    const opened1 = await settings();
    await pc.evaluate(() => document.getElementById('ck-on').scrollIntoView({ block: 'center' }));
    const words = opened1 && await pc.evaluate(() => document.getElementById('hs-pop').innerText);
    check('checker_setting_on_the_phone_off', !!opened1 && await pc.evaluate(() => document.getElementById('ck-on').getAttribute('aria-checked') === 'false') && words.includes(T('ck.box')) && words.includes(T('ck.offHint')), words && words.slice(0, 400));
    await pc.tap('#ck-on');
    const on = await until(async () => { const st = await hub.state(); return st.checker && st.checker.on && await pc.evaluate(() => document.getElementById('ck-on').getAttribute('aria-checked') === 'true') ? st : null; }, 8000);
    check('checker_turned_on_from_the_phone', !!on && on.checker.model === 'sonnet');
    await pc.evaluate(() => document.getElementById('ck-on').scrollIntoView({ block: 'center' }));
    await shot(pc, 'checker-412-settings-on');
    // Its assistant (the checker picture A): Codex and Antigravity CLI are stand-ins (checker-fixture.mjs: their
    // model lists, never a model), OpenCode is not installed: greyed, a tap does nothing, the hub refuses it.
    const ckAs = () => pc.evaluate(() => [...document.querySelectorAll('#ck-sec [data-cka]')].map((b) => ({ id: b.dataset.cka, on: b.getAttribute('aria-pressed') === 'true', off: b.disabled })));
    const as0 = await until(async () => { const a = await ckAs(); return a.length === 4 ? a : null; }, 6000);
    check('checker_assistants_on_the_phone', !!as0 && as0.map((a) => a.id).join() === 'claude,codex,antigravity,opencode' && as0[0].on && as0.find((a) => a.id === 'opencode').off && !as0.find((a) => a.id === 'codex').off && await pc.evaluate((w) => (document.getElementById('ck-missing') || {}).textContent === w, T('ck.notInstalled', { names: 'OpenCode' })), JSON.stringify(as0));
    await pc.evaluate(() => document.querySelector('#ck-sec [data-cka="opencode"]').click());
    await sleep(800);
    const refused = await pc.evaluate(async () => { const r = await fetch('/api/settings/checker', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ assistant: 'opencode' }) }); return { status: r.status, text: await r.text() }; });
    check('checker_not_installed_refused_on_the_phone', refused.status === 409 && /not installed/.test(refused.text) && (await hub.state()).checker.assistant === 'claude', JSON.stringify(refused));
    await pc.tap('#ck-sec [data-cka="codex"]');
    const cx = await until(async () => { const st = await hub.state(); return st.checker.assistant === 'codex' && await pc.evaluate(() => !!document.getElementById('ck-model') && !document.querySelector('#ck-sec [data-ck]')) ? st : null; }, 8000);
    check('checker_assistant_picked_on_the_phone', !!cx && cx.checker.model === null && await pc.evaluate(() => document.getElementById('ck-model').textContent.startsWith("Codex's default")), JSON.stringify(cx && cx.checker.model));
    await pc.tap('#ck-model');
    const opts = () => pc.evaluate(() => [...document.querySelectorAll('#ck-sec .ck-opt')].map((b) => `${b.textContent.trim()}${b.getAttribute('aria-pressed') === 'true' ? '*' : ''}`));
    const list = await until(async () => { const o = await opts(); return o.length === 3 ? o : null; }, 8000);
    check('checker_model_list_follows_its_assistant', !!list && list.join('|') === "✓Codex's default*|Stand-in 1|Stand-in 2", JSON.stringify(list || await opts()));
    await shot(pc, 'checker-412-model-sheet');
    await pc.evaluate(() => [...document.querySelectorAll('#ck-sec .ck-opt')].find((b) => b.textContent.includes('Stand-in 1')).click());
    const picked = await until(async () => { const st = await hub.state(); return st.checker.model === 'gpt-stand-in-1' && await pc.evaluate(() => !document.querySelector('#ck-sec .ck-sheet') && document.getElementById('ck-model').textContent.startsWith('Stand-in 1')) ? st : null; }, 8000);
    check('checker_model_picked_on_the_phone', !!picked && await pc.evaluate((w) => document.getElementById('ck-sub').textContent.includes(w), T('ck.runsOn', { assistant: 'Codex', model: 'Stand-in 1' })));
    await pc.evaluate(() => document.getElementById('ck-on').scrollIntoView({ block: 'center' }));
    await shot(pc, 'checker-412-settings-codex');
    await pc.tap('#ck-sec [data-cka="claude"]');
    const back = await until(async () => { const st = await hub.state(); return st.checker.assistant === 'claude' && st.checker.model === 'sonnet' && await pc.evaluate(() => document.querySelectorAll('#ck-sec [data-ck]').length === 3) ? st : null; }, 8000);
    check('checker_back_to_claude_on_the_phone', !!back);
    await pc.tap('#hs-pop [data-close]');
    await until(() => pc.evaluate(() => !document.getElementById('hs-pop')), 4000);
    // Settings was More's (docs/NAVIGATION.md): back to the Desk.
    await pc.tap('#bnav [data-pnav="desk"]');
    await until(() => pc.evaluate(() => !!document.querySelector('#dk .dk-sum, #dk .dk-h')), 4000);
    // On: the piece of work ready by its worker's lines but not by the checker's records (weather-widget, its picture
    // said not right above) is checked at once, by itself.
    const auto = await until(async () => { const st = await hub.state(); return (st.works || []).find((w) => w.checker && w.checker.why === 'ready' && w.checker.state === 'running' && w.state === 'checking') || null; }, 20000);
    check('checker_starts_by_itself_on_a_ready_piece_of_work', !!auto && auto.project === 'weather-widget' && auto.gatedBy === 'checker', JSON.stringify(auto && { p: auto.project, ck: auto.checker }));
    const nowSel = `#dk [data-dk="check"][data-dk-work="${sync && sync.id}"]`;
    const btn = await until(() => pc.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'center' }); return true; }, nowSel), 8000);
    check('checker_check_now_on_a_working_piece_of_work', !!btn);
    if (btn) await pc.tap(nowSel);
    // One checker at a time: it waits, and says how many are ahead.
    const queued = await until(async () => { const st = await hub.state(); const w = (st.works || []).find((x) => x.id === sync.id); return w && w.state === 'checking' && w.checker && w.checker.state === 'queued' && w.checker.ahead === 1 ? w : null; }, 8000);
    const waitsLine = queued && await until(() => pc.evaluate((id) => { const e = document.querySelector(`#dk [data-dk-checking="${id}"] .ck-line`); return e && /Waits for the checker, 1 ahead/.test(e.textContent) ? e.textContent : null; }, sync.id), 8000);
    check('checker_one_at_a_time_the_other_waits', !!queued && !!waitsLine && queued.line === 'Waits for the checker, 1 ahead' && (await hub.state()).checker.queued === 1, JSON.stringify(queued && queued.checker));
    await pc.evaluate(() => document.getElementById('dk-checking').scrollIntoView({ block: 'start' }));
    await sleep(300);
    await shot(pc, 'checker-412-two-checking');
    // Its own checker stopped from its card: the one waiting starts.
    const autoStop = `#dk [data-dk-checking="${auto && auto.id}"] [data-dk="check-stop"]`;
    await pc.evaluate((x) => { const e = document.querySelector(x); if (e) e.scrollIntoView({ block: 'center' }); }, autoStop);
    if (auto) await pc.tap(autoStop);
    const running = await until(async () => { const st = await hub.state(); const w = (st.works || []).find((x) => x.id === sync.id); return w && w.state === 'checking' && w.checker && w.checker.state === 'running' && w.checks[1] && w.checks[1].proof && w.checks[1].proof.state === 'proven' && w.checks[0].checking ? w : null; }, 25000);
    check('checker_check_now_runs', !!running && posts.some((x) => x.path === '/api/works/check'), JSON.stringify((await hub.state()).works.find((x) => x.id === sync.id)?.checker));
    const card = `#dk [data-dk-checking="${sync && sync.id}"]`;
    const drawn = await until(() => pc.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; const t = e.querySelectorAll('.pf-tile'); const line = e.querySelector('.ck-what'); return { taking: !!e.querySelector('.pf-tile.st-checking .pf-spin'), proven: !!e.querySelector('.pf-tile.st-proven'), n: t.length, line: line && line.textContent, bar: !!e.querySelector('.ck-bar i'), chip: (document.querySelector('#dk .dk-chip.ck') || {}).textContent, head: !!document.getElementById('dk-checking') }; }, card).then((g) => (g && g.taking && g.proven && /tokens$/.test(g.line || '') ? g : null)), 15000);
    check('checker_being_checked_card', !!drawn && drawn.proven && drawn.n === 2 && drawn.bar && drawn.head && /^Sonnet, \d+ min, \d+k tokens$/.test(drawn.line) && drawn.chip === T('desk.nChecking', { n: 1 }), JSON.stringify(drawn));
    await pc.evaluate((x) => document.querySelector(x).scrollIntoView({ block: 'center' }), card);
    await sleep(300);
    await shot(pc, 'checker-412-being-checked');
    const ckw = await tileWords(pc);
    check('checker_card_tiles_words_whole_at_412', wordsOk(ckw), JSON.stringify(ckw));
    {
      const { c: c3, p: p3 } = await opened(360, 800);
      const at = await until(() => p3.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'center' }); return true; }, card), 8000);
      const w3 = await tileWords(p3);
      check('checker_card_tiles_words_whole_at_360', !!at && wordsOk(w3), JSON.stringify(w3));
      await shot(p3, 'checker-360-being-checked');
      await c3.close();
    }
    await pc.evaluate(() => window.scrollTo(0, 0));
    await sleep(200);
    await shot(pc, 'checker-412-chips');
    // The tile it takes, full screen.
    await pc.tap(`${card} .pf-tile.st-checking`);
    const page = await until(() => pc.evaluate(() => { const e = document.querySelector('#dk-pf:not([hidden]) .pf-st.st-checking .pf-chip'); return e ? e.textContent : null; }), 6000);
    check('checker_tile_taken_opens_full_screen', page === T('desk.proofStateChecking'), String(page));
    await shot(pc, 'checker-412-proof-taking-it');
    await pc.evaluate(() => window.ravenryBack());
    await until(() => pc.evaluate(() => !document.getElementById('dk').hidden), 5000);
    // The first one stopped above: its check it did not prove is unproven with why, the person's call.
    const callSel = `#dk [data-dk-card="hand:${auto && auto.id}:0"]`;
    const call = await until(() => pc.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'center' }); return e.innerText; }, callSel), 8000);
    check('checker_stopped_unproven_is_a_call_with_why', !!call && call.includes(T('desk.checkerCouldNot', { why: 'You stopped the checker' }).slice(0, 40)) && call.includes(T('pdesk.kindUnproven')), call);
    await sleep(300);
    await shot(pc, 'checker-412-stopped-call');
    // Stop the second: the check the person proved by hand at this commit keeps its proof, the other was proven by
    // this run: every check proven by the checker's records (its session still works, so not ready yet).
    await pc.evaluate((x) => document.querySelector(x).scrollIntoView({ block: 'center' }), `${card} [data-dk="check-stop"]`);
    await pc.tap(`${card} [data-dk="check-stop"]`);
    const kept = await until(async () => { const st = await hub.state(); const w = (st.works || []).find((x) => x.id === sync.id); return w && w.checker && w.checker.state === 'stopped' && w.allProven ? w : null; }, 15000);
    check('checker_stop_keeps_proofs_at_this_commit', !!kept && kept.gatedBy === 'checker' && kept.proven === 2 && kept.checks[0].proof.by === 'person' && kept.checks[1].proof.runId === kept.checker.run && kept.state === (kept.working ? 'moving' : 'ready'), JSON.stringify((await hub.state()).works.find((x) => x.id === sync.id)?.checks.map((c) => c.proof && [c.proof.state, c.proof.by])));
    // Off again, from Settings: nothing of it on the Desk.
    await settings();
    await pc.tap('#ck-on');
    const offAgain = await until(async () => { const st = await hub.state(); return st.checker && !st.checker.on ? st : null; }, 8000);
    await pc.tap('#hs-pop [data-close]');
    await pc.tap('#bnav [data-pnav="desk"]');
    await until(() => pc.evaluate(() => !!document.querySelector('#dk .dk-h')), 4000);
    const gone = offAgain && await until(() => pc.evaluate(() => !document.querySelector('#dk .dk-chip.ck') && !document.getElementById('dk-checking') && !document.querySelector('#dk .dk-cknow')), 8000);
    check('checker_off_again_from_the_phone', !!gone);
    await c.close();
  }
  // ---------------------------------------------------------------- Back to the worker (docs/CHECKER.md step 5)
  // The checker on; paper-boat's checker fails its test check again (a new failure): it goes back to paper-boat's
  // worker, typed at its prompt (a Claude Code stand-in in its pane, desk-board.mjs claudeOn), round 1 of 2; the chip "1 back", Sent back with its line; the line
  // opens the failed proof full screen: its box (sent back at, round 1 of 2, it got this proof), Add a note for it,
  // Drop this check, Not a real failure; a note typed from there reaches the worker; round 2; after it the new
  // failure is the person's call in Your calls, nothing typed; Send back again with a note from the card, typed,
  // round 3 sent by the person; failed again, Drop this check from the card: it no longer counts.
  {
    const { c, p: pb } = await opened(412, 915);
    const post = (pth, body) => fetch(base + pth, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) }).then((r) => r.json());
    const boatW = async () => ((await hub.state()).works || []).find((w) => w.project === 'paper-boat');
    board.claudeOn();
    // Its stand-in at its prompt, taking keys, before a failure goes back to it: one typed into the half second it
    // starts in is dropped (fake-desk-claude.mjs drain).
    const atPrompt = await until(() => board.boatReady() || null, 15000);
    const boat0 = atPrompt && await until(async () => { const w = await boatW(); return w && (w.sessions || []).some((x) => x.mine && x.live) ? w : null; }, 15000);
    const pane = ((boat0 && boat0.sessions) || []).find((x) => x.mine && x.live);
    const typedIn = () => board.boatTyped().join('\n');
    await post('/api/settings/checker', { on: true });
    const out1 = await board.again(1);
    const r1 = await until(async () => { const w = await boatW(); return w && w.state === 'back' && w.back && w.back.round === 1 && w.back.typed ? w : null; }, 20000);
    // The hub's `typed` is said once its keys are in the pane; the stand-in logs the line once it has read its Return:
    // its log read until the line is there.
    const landed = (...words) => until(() => (words.every((x) => typedIn().includes(x)) ? true : null), 10000);
    const in1 = r1 && await landed('test_flat_water_drift still fails after fix 1', 'ravenry proof show pf', 'Round 1 of 2.');
    check('back_round_1_typed_into_its_worker', !!atPrompt && !!pane && !!r1 && /EXIT 0/.test(out1) && !!in1, `${out1} | ${typedIn().slice(-400)} | ${JSON.stringify(r1 && r1.back)}`);
    const drawnB = await until(() => pb.evaluate((id) => { const e = document.querySelector(`#dk [data-dk-back="${id}"]`); const chip = document.querySelector('#dk .dk-chip.bk'); return e && chip ? { line: e.innerText, chip: chip.textContent, head: (document.getElementById('dk-back') || {}).textContent } : null; }, boat0.id), 10000);
    check('back_sent_back_on_the_desk', !!drawnB && /1 failed · back to its worker at \d\d:\d\d, round 1 of 2/.test(drawnB.line) && drawnB.chip === T('desk.nBack', { n: 1 }) && /^Sent back/.test(drawnB.head || ''), JSON.stringify(drawnB));
    await pb.evaluate(() => document.getElementById('dk-back').scrollIntoView({ block: 'center' }));
    await sleep(300);
    await shot(pb, 'back-412-desk');
    await pb.evaluate(() => window.scrollTo(0, 0));
    await sleep(200);
    await shot(pb, 'back-412-chips');
    // Its line opens its failed proof, full screen.
    await pb.evaluate((id) => document.querySelector(`#dk [data-dk-back="${id}"]`).scrollIntoView({ block: 'center' }), boat0.id);
    await pb.tap(`#dk [data-dk-back="${boat0.id}"]`);
    const box = await until(() => pb.evaluate(() => { const e = document.querySelector('#dk-pf:not([hidden]) .bk-box'); return e ? { text: e.innerText, buttons: [...e.querySelectorAll('[data-dk="back"]')].map((b) => b.textContent), failed: !!document.querySelector('#dk-pf .pf-st.st-failed'), h: document.querySelector('#dk-pf .pf-h').textContent } : null; }), 6000);
    check('back_proof_page_box_and_answers', !!box && box.failed && /^Sent back to its worker at \d\d:\d\d, round 1 of 2/.test(box.text) && box.text.includes(T('desk.backBoxNote')) && JSON.stringify(box.buttons) === JSON.stringify([T('desk.backAddNote'), T('desk.backDrop'), T('desk.backNotReal')]), JSON.stringify(box));
    await pb.evaluate(() => document.querySelector('#dk-pf .bk-box').scrollIntoView({ block: 'center' }));
    await sleep(300);
    await shot(pb, 'back-412-proof');
    const nNote = (typedIn().match(/A note from the person/g) || []).length;
    await pb.fill('#dk-pf .pf-note input', 'The drift test runs on the flat-water scene');
    const no = await pb.evaluate(() => { const i = document.querySelector('#dk-pf .pf-note input'); return { focused: document.activeElement === i, outline: getComputedStyle(i).outlineStyle }; });
    check('proof_note_no_outline_on_focus', no.focused && no.outline === 'none', JSON.stringify(no));
    await pb.tap('#dk-pf [data-dk="back"][data-dk-act="note"]');
    const noted = await until(() => ((typedIn().match(/A note from the person/g) || []).length > nNote && typedIn().includes('The drift test runs on the flat-water scene') ? true : null), 10000);
    const noteShown = noted && await until(() => pb.evaluate(() => { const e = document.querySelector('#dk-pf .bk-box .bk-n'); return e ? e.textContent : null; }), 6000);
    check('back_add_a_note_reaches_its_worker', !!noted && /^Your note at \d\d:\d\d: The drift test runs on the flat-water scene$/.test(noteShown || '') && posts.some((x) => x.path === '/api/works/back' && /"act":"note"/.test(x.body)), noteShown);
    await pb.evaluate(() => window.ravenryBack());
    await until(() => pb.evaluate(() => !document.getElementById('dk').hidden), 5000);
    // Round 2, then the person's call.
    await board.again(2);
    const r2 = await until(async () => { const w = await boatW(); return w && w.back && w.back.round === 2 && w.back.typed ? w : null; }, 20000);
    const in2 = r2 && await landed('after fix 2', 'Round 2 of 2.');
    check('back_round_2_typed', !!r2 && !!in2, typedIn().slice(-300));
    const typed2 = typedIn();
    await board.again(3);
    const callW = await until(async () => { const w = await boatW(); return w && w.state === 'you' && w.back && w.back.calls.length === 1 ? w : null; }, 20000);
    const ci = callW ? (callW.checks || []).filter((x) => x.frozen !== false).findIndex((x) => x.key === callW.back.calls[0].check) : -1;
    const cardSel = `#dk [data-dk-card="back:${boat0.id}:${ci}"]`;
    const card = callW && await until(() => pb.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'center' }); return { text: e.innerText, rows: [...e.querySelectorAll('[data-dk="back"]')].map((b) => b.innerText.trim()) }; }, cardSel), 10000);
    await sleep(1500);
    check('back_after_round_2_the_persons_call_nothing_typed', !!card && typedIn() === typed2 && card.text.includes(T('desk.backCall', { n: 2, text: callW.back.calls[0].text })) && card.text.includes(T('pdesk.kindFailed')) && JSON.stringify(card.rows) === JSON.stringify([T('desk.backSendAgain'), T('desk.backDrop'), T('desk.backNotReal')]) && !/accept/i.test(card.rows.join(' ')), JSON.stringify(card));
    await sleep(200);
    await shot(pb, 'back-412-call');
    await pb.fill(`${cardSel} textarea`, 'Run it on the flat-water scene first');
    await pb.tap(`${cardSel} [data-dk-act="send"]`);
    const again = await until(() => (typedIn().includes('The person sends this failed check back to you') && typedIn().includes('The person adds: Run it on the flat-water scene first.') && typedIn().includes('Round 3, sent by the person.') ? true : null), 10000);
    const sentLineB = again && await until(() => pb.evaluate((k) => { const e = document.querySelector(`#dk [data-dk-sent="${k}"]`); return e ? e.innerText : null; }, `back:${boat0.id}:${ci}`), 6000);
    const r3 = (await until(async () => { const w = await boatW(); return w && w.back && w.back.round === 3 ? w : null; }, 8000)) || {};
    check('back_send_back_again_from_the_call', !!again && !!sentLineB && sentLineB.includes(T('desk.backSentToast', { text: callW.back.calls[0].text })) && r3.state === 'back', `${sentLineB} ${JSON.stringify(r3 && r3.back)}`);
    await board.again(4);
    const call2 = await until(async () => { const w = await boatW(); return w && w.state === 'you' && w.back && w.back.calls.length === 1 ? w : null; }, 20000);
    const card2 = call2 && await until(() => pb.evaluate((x) => { const e = document.querySelector(x); if (!e || !e.querySelector('[data-dk-act="drop"]')) return null; e.scrollIntoView({ block: 'center' }); return true; }, cardSel), 10000);
    if (card2) await pb.tap(`${cardSel} [data-dk-act="drop"]`);
    const dropped = await until(async () => { const w = await boatW(); const cc = w && (w.checks || []).filter((x) => x.frozen !== false)[ci]; return cc && cc.state === 'dropped' && !w.back ? w : null; }, 10000);
    const inDrop = dropped && await landed('The person dropped the done-when check');
    check('back_drop_this_check_from_the_call', !!dropped && !!inDrop && dropped.total === 1, JSON.stringify(dropped && { s: dropped.state, t: dropped.total, p: dropped.proven }));
    const tile = dropped && await until(() => pb.evaluate(() => !!document.querySelector('#dk .pf-tile.st-dropped')), 6000);
    check('back_a_dropped_check_drawn_grey', !!tile);
    {
      const dw = await tileWords(pb);
      check('back_dropped_tile_words_whole_at_412', !!tile && wordsOk(dw), JSON.stringify(dw));
      const { c: c3, p: p3 } = await opened(360, 800);
      const at = await until(() => p3.evaluate(() => { const e = document.querySelector('#dk .pf-tile.st-dropped'); if (!e) return null; e.scrollIntoView({ block: 'center' }); return true; }), 8000);
      const w3 = await tileWords(p3);
      check('back_dropped_tile_words_whole_at_360', !!at && wordsOk(w3), JSON.stringify(w3));
      await shot(p3, 'back-360-dropped');
      await c3.close();
    }
    await post('/api/settings/checker', { on: false });
    await c.close();
  }
  // ---------------------------------------------------------------- Talk (docs/PHONE.md "Talk on the phone")
  // Last: the talk makes a piece of work in reel-maker and Start it types into its session (desk-talk-check.mjs).
  await talkChecks({ board, ctx: (w, h) => ctx(w, h), url: (hash) => `${PH}/?k=${encodeURIComponent(KEY)}${hash}`, check, shot });
  // ---------------------------------------------------------------- New work in its own worktree (docs/CHECKER.md step 6)
  // Made through Talk's Start it in bike-shop, a repository of its own (macos/scripts/worktree-fixture.mjs): its
  // card says where it runs; Accept refused with changes in the way, the reason on the card; then merged; main moves:
  // Roll back, said first on the card; rolled back, its Moving row says where it runs again.
  {
    const k = await worktreeWork({ url: base, root: hub.root, home: hub.home });
    const wst = async () => ((await hub.state()).works || []).find((x) => x.id === k.id) || null;
    const w0 = await wst();
    const { c, p } = await opened(412, 915);
    const card = `#dk article.dk-acc[data-dk-work="${k.id}"]`;
    const where = await until(() => p.evaluate((x) => { const e = document.querySelector(x + ' .dk-where'); if (!e) return null; e.scrollIntoView({ block: 'center' }); return e.textContent; }, card), 10000);
    check('wt_ready_card_says_where_it_runs', where === T('desk.runsIn', { folder: w0.worktree.name, branch: w0.worktree.branch }), where);
    // Its check ticked by its worker with nothing that checked it (the checker off): the tile says "ticked", not "no
    // proof", and the count "1 of 1 ticked by the worker", not "proven" in green.
    const said = await p.evaluate((x) => { const e = document.querySelector(x); const pr = e.querySelector('.dk-prov'); return { tiles: [...e.querySelectorAll('.pf-tile')].map((t) => [t.className.replace('pf-tile ', ''), (t.querySelector('.pf-big') || {}).textContent]), prov: pr && pr.textContent, quiet: !!pr && pr.classList.contains('tk') }; }, card);
    check('wt_tile_says_ticked_not_no_proof', said.tiles.length === 1 && said.tiles[0][0] === 'st-claimed' && said.tiles[0][1] === T('desk.proofStateClaimed'), JSON.stringify(said.tiles));
    check('wt_count_says_ticked_not_proven', said.prov === T('desk.ticked', { n: 1, of: 1 }) && said.quiet, JSON.stringify(said));
    // Every Ready card: its count as its tiles say it, never "all proven" while a tile that counts is not proven (a
    // dropped check no longer counts).
    const ready = ((await hub.state()).works || []).filter((x) => x.state === 'ready' && x.total);
    const counts = await p.evaluate(() => [...document.querySelectorAll('#dk article.dk-acc:not(.ck-card)')].map((e) => ({ id: e.dataset.dkWork, prov: (e.querySelector('.dk-prov') || {}).textContent, tiles: [...e.querySelectorAll('.pf-tile')].map((t) => (t.className.match(/st-(\w+)/) || [])[1]) })));
    const disagree = counts.filter((x) => { const w = ready.find((r) => r.id === x.id); return w && (x.prov !== countOf(w, T).words || (x.tiles.some((s) => s !== 'proven' && s !== 'dropped') && x.prov === T('desk.proven', { n: w.total, of: w.total }))); });
    check('desk_counts_agree_with_tiles', counts.length > 0 && !disagree.length, JSON.stringify(disagree.length ? disagree : counts));
    await shot(p, 'wt-412-ready');
    const ww = await tileWords(p);
    check('wt_tiles_words_whole_at_412', wordsOk(ww), JSON.stringify(ww));
    {
      const { c: c3, p: p3 } = await opened(360, 780);
      const at = await until(() => p3.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'center' }); return true; }, card), 8000);
      const wide3 = await p3.evaluate(() => document.documentElement.scrollWidth);
      check('wt_ready_card_whole_at_360', !!at && wide3 <= 360, `${wide3}`);
      const w3 = await tileWords(p3);
      check('wt_tiles_words_whole_at_360', wordsOk(w3), JSON.stringify(w3));
      await shot(p3, 'wt-360-ready');
      await c3.close();
    }
    k.dirty();
    await p.tap(`${card} [data-dk="accept"]`);
    const refused = await until(() => p.evaluate((x) => { const e = document.querySelector(x + ' .dk-refused'); return e ? e.textContent : null; }, card), 10000);
    check('wt_accept_refused_the_reason_on_its_card', !!refused && refused.startsWith('Not accepted. Your main folder has changes in the way: src/tail.js.') && (await wst()).state === 'ready', refused);
    const wide = await p.evaluate(() => document.documentElement.scrollWidth);
    check('wt_nothing_cut_at_412', wide <= 412, `${wide}`);
    await p.evaluate((x) => document.querySelector(x).scrollIntoView({ block: 'center' }), card);
    await shot(p, 'wt-412-accept-refused');
    k.clean();
    await p.tap(`${card} [data-dk="accept"]`);
    // Done today is folded on this page (a fresh load): opened to read its accepted line.
    if (await until(() => p.$('#dk-done [data-dk="done-fold"][aria-expanded="false"]'), 12000)) await p.tap('#dk-done [data-dk="done-fold"]');
    const line = `#dk [data-dk-accepted="${k.id}"]`;
    const merged = await until(() => p.evaluate((x) => { const e = document.querySelector(x + ' .dk-merged'); return e ? e.textContent : null; }, line), 12000);
    check('wt_accept_merges_said_on_its_line', !!merged && /^Merged into main at [0-9a-f]{7}, a fast-forward\./.test(merged), merged);
    k.moveMain();
    const ask = await until(() => p.evaluate((x) => { const e = document.querySelector(x + ' [data-dk="rollback-ask"]'); if (!e) return null; e.scrollIntoView({ block: 'center' }); return true; }, line), 15000);
    if (ask) await p.tap(`${line} [data-dk="rollback-ask"]`);
    const say = await until(() => p.evaluate((x) => { const e = document.querySelector(x + ' .dk-confirm'); return e ? { text: e.innerText, go: !!e.querySelector('[data-dk="rollback"]'), no: !!e.querySelector('[data-dk="rollback-cancel"]') } : null; }, line), 6000);
    check('wt_roll_back_said_first_on_its_line', !!ask && !!say && say.text.includes(T('desk.rollBackSay', { base: 'main' })) && say.go && say.no && (await wst()).state === 'accepted', JSON.stringify(say));
    await sleep(200);
    await shot(p, 'wt-412-roll-back');
    await p.tap(`${line} [data-dk="rollback"]`);
    const back = await until(async () => { const w = await wst(); return w && w.state !== 'accepted' && w.worktree.rolledBack ? w : null; }, 12000);
    // All its steps still ticked: ready to accept again, its card saying where it runs and that it was rolled back.
    const row = back && await until(() => p.evaluate((x) => { const e = document.querySelector(x + ' .dk-where'); if (!e || !/rolled back/.test(e.textContent)) return null; e.closest('article').scrollIntoView({ block: 'center' }); return e.textContent; }, card), 8000);
    check('wt_rolled_back_its_card_says_where', !!row && row.startsWith(T('desk.runsIn', { folder: back.worktree.name, branch: back.worktree.branch })) && row.includes('rolled back at') && posts.some((x) => x.path === '/api/works/reopen' && /"rollBack":true/.test(x.body)), row);
    await sleep(200);
    await shot(p, 'wt-412-rolled-back');
    const wr = await tileWords(p);
    check('wt_rolled_back_tiles_words_whole_at_412', wordsOk(wr), JSON.stringify(wr));
    // Its proof opened: The worker says holds the worker's own lines only, never what the hub did to the work.
    const mine = (back ? back.checks : []).flatMap((x) => (x.proofs || []).map((y) => y.text));
    await p.evaluate((h) => { location.hash = h; }, `#/desk/proof/${encodeURIComponent(k.id)}/0`);
    const worker = await until(() => p.evaluate(() => { const e = document.getElementById('dk-pf'); return e && !e.hidden && e.querySelector('.pf-worker') ? [...e.querySelectorAll('.pf-worker')].map((x) => x.textContent) : null; }), 8000);
    check('wt_worker_says_only_its_lines', !!worker && worker.length > 0 && worker.every((l) => mine.includes(l)) && !worker.some((l) => /^(Runs in|Merged into|Rolled back|Accepted at)/.test(l)), JSON.stringify({ worker, mine }));
    await p.evaluate(() => { location.hash = '#/desk'; });
    {
      const { c: c3, p: p3 } = await opened(360, 780);
      const at = await until(() => p3.evaluate((x) => { const e = document.querySelector(x + ' .dk-where'); if (!e) return null; e.closest('article').scrollIntoView({ block: 'center' }); return true; }, card), 8000);
      const wide3 = await p3.evaluate(() => document.documentElement.scrollWidth);
      check('wt_rolled_back_whole_at_360', !!at && wide3 <= 360, `${wide3}`);
      const w3 = await tileWords(p3);
      check('wt_rolled_back_tiles_words_whole_at_360', wordsOk(w3), JSON.stringify(w3));
      await shot(p3, 'wt-360-rolled-back');
      await c3.close();
    }
    await c.close();
  }
  await c412.close();
  // ------------------------------------------------------------ a call arriving above, read below Your calls
  // (the new-above picture B, docs/NAVIGATION.md "A call that arrives above: said on the pinned head"; up by itself,
  // 2026-12-16: "when a new card appears the desk doesnt scroll back up, so I miss most cards because I don't see
  // them"): read in the right-hand column's first section (its head pinned under the chips), a new call asked lands
  // above, out of sight. Still, the Desk goes up to it by itself within 2 s, its card under Your calls' head. A scroll
  // just made: the Desk stays where it is, "1 new above ↑" rides on that pinned head, and it goes up once he has been
  // still 5 s. An empty box with the keyboard left 5 s: up all the same. Words typed in a box and not sent: nothing
  // moves however long; the words taken out, up once he has been still 5 s. A tap on the
  // words still goes up at once. Put away (the app in the background) while a call came: the Desk shows its top when
  // he is back. Last of this check: the calls stay open.
  {
    const { c: cn, p: pn } = await opened(412, 700);
    const readBelow = () => pn.evaluate(() => {
      const pin = document.querySelector('#dk [data-dk-col="rest"] .dk-pin');
      if (!pin) return null;
      pin.style.position = 'relative';
      const top = pin.getBoundingClientRect().top + window.scrollY;
      pin.style.position = '';
      const sum = document.querySelector('#dk .dk-sum');
      window.scrollTo(0, Math.round(top - (sum ? sum.getBoundingClientRect().height : 0) + 60));
      return pin.dataset.dkPin;
    });
    const sec = await readBelow();
    await sleep(600);
    const garden = (((await board.hub.state()).projects || []).find((x) => x.id === 'garden-planner') || {}).folder;
    const ask = async (q, a, b) => {
      execFileSync(DESK_BIN, ['ask', q, '--option', a, '--option', b, '--no-wait'], { env: board.env, cwd: garden || os.tmpdir(), stdio: 'ignore' });
      return until(async () => ((await board.hub.state()).checkpoints || []).find((x) => x.title === q && x.state === 'open'), 15000);
    };
    // Where the call's card is: its top against the line under Your calls' head, the page's scroll, the words on the head pinned.
    // The card read now (the first whose top is in sight under the pinned head): it is what holds still while the Desk waits.
    let readSel = null;
    const readCard = async () => { readSel = await pn.evaluate(() => { const el = [...document.querySelectorAll('#dk article[data-dk-card], #dk article[data-dk-work]')].find((x) => { const r = x.getBoundingClientRect(); return r.height > 0 && r.top > 140 && r.top < window.innerHeight - 160; }); return el ? (el.dataset.dkCard ? `#dk article[data-dk-card="${el.dataset.dkCard}"]` : `#dk article[data-dk-work="${el.dataset.dkWork}"]`) : null; }); return readSel; };
    const where = (k) => pn.evaluate(([key, rs]) => {
      const el = document.querySelector(`#dk [data-dk-card="${key}"]`);
      const rd = rs && document.querySelector(rs);
      const pin = document.querySelector('#dk [data-dk-pin="calls"]');
      const m = document.querySelector('#dk [data-dk-new]');
      const mp = m && m.closest('.dk-pin');
      return { top: el ? Math.round(el.getBoundingClientRect().top) : null, line: pin ? Math.round(pin.getBoundingClientRect().bottom) : null, y: Math.round(window.scrollY),
        read: rd ? Math.round(rd.getBoundingClientRect().top) : null, mark: m ? m.innerText.replace(/\s+/g, ' ').trim() : null, markPin: mp ? mp.dataset.dkPin : null, stuck: !!(mp && mp.classList.contains('stuck')) };
    }, [k, readSel]);
    const inSight = (w) => !!w && w.top != null && w.top >= w.line - 1 && w.top <= w.line + 40;
    // Read every 100 ms until `done` holds (or `ms` passed): each read with its time from `t0`.
    const watchUp = async (k, t0, ms, done = inSight) => { const reads = []; while (Date.now() - t0 < ms) { const w = await where(k); reads.push({ ...w, at: Date.now() - t0 }); if (done(w)) break; await sleep(100); } return reads; };
    // Still (nothing touched since the page opened): up by itself, the call in sight within 2 s of its card drawn.
    const cp1 = await ask('Water the seedlings at dawn or at dusk?', 'At dawn', 'At dusk');
    const k1 = cp1 && `cp:${cp1.id}`;
    const drawn1 = k1 && await until(() => pn.evaluate((key) => !!document.querySelector(`#dk [data-dk-card="${key}"]`), k1), 10000, 50);
    const t1 = Date.now();
    const r1 = drawn1 ? await watchUp(k1, t1, 4000) : [];
    const last1 = r1[r1.length - 1];
    check('new_above_goes_up_by_itself_when_still', !!sec && inSight(last1) && last1.at <= 2000 && !last1.mark && r1[0].y > last1.y, JSON.stringify({ sec, first: r1[0], last: last1 }));
    await shot(pn, 'new-above-412-up-by-itself');
    // A scroll just made (the wheel): it stays, the words on the pinned head, then up once he has been still 5 s.
    await readBelow();
    await sleep(400);
    await pn.mouse.move(200, 400);
    await pn.mouse.wheel(0, 2);
    const tw = Date.now();
    await sleep(200);
    await readCard();
    const y2 = (await where('')).read;
    const cp2 = await ask('Thin the carrots this week or next?', 'This week', 'Next week');
    const k2 = cp2 && `cp:${cp2.id}`;
    const said = k2 && await until(async () => { const w = await where(k2); return w.mark ? { ...w, at: Date.now() - tw } : null; }, 4500, 50);
    check('new_above_rides_on_the_section_head_read', !!said && said.markPin === sec && said.stuck && said.mark === T('desk.newAboveOne') && y2 != null && Math.abs(said.read - y2) <= 2 && said.at < 4500, JSON.stringify({ sec, readSel, said, y2 }));
    await shot(pn, 'new-above-412-below');
    const r2 = said ? await watchUp(k2, tw, 9000) : [];
    const moved2 = r2.find((w) => w.read == null || Math.abs(w.read - y2) > 2);
    const last2 = r2[r2.length - 1];
    check('new_above_waits_5s_after_a_scroll_then_goes_up', !!said && !!moved2 && moved2.at >= 4800 && inSight(last2) && last2.at <= 7500 && !last2.mark, JSON.stringify({ y2, moved: moved2, last: last2 }));
    await shot(pn, 'new-above-412-up-after-the-quiet');
    // The last call's box in Your calls, in the middle of the screen, tapped (the keyboard in it).
    const boxAt = async () => {
      const sel = await pn.evaluate(() => {
        const fs = [...document.querySelectorAll('#dk [data-dk-col="calls"] article[data-dk-card] .dk-say textarea')];
        const f = fs[fs.length - 1];
        if (!f) return null;
        f.closest('article').scrollIntoView({ block: 'center' });
        return `#dk article[data-dk-card="${f.closest('article').dataset.dkCard}"] .dk-say textarea`;
      });
      await sleep(400);
      if (sel) await pn.tap(sel);
      await sleep(300);
      return sel;
    };
    const kbIn = (sel) => pn.evaluate((x) => !!x && document.activeElement === document.querySelector(x), sel);
    // An empty box with the keyboard, then nothing: it holds nothing once he is still 5 s (one tapped and left would
    // hold the Desk for good); the Desk goes up, the keyboard kept in the box.
    const boxSel = await boxAt();
    const tb = Date.now();
    const y3 = Math.round(await pn.evaluate(() => window.scrollY));
    const cp3 = await ask('Stake the tomatoes now or after the rain?', 'Now', 'After the rain');
    const k3 = cp3 && `cp:${cp3.id}`;
    const r3 = k3 ? await watchUp(k3, tb, 9000) : [];
    const moved3 = r3.find((w) => w.y !== y3);
    const last3 = r3[r3.length - 1];
    const kb3 = await kbIn(boxSel);
    check('new_above_empty_box_left_5s_goes_up', !!boxSel && !!moved3 && moved3.at >= 4500 && inSight(last3) && last3.at <= 7500 && kb3, JSON.stringify({ boxSel, y3, moved: moved3, last: last3, kb3 }));
    await shot(pn, 'new-above-412-empty-box-goes-up');
    // Words typed in it, not sent: nothing moves however long; the words taken out again, up once he is still 5 s.
    await boxAt();
    await pn.keyboard.type('Not sent yet');
    const tw4 = Date.now();
    const y4 = Math.round(await pn.evaluate(() => window.scrollY));
    const cpw = await ask('Prune the roses in March?', 'Yes', 'In April');
    const kw = cpw && `cp:${cpw.id}`;
    const rw = kw ? await watchUp(kw, tw4, 7500, () => false) : [];
    const kbw = await kbIn(boxSel);
    check('new_above_never_moves_while_a_box_holds_words', rw.length > 20 && rw.every((w) => w.y === y4 && !inSight(w)) && kbw, JSON.stringify({ y4, reads: rw.length, moved: rw.find((w) => w.y !== y4) || null, kbw }));
    await pn.keyboard.press('ControlOrMeta+a');
    await pn.keyboard.press('Backspace');
    const tc = Date.now();
    const rc = kw ? await watchUp(kw, tc, 9000) : [];
    const movedc = rc.find((w) => w.y !== y4);
    const lastc = rc[rc.length - 1];
    check('new_above_goes_up_once_its_words_are_gone', !!movedc && movedc.at >= 4500 && inSight(lastc) && lastc.at <= 7500, JSON.stringify({ moved: movedc, last: lastc }));
    await pn.evaluate(() => document.activeElement && document.activeElement.blur());
    await sleep(600);
    // A tap on the words still goes up at once (a scroll just made, so it would wait).
    await readBelow();
    await sleep(300);
    await pn.mouse.wheel(0, 2);
    const cp4 = await ask('Net the berries today?', 'Yes', 'Not yet');
    const k4 = cp4 && `cp:${cp4.id}`;
    const said4 = k4 && await until(async () => { const w = await where(k4); return w.mark ? w : null; }, 4000, 50);
    if (said4) await pn.tap('#dk [data-dk-new]');
    await sleep(400);
    const up = k4 && await where(k4);
    check('new_above_tap_goes_up_from_below', !!said4 && inSight(up) && !up.mark, JSON.stringify({ said4, up }));
    await shot(pn, 'new-above-412-gone-up');
    // Put away while a call came (the app in the background: hidden, as Android and iOS tell the page): the top when back.
    await readBelow();
    await sleep(300);
    const away = (h) => pn.evaluate((hide) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => hide }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hide ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, h);
    await away(true);
    const yAway = Math.round(await pn.evaluate(() => window.scrollY));
    readSel = null;
    const cp5 = await ask('Mulch the beds before the frost?', 'Yes', 'No');
    const k5 = cp5 && `cp:${cp5.id}`;
    await (k5 && until(() => pn.evaluate((key) => !!document.querySelector(`#dk [data-dk-card="${key}"]`), k5), 10000, 50));
    await sleep(600);
    const hidden = k5 && await where(k5);
    await away(false);
    await sleep(300);
    const back = k5 && await where(k5);
    check('back_from_the_background_shows_the_top', !!k5 && yAway > 0 && !!hidden && hidden.y > 0 && hidden.top < 0 && !!back && back.y === 0 && back.top != null && back.top > 0 && back.top < 700, JSON.stringify({ yAway, hidden, back }));
    await shot(pn, 'new-above-412-back-from-background');
    await cn.close();
  }
  // ---------------------------------------------------------------- a done piece of work's session at work again
  // 2026-12-15 (a project working, nothing under Working on the Desk): its session, asked something new after
  // its piece of work was done by itself, was held inside that done work, a line under Done today, so nothing showed
  // under Working. The work done (by itself again, its plan's last step ticked), its session at work: a Working row of
  // its own, under Working, Done today (folded) after it. Last: its session stays at work.
  {
    const { c: cw, p: pw } = await opened(412, 915);
    const wf = path.join(hub.root, readyWork.project, 'BRIEF.md');
    const hm = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
    const md = fs.readFileSync(wf, 'utf8');
    if (md.includes('- [ ] Do: Tell the testers once you accept it')) fs.writeFileSync(wf, md.replace('- [ ] Do: Tell the testers once you accept it', `- [x] Do: Tell the testers once you accept it\n  - Proof: told in the testers' channel again (${hm})`));
    const done = await until(async () => ((await hub.state()).works || []).find((w) => w.id === readyWork.id && w.state === 'accepted'), 15000);
    await hub.work(readyWork.project, 'Some units still read wrong on the small widget', 'Checking the small widget.');
    const wr = await until(async () => (((await hub.state()).desk || {}).sessions || []).find((x) => x.project === readyWork.project && x.group === 'moving'), 15000);
    const k = wr ? `s:${wr.key}` : '-';
    const under = await until(() => pw.evaluate(([key, id]) => {
      const e = document.querySelector(`#dk .dk-mv[data-dk-key="${key}"]`);
      const sec = e && e.closest('.dk-sec');
      if (!sec) return null;
      e.scrollIntoView({ block: 'center' });
      const d = document.getElementById('dk-done'), m = document.getElementById('dk-moving');
      return { head: (sec.querySelector('h2.dk-h') || {}).id || '', done: !!d && !!m && !!(m.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING) };
    }, [k, readyWork.id]), 10000);
    const ws = ((await hub.state()).works || []).find((w) => w.id === readyWork.id) || {};
    check('done_work_session_working_again_under_working', !!done && !!wr && !wr.inWork && wr.work === null && !!under && under.head === 'dk-moving' && under.done && ws.state === 'accepted' && !ws.working,
      JSON.stringify({ done: !!done, row: wr && { group: wr.group, inWork: wr.inWork, work: wr.work }, under, work: { state: ws.state, working: ws.working } }));
    await sleep(300);
    await shot(pw, 'desk-412-done-work-session-working');
    await cw.close();
  }
  // ---------------------------------------------------------------- a hand-off moves the open chat to its fresh session
  // 2026-12-16 ("After a hand off the old chat stays focused"; hub/docs/HANDOFF.md, Where the hand-off lands):
  // chord-lab's chat open, words typed in its box and not sent; it hands off, its fresh session's tab opened and still
  // starting when the old session ends and leaves the board (demo-hub.mjs handoff, end, freshStarts): the chat stays
  // on the old session meanwhile, then is the fresh session's (its key read, its title on top), the words still in
  // the box. jump-game's chat open, it ends with no hand-off: its chat stays on it. Last: both sessions gone.
  {
    const { c: ch, p: ph } = await opened(412, 915);
    const gets = [];
    ph.on('request', (r) => { if (r.method() === 'GET' && /\/api\/desk\/chat\?/.test(r.url())) gets.push(new URL(r.url()).searchParams.get('key')); });
    const openChatOf = (k) => ph.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); b.remove(); }, k);
    const head = () => ph.evaluate(() => ((document.querySelector('#pbar .dk-cht') || document.getElementById('dk-ch-head') || {}).innerText || '').replace(/\s+/g, ' ').trim());
    const chatOn = () => ph.evaluate(() => !document.getElementById('dk-chat').hidden && document.querySelectorAll('#dk-ch .ch-it, #dk-ch .ch-me').length > 0);
    const sessionsOf = async (pid) => ((await hub.state()).projects.find((x) => x.id === pid) || {}).sessions || [];
    const oldRow = (await hub.state()).desk.sessions.find((x) => x.project === 'chord-lab');
    await openChatOf(oldRow.key);
    const up = await until(chatOn, 10000);
    const WORDS = 'Keep the minor chords for the next pass';
    await ph.fill('#dk-ch-foot textarea', WORDS);
    const fresh = await hub.handoff('chord-lab', { start: false, topic: 'Chord names' });
    const linked = await until(async () => (await sessionsOf('chord-lab')).some((s) => s.freshSurface === fresh.surfaceId), 15000);
    await sleep(3000);
    await hub.end('chord-lab');
    const left = await until(async () => !(await sessionsOf('chord-lab')).some((s) => s.surfaceId === oldRow.surfaceId), 15000);
    await sleep(3000);
    const meanwhile = { head: await head(), last: gets[gets.length - 1] || null, open: await chatOn() };
    check('handoff_chat_waits_while_fresh_starts', !!up && !!linked && !!left && meanwhile.open && meanwhile.last === oldRow.key && meanwhile.head.includes(oldRow.title),
      JSON.stringify({ up, linked: !!linked, left: !!left, meanwhile, old: oldRow.key, title: oldRow.title }));
    await hub.freshStarts('chord-lab');
    const freshRow = await until(async () => ((await hub.state()).desk.sessions || []).find((x) => x.key === fresh.key), 15000);
    const moved = !!freshRow && await until(async () => gets.includes(fresh.key) && (await head()).includes(freshRow.title) && (await chatOn()), 15000);
    const box = await ph.evaluate(() => (document.querySelector('#dk-ch-foot textarea') || {}).value || '');
    check('handoff_chat_follows_fresh', !!moved && box === WORDS, JSON.stringify({ fresh: fresh.key, title: freshRow && freshRow.title, head: await head(), gets: gets.slice(-3), box }));
    await shot(ph, 'chat-412-handoff-follows');
    // A session that ends with no hand-off: its chat stays on it.
    const jump = (await hub.state()).desk.sessions.find((x) => x.project === 'jump-game');
    await openChatOf(jump.key);
    await until(async () => gets[gets.length - 1] === jump.key && (await chatOn()), 10000);
    await hub.end('jump-game');
    const jumpGone = await until(async () => !(await sessionsOf('jump-game')).some((s) => s.surfaceId === jump.surfaceId), 15000);
    await sleep(3000);
    const stays = { head: await head(), last: gets[gets.length - 1] || null, open: await chatOn() };
    check('handoff_ended_no_fresh_chat_stays', !!jumpGone && stays.open && stays.last === jump.key && stays.head.includes(jump.title), JSON.stringify({ jumpGone: !!jumpGone, stays, want: jump.key }));
    await shot(ph, 'chat-412-ended-no-fresh');
    await ch.close();
  }
  // Every view this run opened, as it was drawn: none said "[object Object]", nor passed a hub object where words go.
  await sleep(300);
  check('no_view_says_object_object', !objSeen.length, objSeen.join('\n'));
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
