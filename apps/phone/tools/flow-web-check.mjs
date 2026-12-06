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
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { lanAddress, phoneProxy, phoneEnv, freePort } from '../../../hub/tools/as-phone.mjs';
import { testApp } from '../../macos/scripts/testapp.mjs';
import { startFlowBoard } from '../../macos/scripts/flow-board.mjs';
import { track, removeTree } from '../../../tools/launchservices.mjs';
import { guard } from '../../macos/scripts/flow-guard.mjs';
import { CheckError } from '../../macos/scripts/flow-lib.mjs';
import { png } from '../../macos/scripts/deskchat-fixture.mjs';
import { pickVideos } from '../../macos/scripts/video-fixture.mjs';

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
  'an ask and a pick asked now with --recommended: "Recommended: <option>." and why under each question',
  async (c) => {
    const p = c.page;
    const qa = 'Phone flow: a chord it cannot name?', qp = 'Phone flow: which chord readout?';
    await c.ask('chord-lab', qa, ['The closest chord, greyed', 'The notes it hears', 'Nothing until it is sure'], ['--recommended', 'B', '--because', 'It never names a chord wrong']);
    await c.pick('chord-lab', qp, ['Letters', 'Diagram', 'Staff'], ['--recommended', 'Diagram', '--because', 'Six strings read at a glance']);
    const card = async (q) => { const k = p.locator('#dk .dk-card', { hasText: q }).first(); await k.waitFor({ timeout: 10000 }).catch(() => {}); if (!(await k.count())) throw new CheckError(`no card for "${q}"`); await k.scrollIntoViewIfNeeded(); return (await k.innerText()); };
    c.ok('ask', /Recommended: the notes it hears\./.test(await card(qa)), 'no "Recommended: the notes it hears." on its card');
    c.ok('pick', /Recommended: Diagram\./.test(await card(qp)), 'no "Recommended: Diagram." on its card');
  });

flow('phone-pick-video-tiles', '2026-12-04 ("One detail, a card with videos shows empty previews", on the Mac; the phone\'s card put a video\'s file in an <img>); DESK-011',
  'a pick of four short videos (H.264, each black for its first 0.6 s): every tile on its card shows a still of its video (lit, never blank or the black first frame) with the play mark, within 1.5 s of the card drawn; a tap on one opens the viewer and it plays',
  async (c) => {
    const p = c.page;
    const q = 'Phone flow: which mark replaces the two white dots?';
    const labels = ['Now', 'Rectangle', 'Softer', 'Lit string'];
    const files = pickVideos(path.join(c.T, 'flow-videos'), labels);
    await c.pickFiles('moon-phases', q, labels.map((l, i) => [l, files[i]]));
    const card = p.locator('#dk .dk-card', { hasText: q }).first();
    await card.waitFor({ timeout: 10000 }).catch(() => {});
    if (!(await card.count())) throw new CheckError(`no card for "${q}"`);
    const t0 = Date.now();
    await card.scrollIntoViewIfNeeded();
    // Each tile: its still drawn (a picture or a canvas), lit (more than a black frame, more than one colour), the play mark on it.
    const tilesNow = () => p.evaluate((qq) => {
      const k = [...document.querySelectorAll('#dk .dk-card')].find((e) => e.innerText.includes(qq));
      if (!k) return null;
      return [...k.querySelectorAll('.i-pick .dk-pic')].map((b) => {
        const im = b.querySelector('img[src], canvas');
        const out = { play: !!b.querySelector('.pk-play'), drawn: false, luma: 0, colours: 0 };
        if (!im || (im.tagName === 'IMG' && !(im.complete && im.naturalWidth > 0))) return out;
        try {
          const s = document.createElement('canvas'); s.width = 24; s.height = 24;
          const g = s.getContext('2d'); g.drawImage(im, 0, 0, 24, 24);
          const d = g.getImageData(0, 0, 24, 24).data; let sum = 0; const cs = new Set();
          for (let i = 0; i < d.length; i += 4) { sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; cs.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`); }
          Object.assign(out, { drawn: true, luma: Math.round((sum / 576) * 100) / 100, colours: cs.size });
        } catch (e) { out.err = String(e); }
        return out;
      });
    }, q);
    const litTile = (x) => x.drawn && x.luma >= 0.15 && x.colours >= 16;
    let tiles = null, ms = null;
    while (Date.now() - t0 < 2500) {
      tiles = await tilesNow();
      if (tiles && tiles.length === labels.length && tiles.every(litTile)) { ms = Date.now() - t0; break; }
      await sleep(50);
    }
    await card.screenshot({ path: path.join(c.OUT, 'phone-pick-video-tiles.png') }).catch(() => {});
    c.ok('every_tile_a_lit_still', !!tiles && tiles.length === labels.length && tiles.every(litTile), tiles);
    c.ok('within_1500ms', ms != null && ms <= 1500, { ms });
    c.ok('play_mark_on_each', !!tiles && tiles.length === labels.length && tiles.every((x) => x.play), tiles);
    // A tap on one: the viewer, its video playing.
    await card.locator('.dk-pic[data-n="1"]').tap();
    const at = () => p.evaluate(() => { const l = document.getElementById('gl-fs'); const v = document.getElementById('gl-vid'); return l && !l.hidden && v && !v.hidden ? { t: v.currentTime, paused: v.paused, rs: v.readyState } : null; });
    let a = null;
    for (let i = 0; i < 40 && !(a && a.rs >= 2); i++) { await sleep(100); a = await at(); }
    await sleep(900);
    const b = await at();
    await p.screenshot({ path: path.join(c.OUT, 'phone-pick-video-large.png') }).catch(() => {});
    c.ok('it_plays_in_the_viewer', !!a && !!b && !b.paused && b.t > a.t, { a, b });
    await p.keyboard.press('Escape').catch(() => {});
    await p.evaluate(() => window.ravenryBack && document.getElementById('gl-fs') && !document.getElementById('gl-fs').hidden && window.ravenryBack()).catch(() => {});
    await sleep(300);
  });

flow('phone-call-answered-in-place', 'DESK-011, NOTIFICATIONS.md (the answered line)',
  'a tap on an ask\'s option (an ask asked now) answers it where it is: its answered line within 100 ms, the hub has the answer',
  async (c) => {
    const p = c.page;
    const q = 'Phone flow: sort the sightings by date or by bird?';
    await c.ask('bird-log', q, ['By date', 'By bird']);
    const card = p.locator('#dk .dk-card', { hasText: q }).first();
    await card.waitFor({ timeout: 10000 }).catch(() => {});
    if (!(await card.count())) throw new CheckError(`no card for "${q}"`);
    await card.scrollIntoViewIfNeeded();
    const opt = card.locator('button', { hasText: 'By bird' }).first();
    if (!(await opt.count())) throw new CheckError('its option is not on its card');
    const r = await timedTap(p, opt, `() => /Answered|Sending|You (picked|answered)|Sent: By bird/.test((document.querySelector('#dk') || document.body).innerText) && [...document.querySelectorAll('#dk .dk-card')].every((e) => !e.innerText.includes(${JSON.stringify(q)}) || /Answered|Sending|You (picked|answered)|Sent/.test(e.innerText))`);
    c.ok('drawn_within_100ms', r.ok && r.ms <= PRESS_MS, r);
    let done = null;
    for (let i = 0; i < 40 && !done; i++) { const st = await c.B.hub.state(); const cs = (st.checkpoints || []).filter((x) => x.title === q); done = !cs.some((x) => x.state === 'open'); if (!done) await sleep(150); }
    c.ok('hub_has_it', !!done, 'still open');
  });

flow('phone-seen-fold', 'DESK-034, the seen-cards picture B',
  'a call (asked now) 60% in sight for 2 s, then scrolled away: folded under "Seen, still waiting · N" with its question',
  async (c) => {
    const p = c.page;
    const q = 'Phone flow: label every star or only the bright ones?';
    await c.ask('star-chart', q, ['Every star', 'Only the bright ones']);
    const card = p.locator('#dk .dk-card', { hasText: q }).first();
    await card.waitFor({ timeout: 10000 }).catch(() => {});
    if (!(await card.count())) throw new CheckError(`no card for "${q}"`);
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
  'a tap on a folded call of a session (jump-game\'s, folded first by looking at it and leaving) opens its chat with the call at its foot',
  async (c) => {
    const p = c.page;
    const q = 'Keep coyote time at 120 ms';
    const isFolded = () => p.$$eval('#dk .dk-card[data-dk-folded]', (els, qq) => els.some((e) => e.innerText.includes(qq)), q);
    if (!(await isFolded())) {
      const card = p.locator('#dk .dk-card', { hasText: q }).first();
      if (!(await card.count())) throw new CheckError('no jump-game call card');
      await card.scrollIntoViewIfNeeded();
      await sleep(2800);
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await sleep(600);
      await p.evaluate(() => window.scrollTo(0, 0));
      await sleep(600);
      if (!(await isFolded())) throw new CheckError('the jump-game call did not fold (phone-seen-fold says why)');
    }
    const f = p.locator('#dk .dk-card[data-dk-folded]', { hasText: q }).locator('button.fd').first();
    await f.scrollIntoViewIfNeeded();
    const r = await timedTap(p, f, `() => { const ch = document.getElementById('dk-chat'); return !!ch && !ch.hidden; }`);
    c.ok('chat_opens', r.ok, r);
    await sleep(800);
    c.ok('call_at_its_foot', (await words(p)).includes(q), 'its call is not in its chat');
    await c.backToDesk();
  });

flow('phone-chat-instant', '4fd83dfb, af929b30 (the phone chat as a chat app)',
  'Send in a session\'s chat draws his bubble within 100 ms, the box empty and still focused',
  async (c) => {
    const p = c.page;
    await c.openChat('reel-maker');
    const box = c.box();
    await box.tap();
    await box.type('Shorter intro please');
    await p.evaluate(() => { window.__tap0 = null; addEventListener('keydown', (e) => { if (e.key === 'Enter') window.__tap0 = performance.now(); }, { capture: true, once: true }); });
    await p.keyboard.press('Enter');
    const h = await p.waitForFunction(() => document.body.innerText.includes('Shorter intro please') && window.__tap0 != null && [...document.querySelectorAll('textarea, input[type="text"]')].every((e) => e.value === '') ? performance.now() - window.__tap0 : null, null, { polling: 'raf', timeout: 4000 }).catch(() => null);
    const t = h ? Math.round(await h.jsonValue()) : null;
    c.ok('bubble_within_100ms', t != null && t <= PRESS_MS, t);
    const focused = await p.evaluate(() => !!document.activeElement && /TEXTAREA|INPUT/.test(document.activeElement.tagName));
    c.ok('box_keeps_focus', focused);
    await c.backToDesk();
    await sleep(500);
  });

flow('phone-not-sent-in-place', 'reported 0.1.126 on the Mac ("failed messages piling at the bottom"), the same class here; SESS-059',
  'two messages a session never takes: each "Not sent" under its own bubble, in order',
  async (c) => {
    const p = c.page;
    await c.openChat('hike-planner');
    const box = c.box();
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
    await c.backToDesk();
    await sleep(500);
  });

flow('phone-bang-output-full-width', 'reported 0.1.125 ("the width is compressed"), 8bb47a4b; DESK-035',
  '"! sh launch-fp.sh" in a chat: its output box as wide as a reply, never the bubble\'s width',
  async (c) => {
    const p = c.page;
    await c.openChat('reel-maker');
    const box = c.box();
    await box.tap(); await box.type('! sh launch-fp.sh'); await p.keyboard.press('Enter');
    const ok = await p.waitForFunction(() => /Delegating to vite build/.test(document.body.innerText), null, { timeout: 15000 }).then(() => true).catch(() => false);
    if (!ok) {
      // Where it stopped: the chat as drawn, and whether the line reached its session and its output its transcript.
      await p.screenshot({ path: path.join(c.OUT, 'phone-bang-chat.png') }).catch(() => {});
      const f = JSON.parse(fs.readFileSync(c.B.hub.fake, 'utf8'));
      const sf = (f.workspaces || []).find((x) => x.title === 'reel-maker')?.surfaces?.[0]?.id;
      const sent = (f.prompts && f.prompts[sf] && f.prompts[sf].sent) || [];
      const tr = c.B.hub.transcript('reel-maker');
      const inTr = fs.existsSync(tr) && /Delegating to vite build/.test(fs.readFileSync(tr, 'utf8'));
      const typed = await c.box().inputValue().catch(() => null);
      if (!sent.some((x) => /launch-fp/.test(x))) throw new CheckError(`the line never reached reel-maker's session (box holds ${JSON.stringify(typed)}; sent ${JSON.stringify(sent.slice(-3))})`);
      // The session that answers is the board's (desk-fixture.mjs deskReact): output it never wrote is the check's.
      if (!inTr) throw new CheckError(`the board's reel-maker never wrote the output (its last lines sent: ${JSON.stringify(sent.slice(-4))})`);
    }
    // The box its output is drawn in: the smallest element holding both its first and its last line.
    const w = await p.evaluate(() => {
      // Folded, it shows its first 8 lines: its first and its third.
      const all = [...document.querySelectorAll('body *')].filter((e) => e.offsetParent && e.innerText && e.innerText.includes('Delegating to vite build') && e.innerText.includes('Build'));
      const box = all.sort((a, b) => a.innerText.length - b.innerText.length)[0];
      return { widest: box ? Math.round(box.getBoundingClientRect().width) : 0, page: document.documentElement.clientWidth, tag: box ? box.tagName + '.' + box.className : null };
    });
    c.ok('output_drawn', ok && w.widest > 0, w);
    c.ok('reading_width', w.widest >= w.page * 0.75, w);
    await c.backToDesk();
    await sleep(500);
  });

flow('phone-more', 'PHONE-022, PHONE-024',
  'More lists Rules, Ship and Pages; back from More lands on the Desk',
  async (c) => {
    const p = c.page;
    // From the Desk as he opens it (what earlier flows opened is not his way back), More, then Back.
    await c.freshDesk();
    await p.locator('[data-pnav="more"]').tap();
    await sleep(500);
    const w = await words(p);
    c.ok('lists', ['Rules', 'Ship', 'Pages'].every((x) => w.includes(x)), w.slice(0, 300));
    await p.goBack();
    await sleep(600);
    const on = await p.$eval('[data-pnav="desk"]', (e) => e.getAttribute('aria-current') === 'page').catch(() => false);
    c.ok('back_to_desk', on);
  });

flow('phone-ideas-page', 'NAVIGATION.md step 4 (Ideas tied to Talk), the navigation picture A\'s A-ideas-phone.png',
  'the bottom bar\'s Ideas opens Ideas within 100 ms: its bar with Search and +, Your ideas with the tide pool idea, its Idea, Talk, Work strip, Talk it through and Make it work; a tap on the card opens the idea, Back returns to Ideas',
  async (c) => {
    const p = c.page;
    await c.freshDesk();
    const r = await timedTap(p, p.locator('[data-pnav="ideas"]'), "() => !!document.querySelector('.id-view .id-h')");
    await p.waitForSelector('.id-view .id-idea', { timeout: 10000 }).catch(() => {});
    const w = await words(p);
    c.ok('opened_within_100ms', r.ok && r.ms <= PRESS_MS, r);
    c.ok('ideas_lit', await p.$eval('[data-pnav="ideas"]', (e) => e.getAttribute('aria-current') === 'page').catch(() => false));
    c.ok('your_ideas_with_the_idea', /Your ideas/.test(w) && /A tide pool you look after/.test(w) && /Talk it through/.test(w) && /Make it work/.test(w), w.slice(0, 400));
    const card = p.locator('.id-idea', { hasText: 'A tide pool you look after' }).first();
    c.ok('its_strip', (await card.locator('.id-strip .id-st').count()) === 3);
    await card.locator('.id-ttl').tap();
    const one = await p.waitForSelector('#i-panel #i-name', { timeout: 5000 }).then(() => true).catch(() => false);
    c.ok('card_opens_the_idea', one && (await p.$eval('#i-panel #i-name', (e) => e.value).catch(() => '')) === 'A tide pool you look after');
    await p.locator('#pbar [data-act="pn-back"]').tap();
    c.ok('back_to_ideas', await p.waitForSelector('.id-view .id-idea', { timeout: 5000 }).then(() => true).catch(() => false));
  });

flow('phone-ideas-talk-it-through', 'NAVIGATION.md step 4 (Your ideas: Talk it through), the navigation picture A',
  'on Ideas, the tide pool idea\'s Talk it through opens Talk with the idea in its box; the Ideas spot brings Ideas back',
  async (c) => {
    const p = c.page;
    await c.freshDesk();
    await p.locator('[data-pnav="ideas"]').tap();
    const card = p.locator('.id-idea', { hasText: 'A tide pool you look after' }).first();
    await card.waitFor({ timeout: 10000 }).catch(() => {});
    if (!(await card.count())) throw new CheckError('the tide pool idea is not drawn on Ideas');
    await card.locator('[data-id-act="talk-idea"]').tap();
    const box = await p.waitForFunction(() => { const i = document.querySelector('#tk-in'); return i && !document.querySelector('#dk-tk').hidden && /A tide pool you look after/.test(i.value) ? i.value : null; }, null, { timeout: 6000 }).then((h) => h.jsonValue()).catch(() => null);
    c.ok('talk_with_the_idea_in_its_box', !!box, box);
    c.ok('talk_lit', await p.$eval('[data-pnav="talk"]', (e) => e.getAttribute('aria-current') === 'page').catch(() => false));
    await p.evaluate(() => { const i = document.querySelector('#tk-in'); if (i) i.value = ''; });
    await p.locator('[data-pnav="ideas"]').tap();
    c.ok('back_on_ideas', await p.waitForSelector('.id-view .id-idea', { timeout: 5000 }).then(() => true).catch(() => false));
  });

flow('phone-old-address-opens-project-page', 'NAVIGATION.md, Ways into a project on the phone (after 0.1.78 reopened on the old project view)',
  'the app reopened on #chord-lab with Projects stored as its last view (0.1.78\'s own state) shows chord-lab\'s page on the Desk, never the old project view; its session\'s "..." has its Context and Live screen',
  async (c) => {
    const p = c.page;
    await c.freshDesk();
    await p.evaluate(() => { localStorage.setItem('mc.view', JSON.stringify('projects')); localStorage.setItem('mc.pick', JSON.stringify({ id: 'chord-lab', at: Date.now() - 60000 })); });
    await c.openAt('#chord-lab');
    const at = await p.waitForFunction(() => (document.querySelector('#dk .pp[data-pp="chord-lab"]') ? location.hash : null), null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => null);
    c.ok('project_page', at === '#/desk/project/chord-lab', at);
    c.ok('no_old_view', !(await p.$('#d-strip')) && !(await p.$('#d-headbox')));
    const more = p.locator('#dk .pp-ses [data-dk="pp-ses-more"]').first();
    if (await more.count()) {
      await more.tap();
      const sheet = await p.waitForSelector('.pp-ss', { timeout: 5000 }).then((e) => e.innerText()).catch(() => '');
      c.ok('session_sheet', /Context/.test(sheet) && /Live screen/.test(sheet), sheet.slice(0, 200));
      await p.locator('.pp-ss .bs-done').tap();
    }
  });

flow('phone-rules-page', 'NAVIGATION.md step 5 (Rules with the decisions), the navigation picture A\'s A-rules-phone.png',
  'More\'s Rules opens Rules with Back to More, its tabs All, Rules, Decisions, Suggested, Replaced; the Decisions tab shows only decisions; Back returns to More',
  async (c) => {
    const p = c.page;
    await c.freshDesk();
    await p.locator('[data-pnav="more"]').tap();
    await p.locator('#pn-more [data-more="rules"]').tap();
    const tabs = await p.waitForFunction(() => { const t = [...document.querySelectorAll('.rl-tab')].map((e) => e.dataset.rlDo); return t.length === 5 && document.querySelector('.rl-view .rl-card') ? t : null; }, null, { timeout: 10000 }).then((h) => h.jsonValue()).catch(() => null);
    c.ok('tabs', JSON.stringify(tabs) === '["all","rules","decisions","suggested","replaced"]', tabs);
    c.ok('back_arrow', !!(await p.$('#pbar [data-act="pn-back"]')));
    await p.locator('.rl-tab[data-rl-do="decisions"]').tap();
    await sleep(400);
    const kinds = await p.$$eval('.rl-view .rl-row', (els) => els.map((e) => [...e.classList].find((k) => ['rule', 'decision', 'replaced', 'suggested'].includes(k))));
    c.ok('decisions_only', kinds.every((k) => k === 'decision'), kinds);
    await p.locator('#pbar [data-act="pn-back"]').tap();
    c.ok('back_to_more', await p.waitForSelector('#pn-more', { timeout: 5000 }).then(() => true).catch(() => false));
  });

flow('phone-rules-undo-a-decision', 'NAVIGATION.md step 5 (Undo in place through the decisions ledger); DEC-004',
  'a decision added for chord-lab: on Rules, its Undo takes it back at once (the ledger no longer has it), crossed out in its place with Bring it back; Bring it back writes it again',
  async (c) => {
    const p = c.page;
    const quote = 'Phone flow: the capo stays on the third fret.';
    await fetch(`${c.B.hub.url}/api/decisions/add`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ quote, project: 'chord-lab' }) });
    const led = async () => ((await (await fetch(`${c.B.hub.url}/api/decisions?all=1`)).json()).decisions || []);
    await c.freshDesk();
    await p.locator('[data-pnav="more"]').tap();
    await p.locator('#pn-more [data-more="rules"]').tap();
    const row = p.locator('.rl-row.decision', { hasText: quote }).first();
    await row.waitFor({ timeout: 10000 }).catch(() => {});
    if (!(await row.count())) throw new CheckError('the decision is not drawn on Rules');
    await row.locator('[data-rl="undo"]').tap();
    let gone = false;
    for (let i = 0; i < 40 && !gone; i++) { gone = !(await led()).some((d) => d.quote === quote); if (!gone) await sleep(100); }
    c.ok('taken_back_in_the_ledger', gone);
    const back = p.locator('.rl-row.gone', { hasText: quote }).first();
    c.ok('crossed_out_in_place', await back.waitFor({ timeout: 4000 }).then(() => true).catch(() => false));
    await back.locator('[data-rl="bring"]').tap();
    let again = false;
    for (let i = 0; i < 40 && !again; i++) { again = (await led()).some((d) => d.quote === quote); if (!again) await sleep(100); }
    c.ok('brought_back', again);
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
    const box = c.box();
    await box.tap();
    await box.fill('');
    const text = 'by aisle but keep the snacks apart';
    await p.keyboard.type(text, { delay: 60 });
    await sleep(2500);
    const v = await p.evaluate(() => ({ v: document.activeElement && document.activeElement.value, tag: document.activeElement && document.activeElement.tagName }));
    c.ok('every_key_kept', v.v === text, v);
    await box.fill('');
    await c.backToDesk();
    await sleep(500);
  });

// A reply's Markdown table (with the app's fix; desk-view.js md, BriefDoc.swift table on the Mac).
flow('phone-reply-table-drawn', '2026-12-03 (reel-maker\'s chat drew a Markdown table as raw pipes, on the Mac); DESK-035 (a reply as Markdown)',
  'a reply with a Markdown table: drawn as a table (its head and three rows, three cells each), no raw pipe or rule line, an escaped pipe kept in its cell, the page never wider than the screen',
  async (c) => {
    const p = c.page;
    await c.openChat('reel-maker');
    const box = c.box();
    await box.tap(); await box.type('Show me the clips table'); await p.keyboard.press('Enter');
    const ok = await p.waitForFunction(() => /Three clips, 52 s in all\./.test(document.body.innerText), null, { timeout: 20000 }).then(() => true).catch(() => false);
    const r = await p.evaluate(() => {
      const tb = [...document.querySelectorAll('.md table')].find((x) => /Harbour at dawn/.test(x.innerText));
      const reply = tb && tb.closest('.md');
      return {
        rows: tb ? [...tb.querySelectorAll('tr')].map((tr) => [...tr.children].map((x) => x.innerText.trim())) : [],
        text: reply ? reply.innerText : '',
        wide: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      };
    });
    c.ok('reply_drawn', ok, 'no reply');
    c.ok('a_table', r.rows.length === 4 && r.rows.every((x) => x.length === 3) && r.rows[0].join('|') === 'Clip|Length|Music' && r.rows[2][2] === 'Strings | piano', r.rows);
    c.ok('no_raw_pipes', !/\|\s*(Clip|Opening shot|Harbour|Closing)|:?-{3}:?\s*\|/.test(r.text), r.text.slice(0, 200));
    c.ok('no_sideways_scroll', r.wide, r.wide);
    await c.backToDesk();
    await sleep(500);
  });

// ============ a large file attached in a chat (appended with the fix; hub/server/index.mjs inboxUpload, app.js upload)
flow('phone-attach-large-file', '2026-12-03 ("I tried to paste a video file and got this error", on the Mac; the phone\'s attach takes the same route); the attach picture A',
  'a 300 MB file chosen in a session\'s chat (its photo button\'s picker): its chip at once, saying how much is sent as it goes, then the file in the project\'s .inbox whole (same size and SHA-256), its chip kept, no error',
  async (c) => {
    const p = c.page;
    const N = 300 * 1024 * 1024;
    const name = 'phone-walkthrough.mp4';
    const src = path.join(c.T, name);
    const { createHash, randomBytes } = await import('node:crypto');
    const h = createHash('sha256');
    const fd = fs.openSync(src, 'w');
    const block = randomBytes(1 << 20);
    for (let at = 0; at < N; at += 1 << 20) { const b = Buffer.from(block); b.writeUInt32BE(at >>> 0, 0); h.update(b); fs.writeSync(fd, b); }
    fs.closeSync(fd);
    const want = h.digest('hex');
    const folder = (((await c.B.hub.state()).projects || []).find((x) => x.id === 'reel-maker') || {}).folder;
    if (!folder) throw new CheckError('reel-maker has no folder on the board');
    const inbox = path.join(folder, '.inbox');
    const at = path.join(inbox, name);
    fs.rmSync(at, { force: true });
    try {
      await c.openChat('reel-maker');
      const input = p.locator('#dk-ch-foot input[data-ch-attach]').first();
      if (!(await input.count())) throw new CheckError('the chat has no photo button');
      // What its chip says while it goes, each frame (the page's own words, as drawn).
      await p.evaluate(() => { window.__prog = []; window.__progStop = false; const tick = () => { const el = document.querySelector('#dk-ch-picks .ch-pk .sz'); const w = el ? el.textContent : ''; if (/%/.test(w) && window.__prog[window.__prog.length - 1] !== w) window.__prog.push(w); if (!window.__progStop) requestAnimationFrame(tick); }; tick(); });
      const t0 = Date.now();
      await input.setInputFiles(src);
      const chip = await p.waitForFunction((n) => [...document.querySelectorAll('#dk-ch-picks .ch-pk')].some((e) => e.innerText.includes(n)), name, { timeout: 3000 }).then(() => true).catch(() => false);
      c.ok('chip_at_once', chip);
      const going = await p.waitForFunction(() => /\d+% of /.test((document.querySelector('#dk-ch-picks .ch-pk .sz') || {}).textContent || ''), null, { timeout: 5000, polling: 'raf' }).then(() => true).catch(() => false);
      if (going) await p.screenshot({ path: path.join(c.OUT, 'phone-attach-large-file-going.png') }).catch(() => {});
      let whole = false;
      for (let i = 0; i < 1200 && !whole; i++) { whole = fs.existsSync(at) && fs.statSync(at).size === N; if (!whole) await sleep(100); }
      const took = Date.now() - t0;
      c.ok('whole_in_inbox', whole, { size: fs.existsSync(at) ? fs.statSync(at).size : null, ms: took });
      const got = whole ? await new Promise((r) => { const hh = createHash('sha256'); fs.createReadStream(at, { highWaterMark: 4 << 20 }).on('data', (b) => hh.update(b)).on('end', () => r(hh.digest('hex'))).on('error', () => r(null)); }) : null;
      c.ok('same_sha256', got === want, 'its bytes differ');
      const saved = await p.waitForFunction((n) => [...document.querySelectorAll('#dk-ch-picks .ch-pk')].some((e) => e.innerText.includes(n) && !e.classList.contains('saving')), name, { timeout: 10000 }).then(() => true).catch(() => false);
      const prog = await p.evaluate(() => { window.__progStop = true; return window.__prog; });
      await p.screenshot({ path: path.join(c.OUT, 'phone-attach-large-file.png') }).catch(() => {});
      c.ok('chip_kept_saved', saved);
      c.ok('progress_said_while_it_went', prog.some((w) => /^\d+% of /.test(w) && !/^100%/.test(w)), prog.slice(0, 5));
      c.ok('no_error', !(await words(p)).includes(`Could not save ${name}`));
      console.log(`phone-attach-large-file: 300 MB attached, whole in .inbox in ${took} ms; the chip said ${prog.length} steps (${prog.slice(0, 3).join(', ')}...)`);
      // Off the box again, as he takes it off (its x): the next flow starts with an empty box.
      await p.locator('#dk-ch-picks .ch-pk .x').first().tap().catch(() => {});
      await c.backToDesk();
    } finally {
      fs.rmSync(src, { force: true });
      fs.rmSync(at, { force: true });
    }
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
  const DESK_URL = `${PH}/?k=${encodeURIComponent(KEY)}#/desk`;
  await page.goto(DESK_URL);
  await page.waitForSelector('#dk .dk-card', { timeout: 30000 });
  await sleep(1500);
  const kids = [], made = [];
  // The calls a flow asked are withdrawn when it ends, so none is left for another flow to meet.
  const withdraw = () => { for (const id of made.splice(0)) { try { execFileSync(B.RD, ['checkpoint', id, '--cancel', '--reason', 'flow over', '--socket', B.sock], { env: B.env, stdio: 'ignore', timeout: 10000 }); } catch { /* answered or gone */ } } };
  const asked = async (argv, q, project) => {
    const bin = path.join(T, 'flow-asks');
    fs.mkdirSync(bin, { recursive: true });
    try { fs.symlinkSync(B.RD, path.join(bin, 'ravenry')); } catch { /* there */ }
    const cwd = path.join(B.hub.root, project);
    kids.push(spawn(path.join(bin, 'ravenry'), [...argv, '--socket', B.sock], { cwd: fs.existsSync(cwd) ? cwd : B.hub.root, env: B.env, stdio: 'ignore' }));
    for (let i = 0; i < 100; i++) { const st = await B.hub.state(); const cp = (st.checkpoints || []).find((x) => x.state === 'open' && x.title === q); if (cp) { made.push(cp.id); return; } await sleep(100); }
    throw new CheckError(`the call "${q}" it asked never reached the hub`);
  };
  const c = {
    page, B, OUT, T,
    /** The page opened afresh on the Desk, as he opens it (its history starting there). */
    // The board opened cold on an address (signed in already).
    async openAt(hash) { await page.goto(`${PH}/${hash}`); },
    async freshDesk() { await page.goto(DESK_URL); await page.waitForSelector('#dk .dk-card', { timeout: 20000 }); await sleep(800); },
    /**
     * That project's session chat open, its box ready: a press on its card's "Read it all in its chat" (or "Open its
     * chat"), or on its fold when the card is folded under the seen rule (one tap opens it and its chat), as he does.
     * Throws a CheckError when it cannot get there.
     */
    async openChat(project) {
      await deskTab(page).tap().catch(() => {});
      await sleep(400);
      await page.waitForSelector('#dk .dk-card', { timeout: 20000 });
      // Its card, waited for: a line an earlier flow sent it keeps it working (off the Desk) until its turn ends.
      const card = page.locator('#dk .dk-card', { hasText: project }).first();
      await card.waitFor({ timeout: 10000 }).catch(() => {});
      if (!(await card.count())) throw new CheckError(`no card of ${project} on the Desk`);
      await card.scrollIntoViewIfNeeded();
      const link = card.locator(`[data-dk="chat"][data-dk-key*="${project}/"]`).first();
      const fold = card.locator('button.fd').first();
      if (await link.count()) await link.tap(); else if (await fold.count()) await fold.tap(); else throw new CheckError(`${project}'s card has no way to its chat`);
      const ok = await page.waitForFunction(() => { const c = document.getElementById('dk-chat'); return c && !c.hidden && !!document.querySelector('#dk-ch-foot textarea'); }, null, { timeout: 8000 }).then(() => true).catch(() => false);
      if (!ok) throw new CheckError(`${project}'s chat did not open`);
      await sleep(500);
      // Its box empty to start: words an earlier flow left in it (a refused message stays there, as settled) are not
      // this flow's.
      await page.locator('#dk-ch-foot textarea').first().fill('').catch(() => {});
    },
    /** Back to the Desk from a chat: its head's back, else the bottom bar's Desk. */
    async backToDesk() {
      const back = page.locator('#dk-ch-head [data-act="pn-back"], [data-act="pn-back"]:visible').first();
      if (await back.count().catch(() => 0)) await back.tap({ timeout: 3000 }).catch(() => {});
      if (!/^#\/desk/.test(new URL(page.url()).hash) || await page.$eval('#dk-chat', (e) => !e.hidden).catch(() => false)) await deskTab(page).tap({ timeout: 3000 }).catch(() => {});
      await sleep(500);
    },
    /** A call asked now from a project's folder (`ravenry ask` / `ravenry pick` with this board's daemon), ended with the run. */
    async ask(project, q, options, more = []) { return asked(['ask', q, ...options.flatMap((o) => ['--option', o]), ...more], q, project); },
    async pick(project, q, labels, more = []) {
      const dir = path.join(T, 'flow-picks');
      fs.mkdirSync(dir, { recursive: true });
      const vs = labels.flatMap((l, i) => { const f = path.join(dir, `${l}-${i}.png`); fs.writeFileSync(f, png(400, 240, (x, y) => (y < 40 ? [60, 60, 66] : [[34, 36, 44], [26, 30, 40], [40, 34, 30]][i % 3]))); return ['--variant', `${l}=${f}`]; });
      return asked(['pick', q, ...vs, ...more], q, project);
    },
    /** A pick of these files asked now (`pairs`: [label, path]), ended with the run. */
    async pickFiles(project, q, pairs, more = []) { return asked(['pick', q, ...pairs.flatMap(([l, f]) => ['--variant', `${l}=${f}`]), ...more], q, project); },
    /** The open chat's box (its foot's). */
    box: () => page.locator('#dk-ch-foot textarea').first(),
  };
  for (const f of FLOWS) {
    if (ONLY && !ONLY.includes(f.id)) continue;
    const checks = [];
    c.ok = (name, cond, detail = '') => { checks.push({ name, ok: !!cond, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }); return !!cond; };
    let error = null;
    process.stderr.write(`flow-web-check: flow ${f.id}\n`);
    try {
      await G.limit((async () => {
        // Every flow starts on the Desk: the Desk tab, or the page opened afresh when there is no Desk to tap (an
        // earlier flow's Back left the app).
        if (!/^#\/desk/.test(new URL(page.url()).hash)) { await deskTab(page).tap({ timeout: 3000 }).catch(() => {}); await sleep(500); }
        if (!(await page.locator('#dk .dk-card').count().catch(() => 0))) await c.freshDesk();
        await f.run(c);
      })(), 90000, `flow ${f.id}`);
    } catch (e) { error = String(e && e.message || e).split('\n')[0]; }
    withdraw();
    const ok = !error && checks.length && checks.every((x) => x.ok);
    // A failed assertion is the app's; a step the check could not do (a CheckError, a tap or a wait that timed out,
    // its own code) is the check's.
    const failedChecks = checks.filter((x) => !x.ok).map((x) => `${x.name}${x.detail ? ` (${x.detail})` : ''}`).join('; ');
    const why = [failedChecks, error].filter(Boolean).join('; then ') || (checks.length ? '' : 'asserted nothing');
    const kind = ok ? null : failedChecks ? 'app' : 'check';
    if (!ok) await page.screenshot({ path: path.join(OUT, `FAIL-${f.id}.png`) }).catch(() => {});
    results.push({ id: f.id, src: f.src, what: f.what, ok, kind, why: ok ? '' : why, checks });
    console.log(ok ? `pass ${f.id}` : `FAIL ${kind} ${f.id}: ${String(why).slice(0, 900)}`);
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
