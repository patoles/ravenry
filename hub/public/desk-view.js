// The phone board's Desk (docs/FEATURES.md DESK-011; docs/DIRECTION.md
// phase 1, "Phone: the calls queue and Accept"; the phone1 picture A, picked
// 2026-11-28: "One scrolling list like the Mac Desk; the top counts jump to
// their section. Everything by scrolling."). Pure: what the hub sent
// (state.desk from server/works.mjs deskView, the open checkpoints and
// state.works) turned into the Desk's sections and their HTML. app.js draws
// it, wires the taps and sends the answers through the routes the Mac Desk
// uses (POST /api/checkpoints/answer, /api/works/answer, /api/desk/reply,
// /api/desk/draft, /api/works/accept and /reopen; GET /api/desk/chat).
// Nothing here decides where a session sits: that is the hub's deskView,
// the board's sidebar's own classification. Plain ES module, read by app.js
// and by apps/phone/tools/desk-web-check.mjs.

import { tilesHtml, byLine, handCalls, sayRow, frozenChecks, checkingCard, backCalls, backLineHtml, countOf } from './proof-view.js';
import { ownTitle, shown } from './sessions-view.js';

export const esc = (s) => String(shown(s) ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const svg = (d, w = 16, extra = '') => `<svg class="ic" width="${w}" height="${w}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
export { ownTitle };
// The title line under a row's project name, a card's too (`cls`): none when it would print the name again.
const under = (x, cls = 'l2', tag = 'span') => { const own = ownTitle(x.projectName, x.title); return own ? `<${tag} class="${cls}">${esc(own)}</${tag}>` : ''; };
// A folded section's chevron (the iPad sidebar's Idle, the Desk's Done today): shut, then open.
export const FOLD = { shut: '<svg width="11" height="11" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 5l5 5-5 5"/></svg>', open: '<svg width="11" height="11" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8l5 5 5-5"/></svg>' };
export const DI = {
  desk: '<svg class="ic" width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3" width="15" height="14" rx="2.5"/><path d="M2.5 8h15M6 11.5h4M6 14h6"/></svg>',
  send: svg('<path d="M10 16V4M5 9l5-5 5 5"/>', 18),
  chat: svg('<path d="M3.5 4.5h13v9h-7l-4 3v-3h-2z"/>', 16),
  trace: svg('<path d="M4 6l4 4-4 4M10 14h6"/>', 16),
  check: svg('<path d="M5 10.5l3.2 3.2L15 6.8"/>', 13, ' stroke-width="2.4"'),
  // The proof note's photo mark, for the chat's photo button; a file; a remove mark.
  camera: svg('<path d="M3 6.5h3l1.5-2h5l1.5 2h3v9.5H3z"/><circle cx="10" cy="11" r="3"/>', 20),
  file: svg('<path d="M5 2.5h6.8l3.7 3.7v11.3H5z"/><path d="M11.5 2.5v4h4"/>', 16),
  // A machine (its quiet tag, docs/REMOTE.md), open a file, save it.
  machine: svg('<rect x="2.5" y="3" width="15" height="5.5" rx="1.5"/><rect x="2.5" y="11.5" width="15" height="5.5" rx="1.5"/><path d="M5.5 5.75h.1M5.5 14.25h.1"/>', 13),
  // A Mac's mark on its tag (a screen), the server's above (the row pictures A).
  screen: svg('<rect x="2.5" y="3.5" width="15" height="10" rx="1.5"/><path d="M7.5 17h5M10 13.5V17"/>', 13),
  // Its machine away (docs/REMOTE.md, F4, the asleep picture A): asleep (a moon), not answering (a broken link), Wait
  // (a bell), Try again now, a word that waits (a clock).
  moon: svg('<path d="M15.5 12.5A6.5 6.5 0 0 1 7.5 4.5a6.5 6.5 0 1 0 8 8z"/>', 14),
  unlinked: svg('<path d="M8.5 6.5l1-1a3.2 3.2 0 0 1 4.5 4.5l-1 1M11.5 13.5l-1 1A3.2 3.2 0 0 1 6 10l1-1M4 4l12 12"/>', 14),
  bell: svg('<path d="M5.5 13.5V9a4.5 4.5 0 0 1 9 0v4.5l1.5 1.5h-12z"/><path d="M8.5 17.5h3"/>', 14),
  again: svg('<path d="M15.5 10a5.5 5.5 0 1 1-1.6-3.9"/><path d="M15.5 3.5v3h-3"/>', 14),
  clock: svg('<circle cx="10" cy="10" r="7"/><path d="M10 6v4l2.5 2"/>', 13),
  open: svg('<path d="M11 3.5h5.5V9M16.5 3.5L9 11"/><path d="M14 12v4.5H3.5V6H8"/>', 14),
  save: svg('<path d="M10 3v9M6 8.5l4 4 4-4M3.5 16.5h13"/>', 14),
  x: svg('<path d="M6 6l8 8M14 6l-8 8"/>', 11, ' stroke-width="2.2"'),
  // Steer (the steer picture A): the turn bent where it goes, its words under it.
  steer: svg('<path d="M4 15c0-4.8 3-8 8.5-8"/><path d="M10 4l3 3-3 3"/><path d="M11.5 15.5h5"/>', 17, ' stroke-width="2"'),
};

/** A file's size in the chat's words: "820 B", "48 KB", "3.1 MB", "1.2 GB". */
export function fileSize(n) {
  const x = Number(n);
  if (!Number.isFinite(x) || x < 0) return '';
  if (x < 1024) return `${x} B`;
  if (x < 1024 * 1024) return `${Math.round(x / 1024)} KB`;
  if (x < 1024 * 1048576) return `${(x / 1048576).toFixed(1).replace(/\.0$/, '')} MB`;
  return `${(x / 1073741824).toFixed(1).replace(/\.0$/, '')} GB`;
}

const pad = (n) => String(n).padStart(2, '0');
const ms = (iso) => { const t = iso ? Date.parse(iso) : NaN; return Number.isFinite(t) ? t : NaN; };
export const clock = (iso) => { const t = ms(iso); if (!Number.isFinite(t)) return ''; const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** How long, in the Desk's short words: "4 min", "2 h", "3 days" (null when unknown). */
export function span(iso, now = Date.now()) {
  const t = ms(iso);
  if (!Number.isFinite(t)) return null;
  const m = Math.max(0, Math.floor((now - t) / 60000));
  if (m < 60) return `${Math.max(1, m)} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? '1 day' : `${d} days`;
}
/** "4 min ago", "just now" (under a minute). */
export function ago(iso, t, now = Date.now()) {
  const x = ms(iso);
  if (!Number.isFinite(x)) return '';
  if (now - x < 60000) return t('desk.justNow');
  return t('desk.agoShort', { time: span(iso, now) });
}
const sameDay = (iso, now) => { const t = ms(iso); if (!Number.isFinite(t)) return false; const a = new Date(t), b = new Date(now); return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); };

// ------------------------------------------------------------ the model

/**
 * The Desk from a state snapshot. `sent`: the calls answered from this page
 * ({ [key]: { mark, project, title, what, at } }), each shown as one line
 * while the call it answered is still the one the hub lists (the same
 * checkpoint, the same gate, the same turn of the session). Returns
 * { calls, sent, ready, accepted, moving, waits, counts }; `accepted` is Done today: the pieces of work done today,
 * accepted by the person or done by themselves (work done in place, docs/CHECKER.md section 7), the newest first.
 *
 * Your calls: the open checkpoints, the pieces of work at their plan gate,
 * and the sessions the board says need the person with no card of their own
 * (a question in its chat or a dialog in its tab, the person's draft in its
 * prompt, back to them after its turn), all together the newest first.
 */
export function deskModel(snap, { sent = {}, now = Date.now(), held = new Set(), opened = new Set() } = {}) {
  const st = snap || {};
  const projects = st.projects || [];
  const nameOf = (id) => { const p = projects.find((x) => x.id === id); return p ? p.name : id || ''; };
  const sessionOf = (pid, sf) => { const p = projects.find((x) => x.id === pid); return (p && (p.sessions || []).find((s) => s.surfaceId === sf)) || null; };
  const works = Array.isArray(st.works) ? st.works : [];
  const workOf = (id) => (id && works.find((w) => w.id === id)) || null;
  const desk = st.desk || {};
  const rows = Array.isArray(desk.sessions) ? desk.sessions : [];
  const calls = [];
  const open = (st.checkpoints || []).filter((c) => c && c.state === 'open').sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
  for (const c of open) {
    const work = workOf(c.workId);
    const s = c.projectId && c.surfaceId ? sessionOf(c.projectId, c.surfaceId) : null;
    calls.push({ key: `cp:${c.id}`, mark: c.id, type: 'cp', cp: c, project: c.projectId || null, projectName: c.projectId ? nameOf(c.projectId) : c.paneName || '', title: work ? work.title : (s && s.topic) || '', work, at: c.created_at || null, session: !work && !!s });
  }
  for (const w of works) {
    if (!w.gate) continue;
    // One its worker ticked in the file is another ask than the same gate open: its kind in its mark.
    calls.push({ key: `gate:${w.id}`, mark: `${w.gate.n}|${w.gate.question}${w.gate.fileOnly ? `|${w.gate.fileOnly}` : ''}`, type: 'gate', work: w, project: w.project, projectName: w.projectName || nameOf(w.project), title: w.title, at: (w.plan && w.plan.lastAt) || w.startedAt || null });
  }
  for (const r of rows) {
    if (!['calls', 'draft', 'back'].includes(r.group)) continue;
    calls.push({ key: `s:${r.key}`, mark: r.since || '', type: r.group, row: r, project: r.project, projectName: r.projectName || nameOf(r.project), title: r.title, work: workOf(r.work), at: r.since || null, session: !r.work });
  }
  // The checks a checker says only the person can prove (public/proof-view.js, docs/CHECKER.md).
  for (const h of handCalls(works)) calls.push(h);
  // A failure after its worker's rounds (docs/CHECKER.md step 5): the person's call.
  for (const b of backCalls(works)) calls.push(b);
  // The newest call first, whatever its kind (a call with no time last, in the order above).
  const ms = (x) => (typeof x === 'number' ? x : Date.parse(x || '') || 0);
  calls.sort((a, b) => ms(b.at) - ms(a.at));
  // An answer sent from here: the call goes to one line while the hub still lists it as it was.
  const done = [];
  // Once the hub has it otherwise (`moved`), the same call back as it was is asked again, never the answered one: a gate
  // its worker ticked, reopened from here, then ticked again (2026-12-09).
  const live = calls.filter((c) => { const s = sent[c.key]; if (s && s.mark !== c.mark) s.moved = true; return !(s && !s.moved && s.mark === c.mark); });
  // Its answered line (the notifications picture A) stays its minute, or while a decision saved from it can be undone.
  for (const [key, s] of Object.entries(sent)) if (s && now - (s.at || 0) < sentKeep(s)) done.push({ key, ...s });
  // Seen, still waiting (the seen-cards picture B): a call the person saw and left unanswered (state.deskSeen, kept
  // by the hub for every client) goes under the new ones, folded, the oldest first; while it is looked at here
  // (`held`) it stays full where it is, and one opened again (`opened`) stays full in its place among them.
  const seenBy = (st.deskSeen && typeof st.deskSeen === 'object') ? st.deskSeen : {};
  for (const c of live) { c.seenMark = seenMark(c); c.seen = seenBy[c.key] === c.seenMark; }
  const later = live.filter((c) => c.seen && (opened.has(c.key) || !held.has(c.key)));
  const fresh = live.filter((c) => !later.includes(c));
  // The oldest first; one with no time last, as the Mac's.
  later.sort((a, b) => { const x = ms(a.at), y = ms(b.at); return x && y ? y - x : x ? -1 : y ? 1 : 0; });
  for (const c of later) c.folded = !opened.has(c.key);
  done.sort((a, b) => (b.at || 0) - (a.at || 0));
  // The sessions a restart stopped (the restart picture C, hub/server/restart.mjs callView): their call first of all
  // while the hub offers them, never folded; answered (resuming, then all back), their answered line at the top.
  const rs = restartOf(st);
  if (rs && rs.call) { live.unshift(rs.call); fresh.unshift(rs.call); }
  const ready = works.filter((w) => w.state === 'ready');
  const accepted = works.filter((w) => w.state === 'accepted' && w.accepted && sameDay(w.accepted.at, now)).sort((a, b) => (ms(b.accepted.at) || 0) - (ms(a.accepted.at) || 0));
  // Where the hub puts each unfinished plan (server/works.mjs deskView `plans`): at work in Working, at rest under
  // Idle, on the Desk already with its session (a call, back to the person) in neither. An older hub: Working.
  const place = (w) => (desk.plans || {})[w.id] || 'work';
  const unfinished = works.filter((w) => w.state === 'moving' || (w.state === 'you' && !w.gate && !(w.calls || []).length));
  const resting = mergeDriven(unfinished.filter((w) => ['idle', 'stale'].includes(place(w))).map((w) => ({ type: 'work', key: `w:${w.id}`, work: w, rest: true }))).sort(byActive);
  const moving = mergeDriven([
    // A piece of work that needs the person only for a check by hand (the checker on: its asks, in Your calls) still works, as on the Mac.
    ...unfinished.filter((w) => place(w) === 'work').map((w) => ({ type: 'work', key: `w:${w.id}`, work: w })),
    // A worker on cards at work (`inWork`) is drawn as its piece of work, never as a session of its own.
    ...rows.filter((r) => r.group === 'moving' && !r.inWork).map((r) => ({ type: 'session', key: `s:${r.key}`, row: r })),
  ]).sort(byActive);
  const waits = Array.isArray(desk.waits) ? desk.waits : [];
  // Being checked (docs/CHECKER.md step 3): its checker runs or waits; the chip and the section only while the
  // checker is on or a run is left, so with it off the Desk is as it was.
  const checking = works.filter((w) => w.state === 'checking');
  const checker = st.checker && (st.checker.on || checking.length) ? st.checker : null;
  // Sent back (docs/CHECKER.md step 5): a failed check back with its worker, one line each.
  const back = works.filter((w) => w.state === 'back');
  return { calls: live, fresh, later, sent: done, restart: rs && rs.line, ready, accepted, moving, resting, waits, checking, checker, back, counts: { calls: live.length, accept: ready.length, moving: moving.length, working: moving.filter((x) => !(x.row && x.row.away)).length, waits: waits.length, checking: checking.length, back: back.length } };
}

/**
 * Working's order, plans and sessions together (2026-12-28: "Oldest sessions appear first"): at work now first, then
 * the last to move. As the Mac's DeskDriven.swift workingOrder.
 */
function byActive(a, b) {
  const now = (x) => (x.type === 'session' || x.work.working ? 1 : 0);
  const at = (x) => ms(x.type === 'session' ? x.row.since : x.work.activeAt) || 0;
  return now(b) - now(a) || at(b) - at(a);
}

/**
 * One session, one row in Working (2026-12-17: "Side Out Roblox appears twice"): a piece of work driven by a live
 * session with another plan (hub/server/works.mjs driverOf, `drivenBy`) goes inside that session's row while that row
 * is in Working (`also` on the row: a piece of work's row for a session inside a piece of work, else the session's
 * own); else it stays a row of its own, as a plan of a project with no live session. As the Mac's DeskDriven.swift.
 */
export function mergeDriven(items) {
  const workRow = new Map(items.filter((x) => x.type === 'work').map((x) => [x.work.id, x]));
  const sessionRow = new Map(items.filter((x) => x.type === 'session').map((x) => [x.row.key, x]));
  const out = [];
  for (const x of items) {
    const d = x.type === 'work' && x.work.drivenBy;
    const host = !d ? null : d.work ? (d.work !== x.work.id && workRow.has(d.work) && !workRow.get(d.work).work.drivenBy ? workRow.get(d.work) : null) : sessionRow.get(d.key) || null;
    if (host) (host.also = host.also || []).push(x.work); else out.push(x);
  }
  return out;
}

/**
 * The plans a Working row carries besides its own, a line each under its title: the plan's mark, its title, its step
 * or what it waits on. A tap opens its project's page, as a plan's own row with no session does.
 */
// The plan mark the Mac draws there (shared/icons/nav-plans.svg).
const PLAN_MARK = '<svg class="ic" width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M4 3.5h7M4 7h7M4 10.5h7"/><circle cx="1.8" cy="3.5" r=".6" fill="currentColor"/><circle cx="1.8" cy="7" r=".6" fill="currentColor"/><circle cx="1.8" cy="10.5" r=".6" fill="currentColor"/></svg>';
export function alsoHtml(ws, o) {
  if (!ws || !ws.length) return '';
  const { t } = o;
  return `<div class="dk-also">${ws.map((w) => {
    const step = (w.drivenBy && w.drivenBy.line) || w.line || '';
    const words = w.waitsOn ? `<span class="wo">${esc(t('desk.waitsOn', { title: w.waitsOn.title }))}</span>` : `<span class="st">${esc(step)}</span>`;
    return `<button class="dk-al" data-goto="${esc(w.project)}" data-dk-work="${esc(w.id)}" aria-label="${esc(t('desk.alsoA11y', { title: w.title, step: w.waitsOn ? t('desk.waitsOn', { title: w.waitsOn.title }) : step }))}">${PLAN_MARK}<span class="tt">${esc(w.title)}</span><span class="sep">·</span>${words}</button>`;
  }).join('')}</div>`;
}

/**
 * The restart's call and its answered line from the hub's card (state.restart): { call } while it offers a session not
 * back, { line } while they resume and once all are back, else null.
 */
export function restartOf(st) {
  const c = st && st.restart;
  const w = c && c.call;
  if (!c || !w || !Array.isArray(c.rows) || !c.rows.length) return null;
  if ((c.phase || 'offer') === 'offer') return w.left > 0 ? { call: { key: 'restart', type: 'restart', mark: c.id, words: w, project: null, projectName: w.kind, title: w.question, at: c.restartedAt || null } } : null;
  return w.answered ? { line: { key: 'restart', type: 'restart', words: w, phase: c.phase } } : null;
}

/**
 * What a call says now, as the hub keeps it seen (server/seen.mjs): its own
 * mark (a checkpoint's id with its question, a gate's step and question, the
 * time a session's ask began, a check's proof) and its piece of work's
 * step, so a card that changes (another question of the same worker, a new
 * step) counts as new again. The Mac's DeskSeen.swift says it the same way.
 */
export function seenMark(x) {
  const step = x.work && x.work.plan && Number.isFinite(x.work.plan.current) ? String(x.work.plan.current) : '';
  const g = x.type === 'gate' ? x.work.gate || {} : null;
  const base = x.type === 'cp' ? `${x.cp.id}|${(x.cp.words && x.cp.words.head) || x.cp.title || ''}`
    : g ? `${g.n == null ? '' : g.n}|${g.question || ''}${g.fileOnly ? `|${g.fileOnly}` : ''}`
    : x.row ? String(x.row.since || '')
    : String(x.mark == null ? '' : x.mark);
  return `${base}|${step}`;
}

/** Whether Accept is live: every frozen done-when check proven and no session of it working (the hub refuses it otherwise all the same). */
export const canAccept = (w) => w.state !== 'accepted' && !!w.allProven && !w.working;

/** Why Accept is not live yet, in the Mac Desk's words. */
export function notYet(w, t) {
  const left = (w.checks || []).filter((c) => c.frozen !== false && c.state !== 'proven').map((c) => c.text);
  if (left.length) return t(left.length === 1 ? 'desk.notProvenOne' : 'desk.notProvenN', { n: left.length, list: left.join('; ') });
  if (w.working) return t('desk.acceptWorking');
  return t('desk.acceptStepsLeft');
}

/** Where a card the person is sent to sits (a notification's deep link): its key, else the first call of its project. */
export function focusKey(model, want) {
  if (!want) return null;
  const keys = model.calls.map((c) => c.key);
  if (keys.includes(want)) return want;
  // A session that needs the person through its piece of work's gate or card: that call.
  if (want.startsWith('s:')) {
    const k = want.slice(2);
    const pid = k.slice(0, k.indexOf('/'));
    const sf = k.slice(k.indexOf('/') + 1);
    const c = model.calls.find((x) => (x.type === 'cp' && x.cp.projectId === pid && x.cp.surfaceId === sf) || (x.type === 'gate' && x.work.sessions && x.work.sessions.some((s) => s.surfaceId === sf)));
    if (c) return c.key;
    const p = model.calls.find((x) => x.project === pid);
    return p ? p.key : null;
  }
  if (want.startsWith('p:')) { const p = model.calls.find((x) => x.project === want.slice(2)); return p ? p.key : null; }
  return null;
}

// ------------------------------------------------------------ a call alone (a notification's tap)
// The notification picture A (picked 2026-11-29, after "On phone opening
// the notification opens the desk instead of showing the full card
// directly"): a notification's link (#/desk/<key>) shows its call alone,
// full width, answered in place. The walk: the Desk's calls in its order
// (newest first) from the call landed on, round to the ones before it; the
// counter its place in that walk of the board's real count. Answered (here
// or elsewhere), the call after it opens in its place; after the last,
// "Nothing else needs you". A call that comes meanwhile joins the walk's end.

/** The walk from a landing: the Desk's calls from `key` on, then the ones before it. */
export function oneWalk(m, key) {
  const keys = m.calls.map((c) => c.key);
  const i = keys.indexOf(key);
  return i < 0 ? keys : [...keys.slice(i), ...keys.slice(0, i)];
}

/**
 * The call-alone view against the Desk now: `one` is { key, walk, note }
 * (note 'answered': the call landed on, or the one shown, was answered
 * elsewhere). Returns the same shape with `i` (the place in the walk) and
 * `moved` (the call shown changed). `sent`: the answers sent from here, so
 * a call answered here moves on without "Already answered".
 */
export function oneStep(m, one, sent = {}) {
  const live = m.calls.map((c) => c.key);
  const kept = one.walk.filter((k) => live.includes(k));
  const walk = [...kept, ...live.filter((k) => !one.walk.includes(k))];
  let { key, note } = one;
  let moved = false;
  if (key && !live.includes(key)) {
    // Gone: the call after it in the walk takes its place (round to the first when it was the last).
    const at = one.walk.indexOf(key);
    const j = (at < 0 ? [] : one.walk.slice(0, at)).filter((k) => live.includes(k)).length;
    note = sent[key] ? null : 'answered';
    key = walk.length ? walk[j < walk.length ? j : 0] : null;
    moved = true;
  } else if (!key && walk.length) {
    // A call came after the last: it opens here.
    key = walk[0];
    note = null;
    moved = true;
  }
  return { key, walk, note, i: key ? walk.indexOf(key) : -1, moved };
}

const chevL = '<svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 4 6.5 10l6 6"/></svg>';
const chevR = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 4l6 6-6 6"/></svg>';

/** The call-alone view's bar: "< Desk" back to the Desk, "1 of 9 calls", the next call's arrow. `back`: the back control's attributes. */
export function oneBarHtml(one, o, back = 'data-dk="one-desk"') {
  const { t } = o;
  const n = one.walk.length;
  const count = one.key && n > 1 ? `<span class="dk1-n">${esc(t('pdesk.oneOf', { n: one.i + 1, of: n }))}</span><button class="dk1-next" data-dk="one-next" aria-label="${esc(t('pdesk.oneNext'))}">${chevR}</button>` : one.key ? `<span class="dk1-n">${esc(t('pdesk.oneOnly'))}</span>` : '';
  return `<button class="dk1-back" ${back} aria-label="${esc(t('desk.backToDesk'))}">${chevL}<span>${esc(t('pdesk.oneDesk'))}</span></button>${count}`;
}

/** The call alone: its card (as on the Desk), the line under it; or, with no call left, "Nothing else needs you". */
export function oneHtml(m, one, o) {
  const { t } = o;
  const said = one.note === 'answered' ? `<p class="dk1-said"><span class="m">${DI.check}</span>${esc(t('pdesk.oneAnswered'))}</p>` : '';
  const x = one.key ? m.calls.find((c) => c.key === one.key) : null;
  const body = x
    ? `${callCard(x, o)}<p class="dk1-hint">${esc(t('pdesk.oneHint'))}</p>`
    : `<div class="dk1-end"><span class="m">${DI.check}</span><p class="h">${esc(t('pdesk.oneDone'))}</p><button class="dk1-desk" data-dk="one-desk">${esc(t('desk.backToDesk'))}</button></div>`;
  return `<div class="dk1" data-dk1="${esc(one.key || '')}"><div class="dk1-hw">${oneBarHtml(one, o)}</div>${said}${o.said || ''}${body}</div>`;
}

// ------------------------------------------------------------ Markdown

// A bare web address in a reply: never ending on a full stop or on a mark of emphasis around it (**http://x**).
const MD_URL = /\bhttps?:\/\/[^\s<>()`]+[^\s<>()`.,;:!?'"*_]/g;
// Bare web addresses are links (as on the Mac, BriefDoc.swift inline), in bold and in italics too, and win over a
// mark of emphasis inside them (http://x/_a_): each is held out of the marks' rules as \u0001N\u0002 and put back as
// its link; a code span keeps its address as code.
const inline = (s) => {
  const urls = [];
  const held = String(shown(s) ?? '').replace(/[\u0001\u0002]/g, '')
    .replace(new RegExp('`[^`]+`|' + MD_URL.source, 'g'), (m) => (m[0] === '`' ? m : `\u0001${urls.push(m) - 1}\u0002`));
  return esc(held)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?=[^*\w]|$)/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_([^_\s][^_]*)_(?=[^_\w]|$)/g, '$1<em>$2</em>')
    .replace(/\u0001(\d+)\u0002/g, (_, k) => `<a class="lnk" href="${esc(urls[k])}" target="_blank" rel="noopener noreferrer">${esc(urls[k])}</a>`);
};

/** A table's rule: its cells' dashes, a colon at an end for the alignment, between pipes. */
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
/** A table row's cells: the words between its pipes (an escaped "\\|" is a pipe in a cell), the outer pipes optional. */
export function tableCells(l) {
  let t = String(l).trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1);
  const out = [];
  let cur = '';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '\\' && t[i + 1] === '|') { cur += '|'; i++; continue; }
    if (c === '|') { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out;
}

/**
 * A reply's Markdown as HTML, escaped first: paragraphs, headings, lists
 * (task boxes as boxes), code blocks, tables, bold, italics and code; a
 * bare http or https address is a link (bold or italic as the words around
 * it). No other links are made and no HTML of the text is kept.
 */
export function md(text) {
  const lines = String(shown(text) || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let para = [];
  let list = null;
  const flushPara = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.join('')}</${list.tag}>`); list = null; } };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^```/.test(l)) {
      flushPara(); flushList();
      const code = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i]);
      out.push(`<pre class="dk-code">${esc(code.join('\n'))}</pre>`);
      continue;
    }
    // A table (GitHub's: a row of cells, then its rule "|---|:--:|", the outer pipes optional), as the Mac draws it
    // (BriefDoc.swift table): never its raw pipes (2026-12-03, reel-maker's chat).
    if (l.includes('|') && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1]) && lines[i + 1].includes('|')) {
      flushPara(); flushList();
      const head = tableCells(l);
      const align = tableCells(lines[i + 1]).map((c) => (/^:.*:$/.test(c) ? 'center' : /:$/.test(c) ? 'right' : ''));
      const cols = head.length;
      const body = [];
      for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i++) body.push(tableCells(lines[i]));
      i--;
      const cell = (tag, c, n) => `<${tag}${align[n] ? ` style="text-align:${align[n]}"` : ''}>${inline(c || '')}</${tag}>`;
      const row = (tag, r) => Array.from({ length: Math.max(cols, r.length) }, (_, n) => cell(tag, r[n], n)).join('');
      out.push(`<div class="dk-tbl"><table><tr>${row('th', head)}</tr>${body.map((r) => `<tr>${row('td', r)}</tr>`).join('')}</table></div>`);
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(l);
    if (h) { flushPara(); flushList(); out.push(`<p class="dk-mh">${inline(h[2])}</p>`); continue; }
    const li = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(l);
    if (li) {
      flushPara();
      const tag = li[2] ? 'ol' : 'ul';
      if (list && list.tag !== tag) flushList();
      if (!list) list = { tag, items: [] };
      const task = /^\[([ xX])\]\s+(.*)$/.exec(li[3]);
      list.items.push(task ? `<li class="dk-task"><span class="dk-box${task[1] === ' ' ? '' : ' on'}"></span>${inline(task[2])}</li>` : `<li>${inline(li[3])}</li>`);
      continue;
    }
    if (!l.trim()) { flushPara(); flushList(); continue; }
    if (list) flushList();
    para.push(l);
  }
  flushPara(); flushList();
  return out.join('');
}

// ------------------------------------------------------------ the HTML

const n1 = (t, n, one, many) => t(n === 1 ? one : many, { n });

/**
 * The Desk's body: the count chips (each jumps to its section), then Your
 * calls, Ready to accept (with today's accepted ones, Reopen), Moving and
 * Waiting on others. `o`: { t, now, inApp, busy (a Set of keys being sent),
 * drafts ({ [field key]: words }), talkRow (the Talk row under the chips,
 * public/talk-view.js talkRowHtml) }.
 */
export function deskHtml(m, o) {
  const { t } = o;
  const c = m.counts;
  // A count chip at 0 is not drawn, nor a section with nothing in it: each appears with its first. Your calls always
  // stays, its "Nothing waits for you" when empty. No chip at all: the row is empty and takes no room (app.css).
  const chip = (to, cls, dot, n, words) => (n > 0 ? `<button class="dk-chip ${cls}" data-dk-jump="${to}"><i style="background:var(${dot})"></i>${esc(words)}</button>` : '');
  const ck = m.checker ? chip('checking', 'ck', '--work', c.checking || 0, t('desk.nChecking', { n: c.checking || 0 })) : '';
  const bk = chip('back', 'bk', '--you', c.back || 0, t('desk.nBack', { n: c.back }));
  const chips = `<div class="dk-sum" role="navigation" aria-label="${esc(t('desk.title'))}">${chip('calls', 'you', '--you', c.calls, n1(t, c.calls, 'desk.oneCall', 'desk.nCalls'))}${chip('accept', 'ok', '--ok', c.accept, t('pdesk.toAccept', { n: c.accept }))}${ck}${bk}${chip('moving', 'work', '--work', c.working ?? c.moving, t('pdesk.moving', { n: c.working ?? c.moving }))}${chip('waits', 'wait', '--wait', c.waits, t('pdesk.waits', { n: c.waits }))}</div>`;
  // Updates (the notifications picture A): last in the chips, once a count shows or something new came; with every
  // count at 0 and nothing new, the day's Activity is a link under "Nothing waits for you".
  const counted = chips.includes('dk-chip');
  const up = o.updates && (counted || /data-nt-new/.test(o.updates)) ? o.updates : '';
  const sum = up ? chips.replace(/<\/div>$/, `${up}</div>`) : chips;
  const head = (id, words, n, cls) => `<h2 class="dk-h" id="dk-${id}">${esc(words)}<span class="n ${cls}">· ${n}</span></h2>`;
  // Each section's head stays at the top while its section is read (app.css .dk-pin; the new-above picture B): a call
  // that came above what is read, out of sight, is said on the head pinned then (app.js deskPinUpdate).
  const pin = (id, inner, cls = '') => `<div class="dk-pin${cls}" data-dk-pin="${id}">${inner}</div>`;
  // A section of the right-hand column: its head pinned only while its own cards are read.
  const sec = (parts) => `<section class="dk-sec">${parts.join('')}</section>`;
  // The iPad sideways (o.pad, pad-view.js): the counts are the top bar's chips; Updates beside Your calls.
  const left = [o.pad ? pin('calls', `${head('calls', t('desk.yourCalls'), c.calls, 'you')}${up}`, ' dk-hrow') : pin('calls', head('calls', t('desk.yourCalls'), c.calls, 'you'))];
  if (m.restart) left.push(restartLineHtml(m.restart, o));
  for (const s of m.sent) left.push(sentLine(s, o));
  for (const x of m.fresh || m.calls) left.push(callCard(x, o));
  // Seen, still waiting (the seen-cards picture B): a rule with their count, then each folded to two lines, the newest
  // first as in the calls above; one opened again is its card, full, in its place, a fold button in its band.
  if ((m.later || []).length) {
    left.push(`<div class="dk-seen" id="dk-seen"><span>${esc(t('desk.seenWaiting'))} · ${m.later.length}</span><i></i></div>`);
    for (const x of m.later) left.push(x.folded ? foldedCard(x, o) : callCard(x, { ...o, foldable: true }));
  }
  if (!m.calls.length && !m.sent.length && !m.restart) left.push(`<p class="dk-empty">${esc(t('desk.noCalls'))}</p>${o.updates && !up ? `<button class="dk-lk nt-day" data-nt-updates="1">${esc(t('activity.title'))}</button>` : ''}`);
  const right = [];
  // Ready to accept: only work whose Accept does something (its own worktree's branch to merge, or one the person
  // reopened); not drawn when empty.
  if (m.ready.length) right.push(sec([pin('accept', head('accept', t('desk.readyToAccept'), c.accept, 'ok')), ...m.ready.map((w) => readyCard(w, o))]));
  if ((m.checking || []).length) {
    right.push(sec([pin('checking', head('checking', t('desk.beingChecked'), c.checking || 0, 'work')), ...m.checking.map((w) => checkingCard(w, { ...o, checkerOn: !!m.checker }))]));
  }
  // Sent back (docs/CHECKER.md step 5, the checker picture C): one line each, a tap opens its failed proof.
  if ((m.back || []).length) {
    right.push(sec([pin('back', head('back', t('desk.sentBack'), c.back, 'you')), `<div class="dk-list">${m.back.map((w) => backLineHtml(w, o)).join('')}</div>`]));
  }
  if (m.moving.length) {
    right.push(sec([pin('moving', head('moving', t('desk.moving'), c.moving, 'work')), `<div class="dk-list">${m.moving.map((x) => movingLine(x, { ...o, checkerOn: !!(m.checker && m.checker.on) })).join('')}</div>`]));
  }
  if (m.waits.length) {
    right.push(sec([pin('waits', `<h3 class="dk-sub" id="dk-waits">${esc(t('desk.waitingOnOthers'))}<span>· ${c.waits}</span></h3>`, ' sub'), `<div class="dk-list">${m.waits.map((w) => waitLine(w, o)).join('')}</div>`]));
  }
  // Idle: the unfinished plans whose sessions rest, folded to its head as Done today is (o.restOpen, never kept).
  if ((m.resting || []).length) {
    const open = !!o.restOpen;
    right.push(sec([pin('idle', `<h2 class="dk-h" id="dk-idle"><button class="dk-fold" data-dk="idle-fold" aria-expanded="${open}">${esc(t('desk.idle'))}<span class="n">· ${m.resting.length}</span>${open ? FOLD.open : FOLD.shut}</button></h2>`),
      ...(open ? [`<div class="dk-list dk-rest">${m.resting.map((x) => movingLine(x, { ...o, checkerOn: !!(m.checker && m.checker.on) })).join('')}</div>`] : [])]));
  }
  // Done today, after Working (2026-12-15: "Done today appears before Working, which is more important... it should be
  // collapsed, it's secondary info"): folded to its head, its count and a chevron, as the iPad sidebar's Idle (FOLD),
  // every time the Desk is loaded (o.doneOpen, never kept); a press opens it into today's lines (docs/CHECKER.md section
  // 7: work done by itself as one compact line, "Done at 13:40 · Reopen", opened in place into its result card; the
  // accepted ones as their line; the newest first), a press folds it again.
  if (m.accepted.length) {
    const open = !!o.doneOpen;
    const dh = `<h2 class="dk-h" id="dk-done"><button class="dk-fold" data-dk="done-fold" aria-expanded="${open}">${esc(t('desk.doneToday'))}<span class="n ok">· ${m.accepted.length}</span>${open ? FOLD.open : FOLD.shut}</button></h2>`;
    right.push(sec([pin('done', dh), ...(open ? m.accepted.map((w) => (w.autoDone ? (o.accOpen && o.accOpen.has(w.id) ? readyCard(w, o) : doneCompact(w, o)) : acceptedLine(w, o))) : [])]));
  }
  return `${o.pad ? '' : sum}${o.strip || ''}${o.usageRow || ''}${o.talkRow || ''}<div class="dk-cols"><div class="dk-col" data-dk-col="calls">${left.join('')}</div><div class="dk-col" data-dk-col="rest">${right.join('')}</div></div>`;
}

// ------------------------------------------------------------ plan usage (the plan usage picture A)

const GAUGE = '<svg class="ug" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M3.5 14a6.5 6.5 0 1 1 13 0"/><path d="M10 14l3-4"/></svg>';
const CHEV = '<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 5l5 5-5 5"/></svg>';
const ubar = (p) => `<span class="ubar${p >= 80 ? ' hi' : ''}"><i style="width:${Math.max(p > 0 ? 6 : 0, Math.min(100, p))}%"></i></span>`;
/** A time in this device's clock: "14:40" today, "Wed 05:00" within the week, else "12 Dec". */
export function usageWhen(iso, now = Date.now()) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  const d = new Date(t), n = new Date(now);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === n.toDateString()) return hm;
  if (Math.abs(t - now) < 6.5 * 86400000) return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${hm}`;
  return `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}`;
}
/**
 * The line under the Desk's chips: a table of each assistant with numbers, one row per window: its name on its first
 * row, the window short ("5 h", "week"), its bar and its percent, every bar the same width at the same x, never cut;
 * a chevron; a tap opens the sheet. Nothing known: "Plan usage: no number yet..." Nothing sent: none.
 */
export function usageRowHtml(u) {
  if (!u) return '';
  const rows = (u.assistants || []).filter((a) => (a.windows || []).length);
  if (!rows.length) return `<button class="dk-usage none" data-usage-open aria-haspopup="dialog">${GAUGE}<span class="ut">${esc((u.empty && u.empty.line) || 'Plan usage')}</span></button>`;
  // One grid for the whole line (app.css): name, window, bar and percent columns shared by every row.
  const line = (a) => `<span class="ur"><b class="an">${esc(a.name)}</b>${a.windows.map((w) => `<span class="uw"><span class="ul">${esc(w.short)}</span>${ubar(w.percent)}<b>${w.percent}%</b></span>`).join('')}</span>`;
  const aria = rows.map((a) => `${a.name}: ${a.windows.map((w) => `${w.short} ${w.percent}%`).join(', ')}`).join('; ');
  return `<button class="dk-usage" data-usage-open aria-haspopup="dialog" aria-label="${esc(`${u.title || 'Plan usage'}. ${aria}`)}"><span class="urs">${rows.map(line).join('')}</span><span class="c">${CHEV}</span></button>`;
}
/** Its sheet: "Plan usage", each assistant's windows with their resets and when read, the ones that give no number. */
export function usageSheetHtml(u, now = Date.now()) {
  if (!u) return '';
  const read = (a) => { const at = usageWhen(a.at, now); if (!at) return ''; return (a.project ? u.readIn || 'read {time}, {project}' : u.read || 'read {time}').replace('{time}', at).replace('{project}', a.project || ''); };
  const block = (a) => (a.none
    ? `<div class="us-as"><div class="us-hd"><b>${esc(a.name)}</b></div><div class="us-nn">${esc(a.none)}</div></div>`
    : `<div class="us-as"><div class="us-hd"><b>${esc(a.name)}</b>${a.plan ? `<small>${esc(a.plan)}</small>` : ''}<span class="r">${esc(read(a))}</span></div>${(a.windows || []).map((w) => `<div class="us-win"><span>${esc(w.label)}</span>${ubar(w.percent)}<b>${w.percent}%</b></div>${w.resetsAt ? `<div class="us-rs">${esc((u.resets || 'resets {when}').replace('{when}', usageWhen(w.resetsAt, now)))}</div>` : ''}`).join('')}</div>`);
  const why = u.empty && u.empty.why ? `<div class="us-as"><div class="us-nn">${esc(u.empty.why)}</div></div>` : '';
  return `<div class="scrim" data-usage-close></div><div class="bsheet us-sheet" role="dialog" aria-modal="true" aria-label="${esc(u.title || 'Plan usage')}"><div class="grab"></div><div class="bs-head"><span class="bs-title">${esc(u.title || 'Plan usage')}</span><span style="flex: 1"></span><button class="bs-done" data-usage-close>Done</button></div><div class="us-sub">${esc(u.sub || '')}</div><div class="bs-list us-list">${why}${(u.assistants || []).map(block).join('')}</div></div>`;
}

// ------------------------------------------------------------ a card's text opens its chat

/** The session a piece of work's chat is read from: the one Trace shows, if it is on the board. */
const workSession = (w) => { const ss = (w && w.sessions) || []; return ss.find((s) => s.mine && s.shown) || ss.find((s) => s.shown) || null; };

/**
 * The chat a card's text opens (the key "Open its chat" takes), or null when
 * it has none: a session's own call its session, a checkpoint the session
 * that asked, a plan gate or a piece of work ready to accept its session;
 * a plain program has no chat.
 */
export function chatKeyOf(x) {
  if (!x) return null;
  if (x.type === 'cp') return x.cp && x.cp.projectId && x.cp.surfaceId ? `s:${x.cp.projectId}/${x.cp.surfaceId}` : null;
  if (x.type === 'gate') { const s = workSession(x.work); return s ? `s:${x.work.project}/${s.surfaceId}` : null; }
  if (x.type === 'hand') return workChatKey(x.work);
  if (x.row) return x.row.program ? null : x.key;
  return null;
}
export function workChatKey(w) { const s = workSession(w); return s ? `s:${w.project}/${s.surfaceId}` : null; }
/** Its worker's chat: its latest live session of its own (as its project's page, server/projectpage.mjs workRow), or null. */
export function liveChatKey(w) { const s = ((w && w.sessions) || []).filter((x) => x.live && x.mine).pop(); return s ? `s:${w.project}/${s.surfaceId}` : null; }

/** A card's text, the parts a tap on opens its chat (app.js): never a control inside it (CHAT_NOT). */
export const CHAT_TEXT = '.i-lead, .dk-hd, .dk-q, .dk-note, .dk-warn, .dk-cmd, .dk-draft, .dk-back, .dk-reply, .dk-chk, .dk-wo, .dk-foot > span';
export const CHAT_NOT = 'button, a, input, textarea, select, label, form, [data-dk], [data-goto], [data-view], [data-pick-view]';

// The head of a card with a chat is its link for the keyboard (Enter), named for what it opens.
const headLink = (key, words, o) => (key ? ` role="link" tabindex="0" data-dk-open="${esc(key)}" aria-label="${esc(o.t('pdesk.openChatOf', { what: words }))}"` : '');

const tagOf = (words, cls = '') => `<span class="dk-tag${cls ? ' ' + cls : ''}">${esc(words)}</span>`;
const forWork = (w, o) => (w ? `<span class="dk-for">${esc(o.t('desk.forWork'))} <button class="dk-lk" data-goto="${esc(w.project)}">${esc(w.title)}</button></span>` : '<span></span>');
// In its own chat (o.inChat), a card has no link to it.
const openChat = (key, o) => (o.inChat ? '' : `<button class="dk-lk" data-dk="chat" data-dk-key="${esc(key)}">${DI.chat}${esc(o.t('desk.openItsChat'))}</button>`);

// ------------------------------------------------------------ a call's card
// The cards picture I with the reply box D (picked 2026-11-29: "This one but
// you ignored the design improvement I asked earlier"). A band leads: the
// kind of call in orange with its mark, its piece of work's progress (or
// "No piece of work"), how long it has waited, and the plan's steps as a
// bar (green done, orange the current one). Then the project bold, the
// title grey under it, the question large; the answers as big rows, each
// with its key letter and a chevron; a pick's pictures beside their rows
// (the picture compares, the row picks); Approve and Send blue, Deny and
// Clear quiet. The field is a box that grows from one line to four, its
// arrow blue once there are words.

const kic = (d, w = 15, sw = 1.8) => `<svg width="${w}" height="${w}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const KI = {
  ask: kic('<path d="M3.5 4.5h13v9h-7l-4 3v-3h-2z"/><path d="M8.3 7.4a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.7.5-.7 1v.3"/><path d="M10 12.2v.1"/>'),
  pick: kic('<rect x="2.5" y="4" width="15" height="12" rx="2"/><circle cx="7.5" cy="8.5" r="1.5"/><path d="M17.5 13l-4-4-7 7"/>'),
  approve: kic('<path d="M4 6l4 4-4 4M10 14h6"/>'),
  gate: kic('<path d="M10 3v14M10 8l-5-4M10 8l5-4"/>'),
  draft: kic('<path d="M13.5 3.5l3 3L7 16H4v-3z"/>'),
  back: kic('<path d="M8 5L3 10l5 5"/><path d="M3 10h9a5 5 0 0 1 5 5v1"/>'),
  dialog: kic('<rect x="3" y="4" width="14" height="12" rx="2"/><path d="M6.5 9h7M6.5 12h4"/>'),
  doc: kic('<path d="M5 2.5h6.8l3.7 3.7v11.3H5z"/><path d="M11.5 2.5v4h4"/>'),
  chev: kic('<path d="M8 5l5 5-5 5"/>', 16, 2),
  check: kic('<path d="M5 10.5l3.2 3.2L15 6.8"/>', 15, 2.4),
  cross: kic('<path d="M6 6l8 8M14 6l-8 8"/>', 15, 2.2),
  send: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5"/></svg>',
  // A worker's own request (the permission picture A): its shield, the session's loop, the pencil, its terminal, its cards.
  shield: kic('<path d="M10 2.8l6 2.4v4.3c0 3.8-2.6 6.4-6 7.7-3.4-1.3-6-3.9-6-7.7V5.2z"/>', 15, 1.8),
  loop: kic('<path d="M15.5 8A5.6 5.6 0 0 0 5 6.6M4.5 12a5.6 5.6 0 0 0 10.5 1.4"/><path d="M5 3.5v3.3h3.3M15 16.5v-3.3h-3.3"/>', 15, 1.9),
  pencil: kic('<path d="M13.5 3.5l3 3L7 16H4v-3z"/>', 15, 1.9),
  term: kic('<path d="M4 6l4 4-4 4M10 14h6"/>', 14, 1.9),
  cards: kic('<rect x="3" y="4" width="14" height="12" rx="2"/><path d="M6.5 8.5h7M6.5 11.5h4"/>', 13, 1.8),
  // A worker's failure calls (docs/WORKERS.md section 8): quiet (a clock), its limit (an hourglass), its sign-in (a
  // key), moved to its terminal (out of its box), said once (an i), Stop (a square).
  clock: kic('<circle cx="10" cy="10" r="7"/><path d="M10 6v4l2.8 1.8"/>', 15, 1.8),
  hourglass: kic('<path d="M5.5 3h9M5.5 17h9"/><path d="M6.5 3.5c0 3.5 7 3.5 7 6.5s-7 3-7 6.5M13.5 3.5c0 3.5-7 3.5-7 6.5s7 3 7 6.5"/>', 15, 1.8),
  key: kic('<circle cx="7" cy="12.5" r="3.2"/><path d="M9.4 10.3L16 3.8M13.6 6.2l2 2M11.8 8l1.6 1.6"/>', 15, 1.8),
  moved: kic('<path d="M11 4H4.5v11.5H16V9"/><path d="M10 10l6.5-6.5M12 3.5h4.5V8"/>', 15, 1.8),
  info: kic('<circle cx="10" cy="10" r="7"/><path d="M10 9v4.5M10 6.5v.1"/>', 15, 1.9),
  stop: kic('<rect x="5.5" y="5.5" width="9" height="9" rx="1.5"/>', 15, 1.9),
};

/** A failure call's {reset} as this phone says a time: "18:30", "tomorrow 09:00", "Fri 09:00". */
export function resetTime(iso, t, now = Date.now()) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const n = new Date(now);
  const gap = Math.round((day(d) - day(n)) / 86400000);
  if (gap <= 0) return hm;
  if (gap === 1) return t('desk.resetTomorrow', { time: hm });
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${hm}`;
}

/** The kind of call, in a word, and its mark. */
function kindOf(x) {
  // A worker's own request leads with its assistant ("Claude Code asks", cpwords permissionWords), in its purple.
  if (x.type === 'cp' && x.cp.kind === 'permission') return [null, KI.shield, ((x.cp.words || {}).permission || {}).lead || ''];
  // Its own question too: "Claude Code asks", in its purple, with the question's mark (cpwords questionWords).
  // Its question with previews is a pick, led the same way (docs/WORKERS.md section 3).
  if (x.type === 'cp' && (x.cp.kind === 'ask' || x.cp.kind === 'pick') && x.cp.question) return [null, x.cp.kind === 'pick' ? KI.pick : KI.ask, ((x.cp.words || {}).question || {}).lead || ''];
  // Its question that asks for a secret (Codex's isSecret): ravenry's secret card, led the same way.
  if (x.type === 'cp' && x.cp.kind === 'secret' && x.cp.question) return [null, KI.ask, ((x.cp.words || {}).question || {}).lead || ''];
  // A failure call (docs/WORKERS.md section 8): its assistant leads too ("Claude Code is out of usage"), with its mark.
  if (x.type === 'cp' && x.cp.kind === 'call') { const cw = (x.cp.words || {}).call || {}; return [null, KI[cw.mark] || KI.ask, cw.lead || '']; }
  if (x.type === 'cp') return ({ ask: ['pdesk.kindQuestion', KI.ask], pick: ['pdesk.kindPick', KI.pick], approve: ['pdesk.kindApprove', KI.approve] })[x.cp.kind] || ['pdesk.kindNeedsYou', KI.ask];
  if (x.type === 'gate') return ['pdesk.kindGate', KI.gate];
  if (x.type === 'calls') return x.row.ask === 'dialog' ? ['pdesk.kindDialog', KI.dialog] : ['pdesk.kindQuestion', KI.ask];
  if (x.type === 'draft') return ['pdesk.kindDraft', KI.draft];
  if (x.type === 'hand') return [x.why ? 'pdesk.kindUnproven' : 'pdesk.kindHand', KI.check];
  if (x.type === 'sentback') return ['pdesk.kindFailed', KI.cross];
  return ['desk.backToYou', KI.back];
}

/** The band a call's card leads with: its kind, its piece of work's progress, how long it has waited, the plan's steps. */
export function callLead(x, o) {
  const { t } = o;
  const [kw, mark, said] = kindOf(x);
  const w = x.work;
  const plan = (w && w.plan) || {};
  const steps = plan.total || 0;
  const cur = plan.current || 0;
  const alone = x.type === 'cp' ? !w && !!x.session : x.row ? !x.row.work : false;
  // Its step and its proofs as parts: beside a long lead, whole parts give way from the right (the band's CSS wraps a
  // part that does not fit out of sight), never a part cut inside ("0 o...").
  const parts = w && steps ? [t('pdesk.stepOf', { n: cur, of: steps }), w.total ? countOf(w, t).words : ''].filter(Boolean) : alone ? [t('pdesk.noWork')] : [];
  const prog = parts.map((p, k) => `<span>${k ? '· ' : ''}${esc(p)}</span>`).join(' ');
  const at = ms(x.at);
  const now = o.now || Date.now();
  // Opened again among the seen ones (o.foldable): never "new", how long it has waited.
  const waited = Number.isFinite(at) ? (now - at < 60000 && !o.foldable ? `<span class="w">${esc(t('pdesk.isNew'))}</span>` : `<span class="w old">${esc(t('pdesk.waitingFor', { time: span(x.at, now) }))}</span>`) : '';
  const bar = w && steps ? `<span class="i-bar" aria-hidden="true">${Array.from({ length: steps }, (_, k) => `<i class="${k + 1 < cur ? 'd' : k + 1 === cur ? 'c' : ''}"></i>`).join('')}</span>` : '';
  // Opened again among the seen ones: a button at the band's end folds it back.
  const fold = o.foldable ? `<button class="i-fold" data-dk="fold" data-dk-key="${esc(x.key)}" aria-label="${esc(t('desk.foldCall'))}">${CHEV_UP}</button>` : '';
  return `<div class="i-lead"><div class="l"><span class="kd${said ? ' perm' : ''}">${mark}${esc(said || t(kw))}</span><span class="i-pg" title="${esc(parts.join(' · '))}">${prog}</span>${waited}${fold}</div>${bar}</div>`;
}

/**
 * The reply box: a field that grows from one line to four (app.js deskGrow),
 * a faint arrow that turns into the blue Send once there are words (.has,
 * drawn from the words kept for it, so a redraw keeps it). Enter sends;
 * Shift+Enter starts a new line where its words keep their lines (app.js
 * keepsLines).
 * `own`: a question card's box for an answer in the person's own words (ownWords below).
 */
function field(key, ph, o, act, extra = '', own = false) {
  const busy = o.busy && o.busy.has(key);
  const words = (o.drafts && o.drafts[key]) || '';
  return `<form class="dk-say${own ? ' own' : ''}${words.trim() ? ' has' : ''}" data-dk-form="${esc(act)}" data-dk-key="${esc(key)}"${extra}>${own ? `<span class="pen">${KI.pencil}</span>` : ''}<textarea name="say" rows="1" autocomplete="off" enterkeyhint="send" placeholder="${esc(ph)}" aria-label="${esc(ph)}"${busy ? ' disabled' : ''}>${esc(words)}</textarea><button type="submit" aria-label="${esc(o.t('desk.draftSend'))}"${busy ? ' disabled' : ''}>${KI.send}</button></form>`;
}

/**
 * The box under a question's answers (first run, V1: the darker one was not seen): lighter than the card, a visible
 * border, a pencil, its words in the text colour; the arrow comes with the first letter. `opts`: there are answers over it.
 */
const ownWords = (key, o, act, { opts = true, ph = '', extra = '' } = {}) => field(key, ph || o.t(opts ? 'pdesk.sayInWords' : 'pdesk.typeAnswer'), o, act, extra, true);

/** An answer as a row: its key (a letter, or a mark), its words, what it does under them, a chevron. `cls`: ' pri' blue, ' no' quiet. */
function row(attrs, label, { key, cls = '', sub = '', chev = true, busy = false, aria = '', rec = false }) {
  return `<button class="i-row${cls}" ${attrs}${aria ? ` aria-label="${esc(aria)}"` : ''}${busy ? ' disabled' : ''}><span class="k${rec ? ' rk' : ''}">${key}</span><span class="t">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${chev ? `<span class="c">${KI.chev}</span>` : ''}</button>`;
}
const letterOf = (k) => String.fromCharCode(65 + k);
const rows = (items) => (items.length ? `<div class="i-rows">${items.join('')}</div>` : '');
/** The option the agent recommends (the recommended mark picture B): its index, from the card's words, or -1. */
export const recOf = (w) => (w && w.recommended && Number.isInteger(w.recommended.index) ? w.recommended.index : -1);
/**
 * A pick's variant k on its tile (the card's pictures, the folded card's strip): a video (or a page that holds one) as
 * its still with the play mark, from `o.video` (app.js: gallery.js frameTag, drawn once on the page, or the still
 * that says it cannot play here); a picture or a page as the hub draws it. 2026-12-04: "a card with videos shows
 * empty previews": a video's own file was put in an <img>, which draws nothing.
 */
export function variantMedia(cp, v, k, o = {}) {
  if (v.video) return o.video ? o.video(v.video, v.videoType) : `<img data-frame="${esc(v.video)}" alt=""><span class="pk-play" aria-hidden="true"></span>`;
  return `<img src="/api/checkpoints/${encodeURIComponent(cp.id)}/variants/${k}${v.type === 'html' ? '?as=png' : ''}" alt="" loading="lazy">`;
}

/** The line under the question: its letter on a blue tile, "Recommended: the notes it hears." and why. */
export function recLine(w) {
  const r = w && w.recommended;
  if (!r || !r.line) return '';
  return `<div class="rline"><span class="mk">${esc(r.letter || '')}</span><span><b>${esc(r.line)}</b>${r.because ? ` ${esc(r.because)}` : ''}</span></div>`;
}

/** One call, answered in place. */
export function callCard(x, o) {
  if (x.type === 'restart') return restartCallHtml(x, o);
  const { t } = o;
  const busy = !!(o.busy && o.busy.has(x.key));
  const K = esc(x.key);
  let body = '';
  let say = '';
  let foot = '';
  if (x.type === 'cp') {
    const cp = x.cp;
    const w = cp.words || {};
    const q = w.head || cp.title || '';
    const id = esc(cp.id);
    const note = w.body ? `<div class="dk-note">${esc(w.body)}</div>` : '';
    foot = forWork(x.work, o);
    if (cp.kind === 'pick') {
      const vs = cp.variants || [];
      const names = w.variants || [];
      const letter = (k) => (names[k] && names[k].letter) || letterOf(k);
      const name = (k, v) => (names[k] && names[k].name) || v.label || '';
      // The picture: a tap opens the phone's own compare (the app's swipe screen) or the board's viewer (gallery.js openPick). The row: a tap picks it.
      const look = (k) => (o.inApp ? `data-dk="compare" data-dk-cp="${id}"` : `data-pick-view="${id}" data-n="${k}"`);
      const picks = vs.map((v, k) => `<div class="i-pick"><button class="dk-pic" ${look(k)} aria-label="${esc(`${letter(k)}. ${name(k, v)}`)}">${variantMedia(cp, v, k, o)}</button>${row(`data-dk="pick" data-dk-key="${K}" data-dk-cp="${id}" data-k="${k}"`, name(k, v), { key: esc(letter(k)), sub: v.description || '', chev: false, busy, rec: k === recOf(w), aria: t('pdesk.pickRow', { letter: letter(k), name: name(k, v) }) })}</div>`);
      // A worker's own question with previews (docs/WORKERS.md section 3): which question of how many over it, its
      // own words allowed, and "Its own question." under it on the purple tint, as its ask card.
      const qw = cp.question ? w.question || {} : null;
      const step = qw ? [qw.step, qw.multi].filter(Boolean).join(' · ') : '';
      body = `${step ? `<div class="dk-note h">${esc(step)}</div>` : ''}<div class="dk-q">${esc(q)}</div>${qw ? '' : note}${recLine(w)}${rows(picks)}`;
      // The ask card's box under the pictures: Send answers in words instead of a picture (app.js deskSay); words
      // typed before a row is tapped go with that pick as its note (app.js deskAct), as on the Mac's Desk.
      say = ownWords(x.key, o, 'cp-text', { ph: qw && qw.say, extra: ` data-dk-cp="${id}"` });
      if (qw) { const own = qw.own || {}; foot = `<div class="dk-own">${KI.ask}<span><b>${esc(own.lead || '')}</b> ${esc(own.text || '')}</span></div>`; }
    } else if (cp.kind === 'ask' && cp.question) {
      // A worker's own question (docs/WORKERS.md section 3): today's ask card, each option with what it means, which
      // question of how many, and "Its own question." under it on the purple tint, as its permission card.
      const qw = w.question || {};
      const opts = cp.options || [];
      const subs = qw.options || [];
      const step = [qw.step, qw.multi].filter(Boolean).join(' · ');
      body = `${step ? `<div class="dk-note h">${esc(step)}</div>` : ''}<div class="dk-q">${esc(q)}</div>${recLine(w)}${rows(opts.map((op, k) => row(`data-dk="choice" data-dk-key="${K}" data-dk-cp="${id}" data-k="${k}"`, op, { key: letterOf(k), sub: (subs[k] && subs[k].sub) || '', busy, rec: k === recOf(w) })))}`;
      // Its own words only where it takes them (a question that takes only its options has no box).
      if (cp.free_text !== false) say = ownWords(x.key, o, 'cp-text', { opts: opts.length, ph: qw.say, extra: ` data-dk-cp="${id}"` });
      const own = qw.own || {};
      foot = `<div class="dk-own">${KI.ask}<span><b>${esc(own.lead || '')}</b> ${esc(own.text || '')}</span></div>`;
    } else if (cp.kind === 'ask') {
      const opts = cp.options || [];
      body = `<div class="dk-q">${esc(q)}</div>${note}${recLine(w)}${rows(opts.map((op, k) => row(`data-dk="choice" data-dk-key="${K}" data-dk-cp="${id}" data-k="${k}"`, op, { key: letterOf(k), sub: (w.about && w.about[k]) || '', busy, rec: k === recOf(w) })))}`;
      if (cp.free_text !== false || !opts.length) say = ownWords(x.key, o, 'cp-text', { opts: opts.length, extra: ` data-dk-cp="${id}"` });
    } else if (cp.kind === 'permission') {
      body = permissionBody(x, cp, w.permission || {}, o, busy);
      say = ownWords(x.key, o, 'perm-refuse', { ph: (w.permission || {}).reason, extra: ` data-dk-cp="${id}"` });
      const own = (w.permission || {}).own || {};
      foot = `<div class="dk-own">${KI.shield}<span><b>${esc(own.lead || '')}</b> ${esc(own.text || '')}</span></div>`;
    } else if (cp.kind === 'call') {
      body = callBody(x, cp, w.call || {}, o, busy);
      const own = (w.call || {}).own;
      foot = own ? `<div class="dk-own">${KI[(w.call || {}).mark] || KI.shield}<span><b>${esc(own.lead || '')}</b> ${esc(own.text || '')}</span></div>` : '';
    } else if (cp.kind === 'approve') {
      const runs = cp.cwd ? t('pdesk.runsIn', { folder: cp.cwd.replace(/^.*\/([^/]+\/[^/]+)$/, '…/$1') }) : '';
      body = `<div class="dk-q">${esc(cp.why || q)}</div><div class="g-cmd">${runs ? `<div class="dk-note h">${esc(runs)}</div>` : ''}<pre class="dk-cmd">${esc(cp.command || '')}</pre></div>${(w.warnings || []).map((x2) => `<div class="dk-warn">${esc(`${x2.label || ''} ${x2.text || ''}`.trim())}</div>`).join('')}
${rows([row(`data-dk="approve" data-dk-key="${K}" data-dk-cp="${id}"`, t('desk.approve'), { key: KI.check, cls: ' pri', busy }), row(`data-dk="deny" data-dk-key="${K}" data-dk-cp="${id}"`, t('desk.deny'), { key: KI.cross, cls: ' no', busy })])}`;
    } else {
      // A secret is typed on the phone's private keyboard, a drive allowed with a fingerprint: the app's own screen for each.
      const bw = w.board || {};
      body = `<div class="dk-q">${esc(q)}</div>${note}${o.inApp ? rows([row(`data-dk="compare" data-dk-cp="${id}"`, cp.kind === 'secret' ? t('pdesk.typeIt') : t('pdesk.open'), { key: KI.send, cls: ' pri' })]) : `<div class="dk-note">${esc(bw.elsewhere || '')}</div>`}`;
      // A worker's own secret question: its note under it, as its other questions have.
      const own = cp.question && (w.question || {}).own;
      if (own) foot = `<div class="dk-own">${KI.ask}<span><b>${esc(own.lead || '')}</b> ${esc(own.text || '')}</span></div>`;
    }
  } else if (x.type === 'hand') {
    // A check only the person can prove (public/proof-view.js handCalls): the checker's ask, Proven by me, Not right, a note or a photo.
    // One its checker could not prove (its budget ran out, it was stopped, it said unproven): why, under the check.
    const why = x.why ? `<div class="dk-note">${esc(t('desk.checkerCouldNot', { why: x.why }))}</div>` : '';
    body = `<div class="dk-q">${esc(x.ask || x.text)}</div>${why}${rows([row(`data-dk="prove" data-dk-key="${K}" data-dk-v="proven"`, t('desk.proofProvenByMe'), { key: KI.check, cls: ' pri', busy }), row(`data-dk="prove" data-dk-key="${K}" data-dk-v="failed"`, t('desk.proofNotRight'), { key: KI.cross, cls: ' no', busy })])}`;
    say = sayRow(x.key, o);
    foot = `<span></span><button class="dk-lk" data-dk="proof" data-dk-work="${esc(x.work.id)}" data-dk-i="${x.i}">${esc(t('desk.proofOfN', { n: x.i + 1, of: frozenChecks(x.work).length }))}</button>`;
  } else if (x.type === 'sentback') {
    // A failure after its worker's rounds (public/proof-view.js backCalls, docs/CHECKER.md step 5): what the checker saw,
    // a note (Enter sends it back with it), Send back again, Drop this check, Not a real failure. Never an Accept.
    const head = x.rounds === 1 ? t('desk.backCallOne', { text: x.text }) : t('desk.backCall', { n: x.rounds, text: x.text });
    const act = (a) => `data-dk="back" data-dk-key="${K}" data-dk-act="${a}"`;
    body = `<div class="dk-q">${esc(head)}</div><div class="dk-note">${esc(t('desk.backCallWhy', { reason: x.reason || '' }))}</div>${rows([row(act('send'), t('desk.backSendAgain'), { key: KI.send, cls: ' pri', busy }), row(act('drop'), t('desk.backDrop'), { key: KI.cross, cls: ' no', busy }), row(act('override'), t('desk.backNotReal'), { key: KI.check, cls: ' no', busy })])}`;
    say = field(x.key, t('desk.backNotePh'), o, 'back-send');
    foot = `<span></span><button class="dk-lk" data-dk="proof" data-dk-work="${esc(x.work.id)}" data-dk-i="${x.i}">${esc(t('desk.proofOfN', { n: x.i + 1, of: frozenChecks(x.work).length }))}</button>`;
  } else if (x.type === 'gate') {
    const g = x.work.gate;
    foot = forWork(x.work, o);
    if (g.fileOnly) {
      // Its worker ticked it (or took it out) in the file (2026-12-09: the card read as his step still to do, and Open
      // the plan led to no Confirm): asked as a yes or no on that, the step quoted, Confirm and Reopen here (the plan's
      // own routes), a box for what is missing that reopens it with those words; in its own chat, compact.
      if (o.inChat) return gateCompactHtml(x, o, busy);
      const out = g.fileOnly === 'removed';
      const act = (a) => `data-dk="gate-decide" data-dk-key="${K}" data-dk-work="${esc(x.work.id)}" data-dk-act="${a}"`;
      body = `<div class="dk-q">${esc(fileOnlyAsk(g, t))}</div><div class="dk-note dk-gstep">${esc(out ? t('desk.gateOutStep', { text: g.question }) : t('desk.gateStep', { n: g.n, text: g.question }))}</div>${g.proof ? `<div class="dk-note h">${esc(t('desk.gateProof', { proof: g.proof }))}</div>` : ''}${rows([row(act('confirm'), t(out ? 'desk.gateLeaveOut' : 'desk.gateConfirm'), { key: KI.check, cls: ' pri', sub: t(out ? 'desk.gateLeaveOutSub' : 'desk.gateConfirmSub'), busy }), row(act('reopen'), t(out ? 'desk.gatePutBack' : 'desk.gateReopen'), { key: KI.back, cls: ' no', sub: t(out ? 'desk.gatePutBackSub' : 'desk.gateReopenSub'), busy })])}`;
      say = field(`gatewords:${x.work.id}`, t(out ? 'desk.gateWhyBackPh' : 'desk.gateMissingPh'), o, 'gate-reopen', ` data-dk-work="${esc(x.work.id)}" data-dk-call="${K}"`);
      foot = `${forWork(x.work, o)}<button class="dk-lk" data-view="plan/${esc(x.work.project)}">${KI.doc}${esc(t('desk.openPlan'))}</button>`;
    } else {
      const ch = g.choices || [];
      body = `<div class="dk-q">${esc(g.question)}</div>${rows(ch.map((op, k) => row(`data-dk="gate" data-dk-key="${K}" data-dk-work="${esc(x.work.id)}" data-k="${k}"`, op, { key: letterOf(k), busy })))}`;
      say = ownWords(x.key, o, 'gate-text', { opts: ch.length, extra: ` data-dk-work="${esc(x.work.id)}"` });
    }
  } else {
    const r = x.row;
    if (x.type === 'calls') {
      const words = r.question || r.waitsWith || t('desk.choiceOpen');
      const opts = r.options || [];
      body = `<div class="dk-q">${esc(words)}</div>${r.dialog && r.dialog.length ? `<pre class="dk-cmd">${esc(r.dialog.join('\n'))}</pre>` : ''}${rows(opts.map((op, k) => {
        // A short answer whole, rather than its label cut short.
        const label = /(…|\.\.\.)$/.test(op.label) && op.text && op.text.length <= 48 ? op.text : op.label;
        return row(`data-dk="reply" data-dk-key="${K}" data-k="${k}"`, label, { key: letterOf(k), busy });
      }))}`;
      if (r.ask !== 'dialog' || !opts.length) say = ownWords(x.key, o, 'reply', { opts: opts.length });
      foot = `<span>${esc(t(r.ask === 'dialog' ? 'pdesk.choiceInTab' : 'pdesk.askedInChat'))}</span>${r.program ? '' : openChat(x.key, o)}`;
    } else if (x.type === 'draft') {
      body = `<div class="dk-note">${esc(t('pdesk.draftInPrompt'))}</div><div class="dk-draft">${esc(r.draft || '')}</div>
${rows([row(`data-dk="draft-send" data-dk-key="${K}"`, t('desk.draftSend'), { key: KI.send, cls: ' pri', busy }), row(`data-dk="draft-clear" data-dk-key="${K}"`, t('desk.draftClear'), { key: KI.cross, cls: ' no', busy })])}`;
      foot = `<span></span>${openChat(x.key, o)}`;
    } else {
      const reply = r.reply ? `<div class="dk-reply md">${md(r.reply)}</div>` : r.recap ? `<div class="dk-reply plain">${esc(r.recap)}</div>` : '';
      body = reply ? `<div class="i-back">${reply}</div>` : '';
      if (!r.program) say = field(x.key, t('pdesk.sayWhatsNext'), o, 'reply');
      foot = `<span></span>${r.program ? '' : `<button class="dk-lk" data-dk="chat" data-dk-key="${K}" data-dk-last="1">${esc(t('pdesk.readInChat'))}</button>`}`;
    }
  }
  const chat = chatKeyOf(x);
  // A worker's request names who asks after the work: "Chord detection · Claude Code, Opus 5.5".
  const own = x.type === 'cp' && (x.cp.kind === 'permission' || x.cp.kind === 'call' || ((x.cp.kind === 'ask' || x.cp.kind === 'pick' || x.cp.kind === 'secret') && x.cp.question));
  const who = own ? workerWho(x) : '';
  const own1 = ownTitle(x.projectName, x.title);
  const ttl = [own1, who].filter(Boolean).join(' · ');
  const mach = (x.row && x.row.machine) || (x.cp && x.cp.machine) || null;
  const kind = (x.row && x.row.machineKind) || (x.cp && x.cp.machineKind) || null;
  const away = (x.row && x.row.away) || null;
  const head = `<div class="dk-hd"${headLink(chat, [x.projectName, own1].filter(Boolean).join(', '), o)}><div class="who"><div class="dk-proj">${esc(x.projectName)}${machineTag(mach, t, kind, away)}</div>${ttl ? `<div class="dk-ttl">${esc(ttl)}</div>` : ''}${away ? awayLines(away, o) : ''}</div></div>`;
  const footer = foot && foot !== '<span></span>' ? `<div class="dk-foot${own ? ' own' : ''}">${foot}</div>` : '';
  return `<article class="dk-card" data-dk-card="${K}" data-dk-pn="${esc(x.projectName || '')}"${chat ? ` data-dk-chat="${esc(chat)}"${x.type === 'back' ? ' data-dk-last="1"' : ''}` : ''} aria-label="${esc(own1 ? `${x.projectName}: ${own1}` : x.projectName)}">${callLead(x, o)}<div class="i-in">${head}${body}${say}${footer}${busy ? `<div class="dk-busy">${esc(t('desk.sending'))}</div>` : ''}</div></article>`;
}

const CHEV_UP = '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l5-5 5 5"/></svg>';
const CHEV_DOWN = '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7.5l5 5 5-5"/></svg>';

/** What a gate its worker passed in the file asks of the person: "The worker marked step 4 done. Is it?" */
export function fileOnlyAsk(g, t) {
  return g.fileOnly === 'removed' ? t('desk.gateOutAsk') : t('desk.gateDoneAsk', { n: g.n });
}

/** Such a gate in its own chat: its kind and step, the question, the step in one line, Confirm and Reopen side by side. */
function gateCompactHtml(x, o, busy) {
  const { t } = o;
  const g = x.work.gate;
  const out = g.fileOnly === 'removed';
  const plan = x.work.plan || {};
  const act = (a) => `data-dk="gate-decide" data-dk-key="${esc(x.key)}" data-dk-work="${esc(x.work.id)}" data-dk-act="${a}"`;
  return `<article class="dk-card dk-gcompact" data-dk-card="${esc(x.key)}" aria-label="${esc(`${x.projectName}: ${fileOnlyAsk(g, t)}`)}"><div class="i-in"><div class="dk-gk">${KI.gate}<b>${esc(t('pdesk.kindGate'))}</b>${plan.total ? `<span>${esc(t('pdesk.stepOf', { n: g.n, of: plan.total }))}</span>` : ''}</div><div class="dk-gq">${esc(fileOnlyAsk(g, t))}</div><div class="dk-gs" title="${esc(g.question || '')}">${esc(g.question || '')}</div>${rows([row(act('confirm'), t(out ? 'desk.gateLeaveOut' : 'desk.gateConfirm'), { key: KI.check, cls: ' pri', chev: false, busy }), row(act('reopen'), t(out ? 'desk.gatePutBack' : 'desk.gateReopen'), { key: KI.back, cls: ' no', chev: false, busy })])}${busy ? `<div class="dk-busy">${esc(t('desk.sending'))}</div>` : ''}</div></article>`;
}

/** What a call asks, in one line: its question, the command's why, what a session asked, a check to prove. */
export function callQuestion(x, t) {
  if (x.type === 'restart') return x.words.question || '';
  if (x.type === 'cp') {
    const cp = x.cp;
    const w = cp.words || {};
    if (cp.kind === 'call') return (w.call && w.call.title) || w.head || cp.title || '';
    if (cp.kind === 'approve') return cp.why || w.head || cp.title || '';
    return w.head || cp.title || '';
  }
  if (x.type === 'gate') return x.work.gate.fileOnly ? `${fileOnlyAsk(x.work.gate, t)} “${x.work.gate.question || ''}”` : x.work.gate.question || '';
  if (x.type === 'hand') return x.ask || x.text || '';
  if (x.type === 'sentback') return x.rounds === 1 ? t('desk.backCallOne', { text: x.text }) : t('desk.backCall', { n: x.rounds, text: x.text });
  const r = x.row || {};
  if (x.type === 'calls') return r.question || r.waitsWith || t('desk.choiceOpen');
  if (x.type === 'draft') return r.draft || t('pdesk.draftInPrompt');
  const said = String(r.recap || r.reply || '').replace(/[#*_`>|-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return said || x.title || '';
}

/**
 * A call seen and left unanswered, folded (the seen-cards picture B): its own
 * band's words over its whole question in bold, cut only at the line's end
 * (the kind in its colour with its mark, its project, how long it has
 * waited); a pick keeps a strip of its pictures, the recommended one's
 * letter blue; a chevron down. A tap opens it again in place, full.
 */
export function foldedCard(x, o) {
  const { t } = o;
  const [kw, mark, said] = kindOf(x);
  const kind = said || t(kw);
  const q = callQuestion(x, t);
  const at = ms(x.at);
  const now = o.now || Date.now();
  // Seen already, so never "new": how long it has waited, a minute at the least.
  const waited = Number.isFinite(at) ? t('pdesk.waitingFor', { time: span(x.at, now) }) : '';
  let strip = '';
  if (x.type === 'cp' && x.cp.kind === 'pick') {
    const cp = x.cp;
    const names = (cp.words || {}).variants || [];
    const rec = recOf(cp.words || {});
    strip = `<span class="fd-s" aria-hidden="true">${(cp.variants || []).map((v, k) => `<span class="fd-t">${variantMedia(cp, v, k, o)}<b${k === rec ? ' class="rk"' : ''}>${esc((names[k] && names[k].letter) || letterOf(k))}</b></span>`).join('')}</span>`;
  }
  const words = [kind, x.projectName, waited, q].filter(Boolean).join(', ');
  return `<article class="dk-card dk-fold" data-dk-card="${esc(x.key)}" data-dk-folded="1"><button class="fd" data-dk="unfold" data-dk-key="${esc(x.key)}" aria-label="${esc(t('desk.openFolded', { what: words }))}"><span class="fd-l"><span class="kd${said ? ' perm' : ''}">${mark}${esc(kind)}</span><span class="fd-p"><span class="fd-d">·</span>${esc(x.projectName)}</span>${waited ? `<span class="fd-w">${esc(waited)}</span>` : ''}</span><span class="fd-q">${esc(q)}</span>${strip}<span class="fd-c">${CHEV_DOWN}</span></button></article>`;
}

/** "Claude Code, Opus 5.5": the assistant of a worker's request and its model, as the piece of work names it. */
function workerWho(x) {
  const pw = (x.cp.words || {}).permission || (x.cp.words || {}).question || {};
  // A failure call names its assistant by itself (its lead says what happened to it).
  const name = x.cp.kind === 'call' ? assistantOf(x.cp) : String(pw.lead || '').replace(/ asks$/, '');
  const m = (x.work && x.work.model && (x.work.model.name || x.work.model.short)) || ((x.cp.permission || x.cp.question || x.cp.call) && (x.cp.permission || x.cp.question || x.cp.call).model) || null;
  return [name, m].filter(Boolean).join(', ');
}

/** A failure call's assistant by its full name: its lead without what happened ("Claude Code is out of usage"). */
const assistantOf = (cp) => String(((cp.words || {}).call || {}).lead || '').replace(/ (is |seems |moved |asks|needs ).*$/, '');

/**
 * A worker's failure call (docs/WORKERS.md section 8, in the permission
 * picture A's shape): what happened, large; its own words (or what it last
 * did) on the dark well under where they come from; its answers as rows,
 * the first blue; {reset} as this phone says the time.
 */
function callBody(x, cp, cw, o, busy) {
  const { t } = o;
  const K = esc(x.key);
  const id = esc(cp.id);
  const reset = (s) => String(s || '').replace(/\{reset\}/g, cw.resetsAt ? resetTime(cw.resetsAt, t, o.now) : '');
  const well = cw.command ? `<div class="g-cmd perm"><div class="dk-note h">${esc(cw.where || '')}</div><pre class="dk-cmd plain${cw.code ? '' : ' words'}">${esc(cw.command)}</pre></div>` : '';
  const rowsOut = (cw.options || []).map((op) => row(`data-dk="call-act" data-dk-key="${K}" data-dk-cp="${id}" data-dk-act="${esc(op.act)}" data-dk-said="${esc(reset(op.said))}"`, reset(op.label), { key: KI[op.mark] || KI.chev, cls: op.look === 'pri' ? ' pri' : op.look === 'no' ? ' no' : ' amber', sub: reset(op.sub || ''), busy }));
  return `<div class="dk-q">${esc(reset(cw.title || (cp.words && cp.words.head) || cp.title || ''))}</div>${well}${rows(rowsOut)}`;
}

/**
 * A worker's own permission request (docs/WORKERS.md, the permission picture
 * A): what it asks, large; the tool and folder over the command on the dark
 * well; Allow once (blue), Allow <rule> for this session, Edit then allow,
 * Refuse. Edit opens the command in a box of its own, sent as edited.
 */
function permissionBody(x, cp, pw, o, busy) {
  const { t } = o;
  const K = esc(x.key);
  const id = esc(cp.id);
  const q = (cp.words && cp.words.head) || cp.title || '';
  const well = `<div class="g-cmd perm"><div class="dk-note h">${esc(pw.where || '')}</div><pre class="dk-cmd${pw.code ? '' : ' plain'}">${esc(pw.command || cp.command || '')}</pre></div>`;
  const s = pw.session;
  const sessionLabel = s ? `${esc(s.before)}${s.rule ? `<code>${esc(s.rule)}</code>` : ''}${esc(s.after)}` : '';
  const rowsOut = [
    row(`data-dk="perm-once" data-dk-key="${K}" data-dk-cp="${id}"`, pw.once || t('desk.approve'), { key: KI.check, cls: ' pri', busy }),
    ...(s ? [`<button class="i-row amber" data-dk="perm-session" data-dk-key="${K}" data-dk-cp="${id}"${busy ? ' disabled' : ''}><span class="k">${KI.loop}</span><span class="t"><span>${sessionLabel}</span><small>${esc(s.sub || '')}</small></span><span class="c">${KI.chev}</span></button>`] : []),
    ...(pw.edit && !(o.editing && o.editing.has(x.key)) ? [`<button class="i-row amber" data-dk="perm-edit" data-dk-key="${K}" data-dk-cp="${id}"${busy ? ' disabled' : ''}><span class="k">${KI.pencil}</span><span class="t">${esc(pw.edit)}</span><span class="c">${KI.chev}</span></button>`] : []),
    row(`data-dk="perm-refuse" data-dk-key="${K}" data-dk-cp="${id}"`, pw.refuse || t('desk.deny'), { key: KI.cross, cls: ' no', busy }),
  ];
  // Edit then allow: the command in a box of its own; Enter (or its arrow) allows it as edited.
  const editing = pw.edit && o.editing && o.editing.has(x.key)
    ? `<form class="dk-say dk-edit has" data-dk-form="perm-edit" data-dk-key="edit:${K}" data-dk-call="${K}" data-dk-cp="${id}"><textarea name="say" rows="2" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" aria-label="${esc(pw.edit)}">${esc((o.drafts && o.drafts[`edit:${x.key}`]) ?? pw.command ?? '')}</textarea><button type="submit" aria-label="${esc(pw.allowEdited || '')}"${busy ? ' disabled' : ''}>${KI.send}</button></form>`
    : '';
  return `<div class="dk-q">${esc(q)}</div>${well}${rows(rowsOut)}${editing}`;
}

// ------------------------------------------------------------ the restart (the restart picture C)

const RS_MARK = kic('<g transform="scale(1.25)"><path d="M13 8a5 5 0 1 1-1.6-3.7"/><path d="M11.6 1.8v2.9H8.7"/></g>', 15, 1.5);
const RS_SPIN_I = '<svg class="rs-spin" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="8" cy="8" r="6" stroke-opacity=".25"></circle><path d="M8 2a6 6 0 0 1 6 6" stroke-linecap="round"></path></svg>';

/**
 * The restart as a call, first of Your calls: "Restart · 4 stopped" in blue with how long it waited, the question,
 * what stopped on one line, Resume all 4 (blue, the width left) and Review (the whole card as a sheet, app.js
 * renderRestart). Its taps are the card's own (data-rs-all, data-rs-review).
 */
export function restartCallHtml(x, o) {
  const { t } = o;
  const w = x.words;
  const at = ms(x.at);
  const now = o.now || Date.now();
  const waited = Number.isFinite(at) ? (now - at < 60000 ? `<span class="w">${esc(t('pdesk.isNew'))}</span>` : `<span class="w old">${esc(t('pdesk.waitingFor', { time: span(x.at, now) }))}</span>`) : '';
  const busy = !!(o.busy && o.busy.has(x.key));
  return `<article class="dk-card rs-call" data-dk-rs="${esc(x.mark)}" aria-label="${esc(t('restart.callA11y', { stopped: w.stopped, question: w.question, list: w.list }))}"><div class="i-lead"><div class="l"><span class="kd rs">${RS_MARK}${esc(w.kind)}</span><span class="i-pg"><span>· ${esc(w.stoppedShort)}</span></span>${waited}</div></div>
<div class="i-in"><div class="dk-q">${esc(w.question)}</div><div class="dk-note rs-what">${esc(w.list)}</div><div class="rs-acts"><button class="dk-opt pri" data-rs-all${busy ? ' disabled' : ''}>${esc(w.resumeAll)}</button><button class="dk-opt" data-rs-review aria-haspopup="dialog">${esc(w.review)}</button></div></div></article>`;
}

/** Its answered line: "Answered · Restart", "Resuming 2 of 4" (then "All 4 back"), every session under it, Review. */
export function restartLineHtml(x, o) {
  const w = x.words;
  const done = x.phase === 'done';
  return `<div class="dk-sent nt-ans rs-line${done ? '' : ' run'}" data-dk-rs-line="${done ? 'done' : 'resuming'}"><div class="nt-al"><div class="nt-ld"><span class="nt-lk">${done ? DI.check : RS_SPIN_I}${esc(w.answeredLead)}</span><span class="sep">·</span><b class="rs-k">${RS_MARK}${esc(w.kind)}</b></div><div class="nt-big">${esc(w.answered)}</div><div class="nt-sb">${esc(w.listAll)}</div></div><button class="nt-act" data-rs-review aria-haspopup="dialog">${esc(w.review)}</button></div>`;
}

/** How long a call answered from here keeps its answered line: its minute, or its decision's minute to undo and 5 s. */
export function sentKeep(s) {
  const u = s && s.decision && !s.decision.undone ? Date.parse(s.decision.until || '') : NaN;
  return Number.isFinite(u) ? Math.max(60000, u - (s.at || 0) + 5000) : s && s.decision && s.decision.undone ? Math.max(60000, s.decision.undone - (s.at || 0) + 8000) : 60000;
}
const UNDO_IC = '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 5.5L4 9l3.5 3.5"/><path d="M4.5 9H12a4 4 0 0 1 0 8h-2"/></svg>';
const mss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/**
 * A call answered from here: its answered line (the notifications picture A). "Answered · project title · just
 * now", what was chosen, and a decision an agent saved from it with Undo for its minute, a green edge draining
 * under the line; undone, it says so.
 */
export function sentLine(s, o) {
  const { t } = o;
  const now = o.now || Date.now();
  const d = s.decision || null;
  const until = d && !d.undone ? Date.parse(d.until || '') : NaN;
  const undo = Number.isFinite(until) && until > now;
  const when = now - (s.at || 0) < 60000 ? t('notice.justNow') : ago(new Date(s.at).toISOString(), t, now);
  const lead = d && d.undone ? `<span class="nt-lk und">${UNDO_IC}${esc(t('notice.undone'))}</span>` : `<span class="nt-lk">${DI.check}${esc(t('notice.answered'))}</span>`;
  const sub = d ? (d.undone ? t('dec.undone') : undo ? d.words : d.kept || d.words) : s.sub || '';
  const from = d && d.from ? d.from : s.at || now;
  const left = undo ? `<button class="nt-act undo" data-nt-undo="${esc(s.key)}">${UNDO_IC}${esc(t('notice.undo'))} <span class="t3" data-nt-until="${until}">${mss(until - now)}</span></button>` : '';
  const drain = undo ? `<i class="nt-drain" data-nt-until="${until}" data-nt-from="${from}" style="width:${Math.round((100 * (until - now)) / Math.max(1, until - from))}%"></i>` : '';
  return `<div class="dk-sent nt-ans${d && !d.undone ? ' dec' : ''}${d && d.undone ? ' und' : ''}" data-dk-sent="${esc(s.key)}"><div class="nt-al"><div class="nt-ld">${lead}<span class="sep">·</span><b>${esc(s.project)}</b> <span class="t2">${esc([s.title, when].filter(Boolean).join(' · '))}</span></div><div class="nt-big">${esc(s.big || s.what)}</div>${sub ? `<div class="nt-sb">${esc(sub)}</div>` : ''}</div>${left}${drain}</div>`;
}

// A piece of work in its own worktree (docs/CHECKER.md section 7): where it runs, what its Accept merged, what was
// tidied away, and the person's last Accept, Reopen, Roll back or Remove refused, in plain words.
const ownWt = (w) => (w.worktree && w.worktree.own ? w.worktree : null);
export function runsIn(w, t) {
  const wt = ownWt(w);
  return wt && wt.state === 'open' ? t('desk.runsIn', { folder: wt.name, branch: wt.branch }) : '';
}
// Where it runs, and a Roll back that brought it back (the phone has no detail to say it in).
const whereLine = (w, t) => { const wt = ownWt(w); return [runsIn(w, t), wt && wt.rolledBack ? t('desk.rolledBackShort', { time: clock(wt.rolledBack.at) }) : ''].filter(Boolean).join(' · '); };
const REFUSED = { accept: 'desk.refusedAccept', reopen: 'desk.refusedReopen', rollback: 'desk.refusedRollback', remove: 'desk.refusedRemove' };
export function refusedWords(w, t, acts) {
  const r = w.refused;
  return r && REFUSED[r.act] && (!acts || acts.includes(r.act)) ? t(REFUSED[r.act], { why: r.error }) : '';
}
export function mergedWords(w, t) {
  const wt = ownWt(w);
  const m = wt && wt.merged;
  if (!m) return '';
  const base = wt.baseBranch || 'main';
  const said = m.mode === 'ff' ? t('desk.mergedFf', { base, commit: m.proven }) : m.mode === 'merge' ? t('desk.mergedCommit', { base, commit: m.commit }) : t('desk.mergedNone', { base });
  return [said, tidyWords(wt, t)].filter(Boolean).join(' ');
}
export function tidyWords(wt, t) {
  if (wt.removed) return t(wt.removed.includes('worktree') ? 'desk.tidyRemoved' : 'desk.tidyRemovedBranch');
  const k = wt.kept;
  if (!k) return '';
  if (k.why === 'session') return t('desk.tidyKeptSession');
  if (k.why === 'uncommitted') return (k.n || (k.files || []).length) === 1 ? t('desk.tidyKeptFile', { list: (k.files || [])[0] || '' }) : t('desk.tidyKeptFiles', { n: k.n || (k.files || []).length, list: (k.files || []).slice(0, 3).join(', ') });
  if (k.why === 'unmerged') return t('desk.tidyKeptUnmerged');
  return t('desk.tidyKeptGit', { why: k.said || '' });
}
const confirmBox = (o, key, say, go, act, id) => `<div class="dk-confirm"><div class="dk-note">${esc(say)}</div><div class="dk-cf"><button class="dk-opt" data-dk="${act}-cancel" data-dk-work="${esc(id)}">${esc(o.t('desk.cancel'))}</button><button class="dk-opt pri" data-dk="${act}" data-dk-work="${esc(id)}"${o.busy && o.busy.has(`${act}:${id}`) ? ' disabled' : ''}>${esc(go)}</button></div></div>`;

// A plan's step marks, as the plan flow draws them (app.js PG): done, a gate passed, a branch taken, skipped, to do.
const AG = {
  done: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" style="fill: var(--ok)"/><path d="M5.3 9.3l2.4 2.4 5-5.2" stroke="#FFFFFF" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  gateDone: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1.2L16.8 9 9 16.8 1.2 9z" style="fill: var(--ok)"/><path d="M5.8 9.2l2.1 2.1 4.3-4.5" stroke="#FFFFFF" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  branch: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" style="fill: var(--ok)"/><path d="M9 14V10M9 10L5.6 5.2M9 10l3.4-4.8" stroke="#FFFFFF" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  skip: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7" fill="none" style="stroke: var(--idle)" stroke-width="1.4" stroke-dasharray="2 2"/></svg>',
  todo: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7.3" style="fill: var(--card); stroke: var(--idle)" stroke-width="1.5"/></svg>',
  gateTodo: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2.2L15.8 9 9 15.8 2.2 9z" style="fill: var(--card); stroke: var(--idle)" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  taken: '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="6" style="fill: var(--ok)"/><path d="M4.2 7.2l1.9 1.9 3.8-4" stroke="#FFFFFF" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  armSkip: '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="none" style="stroke: var(--idle)" stroke-width="1.4" stroke-dasharray="2 2"/></svg>',
  result: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" style="fill: var(--ok)"/><path d="M5.3 9.3l2.4 2.4 5-5.2" stroke="#FFFFFF" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  doc: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3.5 1.5h4.5l2.5 2.5v8.5h-7z"/><path d="M5.5 7h3M5.5 9.5h3"/></svg>',
  answer: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" style="stroke: var(--you)" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z"/></svg>',
  down: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5L6 8l3.5-3.5"/></svg>',
  up: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 7.5L6 4l3.5 3.5"/></svg>',
};
const stepGlyph = (s) => (s.state === 'skip' ? AG.skip : s.state !== 'done' ? (s.kind === 'gate' ? AG.gateTodo : AG.todo) : s.kind === 'gate' ? AG.gateDone : s.kind === 'branch' ? AG.branch : AG.done);
const STEP_KIND = { do: 'desk.stepKindDo', gate: 'desk.stepKindGate', branch: 'desk.stepKindBranch' };

/** "5 steps: 4 done, 1 skipped by you" (a finished plan's count, the accept-what picture A). */
export function stepCountWords(c, t) {
  const list = [t('desk.stepsCountDone', { n: c.done })];
  if (c.skipped) list.push(t(c.byYou ? 'desk.stepsCountSkippedYou' : 'desk.stepsCountSkipped', { n: c.skipped }));
  if (c.left) list.push(t('desk.stepsCountLeft', { n: c.left }));
  return t(c.total === 1 ? 'desk.stepsCountOne' : 'desk.stepsCount', { n: c.total, list: list.join(', ') });
}

// Numbers keep their unit on their line ("15.4 %").
const en = (s) => esc(s).replace(/(\d) %/g, '$1&nbsp;%');
// What a step shows once its card is open: its proof lines and file, the gate's question with the answer, the arms.
function stepSub(s, t) {
  const out = [];
  for (const p of s.proofs || []) out.push(`<div class="ac-ev">${AG.doc}<span>${en(p)}</span></div>`);
  if (s.file && (s.proofs || []).length) out.push(`<div class="ac-ev ac-fl"><span class="pl-file">${esc(s.file)}</span></div>`);
  if (s.kind === 'gate' && s.question) out.push(`<div class="ac-q">${en(s.question)}</div>`);
  if (s.kind === 'gate' && s.answer) out.push(`<div class="ac-ev">${AG.answer}<span>${esc(t('desk.youAnsweredLabel'))} <b>${en(s.answer)}</b></span></div>`);
  if (s.arms && s.arms.length) out.push(`<div class="ac-arms">${s.arms.map((a) => `<div class="ac-arm ${a.state === 'taken' ? 'on' : 'off'}">${a.state === 'taken' ? AG.taken : AG.armSkip}<span class="x"><b>${esc(t('desk.armIf', { cond: a.cond.toLowerCase() }))}</b>: ${en(a.then)}${a.state === 'taken' ? `<span class="o">${en(a.why ? t('desk.armTaken', { why: a.why }) : t('desk.armTakenBare'))}</span>` : ''}</span></div>`).join('')}</div>`);
  return out.length ? `<div class="ac-sub">${out.join('')}</div>` : '';
}

/**
 * Ready to accept for a plan with steps (the accept-what picture A, 2026-12-13): the result on top, then one row per
 * step with its result in a line. A tap opens the card where it is: the goal and done when, each step's proof, the
 * gate's question with the answer, the branch arms with the one taken; Less closes it. Its chat is a link at the
 * foot, never the tap (the chat has moved on to the next plan). Checks frozen at the start keep their tiles.
 */
function readyStepsCard(w, o) {
  const { t } = o;
  const ok = canAccept(w);
  const done = doneLine(w, o);
  const busy = !!(o.busy && o.busy.has(`accept:${w.id}`));
  const open = !!(o.accOpen && o.accOpen.has(w.id));
  const live = (w.sessions || []).find((s) => s.mine && s.shown) || (w.sessions || [])[0];
  const trace = live ? `<a class="dk-lk" href="${esc(traceHref(w.project, live.surfaceId))}">${DI.trace}${esc(t('desk.trace'))}</a>` : '';
  const chat = workChatKey(w);
  const n = countOf(w, t);
  const c = w.stepCount || { total: w.steps.length, done: w.steps.filter((s) => s.state === 'done').length, skipped: 0, left: 0 };
  const prov = w.total ? n.words : c.skipped ? t('desk.planDone') : t('desk.stepsDone');
  const fin = o.finished && o.finished(w.id);
  const res = w.result ? `<div class="ac-res">${AG.result}<div><div class="k">${esc(t('desk.theResult'))}</div><div class="t">${en(w.result.title)}</div>${w.result.line ? `<div class="w">${en(w.result.line)}</div>` : ''}</div></div>` : '';
  const goal = open ? [w.outcome ? `<div class="ac-goal"><b>${esc(t('desk.goal'))}</b>${en(w.outcome)}</div>` : '', w.doneWhen ? `<div class="ac-goal"><b>${esc(t('desk.doneWhen'))}</b>${en(w.doneWhen)}</div>` : ''].join('') : '';
  const rows = `<div class="ac-rows">${w.steps.map((s) => `<div class="ac-rw ${esc(s.state)}" data-ac-step="${s.n}"><span class="g">${stepGlyph(s)}</span><div class="ac-b"><div class="ac-n"><span class="ac-tag${s.kind === 'gate' ? ' gate' : ''}">${esc(t(STEP_KIND[s.kind] || 'desk.stepKindDo'))}</span>${en(s.name)}</div>${s.res ? `<div class="ac-r">${en(s.res)}</div>` : ''}${open ? stepSub(s, t) : ''}</div></div>`).join('')}</div>`;
  const checks = w.total ? tilesHtml(w, o) + byLine(w, t) : '';
  const toggle = `<button class="dk-lk ac-tg" data-dk="acc-open" data-dk-work="${esc(w.id)}" aria-expanded="${open}">${open ? AG.up : AG.down}${esc(t(open ? 'desk.less' : 'desk.eachStepProof'))}</button>`;
  const chatLk = open && chat ? `<button class="dk-lk" data-dk="chat" data-dk-key="${esc(chat)}">${DI.chat}${esc(t('desk.itsChat'))}</button>` : '';
  return `<article class="dk-acc ac-steps${open ? ' open' : ''}${fin ? ' nt-new' : ''}${done ? ' ac-done' : ''}" data-dk-work="${esc(w.id)}" data-dk-acc="${esc(w.id)}"${done ? ` data-dk-done="${esc(w.id)}"` : ''}><div class="dk-hd"><div class="who"><div class="dk-proj">${esc(w.projectName)}</div>${under(w, 'dk-ttl', 'div')}</div><span class="dk-prov${w.total && !n.all ? ' tk' : ''}">${esc(prov)}</span></div>
<div class="ac-meta">${fin ? `<span class="nt-fin">${esc(fin)}</span>` : ''}<span class="ac-cnt">${esc(stepCountWords(c, t))}</span></div>
${res}${checks}${goal}${rows}${w.waitsOn ? `<div class="dk-wo">${esc(t('desk.waitsOn', { title: w.waitsOn.title }))}</div>` : ''}${whereLine(w, t) ? `<div class="dk-where">${esc(whereLine(w, t))}</div>` : ''}
${done || acceptHtml(w, o, ok, busy)}
<div class="dk-foot ac-ft">${toggle}<span class="ac-lks">${chatLk}${trace}</span></div></article>`;
}

// Accept, the person's only, with why it is not live yet or why the hub refused it.
function acceptHtml(w, o, ok, busy) {
  const { t } = o;
  return `<button class="dk-opt pri" data-dk="accept" data-dk-work="${esc(w.id)}"${ok && !busy ? '' : ' disabled'}>${esc(t('desk.accept'))}</button>${refusedWords(w, t, ['accept']) ? `<div class="dk-refused" role="alert">${esc(refusedWords(w, t, ['accept']))}</div>` : ok ? '' : `<div class="dk-note">${esc(notYet(w, t))}</div>`}`;
}

/**
 * Done by itself (work done in place, docs/CHECKER.md section 7): in Accept's place on its result card, "Done at
 * 13:40 · Reopen"; Reopen makes it ready to accept again. '' for any other piece of work.
 */
export function doneLine(w, o) {
  if (!(w && w.state === 'accepted' && w.autoDone && w.accepted)) return '';
  const { t } = o;
  const busy = !!(o.busy && o.busy.has(`reopen:${w.id}`));
  const refused = refusedWords(w, t, ['reopen']);
  return `<div class="dk-donel" aria-label="${esc(t('desk.doneA11y', { title: w.title }))}"><span class="m">${DI.check}</span><span>${esc(t('desk.doneAt', { time: clock(w.accepted.at) }))} · <button class="dk-lk" data-dk="reopen" data-dk-work="${esc(w.id)}"${busy ? ' disabled' : ''}>${esc(t('desk.reopen'))}</button></span></div>${refused ? `<div class="dk-refused" role="alert">${esc(refused)}</div>` : ''}`;
}

/** What a piece of work done by itself came to, in one line: its result's headline, else "5 steps done". */
export function doneHeadline(w, t) {
  if (w.result && w.result.title) return w.result.title;
  const n = (w.stepCount && w.stepCount.total) || (w.plan && w.plan.total) || (w.steps || []).length || 0;
  return n === 1 ? t('desk.oneStepDone') : t('desk.nStepsDone', { n });
}

/**
 * Done by itself, under Done today, closed (the coordinator's note on picture A, 2026-12-13: three full cards pushed
 * Working a whole phone screen down): the accepted line's look, its result's headline in green, "Done at 13:40 ·
 * Reopen", What was done. A tap opens it in place into its result card (readyCard), whose Less closes it back.
 */
export function doneCompact(w, o) {
  const { t } = o;
  const busy = !!(o.busy && o.busy.has(`reopen:${w.id}`));
  const refused = refusedWords(w, t, ['reopen']);
  const fin = o.finished && o.finished(w.id);
  return `<div class="dk-sent ok dk-dl${fin ? ' nt-new' : ''}" data-dk-done="${esc(w.id)}" data-dk-acc="${esc(w.id)}" data-dk-work="${esc(w.id)}" role="group" aria-label="${esc(t('desk.doneA11y', { title: w.title }))}"><span class="m">${DI.check}</span><div class="x"><b>${esc(w.projectName)}</b> ${under(w, 't2')}<div class="dl-r">${en(doneHeadline(w, t))}</div><div class="dl-a">${fin ? `<span class="nt-fin">${esc(fin)}</span> ` : ''}${esc(t('desk.doneAt', { time: clock(w.accepted.at) }))} · <button class="dk-lk" data-dk="reopen" data-dk-work="${esc(w.id)}"${busy ? ' disabled' : ''}>${esc(t('desk.reopen'))}</button><button class="dk-lk dl-open" data-dk="acc-open" data-dk-work="${esc(w.id)}" aria-expanded="false">${AG.down}${esc(t('desk.whatWasDone'))}</button></div>${refused ? `<div class="dk-refused" role="alert">${esc(refused)}</div>` : ''}</div></div>`;
}

/**
 * Ready to accept: each frozen check with its proof, Accept the person's only; a plan's steps with their results.
 * Done by itself (Done today, opened from its line): the same card, "Done at 13:40 · Reopen" in Accept's place, Less
 * closing it back to its line.
 */
export function readyCard(w, o) {
  if (Array.isArray(w.steps) && w.steps.length) return readyStepsCard(w, o);
  const { t } = o;
  const ok = canAccept(w);
  const done = doneLine(w, o);
  const busy = !!(o.busy && o.busy.has(`accept:${w.id}`));
  // Each check its proof as a tile (public/proof-view.js, the checker picture C); a tap opens it full screen.
  const checks = tilesHtml(w, o) + byLine(w, t);
  const last = (w.checks || []).flatMap((c) => (c.proofs || []).map((p) => p.at)).filter(Boolean).sort().pop();
  const live = (w.sessions || []).find((s) => s.mine && s.shown) || (w.sessions || [])[0];
  const trace = live ? `<a class="dk-lk" href="${esc(traceHref(w.project, live.surfaceId))}">${DI.trace}${esc(t('desk.trace'))}</a>` : '';
  // Its count says what its tiles say: green once every check is proven, never for the worker's word alone.
  const n = countOf(w, t);
  const proven = w.total ? n.words : t('desk.stepsDone');
  const chat = workChatKey(w);
  return `<article class="dk-acc${o.finished && o.finished(w.id) ? ' nt-new' : ''}${done ? ' ac-done' : ''}" data-dk-work="${esc(w.id)}"${done ? ` data-dk-done="${esc(w.id)}"` : ''}${chat ? ` data-dk-chat="${esc(chat)}"` : ''}><div class="dk-hd"${headLink(chat, [w.projectName, ownTitle(w.projectName, w.title)].filter(Boolean).join(', '), o)}><div class="who"><div class="dk-proj">${esc(w.projectName)}</div>${under(w, 'dk-ttl', 'div')}</div>${o.finished && o.finished(w.id) ? `<span class="nt-fin">${esc(o.finished(w.id))}</span>` : ''}<span class="dk-prov${w.total && !n.all ? ' tk' : ''}">${esc(proven)}</span></div>
${checks}${w.waitsOn ? `<div class="dk-wo">${esc(t('desk.waitsOn', { title: w.waitsOn.title }))}</div>` : ''}${whereLine(w, t) ? `<div class="dk-where">${esc(whereLine(w, t))}</div>` : ''}
${done || acceptHtml(w, o, ok, busy)}
<div class="dk-foot"><span>${done ? `<button class="dk-lk ac-tg" data-dk="acc-open" data-dk-work="${esc(w.id)}" aria-expanded="true">${AG.up}${esc(t('desk.less'))}</button>` : last ? esc(t('pdesk.lastProof', { ago: ago(last, t, o.now) })) : ''}</span>${trace}</div></article>`;
}

/**
 * An accepted piece of work, today: "Accepted at 18:40 · Reopen". In its own worktree, what was merged and tidied,
 * and once its base branch moved on, Roll back in place of Reopen, said in words before it runs (a confirm here).
 */
export function acceptedLine(w, o) {
  const { t } = o;
  const wt = ownWt(w);
  const back = !!(wt && wt.undo === 'rollback');
  const busy = !!(o.busy && (o.busy.has(`reopen:${w.id}`) || o.busy.has(`rollback:${w.id}`)));
  const asking = back && o.confirm && o.confirm.has(`rollback:${w.id}`);
  const undo = back ? `<button class="dk-lk" data-dk="rollback-ask" data-dk-work="${esc(w.id)}"${busy ? ' disabled' : ''}>${esc(t('desk.rollBack'))}</button>` : `<button class="dk-lk" data-dk="reopen" data-dk-work="${esc(w.id)}"${busy ? ' disabled' : ''}>${esc(t('desk.reopen'))}</button>`;
  const merged = mergedWords(w, t);
  const refused = refusedWords(w, t, ['reopen', 'rollback']);
  return `<div class="dk-sent ok" data-dk-accepted="${esc(w.id)}"><span class="m">${DI.check}</span><div class="x"><b>${esc(w.projectName)}</b> ${under(w, 't2')}<div>${esc(t('desk.acceptedAt', { time: clock(w.accepted.at) }))} · ${undo}</div>${merged ? `<div class="dk-merged">${esc(merged)}</div>` : ''}${refused ? `<div class="dk-refused" role="alert">${esc(refused)}</div>` : ''}${asking ? confirmBox(o, `rollback:${w.id}`, t('desk.rollBackSay', { base: wt.baseBranch || 'main' }), t('desk.rollBackGo'), 'rollback', w.id) : ''}</div></div>`;
}

/** Moving: a piece of work (its proof so far, its Now line or what it waits on) or a session at work. */
export function movingLine(x, o) {
  const { t } = o;
  if (x.type === 'work') {
    const w = x.work;
    const right = [x.rest ? ago(w.activeAt, t, o.now) : w.startedAt ? span(w.startedAt, o.now) : null, w.model && w.model.short].filter(Boolean).join(' · ');
    const n = w.total ? countOf(w, t) : null;
    const pr = n ? `<span class="pr${n.all ? ' ok' : ''}">${esc(n.words)}</span>` : '';
    const now = w.waitsOn ? `<span class="wo">${esc(t('desk.waitsOn', { title: w.waitsOn.title }))}</span>` : `<span class="now">${esc(w.line || '')}</span>`;
    // Its worker's chat, as a working session's row and the Mac's row open it (2026-12-13: "Why tapping episode-tutor
    // opens the terminal view?"); the Live screen stays one tap away in the chat's head. No session, its project.
    const ws = workSession(w);
    // With none of its own, the session that drives it with another plan (mergeDriven), as the Mac's workChatKey.
    const dk = w.drivenBy ? `s:${w.drivenBy.key}` : null;
    const wk = liveChatKey(w) || (ws ? `s:${w.project}/${ws.surfaceId}` : null) || dk;
    const open = wk ? `data-dk="chat" data-dk-key="${esc(wk)}"` : `data-goto="${esc(w.project)}"`;
    // Where it runs, in its own worktree (docs/CHECKER.md section 7), and a Roll back that brought it back.
    const wt = ownWt(w);
    const where = whereLine(w, t);
    // A worker on a structured transport (docs/WORKERS.md, the card picture A): a cards or terminal chip, the stream's
    // Now line, and Open in terminal or Back to cards under the row.
    // Its worker's chat, as a working session's row opens it (2026-12-09: a piece of work had no way to its chat on the
    // Desk): Open its chat under the row, the chat in the panel beside the Desk on an iPad sideways.
    const ck = liveChatKey(w) || dk;
    const chat = ck ? openChat(ck, o) : '';
    // The plans its session drives besides this one, a line each under its row (mergeDriven).
    const also = alsoHtml(x.also, o);
    if (w.stream) return streamLine(w, o, { open: ws ? `data-dk="trace" data-dk-key="${esc(`s:${w.project}/${ws.surfaceId}`)}"` : open, chat, also });
    const line = `<button class="dk-mv" ${open}><span class="d"></span><span class="b"><span class="l1"><span class="p">${esc(w.projectName)}</span><span class="r">${esc(right)}</span></span>${under(w)}<span class="l3">${pr}${now}</span>${where ? `<span class="l4">${esc(where)}</span>` : ''}</span></button>`;
    // Stopped: its worktree may be thrown away, said in words before (a confirm here).
    if (wt && wt.removable) {
      const asking = o.confirm && o.confirm.has(`wt-remove:${w.id}`);
      const refused = refusedWords(w, t, ['remove']);
      return `<div class="dk-mvw">${line}${also}${chat ? `<div class="dk-mvls">${chat}</div>` : ''}${asking ? `<div class="dk-mvc">${confirmBox(o, `wt-remove:${w.id}`, t('desk.removeWorktreeSay', { folder: wt.name, branch: wt.branch }), t('desk.removeWorktreeGo'), 'wt-remove', w.id)}</div>` : `<button class="dk-lk dk-cknow" data-dk="wt-remove-ask" data-dk-work="${esc(w.id)}">${esc(t('desk.removeWorktree'))}</button>`}${refused ? `<div class="dk-refused dk-mvc" role="alert">${esc(refused)}</div>` : ''}</div>`;
    }
    // With the checker on: Check now, its checks proven at its last commit by a separate session (docs/CHECKER.md).
    const check = o.checkerOn && w.state !== 'accepted' ? `<button class="dk-lk dk-cknow" data-dk="check" data-dk-work="${esc(w.id)}"${o.busy && o.busy.has(`check:${w.id}`) ? ' disabled' : ''}>${esc(t('desk.checkNow'))}</button>` : '';
    if (!chat && !check) return also ? `<div class="dk-mvw">${line}${also}</div>` : line;
    return `<div class="dk-mvw">${line}${also}<div class="dk-mvls">${chat}${check}</div></div>`;
  }
  const r = x.row;
  // Its machine asleep or not answering (docs/REMOTE.md, F4, the asleep picture A): the row stays here, its dot
  // purple (asleep) or red (no answer), and says so where the Now line is, since when and what it was doing last,
  // with Wait and Try again now under it.
  if (r.away) return awayRow(x, o);
  const also = alsoHtml(x.also, o);
  const right = [t('desk.forTime', { time: span(r.nowAt || r.since, o.now) || '' }), r.model && r.model.short].filter(Boolean).join(' · ');
  // Waiting on its background work: what each does, the list opening under the row (bgLineHtml).
  const bg = hasBg(r.nowBg) ? r.nowBg : null;
  const now = bg ? bgLineHtml(bg, r.now, x.key, o, 'now work') : `<span class="now work">${esc(r.now || t('desk.nowWorking'))}</span>`;
  const row = `<button class="dk-mv" data-dk="chat" data-dk-key="${esc(x.key)}"><span class="d"></span><span class="b"><span class="l1"><span class="p">${esc(r.projectName)}${machineTag(r.machine, t, r.machineKind)}</span><span class="r">${esc(right)}</span></span>${under(r)}<span class="l3${bg ? ' bgl' : ''}">${tagOf(t('desk.sessionTag'), 'dash')}${now}</span>${nextWords(r.next) ? `<span class="l3 you">${esc(t('desk.thenYou', { next: nextWords(r.next) }))}</span>` : ''}</span></button>`;
  if (bg) return `<div class="dk-mvw dk-bgw">${row}${also}${bgListHtml(bg, x.key, o)}</div>`;
  return also ? `<div class="dk-mvw">${row}${also}</div>` : row;
}

/** A Moving row whose machine is away: its line (a button to its chat), then the away state and its actions. */
function awayRow(x, o) {
  const { t } = o;
  const r = x.row;
  const a = r.away;
  const right = [r.model && r.model.short, t(a.how === 'asleep' ? 'desk.awayAsleepFor' : 'desk.awaySilentFor', { time: span(a.since, o.now) || '' })].filter(Boolean).join(' · ');
  const row = `<button class="dk-mv away ${a.how}" data-dk="chat" data-dk-key="${esc(x.key)}"><span class="d"></span><span class="b"><span class="l1"><span class="p">${esc(r.projectName)}${machineTag(r.machine, t, r.machineKind, a)}</span><span class="r">${esc(right)}</span></span>${under(r)}</span></button>`;
  return `<div class="dk-mvw dk-awayw ${a.how}">${row}${alsoHtml(x.also, o)}<div class="dk-away">${awayLines(a, o)}${awayActs(r.key, a, o)}</div></div>`;
}

/**
 * Its machine away, in words (docs/REMOTE.md, F4): "devbox is asleep since 14:02" or "No answer from devbox since
 * 14:20", then what it was doing last ("Last seen: ...", for no answer "It may still be working. Last seen: ...").
 */
export function awayLines(a, o) {
  const { t } = o;
  const head = t(a.how === 'asleep' ? 'desk.awayAsleep' : 'desk.awaySilent', { machine: a.machine, time: clock(a.since) });
  const last = a.lastNow ? t(a.how === 'asleep' ? 'desk.awayLastSeen' : 'desk.awayMayWork', { now: a.lastNow }) : a.how === 'asleep' ? '' : t('desk.awayMayWorkAlone');
  return `<div class="aw-l ${a.how}">${a.how === 'asleep' ? DI.moon : DI.unlinked}<b>${esc(head)}</b></div>${last ? `<div class="aw-s">${esc(last)}</div>` : ''}`;
}

/** Wait (an alert when it is back; pressed again, no alert) and Try again now, on work whose machine is away. */
export function awayActs(key, a, o) {
  const { t } = o;
  const busy = o.busy && o.busy.has(`away:${key}`);
  const wait = a.waiting
    ? `<button class="aw-b on" data-dk="away-unwait" data-dk-key="${esc(key)}" aria-pressed="true" title="${esc(t('desk.awayWaitingTip'))}">${DI.check}${esc(t('desk.awayWaiting'))}</button>`
    : `<button class="aw-b wait ${a.how}" data-dk="away-wait" data-dk-key="${esc(key)}" aria-pressed="false">${DI.bell}${esc(t(a.how === 'asleep' ? 'desk.awayWaitAsleep' : 'desk.awayWait'))}</button>`;
  return `<div class="aw-acts">${wait}<button class="aw-b" data-dk="away-retry" data-dk-key="${esc(key)}"${busy ? ' disabled' : ''}>${DI.again}${esc(t(busy ? 'desk.awayTrying' : 'desk.awayRetry'))}</button></div>`;
}

/**
 * The end of its chat while its machine is away (the asleep picture A, the phone's chat): the state in a card, with
 * what it was doing and Wait and Try again now; then his words that wait for it, each "Waits for devbox, goes when it
 * is back" (or why it was not sent yet).
 */
export function awayChatHtml(a, waiting, o) {
  const { t } = o;
  const out = [];
  if (a) {
    const turn = o.working;
    const head = a.how === 'asleep' ? t(turn ? 'desk.awayChatAsleepTurn' : 'desk.awayChatAsleep', { machine: a.machine, time: clock(a.since) }) : t('desk.awayChatSilent', { machine: a.machine, time: clock(a.since) });
    const rest = [a.how === 'asleep' ? null : t('desk.awayChatMayWork'), a.lastNow ? t('desk.awayChatLastSeen', { now: a.lastNow }) : null, a.how === 'asleep' && turn ? t('desk.awayChatTurnGoesOn') : t('desk.awayChatWordsWait')].filter(Boolean).join(' ');
    out.push(`<div class="ch-away ${a.how}" role="status">${a.how === 'asleep' ? DI.moon : DI.unlinked}<div class="w"><p><b>${esc(head)}</b> ${esc(rest)}</p>${o.rowKey ? awayActs(o.rowKey, a, o) : ''}</div></div>`);
  }
  for (const w of waiting || []) {
    // The pictures and files held with them, from the hub's copy (or this phone's, a moment before the hub has them).
    const files = (w.files || []).map((f) => ({ ...f, src: f.src || (f.picture ? f.url : null), type: f.type || '' }));
    out.push(`<div class="ch-me ch-waits"><div class="ch-wait-l">${DI.clock}${esc(w.why ? t('desk.awayNotYet', { why: w.why }) : t('desk.awayWaits', { machine: (a && a.machine) || o.machine || '' }))}</div><div class="bb">${sentFiles(files, () => '', t)}${esc(w.text || '')}</div></div>`);
  }
  return out.join('');
}

/** A clock time in the phone's words: "14:12". */
const hhmm = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''; };

/**
 * A piece of work whose worker runs on cards or was taken over in its
 * terminal: its chip, its Now line from the stream (the call it makes, the
 * command in code type, how long), or that the person took it over; then
 * Open in terminal or Back to cards, a link under the row.
 */
export function streamLine(w, o, { open, chat = '', also = '' }) {
  const { t } = o;
  const st = w.stream || {};
  const cards = st.drive !== 'terminal';
  // "for 4 min · Opus 5.5" on cards, since it started; "2 h · gpt-5.4" since its terminal was opened.
  const since = st.since ? span(st.since, o.now) : '';
  const model = (w.model && (w.model.name || w.model.short)) || st.modelName || '';
  const right = [since ? (cards ? t('desk.forTime', { time: since }) : since) : null, model].filter(Boolean).join(' · ');
  const chip = `<span class="dk-chip ${cards ? 'cards' : 'term'}">${cards ? KI.cards : KI.term}${esc(t(cards ? 'desk.chipCards' : 'desk.chipTerminal'))}</span>`;
  const n = st.now || {};
  const secs = n.at && !n.rest ? Math.max(0, Math.round(((o.now || Date.now()) - Date.parse(n.at)) / 1000)) : null;
  // What went wrong, said by its stream (a sign-in it lacks, a stop by itself), in place of its Now line.
  const nowHtml = cards && st.error ? `<span class="l3 serr">${esc(st.error)}</span>` : cards
    ? `<span class="l3 snow">${n.text ? `<span class="dot"></span><span class="nw">${n.verb && n.code ? `${esc(n.verb)} <code>${esc(n.code)}</code>` : esc(n.text)}</span>${secs != null && secs < 3600 ? `<span class="sec">${esc(secs < 60 ? `${secs} s` : `${Math.round(secs / 60)} min`)}</span>` : ''}` : `<span class="nw">${esc(t('desk.nowWorking'))}</span>`}</span>`
    : st.signingIn ? `<span class="l3 took">${esc(t('desk.signingIn'))}</span>`
      // Moved there because its stream changed (docs/WORKERS.md section 8): when, and why.
      : st.moved ? `<span class="l3 took">${esc(t('desk.movedOver', { time: hhmm(st.moved.at), what: st.moved.what || '' }))}</span>`
        : `<span class="l3 took">${esc(t('desk.tookOver', { time: hhmm(st.since) }))}</span>`;
  const busy = o.busy && o.busy.has(`stream:${w.id}`);
  // Open in terminal on a turn that moves stops it: asked first, in the Desk's own confirm (docs/WORKERS.md section 6).
  const asking = cards && o.confirm && o.confirm.has(`takeover:${w.id}`);
  const link = asking ? `<div class="dk-mvc">${confirmBox(o, `takeover:${w.id}`, t('desk.takeoverSay'), t('desk.takeoverGo'), 'takeover-go', w.id)}</div>`
    : `<button class="dk-lk dk-stl" data-dk="${cards ? 'takeover' : 'handback'}" data-dk-work="${esc(w.id)}"${busy ? ' disabled' : ''}>${cards ? KI.term : KI.cards}${esc(t(cards ? 'desk.openInTerminal' : 'desk.backToCards'))}</button>`;
  // Open its chat beside Open in terminal (its worker's chat, movingLine).
  const links = chat && !asking ? `<div class="dk-mvls dk-stls">${link}${chat}</div>` : `${link}${chat ? `<div class="dk-mvls dk-stls">${chat}</div>` : ''}`;
  return `<div class="dk-mvw dk-stream"><button class="dk-mv" ${open}><span class="d"></span><span class="b"><span class="l1"><span class="p">${esc(w.projectName)}</span><span class="r">${esc(right)}</span></span>${under(w)}<span class="l3">${chip}</span>${nowHtml}</span></button>${also}${links}</div>`;
}

/** What a session said the person does next (`ravenry next`): the hub's row carries it as { text, at } (server/sessionnext.mjs view). */
export const nextWords = (n) => (n && typeof n === 'object' ? n.text || '' : n || '');

/** Waiting on others: the session (or project), since when, what it waits on. */
export function waitLine(w, o) {
  const { t } = o;
  const when = w.since ? ago(w.since, t, o.now) : '';
  const what = w.waitingOn ? t('desk.waitingOnWhat', { what: w.waitingOn }) : t('desk.waitingOnOthers');
  // Its session's Live screen (what it waits on, as it shows it); a project with no session named, its project as before.
  const open = w.surfaceId ? `data-dk="chat" data-dk-key="${esc(`s:${w.project}/${w.surfaceId}`)}"` : `data-goto="${esc(w.project)}"`;
  return `<button class="dk-mv" ${open}><span class="d wait"></span><span class="b"><span class="l1"><span class="p">${esc(w.projectName)}</span><span class="r">${esc(when)}</span></span>${under(w)}<span class="l3"><span class="wt">${esc(what)}</span></span></span></button>`;
}

// ------------------------------------------------------------ a session's chat

/**
 * A session's chat as bubbles (GET /api/desk/chat's items, oldest first):
 * the person's words and answered cards on the right in their tint, the
 * session's replies on the left in grey as Markdown, the steps between as
 * one quiet line, the step it is on at the foot. `o`: { t, key, more (an
 * older page exists), loading }.
 */
export function chatHtml(items, o) {
  const { t } = o;
  const img = (ref) => `/api/desk/chat/image?key=${encodeURIComponent(o.key)}&ref=${encodeURIComponent(ref)}`;
  const out = [];
  if (o.more) out.push(`<button class="dk-lk ch-older" data-dk="chat-older">${esc(t(o.loading ? 'desk.chatLoadingEarlier' : 'pdesk.chatEarlier'))}</button>`);
  for (const it of items || []) {
    if (it.kind === 'you') {
      const pics = (it.images || []).map((p) => `<img src="${esc(img(p.ref))}" alt="${esc(t('desk.chatScreenshot'))}" loading="lazy">`).join('');
      // Sent to a session on another machine: it went there, beside its work (the files picture A).
      const there = o.machine && (it.files || []).length && !it.pending ? `<span class="ch-sent">${DI.check}${esc(t('desk.sentToMachine', { machine: o.machine }))}</span>` : '';
      // His command's output under it takes the chat's reading width (ch-me.run), never his bubble's.
      const run = runHtml(it, o);
      // A prompt Ravenry sent for him (server/sentby.mjs): his words or what he did as the bubble, a quiet "Sent by
      // Ravenry" under it that opens the whole text in place; the hub's own line (auto) said as Ravenry's.
      const by = it.sent ? sentByHtml(it, o) : '';
      const who = it.sent && it.sent.auto ? t('desk.chatRavenry') : t('desk.chatYou');
      out.push(`<div class="ch-me${run ? ' run' : ''}${it.sent ? ' by' : ''}"${it.sent ? ` aria-label="${esc(t('desk.chatSentA11y', { who, said: it.text || '' }))}"` : ''}><div class="ch-meta"><b${it.sent && it.sent.auto ? ' class="rv"' : ''}>${esc(who)}</b>${esc(clock(it.at))}</div><div class="bb${it.shell || it.slash ? ' sh' : ''}">${pics}${sentFiles(it.files, img, t)}${esc(it.text || '')}${there}</div>${by}${run}${sendMark(it, o)}</div>`);
    } else if (it.kind === 'card' && answeredCard(it, o)) {
      out.push(answeredCard(it, o));
    } else if (it.kind === 'card') {
      const what = it.declined ? t('desk.chatDeclined') : it.card === 'pick' && it.answer && !it.said ? t('desk.chatPicked', { label: it.answer }) : it.card === 'doneWhen' ? t('desk.chatDoneWhenAsked') : it.card === 'plan' ? t('desk.chatPlanSet', { title: it.title || '' }) : it.card === 'secret' ? t('desk.chatSecretGiven') : it.answer || it.title || '';
      out.push(`<div class="ch-me"><div class="ch-meta"><b>${esc(t('desk.chatYou'))}</b>${esc(clock(it.at))} · ${esc(t(it.card === 'pick' ? 'desk.chatOnPick' : 'desk.chatOnCard'))}</div><div class="bb">${esc(what)}${it.note ? `<div class="ch-note">${esc(it.note)}</div>` : ''}</div></div>`);
    } else if (it.kind === 'steps') {
      const bits = [t(it.count === 1 ? 'desk.chatStepOne' : 'desk.chatSteps', { n: it.count }), it.what, it.commits ? t(it.commits === 1 ? 'desk.chatOneCommit' : 'desk.chatCommits', { n: it.commits }) : null].filter(Boolean);
      out.push(`<div class="ch-st">› ${esc(bits.join(' · '))}</div>`);
    } else if (it.kind === 'reply') {
      out.push(`<div class="ch-it" data-ch-reply="1"${it.at ? ` data-ch-at="${esc(it.at)}"` : ''}><div class="ch-meta">${esc(t('desk.chatThem'))} ${esc(clock(it.at))}</div><div class="bb md">${md(it.text)}${it.cut ? `<p class="ch-cut">${esc(t('desk.chatReplyCut'))}</p>` : ''}</div>${(it.files || []).map((f) => madeFileHtml(f, t)).join('')}</div>`);
    } else if (it.kind === 'live') {
      out.push(thinkHtml({ text: it.text, tool: it.tool, since: ms(it.since) }, o));
    } else if (it.kind === 'earlier') {
      out.push(`<div class="ch-st ch-earlier">${esc(t('desk.chatEarlier'))}</div>`);
    } else if (it.kind === 'stopped') {
      out.push(`<div class="ch-st ch-stopped">${KI.cross}${esc(t('desk.chatStopped'))} ${esc(clock(it.at))}</div>`);
    } else if (it.kind === 'compacted') {
      // Claude Code compacted its context here: a quiet line at its time, never the person's bubble.
      out.push(`<div class="ch-st ch-compacted">${esc(t(it.idle ? 'desk.chatCompactedIdle' : 'desk.chatCompacted'))} ${esc(clock(it.at))}</div>`);
    }
  }
  // Nothing read yet: its first read did not come back and is read again (`retry`), the hub cannot read it, or nothing said.
  if (!(items || []).length && !o.loading && !o.think) out.push(`<p class="dk-empty">${esc(t(o.retry ? 'desk.chatRetrying' : o.soon ? 'desk.chatSoon' : o.error ? 'desk.chatCantRead' : 'desk.chatNothing'))}</p>`);
  // A chat shown from what this page kept (or read before) whose read of what is new did not come back: said under its
  // last items while it is read again, so what shows is never taken for all there is.
  else if (o.retry && (items || []).length) out.push(`<p class="ch-st ch-retry">${esc(t('desk.chatRetrying'))}</p>`);
  // Its machine away (docs/REMOTE.md, F4): the chat ends with that state, then his words that wait for it.
  if (o.away || (o.waiting || []).length) out.push(awayChatHtml(o.away, o.waiting, o));
  // Its bubble while it works on a reply (the think picture A): last, under the person's words.
  if (o.think && !o.away) out.push(thinkHtml(o.think, o));
  // Its calls still waiting, drawn as the Desk draws them (app.js renderDeskChat): at the foot after everything else,
  // the oldest first, what waits the last thing over the box.
  for (const html of o.calls || []) out.push(`<div class="ch-call">${html}</div>`);
  return out.join('');
}

// Which sent prompt is open (app.js `chat-sent`): its time and its text's length, the same across reads.
export const sentKey = (it) => `${it.at || ''}|${((it.sent && it.sent.full) || '').length}`;

// "Sent by Ravenry" under a prompt Ravenry sent for him, small and quiet; pressed, the whole text it sent opens under it
// (`o.openSent`, by sentKey), pressed again it folds.
function sentByHtml(it, o) {
  const { t } = o;
  const key = sentKey(it);
  const open = !!(o.openSent && o.openSent.has(key));
  const chev = svg(open ? '<path d="M6 12l4-4 4 4"/>' : '<path d="M6 8l4 4 4-4"/>', 11);
  const tag = `<button class="ch-by" data-dk="chat-sent" data-dk-key="${esc(key)}" aria-expanded="${open}" title="${esc(t(open ? 'desk.chatSentHide' : 'desk.chatSentShow'))}">${esc(t('desk.chatSentBy'))}${chev}</button>`;
  return open ? `${tag}<div class="ch-byfull">${esc(it.sent.full || '')}</div>` : tag;
}

// His message on its way (app.js chatPost): "Sending" under his bubble until the hub says it was typed; refused, why
// in the failure colour and Try again.
function sendMark(it, o) {
  if (it.sending === 'sending') return `<div class="ch-sending">${esc(o.t('desk.chatSending'))}</div>`;
  // Not sent: its x dismisses it, Try again sends it again; his own half-typed words in its prompt the cause, Clear it and send.
  if (it.sending === 'failed') return `<div class="ch-failed" role="alert"><button class="ch-x" data-dk="chat-dismiss" data-dk-key="${esc(String(it.pid))}" aria-label="${esc(o.t('desk.chatDismiss'))}">${KI.cross}</button><span>${esc(o.t('desk.chatNotSent', { why: it.why || '' }))}</span>${it.draft ? `<button class="dk-lk" data-dk="chat-clear-send" data-dk-key="${esc(String(it.pid))}">${esc(o.t('desk.chatClearSend'))}</button>` : ''}<button class="dk-lk" data-dk="chat-retry" data-dk-key="${esc(String(it.pid))}">${esc(o.t('notice.tryAgain'))}</button></div>`;
  return '';
}

/** The lines a command's output shows folded, before Show all. */
export const RUN_LINES = 8;
/** A command's item's key, for its output opened (Show all): its time and words. */
export const runKey = (it) => `${it.at || ''}|${it.text || ''}`;

/**
 * What the person's own command gave back, under their "! command" or "/command" bubble (2026-12-01: "Sending a !
 * has no feedback in the new chat"): one compact monospace block, its state first (running with its dot, ok, ok with
 * no output, failed with its exit code when known; a slash command's "/compact ran"), then its output's first
 * RUN_LINES lines, its errors in the failure colour, and "Show all N lines" opening the rest in place
 * (`o.openRuns`, by runKey). `o.now`: this page's clock, for how long it has run.
 */
export function runHtml(it, o) {
  const r = it.run;
  if (!r || !(it.shell || it.slash)) return '';
  const { t } = o;
  const name = it.slash ? String(it.text || '').split(/\s/)[0] : '';
  let word, cls = r.state, mark;
  if (r.state === 'running') {
    const since = Date.parse(it.at || '');
    const s = Number.isFinite(since) ? Math.floor(((o.now || Date.now()) - since) / 1000) : 0;
    word = it.slash ? t('desk.chatSlashRunning', { name }) : s >= 5 ? t('desk.chatRunRunningFor', { time: runFor(s) }) : t('desk.chatRunRunning');
    mark = '<span class="live"></span>';
  } else if (r.state === 'failed') {
    word = it.slash ? t('desk.chatSlashFailed', { name }) : r.code != null ? t('desk.chatRunFailedCode', { code: r.code }) : t('desk.chatRunFailed');
    mark = KI.cross;
  } else {
    word = it.slash ? t('desk.chatSlashRan', { name }) : r.lines ? t('desk.chatRunOk') : t('desk.chatRunOkEmpty');
    mark = KI.check;
  }
  const since = r.state === 'running' && !it.slash && Number.isFinite(Date.parse(it.at || '')) ? ` data-ch-run="${Date.parse(it.at)}"` : '';
  const lines = [...(r.out ? r.out.split('\n').map((l) => ['o', l]) : []), ...(r.err ? r.err.split('\n').map((l) => ['e', l]) : [])];
  const key = runKey(it);
  const open = !!(o.openRuns && o.openRuns.has(key));
  const shown = open ? lines : lines.slice(0, RUN_LINES);
  const body = shown.length ? `<div class="rb">${shown.map(([k, l]) => `<span class="${k}">${esc(l) || ' '}</span>`).join('')}</div>` : '';
  const more = lines.length > RUN_LINES ? `<button class="dk-lk rm" data-dk="chat-run" data-dk-key="${esc(key)}">${esc(open ? t('desk.chatRunShowLess') : t('desk.chatRunShowAll', { n: r.lines || lines.length }))}</button>` : '';
  const cut = open && r.cut ? `<div class="rc">${esc(t('desk.chatRunCut'))}</div>` : '';
  return `<div class="ch-run ${cls}" aria-label="${esc(t('desk.chatRunA11y', { cmd: it.text || '', state: word }))}"><div class="rh">${mark}<span${since}>${esc(word)}</span></div>${body}${cut}${more}</div>`;
}
// How long a command has run: "40 s", "3 min", "1 h 5 min".
function runFor(s) {
  const m = Math.floor(s / 60), h = Math.floor(m / 60);
  return s < 60 ? `${s} s` : m < 60 ? `${m} min` : `${h} h${m % 60 ? ` ${m % 60} min` : ''}`;
}
export { runFor };

/**
 * A card the person answered, in its place in the chat, as the Desk drew it and small (2026-12-01: "the cards and
 * card choices are not visible in chat"): the kind's mark and word in orange as the Desk's band has them, the
 * question, each option with its key letter and the one chosen in his tint with a check, his words when he answered
 * in words, his no, the command an approve ran, a pick's pictures small beside their letters. Null for a card with no question known (a line read alone, the
 * done-when ask, a secret): its answer's own bubble then.
 */
function answeredCard(it, o) {
  const { t } = o;
  const kinds = { ask: ['pdesk.kindQuestion', KI.ask], pick: ['pdesk.kindPick', KI.pick], approve: ['pdesk.kindApprove', KI.approve] };
  if (!it.title || !kinds[it.card]) return null;
  const [kw, mark] = kinds[it.card];
  const opts = it.card === 'pick'
    ? (it.variants || []).map((v, k) => {
      const l = String(v.name || v.label || '');
      // Its picture small beside its letter (the Desk's pick card's, from the hub; a page as its picture), a video's none.
      const pic = it.checkpoint && v.type !== 'video' ? `/api/checkpoints/${encodeURIComponent(it.checkpoint)}/variants/${k}${v.type === 'html' ? '?as=png' : ''}` : null;
      return { key: l.length <= 2 ? l : letterOf(k), text: l.length <= 2 ? v.description || l : l, sub: l.length <= 2 ? '' : v.description || '', pic };
    })
    : (it.options || []).map((x, k) => ({ key: letterOf(k), text: x, sub: '' }));
  const chosen = it.declined ? -1 : Number.isInteger(it.chosen) ? it.chosen : opts.findIndex((x) => x.text === it.answer);
  // The option the agent recommended (the recommended mark picture B): its letter blue unless chosen, and the line
  // under the question, "Recommended B, you took it" or "you chose C".
  const rec = it.recommended && Number.isInteger(it.recommended.index) ? it.recommended : null;
  const row = (x, on, k = -1) => `<div class="cd-o${on ? ' on' : ''}${x.pic ? ' has-th' : ''}"><span class="k${!on && rec && k === rec.index ? ' rk' : ''}">${on ? KI.check : esc(x.key)}</span>${x.pic ? `<img class="th" src="${esc(x.pic)}" alt="" loading="lazy">` : ''}<span class="t">${esc(x.text)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></div>`;
  const rowsHtml = opts.map((x, k) => row(x, k === chosen, k));
  const recHtml = rec ? `<div class="rline"><span class="mk">${esc(rec.letter || '')}</span><span>${esc(rec.lead || '')}${rec.you ? `, <b>${esc(rec.you)}</b>` : ''}</span></div>` : '';
  // His answer that is none of its options: his words, or the approve's yes; his no.
  if (it.declined) rowsHtml.push(`<div class="cd-o no"><span class="k">${KI.cross}</span><span class="t">${esc(t('desk.chatDeclined'))}</span></div>`);
  else if (it.card === 'approve') rowsHtml.push(row({ text: t(/edit/.test(it.answer || '') ? 'desk.chatApprovedEdited' : 'desk.chatApproved') }, true));
  else if (chosen < 0 && it.answer) rowsHtml.push(row({ text: it.answer }, true));
  const cmd = it.card === 'approve' && it.command ? `<pre class="cd-cmd">${esc(it.command)}</pre>` : '';
  const id = it.checkpoint ? ` data-ch-card="${esc(it.checkpoint)}"` : '';
  return `<div class="ch-me ch-cd"${id}><div class="ch-meta"><b>${esc(t('desk.chatYou'))}</b>${esc(clock(it.at))} · ${esc(t(it.card === 'pick' ? 'desk.chatOnPick' : 'desk.chatOnCard'))}</div><div class="cd"><div class="cd-l">${mark}${esc(t(kw))}</div><div class="cd-q">${esc((it.card === 'approve' && it.why) || it.title)}</div>${recHtml}${cmd}<div class="cd-rows">${rowsHtml.join('')}</div>${it.note ? `<div class="ch-note">${esc(it.note)}</div>` : ''}</div></div>`;
}

// The files the person sent from the chat, in their bubble (the attach picture A): a picture as a thumbnail (from
// the hub by its ref, or on its way, from this phone), any other file as a row with its name and size.
/** The machine a session runs on, beside its project's name, only when not this Mac (docs/REMOTE.md, the row picture A). */
export function machineTag(m, t, kind = null, away = null) {
  return m ? `<span class="mtag${away ? ` ${away.how}` : ''}" title="${esc(t('desk.runsOnMachine', { machine: m }))}" aria-label="${esc(t('desk.runsOnMachine', { machine: m }))}">${kind === 'mac' ? DI.screen : DI.machine}${esc(m)}</span>` : '';
}

/**
 * A file a session made on another machine, under its reply (the files picture A): a picture drawn whole with its
 * name, size and machine under it; any other file its kind's mark; each with Open (the file itself, full screen)
 * and Download (saved to the phone). Its bytes come through the hub (GET /api/desk/file).
 */
export function madeFileHtml(f, t) {
  // A picture's size in pixels first (the files inline picture A: "2880 × 1800 · 2.1 MB · on devbox").
  const px = f.width && f.height ? t('desk.filePixels', { w: f.width, h: f.height }) : null;
  const sub = [px, f.size != null ? fileSize(f.size) : null, f.machine ? t('desk.fileOnMachine', { machine: f.machine }) : null].filter(Boolean).join(' · ');
  const dl = `${f.url}${f.url.includes('?') ? '&' : '?'}download=1`;
  const acts = `<span class="acts"><a class="mf-b" href="${esc(f.url)}" target="_blank" rel="noopener" data-file-open="1" aria-label="${esc(t('desk.fileOpenA11y', { name: f.name }))}">${DI.open}${esc(t('desk.fileOpen'))}</a><a class="mf-b gh" href="${esc(dl)}" download="${esc(f.name)}" data-file-save="1" aria-label="${esc(t('desk.fileDownloadA11y', { name: f.name }))}">${DI.save}${esc(t('desk.fileDownload'))}</a></span>`;
  const words = `<span class="w"><b>${esc(f.name)}</b><span>${esc(sub)}</span></span>`;
  if (f.picture) return `<div class="ch-made mpic"><a href="${esc(f.url)}" target="_blank" rel="noopener" class="im"><img src="${esc(f.url)}" alt="${esc(t('desk.chatPicture', { name: f.name }))}" loading="lazy"></a><div class="ft">${words}${acts}</div></div>`;
  const ext = (f.name.split('.').pop() || '').toUpperCase().slice(0, 4);
  return `<div class="ch-made mdoc"><span class="bd${ext === 'PDF' ? ' pdf' : ''}">${esc(ext || 'FILE')}</span>${words}${acts}</div>`;
}

function sentFiles(files, img, t) {
  return (files || []).map((f) => {
    const src = f.src || (f.ref ? img(f.ref) : null);
    if (src && (f.type || '').startsWith('image/')) return `<img class="ch-pic" src="${esc(src)}" alt="${esc(t('desk.chatPicture', { name: f.name || '' }))}" loading="lazy">`;
    return `<span class="ch-file">${DI.file}<span class="nm">${esc(f.name || '')}</span>${f.size != null ? `<span class="sz">${esc(fileSize(f.size))}</span>` : ''}</span>`;
  }).join('');
}

/**
 * What the person picked to send, over their words in the chat's box (the attach picture A): a picture as a
 * thumbnail, any other file as a row with its name and size, each with its remove mark (data-dk="chat-unpick").
 * `picks`: [{ id, name, size, type, url (this phone's copy of a picture), saving }].
 */
export function chatPicksHtml(picks, t) {
  return (picks || []).map((p) => {
    const x = `<button type="button" class="x" data-dk="chat-unpick" data-dk-key="${esc(p.id)}" aria-label="${esc(t('desk.chatRemoveFile', { name: p.name }))}">${DI.x}</button>`;
    // A file of more than a moment's upload (over 1 MB) says how much the Mac has while it saves, over a bar in its foot.
    const goes = p.saving && p.size > 1048576;
    const pct = goes ? Math.min(100, Math.floor(((p.sent || 0) * 100) / p.size)) : 0;
    const sz = goes ? t('desk.chatSaving', { pct, size: fileSize(p.size) }) : fileSize(p.size);
    const body = p.url ? `<img src="${esc(p.url)}" alt="${esc(p.name)}">` : `${DI.file}<span class="nm">${esc(p.name)}</span><span class="sz">${esc(sz)}</span>`;
    const bar = goes ? `<span class="bar" aria-hidden="true"><i style="width:${pct}%"></i></span>` : '';
    return `<span class="ch-pk ${p.url ? 'img' : 'file'}${p.saving ? ' saving' : ''}${goes ? ' goes' : ''}" data-ch-pick="${esc(p.id)}">${body}${bar}${x}</span>`;
  }).join('');
}

/**
 * How long a turn has run, as its bubble says it: "just now" for its first
 * 5 s, then "working 40 s", "working 3 min", "working 1 h 5 min".
 */
export function workedFor(msRun, t) {
  const s = Math.max(0, Math.floor((Number(msRun) || 0) / 1000));
  if (!Number.isFinite(Number(msRun)) || s < 5) return t('desk.justNow');
  const m = Math.floor(s / 60), h = Math.floor(m / 60);
  const time = s < 60 ? `${s} s` : m < 60 ? `${m} min` : `${h} h${m % 60 ? ` ${m % 60} min` : ''}`;
  return t('desk.chatWorkingFor', { time });
}

/**
 * The session's bubble while it works on a reply (the think picture A,
 * picked 2026-11-30): its name and how long ("just now", "working 40 s"),
 * then Talk's breathing dot with "Thinking" until it says what it does (its
 * Now line, server/nowline.mjs), and the tool it runs under that. `b`:
 * { text, tool, since (ms on this page's clock, or NaN), who }; `o.now`
 * this page's clock. The reply takes its place (app.js renderDeskChat).
 */
export function thinkHtml(b, o) {
  const { t } = o;
  const now = o.now || Date.now();
  const since = Number.isFinite(b.since) ? b.since : NaN;
  const text = String(b.text || '').trim();
  const tool = b.tool && String(b.tool).trim() !== text ? String(b.tool).trim() : '';
  // Waiting on its background work: what each does, the list opening in the bubble (bgLineHtml).
  const bg = hasBg(b.bg) && b.key ? b.bg : null;
  const line = bg ? bgLineHtml(bg, text, b.key, o, 'ch-tx') : `<span class="ch-tx">${esc(text || t('talk.thinking'))}</span>`;
  return `<div class="ch-it ch-think" data-ch-think="1" aria-live="polite"><div class="ch-meta">${esc(b.who || t('desk.chatThem'))} <span class="ch-wk"${Number.isFinite(since) ? ` data-ch-since="${since}"` : ''}>${esc(workedFor(Number.isFinite(since) ? now - since : 0, t))}</span></div><div class="bb"><div class="ch-tl"><span class="live"></span>${line}</div>${bg ? bgListHtml(bg, b.key, o) : ''}${tool ? `<div class="ch-tool">${esc(tool)}</div>` : ''}</div></div>`;
}

// ------------------------------------------------------------ Trace: what a session did
// The phone's Trace page (docs/PHONE.md, "Trace on the phone"; the trace
// picture A, picked 2026-11-28: "the Trace is a bit confusing because its
// still a whole UI with all functionalities"). Read only: the plan's steps
// in order, each with the calls its session made while it was open, one
// line each (GET /api/desk/trace, server/trace.mjs); a tap on a line shows
// its output in place. No typing, no keys, no tabs: Live screen opens the
// session's screen alone (liveHref, app.js openDeskLive), Chat its chat.

/** Where a session's Trace opens: the Desk's page for it (app.js openDeskTrace). */
export const traceHref = (pid, sf) => `#/desk/trace/${encodeURIComponent(`${pid}/${sf}`)}`;
/** Where its live screen opens: the Desk's page of its screen alone (app.js openDeskLive). */
export const liveHref = (pid, sf) => `#/desk/live/${encodeURIComponent(`${pid}/${sf}`)}`;

const tsv = (d, w = 15) => `<svg class="ic" width="${w}" height="${w}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const TI = {
  read: tsv('<path d="M5 2.5h6.8l3.7 3.7v11.3H5z"/><path d="M11.5 2.5v4h4"/>'),
  search: tsv('<circle cx="8.5" cy="8.5" r="5"/><path d="M12.3 12.3L17 17"/>'),
  edit: tsv('<path d="M13.5 3.5l3 3L7 16H4v-3z"/>'),
  run: tsv('<path d="M4 6l4 4-4 4M10 14h6"/>'),
  commit: tsv('<circle cx="10" cy="10" r="3"/><path d="M2.5 10h4.5M13 10h4.5"/>'),
  shot: tsv('<rect x="2.5" y="4" width="15" height="12" rx="2"/><circle cx="7.5" cy="8.5" r="1.5"/><path d="M17.5 13l-4-4-7 7"/>'),
  agent: tsv('<circle cx="10" cy="7" r="3"/><path d="M4.5 16.5a5.5 5.5 0 0 1 11 0"/>'),
  other: tsv('<circle cx="10" cy="10" r="2.2"/><path d="M10 3.5v2.5M10 14v2.5M3.5 10H6M14 10h2.5"/>'),
  // A worker's own request among its calls, and what the person steered (the trace picture A).
  asked: tsv('<path d="M10 2.8l6 2.4v4.3c0 3.8-2.6 6.4-6 7.7-3.4-1.3-6-3.9-6-7.7V5.2z"/>'),
  steer: tsv('<path d="M4 15c0-4.8 3-8 8.5-8"/><path d="M10 4l3 3-3 3"/><path d="M11.5 15.5h5"/>'),
};

/** Tokens as people read them: 61k, 1M, 1.5M. */
export function tokens(n) {
  const x = Number(n);
  if (!Number.isFinite(x) || x <= 0) return '';
  if (x >= 1e6) return `${Math.round(x / 1e5) / 10}M`.replace('.0M', 'M');
  if (x >= 1000) return `${Math.round(x / 1000)}k`;
  return String(Math.round(x));
}

/**
 * The calls under the steps of the plan. The rule (docs/PHONE.md, "Trace on
 * the phone"): a call belongs to the step that was open when it was made.
 * A ticked step ends at the call that wrote its last Proof line into the
 * brief (its branch's arm taken), and the runs right after that call up to
 * and including the first commit, or the picture the Proof names, stay with
 * it. Without that call among the calls, it ends at the later of the commit
 * and the picture its Proof names and the end of its Proof's minute
 * (a gate's at its Answer's minute). A step ticked or skipped with no time
 * ends where the step before it did. A call before the plan's Started
 * minute goes under "Before the plan"; a call with no time stays with the
 * call before it. With no plan: one group, every call in time order.
 * Returns [{ key, step (or null), calls }].
 */
export function traceGroups(plan, calls) {
  const list = calls || [];
  if (!plan || !Array.isArray(plan.steps) || !plan.steps.length) return [{ key: 'all', step: null, calls: list.slice() }];
  const groups = plan.steps.map((s) => ({ key: `step:${s.n}`, step: s, calls: [] }));
  const before = { key: 'before', step: null, calls: [] };
  // Each call's time; one with none takes the time of the call before it.
  let lt = -Infinity;
  const times = list.map((c) => { const t = ms(c.at); if (Number.isFinite(t)) lt = t; return lt; });
  const start = ms(plan.startedAt);
  const startMin = Number.isFinite(start) ? Math.floor(start / 60000) * 60000 : -Infinity;
  const first = times.findIndex((t) => t >= startMin);
  const from0 = first < 0 ? list.length : first;
  for (let k = 0; k < from0; k++) before.calls.push(list[k]);
  // Each step's last call, by its index (Infinity: still open).
  let prev = from0 - 1;
  const ends = plan.steps.map((s) => {
    if (s.state !== 'done' && s.state !== 'skip') return Infinity;
    const t = ms(s.at);
    const minEnd = Number.isFinite(t) ? Math.floor(t / 60000) * 60000 + 59999 : NaN;
    let end = stepEnd(s, list, prev + 1, times, minEnd);
    if (end == null) {
      end = prev;
      if (Number.isFinite(minEnd)) for (let k = prev + 1; k < list.length && times[k] <= minEnd; k++) end = k;
    }
    prev = Math.max(prev, end);
    return prev;
  });
  for (let k = from0; k < list.length; k++) {
    const i = ends.findIndex((e) => k <= e);
    groups[i >= 0 ? i : groups.length - 1].calls.push(list[k]);
  }
  return before.calls.length ? [before, ...groups] : groups;
}

const oneSpace = (x) => String(x || '').replace(/\s+/g, ' ').trim();
const samePath = (a, b) => { const x = oneSpace(a).replace(/^\.\//, ''), y = oneSpace(b).replace(/^\.\//, ''); return !!x && !!y && (x === y || x.endsWith('/' + y) || y.endsWith('/' + x)); };

/** How long after its Proof's minute a commit or picture the Proof names still counts as the step's, in ms. */
const CITED_WITHIN = 10 * 60000;

/**
 * Where a ticked step ends among `list` from index `from` on, by its own
 * calls (traceGroups' rule): the index of its last call, or null when none
 * of them is there and the Proof's minute decides alone. `minEnd`: the last
 * ms of its Proof's minute (NaN: no time).
 */
function stepEnd(s, list, from, times, minEnd) {
  const proof = s.proof && s.proof.text ? oneSpace(s.proof.text) : '';
  const arm = s.kind === 'branch' && s.taken ? oneSpace(s.taken) : '';
  if (!proof && !arm) return null;
  const hashes = proof ? (proof.match(/\b[0-9a-f]{7,40}\b/g) || []) : [];
  const pic = proof && s.proof.path ? s.proof.path : '';
  const wrote = (c) => c.kind === 'edit' && !!c.marks && ((!!proof && (c.marks.proofs || []).some((x) => oneSpace(x) === proof)) || (!!arm && (c.marks.arms || []).some((x) => oneSpace(x) === arm)));
  const isCommit = (c) => c.kind === 'commit' && hashes.some((h) => h.startsWith(c.arg) || String(c.arg).startsWith(h));
  const isPic = (c) => c.kind === 'shot' && !!pic && samePath(c.arg, pic);
  // The call that wrote the Proof: the runs right after it, up to the first commit or the picture the Proof names, stay.
  const w = list.findIndex((c, k) => k >= from && wrote(c));
  if (w >= 0) {
    let end = w;
    for (let k = w + 1; k < list.length; k++) {
      const c = list[k];
      if (c.kind === 'commit') { end = k; break; }
      if (isPic(c)) { end = k; continue; }
      if (c.kind === 'run' || wrote(c)) continue;
      break;
    }
    return end;
  }
  // Without it: the later of the commit and the picture the Proof names (the first of each) and the Proof's minute.
  if (!Number.isFinite(minEnd)) return null;
  let cite = -1, sawCommit = false, sawPic = false;
  for (let k = from; k < list.length && times[k] <= minEnd + CITED_WITHIN; k++) {
    const c = list[k];
    if (!sawCommit && isCommit(c)) { sawCommit = true; cite = k; }
    else if (!sawPic && isPic(c)) { sawPic = true; cite = k; }
  }
  if (cite < 0) return null;
  let end = cite;
  for (let k = cite + 1; k < list.length && times[k] <= minEnd; k++) end = k;
  return end;
}

// A call's result, in words, and its class.
function callRes(c, t) {
  const r = c.res || {};
  const n = (one, many, x) => t(x === 1 ? one : many, { n: x });
  if (r.running) return t('ptrace.running');
  // A worker's own request: what the person said to it.
  if (r.allowed) return t(r.allowed === 'session' ? 'ptrace.youAllowedSession' : r.allowed === 'edited' ? 'ptrace.youAllowedEdited' : 'ptrace.youAllowed');
  if (r.secret) return t('ptrace.youSentSecret');
  if (r.answered) return r.answered === true ? t('ptrace.youAnsweredPlain') : t('ptrace.youAnswered', { answer: r.answered });
  if (r.refused) return t('ptrace.youRefused');
  if (r.asking) return t('ptrace.waitsForYou');
  if (r.withdrawn) return t('ptrace.withdrawn');
  if (r.stopped) return t('ptrace.stopped');
  if (r.looked) return t('ptrace.lookedAt');
  if (r.created) return t('ptrace.newLines', { n: r.lines });
  if (r.add != null) return `+${r.add} -${r.del}`;
  if (r.lines != null) return n('ptrace.oneLine', 'ptrace.lines', r.lines);
  if (r.files != null) return n('ptrace.oneFile', 'ptrace.files', r.files);
  if (r.matches != null) return t('ptrace.matches', { n: r.matches });
  if (r.passed != null) return t('ptrace.passed', { n: r.passed });
  if (r.failed === true) return t('ptrace.failed');
  if (r.failed != null) return t('ptrace.failedN', { n: r.failed });
  if (r.text) return r.text;
  return '';
}
const durWords = (a, b, t) => {
  const x = ms(b) - ms(a);
  if (!Number.isFinite(x) || x < 0) return '';
  const sec = Math.round(x / 1000);
  return sec < 60 ? t('ptrace.secs', { n: Math.max(1, sec) }) : t('ptrace.mins', { n: Math.round(sec / 60) });
};
const AT_WORD = { run: 'ptrace.ranAt', commit: 'ptrace.ranAt', read: 'ptrace.readAt', search: 'ptrace.searchedAt', edit: 'ptrace.editedAt' };

/** One call, one line; open, its output under it. `o`: { t, key, open (a Set of ids), whole ({ id: { text, cut, loading } }) }. */
export function traceCall(c, o) {
  const { t } = o;
  const img = (ref) => `/api/desk/trace/image?key=${encodeURIComponent(o.key)}&ref=${encodeURIComponent(ref)}`;
  const cls = c.cls === 'ok' || c.cls === 'bad' || c.cls === 'you' ? c.cls : '';
  const words = callRes(c, t);
  const res = c.kind === 'commit' || c.kind === 'steer' ? '' : words ? `<span class="res${cls ? ' ' + cls : ''}${c.kind === 'edit' ? ' diff' : ''}">${esc(words)}</span>` : '';
  // A worker's own request ("Asked: npm test") and the person's steer ("You steered: ...") read as words.
  const argWords = c.kind === 'asked' ? t('ptrace.asked', { what: c.arg }) : c.kind === 'steer' ? t('ptrace.steered', { words: c.arg }) : c.arg;
  const arg = c.kind === 'commit' ? `<span class="arg cm">${esc(`${c.arg} ${(c.res && c.res.msg) || ''}`.trim())}</span>` : `<span class="arg${c.mono ? '' : ' cm'}">${esc(argWords)}</span>`;
  const can = !!(c.out && c.out.lines && c.out.lines.length);
  const open = can && o.open && o.open.has(c.id);
  const line = `<div class="l"${can ? ` role="button" tabindex="0" aria-expanded="${open ? 'true' : 'false'}"` : ''}><span class="g k-${esc(c.kind)}">${TI[c.kind] || TI.other}</span>${arg}${res}</div>`;
  let more = '';
  if (c.why && c.kind === 'edit') more += `<div class="why">${esc(c.why)}</div>`;
  if (c.pic) more += `<img class="tr-pic" src="${esc(img(c.pic))}" alt="${esc(c.arg)}" loading="lazy">`;
  if (open) {
    const w = o.whole && o.whole[c.id];
    const meta = [c.at ? t(AT_WORD[c.kind] || 'ptrace.calledAt', { time: clock(c.at) }) : '', c.end ? durWords(c.at, c.end, t) : ''].filter(Boolean).join(' · ');
    const text = w && w.text != null ? w.text : c.out.lines.join('\n');
    const whole = c.out.more && !(w && w.text != null) ? `<button class="dk-lk" data-tr-whole="${esc(c.id)}"${w && w.loading ? ' disabled' : ''}>${esc(t(w && w.loading ? 'ptrace.loadingOutput' : 'ptrace.wholeOutput'))}</button>` : '';
    more += `<div class="tr-out">${meta ? `<div class="meta">${esc(meta)}</div>` : ''}<pre>${esc(text)}</pre>${w && w.cut ? `<div class="meta">${esc(t('ptrace.outputCut'))}</div>` : ''}${w && w.error ? `<div class="meta">${esc(w.error)}</div>` : ''}${whole}</div>`;
  }
  return `<div class="tr-c${open ? ' open' : ''}${cls === 'bad' ? ' bad' : ''}"${can ? ` data-tr-call="${esc(c.id)}"` : ''}>${line}${more}</div>`;
}

const KIND_WORD = { do: 'ptrace.kindDo', done: 'ptrace.kindDone', gate: 'ptrace.kindGate', branch: 'ptrace.kindBranch' };

// A step's proof as one line: its words without the picture it names, the first letter up.
function proofLine(s) {
  let x = '';
  if (s.proof && s.proof.text) {
    x = s.proof.text;
    if (s.proof.path) x = x.split(/,\s*/).filter((part) => !part.includes(s.proof.path)).join(', ') || x;
  } else if (s.answer) x = s.answer;
  else if (s.taken) x = s.taken;
  x = String(x).trim().replace(/\.$/, '');
  return x ? x.charAt(0).toUpperCase() + x.slice(1) : '';
}

/** A step of the plan and the calls made while it was open. `o.ready`: the piece of work waits for the person's Accept. */
function traceStep(g, o) {
  const { t } = o;
  const s = g.step;
  const n = g.calls.length;
  const calls = n ? t(n === 1 ? 'ptrace.oneCall' : 'ptrace.nCalls', { n }) : '';
  let right = '';
  let cls = 'todo';
  if (s.state === 'done') { cls = 'done'; right = [calls, s.at ? t('ptrace.doneAt', { time: clock(s.at) }) : ''].filter(Boolean).join(' · '); }
  else if (s.state === 'skip') { cls = 'skip'; right = t('ptrace.skipped'); }
  else if (s.state === 'now') { cls = 'now'; right = [calls, t('ptrace.now')].filter(Boolean).join(' · '); }
  else if (s.state === 'you') { cls = 'you'; right = [calls, t('ptrace.waitingOnYou')].filter(Boolean).join(' · '); }
  else if (o.ready) right = [calls, t('ptrace.afterAccept')].filter(Boolean).join(' · ');
  else right = calls;
  const pv = s.state === 'done' ? proofLine(s) : '';
  const mark = s.state === 'done' ? DI.check : '';
  return `<section class="tr-step ${cls}" data-tr-step="${s.n}"><div class="tr-sh"><span class="m">${mark}</span><div class="x"><div class="k">${esc(t(KIND_WORD[s.kind] || 'ptrace.kindDo'))}<span>${esc(right)}</span></div><div class="t">${esc(s.text)}</div>${pv ? `<div class="tr-pv">${DI.check}${esc(pv)}</div>` : ''}</div></div>
${n ? `<div class="tr-calls">${g.calls.map((c) => traceCall(c, o)).join('')}</div>` : ''}</section>`;
}

// "Before the plan" and a session with no plan: a heading, then the lines.
function traceGroupHead(g, o) {
  const { t } = o;
  const n = g.calls.length;
  return `<section class="tr-step tr-all" data-tr-group="${esc(g.key)}"><div class="tr-sh"><div class="x"><div class="k">${esc(t(g.key === 'before' ? 'ptrace.beforePlan' : 'ptrace.allCalls'))}<span>${esc(n ? t(n === 1 ? 'ptrace.oneCall' : 'ptrace.nCalls', { n }) : '')}</span></div></div></div>
${n ? `<div class="tr-calls">${g.calls.map((c) => traceCall(c, o)).join('')}</div>` : `<p class="dk-empty">${esc(t('ptrace.noCalls'))}</p>`}</section>`;
}

/**
 * The head's state line: TRACE, the session's state (working, needs you,
 * idle since), its model and its context. `h`: { state, since, model,
 * tokens, window } from the board's state.
 */
export function traceStatus(h, o, label = null) {
  const { t } = o;
  const st = traceState(h, o);
  // Its context: the transcript's, else a worker's own stream's (Codex's token usage).
  const sx = h && h.stream && h.stream.context;
  const ctx = h && h.tokens ? t('ptrace.context', { used: tokens(h.tokens), window: tokens(h.window) }) : sx && sx.window ? t('ptrace.context', { used: tokens(sx.used), window: tokens(sx.window) }) : '';
  // A worker's plan's window, from its stream (Claude Code's rate limit, Codex's): "2% of its 30-day limit".
  const usage = h && h.stream && h.stream.usage && h.stream.usage.words;
  const bits = [{ t: st.words }, { t: h && h.model, m: true }, { t: ctx }].filter((b) => b.t);
  // A worker on cards or in its terminal: its chip after them (the trace picture A).
  const sc = h && h.stream ? h.stream.drive !== 'terminal' : null;
  const chip = sc == null ? '' : `<span class="sep">·</span><span class="dk-chip ${sc ? 'cards' : 'term'}">${sc ? KI.cards : KI.term}${esc(t(sc ? 'desk.chipCards' : 'desk.chipTerminal'))}</span>`;
  // Its plan's window on a line of its own under it: the head is full at 412 already.
  return `<div class="tr-st"><span class="lbl">${esc(label || t('ptrace.label'))}</span><span class="d ${st.cls}"></span>${bits.map((b, i) => `${i ? '<span class="sep">·</span>' : ''}<span${b.m ? ' class="m"' : ''}>${esc(b.t)}</span>`).join('')}${chip}</div>${usage ? `<div class="tr-use">${esc(usage)}</div>` : ''}`;
}
function traceState(h, o) {
  const { t } = o;
  const s = (h && h.state) || '';
  if (s === 'working') return { cls: 'work', words: t('ptrace.working'), line: null };
  if (['dialog', 'asked', 'draft', 'you'].includes(s)) return { cls: 'you', words: t('ptrace.needsYou'), line: t('ptrace.needsYouLine') };
  // A time that does not parse is no time: Idle, never "Idle for " with nothing after it.
  const since = h && Number.isFinite(ms(h.since)) ? h.since : null;
  const today = since && sameDay(since, o.now || Date.now());
  const words = since ? (today ? t('ptrace.idleSince', { time: clock(since) }) : t('ptrace.idleFor', { time: span(since, o.now) || '' })) : t('ptrace.idle');
  const line = since ? (today ? t('ptrace.idleLine', { time: clock(since) }) : t('ptrace.idleLineFor', { time: span(since, o.now) || '' })) : t('ptrace.idleLineNone');
  return { cls: 'idle', words, line };
}

/**
 * The page under the bars: what the person asked, the steps with their
 * calls (or every call under one heading), its last reply, where it is now,
 * and the two ways on (Live screen, its chat). `tr`: what the hub sent,
 * pages merged ({ key, pid, sf, plan, work, calls, first, reply, running,
 * live, local, machine, more, loadingOlder }); `o`: { t, now, head, open,
 * whole }.
 */
// Its files on another machine (the files picture A, the phone's): what it made, changed and was sent there, newest
// first, each with its mark (a picture's own small copy), its path in its folder, its size and its state; the first
// picture shown under the list with Open and Download.
const FILE_STATE = { new: 'desk.traceFileNew', changed: 'desk.traceFileChanged', yours: 'desk.traceFileYours' };
export function traceFilesHtml(tr, o) {
  const { t } = o;
  const rows = tr.files.map((f) => {
    const ext = (f.name.split('.').pop() || '').toUpperCase().slice(0, 4);
    const mark = f.picture ? `<img src="${esc(f.url)}" alt="" loading="lazy">` : `<span class="bd${ext === 'PDF' ? ' pdf' : ''}">${esc(ext || 'FILE')}</span>`;
    const px = f.width && f.height ? t('desk.filePixels', { w: f.width, h: f.height }) : null;
    const sub = f.state === 'yours' && f.at ? t('desk.traceFileFromYou', { time: clock(f.at) }) : f.add != null ? `+${f.add} \u2212${f.del || 0}` : [px, f.size != null ? fileSize(f.size) : null].filter(Boolean).join(' · ');
    return `<a class="tf-row" href="${esc(f.url)}" target="_blank" rel="noopener"><span class="mk">${mark}</span><span class="w"><b>${esc(f.rel || f.name)}</b><span>${esc(sub)}</span></span><span class="st ${esc(f.state || '')}">${esc(t(FILE_STATE[f.state] || 'desk.traceFileNew'))}</span></a>`;
  }).join('');
  // What it made first (a picture he sent is his own).
  const pic = tr.files.find((f) => f.picture && f.state !== 'yours') || tr.files.find((f) => f.picture);
  // cd there in a new tab (the files picture A): a shell on that machine in the folder of the file shown (its first
  // picture, else its first file), its Live screen opened from here.
  const at = pic || tr.files[0];
  const dir = at && at.path ? at.path.replace(/\/[^/]*$/, '') : null;
  const cd = dir ? `<button class="dk-lk tf-cd" data-dk="trace-cd" data-dk-key="${esc(dir)}">${DI.trace}${esc(t('desk.traceCdThere'))}</button>` : '';
  return `<section class="tr-files"><div class="tf-hd"><b>${esc(t('desk.traceFiles'))}</b> ${esc(t('desk.traceFilesOn', { machine: tr.machine || '' }))}</div>${rows}${pic ? madeFileHtml(pic, t) : ''}${cd ? `<div class="tf-ft">${cd}</div>` : ''}</section>`;
}

export function traceHtml(tr, o) {
  const { t } = o;
  const out = [];
  const plan = tr.plan || null;
  const said = plan && plan.goal ? { at: plan.startedAt, text: plan.goal } : tr.first;
  if (said && said.text) out.push(`<div class="tr-you"><div class="ch-meta"><b>${esc(t('desk.chatYou'))}</b>${esc([said.at ? clock(said.at) : '', t('ptrace.startedIt')].filter(Boolean).join(' · '))}</div><div class="bb">${esc(said.text)}</div></div>`);
  if (tr.more) out.push(`<button class="dk-lk tr-older" data-tr-older="1"${tr.loadingOlder ? ' disabled' : ''}>${esc(t(tr.loadingOlder ? 'ptrace.loadingEarlier' : 'ptrace.earlier'))}</button>`);
  if (!tr.local) out.push(`<p class="tr-note">${esc(tr.machine ? t('ptrace.notHere', { machine: tr.machine }) : t('ptrace.notClaude'))}</p>`);
  const oo = { ...o, key: tr.key, ready: !!(tr.work && tr.work.state === 'ready') };
  for (const g of traceGroups(plan, tr.calls || [])) {
    if (g.step) out.push(traceStep(g, oo));
    else if (g.key === 'before' || tr.local) out.push(traceGroupHead(g, oo));
  }
  if (tr.files && tr.files.length) out.push(traceFilesHtml(tr, o));
  if (tr.reply && tr.reply.text) out.push(`<div class="tr-end"><div class="ch-meta">${esc([t('ptrace.lastReply'), tr.reply.at ? clock(tr.reply.at) : ''].filter(Boolean).join(' · '))}</div><div class="bb md">${md(tr.reply.text)}</div></div>`);
  const st = traceState(o.head, o);
  const nowLine = tr.running ? (tr.live ? t('ptrace.workingLine', { now: tr.live }) : t('ptrace.workingNow')) : st.line;
  // Waiting on its background work: what each does, the list opening under the line (bgLineHtml).
  const bg = tr.running && hasBg(tr.liveBg) ? tr.liveBg : null;
  if (bg) out.push(`<div class="tr-now"><span class="d work"></span>${bgLineHtml(bg, tr.live, tr.key, o)}</div>${bgListHtml(bg, tr.key, o)}`);
  else out.push(`<div class="tr-now"><span class="d ${tr.running ? 'work' : st.cls}"></span>${esc(nowLine || '')}</div>`);
  // A worker on cards: Open in terminal in place of its Live screen (its pane is its log); Back to cards once taken over.
  const sw = tr.stream && tr.work ? tr.stream : null;
  const left = sw ? `<button class="dk-lk" data-dk="${sw.drive === 'terminal' ? 'handback' : 'takeover'}" data-dk-work="${esc(tr.work.id)}">${sw.drive === 'terminal' ? KI.cards : KI.term}${esc(t(sw.drive === 'terminal' ? 'desk.backToCards' : 'desk.openInTerminal'))}</button>`
    : `<a class="dk-lk" href="${esc(liveHref(tr.pid, tr.sf))}" data-tr-screen="1">${DI.trace}${esc(t('ptrace.liveScreen'))}</a>`;
  const asking = sw && o.confirm && o.confirm.has(`takeover:${tr.work.id}`);
  out.push(`<div class="tr-foot">${left}<button class="dk-lk" data-dk="chat" data-dk-key="${esc(`s:${tr.key}`)}">${DI.chat}${esc(t('ptrace.sayInChat'))}</button></div>${asking ? confirmBox(o, `takeover:${tr.work.id}`, t('desk.takeoverSay'), t('desk.takeoverGo'), 'takeover-go', tr.work.id) : ''}`);
  return out.join('\n');
}

// ------------------------------------------------------------ Live screen: the session's screen alone
// The phone's Live screen page (docs/PHONE.md, "Live screen on the phone";
// the trace picture B, built 2026-11-28 after "Live screen has the same
// issue, its still the full previous app"): the session's screen as the
// board reads it (GET /api/live?as=text), its lines wrapped to the phone,
// read only. Keys (app.js) send one key at a time for a choice open in its tab.

// A rule across the screen, solid or dashed (a dialog's ╌ lines too): one thin line, never rows of dashes.
const SCR_RULE = /^\s*[─━╌╍┄┅┈┉═]{8,}\s*$/;
const SCR_TOOL = /^⏺ (?:(?:[\w.-]+ - [\w.-]+ \(MCP\))|[A-Z][\w-]*(?: [A-Z][\w-]*)?)\(/;
const SCR_URL = /(https?:\/\/[^\s<>"'`]+)/;
// A line's text: escaped, its web addresses links the phone's browser opens.
function scrText(x) {
  return x.split(SCR_URL).map((part, k) => {
    if (k % 2 === 0) return esc(part);
    const m = part.match(/^(.*?)([.,;:!?)\]]*)$/);
    return `<a class="lnk" href="${esc(m[1])}" target="_blank" rel="noopener noreferrer">${esc(m[1])}</a>${esc(m[2])}`;
  }).join('');
}

/**
 * The screen's lines as the page draws them: each line whole, wrapped by the
 * phone's width, the colours of the screen's parts kept where they are cheap
 * to tell: what the person said on a grey ground, a call's line bold, its
 * output grey with a diff's added lines green and removed lines red, a rule
 * a thin line. Trailing blank lines dropped. `text`: the read's lines.
 */
export function screenHtml(text, o = {}) {
  // o.line: a line's own drawing (app.js: its links, OSC 8 ones too, and file paths that copy), else its web addresses.
  const tx = o.line || scrText;
  const lines = String(text || '').replace(/\s+$/, '').split('\n');
  if (lines.length === 1 && !lines[0]) return '';
  const out = [];
  let mode = null; // 'you' | 'head' (a call's own lines) | 'out' (its output)
  let you = [];
  const flush = () => { if (you.length) { out.push(`<div class="tb you">${you.join('')}</div>`); you = []; } };
  for (const l of lines) {
    let c = '';
    if (SCR_RULE.test(l)) { flush(); mode = null; out.push('<div class="tl rule"></div>'); continue; }
    if (!l.trim()) { if (mode === 'you') { flush(); } mode = null; out.push('<div class="tl"> </div>'); continue; }
    if (/^[>❯] \S/.test(l)) { flush(); mode = 'you'; you.push(`<div class="tl">${tx(l)}</div>`); continue; }
    if (mode === 'you' && /^\s/.test(l)) { you.push(`<div class="tl">${tx(l)}</div>`); continue; }
    flush();
    if (SCR_TOOL.test(l)) { c = 'tool'; mode = 'head'; }
    else if (/^⏺ /.test(l)) { mode = null; }
    else if (/^\s*⎿/.test(l)) { c = 'dim'; mode = 'out'; }
    else if (mode === 'out' && /^\s{3,}/.test(l)) c = /^\s+\d+\s+\+/.test(l) ? 'add' : /^\s+\d+\s+[-−]/.test(l) ? 'del' : 'dim';
    else if (mode === 'head' && /^\s{2,}/.test(l)) c = 'tool';
    else if (/^\s*[✻✽✶✳✢·*]\s+\S.*…/.test(l) || /^\s*\?\s+for shortcuts/.test(l)) { c = 'dim'; mode = null; }
    else mode = null;
    out.push(`<div class="tl${c ? ' ' + c : ''}">${tx(l)}</div>`);
  }
  flush();
  return out.join('');
}

/** The Keys sheet's keys, in its order: what /api/keys takes, what the button says, what it is called. */
export const LIVE_KEYS = [['1', '1', '1'], ['2', '2', '2'], ['3', '3', '3'], ['enter', 'Enter', 'Enter'], ['esc', 'Esc', 'Escape'], ['up', 'Up', 'Up'], ['down', 'Down', 'Down'], ['ctrl-c', 'Ctrl C', 'Control C']];

// ---------------------------------------------------------------- a project's page
// docs/NAVIGATION.md, the navigation picture A (A-project-phone.png): opened from the Desk's strip of projects or
// a project's row; its counts, Waiting on you (the Desk's calls of the project, one line each), Moving (each piece
// of work with its step bars, its step, its current line, Trace and Steer), Sessions as Trace (each session's newest
// line, Terminal: its Live screen), Objectives, Brief, Done. Chat first: a session's or a piece of work's row opens
// its chat. The hub composes the page (GET /api/project/page, server/projectpage.mjs).

/** "1 Dec": a day as Done says it. */
export function dayWords(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}`;
}

const TERM = '<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4-4 4M10 15h6"/></svg>';
const DOTS = '<svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="4.2" cy="10" r="1.6"/><circle cx="10" cy="10" r="1.6"/><circle cx="15.8" cy="10" r="1.6"/></svg>';

function ppWaiting(x, o) {
  const { t } = o;
  const [kw, mark, said] = kindOf(x);
  const kind = said || t(kw);
  const q = callQuestion(x, t);
  const waited = Number.isFinite(ms(x.at)) ? span(x.at, o.now || Date.now()) : '';
  // Where it is answered: its session's chat (its calls at the chat's foot), else the call alone.
  const sk = x.type === 'cp' && x.cp.projectId && x.cp.surfaceId ? `s:${x.cp.projectId}/${x.cp.surfaceId}` : x.row ? `s:${x.row.key}` : null;
  const act = sk ? `data-dk="chat" data-dk-key="${esc(sk)}"` : `data-dk="pp-call" data-dk-key="${esc(x.key)}"`;
  return `<button class="pp-call" ${act} data-pp-call="${esc(x.key)}" aria-label="${esc([kind, x.title || x.projectName, waited, q].filter(Boolean).join(', '))}"><span class="l1"><span class="kd${said ? ' perm' : ''}">${mark}${esc(kind)}</span><span class="pp-d">·</span><span class="pp-t">${esc(x.title || x.projectName)}</span>${waited ? `<span class="pp-w">${esc(waited)}</span>` : ''}</span><span class="pp-q">${esc(q)}</span></button>`;
}

function ppBars(step, steps) {
  if (!steps) return '';
  let out = '';
  for (let i = 0; i < steps; i++) out += `<span class="${i < step - 1 ? 'ok' : i === step - 1 ? 'on' : ''}"></span>`;
  return `<span class="pp-bars" aria-hidden="true">${out}</span>`;
}

const nowHtml = (verb, text, cls = 'work') => `<span class="pp-now ${cls}">${verb ? `<b>${esc(verb)}</b> ` : ''}${esc(text || '')}</span>`;

function ppMoving(m, o) {
  const { t } = o;
  const sk = m.session ? `s:${m.session}` : null;
  const [pid, sf] = m.session ? [m.session.slice(0, m.session.indexOf('/')), m.session.slice(m.session.indexOf('/') + 1)] : [null, null];
  const meta = [m.since ? t('desk.forTime', { time: span(m.since, o.now || Date.now()) }) : '', m.model].filter(Boolean).join(' · ');
  const step = m.stepText ? `<span class="pp-step">${esc(t('pp.stepOf', { n: m.step, of: m.steps }))} <b>${esc(m.stepText)}</b></span>` : m.line ? `<span class="pp-step">${esc(m.line)}</span>` : '';
  // Chat first, as on the Mac: its chat, then its Trace, then Steer (its chat's box).
  const links = `${sk ? `<button class="dk-lk" data-dk="chat" data-dk-key="${esc(sk)}" data-pp-chat="${esc(m.id)}">${DI.chat}${esc(t('pp.chat'))}</button><a class="dk-lk" href="#/desk/trace/${esc(pid)}/${esc(sf)}">${TERM}${esc(t('desk.trace'))}</a><button class="dk-lk" data-dk="chat" data-dk-key="${esc(sk)}" data-pp-steer="${esc(m.id)}">${esc(t('pp.steer'))}</button>` : ''}`;
  const open = sk ? `data-dk="chat" data-dk-key="${esc(sk)}"` : `data-dk="pp-work" data-dk-key="${esc(m.id)}"`;
  return `<article class="pp-mv" data-pp-work="${esc(m.id)}"><button class="pp-mv-b" ${open} aria-label="${esc(m.title)}"><span class="l1"><span class="d"></span><span class="tt">${esc(m.title)}</span></span>${meta ? `<span class="pp-meta">${esc(meta)}</span>` : ''}${ppBars(m.step, m.steps)}${step}${m.now ? (hasBg(m.now.bg) && m.session ? `<span class="pp-now work">${bgLineHtml(m.now.bg, m.now.text, m.session, o)}</span>` : nowHtml(m.now.verb, m.now.text)) : ''}</button>${m.now && hasBg(m.now.bg) && m.session ? bgListHtml(m.now.bg, m.session, o) : ''}<span class="pp-ft"><span class="t3">${esc(t('pp.nOfNProven', { n: m.proven, of: m.total }))}</span><span class="sp"></span>${links}</span></article>`;
}

function ppSession(x, o) {
  const { t } = o;
  const who = [x.assistant, x.idle ? t('pp.idleFor', { time: x.idle }) : x.model].filter(Boolean).join(' · ');
  const vc = x.verb === 'Asks' ? 'you' : x.verb === 'Said' ? 'tx' : 'work';
  const [pid, sf] = [x.key.slice(0, x.key.indexOf('/')), x.key.slice(x.key.indexOf('/') + 1)];
  return `<div class="pp-ses" data-pp-session="${esc(x.key)}"><button class="pp-ses-b" data-dk="chat" data-dk-key="s:${esc(x.key)}" aria-label="${esc(`${x.name}, ${who}`)}"><span class="l1"><span class="d ${x.state === 'away' && x.away ? x.away.how : x.state === 'working' ? 'work' : x.state === 'you' ? 'you' : 'idle'}"></span><span class="nm">${esc(x.name)}</span><span class="who">${esc(who)}</span></span><span class="ln">${x.at ? `<span class="at">${esc(x.at.slice(0, 5))}</span> ` : ''}${x.state === 'away' && x.away ? `<b class="${esc(x.away.how)}">${esc(t(x.away.how === 'asleep' ? 'desk.awayAsleepVerb' : 'desk.awaySilentVerb', { machine: x.away.machine || '' }))}</b> ${esc(x.text ? t('desk.awayLastSeen', { now: x.text }) : '')}` : hasBg(x.bg) ? bgLineHtml(x.bg, x.text, x.key, o) : `${x.verb ? `<b class="${vc}">${esc(x.verb)}</b> ` : ''}${esc(x.text || '')}`}</span></button><span class="pp-acts"><button class="pp-term pp-chat" data-dk="chat" data-dk-key="s:${esc(x.key)}" aria-label="${esc(t('pp.chatOf', { name: x.name }))}">${DI.chat}${esc(t('pp.chat'))}</button><a class="pp-term" href="#/desk/live/${esc(pid)}/${esc(sf)}" aria-label="${esc(t('pp.terminalOf', { name: x.name }))}">${TERM}${esc(t('pp.terminal'))}</a>${o.sheetMore ? `<button class="pp-term pp-more" data-dk="pp-ses-more" data-dk-key="${esc(x.key)}" aria-haspopup="dialog" aria-label="${esc(t('pp.moreOf', { name: x.name }))}">${DOTS}</button>` : ''}</span>${hasBg(x.bg) ? bgListHtml(x.bg, x.key, o) : ''}</div>`;
}

/** The page of the project `p` (the hub's), with its calls from the Desk's model `m`. */
export function projectPageHtml(m, p, o) {
  const { t } = o;
  if (!p) return `<div class="pp"><p class="pp-empty">${esc(t('pp.loading'))}</p></div>`;
  const calls = (m.calls || []).filter((x) => x.project === p.id);
  const c = p.counts || {};
  const pills = [calls.length ? `<span class="pp-pill you">${esc(t('pp.needsYou', { n: calls.length }))}</span>` : '', c.moving ? `<span class="pp-pill work">${esc(t('pp.moving', { n: c.moving }))}</span>` : '', c.done ? `<span class="pp-pill">${esc(t('pp.done', { n: c.done }))}</span>` : ''].join('');
  const head = (title, n, cls) => `<h2 class="pp-h">${esc(title)}${n != null ? ` <span class="${cls}">· ${n}</span>` : ''}</h2>`;
  // The iPad sideways (o.head, o.cols: the navigation picture A-project-mac.png): its folder and name over the pills,
  // and the objectives and the brief in a column beside the rest. Else one column, in the phone's order.
  const out = [`<div class="pp${o.cols ? ' pp-wide' : ''}" data-pp="${esc(p.id)}">`, o.head ? `<div class="pp-head">${o.head}${pills ? `<div class="pp-pills">${pills}</div>` : ''}</div>` : pills ? `<div class="pp-pills">${pills}</div>` : '', o.tools || ''];
  const main = [], side = [], done = [], tail = [];
  if (calls.length) main.push(head(t('pp.waitingOnYou'), calls.length, 'you'), `<div class="pp-calls">${calls.map((x) => ppWaiting(x, o)).join('')}</div>`);
  if ((p.ready || []).length) main.push(head(t('desk.readyToAccept'), p.ready.length, 'ok'), (p.ready || []).map((w) => `<a class="pp-done-r ready" href="#/desk/proof/${esc(encodeURIComponent(w.id))}/0"><span class="tt">${esc(w.title)}</span><span class="ok">${esc(t('pp.nOfNProven', { n: w.proven, of: w.total }))}</span></a>`).join(''));
  if ((p.moving || []).length) main.push(head(t('pp.movingHead'), p.moving.length, 'work'), p.moving.map((x) => ppMoving(x, o)).join(''));
  if ((p.sessions || []).length) main.push(head(t('pp.sessions'), p.sessions.length, 't3'), `<div class="pp-trace"><div class="pp-trace-h">${TERM}<b>${esc(t('pp.sessionsAsTrace'))}</b><span class="t3">· ${p.sessions.length}</span></div>${p.sessions.map((x) => ppSession(x, o)).join('')}</div>`);
  // The pictures its sessions showed (the old view's pictures card, PANEL-007): a tap opens the gallery.
  if (o.pics) main.push(head(t('pp.pictures')), o.pics);
  if ((p.objectives || []).length) side.push(head(t('pp.objectives')), `<p class="pp-sub">${esc(t('pp.objectivesSubPhone'))}</p><div class="pp-card pp-objs">${p.objectives.map((x) => `<div class="pp-obj"><b class="f">${esc(x.source || '')}</b>${x.title ? `<span class="tl">${esc(x.title)}</span>` : ''}<span class="pp-meter"><span style="width:${x.total ? Math.round(100 * x.done / x.total) : 0}%"></span></span><span class="n"><span><b>${x.done}</b> ${esc(t('pp.ofTotal', { n: x.total }))}</span>${x.ago ? `<span class="ag">${esc(x.ago === 'now' ? t('desk.justNow') : x.ago)}</span>` : ''}</span></div>`).join('')}</div>`);
  // The brief: its first lines; opened, the whole of it in the card (app.js deskBrief), Show less folds it again.
  const b = o.brief;
  const whole = b ? (b.text != null ? `<div class="pp-brief-md">${md(b.text)}</div>` : `<p class="t3">${esc(b.error ? t('pp.briefCant', { why: b.error }) : t('pp.briefReading'))}</p>`) : '';
  // No brief yet (the old view's Write the brief): drafted with the Talk lead, as on the Mac.
  if (!p.brief && o.talk) side.push(head(t('pp.brief')), `<div class="pp-card pp-brief"><p>${esc(t('pp.noBrief'))}</p><button class="dk-lk" data-dk="pp-talk" data-dk-key="brief">${esc(t('pp.draftInTalk'))}</button></div>`);
  if (p.brief) side.push(head(t('pp.brief')), `<div class="pp-card pp-brief${b ? ' open' : ''}">${b ? whole : `<p>${p.brief.lead ? `<b>${esc(p.brief.lead)}</b> ` : ''}${esc(p.brief.text || '')}</p>`}<button class="dk-lk" data-dk="pp-brief" data-dk-key="${esc(p.id)}" aria-expanded="${b ? 'true' : 'false'}">${esc(b ? t('pp.briefLess') : t('pp.openBrief'))}</button></div>`);
  const doneRows = (p.done || {}).rows || [];
  if (doneRows.length) {
    const shown = o.doneAll ? doneRows : doneRows.slice(0, 3);
    done.push(head(t('pp.doneHead'), doneRows.length, 'ok'), `<div class="pp-card pp-done">${shown.map((x) => `<a class="pp-done-r" href="#/desk/proof/${esc(encodeURIComponent(x.id))}/0" data-pp-done="${esc(x.id)}"><span class="dt">${esc(dayWords(x.at))}</span><span class="tt">${esc(x.title)}</span><span class="ok">${esc(t('pp.nOfNProven', { n: x.proven, of: x.total }))}</span></a>`).join('')}${doneRows.length > shown.length || o.doneAll ? `<button class="dk-lk pp-all" data-dk="pp-done-all">${esc(o.doneAll ? t('pp.doneFewer') : t('pp.doneAll', { n: doneRows.length }))}</button>` : ''}</div>`);
  }
  if (!calls.length && !(p.moving || []).length && !(p.sessions || []).length) tail.push(`<p class="pp-empty">${esc(t('pp.nothingMoves'))}</p>`);
  // An idle page (nothing waits, nothing moves): Talk about it, where the project goes next (the old view's Revive
  // from the brief and Continue, translated as on the Mac).
  if (o.talk && !calls.length && !(p.moving || []).length) tail.push(`<button class="dk-lk pp-talk" data-dk="pp-talk" data-dk-key="about">${esc(t('pp.talkAbout'))}</button>`);
  if (o.cols) out.push(`<div class="pp-cols"><div class="pp-main">${[...main, ...done, ...tail].join('')}</div>${side.length ? `<div class="pp-side">${side.join('')}</div>` : ''}</div>`);
  else out.push(...main, ...side, ...done, ...tail);
  out.push('</div>', o.sheet || '');
  return out.join('');
}

/**
 * The Desk's strip of projects (docs/NAVIGATION.md, the navigation picture A's A-home-phone.png): the projects that need
 * you, with their calls, then the ones at work; a chip opens the project's page; All N, every project.
 */
export function projectStripHtml(snap, m, o) {
  const { t } = o;
  const ps = ((snap && snap.projects) || []).filter((p) => !p.loose && !p.unowned);
  if (!ps.length) return '';
  const n = new Map();
  for (const c of m.calls || []) if (c.project) n.set(c.project, (n.get(c.project) || 0) + 1);
  const you = ps.filter((p) => n.get(p.id)).sort((a, b) => n.get(b.id) - n.get(a.id) || a.name.localeCompare(b.name));
  const work = ps.filter((p) => !n.get(p.id) && p.state === 'work').sort((a, b) => a.name.localeCompare(b.name));
  // At work only on a machine that is away (docs/REMOTE.md, F4): its dot in the state's colour, the state said.
  const awayW = (p) => (p.away && p.away.how ? t(p.away.how === 'asleep' ? 'desk.awayAsleepShort' : 'desk.awaySilentShort') : '');
  const chip = (p, k) => `<button class="dk-pj${!k && awayW(p) ? ` away ${p.away.how}` : ''}" data-dk="pp-open" data-dk-key="${esc(p.id)}" aria-label="${esc(k ? `${p.name}, ${k}` : awayW(p) ? `${p.name}, ${awayW(p)}` : p.name)}"><i class="${k ? 'you' : awayW(p) ? p.away.how : 'work'}"></i><span>${esc(p.name)}</span>${k ? `<b>${k}</b>` : awayW(p) ? `<em>${esc(awayW(p))}</em>` : ''}</button>`;
  return `<div class="dk-pjs-h"><span>${esc(t('nav.projects'))}</span><a class="dk-lk" href="#/projects" data-dk-all="1">${esc(t('nav.allN', { n: ps.length }))}${CHEV}</a></div><div class="dk-pjs" role="list">${you.map((p) => chip(p, n.get(p.id))).join('')}${work.map((p) => chip(p, 0)).join('')}</div>`;
}

// ------------------------------------------------------------ background work
//
// A session waiting on the agents or commands it started in the background
// (server/nowline.mjs bgOf, the row's `nowBg`, the chat's live item's `bg`,
// Trace's `liveBg`, the project page's `bg`): its line says what they do and
// how far along ("5 agents working: Fix image paste on the Mac, +4", "3 of 5
// agents done · ..."), its words cut by whole names to the room (fitBg).
// Pressed (or its chevron), the list opens in place under it: each one's
// words, running for N min, done N min ago, stopped; a done one opens its
// result in the chat (the session's reply after it reported).

/** The lines whose list is open, by the session's key ("pid/sf"). */
export const bgOpen = new Set();
const BG_CHEV = svg('<path d="M6.5 8l3.5 3.5L13.5 8"/>', 12, ' stroke-width="2.2"');
const bgKey = (k) => String(k || '').replace(/^s:/, '');
/** Whether `bg` has something to say: at least one at work, named. */
export const hasBg = (bg) => !!(bg && Array.isArray(bg.names) && bg.names.length && typeof bg.head === 'string');

/** How one is doing, in words: "running for 12 min", "done 3 min ago", "stopped", "silent for 18 hours". */
export function bgStatus(x, t, now = Date.now()) {
  if (x.state === 'running') return now - ms(x.at) < 60000 ? t('desk.bgRunningNow') : t('desk.bgRunning', { time: span(x.at, now) || '' });
  if (x.state === 'waiting') return t('desk.bgWaiting', { time: span(x.at, now) || '' });
  if (x.state === 'done') return now - ms(x.endAt) < 60000 ? t('desk.bgDoneNow') : t('desk.bgDone', { time: span(x.endAt, now) || '' });
  if (x.state === 'stopped') return t('desk.bgStopped');
  if (x.state === 'failed') return t('desk.bgFailed');
  // At work with no sign for an hour, its end never heard (server/nowline.mjs QUIET_MS): never "running for 2 days".
  if (x.state === 'quiet') return t('desk.bgQuiet', { time: span(x.lastAt, now) || '' });
  return '';
}

/**
 * The line (`text`, the hub's words) with its chevron, a button even inside a
 * row's own button (the row opens its chat, the line its list). `cls`: the
 * line's own class where it stands ("now work").
 */
export function bgLineHtml(bg, text, key, o, cls = '') {
  const k = bgKey(key);
  const open = bgOpen.has(k);
  const fit = JSON.stringify({ head: bg.head, short: bg.short || bg.head, names: bg.names });
  return `<span class="bg-line${open ? ' open' : ''}${cls ? ` ${cls}` : ''}" role="button" tabindex="0" data-dk="bg" data-dk-key="${esc(k)}" aria-expanded="${open}" title="${esc(o.t(open ? 'desk.bgHideA11y' : 'desk.bgShowA11y'))}"><span class="tx" data-bg-fit="${esc(fit)}">${esc(text || bg.head + bg.names.join(', '))}</span><span class="cv">${BG_CHEV}</span></span>`;
}

/** The list under the line, when open: the newest first, a done one a button to its result in the chat. */
export function bgListHtml(bg, key, o) {
  const k = bgKey(key);
  if (!bgOpen.has(k)) return '';
  const now = o.now || Date.now();
  const rows = (bg.items || []).map((x) => {
    const body = `<span class="d ${esc(x.state)}"></span><span class="w">${esc(x.what)}</span><span class="s">${esc(bgStatus(x, o.t, now))}</span>`;
    if (x.state !== 'done') return `<div class="bg-it ${esc(x.state)}">${body}</div>`;
    return `<button class="bg-it done" data-dk="bg-result" data-dk-key="${esc(k)}" data-dk-at="${esc(x.resultAt || x.endAt || '')}" aria-label="${esc(o.t('desk.bgResultA11y', { what: x.what }))}">${body}<span class="r">${esc(o.t('desk.bgResult'))}</span></button>`;
  });
  return `<div class="bg-list" data-bg-list="${esc(k)}">${rows.join('')}</div>`;
}

/**
 * Each line's words cut by whole names to its room (two lines at most): its
 * head, as many of the names as fit, then "+N" for the rest; short of room,
 * the short head ("2 of 5 done · "); one name at the least (cut short by its
 * ellipsis), never only the count. Run after the page is drawn.
 */
export function fitBg(root) {
  const r = root || (typeof document !== 'undefined' ? document : null);
  if (!r) return;
  for (const el of r.querySelectorAll('[data-bg-fit]')) {
    // Fitted at this width already (a redraw puts a new element in its place).
    if (!el.clientWidth || el.dataset.bgW === String(el.clientWidth)) continue;
    let f;
    try { f = JSON.parse(el.dataset.bgFit); } catch { continue; }
    const n = (f.names || []).length;
    const tries = [];
    for (const head of f.short && f.short !== f.head ? [f.head, f.short] : [f.head]) for (let k = n; k >= 1; k--) tries.push(head + f.names.slice(0, k).join(', ') + (k < n ? `, +${n - k}` : ''));
    // The head's long form with one name before the short form with more: "2 of 5 agents done" says the most.
    for (const s of tries) {
      if (el.textContent !== s) el.textContent = s;
      if (el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1) break;
    }
    el.dataset.bgW = String(el.clientWidth);
  }
}
