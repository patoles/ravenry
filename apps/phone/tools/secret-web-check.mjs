#!/usr/bin/env node
// A secret's field keeps what was typed (2026-12-09: "When writting inside a
// credential card input, clicking anywhere empties the input"). Headless
// Chromium, against a made-up board on a throwaway HOME (127.0.0.1) where a
// plain shell pane waits on a real `ravenry secret --env FLOW_SECRET -- sh -c
// ...`, a harmless program that prints only the length and the start of a
// SHA-256 of what it got. A throwaway value, never a real credential.
//
// The phone board's secret screen (#/cp/<id>) as a browser draws it, with
// the page's own field (a shell without the private keyboard), at a phone's
// width (390 x 844) and an iPad's (820 x 1180): part of the secret typed,
// taps elsewhere (the question, the promises, the page's foot, the field's
// frame), the screen drawn again (a send too short, and at the phone's width
// a new board state), each time the same field still holding what was typed
// (and the keyboard back in it when it had it); the rest typed and Send: the
// program got exactly that value, and the value is in no file of the board
// (the hub's state and logs, the daemon's, the page's storage).
//
//   node tools/secret-web-check.mjs [OUT]     (after node build.mjs; RAVENRY_CHROME: the Chromium to run)
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startDemoHub } from '../../desktop/tools/demo-hub.mjs';
import { runDir } from './run-dir.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const REPO = path.resolve(APP_DIR, '..', '..');
const args = process.argv.slice(2);
const OUT = path.resolve(args[0] || path.join(APP_DIR, '.tmp', 'secret-web-check'));
const WORK = runDir('rvs-');
const BIN = path.resolve(process.env.RAVENRYD || path.join(REPO, 'daemon', 'ravenryd'));
const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function until(fn, ms = 15000, every = 150) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}
let failed = 0;
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`); if (!ok) failed++; };
const q = (x) => `'${String(x).replace(/'/g, "'\\''")}'`;
// What the program says it got: the length and the first 16 hex of its SHA-256 (never the value).
const said = (v) => `len ${[...v].length} sha ${crypto.createHash('sha256').update(v).digest('hex').slice(0, 16)}`;
const PROGRAM = 'printf "len %s sha %s\\n" "${#FLOW_SECRET}" "$(printf %s "$FLOW_SECRET" | shasum -a 256 | cut -c1-16)"';

const RT = path.join(WORK, 'rt');
fs.mkdirSync(RT, { recursive: true, mode: 0o700 });
const localEnv = { HOME: WORK, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', TERM: 'xterm-256color', RAVENRY_RUNTIME_DIR: RT, RAVENRY_STATE_DIR: path.join(WORK, 'state') };
let hub = null, serve = null, browser = null;
const secrets = [];
try {
  execFileSync(BIN, ['serve', '--detach'], { env: localEnv });
  hub = await startDemoHub({ dir: path.join(WORK, 'hub'), port: await freePort(), runtime: RT, alerts: false, panes: ['paper-boat'], env: { MC_NO_EVENTS: '0', RAVENRY_DAEMON_BIN: BIN, RAVENRY_STATE_DIR: path.join(WORK, 'hub-state') } });
  const PORT = await freePort();
  serve = spawn(process.execPath, [path.join(HERE, 'serve.mjs'), '--port', String(PORT), '--hub', hub.url], { stdio: 'ignore', env: { PATH: process.env.PATH, HOME: WORK } });
  await until(() => fetch(`http://127.0.0.1:${PORT}/phone/`).then((r) => r.ok), 10000);
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(WORK, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' }, ...(process.env.RAVENRY_CHROME ? { executablePath: process.env.RAVENRY_CHROME } : {}) });

  /** A pane asks for a secret for the program; its card once the hub has it, and where the program's words go. */
  async function asks(title) {
    const out = path.join(WORK, `${title.replace(/\W+/g, '-')}.out`);
    const script = path.join(WORK, `${title.replace(/\W+/g, '-')}.sh`);
    fs.writeFileSync(script, [`'${BIN}' secret ${q(title)} --env FLOW_SECRET -- sh -c ${q(PROGRAM)} >${q(out)} 2>&1`, 'exec sleep 100000'].join('\n') + '\n', { mode: 0o755 });
    const loose = path.join(WORK, 'scratch');
    fs.mkdirSync(loose, { recursive: true });
    execFileSync(BIN, ['new', '--cwd', loose, '--name', title, '--size', '90x30', '--', '/bin/sh', script], { env: localEnv, encoding: 'utf8' });
    const cp = await until(async () => ((await hub.state()).checkpoints || []).find((c) => c.kind === 'secret' && c.state === 'open' && c.title === title) || null, 30000);
    if (!cp) throw new Error(`the secret card "${title}" never reached the hub`);
    return { cp, out };
  }

  for (const [w, h, tag] of [[390, 844, 'phone'], [820, 1180, 'ipad']]) {
    const value = `chk-${tag}-${crypto.randomBytes(6).toString('hex')}`;
    secrets.push(value);
    const head = value.slice(0, 3), rest = value.slice(3);
    const { cp, out } = await asks(`Check token ${tag}`);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark', hasTouch: true, isMobile: tag === 'phone' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => check(`${tag}_no_page_error`, false, e.message));
    await p.goto(`http://127.0.0.1:${PORT}/phone/#/cp/${encodeURIComponent(cp.id)}`);
    const field = await until(() => p.evaluate(() => !!document.querySelector('input.sfin')), 20000);
    check(`${tag}_secret_screen_with_its_field`, !!field);
    if (!field) { await p.screenshot({ path: path.join(OUT, `${tag}-no-field.png`) }); await ctx.close(); continue; }
    // The field as it is now: its value (read by the check only), the same element as first drawn, the keyboard in it.
    await p.evaluate(() => { window.__sfin = document.querySelector('input.sfin'); });
    const read = () => p.evaluate(() => { const i = document.querySelector('input.sfin'); return { v: i ? i.value : null, same: i === window.__sfin, focused: !!i && document.activeElement === i }; });
    await p.tap('input.sfin');
    await p.keyboard.type(head);
    let r = await read();
    check(`${tag}_typed`, r.v === head && r.focused, `${r.v ? r.v.length : 0} characters, focused ${r.focused}`);
    // Taps elsewhere on the screen: its question, the promises, the line it goes to, the page's foot, the field's frame.
    for (const [what, sel] of [['the question', 'h2.sm'], ['the promises', 'ul.pprom'], ['what it is for', 'p.det'], ['the field\'s frame', 'div.psfld'], ['the page between its words and Send', null]]) {
      // (By its selector, found again at the tap: the screen is drawn again whenever a board state comes.)
      if (sel) { if (await p.locator(sel).count()) await p.locator(sel).first().tap({ position: { x: 4, y: 4 } }); else { check(`${tag}_tap_${what.replace(/\W+/g, '_')}`, false, `no ${sel}`); continue; } }
      else {
        // The page itself: right of the promises, above Send (no word or control there).
        const at = await p.evaluate(() => { const a = document.querySelector('ul.pprom').getBoundingClientRect(), b = document.querySelector('.pcp-b').getBoundingClientRect(); return { x: Math.min(innerWidth - 4, a.right + 2), y: Math.round((a.bottom + b.top) / 2) }; });
        await p.touchscreen.tap(at.x, at.y);
      }
      await sleep(250);
      r = await read();
      check(`${tag}_kept_after_a_tap_on_${what.replace(/\W+/g, '_')}`, r.v === head && r.same, `${r.v == null ? 'no field' : `${r.v.length} characters`}, same field ${r.same}`);
    }
    // Drawn again: Send with what is there, too short, says so (the screen is drawn again with its error).
    await p.tap('input.sfin');
    await p.evaluate(() => { window.__pcp = document.querySelector('.pcp'); });
    await p.tap('.pcp-b .btn.pri');
    const err = await until(() => p.evaluate(() => (document.querySelector('.pcp .err') || {}).textContent || ''), 5000);
    const redrawn = await p.evaluate(() => !!window.__pcp && !window.__pcp.isConnected);
    r = await read();
    check(`${tag}_too_short_says_so_and_keeps_it`, !!err && redrawn && r.v === head && r.same, `error "${err || ''}", drawn again ${redrawn}, ${r.v == null ? 'no field' : `${r.v.length} characters`}, same field ${r.same}`);
    if (tag === 'phone') {
      // A new board state past the screen's half-minute: drawn again with the keyboard in the field.
      await p.tap('input.sfin');
      await p.evaluate(() => { window.__pcp = document.querySelector('.pcp'); });
      const b0 = Math.floor(Date.now() / 30000);
      await until(() => Math.floor(Date.now() / 30000) !== b0, 31000, 250);
      execFileSync(BIN, ['new', '--cwd', WORK, '--name', 'state change', '--', '/bin/sh', '-c', 'exec sleep 100000'], { env: localEnv });
      const again = await until(() => p.evaluate(() => !!window.__pcp && !window.__pcp.isConnected), 15000);
      r = await read();
      check(`${tag}_new_state_drawn_again_keeps_it`, !!again && r.v === head && r.same && r.focused, `drawn again ${!!again}, ${r.v == null ? 'no field' : `${r.v.length} characters`}, same field ${r.same}, focused ${r.focused}`);
    }
    await p.screenshot({ path: path.join(OUT, `${tag}-secret-kept.png`) });
    // The rest typed, Send: the program got exactly that value.
    await p.tap('input.sfin');
    await p.keyboard.press('End');
    await p.keyboard.type(rest);
    r = await read();
    check(`${tag}_whole_value_typed`, r.v === value, `${r.v ? r.v.length : 0} of ${value.length} characters`);
    await p.tap('.pcp-b .btn.pri');
    const got = await until(() => { try { const s = fs.readFileSync(out, 'utf8'); return /len \d+ sha [0-9a-f]{16}/.test(s) ? s.trim() : null; } catch { return null; } }, 20000);
    check(`${tag}_program_got_exactly_what_was_typed`, !!got && got.includes(said(value)), `${got || 'nothing'} (want ${said(value)})`);
    // Closed at the daemon that held it: no longer among its open checkpoints.
    const closed = await until(() => !execFileSync(BIN, ['checkpoints'], { env: localEnv, encoding: 'utf8' }).includes(cp.id), 10000);
    check(`${tag}_card_answered`, !!closed, closed ? '' : 'still open at the daemon');
    // The page keeps none of it.
    // (Read once the screen has gone back where it came from.)
    const kept = await until(async () => ({ v: await p.evaluate((v) => [JSON.stringify(localStorage), JSON.stringify(sessionStorage), document.documentElement.outerHTML].some((s) => s.includes(v)), value) }), 8000);
    check(`${tag}_page_keeps_none_of_it`, !!kept && !kept.v, kept ? '' : 'the page could not be read');
    await ctx.close();
  }
  // The values in no file of the board: the hub's state, drafts and logs, the daemon's state and logs, the panes'.
  await sleep(1000);
  const files = fs.readdirSync(WORK, { recursive: true }).map((f) => path.join(WORK, f)).filter((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
  const where = files.filter((f) => { try { const s = fs.readFileSync(f, 'latin1'); return secrets.some((v) => s.includes(v)); } catch { return false; } });
  check('secret_in_no_file_of_the_board', files.length > 5 && where.length === 0, `${files.length} files read${where.length ? `; in ${where.map((f) => path.relative(WORK, f)).join(', ')}` : ''}`);
} catch (e) {
  check('ran', false, e.stack || e.message);
} finally {
  try { await browser?.close(); } catch { /* gone */ }
  serve?.kill();
  hub?.stop();
  try { for (const d of JSON.parse(execFileSync(BIN, ['daemons', '--json', '--no-start'], { env: localEnv, encoding: 'utf8' }))) { try { process.kill(d.pid, 'SIGTERM'); } catch { /* gone */ } } } catch { /* none */ }
  await sleep(300);
  fs.rmSync(WORK, { recursive: true, force: true });
}
fs.writeFileSync(path.join(OUT, 'secret-web-check.json'), JSON.stringify({ failed, checks: results }, null, 1));
console.log(`secret-web-check: ${results.length} checks, ${failed} failed; in ${OUT}`);
process.exit(failed ? 1 : 0);
