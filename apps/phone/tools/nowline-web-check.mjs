#!/usr/bin/env node
// A session waiting on the agents it started in the background, on the
// phone (2026-12-01: its Now line said only "Waiting for 5 background
// agents to finish", "this bring no useful info"), on the made-up board of
// desk-board.mjs: reel-maker's session started five agents in the
// background (hub/tools/fixtures/bg-agents.mjs, the shapes Claude Code's
// transcript writes: one finished with its report, one stopped, one waiting
// on its own work, two running), its turn over, Claude Code's waiting line
// and the agents' rows on its screen, its Stop listing them, and a sixth
// we have not heard from in 100 minutes (bg-agents.mjs `silent`). Signed in
// as a phone, at 412 x 915, dark:
//
// - its Desk row says what they do and how far along: "2 of 6 agents done ·"
//   and the names of the ones at work, cut by whole names to the row's room
//   ("+N" for the rest), never the count alone, nothing past the row;
// - a tap on that line opens the list in the row itself (no pop-up, the
//   chat not opened): each one's words and "running for N min", "waiting on
//   its own work", "stopped", "done N min ago" with Result, and the silent
//   one "silent for 1 h" in the muted style, counted neither at work nor done
//   ("2 of 6 agents done", not named in the line); at 390 x 844 too; a tap
//   again closes it;
// - Result on the finished one opens its chat at the reply written after
//   it reported;
// - the chat's bubble says the same line, and opens the same list in it;
// - a turn that ended with one agent still at work (letter-press, 2026-12-02:
//   the Desk said it worked, its chat showed nothing at work): the Desk row
//   says "Agent working: ..." and its chat's foot, under the reply, the same
//   line with how long, a tap opening "running for N min".
//
//   node tools/nowline-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runDir } from './run-dir.mjs';
import { bgAgentsLines, SILENT_AGENT } from '../../../hub/tools/fixtures/bg-agents.mjs';
import { deskOneAgent } from '../../macos/scripts/desk-fixture.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const APP = path.resolve(HERE, '..');
const PROJECT = 'reel-maker';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000, every = 150) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}

/** reel-maker's session as it waits on its five agents: its transcript, its hook's Stop listing them, its screen. */
function waitOnAgents(board) {
  const { hub } = board;
  const tr = hub.transcript(PROJECT);
  const sid = path.basename(tr, '.jsonl');
  const cwd = path.join(hub.root, PROJECT);
  const evf = path.join(hub.home, '.ravenry', 'events', `${sid}.jsonl`);
  const { ends_on_question: _q, background_tasks: _b, question: _w, message: _m, ...last } = JSON.parse(fs.readFileSync(evf, 'utf8').trim().split('\n').pop());
  fs.appendFileSync(tr, bgAgentsLines({ cwd, sessionId: sid, now: Date.now(), silent: true }).join('\n') + '\n');
  fs.appendFileSync(evf, JSON.stringify({ ...last, at: new Date(Date.now() - 6 * 60000).toISOString(), event: 'Stop', ends_on_question: false, background_tasks: 3 }) + '\n');
  const sf = board.sf[PROJECT];
  const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8'));
  const body = `${f.prompts[sf].body}\n✶ Waiting for 3 background agents to finish\n`;
  const rows = ['  ◯ general-purpose  Make the chat feel instant   9m 2s · ↓ 40.1k tokens', '  ◯ general-purpose  Desk-first full gap sweep   22m 4s · ↓ 120.4k tokens', '  ◯ general-purpose  Build notifications A in place   30m 1s · ↓ 210.0k tokens'];
  f.prompts[sf].body = body;
  f.prompts[sf].footer = rows.join('\n');
  const rule = '─'.repeat(99);
  f.screens[sf] = `${body}\n${rule}\n❯ \n${rule}\n${rows.join('\n')}\n  ⏵⏵ auto mode on (shift+tab to cycle)\n`;
  fs.writeFileSync(hub.fake + '.chk', JSON.stringify(f));
  fs.renameSync(hub.fake + '.chk', hub.fake);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { lanAddress, phoneProxy } = await import('../../../hub/tools/as-phone.mjs');
  const { startDeskBoard } = await import('./desk-board.mjs');
  const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'nowline-web-check'));
  const WORK = runDir('rvnl-');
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
    waitOnAgents(board);
    const row = await until(async () => { const st = await board.hub.state(); const r = st.desk.sessions.find((s) => s.project === PROJECT); return r && r.group === 'moving' && r.nowBg ? r : null; }, 30000, 300);
    check('hub_row_says_what_they_do', !!row && /^2 of 6 agents done · Make the chat feel instant, /.test(row.now) && row.nowBg.items.length === 6, row ? row.now : 'no moving row with nowBg');
    const quiet = row && row.nowBg.items.find((x) => x.what === SILENT_AGENT.what);
    check('silent_one_counted_neither_working_nor_done', !!quiet && quiet.state === 'quiet' && row.nowBg.running === 3 && row.nowBg.done === 2 && row.nowBg.total === 6 && !row.nowBg.names.includes(SILENT_AGENT.what) && !row.now.includes(SILENT_AGENT.what),
      row ? JSON.stringify({ now: row.now, running: row.nowBg.running, done: row.nowBg.done, total: row.nowBg.total, quiet }) : '');
    const key = row ? row.key : `${PROJECT}/?`;
    fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
    browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
    const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    await c.addInitScript(() => { try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ } });
    const p = await c.newPage();
    p.on('pageerror', (e) => check('no_page_error', false, e.message));
    const shot = async (name) => { await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; }); await sleep(250); const f = path.join(OUT, name + '.png'); await p.screenshot({ path: f }); pictures.push(f); };
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
    await p.waitForSelector('#dk .dk-card, #dk .dk-mv', { timeout: 20000 });
    const sel = `#dk .bg-line[data-dk-key="${key}"]`;
    await until(() => p.$(sel), 15000, 200);
    await p.$eval(sel, (e) => e.scrollIntoView({ block: 'center' }));
    await sleep(300);
    // The row's line: its words fitted to the room by whole names, nothing past the row.
    const look = () => p.$eval(sel, (e) => {
      const tx = e.querySelector('.tx'), row = e.closest('.dk-mv'), r = e.getBoundingClientRect(), rr = row.getBoundingClientRect();
      return { text: tx.textContent, full: JSON.parse(tx.dataset.bgFit), over: tx.scrollWidth > tx.clientWidth + 1 || tx.scrollHeight > tx.clientHeight + 1, lines: Math.round(tx.clientHeight / parseFloat(getComputedStyle(tx).lineHeight || '18')), right: Math.round(r.right), rowRight: Math.round(rr.right), W: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth, expanded: e.getAttribute('aria-expanded') };
    });
    const l1 = await look();
    const whole = l1 && l1.full.names.some((n) => l1.text.includes(n)) && /(, \+\d+|instant|sweep|place)$/.test(l1.text);
    check('desk_line_names_them_by_whole_names', !!l1 && /^2 of 6 (agents )?done · Make the chat feel instant/.test(l1.text) && whole && !l1.over && l1.right <= l1.rowRight && l1.sw <= l1.W, JSON.stringify(l1));
    console.log(`MEASURE  the row's line at 412: "${l1 && l1.text}"`);
    await shot('nowline-412-desk-row');
    // A tap on the line: the list in the row itself, the chat not opened.
    await p.tap(sel);
    const list = await until(() => p.evaluate((k) => {
      const l = document.querySelector(`#dk [data-bg-list="${k}"]`);
      if (!l) return null;
      return { items: [...l.querySelectorAll('.bg-it')].map((x) => ({ w: x.querySelector('.w').textContent, s: x.querySelector('.s').textContent, r: x.querySelector('.r') ? x.querySelector('.r').textContent : null, dot: getComputedStyle(x.querySelector('.d')).backgroundColor, ink: getComputedStyle(x.querySelector('.s')).color, name: getComputedStyle(x.querySelector('.w')).color })), inRow: !!l.closest('.dk-bgw'), chat: !!document.querySelector('#dk-ch .ch-it'), right: Math.round(l.getBoundingClientRect().right), W: document.documentElement.clientWidth };
    }, key), 5000, 100);
    const st = list ? Object.fromEntries(list.items.map((x) => [x.w, x.s])) : {};
    check('tap_opens_the_list_in_place', !!list && list.inRow && !list.chat && list.items.length === 6 && list.right <= list.W, JSON.stringify(list));
    check('list_says_how_each_one_is_doing', /^running for \d+ min$/.test(st['Make the chat feel instant'] || '') && /^running for \d+ min$/.test(st['Desk-first full gap sweep'] || '')
      && /^waiting on its own work, 2 h$/.test(st['Build notifications A in place'] || '') && st[SILENT_AGENT.what] === 'silent for 1 h' && st['Pictures: notifications in the design'] === 'stopped' && /^done \d+ min ago$/.test(st['Fix image paste on the Mac'] || '')
      && list.items.find((x) => x.w === 'Fix image paste on the Mac').r === 'Result', JSON.stringify(st));
    await p.$eval(`#dk [data-bg-list="${key}"]`, (e) => e.scrollIntoView({ block: 'center' }));
    await sleep(200);
    await shot('nowline-412-desk-list');
    // The silent one in the muted style: a grey dot and grey words, as stopped, never running's blue or done's green.
    const it = (w) => list.items.find((x) => x.w === w) || {};
    const q = it(SILENT_AGENT.what), run = it('Make the chat feel instant'), fin = it('Fix image paste on the Mac'), stop = it('Pictures: notifications in the design');
    check('silent_row_muted_not_running_or_done', !!q.dot && q.dot === stop.dot && q.ink === stop.ink && q.name === stop.name && q.name !== run.name && q.dot !== run.dot && q.dot !== fin.dot && q.ink !== run.ink && !q.r, JSON.stringify({ q, run: [run.dot, run.ink], fin: fin.dot, stop: [stop.dot, stop.ink] }));
    // At 390 x 844, the same list, nothing past the screen.
    await p.setViewportSize({ width: 390, height: 844 });
    await sleep(300);
    await p.$eval(`#dk [data-bg-list="${key}"]`, (e) => e.scrollIntoView({ block: 'center' }));
    const at390 = await p.evaluate((k) => { const l = document.querySelector(`#dk [data-bg-list="${k}"]`); const q = [...l.querySelectorAll('.bg-it')].find((x) => x.querySelector('.s').textContent.startsWith('silent for')); return { n: l.querySelectorAll('.bg-it').length, q: q ? q.innerText.replace(/\s+/g, ' ') : null, right: Math.round(l.getBoundingClientRect().right), W: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth }; }, key);
    check('list_at_390_with_the_silent_row', at390.n === 6 && at390.q === `${SILENT_AGENT.what} silent for 1 h` && at390.right <= at390.W && at390.sw <= at390.W, JSON.stringify(at390));
    await shot('nowline-390-desk-list');
    await p.setViewportSize({ width: 412, height: 915 });
    await sleep(300);
    await p.tap(sel);
    const closed = await until(() => p.evaluate((k) => !document.querySelector(`#dk [data-bg-list="${k}"]`), key), 3000, 100);
    check('tap_again_closes_it', !!closed);
    // Result: its chat, at the reply written after it reported.
    await p.tap(sel);
    await until(() => p.$(`#dk [data-bg-list="${key}"] button.bg-it`), 3000, 100);
    await p.tap(`#dk [data-bg-list="${key}"] button.bg-it`);
    const at = await until(() => p.evaluate(() => {
      const r = [...document.querySelectorAll('#dk-ch [data-ch-reply]')].find((e) => e.innerText.includes('The paste fix is in'));
      if (!r) return null;
      const b = r.getBoundingClientRect();
      return { top: Math.round(b.top), H: window.innerHeight };
    }), 15000, 200);
    check('result_opens_its_chat_at_the_reply', !!at && at.top >= 0 && at.top < at.H, JSON.stringify(at));
    await sleep(400);
    // The bubble: the same line, the same list in it.
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const bsel = '#dk-ch [data-ch-think] .bg-line';
    const bl = await until(() => p.$eval(bsel, (e) => { const x = e.querySelector('.tx'); return { text: x.textContent, over: x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 1 }; }), 15000, 200);
    check('chat_bubble_says_it', !!bl && /^2 of 6 (agents )?done · Make the chat feel instant/.test(bl.text) && !bl.over, JSON.stringify(bl));
    const isOpen = await p.$eval(bsel, (e) => e.getAttribute('aria-expanded') === 'true').catch(() => false);
    if (!isOpen) await p.tap(bsel);
    const bList = await until(() => p.evaluate(() => { const l = document.querySelector('#dk-ch [data-ch-think] .bg-list'); return l ? l.querySelectorAll('.bg-it').length : null; }), 5000, 100);
    check('chat_bubble_opens_the_list_in_it', bList === 6, String(bList));
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await shot('nowline-412-chat-bubble');

    // A turn that ended with one agent still at work: whenever the Desk says it works, its chat says what at its foot.
    const one = deskOneAgent(board.hub, 'letter-press');
    const oneRow = await until(async () => { const st = await board.hub.state(); const r = st.desk.sessions.find((s) => s.project === 'letter-press'); return r && r.group === 'moving' && r.nowBg && r.nowBg.running === 1 ? r : null; }, 30000, 300);
    check('one_agent_desk_says_it_works', !!oneRow && oneRow.now === `Agent working: ${one.what}`, oneRow ? oneRow.now : 'no moving row with one agent');
    const oneKey = oneRow ? oneRow.key : 'letter-press/?';
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
    const oneSel = `#dk .bg-line[data-dk-key="${oneKey}"]`;
    const oneOn = await until(() => p.$(oneSel), 15000, 200);
    check('one_agent_desk_row_says_it', !!oneOn && (await p.$eval(oneSel, (e) => e.querySelector('.tx').textContent)) === `Agent working: ${one.what}`,
      oneOn ? '' : JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('#dk [data-dk-key]')].map((e) => `${e.className} ${e.dataset.dkKey}`).slice(0, 40))));
    await p.$eval(oneSel, (e) => e.scrollIntoView({ block: 'center' }));
    await p.tap(`#dk .dk-mv[data-dk-key="s:${oneKey}"] .l1`);
    const oneFoot = await until(() => p.evaluate(() => {
      const ch = document.getElementById('dk-chat');
      if (!ch || ch.hidden) return null;
      const all = [...document.querySelectorAll('#dk-ch .ch-it, #dk-ch .ch-me')];
      const b = document.querySelector('#dk-ch [data-ch-think]');
      if (!b) return null;
      const tx = b.querySelector('.bg-line .tx');
      return { last: all[all.length - 1] === b, live: !!b.querySelector('.live'), text: tx ? tx.textContent : b.innerText, wk: (b.querySelector('.ch-wk') || {}).textContent || '', reply: all.some((e) => e.innerText.includes('Phase 5 is running')) };
    }), 15000, 200);
    check('one_agent_chat_foot_says_it', !!oneFoot && oneFoot.last && oneFoot.live && oneFoot.reply && oneFoot.text === `Agent working: ${one.what}` && /\d/.test(oneFoot.wk), JSON.stringify(oneFoot));
    await p.tap('#dk-ch [data-ch-think] .bg-line');
    const oneList = await until(() => p.evaluate(() => { const l = document.querySelector('#dk-ch [data-ch-think] .bg-list'); return l ? [...l.querySelectorAll('.bg-it')].map((x) => `${x.querySelector('.w').textContent} | ${x.querySelector('.s').textContent}`) : null; }), 5000, 100);
    check('one_agent_chat_foot_opens_its_list', !!oneList && oneList.length === 1 && new RegExp(`^${one.what} \\| running for \\d+ min$`).test(oneList[0]), JSON.stringify(oneList));
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await shot('nowline-412-one-agent-chat');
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
