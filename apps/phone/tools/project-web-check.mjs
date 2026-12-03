#!/usr/bin/env node
// A project's page on the phone (docs/NAVIGATION.md, the navigation picture
// A's A-project-phone.png): the hub's board at a phone's 412 x 915 (and 360),
// headless Chromium, dark, signed in as a phone on the Mac's Wi-Fi
// (hub/tools/as-phone.mjs), on hub/tools/worker-fixture.mjs's board: a real
// ravenryd, chord-lab's piece of work run by a worker on cards whose stand-in
// claude asks a permission (never a model run), and real `ravenry pick` and
// `ravenry ask` from panes of other projects. By the person's taps:
//
//   - #/desk/project/chord-lab: the Desk lit, the bar's back arrow with the
//     project and "Back to the Desk"; "1 needs you" and "1 moving"; Waiting
//     on you with its call in one line; Moving with its piece of work, its
//     step bars, Trace and Steer; Sessions as Trace with each session's
//     newest line and Terminal; the other projects' calls not on it;
//   - chat first: the session's row opens its chat, Back comes back to the
//     page; the piece of work's card opens its chat; the call's row opens its
//     session's chat with the call at its foot;
//   - a session's Chat drawn as its Terminal is (fill, border, outline, shape),
//     at rest and after a tap on it and Back;
//   - Back from the page: the Desk.
// Each screen: nothing past the screen's width, no page errors. Pictures in OUT.
//
//   node tools/project-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { lanAddress, phoneProxy, freePort } from '../../../hub/tools/as-phone.mjs';
import { startWorkerBoard, until } from '../../../hub/tools/worker-fixture.mjs';
import { seenBoardCalls } from '../../../hub/tools/seen-fixture.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const REPO = path.resolve(APP, '..', '..');
const OUT = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(APP, '.tmp', 'project-web-check'));
const BIN = path.resolve(process.env.RAVENRYD || path.join(REPO, 'daemon', 'ravenryd'));
const EN = JSON.parse(fs.readFileSync(path.join(REPO, 'shared', 'strings', 'en.json'), 'utf8'));
const T_ = (k, v = {}) => String(EN[k]).replace(/\{(\w+)\}/g, (m, x) => (x in v ? String(v[x]) : m));
const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const LAN = lanAddress();
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${!ok && detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (ok) passed++; else failed++; };

fs.mkdirSync(path.join(REPO, 'hub', '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(REPO, 'hub', '.tmp', 'project-web-'));
const standin = await freePort();
let B = null, browser = null;
try {
  B = await startWorkerBoard({ T, bin: BIN, phoneStandin: standin, env: { FAKE_STREAM_SLOW_MS: '90000' } });
  const PH = `http://${LAN}:${B.port}`;
  const KEY = JSON.parse(fs.readFileSync(path.join(B.mc, 'phone.json'), 'utf8')).key;
  // chord-lab's plan files, for Objectives: a long title that wraps at 360, never cut.
  fs.writeFileSync(path.join(B.proj, 'TODO.md'), '# Launch day\n\n- [x] Store page\n- [ ] Press kit\n');
  fs.writeFileSync(path.join(B.proj, 'ROADMAP.md'), '# After launch: sharing a chord sheet, the metronome, and a practice log\n\n- [x] Share\n- [ ] Metronome\n- [ ] Log\n');
  const calls = await seenBoardCalls(B, T);
  check('calls_at_the_hub', !!calls.permission && calls.permission.projectId === 'chord-lab' && !!calls.pick && !!calls.ask, JSON.stringify(calls.permission && { p: calls.permission.projectId, s: calls.permission.surfaceId }));
  const page = await until(async () => { const r = await fetch(`${B.base}/api/project/page?id=chord-lab`).catch(() => null); const j = r && r.ok ? await r.json() : null; return j && j.page && j.page.moving.length && j.page.sessions.length && j.page.objectives.length >= 2 ? j.page : null; }, 80000); // the hub looks at a folder's plan files again each minute (server/plans.mjs RESCAN_MS)

  fs.mkdirSync(path.join(T, 'browser-home'), { recursive: true });
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(T, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' }, ...(process.env.RAVENRY_CHROME ? { executablePath: process.env.RAVENRY_CHROME } : {}) });
  const c = await browser.newContext({ proxy: phoneProxy(standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  const p = await c.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk/project/chord-lab`);
  const cut = () => p.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const out = [];
    if (document.documentElement.scrollWidth > W + 1) out.push(`page ${document.documentElement.scrollWidth}`);
    for (const el of document.querySelectorAll('#dk .pp-ses .nm, #dk .pp-ses .who')) if (el.scrollWidth > el.clientWidth + 1 && el.innerText.length < 24) out.push(`cut ${el.className}: ${el.innerText}`);
    for (const el of document.querySelectorAll('#dk .pp, #dk .pp-call, #dk .pp-mv, #dk .pp-ses, #dk .pp-term, #dk .pp-card, #dk .pp-trace, #dk .dk-lk')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > W + 1 || r.left < -1)) out.push(`${el.className} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    return out;
  });
  const drawn = () => p.evaluate(() => {
    const pp = document.querySelector('#dk .pp[data-pp]');
    if (!pp || document.querySelector('#dk').hidden) return null;
    return {
      id: pp.dataset.pp, text: pp.innerText, bar: (document.querySelector('#pbar') || {}).innerText || '', lit: (document.querySelector('.pn-d.on') || {}).dataset?.pnav || '',
      calls: [...pp.querySelectorAll('[data-pp-call]')].map((e) => e.dataset.ppCall),
      works: [...pp.querySelectorAll('[data-pp-work]')].map((e) => e.dataset.ppWork),
      sessions: [...pp.querySelectorAll('[data-pp-session]')].map((e) => e.dataset.ppSession),
      terms: pp.querySelectorAll('a.pp-term').length, chats: pp.querySelectorAll('.pp-ses .pp-chat').length, workChats: pp.querySelectorAll('[data-pp-chat]').length,
      objs: [...pp.querySelectorAll('.pp-obj')].map((o) => { const m = o.querySelector('.pp-meter').getBoundingClientRect(); const tl = o.querySelector('.tl'); return { x: Math.round(m.left), w: Math.round(m.width), cut: !!tl && tl.scrollWidth > tl.clientWidth + 1 }; }), bars: pp.querySelectorAll('.pp-bars span').length, steer: pp.querySelectorAll('[data-pp-steer]').length,
      trace: [...pp.querySelectorAll('.pp-mv a.dk-lk')].map((a) => a.getAttribute('href')),
    };
  });
  const d0 = await until(drawn, 20000);
  if (!d0) console.log('probe', await p.evaluate(() => fetch('/api/project/page?id=chord-lab').then(async (r) => `${r.status} ${(await r.text()).slice(0, 300)}`).catch((e) => e.message)), (await p.evaluate(() => document.querySelector('#dk') && document.querySelector('#dk').innerText.slice(0, 200))));
  check('page_opens_on_the_desk', !!d0 && d0.id === 'chord-lab' && d0.lit === 'desk' && /chord-lab/.test(d0.bar) && d0.bar.includes(T_('desk.backToDesk')), JSON.stringify(d0 && { bar: d0.bar, lit: d0.lit }));
  check('page_counts', !!d0 && d0.text.includes(T_('pp.needsYou', { n: 1 })) && d0.text.includes(T_('pp.moving', { n: 1 })), d0 && d0.text.slice(0, 200));
  check('page_waiting_on_you', !!d0 && d0.calls.length === 1 && d0.calls[0] === `cp:${calls.permission.id}` && d0.text.includes(T_('pp.waitingOnYou')), JSON.stringify(d0 && d0.calls));
  check('page_chat_on_every_row', !!d0 && d0.chats === page.sessions.length && d0.workChats === page.moving.filter((m) => m.session).length, JSON.stringify(d0 && { chats: d0.chats, work: d0.workChats }));
  check('page_moving_with_trace_and_steer', !!d0 && d0.works.length === 1 && d0.works[0] === page.moving[0].id && d0.steer === 1 && d0.trace.every((h) => /^#\/desk\/trace\/chord-lab\//.test(h)) && (page.moving[0].steps ? d0.bars === page.moving[0].steps : true),
    JSON.stringify(d0 && { works: d0.works, trace: d0.trace, bars: d0.bars, steps: page.moving[0].steps }));
  check('page_sessions_as_trace', !!d0 && d0.sessions.length === page.sessions.length && d0.terms === page.sessions.length && d0.text.includes(T_('pp.sessionsAsTrace')), JSON.stringify(d0 && d0.sessions));
  check('page_objectives_whole_and_aligned', !!d0 && d0.objs.length === 2 && d0.objs.every((o) => !o.cut && o.x === d0.objs[0].x && o.w === d0.objs[0].w && o.w > 100), JSON.stringify(d0 && d0.objs));
  check('page_nothing_cut_412', (await cut()).length === 0, JSON.stringify(await cut()));
  await p.screenshot({ path: path.join(OUT, 'pp-phone-412.png'), fullPage: true });

  // Chat first: the session's row, then Back to the page.
  const sKey = d0 ? d0.sessions[0] : '';
  await p.tap(`[data-pp-session="${sKey}"] .pp-ses-b`);
  const chat1 = await until(() => p.evaluate(() => { const ch = document.querySelector('#dk-chat'); return ch && !ch.hidden ? (document.querySelector('#pbar') || {}).innerText || 'open' : null; }), 6000);
  check('session_row_opens_its_chat', !!chat1, chat1);
  await p.screenshot({ path: path.join(OUT, 'pp-phone-chat.png') });
  await p.tap('#pbar [data-act="pn-back"]');
  const back1 = await until(drawn, 5000);
  check('back_from_chat_to_the_page', !!back1 && back1.id === 'chord-lab');
  // A session's Chat button opens its chat too.
  await p.tap(`[data-pp-session="${sKey}"] .pp-chat`);
  const chat4 = await until(() => p.evaluate(() => { const ch = document.querySelector('#dk-chat'); return ch && !ch.hidden; }), 6000);
  check('session_chat_button_opens_its_chat', !!chat4);
  await p.tap('#pbar [data-act="pn-back"]');
  await until(drawn, 5000);
  // The piece of work's card opens its chat.
  await p.tap(`[data-pp-work="${page.moving[0].id}"] .pp-mv-b`);
  const chat2 = await until(() => p.evaluate(() => { const ch = document.querySelector('#dk-chat'); return ch && !ch.hidden; }), 6000);
  check('work_card_opens_its_chat', !!chat2);
  await p.tap('#pbar [data-act="pn-back"]');
  await until(drawn, 5000);
  // The call's row opens its session's chat, the call at its foot.
  await p.tap(`[data-pp-call="cp:${calls.permission.id}"]`);
  const chat3 = await until(() => p.evaluate(() => { const ch = document.querySelector('#dk-chat'); return ch && !ch.hidden ? ch.innerText : null; }), 6000);
  check('call_row_opens_its_sessions_chat', !!chat3, (chat3 || '').slice(0, 200));
  await p.tap('#pbar [data-act="pn-back"]');
  await until(drawn, 5000);

  // 360 wide: nothing cut.
  await p.setViewportSize({ width: 360, height: 800 });
  await sleep(500);
  check('page_nothing_cut_360', (await cut()).length === 0, JSON.stringify(await cut()));
  await p.screenshot({ path: path.join(OUT, 'pp-phone-360.png'), fullPage: true });

  // A session's Chat looks as its Terminal does (2026-12-03, his Android phone: "the chat button style is broken",
  // Chat drawn with a light border over its top-left edge): the same fill, border, outline, shadow, shape and type,
  // at rest and after a tap on it and Back. At his phone's 412 x 915 and 2.625, the row's pictures in OUT.
  {
    const c2 = await browser.newContext({ proxy: phoneProxy(standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    const q = await c2.newPage();
    q.on('pageerror', (e) => errors.push(e.message));
    await q.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk/project/chord-lab`);
    const row = `[data-pp-session="${sKey}"]`;
    const looks = () => q.evaluate((sel) => {
      const r = document.querySelector(sel);
      const ch = r && r.querySelector('.pp-chat'), tm = r && r.querySelector('a.pp-term');
      if (!ch || !tm) return null;
      const P = ['border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius', 'outline-style', 'outline-width', 'outline-color', 'box-shadow',
        'background-color', 'background-image', 'padding', 'font-family', 'font-size', 'font-weight', 'line-height', 'color', 'height', 'cursor'];
      const of = (el) => { const s = getComputedStyle(el); const o = {}; for (const k of P) o[k] = k === 'height' ? `${Math.round(el.getBoundingClientRect().height * 10) / 10}px` : s.getPropertyValue(k); return o; };
      const a = of(ch), b = of(tm);
      return { diff: P.filter((k) => a[k] !== b[k]).map((k) => `${k}: chat ${a[k]} / terminal ${b[k]}`), focused: document.activeElement === ch };
    }, row);
    const rest = await until(looks, 20000);
    await q.locator(row).screenshot({ path: path.join(OUT, 'pp-chat-terminal-rest.png') });
    check('chat_looks_as_terminal_at_rest', !!rest && rest.diff.length === 0, JSON.stringify(rest));
    await q.tap(`${row} .pp-chat`);
    await until(() => q.evaluate(() => { const ch = document.querySelector('#dk-chat'); return ch && !ch.hidden; }), 6000);
    await q.tap('#pbar [data-act="pn-back"]');
    await until(() => q.evaluate((sel) => (document.querySelector(`#dk .pp ${sel}`) ? true : null), row), 5000);
    await sleep(300);
    const back = await looks();
    await q.locator(row).screenshot({ path: path.join(OUT, 'pp-chat-terminal-back.png') });
    check('chat_looks_as_terminal_after_tap_and_back', !!back && back.diff.length === 0, JSON.stringify(back));
    await c2.close();
  }

  // Back from the page: the Desk.
  await p.tap('#pbar [data-act="pn-back"]');
  const desk = await until(() => p.evaluate(() => (document.querySelector('#dk .pp') ? null : !!document.querySelector('#dk [data-dk-col="calls"]') || !!document.querySelector('#dk .dk-h'))), 5000);
  check('back_from_page_to_desk', !!desk && (await p.evaluate(() => location.hash)) === '#/desk');
  // Left for another page of the bottom bar, the Desk's tab lands on the Desk (as its address says), not the page left.
  await p.evaluate(() => { location.hash = '#/desk/project/chord-lab'; });
  await until(() => p.evaluate(() => !!document.querySelector('#dk .pp')), 5000);
  await p.tap('#bnav [data-pnav="ideas"]');
  await until(() => p.evaluate(() => location.hash === '#/ideas'), 5000);
  await p.tap('#bnav [data-pnav="desk"]');
  const desk2 = await until(() => p.evaluate(() => (document.getElementById('dk').hidden || document.querySelector('#dk .pp') ? null : { hash: location.hash, bar: document.getElementById('pbar').innerText })), 5000);
  check('desk_tab_after_another_page_lands_on_the_desk', !!desk2 && desk2.hash === '#/desk' && !desk2.bar.includes(T_('desk.backToDesk')),
    JSON.stringify(desk2 || await p.evaluate(() => ({ hash: location.hash, page: !!document.querySelector('#dk .pp') }))));
  check('no_page_errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('ran', false, e.stack || e.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (B) { try { await B.stop(); } catch {} }
}
console.log(`project-web-check: ${passed + failed} checks, ${failed} failed; pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
