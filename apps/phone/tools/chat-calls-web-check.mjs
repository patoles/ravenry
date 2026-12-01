#!/usr/bin/env node
// A session's calls inside its chat on the phone (2026-11-30: "I noticed
// choice cards don't appear inside chat, need to leave chat and find the
// card"), on the made-up board of desk-board.mjs, in headless Chromium at
// 412 x 915, signed in as a phone. garden-planner's pane asks an ask and an
// approve, paper-boat's a pick (real calls of this check's ravenryd).
//
// It checks, by the person's taps and what lands at the hub:
// - garden-planner's chat shows its waiting ask and approve at its foot,
//   after everything else, the oldest first, as the Desk draws them (the
//   ask's options, Approve and Deny), with no link to the chat it is in;
//   paper-boat's shows its pick with its pictures;
// - the ask answered in the chat: the hub has it answered, the Desk's calls
//   no longer list it, and the chat (still open) has it as "You · on a card"
//   with the answer, the card gone, the approve still waiting the last
//   thing under it;
// - the pick answered in the chat the same way;
// - each card answered shows in its place as the Desk drew it, small: its
//   question, its options (a pick's pictures small, with their names), the one chosen with
//   its check, also once the hub's chat has it (read again);
// - his session's shape (2026-12-01, firefret on the phone: "last Claude
//   reply appears above my previous message. Also the cards and card choices
//   are not visible in chat"): a long pasted message sent while it works
//   (written with its line breaks as spaces), a "! command" sent from the
//   chat, words the transcript has not written yet: each once, in time
//   order, Claude's reply after each under it, nothing left at the foot but
//   the call still waiting;
// - nothing cut at 412: no sideways scroll, every card inside the screen.
//
//   node tools/chat-calls-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runDir } from './run-dir.mjs';
import { lineFor } from '../../../hub/server/cardanswer.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const APP = path.resolve(HERE, '..');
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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  guardSpawns();
  const { lanAddress, phoneProxy } = await import('../../../hub/tools/as-phone.mjs');
  const { startDeskBoard, ASK, PICK } = await import('./desk-board.mjs');
  const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'chat-calls-web-check'));
  const WORK = runDir('rvcc-');
  const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
  const LAN = lanAddress();
  if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header).'); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  let failed = 0, passed = 0;
  const pictures = [];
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
    const open = (kind) => (st.checkpoints || []).find((c) => c.state === 'open' && c.kind === kind && c.surfaceId);
    const ask = open('ask'), approve = open('approve'), pick = open('pick');
    const keyOf = (c) => `${c.projectId}/${c.surfaceId}`;
    check('calls_from_session_panes', !!ask && !!approve && !!pick && keyOf(ask) === keyOf(approve), JSON.stringify([ask, approve, pick].map((c) => c && [c.kind, c.projectId, c.surfaceId])));
    fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
    browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
    const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    const p = await c.newPage();
    p.on('pageerror', (e) => check('no_page_error', false, e.message));
    const shot = async (name) => { await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; }); await sleep(200); const f = path.join(OUT, name + '.png'); await p.screenshot({ path: f }); pictures.push(f); };
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
    await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
    const openChat = async (key) => {
      await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); }, key);
      await until(() => p.evaluate(() => !document.getElementById('dk-chat').hidden && !/^Reading/.test(document.getElementById('dk-ch').innerText.trim())), 15000);
    };
    const inChat = (cardKey) => p.evaluate((k) => {
      const card = document.querySelector(`#dk-ch .ch-call [data-dk-card="${CSS.escape(k)}"]`);
      if (!card) return null;
      const r = card.getBoundingClientRect();
      const kids = [...document.querySelectorAll('#dk-ch > *')];
      const at = kids.findIndex((x) => x.contains(card));
      return { text: card.innerText, rows: [...card.querySelectorAll('[data-dk]')].map((b) => b.dataset.dk), pics: [...card.querySelectorAll('img')].length, chatLink: !!card.querySelector('[data-dk="chat"]'), left: Math.round(r.left), right: Math.round(r.right), place: at, of: kids.length };
    }, cardKey);
    // What the chat ends with: each child's kind ('call' for a waiting call, with its key), the last ones last.
    const foot = () => p.evaluate(() => [...document.querySelectorAll('#dk-ch > *')].map((e) => (e.classList.contains('ch-call') ? `call ${e.querySelector('[data-dk-card]').dataset.dkCard}` : e.className.split(' ')[0])));
    const fit = () => p.evaluate(() => ({ scroll: document.documentElement.scrollWidth, W: document.documentElement.clientWidth, out: [...document.querySelectorAll('#dk-ch .ch-call .dk-card, #dk-ch .ch-call button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -0.5 || r.right > document.documentElement.clientWidth + 0.5); }).length }));

    // ---- garden-planner's chat: its ask and its approve, waiting, as the Desk draws them.
    await openChat(keyOf(ask));
    const a1 = await until(() => inChat(`cp:${ask.id}`), 10000);
    const ap1 = await inChat(`cp:${approve.id}`);
    check('ask_waiting_shows_in_its_chat', !!a1 && ASK.options.every((o) => a1.text.includes(o)) && a1.text.includes(ASK.question) && a1.rows.filter((x) => x === 'choice').length === ASK.options.length && !a1.chatLink, JSON.stringify(a1));
    check('approve_waiting_shows_in_its_chat', !!ap1 && ap1.rows.includes('approve') && ap1.rows.includes('deny') && !ap1.chatLink, JSON.stringify(ap1));
    const ft = await foot();
    check('waiting_calls_at_the_foot_oldest_first', ft.slice(-2).join(',') === `call cp:${ask.id},call cp:${approve.id}` && ft.slice(0, -2).every((x) => !x.startsWith('call')), JSON.stringify(ft));
    const f1 = await fit();
    check('chat_calls_nothing_cut_412', f1.scroll <= f1.W && !f1.out, JSON.stringify(f1));
    await p.evaluate((k) => { const e = document.querySelector(`#dk-ch [data-dk-card="${CSS.escape(k)}"]`); if (e) e.scrollIntoView({ block: 'center' }); }, `cp:${ask.id}`);
    await sleep(300);
    await shot('chat-calls-ask-waiting');
    // Answered in the chat: the hub has it, the Desk no longer lists it, the chat has it as "You · on a card".
    await p.tap(`#dk-ch [data-dk-card="cp:${ask.id}"] [data-dk="choice"][data-k="1"]`);
    // The hub's state lists the calls still open: an answered one leaves it.
    const closed = (id) => until(async () => { const s = await hub.state(); const x = (s.checkpoints || []).find((y) => y.id === id); return !x || x.state !== 'open' ? { state: x ? x.state : 'gone from the open calls' } : null; }, 10000);
    const done = await closed(ask.id);
    check('ask_answered_in_chat_reaches_hub', !!done, JSON.stringify(done));
    const line = await until(() => p.evaluate((w) => {
      const gone = !document.querySelector(`#dk-ch [data-dk-card="cp:${w.id}"]`);
      const me = [...document.querySelectorAll('#dk-ch .ch-me')].find((m) => m.innerText.includes(w.on) && m.innerText.includes(w.answer));
      return me && gone && !document.getElementById('dk-chat').hidden ? me.innerText : null;
    }, { id: ask.id, on: T('desk.chatOnCard'), answer: ASK.options[1] }), 10000);
    check('ask_answered_in_chat_becomes_its_line_chat_stays', !!line, line || await p.evaluate(() => document.getElementById('dk-ch').innerText.slice(-400)));
    // The call still waiting stays the last thing, under the answered one's line.
    const ft2 = await foot();
    check('still_waiting_call_stays_at_the_foot_under_the_answered_line', ft2[ft2.length - 1] === `call cp:${approve.id}` && ft2[ft2.length - 2] === 'ch-me' && ft2.filter((x) => x.startsWith('call')).length === 1, JSON.stringify(ft2));
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await sleep(300);
    await shot('chat-calls-ask-answered');
    // The card as it was asked, small, in its place: its question, both options, the one chosen with its check.
    const drawn = (id) => p.evaluate((i) => {
      const e = document.querySelector(`#dk-ch .ch-cd[data-ch-card="${CSS.escape(i)}"]`);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { q: (e.querySelector('.cd-q') || {}).innerText || '', opts: [...e.querySelectorAll('.cd-o')].map((o) => o.innerText.trim()), on: [...e.querySelectorAll('.cd-o.on')].map((o) => o.innerText.trim()), kind: (e.querySelector('.cd-l') || {}).innerText || '', left: Math.round(r.left), right: Math.round(r.right) };
    }, id);
    const askDrawn = (d) => !!d && d.q === ASK.question && d.opts.length === ASK.options.length && ASK.options.every((o, k) => d.opts[k].endsWith(o)) && d.on.length === 1 && d.on[0] === ASK.options[1] && d.kind === T('pdesk.kindQuestion') && d.left >= 0 && d.right <= 412;
    const ad = await drawn(ask.id);
    check('ask_answered_in_chat_shows_its_question_options_and_choice', askDrawn(ad), JSON.stringify(ad));
    // The recommended mark (picture B): "Recommended B, you took it" under its question, B chosen (its check, no blue).
    const recDrawn = (id) => p.evaluate((i) => {
      const e = document.querySelector(`#dk-ch .ch-cd[data-ch-card="${CSS.escape(i)}"]`);
      const l = e && e.querySelector('.rline');
      return e ? { line: l ? l.innerText.replace(/\s+/g, ' ').trim() : null, bold: l && l.querySelector('b') ? l.querySelector('b').innerText : null, blue: [...e.querySelectorAll('.cd-o .k')].map((k) => k.classList.contains('rk')), afterQ: !!(l && l.previousElementSibling && l.previousElementSibling.classList.contains('cd-q')) } : null;
    }, id);
    const recShot = async (id, name) => { const el = await p.$(`#dk-ch .ch-cd[data-ch-card="${id}"]`); if (el) { await el.scrollIntoViewIfNeeded(); await sleep(250); const f = path.join(OUT, `${name}.png`); await el.screenshot({ path: f }); pictures.push(f); } };
    const ra = await recDrawn(ask.id);
    check('recommended_mark_ask_answered_you_took_it', !!ra && ra.line === 'B Recommended B, you took it' && ra.bold === 'you took it' && ra.afterQ && ra.blue.every((b) => !b), JSON.stringify(ra));
    await recShot(ask.id, 'rec-chat-took-it');

    // ---- His session's shape (2026-12-01, firefret on the phone: "last Claude reply appears above my previous message.
    // Also the cards and card choices are not visible in chat"): a Ravenry pane's session, a long pasted message sent
    // from the chat while it works (queued, written into the transcript with its line breaks as spaces), a "! command"
    // sent from the chat, Claude's replies after each. Its transcript grows here as Claude Code writes it.
    const TR = hub.transcript('garden-planner');
    const head = JSON.parse(fs.readFileSync(TR, 'utf8').split('\n')[0]);
    let un = 0;
    const rec = (o) => fs.appendFileSync(TR, JSON.stringify({ isSidechain: false, cwd: head.cwd, sessionId: head.sessionId, uuid: `ff${++un}`, timestamp: new Date().toISOString(), ...o }) + '\n');
    const toolRec = (id, d) => { rec({ type: 'assistant', message: { model: 'claude-opus-5-5', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'true', description: d } }] } }); rec({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } }); };
    const said = (text) => { rec({ type: 'assistant', message: { model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text }] } }); rec({ type: 'system', subtype: 'turn_duration', durationMs: 4000 }); };
    const queued = (prompt) => rec({ type: 'attachment', attachment: { type: 'queued_command', prompt, commandMode: 'prompt', origin: { kind: 'human' } } });
    // Sent from the chat's box: what reached the hub to type (this pane plays no Claude Code, so the hub's answer is
    // the one it gives a session at its prompt), the words whole.
    const replies = [];
    await p.route('**/api/desk/reply', async (route) => { try { replies.push(JSON.parse(route.request().postData() || '{}')); } catch { /* none */ } await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, delivered: 'now', sent: '' }) }); });
    const send = async (text) => {
      await p.fill('#dk-ch-foot textarea', text);
      await p.tap('#dk-ch-foot button[type=submit]');
      // The box takes a paste's line breaks as spaces (app.js), its double spaces kept.
      return until(() => replies.some((x) => x.text === text.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ').trim()), 10000);
    };
    // The ask's answer as the hub types it into its session (server/cardanswer.mjs lineFor), and the reply to it.
    rec({ type: 'user', message: { role: 'user', content: lineFor({ ...ask, title: ASK.question, state: 'answered', options: ASK.options, answer: { choice: 1, option: ASK.options[1] } }) } });
    said('A reminder on the first frost-free day it is.');
    // What the chat shows, in order: each child's kind and its first words.
    const order = () => p.evaluate(() => [...document.querySelectorAll('#dk-ch > *')].map((e) => `${e.classList.contains('ch-call') ? 'call' : e.classList.contains('ch-cd') ? 'card' : e.className.split(' ')[0]}: ${(e.querySelector('.bb, .cd-q, .dk-q') || e).innerText.replace(/\s+/g, ' ').trim().slice(0, 60)}`));
    const LONG = "Hi, We've reviewed the domain you submitted, example.com, but we aren't able to verify the site just yet. Don't worry, this is usually a quick fix.\n\nWhat we found\nTo move forward with your application, our team needs to be able to verify your product and domain.  Currently, your website appears to be:\n- Offline or under construction\n- Restricted by a login wall, geo-blocking or bot protection";
    toolRec('ff-t1', 'Read the review log');
    const sentLong = await send(LONG);
    check('long_message_sent_whole', !!sentLong, JSON.stringify(replies.slice(-1)));
    // Claude Code keeps it as it was typed (its double spaces too); the hub's chat gives it with spaces made one
    // (server/chat.mjs stripMarks): the words on their way are the same words all the same.
    queued(LONG.replace(/[ \t]*[\r\n]+[ \t]*/g, ' '));
    toolRec('ff-t2', 'Check the security log');
    said('The review failed because the bot check blocks its scanner.');
    const one1 = await until(async () => { const o = await order(); return o.some((x) => x.includes('The review failed because')) ? o : null; }, 15000);
    const mine = (o, words) => o.filter((x) => x.startsWith('ch-me') && x.includes(words));
    const at = (o, words) => o.findIndex((x) => x.includes(words));
    check('long_message_once_in_its_place_reply_under_it', !!one1 && mine(one1, "We've reviewed the domain").length === 1 && at(one1, "We've reviewed the domain") < at(one1, 'The review failed because') && one1.filter((x) => !x.startsWith('call')).pop().includes('The review failed because'), JSON.stringify(one1));
    // A "! command" sent from the chat: his, once, above the reply written after it, nothing left under that reply.
    const CMD = "! cf zones settings edit browser_check --body '{\"value\":\"off\"}'";
    const sentCmd = await send(CMD);
    check('command_sent_whole', !!sentCmd, JSON.stringify(replies.slice(-1)));
    rec({ type: 'user', message: { role: 'user', content: `<bash-input>${CMD.slice(2)}</bash-input>` } });
    rec({ type: 'user', message: { role: 'user', content: '<bash-stdout>{"value":"off"}</bash-stdout><bash-stderr></bash-stderr>' } });
    toolRec('ff-t3', 'Check the pages again');
    said('The change worked: every page answers the scanner now.');
    const one2 = await until(async () => { const o = await order(); return o.some((x) => x.includes('The change worked')) && mine(o, 'cf zones').length === 1 ? o : null; }, 15000);
    const cmdLook = await p.evaluate(() => { const b = [...document.querySelectorAll('#dk-ch .ch-me .bb.sh')]; return b.map((x) => ({ text: x.innerText, font: getComputedStyle(x).fontFamily })); });
    check('command_once_above_the_reply_after_it', !!one2 && at(one2, 'cf zones') < at(one2, 'The change worked') && at(one2, 'The review failed because') < at(one2, 'cf zones') && one2.filter((x) => !x.startsWith('call')).pop().includes('The change worked') && cmdLook.length === 1 && cmdLook[0].text === CMD && /mono|Menlo/i.test(cmdLook[0].font), JSON.stringify({ one2, cmdLook }));
    // Words on their way that the transcript has not written yet: above what was written after them, never under it.
    const ASKED = 'Is the review through yet?';
    const sentAsked = await send(ASKED);
    check('question_sent_whole', !!sentAsked);
    said('Still waiting on the review: it takes about ten minutes.');
    const one3 = await until(async () => { const o = await order(); return o.some((x) => x.includes('Still waiting on the review')) ? o : null; }, 15000);
    check('words_on_their_way_above_what_was_written_after', !!one3 && mine(one3, ASKED).length === 1 && at(one3, ASKED) < at(one3, 'Still waiting on the review') && at(one3, 'The change worked') < at(one3, ASKED), JSON.stringify(one3));
    queued(ASKED);
    const one4 = await until(async () => { const o = await order(); return mine(o, ASKED).length === 1 && o.some((x) => x.includes('Still waiting on the review')) ? o : null; }, 15000);
    check('words_written_once_shown_once', !!one4, JSON.stringify(await order()));
    await p.unroute('**/api/desk/reply');
    // The cards as the hub's chat gives them, read again: the ask in its place, with its question, options and choice.
    await p.evaluate(() => { const b = document.querySelector('[data-act="pn-back"]'); if (b) b.click(); });
    await until(() => p.evaluate(() => !document.getElementById('dk').hidden), 6000);
    await openChat(keyOf(ask));
    const ad2 = await until(() => drawn(ask.id), 10000);
    const fromHub = await p.evaluate(async (k) => { const r = await fetch(`/api/desk/chat?key=${encodeURIComponent(k)}`); const j = await r.json(); return (j.items || []).filter((x) => x.kind === 'card').map((x) => ({ title: x.title, options: x.options, chosen: x.chosen, from: x.from })); }, keyOf(ask));
    check('ask_answered_from_the_hub_shows_its_question_options_and_choice', askDrawn(ad2) && fromHub.some((x) => x.title === ASK.question && x.chosen === 1 && JSON.stringify(x.options) === JSON.stringify(ASK.options)), JSON.stringify({ ad2, fromHub }));
    const ft3 = await foot();
    check('waiting_call_still_at_the_foot', ft3[ft3.length - 1] === `call cp:${approve.id}`, JSON.stringify(ft3));
    const f3 = await fit();
    check('his_session_nothing_cut_412', f3.scroll <= f3.W && !f3.out, JSON.stringify(f3));
    // The pictures: his long message, its steps and the reply under it; the command and the reply after it; the
    // answered card with its choice and the call still waiting at the foot.
    const near = async (words, block = 'start') => { await p.evaluate(([w, b]) => { const e = [...document.querySelectorAll('#dk-ch > *')].find((x) => x.innerText.includes(w)); if (e) { e.scrollIntoView({ block: b }); window.scrollBy(0, -70); } }, [words, block]); await sleep(300); };
    await near("We've reviewed the domain");
    await shot('ffchat-order-long-message');
    await near('cf zones');
    await shot('ffchat-order-command');
    await near(ASK.question);
    await shot('ffchat-answered-ask');
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await sleep(300);
    await shot('ffchat-waiting-at-foot');
    // Back on the Desk: its calls no longer list it.
    await p.evaluate(() => { const b = document.querySelector('[data-act="pn-back"]'); if (b) b.click(); });
    const off = await until(() => p.evaluate((id) => (!document.getElementById('dk').hidden && document.querySelector('#dk .dk-card') && !document.querySelector(`#dk [data-dk-card="cp:${id}"]`) ? true : null), ask.id), 6000);
    check('ask_answered_in_chat_leaves_the_desk', !!off);

    // ---- paper-boat's chat: its pick, with its pictures, answered there.
    await openChat(keyOf(pick));
    const k1 = await until(() => inChat(`cp:${pick.id}`), 10000);
    check('pick_waiting_shows_in_its_chat', !!k1 && k1.pics === PICK.labels.length && k1.rows.filter((x) => x === 'pick').length === PICK.labels.length && k1.text.includes(PICK.question), JSON.stringify(k1));
    await until(() => p.evaluate((id) => [...document.querySelectorAll(`#dk-ch [data-dk-card="cp:${id}"] img`)].every((i) => i.complete && i.naturalWidth > 0), pick.id), 8000);
    await p.evaluate((k) => { const e = document.querySelector(`#dk-ch [data-dk-card="${CSS.escape(k)}"]`); if (e) e.scrollIntoView({ block: 'start' }); }, `cp:${pick.id}`);
    await sleep(300);
    await shot('chat-calls-pick-waiting');
    await p.tap(`#dk-ch [data-dk-card="cp:${pick.id}"] [data-dk="pick"][data-k="2"]`);
    const pdone = await closed(pick.id);
    check('pick_answered_in_chat_reaches_hub', !!pdone, JSON.stringify(pdone));
    // Its card small in its place: its question, the three pictures' names, the one picked with its check.
    const pline = await until(() => p.evaluate((w) => {
      const card = document.querySelector(`#dk-ch [data-dk-card="cp:${w.id}"]`);
      const me = document.querySelector(`#dk-ch .ch-cd[data-ch-card="${CSS.escape(w.id)}"]`);
      if (!me || card || document.getElementById('dk-chat').hidden) return null;
      return { q: me.querySelector('.cd-q').innerText, opts: [...me.querySelectorAll('.cd-o')].map((o) => o.innerText.replace(/\s+/g, ' ').trim()), on: [...me.querySelectorAll('.cd-o.on')].map((o) => o.innerText.replace(/\s+/g, ' ').trim()) };
    }, { id: pick.id }), 10000);
    // The recommended mark: "Recommended B, you chose C", B's letter still blue, C checked.
    const rp = await recDrawn(pick.id);
    check('recommended_mark_pick_answered_you_chose_another', !!rp && rp.line === 'B Recommended B, you chose C' && rp.bold === 'you chose C' && rp.afterQ && rp.blue.join() === 'false,true,false', JSON.stringify(rp));
    await recShot(pick.id, 'rec-chat-chose-c');
    check('pick_answered_in_chat_shows_its_question_pictures_and_pick', !!pline && pline.q === PICK.question && pline.opts.length === PICK.labels.length && PICK.labels.every((l, k) => pline.opts[k].includes(l)) && pline.on.length === 1 && pline.on[0].startsWith(PICK.labels[2]), JSON.stringify(pline) || await p.evaluate(() => document.getElementById('dk-ch').innerText.slice(-400)));
    // Each picture small beside its letter, drawn (from the hub), the picked one's ringed in his tint; each row no taller
    // than about three rows of an ask card.
    const thumbs = await until(() => p.evaluate((id) => {
      const me = document.querySelector(`#dk-ch .ch-cd[data-ch-card="${CSS.escape(id)}"]`);
      if (!me) return null;
      const rows = [...me.querySelectorAll('.cd-o')].map((o) => { const i = o.querySelector('img.th'); const r = o.getBoundingClientRect(); return { h: Math.round(r.height), on: o.classList.contains('on'), w: i && i.complete ? i.naturalWidth : 0, shown: !!i && !i.hidden, ring: i ? getComputedStyle(i).boxShadow : '' }; });
      return rows.length && rows.every((r) => r.w > 0) ? rows : null;
    }, pick.id), 10000);
    check('pick_answered_shows_each_picture_small_beside_its_letter', !!thumbs && thumbs.length === PICK.labels.length && thumbs.every((r) => r.shown && r.h <= 110) && thumbs.filter((r) => r.on).length === 1 && thumbs[2].on && thumbs[2].ring !== 'none', JSON.stringify(thumbs));
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await sleep(300);
    await shot('chat-calls-pick-answered');
    await c.close();
  } catch (e) {
    check('ran_to_the_end', false, e.stack || e.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (board) board.stop();
  }
  console.log(`\n${passed} passed, ${failed} failed. Pictures in ${OUT}:`);
  for (const f of pictures) console.log('  ' + f);
  if (!failed) { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch { /* left */ } } else console.log(`Its board kept in ${WORK}`);
  process.exit(failed ? 1 : 0);
}
