#!/usr/bin/env node
// The person's own commands in a session's chat on the phone (2026-12-01:
// "Sending a ! has no feedback in the new chat"), on the made-up board of
// desk-board.mjs, in headless Chromium at 412 x 915, signed in as a phone.
// garden-planner's chat; what the box sends reaches the hub's reply route
// (answered here, this pane plays no Claude Code) and the session's
// transcript is written here as Claude Code writes it.
//
// It checks, by the person's taps and what the chat then shows:
// - "! echo hi" sent: his bubble at once, monospace, with its running mark
//   (never Claude's thinking bubble); the transcript has its words: still
//   running; its output written: "hi" under it, ok;
// - "! ls /nowhere": failed, its error in the failure colour;
// - "! true": "ok, no output";
// - "! seq 1 30": its first 8 lines, Show all 30 lines opening the rest in
//   place, Show less folding it again;
// - "/compact": "/compact ran" with what Claude Code printed ("Compacted"),
//   its terminal key hint left out;
// - a turn he stopped (Stop, Esc): "You stopped it here" after its steps;
// - nothing cut at 412: no sideways scroll, every block inside the screen;
// - "! sh launch-fp.sh" (a build's log), at 360 and 412, dark and light:
//   every command's box as wide as a reply at its widest, whatever the
//   command; its lines broken only between words; its box drawing
//   characters in their columns; no sideways scroll.
//
//   node tools/bang-web-check.mjs [OUT]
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
  const OUT = path.resolve(process.argv[2] || path.join(APP, '.tmp', 'bang-web-check'));
  const WORK = runDir('rvbg-');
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
    const st = await hub.state();
    const proj = (st.projects || []).find((x) => x.id === 'garden-planner');
    const sess = proj && (proj.sessions || []).find((x) => x.surfaceId && x.transcript);
    const sf = sess ? sess.surfaceId : ((st.checkpoints || []).find((c) => c.projectId === 'garden-planner' && c.surfaceId) || {}).surfaceId;
    check('garden_planner_session_on_the_board', !!sf, JSON.stringify((proj && proj.sessions || []).map((x) => x.surfaceId)));
    const CHAT = `garden-planner/${sf}`;
    fs.mkdirSync(path.join(WORK, 'browser-home'), { recursive: true });
    browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' } });
    const c = await browser.newContext({ proxy: phoneProxy(board.standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    const p = await c.newPage();
    p.on('pageerror', (e) => check('no_page_error', false, e.message));
    const shot = async (name) => { await p.evaluate(() => { for (const t of document.querySelectorAll('#toast')) t.hidden = true; }); await sleep(250); const f = path.join(OUT, name + '.png'); await p.screenshot({ path: f }); pictures.push(f); };
    await p.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
    await p.waitForSelector('#dk .dk-card', { timeout: 20000 });
    await p.evaluate((k) => { const b = document.createElement('button'); b.dataset.dk = 'chat'; b.dataset.dkKey = `s:${k}`; document.getElementById('dk').appendChild(b); b.click(); }, CHAT);
    await until(() => p.evaluate(() => !document.getElementById('dk-chat').hidden && !/^Reading/.test(document.getElementById('dk-ch').innerText.trim())), 15000);

    // Its transcript, written here as Claude Code writes it.
    const TR = hub.transcript('garden-planner');
    const head = JSON.parse(fs.readFileSync(TR, 'utf8').split('\n')[0]);
    let un = 0;
    const rec = (o) => fs.appendFileSync(TR, JSON.stringify({ isSidechain: false, cwd: head.cwd, sessionId: head.sessionId, uuid: `bg${++un}`, timestamp: new Date().toISOString(), ...o }) + '\n');
    const user = (content, extra = {}) => rec({ type: 'user', message: { role: 'user', content }, ...extra });
    const replies = [];
    await p.route('**/api/desk/reply', async (route) => { try { replies.push(JSON.parse(route.request().postData() || '{}')); } catch { /* none */ } await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, delivered: 'now', sent: '' }) }); });
    const send = async (text) => {
      await p.fill('#dk-ch-foot textarea', text);
      await p.tap('#dk-ch-foot button[type=submit]');
      return until(() => replies.some((x) => x.text === text), 10000);
    };
    // His bubble with these words, and the block under it: { mono, state, head, lines, errColor, more, think }.
    const block = (words) => p.evaluate((w) => {
      const me = [...document.querySelectorAll('#dk-ch .ch-me')].filter((m) => { const b = m.querySelector('.bb'); return b && b.innerText.trim() === w; }).pop();
      if (!me) return null;
      const b = me.querySelector('.bb'), r = me.querySelector('.ch-run');
      const rr = r ? r.getBoundingClientRect() : null;
      const e = r && r.querySelector('.rb .e');
      return {
        n: [...document.querySelectorAll('#dk-ch .ch-me .bb')].filter((x) => x.innerText.trim() === w).length,
        mono: /mono|Menlo/i.test(getComputedStyle(b).fontFamily),
        state: r ? [...r.classList].filter((x) => x !== 'ch-run').join(' ') : null,
        head: r ? r.querySelector('.rh').innerText.trim() : null,
        dot: !!(r && r.querySelector('.rh .live')),
        lines: r ? [...r.querySelectorAll('.rb span')].map((s) => s.innerText) : [],
        errColor: e ? getComputedStyle(e).color : null,
        okColor: r ? getComputedStyle(r.querySelector('.rh')).color : null,
        more: r && r.querySelector('.rm') ? r.querySelector('.rm').innerText.trim() : null,
        left: rr ? Math.round(rr.left) : null, right: rr ? Math.round(rr.right) : null,
        think: !!document.querySelector('#dk-ch [data-ch-think]'),
      };
    }, words);
    const near = async (words) => { await p.evaluate((w) => { const e = [...document.querySelectorAll('#dk-ch .ch-me')].filter((x) => x.innerText.includes(w)).pop(); if (e) e.scrollIntoView({ block: 'center' }); }, words); await sleep(300); };
    const bad = await p.evaluate(() => getComputedStyle(document.querySelector('.mc') || document.body).getPropertyValue('--bad').trim());

    // ---- "! echo hi": at once, running; then its output.
    check('echo_sent', !!(await send('! echo hi')), JSON.stringify(replies.slice(-1)));
    const b0 = await until(() => block('! echo hi'), 5000);
    check('echo_shows_at_once_monospace_running', !!b0 && b0.n === 1 && b0.mono && b0.state === 'running' && b0.dot && b0.head === T('desk.chatRunRunning') && !b0.think, JSON.stringify(b0));
    await near('! echo hi');
    await shot('bang-phone-running');
    user('<bash-input>echo hi</bash-input>');
    const b1 = await until(async () => { const b = await block('! echo hi'); return b && b.n === 1 && b.state === 'running' ? b : null; }, 8000);
    check('echo_in_transcript_still_running_once', !!b1, JSON.stringify(await block('! echo hi')));
    user('<bash-stdout>hi</bash-stdout><bash-stderr></bash-stderr>');
    const b2 = await until(async () => { const b = await block('! echo hi'); return b && b.state === 'ok' ? b : null; }, 8000);
    check('echo_done_hi_under_it', !!b2 && b2.n === 1 && b2.head === T('desk.chatRunOk') && JSON.stringify(b2.lines) === '["hi"]' && !b2.dot && !b2.more, JSON.stringify(b2));
    await near('! echo hi');
    await shot('bang-phone-done');

    // ---- a failure, no output, a long output.
    await send('! ls /nowhere');
    user('<bash-input>ls /nowhere</bash-input>');
    user('<bash-stdout></bash-stdout><bash-stderr>ls: /nowhere: No such file or directory\n</bash-stderr>');
    const f1 = await until(async () => { const b = await block('! ls /nowhere'); return b && b.state === 'failed' ? b : null; }, 8000);
    check('failure_failed_its_error_in_the_failure_colour', !!f1 && f1.head === T('desk.chatRunFailed') && JSON.stringify(f1.lines) === '["ls: /nowhere: No such file or directory"]' && !!f1.errColor && f1.errColor === f1.okColor, JSON.stringify({ f1, bad }));
    await near('! ls /nowhere');
    await shot('bang-phone-failed');
    await send('! true');
    user('<bash-input>true</bash-input>');
    user('<bash-stdout>(Bash completed with no output)</bash-stdout><bash-stderr></bash-stderr>');
    const q1 = await until(async () => { const b = await block('! true'); return b && b.state === 'ok' ? b : null; }, 8000);
    check('no_output_ok_no_output', !!q1 && q1.head === T('desk.chatRunOkEmpty') && !q1.lines.length, JSON.stringify(q1));
    await send('! seq 1 30');
    user('<bash-input>seq 1 30</bash-input>');
    user(`<bash-stdout>${Array.from({ length: 30 }, (_, i) => i + 1).join('\n')}</bash-stdout><bash-stderr></bash-stderr>`);
    const l1 = await until(async () => { const b = await block('! seq 1 30'); return b && b.state === 'ok' ? b : null; }, 8000);
    check('long_output_folded_to_8_with_show_all', !!l1 && l1.lines.join(',') === '1,2,3,4,5,6,7,8' && l1.more === T('desk.chatRunShowAll', { n: 30 }), JSON.stringify(l1));
    await near('! seq 1 30');
    await shot('bang-phone-long-folded');
    await p.tap('#dk-ch .ch-run [data-dk="chat-run"]');
    const l2 = await until(async () => { const b = await block('! seq 1 30'); return b && b.lines.length === 30 ? b : null; }, 5000);
    check('show_all_opens_the_rest_in_place', !!l2 && l2.lines[29] === '30' && l2.more === T('desk.chatRunShowLess'), JSON.stringify(l2));
    await near('! seq 1 30');
    await shot('bang-phone-long-open');
    await p.tap('#dk-ch .ch-run [data-dk="chat-run"]');
    const l3 = await until(async () => { const b = await block('! seq 1 30'); return b && b.lines.length === 8 ? b : null; }, 5000);
    check('show_less_folds_it_again', !!l3, JSON.stringify(await block('! seq 1 30')));

    // ---- a slash command: what Claude Code printed.
    await send('/compact');
    const s0 = await until(() => block('/compact'), 5000);
    check('slash_shows_at_once_running', !!s0 && s0.mono && s0.state === 'running' && s0.head === T('desk.chatSlashRunning', { name: '/compact' }) && !s0.think, JSON.stringify(s0));
    rec({ type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', compactMetadata: { trigger: 'manual' } });
    user('This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.', { isCompactSummary: true, isVisibleInTranscriptOnly: true });
    user('<local-command-caveat>The command below was run directly in Claude Code.</local-command-caveat>', { isMeta: true });
    user('<command-name>/compact</command-name>\n            <command-message>compact</command-message>\n            <command-args></command-args>');
    user('<local-command-stdout>\u001b[2mCompacted (ctrl+o to see full summary)\u001b[22m</local-command-stdout>');
    const s1 = await until(async () => { const b = await block('/compact'); return b && b.state === 'ok' ? b : null; }, 8000);
    check('slash_ran_with_what_it_printed', !!s1 && s1.n === 1 && s1.head === T('desk.chatSlashRan', { name: '/compact' }) && JSON.stringify(s1.lines) === '["Compacted"]', JSON.stringify(s1));
    const summary = await p.evaluate(() => document.getElementById('dk-ch').innerText.includes('This session is being continued'));
    check('compaction_summary_not_shown_as_his', !summary);
    await near('/compact');
    await shot('bang-phone-slash');

    // ---- a turn he stopped.
    await send('Rebuild the whole site');
    user('Rebuild the whole site');
    rec({ type: 'assistant', message: { model: 'claude-opus-5-5', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'bg-t1', name: 'Bash', input: { command: 'npm run build', description: 'Build the site' } }] } });
    user('[Request interrupted by user for tool use]');
    rec({ type: 'system', subtype: 'turn_duration', durationMs: 3000 });
    const stop = await until(() => p.evaluate((w) => { const e = document.querySelector('#dk-ch .ch-stopped'); return e ? e.innerText.trim() : null; }), 8000);
    check('stopped_turn_says_so', !!stop && stop.startsWith(T('desk.chatStopped')), stop);

    const fit = await p.evaluate(() => ({ scroll: document.documentElement.scrollWidth, W: document.documentElement.clientWidth, out: [...document.querySelectorAll('#dk-ch .ch-run')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < -0.5 || r.right > document.documentElement.clientWidth + 0.5; }).length }));
    check('nothing_cut_412', fit.scroll <= fit.W && !fit.out, JSON.stringify(fit));
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await shot('bang-phone-stopped');

    // ---- terminal output reads as terminal output (2026-12-03: "is it normal the width is compressed?", the box as
    // narrow as his short command, its lines broken every 13 characters): a short command's box as wide as a reply
    // (the chat's reading width), whatever the command; its lines wrapped only at that width, never inside a word;
    // the box drawing characters in their columns. At 360 and 412, dark and light.
    const FP = ['◇  Build', '├  Build', '│  Delegating to vite build', 'vite v8.3.6 building ssr environment for production...', 'transforming...',
      '✓ 61 modules transformed.', 'rendering chunks...', 'dist/server/entry-server.js  184.21 kB │ gzip: 52.10 kB │ map: 612.40 kB',
      'dist/server/index.js  2.04 kB │ gzip: 0.91 kB', '✓ built in 1.42s', '│', '└  Done in 3.1s'];
    await send('! sh launch-fp.sh');
    user('<bash-input>sh launch-fp.sh</bash-input>');
    user(`<bash-stdout>${FP.join('\n')}</bash-stdout><bash-stderr></bash-stderr>`);
    const fp = await until(async () => { const b = await block('! sh launch-fp.sh'); return b && b.state === 'ok' ? b : null; }, 8000);
    check('fp_output_folded_to_8_with_show_all', !!fp && fp.lines.join('\n') === FP.slice(0, 8).join('\n') && fp.more === T('desk.chatRunShowAll', { n: FP.length }), JSON.stringify(fp));
    // Each command's box: as wide as the chat's reading width (a reply's widest bubble), ending where his bubble ends;
    // each output line broken only between words (a word wider than the box aside); its columns.
    const measure = () => p.evaluate(() => {
      const ch = document.getElementById('dk-ch');
      const probe = document.createElement('div');
      probe.className = 'ch-it'; probe.style.width = '100%'; probe.style.visibility = 'hidden';
      ch.appendChild(probe);
      const read = probe.getBoundingClientRect().width;
      probe.remove();
      const boxes = [...ch.querySelectorAll('.ch-me')].filter((m) => m.querySelector('.ch-run')).map((m) => {
        const r = m.querySelector('.ch-run'), bb = m.querySelector('.bb');
        const rr = r.getBoundingClientRect(), br = bb.getBoundingClientRect();
        const breaks = [];
        let cols = null;
        for (const s of r.querySelectorAll('.rb span')) {
          const tn = s.firstChild;
          if (!tn || tn.nodeType !== 3) continue;
          const text = tn.textContent;
          const rg = document.createRange();
          const at = (k) => { rg.setStart(tn, k); rg.setEnd(tn, k + 1); const q = rg.getClientRects(); return q.length ? q[0] : rg.getBoundingClientRect(); };
          const per = Math.floor(s.getBoundingClientRect().width / (at(0).width || 7));
          let top = at(0).top;
          for (let k = 1; k < text.length; k++) {
            const tk = at(k).top;
            if (tk <= top + 2) continue;
            // A break after a hyphen is one between words ("code-split").
            if (/[^\s-]/.test(text[k - 1]) && /\S/.test(text[k])) {
              const w0 = text.slice(0, k).search(/\S+$/), w1 = k + (text.slice(k).match(/^\S+/) || [''])[0].length;
              if (w1 - w0 <= per) breaks.push(`${text.slice(w0, w1)} @${k}`);
            }
            top = tk;
          }
          // The box drawing lines' fourth column against a plain line's.
          if (/^[\u2500-\u257F]  \S/.test(text) || /^vite /.test(text)) { cols = cols || {}; cols[text.slice(0, 4)] = Math.round((at(3).left - s.getBoundingClientRect().left) * 10) / 10; }
        }
        return { cmd: bb.innerText.trim(), w: Math.round(rr.width * 10) / 10, right: Math.round(rr.right), bbRight: Math.round(br.right), breaks, cols };
      });
      return { read: Math.round(read * 10) / 10, boxes, scroll: document.documentElement.scrollWidth, W: document.documentElement.clientWidth };
    });
    for (const [w, scheme] of [[412, 'dark'], [360, 'dark'], [360, 'light'], [412, 'light']]) {
      await p.setViewportSize({ width: w, height: w === 360 ? 800 : 915 });
      // Ravenry's light theme, as its theme switch sets it (app.js applyTheme).
      await p.evaluate((on) => { document.getElementById('mc').classList.toggle('light', on); document.body.classList.toggle('light', on); }, scheme === 'light');
      await sleep(300);
      const m = await measure();
      const wrong = m.boxes.filter((b) => Math.abs(b.w - m.read) > 1 || Math.abs(b.right - b.bbRight) > 1);
      check(`output_box_takes_the_reading_width_${w}_${scheme}`, m.boxes.length >= 6 && !wrong.length && m.boxes.some((b) => b.cmd === '! echo hi'), JSON.stringify({ read: m.read, n: m.boxes.length, wrong: wrong.map((b) => [b.cmd, b.w, b.right, b.bbRight]) }));
      check(`output_lines_never_broken_mid_word_${w}_${scheme}`, m.boxes.every((b) => !b.breaks.length), JSON.stringify(m.boxes.filter((b) => b.breaks.length).map((b) => [b.cmd, b.breaks])));
      const cols = (m.boxes.find((b) => b.cmd === '! sh launch-fp.sh') || {}).cols || {};
      check(`box_drawing_keeps_its_columns_${w}_${scheme}`, Object.keys(cols).length === 3 && new Set(Object.values(cols)).size === 1, JSON.stringify(cols));
      check(`nothing_sideways_${w}_${scheme}`, m.scroll <= m.W, JSON.stringify({ scroll: m.scroll, W: m.W }));
      await near('! sh launch-fp.sh');
      await shot(`bang-phone-fp-${w}-${scheme}`);
      if (w === 412 && scheme === 'dark') { await near('! echo hi'); await shot('bang-phone-echo-412-dark'); }
    }
    await p.unroute('**/api/desk/reply');
    await c.close();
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
