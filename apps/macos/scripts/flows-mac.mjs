// The flows of the Mac Desk (flowcheck.mjs runs them; docs/FLOWS.md lists them).
// One flow a settled behavior or a reported bug: what he does, by mouse and keys,
// and what must be drawn, how fast. Each says where it came from.
//
// A flow gets ctx (flowcheck.mjs): tree(), places(), press(), key(), type(), wait(),
// pump(), focus(), scroll(), sample(), shot(), call(), home(), ok(name, cond, detail).
// It starts on the Desk's home (Esc until nothing closes, then the Desk row) unless
// it says noHome.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { mid, need, CheckError, AppError } from './flow-lib.mjs';
import { png } from './deskchat-fixture.mjs';
import { pickVideos } from './video-fixture.mjs';
import { startDemoHub, freePort } from '../../desktop/tools/demo-hub.mjs';
import { restartBoard } from './restart-fixture.mjs';
import { TALK_NEW_PROJECT_SAYS } from './talk-fixture.mjs';

// The budgets (the perf picture, 2026-12-02: "most clicks have at least 1 second delay").
export const PRESS_MS = 100, PANEL_MS = 150, KEY_MS = 16;

// ------------------------------------------------------------ reading the Desk as drawn
const SIDE_W = 250;
/** The sidebar's rows (the Desk's own presses at its left), each with its label and whether it is lit. */
export function sideRows(t) {
  return t.nodes.filter((n) => n.s && n.c === 'DeskPress' && n.vx < 40 && n.vx + n.vw < SIDE_W + 20 && n.vy > 60 && n.vy < t.H - 60 && n.l)
    .map((n) => ({ n, label: n.l, lit: !!n.bg }));
}
const litRows = (t) => sideRows(t).filter((r) => r.lit).map((r) => r.label);
/** The words of the top bar's title (the page's name). */
const title = (t) => (t.nodes.find((n) => n.s && n.c === 'LinkField' && n.vy < 40 && n.vx > 90 && n.vx < 300) || {}).t || null;
/** The Desk's own view in sight, and none of the old board's (its sidebar, tab bar, panel). */
const onDesk = (t) => t.nodes.some((n) => n.s && n.c === 'DeskView');
const oldBoard = (t) => t.nodes.filter((n) => n.s && ['SidebarView', 'PanelView', 'CheckpointCard'].includes(n.c)).map((n) => n.c);
/** The panel beside the column: the Desk's box at the right with its ring. */
const panelOf = (t) => t.nodes.filter((n) => n.s && n.c === 'Box' && n.vx > 700 && n.vw >= 300 && n.vh >= 400).sort((a, b) => b.vw * b.vh - a.vw * a.vh)[0] || null;
const inside = (t, box) => (box ? t.nodes.filter((n) => n.s && n.vx >= box.vx - 1 && n.vy >= box.vy - 1 && n.vx + n.vw <= box.vx + box.vw + 1 && n.vy + n.vh <= box.vy + box.vh + 1) : []);
const wordsIn = (t, box) => inside(t, box).map((n) => n.t).filter(Boolean);
const num = (s) => { const m = String(s || '').match(/(\d+)/); return m ? Number(m[1]) : null; };
const ms = (r) => (r && Number.isFinite(r.ms) ? Math.round(r.ms) : null);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : Infinity; };
/** The calls' cards in the main column: each band (its kind and how long it waited) with its question. */
function cards(t) {
  const bands = t.nodes.filter((n) => n.s && n.c === 'Box' && n.vx >= 270 && n.vx < 400 && n.vh >= 26 && n.vh <= 40 && n.l && /, (new|waiting .+)$/.test(n.l));
  return bands.map((b) => {
    const q = t.nodes.find((n) => n.s && n.c === 'WrapField' && n.vx >= b.vx && n.vx < b.vx + 40 && n.vy > b.vy + 30 && n.vy < b.vy + 140 && n.t && n.vh <= 80 && !/^Recommended/.test(n.t) && n.vy > (t.nodes.find((m) => m.s && m.c === 'LinkField' && m.vx >= b.vx && m.vy > b.vy + 30 && m.vy < b.vy + 70) || { vy: 0 }).vy);
    return { band: b, kind: b.l.replace(/, (new|waiting .+)$/, ''), q: q ? q.t : null, qn: q };
  });
}
/** A folded call under the seen rule: its question drawn on one line in the main column under the rule. */
const seenRule = (t) => t.find(/^Seen, still waiting · \d+$/)[0] || null;

/**
 * A real call arriving, as an agent asks one (`ravenry ask` or `ravenry pick` from a project's folder, with this
 * test's daemon), its record once the hub has it. Each flow asks its own, so none leans on a call an earlier flow
 * saw, folded or answered; the call goes when its flow ends (flowcheck.mjs kills what the flow started).
 */
async function asked(ctx, argv, q, project, heard = null, env = null) {
  const B = ctx.B;
  const bin = path.join(ctx.T, 'flow-asks');
  fs.mkdirSync(bin, { recursive: true });
  try { fs.symlinkSync(B.RD, path.join(bin, 'ravenry')); } catch { /* there */ }
  const cwd = path.join(B.hub.root, project);
  // `heard`: what the asker printed (its out, its exit code once it ends), as the agent that asked reads it.
  // `env`: more of its environment (RAVENRY_PANE: asked from a session's pane, so the hub keys it to that session).
  const k = spawn(path.join(bin, 'ravenry'), [...argv, '--socket', B.sock], { cwd: fs.existsSync(cwd) ? cwd : B.hub.root, env: { ...B.env, ...(env || {}) }, stdio: heard ? ['ignore', 'pipe', 'ignore'] : 'ignore' });
  if (heard) { heard.out = ''; k.stdout.on('data', (x) => { heard.out += x; }); k.on('exit', (code) => { heard.code = code; }); }
  ctx.kids.push(k);
  setTimeout(() => { try { k.kill('SIGKILL'); } catch { /* gone */ } }, 600000).unref();
  for (let i = 0; i < 100; i++) {
    const st = await B.hub.state();
    const c = (st.checkpoints || []).find((x) => x.state === 'open' && x.title === q);
    if (c) { ctx.calls.push(c.id); return c; }
    await ctx.sleep(100);
  }
  throw new CheckError(`the call "${q}" it asked never reached the hub`);
}
const arrive = (ctx, project, q, options, more = [], heard = null) => asked(ctx, ['ask', q, ...options.flatMap((o) => ['--option', o]), ...more], q, project, heard);
/** A pick of three pictures (each a plain colour, its label's name), `more` its other switches (--recommended...). */
async function pickArrives(ctx, project, q, labels, more = [], env = null) {
  const dir = path.join(ctx.T, 'flow-picks');
  fs.mkdirSync(dir, { recursive: true });
  const cols = [[34, 36, 44], [26, 30, 40], [40, 34, 30]];
  const vs = labels.map((l, i) => { const f = path.join(dir, `${l}-${i}.png`); fs.writeFileSync(f, png(400, 240, (x, y) => (y < 40 ? [60, 60, 66] : cols[i % 3]))); return ['--variant', `${l}=${f}`]; }).flat();
  return asked(ctx, ['pick', q, ...vs, ...more], q, project, null, env);
}
/**
 * A session hands back: reel-maker's Claude Code gets a line in its prompt and answers with a turn of its own
 * (desk-fixture.mjs deskReact), as when he typed to it in its terminal; its Back to you card comes back new.
 */
async function handBack(ctx, project = 'reel-maker', words = 'Keep going with the captions') {
  const fake = ctx.B.hub.fake;
  need(fake, 'no fake terminal state to type into (attached?)');
  const f = JSON.parse(fs.readFileSync(fake, 'utf8'));
  const sf = (f.workspaces || []).find((w) => w.title === project)?.surfaces?.[0]?.id;
  need(sf && f.prompts && f.prompts[sf], `no prompt for ${project}'s session`);
  (f.prompts[sf].sent = f.prompts[sf].sent || []).push(words);
  fs.writeFileSync(fake, JSON.stringify(f));
}
/** The call asking `q` answered at the hub: no longer open there (its record, when the hub keeps one). */
const answered = async (ctx, q) => { for (let i = 0; i < 50; i++) { const st = await ctx.B.hub.state(); const cs = (st.checkpoints || []).filter((x) => x.title === q); if (!cs.some((x) => x.state === 'open')) return cs[0] || { title: q, state: 'gone' }; await ctx.sleep(100); } return null; };

/**
 * Scrolls the view under (x, y) with the wheel until `pick(tree)` (a node, drawn or not) is wholly in sight, toward it
 * by its place: as he scrolls to what he wants. Returns the tree with it in sight, or null. `ok(node, tree)`: what in
 * sight means when "its first 60 points clear of the top bar and foot" is not enough.
 */
async function reveal(ctx, pick, { x = 560, y = 500, top = 90, bottom = 800, ok = null } = {}) {
  let ppl = 40, last = null, lastLines = 0;
  const t0 = Date.now();
  for (let i = 0; i < 25 && Date.now() - t0 < 20000; i++) {
    const t = await ctx.tree(true);
    const n = pick(t);
    // Not drawn yet (a call the hub has, its state on its way to the app): waited for, 8 s at most.
    if (!n) { if (Date.now() - t0 > 8000) return null; await ctx.pump(300); i--; continue; }
    // Shown whole (or its first 60 points, for a tall card), clear of the window's top bar and foot.
    if (ok ? ok(n, t) : n.s && n.vh >= Math.min(n.h, 60) - 1 && n.vy >= 60 && n.vy + Math.min(n.vh, 60) <= 860) return ctx.tree();
    // Points a wheel line moved it last time: the next scroll sized by it, so it lands, never swings past.
    if (last != null && lastLines) { const moved = Math.abs(n.y - last) / Math.abs(lastLines); if (moved > 2) ppl = moved; }
    const goal = (top + bottom) / 2 - Math.min(n.h, 60) / 2;
    const dist = n.y - goal;
    const lines = Math.max(1, Math.min(30, Math.round(Math.abs(dist) / ppl)));
    last = n.y; lastLines = lines;
    await ctx.scroll(x, y, Math.sign(dist) * lines);
  }
  return null;
}
/** Presses the sidebar row whose label starts with `label` (scrolled into sight first, as he scrolls the sidebar). */
async function pressRow(ctx, label, until, timeout = 3000) {
  const pick = (t) => t.nodes.filter((n) => n.c === 'DeskPress' && n.x < 40 && n.w < SIDE_W + 20 && n.h > 10 && (n.l || '').startsWith(label)).sort((a, b) => b.s - a.s)[0];
  const t = await reveal(ctx, pick, { x: 120, y: 600, top: 320, bottom: 830 });
  const r = t && sideRows(t).find((x) => x.label.startsWith(label));
  if (!r) throw new CheckError(`no sidebar row ${label}`);
  return ctx.press(r.n, until, { timeout });
}
/** Scrolls the main column until a node saying `m` is in sight. */
async function bringIntoSight(ctx, m) {
  const test = (s) => s != null && (m instanceof RegExp ? m.test(s) : s === m);
  const t = await reveal(ctx, (tt) => tt.nodes.filter((n) => n.x >= 270 && n.x < 1100 && n.h > 0 && (test(n.t) || test(n.l))).sort((a, b) => b.s - a.s)[0], { x: 560, y: 500, top: 90, bottom: 800 });
  return t && t.one(m) ? t : null;
}
/**
 * The call asking `q` drawn full in sight (its answers under its question): a call folded under the seen rule is
 * opened again in place first, by a press on its fold, as he opens it.
 */
async function fullCall(ctx, q) {
  for (let i = 0; i < 2; i++) {
    const t = await bringIntoSight(ctx, q);
    if (!t) return null;
    const qn = t.one(q);
    const full = t.nodes.some((n) => n.s && (n.c === 'DeskKeyRow' || n.c === 'DeskSayField') && n.vy > qn.vy && n.vy < qn.vy + 300);
    if (full) return t;
    await ctx.press(qn, null);
    await ctx.pump(700);
    // A press on a fold opens the call and, for a session's, its chat beside it: that panel is closed again.
  }
  return bringIntoSight(ctx, q);
}
/**
 * The call asking `q`, which the hub has open, drawn on the Desk (in the Desk's own views, not the old board under
 * it) within 10 s; an AppError when it never is (the Desk missed a call it was sent).
 */
async function callDrawn(ctx, q) {
  const onDeskNode = (t) => t.nodes.find((n) => n.t === q && n.h > 0 && t.ancestors(n).some((a) => a.c === 'DeskView'));
  const ms = await pollTree(ctx, (t) => !!onDeskNode(t), 10000);
  if (ms == null) throw new AppError(`the call "${q}", open at the hub, was never drawn on the Desk (10 s)`);
}
/**
 * The fold button ("Collapse it") of the call asking `q`: in its card, else the nearest one drawn in the column at
 * most 300 pt above its question (its band's head). Null when none: the check could not find its step.
 */
const foldOf = (t, q) => {
  const qq = qIn(t, q);
  if (!qq) return null;
  const isFold = (n) => n.h > 0 && (n.t === 'Collapse it' || n.l === 'Collapse it') && n.x > 270 && n.x < 1440 && !t.ancestors(n).some((a) => a.c === 'PanelView');
  const mine = inCard(t, cardOf(t, qq)).find(isFold);
  if (mine) return mine;
  return t.nodes.filter((n) => isFold(n) && n.y <= qq.y && qq.y - n.y < 300).sort((a, b) => b.y - a.y)[0] || null;
};
/**
 * The fold button of the call asking `q` once it stays put: read until two reads 300 ms apart find it at the same
 * place (opening a call again opens its panel beside, and the column narrows under it, at the app's pace), 4 s at most.
 */
async function settledFold(ctx, q) {
  let last = null;
  for (let i = 0; i < 13; i++) {
    const t = await ctx.tree(true);
    const f = foldOf(t, q);
    if (f && last && Math.round(f.vx) === Math.round(last.vx) && Math.round(f.vy) === Math.round(last.vy)) return { t, fold: f };
    last = f;
    await ctx.pump(300);
  }
  const t = await ctx.tree(true);
  return { t, fold: foldOf(t, q) };
}
/** The question's words in the Desk's column (never the session panel's card of the same call beside it). */
const qIn = (t, q) => t.nodes.find((n) => n.t === q && n.h > 0 && n.x > 270 && n.x < 900 && !t.ancestors(n).some((a) => a.c === 'PanelView'));
/** The card a node of the main column sits in (its press, the card's whole box). */
const cardOf = (t, n) => (n ? t.ancestors(n).find((a) => a.c === 'DeskPress' && a.h > 100 && a.x > 270 && a.x < 400) || null : null);
/** What a card holds, drawn or scrolled away (not hidden). */
const inCard = (t, card) => (card ? t.nodes.filter((n) => n.h > 0 && n.x >= card.x - 1 && n.y >= card.y - 1 && n.x + n.w <= card.x + card.w + 1 && n.y + n.h <= card.y + card.h + 1) : []);
/**
 * He reads the call asking `q`: its card brought into sight in the column, most of it (80%; of a card taller than 560
 * points, 80% of 560), and kept there 6 s. True once the hub has it as seen (DESK-034: 60% of its card in sight for
 * 2 s); an AppError when it stayed in sight 6 s and never was.
 * A card that arrives above it while he reads (a session's turn coming back) pushes it down, out of sight: he scrolls
 * back to it, as the check does (3 times at most), and its 6 s start again; the app rightly counts nothing while it is
 * away (2026-12-08: shift-return-new-line's reply to reel-maker came back as a Back to you at the column's top 1 s into
 * cards-in-chat-panel's look, the pick, its question already in sight at the column's foot, pushed under the Trace bar).
 */
async function lookAt(ctx, q, id) {
  const pick = (tt) => qIn(tt, q);
  const inSight = (n, tt) => { const cd = n && n.s && n.vh >= n.h - 1 ? cardOf(tt, n) : null; return !!cd && cd.vh >= 0.8 * Math.min(cd.h, 560); };
  for (let back = 0; back <= 3; back++) {
    need(await reveal(ctx, pick, { top: 100, bottom: 300, ok: inSight }), `the call "${q}" is not drawn, or its card never came into sight`);
    let away = false;
    for (let i = 0; i < 12 && !away; i++) {
      await ctx.pump(500);
      const st = await ctx.B.hub.state();
      if (Object.keys(st.deskSeen || {}).some((k) => k === `cp:${id}`)) return true;
      const tt = await ctx.tree(true);
      away = !inSight(pick(tt), tt);
    }
    if (!away) throw new AppError(`the call "${q}", most of its card in sight for 6 s, was never told to the hub as seen`);
  }
  throw new CheckError(`the call "${q}" was pushed out of sight 4 times before it had 6 s in sight`);
}
/** Polls the tree until `fn(tree)` holds: the milliseconds it took, or null (a coarse time, a tree read each time). */
async function pollTree(ctx, fn, timeout = 4000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { const t = await ctx.tree(true); if (fn(t)) return Date.now() - t0; }
  return null;
}
/** The call asking `q` is folded: its question drawn below the seen rule. */
const foldedUnderRule = (t, q) => { const rule = t.nodes.find((n) => /^Seen, still waiting · \d+$/.test(n.t || '') && n.h > 0); const qn = t.nodes.filter((n) => n.t === q && n.h > 0 && n.x >= 270 && n.x < 900); return !!rule && qn.length > 0 && qn.every((n) => n.y > rule.y); };

// ------------------------------------------------------------ the flows
export const FLOWS = [];
const flow = (id, src, what, run, o = {}) => FLOWS.push({ id, src, what, run, ...o });

// ============ launch
flow('launch-opens-desk', 'reported 0.1.126 ("launch opened the console"); NAV-012/013, 5729e31b',
  'the app launched on his board opens on the Desk (its sidebar and Your calls drawn, no terminal or old board in sight), the session used last as its chat beside it on the Chat tab',
  async (c) => {
    const r = await c.wait({ re: '^Your calls' }, 30000);
    await c.pump(1500);
    const t = await c.tree();
    c.ok('desk_drawn', r.ok && onDesk(t), `waited ${ms(r)} ms`);
    c.ok('no_terminal_or_old_board', !t.nodes.some((n) => n.s && n.c === 'TerminalView') && !oldBoard(t).length, oldBoard(t).join(','));
    c.ok('desk_row_lit', JSON.stringify(litRows(t)) === JSON.stringify([litRows(t).find((l) => l.startsWith('Desk,'))].filter(Boolean)) && litRows(t).length === 1, litRows(t));
    const p = panelOf(t);
    c.ok('last_session_chat_beside', !!p && wordsIn(t, p).includes('garden-planner') && t.nodes.some((n) => n.s && /: its chat$/.test(n.l || '')), p ? wordsIn(t, p).slice(0, 6) : 'no panel');
    // The tab in front is drawn lighter than the others (its pixels, the tabs at the panel's head).
    const tabs = p ? t.nodes.filter((n) => n.s && n.c === 'DeskPress' && ['Chat', 'Last reply', 'Working', 'Details'].includes(n.l) && n.vy > p.vy && n.vy < p.vy + 200) : [];
    const lum = async (n) => { const x = await c.sample(n); const h = x.mean || '#000000'; return parseInt(h.slice(1, 3), 16) + parseInt(h.slice(3, 5), 16) + parseInt(h.slice(5, 7), 16); };
    const l = []; for (const n of tabs) l.push([n.l, await lum(n)]);
    const front = [...l].sort((a, b) => b[1] - a[1])[0];
    c.ok('on_the_chat_tab', l.length >= 2 && front && front[0] === 'Chat', l);
    await c.shot('launch');
  }, { noHome: true });

flow('launch-idle-folded', 'reported 0.1.124 ("Idle is still not collapsed by default"); SESS-049, 156e0e59',
  'at launch the sidebar\'s Idle head is folded ("Idle, N, folded"): none of the idle projects is drawn under it',
  async (c) => {
    const t = await c.tree(true);
    const head = t.nodes.find((n) => /^Idle, \d+, (folded|open)$/.test(n.l || ''));
    c.ok('idle_head_folded', !!head && /folded$/.test(head.l), head ? head.l : 'no Idle head in the sidebar');
    const idleNames = ['zine-press', 'moss-garden', 'fern-catalog', 'loom-patterns'];
    const drawn = t.nodes.filter((n) => n.c === 'LinkField' && idleNames.includes(n.t) && n.vx < SIDE_W && !n.hidden);
    c.ok('no_idle_rows', drawn.length === 0, drawn.map((n) => n.t));
  }, { noHome: true });

// ============ the sidebar
flow('sidebar-pages-top', 'NAV-012, navigation picture A (Desk, Talk, Ideas, Rules, Ship, Pages)',
  'the sidebar starts with Desk, Talk, Ideas, Rules, Ship, Pages, in that order, Desk carrying its calls count',
  async (c) => {
    const t = await c.tree();
    const top = sideRows(t).slice(0, 6).map((r) => r.label.split(',')[0]);
    c.ok('order', JSON.stringify(top) === JSON.stringify(['Desk', 'Talk', 'Ideas', 'Rules', 'Ship', 'Pages']), top);
    const desk = sideRows(t).find((r) => r.label.startsWith('Desk,'));
    c.ok('desk_count', !!desk && /^Desk, \d+ calls?$/.test(desk.label), desk && desk.label);
  });

flow('sidebar-counts-match', 'DESK-006, NAV-016',
  'the Desk row\'s count, the top bar\'s "N calls wait for you" and Your calls\' count are one number',
  async (c) => {
    const t = await c.tree();
    const row = num((sideRows(t).find((r) => r.label.startsWith('Desk,')) || {}).label);
    const top = num((t.one(/^\d+ calls? waits? for you$/) || {}).t);
    const yc = t.nodes.find((n) => n.s && /^Your calls, \d+$/.test(n.l || ''));
    c.ok('same_count', row != null && row === top && row === num(yc && yc.l), { row, top, yourCalls: yc && yc.l });
  });

flow('sidebar-groups-order', 'SESS-001/002, abb32faf',
  'the projects are grouped Needs you, Working, Waiting on others, Idle, most urgent first; a group with nothing is not drawn',
  async (c) => {
    const t = await c.tree(true);
    const heads = t.nodes.filter((n) => n.c === 'LinkField' && n.x < SIDE_W && /^(PROJECTS · NEEDS YOU|WORKING|WAITING ON OTHERS)$/.test(n.t || '') && n.h > 0);
    const ys = heads.map((n) => [n.t, n.y]);
    const order = [...ys].sort((a, b) => a[1] - b[1]).map((x) => x[0]);
    c.ok('needs_you_first', order[0] === 'PROJECTS · NEEDS YOU', order);
    c.ok('working_before_waiting', order.indexOf('WORKING') >= 0 && (order.indexOf('WAITING ON OTHERS') < 0 || order.indexOf('WORKING') < order.indexOf('WAITING ON OTHERS')), order);
    const idle = t.nodes.find((n) => /^Idle, \d+, (folded|open)$/.test(n.l || ''));
    c.ok('idle_last', !!idle && heads.every((h) => h.y < idle.y), idle ? idle.y : 'no Idle head');
    const zero = t.nodes.filter((n) => n.c === 'LinkField' && n.x < SIDE_W && /^(WAITING ON OTHERS)$/.test(n.t || '') && n.h > 0 && !t.nodes.some((m) => m.c === 'DeskPress' && m.x < SIDE_W && m.y > n.y && m.y < n.y + 60 && m.h > 10));
    c.ok('empty_group_not_drawn', zero.length === 0, 'a group head with no row under it');
  });

flow('idle-press-folds-fast', 'SESS-049; reported 0.1.124 ("collapsing idle ... at least 1 second delay")',
  'a press on the Idle head opens it (the idle projects drawn under it) and a second press folds it, each drawn within 100 ms',
  async (c) => {
    let t = await c.tree(true);
    let head = t.nodes.find((n) => /^Idle, \d+, (folded|open)$/.test(n.l || ''));
    for (let i = 0; i < 8 && head && !head.s; i++) { await c.scroll(120, 600, 8); t = await c.tree(true); head = t.nodes.find((n) => /^Idle, \d+, (folded|open)$/.test(n.l || '')); }
    if (!head || !head.s) throw new CheckError('the Idle head is not in sight');
    const wasOpen = /open$/.test(head.l);
    if (wasOpen) await c.press(head, { re: '^Idle, \\d+, folded$' });
    t = await c.tree(true);
    head = t.nodes.find((n) => /^Idle, \d+, (folded|open)$/.test(n.l || ''));
    const times = [];
    for (let i = 0; i < 3; i++) {
      const o = await c.press(head, { all: [{ re: '^Idle, \\d+, open$', anywhere: true }, { text: 'zine-press', anywhere: true }] }, { timeout: 3000 });
      times.push(['open', ms(o), o.ok]);
      t = await c.tree(true); head = t.nodes.find((n) => /^Idle, \d+, (folded|open)$/.test(n.l || ''));
      const f = await c.press(head, { all: [{ re: '^Idle, \\d+, folded$', anywhere: true }, { text: 'zine-press', anywhere: true, gone: true }] }, { timeout: 3000 });
      times.push(['fold', ms(f), f.ok]);
      t = await c.tree(true); head = t.nodes.find((n) => /^Idle, \d+, (folded|open)$/.test(n.l || ''));
    }
    for (const x of times) c.time(`idle ${x[0]}`, x[1]);
    c.ok('each_press_drawn', times.every((x) => x[2]), times);
    // As the perf screen holds it: the median within 100 ms, none past 200.
    c.ok('within_100ms', median(times.map((x) => x[1] ?? Infinity)) <= PRESS_MS && times.every((x) => x[1] != null && x[1] <= 2 * PRESS_MS), times);
  }, { timing: true });

flow('idle-folded-after-relaunch', 'SESS-049 ("a relaunch is folded again"), 156e0e59',
  'Idle opened, then the app quit and launched again: Idle is folded at the new launch',
  async (c) => {
    let t = await c.tree(true);
    let head = t.nodes.find((n) => /^Idle, \d+, (folded|open)$/.test(n.l || ''));
    for (let i = 0; i < 8 && head && !head.s; i++) { await c.scroll(120, 600, 8); t = await c.tree(true); head = t.nodes.find((n) => /^Idle, \d+, (folded|open)$/.test(n.l || '')); }
    if (head && /folded$/.test(head.l)) await c.press(head, { re: '^Idle, \\d+, open$', anywhere: true });
    await c.pump(1500);
    await c.quit();
    await c.launch();
    await c.wait({ re: '^Your calls' }, 30000);
    await c.pump(1500);
    t = await c.tree(true);
    head = t.nodes.find((n) => /^Idle, \d+, (folded|open)$/.test(n.l || ''));
    c.ok('folded_again', !!head && /folded$/.test(head.l), head ? head.l : 'no Idle head');
  });

flow('sidebar-row-lit-follows', 'NAV-012, SESS-006; the selected ring bug of 0.1.126 (the same class, in the sidebar)',
  'a press on project A then on project B: B\'s page in the main area, its name in the top bar, exactly one sidebar row lit (B\'s), each page drawn within 100 ms',
  async (c) => {
    const names = sideRows(await c.tree()).filter((r) => !/^(Desk|Talk|Ideas|Rules|Ship|Pages),/.test(r.label) && /, (1 call|\d+ calls|working)$/.test(r.label)).slice(0, 4).map((r) => r.label.split(',')[0]);
    const seen = [];
    for (const p of names) {
      const r = await pressRow(c, `${p},`, { all: [{ text: p, in: [90, 0, 300, 45] }] });
      const t = await c.tree();
      seen.push({ p, ms: ms(r), ok: r.ok, title: title(t), lit: litRows(t) });
    }
    for (const x of seen) c.time(`select row ${x.p}`, x.ms);
    c.ok('page_named', seen.every((s) => s.ok && s.title === s.p), seen);
    c.ok('one_row_lit_the_shown_one', seen.every((s) => s.lit.length === 1 && s.lit[0].startsWith(`${s.p},`)), seen.map((s) => [s.p, s.lit]));
    // As SelfTestPerf.swift perf_project_page_fast holds a page from the sidebar: median within 100 ms, none past 200.
    c.ok('within_100ms_median', median(seen.map((s) => s.ms ?? Infinity)) <= PRESS_MS && seen.every((s) => s.ms != null && s.ms <= 2 * PRESS_MS), seen.map((s) => [s.p, s.ms]));
  }, { timing: true });

flow('project-page-head', 'NAV-014 (the project page picture)',
  'a project\'s page: its folder, its name and what waits ("N needs you"), Open in terminal, "New work in <name>", Waiting on you with Answer, its brief and Sessions with Chat and Open in terminal',
  async (c) => {
    // What waits on him there made by the flow itself: reel-maker hands back now, its Back to you card new (an earlier
    // flow may have typed to its session and left it working).
    await handBack(c, 'reel-maker', 'Flow: and the opening shot?');
    // Its turn ends 1.5 s after the line (desk-fixture.mjs deskReact): the card read after that.
    await c.pump(2500);
    await c.home();
    const said = 'The music is on the second track now.';
    let tb = null;
    for (let i = 0; i < 2 && !tb; i++) tb = await reveal(c, (tt) => tt.nodes.find((n) => n.h > 0 && n.x > 270 && n.x < 900 && (n.t || '').includes(said)));
    need(tb, 'reel-maker\'s card with its reply never came');
    await c.home();
    const r = await pressRow(c, 'reel-maker,', { text: 'reel-maker', in: [90, 0, 300, 45] });
    await c.pump(800);
    const t = await c.tree();
    const w = t.texts();
    c.ok('opened', r.ok, ms(r));
    c.ok('folder_and_counts', w.includes('~/Projects/reel-maker') && w.some((x) => /^\d+ needs you$/.test(x)), w.slice(0, 12));
    c.ok('open_in_terminal', !!t.one('Open in terminal'), 'no Open in terminal');
    c.ok('new_work_in', !!t.one(/New work in reel-maker$/), 'no New work in reel-maker');
    c.ok('waiting_on_you_answer', w.includes('Waiting on you') && w.includes('Answer'), 'no Waiting on you with Answer');
    c.ok('brief_and_sessions', w.includes('Open the brief') && w.includes('Sessions') && w.includes('Chat'), 'no brief or Sessions');
  });

flow('sidebar-pages-open-in-desk', 'NAVIGATION.md pages, 9ac633c2; ship-complete-surfaces',
  'Talk, Ideas, Rules, Ship and Pages each open in the Desk\'s main area with their row lit and their name in the top bar, within 150 ms; Esc brings the Desk back',
  async (c) => {
    const out = [];
    for (const p of ['Talk', 'Ideas', 'Rules', 'Ship', 'Pages']) {
      const r = await pressRow(c, p, { text: p, in: [90, 0, 300, 45] });
      const t = await c.tree();
      const lit = litRows(t);
      out.push({ p, ok: r.ok, ms: ms(r), lit, old: oldBoard(t), desk: onDesk(t) });
      const e = await c.key('Escape', [], { re: '^Your calls' }, 3000);
      out[out.length - 1].esc = e.ok;
    }
    c.ok('each_opens_in_the_desk', out.every((x) => x.ok && x.desk && !x.old.length), out);
    c.ok('its_row_lit', out.every((x) => x.lit.length === 1 && x.lit[0].split(',')[0] === x.p), out.map((x) => [x.p, x.lit]));
    c.ok('within_150ms', out.every((x) => x.ms != null && x.ms <= PANEL_MS), out.map((x) => [x.p, x.ms]));
    c.ok('esc_back_to_the_desk', out.every((x) => x.esc), out.map((x) => [x.p, x.esc]));
  });

flow('foot-three-controls', '59a39ec2, 1bc16ede (the sidebar foot)',
  'the sidebar\'s foot holds exactly Settings, the phone button and ···',
  async (c) => {
    const t = await c.tree();
    const foot = t.nodes.filter((n) => n.s && n.c === 'DeskPress' && n.vx < SIDE_W && n.vy > t.H - 60).map((n) => n.l);
    c.ok('three', JSON.stringify(foot) === JSON.stringify(['Settings', 'Open on your phone', 'Learn Ravenry, Machines, Alerts']), foot);
  });

flow('foot-menu-items', 'NAVIGATION.md "Carried over" (the foot\'s ···)',
  'the foot\'s ··· lists Learn Ravenry, Machines, Alerts, Sessions and memory, and no longer Decisions (Rules has them, step 5), Plans or Objectives (retired, step 6) (its menu read, never shown)',
  async (c) => {
    await c.call({ op: 'menu', clear: true });
    const t = await c.tree();
    const more = t.nodes.find((n) => n.s && n.l === 'Learn Ravenry, Machines, Alerts');
    await c.press(more);
    const m = await c.call({ op: 'menu' });
    const items = (m.items || []).map((i) => i.title);
    for (const w of ['Learn Ravenry', 'Machines', 'Alerts']) c.ok(`has_${w.toLowerCase().replace(/ /g, '_')}`, items.some((x) => x.startsWith(w)), items);
    for (const w of ['Decisions', 'Plans', 'Objectives']) c.ok(`no_${w.toLowerCase()}`, !items.some((x) => x.startsWith(w)), items);
    c.ok('has_sessions_and_memory', items.some((x) => /Claude .*GB|Sessions and memory/.test(x)), items);
  });

flow('foot-phone-card', '59a39ec2, NAV-012 (the phone card)',
  'the foot\'s phone button opens the phone card over the Desk; Esc closes it and the Desk is as it was',
  async (c) => {
    const t0 = await c.tree();
    const before = { title: title(t0), lit: litRows(t0) };
    const ph = need(t0.nodes.find((n) => n.s && n.l === 'Open on your phone'), 'no phone button in the foot');
    await c.press(ph);
    // The phone card (PhoneCard) drawn in sight over the Desk, waited for up to 2 s.
    const msCard = await pollTree(c, (tt) => tt.nodes.some((n) => n.s && n.c === 'PhoneCard' && n.vh > 100), 2000);
    c.ok('card_opens', msCard != null, 'no phone card drawn within 2 s');
    await c.key('Escape');
    await c.pump(400);
    const t2 = await c.tree();
    c.ok('esc_closes_desk_unchanged', title(t2) === before.title && JSON.stringify(litRows(t2)) === JSON.stringify(before.lit), { before, after: { title: title(t2), lit: litRows(t2) } });
  });

// ============ the top bar and the calls
flow('desk-top-bar', 'NAV-012, NOTIFICATIONS.md (Updates), the plan usage picture A',
  'the Desk\'s top bar: Desk, the plan usage chip, Workers on, "N working", "N calls wait for you", New work, and Updates at the head of Your calls',
  async (c) => {
    const t = await c.tree();
    c.ok('title_desk', title(t) === 'Desk', title(t));
    c.ok('usage_chip', t.nodes.some((n) => n.s && /^Plan usage: \d+% /.test(n.l || '')), 'no plan usage chip');
    c.ok('workers_on', !!t.one(/^Workers on /), 'no Workers on');
    c.ok('n_working', !!t.one(/^\d+ working$/), 'no N working');
    c.ok('calls_wait', !!t.one(/^\d+ calls? waits? for you$/), 'no N calls wait for you');
    c.ok('new_work', !!t.one(/New work$/), 'no New work');
    c.ok('updates', t.nodes.some((n) => n.s && n.c === 'DeskUpdatesButton'), 'no Updates');
  });

flow('calls-band-kind-and-wait', 'DESK-019 (the cards picture I)',
  'every call card leads with its band: its kind and "new" or "waiting N min" (two calls asked now, drawn new)',
  async (c) => {
    await arrive(c, 'bird-log', 'Flow: sort the sightings by date or by bird?', ['By date', 'By bird']);
    await arrive(c, 'pantry-list', 'Flow: group the shelf by aisle or by meal?', ['By aisle', 'By meal']);
    await c.home();
    const t = await c.tree();
    const cs = cards(t);
    c.ok('cards_drawn', cs.length >= 2, cs.length);
    c.ok('each_band_says_wait', cs.every((x) => /^[A-Z]/.test(x.kind) && /, (new|waiting .+)$/.test(x.band.l)), cs.map((x) => x.band.l));
    c.ok('the_new_ones_say_new', cs.filter((x) => /, new$/.test(x.band.l)).length >= 2, cs.map((x) => x.band.l));
  });

flow('recommended-mark', 'DESK-031, the recommended mark picture B',
  'an ask and a pick asked with --recommended B and --because: under each question "Recommended: <option>." and why, the letter B on blue',
  async (c) => {
    const qa = 'Flow: a chord it cannot name, what should the readout show?', qp = 'Flow: which chord readout?';
    await arrive(c, 'chord-lab', qa, ['The closest chord, greyed', 'The notes it hears', 'Nothing until it is sure'], ['--recommended', 'B', '--because', 'Flow reason: it never guesses']);
    await pickArrives(c, 'chord-lab', qp, ['Letters', 'Diagram', 'Staff'], ['--recommended', 'Diagram', '--because', 'Flow reason: read at a glance']);
    await c.home();
    await callDrawn(c, qa);
    await callDrawn(c, qp);
    // Each line read in its own card (drawn in the column, scrolled to or not).
    const said = async (q) => { const t0 = need(await bringIntoSight(c, q), `the call "${q}" is not drawn`); const w = inCard(t0, cardOf(t0, qIn(t0, q))).map((n) => n.t || n.l || ''); need(w.length, `no card round "${q}"`); return w; };
    const wa = await said(qa);
    c.ok('ask_recommended_words', wa.some((x) => /^Recommended: the notes it hears\. Flow reason: it never guesses/.test(x)), wa.filter((x) => /Recommended/.test(x)));
    const wp = await said(qp);
    c.ok('pick_recommended_words', wp.some((x) => /^Recommended: Diagram\. Flow reason: read at a glance/.test(x)), wp.filter((x) => /Recommended/.test(x)));
    const t1 = await reveal(c, (tt) => inCard(tt, cardOf(tt, qIn(tt, qp))).find((n) => n.l === 'Pick B, Diagram'));
    const b = t1 && t1.nodes.find((n) => n.s && n.l === 'Pick B, Diagram');
    if (!b) { c.ok('b_on_blue', false, 'no Pick B row under the pick'); return; }
    const px = await c.sample({ vx: b.vx + 6, vy: b.vy + b.vh / 2 - 14, vw: 40, vh: 28 });
    const blue = (px.top || []).some(([hex, f]) => { const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), bl = parseInt(hex.slice(5, 7), 16); return bl >= 0xd0 && r <= 0x30 && g >= 0x70 && f > 0.15; });
    c.ok('b_on_blue', blue, px.top);
  });

flow('card-answer-in-place', 'NOTIFICATIONS.md (an answered card becomes its answered line), 4f26bcd4; DESK-019',
  'a press on an ask\'s option answers it: its answered line drawn within 100 ms saying what was picked, and the hub has the answer',
  async (c) => {
    const q = 'Flow: ring once or ring until stopped?';
    await arrive(c, 'tea-timer', q, ['Once', 'Until stopped']);
    await c.home();
    await callDrawn(c, q);
    const optOf = (tt) => inCard(tt, cardOf(tt, qIn(tt, q))).find((n) => n.c === 'DeskKeyRow' && n.t === 'Until stopped');
    const t = need(await reveal(c, optOf), `no card for "${q}" with its options`);
    const opt = optOf(t);
    need(opt && opt.s, 'its option is not in sight');
    // Its answered line: at the head of Your calls, saying what was sent (anywhere in the column: it moved there).
    const r = await c.press(opt, { any: [{ re: 'You (picked|answered).*Until stopped', anywhere: true }, { re: '^Sending' }] }, { timeout: 3000 });
    c.time('answer to its answered line', r.ok ? r.ms : null);
    c.ok('drawn_answered_within_100ms', r.ok && ms(r) <= PRESS_MS, ms(r));
    c.ok('hub_has_the_answer', !!(await answered(c, q)), 'still open at the hub');
    await c.pump(1500);
    const t3 = await c.tree(true);
    const words = t3.nodes.filter((n) => n.h > 0 && n.t).map((n) => n.t);
    c.ok('answered_line_says_what', words.some((x) => /You (picked|answered).*Until stopped/.test(x)), words.filter((x) => /Answered|Until/.test(x)).slice(0, 5));
  });

flow('ask-takes-words', 'DESK-033, ae2483ba (an options-only ask takes words)',
  'words typed in a card\'s box and Return answer the call in words: its answered line says them, the hub has the answer',
  async (c) => {
    const q = 'Flow: keep the tail ribbons or drop them?';
    await arrive(c, 'kite-designer', q, ['Keep them', 'Drop them']);
    await c.home();
    await callDrawn(c, q);
    // Its own box: the one inside its card (never another card's).
    const boxOf = (tt) => inCard(tt, cardOf(tt, qIn(tt, q))).find((n) => n.c === 'DeskSayField');
    const t = need(await reveal(c, boxOf), `no card for "${q}" with its box`);
    const box = need(boxOf(t), 'its box is not in sight');
    need(box.s, 'its box is not in sight');
    await c.press(box);
    const f = await c.focus();
    if (f.field !== 'DeskSayField') throw new AppError(`its box was clicked and the keyboard went to ${f.responder || 'nothing'}`);
    await c.type('Only on windy days');
    // Its answered line says the words (never the box still holding them).
    const r = await c.key('Return', [], { re: '^(You answered|You said|Sent)[^\\n]*Only on windy days', anywhere: true }, 3000);
    c.ok('drawn', r.ok && ms(r) <= PRESS_MS, ms(r));
    c.ok('hub_has_it', !!(await answered(c, q)), 'still open at the hub');
    const t3 = await c.tree(true);
    c.ok('answered_line_says_the_words', t3.nodes.some((n) => n.h > 0 && /Only on windy days/.test(n.t || '') && n.c !== 'DeskSayField'), 'no answered line with the words');
  });

flow('card-press-opens-its-chat', 'reported 0.1.126 ("a press on a card opening an empty panel"); d8d10d94',
  'a press on a session\'s card (its words, not its answers or box) opens that session\'s chat beside the column, on Chat, within 150 ms',
  async (c) => {
    // reel-maker hands back now: its Back to you card comes back new and full, its reply's words on it.
    await handBack(c, 'reel-maker', 'Flow: try the captions in yellow');
    await c.home();
    const said = 'The music is on the second track now.';
    const pick = (tt) => tt.nodes.find((n) => n.h > 0 && n.x > 270 && n.x < 900 && (n.t || '').includes(said));
    let t = null;
    for (let i = 0; i < 2 && !t; i++) t = await reveal(c, pick);
    need(t, 'reel-maker\'s card with its reply never came');
    const n = need(t.nodes.find((x) => x.s && (x.t || '').includes(said) && x.vx < 900), 'its reply is not in sight');
    const r = await c.press(n, { re: ': its chat$' }, { timeout: 3000 });
    await c.pump(400);
    const t2 = await c.tree();
    const chat = t2.nodes.find((x) => x.s && /: its chat$/.test(x.l || ''));
    const p = panelOf(t2);
    c.time('open card (its chat beside)', r.ok ? r.ms : null);
    c.ok('its_chat_beside', r.ok && !!chat && !!p && wordsIn(t2, p).includes('reel-maker'), { chat: chat && chat.l, panel: p ? wordsIn(t2, p).slice(0, 6) : 'none' });
    c.ok('within_150ms', r.ok && ms(r) <= PANEL_MS, ms(r));
  }, { timing: true });

flow('work-row-opens-its-chat', '2026-12-09 ("I cant see the chat of amplification-map from the desk. I need to first open the project in the left column to see it"); DeskWorkChat.swift',
  'a piece of work whose worker works (notes-app\'s Sync settings across devices): its row in Working says Open its chat, as a working session\'s row does; a press opens its worker\'s chat in the panel beside the Desk (its messages, Chat and Details), the Desk still there, within 150 ms; a line typed there reaches its session; Details is the work\'s panel (Details lit), its Chat the same chat again',
  async (c) => {
    const fake = need(c.B.hub.fake, 'no fake terminal state to type into (attached?)');
    const readFake = () => JSON.parse(fs.readFileSync(fake, 'utf8'));
    const writeFake = (f) => fs.writeFileSync(fake, JSON.stringify(f));
    const sfOf = (f, project) => (f.workspaces || []).find((w) => w.title === project)?.surfaces?.[0]?.id || null;
    const sf = need(sfOf(readFake(), 'notes-app'), 'no terminal tab for notes-app\'s session');
    // Its session takes what is typed into its prompt, as Claude Code's box does (the fake terminal's prompt, its
    // screen kept, still at work); as it was again once the flow ends.
    const f0 = readFake();
    const had = !!(f0.prompts && f0.prompts[sf]), screen0 = f0.screens && f0.screens[sf];
    if (!had) {
      const rule = '─'.repeat(100) + '\n❯';
      const s0 = String(screen0 || '');
      (f0.prompts = f0.prompts || {})[sf] = { body: (s0.lastIndexOf(rule) > 0 ? s0.slice(0, s0.lastIndexOf(rule)) : s0).replace(/\n+$/, '\n'), typed: '', footer: '  esc to interrupt' };
      writeFake(f0);
    }
    const sentTo = () => ((readFake().prompts || {})[sf] || {}).sent || [];
    // A piece of work's row in Working: its title in the main column under the Working head.
    const rowTitle = (t, title) => { const head = t.nodes.find((n) => n.t === 'Working' && n.x > 270 && n.x < 900 && n.h > 0); return head ? t.nodes.find((n) => n.t === title && n.x > 270 && n.x < 1000 && n.y > head.y && n.h > 0) : null; };
    const chatLink = (t, title) => { const n = rowTitle(t, title); return n && n.s ? t.nodes.find((x) => x.s && (x.t === 'Open its chat' || x.l === 'Open its chat') && x.vx > 270 && x.vx < 1440 && x.vy < n.vy + 10 && x.vy > n.vy - 40) : null; };
    const tab = (t, p, l) => inside(t, p).find((n) => n.c === 'DeskPress' && n.l === l) || null;
    // A switch's side lit: its box filled (the seg's fill under the press).
    const lit = (t, n) => !!n && t.nodes.some((b) => b.s && b.c === 'Box' && b.bg && Math.abs(b.vx - n.vx) < 3 && Math.abs(b.vy - n.vy) < 3 && Math.abs(b.vw - n.vw) < 3);
    /** Its row in sight, Open its chat pressed: its chat in the panel. */
    const openFromRow = async (title, project) => {
      await c.home();
      const t = await reveal(c, (tt) => rowTitle(tt, title));
      const link = t && chatLink(t, title);
      c.ok(`${project}_row_offers_its_chat`, !!link, t ? t.nodes.filter((x) => x.s && /Open its chat/.test(`${x.t} ${x.l}`)).map((x) => [x.c, Math.round(x.vx), Math.round(x.vy)]).concat([['title', Math.round((rowTitle(t, title) || {}).vy || -1)]]) : 'its row never came into sight');
      if (!link) return null;
      const r = await c.press(link, { re: ': its chat$' }, { timeout: 3000 });
      await c.pump(600);
      const t2 = await c.tree();
      const p = panelOf(t2);
      c.time(`${project}: Open its chat on its work's row`, r.ok ? r.ms : null);
      c.ok(`${project}_chat_beside_the_desk`, r.ok && !!p && wordsIn(t2, p).includes(project) && !!rowTitle(t2, title) && onDesk(t2) && !!tab(t2, p, 'Chat') && !!tab(t2, p, 'Details'),
        { ms: ms(r), panel: p ? wordsIn(t2, p).slice(0, 8) : 'none', tabs: p ? inside(t2, p).filter((n) => n.c === 'DeskPress').map((n) => n.l) : [] });
      c.ok(`${project}_within_150ms`, r.ok && ms(r) <= PANEL_MS, ms(r));
      return { t: t2, p };
    };
    try {
      // notes-app: its worker at work in its terminal; its chat has what it was asked and answered.
      const TITLE = 'Sync settings across devices';
      const o = await openFromRow(TITLE, 'notes-app');
      if (!o) return;
      c.ok('its_workers_messages', wordsIn(o.t, o.p).some((w) => /Sync the settings too/.test(w)), wordsIn(o.t, o.p).slice(0, 20));
      await c.shot('work-row-opens-its-chat');
      // A line typed in its chat reaches its session.
      const box = need(o.t.nodes.find((n) => n.s && n.c === 'DeskSayField' && n.vx > 700), 'no box in its chat');
      for (let i = 0; i < 3; i++) { await c.press(box); if ((await c.focus()).field === 'DeskSayField') break; await c.pump(300); }
      const said = 'Flow: keep the old settings file as it is';
      const before = sentTo().length;
      await c.type(said);
      await c.key('Return', [], null);
      let got = null;
      for (let i = 0; i < 60 && !got; i++) { const s = sentTo(); if (s.length > before) got = s.slice(before); else await c.pump(150); }
      c.ok('a_line_reaches_its_session', !!got && got.includes(said), got || 'nothing reached it');
      // Details: the piece of work's panel, Details lit; its Chat: the same chat again.
      const t3 = await c.tree();
      const det = need(tab(t3, panelOf(t3), 'Details'), 'no Details in its chat\'s panel');
      const d = await c.press(det, { re: '^Trace: \\d+ sessions?$' }, { timeout: 3000 });
      await c.pump(400);
      const t4 = await c.tree();
      const p4 = panelOf(t4);
      const ch4 = p4 && tab(t4, p4, 'Chat'), de4 = p4 && tab(t4, p4, 'Details');
      c.ok('details_is_the_works_panel', d.ok && !!p4 && wordsIn(t4, p4).includes(TITLE) && !!ch4 && !!de4 && lit(t4, de4) && !lit(t4, ch4), { ms: ms(d), panel: p4 ? wordsIn(t4, p4).slice(0, 10) : 'none', lit: [lit(t4, ch4), lit(t4, de4)] });
      if (ch4) {
        const back = await c.press(ch4, { re: ': its chat$' }, { timeout: 3000 });
        c.ok('chat_in_the_works_panel_opens_its_chat', back.ok && ms(back) <= PANEL_MS, ms(back));
      }
      await c.shot('work-row-opens-its-chat-details');
    } finally {
      // notes-app's prompt as it was.
      if (!had) { const f = readFake(); if (f.prompts) delete f.prompts[sf]; if (screen0 != null) f.screens[sf] = screen0; writeFake(f); }
    }
  }, { timing: true, limit: 90000 });

flow('call-of-no-session-whole', 'd8d10d94 (a call with no session: the whole card in the panel)',
  'a press on a call of no session (a pick asked from a project\'s folder) shows the whole card in the panel: its question and its three answers',
  async (c) => {
    const q = 'Flow: which header reads best?';
    await pickArrives(c, 'star-chart', q, ['Bold', 'Thin', 'Serif']);
    await c.home();
    await callDrawn(c, q);
    const t = need(await bringIntoSight(c, q), 'the new pick is not drawn');
    const n = need(t.one(q), 'its question is not in sight');
    const r = await c.press(n, { text: q, in: [1000, 60, 440, 800] }, { timeout: 3000 });
    await c.pump(500);
    const t2 = await c.tree();
    // The column narrows to about 760 points beside a panel: the panel's words lie right of x 1000.
    const right = (w) => t2.nodes.some((x) => x.s && x.t === w && x.vx > 1000);
    c.ok('question_in_panel', right(q), ms(r));
    c.ok('answers_in_panel', ['Bold', 'Thin', 'Serif'].every(right), ['Bold', 'Thin', 'Serif'].map((w) => right(w)));
    c.ok('within_150ms', r.ok && ms(r) <= PANEL_MS, ms(r));
  });

flow('seen-opened-folds-when-moving-on', 'reported 0.1.126 ("opened need you cards don\'t collapse anymore"); DESK-034, seen-cards picture B',
  'a call looked at, pressed (opened), then another call pressed: the first folds under "Seen, still waiting · N" in that press\'s draw (within 100 ms)',
  async (c) => {
    // Two calls arrive now (the session's own ask): looked at 2.5 s, as he reads them.
    const q1 = 'Flow: a sound for the end of the round?', q2 = 'Flow: show the score after each round?';
    const k1 = await arrive(c, 'quiz-night', q1, ['A bell', 'A gong']);
    await arrive(c, 'quiz-night', q2, ['Yes', 'Only at the end']);
    await c.home();
    await callDrawn(c, q1);
    await callDrawn(c, q2);
    await lookAt(c, q1, k1.id);
    let t = await c.tree();
    const a = need(t.one(q1), 'the first call is not in sight');
    await c.press(a);
    await c.pump(800);
    t = await bringIntoSight(c, q2);
    const b = need(t && t.one(q2), 'the second call is not in sight');
    const r = await c.press(b, { text: q1, after: '^Seen, still waiting · \\d+$' }, { timeout: 4000 });
    const t2 = await c.tree(true);
    c.time('fold on moving on', r.ok ? r.ms : null);
    c.ok('folded_under_the_rule', r.ok, `after ${ms(r)} ms: ${seenRule(t2) ? seenRule(t2).t : 'no rule'}; ${q1} ${foldedUnderRule(t2, q1) ? 'under it' : 'still a full card above it'}`);
    c.ok('within_100ms', r.ok && ms(r) <= PRESS_MS, ms(r));
  }, { timing: true });

flow('seen-fold-fast', 'reported 0.1.126 ("manually collapsing a card takes about 3 seconds"); DESK-034',
  'a call seen here, opened again from its fold and folded by its band\'s button ("Collapse it"): drawn folded within 100 ms, never waiting for the hub',
  async (c) => {
    const q = 'Flow: keep the timer visible between rounds?';
    const k = await arrive(c, 'quiz-night', q, ['Keep it', 'Hide it']);
    await c.home();
    await callDrawn(c, q);
    await lookAt(c, q, k.id);
    let t;
    // Left: scrolled out of sight, then back.
    for (let i = 0; i < 6; i++) await c.scroll(560, 500, 8);
    await c.pump(300);
    // Folded as he left it: its question drawn under the seen rule (read from the whole column, a tree at a time).
    const lfMs = await pollTree(c, (tt) => foldedUnderRule(tt, q), 8000);
    const tl = await c.tree(true);
    const where = { rule: (tl.nodes.find((n) => /^Seen, still waiting · \d+$/.test(n.t || '')) || {}).y, q: tl.nodes.filter((n) => n.t === q).map((n) => [n.c, Math.round(n.y), n.h]) };
    c.time('fold on leaving (scrolled away), read a tree at a time', lfMs);
    c.ok('left_it_folds_fast', lfMs != null && lfMs <= 400, lfMs == null ? where : `${lfMs} ms after leaving`);
    t = await bringIntoSight(c, q);
    if (!t) throw new CheckError('the folded call is not drawn');
    const row = t.one(q);
    const n0 = await c.count('^Collapse it$');
    const o = await c.press(row, { re: '^Collapse it$', anywhere: true, count: n0 + 1 }, { timeout: 3000 });
    c.ok('opened_again', o.ok, ms(o));
    // Its own fold button, in its card (another card opened again has one too), read from the whole column: its
    // question may sit under the Trace bar while its band's button is in sight.
    // Opening it again opens its panel beside, and the column narrows under it: the button is read where it settles.
    const sf = await settledFold(c, q);
    t = sf.t;
    const fold = sf.fold;
    if (!fold || !fold.s) throw new CheckError(`no "Collapse it" in sight for "${q}" opened again`);
    const f = await c.press(fold, { re: '^Collapse it$', anywhere: true, count: n0 }, { timeout: 5000 });
    c.time('fold by Collapse it', f.ok ? f.ms : null);
    // A press that landed on something else than its button never asked for the fold: the check's.
    if (!f.ok && f.hitBeforeLabel !== 'Collapse it') throw new CheckError(`the press on "Collapse it" landed on ${f.hitBefore || 'nothing'} ${f.hitBeforeLabel || ''}`.trim());
    c.ok('folds_within_100ms', f.ok && ms(f) <= PRESS_MS, { ms: ms(f), landedOn: f.hitBeforeLabel, at: [Math.round(fold.vx), Math.round(fold.vy)] });
  }, { timing: true });

flow('seen-fold-with-a-long-chat-open', 'reported 0.1.126 ("manually collapsing a card takes about 3 seconds"), on his board a long chat beside the Desk; DESK-034',
  'with a session\'s long chat open beside the Desk, a call opened again from its fold and folded by "Collapse it": folded within 100 ms',
  async (c) => {
    const q = 'Flow: show the round number on screen?';
    const k = await arrive(c, 'quiz-night', q, ['Show it', 'Hide it']);
    await c.home();
    await callDrawn(c, q);
    await lookAt(c, q, k.id);
    let t;
    for (let i = 0; i < 6; i++) await c.scroll(560, 500, 8);
    await pollTree(c, (tt) => foldedUnderRule(tt, q), 6000);
    // garden-planner's chat beside the Desk (its card pressed, folded or not): the longest transcript on the board.
    const gp = await reveal(c, (tt) => tt.nodes.find((n) => n.t === 'garden-planner' && n.x > 270 && n.x < 900 && n.h > 0));
    const gpn = gp && gp.nodes.find((n) => n.s && n.t === 'garden-planner' && n.vx > 270 && n.vx < 900);
    if (!gpn) throw new CheckError('no garden-planner card');
    await c.press(gpn, { re: ': its chat$' }, { timeout: 5000 });
    await c.pump(1500);
    // The call opened again from its fold, then folded by its button, the chat still beside.
    t = await bringIntoSight(c, q);
    if (!t) throw new CheckError('the folded call is not drawn');
    const n0 = await c.count('^Collapse it$');
    const o = await c.press(t.one(q), { re: '^Collapse it$', anywhere: true, count: n0 + 1 }, { timeout: 4000 });
    const { t: t2, fold } = await settledFold(c, q);
    const chatBeside = t2.nodes.some((n) => n.s && /: its chat$/.test(n.l || ''));
    c.ok('opened_again', o.ok, ms(o));
    if (!o.ok) return;
    if (!fold || !fold.s) throw new CheckError(`no "Collapse it" in sight for "${q}" opened again`);
    const f = await c.press(fold, { re: '^Collapse it$', anywhere: true, count: n0 }, { timeout: 6000 });
    c.time(`fold by Collapse it, ${chatBeside ? 'a long chat beside' : 'the chat left for the call (its panel)'}`, f.ok ? f.ms : null);
    // A press that landed on something else than its button never asked for the fold: the check's.
    if (!f.ok && f.hitBeforeLabel !== 'Collapse it') throw new CheckError(`the press on "Collapse it" landed on ${f.hitBefore || 'nothing'} ${f.hitBeforeLabel || ''}`.trim());
    c.ok('folds_within_100ms', f.ok && ms(f) <= PRESS_MS, { ms: ms(f), landedOn: f.hitBeforeLabel, at: [Math.round(fold.vx), Math.round(fold.vy)] });
  }, { timing: true });

flow('seen-counts-still-count', 'DESK-034 (folded calls still count)',
  'a call seen and left folds under the seen rule, and the top bar, the Desk row and Your calls still count it',
  async (c) => {
    const q = 'Flow: count the folded ones too?';
    const k = await arrive(c, 'rain-gauge', q, ['Yes', 'No']);
    await c.home();
    await callDrawn(c, q);
    await lookAt(c, q, k.id);
    for (let i = 0; i < 6; i++) await c.scroll(560, 500, 8);
    const folded = await pollTree(c, (tt) => foldedUnderRule(tt, q), 6000);
    await c.home();
    const t = await c.tree(true);
    const row = num((sideRows(t).find((r) => r.label.startsWith('Desk,')) || {}).label);
    const top = num((t.one(/^\d+ calls? waits? for you$/) || {}).t);
    const yc = num((t.nodes.find((n) => /^Your calls, \d+$/.test(n.l || '')) || {}).l);
    const st = await c.B.hub.state();
    c.ok('it_folded', folded != null, 'it never went under the seen rule');
    c.ok('counts_agree', row != null && row === top && row === yc, { row, top, yourCalls: yc });
    c.ok('folded_still_counted', row >= (st.checkpoints || []).filter((x) => x.state === 'open').length, { row, open: (st.checkpoints || []).filter((x) => x.state === 'open').length });
  });

flow('selected-ring-follows', 'reported 0.1.126 ("the selected ring stuck on another row"); 65185a72',
  'a press on a working row then on another, then back: exactly one row ringed in the main column, the one pressed last, and the panel shows that row\'s session',
  async (c) => {
    const rowsOf = (t) => {
      const head = t.nodes.find((n) => n.t === 'Working' && n.x > 270 && n.x < 900 && n.h > 0);
      return head ? t.nodes.filter((n) => n.c === 'DeskPress' && n.x > 270 && n.x < 400 && n.h >= 50 && n.h <= 200 && n.y > head.y && / a session in /.test(n.l || '')) : [];
    };
    const labels = rowsOf(await c.tree(true)).slice(0, 2).map((n) => n.l);
    if (labels.length < 2) throw new CheckError(`fewer than two working rows (${labels.length})`);
    const seen = [];
    for (const l of [labels[0], labels[1], labels[0]]) {
      const t = await reveal(c, (tt) => rowsOf(tt).find((n) => n.l === l));
      const n = t && t.nodes.find((x) => x.s && x.l === l);
      if (!n) throw new CheckError(`row not in sight: ${l}`);
      const name = (l.match(/a session in ([\w-]+)/) || [])[1] || l.split(',')[0];
      const project = (t.nodes.find((x) => x.s && x.c === 'LinkField' && x.vy >= n.vy && x.vy < n.vy + 30 && x.vx > n.vx && x.vx < n.vx + 60) || {}).t || name;
      const p = await c.press(n, { all: [{ text: project, in: [860, 60, 580, 200] }] }, { dy: -n.vh / 2 + 12, timeout: 3000 });
      await c.pump(400);
      const t2 = await c.tree();
      // The selected row's ring: a grey ring round the row (the Desk's selection), on one row only.
      const ringed = t2.nodes.filter((x) => x.s && (x.c === 'Box' || x.c === 'DeskPress') && x.vx > 270 && x.vx < 400 && x.ring === '#8e8e93ff' && x.vh < 400);
      seen.push({ pressed: name, ms: ms(p), panel: p.ok, ringed: ringed.map((x) => { const w = wordsIn(t2, x); return w.find((y) => y === name) || w[0] || x.c; }) });
      c.time(`select working row ${name}`, p.ok ? p.ms : null);
    }
    c.ok('panel_shows_the_pressed', seen.every((x) => x.panel), seen);
    c.ok('one_ring_on_the_last_pressed', seen.every((x) => x.ringed.length === 1 && x.ringed[0] === x.pressed), seen);
    // As SelfTestPerf.swift perf_session_row_fast holds a row that opens the panel: median within 150 ms, none past 250.
    c.ok('within_150ms_median', median(seen.map((x) => x.ms ?? Infinity)) <= PANEL_MS && seen.every((x) => x.ms != null && x.ms <= 250), seen.map((x) => x.ms));
  }, { timing: true });

flow('updates-opens-activity', 'reported 0.1.126 ("Updates opens the old app\'s page with Pages lit"); NOTIFICATIONS.md picture A',
  'a press on "Updates · N" shows Activity in the Desk\'s place with the Desk row lit (never Pages), within 150 ms; Esc and its back link return to the Desk',
  async (c) => {
    const t = await c.tree();
    const u = t.nodes.find((n) => n.s && n.c === 'DeskUpdatesButton');
    if (!u) throw new CheckError('no Updates');
    const r = await c.press(u, { re: '^(Activity)$', in: [270, 60, 1200, 200] }, { timeout: 3000 });
    const t2 = await c.tree();
    c.time('Updates to Activity', r.ok ? r.ms : null);
    c.ok('activity_drawn', r.ok && !!t2.one('Activity'), ms(r));
    c.ok('desk_row_lit_not_pages', litRows(t2).length === 1 && litRows(t2)[0].startsWith('Desk,'), litRows(t2));
    c.ok('within_150ms', r.ok && ms(r) <= PANEL_MS, ms(r));
    const e = await c.key('Escape', [], { re: '^Your calls' }, 3000);
    const t3 = await c.tree();
    c.ok('esc_back_to_the_desk', e.ok && litRows(t3).length === 1 && litRows(t3)[0].startsWith('Desk,'), { esc: e.ok, title: title(t3), lit: litRows(t3) });
  }, { timing: true });

// ============ the chat
async function openChat(c, label) {
  const t = await c.tree();
  let n = t.nodes.find((x) => x.s && x.c === 'DeskPress' && x.l === `${label}, 1 call`);
  if (!n) { await pressRow(c, `${label},`, null); return; }
  await c.press(n, null);
}
/** The box with the keyboard emptied, key by key (End, then Backspace as many times as it has characters). */
async function clearBox(c) {
  const f = await c.focus();
  if (!f.words) return;
  await c.key('End', ['cmd']);
  await c.key('Right');
  for (let i = 0; i < f.words.length + 2; i++) await c.key('Backspace');
}
/** reel-maker's chat beside the column, its box with the keyboard. */
async function chatBox(c, project = 'reel-maker') {
  const row = await pressRow(c, `${project},`, { text: project, in: [90, 0, 300, 45] });
  await c.pump(600);
  let t = await c.tree();
  // Its session: the project's page lists it; a press on it opens its chat.
  const chatLink = t.nodes.filter((n) => n.s && n.c === 'DeskPress' && n.l === 'Chat' && n.vx > 270 && n.vx < 1300).sort((a, b) => a.vy - b.vy)[0];
  const opened = chatLink ? await c.press(chatLink, { re: ': its chat$' }, { timeout: 3000 }) : null;
  await c.pump(800);
  t = await c.tree();
  const box = t.nodes.filter((n) => n.s && n.c === 'DeskSayField' && n.vx > 700 && n.ph === 'Say it to the session, then Return')[0];
  // Which step did not come: its page from the row's press, its Chat on the page, its chat from that press.
  const said = (r) => r && { ok: r.ok, ms: r.ms && Math.round(r.ms), hit: r.hitBefore, label: r.hitBeforeLabel };
  if (!box) throw new CheckError(`no chat box for ${project}: ${JSON.stringify({ row: said(row), chatLink: !!chatLink, chat: said(opened), top: t.nodes.filter((n) => n.s && n.vy < 80 && n.vx > 150 && n.vx < 700 && n.t).map((n) => n.t).slice(0, 3) })}`);
  // Into the box, as he clicks it (again if the first click went to what was in front).
  // A box drawn in sight and clicked at its middle that keeps no keyboard is the app's doing (what took the click, or
  // took the keyboard after it, is said).
  for (let i = 0; i < 3; i++) {
    const r = await c.press(box);
    const f = await c.focus();
    if (f.field === 'DeskSayField') break;
    // In a window that is not the key one a click may not hand the keyboard over: then the check never did its step.
    if (i === 2) throw new (f.keyWindow === false ? CheckError : AppError)(`${project}'s chat box, drawn and clicked three times, kept no keyboard: the click went to ${r.hit || 'nothing'}, ${f.responder || 'nothing'} has the keyboard${f.keyWindow === false ? ' (its window was not the key one)' : ' (its window the key one)'}`);
    await c.pump(300);
  }
  // Whatever an earlier try left in it goes first.
  await clearBox(c);
  return box;
}

flow('typing-keeps-every-key', 'reported 0.1.126 ("typing lost keys and selection"); 2c5659fd',
  'typing 40 keys in a session\'s chat box while two sessions write a step a second: every key kept in the same box, each key drawn within 16 ms (median), the selection kept through the hub\'s states',
  async (c) => {
    await chatBox(c, 'reel-maker');
    const words = 'the intro runs long so cut it to ten secs';
    const r = await c.type(words);
    const f = await c.focus();
    c.ok('every_key_kept', f.words === words, JSON.stringify(f.words));
    c.ok('same_box', f.field === 'DeskSayField', f.field);
    c.time('typing, key median', median(r.ms)); c.time('typing, worst key', Math.max(...r.ms));
    // As SelfTestPerf.swift perf_typing holds it: median within 16 ms, none past 33.
    c.ok('keys_median_16ms', median(r.ms) <= KEY_MS && Math.max(...r.ms) <= 2 * KEY_MS + 1, `median ${Math.round(median(r.ms))} ms, worst ${Math.round(Math.max(...r.ms))} ms`);
    // A selection made with the keys, then the hub's states for 3 s.
    for (let i = 0; i < 4; i++) await c.key('Left', ['shift']);
    const s0 = await c.focus();
    await c.pump(3500);
    const s1 = await c.focus();
    c.ok('selection_kept', JSON.stringify(s0.sel) === JSON.stringify(s1.sel) && s0.sel[1] === 4 && s1.words === words && s1.field === 'DeskSayField', { before: s0.sel, after: s1.sel, words: s1.words, field: s1.field });
    // Clear it (his draft is left empty).
    await clearBox(c);
  }, { timing: true });

flow('chat-send-instant', '4a83d5c3 (the chat as a chat app)',
  'Return in a session\'s chat box draws his bubble at once (within 100 ms), the box empty and still his',
  async (c) => {
    await chatBox(c, 'reel-maker');
    const w = 'Put the music on the second track';
    await c.type(w);
    const r = await c.key('Return', [], { all: [{ text: w, in: [860, 0, 600, 900] }, { focusIs: '' }] }, 3000);
    const f = await c.focus();
    c.time('send to his bubble', r.ok ? r.ms : null);
    c.ok('bubble_within_100ms', r.ok && ms(r) <= PRESS_MS, ms(r));
    c.ok('box_empty_keeps_keyboard', f.words === '' && f.field === 'DeskSayField', { words: f.words, field: f.field });
  }, { timing: true });

flow('chat-not-sent-in-place', 'reported 0.1.126 ("failed messages piling at the bottom"); SESS-059, 1f0800f1',
  'two messages a session never takes: each says "Not sent: <why>" under its own bubble, in the order sent, never piled at the foot',
  async (c) => {
    // hike-planner's session is in cmux, which takes no typing here (the fake cmux refuses every write).
    await chatBox(c, 'hike-planner');
    const a = 'Flow one: label the peaks', b = 'Flow two: and the passes';
    for (const w of [a, b]) {
      // Into the box again (as he clicks it after a refusal), its words cleared.
      const tb = await c.tree();
      const bx = tb.nodes.find((n) => n.s && n.c === 'DeskSayField' && n.vx > 700);
      if (bx) await c.press(bx);
      await clearBox(c);
      await c.type(w); await c.key('Return', [], { text: w }, 3000); await c.pump(2500);
    }
    await c.pump(2000);
    const t = await c.tree();
    const ba = t.one(a), bb = t.one(b);
    const ns = t.find(/^Not sent/);
    c.ok('both_bubbles', !!ba && !!bb, { a: !!ba, b: !!bb });
    c.ok('each_says_not_sent', ns.length >= 2, ns.map((n) => n.t));
    if (ba && bb && ns.length >= 2) {
      const under = (bub) => ns.some((n) => n.vy > bub.vy && n.vy < bub.vy + bub.vh + 60);
      c.ok('under_its_own_bubble', under(ba) && under(bb) && ba.vy < bb.vy, { a: ba.vy, b: bb.vy, notSent: ns.map((n) => n.vy) });
    }
  });

flow('chat-not-sent-back-to-back', 'reported 0.1.126 ("failed messages piling at the bottom"); SESS-059',
  'two messages sent back to back (the second before the first is refused) to a session that takes no typing: each "Not sent" under its own bubble, in order, none piled at the foot',
  async (c) => {
    await chatBox(c, 'hike-planner');
    const a = 'Quick one: label the peaks', b = 'Quick two: and the passes';
    await c.type(a); await c.key('Return', [], { text: a }, 3000);
    await c.pump(300);
    const tb = await c.tree();
    const bx = tb.nodes.find((n) => n.s && n.c === 'DeskSayField' && n.vx > 700);
    if (bx) await c.press(bx);
    await clearBox(c);
    await c.type(b); await c.key('Return', [], { text: b }, 3000);
    await c.pump(5000);
    const t = await c.tree();
    const ba = t.one(a), bb = t.one(b);
    const ns = t.find(/^Not sent/);
    c.ok('both_bubbles', !!ba && !!bb, { a: !!ba, b: !!bb });
    c.ok('each_says_not_sent', ns.length >= 2, ns.map((n) => n.t));
    if (ba && bb && ns.length >= 2) {
      const between = ns.filter((n) => n.vy > ba.vy && n.vy < bb.vy).length, after = ns.filter((n) => n.vy > bb.vy).length;
      c.ok('one_under_each', between >= 1 && after >= 1, { a: ba.vy, b: bb.vy, notSent: ns.map((n) => n.vy) });
    }
  });

flow('bang-output-full-width', 'reported 0.1.125 ("is it normal the width is compressed?"); 8bb47a4b, DESK-035',
  '"! sh launch-fp.sh" sent in a chat: its output box as wide as a reply at its widest, its lines wrapped between words at that width',
  async (c) => {
    await chatBox(c, 'reel-maker');
    await c.type('! sh launch-fp.sh');
    await c.key('Return', [], { text: '! sh launch-fp.sh' }, 3000);
    const r = await c.wait({ re: '(ok|failed|Show all \\d+ lines)' }, 15000);
    await c.pump(600);
    const t = await c.tree();
    const chat = t.nodes.find((n) => n.s && n.c === 'DeskChatView');
    const out = t.nodes.filter((n) => n.s && chat && n.vx >= chat.vx && n.c === 'Box' && n.vy > (t.one('! sh launch-fp.sh') || { vy: 0 }).vy).sort((a, b) => b.vw - a.vw)[0];
    c.ok('output_drawn', r.ok && !!out, r.ok ? 'no output box' : 'no ok/failed');
    if (out && chat) c.ok('as_wide_as_a_reply', out.vw >= chat.vw * 0.8, { box: out.vw, chat: chat.vw });
  });

flow('code-block-full-width', '60984741 (a reply\'s code block at its full width)',
  'a reply with a code block: the block as wide as the reply, wrapped between words at that width, the box drawing lines whole',
  async (c) => {
    await chatBox(c, 'reel-maker');
    await c.type('Show me the build log');
    await c.key('Return', [], { text: 'Show me the build log' }, 3000);
    const r = await c.wait({ has: 'Nothing failed.' }, 20000);
    await c.pump(600);
    const t = await c.tree();
    const chat = t.nodes.find((n) => n.s && n.c === 'DeskChatView');
    const block = t.nodes.filter((n) => n.s && chat && n.vx >= chat.vx && /vite v8\.3\.6/.test(n.t || '')).sort((a, b) => b.vw - a.vw)[0];
    c.ok('reply_drawn', r.ok, 'no reply');
    if (block && chat) {
      c.ok('block_wide', block.vw >= chat.vw * 0.7, { block: block.vw, chat: chat.vw });
      c.ok('box_lines_whole', /◇ {2}Build/.test(block.t) && /└ {2}Done in 3\.1s/.test(block.t), block.t.slice(0, 200));
    } else c.ok('block_drawn', false, 'no code block');
  });

// ============ keys
flow('esc-closes-the-panel-first', 'NAV-002, NAV-016',
  'with a session\'s chat open beside the Desk, Esc closes the panel and leaves the Desk as it was',
  async (c) => {
    await chatBox(c, 'reel-maker');
    await c.key('Escape');
    const t0 = await c.tree();
    const lit0 = litRows(t0);
    const r = await c.key('Escape', [], { re: ': its chat$', gone: true }, 2000);
    const t = await c.tree();
    c.ok('panel_closed', r.ok && !panelOf(t), ms(r));
    c.ok('page_kept', JSON.stringify(litRows(t)) === JSON.stringify(lit0), { before: lit0, after: litRows(t) });
  });

flow('cmd-w-closes-desk-thing', 'NAV-016 (Cmd+W closes what the Desk has open, never a hidden pane)',
  'Cmd+W with a chat open beside the Desk closes that panel, not the window and not a hidden tab',
  async (c) => {
    await chatBox(c, 'reel-maker');
    await c.key('Escape');
    const r = await c.key('w', ['cmd'], { re: ': its chat$', gone: true }, 2000);
    const t = await c.tree();
    const w = await c.call({ op: 'windows' });
    c.ok('panel_closed', r.ok && !panelOf(t), ms(r));
    c.ok('window_stays', (w.windows || []).some((x) => x.visible && x.w > 800) && onDesk(t), w.windows);
  });

flow('palette-opens-project', 'NAV-011, NAV-016 (Shift+Cmd+P)',
  'Shift+Cmd+P opens the palette over the Desk; typing a project\'s name and Return opens its page on the Desk',
  async (c) => {
    const r = await c.key('p', ['cmd', 'shift'], { any: [{ re: '^(Go to|Open project|Type)' }] }, 2000);
    // Whether the window or the menu bar took Shift+Cmd+P as a key equivalent (the menu's Board item is hidden).
    const taken = !!r.equivalent;
    await c.pump(300);
    const f = await c.focus();
    const tp = await c.tree(true);
    const pal = tp.nodes.filter((n) => /Palette/.test(n.c)).map((n) => `${n.c} ${n.s ? 'in sight' : 'not in sight'} ${Math.round(n.x)},${Math.round(n.y)} ${Math.round(n.w)}x${Math.round(n.h)}`);
    c.ok('palette_has_the_keyboard', !!f.field, { responder: f.responder, palette: pal.slice(0, 3), keyEquivalentTaken: taken });
    await c.type('budget-sheet');
    await c.pump(300);
    const o = await c.key('Return', [], { text: 'budget-sheet', in: [90, 0, 300, 45] }, 3000);
    const t = await c.tree();
    c.ok('project_page_on_desk', o.ok && onDesk(t) && !oldBoard(t).length, { title: title(t), old: oldBoard(t) });
  });


// ============ more of the Desk
flow('talk-page', 'DESK-021, TALK.md (Talk, the talk picture A)',
  'Talk opens in the Desk\'s place: its title, End talk and the lead\'s model; Esc leaves Talk for the Desk',
  async (c) => {
    const r = await pressRow(c, 'Talk', { text: 'Talk', in: [90, 0, 300, 45] });
    await c.pump(500);
    const t = await c.tree();
    c.ok('opened_in_the_desk', r.ok && onDesk(t) && !oldBoard(t).length, { ms: ms(r), old: oldBoard(t) });
    c.ok('its_box', t.nodes.some((n) => n.s && n.edit && /^Say anything/.test(n.ph || '')), t.nodes.filter((n) => n.s && n.edit).map((n) => n.ph));
    const e = await c.key('Escape', [], { re: '^Your calls' }, 2000);
    const t2 = await c.tree();
    c.ok('one_esc_leaves_talk', e.ok && title(t2) === 'Desk', title(t2));
  });

// ============ Make the project (appended with the feature; DeskTalk.swift, DeskSide.swift, talk.mjs)
flow('talk-make-the-project', '2026-12-08 (Talk\'s lead could not record work for a project that does not exist); TALK.md (Make the project, the person\'s pick C)',
  'the lead writes two pieces of work for one project that does not exist yet: under its reply one strip and in Came out of this one note listing both titles, the same name, Make the project and ~/Projects/<folder>; a name typed on the note reads the same under the reply, its folder following; nothing is made before his press; the press makes the project once (one folder and brief, listed under the name typed, under Idle tagged new) with both pieces of work in it, not started; both then say it was made, with Start it for each; then End talk',
  async (c) => {
    await pressRow(c, 'Talk', { text: 'Talk', in: [90, 0, 300, 45] });
    await c.pump(500);
    const talkState = async () => ((await c.B.hub.state()).talk || {});
    const idle = async () => { for (let i = 0; i < 120; i++) { const tk = await talkState(); if (!(tk.talk && tk.talk.replying)) return true; await c.pump(150); } return false; };
    const box = (t) => t.nodes.find((n) => n.c === 'DeskWrapField' && n.edit && /^Say anything/.test(n.ph || '')) || null;
    for (const words of TALK_NEW_PROJECT_SAYS) {
      await idle();
      const n0 = ((await talkState()).talk || { messages: [] }).messages.filter((m) => m.kind === 'reply').length;
      const t = await c.tree();
      const b = box(t);
      if (!b || !b.s) throw new CheckError('Talk\'s box is not drawn');
      await c.press(b);
      const f = await c.focus();
      if (f.words) { await c.key('a', ['cmd']); await c.key('Backspace'); }
      const pb = await c.call({ op: 'pasteboard', text: words });
      if (!pb.ok) throw new CheckError(`the words could not be put on the check's pasteboard: ${JSON.stringify(pb)}`);
      await c.key('v', ['cmd']);
      await c.pump(300);
      await c.key('Return', [], null);
      let done = false;
      for (let i = 0; i < 120 && !done; i++) { const tk = await talkState(); const rs = tk.talk ? tk.talk.messages.filter((m) => m.kind === 'reply') : []; done = rs.length > n0 && !rs[n0].partial && !tk.talk.replying; if (!done) await c.pump(150); }
      if (!done) throw new CheckError('the lead\'s stand-in never answered');
    }
    const tk = await talkState();
    const pend = (tk.items || []).find((i) => i.newProject && !i.work);
    const pends = (tk.items || []).filter((i) => i.newProject && i.newProject.name === 'Amplification map');
    c.ok('the_lead_wrote_it_for_a_new_project', !!pend && pend.newProject.name === 'Amplification map' && pends.length === 2 && pends.every((i) => i.newProject.group === pend.id), (tk.items || []).map((i) => ({ kind: i.kind, np: i.newProject })));
    if (!pend) return;
    await c.pump(800);
    const names = (t) => t.nodes.filter((n) => n.s && n.c === 'DeskField' && n.edit && n.ph === 'Project name').sort((a, b) => a.vx - b.vx);
    const dirs = (t, want) => t.nodes.filter((n) => n.s && n.t === want);
    const t1 = await c.tree(true);
    const [fReply, fNote] = names(t1);
    // A button is found by its words and by its label (two nodes): the strip and the note are 2 buttons, a second strip 3.
    const make1 = t1.find('Make the project');
    c.ok('the_same_name_under_the_reply_and_on_the_note', !!fReply && !!fNote && fReply.t === 'Amplification map' && fNote.t === 'Amplification map' && fNote.vx > fReply.vx + 200 && names(t1).length === 2 && make1.length >= 2 && make1.length <= 4 && dirs(t1, '~/Projects/amplification-map').length === 2, { fields: names(t1).map((n) => [n.t, Math.round(n.vx)]), make: make1.length, dirs: dirs(t1, '~/Projects/amplification-map').length });
    c.ok('needs_a_new_project_on_the_note', !!t1.one(/^BECAME WORK · NEEDS A NEW PROJECT$/) && !!t1.one('The 2 pieces of work are recorded in it, not started.') && !!t1.one('2 pieces of work, one project') && !!t1.one('Where accounts post') && t1.texts().some((x) => /^Not tied to any work yet/.test(x)), t1.texts().filter((x) => /BECAME|recorded|Not tied|pieces|Where/.test(x)));
    const st0 = await c.B.hub.state();
    c.ok('nothing_made_before_the_press', !(st0.projects || []).some((x) => x.id === 'amplification-map'), (st0.projects || []).length);
    await c.shot('talk-make-the-project-before');
    // One name: typed on the note, the reply's field says it, each folder line following.
    if (fNote) {
      await c.press(fNote);
      await c.key('a', ['cmd']);
      await c.type('Amp map');
      await c.pump(300);
      const t2 = await c.tree(true);
      const [r2, n2] = names(t2);
      c.ok('one_name_typed_on_the_note_reads_under_the_reply', !!r2 && !!n2 && r2.t === 'Amp map' && n2.t === 'Amp map' && dirs(t2, '~/Projects/amp-map').length === 2, { fields: names(t2).map((n) => n.t), dirs: dirs(t2, '~/Projects/amp-map').length });
      await c.key('a', ['cmd']);
      await c.type('Amplification map');
      await c.pump(300);
    }
    // The press, under the reply.
    const t3 = await c.tree(true);
    const go = t3.find('Make the project').sort((a, b) => a.vx - b.vx)[0];
    if (!go) throw new CheckError('no Make the project under the reply');
    const r = await c.press(go, { re: '^Amplification map made in ~/Projects/amplification-map\\. The 2 pieces of work are recorded in it\\.$' }, { timeout: 6000 });
    let made = null;
    for (let i = 0; i < 40 && !made; i++) {
      const st = await c.B.hub.state();
      const pr = (st.projects || []).find((x) => x.id === 'amplification-map');
      const its = ((st.talk || {}).items || []).filter((x) => pends.some((p) => p.id === x.id));
      const ws = its.map((it) => it.work && (st.works || []).find((x) => x.id === it.work.id));
      if (pr && ws.length === 2 && ws.every(Boolean)) made = { name: pr.name, folder: pr.folderShort, projects: (st.projects || []).filter((x) => /^amplification-map/.test(x.id)).length, works: ws.map((w) => ({ title: w.title, state: w.state, sessions: (w.sessions || []).length, fromTalk: w.fromTalk })) };
      else await c.pump(150);
    }
    c.ok('the_press_makes_the_project_once_with_both_not_started', !!made && made.name === 'Amplification map' && made.projects === 1 && made.works.every((w) => w.state === 'unstarted' && w.sessions === 0 && w.fromTalk === true), made);
    await c.pump(800);
    const t4 = await c.tree(true);
    const strip = t4.find(/^Amplification map made in ~\/Projects\/amplification-map\. The 2 pieces of work are recorded in it\.$/);
    const note = t4.find(/^Project made just now in ~\/Projects\/amplification-map, with its brief\. The 2 pieces of work are recorded in it\.$/);
    c.ok('both_say_it_was_made_once_with_start_it_for_each', r.ok && strip.length === 1 && note.length === 1 && t4.find('Start it').length >= 4 && t4.find('Start it').length <= 8 && !t4.find('Make the project').length && !!t4.one('Amplification map · Not started yet · no done-when yet') && !!t4.one('Where accounts post · Not started yet · no done-when yet'), { ms: ms(r), strip: strip.length, note: note.length, start: t4.find('Start it').length, texts: t4.texts().filter((x) => /made|Start it|Not started/.test(x)) });
    c.ok('the_subtitle_says_made_two_pieces_of_work', t4.texts().some((x) => /^Made 2 pieces of work · started /.test(x)), t4.texts().filter((x) => /piece|Not tied/.test(x)));
    await c.shot('talk-make-the-project-after');
    // In the sidebar, under Idle, tagged new (scrolled into sight, as he scrolls the sidebar).
    const pickRow = (tt) => tt.nodes.filter((n) => n.c === 'DeskPress' && n.x < 40 && n.w < SIDE_W + 20 && n.h > 10 && (n.l || '').startsWith('Amplification map')).sort((a, b) => b.s - a.s)[0];
    const t5 = await reveal(c, pickRow, { x: 120, y: 600, top: 320, bottom: 830 });
    const row = t5 && sideRows(t5).find((x) => x.label.startsWith('Amplification map'));
    const idleHead = t5 && t5.nodes.find((n) => n.s && /^IDLE/.test(n.t || '') && n.vx < 260);
    c.ok('under_idle_tagged_new', !!row && /, new$/.test(row.label) && !!idleHead && row.n.vy > idleHead.vy, t5 ? sideRows(t5).map((x) => x.label).filter((l) => /ampl/i.test(l)) : 'not revealed');
    await c.shot('talk-make-the-project-sidebar');
    // Talk left as he leaves it once done: End talk (what came out stays among the past talks), so the flows after this
    // one meet no talk's items with their Edit, Save as a decision and Start it (the release's route-audit pressed Edit
    // on this talk's Decided item, 2026-12-08, and talk-long-paste then met that item's open field).
    const t6 = await c.tree(true);
    const end = t6.find('End talk')[0];
    if (!end) throw new CheckError('no End talk on the Talk page');
    await c.press(end, null);
    let ended = false;
    for (let i = 0; i < 40 && !ended; i++) { ended = !(await talkState()).open; if (!ended) await c.pump(150); }
    c.ok('talk_ended_after', ended, 'the talk stayed open');
  });

flow('trace-in-desk', 'NAV-015, NAVIGATION.md routes (Trace inside the Desk), ship-complete-surfaces',
  'the Trace bar opens Trace in the Desk\'s main area (the Desk\'s sidebar staying, a way back at its head); Cmd+[ goes back to the Desk',
  async (c) => {
    const t = await c.tree();
    const bar = t.nodes.find((n) => n.s && /^Trace: /.test(n.l || ''));
    if (!bar) throw new CheckError('no Trace bar');
    const r = await c.press(bar, null);
    await c.pump(800);
    const t2 = await c.tree();
    const back = t2.nodes.find((n) => n.s && /^‹/.test(n.t || '') || n.s && /^Back to/.test(n.l || ''));
    c.ok('desk_sidebar_stays', sideRows(t2).some((x) => x.label.startsWith('Desk,')) && !t2.nodes.some((n) => n.s && n.c === 'SidebarView'), oldBoard(t2));
    c.ok('a_way_back', !!back, t2.texts().slice(0, 12));
    const k = await c.key('[', ['cmd'], { re: '^Your calls' }, 2000);
    c.ok('cmd_bracket_back_to_the_desk', k.ok, { ms: ms(k), taken: k.equivalent, byCheckAsKeyWindow: k.menuByCheck || null });
  });

flow('new-work-over-desk', 'DESK-005, NAV-015 (New work)',
  'New work opens its form over the Desk, the Desk\'s sidebar staying; Esc closes it and nothing started',
  async (c) => {
    const t = await c.tree();
    const nw = t.one(/New work$/);
    const before = (await c.B.hub.state()).works?.length || 0;
    await c.press(nw, null);
    await c.pump(600);
    const t2 = await c.tree();
    c.ok('form_on_the_desk', onDesk(t2) && !oldBoard(t2).length && t2.texts().length > t.texts().length - 5, { old: oldBoard(t2) });
    await c.key('Escape');
    await c.pump(500);
    const t3 = await c.tree();
    c.ok('esc_closes_it', title(t3) === 'Desk', title(t3));
    c.ok('nothing_started', ((await c.B.hub.state()).works?.length || 0) === before);
  });

flow('plan-usage-chip', 'DESK-032, the plan usage picture A',
  'the usage chip says the tightest window ("62% Claude Code, week"); pressed, its card lists each assistant\'s windows and when each resets',
  async (c) => {
    await c.call({ op: 'popover', clear: true });
    const t = await c.tree();
    const chip = t.nodes.find((n) => n.s && /^Plan usage: \d+% /.test(n.l || ''));
    c.ok('chip_words', !!chip && /^Plan usage: 62% Claude Code, week$/.test(chip.l), chip && chip.l);
    await c.press(chip, null);
    await c.pump(500);
    const p = await c.call({ op: 'popover' });
    const w = (p.words || []).join(' | ');
    c.ok('lists_windows_and_resets', /Claude Code/.test(w) && /resets/i.test(w) && /Codex/.test(w), w.slice(0, 400));
  });

flow('back-to-you-card', 'DESK-007, 9ac633c2 (Back to you)',
  'a session that handed back has its Back to you card: its band, its reply\'s words, a box to answer in place and "Read it all in its chat"',
  async (c) => {
    await handBack(c, 'reel-maker', 'Flow: and the end titles?');
    await c.home();
    const said = 'The music is on the second track now.';
    const pick = (tt) => tt.nodes.find((n) => n.h > 0 && n.x > 270 && n.x < 900 && (n.t || '').includes(said));
    // Its whole card in sight, its band with it: arriving at the top of a full column it comes above what is read, out
    // of sight (docs/NAVIGATION.md "The Desk's column holds its place"), and he scrolls up to it whole.
    const whole = (n, tt) => { const cd = n && n.s ? tt.ancestors(n).find((a) => a.c === 'DeskPress' && a.h > 60) : null; return !!cd && cd.vy >= 60 && cd.vh >= 0.9 * Math.min(cd.h, 560); };
    let t = null;
    for (let i = 0; i < 2 && !t; i++) t = await reveal(c, pick, { ok: whole });
    need(t, 'reel-maker\'s card with its reply never came');
    const words = t.nodes.find((x) => x.s && (x.t || '').includes(said));
    const card = need(t.ancestors(words).find((a) => a.c === 'DeskPress' && a.vh > 60), 'no card round its reply');
    const w = wordsIn(t, card);
    c.ok('band', w.some((x) => /^Back to you/.test(x)), w.slice(0, 6));
    const box = await reveal(c, (tt) => { const ww = tt.nodes.find((n) => (n.t || '').includes(said) && n.h > 0); return ww ? tt.nodes.find((n) => n.c === 'DeskSayField' && n.h > 0 && n.y > ww.y && n.y < ww.y + 300) : null; });
    c.ok('box_in_place', !!box, 'no box on the card');
    c.ok('read_it_all', !!box && box.texts().some((x) => /Read it all in its chat/.test(x)), 'no "Read it all in its chat"');
  });

flow('chat-multi-line', '4a83d5c3 (Shift or Option+Return adds a line, Return sends)',
  'in a session\'s chat box Shift+Return and Option+Return add a line; Return sends both lines as one message',
  async (c) => {
    await chatBox(c, 'reel-maker');
    await c.type('first line');
    await c.key('Return', ['shift']);
    await c.type('second line');
    await c.key('Return', ['alt']);
    await c.type('third');
    const f = await c.focus();
    c.ok('lines_added', f.words === 'first line\nsecond line\nthird', JSON.stringify(f.words));
    const r = await c.key('Return', [], { focusIs: '' }, 3000);
    c.ok('return_sends', r.ok, ms(r));
  });

flow('nudge-empty-box', 'NOTIFICATIONS.md N (a nudge under the box, nothing floats)',
  'Return in an empty chat box says so in red under the box, and nothing floats over the Desk',
  async (c) => {
    await chatBox(c, 'reel-maker');
    const w0 = await c.call({ op: 'windows' });
    const r = await c.key('Return', [], { re: 'first$|Type something' }, 2000);
    c.ok('nudge_under_the_box', r.ok, ms(r));
    const w1 = await c.call({ op: 'windows' });
    c.ok('nothing_floats', (w1.windows || []).filter((x) => x.visible).length === (w0.windows || []).filter((x) => x.visible).length);
  });

flow('working-rows-labels', 'DESK-008/009, NAVIGATION.md "Labels and controls"',
  'the Working section\'s rows say what each does and for how long ("for N min"), with its model as a grey label, never a control',
  async (c) => {
    const pick = (tt) => { const head = tt.nodes.find((n) => n.t === 'Working' && n.x > 270 && n.x < 900 && n.h > 0); return head ? tt.nodes.find((n) => n.c === 'DeskPress' && n.y > head.y && / a session in /.test(n.l || '') && n.h > 40) : null; };
    const t = await reveal(c, pick);
    const row = t && t.nodes.find((n) => n.s && n.c === 'DeskPress' && / a session in /.test(n.l || ''));
    if (!row) throw new CheckError('no working row in sight');
    const w = inside(t, row);
    c.ok('for_how_long', w.some((n) => /^for \d+ (min|h)/.test(n.t || '')), w.map((n) => n.t).filter(Boolean));
    const model = t.nodes.filter((n) => n.s && /^(Opus|Sonnet|Fable|Haiku)/.test(n.t || '') && n.vy >= row.vy && n.vy < row.vy + row.vh);
    c.ok('model_is_a_label', model.length > 0 && model.every((n) => n.c === 'LinkField' && !t.ancestors(n).some((a) => a.c === 'RButton' || a.c === 'NSButton')), model.map((n) => [n.t, n.c]));
  });

flow('sidebar-ctrl-cmd-s', 'NAV-016, NAV-007 (Ctrl+Cmd+S folds the Desk\'s sidebar)',
  'Ctrl+Cmd+S folds the Desk\'s sidebar and brings it back',
  async (c) => {
    await c.key('s', ['ctrl', 'cmd']);
    await c.pump(500);
    const t = await c.tree();
    const gone = !sideRows(t).some((r) => r.label.startsWith('Desk,'));
    await c.key('s', ['ctrl', 'cmd']);
    await c.pump(500);
    const t2 = await c.tree();
    c.ok('folds', gone, sideRows(t).length);
    c.ok('comes_back', sideRows(t2).some((r) => r.label.startsWith('Desk,')), sideRows(t2).length);
  });

flow('activity-from-updates-back-link', 'NOTIFICATIONS.md (Activity\'s way back), 02a743e2',
  'Activity\'s own back link returns to the Desk, the Desk row lit',
  async (c) => {
    const t = await c.tree();
    const u = t.nodes.find((n) => n.s && n.c === 'DeskUpdatesButton');
    await c.press(u, { text: 'Activity', in: [90, 0, 300, 45] });
    const t2 = await c.tree();
    const back = t2.nodes.find((n) => n.s && /Back to the Desk|^Desk$/.test((n.l || '') + '') && n.vx > 270) || t2.one(/Back to the Desk/);
    if (!back) throw new CheckError('no way back on Activity');
    const r = await c.press(back, { re: '^Your calls' }, { timeout: 3000 });
    const t3 = await c.tree();
    c.ok('back_on_the_desk', r.ok && litRows(t3).length === 1 && litRows(t3)[0].startsWith('Desk,'), { ms: ms(r), lit: litRows(t3) });
  });

flow('panel-chat-label-named', 'A11Y (VoiceOver names each view); the chat panel',
  'a session\'s chat beside the Desk is named for VoiceOver with its session\'s title, never a raw "{title}"',
  async (c) => {
    await chatBox(c, 'reel-maker');
    const t = await c.tree();
    const chat = t.nodes.find((n) => n.s && n.c === 'DeskChatView');
    c.ok('named', !!chat && /: its chat$/.test(chat.l || '') && !/\{\w+\}/.test(chat.l || ''), chat && chat.l);
  });


flow('pick-picture-opens-large', 'DESK-019, NAVIGATION.md routes (a picture opens in the Desk, never the old window); ship-complete-surfaces',
  'a press on a pick\'s picture opens it large inside the Desk with a way back at its head; that way back returns to the Desk',
  async (c) => {
    const q = 'Flow: which logo reads best?';
    await pickArrives(c, 'moon-phases', q, ['Round', 'Square', 'Wide']);
    await c.home();
    await callDrawn(c, q);
    const picOf = (tt) => inCard(tt, cardOf(tt, qIn(tt, q))).find((n) => n.l === 'Look at Round up close');
    const t = need(await reveal(c, picOf), 'no picture on the new pick');
    const pic = need(t.nodes.find((n) => n.s && n.l === 'Look at Round up close'), 'its picture is not in sight');
    await c.press(pic, null);
    await c.pump(700);
    const t2 = await c.tree();
    c.ok('in_the_desk', onDesk(t2) && !oldBoard(t2).length && sideRows(t2).some((x) => x.label.startsWith('Desk,')), oldBoard(t2));
    const back = t2.nodes.find((n) => n.s && n.vx > 270 && /Back to the Desk|^‹/.test((n.t || '') + ' ' + (n.l || '')));
    c.ok('a_way_back', !!back, t2.texts().slice(0, 10));
    if (!back) return;
    const e = await c.press(back, { all: [{ text: 'Desk', in: [90, 0, 300, 45] }, { re: 'Back to the Desk', gone: true }] }, { timeout: 3000 });
    c.ok('back_to_the_desk', e.ok, ms(e));
  });

flow('trace-after-a-pick', '2026-12-04 ("After a card with videos/pictures and picking one, taping the Trace reopens the card instead of the actual trace/terminal"); NAVIGATION.md routes (Trace)',
  'a pick\'s picture opened large and picked there (Pick A, Send A): back on the Desk, the Trace bar opens the terminal, never the answered card again; Cmd+[ back to the Desk, then Shift+Cmd+E, the same; a pick left open by its Back to the Desk: the Trace bar still the terminal',
  async (c) => {
    const q = 'Flow: which banner reads best?';
    await pickArrives(c, 'moon-phases', q, ['Round', 'Square', 'Wide']);
    await c.home();
    await callDrawn(c, q);
    const picOf = (tt) => inCard(tt, cardOf(tt, qIn(tt, q))).find((n) => n.l === 'Look at Round up close');
    const t = need(await reveal(c, picOf), 'no picture on the new pick');
    await c.press(need(t.nodes.find((n) => n.s && n.l === 'Look at Round up close'), 'its picture is not in sight'), { text: 'Pick A' }, { timeout: 3000 });
    const pickA = (await c.tree()).nodes.find((n) => n.s && (n.t === 'Pick A' || n.l === 'Pick A'));
    if (!pickA) throw new CheckError('no Pick A in the large view');
    await c.press(pickA, { text: 'Send A' }, { timeout: 3000 });
    const send = (await c.tree()).nodes.find((n) => n.s && (n.t === 'Send A' || n.l === 'Send A'));
    if (!send) throw new CheckError('no Send A after Pick A');
    await c.press(send, null);
    c.ok('answered', !!(await answered(c, q)));
    const home = await c.wait({ text: 'Your calls' }, 3000);
    c.ok('back_on_the_desk', home.ok && !(await c.tree()).nodes.some((n) => n.s && n.c === 'PickerView'));
    // What the Trace frame shows: the board's terminal, never the pick viewer or its question.
    // (The Desk's own answered line for the call may say its question: only the viewer counts.)
    const theCard = (tt) => tt.nodes.filter((n) => n.s && (n.c === 'PickerView' || tt.ancestors(n).some((a) => a.c === 'PickerView'))).map((n) => `${n.c}:${n.t || n.l || ''}`);
    const bar = (await c.tree()).nodes.find((n) => n.s && /^Trace: /.test(n.l || ''));
    if (!bar) throw new CheckError('no Trace bar');
    await c.press(bar, null);
    await c.pump(800);
    const t2 = await c.tree();
    await c.shot('trace-after-a-pick');
    c.ok('trace_not_the_card', onDesk(t2) && theCard(t2).length === 0, theCard(t2).slice(0, 6));
    const k = await c.key('[', ['cmd'], { re: '^Your calls' }, 3000);
    const t3 = await c.tree();
    c.ok('cmd_bracket_back_to_the_desk_not_the_card', k.ok && theCard(t3).length === 0, { ms: ms(k), card: theCard(t3).slice(0, 6) });
    await c.key('e', ['cmd', 'shift']);
    await c.pump(800);
    const t4 = await c.tree();
    c.ok('shift_cmd_e_not_the_card', theCard(t4).length === 0, theCard(t4).slice(0, 6));
    // A pick left open by its "Back to the Desk" (not answered): Trace is still the terminal, never that viewer.
    const q2 = 'Flow: which badge reads best?';
    await pickArrives(c, 'moon-phases', q2, ['Round', 'Square', 'Wide']);
    await c.home();
    await callDrawn(c, q2);
    const picOf2 = (tt) => inCard(tt, cardOf(tt, qIn(tt, q2))).find((n) => n.l === 'Look at Round up close');
    const t5 = need(await reveal(c, picOf2), 'no picture on the second pick');
    await c.press(need(t5.nodes.find((n) => n.s && n.l === 'Look at Round up close'), 'its picture is not in sight'), { text: 'Pick A' }, { timeout: 3000 });
    const left = (await c.tree()).nodes.find((n) => n.s && n.vx > 270 && /Back to the Desk/.test((n.t || '') + ' ' + (n.l || '')));
    if (!left) throw new CheckError('no Back to the Desk on the large view');
    await c.press(left, { text: 'Your calls' }, { timeout: 3000 });
    const bar2 = (await c.tree()).nodes.find((n) => n.s && /^Trace: /.test(n.l || ''));
    if (!bar2) throw new CheckError('no Trace bar');
    await c.press(bar2, null);
    await c.pump(800);
    const t6 = await c.tree();
    c.ok('trace_not_a_pick_left_open', onDesk(t6) && theCard(t6).length === 0, theCard(t6).slice(0, 6));
  });

// A video's tile on a pick card: lit (more than one colour, more light than a black frame), drawn within VIDEO_TILE_MS
// of the card. No written source: "at once when the card is drawn" (the brief of 2026-12-04), set by this check.
export const VIDEO_TILE_MS = 1500;
const lumaOf = (hex) => { const m = /^#(..)(..)(..)$/.exec(hex || ''); return m ? (0.2126 * parseInt(m[1], 16) + 0.7152 * parseInt(m[2], 16) + 0.0722 * parseInt(m[3], 16)) / 255 : 0; };
flow('pick-video-tiles', '2026-12-04 ("One detail, a card with videos shows empty previews", firefret\'s pick of four clips); DESK-019',
  'a pick of four short videos (H.264, each black for its first 0.6 s, then colour): every tile on its card shows a still of its video (lit, never its grey ground or a black first frame) with the play mark, within 1.5 s of the card drawn; a press on one opens it large in the Desk and it plays (the elapsed time its controls draw goes on)',
  async (c) => {
    const q = 'Flow: which mark replaces the two white dots?';
    const labels = ['Now', 'Rectangle', 'Softer', 'Lit string'];
    const files = pickVideos(path.join(c.T, 'flow-videos'), labels);
    await asked(c, ['pick', q, ...labels.flatMap((l, i) => ['--variant', `${l}=${files[i]}`])], q, 'moon-phases');
    await c.home();
    await callDrawn(c, q);
    const t0 = Date.now();
    const tileOf = (tt, l) => inCard(tt, cardOf(tt, qIn(tt, q))).find((n) => n.l === `Look at ${l} up close`);
    need(await reveal(c, (tt) => tileOf(tt, labels[0])), 'no tile on the new pick');
    // Every tile in sight read until each is lit, or the budget and a second more are gone.
    let lit = [], ms = null, tiles = [];
    while (Date.now() - t0 < VIDEO_TILE_MS + 1000) {
      const t = await c.tree(true);
      tiles = labels.map((l) => tileOf(t, l));
      if (tiles.every((n) => n && n.s && n.vh >= n.h - 1)) {
        lit = [];
        for (const n of tiles) { const px = await c.sample(n); lit.push({ mean: px.mean, colours: px.colours, ok: px.colours >= 16 && lumaOf(px.mean) >= 0.15 }); }
        if (lit.every((x) => x.ok)) { ms = Date.now() - t0; break; }
      } else await reveal(c, (tt) => tileOf(tt, labels[labels.length - 1]));
      await c.pump(100);
    }
    await c.shot('pick-video-tiles');
    c.ok('every_tile_a_lit_still', lit.length === labels.length && lit.every((x) => x.ok), { lit, tiles: tiles.map((n) => n && n.l) });
    c.ok('within_1500ms', ms != null && ms <= VIDEO_TILE_MS, { ms });
    // The play mark: white in the middle of each tile (its triangle).
    const marks = [];
    for (const n of tiles.filter(Boolean)) { const px = await c.sample({ vx: n.vx + n.vw / 2 - 3, vy: n.vy + n.vh / 2 - 2, vw: 4, vh: 4 }); marks.push(lumaOf(px.mean)); }
    c.ok('play_mark_on_each', marks.length === labels.length && marks.every((y) => y >= 0.8), marks);
    // A press on one: it opens large in the Desk and plays.
    const t1 = await c.tree(true);
    const one = need(tileOf(t1, labels[1]), 'the second tile is not drawn');
    await c.press(one, null);
    let player = null;
    for (let i = 0; i < 30 && !player; i++) {
      await c.pump(100);
      const t2 = await c.tree();
      player = t2.nodes.filter((n) => n.s && ['AVPlayerView', 'PickPlayer', 'WKWebView'].includes(n.c) && n.vw >= 300 && n.vh >= 200).sort((a, b) => b.vw * b.vh - a.vw * a.vh)[0] || null;
    }
    const t3 = await c.tree();
    c.ok('opens_large_in_the_desk', !!player && onDesk(t3) && !oldBoard(t3).length, player ? `${player.c} ${Math.round(player.vw)}x${Math.round(player.vh)}` : 'no player in sight');
    if (!player) return;
    // Playing: its controls (the pointer over it, moved a little each time, as his hand) read every 0.3 s for 3 s:
    // the elapsed time they draw goes on. (Its picture is no proof here: a window off every screen gets the video's
    // layer in the window server's picture only now and then.)
    const said = [];
    for (let i = 0; i < 10; i++) {
      await c.call({ op: 'move', x: player.vx + player.vw / 2 + (i % 2) * 8, y: player.vy + player.vh - 30 });
      await c.pump(300);
      const tt = await c.tree();
      const el = tt.nodes.find((n) => n.s && n.l === 'elapsed time' && /^\d+:\d\d/.test(n.t || ''));
      said.push(el ? el.t : null);
    }
    await c.shot('pick-video-large');
    c.ok('it_plays', new Set(said.filter(Boolean)).size >= 2, said);
    const back = (await c.tree()).nodes.find((n) => n.s && n.vx > 270 && /Back to the Desk/.test((n.t || '') + ' ' + (n.l || '')));
    if (back) await c.press(back, { text: 'Your calls' }, { timeout: 3000 });
  });

flow('activity-show-opens-it', 'NOTIFICATIONS.md (an Updates line\'s Show), 4f26bcd4',
  'Activity\'s Show on a line opens what it says on the Desk (the Desk row lit), never a page of the old board',
  async (c) => {
    const t = await c.tree();
    const u = t.nodes.find((n) => n.s && n.c === 'DeskUpdatesButton');
    await c.press(u, { text: 'Activity', in: [90, 0, 300, 45] });
    // Every line shown: its filter set to All (the page keeps the filter an earlier visit chose, the route audit's
    // Undoable among them), then a Show waited for, 4 s at most.
    const all = (await c.tree()).nodes.find((n) => n.s && n.c === 'RButton' && /^All\s+\d+$/.test(n.l || n.t || ''));
    if (all) await c.press(all, null);
    const hasShow = (tt) => tt.nodes.find((n) => n.s && (n.t === 'Show' || n.l === 'Show'));
    await pollTree(c, (tt) => !!hasShow(tt), 4000);
    const t2 = await c.tree();
    const show = hasShow(t2);
    if (!show) throw new CheckError('no Show on Activity');
    await c.press(show, null);
    await c.pump(700);
    const t3 = await c.tree();
    c.ok('on_the_desk', onDesk(t3) && !oldBoard(t3).length, oldBoard(t3));
    c.ok('desk_row_lit', litRows(t3).length === 1 && /^(Desk,|[a-z-]+, )/.test(litRows(t3)[0]) && !litRows(t3)[0].startsWith('Pages'), litRows(t3));
  });

flow('project-session-chat-link', 'NAV-014 (a project page\'s Sessions: Chat opens its chat beside the page)',
  'a press on a session\'s Chat on its project page opens its chat beside the page on the Chat tab, within 150 ms',
  async (c) => {
    await pressRow(c, 'reel-maker,', { text: 'reel-maker', in: [90, 0, 300, 45] });
    await c.pump(500);
    const t = await c.tree();
    const chat = t.nodes.filter((n) => n.s && n.c === 'DeskPress' && n.l === 'Chat' && n.vx > 270 && n.vx < 1300).sort((a, b) => a.vy - b.vy)[0];
    if (!chat) throw new CheckError('no Chat link on its session row');
    const r = await c.press(chat, { re: ': its chat$' }, { timeout: 3000 });
    const t2 = await c.tree();
    c.time('project page Chat to its chat', r.ok ? r.ms : null);
    c.ok('its_chat_beside', r.ok && !!panelOf(t2) && wordsIn(t2, panelOf(t2)).includes('reel-maker'), ms(r));
    c.ok('page_stays', title(t2) === 'reel-maker', title(t2));
    c.ok('within_150ms', r.ok && ms(r) <= PANEL_MS, ms(r));
  }, { timing: true });

flow('project-open-in-terminal-in-desk', 'NAVIGATION.md routes ("Open in terminal" opens that tab in the main area, the Desk\'s sidebar staying)',
  'Open in terminal on a project page opens its terminal inside the Desk with "‹" back at its head; Cmd+[ goes back to the page',
  async (c) => {
    await pressRow(c, 'reel-maker,', { text: 'reel-maker', in: [90, 0, 300, 45] });
    await c.pump(500);
    const t = await c.tree();
    const ot = t.nodes.find((n) => n.s && n.c === 'DeskPress' && n.l === 'Open in terminal' && n.vy < 200);
    if (!ot) throw new CheckError('no Open in terminal on the page head');
    await c.press(ot, null);
    await c.pump(900);
    const t2 = await c.tree();
    c.ok('desk_sidebar_stays', sideRows(t2).some((x) => x.label.startsWith('Desk,')) && !t2.nodes.some((n) => n.s && n.c === 'SidebarView'), oldBoard(t2));
    c.ok('a_way_back', t2.nodes.some((n) => n.s && /^‹/.test(n.t || '')), t2.texts().slice(0, 8));
    const k = await c.key('[', ['cmd'], { text: 'reel-maker', in: [90, 0, 300, 45] }, 2000);
    const t3 = await c.tree();
    c.ok('cmd_bracket_back_to_the_page', k.ok && !!t3.one('~/Projects/reel-maker'), { page: title(t3), taken: k.equivalent, byCheckAsKeyWindow: k.menuByCheck || null });
  });

flow('open-brief-in-desk', 'NAVIGATION.md routes (the brief opens in the main area with a way back), NAV-015; the 0.1.129 gate (the brief\'s scroll view gave the I-beam over the whole main column and the panel)',
  'Open the brief on a project page opens the brief inside the Desk with a way back to the page; back on the page, the brief left behind lays no I-beam over its buttons',
  async (c) => {
    await pressRow(c, 'reel-maker,', { text: 'reel-maker', in: [90, 0, 300, 45] });
    await c.pump(500);
    const t = await c.tree();
    const ob = t.one('Open the brief');
    if (!ob) throw new CheckError('no Open the brief');
    await c.press(ob, null);
    await c.pump(800);
    const t2 = await c.tree();
    c.ok('in_the_desk', onDesk(t2) && !oldBoard(t2).length && sideRows(t2).some((x) => x.label.startsWith('Desk,')), oldBoard(t2));
    c.ok('a_way_back', t2.nodes.some((n) => n.s && /^‹/.test(n.t || '')), t2.texts().slice(0, 8));
    const k = await c.key('[', ['cmd']);
    await c.pump(500);
    const t3 = await c.tree();
    c.ok('back_to_the_page', !!t3.one('~/Projects/reel-maker'), { page: title(t3), taken: k.equivalent, byCheckAsKeyWindow: k.menuByCheck || null });
    // The brief left behind lays no I-beam over what is drawn over it (2026-12-03, the 0.1.129 gate: the brief's
    // scroll view, under the Desk, gave the I-beam over the whole main column and the panel, every Copy included).
    await noIbeamLeft(c, t3.one('Open the brief'), 'no_ibeam_left_by_the_brief');
  });

/** No I-beam left where there is no text (FlowDriver.m `cursor`): at a button's middle its hand alone, rects and what
 * AppKit sets; and over the main column and the panel (every 90 by 80 points), AppKit sets the I-beam only where the
 * view under the pointer is text. */
async function noIbeamLeft(c, node, name) {
  if (!node) { c.ok(name, false, 'no button to read the cursor on'); return; }
  const cur = await c.call({ op: 'cursor', x: mid(node).x, y: mid(node).y });
  const kinds = (cur.rects || []).map((r) => r.cursor);
  c.ok(`${name}_on_a_button`, cur.ok && kinds.includes('hand') && !kinds.includes('ibeam') && cur.appkit === 'hand', cur);
  const t = await c.tree();
  const right = Math.max(...t.nodes.filter((n) => n.s).map((n) => n.x + n.w)), bottom = Math.max(...t.nodes.filter((n) => n.s).map((n) => n.y + n.h));
  const off = [];
  for (let x = SIDE_W + 30; x < right - 10; x += 90) {
    for (let y = 70; y < bottom - 10; y += 80) {
      const r = await c.call({ op: 'cursor', x, y });
      if (r.appkit === 'ibeam' && !/Text|Field|Editor/.test(r.hit || '')) off.push({ x, y, hit: r.hit, rects: (r.rects || []).map((q) => `${q.view}:${q.cursor}`) });
    }
  }
  c.ok(`${name}_off_text`, off.length === 0, { ibeamOffText: off.slice(0, 6), n: off.length });
}

flow('ideas-item-opens-in-desk', 'NAVIGATION.md pages (an item opens in the main area; back goes to its page), 9ac633c2',
  'an idea on the Ideas page opens inside the Desk, the Ideas row lit, and Esc goes back to Ideas',
  async (c) => {
    await pressRow(c, 'Ideas', { text: 'Ideas', in: [90, 0, 300, 45] });
    await c.pump(500);
    const t = await c.tree();
    const idea = t.one(/A tide pool you look after/);
    if (!idea) throw new CheckError('no idea drawn on Ideas');
    await c.press(idea, null);
    await c.pump(700);
    const t2 = await c.tree();
    c.ok('in_the_desk', onDesk(t2) && !oldBoard(t2).length, oldBoard(t2));
    c.ok('ideas_lit', litRows(t2).length === 1 && litRows(t2)[0].startsWith('Ideas'), litRows(t2));
    await c.key('Escape');
    await c.pump(500);
    const t3 = await c.tree();
    c.ok('esc_back_to_ideas', title(t3) === 'Ideas', title(t3));
  });

// ============ Ideas, drawn by the Desk (NAVIGATION.md step 4, the navigation picture A's A-ideas-mac.png)
flow('ideas-desk-page', 'NAVIGATION.md step 4 (Ideas tied to Talk), the navigation picture A; ship-complete-surfaces',
  'the sidebar\'s Ideas opens the Desk\'s own Ideas within 150 ms (never a page file or the old board): its head with Brainstorm from a seed and New idea, Your ideas with the tide pool idea, its Idea, Talk, Work strip, Talk it through and Make it work; Esc brings the Desk back',
  async (c) => {
    const r = await pressRow(c, 'Ideas', { text: 'Your ideas' });
    await c.pump(300);
    const t = await c.tree();
    c.ok('opened_within_150ms', r.ok && ms(r) != null && ms(r) <= PANEL_MS, ms(r));
    c.ok('on_the_desk', onDesk(t) && !oldBoard(t).length && !t.nodes.some((n) => n.s && n.c === 'FilePage'), oldBoard(t));
    c.ok('ideas_lit_and_named', litRows(t).length === 1 && litRows(t)[0].startsWith('Ideas') && title(t) === 'Ideas', [litRows(t), title(t)]);
    const words = t.nodes.filter((n) => n.s).map((n) => n.t || n.l).filter(Boolean);
    c.ok('head_and_sections', ['Brainstorm from a seed', '+  New idea', 'Your ideas'].every((w) => words.includes(w)), words.slice(0, 30));
    const card = t.one(/A tide pool you look after/);
    c.ok('the_idea_with_its_strip_and_buttons', !!card && ['Idea', 'Talk', 'Work', 'Talk it through', 'Make it work'].every((w) => words.includes(w)), words.filter((w) => /Talk|Work|Idea/.test(w)));
    const e = await c.key('Escape', [], { re: '^Your calls' }, 3000);
    c.ok('esc_back_to_the_desk', e.ok);
  });
flow('ideas-talk-it-through', 'NAVIGATION.md step 4 (Your ideas: Talk it through), the navigation picture A',
  'on the Desk\'s Ideas, the tide pool idea\'s Talk it through opens Talk with the idea in its box for him to finish and send; Esc brings the Desk back',
  async (c) => {
    await pressRow(c, 'Ideas', { text: 'Your ideas' });
    await c.pump(300);
    const t = await bringIntoSight(c, /A tide pool you look after/);
    if (!t) throw new CheckError('the tide pool idea is not drawn on Ideas');
    const idea = t.one(/A tide pool you look after/);
    const btn = t.nodes.filter((n) => n.s && n.c === 'RButton' && (n.t || n.l) === 'Talk it through' && n.vy > idea.vy && n.vy < idea.vy + 260).sort((a, b) => a.vy - b.vy)[0];
    if (!btn) throw new CheckError('no Talk it through under the idea');
    const r = await c.press(btn, { re: "^Let's talk this idea through: A tide pool you look after" }, { timeout: 4000 });
    const t2 = await c.tree();
    c.ok('talk_with_the_idea_in_its_box', r.ok && title(t2) === 'Talk' && litRows(t2).some((l) => l.startsWith('Talk')), [title(t2), litRows(t2)]);
    c.ok('on_the_desk', onDesk(t2) && !oldBoard(t2).length, oldBoard(t2));
    await c.key('Escape');
    await c.key('Escape');
    const e = await c.wait({ re: '^Your calls' }, 3000);
    c.ok('esc_back_to_the_desk', e.ok);
  });

// ============ Rules with the decisions, drawn by the Desk (NAVIGATION.md step 5, the navigation picture A's A-rules-mac.png)
const hubPost = (c, p, body) => fetch(`${c.B.hub.url}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) }).then((r) => r.json().catch(() => ({})));
flow('rules-desk-page', 'NAVIGATION.md step 5 (Rules with the decisions), the navigation picture A; ship-complete-surfaces',
  'the sidebar\'s Rules opens the Desk\'s own Rules within 150 ms (never a page file or the old board): its head with Search, the project menu and Add a rule, the tabs All, Rules, Decisions, Suggested, Replaced; a tab press shows its rows; Esc brings the Desk back',
  async (c) => {
    const r = await pressRow(c, 'Rules', { re: '^Decisions' });
    await c.pump(300);
    const t = await c.tree();
    c.ok('opened_within_150ms', r.ok && ms(r) != null && ms(r) <= PANEL_MS, ms(r));
    c.ok('on_the_desk', onDesk(t) && !oldBoard(t).length && !t.nodes.some((n) => n.s && (n.c === 'FilePage' || n.c === 'DecisionsPage')), oldBoard(t));
    c.ok('rules_lit_and_named', litRows(t).length === 1 && litRows(t)[0].startsWith('Rules') && title(t) === 'Rules', [litRows(t), title(t)]);
    const words = t.nodes.filter((n) => n.s).map((n) => n.t || n.l).filter(Boolean);
    c.ok('head_and_tabs', ['Search', '+  Add a rule'].every((w) => words.includes(w)) && ['All', 'Rules', 'Decisions', 'Suggested', 'Replaced'].every((x) => words.some((w) => w.startsWith(x + ' ') || w === x)), words.slice(0, 40));
    const tab = t.nodes.find((n) => n.s && n.c === 'RButton' && /^Decisions/.test(n.t || n.l || ''));
    if (!tab) throw new CheckError('no Decisions tab');
    const p2 = await c.press(tab, null);
    await c.pump(400);
    const t2 = await c.tree();
    c.ok('decisions_tab', p2.ok !== false && !t2.nodes.some((n) => n.s && n.t === 'Rule'), t2.nodes.filter((n) => n.s && ['Rule', 'Decision', 'Suggested'].includes(n.t)).map((n) => n.t));
    const e = await c.key('Escape', [], { re: '^Your calls' }, 3000);
    c.ok('esc_back_to_the_desk', e.ok);
  });
flow('rules-undo-a-decision', 'NAVIGATION.md step 5 (Undo in place through the decisions ledger); DEC-004',
  'a decision added for garden-planner: on the Desk\'s Rules, its Undo takes it back at once (the ledger no longer has it), crossed out in its place with Bring it back; Bring it back writes it again',
  async (c) => {
    const quote = 'Flow: the seedlings go out after the last frost.';
    await hubPost(c, '/api/decisions/add', { quote, project: 'garden-planner' });
    await pressRow(c, 'Rules', { re: '^Decisions' });
    await c.pump(600);
    const t = await bringIntoSight(c, `\u201C${quote}\u201D`);
    if (!t) throw new CheckError('the decision is not drawn on Rules');
    const q = t.one(`\u201C${quote}\u201D`);
    const undo = t.nodes.filter((n) => n.s && n.c === 'RButton' && (n.t || n.l) === 'Undo' && Math.abs(n.vy - q.vy) < 40)[0];
    if (!undo) throw new CheckError('no Undo beside the decision');
    await c.press(undo, { text: 'Bring it back' }, { timeout: 5000 });
    const led = async () => ((await (await fetch(`${c.B.hub.url}/api/decisions?all=1`)).json()).decisions || []);
    let gone = false;
    for (let i = 0; i < 30 && !gone; i++) { gone = !(await led()).some((d) => d.quote === quote); if (!gone) await c.pump(100); }
    const t2 = await c.tree();
    c.ok('taken_back_in_the_ledger', gone);
    c.ok('crossed_out_in_place_with_bring_it_back', !!t2.one('Taken back. Agents stop reading it.') && !!t2.one('Bring it back'));
    const bb = t2.nodes.find((n) => n.s && n.c === 'RButton' && (n.t || n.l) === 'Bring it back');
    await c.press(bb, null);
    let back = false;
    for (let i = 0; i < 30 && !back; i++) { back = (await led()).some((d) => d.quote === quote); if (!back) await c.pump(100); }
    c.ok('brought_back', back);
  });

// ============ the route audit
const DANGER = /^(Pick [A-Z]|Allow|Deny|Approve|Refuse|Accept|Reopen|Roll back|Send|Stop|Close session|End talk|Hand off|Clear|Delete|Remove|Quit|Proven by me|Not right|Drop this check|Not a real failure|Send back|Start|Steer|Answer|Once|Until stopped|Keep|Drop|Yes|No|Try again|Give it a done-when|Set these checks|New work|Workers on|Settings)/;
async function auditSurface(c, name, open) {
  const out = [];
  await c.home();
  await open();
  await c.pump(500);
  const t0 = await c.tree();
  // The lit row by its name (its count changes as calls come and go).
  const litName = (t) => litRows(t).map((l) => l.split(',')[0]).join('|');
  const before = { title: title(t0), lit: litName(t0) };
  const controls = t0.nodes.filter((n) => n.s && (n.c === 'DeskPress' || n.c === 'RButton' || n.c === 'DeskUpdatesButton') && (n.l || n.t) && !DANGER.test(n.l || n.t || '') && n.vw > 6 && n.vh > 6)
    .map((n) => ({ label: n.l || n.t, at: mid(n) }))
    // One of each (a project row's twin in another group, a card's repeated links), in the order drawn.
    .filter((k, i, a) => a.findIndex((x) => x.label === k.label) === i);
  for (const k of controls) {
    await c.home();
    await open();
    await c.pump(250);
    const ta = await c.tree();
    const n = ta.nodes.find((x) => x.s && (x.l || x.t) === k.label && Math.abs(mid(x).y - k.at.y) < 60);
    if (!n) continue;
    await c.call({ op: 'menu', clear: true });
    await c.press(n, null);
    await c.pump(500);
    const tb = await c.tree();
    const menu = await c.call({ op: 'menu' });
    const res = { surface: name, control: k.label, desk: onDesk(tb), old: oldBoard(tb), lit: litRows(tb), title: title(tb), menu: (menu.items || []).map((i) => i.title),
      // A way back is owed for what a control in the page opens (a panel, a framed page), not for the sidebar's and top
      // bar's own places, and not when nothing changed.
      owesBack: !/^‹|Back to /.test(k.label) && k.at.x > SIDE_W + 20 && k.at.y > 70 && (title(tb) !== before.title || litName(tb) !== before.lit || !!panelOf(tb) !== !!panelOf(t0)) };
    // Back: Esc (Cmd+W when Esc leaves it), to where it came from.
    await c.key('Escape');
    await c.pump(300);
    let tc = await c.tree();
    let back = title(tc) === before.title && litName(tc) === before.lit;
    if (!back) { await c.key('w', ['cmd']); await c.pump(300); tc = await c.tree(); back = title(tc) === before.title && litName(tc) === before.lit; }
    res.back = back;
    res.backTo = { title: title(tc), lit: litRows(tc) };
    out.push(res);
  }
  return out;
}
flow('route-audit', 'ship-complete-surfaces, desk-works-without-terminal; NAVIGATION.md "Routes from the Desk"',
  'every control on the Desk, a project page, Activity and Talk pressed once: it lands on a native Desk surface (the Desk drawn, never the old board), one sidebar row lit at most, and Esc (or Cmd+W) goes back where he came from',
  async (c) => {
    const all = [];
    all.push(...await auditSurface(c, 'Desk', async () => {}));
    all.push(...await auditSurface(c, 'project page', async () => { await pressRow(c, 'garden-planner,', { text: 'garden-planner', in: [90, 0, 300, 45] }); }));
    all.push(...await auditSurface(c, 'Activity', async () => { const t = await c.tree(); const u = t.nodes.find((n) => n.s && n.c === 'DeskUpdatesButton'); if (u) await c.press(u, { text: 'Activity' }); }));
    all.push(...await auditSurface(c, 'Talk', async () => { await pressRow(c, 'Talk', { text: 'Talk', in: [90, 0, 300, 45] }); }));
    fs.writeFileSync(path.join(c.OUT, 'route-audit.json'), JSON.stringify(all, null, 1));
    const off = all.filter((r) => !r.desk || r.old.length);
    const lit = all.filter((r) => r.lit.length > 1);
    const pagesLit = all.filter((r) => r.lit.some((l) => l.startsWith('Pages')) && !/^Pages/.test(r.control));
    const noBack = all.filter((r) => r.owesBack && !r.back && !r.menu.length);
    c.ok('controls_pressed', all.length >= 30, all.length);
    c.ok('stays_on_the_desk', off.length === 0, off.map((r) => `${r.surface}: ${r.control} -> ${r.old.join(',') || 'no Desk'}`));
    c.ok('one_row_lit', lit.length === 0, lit.map((r) => `${r.surface}: ${r.control} -> ${r.lit.join(' + ')}`));
    c.ok('pages_lit_only_for_pages', pagesLit.length === 0, pagesLit.map((r) => `${r.surface}: ${r.control} -> ${r.title}`));
    c.ok('esc_or_cmd_w_goes_back', noBack.length === 0, noBack.map((r) => `${r.surface}: ${r.control} -> ${r.title} (${r.lit.join('|')}), back at ${r.backTo.title}`));
  }, { limit: 900000 });

// ============ a reply's Markdown table (appended with the app's fix; BriefDoc.swift table, desk-view.js md)
flow('reply-table-drawn', '2026-12-03 (reel-maker\'s chat drew a Markdown table as raw pipes); DESK-035 (a reply as Markdown)',
  'a reply with a Markdown table: drawn as a table, its cells in rows and columns, no raw pipe or rule line, an escaped pipe kept in its cell',
  async (c) => {
    await chatBox(c, 'reel-maker');
    await c.type('Show me the clips table');
    await c.key('Return', [], { text: 'Show me the clips table' }, 3000);
    const r = await c.wait({ has: 'Three clips, 52 s in all.' }, 20000);
    await c.pump(600);
    const t = await c.tree();
    const chat = t.nodes.find((n) => n.s && n.c === 'DeskChatView');
    // The reply's text: the smallest drawn view in the chat holding both a cell and the words after the table.
    const doc = t.nodes.filter((n) => n.s && chat && n.vx >= chat.vx && /Harbour at dawn/.test(n.t || '') && /Three clips/.test(n.t || '')).sort((a, b) => a.vh - b.vh)[0];
    c.ok('reply_drawn', r.ok, 'no reply');
    if (!doc) { c.ok('table_drawn', false, 'no reply holding the table'); return; }
    const words = doc.t;
    c.ok('no_raw_pipes', !/\|\s*(Clip|Opening shot|Harbour|Closing)|:?-{3}:?\s*\|/.test(words), words.slice(0, 240));
    c.ok('its_cells', ['Clip', 'Length', 'Music', 'Opening shot', '0:12', 'fade-in', 'Harbour at dawn', '0:31', 'Strings | piano', 'Closing titles'].every((w) => words.includes(w)), words.slice(0, 300));
    // In rows: a head and three rows, each one line, between the two lines of words: about six lines high, where a
    // cell a line (no table) is fourteen, and the raw pipes wrap to more than eight.
    const line = 13 * 1.6;
    c.ok('cells_in_rows', doc.vh <= line * 10, { height: Math.round(doc.vh), lines: Math.round(doc.vh / line) });
  });

// ============ a large file pasted into a chat's box (appended with the fix; hub/server/index.mjs inboxUpload, Attach.swift)
/** A file of `n` bytes of its own (each MiB differs), written a MiB at a time; its SHA-256. */
async function bigFile(f, n) {
  const { createHash, randomBytes } = await import('node:crypto');
  const h = createHash('sha256');
  const fd = fs.openSync(f, 'w');
  const block = randomBytes(1 << 20);
  for (let at = 0; at < n; at += 1 << 20) {
    const b = Buffer.from(block.subarray(0, Math.min(1 << 20, n - at)));
    b.writeUInt32BE(at >>> 0, 0);
    h.update(b);
    fs.writeSync(fd, b);
  }
  fs.closeSync(fd);
  return h.digest('hex');
}
async function shaOf(f) {
  const { createHash } = await import('node:crypto');
  const h = createHash('sha256');
  for await (const b of fs.createReadStream(f, { highWaterMark: 4 << 20 })) h.update(b);
  return h.digest('hex');
}
flow('chat-paste-large-file', '2026-12-03 ("I tried to paste a video file and got this error": "Could not save ...: The network connection was lost."); the attach picture A',
  'a 300 MB file copied (as Finder copies it) and pasted with Cmd+V in a session\'s chat box: its tile over the words at once, how much is sent while it goes, and the file in the project\'s .inbox whole (same size and SHA-256), its tile kept in the box, no red band',
  async (c) => {
    const N = 300 * 1024 * 1024;
    const name = 'flow-walkthrough.mp4';
    const src = path.join(c.T, name);
    const want = await bigFile(src, N);
    const st = await c.B.hub.state();
    const folder = ((st.projects || []).find((p) => p.id === 'reel-maker') || {}).folder;
    if (!folder) throw new CheckError('reel-maker has no folder on the board');
    const inbox = path.join(folder, '.inbox');
    const at = path.join(inbox, name);
    fs.rmSync(at, { force: true });
    try {
      await chatBox(c, 'reel-maker');
      // Copied as Finder copies a file: its URL on the app's pasteboard (the check's own, never his clipboard).
      const pb = await c.call({ op: 'pasteboard', files: [src] });
      if (!pb.ok || !pb.own) throw new CheckError(`the file could not be put on the check's pasteboard: ${JSON.stringify(pb)}`);
      const t0 = Date.now();
      const r = await c.key('v', ['cmd'], { text: name }, 5000);
      c.ok('tile_at_once', r.ok && ms(r) != null && ms(r) <= PRESS_MS, { ms: ms(r), key: { keyWindow: r.keyWindow, equivalent: r.equivalent, menuByCheck: r.menuByCheck, error: r.error } });
      c.time('tile', ms(r));
      // How much is sent, as it goes (over the loopback 300 MB may go in a second or two: read as soon as it is drawn).
      let progress = null;
      for (let i = 0; i < 40 && !progress && !fs.existsSync(at); i++) {
        const t = await c.tree();
        const n = t.nodes.find((x) => x.s && /^\d{1,3}% of \d/.test(x.t || ''));
        if (n) { progress = n.t; await c.shot('chat-paste-large-file-going'); }
        else await c.pump(30);
      }
      // Whole at its name: the hub puts it there only once it has every byte.
      let whole = false;
      for (let i = 0; i < 600 && !whole; i++) {
        whole = fs.existsSync(at) && fs.statSync(at).size === N;
        if (!whole) await c.pump(100);
      }
      const took = Date.now() - t0;
      c.time('whole_in_inbox', whole ? took : null);
      c.ok('whole_in_inbox', whole, { size: fs.existsSync(at) ? fs.statSync(at).size : null, ms: took });
      c.ok('same_sha256', whole && (await shaOf(at)) === want, 'its bytes differ');
      c.ok('no_hidden_part_left', fs.existsSync(inbox) && !fs.readdirSync(inbox).some((x) => x.endsWith('.part')), fs.existsSync(inbox) ? fs.readdirSync(inbox) : 'no .inbox');
      // Its tile stays in the box, whole (its name and size, its remove mark), and nothing says it failed.
      const saved = await c.wait({ all: [{ text: name }, { re: '^\\d+([.,]\\d)?\\s?MB$' }, { text: `Remove ${name}` }] }, 5000);
      await c.pump(300);
      const t = await c.tree();
      await c.shot('chat-paste-large-file');
      const band = t.nodes.find((x) => x.s && /^Could not save/.test(x.t || ''));
      c.ok('tile_in_box_after', saved.ok, { saved, drawn: t.nodes.filter((x) => /walkthrough|MB/.test(`${x.t || ''} ${x.l || ''}`)).map((x) => ({ c: x.c, t: x.t, l: x.l, s: x.s, h: x.h })) });
      c.ok('no_red_band', !band, band && band.t);
      c.ok('progress_said_while_it_went', !!progress, 'never drawn ("N% of 315 MB")');
      console.log(`chat-paste-large-file: 300 MB pasted, whole in .inbox in ${took} ms${progress ? `, drawn going: "${progress}"` : ''}`);
      // Off the box again, as he takes it off (its remove mark): the next flow starts with an empty box.
      const x = t.nodes.find((n) => n.s && n.l === `Remove ${name}`);
      if (x) await c.press(x, { text: `Remove ${name}`, gone: true }, { timeout: 3000 });
    } finally {
      fs.rmSync(src, { force: true });
      fs.rmSync(at, { force: true });
    }
  }, { limit: 240000 });

// ============ copy on code (appended with the fix; CodeCopy.swift, BriefDoc.swift's code runs)
// The console's copy with a mouse (the 0.3.0 board, public/app.js lvBlock and lvChip, app.css .lv .cp and .lv .cph):
// a code block's Copy at its end (its word on hover), a Copy floating past code in a sentence while the pointer is on
// it, Copied with its check in green for 1.5 s; words selected copy with Cmd+C as anywhere. Read back from the app's
// pasteboard, the check's own (FlowDriver.m), never his clipboard.
const COPY_SRC = '2026-12-03 ("Copy also doesnt work on Desktop like it worked on the old version"); the 0.3.0 console (public/app.js lvBlock, lvChip)';
/** What the app's pasteboard holds: its words and how many times it changed. */
async function board(c) {
  const r = await c.call({ op: 'pasteboard', read: true });
  if (!r.ok || !r.own) throw new CheckError(`the app's pasteboard is not the check's own: ${JSON.stringify(r)}`);
  return r;
}
/** The deploy command's reply (desk-fixture.mjs DESK_REACT_TO): the words that ask it, words of the reply alone. */
const DEPLOY = { ask: 'Show me the deploy command', re: /rolls it back/ };
/** The text views of a reply's copies in the window (the deploy command's by default), drawn or scrolled out of sight. */
const deployReplies = async (c, R = DEPLOY) => (await c.tree(true)).nodes.filter((n) => n.c === 'LinkText' && R.re.test(n.t || ''));
/** The deploy command asked in reel-maker's chat (its box has the keyboard): the text view of its own reply as soon as
 * it is drawn, its turn maybe still ending. Earlier flows leave the same reply in this chat: waiting for its words
 * found theirs at once, and the flow went on while its own came (2026-12-03, copy-selected-words failed 6 runs in 12). */
async function askDeploy(c, R = DEPLOY) {
  const had = (await deployReplies(c, R)).length;
  await c.type(R.ask);
  await c.key('Return', [], { text: R.ask }, 3000);
  for (let i = 0; i < 400; i++) {
    const now = await deployReplies(c, R);
    if (now.length > had) return now.sort((a, b) => b.y - a.y)[0];
    await c.pump(50);
  }
  throw new CheckError(`the reply to "${R.ask}" never showed`);
}
/** Its turn's live row ("Thinking about ...") still drawn in the chat. */
async function turnShown(c, R = DEPLOY) {
  const t = await c.tree();
  const chat = t.nodes.find((n) => n.s && n.c === 'DeskChatView');
  return !!chat && t.nodes.some((n) => n.s && n.vy >= chat.vy && n.vy < chat.vy + chat.vh && (n.l || n.t || '').startsWith(`Thinking about "${R.ask}"`));
}
/** Its turn ended in the chat (the live row gone, the panel built again for Back to you), the reply read once it stays
 * put: its turn's rows come and go after the reply lands, moving it (a press read before that landed 33 points off). */
async function deploySettled(c, R = DEPLOY) {
  for (let i = 0; i < 300 && await turnShown(c, R); i++) await c.pump(50);
  if (await turnShown(c, R)) throw new CheckError(`the turn of "${R.ask}" never ended in its chat`);
  let t = null, doc = null, last = null;
  for (let i = 0; i < 20; i++) {
    await c.pump(300);
    t = await c.tree();
    doc = t.nodes.filter((n) => n.s && n.c === 'LinkText' && R.re.test(n.t || '')).sort((a, b) => b.vy - a.vy)[0];
    const at = doc && `${doc.y},${doc.vy},${doc.vh}`;
    if (at && at === last) break;
    last = at;
  }
  if (!doc) throw new CheckError('no text view holding the reply');
  return { t, doc };
}
/** reel-maker's chat with the reply that has the deploy command (desk-fixture.mjs DESK_REACT_TO), its text view. */
async function deployReply(c) {
  await chatBox(c, 'reel-maker');
  await askDeploy(c);
  return deploySettled(c);
}
const copyNodes = (t, re) => t.nodes.filter((n) => n.s && n.c === 'CodeCopyButton' && re.test(n.l || ''));
const greenness = (s) => { const m = /^#(..)(..)(..)$/.exec(s.mean || ''); return m ? parseInt(m[2], 16) - (parseInt(m[1], 16) + parseInt(m[3], 16)) / 2 : 0; };
/** A Copy pressed: Copied drawn on it (its name, its pixels greener), the pasteboard read back, Copy again after 1.5 s. */
async function pressCopy(c, node, want, name, o = {}) {
  const before = await c.sample(node);
  const changes0 = (await board(c)).changes;
  // Its name says what it copies ("Copy <the code's first 80 characters>").
  const shown = (node.l || '').replace(/^Copy /, '');
  const esc = shown.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 40);
  // The pointer onto it, then the press, as his hand goes.
  await c.call({ op: 'move', x: mid(node).x, y: mid(node).y });
  // The pointing hand on it, never the I-beam of the code under it (2026-12-03: "The copy icon shows the text cursor
  // instead of the button cursor on hover"): what the view under the pointer sets on a cursor update, and the cursor
  // rects there (the hand alone).
  // rects there (the hand alone), and the cursor AppKit itself sets there (the hand).
  const cur = await c.call({ op: 'cursor', x: mid(node).x, y: mid(node).y });
  const kinds = (cur.rects || []).map((r) => r.cursor);
  c.ok(`${name}_hand_on_hover`, cur.ok && (cur.update === 'hand' || (cur.update == null && kinds.length > 0)) && kinds.includes('hand') && !kinds.includes('ibeam') && cur.appkit === 'hand', cur);
  const r = await c.press(node, { re: `^Copied ${esc}` }, { timeout: 3000 });
  c.time(`${name}_copied_drawn_ms`, r.ms);
  c.ok(`${name}_says_copied`, r.ok, r);
  const t = await c.tree();
  const done = copyNodes(t, new RegExp(`^Copied ${esc}`))[0];
  const after = done ? await c.sample(done) : null;
  c.ok(`${name}_check_drawn_green`, !!after && greenness(after) > greenness(before) + 2, { before: before.mean, after: after && after.mean });
  if (done && o.done) await o.done(done);
  await c.shot(`copy-${name}`);
  const pb = await board(c);
  const right = typeof want === 'function' ? want(pb.text || '') : pb.text === want;
  c.ok(`${name}_pasteboard_has_exactly_it`, right && pb.changes > changes0, { read: pb.text, want: typeof want === 'function' ? String(want) : want });
  console.error(`flowcheck: ${name}: the pasteboard read ${JSON.stringify(pb.text)}`);
  const back = await c.wait({ re: `^Copy ${esc}` }, 2500);
  c.ok(`${name}_copy_again_after_1_5_s`, back.ok, back);
  return pb.text;
}

flow('copy-code-block', COPY_SRC,
  'a reply\'s code block ("! sh launch-sq.sh"): its Copy drawn at its end, the word and the pointing hand on hover (never the I-beam); a press copies exactly the block, Copied with its check in green, Copy again after 1.5 s',
  async (c) => {
    const { t, doc } = await deployReply(c);
    const b = copyNodes(t, /^Copy ! sh launch-sq\.sh$/).filter((n) => n.vy >= doc.vy - 2).sort((x, y) => y.vy - x.vy)[0];
    c.ok('block_copy_drawn', !!b, copyNodes(t, /./).map((n) => n.l));
    if (!b) return;
    c.ok('copy_at_the_block_end', b.vx + b.vw > doc.vx + doc.vw - 40, { button: [b.vx, b.vw], text: [doc.vx, doc.vw] });
    await c.call({ op: 'move', x: b.vx - 120, y: mid(b).y, until: null });
    await c.pump(150);
    const b2 = copyNodes(await c.tree(), /^Copy ! sh launch-sq\.sh$/).sort((x, y) => Math.abs(x.vy - b.vy) - Math.abs(y.vy - b.vy))[0];
    c.ok('word_on_hover', !!b2 && b2.vw > b.vw + 15, { rest: b.vw, hover: b2 && b2.vw });
    await pressCopy(c, b2 || b, '! sh launch-sq.sh', 'block');
  });

/** The reply with a code block whose first line is longer than the block is wide (desk-fixture.mjs DESK_REACT_TO). */
const UPLOAD = { ask: 'Show me the upload command', re: /It is up once the link opens/ };
const UPLOAD_CODE = 'REEL_TITLE=harbour_at_dawn_with_strings_and_piano_then_the_opening_shot_over_the_quay_and_the_closing_titles_at_night sh upload-reel.sh docs/reel/reel-v3.mp4\nopen https://reels.example.com/reel-v3';
/** The glyphs drawn in a part of the window (FlowDriver.m `glyphs`: each character of a text view, its rect as laid out). */
async function glyphsIn(c, x, y, w, h) {
  const r = await c.call({ op: 'glyphs', x, y, w, h });
  if (!r.ok) throw new CheckError(`the glyphs at ${[x, y, w, h]} could not be read: ${JSON.stringify(r)}`);
  return r.glyphs;
}
/** No glyph of any text under a Copy's whole frame: what lies under it, said. */
async function clearUnder(c, name, n) {
  const under = await glyphsIn(c, n.x, n.y, n.w, n.h);
  c.ok(name, under.length === 0, { copy: n.l, at: [n.x, n.y, n.w, n.h], under: under.map((g) => g.c).join(''), first: under[0] && [g2(under[0].x), g2(under[0].y), g2(under[0].w), g2(under[0].h)] });
}
const g2 = (v) => Math.round(v * 10) / 10;

flow('copy-clear-of-code', '2026-12-03 (reel-maker\'s chat: the block Copy\'s icon drawn over "30" of "ffprobe docs/reel/reel-v3.mp4   # 130.2 s, 1920x1080, 30 fps")',
  'a reply\'s code block whose first line runs past the block\'s width: that line wraps short of the block\'s Copy, no glyph of the code under the Copy at rest, with its word on hover or as Copied; no glyph under any block Copy in sight; a press and a drag over the block copy its two lines as written, no break added by the wrap',
  async (c) => {
    await chatBox(c, 'reel-maker');
    await askDeploy(c, UPLOAD);
    let { t, doc } = await deploySettled(c, UPLOAD);
    // The pointer off any code: an earlier flow may have left it on code in a sentence (copy-code-in-a-sentence), its
    // Copy floating over the prose past it, which is no block's. It goes to this reply's last line, prose.
    const prose = (await glyphsIn(c, doc.vx, doc.vy, doc.vw, doc.vh)).find((g) => g.i === (doc.t || '').indexOf('It is up once'));
    await c.call({ op: 'move', x: prose ? prose.x + prose.w / 2 : SIDE_W - 20, y: prose ? prose.y + prose.h / 2 : doc.vy, until: null });
    await c.pump(200);
    t = await c.tree();
    const isIt = /^Copy REEL_TITLE=/;
    const b = copyNodes(t, isIt).filter((n) => n.vy >= doc.vy - 2 && n.vy <= doc.vy + doc.vh).sort((x, y) => y.vy - x.vy)[0];
    c.ok('block_copy_drawn', !!b, copyNodes(t, /./).map((n) => n.l));
    if (!b) return;
    // The test is fair: the block's first line is long enough to reach its Copy at the panel's width (laid out on one
    // row it would run past the Copy's right edge; it wraps), and it starts with a word that has no break in it (a
    // title in letters and underscores), so its first row is filled as far as the layout lets it.
    const text = doc.t || '';
    const start = text.indexOf('REEL_TITLE=');
    const end = text.indexOf('docs/reel/reel-v3.mp4', start) + 'docs/reel/reel-v3.mp4'.length;
    const gs = await glyphsIn(c, doc.vx, doc.vy, doc.vw, doc.vh);
    const line1 = gs.filter((g) => g.i >= start && g.i < end);
    const rows = [...new Set(line1.map((g) => Math.round(g.y)))].sort((x, y) => x - y);
    const row1 = line1.filter((g) => Math.round(g.y) === rows[0]);
    const reach = row1.length ? Math.max(...row1.map((g) => g.x + g.w)) : 0;
    const natural = line1.reduce((a, g) => a + g.w, 0) + (text.slice(start, end).match(/ /g) || []).length * (line1[0] ? line1[0].w : 0);
    c.ok('first_line_reaches_the_copy', start >= 0 && rows.length >= 2 && natural > b.x + b.w - doc.vx, { rows: rows.length, oneRow: g2(natural), toCopyEnd: g2(b.x + b.w - doc.vx), firstRowEnds: g2(reach), copyAt: b.x });
    await c.shot('copy-clear-rest');
    await clearUnder(c, 'no_code_under_its_copy_at_rest', b);
    // Every other block Copy in sight (the ffprobe line's, the deploy command's) clear of its text too.
    const others = copyNodes(t, /./).filter((n) => n !== b);
    const hit = [];
    for (const o of others) { const u = await glyphsIn(c, o.x, o.y, o.w, o.h); if (u.length) hit.push({ copy: o.l, under: u.map((g) => g.c).join('') }); }
    c.ok('no_code_under_any_copy_in_sight', hit.length === 0, { checked: others.map((n) => n.l), hit });
    // The pointer on the block: the Copy with its word, wider, still clear of the code (which has not moved).
    await c.call({ op: 'move', x: doc.vx + 30, y: mid(b).y, until: null });
    await c.pump(200);
    t = await c.tree();
    const h = copyNodes(t, isIt).sort((x, y) => Math.abs(x.vy - b.vy) - Math.abs(y.vy - b.vy))[0];
    c.ok('word_on_hover', !!h && h.vw > b.vw + 15, { rest: b.vw, hover: h && h.vw });
    if (!h) return;
    await c.shot('copy-clear-hover');
    await clearUnder(c, 'no_code_under_its_copy_on_hover', h);
    const gs2 = await glyphsIn(c, doc.vx, doc.vy, doc.vw, doc.vh);
    const same = gs2.length === gs.length && gs2.every((g, k) => g.i === gs[k].i && Math.abs(g.x - gs[k].x) < 0.5 && Math.abs(g.y - gs[k].y) < 0.5);
    c.ok('code_still_on_hover', same, { rest: gs.length, hover: gs2.length });
    // Pressed: Copied with its check, its widest, clear of the code; the pasteboard has the block's two lines.
    await pressCopy(c, h, UPLOAD_CODE, 'long', { done: (d) => clearUnder(c, 'no_code_under_its_copy_as_copied', d) });
    // A drag from the block's first character to its last: Cmd+C copies its two lines as written (the wrap adds none).
    const all = (await glyphsIn(c, doc.vx, doc.vy, doc.vw, doc.vh)).filter((g) => g.i >= start && g.i < start + UPLOAD_CODE.length);
    const g0 = all.find((g) => g.i === start), gl = all.sort((x, y) => y.i - x.i)[0];
    if (!g0 || !gl) { c.ok('block_glyphs_found', false, { start, n: all.length }); return; }
    const pb0 = await board(c);
    await c.call({ op: 'drag', x: g0.x + 1, y: g0.y + g0.h / 2, x2: gl.x + gl.w - 1, y2: gl.y + gl.h / 2, steps: 12 });
    await c.pump(200);
    await c.key('c', ['cmd']);
    await c.pump(150);
    const pb = await board(c);
    c.ok('drag_copies_its_lines_as_written', (pb.text || '').replace(/\n$/, '') === UPLOAD_CODE && pb.changes > pb0.changes, { read: pb.text });
  });

flow('copy-code-in-a-sentence', COPY_SRC,
  'code in a reply\'s sentence ("git checkout 423426c6"): nothing at rest; on hover a Copy floats past its end, the pointing hand on it (never the I-beam); a press copies exactly the code, Copied with its check',
  async (c) => {
    const { t, doc } = await deployReply(c);
    c.ok('nothing_at_rest', copyNodes(t, /git checkout/).length === 0, copyNodes(t, /git checkout/).map((n) => n.l));
    // The code starts its line: the pointer down the text's left side until the Copy floats past it.
    let found = null;
    // (Each move waits up to 400 ms for it: a long chat's window takes longer to read than a short one's.) Where the
    // reply is read again every few steps, in case the chat moved it.
    const docNow = async () => (await c.tree()).nodes.filter((n) => n.s && n.c === 'LinkText' && /rolls it back/.test(n.t || '')).sort((a, b) => b.vy - a.vy)[0] || doc;
    let d = doc;
    for (let k = 0; k < 60 && !found; k++) {
      if (k % 6 === 0) { const d2 = await docNow(); if (d2.vy !== d.vy) console.error(`flowcheck: the reply moved from ${d.vy} to ${d2.vy}`); d = d2; }
      const y = d.vy + 2 + (k * 5) % Math.max(10, d.vh - 4);
      const r = await c.call({ op: 'move', x: d.vx + 30, y, until: { re: '^Copy git checkout 423426c6$' }, timeout: 400 });
      if (r.ok) found = y;
    }
    c.ok('copy_floats_on_hover', found != null);
    if (found == null) return;
    const f = copyNodes(await c.tree(), /^Copy git checkout 423426c6$/)[0];
    c.ok('past_the_code', !!f && f.vx > d.vx + 60 && Math.abs(mid(f).y - found) < 14, f && { x: f.vx, y: f.vy, at: found });
    if (f) await pressCopy(c, f, 'git checkout 423426c6', 'inline');
  });

flow('copy-call-command', COPY_SRC,
  'a waiting call\'s command on the Desk: its Copy beside the command, the pointing hand on it; a press copies exactly the command (the hub\'s), and the card stays as it was',
  async (c) => {
    // A call to run a command, asked now as an agent asks one (`ravenry approve`), never answered (it goes with the flow).
    const CMD = 'cd site && npm run deploy -- --tag "square clips"';
    const B = c.B;
    const bin = path.join(c.T, 'flow-asks');
    fs.mkdirSync(bin, { recursive: true });
    try { fs.symlinkSync(B.RD, path.join(bin, 'ravenry')); } catch { /* there */ }
    const cwd = path.join(B.hub.root, 'reel-maker');
    const k = spawn(path.join(bin, 'ravenry'), ['approve', CMD, '--why', 'Deploy the square clips', '--socket', B.sock], { cwd: fs.existsSync(cwd) ? cwd : B.hub.root, env: B.env, stdio: 'ignore' });
    c.kids.push(k);
    setTimeout(() => { try { k.kill('SIGKILL'); } catch { /* gone */ } }, 600000).unref();
    let cp = null;
    for (let i = 0; i < 100 && !cp; i++) { cp = ((await B.hub.state()).checkpoints || []).find((x) => x.state === 'open' && x.command === CMD); if (!cp) await c.sleep(100); }
    if (!cp) throw new CheckError('the call to run a command never reached the hub');
    c.calls.push(cp.id);
    await c.pump(800);
    const cmds = [CMD];
    // The wheel toward its card, up or down, until the command's Copy is in sight whole: a call arriving at the top of a
    // full column comes above what is read, out of sight (docs/NAVIGATION.md "The Desk's column holds its place"), and
    // he scrolls up to it. Scrolling down alone never met it (0.1.139: command_copy_drawn failed three runs in three).
    const mine = (tt) => tt.nodes.find((n) => n.c === 'CodeCopyButton' && cmds.some((s) => (n.l || '') === `Copy ${s.slice(0, 80)}`));
    const at = mine(await c.tree(true));
    console.error(`flowcheck: command: its Copy arrived ${!at ? 'not drawn yet' : at.s ? 'in sight' : `out of sight, ${Math.round(at.y)} points down the window`}`);
    const t = (await reveal(c, mine, { x: 700, y: 500, ok: (n) => n.s && n.vh >= n.h - 1 && n.vy >= 90 && n.vy + n.vh <= 860 })) || await c.tree();
    const b = [mine(t)].find((n) => n && n.s) || null;
    c.ok('command_copy_drawn', !!b, copyNodes(t, /./).map((n) => n.l));
    if (!b) return;
    const want = cmds.find((s) => b.l === `Copy ${s.slice(0, 80)}`);
    await pressCopy(c, b, want, 'command');
    const st2 = await c.B.hub.state();
    c.ok('the_call_still_waits', (st2.checkpoints || []).some((x) => x.state === 'open' && x.command === want));
  });

flow('copy-command-output', COPY_SRC,
  '"! sh launch-fp.sh" run in a chat: its output box\'s Copy, the pointing hand on it; a press copies every line it gave (the folded ones too), Copied with its check',
  async (c) => {
    // An earlier flow may have run the same command in this chat (bang-output-full-width): its output box and Copy are
    // there already, so this one's is waited for as one more, then read once the chat stops moving under it (its rows
    // land after it and scroll the chat; a Copy read before that was pressed where it had been).
    const isIt = /^Copy ◇ {2}Build/;
    const outputs = async () => (await c.tree(true)).nodes.filter((n) => n.c === 'CodeCopyButton' && isIt.test(n.l || ''));
    await chatBox(c, 'reel-maker');
    const had = (await outputs()).length;
    await c.type('! sh launch-fp.sh');
    await c.key('Return', [], { text: '! sh launch-fp.sh' }, 3000);
    let came = false;
    for (let i = 0; i < 150 && !came; i++) { await c.pump(100); came = (await outputs()).length > had; }
    c.ok('output_copy_drawn', came, { had });
    if (!came) return;
    let b = null, last = null;
    for (let i = 0; i < 20; i++) {
      await c.pump(300);
      b = copyNodes(await c.tree(), isIt).sort((x, y) => y.vy - x.vy)[0];
      const at = b && `${b.vx},${b.vy}`;
      if (at && at === last) break;
      last = at;
    }
    if (!b) return;
    // Every line of the build's log (desk-fixture.mjs BANG_FP), the eight shown and those folded under Show all.
    await pressCopy(c, b, (x) => x.startsWith('\u25C7  Build') && x.includes('\u2713 built in 1.42s') && x.trimEnd().endsWith('\u2514  Done in 3.1s') && x.split('\n').length >= 12, 'output');
  });

/** A code block added to reel-maker's brief while copy-in-the-brief runs (its first lines, which its page shows, kept). */
const BRIEF_CODE = 'sh upload-reel.sh docs/reel/reel-v3.mp4';
flow('copy-in-the-brief', COPY_SRC,
  'a code block in a project\'s brief opened in the Desk: its Copy with the pointing hand on it (never the I-beam of the brief\'s text or its scroll view); a press copies exactly the block; back on the project page, no I-beam left over its buttons',
  async (c) => {
    const f = path.join(c.B.hub.root, 'reel-maker', 'BRIEF.md');
    const was = fs.readFileSync(f, 'utf8');
    fs.writeFileSync(f, `${was.replace(/\n*$/, '\n')}\n## Upload\n\n\`\`\`\n${BRIEF_CODE}\n\`\`\`\n`);
    try {
      await pressRow(c, 'reel-maker,', { text: 'reel-maker', in: [90, 0, 300, 45] });
      await c.pump(500);
      const ob = (await c.tree()).one('Open the brief');
      if (!ob) throw new CheckError('no Open the brief');
      await c.press(ob, null);
      // Its Copy, read once the page stops moving under it (the brief's head and text land after it is first drawn).
      let b = null, last = null;
      for (let i = 0; i < 60; i++) {
        await c.pump(i < 20 && !b ? 100 : 300);
        b = copyNodes(await c.tree(), /^Copy sh upload-reel\.sh/)[0];
        const at = b && `${b.vx},${b.vy}`;
        if (at && at === last) break;
        last = at;
      }
      c.ok('brief_copy_drawn', !!b, copyNodes(await c.tree(), /./).map((n) => n.l));
      if (!b) return;
      // At rest, at its block's right end: the brief's text column is at most 620 wide, so its right end lies less than
      // 620 points past the block's first character (2026-12-04: the brief centred by its inset kept its Copy 170
      // points right of the block, where a press went to the text, until the pointer came on the block).
      const page = t0 => t0.nodes.find((n) => n.s && n.c === 'LinkText' && n.l === 'Brief');
      const doc = page(await c.tree());
      const g0 = doc && (await glyphsIn(c, doc.vx, doc.vy, doc.vw, doc.vh)).find((g) => g.c === 's' && Math.abs(g.y + g.h / 2 - (b.y + b.h / 2)) < 14);
      c.ok('copy_at_its_block_end', !!g0 && b.x + b.w > g0.x + 300 && b.x + b.w < g0.x + 620, { copyRight: b.x + b.w, firstChar: g0 && g0.x });
      await pressCopy(c, b, BRIEF_CODE, 'brief');
      await c.key('[', ['cmd']);
      await c.pump(500);
      const t = await c.tree();
      c.ok('back_to_the_page', !!t.one('~/Projects/reel-maker'), { page: title(t) });
      await noIbeamLeft(c, t.one('Open the brief'), 'no_ibeam_left_by_the_brief');
    } finally {
      fs.writeFileSync(f, was);
    }
  });

flow('copy-selected-words', COPY_SRC,
  'words of a reply (the I-beam over them) selected by a drag as soon as it is drawn: the drag copies nothing and no Copy says Copied; its turn ends (its panel built again for Back to you) and Cmd+C copies them; a drag over the code block selects its text and Cmd+C copies it as written',
  async (c) => {
    await chatBox(c, 'reel-maker');
    let doc = await askDeploy(c);
    // The reply's top in sight (the chat at its foot may hide it): the wheel up over it, a little at a time.
    for (let i = 0; i < 12 && doc.y < doc.vy - 1; i++) {
      await c.scroll(mid(doc).x, mid(doc).y, -2);
      await c.pump(150);
      doc = (await deployReplies(c)).filter((n) => n.s).sort((a, b) => b.y - a.y)[0] || doc;
    }
    // Selected as soon as it is drawn, as his hand goes to words he has just read, its turn still ending: the Desk
    // builds the panel again when the turn ends (Back to you), the chat's view moved into the new one. 0.1.128 gave the
    // keyboard to the window there, the words still drawn selected, and Cmd+C copied what was copied before.
    const ending = await turnShown(c);
    const pb0 = await board(c);
    // The reply's first line, from its start across "The fixes are committed".
    const y = doc.y + 9;
    // Its words show the I-beam (only its Copy the hand).
    const cur = await c.call({ op: 'cursor', x: doc.vx + 60, y });
    const kinds = (cur.rects || []).map((r) => r.cursor);
    c.ok('ibeam_over_its_words', cur.ok && cur.update === 'ibeam' && kinds.includes('ibeam') && !kinds.includes('hand') && cur.appkit === 'ibeam', cur);
    const d = await c.call({ op: 'drag', x: doc.vx + 1, y, x2: doc.vx + 190, y2: y, steps: 10 });
    await c.pump(200);
    const pb1 = await board(c);
    c.ok('a_drag_copies_nothing', d.ok !== false && pb1.changes === pb0.changes, { before: pb0.changes, after: pb1.changes });
    c.ok('no_copy_says_copied', copyNodes(await c.tree(), /^Copied /).length === 0);
    let { t } = await deploySettled(c);
    const k = await c.key('c', ['cmd']);
    await c.pump(150);
    const pb2 = await board(c);
    c.ok('cmd_c_copies_the_words', /^The fixes are commit/.test(pb2.text || '') && pb2.changes > pb1.changes, { read: pb2.text, key: k, selectedWhileItsTurnEnded: ending });
    console.error(`flowcheck: selected words${ending ? ' (selected while its turn was ending)' : ''}: the pasteboard read ${JSON.stringify(pb2.text)}`);
    // Over the code block's text (its Copy at its end, the text from its left): selected, then Cmd+C.
    t = await c.tree();
    doc = t.nodes.filter((n) => n.s && n.c === 'LinkText' && /rolls it back/.test(n.t || '')).sort((a, b) => b.vy - a.vy)[0] || doc;
    const b = copyNodes(t, /^Copy ! sh launch-sq\.sh$/).filter((n) => n.vy >= doc.vy - 2 && n.vy <= doc.vy + doc.vh).sort((x, z) => x.vy - z.vy)[0];
    if (!b) console.error(`flowcheck: no block Copy in the reply at ${doc.vy}+${doc.vh}: ${JSON.stringify(copyNodes(t, /./).map((n) => [n.l, n.vy]))}`);
    if (!b) { c.ok('block_on_screen', false); return; }
    const by = mid(b).y;
    await c.call({ op: 'drag', x: doc.vx + 13, y: by, x2: doc.vx + 13 + 160, y2: by, steps: 10 });
    await c.pump(200);
    await c.key('c', ['cmd']);
    await c.pump(150);
    const pb3 = await board(c);
    // As written: its own line breaks (a drag past its end takes the line's end too, as anywhere on a Mac), never the
    // line separators that keep it one block.
    c.ok('cmd_c_copies_code_as_written', (pb3.text || '').replace(/\n$/, '') === '! sh launch-sq.sh' && !/[\u2028\u2009]/.test(pb3.text || ''), { read: pb3.text });
    console.error(`flowcheck: selected code: the pasteboard read ${JSON.stringify(pb3.text)}`);
  });

// ============ a long text pasted in Talk (appended with the fix; Desk.swift DeskWrapField, DeskTalk.swift, talk.mjs)
/**
 * A long text as he pasted one (2026-12-04: a hackathon brief of some 7,000 characters): paragraphs, blank lines,
 * straight and curly quotes, an apostrophe, an accent and an email address, `n` characters long, no space at either end.
 */
export function longText(n) {
  const paras = [
    'Track 1: Collect',
    'Find real-world agent activity, ideally before it causes harm, and say which kind of actor is behind it. Real data is the scarcest ingredient; repeatable pipelines beat one-off finds.',
    'Build "honeypots" and tripwires on infrastructure you control. For example, a model endpoint whose answers carry an inert canary token: agents that repeat it identify themselves, and nothing runs on anyone else\'s machine.',
    '',
    'Track 2: Simulate',
    'Generate realistic traces where the actor type is known by design, so attribution has ground truth to learn from. Evasive variants blur the lines on purpose: a human mimicking agent timing, or an agent adding human-like delays.',
    '“Ground each scenario in a threat model,” the organisers wrote: what the agent is trying to achieve, and the earliest point a defender could see it. Café rules apply.',
    '',
    'Rules for safe, lawful research',
    'Stay passive in the wild. Honeypots only observe. Keep simulations sealed. Ask before scanning. Report live finds privately to sprints@example.org before publishing, and wait for the review.',
    '',
  ];
  let s = '';
  for (let i = 0; s.length < n; i++) s += paras[i % paras.length] + '\n';
  s = s.slice(0, n);
  // No space or line break at either end (the box and the hub take the words trimmed).
  while (/\s$/.test(s)) s = s.slice(0, -1) + 'x';
  return s;
}
/** Talk's box as drawn: its field (the placeholder "Say anything..."), or null. */
const talkBoxOf = (t) => t.nodes.find((n) => n.c === 'DeskWrapField' && n.edit && /^Say anything/.test(n.ph || '')) || null;
/** His window's frame (the main one, at least 600 wide). */
const winFrame = async (c) => { const w = ((await c.call({ op: 'windows' })).windows || []).find((x) => x.visible && x.w >= 600); return w ? { x: w.x, y: w.y, w: w.w, h: w.h } : null; };
const sameFrame = (a, b) => !!a && !!b && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= 0.5);
/**
 * The panes of the board's daemon whose input log has words holding `mark` (`ravenry inputs`): where a paste went
 * other than the box he pasted in (2026-12-04, 14:09: his paste meant for Talk went as keys into firefret's terminal
 * under the Desk, 6e9e6cc5). [{ pane, n }].
 */
async function panesGiven(c, mark) {
  const { execFileSync } = await import('node:child_process');
  const bin = path.join(c.T, 'flow-asks');
  fs.mkdirSync(bin, { recursive: true });
  try { fs.symlinkSync(c.B.RD, path.join(bin, 'ravenry')); } catch { /* there */ }
  const rv = (args) => JSON.parse(execFileSync(path.join(bin, 'ravenry'), [...args, '--json', '--socket', c.B.sock], { env: c.B.env, encoding: 'utf8', timeout: 10000, maxBuffer: 64 << 20 }));
  let panes;
  try { const l = rv(['ls', '--all']); panes = Array.isArray(l) ? l : l.panes || []; } catch (e) { throw new CheckError(`the board's panes could not be listed: ${e.message}`); }
  if (!panes.length) throw new CheckError('the board\'s daemon lists no pane');
  const out = [];
  for (const p of panes) {
    let r = null;
    try { r = rv(['inputs', p.id, '--limit', '200']); } catch { continue; }
    const n = (r.inputs || []).filter((x) => String(x.text || '').includes(mark)).length;
    if (n) out.push({ pane: p.id, name: p.name || '', n });
  }
  return { panes: panes.length, given: out };
}
/** The most the Talk box grows to before its words scroll inside it (DeskWrapField.maxLines, 8 lines of 14 pt). */
const TALK_BOX_MAX = 150;

flow('talk-long-paste', '2026-12-04 ("Pasting a long text in Talk breaks the UI, also it couldnt send"); TALK.md (the message box)',
  'a long text (8,000, 30,000 and 100,000 characters: paragraphs, blank lines, quotes, an email) pasted with Cmd+V in Talk\'s box: the window and the Talk page keep their frames, the box grows to its maximum (8 lines) and scrolls its words inside; Return sends it whole (the hub and the lead have it byte for byte), his bubble drawn, the column never empty; a text past what Talk takes (256 KB) stays in the box and says why under it',
  async (c) => {
    await pressRow(c, 'Talk', { text: 'Talk', in: [90, 0, 300, 45] });
    await c.pump(500);
    const leadDir = path.join(c.T, 'talk-lead');
    const turns = () => (fs.existsSync(leadDir) ? fs.readdirSync(leadDir).filter((f) => /^turn-\d+\.json$/.test(f)) : []);
    // Each one waits for the reply before it (one turn at a time).
    const idle = async () => { for (let i = 0; i < 100; i++) { const tk = (await c.B.hub.state()).talk || {}; if (!(tk.talk && tk.talk.replying)) return true; await c.pump(150); } return false; };
    const into = async () => {
      const t = await c.tree();
      const box = talkBoxOf(t);
      if (!box || !box.s) throw new CheckError('Talk\'s box is not drawn');
      for (let i = 0; i < 3; i++) { await c.press(box); const f = await c.focus(); if (f.field === 'DeskWrapField') break; if (i === 2) throw new (f.keyWindow === false ? CheckError : AppError)(`Talk's box, clicked three times, kept no keyboard (${f.responder || 'nothing'} has it)`); await c.pump(300); }
      // Empty, as he starts (what an earlier try left in it goes).
      const f = await c.focus();
      if (f.words) { await c.key('a', ['cmd']); await c.key('Backspace'); }
    };
    // A page with nothing on it (the column he saw blank): the Talk page in sight with no box, or a box outside the window.
    const drawnWhole = (t) => {
      const page = t.nodes.find((n) => n.s && n.c === 'DeskTalkPage');
      const box = talkBoxOf(t);
      const thread = page && t.nodes.find((n) => n.s && n.c === 'StackScroll' && n.vx >= page.vx && n.vx < page.vx + 40 && n.vh > 100);
      return { ok: !!page && !!box && box.s && box.vh >= 12 && box.y >= 0 && box.y + box.h <= t.H + 0.5 && !!thread, page: page && [page.x, page.y, page.w, page.h], box: box && [box.x, box.y, box.w, box.h, box.s], thread: thread && [thread.vy, thread.vh] };
    };
    await into();
    const win0 = await winFrame(c);
    const t0 = await c.tree();
    const page0 = t0.nodes.find((n) => n.s && n.c === 'DeskTalkPage');
    const box0 = talkBoxOf(t0);
    if (!win0 || !page0 || !box0) throw new CheckError(`Talk not drawn to start (${JSON.stringify({ win: !!win0, page: !!page0, box: !!box0 })})`);
    const pageFrame = (t) => { const p = t.nodes.find((n) => n.s && n.c === 'DeskTalkPage'); return p ? { x: p.x, y: p.y, w: p.w, h: p.h } : null; };
    for (const n of [8000, 30000, 100000]) {
      const text = longText(n);
      await idle();
      await into();
      const pb = await c.call({ op: 'pasteboard', text });
      if (!pb.ok || !pb.own) throw new CheckError(`the text could not be put on the check's pasteboard: ${JSON.stringify(pb)}`);
      await c.key('v', ['cmd']);
      await c.pump(600);
      const f = await c.focus();
      const t = await c.tree();
      const box = talkBoxOf(t);
      c.ok(`pasted_whole_${n}`, f.field === 'DeskWrapField' && f.words === text, { field: f.field, length: (f.words || '').length });
      c.ok(`window_frame_kept_${n}`, sameFrame(await winFrame(c), win0), { before: win0, after: await winFrame(c) });
      c.ok(`talk_page_frame_kept_${n}`, sameFrame(pageFrame(t), { x: page0.x, y: page0.y, w: page0.w, h: page0.h }), { before: [page0.x, page0.y, page0.w, page0.h], after: pageFrame(t) });
      c.ok(`box_at_most_its_maximum_${n}`, !!box && box.h <= TALK_BOX_MAX && box.h >= box0.h && box.y >= 0 && box.y + box.h <= t.H, box && { y: box.y, h: box.h, max: TALK_BOX_MAX, windowH: t.H });
      const whole = drawnWhole(t);
      c.ok(`thread_and_send_in_sight_${n}`, whole.ok && !!t.nodes.find((x) => x.s && x.t === 'Send'), whole);
      // Its words scroll inside it: the field's text view taller than the box, moved by the wheel over the box.
      const tv = (tt) => { const b = talkBoxOf(tt); return b && tt.nodes.find((x) => x.c === 'NSTextView' && tt.ancestors(x).includes(b)); };
      const v0 = tv(t);
      if (box) { await c.scroll(box.vx + box.vw / 2, box.vy + box.vh / 2, -20); await c.pump(200); }
      const t2 = await c.tree();
      const v1 = tv(t2);
      c.ok(`words_scroll_inside_the_box_${n}`, !!box && !!v0 && !!v1 && v0.h > box.h + 20 && v1.y > v0.y + 5 && sameFrame(await winFrame(c), win0), { box: box && box.h, textView: v0 && [v0.y, v0.h], afterWheel: v1 && [v1.y, v1.h] });
      if (n === 8000) await c.shot('talk-long-paste-box');
      // Return sends it: his bubble with the whole text, the box empty and still his, the column drawn all along.
      const before = turns().length;
      const r = await c.key('Return', [], null);
      let empty = null;
      for (let i = 0; i < 12; i++) { const tt = await c.tree(); const w = drawnWhole(tt); if (!w.ok && !empty) { empty = w; await c.shot(`talk-long-paste-empty-${n}`); } await c.pump(150); }
      c.ok(`column_never_empty_${n}`, !empty, empty || '');
      let mine = null;
      for (let i = 0; i < 40 && !mine; i++) { const tk = ((await c.B.hub.state()).talk || {}).talk; mine = tk && (tk.messages || []).find((m) => m.kind === 'you' && m.text === text); if (!mine) await c.pump(150); }
      c.ok(`the_hub_has_it_byte_for_byte_${n}`, !!mine, mine ? '' : 'not in the talk');
      let lead = null;
      for (let i = 0; i < 40 && !lead; i++) { lead = turns().slice(before).map((f) => JSON.parse(fs.readFileSync(path.join(leadDir, f), 'utf8'))).find((x) => (x.prompt || '').includes(text)); if (!lead) await c.pump(150); }
      c.ok(`the_lead_was_given_it_whole_${n}`, !!lead, lead ? '' : `no turn of the lead's had it (${turns().length - before} turns)`);
      await c.pump(300);
      const t3 = await c.tree(true);
      // The tree gives a view's first 6,000 characters (FlowDriver.m wordsOf); the hub's copy above is checked whole. Every
      // text here starts alike: his newest bubble is the lowest.
      const bubble = t3.nodes.filter((x) => x.h > 0 && !x.edit && x.t === text.slice(0, 6000)).sort((a, b) => b.y - a.y)[0];
      const f3 = await c.focus();
      c.ok(`his_bubble_drawn_${n}`, !!bubble && (bubble.s || bubble.vh > 0), bubble ? [bubble.x, bubble.y, bubble.w, bubble.h, bubble.s] : 'no bubble says it');
      c.ok(`box_empty_after_${n}`, f3.words === '' && f3.field === 'DeskWrapField', { length: (f3.words || '').length, field: f3.field, key: r.ok });
      if (n === 8000) await c.shot('talk-long-paste-sent');
      // Into Talk's box and nowhere else: no pane of the board was given any of it.
      const given = await panesGiven(c, 'sprints@example.org');
      c.ok(`no_pane_given_it_${n}`, given.given.length === 0, given);
    }
    // Past what Talk takes: kept in the box, why said in words under it, nothing sent, the page whole.
    {
      await idle();
      await into();
      const text = longText(300000);
      await c.call({ op: 'pasteboard', text });
      await c.key('v', ['cmd']);
      await c.pump(600);
      const sent = ((((await c.B.hub.state()).talk || {}).talk || {}).messages || []).length;
      await c.key('Return', [], null);
      let why = null;
      for (let i = 0; i < 30 && !why; i++) { const tt = await c.tree(); const b = talkBoxOf(tt); why = b && tt.nodes.find((x) => x.s && /at most|too long|longer than/i.test(x.t || '') && x.vy >= b.vy + b.vh - 2 && x.vy < b.vy + b.vh + 60); if (!why) await c.pump(150); }
      const f = await c.focus();
      const t = await c.tree();
      await c.shot('talk-long-paste-too-long');
      c.ok('too_long_kept_in_the_box', (f.words || '').length === text.length, (f.words || '').length);
      c.ok('too_long_says_why_under_the_box', !!why, why ? why.t : 'nothing under the box');
      c.ok('too_long_page_whole', drawnWhole(t).ok && sameFrame(await winFrame(c), win0), drawnWhole(t));
      c.ok('too_long_not_sent', ((((await c.B.hub.state()).talk || {}).talk || {}).messages || []).length === sent);
      await c.key('a', ['cmd']); await c.key('Backspace');
    }
  }, { limit: 300000 });

// ============ a long text pasted in a session's chat (appended with the fix; Attach.swift sayTo, DeskChat.swift
// sameMessage, server/index.mjs SAY_MAX, server/pasted.mjs)
flow('chat-long-paste', '2026-12-04 ("Pasting a long text in Talk breaks the UI, also it couldnt send"; the hub and this Mac cut a message to a session at 8,000 characters)',
  'a long text (30,000 and 100,000 characters: paragraphs, blank lines, quotes, an email) pasted with Cmd+V in a session\'s chat box: Return sends it whole (the session has it byte for byte, once), his bubble drawn and one only once its transcript has it as Claude Code keeps a paste, the box empty and still his; a text past what a session takes (200 KB) stays in the box and says why under it, nothing sent',
  async (c) => {
    const fake = c.B.hub.fake;
    need(fake, 'no fake terminal state to read what the session got (attached?)');
    // What reel-maker's session took from its prompt, each line as Enter sent it (the fake terminal's "sent").
    const sentTo = () => { const f = JSON.parse(fs.readFileSync(fake, 'utf8')); const sf = (f.workspaces || []).find((w) => w.title === 'reel-maker')?.surfaces?.[0]?.id; return (sf && f.prompts && f.prompts[sf] && f.prompts[sf].sent) || []; };
    await chatBox(c, 'reel-maker');
    for (const n of [30000, 100000]) {
      // Each one its own first words (the tree gives a bubble's first 6,000 characters).
      const head = `Brief ${n}: `;
      const text = head + longText(n - head.length);
      const pb = await c.call({ op: 'pasteboard', text });
      if (!pb.ok || !pb.own) throw new CheckError(`the text could not be put on the check's pasteboard: ${JSON.stringify(pb)}`);
      await c.key('v', ['cmd']);
      await c.pump(600);
      const f = await c.focus();
      c.ok(`pasted_whole_${n}`, f.field === 'DeskSayField' && f.words === text, { field: f.field, length: (f.words || '').length });
      const before = sentTo().length;
      await c.key('Return', [], null);
      let got = null;
      for (let i = 0; i < 80 && !got; i++) { const s = sentTo(); if (s.length > before) got = s.slice(before); else await c.pump(150); }
      c.ok(`the_session_has_it_byte_for_byte_${n}`, !!got && got.length === 1 && got[0] === text, got ? { lines: got.length, length: got[0].length, want: text.length } : 'nothing reached it');
      // Its transcript has it (the fixture plays Claude Code: a paste in its pasted_content tags) and its turn ends: the
      // bubble drawn at Return gives way to the chat's copy, his words; one bubble starts with them.
      await c.pump(3500);
      const t = await c.tree(true);
      // The tree gives a view's first 6,000 characters (FlowDriver.m wordsOf): every bubble of his starts alike.
      const bubbles = t.nodes.filter((x) => x.h > 0 && !x.edit && x.t === text.slice(0, 6000));
      c.ok(`his_bubble_once_${n}`, bubbles.length === 1, bubbles.map((b) => [Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h)]));
      c.ok(`no_tags_in_the_chat_${n}`, !t.nodes.some((x) => /pasted_content/.test(x.t || '')));
      const f3 = await c.focus();
      c.ok(`box_empty_after_${n}`, f3.words === '' && f3.field === 'DeskSayField', { length: (f3.words || '').length, field: f3.field });
      if (n === 30000) await c.shot('chat-long-paste-sent');
    }
    // Past what a session takes: kept in the box, why said in words under it, nothing sent.
    {
      const text = longText(300000);
      await c.call({ op: 'pasteboard', text });
      await c.key('v', ['cmd']);
      await c.pump(600);
      const before = sentTo().length;
      await c.key('Return', [], null);
      let why = null;
      for (let i = 0; i < 30 && !why; i++) {
        const tt = await c.tree();
        const box = tt.nodes.find((n) => n.s && n.c === 'DeskSayField' && n.vx > 700 && n.edit);
        why = box && tt.nodes.find((x) => x.s && /^Not sent: this is \d+ KB, and a session takes 200 KB at most\. Your words are still in the box\.$/.test(x.t || '') && x.vy >= box.vy + box.vh - 2 && x.vy < box.vy + box.vh + 90);
        if (!why) await c.pump(150);
      }
      await c.pump(1000);
      const f = await c.focus();
      await c.shot('chat-long-paste-too-long');
      c.ok('too_long_says_why_under_the_box', !!why, why ? why.t : 'nothing under the box says it');
      c.ok('too_long_kept_in_the_box', f.field === 'DeskSayField' && (f.words || '').length === text.length, (f.words || '').length);
      c.ok('too_long_not_sent', sentTo().length === before, sentTo().length - before);
      await c.key('a', ['cmd']); await c.key('Backspace');
    }
  }, { limit: 300000 });

// ============ a long text pasted as a card's answer (appended with the fix; Desk.swift cardTooLong, server/checkpoints.mjs
// ANSWER_MAX, ravenryd maxAnswerText)
flow('ask-long-answer', '2026-12-06 ("Should the 4,000-character limit on notes in pick and ask cards go, like it did for Talk and chat?": "ok"; the Mac, the hub and ravenryd cut or refused a card\'s words at 4,000 characters)',
  'a long text (20,000 characters: paragraphs, blank lines, quotes, an email) pasted with Cmd+V in an ask card\'s box: the box grows to its most (4 lines) and scrolls its words inside, the window keeps its frame, every line break kept; Shift+Return adds a line; Return answers the call whole (the hub has the words, the waiting `ravenry ask` prints them byte for byte, every line break with them), its answered line two lines at most; words past what a card takes (200 KB) stay in the box and say why under it, the call still open',
  async (c) => {
    const q = 'Flow: how should the onboarding brief read?';
    const heard = {};
    await arrive(c, 'kite-designer', q, ['As it is', 'Shorter'], [], heard);
    await c.home();
    await callDrawn(c, q);
    const boxOf = (tt) => inCard(tt, cardOf(tt, qIn(tt, q))).find((n) => n.c === 'DeskSayField');
    const into = async () => {
      const t = need(await reveal(c, boxOf), `no card for "${q}" with its box`);
      const box = need(boxOf(t), 'its box is not in sight');
      for (let i = 0; i < 3; i++) { await c.press(box); const f = await c.focus(); if (f.field === 'DeskSayField') break; if (i === 2) throw new (f.keyWindow === false ? CheckError : AppError)(`the card's box, clicked three times, kept no keyboard (${f.responder || 'nothing'} has it)`); await c.pump(300); }
      return box;
    };
    const box0 = await into();
    const win0 = await winFrame(c);
    // Its lines kept, every one (2026-12-06: the box joined a paste's lines into one paragraph).
    const text = 'Brief 20000: ' + longText(20000 - 13);
    const want = text;
    if ((text.match(/\n/g) || []).length < 100) throw new CheckError('the text to paste has too few lines');
    const pb = await c.call({ op: 'pasteboard', text });
    if (!pb.ok || !pb.own) throw new CheckError(`the text could not be put on the check's pasteboard: ${JSON.stringify(pb)}`);
    await c.key('v', ['cmd']);
    await c.pump(600);
    const f = await c.focus();
    c.ok('pasted_whole_every_line', f.field === 'DeskSayField' && f.words === want, { field: f.field, length: (f.words || '').length, want: want.length, lines: (f.words || '').split('\n').length, wantLines: want.split('\n').length });
    // Shift+Return adds a line, never sends; Backspace takes it back.
    await c.key('Return', ['shift']);
    await c.pump(200);
    const fs1 = await c.focus();
    c.ok('shift_return_adds_a_line', fs1.field === 'DeskSayField' && fs1.words === want + '\n' && (await c.B.hub.state()).checkpoints.some((x) => x.title === q && x.state === 'open'), { length: (fs1.words || '').length, want: want.length + 1 });
    await c.key('Backspace');
    await c.pump(200);
    const t = await c.tree();
    const box = boxOf(t);
    c.ok('window_frame_kept', sameFrame(await winFrame(c), win0), { before: win0, after: await winFrame(c) });
    // At most its 4 lines (15 pt), its words scrolling inside: the field's text view taller than the box, moved by the wheel.
    c.ok('box_at_most_four_lines', !!box && box.h <= 84 && box.h >= box0.h && box.y >= 0 && box.y + box.h <= t.H, box && { h: box.h, before: box0.h, windowH: t.H });
    const tv = (tt) => { const b = boxOf(tt); return b && tt.nodes.find((x) => x.c === 'NSTextView' && tt.ancestors(x).includes(b)); };
    const v0 = tv(t);
    if (box) { await c.scroll(box.vx + box.vw / 2, box.vy + box.vh / 2, -20); await c.pump(200); }
    const v1 = tv(await c.tree());
    c.ok('words_scroll_inside_the_box', !!box && !!v0 && !!v1 && v0.h > box.h + 20 && v1.y > v0.y + 5, { box: box && box.h, textView: v0 && [v0.y, v0.h], afterWheel: v1 && [v1.y, v1.h] });
    await c.shot('ask-long-answer-box');
    await c.key('Return', [], null);
    // Closed, the call is in the hub's list of all of them (its state lists the open ones).
    let done = null;
    for (let i = 0; i < 50 && !done; i++) { const all = await (await fetch(`${c.B.hub.url}/api/checkpoints?all=1`)).json(); done = (all.checkpoints || []).find((x) => x.title === q && x.state !== 'open') || null; if (!done) await c.pump(100); }
    c.ok('hub_has_it_whole', !!done && !!done.answer && done.answer.text === want, done ? { state: done.state, length: done.answer && done.answer.text != null ? done.answer.text.length : null, want: want.length } : 'still open at the hub');
    for (let i = 0; i < 60 && heard.code == null; i++) await c.pump(100);
    c.ok('the_asker_prints_it_whole', heard.code === 0 && heard.out === want + '\n', { exit: heard.code, length: (heard.out || '').length, want: want.length + 1 });
    await c.pump(800);
    const t2 = await c.tree(true);
    const line = t2.nodes.find((n) => n.h > 0 && n.c !== 'DeskSayField' && /^You answered: Brief 20000: /.test(n.t || ''));
    c.ok('answered_line_two_lines_at_most', !!line && line.h <= 48, line ? [line.x, line.y, line.w, line.h] : 'no answered line with its words');
    await c.shot('ask-long-answer-sent');

    // Past what a card takes: kept in the box, why said in words under it, nothing sent, the call still open.
    const q2 = 'Flow: and the welcome page?';
    await arrive(c, 'kite-designer', q2, ['As it is', 'Shorter']);
    await callDrawn(c, q2);
    const boxOf2 = (tt) => inCard(tt, cardOf(tt, qIn(tt, q2))).find((n) => n.c === 'DeskSayField');
    const tq = need(await reveal(c, boxOf2), `no card for "${q2}" with its box`);
    const b2 = need(boxOf2(tq), 'its box is not in sight');
    for (let i = 0; i < 3; i++) { await c.press(b2); const ff = await c.focus(); if (ff.field === 'DeskSayField') break; await c.pump(300); }
    const big = longText(300000);
    await c.call({ op: 'pasteboard', text: big });
    await c.key('v', ['cmd']);
    await c.pump(800);
    await c.key('Return', [], null);
    let why = null;
    for (let i = 0; i < 30 && !why; i++) {
      const tt = await c.tree();
      const bx = boxOf2(tt);
      why = bx && tt.nodes.find((x) => x.s && /^Not sent: this is \d+ KB, and a card takes 200 KB at most\. Your words are still in the box\.$/.test(x.t || '') && x.vy >= bx.vy + bx.vh - 2 && x.vy < bx.vy + bx.vh + 90);
      if (!why) await c.pump(150);
    }
    await c.pump(500);
    const f2 = await c.focus();
    await c.shot('ask-long-answer-too-long');
    c.ok('too_long_says_why_under_the_box', !!why, why ? why.t : 'nothing under the box says it');
    const w2 = f2.words || '';
    let at = 0; while (at < w2.length && w2[at] === big[at]) at++;
    c.ok('too_long_kept_in_the_box', f2.field === 'DeskSayField' && w2 === big, { length: w2.length, want: big.length, differsAt: at, got: JSON.stringify(w2.slice(Math.max(0, at - 20), at + 20)), wanted: JSON.stringify(big.slice(Math.max(0, at - 20), at + 20)) });
    const st = await c.B.hub.state();
    c.ok('too_long_not_sent', (st.checkpoints || []).some((x) => x.title === q2 && x.state === 'open'), 'the call is no longer open');
    await c.key('a', ['cmd']); await c.key('Backspace');
  }, { limit: 300000 });

// ============ Shift+Return in every message box (appended with the fix; Desk.swift NewLine and DeskField.keepsLines)
flow('shift-return-new-line', '2026-12-07 ("I noticed in Talk: shift+enter doesnt jump line, it just sends the message")',
  'in Talk\'s box, a session\'s chat box and a Back to you card\'s Say what\'s next box: a line typed, Shift+Return, a second line: the box holds both lines and has grown, nothing sent; Return sends them as one message with its line break (Talk\'s lead, the session\'s prompt), the box empty again',
  async (c) => {
    const one = 'Flow first line', two = 'and the second one';
    const both = `${one}\n${two}`;
    const fake = c.B.hub.fake;
    need(fake, 'no fake terminal state to read what the session got (attached?)');
    const sentTo = (project) => { const f = JSON.parse(fs.readFileSync(fake, 'utf8')); const sf = (f.workspaces || []).find((w) => w.title === project)?.surfaces?.[0]?.id; return (sf && f.prompts && f.prompts[sf] && f.prompts[sf].sent) || []; };
    // Into a box (`boxOf` finds it in a tree), as he clicks it, empty to start.
    const into = async (boxOf, cls, what) => {
      const t = need(await reveal(c, boxOf), `${what} is not drawn`);
      const box = need(boxOf(t), `${what} is not in sight`);
      for (let i = 0; i < 3; i++) { await c.press(box); const f = await c.focus(); if (f.field === cls) break; if (i === 2) throw new (f.keyWindow === false ? CheckError : AppError)(`${what}, clicked three times, kept no keyboard (${f.responder || 'nothing'} has it)`); await c.pump(300); }
      await clearBox(c);
      return box;
    };
    // A line, Shift+Return, a second line: both in the box, which is taller, and nothing sent.
    const twoLines = async (name, boxOf, cls, sent) => {
      const n0 = await sent();
      await c.type(one);
      await c.pump(200);
      const h1 = (boxOf(await c.tree()) || {}).h || 0;
      await c.key('Return', ['shift']);
      await c.type(two);
      await c.pump(300);
      const f = await c.focus();
      const h2 = (boxOf(await c.tree()) || {}).h || 0;
      c.ok(`${name}_holds_two_lines`, f.field === cls && f.words === both, { field: f.field, words: f.words });
      c.ok(`${name}_grew_a_line`, h2 >= h1 + 10, { oneLine: h1, twoLines: h2 });
      c.ok(`${name}_nothing_sent`, (await sent()) === n0, { before: n0, after: await sent() });
    };

    // Talk's box: its lead is given both lines as one message.
    await pressRow(c, 'Talk', { text: 'Talk', in: [90, 0, 300, 45] });
    await c.pump(500);
    for (let i = 0; i < 100; i++) { const tk = (await c.B.hub.state()).talk || {}; if (!(tk.talk && tk.talk.replying)) break; await c.pump(150); }
    const talkSaid = async () => (((((await c.B.hub.state()).talk || {}).talk || {}).messages) || []).filter((m) => m.kind === 'you').length;
    await into(talkBoxOf, 'DeskWrapField', 'Talk\'s box');
    await twoLines('talk', talkBoxOf, 'DeskWrapField', talkSaid);
    await c.shot('shift-return-talk-two-lines');
    await c.key('Return', [], null);
    let mine = null;
    for (let i = 0; i < 40 && !mine; i++) { const tk = ((await c.B.hub.state()).talk || {}).talk; mine = tk && (tk.messages || []).find((m) => m.kind === 'you' && m.text === both); if (!mine) await c.pump(150); }
    const ft = await c.focus();
    c.ok('talk_return_sends_both_lines', !!mine && ft.words === '' && ft.field === 'DeskWrapField', { arrived: !!mine, words: ft.words, field: ft.field });

    // A session's chat box: the session's prompt is given both lines as one message.
    await chatBox(c, 'reel-maker');
    const chatBoxOf = (tt) => tt.nodes.find((n) => n.s && n.c === 'DeskSayField' && n.vx > 700 && n.ph === 'Say it to the session, then Return') || null;
    await twoLines('chat', chatBoxOf, 'DeskSayField', async () => sentTo('reel-maker').length);
    const s0 = sentTo('reel-maker').length;
    await c.key('Return', [], null);
    let got = null;
    for (let i = 0; i < 60 && !got; i++) { const s = sentTo('reel-maker'); if (s.length > s0) got = s.slice(s0); else await c.pump(150); }
    const fc = await c.focus();
    c.ok('chat_return_sends_both_lines', !!got && got.length === 1 && got[0] === both && fc.words === '', { got, words: fc.words });

    // A Back to you card's Say what's next: the session is given both lines as one reply.
    // (reel-maker's, as back-to-you-card finds it: the box under its reply's words, in the Desk's column).
    await handBack(c, 'reel-maker', 'Flow: and the end titles?');
    await c.home();
    const said = 'The music is on the second track now.';
    const backBoxOf = (tt) => { const w = tt.nodes.find((n) => (n.t || '').includes(said) && n.h > 0 && n.x > 270 && n.x < 900); return w ? tt.nodes.find((n) => n.c === 'DeskSayField' && n.h > 0 && /^Say what's next/.test(n.ph || '') && n.y > w.y && n.y < w.y + 300) || null : null; };
    await into(backBoxOf, 'DeskSayField', 'a Back to you card\'s box');
    const b0 = sentTo('reel-maker').length;
    await twoLines('back', backBoxOf, 'DeskSayField', async () => sentTo('reel-maker').length);
    await c.key('Return', [], null);
    let back = null;
    for (let i = 0; i < 60 && !back; i++) { const s = sentTo('reel-maker'); if (s.length > b0) back = s.slice(b0); else await c.pump(150); }
    c.ok('back_return_sends_both_lines', !!back && back.length === 1 && back[0] === both, { got: back });
  });

flow('cards-in-chat-panel', '2026-12-07 ("style is all broken, and can\'t uncollapse the card (immediately collapses again)"; his screenshots: a pick cut at a fixed height, its words box over picture B, C out of reach, an ask\'s options empty pills under the box)',
  'a session asks a pick of three pictures and an ask with a long question and two options from its pane: folded, then pressed, the pick opens with its chat beside it and is still open 2 s later; in that chat\'s panel (560 points) each card lays out whole: every picture and option inside its card, its words box under them, never over one, each whole in sight once scrolled to with the wheel and a press at its middle landing on it, the question at the size the column draws it; picture C and the second option pressed there answer both',
  async (c) => {
    const pane = need(c.B.standIn && c.B.standIn.pane, 'no session pane on the board (garden-planner\'s stand-in)');
    const env = { RAVENRY_PANE: pane };
    const pq = 'Flow: which checker layout reads best?';
    const aq = "Flow: OK to drop the phone Live screen's extras? Following the read-only Live screen of your trace picture B, the phone's Live screen no longer has: its own message box in full screen (words go in the session's chat), the Slow / Not updating chip, the adjustable default height, copying a code block from it, and tapping a Claude menu's rows (a menu is a call on the Desk). The browser board keeps them all.";
    const k = await pickArrives(c, 'garden-planner', pq, ['A', 'B', 'C'], [], env);
    const ka = await asked(c, ['ask', aq, '--option', 'OK, drop them', '--option', 'Keep them on the phone'], aq, 'garden-planner', null, env);
    c.ok('asked_from_its_session', !!k.surfaceId && k.surfaceId === ka.surfaceId && k.surfaceId === `ravenry:${pane}`, { pick: k.surfaceId, ask: ka.surfaceId, pane });
    await c.home();
    await callDrawn(c, pq);
    await callDrawn(c, aq);

    // Read in the column alone (the chat's panel beside it draws the same call, full, with no fold of its own).
    const colFolded = (tt, q) => {
      const edge = (panelOf(tt) || { x: 1440 }).x;
      const rule = tt.nodes.find((n) => /^Seen, still waiting · \d+$/.test(n.t || '') && n.h > 0 && n.x < edge);
      const qs = tt.nodes.filter((n) => n.t === q && n.h > 0 && n.x >= 270 && n.x + n.w <= edge);
      return qs.length > 0 && !!rule && qs.every((n) => n.y > rule.y);
    };
    // Seen, left (scrolled away until it folds, the card being tall): folded under the rule. Pressed: open again with
    // its chat beside, and it stays open.
    await lookAt(c, pq, k.id);
    let left = false;
    for (let i = 0; i < 15 && !left; i++) { await c.scroll(560, 500, 8); await c.pump(500); left = colFolded(await c.tree(true), pq); }
    c.ok('folded_when_left', left, 'never folded under the seen rule');
    let t = need(await bringIntoSight(c, pq), 'the folded pick is not drawn');
    const n0 = await c.count('^Collapse it$');
    const o = await c.press(t.one(pq), { re: '^Collapse it$', anywhere: true, count: n0 + 1 }, { timeout: 4000 });
    c.ok('opened_again', o.ok, ms(o));
    await c.pump(2200);
    const t2 = await c.tree(true);
    const chatBeside = t2.nodes.some((n) => n.s && /: its chat$/.test(n.l || ''));
    // Open again in its place among the seen ones (under the rule), full: its band's "Collapse it" and its pictures.
    const fold2 = foldOf(t2, pq);
    const edge2 = (panelOf(t2) || { x: 1440 }).x;
    const pics = t2.nodes.filter((n) => n.c === 'DeskPickTile' && n.h > 0 && n.x + n.w <= edge2 && fold2 && n.y > fold2.y && n.y < fold2.y + 700).length;
    c.ok('still_open_after_2s', !!fold2 && pics === 3, { collapseIt: !!fold2, pictures: pics, chatBeside, log: o.ok ? null : o });

    // Its chat's panel (the press opened it; else its card's press does).
    if (!chatBeside) {
      const tt = need(await bringIntoSight(c, pq), 'the pick is not drawn');
      await c.press(tt.one(pq), { re: ': its chat$' }, { timeout: 4000 });
      await c.pump(1000);
    }
    t = await c.tree(true);
    const p = need(panelOf(t), 'no panel beside the column');
    const inP = (n) => n.x >= p.x - 1 && n.x + n.w <= p.x + p.w + 1;
    // Each card by what it holds (a squeezed card drew its question at no height): the pick's by its pictures, the
    // ask's by its question.
    const qOf = (tt, q) => tt.nodes.find((n) => n.t === q && inP(n));
    const cardIn = (tt, q) => {
      const inner = q === pq ? tt.nodes.find((n) => n.c === 'DeskPickTile' && inP(n)) : qOf(tt, q);
      return inner ? tt.ancestors(inner).find((a) => a.c === 'DeskPress' && a.h > 100 && inP(a)) || null : null;
    };
    const within = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
    const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const parts = (tt, q, cls) => { const cd = cardIn(tt, q); if (!cd) return null; const own = tt.nodes.filter((n) => n.h > 0 && tt.ancestors(n).includes(cd)); return { card: cd, choices: own.filter((n) => n.c === cls), box: own.find((n) => n.c === 'DeskSayBox') || null }; };
    const whole = (x, n) => {
      if (!x || !x.box || x.choices.length !== n) return { ok: false, why: x ? { choices: x.choices.length, box: !!x.box } : 'no card in the panel' };
      const inside = x.choices.every((v) => within(v, x.card)) && within(x.box, x.card);
      const under = x.box.y >= Math.max(...x.choices.map((v) => v.y + v.h)) - 0.5;
      const clear = x.choices.every((v) => !meets(v, x.box));
      return { ok: inside && under && clear, why: { inside, under, clear, card: [x.card.y, x.card.h], box: [x.box.y, x.box.h], choices: x.choices.map((v) => [v.y, v.h]) } };
    };
    const pw = whole(parts(t, pq, 'DeskPickTile'), 3);
    const aw = whole(parts(t, aq, 'DeskKeyRow'), 2);
    c.ok('panel_width_as_his', p.w >= 540 && p.w <= 600, p.w);
    c.ok('pick_whole_box_under_its_pictures', pw.ok, pw.why);
    c.ok('ask_whole_box_under_its_options', aw.ok, aw.why);
    // The long question wrapped at a call card's question size (18, as the column's cards draw it; its folded row's
    // one line is 16.5), never larger.
    const fontOf = (n) => (n && n.font ? Number(n.font.split(' ').pop()) : null);
    const colQ = t.nodes.find((n) => n.t === aq && n.h > 0 && n.x > 270 && n.x + n.w < p.x && t.ancestors(n).some((a) => a.c === 'DeskPress' && a.h > 150));
    const panQ = qOf(t, aq);
    c.ok('question_at_card_size', fontOf(panQ) === 18 && (!colQ || fontOf(colQ) === 18) && !!panQ && panQ.h > 40, { panel: panQ && [panQ.font, panQ.h], column: colQ && colQ.font });
    await c.shot('cards-in-chat-panel');

    // Each choice in sight whole once scrolled to (the wheel over the cards), a press at its middle landing on it.
    // Brought whole into sight with the wheel over the cards (their own scroll when they have one, else the card).
    const bring = async (pick) => {
      let n = null;
      for (let j = 0; j < 24; j++) {
        const tt = await c.tree(true);
        n = pick(tt);
        if (!n || (n.s && n.vh >= n.h - 1)) return n;
        const sc = tt.nodes.find((x) => x.c === 'DeskCallsScroll' && x.vh > 0 && inP(x));
        const cd = tt.ancestors(n).find((a) => a.c === 'DeskPress' && a.h > 100 && inP(a));
        const area = sc || (cd && cd.vh > 0 ? cd : p);
        const at = { x: area.vx + area.vw / 2, y: area.vy + area.vh / 2 };
        // Toward it, a line at a time once part of it shows (two lines could carry it past the other edge).
        await c.scroll(at.x, at.y, n.vh > 0 ? (n.vy > at.y ? 1 : -1) : (n.y + n.h / 2 > at.y ? 3 : -3));
        await c.pump(200);
      }
      return n;
    };
    const choice = (w, i) => (tt) => { const x = parts(tt, w === 'pick' ? pq : aq, w === 'pick' ? 'DeskPickTile' : 'DeskKeyRow'); return x && x.choices[i]; };
    const unreachable = [];
    for (const [w, i] of [['pick', 0], ['pick', 1], ['pick', 2], ['ask', 0], ['ask', 1]]) {
      const n = await bring(choice(w, i));
      if (!n || !(n.s && n.vh >= n.h - 1)) unreachable.push({ choice: `${w} ${i}`, shown: n ? [n.vh, n.h] : 'gone' });
    }
    c.ok('every_choice_in_sight', unreachable.length === 0, unreachable);
    // Picture C pressed (its row), then the ask's second option: both answered at the hub.
    const cTile = await bring(choice('pick', 2));
    const tc = await c.tree(true);
    const cRow = cTile && tc.nodes.find((n) => n.c === 'DeskKeyRow' && n.s && n.x >= cTile.x - 1 && n.y >= cTile.y - 1 && n.y + n.h <= cTile.y + cTile.h + 1);
    if (cRow) { await c.press(cRow); await c.pump(800); }
    const a2 = await bring(choice('ask', 1));
    if (a2 && a2.s) await c.press(a2);
    const done = async (q) => { for (let i = 0; i < 40; i++) { const all = await (await fetch(`${c.B.hub.url}/api/checkpoints?all=1`)).json(); const x = (all.checkpoints || []).find((y) => y.title === q); if (x && x.state !== 'open') return x; await c.pump(150); } return null; };
    const dp = await done(pq), da = await done(aq);
    c.ok('picture_c_pressed_answers_the_pick', !!dp && !!dp.answer && dp.answer.pick && dp.answer.pick.label === 'C', dp ? { state: dp.state, answer: dp.answer } : 'still open');
    c.ok('second_option_pressed_answers_the_ask', !!da && !!da.answer && (da.answer.choice === 1 || da.answer.option === 'Keep them on the phone'), da ? { state: da.state, answer: da.answer } : 'still open');
    await c.shot('cards-in-chat-panel-answered');
  }, { limit: 180000 });

flow('gate-confirm-in-place', '2026-12-09 ("Is the plan expecting me to do something?", "I\'ve already given both", "there\'s nothing to confirm?": a Plan gate its worker ticked in the file said only "Confirm or reopen it in the plan", and Open the plan led to no Confirm); PLAN-003',
  'a plan gate its worker ticked in the file (recipe-box\'s step 3): its card asks "The worker marked step 3 done. Is it?" over the step quoted, with Confirm and Reopen as rows, a box for what is missing and Open the plan as a link, never "Confirm or reopen it in the plan"; words typed in its box and Return reopen it (the gate open again in the brief, the words in its Log and typed into its session); ticked again, Open the plan lands on the project with the work in the panel, where Confirm passes it: the call gone from the Desk, the brief says you confirmed it, the plan on to step 4',
  async (c) => {
    const P = 'recipe-box', TITLE = 'Import the old recipes', ASK = 'The worker marked step 3 done. Is it?';
    const GATE = '- [?] Gate: Keep the old import format working?';
    const fake = need(c.B.hub.fake, 'no fake terminal state to type into (attached?)');
    const readFake = () => JSON.parse(fs.readFileSync(fake, 'utf8'));
    const writeFake = (f) => fs.writeFileSync(fake, JSON.stringify(f));
    const st0 = await c.B.hub.state();
    const folder = need(((st0.projects || []).find((x) => x.id === P) || {}).folder, `no folder for ${P}`);
    const bf = path.join(folder, 'BRIEF.md');
    const brief0 = fs.readFileSync(bf, 'utf8');
    need(brief0.includes(GATE), `${P}'s brief has no open gate to tick`);
    const sf = need((readFake().workspaces || []).find((w) => w.title === P)?.surfaces?.[0]?.id, `no terminal tab for ${P}'s session`);
    // Its session takes what is typed into its prompt (the fake terminal's prompt, its screen kept), as Claude Code's box.
    const f0 = readFake();
    const had = !!(f0.prompts && f0.prompts[sf]), screen0 = f0.screens && f0.screens[sf];
    if (!had) {
      const rule = '─'.repeat(100) + '\n❯';
      const s0 = String(screen0 || '');
      (f0.prompts = f0.prompts || {})[sf] = { body: (s0.lastIndexOf(rule) > 0 ? s0.slice(0, s0.lastIndexOf(rule)) : s0).replace(/\n+$/, '\n'), typed: '', footer: '  ? for shortcuts' };
      writeFake(f0);
    }
    const sentTo = () => ((readFake().prompts || {})[sf] || {}).sent || [];
    const now = new Date(), hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    // Its worker ticks the gate itself, with a Proof line under it, as the real one did.
    const tick = () => fs.writeFileSync(bf, fs.readFileSync(bf, 'utf8').replace(GATE, `- [x] Gate: Keep the old import format working?\n  - Proof: Flow: the six old recipes checked by the worker (${hm})`));
    const workNow = async () => ((await c.B.hub.state()).works || []).find((w) => w.project === P && w.title === TITLE) || null;
    const until = async (fn, n = 80) => { for (let i = 0; i < n; i++) { const w = await workNow(); if (w && fn(w)) return w; await c.pump(150); } return null; };
    const askIn = (t) => t.nodes.find((n) => n.t === ASK && n.h > 0 && n.x > 270 && n.x < 900);
    try {
      tick();
      const w1 = await until((w) => w.gate && w.gate.fileOnly === 'ticked');
      c.ok('hub_has_it_ticked_in_the_file', !!w1 && w1.gate.n === 3 && /Flow: the six old recipes/.test(w1.gate.proof || ''), w1 && w1.gate);
      if (!w1) return;
      await c.home();
      need(await reveal(c, askIn), `no card asking "${ASK}" on the Desk`);
      // Read whole, drawn or scrolled out of sight: in the full run its card lands at the column's foot, its rows under
      // the window's edge (0.1.142 gate run: the check read only what was in sight and found no rows).
      const t1 = await c.tree(true);
      const card = cardOf(t1, askIn(t1));
      const words = inCard(t1, card).map((n) => n.t || n.l).filter(Boolean);
      const rowsIn = (t, cd) => inCard(t, cd).filter((n) => n.c === 'DeskKeyRow').map((n) => n.t || n.l);
      c.ok('card_asks_what_the_worker_did', words.includes(ASK) && words.some((x) => /^Step 3: “Six recipes use the old format/.test(x)) && words.some((x) => /^Its proof: Flow: the six old recipes/.test(x)), words.slice(0, 14));
      c.ok('confirm_and_reopen_on_the_card', ['Confirm', 'Reopen'].every((r) => rowsIn(t1, card).some((x) => String(x).startsWith(r))), rowsIn(t1, card));
      c.ok('open_the_plan_kept_as_a_link', inCard(t1, card).some((n) => (n.t || n.l) === 'Open the plan' && n.c !== 'DeskKeyRow'), words);
      c.ok('never_points_to_the_plan_for_it', !words.some((x) => /Confirm or reopen it in the plan|Marked passed in the file/.test(x)), words);
      await c.shot('gate-confirm-in-place-card');
      // Reopen with words: typed in its box, Return.
      const missing = 'Flow: the six old recipes still have no units';
      // Its box brought into sight before it is pressed, as he scrolls to it.
      const boxIn = (t) => { const a = askIn(t); return a ? inCard(t, cardOf(t, a)).find((n) => n.c === 'DeskSayField') || null : null; };
      need(await reveal(c, boxIn), 'no box on the card');
      const box = boxIn(await c.tree(true));
      need(box && box.s, 'its box never came into sight');
      for (let i = 0; i < 3; i++) { await c.press(box); if ((await c.focus()).field === 'DeskSayField') break; await c.pump(300); }
      const before = sentTo().length;
      await c.type(missing);
      await c.key('Return', [], null);
      const w2 = await until((w) => w.gate && !w.gate.fileOnly);
      const b2 = fs.readFileSync(bf, 'utf8');
      c.ok('reopen_opens_the_gate_again', !!w2 && w2.gate.n === 3 && b2.includes(GATE) && b2.includes(`What is missing: ${missing}`), w2 && w2.gate);
      let got = null;
      for (let i = 0; i < 60 && !got; i++) { const s = sentTo(); if (s.length > before && s.slice(before).some((x) => x.includes(missing))) got = s.slice(before); else await c.pump(150); }
      c.ok('its_worker_gets_the_words', !!got, got || sentTo().slice(before));
      // Ticked again; Open the plan, then Confirm where it lands.
      tick();
      const w3 = await until((w) => w.gate && w.gate.fileOnly === 'ticked');
      c.ok('ticked_again', !!w3);
      if (!w3) return;
      await c.home();
      // Read once already, it comes back folded under Seen, still waiting (its question and the step on one line): a
      // press opens it again in place.
      const foldIn = (t) => t.nodes.find((n) => n.h > 0 && n.x > 270 && n.x < 900 && typeof n.t === 'string' && n.t.startsWith(ASK));
      const tf = need(await reveal(c, foldIn), 'its call never came back on the Desk');
      if (!askIn(tf)) { await c.press(foldIn(tf)); await c.pump(600); }
      // Opened again (its chat beside it, the call compact at its foot: a picture), Open the plan brought into sight.
      await c.shot('gate-confirm-in-place-chat');
      const planLink = (t) => { const a = askIn(t); return a ? inCard(t, cardOf(t, a)).find((n) => (n.t || n.l) === 'Open the plan') || null : null; };
      need(await reveal(c, planLink), 'its card never opened again with Open the plan');
      const link = planLink(await c.tree(true));
      need(link && link.s, 'its Open the plan never came into sight');
      await c.press(link);
      await c.pump(800);
      const t4 = await c.tree();
      const p4 = panelOf(t4);
      const conf = p4 && inside(t4, p4).find((n) => n.c === 'DeskKeyRow' && String(n.t || n.l).startsWith('Confirm'));
      c.ok('open_the_plan_lands_on_a_confirm', !!conf && wordsIn(t4, p4).includes(ASK), p4 ? wordsIn(t4, p4).slice(0, 16) : 'no panel');
      await c.shot('gate-confirm-in-place-panel');
      if (!conf) return;
      // Its chat (the panel's Chat): the call compact at its foot, its question and the two answers, no box of its own.
      const chatTab = inside(t4, p4).find((n) => n.c === 'DeskPress' && n.l === 'Chat');
      if (chatTab) {
        await c.press(chatTab);
        await c.pump(900);
        const t5 = await c.tree();
        const p5 = panelOf(t5);
        const w5 = p5 ? wordsIn(t5, p5) : [];
        const rows5 = p5 ? inside(t5, p5).filter((n) => n.c === 'DeskKeyRow').map((n) => n.t || n.l) : [];
        c.ok('compact_in_its_chat', w5.includes(ASK) && rows5.length === 2 && !w5.some((x) => /^Its proof:|^Or say what is missing/.test(x)), { words: w5.slice(-12), rows: rows5 });
        await c.shot('gate-confirm-in-place-chat-tab');
        const det = inside(t5, p5).find((n) => n.c === 'DeskPress' && n.l === 'Details');
        if (det) { await c.press(det); await c.pump(700); }
      }
      const t6 = await c.tree();
      const conf6 = inside(t6, panelOf(t6)).find((n) => n.c === 'DeskKeyRow' && String(n.t || n.l).startsWith('Confirm'));
      await c.press(conf6 || conf);
      const w5 = await until((w) => !w.gate || !w.gate.fileOnly);
      const b5 = fs.readFileSync(bf, 'utf8');
      c.ok('confirm_passes_it', !!w5 && !w5.gate && (w5.plan || {}).current === 4 && /you confirmed the gate "Keep the old import format working\?", marked passed in the file/.test(b5), w5 && { gate: w5.gate, plan: w5.plan && w5.plan.current });
      await c.home();
      await c.pump(600);
      const t7 = await c.tree(true);
      c.ok('call_gone_from_the_desk', !foldIn(t7), 'its call still drawn');
    } finally {
      fs.writeFileSync(bf, brief0);
      if (!had) { const f = readFake(); if (f.prompts) delete f.prompts[sf]; if (screen0 != null) f.screens[sf] = screen0; writeFake(f); }
    }
  }, { limit: 120000 });

flow('desk-holds-its-place', '2026-12-08 (found fixing a flaky check, 3139ec81: a Back to you arriving at the top of Your calls pushed the pick being read 265 points down, under the Trace bar); DESK-036, docs/NAVIGATION.md "The Desk\'s column holds its place"',
  'a call read in the middle of the column (scrolled there with the wheel, its question 250 to 600 points down the window, words typed in its box as he answers it, so the column never goes up by itself): a new call asked, then a session handing back (its card leaving Your calls while it works, then back at the top as Back to you), each above it, never move its question more than 4 points, read every 300 ms through each arrival',
  async (c) => {
    const q = 'Flow: hold this card where it is?';
    await arrive(c, 'rain-gauge', q, ['Hold it', 'Let it move']);
    // Three newer calls above it, so the column is scrolled with it in the middle (never at its top, where a call
    // arriving shows in place when nothing read is pushed out of sight).
    for (const [p, x] of [['quiz-night', 'Flow: a quiz call above it?'], ['star-chart', 'Flow: a star call above it?'], ['quiz-night', 'Flow: one more call above it?']]) await arrive(c, p, x, ['Yes', 'No']);
    await c.home();
    await callDrawn(c, q);
    const tr = need(await reveal(c, (tt) => qIn(tt, q), { top: 330, bottom: 530, ok: (n) => n.s && n.vy >= 250 && n.vy <= 600 }), `the call "${q}" never came to the middle of the column`);
    // Words typed in its box, as he answers it: the column never goes up by itself to a call above while a box holds
    // words not sent (desk-new-above-marker: still, or an empty box, it does).
    const qr = qIn(tr, q);
    await c.press(need(inCard(tr, cardOf(tr, qr)).find((n) => n.s && n.c === 'DeskSayField' && n.vy > qr.vy), 'the call read has no box in sight'));
    await c.type('Flow: an answer on its way');
    // Where it settles (two reads 300 ms apart at the same place), then every read until `done` holds and 1.5 s after.
    const settled = async () => { let last = null; for (let i = 0; i < 14; i++) { const n = qIn(await c.tree(true), q); if (n && last && Math.abs(n.y - last.y) < 0.5) return n; last = n; await c.pump(300); } return last; };
    const y0 = need(await settled(), 'its question is not drawn').y;
    const watch = async (done, ms) => {
      const ys = [];
      let ok = false, after = null;
      const t0 = Date.now();
      while (Date.now() - t0 < ms && (after == null || Date.now() < after)) {
        const t = await c.tree(true);
        const n = qIn(t, q);
        ys.push(n ? Math.round(n.y) : null);
        if (!ok && done(t, Date.now() - t0)) { ok = true; after = Date.now() + 1500; }
        await c.pump(300);
      }
      return { ok, ys, worst: Math.max(...ys.map((y) => (y == null ? Infinity : Math.abs(y - y0)))) };
    };
    const q2 = 'Flow: a new call above the one read?';
    await arrive(c, 'quiz-night', q2, ['Yes', 'No']);
    const a = await watch((t) => { const n2 = qIn(t, q2), n = qIn(t, q); return !!n2 && !!n && n2.y < n.y; }, 10000);
    if (!a.ok) throw new CheckError(`the new call "${q2}" was never drawn above it`);
    c.ok('new_call_above_keeps_it_in_place', a.worst <= 4, { at: Math.round(y0), read: a.ys });
    // reel-maker hands back: its card goes while it works, then comes back new at the top (the bug's own arrival).
    const said = 'The music is on the second track now.';
    const back = (t) => t.nodes.find((n) => n.h > 0 && n.x > 270 && n.x < 900 && (n.t || '').includes(said));
    await handBack(c, 'reel-maker', 'Flow: and the closing shot?');
    // Its turn ends 1.5 s after the line (desk-fixture.mjs deskReact): read 4 s at least, its going and its coming back.
    const b = await watch((t, el) => { const r = back(t), n = qIn(t, q); return el >= 4000 && !!r && !!n && r.y < n.y; }, 14000);
    if (!b.ok) throw new CheckError('reel-maker\'s Back to you card never came back above it');
    c.ok('back_to_you_above_keeps_it_in_place', b.worst <= 4, { at: Math.round(y0), read: b.ys });
    await c.shot('desk-holds-its-place');
    // Its words taken out again (the box empty, as the board had it).
    await c.key('a', ['cmd']);
    await c.key('Backspace');
  }, { limit: 150000 });

flow('desk-new-above-marker', 'the new-above picture B (picked 2026-12-08: "the Your calls head stays at the top while you are in your calls; its count goes to 6 and says 1 new above; a click goes up"); up by itself (2026-12-16: "when a new card appears the desk doesnt scroll back up, so I miss most cards because I don\'t see them"); docs/NAVIGATION.md "The Desk\'s column holds its place"',
  'a call read in the middle of a full column: Your calls\' head pinned at the column\'s top ("Your calls · N", Updates at its right); still for 5 s, a new call arriving above, out of sight, comes into sight by itself within 2 s (the column scrolls up to it), the panel beside keeping its own scroll; a key just pressed on the Desk, the column stays, "1 new above ↑" on that head ("· notes-app" after it for a call of a project), its count one more, and it goes up once he has been still 5 s; the read call\'s empty box pressed and left, it goes up once he has been still 5 s all the same; words typed in it and not sent, nothing moves however long, and a press on the words brings that call into sight under the head at once, the words gone; read below Your calls, the pinned head is that section\'s and a call arriving above is said on it',
  async (c) => {
    const q = 'Flow: read this one while a call comes above?';
    await arrive(c, 'rain-gauge', q, ['Read on', 'Go up']);
    for (const [p, x] of [['star-chart', 'Flow: a star call over it?'], ['reel-maker', 'Flow: a reel call over it?'], ['star-chart', 'Flow: one more over it?']]) await arrive(c, p, x, ['Yes', 'No']);
    await c.home();
    await callDrawn(c, q);
    const toMiddle = async () => need(await reveal(c, (tt) => qIn(tt, q), { top: 330, bottom: 530, ok: (n) => n.s && n.vy >= 250 && n.vy <= 600 }), `the call "${q}" never came to the middle of the column`);
    await toMiddle();
    await c.pump(600);
    // The head pinned at the column's top: its words on one row, under the top bar, the column under it.
    const COL_X = 270, TOP = 64;
    const pinned = (t) => {
      const heads = t.nodes.filter((n) => n.s && n.c !== 'NSView' && n.vx >= COL_X && n.vx < 700 && n.vy > TOP && n.vy < 140 && /^(Your calls|Ready to accept|Done today|Being checked|Sent back|Moving|Working|Waiting on others|Idle)$/.test(n.t || ''));
      const h = heads.sort((a, b) => a.vy - b.vy)[0];
      if (!h) return null;
      const row = t.nodes.filter((n) => n.s && n.t && n.vx >= COL_X && Math.abs(n.vy + n.vh / 2 - (h.vy + h.vh / 2)) <= 8);
      const words = row.sort((a, b) => a.vx - b.vx).map((n) => n.t);
      return { head: h.t, y: Math.round(h.vy), words, mark: row.find((n) => /^\d+ new above$/.test(n.t)) || null };
    };
    const p0 = pinned(await c.tree(true));
    c.ok('your_calls_head_pinned_at_the_top', !!p0 && p0.head === 'Your calls' && /^· \d+$/.test(p0.words[1] || '') && p0.words.some((w) => /Updates/.test(w)) && !p0.mark, p0);
    const n0 = p0 ? num(p0.words[1]) : null;
    // A call's question where it is drawn now (null: not drawn), and in sight in the column under the head.
    const at = (t, x) => { const n = qIn(t, x); return n ? { s: !!n.s, vy: Math.round(n.vy) } : null; };
    const inSight = (n) => !!n && n.s && n.vy >= 100 && n.vy <= 600;
    // Reads every 150 ms from `t0` until `done(read)` or `ms`: each with the read card's and the new call's place.
    const watch = async (x, t0, ms, done) => {
      const reads = [];
      while (Date.now() - t0 < ms) {
        const t = await c.tree(true);
        const p = pinned(t);
        const r = { at: Date.now() - t0, q: at(t, q), x: at(t, x), mark: !!(p && p.mark) };
        reads.push(r);
        if (done(r)) break;
        await c.pump(150);
      }
      return reads;
    };
    // Still: the panel open beside (a press on the call read), then 5.5 s with nothing touched; a call arrives above.
    const tq = await c.tree(true);
    await c.press(need(qIn(tq, q), 'the call read is not drawn'));
    await c.pump(800);
    const tp = await c.tree(true);
    const panel = need(panelOf(tp), 'no panel beside the column after a press on the call read');
    const panelWords = (t) => inside(t, panel).filter((n) => n.t && n.vh > 4).sort((a, b) => a.vy - b.vy).slice(0, 8).map((n) => `${n.t}@${Math.round(n.vy)}`);
    const pw0 = panelWords(tp);
    const touchedAt = Date.now();
    await c.pump(5500);
    const q2 = 'Flow: a call above, out of sight?';
    await arrive(c, 'notes-app', q2, ['Yes', 'No']);
    // From the hub having it: drawn above, out of sight (the read card held), then in sight by itself.
    const t2 = Date.now();
    const r2 = await watch(q2, t2, 6000, (r) => inSight(r.x) && !r.mark);
    const last2 = r2[r2.length - 1];
    const tp2 = await c.tree(true);
    c.ok('still_new_call_comes_into_sight_by_itself', inSight(last2.x) && last2.at <= 2000 && !last2.mark, { still: Math.round((t2 - touchedAt) / 100) / 10, first: r2[0], last: last2 });
    c.ok('panel_keeps_its_own_scroll', pw0.length > 2 && JSON.stringify(panelWords(tp2)) === JSON.stringify(pw0), { before: pw0, after: panelWords(tp2) });
    await c.shot('desk-new-above-up-by-itself');
    await c.key('Escape');
    await c.pump(500);
    // A key just pressed on the Desk (Esc, nothing open to close; the check's wheel goes to the window itself, past the
    // app's ears, where his goes through the app as a key does): the column stays, the words on the pinned head, then
    // up once he has been still 5 s.
    await toMiddle();
    await c.pump(300);
    await c.key('Escape');
    const tw = Date.now();
    await c.pump(300);
    const qy = at(await c.tree(true), q);
    const q3 = 'Flow: a call above while you are at it?';
    await arrive(c, 'notes-app', q3, ['Yes', 'No']);
    const w3 = await c.wait({ text: '1 new above' }, 4500);
    const tw3 = await c.tree(true);
    const p3 = pinned(tw3);
    const n3 = qIn(tw3, q3);
    // The name after the words is the call's project as its card says it (this board's asks from a folder it does not
    // know: "no project", which is said by no name at all).
    const named = (p) => p.words.filter((w) => /^· [a-z]/.test(w));
    const cardProject = tw3.nodes.find((n) => n.t === 'notes-app' && n.x > 270 && n.y > (n3 ? n3.y - 120 : 0) && n.y < (n3 ? n3.y : 0)) ? 'notes-app' : null;
    const q3y = at(tw3, q);
    c.ok('new_above_said_on_the_pinned_head', w3.ok && Date.now() - tw < 5000 && !!p3 && p3.head === 'Your calls' && num(p3.words[1]) === n0 + 2 && !!p3.mark && JSON.stringify(named(p3)) === JSON.stringify(cardProject ? [`· ${cardProject}`] : []) && p3.words.includes('↑') && p3.words.some((w) => /Updates/.test(w)) && (!n3 || !n3.s) && !!qy && !!q3y && Math.abs(q3y.vy - qy.vy) <= 4,
      { waited: ms(w3), p3, q3: n3 && { s: n3.s, vy: n3.vy }, read: [qy, q3y] });
    await c.shot('desk-new-above-marker');
    const r3 = await watch(q3, tw, 9000, (r) => inSight(r.x) && !r.mark);
    const moved3 = r3.find((r) => !r.q || Math.abs(r.q.vy - qy.vy) > 4);
    const last3 = r3[r3.length - 1];
    c.ok('after_a_key_waits_5s_then_goes_up', !!moved3 && moved3.at >= 4700 && inSight(last3.x) && last3.at <= 7500 && !last3.mark, { moved: moved3, last: last3 });
    await c.shot('desk-new-above-up-after-the-quiet');
    // Read below Your calls (a key just pressed, so it waits): the column wheeled down until the head pinned is another
    // section's.
    let pb = null;
    for (let i = 0; i < 80; i++) {
      pb = pinned(await c.tree(true));
      if (pb && pb.head !== 'Your calls') break;
      await c.scroll(560, 500, 25);
      await c.pump(120);
    }
    need(pb && pb.head !== 'Your calls', 'the column never came below Your calls');
    await c.pump(600);
    await c.key('Escape');
    const q6 = 'Flow: and a call while you read below?';
    await arrive(c, 'notes-app', q6, ['Yes', 'No']);
    const w6 = await c.wait({ text: '1 new above' }, 4500);
    const p6 = pinned(await c.tree(true));
    c.ok('below_your_calls_said_on_that_sections_head', w6.ok && !!p6 && p6.head === pb.head && !!p6.mark && p6.words.includes('↑'), { section: pb.head, p6 });
    await c.shot('desk-new-above-below');
    const r6 = await c.press(need(p6 && p6.mark, 'no "1 new above" on the section\'s head'), { text: '1 new above', gone: true }, { timeout: 3000 });
    await c.pump(300);
    const q6n = qIn(await c.tree(true), q6);
    c.ok('below_press_goes_up_to_the_call', r6.ok && !!q6n && q6n.s && q6n.vy >= 100 && q6n.vy <= 600, { ms: ms(r6), q6: q6n && { s: q6n.s, vy: Math.round(q6n.vy) } });
    // The call read in the middle, its box in sight (opened again in place first when it folded under "Seen, still
    // waiting" once it went out of sight, its chat beside it closed again), as he comes back to answer it.
    const readBox = async () => {
      let tb = await toMiddle();
      let qb = qIn(tb, q);
      if (!inCard(tb, cardOf(tb, qb)).some((n) => n.s && n.c === 'DeskSayField')) {
        await c.press(qb);
        await c.pump(700);
        await c.key('Escape');
        await c.pump(400);
        tb = await toMiddle();
        qb = qIn(tb, q);
      }
      return need(inCard(tb, cardOf(tb, qb)).find((n) => n.s && n.c === 'DeskSayField' && n.vy > qb.vy), 'the call read has no box in sight');
    };
    // Its empty box pressed, then nothing: an empty box with the keyboard holds nothing once he is still 5 s (a box
    // keeps the keyboard until another takes it: one pressed and left would hold the Desk for good). Its card may go
    // out of sight, and fold as left with its box.
    await c.press(await readBox());
    const te = Date.now();
    await c.pump(200);
    const kbe = await c.focus();
    const q4 = 'Flow: a call above an empty box?';
    await arrive(c, 'notes-app', q4, ['Yes', 'No']);
    const w4 = await c.wait({ text: '1 new above' }, 4500);
    const r4 = await watch(q4, te, 9000, (r) => inSight(r.x) && !r.mark);
    const moved4 = r4.find((r) => !r.q || !r.q.s);
    const last4 = r4[r4.length - 1];
    const kb4 = await c.focus();
    c.ok('an_empty_box_with_the_keyboard_goes_up_once_still', w4.ok && !!kbe && kbe.field === 'DeskSayField' && !!moved4 && moved4.at >= 4700 && inSight(last4.x) && last4.at <= 7500,
      { kbe: kbe && kbe.field, kb4: kb4 && kb4.field, moved: moved4, last: last4 });
    await c.shot('desk-new-above-empty-box-goes-up');
    // Words typed in it, not sent: nothing moves however long; the words on the head still go up at once.
    await c.press(await readBox());
    await c.pump(200);
    await c.type('Flow: not sent yet');
    const tk = Date.now();
    const kb = await c.focus();
    const qky = at(await c.tree(true), q);
    const q5 = 'Flow: a call above while you type?';
    await arrive(c, 'notes-app', q5, ['Yes', 'No']);
    const w5 = await c.wait({ text: '1 new above' }, 10000);
    const r5 = await watch(q5, tk, 7500, () => false);
    const kb5 = await c.focus();
    c.ok('a_box_with_words_not_sent_never_moves_it', w5.ok && !!qky && r5.length > 15 && r5.every((r) => !!r.q && Math.abs(r.q.vy - qky.vy) <= 4 && !inSight(r.x)) && r5[r5.length - 1].mark && !!kb && kb.field === 'DeskSayField' && kb.words === 'Flow: not sent yet' && !!kb5 && kb5.words === kb.words && Math.abs(kb5.y - kb.y) <= 4,
      { kb: kb && { f: kb.field, w: kb.words }, kb5: kb5 && { w: kb5.words, y: kb5.y }, read: qky, reads: r5.length, moved: r5.find((r) => !r.q || Math.abs(r.q.vy - qky.vy) > 4) || null, last: r5[r5.length - 1] });
    // The press: up to the call, in sight under the head; the words gone (the box keeps the keyboard and its words).
    const p5 = pinned(await c.tree(true));
    const r = await c.press(need(p5 && p5.mark, 'no "1 new above" drawn'), { text: '1 new above', gone: true }, { timeout: 3000 });
    await c.pump(300);
    const t6 = await c.tree(true);
    const q5n = qIn(t6, q5);
    const p7 = pinned(t6);
    c.ok('press_goes_up_to_the_call_words_gone', r.ok && !!q5n && q5n.s && q5n.vy >= 100 && q5n.vy <= 600 && !(p7 && p7.mark), { ms: ms(r), q5: q5n && { s: q5n.s, vy: Math.round(q5n.vy) }, p7 });
    await c.shot('desk-new-above-gone-up');
    // Its words taken out again (the box empty, as the board had it).
    await c.key('a', ['cmd']);
    await c.key('Backspace');
  }, { limit: 180000 });

// ============ after a restart (the restart picture C)
/**
 * A board of this flow's own after a restart (restart-fixture.mjs): its own ravenryd, a demo hub whose running file is
 * from an older boot (four sessions stopped, paper-boat mid-turn), the stand-ins that resume them, and the app's
 * environment on it (its own settings, Open on: Desk). The check's board is never touched.
 */
async function restartFlowBoard(c) {
  const dir = path.join(c.T, 'rb');
  const run = path.join(dir, 'r'), user = path.join(dir, 'u'), state = path.join(dir, 's'), desktop = path.join(dir, 'd');
  for (const x of [run, user, state, desktop]) fs.mkdirSync(x, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
  fs.writeFileSync(path.join(user, '.zshenv'), 'skip_global_compinit=1\n');
  fs.writeFileSync(path.join(desktop, 'settings.json'), JSON.stringify({ version: 1, openOn: 'desk' }));
  const env = { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: run, RAVENRY_STATE_DIR: state, RAVENRY_DESKTOP_DATA: desktop };
  const daemon = spawn(c.B.RD, ['serve'], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(dir, 'daemon.log'), 'w')] });
  let sock = null;
  for (let i = 0; !sock; i++) {
    const f = fs.readdirSync(run).find((n) => /^ravenryd-.+\.sock$/.test(n));
    if (f) sock = path.join(run, f);
    else { if (i > 200) { daemon.kill(); throw new CheckError('the restart board\'s daemon did not start'); } await c.sleep(50); }
  }
  const R = restartBoard({ dir, rd: c.B.RD });
  const app = path.resolve(c.B.RD, '..', '..', '..');
  const pkgHub = path.join(app, 'Contents', 'Resources', 'hub');
  let hub = null;
  const stop = () => {
    try { hub?.stop(); } catch { /* gone */ }
    try { daemon.kill(); } catch { /* gone */ }
    // The stand-ins it resumed, in its daemon's panes: every process whose command line names its folder.
    try {
      for (const line of execFileSync('/bin/ps', ['-A', '-o', 'pid=,command='], { encoding: 'utf8' }).split('\n')) {
        const m = line.trim().match(/^(\d+) (.*)$/);
        if (m && m[2].includes(dir) && Number(m[1]) !== process.pid) { try { process.kill(Number(m[1]), 'SIGTERM'); } catch { /* gone */ } }
      }
    } catch { /* none */ }
  };
  try {
    hub = await startDemoHub({ dir: path.join(dir, 'hub'), port: await freePort(), ...(fs.existsSync(path.join(pkgHub, 'server', 'index.mjs')) ? { hubDir: pkgHub } : {}),
      runtime: run, extra: R.extra, env: { RAVENRY_SSH: '/usr/bin/false', ...R.env }, prepare: R.prepare });
    for (let i = 0; i < 100 && !(await hub.state()).restart; i++) await c.sleep(150);
  } catch (e) { stop(); throw e; }
  return { hub, R, on: { sock, env: { ...env, RAVENRY_HUB_URL: hub.url, RAVENRY_MAC_HUB_HOME: hub.home, RAVENRY_MAC_EVENTS_LOG: path.join(dir, 'events.log') } }, stop };
}

flow('restart-call-on-desk', 'the restart picture C (picked C, 2026-12-07); SESS-053, 8958f34b',
  'after a restart the app opens on the Desk with the restart first of Your calls ("Restart", "4 sessions stopped", the question, "paper-boat (mid-turn), notes-app, harbour-light, garden-planner", Resume all 4, Review, Dismiss), no Start page framed; Review opens the whole card in the panel; Resume all 4 turns the call into its answered line, "Resuming n of 4" then "All 4 back"',
  async (c) => {
    if (c.attached) throw new CheckError('needs a board of its own after a restart: not on an attached app');
    const RB = await restartFlowBoard(c);
    try {
      await c.quit();
      await c.launch([], RB.on);
      const r0 = await c.wait({ re: '^Resume the sessions that were running before the restart\\?$' }, 30000);
      await c.pump(800);
      let t = await c.tree();
      const { main } = await c.places(t);
      c.ok('desk_in_front', r0.ok && onDesk(t) && !t.nodes.some((n) => n.s && ['TerminalView', 'StartView'].includes(n.c)), `waited ${ms(r0)} ms; ${oldBoard(t).join(',')}`);
      // No Start page framed in the Desk: no "‹ Desk" head over a page in its main area.
      c.ok('no_framed_start_page', !t.nodes.some((n) => n.s && n.vx > 260 && n.vy < 130 && /^(‹ ?)?(Desk|Back to the Desk)$/.test((n.t || n.l || '').replace(/\s+/g, ' ').trim())) && !t.one(/^Start a session$|^New session$/, { in: main }), '');
      // First of Your calls, as drawn: the topmost card's band.
      const cs = cards(t).sort((a, b) => a.band.vy - b.band.vy);
      c.ok('restart_first_of_your_calls', cs.length >= 1 && /^Restart, 4 sessions stopped$/.test(cs[0].kind), cs.map((x) => x.kind));
      const head = t.nodes.find((n) => n.s && /^Your calls, \d+$/.test(n.l || ''));
      const top = num((t.one(/^\d+ calls? waits? for you$/) || {}).t);
      c.ok('counted_with_the_calls', !!head && num(head.l) === cs.length && top === cs.length, { head: head && head.l, top, cards: cs.length });
      const band = cs[0] && cs[0].band;
      const inCall = band ? { x: band.vx, y: band.vy, w: band.vw, h: 220 } : main;
      const words = t.texts(inCall);
      c.ok('call_words', words.includes('Restart') && words.includes('Resume the sessions that were running before the restart?') && words.includes('paper-boat (mid-turn), notes-app, harbour-light, garden-planner'), words.slice(0, 10));
      const btn = (w, box) => t.find(w, { in: box }).find((n) => n.c === 'RButton') || t.find(w, { in: box })[0] || null;
      c.ok('call_buttons', !!btn('Resume all 4', inCall) && !!btn('Review', inCall) && !!btn('Dismiss', inCall), words.filter((w) => /^(Resume|Review|Dismiss)/.test(w)));
      // The blue of its kind and ring, as drawn.
      const kind = t.find('Restart', { in: inCall })[0];
      const px = kind ? await c.sample(kind) : null;
      c.ok('kind_in_blue', !!px && /^#/.test(px.mean || '') && parseInt(px.mean.slice(5, 7), 16) > parseInt(px.mean.slice(1, 3), 16) + 20, px && px.mean);
      await c.shot('restart-call');
      // Review: the whole card in the panel.
      const rv = await c.press(btn('Review', inCall), { text: '4 sessions were running before the restart' }, { timeout: 3000 });
      c.time('review panel', ms(rv));
      t = await c.tree();
      const p = panelOf(t);
      const pw = p ? wordsIn(t, p) : [];
      // Each drawn as its words or its control's title, in the panel's box.
      const inP = (tt, box, w) => (box ? tt.find(w, { in: { x: box.vx, y: box.vy, w: box.vw, h: box.vh } }).length : 0);
      const projects = ['paper-boat', 'notes-app', 'harbour-light', 'garden-planner'];
      c.ok('review_opens_the_card_in_the_panel', rv.ok && !!p && inP(t, p, '4 sessions were running before the restart') > 0 && projects.every((x) => inP(t, p, x) > 0) && inP(t, p, 'Resume') >= 4
        && inP(t, p, 'Mid-turn') > 0 && inP(t, p, 'Resume all 4') > 0 && inP(t, p, 'Dismiss') > 0, { resume: inP(t, p, 'Resume'), words: pw.slice(0, 20) });
      await c.shot('restart-review');
      // Resume all 4 on the call (in the column, not the panel's): its answered line in its place.
      t = await c.tree();
      const colAll = t.find('Resume all 4').filter((n) => !p || n.vx + n.vw < p.vx).find((n) => n.c === 'RButton') || t.find('Resume all 4').filter((n) => !p || n.vx + n.vw < p.vx)[0];
      if (!colAll) throw new CheckError('the call\'s Resume all 4 is not drawn');
      const ra = await c.press(colAll, { re: '^Resuming [1-4] of 4$' }, { timeout: 5000 });
      c.time('answered line', ms(ra));
      t = await c.tree();
      c.ok('call_turns_into_its_answered_line', ra.ok && !cards(t).some((x) => /^Restart, /.test(x.kind)) && !!t.one(/^Resuming [1-4] of 4$/), cards(t).map((x) => x.kind));
      await c.shot('restart-resuming');
      const back = await c.wait({ text: 'All 4 back' }, 90000);
      t = await c.tree();
      const pb = panelOf(t);
      c.ok('all_4_back', back.ok && (!pb || (inP(t, pb, 'Back') >= 4 && inP(t, pb, 'Show') >= 4 && inP(t, pb, 'Resume') === 0)), pb ? { back: inP(t, pb, 'Back'), show: inP(t, pb, 'Show'), resume: inP(t, pb, 'Resume') } : 'no panel');
      c.ok('desk_still_in_front', onDesk(t) && !t.nodes.some((n) => n.s && n.c === 'TerminalView'), oldBoard(t));
      await c.shot('restart-all-back');
    } finally {
      // The next flow starts the app again on the check's board.
      await c.quit();
      RB.stop();
    }
  }, { noHome: true, limit: 240000 });

flow('secret-keeps-what-is-typed', '2026-12-09 ("When writting inside a credential card input, clicking anywhere empties the input"); PANEL-019',
  'a `ravenry secret` card on the Desk (a throwaway value for a harmless program that writes only its length and the start of its SHA-256): part of it typed in the card\'s field, then a press on another call, on the column between cards, on the sidebar\'s Desk row, on Your calls\' head and on the head pinned at the column\'s top, each time the field (its card opened again in place when it folded) still holding what was typed, its count said; the rest typed and Return: the program got exactly that value, and the value is in no file of the test board (the hub\'s state, drafts and logs, the daemon\'s, the app\'s log) nor on the pasteboard',
  async (c) => {
    const value = `flow-${crypto.randomBytes(6).toString('hex')}`;
    const head = value.slice(0, 7), rest = value.slice(7);
    const out = path.join(c.T, 'flow-secret.out');
    fs.rmSync(out, { force: true });
    // What the program says it got: the length and the first 16 hex of its SHA-256, never the value.
    const said = (v) => `len ${[...v].length} sha ${crypto.createHash('sha256').update(v).digest('hex').slice(0, 16)}`;
    const program = `printf "len %s sha %s\\n" "\${#FLOW_SECRET}" "$(printf %s "$FLOW_SECRET" | shasum -a 256 | cut -c1-16)" > '${out}'`;
    const q = 'Flow: the check token for the deploy?';
    // (The daemon's socket before the program: what asked() adds after it is the program's own $0 and $1.)
    const cp = await asked(c, ['secret', q, '--env', 'FLOW_SECRET', '--socket', c.B.sock, '--', 'sh', '-c', program], q, 'tea-timer');
    const q2 = 'Flow: another call beside the secret one?';
    await arrive(c, 'quiz-night', q2, ['Yes', 'No']);
    await c.home();
    const qs = (cp.words && cp.words.head) || q;
    await callDrawn(c, qs);
    // Its field and the count beside it, in its card in the column; its card opened again in place when it folded.
    const fieldIn = (tt) => inCard(tt, cardOf(tt, qIn(tt, qs))).find((n) => n.c === 'NSSecureTextField' || (n.c === 'NSTextField' && n.edit && /^Paste or type/.test(n.l || '')));
    const countIn = (tt) => inCard(tt, cardOf(tt, qIn(tt, qs))).find((n) => /^\d+ characters?$/.test(n.t || ''));
    // (Brought to the middle of the column, clear of the head pinned at its top.)
    const middle = { top: 330, bottom: 530, ok: (n) => n.s && n.vh >= n.h - 1 && n.vy >= 200 && n.vy <= 700 };
    const secretField = async () => {
      for (let i = 0; i < 2; i++) {
        const t = await reveal(c, (tt) => qIn(tt, qs), middle);
        if (!t) return null;
        if (fieldIn(t)) return reveal(c, fieldIn, middle);
        await c.press(qIn(t, qs), null);
        await c.pump(700);
      }
      return reveal(c, fieldIn, middle);
    };
    const holds = async (what, n) => {
      const t = await secretField();
      const f = t && fieldIn(t), k = t && countIn(t);
      c.ok(`kept_after_${what}`, !!f && f.t === head && !!k && k.t === `${head.length} characters`, f ? `${(f.t || '').length} characters in the field, its count "${k ? k.t : 'none'}"` : 'its field is not drawn');
      return t;
    };
    let t = need(await secretField(), `no field in the secret's card "${qs}"`);
    await c.press(fieldIn(t));
    const f0 = await c.focus();
    // The secret's fields drawn (where, in sight, with the keyboard), said when a press on one gives it none.
    const fieldsDrawn = async () => (await c.tree(true)).nodes.filter((n) => n.c === 'NSSecureTextField').map((n) => ({ x: n.x, y: n.y, s: n.s, kb: !!n.kb }));
    if (!/SecureTextField/.test(f0.field || '')) throw new AppError(`its field was clicked at ${JSON.stringify(mid(fieldIn(t)))} and the keyboard went to ${f0.field || f0.responder || 'nothing'}; its fields: ${JSON.stringify(await fieldsDrawn())}`);
    const r0 = await c.type(head);
    c.ok('typed', r0.words === head, `${(r0.words || '').length} characters`);
    // A press on another call (the selection moves to it: the secret's card may fold, seen and left).
    t = need(await bringIntoSight(c, q2), 'the other call is not drawn');
    await c.press(qIn(t, q2));
    await c.pump(700);
    await holds('a_press_on_another_call');
    await c.key('Escape');
    // The column between cards (else its margin left of the cards).
    t = await c.tree(true);
    const cardsNow = t.nodes.filter((n) => n.s && n.c === 'DeskPress' && n.h > 100 && n.vx > 270 && n.vx < 400).sort((a, b) => a.vy - b.vy);
    let gap = null;
    for (let i = 1; i < cardsNow.length && !gap; i++) { const a = cardsNow[i - 1], b = cardsNow[i]; if (b.vy - (a.vy + a.vh) >= 6 && b.vy < 820) gap = { x: a.vx + 40, y: Math.round((a.vy + a.vh + b.vy) / 2) }; }
    await c.call({ op: 'click', ...(gap || { x: 272, y: 500 }) });
    await c.pump(700);
    await holds(gap ? 'a_press_between_cards' : 'a_press_on_the_column_margin');
    // The sidebar's Desk row (the page he is on).
    t = await c.tree(true);
    const desk = t.find('Desk', { in: (await c.places(t)).side })[0];
    if (desk) { await c.press(desk); await c.pump(700); await holds('a_press_on_the_sidebar'); } else c.ok('kept_after_a_press_on_the_sidebar', false, 'no Desk row drawn');
    // Your calls' head, in the column.
    await c.home();
    t = await c.tree(true);
    const yc = t.nodes.find((n) => n.s && n.c === 'LinkField' && n.t === 'Your calls' && n.vx > 270);
    if (yc) { await c.press(yc); await c.pump(700); await holds('a_press_on_a_section_head'); } else c.ok('kept_after_a_press_on_a_section_head', false, 'no Your calls head drawn');
    // The head pinned at the column's top (its own bar over the column, DeskPinBar): the column wheeled down until
    // Your calls' head is pinned, then pressed.
    await c.home();
    let pin = null;
    for (let i = 0; i < 12 && !pin; i++) {
      await c.scroll(560, 500, 6);
      await c.pump(150);
      const tt = await c.tree(true);
      pin = tt.nodes.find((n) => n.s && n.t === 'Your calls' && tt.ancestors(n).some((a) => a.c === 'DeskPinBar')) || null;
    }
    if (pin) { await c.press(pin); await c.pump(700); await holds('a_press_on_the_pinned_head'); } else c.ok('kept_after_a_press_on_the_pinned_head', false, 'the head never pinned');
    // A press on its own card: the whole card opens in the panel beside (a call of no session), its field there
    // holding what was typed too.
    t = need(await secretField(), 'its field is gone');
    await c.press(qIn(t, qs));
    await c.pump(900);
    t = await c.tree(true);
    const counts = t.nodes.filter((n) => n.s && n.t === `${head.length} characters`).length;
    c.ok('kept_in_the_panel_beside_too', counts >= 2, `${counts} counts of ${head.length} characters drawn`);
    await c.shot('secret-keeps-what-is-typed');
    // The rest typed at its end in the column's card (the panel still beside), and Return sends it.
    t = need(await secretField(), 'its field is gone');
    await c.press(fieldIn(t));
    const f1 = await c.focus();
    if (!/SecureTextField/.test(f1.field || '')) throw new AppError(`its field was clicked again and the keyboard went to ${f1.field || f1.responder || 'nothing'}; its fields: ${JSON.stringify(await fieldsDrawn())}`);
    await c.key('Right', ['cmd']);
    const r1 = await c.type(rest);
    c.ok('whole_value_typed', r1.words === value, `${(r1.words || '').length} of ${value.length} characters`);
    await c.key('Return');
    let got = null;
    for (let i = 0; i < 100 && !got; i++) { try { const s = fs.readFileSync(out, 'utf8'); if (/len \d+ sha [0-9a-f]{16}/.test(s)) got = s.trim(); } catch { /* not yet */ } if (!got) await c.sleep(150); }
    c.ok('program_got_exactly_what_was_typed', !!got && got.includes(said(value)), `${got || 'nothing'} (want ${said(value)})`);
    c.ok('card_answered', !!(await answered(c, q)), 'still open at the hub');
    // Nowhere else: the test board's files (the hub's state, drafts and logs, the daemon's, the app's log; the app's
    // copy and the 140 MB transcript left out), and the pasteboard.
    await c.sleep(800);
    const files = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { if (!e.name.endsWith('.app')) walk(f); } else if (e.isFile()) { try { if (fs.statSync(f).size < 50e6) files.push(f); } catch { /* gone */ } } } };
    walk(c.T);
    const where = files.filter((f) => { try { return fs.readFileSync(f, 'latin1').includes(value); } catch { return false; } });
    c.ok('secret_in_no_file_of_the_board', files.length > 20 && where.length === 0, `${files.length} files read${where.length ? `; in ${where.map((f) => path.relative(c.T, f)).join(', ')}` : ''}`);
    const pb = await c.call({ op: 'pasteboard', read: true });
    c.ok('secret_not_on_the_pasteboard', !String((pb && (pb.text || pb.string)) || '').includes(value));
  }, { limit: 180000 });
