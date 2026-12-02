#!/usr/bin/env node
// A session Claude Code compacted while it was at rest, on the phone
// (2026-12-02: two sessions at rest showed as working, "Thinking about" the
// compaction's summary). On the made-up board of desk-board.mjs,
// reel-maker's session plays a turn to its end (desk-chat-check.mjs
// playTurn), then its transcript gets what Claude Code writes when it
// compacts a session at rest before its prompt cache expires: a
// compact_boundary, the summary as a user record (isCompactSummary), and
// the note "Compacted while idle"; its hook gives a SessionStart (source
// compact). Signed in as a phone:
//
// - its Desk row stays at rest: not in the working group, no Now line, never
//   "Thinking about" the summary;
// - its chat: the person's message and the reply as before, then one quiet
//   line "Compacted while idle" with its time, last; never the summary as
//   the person's bubble, no thinking bubble;
// - nothing cut at 412 dark and 360 light: no sideways scroll.
//
//   node tools/compact-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runDir } from './run-dir.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const EN = JSON.parse(fs.readFileSync(path.join(REPO, 'shared', 'strings', 'en.json'), 'utf8'));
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
const ASK = 'Trim the opening to the first beat';
const REPLY = 'The opening now starts on the first beat; the cut is in the timeline.';
const SUMMARY = 'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.\n\nSummary:\n1. Primary Request and Intent: trim the opening.';

const { lanAddress, phoneProxy } = await import('../../../hub/tools/as-phone.mjs');
const { startDeskBoard } = await import('./desk-board.mjs');
const { playTurn } = await import('./desk-chat-check.mjs');
const APP = path.resolve(HERE, '..');
const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'compact-web-check'));
const WORK = runDir('rvcp-');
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
  const { hub } = board;
  const base = hub.url;
  const PH = `http://${LAN}:${new URL(base).port}`;
  await fetch(base + '/api/phone/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
  await fetch(base + '/api/phone');
  const KEY = JSON.parse(fs.readFileSync(path.join(hub.home, '.ravenry', 'phone.json'), 'utf8')).key;
  const st0 = await hub.state();
  const key = st0.desk.sessions.find((s) => s.project === PROJECT).key;
  const rowOf = async () => (await hub.state()).desk.sessions.find((s) => s.project === PROJECT);

  // Its turn, played to its end.
  const turn = playTurn(board);
  turn.start(ASK);
  await sleep(400);
  turn.step('Cutting the opening.', 'ffmpeg -ss 0.42 -i opening.mp4 cut.mp4');
  await sleep(400);
  turn.reply(REPLY);
  const rest0 = await until(async () => { const r = await rowOf(); return r && r.state !== 'working' ? r : null; }, 20000);
  check('turn_ended_row_at_rest', !!rest0, JSON.stringify(rest0 && { state: rest0.state, group: rest0.group }));

  // Claude Code compacts it at rest: the boundary, the summary, the note; its hook's SessionStart (compact).
  const tr = hub.transcript(PROJECT);
  const sid = path.basename(tr, '.jsonl');
  const cwd = path.join(hub.root, PROJECT);
  const evf = path.join(hub.home, '.ravenry', 'events', `${sid}.jsonl`);
  const lastEv = JSON.parse(fs.readFileSync(evf, 'utf8').trim().split('\n').pop());
  const t0 = Date.now() + 2000;
  const iso = (ms) => new Date(t0 + ms).toISOString();
  let n = 0;
  const rec = (type, ms, extra) => fs.appendFileSync(tr, JSON.stringify({ type, cwd, sessionId: sid, isSidechain: false, uuid: `cmp-${t0}-${++n}`, timestamp: iso(ms), ...extra }) + '\n');
  await sleep(2100);
  rec('system', 4, { subtype: 'compact_boundary', content: 'Conversation compacted', isMeta: false, level: 'info', compactMetadata: { trigger: 'auto', preTokens: 202517 } });
  rec('user', 0, { isVisibleInTranscriptOnly: true, isCompactSummary: true, message: { role: 'user', content: SUMMARY } });
  rec('attachment', 230, { attachment: { type: 'compact_file_reference', filename: path.join(cwd, 'HANDOFF.md'), displayPath: 'HANDOFF.md' } });
  rec('system', 330, { subtype: 'informational', isMeta: false, level: 'notice', content: 'Compacted while idle, before the prompt cache expired · turn off with "idleCompaction": false in settings.json' });
  const { ends_on_question: _q, background_tasks: _b, question: _w, message: _m, ...evBase } = lastEv;
  fs.appendFileSync(evf, JSON.stringify({ ...evBase, at: iso(340), event: 'SessionStart', source: 'compact' }) + '\n');

  // The board reads it (its next tick): the row stays at rest.
  await sleep(4000);
  const seen = await until(async () => {
    const pg = await (await fetch(`${base}/api/desk/chat?key=${encodeURIComponent(key)}`)).json();
    return (pg.items || []).some((x) => x.kind === 'compacted') ? pg : null;
  }, 15000);
  const row = await rowOf();
  check('row_at_rest_after_idle_compaction', !!row && row.state !== 'working' && row.group !== 'moving', JSON.stringify(row && { state: row.state, group: row.group, now: row.now }));
  check('row_no_thinking_about_the_summary', !!row && !/Thinking about|continued from a previous/.test(JSON.stringify(row)), JSON.stringify(row && row.now));
  const items = (seen && seen.items) || [];
  const last = items[items.length - 1];
  check('hub_chat_quiet_line_last_never_his_bubble', !!last && last.kind === 'compacted' && last.idle === true && !items.some((x) => x.kind === 'you' && /continued from a previous/.test(x.text)) && !items.some((x) => x.kind === 'live'), items.map((x) => x.kind).join(','));

  fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
  const url = (hash) => `${PH}/?k=${encodeURIComponent(KEY)}${hash}`;
  const look = async (w, h, theme) => {
    const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    await c.addInitScript(() => { try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ } });
    if (theme === 'light') await c.addInitScript(() => { try { localStorage.setItem('mc.theme', '"light"'); } catch { /* none */ } });
    const p = await c.newPage();
    p.on('pageerror', (e) => check(`no_page_error_${w}`, false, e.message));
    await p.goto(url('#/desk'));
    await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
    await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; b.dataset.dkLast = '1'; document.getElementById('dk').appendChild(b); b.click(); }, key);
    await until(() => p.evaluate(() => !!document.querySelector('#dk-ch .ch-compacted')), 15000);
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await sleep(400);
    const v = await p.evaluate(() => {
      const all = [...document.querySelectorAll('#dk-ch > *')];
      const line = document.querySelector('#dk-ch .ch-compacted');
      const r = line ? line.getBoundingClientRect() : null;
      return {
        line: line ? line.innerText.trim() : null, last: !!line && all[all.length - 1] === line, inside: !!r && r.left >= 0 && r.right <= document.documentElement.clientWidth,
        mine: [...document.querySelectorAll('#dk-ch .ch-me')].map((x) => x.innerText), think: !!document.querySelector('#dk-ch [data-ch-think]'),
        scroll: document.documentElement.scrollWidth, W: document.documentElement.clientWidth,
      };
    });
    const tag = `${w}_${theme}`;
    check(`chat_quiet_line_compacted_while_idle_last_${tag}`, !!v.line && v.line.startsWith(EN['desk.chatCompactedIdle']) && /\d/.test(v.line) && v.last && v.inside, JSON.stringify(v));
    check(`chat_summary_never_his_bubble_${tag}`, v.mine.length >= 1 && v.mine.some((x) => x.includes(ASK)) && !v.mine.some((x) => /continued from a previous/.test(x)), JSON.stringify(v.mine));
    check(`chat_no_thinking_bubble_${tag}`, !v.think);
    check(`chat_nothing_sideways_${tag}`, v.scroll <= v.W, `${v.scroll} in ${v.W}`);
    const f = path.join(OUT, `compacted-${w}-${theme}.png`);
    await p.screenshot({ path: f });
    pictures.push(f);
    await c.close();
  };
  await look(412, 915, 'dark');
  await look(360, 780, 'light');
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
