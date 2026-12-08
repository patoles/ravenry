// The iPad held sideways (docs/NAVIGATION.md, "The iPad"; the maintainer,
// 2026-12-08, on "Which layout for the iPad?": "Mac carried over on
// landscape, and phone on portrait"; the iPad pictures A,
// ipad-A-desk-sideways.png and ipad-A-project-sideways.png): the Mac's Desk
// carried over. The sidebar (Desk, Talk, Ideas, Rules, Ship, Pages with
// their counts, the projects grouped Needs you, Working, Waiting on others,
// Idle, New project, This iPad at the foot), the top bar (the page's name,
// the plan usage's tightest window, N working, the calls, New work) and the
// head of the panel on the right (a session's Chat, Live screen and Trace).
// Pure: what app.js measured turned into HTML; app.js draws it and wires the
// taps. What fills the middle and the panel (the Desk's cards, a project's
// page, a chat, a Trace, a Live screen) is the phone's own (desk-view.js).
// Upright, in Split View and in Slide Over the iPad draws the phone's board.

import { esc, DI } from './desk-view.js';

const X = '<svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>';
const PLUS = '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>';
const CHEV = '<svg width="11" height="11" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 5l5 5-5 5"/></svg>';
const DOWN = '<svg width="11" height="11" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8l5 5 5-5"/></svg>';
const GAUGE = '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M3.5 14a6.5 6.5 0 1 1 13 0"/><path d="M10 14l3-4"/></svg>';
const EYE = '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z"/><circle cx="10" cy="10" r="2.4"/></svg>';
const COG = '<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="2.6"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4"/></svg>';
const DOTS = '<svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="4.2" cy="10" r="1.6"/><circle cx="10" cy="10" r="1.6"/><circle cx="15.8" cy="10" r="1.6"/></svg>';

/**
 * The sidebar. `s`: { on (the page shown: 'desk', 'talk', 'ideas', 'rules', 'ship', 'pages', 'project:<id>'), pages:
 * [{ key, name, icon, count, cls }], groups: [{ head, rows: [{ id, name, dot, right, cls }], fold: null | { open, n } }],
 * newProject, device, empty }.
 */
export function padSideHtml(s) {
  const row = (key, attrs, mark, name, count, cls = '') => {
    const on = s.on === key;
    return `<button class="ipd-row${on ? ' on' : ''}" ${attrs}${on ? ' aria-current="page"' : ''}>${mark}<span class="ipd-n">${esc(name)}</span>${count ? `<span class="ipd-c ${cls}">${count}</span>` : ''}</button>`;
  };
  const pages = s.pages.map((p) => row(p.key, `data-ipd="${esc(p.key)}"`, `<span class="ipd-ic">${p.icon}</span>`, p.name, p.count, p.cls)).join('');
  const groups = s.groups.map((g) => {
    const rows = g.rows.map((r) => row(`project:${r.id}`, `data-ipd="project" data-ipd-id="${esc(r.id)}"`, `<i class="ipd-dot ${esc(r.dot)}"></i>`, r.name, r.right ? esc(r.right) : '', r.cls)).join('');
    const head = g.fold
      ? `<button class="ipd-gh ipd-fold" data-ipd="idle" aria-expanded="${g.fold.open ? 'true' : 'false'}"><span>${esc(g.head)} · ${g.fold.n}</span>${g.fold.open ? DOWN : CHEV}</button>`
      : `<div class="ipd-gh"><span>${esc(g.head)}</span></div>`;
    return `<div class="ipd-g">${head}${rows}</div>`;
  }).join('');
  return `<nav class="ipd-pages" aria-label="${esc(s.pagesLabel || 'Pages')}">${pages}</nav>
<div class="ipd-list" aria-label="${esc(s.projectsLabel || 'Projects')}">${groups}${s.empty ? `<p class="ipd-empty">${esc(s.empty)}</p>` : ''}<button class="ipd-row ipd-new" data-ipd="new-project"><span class="ipd-ic">${PLUS}</span><span class="ipd-n">${esc(s.newProject)}</span></button></div>
<div class="ipd-foot"><button class="ipd-row ipd-dev" data-act="pn-app"><span class="ipd-ic">${COG}</span><span class="ipd-n">${esc(s.device)}</span></button><button class="ipd-more" data-ipd="menu" aria-label="${esc(s.menuLabel || 'More')}" aria-haspopup="menu" aria-expanded="${s.menuOpen ? 'true' : 'false'}">${DOTS}</button></div>`;
}

/**
 * The top bar. `h`: { title, sub (grey words after it: "a project"), usage: { pct, words } | null, working, workingWords,
 * calls, callsWords, newWork, newWorkAttrs, logo }.
 */
export function padHeadHtml(h) {
  const usage = h.usage ? `<button class="ipd-chip ipd-usage" data-usage-open aria-haspopup="dialog" aria-label="${esc(`${h.usage.pct}% ${h.usage.words}`)}">${GAUGE}<span class="ubar${h.usage.pct >= 80 ? ' hi' : ''}"><i style="width:${Math.max(h.usage.pct > 0 ? 6 : 0, Math.min(100, h.usage.pct))}%"></i></span><b>${h.usage.pct}%</b><span class="w">${esc(h.usage.words)}</span></button>` : '';
  const working = h.working ? `<button class="ipd-chip work" data-ipd="jump" data-ipd-to="moving"><i></i>${esc(h.workingWords)}</button>` : '';
  const calls = h.calls ? `<button class="ipd-chip you" data-ipd="jump" data-ipd-to="calls"><i></i>${esc(h.callsWords)}</button>` : '';
  return `<span class="ipd-logo">${h.logo}</span><h1 class="ipd-title">${esc(h.title)}</h1>${h.sub ? `<span class="ipd-sub">${esc(h.sub)}</span>` : ''}${h.conn || ''}<span class="ipd-sp"></span>${usage}${working}${calls}<button class="ipd-nw" ${h.newWorkAttrs}>${PLUS}<span>${esc(h.newWork)}</span></button>`;
}

/**
 * The panel's head over a session's Chat, Live screen or Trace (the Mac's panel): its tag, its model, its "..." (the
 * session's sheet), Close; the project bold and the title under it; the tabs, and the context meter on Chat.
 * `p`: { tab ('chat' | 'live' | 'trace'), key ('<project>/<tab>'), projectName, title, tag, machine (HTML), model,
 * more (HTML), ctx: { pct } | null, words: { chat, live, trace, close, context } }.
 */
export function padPanelHeadHtml(p) {
  const w = p.words;
  const tab = (k, ic, label) => `<button class="ipd-tab${p.tab === k ? ' on' : ''}" data-ipd="tab" data-ipd-tab="${k}" data-ipd-key="${esc(p.key)}" role="tab" aria-selected="${p.tab === k ? 'true' : 'false'}">${ic}${esc(label)}</button>`;
  const ctx = p.ctx && p.tab === 'chat' ? `<span class="ipd-ctx" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p.ctx.pct)}"><span class="m"><i style="width:${Math.max(4, Math.min(100, p.ctx.pct))}%"></i></span>${esc(w.context)}</span>` : '';
  return `<div class="ipd-ph1">${p.tag ? `<span class="dk-tag dash">${esc(p.tag)}</span>` : ''}${p.machine || ''}<span class="ipd-sp"></span>${p.model ? `<span class="ipd-model"><i></i>${esc(p.model)}</span>` : ''}${p.more || ''}<button class="ipd-x" data-ipd="close" aria-label="${esc(w.close)}">${X}</button></div>
<div class="ipd-ph2"><span class="ipd-pn">${esc(p.projectName)}</span>${p.title ? `<span class="ipd-pt">${esc(p.title)}</span>` : ''}</div>
<div class="ipd-tabs" role="tablist"${p.tabs === false ? ' hidden' : ''}>${tab('chat', DI.chat, w.chat)}${tab('live', EYE, w.live)}${tab('trace', DI.trace, w.trace)}<span class="ipd-sp"></span>${ctx}</div>`;
}
