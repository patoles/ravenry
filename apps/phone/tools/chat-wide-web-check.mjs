#!/usr/bin/env node
// Nothing in a chat makes the page wider than the screen (2026-12-13, a
// long research session's chat on an Android phone: "the chat width is
// broken", the whole page slid sideways, its words cut at the left, the
// bottom bar's Desk cut, the box and its line short of the right edge). On
// the made-up board of desk-board.mjs, reel-maker's session plays a turn as
// Claude Code writes one (desk-chat-check.mjs playTurn) whose reply has
// everything wide a reply can hold: a table of many columns with long words
// and a web address in its cells, a code block with a long command line, a
// long path as code, a long unbroken hash, a heading of one long word; his
// words with a long path, a step running a long command, and a background
// agent with a long name still running after the reply. In headless
// Chromium as a phone (signed in through the phone's proxy), dark:
//
// - at 360 and 412 wide: document.scrollingElement.scrollWidth <= innerWidth,
//   every message, bubble, table box, code block and the working bubble
//   inside the screen, the box and the bottom bar too; a sideways scroll of
//   the page moves nothing;
// - the table keeps its words whole and scrolls inside its own box, never
//   wider than its bubble; scrolled to its end, the page has not moved;
// - the same session's Trace and Live screen, and Talk, at 360: no sideways
//   scroll;
// - an iPad held sideways (headless WebKit as the iPad app has it, 1194 x
//   834): the chat's panel holds the same reply, nothing past the panel or
//   the screen.
// Pictures of each, looked at by eye.
//
//   node tools/chat-wide-web-check.mjs [OUT]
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

// The wide things, made up in the shape of a research reply.
const LONG_PATH = '~/Documents/projects/caption-tutor/captures/2026-12-12T23-39-03-720Z-episode-one-full-length-recording/segments/000123.wav';
// A long unbroken string (a checksum's shape), made here so no key-like literal sits in the file.
const HASH = Array.from({ length: 96 }, (_, i) => 'Zq7kWx3P'[i % 8]).join('');
const URL_ = 'https://example.com/docs/captions/faq-and-troubleshooting/why-are-my-subtitles-out-of-sync-with-the-audio-track';
const COMMAND = `ffmpeg -hide_banner -loglevel error -i http://127.0.0.1:8787/capture/stream.m3u8 -ac 1 -ar 16000 -f segment -segment_time 30 ${LONG_PATH}`;
const REPLY = [
  '## Comparisonofeverycaptiontoolthatreadstheaudioitself',
  '',
  '| Tool | Price per month | Languages | Captions from the audio | Runs where | Accuracy on noisy scenes | Notes |',
  '|---|---:|---|---|---|:---:|---|',
  '| Toolone | 10 USD | Japanese, Chinese, Korean, Spanish | yes, cloud speech-to-text | browser extension | 85 % | streaming sites only |',
  `| Tooltwo | free or 5 USD | many | no, reads existing subtitles | desktop browser | n/a | ${URL_} |`,
  '| Toolthree | free | Japanese | no | website | n/a | hard-coded subtitles, unmaintainedsince2019andstillonline |',
  '',
  `Each segment lands in \`${LONG_PATH}\` as it is captured.`,
  '',
  '```',
  COMMAND,
  '```',
  '',
  `Checksum: ${HASH}`,
  '',
  '**My guess:** the bigger model lands near 10 % on the calm episodes and 15 to 20 % on the loud one.',
].join('\n');
const AGENT = 'Restart the localhost capture sink and rerun the transcription speed comparison on all three episodes';

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  guardSpawns();
  const { lanAddress, phoneProxy } = await import('../../../hub/tools/as-phone.mjs');
  const { startDeskBoard } = await import('./desk-board.mjs');
  const { playTurn } = await import('./desk-chat-check.mjs');
  const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'chat-wide-web-check'));
  const WORK = runDir('rvcw-');
  const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
  const LAN = lanAddress();
  if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header).'); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  let failed = 0, passed = 0;
  const pictures = [];
  const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (ok) passed++; else failed++; };
  let board = null, browser = null, webkit = null;
  try {
    board = await startDeskBoard(WORK);
    const { hub } = board;
    const base = hub.url;
    const PH = `http://${LAN}:${new URL(base).port}`;
    await fetch(base + '/api/phone/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
    await fetch(base + '/api/phone');
    const KEY = JSON.parse(fs.readFileSync(path.join(hub.home, '.ravenry', 'phone.json'), 'utf8')).key;
    const st = await hub.state();
    const row = st.desk.sessions.find((s) => s.project === PROJECT);
    const key = row.key;
    const [, sf] = key.split('/');

    // The turn: his words with a long path, a step running a long command, the wide reply, a background agent after it.
    const turn = playTurn(board);
    turn.start(`Compare the caption tools and write the plan into ${LONG_PATH}`);
    turn.step('Reading the captures.', `ls -la ${LONG_PATH} && cat ${LONG_PATH}.json`);
    turn.replyAgentRuns(REPLY, AGENT);
    await until(async () => {
      const page = await (await fetch(`${base}/api/desk/chat?key=${encodeURIComponent(key)}`)).json();
      return (page.items || []).some((x) => x.kind === 'reply' && /Checksum/.test(x.text || ''));
    }, 15000);

    fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
    const env = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' };
    browser = await pw.chromium.launch({ headless: true, env });
    const url = (hash) => `${PH}/?k=${encodeURIComponent(KEY)}${hash}`;
    const shot = async (p, name) => { await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; }); await sleep(200); const f = path.join(OUT, name + '.png'); await p.screenshot({ path: f }); pictures.push(f); };
    const phone = async (w, h) => {
      const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
      await c.addInitScript(() => { try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ } });
      const p = await c.newPage();
      p.on('pageerror', (e) => check(`no_page_error_${w}`, false, e.message));
      return { c, p };
    };
    const openChat = async (p) => {
      await p.goto(url('#/desk'));
      await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
      await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; b.dataset.dkLast = '1'; document.getElementById('dk').appendChild(b); b.click(); }, key);
      return until(() => p.evaluate(() => !!document.querySelector('#dk-ch .md .dk-tbl') && !!document.querySelector('#dk-ch [data-ch-think]')), 15000);
    };
    // The page's width and everything in the chat that reaches past the screen (or past its bubble).
    const fit = (p, root = '#dk-ch') => p.evaluate((sel) => {
      const W = innerWidth;
      const box = document.querySelector(sel);
      const r0 = box ? box.getBoundingClientRect() : { left: 0, right: W };
      const L = Math.max(0, r0.left), R = Math.min(W, r0.right);
      const bad = [];
      const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && !el.closest('[hidden]'); };
      const all = box ? [...box.querySelectorAll(':scope > *, .bb, .md > *, .dk-tbl, table, pre, .ch-made, .ch-run, .ch-tool, .bg-line, .ch-meta')] : [];
      for (const el of [...all, ...document.querySelectorAll('#dk-ch-foot .dk-say, #dk-ch-foot .ch-attach, .bnav')].filter(vis)) {
        if (el.closest('.dk-tbl') && el.tagName === 'TABLE') continue; // a table scrolls in its own box
        const r = el.getBoundingClientRect();
        if (r.left < -0.5 || r.right > W + 0.5) bad.push(`past the screen: ${el.className || el.tagName} ${Math.round(r.left)}..${Math.round(r.right)}`);
        else if (!el.closest('#dk-ch-foot, .bnav') && (r.left < L - 0.5 || r.right > R + 0.5)) bad.push(`past its column: ${el.className || el.tagName} ${Math.round(r.left)}..${Math.round(r.right)} in ${Math.round(L)}..${Math.round(R)}`);
      }
      // Each bubble's words inside the bubble.
      for (const b of box ? box.querySelectorAll('.bb') : []) {
        const r = b.getBoundingClientRect();
        for (const k of b.querySelectorAll(':scope > *:not(.dk-tbl)')) { const q = k.getBoundingClientRect(); if (q.width && q.right > r.right + 0.5) bad.push(`past its bubble: ${k.className || k.tagName} ${Math.round(q.right)} > ${Math.round(r.right)}`); }
      }
      return { W, sw: document.scrollingElement.scrollWidth, bad };
    }, root);
    const fitOk = (f) => !!f && f.sw <= f.W && !f.bad.length;
    // A sideways scroll of the page moves nothing.
    const sideways = (p) => p.evaluate(() => { window.scrollTo(300, window.scrollY); const x = window.scrollX; window.scrollTo(0, window.scrollY); return x; });

    for (const [w, h] of [[360, 780], [412, 915]]) {
      const { c, p } = await phone(w, h);
      const ok = await openChat(p);
      check(`chat_${w}_shows_the_wide_reply_and_the_working_bubble`, !!ok);
      await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await sleep(400);
      const f = await fit(p);
      check(`chat_${w}_page_no_wider_than_the_screen`, f.sw <= f.W, JSON.stringify(f));
      check(`chat_${w}_every_message_inside_the_screen`, fitOk(f), JSON.stringify(f));
      check(`chat_${w}_page_does_not_scroll_sideways`, (await sideways(p)) === 0);
      await shot(p, `chat-${w}-foot`);
      // The table: its words whole (no cell broken inside a word: the head's longest word on one line), its box
      // inside its bubble, scrolling sideways in itself; scrolled to its end, the page has not moved.
      const tbl = await p.evaluate(() => {
        const t = [...document.querySelectorAll('#dk-ch .md .dk-tbl')].find((x) => /Toolthree/.test(x.textContent));
        t.scrollIntoView({ block: 'center' });
        const bb = t.closest('.bb').getBoundingClientRect(), r = t.getBoundingClientRect();
        // A word on one line: its text's boxes all on one line (one top).
        const oneLine = (word) => {
          const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
          for (let n = w.nextNode(); n; n = w.nextNode()) {
            const i = n.data.indexOf(word);
            if (i < 0) continue;
            const rg = document.createRange(); rg.setStart(n, i); rg.setEnd(n, i + word.length);
            return new Set([...rg.getClientRects()].map((x) => Math.round(x.top))).size === 1;
          }
          return false;
        };
        const before = { sw: t.scrollWidth, cw: t.clientWidth, left: Math.round(r.left), right: Math.round(r.right), bbLeft: Math.round(bb.left), bbRight: Math.round(bb.right), wordOneLine: oneLine('unmaintainedsince2019andstillonline') && oneLine('Languages') && oneLine('Toolthree') };
        t.scrollLeft = 1e5;
        return { ...before, scrolled: t.scrollLeft > 0, pageX: window.scrollX, pageSw: document.scrollingElement.scrollWidth, W: innerWidth };
      });
      check(`chat_${w}_table_scrolls_in_its_own_box_inside_its_bubble`, tbl.sw > tbl.cw && tbl.scrolled && tbl.left >= tbl.bbLeft && tbl.right <= tbl.bbRight + 0.5 && tbl.pageX === 0 && tbl.pageSw <= tbl.W, JSON.stringify(tbl));
      check(`chat_${w}_table_words_whole`, tbl.wordOneLine, JSON.stringify(tbl));
      await sleep(300);
      await shot(p, `chat-${w}-table`);
      await p.evaluate(() => { const e = [...document.querySelectorAll('#dk-ch .md .dk-code')].pop(); if (e) e.scrollIntoView({ block: 'center' }); });
      await sleep(300);
      await shot(p, `chat-${w}-code`);
      await c.close();
    }

    // The same session's Trace and Live screen, and Talk, at 360.
    {
      const { c, p } = await phone(360, 780);
      await p.goto(url('#/desk'));
      await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
      for (const [name, hash, sel] of [['trace', `#/desk/trace/${encodeURIComponent(`${PROJECT}/${sf}`)}`, '#dk-tr-body'], ['live', `#/desk/live/${encodeURIComponent(`${PROJECT}/${sf}`)}`, '#dk-ls-body'], ['talk', '#/desk/talk', '#dk-tk']]) {
        await p.evaluate((x) => { location.hash = x; }, hash);
        await until(() => p.evaluate((s) => { const e = document.querySelector(s); return !!e && !e.closest('[hidden]') && e.getBoundingClientRect().height > 0; }, sel), 10000);
        await sleep(1200);
        const f = await p.evaluate((s) => ({ W: innerWidth, sw: document.scrollingElement.scrollWidth, shown: !!document.querySelector(s) && !document.querySelector(s).closest('[hidden]') }), sel);
        check(`${name}_360_page_no_wider_than_the_screen`, f.shown && f.sw <= f.W, JSON.stringify(f));
        check(`${name}_360_page_does_not_scroll_sideways`, (await sideways(p)) === 0);
        await shot(p, `${name}-360`);
      }
      await c.close();
    }

    // The iPad held sideways: the chat's panel beside the Desk (as ipad-nav-check.mjs opens the board).
    {
      webkit = await pw.webkit.launch({ headless: true, env });
      const c = await webkit.newContext({ proxy: phoneProxy(board.standin), viewport: { width: 1194, height: 834 }, deviceScaleFactor: 2, hasTouch: true, colorScheme: 'dark' });
      await c.addInitScript(() => {
        window.ravenryApp = { form: 'ipad', platform: 'ios', conn: null, words: { thisDevice: 'This iPad' }, openCheckpoint() {}, openSettings() {}, openTailscale() {}, reconnect() {} };
        const mark = () => { if (document.documentElement) document.documentElement.dataset.form = 'ipad'; else setTimeout(mark, 0); };
        mark();
        try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ }
      });
      const p = await c.newPage();
      p.on('pageerror', (e) => check('ipad_no_page_error', false, e.message));
      const ok = await openChat(p);
      const ipd = await p.evaluate(() => document.getElementById('mc').classList.contains('ipd'));
      check('ipad_sideways_chat_panel_with_the_wide_reply', !!ok && ipd);
      await p.evaluate(() => { const ch = document.getElementById('dk-ch'); ch.scrollTop = ch.scrollHeight; });
      await sleep(400);
      const f = await fit(p, '#dk-chat');
      check('ipad_sideways_nothing_past_the_panel_or_the_screen', fitOk(f), JSON.stringify(f));
      await p.evaluate(() => { const e = [...document.querySelectorAll('#dk-ch .md .dk-tbl')].pop(); if (e) e.scrollIntoView({ block: 'center' }); });
      await sleep(300);
      await shot(p, 'ipad-1194-chat');
      await c.close();
    }
  } catch (e) {
    check('ran_to_the_end', false, e.stack || e.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (webkit) await webkit.close().catch(() => {});
    if (board) board.stop();
  }
  console.log(`\n${passed} passed, ${failed} failed. Pictures in ${OUT}:`);
  for (const f of pictures) console.log('  ' + f);
  if (!failed) { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch { /* left */ } } else console.log(`Its board kept in ${WORK}`);
  process.exit(failed ? 1 : 0);
}
