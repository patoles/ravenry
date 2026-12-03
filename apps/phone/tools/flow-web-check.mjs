#!/usr/bin/env node
// The flow check's phone twin (apps/macos/scripts/flowcheck.mjs; docs/FLOWS.md,
// the phone lines): the board page a phone gets from the packaged app's own hub,
// on the same board at his scale (apps/macos/scripts/flow-board.mjs: 46
// projects, 20 and more sessions, a 140 MB transcript, two sessions writing a
// step a second, 9 calls), in headless Chromium at 412 x 915 (and 360 wide),
// signed in as a phone on the Mac's Wi-Fi (hub/tools/as-phone.mjs). Each flow
// is driven by taps and keys as he does it and asserts what is drawn (the
// page's words and boxes as laid out, the pixels where it matters) and its
// time, measured in the page from the tap to the frame that shows it; nothing
// sends the hub a state to help the page draw.
//
//   SIDETEST_APP=apps/macos/build/package/release-test/Ravenry.app node apps/phone/tools/flow-web-check.mjs [OUT]
//   ... --only id,id    those flows (a quick look; never the gate)
//   ... --list          the flows as docs/FLOWS.md lists them
//
// Prints "pass <flow>" or "FAIL <flow>: <why>" a line; exit 1 when one fails.
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { lanAddress, phoneProxy, phoneEnv, freePort } from '../../../hub/tools/as-phone.mjs';
import { testApp } from '../../macos/scripts/testapp.mjs';
import { startFlowBoard } from '../../macos/scripts/flow-board.mjs';
import { track, removeTree } from '../../../tools/launchservices.mjs';
import { guard } from '../../macos/scripts/flow-guard.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const ONLY = opt('--only')?.split(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PRESS_MS = 100, KEY_MS = 16;

// ------------------------------------------------------------ the flows
const FLOWS = [];
const flow = (id, src, what, run) => FLOWS.push({ id, src, what, run });

/** Text of the page as drawn (innerText: what is laid out and not hidden). */
const words = (p) => p.evaluate(() => document.body.innerText);
/** A tap timed in the page: from the pointer down to the first frame where `cond` (a function source) holds. */
async function timedTap(p, locator, cond, timeout = 5000) {
  await p.evaluate(() => { window.__tap0 = null; window.addEventListener('pointerdown', () => { window.__tap0 = performance.now(); }, { capture: true, once: true }); });
  await locator.tap();
  try {
    const h = await p.waitForFunction(`(() => { const ok = (${cond})(); return ok && window.__tap0 != null ? performance.now() - window.__tap0 : null; })()`, null, { polling: 'raf', timeout });
    return { ok: true, ms: Math.round(await h.jsonValue()) };
  } catch { return { ok: false, ms: null }; }
}
const deskTab = (p) => p.locator('[data-pnav="desk"]');

flow('phone-bottom-bar', 'PHONE-022, the navigation picture A (the phone\'s bar)',
  'the bottom bar is Desk (its calls as the orange badge), Talk, Ideas, More, the Desk lit',
  async (c) => {
    const p = c.page;
    const bar = await p.$$eval('[data-pnav]', (els) => els.map((e) => ({ k: e.dataset.pnav, on: e.getAttribute('aria-current') === 'page', text: e.innerText.replace(/\s+/g, ' ').trim() })));
    c.ok('four', JSON.stringify(bar.map((b) => b.k)) === JSON.stringify(['desk', 'talk', 'ideas', 'more']), bar);
    c.ok('desk_lit', bar[0] && bar[0].on && bar.filter((b) => b.on).length === 1, bar);
    c.ok('desk_badge', /\d+/.test(bar[0] ? bar[0].text : ''), bar[0]);
  });

flow('phone-count-chips', 'DESK-011, abb32faf, e6696199',
  'the Desk\'s chips say its counts ("N calls" and the others), none at 0',
  async (c) => {
    const w = await words(c.page);
    c.ok('calls_chip', /\b\d+ calls?\b/.test(w), w.slice(0, 300));
    c.ok('no_zero_chip', !/\b0 (calls|to accept|moving|waits?)\b/.test(w), (w.match(/\b0 (calls|to accept|moving|waits?)\b/) || [])[0]);
  });

flow('phone-recommended', 'DESK-031, the recommended mark picture B',
  'an ask and a pick asked with --recommended: "Recommended: <option>." and why under the question',
  async (c) => {
    const w = await words(c.page);
    c.ok('pick', /Recommended: Diagram\./.test(w), 'no "Recommended: Diagram."');
    c.ok('ask', /Recommended: the notes it hears\./.test(w), 'no "Recommended: the notes it hears."');
  });

flow('phone-call-answered-in-place', 'DESK-011, NOTIFICATIONS.md (the answered line)',
  'a tap on an ask\'s option answers it where it is: the card becomes its answered line within 100 ms, the hub has the answer',
  async (c) => {
    const p = c.page;
    const q = 'Sort the sightings by date or by bird?';
    const card = p.locator('#dk .dk-card', { hasText: q }).first();
    await card.scrollIntoViewIfNeeded();
    const opt = card.locator('button', { hasText: 'By bird' }).first();
    const r = await timedTap(p, opt, `() => /Answered|Sending|You (picked|answered)/.test((document.querySelector('#dk') || document.body).innerText) && [...document.querySelectorAll('#dk .dk-card')].every((e) => !e.innerText.includes(${JSON.stringify(q)}) || /Answered|Sending|You (picked|answered)/.test(e.innerText))`);
    c.ok('drawn_within_100ms', r.ok && r.ms <= PRESS_MS, r);
    let done = null;
    for (let i = 0; i < 40 && !done; i++) { const st = await c.B.hub.state(); const cs = (st.checkpoints || []).filter((x) => x.title === q); done = !cs.some((x) => x.state === 'open'); if (!done) await sleep(150); }
    c.ok('hub_has_it', !!done, 'still open');
  });

flow('phone-seen-fold', 'DESK-034, the seen-cards picture B',
  'a call 60% in sight for 2 s, then scrolled away: folded under "Seen, still waiting · N" (two lines, its question), and it folded as he left it',
  async (c) => {
    const p = c.page;
    const q = 'Label every star or only the bright ones?';
    const card = p.locator('#dk .dk-card', { hasText: q }).first();
    await card.scrollIntoViewIfNeeded();
    await sleep(2800);
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await sleep(400);
    await p.evaluate(() => window.scrollTo(0, 0));
    const r = await p.waitForFunction(() => /Seen, still waiting · \d+/.test(document.body.innerText), null, { timeout: 4000 }).then(() => true).catch(() => false);
    c.ok('rule_drawn', r, 'no "Seen, still waiting · N"');
    const folded = await p.$$eval('#dk .dk-card[data-dk-folded]', (els, qq) => els.filter((e) => e.innerText.includes(qq)).length, q);
    c.ok('folded', folded === 1, folded);
  });

flow('phone-folded-tap-opens-chat', '8a87d507 (one tap on a folded call opens it and its chat)',
  'a tap on a folded call of a session opens its chat with the call at its foot, answerable there',
  async (c) => {
    const p = c.page;
    const f = p.locator('#dk .dk-card[data-dk-folded] button').first();
    if (!(await f.count())) { c.ok('a_folded_call', false, 'none folded'); return; }
    const q = (await f.innerText()).split('\n').pop();
    const r = await timedTap(p, f, `() => !!document.querySelector('.dk-chat, [data-chat], #chat') || /Say it to the session|its chat/i.test(document.body.innerText)`);
    c.ok('chat_opens', r.ok, q);
    await sleep(800);
    const w = await words(p);
    c.ok('call_at_its_foot', w.includes(q.slice(0, 20)), q);
    await deskTab(p).tap();
    await sleep(600);
  });

flow('phone-chat-instant', '4fd83dfb, af929b30 (the phone chat as a chat app)',
  'Send in a session\'s chat draws his bubble within 100 ms, the box empty and still focused',
  async (c) => {
    const p = c.page;
    await c.openChat('reel-maker');
    const box = p.locator('textarea:visible').last();
    await box.tap();
    await box.type('Shorter intro please');
    await p.evaluate(() => { window.__tap0 = null; addEventListener('keydown', (e) => { if (e.key === 'Enter') window.__tap0 = performance.now(); }, { capture: true, once: true }); });
    await p.keyboard.press('Enter');
    const h = await p.waitForFunction(() => document.body.innerText.includes('Shorter intro please') && window.__tap0 != null && [...document.querySelectorAll('textarea, input[type="text"]')].every((e) => e.value === '') ? performance.now() - window.__tap0 : null, null, { polling: 'raf', timeout: 4000 }).catch(() => null);
    const t = h ? Math.round(await h.jsonValue()) : null;
    c.ok('bubble_within_100ms', t != null && t <= PRESS_MS, t);
    const focused = await p.evaluate(() => !!document.activeElement && /TEXTAREA|INPUT/.test(document.activeElement.tagName));
    c.ok('box_keeps_focus', focused);
    await deskTab(p).tap();
    await sleep(500);
  });

flow('phone-not-sent-in-place', 'reported 0.1.126 on the Mac ("failed messages piling at the bottom"), the same class here; SESS-059',
  'two messages a session never takes: each "Not sent" under its own bubble, in order',
  async (c) => {
    const p = c.page;
    await c.openChat('hike-planner');
    const box = p.locator('textarea:visible').last();
    // Into the box again for each (a refused message's words come back into it: cleared first, as he clears them).
    for (const w of ['Phone one: label the peaks', 'Phone two: and the passes']) { await box.tap(); await box.fill(''); await box.type(w); await p.keyboard.press('Enter'); await sleep(2500); }
    await sleep(1500);
    const at = await p.evaluate(() => {
      const all = [...document.querySelectorAll('body *')].filter((e) => e.children.length === 0 && e.offsetParent);
      const y = (re) => all.filter((e) => re.test(e.textContent)).map((e) => e.getBoundingClientRect().top + scrollY);
      return { a: y(/^Phone one: label the peaks$/), b: y(/^Phone two: and the passes$/), ns: y(/^Not sent/) };
    });
    c.ok('both_bubbles', at.a.length && at.b.length, at);
    c.ok('each_not_sent', at.ns.length >= 2, at);
    if (at.a.length && at.b.length && at.ns.length >= 2) c.ok('under_its_own_bubble', at.ns.some((y) => y > at.a[0] && y < at.b[0]) && at.ns.some((y) => y > at.b[0]), at);
    await deskTab(p).tap();
    await sleep(500);
  });

flow('phone-bang-output-full-width', 'reported 0.1.125 ("the width is compressed"), 8bb47a4b; DESK-035',
  '"! sh launch-fp.sh" in a chat: its output box as wide as a reply, never the bubble\'s width',
  async (c) => {
    const p = c.page;
    await c.openChat('reel-maker');
    const box = p.locator('textarea:visible').last();
    await box.tap(); await box.type('! sh launch-fp.sh'); await p.keyboard.press('Enter');
    const ok = await p.waitForFunction(() => /Delegating to vite build/.test(document.body.innerText), null, { timeout: 15000 }).then(() => true).catch(() => false);
    // The box its output is drawn in: the smallest element holding both its first and its last line.
    const w = await p.evaluate(() => {
      // Folded, it shows its first 8 lines: its first and its third.
      const all = [...document.querySelectorAll('body *')].filter((e) => e.offsetParent && e.innerText && e.innerText.includes('Delegating to vite build') && e.innerText.includes('Build'));
      const box = all.sort((a, b) => a.innerText.length - b.innerText.length)[0];
      return { widest: box ? Math.round(box.getBoundingClientRect().width) : 0, page: document.documentElement.clientWidth, tag: box ? box.tagName + '.' + box.className : null };
    });
    c.ok('output_drawn', ok && w.widest > 0, w);
    c.ok('reading_width', w.widest >= w.page * 0.75, w);
    await deskTab(p).tap();
    await sleep(500);
  });

flow('phone-more', 'PHONE-022, PHONE-024',
  'More lists Rules, Ship and Pages; back from More lands on the Desk',
  async (c) => {
    const p = c.page;
    await p.locator('[data-pnav="more"]').tap();
    await sleep(500);
    const w = await words(p);
    c.ok('lists', ['Rules', 'Ship', 'Pages'].every((x) => w.includes(x)), w.slice(0, 300));
    await p.goBack();
    await sleep(600);
    const on = await p.$eval('[data-pnav="desk"]', (e) => e.getAttribute('aria-current') === 'page').catch(() => false);
    c.ok('back_to_desk', on);
  });

flow('phone-no-sideways-scroll', 'PHONE-022 (nothing cut at 412 and 360)',
  'the Desk at 412 and at 360 wide: no page scrolls sideways, no card wider than the screen',
  async (c) => {
    const p = c.page;
    for (const wd of [412, 360]) {
      await p.setViewportSize({ width: wd, height: 915 });
      await sleep(500);
      const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, wide: [...document.querySelectorAll('#dk .dk-card')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length }));
      c.ok(`no_sideways_${wd}`, o.sw <= o.cw + 1 && o.wide === 0, o);
    }
    await p.setViewportSize({ width: 412, height: 915 });
  });

flow('phone-typing-keeps-keys', 'reported 0.1.126 on the Mac ("typing lost keys"), the same class here; d8d10d94',
  'typing in a session\'s chat box while two sessions write a step a second: every key kept in the same box, still focused',
  async (c) => {
    const p = c.page;
    await c.openChat('reel-maker');
    const box = p.locator('textarea:visible').last();
    await box.tap();
    await box.fill('');
    const text = 'by aisle but keep the snacks apart';
    await p.keyboard.type(text, { delay: 60 });
    await sleep(2500);
    const v = await p.evaluate(() => ({ v: document.activeElement && document.activeElement.value, tag: document.activeElement && document.activeElement.tagName }));
    c.ok('every_key_kept', v.v === text, v);
    await box.fill('');
    await deskTab(p).tap();
    await sleep(500);
  });

// ------------------------------------------------------------ the run
if (argv.includes('--list')) { for (const f of FLOWS) console.log(`- \`${f.id}\` (phone): ${f.what} (${f.src})`); process.exit(0); }
guardSpawns();
const LAN = lanAddress();
if (!LAN) { console.error('flow-web-check: this check needs a private Wi-Fi address on this Mac (only named in the Host header; nothing listens there).'); process.exit(1); }
const pw = process.env.RAVENRY_PLAYWRIGHT ? await import(process.env.RAVENRY_PLAYWRIGHT) : createRequire(path.join(REPO, 'hub', 'package.json'))('playwright');
const { app: SRC } = testApp(process.env.SIDETEST_APP || path.join(REPO, 'apps', 'macos', 'build', 'RavenryMac.app'));
// Every way out kills what the run started, removes its folder and releases the check lock (RAVENRY_CHECK_LOCK);
// 30 minutes for the run, 90 s a flow.
const G = guard({ name: 'flow-web-check', limitMs: 30 * 60000, say: (s) => process.stderr.write(`flow-web-check: ${s}\n`) });
const T = G.folder(track(fs.mkdtempSync(path.join(process.env.FLOWCHECK_TMP || os.tmpdir(), 'fw-'))));
const OUT = path.resolve(argv.find((a) => !a.startsWith('--')) || path.join(REPO, '.tmp', 'flow-web-check'));
fs.mkdirSync(OUT, { recursive: true });
const standin = await freePort();
// The app's own ravenryd and hub, from a copy (build/package is never touched).
const APP = path.join(T, 'Ravenry.app');
fs.cpSync(SRC, APP, { recursive: true, verbatimSymlinks: true });
await G.lock();
const B = await startFlowBoard({ APP, tmp: T, hubEnv: phoneEnv(standin), log: (s) => process.stderr.write(`flow-web-check: ${s}\n`) });
const results = [];
let browser = null;
try {
  await fetch(B.hub.url + '/api/phone/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ on: true }) });
  await fetch(B.hub.url + '/api/phone');
  const KEY = JSON.parse(fs.readFileSync(path.join(B.hub.home, '.ravenry', 'phone.json'), 'utf8')).key;
  const PH = `http://${LAN}:${new URL(B.hub.url).port}`;
  fs.mkdirSync(path.join(T, 'browser-home'), { recursive: true });
  browser = await pw.chromium.launch({ headless: true, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: path.join(T, 'browser-home'), TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8' }, ...(process.env.RAVENRY_CHROME ? { executablePath: process.env.RAVENRY_CHROME } : {}) });
  const ctxB = await browser.newContext({ proxy: phoneProxy(standin), viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  const page = await ctxB.newPage();
  await page.goto(`${PH}/?k=${encodeURIComponent(KEY)}#/desk`);
  await page.waitForSelector('#dk .dk-card', { timeout: 30000 });
  await sleep(1500);
  const c = {
    page, B, OUT,
    async openChat(project) {
      await deskTab(page).tap();
      await sleep(400);
      await page.goto(`${PH}/#/desk`);
      await page.waitForSelector('#dk .dk-card', { timeout: 20000 });
      // The card of that project's session, its words tapped (its chat opens).
      const card = page.locator('#dk .dk-card', { hasText: project }).first();
      if (await card.count()) { await card.scrollIntoViewIfNeeded(); await card.locator('.dk-proj, .dk-ttl, .dk-q').first().tap(); }
      await page.waitForFunction(() => !!document.querySelector('textarea'), null, { timeout: 8000 }).catch(() => {});
      await sleep(600);
    },
  };
  for (const f of FLOWS) {
    if (ONLY && !ONLY.includes(f.id)) continue;
    const checks = [];
    c.ok = (name, cond, detail = '') => { checks.push({ name, ok: !!cond, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }); return !!cond; };
    let error = null;
    process.stderr.write(`flow-web-check: flow ${f.id}\n`);
    try {
      await G.limit((async () => {
        if (!/^#\/desk/.test(new URL(page.url()).hash)) { await deskTab(page).tap().catch(() => {}); await sleep(500); }
        await f.run(c);
      })(), 90000, `flow ${f.id}`);
    } catch (e) { error = String(e && e.message || e).split('\n')[0]; }
    const ok = !error && checks.length && checks.every((x) => x.ok);
    const why = error || checks.filter((x) => !x.ok).map((x) => `${x.name}${x.detail ? ` (${x.detail})` : ''}`).join('; ');
    if (!ok) await page.screenshot({ path: path.join(OUT, `FAIL-${f.id}.png`) }).catch(() => {});
    results.push({ id: f.id, src: f.src, what: f.what, ok, why: ok ? '' : why, checks });
    console.log(ok ? `pass ${f.id}` : `FAIL ${f.id}: ${String(why).slice(0, 900)}`);
  }
} finally {
  await browser?.close().catch(() => {});
  B.stop();
  await sleep(500);
  fs.writeFileSync(path.join(OUT, 'flow-web-check.json'), JSON.stringify({ app: SRC, scale: B.scale, flows: results }, null, 2) + '\n');
  removeTree(T);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`flow-web-check: ${results.length} flows, ${failed} failed (${OUT})`);
  G.end(failed ? 1 : 0);
}
