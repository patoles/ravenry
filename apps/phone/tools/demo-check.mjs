#!/usr/bin/env node
// The demo (src/demo.ts) in headless Chromium at a phone's width (360 x 780,
// touch), dark and light, as the shells serve it (tools/serve.mjs --demo:
// no hub anywhere): the bar on every screen, one more screen behind each
// bottom bar item, a project's page from All N and a session's Live screen
// on the Desk, the question that arrives and is answered in its card on the
// Desk (the card closes), the command run (running, then done) and in a
// second visit refused, the pick's own screen with B circled
// and a note, the settings, then Pair your Mac out of the demo with nothing
// of the visit left. Every request the pages made is checked: only the
// app's own files and the recording's pictures, nothing the recording did
// not answer (the demo's misses), no other origin.
//
//   node tools/demo-check.mjs [outDir]    (after node build.mjs)
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const REPO = path.resolve(APP, '..', '..');
const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'demo-check'));
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const results = [];
const check = (name, ok, why = '') => { results.push({ name, ok: !!ok, why }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !why ? '' : `: ${why}`}`); };
async function until(fn, ms = 10000, every = 200) {
  const end = Date.now() + ms;
  for (;;) { const v = await Promise.resolve().then(fn).catch(() => null); if (v || Date.now() > end) return v; await sleep(every); }
}

const PORT = await freePort();
const LOG = path.join(OUT, 'requests.jsonl');
const srv = spawn(process.execPath, [path.join(HERE, 'serve.mjs'), '--demo', '--port', String(PORT), '--log', LOG], { stdio: 'ignore' });
process.on('exit', () => { try { srv.kill(); } catch { /* gone */ } });
const BASE = `http://127.0.0.1:${PORT}`;
await until(() => fetch(BASE + '/phone/left-demo').then((r) => r.ok), 5000);

const { chromium } = createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const browser = await chromium.launch({ headless: true });
const offsite = [];
const misses = [];

async function visit(scheme) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, colorScheme: scheme, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => check(`no_page_error_${scheme}`, false, e.message));
  p.on('request', (r) => { if (!r.url().startsWith(BASE + '/') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) offsite.push(r.url()); });
  const keepMisses = async () => { const m = await p.evaluate(() => (window.ravenryDemo ? window.ravenryDemo.misses : [])).catch(() => []); misses.push(...m.map((x) => `${scheme}: ${x}`)); };
  p.on('framenavigated', () => {});
  const shot = (name) => p.screenshot({ path: path.join(OUT, `${name}-${scheme}.png`) });
  const click = async (sel, wait = 700) => { const ok = await p.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; }, sel); await sleep(wait); return ok; };
  const bar = () => p.evaluate(() => { const b = document.querySelector('.rv-demo'); if (!b) return null; const r = b.getBoundingClientRect(); return { top: r.top, h: r.height, text: b.textContent, onTop: document.elementFromPoint(r.left + 20, r.top + r.height / 2)?.closest('.rv-demo') === b }; });
  const barOk = async (where) => { const b = await bar(); check(`bar_on_${where}_${scheme}`, b && b.top === 0 && b.onTop && /Demo\. Sample projects, nothing leaves this phone\.Pair your Mac/.test(b.text), JSON.stringify(b)); };

  await p.goto(BASE + '/');
  // The phone opens on the Desk, its home (docs/NAVIGATION.md): the sample's calls on it.
  await until(() => p.evaluate(() => document.querySelectorAll('#dk .dk-card').length >= 1 && (document.querySelector('#bnav .pn-d.on') || {}).dataset?.pnav === 'desk'), 10000);
  await sleep(800);
  await barOk('board');
  check(`no_mac_controls_${scheme}`, await p.evaluate(() => ![...document.querySelectorAll('[data-act="open"], .cx-chip')].some((e) => e.offsetParent !== null)));
  check(`opens_on_the_desk_${scheme}`, await p.evaluate(() => !!document.querySelector('#dk .dk-card') && !document.querySelector('#d-strip')));
  await shot('01-board');

  // Ideas in the bottom bar, Rules, Ship and Pages under its More (navigation step 3), then one more screen behind each.
  const more = { ideas: '#sheet [data-id-open]', rules: '#sheet .rl-tab[data-rl-do="suggested"]', ship: '#sheet [data-goto]', pages: '#sheet button' };
  for (const k of ['ideas', 'rules', 'ship', 'pages']) {
    if (k === 'ideas') await click('#bnav [data-pnav="ideas"]', 1200);
    else { await click('#bnav [data-pnav="more"]', 800); await click(`#pn-more [data-more="${k}"]`, 1200); }
    await barOk(k);
    await shot(`02-${k}`);
    const before = await p.evaluate(() => document.querySelector('#sheet')?.innerText.slice(0, 400));
    const opened = await click(more[k], 1500);
    const after = await p.evaluate(() => document.querySelector('#sheet')?.innerText.slice(0, 400) + '|' + (document.querySelector('#pbar')?.innerText || ''));
    check(`more_behind_${k}_${scheme}`, opened && after !== before, after.slice(0, 120));
    await barOk(`${k}_more`);
    await shot(`03-${k}-more`);
    await p.evaluate(() => window.ravenryBack && window.ravenryBack());
    await sleep(500);
  }
  await click('#bnav [data-pnav="desk"]', 600);
  await click('#dk [data-dk-all]', 1000); // the projects' list: the Desk's All N (docs/NAVIGATION.md)

  // A project from All N: its page on the Desk (never the old project view); a session's Live screen.
  await click('#pchips .pchip[data-id="paper-boat"]', 1500);
  check(`project_page_${scheme}`, await until(() => p.evaluate(() => location.hash === '#/desk/project/paper-boat' && !!document.querySelector('#dk .pp[data-pp="paper-boat"]') && !document.querySelector('#d-strip')), 4000));
  await barOk('project_page');
  await shot('04-project');
  const boatSf = await p.evaluate(() => ((window.ravenryDemo?.state().projects || []).find((x) => x.id === 'paper-boat') || {}).primary || '');
  await p.evaluate((sf) => { location.hash = '#/desk/live/' + encodeURIComponent('paper-boat/' + sf); }, boatSf);
  const live = await until(() => p.evaluate(() => { const l = document.querySelector('#dk-ls'); return l && !l.hidden && (document.querySelector('#dk-ls-body')?.innerText || '').trim().length > 40; }), 4000);
  check(`live_screen_${scheme}`, live);
  await barOk('live_screen');
  await shot('04b-live');
  await p.evaluate(() => window.ravenryBack && window.ravenryBack());
  await sleep(400);
  await p.evaluate(() => { location.hash = '#/desk'; });
  await sleep(600);

  // The question arrives a few seconds in, and is answered in its card on the Desk.
  const arrived = await until(() => p.evaluate(() => (window.ravenryDemo?.asked() || false) && !!document.querySelector('#dk [data-dk="choice"]')), 12000);
  check(`question_arrives_${scheme}`, arrived);
  const askCp = await p.evaluate(() => window.ravenryDemo?.sample?.ask || null);
  const card = await until(() => p.evaluate((id) => [...document.querySelectorAll(`#dk [data-dk="choice"][data-dk-cp="${id}"]`)].map((b) => b.textContent.replace(/\s+/g, ' ').trim()).join('|'), askCp), 4000);
  check(`question_card_${scheme}`, /Ship it/.test(card || '') && /Not yet/.test(card || ''), card);
  await p.evaluate((id) => document.querySelector(`#dk [data-dk="choice"][data-dk-cp="${id}"]`)?.scrollIntoView({ block: 'center' }), askCp);
  await sleep(300);
  await shot('05-question');
  await click(`#dk [data-dk="choice"][data-dk-cp="${askCp}"][data-k="0"]`, 1500);
  check(`question_card_closes_${scheme}`, await until(() => p.evaluate((id) => !document.querySelector(`#dk [data-dk="choice"][data-dk-cp="${id}"]`), askCp), 4000));
  await shot('06-question-answered');

  // The command: Run (no fingerprint in a browser), running, then done: its Live screen says it was published.
  const runCp = await p.evaluate(() => window.ravenryDemo?.sample?.approve || null);
  await p.evaluate((id) => document.querySelector(`#dk [data-dk="approve"][data-dk-cp="${id}"]`)?.scrollIntoView({ block: 'center' }), runCp);
  await sleep(300);
  await shot('07-approval');
  check(`approval_card_${scheme}`, await click(`#dk [data-dk="approve"][data-dk-cp="${runCp}"]`, 600));
  const runSf = await p.evaluate((id) => ((window.ravenryDemo?.sample?.open?.state?.checkpoints || []).find((c) => c.id === id) || {}).surfaceId || '', runCp);
  await sleep(4000);
  await p.evaluate((sf) => { location.hash = '#/desk/live/' + encodeURIComponent('recipe-box/' + sf); }, runSf);
  const ran = await until(() => p.evaluate((id) => !document.querySelector(`#dk [data-dk="approve"][data-dk-cp="${id}"]`) && /Published recipe-box 2\.3\.0/.test(document.querySelector('#dk-ls-body')?.innerText || ''), runCp), 12000);
  check(`approval_runs_then_done_${scheme}`, ran);
  await shot('08-approval-ran');
  await p.evaluate(() => { location.hash = '#/desk'; });
  await sleep(800);

  // The pick, on the app's own screen.
  const pickCp = await p.evaluate(() => window.ravenryDemo?.sample?.pick || null);
  // Looked at on the Desk above and left: folded under "Seen, still waiting" (kept for the visit, as on a paired
  // phone); its call alone (a tap on its alert, or the walk) has Compare.
  check(`pick_seen_folds_${scheme}`, await p.evaluate((id) => !!document.querySelector('#dk-seen') && !!document.querySelector(`#dk .dk-card.dk-fold[data-dk-card="cp:${id}"]`) && !document.querySelector(`#dk [data-dk="compare"][data-dk-cp="${id}"]`), pickCp));
  await p.evaluate((id) => { location.hash = '#/desk/cp:' + id; }, pickCp);
  await until(() => p.evaluate((id) => !!document.querySelector(`#dk [data-dk="compare"][data-dk-cp="${id}"]`), pickCp), 4000);
  await click(`#dk [data-dk="compare"][data-dk-cp="${pickCp}"]`, 1500);
  await until(() => p.evaluate(() => location.pathname.startsWith('/phone/') && [...document.querySelectorAll('.ptrack img')].every((i) => i.complete && i.naturalWidth > 0) && document.querySelectorAll('.ptrack img').length === 3), 8000);
  await barOk('pick');
  await shot('09-pick');
  await keepMisses();
  await p.evaluate(() => { const t = document.querySelector('.ptrack'); t.scrollLeft = t.clientWidth; });
  await sleep(700);
  check(`pick_on_b_${scheme}`, /B, 2 of 3/.test(await p.evaluate(() => document.body.innerText)));
  // Circle a part of B: the viewer, one finger around the boat, a note.
  await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /Circle a part/.test(x.textContent)); b && b.click(); });
  await sleep(900);
  await barOk('pick_viewer');
  const st = await p.evaluate(() => { const r = document.querySelector('.pzv-stage')?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; });
  if (st) {
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const ring = Array.from({ length: 13 }, (_, i) => [st.x + Math.cos(i / 12 * Math.PI * 2) * 60, st.y + Math.sin(i / 12 * Math.PI * 2) * 40]);
    await touch('touchStart', [ring[0]]);
    for (const pt of ring.slice(1)) await touch('touchMove', [pt]);
    await touch('touchEnd', []);
    await sleep(700);
  }
  const noted = await p.$('.pzv-nf textarea');
  if (noted) await p.fill('.pzv-nf textarea', 'This, but less spray.');
  await shot('10-pick-circled');
  const sendB = await p.evaluate(() => { const b = [...document.querySelectorAll('.pzv button.pri')].find((x) => /Send B/.test(x.textContent)); if (!b) return null; const t = b.textContent; b.click(); return t; });
  check(`pick_b_with_circle_sent_${scheme}`, sendB && /Send B/.test(sendB), String(sendB));
  await until(() => p.evaluate(() => location.pathname === '/' && !!document.querySelector('#bnav')), 6000);
  await sleep(1200);
  check(`pick_card_closes_${scheme}`, await p.evaluate(() => !document.querySelector('#dk [data-dk="compare"]') && !(window.ravenryDemo?.openCheckpoints() || []).length));
  await shot('11-after-answers');

  // The settings (This phone, under More in the bottom bar since navigation step 3): a sample Mac, Leave the demo.
  await click('#bnav [data-pnav="more"]', 600);
  await click('#pn-more [data-act="pn-app"]', 1500);
  await until(() => p.evaluate(() => location.hash === '#/settings' && /Leave the demo/.test(document.body.innerText)), 5000);
  check(`settings_say_demo_${scheme}`, await p.evaluate(() => /A sample Mac, for the demo/.test(document.body.innerText) && !/Sign out|Paired as/.test(document.body.innerText)));
  await barOk('settings');
  await shot('12-settings');
  await keepMisses();

  // Pair your Mac leaves the demo, and nothing of the visit stays.
  await p.evaluate(() => document.querySelector('.rv-demo button').click());
  const left = await until(() => p.evaluate(() => location.pathname === '/phone/left-demo'), 5000);
  const kept = await p.evaluate(() => Object.keys(sessionStorage).concat(Object.keys(localStorage)));
  check(`pair_your_mac_leaves_${scheme}`, left);
  check(`nothing_kept_${scheme}`, kept.length === 0, kept.join(','));

  // A second visit: the command refused this time.
  await p.goto(BASE + '/');
  await until(() => p.evaluate(() => document.querySelectorAll('#dk .dk-card').length >= 1), 10000);
  const runCp2 = await p.evaluate(() => window.ravenryDemo?.sample?.approve || null);
  check(`second_visit_fresh_${scheme}`, await p.evaluate((id) => !!document.querySelector(`#dk [data-dk="deny"][data-dk-cp="${id}"]`) && Object.keys(window.ravenryDemo.visit.answers).length === 0, runCp2));
  await click(`#dk [data-dk="deny"][data-dk-cp="${runCp2}"]`, 800);
  // The board asks why (optional) or refuses at once: either way the card closes, and nothing ran.
  await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Refuse$/.test(x.textContent.trim()) && x.offsetParent); b && b.click(); });
  check(`approval_refused_${scheme}`, await until(() => p.evaluate((id) => !document.querySelector(`#dk [data-dk="deny"][data-dk-cp="${id}"]`) && !(window.ravenryDemo?.visit?.answers?.[id]?.reply?.approve), runCp2), 5000));
  await keepMisses();
  await ctx.close();
}

try {
  await visit('dark');
  await visit('light');
  check('no_other_origin', offsite.length === 0, offsite.slice(0, 5).join(', '));
  check('recording_answers_every_request', misses.length === 0, misses.join(', '));
  // What the server was asked for: the app's own files and the recording's pictures only.
  const files = JSON.parse(fs.readFileSync(path.join(APP, 'dist', 'demo', 'files.json'), 'utf8'));
  const asked = fs.readFileSync(LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const odd = asked.filter((r) => {
    const u = new URL(r.url, 'http://x');
    const p = u.pathname.replace(/^\/phone\/hub\//, '/');
    if (p === '/phone/left-demo' || r.method !== 'GET') return r.method !== 'GET';
    if (p.startsWith('/api/')) { u.searchParams.delete('v'); return !files[p + (u.searchParams.toString() ? '?' + u.searchParams : '')]; }
    return false;
  });
  check('server_asked_for_files_only', odd.length === 0, odd.map((r) => r.url).slice(0, 8).join(', '));
  console.log(`${asked.length} requests, all to the app's own files`);
} finally {
  await browser.close();
  srv.kill();
}
const bad = results.filter((r) => !r.ok);
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
console.log(`\n${results.length - bad.length}/${results.length} passed; pictures in ${OUT}`);
process.exit(bad.length ? 1 : 0);
