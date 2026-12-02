#!/usr/bin/env node
// The phone app back from the background, and a chat's first read
// (2026-11-30, the Android app: "Still shows a black screen on opening, and
// seems to catch up every status changes because it keeps changing what's
// displayed. And can't see the chat"). On the made-up board of
// desk-board.mjs, in headless Chromium at 412 x 915, signed in as a phone,
// with the app's own layer over the board (src/board.ts, built here) and a
// stand-in for the Android shell: every request and the live stream go
// through one channel to the page, in order, as MainActivity posts them.
// The page is frozen as Android's freezer holds the app in the background
// (its process stopped: no script runs, the stream's states wait), while
// reel-maker's session works through its steps; then it comes back. The CPU
// is slowed 4 times, as a phone's.
//
// It checks, by what the person sees:
// - back from the background, the Desk shows the board as it is now at once
//   and settles: reel-maker's line goes from the step it showed before to
//   its newest step, never through the steps in between, and the page
//   draws a few times, not once a state held back;
// - a decision saved while it was away is never said as just saved;
// - a chat opened as it comes back shows its bubbles within 2 s, never
//   behind the states held back;
// - a chat whose read never comes back (its answer lost on the way) never
//   stays on "Reading its chat": it says so and reads again, and shows the
//   chat; a Trace and a Live screen the same, in their own words;
// - the hub never queues a stream's states it has not read: a stream that
//   does not keep up gets the newest once it drains (its queue stays under
//   1 MB, measured by the hub's own stream size).
//
//   node tools/resume-web-check.mjs [OUT]
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runDir } from './run-dir.mjs';
import { playTurn } from './desk-chat-check.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const APP = path.resolve(HERE, '..');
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
// How long the app is away: past a decision's minute; then 30 s before a chat is opened on the way back.
const AWAY_S = Number(process.env.RESUME_AWAY_S) > 0 ? Number(process.env.RESUME_AWAY_S) : 75;
const AWAY2_S = 30;

// The Android shell's stand-in, in the page before any of its scripts: the `ravenryShell` channel MainActivity
// gives the page (WebMessageListener), answering `hello`, `http` (the board's fetch, done here and answered with its
// bytes), `hub.events` (the live stream, each event posted as `hub`) and the rest with nothing. Every message to the
// page goes one way, in the order it was posted, as the shell's main thread posts them. `__shell.drop`: the next
// answer to a path it matches is lost on the way; `__shell.lose`: every answer to one, while it is set.
const SHELL = `(() => {
  const F = window.fetch.bind(window), ES = window.EventSource;
  const sh = window.__shell = { drop: null, lose: null, dropped: [], states: [], frozenAt: 0 };
  let onmsg = null;
  const ls = [];
  const deliver = (o) => {
    const text = JSON.stringify(o);
    if (o.event === 'hub' && o.name === 'state') sh.states.push(performance.now());
    setTimeout(() => { const ev = { data: text }; if (onmsg) onmsg(ev); for (const f of ls) f(ev); }, 0);
  };
  const reply = (id, ok, result, error) => deliver(ok ? { id, ok: true, result: result === undefined ? null : result } : { id, ok: false, error });
  const b64 = (buf) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  let es = null;
  window.ravenryShell = {
    get onmessage() { return onmsg; }, set onmessage(f) { onmsg = f; },
    addEventListener(t, f) { if (t === 'message') ls.push(f); },
    postMessage(text) {
      const m = JSON.parse(text);
      const id = m.id;
      if (m.op === 'hello') return reply(id, true, { v: 1, platform: 'android', app: 'check', hub: { name: 'MacBook Pro' }, device: { id: 'check', name: 'Check phone' }, features: [], pending: null, launch: null });
      if (m.op === 'http') {
        const init = { method: m.method, headers: m.headers || {} };
        if (m.b64) init.body = Uint8Array.from(atob(m.b64), (c) => c.charCodeAt(0));
        F(m.path, init).then(async (r) => {
          const buf = await r.arrayBuffer();
          if (sh.drop && new RegExp(sh.drop).test(m.path)) { sh.drop = null; sh.dropped.push(m.path); return; }
          if (sh.lose && new RegExp(sh.lose).test(m.path)) { sh.dropped.push(m.path); return; }
          reply(id, true, { status: r.status, type: r.headers.get('Content-Type') || 'application/octet-stream', b64: b64(buf) });
        }, () => reply(id, false, null, 'The computer did not answer.'));
        return;
      }
      if (m.op === 'hub.events') {
        if (m.on && !es) {
          es = sh.es = new ES('/api/events');
          for (const n of ['state', 'decision', 'ideas', 'plan', 'phone']) es.addEventListener(n, (ev) => deliver({ event: 'hub', name: n, data: JSON.parse(ev.data) }));
          es.onopen = () => deliver({ event: 'link', state: 'up' });
          es.onerror = () => deliver({ event: 'link', state: 'down', error: null });
        } else if (!m.on && es) { es.close(); es = null; }
        return reply(id, true);
      }
      return reply(id, true, null);
    },
  };
  // What the page draws: each change to it, when (performance.now), and reel-maker's step on the Desk then.
  window.__draws = [];
  const look = () => { const d = document.getElementById('dk'); const m = d && /Cutting scene (\\d+)/.exec(d.innerText || ''); return m ? Number(m[1]) : null; };
  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(() => window.__draws.push({ at: performance.now(), scene: look(), toast: ((window.__notices || []).slice(-1)[0] || {}).text || '' })).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
})();`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  guardSpawns();
  const { lanAddress, phoneProxy } = await import('../../../hub/tools/as-phone.mjs');
  const { startDeskBoard } = await import('./desk-board.mjs');
  const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'resume-web-check'));
  const WORK = runDir('rvrs-');
  const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
  const LAN = lanAddress();
  if (!LAN) { console.error('This check needs a private Wi-Fi address on this Mac (only named in the Host header).'); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  let failed = 0, passed = 0;
  const pictures = [];
  const check = (name, ok, detail = '') => { console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${String(detail).slice(0, 900)}` : ''}`); if (ok) passed++; else failed++; };
  let board = null, browser = null, stopped = [];
  try {
    // The app's layer over the board, as the shell injects it (apps/phone/build.mjs).
    const esbuild = createRequire(path.join(REPO, 'package.json'))('esbuild');
    const DIST = path.join(WORK, 'phone-dist');
    await esbuild.build({ absWorkingDir: APP, entryPoints: { board: 'src/board.ts' }, outdir: DIST, bundle: true, minify: true, format: 'iife', platform: 'browser', target: ['chrome100'], logLevel: 'warning', loader: { '.css': 'empty' } });
    const BOARD_JS = fs.readFileSync(path.join(DIST, 'board.js'));
    const BOARD_CSS = fs.existsSync(path.join(APP, 'dist', 'board.css')) ? fs.readFileSync(path.join(APP, 'dist', 'board.css')) : Buffer.from('');

    board = await startDeskBoard(WORK);
    const { hub } = board;
    const base = hub.url;
    const PH = `http://${LAN}:${new URL(base).port}`;
    await fetch(base + '/api/phone/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
    await fetch(base + '/api/phone');
    const KEY = JSON.parse(fs.readFileSync(path.join(hub.home, '.ravenry', 'phone.json'), 'utf8')).key;
    const st0 = await hub.state();
    const row = st0.desk.sessions.find((s) => s.project === 'reel-maker');
    const chatKey = row.key;
    console.log(`MEASURE  one state of this board: ${Math.round(JSON.stringify(st0).length / 1024)} KB`);
    fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
    browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
    const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    // Every card full here, as these checks were written: Seen, still waiting has its own check (seen-web-check.mjs).
    await c.addInitScript(() => { try { localStorage.setItem('ravenry.seenOff', '1'); } catch { /* none */ } });
    const shot = async (p, name) => { const f = path.join(OUT, name + '.png'); await p.screenshot({ path: f }); pictures.push(f); };
    const p = await c.newPage();
    p.on('pageerror', (e) => check('no_page_error', false, e.message));
    // Signed in as the phone first (its cookie), then the board as the app has it.
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
    await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
    await c.addInitScript(SHELL);
    // The board's page as the shell serves it (MainActivity boardPage): the hub's own, the app's layer first in its head.
    const PAGE = (await (await fetch(base + '/')).text()).replace('<head>', '<head>\n<script src="/phone/board.js"></script>');
    await c.route((u) => u.pathname === '/', (route) => route.fulfill({ body: PAGE, contentType: 'text/html; charset=utf-8', headers: { 'Cache-Control': 'no-store' } }));
    // RESUME_PAGE=<git ref>: the board's own scripts as they are at that commit, to see the page before a change.
    if (process.env.RESUME_PAGE) {
      const { execFileSync } = await import('node:child_process');
      for (const f of ['app.js', 'desk-view.js']) {
        const body = execFileSync('git', ['-C', REPO, 'show', `${process.env.RESUME_PAGE}:hub/public/${f}`]);
        await c.route((u) => u.pathname === `/${f}`, (route) => route.fulfill({ body, contentType: 'text/javascript', headers: { 'Cache-Control': 'no-store' } }));
      }
    }
    await c.route((u) => u.pathname === '/phone/board.js', (route) => route.fulfill({ body: BOARD_JS, contentType: 'text/javascript' }));
    await c.route((u) => u.pathname === '/phone/board.css', (route) => route.fulfill({ body: BOARD_CSS, contentType: 'text/css' }));
    await p.goto('about:blank');
    await p.goto(`${PH}/#/desk`);
    await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
    const inApp = await p.evaluate(() => !!window.ravenryApp && window.ravenryApp.platform === 'android' && !!window.__shell);
    check('board_runs_as_in_the_app', inApp);
    const cdp = await c.newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // Frozen as Android's freezer holds an app in the background: its page's process stopped (no script runs; what
    // the hub sends waits for it, in the browser and in the hub), then let go.
    const bcdp = await browser.newBrowserCDPSession();
    const renderers = async () => (await bcdp.send('SystemInfo.getProcessInfo')).processInfo.filter((x) => x.type === 'renderer').map((x) => x.id);
    const freeze = async () => { stopped = await renderers(); for (const pid of stopped) process.kill(pid, 'SIGSTOP'); };
    const thaw = async () => { for (const pid of stopped.splice(0)) process.kill(pid, 'SIGCONT'); };
    const turn = playTurn(board);
    const scene = () => p.evaluate(() => { const d = document.getElementById('dk'); const m = d && /Cutting scene (\d+)/.exec(d.innerText || ''); return m ? Number(m[1]) : null; });
    // reel-maker works through `n` scenes, one every 2.5 s (the hub's tick is 2 s), from scene `from`.
    const work = async (from, n) => { for (let k = from; k < from + n; k++) { turn.step(`Cutting scene ${k}.`, `ffmpeg -i scene${k}.mp4 -vf scale=1080:-2 out${k}.mp4`); await sleep(2500); } return from + n - 1; };

    // ---- Back from the background: the board as it is now at once, never each state in turn.
    turn.start('Cut the reel into its scenes');
    await work(1, 1);
    const before = await until(scene, 15000);
    check('desk_shows_reel_maker_at_work_before', before === 1, String(before));
    const back0 = await p.evaluate(() => ({ draws: window.__draws.length, states: window.__shell.states.length, now: performance.now() }));
    const wall0 = Date.now();
    await freeze();
    // A decision saved as the phone went away (an agent recording the person's words), more than its minute before it
    // comes back: never said on the way back as just saved.
    const DECIDED = 'Keep the reel under a minute, the ending card included';
    const dr = await fetch(base + '/api/decisions/record', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ quote: DECIDED, project: 'reel-maker' }) }).then((r) => r.json()).catch((e) => ({ error: e.message }));
    const last = await work(2, Math.round(AWAY_S / 2.5));
    await sleep(Math.max(0, AWAY_S * 1000 - (Date.now() - wall0)));
    back0.now += Date.now() - wall0;
    await thaw();
    if (process.env.RESUME_DIAG) for (let i = 0; i < 20; i++) { await sleep(2000); console.log('DIAG', i * 2 + 2, 's', JSON.stringify(await p.evaluate(() => ({ states: window.__shell.states.length, draws: window.__draws.length, scene: (window.__draws[window.__draws.length - 1] || {}).scene, es: window.__shell.es && window.__shell.es.readyState })))); }
    await shot(p, 'open-after-0ms');
    await sleep(300);
    await shot(p, 'open-after-300ms');
    await sleep(6000);
    await shot(p, 'open-after-6s');
    const after = await p.evaluate((b) => {
      const d = window.__draws.filter((x) => x.at > b.now);
      const scenes = [];
      for (const x of d) if (x.scene != null && scenes[scenes.length - 1] !== x.scene) scenes.push(x.scene);
      // Drawn in its first 3 s back: what the states held back would have stepped through.
      const first = d.filter((x) => x.at - b.now < 3000);
      return { draws: first.length, states: window.__shell.states.filter((t) => t > b.now && t - b.now < 3000).length, scenes, settledMs: first.length ? Math.round(first[first.length - 1].at - b.now) : 0, toasts: [...new Set(d.map((x) => x.toast).filter(Boolean))] };
    }, back0);
    console.log(`MEASURE  back after ${AWAY_S} s away (CPU 4x slower), its first 3 s: ${after.states} states handed over, ${after.draws} draws, the last ${after.settledMs} ms after it came back; reel-maker's steps shown ${JSON.stringify(after.scenes)}`);
    check('back_shows_the_newest_step_at_once_never_the_ones_between', after.scenes.length >= 1 && after.scenes[after.scenes.length - 1] === last && after.scenes.every((s) => s === last || s === before), JSON.stringify({ before, last, scenes: after.scenes }));
    check('back_settles_in_a_few_draws', after.draws <= 6, JSON.stringify(after));
    check('back_never_says_an_old_decision_as_just_saved', !!dr.ok && !after.toasts.some((t) => t.includes(DECIDED.slice(0, 28))), JSON.stringify({ toasts: after.toasts, recorded: dr.ok }));

    // ---- A chat opened as it comes back: its bubbles soon, never behind the states held back.
    await freeze();
    const t1 = Date.now();
    await work(last + 1, Math.round(AWAY2_S / 2.5));
    await sleep(Math.max(0, AWAY2_S * 1000 - (Date.now() - t1)));
    await thaw();
    const tap = Date.now();
    await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); }, chatKey);
    await sleep(400);
    await shot(p, 'chat-after-400ms');
    const shown = await until(() => p.evaluate(() => document.querySelectorAll('#dk-ch .ch-it, #dk-ch .ch-me').length > 0), 20000, 50);
    const chatMs = Date.now() - tap;
    console.log(`MEASURE  a chat opened on the way back after ${AWAY2_S} s away: its bubbles ${shown ? `in ${chatMs} ms` : 'not in 20 s'}`);
    check('chat_opened_on_the_way_back_shows_within_2s', !!shown && chatMs <= 2000, `${chatMs} ms`);
    await shot(p, 'chat-shown');
    await p.evaluate(() => { const b = document.querySelector('[data-act="pn-back"]'); if (b) b.click(); });
    await sleep(500);

    // ---- A chat whose read is lost on the way: never "Reading its chat" for good, never its old items as all there is.
    // Opened again, it shows its last items at once (the instant chat keeps the six read last), then reads what is new
    // (a tail read). Its reads are lost while the connection loses them (reel-maker writes on: a single lost read is
    // made good by the next one its writing starts, so all are lost here until the line shows).
    await p.evaluate(() => { window.__shell.lose = '^/api/desk/chat\\?'; });
    const t2 = Date.now();
    await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); }, chatKey);
    const kept = await p.evaluate(() => document.querySelectorAll('#dk-ch .ch-it, #dk-ch .ch-me').length);
    check('chat_lost_read_shows_its_kept_items_first', kept > 0, `${kept} items`);
    const said = await until(() => p.evaluate((w) => (document.getElementById('dk-ch').innerText.includes(w) ? true : null), EN['desk.chatRetrying'] || '\u0000'), 20000, 100);
    const saidMs = Date.now() - t2;
    await p.evaluate(() => { window.__shell.lose = null; });
    if (said) await shot(p, 'chat-lost-read-says-so');
    else await shot(p, 'chat-lost-read-after-20s');
    check('chat_lost_read_says_so_and_reads_again', !!said, `${saidMs} ms; dropped ${JSON.stringify(await p.evaluate(() => window.__shell.dropped))}; showing ${JSON.stringify(await p.evaluate(() => document.getElementById('dk-ch').innerText.trim().slice(0, 120)))}`);
    // Read again: the line goes once what is new arrived, the chat shown.
    const again = await until(() => p.evaluate((w) => document.querySelectorAll('#dk-ch .ch-it, #dk-ch .ch-me').length > 0 && !document.getElementById('dk-ch').innerText.includes(w), EN['desk.chatRetrying']), 20000, 100);
    check('chat_lost_read_then_shows_the_chat', !!again, `${Date.now() - t2} ms after it opened`);
    if (again) await shot(p, 'chat-lost-read-then-shown');

    // ---- Trace and Live the same: a first read lost on the way says so and reads again, never "Reading..." for good.
    for (const [name, dkAct, path, box, loadingKey, againKey] of [['trace', 'trace', '^/api/desk/trace\\?', 'dk-tr-body', 'ptrace.loading', 'ptrace.retrying'], ['live', 'live', '^/api/live\\?', 'dk-ls-body', 'plive.loading', 'plive.retrying']]) {
      await p.evaluate((x) => { window.__shell.drop = x; }, path);
      const t3 = Date.now();
      await p.evaluate(([k, a]) => { const b = document.createElement('button'); b.dataset.dk = a; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); }, [chatKey, dkAct]);
      const first = await p.evaluate((id) => document.getElementById(id).innerText.trim(), box);
      check(`${name}_lost_read_shows_reading_first`, first === EN[loadingKey], first);
      const says = await until(() => p.evaluate(([id, w]) => (document.getElementById(id).innerText.includes(w) ? true : null), [box, EN[againKey]]), 20000, 100);
      if (says) await shot(p, `${name}-lost-read-says-so`);
      check(`${name}_lost_read_says_so_and_reads_again`, !!says, `${Date.now() - t3} ms; showing ${JSON.stringify(await p.evaluate((id) => document.getElementById(id).innerText.trim().slice(0, 120), box))}`);
      const shown = await until(() => p.evaluate(([id, a, b]) => { const x = document.getElementById(id).innerText.trim(); return x && x !== a && x !== b ? x.slice(0, 80) : null; }, [box, EN[loadingKey], EN[againKey]]), 20000, 100);
      check(`${name}_lost_read_then_shows_it`, !!shown, `${Date.now() - t3} ms after it opened: ${shown}`);
      if (shown) await shot(p, `${name}-lost-read-then-shown`);
      await p.evaluate(() => { const b = document.querySelector('[data-act="pn-back"]'); if (b) b.click(); });
      await sleep(500);
    }
    turn.reply('The reel is cut into its scenes.');
    await c.close();
  } catch (e) {
    check('ran_to_the_end', false, e.stack || e.message);
  } finally {
    for (const pid of stopped) { try { process.kill(pid, 'SIGCONT'); } catch { /* gone */ } }
    if (browser) await browser.close().catch(() => {});
    if (board) board.stop();
  }
  console.log(`\n${passed} passed, ${failed} failed. Pictures in ${OUT}:`);
  for (const f of pictures) console.log('  ' + f);
  if (!failed) { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch { /* left */ } } else console.log(`Its board kept in ${WORK}`);
  process.exit(failed ? 1 : 0);
}

