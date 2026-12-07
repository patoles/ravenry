#!/usr/bin/env node
// A session's chat on the phone, while it works on a reply (the think
// picture A, picked 2026-11-30: "the phone chat doesn't show when the LLM is
// thinking before replying"), on the made-up board of desk-board.mjs:
// reel-maker's session, its turn played here as Claude Code writes one (its
// prompt and steps in its transcript, its hook's UserPromptSubmit and Stop,
// its screen's spinner line), never a model. Driven by the person's taps,
// signed in as a phone:
//
// - Send: the person's words and the session's bubble under them within 1 s
//   (Talk's breathing dot, "Thinking", "just now"), before the hub has read
//   anything;
// - while it works: the bubble says what it does (its Now line), the tool it
//   runs under that, and "working N s" counted from its prompt in the
//   transcript (GET /api/desk/chat's live item `since`), N going up;
// - the reply takes its place: the reply's bubble, no thinking bubble;
// - a turn that ends with no reply: the bubble goes;
// - a reply written while the session still works (its turn ended with a
//   background agent running): the reply at once, under his words, the
//   bubble under it saying what the agent does ("Agent working: Photo
//   button left, centring", never Claude Code's count alone); the
//   reply stays when the agent is done and the bubble goes; its "working N"
//   counts from when it began waiting (its turn's end, the agent started
//   just before), not from his words 12 s before;
// - a chat the hub cannot read (an assistant other than Claude Code): the
//   bubble on Send all the same, then the board's row of the session (its
//   step, its tool, since when), gone when the row stops working;
// - nothing cut at 412 and 360, dark and light: no sideways scroll, every
//   bubble and the box inside the screen, the bubble's words whole;
// - the photo button (the attach picture A, left of the box as the attach
//   place picture A has it): a file input
//   with no accept (the phone's own menu); two pictures and a PDF picked,
//   each over the words with its remove mark, one removed, words typed,
//   Send: his bubble at once with the thumbnail and the file's row; the
//   session gets the words and the saved paths (byte for byte in the
//   project's .inbox); from its transcript, the hub's thumbnail and row;
//   nothing cut at 412 and 360;
// - the box: one line empty; typed words wrap and show whole (2 lines and
//   more), the box growing to four lines then scrolling inside; Send and
//   the photo button where they were; at 360 and 412, with files picked
//   and without;
// - one centre ("nothing is vertically centered in the bar"): at one line
//   the photo button, the box, its words and Send share one centre (within
//   1 px) and the box sits in the middle of the bar; as the box grows the
//   photo button and Send stay level with its last line.
//
//   node tools/desk-chat-check.mjs [OUT]      on its own board
//   chatChecks({...}) from desk-web-check.mjs  at its end, on its board
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { png } from '../../macos/scripts/deskchat-fixture.mjs';
import { runDir } from './run-dir.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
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

const PROJECT = 'reel-maker';

// The chat's box as typed in (the attach picture A: the words wrap in the box): its words' lines, whether they all
// show (no scroll inside, nothing past its sides), and Send and the photo button where they sit, at the box's foot.
// The centres (CSS px, unrounded): the box's, the photo button's, Send's, its last line of words (or the
// placeholder's), and the box's room in the bar above and under it.
const wrapLook = (p) => p.evaluate(() => {
  const ta = document.querySelector('#dk-ch-foot textarea[name=say]'), box = document.querySelector('#dk-ch-foot .ch-box'), send = document.querySelector('#dk-ch-foot .dk-say button'), cam = document.querySelector('#dk-ch-foot .ch-attach'), bar = document.getElementById('dk-ch-foot');
  if (!ta || !box || !send || !cam || !bar) return null;
  const t = ta.getBoundingClientRect(), b = box.getBoundingClientRect(), s = send.getBoundingClientRect(), c = cam.getBoundingClientRect(), r = bar.getBoundingClientRect();
  const cs = getComputedStyle(ta);
  const mid = (x) => +((x.top + x.bottom) / 2).toFixed(2);
  return {
    lines: Math.round((ta.clientHeight - 14) / 22), h: Math.round(t.height), sh: ta.scrollHeight, ch: ta.clientHeight, sw: ta.scrollWidth, cw: ta.clientWidth, taRight: Math.round(t.right), sendLeft: Math.round(s.left), sendRight: Math.round(s.right), sendBottom: Math.round(s.bottom), boxLeft: Math.round(b.left), boxRight: Math.round(b.right), boxBottom: Math.round(b.bottom), camLeft: Math.round(c.left), camRight: Math.round(c.right), camBottom: Math.round(c.bottom), W: document.documentElement.clientWidth,
    boxCy: mid(b), camCy: mid(c), sendCy: mid(s), lineCy: +(t.bottom - parseFloat(cs.paddingBottom) - parseFloat(cs.lineHeight) / 2).toFixed(2), boxH: +b.height.toFixed(2), camH: +c.height.toFixed(2), above: +(b.top - r.top).toFixed(2), under: +(r.bottom - b.bottom).toFixed(2),
  };
});
// Placed as in the attach place picture A: Send inside the box at its right foot, the 46 px photo button left of the
// box, both at its foot, the photo button and Send level with the box's last line (within 1 px).
const placedOk = (w) => !!w && w.taRight <= w.sendLeft && w.sendRight <= w.boxRight && w.boxBottom - w.sendBottom >= 4 && w.boxBottom - w.sendBottom <= 8 && w.camRight <= w.boxLeft - 6 && w.camLeft >= 8 && w.boxRight <= w.W - 8 && Math.abs(w.camBottom - w.boxBottom) <= 1 && Math.abs(w.camCy - w.lineCy) <= 1 && Math.abs(w.sendCy - w.lineCy) <= 1;
// One centre at one line: the photo button, the box, its words and Send within 1 px of one another, the box as tall
// as the photo button, and the box in the middle of the bar (as much room above as under it, within 1 px).
const centredOk = (w) => !!w && w.lines === 1 && Math.abs(w.camCy - w.boxCy) <= 1 && Math.abs(w.sendCy - w.boxCy) <= 1 && Math.abs(w.lineCy - w.boxCy) <= 1 && Math.abs(w.boxH - w.camH) <= 1 && Math.abs(w.above - w.under) <= 1;
// Whole: `n` lines or more, every word showing (no scroll inside the box, nothing past its sides).
const wrapOk = (w, n) => !!w && w.lines >= n && w.lines <= 4 && w.sh <= w.ch + 1 && w.sw <= w.cw + 1 && placedOk(w);

/**
 * reel-maker's turn, as Claude Code writes one: start(text) its prompt
 * (transcript and UserPromptSubmit), step(said, tool) what it says and the
 * tool it runs (its screen's spinner line naming the step), reply(text) its
 * reply and the turn's end (Stop), silent() the turn's end with no reply.
 */
export function playTurn(board) {
  const { hub } = board;
  const tr = hub.transcript(PROJECT);
  const sid = path.basename(tr, '.jsonl');
  const cwd = path.join(hub.root, PROJECT);
  const evf = path.join(hub.home, '.ravenry', 'events', `${sid}.jsonl`);
  const { ends_on_question: _q, background_tasks: _b, question: _w, message: _m, ...last } = JSON.parse(fs.readFileSync(evf, 'utf8').trim().split('\n').pop());
  const sf = board.sf[PROJECT];
  let n = 0, open = null;
  const now = () => new Date().toISOString();
  const rec = (type, extra) => fs.appendFileSync(tr, JSON.stringify({ type, cwd, sessionId: sid, isSidechain: false, uuid: `chk-${Date.now()}-${++n}`, timestamp: now(), ...extra }) + '\n');
  const ev = (event, extra = {}) => fs.appendFileSync(evf, JSON.stringify({ ...last, at: now(), event, ...extra }) + '\n');
  const usage = { input_tokens: 8, cache_creation_input_tokens: 3000, cache_read_input_tokens: 120000, output_tokens: 60 };
  // Its screen: the body it had, a spinner line naming the step while it works (as the fake cmux draws the box under it).
  const f0 = JSON.parse(fs.readFileSync(hub.fake, 'utf8'));
  const body0 = f0.prompts[sf].body;
  // `agent`: a background agent still running after the turn ended (Claude Code's line over the box, the agent's row under it).
  const screen = (busy, agent = null) => {
    const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8'));
    const body = agent ? `${body0}\n✶ Waiting for 1 background agent to finish\n` : busy ? `${body0}\n✻ ${busy}… (12s · esc to interrupt)\n` : body0;
    f.prompts[sf].body = body;
    if (agent) f.prompts[sf].footer = `  ◯ ${agent}`; else delete f.prompts[sf].footer;
    const rule = '─'.repeat(99);
    f.screens[sf] = `${body}\n${rule}\n❯ ${f.prompts[sf].typed || ''}\n${rule}\n${agent ? `  ◯ ${agent}\n` : ''}  ${busy ? 'esc to interrupt' : '⏵⏵ auto mode on (shift+tab to cycle)'}\n`;
    const tmp = hub.fake + '.chk';
    fs.writeFileSync(tmp, JSON.stringify(f));
    fs.renameSync(tmp, hub.fake);
  };
  const close = () => { if (open) { rec('user', { message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: open, content: 'ok', is_error: false }] } }); open = null; } };
  const end = () => { rec('system', { subtype: 'turn_duration', durationMs: 9000 }); ev('Stop', { ends_on_question: false, background_tasks: 0 }); screen(null); };
  return {
    start(text) { rec('user', { message: { role: 'user', content: text } }); ev('UserPromptSubmit'); return Date.now(); },
    step(said, tool) {
      close();
      rec('assistant', { message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: said }], usage } });
      open = `toolu_chk_${++n}`;
      rec('assistant', { message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: open, name: 'Bash', input: { command: tool, description: tool } }], usage } });
      screen(said.replace(/[.]$/, ''));
    },
    reply(text) { close(); rec('assistant', { message: { model: 'claude-opus-5-5', content: [{ type: 'text', text }], usage } }); end(); },
    silent() { close(); end(); },
    // A reply that ends the turn with a background agent still running (its Agent call, then its reply): the
    // session still works, waiting for the agent (Stop with a background task, the screen's waiting line).
    replyAgentRuns(text, agent) {
      close();
      const id = `toolu_chk_${++n}`;
      rec('assistant', { message: { model: 'claude-opus-5-5', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name: 'Agent', input: { description: agent, prompt: '(brief)', run_in_background: true } }], usage } });
      rec('user', { message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Async agent launched successfully.', is_error: false }] } });
      rec('assistant', { message: { model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text }], usage } });
      rec('system', { subtype: 'turn_duration', durationMs: 9000 });
      ev('Stop', { ends_on_question: false, background_tasks: 1 });
      screen(null, agent);
      return Date.now();
    },
    agentDone() { ev('Stop', { ends_on_question: false, background_tasks: 0 }); screen(null); },
  };
}

/**
 * The checks. `ctx(w, h)`: a new phone context (the phone's proxy, dark, touch); `url(hash)`: the board's
 * address signed in, at that hash; `check(name, ok, detail)`; `shot(page, name)`.
 */
export async function chatChecks({ board, ctx, url, check, shot }) {
  const { hub } = board;
  const st = await hub.state();
  const row = st.desk.sessions.find((s) => s.project === PROJECT);
  const key = row.key;
  const turn = playTurn(board);
  const open = async (w, h, theme = 'dark') => {
    const c = await ctx(w, h);
    // The board's own Light (its menu's choice, kept on the phone).
    if (theme === 'light') await c.addInitScript(() => { try { localStorage.setItem('mc.theme', '"light"'); } catch { /* none */ } });
    const p = await c.newPage();
    p.on('pageerror', (e) => check(`chat_no_page_error_${w}`, false, e.message));
    await p.goto(url('#/desk'));
    await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
    await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; b.dataset.dkLast = '1'; document.getElementById('dk').appendChild(b); b.click(); }, key);
    await until(() => p.evaluate(() => document.querySelectorAll('#dk-ch .ch-it').length > 0), 15000);
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await sleep(300);
    return { c, p };
  };
  const bubble = (p) => p.evaluate(() => {
    const b = document.querySelector('#dk-ch [data-ch-think]');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    const all = [...document.querySelectorAll('#dk-ch > *')];
    return {
      who: b.querySelector('.ch-meta').firstChild.textContent.trim(), when: b.querySelector('.ch-wk').textContent, text: b.querySelector('.ch-tx').textContent,
      tool: b.querySelector('.ch-tool') ? b.querySelector('.ch-tool').textContent : null, dot: !!b.querySelector('.live') && getComputedStyle(b.querySelector('.live')).animationName,
      last: all[all.length - 1] === b, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left),
      meBottom: (() => { const m = [...document.querySelectorAll('#dk-ch .ch-me')].pop(); return m ? Math.round(m.getBoundingClientRect().bottom) : null; })(),
    };
  });
  // Nothing cut: no sideways scroll; every bubble, the box and the bar inside the screen; the bubble's words whole.
  const fit = (p) => p.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const bad = [];
    for (const el of document.querySelectorAll('#dk-ch .ch-it .bb, #dk-ch .ch-me .bb, #dk-ch .ch-think *, #dk-ch .ch-file, #dk-ch .ch-pic, #dk-ch-foot .dk-say, #dk-ch-foot .dk-say > *, #dk-ch-foot .ch-pk, #dk-ch-foot .ch-pk *, #dk-ch-foot .ch-attach, #pbar > *')) {
      const r = el.getBoundingClientRect();
      if (!r.width || el.closest('[hidden]')) continue;
      if (r.left < -0.5 || r.right > W + 0.5) bad.push(`${el.className || el.tagName} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    for (const el of document.querySelectorAll('#dk-ch .ch-think .ch-meta, #dk-ch .ch-think .ch-tx, #dk-ch .ch-think .ch-tool, #dk-ch .ch-file .nm, #dk-ch .ch-file .sz, #dk-ch-foot .ch-pk .nm, #dk-ch-foot .ch-pk .sz')) {
      if (el.scrollWidth > el.clientWidth + 1) bad.push(`words cut in ${el.className}: ${el.innerText.slice(0, 40)}`);
    }
    // What he picked stays inside the box it sits in.
    const box = document.querySelector('#dk-ch-foot .ch-box');
    if (box) {
      const b = box.getBoundingClientRect();
      for (const el of document.querySelectorAll('#dk-ch-foot .ch-pk')) { const r = el.getBoundingClientRect(); if (r.left < b.left - 0.5 || r.right > b.right + 0.5) bad.push(`pick past its box ${Math.round(r.left)}..${Math.round(r.right)} in ${Math.round(b.left)}..${Math.round(b.right)}`); }
    }
    return { scroll: document.documentElement.scrollWidth, W, bad };
  });
  const fitOk = (f) => !!f && f.scroll <= f.W && !f.bad.length;
  const typed = () => board.typed()[PROJECT].sent;

  // ---- The box: the words wrap and the box grows with them, one line to four, then they scroll in it; Send and the
  // photo button stay where they were. At 360, no file picked.
  {
    const { c: cx, p: px } = await open(360, 780);
    const one = await wrapLook(px);
    check('box_one_line_when_empty_360', !!one && one.lines === 1 && one.h === 36 && placedOk(one), JSON.stringify(one));
    check('box_one_centre_at_one_line_360', centredOk(one), JSON.stringify(one));
    await px.tap('#dk-ch-foot textarea[name=say]');
    await px.keyboard.type('Make the titles fit on a phone, then show me the opening again');
    const w2 = await wrapLook(px);
    check('box_words_wrap_whole_360', wrapOk(w2, 2), JSON.stringify(w2));
    await shot(px, 'box-360-dark-words-wrap');
    await px.keyboard.type(' and after that cut the ending so the contact line holds for three seconds, then check it at 360 and at 412 on both themes');
    const w5 = await wrapLook(px);
    check('box_long_words_four_lines_then_scroll_360', !!w5 && w5.ch === 102 && w5.lines === 4 && w5.sh > w5.ch && w5.sw <= w5.cw + 1 && placedOk(w5), JSON.stringify(w5));
    await shot(px, 'box-360-dark-long-words');
    await cx.close();
  }

  const { c, p } = await open(412, 915);
  {
    const w1 = await wrapLook(p);
    check('box_one_centre_at_one_line_412', centredOk(w1), JSON.stringify(w1));
    console.log(`MEASURE  one line at 412: centres box ${w1 && w1.boxCy}, photo button ${w1 && w1.camCy}, words ${w1 && w1.lineCy}, Send ${w1 && w1.sendCy}; the box ${w1 && w1.boxH} px tall, ${w1 && w1.above} above and ${w1 && w1.under} under it in the bar`);
  }
  // ---- Shift+Enter with a keyboard starts a second line (2026-12-07: "in Talk: shift+enter doesnt jump line, it just
  // sends the message", the chat's box the same): both lines in the box, which grows, nothing typed to the session.
  {
    const n0 = typed().length;
    await p.tap('#dk-ch-foot textarea');
    const h0 = await p.evaluate(() => document.querySelector('#dk-ch-foot textarea').getBoundingClientRect().height);
    await p.keyboard.type('Flow first line');
    await p.keyboard.press('Shift+Enter');
    await p.keyboard.type('and the second one');
    await sleep(400);
    const box = await p.evaluate(() => { const ta = document.querySelector('#dk-ch-foot textarea'); return { value: ta.value, h: ta.getBoundingClientRect().height }; });
    check('chat_shift_enter_adds_a_line', box.value === 'Flow first line\nand the second one' && box.h >= h0 + 20 && typed().length === n0, JSON.stringify({ ...box, before: h0, typed: typed().length - n0 }));
    // Left empty, nothing sent (the turns below are scripted).
    await p.evaluate(() => { const ta = document.querySelector('#dk-ch-foot textarea'); ta.select(); });
    await p.keyboard.press('Backspace');
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
  }
  // ---- Send: his words and the bubble under them within 1 s.
  const ASK1 = 'Make the titles fit on a phone, then show me the opening again';
  await p.tap('#dk-ch-foot textarea');
  await p.keyboard.type(ASK1);
  const wa = await wrapLook(p);
  check('box_words_wrap_whole_412', wrapOk(wa, 2), JSON.stringify(wa));
  const t0 = Date.now();
  await p.keyboard.press('Enter');
  const b0 = await until(() => bubble(p), 1000, 20);
  const ms0 = Date.now() - t0;
  check('think_bubble_within_1s_of_send', !!b0 && ms0 <= 1000 && b0.text === T('talk.thinking') && b0.when === T('desk.justNow') && b0.who === T('desk.chatThem') && b0.dot === 'breathe' && b0.last && b0.top >= b0.meBottom, JSON.stringify({ ms: ms0, ...b0 }));
  await shot(p, 'think-412-dark-just-sent');
  const got = await until(() => (typed().includes(ASK1) ? true : null), 10000);
  check('think_words_reach_the_session', !!got, JSON.stringify(typed()));

  // ---- It works: its step, the tool it runs, for how long.
  const began = turn.start(ASK1);
  await sleep(1200);
  const STEP = 'Running the frame check on every title.';
  const TOOL = 'node tools/frame-check.mjs --width 412 --every-title';
  turn.step(STEP, TOOL);
  const b1 = await until(async () => { const b = await bubble(p); return b && b.text !== T('talk.thinking') && b.tool && /^working \d+ s$/.test(b.when) && Number(/\d+/.exec(b.when)[0]) >= 6 ? b : null; }, 15000, 250);
  const secs = b1 ? Number(/\d+/.exec(b1.when)[0]) : NaN;
  const real = (Date.now() - began) / 1000;
  check('think_bubble_says_step_tool_and_seconds', !!b1 && b1.text === STEP.replace(/[.]$/, '') && b1.tool === TOOL && Math.abs(secs - real) <= 2.5 && b1.last, JSON.stringify({ ...b1, real: Math.round(real) }));
  // Right under his words, as drawn: the running turn's steps so far are its bubble's, not a line of their own.
  const under = await p.evaluate(() => { const b = document.querySelector('#dk-ch [data-ch-think]'); const prev = b && b.previousElementSibling; return prev ? prev.className : null; });
  check('think_bubble_right_under_his_words', under === 'ch-me', String(under));
  const b1b = await until(async () => { const b = await bubble(p); const k = b && /\d+/.exec(b.when); return k && Number(k[0]) >= secs + 2 ? b : null; }, 5000, 250);
  check('think_seconds_go_up', !!b1b, JSON.stringify(b1b));
  const chat = await (await fetch(`${hub.url}/api/desk/chat?key=${encodeURIComponent(key)}`)).json();
  const liveIt = (chat.items || []).filter((x) => x.kind === 'live').pop();
  const youIt = (chat.items || []).filter((x) => x.kind === 'you').pop();
  check('think_hub_live_item_since_its_prompt', !!liveIt && !!youIt && youIt.text === ASK1 && liveIt.since === youIt.at && Number.isFinite(chat.now), JSON.stringify({ live: liveIt, you: youIt && youIt.at, now: chat.now }));
  const f1 = await fit(p);
  check('think_working_nothing_cut_412_dark', fitOk(f1), JSON.stringify(f1));
  await shot(p, 'think-412-dark-working');
  // The same at 360, and both widths light.
  for (const [w, h, theme] of [[360, 780, 'dark'], [412, 915, 'light'], [360, 780, 'light']]) {
    const { c: cx, p: px } = await open(w, h, theme);
    const bx = await until(async () => { const b = await bubble(px); return b && b.tool ? b : null; }, 6000);
    const fx = await fit(px);
    const lit = await px.evaluate(() => document.getElementById('mc').classList.contains('light'));
    check(`think_working_nothing_cut_${w}_${theme}`, !!bx && fitOk(fx) && bx.text === STEP.replace(/[.]$/, '') && bx.tool === TOOL && lit === (theme === 'light'), JSON.stringify({ bx, fx, lit }));
    await shot(px, `think-${w}-${theme}-working`);
    await cx.close();
  }

  // ---- The reply takes its place.
  const REPLY = 'Done: titles now fit the frame\'s width with a margin, checked at 412 px. The opening is in docs/reel/reel-v4.mp4, the first 6 s unchanged.';
  turn.reply(REPLY);
  const r1 = await until(() => p.evaluate((x) => {
    const its = [...document.querySelectorAll('#dk-ch .ch-it[data-ch-reply]')];
    const lastReply = its.pop();
    return !document.querySelector('#dk-ch [data-ch-think]') && lastReply && lastReply.innerText.includes(x.slice(0, 30)) ? lastReply.innerText.slice(0, 80) : null;
  }, REPLY), 10000, 200);
  check('think_bubble_replaced_by_the_reply', !!r1, String(r1));
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await sleep(300);
  await shot(p, 'think-412-dark-reply-came');

  // ---- A turn that ends with no reply: the bubble goes.
  const ASK2 = 'Check the 360 width too';
  await p.tap('#dk-ch-foot textarea');
  await p.keyboard.type(ASK2);
  await p.keyboard.press('Enter');
  const b2 = await until(() => bubble(p), 1000, 20);
  await until(() => (typed().includes(ASK2) ? true : null), 10000);
  turn.start(ASK2);
  await sleep(1500);
  turn.step('Looking at the titles at 360.', 'node tools/frame-check.mjs --width 360');
  const b3 = await until(async () => { const b = await bubble(p); return b && b.tool ? b : null; }, 10000, 200);
  turn.silent();
  const t3 = Date.now();
  const gone = await until(() => p.evaluate(() => !document.querySelector('#dk-ch [data-ch-think]')), 10000, 200);
  const goneMs = Date.now() - t3;
  const lastMe = await p.evaluate(() => { const m = [...document.querySelectorAll('#dk-ch .ch-me')].pop(); return m ? m.innerText : ''; });
  check('think_bubble_goes_when_the_turn_ends_without_reply', !!b2 && !!b3 && !!gone && lastMe.includes(ASK2), JSON.stringify({ b2: !!b2, b3, gone, goneMs, lastMe: lastMe.slice(-60) }));
  console.log(`MEASURE  the bubble went ${goneMs} ms after the turn ended with no reply`);
  await shot(p, 'think-412-dark-ended-silent');

  // ---- A reply written while the session still works (2026-11-30: "This is the same moment on trace and on chat",
  // the chat's bubble standing in for a reply Trace showed): its turn ended with a background agent still running.
  // The reply shows at once, under his words, and the bubble under it while the agent runs; then the bubble goes.
  const ASK4 = 'I pick A, and nothing is vertically centred in the bar';
  await p.tap('#dk-ch-foot textarea');
  await p.keyboard.type(ASK4);
  await p.keyboard.press('Enter');
  await until(() => (typed().includes(ASK4) ? true : null), 10000);
  const asked4 = turn.start(ASK4);
  await sleep(1200);
  turn.step('Checking the bar\'s centre.', 'node tools/bar-check.mjs');
  await until(async () => { const b = await bubble(p); return b && b.tool ? b : null; }, 10000, 200);
  const REPLY4 = 'I\'m building A, and an agent is now working on the centring. The photo button, the box and Send will share one centre.';
  const AGENT = 'Photo button left, centring';
  // The turn runs 12 s or more, so the bubble's count tells his words from the wait.
  await sleep(Math.max(0, asked4 + 12000 - Date.now()));
  const waitFrom = turn.replyAgentRuns(REPLY4, AGENT);
  const order = () => p.evaluate((x) => {
    const all = [...document.querySelectorAll('#dk-ch > *')];
    const me = all.filter((e) => e.classList.contains('ch-me') && e.innerText.includes(x.ask)).pop();
    const rep = all.filter((e) => e.matches('[data-ch-reply]') && e.innerText.includes(x.reply.slice(0, 40))).pop();
    const th = document.querySelector('#dk-ch [data-ch-think]');
    return { me: all.indexOf(me), reply: all.indexOf(rep), think: all.indexOf(th), n: all.length, thinkText: th ? th.querySelector('.ch-tx').textContent : null };
  }, { ask: ASK4, reply: REPLY4 });
  const o4 = await until(async () => { const o = await order(); return o.reply >= 0 && o.think >= 0 && o.thinkText === `Agent working: ${AGENT}` ? o : null; }, 10000, 200);
  const o4s = o4 || await order();
  check('reply_while_working_shows_then_the_bubble', !!o4 && o4.me >= 0 && o4.me < o4.reply && o4.reply < o4.think && o4.think === o4.n - 1, JSON.stringify(o4s));
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await sleep(300);
  await shot(p, 'think-412-dark-reply-while-agent-runs');
  // Its "working N" counts from when it began waiting for the agent (the turn's end, as the hub can know it), not
  // from his words 12 s before (the chat said "working 12 min" under a reply written just now).
  const since4 = await p.evaluate(() => { const e = document.querySelector('#dk-ch [data-ch-think] .ch-wk'); return e ? { since: Number(e.dataset.chSince), words: e.textContent } : null; });
  check('reply_while_working_counts_from_the_wait', !!since4 && Math.abs(since4.since - waitFrom) <= 2000 && since4.since - asked4 >= 10000, JSON.stringify({ ...since4, waitFrom, asked4, fromWait: since4 && Math.round((since4.since - waitFrom) / 1000), fromWords: since4 && Math.round((since4.since - asked4) / 1000) }));
  console.log(`MEASURE  the bubble under a reply while an agent runs: "${since4 && since4.words}", counted from ${since4 && Math.round((since4.since - waitFrom) / 1000)} s from the turn's end, ${since4 && Math.round((since4.since - asked4) / 1000)} s after his words`);
  {
    // The same at 412 in light.
    const { c: cl, p: pl } = await open(412, 915, 'light');
    await until(() => pl.evaluate(() => !!document.querySelector('#dk-ch [data-ch-think]')), 10000, 200);
    await pl.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await sleep(300);
    await shot(pl, 'think-412-light-reply-while-agent-runs');
    await cl.close();
  }
  turn.agentDone();
  const o5 = await until(async () => { const o = await order(); return o.reply >= 0 && o.think < 0 ? o : null; }, 12000, 200);
  check('reply_while_working_stays_when_the_bubble_goes', !!o5 && o5.reply === o5.n - 1, JSON.stringify(o5 || await order()));
  await c.close();

  await attachChecks({ board, ctx, url, check, shot, open, turn, key, fit, fitOk });

  // ---- A chat the hub cannot read (a Codex, OpenCode or Antigravity session: GET /api/desk/chat says so): the
  // bubble follows the board's row of the session, its step, its tool, since when; it goes when the row stops working.
  {
    const cx = await ctx(412, 915);
    await cx.route('**/api/desk/chat?**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'No chat for that session: Ravenry reads the chats of Claude Code sessions on this Mac.' }) }));
    const px = await cx.newPage();
    px.on('pageerror', (e) => check('chat_no_page_error_unread', false, e.message));
    await px.goto(url('#/desk'));
    await px.waitForSelector('#dk .dk-card', { timeout: 20000 });
    await px.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); }, key);
    await until(() => px.evaluate(() => /cannot be read/.test(document.getElementById('dk-ch').innerText)), 8000);
    const ASK3 = 'And the 9:16 crop';
    await px.tap('#dk-ch-foot textarea');
    await px.keyboard.type(ASK3);
    await px.keyboard.press('Enter');
    const u0 = await until(() => bubble(px), 1000, 20);
    await until(() => (typed().includes(ASK3) ? true : null), 10000);
    const began3 = turn.start(ASK3);
    await sleep(1200);
    turn.step('Cropping the reel to 9:16.', 'node tools/crop.mjs --ratio 9:16');
    const u1 = await until(async () => { const b = await bubble(px); return b && b.tool && /^working \d+ s$/.test(b.when) ? b : null; }, 15000, 250);
    const s3 = u1 ? Number(/\d+/.exec(u1.when)[0]) : NaN;
    check('think_unread_chat_bubble_from_the_board_row', !!u0 && u0.text === T('talk.thinking') && !!u1 && u1.text.replace(/[.]$/, '') === 'Cropping the reel to 9:16' && u1.tool === 'node tools/crop.mjs --ratio 9:16' && Math.abs(s3 - (Date.now() - began3) / 1000) <= 3, JSON.stringify({ u0, u1 }));
    await shot(px, 'think-412-dark-unread-chat-working');
    turn.silent();
    const ugone = await until(() => px.evaluate(() => !document.querySelector('#dk-ch [data-ch-think]')), 12000, 200);
    check('think_unread_chat_bubble_goes_when_it_stops', !!ugone);
    await cx.close();
  }

  // ---- A long text pasted (2026-12-04, "Pasting a long text in Talk breaks the UI, also it couldnt send": this page and
  // the hub cut a message to a session at 8,000 characters): it goes whole, and his bubble stays one once the
  // transcript has it in Claude Code's pasted_content tags (its words, never the tags). Past what a session takes
  // (200 KB): said in red under the box, his words kept in it, nothing sent.
  {
    const { c: cx, p: px } = await open(412, 915);
    const para = (i) => `Paragraph ${i}: "Quoted words," she said, 'and more', “curly” and ‘single’, café ✓ 🙂.\nA second line of ${i}.\n\n`;
    const longText = (n) => { let t = ''; for (let i = 0; t.length < n; i++) t += para(i); return t.slice(0, n - 9).trimEnd() + '\nEND-MARK'; };
    // Pasted as the phone's keyboard pastes: the box's words at once and its input event (Playwright's fill types a
    // long text for seconds).
    const paste = (text) => px.evaluate((t) => { const ta = document.querySelector('#dk-ch-foot textarea[name=say]'); ta.focus(); ta.value = t; ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })); }, text);
    // Its words keep their lines (2026-12-07, as the Mac's and Talk's; Enter sends, Shift+Enter starts a line): a text
    // pasted on several lines goes as it is, every line break kept (they became one line before).
    const asSent = (t) => t;
    const LONG = longText(30000);
    const was = typed().length;
    await px.tap('#dk-ch-foot textarea');
    await paste(LONG);
    await px.keyboard.press('Enter');
    const got = await until(() => (typed().length > was ? typed().slice(was) : null), 15000);
    check('long_paste_reaches_the_session_whole', !!got && got.length === 1 && got[0] === asSent(LONG), JSON.stringify({ sent: got && got.length, length: got && got[0] && got[0].length, want: asSent(LONG).length }));
    turn.start(`\n\n<pasted_content id="5e1f">\n${asSent(LONG)}\n</pasted_content id="5e1f">\n`);
    turn.reply('I read the whole brief.');
    const one = await until(() => px.evaluate(() => {
      const tx = document.getElementById('dk-ch').innerText;
      if (!/I read the whole brief/.test(tx)) return null;
      return { mine: [...document.querySelectorAll('#dk-ch .ch-me')].filter((e) => e.textContent.includes('Paragraph 0:')).length, tags: /pasted_content/.test(tx) };
    }), 15000, 250);
    // The bubble drawn at Send goes once the hub's copy (its first 16 KB) is there.
    await sleep(1500);
    const after = await px.evaluate(() => [...document.querySelectorAll('#dk-ch .ch-me')].filter((e) => e.textContent.includes('Paragraph 0:')).length);
    check('long_paste_one_bubble_his_words', !!one && !one.tags && after === 1, JSON.stringify({ one, after }));
    await shot(px, 'long-paste-412-dark-sent');
    const HUGE = longText(300000);
    const was2 = typed().length;
    await paste(HUGE);
    await px.keyboard.press('Enter');
    const said = T('desk.tooLongToSend', { size: Math.ceil(Buffer.byteLength(asSent(HUGE)) / 1024), max: 200 });
    const under = await until(() => px.evaluate(() => { const u = document.querySelector('#dk-ch-foot .nt-under.bad, .nt-under.bad'); return u ? u.textContent : null; }), 3000, 100);
    await sleep(800);
    const kept = await px.evaluate(() => document.querySelector('#dk-ch-foot textarea[name=say]').value.length);
    check('too_long_said_under_the_box', under === said, JSON.stringify({ under, said }));
    check('too_long_kept_in_the_box_nothing_sent', kept === asSent(HUGE).length && typed().length === was2, JSON.stringify({ kept, want: asSent(HUGE).length, sent: typed().length - was2 }));
    await shot(px, 'long-paste-412-dark-too-long');
    await paste('');
    await cx.close();
  }
}

// A screenshot of the reel's title on the phone: an orange sky, a title running off its right edge, the sea.
function titlePng() {
  return png(390, 520, (x, y) => {
    if (y < 150) return [24, 24, 28];
    if (y < 270) { if (y > 190 && y < 232 && x > 18 && (x % 34) < 26) return [255, 255, 255]; return [240, 130 + Math.round((y - 150) / 3), 70]; }
    if (y < 330) return [40, 70, 120];
    return [12, 12, 14];
  });
}

/**
 * The chat's photo button (the attach picture A, picked 2026-11-30: "there's no way to send a file or picture in
 * the chat on phone"): files given to its input as the phone's menu gives them (two pictures and a PDF), each over
 * the words with its remove mark, one removed, the words typed, Send: his bubble at once with the thumbnail and
 * the file's row; the session gets the words and the saved paths (in reel-maker's .inbox, byte for byte); once
 * its transcript has them, the hub's own thumbnail (GET /api/desk/chat/image) and file row. 412 and 360.
 */
async function attachChecks({ board, check, shot, open, turn, key, fit, fitOk }) {
  const { hub } = board;
  const PIC = titlePng(), PIC2 = png(200, 200, (x, y) => [(x * 3) % 255, (y * 5) % 255, 160]), PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(48 * 1024 - 9, 32)]);
  const typed = () => board.typed()[PROJECT].sent;
  const { c, p } = await open(412, 915);
  const btn = await p.evaluate(() => {
    const b = document.querySelector('#dk-ch-foot .ch-attach'), box = document.querySelector('#dk-ch-foot .ch-box'), inp = b && b.querySelector('input[type=file]');
    if (!b || !inp) return null;
    const r = b.getBoundingClientRect(), x = box.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right), boxLeft: Math.round(x.left), boxRight: Math.round(x.right), multiple: inp.multiple, accept: inp.getAttribute('accept'), capture: inp.getAttribute('capture'), label: inp.getAttribute('aria-label'), W: document.documentElement.clientWidth };
  });
  // Left of the box (the attach place picture A), Send keeping the box's right end.
  check('attach_photo_button_left_of_the_box', !!btn && btn.w === 46 && btn.h === 46 && btn.left >= 8 && btn.right <= btn.boxLeft - 6 && btn.boxRight <= btn.W - 8 && btn.multiple && btn.accept === null && btn.capture === null && btn.label === T('desk.chatAddFile'), JSON.stringify(btn));
  // The phone's menu gives the files to the input: two pictures and a PDF.
  const inbox = [];
  p.on('request', (r) => { if (r.method() === 'POST' && /\/api\/inbox\//.test(r.url())) inbox.push(decodeURIComponent(r.headers()['x-filename'] || '')); });
  await p.setInputFiles('#dk-ch-foot input[data-ch-attach]', [
    { name: 'title-on-phone.png', mimeType: 'image/png', buffer: PIC },
    { name: 'colours.png', mimeType: 'image/png', buffer: PIC2 },
    { name: 'titles.pdf', mimeType: 'application/pdf', buffer: PDF },
  ]);
  const picked = await until(() => p.evaluate(() => { const k = [...document.querySelectorAll('#dk-ch-picks .ch-pk')]; return k.length === 3 && !k.some((x) => x.classList.contains('saving')) ? k.map((x) => ({ cls: x.className, text: x.innerText, img: !!x.querySelector('img'), x: !!x.querySelector('[data-dk="chat-unpick"]') })) : null; }), 8000);
  check('attach_picked_shown_over_the_words_each_with_remove', !!picked && picked[0].img && picked[1].img && !picked[2].img && /titles\.pdf/.test(picked[2].text) && /48 KB/.test(picked[2].text) && picked.every((x) => x.x) && inbox.length === 3, JSON.stringify({ picked, inbox }));
  // One removed.
  await p.tap('#dk-ch-picks .ch-pk:nth-child(2) [data-dk="chat-unpick"]');
  const left = await until(() => p.evaluate(() => { const k = [...document.querySelectorAll('#dk-ch-picks .ch-pk')]; return k.length === 2 ? k.map((x) => x.innerText || x.querySelector('img').alt) : null; }), 3000);
  check('attach_remove_takes_one_off', !!left && left[0] === 'title-on-phone.png' && /titles\.pdf/.test(left[1]), JSON.stringify(left));
  const WORDS = 'The title runs off the edge on the phone, see the screenshot';
  await p.tap('#dk-ch-foot textarea[name=say]');
  await p.keyboard.type(WORDS);
  const look = await p.evaluate(() => { const b = document.querySelector('#dk-ch-foot .dk-say button'); return { blue: getComputedStyle(b).backgroundColor, picks: document.getElementById('dk-ch-picks').getBoundingClientRect().height }; });
  const f0 = await fit(p);
  check('attach_picked_nothing_cut_412', fitOk(f0) && look.picks > 60, JSON.stringify({ f0, look }));
  const wp = await wrapLook(p);
  check('box_words_wrap_whole_with_files_412', wrapOk(wp, 2), JSON.stringify(wp));
  console.log(`MEASURE  two lines and a picture at 412: last line ${wp && wp.lineCy}, photo button ${wp && wp.camCy}, Send ${wp && wp.sendCy}`);
  await shot(p, 'attach-412-dark-picked');
  {
    // The same box at 360, light.
    const { c: cx, p: px } = await open(360, 780, 'light');
    await px.setInputFiles('#dk-ch-foot input[data-ch-attach]', [{ name: 'title-on-phone.png', mimeType: 'image/png', buffer: PIC }, { name: 'a-long-file-name-for-the-titles-of-the-reel.pdf', mimeType: 'application/pdf', buffer: PDF }]);
    await until(() => px.evaluate(() => document.querySelectorAll('#dk-ch-picks .ch-pk:not(.saving)').length === 2), 8000);
    await px.tap('#dk-ch-foot textarea[name=say]');
    await px.keyboard.type(WORDS);
    const fx = await fit(px);
    check('attach_picked_nothing_cut_360_light', fitOk(fx), JSON.stringify(fx));
    const wx = await wrapLook(px);
    check('box_words_wrap_whole_with_files_360_light', wrapOk(wx, 2), JSON.stringify(wx));
    await shot(px, 'attach-360-light-picked');
    await cx.close();
  }
  // Send: his bubble at once with the thumbnail and the file's row, the session's bubble under it.
  await p.keyboard.press('Enter');
  const mine = await until(() => p.evaluate((w) => { const m = [...document.querySelectorAll('#dk-ch .ch-me')].pop(); if (!m || !m.innerText.includes(w)) return null; const im = m.querySelector('img.ch-pic'); return { img: !!im && im.complete && im.naturalWidth > 0, row: (m.querySelector('.ch-file') || {}).innerText || '', think: !!document.querySelector('#dk-ch [data-ch-think]'), picks: document.querySelectorAll('#dk-ch-picks .ch-pk').length }; }, WORDS), 1500, 30);
  check('attach_sent_shows_in_his_bubble_at_once', !!mine && mine.img && /titles\.pdf/.test(mine.row) && /48 KB/.test(mine.row) && mine.think && mine.picks === 0, JSON.stringify(mine));
  const sent = await until(() => typed().find((x) => x.startsWith(WORDS + ' ')) || null, 10000);
  const dir = fs.realpathSync(path.join(hub.root, PROJECT, '.inbox'));
  const paths = sent ? sent.slice(WORDS.length + 1).split(' ') : [];
  const same = paths.length === 2 && paths.every((x) => path.dirname(x) === dir) && fs.readFileSync(paths[0]).equals(PIC) && fs.readFileSync(paths[1]).equals(PDF);
  check('attach_session_gets_words_and_saved_paths', !!sent && same, JSON.stringify({ sent, dir }));
  // Its transcript records what was typed: the hub's own thumbnail and file row take the place of this phone's.
  turn.start(sent || WORDS);
  await sleep(800);
  turn.reply('I see it: the title is set at 96 px, wider than a phone holds. Titles now fit the frame\'s width with a margin.');
  const hubs = await until(() => p.evaluate((w) => {
    const m = [...document.querySelectorAll('#dk-ch .ch-me')].filter((x) => x.innerText.includes(w)).pop();
    const im = m && m.querySelector('img.ch-pic');
    if (!im || !/\/api\/desk\/chat\/image\?/.test(im.getAttribute('src')) || !im.complete || !im.naturalWidth || document.querySelector('#dk-ch [data-ch-think]')) return null;
    return { src: im.getAttribute('src'), w: im.naturalWidth, row: (m.querySelector('.ch-file') || {}).innerText || '', text: m.querySelector('.bb').innerText.trim().split('\n').pop(), mine: document.querySelectorAll('#dk-ch .ch-me').length };
  }, WORDS), 12000, 200);
  check('attach_sent_bubble_thumbnail_and_file_row_from_the_hub', !!hubs && hubs.w === 390 && /titles\.pdf/.test(hubs.row) && /48 KB/.test(hubs.row) && hubs.text === WORDS, JSON.stringify(hubs));
  const page = await (await fetch(`${hub.url}/api/desk/chat?key=${encodeURIComponent(key)}`)).json();
  const you = (page.items || []).filter((x) => x.kind === 'you').pop();
  check('attach_hub_item_words_without_paths_and_its_files', !!you && you.text === WORDS && you.files.length === 2 && you.files[0].type === 'image/png' && !!you.files[0].ref && you.files[1].name === path.basename(paths[1] || '') && you.files[1].size === PDF.length, JSON.stringify(you));
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await sleep(300);
  const f1 = await fit(p);
  check('attach_sent_nothing_cut_412', fitOk(f1), JSON.stringify(f1));
  await shot(p, 'attach-412-dark-sent');
  {
    const { c: cx, p: px } = await open(360, 780, 'light');
    await until(() => px.evaluate(() => [...document.querySelectorAll('#dk-ch img.ch-pic')].some((i) => i.complete && i.naturalWidth > 0)), 6000);
    await px.evaluate(() => { const m = [...document.querySelectorAll('#dk-ch .ch-me')].filter((x) => x.querySelector('img.ch-pic')).pop(); if (m) m.scrollIntoView({ block: 'center' }); });
    await sleep(300);
    const fx = await fit(px);
    check('attach_sent_nothing_cut_360_light', fitOk(fx), JSON.stringify(fx));
    await shot(px, 'attach-360-light-sent');
    await cx.close();
  }
  await c.close();
}

// ---------------------------------------------------------------- on its own board
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  guardSpawns();
  const { lanAddress, phoneProxy } = await import('../../../hub/tools/as-phone.mjs');
  const { startDeskBoard } = await import('./desk-board.mjs');
  const APP = path.resolve(HERE, '..');
  const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'desk-chat-check'));
  // A folder of this run's own, short enough for ravenryd's socket (run-dir.mjs): two runs at once never share a board.
  const WORK = runDir('rvdc-');
  const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
  const LAN = lanAddress();
  if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header).'); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  let failed = 0, passed = 0;
  const pictures = [];
  const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${String(detail).slice(0, 700)}` : ''}`); if (ok) passed++; else failed++; };
  let board = null, browser = null;
  try {
    board = await startDeskBoard(WORK);
    const base = board.hub.url;
    const PH = `http://${LAN}:${new URL(base).port}`;
    await fetch(base + '/api/phone/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
    await fetch(base + '/api/phone');
    const KEY = JSON.parse(fs.readFileSync(path.join(board.hub.home, '.ravenry', 'phone.json'), 'utf8')).key;
    fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
    browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
    // Every card full here, as these checks were written: Seen, still waiting has its own check (seen-web-check.mjs).
    const ctx = (w, h) => browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' }).then(async (c) => { await c.addInitScript(() => { try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ } }); return c; });
    const shot = async (p, name) => { await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; }); await sleep(200); const f = path.join(OUT, name + '.png'); await p.screenshot({ path: f }); pictures.push(f); };
    await chatChecks({ board, ctx, url: (hash) => `${PH}/?k=${encodeURIComponent(KEY)}${hash}`, check, shot });
  } catch (e) {
    check('ran_to_the_end', false, e.stack || e.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (board) board.stop();
  }
  console.log(`\n${passed} passed, ${failed} failed. Pictures in ${OUT}:`);
  for (const f of pictures) console.log('  ' + f);
  // This run's folder: gone when every check passed, kept to look into when one failed.
  if (!failed) { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch { /* left */ } } else console.log(`Its board kept in ${WORK}`);
  process.exit(failed ? 1 : 0);
}
