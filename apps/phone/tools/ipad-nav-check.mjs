#!/usr/bin/env node
// The iPad's navigation (docs/NAVIGATION.md, "The iPad"; the maintainer,
// 2026-12-08: "Mac carried over on landscape, and phone on portrait"): the
// hub's board in headless WebKit as the iPad app has it (html[data-form=ipad]
// and the app's window.ravenryApp, as apps/phone/src/board.ts sets them), at
// the width the app gives it (apps/ios Board.swift BoardController.width,
// checked by its LayoutTests: sideways the whole width, upright, in Split
// View and Slide Over the phone's column of 700 pt at most), on
// hub/tools/worker-fixture.mjs's board with the seen checks' calls (a
// worker's permission, a real `ravenry pick` and `ravenry ask`). By the
// person's taps:
//
// - Sideways (13-inch 1376 x 1032, 11-inch 1194 x 834): the sidebar (Desk,
//   Talk, Ideas, Rules, Ship, Pages, the projects grouped, This iPad), the
//   top bar (the page's name, N working, the calls, New work), the Desk in
//   the middle; a session opens its chat as the panel on the right with the
//   Desk still beside it, a piece of work's worker too (Open its chat on its
//   row in Working); the ask answered in that chat reaches its
//   `ravenry ask`; the panel's Live screen tab read only; a project's row
//   opens its page in the middle; Talk, Ideas, Rules, Ship and Pages open
//   from the sidebar, each lit.
// - Upright (13-inch 1032 x 1376, 11-inch 834 x 1194) and Split View (678 x
//   1032): the phone's bottom bar Desk, Talk, Ideas, More and its Desk.
// - A rotation with a chat open keeps it open, both ways; a project's page
//   too.
// - The app's form told after the board's first draw (as the app does it):
//   sideways it moves to the Desk carried over, the old wide board gone.
// - At no size the old wide board: no Projects tab, no old project list or
//   project view, no live screen keys. No page errors.
// - A chat opened sideways closes by the panel's X, upright by Back.
// - An older Mac's board (the 0.1.136 and 0.1.137 boards, from git, served
//   in place of this tree's: an iPad app newer than its Mac, 2026-12-08): its
//   page does not say ipad-desk, so the app keeps it in the phone's column
//   sideways too (Board.swift SchemeHandler.drawsPadDesk); there, sideways on
//   both sizes and upright, its phone board, a chat opened from its card and
//   left by Back.
//
//   RAVENRYD=<ravenryd> node tools/ipad-nav-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lanAddress, phoneProxy, freePort } from '../../../hub/tools/as-phone.mjs';
import { startWorkerBoard, until } from '../../../hub/tools/worker-fixture.mjs';
import { seenBoardCalls, ASK } from '../../../hub/tools/seen-fixture.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const REPO = path.resolve(APP, '..', '..');
const OUT = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(APP, '.tmp', 'ipad-nav-check'));
const BIN = path.resolve(process.env.RAVENRYD || process.env.RAVENRYD_BIN || path.join(REPO, 'daemon', 'ravenryd'));
const EN = JSON.parse(fs.readFileSync(path.join(REPO, 'shared', 'strings', 'en.json'), 'utf8'));
const T_ = (k, v = {}) => String(EN[k]).replace(/\{(\w+)\}/g, (m, x) => (x in v ? String(v[x]) : m));
const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const LAN = lanAddress();
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${!ok && detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (ok) passed++; else failed++; };

// The room the iPad app gives the board (Board.swift BoardController.width): sideways the whole width when the
// board's page says it draws the Mac's Desk carried over (`desk`), else the phone's column of 700 at most. The rest of
// the room is the app's own window colour, not the page's.
const board = (w, h, desk = true) => ({ width: desk && w > h && w >= 1000 ? w : Math.min(w, 700), height: h });
// What the app reads in the board's page before it lays it out (Board.swift SchemeHandler.drawsPadDesk): the page's
// <meta name="ravenry-board"> says ipad-desk, or it has the sidebar's #ipd-side (the 0.1.138 board, before the meta).
const padDesk = (html) => /<meta\s+name="ravenry-board"\s+content="[^"]*\bipad-desk\b[^"]*"/.test(html) || /\bid="ipd-side"/.test(html);
// The boards of older Macs: each one's files at the top of hub/public, from git.
const OLD_BOARDS = [['0.1.136', '9fbaf187'], ['0.1.137', 'bf084716']];
const boardFiles = (commit) => {
  const d = path.join(T, `board-${commit}`);
  fs.mkdirSync(d, { recursive: true });
  for (const n of execFileSync('git', ['-C', REPO, 'ls-tree', '--name-only', commit, 'hub/public/'], { encoding: 'utf8' }).split('\n').filter(Boolean)) {
    if (execFileSync('git', ['-C', REPO, 'cat-file', '-t', `${commit}:${n}`], { encoding: 'utf8' }).trim() === 'blob') fs.writeFileSync(path.join(d, path.basename(n)), execFileSync('git', ['-C', REPO, 'show', `${commit}:${n}`], { maxBuffer: 1 << 26 }));
  }
  return d;
};
// What the iPad app's layer sets before the board draws (apps/phone/src/board.ts start()).
const APP_LAYER = `(() => {
  window.ravenryApp = { form: 'ipad', platform: 'ios', conn: null, words: { thisDevice: 'This iPad' }, openCheckpoint() {}, openSettings() { window.__rvSettings = (window.__rvSettings || 0) + 1; }, openTailscale() {}, reconnect() {} };
  const mark = () => { if (document.documentElement) document.documentElement.dataset.form = 'ipad'; else setTimeout(mark, 0); };
  mark();
})();`;

fs.mkdirSync(path.join(REPO, 'hub', '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(REPO, 'hub', '.tmp', 'ipad-nav-'));
const standin = await freePort();
let B = null, browser = null;
try {
  B = await startWorkerBoard({ T, bin: BIN, phoneStandin: standin, env: { FAKE_STREAM_SLOW_MS: '90000' } });
  const PH = `http://${LAN}:${B.port}`;
  const KEY = JSON.parse(fs.readFileSync(path.join(B.mc, 'phone.json'), 'utf8')).key;
  const calls = await seenBoardCalls(B, T);
  check('calls_at_the_hub', !!calls.permission && !!calls.pick && !!calls.ask);

  fs.mkdirSync(path.join(T, 'browser-home'), { recursive: true });
  browser = await pw.webkit.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(T, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
  const errors = [];
  // `files`: an older Mac's board, its files served in place of this tree's once signed in.
  const open = async (w, h, { layer = true, files = null, desk = true } = {}) => {
    const c = await browser.newContext({ proxy: phoneProxy(standin), viewport: board(w, h, desk), deviceScaleFactor: 2, hasTouch: true, colorScheme: 'dark' });
    if (layer) await c.addInitScript(APP_LAYER);
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(`${w}x${h}${files ? ` ${path.basename(files)}` : ''}: ${e.message}`));
    // Signed in once with the key, then the board as the app opens it.
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
    if (files) {
      await c.route('**/*', (r) => {
        const u = new URL(r.request().url());
        const f = path.join(files, u.pathname === '/' ? 'index.html' : u.pathname.slice(1));
        return !u.pathname.startsWith('/api/') && path.dirname(f) === files && fs.existsSync(f) ? r.fulfill({ path: f }) : r.continue();
      });
      await p.goto(`${PH}/#/desk`);
    }
    return { c, p };
  };
  const rotate = (p, w, h, desk = true) => p.setViewportSize(board(w, h, desk));
  // A card's chat opened from the Desk: a card seen before is folded, opened again in place first.
  const openChatOf = async (p, id) => {
    for (let i = 0; i < 6; i++) {
      const did = await p.evaluate((k) => {
        const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
        const all = [...document.querySelectorAll(`#dk [data-dk-card="${k}"]`)];
        const q = all.map((c) => c.querySelector('.dk-q')).find(vis);
        if (q) { q.scrollIntoView({ block: 'center' }); q.click(); return 'open'; }
        const f = all.map((c) => c.querySelector('[data-dk="unfold"]')).find(vis);
        if (f) { f.scrollIntoView({ block: 'center' }); f.click(); return 'unfold'; }
        return `none (${all.length} cards)`;
      }, `cp:${id}`);
      if (did === 'open') return until(async () => { const x = await look(p); return x.chat ? x : null; }, 8000);
      await sleep(500);
    }
    return null;
  };
  // A chat as long as a real one (forty exchanges), at its foot as the board opens one: what the way out must survive
  // (the old wide board's head and top bar scroll away with it).
  const lengthen = (p) => p.evaluate(() => {
    const ch = document.querySelector('#dk-ch');
    if (!ch) return false;
    for (let i = 0; i < 40; i++) { const d = document.createElement('div'); d.className = 'rv-long'; d.style.cssText = 'height:120px;margin:8px 16px;border-radius:12px;background:rgba(127,127,127,.18)'; ch.insertBefore(d, ch.firstChild); }
    for (let e = ch; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 4) e.scrollTop = e.scrollHeight;
    window.scrollTo(0, document.documentElement.scrollHeight);
    return true;
  });
  // A session's chat left by the way out a person sees on the screen: the panel's X, else Back (the chat's head or the phone's bar).
  const leaveChat = (p) => p.evaluate(() => {
    const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
    const b = [...document.querySelectorAll('#dk-ch-head [data-ipd="close"]'), ...document.querySelectorAll('[data-act="pn-back"]')].find(vis);
    if (!b) return null;
    b.click();
    return b.dataset.ipd === 'close' ? 'x' : 'back';
  });
  const shown = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }, sel);
  // What the screen shows: the layout, the old wide board's own pieces, the phone's.
  const look = (p) => p.evaluate(() => {
    const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none'; };
    const q = (s) => document.querySelector(s);
    const chat = q('#dk-chat'), dk = q('#dk');
    return {
      ipd: q('#mc').classList.contains('ipd'),
      side: vis(q('#ipd-side')), head: vis(q('#ipd-head')),
      sideRows: [...document.querySelectorAll('#ipd-side .ipd-pages [data-ipd]')].map((b) => b.dataset.ipd),
      lit: (q('#ipd-side .ipd-row.on') || {}).dataset?.ipd || '', litId: (q('#ipd-side .ipd-row.on') || {}).dataset?.ipdId || '',
      title: (q('#ipd-head .ipd-title') || {}).textContent || '',
      bnav: vis(q('#bnav')) ? [...document.querySelectorAll('#bnav .pn-d')].map((b) => b.dataset.pnav) : null,
      bnavLit: (q('#bnav .pn-d.on') || {}).dataset?.pnav || '',
      desk: vis(dk) && !!q('#dk [data-dk-col="calls"]'),
      deskShown: vis(dk),
      chat: vis(chat), chatLeft: chat && vis(chat) ? Math.round(chat.getBoundingClientRect().left) : null, deskRight: vis(dk) ? Math.round(dk.getBoundingClientRect().right) : null,
      pp: (q('#dk .pp[data-pp]') || {}).dataset?.pp || null,
      // The old wide board: its tabs (Projects among them), its project list and chips, its project view, the live screen's keys.
      oldTabs: vis(q('#views')) || [...document.querySelectorAll('[data-view="projects"]')].some(vis),
      oldList: vis(q('#list')) || vis(q('#pchips')),
      oldView: [...document.querySelectorAll('#sheet .sheet-head, #sheet #s-head, #sheet .lv, #d-strip')].some(vis),
      keys: [...document.querySelectorAll('.kb, [data-ls="keys"], .ls-kb')].some(vis),
      hash: location.hash, w: innerWidth,
    };
  });
  const noOld = (x) => !x.oldTabs && !x.oldList && !x.oldView && !x.keys;

  for (const [name, w, h] of [['13in', 1376, 1032], ['11in', 1194, 834]]) {
    const { c, p } = await open(w, h);
    const x0 = await until(async () => { const x = await look(p); return x.ipd && x.desk ? x : null; }, 20000) || await look(p);
    check(`${name}_sideways_sidebar_desk_topbar`, x0.ipd && x0.side && x0.head && x0.desk && JSON.stringify(x0.sideRows) === JSON.stringify(['desk', 'talk', 'ideas', 'rules', 'ship', 'pages']) && x0.lit === 'desk' && x0.title === T_('nav.desk') && !x0.bnav, JSON.stringify(x0));
    check(`${name}_sideways_not_the_old_board`, noOld(x0), JSON.stringify(x0));
    const groups = await p.evaluate(() => ({ heads: [...document.querySelectorAll('#ipd-side .ipd-gh')].map((e) => e.textContent.trim()), rows: [...document.querySelectorAll('#ipd-side [data-ipd="project"]')].map((b) => `${b.dataset.ipdId}:${(b.querySelector('.ipd-c') || {}).textContent || ''}`), chips: [...document.querySelectorAll('#ipd-head .ipd-chip')].map((b) => b.textContent.trim()), nw: !!document.querySelector('#ipd-head .ipd-nw') }));
    check(`${name}_sidebar_projects_grouped_and_counts`, groups.heads[0] === T_('nav.needsYou') && groups.rows.some((r) => /^(chord-lab|song-book|map-sketch):1$/.test(r)) && groups.chips.some((t) => /calls wait for you|call waits for you/.test(t)) && groups.nw, JSON.stringify(groups));
    await p.screenshot({ path: path.join(OUT, `${name}-desk.png`) });
    // Scrolled into Your calls (a shorter window, so its calls run past the screen): its head with Updates stays at the
    // top under the top bar, a line under it (the new-above picture B, app.css .dk-pin).
    await rotate(p, w, 560);
    await sleep(400);
    const pinAt = await p.evaluate(() => {
      const pin = document.querySelector('#dk [data-dk-pin="calls"]');
      const bar = document.querySelector('#ipd-head');
      if (!pin || !bar) return null;
      window.scrollTo(0, 260);
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r({ y: Math.round(window.scrollY), top: Math.round(pin.getBoundingClientRect().top), bar: Math.round(bar.getBoundingClientRect().bottom), stuck: pin.classList.contains('stuck'), updates: pin.querySelectorAll('button').length > 0 }))));
    });
    check(`${name}_calls_head_pinned_under_the_top_bar`, !!pinAt && pinAt.y > 0 && Math.abs(pinAt.top - pinAt.bar) <= 1 && pinAt.stuck && pinAt.updates, JSON.stringify(pinAt));
    await p.screenshot({ path: path.join(OUT, `${name}-desk-pinned.png`) });
    await p.evaluate(() => window.scrollTo(0, 0));
    await rotate(p, w, h);
    await sleep(400);

    // A session's chat: the panel on the right, the Desk beside it.
    // The 13-inch answers the ask there; the 11-inch opens the pick's chat (the ask is answered by then).
    const call = name === '13in' ? calls.ask : calls.pick;
    await p.click(`[data-dk-card="cp:${call.id}"] .dk-q`);
    const x1 = await until(async () => { const x = await look(p); return x.chat && x.deskShown ? x : null; }, 8000) || await look(p);
    check(`${name}_session_chat_in_the_right_panel`, x1.chat && x1.deskShown && x1.chatLeft > x1.deskRight - 2 && x1.chatLeft > w / 2, JSON.stringify(x1));
    const head = await p.evaluate(() => ({ tabs: [...document.querySelectorAll('#dk-ch-head .ipd-tab')].map((b) => b.dataset.ipdTab), on: (document.querySelector('#dk-ch-head .ipd-tab.on') || {}).dataset?.ipdTab, proj: (document.querySelector('#dk-ch-head .ipd-pn') || {}).textContent, box: !!document.querySelector('#dk-ch-foot textarea') }));
    check(`${name}_panel_head_tabs_and_box`, JSON.stringify(head.tabs) === JSON.stringify(['chat', 'live', 'trace']) && head.on === 'chat' && head.proj === (name === '13in' ? 'map-sketch' : 'song-book') && head.box, JSON.stringify(head));
    if (name === '13in') {
      // The ask answered in its chat (its card at the chat's foot): its `ravenry ask` gets the answer.
      const card = `#dk-ch .ch-call [data-dk-card="cp:${calls.ask.id}"] [data-dk="choice"][data-k="0"]`;
      const there = await until(() => shown(p, card), 8000);
      await p.screenshot({ path: path.join(OUT, `${name}-desk-chat.png`) });
      if (there) await p.click(card);
      const got = await until(() => { try { const t = fs.readFileSync(calls.askOut, 'utf8').trim(); return t && !/^waiting/.test(t.split('\n').pop()) ? t : null; } catch { return null; } }, 15000);
      check(`${name}_call_answered_in_the_panel`, !!there && !!got && got.split('\n').pop().trim() === ASK.options[0], `${there} ${got}`);
      // The Live screen tab: in the panel, read only.
      await p.click('#dk-ch-head .ipd-tab[data-ipd-tab="live"]');
      const lv = await until(() => p.evaluate(() => { const l = document.querySelector('#dk-ls'); return l && !l.hidden && l.getBoundingClientRect().left > innerWidth / 2 ? { ro: !!document.querySelector('#dk-ls-foot .hint'), keys: !!document.querySelector('#dk-ls-foot [data-ls="keys"]'), lit: (document.querySelector('#dk-ls-head .ipd-tab.on') || {}).dataset?.ipdTab } : null; }), 8000);
      check(`${name}_live_screen_in_the_panel_read_only`, !!lv && lv.ro && !lv.keys && lv.lit === 'live', JSON.stringify(lv));
      await p.click('#dk-ls-head .ipd-tab[data-ipd-tab="chat"]');
      await until(async () => (await look(p)).chat, 5000);
    }
    // Rotated upright with the chat open: the phone's chat, still open; sideways again, the panel.
    await rotate(p, h, w);
    const x2 = await until(async () => { const x = await look(p); return !x.ipd && x.chat ? x : null; }, 8000) || await look(p);
    check(`${name}_rotated_upright_chat_kept`, !x2.ipd && x2.chat && !x2.deskShown && !x2.side && x2.w <= 700 && noOld(x2), JSON.stringify(x2));
    await p.screenshot({ path: path.join(OUT, `${name}-upright-chat.png`) });
    await rotate(p, w, h);
    const x3 = await until(async () => { const x = await look(p); return x.ipd && x.chat && x.deskShown ? x : null; }, 8000) || await look(p);
    check(`${name}_sideways_again_chat_in_the_panel`, x3.ipd && x3.chat && x3.deskShown && x3.side && noOld(x3), JSON.stringify(x3));
    await p.click('#dk-ch-head [data-ipd="close"]');
    check(`${name}_panel_closes`, !!(await until(async () => { const x = await look(p); return !x.chat && x.desk ? x : null; }, 5000)));

    // A piece of work's worker's chat from its row in Working (2026-12-09: "I cant see the chat of amplification-map
    // from the desk"): its Open its chat, the chat as the panel on the right, the Desk beside it; closed by its X.
    const wsel = '#dk .dk-mvw .dk-mvls [data-dk="chat"]';
    // chord-lab's worker waits on its permission card: Allow once (the first size), and it works on, in Working.
    if (name === '13in') await p.evaluate(() => { const b = document.querySelector('#dk .dk-card [data-dk="perm-once"]'); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); } });
    await until(() => p.evaluate((s) => !!document.querySelector(s), wsel), 20000);
    const wkey = await p.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'center' }); return e.dataset.dkKey; }, wsel);
    if (wkey) await p.click(wsel);
    const xw = wkey ? await until(async () => { const x = await look(p); return x.chat && x.deskShown ? x : null; }, 8000) : null;
    const wproj = await p.evaluate(() => (document.querySelector('#dk-ch-head .ipd-pn') || {}).textContent || '');
    check(`${name}_work_row_opens_its_chat_in_the_right_panel`, !!wkey && !!xw && xw.chatLeft > xw.deskRight - 2 && xw.chatLeft > w / 2 && wproj === 'chord-lab', JSON.stringify({ wkey, xw, wproj }));
    if (xw) {
      await p.screenshot({ path: path.join(OUT, `${name}-work-row-chat.png`) });
      await p.click('#dk-ch-head [data-ipd="close"]');
      await until(async () => { const x = await look(p); return !x.chat && x.desk ? x : null; }, 5000);
    }

    // A project's row: its page in the middle, its row lit, the top bar named.
    await p.click('#ipd-side [data-ipd="project"][data-ipd-id="chord-lab"]');
    const x4 = await until(async () => { const x = await look(p); return x.pp === 'chord-lab' ? x : null; }, 8000) || await look(p);
    check(`${name}_project_row_opens_its_page`, x4.pp === 'chord-lab' && x4.lit === 'project' && x4.litId === 'chord-lab' && x4.title === 'chord-lab' && x4.hash === '#/desk/project/chord-lab' && noOld(x4), JSON.stringify(x4));
    await sleep(500);
    await p.screenshot({ path: path.join(OUT, `${name}-project.png`) });
    // Upright: the phone's project page; sideways again: the same page.
    await rotate(p, h, w);
    const x5 = await until(async () => { const x = await look(p); return !x.ipd && x.pp === 'chord-lab' && x.bnav ? x : null; }, 8000) || await look(p);
    check(`${name}_rotated_upright_project_page_kept`, !x5.ipd && x5.pp === 'chord-lab' && x5.bnavLit === 'desk' && noOld(x5), JSON.stringify(x5));
    await rotate(p, w, h);
    const x6 = await until(async () => { const x = await look(p); return x.ipd && x.pp === 'chord-lab' ? x : null; }, 8000) || await look(p);
    check(`${name}_sideways_again_project_page_kept`, x6.ipd && x6.pp === 'chord-lab' && x6.lit === 'project', JSON.stringify(x6));

    // Talk, Ideas, Rules, Ship, Pages from the sidebar: each opens, its row lit, its name in the top bar; then the Desk.
    for (const k of ['talk', 'ideas', 'rules', 'ship', 'pages']) {
      await p.click(`#ipd-side [data-ipd="${k}"]`);
      const want = k === 'talk' ? '#/desk/talk' : `#/${k}`;
      const xk = await until(async () => { const x = await look(p); return x.hash === want && x.lit === k ? x : null; }, 8000) || await look(p);
      const body = await p.evaluate((kk) => (kk === 'talk' ? !document.querySelector('#dk-tk').hidden : (document.querySelector('#sheet') || {}).innerText.trim().length > 0), k);
      check(`${name}_sidebar_${k}_opens`, xk.hash === want && xk.lit === k && xk.title === T_(`nav.${k}`) && body && noOld(xk), JSON.stringify(xk));
      if (name === '13in' && (k === 'talk' || k === 'rules')) await p.screenshot({ path: path.join(OUT, `${name}-${k}.png`) });
    }
    await p.click('#ipd-side [data-ipd="desk"]');
    check(`${name}_sidebar_desk_back`, !!(await until(async () => { const x = await look(p); return x.desk && x.lit === 'desk' && x.hash === '#/desk' ? x : null; }, 6000)));
    // This iPad: the app's own settings.
    await p.click('#ipd-side [data-act="pn-app"]');
    check(`${name}_this_ipad_opens_the_apps_settings`, (await p.evaluate(() => window.__rvSettings || 0)) === 1);
    await c.close();
  }

  // Upright and Split View: the phone's board, its bottom bar and its Desk.
  for (const [name, w, h] of [['13in-upright', 1032, 1376], ['11in-upright', 834, 1194], ['split-678', 678, 1032]]) {
    const { c, p } = await open(w, h);
    const x = await until(async () => { const y = await look(p); return y.bnav && y.desk ? y : null; }, 20000) || await look(p);
    check(`${name}_phone_bottom_bar_and_desk`, !x.ipd && !x.side && JSON.stringify(x.bnav) === JSON.stringify(['desk', 'talk', 'ideas', 'more']) && x.bnavLit === 'desk' && x.desk && x.w <= 700, JSON.stringify(x));
    check(`${name}_not_the_old_board`, noOld(x), JSON.stringify(x));
    await p.screenshot({ path: path.join(OUT, `${name}-desk.png`) });
    await c.close();
  }

  // The app's form told after the first draw (the app's layer answers once the shell has said hello): the board drew
  // the browser's wide board first; told it is an iPad sideways, it moves to the Desk carried over.
  {
    const { c, p } = await open(1376, 1032, { layer: false });
    await until(async () => { const x = await look(p); return x.oldTabs ? x : null; }, 20000);
    await p.evaluate(`${APP_LAYER}`);
    const x = await until(async () => { const y = await look(p); return y.ipd && y.desk ? y : null; }, 8000) || await look(p);
    check('form_told_late_moves_to_the_ipad_layout', x.ipd && x.side && x.desk && noOld(x), JSON.stringify(x));
    // A project's old address from the wide board (#<project>): its page.
    await p.evaluate(() => { location.hash = '#song-book'; });
    const y = await until(async () => { const z = await look(p); return z.pp === 'song-book' ? z : null; }, 8000) || await look(p);
    check('old_project_address_opens_its_page', y.pp === 'song-book' && noOld(y), JSON.stringify(y));
    await c.close();
  }
  // A chat opened sideways closes by the panel's X; one opened upright, by Back (2026-12-08: "no way to leave chat on
  // landscape").
  {
    const here = fs.readFileSync(path.join(REPO, 'hub', 'public', 'index.html'), 'utf8');
    check('this_board_says_ipad_desk', padDesk(here), here.slice(0, 600));
    const { c, p } = await open(1194, 834);
    await until(async () => { const x = await look(p); return x.ipd && x.desk ? x : null; }, 20000);
    const x0 = await openChatOf(p, calls.pick.id) || await look(p);
    if (x0.chat) await lengthen(p);
    await p.screenshot({ path: path.join(OUT, '11in-long-chat-sideways.png') });
    const how = x0.chat ? await leaveChat(p) : null;
    const x1 = await until(async () => { const x = await look(p); return !x.chat && x.desk ? x : null; }, 5000);
    check('sideways_long_chat_closes_by_the_panels_x', x0.ipd && x0.chat && how === 'x' && !!x1, `${how} ${JSON.stringify(x0)}`);
    await rotate(p, 834, 1194);
    await until(async () => { const x = await look(p); return !x.ipd && x.bnav ? x : null; }, 8000);
    const y0 = await openChatOf(p, calls.pick.id) || await look(p);
    if (y0.chat) await lengthen(p);
    const how2 = y0.chat ? await leaveChat(p) : null;
    const y1 = await until(async () => { const x = await look(p); return !x.chat && x.desk ? x : null; }, 5000);
    check('upright_long_chat_closes_by_back', !y0.ipd && y0.chat && how2 === 'back' && !!y1, `${how2} ${JSON.stringify(y0)}`);
    await c.close();
  }

  // An older Mac's board (an iPad app newer than its Mac): the app keeps it in the phone's column sideways too, where
  // its phone board shows and a chat opened from its card is left by Back. Sideways on both sizes, and upright.
  for (const [ver, commit] of OLD_BOARDS) {
    const files = boardFiles(commit);
    const html = fs.readFileSync(path.join(files, 'index.html'), 'utf8');
    check(`${ver}_board_says_no_ipad_desk`, !padDesk(html));
    for (const [name, w, h] of [['11in-sideways', 1194, 834], ['13in-sideways', 1376, 1032], ['11in-upright', 834, 1194]]) {
      const { c, p } = await open(w, h, { files, desk: padDesk(html) });
      const x = await until(async () => { const y = await look(p); return y.bnav && y.desk ? y : null; }, 20000) || await look(p);
      check(`${ver}_${name}_phone_board_in_the_column`, !x.ipd && JSON.stringify(x.bnav) === JSON.stringify(['desk', 'talk', 'ideas', 'more']) && x.desk && x.w <= 700 && noOld(x), JSON.stringify(x));
      const x0 = await openChatOf(p, calls.pick.id) || await look(p);
      if (x0.chat) await lengthen(p);
      if (name === '11in-sideways') await p.screenshot({ path: path.join(OUT, `old-${ver}-${name}-chat.png`) });
      const how = x0.chat ? await leaveChat(p) : null;
      const x1 = await until(async () => { const y = await look(p); return !y.chat && y.desk ? y : null; }, 5000);
      check(`${ver}_${name}_long_chat_left_by_back`, x0.chat && how === 'back' && !!x1, `${how} ${JSON.stringify(x0)}`);
      if (name === '11in-sideways') await p.screenshot({ path: path.join(OUT, `old-${ver}-${name}-desk.png`) });
      await c.close();
    }
  }
  check('no_page_errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('ran', false, e.stack || e.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (B) { try { await B.stop(); } catch {} }
}
console.log(`ipad-nav-check: ${passed + failed} checks, ${failed} failed; pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
