#!/usr/bin/env node
// A worker's failure calls on the phone (docs/WORKERS.md section 8, phase 3
// step 6): the phone's pages in a headless Chromium at 412 px, dark, through
// the phone's own port, against hub/tools/worker-fixture.mjs's board (a real
// hub and ravenryd) with a Claude Code worker on a version newer than the
// one tried, then a Codex one, their stand-ins failing as the real CLIs say
// it, never a model run. Each call is the permission card A's shape with its
// assistant's lead, in its purple, its rows tapped as the person would:
//
//   - its untested version, said once: OK;
//   - a turn gone quiet: what it last did, Stop the turn, Wait, Open in
//     terminal; Wait tapped, then Stop tapped ends the turn;
//   - its stream changed: moved to its terminal, its row says why; Try cards
//     again tapped hands it back;
//   - signed out: Open its terminal to sign in tapped runs its own sign-in in its
//     pane, its row says so; signed in there, it is back on cards;
//   - its plan's limit: until its reset, as this phone says the time; Go on at
//     that time tapped;
//   - Codex's MCP form as its question card (its server named), and one it
//     cannot show as a call: Decline tapped.
// Each screen: nothing past 412, no page errors.
//
//   node tools/worker-failure-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { lanAddress, phoneProxy, freePort } from '../../../hub/tools/as-phone.mjs';
import { startWorkerBoard, until } from '../../../hub/tools/worker-fixture.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const REPO = path.resolve(APP, '..', '..');
const OUT = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(APP, '.tmp', 'worker-failure-web-check'));
const BIN = path.resolve(process.env.RAVENRYD || path.join(REPO, 'daemon', 'ravenryd'));
const EN = JSON.parse(fs.readFileSync(path.join(REPO, 'shared', 'strings', 'en.json'), 'utf8'));
const T_ = (k, v = {}) => String(EN[k]).replace(/\{(\w+)\}/g, (m, x) => (x in v ? String(v[x]) : m));
const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const LAN = lanAddress();
if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header; nothing listens there).'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${!ok && detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (ok) passed++; else failed++; };

fs.mkdirSync(path.join(REPO, 'hub', '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(REPO, 'hub', '.tmp', 'worker-failure-web-'));
const AUTH = path.join(T, 'auth-claude');
fs.writeFileSync(AUTH, 'in');
const standin = await freePort();
let B = null, browser = null;
try {
  B = await startWorkerBoard({ T, bin: BIN, phoneStandin: standin, env: { RAVENRY_WORKER_STUCK_MS: '3000', FAKE_STREAM_VERSION: '2.1.400', FAKE_STREAM_AUTH: AUTH, FAKE_STREAM_RESET_S: '5400' } });
  const PH = `http://${LAN}:${B.port}`;
  const KEY = JSON.parse(fs.readFileSync(path.join(B.mc, 'phone.json'), 'utf8')).key;
  const w0 = await B.work();
  const started = await B.post('/api/workers/start', { work: w0 && w0.id, assistant: 'claude' });
  check('failures_worker_started', started.status === 200, JSON.stringify(started));
  let paneId = started.body && started.body.pane;
  let sf = `ravenry:${paneId}`;
  const reply = (text) => B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text });
  const idle = () => until(async () => { const w = await B.work(); return w && w.stream && w.stream.drive === 'cards' && !w.stream.working ? w : null; }, 30000);
  const p0 = await until(async () => (await B.cards()).find((c) => c.kind === 'permission' && c.state === 'open'), 20000);
  if (p0) await B.post('/api/checkpoints/answer', { id: p0.id, approve: true, allow: 'once' });
  await idle();

  fs.mkdirSync(path.join(T, 'browser-home'), { recursive: true });
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(T, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' }, ...(process.env.RAVENRY_CHROME ? { executablePath: process.env.RAVENRY_CHROME } : {}) });
  const c = await browser.newContext({ proxy: phoneProxy(standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  // Every card full here, as these checks were written: Seen, still waiting has its own check (seen-web-check.mjs).
  await c.addInitScript(() => { try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ } });
  const p = await c.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
  const shot = async (name, sel = null) => {
    await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; });
    await sleep(250);
    const f = path.join(OUT, name);
    if (sel) {
      const box = await p.evaluate((q) => { const el = document.querySelector(q); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8), width: Math.min(document.documentElement.clientWidth, r.width + 16), height: r.height + 16 }; }, sel);
      if (box) { await sleep(200); await p.screenshot({ path: f, clip: box }); return f; }
    }
    await p.screenshot({ path: f });
    return f;
  };
  const cut = () => p.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const out = [];
    if (document.documentElement.scrollWidth > W + 1) out.push(`page ${document.documentElement.scrollWidth}`);
    for (const el of document.querySelectorAll('#dk .dk-card, #dk .dk-card .i-row, #dk .dk-card button, #dk .dk-stream, #dk .dk-stream *')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > W + 1 || r.left < -1)) out.push(`${el.className || el.tagName} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    return out;
  });
  const sel = (type) => `#dk .dk-card:has([data-dk="call-act"][data-dk-cp="${type}"])`;
  // One call on the Desk: its card's words and look, nothing cut, a picture; then a row tapped.
  async function call(type, { lead, has = [], rows, tap, shotName }) {
    const cp = await until(async () => (await B.cards()).find((x) => x.kind === 'call' && x.state === 'open' && x.call.type === type) || null, 40000);
    check(`${type}_call_at_hub`, !!cp, JSON.stringify((await B.cards()).map((x) => `${x.kind}/${x.state}`)));
    if (!cp) return null;
    await p.evaluate(() => { location.hash = '#/desk'; });
    const q = sel(cp.id);
    const card = await until(() => p.$(`${q} .kd.perm`), 15000);
    const text = await p.evaluate((s) => { const a = document.querySelector(s); return a ? a.innerText : ''; }, q);
    const acts = await p.evaluate((s) => [...document.querySelectorAll(`${s} [data-dk="call-act"]`)].map((b) => b.dataset.dkAct), q);
    check(`${type}_card_words`, !!card && text.includes(lead) && text.includes('Chord detection · ') && has.every((h) => (h instanceof RegExp ? h.test(text) : text.includes(h))) && JSON.stringify(acts) === JSON.stringify(rows), `${text} | ${JSON.stringify(acts)}`);
    const look = await p.evaluate((s) => { const a = document.querySelector(s); const k = a.querySelector('.kd.perm'); const first = a.querySelector('[data-dk="call-act"]'); return { lead: getComputedStyle(k).color, first: getComputedStyle(first).backgroundColor }; }, q);
    check(`${type}_card_look_purple_lead_blue_first`, look.lead === 'rgb(191, 90, 242)' && look.first === 'rgb(10, 132, 255)', JSON.stringify(look));
    check(`${type}_card_nothing_cut_412`, (await cut()).length === 0, (await cut()).join(' | '));
    // Its band: the lead whole, the step and proofs each whole or out of sight, never cut inside ("0 o...").
    const band = await p.evaluate((s) => { const a = document.querySelector(s); const g = a.querySelector('.i-lead .i-pg'); const gr = g.getBoundingClientRect(); const kd = a.querySelector('.i-lead .kd'); return { kdWhole: kd.scrollWidth <= kd.clientWidth + 1, parts: [...g.children].map((x) => { const r = x.getBoundingClientRect(); return { t: x.textContent, shown: r.top < gr.bottom - 0.5, whole: r.right <= gr.right + 0.5 }; }) }; }, q);
    check(`${type}_card_band_parts_whole_412`, band.kdWhole && band.parts.every((x) => !x.shown || x.whole) && band.parts.length > 0, JSON.stringify(band));
    await shot(shotName, q);
    if (tap) {
      await p.tap(`${q} [data-dk="call-act"][data-dk-act="${tap}"]`);
      const closed = await until(async () => { const x = ((await (await fetch(`${B.base}/api/checkpoints?all=1`)).json()).checkpoints || []).find((y) => y.id === cp.id); return x && x.state !== 'open' ? x : null; }, 15000);
      check(`${type}_${tap}_tapped_answers_it`, !!closed && closed.answer && closed.answer.act === tap && closed.answer.by === 'phone', JSON.stringify(closed));
    }
    return cp;
  }

  // Its untested version.
  await call('untested', { lead: 'Claude Code is a newer version', has: ['Claude Code 2.1.400 runs on cards untested', 'Ravenry was tried on', 'Claude Code 2.1.333', 'Said once.'], rows: ['dismiss', 'terminal'], tap: 'dismiss', shotName: 'phone-untested-call-412.png' });

  // A turn gone quiet: Wait, then Stop.
  await idle();
  await reply('go quiet now');
  await call('stuck', { lead: 'Claude Code seems stuck', has: [/No word from it for \d+ min/, 'The last thing it did', 'Looking at the chords first.', /Wait \d+ more minutes?/, 'Ravenry noticed.'], rows: ['stop', 'wait', 'terminal'], tap: 'wait', shotName: 'phone-stuck-call-412.png' });
  const st2 = await until(async () => (await B.cards()).find((x) => x.kind === 'call' && x.state === 'open' && x.call.type === 'stuck') || null, 20000);
  if (st2) {
    await p.evaluate(() => { location.hash = '#/desk'; });
    await until(() => p.$(`${sel(st2.id)} [data-dk-act="stop"]`), 10000);
    await p.tap(`${sel(st2.id)} [data-dk-act="stop"]`);
  }
  check('stuck_stop_tapped_ends_the_turn', !!st2 && !!(await idle()) && B.flog().some((x) => x.quiet && x.stopped));

  // Its stream changed: moved to its terminal; its row says why; Try cards again.
  await reply('new protocol, please');
  // Its piece of work says why (its row, while it is listed as at work in its terminal), and its call does.
  const moved = await until(async () => { const w = await B.work(); return w && w.stream && w.stream.drive === 'terminal' && w.stream.moved ? w : null; }, 20000);
  check('fallback_work_says_why', !!moved && moved.stream.moved.what === 'a request it calls review_plan_v9', JSON.stringify(moved && moved.stream));
  await call('fallback', { lead: 'Claude Code moved to its terminal', has: ['Claude Code 2.1.400 changed how it talks to Ravenry', 'What Ravenry did not understand', 'a request it calls review_plan_v9', 'Nothing was lost.'], rows: ['show', 'cards', 'dismiss'], tap: 'cards', shotName: 'phone-fallback-call-412.png' });
  check('fallback_try_cards_again_hands_it_back', !!(await until(async () => { const w = await B.work(); return w && w.stream && w.stream.drive === 'cards' && !w.stream.moved ? w : null; }, 20000)));

  // Signed out: Open its terminal to sign in; its row says so; signed in there, back on cards.
  await idle();
  fs.writeFileSync(AUTH, 'out');
  await reply('Say hi');
  await call('signin', { lead: 'Claude Code is signed out', has: ['Sign Claude Code in again', 'Not logged in · Please run /login', 'Runs claude auth login in its pane', 'Your login stays yours.'], rows: ['signin', 'retry'], tap: 'signin', shotName: 'phone-signin-call-412.png' });
  const signing = await until(async () => { const w = await B.work(); return w && w.stream && w.stream.signingIn ? w : null; }, 20000);
  await p.evaluate(() => { location.hash = '#/desk'; });
  const sRow = await until(async () => { const t = await p.$eval('#dk', (d) => d.innerText).catch(() => ''); return t.includes(T_('desk.signingIn')) ? t : null; }, 15000);
  check('signin_row_says_so', !!signing && !!sRow);
  await shot('phone-signin-terminal-row-412.png', '#dk .dk-stream');
  await until(() => /Paste the code/.test(B.screen(paneId)) || null, 10000);
  await B.dc.request('pane.send', { pane: paneId, input: [{ text: 'signed in', mode: 'typed' }, { key: 'Enter' }] }).catch(() => null);
  const back = await until(async () => { const w = await B.work(); return w && w.stream && w.stream.drive === 'cards' && /Heard: Say hi/.test((w.stream.now || {}).text || '') ? w : null; }, 30000);
  check('signin_back_on_cards_its_words_again', !!back);

  // Its plan's limit: until its reset, as this phone says the time; Go on at that time.
  await idle();
  await reply('hit the limit');
  const lcp = await call('limit', { lead: 'Claude Code is out of usage', has: [/Out of Claude Code usage until (tomorrow )?\d\d:\d\d/, /Its own words · its 5-hour limit/, /You've hit your session limit · resets/, /Go on at (tomorrow )?\d\d:\d\d/, 'Its own limit.'], rows: ['goon', 'terminal', 'dismiss'], tap: 'goon', shotName: 'phone-limit-call-412.png' });
  check('limit_time_from_its_own_reset', !!lcp && !!lcp.words.call.resetsAt && Math.abs(Date.parse(lcp.words.call.resetsAt) - Date.now() - 5400000) < 120000);

  // Codex's MCP forms.
  await B.dc.request('pane.close', { pane: paneId }).catch(() => null);
  await sleep(2500);
  const cx = await B.post('/api/workers/start', { work: w0 && w0.id, assistant: 'codex' });
  check('codex_worker_started', cx.status === 200, JSON.stringify(cx));
  paneId = cx.body && cx.body.pane;
  sf = `ravenry:${paneId}`;
  const pc = await until(async () => (await B.cards()).find((x) => x.kind === 'permission' && x.state === 'open'), 20000);
  if (pc) await B.post('/api/checkpoints/answer', { id: pc.id, approve: true, allow: 'once' });
  await idle();
  await reply('mcp form');
  await p.evaluate(() => { location.hash = '#/desk'; });
  const qSel = '#dk .dk-card:has([data-dk="choice"])';
  await until(() => p.$(`${qSel} .kd.perm`), 20000);
  const qText = await p.evaluate((q) => { const a = document.querySelector(q); return a ? a.innerText : ''; }, qSel);
  check('mcp_form_question_card', qText.includes('Codex asks') && /Question 1 of 2/.test(qText) && /Which team should the issue go to\?/.test(qText) && /Engineering/.test(qText) && /Design/.test(qText) && qText.includes('Its MCP server asks. linear asks through Codex'), qText);
  check('mcp_form_nothing_cut_412', (await cut()).length === 0, (await cut()).join(' | '));
  // The worker before (its pane closed) left nothing counted: the Desk's badge, its calls chip and Your calls' count
  // are the calls it shows.
  const counts = await until(() => p.evaluate(() => {
    const shown = document.querySelectorAll('#dk [data-dk-card]').length;
    const head = (document.querySelector('#dk-calls .n') || {}).textContent || '';
    const chip = (document.querySelector('#dk .dk-sum [data-dk-jump="calls"]') || {}).textContent || '';
    const badge = (document.querySelector('#bnav [data-pnav="desk"] .pn-badge') || {}).textContent || '';
    const n = (x) => Number((String(x).match(/\d+/) || ['0'])[0]);
    return shown > 0 && n(head) === shown && n(chip) === shown && n(badge) === shown ? { shown, head, chip, badge } : null;
  }), 8000);
  const st = await B.state();
  const side = ((((st.sidebar || {}).sections || []).find((x) => x.group === 'you') || { projects: [] }).projects.find((x) => x.id === 'chord-lab') || { rows: [] }).rows;
  check('counts_are_the_calls_shown_after_a_worker_ended', !!counts && !side.some((r) => /\/ev:/.test(r.key)), JSON.stringify({ counts, side: side.map((r) => r.key) }));
  await shot('phone-codex-mcp-form-412.png', qSel);
  await p.tap(`${qSel} [data-dk="choice"][data-k="1"]`);
  await until(async () => { const t = await p.$eval('#dk', (d) => d.innerText).catch(() => ''); return /Mark it urgent\?/.test(t) ? t : null; }, 15000);
  await p.tap(`${qSel} [data-dk="choice"][data-k="0"]`);
  const content = await until(() => B.clog().find((x) => x.mcp === 'form') || null, 15000);
  check('mcp_form_answers_back_as_its_form_takes_them', !!content && JSON.stringify(content.content) === JSON.stringify({ team: 'design', urgent: true }), JSON.stringify(content));
  await idle();
  await reply('mcp link');
  await call('mcp', { lead: 'Codex asks', has: ['Sign in to GitHub so its MCP server can read your repositories.', 'github · a link to open', 'https://github.com/login/device', 'Answer in its terminal', 'Decline'], rows: ['terminal', 'decline'], tap: 'decline', shotName: 'phone-codex-mcp-link-412.png' });
  check('mcp_link_declined_it_went_on', !!(await until(() => B.clog().find((x) => x.mcp === 'link' && x.action === 'decline') || null, 10000)));
  check('no_page_errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('ran_to_the_end', false, e.stack || e.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (B) B.stop();
}
console.log(`\n${passed} passed, ${failed} failed. Pictures in ${OUT}`);
if (!failed) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { /* kept */ } }
process.exit(failed ? 1 : 0);
