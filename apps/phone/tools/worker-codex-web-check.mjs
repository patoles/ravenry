#!/usr/bin/env node
// A Codex worker on cards on the phone (docs/WORKERS.md, phase 3 step 4): the
// phone's pages in a headless Chromium at 412 px, dark, through the phone's
// own port, against hub/tools/worker-fixture.mjs's board (a real hub and
// ravenryd) with a piece of work started on Codex's app-server (the stand-in
// hub/tools/fake-codex-app-server.mjs, never a model run). The same pictures
// A as Claude Code's, with Codex's own words:
//
//   - its command's approval: the permission card A, "Codex asks" in purple,
//     "Chord detection · Codex", "Shell · in …/Projects/chord-lab", the
//     command, Allow once, no "for this session" (no command approval
//     recorded from Codex offers it), no Edit, Refuse, the reason box, "Its
//     own request. Codex runs it itself"; Allow once tapped reaches Codex
//     (accept);
//   - its file change's approval: "File change · in …/Projects/chord-lab ·
//     +1 −0" over the file, Allow once, Allow its file changes for this
//     session, Refuse; the session row tapped reaches Codex
//     (acceptForSession);
//   - its question (requestUserInput): the ask card, Question 1 of 2, each
//     option with what it means; an option tapped, then words; both go back
//     to Codex together, by question id;
//   - a question that asks for a secret: ravenry's secret card ("Codex needs
//     a secret", typed on the app's own screen);
//   - its calls page: its calls, your answers among them, its plan's window
//     in the head ("2% of its 30-day limit");
//   - mid-turn in its chat: Steer and Stop; Steer tapped reaches the running
//     turn (turn/steer), Stop tapped interrupts it (turn/interrupt);
//   - Settings, Assistant: "Codex workers run on cards" under Claude Code's,
//     off, on, off.
// Each screen: nothing past 412, no page errors.
//
//   node tools/worker-codex-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import crypto from 'node:crypto';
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
const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'worker-codex-web-check'));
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
const T = fs.mkdtempSync(path.join(REPO, 'hub', '.tmp', 'worker-codex-web-'));
const standin = await freePort();
let B = null, browser = null;
try {
  B = await startWorkerBoard({ T, bin: BIN, phoneStandin: standin, env: { FAKE_CODEX_SLOW_MS: '90000', MC_CODEX: '1', MC_CODEX_HOME: path.join(T, 'codex-home'), MC_CODEX_BIN: path.join(T, 'bin', 'codex') } });
  const PH = `http://${LAN}:${B.port}`;
  const KEY = JSON.parse(fs.readFileSync(path.join(B.mc, 'phone.json'), 'utf8')).key;
  const w0 = await B.work();
  const started = await B.post('/api/workers/start', { work: w0 && w0.id, assistant: 'codex' });
  check('codex_worker_started', started.status === 200 && started.body.assistant === 'codex', JSON.stringify(started));
  const paneId = started.body && started.body.pane;
  const sf = `ravenry:${paneId}`;
  const clog = () => B.clog();

  fs.mkdirSync(path.join(T, 'browser-home'), { recursive: true });
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(T, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' }, ...(process.env.RAVENRY_CHROME ? { executablePath: process.env.RAVENRY_CHROME } : {}) });
  const c = await browser.newContext({ proxy: phoneProxy(standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  // Every card full here, as these checks were written: Seen, still waiting has its own check (seen-web-check.mjs).
  await c.addInitScript(() => { try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ } });
  const p = await c.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const posts = [];
  p.on('request', (r) => { if (r.method() === 'POST' && /\/api\//.test(r.url())) posts.push({ path: new URL(r.url()).pathname, body: r.postData() }); });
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
  const cut = (scope = '#dk') => p.evaluate((q) => {
    const W = document.documentElement.clientWidth;
    const out = [];
    if (document.documentElement.scrollWidth > W + 1) out.push(`page ${document.documentElement.scrollWidth}`);
    for (const el of document.querySelectorAll(`${q} .dk-card, ${q} .dk-card .i-row, ${q} .dk-card button, ${q} .dk-stream, ${q} .dk-stream *, ${q} .tr-st, ${q} .tr-st *`)) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > W + 1 || r.left < -1)) out.push(`${el.className || el.tagName} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    return out;
  }, scope);
  const idle = () => until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working ? w : null; }, 20000);

  // ------------------------------------------------------------ its command's approval
  const card = await until(() => p.$('#dk .dk-card .kd.perm'), 20000);
  check('codex_permission_card_shown', !!card, B.log().slice(-800));
  const cardText = await p.evaluate(() => { const k = document.querySelector('#dk .dk-card .kd.perm'); const a = k && k.closest('.dk-card'); return a ? a.innerText : ''; });
  check('codex_permission_card_words', /Codex asks/.test(cardText) && /Chord detection · Codex/.test(cardText) && /Shell · in …\/Projects\/chord-lab/.test(cardText) && /echo ravenry-probe > probe\.txt/.test(cardText)
    && /Allow once/.test(cardText) && !/for this session/.test(cardText) && !/Edit, then allow/.test(cardText) && /Refuse/.test(cardText) && /Its own request\. Codex runs it itself, as in its terminal; Ravenry runs nothing\./.test(cardText), cardText);
  const look = await p.evaluate(() => { const k = document.querySelector('#dk .dk-card .kd.perm'); const a = k.closest('.dk-card'); const ph = a.querySelector('[data-dk-form="perm-refuse"] textarea'); return { lead: getComputedStyle(k).color, once: getComputedStyle(a.querySelector('[data-dk="perm-once"]')).backgroundColor, ph: ph ? ph.placeholder : '', edit: !!a.querySelector('[data-dk="perm-edit"]') }; });
  check('codex_permission_card_look', look.lead === 'rgb(191, 90, 242)' && look.once === 'rgb(10, 132, 255)' && look.ph === 'Or refuse with a reason' && !look.edit && !(await p.$('#dk .dk-card [data-dk="perm-session"]')), JSON.stringify(look));
  check('codex_permission_card_nothing_cut_412', (await cut()).length === 0, (await cut()).join(' | '));
  await shot('phone-codex-permission-card-412.png', '#dk .dk-card:has(.kd.perm)');
  const n0 = posts.length;
  await p.tap('#dk .dk-card [data-dk="perm-once"]');
  const posted = await until(() => posts.slice(n0).find((x) => x.path === '/api/checkpoints/answer'));
  const accepted = await until(() => clog().find((x) => x.got && x.got.result && x.got.result.decision === 'accept'), 10000);
  const ranIt = await until(() => clog().find((x) => x.ran === 'echo ravenry-probe > probe.txt'), 10000);
  check('codex_allow_once_tapped_reaches_codex', !!posted && !!accepted && !!ranIt && fs.readFileSync(path.join(B.proj, 'probe.txt'), 'utf8').trim() === 'ravenry-probe', JSON.stringify(posted));

  // ------------------------------------------------------------ its file change
  await idle();
  await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'edit notes' });
  const fSel = '#dk .dk-card:has([data-dk="perm-session"])';
  const fCard = await until(() => p.$(fSel), 15000);
  const fText = fCard ? await p.evaluate((q) => document.querySelector(q).innerText, fSel) : '';
  check('codex_file_change_card_words', !!fCard && /Codex asks/.test(fText) && /Write notes\.txt/.test(fText) && /File change · in …\/Projects\/chord-lab · \+1 \u22120/.test(fText) && /notes\.txt/.test(fText) && /Allow once/.test(fText) && /Allow its file changes for this session/.test(fText) && /It stops asking for file changes until this work ends/.test(fText) && /Refuse/.test(fText) && !/Edit, then allow/.test(fText), fText);
  check('codex_file_change_card_nothing_cut_412', (await cut()).length === 0, (await cut()).join(' | '));
  await shot('phone-codex-filechange-card-412.png', fSel);
  await p.tap(`${fSel} [data-dk="perm-session"]`);
  const forSession = await until(() => clog().find((x) => x.got && x.got.result && x.got.result.decision === 'acceptForSession'), 10000);
  const wroteIt = await until(() => fs.existsSync(path.join(B.proj, 'notes.txt')), 10000);
  check('codex_file_change_session_tapped_reaches_codex', !!forSession && !!wroteIt);

  // ------------------------------------------------------------ its question
  await idle();
  await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me twice which tests' });
  const qSel = '#dk .dk-card:has([data-dk="choice"])';
  const qCard = await until(() => p.$(`${qSel} .kd.perm`), 15000);
  const qText = await p.evaluate((q) => { const a = document.querySelector(q); return a ? a.innerText : ''; }, qSel);
  check('codex_question_card_words', !!qCard && /Codex asks/.test(qText) && /Chord detection · Codex/.test(qText) && /Question 1 of 2/.test(qText) && /Which tests should run first\?/.test(qText) && /e2e/.test(qText) && /In a browser, about two minutes\./.test(qText) && /Its own question\. Codex reads your answer as if you typed it in its terminal\./.test(qText), qText);
  check('codex_question_card_nothing_cut_412', (await cut()).length === 0, (await cut()).join(' | '));
  await shot('phone-codex-question-card-412.png', qSel);
  await p.tap(`${qSel} [data-dk="choice"][data-k="1"]`);
  const q2 = await until(async () => { const t = await p.$eval('#dk', (d) => d.innerText).catch(() => ''); return /Question 2 of 2/.test(t) ? t : null; }, 15000);
  const qbox = await until(() => p.$('#dk .dk-card:has(.kd.perm) [data-dk-form="cp-text"] textarea'), 8000);
  if (qbox) { await qbox.fill('dev'); await p.press('#dk .dk-card:has(.kd.perm) [data-dk-form="cp-text"] textarea', 'Enter'); }
  const ans = await until(() => clog().find((x) => x.got && x.got.result && x.got.result.answers && x.got.result.answers.suite), 15000);
  check('codex_question_answers_go_back_together', !!q2 && !!ans && JSON.stringify(ans.got.result.answers) === JSON.stringify({ suite: { answers: ['e2e'] }, branch: { answers: ['dev'] } }), JSON.stringify(ans));

  // ------------------------------------------------------------ a secret
  await idle();
  await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask for a token' });
  // Typed on the app's own screen (the phone's private keyboard), so this page says where: the card, its lead, its note.
  const sSel = '#dk .dk-card[data-check="secret"]';
  const sCard = await until(() => p.evaluate(() => { const a = [...document.querySelectorAll('#dk .dk-card')].find((x) => /Paste the deploy token/.test(x.innerText)); if (a) a.setAttribute('data-check', 'secret'); return !!a; }), 15000);
  const sText = sCard ? await p.evaluate((q) => document.querySelector(q).innerText, sSel) : '';
  check('codex_secret_card_words', !!sCard && /Codex asks/.test(sText) && /Chord detection · Codex/.test(sText) && /Paste the deploy token for the staging server\./.test(sText) && /Its own question\. Your secret goes to Codex and nowhere else; Ravenry keeps no copy\./.test(sText), sText || await p.$eval('#dk', (d) => d.innerText).catch(() => ''));
  check('codex_secret_card_nothing_cut_412', (await cut()).length === 0, (await cut()).join(' | '));
  await shot('phone-codex-secret-card-412.png', sSel);
  const scp = (await B.cards()).find((x) => x.kind === 'secret' && x.state === 'open');
  const sa = await B.answerOnPhone({ id: scp && scp.id, secret: `tok-${crypto.randomBytes(9).toString('hex')}`, by: 'phone' });
  check('codex_secret_from_the_phone_reaches_codex', sa.status === 200 && !!(await until(() => clog().find((x) => x.secretSha), 8000)), sa.text);

  // ------------------------------------------------------------ mid-turn: its calls page, then Steer and Stop in its chat
  await idle();
  await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly' });
  await until(async () => { const w = await B.work(); return w && w.stream && w.stream.working && /^Running npm test/.test((w.stream.now || {}).text || '') ? w : null; }, 20000);
  await p.evaluate(() => { location.hash = '#/desk'; });
  await until(() => p.$('#dk .dk-stream .dk-mv'), 15000);
  await p.tap('#dk .dk-stream .dk-mv');
  const trText = await until(async () => { const t = await p.$eval('#dk-tr', (d) => d.innerText).catch(() => ''); return /Asked: echo ravenry-probe > probe\.txt/.test(t) && /npm test -- --watch=false/.test(t) ? t : null; }, 15000);
  const head = await until(async () => { const t = await p.$eval('#dk-tr-st', (d) => d.innerText).catch(() => ''); return /2% of its 30-day limit/.test(t) ? t : null; }, 10000);
  check('codex_calls_page_from_its_stream', !!trText && /you allowed/.test(trText) && /you answered e2e, dev/.test(trText), trText || await p.$eval('#dk-tr', (d) => d.innerText).catch(() => 'no trace'));
  check('codex_calls_page_head_plan_window', !!head && /gpt-6-luna|GPT-6-Luna/i.test(head) && /14k of 258k/.test(head), head || await p.$eval('#dk-tr-st', (d) => d.innerText).catch(() => 'no head'));
  check('codex_calls_page_nothing_cut_412', (await cut('#dk-tr')).length === 0, (await cut('#dk-tr')).join(' | '));
  await shot('phone-codex-calls-page-412.png');
  await p.tap('#dk-tr .tr-foot [data-dk="chat"]');
  const steerBox = await until(async () => { const t = await p.$eval('#dk-ch-foot', (d) => d.innerText).catch(() => ''); return /It is running npm test\./.test(t) ? t : null; }, 15000);
  const sl = await p.evaluate(() => { const f = document.querySelector('#dk-ch-foot'); const st = f.querySelector('button.steer'); const stop = f.querySelector('.ch-stop'); const say = f.querySelector('[data-dk="chat-stopsay"]'); return { steer: st ? st.innerText.trim() : '', stop: !!stop, say: say ? say.innerText.trim() : '', stopRight: stop ? stop.getBoundingClientRect().right : 0, W: document.documentElement.clientWidth }; });
  check('codex_chat_mid_turn_steer_stop_and_line', !!steerBox && sl.steer === T_('desk.steer') && sl.stop && sl.say === T_('desk.stopAndSay') && sl.stopRight <= sl.W, JSON.stringify(sl) + (steerBox || ''));
  await p.fill('#dk-ch-foot textarea', 'Skip the low E strums');
  await shot('phone-codex-steer-stop-412.png');
  await p.tap('#dk-ch-foot button.steer');
  const steered = await until(() => clog().find((x) => x.got && x.got.method === 'turn/steer' && x.got.params.input[0].text === 'Skip the low E strums'), 10000);
  check('codex_steer_tapped_reaches_the_running_turn', !!steered && !!steered.got.params.expectedTurnId);
  await until(() => p.$('#dk-ch-foot .ch-stop'), 10000);
  await p.tap('#dk-ch-foot .ch-stop');
  const stopped = await until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working && clog().some((x) => x.got && x.got.method === 'turn/interrupt') ? w : null; }, 10000);
  check('codex_stop_tapped_interrupts_the_turn', !!stopped && posts.some((x) => x.path === '/api/workers/stop'));

  // ------------------------------------------------------------ the setting
  // Settings sit under More in the bottom bar (navigation step 3: the Desk's top bar has no menu).
  await p.tap('#bnav [data-pnav="more"]');
  await until(() => p.evaluate(() => !!document.querySelector('#pn-more [data-act="pn-settings"]')), 4000);
  await p.tap('#pn-more [data-act="pn-settings"]');
  const row = await until(() => p.evaluate(() => !!document.getElementById('wc-codex')), 6000);
  await p.evaluate(() => document.getElementById('wc-codex').scrollIntoView({ block: 'center' }));
  const words = row ? await p.evaluate(() => document.getElementById('hs-pop').innerText) : '';
  const off = await p.evaluate(() => document.getElementById('wc-codex') && document.getElementById('wc-codex').getAttribute('aria-checked'));
  check('codex_setting_row_under_claude_off', !!row && off === 'false' && words.includes(T_('wc.label')) && words.includes(T_('wc.codexLabel')) && words.indexOf(T_('wc.label')) < words.indexOf(T_('wc.codexLabel')), words.slice(0, 600));
  await shot('phone-codex-setting-off-412.png');
  await p.tap('#wc-codex');
  const on = await until(async () => { const st = await B.state(); return st.assistants && st.assistants.workerCards && st.assistants.workerCards.codex === true && st.assistants.workerCards.claude === false && await p.evaluate(() => document.getElementById('wc-codex').getAttribute('aria-checked') === 'true') ? st : null; }, 8000);
  check('codex_setting_turned_on_from_the_phone', !!on && (await p.evaluate(() => document.getElementById('wc-codex-sub').textContent)) === T_('wc.onHint'));
  await p.evaluate(() => document.getElementById('wc-codex').scrollIntoView({ block: 'center' }));
  await shot('phone-codex-setting-on-412.png');
  await p.tap('#wc-codex');
  const back = await until(async () => { const st = await B.state(); return st.assistants && st.assistants.workerCards && st.assistants.workerCards.codex === false ? st : null; }, 8000);
  check('codex_setting_turned_off_again_from_the_phone', !!back);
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
