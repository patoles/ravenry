#!/usr/bin/env node
// An OpenCode and an Antigravity CLI worker on cards on the phone (docs/
// WORKERS.md, phase 3 step 5): the phone's pages in a headless Chromium at
// 412 px, dark, through the phone's own port, against hub/tools/
// worker-fixture.mjs's board (a real hub and ravenryd), one board each, with
// a piece of work started on OpenCode's own server (the stand-in hub/tools/
// fake-opencode.mjs) and on Antigravity CLI's ACP (hub/tools/fake-agy.mjs),
// never a model run. The same pictures A as Claude Code's and Codex's, with
// each one's own words and only what each offers:
//
//   - its permission: the permission card A, "OpenCode asks" ("Antigravity
//     CLI asks") in purple, "Chord detection · OpenCode", "Bash · in
//     …/Projects/chord-lab" ("Run command · in ..."), the command, Allow
//     once; OpenCode's "always" as "Allow echo * for this session" (Antigravity
//     CLI offers none, so no such row); no Edit, Refuse, the reason box, "Its
//     own request. ... runs it itself"; Allow once tapped reaches it;
//   - its question: the ask card, Question 1 of 2; an option tapped, then
//     words; both go back together, in its own shape;
//   - its calls page: its calls, your answers among them;
//   - mid-turn in its chat: Steer and Stop (both take words into a running
//     turn, measured); Steer tapped reaches the running turn, Stop tapped ends
//     it;
//   - Settings, Assistant: its row under Claude Code's and Codex's, off, on,
//     off.
// Each screen: nothing past 412, no page errors.
//
//   node tools/worker-more-web-check.mjs [--opencode | --antigravity] [OUT]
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
const OUT = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(APP, '.tmp', 'worker-more-web-check'));
const KINDS = process.argv.includes('--opencode') ? ['opencode'] : process.argv.includes('--antigravity') ? ['antigravity'] : ['opencode', 'antigravity'];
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
const temps = [];

for (const kind of KINDS) await one(kind);
console.log(`\n${passed} passed, ${failed} failed. Pictures in ${OUT}`);
if (!failed) for (const t of temps) { try { fs.rmSync(t, { recursive: true, force: true }); } catch { /* kept */ } }
process.exit(failed ? 1 : 0);

async function one(kind) {
  const NAME = kind === 'opencode' ? 'OpenCode' : 'Antigravity CLI';
  const WHERE = kind === 'opencode' ? 'Bash' : 'Run command';
  fs.mkdirSync(path.join(REPO, 'hub', '.tmp'), { recursive: true });
  const T = fs.mkdtempSync(path.join(REPO, 'hub', '.tmp', `worker-${kind}-web-`));
  temps.push(T);
  const standin = await freePort();
  let B = null, browser = null;
  try {
    B = await startWorkerBoard({ T, bin: BIN, phoneStandin: standin, env: { FAKE_OPENCODE_SLOW_MS: '90000', FAKE_AGY_SLOW_MS: '90000', MC_OPENCODE: kind === 'opencode' ? '1' : '0', MC_ANTIGRAVITY: kind === 'antigravity' ? '1' : '0', MC_ANTIGRAVITY_HOME: path.join(T, 'gemini') } });
    const PH = `http://${LAN}:${B.port}`;
    const KEY = JSON.parse(fs.readFileSync(path.join(B.mc, 'phone.json'), 'utf8')).key;
    const w0 = await B.work();
    const started = await B.post('/api/workers/start', { work: w0 && w0.id, assistant: kind });
    check(`${kind}_worker_started`, started.status === 200 && started.body.assistant === kind, JSON.stringify(started));
    const sf = `ravenry:${started.body && started.body.pane}`;
    const got = () => (kind === 'opencode' ? B.olog() : B.alog()).filter((x) => x.got).map((x) => x.got);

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

    // ------------------------------------------------------------ its permission
    const card = await until(() => p.$('#dk .dk-card .kd.perm'), 20000);
    check(`${kind}_permission_card_shown`, !!card, B.log().slice(-800));
    const cardText = await p.evaluate(() => { const k = document.querySelector('#dk .dk-card .kd.perm'); const a = k && k.closest('.dk-card'); return a ? a.innerText : ''; });
    const lead = `${NAME} asks`;
    check(`${kind}_permission_card_words`, cardText.includes(lead) && cardText.includes(`Chord detection · ${NAME}, ${kind === 'opencode' ? 'DeepSeek V4.1 Flash Free' : 'Gemini 4 Hydrogen'}`) && cardText.includes(`${WHERE} · in …/Projects/chord-lab`) && /echo ravenry-probe > probe\.txt/.test(cardText)
      && /Allow once/.test(cardText) && (kind === 'opencode' ? /for this session/.test(cardText) && /echo \*/.test(cardText) && /It stops asking for echo until this work ends/.test(cardText) : !/for this session/.test(cardText))
      && !/Edit, then allow/.test(cardText) && /Refuse/.test(cardText) && cardText.includes(`Its own request. ${NAME} runs it itself, as in its terminal; Ravenry runs nothing.`), cardText);
    const look = await p.evaluate(() => { const k = document.querySelector('#dk .dk-card .kd.perm'); const a = k.closest('.dk-card'); const ph = a.querySelector('[data-dk-form="perm-refuse"] textarea'); return { lead: getComputedStyle(k).color, once: getComputedStyle(a.querySelector('[data-dk="perm-once"]')).backgroundColor, ph: ph ? ph.placeholder : '', edit: !!a.querySelector('[data-dk="perm-edit"]'), session: !!a.querySelector('[data-dk="perm-session"]') }; });
    check(`${kind}_permission_card_look`, look.lead === 'rgb(191, 90, 242)' && look.once === 'rgb(10, 132, 255)' && look.ph === 'Or refuse with a reason' && !look.edit && look.session === (kind === 'opencode'), JSON.stringify(look));
    check(`${kind}_permission_card_nothing_cut_412`, (await cut()).length === 0, (await cut()).join(' | '));
    await shot(`phone-${kind}-permission-card-412.png`, '#dk .dk-card:has(.kd.perm)');
    const n0 = posts.length;
    await p.tap('#dk .dk-card [data-dk="perm-once"]');
    const posted = await until(() => posts.slice(n0).find((x) => x.path === '/api/checkpoints/answer'));
    const reached = await until(() => got().find((g) => (kind === 'opencode' ? /^\/permission\/.+\/reply$/.test(g.path || '') && g.body.reply === 'once' : g.result && g.result.outcome && g.result.outcome.optionId === 'allow')), 10000);
    const ranIt = await until(() => fs.existsSync(path.join(B.proj, 'probe.txt')) && fs.readFileSync(path.join(B.proj, 'probe.txt'), 'utf8').trim() === 'ravenry-probe', 10000);
    check(`${kind}_allow_once_tapped_reaches_it`, !!posted && !!reached && !!ranIt, JSON.stringify(posted));

    // ------------------------------------------------------------ its question
    await idle();
    await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me twice which tests' });
    const qSel = '#dk .dk-card:has([data-dk="choice"])';
    const qCard = await until(() => p.$(`${qSel} .kd.perm`), 15000);
    const qText = await p.evaluate((q) => { const a = document.querySelector(q); return a ? a.innerText : ''; }, qSel);
    check(`${kind}_question_card_words`, !!qCard && qText.includes(lead) && qText.includes(`Chord detection · ${NAME}`) && /Question 1 of 2/.test(qText) && /Which tests should run first\?/.test(qText) && /e2e/.test(qText) && (kind !== 'opencode' || /In a browser, about two minutes\./.test(qText)) && qText.includes(`Its own question. ${NAME} reads your answer as if you typed it in its terminal.`), qText);
    check(`${kind}_question_card_nothing_cut_412`, (await cut()).length === 0, (await cut()).join(' | '));
    await shot(`phone-${kind}-question-card-412.png`, qSel);
    await p.tap(`${qSel} [data-dk="choice"][data-k="1"]`);
    const q2 = await until(async () => { const t = await p.$eval('#dk', (d) => d.innerText).catch(() => ''); return /Question 2 of 2/.test(t) ? t : null; }, 15000);
    const qbox = await until(() => p.$('#dk .dk-card:has(.kd.perm) [data-dk-form="cp-text"] textarea'), 8000);
    if (qbox) { await qbox.fill('dev'); await p.press('#dk .dk-card:has(.kd.perm) [data-dk-form="cp-text"] textarea', 'Enter'); }
    const ans = await until(() => got().find((g) => (kind === 'opencode' ? /^\/question\/.+\/reply$/.test(g.path || '') : g.result && g.result.action === 'accept')), 15000);
    // "dev" typed is its option "dev": Antigravity CLI takes the option's value.
    const want = kind === 'opencode' ? JSON.stringify([['e2e'], ['dev']]) : JSON.stringify({ q1: '2', q2: '2' });
    check(`${kind}_question_answers_go_back_together`, !!q2 && !!ans && JSON.stringify(kind === 'opencode' ? ans.body.answers : ans.result.content) === want, JSON.stringify(ans));

    // ------------------------------------------------------------ mid-turn: its calls page, then Steer and Stop in its chat
    await idle();
    await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly' });
    const tc = await until(async () => (await B.cards()).find((x) => x.kind === 'permission' && x.state === 'open' && /npm test/.test(x.permission.command || '')) || null, 15000);
    await B.post('/api/checkpoints/answer', { id: tc && tc.id, approve: true, allow: 'once', by: 'phone' });
    await until(async () => { const w = await B.work(); return w && w.stream && w.stream.working && !w.stream.asks && /^Running npm test/.test((w.stream.now || {}).text || '') ? w : null; }, 20000);
    await p.evaluate(() => { location.hash = '#/desk'; });
    await until(() => p.$('#dk .dk-stream .dk-mv'), 15000);
    await p.tap('#dk .dk-stream .dk-mv');
    const trText = await until(async () => { const t = await p.$eval('#dk-tr', (d) => d.innerText).catch(() => ''); return /Asked: echo ravenry-probe > probe\.txt/.test(t) && /Asked: npm test/.test(t) && /npm test -- --watch=false/.test(t) ? t : null; }, 15000);
    check(`${kind}_calls_page_from_its_stream`, !!trText && /you allowed/.test(trText) && /you answered e2e, dev/.test(trText), trText || await p.$eval('#dk-tr', (d) => d.innerText).catch(() => 'no trace'));
    check(`${kind}_calls_page_nothing_cut_412`, (await cut('#dk-tr')).length === 0, (await cut('#dk-tr')).join(' | '));
    // Its head: its model by its own name, and the cards chip whole after it (a long name gives way, never the chip).
    const hd = await p.evaluate(() => { const st = document.querySelector('#dk-tr-st .tr-st'); const chip = st && st.querySelector('.dk-chip'); const m = st && st.querySelector('span.m'); return { text: st ? st.innerText : '', chipWhole: !!chip && chip.scrollWidth <= chip.clientWidth + 1 && chip.getBoundingClientRect().right <= document.documentElement.clientWidth, model: m ? m.textContent : '' }; });
    check(`${kind}_calls_page_head_model_and_chip`, hd.chipWhole && hd.model === (kind === 'opencode' ? 'DeepSeek V4.1 Flash Free' : 'Gemini 4 Hydrogen'), JSON.stringify(hd));
    await shot(`phone-${kind}-calls-page-412.png`);
    await p.tap('#dk-tr .tr-foot [data-dk="chat"]');
    const steerBox = await until(async () => { const t = await p.$eval('#dk-ch-foot', (d) => d.innerText).catch(() => ''); return /It is running npm test\./.test(t) ? t : null; }, 15000);
    const sl = await p.evaluate(() => { const f = document.querySelector('#dk-ch-foot'); const st = f.querySelector('button.steer'); const stop = f.querySelector('.ch-stop'); const say = f.querySelector('[data-dk="chat-stopsay"]'); return { steer: st ? st.innerText.trim() : '', stop: !!stop, say: say ? say.innerText.trim() : '', stopRight: stop ? stop.getBoundingClientRect().right : 0, W: document.documentElement.clientWidth }; });
    check(`${kind}_chat_mid_turn_steer_stop_and_line`, !!steerBox && sl.steer === T_('desk.steer') && sl.stop && sl.say === T_('desk.stopAndSay') && sl.stopRight <= sl.W, JSON.stringify(sl) + (steerBox || ''));
    await p.fill('#dk-ch-foot textarea', 'Skip the low E strums');
    await shot(`phone-${kind}-steer-stop-412.png`);
    await p.tap('#dk-ch-foot button.steer');
    const steered = await until(() => got().find((g) => (kind === 'opencode' ? /prompt_async$/.test(g.path || '') && g.body.parts[0].text === 'Skip the low E strums' : g.method === 'session/prompt' && g.params.prompt[0].text === 'Skip the low E strums')), 10000);
    check(`${kind}_steer_tapped_reaches_the_running_turn`, !!steered);
    await until(() => p.$('#dk-ch-foot .ch-stop'), 10000);
    await p.tap('#dk-ch-foot .ch-stop');
    const stopped = await until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working && got().some((g) => (kind === 'opencode' ? /\/abort$/.test(g.path || '') : g.method === 'session/cancel')) ? w : null; }, 10000);
    check(`${kind}_stop_tapped_ends_the_turn`, !!stopped && posts.some((x) => x.path === '/api/workers/stop'));

    // ------------------------------------------------------------ the setting
    // Settings sit under More in the bottom bar (navigation step 3: the Desk's top bar has no menu).
    await p.tap('#bnav [data-pnav="more"]');
    await until(() => p.evaluate(() => !!document.querySelector('#pn-more [data-act="pn-settings"]')), 4000);
    await p.tap('#pn-more [data-act="pn-settings"]');
    const id = `wc-${kind}`;
    const row = await until(() => p.evaluate((i) => !!document.getElementById(i), id), 6000);
    await p.evaluate((i) => document.getElementById(i).scrollIntoView({ block: 'center' }), id);
    const words = row ? await p.evaluate(() => document.getElementById('hs-pop').innerText) : '';
    const label = T_(kind === 'opencode' ? 'wc.opencodeLabel' : 'wc.antigravityLabel');
    const off = await p.evaluate((i) => document.getElementById(i) && document.getElementById(i).getAttribute('aria-checked'), id);
    check(`${kind}_setting_row_under_the_others_off`, !!row && off === 'false' && words.includes(T_('wc.label')) && words.includes(T_('wc.codexLabel')) && words.includes(label) && words.indexOf(T_('wc.codexLabel')) < words.indexOf(label), words.slice(0, 700));
    await shot(`phone-${kind}-setting-off-412.png`);
    await p.tap(`#${id}`);
    const on = await until(async () => { const st = await B.state(); return st.assistants && st.assistants.workerCards && st.assistants.workerCards[kind] === true && st.assistants.workerCards.claude === false && await p.evaluate((i) => document.getElementById(i).getAttribute('aria-checked') === 'true', id) ? st : null; }, 8000);
    check(`${kind}_setting_turned_on_from_the_phone`, !!on && (await p.evaluate((i) => document.getElementById(`${i}-sub`).textContent, id)) === T_('wc.onHint'));
    await p.evaluate((i) => document.getElementById(i).scrollIntoView({ block: 'center' }), id);
    await shot(`phone-${kind}-setting-on-412.png`);
    await p.tap(`#${id}`);
    const back = await until(async () => { const st = await B.state(); return st.assistants && st.assistants.workerCards && st.assistants.workerCards[kind] === false ? st : null; }, 8000);
    check(`${kind}_setting_turned_off_again_from_the_phone`, !!back);
    check(`${kind}_no_page_errors`, errors.length === 0, errors.join(' | '));
  } catch (e) {
    check(`${kind}_ran_to_the_end`, false, e.stack || e.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (B) B.stop();
  }
}
