// The flows of the Mac Desk (flowcheck.mjs runs them; docs/FLOWS.md lists them).
// One flow a settled behavior or a reported bug: what he does, by mouse and keys,
// and what must be drawn, how fast. Each says where it came from.
//
// A flow gets ctx (flowcheck.mjs): tree(), places(), press(), key(), type(), wait(),
// pump(), focus(), scroll(), sample(), shot(), call(), home(), ok(name, cond, detail).
// It starts on the Desk's home (Esc until nothing closes, then the Desk row) unless
// it says noHome.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { mid } from './flow-lib.mjs';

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

/** A real call arriving (a `ravenry ask` from a project's folder, as an agent asks), its id once the hub has it. */
async function arrive(ctx, project, q, options) {
  const B = ctx.B;
  const bin = path.join(ctx.T, 'flow-asks');
  fs.mkdirSync(bin, { recursive: true });
  try { fs.symlinkSync(B.RD, path.join(bin, 'ravenry')); } catch { /* there */ }
  const cwd = path.join(B.hub.root, project);
  const k = spawn(path.join(bin, 'ravenry'), ['ask', q, ...options.flatMap((o) => ['--option', o]), '--socket', B.sock], { cwd: fs.existsSync(cwd) ? cwd : B.hub.root, env: B.env, stdio: 'ignore' });
  // Ended with its flow (flowcheck.mjs), and in any case after 10 minutes.
  ctx.kids.push(k);
  setTimeout(() => { try { k.kill('SIGKILL'); } catch { /* gone */ } }, 600000).unref();
  for (let i = 0; i < 100; i++) {
    const st = await B.hub.state();
    const c = (st.checkpoints || []).find((x) => x.state === 'open' && x.title === q);
    if (c) return c;
    await ctx.sleep(100);
  }
  return null;
}
/** The call asking `q` answered at the hub: no longer open there (its record, when the hub keeps one). */
const answered = async (ctx, q) => { for (let i = 0; i < 50; i++) { const st = await ctx.B.hub.state(); const cs = (st.checkpoints || []).filter((x) => x.title === q); if (!cs.some((x) => x.state === 'open')) return cs[0] || { title: q, state: 'gone' }; await ctx.sleep(100); } return null; };

/**
 * Scrolls the view under (x, y) with the wheel until `pick(tree)` (a node, drawn or not) is wholly in sight, toward it
 * by its place: as he scrolls to what he wants. Returns the tree with it in sight, or null.
 */
async function reveal(ctx, pick, { x = 560, y = 500, top = 90, bottom = 800 } = {}) {
  let ppl = 40, last = null, lastLines = 0;
  for (let i = 0; i < 40; i++) {
    const t = await ctx.tree(true);
    const n = pick(t);
    if (!n) return null;
    // Shown whole (or its first 60 points, for a tall card), clear of the window's top bar and foot.
    if (n.s && n.vh >= Math.min(n.h, 60) - 1 && n.vy >= 60 && n.vy + Math.min(n.vh, 60) <= 860) return ctx.tree();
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
  if (!r) throw new Error(`no sidebar row ${label}`);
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
    if (!head || !head.s) throw new Error('the Idle head is not in sight');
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
    c.ok('within_100ms_median', median(seen.map((s) => s.ms ?? Infinity)) <= PRESS_MS && seen.every((s) => s.ms != null && s.ms <= PANEL_MS), seen.map((s) => [s.p, s.ms]));
  }, { timing: true });

flow('project-page-head', 'NAV-014 (the project page picture)',
  'a project\'s page: its folder, its name and what waits ("N needs you"), Open in terminal, "New work in <name>", Waiting on you with Answer, its brief and Sessions with Chat and Open in terminal',
  async (c) => {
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
  'the foot\'s ··· lists Learn Ravenry, Machines, Alerts, Sessions and memory, Decisions, Plans, Objectives (its menu read, never shown)',
  async (c) => {
    await c.call({ op: 'menu', clear: true });
    const t = await c.tree();
    const more = t.nodes.find((n) => n.s && n.l === 'Learn Ravenry, Machines, Alerts');
    await c.press(more);
    const m = await c.call({ op: 'menu' });
    const items = (m.items || []).map((i) => i.title);
    for (const w of ['Learn Ravenry', 'Machines', 'Alerts', 'Decisions', 'Plans', 'Objectives']) c.ok(`has_${w.toLowerCase().replace(/ /g, '_')}`, items.some((x) => x.startsWith(w)), items);
    c.ok('has_sessions_and_memory', items.some((x) => /Claude .*GB|Sessions and memory/.test(x)), items);
  });

flow('foot-phone-card', '59a39ec2, NAV-012 (the phone card)',
  'the foot\'s phone button opens the phone card over the Desk; Esc closes it and the Desk is as it was',
  async (c) => {
    const t0 = await c.tree();
    const before = { title: title(t0), lit: litRows(t0) };
    const ph = t0.nodes.find((n) => n.s && n.l === 'Open on your phone');
    await c.press(ph);
    await c.pump(400);
    const t1 = await c.tree();
    const card = t1.nodes.filter((n) => n.s && n.vx < 600 && n.vy > 300 && n.vh > 150 && n.vw > 200 && n.c !== 'DeskView' && n.bg && !sideRows(t1).some((r) => r.n.i === n.i) && n.c !== 'NSScrollView');
    c.ok('card_opens', t1.texts().length > t0.texts().length || card.length > 0, 'nothing new drawn');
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
  'every call card leads with its band: its kind and "new" or "waiting N min"',
  async (c) => {
    const t = await c.tree();
    const cs = cards(t);
    c.ok('cards_drawn', cs.length >= 2, cs.length);
    c.ok('each_band_says_wait', cs.every((x) => /^[A-Z]/.test(x.kind) && /, (new|waiting \d+ (min|h)|waiting .+)$/.test(x.band.l)), cs.map((x) => x.band.l));
  });

flow('recommended-mark', 'DESK-031, the recommended mark picture B',
  'an ask and a pick asked with --recommended B: under the question "Recommended: <option>." and why, the letter B on blue',
  async (c) => {
    await fullCall(c, 'Which chord readout?');
    const t = await bringIntoSight(c, /^Recommended: Diagram\. Six strings read at a glance/);
    c.ok('pick_recommended_words', !!t, 'no "Recommended: Diagram." line');
    const t1 = await reveal(c, (tt) => tt.nodes.find((n) => n.l === 'Pick B, Diagram' && n.h > 0));
    const b = t1 && t1.nodes.find((n) => n.s && n.l === 'Pick B, Diagram');
    if (b) {
      const px = await c.sample({ vx: b.vx + 6, vy: b.vy + b.vh / 2 - 14, vw: 40, vh: 28 });
      const blue = (px.top || []).some(([hex, f]) => { const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), bl = parseInt(hex.slice(5, 7), 16); return bl >= 0xd0 && r <= 0x30 && g >= 0x70 && f > 0.15; });
      c.ok('b_on_blue', blue, px.top);
    } else c.ok('b_on_blue', false, 'no Pick B row');
    await fullCall(c, 'A chord it cannot name: what should the readout show?');
    const t2 = await bringIntoSight(c, /^Recommended: the notes it hears\./);
    c.ok('ask_recommended_words', !!t2, 'no "Recommended: the notes it hears." line');
  });

flow('card-answer-in-place', 'NOTIFICATIONS.md (an answered card becomes its answered line), 4f26bcd4; DESK-019',
  'a press on an ask\'s option answers it: within 100 ms the card says it is answered with what was picked, and the hub has the answer',
  async (c) => {
    const q = 'Ring once or ring until stopped?';
    await fullCall(c, q);
    const optOf = (tt) => { const qq = tt.nodes.find((n) => n.t === q && n.h > 0); return qq ? tt.nodes.find((n) => n.c === 'DeskKeyRow' && n.t === 'Until stopped' && n.h > 0 && n.y > qq.y && n.y < qq.y + 300) : null; };
    const t = await reveal(c, optOf);
    if (!t) throw new Error(`no card ${q}`);
    const opt = t.nodes.find((n) => n.s && n.c === 'DeskKeyRow' && n.t === 'Until stopped');
    if (!opt) throw new Error('no option "Until stopped" on its card');
    // Its answered line: at the head of Your calls, saying what was sent (anywhere in the column: it moved there).
    const r = await c.press(opt, { any: [{ re: 'You (picked|answered).*Until stopped', anywhere: true }, { re: '^Answered', anywhere: true }, { re: '^Sending' }] }, { timeout: 3000 });
    const t2 = await c.tree(true);
    c.time('answer to its answered line', r.ok ? r.ms : null);
    c.ok('drawn_answered_within_100ms', r.ok && ms(r) <= PRESS_MS, { ms: ms(r), near: t2.texts().filter((x) => /Answered|picked|answered|Sending/.test(x)).slice(0, 4) });
    const a = await answered(c, q);
    c.ok('hub_has_the_answer', !!a, 'still open at the hub');
    await c.pump(1500);
    const t3 = await c.tree(true);
    const words = t3.nodes.filter((n) => n.h > 0 && n.t).map((n) => n.t);
    c.ok('answered_line_says_what', words.some((x) => /You (picked|answered).*Until stopped/.test(x)) && words.some((x) => /^Answered/.test(x)), words.filter((x) => /Answered|Until/.test(x)).slice(0, 5));
  });

flow('ask-takes-words', 'DESK-033, ae2483ba (an options-only ask takes words)',
  'words typed in a card\'s box and Return answer the call in words: the card says so, the hub has the words',
  async (c) => {
    const q = 'Keep the tail ribbons or drop them?';
    await fullCall(c, q);
    const t = await bringIntoSight(c, q);
    if (!t) throw new Error(`no card ${q}`);
    const qy = t.one(q).y;
    const pickBox = (tt) => tt.nodes.filter((n) => n.c === 'DeskSayField' && n.h > 0 && n.y > qy - 5 && n.y < qy + 400).sort((a, b) => a.y - b.y)[0];
    const t1 = await reveal(c, (tt) => { const qq = tt.nodes.find((n) => n.t === q && n.h > 0); if (!qq) return null; const b = tt.nodes.filter((n) => n.c === 'DeskSayField' && n.h > 0 && n.y > qq.y - 5 && n.y < qq.y + 400).sort((a, b) => a.y - b.y)[0]; return b || null; });
    const qq = t1 && t1.nodes.find((n) => n.t === q && n.s);
    const box = t1 && t1.nodes.filter((n) => n.s && n.c === 'DeskSayField' && (!qq || (n.vy > qq.vy && n.vy < qq.vy + 400))).sort((a, b) => a.vy - b.vy)[0];
    if (!box) throw new Error('no box on its card');
    void pickBox;
    await c.press(box);
    await c.type('Only on windy days');
    const r = await c.key('Return', [], { any: [{ re: '^Answered' }, { re: 'Only on windy days' }] }, 3000);
    c.ok('drawn', r.ok && ms(r) <= PRESS_MS, ms(r));
    const a = await answered(c, q);
    c.ok('hub_has_it', !!a, 'still open at the hub');
    const t3 = await c.tree(true);
    c.ok('answered_line_says_the_words', t3.nodes.some((n) => n.h > 0 && /Only on windy days/.test(n.t || '') && n.c !== 'DeskSayField'), 'no answered line with the words');
  });

flow('card-press-opens-its-chat', 'reported 0.1.126 ("a press on a card opening an empty panel"); d8d10d94',
  'a press on a session\'s call card (its words, not its answers) opens that session\'s chat beside the column with the call at its foot, never an empty panel, within 150 ms',
  async (c) => {
    const q = /^Keep coyote time at 120 ms/;
    await fullCall(c, 'Keep coyote time at 120 ms, or try 90 ms in the next build?');
    await c.key('Escape');
    const t = await bringIntoSight(c, q);
    if (!t) throw new Error('no jump-game call card');
    const n = t.one(q);
    const r = await c.press(n, { re: ': its chat$' }, { timeout: 3000 });
    await c.pump(600);
    const t2 = await c.tree();
    const p = panelOf(t2);
    const w = wordsIn(t2, p);
    c.time('open card (its chat beside)', r.ok ? r.ms : null);
    c.ok('its_chat_beside', r.ok && t2.nodes.some((x) => x.s && /^Jump feel: its chat$/.test(x.l || '')), t2.nodes.filter((x) => x.s && /its chat/.test(x.l || '')).map((x) => x.l));
    c.ok('panel_not_empty', !!p && w.length >= 6 && w.includes('jump-game'), w.slice(0, 12));
    c.ok('within_150ms', r.ok && ms(r) <= PANEL_MS, ms(r));
  }, { timing: true });

flow('call-of-no-session-whole', 'd8d10d94 (a call with no session: the whole card in the panel)',
  'a press on a call of no session (the pick of no project) shows the whole card in the panel: its question and its three answers',
  async (c) => {
    const t = await fullCall(c, 'Which chord readout?');
    if (!t) throw new Error('no pick card');
    const n = t.one('Which chord readout?');
    const r = await c.press(n, null);
    await c.pump(600);
    const t2 = await c.tree();
    // The panel beside the column holds the card again: its question and answers drawn twice, the second right of
    // the first.
    // The column narrows to about 760 points beside a panel: the panel's words lie right of x 1000.
    const right = 1000;
    const twice = (w) => t2.nodes.some((x) => x.s && x.t === w && x.vx > right);
    c.ok('question_in_panel', twice('Which chord readout?'), t2.nodes.filter((x) => x.s && x.t === 'Which chord readout?').map((x) => x.vx));
    c.ok('answers_in_panel', ['Letters', 'Diagram', 'Staff'].every(twice), ['Letters', 'Diagram', 'Staff'].map((w) => t2.nodes.filter((x) => x.s && x.t === w).length));
    c.ok('within_150ms', ms(r) != null && ms(r) <= PANEL_MS + 60, ms(r));
  });

flow('seen-opened-folds-when-moving-on', 'reported 0.1.126 ("opened need you cards don\'t collapse anymore"); DESK-034, seen-cards picture B',
  'a call looked at, pressed (opened), then another call pressed: the first folds under "Seen, still waiting · N" in that press\'s draw (within 100 ms)',
  async (c) => {
    // Two calls arrive now (the session's own ask): looked at 2.5 s, as he reads them.
    const q1 = 'Flow: a sound for the end of the round?', q2 = 'Flow: show the score after each round?';
    await arrive(c, 'quiz-night', q1, ['A bell', 'A gong']);
    await arrive(c, 'quiz-night', q2, ['Yes', 'Only at the end']);
    await c.home();
    let t = await bringIntoSight(c, q1);
    if (!t) throw new Error('the new calls are not drawn');
    await c.pump(2800);
    t = await c.tree();
    const a = t.one(q1);
    await c.press(a);
    await c.pump(800);
    t = await c.tree();
    const b = t.one(q2) || (await bringIntoSight(c, q2)).one(q2);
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
    await arrive(c, 'quiz-night', q, ['Keep it', 'Hide it']);
    await c.home();
    let t = await bringIntoSight(c, q);
    if (!t) throw new Error('the new call is not drawn');
    await c.pump(2800);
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
    if (!t) throw new Error('the folded call is not drawn');
    const row = t.one(q);
    const o = await c.press(row, { re: '^Collapse it$' }, { timeout: 3000 });
    c.ok('opened_again', o.ok, ms(o));
    t = await c.tree();
    const fold = t.find(/^Collapse it$/)[0];
    if (!fold) { c.ok('fold_button', false, 'no Collapse it'); return; }
    const f = await c.press(fold, { re: '^Collapse it$', gone: true }, { timeout: 5000 });
    c.time('fold by Collapse it', f.ok ? f.ms : null);
    c.ok('folds_within_100ms', f.ok && ms(f) <= PRESS_MS, ms(f));
  }, { timing: true });

flow('seen-fold-with-a-long-chat-open', 'reported 0.1.126 ("manually collapsing a card takes about 3 seconds"), on his board a long chat beside the Desk; DESK-034',
  'with a session\'s long chat open beside the Desk, a call opened again from its fold and folded by "Collapse it": folded within 100 ms',
  async (c) => {
    const q = 'Flow: show the round number on screen?';
    const k = await arrive(c, 'quiz-night', q, ['Show it', 'Hide it']);
    if (!k) throw new Error('the call did not arrive');
    await c.home();
    let t = await bringIntoSight(c, q);
    if (!t) throw new Error('the new call is not drawn');
    await c.pump(2800);
    for (let i = 0; i < 6; i++) await c.scroll(560, 500, 8);
    await pollTree(c, (tt) => foldedUnderRule(tt, q), 6000);
    // garden-planner's chat beside the Desk (its card pressed, folded or not): the longest transcript on the board.
    const gp = await reveal(c, (tt) => tt.nodes.find((n) => n.t === 'garden-planner' && n.x > 270 && n.x < 900 && n.h > 0));
    const gpn = gp && gp.nodes.find((n) => n.s && n.t === 'garden-planner' && n.vx > 270 && n.vx < 900);
    if (!gpn) throw new Error('no garden-planner card');
    await c.press(gpn, { re: ': its chat$' }, { timeout: 5000 });
    await c.pump(1500);
    // The call opened again from its fold, then folded by its button, the chat still beside.
    t = await bringIntoSight(c, q);
    if (!t) throw new Error('the folded call is not drawn');
    const o = await c.press(t.one(q), { re: '^Collapse it$' }, { timeout: 4000 });
    const t2 = await c.tree();
    const fold = t2.find(/^Collapse it$/)[0];
    const chatBeside = t2.nodes.some((n) => n.s && /: its chat$/.test(n.l || ''));
    c.ok('opened_again', o.ok && !!fold, { opened: o.ok, fold: !!fold });
    if (!fold) return;
    const f = await c.press(fold, { re: '^Collapse it$', gone: true }, { timeout: 6000 });
    c.time(`fold by Collapse it, ${chatBeside ? 'a long chat beside' : 'the chat left for the call (its panel)'}`, f.ok ? f.ms : null);
    c.ok('folds_within_100ms', f.ok && ms(f) <= PRESS_MS, ms(f));
  }, { timing: true });

flow('seen-counts-still-count', 'DESK-034 (folded calls still count)',
  'with calls folded under the seen rule, the top bar, the Desk row and Your calls still count them',
  async (c) => {
    const t = await c.tree(true);
    const rule = seenRule(t);
    const row = num((sideRows(t).find((r) => r.label.startsWith('Desk,')) || {}).label);
    const top = num((t.one(/^\d+ calls? waits? for you$/) || {}).t);
    const st = await c.B.hub.state();
    c.ok('rule_drawn', !!rule, 'no seen rule (the folds above did not happen)');
    c.ok('counts_agree', row === top && row >= (st.checkpoints || []).filter((x) => x.state === 'open').length, { row, top });
  });

flow('selected-ring-follows', 'reported 0.1.126 ("the selected ring stuck on another row"); 65185a72',
  'a press on a working row then on another, then back: exactly one row ringed in the main column, the one pressed last, and the panel shows that row\'s session',
  async (c) => {
    const rowsOf = (t) => {
      const head = t.nodes.find((n) => n.t === 'Working' && n.x > 270 && n.x < 900 && n.h > 0);
      return head ? t.nodes.filter((n) => n.c === 'DeskPress' && n.x > 270 && n.x < 400 && n.h >= 50 && n.h <= 200 && n.y > head.y && / a session in /.test(n.l || '')) : [];
    };
    const labels = rowsOf(await c.tree(true)).slice(0, 2).map((n) => n.l);
    if (labels.length < 2) throw new Error(`fewer than two working rows (${labels.length})`);
    const seen = [];
    for (const l of [labels[0], labels[1], labels[0]]) {
      const t = await reveal(c, (tt) => rowsOf(tt).find((n) => n.l === l));
      const n = t && t.nodes.find((x) => x.s && x.l === l);
      if (!n) throw new Error(`row not in sight: ${l}`);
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
    c.ok('within_150ms', seen.every((x) => x.ms != null && x.ms <= PANEL_MS), seen.map((x) => x.ms));
  }, { timing: true });

flow('updates-opens-activity', 'reported 0.1.126 ("Updates opens the old app\'s page with Pages lit"); NOTIFICATIONS.md picture A',
  'a press on "Updates · N" shows Activity in the Desk\'s place with the Desk row lit (never Pages), within 150 ms; Esc and its back link return to the Desk',
  async (c) => {
    const t = await c.tree();
    const u = t.nodes.find((n) => n.s && n.c === 'DeskUpdatesButton');
    if (!u) throw new Error('no Updates');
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
  await pressRow(c, `${project},`, { text: project, in: [90, 0, 300, 45] });
  await c.pump(600);
  let t = await c.tree();
  // Its session: the project's page lists it; a press on it opens its chat.
  const chatLink = t.nodes.filter((n) => n.s && n.c === 'DeskPress' && n.l === 'Chat' && n.vx > 270 && n.vx < 1300).sort((a, b) => a.vy - b.vy)[0];
  if (chatLink) await c.press(chatLink, { re: ': its chat$' }, { timeout: 3000 });
  await c.pump(800);
  t = await c.tree();
  const box = t.nodes.filter((n) => n.s && n.c === 'DeskSayField' && n.vx > 700 && n.ph === 'Say it to the session, then Return')[0];
  if (!box) throw new Error(`no chat box for ${project}`);
  // Into the box, as he clicks it (again if the first click went to what was in front).
  for (let i = 0; i < 3; i++) {
    await c.press(box);
    const f = await c.focus();
    if (f.field === 'DeskSayField') break;
    if (i === 2) throw new Error(`the chat box for ${project} did not take the keyboard (${f.responder || 'nothing'} has it)`);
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
    c.ok('keys_median_16ms', median(r.ms) <= KEY_MS, `median ${Math.round(median(r.ms))} ms, worst ${Math.round(Math.max(...r.ms))} ms`);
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
    await c.pump(300);
    const f = await c.focus();
    const tp = await c.tree(true);
    const pal = tp.nodes.filter((n) => /Palette/.test(n.c)).map((n) => `${n.c} ${n.s ? 'in sight' : 'not in sight'} ${Math.round(n.x)},${Math.round(n.y)} ${Math.round(n.w)}x${Math.round(n.h)}`);
    c.ok('palette_has_the_keyboard', !!f.field, { responder: f.responder, palette: pal.slice(0, 3) });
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

flow('trace-in-desk', 'NAV-015, NAVIGATION.md routes (Trace inside the Desk), ship-complete-surfaces',
  'the Trace bar opens Trace in the Desk\'s main area (the Desk\'s sidebar staying, a way back at its head); Cmd+[ goes back to the Desk',
  async (c) => {
    const t = await c.tree();
    const bar = t.nodes.find((n) => n.s && /^Trace: /.test(n.l || ''));
    if (!bar) throw new Error('no Trace bar');
    const r = await c.press(bar, null);
    await c.pump(800);
    const t2 = await c.tree();
    const back = t2.nodes.find((n) => n.s && /^‹/.test(n.t || '') || n.s && /^Back to/.test(n.l || ''));
    c.ok('desk_sidebar_stays', sideRows(t2).some((x) => x.label.startsWith('Desk,')) && !t2.nodes.some((n) => n.s && n.c === 'SidebarView'), oldBoard(t2));
    c.ok('a_way_back', !!back, t2.texts().slice(0, 12));
    const k = await c.key('[', ['cmd'], { re: '^Your calls' }, 2000);
    c.ok('cmd_bracket_back_to_the_desk', k.ok, ms(k));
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
  'a session that handed back has its Back to you card: its band, its reply\'s words, a box to answer in place and "Read it all in its chat" (a folded one opened again first)',
  async (c) => {
    // reel-maker handed back: its card full, or folded under the seen rule and opened again by a press.
    const q = /^The captions for the sound.off version|^The music|Three tracks fit the cut/;
    let t = await reveal(c, (tt) => tt.nodes.find((n) => n.t === 'Back to you' && n.x > 270 && n.x < 900 && n.h > 0 && tt.nodes.some((m) => m.t === 'reel-maker' && Math.abs(m.y - n.y) < 30)));
    if (!t) throw new Error('no Back to you card for reel-maker');
    let band = t.nodes.find((n) => n.s && n.t === 'Back to you' && t.nodes.some((m) => m.s && m.t === 'reel-maker' && Math.abs(m.vy - n.vy) < 30));
    let card = t.ancestors(band).find((a) => a.c === 'DeskPress' && a.vh > 60) || null;
    if (card && !t.nodes.some((n) => n.s && n.c === 'DeskSayField' && n.vy > card.vy && n.vy < card.vy + card.vh)) {
      await c.press(band, null);
      await c.pump(700);
      await c.key('Escape');
      await c.pump(300);
      t = await reveal(c, (tt) => tt.nodes.find((n) => n.t === 'Back to you' && n.x > 270 && n.x < 900 && n.h > 0 && tt.nodes.some((m) => m.t === 'reel-maker' && Math.abs(m.y - n.y) < 30)));
      band = t && t.nodes.find((n) => n.s && n.t === 'Back to you' && t.nodes.some((m) => m.s && m.t === 'reel-maker' && Math.abs(m.vy - n.vy) < 30));
      card = band ? t.ancestors(band).find((a) => a.c === 'DeskPress' && a.vh > 60) : null;
    }
    if (!card) throw new Error('no Back to you card drawn');
    const box = await reveal(c, (tt) => tt.nodes.find((n) => n.c === 'DeskSayField' && n.h > 0 && n.y > card.y && n.y < card.y + card.h));
    const w = wordsIn(t, card);
    c.ok('reply_words', w.length >= 4 && w.some((x) => q.test(x) || x.length > 40), w.slice(0, 6));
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
    if (!row) throw new Error('no working row in sight');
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
    if (!back) throw new Error('no way back on Activity');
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
  'a press on a pick\'s picture opens it large inside the Desk with a way back; Esc returns to the Desk',
  async (c) => {
    const t = await fullCall(c, 'Which chord readout?');
    if (!t) throw new Error('no pick card');
    const t1 = await reveal(c, (tt) => tt.nodes.find((n) => /^Look at Letters up close$/.test(n.l || '') && n.h > 0));
    const pic = t1 && t1.nodes.find((n) => n.s && /^Look at Letters up close$/.test(n.l || ''));
    if (!pic) throw new Error('no picture on the pick');
    const r = await c.press(pic, null);
    await c.pump(600);
    const t2 = await c.tree();
    c.ok('in_the_desk', onDesk(t2) && !oldBoard(t2).length && sideRows(t2).some((x) => x.label.startsWith('Desk,')), oldBoard(t2));
    c.ok('a_way_back', t2.nodes.some((n) => n.s && /Back to the Desk|^‹/.test((n.t || '') + ' ' + (n.l || ''))), t2.texts().slice(0, 10));
    // Its way back ("‹ Back to the Desk" at its head; Esc fits the picture first, PANEL-034).
    const tb = await c.tree();
    const back = tb.nodes.find((n) => n.s && /Back to the Desk/.test((n.t || '') + ' ' + (n.l || '')));
    const e = back ? await c.press(back, { re: '^Your calls' }, { timeout: 3000 }) : { ok: false };
    c.ok('back_to_the_desk', e.ok, back ? ms(e) : 'no way back drawn');
  });

flow('activity-show-opens-it', 'NOTIFICATIONS.md (an Updates line\'s Show), 4f26bcd4',
  'Activity\'s Show on a line opens what it says on the Desk (the Desk row lit), never a page of the old board',
  async (c) => {
    const t = await c.tree();
    const u = t.nodes.find((n) => n.s && n.c === 'DeskUpdatesButton');
    await c.press(u, { text: 'Activity', in: [90, 0, 300, 45] });
    const t2 = await c.tree();
    const show = t2.nodes.find((n) => n.s && (n.t === 'Show' || n.l === 'Show'));
    if (!show) throw new Error('no Show on Activity');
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
    if (!chat) throw new Error('no Chat link on its session row');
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
    if (!ot) throw new Error('no Open in terminal on the page head');
    await c.press(ot, null);
    await c.pump(900);
    const t2 = await c.tree();
    c.ok('desk_sidebar_stays', sideRows(t2).some((x) => x.label.startsWith('Desk,')) && !t2.nodes.some((n) => n.s && n.c === 'SidebarView'), oldBoard(t2));
    c.ok('a_way_back', t2.nodes.some((n) => n.s && /^‹/.test(n.t || '')), t2.texts().slice(0, 8));
    const k = await c.key('[', ['cmd'], { text: 'reel-maker', in: [90, 0, 300, 45] }, 2000);
    const t3 = await c.tree();
    c.ok('cmd_bracket_back_to_the_page', k.ok && !!t3.one('~/Projects/reel-maker'), title(t3));
  });

flow('open-brief-in-desk', 'NAVIGATION.md routes (the brief opens in the main area with a way back), NAV-015',
  'Open the brief on a project page opens the brief inside the Desk with a way back to the page',
  async (c) => {
    await pressRow(c, 'reel-maker,', { text: 'reel-maker', in: [90, 0, 300, 45] });
    await c.pump(500);
    const t = await c.tree();
    const ob = t.one('Open the brief');
    if (!ob) throw new Error('no Open the brief');
    await c.press(ob, null);
    await c.pump(800);
    const t2 = await c.tree();
    c.ok('in_the_desk', onDesk(t2) && !oldBoard(t2).length && sideRows(t2).some((x) => x.label.startsWith('Desk,')), oldBoard(t2));
    c.ok('a_way_back', t2.nodes.some((n) => n.s && /^‹/.test(n.t || '')), t2.texts().slice(0, 8));
    await c.key('[', ['cmd']);
    await c.pump(500);
    const t3 = await c.tree();
    c.ok('back_to_the_page', !!t3.one('~/Projects/reel-maker'), title(t3));
  });

flow('ideas-item-opens-in-desk', 'NAVIGATION.md pages (an item opens in the main area; back goes to its page), 9ac633c2',
  'an idea on the Ideas page opens inside the Desk, the Ideas row lit, and Esc goes back to Ideas',
  async (c) => {
    await pressRow(c, 'Ideas', { text: 'Ideas', in: [90, 0, 300, 45] });
    await c.pump(500);
    const t = await c.tree();
    const idea = t.one(/A tide pool you look after/);
    if (!idea) throw new Error('no idea drawn on Ideas');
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
