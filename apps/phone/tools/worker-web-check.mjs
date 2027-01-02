#!/usr/bin/env node
// A worker on cards on the phone (docs/WORKERS.md, phase 3 step 1; the card,
// permission and trace pictures A): the hub's board at a phone's 412 x 915,
// in headless Chromium, signed in as a phone on the Mac's Wi-Fi
// (hub/tools/as-phone.mjs), on hub/tools/worker-fixture.mjs's board: a real
// ravenryd and a stand-in `claude` replaying the streams recorded from the
// real Claude Code, never a model run. By the person's taps, with what lands
// at the hub and the worker:
//
//   - `ravenry work start --stream Chord` (the tree's ravenry): its request
//     is the permission card A in Your calls: "Claude Code asks" in purple,
//     the work and who asks, what it asks, "Bash · in …/Projects/chord-lab"
//     over the command, Allow once (blue), Allow `echo ravenry-probe *` for
//     this session (its rule in code type and what it means), Edit then
//     allow, Refuse, the "Or refuse with a reason" box, "Its own request."
//     under it; nothing cut at 412, nothing past the screen;
//   - Allow once, tapped: the hub gets it, the worker ran the command, the
//     card goes to one line;
//   - the chat's words reach the worker through its stream (never typed);
//   - working, its Moving line A: the cards chip, its Now line from the
//     stream (Running and the command in code type, its seconds), Open in
//     terminal under the row;
//   - Open in terminal, tapped: its terminal runs on the same session, and
//     the line says terminal, "You took it over at hh:mm. Its cards wait
//     until you give it back.", Back to cards; Back to cards, tapped: the
//     stream again, the cards chip;
//   - Edit, then allow: its box holds the command; edited and sent, the
//     edited command is the one that runs; a reason typed in the box
//     refuses with it.
// Step 2 (the steer and trace pictures A, the question card):
//   - its line, tapped, opens its calls page from its stream: the cards
//     chip in its head, its calls with "Asked: echo ravenry-probe > probe.txt
//     you allowed" among them, Open in terminal and Say something in its
//     chat at its foot;
//   - its chat mid-turn: "It is running npm test." over the box with Stop
//     and say this, Send become the blue Steer, the red Stop beside the box;
//     words steered reach the running turn (the stand-in takes them into it);
//   - Open in terminal mid-turn asks first ("It is working. Stop it and open
//     its terminal?"), in the Desk's own confirm; Cancel keeps it, the go
//     opens its terminal;
//   - its own question: the ask card with "Claude Code asks" in purple,
//     Question 1 of 2, each option with what it means, "Its own question."
//     under it; an option tapped, then words for the second, go back
//     together; Stop beside the box interrupts a turn, and Stop and say this
//     sends the box's words after it, never steered into the stopped turn.
// Step 3: its question whose options have previews, as a pick card with its
// own lead, picked by a tap; "Claude Code workers run on cards" in the
// phone's Settings, off, then on and off again by taps.
// Pictures in OUT (412 wide, dark): the permission card, the working line,
// the line taken over, the calls page, the chat mid-turn, the confirm, the
// question card, and the pane's log and its terminal (ravenry shot).
//
//   node tools/worker-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lanAddress, phoneProxy, freePort } from '../../../hub/tools/as-phone.mjs';
import { startWorkerBoard, until } from '../../../hub/tools/worker-fixture.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const REPO = path.resolve(APP, '..', '..');
const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'worker-web-check'));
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
const T = fs.mkdtempSync(path.join(REPO, 'hub', '.tmp', 'worker-web-'));
const standin = await freePort();
let B = null, browser = null;
try {
  B = await startWorkerBoard({ T, bin: BIN, phoneStandin: standin, env: { FAKE_STREAM_SLOW_MS: '90000' } });
  const PH = `http://${LAN}:${B.port}`;
  const KEY = JSON.parse(fs.readFileSync(path.join(B.mc, 'phone.json'), 'utf8')).key;
  const started = B.cli(['work', 'start', '--stream', 'Chord']);
  check('ravenry_work_start_stream', started.code === 0, started.out);
  const paneId = (started.out.match(/in pane (p\w+)/) || [])[1];
  const w0 = await B.work();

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
      // The element's place on the page, then the page cut there (the Desk draws again each second while it works).
      const box = await p.evaluate((q) => { const el = document.querySelector(q); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8), width: Math.min(document.documentElement.clientWidth, r.width + 16), height: r.height + 16 }; }, sel);
      if (box) { await sleep(200); await p.screenshot({ path: f, clip: box }); return f; }
    }
    await p.screenshot({ path: f });
    return f;
  };
  // Nothing past the screen's right edge: no page scroll sideways, every card, row and button inside 412.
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

  // ------------------------------------------------------------ the permission card
  const card = await until(() => p.$('#dk .dk-card .kd.perm'), 20000);
  check('permission_card_shown', !!card, B.log().slice(-800));
  const cardText = await p.evaluate(() => { const k = document.querySelector('#dk .dk-card .kd.perm'); const a = k && k.closest('.dk-card'); return a ? a.innerText : ''; });
  check('permission_card_words', /Claude Code asks/.test(cardText) && /chord-lab/.test(cardText) && /Chord detection · Claude Code/.test(cardText) && /Write probe text to probe\.txt/.test(cardText)
    && /Bash · in …\/Projects\/chord-lab/.test(cardText) && /echo ravenry-probe > probe\.txt/.test(cardText) && /Allow once/.test(cardText) && /Allow echo ravenry-probe \* for this session/.test(cardText)
    && /It stops asking for echo ravenry-probe until this work ends/.test(cardText) && /Edit, then allow/.test(cardText) && /Refuse/.test(cardText) && /Its own request\. Claude Code runs it itself, as in its terminal; Ravenry runs nothing\./.test(cardText), cardText);
  const look = await p.evaluate(() => {
    const k = document.querySelector('#dk .dk-card .kd.perm');
    const a = k.closest('.dk-card');
    const once = a.querySelector('[data-dk="perm-once"]');
    const rule = a.querySelector('[data-dk="perm-session"] code');
    const ph = a.querySelector('[data-dk-form="perm-refuse"] textarea');
    return { lead: getComputedStyle(k).color, once: getComputedStyle(once).backgroundColor, rule: rule ? getComputedStyle(rule).fontFamily : '', ph: ph ? ph.placeholder : '', own: getComputedStyle(a.querySelector('.dk-own')).backgroundColor };
  });
  check('permission_card_look', look.lead === 'rgb(191, 90, 242)' && look.once === 'rgb(10, 132, 255)' && /mono|Menlo/i.test(look.rule) && look.ph === 'Or refuse with a reason' && /rgba\(191, 90, 242/.test(look.own), JSON.stringify(look));
  check('permission_card_nothing_cut_412', (await cut()).length === 0, (await cut()).join(' | '));
  await shot('phone-permission-card-412.png', '#dk .dk-card:has(.kd.perm)');

  // ------------------------------------------------------------ the chat, through the stream
  // A tap on the card's head opens its session's chat; words said there while the card is open wait for its answer.
  const sf = `ravenry:${paneId}`;
  await p.tap('#dk .dk-card:has(.kd.perm) .dk-hd');
  const chatBox = await until(() => p.$('#dk-ch-foot textarea'), 10000);
  if (chatBox) { await chatBox.fill('run the tests slowly'); await p.press('#dk-ch-foot textarea', 'Enter'); }
  const sentAt = await until(() => /run the tests slowly/.test(B.screen(paneId)), 10000);
  check('chat_words_wait_for_the_card', !!chatBox && !!sentAt && !B.flog().some((x) => x.got && x.got.type === 'user' && x.got.message.content === 'run the tests slowly'), chatBox ? B.screen(paneId).slice(-600) : 'no chat box');
  // The Desk tab in the bottom bar: back to the Desk from its chat.
  await p.tap('[data-pnav="desk"]');
  await until(() => p.$('#dk .dk-card [data-dk="perm-once"]'), 10000);

  // ------------------------------------------------------------ Allow once
  const n0 = posts.length;
  await p.tap('#dk .dk-card [data-dk="perm-once"]');
  const posted = await until(() => posts.slice(n0).find((x) => x.path === '/api/checkpoints/answer'));
  check('allow_once_posted', !!posted && JSON.parse(posted.body).approve === true && JSON.parse(posted.body).allow === 'once', JSON.stringify(posted));
  const ran = await until(() => B.flog().find((x) => x.ran === 'echo ravenry-probe > probe.txt'));
  check('allow_once_ran_in_the_worker', !!ran && fs.readFileSync(path.join(B.proj, 'probe.txt'), 'utf8').trim() === 'ravenry-probe');
  const sent = await until(() => p.$eval('#dk', (d) => d.innerText.includes('Allowed once')).catch(() => false));
  check('allow_once_card_one_line', !!sent);

  const viaChat = await until(() => B.flog().find((x) => x.got && x.got.type === 'user' && x.got.message.content === 'run the tests slowly'), 10000);
  const order = B.flog().findIndex((x) => x.got && x.got.type === 'control_response') < B.flog().findIndex((x) => x.got && x.got.type === 'user' && x.got.message.content === 'run the tests slowly');
  check('chat_reaches_worker_through_stream_after_the_answer', !!viaChat && order && !(await B.dc.request('pane.inputs', { pane: paneId }).then((r) => (r.inputs || []).some((x) => /tests slowly/.test(JSON.stringify(x)))).catch(() => false)));
  await p.evaluate(() => { location.hash = '#/desk'; });

  // ------------------------------------------------------------ the working line A
  const line = await until(async () => { const t = await p.$eval('#dk', (d) => { const s = d.querySelector('.dk-stream'); return s ? s.innerText : ''; }).catch(() => ''); return /Running npm test -- --watch=false/.test(t) ? t : null; }, 20000);
  check('stream_line_cards_chip_now_link', !!line && new RegExp(`\\b${T_('desk.chipCards')}\\b`).test(line) && /Running npm test -- --watch=false/.test(line) && /\d+ s/.test(line) && line.includes(T_('desk.openInTerminal')), line || await p.$eval('#dk', (d) => d.innerText).catch(() => ''));
  const lineLook = await p.evaluate(() => { const s = document.querySelector('.dk-stream'); const code = s.querySelector('.snow code'); const chip = s.querySelector('.dk-chip'); return { code: code ? getComputedStyle(code).fontFamily : '', chip: chip ? getComputedStyle(chip).color : '', now: getComputedStyle(s.querySelector('.snow')).color }; });
  check('stream_line_look', /mono|Menlo/i.test(lineLook.code) && lineLook.chip === 'rgb(10, 132, 255)' && lineLook.now === 'rgb(10, 132, 255)', JSON.stringify(lineLook));
  check('stream_line_nothing_cut_412', (await cut()).length === 0, (await cut()).join(' | '));
  await shot('phone-worker-card-412.png', '#dk .dk-stream');
  await shot('phone-desk-working-412.png');
  // The pane's live log, as the daemon draws it.
  try { execFileSync(BIN, ['shot', paneId, '--socket', B.sock, '-o', path.join(OUT, 'pane-live-log.png')], { env: B.denv }); } catch (e) { check('pane_log_shot', false, e.message); }

  // ------------------------------------------------------------ step 2: its calls page from its stream
  await p.tap('#dk .dk-stream .dk-mv');
  const trText = await until(async () => { const t = await p.$eval('#dk-tr', (d) => d.innerText).catch(() => ''); return /Asked: echo ravenry-probe > probe\.txt/.test(t) && /npm test -- --watch=false/.test(t) ? t : null; }, 15000);
  check('calls_page_from_its_stream', !!trText && /you allowed/.test(trText) && trText.includes(T_('desk.openInTerminal')) && trText.includes(T_('ptrace.sayInChat')), trText || await p.$eval('#dk-tr', (d) => d.innerText).catch(() => 'no trace'));
  const trLook = await p.evaluate(() => { const st = document.querySelector('#dk-tr-st .dk-chip'); const a = [...document.querySelectorAll('#dk-tr .tr-c')].find((x) => /Asked:/.test(x.innerText)); return { chip: st ? st.innerText.trim() : '', mark: a ? getComputedStyle(a.querySelector('.g')).color : '', res: a ? getComputedStyle(a.querySelector('.res')).color : '' }; });
  check('calls_page_chip_and_marks', trLook.chip === T_('desk.chipCards') && trLook.mark === 'rgb(191, 90, 242)' && trLook.res === 'rgb(255, 159, 10)', JSON.stringify(trLook));
  await shot('phone-calls-page-412.png');

  // ------------------------------------------------------------ step 2: Steer and Stop in its chat, mid-turn
  await p.tap('#dk-tr .tr-foot [data-dk="chat"]');
  const steerBox = await until(async () => { const t = await p.$eval('#dk-ch-foot', (d) => d.innerText).catch(() => ''); return /It is running npm test\./.test(t) ? t : null; }, 15000);
  const sl = await p.evaluate(() => { const f = document.querySelector('#dk-ch-foot'); const st = f.querySelector('button.steer'); const stop = f.querySelector('.ch-stop'); const say = f.querySelector('[data-dk="chat-stopsay"]'); return { steer: st ? st.innerText.trim() : '', steerBg: st ? getComputedStyle(st).backgroundColor : '', stop: !!stop, stopSq: stop ? getComputedStyle(stop.querySelector('span')).backgroundColor : '', say: say ? say.innerText.trim() : '', stopRight: stop ? stop.getBoundingClientRect().right : 0, W: document.documentElement.clientWidth }; });
  check('chat_mid_turn_steer_stop_and_line', !!steerBox && sl.steer === T_('desk.steer') && sl.steerBg === 'rgb(10, 132, 255)' && sl.stop && sl.stopSq === 'rgb(255, 105, 97)' && sl.say === T_('desk.stopAndSay') && sl.stopRight <= sl.W, JSON.stringify(sl) + (steerBox || ''));
  await p.fill('#dk-ch-foot textarea', 'Skip the low E strums, that recording clips');
  await shot('phone-steer-stop-midturn-412.png');
  const n5 = posts.length;
  await p.tap('#dk-ch-foot button.steer');
  const stPost = await until(() => posts.slice(n5).find((x) => x.path === '/api/desk/reply'));
  const steeredIn = await until(() => B.flog().find((x) => x.steered === 'Skip the low E strums, that recording clips'), 10000);
  check('steer_tapped_reaches_the_running_turn', !!stPost && !!steeredIn, JSON.stringify(stPost));
  await p.tap('[data-pnav="desk"]');
  await until(() => p.$('#dk .dk-stream [data-dk="takeover"]'), 10000);

  // ------------------------------------------------------------ step 2: Open in terminal asks first while it works
  await p.tap('#dk .dk-stream [data-dk="takeover"]');
  const ask = await until(async () => { const t = await p.$eval('#dk .dk-stream', (d) => d.innerText).catch(() => ''); return t.includes(T_('desk.takeoverSay')) ? t : null; }, 8000);
  check('open_in_terminal_mid_turn_asks_first', !!ask && ask.includes(T_('desk.takeoverGo')) && ask.includes(T_('desk.cancel')) && !B.flog().some((x) => x.mode === 'tui') && !posts.some((x) => x.path === '/api/workers/takeover'), ask || '');
  check('confirm_nothing_cut_412', (await cut()).length === 0, (await cut()).join(' | '));
  await shot('phone-open-in-terminal-confirm-412.png', '#dk .dk-stream');
  await p.tap('#dk .dk-stream [data-dk="takeover-go-cancel"]');
  const kept = await until(async () => { const t = await p.$eval('#dk .dk-stream', (d) => d.innerText).catch(() => ''); return !t.includes(T_('desk.takeoverSay')) && t.includes(T_('desk.openInTerminal')) ? t : null; }, 5000);
  check('confirm_cancel_keeps_it_on_cards', !!kept && !posts.some((x) => x.path === '/api/workers/takeover'));
  await p.tap('#dk .dk-stream [data-dk="takeover"]');
  await until(() => p.$('#dk .dk-stream [data-dk="takeover-go"]'), 5000);

  // ------------------------------------------------------------ Open in terminal
  const n1 = posts.length;
  await p.tap('#dk .dk-stream [data-dk="takeover-go"]');
  const tk = await until(() => posts.slice(n1).find((x) => x.path === '/api/workers/takeover'));
  const tui = await until(() => B.flog().find((x) => x.mode === 'tui'), 15000);
  check('open_in_terminal_tapped_runs_its_tui', !!tk && JSON.parse(tk.body).work === w0.id && !!tui && tui.argv[0] === '--resume', JSON.stringify(tk));
  const took = await until(async () => { const t = await p.$eval('#dk', (d) => { const s = d.querySelector('.dk-stream'); return s ? s.innerText : ''; }).catch(() => ''); return t.includes(T_('desk.backToCards')) ? t : null; }, 15000);
  check('taken_over_line_terminal_chip_words_link', !!took && new RegExp(`\\b${T_('desk.chipTerminal')}\\b`).test(took) && /You took it over at \d\d:\d\d\. Its cards wait until you give it back\./.test(took), took || '');
  check('taken_over_nothing_cut_412', (await cut()).length === 0, (await cut()).join(' | '));
  await shot('phone-worker-taken-over-412.png', '#dk .dk-stream');
  await until(() => /resumed/.test(B.screen(paneId)), 8000);
  try { execFileSync(BIN, ['shot', paneId, '--socket', B.sock, '-o', path.join(OUT, 'pane-terminal-after-open.png')], { env: B.denv }); } catch (e) { check('pane_tui_shot', false, e.message); }

  // ------------------------------------------------------------ Back to cards
  const n2 = posts.length;
  await p.tap('#dk .dk-stream [data-dk="handback"]');
  const hb = await until(() => posts.slice(n2).find((x) => x.path === '/api/workers/handback'));
  const back = await until(() => B.flog().filter((x) => x.mode === 'print').length >= 2, 20000);
  // Given back and at rest, its row is under Idle, folded: opened here.
  const cardsAgain = await until(async () => { await p.$eval('#dk [data-dk="idle-fold"][aria-expanded="false"]', (b) => b.click()).catch(() => {}); const t = await p.$eval('#dk', (d) => { const s = d.querySelector('.dk-stream'); return s ? s.innerText : ''; }).catch(() => ''); return t.includes(T_('desk.openInTerminal')) ? t : null; }, 15000);
  check('back_to_cards_tapped_resumes_stream', !!hb && !!back && !!cardsAgain, JSON.stringify(hb));

  // ------------------------------------------------------------ Edit, then allow; refuse with a reason
  const re = await until(async () => { const r = await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'probe: edit me' }); return r.status === 200 ? r : null; }, 15000);
  const editCard = await until(() => p.$('#dk .dk-card [data-dk="perm-edit"]'), 15000);
  check('edit_card_shown', !!re && !!editCard, `${JSON.stringify(re)} ${JSON.stringify(B.flog().slice(-4))} ${B.screen(paneId).slice(-500)}`);
  await p.tap('#dk .dk-card [data-dk="perm-edit"]');
  const box = await until(() => p.$('#dk [data-dk-form="perm-edit"] textarea'));
  const held = box ? await box.inputValue() : '';
  check('edit_box_holds_the_command', held === 'echo ravenry-probe > probe.txt', held);
  await shot('phone-permission-edit-412.png', '#dk .dk-card:has([data-dk-form="perm-edit"])');
  if (box) { await box.fill('echo phone-edited > probe.txt'); await p.press('#dk [data-dk-form="perm-edit"] textarea', 'Enter'); }
  const ranEdit = await until(() => B.flog().find((x) => x.ran === 'echo phone-edited > probe.txt'), 15000);
  check('edit_then_allow_runs_the_edit', !!ranEdit && fs.readFileSync(path.join(B.proj, 'probe.txt'), 'utf8').trim() === 'phone-edited');
  await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'probe: refuse me' });
  const rbox = await until(() => p.$('#dk .dk-card [data-dk-form="perm-refuse"] textarea'), 15000);
  if (rbox) { await rbox.fill('not on this branch'); await p.press('#dk .dk-card [data-dk-form="perm-refuse"] textarea', 'Enter'); }
  const refused = await until(() => B.flog().find((x) => x.refused != null && /not on this branch/.test(x.refused)), 15000);
  check('refuse_with_a_reason_reaches_worker', !!refused);

  // ------------------------------------------------------------ step 2: its own question
  await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask me twice which tests' });
  const qCard = await until(() => p.$('#dk .dk-card:has([data-dk="choice"]) .kd.perm'), 15000);
  const qText = await p.evaluate(() => { const k = document.querySelector('#dk .dk-card:has([data-dk="choice"]) .kd.perm'); const a = k && k.closest('.dk-card'); return a ? a.innerText : ''; });
  check('question_card_words', !!qCard && /Claude Code asks/.test(qText) && /Chord detection · Claude Code/.test(qText) && /Question 1 of 2/.test(qText) && /Which tests should run first\?/.test(qText) && /smoke/.test(qText) && /Run the smoke tests first/.test(qText) && /Its own question\. Claude Code reads your answer as if you typed it in its terminal\./.test(qText), qText);
  // Its option Claude Code marked "(Recommended)": the words cut, its letter blue and the line under the question.
  const qRec = await p.evaluate(() => { const k = document.querySelector('#dk .dk-card:has([data-dk="choice"]) .kd.perm'); const a = k && k.closest('.dk-card'); const l = a && a.querySelector('.rline'); return a ? { line: l ? l.innerText.replace(/\s+/g, ' ').trim() : null, blue: [...a.querySelectorAll('[data-dk="choice"] .k')].map((x) => x.classList.contains('rk')), words: [...a.querySelectorAll('[data-dk="choice"] .t')].map((x) => x.childNodes[0].textContent.trim()) } : null; });
  check('question_recommended_mark', !!qRec && qRec.line === 'C Recommended: smoke.' && qRec.blue.join() === 'false,false,true' && qRec.words[2] === 'smoke', JSON.stringify(qRec));
  const qLook = await p.evaluate(() => { const k = document.querySelector('#dk .dk-card:has([data-dk="choice"]) .kd.perm'); const a = k.closest('.dk-card'); const ph = a.querySelector('[data-dk-form="cp-text"] textarea'); return { lead: getComputedStyle(k).color, own: getComputedStyle(a.querySelector('.dk-own')).backgroundColor, ph: ph ? ph.placeholder : '' }; });
  check('question_card_look', qLook.lead === 'rgb(191, 90, 242)' && /rgba\(191, 90, 242/.test(qLook.own) && qLook.ph === 'Something else? Type it here', JSON.stringify(qLook));
  check('question_card_nothing_cut_412', (await cut()).length === 0, (await cut()).join(' | '));
  await shot('phone-question-card-412.png', '#dk .dk-card:has([data-dk="choice"])');
  await p.tap('#dk .dk-card:has(.kd.perm) [data-dk="choice"][data-k="2"]');
  const q2 = await until(async () => { const t = await p.$eval('#dk', (d) => d.innerText).catch(() => ''); return /Question 2 of 2/.test(t) ? t : null; }, 15000);
  check('question_option_tapped_then_the_second', !!q2, '');
  const qbox = await until(() => p.$('#dk .dk-card:has(.kd.perm) [data-dk-form="cp-text"] textarea'), 8000);
  if (qbox) { await qbox.fill('dev'); await p.press('#dk .dk-card:has(.kd.perm) [data-dk-form="cp-text"] textarea', 'Enter'); }
  const qans = await until(() => B.flog().find((x) => x.answered), 15000);
  check('question_answers_go_back_together', !!qans && qans.answered['Which tests should run first?'] === 'smoke (Recommended)' && qans.answered['Which branch should they run on?'] === 'dev', JSON.stringify(qans));

  // ------------------------------------------------------------ step 2: Stop, and Stop and say this, from its chat
  await until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working ? w : null; }, 15000);
  await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly again' });
  await until(async () => { const w = await B.work(); return w && w.stream && w.stream.working && /^Running/.test((w.stream.now || {}).text || '') ? w : null; }, 15000);
  await p.evaluate((k) => { location.hash = `#/desk/trace/${encodeURIComponent(k)}`; }, `chord-lab/${sf}`);
  await p.reload();
  await until(() => p.$('#dk-tr .tr-foot [data-dk="chat"]'), 10000);
  await p.tap('#dk-tr .tr-foot [data-dk="chat"]');
  await until(() => p.$('#dk-ch-foot .ch-stop'), 15000);
  const intr0 = B.flog().filter((x) => x.got && x.got.type === 'control_request' && x.got.request.subtype === 'interrupt').length;
  await p.tap('#dk-ch-foot .ch-stop');
  const stoppedT = await until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working && B.flog().filter((x) => x.got && x.got.type === 'control_request' && x.got.request.subtype === 'interrupt').length > intr0 ? w : null; }, 10000);
  check('stop_tapped_interrupts_the_turn', !!stoppedT && posts.some((x) => x.path === '/api/workers/stop'), JSON.stringify(posts.slice(-3)));
  await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'run the tests slowly once more' });
  await until(() => p.$('#dk-ch-foot .ch-stop'), 15000);
  await p.fill('#dk-ch-foot textarea', 'Say pineapple');
  await p.tap('#dk-ch-foot [data-dk="chat-stopsay"]');
  const pine = await until(() => B.flog().find((x) => x.got && x.got.type === 'user' && x.got.message.content === 'Say pineapple'), 10000);
  check('stop_and_say_this_sends_the_words_after_the_stop', !!pine && !B.flog().some((x) => x.steered === 'Say pineapple'), JSON.stringify(posts.slice(-2)));

  // ------------------------------------------------------------ step 3: a question whose options have previews
  // A pick card with its own lead ("Claude Code asks" in purple), each option a picture of its preview with what it
  // means, its own words allowed, "Its own question." under it; a row tapped picks it, and the option goes back.
  await until(async () => { const w = await B.work(); return w && w.stream && !w.stream.working ? w : null; }, 20000);
  const pkAsk = await B.post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text: 'ask with previews which readout' });
  const pkAtHub = await until(async () => (await B.cards()).find((c) => c.kind === 'pick' && c.state === 'open' && c.question) || null, 20000);
  check('preview_pick_at_the_hub', !!pkAtHub, JSON.stringify(pkAsk) + JSON.stringify((await B.cards()).filter((c) => c.state === 'open').map((c) => [c.kind, c.title])) + JSON.stringify(B.flog().slice(-4)));
  // The Desk tab in the bottom bar: back to the Desk from its chat.
  await p.tap('[data-pnav="desk"]');
  const pkSel = '#dk .dk-card:has([data-dk="pick"])';
  const pkCard = await until(() => p.$(`${pkSel} .kd.perm`), 20000);
  const pkText = await p.evaluate((q) => { const a = document.querySelector(q); return a ? a.innerText : ''; }, pkSel);
  check('preview_pick_card_words', !!pkCard && /Claude Code asks/.test(pkText) && /Chord detection · Claude Code/.test(pkText) && /Which chord readout\?/.test(pkText) && /Letters/.test(pkText) && /Diagram/.test(pkText) && /Six strings, the frets lit/.test(pkText) && /Its own question\./.test(pkText), pkText);
  const pics = await until(() => p.evaluate((q) => { const im = [...document.querySelectorAll(`${q} .dk-pic img`)]; return im.length === 3 && im.every((i) => i.complete && i.naturalWidth > 0) ? im.length : null; }, pkSel), 30000);
  check('preview_pick_pictures', pics === 3, await p.evaluate((q) => [...document.querySelectorAll(`${q} .dk-pic img`)].map((i) => `${i.src} ${i.naturalWidth}`).join(' | '), pkSel));
  const pkLook = await p.evaluate((q) => { const a = document.querySelector(q); const k = a.querySelector('.kd.perm'); const own = a.querySelector('.dk-own'); return { lead: getComputedStyle(k).color, own: own ? getComputedStyle(own).backgroundColor : '' }; }, pkSel);
  check('preview_pick_look', pkLook.lead === 'rgb(191, 90, 242)' && /rgba\(191, 90, 242/.test(pkLook.own), JSON.stringify(pkLook));
  check('preview_pick_nothing_cut_412', (await cut()).length === 0, (await cut()).join(' | '));
  await shot('phone-preview-pick-412.png', pkSel);
  const n6 = posts.length;
  await p.tap(`${pkSel} [data-dk="pick"][data-k="1"]`);
  const pkPost = await until(() => posts.slice(n6).find((x) => x.path === '/api/checkpoints/answer'));
  const pkAns = await until(() => B.flog().find((x) => x.answered && x.answered['Which chord readout?']), 15000);
  check('preview_pick_tapped_goes_back', !!pkPost && JSON.parse(pkPost.body).pick && JSON.parse(pkPost.body).pick.label === 'Diagram' && !!pkAns && pkAns.answered['Which chord readout?'] === 'Diagram', JSON.stringify(pkPost) + JSON.stringify(pkAns));

  // ------------------------------------------------------------ step 3: the setting, in the phone's Settings
  // "Claude Code workers run on cards", in its Assistant section: off by default, turned on and off again by a tap.
  // Settings sit under More in the bottom bar (navigation step 3: the Desk's top bar has no menu).
  await p.tap('#bnav [data-pnav="more"]');
  await until(() => p.evaluate(() => !!document.querySelector('#pn-more [data-act="pn-settings"]')), 4000);
  await p.tap('#pn-more [data-act="pn-settings"]');
  const wcRow = await until(() => p.evaluate(() => !!document.getElementById('wc-on')), 6000);
  await p.evaluate(() => document.getElementById('wc-on').scrollIntoView({ block: 'center' }));
  const wcWords = wcRow ? await p.evaluate(() => document.getElementById('hs-pop').innerText) : '';
  const wcOff = await p.evaluate(() => (document.getElementById('wc-on') || {}).getAttribute && document.getElementById('wc-on').getAttribute('aria-checked'));
  check('setting_row_on_the_phone_off', !!wcRow && wcOff === 'false' && wcWords.includes(T_('wc.label')) && wcWords.includes(T_('wc.offHint')), wcWords.slice(0, 500));
  await shot('phone-setting-row-off-412.png');
  await p.tap('#wc-on');
  const wcOn = await until(async () => { const st = await B.state(); return st.assistants && st.assistants.workerCards && st.assistants.workerCards.claude === true && await p.evaluate(() => document.getElementById('wc-on').getAttribute('aria-checked') === 'true') ? st : null; }, 8000);
  check('setting_turned_on_from_the_phone', !!wcOn && (await p.evaluate(() => document.getElementById('wc-sub').textContent)) === T_('wc.onHint'));
  await p.evaluate(() => document.getElementById('wc-on').scrollIntoView({ block: 'center' }));
  await shot('phone-setting-row-on-412.png');
  await p.tap('#wc-on');
  const wcBack = await until(async () => { const st = await B.state(); return st.assistants && st.assistants.workerCards && st.assistants.workerCards.claude === false ? st : null; }, 8000);
  check('setting_turned_off_again_from_the_phone', !!wcBack);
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
