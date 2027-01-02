// Ravenry board. Plain ES module, no build step.
// Renders the snapshot the server pushes over SSE (/api/events).

import { KIND, glyphKey, rowModel, flowItems, statusWords, gateTiles } from './plan-view.js';
import { createGallery, cardPicture, frameTag, videoCant, cantTag } from './gallery.js';
import { fill, shown, startState, projectRows, assistantCards, modelMenu, busyLine, goLabel, startBody, stoppedWhen, moveBody } from './sessions-view.js';
import { projectPageHtml, projectStripHtml, deskModel, deskHtml, callCard, chatKeyOf, chatHtml, chatPicksHtml, workedFor, focusKey, oneWalk, oneStep, oneHtml, oneBarHtml, DI, CHAT_TEXT, CHAT_NOT, traceHtml, traceStatus, traceHref, liveHref, screenHtml, LIVE_KEYS, canAccept, usageRowHtml, usageSheetHtml } from './desk-view.js';
import { proofPageHtml, proofHref, frozenChecks } from './proof-view.js';
import { runFor, machineTag, ownTitle } from './desk-view.js';
import { bgOpen, fitBg } from './desk-view.js';
import { fileSize } from './desk-view.js';
import { recLine, recOf } from './desk-view.js';
import { talkSegHtml, talkOutHtml, talkThreadHtml, talkFootHtml, talkModelRowHtml, talkSendHtml, modelSheetHtml, endSheetHtml, talkSub, firstTab, famOf, npName, npFolder } from './talk-view.js';
import { createNotices } from './notices.js';
import { sentLine, sentKeep, span as deskSpan } from './desk-view.js';
import { padSideHtml, padHeadHtml, padPanelHeadHtml } from './pad-view.js';

const $ = (s, el = document) => el.querySelector(s);
let gallery = null; // the picture gallery (public/gallery.js), made once the page's helpers exist
// Every piece of outside text the board shows (git subjects, transcripts,
// screens, memories, briefs, ideas, rules) passes through esc(), so this is
// the one place em dashes become a comma (the rule: none anywhere in the
// UI). A dash next to punctuation or at a line edge just goes away, and
// a run of dashes is one comma. escRaw() keeps text verbatim, for the Live
// screen (it mirrors the terminal) and for values that go back out: ids,
// urls, the copied ship command, chips sent to Claude.
const undash = (s) => (s.includes('\u2014') ? s
  .replace(/[ \t]*\u2014+(?:[ \t]*\u2014+)*[ \t]*/g, '\uE000')
  .replace(/(^|\n)\uE000|\uE000(?=\n|$)/g, '$1')
  .replace(/([,;:.!?])\uE000/g, '$1 ')
  .replace(/\uE000(?=[,;:.!?)])/g, '')
  .replace(/\uE000/g, ', ') : s);
const escRaw = (s) => String(shown(s) ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const esc = (s) => escRaw(undash(String(shown(s) ?? '')));
// A terminal rule: a line drawn only of dashes or box lines, as wide as the
// terminal (about 200 columns). It is one row clipped to its card, never
// wrapped into rows of dashes or run out past the card's edge (a "Do you
// want to proceed" dialog once ran out of its card).
const SCREEN_RULE = /^\s*[─━╌╍┄┅┈┉═\-_=]{6,}\s*$/;

// ------------------------------------------------------------ constants (from the design)

const ST = {
  you: { c: 'var(--you)', tint: 'var(--you-t)', word: 'Needs you', card: 'Waiting on your answer', dash: '', dot: 2.6, cnt: 'background:var(--you);color:#1A1A1A' },
  work: { c: 'var(--work)', tint: 'var(--work-t)', word: 'Working', card: 'Doing now', dash: '', dot: 3.4, cnt: 'background:var(--work);color:#FFFFFF' },
  wait: { c: 'var(--wait)', tint: 'var(--wait-t)', word: 'Waiting on others', card: 'Waiting on someone else', dash: '2.2 2', dot: 0, cnt: 'background:var(--wait);color:#FFFFFF' },
  idle: { c: 'var(--idle)', tint: 'var(--idle-t)', word: 'Idle', card: 'Idle', dash: '', dot: 0, cnt: 'background:var(--card2);color:var(--tx2)' },
};
// A session the New session switch just started, until its first hook event.
const ST_STARTING = { c: 'var(--work)', dash: '2.2 2', dot: 0 };
const ORDER = ['you', 'work', 'wait', 'idle'];
// done and failed: a program's Done or Failed not seen yet (SESS-056), a dot by the project's name.
const FL = { note: 'var(--tx)', hand: 'var(--work)', shared: 'var(--bad)', ship: 'var(--ok)', done: 'var(--ok)', failed: 'var(--bad)' };
const SESSION_WORD = { dialog: 'Choice open', asked: 'Asked you', blocked: 'Needs you', draft: 'Half-typed reply', working: 'Working', handback: 'Back to you', stale: 'Idle', handed: 'Handed off', unknown: 'Unknown', none: 'Ended' };
const SESSION_STATE = { dialog: 'you', asked: 'you', blocked: 'you', draft: 'you', handback: 'you', working: 'work' };
// A plain program in its pane (SESS-056): done and failed in their own colour and word.
const PROG_END = { done: { c: 'var(--ok)', word: 'Done', dash: '', dot: 2.6 }, failed: { c: 'var(--bad)', word: 'Failed', dash: '', dot: 2.6 } };
const progEnd = (x) => (x && x.program && PROG_END[x.program.state]) || null;
const sessWord = (x) => (progEnd(x) ? progEnd(x).word : x.away && x.away.how ? AWAY_ST[x.away.how].word : SESSION_WORD[x.state]);
// Its machine away (docs/REMOTE.md, F4): asleep in the waiting purple, not answering in red, where it says working.
const AWAY_ST = {
  asleep: { c: 'var(--wait)', tint: 'var(--wait-t)', word: 'Asleep', card: 'Its machine is asleep', dash: '', dot: 0, cnt: 'background:var(--wait);color:#FFFFFF' },
  silent: { c: 'var(--bad)', tint: 'color-mix(in srgb,var(--bad) 10%,transparent)', word: 'No answer', card: 'Its machine does not answer', dash: '', dot: 0, cnt: 'background:var(--bad);color:#FFFFFF' },
};
const stOf = (p, k) => (p && p.away && p.away.how && k === 'work' ? AWAY_ST[p.away.how] : ST[k]);
const CHECK = 'M2 5.2l2 2 4-4.4';
// Containers outside #sheet whose last html survives a sheet rebuild.
const KEEP_HTML = ['list', 'views', 'pchips', 'idle-sheet', 'restart'];

// ------------------------------------------------------------ view state

const ui = {
  snap: null,
  sel: null,
  selSession: {},  // projectId -> surfaceId
  wantSession: null, // { pid, key }: a linked session, chosen once the project's sessions come
  drafts: {},      // projectId -> text
  files: {},       // projectId -> [{ name, path, short, pending }]
  sent: {},        // projectId -> { label, at, delivered }
  ns: false,       // the message box's New session switch; off whenever a project opens
  starting: {},    // projectId -> { surfaceId, before, topic, at }: a session started from the switch
  follow: {},      // projectId -> { surfaceId, workspaceId, before, at, late }: a new session the sheet moves to once it shows
  ps: null,        // the phone's New session page (openStart)
  psLast: {},      // projectId -> its last conversation, for the phone's card (psLastOf)
  psMoving: {},    // sessionId -> when a move was asked from the phone
  psAfter: null,   // a session started, continued or moved from the phone, to open once shown (psLanded)
  pnew: false,     // the top bar's + menu is open
  theme: 'dark',
  alerts: false,
  lastStates: {},
  built: null,     // project id (or view key) the sheet skeleton was built for
  html: {},        // container id -> last html
  view: 'projects',
  ideas: null,     // /api/ideas, kept fresh over SSE
  selIdea: null,
  panelFor: null,
  ideaDrafts: {},
  ideaRefs: {},
  mk: {},          // ideaId -> { round, view, draft, dismissed } for the Mockups card    // ideaId -> [{ file, url }] pictures for the next message
  rules: null,     // /api/rules: the memory suggestions
  mine: null,      // /api/rules/mine: the global CLAUDE.md
  repeats: null,   // /api/rules/repeats: Suggested
  rulesTab: 'mine',
  rulesMore: false,
  // The hand-off entry shown whole in Hand-backs (its project and time), else null: the card shows its line.
  hoWhole: null,
  openRepeat: null,
  repeatError: null,
  repeatBusy: null,
  ship: null,
  meta: null,
  modal: null,
  tick: {},        // Sessions page: sessionId -> ticked, where the user changed the default
  closedAll: false,
  closingNow: false,
  idleOpen: false, // phone: the idle projects' bottom sheet
};

const store = {
  get(k, d) { try { const v = localStorage.getItem('mc.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mc.' + k, JSON.stringify(v)); } catch { /* private window */ } },
};

// The Mac's hub has another board now (an update, the state's boardBuild
// moved on from the one this page loaded with): the page loads the new
// one, so it never runs the older board's code against the newer hub (an
// iPad opened before 0.1.59 never showed a card in no project). Not while
// a field has the keyboard; what was typed in the message boxes is kept
// for the page that comes back (this tab's session storage, read once).
let boardReload = null;
function newBoard() {
  if (boardReload) return;
  const go = () => {
    const a = document.activeElement;
    if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT' || a.isContentEditable)) return false;
    try { sessionStorage.setItem('mc.reloadKeep', JSON.stringify({ drafts: ui.drafts, at: Date.now() })); } catch { /* none kept */ }
    location.reload();
    return true;
  };
  if (!go()) boardReload = setInterval(() => { if (go()) clearInterval(boardReload); }, 2000);
}
try {
  const k = JSON.parse(sessionStorage.getItem('mc.reloadKeep') || 'null');
  sessionStorage.removeItem('mc.reloadKeep');
  if (k && Date.now() - k.at < 60000 && k.drafts && typeof k.drafts === 'object') Object.assign(ui.drafts, k.drafts);
} catch { /* none */ }

// Where the board opens (server/openon.mjs, docs/FEATURES.md NAV-009): the
// hub's openOn, the project of the session the person used last on any
// device (typed to, answered a card of, opened), when nothing more specific
// was asked (a link to a project or card, an alert tapped). This device's
// own last pick (store 'pick': { id, at } on the hub's clock) wins only
// while it is newer than openOn.at, which happens when the hub never heard
// of it (its POST failed). A pick from days ago, or a project that sorts
// first, never decides it. At a load or reload, and when the page comes
// back in front after a while (the phone app reopened) and openOn moved on.
const OPEN_AGAIN_MS = 60000;
const hubNow = () => Date.now() - (ui.skew || 0);
// Where this board runs, for the hub's openOn.device: the phone app's form, else a browser.
const pickDevice = () => { const f = window.ravenryApp && window.ravenryApp.form; return typeof f === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(f) ? f : 'browser'; };
// The phone (docs/NAVIGATION.md, "Ways into a project on the phone"): a project opens its page on the Desk, never the
// old project view, whatever the way in (a link, a reload on an old address, a row, a search result, a notice, a
// session just started); its Projects page (#/projects) is All N, the projects' list.
const PHONE_NAV = window.matchMedia('(max-width: 700px)');
const phoneNav = () => PHONE_NAV.matches;
// The iPad held sideways (docs/NAVIGATION.md, "The iPad"; the maintainer, 2026-12-08: "Mac carried over on landscape,
// and phone on portrait"): the Mac's Desk carried over, the sidebar, the Desk in the middle and a session as the panel
// on the right (pad-view.js). The app gives the board the iPad's whole width only sideways (apps/ios Board.swift
// BoardController.width); upright, in Split View and in Slide Over it gives the phone's column, where the phone's
// board is drawn. Never in a browser (the app says its form; a browser's ?form=ipad stands in for it in the checks).
const padForm = () => (window.ravenryApp && window.ravenryApp.form) === 'ipad' || document.documentElement.dataset.form === 'ipad';
const padA = () => padForm() && !PHONE_NAV.matches;
// The Desk's own ways in (a project opens its page, never the old project view; the Desk is home): the phone's, and
// the iPad's in either layout. The old wide board is a browser's alone.
const deskNav = () => PHONE_NAV.matches || padA();
function openProjectPage(id, { pick = true } = {}) {
  if (!id) return;
  ui.sel = id;
  ui.openPending = false;
  if (pick) notePick(id);
  setView(`desk/project/${encodeURIComponent(id)}`, { push: false });
}
// The person opened a project (or one of its sessions) here: kept, and told to the hub.
function notePick(id, surfaceId = null) {
  if (!id) return;
  const pick = { id, at: hubNow() };
  store.set('pick', pick);
  ui.openSeen = Math.max(ui.openSeen || 0, pick.at);
  post('/api/opened', { projectId: id, ...(surfaceId ? { surfaceId } : {}), device: pickDevice() }).then((r) => {
    const cur = store.get('pick', null);
    const at = r && r.opened ? Date.parse(r.opened.at) : NaN;
    if (cur && cur.id === id && cur.at === pick.at && Number.isFinite(at)) store.set('pick', { id, at });
  }).catch(() => { /* kept here: newer than the hub's answer, it wins on this device */ });
}
function openOnTarget() {
  const o = ui.snap && ui.snap.openOn;
  const oAt = o ? Date.parse(o.at) || 0 : 0;
  const mine = store.get('pick', null);
  if (mine && typeof mine.id === 'string' && project(mine.id) && (Number(mine.at) || 0) > oAt) return { pid: mine.id, surfaceId: null, at: Number(mine.at), why: 'this device' };
  if (o && project(o.projectId)) return { pid: o.projectId, surfaceId: o.surfaceId || null, at: oAt, why: o.why };
  return null;
}
function applyOpenOn() {
  const t = openOnTarget();
  if (!t) return false;
  ui.openSeen = Math.max(ui.openSeen || 0, t.at);
  if (t.surfaceId) ui.selSession[t.pid] = t.surfaceId;
  ui.sel = t.pid;
  ui.openedOn = { pid: t.pid, surfaceId: t.surfaceId, why: t.why };
  // A hash the board wrote for an older pick no longer says where it is.
  const h = location.hash.slice(1);
  if (h && !h.startsWith('/') && h !== 'iphone' && h !== encodeURIComponent(t.pid)) history.replaceState(null, '', location.pathname + location.search);
  return true;
}
// A session asked for by an alert's #<project>/<session> on the phone: its chat over its project's page, once the
// board has it (by its Claude session id or its tab); not there within 30 s, the page alone.
function wantChatNow() {
  const w = ui.wantChat;
  if (!w || !ui.snap) return;
  if (Date.now() - w.at > 30000) { ui.wantChat = null; return; }
  const p = project(w.pid);
  const x = p && p.sessions.find((s) => s.sessionId === w.key || s.surfaceId === w.key);
  if (!x) return;
  ui.wantChat = null;
  if (ui.view === 'desk' && dk.project && dk.project.id === p.id && !dk.chat) openDeskChat(`s:${p.id}/${x.surfaceId}`);
}
// Back in front after a while: openOn again, if it moved on since this page last showed it.
function openAgain() {
  if (!ui.snap || ui.view !== 'projects' || ui.modal || lv.full || pl.pid) return;
  const t = openOnTarget();
  if (!t || t.at <= (ui.openSeen || 0)) return;
  if (t.pid === ui.sel) { ui.openSeen = t.at; return; }
  applyOpenOn();
  render();
}
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (!hiddenAt || Date.now() - hiddenAt < OPEN_AGAIN_MS) { hiddenAt = 0; return; }
  hiddenAt = 0;
  // The stream may have dropped while hidden: its next state decides too.
  ui.openAgainAt = Date.now();
  openAgain();
});

// ------------------------------------------------------------ time words

// A time that does not parse is no time (null), never "now" nor "NaN y".
function parseT(iso) { if (!iso) return null; const d = new Date(iso); return Number.isFinite(d.getTime()) ? d : null; }
// The order of two times, the newest first; none, or one that does not parse, after every one with a time.
function newestFirst(a, b) { const x = parseT(a), y = parseT(b); return x && y ? y.getTime() - x.getTime() : x ? -1 : y ? 1 : 0; }
// The oldest first, none after every one with a time all the same.
function oldestFirst(a, b) { const x = parseT(a), y = parseT(b); return x && y ? x.getTime() - y.getTime() : x ? -1 : y ? 1 : 0; }
function clock(d, ampm) {
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const pm = h >= 12;
  h = h % 12 || 12;
  return ampm ? `${h}:${m} ${pm ? 'PM' : 'AM'}` : `${h}:${m}`;
}
function rel(d, now = Date.now()) {
  const s = (now - d.getTime()) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return Math.round(s / 60) + ' min';
  if (s < 86400) return Math.round(s / 3600) + ' h';
  if (s < 86400 * 14) return Math.round(s / 86400) + ' d';
  if (s < 86400 * 60) return Math.round(s / 86400 / 7) + ' w';
  if (s < 86400 * 365) return Math.round(s / 86400 / 30) + ' mo';
  return Math.round(s / 86400 / 365) + ' y';
}
// "6 days ago", "4 weeks ago": how long since a plan file changed.
function ago(iso, now = Date.now()) {
  const d = parseT(iso);
  if (!d) return '';
  const s = Math.max(0, (now - d.getTime()) / 1000);
  const n = (v, unit) => `${v} ${unit}${v === 1 ? '' : 's'} ago`;
  if (s < 3600) return 'just now';
  if (s < 86400) return n(Math.round(s / 3600), 'hour');
  if (s < 86400 * 2) return 'yesterday';
  if (s < 86400 * 14) return n(Math.round(s / 86400), 'day');
  if (s < 86400 * 60) return n(Math.round(s / 86400 / 7), 'week');
  if (s < 86400 * 365) return n(Math.round(s / 86400 / 30), 'month');
  return n(Math.round(s / 86400 / 365), 'year');
}
// A project's objectives: its brief's plan, then the plan files in its folder
// that carry checkboxes (server/plans.mjs), newest first.
function objectivesOf(p) {
  const fromBrief = p.brief ? p.brief.plan : [];
  const fromFiles = (p.plans || []).map((f) => ({ title: f.title, tasks: [], progress: { done: f.done, total: f.total }, source: f.source, updatedAt: f.updatedAt }));
  return fromBrief.concat(fromFiles);
}
function draftTag(p) {
  if (!p.brief || !p.brief.draft) return '';
  return `<button class="draft-tag" data-copy="${escRaw(p.brief.file || p.brief.path)}" data-copy-msg="Copied ${esc(p.brief.path)}. Review the draft brief there." title="${esc(`A draft written from the project's own files. Review it: ${p.brief.path} (click to copy the path)`)}">Draft</button>`;
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function day(d) { return `${MON[d.getMonth()]} ${d.getDate()}`; }
function within24(d) { return Date.now() - d.getTime() < 86400e3; }
function rowSince(p) {
  if (p.state === 'work') return 'now';
  const d = parseT(p.since);
  if (!d) return '';
  if (p.state === 'idle') return rel(d);
  return within24(d) ? clock(d) : rel(d);
}
function longSince(d) { return within24(d) ? clock(d, true) : day(d); }
function whenLabel(t) {
  if (t.when) return t.when.replace(/^\d{4}-/, '');
  const d = parseT(t.at);
  if (!d) return '';
  return within24(d) ? clock(d, true) : day(d);
}
function ctxLabel(ctx) {
  if (!ctx) return 'no session';
  const k = ctx.tokens >= 1e6 ? (ctx.tokens / 1e6).toFixed(2) + 'M' : Math.round(ctx.tokens / 1000) + 'k';
  const w = ctx.window >= 1e6 ? (ctx.window / 1e6) + 'M' : Math.round(ctx.window / 1000) + 'k';
  return `${k} of ${w}`;
}

// ------------------------------------------------------------ small pieces

function stateIcon(t, cls = '') {
  return `<svg ${cls ? `class="${cls}"` : ''} width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="none" style="stroke: ${t.c}" stroke-width="1.7" stroke-dasharray="${t.dash}"></circle><circle cx="7" cy="7" r="${t.dot}" style="fill: ${t.c}"></circle></svg>`;
}
function taskDot(state) {
  const c = { dotStyle: 'border:1.5px solid var(--idle)', check: '', tc: 'var(--tx2)', fw: 400, tag: '', tagC: '' };
  if (state === 'done') Object.assign(c, { dotStyle: 'background:var(--ok)', check: CHECK, tc: 'var(--tx)' });
  if (state === 'you') Object.assign(c, { dotStyle: 'border:2px solid var(--you)', tc: 'var(--tx)', fw: 600, tag: 'You', tagC: 'var(--you)' });
  if (state === 'wait') Object.assign(c, { dotStyle: 'border:2px dashed var(--wait)', tc: 'var(--tx)', tag: 'Someone else', tagC: 'var(--wait)' });
  if (state === 'now') Object.assign(c, { dotStyle: 'background:var(--work)', tc: 'var(--tx)', fw: 600, tag: 'Now', tagC: 'var(--work)' });
  return c;
}
function project(id) { return ui.snap && ui.snap.projects.find((p) => p.id === id); }

// Checkpoints (ravenry ask, approve, secret, pick, drive: docs/CHECKPOINTS.md)
// make their project and session Needs you from the moment they open, as the
// Mac's sidebar has them; the answer card shows the checkpoint (cpTopHtml).
function withCheckpoints(snap) {
  // A card asked from a pane in no project (a plain shell, a session the
  // board does not follow): a row of its own in Needs you, named by its
  // pane, whose page is its card. Every open card reaches the board, the
  // phone's and the iPad's too (the pickvideo round, 2026-11-16).
  for (const c of snap.checkpoints || []) {
    if (!c || c.state !== 'open' || c.projectId) continue;
    const w = c.words || {};
    const id = `cp:${c.id}`;
    c.projectId = id;
    (snap.projects = snap.projects || []).push({ id, name: c.paneName || w.who || 'A question', state: 'you', since: c.created_at || null, unowned: true, cpOnly: true, cp: c.id,
      line: w.head || c.title || '', headline: w.head || c.title || '', quick: [], dialog: null, draft: null, flags: [], folder: null, folderShort: '', shared: [], waitingOn: null,
      brief: null, briefExpected: null, plans: [], plan: null, planGate: null, planPages: [], planDraft: null, timeline: [], handoffRecent: null, primary: null, machine: c.machine || null, workspaces: [], sessions: [] });
  }
  const open = (snap.checkpoints || []).filter((c) => c && c.state === 'open' && c.projectId);
  for (const p of snap.projects || []) {
    const cps = open.filter((c) => c.projectId === p.id);
    if (!cps.length) continue;
    const since = cps.map((c) => c.created_at).filter(Boolean).sort()[0] || p.since;
    if (p.state !== 'you') { p.state = 'you'; p.since = since; }
    for (const s of p.sessions || []) if (cps.some((c) => c.surfaceId === s.surfaceId) && s.words) s.words.state = 'you';
  }
}
// The open checkpoint the project's answer card shows: the shown session's, else the oldest.
function cpOf(p, s) {
  const open = ((ui.snap && ui.snap.checkpoints) || []).filter((c) => c && c.state === 'open' && c.projectId === p.id);
  return (s && open.find((c) => c.surfaceId === s.surfaceId)) || open.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))[0] || null;
}

// The assistants are the hub's (server/assistants.mjs): the list it sends in
// the state (assistants.list), in order, each with its name ("Claude
// Code"), its short word for a switch ("Claude") and its tag ("Claude").
// Before the first state, and from an older hub, Claude Code and Codex.
const AS_BUILTIN = [{ id: 'claude', name: 'Claude Code', short: 'Claude', chip: 'Claude' }, { id: 'codex', name: 'Codex', short: 'Codex', chip: 'Codex' }];
const asList = () => { const l = ui.snap && ui.snap.assistants && ui.snap.assistants.list; return Array.isArray(l) && l.length ? l : AS_BUILTIN; };
const asEntry = (k) => asList().find((a) => a.id === k) || null;
// A kind the hub does not list (none, an older record) is Claude Code.
const asKind = (k) => (asEntry(k) ? k : 'claude');
// The assistant tag (docs/design/CodexStage2.dc.html, section 2, A): one small
// neutral word on every session, the same style for each. "Claude", not
// "Claude Code", which takes more room.
const asWord = (k) => (asEntry(asKind(k)) || AS_BUILTIN[0]).chip;
const asShort = (k) => (asEntry(asKind(k)) || AS_BUILTIN[0]).short;
const asName = (k) => (asEntry(asKind(k)) || AS_BUILTIN[0]).name;
// With the session (`s`), the model its transcript last named in place of
// the word ("Opus 5.5", "gpt-5.4"; server/models.mjs), the id in the tip.
function asTag(kind, cls = '', s = null) {
  if (s && s.program) return `<span class="as-tag${cls ? ' ' + cls : ''}" title="A program in its shell">Shell</span>`;
  const k = asKind(kind);
  const m = s && s.modelName;
  return `<span class="as-tag${cls ? ' ' + cls : ''}" title="${esc(asName(k))} session${m ? esc(', ' + s.model) : ''}">${m ? esc(m) : esc(asWord(k))}</span>`;
}
// A session that is not in a project (section 1, C) is shown by its folder
// name with a folder glyph.
const UN_ICON = '<span class="un-ic"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1.75 4.25a1 1 0 0 1 1-1h3.4l1.5 1.6h5.6a1 1 0 0 1 1 1v6.9a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1z"></path></svg></span>';
// The session a project's row speaks for: its primary, else its first.
function mainSession(p) { return (p.sessions || []).find((x) => x.surfaceId === p.primary) || (p.sessions || [])[0] || null; }
// A chosen session that hands off gives the choice to its fresh session,
// once: chosen again afterwards, it stays chosen. While the fresh one is
// starting (its tab or its session named, not on the board yet) the sheet
// shows the primary and the move waits for it (2026-11-18: the choice went
// back to the primary for good, which could be the old session itself);
// a hand-off with no fresh session gives the choice back to the primary.
const handedMoved = new Set(); // surfaceIds whose hand-off already moved the choice
const handedOff = (s) => !!s && (s.handed || (!!s.handoff && (s.handoff.state === 'written' || s.handoff.state === 'resumed')));
// A session's fresh session after its hand-off, once the board lists it: by its session id, else by its tab.
function freshOf(p, s) {
  if (!s || !(s.freshSession || s.freshSurface)) return null;
  return p.sessions.find((x) => x !== s && s.freshSession && x.sessionId === s.freshSession)
    || p.sessions.find((x) => x !== s && s.freshSurface && sameTab(x.surfaceId, s.freshSurface)) || null;
}
// Its fresh session is on its way: named, not failed, for at most FOLLOW_MS from the first look.
const handedWait = new Map(); // surfaceId -> when the board first waited for its fresh session
const lastShown = new Map(); // projectId -> the surfaceId selectedSession gave last
function freshStarting(s) {
  if (!(s.freshSurface || s.freshSession) || (s.handoff && s.handoff.resumeError)) return false;
  if (!handedWait.has(s.surfaceId)) handedWait.set(s.surfaceId, Date.now());
  return Date.now() - handedWait.get(s.surfaceId) < FOLLOW_MS;
}
function selectedSession(p) {
  if (!p) return null;
  // A link to one of its sessions (an alert's #<project>/<session>): chosen once it is on the board.
  const w = ui.wantSession;
  if (w && w.pid === p.id) {
    const x = p.sessions.find((s) => s.sessionId === w.key || s.surfaceId === w.key);
    if (x) { ui.selSession[p.id] = x.surfaceId; ui.wantSession = null; }
  }
  let want = ui.selSession[p.id];
  // The session the sheet showed last, chosen or not (the primary it
  // followed): a hand-off moves the sheet from it to its fresh session too.
  const was = want || lastShown.get(p.id);
  const cur = was && p.sessions.find((s) => s.surfaceId === was);
  if (cur && handedOff(cur) && !handedMoved.has(cur.surfaceId)) {
    const fresh = freshOf(p, cur);
    if (fresh) { handedMoved.add(cur.surfaceId); ui.selSession[p.id] = want = fresh.surfaceId; }
    else if (freshStarting(cur)) { if (want === cur.surfaceId) want = null; }
    else if (cur.handed) { handedMoved.add(cur.surfaceId); if (want === cur.surfaceId) { delete ui.selSession[p.id]; want = null; } }
  }
  const s = p.sessions.find((x) => x.surfaceId === want) || p.sessions.find((x) => x.surfaceId === p.primary) || p.sessions.find((x) => x.live) || p.sessions[0] || null;
  if (s) lastShown.set(p.id, s.surfaceId);
  return s;
}
// A session the board just opened (New session, Revive, a plan's start, or
// a plan's words when no session was running): the sheet moves to it as
// soon as it shows on the board, matched by the tab the start call names
// (a cmux surface or an iTerm2 session; a new workspace when Revive had to
// open one). Until then the sheet stays where it was and says it is
// starting; after FOLLOW_MS it says the session did not show and stays
// put. Picking a session in the meantime cancels the move.
const FOLLOW_MS = 30000;
function followStart(pid, r, before) {
  if (!r) return;
  ui.follow[pid] = { surfaceId: r.surfaceId || null, workspaceId: r.surfaceId ? null : r.workspaceId || null, before, at: Date.now(), late: false };
  setTimeout(render, FOLLOW_MS + 100);
}
const sameTab = (a, b) => String(a || '').toUpperCase() === String(b || '').toUpperCase();
function followed(p, f) {
  return p.sessions.find((x) => (x.live || x.state !== 'none' || x.source === 'events')
    && (f.surfaceId ? sameTab(x.surfaceId, f.surfaceId) : f.workspaceId ? x.workspaceId === f.workspaceId && !f.before.includes(x.surfaceId) : !f.before.includes(x.surfaceId))) || null;
}
function followNew() {
  for (const [pid, f] of Object.entries(ui.follow)) {
    const p = project(pid);
    if (!p) { delete ui.follow[pid]; continue; }
    const x = followed(p, f);
    // Late: it stayed put; the line goes when the session shows after all,
    // or two minutes on.
    if (f.late) { if (x || Date.now() - f.at > FOLLOW_MS + 120000) delete ui.follow[pid]; continue; }
    // Moved: the "Sent" line was about the session it left.
    if (x) { ui.selSession[pid] = x.surfaceId; delete ui.follow[pid]; delete ui.sent[pid]; continue; }
    if (Date.now() - f.at > FOLLOW_MS) f.late = true;
  }
}
// The line on the message box's card while it waits, or after it gave up.
function followLine(p) {
  const f = ui.follow[p.id];
  if (!f) return '';
  if (!f.late) return `<div class="working" role="status" style="display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: var(--work)">${stateIcon(ST_STARTING)}Starting a new session...</div>`;
  return `<div role="status" style="font-size: 13px; line-height: 1.45; font-weight: 600; color: var(--tx2)">The new session has not shown on the board after ${FOLLOW_MS / 1000} s, so the sheet stays here. Look for its tab in ${esc(boardTerm())}. Once it reports, it shows under Sessions.</div>`;
}

// What the detail sheet shows: the project, seen through the chosen session.
function view(p) {
  const s = selectedSession(p);
  const isPrimary = !s || s.surfaceId === p.primary;
  const w = isPrimary ? { state: p.state, line: p.line, headline: p.headline, quick: p.quick, dialog: p.dialog, draft: p.draft } : s.words;
  return { s, w, state: isPrimary ? p.state : w.state };
}

// A hand-off's line in its two lines, cut at a word with "…" where it runs past them (.ho-line's clamp alone cuts
// inside a word): the longest run of its words that fits, as drawn now.
function cutAtWords(root) {
  if (!root) return;
  for (const el of root.querySelectorAll('.ho-r:not(.open) .ho-line')) {
    if (!el.clientHeight || el.scrollHeight <= el.clientHeight + 1) continue;
    const words = (el.textContent || '').split(' ');
    const upTo = (n) => words.slice(0, n).join(' ').replace(/[\s,;:(\-\u2013[{]+$/, '') + '\u2026';
    let lo = 1, hi = words.length - 1, best = 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      el.textContent = upTo(mid);
      if (el.scrollHeight <= el.clientHeight + 1) { best = mid; lo = mid + 1; } else hi = mid - 1;
    }
    el.textContent = upTo(best);
  }
}

// The draws that wait for a selection to go (setHtml), by element id; at a phone's width (LV_PHONE's, set before it).
const heldHtml = new Map();
const HOLD_PHONE = window.matchMedia('(max-width: 700px)');
function setHtml(id, html) {
  const el = document.getElementById(id);
  if (!el) return;
  if (ui.html[id] === html) { heldHtml.delete(id); return; }
  // On a phone, words selected in it hold it still: a chat, a card or Trace drawn again under the selection would
  // let it go before the tap that copies it. It is drawn once the selection goes (copied or let go).
  if (HOLD_PHONE.matches && selectedIn(el)) { heldHtml.set(id, html); return; }
  heldHtml.delete(id);
  ui.html[id] = html;
  el.innerHTML = html;
}
function selectedIn(el) {
  const sel = window.getSelection && window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount || !String(sel).trim()) return false;
  // Words selected in a field are the field's: its box is drawn as ever.
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return false;
  for (let i = 0; i < sel.rangeCount; i++) if (sel.getRangeAt(i).intersectsNode(el)) return true;
  return false;
}
document.addEventListener('selectionchange', () => {
  for (const [id, html] of heldHtml) {
    const el = document.getElementById(id);
    if (!el) heldHtml.delete(id);
    else if (!selectedIn(el)) setHtml(id, html);
  }
});

// Notices (docs/NOTIFICATIONS.md, the notifications picture A; public/notices.js): nothing floats over the page.
// `const say = toaster()` first, at the tap: say(...) is what the person did, said by the button or box he used
// (and a line of the day's Activity); say.nudge(...) a red line under the box it is about; say.error(...) a red band
// on the card or row he tapped (else at the view's head), with Try again pressing the same thing again, kept until
// it works or he dismisses it.
const nt = createNotices({
  esc, t: (k, v) => S(k, v),
  changed: () => { if (ui.snap && ui.view === 'desk') render(); },
  viewHead: () => {
    if (lv.full) return '#lv-fs';
    if (ui.view === 'desk') { for (const id of ['dk-pf', 'dk-tk', 'dk-ls', 'dk-tr', 'dk-chat']) { const e = document.getElementById(id); if (e && !e.hidden) return '#' + id; } return '#dk'; }
    return '#sheet';
  },
  viewKey: () => (ui.view === 'desk' ? `desk/${dk.activity ? 'activity' : dk.chat ? 'chat' : dk.trace ? 'trace' : dk.live ? 'live' : dk.talk ? 'talk' : dk.proof ? 'proof' : ''}` : ui.view === 'projects' ? `projects/${ui.sel || ''}` : ui.view === 'plan' ? `plan/${ui.planFor || ''}` : ui.view),
  run: (act, arg, entry) => noticeRun(act, arg, entry),
  openActivity: () => { dk.activity = true; nt.seenAll(); if (ui.view !== 'desk') setView('desk'); render(); window.scrollTo(0, 0); },
  closeActivity: () => { dk.activity = false; render(); window.scrollTo(0, 0); },
});
// For the checks (hub/tools/phone-links-test.mjs): the notices, as the page says them.
window.__nt = nt;
// What the phone app's own screens said as they closed (apps/phone/src/board.ts, a call answered from its alert):
// lines of the day's Activity, never over the board.
const shellSaid = () => { for (const s of (window.__ravenrySaid || []).splice(0)) nt.mine(String(s), null); };
shellSaid();
window.addEventListener('ravenry:said', shellSaid);
function toaster() {
  const at = nt.taken();
  const say = (msg) => nt.mine(undash(String(msg ?? '')), at);
  say.error = (msg) => nt.band(undash(String(msg ?? '')), at);
  say.nudge = (msg, box) => nt.nudge(undash(String(msg ?? '')), at, { box });
  return say;
}
// The same at once, with no wait in between: what the person just did (toast), a nudge (nudge), an error (failed).
function toast(msg) { toaster()(msg); }
function nudge(msg, box) { toaster().nudge(msg, box); }
function failed(msg) { toaster().error(msg); }
// "Copied": the copy button says it with its check; words copied by a tap on them flash where they are.
function toastCopied(lifted = false) {
  const at = nt.taken();
  const el = at && at.el;
  // A copy button says it itself; words selected (in a reply, a question, an option's row) flash where they are.
  const sel0 = window.getSelection && window.getSelection();
  const picked = sel0 && !sel0.isCollapsed && String(sel0).trim();
  if (!lifted && !picked && el && el.isConnected && el.matches('button, [role="button"]')) { nt.mine(S('notice.copied'), at, { short: S('notice.copied') }); return; }
  nt.mine(S('notice.copied'), null, { quiet: true });
  const node = picked ? sel0.getRangeAt(0).commonAncestorContainer : el;
  const box = node && (node.nodeType === 1 ? node : node.parentElement);
  if (box) { box.classList.add('nt-copied'); setTimeout(() => box.classList.remove('nt-copied'), 900); }
}

// What a notice's button does (Activity's lines, the answered line's Undo, a band's Open it).
async function noticeRun(act, arg, entry) {
  if (act === 'undo-decision') {
    const ids = (arg && arg.ids) || [];
    try {
      await post('/api/decisions/undo', ids.length > 1 ? { ids } : { id: ids[0] });
      const now = Date.now();
      if (entry) nt.patch(entry.key, { undone: now });
      for (const s of Object.values(dk.sent)) if (s.decision && s.decision.ids.join() === ids.join()) s.decision.undone = now;
      nt.mine(ids.length > 1 ? `Undone, all ${ids.length}.` : S('dec.undone'), null, { quiet: true });
      render();
    } catch (e) { nt.band(e.message, null, { sel: entry ? `[data-nt-row="${CSS.escape(entry.key)}"]` : null, retry: () => noticeRun(act, arg, entry) }); }
    return;
  }
  // Show: Rules, on Decisions, that decision lit (docs/NAVIGATION.md step 5).
  if (act === 'rules') { dk.activity = false; setView('rules'); ui.rlTab = 'decisions'; ui.rlLit = arg && arg.ids ? arg.ids[0] : null; render(); return; }
  if (act === 'work') { dk.activity = false; if (ui.view !== 'desk') setView('desk'); render(); const el = document.querySelector(`#dk [data-dk-work="${CSS.escape(arg)}"]`); if (el) el.scrollIntoView({ block: 'center' }); return; }
  if (act === 'call') { dk.activity = false; location.hash = `#/desk/${arg}`; return; }
  // A call the Desk shows: the Desk at that card (its Updates line's Show).
  if (act === 'card') {
    dk.activity = false;
    if (ui.view !== 'desk') setView('desk');
    render();
    const el = document.querySelector(`#dk [data-dk-card="${CSS.escape(arg)}"]`);
    if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('nt-lit'); setTimeout(() => el.classList.remove('nt-lit'), 1600); }
    return;
  }
  if (act === 'chat') { dk.activity = false; openDeskChat(arg); return; }
  if (act === 'machines') { dk.activity = false; setView('more'); return; }
}

// An agent saved one of the person's decisions (DEC-003; several close together are one, the hub's `group`). After
// a card answered here in the last 10 min, of its project: on that card's answered line, Undo for its minute. Else
// from elsewhere: Updates, with Undo and Show. Both are a line of the day's Activity.
const DECISION_LINK_MS = 10 * 60000;
function noticeDecision(d, undoUntil, group = null) {
  const ids = group && Array.isArray(group.ids) && group.ids.length > 1 ? group.ids : [d.id];
  const words = undash((ids.length > 1 ? group.words : d.words) || '');
  const scope = String(d.scope || '').replace(/^the /i, '');
  const until = undoUntil || null;
  const now = Date.now();
  // A decision that names its session goes only on a card of that session, never on another question of its project.
  const rs = d.recorded_by && d.recorded_by.session;
  const near = Object.entries(dk.sent).filter(([, x]) => x && now - x.at < DECISION_LINK_MS && (rs ? x.sid === rs : d.project ? x.pid === d.project : now - x.at < 120000)).sort((a, b) => b[1].at - a[1].at)[0];
  const key = `decision:${ids[0]}`;
  const actions = [...(until ? [{ label: S('notice.undo'), act: 'undo-decision', arg: { ids }, undo: true }] : []), { label: S('dec.show'), act: 'rules', arg: { ids } }];
  if (near) {
    near[1].decision = { ids, words: ids.length > 1 ? words : scope ? S('notice.decisionOn', { scope }) : S('notice.decisionQuote', { quote: String(d.quote || '').slice(0, 80) }), kept: scope ? S('notice.decisionKept', { scope }) : words, until, from: now, entry: key };
    nt.elsewhere({ key, text: words, mark: 'ok', isNew: false, undo: until ? { until, ids } : null, actions });
  } else nt.elsewhere({ key, text: words, sub: d.quote ? `"${String(d.quote).slice(0, 120)}"` : '', mark: 'ok', undo: until ? { until, ids } : null, actions });
  render();
}
// The answered line's Undo.
document.addEventListener('click', (e) => {
  const u = e.target.closest('[data-nt-undo]');
  if (!u) return;
  e.preventDefault();
  e.stopPropagation();
  const s = dk.sent[u.dataset.ntUndo];
  if (!s || !s.decision) return;
  u.disabled = true;
  noticeRun('undo-decision', { ids: s.decision.ids }, nt.day.find((x) => x.key === s.decision.entry) || null);
}, true);
// The answered lines leave after their minute; a draw every 5 s while one shows.
setInterval(() => { if (ui.snap && ui.view === 'desk' && !dk.activity && !dk.stale && Object.values(dk.sent).some((x) => x && Date.now() - x.at < sentKeep(x) + 6000)) render(); }, 5000);

// What changed on the board since the last state that the person did not do here: a piece of work finished (Updates,
// and "finished N min ago" on its Ready to accept row for 15 min), a card answered on another screen or in its
// terminal (Updates).
const readySince = {};
const FINISHED_MS = 15 * 60000;
// Finished: ready to accept, or done by itself (work done in place, docs/CHECKER.md section 7: under Done today).
const finishedWork = (w) => !!w && (w.state === 'ready' || (w.state === 'accepted' && !!w.autoDone));
// When a piece of work really finished: the hub's readyAt (its plan's last time, its checks' last proof), never when
// this page first saw it ready (a hub restart made a plan finished hours before say "finished just now", 2026-12-13).
function readyAtOf(id) {
  const w = ((ui.snap && ui.snap.works) || []).find((x) => x.id === id);
  const t = finishedWork(w) && w.readyAt ? Date.parse(w.readyAt) : NaN;
  return Number.isNaN(t) ? null : t;
}
function finishedWords(id) {
  const at = readyAtOf(id);
  if (at == null || Date.now() - at > FINISHED_MS) return '';
  return S('notice.finishedAgo', { ago: Date.now() - at < 60000 ? S('notice.justNow') : `${Math.max(1, Math.round((Date.now() - at) / 60000))} min ago` });
}
function noticeState(was, snap) {
  if (!was) return;
  const ready0 = new Set((was.works || []).filter(finishedWork).map((w) => w.id));
  for (const w of snap.works || []) {
    if (!finishedWork(w) || ready0.has(w.id) || !(was.works || []).some((x) => x.id === w.id)) continue;
    // Finished long ago (seen ready again after a restart, or once its session moved on): no "finished" line.
    const fin = w.readyAt ? Date.parse(w.readyAt) : NaN;
    if (Number.isNaN(fin) || Date.now() - fin > FINISHED_MS) continue;
    readySince[w.id] = fin;
    nt.elsewhere({ key: `ready:${w.id}`, text: S('notice.workFinished', { project: w.projectName || '', title: w.title || '' }), sub: w.line ? S(w.autoDone ? 'notice.workDoneSub' : 'notice.workFinishedSub', { line: w.line }) : '', mark: 'work', actions: [{ label: S('dec.show'), act: 'work', arg: w.id }] });
  }
  for (const w of snap.works || []) if (!finishedWork(w) && readySince[w.id]) { delete readySince[w.id]; nt.resolve(`ready:${w.id}`); }
  // A machine back that work of the Desk was waiting on (docs/REMOTE.md, F4): its line in Updates, Show opening its chat.
  const backs0 = new Set((((was.desk || {}).backs) || []).map((b) => b.id));
  for (const b of ((snap.desk || {}).backs) || []) {
    if (backs0.has(b.id)) continue;
    nt.elsewhere({ key: `back:${b.id}`, text: S(b.sent ? 'desk.awayBackLineSent' : 'desk.awayBackLine', { machine: b.machine, project: b.projectName || '' }), mark: 'ok', actions: [{ label: S('dec.show'), act: 'chat', arg: `s:${b.key}` }] });
  }
  const open = new Set((snap.checkpoints || []).filter((c) => c && c.state === 'open').map((c) => c.id));
  // A call that came: its card is on the Desk already, so it is only its Updates line, Show opening that card. Gone
  // (answered here or elsewhere), its line is no longer new.
  const was0 = new Set((was.checkpoints || []).filter((c) => c && c.state === 'open').map((c) => c.id));
  for (const c of snap.checkpoints || []) {
    if (!c || c.state !== 'open' || was0.has(c.id)) continue;
    const pname = ((snap.projects || []).find((p) => p.id === c.projectId) || {}).name || c.paneName || '';
    nt.elsewhere({ key: `needs:${c.id}`, text: S('pnotice.needsYou', { project: pname, question: ((c.words || {}).head || c.title || '').slice(0, 140) }), mark: 'you', actions: [{ label: S('dec.show'), act: 'card', arg: `cp:${c.id}` }] });
  }
  for (const id of was0) if (!open.has(id)) nt.resolve(`needs:${id}`);
  const gone = (was.checkpoints || []).filter((c) => c && c.state === 'open' && !open.has(c.id) && !dk.sent[`cp:${c.id}`] && !dk.busy.has(`cp:${c.id}`));
  // The hub's closed cards say how each went; one not closed there yet is asked again a moment later.
  const ask = (list, n) => fetch('/api/checkpoints?all=1').then((r) => r.json()).then((j) => {
      const later = [];
      for (const c of list) {
        const now = ((j && j.checkpoints) || []).find((x) => x.id === c.id);
        if (!now || now.state === 'open' || now.state === 'running') { later.push(c); continue; }
        if (!['answered', 'declined', 'cancelled'].includes(now.state)) continue;
        const inTerm = now.answered_in === 'terminal';
        if (now.state === 'cancelled' && !inTerm) continue;
        const title = ((c.words || {}).head || c.title || '').slice(0, 120);
        nt.elsewhere({ key: `answered:${c.id}`, text: S(inTerm ? 'notice.answeredInTerminal' : 'notice.answeredElsewhere', { title }), mark: 'tx3', isNew: true });
      }
      if (later.length && n < 4) setTimeout(() => ask(later, n + 1), 1500);
    }).catch(() => {});
  if (gone.length) ask(gone, 0);
}

// X-Mission-Control is the guard header's name from before the rename, sent
// too so a board started before it still accepts this page's writes.
async function post(url, body, headers = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'X-Ravenry': '1', 'X-Mission-Control': '1', ...(body instanceof Blob ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body instanceof Blob ? body : JSON.stringify(body),
  });
  let j = {};
  try { j = await res.json(); } catch { /* empty */ }
  if (res.status === 401) signedOut();
  // What else the refusal says (the chat's half-typed words, `draft`) goes with the error, as `body`.
  if (!res.ok) throw Object.assign(new Error(j.error || `HTTP ${res.status}`), { body: j });
  return j;
}

// A file to the inbox route (POST /api/inbox/<project>), streamed from the phone's own file, never read whole by the
// page, so a video of any size goes; `onProgress(sent, total)` as it goes, at most ten times a second. In the phone
// app its shell carries it (apps/phone/src/board.ts, window.ravenryApp.upload; an older app through its fetch, with no
// progress); in a browser an XMLHttpRequest (fetch says nothing of an upload's progress). The promise has `abort()`.
function upload(url, file, headers = {}, onProgress = null) {
  const app = window.ravenryApp;
  if (app && typeof app.upload === 'function') return app.upload(url, file, headers, onProgress);
  if (app) { const pr = post(url, file, headers); pr.abort = () => {}; return pr; }
  const x = new XMLHttpRequest();
  const pr = new Promise((resolve, reject) => {
    x.open('POST', url);
    for (const [k, v] of Object.entries({ 'X-Ravenry': '1', 'X-Mission-Control': '1', ...headers })) x.setRequestHeader(k, v);
    let told = 0;
    x.upload.onprogress = (e) => {
      const now = Date.now();
      if (!onProgress || (now - told < 100 && e.loaded < e.total)) return;
      told = now;
      onProgress(e.loaded, e.lengthComputable ? e.total : file.size);
    };
    x.onload = () => {
      let j = {};
      try { j = JSON.parse(x.responseText || '{}'); } catch { /* empty */ }
      if (x.status === 401) signedOut();
      if (x.status >= 200 && x.status < 300) resolve(j);
      else reject(Object.assign(new Error(j.error || `HTTP ${x.status}`), { body: j }));
    };
    x.onerror = () => reject(new Error(S('desk.chatSaveCut')));
    x.onabort = () => reject(Object.assign(new Error(S('desk.chatSaveStopped')), { aborted: true }));
    x.send(file);
  });
  pr.abort = () => x.abort();
  return pr;
}

// ------------------------------------------------------------ left column

// The projects of each state, in the order the list shows them. The phone's
// chips and idle sheet use the same order.
// A session that is not in a project and needs you sits in Needs you; the
// quiet ones (working, idle) go to `un`, the "Not in a project" group under
// Idle (docs/design/CodexStage2.dc.html, section 1, variant C).
function groups(ps) {
  const out = {};
  out.un = ps.filter((p) => p.unowned && p.state !== 'you').sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || newestFirst(a.since, b.since) || a.name.localeCompare(b.name));
  for (const k of ORDER) {
    const items = ps.filter((p) => p.state === k && !(p.unowned && k !== 'you'));
    // Needs you: oldest first is not useful; newest ask on top.
    items.sort((a, b) => k === 'work' ? a.name.localeCompare(b.name) : newestFirst(a.since, b.since) || a.name.localeCompare(b.name));
    out[k] = items;
  }
  return out;
}

function rowLabel(p, k) {
  const t = ST[k];
  const idle = k === 'idle';
  const since = rowSince(p);
  return `${p.name}, ${t.word.toLowerCase()}${since && since !== 'now' ? ', ' + (idle ? since + ' ago' : 'since ' + since) : ''}${!idle && p.line ? ': ' + p.line : ''}${p.flags.length ? '. ' + p.flags.map((f) => f.title).join(', ') : ''}`;
}

// A project whose folder macOS has not let the board read (hub/server/access.mjs):
// a small lock, its words in the tip.
function accessTag(p) {
  if (!p.access) return '';
  const tip = p.access.state === 'waiting' ? `Waiting for macOS to let Ravenry read ${p.access.folder}` : `Ravenry can't read ${p.access.folder}`;
  return `<span class="acc-tag" title="${esc(tip)}" aria-label="${esc(tip)}"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="2.5" y="5.5" width="7" height="5" rx="1.2"></rect><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5"></path></svg></span>`;
}

// The note over the list while macOS has not let the board read a folder:
// the hub's words (the Mac app's), and on this Mac the pane of System
// Settings they name.
function accessNote(snap) {
  const a = snap.access;
  if (!a || !a.words) return '';
  const link = ui.local === true && a.settings ? ` <a class="linkish" href="${escRaw(a.settings)}">${a.waiting ? 'Open Files &amp; Folders' : 'Open Full Disk Access'}</a>` : '';
  return `<div class="access-note" role="status">${esc(a.words)}${link}</div>`;
}

function rowHtml(p, k) {
  const sel = ui.sel === p.id;
  const idle = k === 'idle';
  const since = rowSince(p);
  const pic = p.brief && p.brief.pictures && p.brief.pictures[0];
  const label = rowLabel(p, k);
  return `<button class="row ${sel ? 'sel' : ''}" data-id="${escRaw(p.id)}" ${sel ? 'aria-current="true"' : ''} aria-label="${esc(label)}" style="${idle ? 'padding: 5px 8px' : ''}">
<span style="display: flex; align-items: center; gap: 8px; width: 100%">
<span style="flex: 1; min-width: 0; font-weight: ${sel ? 650 : idle ? 400 : 550}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: ${idle && !sel ? 'var(--tx2)' : 'var(--tx)'}">${esc(p.name)}</span>
${p.flags.map((f) => `<span title="${esc(f.title)}" style="width: 6px; height: 6px; border-radius: 50%; background: ${FL[f.kind] || 'var(--tx)'}; flex: none"></span>`).join('')}
${accessTag(p)}
${p.away && k === 'work' ? `<span style="font-size: 11.5px; font-weight: 600; color: ${stOf(p, k).c}">${esc(stOf(p, k).word)}</span>` : ''}
<span class="num t3" style="font-size: 11.5px">${esc(since)}</span>
</span>
${!idle && p.line ? `<span class="t2" style="font-size: 12px; line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; width: 100%">${esc(p.line)}</span>` : ''}
${pic ? `<img class="pic" src="${escRaw(pic.url)}" alt="${esc(pic.alt)}" style="border-radius: 6px" loading="lazy">` : ''}
</button>`;
}

// A row for a session that is not in a project: its folder name, the
// folder glyph, its assistant's tag, the time, and its line.
function unRow(p, k) {
  const sel = ui.sel === p.id;
  const since = rowSince(p);
  const s = mainSession(p);
  const line = p.line || (p.headline || '').replace(/^Last: /, '');
  const word = (ST[p.state] || ST.idle).word.toLowerCase();
  return `<button class="row un-row ${sel ? 'sel' : ''}" data-id="${escRaw(p.id)}" ${sel ? 'aria-current="true"' : ''} aria-label="${esc(`${p.name}, ${p.cpOnly ? 'a pane in no project' : 'not in a project'}, ${word}${line ? ': ' + line : ''}`)}">
<span style="display: flex; align-items: center; gap: 8px; width: 100%"><span class="un-name" style="font-weight: ${sel ? 650 : k === 'you' ? 550 : 500}">${UN_ICON}<span style="overflow: hidden; text-overflow: ellipsis">${esc(p.name)}</span></span>${s ? asTag(s.assistant, '', s) : ''}<span class="num t3" style="font-size: 11.5px">${esc(since)}</span></span>
${line ? `<span class="t2 un-sub">${esc(line)}</span>` : ''}
</button>`;
}

function renderList() {
  const snap = ui.snap;
  if (!snap) return;
  const ps = snap.projects;
  const counts = { you: 0, work: 0, wait: 0, idle: 0 };
  ps.forEach((p) => { counts[p.state]++; });
  const mixLabel = `${counts.you} need you, ${counts.work} working, ${counts.wait} waiting, ${counts.idle} idle`;
  let h = accessNote(snap) + `<div class="mix"><div class="mix-bar" role="img" aria-label="${esc(mixLabel)}">${ORDER.filter((k) => counts[k]).map((k) => `<span style="flex: ${counts[k]}; background: ${ST[k].c}"></span>`).join('')}</div></div>`;
  const g = groups(ps);
  for (const k of ORDER) {
    const items = g[k];
    if (!items.length) continue;
    const t = ST[k];
    h += `<section class="grp" style="background: ${t.tint}" aria-labelledby="g-${k}">
<h2 class="grp-h" id="g-${k}" style="color: ${t.c}">${stateIcon(t)}<span style="flex: 1">${t.word}</span><span class="cnt num" style="${t.cnt}" aria-label="${items.length} projects">${items.length}</span></h2>`;
    for (const p of items) h += p.unowned ? unRow(p, k) : rowHtml(p, k);
    h += '</section>';
  }
  if (g.un.length) {
    h += `<section class="grp un-grp" aria-labelledby="g-un">
<h2 class="grp-h" id="g-un" style="color: var(--tx2)">${stateIcon({ c: 'var(--tx3)', dash: '2.2 2', dot: 0 })}<span style="flex: 1">Not in a project</span><span class="cnt num" style="background: var(--card2); color: var(--tx2)" aria-label="${g.un.length} sessions">${g.un.length}</span></h2>${g.un.map((p) => unRow(p, p.state)).join('')}</section>`;
  }
  if (!ps.length) h += `<p class="t2" style="padding: 0 8px">No projects yet. ${boardTerm() !== 'cmux' ? 'Start one with New project, or start Claude Code or Codex in a terminal.' : snap.cmuxOk ? 'cmux shows no workspaces.' : 'Waiting for cmux.'}</p>`;
  const focusedId = document.activeElement && document.activeElement.closest && document.activeElement.closest('#list .row') ? document.activeElement.closest('#list .row').dataset.id : null;
  setHtml('list', h);
  if (focusedId) { const el = document.querySelector(`#list .row[data-id="${CSS.escape(focusedId)}"]`); if (el) el.focus(); }
}

// ------------------------------------------------------------ phone chips
// docs/design/PhoneProjects.dc.html, variant C. At phone width the list above
// is hidden: every project that needs you, is working or waits on others
// is a chip in its group colour, in the list's order, and the idle ones fold
// into one "N idle" chip that opens them in a bottom sheet. An idle project
// that is selected gets its own chip at the end, before the idle chip.

const CHEV_DOWN = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5L6 8l3.5-3.5"></path></svg>';

function pchipHtml(p, k) {
  const t = stOf(p, k);
  const sel = !deskNav() && ui.sel === p.id;
  // Not in a project: a dashed chip with the folder glyph, in its state's place.
  if (p.unowned) return `<button class="pchip un ${sel ? 'on' : ''}" data-id="${escRaw(p.id)}" style="--c: ${t.c}; --t: var(--card)" ${sel ? 'aria-current="true"' : ''} aria-label="${esc(`${p.name}, not in a project, ${t.word.toLowerCase()}`)}">${k === 'idle' ? '' : stateIcon(t)}${UN_ICON}<span>${esc(p.name)}</span></button>`;
  // The idle tint is nearly clear; a selected idle project's chip sits on the
  // card colour like the idle chip beside it.
  // A project on another machine carries the machine's name (several machines).
  return `<button class="pchip ${sel ? 'on' : ''}" data-id="${escRaw(p.id)}" style="--c: ${t.c}; --t: ${k === 'idle' ? 'var(--card)' : t.tint}" ${sel ? 'aria-current="true"' : ''} aria-label="${esc(rowLabel(p, k) + (p.machine ? ', on ' + p.machine : ''))}">${stateIcon(t)}<span>${esc(p.name)}</span>${accessTag(p)}${p.machine ? `<span class="mtag">${esc(p.machine)}</span>` : ''}</button>`;
}

function renderProjectChips() {
  if (!ui.snap) return;
  const g = groups(ui.snap.projects);
  // On the phone (section 1, as B): a working session not in a project gets
  // its dashed chip after the working ones; an idle one joins the idle chip.
  g.work = [...g.work, ...g.un.filter((p) => p.state === 'work')];
  g.idle = [...g.idle, ...g.un.filter((p) => p.state === 'idle')];
  // The same note as the list's, a row of its own over the chips.
  let h = accessNote(ui.snap);
  for (const k of ['you', 'work', 'wait']) for (const p of g[k]) h += pchipHtml(p, k);
  const selIdle = !deskNav() && g.idle.find((p) => p.id === ui.sel);
  if (selIdle) h += pchipHtml(selIdle, 'idle');
  if (g.idle.length) h += `<button class="pchip idle ${ui.idleOpen ? 'on' : ''}" data-idle-open aria-haspopup="dialog" aria-expanded="${ui.idleOpen ? 'true' : 'false'}" aria-label="${g.idle.length} idle projects"><span class="num">${g.idle.length}</span><span>idle</span>${CHEV_DOWN}</button>`;
  const a = document.activeElement;
  const focused = a && a.closest && a.closest('#pchips .pchip');
  const key = focused ? (focused.hasAttribute('data-idle-open') ? null : focused.dataset.id) : null;
  const idleFocused = !!(focused && focused.hasAttribute('data-idle-open'));
  setHtml('pchips', h);
  const back = idleFocused ? $('#pchips [data-idle-open]') : key ? document.querySelector(`#pchips .pchip[data-id="${CSS.escape(key)}"]`) : null;
  if (back && back !== document.activeElement) back.focus();
  renderIdleSheet(g.idle);
}

// ------------------------------------------------------------ resume after a restart
// SESS-053 (hub/server/restart.mjs, cardView): the restart is one of Your
// calls (the restart picture C, desk-view.js restartCallHtml), first:
// "Restart · 4 stopped", what stopped, Resume all 4 and Review. Review
// opens the whole card here as a sheet: "N sessions were running before
// the restart", a row per session with Resume, Show and the mid-turn note,
// Resume all and Dismiss. The hub decides everything and sends the words;
// this draws them and posts the taps (POST /api/restart/resume,
// /api/restart/dismiss). Once every one is back Updates says so, once.

const RS_ICON = '<svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.6-3.7"></path><path d="M11.6 1.8v2.9H8.7"></path></svg>';
const RS_SPIN = '<svg class="rs-spin" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="8" cy="8" r="6" stroke-opacity=".25"></circle><path d="M8 2a6 6 0 0 1 6 6" stroke-linecap="round"></path></svg>';
const RS_CHECK = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="8" cy="8" r="6.6" stroke-width="1.5"></circle><path d="M5.2 8.2l2 2 3.8-4" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
const RS_INFO = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="8" cy="8" r="6.6" stroke-width="1.5"></circle><path d="M8 7.2v4" stroke-width="1.6" stroke-linecap="round"></path><circle cx="8" cy="4.9" r="1" fill="currentColor" stroke="none"></circle></svg>';

function restartRowHtml(r, c) {
  const st = r.state;
  const right = st === 'resuming' ? `<span class="rs-st run">${RS_SPIN}${esc(r.stateWord)}</span>`
    : st === 'back' ? `<span class="rs-st ok">${RS_CHECK}${esc(r.stateWord)}</span>${r.projectId ? `<button class="rs-lk" data-rs-show="${escRaw(r.sessionId)}">${esc(c.show)}</button>` : ''}`
      : st === 'next' ? `<span class="rs-st q">${esc(r.stateWord)}</span>`
        : `<button class="btn rs-one" data-rs-resume="${escRaw(r.sessionId)}">${esc(c.resume)}</button>`;
  return `<div class="rs-row s-${escRaw(st)}" data-rs-row="${escRaw(r.sessionId)}">
<div class="rs-a"><div class="rs-nm"><span class="rs-pj">${esc(r.project)}</span>${r.midTurn && r.midTurnTag ? `<span class="rs-tag">${esc(r.midTurnTag)}</span>` : ''}</div>${right}</div>
${r.topic ? `<div class="rs-tp">${esc(r.topic)}</div>` : ''}
<div class="rs-b">${r.chip ? `<span class="rs-chip">${esc(r.chip)}</span>` : ''}${r.ran ? `<span>${esc(r.ran)}</span>` : ''}</div>
${st === 'failed' && r.error ? `<div class="rs-err">${esc(r.error)}</div>` : ''}
${r.midTurn && r.midTurnNote && st !== 'back' ? `<div class="rs-note">${RS_INFO}<span>${esc(r.midTurnNote)}</span></div>` : ''}
</div>`;
}

// `mac`: the board on the Mac itself (the long words and Dismiss's note);
// elsewhere the phone's (bodyShort, phoneNote).
function restartHtml(c, where, mac = false) {
  const hid = `rs-h-${where}`;
  return `<section class="rs-card" aria-labelledby="${hid}">
<div class="rs-hd"><span class="rs-ic">${RS_ICON}</span><div class="rs-hx"><h2 id="${hid}">${esc(c.title)}</h2><div class="rs-sub">${esc(mac ? c.body : c.bodyShort)}</div></div></div>
<div class="rs-rows">${c.rows.map((r) => restartRowHtml(r, c)).join('')}</div>
<div class="rs-ft"><button class="btn pri rs-big" data-rs-all ${c.resumeAllBusy ? 'disabled aria-busy="true"' : ''}>${c.resumeAllBusy ? RS_SPIN : ''}<span>${esc(c.resumeAll)}</span></button>
<div class="rs-fn">${esc(mac ? c.dismissNote : c.phoneNote)}</div>
<button class="btn rs-big" data-rs-dismiss>${esc(c.dismiss)}</button></div>
</section>`;
}

// The card while the hub has sessions on it (offered, resuming, all back for its last minute).
function restartCard() {
  const c = ui.snap && ui.snap.restart;
  return c && Array.isArray(c.rows) && c.rows.length ? c : null;
}

// Review: the whole card as a sheet over the Desk; the Mac's own words on the board on the Mac.
function restartSheetHtml(c) {
  const name = (c.call && c.call.kind) || c.title;
  return `<div class="scrim" data-rs-close></div><div class="bsheet rs-sheet" role="dialog" aria-modal="true" aria-label="${esc(name)}"><div class="grab"></div><div class="bs-head"><span class="bs-title">${esc(name)}</span><span style="flex: 1"></span><button class="bs-done" data-rs-close>${esc(S('pp.ssDone'))}</button></div><div class="bs-list rs-sl">${restartHtml(c, 'p', ui.local === true)}</div></div>`;
}

function renderRestart() {
  const c = ui.snap && ui.snap.restart;
  // All back: the hub's words, once for this restart (its id), in Updates (the card itself goes).
  if (c && c.phase === 'done' && c.toast && ui.rsToasted !== c.id && store.get('restartToast', null) !== c.id) {
    ui.rsToasted = c.id;
    store.set('restartToast', c.id);
    nt.elsewhere({ key: `restart:${c.id}`, text: c.toast, mark: 'ok' });
  }
  const card = restartCard();
  // The sheet goes with the card (dismissed, or cleared a minute after all are back).
  if (!card) ui.rsSheet = false;
  setHtml('restart', card && ui.rsSheet ? restartSheetHtml(card) : '');
}
function restartSheet(open) {
  ui.rsSheet = !!open;
  renderRestart();
  if (open) requestAnimationFrame(() => document.querySelector('#restart .bs-done')?.focus());
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.rsSheet) { e.preventDefault(); restartSheet(false); } });

async function restartPost(url, body) {
  try { await post(url, body); } catch (e) { failed(e.message); }
}

// Show on a row that is back: its project, the session picked, its Live screen (as psLanded).
function restartShow(sid) {
  const c = ui.snap && ui.snap.restart;
  const r = c && c.rows.find((x) => x.sessionId === sid);
  if (!r || !r.projectId || !project(r.projectId)) return;
  if (ui.rsSheet) restartSheet(false);
  notePick(r.projectId, r.surfaceId || null);
  psLanded(r.projectId, { surfaceId: r.surfaceId || null, say: '' });
}

document.addEventListener('click', (e) => {
  const one = e.target.closest('[data-rs-resume]');
  if (one) { one.disabled = true; void restartPost('/api/restart/resume', { sessionId: one.dataset.rsResume }); return; }
  const all = e.target.closest('[data-rs-all]');
  if (all) { all.disabled = true; void restartPost('/api/restart/resume', {}); return; }
  const dis = e.target.closest('[data-rs-dismiss]');
  if (dis) { dis.disabled = true; void restartPost('/api/restart/dismiss', {}); return; }
  const sh = e.target.closest('[data-rs-show]');
  if (sh) { restartShow(sh.dataset.rsShow); return; }
  if (e.target.closest('[data-rs-review]')) { restartSheet(true); return; }
  if (e.target.closest('[data-rs-close]')) restartSheet(false);
});

// The plan usage sheet (the plan usage picture A): opened from the line under the Desk's chips.
function renderUsageSheet() {
  const u = ui.snap && ui.snap.usage;
  // Sideways on the iPad it opens from the top bar, on every page.
  if (ui.usageOpen && (!u || (ui.view !== 'desk' && !padA()))) ui.usageOpen = false;
  setHtml('usage-sheet', ui.usageOpen ? usageSheetHtml(u) : '');
}
function openUsageSheet() { ui.usageOpen = true; renderUsageSheet(); const d = $('#usage-sheet .bs-done'); if (d) d.focus(); }
function closeUsageSheet() { if (!ui.usageOpen) return; ui.usageOpen = false; renderUsageSheet(); const c = $('#dk [data-usage-open]'); if (c) c.focus(); }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.usageOpen) { e.preventDefault(); closeUsageSheet(); } });

function renderIdleSheet(idle) {
  if (ui.idleOpen && (!idle.length || ui.view !== 'projects')) ui.idleOpen = false;
  if (!ui.idleOpen) { setHtml('idle-sheet', ''); return; }
  const list = $('#idle-sheet .bs-list');
  const top = list ? list.scrollTop : 0;
  setHtml('idle-sheet', `<div class="scrim" data-idle-close></div><div class="bsheet" role="dialog" aria-modal="true" aria-label="Idle projects"><div class="grab"></div><div class="bs-head"><span class="bs-title">Idle</span><span class="t3 num" style="font-size: 12px; flex: 1">${idle.length}, newest first</span><button class="bs-done" data-idle-close>Done</button></div><div class="bs-list"><section class="grp" style="background: var(--idle-t)" aria-label="Idle projects">${idle.map((p) => (p.unowned ? unRow(p, 'idle') : rowHtml(p, 'idle'))).join('')}</section></div></div>`);
  const again = $('#idle-sheet .bs-list');
  if (again && top) again.scrollTop = top;
}

function openIdleSheet() {
  ui.idleOpen = true;
  renderProjectChips();
  const done = $('#idle-sheet .bs-done');
  if (done) done.focus();
}

function closeIdleSheet({ focus = true } = {}) {
  if (!ui.idleOpen) return;
  ui.idleOpen = false;
  renderProjectChips();
  if (focus) { const c = $('#pchips [data-idle-open]'); if (c) c.focus(); }
}

// ------------------------------------------------------------ detail sheet

// The sheet with no project open. On a board with no projects at all (a
// first run) it says how sessions get here, and what is missing when
// something is: the hooks (`ravenry setup`), or a terminal the board can
// answer in (docs/TERMINALS.md, Unsupported terminals: one line, iTerm2).
function emptyHtml() {
  const s = ui.snap;
  if (s && s.error) return `<div class="empty">${esc(s.error)}</div>`;
  if (!s || !s.generatedAt || (s.projects || []).length) return '<div class="empty">Pick a project on the left.</div>';
  const l = ['<p class="first-h">No sessions yet</p>', '<p>Start <span class="mono">claude</span> or <span class="mono">codex</span> in a project\'s folder, in any terminal, and it shows up here within a few seconds.</p>'];
  if (s.hooks && s.hooks !== 'ok') l.push(`<p>Ravenry's hooks are ${s.hooks === 'stale' ? 'out of date' : 'not installed'}, so it cannot see sessions yet. Run <span class="mono">ravenry setup</span> in a terminal.</p>`);
  if (s.board && s.board.installed === false) l.push('<p>Watch only: answering from the board needs iTerm2 (free), cmux or Rex. <a href="https://iterm2.com" target="_blank" rel="noopener">Get iTerm2</a></p>');
  return `<div class="empty first">${l.join('')}</div>`;
}

function buildSheet(p) {
  if (lv.full) closeFull({ back: false });
  ui.built = p ? p.id : null;
  ui.html = Object.fromEntries(Object.entries(ui.html).filter(([k]) => KEEP_HTML.includes(k)));
  const sheet = $('#sheet');
  if (!p) {
    ui.emptyHtml = emptyHtml();
    sheet.innerHTML = ui.emptyHtml;
    return;
  }
  sheet.innerHTML = `
<div class="strip" id="d-strip"></div>
<div class="body">
  <div class="headbox" id="d-headbox">
    <div id="d-head" style="display: flex; flex-direction: column; gap: 6px"></div>
    <div id="d-meta" class="t2" style="display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12.5px"></div>
  </div>
  <div id="d-handoff"></div>
  <div id="d-shared"></div>
  <div class="cols">
    <div class="col-l">
      <div id="ps-last" hidden></div>
      <div id="lv-slot-phone" class="lv-slot"></div>
      <div class="card" id="d-ask" style="padding: 18px; display: flex; flex-direction: column; gap: 14px">
        <div id="d-ask-top" style="display: flex; flex-direction: column; gap: 14px"></div>
        <div class="composer" id="composer">
          <textarea id="compose" rows="2" autocorrect="off" autocapitalize="off" spellcheck="false"></textarea>
          <div id="chips" style="display: flex; flex-wrap: wrap; gap: 6px"></div>
          <div class="t3 ns-hint" id="ns-hint" hidden></div>
          <div class="send-why" id="send-why" role="status" hidden></div>
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap">
            <label class="attach"><svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 6.5L7 11.5a3 3 0 0 1-4.2-4.2L8 2.1a2 2 0 0 1 2.8 2.8L5.7 10"></path></svg>Attach<input type="file" multiple id="pick"></label>
            <button class="ns-tg" id="ns" role="switch" aria-checked="false"><span class="ns-sw"><i></i></span><span>New session</span></button>
            <span style="flex: 1"></span>
            <button class="btn sm" id="note">Add as note</button>
            <button class="btn sm pri" id="send">Send</button>
          </div>
        </div>
      </div>
      <div id="d-plan"></div>
      <div id="d-sessions"></div>
      <div id="d-objs" style="display: flex; flex-direction: column; gap: 16px"></div>
      <div class="card" style="overflow: hidden" id="d-timeline"></div>
    </div>
    <div class="col-r col-pin">
      <div id="lv-slot-desk" class="lv-slot"></div>
      <div id="d-pics"></div>
      <div class="card" style="overflow: hidden" id="d-notes"></div>
    </div>
  </div>
</div>`;
  const ta = $('#compose');
  ta.value = ui.drafts[p.id] || '';
  ui.ns = false;
  wireComposer(p.id);
  buildLive();
  pinRo.disconnect();
  pinRo.observe($('.col-pin'));
  pinColumn();
}

// On a desktop the right column (the Live screen, the picture, the notes)
// is pinned as one piece, as docs/design/LiveScreen.dc.html B draws it, so
// the Live screen never slides over the picture under it (it once hid the
// gallery when the page scrolled down). A column
// taller than the window moves with the page as far as it must and no
// further: scrolling down, until its foot is 12 px above the window's
// bottom; scrolling up, until its top is back at 12 px. So every part of
// it can be reached, and the Live screen's head comes back on the way up.
const pin = { top: 12, y: window.scrollY };
const pinRo = new ResizeObserver(() => pinColumn());
function pinColumn() {
  const c = $('.col-pin');
  const y = window.scrollY;
  const dy = y - pin.y;
  pin.y = y;
  if (!c) return;
  const low = Math.min(12, Math.floor(window.innerHeight - c.offsetHeight - 12));
  pin.top = Math.max(low, Math.min(12, pin.top - dy));
  const v = pin.top + 'px';
  if (c.style.top !== v) c.style.top = v;
}
window.addEventListener('resize', pinColumn);
window.addEventListener('scroll', pinColumn, { passive: true });

// A card from a pane in no project (withCheckpoints): its page is its card,
// under the pane's name; nothing else (no session, folder, plan or screen).
function renderCpSheet(p) {
  const sheet = $('#sheet');
  if (ui.built !== p.id) {
    if (lv.full) closeFull({ back: false });
    ui.built = p.id;
    ui.html = Object.fromEntries(Object.entries(ui.html).filter(([k]) => KEEP_HTML.includes(k)));
    sheet.innerHTML = `<div class="strip" id="d-strip"></div><div class="body"><div class="headbox" id="d-headbox"><div id="d-head" style="display: flex; flex-direction: column; gap: 6px"></div><div id="d-meta" class="t2" style="display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12.5px"></div></div><div class="cols"><div class="col-l"><div class="card" id="d-ask" style="padding: 18px; display: flex; flex-direction: column; gap: 14px; background: var(--you-t)"><div id="d-ask-top" style="display: flex; flex-direction: column; gap: 14px"></div></div></div></div></div>`;
  }
  const cp = ((ui.snap && ui.snap.checkpoints) || []).find((c) => c && c.id === p.cp);
  setHtml('d-strip', `<span class="t3" style="font-size: 12.5px; flex: 1 1 auto">Not in a project<span style="padding: 0 6px">/</span><span style="color: var(--tx2)">${esc(p.name)}</span></span>`);
  const since = parseT(p.since);
  setHtml('d-head', `<div style="display: flex; align-items: center; gap: 7px; font-size: 12.5px; font-weight: 600; color: ${ST.you.c}">${stateIcon(ST.you, 'pulse')}${esc(since ? 'Needs you since ' + longSince(since) : 'Needs you')}<span class="sr-only">. </span></div>
<h1 style="margin: 0; font-size: 28px; font-weight: 700; letter-spacing: -0.02em">${esc(p.name)}</h1>`);
  setHtml('d-meta', `<span>A pane in no project</span>${p.machine ? `<span class="on-m">On ${esc(p.machine)}</span>` : ''}`);
  setHtml('d-ask-top', cp ? cpTopHtml(p, cp) : '');
}

function renderSheet() {
  const p = project(ui.sel);
  if (!p) { if (ui.built !== null || !$('#sheet').innerHTML || ui.emptyHtml !== emptyHtml()) buildSheet(null); return; }
  if (p.cpOnly) { renderCpSheet(p); return; }
  if (ui.built !== p.id) buildSheet(p);
  const { s, w, state } = view(p);
  const t = ST[state];

  // Strip: breadcrumb, context, open in cmux
  const ctx = s && s.ctx;
  // The orange tick follows the Settings card's line, and goes when hand-off is off.
  const hc = handoffCfg();
  const past = !!(hc.enabled && ctx && ctx.pct >= hc.threshold);
  // A program (SESS-056) has no context to show: the breadcrumb and Open alone.
  const noCtx = !!(s && s.program);
  setHtml('d-strip', `<span class="t3" style="font-size: 12.5px; flex: 1 1 auto">${p.unowned ? 'Not in a project' : 'Projects'}<span style="padding: 0 6px">/</span><span style="color: var(--tx2)">${esc(p.name)}</span></span>
${noCtx ? '' : `<span class="t2" style="font-size: 12px" id="ctx-l">Context</span>
<div class="bar" style="width: 150px" role="meter" aria-labelledby="ctx-l" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${ctx ? Math.round(ctx.pct) : 0}" aria-valuetext="${esc(ctxLabel(ctx))}${past ? `, past the ${hc.threshold}% hand-off line` : ''}"><div class="f" style="width: ${ctx ? ctx.pct.toFixed(1) : 0}%; background: ${past ? 'var(--work)' : 'var(--tx)'}"></div>${hc.enabled ? `<div class="m" style="left: ${hc.threshold}%" title="Hand-off line at ${hc.threshold}%"></div>` : ''}</div>
<span class="num" style="font-size: 12px">${esc(ctxLabel(ctx))}</span>`}
${s && (s.memKb != null || s.live) ? `<span class="strip-sep" aria-hidden="true"></span><span class="t2" style="font-size: 12px">Memory</span><span class="num ${s.memKb != null ? '' : 't3'}" style="font-size: 12px" title="${esc(s.memKb != null ? 'Resident memory of its claude process, read every minute' : 'No claude process is mapped to this session')}">${s.memKb != null ? esc(fmtMem(s.memKb)) : 'not mapped'}</span>` : ''}
${handoffButton(s)}
${openButton(p, s)}`);

  // Hand-off card: the four clean-point checks while queued (the design's
  // "checks" card), then what happened.
  setHtml('d-handoff', handoffCard(p, s));

  // Head: status line, title, meta
  const since = parseT(state === 'idle' ? p.since : (s && s.since) || p.since);
  let statusLine;
  // A program's Done or Failed (SESS-056): when it ended, in its colour.
  const pend = progEnd(s);
  if (pend) statusLine = `${pend.word}${parseT(s.since) ? ' at ' + longSince(parseT(s.since)) : ''}`;
  else if (state === 'you') statusLine = since ? 'Needs you since ' + longSince(since) : 'Needs you';
  else if (state === 'work') statusLine = 'Working now';
  else if (state === 'wait') statusLine = 'Waiting on someone else' + (since ? ' since ' + longSince(since) : '');
  else if (p.brief && p.brief.parked) statusLine = 'Parked' + (p.brief.parked.since ? ' ' + p.brief.parked.since : '');
  else statusLine = 'Idle' + (since ? ', last touched ' + rel(since) + ' ago' : '');
  // The reason line names where the state came from: Ravenry's hook
  // events first, the screen when a session has none (docs/STATE-RULES.md).
  const SOURCE = { events: 'From hook events', stream: 'From its stream', screen: 'Read from the screen', program: 'From the program', shell: 'From the shell' };
  const gateHere = !!(p.planGate && p.plan && (!s || s.surfaceId === p.primary));
  const why = gateHere ? p.planGate.fileOnly === 'removed' ? 'From the plan: a gate you set was taken out of the file, not by you' : `From the plan: step ${p.planGate.n} is ${p.planGate.fileOnly ? 'a gate marked passed in the file, not by you' : p.planGate.unforeseen ? 'not in the plan, so it stopped to ask' : `a gate, "${p.planGate.text.charAt(0).toLowerCase() + p.planGate.text.slice(1)}"`}`
    : s ? `${SOURCE[s.source] || SOURCE.screen}: ${s.reasons.join('; ')}` : `No ${projWho(p)} session in this project`;
  const meta = [];
  if (p.machine) meta.push(`<span class="on-m">On ${esc(p.machine)}</span>`);
  // On the Mac the folder opens in Finder; a phone keeps it plain text.
  meta.push(ui.local === true && p.folder ? `<button class="linkish fold-open" data-act="open-folder" data-pid="${escRaw(p.id)}" title="Open in Finder">${esc(p.folderShort || p.folder)}</button>` : `<span>${esc(p.folderShort || 'No folder')}</span>`);
  // Not in a project: its cmux workspace instead of a brief's kind and stage.
  if (p.unowned) meta.push(`<span>cmux workspace ${esc(p.workspaceTitle || p.name)}</span>`);
  else if (p.brief) {
    if (p.brief.kind) meta.push(`<span>${esc(p.brief.kind)}</span>`);
    meta.push(`<span>${esc(p.brief.stage ? p.brief.stage + ' stage' : 'No stage')}</span>`);
  } else meta.push('<span>No brief yet</span>');
  // A session's id and how the board found it are never shown to the person.
  // A program in its pane (SESS-056) is no assistant's session: nothing to say either.
  if (s && (s.sessionId || s.program)) { /* nothing to say */ }
  // Codex reports a session id with its first prompt (docs/ASSISTANTS.md).
  else if (p.unowned && s && asKind(s.assistant) === 'codex' && s.live) meta.push('<span>Session not started yet: Codex reports it with its first prompt</span>');
  else meta.push('<span>No session</span>');
  // "New sessions:" and its Claude / Codex switch, last on the line.
  if (!p.unowned) meta.push(pasHtml(p));
  setHtml('d-head', `<div style="display: flex; align-items: center; gap: 7px; font-size: 12.5px; font-weight: 600; color: ${(pend || t).c}" title="${esc(why)}">${stateIcon(pend || t, state === 'you' && !pend ? 'pulse' : '')}${esc(statusLine)}<span class="sr-only">. </span></div>
<div class="t3" id="d-why" style="font-size: 12px; line-height: 1.4; overflow-wrap: anywhere">${esc(why)}</div>
${psHeadTitle(p, `<h1 style="margin: 0; font-size: 28px; font-weight: 700; letter-spacing: -0.02em">${esc(p.name)}</h1>`)}`);
  setHtml('d-meta', meta.join(''));
  fitPas();

  // Shared folder card, or for a session that is not in a project the "Not
  // in a project" card (docs/design/CodexStage2.dc.html, section 1).
  if (p.unowned) setHtml('d-shared', unCardHtml(p));
  else setHtml('d-shared', p.shared.length ? `<div class="card" style="padding: 11px 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px">
<span style="width: 8px; height: 8px; border-radius: 50%; background: var(--bad)" aria-hidden="true"></span>
<span style="flex: 1 1 0; min-width: 0">Shares its folder with <b>${esc(joinNames(p.shared))}</b>. Two agents in one folder can overwrite each other's work.</span></div>` : '');

  // Ask card top
  const ask = $('#d-ask');
  ask.style.background = state === 'you' ? 'var(--you-t)' : 'var(--card)';
  ask.classList.toggle('pl-gate', gateHere);
  const sent = ui.sent[p.id];
  const showSent = sent && Date.now() - sent.at < 120000;
  const cardTitle = pend ? pend.word : state === 'idle' && p.brief && p.brief.parked ? 'Parked' : (state === 'you' && s && s.state === 'handback' ? 'Handed back to you' : t.card);
  const live = p.sessions.some((x) => x.live);
  let headline = w.headline || (state === 'idle' ? (p.brief && p.brief.goal ? p.brief.goal : live ? 'At the prompt, nothing pending.' : `No ${projWho(p)} session running.`) : '');
  // While it works, the label carries the working dot, breathing
  // (docs/design/LiveCode.dc.html, S2).
  const doing = state === 'work' && cardTitle === t.card;
  let top = `<h2 style="margin: 0; font-size: 12.5px; font-weight: 600; color: ${(pend || t).c}${doing ? '; display: flex; align-items: center; gap: 7px' : ''}">${doing ? stateIcon(t, 'doing') : ''}${esc(cardTitle)}</h2>
<div style="font-size: 16px; line-height: 1.45; font-weight: 500; overflow-wrap: anywhere">${esc(headline)}</div>`;
  if (w.dialog && w.dialog.length) top += `<div class="t2 scr-lines">${w.dialog.slice(0, 8).map((l) => `<div${SCREEN_RULE.test(l) ? ' class="scr-rule"' : ''}>${esc(l)}</div>`).join('')}</div>`;
  if (w.draft) top += `<div class="t2" style="font-size: 12.5px; line-height: 1.5; overflow-wrap: anywhere">Typed in its prompt, not sent: "${esc(w.draft.length > 160 ? w.draft.slice(0, 157) + '...' : w.draft)}"</div>`;
  top += followLine(p);
  if (showSent) top += `<div style="font-size: 13px; color: var(--ok); font-weight: 600">Sent "${esc(sent.label)}". ${sent.delivered === 'now' ? "It's back to work." : 'Delivered after its current step.'}</div>`;
  if (state === 'you' && !showSent && w.quick && w.quick.length && s && s.live && !s.draft) {
    top += `<div class="q-opts" style="display: flex; flex-wrap: wrap; gap: 8px">${w.quick.map((o, k) => `<button class="btn ${k === 0 ? 'pri' : ''}" data-act="quick" data-k="${k}">${esc(o.label)}</button>`).join('')}</div>`;
  }
  if (p.brief && p.brief.parked && state === 'idle') {
    const pk = p.brief.parked;
    top += `<div class="t2" style="line-height: 1.5">Parked${pk.since ? ' ' + esc(pk.since) : ''}.${pk.why ? ' Why: ' + esc(pk.why) + '.' : ''}${pk.back ? ' Comes back when: ' + esc(pk.back) + '.' : ''}</div>`;
  }
  if (state === 'idle' && !p.unowned) {
    top += `<div style="display: flex; gap: 8px; flex-wrap: wrap"><button class="btn" data-act="revive" data-pid="${escRaw(p.id)}" ${!p.folder && boardTerm() !== 'cmux' ? `disabled title="${escRaw(p.name)} has no folder, so there is nowhere to start its session"` : p.brief ? `title="Opens a new tab running ${projWho(p)}, which reads the brief (Hand-off section first)"` : 'disabled title="Write the brief first, so the new session has something to read"'}>Revive from the brief</button>${p.brief ? '' : `<button class="btn" data-act="write-brief" data-pid="${escRaw(p.id)}" ${p.folder ? '' : 'disabled title="No folder on disk"'}>Write the brief</button>`}</div>`;
  }
  // A plan waiting at a gate: the answer card becomes the gate card.
  if (gateHere) top = gateTopHtml(p);
  // A checkpoint: the answer card is the checkpoint's (cpTopHtml).
  const cp = gateHere ? null : cpOf(p, s);
  if (cp) { top = cpTopHtml(p, cp); ask.style.background = 'var(--you-t)'; }
  setHtml('d-ask-top', top);

  // Composer state
  const ta = $('#compose');
  // An ask that takes words: the box answers it.
  const cpText = !!(cp && cp.kind === 'ask' && cp.free_text);
  // A program's pane takes typing whatever it shows (SESS-056).
  const prog = !cpText && !gateHere && s && s.program ? s.program : null;
  const canSend = cpText || !!prog || !!(s && s.live && !s.dialog && !s.draft);
  let label = 'Message';
  const tn = termOf(s);
  if (s && s.terminal === false) label = (s.cannotType || `This session runs outside ${boardTerm()}, so the board cannot type into it`).replace(/\.$/, '');
  else if (!s && boardTerm() !== 'cmux') label = `No ${projWho(p)} session is running here. Revive it from the brief to start one`;
  else if (!s || !s.live) label = `No ${projWho(p)} session is running here. Open it in ${tn} to start one`;
  else if (s.dialog && !(w.quick && w.quick.some((o) => o.choice != null))) label = `A prompt is open in its tab (a permission or a question). Answer it in ${tn}`;
  else if (s.dialog) label = `A choice is open on screen. Pick an option above or answer in ${tn}`;
  else if (s.draft) label = `Its prompt already holds a half-typed reply. Finish or clear it in ${tn} first, so the two are not mixed`;
  else if (gateHere) label = `${S(p.planGate.choices && p.planGate.choices.length ? 'pdesk.sayInWords' : 'pdesk.typeAnswer')}. The plan carries on from your answer`;
  else if (state === 'you') label = 'Write an answer';
  else if (s.working) label = 'Message, delivered after its current step';
  if (cpText) label = S((cp.options || []).length ? 'pdesk.sayInWords' : 'pdesk.typeAnswer');
  if (prog) label = prog.state === 'blocked' ? 'Type your answer. It goes into the pane, as if typed there' : prog.state === 'working' ? 'Type into the pane. It goes in as if typed there' : 'Type a command. It goes into its shell';
  let ph = canSend && !gateHere && !prog ? label + '. Paste a path, or drop or paste a file.' : label + '.';
  // Why Send is off, shown under the box once something is typed (the
  // placeholder says it while the box is empty).
  let offWhy = null;
  if (!canSend && !gateHere && s && s.terminal !== false && s.live) {
    if (s.dialog && !(w.quick && w.quick.some((o) => o.choice != null))) offWhy = `Send is off: a permission or a question is open in its tab. Answer it in ${tn}.`;
    else if (s.dialog) offWhy = `Send is off: a choice is open. Pick an option above or answer in ${tn}.`;
    else if (s.draft) offWhy = `Send is off: its prompt holds a half-typed reply. Finish or clear it in ${tn} first.`;
  } else if (!canSend && !gateHere) offWhy = ph;
  // The New session switch (docs/design/NewSession.dc.html, D): on, the
  // same box starts a new session in the project's folder.
  const ns = ui.ns;
  const canStart = !!p.folder || boardTerm() === 'cmux';
  if (ns) { label = 'First message of the new session, optional'; ph = label; }
  if (ta.placeholder !== ph) { ta.placeholder = ph; ta.setAttribute('aria-label', label); }
  ta.disabled = ns ? !canStart : !canSend && !p.brief && !gateHere;
  $('#send').disabled = ns ? !canStart : !canSend && !gateHere;
  ui.sendWhy = ns ? (canStart ? null : `${p.name} has no folder, so there is nowhere to start a session.`) : offWhy;
  renderSendWhy();
  ui.cpText = cpText ? cp.id : null;
  const sendWord = ns ? 'Start session' : 'Send';
  if ($('#send').textContent !== sendWord) $('#send').textContent = sendWord;
  $('#composer').classList.toggle('ns-mode', ns);
  // In a project that continues on another assistant than Claude Code, the switch's line says so.
  const hint = $('#ns-hint');
  const nsOther = ns && canStart && !!p.assistant && asKind(p.assistant) !== 'claude';
  const hintHtml = nsOther ? `Opens a new ${esc(boardTerm())} tab${p.folderShort ? ` in ${esc(p.folderShort)}` : ''} running <span class="as-tag" title="${esc(asName(p.assistant))} session">${esc(asWord(p.assistant))}</span>, this project's assistant.` : '';
  if (hint.hidden !== !nsOther) hint.hidden = !nsOther;
  if (hint.innerHTML !== hintHtml) hint.innerHTML = hintHtml;
  const tg = $('#ns');
  tg.classList.toggle('on', ns);
  tg.setAttribute('aria-checked', ns ? 'true' : 'false');
  tg.title = canStart ? `Send this as the first message of a new session in ${p.name}` : `${p.name} has no folder, so there is nowhere to start a session`;
  // Add as note and the New session switch need a project.
  $('#note').hidden = !!p.unowned;
  tg.hidden = !!p.unowned;
  // No brief yet: the hub starts one for the note (create.ensureBrief), so the button works in any project of this Mac.
  $('#note').disabled = !briefable(p);
  $('#note').title = p.brief ? 'Adds the text to the Notes in ' + p.brief.path : briefable(p) ? 'Starts the project\'s brief and adds the text to its Notes' : `${p.name} is on ${p.machine}: notes go in its brief there`;
  renderChips(p.id);

  // Sessions (only when there is more than one)
  // Newest started first, handed-off sessions below every open one.
  const startMs = (x) => (x.startedAt ? Date.parse(x.startedAt) : 0);
  const many = p.sessions.filter((x) => x.live || x.state !== 'none')
    .sort((a, b) => (a.handed - b.handed) || (startMs(b) - startMs(a)));
  // A session started from the New session switch reads "Starting" (a
  // dashed blue ring) until its first hook event; a row of its own until
  // its tab shows on the board. A minute at most, for boards with no hooks.
  const go = ui.starting[p.id];
  const fresh = go && p.sessions.find((x) => (go.surfaceId ? x.surfaceId === go.surfaceId : !go.before.includes(x.surfaceId)));
  if (go && ((fresh && fresh.source === 'events') || Date.now() - go.at > 60000)) delete ui.starting[p.id];
  const startingId = ui.starting[p.id] && fresh ? fresh.surfaceId : null;
  const pending = ui.starting[p.id] && !(fresh && many.includes(fresh));
  if (many.length + (pending ? 1 : 0) > 1) {
    const memSum = many.reduce((n, x) => n + (x.memKb || 0), 0);
    const startRow = (on) => `${stateIcon(ST_STARTING)}
<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: ${on ? 600 : 400}">${esc(go.topic)}</span>
<span style="font-size: 11.5px; font-weight: 600; color: var(--work)">Starting</span>
<span class="num t3" style="font-size: 11.5px; flex: 0 0 auto"></span>
<span class="num" style="font-size: 11.5px; flex: 0 0 52px; text-align: right"></span>`;
    setHtml('d-sessions', `<div class="card" style="overflow: hidden"><h2 class="card-h"><span style="flex: 1">Sessions</span><span class="t2" style="font-weight: 500; font-size: 12px">${many.length + (pending ? 1 : 0)} in ${p.workspaces.length > 1 ? p.workspaces.length + ' workspaces' : 'this workspace'}${memSum ? ', ' + esc(fmtMem(memSum)) : ''}</span></h2>
${many.map((x) => {
  const xs = progEnd(x) || (x.away && x.away.how ? AWAY_ST[x.away.how] : ST[SESSION_STATE[x.state] || 'idle']);
  const on = s && x.surfaceId === s.surfaceId;
  if (x.surfaceId === startingId) return `<button class="sess card-r ${on ? 'sel' : ''}" data-act="session" data-surface="${escRaw(x.surfaceId)}" ${on ? 'aria-current="true"' : ''} aria-label="${esc(`${go.topic}, Starting`)}">${startRow(on)}</button>`;
  return `<button class="sess card-r ${on ? 'sel' : ''}" data-act="session" data-surface="${escRaw(x.surfaceId)}" ${on ? 'aria-current="true"' : ''} aria-label="${esc(`${x.topic}, ${sessWord(x)}${x.program ? '' : `, context ${ctxLabel(x.ctx)}`}${x.memKb != null ? ', memory ' + fmtMem(x.memKb) : ''}`)}">
${stateIcon(xs)}
<span class="ss-t"><span class="ss-n" style="font-weight: ${on ? 600 : 400}">${esc(x.topic)}</span>${asTag(x.assistant, '', x)}</span>
<span style="font-size: 11.5px; font-weight: 600; color: ${xs.c}">${esc(sessWord(x))}</span>
<span class="num t3" style="font-size: 11.5px; flex: 0 0 auto">${esc(x.ctx ? ctxLabel(x.ctx).split(' ')[0] : '')}</span>
<span class="num" style="font-size: 11.5px; flex: 0 0 52px; text-align: right">${x.memKb != null ? esc(fmtMem(x.memKb)) : ''}</span></button>`;
}).join('')}${pending ? `<div class="sess card-r ns-starting" role="status" aria-label="${esc(`${go.topic}, Starting`)}">${startRow(false)}</div>` : ''}</div>`);
  } else setHtml('d-sessions', '');

  // The Plan card (docs/design/Plans.dc.html, A), then the other objectives.
  // A session not in a project has no brief, plan or notes.
  for (const id of ['d-timeline', 'd-notes']) { const el = document.getElementById(id); if (el) el.hidden = !!p.unowned; }
  setHtml('d-plan', p.unowned ? '' : planCardHtml(p));
  let objs = '';
  const allObjs = objectivesOf(p).filter((o) => !(p.plan && o.plan && o.title === p.plan.title));
  if (allObjs.length) {
    for (const o of allObjs) {
      if (o.tasks.length) {
        const n = o.tasks.length;
        const done = o.tasks.filter((x) => x.state === 'done').length;
        objs += `<div class="card" style="overflow: hidden"><h2 class="card-h"><span style="flex: 1">${esc(o.title)}</span><span class="num t2" style="font-weight: 500">${done} of ${n}</span></h2>
<div style="padding: 0 16px 12px"><div class="bar"><div class="f" style="width: ${Math.round(done / n * 100)}%; background: var(--tx)"></div></div></div>
${o.tasks.map((x) => { const c = taskDot(x.state); return `<div class="card-r" style="color: ${c.tc}"><span class="dot" style="${c.dotStyle}"><svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="${c.check}" stroke="#FFFFFF" stroke-width="2" fill="none"></path></svg></span><span style="flex: 1; font-weight: ${c.fw}">${esc(x.text)}<span class="sr-only">, ${esc(x.state === 'done' ? 'done' : x.state === 'now' ? 'in progress' : x.state === 'you' ? 'waiting on you' : x.state === 'wait' ? 'waiting on someone else' : 'to do')}</span></span>${c.tag ? `<span style="font-size: 11.5px; font-weight: 600; color: ${c.tagC}" aria-hidden="true">${c.tag}</span>` : ''}</div>`; }).join('')}</div>`;
      } else if (o.progress) {
        const pct = o.progress.total ? Math.round(o.progress.done / o.progress.total * 100) : 0;
        objs += `<div class="card" style="overflow: hidden"><h2 class="card-h"><span style="flex: 1">${esc(o.title)}</span><span class="num t2" style="font-weight: 500">${o.progress.done} of ${o.progress.total}</span></h2>
<div style="padding: 0 16px 12px"><div class="bar"><div class="f" style="width: ${pct}%; background: var(--tx)"></div></div></div>
${o.source || o.updatedAt ? `<div class="card-r t2" style="font-size: 12px">${esc([o.source, o.updatedAt ? 'updated ' + ago(o.updatedAt) : ''].filter(Boolean).join(', '))}</div>` : ''}</div>`;
      }
    }
    if (p.brief && p.brief.next) objs += `<div class="card" style="overflow: hidden"><h2 class="card-h">Next step</h2><div class="card-r" style="line-height: 1.45">${esc(p.brief.next)}</div></div>`;
  } else if (p.plan) {
    // Only the running plan: the Plan card above says it all.
    if (p.brief && p.brief.next) objs = `<div class="card" style="overflow: hidden"><h2 class="card-h">Next step</h2><div class="card-r" style="line-height: 1.45">${esc(p.brief.next)}</div></div>`;
  } else {
    const msg = p.brief ? 'The brief has no plan yet' : 'Write the brief to start tracking';
    objs = `<div class="card" style="overflow: hidden"><h2 class="card-h"><span style="flex: 1">${p.brief && p.brief.goal ? esc(p.brief.goal) : 'No objective yet'}</span></h2>
<div style="padding: 0 16px 12px"><div class="bar"><div class="f" style="width: 0%; background: var(--tx)"></div></div></div>
<div class="card-r t2" style="font-size: 12px"><span style="flex: 1">${esc(msg)}</span>${!p.brief && p.folder && state !== 'idle' ? `<button class="btn sm" data-act="write-brief" data-pid="${escRaw(p.id)}">Write the brief</button>` : ''}</div></div>`;
  }
  setHtml('d-objs', p.unowned ? '' : objs);

  // Hand-backs
  const tl = s && !(s.surfaceId === p.primary) ? [] : p.timeline.slice();
  const hr = p.handoffRecent;
  if (hr && (!s || s.surfaceId === p.primary || s.sessionId === hr.sessionId)) tl.unshift({ at: hr.resumedAt, text: `Clean point after the task. Hand-off written to ${hr.fileName}, and a fresh session read it and carried on.${hr.oldEndedAt ? ' The old session was closed.' : ''}` });
  // A brief's hand-off: the hub's line, two lines at most (hub/server/handoffline.mjs); a press shows the
  // entry whole (the board has no brief page), "›" turning down, and again its line.
  const hoRow = (x) => {
    const plainRow = (text) => `<div class="card-r" style="align-items: flex-start"><span class="num t3" style="flex: 0 0 64px; font-size: 12px">${esc(whenLabel(x))}</span><span style="line-height: 1.45; min-width: 0; overflow-wrap: anywhere">${esc(text)}</span></div>`;
    if (x.from !== 'brief' || !x.full || x.full === x.text) return plainRow(x.text);
    const k = `${p.id} ${x.when || ''}`;
    const open = ui.hoWhole === k;
    return `<div class="card-r ho-r${open ? ' open' : ''}" role="button" tabindex="0" data-act="ho-whole" data-k="${escRaw(k)}" aria-expanded="${open}" title="${open ? 'Show its first line' : 'Show the whole hand-off'}" style="align-items: flex-start"><span class="num t3" style="flex: 0 0 64px; font-size: 12px">${esc(whenLabel(x))}</span><span class="ho-line" style="line-height: 1.45; min-width: 0; flex: 1; overflow-wrap: anywhere">${esc(open ? x.full : x.text)}</span><span class="t3 ho-chev" aria-hidden="true">\u203a</span></div>`;
  };
  setHtml('d-timeline', `<h2 class="card-h">Hand-backs</h2>${tl.length ? tl.map(hoRow).join('') : `<div class="card-r t2">${s && s.surfaceId !== p.primary ? 'Shown for the main session of this project.' : 'Nothing handed back yet.'}</div>`}`);
  cutAtWords(document.getElementById('d-timeline'));

  // Pictures (only if any). The session's picture opens the gallery
  // (docs/design/Gallery.dc.html, B).
  const pics = p.brief ? p.brief.pictures : [];
  setHtml('d-pics', pics.length ? `<div class="card" style="overflow: hidden; display: flex; flex-direction: column; gap: 2px">${pics.map((x) => x.auto ? cardPicture(p, x, { esc, escRaw }) : `<img class="pic" src="${escRaw(x.url)}" alt="${esc(x.alt)}">`).join('')}</div>` : '');
  if (gallery) gallery.sync();

  // Notes
  const notes = p.brief ? p.brief.notes.slice().sort((a, b) => a.fixed - b.fixed) : [];
  const open = notes.filter((n) => !n.fixed).length;
  setHtml('d-notes', `<h2 class="card-h"><span style="flex: 1">Notes</span><span class="t2" style="font-weight: 500; font-size: 12px">${notes.length ? `${open} open, ${notes.length - open} fixed` : ''}</span></h2>
${notes.map((n) => `<div class="card-r" style="align-items: flex-start"><span class="dot" style="${n.fixed ? 'background:var(--ok)' : 'border:2px solid var(--you)'}; margin-top: 1px"><svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="${n.fixed ? CHECK : ''}" stroke="#FFFFFF" stroke-width="2" fill="none"></path></svg></span><span style="flex: 1; line-height: 1.4; min-width: 0; overflow-wrap: anywhere">"${esc(n.text)}"</span><span style="font-size: 11.5px; font-weight: 600; color: ${n.fixed ? 'var(--ok)' : 'var(--you)'}">${n.fixed ? 'Fixed' : 'Open'}</span></div>`).join('')}
${notes.length ? '' : `<div class="card-r t2">${p.brief ? 'None. "Add as note" tracks one until it\'s fixed.' : 'None. Notes live in the brief, and this project has none yet.'}</div>`}`);

  renderLive(p, s, state);
  psRenderPage(p, s, state);
}

// ------------------------------------------------------------ not in a project
// docs/design/CodexStage2.dc.html, section 1: a session in a cmux workspace no
// project lists has no brief, plan or notes, so its sheet carries this card:
// Add to a project (a menu of the projects; the workspace joins the one
// picked, POST /api/project/add-workspace) or New project from this folder
// (the New project form, its name, the folder and the session's assistant
// filled in, and the workspace joining the new project).

function unCardHtml(p) {
  const open = ui.unPick === p.id;
  const list = (ui.snap.projects || []).filter((x) => !x.unowned && !x.loose).sort((a, b) => a.name.localeCompare(b.name));
  const pop = open ? `<div class="un-pop" role="menu" aria-label="Add to a project"><div class="un-ph">Add ${esc(p.name)} to</div>${list.length ? list.map((x) => `<button role="menuitem" data-un-add="${escRaw(x.id)}"><span class="un-dot" style="background: ${(ST[x.state] || ST.idle).c}"></span><span class="ell">${esc(x.name)}</span></button>`).join('') : '<div class="un-pf" style="border-top: 0; margin-top: 0">No project yet. Make one from this folder.</div>'}<div class="un-pf">The workspace joins that project: its sessions show there from now on. The folder stays where it is.</div></div>` : '';
  return `<div class="card un-card"><div class="un-t"><b>Not in a project</b><span class="t2">No project lists this cmux workspace, so it has no brief, plan or notes. Its session answers here like any other.</span></div>
<div class="un-b"><button class="btn sm pri" data-un="pick" aria-haspopup="menu" aria-expanded="${open ? 'true' : 'false'}">Add to a project</button><button class="btn sm" data-un="new" ${p.folder ? '' : 'disabled title="This workspace has no folder of its own, so a project cannot start there"'}>New project from this folder</button></div>${pop}</div>`;
}

async function unAdd(fromId, projectId) {
  const say = toaster();
  const p = project(fromId);
  ui.unPick = null;
  try {
    const r = await post('/api/project/add-workspace', { from: fromId, projectId });
    say(`${p ? p.name : 'The session'} joined ${r.project}. Its sessions show there from now on.`);
    if (deskNav()) openProjectPage(r.projectId);
    else {
      ui.sel = r.projectId;
      notePick(r.projectId);
      history.replaceState(null, '', '#' + encodeURIComponent(r.projectId));
    }
  } catch (e) { say.error(e.message, 4500); }
  render();
}

function unNewProject(p) {
  ui.unPick = null;
  const s = mainSession(p);
  // "kite-tracker" -> "Kite Tracker".
  const name = p.name.replace(/[-_.]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase());
  openModal({ mode: 'new', prefill: { name }, from: { id: p.id, name: p.name, folder: p.folder, folderShort: p.folderShort, workspaceId: (p.workspaces[0] || {}).id, assistant: s ? asKind(s.assistant) : null } });
}

document.addEventListener('click', (e) => {
  const u = e.target.closest('[data-un], [data-un-add]');
  if (u && u.dataset.unAdd) { unAdd(ui.sel, u.dataset.unAdd); return; }
  if (u && u.dataset.un === 'pick') { ui.unPick = ui.unPick === ui.sel ? null : ui.sel; render(); const first = $('.un-pop button'); if (first && ui.unPick) first.focus(); return; }
  if (u && u.dataset.un === 'new') { const p = project(ui.sel); if (p) unNewProject(p); return; }
  if (ui.unPick && !e.target.closest('.un-pop')) { ui.unPick = null; render(); }
});
// A hand-off row of Hand-backs from the keyboard, as a button.
document.addEventListener('keydown', (e) => { const r = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('.ho-r'); if (r) { e.preventDefault(); r.click(); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.unPick) { ui.unPick = null; render(); const b = $('[data-un="pick"]'); if (b) b.focus(); } });

// ------------------------------------------------------------ live screen
// docs/design/LiveScreen.dc.html, variant B, with a shorter default height
// than the design's, as asked when B was picked. The
// server trims the screen (server/screen.mjs, trimScreen) and sends it only
// for the session shown here (GET /api/live); the snapshot carries just the
// time of each read. On a desktop the card leads the right column, pinned
// while the left column scrolls; on a phone it sits under the title. Full
// screen holds the terminal at a reading width with the composer under it.

const LV_ICON = {
  expand: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5L9 7M6.5 13.5h-4v-4M2.5 13.5L7 9"></path></svg>',
  shrink: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" style="vertical-align: -1px; margin-right: 5px"><path d="M13.5 6.5h-4v-4M9.5 6.5L14 2M2.5 9.5h4v4M6.5 9.5L2 14"></path></svg>',
  down: '<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 1.5v8M2.5 6.5L6 10l3.5-3.5"></path></svg>',
  back: '<svg width="10" height="16" viewBox="0 0 10 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 2L2 8l6 6"></path></svg>',
};
const LV_PHONE = window.matchMedia('(max-width: 700px)');
const LV_BOX = /^\s*[│├┼┤└┘┌┐╭╮╰╯┃━┏┓┗┛║═╔╗╚╝┬┴]/;
const lv = {
  sid: null,       // surface read (null when there is no screen to read)
  key: null,       // what the card shows: a surface, a watch-only session, or none
  watch: false,    // a watch-only session: the board cannot read its screen
  term: 'cmux',    // the terminal it is in, by name
  at: null,        // server time of its last good read (ms)
  keys: [],        // html of each entry on screen
  base: [],        // each entry without its code spans (lvBase)
  counts: [],      // lines in each entry
  follow: true,    // stuck to the bottom
  fresh: 0,        // lines that arrived while scrolled up
  pending: false,
  full: false,
  empty: '',       // the message shown when there is no screen
  held: false,     // text is selected in the screen: new lines wait (lvHold)
  later: null,     // the entries that came while held, put on screen when it ends
};

// Mac time minus the board's time, from each snapshot, so a phone with a
// different clock still ages the read right.
function serverNow() { return Date.now() - (ui.skew || 0); }

function buildLive() {
  if (lv.full) closeFull({ back: false });
  lv.sid = null; lv.key = null; lv.watch = false; lv.at = null; lv.away = null; lv.ver = null; lv.keys = []; lv.base = []; lv.counts = []; lv.follow = true; lv.fresh = 0; lv.empty = ''; lv.later = null;
  const card = document.createElement('div');
  card.className = 'card lv-card';
  card.id = 'lv-card';
  card.innerHTML = `<div class="lv-h"><h2 class="card-h">Live screen</h2><span class="as-tag" id="lv-tag" hidden></span><span class="fresh" data-fresh="card"><i></i><span></span></span><span class="sp"></span><button class="icon-btn lv-exp" id="lv-exp" aria-label="Full screen" title="Full screen">${LV_ICON.expand}</button><button class="lv-tap" id="lv-tap">${LV_ICON.expand}Tap to expand</button></div>
<div class="ps-bandw" id="ps-band" hidden></div>
<div class="lv" id="lv">
<div class="lv-scroll" id="lv-scroll" tabindex="0" role="log" aria-label="Live screen: the terminal, trimmed"><div class="measure" id="lv-lines"></div></div>
<button class="lv-jump" id="lv-jump" hidden>${LV_ICON.down}<span></span></button>
<div class="lv-st" id="lv-st" hidden></div>
</div>`;
  placeLive(card);
  const sc = card.querySelector('#lv-scroll');
  sc.addEventListener('scroll', () => {
    const atEnd = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 24;
    if (atEnd) { lv.follow = true; lv.fresh = 0; } else lv.follow = false;
    renderJump();
  }, { passive: true });
  card.querySelector('#lv-jump').addEventListener('click', (e) => { e.stopPropagation(); toBottom(); });
  card.querySelector('#lv-exp').addEventListener('click', openFull);
  card.querySelector('#lv-tap').addEventListener('click', (e) => { e.stopPropagation(); openFull(); });
  // On a phone the whole card opens full screen; a drag still scrolls it.
  card.addEventListener('click', (e) => {
    if (!LV_PHONE.matches || lv.full || e.target.closest('a, button, .cd, .fp, .ps-band')) return;
    openFull();
  });
}

function placeLive(card = $('#lv-card')) {
  if (!card) return;
  const slot = $(LV_PHONE.matches ? '#lv-slot-phone' : '#lv-slot-desk');
  if (slot && card.parentElement !== slot) {
    slot.appendChild(card);
    if (lv.follow) toBottom();
  }
}
LV_PHONE.addEventListener('change', () => { placeLive(); if (lv.full) renderFullBar(); });

function toBottom() {
  const sc = $('#lv-scroll');
  if (!sc) return;
  sc.scrollTop = sc.scrollHeight;
  lv.follow = true;
  lv.fresh = 0;
  renderJump();
}

function renderJump() {
  const b = $('#lv-jump');
  if (!b) return;
  const show = !lv.follow && lv.fresh > 0;
  b.hidden = !show;
  if (!show) return;
  b.querySelector('span').textContent = `${lv.fresh} new line${lv.fresh === 1 ? '' : 's'}, jump to latest`;
  const st = $('#lv-st');
  b.style.bottom = (st && !st.hidden ? st.offsetHeight : 0) + 12 + 'px';
}

// Words for the freshness dot, in three lengths: the card, the phone card,
// and the phone's full-screen bar. A watch-only session is never read, so
// it promises no read: "Watch only" in every form.
function freshWords(form) {
  if (lv.watch) return { kind: 'watch', text: 'Watch only' };
  // Text selected in the screen holds it still (lvHold).
  if (lv.held && !lv.empty) return { kind: 'held', text: form === 'long' ? 'Held while text is selected' : 'Held' };
  if (lv.away) return { kind: 'stale', text: form === 'tiny' ? 'Reconnecting' : form === 'short' ? `Reconnecting to ${lv.away.machine}` : lv.away.words };
  if (lv.at == null) return { kind: 'stale', text: form === 'tiny' ? 'No read' : 'Not read yet' };
  const age = Math.max(0, serverNow() - lv.at) / 1000;
  const n = Math.max(1, Math.round(age));
  const span = n < 120 ? `${n} s` : `${Math.round(n / 60)} min`;
  if (age < 5) return { kind: 'live', text: form === 'tiny' ? 'Live' : form === 'short' ? `Live, ${span} ago` : `Live, read ${span} ago` };
  if (age <= 30) return { kind: 'slow', text: form === 'tiny' ? 'Slow' : form === 'short' ? `Slow, ${span}` : `Slow, last read ${span} ago` };
  return { kind: 'stale', text: form === 'tiny' ? 'Not updating' : form === 'short' ? `Not updating, ${span}` : `Not updating, last read ${span} ago` };
}

function renderFresh() {
  let kind = 'stale';
  for (const el of document.querySelectorAll('[data-fresh]')) {
    const form = el.dataset.fresh === 'bar' ? (LV_PHONE.matches ? 'tiny' : 'long') : (LV_PHONE.matches ? 'short' : 'long');
    const f = freshWords(form);
    kind = f.kind;
    el.className = 'fresh ' + f.kind;
    el.title = lv.watch ? lv.empty : f.kind === 'held' ? 'New lines wait while text is selected' : `The board reads ${asWord(lv.asst)}'s screen every 2 s`;
    const t = el.querySelector('span');
    if (t.textContent !== f.text) t.textContent = f.text;
    el.hidden = !!lv.empty && !lv.watch;
  }
  const box = $('#lv');
  if (box) box.classList.toggle('stale', kind === 'stale' && !lv.empty);
}
setInterval(() => { if ($('#lv')) renderFresh(); }, 1000);

// A line of terminal text: links made clickable, the rest verbatim.
// `links`: the pane's hyperlinks (OSC 8) on this line, [{ t, u }] (the
// server's `lk`, server/screenlinks.mjs): their text opens or copies their
// target. A web address is a link the phone's browser opens; a file (a
// path, a file:// URL, a file hyperlink) is a dotted path that a tap
// copies on a phone, ringing green as code does (docs/FEATURES.md
// TERM-021).
function lvText(s, links) {
  s = String(s);
  for (const k of links || []) {
    const at = k.t ? s.indexOf(k.t) : -1;
    if (at >= 0) return lvText(s.slice(0, at), links) + lvLink(k.t, k.u) + lvText(s.slice(at + k.t.length), links);
  }
  const parts = s.split(/(https?:\/\/[^\s<>"'`]+)/);
  return parts.map((x, k) => {
    if (k % 2 === 0) return lvPaths(x);
    const m = x.match(/^(.*?)([.,;:!?)\]]*)$/);
    return `<a class="lnk" href="${escRaw(m[1])}" target="_blank" rel="noopener noreferrer">${escRaw(m[1])}</a>${escRaw(m[2])}`;
  }).join('');
}
// A hyperlink's text: a web link, or a file's dotted path copying the file's path.
function lvLink(text, uri) {
  if (/^https?:/i.test(uri)) return `<a class="lnk" href="${escRaw(uri)}" target="_blank" rel="noopener noreferrer">${escRaw(text)}</a>`;
  return lvPath(text, lvFilePath(uri));
}
// The path a file:// URL names (its host dropped, its escapes read).
function lvFilePath(uri) {
  try { return decodeURIComponent(new URL(uri).pathname); } catch { return String(uri).replace(/^file:\/\/[^/]*/i, ''); }
}
const lvPath = (text, copy) => `<span class="fp" data-lv-chip="${escRaw(copy)}">${escRaw(text)}</span>`;
// A file path in the text: absolute (two parts at least, so a "/restart"
// is not one), from home or here, or relative with a file name that has an
// extension, a ":line" or ":line:col" after it; or a file:// URL.
const LV_ABS = /^(?:~\/|\.{1,2}\/|\/[\w.@%+=,-]+\/)(?:[\w.@%+=,-]+\/)*[\w.@%+=,-]*(?::\d+(?::\d+)?)?$/;
const LV_REL = /^(?:[\w.@%+=,-]+\/)+[\w@%+=,-][\w.@%+=,-]*\.[A-Za-z][A-Za-z0-9]{0,9}(?::\d+(?::\d+)?)?$/;
function lvPaths(x) {
  return x.split(/(\s+)/).map((w, k) => {
    if (k % 2 || !/[/~]/.test(w)) return escRaw(w);
    const m = w.match(/^([(\[{"'`]*)(.*?)([.,;:!?)\]}"'`]*)$/);
    const core = m[2];
    if (/^file:\/\//i.test(core)) return escRaw(m[1]) + lvPath(core, lvFilePath(core)) + escRaw(m[3]);
    if (!/[\w]/.test(core) || !(LV_ABS.test(core) || LV_REL.test(core))) return escRaw(w);
    return escRaw(m[1]) + lvPath(core, core) + escRaw(m[3]);
  }).join('');
}
// Code spans (docs/design/LiveCode.dc.html, C): the server marks, in each
// Claude entry, the text its own message had in backticks (server/
// codespans.mjs), as `cs`: [{ t, cmd?, b?, whole?, r: [[line, start, end], ...] }].
// Two kinds, and only the first carries a Copy button:
// - A code block (`b`: a fenced block, or a "! " command alone on its line)
//   is one block of its own, however the terminal wrapped it, copying its
//   whole text: on a desktop with a Copy icon inside the block ("Copy" on
//   hover); on a phone with no button, a tap on the block copies it.
// - Inline code in a sentence is a chip in the text, at the text's line
//   height, with no button in the line (a Copy floats over it on hover, a
//   tap copies it on a phone; see lvChip).
// On a phone nothing on the Live screen is a Copy button: a tap on the
// highlighted code copies, and it rings green with a check for 1.5 s.
// Terminal text is always text: every piece goes through escRaw.
const LV_COPY = '<svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="4.5" y="4.5" width="7.5" height="7.5" rx="1.6"/><path d="M9.5 2.6V2.5A1 1 0 0 0 8.5 1.5H3A1.5 1.5 0 0 0 1.5 3v5.5a1 1 0 0 0 1 1h.1"/></svg>';
const LV_CHECK = '<svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7"/></svg>';
const lvCopyIn = (done) => (done ? `${LV_CHECK}<span>Copied</span>` : `${LV_COPY}<span class="w">Copy</span>`);
// Every other chip copies too: on a desktop a Copy button floats past its
// end while the pointer is on any piece of the span (nothing at rest, so
// prose stays clean, and nothing moves); on a phone a tap on the chip copies
// and rings it green with a check. data-lv-chip carries the whole span's
// text, data-lv-i its place in the entry, so a wrapped span's pieces hover
// and copy as one.
function lvChip(text, span, last, i) {
  const t = escRaw(span.t);
  return `<span class="cd pl${last ? ' lst' : ''}" data-lv-chip="${t}" data-lv-i="${i}">${escRaw(text)}${last ? `<span class="cpa"><button class="cph" data-lv-copy="${t}" aria-label="Copy ${t}" title="Copy">${lvCopyIn(false)}</button></span>` : ''}</span>`;
}
// A code block: its text as one block (pre-wrap, so the screen width wraps
// it, never a split into chips), indented as on screen, the desktop's Copy
// icon at its end.
function lvBlock(shown, span, i, indent) {
  const t = escRaw(span.t);
  return `<div class="cbw"${indent ? ` style="margin-left: ${indent}ch"` : ''}><div class="cd cb" data-lv-chip="${t}" data-lv-i="${i}"><span class="cbt">${escRaw(shown)}</span><button class="cp" data-lv-copy="${t}" aria-label="Copy ${t}" title="Copy">${lvCopyIn(false)}</button></div></div>`;
}
// One line of text from `from` on, with its marks ([start, end, span, last]).
function lvMarked(x, from, marks, links) {
  if (!marks || !marks.length) return lvText(x.slice(from), links);
  let out = '';
  let at = from;
  for (const [a0, b, span, last, i] of marks) {
    const a = Math.max(a0, at);
    if (b <= a) continue;
    out += lvText(x.slice(at, a), links) + lvChip(x.slice(a, b), span, last, i);
    at = b;
  }
  return out + lvText(x.slice(at), links);
}
// Logical lines with a hanging indent for list items; tables and frames
// stay as drawn, in a box that scrolls sideways.
function lvLines(l, cs, lk) {
  const linksOn = new Map(); // line -> its hyperlinks (OSC 8)
  for (const k of lk || []) { if (!linksOn.has(k.i)) linksOn.set(k.i, []); linksOn.get(k.i).push(k); }
  const byLine = new Map();
  const blocks = new Map(); // first line -> { span, i, hi }
  for (const [i, span] of (cs || []).entries()) {
    if (span.b) {
      const ls = span.r.map(([li]) => li);
      blocks.set(Math.min(...ls), { span, i, hi: Math.max(...ls) });
      continue;
    }
    span.r.forEach(([li, a, b], k) => {
      if (!byLine.has(li)) byLine.set(li, []);
      byLine.get(li).push([a, b, span, k === span.r.length - 1, i]);
    });
  }
  for (const m of byLine.values()) m.sort((x, y) => x[0] - y[0]);
  const out = [];
  let pre = [];
  const flush = () => { if (pre.length) { out.push(`<div class="pre">${pre.map(escRaw).join('\n')}</div>`); pre = []; } };
  const ind = (x) => x.match(/^ */)[0].length;
  for (let li = 0; li < l.length; li++) {
    const x = l[li];
    const blk = blocks.get(li);
    if (blk) {
      // The block's screen lines (the code, as the terminal drew it) give
      // way to its own text when all of it is on screen.
      flush();
      const rows = l.slice(li, blk.hi + 1);
      const indent = Math.min(...rows.filter((r) => r.trim()).map(ind));
      out.push(lvBlock(blk.span.whole ? blk.span.t : rows.map((r) => r.slice(Math.min(indent, ind(r)))).join('\n'), blk.span, blk.i, indent));
      li = blk.hi;
      continue;
    }
    if (SCREEN_RULE.test(x)) { flush(); out.push(`<div class="scr-rule">${escRaw(x)}</div>`); continue; }
    if (LV_BOX.test(x)) { pre.push(x); continue; }
    flush();
    if (!x) { out.push('<div class="ln"></div>'); continue; }
    const m = x.match(/^( *)((?:[-*•]|\d{1,3}[.)])\s+)?/);
    const pad = m[1].length + (m[2] ? m[2].length : 0);
    const hang = m[2] ? m[2].length : 0;
    const marks = byLine.get(li);
    // A "! " command alone on its line is a line to run: a code block too.
    if (!m[2] && marks && marks.length === 1) {
      const [a, b, span, , i] = marks[0];
      if (span.cmd && span.r.length === 1 && a === m[1].length && b === x.length) { out.push(lvBlock(x.slice(a, b), span, i, m[1].length)); continue; }
    }
    out.push(`<div${pad ? ` style="padding-left: ${pad}ch; text-indent: -${hang}ch"` : ''}>${lvMarked(x, m[1].length, marks, linksOn.get(li))}</div>`);
  }
  flush();
  return out.join('');
}
function lvEntry(e) {
  const row = (cls, g, body) => `<div class="e ${cls}"><span class="g">${g}</span><span class="x">${body}</span></div>`;
  if (e.k === 'u') return row('u', '❯', lvLines(e.l, null, e.lk));
  if (e.k === 'c') return row('c', e.orphan ? ' ' : '⏺', lvLines(e.l, e.cs, e.lk));
  if (e.k === 'r') return row('r', '※', lvLines(['recap: ' + (e.l[0] || ''), ...e.l.slice(1)], null, e.lk));
  if (e.k === 's') return row('s', escRaw(e.g || '✻'), escRaw(e.t));
  if (e.k === 'o') return row('s', '⎿', escRaw(e.t));
  if (e.k === 'todo') return row('s', '⎿', lvLines(e.l, null, e.lk));
  if (e.k === 't') {
    // A run of the same notice (server/screen.mjs foldNotices): the text
    // gives way to the count, which stays in view.
    if (e.b && e.x > 1) return row('t mini', '⏺', `<span class="tl tn"><span class="tb">${escRaw(e.b)}</span><span class="more">×${e.x}</span></span>`);
    const label = e.b ? escRaw(e.b) : `<b>${escRaw(e.n)}</b> ${escRaw(e.a)}`;
    const more = e.m ? ` <span class="more">+${e.m} line${e.m > 1 ? 's' : ''}</span>` : '';
    return row('t mini', '⏺', `<span class="tl">${label}${more}</span>`);
  }
  return `<div class="e p"><span class="x">${lvLines(e.l || [], null, e.lk)}</span></div>`;
}
const lvCount = (e) => (e.l ? e.l.length : 1);
// What an entry is, without its code spans: the entries are matched on this,
// so an entry whose spans change (its transcript message landed after the
// screen showed it) is redrawn in place, not taken for a new one.
const lvBase = (e) => (e.cs ? JSON.stringify({ ...e, cs: undefined }) : JSON.stringify(e));

// Copy on a command's button, a tap on code or on selected words. In the
// phone apps the app's own clipboard does it (window.ravenryApp.copy:
// Android's ClipboardManager, the iPhone's UIPasteboard), whatever the
// WebView lets a page do. Else navigator.clipboard, which needs a secure
// page; the phone page on the LAN is plain http, so there a hidden textarea
// and execCommand('copy') do it, inside the tap.
function lvCopyText(text) {
  const app = window.ravenryApp;
  if (app && typeof app.copy === 'function') return Promise.resolve().then(() => app.copy(text)).then((ok) => ok || lvCopyPage(text), () => lvCopyPage(text));
  return lvCopyPage(text);
}
function lvCopyPage(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(() => true, () => lvCopyFallback(text));
  return Promise.resolve(lvCopyFallback(text));
}
function lvCopyFallback(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.setAttribute('aria-hidden', 'true');
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px';
  const back = document.activeElement;
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  if (back && back.focus) back.focus({ preventScroll: true });
  return ok;
}
// "Copied" for 1.5 s, on every button of that command, and again on any
// redrawn in that time.
const lvCopied = { text: null, until: 0, timer: 0 };
function lvShowCopied() {
  const on = Date.now() < lvCopied.until;
  for (const b of document.querySelectorAll('#lv-lines [data-lv-copy]')) {
    const done = on && b.dataset.lvCopy === lvCopied.text;
    if (b.classList.contains('done') === done) continue;
    b.classList.toggle('done', done);
    b.innerHTML = lvCopyIn(done);
  }
  for (const c of document.querySelectorAll('#lv-lines .cd.pl, #lv-lines .cd.cb, #lv-lines .fp, #dk-ls-body .fp')) c.classList.toggle('done', on && c.dataset.lvChip === lvCopied.text);
}
document.addEventListener('click', (e) => {
  // A button copies anywhere; on a phone a tap on the chip itself does too
  // (the card's open-full-screen tap leaves chips alone).
  const b = e.target.closest('[data-lv-copy]') || (LV_PHONE.matches && e.target.closest('#lv-lines .cd[data-lv-chip], #lv-lines .fp[data-lv-chip], #dk-ls-body .fp[data-lv-chip]'));
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  const text = b.dataset.lvCopy != null ? b.dataset.lvCopy : b.dataset.lvChip;
  lvCopyText(text).then((ok) => {
    if (!ok) { failed(`Copy did not work; select the ${text.startsWith('! ') ? 'command' : 'text'} instead`); return; }
    lvCopied.text = text;
    lvCopied.until = Date.now() + 1500;
    lvShowCopied();
    clearTimeout(lvCopied.timer);
    lvCopied.timer = setTimeout(lvShowCopied, 1520);
  });
});

// On a touch screen a tap on code copies it, as on the console's Live screen
// (2026-11-04: "tapping highlighted code copies it"; 2026-12-03, a reply's
// "! sh launch-sq.sh" on his phone: "Didn't you fix the tap to copy
// already?"): a reply's code block or code in a sentence (a session's chat,
// the Desk's cards, Talk, Trace's reply) and a call's command, exactly as
// shown. The code says Copied itself, ringed green with its check, 1.5 s,
// and the tap goes no further (no chat opens, no card is answered). Words
// selected are the selection's (a tap on them copies them, below); with a
// mouse (the Mac's board) code is selected as ever.
const TAP_CODE = '.md pre.dk-code, .md code, .dk-cmd:not(.words), .cd-cmd, .cpcmd';
const TAP_TOUCH = window.matchMedia('(pointer: coarse)');
document.addEventListener('click', (e) => {
  if (!TAP_TOUCH.matches && !LV_PHONE.matches) return;
  const el = e.target.closest && e.target.closest(TAP_CODE);
  if (!el || el.closest('#lv-lines, a, button, input, textarea, select, [contenteditable]')) return;
  const sel = window.getSelection && window.getSelection();
  if (sel && !sel.isCollapsed && String(sel).trim()) return;
  const text = el.textContent;
  if (!text.trim()) return;
  e.preventDefault();
  e.stopPropagation();
  lvCopyText(text).then((ok) => {
    if (!ok) { failed(S('pdesk.copyFailed')); return; }
    nt.mine(S('notice.copied'), null, { quiet: true });
    el.classList.add('tc-done');
    clearTimeout(el.tcTimer);
    el.tcTimer = setTimeout(() => el.classList.remove('tc-done'), 1500);
  });
}, true);

// A wrapped span's pieces hover as one, so its Copy shows from any piece; a
// Copy that would run past the screen's right edge sits over the chip's end.
let lvHov = null;
function lvHover(c) {
  const key = c ? c.closest('.e') && c.dataset.lvI : null;
  const group = c && key != null ? Array.from(c.closest('.e').querySelectorAll(`.cd[data-lv-i="${key}"]`)) : [];
  if (lvHov && group[0] === lvHov[0]) return;
  if (lvHov) for (const n of lvHov) n.classList.remove('hov');
  lvHov = group.length ? group : null;
  if (!lvHov) return;
  for (const n of lvHov) n.classList.add('hov');
  const btn = lvHov[lvHov.length - 1].querySelector('.cph');
  const sc = btn && btn.closest('.lv-scroll');
  if (!btn || !sc) return;
  btn.classList.remove('flip');
  if (btn.getBoundingClientRect().right > sc.getBoundingClientRect().right - 4) btn.classList.add('flip');
}
document.addEventListener('mouseover', (e) => { if (!LV_PHONE.matches) lvHover(e.target.closest && e.target.closest('#lv-lines .cd[data-lv-i]')); });
document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) lvHover(null); });

// Text selected in the screen holds it still: a read that comes meanwhile
// waits (lv.later) instead of redrawing the lines under the selection, and
// the freshness chip says Held. When the selection ends the screen catches
// up with the last read. Select All counts too (it reaches the screen).
function lvSelected() {
  const box = $('#lv-lines');
  const sel = window.getSelection && window.getSelection();
  if (!box || !sel || sel.isCollapsed || !sel.rangeCount) return false;
  for (let i = 0; i < sel.rangeCount; i++) if (sel.getRangeAt(i).intersectsNode(box)) return true;
  return false;
}
function lvHold() {
  const held = lvSelected();
  if (held === lv.held) return;
  lv.held = held;
  if (!held && lv.later) { const e = lv.later; lv.later = null; if ($('#lv-lines')) applyLive(e); }
  renderFresh();
}
document.addEventListener('selectionchange', lvHold);
// The Desk's Live screen (docs/FEATURES.md TERM-028): text selected in it holds it still (setHtml waits), its top line
// says Held, and it catches up when the selection goes; the system's Copy says Copied where the words are and lets go.
const dkLsSelected = () => { const b = document.getElementById('dk-ls-body'); return !!(dk.live && b && !b.closest('[hidden]') && selectedIn(b)); };
let dkLsWas = false;
function dkLsHeld() {
  const on = dkLsSelected();
  if (on === dkLsWas) return;
  dkLsWas = on;
  if (dk.live) renderDeskLive();
}
document.addEventListener('selectionchange', dkLsHeld);
document.addEventListener('copy', () => {
  if (!LV_PHONE.matches || !dkLsSelected()) return;
  const words = String(window.getSelection()).trim();
  setTimeout(() => {
    // Let go first: the screen catches up (drawn again), then the words copied flash where they are now.
    const sel = window.getSelection();
    if (sel) sel.removeAllRanges();
    dkLsHeld();
    for (const [id, html] of heldHtml) if (id === 'dk-ls-body') setHtml(id, html);
    nt.mine(S('notice.copied'), null, { quiet: true });
    const first = words.split('\n')[0].trim();
    const box = first && [...document.querySelectorAll('#dk-ls-body .tl')].find((x) => x.textContent.includes(first));
    if (box) { box.classList.add('nt-copied'); setTimeout(() => box.classList.remove('nt-copied'), 900); }
  }, 0);
});
// On a phone, the system's Copy on text of the screen: a short "Copied"
// over the screen, and the selection let go so the screen catches up.
document.addEventListener('copy', () => {
  if (!LV_PHONE.matches || !lvSelected()) return;
  setTimeout(() => {
    toastCopied();
    const sel = window.getSelection();
    if (sel) sel.removeAllRanges();
    lvHold();
  }, 0);
});

// On a touch screen, a tap on text the person selected copies it (as a tap
// on the Live screen's code and paths does): a short "Copied", and the
// selection let go. Anywhere in the board, the chat, the Desk's cards,
// Trace, the Live screen and pages alike. A tap off the selection lets it
// go as it always did, a tap with nothing selected copies nothing, a drag
// or a hold is not a tap, and text selected in a field is the field's. The
// selection is read as the finger lands, before the tap's own press lets it
// go; the tap that copies goes no further (no link, option or chat opens).
const selTap = { text: null, x: 0, y: 0, at: 0 };
// The selected text when (x, y) is on its highlight, else null.
function selTapText(x, y) {
  const sel = window.getSelection && window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return null;
  const text = String(sel);
  if (!text.trim()) return null;
  // A finger is wider than a letter: a few pixels round the highlight count.
  const pad = 6;
  for (let i = 0; i < sel.rangeCount; i++) {
    for (const r of sel.getRangeAt(i).getClientRects()) {
      if (r.width && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return text;
    }
  }
  return null;
}
document.addEventListener('touchstart', (e) => {
  selTap.text = null;
  if (e.touches.length !== 1 || (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]'))) return;
  const t = e.touches[0];
  const text = selTapText(t.clientX, t.clientY);
  if (text) Object.assign(selTap, { text, x: t.clientX, y: t.clientY, at: Date.now() });
}, { capture: true, passive: true });
document.addEventListener('touchmove', (e) => {
  const t = e.touches[0];
  if (selTap.text && (!t || Math.hypot(t.clientX - selTap.x, t.clientY - selTap.y) > 10)) selTap.text = null;
}, { capture: true, passive: true });
document.addEventListener('touchcancel', () => { selTap.text = null; }, true);
document.addEventListener('touchend', (e) => {
  const text = selTap.text;
  selTap.text = null;
  if (!text || e.touches.length || Date.now() - selTap.at > 500) return;
  // The tap's own press, click and the system's menu for it: none.
  e.preventDefault();
  lvCopyText(text).then((ok) => {
    if (ok) toastCopied(true); else failed(S('pdesk.copyFailed'));
  });
  const sel = window.getSelection();
  if (sel) sel.removeAllRanges();
  if (lv.held) lvHold();
}, { capture: true, passive: false });

// Puts new entries on screen. Entries that scrolled off the top go, a last
// entry that grew is replaced, new ones are appended; while the user reads
// higher up, the line they are on stays where it is and the new lines are
// counted for the pill.
function applyLive(entries) {
  const box = $('#lv-lines');
  const sc = $('#lv-scroll');
  if (!box || !sc) return;
  const keys = entries.map(lvEntry);
  const base = entries.map(lvBase);
  const counts = entries.map(lvCount);
  const old = lv.base;
  const oldKeys = lv.keys;
  // Where the old entries start in the new list. Every old entry from there
  // on needs a place in the new list: when the last one went (a spinner's
  // task line the next read no longer had), the list is redrawn, since
  // keys[last] would be undefined and replaceWith(null) prints "null".
  let d = -1;
  for (let k = 0; k < old.length && d < 0; k++) {
    if (old[k] !== base[0]) continue;
    let ok = old.length - k <= keys.length;
    for (let j = 1; ok && k + j < old.length - 1; j++) if (old[k + j] !== base[j]) ok = false;
    if (ok) d = k;
  }
  // The first entry in view and how far down the view it starts.
  let anchor = null;
  if (!lv.follow) {
    for (const [k, n] of Array.from(box.children).entries()) {
      if (n.offsetTop + n.offsetHeight > sc.scrollTop) { anchor = { k, off: n.offsetTop - sc.scrollTop }; break; }
    }
  }
  let added = 0;
  if (d >= 0 && old.length) {
    for (let k = 0; k < d; k++) box.firstElementChild.remove();
    const last = old.length - d - 1;
    // A kept entry whose code spans changed is redrawn where it is.
    for (let j = 0; j < last; j++) {
      if (keys[j] === oldKeys[d + j]) continue;
      const t = document.createElement('template');
      t.innerHTML = keys[j];
      box.children[j].replaceWith(t.content.firstElementChild);
    }
    if (keys[last] !== oldKeys[oldKeys.length - 1]) {
      const t = document.createElement('template');
      t.innerHTML = keys[last];
      box.children[last].replaceWith(t.content.firstElementChild);
      added += Math.max(0, counts[last] - lv.counts[lv.counts.length - 1]);
    }
    if (keys.length > last + 1) {
      box.insertAdjacentHTML('beforeend', keys.slice(last + 1).join(''));
      added += counts.slice(last + 1).reduce((a, b) => a + b, 0);
    }
    if (anchor) anchor.k -= d;
  } else {
    box.innerHTML = keys.join('');
    added = old.length ? counts.reduce((a, b) => a + b, 0) : 0;
    anchor = null;
  }
  lv.keys = keys;
  lv.base = base;
  lv.counts = counts;
  if (lvCopied.text && Date.now() < lvCopied.until) lvShowCopied();
  if (lv.follow) { sc.scrollTop = sc.scrollHeight; lv.fresh = 0; }
  else {
    if (anchor && anchor.k >= 0 && box.children[anchor.k]) sc.scrollTop = box.children[anchor.k].offsetTop - anchor.off;
    lv.fresh += added;
  }
  renderJump();
}

async function fetchLive(sid) {
  if (lv.pending) return;
  lv.pending = true;
  try {
    const r = await fetch(`/api/live?surface=${encodeURIComponent(sid)}${lv.ver && lv.keys.length ? `&v=${lv.ver}` : ''}`);
    const j = await r.json();
    if (j.now) ui.skew = Date.now() - j.now;
    if (sid !== lv.sid) return;
    if (!r.ok) { lv.empty = j.error || `${lv.term} could not read this tab.`; showEmpty(); return; }
    lv.at = j.at;
    lv.ver = j.ver;
    // Its machine is not reached now: the last screen stays, the chip says so (MACH-011).
    lv.away = j.away || null;
    if (!j.same) {
      lv.status = j.status;
      if (!j.entries.length) { lv.empty = j.at == null ? `${lv.term} has not read this tab yet.` : 'Nothing on screen yet.'; showEmpty(); }
      else if (lv.held && !lv.empty) lv.later = j.entries;
      else { if (lv.empty) { lv.empty = ''; $('#lv-lines').innerHTML = ''; lv.keys = []; lv.base = []; } lv.later = null; applyLive(j.entries); }
    }
    const p = project(ui.sel);
    if (p) renderLiveStatus(p);
    renderFresh();
  } catch { /* the board is down; the freshness dot says so */ } finally {
    lv.pending = false;
  }
}

function showEmpty() {
  const box = $('#lv-lines');
  if (!box) return;
  lv.keys = []; lv.base = []; lv.counts = [];
  const html = `<div class="lv-empty">${esc(lv.empty)}</div>`;
  if (box.innerHTML !== html) box.innerHTML = html;
  renderFresh();
  renderJump();
}

// One row: the session's state, what the spinner says or how many agents
// run, then each agent's task and time.
function renderLiveStatus(p) {
  const el = $('#lv-st');
  if (!el) return;
  const { s, state } = view(p);
  const st = lv.status;
  // A program (SESS-056): its own state under its screen, whatever the screen shows.
  if (s && s.program && !lv.empty) {
    const pe = progEnd(s);
    const tt = pe || ST[state] || ST.idle;
    const sub = !pe && s.program.progress != null ? `${s.program.progress}%` : '';
    const ph = `<div class="lv-st-r">${stateIcon(tt, state === 'work' && !pe ? 'working' : '')}<b>${esc(tt.word)}</b>${sub ? `<span class="sr-only">, </span><span class="lv-sub">${esc(sub)}</span>` : ''}</div>`;
    el.hidden = false;
    if (el.innerHTML !== ph) { el.innerHTML = ph; renderJump(); }
    return;
  }
  if (!s || lv.empty || !st) { el.hidden = true; el.innerHTML = ''; return; }
  const t = ST[state] || ST.idle;
  const parts = [];
  if (st.busy && !/^Waiting for \d+ background/.test(st.busy)) parts.push(st.busy);
  const busyN = st.busy && st.busy.match(/^Waiting for (\d+) background/);
  const n = st.agents.length || (busyN ? Number(busyN[1]) : 0);
  if (n) parts.push(`${n} background agent${n > 1 ? 's' : ''}`);
  if (!parts.length && st.done && state !== 'work') parts.push(`Done ${st.done.when}, worked ${st.done.took}`);
  const html = `<div class="lv-st-r">${stateIcon(t, state === 'work' ? 'working' : '')}<b>${esc(t.word)}</b>${parts.length ? `<span class="sr-only">, </span><span class="lv-sub">${escRaw(parts.join(', '))}</span>` : ''}</div>${st.agents.map((a) => `<div class="lv-ag"><span>◯ ${escRaw(a.task)}</span><span class="num">${escRaw(a.took || '')}</span></div>`).join('')}`;
  el.hidden = false;
  if (el.innerHTML !== html) { el.innerHTML = html; renderJump(); }
}

function renderLive(p, s, state) {
  if (!$('#lv-card')) buildLive();
  placeLive();
  // The session's assistant: the tag next to "Live screen", and the name in
  // the freshness tooltip.
  lv.asst = s ? asKind(s.assistant) : null;
  const tagEl = $('#lv-tag');
  if (tagEl) {
    tagEl.hidden = !s;
    // "Claude Opus 5.5": the assistant and the model it runs (server/models.mjs).
    const word = s ? (s.program ? 'Shell' : s.modelTitle || asWord(lv.asst)) : '';
    if (s && tagEl.textContent !== word) { tagEl.textContent = word; tagEl.title = s.program ? 'A program in its shell' : asName(lv.asst) + ' session' + (s.model ? ', ' + s.model : ''); }
  }
  const sid = s && s.terminal !== false ? s.surfaceId : null;
  const watch = !!s && s.terminal === false;
  const why = watch ? (s.cannot || `This session runs outside ${boardTerm()}, so there is no screen to show.`) : '';
  // Keyed on what is shown, not on the surface read: a watch-only session
  // and a project with no session both read no surface, and the card built
  // fresh starts there too, so a surface alone left the card blank with a
  // "Not read yet" it would never keep.
  const key = sid || (watch ? 'watch:' + (s.sessionId || s.surfaceId) : 'none:' + p.id);
  if (key !== lv.key) {
    lv.key = key; lv.sid = sid; lv.watch = watch; lv.at = null; lv.away = null; lv.ver = null; lv.keys = []; lv.base = []; lv.counts = []; lv.follow = true; lv.fresh = 0; lv.status = null; lv.later = null; lv.term = termOf(s);
    lv.empty = !s ? 'No live session in this project.' : watch ? why : 'Reading the screen...';
    showEmpty();
  } else if (watch && lv.empty !== why) { lv.empty = why; showEmpty(); }
  // Its machine not reached now (MACH-011): the last screen stays, the chip says so.
  const away = (s && s.away) || null;
  if (!!away !== !!lv.away) { lv.away = away; if (!away && sid) fetchLive(sid); }
  if (sid && (s.screenAt !== lv.at || !lv.keys.length)) fetchLive(sid);
  renderLiveStatus(p);
  renderFresh();
  if (lv.full) renderFullBar();
  renderLiveMenu(p);
}

// A menu open on the shown session's screen, in full screen
// (docs/design/LiveMenu.dc.html, V1): its options take the message box's
// place, as the answer card's buttons, sent the same way (sendQuick). After a
// click the panel locks on what was sent until a read shows the menu gone;
// then the box comes back, its draft untouched (it was only hidden). The
// menu lines in the Live screen itself stay plain text.
const LV_OK = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M4.8 8.3l2.2 2.2 4.2-4.6" stroke="#FFFFFF" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// What the menu is about, for the header: "Bash: <command>" from a
// permission prompt ("Bash command", then the command between dashed
// rules), "Question from Claude" for an AskUserQuestion menu.
function lvMenuContext(lines) {
  const l = lines || [];
  const qi = l.findIndex((x) => /\?\s*$/.test(x) && !/^❯?\s*\d+\./.test(x));
  const before = qi >= 0 ? l.slice(0, qi) : l;
  let h = -1;
  for (let i = before.length - 1; i >= 0; i--) if (/^\S+ (command|file)$/.test(before[i])) { h = i; break; }
  if (h >= 0) {
    const head = before[h];
    const tool = / command$/.test(head) ? head.replace(/ command$/, '') : head;
    const rest = before.slice(h + 1);
    const ruled = rest.findIndex((x, i) => i > 0 && SCREEN_RULE.test(rest[i - 1]) && !SCREEN_RULE.test(x));
    const what = ruled >= 0 ? rest[ruled] : rest.find((x) => !SCREEN_RULE.test(x) && !/^Tip:/.test(x));
    return what ? `${tool}: ${what}` : tool;
  }
  return l.some((x) => /Enter to select/.test(x)) ? 'Question from Claude' : '';
}
function renderLiveMenu(p) {
  const comp = $('#composer');
  let panel = $('#lv-menu');
  const body = $('#lv-fs-body');
  const { s, w } = view(p);
  const opts = (w && w.quick) || [];
  const open = lv.full && body && comp && s && s.live && s.dialog && opts.some((o) => o.choice != null);
  if (!open) {
    if (panel) panel.remove();
    if (comp) comp.style.display = '';
    if (!(s && s.dialog)) lv.menuSent = null;
    return;
  }
  const sig = JSON.stringify([s.surfaceId, w.headline, opts.map((o) => o.label)]);
  if (lv.menuSent && lv.menuSent.sig !== sig) lv.menuSent = null;
  const sent = lv.menuSent;
  const ctx = lvMenuContext(w.dialog);
  const btn = (o, k) => {
    const cls = sent ? (k === sent.k ? 'btn chosen' : 'btn dimmed') : k === 0 ? 'btn pri' : 'btn';
    return `<button class="${cls}" data-lv-menu-k="${k}"${sent || lv.menuBusy ? ' disabled' : ''}>${esc(o.label)}</button>`;
  };
  const html = `<div class="lvm-h">${stateIcon(ST.you)}<b>${esc(w.headline)}</b>${ctx ? `<span class="ctx">${escRaw(ctx)}</span>` : ''}</div>
<div class="lvm-o">${opts.map(btn).join('')}</div>
${sent ? `<div class="lvm-sent">${LV_OK}<span>Sent "${esc(sent.label)}"</span></div>` : '<div class="lvm-f">The message box comes back after you answer. Its draft is kept.</div>'}`;
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'lv-menu';
    panel.className = 'lvm';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', 'Answer the menu on screen');
    comp.before(panel);
  }
  panel.dataset.sig = sig;
  if (panel.dataset.html !== html) { panel.dataset.html = html; panel.innerHTML = html; }
  comp.style.display = 'none';
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-lv-menu-k]');
  if (!b || lv.menuBusy || lv.menuSent) return;
  const p = project(ui.sel);
  const panel = $('#lv-menu');
  if (!p || !panel) return;
  const k = Number(b.dataset.lvMenuK);
  const sig = panel.dataset.sig;
  const label = b.textContent;
  lv.menuBusy = true;
  for (const x of panel.querySelectorAll('button')) x.disabled = true;
  let ok = false;
  try { ok = await sendQuick(k); } finally { lv.menuBusy = false; }
  // Locked on what was sent while that menu is still on screen.
  if (ok) lv.menuSent = { sig, k, label };
  const q = project(ui.sel);
  if (q) renderLiveMenu(q);
});

function renderFullBar() {
  const bar = $('#lv-fs-bar');
  const p = project(ui.sel);
  if (!bar || !p) return;
  const { state } = view(p);
  const t = ST[state] || ST.idle;
  const html = LV_PHONE.matches
    ? `<button class="linkish lv-back" data-lv-close>${LV_ICON.back}Back</button><span class="fs-name lv-mid">${esc(p.name)}</span><span class="lv-end"><span class="fresh" data-fresh="bar"><i></i><span></span></span>${p.machine ? `<span class="mtag">${esc(p.machine)}</span>` : ''}</span>`
    : `<span class="fs-name">${esc(p.name)}</span><span class="state-c" style="color: ${t.c}">${stateIcon(t, state === 'work' ? 'working' : '')}${esc(t.word)}</span><span class="t3" style="font-size: 12px">Live screen</span><span style="flex: 1"></span><span class="fresh" data-fresh="bar"><i></i><span></span></span><span class="strip-sep" aria-hidden="true"></span>${openButton(p, view(p).s)}<button class="btn sm" data-lv-close>${LV_ICON.shrink}Exit full screen<span class="kbd">esc</span></button>`;
  if (bar.dataset.html !== html) { bar.dataset.html = html; bar.innerHTML = html; }
  renderFresh();
}

// The terminal and the composer move into the full-screen layer and back,
// so the composer keeps its draft, files and behaviour.
function firstInView() {
  const box = $('#lv-lines'); const sc = $('#lv-scroll');
  if (!box || !sc) return null;
  for (const n of box.children) if (n.offsetTop + n.offsetHeight > sc.scrollTop) return { n, off: n.offsetTop - sc.scrollTop };
  return null;
}
function restoreView(a) {
  const sc = $('#lv-scroll');
  if (!sc) return;
  if (lv.follow || !a || !a.n.isConnected) { if (lv.follow) sc.scrollTop = sc.scrollHeight; return; }
  sc.scrollTop = a.n.offsetTop - a.off;
}
function openFull() {
  if (lv.full || !$('#lv')) return;
  const a = firstInView();
  lv.full = true;
  const layer = $('#lv-fs');
  layer.innerHTML = `<div class="fs-bar" id="lv-fs-bar"></div><div class="fs-body" id="lv-fs-body"></div>`;
  layer.hidden = false;
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-label', 'Live screen, full screen');
  const body = $('#lv-fs-body');
  body.appendChild($('#lv'));
  // The key bar, for a session in a Ravenry pane: Esc, Tab, the arrows,
  // Enter and Ctrl+C, pressed in its pane (POST /api/keys).
  const ps = project(ui.sel);
  const vs = ps && view(ps).s;
  if (vs && String(vs.surfaceId).startsWith('ravenry:')) body.insertAdjacentHTML('beforeend', keyBarHtml());
  const comp = $('#composer');
  if (comp) body.appendChild(comp);
  $('#lv').classList.add('flush');
  document.documentElement.classList.add('lv-lock');
  renderFullBar();
  const pm = project(ui.sel);
  if (pm) renderLiveMenu(pm);
  restoreView(a);
  renderJump();
  try { history.pushState({ lvFull: 1 }, ''); } catch { /* sandboxed */ }
  const close = layer.querySelector('[data-lv-close]');
  if (close) close.focus({ preventScroll: true });
}
function closeFull({ back = true } = {}) {
  if (!lv.full) return;
  const a = firstInView();
  lv.full = false;
  const card = $('#lv-card');
  const box = $('#lv');
  if (box) { box.classList.remove('flush'); if (card) card.appendChild(box); else box.remove(); }
  const comp = $('#composer');
  const top = $('#d-ask-top');
  if (comp) comp.style.display = '';
  if (comp && top) top.after(comp);
  lv.menuSent = null;
  const layer = $('#lv-fs');
  layer.hidden = true;
  layer.innerHTML = '';
  $('#lv-keys')?.remove();
  document.documentElement.classList.remove('lv-lock');
  restoreView(a);
  renderJump();
  if (back && history.state && history.state.lvFull) history.back();
  const b = $(LV_PHONE.matches ? '#lv-tap' : '#lv-exp');
  if (b && back) b.focus({ preventScroll: true });
}
window.addEventListener('popstate', () => { if (lv.full) closeFull({ back: false }); });

const LV_KEYS = [['esc', 'Esc', 'Escape'], ['tab', 'Tab', 'Tab'], ['left', '\u2190', 'Left'], ['up', '\u2191', 'Up'], ['down', '\u2193', 'Down'], ['right', '\u2192', 'Right'], ['enter', 'Enter', 'Enter'], ['ctrl-c', 'Ctrl-C', 'Control C']];
function keyBarHtml() {
  return `<div class="kb" id="lv-keys" role="toolbar" aria-label="Keys">${LV_KEYS.map(([k, label, aria]) => `<button class="${k === 'ctrl-c' ? 'red' : ''}" data-act="lv-key" data-key="${k}" aria-label="${aria}">${esc(label)}</button>`).join('')}</div>`;
}
// A key keeps the box's keyboard up: the press does not take the focus.
document.addEventListener('pointerdown', (e) => { if (e.target.closest && e.target.closest('#lv-keys button')) e.preventDefault(); });
async function pressKey(k) {
  const p = project(ui.sel);
  const s = p && view(p).s;
  if (!s) return;
  try { await post('/api/keys', { projectId: p.id, surfaceId: s.surfaceId, keys: [k] }); } catch (e) { toaster().error(e.message); }
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && lv.full) { e.preventDefault(); closeFull(); } });
document.addEventListener('click', (e) => { if (e.target.closest('[data-lv-close]')) closeFull(); });

// ------------------------------------------------------------ the phone's sessions
//
// Start, continue and move a session from the phone (docs/FEATURES.md
// SESS-009, SESS-010, SESS-015 to SESS-018, MACH-007; the approved phone
// mockups: the top bar's + with New session and New project, New session
// on a project's page, New session as a full screen, the new session's
// live screen with a toast, an idle project's Last conversation, and Move
// to Ravenry on a session in cmux, iTerm2 or Rex). At phone width only.
// What each part says and which choice it offers are the hub's
// (server/phonesessions.mjs: GET /api/setup/start `words`, GET
// /api/project/last `view`, each session's `phoneMove`); the page sends the
// person's picks (POST /api/sessions/start, /api/sessions/resume,
// /api/sessions/move). The rows and the request: public/sessions-view.js.

// The shared words this part draws itself (shared/strings/en.json psess.*, pstart.*; the Desk's desk.*, pdesk.*, its Trace's ptrace.*, its Live screen's plive.* and its Talk's talk.* and ptalk.*), from the hub once.
const PS_WORDS = {};
const S = (k, vars) => fill(PS_WORDS[k] != null ? PS_WORDS[k] : k, vars);
// Which words a part was drawn with: 0 before the hub's arrive, 1 after. A part drawn once and then kept (a box, so
// its words, focus and caret live through the board's draws; the New session sheet) said the keys of words that had
// not arrived yet ("ptalk.placeholder" in Talk's box) and kept them: each marks the words it was drawn with
// (wordsMark) and is drawn again when they were not the hub's (wordsOld), its field kept (keepField).
let PS_GEN = 0;
const wordsMark = (el) => { if (el) el.dataset.words = String(PS_GEN); };
const wordsOld = (el) => !!el && el.dataset.words !== String(PS_GEN);
// Draws `host` again by `draw()`, the field that had the focus in it focused again with its caret.
function keepField(host, draw) {
  const a = document.activeElement;
  const was = host && a && host.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') ? { id: a.id, name: a.name, start: a.selectionStart, end: a.selectionEnd } : null;
  draw();
  wordsMark(host);
  if (!was) return;
  const f = (was.id && document.getElementById(was.id)) || (was.name && host.querySelector(`[name="${was.name}"]`));
  if (!f) return;
  f.focus();
  try { f.setSelectionRange(was.start, was.end); } catch { /* a field without a caret */ }
}
async function loadPsWords() {
  try {
    const r = await fetch('/api/strings?prefix=psess.,pstart.,desk.,pdesk.,ptrace.,plive.,ck.,wc.,talk.,ptalk.,pp.,nav.,notice.,pnotice.,activity.,dec.,toast.,ideas.,rules.,pg.,np.');
    if (!r.ok) return;
    Object.assign(PS_WORDS, (await r.json()).strings || {});
    PS_GEN = 1;
    if (ui.snap) render();
    // The New session sheet, open before they came: its words again.
    if (ui.ps) { psDraw(); psGo(); }
  } catch { /* an older hub: the keys show, the rest works */ }
}
const PS_I = {
  run: '<svg class="ic" width="22" height="22" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="2" width="11" height="10" rx="2"/><path d="M4.2 5.4l2 1.6-2 1.6M7.6 9h2.4"/></svg>',
  folder: '<svg class="ic" width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 5.5a1.2 1.2 0 0 1 1.2-1.2h4l1.8 1.9h6.8a1.2 1.2 0 0 1 1.2 1.2v7.9a1.2 1.2 0 0 1-1.2 1.2H3.7a1.2 1.2 0 0 1-1.2-1.2z"/><path d="M10 8.6v5M7.5 11.1h5"/></svg>',
  branch: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><circle cx="4" cy="3" r="1.5"/><circle cx="4" cy="11" r="1.5"/><circle cx="10.5" cy="4.5" r="1.5"/><path d="M4 4.5v5M10.5 6c0 2.5-6.5 1.5-6.5 3.5"/></svg>',
  shell: '<svg width="15" height="15" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4l3 3-3 3M7 10.5h4.5"/></svg>',
  plus: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 2v10M2 7h10"/></svg>',
  chev: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5L8 6l-3.5 3.5"/></svg>',
};

// 01a: the top bar's + opens New session or New project.
function psNewMenuHtml() {
  const item = (act, ic, t1, t2) => `<button class="pn-mi ps-mi" role="menuitem" data-act="${act}">${ic}<span>${esc(t1)}<span class="ps-mi-sub">${esc(t2)}</span></span></button>`;
  return `<div class="pn-scrim" data-act="pn-menu-close"></div><div class="pn-menu ps-newmenu" role="menu" aria-label="${esc(S('pstart.plus'))}">
${item('pn-new-session', PS_I.run, S('pstart.menuSession'), S('pstart.menuSessionSub'))}
${item('pn-new-project', PS_I.folder, S('pstart.menuProject'), S('pstart.menuProjectSub'))}</div>`;
}

// 01b: New session beside a project's name on its page (that project picked).
function psHeadTitle(p, h1) {
  if (!LV_PHONE.matches || p.unowned || p.cpOnly || !p.folder) return h1;
  return `<div class="ps-head">${h1}<button class="btn ps-nsbtn" data-act="ps-new" data-pid="${escRaw(p.id)}">${PS_I.plus}${esc(S('pstart.button'))}</button></div>`;
}

// 02a to 02d: New session, a full screen. ui.ps: { pid, v (GET /api/setup/start), st (the picks), busy, err }.
async function openStart({ projectId = null } = {}) {
  const p = projectId ? project(projectId) : null;
  ui.pnew = false;
  ui.ps = { pid: p ? p.id : null, v: null, st: null, busy: false, err: null };
  const ps = ui.ps;
  $('#modal').innerHTML = `<div class="modal-back" id="modal-back">
<div class="modal ps-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
<div class="m-head" style="display: flex; align-items: center; padding: 16px 20px 8px"><button class="pn-ib fg m-back" data-close aria-label="Back">${PI.back}</button><h2 id="modal-title" style="margin: 0; font-size: 20px; font-weight: 700; flex: 1">${esc(S('pstart.menuSession'))}</h2><button class="x-btn" id="modal-close" aria-label="Close">${X_ICON}</button></div>
<div class="ps-form" id="ps-form"><div class="t3" id="ps-top">${esc(S('pstart.loading'))}</div>
<label class="inp" id="ps-msg" hidden><span class="ps-lab"><span id="ps-msg-l"></span><span class="ps-opt" id="ps-msg-o"></span></span><textarea class="ps-ta" id="ps-text" autocorrect="off" autocapitalize="sentences"></textarea></label>
<div id="ps-err" class="err-line" role="alert" hidden></div></div>
<div class="ps-foot"><button type="button" class="btn pri ps-go" id="ps-go" disabled>${esc(S('pstart.menuSession'))}</button></div></div></div>`;
  for (const id of ['modal-close']) $('#' + id).addEventListener('click', closeStart);
  $('#modal .m-back').addEventListener('click', closeStart);
  $('#modal-back').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-back') closeStart(); });
  $('#ps-form').addEventListener('click', psFormClick);
  $('#ps-form').addEventListener('input', (e) => {
    if (!ps.st) return;
    if (e.target.id === 'ps-text') ps.st.text = e.target.value;
    if (e.target.id === 'ps-typed') { ps.st.typed = e.target.value; psRows(); }
    psGo();
  });
  $('#ps-form').addEventListener('change', (e) => { if (e.target.id === 'ps-model' && ps.st) ps.st.model = e.target.value; });
  $('#ps-go').addEventListener('click', psStart);
  $('#modal-back').addEventListener('keydown', (e) => { if (e.key === 'Escape') closeStart(); });
  try {
    const q = p && p.folder && !p.machine ? '?folder=' + encodeURIComponent(p.folder) : '';
    const r = await fetch('/api/setup/start' + q);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    if (ui.ps !== ps) return;
    ps.v = j;
    ps.st = startState(j, { folder: p && !p.machine ? p.folder : null });
    if (p && p.machine) psMachine(p.machine, p.folder);
  } catch (e) {
    if (ui.ps !== ps) return;
    ps.err = e.message;
  }
  psDraw();
}
function closeStart() {
  ui.ps = null;
  $('#modal').innerHTML = '';
}
// Runs on: this computer (null) or a machine, its first project picked (or the one asked for).
function psMachine(name, folder = null) {
  const ps = ui.ps;
  const m = name && (ps.v.machines || []).find((x) => x.name === name);
  ps.st.machine = m ? m.name : null;
  ps.st.typed = '';
  ps.st.machineFolder = m ? (folder && m.projects.some((x) => x.path === folder) ? folder : (m.projects[0] && m.projects[0].path) || null) : null;
  if (m && folder && !m.projects.some((x) => x.path === folder)) ps.st.typed = folder;
  ps.st.model = null;
}
const psW = () => (ui.ps && ui.ps.v && ui.ps.v.words) || {};
function psDraw() {
  const ps = ui.ps;
  if (!ps || !$('#ps-top')) return;
  const w = psW();
  $('#modal-title').textContent = w.title || S('pstart.menuSession');
  if (!ps.v || !ps.st) {
    $('#ps-top').textContent = ps.err ? fill(w.failed || '{why}', { why: ps.err }) : S('pstart.loading');
    return;
  }
  const { v, st } = ps;
  const parts = [];
  const machines = v.machines || [];
  if (machines.length) {
    const seg = (name, label, up) => `<button type="button" class="seg ${st.machine === name ? 'on' : ''}" data-ps-machine="${escRaw(name || '')}" aria-pressed="${st.machine === name}"${up ? '' : ' disabled'}><span class="ps-dot ${up ? '' : 'off'}"></span>${esc(label)}</button>`;
    parts.push(`<div class="inp">${esc(w.runsOn)}<div class="fseg ps-seg" role="group" aria-label="${esc(w.runsOn)}">${seg(null, w.thisMac, true)}${machines.map((m) => seg(m.name, m.name, m.up)).join('')}</div></div>`);
  }
  parts.push(`<div class="inp"><span>${esc(st.machine ? fill(w.projectOn, { machine: st.machine }) : w.project)}</span><div class="ps-rows" id="ps-rows" role="radiogroup" aria-label="${esc(w.project)}"></div>${st.machine ? `<input id="ps-typed" class="ps-typed" placeholder="${escRaw(fill(w.folderOnPh, { machine: st.machine }))}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="${escRaw(st.typed || '')}">` : ''}</div>`);
  parts.push('<div id="ps-why"></div>');
  const cards = assistantCards(v, st, w).map((c) => `<button type="button" class="ps-ac ${c.on ? 'on' : ''}" data-ps-asst="${c.kind}" aria-pressed="${c.on}"${c.ok ? '' : ' disabled'}><b>${esc(c.name)}</b><span><i class="ps-dot ${c.dot}"></i>${esc(c.sub)}</span></button>`).join('');
  const mm = modelMenu(v, st);
  const model = mm.menu.length ? `<div class="ps-modelrow"><label for="ps-model">${esc(w.model)}</label><select class="pm-sel" id="ps-model">${mm.menu.map((o) => `<option value="${escRaw(o.id)}"${o.id === mm.picked ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></div><span class="fhint">${esc(w.modelNote)}</span>` : '';
  parts.push(`<div class="inp">${esc(w.assistant)}<div class="ps-acards" role="group" aria-label="${esc(w.assistant)}">${cards}</div>${model}</div>`);
  setHtml('ps-top', parts.join(''));
  $('#ps-top').classList.remove('t3');
  const msg = $('#ps-msg');
  msg.hidden = false;
  $('#ps-msg-l').textContent = w.firstMessage;
  $('#ps-msg-o').textContent = w.optional;
  $('#ps-text').placeholder = w.firstMessagePh;
  if ($('#ps-text').value !== st.text) $('#ps-text').value = st.text;
  psRows();
  psGo();
}
function psRows() {
  const ps = ui.ps;
  if (!ps || !ps.st || !$('#ps-rows')) return;
  const w = psW();
  const { rows, more } = projectRows(ps.v, ps.st);
  const row = (r) => `<button type="button" class="ps-row ${r.on ? 'on' : ''}" role="radio" aria-checked="${r.on}" data-ps-folder="${escRaw(r.path)}"><span class="ps-radio ${r.on ? 'on' : ''}"></span><span class="ps-rn">${esc(r.name)}</span>${ps.st.machine && r.on ? `<span class="ps-sh">${esc(r.short || r.path)}</span>` : ''}</button>`;
  const html = rows.map(row).join('') + (more ? `<button type="button" class="ps-row more" data-ps-all><span style="width: 16px; flex: none"></span>${esc(w.allProjects)}<span class="ps-sh">${more}</span>${PS_I.chev}</button>` : '');
  setHtml('ps-rows', html);
  $('#ps-rows').hidden = !html;
  const b = busyLine(ps.v, ps.st, w);
  setHtml('ps-why', b ? `<div class="ps-why">${PS_I.branch}<div><b>${esc(b.bold)}</b>${esc(b.rest)}<br><button type="button" class="linkish ps-link" data-ps-infolder>${esc(b.link)}</button></div></div>` : '');
}
function psGo() {
  const ps = ui.ps;
  const go = $('#ps-go');
  if (!ps || !go) return;
  if (!ps.st) { go.disabled = true; go.textContent = S('pstart.menuSession'); return; }
  const label = ps.busy ? psW().starting : goLabel(ps.v, ps.st, psW());
  if (go.textContent !== label) go.textContent = label;
  go.disabled = ps.busy || !!startBody(ps.v, ps.st).error;
}
function psFormClick(e) {
  const ps = ui.ps;
  if (!ps || !ps.st) return;
  const m = e.target.closest('[data-ps-machine]');
  if (m) { psMachine(m.dataset.psMachine || null); psDraw(); return; }
  const f = e.target.closest('[data-ps-folder]');
  if (f) {
    if (ps.st.machine) { ps.st.machineFolder = f.dataset.psFolder; ps.st.typed = ''; const t = $('#ps-typed'); if (t) t.value = ''; }
    else { ps.st.folder = f.dataset.psFolder; ps.st.inFolder = false; ps.st.model = null; }
    psDraw();
    return;
  }
  if (e.target.closest('[data-ps-all]')) { ps.st.showAll = true; psRows(); return; }
  if (e.target.closest('[data-ps-infolder]')) { ps.st.inFolder = !ps.st.inFolder; psRows(); return; }
  const a = e.target.closest('[data-ps-asst]');
  if (a && !a.disabled) { ps.st.assistant = a.dataset.psAsst; ps.st.model = null; psDraw(); }
}
async function psStart() {
  const ps = ui.ps;
  if (!ps || !ps.st || ps.busy) return;
  const err = $('#ps-err');
  const b = startBody(ps.v, ps.st);
  if (b.error) { err.textContent = S('pstart.noProject'); err.hidden = false; return; }
  err.hidden = true;
  ps.busy = true;
  psGo();
  try {
    const before = (project(b.body.projectId) || { sessions: [] }).sessions.map((x) => x.surfaceId);
    const r = await post('/api/sessions/start', b.body);
    closeStart();
    psLanded(r.projectId || b.body.projectId, r, before);
  } catch (e) {
    ps.busy = false;
    err.textContent = fill(psW().failed || '{why}', { why: e.message });
    err.hidden = false;
    psGo();
  }
}

// 03: a session started, continued or moved from here: its project, its
// session picked once the board shows it, and its live screen full screen
// with the hub's words as a toast.
function psLanded(pid, r, before = []) {
  const p = pid ? project(pid) : null;
  // The phone: the project's page, and over it the session's Live screen as the old view opened it (Back: the page,
  // where the session shows in Sessions); what it did said in the day's Activity.
  if (p && deskNav()) {
    if (r.surfaceId) ui.selSession[p.id] = r.surfaceId;
    followStart(p.id, r, before);
    openProjectPage(p.id, { pick: false });
    if (r.surfaceId) openDeskLive(`${p.id}/${r.surfaceId}`);
    if (r.say) nt.mine(r.say, null);
    return;
  }
  if (p) {
    if (ui.view !== 'projects') setView('projects');
    if (ui.sel !== p.id) { ui.sel = p.id; history.replaceState(null, '', '#' + encodeURIComponent(p.id)); }
    if (r.surfaceId) ui.selSession[p.id] = r.surfaceId;
    followStart(p.id, r, before);
  }
  ui.psAfter = { pid: p ? p.id : null, surfaceId: r.surfaceId || null, say: r.say || '', at: Date.now() };
  render();
  setTimeout(psAfterRender, 15000);
  setTimeout(psAfterRender, 30500);
}
function psAfterRender() {
  const a = ui.psAfter;
  if (!a) return;
  // The person went on to something else: nothing is opened over it, nothing said there.
  if (a.pid && (ui.sel !== a.pid || ui.view !== 'projects' || deskNav())) { ui.psAfter = null; return; }
  const p = a.pid ? project(a.pid) : null;
  const s = p && ui.sel === p.id ? view(p).s : null;
  const shown = !!(s && a.surfaceId && sameTab(s.surfaceId, a.surfaceId));
  if (!shown && Date.now() - a.at < 30000) return;
  ui.psAfter = null;
  if (shown && LV_PHONE.matches && !lv.full) openFull();
  // What the move did: the Live screen it opened says it (it is in front now), and the day's Activity keeps its words.
  if (a.say) nt.mine(a.say, null);
}

// 04, 05: an idle project with no session shows its last conversation
// (GET /api/project/last, read when its page opens and every 20 s while it
// stays), Continue this conversation, or Move to Ravenry while it is still
// open in another terminal. ui.psLast: projectId -> { at, view, last, busy }.
function psLastOf(p) {
  const c = ui.psLast[p.id];
  if (!c || (!c.loading && Date.now() - c.at > 20000)) {
    ui.psLast[p.id] = { ...(c || {}), loading: true, at: c ? c.at : 0 };
    fetch('/api/project/last?projectId=' + encodeURIComponent(p.id)).then((r) => r.json()).then((j) => {
      ui.psLast[p.id] = { at: Date.now(), loading: false, last: j.last || null, view: j.view || null };
      if (ui.sel === p.id || (dk.project && dk.project.id === p.id)) render();
    }).catch(() => { ui.psLast[p.id] = { at: Date.now(), loading: false, last: null, view: null }; });
  }
  return c && c.view ? c : null;
}
function psRenderPage(p, s, state) {
  const slot = $('#ps-last');
  const card = $('#lv-card');
  const phone = LV_PHONE.matches;
  // The Last conversation card, in the Live screen's place.
  const c = phone && !s && state === 'idle' && !p.unowned && !p.machine && p.folder ? psLastOf(p) : null;
  if (slot) {
    const html = c ? psLastHtml(p, c) : '';
    slot.hidden = !html;
    setHtml('ps-last', html);
  }
  if (card) card.hidden = !!c;
  // The band in the Live screen card: Move to Ravenry, its wait, or open in two places.
  const band = $('#ps-band');
  if (band) {
    const html = phone && s && s.phoneMove ? psBandHtml(p, s, s.phoneMove) : '';
    band.hidden = !html;
    setHtml('ps-band', html);
  }
}
function psLastHtml(p, c) {
  const { view: v, last: l } = c;
  const w = v.words;
  const when = stoppedWhen(l.stoppedAt, S, serverNow());
  const turns = `<div class="ps-turn">${l.lastPrompt ? `<span class="who">${esc(w.you)}</span><span class="you">${esc(l.lastPrompt)}</span>` : ''}${l.lastText ? `<span class="who">${esc(w.who)}</span><span>${esc(l.lastText)}</span>` : ''}</div>`;
  const busy = !!c.busy;
  const newHere = `<button class="btn" data-act="ps-new" data-pid="${escRaw(p.id)}">${esc(w.newHere)}</button>`;
  const acts = v.action === 'move'
    ? `<div class="ps-band in"><div class="hd">${PS_I.shell}${esc(w.stillOpen)}</div><div class="tx">${esc(w.moveText)}</div><button class="btn pri one" data-act="ps-last-move" data-pid="${escRaw(p.id)}"${busy ? ' disabled' : ''}>${esc(busy ? w.moving : w.move)}</button></div><div class="ps-btns">${newHere}</div>`
    : `<div class="ps-btns"><button class="btn pri" data-act="ps-continue" data-pid="${escRaw(p.id)}"${busy ? ' disabled' : ''}>${esc(busy ? w.continuing : w.continue)}</button><div class="ps-note">${esc(w.note)}</div>${newHere}</div>`;
  return `<div class="card ps-lastc" id="ps-lastc"><div class="lv-h"><h2 class="card-h">${esc(w.head)}</h2><span class="as-tag">${esc(w.chip)}</span><span class="sp"></span></div>
<div class="ps-last"><div><div class="ttl">${esc(l.title)}</div><div class="when">${esc(fill(w.stopped, { when }))}</div></div>${turns}${acts}</div></div>`;
}
function psBandHtml(p, s, m) {
  const busy = ui.psMoving[s.sessionId] && Date.now() - ui.psMoving[s.sessionId] < 20000;
  const data = `data-pid="${escRaw(p.id)}" data-sid="${escRaw(s.sessionId)}"`;
  if (m.kind === 'waiting') return `<div class="ps-band wait" role="status"><div class="hd"><span class="ps-spin" aria-hidden="true"></span>${esc(m.text)}</div></div>`;
  const moving = S('psess.moving');
  if (m.kind === 'also') return `<div class="ps-band"><div class="hd">${PS_I.shell}${esc(m.head)}</div><div class="tx">${esc(m.text)}</div><div class="row2"><button class="btn pri" data-act="ps-move" data-keep="ravenry" ${data}${busy ? ' disabled' : ''}>${esc(busy ? moving : m.keep)}</button><button class="btn" data-act="ps-move" data-keep="outside" ${data}${busy ? ' disabled' : ''}>${esc(m.keepOther)}</button></div></div>`;
  return `<div class="ps-band"><div class="hd">${PS_I.shell}${esc(m.head)}</div><div class="tx">${esc(m.text)}</div><button class="btn pri one" data-act="ps-move" data-keep="ravenry" ${data}${busy ? ' disabled' : ''}>${esc(busy ? moving : m.move)}</button></div>`;
}
// Continue this conversation (POST /api/sessions/resume: never a second
// copy; refused while it is open elsewhere, the card then offers Move).
async function psContinue(pid) {
  const p = project(pid);
  const c = p && ui.psLast[pid];
  if (!c || !c.last || c.busy) return;
  const say = toaster();
  c.busy = true; render();
  try {
    const before = p.sessions.map((x) => x.surfaceId);
    const r = await post('/api/sessions/resume', { projectId: pid, sessionId: c.last.sessionId });
    delete ui.psLast[pid];
    psLanded(pid, r, before);
  } catch (e) {
    c.busy = false; c.at = 0;
    say.error(e.message, 5000, true);
    render();
  }
}
// Move to Ravenry, or keep it in the other terminal (POST /api/sessions/move).
async function psMove(pid, sid, keep, fromLast = false) {
  const p = project(pid);
  if (!p || !sid || ui.psMoving[sid]) return;
  const say = toaster();
  ui.psMoving[sid] = Date.now();
  if (fromLast && ui.psLast[pid]) ui.psLast[pid].busy = true;
  render();
  try {
    const before = p.sessions.map((x) => x.surfaceId);
    const r = await post('/api/sessions/move', moveBody(pid, sid, keep));
    if (fromLast) delete ui.psLast[pid];
    if (r.surfaceId) psLanded(pid, r, before);
    else if (r.say) say(r.say, 5000, true);
  } catch (e) {
    if (fromLast && ui.psLast[pid]) { ui.psLast[pid].busy = false; ui.psLast[pid].at = 0; }
    say.error(e.message, 5000, true);
  } finally {
    delete ui.psMoving[sid];
    render();
  }
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act^="ps-"]');
  if (!a || a.disabled) return;
  const act = a.dataset.act;
  if (act === 'ps-new') openStart({ projectId: a.dataset.pid });
  else if (act === 'ps-continue') psContinue(a.dataset.pid);
  else if (act === 'ps-last-move') { const c = ui.psLast[a.dataset.pid]; if (c && c.last) psMove(a.dataset.pid, c.last.sessionId, 'ravenry', true); }
  else if (act === 'ps-move') psMove(a.dataset.pid, a.dataset.sid, a.dataset.keep);
});

// ------------------------------------------------------------ hand-off

function handoffButton(s, at = '') {
  return handoffButtonAt(s).replace(/<button /g, `<button ${at}`);
}
function handoffButtonAt(s) {
  const h = s && s.handoff;
  if (!s || !s.live || !s.sessionId || !h) return '';
  if (h.state === 'written' && !h.autoStart && !h.resumeError) return '<button class="btn sm pri" data-act="handoff-start">Start fresh session</button>';
  // Its start failed: Retry (the same start, by hand) and the command to copy.
  if (h.state === 'written' && h.resumeError) return `<button class="btn sm pri" data-act="handoff-start">Retry</button>${h.resumeCommand ? '<button class="btn sm" data-act="handoff-copy" title="Copy the command that starts the fresh session, to run it yourself">Copy command</button>' : ''}`;
  if (h.state === 'written' || h.state === 'resumed') return '';
  if (h.manual) return `<button class="btn sm" disabled title="${esc(h.waits || 'Asked for. It hands off at the next clean point.')}">Hand-off queued</button>`;
  return `<button class="btn sm" data-act="handoff" title="Hand off at the next clean point: task finished, work committed, nothing running">Hand off now</button>`;
}

function handoffCard(p, s) {
  let h = s && s.handoff && s.handoff.state !== 'none' ? s.handoff : null;
  if (!h && p.handoffRecent) h = p.handoffRecent;
  if (!h) return '';
  const name = h.fileName || 'BRIEF.md';
  let line;
  const notes = [];
  // The session asked for its own fresh session (ravenry handoff --why): why, in its words.
  if (h.selfWhy) notes.push(`It asked for a fresh session: ${h.selfWhy.replace(/[.\s]+$/, '')}.`);
  if (h.state === 'queued' || h.state === 'requested') {
    line = h.over ? `Past the ${h.ceiling}% ceiling. It hands off at its next commit:` : 'Hand-off queued. It waits for a clean point:';
    // Asked for by hand and waiting: what for, in the hub's words (server/handoffnow.mjs WAITS).
    if (h.waits) notes.push(h.waits);
    if (h.lastCheck && !h.lastCheck.clean) notes.push(`At its last stop: ${h.lastCheck.why}.`);
    if (h.state === 'requested') notes.push(`Asked at ${h.asks > 1 ? 'its last ' + h.asks + ' stops' : 'its last stop'}. It writes the hand-off to ${name} when the task is done.`);
    else if (h.atRest && !h.manual) notes.push("It asks at this session's next stop. Send it any message to get there sooner.");
  } else if (h.state === 'written') {
    if (h.resumeError) {
      line = `Hand-off written to ${name}. ${h.resumeError}`;
      if (h.resumeQuestion) notes.push(`Its tab asks: "${h.resumeQuestion}". Ravenry never answers that for you.`);
      notes.push('This session stays open.');
    }
    else if (h.autoStart) line = `Hand-off written to ${name}. Opening a fresh session in this workspace.`;
    else line = `Hand-off written to ${name}. Start the fresh session when you are ready.`;
  } else {
    const d = parseT(h.resumedAt);
    const from = `from ${name}${d ? ' at ' + clock(d, true) : ''}${h.resumeSurfaceRef ? ' (' + h.resumeSurfaceRef + ')' : ''}`;
    // Once the fresh session has started, this one is ended and its tab
    // closed (hub/docs/HANDOFF.md); else why it stays open, or what it waits for.
    if (h.oldEndedAt) line = `Handed off, ended. A fresh session picked it up ${from}, and the old one was closed.`;
    else line = `Handed off cleanly. A fresh session started ${from}.`;
    if (h.oldKept) notes.push(`The old session stays open: ${h.oldKept}.`);
    else if (h.oldWaits) notes.push(h.oldWaits);
  }
  const checks = h.checks.map((k) => `<span style="display: flex; align-items: center; gap: 7px; font-size: 12.5px; color: ${k.ok ? 'var(--tx)' : 'var(--tx2)'}"><span class="dot" style="${k.ok ? 'background:var(--ok)' : 'border:1.5px solid var(--idle)'}; width: 14px; height: 14px"><svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true"><path d="${k.ok ? CHECK : ''}" stroke="#FFFFFF" stroke-width="2" fill="none"></path></svg></span>${esc(k.label)}<span class="sr-only">: ${k.ok ? 'yes' : 'not yet'}</span></span>`).join('');
  return `<div class="card" role="status" style="padding: 12px 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px">
<span style="font-weight: 600; flex: 1 1 100%">${esc(line)}</span>
${checks}
${notes.length ? `<span class="t2" style="flex: 1 1 100%; font-size: 12px; line-height: 1.45">${esc(notes.join(' '))}</span>` : ''}</div>`;
}

// The session named (pid, sf: the phone's session sheet), else the one the old view shows.
function sessionAsked(pid, sf) {
  const p = project(pid || ui.sel);
  if (!p) return { p: null, s: null };
  return { p, s: sf ? p.sessions.find((x) => x.surfaceId === sf) || null : view(p).s };
}
async function handoffNow(pid, sf) {
  const say = toaster();
  const { p, s } = sessionAsked(pid, sf);
  if (!p) return;
  try {
    const r = await post('/api/handoff', { projectId: p.id, surfaceId: s ? s.surfaceId : null });
    // The hub words its answer: written already, asked now, or at the next stop.
    say(r.say ? `${p.name}: ${r.say}` : `${p.name}: hand-off queued for the next clean point`);
  } catch (e) {
    say.error(e.message);
  }
}

async function handoffStart(pid, sf) {
  const say = toaster();
  const { p, s } = sessionAsked(pid, sf);
  if (!p) return;
  try {
    const r = await post('/api/handoff/start', { projectId: p.id, sessionId: s && s.sessionId });
    say(`Fresh session started in ${r.surfaceRef || 'a new tab'}. It reads the brief first.`);
  } catch (e) {
    say.error(e.message);
  }
}

// A failed start's command, to run by hand.
async function handoffCopy(pid, sf) {
  const say = toaster();
  const { s } = sessionAsked(pid, sf);
  const cmd = s && s.handoff && s.handoff.resumeCommand;
  if (!cmd) return;
  if (await lvCopyText(cmd)) say('Command copied. Paste it in a terminal to start the fresh session.'); else say.error('Could not copy the command.');
}

function joinNames(a) {
  return a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
}

// ------------------------------------------------------------ composer

// A file chip, as the composer shows it: the saved path, or "Saving ..."
// while it uploads, with a remove button carrying `attrs`.
function fileChip(f, attrs) {
  return `<span class="chip">${esc(f.pending ? 'Saving ' + f.name + '...' + (f.pct != null ? ` ${f.pct}%` : '') : f.short)}<button ${attrs} aria-label="Remove ${esc(f.name)}"><svg width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 2l6 6M8 2L2 8"></path></svg></button></span>`;
}

function renderChips(pid) {
  const fs = ui.files[pid] || [];
  setHtml('chips', fs.map((f, k) => fileChip(f, `data-act="unfile" data-k="${k}"`)).join(''));
  const chips = $('#chips');
  if (chips) chips.hidden = !fs.length;
  renderSendWhy();
}

// Saves files into the project's .inbox (the composer's route, its limits
// and guards), one at a time, each a chip in `list` while it saves.
async function saveToInbox(pid, files, list, redraw) {
  const say = toaster();
  for (const f of files) {
    const entry = { name: f.name || 'pasted', pending: true };
    list.push(entry);
    redraw();
    try {
      const r = await upload(`/api/inbox/${encodeURIComponent(pid)}`, f, { 'X-Filename': encodeURIComponent(f.name || 'image.png') }, (sent, total) => {
        const pct = total > 1 << 20 ? Math.floor((sent * 100) / total) : null;
        if (pct !== entry.pct) { entry.pct = pct; redraw(); }
      });
      Object.assign(entry, { pending: false, path: r.path, short: r.short });
    } catch (e) {
      const k = list.indexOf(entry);
      if (k >= 0) list.splice(k, 1);
      say.error('Could not save ' + entry.name + ': ' + e.message);
    }
    redraw();
  }
}

async function addFiles(pid, list) {
  const files = Array.from(list || []);
  if (!files.length) return;
  ui.files[pid] = ui.files[pid] || [];
  await saveToInbox(pid, files, ui.files[pid], () => renderChips(pid));
}

// The line under the box that says why Send is off (ui.sendWhy), while
// the box holds something: an empty box says it in its placeholder.
function renderSendWhy() {
  const el = $('#send-why');
  const ta = $('#compose');
  if (!el || !ta) return;
  const files = ui.sel && (ui.files[ui.sel] || []).length;
  const text = ui.sendWhy && (ta.value.trim() || files) ? ui.sendWhy : '';
  if (el.textContent !== text) el.textContent = text;
  if (el.hidden !== !text) el.hidden = !text;
}

function wireComposer(pid) {
  const ta = $('#compose');
  const box = $('#composer');
  ta.addEventListener('input', () => { ui.drafts[pid] = ta.value; renderSendWhy(); });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendCompose(); } });
  ta.addEventListener('paste', (e) => {
    const fs = Array.from((e.clipboardData && e.clipboardData.files) || []);
    if (fs.length) { e.preventDefault(); addFiles(pid, fs); }
    // A pasted path is plain text and goes through untouched.
  });
  box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('over'); });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', (e) => {
    e.preventDefault();
    box.classList.remove('over');
    const fs = e.dataTransfer && e.dataTransfer.files;
    if (fs && fs.length) addFiles(pid, fs);
    else {
      const txt = e.dataTransfer && e.dataTransfer.getData('text/plain');
      if (txt) { ta.value += (ta.value && !/\s$/.test(ta.value) ? ' ' : '') + txt; ui.drafts[pid] = ta.value; }
    }
  });
  $('#pick').addEventListener('change', (e) => { addFiles(pid, e.target.files); e.target.value = ''; });
  $('#send').addEventListener('click', sendCompose);
  $('#note').addEventListener('click', addNote);
  $('#ns').addEventListener('click', () => { ui.ns = !ui.ns; render(); });
}

async function sendCompose() {
  const say = toaster();
  const p = project(ui.sel);
  if (!p) return;
  if (ui.ns) { startSession(); return; }
  const { s } = view(p);
  // At a plan gate the composer is the gate card's free answer (not at one
  // the file alone passed: that one is confirmed or reopened first).
  if (p.planGate && !p.planGate.fileOnly && (!s || s.surfaceId === p.primary) && !(ui.files[p.id] || []).length) {
    const text = ($('#compose').value || '').trim();
    if (!text) { say.nudge('Write your answer first, or pick a choice'); return; }
    if (await planAnswer({ text })) { ui.drafts[p.id] = ''; $('#compose').value = ''; }
    return;
  }
  const fs = ui.files[p.id] || [];
  if (fs.some((f) => f.pending)) { say.nudge('Still saving a file, one moment'); return; }
  const text = ($('#compose').value || '').trim();
  if (!text && !fs.length) { say.nudge('Type something or add a file first'); return; }
  // An ask that takes words: the box's words (and files' paths) are its answer.
  if (ui.cpText) {
    const answer = [text, ...fs.map((f) => f.path)].filter(Boolean).join(' ');
    if (await answerCp(ui.cpText, { text: answer }, `Sent your answer to ${p.name}`)) { ui.drafts[p.id] = ''; ui.files[p.id] = []; $('#compose').value = ''; render(); }
    return;
  }
  if (!s) return;
  // A program in its pane (SESS-056): the words typed into the pane, then Enter.
  if (s.program) {
    if (!text) { say.nudge('Type something first'); return; }
    const btn = $('#send');
    btn.disabled = true;
    try {
      await post('/api/program/reply', { projectId: p.id, surfaceId: s.surfaceId, text });
      ui.drafts[p.id] = '';
      $('#compose').value = '';
      say(`Typed into ${s.topic}`);
    } catch (e) {
      say.error(e.message);
    } finally {
      btn.disabled = false;
      render();
    }
    return;
  }
  const btn = $('#send');
  btn.disabled = true;
  try {
    const r = await post('/api/send', { projectId: p.id, surfaceId: s.surfaceId, text, paths: fs.map((f) => f.path) });
    ui.drafts[p.id] = '';
    ui.files[p.id] = [];
    $('#compose').value = '';
    const n = fs.length;
    ui.sent[p.id] = { label: text ? (text.length > 40 ? text.slice(0, 40) + '...' : text) : `${n} file${n > 1 ? 's' : ''}`, at: Date.now(), delivered: r.delivered };
    say(`Typed into ${p.name}'s session${n ? ` with ${n} file path${n > 1 ? 's' : ''}` : ''}${r.delivered === 'now' ? '' : ', delivered after its current step'}`);
  } catch (e) {
    say.error(e.message);
  } finally {
    btn.disabled = false;
    render();
  }
}

// The New session switch on: Start session opens a new tab running Claude
// in the project's folder through Revive, with the box's words and files
// (the paths Send would type) as its first prompt. Empty, it reads the
// brief as Revive does. The selection stays on the session being watched
// until the new one shows, then moves to it (followStart).
async function startSession() {
  const say = toaster();
  const p = project(ui.sel);
  if (!p) return;
  const fs = ui.files[p.id] || [];
  if (fs.some((f) => f.pending)) { say.nudge('Still saving a file, one moment'); return; }
  const text = ($('#compose').value || '').trim();
  const { s } = view(p);
  const before = p.sessions.map((x) => x.surfaceId);
  const btn = $('#send');
  btn.disabled = true;
  try {
    const r = await post('/api/project/revive', { projectId: p.id, text, paths: fs.map((f) => f.path) });
    if (s) ui.selSession[p.id] = s.surfaceId;
    ui.drafts[p.id] = '';
    ui.files[p.id] = [];
    $('#compose').value = '';
    ui.ns = false;
    ui.starting[p.id] = { surfaceId: r.surfaceId || null, before, topic: text ? text.split('\n')[0] : 'New session', at: Date.now() };
    followStart(p.id, r, before);
    say(text || fs.length ? `Started a new session in ${p.name} with your first message` : `${r.briefStarted ? r.briefStarted + ' ' : ''}Started a new session in ${p.name} reading the brief`);
  } catch (e) {
    say.error(e.message);
  } finally {
    btn.disabled = false;
    render();
  }
}

// A checkpoint in the project's answer card (the approved card, with what a
// checkpoint adds): an ask's options and its words in the box; a command with
// Refuse and Run (the phone app asks for its fingerprint or Face ID first); a secret, a
// pick or a drive opens the app's full-screen screen for it, where the
// secret is typed on the phone's private keyboard and a pick is compared.
function cpTopHtml(p, cp) {
  const w = cp.words || {};
  const app = !!window.ravenryApp;
  const head = `<h2 style="margin: 0; font-size: 12.5px; font-weight: 600; color: var(--you); display: flex; align-items: center; gap: 7px">${stateIcon(ST.you, 'pulse')}${esc(w.top || 'Waiting on your answer')}</h2>`;
  const line = (text, cls = 't2') => (text ? `<div class="${cls}" style="font-size: 13.5px; line-height: 1.45; overflow-wrap: anywhere">${esc(text)}</div>` : '');
  const where = cp.machine || (w.machine && w.machine.remote) ? (w.machine && w.machine.here) || cp.machine : null;
  if (cp.kind === 'approve') {
    const folder = cp.cwd ? (p.folder && cp.cwd === p.folder ? p.folderShort || cp.cwd : cp.cwd.replace(/^.*\/([^/]+\/[^/]+)$/, '\u2026/$1')) : null;
    // In the phone app, its own check first: the hub's words per platform (shared/strings phone.runFirst.*).
    const first = app && w.runFirst ? w.runFirst[window.ravenryApp.platform] || w.runFirst.android || '' : '';
    const runs = [folder ? `Runs in ${folder}` : 'Runs', where ? ` on ${where}.` : '.'].join('') + (first ? ` ${first}` : '');
    return `${head}
<div style="font-size: 16px; line-height: 1.45; font-weight: 500; overflow-wrap: anywhere">${esc(cp.why || w.head || 'Run this command?')}</div>
<pre class="cpcmd">${esc(cp.command || '')}</pre>
${(w.warnings || []).map((x) => line(`${x.label || ''} ${x.text || ''}`.trim(), 'cp-warn')).join('')}
${line(runs)}
<div class="cp-row"><button class="btn" data-act="cp-refuse" data-cp="${escRaw(cp.id)}">Refuse</button><button class="btn pri" data-act="cp-run" data-cp="${escRaw(cp.id)}">Run</button></div>`;
  }
  if (cp.kind === 'ask') {
    return `${head}
<div style="font-size: 16px; line-height: 1.45; font-weight: 500; overflow-wrap: anywhere">${esc(w.head || cp.title || '')}</div>
${line(w.body)}
${recLine(w)}
${(cp.options || []).length ? `<div class="q-opts" style="display: flex; flex-wrap: wrap; gap: 8px">${cp.options.map((o, k) => `<button class="btn ${k === 0 ? 'pri' : ''}" data-act="cp-choice" data-cp="${escRaw(cp.id)}" data-k="${k}">${esc(o)}</button>`).join('')}</div>` : ''}`;
  }
  // A secret, a pick, a drive: their own screens in the app. In a browser
  // none is answered (server/person.mjs); a pick shows its pictures, each
  // opening the gallery's viewer up close (gallery.js openPick).
  const what = cp.kind === 'secret' ? 'Type it' : cp.kind === 'pick' ? 'Compare' : 'Open';
  const bw = w.board || {};
  const vs = cp.kind === 'pick' && !app ? cp.variants || [] : [];
  const tiles = vs.length ? `<div class="pk-tiles" style="grid-template-columns: repeat(${Math.min(4, vs.length)}, minmax(0, 1fr))">${vs.map((v, k) => {
    const nm = (w.variants || [])[k] || {};
    const letter = nm.letter || String(k + 1);
    // A video (or a page that holds one) shows its first frame (a picture drawn once, gallery.js frameTag) and plays in the viewer; a page, as the hub draws it.
    const src = `/api/checkpoints/${escRaw(encodeURIComponent(cp.id))}/variants/${k}`;
    // One this engine cannot decode: the still that says so (gallery.js videoCant), no play mark.
    const media = v.video ? (videoCant(v.video, v.videoType) ? cantTag(v.video, escRaw, bw.cantPlay) : `${frameTag(v.video, escRaw, v.videoType)}<span class="pk-play" aria-hidden="true"></span>`) : `<img src="${src}${v.type === 'html' ? '?as=png' : ''}" alt="" loading="lazy">`;
    return `<button class="pk-tile" data-pick-view="${escRaw(cp.id)}" data-n="${k}" aria-label="${esc(`${letter}. ${nm.name || v.label || ''}`)}">${media}<span class="pk-lt${k === recOf(w) ? ' rk' : ''}">${esc(letter)}</span></button>`;
  }).join('')}</div>` : '';
  return `${head}
<div style="font-size: 16px; line-height: 1.45; font-weight: 500; overflow-wrap: anywhere">${esc(w.head || cp.title || '')}</div>
${line(w.body)}
${recLine(w)}
${tiles}
${app ? `<div class="cp-row"><button class="btn pri" data-act="cp-open" data-cp="${escRaw(cp.id)}">${what}</button></div>` : line([vs.length ? bw.look : '', bw.elsewhere].filter(Boolean).join(' '))}`;
}

async function answerCp(id, reply, said) {
  const say = toaster();
  try {
    await post('/api/checkpoints/answer', { id, ...reply });
    say(said);
    return true;
  } catch (e) {
    say.error(e.message);
    return false;
  } finally {
    render();
  }
}

async function sendQuick(k) {
  const say = toaster();
  const p = project(ui.sel);
  if (!p) return;
  const { s, w } = view(p);
  const o = w.quick && w.quick[k];
  if (!o || !s) return;
  try {
    // A suggested answer types its text ("B", "Keep A"), its label is the button's words.
    const said = o.text || o.label;
    const r = await post('/api/send', { projectId: p.id, surfaceId: s.surfaceId, text: o.choice == null ? said : undefined, choice: o.choice });
    ui.sent[p.id] = { label: o.choice == null ? said : o.label, at: Date.now(), delivered: r.delivered };
    say(`Sent "${o.choice == null ? said : o.label}" to ${p.name}`);
    render();
    return true;
  } catch (e) {
    say.error(e.message);
  }
  render();
  return false;
}

async function addNote() {
  const say = toaster();
  const p = project(ui.sel);
  if (!p) return;
  const text = ($('#compose').value || '').trim();
  if (!text) { say.nudge('Type the note first'); return; }
  try {
    const r = await post('/api/note', { projectId: p.id, text });
    ui.drafts[p.id] = '';
    $('#compose').value = '';
    say(r.briefStarted ? `${r.briefStarted} The note is tracked there until it is fixed` : 'Note tracked in the brief until it is fixed');
  } catch (e) {
    say.error(e.message);
  }
}

// The terminal a session runs in, by name ("cmux", "iTerm2", "Rex"), for the words
// that send the user there.
function termOf(s) {
  return (s && s.termName) || boardTerm();
}

// The board's own terminal, by name: where New project, Revive and Reopen
// open their tabs ("cmux", or "iTerm2" or "Rex" when the board runs in that mode).
function boardTerm() {
  return (ui.snap && ui.snap.board && ui.snap.board.name) || 'cmux';
}

// Where Start puts a new project's first session, in words (Rex mode
// opens a Rex session named after the project).
function newPlace() {
  if (boardTerm() === 'Rex') return 'a new Rex session';
  return boardTerm() === 'cmux' ? 'a cmux workspace' : `a new ${boardTerm()} tab`;
}

// "Open in <terminal>": the shown session's own tab when it is in a
// terminal other than cmux the board can reach, else the project's cmux
// workspace as before. On a phone (the Ravenry app, or a browser that is not
// on the Mac) the tab comes forward on the Mac's screen, not the phone's, so
// the button says "Show on Mac" (2026-11-26: "is it normal I'm seeing
// Open in Ravenry on the mobile app? it's already inside no?").
const openWord = (term) => (window.ravenryApp || ui.local === false ? 'Show on Mac' : `Open in ${term}`);
function openButton(p, s, at = '') {
  const other = !!(s && s.terminal !== false && s.term && s.term !== 'cmux');
  const on = other || (boardTerm() === 'cmux' && p.workspaces.some((x) => x.open));
  // A watch-only session (another terminal, or one with no adapter) has no
  // tab this board can open, and a greyed "Open in iTerm2" over a cmux
  // session only says the wrong terminal: show no button at all.
  if (s && s.terminal === false) return '';
  if (!on && boardTerm() !== 'cmux') return '';
  return `<button class="btn sm" ${at}data-act="open" ${on ? '' : 'disabled'}>${esc(openWord(other ? s.termName : boardTerm()))}</button>`;
}

async function openInCmux(pid, sf) {
  const say = toaster();
  const { p, s } = sessionAsked(pid, sf);
  if (!p) return;
  try {
    const r = await post('/api/open', { projectId: p.id, surfaceId: s ? s.surfaceId : null });
    say(r && r.where ? `Brought ${p.name}'s ${r.where} tab forward` : `Switched cmux to ${p.name}`);
  } catch (e) {
    say.error(e.message);
  }
}

// ------------------------------------------------------------ the phone's menu
// docs/design/PhoneMenu (the mockup round of 2026-11-12, variant A, picked):
// at phone width a top bar (the Ravenry mark, Search, the menu, New project)
// and a bottom navigation bar (Projects, Ideas, Rules, Ship, Pages) with
// icons, count badges and the selected one lit. Pages is a full-screen list:
// "Your pages" (the sidebar's own, with their counts and last change) and
// "Board" (Objectives, Settings); a page opens with a back arrow and Pages
// stays lit. The menu: Open on your phone and Alerts (the Mac's), the theme
// (Light, Dark, Auto) and Settings; in the Ravenry app, This phone (its own
// settings) instead of the Mac's two.

const pv20 = (d, extra = '') => `<svg class="ic" width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
const PI = {
  projects: pv20('<rect x="2.5" y="3.5" width="15" height="5" rx="1.6"/><rect x="2.5" y="11.5" width="15" height="5" rx="1.6"/><circle cx="5.5" cy="6" r=".7" fill="currentColor"/><circle cx="5.5" cy="14" r=".7" fill="currentColor"/>'),
  objectives: pv20('<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="3.6"/><circle cx="10" cy="10" r=".9" fill="currentColor"/>'),
  ideas: pv20('<path d="M7.2 14.5h5.6M7.8 17h4.4"/><path d="M10 2.8a5 5 0 0 0-3 9c.6.5 1 1.1 1 1.9h4c0-.8.4-1.4 1-1.9a5 5 0 0 0-3-9z"/>'),
  rules: pv20('<path d="M4 3.5h9.5a2 2 0 0 1 2 2V17H6a2 2 0 0 1-2-2z"/><path d="M4 15a2 2 0 0 1 2-2h9.5M7.5 6.8h5M7.5 9.5h3.5"/>'),
  ship: pv20('<path d="M10 2.5c2.6 1.8 3.8 4.6 3.6 8.2l-1.6 2.3H8l-1.6-2.3C6.2 7.1 7.4 4.3 10 2.5z"/><circle cx="10" cy="7.7" r="1.4"/><path d="M6.4 10.7L4 13.2l.4 2.8 3-1.6M13.6 10.7l2.4 2.5-.4 2.8-3-1.6M9 15.5l1 2 1-2"/>'),
  pages: pv20('<path d="M5 2.5h6.8l3.7 3.7v11.3H5z"/><path d="M11.5 2.5v4h4M7.6 10.2h5M7.6 13.2h5"/>'),
  plans: pv20('<path d="M3.5 5l1.4 1.4L7.5 3.8M3.5 10.5l1.4 1.4 2.6-2.6M3.5 16l1.4 1.4"/><path d="M10 5.2h6.5M10 10.7h6.5M10 16.2h6.5"/>'),
  notes: pv20('<path d="M4 3.5h12v9l-4.5 4.5H4z"/><path d="M11.5 17v-4.5H16M7 7.5h6M7 10.3h3.5"/>'),
  check: pv20('<rect x="3" y="3" width="14" height="14" rx="3"/><path d="M6.6 10.2l2.3 2.3 4.6-4.8"/>'),
  phone: pv20('<rect x="5.5" y="2" width="9" height="16" rx="2.2"/><path d="M8.8 15.2h2.4"/>'),
  bell: pv20('<path d="M5 14V9a5 5 0 0 1 10 0v5l1.5 1.5h-13zM8.2 17.5a2 2 0 0 0 3.6 0"/>'),
  plus: pv20('<path d="M10 4v12M4 10h12"/>', ' stroke-width="2"'),
  gear: pv20('<path d="M15.9 8.2l2 .6v2.4l-2 .6-.5 1.1 1 1.9-1.7 1.7-1.9-1-1.1.5-.6 2H8.8l-.6-2-1.1-.5-1.9 1-1.7-1.7 1-1.9-.5-1.1-2-.6V8.8l2-.6.5-1.1-1-1.9 1.7-1.7 1.9 1 1.1-.5.6-2h2.4l.6 2 1.1.5 1.9-1 1.7 1.7-1 1.9z"/><circle cx="10" cy="10" r="2.6"/>', ' stroke-width="1.5"'),
  search: pv20('<circle cx="8.8" cy="8.8" r="5.3"/><path d="M12.8 12.8l4 4"/>'),
  back: pv20('<path d="M16 10H4.5M9.5 5l-5 5 5 5"/>', ' stroke-width="1.9"'),
  kebab: '<svg class="ic" width="22" height="22" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="10" cy="4.2" r="1.6"/><circle cx="10" cy="10" r="1.6"/><circle cx="10" cy="15.8" r="1.6"/></svg>',
  chev: pv20('<path d="M8 5l5 5-5 5"/>'),
  sun: pv20('<circle cx="10" cy="10" r="3.4"/><path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M4.7 15.3L6 14M14 6l1.3-1.3"/>'),
  moon: pv20('<path d="M15.5 12.3A6.5 6.5 0 0 1 7.7 4.5a6.5 6.5 0 1 0 7.8 7.8z"/>'),
  auto: pv20('<rect x="2.5" y="4" width="15" height="10" rx="1.8"/><path d="M7 17h6M10 14v3"/>'),
  talk: pv20('<path d="M3.5 4.5h13v9h-7l-4 3v-3h-2z"/>'),
  dots: '<svg class="ic" width="22" height="22" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="4.2" cy="10" r="1.6"/><circle cx="10" cy="10" r="1.6"/><circle cx="15.8" cy="10" r="1.6"/></svg>',
};
// A page's icon by the name its file gives (docs/PAGES.md, nav.icon).
const PAGE_ICON = { plans: PI.plans, target: PI.objectives, idea: PI.ideas, rules: PI.rules, ship: PI.ship, check: PI.check, checklist: PI.check, notes: PI.notes, note: PI.notes, bug: PI.notes };
const PN_LOGO = '<svg width="26" height="26" viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(4.77 -2.10) scale(0.8954)"><path d="M95 34 C89 28 82 24 75 23 C66 21 58 24 54 30 C50 36 46 40 40 46 C32 54 24 64 18 74 L6 92 L20 94 L28 84 C36 80 48 78 56 76 C68 72 76 62 76 52 C76 46 74 43 78 40 C84 37 90 36 95 34 Z" fill="var(--tx)"/><path d="M50 74 h5 v12 h-5 Z M60 72 h5 v14 h-5 Z M34 85 H86 a3 3 0 0 1 0 6 H34 a3 3 0 0 1 0 -6 Z" fill="var(--tx)"/><circle cx="65" cy="32" r="6.5" fill="var(--work)"/></g></svg>';

// The pages the person (or an agent) made: the sidebar's own, not the board's views.
function ownPages() {
  return ((ui.snap && ui.snap.pages) || []).filter((r) => !(OWN_VIEWS.has(r.id) && r.origin !== 'project') && r.id !== 'plans');
}
// Where a view sits in the bottom bar: the five destinations; a page, Objectives and Search under Pages.
// The bottom bar (docs/NAVIGATION.md, the navigation picture A): Desk, Talk, Ideas, More. A project's page, the
// projects' list and a session's views sit under the Desk; Talk is its own spot; Rules, Ship, Pages, a page and Search
// under More.
function navSpot(v) {
  if (v === 'desk') return dk.talk ? 'talk' : 'desk';
  if (v === 'projects' || v === 'plan' || v === 'sessions') return 'desk';
  if (v === 'ideas') return 'ideas';
  return 'more';
}
const pnBadge = (you, n) => (you ? `<span class="pn-badge you">${you}</span>` : n ? `<span class="pn-badge">${n}</span>` : '');
function pageWhen(iso) {
  const d = iso ? parseT(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400e3);
  return days <= 0 ? clock(d) : days === 1 ? 'Yesterday' : days < 7 ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] : day(d);
}

// What Talk found that waits on Ideas (the Mac's sidebar says "N from Talk"): new work not started, questions still
// open, neither struck nor parked.
function fromTalkCount() {
  const tk = (ui.snap && ui.snap.talk) || {};
  const seen = new Set();
  return [...(tk.items || []), ...(tk.past || []).flatMap((x) => x.items || [])].filter((i) => {
    if (seen.has(i.id) || i.struck || i.parked) return false;
    seen.add(i.id);
    return i.kind === 'work' ? !!i.work && !i.work.started : i.kind === 'open' ? !i.work : false;
  }).length;
}

// A session's "..." in its Live screen's and its chat's bar: its sheet (Context, Hand off now, Show on Mac, Move to
// Ravenry), as on its row of the project's page.
const sesMore = (key, name) => (key && key.indexOf('/') > 0 ? `<button class="pn-ib pp-bar-more" data-dk="pp-ses-more" data-dk-key="${escRaw(key)}" aria-haspopup="dialog" aria-label="${esc(S('pp.moreOf', { name: name || key.slice(0, key.indexOf('/')) }))}">${PI.dots}</button>` : '');
function renderPhoneNav() {
  if (!ui.snap) return;
  const v = ui.view;
  const spot = navSpot(v);
  const n = ui.snap.views || {};
  // The Desk first, its calls as the orange badge (the phone1 picture A: the
  // count moved from Projects to the Desk, which lists every call).
  const ds = [['desk', 'Desk', DI.desk, pnBadge(deskCalls(), 0)], ['talk', 'Talk', PI.talk, ''], ['ideas', 'Ideas', PI.ideas, pnBadge(fromTalkCount(), fromTalkCount() ? 0 : n.ideas)], ['more', 'More', PI.dots, '']];
  setHtml('bnav', ds.map(([k, label, ic, b]) => `<button class="pn-d${spot === k ? ' on' : ''}" data-pnav="${k}" ${spot === k ? 'aria-current="page"' : ''} aria-label="${esc(label)}"><span class="pn-pill">${ic}${b}</span><span>${esc(label)}</span></button>`).join(''));
  // The top bar: the home's, a page's (back to Pages), the Pages list's, Search's.
  const ib = (id, ic, label, cls = '', attrs = '') => `<button class="pn-ib ${cls}" ${id ? `id="${id}"` : ''} aria-label="${esc(label)}" ${attrs}>${ic}</button>`;
  const np = (label) => `<button class="pn-np" data-act="pn-new" aria-label="${esc(label)}" aria-haspopup="menu" aria-expanded="${ui.pnew ? 'true' : 'false'}">${PI.plus}</button>`;
  const more = ib('pb-more', PI.kebab, 'More', ui.pmenu ? 'hl' : '', `aria-haspopup="menu" aria-expanded="${ui.pmenu ? 'true' : 'false'}"`);
  let bar;
  const backBar = (title) => `${ib('', PI.back, 'Back', 'fg', 'data-act="pn-back"')}<span class="pn-ttl sm">${esc(title)}</span>`;
  const idea = v === 'ideas' && ui.selIdea && ideaById(ui.selIdea);
  const planning = !!(pl.pid && $('#mc').classList.contains('planning'));
  if (planning) bar = backBar(pl.draft && pl.draft.mode === 'change' ? 'Change the plan' : 'New plan');
  else if (v === 'sessions') bar = backBar('Sessions');
  else if (v === 'plan') bar = backBar('Plan');
  else if (idea) bar = backBar(idea.name || 'Idea');
  else if (v === 'desk' && dk.live) {
    // A session's Live screen (the trace picture B): back to where it was opened (its Trace, or the Desk), the project bold and the title grey under it, its chat.
    const l = dk.live;
    bar = `${ib('', PI.back, S(l.from ? 'plive.backToTrace' : 'desk.backToDesk'), 'fg', 'data-act="pn-back"')}<span class="pn-ttl sm dk-cht"><span class="a">${esc(l.projectName)}</span><span class="b">${esc(ownTitle(l.projectName, l.title))}</span></span><button class="dk-lk dk-trace" data-dk="chat" data-dk-key="${escRaw(`s:${l.key}`)}">${DI.chat}${esc(S('ptrace.chat'))}</button>${sesMore(l.key, l.title || l.projectName)}`;
  } else if (v === 'desk' && dk.trace) {
    // A session's Trace (the trace picture A): back to the Desk, the project bold and the title grey under it, its chat.
    const tr = dk.trace;
    bar = `${ib('', PI.back, S('desk.backToDesk'), 'fg', 'data-act="pn-back"')}<span class="pn-ttl sm dk-cht"><span class="a">${esc(tr.projectName)}${machineTag(tr.machine, S, tr.machineKind)}</span><span class="b">${esc(ownTitle(tr.projectName, tr.title))}</span></span><button class="dk-lk dk-trace" data-dk="chat" data-dk-key="${escRaw(`s:${tr.key}`)}">${DI.chat}${esc(S('ptrace.chat'))}</button>`;
  } else if (v === 'desk' && dk.chat) {
    // A session's chat (the phone1 picture A, its third frame): back to the Desk, the session, Trace.
    const c = dk.chat;
    bar = `${ib('', PI.back, S('desk.backToDesk'), 'fg', 'data-act="pn-back"')}<span class="pn-ttl sm dk-cht"><span class="a">${esc(c.projectName)}${machineTag(c.machine || (chatRow(c) || {}).machine, S, c.machineKind || (chatRow(c) || {}).machineKind, (chatRow(c) || {}).away || c.away || null)}${c.work ? '' : `<span class="dk-tag dash">${esc(S('desk.sessionTag'))}</span>`}</span><span class="b">${esc(ownTitle(c.projectName, c.title))}</span></span>${c.trace ? `<a class="dk-lk dk-trace" href="${escRaw(c.trace)}">${DI.trace}${esc(S('desk.trace'))}</a>` : ''}${sesMore(c.key, c.title || c.projectName)}`;
  } else if (v === 'desk' && dk.proof) {
    // A proof full screen (the checker picture C): back to the Desk, the project bold and "Proof 1 of 3" under it, Trace.
    const w = deskProofWork();
    const s0 = w && (w.sessions || []).find((x) => x.mine && x.shown);
    bar = `${ib('', PI.back, S('desk.backToDesk'), 'fg', 'data-act="pn-back"')}<span class="pn-ttl sm dk-cht"><span class="a">${esc(w ? w.projectName : '')}</span><span class="b">${esc(w ? S('desk.proofOfN', { n: dk.proof.i + 1, of: frozenChecks(w).length }) : '')}</span></span>${s0 ? `<a class="dk-lk dk-trace" href="${escRaw(traceHref(w.project, s0.surfaceId))}">${DI.trace}${esc(S('desk.trace'))}</a>` : ''}`;
  } else if (v === 'desk' && dk.talk) {
    // Talk (the talk1 phone picture C): back to the Desk, "Talk" with what it made under it, End talk while one is open.
    const tk = ui.snap.talk || null;
    bar = `${ib('', PI.back, S('desk.backToDesk'), 'fg', 'data-act="pn-back"')}<span class="pn-ttl sm dk-cht"><span class="a">${esc(S('talk.title'))}</span><span class="b">${esc(talkSub(tk, S))}</span></span>${tk && tk.open ? `<button class="dk-lk tk-endlk" data-tk="end">${esc(S('talk.endTalk'))}</button>` : ''}`;
  } else if (v === 'desk' && dk.project) {
    // A project's page (the navigation picture A): back to the Desk, the project's name bold and "Back to the Desk" under it.
    const p = project(dk.project.id);
    bar = `${ib('', PI.back, S('desk.backToDesk'), 'fg', 'data-act="pn-back"')}<span class="pn-ttl sm dk-cht pp-ttl"><span class="a">${esc((p && p.name) || dk.project.id)}</span><span class="b">${esc(S('desk.backToDesk'))}</span></span>`;
  } else if (v === 'desk' && dk.one) {
    // A notification's call alone (the notification picture A): "< Desk", "1 of 9 calls", the next call's arrow.
    bar = oneBarHtml(dk.one, deskOpts(), 'data-act="pn-back"');
  } else if (v === 'desk') bar = `<span class="pn-ttl">${PN_LOGO}<span class="pn-word">Desk</span></span>${connChip()}${ib('', PI.search, 'Search', '', 'data-act="pn-search"')}${np(S('pstart.plus'))}`;
  else if (v === 'more') bar = `<span class="pn-ttl">${esc('More')}</span>`;
  else if (v === 'ideas') bar = `<span class="pn-ttl id-bt">${PI.ideas}<span class="pn-word">${esc(S('ideas.title'))}</span></span>${ib('', PI.search, S('ideas.search'), ui.idQ != null ? 'hl' : '', 'data-id-act="search"')}<button class="pn-np" data-id-act="new" aria-label="${escRaw(S('ideas.new'))}">${PI.plus}</button>`;
  else if (v === 'rules') bar = `${ib('', PI.back, 'Back to More', 'fg', 'data-act="pn-back"')}<span class="pn-ttl sm">${esc(S('rules.title'))}</span><span class="pn-sp"></span>${ib('', PI.search, S('rules.search'), ui.rlQ != null ? 'hl' : '', 'data-rl="search"')}<button class="pn-np" data-rl="add" aria-label="${escRaw(S('rules.addRule'))}">${PI.plus}</button>`;
  else if (v === 'ship') bar = `${ib('', PI.back, 'Back to More', 'fg', 'data-act="pn-back"')}<span class="pn-ttl sm">${esc('Ship')}</span>`;
  else if (v === 'projects') bar = `${ib('', PI.back, S('desk.backToDesk'), 'fg', 'data-act="pn-back"')}<span class="pn-ttl sm">${esc('Projects')}</span>${np(S('pstart.plus'))}`;
  else if (v === 'search') bar = `${ib('', PI.back, 'Back', 'fg', 'data-act="pn-back"')}<input id="pn-q" class="pn-q" type="search" placeholder="Search projects and pages" autocomplete="off" value="${escRaw(ui.pnq || '')}">`;
  else if (v === 'pages') bar = `${ib('', PI.back, 'Back to More', 'fg', 'data-act="pn-back"')}<span class="pn-ttl sm">${esc('Pages')}</span>${ib('', PI.search, 'Search', '', 'data-act="pn-search"')}`;
  else if (v.startsWith('page/') || v === 'objectives') {
    const row = ((ui.snap.pages) || []).find((r) => 'page/' + r.key === v);
    bar = `${ib('', PI.back, 'Back to Pages', 'fg', 'data-act="pn-back"')}<span class="pn-ttl sm">${esc(v === 'objectives' ? 'Objectives' : row ? row.label : 'Page')}</span>${more}`;
  } else bar = `<span class="pn-ttl">${PN_LOGO}<span class="pn-word">Ravenry</span></span>${connChip()}${ib('', PI.search, 'Search', '', 'data-act="pn-search"')}${more}${v === 'projects' ? np(S('pstart.plus')) : ''}`;
  setHtml('pbar', bar);
  // The Ravenry app at the board's wide width (an iPad, 2026-11-15): the
  // connection chip beside the name, and its own settings (This iPad, the
  // phone menu's item) among the tools. A browser: neither.
  const inApp = !!window.ravenryApp;
  setHtml('cx-wide', inApp ? connChip(true) : '');
  setHtml('app-wide', inApp ? `<button class="icon-btn" data-act="pn-app" aria-label="${esc(thisDevice())}" title="${esc(thisDevice())}"><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="4" y="1.5" width="8" height="13" rx="2"></rect><path d="M7 12h2" stroke-linecap="round"></path></svg></button>` : '');
  // The home's bar (B, picked 2026-11-12): its sizes make room for the word beside the chip at 360 px.
  $('#pbar').classList.toggle('home', !!$('#pbar .pn-word'));
  fitBar();
  $('#mc').classList.toggle('pn-sub', v === 'ideas' || v === 'pages' || v === 'more' || v === 'rules' || v === 'ship' || v === 'search' || v.startsWith('page/') || v === 'objectives' || v === 'sessions' || v === 'plan' || !!idea || (v === 'desk' && (!!dk.chat || !!dk.trace || !!dk.live || !!dk.proof || !!dk.one || !!dk.talk || !!dk.project)));
  $('#pbar').classList.toggle('one', v === 'desk' && !!dk.one && !dk.chat && !dk.trace && !dk.live && !dk.proof && !dk.talk);
  $('#mc').classList.toggle('dk-on', v === 'desk');
  $('#mc').classList.toggle('pn-idea', !!idea);
  renderPhoneMenu();
}

function renderPhoneMenu() {
  // The top bar's +: New session or New project (the phone's sessions, below).
  if (ui.pnew) { setHtml('pmenu', psNewMenuHtml()); return; }
  if (!ui.pmenu) { setHtml('pmenu', ''); return; }
  const app = !!window.ravenryApp;
  const local = ui.local === true;
  const alertsOn = $('#alerts') && $('#alerts').getAttribute('aria-pressed') === 'true';
  const ch = ui.themeChoice || ui.theme;
  const seg = [['light', 'Light', PI.sun], ['dark', 'Dark', PI.moon], ['auto', 'Auto', PI.auto]].map(([k, l, ic]) => `<button class="pn-seg${ch === k ? ' on' : ''}" data-theme-pick="${k}" aria-pressed="${ch === k}">${ic}${l}</button>`).join('');
  setHtml('pmenu', `<div class="pn-scrim" data-act="pn-menu-close"></div><div class="pn-menu" role="menu">
${local ? `<button class="pn-mi" role="menuitem" data-act="pn-phone">${PI.phone}<span>Open on your phone</span></button>
<button class="pn-mi" role="menuitemcheckbox" aria-checked="${alertsOn}" data-act="pn-alerts">${PI.bell}<span class="sp">Alerts</span><span class="pn-tg${alertsOn ? ' on' : ''}"></span></button><div class="pn-div"></div>` : ''}
<div class="pn-mh">Theme</div><div class="pn-seg3" role="group" aria-label="Theme">${seg}</div><div class="pn-div"></div>
${app ? `<button class="pn-mi" role="menuitem" data-act="pn-app">${PI.phone}<span>${esc(thisDevice())}</span></button>` : ''}
<button class="pn-mi" role="menuitem" data-act="pn-settings">${PI.gear}<span>Settings</span></button></div>`);
}

// ------------------------------------------------------------ the iPad sideways
// The Mac carried over (docs/NAVIGATION.md, "The iPad"; pad-view.js draws it): the sidebar on the left, the top bar
// with the page's name and the Desk's counts, the middle (the Desk, a project's page, Talk, Ideas, Rules, Ship, Pages)
// and a session as the panel on the right. Rotated upright (or in Split View) the phone's board, the same state:
// what was open stays open (layoutNow).
const pad = { idleOpen: false, was: null, deskY: 0 };
// Its words before the hub's have come (loadPsWords): never a key on the screen.
const PAD_EN = { 'nav.desk': 'Desk', 'nav.talk': 'Talk', 'nav.ideas': 'Ideas', 'nav.rules': 'Rules', 'nav.ship': 'Ship', 'nav.pages': 'Pages', 'nav.projects': 'Projects', 'nav.needsYou': 'Projects · needs you', 'nav.working': 'Working', 'nav.waiting': 'Waiting on others', 'nav.idle': 'Idle', 'nav.newProject': 'New project', 'nav.aProject': 'a project', 'nav.fromTalk': '{n} from Talk', 'nav.pageCount': '{n} {what}', 'nav.waitingShort': 'waiting', 'desk.working': 'working', 'desk.nWorking': '{n} working', 'desk.callsWait': '{n} calls wait for you', 'desk.callWaits': '1 call waits for you', 'desk.newWork': 'New work', 'desk.chatTab': 'Chat', 'pp.ssLive': 'Live screen', 'desk.trace': 'Trace', 'desk.closeDetail': 'Close', 'desk.contextFootOnly': 'Context {pct}%', 'desk.sessionTag': 'session', 'desk.awayAsleepShort': 'asleep', 'desk.awaySilentShort': 'no answer' };
const SW = (k, v) => fill(PS_WORDS[k] != null ? PS_WORDS[k] : PAD_EN[k] || k, v);
function padOn() {
  if (ui.view === 'desk') return dk.talk ? 'talk' : dk.project ? `project:${dk.project.id}` : 'desk';
  if (ui.view === 'ideas' || ui.view === 'rules' || ui.view === 'ship') return ui.view;
  if (ui.view === 'pages' || ui.view.startsWith('page/')) return 'pages';
  return '';
}
function padSideModel(m) {
  const S_ = SW;
  const pageRow = (key) => (ui.snap.pages || []).find((r) => r.key === key || r.id === key);
  const countOf = (key) => { const r = pageRow(key); return r && r.number ? (r.countLabel ? S_('nav.pageCount', { n: r.number, what: r.countLabel }) : String(r.number)) : ''; };
  const calls = m.counts.calls;
  const lead = (ui.snap.talk || {}).lead || null;
  const ft = fromTalkCount();
  const added = ownPages().length;
  const pages = [
    { key: 'desk', name: S_('nav.desk'), icon: DI.desk, count: calls ? String(calls) : '', cls: 'you b' },
    { key: 'talk', name: S_('nav.talk'), icon: PI.talk, count: lead ? `<i class="tk-d f-${famOf(lead.family)}"></i>${esc(lead.name || '')}` : '', cls: 'tk' },
    { key: 'ideas', name: S_('nav.ideas'), icon: PI.ideas, count: ft ? esc(S_('nav.fromTalk', { n: ft })) : esc(countOf('ideas')), cls: ft ? 'ft b' : '' },
    { key: 'rules', name: S_('nav.rules'), icon: PI.rules, count: esc(countOf('rules')) },
    { key: 'ship', name: S_('nav.ship'), icon: PI.ship, count: esc(countOf('ship')) },
    { key: 'pages', name: S_('nav.pages'), icon: PI.pages, count: added ? String(added) : '' },
  ];
  // The projects as the Mac's sidebar groups them: Needs you (their calls), Working, Waiting on others, then Idle
  // (folded under its head while others show, the project shown keeping its row).
  const ps = (ui.snap.projects || []).filter((p) => !p.loose && !p.cpOnly);
  const n = new Map();
  for (const c of m.calls || []) if (c.project) n.set(c.project, (n.get(c.project) || 0) + 1);
  const byName = (a, b) => a.name.localeCompare(b.name);
  const you = ps.filter((p) => n.get(p.id) || p.state === 'you').sort((a, b) => (n.get(b.id) || 0) - (n.get(a.id) || 0) || byName(a, b));
  const rest = ps.filter((p) => !you.includes(p));
  const work = rest.filter((p) => p.state === 'work').sort(byName);
  const wait = rest.filter((p) => p.state === 'wait').sort(byName);
  const idle = rest.filter((p) => p.state !== 'work' && p.state !== 'wait').sort((a, b) => newestFirst(a.since, b.since) || byName(a, b));
  const awayW = (p) => (p.away && p.away.how ? S_(p.away.how === 'asleep' ? 'desk.awayAsleepShort' : 'desk.awaySilentShort') : '');
  const groups = [];
  if (you.length) groups.push({ head: S_('nav.needsYou'), rows: you.map((p) => ({ id: p.id, name: p.name, dot: 'you', right: String(Math.max(1, n.get(p.id) || 0)), cls: 'you' })) });
  if (work.length) groups.push({ head: S_('nav.working'), rows: work.map((p) => ({ id: p.id, name: p.name, dot: awayW(p) ? `away ${p.away.how}` : 'work', right: awayW(p) || S_('desk.working'), cls: awayW(p) ? '' : 'work' })) });
  if (wait.length) groups.push({ head: S_('nav.waiting'), rows: wait.map((p) => ({ id: p.id, name: p.name, dot: 'wait', right: S_('nav.waitingShort'), cls: 'wait' })) });
  if (idle.length) {
    const fold = groups.length ? { open: pad.idleOpen, n: idle.length } : null;
    const shown = fold && !pad.idleOpen ? idle.filter((p) => dk.project && dk.project.id === p.id) : idle;
    groups.push({ head: S_('nav.idle'), fold, rows: shown.map((p) => ({ id: p.id, name: p.name, dot: 'idle', right: p.since ? deskSpan(p.since) || '' : '', cls: '' })) });
  }
  // The first group's head says these are the projects ("Projects · needs you").
  if (groups.length && groups[0].head !== S_('nav.needsYou')) groups[0].head = `${S_('nav.projects')} · ${groups[0].head}`;
  return { on: padOn(), pages, groups, newProject: S_('nav.newProject'), device: thisDevice(), menuOpen: !!ui.pmenu, pagesLabel: S_('nav.pages'), projectsLabel: S_('nav.projects'), empty: '' };
}
function padHeadModel(m) {
  const on = padOn();
  const c = m.counts;
  const p = on.startsWith('project:') ? project(on.slice(8)) : null;
  const pageRow = ui.view.startsWith('page/') ? (ui.snap.pages || []).find((r) => 'page/' + r.key === ui.view) : null;
  const title = p ? p.name : on === 'talk' ? SW('nav.talk') : on === 'desk' ? SW('nav.desk') : pageRow ? pageRow.label : on ? SW(`nav.${on}`) : ui.view === 'sessions' ? 'Sessions' : SW('nav.desk');
  // The plan usage's tightest window (the plan usage picture A's chip): its percent, the assistant and the window.
  let usage = null;
  for (const a of ((ui.snap.usage || {}).assistants || [])) for (const w of a.windows || []) if (!usage || w.percent > usage.pct) usage = { pct: w.percent, words: `${a.name}, ${w.short}` };
  const working = c.working ?? c.moving;
  // New work: on a project's page, its New work (the plan drafted with the person); else the phone's +, New session or
  // New project.
  const pw = p && briefable(p) && !p.plan ? `data-act="plan-new" data-pid="${escRaw(p.id)}"` : `data-act="pn-new" aria-haspopup="menu" aria-expanded="${ui.pnew ? 'true' : 'false'}"`;
  return { logo: PN_LOGO, title, sub: p ? SW('nav.aProject') : '', conn: connChip(true), usage, working, workingWords: SW('desk.nWorking', { n: working }), calls: c.calls, callsWords: c.calls === 1 ? SW('desk.callWaits') : SW('desk.callsWait', { n: c.calls }), newWork: SW('desk.newWork'), newWorkAttrs: pw };
}
function renderPad() {
  if (!padA() || !ui.snap) { if (ui.html['ipd-side']) { setHtml('ipd-side', ''); setHtml('ipd-head', ''); } return; }
  const m = deskNow();
  // The sidebar keeps where it was scrolled, and the focus on its row.
  const f = document.activeElement && document.activeElement.closest && document.activeElement.closest('#ipd-side [data-ipd]');
  const fk = f ? `${f.dataset.ipd}|${f.dataset.ipdId || ''}` : null;
  setHtml('ipd-side', padSideHtml(padSideModel(m)));
  setHtml('ipd-head', padHeadHtml(padHeadModel(m)));
  if (fk) { const [a, id] = fk.split('|'); const b = document.querySelector(`#ipd-side [data-ipd="${CSS.escape(a)}"]${id ? `[data-ipd-id="${CSS.escape(id)}"]` : ''}`); if (b && b !== document.activeElement) b.focus(); }
  // What the top bar covers, for the Desk's jumps and its seen cards (deskScrollTo, deskSeenWatch).
  const h = $('#ipd-head');
  if (h) document.documentElement.style.setProperty('--ipd-head-h', `${Math.round(h.getBoundingClientRect().height)}px`);
}
// What covers the top of the middle: the iPad's top bar sideways, else the Desk's count chips held at the top.
function deskTopCover() {
  if (padA()) { const h = $('#ipd-head'); return h ? Math.max(0, Math.round(h.getBoundingClientRect().bottom)) : 0; }
  const sum = document.querySelector('#dk .dk-sum');
  return sum ? sum.getBoundingClientRect().height : 0;
}
// The Desk, from the sidebar or the top bar: whatever was over it in the middle (Talk, a call alone, a project's page,
// a proof, the day's Activity) closes; a session in the panel stays.
function padDesk() {
  if (ui.view !== 'desk') setView('desk');
  if (dk.talk) closeDeskTalk();
  if (dk.proof) closeDeskProof();
  if (dk.one) closeDeskOne();
  if (dk.project) closeDeskProject();
  if (dk.activity) { dk.activity = false; render(); }
}
function padClose() {
  dk.sheet = null;
  dk.chat = null; dk.trace = null; dk.live = null;
  history.replaceState(null, '', deskUnder());
  render();
}
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('[data-ipd]');
  if (!a || !padA()) return;
  const k = a.dataset.ipd;
  if (k === 'desk') { padDesk(); window.scrollTo(0, 0); }
  else if (k === 'talk') { if (ui.view !== 'desk') setView('desk', { push: false }); dk.one = null; dk.proof = null; if (!dk.talk) openDeskTalk(); }
  else if (k === 'ideas' || k === 'rules' || k === 'ship' || k === 'pages') setView(k);
  else if (k === 'project') openProjectPage(a.dataset.ipdId);
  else if (k === 'new-project') openModal({ mode: 'new' });
  else if (k === 'idle') { pad.idleOpen = !pad.idleOpen; renderPad(); }
  else if (k === 'menu') { ui.pmenu = !ui.pmenu; ui.pnew = false; renderPhoneNav(); renderPad(); }
  else if (k === 'jump') { const to = a.dataset.ipdTo; const there = ui.view === 'desk' && !dk.talk && !dk.project && !dk.one && !dk.proof && !dk.activity; if (!there) padDesk(); requestAnimationFrame(() => deskJump(to)); }
  else if (k === 'close') padClose();
  else if (k === 'tab') {
    const key = a.dataset.ipdKey;
    const t = a.dataset.ipdTab;
    if (t === 'chat' && !dk.chat) openDeskChat(`s:${key}`);
    else if (t === 'live' && !dk.live) openDeskLive(key);
    else if (t === 'trace' && !dk.trace) openDeskTrace(key);
  }
});
// The layout follows the room the app gives the board, live (a rotation, Split View, the app telling its form after
// the board's first draw): sideways the iPad's own, else the phone's (or a browser's own wide board). What was open
// stays open: a session in the panel becomes the phone's page over the Desk, at its foot, and back.
function layoutNow() {
  const a = padA();
  if (pad.was === a) return;
  const was = pad.was;
  pad.was = a;
  $('#mc').classList.toggle('ipd', a);
  document.documentElement.classList.toggle('ipd-on', a);
  // The first look (the page loading): its address decides, read for either layout (deskNav).
  if (was === null) return;
  const side = ui.view === 'desk' && (dk.chat || dk.trace || dk.live);
  ui.pmenu = false;
  ui.pnew = false;
  if (a) {
    // From the wide board's first draw (the form told late), the phone's All N, More or Search: their place here.
    if (ui.view === 'projects' || ui.view === 'plan' || ui.view === 'more' || ui.view === 'search') {
      const h = decodeURIComponent(location.hash.slice(1));
      const ask = ui.wantSession ? ui.wantSession.pid : ui.view === 'projects' && h && !h.startsWith('/') ? h : null;
      if (ui.wantSession) { ui.wantChat = { ...ui.wantSession, at: Date.now() }; ui.wantSession = null; }
      if (ask && (!ui.snap || project(ask))) openProjectPage(ask, { pick: false });
      else setView('desk');
    }
    ui.built = null;
    render();
    if (side) { window.scrollTo(0, dk.scrollY || 0); requestAnimationFrame(() => pane.foot()); }
  } else {
    // Upright: the Desk under a session was where the panel left it.
    if (side) dk.scrollY = pad.deskY;
    ui.built = null;
    render();
    if (side) requestAnimationFrame(() => pane.foot());
  }
}
window.addEventListener('scroll', () => { if (padA()) pad.deskY = window.scrollY; }, { passive: true });
PHONE_NAV.addEventListener('change', layoutNow);
new MutationObserver(layoutNow).observe(document.documentElement, { attributes: true, attributeFilter: ['data-form'] });

function renderPagesList() {
  buildView('pages', '<div class="pn-scr" id="pn-pages"></div>');
  const rows = ownPages();
  const li = (attrs, ic, t1, t2, right) => `<button class="pn-li" ${attrs}><span class="pn-lic">${ic}</span><span class="pn-tx"><span class="pn-t1">${esc(t1)}</span>${t2 ? `<span class="pn-t2">${esc(t2)}</span>` : ''}</span><span class="pn-tm">${right || ''}</span>${PI.chev.replace('class="ic"', 'class="ic pn-chev"')}</button>`;
  const own = rows.map((r) => li(`data-view="page/${escRaw(r.key)}"`, PAGE_ICON[r.icon] || PI.notes, r.label, [r.number != null && r.countLabel ? `${r.number} ${r.countLabel}` : '', r.project ? r.project : ''].filter(Boolean).join(', '), `${esc(pageWhen(r.changed))}${r.number ? `<span class="pn-badge">${r.number}</span>` : ''}`)).join('');
  const objs = (ui.snap.projects || []).reduce((a, p) => a + objectivesOf(p).length, 0);
  // Settings is the menu's alone (docs/PHONE.md, The way back), not a page.
  // Objectives retired (step 6): each project's page holds its own.
  setHtml('pn-pages', `<div class="pn-h">Your pages</div><div class="pn-card">${own || '<div class="pn-empty">No pages yet. An agent or you can add one: docs/PAGES.md.</div>'}</div>`);
}

// More (docs/NAVIGATION.md, the navigation picture A): Rules, Ship and Pages, then what the menu held: Open on your
// phone and Alerts (the Mac's board), the theme, This phone and Settings.
function renderMore() {
  buildView('more', '<div class="pn-scr" id="pn-more"></div>');
  const n = ui.snap.views || {};
  const li = (attrs, ic, t1, t2, right) => `<button class="pn-li" ${attrs}><span class="pn-lic">${ic}</span><span class="pn-tx"><span class="pn-t1">${esc(t1)}</span>${t2 ? `<span class="pn-t2">${esc(t2)}</span>` : ''}</span><span class="pn-tm">${right || ''}</span>${PI.chev.replace('class="ic"', 'class="ic pn-chev"')}</button>`;
  const pageRow = (key) => (ui.snap.pages || []).find((r) => r.key === key);
  const sub = (key) => { const r = pageRow(key); return r && r.number ? `${r.number}${r.countLabel ? ` ${r.countLabel}` : ''}` : ''; };
  const pages = ownPages().length;
  const app = !!window.ravenryApp;
  const local = ui.local === true;
  const alertsOn = $('#alerts') && $('#alerts').getAttribute('aria-pressed') === 'true';
  const ch = ui.themeChoice || ui.theme;
  const seg = [['light', 'Light', PI.sun], ['dark', 'Dark', PI.moon], ['auto', 'Auto', PI.auto]].map(([k, l, ic]) => `<button class="pn-seg${ch === k ? ' on' : ''}" data-theme-pick="${k}" aria-pressed="${ch === k}">${ic}${l}</button>`).join('');
  setHtml('pn-more', `<div class="pn-card">${li('data-view="rules" data-more="rules"', PI.rules, 'Rules', sub('rules'), n.rules ? `<span class="pn-badge">${n.rules}</span>` : '')}${li('data-view="ship" data-more="ship"', PI.ship, 'Ship', sub('ship'), '')}${li('data-view="pages" data-more="pages"', PI.pages, 'Pages', pages ? S('nav.morePages', { n: pages }) : '', '')}</div>
${local ? `<div class="pn-card"><button class="pn-li" data-act="pn-phone" data-more="phone"><span class="pn-lic">${PI.phone}</span><span class="pn-tx"><span class="pn-t1">Open on your phone</span></span></button><button class="pn-li" data-act="pn-alerts" data-more="alerts" aria-pressed="${alertsOn}"><span class="pn-lic">${PI.bell}</span><span class="pn-tx"><span class="pn-t1">Alerts</span></span><span class="pn-tg${alertsOn ? ' on' : ''}"></span></button></div>` : ''}
<div class="pn-h">Theme</div><div class="pn-card pn-more-seg"><div class="pn-seg3" role="group" aria-label="Theme">${seg}</div></div>
<div class="pn-card">${app ? `<button class="pn-li" data-act="pn-app" data-more="app"><span class="pn-lic">${PI.phone}</span><span class="pn-tx"><span class="pn-t1">${esc(thisDevice())}</span></span>${PI.chev.replace('class="ic"', 'class="ic pn-chev"')}</button>` : ''}<button class="pn-li" data-act="pn-settings" data-more="settings"><span class="pn-lic">${PI.gear}</span><span class="pn-tx"><span class="pn-t1">${esc('Settings')}</span></span>${PI.chev.replace('class="ic"', 'class="ic pn-chev"')}</button></div>`);
}

function renderSearch() {
  if (buildView('search', '<div class="pn-scr" id="pn-res"></div>')) setTimeout(() => { const q = $('#pn-q'); if (q) q.focus(); }, 50);
  const q = (ui.pnq || '').trim().toLowerCase();
  const ps = (ui.snap.projects || []).filter((p) => !q || p.name.toLowerCase().includes(q) || (p.folderShort || '').toLowerCase().includes(q));
  const pages = [...viewTabs().filter((t) => t.k !== 'projects').map((t) => ({ k: t.k, label: t.label })), { k: 'pages', label: 'Pages' }].filter((t) => !q || t.label.toLowerCase().includes(q));
  const row = (attrs, ic, t1, t2) => `<button class="pn-li" ${attrs}><span class="pn-lic">${ic}</span><span class="pn-tx"><span class="pn-t1">${esc(t1)}</span>${t2 ? `<span class="pn-t2">${esc(t2)}</span>` : ''}</span>${PI.chev.replace('class="ic"', 'class="ic pn-chev"')}</button>`;
  setHtml('pn-res', `${ps.length ? `<div class="pn-h">Projects</div><div class="pn-card">${ps.slice(0, 40).map((p) => row(`data-pn-project="${escRaw(p.id)}"`, PI.projects, p.name, `${ST[p.state] ? ST[p.state].word : ''}${p.machine ? ', on ' + p.machine : ''}`)).join('')}</div>` : ''}
${pages.length ? `<div class="pn-h">Views and pages</div><div class="pn-card">${pages.map((t) => row(`data-view="${escRaw(t.k)}"`, t.k.startsWith('page/') ? PI.notes : PI[t.k] || PI.pages, t.label, '')).join('')}</div>` : ''}
${!ps.length && !pages.length ? `<div class="pn-h" style="font-weight: 500">Nothing matches "${esc(ui.pnq)}"</div>` : ''}`);
}

document.addEventListener('input', (e) => { if (e.target.id === 'pn-q') { ui.pnq = e.target.value; renderSearch(); } });

// ------------------------------------------------------------ the Desk
// The phone's calls queue and Accept (docs/DIRECTION.md phase 1; docs/
// FEATURES.md DESK-011; the phone1 picture A, picked 2026-11-28: "One
// scrolling list like the Mac Desk; the top counts jump to their section.
// Everything by scrolling."). The first destination of the bottom bar, its
// calls the orange badge; the first tab at the board's wide width, where
// it lays out in two columns (a foldable phone opened, an iPad). What it shows and
// draws: public/desk-view.js. Each call is answered in place through the
// routes the Mac Desk uses; a session's chat opens as bubbles (GET
// /api/desk/chat, the person's only: a paired phone is the person).
const dk = {
  sent: {},          // a call's key -> { mark, project, title, what, at }: answered from here, one line
  busy: new Set(),   // the keys being sent
  drafts: {},        // a field's key -> its words
  want: null,        // the call a link asks for (#/desk/<key>), found at the next draw
  one: null,         // a notification's call shown alone: { key, walk, note } (public/desk-view.js oneStep)
  stale: false,      // a draw held while a field has the focus
  chat: null,        // the session's chat shown: { key, pid, sf, projectName, title, work, trace, older, items, before, loading, error, last, at }
  trace: null,       // the session's Trace shown: { key, pid, sf, projectName, title, plan, work, calls, before, more, first, reply, running, live, open, whole, loading, at }
  live: null,        // the session's Live screen shown: { key, pid, sf, projectName, title, from (its Trace and where it was), text, pending, ver, ... }
  scrollY: 0,        // where the Desk was when its chat opened
  sheet: null,       // a session's sheet open (its row's or its bar's "..."): { key: '<project>/<tab>', from }
  proof: null,       // a proof shown full screen: { work, i } (public/proof-view.js)
  photos: {},        // a proof's photo saved for the person's word: key -> { name, path, saving }
  output: {},        // a proof's whole output read: id -> { text, cut, loading }
  talk: null,        // Talk shown (public/talk-view.js): { tab: 'out'|'talk', hit (the reply an item jumped to), more (the item whose ⋯ is open), editing, sheet: null|'model'|'end', fresh }
  accOpen: new Set(), // the Ready to accept cards opened in place, by piece of work (desk-view.js readyStepsCard)
  doneOpen: false, // Done today opened (desk-view.js): folded on every load, never kept
  restOpen: false, // Idle opened (desk-view.js), as Done today
  confirm: new Set(), // a card's confirm open: 'rollback:<work>' (Roll back), 'wt-remove:<work>' (Remove its worktree)
  editing: new Set(), // a worker's request whose command is being edited (Edit, then allow): the call's key
  held: new Set(),    // calls seen here and looked at still (deskSeenWatch): full where they are until left
  opened: new Set(),  // calls seen before, opened again here: full among the seen ones until left or folded
  seenSent: {},       // a call's key -> the mark told to the hub as seen from here
  where: '',          // what the Desk shows ('list', 'one:<key>', else another page): a change leaves every call looked at
  project: null,      // a project's page shown (docs/NAVIGATION.md): { id, page (GET /api/project/page), at, doneAll }
};
// Where a session's Chat, Trace or Live screen scrolls: the window, as it fills the phone's screen; the iPad sideways,
// its own body in the panel beside the Desk, which keeps the window (pad-view.js).
function paneEl() {
  if (!padA() || ui.view !== 'desk' || dk.proof || dk.talk) return null;
  return (dk.live && document.getElementById('dk-ls-body')) || (dk.trace && document.getElementById('dk-tr-body')) || (dk.chat && document.getElementById('dk-ch')) || null;
}
const pane = {
  y() { const e = paneEl(); return e ? e.scrollTop : window.scrollY; },
  h() { const e = paneEl(); return e ? e.scrollHeight : document.documentElement.scrollHeight; },
  view() { const e = paneEl(); return e ? e.clientHeight : window.innerHeight; },
  atFoot() { return pane.view() + pane.y() >= pane.h() - 40; },
  to(y) { const e = paneEl(); if (e) e.scrollTop = y; else window.scrollTo(0, y); },
  foot() { pane.to(pane.h()); },
};
// A pick's video on a Desk tile (desk-view.js variantMedia): its still, drawn once on the page, with the play mark;
// one this engine cannot decode, the still that says so.
const deskVideo = (url, type) => (videoCant(url, type) ? cantTag(url, escRaw) : `${frameTag(url, escRaw, type)}<span class="pk-play" aria-hidden="true"></span>`);
const deskOpts = () => ({ t: S, now: Date.now(), updates: nt.chipHtml(dk.activity), finished: finishedWords, inApp: !!window.ravenryApp, busy: dk.busy, drafts: dk.drafts, photos: dk.photos, confirm: dk.confirm, accOpen: dk.accOpen, doneOpen: dk.doneOpen, restOpen: dk.restOpen, editing: dk.editing, video: deskVideo, checkerOn: !!(ui.snap && ui.snap.checker && ui.snap.checker.on) });
const deskNow = () => deskModel(ui.snap, { sent: dk.sent, held: dk.held, opened: dk.opened });
function deskCalls() { return ui.snap ? deskNow().counts.calls : 0; }

function renderDesk() {
  buildView('desk', '<div class="dk" id="dk"></div><div class="dk-chat" id="dk-chat" hidden><div class="ch-hw" id="dk-ch-head"></div><div class="ch" id="dk-ch"></div><div class="ch-foot" id="dk-ch-foot"></div></div><div class="dk-tr" id="dk-tr" hidden><div class="ch-hw tr-hw" id="dk-tr-head"></div><div class="tr-top" id="dk-tr-st"></div><div class="tr-scroll" id="dk-tr-body"></div></div><div class="dk-ls" id="dk-ls" hidden><div class="ch-hw tr-hw" id="dk-ls-head"></div><div class="tr-top" id="dk-ls-st"></div><div class="ls-term" id="dk-ls-body" role="log"></div><div class="ls-foot" id="dk-ls-foot"></div><div id="dk-ls-sheet"></div></div><div class="dk-tk" id="dk-tk" hidden><div class="ch-hw" id="dk-tk-head"></div><div class="tk-seg" id="dk-tk-seg"></div><div class="tk-page" id="dk-tk-out"></div><div class="ch" id="dk-tk-ch" role="log"></div><div class="ch-foot" id="dk-tk-foot"></div><div id="dk-tk-sheet"></div></div>');
  const box = $('#dk');
  const chatEl = $('#dk-chat');
  // The iPad sideways (padA): a session's Chat, Live screen or Trace is the panel beside the Desk (or a project's
  // page), which stays; a proof and Talk take the middle, the panel kept for when they close.
  const pa = padA();
  const side = pa && !dk.proof && !dk.talk && (dk.chat || dk.trace || dk.live) ? (dk.live ? 'live' : dk.trace ? 'trace' : 'chat') : null;
  box.hidden = pa ? !!dk.proof || !!dk.talk : !!dk.chat || !!dk.trace || !!dk.live || !!dk.proof || !!dk.talk;
  const pfEl = $('#dk-pf');
  if (pfEl) pfEl.hidden = !dk.proof;
  chatEl.hidden = !dk.chat || (pa && !side);
  $('#dk-tr').hidden = !dk.trace || (pa && !side);
  $('#dk-ls').hidden = !dk.live || (pa && !side);
  $('#dk-tk').hidden = !dk.talk;
  $('#mc').classList.toggle('ipd-panel', !!side);
  // Another page over the Desk (a chat, Trace, a proof, Talk): every call looked at is left. Beside it (the iPad's
  // panel), the Desk is still in sight.
  if (dk.proof || dk.talk || (!pa && (dk.live || dk.trace || dk.chat))) deskWhere('');
  if (dk.proof) { renderDeskProof(); return; }
  if (dk.talk) { renderDeskTalk(); return; }
  if (side === 'live') renderDeskLive();
  else if (side === 'trace') renderDeskTrace();
  else if (side === 'chat') renderDeskChat();
  else if (dk.live) { renderDeskLive(); return; }
  else if (dk.trace) { renderDeskTrace(); return; }
  else if (dk.chat) { renderDeskChat(); return; }
  // Updates opened: the day's Activity in the Desk's place (the notifications picture A, C's timeline).
  if (dk.activity) { deskWhere(''); setHtml('dk', nt.activityHtml()); return; }
  if (dk.project) { deskWhere(''); renderDeskProject(); return; }
  // A field being typed in keeps its place (its words, the focus, the caret): the next draw waits until it lets go. An
  // empty one left 5 s holds nothing (deskUpWait): drawn, the keyboard given back to its box where it is now.
  const a = document.activeElement;
  let refocus = null;
  if (a && box.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) {
    const left = a.value.trim() ? Infinity : deskTouch.at + UP_QUIET - Date.now();
    if (left > 0) {
      dk.stale = true;
      if (Number.isFinite(left) && !deskTouch.stale) deskTouch.stale = setTimeout(() => { deskTouch.stale = 0; if (dk.stale && ui.view === 'desk') render(); }, left + 50);
      return;
    }
    const card = a.closest('[data-dk-card]');
    refocus = card ? `#dk [data-dk-card="${CSS.escape(card.dataset.dkCard)}"] ${a.tagName.toLowerCase()}` : null;
  }
  dk.stale = false;
  const m = deskNow();
  let moved = false;
  if (dk.want) {
    // A notification's link (#/desk/<key>, apps/phone/src/landing.ts): its call alone (the notification picture A).
    const want = dk.want;
    dk.want = null;
    const land = focusKey(m, want);
    if (land) dk.one = { key: land, walk: oneWalk(m, land), note: null };
    // A link to a call that is gone (answered, here or elsewhere): "Already answered", with the next call.
    else if (/^(cp|gate|s|hand|back):/.test(want)) { const walk = oneWalk(m, null); dk.one = { key: walk[0] || null, walk, note: 'answered' }; }
    else dk.one = null;
    moved = true;
  }
  if (dk.one) {
    const was = dk.one.key;
    const st = oneStep(m, dk.one, dk.sent);
    dk.one = { key: st.key, walk: st.walk, note: st.note, i: st.i };
    if (st.moved || was !== st.key) moved = true;
    deskWhere(`one:${dk.one.key || ''}`);
    const o1 = deskOpts();
    // What was just answered here says so over the next call (its answered line), its minute.
    const js = dk.oneSaid && dk.sent[dk.oneSaid];
    setHtml('dk', oneHtml(m, dk.one, { ...o1, said: js && Date.now() - js.at < sentKeep(js) ? sentLine({ key: dk.oneSaid, ...js }, o1) : '' }));
    deskGrow();
    deskSeenWatch();
    // The bar is drawn before the Desk (render): its counter and arrow again, for the call now shown.
    renderPhoneNav();
    if (moved) window.scrollTo(0, 0);
    return;
  }
  // Where the person is in the list, read before it is drawn again: the cards he reads stay where they are on the
  // screen (deskHoldPlace; docs/NAVIGATION.md, "The Desk's column holds its place"). Only from one draw of the list
  // to the next: coming back from another page, the Desk opens where it opens.
  const hold = dk.where === 'list' && !box.hidden && ui.html.dk === deskHold.html ? deskHoldTake() : null;
  // The calls drawn before, to tell one that came above what is read (deskUpAfter).
  const before = hold ? new Set([...document.querySelectorAll(DK_UP_CARDS)].map((el) => el.dataset.dkCard)) : null;
  if (deskWhere('list')) { renderDesk(); return; }
  const o = deskOpts();
  // The iPad sideways: the counts and the plan usage are the top bar's, the projects the sidebar's.
  setHtml('dk', deskHtml(m, pa ? { ...o, pad: true } : { ...o, usageRow: usageRowHtml(ui.snap.usage), strip: projectStripHtml(ui.snap, m, o) }));
  if (refocus) { const f = document.querySelector(refocus); if (f && f !== document.activeElement) f.focus({ preventScroll: true }); }
  renderUsageSheet();
  deskGrow();
  deskHold.html = ui.html.dk;
  if (hold) deskHoldPlace(hold);
  deskUpAfter(before);
  deskSeenWatch();
  if (moved) renderPhoneNav();
}

// ---- The Desk holds its place (docs/NAVIGATION.md, "The Desk's column holds
// its place"; the Mac's DeskView holdPlace says the same rule). 2026-12-08: a
// Back to you card arriving at the top of Your calls pushed the card being
// read down and out of sight: a draw kept the page's scroll, never what was
// at it. The list is drawn whole each time (setHtml), so the browser's own
// scroll anchoring has nothing to hold on to, and WebKit (the iPhone and
// iPad apps) has none.
// At the very top, what arrived above shows in place as long as every card
// most of which was in sight (60%, the seen watch's measure: one he could be
// reading) keeps most of it in sight; else, and anywhere below the top, the
// card with the focus, else the one under the mouse, else the first card
// whose top is in sight stays where it was on the screen (one answered and
// gone: the next takes its place), else the card across the top of sight.
const deskHold = { html: null };
const deskPointer = { x: -1, y: -1 };
document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { deskPointer.x = e.clientX; deskPointer.y = e.clientY; } }, { passive: true });
document.documentElement.addEventListener('mouseleave', () => { deskPointer.x = -1; deskPointer.y = -1; });
// What on the Desk holds the place, each by its name (a call's card the same folded or full); a section's head never.
const DK_HOLD = '#dk article[data-dk-card], #dk article[data-dk-work], #dk [data-dk-sent], #dk [data-dk-accepted], #dk [data-dk-rs-line]';
const dkHoldId = (el) => (el.dataset.dkCard ? `c:${el.dataset.dkCard}` : el.dataset.dkWork ? `w:${el.dataset.dkWork}` : el.dataset.dkSent ? `s:${el.dataset.dkSent}` : el.dataset.dkAccepted ? `a:${el.dataset.dkAccepted}` : 'rs');
// The part of the page the eye sees the Desk in: under the count chips held at the top (the iPad's head), above the bottom bar.
function deskBand() {
  const nav = document.getElementById('bnav');
  const under = nav && nav.offsetParent ? Math.max(0, window.innerHeight - nav.getBoundingClientRect().top) : 0;
  // A section's head pinned at the top (deskPinUpdate) covers what is under it too.
  const cover = Math.max(0, deskTopCover()), pin = deskPinAt(cover);
  return { top: pin ? Math.max(cover, pin.getBoundingClientRect().bottom) : cover, bottom: window.innerHeight - under };
}
// Each card by its name, its top and bottom in the page.
function deskHoldCards() {
  const out = [], named = new Set(), y = window.scrollY;
  for (const el of document.querySelectorAll(DK_HOLD)) {
    const id = dkHoldId(el);
    if (named.has(id)) continue;
    named.add(id);
    const r = el.getBoundingClientRect();
    if (r.height > 0) out.push({ id, el, top: r.top + y, bottom: r.bottom + y, r });
  }
  return out;
}
function deskHoldTake() {
  const y = window.scrollY, band = deskBand();
  if (band.bottom - band.top < 2) return null;
  const seen = deskHoldCards().filter((c) => c.bottom > y + band.top + 1 && c.top < y + band.bottom - 1).sort((a, b) => a.top - b.top);
  const a = document.activeElement;
  const focus = a && a !== document.body ? seen.find((c) => c.el.contains(a)) : null;
  const pointer = deskPointer.x >= 0 ? seen.find((c) => deskPointer.x >= c.r.left && deskPointer.x <= c.r.right && deskPointer.y >= c.r.top && deskPointer.y <= c.r.bottom) : null;
  return { y, band, seen: seen.map(({ id, top, bottom }) => ({ id, top, bottom })), focus: focus ? focus.id : null, pointer: pointer ? pointer.id : null };
}
function deskHoldPlace(h) {
  if (!h.seen.length) return;
  const band = deskBand();
  const now = new Map(deskHoldCards().map((c) => [c.id, c]));
  const mostly = (c, top, height) => Math.max(0, Math.min(c.bottom, top + height) - Math.max(c.top, top)) >= SEEN_MOST * Math.min(c.bottom - c.top, height);
  if (h.y <= 0.5 && h.seen.filter((c) => mostly(c, h.y + h.band.top, h.band.bottom - h.band.top)).every((c) => !now.has(c.id) || mostly(now.get(c.id), band.top, band.bottom - band.top))) {
    if (window.scrollY > 0) window.scrollTo(0, 0);
    return;
  }
  // Its new place: `id` at the screen height `slot` had.
  const at = (id, slot) => (now.has(id) ? now.get(id).top - (slot - h.y) : null);
  let to = null;
  for (const k of [h.focus, h.pointer]) {
    const old = k && to == null ? h.seen.find((c) => c.id === k) : null;
    if (old) to = at(k, old.top);
  }
  if (to == null) {
    const i = h.seen.findIndex((c) => c.top >= h.y + h.band.top - 0.5);
    const j = i < 0 ? null : h.seen.slice(i).find((c) => now.has(c.id));
    if (j) to = at(j.id, h.seen[i].top);
  }
  if (to == null) { const c = h.seen.find((x) => x.top < h.y + h.band.top - 0.5 && now.has(x.id)); if (c) to = at(c.id, c.top); }
  if (to == null) return;
  const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const y = Math.max(0, Math.min(max, Math.round(to)));
  if (Math.abs(window.scrollY - y) > 0.5) window.scrollTo(0, y);
}

// ---- A section's head pinned at the top, and a call that came above what is
// read (the new-above picture B, picked 2026-12-08: "the Your calls head stays
// at the top while you are in your calls; its count goes to 6 and says 1 new
// above; a click goes up"; the Mac's DeskPin.swift says the same). The column
// holds its place (deskHoldPlace), so a call arriving above the card read
// lands out of sight. Each section's head is sticky (app.css .dk-pin) under
// what covers the page's top; the call that came is said on the head pinned
// then, whichever section is read: "1 new above ↑" ("· notes-app", the
// newest's project, where there is the room), "2 new above ↑". A tap goes up
// to the newest; the words go once each call that came is in sight, by that
// tap or by a scroll. Nothing floats: the words are the pinned head's own.
const DK_UP_CARDS = '#dk [data-dk-col="calls"] article[data-dk-card]';
const UP_ARROW = '<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5"/></svg>';
const deskUp = { keys: new Map(), raf: 0 };
const dkCardEl = (k) => document.querySelector(`#dk article[data-dk-card="${CSS.escape(k)}"]`);
// The head pinned now under the line `cover`: Your calls' when pinned (the iPad's two columns), else the last pinned.
function deskPinAt(cover) {
  const box = document.getElementById('dk');
  if (!box || box.hidden) return null;
  let at = null;
  for (const p of box.querySelectorAll('.dk-pin')) {
    const r = p.getBoundingClientRect();
    if (!r.height || r.top > cover + 1 || r.bottom <= cover + 1) continue;
    if (!at || !(at.dataset.dkPin === 'calls' && p.closest('[data-dk-col="rest"]'))) at = p;
  }
  return at;
}
// After a draw of the list: a call new since the last draw whose card's top is above the eye's band came above.
function deskUpAfter(before) {
  const now = new Map([...document.querySelectorAll(DK_UP_CARDS)].map((el) => [el.dataset.dkCard, el]));
  if (before) {
    deskPinUpdate();
    const top = deskBand().top;
    for (const [k, el] of now) if (!before.has(k) && el.getBoundingClientRect().top < top - 0.5) deskUp.keys.set(k, el.dataset.dkPn || '');
  }
  for (const k of [...deskUp.keys.keys()]) if (!now.has(k)) deskUp.keys.delete(k);
  deskPinUpdate();
}
// The heads pinned (their line), the calls that came above now in sight (or below it) said no more, the words on the
// head pinned.
function deskPinUpdate() {
  const box = document.getElementById('dk');
  if (!box || box.hidden || !box.querySelector('.dk-pin')) return;
  const cover = Math.max(0, Math.round(deskTopCover()));
  if (box.style.getPropertyValue('--dk-stick') !== `${cover}px`) box.style.setProperty('--dk-stick', `${cover}px`);
  for (const p of box.querySelectorAll('.dk-pin')) { const r = p.getBoundingClientRect(); p.classList.toggle('stuck', r.height > 0 && r.top <= cover + 1 && r.bottom > cover + 1); }
  const at = deskPinAt(cover);
  const band = { top: at ? Math.max(cover, at.getBoundingClientRect().bottom) : cover, bottom: deskBand().bottom };
  const ups = [];
  for (const k of [...deskUp.keys.keys()]) {
    const el = dkCardEl(k);
    if (!el) { deskUp.keys.delete(k); continue; }
    const r = el.getBoundingClientRect();
    // In sight (its top on the screen, or the card across the whole screen), or gone below: no longer above.
    if (r.top >= band.top - 1 || r.bottom > band.bottom) deskUp.keys.delete(k);
    else ups.push({ k, top: r.top });
  }
  // Those still above: the Desk goes up to them by itself, now or once he is still (deskUpSoon).
  if (ups.length) deskUpSoon();
  let mark = box.querySelector('[data-dk-new]');
  if (!ups.length || !at) { if (mark) mark.remove(); return; }
  ups.sort((a, b) => a.top - b.top);
  const said = S(ups.length === 1 ? 'desk.newAboveOne' : 'desk.newAboveN', { n: ups.length });
  const name = ups.length === 1 ? deskUp.keys.get(ups[0].k) : '';
  const html = `<i></i><span>${esc(said)}</span>${name ? `<span class="nm">· ${esc(name)}</span>` : ''}${UP_ARROW}`;
  if (!mark) { mark = document.createElement('button'); mark.className = 'dk-new'; mark.dataset.dkNew = '1'; }
  if (mark.innerHTML !== html) mark.innerHTML = html;
  mark.setAttribute('aria-label', S('desk.newAboveGo', { what: [said, name].filter(Boolean).join(', ') }));
  const head = at.querySelector('.dk-h, .dk-sub');
  if (head && head.nextSibling !== mark) head.after(mark);
}
// The tap: up to the newest call that came above, its card's top just under Your calls' head pinned (`smooth`: the
// Desk going up by itself, a short scroll).
function deskGoUp(smooth = false) {
  const ups = [...deskUp.keys.keys()].map(dkCardEl).filter(Boolean).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  const el = ups[0];
  if (!el) { deskPinUpdate(); return; }
  const pin = el.closest('[data-dk-col]') && el.closest('[data-dk-col]').querySelector('.dk-pin');
  const ph = pin ? pin.getBoundingClientRect().height : 0;
  window.scrollTo({ top: Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - deskTopCover() - ph - 8)), behavior: smooth ? 'smooth' : 'auto' });
  deskPinUpdate();
}
// Up by itself (2026-12-16: "when a new card appears the desk doesnt scroll back up, so I miss most cards because I
// don't see them"; the Mac's DeskPin.swift upSoon says the same). A call that came above goes into sight by itself:
// the Desk scrolls up to it, a short smooth scroll, where a tap on "1 new above" puts it. Never from under him: while a
// box holds words not sent (the one with the keyboard, or one in sight on the Desk), or he scrolled, touched, clicked
// or typed in the last 5 s, it waits, the words on the pinned head saying it meanwhile, and goes once he has been still
// 5 s. An empty box with the keyboard holds nothing once he is still (one tapped and left would hold it for good).
// Only the page (the Desk's list) scrolls; a panel beside keeps its own. Put away (the phone's app in the background)
// while a call came: the Desk shows its top when he is back.
const UP_QUIET = 5000;
const deskTouch = { at: 0, timer: 0, going: 0, calls: null, stale: 0 };
for (const ev of ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown']) document.addEventListener(ev, () => { deskTouch.at = Date.now(); }, { capture: true, passive: true });
// How long the Desk still waits before it goes up (0: now): words not sent in the box with the keyboard or in a box in
// sight, a touch in the last 5 s.
function deskUpWait() {
  const a = document.activeElement;
  const typed = a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search|)$/.test(a.type || '')) ? a.value : a && a.isContentEditable ? a.textContent : '');
  if (typed && typed.trim()) return 500;
  const band = deskBand();
  for (const f of document.querySelectorAll('#dk textarea, #dk input[type="text"]')) {
    if (!f.value.trim()) continue;
    const r = f.getBoundingClientRect();
    if (r.height && r.bottom > band.top && r.top < band.bottom) return 500;
  }
  return Math.max(0, deskTouch.at + UP_QUIET - Date.now());
}
// A held draw (a box typed in) looked at again once its box is emptied: drawn when he has been still 5 s.
document.addEventListener('input', (e) => {
  const f = e.target;
  if (!dk.stale || deskTouch.stale || !f || !f.closest || !f.closest('#dk') || String(f.value || '').trim()) return;
  deskTouch.stale = setTimeout(() => { deskTouch.stale = 0; if (dk.stale && ui.view === 'desk') render(); }, UP_QUIET + 50);
});
function deskUpSoon() {
  if (deskTouch.timer || !deskUp.keys.size || ui.view !== 'desk' || document.hidden) return;
  const box = document.getElementById('dk');
  if (!box || box.hidden) return;
  // A scroll up already on its way (or cut short by a draw): looked at again once it is done.
  const wait = Math.max(deskTouch.going - Date.now(), deskUpWait());
  if (wait > 0) { deskTouch.timer = setTimeout(() => { deskTouch.timer = 0; deskPinUpdate(); }, Math.max(200, wait)); return; }
  deskTouch.going = Date.now() + 800;
  deskGoUp(true);
}
document.addEventListener('visibilitychange', () => {
  const now = () => new Set([...document.querySelectorAll(DK_UP_CARDS)].map((el) => el.dataset.dkCard));
  if (document.hidden) { deskTouch.calls = ui.view === 'desk' ? now() : null; return; }
  const was = deskTouch.calls;
  deskTouch.calls = null;
  if (!was || ui.view !== 'desk') return;
  const box = document.getElementById('dk');
  if (!box || box.hidden || ![...now()].some((k) => !was.has(k))) return;
  deskUp.keys.clear();
  window.scrollTo(0, 0);
  deskPinUpdate();
});
const deskPinSoon = () => { if (ui.view === 'desk' && !deskUp.raf) deskUp.raf = requestAnimationFrame(() => { deskUp.raf = 0; deskPinUpdate(); }); };
window.addEventListener('scroll', deskPinSoon, { passive: true });
window.addEventListener('resize', deskPinSoon, { passive: true });

// ---- Seen, still waiting (the seen-cards picture B; server/seen.mjs). A call
// counts as seen once most of its card (60% of it, or of the screen for a
// card taller than the screen) has been on the screen for 2 s, or at once
// when the person touches it or types in it (its pictures, its box, its
// head). It is told to the hub with its mark (desk-view.js seenMark), so the
// Mac and every other client fold it too; here it stays full where it is
// while it is looked at (dk.held). Left without an answer (scrolled out of
// sight, another page opened, the app closed or put away), it folds under
// "Seen, still waiting". One opened again (a tap on its folded row) is full
// in its place until it is left the same way or folded with its band's
// chevron. A call answered goes as it always did.
const SEEN_MS = 2000;
const SEEN_MOST = 0.6;
// A check of something else on the Desk (apps/phone/tools/desk-web-check.mjs) keeps every card full: no look is watched.
const SEEN_OFF = (() => { try { return localStorage.getItem('ravenry.seenOff') === '1'; } catch { return false; } })();
const seenWatch = { io: null, timers: new Map(), els: new Map() };
// What the Desk shows now: true when it changed and calls looked at were left (their cards fold at the next draw).
function deskWhere(w) {
  if (dk.where === w) return false;
  dk.where = w;
  for (const t of seenWatch.timers.values()) clearTimeout(t);
  seenWatch.timers.clear();
  const had = dk.held.size + dk.opened.size;
  dk.held.clear();
  dk.opened.clear();
  return had > 0;
}
// A call seen here: told to the hub (once per mark), and held full while it is looked at.
function deskSeenNow(key) {
  if (SEEN_OFF) return;
  const c = deskCall(key);
  if (!c || !c.seenMark) return;
  dk.held.add(key);
  if (c.seen || dk.seenSent[key] === c.seenMark) return;
  dk.seenSent[key] = c.seenMark;
  post('/api/desk/seen', { key, mark: c.seenMark, device: window.ravenryApp ? 'phone' : 'browser' }).catch(() => { if (dk.seenSent[key] === c.seenMark) delete dk.seenSent[key]; });
}
// A call left (out of sight, or folded by hand): its card folds, the cards in sight staying where they are on the screen.
function deskRefold(left = new Set()) {
  const top = (() => { const s = document.querySelector('#dk .dk-sum'); return s ? s.getBoundingClientRect().bottom : 0; })();
  const anchor = [...document.querySelectorAll('#dk [data-dk-card]')].find((el) => { const r = el.getBoundingClientRect(); return !left.has(el.dataset.dkCard) && r.bottom > top + 1 && r.top < window.innerHeight; });
  const key = anchor && anchor.dataset.dkCard;
  const y = anchor ? anchor.getBoundingClientRect().top : 0;
  dk.stale = false;
  render();
  if (!key) return;
  const b = document.querySelector(`#dk [data-dk-card="${CSS.escape(key)}"]`);
  if (b) window.scrollBy(0, b.getBoundingClientRect().top - y);
}
// A folded call tapped: open again, and with a chat its chat at once, where the call waits at the foot answerable
// (2026-12-02: "tapping a collapsed card should already open the working/chat part, no need to tap a second time on
// the uncollapsed card"); a call with no chat only opens in place.
function deskUnfold(key) {
  dk.opened.add(key);
  dk.held.add(key);
  // The chat its full card's tap opens (desk-view.js callCard's data-dk-chat).
  const ck = chatKeyOf(deskCall(key));
  if (ck) { openDeskChat(ck); return; }
  render();
}
// Each full card on the Desk watched for the person's eyes: 2 s mostly in sight is seen; out of sight once seen is left.
function deskSeenWatch() {
  if (SEEN_OFF || !('IntersectionObserver' in window)) return;
  // What covers the page's edges (the count chips held at the top, the bottom bar): a card under them is out of sight.
  const nav = document.getElementById('bnav');
  const over = Math.max(0, Math.round(deskTopCover()));
  const under = Math.max(0, Math.round(nav && nav.offsetParent ? window.innerHeight - nav.getBoundingClientRect().top : 0));
  const margin = `-${over}px 0px -${under}px 0px`;
  if (seenWatch.io && seenWatch.margin !== margin) { seenWatch.io.disconnect(); seenWatch.io = null; }
  seenWatch.margin = margin;
  if (!seenWatch.io) {
    seenWatch.io = new IntersectionObserver((entries) => {
      const left = new Set();
      for (const e of entries) {
        const key = e.target.dataset.dkCard;
        if (!key) continue;
        const shown = e.intersectionRect.height;
        const most = shown > 0 && shown >= SEEN_MOST * Math.min(e.boundingClientRect.height, e.rootBounds ? e.rootBounds.height : window.innerHeight);
        if (!e.isIntersecting || shown <= 0) {
          clearTimeout(seenWatch.timers.get(key)); seenWatch.timers.delete(key);
          if (dk.held.has(key) || dk.opened.has(key)) { dk.held.delete(key); dk.opened.delete(key); left.add(key); }
          continue;
        }
        if (most && !dk.held.has(key) && !seenWatch.timers.has(key) && !document.hidden) {
          seenWatch.timers.set(key, setTimeout(() => { seenWatch.timers.delete(key); if (!document.hidden && document.querySelector(`#dk .dk-card[data-dk-card="${CSS.escape(key)}"]:not(.dk-fold)`)) deskSeenNow(key); }, SEEN_MS));
        } else if (!most && seenWatch.timers.has(key)) { clearTimeout(seenWatch.timers.get(key)); seenWatch.timers.delete(key); }
      }
      // Left while the person reads on (a field typed in holds every draw): folded at the next draw.
      if (left.size && dk.where === 'list') deskRefold(left);
    }, { rootMargin: margin, threshold: [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] });
  }
  // The cards drawn now (a draw makes new elements): watched afresh, a dwell under way kept by its key.
  seenWatch.io.disconnect();
  const keys = new Set();
  for (const el of document.querySelectorAll('#dk .dk-card[data-dk-card]:not(.dk-fold)')) { keys.add(el.dataset.dkCard); seenWatch.io.observe(el); }
  for (const [k, t] of seenWatch.timers) if (!keys.has(k)) { clearTimeout(t); seenWatch.timers.delete(k); }
}
// Touched or typed in: seen at once.
for (const ev of ['pointerdown', 'focusin']) {
  document.addEventListener(ev, (e) => {
    const card = e.target && e.target.closest && e.target.closest('#dk .dk-card[data-dk-card]:not(.dk-fold)');
    if (card) deskSeenNow(card.dataset.dkCard);
  }, true);
}
// The app put away or closed: every call looked at is left, folded when the person is back.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  const was = dk.where;
  const left = deskWhere('');
  dk.where = was;
  if (left && ui.snap && ui.view === 'desk') { dk.stale = false; render(); }
});

// The call alone: the next of the walk (round to the first), its place at the top.
function deskOneNext() {
  const o = dk.one;
  if (!o || !o.key || o.walk.length < 2) return;
  const i = o.walk.indexOf(o.key);
  dk.one = { ...o, key: o.walk[(i + 1) % o.walk.length], note: null };
  dk.stale = false;
  render();
  window.scrollTo(0, 0);
}
// Back to the Desk from the call alone (its "< Desk", Android's Back, the Desk tab): the Desk at its top.
function closeDeskOne() {
  dk.one = null;
  dk.chat = null; dk.trace = null; dk.live = null; dk.proof = null;
  history.replaceState(null, '', '#/desk');
  render();
  window.scrollTo(0, 0);
}

// A card's reply box as tall as its words, one line to four (desk-view.js field), before the page is painted.
const DK_SAY_MAX = 102; // four lines of 22 px and the field's 7 px over and under them
function deskGrowOne(ta) {
  // Not drawn (its page hidden): it has no height to measure yet, and 0 would stay once it shows.
  if (!ta.getClientRects().length) return;
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight, DK_SAY_MAX) + 'px';
}
function deskGrow() { for (const ta of document.querySelectorAll('#dk .dk-card .dk-say textarea, #dk-ch-foot .dk-say textarea, #dk-tk-foot .dk-say textarea')) deskGrowOne(ta); }

// The count chips stay at the top while the list scrolls; a section or a card lands just under them.
function deskScrollTo(el) {
  if (!el) return;
  const under = deskTopCover() + 10;
  // A section's head pinned at the top is measured where it lies in the page, not where it is held.
  const pin = el.closest('.dk-pin');
  if (pin) pin.style.position = 'relative';
  const top = el.getBoundingClientRect().top;
  if (pin) pin.style.position = '';
  window.scrollTo({ top: Math.max(0, top + window.scrollY - under), behavior: 'auto' });
}
function deskJump(to) { deskScrollTo(document.getElementById(`dk-${to}`)); }

// A card answered here as its chat draws it (desk-view.js answeredCard): its question, its options and the one chosen,
// as the hub's chat gives it once read (server/chat.mjs cardFromStore). Null for a call it does not draw so.
function chatCardOf(cp, body) {
  if (!cp || !body || !['ask', 'pick', 'approve'].includes(cp.kind)) return null;
  const title = String(cp.title || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const card = { card: cp.kind, title, checkpoint: cp.id, declined: !!body.decline, note: null, answer: null };
  if (cp.kind === 'ask') {
    card.options = (cp.options || []).map(String);
    if (Number.isInteger(body.choice)) { card.chosen = body.choice; card.answer = card.options[body.choice] || null; } else if (body.text != null) card.answer = String(body.text);
  } else if (cp.kind === 'pick') {
    card.variants = (cp.variants || []).map((v) => ({ label: String(v.label || ''), ...(v.description ? { description: v.description } : {}), ...(v.type ? { type: String(v.type) } : {}) }));
    if (body.pick) { card.chosen = card.variants.findIndex((v) => v.label === body.pick.label); card.answer = body.pick.label; card.note = body.pick.note || null; } else if (body.text != null) { card.answer = String(body.text); card.said = true; }
  } else {
    if (cp.command) card.command = String(cp.command);
    if (cp.why) card.why = String(cp.why).replace(/\s+/g, ' ').trim().slice(0, 300);
    if (body.approve) card.answer = body.command ? 'approved with their edit' : 'approved';
  }
  if (card.declined) { card.answer = 'declined'; card.note = body.reason || null; }
  // The option the agent recommended (the recommended mark picture B), as the hub says it once it has the answer.
  const r = (cp.kind === 'ask' || cp.kind === 'pick') && cp.words && cp.words.recommended;
  if (r && Number.isInteger(r.index)) {
    const k = !card.declined && Number.isInteger(card.chosen) && card.chosen >= 0 ? card.chosen : null;
    card.recommended = { index: r.index, letter: r.letter, lead: r.lead, you: k == null ? null : k === r.index ? r.took : String(r.chose || '').replace('{letter}', String.fromCharCode(65 + k)), took: k === r.index, chosen: k };
  }
  return card;
}
// One answer: sent, then the call goes to one line (`what`), or the hub's refusal said.
async function deskSend(key, url, body, what, big) {
  if (dk.busy.has(key)) return false;
  const call = deskNow().calls.find((c) => c.key === key);
  dk.busy.add(key);
  const at = nt.taken();
  render();
  try {
    await post(url, body);
    nt.dropBand(`call:${key}`);
    // Its session (a decision saved from it names it): the decision goes on this answered line only from that session.
    const sp = call && call.cp && ((ui.snap && ui.snap.projects) || []).find((p) => p.id === call.cp.projectId);
    const ss = sp && (sp.sessions || []).find((x) => x.surfaceId === call.cp.surfaceId);
    if (what && call) dk.sent[key] = { mark: call.mark, pid: call.project || null, sid: (ss && ss.sessionId) || null, project: call.projectName, title: call.title, what, big: big || '', at: Date.now() };
    delete dk.drafts[key];
    // Said by its answered line, and a line of the day's Activity.
    if (what) nt.mine(`${call ? `${call.projectName}: ` : ''}${big || what}`, null);
    // The call alone: the next call takes its place, so what was sent is said over it.
    if (what && dk.one) dk.oneSaid = key;
    // Answered in its chat: said there at once as "You · on the card", until the chat read again has it (its card from
    // the hub's store, or the answer typed into the session).
    const c = dk.chat;
    if (c && what && call && chatKeyOf(call) === `s:${c.key}`) c.answered = [...(c.answered || []), { cp: call.cp ? call.cp.id : null, what, at: Date.now(), card: chatCardOf(call.cp, body) }];
    if (c) loadDeskChat();
    return true;
  } catch (e) {
    // On its card: what did not reach it, the why, Try again (the same answer) and Open it (its chat).
    const card = `[data-dk-card="${CSS.escape(key)}"]`;
    nt.band(e.message, at && at.cardSel ? at : { ...(at || {}), cardSel: card }, { key: `call:${key}`, head: what ? S('notice.didNotReach', { said: String(big || what).replace(/^Sent: /, '') }) : '', retry: () => deskSend(key, url, body, what, big), open: call && chatKeyOf(call) ? { act: 'chat', arg: key } : null });
    return false;
  } finally {
    dk.busy.delete(key);
    dk.stale = false;
    render();
  }
}

function deskCall(key) { return deskNow().calls.find((c) => c.key === key) || null; }
// A gate its worker passed in the file, decided on its card (the plan's own routes, for this piece of work): Confirm, or
// Reopen with the words in its box (gatewords:<work>), sent to the worker.
function deskGateDecide(key, act) {
  const c = deskCall(key);
  if (!c || c.type !== 'gate' || !c.work.gate || !c.work.gate.fileOnly || (act !== 'confirm' && act !== 'reopen')) return;
  const out = c.work.gate.fileOnly === 'removed';
  const fk = `gatewords:${c.work.id}`;
  const text = act === 'reopen' ? String(dk.drafts[fk] || '').trim() : '';
  if (text && cardTooLong(text)) return;
  const what = S(act === 'confirm' ? (out ? 'desk.gateLeftOut' : 'desk.gateConfirmed') : (out ? 'desk.gatePutBackDone' : 'desk.gateReopened'));
  deskSend(key, `/api/plan/${act}`, { projectId: c.work.project, work: c.work.id, ...(text ? { text } : {}) }, what).then((ok) => { if (ok) delete dk.drafts[fk]; });
}
// cd there in a new tab (POST /api/desk/shell): a shell on the session's machine in a folder of its files there, its
// Live screen opened with Back to this Trace.
async function deskCdThere(folder) {
  const tr = dk.trace;
  if (!tr) return;
  const b = `cd:${tr.key}`;
  if (dk.busy.has(b)) return;
  dk.busy.add(b);
  try {
    const r = await post('/api/desk/shell', { key: tr.key, folder });
    const y = window.scrollY;
    openDeskLive(`${tr.pid}/${r.surfaceId}`);
    if (dk.live) { Object.assign(dk.live, { shell: true, from: { trace: tr, y }, projectName: tr.projectName, title: S('desk.traceShellTab', { folder: folder.split('/').pop() || folder, machine: r.machine || '' }) }); render(); }
  } catch (e) { toaster()(e.message); } finally { dk.busy.delete(b); }
}
// A line typed into a shell opened from a session's files, then Enter; the screen read again a moment after.
async function deskShellLine(text, input) {
  const l = dk.live;
  if (!l || !l.shell) return;
  try {
    await post('/api/desk/shell', { surfaceId: l.sf, text });
    if (input) { input.value = ''; deskGrowOne(input); }
    setTimeout(() => { if (dk.live === l) loadDeskLive(); }, 400);
  } catch (e) { toaster()(e.message); }
}
// Wait, stop waiting or Try again now on work whose machine is away (POST /api/desk/away): the button says Trying
// while the hub dials it; refused, the why in a toast.
async function deskAway(key, act) {
  const b = `away:${key}`;
  if (dk.busy.has(b)) return;
  dk.busy.add(b);
  render();
  if (dk.chat) renderDeskChat();
  try { await post('/api/desk/away', { key, act }); } catch (e) { toaster()(e.message); }
  // Trying shows a moment (the hub dials it now; the row says when it is back).
  setTimeout(() => { dk.busy.delete(b); render(); if (dk.chat) { renderDeskChat(); loadDeskChat(); } }, act === 'retry' ? 2500 : 0);
}
function deskAct(a) {
  const k = a.dataset.dk;
  const key = a.dataset.dkKey;
  if (k === 'compare') { if (window.ravenryApp) window.ravenryApp.openCheckpoint(a.dataset.dkCp); return; }
  if (k === 'one-next') { deskOneNext(); return; }
  if (k === 'unfold') { deskUnfold(key); return; }
  if (k === 'fold') { dk.opened.delete(key); dk.held.delete(key); deskRefold(); return; }
  if (k === 'one-desk') { closeDeskOne(); return; }
  if (k === 'chat') { dk.sheet = null; openDeskChat(key, { last: a.dataset.dkLast === '1' }); return; }
  // A session's background work (desk-view.js bgLineHtml): its list opened or closed in place; a done one's result in
  // its chat, at the reply it wrote after that one reported.
  if (k === 'bg') { if (bgOpen.has(key)) bgOpen.delete(key); else bgOpen.add(key); if (dk.chat) renderDeskChat(); if (dk.trace) renderDeskTrace(); render(); return; }
  if (k === 'bg-result') { openDeskChat(key, { after: a.dataset.dkAt || null }); return; }
  // A project's page (docs/NAVIGATION.md): a call with no session alone, a piece of work with none its proofs, the brief, every Done.
  if (k === 'pp-call') { location.hash = `#/desk/${key}`; return; }
  if (k === 'pp-work') { location.hash = `#/desk/proof/${encodeURIComponent(key)}/0`; return; }
  if (k === 'pp-brief') { deskBrief(key); return; }
  if (k === 'pp-talk') { const pg = dk.project && dk.project.page; if (pg) talkWithWords(S(key === 'brief' ? 'pp.draftBriefSeed' : 'pp.talkAboutSeed', { name: pg.name || pg.id })); return; }
  if (k === 'pp-ses-more') { dk.sheet = { key, from: a.closest('#pbar') ? 'bar' : 'row' }; render(); requestAnimationFrame(() => document.querySelector('.pp-ss .bs-done')?.focus()); return; }
  if (k === 'pp-ss-close') { ppSheetClose(); return; }
  if (k === 'pp-ss-live') { dk.sheet = null; if (dk.live && dk.live.key === key) render(); else openDeskLive(key); return; }
  if (k === 'pp-done-all') { if (dk.project) { dk.project.doneAll = !dk.project.doneAll; render(); } return; }
  if (k === 'pp-open') { openDeskProject(key); return; }
  if (k === 'live') { openDeskLive(key); return; }
  if (k === 'chat-older') { loadDeskChat({ older: true }); return; }
  if (k === 'chat-retry') { chatRetry(Number(key)); return; }
  // cd there in a new tab, from its Trace's files (docs/REMOTE.md): a shell on that machine in that folder, its Live screen.
  if (k === 'trace-cd') { deskCdThere(key); return; }
  // Its machine away (docs/REMOTE.md, F4): Wait (an alert when it is back), stop waiting, Try again now.
  if (k === 'away-wait' || k === 'away-unwait' || k === 'away-retry') { deskAway(key, k.slice(5)); return; }
  if (k === 'chat-dismiss') { chatDismiss(Number(key)); return; }
  if (k === 'chat-clear-send') { chatClearSend(Number(key)); return; }
  if (k === 'chat-unpick') { chatUnpick(key); return; }
  // A command's whole output opened in place, or folded again.
  if (k === 'chat-run') { const c = dk.chat; if (c) { c.openRuns = c.openRuns || new Set(); if (c.openRuns.has(key)) c.openRuns.delete(key); else c.openRuns.add(key); renderDeskChat(); } return; }
  // What Ravenry sent for him, opened under its bubble, or folded again.
  if (k === 'chat-sent') { const c = dk.chat; if (c) { c.openSent = c.openSent || new Set(); if (c.openSent.has(key)) c.openSent.delete(key); else c.openSent.add(key); renderDeskChat(); } return; }
  // A finished plan's card opened where it is, or closed again (the accept-what picture A): its steps' proofs.
  if (k === 'acc-open') { deskAccToggle(a.dataset.dkWork); return; }
  // Done today opened into its lines, or folded again.
  if (k === 'idle-fold') { dk.restOpen = !dk.restOpen; render(); return; }
  if (k === 'done-fold') { dk.doneOpen = !dk.doneOpen; render(); return; }
  if (k === 'accept' || k === 'reopen' || k === 'rollback' || k === 'wt-remove') { deskWork(k, a.dataset.dkWork); return; }
  if (k === 'rollback-ask' || k === 'wt-remove-ask') { dk.confirm.add(`${k.slice(0, -4)}:${a.dataset.dkWork}`); render(); return; }
  if (k === 'rollback-cancel' || k === 'wt-remove-cancel') { dk.confirm.delete(`${k.slice(0, -7)}:${a.dataset.dkWork}`); render(); return; }
  if (k === 'check' || k === 'check-stop') { deskCheck(a.dataset.dkWork, { check: a.dataset.dkCheck || null, stop: k === 'check-stop' }); return; }
  if (k === 'proof') { openDeskProof(a.dataset.dkWork, Number(a.dataset.dkI)); return; }
  if (k === 'prove') { deskProve(key, a.dataset.dkV); return; }
  if (k === 'back') { deskBack(key, a.dataset.dkAct); return; }
  if (k === 'gate-decide') { deskGateDecide(key, a.dataset.dkAct); return; }
  if (k === 'proof-output') { deskProofOutput(a.dataset.dkId); return; }
  // A worker on cards (docs/WORKERS.md): Open in terminal and Back to cards, under its row. Open in terminal on a turn
  // that moves stops it, so it asks first (the Desk's own confirm); its calls page from its line.
  if (k === 'takeover' && streamWorking(a.dataset.dkWork) && !dk.confirm.has(`takeover:${a.dataset.dkWork}`)) { dk.confirm.add(`takeover:${a.dataset.dkWork}`); render(); if (dk.trace) renderDeskTrace(); return; }
  if (k === 'takeover-go-cancel') { dk.confirm.delete(`takeover:${a.dataset.dkWork}`); render(); if (dk.trace) renderDeskTrace(); return; }
  if (k === 'takeover-go') { dk.confirm.delete(`takeover:${a.dataset.dkWork}`); deskStream('takeover', a.dataset.dkWork); return; }
  if (k === 'takeover' || k === 'handback') { deskStream(k, a.dataset.dkWork); return; }
  if (k === 'trace') { openDeskTrace(key); return; }
  // Its chat while it works (the steer picture A): Stop beside the box, Stop and say this over it.
  if (k === 'chat-stop' || k === 'chat-stopsay') { deskChatStop(k === 'chat-stopsay'); return; }
  const c = deskCall(key);
  if (!c) return;
  const n = Number(a.dataset.k);
  if (k === 'choice') { const o = (c.cp.options || [])[n]; if (o != null) deskSend(key, '/api/checkpoints/answer', { id: c.cp.id, choice: n }, S('pdesk.sent', { what: o })); return; }
  if (k === 'pick') {
    const v = (c.cp.variants || [])[n];
    const letter = (((c.cp.words || {}).variants || [])[n] || {}).letter || String.fromCharCode(65 + n);
    // Words typed in its box first go with the pick as its note ("this, but..."), as on the Mac's Desk.
    const note = String(dk.drafts[key] || '').trim();
    // Whole, however long; past what a card takes, said under the box with the words kept in it.
    if (cardTooLong(note)) return;
    const name = (((c.cp.words || {}).variants || [])[n] || {}).name || v && v.label || '';
    if (v) deskSend(key, '/api/checkpoints/answer', { id: c.cp.id, pick: { label: v.label, ...(note ? { note } : {}) } }, S('pdesk.sentPick', { letter }), S('notice.youPicked', { said: name ? `${letter}: ${name}` : letter }));
    return;
  }
  // Approve: in the Ravenry app the fingerprint (Face ID) comes first, as for Run (apps/phone/src/board.ts).
  if (k === 'approve') { deskSend(key, '/api/checkpoints/answer', { id: c.cp.id, approve: true }, S('pdesk.sentApproved')); return; }
  if (k === 'deny') { deskSend(key, '/api/checkpoints/answer', { id: c.cp.id, decline: true }, S('pdesk.sentDenied')); return; }
  // A worker's own request: Allow once, Allow for this session, Edit then allow (its box opens), Refuse.
  if (k === 'perm-once') { deskSend(key, '/api/checkpoints/answer', { id: c.cp.id, approve: true, allow: 'once' }, S('pdesk.sentAllowedOnce')); return; }
  if (k === 'perm-session') { deskSend(key, '/api/checkpoints/answer', { id: c.cp.id, approve: true, allow: 'session' }, S('pdesk.sentAllowedSession')); return; }
  if (k === 'perm-edit') { dk.editing.add(key); render(); const ta = document.querySelector(`#dk [data-dk-form="perm-edit"][data-dk-call="${CSS.escape(key)}"] textarea`); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } return; }
  if (k === 'perm-refuse') { deskSend(key, '/api/checkpoints/answer', { id: c.cp.id, decline: true }, S('pdesk.sentRefused')); return; }
  // A worker's failure call (docs/WORKERS.md section 8): one of its own answers. Open its terminal opens its Live
  // screen as well (the work goes on there now).
  if (k === 'call-act') {
    const act = a.dataset.dkAct;
    deskSend(key, '/api/checkpoints/answer', { id: c.cp.id, act }, S('pdesk.sentCall', { what: a.dataset.dkSaid || act })).then((ok) => { if (ok && act === 'show' && c.cp.projectId && c.cp.surfaceId) openDeskLive(`${c.cp.projectId}/${c.cp.surfaceId}`); });
    return;
  }
  if (k === 'gate') { const o = (c.work.gate.choices || [])[n]; if (o != null) deskSend(key, '/api/works/answer', { id: c.work.id, choice: o }, S('pdesk.sent', { what: o })); return; }
  if (k === 'reply') {
    const o = (c.row.options || [])[n];
    if (!o) return;
    const body = o.choice != null ? { choice: o.choice } : { text: o.text || o.label };
    deskSend(key, '/api/desk/reply', { projectId: c.row.project, surfaceId: c.row.surfaceId, ...body }, S('pdesk.sent', { what: o.choice != null ? o.label : o.text || o.label }));
    return;
  }
  if (k === 'draft-send' || k === 'draft-clear') {
    const act = k === 'draft-send' ? 'send' : 'clear';
    deskSend(key, '/api/desk/draft', { projectId: c.row.project, surfaceId: c.row.surfaceId, act, draft: c.row.draft || '' }, S(act === 'send' ? 'pdesk.sentDraft' : 'pdesk.sentCleared'));
  }
}

// What one message to a session may be: the hub's SAY_MAX (server/index.mjs deskWrite), 200 KB of its words in UTF-8.
// Below it a long text pasted goes whole (2026-12-04: the hub cut it at 8,000 characters, and so did this page).
const SAY_MAX = 200 * 1024;
// Words past it: said in red under the box before anything is sent or drawn, the words kept in the box (true).
function sayTooLong(text) {
  const n = new TextEncoder().encode(String(text || '').trim()).length;
  if (n <= SAY_MAX) return false;
  nudge(S('desk.tooLongToSend', { size: Math.ceil(n / 1024), max: SAY_MAX / 1024 }));
  return true;
}

// What the person's own words on a card may be (an ask's or a pick's words, a pick's note): the hub's ANSWER_MAX
// (server/checkpoints.mjs), 200 KB in UTF-8. Below it a long text pasted goes whole (2026-12-06: this page cut it at
// 4,000 characters).
const CARD_MAX = 200 * 1024;
// Words past it: said in red under the box before anything is sent, the words kept in the box (true).
function cardTooLong(text) {
  const n = new TextEncoder().encode(String(text || '').trim()).length;
  if (n <= CARD_MAX) return false;
  nudge(S('desk.tooLongForCard', { size: Math.ceil(n / 1024), max: CARD_MAX / 1024 }));
  return true;
}

// A field's words: a checkpoint's text answer, a gate's, a reply to a session (its card or its chat).
function deskSay(f) {
  // A proof's note: Enter keeps it; it goes with Proven by me or Not right.
  if (f.dataset.dkForm === 'proof-note') { const i = f.querySelector('input, textarea'); if (i) i.blur(); return; }
  const input = f.querySelector('input, textarea');
  const text = (input && input.value || '').trim();
  // Edit, then allow: its box keeps its own words (edit:<call>), and answers the call it edits.
  const key = f.dataset.dkCall || f.dataset.dkKey;
  const act = f.dataset.dkForm;
  // A shell opened from a session's files: the line typed there, then Enter (POST /api/desk/shell).
  if (act === 'shell') { if (text) deskShellLine(text, input); return; }
  if (act !== 'chat' && !text) { nudge(S('pdesk.sayItInWords')); return; }
  if (act === 'reply' && sayTooLong(text)) return;
  if (act === 'cp-text' && cardTooLong(text)) return;
  if (act === 'chat') { if (text || (dk.chat && (dk.chat.picks || []).length)) deskChatSend(text); else nudge(S('pdesk.sayItInWords')); return; }
  // A failure's call: Enter sends it back again with the note.
  if (act === 'back-send') { if (input) input.blur(); deskBack(key, 'send'); return; }
  // A gate its worker passed in the file: Enter reopens it with the words.
  if (act === 'gate-reopen') { if (input) input.blur(); deskGateDecide(key, 'reopen'); return; }
  // The keyboard goes, so the Desk draws the answer at once (a focused field holds its draws).
  if (input) input.blur();
  const c = deskCall(key);
  if (!c) return;
  const what = S('pdesk.sent', { what: text.length > 80 ? text.slice(0, 80) + '...' : text });
  if (act === 'cp-text') deskSend(key, '/api/checkpoints/answer', { id: c.cp.id, text }, what);
  else if (act === 'perm-refuse') deskSend(key, '/api/checkpoints/answer', { id: c.cp.id, decline: true, reason: text.slice(0, 2000) }, S('pdesk.sentRefusedWhy', { why: text.length > 80 ? text.slice(0, 80) + '...' : text }));
  else if (act === 'perm-edit') deskSend(key, '/api/checkpoints/answer', { id: c.cp.id, approve: true, command: text.slice(0, 8000) }, S('pdesk.sentAllowedEdited')).then((ok) => { if (ok) { dk.editing.delete(key); delete dk.drafts[`edit:${key}`]; } });
  else if (act === 'gate-text') deskSend(key, '/api/works/answer', { id: c.work.id, text }, what);
  else if (act === 'reply') deskSend(key, '/api/desk/reply', { projectId: c.row.project, surfaceId: c.row.surfaceId, text }, what);
}

// Whether a piece of work's worker is mid-turn on cards (its stream says so).
function streamWorking(id) {
  const w = ((ui.snap && ui.snap.works) || []).find((x) => x.id === id);
  return !!(w && w.stream && w.stream.drive !== 'terminal' && w.stream.working);
}

// Open in terminal and Back to cards (docs/WORKERS.md section 6): the person's only.
async function deskStream(act, id) {
  const w = ((ui.snap && ui.snap.works) || []).find((x) => x.id === id);
  if (!w) return;
  const key = `stream:${id}`;
  if (dk.busy.has(key)) return;
  dk.busy.add(key);
  render();
  const say = toaster();
  try {
    await post(`/api/workers/${act}`, { work: id });
    say(S(act === 'takeover' ? 'desk.tookOverToast' : 'desk.backToCardsToast', { title: w.title }));
  } catch (e) { say.error(e.message); }
  finally { dk.busy.delete(key); render(); if (dk.trace) renderDeskTrace(); }
}

// Accept (the hub refuses it, in its words, until every frozen check is proven) and Reopen: the person's only.
async function deskWork(act, id) {
  const w = ((ui.snap && ui.snap.works) || []).find((x) => x.id === id);
  if (!w) return;
  const key = `${act}:${id}`;
  if (dk.busy.has(key)) return;
  dk.busy.add(key);
  render();
  const say = toaster();
  try {
    // Roll back (Reopen once the base branch moved on) and Remove its worktree: a piece of work in its own worktree
    // (docs/CHECKER.md section 7), each said on its card first.
    if (act === 'rollback') await post('/api/works/reopen', { id, rollBack: true });
    else if (act === 'wt-remove') await post('/api/works/worktree', { id, act: 'remove' });
    else await post(`/api/works/${act}`, { id });
    dk.confirm.delete(key);
    say(S(act === 'accept' ? 'desk.acceptedToast' : act === 'rollback' ? 'pdesk.rolledBackToast' : act === 'wt-remove' ? 'pdesk.worktreeRemovedToast' : 'pdesk.reopenedToast', { title: w.title }));
  } catch (e) { say.error(e.message); }
  finally { dk.busy.delete(key); render(); }
}

// The checker (docs/CHECKER.md step 3): Check now (every check), Check again (one), or Stop it; the person's only.
async function deskCheck(id, { check = null, stop = false } = {}) {
  const w = ((ui.snap && ui.snap.works) || []).find((x) => x.id === id);
  if (!w) return;
  const key = `check:${id}`;
  if (dk.busy.has(key)) return;
  dk.busy.add(key);
  render();
  const say = toaster();
  try {
    await post('/api/works/check', stop ? { id, stop: true } : check ? { id, check } : { id });
    say(S(stop ? 'desk.checkerStopped' : 'desk.checkStarted', { title: w.title }));
  } catch (e) { say.error(e.message); }
  finally { dk.busy.delete(key); render(); }
}

// ---- a proof full screen (docs/CHECKER.md, phase 2 steps 1 and 2; the checker picture C): public/proof-view.js
// draws it; the person's word (Proven by me, Not right, with a note or a photo) goes to POST /api/works/prove.
function deskProofWork() { return dk.proof ? ((ui.snap && ui.snap.works) || []).find((x) => x.id === dk.proof.work) || null : null; }
function openDeskProof(work, i) {
  if (!work || !Number.isInteger(i) || i < 0) return;
  if (!dk.proof && !dk.chat && !dk.trace && !dk.live) dk.scrollY = window.scrollY;
  dk.chat = null; dk.trace = null; dk.live = null;
  dk.proof = { work, i };
  history.replaceState(null, '', proofHref(work, i));
  window.scrollTo(0, 0);
  render();
}
// The address of what is under a page opened over the Desk: a project's page (opened from it), else the Desk.
const deskUnder = () => (dk.project ? `#/desk/project/${encodeURIComponent(dk.project.id)}` : '#/desk');
function closeDeskProof() {
  dk.proof = null;
  history.replaceState(null, '', deskUnder());
  render();
  requestAnimationFrame(() => window.scrollTo(0, dk.scrollY || 0));
}
function renderDeskProof() {
  let el = $('#dk-pf');
  if (!el) { el = document.createElement('div'); el.id = 'dk-pf'; el.className = 'dk-pf'; $('#sheet').appendChild(el); }
  el.hidden = false;
  const w = deskProofWork();
  if (!w) { el.innerHTML = `<p class="dk-empty">${esc(S('pdesk.noReady'))}</p>`; return; }
  const a = document.activeElement;
  if (a && el.contains(a) && a.tagName === 'INPUT' && a.type === 'text') { dk.stale = true; return; }
  dk.stale = false;
  setHtml('dk-pf', proofPageHtml(w, dk.proof.i, { ...deskOpts(), output: dk.output, canAccept: canAccept(w) }));
}
// Proven by me, or Not right (a note or a photo first): from a by-hand call (hand:<work>:<i>) or a proof full screen (pf:<work>:<i>).
async function deskProve(key, verdict) {
  const m = /^(hand|pf):(w[0-9a-f]+):(\d+)$/.exec(String(key || ''));
  if (!m || (verdict !== 'proven' && verdict !== 'failed')) return;
  const w = ((ui.snap && ui.snap.works) || []).find((x) => x.id === m[2]);
  const c = w && frozenChecks(w)[Number(m[3])];
  if (!c) return;
  const note = String(dk.drafts[key] || '').trim();
  const ph = dk.photos[key];
  if (ph && ph.saving) return;
  if (verdict === 'failed' && !note && !ph) { nudge(S('desk.proofNeedsNote')); return; }
  const body = { id: w.id, check: c.key, verdict, ...(note ? { note: note.slice(0, 1000) } : {}), ...(ph ? { photo: ph.path } : {}) };
  const said = S(verdict === 'proven' ? 'desk.proofProvenToast' : 'desk.proofNotRightToast', { text: c.text });
  if (await deskSend(key, '/api/works/prove', body, said)) { delete dk.photos[key]; toaster()(said); }
}
// A failed check back to its worker (docs/CHECKER.md step 5, POST /api/works/back, the person's): from a failure's
// call after the rounds (back:<work>:<i>) or a proof full screen (pf:<work>:<i>). `act`: send (Send back again, or
// Send it back with the checker off), note (Add a note for it), drop (Drop this check), override (Not a real
// failure), keep (a dropped check brought back). The note is the key's field.
async function deskBack(key, act) {
  const m = /^(back|pf):(w[0-9a-f]+):(\d+)$/.exec(String(key || ''));
  if (!m || !['send', 'note', 'drop', 'override', 'keep'].includes(act)) return;
  const w = ((ui.snap && ui.snap.works) || []).find((x) => x.id === m[2]);
  const c = w && frozenChecks(w)[Number(m[3])];
  if (!c) return;
  const note = String(dk.drafts[key] || '').trim();
  if (act === 'note' && !note) { nudge(S('desk.backNeedsNote')); const f = document.querySelector(`[data-dk-key="${CSS.escape(key)}"] input, [data-dk-key="${CSS.escape(key)}"] textarea`); if (f) f.focus(); return; }
  if (dk.busy.has(key)) return;
  // The call as it is now: once the hub has it, the next state can drop it before the answer comes back here (a race
  // that left Send back again with no line saying what was sent).
  const call = m[1] === 'back' ? deskCall(key) : null;
  dk.busy.add(key);
  render();
  const say = toaster();
  try {
    const r = await post('/api/works/back', { id: w.id, check: c.key, act, ...(note && act !== 'keep' ? { note: note.slice(0, 1000) } : {}) });
    const words = act === 'send' ? (r.typed ? S('desk.backSentToast', { text: c.text }) : S('desk.backNotTypedToast', { why: r.error || '' }))
      : act === 'note' ? S(r.typed ? 'desk.backNoteToast' : 'desk.backNoteKept')
        : act === 'drop' ? S('desk.backDroppedToast', { text: c.text }) : act === 'keep' ? S('desk.backKeptToast', { text: c.text }) : S('desk.backNotRealToast', { text: c.text });
    if (call) dk.sent[key] = { mark: call.mark, project: call.projectName, title: call.title, what: words, at: Date.now() };
    delete dk.drafts[key];
    say(words);
  } catch (e) { say.error(e.message); }
  finally { dk.busy.delete(key); dk.stale = false; render(); }
}
async function deskProofOutput(id) {
  if (!id) return;
  const o = dk.output[id];
  if (o && o.text != null) { delete dk.output[id]; render(); return; }
  dk.output[id] = { loading: true };
  render();
  try {
    const r = await fetch(`/api/works/proof/output?id=${encodeURIComponent(id)}`);
    if (r.status === 401) signedOut();
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    dk.output[id] = { text: j.text || '', cut: !!j.cut };
  } catch (e) { delete dk.output[id]; toaster().error(e.message); }
  render();
}
// A photo for the person's word: the phone's camera or its pictures, saved through the composer's route.
document.addEventListener('change', async (e) => {
  const inp = e.target.closest && e.target.closest('input[data-dk-photo]');
  if (!inp || !inp.files || !inp.files[0]) return;
  const key = inp.dataset.dkPhoto;
  const m = /^(hand|pf):(w[0-9a-f]+):/.exec(key);
  const w = m && ((ui.snap && ui.snap.works) || []).find((x) => x.id === m[2]);
  if (!w) return;
  const f = inp.files[0];
  dk.photos[key] = { name: f.name || 'photo.jpg', saving: true };
  render();
  try {
    const r = await post(`/api/inbox/${encodeURIComponent(w.project)}`, f, { 'X-Filename': encodeURIComponent(f.name || 'photo.jpg') });
    dk.photos[key] = { name: f.name || 'photo.jpg', path: r.path };
  } catch (err) { delete dk.photos[key]; toaster().error(err.message); }
  render();
});
// A swipe on a proof full screen: the next proof, or the one before.
let pfSwipe = null;
document.addEventListener('touchstart', (e) => { pfSwipe = dk.proof && e.target.closest && e.target.closest('#dk-pf .pf-page') && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
document.addEventListener('touchend', (e) => {
  if (!pfSwipe || !dk.proof || !e.changedTouches.length) return;
  const dx = e.changedTouches[0].clientX - pfSwipe.x, dy = e.changedTouches[0].clientY - pfSwipe.y;
  pfSwipe = null;
  const w = deskProofWork();
  if (!w || Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx)) return;
  const i = dk.proof.i + (dx < 0 ? 1 : -1);
  if (i >= 0 && i < frozenChecks(w).length) openDeskProof(w.id, i);
}, { passive: true });

// ---- a session's chat (DESK-010 on the phone): bubbles, the newest at the foot, older pages on asking.
// ---- A project's page (docs/NAVIGATION.md, the navigation picture A): on the Desk, its bottom bar's place lit; the
// hub composes it (GET /api/project/page), the calls are the Desk's. Read again with the state, every few seconds.
function openDeskProject(id) {
  if (!dk.project || dk.project.id !== id) dk.scrollY = window.scrollY;
  dk.chat = null; dk.trace = null; dk.live = null; dk.proof = null; dk.one = null;
  dk.project = { id, page: dk.project && dk.project.id === id ? dk.project.page : null, at: 0, doneAll: false, brief: null };
  dk.sheet = null;
  ui.sel = id;
  history.replaceState(null, '', `#/desk/project/${encodeURIComponent(id)}`);
  window.scrollTo(0, 0);
  render();
}
function closeDeskProject() {
  dk.sheet = null;
  dk.project = null;
  history.replaceState(null, '', '#/desk');
  render();
  requestAnimationFrame(() => window.scrollTo(0, dk.scrollY || 0));
}
async function loadDeskProject() {
  const pr = dk.project;
  if (!pr || pr.loading) return;
  pr.loading = true;
  pr.at = Date.now();
  try {
    const r = await getJson(`/api/project/page?id=${encodeURIComponent(pr.id)}`);
    if (dk.project === pr && r && r.page) { pr.page = r.page; pr.error = null; }
  } catch (e) { if (dk.project === pr) pr.error = e.message; }
  pr.loading = false;
  if (dk.project === pr && ui.view === 'desk') render();
}
function renderDeskProject() {
  const pr = dk.project;
  if (!pr.page || Date.now() - pr.at > 3000) loadDeskProject();
  const p = project(pr.id);
  const pics = p && p.brief ? p.brief.pictures || [] : [];
  const picsHtml = pics.length ? `<div class="pp-pics" id="pp-pics"><div class="card" style="overflow: hidden; display: flex; flex-direction: column; gap: 2px">${pics.map((x) => x.auto ? cardPicture(p, x, { esc, escRaw }) : `<img class="pic" src="${escRaw(x.url)}" alt="${esc(x.alt)}">`).join('')}</div></div>` : '';
  // The iPad sideways (the picture A-project-mac.png): its folder and name at the page's head, two columns.
  const wide = padA() ? { head: `${p && p.folderShort ? `<div class="pp-folder">${esc(p.folderShort)}</div>` : ''}<h1 class="pp-name">${esc((p && p.name) || pr.id)}</h1>`, cols: true } : {};
  setHtml('dk', projectPageHtml(deskNow(), pr.page, { ...deskOpts(), doneAll: pr.doneAll, brief: pr.brief, tools: ppToolsHtml(p), sheetMore: phoneNav(), talk: true, pics: picsHtml, ...wide }));
  if (gallery) gallery.sync();
}
// The brief whole, in its card (GET /api/brief), and folded again.
async function deskBrief(id) {
  const pr = dk.project;
  if (!pr || pr.id !== id) return;
  if (pr.brief) { pr.brief = null; render(); return; }
  const b = pr.brief = { loading: true };
  render();
  try {
    const j = await getJson(`/api/brief?project=${encodeURIComponent(id)}`);
    if (pr.brief === b) pr.brief = { text: (j && j.text) || '' };
  } catch (e) { if (pr.brief === b) pr.brief = { error: e.message }; }
  if (dk.project === pr) render();
}
// What the old project view gave a project that its page carries on the phone (docs/NAVIGATION.md, "The old project
// view on the phone"): New session with the assistant and model its new sessions start with; a session not in a
// project, Add to a project and New project from this folder; an idle project with no session, its last conversation.
function ppToolsHtml(p) {
  if (!p || p.cpOnly) return '';
  if (p.unowned) return unCardHtml(p);
  const out = [];
  // New work: the plan drafted with the person, the piece of work it starts (the old view's New plan, its draft kept).
  const work = briefable(p) && !p.plan ? `<button class="btn pri ps-nsbtn" data-act="plan-new" data-pid="${escRaw(p.id)}">${PS_I.plus}${esc(S(p.planDraft ? 'pp.openDraft' : 'pp.newWork'))}</button>` : '';
  const ses = p.folder ? `<button class="btn ps-nsbtn" data-act="ps-new" data-pid="${escRaw(p.id)}">${PS_I.plus}${esc(S('pstart.button'))}</button>` : '';
  if (work || ses) out.push(`<div class="pp-tools"><div class="pp-tools-b">${work}${ses}</div>${p.folder ? `<div class="pp-pas">${pasHtml(p)}</div>` : ''}</div>`);
  const { s, state } = view(p);
  const c = !s && state === 'idle' && !p.machine && p.folder ? psLastOf(p) : null;
  if (c) out.push(psLastHtml(p, c));
  return out.join('');
}
// A session's sheet (its row's "..."): what the old view showed of the session shown, for this one: its context and
// memory, the hand-off (Hand off now, its card), Show on Mac, Move to Ravenry for one in another terminal, its Live
// screen and its chat.
function ppSheetHtml() {
  const key = dk.sheet && dk.sheet.key;
  if (!key || ui.view !== 'desk') return '';
  const i = key.indexOf('/');
  const p = project(key.slice(0, i));
  const sf = key.slice(i + 1);
  const s = p && p.sessions.find((x) => x.surfaceId === sf);
  if (!s) return '';
  const row = ((dk.project && dk.project.page && dk.project.page.sessions) || []).find((x) => x.key === key);
  const name = (row && row.name) || s.topic || p.name;
  const at = `data-pid="${escRaw(p.id)}" data-sf="${escRaw(sf)}" `;
  const ctx = s.ctx;
  const hc = handoffCfg();
  const past = !!(hc.enabled && ctx && ctx.pct >= hc.threshold);
  const ctxRow = s.program ? '' : `<div class="pp-ss-r"><span class="t2" id="pp-ss-ctx">${esc(S('pp.ssContext'))}</span><div class="bar" role="meter" aria-labelledby="pp-ss-ctx" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${ctx ? Math.round(ctx.pct) : 0}" aria-valuetext="${esc(ctxLabel(ctx))}"><div class="f" style="width: ${ctx ? ctx.pct.toFixed(1) : 0}%; background: ${past ? 'var(--work)' : 'var(--tx)'}"></div>${hc.enabled ? `<div class="m" style="left: ${hc.threshold}%"></div>` : ''}</div><span class="num">${esc(ctxLabel(ctx))}</span></div>`;
  const memRow = s.memKb != null || s.live ? `<div class="pp-ss-r"><span class="t2">${esc(S('pp.ssMemory'))}</span><span class="num ${s.memKb != null ? '' : 't3'}">${esc(s.memKb != null ? fmtMem(s.memKb) : S('pp.ssNotMapped'))}</span></div>` : '';
  const band = s.phoneMove ? psBandHtml(p, s, s.phoneMove) : '';
  const acts = [
    `<button class="btn sm" data-dk="pp-ss-live" data-dk-key="${esc(key)}">${esc(S('pp.ssLive'))}</button>`,
    `<button class="btn sm" data-dk="chat" data-dk-key="s:${esc(key)}">${esc(S('pp.chat'))}</button>`,
    handoffButton(s, at),
    openButton(p, s, at),
  ].join('');
  return `<div class="scrim" data-dk="pp-ss-close"></div><div class="bsheet pp-ss" role="dialog" aria-modal="true" aria-label="${esc(name)}"><div class="grab"></div><div class="bs-head"><span class="bs-title">${esc(name)}</span><span style="flex: 1"></span><button class="bs-done" data-dk="pp-ss-close">${esc(S('pp.ssDone'))}</button></div><div class="pp-ss-sub t3">${esc([s.assistant ? asShort(s.assistant) : '', p.name].filter(Boolean).join(' · '))}</div>${ctxRow}${memRow}${handoffCard(p, s)}${band}<div class="pp-ss-acts">${acts}</div></div>`;
}
function ppSheetClose() {
  if (!dk.sheet) return;
  const key = dk.sheet.key;
  dk.sheet = null;
  render();
  document.querySelector(`[data-dk="pp-ses-more"][data-dk-key="${CSS.escape(key)}"]`)?.focus();
}
// Drawn over whatever the Desk shows (a project's page, a Live screen, a chat): a layer of its own on the page.
function renderSessionSheet() {
  let host = document.getElementById('pp-ss-host');
  // Inside the board's root, whose colours and type it takes.
  if (!host) { if (!dk.sheet) return; host = document.createElement('div'); host.id = 'pp-ss-host'; $('#mc').appendChild(host); }
  setHtml('pp-ss-host', ppSheetHtml());
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dk.sheet) { e.preventDefault(); ppSheetClose(); } });

function openDeskChat(key, { last = false, after = null } = {}) {
  dk.sheet = null;
  const k = key.startsWith('s:') ? key.slice(2) : key;
  const i = k.indexOf('/');
  const pid = k.slice(0, i), sf = k.slice(i + 1);
  const row = (((ui.snap && ui.snap.desk) || {}).sessions || []).find((x) => x.key === k);
  const p = project(pid);
  const s = p && p.sessions.find((x) => x.surfaceId === sf);
  // Opened from a Trace or a Live screen: Back still lands where the Desk was.
  if (!dk.trace && !dk.live) dk.scrollY = window.scrollY;
  if (dk.trace || dk.live) { dk.trace = null; dk.live = null; history.replaceState(null, '', deskUnder()); }
  dk.chat = { key: k, pid, sf, projectName: (row && row.projectName) || (p && p.name) || pid, title: (row && row.title) || (s && s.topic) || '', work: row ? row.work : null, trace: traceHref(pid, sf), older: [], items: [], before: null, loading: true, error: null, last, after, at: 0, fresh: true };
  // Opened before: its last items at once, from what this page kept of it, then what is new.
  const kept = chatKept.get(k);
  // Read just below, so marked read now: render() (and each state after it for 4 s) does not read it a second time
  // (deskChatTick). A chat kept from before is not loading, and its read time was 0, so the render here read it at
  // once beside the read below: two reads for each open of a chat opened before.
  if (kept) Object.assign(dk.chat, kept, { loading: false, at: Date.now() });
  if (!padA()) window.scrollTo(0, 0);
  render();
  if (kept && !last && !after) { dk.chat.fresh = false; pane.foot(); }
  loadDeskChat();
}
// The chat open here whose session hands off goes to its fresh session (2026-12-16: "After a hand off the old chat
// stays focused"; hub/docs/HANDOFF.md, Where the hand-off lands): as soon as the Desk lists the fresh one, its chat in
// the old one's place, the words typed and not sent still in the box (dk.drafts.chat) and the files added with them.
// The old session's link (its fresh session's id and tab) is kept from when the board listed it: the old one can leave
// the board before the fresh one is on it. Once a hand-off: the old chat opened again stays.
const chatHandOffs = new Map(); // old chat key -> { sid, surface }
const chatFollowed = new Set(); // old chat keys whose hand-off moved the chat
function deskChatFollow(snap) {
  const c = dk.chat;
  if (!c || chatFollowed.has(c.key)) return;
  const p = (snap.projects || []).find((x) => x.id === c.pid);
  const old = p && p.sessions.find((x) => x.surfaceId === c.sf);
  const was = chatHandOffs.get(c.key) || {};
  if (old && handedOff(old) && !(old.handoff && old.handoff.resumeError) && (old.freshSession || old.freshSurface)) chatHandOffs.set(c.key, { sid: old.freshSession || was.sid || null, surface: old.freshSurface || was.surface || null });
  const h = chatHandOffs.get(c.key);
  if (!h) return;
  const keys = (pick) => (snap.projects || []).flatMap((q) => (q.sessions || []).filter((x) => `${q.id}/${x.surfaceId}` !== c.key && pick(x)).map((x) => `${q.id}/${x.surfaceId}`));
  const to = (h.sid && keys((x) => x.sessionId === h.sid)[0]) || (h.surface && keys((x) => sameTab(x.surfaceId, h.surface))[0]) || null;
  if (!to || !(((snap.desk || {}).sessions || []).some((r) => r.key === to))) return;
  chatFollowed.add(c.key);
  chatHandOffs.delete(c.key);
  const picks = c.picks || [], back = dk.scrollY;
  openDeskChat(`s:${to}`);
  dk.scrollY = back;
  if (dk.chat && picks.length) { dk.chat.picks = picks; renderDeskChat(); }
}
function closeDeskChat() {
  dk.sheet = null;
  dk.chat = null;
  render();
  if (!padA()) requestAnimationFrame(() => window.scrollTo(0, dk.scrollY || 0));
}
// His words as sent and as the transcript keeps them, told the same (2026-12-01, firefret: a "! command" sent from
// the phone stayed on its way for good under the replies written after it): spaces and line breaks as one space (a
// paste's breaks, a queued message's), dashes and quotes plain (a command is typed plain, claude.mjs plainCommand),
// "!" with one space after it; a long message the same when one is cut where the other goes on (the chat gives the
// first 16 KB of his message, chat.mjs YOU_MAX).
const chatWords = (s) => String(s || '').replace(/\u2014/g, '--').replace(/\u2013/g, '-').replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"').replace(/[\u2018\u2019\u201A]/g, "'").replace(/\s+/g, ' ').trim().replace(/^!\s*/, '! ');
function chatSameWords(a, b) {
  const x = chatWords(a), y = chatWords(b);
  if (x === y) return true;
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  return s.length >= 4000 && l.startsWith(s);
}
// His own command on its way ("! npm test" runs in its shell, "/compact" in Claude Code): drawn as the transcript
// will have it, monospace, running until what it gave back comes (2026-12-01: "Sending a ! has no feedback in the new
// chat"). {} for words.
function chatCommand(text) {
  const w = String(text || '').trim();
  if (/^!\s*\S/.test(w)) return { text: w.replace(/^!\s*/, '! '), shell: true, run: { state: 'running' } };
  if (/^\/[^\s/]+/.test(w)) return { slash: true, run: { state: 'running' } };
  return {};
}
// Whether one of his commands is on its way or still running: the chat read again every 2 s while it is.
function chatRunning(c) {
  return !c.loading && ((c.pending || []).some((x) => chatCommand(x.text).run) || c.items.some((x) => x.run && x.run.state === 'running'));
}
// What is shown before the transcript has it (his words on their way, a card answered here), in time order among
// what it has: never under what was written after it. `at`: the hub's clock (ISO).
function chatInTime(items, more) {
  const out = items.slice();
  for (const it of more) {
    const t = Date.parse(it.at || '') || 0;
    let k = out.length;
    while (k > 0 && (Date.parse(out[k - 1].at || '') || 0) > t) k--;
    out.splice(k, 0, it);
  }
  return out;
}
// An answered pick's picture the hub no longer keeps: its row says its words alone, no broken picture.
document.addEventListener('error', (e) => { const i = e.target; if (i && i.tagName === 'IMG' && i.classList.contains('th') && i.closest('.ch-cd')) i.hidden = true; }, true);
async function loadDeskChat({ older = false, full = false } = {}) {
  const c = dk.chat;
  if (!c || (older && (!c.before || c.loadingOlder))) return;
  if (older) { c.loadingOlder = true; renderDeskChat(); }
  const before = older ? c.olderBefore || c.before : null;
  // Once read, only what is new: the newest exchanges from the one it read last (the hub's `next`), as the events
  // stream says its session writes (chatwatch, event chat).
  const from = !older && !full && !c.loading && c.next ? c.next : null;
  const n = older ? 0 : (c.reads = (c.reads || 0) + 1);
  let j = null;
  try {
    j = await hubRead(`/api/desk/chat?key=${encodeURIComponent(c.key)}${before ? `&before=${encodeURIComponent(before)}` : ''}${from ? `&tail=${encodeURIComponent(from)}` : ''}`, S('desk.chatRetrying'));
  } catch (e) {
    // Its place no longer one of its transcript's (replaced): read whole again.
    if (from && !e.again && dk.chat === c) { c.next = null; loadDeskChat({ full: true }); return; }
    if (dk.chat === c && (older || n > (c.got || 0))) {
      c.loading = false; c.loadingOlder = false;
      if (e.again) {
        // Not read this time (no answer in time, the connection, the hub busy): said while nothing shows, read again.
        if (!older) { c.retry = true; readAgainIn(c, () => { if (dk.chat === c) loadDeskChat(); }); }
      } else {
        c.error = e.message;
        // A chat the hub cannot read (not a Claude Code session on this Mac): its bubble follows the board's row.
        // One that comes by itself (`soon`: a new session's, not written yet): read again every 2 s at most.
        c.soon = !!e.soon;
        if (!older && e.soon) { c.retryN = Math.min(c.retryN || 0, 1); readAgainIn(c, () => { if (dk.chat === c) loadDeskChat(); }); }
        if (!older) { c.retry = false; c.unread = true; c.at = Date.now(); settleChatWait(c, true); }
      }
      renderDeskChat();
    }
    return;
  }
  if (dk.chat !== c) return;
  // A read that comes back after a newer one (each poll, each read again) changes nothing.
  if (!older) { if (n < (c.got || 0)) return; c.got = n; c.retry = false; c.retryN = 0; clearTimeout(c.retryT); }
  const ch = $('#dk-ch');
  const fromBottom = ch ? pane.h() - pane.y() : 0;
  if (older) { c.older = [...(j.items || []), ...c.older]; c.olderBefore = j.before; c.loadingOlder = false; }
  else {
    // What is new joined to what it has (a tail), else the newest page (a tail too far back is one, `reset`).
    if (from && j.tail && !j.reset) c.items = chatJoin(c.items, j);
    else { c.items = j.items || []; if (j.reset) { c.older = []; c.olderBefore = undefined; } if (!c.older.length) c.before = j.before; }
    c.next = j.next || null;
    // On another machine (docs/REMOTE.md): his files went there, its replies carry what it made there.
    if (j.machine) c.machine = j.machine;
    if (j.machineKind) c.machineKind = j.machineKind;
    // Its machine asleep or not answering (docs/REMOTE.md, F4): the state its chat ends with, his words that wait.
    c.away = j.machine ? j.away || null : null;
    c.waiting = j.machine ? j.waiting || [] : [];
    if (Number.isFinite(j.now)) c.skew = j.now - Date.now();
    // His words on their way are shown until the transcript has them: the same words (chatSameWords), said since he
    // sent them, with as many files (a picture the session took in as its own is one of its images), each message of
    // the transcript his once.
    const skew = c.skew || 0;
    const taken = new Set();
    const left = (c.pending || []).filter((x) => {
      if (x.state === 'failed') return true;
      // Waiting for its machine: the hub has it now (c.waiting draws it).
      if (x.state === 'waits' && (c.waiting || []).some((w) => chatSameWords(w.text, x.text))) return false;
      const it = c.items.find((y) => !taken.has(y) && y.kind === 'you' && Date.parse(y.at || '') - skew >= x.at - 5000 && (y.files || []).length + (y.images || []).length === (x.files || []).length && chatSameWords(y.text, x.text));
      if (it) taken.add(it);
      return !it;
    });
    if (c.wait && left.length < (c.pending || []).length) c.wait.recorded = true;
    c.pending = left;
    settleChatWait(c, true);
  }
  c.error = null;
  c.soon = false;
  c.unread = false;
  c.loading = false;
  c.at = Date.now();
  chatKeep(c);
  renderDeskChat();
  requestAnimationFrame(() => {
    if (older) { pane.to(pane.h() - fromBottom); return; }
    if (c.fresh) {
      c.fresh = false;
      const lastReply = c.last ? [...document.querySelectorAll('#dk-ch [data-ch-reply]')].pop() : null;
      // Opened at an agent's result: the first reply written once it reported (desk-view.js bgListHtml).
      const after = Date.parse(c.after || '');
      const atAfter = Number.isFinite(after) ? [...document.querySelectorAll('#dk-ch [data-ch-reply][data-ch-at]')].find((el) => Date.parse(el.dataset.chAt) >= after - 1000) : null;
      if (atAfter) deskScrollChat(atAfter); else if (lastReply) deskScrollChat(lastReply); else pane.foot();
    }
  });
}
// A tail read joined to what the chat has (server/chat.mjs `tail`): its items from before where the tail starts (each
// item's `x`, where its exchange starts), the tail's after them; a card answered on the board the tail has again, once.
function chatJoin(items, j) {
  const lo = Number(j.before || 0);
  const keep = items.filter((x) => !(x.x != null && x.x >= lo));
  while (keep.length && keep[keep.length - 1].x == null) keep.pop();
  const had = new Set(keep.filter((x) => x.checkpoint).map((x) => x.checkpoint));
  return keep.concat((j.items || []).filter((x) => !(x.from === 'board' && x.checkpoint && had.has(x.checkpoint))));
}
// The chats read last (six), kept on this page: one opened again shows its last items at once.
const chatKept = new Map();
function chatKeep(c) {
  chatKept.delete(c.key);
  chatKept.set(c.key, { items: c.items, older: c.older, before: c.before, olderBefore: c.olderBefore, next: c.next, skew: c.skew, pending: (c.pending || []).filter((x) => x.state !== 'failed') });
  while (chatKept.size > 6) chatKept.delete(chatKept.keys().next().value);
}
// A page of the hub's for the chat, Trace or Live, given up after HUB_READ_MS (2026-11-30, the Android app: "can't see
// the chat": its first read waited behind the states the app was handed on the way back, and a read whose answer is
// lost never came, so it said "Reading its chat" for good). Rejected with `again` when it is worth reading again (no
// answer in time, the connection, the hub's 5xx), its message `words`; the hub's own refusal is final.
const HUB_READ_MS = 8000;
function hubRead(url, words) {
  return new Promise((ok, no) => {
    const again = () => no(Object.assign(new Error(words), { again: true }));
    const t = setTimeout(again, HUB_READ_MS);
    fetch(url).then(async (r) => {
      if (r.status === 401) signedOut();
      let j = null;
      try { j = await r.json(); } catch { j = null; }
      clearTimeout(t);
      if (r.ok && j) ok(j);
      else if (r.status >= 500 || !j) again();
      else no(Object.assign(new Error(j.error || `HTTP ${r.status}`), { soon: !!j.soon }));
    }, () => { clearTimeout(t); again(); });
  });
}
// Read again after a read that did not come: 1, 2, 4, 8, then every 10 s.
function readAgainIn(o, fn) {
  o.retryN = (o.retryN || 0) + 1;
  clearTimeout(o.retryT);
  o.retryT = setTimeout(fn, Math.min(10000, 1000 * 2 ** Math.min(o.retryN - 1, 4)));
}
function deskScrollChat(el) { const e = paneEl(); pane.to(Math.max(0, el.getBoundingClientRect().top - (e ? e.getBoundingClientRect().top - 12 : 76) + pane.y())); }
// ---- its bubble while the session works on a reply (the think picture A, picked 2026-11-30: "the phone chat
// doesn't show when the LLM is thinking before replying"). Shown at once on Send (c.wait, from this page), then
// from the hub: the chat's live item (its step, its tool, since when), or for a chat the hub cannot read the
// board's row of the session. The reply takes its place; with no reply it goes once the hub says the turn
// ended (two reads in a row with no live item) or the session stopped. Read again every 2 s while it shows.
const CHAT_WAIT_MAX = 60000;
function chatRow(c) { return (((ui.snap && ui.snap.desk) || {}).sessions || []).find((x) => x.key === c.key) || null; }
// Its machine away (docs/REMOTE.md, F4): the state its chat ends with (the Desk's row is newer than the chat's read),
// the words that wait for it, the row's key for Wait and Try again, and whether a turn was running.
function chatAway(c) {
  const r = chatRow(c);
  const away = r ? r.away || null : c.away || null;
  // His words the hub keeps for it, and those it just took (until the next read has them).
  const kept = c.waiting || [];
  const just = (c.pending || []).filter((x) => x.state === 'waits' && !kept.some((w) => chatSameWords(w.text, x.text))).map((x) => ({ text: x.text, at: new Date(x.at).toISOString(), files: x.files || [] }));
  return { away, waiting: [...kept, ...just], rowKey: c.key, working: !!(r ? r.group === 'moving' : c.items.some((x) => x.running)), busy: dk.busy };
}
// What the hub says runs now: { text, tool, since (hub clock ms) } or null.
function chatLive(c) {
  if (c.unread) {
    const r = chatRow(c);
    return r && r.group === 'moving' ? { text: r.now || '', tool: r.nowTool || null, since: Date.parse(r.nowSince || r.nowAt || ''), bg: r.nowBg || null } : null;
  }
  const it = c.items.length ? c.items[c.items.length - 1] : null;
  return it && it.kind === 'live' ? { text: it.text || '', tool: it.tool || null, since: Date.parse(it.since || ''), bg: it.bg || null } : null;
}
// After a read (`read`), or as the board changes: whether the bubble shown since Send can go.
function settleChatWait(c, read) {
  const w = c.wait;
  if (!w) return;
  if (chatLive(c)) { w.seen = true; w.quiet = 0; return; }
  const skew = c.skew || 0;
  const last = c.items.length ? c.items[c.items.length - 1] : null;
  // Its reply, or its turn stopped by him (Esc, Stop): the bubble goes.
  const replied = !c.unread && last && (last.kind === 'reply' || last.kind === 'stopped') && Date.parse(last.at || '') - skew >= w.at - 2000;
  if (read && (w.recorded || w.seen)) w.quiet = (w.quiet || 0) + 1;
  if (replied || (w.quiet || 0) >= 2 || (Date.now() - w.at > CHAT_WAIT_MAX && !w.seen && !w.recorded)) c.wait = null;
}
// The bubble to draw, or null.
function chatThink(c) {
  const live = chatLive(c);
  const p = c.sf ? (project(c.pid) || { sessions: [] }).sessions.find((x) => x.surfaceId === c.sf) : null;
  const who = asShort(p && p.assistant);
  if (live) return { who, text: live.text, tool: live.tool, since: Number.isFinite(live.since) ? live.since - (c.skew || 0) : c.wait ? c.wait.at : NaN, bg: live.bg || null, key: c.key };
  if (c.wait) return { who, text: '', tool: null, since: c.wait.at };
  return null;
}
// While the bubble shows: its seconds every second, the chat read again every 2 s.
let chatPulse = null;
function chatPulseOn(on) {
  if (!on) { if (chatPulse) { clearInterval(chatPulse); chatPulse = null; } return; }
  if (chatPulse) return;
  let n = 0;
  chatPulse = setInterval(() => {
    const c = dk.chat;
    if (!c || ui.view !== 'desk') { chatPulseOn(false); return; }
    for (const el of document.querySelectorAll('#dk-ch [data-ch-since]')) {
      const words = workedFor(Date.now() - Number(el.dataset.chSince), S);
      if (el.textContent !== words) el.textContent = words;
    }
    // A command still running: for how long, on the hub's clock.
    for (const el of document.querySelectorAll('#dk-ch [data-ch-run]')) {
      const s = Math.floor((Date.now() + (c.skew || 0) - Number(el.dataset.chRun)) / 1000);
      const words = s >= 5 ? S('desk.chatRunRunningFor', { time: runFor(s) }) : S('desk.chatRunRunning');
      if (el.textContent !== words) el.textContent = words;
    }
    if (++n % 2 || c.loading || c.loadingOlder) return;
    const atFoot = pane.atFoot();
    loadDeskChat().then(() => { if (atFoot && dk.chat === c) requestAnimationFrame(() => pane.foot()); });
  }, 1000);
}
// The Desk's calls of this chat's session still waiting for the person.
function chatCalls(c) {
  if (!ui.snap) return [];
  return deskNow().calls.filter((x) => (x.type === 'cp' || x.type === 'gate' || x.type === 'calls') && chatKeyOf(x) === `s:${c.key}`);
}
function renderDeskChat() {
  const c = dk.chat;
  if (!c) { chatPulseOn(false); return; }
  const more = !!(c.olderBefore !== undefined ? c.olderBefore : c.before);
  const think = c.loading ? null : chatThink(c);
  // The hub's live item is drawn as the bubble, last, under any words still on their way; the steps of the turn
  // running in the transcript (the hub marks them `running`) are the bubble's (its step, its tool), shown once the
  // turn ends. Every reply shows as soon as it is written, also while the session still works (2026-11-30: a reply
  // written before its background agent finished was hidden behind the bubble).
  const live = !c.unread && c.items.length && c.items[c.items.length - 1].kind === 'live';
  // His words on their way, in time order on the hub's clock (chatInTime).
  const skew = c.skew || 0;
  let items = chatInTime([...c.older, ...c.items.filter((x) => x.kind !== 'live' && !(live && x.running))], (c.pending || []).filter((x) => x.state !== 'waits').map((x) => ({ kind: 'you', at: new Date(x.at + skew).toISOString(), text: x.text, files: x.files || [], ...chatCommand(x.text), sending: x.state === 'sending' || x.state === 'failed' ? x.state : null, why: x.why || null, draft: x.state === 'failed' && x.draft ? 1 : 0, pid: x.at })));
  // Its calls still waiting for the person (a pick, an ask, an approve, a secret, its own question, a plan gate), as
  // the Desk draws them and answered here, at the chat's foot after everything else, the oldest first, so what waits is
  // the last thing over the box: once answered, "You · on the card" (2026-11-30: "choice cards don't appear inside
  // chat, need to leave chat and find the card").
  let calls = [];
  if (!c.loading) {
    // Answered here: the card as it was asked with what he chose (else its line) until the hub's chat has it (10 min
    // at most), in time order.
    c.answered = (c.answered || []).filter((a) => Date.now() - a.at < 600000 && !c.items.some((it) => (it.kind === 'card' && a.cp && it.checkpoint === a.cp) || (it.kind === 'you' && Date.parse(it.at || '') - skew >= a.at - 5000)));
    items = chatInTime(items, c.answered.map((a) => ({ ...(a.card || {}), kind: 'card', at: new Date(a.at + skew).toISOString(), answer: (a.card && a.card.answer) || a.what })));
    const o = { ...deskOpts(), inChat: true };
    calls = chatCalls(c).sort((a, b) => (Date.parse(a.at || '') || 0) - (Date.parse(b.at || '') || 0)).map((x) => callCard(x, o));
  }
  chatPulseOn(!!think || chatRunning(c));
  setHtml('dk-ch-head', padA() ? padPanelHead('chat', c) : `<button class="dk-lk" data-act="pn-back">${esc(S('desk.backToDesk'))}</button><span class="dk-proj">${esc(c.projectName)}</span><span class="dk-ttl">${esc(ownTitle(c.projectName, c.title))}</span><a class="dk-lk" href="${escRaw(c.trace)}">${DI.trace}${esc(S('desk.trace'))}</a>`);
  // A card's box being typed in keeps its words, focus and caret: the chat is drawn again once it lets go.
  const a = document.activeElement;
  if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT') && a.closest && a.closest('#dk-ch')) dk.stale = true;
  else {
    chatPatch(document.getElementById('dk-ch'), c.loading ? `<p class="dk-empty">${esc(S('desk.chatLoading'))}</p>` : chatHtml(items, { t: S, key: c.key, more, loading: !!c.loadingOlder, error: c.error, soon: !!c.soon, retry: !!c.retry, think, calls, now: Date.now() + skew, openRuns: c.openRuns, openSent: c.openSent, machine: c.machine || (chatRow(c) || {}).machine || null, ...chatAway(c) }), !c.loading && !!c.drawn);
    if (!c.loading) c.drawn = true;
    for (const ta of document.querySelectorAll('#dk-ch .dk-card .dk-say textarea')) deskGrowOne(ta);
  }
  renderChatCompose(c);
}
// The chat drawn again as a chat app draws it (2026-12-01: "it should feel like a real chat app"): only the blocks
// whose words changed go in or out, the others stay the very elements they were (no redraw, no flicker, no picture
// read again); at its foot it stays at its foot, else the block at the top of the screen stays where it is; a block new
// under what was shown fades in (`anim`). A block's words are told the same without its running seconds (the pulse
// counts them in place).
const chatSame = (h) => h.replace(/(data-ch-(?:since|run)="[^"]*"[^>]*>)[^<]*/g, '$1');
function chatPatch(el, html, anim) {
  if (!el || ui.html[el.id] === html) return;
  // Words selected in it hold it still: drawn once the selection goes (setHtml).
  if (HOLD_PHONE.matches && selectedIn(el)) { setHtml(el.id, html); return; }
  heldHtml.delete(el.id);
  const atFoot = pane.atFoot();
  const pe = paneEl();
  const edge = pe ? pe.getBoundingClientRect().top : 60;
  const top = atFoot ? null : [...el.children].find((x) => !x.classList.contains('ch-older') && x.getBoundingClientRect().bottom > edge);
  const topY = top ? top.getBoundingClientRect().top : 0;
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const old = [...el.children];
  const pool = new Map();
  old.forEach((x, i) => { if (x.__ch == null) return; const k = chatSame(x.__ch); if (!pool.has(k)) pool.set(k, []); pool.get(k).push(i); });
  const used = new Set();
  let last = -1;
  const out = [...tpl.content.children].map((n) => {
    const i = (pool.get(chatSame(n.outerHTML)) || []).find((x) => x > last && !used.has(x));
    if (i != null) { used.add(i); last = i; return old[i]; }
    n.__ch = n.outerHTML;
    return n;
  });
  // New under the last block kept, past those that took the place of a block gone there (the reply in its bubble's).
  const gone = old.filter((x, i) => i > last && !used.has(i)).length;
  const lastKept = out.reduce((m, x, i) => (old.includes(x) ? i : m), -1);
  const fade = out.filter((x, i) => i > lastKept && !old.includes(x)).slice(gone);
  old.forEach((x, i) => { if (!used.has(i)) x.remove(); });
  let prev = null;
  for (const x of out) { const at = prev ? prev.nextSibling : el.firstChild; if (at !== x) el.insertBefore(x, at); prev = x; }
  ui.html[el.id] = html;
  if (anim) for (const x of fade) { x.classList.add('ch-new'); x.addEventListener('animationend', () => x.classList.remove('ch-new'), { once: true }); }
  if (atFoot) pane.foot();
  else if (top && top.isConnected) { const d = top.getBoundingClientRect().top - topY; if (Math.abs(d) >= 0.5) pane.to(pane.y() + d); }
}
// The chat's box (the attach picture A): what was picked over the words, each with its remove mark, the words and
// Send in one box, the proof note's square photo button left of it (the attach place picture A). A tap on it opens
// the phone's own menu (its photos, the camera, a file: an <input type="file"> with no accept). Drawn whole only
// while nothing in it has the focus, so typing keeps its field; the picks are drawn on their own.
// A worker on cards mid-turn (the steer picture A): its session row's stream, else null.
function chatSteer(c) {
  const r = chatRow(c);
  const st = r && r.stream;
  return st && st.drive !== 'terminal' && st.working ? { line: st.line || S('desk.nowWorking'), work: (r.work) || (st.work) || null } : null;
}
function renderChatCompose(c) {
  const busy = dk.busy.has('chat');
  const f = $('#dk-ch-foot');
  const picks = c.picks || [];
  // Mid-turn on cards: Send becomes Steer, Stop beside the box, and a line over it says what it runs, with Stop and say this.
  const steer = chatSteer(c);
  // On another machine: what he adds goes there, said under the box (the files picture A).
  const there = (chatRow(c) || {}).machine || c.machine || null;
  // Its machine away (docs/REMOTE.md, F4): what he says goes when it is back, said in the box and under it.
  const away = (chatRow(c) || {}).away || c.away || null;
  const ph = away ? S('desk.awayBoxPhone', { machine: away.machine }) : S('pdesk.sayToSession');
  // What changes the box (Steer or Send, where it goes); the line over it (what the turn runs, a new one each step) is
  // written in place below, never the box drawn again under the person's typing (2026-12-03: "typing is lagging").
  const mode = `${steer ? 'steer' : 'send'}|${there || ''}|${away ? 'away' : ''}`;
  // Drawn again with the words once they arrive (wordsOld), the field kept.
  if (f && (!f.querySelector('.ch-compose') || !f.contains(document.activeElement) || wordsOld(f) || f.dataset.mode !== mode)) keepField(f, () => {
    const was = ui.html['dk-ch-foot'];
    const sb = busy || dk.busy.has('chat-stop');
    const over = steer ? `<div class="ch-steer"><span class="dot"></span><span class="w">${esc(steer.line)}</span><button class="dk-lk" data-dk="chat-stopsay"${sb ? ' disabled' : ''}>${esc(S('desk.stopAndSay'))}</button></div>` : '';
    const send = steer ? `<button type="submit" class="steer" aria-label="${esc(S('desk.steerA11y'))}"${busy ? ' disabled' : ''}>${DI.steer}<span>${esc(S('desk.steer'))}</span></button>` : `<button type="submit" aria-label="${esc(S('desk.draftSend'))}"${busy ? ' disabled' : ''}>${DI.send}</button>`;
    const stop = steer ? `<button class="ch-stop" data-dk="chat-stop" aria-label="${esc(S('desk.stopTurnA11y'))}" title="${esc(S('desk.stopTurn'))}"${sb ? ' disabled' : ''}><span></span></button>` : '';
    setHtml('dk-ch-foot', `${over}<div class="ch-compose"><label class="ch-attach">${DI.camera}<input type="file" multiple data-ch-attach aria-label="${esc(S('desk.chatAddFile'))}"></label><div class="ch-box"><div class="ch-picks" id="dk-ch-picks"></div><form class="dk-say${steer ? ' steering' : ''}" data-dk-form="chat" data-dk-key="chat"><textarea name="say" rows="1" autocomplete="off" enterkeyhint="send" placeholder="${esc(ph)}" aria-label="${esc(ph)}"${busy ? ' disabled' : ''}>${esc(dk.drafts.chat || '')}</textarea>${send}</form></div>${stop}</div>${there ? `<p class="ch-there">${esc(away ? S('desk.awayBoxUnder', { machine: there }) : S('desk.picturesGoTo', { machine: there }))}</p>` : ''}`);
    f.dataset.mode = mode;
    // A new box holds no picks yet: they are drawn into it below.
    if (ui.html['dk-ch-foot'] !== was) ui.html['dk-ch-picks'] = null;
  });
  const sl = steer && f ? f.querySelector('.ch-steer .w') : null;
  if (sl && sl.textContent !== steer.line) sl.textContent = steer.line;
  const box = $('#dk-ch-picks');
  if (box) {
    // The box grows over the chat's end: the newest words stay in view over it.
    const atFoot = pane.atFoot();
    const was = box.offsetHeight;
    setHtml('dk-ch-picks', chatPicksHtml(picks, S));
    box.hidden = !picks.length;
    if (atFoot && box.offsetHeight !== was) pane.foot();
  }
  const form = f && f.querySelector('form.dk-say');
  if (form) form.classList.toggle('has', !!(String(dk.drafts.chat || '').trim() || picks.length));
  // The words wrap and the box grows with them, one line to four, then they scroll in it (the attach picture A).
  const ta = form && form.querySelector('textarea');
  if (ta) deskGrowOne(ta);
}
// Picked in the chat: each file saved at once through the composer's route (POST /api/inbox/<project>, the proof
// note's), shown over the words while it saves; Send waits for them and sends the saved paths with the words.
let chatPickN = 0;
function chatPick(files) {
  const c = dk.chat;
  if (!c || !files || !files.length) return;
  c.picks = c.picks || [];
  for (const file of files) {
    const img = /^image\/(png|jpeg|gif|webp)$/.test(file.type || '');
    const p = { id: `p${++chatPickN}`, name: file.name || (img ? 'photo.jpg' : 'file'), size: file.size, type: file.type || '', url: img ? URL.createObjectURL(file) : null, saving: true, path: null, sent: 0 };
    // Streamed (upload): a video of any size; its chip says how much the Mac has as it goes (chatPickProgress).
    p.up = upload(`/api/inbox/${encodeURIComponent(c.pid)}`, file, { 'X-Filename': encodeURIComponent(p.name) }, (sent) => { p.sent = sent; chatPickProgress(p); });
    p.saved = p.up
      .then((r) => { p.path = r.path; p.sent = p.size; })
      .catch((e) => { if (!e.aborted) toaster().error(S('desk.chatSaveFailed', { name: p.name, why: e.message })); if (c.picks) c.picks = c.picks.filter((x) => x !== p); })
      .finally(() => { p.saving = false; if (dk.chat === c) renderChatCompose(c); });
    c.picks.push(p);
  }
  renderChatCompose(c);
}
// A pick's chip as its upload goes: its words ("37% of 315 MB") and its bar, in place (never the box drawn again).
function chatPickProgress(p) {
  const el = document.querySelector(`[data-ch-pick="${p.id}"]`);
  if (!el) return;
  const pct = p.size ? Math.min(100, Math.floor((p.sent * 100) / p.size)) : 0;
  const sz = el.querySelector('.sz');
  if (sz) sz.textContent = S('desk.chatSaving', { pct, size: fileSize(p.size) });
  const bar = el.querySelector('.bar i');
  if (bar) bar.style.width = `${pct}%`;
}
function chatUnpick(id) {
  const c = dk.chat;
  if (!c || !c.picks) return;
  const p = c.picks.find((x) => x.id === id);
  // One still saving: its upload stopped (the Mac keeps nothing of it).
  if (p && p.saving && p.up && p.up.abort) p.up.abort();
  c.picks = c.picks.filter((x) => x.id !== id);
  if (p && p.url) URL.revokeObjectURL(p.url);
  renderChatCompose(c);
}
document.addEventListener('change', (e) => {
  const inp = e.target.closest && e.target.closest('input[data-ch-attach]');
  if (!inp) return;
  chatPick(Array.from(inp.files || []));
  inp.value = '';
});
// Said from the chat: shown at once with the session's bubble under it, typed into the session (POST
// /api/desk/reply), then read back from its transcript. Refused: the words go back in the box, the bubble goes.
// What was picked goes with the words: shown in his bubble at once (this phone's copies), sent once saved.
async function deskChatSend(text) {
  const c = dk.chat;
  if (!c) return;
  const picks = c.picks || [];
  if (!text && !picks.length) return;
  // Whole, however long; past what a session takes, said under the box with the words kept in it.
  if (sayTooLong(text)) return;
  // The same words sent again after they were not sent (nothing added): that bubble again, at its place in time,
  // never a second copy under the later replies.
  const was = !picks.length && (c.pending || []).find((x) => x.state === 'failed' && x.text === text && !(x.files || []).length);
  if (was) {
    delete dk.drafts.chat;
    const input = $('#dk-ch-foot textarea');
    if (input) { input.value = ''; deskGrowOne(input); }
    chatPost(c, was);
    return;
  }
  const mine = { text, at: Date.now(), files: picks.map((p) => ({ name: p.name, size: p.size, type: p.type, src: p.url })), picks };
  c.pending = [...(c.pending || []), mine];
  c.picks = [];
  delete dk.drafts.chat;
  const input = $('#dk-ch-foot textarea');
  if (input) { input.value = ''; deskGrowOne(input); }
  chatPost(c, mine);
}
// His message typed into the session (POST /api/desk/reply), as a chat app sends (2026-12-01: "when sending a message
// there's a delay before it appears"): his bubble in this frame with Sending under it, the box empty and still his
// (another can follow at once), the chat at its foot; the mark goes once the hub typed it. Refused: why under his
// bubble with Try again (chatRetry), and his words back in the box when it is empty.
async function chatPost(c, mine) {
  const say = toaster();
  const wait = { at: Date.now(), quiet: 0 };
  // His command runs in its shell or in Claude Code: its own bubble says it runs, not Claude's thinking one.
  if (!(chatCommand(mine.text).run && !mine.files.length)) c.wait = wait;
  mine.state = 'sending';
  mine.why = null;
  mine.draft = null;
  renderDeskChat();
  pane.foot();
  // One at a time, in order: the hub types one message at once (a second typed while the first still is would be
  // refused as half-typed words), so each goes once the one before it was typed.
  const turn = c.sendChain || Promise.resolve();
  let free;
  c.sendChain = turn.then(() => new Promise((r) => { free = r; }));
  try {
    await turn;
    const picks = mine.picks || [];
    await Promise.all(picks.map((p) => p.saved));
    const paths = picks.map((p) => p.path).filter(Boolean);
    if (paths.length < picks.length) mine.files = mine.files.filter((f, i) => picks[i].path);
    if (!mine.text && !paths.length) throw new Error(S('pdesk.sayItInWords'));
    const r = await post('/api/desk/reply', { projectId: c.pid, surfaceId: c.sf, text: mine.text, ...(paths.length ? { paths } : {}) });
    // Its machine away: the hub keeps his words and sends them once it is back (they show under the chat's end).
    mine.state = r && r.queued ? 'waits' : 'typed';
    if (r && r.queued && c.wait === wait) c.wait = null;
    // Steered (a worker on cards mid-turn): it reads the words after the call it is on.
    if (r && r.steered) say(S('desk.steeredToast', { title: c.title }));
  } catch (e) {
    mine.state = 'failed';
    mine.why = e.message;
    // His own half-typed words in its prompt were why: the bubble offers to clear them and send (chatClearSend).
    mine.draft = (e.body && typeof e.body.draft === 'string' && e.body.draft) || null;
    if (c.wait === wait) c.wait = null;
    const input = $('#dk-ch-foot textarea');
    if (dk.chat === c && mine.text && !String((input && input.value) || dk.drafts.chat || '').trim()) { dk.drafts.chat = mine.text; if (input) { input.value = mine.text; deskGrowOne(input); } }
  } finally { if (free) free(); else Promise.resolve().then(() => free && free()); }
  if (dk.chat !== c) return;
  renderDeskChat();
  setTimeout(() => { if (dk.chat === c) loadDeskChat(); }, 700);
}
// Try again under a message the hub refused.
function chatRetry(at) {
  const c = dk.chat;
  const mine = c && (c.pending || []).find((x) => x.at === at && x.state === 'failed');
  if (!mine) return;
  // The words put back in the box go with it, unless he has changed them since.
  const input = $('#dk-ch-foot textarea');
  if (input && input.value.trim() === mine.text) { input.value = ''; delete dk.drafts.chat; deskGrowOne(input); }
  chatPost(c, mine);
}
// A message not sent, dismissed (its x): gone from the chat.
function chatDismiss(at) {
  const c = dk.chat;
  if (!c || !(c.pending || []).some((x) => x.at === at && x.state === 'failed')) return;
  c.pending = c.pending.filter((x) => !(x.at === at && x.state === 'failed'));
  renderDeskChat();
}
// Not sent for his own half-typed words in its prompt: those words cleared (POST /api/desk/draft, left alone if they
// changed since the hub named them), then the message sent as Try again sends it.
async function chatClearSend(at) {
  const c = dk.chat;
  const mine = c && (c.pending || []).find((x) => x.at === at && x.state === 'failed' && x.draft);
  if (!mine) return;
  mine.state = 'sending';
  renderDeskChat();
  try {
    await post('/api/desk/draft', { projectId: c.pid, surfaceId: c.sf, act: 'clear', draft: mine.draft });
  } catch (e) {
    mine.state = 'failed';
    mine.why = e.message;
    mine.draft = null;
    renderDeskChat();
    return;
  }
  mine.state = 'failed';
  chatRetry(at);
}
// Stop (beside the box) and Stop and say this (over it): its turn interrupted, and the box's words sent at once after
// (POST /api/workers/stop, person-only). Stop and say this with nothing in the box says what to write.
async function deskChatStop(withWords) {
  const c = dk.chat;
  const steer = c && chatSteer(c);
  if (!c || !steer || !steer.work || dk.busy.has('chat-stop')) return;
  const input = $('#dk-ch-foot textarea');
  const text = withWords ? String((input && input.value) || dk.drafts.chat || '').trim() : '';
  // What was added to the box goes with the words, as Send sends it (chatPost).
  const picks = withWords ? c.picks || [] : [];
  const say = toaster();
  if (withWords && !text && !picks.length) { say.nudge(S('desk.stopAndSayEmpty')); return; }
  if (withWords && sayTooLong(text)) return;
  dk.busy.add('chat-stop');
  renderChatCompose(c);
  const mine = text || picks.length ? { text, at: Date.now(), files: picks.map((p) => ({ name: p.name, size: p.size, type: p.type, src: p.url })) } : null;
  if (mine) { c.pending = [...(c.pending || []), mine]; c.wait = { at: mine.at, quiet: 0 }; c.picks = []; delete dk.drafts.chat; if (input) { input.value = ''; deskGrowOne(input); } renderDeskChat(); }
  try {
    await Promise.all(picks.map((p) => p.saved));
    const paths = picks.map((p) => p.path).filter(Boolean);
    if (mine && paths.length < picks.length) mine.files = mine.files.filter((f, i) => picks[i].path);
    await post('/api/workers/stop', { work: steer.work, ...(text ? { text } : {}), ...(paths.length ? { paths } : {}) });
    say(text ? S('desk.stoppedSaidToast', { title: c.title, words: text.length > 60 ? text.slice(0, 60) + '...' : text }) : S('desk.stoppedToast', { title: c.title }));
  } catch (e) {
    say.error(e.message);
    if (mine) { c.pending = (c.pending || []).filter((x) => x !== mine); c.wait = null; dk.drafts.chat = text; c.picks = [...picks.filter((p) => p.path), ...(c.picks || [])]; }
  } finally { dk.busy.delete('chat-stop'); }
  renderDeskChat();
  setTimeout(() => { if (dk.chat === c) loadDeskChat(); }, 700);
}

// While a chat is open, its newest page is read again as the board changes (at most every 4 s).
function deskChatTick() {
  const c = dk.chat;
  if (!c || c.loading || ui.view !== 'desk' || Date.now() - c.at < 4000) return;
  const atFoot = pane.atFoot();
  c.at = Date.now();
  loadDeskChat().then(() => { if (atFoot && dk.chat === c) requestAnimationFrame(() => pane.foot()); });
}

// ---- Talk (docs/PHONE.md "Talk on the phone"; the talk1 phone picture C): opened from the Desk's Talk row
// (#/desk/talk), on Came out of this with the Talk tab beside it (a tap or a swipe); each item jumps to the reply
// it came from. public/talk-view.js draws it; the hub's talk routes take the person's word (POST /api/talk/say,
// /model, /stop, /end, /item), the same the Mac's Talk page posts.
function openDeskTalk({ tab = null } = {}) {
  if (!dk.chat && !dk.trace && !dk.live && !dk.proof && !dk.talk) dk.scrollY = window.scrollY;
  dk.chat = null; dk.trace = null; dk.live = null; dk.proof = null; dk.one = null;
  // The tab is chosen at the first draw when the board's state is not here yet (a cold start at #/desk/talk).
  // names: the project's name for a piece of work that needs a new project, as the person changes it (one for the strip
  // under the reply and its note); np: why Make the project was refused, by item.
  dk.talk = { tab: tab || (ui.snap ? firstTab(ui.snap.talk) : null), hit: null, more: null, editing: null, editText: null, sheet: null, fresh: true, names: {}, np: {} };
  history.replaceState(null, '', '#/desk/talk');
  window.scrollTo(0, 0);
  render();
}
function closeDeskTalk() {
  talkDictateStop();
  dk.talk = null;
  history.replaceState(null, '', '#/desk');
  render();
  requestAnimationFrame(() => window.scrollTo(0, dk.scrollY || 0));
}
const talkNow = () => (ui.snap && ui.snap.talk) || null;
const talkAtFoot = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40;
function talkToFoot() { window.scrollTo(0, document.documentElement.scrollHeight); talkNewest(); }
// Newest: shown while the talk's end is out of sight.
function talkNewest() {
  const b = $('#tk-new');
  if (b) b.hidden = !(dk.talk && dk.talk.tab === 'talk') || document.documentElement.scrollHeight - (window.innerHeight + window.scrollY) < 160;
}
window.addEventListener('scroll', () => { if (dk.talk && ui.view === 'desk') talkNewest(); }, { passive: true });
function renderDeskTalk() {
  const s = dk.talk;
  if (!s) return;
  const tk = talkNow();
  if (!s.tab) s.tab = firstTab(tk);
  // The wide board's head (a phone unfolded, an iPad): the phone's top bar is hidden there.
  setHtml('dk-tk-head', `<button class="dk-lk" data-act="pn-back">${esc(S('desk.backToDesk'))}</button><span class="dk-proj">${esc(S('talk.title'))}</span><span class="dk-ttl">${esc(talkSub(tk, S))}</span>${tk && tk.open ? `<button class="dk-lk" data-tk="end">${esc(S('talk.endTalk'))}</button>` : ''}`);
  setHtml('dk-tk-seg', talkSegHtml(tk, s.tab, S));
  const out = $('#dk-tk-out'), ch = $('#dk-tk-ch'), foot = $('#dk-tk-foot');
  out.hidden = s.tab !== 'out';
  ch.hidden = s.tab !== 'talk';
  foot.hidden = s.tab !== 'talk';
  // A project's name being typed (Make the project's field) keeps its place too: its column waits until the field lets go.
  const npTyping = (box) => { const a = document.activeElement; return !!(a && a.classList && a.classList.contains('tk-np-in') && box.contains(a)); };
  const np = { names: s.names, np: s.np, root: tk && tk.projectsRoot, works: (ui.snap && ui.snap.works) || [], busy: dk.busy, now: Date.now() };
  if (s.tab === 'out') {
    // An item's words being edited keep their place (the focus, the caret): the list waits until the field lets go.
    const a = document.activeElement;
    if (!(a && a.tagName === 'TEXTAREA' && out.contains(a)) && !npTyping(out)) setHtml('dk-tk-out', talkOutHtml(tk, { t: S, ...np, more: s.more, editing: s.editing, editText: s.editText }));
  } else {
    const was = talkAtFoot();
    const before = document.documentElement.scrollHeight;
    if (!npTyping(ch)) setHtml('dk-tk-ch', talkThreadHtml(tk, { t: S, hit: s.hit, ...np }));
    // The box keeps its words, its focus and its caret through the board's draws: only the model row and its button change.
    // Drawn again with the words once they arrive (wordsOld: its placeholder said "ptalk.placeholder"), the field kept.
    if (!$('#tk-in') || wordsOld(foot)) keepField(foot, () => { ui.html['dk-tk-foot'] = null; setHtml('dk-tk-foot', talkFootHtml(tk, { t: S, draft: dk.drafts.talk || '', busy: dk.busy.has('talk') })); const ti = $('#tk-in'); if (ti) deskGrowOne(ti); });
    else { setHtml('dk-tk-mrow', talkModelRowHtml(tk, S)); setHtml('dk-tk-send', talkSendHtml(tk, S, dk.busy.has('talk'))); }
    if (s.fresh) { s.fresh = false; if (!s.hit) requestAnimationFrame(talkToFoot); }
    else if (was && document.documentElement.scrollHeight !== before) requestAnimationFrame(talkToFoot);
    requestAnimationFrame(talkNewest);
  }
  setHtml('dk-tk-sheet', s.sheet === 'model' ? modelSheetHtml(tk, S) : s.sheet === 'end' ? endSheetHtml(S, dk.busy.has('talk-end')) : '');
}
function talkTab(tab) {
  const s = dk.talk;
  if (!s || s.tab === tab) return;
  s.tab = tab;
  s.more = null;
  if (tab === 'out') s.hit = null;
  s.fresh = tab === 'talk';
  render();
  if (tab === 'out') window.scrollTo(0, 0);
}
// An item's reply link: the Talk tab, that reply just under the tabs, ringed.
function talkJump(rid) {
  const s = dk.talk;
  if (!s || !rid) return;
  s.tab = 'talk';
  s.hit = rid;
  s.more = null;
  s.fresh = false;
  render();
  requestAnimationFrame(() => {
    const el = [...document.querySelectorAll('#dk-tk-ch [data-tk-reply]')].find((x) => x.dataset.tkReply === rid);
    if (!el) return;
    const under = $('#dk-tk-seg').getBoundingClientRect().bottom;
    window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - under - 14));
    talkNewest();
  });
}
// One of the person's words to the hub; the talk it answers with is drawn at once.
async function talkPost(url, body, key) {
  if (dk.busy.has(key)) return null;
  dk.busy.add(key);
  render();
  const say = toaster();
  try {
    const j = await post(url, body);
    if (j && j.talk && ui.snap) ui.snap.talk = j.talk;
    return j;
  } catch (e) { say.error(e.message); return null; }
  finally { dk.busy.delete(key); render(); }
}
function talkItemOf(id) {
  const tk = talkNow();
  if (!tk) return null;
  return (tk.items || []).find((i) => i.id === id) || (tk.past || []).flatMap((p) => p.items || []).find((i) => i.id === id) || null;
}
async function talkItem(id, action, text) {
  const s = dk.talk;
  const it = talkItemOf(id);
  const j = await talkPost('/api/talk/item', { id, action, ...(text != null ? { text } : {}) }, `item:${id}`);
  if (!j) return;
  if (s && (action === 'strike' || action === 'keep')) s.more = null;
  if (s && action === 'edit') { s.editing = null; s.editText = null; const f = document.activeElement; if (f && f.closest && f.closest('#dk-tk-out') && f.blur) f.blur(); }
  if (action === 'save') toaster()(S('talk.savedToast'));
  if (action === 'start') toaster()(S('talk.startedToast', { project: (it && it.work && it.work.projectName) || '' }));
  render();
}
// Make the project (the person's pick C): the name in the strip or the note (one name for both) to the hub, which makes
// the folder with its brief and records every piece of work of the group in it, not started; `project`: recorded in the project there
// is instead (offered when the name is one already). A refusal is said under the button, the name kept.
async function talkMake(id, project = null) {
  const s = dk.talk;
  const it = talkItemOf(id);
  if (!s || !it) return;
  const name = project ? null : npName(it, s.names).replace(/\s+/g, ' ').trim();
  if (!project && !name) { nudge(S('talk.npNameFirst')); return; }
  const key = `np:${id}`;
  if (dk.busy.has(key)) return;
  dk.busy.add(key);
  delete s.np[id];
  const a = document.activeElement;
  if (a && a.classList && a.classList.contains('tk-np-in') && a.blur) a.blur();
  render();
  try {
    const j = await post('/api/talk/make-project', project ? { id, project } : { id, name });
    if (j && j.talk && ui.snap) ui.snap.talk = j.talk;
    // The whole group is recorded at once (one new project, however many pieces of work wait for it).
    const w = j && j.item && j.item.work;
    const n = (j && j.items && j.items.length) || 1;
    if (w) toaster()(project ? S('talk.npRecordedIn', { project: w.projectName }) : n > 1 ? S('talk.npMadeToastN', { project: w.projectName, n }) : S('talk.npMadeToast', { project: w.projectName }));
  } catch (e) {
    const b = e.body || {};
    s.np[id] = { error: e.message, code: b.code || null, project: b.project || null };
  } finally { dk.busy.delete(key); render(); }
}
// Said in the box: the lead answers (a talk opens when none is). While it answers, the hub refuses another.
async function talkSay(text) {
  const tk = talkNow();
  if (tk && tk.talk && tk.talk.replying) { nudge(S('talk.waitForReply')); return; }
  // Whole, however long (2026-12-04: a pasted brief was cut at 8000 characters here); the hub says when it is past what
  // Talk takes, and the box keeps the words.
  const j = await talkPost('/api/talk/say', { text }, 'talk');
  if (!j) return;
  delete dk.drafts.talk;
  const input = $('#tk-in');
  if (input) { input.value = ''; deskGrowOne(input); }
  render();
  requestAnimationFrame(talkToFoot);
}
async function talkEnd() {
  const j = await talkPost('/api/talk/end', {}, 'talk-end');
  const s = dk.talk;
  if (!j || !s) return;
  s.sheet = null; s.tab = 'out'; s.hit = null; s.more = null; s.editing = null;
  toaster()(S('talk.endedToast'));
  render();
  window.scrollTo(0, 0);
}
// Keep talking about it: the item's words in the box, on the Talk tab, the keyboard up.
function talkKeep(id) {
  const s = dk.talk;
  const it = talkItemOf(id);
  if (!s || !it) return;
  s.tab = 'talk'; s.hit = null; s.more = null; s.fresh = true;
  dk.drafts.talk = it.text;
  render();
  const input = $('#tk-in');
  if (input) { input.value = it.text; deskGrowOne(input); input.focus(); input.setSelectionRange(it.text.length, it.text.length); }
  requestAnimationFrame(talkToFoot);
}
// The mic: the browser's own dictation where it has one, else the keyboard's (the box focused, said how).
let tkRec = null;
function talkDictateStop() { if (tkRec) { const r = tkRec; tkRec = null; try { r.stop(); } catch { /* gone */ } } const m = $('#dk-tk-foot .tk-mic'); if (m) m.classList.remove('on'); }
function talkDictate() {
  if (tkRec) { talkDictateStop(); return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const input = $('#tk-in');
  if (!SR) { if (input) input.focus(); nudge(S('ptalk.micKeyboard')); return; }
  const r = new SR();
  r.lang = navigator.language || 'en-US';
  r.interimResults = false;
  r.continuous = true;
  r.onresult = (ev) => {
    let add = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) add += ev.results[i][0].transcript;
    const el = $('#tk-in');
    if (!el || !add) return;
    el.value = (el.value ? el.value.replace(/\s*$/, ' ') : '') + add.trim();
    dk.drafts.talk = el.value;
  };
  r.onend = () => { if (tkRec === r) talkDictateStop(); };
  r.onerror = () => { talkDictateStop(); if (input) input.focus(); nudge(S('ptalk.micKeyboard')); };
  try { r.start(); tkRec = r; const m = $('#dk-tk-foot .tk-mic'); if (m) m.classList.add('on'); } catch { if (input) input.focus(); nudge(S('ptalk.micKeyboard')); }
}
function talkAct(a) {
  const k = a.dataset.tk;
  const id = a.dataset.tkId;
  const s = dk.talk;
  if (!s) return;
  if (k === 'tab') talkTab(a.dataset.tkTab);
  else if (k === 'jump') talkJump(a.dataset.tkReply);
  else if (k === 'newest') talkToFoot();
  else if (k === 'model' || k === 'end') { s.sheet = k; render(); const f = document.querySelector('#dk-tk-sheet .ck-opt.on, #dk-tk-sheet .tk-end-no'); if (f) f.focus({ preventScroll: true }); }
  else if (k === 'sheet-close') { s.sheet = null; render(); }
  else if (k === 'pick') { s.sheet = null; talkPost('/api/talk/model', { assistant: a.dataset.tkA, model: a.dataset.tkM || null }, 'talk-model'); }
  else if (k === 'end-yes') talkEnd();
  else if (k === 'stop') talkPost('/api/talk/stop', {}, 'talk-stop');
  else if (k === 'mic') talkDictate();
  else if (k === 'more') { s.more = s.more === id ? null : id; render(); }
  else if (k === 'edit') {
    s.editing = id; s.editText = null; s.more = null;
    render();
    const ta = document.querySelector('#dk-tk-out .tk-edit textarea');
    if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  } else if (k === 'edit-cancel') { s.editing = null; s.editText = null; render(); }
  else if (k === 'save') talkItem(id, 'save');
  else if (k === 'strike') talkItem(id, 'strike');
  else if (k === 'bring-back') talkItem(id, 'keep');
  else if (k === 'start') talkItem(id, 'start');
  else if (k === 'keep-talking') talkKeep(id);
  else if (k === 'np-into') talkMake(id, a.dataset.tkP);
}
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('[data-tk]');
  if (a && !a.disabled && dk.talk && ui.view === 'desk') { e.preventDefault(); talkAct(a); }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest && e.target.closest('[data-tk-form]');
  if (!f) return;
  e.preventDefault();
  if (f.dataset.tkForm === 'say') { const v = ($('#tk-in') || {}).value || ''; if (v.trim()) talkSay(v.trim()); else nudge(S('pdesk.sayItInWords')); return; }
  if (f.dataset.tkForm === 'edit') { const ta = f.querySelector('textarea'); const v = (ta && ta.value || '').replace(/\s+/g, ' ').trim(); if (v) talkItem(f.dataset.tkId, 'edit', v); }
  if (f.dataset.tkForm === 'make') talkMake(f.dataset.tkId);
});
document.addEventListener('input', (e) => {
  if (!dk.talk) return;
  // A project's name changed in the strip or the note: the same name in the other, and its folder under each.
  if (e.target.classList && e.target.classList.contains('tk-np-in')) {
    const id = e.target.dataset.tkName;
    const v = e.target.value;
    dk.talk.names[id] = v;
    delete dk.talk.np[id];
    for (const x of document.querySelectorAll('.tk-np-in')) if (x !== e.target && x.dataset.tkName === id && x.value !== v) x.value = v;
    const root = (talkNow() || {}).projectsRoot;
    for (const x of document.querySelectorAll('[data-tk-dir]')) if (x.dataset.tkDir === id) x.textContent = npFolder(root, v);
    return;
  }
  if (e.target.id === 'tk-in') {
    const ta = e.target;
    // A line break a keyboard put in without its keydown (a word being composed on a phone's keyboard): taken back,
    // and the words sent, as Enter does; the lines pasted or typed with Shift+Enter stay.
    if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') {
      const at = ta.selectionStart;
      const before = ta.value.slice(0, at).replace(/(\r\n|\r|\n)$/, '');
      ta.value = before + ta.value.slice(at);
      ta.setSelectionRange(before.length, before.length);
      dk.drafts.talk = ta.value;
      deskGrowOne(ta);
      const f = ta.closest('form');
      if (f && f.requestSubmit) f.requestSubmit();
      return;
    }
    dk.drafts.talk = ta.value;
    deskGrowOne(ta);
  } else if (e.target.closest && e.target.closest('#dk-tk-out .tk-edit')) dk.talk.editText = e.target.value;
});
// Talk's box: Enter sends, Shift+Enter starts a new line (its words keep their lines, as the Mac's), never while a
// word is being composed.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.target.id !== 'tk-in') return;
  e.preventDefault();
  const ta = e.target;
  if (e.shiftKey) {
    ta.setRangeText('\n', ta.selectionStart, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  const f = ta.closest('form');
  if (f && f.requestSubmit) f.requestSubmit();
});
// An item's words take no new line: Enter keeps them.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || !e.target.closest || !e.target.closest('#dk-tk-out .tk-edit')) return;
  e.preventDefault();
  const f = e.target.closest('form');
  if (f.requestSubmit) f.requestSubmit();
});
// Tap or swipe: a swipe left on Came out of this shows the talk, a swipe right on the talk shows Came out of this.
let tkSwipe = null;
document.addEventListener('touchstart', (e) => {
  tkSwipe = null;
  if (!dk.talk || dk.talk.sheet || e.touches.length !== 1 || !e.target.closest) return;
  if (!e.target.closest('#dk-tk') || e.target.closest('#dk-tk-foot, #dk-tk-sheet, input, textarea')) return;
  tkSwipe = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now() };
}, { passive: true });
document.addEventListener('touchend', (e) => {
  const sw = tkSwipe;
  tkSwipe = null;
  if (!sw || !dk.talk || !e.changedTouches.length) return;
  const dx = e.changedTouches[0].clientX - sw.x, dy = e.changedTouches[0].clientY - sw.y;
  if (Math.abs(dx) < 60 || Math.abs(dx) < 1.5 * Math.abs(dy) || Date.now() - sw.at > 800) return;
  if (dx < 0 && dk.talk.tab === 'out') talkTab('talk');
  else if (dx > 0 && dk.talk.tab === 'talk') talkTab('out');
}, { passive: true });

// ---- a session's Trace (docs/PHONE.md, "Trace on the phone"; the trace picture A): read only, the plan's
// steps with the calls made under each (GET /api/desk/trace, public/desk-view.js traceHtml), newest page first.
function openDeskTrace(key) {
  const k = key.startsWith('s:') ? key.slice(2) : key;
  const i = k.indexOf('/');
  if (i <= 0) return;
  const pid = k.slice(0, i), sf = k.slice(i + 1);
  const row = (((ui.snap && ui.snap.desk) || {}).sessions || []).find((x) => x.key === k);
  const p = project(pid);
  const s = p && p.sessions.find((x) => x.surfaceId === sf);
  // Its piece of work while not done (server/works.mjs workOf): a session out of its done work is named as its own.
  const w = ((ui.snap && ui.snap.works) || []).find((x) => x.state !== 'accepted' && (x.sessions || []).some((e) => e.surfaceId === sf && e.mine) && x.project === pid);
  // Back lands where the Desk was: the card the Trace link was on (a chat opened from the Desk keeps its own place).
  if (!dk.chat && !dk.trace && !dk.live) dk.scrollY = window.scrollY;
  dk.chat = null;
  dk.live = null;
  dk.trace = { key: k, pid, sf, projectName: (row && row.projectName) || (p && p.name) || pid, title: (w && w.title) || (row && row.title) || (s && s.topic) || '', plan: null, work: null, calls: [], before: null, more: false, first: null, reply: null, running: false, live: null, local: true, machine: null, open: new Set(), whole: {}, loading: true, fresh: true, error: null, at: 0 };
  history.replaceState(null, '', traceHref(pid, sf));
  if (!padA()) window.scrollTo(0, 0);
  render();
  loadDeskTrace();
}
function closeDeskTrace() {
  dk.trace = null;
  history.replaceState(null, '', deskUnder());
  render();
  if (!padA()) requestAnimationFrame(() => window.scrollTo(0, dk.scrollY || 0));
}
async function loadDeskTrace({ older = false } = {}) {
  const tr = dk.trace;
  if (!tr || (older && (!tr.before || tr.loadingOlder))) return;
  if (older) { tr.loadingOlder = true; renderDeskTrace(); }
  const before = older ? tr.before : null;
  let j = null;
  try {
    j = await hubRead(`/api/desk/trace?key=${encodeURIComponent(tr.key)}${before ? `&before=${encodeURIComponent(before)}` : ''}`, S('ptrace.retrying'));
  } catch (e) {
    if (dk.trace !== tr) return;
    tr.loading = false; tr.loadingOlder = false; tr.at = Date.now();
    // Not read this time: said while nothing shows, read again; what shows stays. The hub's refusal is said.
    if (e.again) { if (!older) { tr.retry = true; readAgainIn(tr, () => { if (dk.trace === tr) loadDeskTrace(); }); } }
    else { tr.retry = false; tr.error = e.message; }
    renderDeskTrace();
    return;
  }
  if (dk.trace !== tr) return;
  if (!older) { tr.retry = false; tr.retryN = 0; clearTimeout(tr.retryT); }
  const calls = j.calls || [];
  if (older) {
    // The earlier calls go above: the page keeps what the person was reading where it was.
    const fromBottom = pane.h() - pane.y();
    const have = new Set(tr.calls.map((c) => c.id));
    tr.calls = [...calls.filter((c) => !have.has(c.id)), ...tr.calls];
    tr.before = j.before;
    tr.olderLoaded = true;
    tr.loadingOlder = false;
    tr.more = !!tr.before;
    renderDeskTrace();
    requestAnimationFrame(() => pane.to(pane.h() - fromBottom));
    return;
  }
  // The newest page again: its calls replace theirs, the earlier pages already read stay.
  const ids = new Set(calls.map((c) => c.id));
  const oldest = calls.length ? Date.parse(calls[0].at || '') || 0 : Infinity;
  const kept = tr.olderLoaded ? tr.calls.filter((c) => !ids.has(c.id) && (Date.parse(c.at || '') || 0) <= oldest) : [];
  tr.calls = [...kept, ...calls];
  if (!tr.olderLoaded) tr.before = j.before;
  Object.assign(tr, { stream: j.stream || null, plan: j.plan || null, work: j.work || null, first: j.first || null, reply: j.reply || null, running: !!j.running, live: j.live || null, liveBg: j.liveBg || null, local: j.local !== false, machine: j.machine || null, machineKind: j.machineKind || null, files: j.files || null, title: j.title || tr.title, projectName: j.projectName || tr.projectName });
  tr.more = !!tr.before;
  // Like the chat: it opens at its newest call, and a refresh keeps the foot in view when the person was there.
  const follow = tr.fresh || deskAtFoot();
  tr.fresh = false;
  tr.loading = false;
  tr.error = null;
  tr.at = Date.now();
  renderPhoneNav();
  renderDeskTrace();
  if (follow) deskTraceToFoot(tr);
}
function deskAtFoot() { return pane.atFoot(); }
// To the foot now, and again as its pictures load, unless the person has scrolled up meanwhile.
function deskTraceToFoot(tr) {
  const foot = () => pane.foot();
  requestAnimationFrame(() => {
    if (dk.trace !== tr) return;
    foot();
    for (const img of document.querySelectorAll('#dk-tr-body img')) {
      if (img.complete) continue;
      const was = pane.h();
      img.addEventListener('load', () => { if (dk.trace === tr && pane.view() + pane.y() >= was - 40) foot(); }, { once: true });
    }
  });
}
// The head's live words, from the board's state: its state and since, its model, its context.
// The panel's head on the iPad sideways (pad-view.js): the session's tag, its model, its sheet and Close, its project
// and title, then Chat, Live screen and Trace, the context on Chat. `x`: the chat, Trace or Live screen shown.
function padPanelHead(tab, x) {
  const p = project(x.pid);
  const s = p && p.sessions.find((y) => y.surfaceId === x.sf);
  const row = (((ui.snap && ui.snap.desk) || {}).sessions || []).find((y) => y.key === x.key) || null;
  const ctx = s && s.ctx && !s.program && Number.isFinite(s.ctx.pct) ? { pct: s.ctx.pct } : null;
  return padPanelHeadHtml({
    tab, key: x.key, projectName: x.projectName, title: ownTitle(x.projectName, x.title), tabs: !x.shell,
    tag: x.work || (row && row.work) || x.shell ? '' : SW('desk.sessionTag'),
    machine: machineTag(x.machine || (row && row.machine), S, x.machineKind || (row && row.machineKind), (row && row.away) || x.away || null),
    model: deskTraceHead(x).model,
    more: x.shell ? '' : sesMore(x.key, x.title || x.projectName),
    ctx,
    words: { chat: SW('desk.chatTab'), live: SW('pp.ssLive'), trace: SW('desk.trace'), close: SW('desk.closeDetail'), context: ctx ? SW('desk.contextFootOnly', { pct: Math.round(ctx.pct) }) : '' },
  });
}
function deskTraceHead(tr) {
  const p = project(tr.pid);
  const s = p && p.sessions.find((x) => x.surfaceId === tr.sf);
  return { state: s ? s.state : null, since: s ? s.since : null, model: s ? s.modelName || s.modelShort || (s.stream && (s.stream.modelName || s.stream.model)) || null : null, tokens: s && s.ctx ? s.ctx.tokens : null, window: s && s.ctx ? s.ctx.window : null, stream: (s && s.stream) || tr.stream || null };
}
function renderDeskTrace() {
  const tr = dk.trace;
  if (!tr) return;
  const head = deskTraceHead(tr);
  const o = { t: S, now: Date.now(), head, open: tr.open, whole: tr.whole, confirm: dk.confirm, busy: dk.busy };
  if (head.stream) tr.stream = head.stream;
  setHtml('dk-tr-head', padA() ? padPanelHead('trace', tr) : `<button class="dk-lk" data-act="pn-back">${esc(S('desk.backToDesk'))}</button><span class="dk-proj">${esc(tr.projectName)}</span><span class="dk-ttl">${esc(ownTitle(tr.projectName, tr.title))}</span><button class="dk-lk" data-dk="chat" data-dk-key="${escRaw(`s:${tr.key}`)}">${DI.chat}${esc(S('ptrace.chat'))}</button>`);
  setHtml('dk-tr-st', traceStatus(head, o));
  setHtml('dk-tr-body', tr.loading ? `<p class="dk-empty">${esc(S('ptrace.loading'))}</p>` : tr.retry && !tr.calls.length && !tr.plan ? `<p class="dk-empty">${esc(S('ptrace.retrying'))}</p>` : tr.error && !tr.at ? `<p class="dk-empty">${esc(S('ptrace.cantRead'))} ${esc(tr.error)}</p>` : tr.error && !tr.calls.length && !tr.plan ? `<p class="dk-empty">${esc(S('ptrace.cantRead'))} ${esc(tr.error)}</p>` : traceHtml(tr, o));
}
// A line's output, whole (GET /api/desk/trace/output).
async function deskTraceWhole(id) {
  const tr = dk.trace;
  const c = tr && tr.calls.find((x) => x.id === id);
  if (!c || !c.ref || (tr.whole[id] && (tr.whole[id].loading || tr.whole[id].text != null))) return;
  tr.whole[id] = { loading: true };
  renderDeskTrace();
  try {
    const r = await fetch(`/api/desk/trace/output?key=${encodeURIComponent(tr.key)}&ref=${encodeURIComponent(c.ref)}`);
    if (r.status === 401) signedOut();
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    tr.whole[id] = { text: j.text, cut: !!j.cut };
  } catch (e) { tr.whole[id] = { error: e.message }; }
  if (dk.trace === tr) renderDeskTrace();
}
function deskTraceToggle(id) {
  const tr = dk.trace;
  if (!tr) return;
  if (tr.open.has(id)) tr.open.delete(id); else tr.open.add(id);
  renderDeskTrace();
}
// While a Trace is open, its newest page is read again: every 4 s while its session works, every 15 s at rest.
function deskTraceTick() {
  const tr = dk.trace;
  if (!tr || tr.loading || ui.view !== 'desk' || Date.now() - tr.at < (tr.running ? 4000 : 15000)) return;
  tr.at = Date.now();
  loadDeskTrace();
}
document.addEventListener('click', (e) => {
  const t = e.target;
  if (!t.closest || !t.closest('#dk-tr')) return;
  const older = t.closest('[data-tr-older]');
  if (older) { if (!older.disabled) loadDeskTrace({ older: true }); return; }
  const whole = t.closest('[data-tr-whole]');
  if (whole) { if (!whole.disabled) deskTraceWhole(whole.dataset.trWhole); return; }
  const line = t.closest('[data-tr-call] > .l');
  if (line) deskTraceToggle(line.parentElement.dataset.trCall);
});
document.addEventListener('keydown', (e) => {
  if ((e.key !== 'Enter' && e.key !== ' ') || e.defaultPrevented) return;
  const line = e.target.closest && e.target.closest('#dk-tr [data-tr-call] > .l');
  if (line && e.target === line) { e.preventDefault(); deskTraceToggle(line.parentElement.dataset.trCall); }
});

// ---- a session's Live screen (docs/PHONE.md, "Live screen on the phone"; the trace picture B): the session's
// screen alone, its lines wrapped to the phone (GET /api/live?as=text, public/desk-view.js screenHtml), read only.
// It opens from its Trace's Live screen link (Back returns to that Trace, where it was) and from the Desk's
// Moving and Waiting lines (Back: the Desk). Scrolled up, the screen holds still and Back to now brings the
// newest read; Keys (a session in a Ravenry pane) sends one key at a time to its tab (POST /api/keys).
const LS_ICON = {
  keys: '<svg class="ic" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="15" height="10" rx="2"/><path d="M5.5 8h1M9.5 8h1M13.5 8h1M6.5 12h7"/></svg>',
  down: '<svg class="ic" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 4v12M5 11l5 5 5-5"/></svg>',
};
function openDeskLive(key) {
  dk.sheet = null;
  const k = key.startsWith('s:') ? key.slice(2) : key;
  const i = k.indexOf('/');
  if (i <= 0) return;
  const pid = k.slice(0, i), sf = k.slice(i + 1);
  // From its Trace: Back returns to that Trace, where it was. From the Desk: Back lands where the Desk was.
  const tr = dk.trace && dk.trace.key === k ? dk.trace : null;
  const from = tr ? { trace: tr, y: window.scrollY } : dk.live && dk.live.key === k ? dk.live.from : null;
  if (!dk.chat && !dk.trace && !dk.live) dk.scrollY = window.scrollY;
  dk.chat = null;
  dk.trace = null;
  dk.live = { key: k, pid, sf, projectName: (tr && tr.projectName) || pid, title: (tr && tr.title) || '', from, text: null, pending: null, ver: null, readAt: null, away: null, error: null, loading: true, reading: false, polled: 0, keys: false, sent: null, q: Promise.resolve() };
  deskLiveNames(dk.live);
  history.replaceState(null, '', liveHref(pid, sf));
  if (!padA()) window.scrollTo(0, 0);
  render();
  loadDeskLive();
}
// Its project and title as the Trace names them (the piece of work's title, else the session's topic), from the board's state once it has come.
function deskLiveNames(l) {
  if (!ui.snap || (l.title && l.projectName !== l.pid)) return false;
  const row = ((ui.snap.desk || {}).sessions || []).find((x) => x.key === l.key);
  const p = project(l.pid);
  const s = p && p.sessions.find((x) => x.surfaceId === l.sf);
  const w = (ui.snap.works || []).find((x) => x.state !== 'accepted' && (x.sessions || []).some((e) => e.surfaceId === l.sf && e.mine) && x.project === l.pid);
  const was = l.projectName + '\u0000' + l.title;
  if (l.projectName === l.pid) l.projectName = (row && row.projectName) || (p && p.name) || l.pid;
  if (!l.title) l.title = (w && w.title) || (row && row.title) || (s && s.topic) || '';
  return was !== l.projectName + '\u0000' + l.title;
}
// Back: its Trace as it was, else the Desk where it was.
function closeDeskLive() {
  const l = dk.live;
  if (!l) return;
  if (!l.from || !l.from.trace) { deskLiveToDesk(); return; }
  dk.live = null;
  dk.trace = l.from.trace;
  history.replaceState(null, '', traceHref(dk.trace.pid, dk.trace.sf));
  render();
  if (!padA()) requestAnimationFrame(() => window.scrollTo(0, l.from.y));
}
function deskLiveToDesk() {
  dk.sheet = null;
  dk.live = null;
  history.replaceState(null, '', deskUnder());
  render();
  if (!padA()) requestAnimationFrame(() => window.scrollTo(0, dk.scrollY || 0));
}
const deskLiveSession = (l) => { const p = project(l.pid); return (p && p.sessions.find((x) => x.surfaceId === l.sf)) || null; };
async function loadDeskLive() {
  const l = dk.live;
  if (!l || l.reading) return;
  // Opened before the board's state came (a cold start on its address): whether its screen can be read at all is the
  // state's (a watch-only session says why), so the read waits for it.
  if (!ui.snap) return;
  const s = deskLiveSession(l);
  // A session the board watches but cannot read (no terminal it reads): said, no read.
  if (s && s.terminal === false) { l.none = s.cannot || S('plive.noScreen'); l.loading = false; l.polled = Date.now(); renderDeskLive(); return; }
  l.none = null;
  l.reading = true;
  let j = null;
  try {
    j = await hubRead(`/api/live?surface=${encodeURIComponent(l.sf)}&as=text${l.ver && l.text != null ? `&v=${l.ver}` : ''}`, S('plive.retrying'));
  } catch (e) {
    l.reading = false;
    // Not read this time, with nothing shown yet: said, and read again at the next tick (every 1.5 s).
    if (dk.live === l) { l.retry = !!e.again && l.text == null; l.error = l.retry ? null : e.message; l.loading = false; l.polled = Date.now(); renderDeskLive(); }
    return;
  }
  l.retry = false;
  l.reading = false;
  if (dk.live !== l) return;
  l.polled = Date.now();
  l.readAt = j.at;
  l.away = j.away || null;
  l.error = null;
  if (!j.same) {
    l.ver = j.ver;
    // At the foot (or the first read) the screen follows; scrolled up, the read waits for Back to now.
    if (l.text == null || deskAtFoot()) { l.text = j.text; l.links = j.links || []; l.pending = null; l.follow = true; }
    else { l.pending = j.text; l.pendingLinks = j.links || []; }
  }
  l.loading = false;
  renderDeskLive();
}
function renderDeskLive() {
  const l = dk.live;
  if (!l) return;
  if (deskLiveNames(l)) renderPhoneNav();
  const head = deskTraceHead(l);
  const o = { t: S, now: Date.now(), head };
  setHtml('dk-ls-head', padA() ? padPanelHead('live', l) : `<button class="dk-lk" data-act="pn-back">${esc(S(l.from ? 'plive.backToTrace' : 'desk.backToDesk'))}</button><span class="dk-proj">${esc(l.projectName)}</span><span class="dk-ttl">${esc(ownTitle(l.projectName, l.title))}</span>${l.shell ? '' : `<button class="dk-lk" data-dk="chat" data-dk-key="${escRaw(`s:${l.key}`)}">${DI.chat}${esc(S('ptrace.chat'))}</button>`}`);
  setHtml('dk-ls-st', traceStatus(head, o, S('plive.label')) + (dkLsSelected() ? `<span class="ls-held">${esc(S('plive.held'))}</span>` : ''));
  const empty = (words) => `<p class="ls-empty">${esc(words)}</p>`;
  const note = l.away ? `<p class="ls-note">${esc(l.away.words)}</p>` : l.error && l.text != null ? `<p class="ls-note">${esc(S('plive.notUpdating', { why: l.error }))}</p>` : '';
  // Its web links open, its files' paths copy (docs/FEATURES.md TERM-021): a pane's hyperlinks (OSC 8) on the line
  // they were on.
  const links = l.links || [];
  const lines = l.text ? screenHtml(l.text, { line: (t) => { const own = t.trim(); return lvText(t, own ? links.filter((k) => k.t && t.includes(k.t) && String(k.line || '').includes(own)) : []); } }) : '';
  const body = l.none ? empty(l.none)
    : l.loading ? empty(S('plive.loading'))
      : l.retry ? empty(S('plive.retrying'))
      : l.error && l.text == null ? empty(`${S('plive.cantRead')} ${l.error}`)
        : l.readAt == null && !lines ? empty(S('plive.notRead'))
          : note + (lines || empty(S('plive.nothing')));
  const was = ui.html['dk-ls-body'];
  setHtml('dk-ls-body', body);
  document.getElementById('dk-ls-body')?.setAttribute('aria-label', S('plive.screenOf', { project: l.projectName }));
  // Keys for a session in a Ravenry pane (the hub sends keys only there).
  // Read only in the iPad's panel (the iPad pictures A: "Live screen", read only).
  const keys = String(l.sf).startsWith('ravenry:') && !l.none && !padA();
  // A shell opened from a session's files: a box that types a line into it, beside Keys.
  const shellBox = l.shell ? `<form class="dk-say ls-cmd" data-dk-form="shell"><textarea name="say" rows="1" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" placeholder="${esc(S('plive.shellBox'))}" aria-label="${esc(S('plive.shellBox'))}"></textarea><button type="submit" aria-label="${esc(S('desk.draftSend'))}">${DI.send}</button></form>` : '';
  if (!l.shell || !document.querySelector('#dk-ls-foot .ls-cmd') || !document.getElementById('dk-ls-foot').contains(document.activeElement)) setHtml('dk-ls-foot', `<button class="ls-now" data-ls="now" hidden>${LS_ICON.down}${esc(S('plive.backToNow'))}</button><div class="ls-bar">${keys ? `<button class="ls-kb" data-ls="keys" aria-haspopup="dialog">${LS_ICON.keys}${esc(S('plive.keys'))}</button>` : ''}${shellBox || `<span class="hint">${esc(S('plive.readOnly'))}</span>`}</div>`);
  renderDeskLiveSheet();
  if (was !== body && l.follow) { l.follow = false; requestAnimationFrame(() => { if (dk.live === l) { pane.foot(); deskLiveNow(); } }); }
  else deskLiveNow();
}
// Back to now: shown while the screen is scrolled up from its foot.
function deskLiveNow() {
  const b = document.querySelector('#dk-ls-foot [data-ls="now"]');
  if (!b || !dk.live) return;
  const up = !deskAtFoot();
  if (b.hidden === up) b.hidden = !up;
}
function deskLiveToNow() {
  const l = dk.live;
  if (!l) return;
  if (l.pending != null) { l.text = l.pending; l.links = l.pendingLinks || l.links; l.pending = null; }
  l.follow = true;
  ui.html['dk-ls-body'] = null;
  renderDeskLive();
}
function deskLiveScrolled() {
  const l = dk.live;
  if (!l || ui.view !== 'desk') return;
  // Back at the foot by hand: the read that waited is drawn.
  if (l.pending != null && deskAtFoot()) { deskLiveToNow(); return; }
  deskLiveNow();
}
window.addEventListener('scroll', deskLiveScrolled, { passive: true });
// The iPad sideways: the screen scrolls in the panel.
document.addEventListener('scroll', (e) => { if (e.target && e.target.id === 'dk-ls-body') deskLiveScrolled(); }, { passive: true, capture: true });
function renderDeskLiveSheet() {
  const l = dk.live;
  if (!l || !l.keys) { setHtml('dk-ls-sheet', ''); return; }
  const btns = LIVE_KEYS.map(([k, label, aria]) => `<button class="ls-k${k === 'ctrl-c' ? ' red' : ''}" data-ls-key="${k}" data-ls-label="${escRaw(label)}" aria-label="${esc(aria)}">${esc(label)}</button>`).join('');
  setHtml('dk-ls-sheet', `<div class="scrim" data-ls="keys-close"></div><div class="bsheet ls-sheet" role="dialog" aria-modal="true" aria-label="${esc(S('plive.keysTitle'))}"><div class="grab"></div><div class="ls-sh-h">${esc(S('plive.keysTitle'))}</div><div class="ls-sh-n">${esc(S('plive.keysNote'))}</div><div class="ls-kgrid">${btns}</div><div class="ls-sent" aria-live="polite">${l.sent ? esc(S('plive.sentKey', { key: l.sent })) : ''}</div><button class="ls-close" data-ls="keys-close" data-close aria-label="${esc(S('plive.close'))}">${esc(S('plive.close'))}</button></div>`);
}
// One key to its session's tab, in the order tapped; the screen read again a moment after.
function deskLiveKey(k, label) {
  const l = dk.live;
  if (!l) return;
  l.q = l.q.then(async () => {
    try {
      await post('/api/keys', { projectId: l.pid, surfaceId: l.sf, keys: [k] });
      if (dk.live !== l) return;
      l.sent = label;
      renderDeskLiveSheet();
      setTimeout(() => { if (dk.live === l) loadDeskLive(); }, 300);
    } catch (e) { toaster().error(e.message); }
  });
}
document.addEventListener('click', (e) => {
  const t = e.target;
  if (!t.closest || !t.closest('#dk-ls') || !dk.live) return;
  const k = t.closest('[data-ls-key]');
  if (k) { deskLiveKey(k.dataset.lsKey, k.dataset.lsLabel); return; }
  const a = t.closest('[data-ls]');
  if (!a) return;
  const l = dk.live;
  if (a.dataset.ls === 'now') { deskLiveToNow(); return; }
  if (a.dataset.ls === 'keys') { l.keys = true; l.sent = null; renderDeskLiveSheet(); const c = document.querySelector('#dk-ls-sheet .ls-k'); if (c) c.focus({ preventScroll: true }); return; }
  if (a.dataset.ls === 'keys-close') { l.keys = false; renderDeskLiveSheet(); const b = document.querySelector('#dk-ls-foot [data-ls="keys"]'); if (b) b.focus({ preventScroll: true }); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dk.live && dk.live.keys) { e.preventDefault(); dk.live.keys = false; renderDeskLiveSheet(); } });
// While a Live screen is open, the board reads it again every 1.5 s (each ask keeps its read at 200 lines).
function deskLiveTick() {
  const l = dk.live;
  if (!l || l.reading || ui.view !== 'desk' || document.hidden || Date.now() - l.polled < 1500) return;
  loadDeskLive();
}
setInterval(deskLiveTick, 500);

// A tap on a card's text (its head, its question, its summary or last reply) opens its chat, as Open its chat does.
// Never on a control inside the card, and never when the person was selecting words.
function deskTextTap(e) {
  const t = e.target;
  if (!t.closest || t.closest(CHAT_NOT)) return false;
  const card = t.closest('#dk [data-dk-chat]');
  if (!card || !t.closest(CHAT_TEXT) || !card.contains(t.closest(CHAT_TEXT))) return false;
  const sel = window.getSelection && window.getSelection();
  if (sel && !sel.isCollapsed && String(sel).trim() && card.contains(sel.anchorNode)) return false;
  openDeskChat(card.dataset.dkChat, { last: card.dataset.dkLast === '1' });
  return true;
}
// A finished plan's Ready to accept card: opened in place, or closed, by a tap anywhere outside its controls (2026-12-13:
// "tapping the card opens the chat", which had moved on to the next plan). Never when words were being selected.
function deskAccToggle(id) {
  if (!id) return;
  if (dk.accOpen.has(id)) dk.accOpen.delete(id); else dk.accOpen.add(id);
  render();
}
function deskAccTap(e) {
  const t = e.target;
  const card = t.closest && t.closest('#dk [data-dk-acc]');
  if (!card || t.closest(CHAT_NOT)) return false;
  const sel = window.getSelection && window.getSelection();
  if (sel && !sel.isCollapsed && String(sel).trim() && card.contains(sel.anchorNode)) return true;
  deskAccToggle(card.dataset.dkAcc);
  return true;
}
// A press on a card's box round its words (its edge, beside its line) gives its words the keyboard, with no blur in
// between (a blur draws the Desk again), and is never the card's tap (2026-12-13: a click in a plan gate's box opened
// its chat on the Mac).
const sayEdge = (e) => { const f = e.target.closest && e.target.closest('#dk form.dk-say'); return f && !e.target.closest('textarea, input, button') ? f : null; };
document.addEventListener('mousedown', (e) => {
  const f = sayEdge(e);
  if (!f) return;
  const ta = f.querySelector('textarea, input');
  if (!ta || ta.disabled) return;
  e.preventDefault();
  ta.focus();
}, true);
document.addEventListener('click', (e) => {
  if (sayEdge(e)) return;
  const j = e.target.closest('[data-dk-jump]');
  if (j) { deskJump(j.dataset.dkJump); return; }
  if (e.target.closest('#dk [data-dk-new]')) { deskGoUp(); return; }
  const a = e.target.closest('[data-dk]');
  if (a && !a.disabled) { deskAct(a); return; }
  if (!a && !deskAccTap(e)) deskTextTap(e);
});
// Background work's lines fitted to their room by whole names (desk-view.js fitBg), whenever one is drawn or the
// window changes; Enter or Space on one opens its list, as a press does.
let bgFitQueued = false;
const bgFitSoon = () => { if (bgFitQueued) return; bgFitQueued = true; requestAnimationFrame(() => { bgFitQueued = false; fitBg(document); }); };
new MutationObserver((list) => {
  if (list.some((m) => !(m.target.dataset && m.target.dataset.bgFit != null) && [...m.addedNodes].some((n) => n.nodeType === 1 && (n.matches('[data-bg-fit]') || n.querySelector('[data-bg-fit]'))))) bgFitSoon();
}).observe(document.body, { childList: true, subtree: true });
window.addEventListener('resize', () => { for (const el of document.querySelectorAll('[data-bg-fit]')) delete el.dataset.bgW; bgFitSoon(); });
document.addEventListener('keydown', (e) => {
  const b = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-dk="bg"]');
  if (b && e.target === b) { e.preventDefault(); e.stopPropagation(); deskAct(b); }
}, true);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.defaultPrevented) return;
  const h = e.target.closest && e.target.closest('#dk [data-dk-open]');
  if (h && e.target === h) { e.preventDefault(); const card = h.closest('[data-dk-chat]'); openDeskChat(h.dataset.dkOpen, { last: !!card && card.dataset.dkLast === '1' }); }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest && e.target.closest('[data-dk-form]');
  if (!f) return;
  e.preventDefault();
  deskSay(f);
});
document.addEventListener('input', (e) => {
  const f = e.target.closest && e.target.closest('[data-dk-form]');
  if (!f) return;
  const ta = e.target.tagName === 'TEXTAREA' ? e.target : null;
  // Enter sends (the keydown below; a keyboard that skips it inserts a line break, taken back here and sent). A box
  // whose words keep their lines (keepsLines: 2026-12-06, a long answer pasted lost its line breaks) keeps those pasted
  // and Shift+Enter's; in any other, words pasted on several lines become one line.
  const enter = e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph';
  if (ta && keepsLines(f) && enter) {
    // The line break the keyboard put in goes; the lines pasted before stay.
    const at = ta.selectionStart;
    const before = ta.value.slice(0, at).replace(/(\r\n|\r|\n)$/, '');
    ta.value = before + ta.value.slice(at);
    ta.setSelectionRange(before.length, before.length);
    dk.drafts[f.dataset.dkKey] = ta.value;
    deskSubmit(f);
    return;
  }
  if (ta && !keepsLines(f) && /[\r\n]/.test(ta.value)) {
    const at = ta.selectionStart;
    const before = ta.value.slice(0, at);
    ta.value = enter ? before.replace(/[\r\n]+$/, '') + ta.value.slice(at) : ta.value.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ');
    const caret = enter ? before.replace(/[\r\n]+$/, '').length : before.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ').length;
    ta.setSelectionRange(caret, caret);
    dk.drafts[f.dataset.dkKey] = ta.value;
    if (enter) { deskSubmit(f); return; }
  }
  dk.drafts[f.dataset.dkKey] = e.target.value;
  // The chat's box grows over the chat's end: the newest words stay in view over it.
  const chatFoot = f.dataset.dkForm === 'chat' && pane.atFoot();
  const was = ta ? ta.offsetHeight : 0;
  if (ta) { deskGrowOne(ta); f.classList.toggle('has', !!ta.value.trim()); }
  if (f.dataset.dkForm === 'chat') f.classList.toggle('has', !!(e.target.value.trim() || (dk.chat && (dk.chat.picks || []).length)));
  if (chatFoot && ta && ta.offsetHeight !== was) pane.foot();
});
// Enter in a card's box sends what it holds (enterkeyhint="send"), unless a word is still being composed.
function deskSubmit(f) { if (f.requestSubmit) f.requestSubmit(); else deskSay(f); }
// A box whose words keep their lines, pasted or typed with Shift+Enter on a keyboard (Enter alone sends): every box
// words are said in (an ask's or a pick's words, a session's chat, a reply, Say what's next, a reason, a note sent
// back), as on the Mac (2026-12-07: "in Talk: shift+enter doesnt jump line, it just sends the message"). Not a
// command edited before it is allowed nor a shell's line, where a line break would be a second command.
const KEEPS_LINES = new Set(['cp-text', 'chat', 'reply', 'back-send', 'gate-text', 'gate-reopen', 'perm-refuse']);
const keepsLines = (f) => !!f && KEEPS_LINES.has(f.dataset.dkForm);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.target.tagName !== 'TEXTAREA') return;
  const f = e.target.closest('#dk [data-dk-form], #dk-ch [data-dk-form], #dk-ch-foot [data-dk-form], #dk-ls-foot [data-dk-form]');
  if (!f) return;
  e.preventDefault();
  // Shift+Enter there: a new line, never a send.
  if (e.shiftKey && keepsLines(f)) {
    const ta = e.target;
    ta.setRangeText('\n', ta.selectionStart, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  deskSubmit(f);
});
window.addEventListener('resize', () => { if (ui.view === 'desk') deskGrow(); });
// A draw held for a field is made once the focus leaves the Desk (a moment later, so a tap that took it lands first).
document.addEventListener('focusout', () => {
  if (!dk.stale) return;
  setTimeout(() => { const box = $('#dk'); if (dk.stale && ui.view === 'desk' && !(box && box.contains(document.activeElement))) render(); }, 400);
});
// Talk's list held while an item's words were edited: drawn once the field lets go.
document.addEventListener('focusout', (e) => {
  if (!dk.talk || !e.target.closest || !e.target.closest('#dk-tk-out')) return;
  setTimeout(() => { if (dk.talk && ui.view === 'desk') render(); }, 400);
});

// ------------------------------------------------------------ one level up
// Android's Back (the phone app calls window.ravenryBack: apps/phone/src/board.ts)
// and every top-left back arrow go one level up. First the layers on top,
// any of them, a future one too: each closes with its own close control
// (a dialog or a menu with none fails phone-e2e's walk). Then the screens
// under the bottom bar's destinations, back to them; then the destinations
// back to Projects. At home there is nothing to go back to (false).
const CLOSE_CONTROL = '[data-close], [data-lv-close], [data-gl-close], [data-idle-close].bs-done, .bs-done, [data-pl="cancel"], [data-pl="close"], [data-act="pn-menu-close"], [aria-label="Close"], [aria-label="Back"], .x-btn';
function openLayers() {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  return [...document.querySelectorAll('[role="dialog"], [role="menu"], #plan-phone:not(:empty)')].filter((e) => !e.hidden && vis(e));
}
function phoneBack() {
  const layers = openLayers();
  if (layers.length) {
    const top = layers[layers.length - 1];
    const c = top.querySelector(CLOSE_CONTROL) || (top.parentElement && top.parentElement.querySelector(CLOSE_CONTROL));
    if (c) { c.click(); return true; }
    // A layer with no close control (a bug: tools/phone-back-test.mjs fails on it): hidden, never the app left behind it.
    window.ravenryBackStuck = (window.ravenryBackStuck || 0) + 1;
    console.warn('Back: a layer with no close control', top.getAttribute('aria-label') || top.id || top.className);
    top.hidden = true;
    return true;
  }
  return viewBack();
}
window.ravenryBack = phoneBack;
function viewBack() {
  const v = ui.view;
  if (v === 'search') { setView(ui.pnBack && ui.pnBack !== 'search' ? ui.pnBack : 'desk'); }
  // Sideways on the iPad the sidebar holds them: back is the Desk.
  else if (v === 'rules' || v === 'ship' || v === 'pages') setView(padA() ? 'desk' : 'more');
  else if (v.startsWith('page/') || v === 'objectives') setView('pages');
  else if (v === 'sessions') setView(ui.pnBack && ui.pnBack !== 'sessions' ? ui.pnBack : 'desk');
  else if (v === 'plan') { const pid = ui.planFor; setView('projects'); if (pid) select(pid); }
  else if (v === 'ideas' && ui.selIdea) { ui.selIdea = null; store.set('selIdea', null); render(); }
  else if (v === 'rules' && (ui.rlEdit || ui.rlOpen || ui.rlAdd)) { ui.rlEdit = null; ui.rlOpen = null; ui.rlAdd = false; render(); }
  else if (v === 'desk' && dk.proof) closeDeskProof();
  else if (v === 'desk' && dk.talk) closeDeskTalk();
  // Sideways on the iPad a session is the panel: back closes it.
  else if (v === 'desk' && padA() && (dk.live || dk.trace || dk.chat)) padClose();
  else if (v === 'desk' && dk.live) closeDeskLive();
  else if (v === 'desk' && dk.trace) closeDeskTrace();
  else if (v === 'desk' && dk.chat) closeDeskChat();
  else if (v === 'desk' && dk.one) closeDeskOne();
  else if (v === 'desk' && dk.project) closeDeskProject();
  // Every other view goes back to the Desk, the home (docs/NAVIGATION.md); at the Desk the app leaves.
  else if (v !== 'desk') setView('desk');
  else return false;
  renderPhoneNav();
  return true;
}
// A sheet closes on a swipe down from its handle or its head, as Android's sheets do.
let swipe = null;
document.addEventListener('touchstart', (e) => {
  const h = e.target.closest && e.target.closest('.bsheet .grab, .bsheet .bs-head, .cx-sheet .cx-grab, .cx-sheet .cx-head');
  if (!h) return;
  swipe = { el: h.closest('.bsheet, .cx-sheet'), y: e.touches[0].clientY, dy: 0 };
}, { passive: true });
document.addEventListener('touchmove', (e) => {
  if (!swipe) return;
  swipe.dy = Math.max(0, e.touches[0].clientY - swipe.y);
  swipe.el.style.transform = `translateY(${swipe.dy}px)`;
}, { passive: true });
document.addEventListener('touchend', () => {
  if (!swipe) return;
  const { el, dy } = swipe;
  swipe = null;
  if (dy > 80) { const c = el.querySelector('.bs-done, [data-close]'); if (c) c.click(); else el.style.transform = ''; }
  else el.style.transform = '';
});

// ------------------------------------------------------------ the connection chip
// docs/PHONE.md, The connection: in the phone's top bar, whether the phone
// reaches the Mac and how (Wi-Fi, Tailscale, offline, reconnecting),
// and on a tap the details. In the app the shell says (window.ravenryApp.conn,
// the ravenry:conn event: apps/phone/src/board.ts); in a phone's browser the
// board reads its own address and its live stream. On the Mac: none.
// "Wi-Fi", not "Home Wi-Fi": the phone may be on any Wi-Fi the Mac is on.
const CONN_WORD = { wifi: 'Wi-Fi', tailscale: 'Tailscale', 'tailscale-mac': 'Tailscale', local: 'This computer' };
function connNow() {
  if (window.ravenryApp && window.ravenryApp.conn) return window.ravenryApp.conn;
  if (ui.local !== false) return null;
  return { state: ui.browserConn || 'up', via: connVia(location.hostname), since: ui.connSince || null, rtt: ui.connRtt || null, mac: null, browser: true };
}
/** A tailnet name or address (MagicDNS .ts.net, 100.64.0.0/10, fd7a:115c:a1e0::/48) is Tailscale; any other the Wi-Fi the Mac is on. */
function connVia(host) {
  const h = String(host || '').replace(/^\[|\]$/g, '');
  return /\.ts\.net$/i.test(h) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) || /^fd7a:115c:a1e0:/i.test(h) ? 'tailscale' : 'wifi';
}
window.ravenryConnVia = connVia;
/** The app's word for this device, from the shared words it carries (apps/phone board.ts): "This phone", "This iPad". */
const thisDevice = () => (window.ravenryApp && window.ravenryApp.words && window.ravenryApp.words.thisDevice) || 'This phone';
function connChip(wide = false) {
  const c = connNow();
  if (!c) return '';
  const word = c.state === 'offline' ? 'Offline' : c.state === 'reconnecting' ? 'Reconnecting' : CONN_WORD[c.via] || 'Connected';
  const cls = c.state === 'offline' ? 'off' : c.state === 'reconnecting' ? 're' : c.via === 'wifi' || c.via === 'local' ? 'ok' : 'ts';
  return `<button class="cx-chip ${cls}" ${wide ? '' : 'id="cx-chip"'} data-act="cx-open" aria-label="${esc(`Connection: ${word}`)}"><span class="cx-dot"></span><span class="cx-w">${esc(word)}</span></button>`;
}
// The bar fits at any width: the word Ravenry gives way to the mark when the chip needs its room.
function fitBar() {
  const bar = $('#pbar');
  if (!bar) return;
  bar.classList.remove('tight');
  const t = bar.querySelector('.pn-ttl');
  if (bar.scrollWidth > bar.clientWidth + 1 || (t && t.scrollWidth > t.clientWidth + 1) || bar.getBoundingClientRect().right > document.documentElement.clientWidth + 1) bar.classList.add('tight');
}
window.addEventListener('resize', fitBar);
const fmtSince = (t) => { if (!t) return 'Not yet'; const d = new Date(t); const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return `${clock(d)} (${m < 1 ? 'just now' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'})`; };
function connSheet() {
  const c = connNow();
  if (!ui.cxOpen || !c) { setHtml('cx', ''); return; }
  const how = c.state === 'offline' ? (c.words || 'Not connected.') : c.state === 'reconnecting' ? 'Reconnecting...' : c.via === 'tailscale' ? "Tailscale, through Ravenry's own device on your tailnet" : c.via === 'tailscale-mac' ? "Tailscale, through the Mac's Tailscale app" : c.via === 'local' ? 'On this computer' : 'Wi-Fi, straight to the Mac';
  const app = !!(window.ravenryApp && window.ravenryApp.conn);
  const ts = app && !(c.via === 'wifi' && c.state === 'up') && c.via !== 'local';
  setHtml('cx', `<div class="scrim" data-cx-close></div><div class="bsheet cx-sheet" role="dialog" aria-modal="true" aria-label="Connection"><div class="grab"></div><div class="bs-head"><span class="bs-title">Connection</span><span style="flex: 1"></span><button class="bs-done" data-cx-close>Done</button></div>
<div class="cx-rows"><div class="cx-row"><span class="k">Mac</span><span class="v">${esc(c.mac || 'This Mac')}</span></div>
<div class="cx-row"><span class="k">How</span><span class="v">${esc(how)}</span></div>
<div class="cx-row"><span class="k">Since</span><span class="v">${esc(c.state === 'up' ? fmtSince(c.since) : 'Not connected now')}</span></div>
<div class="cx-row"><span class="k">Answers in</span><span class="v num">${c.state !== 'up' ? 'No answer now' : c.rtt != null ? esc(Math.round(c.rtt) + ' ms') : 'Measuring...'}</span></div></div>
<div class="cx-btns">${ts ? '<button class="btn" data-act="cx-tailscale">Open Tailscale</button>' : ''}<button class="btn pri" data-act="cx-reconnect">Reconnect</button></div></div>`);
}
window.addEventListener('ravenry:conn', () => { if (ui.snap) { renderPhoneNav(); connSheet(); } });
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('[data-act="cx-open"], [data-cx-close], [data-act="cx-reconnect"], [data-act="cx-tailscale"]');
  if (!a) return;
  if (a.dataset.act === 'cx-open') { ui.cxOpen = true; connSheet(); return; }
  if (a.hasAttribute('data-cx-close')) { ui.cxOpen = false; connSheet(); return; }
  if (a.dataset.act === 'cx-tailscale') { if (window.ravenryApp && window.ravenryApp.openTailscale) window.ravenryApp.openTailscale(); return; }
  if (a.dataset.act === 'cx-reconnect') {
    ui.cxOpen = false; connSheet();
    if (window.ravenryApp && window.ravenryApp.reconnect) window.ravenryApp.reconnect();
    else location.reload();
  }
});
// A phone's browser: its live stream says up or not (reconnecting while it
// retries, offline after 30 s of it); a round trip every 30 s.
let browserOff = null;
function browserConn(st) {
  if (st === 'up') { clearTimeout(browserOff); browserOff = null; if (ui.browserConn !== 'up') ui.connSince = Date.now(); void measureBrowser(); }
  else if (ui.browserConn === 'up' || !ui.browserConn) browserOff = setTimeout(() => { ui.browserConn = 'offline'; renderPhoneNav(); connSheet(); }, 30000);
  if (st === 'offline') { clearTimeout(browserOff); }
  ui.browserConn = st;
  renderPhoneNav(); connSheet();
}
// A phone's browser: a round trip every 30 s.
async function measureBrowser() {
  if (window.ravenryApp || ui.local !== false) return;
  const t = performance.now();
  try { await fetch('/api/whoami', { cache: 'no-store' }); ui.connRtt = performance.now() - t; } catch { /* the stream says */ }
}
setInterval(measureBrowser, 30000);
document.addEventListener('click', (e) => {
  const d = e.target.closest('[data-pnav]');
  if (d) {
    ui.pmenu = false;
    const k = d.dataset.pnav;
    // Talk: its own spot, the page it always was on the Desk.
    if (k === 'talk') { if (ui.view !== 'desk') setView('desk', { push: false }); dk.chat = null; dk.trace = null; dk.live = null; dk.proof = null; dk.one = null; if (!dk.talk) openDeskTalk(); renderPhoneNav(); return; }
    if (k === 'desk' && ui.view === 'desk') { if (dk.one) closeDeskOne(); else if (dk.talk) closeDeskTalk(); else if (dk.live) deskLiveToDesk(); else if (dk.trace) closeDeskTrace(); else if (dk.chat) closeDeskChat(); else if (dk.project) closeDeskProject(); else window.scrollTo(0, 0); }
    setView(k); renderPhoneNav(); return;
  }
  const pp = e.target.closest('[data-pn-project]');
  if (pp) { select(pp.dataset.pnProject); return; }
  const th = e.target.closest('[data-theme-pick]');
  if (th) { applyTheme(th.dataset.themePick); store.set('theme', th.dataset.themePick); renderPhoneMenu(); if (ui.view === 'more') renderMore(); return; }
  const a = e.target.closest('[data-act^="pn-"]');
  if (!a) return;
  const act = a.dataset.act;
  if (act === 'pn-search') { ui.pnBack = ui.view; ui.pnq = ''; setView('search'); renderPhoneNav(); }
  else if (act === 'pn-back') phoneBack();
  else if (act === 'pn-new') { ui.pnew = !ui.pnew; ui.pmenu = false; renderPhoneNav(); }
  else if (act === 'pn-new-session') { ui.pnew = false; renderPhoneNav(); openStart({}); }
  else if (act === 'pn-new-project') { ui.pnew = false; renderPhoneNav(); openModal({ mode: 'new' }); }
  else if (act === 'pn-menu-close') { ui.pmenu = false; ui.pnew = false; renderPhoneNav(); }
  else if (act === 'pn-phone') { ui.pmenu = false; renderPhoneNav(); setTimeout(() => $('#phone').click(), 0); }
  else if (act === 'pn-alerts') { $('#alerts').click(); setTimeout(() => { renderPhoneMenu(); if (ui.view === 'more') renderMore(); }, 300); }
  else if (act === 'pn-app') { ui.pmenu = false; renderPhoneNav(); if (window.ravenryApp && window.ravenryApp.openSettings) window.ravenryApp.openSettings(); }
  else if (act === 'pn-settings') { ui.pmenu = false; renderPhoneNav(); setTimeout(() => { if (!hs.open) openHs(); }, 0); }
});
document.addEventListener('click', (e) => { if (e.target.closest('#pb-more')) { ui.pmenu = !ui.pmenu; ui.pnew = false; renderPhoneNav(); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && (ui.pmenu || ui.pnew)) { ui.pmenu = false; ui.pnew = false; renderPhoneNav(); } });

// ------------------------------------------------------------ views (phase D)

// Objectives and Plans are retired (docs/NAVIGATION.md step 6): an objective is its project's page's, a plan its
// piece of work; #/objectives, #/plans and #/plan/<project> land where they live now (retiredView).
const VIEWS = [['projects', 'Projects'], ['ideas', 'Ideas'], ['rules', 'Rules'], ['ship', 'Ship']];
// Pages the URL can name: the five tabs, and Sessions, which the top-bar
// memory readout opens (it has no tab of its own).
const PAGES = [['desk', 'Desk'], ...VIEWS, ['sessions', 'Sessions'], ['pages', 'Pages'], ['search', 'Search'], ['more', 'More']];
const IDEA_COLS = [['spark', 'Spark', 'var(--tx2)', 'var(--idle-t)'], ['mock', 'Mockup', 'var(--work)', 'var(--work-t)'], ['green', 'Greenlit', 'var(--ok)', 'rgba(48,209,88,.09)'], ['park', 'Parked', 'var(--idle)', 'var(--idle-t)']];
const STAGE_NAME = { spark: 'Spark', mock: 'Mockup', green: 'Greenlit', park: 'Parked' };
const CHIPS = {
  green: ['Give me 5 names', 'Mock up the first 30 seconds', 'Write the brief'],
  park: ['What would make it fun?', 'Smallest test that proves it', 'Kill or keep?'],
  // "Mock it up" is the Mockups card's button now, which draws pictures.
  other: ['Push this further', 'What is the hook?'],
};
const FOLDER_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1.75 4.25a1 1 0 0 1 1-1h3.4l1.5 1.6h5.6a1 1 0 0 1 1 1v6.9a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1z"></path></svg>';
// A path that may break after each slash.
const wbr = (s) => esc(s).replace(/\//g, '/<wbr>');
const X_ICON = '<svg width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 2l6 6M8 2L2 8"></path></svg>';

// The tabs come from the sidebar's pages (server/pages.mjs, docs/PAGES.md),
// in their order, with each one's label and number from its file: Projects
// first (the board itself), then Objectives, Ideas, Rules and Ship, which
// the board draws with its own views (a customized copy keeps them, with
// its own label), then pages you or an agent added, and a project's, drawn
// here as read-only lists (their buttons are in the app). Plans are on
// Projects. A board too old to send pages keeps the five fixed tabs.
const OWN_VIEWS = new Set(['objectives', 'ideas', 'rules', 'ship']);
function viewTabs() {
  const rows = ui.snap && Array.isArray(ui.snap.pages) && ui.snap.pages.length ? ui.snap.pages : null;
  if (!rows) {
    const n = (ui.snap && ui.snap.views) || {};
    return [{ k: 'desk', label: 'Desk', n: deskCalls() || null }, ...VIEWS.map(([k, label]) => ({ k, label, n: { ideas: n.ideas, rules: n.rules, ship: n.ship }[k] || null }))];
  }
  // The Desk first (docs/DIRECTION.md: a queue on every device), with its calls.
  const out = [{ k: 'desk', label: 'Desk', n: deskCalls() || null }, { k: 'projects', label: 'Projects', n: null }];
  for (const r of rows) {
    if ((r.id === 'plans' || r.id === 'objectives') && r.origin !== 'project') continue;
    const own = OWN_VIEWS.has(r.id) && r.origin !== 'project';
    out.push({ k: own ? r.id : `page/${r.key}`, label: r.label, n: r.number ? `${r.number}${r.countLabel ? ' ' + r.countLabel : ''}` : null, err: r.error, project: r.project });
  }
  return out;
}

function renderViews() {
  const cur = ui.view === 'plan' ? 'projects' : ui.view;
  setHtml('views', viewTabs().map((t) => `<button class="seg ${cur === t.k ? 'on' : ''}" data-view="${escRaw(t.k)}" ${cur === t.k ? 'aria-current="page"' : ''}>${esc(t.label)}${t.err ? '<span class="pg-err" title="This page file has a problem"></span>' : ''}${t.n ? `<span class="num" style="font-size: 11.5px; color: var(--tx3); margin-left: 6px">${esc(t.n)}</span>` : ''}</button>`).join(''));
}

// A page the board does not draw itself (an added one, a project's): its
// rows as a read-only list, every tab one after the other, filtered, sorted
// and grouped as the hub drew them (`drawn`, docs/PAGES.md).
const pv = { key: null, rev: null, page: null, drawn: [], error: null, busy: false };
async function loadPageView(key) {
  pv.busy = true;
  const one = async (tab) => {
    const r = await fetch('/api/pages/page?key=' + encodeURIComponent(key) + '&tab=' + tab);
    if (r.status === 401) signedOut();
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
    return j.page;
  };
  try {
    const first = await one(0);
    const n = first.model ? first.model.tabs.length : 1;
    const rest = await Promise.all(Array.from({ length: n - 1 }, (_, i) => one(i + 1)));
    pv.page = first; pv.drawn = [first, ...rest].map((x) => x.drawn); pv.error = null;
  } catch (e) { pv.page = null; pv.drawn = []; pv.error = e.message; }
  pv.busy = false;
  if (ui.view === 'page/' + key) render();
}

const pvTime = (v) => { const d = parseT(String(v)); return d && !Number.isNaN(d.getTime()) ? (within24(d) ? clock(d) : day(d)) : String(v || ''); };
const pvText = (v) => (Array.isArray(v) ? v.map(pvText).join(', ') : v && typeof v === 'object' ? '' : String(v ?? ''));
const pvField = (it, f) => f.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), it);

function renderPageView() {
  const key = ui.view.slice(5);
  const row = ((ui.snap && ui.snap.pages) || []).find((r) => r.key === key);
  if (pv.key !== key || (row && pv.rev !== row.rev && !pv.busy)) { pv.key = key; pv.rev = row ? row.rev : null; if (!pv.busy) loadPageView(key); }
  buildView('page/' + key, '<div class="view" style="max-width: 1000px"><h1 id="pv-t"></h1><div id="pv-b" style="display: flex; flex-direction: column; gap: 14px"></div></div>');
  setHtml('pv-t', esc(row ? row.label : 'Page'));
  const P = pv.page;
  if (!P) { setHtml('pv-b', `<p class="t2">${esc(pv.error || 'Reading the page...')}</p>`); return; }
  const m = P.model;
  const bar = P.problems.filter((x) => x.severity === 'error').slice(0, 1).map((x) => `<p class="err-line">${esc(x.text)}${P.stale ? ' Showing the last version that worked.' : ''}</p>`).join('');
  const note = `<p class="t3" style="font-size: 12px; margin: 0">${esc(P.path)}${P.project ? `, from ${esc(P.project.name)}` : ''}. Its buttons are in the Ravenry app.</p>`;
  if (!m) { setHtml('pv-b', bar + note); return; }
  const out = [];
  m.tabs.forEach((t, ti) => t.sections.forEach((sec, si) => {
    if (sec.kind !== 'core') return;
    const d = (pv.drawn[ti] && pv.drawn[ti].sections[si]) || { rows: [], groups: null };
    const items = d.rows.slice(0, 200);
    const spec = sec.item;
    const rowHtml = (it) => {
      const img = spec.image && pvField(it, spec.image) && it.$base ? `<img src="/api/pages/img?key=${encodeURIComponent(key)}&path=${encodeURIComponent(it.$base + pvField(it, spec.image))}" alt="" style="width: 76px; height: 46px; object-fit: cover; border-radius: 6px; flex: none">` : '';
      const badges = (spec.badges || []).map((b) => pvText(pvField(it, b))).filter(Boolean).map((b) => `<span class="as-tag">${esc(b)}</span>`).join(' ');
      const sub = spec.subtitle ? pvText(pvField(it, spec.subtitle)) : '';
      const time = spec.time && pvField(it, spec.time) ? `<span class="t3 num" style="font-size: 11.5px; margin-left: auto">${esc(pvTime(pvField(it, spec.time)))}</span>` : '';
      return `<div class="card-r" style="gap: 12px"><div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px"><span style="font-weight: 600">${esc(pvText(pvField(it, spec.title)))}</span>${sub ? `<span class="t2" style="font-size: 12.5px">${esc(sub)}</span>` : ''}<span style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap">${badges}${time}</span></div>${img}</div>`;
    };
    if (d.groups) {
      for (const grp of d.groups) {
        const v = grp.value === null ? 'None' : grp.value;
        const g = grp.rows.map((i) => d.rows[i]).filter(Boolean).slice(0, 200);
        out.push(`<div class="card" style="overflow: hidden"><h2 class="card-h" style="font-size: 13px">${esc(String(v).charAt(0).toUpperCase() + String(v).slice(1).replace(/_/g, ' '))}<span class="num t3" style="font-weight: 500">${grp.count}</span></h2>${g.map(rowHtml).join('')}</div>`);
      }
    } else {
      out.push(`<div class="card" style="overflow: hidden">${sec.title ? `<h2 class="card-h" style="font-size: 13px">${esc(sec.title)}</h2>` : ''}${items.length ? items.map(rowHtml).join('') : `<div class="card-r t2">${esc(sec.empty || 'Nothing here.')}</div>`}</div>`);
    }
  }));
  setHtml('pv-b', bar + note + out.join(''));
}

// The routes kept (docs/NAVIGATION.md step 6): a retired page's address, where it lands now.
function retiredView(v) {
  if (v.startsWith('plan/')) return `desk/project/${v.slice(5)}`;
  // #/projects/<project>: its page, as All N's row opens it.
  if (v.startsWith('projects/')) return `desk/project/${v.slice(9)}`;
  if (v === 'plans' || v === 'objectives' || v === 'plan') return 'desk';
  return v;
}
function setView(v, { push = true } = {}) {
  const asked = v;
  v = retiredView(v);
  // The iPad sideways: the sidebar lists the projects and the pages; All N, More and Search are the phone's.
  if (padA() && (v === 'projects' || v === 'more' || v === 'search')) v = 'desk';
  // #/plans and #/objectives: the Desk itself, whatever was over it (a project's page, Talk, a chat).
  if (asked !== v && v === 'desk') {
    if (dk.talk) { talkDictateStop(); dk.talk = null; }
    dk.chat = null; dk.trace = null; dk.live = null; dk.proof = null; dk.one = null; dk.project = null;
    history.replaceState(null, '', '#/desk');
    if (ui.view === 'desk') { render(); window.scrollTo(0, 0); return; }
  }
  // #/desk/live/<project>/<tab>: a session's Live screen, on the Desk (its bottom bar's place stays lit).
  if (v.startsWith('desk/live/')) {
    const key = v.slice('desk/live/'.length);
    if (dk.talk) { talkDictateStop(); dk.talk = null; }
    if (ui.view !== 'desk') { dk.chat = null; dk.trace = null; dk.live = null; dk.project = null; dk.scrollY = 0; setView('desk', { push: false }); }
    openDeskLive(key);
    return;
  }
  // #/desk/trace/<project>/<tab>: a session's Trace, on the Desk (its bottom bar's place stays lit).
  if (v.startsWith('desk/trace/')) {
    const key = v.slice('desk/trace/'.length);
    if (dk.talk) { talkDictateStop(); dk.talk = null; }
    // The browser's Back from a Live screen opened from this Trace: the Trace as it was.
    if (dk.live && dk.live.from && dk.live.from.trace && dk.live.from.trace.key === key && ui.view === 'desk') { closeDeskLive(); return; }
    if (ui.view !== 'desk') { dk.chat = null; dk.trace = null; dk.live = null; dk.project = null; dk.scrollY = 0; setView('desk', { push: false }); }
    openDeskTrace(key);
    return;
  }
  // #/desk/proof/<work>/<n>: a proof full screen, on the Desk.
  if (v.startsWith('desk/proof/')) {
    const [work, n] = v.slice('desk/proof/'.length).split('/');
    if (dk.talk) { talkDictateStop(); dk.talk = null; }
    if (ui.view !== 'desk') { dk.chat = null; dk.trace = null; dk.live = null; dk.proof = null; dk.project = null; dk.scrollY = 0; setView('desk', { push: false }); }
    openDeskProof(decodeURIComponent(work || ''), Number(n));
    return;
  }
  // #/desk/project/<id>: a project's page (docs/NAVIGATION.md), on the Desk (its bottom bar's place stays lit).
  if (v.startsWith('desk/project/')) {
    const id = decodeURIComponent(v.slice('desk/project/'.length));
    if (dk.talk) { talkDictateStop(); dk.talk = null; }
    if (ui.view !== 'desk') setView('desk', { push: false });
    openDeskProject(id);
    return;
  }
  // #/desk/talk: Talk (docs/PHONE.md "Talk on the phone"), on the Desk (its bottom bar's place stays lit).
  if (v === 'desk/talk') {
    if (ui.view !== 'desk') { dk.chat = null; dk.trace = null; dk.live = null; dk.proof = null; dk.one = null; dk.talk = null; dk.project = null; dk.scrollY = 0; setView('desk', { push: false }); }
    if (dk.talk) { history.replaceState(null, '', '#/desk/talk'); render(); return; }
    openDeskTalk();
    return;
  }
  // #/desk/<a call's key>: the Desk, landed on that card (a notification's link, apps/phone/src/board.ts).
  if (v.startsWith('desk/')) {
    dk.want = v.slice(5);
    if (dk.talk) { talkDictateStop(); dk.talk = null; }
    dk.chat = null;
    dk.trace = null;
    dk.live = null;
    dk.proof = null;
    // The call alone is the Desk's own: a project's page shown would draw over it.
    dk.project = null;
    // A field left typed in would hold the Desk's draws: the call opens now.
    const f = document.activeElement;
    if (f && f.closest && f.closest('#dk') && f.blur) f.blur();
    if (ui.view === 'desk') { history.replaceState(null, '', '#/desk'); render(); return; }
    v = 'desk';
    push = true;
  }
  // Leaving the Desk leaves every page over it, a project's page too: the Desk's tab lands on the Desk, as its address says.
  if (v !== 'desk') { dk.chat = null; dk.trace = null; dk.live = null; dk.proof = null; dk.one = null; dk.project = null; dk.sheet = null; if (dk.talk) { talkDictateStop(); dk.talk = null; } }
  if (ui.view === v && v === 'desk' && dk.proof) { closeDeskProof(); return; }
  // The Desk's tab (the wide board's too) while a call is shown alone: the Desk at its top.
  if (ui.view === v && v === 'desk' && dk.one && !dk.chat && !dk.trace && !dk.live && !dk.talk) { closeDeskOne(); return; }
  // #/desk while Talk is open (the browser's Back, a link): the Desk itself.
  if (ui.view === v && v === 'desk' && dk.talk) { closeDeskTalk(); return; }
  // #/desk typed or linked over a project's page (nothing else over it): the Desk itself, as its address says.
  if (ui.view === v && v === 'desk' && dk.project && !dk.chat && !dk.live && !dk.trace && !dk.proof && !dk.one) { closeDeskProject(); return; }
  if (!PAGES.some(([k]) => k === v) && !v.startsWith('page/')) v = padA() ? 'desk' : 'projects';
  // #/desk while a Trace is open (the browser's Back, a link): the Desk itself.
  if (ui.view === v && v === 'desk' && dk.live) { deskLiveToDesk(); return; }
  if (ui.view === v && v === 'desk' && dk.trace) { closeDeskTrace(); return; }
  // The Desk's tab while Activity is in its place: the Desk again.
  if (ui.view === v && v === 'desk' && dk.activity) { dk.activity = false; render(); return; }
  if (ui.view === v) return;
  dk.activity = false;
  ui.view = v;
  ui.built = null;
  ui.idleOpen = false;
  store.set('view', v);
  // Projects on the phone is All N, its own address; a bare #<project> there would open that project's page on a reload.
  if (push) history.replaceState(null, '', v === 'projects' ? (deskNav() ? '#/projects' : ui.sel ? '#' + encodeURIComponent(ui.sel) : '#') : '#/' + v);
  $('#mc').classList.toggle('not-projects', v !== 'projects');
  if (v === 'rules') { ui.rlEdit = null; ui.rlOpen = null; ui.rlAdd = false; ui.rlBack = {}; ui.rlLit = null; loadRules(); }
  if (v === 'ship') loadShip();
  if (v === 'ideas') { ui.selIdea = null; ui.idPick = null; loadIdeasPage(); if (!ui.ideas) loadIdeas(); }
  render();
  window.scrollTo(0, 0);
}

function buildView(key, html) {
  if (ui.built === key) return false;
  ui.built = key;
  ui.html = Object.fromEntries(Object.entries(ui.html).filter(([k]) => KEEP_HTML.includes(k)));
  $('#sheet').innerHTML = html;
  return true;
}

// ------------------------------------------------------------ Objectives

function objRow(o) {
  if (o.tasks.length) {
    const n = o.tasks.length;
    const done = o.tasks.filter((x) => x.state === 'done').length;
    const nxt = o.tasks.find((x) => x.state !== 'done');
    const next = !nxt ? 'Done' : nxt.state === 'you' ? 'Next: you' : nxt.state === 'wait' ? 'Next: someone else' : 'Next: ' + nxt.text.charAt(0).toLowerCase() + nxt.text.slice(1);
    const cells = o.tasks.map((x) => { const c = taskDot(x.state); return `<span class="dot" title="${esc(x.text)}" style="${c.dotStyle}; width: 13px; height: 13px"></span>`; }).join('');
    return `<div class="card-r" style="flex-wrap: wrap; gap: 8px 14px">
<span class="obj-title" style="flex: 0 0 240px; min-width: 0">${o.plan ? '<span class="pl-label sm">Plan</span>' : ''}${esc(o.title)}</span>
<div style="display: flex; gap: 4px; flex: 1 1 180px; flex-wrap: wrap" role="img" aria-label="${esc(`${done} of ${n} done`)}">${cells}</div>
<span class="num" style="flex: 0 0 auto; min-width: 56px; white-space: nowrap; text-align: right; font-weight: 600">${done} of ${n}</span>
<span class="t2 obj-next" style="flex: 0 0 170px; font-size: 12px; min-width: 0; overflow-wrap: anywhere">${esc(next)}</span></div>`;
  }
  if (o.progress) {
    const pct = o.progress.total ? Math.round(o.progress.done / o.progress.total * 100) : 0;
    return `<div class="card-r" style="flex-wrap: wrap; gap: 8px 14px">
<span class="obj-title" style="flex: 0 0 240px; min-width: 0">${esc(o.title)}</span>
<div class="bar" style="flex: 1 1 180px"><div class="f" style="width: ${pct}%; background: var(--tx)"></div></div>
<span class="num" style="flex: 0 0 auto; min-width: 56px; white-space: nowrap; text-align: right; font-weight: 600">${o.progress.done} of ${o.progress.total}</span>
<span class="t2 obj-next" style="flex: 0 0 170px; font-size: 12px; min-width: 0; overflow-wrap: anywhere">${o.updatedAt ? `${esc('updated ' + ago(o.updatedAt))}${o.source ? `<span class="obj-src">${esc(o.source)}</span>` : ''}` : esc(o.source || '')}</span></div>`;
  }
  return `<div class="card-r" style="flex-wrap: wrap; gap: 8px 14px">
<span class="obj-title" style="flex: 0 0 240px; min-width: 0">${esc(o.title)}</span>
<span class="t2" style="flex: 1 1 180px; font-size: 12px">Not broken into tasks yet</span></div>`;
}

function renderObjectives() {
  buildView('objectives', `<div class="view" style="max-width: 1100px">
<h1>Objectives</h1>
<div class="t2" style="display: flex; flex-wrap: wrap; gap: 16px; font-size: 12px">
<span style="display: flex; align-items: center; gap: 6px"><span class="dot" style="background: var(--ok); width: 12px; height: 12px"></span>Done</span>
<span style="display: flex; align-items: center; gap: 6px"><span class="dot" style="background: var(--work); width: 12px; height: 12px"></span>In progress</span>
<span style="display: flex; align-items: center; gap: 6px"><span class="dot" style="border: 2px solid var(--you); width: 12px; height: 12px"></span>Waiting on you</span>
<span style="display: flex; align-items: center; gap: 6px"><span class="dot" style="border: 2px dashed var(--wait); width: 12px; height: 12px"></span>Waiting on others</span>
<span style="display: flex; align-items: center; gap: 6px"><span class="dot" style="border: 1.5px solid var(--idle); width: 12px; height: 12px"></span>To do</span>
<span style="display: flex; align-items: center; gap: 6px"><svg width="13" height="13" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2.2L15.8 9 9 15.8 2.2 9z" fill="none" style="stroke: var(--you)" stroke-width="2"/></svg>Gate: asks you</span>
<span style="display: flex; align-items: center; gap: 6px"><svg width="13" height="13" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 15V10M9 10L5 4.5M9 10l4-5.5" fill="none" style="stroke: var(--tx2)" stroke-width="2" stroke-linecap="round"/></svg>Branch</span>
</div>
<div id="o-rows" style="display: flex; flex-direction: column; gap: 16px"></div></div>`);
  const ps = ui.snap.projects.filter((p) => !p.unowned).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.name.localeCompare(b.name));
  const nameOf = (p, w = 600) => `<button class="linkish" data-goto="${escRaw(p.id)}" style="font-weight: ${w}">${esc(p.name)}</button>`;
  const without = ps.filter((p) => !p.brief && !(p.plans || []).length);
  // Projects without a brief: one quiet line each, in one card at the end.
  const quiet = without.length ? `<div class="card" style="overflow: hidden"><h2 class="card-h t2" style="font-size: 13px; font-weight: 600">No brief yet<span class="num t3" style="font-weight: 500">${without.length}</span></h2>${without.map((p) => `<div class="card-r" style="padding: 6px 16px">${stateIcon(ST[p.state])}<span style="flex: 1; min-width: 0">${nameOf(p, 500)}</span><button class="btn sm" data-act="write-brief" data-pid="${escRaw(p.id)}" ${p.folder ? '' : 'disabled title="No folder on disk"'}>Write the brief</button></div>`).join('')}</div>` : '';
  const h = ps.filter((p) => p.brief || (p.plans || []).length).map((p) => {
    const t = ST[p.state];
    const name = nameOf(p);
    const list = objectivesOf(p);
    const rows = list.length ? list.map((o) => (p.plan && o.plan && o.title === p.plan.title ? planRow(p) : objRow(o))).join('') : `<div class="card-r t2" style="font-size: 12px">The brief has no plan yet</div>`;
    const goal = p.brief ? (p.brief.goal || 'No goal in the brief yet') : 'No brief yet';
    const write = p.brief ? '' : `<button class="btn sm" data-act="write-brief" data-pid="${escRaw(p.id)}" ${p.folder ? '' : 'disabled title="No folder on disk"'}>Write the brief</button>`;
    return `<div class="card" style="overflow: hidden"><div class="card-h" style="align-items: center">${stateIcon(t)}${name}${draftTag(p)}<span class="t2" style="font-weight: 400; font-size: 13px; flex: 1; min-width: 0">${esc(goal)}</span>${write}</div>${rows}</div>`;
  }).join('');
  setHtml('o-rows', (h + quiet) || '<p class="t2">No projects yet.</p>');
}

// ------------------------------------------------------------ Rules
// docs/design/Repeats.dc.html: a switch between Your rules (the global
// CLAUDE.md, read-only) and Suggested (repeats, then the memory suggestions
// behind "N more from project memory").

async function getJson(url) {
  const r = await fetch(url);
  if (r.status === 401) signedOut();
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
}

// Rules with the decisions (docs/NAVIGATION.md step 5, the navigation picture A's A-rules-phone.png): what agents
// must follow, your rules and the decisions you said, in one list. Tabs All, Rules, Decisions, Suggested, Replaced;
// the bar's Search and + (Add a rule, or a decision); a rule's Edit (that line alone, after a backup); a decision's
// Edit and Undo (taken back through the ledger at once, crossed out in its place with Bring it back); a suggestion's
// own buttons. The hub composes it (GET /api/rules/page, hub/server/deskpages.mjs).
const RLI = {
  doc: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="12" height="14" rx="2"/><path d="M7 7.5h6M7 10.5h6M7 13.5h4"/></svg>',
  again: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10a6 6 0 0 1 10.2-4.3L16 7.5M16 3.5v4h-4M16 10a6 6 0 0 1-10.2 4.3L4 12.5M4 16.5v-4h4"/></svg>',
  undo: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 5L3 9l4 4"/><path d="M3 9h9a5 5 0 0 1 0 10H9"/></svg>',
};
async function loadRules() {
  // Asked again while a read is on its way (a write just answered): read once more after it, so the page says what is now.
  if (ui.rlLoading) { ui.rlAgain = true; return; }
  ui.rlLoading = true;
  try { ui.rl = (await getJson('/api/rules/page')).page; ui.rlErr = null; } catch (e) { ui.rlErr = e.message; }
  ui.rlLoading = false;
  if (ui.rlAgain) { ui.rlAgain = false; loadRules(); }
  ui.rlAt = Date.now();
  // First look on a board that never ran the detector: the seed is loading.
  clearTimeout(loadRules._t);
  if (ui.rl && ui.rl.suggestions && ui.rl.suggestions.seeded === false) loadRules._t = setTimeout(() => { if (ui.view === 'rules') loadRules(); }, 1500);
  if (ui.view === 'rules') render();
}
function rulesRows() {
  const D = ui.rl || {};
  const all = (D.rows || []).slice();
  for (const [id, k] of Object.entries(ui.rlBack || {}).sort((a, b) => a[1].at - b[1].at)) if (!all.some((r) => r.id === id)) all.splice(Math.min(all.length, k.at), 0, { ...k.row, takenBack: true });
  const tab = ui.rlTab || 'all';
  const words = (ui.rlQ || '').toLowerCase().split(/\s+/).filter(Boolean);
  // All lists every row, the replaced ones last (the picture's All); its count is what holds and waits.
  return all.filter((r) => (tab === 'all' || r.tab === tab)
    && (!ui.rlProject || !r.projects.length || r.projects.includes(ui.rlProject))
    && words.every((w) => [r.text, r.scopeName, r.scope, ...(r.meta || [])].filter(Boolean).join(' ').toLowerCase().includes(w)));
}
function ruleRowHtml(r) {
  const id = escRaw(r.id);
  const back = !!r.takenBack;
  const busy = ui.rlBusy && ui.rlBusy.has(r.id) ? ' disabled' : '';
  const quoted = r.kind === 'decision' || r.kind === 'replaced';
  const mark = r.kind === 'rule' ? RLI.doc : r.kind === 'suggested' ? RLI.again : '<span class="rl-q">“</span>';
  const text = quoted ? `“${r.text}”` : r.text;
  const tag = `<span class="rl-tag ${escRaw(r.kind)}">${esc(S('rules.kind.' + r.kind))}</span>`;
  let acts = '';
  let more = '';
  if (ui.rlEdit === r.id) {
    more = `<div class="rl-edit"><textarea class="field" id="rl-edit" rows="3" aria-label="${escRaw(S(r.kind === 'rule' ? 'rules.addRulePh' : 'dec.quoteHint'))}">${esc(r.text)}</textarea>${r.kind === 'rule' ? `<p class="rl-note">${esc(S('rules.editNote', { path: r.path || '' }))}</p>` : ''}<div class="rl-fb"><button class="btn" data-rl="edit-cancel">${esc(S('rules.cancel'))}</button><button class="btn pri" data-rl="edit-save" data-rl-id="${id}"${busy}>${esc(S('rules.save'))}</button></div></div>`;
  } else if (ui.rlOpen === r.id && r.preview) {
    const v = r.preview;
    more = `<div class="rl-pv">${v.now ? `<span class="rl-pl">${esc(v.nowLabel || S('pg.ruleNow'))}</span><span class="rl-old">${esc(v.now)}</span>` : ''}<span class="rl-pl">${esc(v.nextLabel || S('pg.willSay'))}</span><span class="rl-new">${esc(v.next || r.rule)}</span><div class="rl-fb"><button class="btn" data-rl="sug-cancel">${esc(S('pg.cancel'))}</button><button class="btn pri" data-rl="sug" data-rl-id="${id}" data-rl-do="${escRaw(r.action || 'add')}"${busy}>${esc(S('pg.save'))}</button></div></div>`;
  } else if (back) {
    more = `<div class="rl-back"><span>${esc(S('rules.takenBack'))}</span><button class="btn" data-rl="bring" data-rl-id="${id}">${esc(S('rules.bringBack'))}</button></div>`;
  } else if (r.kind === 'rule') acts = `<button class="btn rl-ghost" data-rl="edit" data-rl-id="${id}">${esc(S('rules.edit'))}</button>`;
  else if (r.kind === 'decision') acts = `<button class="btn rl-ghost" data-rl="edit" data-rl-id="${id}">${esc(S('rules.edit'))}</button><button class="btn" data-rl="undo" data-rl-id="${id}"${busy}>${RLI.undo}${esc(S('rules.undo'))}</button>`;
  else if (r.kind === 'suggested' && r.from === 'repeat') acts = `<button class="btn pri" data-rl="sug-open" data-rl-id="${id}"${busy}>${esc(r.button || S('rules.addRule'))}</button><button class="btn rl-ghost" data-rl="sug" data-rl-id="${id}" data-rl-do="notnow"${busy}>${esc(S('pg.notNow'))}</button>`;
  else if (r.kind === 'suggested') acts = `<button class="btn pri" data-rl="mem" data-rl-id="${id}" data-rl-do="global"${busy}>${esc(S('pg.everyProject'))}</button><button class="btn" data-rl="mem" data-rl-id="${id}" data-rl-do="local"${busy}>${esc(r.localLabel || S('pg.thisProject'))}</button><button class="btn rl-ghost" data-rl="mem" data-rl-id="${id}" data-rl-do="dismiss"${busy}>${esc(S('pg.notARule'))}</button>`;
  const reps = (r.replaces || []).map((o) => `<span class="rl-meta">${esc(S('rules.replaces', { quote: o.quote }))}</span>`).join('');
  return `<div class="rl-row ${escRaw(r.kind)}${back ? ' gone' : ''}${ui.rlLit === r.id ? ' lit' : ''}" data-rl-row="${id}"><span class="rl-mk ${escRaw(r.kind)}">${mark}</span><div class="rl-main"><div class="rl-tx${r.kind === 'replaced' || back ? ' x' : ''}">${esc(text)}</div><div class="rl-tags">${tag}${r.scopeName ? `<span class="rl-scope">${esc(r.scopeName)}</span>` : ''}</div>${(r.meta || []).length ? `<span class="rl-meta">${esc(r.meta.join(' · '))}</span>` : ''}${reps}${acts ? `<div class="rl-acts">${acts}</div>` : ''}${more}</div></div>`;
}
function rulesAddHtml() {
  const ps = ((ui.snap && ui.snap.projects) || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const k = ui.rlAddKind || 'rule';
  return `<div class="rl-add"><div class="rl-kinds">${['rule', 'decision'].map((x) => `<button class="btn sm${k === x ? ' on' : ''}" data-rl="add-kind" data-rl-do="${x}" aria-pressed="${k === x}">${esc(S('rules.addKind.' + x))}</button>`).join('')}</div>
<textarea class="field" id="rl-add" rows="3" placeholder="${escRaw(S(k === 'rule' ? 'rules.addRulePh' : 'dec.quoteHint'))}" aria-label="${escRaw(S(k === 'rule' ? 'rules.addRulePh' : 'dec.quoteHint'))}"></textarea>
<label class="rl-for">${esc(S('rules.for'))}<select id="rl-add-proj"><option value="">${esc(S('rules.everyProject'))}</option>${ps.map((p) => `<option value="${escRaw(p.id)}">${esc(p.name)}</option>`).join('')}</select></label>
<p class="rl-note">${esc(S(k === 'rule' ? 'rules.addRuleNote' : 'dec.addHint'))}</p><div class="rl-fb"><button class="btn" data-rl="add-cancel">${esc(S('rules.cancel'))}</button><button class="btn pri" data-rl="add-save">${esc(S('rules.save'))}</button></div></div>`;
}
function renderRules() {
  if (buildView('rules', `<div class="view rl-view"><p class="rl-sub">${esc(S('rules.subPhone'))}</p><div id="rl-q"></div><div id="rl-addbox"></div><nav class="rl-tabs" id="rl-tabs" aria-label="Rules"></nav><div id="rl-body"></div></div>`)) { ui.rlQShown = null; ui.rlAddShown = null; }
  if (!ui.rl || Date.now() - (ui.rlAt || 0) > 5000) loadRules();
  if (ui.rlQShown !== (ui.rlQ != null)) { ui.rlQShown = ui.rlQ != null; setHtml('rl-q', ui.rlQ != null ? `<input class="field rl-search" id="rl-search" type="search" placeholder="${escRaw(S('rules.searchPh'))}" aria-label="${escRaw(S('rules.searchPh'))}" value="${escRaw(ui.rlQ)}" autocomplete="off">` : ''); if (ui.rlQ != null) setTimeout(() => { const q = $('#rl-search'); if (q && document.activeElement !== q) q.focus(); }, 30); }
  const addKey = ui.rlAdd ? `add:${ui.rlAddKind || 'rule'}` : '';
  if (ui.rlAddShown !== addKey) { ui.rlAddShown = addKey; delete ui.html['rl-addbox']; setHtml('rl-addbox', ui.rlAdd ? rulesAddHtml() : ''); if (ui.rlAdd) setTimeout(() => { const f = $('#rl-add'); if (f) f.focus(); }, 30); }
  const D = ui.rl;
  if (!D) { setHtml('rl-tabs', ''); setHtml('rl-body', `<p class="t2">${esc(ui.rlErr || S('rules.reading'))}</p>`); return; }
  const c = D.counts || {};
  const tab = ui.rlTab || 'all';
  setHtml('rl-tabs', [['all', c.all], ['rules', c.rules], ['decisions', c.decisions], ['suggested', c.suggested], ['replaced', c.replaced]].map(([k, n]) => `<button class="rl-tab${tab === k ? ' on' : ''}" data-rl="tab" data-rl-do="${k}" ${tab === k ? 'aria-current="page"' : ''}>${esc(S('rules.tab.' + k))}<span class="rl-n">${n || 0}</span></button>`).join('')
    + ((D.projects || []).length ? `<select class="rl-proj" id="rl-proj" aria-label="${escRaw(S('rules.allProjects'))}"><option value="">${esc(S('rules.allProjects'))}</option>${D.projects.map((p) => `<option value="${escRaw(p.id)}"${ui.rlProject === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : ''));
  const rows = rulesRows();
  const sg = D.suggestions || {};
  const note = tab === 'suggested' && sg.seeded === false ? `<p class="t2">${esc(S('rules.seeding'))}</p>` : tab === 'suggested' && sg.off ? `<p class="t2">${esc(S('rules.suggestionsOff'))}</p>` : '';
  // A box being written in keeps its words: the list waits until it lets go (a draw would empty it).
  const f = document.activeElement;
  if (f && f.id === 'rl-edit' && ui.rlEdit && !(ui.rlBusy && ui.rlBusy.has(ui.rlEdit)) && ui.html['rl-body']) return;
  setHtml('rl-body', `${note}${rows.length ? `<div class="rl-card">${rows.map(ruleRowHtml).join('')}</div>` : `<div class="rl-card rl-empty">${esc(ui.rlQ || ui.rlProject ? S('rules.nothingMatches') : S('rules.empty.' + tab))}</div>`}<p class="rl-foot">${esc(S('rules.foot'))}</p>`);
  if (ui.rlLit) setTimeout(() => { const e = document.querySelector(`[data-rl-row="${CSS.escape(ui.rlLit)}"]`); if (e) e.scrollIntoView({ block: 'center' }); }, 60);
}
async function rulesAct(a) {
  const k = a.dataset.rl, id = a.dataset.rlId, what = a.dataset.rlDo;
  const say = toaster();
  const row = () => ((ui.rl || {}).rows || []).find((r) => r.id === id) || ((ui.rlBack || {})[id] || {}).row;
  const busy = (on) => { ui.rlBusy = ui.rlBusy || new Set(); if (on) ui.rlBusy.add(id); else ui.rlBusy.delete(id); };
  const done = async () => { busy(false); await loadRules(); };
  if (k === 'tab') { ui.rlTab = what; ui.rlEdit = null; ui.rlOpen = null; render(); return; }
  if (k === 'search') { ui.rlQ = ui.rlQ == null ? '' : null; render(); return; }
  if (k === 'add') { ui.rlAdd = !ui.rlAdd; render(); return; }
  if (k === 'add-kind') { ui.rlAddKind = what; render(); return; }
  if (k === 'add-cancel') { ui.rlAdd = false; render(); return; }
  if (k === 'edit') { ui.rlEdit = id; ui.rlOpen = null; render(); setTimeout(() => { const e = $('#rl-edit'); if (e) e.focus(); }, 30); return; }
  if (k === 'edit-cancel') { ui.rlEdit = null; render(); return; }
  if (k === 'sug-open') { ui.rlOpen = id; ui.rlEdit = null; render(); return; }
  if (k === 'sug-cancel') { ui.rlOpen = null; render(); return; }
  if (k === 'add-save') {
    const words = (($('#rl-add') || {}).value || '').trim();
    const rule = (ui.rlAddKind || 'rule') === 'rule';
    if (!words) { say.nudge(S(rule ? 'rules.writeFirst' : 'dec.quoteNeeded')); return; }
    const project = ($('#rl-add-proj') || {}).value || undefined;
    try {
      const j = await post(rule ? '/api/rules/add' : '/api/decisions/add', rule ? { text: words, project } : { quote: words, project });
      ui.rlAdd = false;
      say(rule ? S(j.already ? 'rules.already' : 'rules.written', { target: j.target || '' }) : S('dec.added'));
    } catch (e) { say.error(e.message); }
    loadRules();
    return;
  }
  if (k === 'edit-save') {
    const r = row();
    const words = (($('#rl-edit') || {}).value || '').trim();
    if (!r) return;
    if (!words) { say.nudge(S(r.kind === 'rule' ? 'rules.writeFirst' : 'dec.quoteNeeded')); return; }
    busy(true); render();
    try {
      const j = await post(r.kind === 'rule' ? '/api/rules/edit' : '/api/decisions/edit', r.kind === 'rule' ? { id, text: words } : { id, quote: words });
      ui.rlEdit = null;
      say(r.kind === 'rule' ? S('rules.edited', { target: j.target || '' }) : S('dec.edited'));
    } catch (e) { say.error(e.message); }
    await done();
    return;
  }
  if (k === 'undo') {
    // Undo: taken back at once (the ledger's Undo inside an agent's minute, Remove after it); kept crossed out here.
    const r = row();
    if (!r) return;
    const live = r.undoUntil && Date.parse(r.undoUntil) > Date.now();
    const at = ((ui.rl || {}).rows || []).findIndex((x) => x.id === id);
    busy(true); render();
    try {
      await post(live ? '/api/decisions/undo' : '/api/decisions/remove', { id });
      ui.rlBack = ui.rlBack || {};
      ui.rlBack[id] = { row: r, at: Math.max(0, at) };
      say(S('rules.takenBackToast'));
    } catch (e) { say.error(e.message); }
    await done();
    return;
  }
  if (k === 'bring') {
    const r = row();
    if (!r) return;
    try {
      const reps = (r.replaces || []).map((o) => o.id);
      await post('/api/decisions/add', { quote: r.text, project: r.projects[0] || undefined, scope: r.scope || undefined, ...(reps.length ? { overrides: reps } : {}) });
      delete ui.rlBack[id];
      say(S('rules.broughtBack'));
    } catch (e) { say.error(e.message); }
    loadRules();
    return;
  }
  if (k === 'sug' || k === 'mem') {
    busy(true); render();
    try {
      const j = await post(k === 'sug' ? '/api/repeats/' + encodeURIComponent(id) : '/api/rules/' + encodeURIComponent(id), { action: what });
      ui.rlOpen = null;
      say(what === 'notnow' ? S('rules.hiddenUntil') : what === 'dismiss' ? S('pg.rememberedNot') : S(j.already ? 'rules.already' : 'rules.written', { target: (j.target || []).join(' and ') }));
    } catch (e) { say.error(e.message); }
    await done();
  }
}
document.addEventListener('click', (e) => {
  if (ui.view !== 'rules') return;
  const a = e.target.closest('[data-rl]');
  if (a && !a.disabled && a.tagName !== 'SELECT') { e.preventDefault(); rulesAct(a); }
});
document.addEventListener('change', (e) => { if (ui.view === 'rules' && e.target.id === 'rl-proj') { ui.rlProject = e.target.value; render(); } });
document.addEventListener('input', (e) => { if (e.target.id === 'rl-search') { ui.rlQ = e.target.value; render(); } });

// ------------------------------------------------------------ Ship

async function loadShip() {
  try {
    const r = await fetch('/api/ship');
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
    ui.ship = j;
  } catch (e) {
    ui.ship = { error: e.message };
  }
  if (ui.view === 'ship') render();
}

function check(ok, label, warn) {
  const style = ok ? 'background:var(--ok)' : warn ? 'border:2px solid var(--you)' : 'border:1.5px solid var(--idle)';
  return `<span style="display: flex; align-items: center; gap: 8px; color: ${ok || warn ? 'var(--tx)' : 'var(--tx2)'}"><span class="dot" style="${style}"><svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="${ok ? CHECK : ''}" stroke="#FFFFFF" stroke-width="2" fill="none"></path></svg></span><span style="min-width: 0; overflow-wrap: anywhere">${esc(label)}</span></span>`;
}

function renderShip() {
  buildView('ship', `<div class="view" style="max-width: 1000px">
<h1>Ship</h1>
<div id="s-tiles"></div>
<div id="s-repos" style="display: flex; flex-direction: column; gap: 12px"></div></div>`);
  const S = ui.ship;
  if (!S) { setHtml('s-repos', '<p class="t2">Reading git...</p>'); return; }
  if (S.error) { setHtml('s-repos', `<p class="err-line">${esc(S.error)}</p>`); return; }
  const T = S.totals;
  const tiles = [];
  tiles.push(`<div class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 4px"><span class="t2" style="font-size: 12.5px">Unpushed commits</span><span class="num" style="font-size: 24px; font-weight: 700">${T.unpushed}</span><span class="t3" style="font-size: 12px">${T.reposWithUpstream ? (T.reposAhead ? `In ${T.reposAhead} of ${T.reposWithUpstream} repos with an upstream` : `All ${T.reposWithUpstream} repos with an upstream match it`) : 'No repo has an upstream'}</span></div>`);
  tiles.push(`<div class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 4px"><span class="t2" style="font-size: 12.5px">Uncommitted work</span><span class="num" style="font-size: 24px; font-weight: 700">${T.reposChanged}</span><span class="t3" style="font-size: 12px">${T.reposChanged === 1 ? 'Repo' : 'Repos'} with tracked files changed, of ${T.repos}</span></div>`);
  if (T.waitingYou != null) tiles.push(`<div class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 4px"><span class="t2" style="font-size: 12.5px">Waiting for your call</span><span class="num" style="font-size: 24px; font-weight: 700">${T.waitingYou}</span><span class="t3" style="font-size: 12px">Prod deploys stay yours</span></div>`);
  setHtml('s-tiles', `<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px">${tiles.join('')}</div>`);
  setHtml('s-repos', S.repos.map((r) => {
    const pic = r.projects.map((p) => p.picture).find(Boolean);
    let status;
    if (r.ahead > 0) status = [`${r.ahead} commit${r.ahead > 1 ? 's' : ''} to push`, 'var(--you)'];
    else if (r.changed > 0) status = ['Uncommitted changes', 'var(--tx2)'];
    else if (!r.upstream) status = ['No upstream', 'var(--tx3)'];
    else status = ['Pushed and clean', 'var(--ok)'];
    const lc = r.lastCommit;
    const lcAt = lc ? parseT(lc.at) : null;
    const lines = [];
    if (r.upstream) lines.push(r.ahead > 0 ? check(false, `${r.ahead} commit${r.ahead > 1 ? 's' : ''} not pushed to ${r.upstream}`, true) : check(true, `Pushed: ${r.branch || 'HEAD'} matches ${r.upstream}${r.behind ? `, ${r.behind} behind it` : ''}`));
    else lines.push(check(false, `No upstream for ${r.branch || 'HEAD'}, so nothing to compare`));
    if (r.changed != null) lines.push(r.changed ? check(false, `${r.changed} tracked file${r.changed > 1 ? 's' : ''} changed, not committed`, true) : check(true, 'No uncommitted changes to tracked files'));
    const projectBlocks = r.projects.filter((p) => p.ship || p.shipCommand).map((p) => {
      let h = '';
      if (p.ship) h += `<div style="display: flex; flex-direction: column; gap: 7px"><span class="t2" style="font-size: 12px; font-weight: 600">${esc(p.name)}: Ship</span>${p.ship.map((x) => { const c = taskDot(x.state); return `<span style="display: flex; align-items: center; gap: 8px; color: ${c.tc}"><span class="dot" style="${c.dotStyle}"><svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="${c.check}" stroke="#FFFFFF" stroke-width="2" fill="none"></path></svg></span><span style="flex: 1; min-width: 0; font-weight: ${c.fw}">${esc(x.text)}</span>${c.tag ? `<span style="font-size: 11.5px; font-weight: 600; color: ${c.tagC}">${c.tag}</span>` : ''}</span>`; }).join('')}</div>`;
      if (p.shipCommand) h += `<div style="display: flex; flex-direction: column; gap: 6px"><span class="t2" style="font-size: 12px">${esc(p.name)}: your call. Run it yourself in ${esc(boardTerm())} when you decide.</span><div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap"><code class="cmd">! ${escRaw(p.shipCommand)}</code><button class="btn sm" data-copy="${escRaw('! ' + p.shipCommand)}">Copy</button></div></div>`;
      return h;
    }).join('');
    return `<div class="card" style="overflow: hidden; display: flex; flex-wrap: wrap">
${pic ? `<img src="${escRaw(pic.url)}" alt="${esc(pic.alt)}" style="flex: 0 0 300px; width: 300px; max-width: 100%; display: block; object-fit: cover">` : ''}
<div style="flex: 1 1 300px; min-width: 0; padding: 16px 18px; display: flex; flex-direction: column; gap: 10px">
<span style="font-size: 12.5px; font-weight: 600; color: ${status[1]}">${esc(status[0])}</span>
<span style="font-size: 18px; font-weight: 700">${r.projects.map((p) => `<button class="linkish" data-goto="${escRaw(p.id)}">${esc(p.name)}</button>`).join(', ')}</span>
<span class="t2" style="font-size: 12.5px; overflow-wrap: anywhere">${esc(r.topShort)}${r.branch ? ' on ' + esc(r.branch) : ''}${lc ? `. Last commit ${esc(lc.hash)} ${lcAt ? rel(lcAt) + (rel(lcAt) === 'now' ? '' : ' ago') : ''}: ${esc(lc.subject.length > 140 ? lc.subject.slice(0, 137) + '...' : lc.subject)}` : ''}</span>
<div style="display: flex; flex-direction: column; gap: 7px">${lines.join('')}</div>
${projectBlocks}
</div></div>`;
  }).join('') || '<p class="t2">No project lives in a git repo.</p>');
}

// ------------------------------------------------------------ Ideas

async function loadIdeas() {
  try {
    ui.ideas = await (await fetch('/api/ideas')).json();
  } catch (e) {
    ui.ideas = { ideas: [], error: e.message };
  }
  if (ui.view === 'ideas') render();
}

function ideaById(id) {
  if (!ui.ideas || !id) return null;
  return ui.ideas.ideas.find((x) => x.id === id) || ui.ideas.ideas.find((x) => x.name.toLowerCase() === String(id).toLowerCase()) || null;
}

// Ideas (docs/NAVIGATION.md step 4, the navigation picture A's A-ideas-phone.png): an idea, then Talk, then a piece of
// work. From Talk (what Talk found: new work and what is still open, each with its Talk reply), Your ideas (the Idea,
// Talk, Work strip; Talk it through, Make it work), Parked folded, Became work. The hub composes it
// (GET /api/ideas/page, hub/server/deskpages.mjs). A card opens the idea's own view (its thread, its mockup rounds and
// their pick, its stage, Kill, Promote to project), Back to Ideas at its head.
const IDI = {
  chat: '<svg class="ic" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 4.5h13v9h-7l-4 3v-3h-2z"/></svg>',
  doc: '<svg class="ic" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3" width="13" height="14" rx="2"/><path d="M6.5 7.5h7M6.5 10.5h7M6.5 13.5h4"/></svg>',
  bulb: '<svg class="ic" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M7.2 14.5h5.6M7.8 17h4.4"/><path d="M10 2.8a5 5 0 0 0-3 9c.6.5 1 1.1 1 1.9h4c0-.8.4-1.4 1-1.9a5 5 0 0 0-3-9z"/></svg>',
};
async function loadIdeasPage() {
  // Asked again while a read is on its way (a write just answered): read once more after it.
  if (ui.idLoading) { ui.idAgain = true; return; }
  ui.idLoading = true;
  try { ui.idPage = (await getJson('/api/ideas/page')).page; ui.idErr = null; } catch (e) { ui.idErr = e.message; }
  ui.idLoading = false;
  if (ui.idAgain) { ui.idAgain = false; loadIdeasPage(); }
  ui.idAt = Date.now();
  if (ui.view === 'ideas') render();
}
const hm2 = (iso) => { const d = iso ? parseT(iso) : null; return d && !Number.isNaN(d.getTime()) ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''; };
function idMatch(x) {
  const q = (ui.idQ || '').trim().toLowerCase();
  return !q || [x.name, x.title, x.text, x.pitch, x.projectName].filter(Boolean).join(' ').toLowerCase().includes(q);
}
function idStrip(step) {
  const chip = (k, ic) => `<span class="id-st${step === k ? ` on k-${k}` : ''}">${ic}${esc(S('ideas.step.' + k))}</span>`;
  return `<span class="id-strip" aria-label="${escRaw(S('ideas.step.' + step))}">${chip('idea', IDI.bulb)}<span class="id-ar">→</span>${chip('talk', IDI.chat)}<span class="id-ar">→</span>${chip('work', IDI.doc)}</span>`;
}
function idTalkCard(i) {
  const work = i.kind === 'work';
  const busy = ui.idBusy && ui.idBusy.has('item:' + i.id) ? ' disabled' : '';
  const make = `<button class="btn${work ? ' pri' : ''} id-b" data-id-act="make-item" data-id="${escRaw(i.id)}"${busy}>${IDI.doc}${esc(S('ideas.makeItWork'))}</button>`;
  const talk = `<button class="btn${work ? '' : ' pri'} id-b" data-id-act="talk-item" data-id="${escRaw(i.id)}"${busy}>${IDI.chat}${esc(S('ideas.talkItThrough'))}</button>`;
  // Park, a quiet word at the card's top right: the picture's two buttons stay whole on a phone.
  const park = `<button class="id-park" data-id-act="park" data-id="${escRaw(i.id)}"${busy}>${esc(S('ideas.park'))}</button>`;
  const f = i.from || {};
  return `<div class="id-card id-talk" data-id-item="${escRaw(i.id)}"><div class="id-top"><span class="id-tag ${work ? 'nw' : 'so'}">${esc(S(work ? 'ideas.newWork' : 'ideas.stillOpen'))}</span>${i.projectName ? `<span class="id-proj">${esc(i.projectName)}</span>` : ''}${park}</div>
<div class="id-ttl">${esc(i.title || i.text)}</div>
<button class="id-from" data-id-act="reply" data-id-reply="${escRaw(f.reply || '')}"><span class="id-fd"></span>${esc(S('ideas.fromReply', { model: f.model || S('talk.title'), time: hm2(f.at) }))}<span class="id-chev">›</span></button>
${ui.idPick === 'item:' + i.id ? idPickHtml('item:' + i.id) : ''}<div class="id-btns">${work ? make + talk : talk + make}</div></div>`;
}
function idPickHtml(key) {
  const ps = ((ui.snap && ui.snap.projects) || []).filter((p) => p.brief && !p.unowned).sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="id-pick"><label>${esc(S('ideas.whichProjectMenu'))}<select data-id-pick="${escRaw(key)}"><option value="">-</option>${ps.map((p) => `<option value="${escRaw(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><button class="btn sm" data-id-act="pick-cancel">${esc(S('ideas.cancel'))}</button></div>`;
}
function idIdeaCard(x) {
  const busy = ui.idBusy && ui.idBusy.has('idea:' + x.id) ? ' disabled' : '';
  const r = x.round;
  const round = r && r.variants && r.variants.length ? `<div class="id-round">${r.variants.map((v) => `<span class="id-rt${r.picked === v.key ? ' on' : ''}">${v.img ? `<img src="${escRaw(v.img)}" alt="${escRaw(S('ideas.roundPicture', { key: L(v.key), title: v.title || '' }))}" loading="lazy">` : ''}</span>`).join('')}<span class="id-rw">${esc(r.picked ? S('ideas.roundPicked', { n: r.n, key: L(r.picked) }) : S('ideas.round', { n: r.n }))}</span></div>` : '';
  const stage = x.stage === 'mock' || x.stage === 'green' ? `<span class="id-stage">${esc(S('ideas.stage.' + x.stage))}</span>` : '';
  return `<div class="id-card id-idea" data-id-open="${escRaw(x.id)}" role="button" tabindex="0" aria-label="${escRaw([x.projectName, x.name].filter(Boolean).join(', '))}"><div class="id-top"><span class="id-proj">${esc(x.projectName || S('ideas.noProject'))}</span>${x.age ? `<span class="id-age">· ${esc(x.age === 'now' ? S('desk.justNow') : x.age)}</span>` : ''}${stage}</div>
${idStrip(x.step)}<div class="id-ttl">${esc(x.name)}</div>${x.pitch ? `<div class="id-pitch">${esc(x.pitch)}</div>` : ''}${round}${x.pending ? `<div class="id-ans working">${esc(S('ideas.answering'))}</div>` : ''}
${ui.idPick === 'idea:' + x.id ? idPickHtml('idea:' + x.id) : ''}<div class="id-btns"><button class="btn id-b" data-id-act="talk-idea" data-id="${escRaw(x.id)}"${busy}>${IDI.chat}${esc(S('ideas.talkItThrough'))}</button><button class="btn id-b" data-id-act="make-idea" data-id="${escRaw(x.id)}"${busy}>${IDI.doc}${esc(S('ideas.makeItWork'))}</button></div></div>`;
}
function idFormHtml() {
  if (ui.idForm === 'seed') {
    const D = ui.idPage || {};
    const running = !!D.brainstorm;
    return `<div class="id-form"><input class="field" id="id-seed" placeholder="${escRaw(S('ideas.seedPh'))}" aria-label="${escRaw(S('ideas.seedPh'))}" enterkeyhint="go" autocomplete="off"><div class="id-fb"><button class="btn" data-id-act="form-cancel">${esc(S('ideas.cancel'))}</button><button class="btn pri" data-id-act="brainstorm"${running ? ' disabled' : ''}>${esc(S('ideas.getDirections'))}</button></div></div>`;
  }
  if (ui.idForm === 'new') {
    const ps = ((ui.snap && ui.snap.projects) || []).slice().sort((a, b) => a.name.localeCompare(b.name));
    return `<div class="id-form"><input class="field" id="id-name" placeholder="${escRaw(S('ideas.namePh'))}" aria-label="${escRaw(S('ideas.namePh'))}" autocomplete="off"><input class="field" id="id-pitch" placeholder="${escRaw(S('ideas.pitchPh'))}" aria-label="${escRaw(S('ideas.pitchPh'))}" autocomplete="off">
<label class="id-for">${esc(S('ideas.forProject'))}<select id="id-proj"><option value="">${esc(S('ideas.noProject'))}</option>${ps.map((p) => `<option value="${escRaw(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><div class="id-fb"><button class="btn" data-id-act="form-cancel">${esc(S('ideas.cancel'))}</button><button class="btn pri" data-id-act="add">${esc(S('ideas.add'))}</button></div></div>`;
  }
  return '';
}
function renderIdeas() {
  const sel = ui.selIdea && ideaById(ui.selIdea);
  if (sel) {
    // An idea opened: its own view (the thread, the mockups, its stage), Back to Ideas at the bar.
    if (buildView('idea-one', '<div class="view id-one"><aside id="i-panel" class="ideas-panel"></aside></div>')) ui.panelFor = null;
    renderIdeaPanel();
    return;
  }
  if (ui.selIdea && !ui.ideas) loadIdeas();
  if (buildView('ideas', `<div class="view id-view"><p class="id-sub">${esc(S('ideas.subPhone'))}</p>
<div id="id-q"></div><div id="id-form"></div><div id="id-body"></div></div>`)) { ui.idFormShown = null; ui.idQShown = null; }
  if (!ui.idPage || Date.now() - (ui.idAt || 0) > 4000) loadIdeasPage();
  // The search box and the forms are drawn when they open or close, never under the person's typing.
  if (ui.idQShown !== (ui.idQ != null)) { ui.idQShown = ui.idQ != null; setHtml('id-q', ui.idQ != null ? `<input class="field id-search" id="id-search" type="search" placeholder="${escRaw(S('ideas.search'))}" aria-label="${escRaw(S('ideas.search'))}" value="${escRaw(ui.idQ)}" autocomplete="off">` : ''); if (ui.idQ != null) setTimeout(() => { const q = $('#id-search'); if (q && document.activeElement !== q) q.focus(); }, 30); }
  if (ui.idFormShown !== (ui.idForm || '')) { ui.idFormShown = ui.idForm || ''; delete ui.html['id-form']; setHtml('id-form', idFormHtml()); const f = $('#id-seed') || $('#id-name'); if (f) setTimeout(() => f.focus(), 30); }
  const D = ui.idPage;
  if (!D) { setHtml('id-body', `<p class="t2">${esc(ui.idErr || S('ideas.reading'))}</p>`); return; }
  const from = (D.fromTalk || []).filter(idMatch), ideas = (D.ideas || []).filter(idMatch), parked = (D.parked || []).filter(idMatch), became = (D.became || []).filter(idMatch);
  const head = (t, n) => `<h2 class="id-h">${esc(t)}<span class="id-n">· ${n}</span></h2>`;
  const out = [];
  const brain = D.brainstorm ? `<div class="id-line working">${esc(S('ideas.thinking', { who: D.brainstorm.who === 'codex' ? 'Codex' : 'Claude', seed: D.brainstorm.seed || '' }))}</div>`
    : D.brainstormError ? `<div class="id-line"><span class="err-line">${esc(D.brainstormError)}</span><button class="btn sm" data-id-act="brain-clear">${esc(S('ideas.clear'))}</button></div>` : '';
  out.push(`<div class="id-tools">${ui.idForm === 'seed' ? '' : `<button class="linkish id-lk" data-id-act="seed">${esc(S('ideas.brainstorm'))}</button>`}</div>${brain}`);
  if (from.length) out.push(head(S('ideas.fromTalk'), from.length), `<div class="id-grid">${from.map(idTalkCard).join('')}</div>`);
  if (ideas.length || parked.length) {
    out.push(head(S('ideas.yourIdeas'), ideas.length), `<div class="id-grid">${ideas.map(idIdeaCard).join('')}</div>`);
    if (parked.length) {
      out.push(`<button class="id-fold" data-id-act="parked" aria-expanded="${ui.idParked ? 'true' : 'false'}">${esc(S('ideas.parked'))}<span class="id-n">${parked.length}</span><span class="id-chev">${ui.idParked ? '⌄' : '›'}</span></button>`);
      if (ui.idParked) out.push(`<div class="id-list">${parked.map((x) => `<div class="id-row" data-id-open="${escRaw(x.id)}" role="button" tabindex="0"><span class="id-rp">${esc(x.projectName || '')}</span><span class="id-rt2">${esc(x.name)}</span><button class="btn sm" data-id-act="unpark" data-id="${escRaw(x.id)}">${esc(S('ideas.unpark'))}</button></div>`).join('')}</div>`);
    }
  }
  if (became.length) out.push(head(S('ideas.became'), became.length), `<div class="id-list">${became.map((r) => `<button class="id-row id-bw" data-id-act="became" data-id-project="${escRaw(r.project)}" aria-label="${escRaw([r.projectName, r.title, r.words].join(', '))}"><span class="id-dot ${escRaw(r.tone)}"></span><span class="id-rp">${esc(r.projectName)}</span><span class="id-rt2">${esc(r.title)}</span><span class="id-w ${escRaw(r.tone)}">${esc(r.words)}</span></button>`).join('')}</div>`);
  if (!from.length && !ideas.length && !parked.length && !became.length) out.push(`<div class="id-card id-empty">${esc(ui.idQ ? S('rules.nothingMatches') : S('ideas.empty'))}</div>`);
  setHtml('id-body', out.join(''));
}

async function idAct(a) {
  const act = a.dataset.idAct, id = a.dataset.id;
  const say = toaster();
  const busy = (k, on) => { ui.idBusy = ui.idBusy || new Set(); if (on) ui.idBusy.add(k); else ui.idBusy.delete(k); };
  const item = (x) => ((ui.idPage || {}).fromTalk || []).find((i) => i.id === x);
  const idea = (x) => ((ui.idPage || {}).ideas || []).find((i) => i.id === x);
  const itemPost = async (iid, action, project) => {
    busy('item:' + iid, true); render();
    try {
      const j = await post('/api/talk/item', { id: iid, action, ...(project ? { project } : {}) });
      say(action === 'park' ? S('ideas.parkedToast') : S('talk.startedToast', { project: (j.item && j.item.work && j.item.work.projectName) || '' }));
    } catch (e) { say.error(e.message); }
    busy('item:' + iid, false); ui.idPick = null; await loadIdeasPage();
  };
  const ideaWork = async (iid, project) => {
    busy('idea:' + iid, true); render();
    try {
      const r = await fetch(`/api/ideas/${encodeURIComponent(iid)}/work`, { method: 'POST', headers: { 'X-Ravenry': '1', 'X-Mission-Control': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(project ? { project } : {}) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 200) say(S('ideas.made', { name: (idea(iid) || {}).name || '', project: (j.work && j.work.projectName) || '' }));
      else if (r.status === 202) say.error(S('ideas.madeNotStarted', { project: (j.work && j.work.projectName) || '', error: j.error || '' }));
      else say.error(j.error || 'HTTP ' + r.status);
    } catch (e) { say.error(e.message); }
    busy('idea:' + iid, false); ui.idPick = null; await loadIdeasPage();
  };
  if (act === 'seed' || act === 'new') { ui.idForm = ui.idForm === act ? null : act; render(); return; }
  if (act === 'form-cancel') { ui.idForm = null; render(); return; }
  if (act === 'search') { ui.idQ = ui.idQ == null ? '' : null; render(); return; }
  if (act === 'parked') { ui.idParked = !ui.idParked; render(); return; }
  if (act === 'pick-cancel') { ui.idPick = null; render(); return; }
  if (act === 'reply') { setView('desk/talk'); const rid = a.dataset.idReply; if (rid) setTimeout(() => talkJump(rid), 60); return; }
  if (act === 'talk-item') { const it = item(id); if (it) talkWithWords(it.text); return; }
  if (act === 'park') { itemPost(id, 'park'); return; }
  if (act === 'make-item') {
    const it = item(id);
    if (!it) return;
    if (it.kind === 'work') itemPost(id, 'start');
    else if (it.project) itemPost(id, 'work', it.project);
    else { ui.idPick = 'item:' + id; render(); }
    return;
  }
  if (act === 'talk-idea') {
    busy('idea:' + id, true);
    try { const j = await post(`/api/ideas/${encodeURIComponent(id)}/talk`, {}); busy('idea:' + id, false); talkWithWords(j.words); loadIdeasPage(); } catch (e) { busy('idea:' + id, false); say.error(e.message); }
    return;
  }
  if (act === 'make-idea') {
    const x = idea(id);
    const p = x && x.project && project(x.project);
    if (p && p.brief) ideaWork(id, null); else { ui.idPick = 'idea:' + id; render(); }
    return;
  }
  if (act === 'pick') {
    const [k, iid] = [a.dataset.idPick.split(':')[0], a.dataset.idPick.slice(a.dataset.idPick.indexOf(':') + 1)];
    if (!a.value) return;
    if (k === 'item') itemPost(iid, 'work', a.value); else ideaWork(iid, a.value);
    return;
  }
  if (act === 'unpark') {
    try { await post(`/api/ideas/${encodeURIComponent(id)}/update`, { stage: 'spark' }); say(S('ideas.backFromParked', { name: ((ui.idPage.parked || []).find((x) => x.id === id) || {}).name || '' })); } catch (e) { say.error(e.message); }
    loadIdeasPage(); loadIdeas();
    return;
  }
  if (act === 'became') { location.hash = '#/desk/project/' + encodeURIComponent(a.dataset.idProject); return; }
  if (act === 'brain-clear') { post('/api/ideas/brainstorm/clear', {}).catch(() => {}).then(loadIdeasPage); return; }
  if (act === 'brainstorm') {
    const seed = ($('#id-seed') || {}).value || '';
    if (!seed.trim()) { say.nudge(S('ideas.seedFirst')); return; }
    try { await post('/api/ideas/brainstorm', { seed: seed.trim() }); ui.wantBrainstorm = true; ui.idForm = null; say(S('pg.thinking')); } catch (e) { say.error(e.message); }
    loadIdeasPage();
    return;
  }
  if (act === 'add') {
    const name = (($('#id-name') || {}).value || '').trim();
    if (!name) { say.nudge(S('ideas.nameFirst')); return; }
    try {
      await post('/api/ideas/add', { name, pitch: ($('#id-pitch') || {}).value || '', project: ($('#id-proj') || {}).value || undefined });
      ui.idForm = null; say(S('ideas.added', { name }));
    } catch (e) { say.error(e.message); }
    loadIdeasPage(); loadIdeas();
  }
}
// Talk, its box holding these words for the person to finish and send (Talk it through).
function talkWithWords(words) {
  dk.drafts.talk = words;
  setView('desk/talk');
  setTimeout(() => {
    const s = dk.talk;
    if (s) { s.tab = 'talk'; s.hit = null; s.more = null; s.fresh = true; }
    render();
    const input = $('#tk-in');
    if (input) { input.value = words; deskGrowOne(input); input.focus(); input.setSelectionRange(words.length, words.length); }
  }, 60);
}
document.addEventListener('click', (e) => {
  if (ui.view !== 'ideas') return;
  const a = e.target.closest('[data-id-act]');
  if (a && !a.disabled && a.tagName !== 'SELECT') { e.preventDefault(); idAct(a); return; }
  const card = e.target.closest('[data-id-open]');
  if (card && !e.target.closest('button, select, input, a')) { ui.selIdea = card.dataset.idOpen; store.set('selIdea', ui.selIdea); if (!ui.ideas) loadIdeas(); render(); window.scrollTo(0, 0); }
});
document.addEventListener('change', (e) => { if (ui.view === 'ideas' && e.target.matches && e.target.matches('[data-id-pick]')) idAct({ dataset: { idAct: 'pick', idPick: e.target.dataset.idPick }, value: e.target.value }); });
document.addEventListener('input', (e) => { if (e.target.id === 'id-search') { ui.idQ = e.target.value; render(); } });
document.addEventListener('keydown', (e) => {
  if (ui.view !== 'ideas' || e.key !== 'Enter') return;
  if (e.target.id === 'id-seed') { e.preventDefault(); idAct({ dataset: { idAct: 'brainstorm' } }); }
  if (e.target.id === 'id-name' || e.target.id === 'id-pitch') { e.preventDefault(); idAct({ dataset: { idAct: 'add' } }); }
  const card = e.target.closest && e.target.closest('[data-id-open]');
  if (card && e.target === card) { ui.selIdea = card.dataset.idOpen; render(); }
});
// A picture pasted with an idea open goes on it (IDEA-005).
document.addEventListener('paste', (e) => {
  if (ui.view !== 'ideas' || !ui.selIdea) return;
  const imgs = imageFiles(e.clipboardData);
  if (!imgs.length || e.target.id === 'idea-msg') return;
  e.preventDefault();
  attachPicture(ui.selIdea, imgs[0]);
});

function secs(iso) {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

function renderIdeaPanel() {
  const panel = $('#i-panel');
  if (!panel) return;
  const it = ideaById(ui.selIdea);
  if (!it) { panel.hidden = true; ui.panelFor = null; return; }
  if (ui.selIdea !== it.id) { ui.selIdea = it.id; delete ui.html['i-lanes']; renderIdeas(); return; }
  panel.hidden = false;
  if (ui.panelFor !== it.id) {
    ui.panelFor = it.id;
    for (const k of ['i-pic', 'i-stages', 'i-thread', 'i-actions', 'i-refs', 'mk-head', 'mk-body', 'mk-foot']) delete ui.html[k];
    panel.innerHTML = `<div class="card" style="overflow: hidden" id="i-card">
<div id="i-pic"></div>
<div style="padding: 14px 16px; display: flex; flex-direction: column; gap: 12px">
<div style="display: flex; align-items: center; gap: 8px"><input class="name-in" id="i-name" aria-label="Idea name"><button class="x-btn" id="i-close" aria-label="Close idea">${X_ICON}</button></div>
<div id="i-stages" style="display: flex; gap: 4px; flex-wrap: wrap; background: var(--card2); border-radius: 8px; padding: 3px" role="group" aria-label="Stage"></div>
<label class="inp">Pitch<textarea id="i-pitch" style="min-height: 52px"></textarea></label>
<label class="inp">Where it stands<textarea id="i-status" style="min-height: 40px"></textarea></label>
</div></div>
<div class="card mk-card" id="mk-card">
<h2 class="card-h"><span style="flex: 1">Mockups</span><span id="mk-head"></span></h2>
<div id="mk-body"></div>
<div class="mk-pad mk-tail" id="mk-tail"><div class="mk-again"><input class="field" id="mk-note" aria-label="What to change in the next round" placeholder="What to change next" autocomplete="off"><button class="btn" data-mk="again" id="mk-again">Another round</button></div><span class="t3 mk-foot" id="mk-foot"></span></div>
</div>
<div class="card" style="overflow: hidden">
<h2 class="card-h" id="i-talk">Talk it through with ${printWho()}</h2>
<div style="padding: 0 12px 12px; display: flex; flex-direction: column; gap: 8px">
<div id="i-thread" style="display: flex; flex-direction: column; gap: 8px" aria-live="polite"></div>
<div id="i-chips" style="display: flex; flex-wrap: wrap; gap: 6px"></div>
<div id="i-compose" style="display: flex; flex-direction: column; gap: 6px; background: var(--input); border: 1px solid var(--sep); border-radius: 10px; padding: 8px 8px 8px 11px">
<div id="i-refs" style="display: flex; gap: 6px; flex-wrap: wrap"></div>
<div style="display: flex; gap: 8px; align-items: flex-end">
<textarea id="idea-msg" aria-label="Message about this idea" placeholder="Ask, push back, drop a reference image" style="all: unset; flex: 1; min-height: 36px; font-size: 13.5px; color: var(--tx); white-space: pre-wrap; word-break: break-word"></textarea>
<button class="btn sm pri" id="idea-send">Send</button></div></div>
</div></div>
<div id="i-actions" style="display: flex; gap: 8px; flex-wrap: wrap"></div>`;
    $('#i-name').value = it.name;
    $('#i-pitch').value = it.pitch;
    $('#i-status').value = it.status;
    $('#idea-msg').value = (ui.ideaDrafts[it.id] || '');
    $('#mk-note').value = (ui.mk[it.id] && ui.mk[it.id].draft) || '';
    wireIdeaPanel(it.id);
  } else {
    // Fresh values from the server, except in a field being edited.
    for (const [sel, k] of [['#i-name', 'name'], ['#i-pitch', 'pitch'], ['#i-status', 'status']]) {
      const el = $(sel);
      if (el && document.activeElement !== el && !el.dataset.dirty && el.value !== it[k]) el.value = it[k];
    }
  }
  // While the idea has mockups, the Mockups card's big picture is the picture.
  const hasRounds = !!(it.mockups && it.mockups.rounds.length);
  setHtml('i-pic', it.img && !hasRounds ? `<img class="pic" src="${escRaw(it.img)}" alt="${esc(it.alt)}">` : '');
  renderMockups(it);
  setHtml('i-stages', IDEA_COLS.map(([k, label]) => `<button class="btn sm" data-stage="${k}" aria-pressed="${it.stage === k}" style="flex: 1; background: ${it.stage === k ? 'var(--btn)' : 'transparent'}">${label}</button>`).join(''));
  const th = it.thread.map((m) => m.who === 'board' ? `<div class="mk-sys">${PICTURE_ICON}<span>${esc(m.text)}</span></div>` : `<div class="msg ${m.error ? 'err' : m.who}">${m.error ? '<b style="color: var(--bad)">Not answered. </b>' : ''}${m.who === 'claude' || m.who === 'codex' ? esc(m.text).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>') : esc(m.text)}${m.images.map((u) => `<img src="${escRaw(u)}" alt="Attached picture">`).join('')}</div>`);
  if (it.pending) th.push(`<div class="msg claude working" id="i-pending">${jobWho(it.pending)} is thinking, ${secs(it.pending.startedAt)}. It stops at 3 minutes.</div>`);
  const tk = $('#i-talk');
  if (tk && tk.textContent !== `Talk it through with ${printWho()}`) tk.textContent = `Talk it through with ${printWho()}`;
  setHtml('i-thread', th.join('') || '<span class="t3" style="font-size: 12px">Nothing said yet. Ask anything, or start from a suggestion.</span>');
  const chips = CHIPS[it.stage === 'green' ? 'green' : it.stage === 'park' ? 'park' : 'other'];
  setHtml('i-chips', chips.map((c) => `<button class="btn sm" data-chip="${escRaw(c)}" ${it.pending ? 'disabled' : ''}>${esc(c)}</button>`).join(''));
  const send = $('#idea-send');
  if (send) send.disabled = !!it.pending;
  const refs = ui.ideaRefs[it.id] || [];
  setHtml('i-refs', refs.map((r, k) => `<span style="position: relative"><img class="thumb" src="${escRaw(r.url)}" alt="Attached picture ${k + 1}"><button class="x-btn" data-unref="${k}" aria-label="Remove picture ${k + 1}" style="position: absolute; top: -6px; right: -6px; width: 20px; height: 20px">${X_ICON}</button></span>`).join(''));
  const rr = $('#i-refs');
  if (rr) rr.hidden = !refs.length;
  setHtml('i-actions', `${it.stage === 'green' ? '<button class="btn pri" id="i-promote">Promote to project</button>' : ''}<button class="btn" id="i-kill" style="color: var(--bad)">Kill</button>`);
}

function imageFiles(dt) {
  return Array.from((dt && dt.files) || []).filter((f) => /^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|avif)$/i.test(f.name));
}

async function attachPicture(id, file) {
  const say = toaster();
  try {
    await post(`/api/ideas/${encodeURIComponent(id)}/image`, file, { 'X-Filename': encodeURIComponent(file.name || 'image.png') });
    say('Picture attached');
  } catch (e) {
    say.error(e.message);
  }
}

async function attachRef(id, file) {
  const say = toaster();
  try {
    const r = await post(`/api/ideas/${encodeURIComponent(id)}/ref`, file, { 'X-Filename': encodeURIComponent(file.name || 'image.png') });
    (ui.ideaRefs[id] = ui.ideaRefs[id] || []).push({ file: r.file, url: r.url });
    renderIdeaPanel();
  } catch (e) {
    say.error(e.message);
  }
}

function wireIdeas() {
  const lanes = $('#i-lanes');
  lanes.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.idea');
    if (!card) return;
    ui.drag = card.dataset.idea;
    card.classList.add('dragging');
    try { e.dataTransfer.setData('text/plain', ui.drag); e.dataTransfer.effectAllowed = 'move'; } catch { /* old browser */ }
  });
  lanes.addEventListener('dragend', (e) => { const c = e.target.closest('.idea'); if (c) c.classList.remove('dragging'); ui.drag = null; lanes.querySelectorAll('.over').forEach((x) => x.classList.remove('over')); });
  lanes.addEventListener('dragover', (e) => {
    const files = e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    const target = files ? e.target.closest('.idea') : e.target.closest('.lane');
    if (!target) return;
    e.preventDefault();
    lanes.querySelectorAll('.over').forEach((x) => { if (x !== target) x.classList.remove('over'); });
    target.classList.add('over');
  });
  lanes.addEventListener('dragleave', (e) => { const t = e.target.closest('.over'); if (t && !t.contains(e.relatedTarget)) t.classList.remove('over'); });
  lanes.addEventListener('drop', async (e) => {
    lanes.querySelectorAll('.over').forEach((x) => x.classList.remove('over'));
    const imgs = imageFiles(e.dataTransfer);
    if (imgs.length) {
      const card = e.target.closest('.idea');
      if (!card) return;
      e.preventDefault();
      attachPicture(card.dataset.idea, imgs[0]);
      return;
    }
    const lane = e.target.closest('.lane');
    const id = ui.drag || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
    ui.drag = null;
    if (!lane || !id || !ideaById(id)) return;
    e.preventDefault();
    const to = lane.dataset.lane;
    if (ideaById(id).stage === to) return;
    moveIdea(id, to);
  });
  lanes.addEventListener('click', (e) => {
    const card = e.target.closest('.idea');
    if (!card) return;
    ui.selIdea = card.dataset.idea;
    store.set('selIdea', ui.selIdea);
    render();
    if (window.matchMedia('(max-width: 700px)').matches) $('#i-panel').scrollIntoView({ block: 'start' });
  });
  // Paste a picture while a card is focused, or anywhere with one open.
  document.addEventListener('paste', (e) => {
    if (ui.view !== 'ideas') return;
    const imgs = imageFiles(e.clipboardData);
    if (!imgs.length) return;
    if (e.target.id === 'idea-msg') return; // handled by the composer
    const card = document.activeElement && document.activeElement.closest && document.activeElement.closest('.idea');
    const id = card ? card.dataset.idea : ui.selIdea;
    if (!id) return;
    e.preventDefault();
    attachPicture(id, imgs[0]);
  });
  const seed = $('#seed');
  seed.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); brainstorm(); } });
  $('#brainstorm').addEventListener('click', brainstorm);
  $('#add-idea').addEventListener('click', addIdea);
  $('#i-brain').addEventListener('click', (e) => { if (e.target.id === 'brain-ok') post('/api/ideas/brainstorm/clear', {}).catch(() => {}); });
}

async function moveIdea(id, to) {
  const say = toaster();
  const it = ideaById(id);
  if (it) it.stage = to; // at once; the server's answer follows over SSE
  render();
  try {
    await post(`/api/ideas/${encodeURIComponent(id)}/update`, { stage: to });
    say(`Moved to ${STAGE_NAME[to]}`);
  } catch (e) {
    say.error(e.message);
    loadIdeas();
  }
}

// The seed box is cleared once the board took what was in it, but only if it
// still holds that: text typed while the answer was on its way stays (an
// Add idea answer that came back late wiped a new seed typed after it, or
// moved the focus to the new idea's pitch in the middle of it, and the next
// Get 3 directions then had nothing to send). A later action in the box
// also wins over an earlier one's selection.
let seedActs = 0;
function clearSeedIf(text) {
  const el = $('#seed');
  if (el && el.value.trim() === text) el.value = '';
}

async function brainstorm() {
  const say = toaster();
  const seed = $('#seed').value.trim();
  if (!seed) { say.nudge('Write a seed first, e.g. a cosy co-op game for the TV'); $('#seed').focus(); return; }
  seedActs++;
  try {
    await post('/api/ideas/brainstorm', { seed });
    clearSeedIf(seed);
    ui.wantBrainstorm = true;
  } catch (e) {
    say.error(e.message);
  }
}

async function addIdea() {
  const say = toaster();
  const text = $('#seed').value.trim();
  if (!text) { say.nudge('Type the idea in the box first'); $('#seed').focus(); return; }
  const act = ++seedActs;
  // Where the focus was when Add was pressed: the new idea's pitch takes it
  // only if it is still there (typing a new seed while the answer was on its
  // way went on in the pitch box instead).
  const from = document.activeElement;
  try {
    const r = await post('/api/ideas/add', { name: text });
    clearSeedIf(text);
    say('Added to Spark');
    if (act !== seedActs) { await loadIdeas(); return; } // something newer was asked from the box meanwhile
    ui.selIdea = r.id;
    await loadIdeas();
    const p = $('#i-pitch');
    const now = document.activeElement;
    if (p && act === seedActs && (now === from || !now || now === document.body)) p.focus();
  } catch (e) {
    say.error(e.message);
  }
}

function wireIdeaPanel(id) {
  const save = async (field, el) => {
    const say = toaster();
    const it = ideaById(id);
    if (!it || el.value.trim() === it[field]) { delete el.dataset.dirty; return; }
    try {
      await post(`/api/ideas/${encodeURIComponent(id)}/update`, { [field]: el.value });
      it[field] = el.value.trim();
      delete el.dataset.dirty;
    } catch (e) { say.error(e.message); }
  };
  for (const [sel, k] of [['#i-name', 'name'], ['#i-pitch', 'pitch'], ['#i-status', 'status']]) {
    const el = $(sel);
    el.addEventListener('input', () => { el.dataset.dirty = '1'; });
    el.addEventListener('change', () => save(k, el));
    el.addEventListener('blur', () => { if (el.dataset.dirty) save(k, el); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (k === 'name' || e.metaKey || e.ctrlKey)) { e.preventDefault(); el.blur(); } });
  }
  $('#i-close').addEventListener('click', () => { ui.selIdea = null; store.set('selIdea', null); render(); });
  $('#i-stages').addEventListener('click', (e) => { const b = e.target.closest('[data-stage]'); if (b && ideaById(id).stage !== b.dataset.stage) moveIdea(id, b.dataset.stage); });
  $('#i-chips').addEventListener('click', (e) => { const b = e.target.closest('[data-chip]'); if (b) sayIdea(id, b.dataset.chip); });
  const msg = $('#idea-msg');
  msg.addEventListener('input', () => { ui.ideaDrafts[id] = msg.value; });
  msg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sayIdea(id); } });
  msg.addEventListener('paste', (e) => { const imgs = imageFiles(e.clipboardData); if (imgs.length) { e.preventDefault(); imgs.forEach((f) => attachRef(id, f)); } });
  const box = $('#i-compose');
  box.addEventListener('dragover', (e) => { e.preventDefault(); box.style.borderColor = 'var(--work)'; });
  box.addEventListener('dragleave', () => { box.style.borderColor = ''; });
  box.addEventListener('drop', (e) => { e.preventDefault(); box.style.borderColor = ''; imageFiles(e.dataTransfer).forEach((f) => attachRef(id, f)); });
  $('#i-refs').addEventListener('click', (e) => { const b = e.target.closest('[data-unref]'); if (b) { ui.ideaRefs[id].splice(Number(b.dataset.unref), 1); renderIdeaPanel(); } });
  $('#idea-send').addEventListener('click', () => sayIdea(id));
  $('#mk-card').addEventListener('click', (e) => mockupAct(id, e));
  const note = $('#mk-note');
  note.addEventListener('input', () => { mkState(id).draft = note.value; });
  note.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#mk-again').click(); } });
  const card = $('#i-card');
  card.addEventListener('dragover', (e) => { if (Array.from(e.dataTransfer.types || []).includes('Files')) { e.preventDefault(); card.style.boxShadow = '0 0 0 2px var(--work)'; } });
  card.addEventListener('dragleave', () => { card.style.boxShadow = ''; });
  card.addEventListener('drop', (e) => { const imgs = imageFiles(e.dataTransfer); card.style.boxShadow = ''; if (imgs.length) { e.preventDefault(); attachPicture(id, imgs[0]); } });
  $('#i-actions').addEventListener('click', async (e) => {
    const say = toaster();
    if (e.target.id === 'i-promote') {
      const it = ideaById(id);
      openModal({ mode: 'new', ideaId: id, prefill: { name: it.name, goal: it.pitch, stage: 'Greenlit' } });
    }
    if (e.target.id === 'i-kill') {
      const it = ideaById(id);
      try {
        await post(`/api/ideas/${encodeURIComponent(id)}/kill`, {});
        ui.selIdea = null;
        say(`${it.name} killed. Kept in the archive.`);
      } catch (err) { say.error(err.message); }
    }
  });
}

// ---- Mockups (docs/design/IdeaMockups.dc.html, variant A): a card above
// the thread with one big picture, the round's 3 thumbnails, Pick, a note
// and Another round. The board card shows the cover, the latest round's
// thumbnails and one line.

const PICTURE_ICON = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="2"></rect><path d="M2 11l3.5-3.5 3 3 2-2L14 12"></path><circle cx="10.5" cy="6" r="1"></circle></svg>';
const STOP_ICON = '<svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><rect x="1.5" y="1.5" width="7" height="7" rx="1.5" fill="currentColor"></rect></svg>';
const CHECK_SVG = (c, sz = 9) => `<svg width="${sz}" height="${sz}" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5.2l2 2 4-4.4" stroke="${c}" stroke-width="2" fill="none"></path></svg>`;
const L = (k) => String(k).toUpperCase();

function mkCardLine(it) {
  const m = it.mockups;
  if (!m) return '';
  if (m.job) return `<span class="working" style="font-size: 11.5px; color: var(--work)" data-mk-since="${escRaw(m.job.startedAt)}" data-mk-text="${jobWho(m.job)} is drawing round ${m.job.round}, ">${jobWho(m.job)} is drawing round ${m.job.round}, ${secs(m.job.startedAt)}</span>`;
  if (m.error) return `<span style="font-size: 11.5px; color: var(--bad)">Round ${m.error.round} did not come back</span>`;
  const last = m.rounds[m.rounds.length - 1];
  if (!last) return '';
  const minis = last.variants.map((v) => `<img class="mk-mini${it.img === v.img ? ' on' : ''}" src="${escRaw(v.img)}" alt="" draggable="false">`).join('');
  return `<span class="mk-crow">${minis}<span class="t3">${last.picked ? `Round ${last.n}, ${L(last.picked)} picked` : `Round ${last.n} ready`}</span></span>`;
}

function mkState(id) {
  return (ui.mk[id] = ui.mk[id] || { round: null, view: null, draft: '', dismissed: null });
}

function renderMockups(it) {
  const m = it.mockups || { rounds: [], job: null, error: null };
  const st = mkState(it.id);
  const tail = $('#mk-tail');
  const errKey = m.error ? `${m.error.round}:${m.error.text}` : null;
  const busy = !!it.pending;
  if (m.job) {
    setHtml('mk-head', `<span class="t2 num mk-rl">Round ${m.job.round}</span>`);
    setHtml('mk-body', `<div class="mk-pad mk-col"><div class="mk-strip">${[0, 1, 2].map(() => '<div class="mk-tile working"></div>').join('')}</div>
<div class="mk-workrow"><span class="working" style="flex: 1; font-size: 12.5px; color: var(--work); line-height: 1.4" data-mk-since="${escRaw(m.job.startedAt)}" data-mk-text="${jobWho(m.job)} is drawing 3 variants, " data-mk-after=". It stops at 3 minutes.">${jobWho(m.job)} is drawing 3 variants, ${secs(m.job.startedAt)}. It stops at 3 minutes.</span><button class="btn sm" data-mk="stop">${STOP_ICON}<span style="margin-left: 6px">Stop</span></button></div>
${m.job.note ? `<span class="t3" style="font-size: 12px; line-height: 1.4">Your note: "${esc(m.job.note)}"</span>` : ''}</div>`);
    tail.hidden = true;
    return;
  }
  if (m.error && st.dismissed !== errKey) {
    setHtml('mk-head', `<span class="t2 num mk-rl">Round ${m.error.round}</span>`);
    setHtml('mk-body', `<div class="mk-pad mk-col"><div class="err-line">${esc(m.error.text)}</div>
<div style="display: flex; gap: 8px; flex-wrap: wrap"><button class="btn sm pri" data-mk="retry"${busy ? ' disabled' : ''}>Try again</button>${m.rounds.length ? `<button class="btn sm" data-mk="back">Back to round ${m.rounds[m.rounds.length - 1].n}</button>` : ''}</div></div>`);
    tail.hidden = true;
    return;
  }
  if (!m.rounds.length) {
    setHtml('mk-head', '');
    setHtml('mk-body', `<div class="mk-pad mk-col" style="align-items: flex-start"><span class="t2" style="font-size: 12.5px; line-height: 1.45">${printWho()} draws 3 quick pictures of this idea, side by side, in about a minute and a half. Pick one for the card.</span><button class="btn pri" data-mk="start"${busy ? ' disabled' : ''}>Mock it up</button></div>`);
    tail.hidden = true;
    return;
  }
  const r = m.rounds.find((x) => x.n === st.round) || m.rounds[m.rounds.length - 1];
  const coverIdx = r.variants.findIndex((v) => v.img === it.img);
  const pickedIdx = r.variants.findIndex((v) => v.key === r.picked);
  let view = st.view != null && st.view < r.variants.length && st.viewRound === r.n ? st.view : coverIdx >= 0 ? coverIdx : pickedIdx >= 0 ? pickedIdx : 0;
  const v = r.variants[view];
  const isCover = it.img === v.img;
  setHtml('mk-head', m.rounds.length > 1
    ? `<span class="mk-rounds" role="group" aria-label="Rounds">${m.rounds.map((x) => `<button class="seg ${x.n === r.n ? 'on' : ''}" data-mk-round="${x.n}" aria-pressed="${x.n === r.n}">Round ${x.n}</button>`).join('')}</span>`
    : `<span class="t2 num mk-rl">Round ${r.n}</span>`);
  setHtml('mk-body', `<div class="mk-stage"><img class="mk-big" src="${escRaw(v.img)}" alt="${esc(`${L(v.key)}. ${v.title}`)}">${isCover ? `<span class="mk-badge">${CHECK_SVG('#FFFFFF')}<span>Cover</span></span>` : ''}</div>
<div class="mk-pad mk-col mk-gap12">
<div style="display: flex; gap: 10px; align-items: flex-start"><div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px"><span style="font-weight: 600; font-size: 13.5px">${L(v.key)}. ${esc(v.title)}</span><span class="t2" style="font-size: 12.5px; line-height: 1.4">${esc(v.note)}</span></div>${isCover ? '<button class="btn sm" disabled>Picked</button>' : `<button class="btn sm pri" data-mk="pick" data-key="${escRaw(v.key)}">Pick</button>`}</div>
<div class="mk-strip">${r.variants.map((x, i) => `<button class="mk-th ${i === view ? 'on' : ''}" data-mk-view="${i}" aria-label="Variant ${L(x.key)}: ${esc(x.title)}" aria-pressed="${i === view}"><img class="mk-tile" src="${escRaw(x.img)}" alt=""><span class="mk-thl"><b>${L(x.key)}</b>${x.img === it.img ? `<span class="mk-pk">${CHECK_SVG('var(--ok)')}</span>` : ''}<span class="ell">${esc(x.title)}</span></span></button>`).join('')}</div>
</div>`);
  tail.hidden = false;
  const again = $('#mk-again');
  if (again) again.disabled = busy;
  const model = r.model && !/sonnet/i.test(r.model) ? r.model : 'Sonnet';
  setHtml('mk-foot', `Round ${r.n}: ${r.ms ? `${took(r.ms)}, ` : ''}${esc(model)}. Files in ${esc(m.folder || '')}/${m.dropped ? ` <button class="linkish" data-mk="dropped">Put the dropped picture back on the card</button>` : ''}`);
}

function took(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

async function mockupAct(id, e) {
  const say = toaster();
  const it = ideaById(id);
  if (!it) return;
  const st = mkState(id);
  const m = it.mockups || { rounds: [] };
  const roundBtn = e.target.closest('[data-mk-round]');
  if (roundBtn) { st.round = Number(roundBtn.dataset.mkRound); st.view = null; renderIdeaPanel(); return; }
  const th = e.target.closest('[data-mk-view]');
  if (th) {
    const r = m.rounds.find((x) => x.n === st.round) || m.rounds[m.rounds.length - 1];
    st.view = Number(th.dataset.mkView); st.viewRound = r && r.n;
    renderIdeaPanel();
    return;
  }
  const b = e.target.closest('[data-mk]');
  if (!b || b.disabled) return;
  const act = b.dataset.mk;
  const base = `/api/ideas/${encodeURIComponent(id)}/mockups`;
  const shown = () => m.rounds.find((x) => x.n === st.round) || m.rounds[m.rounds.length - 1];
  try {
    if (act === 'start') { await post(base, {}); st.round = null; st.view = null; }
    if (act === 'stop') await post(base + '/stop', {});
    if (act === 'retry') { await post(base, { note: m.error.note || '', from: m.error.from || undefined }); st.round = null; st.view = null; }
    if (act === 'back') { st.dismissed = `${m.error.round}:${m.error.text}`; renderIdeaPanel(); }
    if (act === 'pick') await post(base + '/pick', { round: shown().n, key: b.dataset.key });
    if (act === 'dropped') await post(base + '/pick', { dropped: true });
    if (act === 'again') {
      const r = shown();
      const viewed = r.variants[st.view != null && st.viewRound === r.n ? st.view : Math.max(0, r.variants.findIndex((v) => v.img === it.img))];
      const picked = r.variants.find((v) => v.key === r.picked);
      const from = picked || viewed;
      const note = $('#mk-note').value.trim();
      await post(base, { note, from: from ? { round: r.n, key: from.key } : undefined });
      $('#mk-note').value = '';
      st.draft = ''; st.round = null; st.view = null;
    }
  } catch (err) {
    say.error(err.message);
  }
}

async function sayIdea(id, chip) {
  const say = toaster();
  const msg = $('#idea-msg');
  const text = chip || (msg ? msg.value.trim() : '');
  const refs = chip ? [] : (ui.ideaRefs[id] || []);
  if (!text && !refs.length) { say.nudge('Type a message first'); return; }
  try {
    await post(`/api/ideas/${encodeURIComponent(id)}/say`, { text, images: refs.map((r) => r.file) });
    if (!chip) { msg.value = ''; ui.ideaDrafts[id] = ''; ui.ideaRefs[id] = []; }
  } catch (e) {
    say.error(e.message);
  }
}

// A ticking clock for the working states.
setInterval(() => {
  if (ui.view !== 'ideas' || !ui.ideas) return;
  const it = ideaById(ui.selIdea);
  const el = $('#i-pending');
  if (el && it && it.pending) el.textContent = `${jobWho(it.pending)} is thinking, ${secs(it.pending.startedAt)}. It stops at 3 minutes.`;
  // Mockup rounds being drawn: the card line and the Mockups card count up.
  document.querySelectorAll('[data-mk-since]').forEach((x) => { x.textContent = `${x.dataset.mkText}${secs(x.dataset.mkSince)}${x.dataset.mkAfter || ''}`; });
  if (ui.ideas.brainstorm) { delete ui.html['i-brain']; renderIdeas(); }
}, 1000);

// ------------------------------------------------------------ New project / Write the brief

const KINDS = ['Web game', 'VR', 'Unity', 'Unreal', 'App', 'Website', 'Tool or CLI', 'Research', 'Something else'];

async function loadMeta() {
  if (ui.meta) return ui.meta;
  try { ui.meta = await (await fetch('/api/meta')).json(); } catch { ui.meta = { kinds: KINDS, globalRules: [], projectsRoot: '~/Projects' }; }
  return ui.meta;
}

function slugify(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
}

// `from`: New project from this folder (docs/design/CodexStage2.dc.html,
// section 1): { id, name, folder, folderShort, workspaceId, assistant } of a
// session that is not in a project. The folder row starts on Existing with
// that folder, and the assistant is the session's.
async function openModal({ mode, projectId, ideaId, prefill = {}, from = null }) {
  const meta = await loadMeta();
  const p = projectId ? project(projectId) : null;
  const asDefault = asKind(asView().startWith);
  ui.modal = { mode, projectId, ideaId, kind: prefill.kind || null, stage: prefill.stage || null, folderMode: from ? 'existing' : 'new', pick: null, finder: [], showAll: false, known: null, choosing: false, parent: null, parentWaiting: false, from, asDefault, assistant: from && from.assistant ? asKind(from.assistant) : asDefault };
  const title = mode === 'brief' ? `Brief for ${p ? p.name : ''}` : 'New project';
  const briefWhere = p ? (p.briefExpected || (p.shared.length ? `${p.folderShort}/BRIEF-${p.id}.md` : `${p.folderShort}/BRIEF.md`)) : '';
  $('#modal').innerHTML = `<div class="modal-back" id="modal-back">
<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
<div class="m-head" style="display: flex; align-items: center; padding: 16px 20px 8px"><button class="pn-ib fg m-back" data-close aria-label="Back">${PI.back}</button><h2 id="modal-title" style="margin: 0; font-size: 20px; font-weight: 700; flex: 1">${esc(title)}</h2><button class="x-btn" id="modal-close" aria-label="Close">${X_ICON}</button></div>
<form id="modal-form" style="padding: 8px 20px 20px; display: flex; flex-direction: column; gap: 14px">
${mode === 'new' ? `<label class="inp">Name<input name="name" placeholder="e.g. Garden planner" autocomplete="off" required></label>
<div class="inp" id="m-folder-row">Folder<div class="fseg" role="group" aria-label="Folder"><button type="button" class="seg on" data-fmode="new" aria-pressed="true">New folder</button><button type="button" class="seg" data-fmode="existing" aria-pressed="false">Existing</button></div><div id="m-folder" class="fbody"></div></div>
<div class="inp" id="m-asst-row">Assistant<div class="fseg as-f" role="group" aria-label="Assistant">${asList().map(({ id: k }) => `<button type="button" class="seg ${ui.modal.assistant === k ? 'on' : ''}" data-asst="${escRaw(k)}" aria-pressed="${ui.modal.assistant === k}">${esc(asShort(k))}</button>`).join('')}</div><span class="t3 as-hint">${ui.modal.from ? "The session's, from this folder." : 'From Settings (Start new sessions with).'} This project's sessions, Revive and hand-offs use it.</span></div>` : ''}
<div class="inp">Kind
<div style="display: flex; flex-wrap: wrap; gap: 6px" id="kinds" role="group" aria-label="Kind">${(meta.kinds || KINDS).map((k) => `<button type="button" class="btn sm ${ui.modal.kind === k ? 'on' : ''}" data-kind="${escRaw(k)}" aria-pressed="${ui.modal.kind === k}">${esc(k)}</button>`).join('')}</div>
<input name="kindText" aria-label="Describe the kind in your own words" placeholder="Or in your own words, e.g. a Mac menu-bar app, a music practice tool">
</div>
<label class="inp">Goal<textarea name="goal" placeholder="One or two sentences. What are we making and why?"></textarea></label>
<label class="inp">Done means<textarea name="doneMeans" placeholder="How we'll both know it's finished"></textarea></label>
<label class="inp">First milestones<textarea name="milestones" placeholder="One per line. The agent breaks each into tasks and ticks them as it commits."></textarea></label>
<div class="inp">Rules
${meta.globalRules && meta.globalRules.length ? `<div style="display: flex; flex-wrap: wrap; gap: 5px" title="From ${esc(meta.globalPath || '~/.claude/CLAUDE.md')}. Every session follows these already.">${meta.globalRules.map((r) => `<span style="font-size: 12px; padding: 3px 8px; border-radius: 6px; background: var(--card); color: var(--tx)">${esc(r)}</span>`).join('')}</div>` : ''}
<textarea name="rules" style="min-height: 40px" placeholder="Add project rules, one per line, e.g. Unity batteries run batchmode only"></textarea>
</div>
<div id="m-err" class="err-line" hidden></div>
<div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding-top: 6px"><span class="t2" id="m-foot" style="flex: 1; font-size: 12.5px; min-width: 200px">${mode === 'new' ? `Writes BRIEF.md, then opens ${newPlace()} with ${modalWho()} reading it` : `Writes ${esc(briefWhere)}. Nothing is started.`}</span><button class="btn pri" type="submit" id="m-go">${mode === 'new' ? `Start in ${esc(boardTerm())}` : 'Write the brief'}</button></div>
</form></div></div>`;
  const f = $('#modal-form');
  for (const [k, v] of Object.entries(prefill)) if (f.elements[k] && v != null) f.elements[k].value = v;
  if (mode === 'new') {
    f.elements.name.addEventListener('input', () => renderFolder());
    $('#m-folder-row').addEventListener('click', onFolderClick);
    $('#m-asst-row').addEventListener('click', (e) => {
      const b = e.target.closest('[data-asst]');
      if (!b) return;
      ui.modal.assistant = b.dataset.asst;
      $('#m-asst-row').querySelectorAll('[data-asst]').forEach((x) => { const on = x.dataset.asst === ui.modal.assistant; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
      renderFolder();
    });
    renderFolder();
    loadFolders();
  }
  $('#kinds').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    ui.modal.kind = ui.modal.kind === b.dataset.kind ? null : b.dataset.kind;
    $('#kinds').querySelectorAll('[data-kind]').forEach((x) => { const on = x.dataset.kind === ui.modal.kind; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
  });
  $('#modal-close').addEventListener('click', closeModal);
  $('#modal .m-back').addEventListener('click', closeModal);
  $('#modal-back').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-back') closeModal(); });
  f.addEventListener('submit', (e) => { e.preventDefault(); submitModal(); });
  f.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  setTimeout(() => { const first = f.elements.name || f.elements.goal; first.focus(); }, 0);
}

// ---- The Folder row (docs/design/NewProjectFolder.dc.html, variant A):
// New folder | Existing. New folder is the path the name makes; Existing is
// the folders the board knows, most recently active first, plus any folder
// Finder's own dialog returned (the Mac only).

async function loadFolders() {
  try {
    const r = await fetch('/api/project/folders');
    if (!r.ok) throw new Error();
    if (ui.modal) { ui.modal.known = await r.json(); renderFolder(); }
  } catch { if (ui.modal) { ui.modal.known = { folders: [], ids: [], taken: [], failed: true }; renderFolder(); } }
}

const folderPhone = () => matchMedia('(max-width: 700px)').matches;
const canChoose = () => ui.local === true && !matchMedia('(pointer: coarse)').matches;

function folderList() {
  const m = ui.modal;
  const finder = m.finder;
  const known = ((m.known && m.known.folders) || []).filter((e) => !finder.some((x) => x.folder === e.folder));
  return [...finder, ...known];
}

function folderPicked() {
  const m = ui.modal;
  return m && m.pick ? folderList().find((e) => e.folder === m.pick) || null : null;
}

// The id the server will give this name (registry.uniqueId), for the brief
// file name it will write in a shared folder.
function idFor(name) {
  const ids = new Set((ui.modal.known && ui.modal.known.ids) || []);
  const base = slugify(name);
  let id = base;
  for (let k = 2; ids.has(id); k++) id = base + '-' + k;
  return id;
}

// The assistant the New project form starts, by its short name.
const modalWho = () => asShort(ui.modal && ui.modal.assistant);

// A project's name as the hub compares two (server/create.mjs sameProject): case and spaces ignored.
const nameKey = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
function renderFolder() {
  const m = ui.modal;
  const f = $('#modal-form');
  const box = $('#m-folder');
  if (!m || !box || !f) return;
  const name = f.elements.name.value.trim();
  const slug = name ? slugify(name) : '';
  const root = (m.known && m.known.projectsRoot) || (ui.meta && ui.meta.projectsRoot) || '~/Projects';
  $('#m-folder-row').querySelectorAll('[data-fmode]').forEach((b) => { const on = b.dataset.fmode === m.folderMode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  const foot = $('#m-foot');
  if (m.folderMode === 'new') {
    // "Change for this one" (the Mac only): another parent for this
    // project's new folder; the default in Settings stays as it is.
    const parent = m.parent ? m.parent.short : root;
    const takenList = m.parent ? m.parent.taken : (m.known && m.known.taken) || [];
    const taken = slug && takenList.find((t) => t.name === slug);
    const link = canChoose() || m.parent ? `<button type="button" class="linkish fpath-link" data-act="${m.parent ? 'parent-default' : 'parent-choose'}"${m.parentWaiting ? ' disabled' : ''}>${m.parentWaiting ? 'Waiting for Finder...' : m.parent ? 'Back to default' : 'Change for this one'}</button>` : '';
    const hint = m.parent ? `Made in the folder you picked, for this project only. New projects still go in ${esc(root)}.` : 'A new folder, named after the project as you type. Made when you start.';
    box.innerHTML = `<div class="fpath">${FOLDER_ICON}<span><span class="t3">${wbr(parent)}/<wbr></span>${esc(slug || '...')}</span>${link}</div>
${taken ? `<div class="fhint fhint-taken">${esc(slug)} already exists and has files in it. <button type="button" class="linkish" data-act="use-taken">Pick it under Existing</button> to start there.</div>` : `<div class="fhint">${hint}</div>`}`;
    foot.textContent = `Makes ${slug || 'the folder'}, writes BRIEF.md, then opens ${newPlace()} with ${modalWho()} reading it`;
    return;
  }
  const go = $('#m-go');
  if (m.from && go) { const w = m.folderMode === 'existing' ? 'Create project' : `Start in ${boardTerm()}`; if (go.textContent !== w && !go.disabled) go.textContent = w; }
  if (m.from) {
    // From a folder: that folder, whole, and what joining means.
    const fs0 = m.from.folderShort || m.from.folder;
    const cut = fs0.lastIndexOf('/');
    box.innerHTML = `<div class="fpath">${FOLDER_ICON}<span><span class="t3">${wbr(fs0.slice(0, cut + 1))}<wbr></span>${esc(fs0.slice(cut + 1))}</span></div><div class="fhint">The folder of the ${esc(m.from.name)} workspace. The workspace and its session join the project; nothing is moved.</div>`;
    const there = (((m.known && m.known.folders) || []).find((e) => e.folder === m.from.folder) || { projects: [] }).projects.find((n) => name && nameKey(n) === nameKey(name));
    foot.textContent = there ? S('np.footJoins', { name: there }) : `Writes the brief in ${m.from.name}. Nothing new is opened: the session already there joins the project`;
    return;
  }
  const all = folderList();
  if (!m.pick && all.length) m.pick = all[0].folder;
  const max = folderPhone() ? 5 : 6;
  const finder = all.filter((e) => e.fromFinder);
  const rest = all.filter((e) => !e.fromFinder);
  let shown = m.showAll ? rest : rest.slice(0, max);
  const pickedHidden = !shown.some((e) => e.folder === m.pick) && rest.find((e) => e.folder === m.pick);
  if (pickedHidden) shown = [...shown, pickedHidden];
  const more = rest.length - shown.length;
  const row = (e) => {
    const on = e.folder === m.pick;
    return `<button type="button" class="frow${on ? ' on' : ''}" role="radio" aria-checked="${on}" data-folder="${escRaw(e.folder)}" title="${escRaw(e.short)}"><span class="radio">${on ? '<i></i>' : ''}</span><span class="fcol"><span class="fname">${esc(e.name)}</span>${on ? `<span class="fsub">in ${wbr(e.parent)}</span>` : ''}</span><span class="fwho${e.fromFinder ? ' t3' : ''}">${esc(e.fromFinder ? 'From Finder' : joinNames(e.projects))}</span></button>`;
  };
  const rows = [...finder, ...shown].map(row).join('');
  const list = !m.known ? '<div class="flist"><div class="fmore t3">Loading the folders the board knows...</div></div>'
    : all.length ? `<div class="flist" role="radiogroup" aria-label="Folders the board knows">${rows}${more > 0 ? `<div class="fmore"><button type="button" class="linkish" data-act="folders-more">${more} more folder${more === 1 ? '' : 's'}</button></div>` : ''}</div>`
    : `<div class="flist"><div class="fmore t3">${m.known.failed ? 'The board could not list its folders.' : 'No project on the board has a folder yet.'}${canChoose() ? ' Choose one in Finder below.' : ''}</div></div>`;
  const choose = canChoose() ? `<div class="fchoose"><button type="button" class="btn sm" data-act="choose-folder"${m.choosing ? ' disabled' : ''}>${m.choosing ? 'Waiting for Finder...' : finder.length ? 'Choose another…' : 'Choose…'}</button><span class="t3">Any folder on this Mac, in Finder's own dialog</span></div>` : '';
  const pick = folderPicked();
  // The project there already under the name typed: Start uses it (server/create.mjs sameProject).
  const same = pick && nameKey(name) ? pick.projects.find((n) => nameKey(n) === nameKey(name)) : null;
  const note = !pick ? '' : same ? S('np.already', { name: same }) : pick.projects.length ? `${joinNames(pick.projects)} ${pick.projects.length > 1 ? 'use' : 'uses'} this folder too. This project gets its own brief and hand-off file.` : 'No project on the board uses this folder yet.';
  box.innerHTML = `${list}${choose}${note ? `<div class="fnote">${esc(note)}</div>` : ''}`;
  if (pick) {
    const brief = pick.projects.length || pick.hasBrief ? `BRIEF-${idFor(name || 'project')}.md` : 'BRIEF.md';
    foot.textContent = same ? S('np.footAlready', { name: same, place: newPlace(), who: modalWho() }) : `Writes ${brief} in ${pick.name}, then opens ${newPlace()} with ${modalWho()} reading it`;
  } else foot.textContent = `Pick a folder, then Start opens ${newPlace()} with ${modalWho()} reading the brief`;
}

async function onFolderClick(e) {
  const m = ui.modal;
  if (!m) return;
  const mode = e.target.closest('[data-fmode]');
  if (mode) { m.folderMode = mode.dataset.fmode; renderFolder(); return; }
  const rowEl = e.target.closest('[data-folder]');
  if (rowEl) { m.pick = rowEl.dataset.folder; renderFolder(); return; }
  const act = e.target.closest('[data-act]');
  if (!act) return;
  if (act.dataset.act === 'folders-more') { m.showAll = true; renderFolder(); return; }
  if (act.dataset.act === 'parent-default') { m.parent = null; renderFolder(); return; }
  if (act.dataset.act === 'parent-choose') {
    m.parentWaiting = true;
    renderFolder();
    try {
      const r = await post('/api/project/choose-folder', { purpose: 'parent' });
      if (ui.modal !== m) return;
      if (!r.cancelled && r.entry) m.parent = { folder: r.entry.folder, short: r.entry.short, taken: r.taken || [] };
    } catch (err) {
      const el = $('#m-err');
      if (el) { el.textContent = err.message; el.hidden = false; }
    } finally {
      m.parentWaiting = false;
      if (ui.modal === m) renderFolder();
    }
    return;
  }
  if (act.dataset.act === 'use-taken') {
    const slug = slugify($('#modal-form').elements.name.value);
    const root = m.parent ? m.parent.short : (m.known && m.known.projectsRoot) || '~/Projects';
    const t = (m.parent ? m.parent.taken : (m.known && m.known.taken) || []).find((x) => x.name === slug);
    const known = folderList().find((x) => x.short === `${root}/${slug}`);
    if (known) m.pick = known.folder;
    else {
      const entry = { folder: `${root}/${slug}`, short: `${root}/${slug}`, name: slug, parent: root, projects: [], hasBrief: !!(t && t.hasBrief) };
      m.known.folders = [entry, ...m.known.folders];
      m.pick = entry.folder;
    }
    m.folderMode = 'existing';
    renderFolder();
    return;
  }
  if (act.dataset.act === 'choose-folder') {
    m.choosing = true;
    renderFolder();
    try {
      const r = await post('/api/project/choose-folder', {});
      if (ui.modal !== m) return;
      if (!r.cancelled && r.entry) {
        m.finder = [r.entry, ...m.finder.filter((x) => x.folder !== r.entry.folder)];
        m.pick = r.entry.folder;
      }
    } catch (err) {
      const el = $('#m-err');
      if (el) { el.textContent = err.message; el.hidden = false; }
    } finally {
      m.choosing = false;
      if (ui.modal === m) renderFolder();
    }
  }
}

function closeModal() {
  ui.modal = null;
  $('#modal').innerHTML = '';
}

async function submitModal() {
  const say = toaster();
  const m = ui.modal;
  if (!m) return;
  const f = $('#modal-form');
  const v = Object.fromEntries(['name', 'kindText', 'goal', 'doneMeans', 'milestones', 'rules'].map((k) => [k, f.elements[k] ? f.elements[k].value : '']));
  const err = $('#m-err');
  const show = (msg) => { err.textContent = msg; err.hidden = !msg; };
  if (m.mode === 'new' && !v.name.trim()) { show('Give it a name first.'); f.elements.name.focus(); return; }
  // A folder that is there already needs none (server/create.mjs validate).
  if (!v.goal.trim() && !(m.mode === 'new' && m.folderMode === 'existing')) { show('Write the goal: one or two sentences.'); f.elements.goal.focus(); return; }
  show('');
  const go = $('#m-go');
  const label = go.textContent;
  go.disabled = true;
  go.textContent = m.mode === 'new' ? 'Starting...' : 'Writing...';
  try {
    if (m.mode === 'new') {
      const fromHere = !!(m.from && m.folderMode === 'existing');
      const pick = fromHere ? { folder: m.from.folder } : m.folderMode === 'existing' ? folderPicked() : null;
      if (m.folderMode === 'existing' && !pick) { show('Pick a folder first.'); return; }
      // From a folder the session's assistant is always sent (it starts on
      // the session's); otherwise only when changed for this project.
      const r = await post('/api/project/new', { ...v, kind: m.kind, stage: m.stage, existingFolder: pick ? pick.folder : undefined, parentFolder: !pick && m.parent ? m.parent.folder : undefined, ideaId: m.ideaId, ...(fromHere ? { workspaceId: m.from.workspaceId } : {}), assistant: m.from || m.assistant !== m.asDefault ? m.assistant : undefined });
      closeModal();
      if (deskNav()) openProjectPage(r.id);
      else {
        ui.sel = r.id;
        notePick(r.id);
        setView('projects');
        history.replaceState(null, '', '#' + encodeURIComponent(r.id));
      }
      (r.partial ? failed : toast)(r.partial ? r.error : r.message || `${v.name.trim()} is in ${r.folder}. ${asShort(r.assistant)} is reading the brief in cmux ${r.workspaceRef}.`);
    } else {
      const r = await post('/api/project/brief', { ...v, projectId: m.projectId, kind: m.kind });
      closeModal();
      say(`Brief written to ${r.brief}`);
    }
  } catch (e) {
    show(e.message);
  } finally {
    if (go.isConnected) { go.disabled = false; go.textContent = label; }
  }
}

async function revive(pid) {
  const say = toaster();
  const p = project(pid);
  if (!p) return;
  const { s } = view(p);
  const before = p.sessions.map((x) => x.surfaceId);
  try {
    const r = await post('/api/project/revive', { projectId: pid });
    if (s) ui.selSession[pid] = s.surfaceId;
    followStart(pid, r, before);
    render();
    say(r.message ? r.message : `${r.briefStarted ? r.briefStarted + ' ' : ''}${r.where === 'tab' ? `New tab ${r.surfaceRef || ''} in ${r.workspaceRef}. It reads the brief first.` : `New workspace ${r.workspaceRef} for ${p.name}. It reads the brief first.`}`);
  } catch (e) {
    say.error(e.message);
  }
}

// ------------------------------------------------------------ Plans
// docs/design/Plans.dc.html: the Plan card on the project page and the gate
// card (variant A), the full plan, the planning conversation (section 1,
// variant A), and the one-line PLAN row in Objectives (A+). The pure parts
// are in public/plan-view.js.

const PG = {
  done: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" style="fill: var(--ok)"/><path d="M5.3 9.3l2.4 2.4 5-5.2" stroke="#FFFFFF" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  branch: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" style="fill: var(--ok)"/><path d="M9 14V10M9 10L5.6 5.2M9 10l3.4-4.8" stroke="#FFFFFF" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  branchTodo: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7.3" fill="none" style="stroke: var(--idle)" stroke-width="1.5"/><path d="M9 13.5V10M9 10L6 5.8M9 10l3-4.2" style="stroke: var(--idle)" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  now: '<svg class="working" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7.2" fill="none" style="stroke: var(--work)" stroke-width="1.8"/><circle cx="9" cy="9" r="4.2" style="fill: var(--work)"/></svg>',
  you: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7.2" style="fill: var(--sheet); stroke: var(--you)" stroke-width="2"/></svg>',
  gateYou: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1.6L16.4 9 9 16.4 1.6 9z" style="fill: var(--sheet); stroke: var(--you)" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 5.6L12.4 9 9 12.4 5.6 9z" style="fill: var(--you)"/></svg>',
  gateTodo: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2.2L15.8 9 9 15.8 2.2 9z" style="fill: var(--card); stroke: var(--idle)" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  gateDone: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1.2L16.8 9 9 16.8 1.2 9z" style="fill: var(--ok)"/><path d="M5.8 9.2l2.1 2.1 4.3-4.5" stroke="#FFFFFF" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  todo: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7.3" style="fill: var(--card); stroke: var(--idle)" stroke-width="1.5"/></svg>',
  skip: '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7" fill="none" style="stroke: var(--idle)" stroke-width="1.4" stroke-dasharray="2 2"/></svg>',
  armSkip: '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="none" style="stroke: var(--idle)" stroke-width="1.4" stroke-dasharray="2 2"/></svg>',
  taken: '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="6" style="fill: var(--ok)"/><path d="M4.2 7.2l1.9 1.9 3.8-4" stroke="#FFFFFF" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  armTodo: '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="none" style="stroke: var(--idle)" stroke-width="1.4"/></svg>',
  relay: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 5.5A5.5 5.5 0 0 0 3.2 4.3M3 2v2.6h2.6M3 10.5a5.5 5.5 0 0 0 9.8 1.2M13 14v-2.6h-2.6"/></svg>',
  lock: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="2" y="5.2" width="8" height="5.6" rx="1.2"/><path d="M4 5.2V3.8a2 2 0 0 1 4 0v1.4"/></svg>',
  mic: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="4.6" y="1.2" width="4.8" height="7.6" rx="2.4"/><path d="M2.6 6.8a4.4 4.4 0 0 0 8.8 0M7 11.2v1.8"/></svg>',
  test: '<svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="6" style="fill: var(--ok)"/><path d="M4.2 7.2l1.9 1.9 3.8-4" stroke="#FFFFFF" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  doc: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3.5 1.5h4.5l2.5 2.5v8.5h-7z"/><path d="M5.5 7h3M5.5 9.5h3"/></svg>',
  answer: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z"/></svg>',
  drag: '<svg width="10" height="14" viewBox="0 0 10 14" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="3" r="1.2"/><circle cx="7" cy="3" r="1.2"/><circle cx="3" cy="7" r="1.2"/><circle cx="7" cy="7" r="1.2"/><circle cx="3" cy="11" r="1.2"/><circle cx="7" cy="11" r="1.2"/></g></svg>',
  cmt: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z"/></svg>',
  rule: '<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M2.5 1.5h7v9l-3.5-2-3.5 2z"/></svg>',
  check: '<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6.3l2.3 2.3 4.7-5"/></svg>',
};
const PL_ALWAYS = ["Anything the plan didn't foresee is a gate: it stops and asks you.", 'Each step shows its proof before the next one starts.'];
const plClock = (iso) => { const d = parseT(iso); return d ? (within24(d) ? clock(d, true) : `${day(d)}, ${clock(d, true)}`) : ''; };
const plMins = (iso) => { const d = parseT(iso); if (!d) return ''; const m = Math.max(0, Math.round((serverNow() - d.getTime()) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

// A proof as a line: a screenshot thumbnail, a test line, or text (a path
// at its end in mono).
function proofHtml(x, { big = false, compact = false } = {}) {
  if (x.type === 'shot') {
    const w = big ? 120 : compact ? 72 : 88;
    return `<span class="pl-e pl-shot"><img class="pl-thumb" src="${escRaw(x.url)}" alt="${esc('Screenshot: ' + x.path)}" width="${w}" height="${Math.round(w * 9 / 16)}" loading="lazy" onerror="this.style.visibility='hidden'"><span>${esc(shotLabel(x))}<br><span class="t3">${big ? esc(x.path) + (x.at ? ', ' : '') : ''}${esc(plClock(x.at))}</span></span></span>`;
  }
  if (x.type === 'test') return `<span class="pl-e">${PG.test}<span class="pl-mono">${esc(x.text)}</span></span>`;
  const m = x.text.match(/^(.*?)\s*((?:[\w.-]+\/)+[\w.-]+\.\w+|\b[0-9a-f]{7,40}\b)\s*\.?$/);
  const code = (h) => h.replace(/`([^`]+)`/g, '<span class="pl-mono">$1</span>');
  return `<span class="pl-e">${PG.doc}<span>${m && m[1] ? `${code(esc(m[1]))} <span class="pl-file">${esc(m[2])}</span>` : code(esc(x.text))}</span></span>`;
}

// What a screenshot proof says besides its path ("Screenshot of the trail"),
// or just "Screenshot" when it only says it was looked at.
function shotLabel(x) {
  const rest = x.text.replace(x.path, '').replace(/\(?\s*(?:looked at|seen|checked|viewed)\s*\)?/gi, '').replace(/^[\s,;:.]+|[\s,;:.]+$/g, '');
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : 'Screenshot';
}

function armsHtml(s) {
  if (!s.arms.length) return '';
  const decided = s.arms.some((a) => a.state === 'done');
  return `<div class="pl-opts">${s.arms.map((a) => {
    const on = a.state === 'done';
    const cls = !decided ? '' : on ? 'on' : 'off';
    const note = on ? `Taken${a.note ? ', ' + a.note : ''}` : decided ? 'Not taken' : '';
    return `<div class="pl-opt ${cls}">${on ? PG.taken : decided ? PG.armSkip : PG.armTodo}<span class="pl-ot"><b>If ${esc(a.cond)}</b>: ${esc(a.then)}</span>${note ? `<span class="pl-on">${esc(note)}</span>` : ''}</div>`;
  }).join('')}</div>`;
}

function stepWhen(s) {
  if (s.state === 'you') return { cls: 'you', text: 'Waiting on you' };
  if (s.state === 'now') return { cls: 'now', text: plMins(s.since) };
  return { cls: '', text: s.at ? plClock(s.at) : '' };
}

function planFlow(plan, { compact = false } = {}) {
  let prevAt = plan.startedAt;
  const items = flowItems(plan);
  return `<ol class="pl-flow ${compact ? 'compact' : ''}">${items.map((it) => {
    if (it.type === 'handoff') return `<li class="pl-ho">${PG.relay}<span>Picked up after a hand-off at step ${it.step}${it.at ? ', ' + esc(plClock(it.at)) : ''}</span></li>`;
    const s = { ...it.step, since: prevAt };
    if (s.at) prevAt = s.at;
    const w = stepWhen(s);
    const sub = [];
    if (s.arms.length) sub.push(armsHtml(s));
    const proofs = s.proofs.filter((x) => x.type !== 'shot');
    const shots = s.proofs.filter((x) => x.type === 'shot');
    if (proofs.length || shots.length) sub.push(`<div class="pl-ev">${proofs.map((x) => proofHtml(x)).join('')}${shots.slice(-1).map((x) => proofHtml(x, { compact })).join('')}</div>`);
    if (s.answer) sub.push(`<div class="pl-ev"><span class="pl-e">${PG.answer}<span>${s.fileOnly ? 'The file says, not you:' : 'You answered:'} <b>${esc(s.answer.text.replace(/^"|"$/g, ''))}</b></span></span></div>`);
    return `<li class="pl-step ${s.state} k-${s.kind} ${it.first ? 'first' : ''} ${it.last ? 'last' : ''} ${it.ld ? 'ld' : ''}">
<span class="pl-g">${PG[glyphKey(s)]}</span>
<span class="pl-tag ${s.kind === 'gate' ? 'gate' : ''}">${KIND[s.kind]}</span>
<span class="pl-t">${esc(s.text)}<span class="sr-only">, ${esc({ done: 'done', now: 'working on it', you: 'waiting on you', skip: 'not taken', next: 'next', todo: 'to do' }[s.state] || '')}</span></span>
<span class="pl-w ${w.cls}">${esc(w.text)}</span>
${sub.length ? `<div class="pl-sub">${sub.join('')}</div>` : ''}</li>`;
  }).join('')}</ol>`;
}

function planFootHtml(p, plan) {
  const where = p.brief ? p.brief.path.split('/').pop() : 'the brief';
  const st = plan.state === 'paused' ? 'Paused. ' : '';
  return `<div class="pl-foot"><span>${st}Started ${esc(plClock(plan.startedAt))} from your words. In ${esc(where)} under Plan.</span><span class="pl-rulechip">${PG.lock}Not in the plan: stop and ask</span></div>`;
}

// A project whose brief can be written from here: it has one, or it is on this Mac, where the hub starts one when
// a plan, a piece of work or a note needs it (create.ensureBrief). A project on another machine keeps its own there.
function briefable(p) { return !!p.brief || (!p.machine && !p.unowned); }

// The Plan card under the answer card (A). No plan: the empty card.
function planCardHtml(p) {
  const plan = p.plan;
  if (!plan) {
    if (!briefable(p)) return '';
    const d = p.planDraft;
    return `<div class="card pl-card"><div class="card-h pl-ch"><span class="pl-label">Plan</span><span style="flex: 1; min-width: 0" class="t2">${d ? (d.busy ? `${jobWho(d.busy)} is drafting a plan` : 'A plan is being drafted') : 'No plan running'}</span><button class="btn sm pri" data-act="plan-new" data-pid="${escRaw(p.id)}">${d ? 'Open the draft' : 'New plan'}</button></div><div class="card-r t2" style="line-height: 1.45">Say what you want done and hand the work over. ${printWho()} drafts the plan and you go over it together.</div></div>`;
  }
  return `<div class="card pl-card"><div class="card-h pl-ch"><span class="pl-label">Plan</span><button class="linkish pl-title" data-act="plan-open" data-pid="${escRaw(p.id)}">${esc(plan.title)}</button><span class="num t2" style="font-weight: 500; font-size: 12px; white-space: nowrap">Step ${plan.current} of ${plan.total}</span><button class="btn sm pl-openbtn" data-act="plan-open" data-pid="${escRaw(p.id)}">Open the plan</button></div>
${planFlow(plan)}
${planFootHtml(p, plan)}</div>`;
}

// A proof tile's text, a path at its end on its own mono line.
function tileText(t) {
  const m = t.match(/^(.*?)\s*((?:[\w.-]+\/)+[\w.-]+\.\w+)\s*\.?$/);
  const code = (h) => h.replace(/`([^`]+)`/g, '<span class="pl-mono">$1</span>');
  return m && m[1] ? `<span>${code(esc(m[1]))}</span><span class="pl-file">${esc(m[2])}</span>` : `<span>${code(esc(t))}</span>`;
}

// The gate card: the answer card while a plan waits at a gate, or the
// "Not in the plan, so I stopped to ask" card. Returns its top half; the
// composer under it is the project's own.
function gateTopHtml(p) {
  const plan = p.plan;
  const g = p.planGate;
  const tiles = gateTiles(plan);
  const tile = (x) => x.type === 'shot'
    ? `<div class="pl-evt evshot"><img class="pl-thumb" src="${escRaw(x.url)}" alt="${esc('Screenshot: ' + x.path)}" width="112" height="63" onerror="this.style.visibility='hidden'"><span class="t3">Screenshot${x.at ? ', ' + esc(plClock(x.at)) : ''}</span></div>`
    : `<div class="pl-evt ${tiles.length === 1 ? 'wide' : ''}"><span class="pl-evk">Step ${x.step}</span>${x.type === 'test' ? `<span class="pl-okline">${PG.test}${esc(x.text)}</span>` : tileText(x.text)}${x.at ? `<span class="t3">${esc(plClock(x.at))}</span>` : ''}</div>`;
  const sent = ui.sent[p.id];
  const showSent = sent && Date.now() - sent.at < 120000;
  // A gate the file alone passed (docs/PERSON.md, "A plan's gate"): the
  // agent ticked it or took it out of BRIEF.md. The plan waits here until
  // the person confirms it or reopens it.
  if (g.fileOnly) {
    const ticked = g.fileOnly === 'ticked';
    const who = projWho(p);
    return `<div class="pl-gh"><h2 style="margin: 0; font-size: 12.5px; font-weight: 600; color: var(--you); flex: 1">${ticked ? `Plan gate, step ${g.n} of ${plan.total}` : 'Plan gate'}</h2></div>
<div class="pl-fileonly" role="note">${PG.lock}<span>${ticked ? 'Marked passed in the file, not by you' : 'Taken out of the file, not by you'}</span></div>
<div style="font-size: 16px; line-height: 1.45; font-weight: 500; overflow-wrap: anywhere">${esc(g.question)}</div>
<div class="pl-rule">Your words: "${esc(g.text.charAt(0).toLowerCase() + g.text.slice(1))}"</div>
<div class="t2" style="font-size: 13px; line-height: 1.5">${ticked ? `BRIEF.md says this gate is passed${g.fileAnswer ? `, with the answer "${esc(g.fileAnswer.replace(/^"|"$/g, ''))}"` : ''}, but you never answered it here or on your phone. ${esc(who)} can edit that file, so the plan waits here until you decide.` : `This gate was in the plan you started, and it is gone from BRIEF.md. ${esc(who)} can edit that file, so the plan waits here until you decide.`}</div>
<div style="display: flex; flex-wrap: wrap; gap: 8px"><button class="btn pri" data-act="plan-reopen" data-pid="${escRaw(p.id)}">${ticked ? 'Reopen the gate' : 'Put the gate back'}</button><button class="btn" data-act="plan-confirm" data-pid="${escRaw(p.id)}">${ticked ? 'Confirm it passed' : 'Confirm taking it out'}</button></div>`;
  }
  return `<div class="pl-gh"><h2 style="margin: 0; font-size: 12.5px; font-weight: 600; color: var(--you); flex: 1">${g.unforeseen ? 'Not in the plan, so I stopped to ask' : `Plan gate, step ${g.n} of ${plan.total}`}</h2>${g.unforeseen ? `<span class="t3" style="font-size: 12px">Step ${g.n} of ${plan.total}</span>` : ''}</div>
<div style="font-size: 16px; line-height: 1.45; font-weight: 500; overflow-wrap: anywhere">${esc(g.question)}</div>
${!g.unforeseen ? `<div class="pl-rule">${g.rule ? `From your rules: "${esc(g.rule)}"` : `Your words: "${esc(g.text.charAt(0).toLowerCase() + g.text.slice(1))}"`}</div>` : ''}
${tiles.length ? `<div class="pl-evs">${tiles.map(tile).join('')}</div>` : ''}
${showSent ? `<div style="font-size: 13px; color: var(--ok); font-weight: 600">Sent "${esc(sent.label)}". The plan carries on.</div>` : ''}
${g.choices.length ? `<div style="display: flex; flex-wrap: wrap; gap: 8px">${g.choices.map((c, k) => `<button class="btn ${k === 0 ? 'pri' : ''}" data-act="plan-choice" data-k="${k}">${esc(c)}</button>`).join('')}</div>` : ''}`;
}

async function planAnswer(body) {
  const say = toaster();
  const p = project(ui.sel);
  if (!p) return;
  try {
    const before = p.sessions.map((x) => x.surfaceId);
    const r = await post('/api/plan/answer', { projectId: p.id, ...body });
    if (r.via === 'revive') followStart(p.id, r, before);
    ui.sent[p.id] = { label: body.choice || body.text, at: Date.now(), delivered: r.delivered };
    say(r.via === 'revive' ? `Answer written. A new session in ${p.name} reads the plan and carries on.` : `Sent "${body.choice || body.text}" to ${p.name}. The plan carries on.`);
    return true;
  } catch (e) { say.error(e.message, 5000, true); return false; } finally { render(); }
}

async function planAct(pid, act) {
  const say = toaster();
  const p = project(pid);
  if (!p) return;
  if (act === 'stop' && !confirm(`Stop the plan "${p.plan ? p.plan.title : ''}"? Its session finishes the step in hand and starts no other.`)) return;
  try {
    const before = p.sessions.map((x) => x.surfaceId);
    const r = await post('/api/plan/' + act, { projectId: pid });
    if (r.via === 'revive') { followStart(pid, r, before); render(); }
    say({ pause: 'Paused. The session finishes the step in hand, then waits.', stop: 'Stopped. The plan stays in the brief.', resume: 'Resumed. The session carries on from the step it was at.', confirm: 'Confirmed. The plan carries on.', reopen: 'Reopened. The session is told to stop at the gate and wait for your answer.' }[act] + (r.via === 'brief' ? ' No session was running, so only the brief changed.' : ''), 4500, true);
  } catch (e) { say.error(e.message, 5000, true); }
}

// ---- Objectives: the one-line PLAN row (A+)

function rowDot(c) {
  if (c === 'b') return '<svg width="13" height="13" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" style="fill: var(--ok)"/><path d="M9 14V10M9 10L5.6 5.2M9 10l3.4-4.8" stroke="#FFFFFF" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  if (c === 'bt') return '<svg width="13" height="13" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 15V10M9 10L5 4.5M9 10l4-5.5" fill="none" style="stroke: var(--idle)" stroke-width="2" stroke-linecap="round"/></svg>';
  if (c === 'g') return '<svg width="13" height="13" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2.2L15.8 9 9 15.8 2.2 9z" fill="none" style="stroke: var(--idle)" stroke-width="2"/></svg>';
  if (c === 'G') return '<svg width="13" height="13" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2.2L15.8 9 9 15.8 2.2 9z" style="fill: var(--you-t); stroke: var(--you)" stroke-width="2"/></svg>';
  if (c === 'Gd') return '<svg width="13" height="13" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1.2L16.8 9 9 16.8 1.2 9z" style="fill: var(--ok)"/></svg>';
  const st = { x: 'background: var(--ok)', n: 'background: var(--work)', y: 'border: 2px solid var(--you)', s: 'border: 1.5px dashed var(--idle)' }[c] || 'border: 1.5px solid var(--idle)';
  return `<span class="dot" style="${st}; width: 13px; height: 13px"></span>`;
}

function planRow(p) {
  const plan = p.plan;
  const m = rowModel(plan);
  return `<div class="card-r pl-row1 ${m.wash}" style="flex-wrap: wrap; gap: 8px 14px">
<span class="obj-title" style="flex: 0 0 240px; min-width: 0"><span class="pl-label sm">Plan</span><button class="linkish pl-open" data-act="plan-open" data-pid="${escRaw(p.id)}">${esc(plan.title)}</button></span>
<div class="pl-dots" role="img" aria-label="${esc(`${m.count}${m.next.text ? '. ' + m.next.text : ''}`)}">${m.dots.map(rowDot).join('')}</div>
<span class="num" style="flex: 0 0 auto; min-width: 56px; white-space: nowrap; text-align: right; font-weight: 600">${esc(m.count)}</span>
<span class="obj-next pl-next t2" style="flex: 0 0 170px; font-size: 12px; min-width: 0; overflow-wrap: anywhere"><span class="${m.next.cls}">${esc(m.next.text)}</span><button class="linkish pl-link" data-act="plan-open" data-pid="${escRaw(p.id)}">Open the plan</button></span></div>`;
}

// ---- The full plan (A): the flow with both branches laid out, your goal,
// the rules for every plan and the log, with Change, Pause and Stop.

function graphNode(s, body = '', cls = '') {
  const w = stepWhen(s);
  return `<div class="pg-n ${s.state} k-${s.kind} ${cls}"><div class="pg-nh"><span class="pl-g">${PG[glyphKey(s)]}</span><span class="pl-tag ${s.kind === 'gate' ? 'gate' : ''}">${KIND[s.kind]}</span><span class="pl-w ${w.cls}">${esc(w.text)}</span></div><div class="pg-t">${esc(s.text)}</div>${body}</div>`;
}

function forkSvg(n, decided, takenIdx, join) {
  const xs = Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * 100);
  const path = (x, on) => {
    const d = join ? `M${x} 0 V10 Q${x} 16 ${x < 50 ? x + 6 : x > 50 ? x - 6 : x} 16 H${x < 50 ? 44 : 56} Q50 16 50 22 V32` : `M50 0 V10 Q50 16 ${x < 50 ? 44 : 56} 16 H${x < 50 ? x + 6 : x - 6} Q${x} 16 ${x} 22 V32`;
    const straight = join ? `M${x} 0 V32` : `M50 0 V32`;
    return `<path d="${Math.abs(x - 50) < 1 ? straight : d}" fill="none" style="stroke: var(${on ? '--ok' : '--idle'})" stroke-width="${on ? 2 : 1.5}" ${on ? '' : 'stroke-dasharray="4 4"'} vector-effect="non-scaling-stroke"/>`;
  };
  return `<svg class="pg-fork" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">${xs.map((x, i) => path(x, decided && i === takenIdx)).join('')}</svg>`;
}

function planGraph(p, plan) {
  const out = [];
  let prevAt = plan.startedAt;
  plan.steps.forEach((st, i) => {
    const s = { ...st, since: prevAt };
    if (s.at) prevAt = s.at;
    for (const h of plan.handoffs) if (h.step === s.n && i > 0) out.push(`<div class="pg-ho">${PG.relay}<span>Picked up after a hand-off at step ${h.step}${h.at ? ', ' + esc(plClock(h.at)) : ''}. The plan is in the brief, so the fresh session carried on.</span></div>`, '<div class="pg-v ld"></div>');
    const ev = [];
    const proofs = s.proofs.filter((x) => x.type !== 'shot');
    const shots = s.proofs.filter((x) => x.type === 'shot');
    if (proofs.length || shots.length) ev.push(`<div class="pl-ev">${proofs.map((x) => proofHtml(x)).join('')}${shots.slice(-1).map((x) => proofHtml(x, { big: true })).join('')}</div>`);
    if (s.answer) ev.push(`<div class="pl-ev"><span class="pl-e">${PG.answer}<span>${s.fileOnly ? 'The file says, not you:' : 'You answered:'} <b>${esc(s.answer.text.replace(/^"|"$/g, ''))}</b></span></span></div>`);
    if (s.kind === 'branch') {
      const taken = s.arms.findIndex((a) => a.state === 'done');
      if (taken >= 0) ev.push(`<div class="pl-ev"><span class="pl-e">${PG.taken}<span>Taken: ${esc(s.arms[taken].cond)}${s.arms[taken].note ? ' (' + esc(s.arms[taken].note) + ')' : ''}</span></span></div>`);
      out.push(graphNode(s, ev.join('')));
      const decided = taken >= 0;
      out.push(forkSvg(s.arms.length, decided, taken, false));
      out.push(`<div class="pg-lanes" style="--arms: ${s.arms.length}">${s.arms.map((a, k) => {
        const on = decided && k === taken;
        const cls = !decided ? '' : on ? 'on' : 'off';
        const node = { kind: 'do', state: on && st.state === 'done' ? 'done' : 'todo', text: a.then.charAt(0).toUpperCase() + a.then.slice(1), at: on ? a.at : null };
        return `<div class="pg-lane ${cls}"><div class="pg-lh">If ${esc(a.cond)}${decided ? (on ? '<span class="pg-taken">Taken</span>' : '<span class="pg-not">Not taken</span>') : ''}</div>${graphNode(node)}</div>`;
      }).join('')}</div>`);
      out.push(forkSvg(s.arms.length, decided, taken, true));
    } else {
      if (s.fileOnly) ev.push('<div class="pg-gq">Marked passed in the file, not by you. Confirm it or reopen it on its card in Your calls.</div>');
      else if (s.state === 'you' && p.planGate) ev.push(`<div class="pg-gq">Waiting for your answer on the project page${p.planGate.choices.length ? ': ' + esc(p.planGate.choices.join(', or ')) : ''}.</div>`);
      out.push(graphNode(s, ev.join(''), s.state === 'you' ? 'you' : ''));
    }
    const nx = plan.steps[i + 1];
    out.push(`<div class="pg-v ${s.state === 'done' && nx && ['done', 'now', 'you'].includes(nx.state) ? 'ld' : ''}"></div>`);
  });
  out.push('<div class="pg-end">End of the plan</div>');
  return `<div class="pg">${out.join('\n')}</div>`;
}

// The plan's References (the files the user attached while planning): a
// picture as a small thumbnail through the picture route, anything else as
// a file chip, each with what it is for in their words.
function planRefsHtml(plan) {
  const refs = plan.refs || [];
  if (!refs.length) return '';
  return `<div class="pl-refs"><div class="pl-refs-h">References</div>${refs.map((r) => `<div class="pl-ref">${r.url ? `<a href="${escRaw(r.url)}" target="_blank" rel="noopener" title="${esc(r.path)}"><img class="thumb" src="${escRaw(r.url)}" alt="${esc('Reference: ' + r.path)}" data-name="${esc(r.path.split('/').pop())}" loading="lazy" onerror="this.closest('a').replaceWith(Object.assign(document.createElement('span'),{className:'chip pl-refchip',textContent:this.dataset.name}))"></a>` : `<span class="chip pl-refchip">${esc(r.path.split('/').pop())}</span>`}<div class="pl-ref-t"><span class="pl-mono">${esc(r.path)}</span>${r.note ? `<span class="t2">"${esc(r.note)}"</span>` : ''}</div></div>`).join('')}</div>`;
}

function renderPlanPage() {
  const p = project(ui.planFor);
  if (!p) { buildView('plan:none', `<div class="view"><h1>Plan</h1><p class="t2">No such project.</p></div>`); return; }
  const plan = p.plan;
  buildView('plan:' + p.id, `<div class="strip" id="pp-strip"></div><div class="body" id="pp-body"></div>`);
  setHtml('pp-strip', `<span class="t3" style="font-size: 12.5px; flex: 1 1 auto"><button class="linkish" data-view="projects">Projects</button><span style="padding: 0 6px">/</span><button class="linkish" data-goto="${escRaw(p.id)}">${esc(p.name)}</button><span style="padding: 0 6px">/</span><span style="color: var(--tx2)">Plan</span></span>${openButton(p, view(p).s)}`);
  if (!plan) {
    setHtml('pp-body', `<h1 style="margin: 0; font-size: 28px; font-weight: 700; letter-spacing: -0.02em">No plan running</h1><div class="t2">${esc(p.name)} has no plan running now. Finished and stopped plans stay in its brief as checklists.</div><div>${briefable(p) ? `<button class="btn pri" data-act="plan-new" data-pid="${escRaw(p.id)}">New plan</button>` : ''}</div>`);
    return;
  }
  const sw = statusWords(plan, plClock);
  const sc = { you: 'var(--you)', work: 'var(--work)', idle: 'var(--tx2)' }[sw.cls];
  const btns = `<div class="pl-full-btns" style="display: flex; gap: 8px; flex-wrap: wrap"><button class="btn sm" data-act="plan-change" data-pid="${escRaw(p.id)}">Change the plan</button>${plan.state === 'paused' ? `<button class="btn sm" data-act="plan-resume" data-pid="${escRaw(p.id)}">Resume</button>` : `<button class="btn sm" data-act="plan-pause" data-pid="${escRaw(p.id)}">Pause</button>`}<button class="btn sm" data-act="plan-stop" data-pid="${escRaw(p.id)}">Stop the plan</button></div>`;
  setHtml('pp-body', `<div style="display: flex; align-items: flex-end; gap: 16px; flex-wrap: wrap"><div style="flex: 1 1 260px; min-width: 0; display: flex; flex-direction: column; gap: 6px"><div style="display: flex; align-items: center; gap: 7px; font-size: 12.5px; font-weight: 600; color: ${sc}">${stateIcon(ST[sw.cls === 'you' ? 'you' : sw.cls === 'work' ? 'work' : 'idle'], sw.cls === 'you' ? 'pulse' : '')}${esc(sw.text)}</div>
<h1 style="margin: 0; font-size: 28px; font-weight: 700; letter-spacing: -0.02em; overflow-wrap: anywhere">${esc(plan.title)}</h1><div class="t2" style="font-size: 12.5px">${esc(p.name)}. Step ${plan.current} of ${plan.total}. Started ${esc(plClock(plan.startedAt))}.</div></div>
${btns}</div>
${(plan.refs || []).length ? `<div class="card pl-refs-ph">${planRefsHtml(plan)}</div>` : ''}
<div class="cols"><div class="col-l" style="flex: 3 1 560px"><div class="pl-full-graph">${planGraph(p, plan)}</div><div class="card pl-card pl-full-flow">${planFlow(plan, { compact: true })}</div></div>
<div class="col-r pl-full-side" style="flex: 2 1 300px; align-self: flex-start"><div class="card" style="overflow: hidden"><h2 class="card-h">Your goal</h2><div class="card-r" style="line-height: 1.5; align-items: flex-start">"${esc(plan.goal || plan.title)}"</div>${(plan.refs || []).length ? `<div class="card-r" style="align-items: flex-start">${planRefsHtml(plan)}</div>` : ''}</div>
<div class="card" style="overflow: hidden"><h2 class="card-h">Rules for every plan</h2>${PL_ALWAYS.map((r) => `<div class="card-r" style="line-height: 1.45; align-items: flex-start"><span style="color: var(--tx2); margin-top: 2px">${PG.lock}</span><span>${esc(r)}</span></div>`).join('')}</div>
<div class="card" style="overflow: hidden"><h2 class="card-h"><span style="flex: 1">Log</span><span class="t2" style="font-weight: 500; font-size: 12px">from ${esc(p.brief ? p.brief.path.split('/').pop() : 'the brief')}</span></h2>${plan.log.length ? plan.log.map((e) => `<div class="card-r" style="align-items: flex-start"><span class="num t3" style="flex: 0 0 60px; font-size: 12px">${esc(plClock(e.at))}</span><span style="line-height: 1.4; min-width: 0; overflow-wrap: anywhere">${esc(e.text)}</span></div>`).join('') : '<div class="card-r t2">Nothing logged yet.</div>'}</div></div></div>`);
}

function openPlanPage(pid) {
  ui.planFor = pid;
  ui.sel = pid;
  notePick(pid);
  ui.view = 'plan';
  ui.built = null;
  history.replaceState(null, '', '#/plan/' + encodeURIComponent(pid));
  $('#mc').classList.remove('not-projects');
  render();
  window.scrollTo(0, 0);
}

// ---- The planning conversation (section 1, variant A)
// Desktop: a sheet over the board. Phone: a page in place of the project,
// with the chat box and Start pinned at the bottom.

const pl = { pid: null, draft: null, own: false, goal: '', ownText: '', chat: '', cFor: null, cText: '', busy: false, timer: null, rec: null, files: { goal: [], chat: [], comment: [] } };
const plPhone = () => matchMedia('(max-width: 700px)').matches;

async function openPlanSheet(pid, { change = false } = {}) {
  const say = toaster();
  const p = project(pid);
  if (!p) return;
  Object.assign(pl, { pid, draft: null, own: false, goal: '', ownText: '', chat: '', cFor: null, cText: '', busy: false, files: { goal: [], chat: [], comment: [] } });
  try {
    if (change) pl.draft = (await post('/api/plan/change', { projectId: pid })).draft;
    else pl.draft = (await getJson('/api/plan/draft?projectId=' + encodeURIComponent(pid))).draft;
  } catch (e) { say.error(e.message, 5000, true); return; }
  drawPlanSheet(true);
}

function closePlanSheet() {
  if (pl.rec) { try { pl.rec.stop(); } catch { /* gone */ } pl.rec = null; }
  pl.pid = null;
  clearInterval(pl.timer);
  pl.timer = null;
  $('#modal').innerHTML = '';
  $('#plan-phone').innerHTML = '';
  $('#mc').classList.remove('planning');
  renderPhoneNav();
}

// Files in the planning sheet: the goal box, the chat box and a step's
// comment box each take files like the composer (Attach, drop, paste), saved
// into the project's .inbox by the composer's route, shown as its chips.
const CLIP = '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 6.5L7 11.5a3 3 0 0 1-4.2-4.2L8 2.1a2 2 0 0 1 2.8 2.8L5.7 10"></path></svg>';
const PL_BOX = { 'pl-goal': 'goal', 'pl-chat': 'chat', 'pl-ctext': 'comment' };
const plAttach = (box, iconOnly = false) => `<label class="attach ${iconOnly ? 'icon' : ''}" ${iconOnly ? 'title="Attach files"' : ''}>${CLIP}${iconOnly ? '' : 'Attach'}<input type="file" multiple data-plfile="${box}" ${iconOnly ? 'aria-label="Attach files"' : ''}></label>`;
const plChips = (box) => {
  const fs = pl.files[box];
  return fs.length ? `<div class="pl-chips">${fs.map((f, k) => fileChip(f, `data-pl="unfile" data-box="${box}" data-k="${k}"`)).join('')}</div>` : '';
};

// The files that go with a message: their saved paths, or null (and a
// toast) while one is still saving.
function plFilesFor(box) {
  const fs = pl.files[box];
  if (fs.some((f) => f.pending)) { nudge('Still saving a file, one moment'); return null; }
  return fs.map((f) => f.path);
}

async function plAddFiles(box, list) {
  const files = Array.from(list || []);
  if (!files.length || !pl.pid) return;
  if (box === 'comment' && !pl.cFor) box = pl.draft ? 'chat' : 'goal';
  await saveToInbox(pl.pid, files, pl.files[box], () => { if (pl.pid) drawPlanSheet(); });
}

// Files the user sent, under their message in the thread: pictures as thumbnails
// (through the picture route), anything else as its name.
function plSentFiles(files) {
  if (!files || !files.length) return '';
  return `<div class="cv-files">${files.map((f) => f.url ? `<img src="${escRaw(f.url)}" alt="${esc(f.name)}" title="${esc(f.rel)}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'cv-f',textContent:this.alt}))">` : `<span class="cv-f" title="${esc(f.rel)}">${esc(f.name)}</span>`).join('')}</div>`;
}

function plStepHtml(s, n, d) {
  const mark = d.marks && d.marks[s.id];
  const open = pl.cFor === s.id;
  const lock = !!s.locked;
  const sub = [];
  if (s.detail) sub.push(`<div class="cv-sub">${esc(s.detail)}</div>`);
  if (s.kind === 'branch') sub.push(`<div class="wr-opts">${s.arms.map((a) => `<div><b>If ${esc(a.if)}</b>: ${esc(a.then)}</div>`).join('')}</div>`);
  if (s.kind === 'gate' && s.choices && s.choices.length && !s.rule) sub.push(`<div class="cv-sub">Choices: ${esc(s.choices.join(', or '))}</div>`);
  if (s.rule) sub.push(`<div class="cv-rule">${PG.rule}<span>From your rules</span>${lock ? '' : `<button class="cv-rm" data-pl="remove" data-id="${escRaw(s.id)}" aria-label="Remove this gate" title="${esc(s.rule)}">${X_ICON}<span>Remove</span></button>`}</div>`);
  if (lock) sub.push('<div class="cv-sub">Done, so it stays as it is.</div>');
  return `<li class="cv-s ${mark ? 'mk' : ''} ${open ? 'open' : ''} ${lock ? 'lock' : ''}" data-id="${escRaw(s.id)}">
<span class="cv-drag ${lock ? 'lock' : ''}" ${lock ? '' : 'title="Drag to reorder" aria-label="Drag to reorder"'}>${PG.drag}</span>
<span class="cv-n num">${n}</span>
<span class="pl-tag ${s.kind === 'gate' ? 'gate' : ''}">${KIND[s.kind]}</span>
<div class="cv-b"><div class="cv-t">${esc(s.text)}${mark ? `<span class="cv-mk">${mark === 'add' ? 'Added' : 'Updated'}</span>` : ''}</div>${sub.join('')}</div>
${lock ? '<span></span>' : `<button class="cv-c ${open ? 'on' : ''}" data-pl="comment" data-id="${escRaw(s.id)}" aria-label="Comment on step ${n}">${PG.cmt}</button>`}
${open ? `<div class="cv-cbox" data-plbox="comment"><textarea id="pl-ctext" rows="1" placeholder="What should change in this step?" aria-label="Comment on step ${n}">${esc(pl.cText)}</textarea>${plChips('comment')}<div class="cv-cbtns">${plAttach('comment')}<span style="flex: 1"></span><button class="btn sm" data-pl="comment-cancel">Cancel</button><button class="btn sm pri" data-pl="comment-add">Add comment</button></div></div>` : ''}
</li>`;
}

function plThreadHtml(d) {
  const qs = new Map(d.questions.map((q) => [q.id, q]));
  const out = [];
  for (const m of d.thread) {
    if (m.who === 'you') { out.push(`<div class="cv-me">${esc(m.text)}${plSentFiles(m.files)}</div>`); continue; }
    out.push(`<div class="cv-cl">${m.revised ? '<b>Revised.</b> ' : ''}${esc(m.text.replace(/^Revised\.\s*/i, ''))}</div>`);
    for (const id of m.questions || []) {
      const q = qs.get(id);
      if (!q) continue;
      out.push(`<div class="cv-q ${q.answer != null ? 'done' : ''}"><div class="cv-qt">${esc(q.text)}</div><div class="cv-qb">${q.options.map((o) => `<button class="btn sm ${q.answer === o ? 'pick' : ''}" data-pl="answer" data-q="${escRaw(q.id)}" data-o="${escRaw(o)}" ${d.busy ? 'disabled' : ''}>${q.answer === o ? PG.check : ''}${esc(o)}</button>`).join('')}</div></div>`);
    }
  }
  if (d.busy) out.push(`<div class="cv-work" role="status">${PG.now.replace('width="18" height="18"', 'width="14" height="14"')}<span>${jobWho(d.busy)} is ${d.busy.what === 'revise' ? 'revising' : 'drafting'} the plan, <span id="pl-secs" class="num">${secs(d.busy.since)}</span></span><button class="linkish" data-pl="halt">Stop</button></div>`);
  if (d.error) out.push(`<div class="cv-cl err" role="alert">${esc(d.error)}</div>`);
  return out.join('');
}

function plFootNote(d) {
  const open = d.questions.filter((q) => q.answer == null).length;
  if (d.busy) return `${jobWho(d.busy)} is ${d.busy.what === 'revise' ? 'revising' : 'drafting'} the plan.`;
  if (open) return `Answer the ${open === 1 ? 'question' : `${open} questions`} to start.`;
  if (pl.cFor) return `Add comment sends it to ${printWho()}, who revises the plan.`;
  return d.mode === 'change' ? 'Saved in the brief, and the session re-reads it.' : 'Saved in the brief when it starts, so it survives hand-offs.';
}

function plStartBtn(d, cls = '') {
  const can = d.steps.length && !d.busy && !d.questions.some((q) => q.answer == null);
  return `<button class="btn pri ${cls}" data-pl="start" ${can ? '' : 'disabled'}>${d.mode === 'change' ? 'Save the changes' : 'Looks right, start'}</button>`;
}

const plMic = (target, iconOnly = false) => `<button class="btn sm wr-mic ${pl.rec && pl.rec.target === target ? 'on' : ''}" data-pl="dictate" data-target="${target}" ${iconOnly ? 'aria-label="Dictate"' : ''}>${PG.mic}${iconOnly ? '' : (pl.rec && pl.rec.target === target ? 'Listening' : 'Dictate')}</button>`;

function plSheetHtml(p, d, phone) {
  const x = `<button class="x-btn" data-pl="close" aria-label="Close">${X_ICON}</button>`;
  const title = d && d.mode === 'change' ? `Change the plan for ${p.name}` : `New plan for ${p.name}`;
  if (!d) {
    // The goal box (or "Write the plan yourself").
    const own = pl.own;
    const box = own
      ? `<label class="wr-lbl" style="font-size: 14px" for="pl-goal">Your plan, in your words</label>
<div class="composer cv-goal own" data-plbox="goal"><textarea id="pl-goal" rows="6" placeholder="Research how other rhythm games show long notes. If most use a held trail, build the trail; if most use a ribbon, mock up both and ask me. Done when the gesture test passes and a screenshot shows it. Ask me before installing.">${esc(pl.ownText)}</textarea>${plChips('goal')}<div style="display: flex; align-items: center; gap: 6px">${plAttach('goal')}${plMic('pl-goal')}<span style="flex: 1"></span><button class="btn sm pri" data-pl="own">Turn into steps</button></div></div>
<div class="t3" style="font-size: 12px; line-height: 1.45">Say it however you like: "if this then that", "done when", "ask me before". ${printWho()} keeps your words and order, and asks back only where a step could go two ways.</div>`
      : `<label class="wr-lbl" style="font-size: 14px" for="pl-goal">What do you want done?</label>
<div class="composer cv-goal" data-plbox="goal"><textarea id="pl-goal" rows="2" placeholder="Make long notes on the paths feel good">${esc(pl.goal)}</textarea>${plChips('goal')}<div style="display: flex; align-items: center; gap: 6px">${plAttach('goal')}${plMic('pl-goal')}<span style="flex: 1"></span><button class="btn sm pri" data-pl="draft">Draft a plan</button></div></div>
<div class="t3" style="font-size: 12px; line-height: 1.45">A sentence is enough: the outcome you want. ${printWho()} reads the brief and your rules for the rest. Attach a file and say what it is for, like "I like this style".</div>`;
    const sub = `Say what you want; ${printWho()} drafts the plan and you go over it together. Nothing runs until you start it.`;
    const swap = `<button class="linkish cv-own" data-pl="${own ? 'goal-mode' : 'own-mode'}">${own ? `Let ${printWho()} draft it` : 'Write the plan yourself'}</button>`;
    if (phone) {
      return `<div class="strip pl-strip"><button class="pn-ib fg" data-pl="cancel" aria-label="Back">${PI.back}</button><span class="pn-ttl sm" style="flex: 1 1 auto">New plan</span><button class="btn sm" data-pl="cancel">Cancel</button></div>
<div class="body"><h1 style="margin: 0; font-size: 22px; font-weight: 700"><span class="pl-h-d">New plan</span><span class="pl-h-p">${esc(p.name)}</span></h1><div class="t3" style="font-size: 12px; line-height: 1.45">${esc(sub)}</div>${box}<div>${swap}</div></div>`;
    }
    return `<div class="modal-back" id="pl-back"><div class="modal cv-modal goal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
<div style="display: flex; align-items: center; gap: 10px; padding: 22px 24px 4px"><h2 style="margin: 0; font-size: 20px; font-weight: 700; flex: 1">${esc(title)}</h2>${x}</div>
<div class="t3" style="padding: 0 24px 16px; font-size: 12px; line-height: 1.45">${esc(sub)}</div>
<div style="padding: 0 24px 18px; display: flex; flex-direction: column; gap: 10px">${box}</div>
<div class="sheet-foot">${swap}<span style="flex: 1"></span><button class="btn" data-pl="cancel">Cancel</button></div></div></div>`;
  }
  const marks = Object.keys(d.marks || {}).length;
  const label = marks ? `Revised plan <span class="cv-diff"><i></i>${phone ? 'Changed' : 'Changed in this revision'}</span>` : `${d.mode === 'change' ? 'Plan' : 'Draft plan'} <span class="t3" style="font-weight: 500">${phone ? '' : 'Drag to reorder, or comment on a step'}</span>`;
  const steps = d.steps.length
    ? `<ol class="cv-list" id="pl-list">${d.steps.map((s, i) => plStepHtml(s, i + 1, d)).join('')}</ol>`
    : `<div class="cv-skel" aria-hidden="true"><i style="width: 70%"></i><i style="width: 52%"></i><i style="width: 64%"></i><i style="width: 40%"></i></div>`;
  const always = `<div class="wr-rule">${PG.lock}<span><b>Always on:</b> anything the plan doesn't foresee is a gate. ${projWho(p)} stops and asks.</span></div>`;
  const chatPh = marks || d.mode === 'change' ? 'Anything else to change? Say it here.' : 'Bigger changes: say them here.';
  if (phone) {
    return `<div class="strip pl-strip"><button class="pn-ib fg" data-pl="cancel" aria-label="Back">${PI.back}</button><span class="pn-ttl sm" style="flex: 1 1 auto">${d.mode === 'change' ? 'Change the plan' : 'New plan'}</span><button class="btn sm" data-pl="cancel">Cancel</button></div>
<div class="body ${pl.files.chat.length ? 'has-chips' : ''}"><div class="cv-thread">${plThreadHtml(d)}</div><div class="wr-lbl">${label}</div>${steps}${always}</div>
<div class="cv-pbar">${plChips('chat')}<div class="composer cv-chat" data-plbox="chat"><textarea id="pl-chat" rows="1" placeholder="${marks || d.mode === 'change' ? 'Anything else to change?' : 'Bigger changes: say them here'}" aria-label="Changes to the plan">${esc(pl.chat)}</textarea>${plAttach('chat', true)}${pl.chat.trim() ? `<button class="btn sm pri" data-pl="chat" ${d.busy ? 'disabled' : ''}>Send</button>` : plMic('pl-chat', true)}</div>
<div class="cv-pbtns">${d.questions.some((q) => q.answer == null) || d.busy ? `<span class="t2" style="font-size: 12.5px">${esc(plFootNote(d))}</span>` : '<button class="linkish cv-own" data-pl="own-restart">Write it yourself</button>'}${plStartBtn(d)}</div></div>`;
  }
  return `<div class="modal-back" id="pl-back"><div class="modal cv-modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
<div style="display: flex; align-items: center; gap: 10px; padding: 22px 24px 4px"><h2 style="margin: 0; font-size: 20px; font-weight: 700; flex: 1">${esc(title)}</h2>${x}</div>
<div class="cv-cols"><div class="cv-left"><div class="cv-thread">${plThreadHtml(d)}</div><div class="composer cv-chat" data-plbox="chat"><textarea id="pl-chat" rows="1" placeholder="${esc(chatPh)}" aria-label="Changes to the plan">${esc(pl.chat)}</textarea>${plChips('chat')}<div style="display: flex; align-items: center; gap: 6px">${plAttach('chat')}${plMic('pl-chat')}<span style="flex: 1"></span><button class="btn sm pri" data-pl="chat" ${d.busy ? 'disabled' : ''}>Send</button></div></div></div>
<div class="cv-right"><div class="wr-lbl">${label}</div>${steps}${always}</div></div>
<div class="sheet-foot">${d.mode === 'change' ? '<span></span>' : '<button class="linkish cv-own" data-pl="own-restart">Write the plan yourself</button>'}<span style="flex: 1"></span><span class="t2" style="font-size: 12.5px; line-height: 1.4; text-align: right; max-width: 380px">${esc(plFootNote(d))}</span>${plStartBtn(d)}</div></div></div>`;
}

// The phone's planning page leaves its pinned bar's height (it grows with chips and a longer line) and --dk-end
// (app.css) under its last words: the bar's height, kept on the page as --cv-pbar-h.
const plBarSize = typeof ResizeObserver === 'function' ? new ResizeObserver((es) => { for (const e of es) $('#plan-phone').style.setProperty('--cv-pbar-h', `${Math.ceil(e.target.getBoundingClientRect().height)}px`); }) : null;
function plBarWatch(host) {
  const b = host.querySelector('.cv-pbar');
  if (plBarSize) plBarSize.disconnect();
  if (!b) return;
  host.style.setProperty('--cv-pbar-h', `${Math.ceil(b.getBoundingClientRect().height)}px`);
  if (plBarSize) plBarSize.observe(b);
}

function drawPlanSheet(first = false) {
  const p = project(pl.pid);
  if (!p) { closePlanSheet(); return; }
  const phone = plPhone();
  const host = phone ? $('#plan-phone') : $('#modal');
  const other = phone ? $('#modal') : $('#plan-phone');
  const focus = document.activeElement && document.activeElement.id;
  const caret = focus && document.activeElement.selectionStart;
  const scroller = phone ? null : host.querySelector('.modal-back');
  const top = scroller ? scroller.scrollTop : 0;
  other.innerHTML = '';
  host.innerHTML = plSheetHtml(p, pl.draft, phone);
  if (phone) plBarWatch(host);
  const was = $('#mc').classList.contains('planning');
  $('#mc').classList.toggle('planning', phone);
  if (was !== phone) renderPhoneNav();
  const sc = phone ? null : host.querySelector('.modal-back');
  if (sc) sc.scrollTop = top;
  const f = focus && document.getElementById(focus);
  if (f && f.tagName === 'TEXTAREA') { f.focus(); try { f.setSelectionRange(caret, caret); } catch { /* fine */ } }
  else if (first) { const g = $('#pl-goal') || $('#pl-chat'); if (g && !phone) g.focus(); if (phone) window.scrollTo(0, 0); }
  clearInterval(pl.timer);
  pl.timer = pl.draft && pl.draft.busy ? setInterval(() => { const el = $('#pl-secs'); if (el && pl.draft && pl.draft.busy) el.textContent = secs(pl.draft.busy.since); }, 1000) : null;
}

async function plPost(act, body) {
  const say = toaster();
  try {
    const r = await post('/api/plan/' + act, { projectId: pl.pid, ...body });
    if (r.draft !== undefined && pl.pid) pl.draft = r.draft;
    return r;
  } catch (e) {
    say.error(e.message, 5000, true);
    return null;
  } finally {
    if (pl.pid) drawPlanSheet();
  }
}

async function plClick(e) {
  const say = toaster();
  const b = e.target.closest('[data-pl]');
  if (!b || b.disabled) return;
  const a = b.dataset.pl;
  const d = pl.draft;
  if (a === 'close') { closePlanSheet(); return; }
  if (a === 'cancel') {
    if (d && d.steps.length && !confirm('Throw this draft away?')) return;
    if (d) await post('/api/plan/discard', { projectId: pl.pid }).catch(() => {});
    closePlanSheet();
    return;
  }
  if (a === 'own-mode' || a === 'goal-mode') { pl.own = a === 'own-mode'; drawPlanSheet(true); return; }
  if (a === 'own-restart') {
    if (d && d.steps.length && !confirm('Start again from your own words? This draft is thrown away.')) return;
    await post('/api/plan/discard', { projectId: pl.pid }).catch(() => {});
    pl.draft = null; pl.own = true; drawPlanSheet(true); return;
  }
  if (a === 'unfile') { pl.files[b.dataset.box].splice(Number(b.dataset.k), 1); drawPlanSheet(); return; }
  if (a === 'draft' || a === 'own') {
    const text = ($('#pl-goal').value || '').trim();
    if (!text) { say.nudge(a === 'own' ? 'Write the plan first' : 'Say what you want done first'); return; }
    const files = plFilesFor('goal');
    if (!files) return;
    const r = await plPost(a, a === 'own' ? { text, files } : { goal: text, files });
    if (r) { pl.files.goal = []; drawPlanSheet(); }
    return;
  }
  if (a === 'answer') { await plPost('edit', { answer: { id: b.dataset.q, option: b.dataset.o } }); return; }
  if (a === 'remove') { await plPost('edit', { remove: b.dataset.id }); return; }
  if (a === 'comment') { pl.cFor = pl.cFor === b.dataset.id ? null : b.dataset.id; pl.cText = ''; pl.files.comment = []; drawPlanSheet(); const t = $('#pl-ctext'); if (t) t.focus(); return; }
  if (a === 'comment-cancel') { pl.cFor = null; pl.cText = ''; pl.files.comment = []; drawPlanSheet(); return; }
  if (a === 'comment-add') {
    const text = ($('#pl-ctext').value || '').trim();
    if (!text) { say.nudge(pl.files.comment.length ? 'Say what the file is for, like "I like this style"' : 'Write the comment first'); return; }
    const files = plFilesFor('comment');
    if (!files) return;
    const step = pl.cFor;
    const keep = { text, files: pl.files.comment };
    pl.cFor = null; pl.cText = ''; pl.files.comment = [];
    const r = await plPost('revise', { comment: { step, text, files } });
    if (!r) { pl.cFor = step; pl.cText = keep.text; pl.files.comment = keep.files; drawPlanSheet(); }
    return;
  }
  if (a === 'chat') {
    const text = ($('#pl-chat').value || '').trim();
    if (!text) { say.nudge(pl.files.chat.length ? 'Say what the file is for, like "I like this style"' : 'Say what to change first'); return; }
    const files = plFilesFor('chat');
    if (!files) return;
    const keep = pl.files.chat;
    pl.chat = ''; pl.files.chat = [];
    const r = await plPost('revise', { message: text, files });
    if (!r) { pl.files.chat = keep; drawPlanSheet(); }
    return;
  }
  if (a === 'halt') { await plPost('halt', {}); return; }
  if (a === 'dictate') { dictate(b.dataset.target); return; }
  if (a === 'start') {
    b.disabled = true;
    const p = project(pl.pid);
    const before = p ? p.sessions.map((x) => x.surfaceId) : [];
    const r = await plPost('start', {});
    if (r && r.ok) {
      if (p && r.via === 'revive') { const { s } = view(p); if (s) ui.selSession[p.id] = s.surfaceId; followStart(p.id, r, before); }
      closePlanSheet();
      render();
      say((r.briefStarted ? r.briefStarted + ' ' : '') + (d.mode === 'change' ? `Plan changed. ${p.name}'s session re-reads it.` : r.via === 'revive' ? `"${r.title}" is in the brief. A new session in ${p.name} reads it and starts.` : `"${r.title}" is in the brief and ${p.name}'s session has started it${r.delivered === 'now' ? '' : ', after its current step'}.`), 5000, true);
    }
  }
}

function plInput(e) {
  const t = e.target;
  if (t.id === 'pl-goal') { if (pl.own) pl.ownText = t.value; else pl.goal = t.value; }
  if (t.id === 'pl-chat') {
    const had = !!pl.chat.trim();
    pl.chat = t.value;
    // The phone bar swaps the mic for Send once there is text.
    if (plPhone() && had !== !!pl.chat.trim()) drawPlanSheet();
  }
  if (t.id === 'pl-ctext') pl.cText = t.value;
  if (t.tagName === 'TEXTAREA') { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 240) + 'px'; }
}

function plKey(e) {
  if (e.key === 'Escape') { if (pl.cFor) { pl.cFor = null; drawPlanSheet(); } else closePlanSheet(); return; }
  if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return;
  const id = e.target.id;
  const btn = id === 'pl-goal' ? $(pl.own ? '[data-pl="own"]' : '[data-pl="draft"]') : id === 'pl-chat' ? $('[data-pl="chat"]') : id === 'pl-ctext' ? $('[data-pl="comment-add"]') : null;
  if (btn) { e.preventDefault(); btn.click(); }
}

// Dictation through the browser's own speech recognition, where it has one.
function dictate(target) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (pl.rec) { const same = pl.rec.target === target; try { pl.rec.stop(); } catch { /* gone */ } pl.rec = null; drawPlanSheet(); if (same) return; }
  if (!SR) { nudge('This browser has no dictation here. Use the keyboard\'s own dictation key instead.'); return; }
  const r = new SR();
  r.lang = navigator.language || 'en-US';
  r.interimResults = false;
  r.continuous = true;
  r.target = target;
  r.onresult = (ev) => {
    const el = document.getElementById(target);
    let add = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) add += ev.results[i][0].transcript;
    if (!el || !add) return;
    el.value = (el.value ? el.value.replace(/\s*$/, ' ') : '') + add.trim();
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  r.onend = () => { if (pl.rec === r) { pl.rec = null; if (pl.pid) drawPlanSheet(); } };
  r.onerror = (ev) => { nudge(ev.error === 'not-allowed' ? 'The microphone is blocked for this page.' : 'Dictation stopped.'); };
  try { r.start(); pl.rec = r; drawPlanSheet(); } catch (e) { failed('Dictation did not start: ' + e.message); }
}

// Drag a step by its handle (pointer events, so it works with a finger too).
function plDragStart(e) {
  const h = e.target.closest('.cv-drag');
  if (!h || h.classList.contains('lock') || !pl.draft || pl.draft.busy) return;
  const li = h.closest('.cv-s');
  const list = li.parentElement;
  e.preventDefault();
  h.setPointerCapture(e.pointerId);
  li.classList.add('dragging');
  const y0 = e.clientY;
  const move = (ev) => {
    li.style.transform = `translateY(${ev.clientY - y0}px)`;
    const rows = [...list.children].filter((x) => x !== li);
    const before = rows.find((x) => { const r = x.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; });
    if (before && before.classList.contains('lock') && [...list.children].indexOf(before) < [...list.children].indexOf(li)) return;
    const shift = li.getBoundingClientRect().top;
    if (before) list.insertBefore(li, before); else list.appendChild(li);
    const moved = li.getBoundingClientRect().top - shift;
    if (moved) { const cur = Number((li.style.transform.match(/-?[\d.]+/) || [0])[0]); li.style.transform = `translateY(${cur - moved}px)`; }
  };
  const up = () => {
    h.removeEventListener('pointermove', move);
    h.removeEventListener('pointerup', up);
    h.removeEventListener('pointercancel', up);
    li.classList.remove('dragging');
    li.style.transform = '';
    const order = [...list.children].map((x) => x.dataset.id);
    if (order.join() !== pl.draft.steps.map((s) => s.id).join()) plPost('edit', { order });
  };
  h.addEventListener('pointermove', move);
  h.addEventListener('pointerup', up);
  h.addEventListener('pointercancel', up);
}

for (const id of ['modal', 'plan-phone']) {
  const el = document.getElementById(id);
  // Files: dropped on a box go with it; dropped elsewhere on the sheet, with
  // the open comment, else the chat box (the goal box before a draft).
  const boxOf = (e) => { const b = e.target.closest && e.target.closest('[data-plbox]'); return b ? b.dataset.plbox : pl.cFor ? 'comment' : pl.draft ? 'chat' : 'goal'; };
  const hasFiles = (e) => Array.from((e.dataTransfer && e.dataTransfer.types) || []).includes('Files');
  el.addEventListener('dragover', (e) => {
    if (!pl.pid || !hasFiles(e)) return;
    e.preventDefault();
    const b = e.target.closest('[data-plbox]');
    el.querySelectorAll('[data-plbox].over').forEach((x) => { if (x !== b) x.classList.remove('over'); });
    if (b) b.classList.add('over');
  });
  el.addEventListener('dragleave', (e) => { const b = e.target.closest && e.target.closest('[data-plbox]'); if (b && !b.contains(e.relatedTarget)) b.classList.remove('over'); });
  el.addEventListener('drop', (e) => {
    if (!pl.pid || !hasFiles(e)) return;
    e.preventDefault();
    el.querySelectorAll('[data-plbox].over').forEach((x) => x.classList.remove('over'));
    plAddFiles(boxOf(e), e.dataTransfer.files);
  });
  el.addEventListener('paste', (e) => {
    const box = pl.pid && PL_BOX[e.target.id];
    const fs = Array.from((e.clipboardData && e.clipboardData.files) || []);
    // A pasted path is plain text and goes through untouched.
    if (box && fs.length) { e.preventDefault(); plAddFiles(box, fs); }
  });
  el.addEventListener('change', (e) => {
    const box = pl.pid && e.target.dataset && e.target.dataset.plfile;
    if (!box) return;
    const fs = Array.from(e.target.files || []);
    e.target.value = '';
    plAddFiles(box, fs);
  });
  el.addEventListener('click', (e) => { if (pl.pid) plClick(e); });
  el.addEventListener('input', (e) => { if (pl.pid) plInput(e); });
  el.addEventListener('keydown', (e) => { if (pl.pid) plKey(e); });
  el.addEventListener('pointerdown', (e) => { if (pl.pid) plDragStart(e); });
  el.addEventListener('mousedown', (e) => { if (pl.pid && e.target.id === 'pl-back') closePlanSheet(); });
}
matchMedia('(max-width: 700px)').addEventListener('change', () => { if (pl.pid) drawPlanSheet(); });

// ------------------------------------------------------------ Sessions
// The top-bar memory readout and the Sessions page it opens (docs/SESSIONS.md,
// design: docs/design/CloseIdle.dc.html, variant C's page from A's readout).

const MEM_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3.5" y="3.5" width="9" height="9" rx="2"></rect><path d="M6 1.5v2M10 1.5v2M6 12.5v2M10 12.5v2M1.5 6h2M1.5 10h2M12.5 6h2M12.5 10h2"></path></svg>';
const MIX = [['you', 'Needs you', 'var(--you)'], ['work', 'Working', 'var(--work)'], ['wait', 'Waiting', 'var(--wait)'], ['idle', 'Idle', 'var(--idle)'], ['unmapped', 'Not mapped', 'var(--tx3)']];

// RSS in KB -> "849 MB" or "10.0 GB" (1024-based, like Activity Monitor).
function fmtMem(kb) {
  if (kb == null) return '';
  const mb = kb / 1024;
  return mb < 1000 ? Math.round(mb) + ' MB' : (mb / 1024).toFixed(1) + ' GB';
}
function plural(n, one, many) { return `${n} ${n === 1 ? one : many || one + 's'}`; }

// The top bar above a phone's width: the name, the tabs and the tools on one
// row when they fit; else the tabs take a row of their own under the name and
// the tools, as at phone width (an iPad upright, a narrow window), not the
// tools wrapped alone under the tabs.
function fitTop() {
  const top = document.querySelector('.mc-top');
  if (!top) return;
  top.classList.remove('views-row');
  if (matchMedia('(max-width: 700px)').matches || !top.getClientRects().length) return;
  const row = top.querySelector('.mc-title').getBoundingClientRect();
  const off = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.top >= row.bottom - 1 || r.bottom <= row.top + 1); };
  if (off(top.querySelector('.mc-tools')) || off($('#views'))) top.classList.add('views-row');
}
window.addEventListener('resize', fitTop);

function renderMemchip() {
  const v = ui.snap && ui.snap.sessions;
  const on = ui.view === 'sessions';
  // One readout, drawn twice: in the top bar's tools, and on its own line at
  // phone width (CSS shows one of the two).
  // Several machines: at phone width the line names this Mac and each
  // machine with its dot (connected or not), then the idle count.
  const ms = (ui.snap && ui.snap.machines) || [];
  for (const id of ['memchip', 'memchip-m']) {
    const b = document.getElementById(id);
    if (id === 'memchip-m' && ms.length) {
      b.hidden = false;
      b.classList.toggle('on', on);
      const dot = (ok) => `<span class="m-dot" style="background: ${ok ? 'var(--ok)' : 'var(--idle)'}"></span>`;
      b.title = `This Mac and ${plural(ms.length, 'machine')}${v && v.at ? `; ${v.idleCount} idle ${v.idleCount === 1 ? 'session' : 'sessions'}` : ''}`;
      b.setAttribute('aria-label', [`This Mac`, ...ms.map((m) => `${m.name} ${m.state === 'connected' ? 'connected' : 'not connected'}`)].join(', ') + (v && v.at ? `, ${v.idleCount} idle` : ''));
      setHtml(id, `${dot(true)}<span class="t2">This Mac</span>${ms.map((m) => `<span class="memchip-sep"></span>${dot(m.state === 'connected')}<span class="t2">${esc(m.name)}</span>`).join('')}${v && v.at ? `<span class="memchip-sep"></span><span class="num t3">${v.idleCount} idle</span>` : ''}`);
      continue;
    }
    if (!v || !v.at) { b.hidden = true; continue; }
    b.hidden = false;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    // "Sessions", not "Claude": Codex sessions count too
    // (docs/design/CodexStage2.dc.html, section 2, A).
    b.title = `Memory held by all ${plural(v.count, 'session')}. ${v.idleCount === 1 ? '1 is' : v.idleCount + ' are'} idle and can be closed.`;
    b.setAttribute('aria-label', `Sessions: they use ${fmtMem(v.totalKb)}, ${v.idleCount} idle`);
    setHtml(id, `${MEM_ICON}<span class="t2">Sessions</span><span class="num" style="font-weight: 600">${esc(fmtMem(v.totalKb))}</span><span class="memchip-sep"></span><span class="num t3">${v.idleCount} idle</span>`);
  }
}

function isTicked(r) {
  if (!r.closable || !r.sessionId) return false;
  const k = ui.tick[r.sessionId];
  return k != null ? k : r.group === 'handed' || r.group === 'idle';
}

function idleWord(r) {
  const d = parseT(r.since);
  if (!d) return '';
  return (r.group === 'handed' ? 'handed off ' : '') + rel(d);
}

function crow(r) {
  const on = isTicked(r);
  const can = r.closable && !!r.sessionId;
  const tag = r.tag === 'draft' ? '<span class="crow-tag">Half-typed reply</span>'
    : r.tag === 'asked' ? '<span class="crow-tag">Asked you a question</span>' : '';
  const blocked = !can ? `<span class="crow-tag muted" title="${esc(r.blocked || '')}">${esc(/^(Outside|In) \S+$/.test(r.blocked || '') ? r.blocked : 'Cannot close')}</span>` : '';
  const tip = r.folder || '';
  return `<label class="crow ${can ? '' : 'nohover'}" title="${esc(tip)}">
<input type="checkbox" class="sr-only" data-tick="${escRaw(r.sessionId || 'pid-' + r.pid)}" ${on ? 'checked' : ''} ${can ? '' : 'disabled'} aria-label="${esc(`${r.label}: ${r.line}, idle ${idleWord(r)}, ${fmtMem(r.memKb)}${can ? '' : '. ' + (r.blocked || 'Cannot be closed')}`)}">
<span class="tick ${on ? 'on' : ''} ${can ? '' : 'off'}" aria-hidden="true"><svg width="10" height="10" viewBox="0 0 10 10"><path d="${on ? CHECK : ''}" stroke="#FFFFFF" stroke-width="2" fill="none"></path></svg></span>
<span class="crow-p ${r.isFolder ? 'folder' : ''}" title="${esc(r.isFolder ? 'Folder outside any project: ' + (r.folder || '') : r.label)}">${esc(r.label)}</span>
<span class="crow-t">${esc(r.line)}</span>${tag}${blocked}${asTag(r.assistant)}
<span class="crow-i num">${esc(idleWord(r))}</span>
<span class="crow-m num">${esc(fmtMem(r.memKb))}</span></label>`;
}

function sessCard(title, sub, body) {
  return `<div class="card" style="overflow: hidden"><h3 class="card-h ch-s"><span style="flex: 1">${title}</span><span class="t2 num" style="font-weight: 500; font-size: 12px">${sub}</span></h3>${body}</div>`;
}
function countMem(rows) { return `${plural(rows.length, 'session')}, ${fmtMem(rows.reduce((n, r) => n + r.memKb, 0))}`; }

function renderSessions() {
  buildView('sessions', `<div class="view" id="sessions-view">
<div style="display: flex; align-items: flex-end; gap: 16px; flex-wrap: wrap" id="s-head"></div>
<div id="s-result"></div>
<div style="display: flex; flex-direction: column; gap: 8px" id="s-meter"></div>
<div class="t3" style="font-size: 12px; line-height: 1.45" id="s-rule"></div>
<div class="cols" style="gap: 16px"><div class="col-l" style="gap: 12px; flex-basis: 560px" id="s-left"></div><div class="col-r" style="gap: 12px" id="s-right"></div></div>
</div>`);
  const v = ui.snap.sessions;
  if (!v || !v.at) {
    setHtml('s-head', `<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px"><h1>Sessions</h1><div class="t2" style="font-size: 13px">${v && v.error ? esc('Could not read the claude processes: ' + v.error) : 'Reading the claude processes...'}</div></div>`);
    return;
  }
  const rows = v.rows;
  const ticked = rows.filter(isTicked);
  const tickKb = ticked.reduce((n, r) => n + r.memKb, 0);
  const busy = ui.closingNow || v.closing;
  const btn = busy ? 'Closing...' : ticked.length ? `Close ${plural(ticked.length, 'session')}, frees ${fmtMem(tickKb)}` : 'Nothing ticked';
  setHtml('s-head', `<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px"><h1>Sessions</h1><div class="t2" style="font-size: 13px">${plural(v.count, 'session')} ${v.count === 1 ? 'holds' : 'hold'} <b class="num" style="color: var(--tx)">${esc(fmtMem(v.totalKb))}</b> of memory. Read from each process every minute.</div></div><button class="btn pri" id="close-idle" ${!ticked.length || busy ? 'disabled' : ''}>${esc(btn)}</button>`);

  const res = v.result;
  let rh = '';
  if (res) {
    if (res.closed) rh += `<div style="font-size: 13px; color: var(--ok); font-weight: 600">Closed ${plural(res.closed, 'session')} and freed ${esc(fmtMem(res.freedKb))}. The sessions now hold ${esc(fmtMem(res.nowKb))}.</div>`;
    for (const f of res.failed || []) rh += `<div class="err-line">Left open: ${esc(f.label)}. ${esc(f.error)}</div>`;
  }
  setHtml('s-result', rh ? `<div style="display: flex; flex-direction: column; gap: 4px">${rh}</div>` : '');

  const by = {};
  for (const r of rows) by[r.mix] = (by[r.mix] || 0) + r.memKb;
  const parts = MIX.filter(([k]) => by[k]);
  setHtml('s-meter', `<div class="mbar" style="height: 8px" role="img" aria-label="${esc(parts.map(([k, w]) => `${w} ${fmtMem(by[k])}`).join(', '))}">${parts.map(([k, , c]) => `<span style="flex: ${by[k]}; background: ${c}"></span>`).join('')}</div>
<div class="legend">${parts.map(([k, w, c]) => `<span><i style="background: ${c}"></i>${w} <span class="num">${esc(fmtMem(by[k]))}</span></span>`).join('')}</div>`);

  setHtml('s-rule', `Listed when there has been no hook activity for ${v.idleHours} h, nothing is mid-turn, and no background task or loop is running. A session that has handed off is listed at any age. Ends Claude in each tab and keeps the transcript. Recently closed can reopen any of them.`);

  const byAge = (a, b) => oldestFirst(a.since, b.since) || b.memKb - a.memKb;
  const handed = rows.filter((r) => r.group === 'handed').sort(byAge);
  const idle = rows.filter((r) => r.group === 'idle').sort((a, b) => b.memKb - a.memKb);
  const left = rows.filter((r) => r.group === 'left').sort((a, b) => b.memKb - a.memKb);
  let lh = '';
  if (handed.length) lh += sessCard('Handed off', countMem(handed), handed.map(crow).join(''));
  if (idle.length) lh += sessCard(`No activity for ${v.idleHours} h or more`, countMem(idle), idle.map(crow).join(''));
  if (left.length) lh += sessCard('Left for you', countMem(left), left.map(crow).join(''));
  if (!lh) lh = sessCard('Nothing idle', '', `<div class="card-r t2" style="font-size: 12.5px; line-height: 1.45">No session has been quiet for ${v.idleHours} h or more. They show up here once one has.</div>`);
  setHtml('s-left', lh);

  // In use, then the ones not in a project in a card of their own
  // (docs/design/CodexStage2.dc.html, section 2, A), each with its tag.
  const byMix = (a, b) => ORDER.indexOf(a.mix) - ORDER.indexOf(b.mix) || b.memKb - a.memKb;
  const use = rows.filter((r) => r.group === 'use' && !r.unowned).sort(byMix);
  const useUn = rows.filter((r) => r.group === 'use' && r.unowned).sort(byMix);
  const useRow = (r) => `<div class="card-r" style="gap: 10px" title="${esc(r.folder || '')}">${stateIcon(ST[r.mix] || ST.idle)}<span class="ell" style="flex: 1"><b style="${r.unowned ? 'font-weight: 500; color: var(--tx2)' : 'font-weight: 600'}">${esc(r.label)}</b> <span class="t2">${esc(r.line)}</span></span>${asTag(r.assistant)}<span class="num" style="font-size: 12px; white-space: nowrap">${esc(fmtMem(r.memKb))}</span></div>`;
  let rh2 = sessCard('In use', use.length ? countMem(use) : 'None', use.length ? use.map(useRow).join('')
    : `<div class="card-r t2" style="font-size: 12.5px">${useUn.length ? 'Every session in a project is idle.' : 'Every session is idle.'}</div>`);
  if (useUn.length) rh2 += sessCard('Not in a project', countMem(useUn), useUn.map(useRow).join(''));
  const un = rows.filter((r) => r.group === 'unmapped');
  if (un.length) {
    rh2 += sessCard('Not mapped', countMem(un), un.map((r) => `<div class="card-r" style="gap: 10px" title="${esc(r.folder || '')}"><span class="ell" style="flex: 1"><b style="font-weight: 500; color: var(--tx2)">${esc(r.label)}</b> <span class="t3">pid ${r.pid}, no session found, so it is not closed from here</span></span><span class="num" style="font-size: 12px; white-space: nowrap">${esc(fmtMem(r.memKb))}</span></div>`).join(''));
  }
  const closed = v.closed || [];
  const shown = ui.closedAll ? closed : closed.slice(0, 6);
  const ago = (iso) => { const d = parseT(iso); return d ? (rel(d) === 'now' ? 'closed just now' : `closed ${rel(d)} ago`) : ''; };
  const rc = closed.length
    ? shown.map((c) => `<div class="card-r" style="gap: 10px"><span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px"><span style="display: flex; align-items: baseline; gap: 8px; min-width: 0"><b class="ell" style="font-weight: 600">${esc(c.label || c.project || 'Session')}</b><span class="num t3" style="font-size: 12px; white-space: nowrap">${esc(ago(c.closedAt))}</span><span class="num t3" style="font-size: 12px; white-space: nowrap; margin-left: auto">${esc(fmtMem(c.memKb))}</span></span><span class="t2 ell" style="font-size: 12px">${esc(c.lastLine || '')}</span></span><button class="btn sm" data-reopen="${escRaw(c.id)}" aria-label="${esc('Reopen ' + (c.label || 'session'))}">Reopen</button></div>`).join('')
      + (closed.length > 6 ? `<div class="card-r t2" style="font-size: 12px"><span style="flex: 1">${ui.closedAll ? '' : closed.length - 6 + ' more'}</span><button class="linkish" data-closed-all="1" style="color: var(--work); font-size: 12px">${ui.closedAll ? 'Show fewer' : 'Show all'}</button></div>` : '')
    : '<div class="card-r t2" style="font-size: 12.5px; line-height: 1.45">Closed sessions land here with a Reopen button.</div>';
  rh2 += sessCard('Recently closed', closed.length ? `${plural(closed.length, 'session')}, kept for 14 days` : 'None yet', rc);
  if (closed.length) rh2 += '<div class="t3" style="font-size: 12px; line-height: 1.45">Reopen runs <span class="mono">claude --resume &lt;id&gt;</span> in a new tab, in the same workspace and folder.</div>';
  setHtml('s-right', rh2);
}

async function closeIdle() {
  const say = toaster();
  const v = ui.snap && ui.snap.sessions;
  if (!v || ui.closingNow) return;
  const ids = v.rows.filter(isTicked).map((r) => r.sessionId);
  if (!ids.length) return;
  ui.closingNow = true;
  render();
  try {
    const r = await post('/api/sessions/close', { ids });
    ui.tick = {};
    if (!r.closed && r.failed && r.failed.length) say.error('Nothing was closed. Each one says why.');
  } catch (e) {
    say.error(e.message);
  } finally {
    ui.closingNow = false;
    render();
  }
}

async function reopenClosed(id, btn) {
  const say = toaster();
  btn.disabled = true;
  try {
    const r = await post('/api/sessions/reopen', { id });
    say(`Reopened ${r.label || 'the session'} in a new tab in ${r.same ? r.workspace || r.workspaceRef : 'the workspace cmux shows now'}.`);
  } catch (e) {
    say.error(e.message);
    btn.disabled = false;
  }
}

// ------------------------------------------------------------ alerts

// For screen readers only. Notifications come from the server (the bell,
// server/desktop.mjs), never from the page, so there are never two.
function announce(prev, snap) {
  const fresh = snap.projects.filter((p) => p.state === 'you' && prev[p.id] && prev[p.id] !== 'you');
  if (!fresh.length) return;
  $('#announce').textContent = fresh.map((p) => `${p.name} needs you`).join('. ');
}

// The bell: Mac notifications on or off, stored on the server
// (alerts.json "desktop"), on unless turned off.
const BELL_ON = 'Mac notifications on: a question, a hand-back, a permission prompt or a plan gate';
function paintBell() {
  const d = ui.snap && ui.snap.alerts && ui.snap.alerts.desktop;
  const on = ui.bellBusy != null ? ui.bellBusy : !d || d.enabled !== false;
  const b = $('#alerts');
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? 'Mac notifications on' : 'Mac notifications off');
  b.title = on ? BELL_ON : 'Mac notifications off';
  b.classList.toggle('bell-off', !on);
}

// ------------------------------------------------------------ wiring

function render() {
  if (!ui.snap) return;
  if (lv.full && ui.view !== 'projects') closeFull({ back: false });
  const you = ui.snap.projects.filter((p) => p.state === 'you').length;
  document.title = (you ? `(${you}) ` : '') + 'Ravenry';
  layoutNow();
  renderViews();
  renderPhoneNav();
  renderPad();
  renderMemchip();
  fitTop();
  paintBell();
  followNew();
  if (ui.openPending) { ui.openPending = false; applyOpenOn(); }
  if (ui.wantChat) queueMicrotask(wantChatNow);
  if (dk.sheet || document.getElementById('pp-ss-host')) queueMicrotask(renderSessionSheet);
  if (!ui.sel || !project(ui.sel)) {
    const ps = ui.snap.projects;
    const first = ORDER.map((k) => ps.filter((p) => p.state === k)).find((a) => a.length);
    ui.sel = first ? first.slice().sort((a, b) => newestFirst(a.since, b.since))[0].id : null;
  }
  renderList();
  renderRestart();
  renderProjectChips();
  // Another view than the Desk: every call looked at there is left (Seen, still waiting).
  if (ui.view !== 'desk') deskWhere('');
  if (ui.view === 'objectives') renderObjectives();
  else if (ui.view === 'ideas') renderIdeas();
  else if (ui.view === 'rules') renderRules();
  else if (ui.view === 'ship') renderShip();
  else if (ui.view === 'sessions') renderSessions();
  else if (ui.view.startsWith('page/')) renderPageView();
  else if (ui.view === 'pages') renderPagesList();
  else if (ui.view === 'more') renderMore();
  else if (ui.view === 'search') renderSearch();
  else if (ui.view === 'desk') { renderDesk(); deskChatTick(); deskTraceTick(); deskLiveTick(); }
  else if (ui.view === 'plan') renderPlanPage();
  else if (!deskNav()) renderSheet();
  // All N: the projects' list (the chips and the idle sheet), with no project's old view under it.
  $('#mc').classList.toggle('all-n', phoneNav() && ui.view === 'projects');
  // The Live screen on a phone: Select All (and a hold's handles) reach only the screen's text (TERM-028).
  document.documentElement.classList.toggle('ls-lock', phoneNav() && ui.view === 'desk' && !!dk.live);
  psAfterRender();
  noteProgramSeen();
}

// A program's Done or Failed the person opened (SESS-056): its row stays
// while it is the one shown, and is seen (POST /api/program/seen) once the
// person moves on to another session, project or view; the hub then takes
// it off the board, and the project is back to its own state.
let progShown = null; // { pid, surfaceId } of the held program on screen
function noteProgramSeen() {
  const p = ui.view === 'projects' && !deskNav() && document.visibilityState !== 'hidden' ? project(ui.sel) : null;
  const s = p && !p.cpOnly ? view(p).s : null;
  const now = s && s.program && s.program.held ? { pid: p.id, surfaceId: s.surfaceId } : null;
  const was = progShown;
  progShown = now;
  if (was && (!now || now.pid !== was.pid || now.surfaceId !== was.surfaceId)) {
    const q = project(was.pid);
    const still = q && q.sessions.find((x) => x.surfaceId === was.surfaceId && x.program && x.program.held);
    if (still) post('/api/program/seen', { projectId: was.pid, surfaceId: was.surfaceId }).catch(() => {});
  }
}

function select(id) {
  // The phone's planning page stands in for the project; picking another
  // project leaves it (the draft is kept).
  if (pl.pid && pl.pid !== id) closePlanSheet();
  if (deskNav()) { openProjectPage(id); return; }
  ui.openPending = false;
  notePick(id);
  if (ui.view !== 'projects') { ui.sel = id; setView('projects'); return; }
  if (ui.sel === id) return;
  ui.sel = id;
  history.replaceState(null, '', '#' + encodeURIComponent(id));
  render();
  // At phone width the detail sits right under the chips and replaces the
  // one before it in place; only when the chips have scrolled away does the
  // page go back up so the new project starts at its header.
  if (window.matchMedia('(max-width: 700px)').matches && $('#pchips').getBoundingClientRect().top < 0) window.scrollTo(0, 0);
}

// Light, Dark, or Auto (the system's, followed as it changes: the phone's menu).
function applyTheme(choice) {
  ui.themeChoice = choice;
  const theme = choice === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : choice;
  ui.theme = theme;
  $('#mc').classList.toggle('light', theme === 'light');
  document.body.classList.toggle('light', theme === 'light');
  document.documentElement.style.colorScheme = theme;
}
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (ui.themeChoice === 'auto') { applyTheme('auto'); renderPhoneNav(); } });

document.addEventListener('click', (e) => {
  const row = e.target.closest('.row[data-id], .pchip[data-id]');
  if (row) { if (row.closest('#idle-sheet')) closeIdleSheet({ focus: false }); select(row.dataset.id); return; }
  if (e.target.closest('[data-usage-open]')) { openUsageSheet(); return; }
  if (e.target.closest('[data-usage-close]')) { closeUsageSheet(); return; }
  if (e.target.closest('[data-idle-open]')) { if (ui.idleOpen) closeIdleSheet(); else openIdleSheet(); return; }
  if (e.target.closest('[data-idle-close]')) { closeIdleSheet(); return; }
  const v = e.target.closest('[data-view]');
  if (v) { setView(v.dataset.view); return; }
  const g = e.target.closest('[data-goto]');
  if (g) { select(g.dataset.goto); return; }
  const cp = e.target.closest('[data-copy]');
  if (cp) { lvCopyText(cp.dataset.copy).then((ok) => { if (!ok) throw new Error('copy'); }).then(() => toast(cp.dataset.copyMsg || `Copied. Paste it into a session's prompt in ${boardTerm()} when you decide.`), () => failed(cp.dataset.copyMsg ? 'Copy did not work. The path is ' + cp.dataset.copy : 'Copy did not work; select the line instead')); return; }
  if (e.target.closest('#memchip, #memchip-m')) { if (ui.view !== 'sessions') ui.pnBack = ui.view; setView('sessions'); return; }
  const ro = e.target.closest('[data-reopen]');
  if (ro) { reopenClosed(ro.dataset.reopen, ro); return; }
  if (e.target.closest('#close-idle')) { closeIdle(); return; }
  if (e.target.closest('[data-closed-all]')) { ui.closedAll = !ui.closedAll; render(); return; }
  const pab = e.target.closest('[data-pas]');
  if (pab) { pasChange(pab.dataset.pid, pab.dataset.pas); return; }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  const act = a.dataset.act;
  if (act === 'revive') { revive(a.dataset.pid); return; }
  if (act === 'plan-new') { openPlanSheet(a.dataset.pid); return; }
  // A plan is its piece of work (step 6): the project's page.
  if (act === 'plan-open') { setView(`desk/project/${a.dataset.pid}`); return; }
  if (act === 'plan-change') { openPlanSheet(a.dataset.pid, { change: true }); return; }
  if (act === 'plan-pause' || act === 'plan-stop' || act === 'plan-resume' || act === 'plan-confirm' || act === 'plan-reopen') { planAct(a.dataset.pid, act.slice(5)); return; }
  if (act === 'plan-choice') { const p = project(ui.sel); const c = p && p.planGate && p.planGate.choices[Number(a.dataset.k)]; if (c) planAnswer({ choice: c }); return; }
  if (act === 'ho-whole') { ui.hoWhole = ui.hoWhole === a.dataset.k ? null : a.dataset.k; render(); return; }
  if (act === 'write-brief') { openModal({ mode: 'brief', projectId: a.dataset.pid }); return; }
  if (act === 'quick') sendQuick(Number(a.dataset.k));
  if (act === 'cp-choice') { const c = ((ui.snap && ui.snap.checkpoints) || []).find((x) => x.id === a.dataset.cp); const o = c && (c.options || [])[Number(a.dataset.k)]; if (o != null) answerCp(a.dataset.cp, { choice: Number(a.dataset.k) }, `Sent "${o}"`); return; }
  // Pressed again after an answer that did not go (the phone's Face ID or fingerprint not confirmed, the Mac away).
  if (act === 'cp-run') { a.disabled = true; void answerCp(a.dataset.cp, { approve: true }, 'Allowed: it runs now').then((ok) => { if (!ok) a.disabled = false; }); return; }
  if (act === 'cp-refuse') { a.disabled = true; void answerCp(a.dataset.cp, { decline: true }, 'Refused: nothing ran').then((ok) => { if (!ok) a.disabled = false; }); return; }
  if (act === 'cp-open') { if (window.ravenryApp) window.ravenryApp.openCheckpoint(a.dataset.cp); return; }
  if (act === 'lv-key') { pressKey(a.dataset.key); return; }
  if (act === 'open') openInCmux(a.dataset.pid, a.dataset.sf);
  if (act === 'handoff') handoffNow(a.dataset.pid, a.dataset.sf);
  if (act === 'handoff-start') handoffStart(a.dataset.pid, a.dataset.sf);
  if (act === 'handoff-copy') handoffCopy(a.dataset.pid, a.dataset.sf);
  if (act === 'session') {
    ui.selSession[ui.sel] = a.dataset.surface;
    notePick(ui.sel, a.dataset.surface);
    // Picked while a new session was starting: theirs, not moved again.
    delete ui.follow[ui.sel];
    // Chose a session that already handed off: keep it chosen.
    const cs = (project(ui.sel) || { sessions: [] }).sessions.find((x) => x.surfaceId === a.dataset.surface);
    if (cs && cs.handed) handedMoved.add(cs.surfaceId);
    render();
  }
  if (act === 'unfile') { const fs = ui.files[ui.sel] || []; fs.splice(Number(a.dataset.k), 1); renderChips(ui.sel); }
  if (act === 'open-folder') openFolder(a.dataset.pid);
});

// The folder path in a project's header: Finder opens it on the Mac.
async function openFolder(pid) {
  const say = toaster();
  try { await post('/api/project/open-folder', { projectId: pid }); } catch (e) { say.error(e.message, 4500); }
}

gallery = createGallery({ $, esc, escRaw, post, toast: failed, project, ui, serverNow, phone: LV_PHONE, checkpoint: (id) => ((ui.snap && ui.snap.checkpoints) || []).find((c) => c && c.id === id) || null });

// Sessions page: a tick changed.
document.addEventListener('change', (e) => {
  const pm = e.target.closest('[data-pm-pid]');
  if (pm) { pmChange(pm.dataset.pmPid, pm.dataset.pmKind, pm.value); return; }
  const cb = e.target.closest('[data-tick]');
  if (!cb) return;
  ui.tick[cb.dataset.tick] = cb.checked;
  render();
  const again = document.querySelector(`[data-tick="${CSS.escape(cb.dataset.tick)}"]`);
  if (again) again.focus();
});

// Arrow keys move through the project list.
$('#list').addEventListener('keydown', (e) => {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const rows = Array.from(document.querySelectorAll('#list .row'));
  const i = rows.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
  select(rows[j].dataset.id);
  const el = document.querySelector(`.row[data-id="${CSS.escape(rows[j].dataset.id)}"]`);
  if (el) el.focus();
});

$('#new-project').addEventListener('click', () => openModal({ mode: 'new' }));
$('#theme').addEventListener('click', () => { const t = ui.theme === 'light' ? 'dark' : 'light'; applyTheme(t); store.set('theme', t); });
$('#alerts').addEventListener('click', async () => {
  const say = toaster();
  if (ui.bellBusy != null) return;
  const on = $('#alerts').getAttribute('aria-pressed') !== 'true';
  ui.bellBusy = on;
  paintBell();
  try {
    const r = await post('/api/alerts/desktop', { enabled: on });
    if (ui.snap) ui.snap.alerts = { ...(ui.snap.alerts || {}), ...r };
    if (pa.status) pa.status = { ...pa.status, desktop: r.desktop };
    say(on ? 'Mac notifications on. One comes up when a project needs you.' : 'Mac notifications off');
  } catch (e) { say.error(e.message); }
  ui.bellBusy = null;
  paintBell();
  if (hs.open) paPaintCard();
});

// ------------------------------------------------------------ phone access
// docs/design/PhoneQR.dc.html, variant A: the phone button (the Mac only)
// drops a card with the QR code a phone scans to open this board.

const PHONE_OFF = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2.5 8.8a14 14 0 0 1 19 0"></path><path d="M5.6 12.1a9.5 9.5 0 0 1 12.8 0"></path><path d="M8.8 15.3a5 5 0 0 1 6.4 0"></path><circle cx="12" cy="18.6" r="0.9" fill="currentColor"></circle><path d="M3.5 3.5l17 17"></path></svg>';
const phoneUi = { open: false, card: null, timer: null, busy: false };

function phonesLine(n) { return `${n} phone${n === 1 ? '' : 's'} signed in`; }

function phoneCardHtml(c) {
  const ok = !!c.address;
  return `<div class="qr-pop" id="phone-pop" role="dialog" aria-label="Open on your phone"><span class="qr-caret" aria-hidden="true"></span>
<div class="qr-head">Open on your phone</div>
<div class="qr-body">
${ok ? `<div class="qr-tile">${c.svg}</div>` : `<div class="qr-tile off">${PHONE_OFF}</div>`}
<div class="qr-line${ok ? '' : ' warn'}">${ok ? 'Scan with your phone on the same Wi-Fi' : 'Not on Wi-Fi, so phones can\'t reach the board'}</div>
<div class="qr-addr mono">${ok ? esc(c.address) + '••••••••' : 'No network address'}</div>
</div>
<div class="qr-foot"><div class="qr-foot-r"><span class="num" id="phone-count" style="flex: 1">${phonesLine(c.phones)}</span><button class="btn sm" id="phone-newkey"${phoneUi.busy ? ' disabled' : ''}>New key</button></div><div class="qr-hint">New key signs every phone out.</div></div>
</div>`;
}

function drawPhoneCard(c) {
  const anchor = $('#phone-anchor');
  const same = phoneUi.card && phoneUi.card.address === c.address && phoneUi.card.svg === c.svg;
  phoneUi.card = c;
  const pop = $('#phone-pop');
  if (pop && same) { $('#phone-count').textContent = phonesLine(c.phones); return; }
  if (pop) pop.remove();
  anchor.insertAdjacentHTML('beforeend', phoneCardHtml(c));
}

async function refreshPhoneCard() {
  const say = toaster();
  try {
    const c = await getJson('/api/phone');
    if (phoneUi.open) drawPhoneCard(c);
  } catch (e) { if (phoneUi.open) { closePhoneCard(); say.error(e.message); } }
}

async function openPhoneCard() {
  if (hs.open) closeHs();
  phoneUi.open = true;
  $('#phone').classList.add('open');
  $('#phone').setAttribute('aria-expanded', 'true');
  await refreshPhoneCard();
  // The count follows a phone signing in while the card is open.
  clearInterval(phoneUi.timer);
  phoneUi.timer = setInterval(() => { if (phoneUi.open) refreshPhoneCard(); }, 2000);
}

function closePhoneCard() {
  phoneUi.open = false;
  clearInterval(phoneUi.timer);
  const pop = $('#phone-pop');
  if (pop) pop.remove();
  const b = $('#phone');
  if (b) { b.classList.remove('open'); b.setAttribute('aria-expanded', 'false'); }
}

async function newPhoneKey() {
  const say = toaster();
  phoneUi.busy = true;
  const b = $('#phone-newkey');
  if (b) b.disabled = true;
  try {
    const c = await post('/api/phone/new-key', {});
    phoneUi.card = null;
    if (phoneUi.open) drawPhoneCard(c);
  } catch (e) { say.error(e.message); }
  phoneUi.busy = false;
  const b2 = $('#phone-newkey');
  if (b2) b2.disabled = false;
}

$('#phone').addEventListener('click', () => { if (phoneUi.open) closePhoneCard(); else openPhoneCard(); });
document.addEventListener('click', (e) => {
  if (!phoneUi.open) return;
  if (e.target.closest('#phone-newkey')) { newPhoneKey(); return; }
  if (!e.target.closest('#phone-anchor')) closePhoneCard();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && phoneUi.open) { closePhoneCard(); $('#phone').focus(); }
  if (e.key === 'Escape' && ui.idleOpen) closeIdleSheet();
});

// ------------------------------------------------------------ settings
// docs/design/HandoffSettings.dc.html, variant A: the top-bar gear drops a
// card that edits the hand-off settings of every project, plus the on/off
// switch asked for after the mockup, for anyone who wants no hand-off at
// all. Every change saves at once
// through /api/settings/handoff; a failed save says why and puts the
// control back to the stored value.

const HS = { MIN: 10, MAX: 95, GAP: 5, STEP: 5 };
const HS_KEYS = ['handoffEnabled', 'handoffThreshold', 'handoffCeiling', 'contextWindow', 'handoffAutoStart'];
const hs = { open: false, stored: null, cur: null, foot: 'idle', err: '', saving: false, again: false, drag: null, lastTouch: 0 };
const HS_CHECK = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// The board's hand-off settings, from the live snapshot (defaults until the first one).
function handoffCfg() {
  const s = (ui.snap && ui.snap.settings) || {};
  return {
    enabled: s.handoffEnabled !== false,
    threshold: Number(s.handoffThreshold) || 50,
    ceiling: Number(s.handoffCeiling) || 70,
  };
}

function hsTok(n) { return n >= 1e6 ? +(n / 1e6).toFixed(2) + 'M' : Math.round(n / 1000) + 'k'; }
const hsUp = (v) => Math.floor(v / HS.STEP) * HS.STEP + HS.STEP;
const hsDown = (v) => Math.ceil(v / HS.STEP) * HS.STEP - HS.STEP;
// Neither value pushes the other: each stops HS.GAP points from the other.
function hsLimits(c) {
  const t = c.handoffThreshold, k = c.handoffCeiling;
  return {
    tMinusOff: hsDown(t) < HS.MIN, tPlusOff: hsUp(t) > k - HS.GAP,
    cMinusOff: hsDown(k) < t + HS.GAP, cPlusOff: hsUp(k) > HS.MAX,
  };
}

function hsStep(k, label) {
  return `<span class="hs-step" role="group" aria-label="${label}"><button class="hs-sb" data-hs="${k}-" aria-label="Lower the ${label}">&#8722;</button><span class="hs-sv num" id="hs-${k}-v"></span><button class="hs-sb" data-hs="${k}+" aria-label="Raise the ${label}">+</button></span>`;
}
function hsSwitch(id) {
  return `<button class="hs-sw" role="switch" id="${id}" aria-labelledby="${id}-l" aria-checked="false"><span></span></button>`;
}

// docs/design/CodexStage2.dc.html, section 3, variant A: an Assistant
// section first, "Start new sessions with" and a switch of every assistant
// the hub lists (short labels, Claude and Codex, so it takes less space),
// saved through /api/settings/assistant.
const AS_HINT = 'New project, New session and Revive start it; Plans and Ideas run on it. A project set to the other one, and work carried on (a hand-off, Revive), keep theirs.';
const asView = () => (ui.snap && ui.snap.assistants) || { startWith: 'claude' };
// Who a line names: the assistant Plans, Ideas and rule suggestions run on
// (assistants.print), the one a running job started on (its `who`; none was
// Claude), and a project's own (the one its next session starts).
const printWho = () => asShort(asView().print);
const jobWho = (j) => asShort(j && j.who);
const projWho = (p) => asShort(p && p.assistant);

// A project's own assistant for its NEW sessions (docs/design/
// ProjectAssistant.dc.html, round 2, A1): "New sessions:" and the Settings
// switch at the end of the sheet's meta line, saved at once through POST
// /api/project/assistant. The next New session, Revive and plan start use
// it; running sessions keep theirs. It shows what the project is set to
// (its own, else Settings, never its newest session's), even when the board
// starts the other one because that one is not installed (its note is the
// title). A flip shows at once; a failed save snaps back with the error
// beside the switch. ui.pas: { pid, want, until } while a flip waits for
// the board's state to agree, { pid, err, until } after a failure.
const pasSet = (p) => asKind(p.assistantWants || p.assistant || asView().startWith);
const pasNow = (pid) => (ui.pas && ui.pas.pid === pid && Date.now() < ui.pas.until ? ui.pas : null);
function pasHtml(p) {
  const pa = pasNow(p.id);
  const on = pa && pa.want ? pa.want : pasSet(p);
  const tip = `The assistant ${p.name}'s new sessions start with (New session, Revive, a plan's start). Running sessions keep theirs.${!pa && p.assistantNote ? ' ' + p.assistantNote : ''}`;
  const btn = (k) => `<button type="button" class="seg ${on === k ? 'on' : ''}" data-pas="${escRaw(k)}" data-pid="${escRaw(p.id)}" aria-pressed="${on === k}">${esc(asShort(k))}</button>`;
  const pm = pmNow(p.id);
  return `<span class="pas-meta pas-sw" title="${esc(tip)}"><span id="pas-l">New sessions<span class="pas-c">:</span></span><span class="hs-seg" role="group" aria-labelledby="pas-l">${asList().map((a) => btn(a.id)).join('')}</span></span>${pmHtml(p, on)}${pa && pa.err ? `<span class="pas-err" role="alert">${esc(pa.err)}</span>` : ''}${pm && pm.err ? `<span class="pas-err" role="alert">${esc(pm.err)}</span>` : ''}`;
}

// When the switch does not fit after its label on the line (four
// assistants on a phone), "New sessions" takes a line of its own, the
// switch the width of the line with equal segments, and the Model menu the
// width of the line under it (#d-meta.pas-blk in app.css). Two assistants
// stay on the line as they are. Measured inline, as fitBar does, after each
// draw and whenever the line's width changes.
let pasRo = null;
let pasRoEl = null;
let pasRoW = -1;
function fitPas() {
  const m = $('#d-meta');
  if (!m) return;
  if (pasRoEl !== m && typeof ResizeObserver === 'function') {
    if (pasRo) pasRo.disconnect();
    pasRo = new ResizeObserver(() => { if (m.clientWidth !== pasRoW) fitPas(); });
    pasRo.observe(m);
    pasRoEl = m;
  }
  const sw = m.querySelector('.pas-sw');
  if (!sw) { m.classList.remove('pas-blk'); return; }
  if (!m.clientWidth) return;
  pasRoW = m.clientWidth;
  m.classList.remove('pas-blk');
  if (sw.getBoundingClientRect().width > m.clientWidth + 0.5) m.classList.add('pas-blk');
}
window.addEventListener('resize', fitPas);

// New session's Model (server/models.mjs): the model the project's next
// session of that assistant starts with (Claude Code --model, Codex -m),
// beside the switch, saved at once through POST /api/project/model and
// remembered per project. The menu is the hub's (state.startModels): the
// assistant's default first. Switching during a session stays the CLI's own
// /model, so a running session shows no menu. ui.pm: { pid, kind, want,
// until } while a pick waits for the state, { pid, err, until } after a failure.
const pmNow = (pid) => (ui.pm && ui.pm.pid === pid && Date.now() < ui.pm.until ? ui.pm : null);
function pmHtml(p, kind) {
  const menu = ui.snap && ui.snap.startModels && ui.snap.startModels[kind];
  if (!Array.isArray(menu) || !menu.length) return '';
  pmAsk(p.id, kind);
  const pm = pmNow(p.id);
  const set = pm && pm.kind === kind && pm.want != null ? pm.want : (p.models && p.models[kind]) || '';
  const tip = `The model ${p.name}'s new ${asName(kind)} sessions start with. Remembered for this project. To switch during a session, type /model in it.`;
  // Its own item of the meta line, so a narrow line (the phone) wraps it under the switch rather than past the edge.
  return `<span class="pas-meta pas-pm"><select class="pm-sel" data-pm-pid="${escRaw(p.id)}" data-pm-kind="${kind}" aria-label="Model for new sessions" title="${esc(tip)}">${menu.map((o) => `<option value="${escRaw(o.id)}"${o.id === set ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></span>`;
}

// The hub reads an assistant's models only when the person needs them
// (hub/server/modellists.mjs): when its Model menu is first drawn for a
// project (the sheet opened on it, or its switch moved to that assistant)
// and when the menu is opened (`open`), never on a redraw, so a board left
// open runs nothing. The answer's menu shows at once; the state carries it too.
function pmAsk(pid, kind, open = false) {
  const key = `${pid}|${kind}`;
  if (!open && ui.pmAsked === key) return;
  ui.pmAsked = key;
  const now = Date.now();
  if (open && ui.pmOpenAt && ui.pmOpenAt.kind === kind && now - ui.pmOpenAt.at < 3000) return;
  if (open) ui.pmOpenAt = { kind, at: now };
  post('/api/assistant/models', { assistant: kind }).then((r) => {
    if (r && Array.isArray(r.menu) && r.menu.length && ui.snap && ui.snap.startModels) { ui.snap.startModels[kind] = r.menu; render(); }
  }).catch(() => { /* the menu keeps what it has */ });
}
for (const ev of ['pointerdown', 'focusin']) {
  document.addEventListener(ev, (e) => {
    const pm = e.target && e.target.closest && e.target.closest('select[data-pm-pid]');
    if (pm) pmAsk(pm.dataset.pmPid, pm.dataset.pmKind, true);
  });
}

async function pmChange(pid, kind, model) {
  if (!project(pid)) return;
  ui.pm = { pid, kind, want: model, until: Date.now() + 15000 };
  render();
  try {
    await post('/api/project/model', { projectId: pid, assistant: kind, model });
    const q = project(pid);
    if (q) q.models = { ...(q.models || {}), [kind]: model || null };
    ui.pm = { pid, kind, want: model, until: Date.now() + 4000 };
  } catch (e) {
    ui.pm = { pid, err: `Not saved: ${/\.$/.test(e.message) ? e.message : e.message + '.'}`, until: Date.now() + 8000 };
    setTimeout(() => { if (ui.pm && ui.pm.err && Date.now() >= ui.pm.until) { ui.pm = null; render(); } }, 8100);
  }
  render();
}

async function pasChange(pid, kind) {
  const p = project(pid);
  const pa = pasNow(pid);
  if (!p || (pa && pa.saving)) return;
  if ((pa && pa.want ? pa.want : pasSet(p)) === kind) return;
  ui.pas = { pid, want: kind, saving: true, until: Date.now() + 15000 };
  render();
  try {
    const r = await post('/api/project/assistant', { projectId: pid, assistant: kind });
    // The board's next state carries it too; until then this copy does.
    const q = project(pid);
    if (q) Object.assign(q, { assistantWants: kind, assistant: r.starts || q.assistant, assistantNote: r.note || null });
    ui.pas = { pid, want: kind, until: Date.now() + 4000 };
  } catch (e) {
    ui.pas = { pid, err: `Not saved: ${/\.$/.test(e.message) ? e.message : e.message + '.'}`, until: Date.now() + 8000 };
    setTimeout(() => { if (ui.pas && ui.pas.err && Date.now() >= ui.pas.until) { ui.pas = null; render(); } }, 8100);
  }
  render();
}

function asHtml() {
  return `<div class="hs-sec">Assistant<span>every project</span></div>
<div class="hs-row" style="padding-top: 0"><div class="hs-l"><div id="as-l">Start new sessions with</div><div class="hs-tok">${AS_HINT}</div></div></div>
<div class="as-sw"><span class="hs-seg" role="group" aria-labelledby="as-l">${asList().map((a) => `<button class="seg" data-as="${escRaw(a.id)}" aria-pressed="false">${esc(a.short)}</button>`).join('')}</span></div>
<div class="hs-tok as-note" id="as-note" hidden></div>
<div class="hs-row on-row sep"><div class="hs-l"><div id="wc-on-l">${esc(S('wc.label'))}</div><div class="hs-tok" id="wc-sub"></div></div>${hsSwitch('wc-on')}</div>
<div class="hs-row on-row"><div class="hs-l"><div id="wc-codex-l">${esc(S('wc.codexLabel'))}</div><div class="hs-tok" id="wc-codex-sub"></div></div>${hsSwitch('wc-codex')}</div>
<div class="hs-row on-row"><div class="hs-l"><div id="wc-opencode-l">${esc(S('wc.opencodeLabel'))}</div><div class="hs-tok" id="wc-opencode-sub"></div></div>${hsSwitch('wc-opencode')}</div>
<div class="hs-row on-row"><div class="hs-l"><div id="wc-antigravity-l">${esc(S('wc.antigravityLabel'))}</div><div class="hs-tok" id="wc-antigravity-sub"></div></div>${hsSwitch('wc-antigravity')}</div>
<div class="as-div"></div>`;
}

function asPaint() {
  const v = asView();
  for (const b of document.querySelectorAll('#hs-pop [data-as]')) {
    const on = b.dataset.as === asKind(v.startWith);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  }
  // The chosen one not installed: the board starts the other, and says so.
  const n = $('#as-note');
  if (n) { n.hidden = !v.fallback; n.textContent = v.fallback ? v.note : ''; }
  // "Claude Code workers run on cards", Codex's (docs/WORKERS.md section 10, phase 3 step 4), OpenCode's and
  // Antigravity CLI's (step 5): off until the person turns each on; one not installed on this Mac stays off and says so.
  for (const [kind, id, sub] of [['claude', '#wc-on', '#wc-sub'], ['codex', '#wc-codex', '#wc-codex-sub'], ['opencode', '#wc-opencode', '#wc-opencode-sub'], ['antigravity', '#wc-antigravity', '#wc-antigravity-sub']]) {
    const w = $(id);
    if (!w) continue;
    const on = !!(v.workerCards && v.workerCards[kind]);
    const missing = kind !== 'claude' && v.installed && v.installed[kind] === false && !on;
    w.classList.toggle('on', on);
    w.setAttribute('aria-checked', String(on));
    w.disabled = !!hs.wcSaving || missing;
    const err = hs.wcErr && hs.wcErrKind === kind;
    $(sub).textContent = err ? S('wc.failed', { why: hs.wcErr }) : missing ? S('wc.notInstalled', { name: WC_NAMES[kind] }) : S(on ? 'wc.onHint' : 'wc.offHint');
  }
}

const WC_NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode', antigravity: 'Antigravity CLI' };
// A switch: POST /api/settings/assistant { workerCards: { claude | codex | opencode | antigravity } }, the person's.
async function wcChange(kind = 'claude') {
  if (hs.wcSaving) return;
  const on = !!(asView().workerCards && asView().workerCards[kind]);
  hs.wcSaving = true;
  hs.wcErr = '';
  hs.wcErrKind = kind;
  asPaint();
  try {
    const r = await post('/api/settings/assistant', { workerCards: { [kind]: !on } });
    if (ui.snap) ui.snap.assistants = { ...(ui.snap.assistants || {}), ...r };
  } catch (e) { hs.wcErr = /\.$/.test(e.message) ? e.message : e.message + '.'; }
  hs.wcSaving = false;
  asPaint();
}

async function asChange(kind) {
  if (asView().startWith === kind || hs.asSaving) return;
  hs.asSaving = true;
  try {
    const r = await post('/api/settings/assistant', { startWith: kind });
    if (ui.snap) ui.snap.assistants = { ...(ui.snap.assistants || {}), ...r };
    hs.foot = 'saved-as';
  } catch (e) {
    hs.foot = 'error';
    hs.err = /\.$/.test(e.message) ? e.message : e.message + '.';
  }
  hs.asSaving = false;
  hsPaint();
  asPaint();
}

// The checker (docs/CHECKER.md step 3, and "The checker on every assistant"; the checker picture A, picked
// 2026-11-29): on or off (off by default: nothing starts a model run), the assistant it runs on (one not installed
// on this Mac greyed and never picked) and its model: Claude Code's three side by side, another's list in a sheet
// (the models its own program lists, its default first). POST /api/settings/checker, the person's. A project's own
// is the Mac Desk's (its header).
const ckView = () => (ui.snap && ui.snap.checker) || { models: [] };
const ckAssistants = () => ckView().assistants || [];
const ckMine = () => ckAssistants().find((a) => a.id === (ckView().assistant || 'claude')) || null;
function ckHtml() {
  return `<div id="ck-sec">${ckInner()}</div>
<div class="as-div"></div>`;
}

function ckInner() {
  const c = ckView();
  const kind = c.assistant || 'claude';
  const mine = ckMine();
  const models = (mine && mine.models) || c.models || [];
  const missing = ckAssistants().filter((a) => !a.installed);
  const note = missing.length ? S(missing.length === 1 ? 'ck.notInstalled' : 'ck.notInstalledMany', { names: missing.map((a) => a.name).join(', ') }) : '';
  const asRow = ckAssistants().length ? `<div class="hs-row" style="padding-top: 0"><div class="hs-l"><div id="ck-a-l">${esc(S('ck.assistant'))}</div></div></div>
<div class="as-sw"><span class="hs-seg" role="group" aria-labelledby="ck-a-l">${ckAssistants().map((a) => `<button class="seg${a.id === kind ? ' on' : ''}" data-cka="${escRaw(a.id)}" aria-pressed="${a.id === kind}"${a.installed ? '' : ' disabled aria-disabled="true" style="opacity: .4"'}>${esc(a.short || a.name)}</button>`).join('')}</span></div>
${note ? `<div class="hs-tok" id="ck-missing" style="padding: 4px 0 2px">${esc(note)}</div>` : ''}` : '';
  const modelRow = kind === 'claude'
    ? `<div class="hs-row"><div class="hs-l"><div id="ck-m-l">${esc(S('ck.model'))}</div></div><span class="hs-seg" role="group" aria-labelledby="ck-m-l">${models.map((m) => `<button class="seg${m.id === c.model ? ' on' : ''}" data-ck="${escRaw(m.id)}" aria-pressed="${m.id === c.model}">${esc(m.name)}</button>`).join('')}</span></div>`
    : `<div class="hs-row"><div class="hs-l"><div id="ck-m-l">${esc(S('ck.model'))}</div></div><button class="ck-pick" id="ck-model" aria-haspopup="dialog" aria-labelledby="ck-m-l ck-model">${esc(c.modelName || '')}<span class="ck-chev" aria-hidden="true">&#9662;</span></button></div>`;
  return `<div class="hs-sec">${esc(S('ck.title'))}<span>every project</span></div>
<div class="hs-row on-row"><div class="hs-l"><div id="ck-on-l">${esc(S('ck.box'))}</div><div class="hs-tok" id="ck-sub"></div></div>${hsSwitch('ck-on')}</div>
${asRow}
${modelRow}
${hs.ckSheet && kind !== 'claude' ? ckSheetHtml(models, c.model, mine ? mine.name : kind) : ''}`;
}

// The model sheet: that assistant's models, its default first, the one in use ticked.
function ckSheetHtml(models, cur, name) {
  return `<div class="scrim" data-ck-close></div><div class="bsheet ck-sheet" role="dialog" aria-modal="true" aria-label="${esc(S('ck.modelSheet', { assistant: name }))}"><div class="grab"></div><div class="bs-head"><span class="bs-title">${esc(S('ck.modelSheet', { assistant: name }))}</span><span style="flex: 1"></span><button class="bs-done" data-ck-close>${esc(S('ck.done'))}</button></div><div class="bs-list ck-list">${models.map((m) => `<button class="ck-opt${(m.id || null) === (cur || null) ? ' on' : ''}" data-ckm="${m.id == null ? '' : escRaw(m.id)}" aria-pressed="${(m.id || null) === (cur || null)}"><span class="ck-tick" aria-hidden="true">${(m.id || null) === (cur || null) ? '&#10003;' : ''}</span>${esc(m.name)}</button>`).join('')}</div></div>`;
}

function ckPaint() {
  const sec = $('#ck-sec');
  if (!sec) return;
  const html = ckInner();
  if (sec.dataset.html !== html) { sec.innerHTML = html; sec.dataset.html = html; }
  const b = $('#ck-on');
  const c = ckView();
  const on = !!c.on;
  b.classList.toggle('on', on);
  b.setAttribute('aria-checked', String(on));
  const bud = c.budget || { minutes: 30, tokens: 200000 };
  const kind = c.assistant || 'claude';
  const mine = ckMine();
  // "Sonnet" on Claude Code as before; "Codex, GPT-6-Luna" on another.
  const said = kind === 'claude' ? (c.modelName || 'Sonnet') : !c.model ? S('ck.runsOnDefault', { assistant: mine ? mine.name : kind }) : S('ck.runsOn', { assistant: mine ? mine.name : kind, model: c.modelName || '' });
  $('#ck-sub').textContent = hs.ckErr ? S('ck.failed', { why: hs.ckErr }) : on ? S('ck.onHint', { model: said, min: bud.minutes, tokens: hsTok(bud.tokens) }) : S('ck.offHint');
}

// The setting read whole when the card opens: each installed assistant's models (its own program's list, read
// again when old; never a model run), which the board's state carries only once read.
async function ckRefresh() {
  try {
    const r = await getJson('/api/settings/checker');
    if (ui.snap && r && r.ok) ui.snap.checker = { ...(ui.snap.checker || {}), ...r };
  } catch { /* the state's */ }
  ckPaint();
}

function ckSheet(open) {
  hs.ckSheet = !!open;
  ckPaint();
  if (open) { const x = $('#ck-sec .ck-opt.on') || $('#ck-sec .ck-opt'); if (x) x.focus(); } else { const b = $('#ck-model'); if (b) b.focus(); }
}

async function ckChange(patch) {
  if (hs.ckSaving) return;
  hs.ckSaving = true;
  hs.ckErr = '';
  try {
    const r = await post('/api/settings/checker', patch);
    if (ui.snap) ui.snap.checker = { ...(ui.snap.checker || {}), ...r };
  } catch (e) { hs.ckErr = /\.$/.test(e.message) ? e.message : e.message + '.'; }
  hs.ckSaving = false;
  ckPaint();
  render();
}

function hsHtml() {
  return `<div class="hs-pop" id="hs-pop" role="dialog" aria-label="Settings"><span class="hs-caret" aria-hidden="true"></span>
<div class="hs-bar"><button class="pn-ib fg" data-close aria-label="Back">${PI.back}</button><span class="pn-ttl sm">Settings</span></div>
<div class="hs-head">Settings</div>
<div class="hs-body">
${asHtml()}
${ckHtml()}
<div class="hs-sec">Hand-off<span>every project</span></div>
<div class="hs-row on-row"><div class="hs-l"><div id="hs-on-l">Hand off automatically</div><div class="hs-tok" id="hs-on-sub"></div></div>${hsSwitch('hs-on')}</div>
<div class="hs-auto" id="hs-auto">
<div class="hs-track" id="hs-track"><div class="hs-z1" id="hs-z1"></div><div class="hs-z2" id="hs-z2"></div><span class="hs-th t" data-th="t" role="slider" tabindex="0" aria-label="Clean-point line" aria-valuemin="${HS.MIN}" aria-valuemax="${HS.MAX}"></span><span class="hs-th c" data-th="c" role="slider" tabindex="0" aria-label="Ceiling" aria-valuemin="${HS.MIN}" aria-valuemax="${HS.MAX}"></span></div>
<div class="hs-scale num"><span>0</span><span id="hs-wl"></span></div>
<div class="hs-row"><i class="hs-dot t"></i><div class="hs-l"><div>Hand off at a clean point</div><div class="hs-tok num" id="hs-t-tok"></div></div>${hsStep('t', 'clean-point line')}</div>
<div class="hs-row"><i class="hs-dot c"></i><div class="hs-l"><div>Hand off now, even mid-task</div><div class="hs-tok num" id="hs-c-tok"></div></div>${hsStep('c', 'ceiling')}</div>
<div class="hs-hint" id="hs-hint" hidden>The ceiling stays at least ${HS.GAP} points above the <span style="white-space: nowrap">clean-point line</span>.</div>
</div>
<div class="hs-row sep"><div class="hs-l"><div id="hs-w-l">Context window</div></div><span class="hs-seg" role="group" aria-labelledby="hs-w-l"><button class="seg" data-hs="w200">200k</button><button class="seg" data-hs="w1m">1M</button></span></div>
<div class="hs-row"><div class="hs-l"><div id="hs-fresh-l">Open a fresh session after a hand-off</div><div class="hs-tok">It reads the hand-off and carries on</div></div>${hsSwitch('hs-fresh')}</div>
${paCardHtml()}
${prCardHtml()}
</div>
<div class="hs-foot" id="hs-foot" role="status"></div>
</div>`;
}

// Draws hs.cur into the open card. Called on every change, mid-drag too, so
// it only sets properties and never rebuilds the card under a pointer.
function hsPaint() {
  const pop = $('#hs-pop');
  if (!pop || !hs.cur) return;
  const c = hs.cur, on = c.handoffEnabled, t = c.handoffThreshold, k = c.handoffCeiling, w = c.contextWindow;
  const L = hsLimits(c);
  const sw = (id, v) => { const b = $('#' + id); b.classList.toggle('on', v); b.setAttribute('aria-checked', String(v)); };
  sw('hs-on', on);
  $('#hs-on-sub').textContent = on ? 'Asks a session to hand off past the line below.' : 'Off. No session is asked to hand off. Hand off now still works.';
  $('#hs-auto').classList.toggle('off', !on);
  $('#hs-z1').style.left = t + '%'; $('#hs-z1').style.width = (k - t) + '%';
  $('#hs-z2').style.left = k + '%'; $('#hs-z2').style.width = (100 - k) + '%';
  for (const [key, v, label] of [['t', t, 'clean-point line'], ['c', k, 'ceiling']]) {
    const th = $(`.hs-th[data-th="${key}"]`);
    th.style.left = v + '%';
    th.setAttribute('aria-valuenow', String(v));
    th.setAttribute('aria-valuetext', `${v}%, past ${hsTok(w * v / 100)} of ${hsTok(w)} tokens`);
    th.tabIndex = on ? 0 : -1;
    $(`#hs-${key}-v`).textContent = v + '%';
    $(`#hs-${key}-tok`).textContent = `past ${hsTok(w * v / 100)} of ${hsTok(w)} tokens`;
  }
  $('#hs-wl').textContent = hsTok(w);
  const dis = { 't-': L.tMinusOff, 't+': L.tPlusOff, 'c-': L.cMinusOff, 'c+': L.cPlusOff };
  for (const b of pop.querySelectorAll('.hs-sb')) b.disabled = !on || dis[b.dataset.hs];
  $('#hs-hint').hidden = !on || !(L.tPlusOff || L.cMinusOff);
  for (const b of pop.querySelectorAll('.hs-seg .seg[data-hs]')) {
    const sel = (b.dataset.hs === 'w200' && w === 200000) || (b.dataset.hs === 'w1m' && w === 1000000);
    b.classList.toggle('on', sel);
    b.setAttribute('aria-pressed', String(sel));
  }
  sw('hs-fresh', c.handoffAutoStart);
  const f = $('#hs-foot');
  f.className = 'hs-foot' + (hs.foot === 'saved' || hs.foot === 'saved-as' ? ' ok' : hs.foot === 'error' ? ' bad' : '');
  if (hs.foot === 'saved') f.innerHTML = HS_CHECK + 'Saved. Applies at each session\'s next stop.';
  else if (hs.foot === 'saved-as') f.innerHTML = HS_CHECK + `Saved. New sessions start with ${esc(asName(asView().startWith))}.`;
  else if (hs.foot === 'error') f.textContent = 'Not saved: ' + hs.err;
  else f.textContent = 'Applies to every project. Saves as you change it.';
}

// Under the gear, kept 16px inside the board, the caret on the gear's
// centre; on a phone it spans the width with 16px margins.
function placeHs() {
  const pop = $('#hs-pop');
  if (!pop) return;
  const mc = $('#mc'), m = mc.getBoundingClientRect(), r = $('#gear').getBoundingClientRect();
  const W = mc.clientWidth, cx = r.left + r.width / 2 - m.left;
  let left;
  // On a phone the gear is the menu's Settings: under the top bar.
  // On a phone Settings is a full screen of its own (CSS), placed by nothing here.
  if (matchMedia('(max-width: 700px)').matches) { pop.style.left = ''; pop.style.top = ''; pop.style.width = ''; return; }
  if (matchMedia('(max-width: 700px)').matches) { left = 16; pop.style.width = (W - 32) + 'px'; const b = $('#pb-more'); if (b) { pop.style.top = (b.getBoundingClientRect().bottom - m.top + 10) + 'px'; pop.querySelector('.hs-caret').style.left = (b.getBoundingClientRect().left + b.offsetWidth / 2 - m.left - left) + 'px'; pop.style.left = left + 'px'; return; } }
  else { pop.style.width = ''; left = Math.max(16, Math.min(W - pop.offsetWidth - 16, cx - pop.offsetWidth / 2)); }
  pop.style.left = left + 'px';
  pop.style.top = (r.bottom - m.top + 10) + 'px';
  pop.querySelector('.hs-caret').style.left = (cx - left) + 'px';
}

async function openHs() {
  const say = toaster();
  if (phoneUi.open) closePhoneCard();
  hs.open = true;
  hs.foot = 'idle';
  const g = $('#gear');
  g.classList.add('open');
  g.setAttribute('aria-expanded', 'true');
  let st = null;
  try { st = (await getJson('/api/settings/handoff')).settings; } catch (e) {
    const s = (ui.snap && ui.snap.settings) || null;
    if (!s) { closeHs(); say.error(e.message); return; }
    st = s;
  }
  if (!hs.open) return;
  hs.stored = Object.fromEntries(HS_KEYS.map((k) => [k, st[k]]));
  hs.cur = { ...hs.stored };
  const old = $('#hs-pop');
  if (old) old.remove();
  $('#mc').insertAdjacentHTML('beforeend', hsHtml());
  wireHs();
  hsPaint();
  asPaint();
  hs.ckSheet = false;
  ckPaint();
  ckRefresh();
  asRefresh();
  paPaintCard();
  pr.saved = false;
  pr.err = '';
  prPaint();
  placeHs();
  paRefresh();
  prRefresh();
}

// The assistant settings fresh from the board (the snapshot may be a tick old).
async function asRefresh() {
  try {
    const r = await getJson('/api/settings/assistant');
    if (ui.snap) ui.snap.assistants = { ...(ui.snap.assistants || {}), ...r };
    if (hs.open) asPaint();
  } catch { /* the snapshot's copy stays */ }
}

function closeHs() {
  hs.open = false;
  hs.drag = null;
  const pop = $('#hs-pop');
  if (pop) pop.remove();
  const g = $('#gear');
  if (g) { g.classList.remove('open'); g.setAttribute('aria-expanded', 'false'); }
}

function hsChange(patch) {
  Object.assign(hs.cur, patch);
  hsPaint();
  hsSave();
}

// One save at a time; changes made meanwhile go in the next. Only the keys
// that differ from the stored values are sent.
async function hsSave() {
  if (hs.saving) { hs.again = true; return; }
  const diff = {};
  for (const k of HS_KEYS) if (hs.cur[k] !== hs.stored[k]) diff[k] = hs.cur[k];
  if (!Object.keys(diff).length) return;
  hs.saving = true;
  try {
    const r = await post('/api/settings/handoff', diff);
    hs.stored = Object.fromEntries(HS_KEYS.map((k) => [k, r.settings[k]]));
    hs.foot = 'saved';
    if (ui.snap) { ui.snap.settings = { ...(ui.snap.settings || {}), ...r.settings }; render(); }
  } catch (e) {
    hs.cur = { ...hs.stored };
    hs.again = false;
    hs.foot = 'error';
    hs.err = /\.$/.test(e.message) ? e.message : e.message + '.';
  }
  hs.saving = false;
  if (hs.again) { hs.again = false; return hsSave(); }
  hsPaint();
}

// The value a thumb at clientX would take, held inside its limits.
function hsValueAt(key, clientX) {
  const r = $('#hs-track').getBoundingClientRect();
  let v = Math.round(((clientX - r.left) / r.width) * 100 / HS.STEP) * HS.STEP;
  if (key === 't') v = Math.max(HS.MIN, Math.min(hs.cur.handoffCeiling - HS.GAP, v));
  else v = Math.min(HS.MAX, Math.max(hs.cur.handoffThreshold + HS.GAP, v));
  return v;
}

function wireHs() {
  const pop = $('#hs-pop');
  pop.addEventListener('click', (e) => {
    if (e.target.closest('.scrim[data-ck-close]')) return ckSheet(false);
    const b = e.target.closest('button');
    if (!b || b.disabled || !hs.cur) return;
    if (b.id === 'pa-on' || b.dataset.pa) return paCardClick(b);
    if (b.dataset.pr) return prChange();
    if (b.dataset.as) return asChange(b.dataset.as);
    if (b.id === 'wc-on') return wcChange('claude');
    if (b.id === 'wc-codex') return wcChange('codex');
    if (b.id === 'wc-opencode') return wcChange('opencode');
    if (b.id === 'wc-antigravity') return wcChange('antigravity');
    if (b.id === 'ck-on') return ckChange({ on: !((ui.snap && ui.snap.checker) || {}).on });
    if (b.dataset.ck) return ckChange({ model: b.dataset.ck });
    if (b.dataset.cka) return ckChange({ assistant: b.dataset.cka });
    if (b.id === 'ck-model') return ckSheet(true);
    if (b.dataset.ckClose != null) return ckSheet(false);
    if (b.dataset.ckm != null) { ckSheet(false); return ckChange({ model: b.dataset.ckm === '' ? null : b.dataset.ckm }); }
    const c = hs.cur;
    if (b.id === 'hs-on') return hsChange({ handoffEnabled: !c.handoffEnabled });
    if (b.id === 'hs-fresh') return hsChange({ handoffAutoStart: !c.handoffAutoStart });
    const a = b.dataset.hs;
    if (a === 't-') hsChange({ handoffThreshold: hsDown(c.handoffThreshold) });
    else if (a === 't+') hsChange({ handoffThreshold: hsUp(c.handoffThreshold) });
    else if (a === 'c-') hsChange({ handoffCeiling: hsDown(c.handoffCeiling) });
    else if (a === 'c+') hsChange({ handoffCeiling: hsUp(c.handoffCeiling) });
    else if (a === 'w200') hsChange({ contextWindow: 200000 });
    else if (a === 'w1m') hsChange({ contextWindow: 1000000 });
  });
  // The thumbs: pointer events with capture, one pointer per thumb, and the
  // synthetic mouse events iOS replays after a touch ignored.
  const ghost = (e) => e.pointerType === 'mouse' && performance.now() - hs.lastTouch < 800;
  for (const th of pop.querySelectorAll('.hs-th')) {
    const key = th.dataset.th, field = key === 't' ? 'handoffThreshold' : 'handoffCeiling';
    th.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') hs.lastTouch = performance.now();
      if (ghost(e) || hs.drag || !hs.cur.handoffEnabled) return;
      e.preventDefault();
      th.setPointerCapture(e.pointerId);
      th.classList.add('drag');
      hs.drag = { id: e.pointerId, key, from: hs.cur[field] };
    });
    th.addEventListener('pointermove', (e) => {
      if (!hs.drag || hs.drag.id !== e.pointerId) return;
      if (e.pointerType === 'touch') hs.lastTouch = performance.now();
      e.preventDefault();
      const v = hsValueAt(key, e.clientX);
      if (v !== hs.cur[field]) { hs.cur[field] = v; hsPaint(); }
    });
    const end = (e) => {
      if (!hs.drag || hs.drag.id !== e.pointerId) return;
      if (e.pointerType === 'touch') hs.lastTouch = performance.now();
      th.classList.remove('drag');
      const moved = hs.cur[field] !== hs.drag.from;
      hs.drag = null;
      if (moved) hsSave();
    };
    th.addEventListener('pointerup', end);
    th.addEventListener('pointercancel', end);
    th.addEventListener('lostpointercapture', end);
    th.addEventListener('keydown', (e) => {
      if (!hs.cur.handoffEnabled) return;
      const L = hsLimits(hs.cur);
      const down = ['ArrowLeft', 'ArrowDown'].includes(e.key), up = ['ArrowRight', 'ArrowUp'].includes(e.key);
      if (!down && !up) return;
      e.preventDefault();
      const off = key === 't' ? (down ? L.tMinusOff : L.tPlusOff) : (down ? L.cMinusOff : L.cPlusOff);
      if (!off) hsChange({ [field]: down ? hsDown(hs.cur[field]) : hsUp(hs.cur[field]) });
    });
  }
}

$('#gear').addEventListener('click', () => { if (hs.open) closeHs(); else openHs(); });
document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#hs-pop [data-close]')) closeHs(); });
document.addEventListener('click', (e) => {
  if (!hs.open || hs.drag) return;
  // The path as it was when the click started: a button the card redrew
  // while handling this click (Change) is detached by now, and
  // e.target.closest() would see it as outside the card.
  if (!e.composedPath().some((n) => n.id === 'hs-pop' || n.id === 'gear')) closeHs();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && hs.open && hs.ckSheet) { ckSheet(false); return; }
  if (e.key === 'Escape' && hs.open) { closeHs(); $('#gear').focus(); }
});
window.addEventListener('resize', () => { if (hs.open) placeHs(); });

// ------------------------------------------------------------ where new projects go
// docs/design/ProjectsRoot.dc.html: a "Projects, this Mac" section at the
// foot of the Settings card ("New projects go in", the path, Change through
// Finder's own dialog on the Mac, read-only on a phone, locked when
// MC_PROJECTS_ROOT set it), and the one-time "Where do your projects live?"
// question on the Mac when the board has nothing to go on.
// server/projectsroot.mjs decides the folder; the page only shows it.

const pr = { view: null, saved: false, waiting: false, err: '', first: { open: false, waiting: false, err: '', answered: false } };
const PR_LOCK = `<span class="pr-lock" title="Set by MC_PROJECTS_ROOT">${'<svg width="11" height="12" viewBox="0 0 11 12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="1.5" y="5.2" width="8" height="5.8" rx="1.4"></rect><path d="M3.3 5.2V3.6a2.2 2.2 0 0 1 4.4 0v1.6"></path></svg>'}</span>`;

function prCardHtml() {
  return `<div class="hs-row sep pa-top"><div class="hs-l"><div class="hs-sec" style="padding: 0 0 6px">Projects<span>this Mac</span></div></div></div>
<div class="pr-lbl" id="pr-l">New projects go in</div>
<div id="pr-body"></div>`;
}

function prView() { return pr.view || (ui.snap && ui.snap.projectsRoot) || null; }

// The line under the path: where the folder came from, or what is happening.
function prLine(v) {
  if (v.locked) return 'Set by MC_PROJECTS_ROOT when the board started.';
  if (v.from === 'chosen') return 'Projects already on the board stay where they are.';
  if (v.from === 'shared') return v.total === 1 ? 'Picked from where your one project lives. Existing folders can be anywhere.' : `Picked from where ${v.count} of your ${v.total} projects live. Existing folders can be anywhere.`;
  if (v.from === 'first-run') return 'Picked when the board first asked. Existing folders can be anywhere.';
  if (v.ask) return 'Not picked yet, so new projects go here. Existing folders can be anywhere.';
  return 'Set in projects.json. Existing folders can be anywhere.';
}

function prPaint() {
  const el = $('#pr-body');
  if (!el) return;
  const v = prView();
  if (!v) { el.innerHTML = '<div class="hs-tok pr-tok">Loading</div>'; return; }
  const mac = canChoose();
  const ro = !mac || v.locked;
  const tail = v.locked ? PR_LOCK : pr.saved && mac ? `<span class="pa-ok">${HS_CHECK}Saved</span>` : '';
  const field = `<div class="pa-field mono pr-field${ro ? ' ro' : ''}" aria-labelledby="pr-l" title="${escRaw(v.path)}">${FOLDER_ICON}<span class="pa-val pr-val">${esc(v.path)}</span>${tail}</div>`;
  if (!mac) {
    el.innerHTML = `<div class="pa-frow pr-frow">${field}</div>`
      + (v.locked ? `<div class="hs-tok pr-tok">${esc(prLine(v))}</div>` : `<div class="pa-note pr-note">${PA_DESK}<span>Change it on the Mac. The folder dialog opens there.</span></div>`);
    return;
  }
  const line = pr.err || (pr.waiting ? 'Waiting for Finder\'s folder dialog on this Mac.' : prLine(v));
  el.innerHTML = `<div class="pa-frow pr-frow">${field}<button class="btn sm" data-pr="change"${v.locked || pr.waiting ? ' disabled' : ''}>Change</button></div>
<div class="hs-tok pr-tok${pr.err ? ' pa-bad' : ''}" role="status">${esc(line)}</div>`;
}

async function prRefresh() {
  try { const j = await getJson('/api/settings/projects-root'); pr.view = j; if (!pr.waiting) prPaint(); } catch { /* the snapshot's copy stands */ }
}

// Finder's dialog through the same endpoint as New project's Choose…, then
// the folder it returned saved as the setting. Returns the saved view, null
// when cancelled; throws with the reason.
async function prPickAndSave(from) {
  const r = await post('/api/project/choose-folder', { purpose: 'root' });
  if (r.cancelled || !r.entry) return null;
  return post('/api/settings/projects-root', { path: r.entry.folder, from });
}

async function prChange() {
  if (pr.waiting) return;
  pr.waiting = true;
  pr.err = '';
  pr.saved = false;
  prPaint();
  try {
    const v = await prPickAndSave('chosen');
    if (v) { pr.view = v; pr.saved = true; }
  } catch (e) { pr.err = 'Not saved: ' + (/\.$/.test(e.message) ? e.message : e.message + '.'); }
  pr.waiting = false;
  prPaint();
}

// ---- the first-run question: on the Mac, only while nothing is set.

function prFirstRun() {
  const v = prView();
  const f = pr.first;
  const want = !!(v && v.ask && v.suggestion && canChoose() && !f.answered);
  if (want && !f.open) { f.open = true; prDrawFirst(); }
  else if (!want && f.open && !f.waiting) prCloseFirst();
}

function prDrawFirst() {
  const v = prView();
  const f = pr.first;
  if (!v || !v.suggestion) return;
  const s = v.suggestion;
  let root = $('#pr-first-root');
  if (!root) { root = document.createElement('div'); root.id = 'pr-first-root'; $('#mc').appendChild(root); }
  root.innerHTML = `<div class="modal-back pa-back" id="pr-back"><div class="modal pa-sheet pr-first" role="dialog" aria-modal="true" aria-labelledby="pr-h" tabindex="-1">
<div class="pa-sh-h"><h2 id="pr-h">Where do your projects live?</h2><button class="x-btn" data-prf="close" aria-label="Close">${X_ICON}</button></div>
<div class="pa-sh-b"><div class="pr-lead t2">New projects get their own folder in here. A project can still use any folder you already have.</div>
<div class="pa-field mono pr-field big">${FOLDER_ICON}<span class="pa-val pr-val">${esc(s.path)}</span><span class="pr-tag">${s.exists ? 'Found on this Mac' : 'Made when you need it'}</span></div>${f.err ? `<div class="pa-res bad">${esc(f.err)}</div>` : ''}</div>
<div class="pa-sh-f"><span class="t3 pr-later">${f.waiting ? 'Waiting for Finder\'s folder dialog on this Mac.' : 'You can change it later in Settings.'}</span><button class="btn" data-prf="choose"${f.waiting ? ' disabled' : ''}>Choose…</button><button class="btn pri" data-prf="use"${f.waiting ? ' disabled' : ''}>Use this</button></div>
</div></div>`;
  root.querySelector('#pr-back').addEventListener('click', prFirstClick);
  root.querySelector('#pr-back').addEventListener('keydown', (e) => { if (e.key === 'Escape') prFirstAnswer('use'); });
  // Focus the dialog itself, so Escape and Tab work without a ring on Use this.
  if (!f.waiting) setTimeout(() => { const d = root.querySelector('.pr-first'); if (d) d.focus({ preventScroll: true }); }, 0);
}

function prCloseFirst() {
  pr.first.open = false;
  const el = $('#pr-first-root');
  if (el) el.remove();
}

function prFirstClick(e) {
  const b = e.target.closest('[data-prf]');
  if (!b || b.disabled) return;
  // Closing keeps the suggestion, as Use this does.
  prFirstAnswer(b.dataset.prf === 'choose' ? 'choose' : 'use');
}

async function prFirstAnswer(how) {
  const say = toaster();
  const f = pr.first;
  const v = prView();
  if (f.waiting || !v || !v.suggestion) return;
  f.err = '';
  if (how === 'choose') { f.waiting = true; prDrawFirst(); }
  try {
    const saved = how === 'choose' ? await prPickAndSave('first-run') : await post('/api/settings/projects-root', { path: v.suggestion.path, from: 'first-run' });
    f.waiting = false;
    if (!saved) { prDrawFirst(); return; }
    pr.view = saved;
    f.answered = true;
    prCloseFirst();
    say(`New projects go in ${saved.path}. Change it in Settings.`);
  } catch (e) {
    f.waiting = false;
    f.err = 'Not saved: ' + e.message;
    prDrawFirst();
  }
}

// ------------------------------------------------------------ phone alerts
// docs/design/PhoneAlerts.dc.html, variant B: the card gets a switch, one
// status line and Set up (or Change and Send a test); Set up opens a sheet,
// centred on a desktop and rising from the bottom on a phone, with the
// channel picker, each channel's steps, Send a test, the privacy line and
// Done (blue once a test has gone through). Secrets never reach this page:
// the sheet shows them masked, and a phone gets a 403 for the sheet's data
// and says so. server/alerts.mjs and server/channels.mjs do the work.

const PA_TABS = [['telegram', 'Telegram'], ['webhook', 'Discord or Slack'], ['ntfy', 'ntfy']];
const pa = {
  status: null, sheet: false, fromCard: false, tab: 'telegram', view: null, refused: null, loading: false,
  edit: { telegram: false, webhook: false }, msg: {}, busy: {}, test: { state: 'idle', text: '' }, testOk: false,
  card: { state: 'idle', text: '' },
};
const PA_DESK = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="1" y="2" width="10" height="6.6" rx="1.2"></rect><path d="M4 10.5h4"></path></svg>';
const PA_LOCK = '<svg width="11" height="12" viewBox="0 0 11 12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="1.5" y="5.2" width="8" height="5.8" rx="1.4"></rect><path d="M3.3 5.2V3.6a2.2 2.2 0 0 1 4.4 0v1.6"></path></svg>';
const paPhone = () => matchMedia('(max-width: 700px)').matches;

// In the Android app the section is this phone's own alerts: the app's,
// on once paired, as Android allows them, changed in Android's settings.
// The channels (Telegram, Discord or Slack, ntfy) are the board's, set up
// on the Mac or a browser board, where the section also names the phones
// that get alerts through the app.
const paInApp = () => !!(window.ravenryApp && window.ravenryApp.platform === 'android');
const PA_PHONE = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="3" y="1" width="6" height="10" rx="1.3"></rect><path d="M5.3 9h1.4"></path></svg>';
function paCardHtml() {
  if (paInApp()) {
    return `<div class="hs-row sep pa-top"><div class="hs-l"><div class="hs-sec" style="padding: 0 0 6px">Alerts<span>this phone</span></div></div></div>
<div class="hs-row"><div class="hs-l"><div>Alert this phone when a project needs me</div><div class="hs-tok" id="pa-app" role="status"></div></div></div>
<div class="pa-btns" id="pa-app-btns"></div>
<div class="pa-note pa-app-note" id="pa-app-note" hidden>Opens Android's notification settings for Ravenry.</div>`;
  }
  return `<div class="hs-row sep pa-top"><div class="hs-l"><div class="hs-sec" style="padding: 0 0 6px">Phone alerts<span>this board</span></div></div></div>
<div class="pa-note pa-apps" id="pa-apps-row" hidden>${PA_PHONE}<span id="pa-apps"></span></div>
<div class="hs-row on-row"><div class="hs-l"><div id="pa-on-l">Send alerts to Telegram, Discord or Slack, or ntfy</div><div class="hs-tok" id="pa-status" role="status"></div></div>${hsSwitch('pa-on')}</div>
<div class="pa-btns" id="pa-btns"></div>
<div class="pa-note">${PA_DESK}<span id="pa-desk"></span></div>`;
}

function paStatus() { return pa.status || (ui.snap && ui.snap.alerts) || null; }
const paNow = () => Date.now() - (ui.skew || 0);

function paResHtml(r) {
  if (!r || r.state === 'idle') return r && r.text ? `<span class="pa-res t3">${esc(r.text)}</span>` : '';
  if (r.state === 'sending') return '<span class="pa-res t3">Sending</span>';
  if (r.state === 'ok') return `<span class="pa-res ok">${HS_CHECK}${esc(r.text)}</span>`;
  return `<span class="pa-res bad">${esc(r.text)}</span>`;
}

/** "Pixel 8 gets alerts through the Ravenry app, iPhone through ntfy." from
 * the hub's phones and how each gets them (`phones`; a hub before it: the
 * apps' names). */
const PA_VIA = { app: 'the Ravenry app', ntfy: 'ntfy' };
function paAppsLine(names, phones) {
  const list = Array.isArray(phones) ? phones.filter((x) => x && x.name) : (names || []).filter(Boolean).map((name) => ({ name, transport: 'app' }));
  if (!list.length) return '';
  const and = (n) => (n.length === 1 ? n[0] : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`);
  const parts = [];
  for (const via of ['app', 'ntfy']) {
    const n = list.filter((x) => (x.transport || 'app') === via).map((x) => x.name);
    if (!n.length) continue;
    parts.push(parts.length ? `${and(n)} through ${PA_VIA[via]}` : `${and(n)} ${n.length === 1 ? 'gets' : 'get'} alerts through ${PA_VIA[via]}`);
  }
  return parts.join(', ') + '.';
}

// In the app: on or off as Android has it (the shell says, src/board.ts).
function paPaintApp() {
  const el = $('#pa-app');
  if (!el) return;
  const app = window.ravenryApp || {};
  const a = app.alerts;
  const can = typeof app.openAlertSettings === 'function';
  // Refused at the alerts' ask, or turned off in Android later: Android blocks them.
  const off = can && a && !a.on;
  el.className = 'hs-tok' + (a && a.on ? ' pa-on' : off ? ' pa-bad' : '');
  if (!can) el.textContent = 'Set in Android: Settings, Apps, Ravenry, Notifications';
  else if (!a) el.textContent = 'Reading...';
  else if (a.on) el.innerHTML = '<i class="pa-live"></i>On';
  else el.textContent = "Off: Android blocks Ravenry's alerts";
  const btns = $('#pa-app-btns');
  if (btns) btns.innerHTML = !can ? '' : off ? '<button class="btn pri pa-turn" data-pa="app-settings">Turn on</button>' : '<button class="btn sm" data-pa="app-settings">Change in Android</button>';
  const note = $('#pa-app-note');
  if (note) note.hidden = !off;
}
window.addEventListener('ravenry:alerts', () => { if (hs.open) paPaintApp(); });

// The card's rows from the status the server pushes.
function paPaintCard() {
  if (paInApp()) return paPaintApp();
  const el = $('#pa-status');
  if (!el) return;
  const s = paStatus() || { enabled: false, configured: false };
  // The phones that get alerts through the app; the channels are then the "also".
  const apps = paAppsLine(s.apps, s.phones);
  $('#pa-apps').textContent = apps;
  $('#pa-apps-row').hidden = !apps;
  $('#pa-on-l').textContent = `${apps ? 'Also send' : 'Send'} alerts to Telegram, Discord or Slack, or ntfy`;
  const b = $('#pa-on');
  b.classList.toggle('on', !!s.enabled);
  b.setAttribute('aria-checked', String(!!s.enabled));
  const last = s.last;
  el.className = 'hs-tok';
  if (!s.configured) el.textContent = 'Not set up';
  else if (s.enabled && last && !last.ok) {
    el.className = 'hs-tok pa-bad';
    el.textContent = `Last alert failed: ${last.error || 'no answer'}${last.retrying ? '. Trying again in 30 s' : ''}`;
  } else if (s.enabled) {
    el.className = 'hs-tok pa-on';
    const when = last ? (rel(new Date(last.at), paNow()) === 'now' ? 'Last alert just now' : `Last alert ${rel(new Date(last.at), paNow())} ago`) : 'No alert yet';
    el.innerHTML = `<i class="pa-live"></i>${esc(`On, ${s.channelLabel}. ${when}`)}`;
  } else el.textContent = `Off. ${s.channelLabel} is set up`;
  // The bell's own line: Mac notifications, separate from the phone.
  const dk = s.desktop || { enabled: true };
  const dl = dk.last;
  // macOS refused them: what to do about it, not macOS's own words.
  $('#pa-desk').textContent = dk.enabled && dl && !dl.ok && dl.denied ? 'The bell also sends these as Mac notifications, and macOS has not allowed them: turn them on in System Settings > Notifications > Ravenry.'
    : dk.enabled && dl && !dl.ok ? `The bell also sends these as Mac notifications. The last one failed: ${dl.error || 'no answer'}.`
    : `The bell also sends these as Mac notifications. ${dk.enabled ? 'On now.' : 'Off now.'}`;
  $('#pa-desk').classList.toggle('pa-bad', !!(dk.enabled && dl && !dl.ok));
  $('#pa-btns').innerHTML = s.configured
    ? `<button class="btn sm" data-pa="setup">Change</button><button class="btn sm" data-pa="card-test"${pa.card.state === 'sending' ? ' disabled' : ''}>Send a test</button>${paResHtml(pa.card)}`
    : '<button class="btn sm" data-pa="setup">Set up</button>';
}

async function paRefresh() {
  try { pa.status = await getJson('/api/alerts'); paPaintCard(); } catch { /* the snapshot's copy stands */ }
}

async function paCardClick(b) {
  if (b.dataset.pa === 'app-settings') { if (window.ravenryApp && window.ravenryApp.openAlertSettings) window.ravenryApp.openAlertSettings(); return; }
  const say = toaster();
  const s = paStatus() || {};
  if (b.id === 'pa-on') {
    if (!s.configured) return paOpen(true);
    const on = !s.enabled;
    pa.status = { ...s, enabled: on };
    paPaintCard();
    try { pa.status = await post('/api/alerts/switch', { enabled: on }); } catch (e) { pa.status = { ...s }; say.error(e.message); }
    return paPaintCard();
  }
  if (b.dataset.pa === 'setup') return paOpen(true);
  if (b.dataset.pa === 'card-test') {
    pa.card = { state: 'sending' };
    paPaintCard();
    try { await post('/api/alerts/test', {}); pa.card = { state: 'ok', text: 'Sent. Check your phone.' }; } catch (e) { pa.card = { state: 'bad', text: 'Not sent: ' + e.message }; }
    paPaintCard();
  }
}

// ---- the sheet

async function paOpen(fromCard) {
  pa.fromCard = !!fromCard;
  if (hs.open) closeHs();
  pa.sheet = true;
  pa.test = { state: 'idle', text: '' };
  pa.testOk = false;
  pa.msg = {};
  pa.edit = { telegram: false, webhook: false };
  pa.loading = true;
  paDrawSheet();
  await paLoad(true);
}

async function paLoad(first) {
  try {
    const r = await fetch('/api/alerts/setup');
    if (r.status === 401) signedOut();
    const j = await r.json().catch(() => ({}));
    if (r.status === 403) { pa.refused = j.error || 'Set this up on the Mac.'; pa.view = null; }
    else if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
    else {
      pa.refused = null;
      pa.view = j;
      pa.status = { enabled: j.enabled, configured: j.configured, channel: j.channel, channelLabel: j.channelLabel, last: j.last };
      if (first) pa.tab = j.channel || 'telegram';
    }
  } catch (e) { pa.refused = null; pa.view = null; pa.msg.load = e.message; }
  pa.loading = false;
  if (pa.sheet) paDrawSheet();
}

function paClose() {
  pa.sheet = false;
  const el = $('#pa-root');
  if (el) el.remove();
  // After this click is done, or the document's outside-click rule would
  // close the card again at once.
  if (pa.fromCard) setTimeout(openHs, 0);
}

const paErr = (k) => (pa.msg[k] ? `<div class="pa-res bad">${esc(pa.msg[k])}</div>` : '');
const paSaved = (val, link, act, extra = '') => `<div class="pa-frow"><div class="pa-field saved ${extra}"><span class="pa-val">${val}</span><span class="pa-ok">${HS_CHECK}Saved</span></div><button class="pa-link" data-pa="${act}">${link}</button></div>`;
const paInput = (id, ph, act, label) => `<div class="pa-frow"><input class="field pa-in mono" id="${id}" placeholder="${ph}" aria-label="${label}" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn sm" data-pa="${act}"${pa.busy[act] ? ' disabled' : ''}>Save</button></div>`;
const paStep = (n, title, body) => `<div class="pa-step"><span class="pa-n num">${n}</span><div class="pa-sb"><div>${title}</div>${body}</div></div>`;

function paSteps() {
  const v = pa.view;
  if (pa.tab === 'telegram') {
    const t = v.telegram;
    const tokenSaved = t.token && !pa.edit.telegram;
    const s1 = (tokenSaved ? paSaved(esc(t.token), 'Replace', 'tg-replace', 'mono') : paInput('pa-tg-token', '123456789:AAH...', 'tg-save', 'Bot token')
      + '<div class="pa-help">Send it /newbot and pick a name; it answers with the token.</div>') + paErr('tg');
    const s2 = (t.chat ? paSaved(`Chat found <span class="t3 mono">${esc(t.chat)}</span>`, 'Find again', 'tg-find')
      : `<div class="pa-frow"><button class="btn sm" data-pa="tg-find"${!t.token || pa.busy['tg-find'] ? ' disabled' : ''}>Find my chat</button></div>`) + paErr('chat');
    return paStep(1, 'Message <b class="pa-at">@BotFather</b>, paste the token', s1) + paStep(2, 'Send your bot a message, then Find my chat', s2);
  }
  if (pa.tab === 'webhook') {
    const w = v.webhook;
    const saved = w.url && !pa.edit.webhook;
    const s1 = (saved ? paSaved(esc(w.url), 'Replace', 'wh-replace', 'mono') : paInput('pa-wh-url', 'https://discord.com/api/webhooks/...', 'wh-save', 'Webhook URL')) + paErr('wh')
      + '<div class="pa-help">Discord: channel settings, Integrations, Webhooks, Copy URL. Slack: add the Incoming Webhooks app to a channel.</div>';
    return paStep(1, 'Paste a webhook URL', s1);
  }
  const n = v.ntfy;
  const s2 = `<div class="qr-tile pa-qr-tile">${n.qr}</div>
<div class="pa-topic"><span class="mono t3 pa-tv">${esc(n.topic)}</span><button class="pa-link" data-pa="nt-new">New topic</button></div>${paErr('nt')}
<div class="pa-help">On Android, ntfy opens on the topic and subscribes by itself.</div>
<div class="pa-help">On an iPhone, ntfy opens no codes: <button class="pa-link pa-inline" data-pa="nt-copy">Copy topic</button>, then in ntfy tap +, paste it and Subscribe.${pa.msg.copied ? ` <span class="pa-ok">${HS_CHECK}Copied</span>` : ''}</div>
<div class="pa-help">If the topic leaks, New topic cuts off every phone on the old one.</div>`;
  return paStep(1, 'Install ntfy (Android or iPhone)', '<div class="pa-help">From Google Play, F-Droid or the App Store.</div>') + paStep(2, 'Scan this code with the camera', s2);
}

function paSheetHtml() {
  const lead = '<div class="pa-help pa-lead">When a project starts needing you: a question, a hand-back, or a permission prompt.</div>';
  const privacy = `<div class="pa-note">${PA_LOCK}<span>Alerts say only which project needs you and why, never the session's text.</span></div>`;
  const ready = pa.view && pa.view.ready && pa.view.ready[pa.tab];
  const idle = !pa.refused && pa.tab === 'ntfy' && pa.test.state === 'idle' ? { state: 'idle', text: 'Subscribed? Send one to check.' } : pa.test;
  const test = `<div class="pa-test"><button class="btn sm" data-pa="test"${pa.test.state === 'sending' || (!pa.refused && !ready) ? ' disabled' : ''}>Send a test</button>${paResHtml(idle)}</div>`;
  let body;
  if (pa.loading) body = lead + '<div class="pa-help">Loading</div>';
  else if (pa.refused) body = lead + `<div class="pa-note pa-refused">${PA_LOCK}<span>${esc(pa.refused)}</span></div>` + test;
  else if (!pa.view) body = lead + `<div class="pa-res bad">${esc(pa.msg.load || 'Could not load the setup.')}</div>`;
  else {
    body = lead + `<div class="pa-lbl" id="pa-lbl">Send alerts to</div><div class="hs-seg pa-seg" role="group" aria-labelledby="pa-lbl">${PA_TABS.map(([k, l]) => `<button class="seg${pa.tab === k ? ' on' : ''}" data-pa-tab="${k}" aria-pressed="${pa.tab === k}">${l}</button>`).join('')}</div>`
      + paSteps() + test + privacy;
  }
  const foot = pa.testOk ? 'Arrived? Then you are set.' : pa.refused ? 'Tokens stay on the Mac.' : 'Saves as you go.';
  return `<div class="modal-back pa-back" id="pa-back"><div class="modal pa-sheet" role="dialog" aria-modal="true" aria-labelledby="pa-h">
<div class="pa-sh-h"><h2 id="pa-h">Set up phone alerts</h2><button class="x-btn" data-pa="close" aria-label="Close">&#215;</button></div>
<div class="pa-sh-b">${body}</div>
<div class="pa-sh-f"><span class="t3 pa-foot">${foot}</span><button class="btn sm${pa.testOk ? ' pri' : ''}" data-pa="done">Done</button></div>
</div></div>`;
}

// Redraws the sheet, keeping what is typed in a field and the focus.
function paDrawSheet() {
  let root = $('#pa-root');
  const keep = {};
  let focus = null;
  if (root) {
    for (const i of root.querySelectorAll('input')) keep[i.id] = i.value;
    focus = document.activeElement && root.contains(document.activeElement) ? document.activeElement.id || document.activeElement.dataset.pa || document.activeElement.dataset.paTab : null;
  } else {
    root = document.createElement('div');
    root.id = 'pa-root';
    $('#mc').appendChild(root);
    root.addEventListener('click', paSheetClick);
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('#pa-tg-token')) paSave('tg-save');
      if (e.key === 'Enter' && e.target.matches('#pa-wh-url')) paSave('wh-save');
    });
    focus = 'first';
  }
  root.innerHTML = paSheetHtml();
  $('#pa-back').classList.toggle('bottom', paPhone());
  for (const [id, v] of Object.entries(keep)) { const i = $('#' + id); if (i) i.value = v; }
  if (focus === 'first') { const f = root.querySelector('input') || root.querySelector('.x-btn'); if (f && !paPhone()) f.focus(); }
  else if (focus) { const f = $('#' + focus) || root.querySelector(`[data-pa="${focus}"],[data-pa-tab="${focus}"]`); if (f) f.focus(); }
}

async function paSave(act) {
  const map = { 'tg-save': ['#pa-tg-token', '/api/alerts/telegram', 'token', 'tg', 'telegram'], 'wh-save': ['#pa-wh-url', '/api/alerts/webhook', 'url', 'wh', 'webhook'] };
  const [sel, url, key, mk, ek] = map[act];
  const v = ($(sel) || {}).value || '';
  if (!v.trim()) { pa.msg[mk] = 'Paste it first.'; return paDrawSheet(); }
  pa.busy[act] = true;
  pa.msg[mk] = '';
  paDrawSheet();
  try {
    const r = await post(url, { [key]: v });
    pa.edit[ek] = false;
    if (r.note) pa.msg[mk] = r.note;
    $(sel) && ($(sel).value = '');
    await paLoad(false);
  } catch (e) { pa.msg[mk] = e.message; }
  pa.busy[act] = false;
  paDrawSheet();
}

async function paAct(act, url, mk) {
  pa.busy[act] = true;
  pa.msg[mk] = '';
  paDrawSheet();
  try { await post(url, {}); await paLoad(false); } catch (e) { pa.msg[mk] = e.message; }
  pa.busy[act] = false;
  paDrawSheet();
}

async function paSheetClick(e) {
  const say = toaster();
  if (e.target.id === 'pa-back') return paClose();
  const t = e.target.closest('[data-pa-tab]');
  if (t) { pa.tab = t.dataset.paTab; pa.test = { state: 'idle', text: '' }; pa.testOk = false; pa.msg = {}; return paDrawSheet(); }
  const b = e.target.closest('[data-pa]');
  if (!b || b.disabled) return;
  const a = b.dataset.pa;
  if (a === 'close') return paClose();
  if (a === 'tg-save' || a === 'wh-save') return paSave(a);
  if (a === 'tg-replace') { pa.edit.telegram = true; paDrawSheet(); return $('#pa-tg-token') && $('#pa-tg-token').focus(); }
  if (a === 'wh-replace') { pa.edit.webhook = true; paDrawSheet(); return $('#pa-wh-url') && $('#pa-wh-url').focus(); }
  if (a === 'tg-find') return paAct(a, '/api/alerts/telegram/find-chat', 'chat');
  if (a === 'nt-new') {
    if (!confirm('A new topic cuts off every phone on the old one. Make a new topic?')) return;
    return paAct(a, '/api/alerts/ntfy/new-topic', 'nt');
  }
  if (a === 'nt-copy') {
    try { await post('/api/alerts/ntfy/copy', {}); pa.msg.copied = true; } catch (err) { pa.msg.nt = err.message; }
    return paDrawSheet();
  }
  if (a === 'test') {
    pa.test = { state: 'sending' };
    paDrawSheet();
    try {
      const r = await post('/api/alerts/test', pa.refused ? {} : { channel: pa.tab });
      pa.test = { state: 'ok', text: 'Sent. Check your phone.' };
      pa.testOk = true;
      pa.status = { ...(pa.status || {}), ...r };
    } catch (err) { pa.test = { state: 'bad', text: 'Not sent: ' + err.message }; }
    return paDrawSheet();
  }
  if (a === 'done') {
    if (!pa.refused && pa.view) {
      try { pa.status = await post('/api/alerts/done', { channel: pa.tab, enable: pa.testOk }); } catch (err) { say.error(err.message); }
    }
    return paClose();
  }
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pa.sheet) paClose(); });
window.addEventListener('resize', () => { const b = $('#pa-back'); if (b) b.classList.toggle('bottom', paPhone()); });

// A phone whose key was replaced on the Mac: a plain screen, not a broken board.
function signedOut() {
  if (signedOut.done) return;
  signedOut.done = true;
  if (ui.es) ui.es.close();
  $('#mc').innerHTML = '<div class="signed-out" role="status"><p>Signed out. Scan the code on the Mac again.</p></div>';
}

async function checkSignedIn() {
  try { const r = await fetch('/api/whoami'); if (r.status === 401) signedOut(); } catch { /* the board is down; EventSource retries */ }
}

const STATE_OLD_MS = 10000, STATE_SETTLE_MS = 400, DECISION_NEWS_MS = 60000;
function connect() {
  const es = new EventSource('/api/events');
  ui.es = es;
  es.addEventListener('state', (ev) => takeState(ev.data));
  // The chat open here: its session wrote (the hub's chatwatch), what is new read at once.
  es.addEventListener('chat', (ev) => {
    let j = null;
    try { j = JSON.parse(ev.data); } catch { /* none */ }
    const c = dk.chat;
    if (c && j && j.key === c.key && !c.loading && ui.view === 'desk') loadDeskChat();
  });
  function applyState(snap) {
    if (snap.boardBuild) {
      if (!ui.boardBuild) { ui.boardBuild = snap.boardBuild; window.__rvBoardBuild = snap.boardBuild; } else if (snap.boardBuild !== ui.boardBuild) newBoard();
    }
    withCheckpoints(snap);
    const prev = ui.lastStates;
    const wasSnap = ui.snap;
    ui.snap = snap;
    noticeState(wasSnap, snap);
    if (snap.generatedAt && ui.skew == null) ui.skew = Date.now() - Date.parse(snap.generatedAt);
    ui.lastStates = Object.fromEntries(snap.projects.map((p) => [p.id, p.state]));
    if (Object.keys(prev).length) announce(prev, snap);
    if (ui.openAgainAt && Date.now() - ui.openAgainAt < 15000) openAgain(); else ui.openAgainAt = 0;
    deskChatFollow(snap);
    render();
    if (hs.open && snap.alerts) { pa.status = snap.alerts; paPaintCard(); }
    if (snap.projectsRoot) { pr.view = snap.projectsRoot; if (hs.open && !pr.waiting) prPaint(); prFirstRun(); }
  }
  // Back from a while away (the phone app frozen in the background), the stream hands over the states it held, the
  // oldest first (2026-11-30, the Android app: "seems to catch up every status changes because it keeps changing
  // what's displayed"). Each is the whole board: one older than STATE_OLD_MS by the hub's clock is only kept, and the
  // newest is drawn once the stream has caught up (a state of now, or STATE_SETTLE_MS with no other), never each in turn.
  let held = null, heldT = 0;
  function takeState(data) {
    const m = ui.skew == null ? null : /"generatedAt":"([^"]+)"/.exec(data.slice(0, 200));
    const at = m ? Date.parse(m[1]) : NaN;
    clearTimeout(heldT);
    if (Number.isFinite(at) && Date.now() - ui.skew - at > STATE_OLD_MS) {
      held = data;
      heldT = setTimeout(() => { const d = held; held = null; if (d) applyState(JSON.parse(d)); }, STATE_SETTLE_MS);
      return;
    }
    held = null;
    applyState(JSON.parse(data));
  }
  es.addEventListener('plan', (ev) => {
    const m = JSON.parse(ev.data);
    if (pl.pid && m.projectId === pl.pid) { pl.draft = m.draft; drawPlanSheet(); }
  });
  es.addEventListener('ideas', (ev) => {
    const prev = ui.ideas;
    ui.ideas = JSON.parse(ev.data);
    // Open the first of 3 new directions when they land.
    const lb = ui.ideas.lastBrainstorm;
    if (ui.wantBrainstorm && lb && (!prev || !prev.lastBrainstorm || prev.lastBrainstorm.at !== lb.at)) { ui.wantBrainstorm = false; ui.selIdea = lb.ids[0]; nt.mine('3 directions in Spark', null); }
    if (ui.view === 'ideas') { loadIdeasPage(); render(); }
  });
  // An agent saved the person's words in the decision ledger
  // (docs/DECISIONS.md): said at once, with Undo while its minute lasts.
  es.addEventListener('decision', (ev) => {
    let m = null;
    try { m = JSON.parse(ev.data); } catch { return; }
    // Rules holds the decisions (docs/NAVIGATION.md step 5): read again when one is saved, edited or taken back.
    if (ui.view === 'rules') loadRules();
    if (!m || m.type !== 'saved' || !m.decision || m.decision.by === 'person') return;
    // Said as just saved only in its minute: one saved while the phone was away, handed over on the way back, is not news.
    const at = Date.parse(m.decision.at || '');
    if (Number.isFinite(at) && Date.now() - (ui.skew || 0) - at > DECISION_NEWS_MS) return;
    noticeDecision(m.decision, m.undo_until || m.decision.undo_until || null, m.group || null);
  });
  // EventSource reconnects by itself; a phone signed out by New key gets 401.
  es.onerror = () => { checkSignedIn(); browserConn(es.readyState === EventSource.CLOSED ? 'offline' : 'reconnecting'); };
  es.addEventListener('open', () => browserConn('up'));
}

// ------------------------------------------------------------ Alerts on this iPhone (#iphone)
// The page the Mac's Add an iPhone code opens in the iPhone's Safari
// (docs/PHONE.md section 4, "An iPhone through ntfy"): the code signs
// Safari in and lands here. 1 Get ntfy, 2 Copy the code (a topic made for
// this iPhone, onto its own clipboard), 3 Send a test, then It arrived,
// which puts the iPhone in the Mac's phones list.
const IPH_STORE = 'https://apps.apple.com/app/ntfy/id1625396347';
const iph = { open: false, s: null, error: null, test: null, done: false, copied: false };
function iphHtml() {
  const s = iph.s;
  const head = `<div class="iph-brand">${$('.mc-mark') ? $('.mc-mark').outerHTML : ''}<b>Ravenry</b></div><h2 class="iph-h">Alerts on this iPhone</h2>`;
  if (iph.error && !s) return `${head}<div class="iph-w">${esc(iph.error)}</div><button class="btn" data-iph="again">Try again</button>`;
  if (!s) return `${head}<div class="iph-w">Reading...</div>`;
  const own = !/^https:\/\/ntfy\.sh$/.test(s.server || '');
  const res = (r) => (!r ? '' : `<div class="iph-res ${r.ok ? 'ok' : 'bad'}" role="status">${esc(r.text)}</div>`);
  const step3 = iph.done
    ? `<div class="iph-res ok" role="status">Done. This iPhone gets alerts from ${esc(s.mac)}.</div><div class="iph-acts"><button class="btn" data-iph="board">Open the board</button></div>`
    : `<div class="iph-acts"><button class="btn" data-iph="test"${iph.test && iph.test.sending ? ' disabled' : ''}>Send a test</button><button class="btn" data-iph="arrived">It arrived</button></div>${res(iph.test && !iph.test.sending ? iph.test : null)}`;
  return `${head}<div class="iph-w">From ${esc(s.mac)}, through the ntfy app.</div>
<section class="iph-step"><div class="iph-k">1 · Get ntfy</div>Free on the App Store.<div class="iph-acts"><a class="btn" href="${IPH_STORE}" target="_blank" rel="noopener">Get ntfy</a></div></section>
<section class="iph-step"><div class="iph-k">2 · Subscribe</div>In ntfy: +, paste, Subscribe.${own ? `<div class="iph-srv">On ${esc(s.server.replace(/^https?:\/\//, ''))}: in ntfy, turn on Use another server and type it.</div>` : ''}<input class="iph-code" id="iph-code" readonly value="${esc(s.topic)}" aria-label="The code"><div class="iph-acts"><button class="btn pri" data-iph="copy">${iph.copied ? 'Copied' : 'Copy the code'}</button></div></section>
<section class="iph-step"><div class="iph-k">3 · Check</div>${step3}</section>`;
}
function iphPaint() {
  let el = $('#iph');
  if (!iph.open) { if (el) el.remove(); document.body.classList.remove('iph-on'); return; }
  if (!el) { el = document.createElement('div'); el.id = 'iph'; el.className = 'iph'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Alerts on this iPhone'); $('#mc').appendChild(el); }
  document.body.classList.add('iph-on');
  el.innerHTML = `<div class="iph-in">${iphHtml()}</div>`;
}
async function iphOpen() {
  iph.open = true;
  iph.error = null;
  iphPaint();
  try { iph.s = await post('/api/alerts/iphone/start', {}); } catch (e) { iph.error = `Could not make a code: ${e.message}`; }
  iphPaint();
}
function iphClose() {
  iph.open = false;
  iphPaint();
  if (location.hash === '#iphone') history.replaceState(null, '', location.pathname + location.search);
}
// The code onto this iPhone's clipboard. Safari on the Mac's Wi-Fi address
// is not a secure page, so the clipboard API is not there: the visible
// field is selected and copied, the way iOS allows it.
function iphCopy() {
  const t = iph.s && iph.s.topic;
  if (!t) return Promise.resolve(false);
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t).then(() => true, () => false);
  const f = $('#iph-code');
  if (!f) return Promise.resolve(false);
  f.readOnly = false;
  f.focus({ preventScroll: true });
  f.setSelectionRange(0, t.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  f.readOnly = true;
  f.blur();
  return Promise.resolve(ok);
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-iph]');
  if (!b) return;
  const a = b.dataset.iph;
  if (a === 'again') return iphOpen();
  if (a === 'board') return iphClose();
  if (a === 'copy') {
    const ok = await iphCopy();
    iph.copied = ok;
    iphPaint();
    if (ok) toast('Copied. In ntfy, tap +, paste it and tap Subscribe.'); else failed('Copy did not work. Press and hold the code to copy it.');
    return;
  }
  if (a === 'test') {
    iph.test = { sending: true };
    iphPaint();
    try { await post('/api/alerts/iphone/test', { id: iph.s.id }); iph.test = { ok: true, text: 'Sent. It arrives in ntfy in a few seconds.' }; } catch (err) { iph.test = { ok: false, text: `Not sent: ${err.message}` }; }
    iphPaint();
    return;
  }
  if (a === 'arrived') {
    try { await post('/api/alerts/iphone/confirm', { id: iph.s.id }); iph.done = true; } catch (err) { iph.test = { ok: false, text: err.message }; }
    iphPaint();
  }
});

// Boot
const q = new URLSearchParams(location.search);
applyTheme(q.get('theme') || store.get('theme', 'dark'));
paintBell();
// #<project>/<session> (an alert about a session, server/alerts.mjs
// sessionUrl): the project, with that session chosen by its Claude session
// id or its tab. Split before decoding: a / in either is %2F.
function sessionFromHash(raw) {
  const i = raw.indexOf('/');
  if (raw.startsWith('/') || i < 0) return null;
  try { return { pid: decodeURIComponent(raw.slice(0, i)), key: decodeURIComponent(raw.slice(i + 1)) }; } catch { return null; }
}
if (location.hash === '#iphone') iphOpen();
layoutNow();
const hs0 = sessionFromHash(location.hash.slice(1));
if (hs0) { ui.wantSession = hs0; history.replaceState(null, '', '#' + encodeURIComponent(hs0.pid)); }
const h0 = location.hash === '#iphone' ? '' : decodeURIComponent(location.hash.slice(1));
// The phone, a project asked for by an older way in (docs/NAVIGATION.md, "Ways into a project on the phone"): a bare
// #<project> (what select wrote up to 0.1.78, kept by a reload or the app's saved page), #<project>/<session> (an
// alert's), #/projects/<project>, ?p=<project>: its page on the Desk, a session's chat over it once it is on the board.
const phoneAsk = !deskNav() ? null
  : hs0 ? hs0.pid
    : h0 && !h0.startsWith('/') ? h0
      : h0.startsWith('/projects/') ? h0.slice('/projects/'.length)
        : !h0 && q.get('p') ? q.get('p') : null;
if (phoneAsk && hs0) ui.wantChat = { ...hs0, at: Date.now() };
// The phone's home is the Desk: the Projects an older board kept as its last page (its home up to 0.1.78) is not it.
const storedView = () => { const v = store.get('view', deskNav() ? 'desk' : 'projects'); return deskNav() && (v === 'projects' || (padA() && v === 'more')) ? 'desk' : v; };
ui.view = phoneAsk ? `desk/project/${encodeURIComponent(phoneAsk)}` : h0.startsWith('/') ? h0.slice(1) : (q.get('view') || (h0 ? 'projects' : storedView()));
// #/desk/trace/<project>/<tab>: a session's Trace, read once the page is up.
let traceAtStart = null;
if (ui.view.startsWith('desk/trace/')) { traceAtStart = ui.view.slice('desk/trace/'.length); ui.view = 'desk'; }
// #/desk/live/<project>/<tab>: a session's Live screen, read once the page is up.
let liveAtStart = null;
if (ui.view.startsWith('desk/live/')) { liveAtStart = ui.view.slice('desk/live/'.length); ui.view = 'desk'; }
// #/desk/proof/<work>/<n>: a proof full screen, once the page is up.
let proofAtStart = null;
if (ui.view.startsWith('desk/proof/')) { const [w, n] = ui.view.slice('desk/proof/'.length).split('/'); proofAtStart = { work: decodeURIComponent(w || ''), i: Number(n) }; ui.view = 'desk'; }
// #/desk/talk: Talk, once the page is up.
let talkAtStart = false;
if (ui.view === 'desk/talk') { talkAtStart = true; ui.view = 'desk'; }
// #/desk/project/<id>: a project's page (docs/NAVIGATION.md), once the page is up.
let projectAtStart = null;
if (ui.view.startsWith('desk/project/')) { projectAtStart = decodeURIComponent(ui.view.slice('desk/project/'.length)); ui.view = 'desk'; if (phoneAsk) history.replaceState(null, '', `#/desk/project/${encodeURIComponent(projectAtStart)}`); }
// #/desk/<key>: the Desk, landed on that call.
if (ui.view.startsWith('desk/')) { dk.want = ui.view.slice(5); ui.view = 'desk'; history.replaceState(null, '', '#/desk'); }
// #/plan/<project>, #/plans, #/objectives: retired (step 6), the project's page or the Desk.
if (ui.view.startsWith('plan/')) { projectAtStart = decodeURIComponent(ui.view.slice(5)); ui.view = 'desk'; history.replaceState(null, '', `#/desk/project/${encodeURIComponent(projectAtStart)}`); }
else if (ui.view === 'plans' || ui.view === 'objectives') { ui.view = 'desk'; history.replaceState(null, '', '#/desk'); }
else if (!PAGES.some(([k]) => k === ui.view) && !ui.view.startsWith('page/')) ui.view = 'projects';
$('#mc').classList.toggle('not-projects', ui.view !== 'projects' && ui.view !== 'plan');
// Asked: the plan of a project, a link to a project or one of its sessions
// (an alert's), ?p=. A #<project> that is only this board's own last pick
// (written by select below, kept by a reload or the phone app's saved
// page) asks nothing: openOn decides, with that pick as this device's.
const echo = !hs0 && h0 && !h0.startsWith('/') && (store.get('pick', null) || {}).id === h0;
ui.sel = phoneAsk || ui.planFor || (!echo && !h0.startsWith('/') && h0) || q.get('p') || null;
ui.openPending = !ui.sel;
if (ui.sel) notePick(ui.sel, null);
ui.selIdea = q.get('idea') || store.get('selIdea', null);
if (ui.view === 'ideas') loadIdeas();
if (ui.view === 'rules') loadRules();
if (ui.view === 'ship') loadShip();
connect();
if (traceAtStart) openDeskTrace(traceAtStart);
if (liveAtStart) openDeskLive(liveAtStart);
if (proofAtStart) openDeskProof(proofAtStart.work, proofAtStart.i);
if (talkAtStart) openDeskTalk();
if (projectAtStart) openDeskProject(projectAtStart);
if (q.get('modal') === 'new') openModal({ mode: 'new' });
// Only the Mac shows the phone button. A phone just signed in gets one toast.
loadPsWords();
fetch('/api/whoami').then((r) => r.json()).then((w) => { ui.local = !!w.local; $('#phone-anchor').hidden = !w.local; if (ui.modal && ui.modal.mode === 'new') renderFolder(); prFirstRun(); if (ui.snap) render(); }).catch(() => {});
if (/(?:^|;\s*)mc_new=1/.test(document.cookie)) {
  document.cookie = 'mc_new=; Max-Age=0; Path=/; SameSite=Strict';
  nt.mine('Signed in. This phone stays signed in until you press New key on the Mac.', null);
}

// A typed or linked #/view or #project switches without a reload.
window.addEventListener('hashchange', () => {
  if (location.hash === '#iphone') { iphOpen(); return; }
  const hs = sessionFromHash(location.hash.slice(1));
  // The phone and the iPad: a project asked for by an older way in, its page (and a session's chat over it), as at a cold start.
  if (deskNav()) {
    const hh = decodeURIComponent(location.hash.slice(1));
    const ask = hs ? hs.pid : hh && !hh.startsWith('/') ? hh : hh.startsWith('/projects/') ? hh.slice('/projects/'.length) : null;
    if (ask) {
      if (hs) ui.wantChat = { ...hs, at: Date.now() };
      openProjectPage(ask, { pick: !hs });
      if (hs) wantChatNow();
      return;
    }
  }
  if (hs) { ui.wantSession = hs; history.replaceState(null, '', '#' + encodeURIComponent(hs.pid)); if (ui.sel === hs.pid && ui.view === 'projects') { render(); return; } }
  const h = decodeURIComponent(location.hash.slice(1));
  if (h.startsWith('/')) setView(h.slice(1), { push: false });
  else if (h) { if (ui.view !== 'projects') { ui.sel = h; setView('projects', { push: false }); } else select(h); }
});
