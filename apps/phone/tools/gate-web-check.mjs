#!/usr/bin/env node
// A plan gate its worker ticked in the file, answered on its card on the
// phone (2026-12-09: "Is the plan expecting me to do something?", "I've
// already given both", "there's nothing to confirm?": the card said only
// "Confirm or reopen it in the plan", and Open the plan led to no Confirm;
// in the work's chat the whole card took the room with nothing to do on it).
// On the made-up board of desk-board.mjs, in headless Chromium at 412 x 915,
// signed in as a phone; recipe-box's step 3, a gate, ticked in its brief as
// its worker would, with a Proof line.
//
// It checks, by the person's taps and what lands at the hub:
// - its card on the Desk asks "The worker marked step 3 done. Is it?", the
//   step quoted under it with the worker's proof, Confirm and Reopen as
//   keyed rows, a box for what is missing and Open the plan as a link;
//   nowhere "Confirm or reopen it in the plan";
// - words in its box and Enter reopen it: the gate open again in the brief,
//   the words in its Log and typed into its session;
// - ticked again, Open the plan lands on the project's page, where its row
//   in Waiting on you opens the call with Confirm;
// - in its session's chat the call is compact (the question, the step in
//   one line, Confirm and Reopen side by side), and Confirm there passes it:
//   the brief says you confirmed it, the plan goes on to step 4, the call
//   gone from the chat and from the Desk;
// - nothing cut at 412, and the card on an iPad (1180 x 820) as a picture.
//
//   node tools/gate-web-check.mjs [OUT]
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
  const { startDeskBoard } = await import('./desk-board.mjs');
  const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'gate-web-check'));
  const WORK = runDir('rvgt-');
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
    const P = 'recipe-box', TITLE = 'Import the old recipes', GATE = '- [?] Gate: Keep the old import format working?';
    const ASKS = T('desk.gateDoneAsk', { n: 3 });
    const st0 = await hub.state();
    const bf = path.join(((st0.projects || []).find((x) => x.id === P) || {}).folder || path.join(hub.root, P), 'BRIEF.md');
    check('board_has_the_open_gate', fs.readFileSync(bf, 'utf8').includes(GATE));
    // Its session takes what is typed into its prompt (the fake terminal's prompt), as Claude Code's box does.
    const fk = JSON.parse(fs.readFileSync(hub.fake, 'utf8'));
    const sf = (fk.workspaces || []).find((w) => w.title === P)?.surfaces?.[0]?.id;
    if (sf && !(fk.prompts || {})[sf]) { (fk.prompts = fk.prompts || {})[sf] = { body: '', typed: '' }; fs.writeFileSync(hub.fake, JSON.stringify(fk)); }
    const sentTo = () => { try { return ((JSON.parse(fs.readFileSync(hub.fake, 'utf8')).prompts || {})[sf] || {}).sent || []; } catch { return []; } };
    const hm = (() => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; })();
    const tick = () => fs.writeFileSync(bf, fs.readFileSync(bf, 'utf8').replace(GATE, `- [x] Gate: Keep the old import format working?\n  - Proof: Checked: the six old recipes import with a note (${hm})`));
    const workNow = async () => ((await hub.state()).works || []).find((w) => w.project === P && w.title === TITLE) || null;

    tick();
    const w1 = await until(async () => { const w = await workNow(); return w && w.gate && w.gate.fileOnly === 'ticked' ? w : null; });
    check('hub_has_it_ticked_in_the_file', !!w1 && w1.gate.n === 3 && /the six old recipes/.test(w1.gate.proof || ''), JSON.stringify(w1 && w1.gate));
    const K = `gate:${w1 && w1.id}`;

    fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
    browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' }, ...(process.env.RAVENRY_CHROME ? { executablePath: process.env.RAVENRY_CHROME } : {}) });
    const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    const p = await c.newPage();
    p.on('pageerror', (e) => check('no_page_error', false, e.message));
    const shotOf = async (pg, name, sel) => { await pg.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; }); await sleep(250); const f = path.join(OUT, name + '.png'); const el = sel ? await pg.$(sel) : null; if (el) { await el.scrollIntoViewIfNeeded(); await sleep(200); await el.screenshot({ path: f }); } else await pg.screenshot({ path: f }); pictures.push(f); };
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
    await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
    const cardOn = (sel) => p.evaluate((s) => {
      const card = document.querySelector(s);
      if (!card) return null;
      const r = card.getBoundingClientRect();
      return { text: card.innerText, rows: [...card.querySelectorAll('.i-row')].map((b) => `${b.dataset.dk}:${b.dataset.dkAct || ''}:${b.innerText.split('\n')[0]}`), box: !!card.querySelector('form[data-dk-form="gate-reopen"] textarea'), plan: [...card.querySelectorAll('button.dk-lk')].map((b) => b.innerText.trim()), left: Math.round(r.left), right: Math.round(r.right), W: document.documentElement.clientWidth, h: Math.round(r.height) };
    }, sel);
    const deskCard = `#dk [data-dk-card="${K}"]`;

    // ---- its card on the Desk: what the worker did, asked as a yes or no; Confirm and Reopen here.
    const d1 = await until(() => cardOn(deskCard), 10000);
    check('card_asks_what_the_worker_did', !!d1 && d1.text.includes(ASKS) && d1.text.includes('Step 3: “Six recipes use the old format') && d1.text.includes(T('desk.gateProof', { proof: `Checked: the six old recipes import with a note` })), JSON.stringify(d1));
    check('confirm_and_reopen_as_keyed_rows', !!d1 && d1.rows.join('|') === `gate-decide:confirm:${T('desk.gateConfirm')}|gate-decide:reopen:${T('desk.gateReopen')}` && d1.box, JSON.stringify(d1 && d1.rows));
    check('open_the_plan_kept_as_a_link', !!d1 && d1.plan.includes(T('desk.openPlan')), JSON.stringify(d1 && d1.plan));
    check('never_points_to_the_plan_for_it', !!d1 && !/Confirm or reopen it in the plan|Marked passed in the file/.test(d1.text));
    check('card_inside_412', !!d1 && d1.left >= 0 && d1.right <= d1.W, JSON.stringify(d1 && [d1.left, d1.right, d1.W]));
    await shotOf(p, 'gate-card-phone', deskCard);

    // ---- Reopen with words: typed in its box, Enter.
    const missing = 'The six old recipes still have no units';
    await p.tap(`${deskCard} form[data-dk-form="gate-reopen"] textarea`);
    await p.keyboard.type(missing);
    const before = sentTo().length;
    const rr = p.waitForResponse((r) => /\/api\/plan\/reopen$/.test(r.url()), { timeout: 15000 });
    await p.keyboard.press('Enter');
    const ro = await rr.then((r) => r.status(), () => null);
    const w2 = await until(async () => { const w = await workNow(); return w && w.gate && !w.gate.fileOnly ? w : null; });
    const b2 = fs.readFileSync(bf, 'utf8');
    check('reopen_with_words_opens_it_again', ro === 200 && !!w2 && b2.includes(GATE) && b2.includes(`What is missing: ${missing}`), `${ro} ${JSON.stringify(w2 && w2.gate)}`);
    const got = await until(() => { const s = sentTo().slice(before); return s.some((x) => x.includes(missing)) ? s : null; }, 10000);
    check('its_worker_gets_the_words', !!got, JSON.stringify(sentTo().slice(before)));

    // ---- Ticked again: Open the plan lands where Confirm is.
    tick();
    const w3 = await until(async () => { const w = await workNow(); return w && w.gate && w.gate.fileOnly === 'ticked' ? w : null; });
    check('ticked_again', !!w3);
    await until(() => cardOn(deskCard), 10000);
    // Read once already, it comes back folded under Seen, still waiting: a tap opens it again in place.
    if (await p.$(`${deskCard}[data-dk-folded] [data-dk="unfold"]`)) await p.tap(`${deskCard}[data-dk-folded] [data-dk="unfold"]`);
    const back = await until(() => p.$(`${deskCard} button.dk-lk[data-view^="plan/"]`), 10000);
    check('its_card_back_with_open_the_plan', !!back, await p.evaluate((s) => [...document.querySelectorAll(s)].map((e) => e.outerHTML.slice(0, 700)).join(' || ') || 'no card', deskCard));
    if (!back) { await shotOf(p, 'gate-card-back-missing'); throw new Error('its card never came back'); }
    await p.tap(`${deskCard} button.dk-lk[data-view^="plan/"]`);
    await until(() => p.evaluate(() => /#\/desk\/project\//.test(location.hash) && !!document.querySelector('.pp')), 10000);
    const row = await until(() => p.evaluate((k) => { const b = document.querySelector(`.pp [data-pp-call="${CSS.escape(k)}"]`); return b ? b.innerText : null; }, K), 10000);
    check('the_project_lists_it_as_asked', !!row && row.includes(ASKS), row);
    await shotOf(p, 'gate-project-phone');
    await p.tap(`.pp [data-pp-call="${K}"]`);
    const one = await until(() => cardOn(`[data-dk-card="${K}"]`), 10000);
    check('open_the_plan_lands_on_a_confirm', !!one && one.rows.some((x) => x.startsWith('gate-decide:confirm:')), JSON.stringify(one));

    // ---- In its session's chat: compact, Confirm there.
    const chatKey = await p.evaluate((k) => { const e = document.querySelector(`[data-dk-card="${CSS.escape(k)}"]`); return e ? e.dataset.dkChat || null : null; }, K);
    const sk = chatKey || (sf ? `s:${P}/${sf}` : null);
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
    await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
    await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = k; document.getElementById('dk').appendChild(b); b.click(); }, sk);
    await until(() => p.evaluate(() => !document.getElementById('dk-chat').hidden && !/^Reading/.test(document.getElementById('dk-ch').innerText.trim())), 15000);
    const chatCard = `#dk-ch [data-dk-card="${K}"]`;
    const ch = await until(() => cardOn(chatCard), 10000);
    check('compact_in_its_chat', !!ch && ch.text.includes(ASKS) && ch.rows.length === 2 && !ch.box && !ch.plan.length && ch.h <= 200 && ch.right <= ch.W, JSON.stringify(ch));
    await shotOf(p, 'gate-chat-phone');
    const cr = p.waitForResponse((r) => /\/api\/plan\/confirm$/.test(r.url()), { timeout: 15000 });
    await p.tap(`${chatCard} .i-row[data-dk-act="confirm"]`);
    const co = await cr.then((r) => r.status(), () => null);
    const w5 = await until(async () => { const w = await workNow(); return w && !w.gate ? w : null; });
    const b5 = fs.readFileSync(bf, 'utf8');
    check('confirm_passes_it', co === 200 && !!w5 && (w5.plan || {}).current === 4 && /you confirmed the gate "Keep the old import format working\?", marked passed in the file/.test(b5), `${co} ${JSON.stringify(w5 && w5.plan)}`);
    const gone = await until(() => p.evaluate((s) => !document.querySelector(s), chatCard), 10000);
    check('gone_from_the_chat_once_answered', !!gone);
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
    await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
    await sleep(600);
    check('gone_from_the_desk', !(await cardOn(deskCard)));
    await c.close();

    // ---- The card on an iPad sideways, as a picture (ticked once more).
    fs.writeFileSync(bf, fs.readFileSync(bf, 'utf8').replace('- [ ] Done when: The six old-format recipes import with a note', '- [x] Gate: Tell me once the six import\n  - Proof: the six import with a note (10:00)\n- [ ] Done when: The six old-format recipes import with a note'));
    const w6 = await until(async () => { const w = await workNow(); return w && w.gate && w.gate.fileOnly === 'ticked' ? w : null; });
    if (w6) {
      const ci = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark', userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' });
      const pi = await ci.newPage();
      await pi.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
      await pi.waitForSelector(`[data-dk-card="gate:${w6.id}"]`, { timeout: 20000 }).catch(() => {});
      await shotOf(pi, 'gate-card-ipad');
      await ci.close();
    }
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
