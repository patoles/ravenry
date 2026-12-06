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
import { talkStandIn, TALK_SAYS, TALK_SCRIPT } from '../../macos/scripts/talk-fixture.mjs';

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
  // Talk's lead (the Mac's scripted stand-in), its piece of work marked in chord-lab, for Ideas' From Talk.
  const TK = talkStandIn(T);
  fs.writeFileSync(path.join(TK.dir, 'script.json'), JSON.stringify(TALK_SCRIPT.map((x) => ({ ...x, marks: x.marks.map((m) => (m.project ? { ...m, project: 'chord-lab' } : m)) }))));
  B = await startWorkerBoard({ T, bin: BIN, phoneStandin: standin, env: { FAKE_STREAM_SLOW_MS: '90000', ...TK.env } });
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
  // Ideas (docs/NAVIGATION.md step 4, A-ideas-phone.png): the bottom bar's spot; From Talk (what Talk found, each with
  // its reply), Your ideas (the Idea, Talk, Work strip; Talk it through, Make it work), Became work; a card opens the idea.
  const post = async (pth, body) => { const r = await B.post(pth, body); return { status: r.status, j: r.body || {} }; };
  const talkNow = async () => ((await (await fetch(`${B.base}/api/talk`)).json()).talk) || {};
  for (const [i, kind] of [[1, 'work'], [2, 'open']]) {
    await until(async () => ((await talkNow()).talk || {}).replying ? null : true, 30000);
    if (!((await talkNow()).items || []).some((x) => x.kind === kind)) await post('/api/talk/say', { text: TALK_SAYS[i] });
    await until(async () => (((await talkNow()).items || []).some((x) => x.kind === kind) ? true : null), 30000);
  }
  const items = (await talkNow()).items || [];
  const work = items.find((x) => x.kind === 'work'), open = items.find((x) => x.kind === 'open');
  check('ideas_talk_found_work_and_open', !!work && !!open, JSON.stringify(items.map((x) => x.kind)));
  const a1 = await post('/api/ideas/add', { name: 'Chord names over the neck', pitch: 'Each chord named as it is strummed.', project: 'chord-lab' });
  const a2 = await post('/api/ideas/add', { name: 'A practice streak', pitch: '' });
  const ideaA = a1.j.id, ideaB = a2.j.id;
  await p.tap('#bnav [data-pnav="ideas"]');
  const iv = await until(() => p.evaluate(() => (document.querySelectorAll('.id-view .id-talk').length >= 2 && document.querySelectorAll('.id-view .id-idea').length >= 2 ? location.hash : null)), 15000);
  const ib = await bar();
  check('ideas_spot_opens_ideas', iv === '#/ideas' && ib.lit === 'ideas' && ib.top.includes(T_('ideas.title')), JSON.stringify({ iv, ib }));
  const badge = await p.evaluate(() => (document.querySelector('#bnav [data-pnav="ideas"] .pn-badge') || {}).textContent || '');
  check('ideas_badge_from_talk', badge === '2', badge);
  const shape = await p.evaluate(() => ({ tags: [...document.querySelectorAll('.id-talk .id-tag')].map((e) => e.textContent), from: [...document.querySelectorAll('.id-talk .id-from')].map((e) => e.textContent), strip: [...document.querySelectorAll('.id-idea .id-strip')].length, heads: [...document.querySelectorAll('.id-h')].map((e) => e.textContent) }));
  check('ideas_from_talk_and_your_ideas', shape.tags.includes(T_('ideas.newWork')) && shape.tags.includes(T_('ideas.stillOpen')) && shape.from.every((x) => x.startsWith('From Talk: ')) && shape.strip >= 2
    && shape.heads.some((h) => h.startsWith(T_('ideas.fromTalk'))) && shape.heads.some((h) => h.startsWith(T_('ideas.yourIdeas'))), JSON.stringify(shape));
  check('ideas_nothing_sideways_412', await W());
  await p.screenshot({ path: path.join(OUT, 'nav-ideas-412.png'), fullPage: true });
  // The reply link: Talk, at that reply.
  await p.tap(`.id-talk[data-id-item="${work.id}"] .id-from`);
  check('ideas_reply_opens_talk', !!(await until(() => p.evaluate(() => (location.hash === '#/desk/talk' && !document.querySelector('#dk-tk').hidden ? true : null)), 6000)));
  await p.tap('#bnav [data-pnav="ideas"]');
  await until(() => p.evaluate(() => (document.querySelector('.id-view .id-idea') ? true : null)), 6000);
  // Talk it through, an idea: Talk's box holds its words; the idea counted as talked through.
  await p.tap(`.id-idea[data-id-open="${ideaA}"] [data-id-act="talk-idea"]`);
  const box = await until(() => p.evaluate(() => { const i = document.querySelector('#tk-in'); return i && !document.querySelector('#dk-tk').hidden && i.value.includes('Chord names over the neck') ? i.value : null; }), 6000);
  const ideasNow = async () => (await (await fetch(`${B.base}/api/ideas`)).json()).ideas || [];
  check('ideas_talk_through_idea', !!box && (await until(async () => ((await ideasNow()).find((x) => x.id === ideaA) || {}).talks >= 1, 5000)), box);
  await p.evaluate(() => { const i = document.querySelector('#tk-in'); if (i) i.value = ''; });
  await p.tap('#bnav [data-pnav="ideas"]');
  await until(() => p.evaluate(() => (document.querySelector('.id-view .id-talk') ? true : null)), 6000);
  // Park, the open question: gone from From Talk, kept in Talk's record.
  await p.tap(`.id-talk[data-id-item="${open.id}"] [data-id-act="park"]`);
  check('ideas_park', !!(await until(async () => ((await talkNow()).items || []).some((x) => x.id === open.id && x.parked) && (await p.evaluate((id) => !document.querySelector(`.id-talk[data-id-item="${id}"]`), open.id)), 8000)));
  // A card opens the idea's own view (its thread, its mockups, its stage), Back to Ideas.
  await p.tap(`.id-idea[data-id-open="${ideaB}"] .id-ttl`);
  const one = await until(() => p.evaluate(() => { const n = document.querySelector('#i-panel #i-name'); return n && n.value ? { name: n.value, back: !!document.querySelector('#pbar [data-act="pn-back"]'), hash: location.hash } : null; }), 6000);
  check('ideas_card_opens_the_idea', !!one && one.name === 'A practice streak' && one.back, JSON.stringify(one));
  await p.screenshot({ path: path.join(OUT, 'nav-idea-412.png') });
  await p.tap('#pbar [data-act="pn-back"]');
  check('ideas_back_from_the_idea', !!(await until(() => p.evaluate(() => (document.querySelector('.id-view .id-idea') && !document.querySelector('#i-panel') ? true : null)), 6000)));
  // Make it work, an idea in chord-lab: a piece of work there; Became work.
  await p.tap(`.id-idea[data-id-open="${ideaA}"] [data-id-act="make-idea"]`);
  const bw = await until(() => p.evaluate(() => [...document.querySelectorAll('.id-bw')].map((e) => e.getAttribute('aria-label')).find((x) => /Chord names over the neck/.test(x)) || null), 20000);
  check('ideas_make_it_work_became_work', !!bw && !!((await ideasNow()).find((x) => x.id === ideaA) || {}).became, bw);
  // New idea from the bar's +: added, in Your ideas.
  await p.tap('#pbar [data-id-act="new"]');
  await until(() => p.evaluate(() => (document.querySelector('#id-name') ? true : null)), 4000);
  await p.fill('#id-name', 'Left-handed mode');
  await p.tap('[data-id-act="add"]');
  check('ideas_new_idea', !!(await until(() => p.evaluate(() => ([...document.querySelectorAll('.id-idea .id-ttl')].some((e) => e.textContent === 'Left-handed mode') ? true : null)), 8000)));
  await p.screenshot({ path: path.join(OUT, 'nav-ideas-after-412.png'), fullPage: true });
  // Rules with the decisions (docs/NAVIGATION.md step 5, A-rules-phone.png): More's Rules; the tabs; a decision's Undo
  // takes it back through the ledger, crossed out in place with Bring it back; a rule's Edit; the bar's + adds one.
  await post('/api/rules/add', { text: 'Tune before every take.' });
  await post('/api/decisions/add', { quote: 'The capo stays on the third fret.', project: 'chord-lab' });
  const ledgerNow = async () => (await (await fetch(`${B.base}/api/decisions?all=1`)).json()).decisions || [];
  await p.tap('#bnav [data-pnav="more"]');
  await until(() => p.evaluate(() => (document.querySelector('#pn-more [data-more="rules"]') ? true : null)), 5000);
  await p.tap('#pn-more [data-more="rules"]');
  const rl = await until(() => p.evaluate(() => { const rows = [...document.querySelectorAll('.rl-view .rl-row')]; return rows.some((r) => /Tune before every take/.test(r.innerText)) && rows.some((r) => /capo stays/.test(r.innerText)) ? { tabs: [...document.querySelectorAll('.rl-tab')].map((t) => t.dataset.rlDo), hash: location.hash } : null; }), 10000);
  const rb = await bar();
  check('rules_opens_from_more', !!rl && rl.hash === '#/rules' && JSON.stringify(rl.tabs) === '["all","rules","decisions","suggested","replaced"]' && rb.lit === 'more' && rb.back, JSON.stringify({ rl, rb }));
  check('rules_nothing_sideways_412', await W());
  await p.screenshot({ path: path.join(OUT, 'nav-rules-desk-412.png'), fullPage: true });
  // Every kind on one picture: a decision replaced by a newer one (the ledger's own), and two suggestions in the hub's
  // own shape (this board's sessions and memory hold none: its projects live in the repository's .tmp).
  const tuneOld = await post('/api/decisions/add', { quote: 'Tuning is standard, E to E.', project: 'chord-lab' });
  await post('/api/decisions/add', { quote: 'Tuning is drop D for the riff songs.', project: 'chord-lab', overrides: [tuneOld.j.decision.id] });
  const sugg = [
    { kind: 'suggested', tab: 'suggested', from: 'repeat', id: 'pic-repeat', text: 'You said 4 times: "test the installed app before handing over"', rule: 'Test the installed app before handing over', projects: [], scopeName: 'chord-lab', meta: ['in 3 sessions, last on 5 Dec'], button: 'Add rule', action: 'add', preview: { next: 'Test the installed app before handing over.' } },
    { kind: 'suggested', tab: 'suggested', from: 'memory', id: 'pic-memory', text: 'Name each take after its song', rule: 'Name each take after its song', projects: [], scopeName: 'chord-lab', meta: ['Only in chord-lab memory, so a session in any other project never sees it.'], localLabel: 'chord-lab only' },
  ];
  // The hub's own answer (read on this Mac, as the phone's proxy would hand it on), the two suggestions put first.
  await p.route('**/api/rules/page', async (route) => { const j = await (await fetch(`${B.base}/api/rules/page`)).json(); j.page.rows = [...sugg, ...j.page.rows]; await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(j) }); });
  await p.tap('#pbar [data-act="pn-back"]');
  await until(() => p.evaluate(() => (document.querySelector('#pn-more [data-more="rules"]') ? true : null)), 5000);
  await p.tap('#pn-more [data-more="rules"]');
  const kinds = await until(() => p.evaluate(() => { const k = new Set([...document.querySelectorAll('.rl-view .rl-row')].map((r) => ['rule', 'decision', 'suggested', 'replaced'].find((x) => r.classList.contains(x)))); return ['rule', 'decision', 'suggested', 'replaced'].every((x) => k.has(x)) ? [...k] : null; }), 8000);
  check('rules_every_kind_drawn', !!kinds, JSON.stringify(kinds));
  await p.screenshot({ path: path.join(OUT, 'nav-rules-every-kind-412.png'), fullPage: true });
  await p.unroute('**/api/rules/page');
  await p.tap('#pbar [data-act="pn-back"]');
  await until(() => p.evaluate(() => (document.querySelector('#pn-more [data-more="rules"]') ? true : null)), 5000);
  await p.tap('#pn-more [data-more="rules"]');
  await until(() => p.evaluate(() => (document.querySelector('.rl-view .rl-row') && !document.querySelector('[data-rl-row="pic-memory"]') ? true : null)), 8000);
  await p.tap('.rl-tab[data-rl-do="decisions"]');
  const decOnly = await until(() => p.evaluate(() => { const rows = [...document.querySelectorAll('.rl-view .rl-row')]; return rows.length && rows.every((r) => r.classList.contains('decision')) ? rows.length : null; }), 5000);
  check('rules_decisions_tab', !!decOnly, decOnly);
  const decRow = '.rl-row.decision:has-text("capo stays")';
  await p.locator(decRow).locator('[data-rl="undo"]').tap();
  const gone = await until(async () => (!(await ledgerNow()).some((d) => /capo stays/.test(d.quote)) && (await p.evaluate(() => [...document.querySelectorAll('.rl-row.gone')].some((r) => /capo stays/.test(r.innerText) && r.querySelector('[data-rl="bring"]')))) ? true : null), 8000);
  check('rules_undo_takes_it_back', !!gone);
  await p.screenshot({ path: path.join(OUT, 'nav-rules-taken-back-412.png') });
  await p.locator('.rl-row.gone [data-rl="bring"]').first().tap();
  check('rules_bring_it_back', !!(await until(async () => ((await ledgerNow()).some((d) => /capo stays/.test(d.quote)) ? true : null), 8000)));
  await p.tap('.rl-tab[data-rl-do="rules"]');
  await p.locator('.rl-row.rule:has-text("Tune before every take")').locator('[data-rl="edit"]').tap();
  await until(() => p.evaluate(() => (document.querySelector('#rl-edit') ? true : null)), 4000);
  await p.fill('#rl-edit', 'Tune before every take, every time.');
  await p.tap('[data-rl="edit-save"]');
  check('rules_edit_a_rule', !!(await until(() => p.evaluate(() => ([...document.querySelectorAll('.rl-row.rule .rl-tx')].some((e) => e.textContent === 'Tune before every take, every time.') ? true : null)), 8000)),
    await p.evaluate(() => JSON.stringify({ rows: [...document.querySelectorAll('.rl-row .rl-tx')].map((e) => e.textContent), edit: !!document.querySelector('#rl-edit'), toast: (document.querySelector('.nt-toast, .toast, [role="status"]') || {}).innerText || '' })));
  await p.tap('#pbar [data-rl="add"]');
  await until(() => p.evaluate(() => (document.querySelector('#rl-add') ? true : null)), 4000);
  await p.fill('#rl-add', 'Record the open strings first.');
  await p.tap('[data-rl="add-save"]');
  check('rules_add_a_rule', !!(await until(() => p.evaluate(() => ([...document.querySelectorAll('.rl-row.rule .rl-tx')].some((e) => e.textContent === 'Record the open strings first.') ? true : null)), 8000)));
  await p.tap('#pbar [data-act="pn-back"]');
  check('rules_back_to_more', !!(await until(() => p.evaluate(() => (location.hash === '#/more' ? true : null)), 5000)));
  await p.tap('#bnav [data-pnav="desk"]');
  await until(async () => { const b = await bar(); return b.hash === '#/desk' ? b : null; }, 5000);
  // Back on chord-lab's page, as the 360 part below starts from it.
  await until(() => p.evaluate(() => (document.querySelector('#dk .dk-pj[data-dk-key="chord-lab"]') ? true : null)), 8000);
  await p.tap('#dk .dk-pj[data-dk-key="chord-lab"]');
  await until(() => p.evaluate(() => (document.querySelector('#dk .pp[data-pp="chord-lab"]') ? true : null)), 8000);
  // 360: the Desk and More, nothing sideways.
  await p.setViewportSize({ width: 360, height: 800 });
  await p.tap('#pbar [data-act="pn-back"]');
  await sleep(600);
  check('desk_nothing_sideways_360', await W());
  await p.screenshot({ path: path.join(OUT, 'nav-desk-360.png') });
  // The route check (docs/NAVIGATION.md step 6, "Routes kept" and "Routes from the Desk"): every address and every spot
  // lands on the board's own pages, the bottom bar there, never a retired page (Plans, Objectives).
  const where = () => p.evaluate(() => {
    const vis = (sel) => { const e = document.querySelector(sel); return !!(e && !e.hidden && e.getClientRects().length); };
    return {
      hash: location.hash, bar: vis('#bnav'), top: (document.querySelector('#pbar') || {}).innerText || '',
      desk: vis('#dk .dk-pjs'), pp: vis('#dk .pp[data-pp]'), talk: vis('#dk-tk'), ideas: vis('.id-view'), rules: vis('.rl-view'), more: vis('#pn-more'),
      pages: vis('#pn-pages'), projects: !document.querySelector('#mc').classList.contains('not-projects'),
      pid: (document.querySelector('#dk .pp[data-pp]') || {}).dataset?.pp || '', chat: vis('#dk-chat'), chatKey: '',
      // The old project view (its strip: Context, Hand off now, Show on Mac): never on the phone.
      old: vis('#d-strip') || vis('#d-headbox'), alln: vis('#pchips .pchip'),
      retired: /(^|\n)(Objectives|Plan)(\n|$)/.test((document.querySelector('#pbar') || {}).innerText || '') || [...document.querySelectorAll('[data-view="objectives"], [data-view="plans"]')].some((e) => e.getClientRects().length),
    };
  });
  const routes = [
    ['route_hash_plan_project', '#/plan/chord-lab', (s) => s.hash === '#/desk/project/chord-lab' && s.pp],
    ['route_hash_plans', '#/plans', (s) => s.hash === '#/desk' && s.desk],
    ['route_hash_objectives', '#/objectives', (s) => s.hash === '#/desk' && s.desk],
    ['route_hash_projects', '#/projects', (s) => s.hash === '#/projects' && s.projects],
    ['route_hash_desk', '#/desk', (s) => s.desk],
    ['route_hash_talk', '#/desk/talk', (s) => s.talk],
    ['route_hash_project', '#/desk/project/chord-lab', (s) => s.pp],
    ['route_hash_ideas', '#/ideas', (s) => s.ideas],
    ['route_hash_more', '#/more', (s) => s.more],
    ['route_hash_rules', '#/rules', (s) => s.rules],
    ['route_hash_ship', '#/ship', (s) => s.hash === '#/ship'],
    ['route_hash_pages', '#/pages', (s) => s.pages],
  ];
  for (const [name, hash, want] of routes) {
    await p.evaluate((h) => { location.hash = h; }, hash);
    const s = await until(async () => { const x = await where(); return want(x) ? x : null; }, 6000) || await where();
    check(name, want(s) && s.bar && !s.retired, JSON.stringify(s));
  }
  // Pages lists no Objectives any more.
  await p.evaluate(() => { location.hash = '#/pages'; });
  await until(() => p.evaluate(() => (document.querySelector('#pn-pages') ? true : null)), 4000);
  check('route_pages_no_objectives', await p.evaluate(() => !/Objectives/.test((document.querySelector('#pn-pages') || {}).innerText || '')));
  // Opened cold on a retired address: its project's page.
  await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/plan/chord-lab`);
  const cold = await until(async () => { const x = await where(); return x.pp ? x : null; }, 15000) || await where();
  check('route_cold_plan_project', cold.pp && cold.hash === '#/desk/project/chord-lab' && cold.bar && !cold.retired, JSON.stringify(cold));
  await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/objectives`);
  const cold2 = await until(async () => { const x = await where(); return x.desk ? x : null; }, 15000) || await where();
  check('route_cold_objectives', cold2.desk && cold2.hash === '#/desk' && !cold2.retired, JSON.stringify(cold2));

  // Ways into a project on the phone (docs/NAVIGATION.md): every hash form a board up to 0.1.78 wrote or linked, cold
  // and while open, each select() path, All N, the session panel. Never the old project view.
  const st0 = await B.state();
  const cl = st0.projects.find((x) => x.id === 'chord-lab');
  const ses = (cl && cl.sessions.find((x) => x.sessionId)) || (cl && cl.sessions[0]) || null;
  const sesKey = ses ? (ses.sessionId || ses.surfaceId) : 'none';
  const ppOn = (pid) => (s) => s.pp && s.pid === pid && s.hash === `#/desk/project/${pid}` && !s.old && s.bar;
  const colds = [
    // 0.1.78's own last page, as an updated app restores it: Projects stored as the last view, #<project> the last pick.
    ['route_cold_upgraded_0178_bare_project', '#chord-lab', { view: 'projects', pick: 'chord-lab' }, ppOn('chord-lab')],
    ['route_cold_bare_project', '#song-book', null, ppOn('song-book')],
    // An alert's link to a session: its chat over its project's page (Back: the page).
    ['route_cold_alert_session_link', `#chord-lab/${encodeURIComponent(sesKey)}`, null, (s) => s.chat && s.hash === '#/desk/project/chord-lab' && !s.old && s.bar],
    ['route_cold_projects_slash_project', '#/projects/chord-lab', null, ppOn('chord-lab')],
    ['route_cold_query_p', '', { p: 'chord-lab' }, ppOn('chord-lab')],
    ['route_cold_stored_projects_is_the_desk', '', { view: 'projects' }, (s) => s.desk && !s.old && !s.alln],
    ['route_cold_all_n', '#/projects', null, (s) => s.alln && !s.old && !s.pp && s.hash === '#/projects'],
  ];
  for (const [name, hash, was, want] of colds) {
    await p.evaluate((w) => {
      localStorage.removeItem('mc.view'); localStorage.removeItem('mc.pick');
      if (w && w.view) localStorage.setItem('mc.view', JSON.stringify(w.view));
      if (w && w.pick) localStorage.setItem('mc.pick', JSON.stringify({ id: w.pick, at: Date.now() - 60000 }));
    }, was);
    // Signed in already (the key's sign-in answers with the board's own address, without the rest of the query).
    await p.goto(`${PH}/${was && was.p ? `?p=${was.p}` : ''}${hash}`);
    const s = await until(async () => { const x = await where(); return want(x) ? x : null; }, 15000) || await where();
    check(name, want(s), JSON.stringify(s));
  }
  // The same forms while the board is open (hashchange).
  await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
  await until(async () => { const x = await where(); return x.desk ? x : null; }, 15000);
  for (const [name, hash, want] of [
    ['route_hash_bare_project', '#song-book', ppOn('song-book')],
    ['route_hash_alert_session_link', `#chord-lab/${encodeURIComponent(sesKey)}`, (s) => s.chat && s.hash === '#/desk/project/chord-lab' && !s.old],
    ['route_hash_projects_slash_project', '#/projects/map-sketch', ppOn('map-sketch')],
  ]) {
    await p.evaluate(() => { location.hash = '#/desk'; });
    await until(async () => { const x = await where(); return x.desk ? x : null; }, 6000);
    await p.evaluate((h) => { location.hash = h; }, hash);
    const s = await until(async () => { const x = await where(); return want(x) ? x : null; }, 8000) || await where();
    check(name, want(s), JSON.stringify(s));
  }
  // select(): All N's chip, its idle sheet's row, Search's project.
  const viaTap = async (name, start, taps, pid) => {
    await p.evaluate((h) => { location.hash = h; }, start);
    for (const t of taps) {
      if (typeof t === 'function') { await t(); continue; }
      await until(() => p.evaluate((sel) => (document.querySelector(sel) ? true : null), t), 8000);
      await p.tap(t);
    }
    const s = await until(async () => { const x = await where(); return ppOn(pid)(x) ? x : null; }, 8000) || await where();
    check(name, ppOn(pid)(s), JSON.stringify(s));
  };
  await viaTap('select_all_n_chip', '#/projects', ['#pchips .pchip[data-id="chord-lab"]'], 'chord-lab');
  await viaTap('select_all_n_idle_sheet_row', '#/projects', ['#pchips [data-idle-open]', '#idle-sheet .row[data-id="tide-tables"]'], 'tide-tables');
  await viaTap('select_search_result', '#/search', [async () => { await until(() => p.evaluate(() => (document.querySelector('#pn-q') ? true : null)), 6000); await p.fill('#pn-q', 'bike'); }, '[data-pn-project="bike-shop"]'], 'bike-shop');
  // All N: the projects' list alone, no project marked as chosen, its Back the Desk.
  await p.evaluate(() => { location.hash = '#/projects'; });
  const an = await until(async () => { const x = await where(); return x.alln ? x : null; }, 6000) || await where();
  const anOn = await p.evaluate(() => document.querySelectorAll('#pchips .pchip.on:not([data-idle-open])').length);
  check('all_n_lists_projects_only', an.alln && !an.old && !an.pp && anOn === 0, JSON.stringify({ ...an, anOn }));
  await p.screenshot({ path: path.join(OUT, 'nav-all-n.png') });

  // The project page carries what the old view gave: New session with the assistant switch, the brief whole, and each
  // session's sheet (context, memory, hand-off, Show on Mac, Live screen, chat).
  await p.evaluate(() => { location.hash = '#/desk/project/chord-lab'; });
  await until(() => p.evaluate(() => (document.querySelector('#dk .pp[data-pp="chord-lab"] .pp-tools') ? true : null)), 8000);
  const tools = await p.evaluate(() => ({ ns: !!document.querySelector('#dk .pp-tools [data-act="ps-new"]'), segs: document.querySelectorAll('#dk .pp-pas .pas-sw .seg').length, brief: !!document.querySelector('#dk .pp-brief [data-dk="pp-brief"]'), more: document.querySelectorAll('#dk .pp-ses [data-dk="pp-ses-more"]').length }));
  check('pp_new_session_and_assistant_switch', tools.ns && tools.segs >= 1, JSON.stringify(tools));
  await p.tap('#dk .pp-brief [data-dk="pp-brief"]');
  const br = await until(() => p.evaluate(() => { const c = document.querySelector('#dk .pp-brief.open .pp-brief-md'); return c && /Detect chords/.test(c.innerText) ? { text: c.innerText.slice(0, 80), hash: location.hash } : null; }), 8000);
  check('pp_brief_opens_whole_in_place', !!br && br.hash === '#/desk/project/chord-lab', JSON.stringify(br));
  await p.tap('#dk .pp-brief [data-dk="pp-brief"]');
  check('pp_brief_folds_again', !!(await until(() => p.evaluate(() => (document.querySelector('#dk .pp-brief:not(.open) p') ? true : null)), 5000)));
  if (tools.more) {
    await p.tap('#dk .pp-ses [data-dk="pp-ses-more"]');
    const sh = await until(() => p.evaluate(() => {
      const s = document.querySelector('.pp-ss');
      if (!s) return null;
      const txt = s.innerText;
      return { ctx: /Context/.test(txt), mem: /Memory/.test(txt), live: !!s.querySelector('[data-dk="pp-ss-live"]'), chat: !!s.querySelector('[data-dk="chat"]'), handoff: !!s.querySelector('[data-act="handoff"][data-pid="chord-lab"], [data-act="handoff-start"][data-pid="chord-lab"]'), open: !!s.querySelector('[data-act="open"][data-pid="chord-lab"]'), text: txt.replace(/\s+/g, ' ').slice(0, 300) };
    }), 6000);
    check('pp_session_sheet_has_the_old_views_controls', !!sh && sh.ctx && sh.live && sh.chat, JSON.stringify(sh));
    await p.screenshot({ path: path.join(OUT, 'nav-pp-session-sheet.png') });
    await p.tap('.pp-ss .bs-done');
    check('pp_session_sheet_closes', !!(await until(() => p.evaluate(() => (document.querySelector('.pp-ss') ? null : true)), 5000)));
  } else check('pp_session_sheet_has_the_old_views_controls', false, 'no session row with its "..." on chord-lab');
  // An idle page: Talk about it; a project with no brief: Draft it in Talk. Each opens Talk with the project named.
  const talks = [];
  for (const id of ['map-sketch', 'song-book', 'bike-shop', 'tide-tables']) {
    await p.goto(`${PH}/#/desk/project/${id}`);
    await until(() => p.evaluate((x) => (document.querySelector(`#dk .pp[data-pp="${x}"]`) ? true : null), id), 10000);
    for (const kind of ['brief', 'about']) {
      if (!(await p.$(`#dk .pp [data-dk="pp-talk"][data-dk-key="${kind}"]`))) continue;
      await p.tap(`#dk .pp [data-dk="pp-talk"][data-dk-key="${kind}"]`);
      const v = await until(() => p.evaluate((x) => { const i = document.querySelector('#tk-in'); return i && i.value.includes(x) ? i.value : null; }, id), 6000);
      talks.push({ id, kind, ok: !!v });
      await p.goto(`${PH}/#/desk/project/${id}`);
      await until(() => p.evaluate((x) => (document.querySelector(`#dk .pp[data-pp="${x}"]`) ? true : null), id), 10000);
    }
  }
  check('pp_talk_about_it_and_draft_the_brief', talks.some((x) => x.kind === 'about') && talks.some((x) => x.kind === 'brief') && talks.every((x) => x.ok), JSON.stringify(talks));
  // New session from the page: its form for this project; started (no tab named yet), it lands on the project's page (psLanded), never the old view.
  await p.route('**/api/sessions/start', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, projectId: 'song-book', say: 'Started in song-book.' }) }));
  await p.evaluate(() => { location.hash = '#/desk/project/song-book'; });
  await until(() => p.evaluate(() => (document.querySelector('#dk .pp[data-pp="song-book"] [data-act="ps-new"]') ? true : null)), 8000);
  await p.tap('#dk .pp-tools [data-act="ps-new"]');
  const form = await until(() => p.evaluate(() => (document.querySelector('#modal .ps-modal #ps-go') && document.querySelector('#ps-rows, .ps-ac') ? { ok: true } : null)), 8000);
  check('pp_new_session_opens_its_form', !!form, JSON.stringify(form));
  await p.evaluate(() => { const b = document.querySelector('#ps-go'); if (b) { b.disabled = false; b.click(); } });
  const landed = await until(async () => { const x = await where(); return ppOn('song-book')(x) && !(await p.evaluate(() => !!document.querySelector('#modal .ps-modal'))) ? x : null; }, 8000) || await where();
  check('new_session_lands_on_project_page', ppOn('song-book')(landed), JSON.stringify(landed));
  await p.unroute('**/api/sessions/start');
  // New project (the bar's +): made, its page.
  await p.route('**/api/project/new', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 'print-shop', folder: '/tmp/print-shop', assistant: 'claude', workspaceRef: 'workspace:1', message: 'print-shop is made.' }) }));
  await p.goto(`${PH}/#/desk`);
  await until(async () => { const x = await where(); return x.desk ? x : null; }, 15000);
  await p.tap('#pbar [data-act="pn-new"]');
  await until(() => p.evaluate(() => (document.querySelector('[data-act="pn-new-project"]') ? true : null)), 5000);
  await p.tap('[data-act="pn-new-project"]');
  await until(() => p.evaluate(() => (document.querySelector('#modal-form') ? true : null)), 8000);
  await p.evaluate(() => { const f = document.querySelector('#modal-form'); f.elements.name.value = 'print-shop'; f.elements.goal.value = 'Print the shop sign.'; });
  await p.evaluate(() => document.querySelector('#m-go').click());
  const np = await until(async () => { const x = await where(); return ppOn('print-shop')(x) ? x : null; }, 8000) || await where();
  check('new_project_lands_on_its_page', ppOn('print-shop')(np), JSON.stringify(np));
  await p.unroute('**/api/project/new');
  check('no_page_errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('ran', false, e.stack || e.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (B) { try { await B.stop(); } catch {} }
}
console.log(`nav-web-check: ${passed + failed} checks, ${failed} failed; pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
