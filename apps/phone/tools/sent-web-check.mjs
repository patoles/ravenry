#!/usr/bin/env node
// What Ravenry typed into a session for the person, in its chat on the phone
// (hub/server/sentby.mjs; 2026-12-13: an answer to a plan's stop-and-ask
// showed as a "You" bubble holding the whole prompt and the plan's rules,
// "that looks like a init message"). On the made-up board of desk-board.mjs,
// in headless Chromium at 412 x 915, signed in as a phone, by his taps:
//
// - chord-lab's chat (macos/scripts/deskchat-fixture.mjs), as Ravenry typed
//   before today: the plan's start shows "Started the plan “Low strings”",
//   the answer to its stop-and-ask shows his answer alone, each with a small
//   quiet "Sent by Ravenry" under it; nothing of the rules in the chat; a tap
//   on the tag opens the whole text under the bubble, another folds it;
// - live, on reel-maker (its stand-in writes what it gets into its
//   transcript, desk-fixture.mjs deskReact): a plan at a gate put in its
//   brief, its card answered on the Desk ("Keep it on the first"); the words
//   typed into its session are today's short ones, no rules; its chat shows
//   his choice with the tag, the fold opens what was typed;
// - nothing cut at 412: the bubbles, the tag and the opened text inside it.
//
//   node tools/sent-web-check.mjs [OUT]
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
  const { deskReact } = await import('../../macos/scripts/desk-fixture.mjs');
  const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'sent-web-check'));
  const WORK = runDir('rvsb-');
  const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
  const LAN = lanAddress();
  if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header).'); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  let failed = 0, passed = 0;
  const pictures = [];
  const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (ok) passed++; else failed++; };
  let board = null, browser = null, reactStop = null;
  try {
    board = await startDeskBoard(WORK);
    const { hub, sf } = board;
    reactStop = deskReact(hub);
    const base = hub.url;
    const PH = `http://${LAN}:${new URL(base).port}`;
    await fetch(base + '/api/phone/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
    await fetch(base + '/api/phone');
    const KEY = JSON.parse(fs.readFileSync(path.join(hub.home, '.ravenry', 'phone.json'), 'utf8')).key;

    fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
    browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' }, ...(process.env.RAVENRY_CHROME ? { executablePath: process.env.RAVENRY_CHROME } : {}) });
    const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    const p = await c.newPage();
    p.on('pageerror', (e) => check('no_page_error', false, e.message));
    const shotOf = async (name, sel) => { await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; }); await sleep(250); const f = path.join(OUT, name + '.png'); const el = sel ? await p.$(sel) : null; if (el) { await el.scrollIntoViewIfNeeded(); await sleep(200); await el.screenshot({ path: f }); } else await p.screenshot({ path: f }); pictures.push(f); };
    const openChat = async (key) => {
      await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
      await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
      await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = k; document.getElementById('dk').appendChild(b); b.click(); }, key);
      return until(() => p.evaluate(() => !document.getElementById('dk-chat').hidden && document.querySelectorAll('#dk-ch .ch-me, #dk-ch .ch-it').length > 0), 15000);
    };
    // A sent bubble's parts, by its words: the bubble, its tag, the opened text, inside the screen.
    const sentLook = (said) => p.evaluate((w) => {
      const row = [...document.querySelectorAll('#dk-ch .ch-me.by')].find((x) => x.querySelector('.bb') && x.querySelector('.bb').innerText.trim() === w);
      if (!row) return null;
      const tag = row.querySelector('.ch-by'), full = row.querySelector('.ch-byfull');
      const W = document.documentElement.clientWidth;
      const inside = (e) => !e || (e.getBoundingClientRect().left >= 0 && e.getBoundingClientRect().right <= W + 0.5);
      return { who: row.querySelector('.ch-meta b').innerText, tag: tag ? tag.innerText.trim() : null, expanded: tag ? tag.getAttribute('aria-expanded') : null, tagSize: tag ? parseFloat(getComputedStyle(tag).fontSize) : null, tagColor: tag ? getComputedStyle(tag).color : null, full: full ? full.innerText : null, inside: inside(row) && inside(tag) && inside(full), label: row.getAttribute('aria-label') };
    }, said);
    const chatText = () => p.evaluate(() => document.getElementById('dk-ch').innerText);
    const tapTag = (w) => p.locator('#dk-ch .ch-me.by').filter({ has: p.locator('.bb', { hasText: w }) }).locator('.ch-by').tap();

    // ---- chord-lab: the plan's start and the answer as Ravenry typed them before today.
    const START = 'Started the plan “Low strings”', ANS = 'Right notes first, then speed';
    check('chord_lab_chat_opens', !!(await openChat(`s:chord-lab/${sf['chord-lab']}`)));
    const s1 = await until(() => sentLook(START), 10000);
    const a1 = await until(() => sentLook(ANS), 10000);
    check('plan_start_shows_what_he_did', !!s1 && s1.who === T('desk.chatYou') && s1.tag === T('desk.chatSentBy') && s1.full === null, JSON.stringify(s1));
    check('old_answer_shows_his_answer_alone', !!a1 && a1.tag === T('desk.chatSentBy') && a1.expanded === 'false' && a1.full === null && a1.label === T('desk.chatSentA11y', { who: T('desk.chatYou'), said: ANS }), JSON.stringify(a1));
    const txt = await chatText();
    check('no_rules_and_no_prompt_in_the_chat', !/Rules for running a plan|You stopped to ask|Run the plan "/.test(txt), txt.slice(0, 300));
    check('tag_small_and_quiet', !!a1 && a1.tagSize <= 12 && a1.tagSize >= 11, JSON.stringify(a1 && [a1.tagSize, a1.tagColor]));
    const ansRow = await p.evaluateHandle((w) => [...document.querySelectorAll('#dk-ch .ch-me.by')].find((x) => x.querySelector('.bb').innerText.trim() === w), ANS);
    await ansRow.asElement().evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await sleep(300);
    await shotOf('sent-history-phone');
    await p.evaluate((w) => [...document.querySelectorAll('#dk-ch .ch-me.by')].find((x) => x.querySelector('.bb').innerText.trim() === w).querySelector('.ch-by').scrollIntoView({ block: 'center' }), ANS);
    await tapTag(ANS);
    const a2 = await until(async () => { const x = await sentLook(ANS); return x && x.full ? x : null; }, 5000);
    check('tap_opens_the_whole_text', !!a2 && a2.expanded === 'true' && a2.full.startsWith('You stopped to ask at step 1 of "Low strings". My answer: "Right notes first, then speed".') && a2.full.includes('Rules for running a plan:') && a2.inside, JSON.stringify(a2 && { e: a2.expanded, full: a2.full.slice(0, 80), inside: a2.inside }));
    await p.evaluate(() => { const f = document.querySelector('#dk-ch .ch-byfull'); if (f) f.scrollIntoView({ block: 'end' }); });
    await sleep(200);
    await shotOf('sent-history-open-phone');
    await tapTag(ANS);
    const a3 = await until(async () => { const x = await sentLook(ANS); return x && !x.full ? x : null; }, 5000);
    check('tap_again_folds_it', !!a3 && a3.expanded === 'false');

    // ---- reel-maker, live: a plan at a gate in its brief, answered on its Desk card.
    const st0 = await hub.state();
    const bf = path.join(((st0.projects || []).find((x) => x.id === 'reel-maker') || {}).folder || path.join(hub.root, 'reel-maker'), 'BRIEF.md');
    const pad = (n) => String(n).padStart(2, '0');
    const d0 = new Date(Date.now() - 3600000);
    const started = `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())} ${pad(d0.getHours())}:${pad(d0.getMinutes())}`;
    const hm = started.slice(11);
    fs.appendFileSync(bf, ['', '## Plan', '### Cut the demo reel', `Runs on its own. Started: ${started}. Not in the plan: stop and ask.`, 'Goal: "A one-minute demo reel with music"', '',
      '- [x] Do: Cut the three clips', `  - Proof: 3 clips, 52 s in all (${hm})`,
      '- [?] Gate: Which track should the music go on?', '  - Choices: The second track | Keep it on the first',
      '  - Question: The music covers the voice on the first track. Move it to the second?',
      '- [ ] Do: Export the reel', '', 'Log:', `- ${hm} Started from your words, after you checked the steps`, ''].join('\n'));
    const workNow = async () => ((await hub.state()).works || []).find((w) => w.project === 'reel-maker' && w.title === 'Cut the demo reel') || null;
    const w1 = await until(async () => { const w = await workNow(); return w && w.gate ? w : null; });
    check('reel_maker_waits_at_its_gate', !!w1, JSON.stringify(w1 && w1.gate));
    const sentTo = () => { try { return ((JSON.parse(fs.readFileSync(hub.fake, 'utf8')).prompts || {})[sf['reel-maker']] || {}).sent || []; } catch { return []; } };
    const before = sentTo().length;
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
    const card = `#dk [data-dk-card="gate:${w1 && w1.id}"]`;
    await p.waitForSelector(card, { timeout: 20000 }).catch(() => {});
    if (await p.$(`${card}[data-dk-folded] [data-dk="unfold"]`)) await p.tap(`${card}[data-dk-folded] [data-dk="unfold"]`);
    await shotOf('sent-gate-card-phone', card);
    const ar = p.waitForResponse((r) => /\/api\/works\/answer$/.test(r.url()), { timeout: 15000 });
    await p.tap(`${card} [data-dk="gate"][data-k="1"]`);
    const ao = await ar.then((r) => r.status(), () => null);
    const typed = await until(() => { const s = sentTo().slice(before); return s.length ? s : null; }, 10000);
    const WORDS = 'At the gate at step 2 of "Cut the demo reel", my answer: "Keep it on the first". Carry on with the plan.';
    check('answered_on_its_card_words_short_no_rules', ao === 200 && !!typed && typed[typed.length - 1] === WORDS, `${ao} ${JSON.stringify(typed)}`);
    check('reel_maker_chat_opens', !!(await openChat(`s:reel-maker/${sf['reel-maker']}`)));
    const r1 = await until(() => sentLook('Keep it on the first'), 15000);
    check('its_chat_shows_his_choice_with_the_tag', !!r1 && r1.who === T('desk.chatYou') && r1.tag === T('desk.chatSentBy') && r1.full === null && r1.inside, JSON.stringify(r1));
    check('its_chat_never_shows_the_typed_words', !(await chatText()).includes('At the gate at step'));
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await sleep(300);
    await shotOf('sent-gate-answer-phone');
    await tapTag('Keep it on the first');
    const r2 = await until(async () => { const x = await sentLook('Keep it on the first'); return x && x.full ? x : null; }, 5000);
    check('its_fold_opens_what_was_typed', !!r2 && r2.full === WORDS && r2.inside, JSON.stringify(r2));
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await sleep(300);
    await shotOf('sent-gate-answer-open-phone');
    await c.close();
  } catch (e) {
    check('ran_to_the_end', false, e.stack || e.message);
  } finally {
    if (reactStop) reactStop();
    if (browser) await browser.close().catch(() => {});
    if (board) board.stop();
  }
  console.log(`\n${passed} passed, ${failed} failed. Pictures in ${OUT}:`);
  for (const f of pictures) console.log('  ' + f);
  if (!failed) { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch { /* left */ } } else console.log(`Its board kept in ${WORK}`);
  process.exit(failed ? 1 : 0);
}
