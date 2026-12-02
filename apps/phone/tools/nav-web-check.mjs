#!/usr/bin/env node
// The phone's navigation (docs/NAVIGATION.md step 3, the navigation picture
// A's A-home-phone.png): the hub's board at a phone's 412 x 915 (and 360),
// headless Chromium, dark, signed in as a phone on the Mac's Wi-Fi, on
// hub/tools/worker-fixture.mjs's board (chord-lab's worker asks a permission,
// real `ravenry pick` and `ravenry ask` from other projects). By the
// person's taps: the bottom bar Desk, Talk, Ideas, More; the Desk's strip of
// projects (the ones with calls and their count) above Your calls, All N;
// a chip opens the project's page, All N the projects' list, both back to
// the Desk; Talk its own spot; More's Rules, Ship and Pages each with Back
// to More, Back from More the Desk; no focus ring after a touch (the
// keyboard's kept). Nothing sideways at 412 and 360, no page errors.
//
//   node tools/nav-web-check.mjs [OUT]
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
const OUT = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(APP, '.tmp', 'nav-web-check'));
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
const T = fs.mkdtempSync(path.join(REPO, 'hub', '.tmp', 'nav-web-'));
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
  const page = await until(async () => { const r = await fetch(`${B.base}/api/project/page?id=chord-lab`).catch(() => null); const j = r && r.ok ? await r.json() : null; return j && j.page && j.page.moving.length && j.page.sessions.length ? j.page : null; }, 30000);

  fs.mkdirSync(path.join(T, 'browser-home'), { recursive: true });
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(T, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' }, ...(process.env.RAVENRY_CHROME ? { executablePath: process.env.RAVENRY_CHROME } : {}) });
  const c = await browser.newContext({ proxy: phoneProxy(standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  const p = await c.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
  const W = () => p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  const bar = () => p.evaluate(() => ({ spots: [...document.querySelectorAll('#bnav .pn-d')].map((b) => b.dataset.pnav), lit: (document.querySelector('#bnav .pn-d.on') || {}).dataset?.pnav || '', top: (document.querySelector('#pbar') || {}).innerText || '', hash: location.hash, back: !!document.querySelector('#pbar [data-act="pn-back"]') }));
  const strip = () => p.evaluate(() => ({ chips: [...document.querySelectorAll('#dk .dk-pj')].map((b) => ({ id: b.dataset.dkKey, text: b.innerText.replace(/\s+/g, ' ').trim() })), all: (document.querySelector('#dk [data-dk-all]') || {}).innerText || '', row: !!document.querySelector('#dk .tk-row'), before: (() => { const s = document.querySelector('#dk .dk-pjs'); const calls = document.querySelector('#dk [data-dk-col="calls"]'); return !!(s && calls && (s.compareDocumentPosition(calls) & Node.DOCUMENT_POSITION_FOLLOWING)); })() }));

  // The Desk: the bottom bar Desk, Talk, Ideas, More; its strip of projects (the ones with calls, their count) above Your calls, All N.
  const s0 = await until(async () => { const s = await strip(); return s.chips.length >= 3 && !/^nav\./.test(s.all) ? s : null; }, 20000);
  const b0 = await bar();
  check('bottom_bar_desk_talk_ideas_more', JSON.stringify(b0.spots) === JSON.stringify(['desk', 'talk', 'ideas', 'more']) && b0.lit === 'desk' && /Desk/.test(b0.top), JSON.stringify(b0));
  const nProjects = (await B.state()).projects.filter((x) => !x.loose && !x.unowned).length;
  check('desk_strip_of_projects', !!s0 && s0.chips.some((x) => x.id === 'chord-lab' && / 1$/.test(x.text)) && s0.all.trim().startsWith(T_('nav.allN', { n: nProjects })) && !s0.row && s0.before, JSON.stringify(s0));
  check('desk_nothing_sideways_412', await W());
  await p.screenshot({ path: path.join(OUT, 'nav-desk-412.png') });
  // A chip: the project's page; Back: the Desk.
  await p.tap('#dk .dk-pj[data-dk-key="chord-lab"]');
  const pp = await until(() => p.evaluate(() => (document.querySelector('#dk .pp[data-pp="chord-lab"]') ? location.hash : null)), 8000);
  check('chip_opens_project_page', pp === '#/desk/project/chord-lab', pp);
  // (on the project's page: its pieces of work and sessions say their time and model)
  await sleep(600);
  // A label never in a control's style (2026-12-01: "Is it a button or not?"): a working row's time and model are plain
  // grey metadata, regular weight, joined with a dot ("for 1 min · Opus"), never the blue weight-600 of the links (.dk-lk).
  const lab = await p.evaluate(() => {
    const r = [...document.querySelectorAll('#dk .dk-mv .l1 .r, #dk .pp-meta, #dk .pp-ses .who')].find((e) => / · /.test(e.textContent));
    const lk = document.querySelector('#dk .dk-lk');
    if (!r || !lk) return { r: !!r, lk: !!lk };
    const a = getComputedStyle(r), c = getComputedStyle(lk);
    return { text: r.textContent, w: Number(a.fontWeight), color: a.color, link: c.color, cursor: a.cursor };
  });
  check('model_label_not_styled_as_a_control', !!lab.text && lab.w < 600 && lab.color !== lab.link && / · \S/.test(lab.text), JSON.stringify(lab));
  await p.tap('#pbar [data-act="pn-back"]');
  check('back_from_page_to_desk', !!(await until(() => p.evaluate(() => (document.querySelector('#dk .dk-pjs') ? true : null)), 5000)));
  // All N: the projects' list, under the Desk's spot, Back to the Desk.
  await p.tap('#dk [data-dk-all]');
  const pl = await until(async () => { const b = await bar(); return b.hash === '#/projects' && b.back ? b : null; }, 5000) || await bar();
  check('all_n_opens_projects', !!pl && pl.lit === 'desk' && pl.back && pl.top.includes(T_('nav.projects')), JSON.stringify(pl));
  await p.tap('#pbar [data-act="pn-back"]');
  check('back_from_projects_to_desk', !!(await until(async () => { const b = await bar(); return b.hash === '#/desk' && b.lit === 'desk' ? b : null; }, 5000)));
  // Talk: its own spot, lit; the Desk's spot brings the Desk back.
  await p.tap('#bnav [data-pnav="talk"]');
  const tk = await until(async () => { const b = await bar(); return b.lit === 'talk' && b.hash === '#/desk/talk' ? b : null; }, 5000);
  check('talk_spot_opens_talk', !!tk && (await p.evaluate(() => !document.querySelector('#dk-tk').hidden)), JSON.stringify(tk));
  await p.tap('#bnav [data-pnav="desk"]');
  check('desk_spot_leaves_talk', !!(await until(async () => { const b = await bar(); return b.lit === 'desk' && b.hash === '#/desk' ? b : null; }, 5000)));
  // More: Rules, Ship, Pages, the theme, Settings; each of the three with Back to More; Back from More: the Desk.
  await p.tap('#bnav [data-pnav="more"]');
  const more = await until(() => p.evaluate(() => { const m = document.querySelector('#pn-more'); return m ? [...m.querySelectorAll('[data-more]')].map((e) => e.dataset.more) : null; }), 5000);
  check('more_lists_rules_ship_pages_settings', !!more && ['rules', 'ship', 'pages', 'settings'].every((k) => more.includes(k)) && (await bar()).lit === 'more' && !!(await p.$('#pn-more [data-theme-pick="dark"]')), JSON.stringify(more));
  await p.screenshot({ path: path.join(OUT, 'nav-more-412.png') });
  for (const k of ['rules', 'ship', 'pages']) {
    await p.tap(`#pn-more [data-more="${k}"]`);
    const b = await until(async () => { const x = await bar(); return x.hash === `#/${k}` ? x : null; }, 5000);
    check(`more_${k}_back_arrow_more_lit`, !!b && b.lit === 'more' && b.back && b.top.includes(T_(`nav.${k}`)), JSON.stringify(b));
    if (k === 'rules') await p.screenshot({ path: path.join(OUT, 'nav-rules-412.png') });
    await p.tap('#pbar [data-act="pn-back"]');
    check(`back_from_${k}_to_more`, !!(await until(() => p.evaluate(() => (location.hash === '#/more' && document.querySelector('#pn-more') ? true : null)), 5000)));
  }
  await p.evaluate(() => window.ravenryBack && window.ravenryBack());
  check('back_from_more_to_desk', !!(await until(async () => { const b = await bar(); return b.hash === '#/desk' && b.lit === 'desk' ? b : null; }, 5000)));
  // A touch leaves no focus ring: the project page's Chat tapped, the chat closed, the button not ringed (the keyboard's ring stays).
  await p.tap('#dk .dk-pj[data-dk-key="chord-lab"]');
  await until(() => p.evaluate(() => (document.querySelector('#dk .pp[data-pp="chord-lab"] .pp-chat') ? true : null)), 8000);
  await p.tap('#dk .pp-ses .pp-chat');
  await until(() => p.evaluate(() => { const ch = document.querySelector('#dk-chat'); return ch && !ch.hidden ? true : null; }), 6000);
  await p.tap('#pbar [data-act="pn-back"]');
  await until(() => p.evaluate(() => (document.querySelector('#dk .pp[data-pp]') ? true : null)), 5000);
  await p.tap('#dk .pp-mv [data-pp-chat]');
  await until(() => p.evaluate(() => { const ch = document.querySelector('#dk-chat'); return ch && !ch.hidden ? true : null; }), 6000);
  await p.tap('#pbar [data-act="pn-back"]');
  await until(() => p.evaluate(() => (document.querySelector('#dk .pp[data-pp]') ? true : null)), 5000);
  const ring = await p.evaluate(() => [...document.querySelectorAll('#dk button, #dk a, #pbar button, #bnav button')].filter((b) => { const s = getComputedStyle(b); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0; }).map((b) => b.className));
  check('no_focus_ring_after_touch', ring.length === 0, JSON.stringify(ring));
  // The keyboard's ring stays: Tab to a button, it is ringed.
  await p.keyboard.press('Tab');
  const kb = await p.evaluate(() => { const a = document.activeElement; if (!a || a === document.body) return 'body'; const s = getComputedStyle(a); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 ? 'ring' : `none on ${a.tagName}.${a.className}`; });
  check('keyboard_focus_ring_kept', kb === 'ring', kb);
  await p.screenshot({ path: path.join(OUT, 'nav-project-after-chat-412.png') });
  // 360: the Desk and More, nothing sideways.
  await p.setViewportSize({ width: 360, height: 800 });
  await p.tap('#pbar [data-act="pn-back"]');
  await sleep(600);
  check('desk_nothing_sideways_360', await W());
  await p.screenshot({ path: path.join(OUT, 'nav-desk-360.png') });
  check('no_page_errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('ran', false, e.stack || e.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (B) { try { await B.stop(); } catch {} }
}
console.log(`nav-web-check: ${passed + failed} checks, ${failed} failed; pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
