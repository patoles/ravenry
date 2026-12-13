// Talk on the phone (docs/TALK.md, docs/PHONE.md "Talk on the phone"; the
// person's pick, phone picture C of the talk1 round: "Talk on the phone is
// picture C: reached from a Talk row at the top of the Desk (not a new tab);
// it opens on Came out of this with a Talk tab beside it (tap or swipe), each
// item jumps to its reply, marked with what came out of it"). Pure: state.talk
// (hub/server/talk.mjs view) and state.works turned into the Desk's Talk row,
// the page's two tabs, its message box and its sheets. app.js draws it, wires
// the taps and posts the person's words to the hub's talk routes (POST
// /api/talk/say, model, stop, end, item). Plain ES module, read by app.js and
// by apps/phone/tools/desk-talk-check.mjs.

import { esc, clock, md, span } from './desk-view.js';

const svg = (d, w = 18, extra = '') => `<svg class="ic" width="${w}" height="${w}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
export const TKI = {
  talk: svg('<path d="M4 5.5h12a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3H4A1.5 1.5 0 0 1 2.5 13V7A1.5 1.5 0 0 1 4 5.5z"/>', 18),
  chev: svg('<path d="M7.5 4.5l5.5 5.5-5.5 5.5"/>', 16),
  down: svg('<path d="M5 7.5l5 5 5-5"/>', 14),
  mic: svg('<rect x="7.5" y="2.5" width="5" height="9" rx="2.5"/><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5"/>', 20),
  send: svg('<path d="M10 16V4.5M5 9.5l5-5 5 5"/>', 20),
  stop: '<svg class="ic" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="2" y="2" width="10" height="10" rx="2" fill="currentColor"/></svg>',
  newest: svg('<path d="M10 4.5V16M5 11l5 5 5-5"/>', 16),
  folder: svg('<path d="M2.5 6A1.5 1.5 0 0 1 4 4.5h3.5l1.5 2h7A1.5 1.5 0 0 1 17.5 8v6.5A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5z"/>', 14),
  plus: svg('<path d="M10 4.5v11M4.5 10h11"/>', 15),
  check: svg('<path d="M4.5 10.5l3.5 3.5 7.5-8"/>', 15),
  more: '<svg class="ic" width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><circle cx="4.5" cy="10" r="1.6" fill="currentColor"/><circle cx="10" cy="10" r="1.6" fill="currentColor"/><circle cx="15.5" cy="10" r="1.6" fill="currentColor"/></svg>',
};

const KINDS = ['decided', 'work', 'open'];
const KIND_WORD = { decided: 'talk.decided', work: 'talk.becameWork', open: 'talk.stillOpen' };
const KIND_CLS = { decided: 'dec', work: 'wk', open: 'op' };
const KIND_DOT = { decided: '--ok', work: '--work', open: '--you' };

/** A model family as the page colours it: opus, fable, sonnet, else other (grey). */
export const famOf = (f) => (['opus', 'fable', 'sonnet'].includes(f) ? f : 'other');
const dot = (f, s = 8) => `<i class="tk-d f-${famOf(f)}" style="width:${s}px;height:${s}px"></i>`;
const tokDot = (v, s = 7) => `<i class="tk-d" style="background:var(${v});width:${s}px;height:${s}px"></i>`;
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/** "{model} answers next" with the model bold and the rest grey. */
function boldModel(words, name) {
  const [a, b = ''] = String(words).split('\u0000');
  return `${a ? `<span>${esc(a)}</span>` : ''}<b>${esc(name)}</b>${b ? `<span>${esc(b)}</span>` : ''}`;
}

/** The items still standing (not struck), and how many of each kind. */
export function counts(items) {
  const live = (items || []).filter((i) => !i.struck);
  const by = Object.fromEntries(KINDS.map((k) => [k, live.filter((i) => i.kind === k).length]));
  return { live: live.length, ...by };
}

/** The page's subtitle: "Not tied to any work yet", "Made a piece of work", or "No talk open". Work waiting for a new project is not made yet. */
export function talkSub(tk, t) {
  if (!tk || !tk.open) return t('talk.nothingOpen');
  const made = (tk.items || []).filter((i) => i.kind === 'work' && i.work && !i.struck).length;
  return made === 0 ? t('talk.notTied') : t(made === 1 ? 'talk.madeOne' : 'talk.madeN', { n: made });
}

/** The tab the page opens on: Came out of this, unless there is nothing at all to show there. */
export function firstTab(tk) {
  if (!tk) return 'talk';
  return tk.open || (tk.past || []).length ? 'out' : 'talk';
}

// ------------------------------------------------------------ the Desk's Talk row

/** The row under the Desk's chips: the lead's model, its last reply, what came out. A link to #/desk/talk. */
export function talkRowHtml(tk, o) {
  if (!tk || !tk.lead) return '';
  const { t } = o;
  const lead = tk.lead;
  const msgs = (tk.talk && tk.talk.messages) || [];
  const last = [...msgs].reverse().find((m) => m.kind === 'reply' && (m.text || m.partial));
  let line;
  if (tk.open && tk.talk && tk.talk.replying) line = `<span class="live"></span>${esc(t('talk.answering', { model: (last && last.model && last.model.name) || lead.name }))}`;
  else if (tk.open && last && last.text) line = `<b>${esc((last.model && last.model.name) || lead.name)}:</b> ${esc(oneLine(last.text))}`;
  else if (tk.open && msgs.length) { const you = [...msgs].reverse().find((m) => m.kind === 'you'); line = you ? `<b>${esc(t('desk.chatYou'))}:</b> ${esc(oneLine(you.text))}` : esc(t('ptalk.rowIdle')); }
  else line = esc(t('ptalk.rowIdle'));
  const c = counts(tk.items);
  const kinds = KINDS.filter((k) => c[k]).map((k) => tokDot(KIND_DOT[k])).join('');
  const out = tk.open && c.live ? `<div class="out"><span class="k"><span class="dots">${kinds}</span>${esc(t('ptalk.cameOutN', { n: c.live }))}</span>${c.open ? `<span class="k op">${esc(t('ptalk.stillOpenN', { n: c.open }))}</span>` : ''}</div>` : '';
  return `<div class="tk-desk"><a class="tk-row" href="#/desk/talk" data-tk-row aria-label="${esc(t('talk.rowA11y', { model: lead.name }))}"><span class="a">${TKI.talk}<b>${esc(t('talk.title'))}</b><span class="m">${dot(lead.family)}${esc(lead.name)}</span></span><span class="last">${line}</span>${out}</a></div>`;
}

// ------------------------------------------------------------ the two tabs

export function talkSegHtml(tk, tab, t) {
  const n = counts(tk && tk.items).live;
  const b = (k, words, extra = '') => `<button class="${tab === k ? 'on' : ''}" data-tk="tab" data-tk-tab="${k}" role="tab" aria-selected="${tab === k}">${esc(words)}${extra}</button>`;
  return `<div class="in" role="tablist">${b('out', t('talk.cameOut'), n ? `<span class="c">${n}</span>` : '')}${b('talk', t('ptalk.tabTalk'))}</div>`;
}

// ------------------------------------------------------------ a piece of work that needs a new project

/** A project's folder name as the hub makes it from a name (server/registry.mjs slug). */
export function slugOf(name) {
  return String(name || '').toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
}
/** Whether an item is a piece of work waiting for its new project (Make the project not tapped yet). One left waiting
 * beside its group's made project (`joins`, a talk from 0.1.147 and earlier) is part of the made group instead. */
export const waitsForProject = (i) => !!(i && i.kind === 'work' && i.newProject && !i.work && !i.newProject.joins);
// One new project, one group (2026-12-13: two pieces of work for one new project drew two strips and two notes): the
// hub's newProject.group, the same for every piece of work the lead wrote for that project in the talk.
const npGroupId = (i) => (i.newProject && i.newProject.group) || i.id;
/** The pieces of work of an item's group as drawn: not struck, in the lead's order, made ones with those that join them. */
export function npGroup(items, i) {
  const g = npGroupId(i);
  return (items || []).filter((x) => x.kind === 'work' && x.newProject && !x.struck && npGroupId(x) === g);
}
/** `list` as its lines in Came out of this: [item, group] each, the pieces of work waiting for one new project as one
 * line (struck ones apart from the others), every other item on its own. */
export function npEntries(list) {
  const out = [], at = new Map();
  for (const i of list || []) {
    if (!waitsForProject(i)) { out.push([i, [i]]); continue; }
    const k = `${npGroupId(i)}|${i.struck ? 's' : ''}`;
    if (at.has(k)) at.get(k).push(i);
    else { const g = [i]; at.set(k, g); out.push([i, g]); }
  }
  return out;
}
/** The name in the strip and the note: the person's while they change it (`names`, one for both), else the lead's. */
export const npName = (i, names) => (names && names[i.id] != null ? names[i.id] : (i.newProject && i.newProject.name) || '');
/** "~/Projects/amplification-map": where Make the project puts it. */
export const npFolder = (root, name) => `${String(root || '~/Projects').replace(/\/+$/, '')}/${slugOf(name)}`;

/**
 * The strip of a new project (the person's pick C, 2026-12-08): the same under the lead's reply (`where` 'reply') and on
 * its note in Came out of this ('note'): the project's name (one name for both), Make the project, the folder it makes.
 * One strip for the whole group (`g`: its pieces of work, the first one's id naming it; an item alone is a group of
 * one). Once made: "<project> made in <folder>. The work is recorded in it." (N pieces of work: said so) with Start it
 * for each nobody started, and Record it in <project> for one left waiting beside it. `o`: { t, names, root, works,
 * busy, np (the refusal by item: { error, code, project }) }.
 */
export function npStripHtml(g, o, where) {
  const { t } = o;
  const grp = Array.isArray(g) ? g : [g];
  const i = grp[0];
  const id = esc(i.id);
  const busy = o.busy && o.busy.has(`np:${i.id}`);
  const lead = grp.find((x) => x.work && x.newProject && x.newProject.made) || grp.find((x) => x.work);
  if (lead) {
    const np = lead.newProject || {};
    const made = np.made, into = np.into;
    const rec = grp.filter((x) => x.work), left = grp.filter((x) => !x.work);
    const n = rec.length;
    const folder = (words) => esc(words).replace('\u0000', `<code>${esc((made && made.folder) || '')}</code>`);
    const when = made && Number.isFinite(Date.parse(made.at)) && (o.now || Date.now()) - Date.parse(made.at) >= 60000 ? t('talk.npAgo', { time: span(made.at, o.now) }) : t('talk.npJustNow');
    // The project by the name typed ("Episode tutor"), as New work and New project name theirs, not its folder's.
    const pname = (made && (made.name || made.projectName)) || (into && into.projectName) || lead.work.projectName || '';
    const head = !made
      ? `<div class="tk-np-ok">${TKI.check}<span>${esc(t('talk.npRecordedIn', { project: pname }))}</span></div>`
      : where === 'note'
        ? `<div class="tk-np-ok">${TKI.check}<span>${folder(n > 1 ? t('talk.npProjectMadeN', { when, folder: '\u0000', n }) : t('talk.npProjectMade', { when, folder: '\u0000' }))}</span></div>`
        : `<div class="tk-np-ok">${TKI.check}<span><b>${esc(pname)}</b> ${folder(n > 1 ? t('talk.npMadeInN', { folder: '\u0000', n }) : t('talk.npMadeIn', { folder: '\u0000' }))}</span></div>`;
    if (where === 'note') return head;
    const runs = rec.filter((x) => notStarted(x, o.works)).map((x) => {
      const w = workOf(x, o.works);
      const runWords = [...(grp.length > 1 ? [x.work.title || ''] : []), t('talk.notStarted'), ...(w && w.total ? [] : [t('talk.noDoneWhenYet')])].join(' · ');
      return `<div class="tk-np-run"><button class="co-btn pri" data-tk="start" data-tk-id="${esc(x.id)}"${o.busy && o.busy.has(`item:${x.id}`) ? ' disabled' : ''}>${esc(t('talk.startIt'))}</button><span>${esc(runWords)}</span></div>`;
    }).join('');
    const project = (lead.project || lead.work.project || '');
    const lefts = left.map((x) => `<div class="tk-np-run"><button class="co-btn" data-tk="np-into" data-tk-id="${esc(x.id)}" data-tk-p="${esc(project)}"${o.busy && o.busy.has(`np:${x.id}`) ? ' disabled' : ''}>${esc(t('talk.npRecordInIt', { project: pname }))}</button><span>${esc(`${(x.newProject && (x.newProject.title || x.newProject.name)) || ''} · ${t('talk.npNotRecordedYet')}`)}</span></div>`).join('');
    return `<div class="tk-np made" data-tk-np="${id}">${head}${runs}${lefts}</div>`;
  }
  const n = grp.length;
  const name = npName(i, o.names);
  const field = `<input class="tk-np-in" data-tk-name="${id}" value="${esc(name)}" autocomplete="off" autocapitalize="sentences" enterkeyhint="go" maxlength="80" aria-label="${esc(t('talk.npName'))}">`;
  const go = `<button type="submit" class="co-btn pri tk-np-go"${busy ? ' disabled' : ''}>${TKI.plus}${esc(t('talk.npMake'))}</button>`;
  const dir = `<div class="tk-np-dir">${TKI.folder}<code data-tk-dir="${id}">${esc(npFolder(o.root, name))}</code>${where === 'reply' ? `<span>${esc(t('talk.npNewFolder'))}</span>` : ''}</div>`;
  const why = o.np && o.np[i.id];
  const refused = why ? `<div class="tk-err">${esc(why.error || '')}</div>${why.code === 'project' && why.project ? `<button type="button" class="co-btn" data-tk="np-into" data-tk-id="${id}" data-tk-p="${esc(why.project.id)}"${busy ? ' disabled' : ''}>${esc(t(n > 1 ? 'talk.npRecordThemIn' : 'talk.npRecordInIt', { project: why.project.name }))}</button>` : ''}` : '';
  if (where === 'note') {
    return `<form class="tk-np note" data-tk-form="make" data-tk-id="${id}"><div class="tk-np-l">${esc(t('talk.npName'))}</div>${field}${dir}<div class="tk-np-sub">${esc(t('talk.npNewFolder'))}</div>${go}${refused}<div class="tk-np-sub">${esc(n > 1 ? t('talk.npRecordedN', { n }) : t('talk.npRecorded'))}</div></form>`;
  }
  return `<form class="tk-np" data-tk-form="make" data-tk-np="${id}" data-tk-id="${id}"><div class="tk-np-r">${field}${go}</div>${dir}${refused}</form>`;
}

// ------------------------------------------------------------ Came out of this

/** A piece of work a Work item made, as the board's works list has it. */
const workOf = (i, works) => (i.work ? (works || []).find((w) => w.id === i.work.id) || null : null);
/** Whether a Work item's piece of work is still not started (Start it starts it). */
export function notStarted(i, works) {
  if (i.kind !== 'work' || !i.work) return false;
  const w = workOf(i, works);
  if (!w) return false;
  return !!w.fromTalk && !w.working && !(w.sessions || []).some((s) => s.shown || s.live);
}

/**
 * One item: its words (a Work item: its project and title, how its work runs), its
 * own answer (Save as a decision, Keep talking about it, Start it), then the reply it
 * came from (a link while its talk is open) and its ⋯, which shows Edit and Strike.
 * `o`: { t, now, works, more (the item whose ⋯ is open), editing, editText, busy (Set), past, replies (Set of reply ids on the page) }.
 */
export function itemHtml(i, o) {
  const { t } = o;
  const struck = !!i.struck;
  const id = esc(i.id);
  const busy = o.busy && o.busy.has(`item:${i.id}`);
  const parts = [];
  const words = (cls) => `<div class="${cls}">${struck ? `<s>${esc(i.text)}</s>` : esc(i.text)}</div>`;
  if (o.past) parts.push(`<div class="co-k ${KIND_CLS[i.kind]}">${esc(t(KIND_WORD[i.kind]))}</div>`);
  if (o.editing === i.id) {
    parts.push(`<form class="tk-edit" data-tk-form="edit" data-tk-id="${id}"><textarea rows="2" name="text" enterkeyhint="done" aria-label="${esc(t('talk.edit'))}">${esc(o.editText != null ? o.editText : i.text)}</textarea><div class="tk-acts"><button type="submit" class="co-btn pri"${busy ? ' disabled' : ''}>${esc(t('talk.save'))}</button><button type="button" class="co-btn" data-tk="edit-cancel">${esc(t('talk.cancel'))}</button></div></form>`);
    return `<div class="co-it" data-tk-item="${id}">${parts.join('')}</div>`;
  }
  const grp = o.group && o.group.length ? o.group : [i];
  if (waitsForProject(i) && grp.length > 1) {
    // Several pieces of work for one new project: one note, each one's title on its own line, then the one strip.
    const sx = (w) => (struck ? `<s>${esc(w)}</s>` : esc(w));
    parts.push(`<div class="co-proj"><span class="ring dash"></span><div><b>${sx(t('talk.npWorksN', { n: grp.length }))}</b>${grp.map((x) => `<span class="np-t">${sx((x.newProject && (x.newProject.title || x.newProject.name)) || x.text)}</span>`).join('')}</div></div>`);
    if (!struck) parts.push(npStripHtml(grp, o, 'note'));
  } else if (waitsForProject(i)) {
    // Written, waiting for the project the person makes: its title, a first line of their words, then the strip.
    const title = (i.newProject && (i.newProject.title || i.newProject.name)) || '';
    parts.push(`<div class="co-proj"><span class="ring dash"></span><div><b>${struck ? `<s>${esc(title)}</s>` : esc(title)}</b>${struck ? '' : `<span class="np-t">${esc(i.text)}</span>`}</div></div>`);
    if (struck) parts.push(words('co-t sm'));
    else parts.push(npStripHtml(i, o, 'note'));
  } else if (i.kind === 'work' && !i.work && i.newProject && i.newProject.joins) {
    // Left waiting beside its group's made project (a talk from 0.1.147 and earlier): it joins that project in one press.
    const j = i.newProject.joins;
    const title = i.newProject.title || i.newProject.name || '';
    parts.push(`<div class="co-proj"><span class="ring"></span><div><b>${esc(j.projectName || '')}</b><span>${struck ? `<s>${esc(title)}</s>` : esc(title)}</span></div></div>`);
    if (struck) parts.push(words('co-t sm'));
    else parts.push(`<div class="co-run"><span>${esc(t('talk.npNotRecordedYet'))}</span></div><button class="co-btn" data-tk="np-into" data-tk-id="${id}" data-tk-p="${esc(j.project || '')}"${o.busy && o.busy.has(`np:${i.id}`) ? ' disabled' : ''}>${esc(t('talk.npRecordInIt', { project: j.projectName || '' }))}</button>`);
  } else if (i.kind === 'work' && i.work) {
    const w = workOf(i, o.works);
    // A project made in this talk by the name typed (a talk from 0.1.147 listed it by its folder's name).
    parts.push(`<div class="co-proj"><span class="ring"></span><div><b>${esc((i.newProject && i.newProject.made && i.newProject.made.name) || i.work.projectName || '')}</b><span>${struck ? `<s>${esc(i.work.title || '')}</s>` : esc(i.work.title || '')}</span></div></div>`);
    // Its project made in this talk: said once for the group, on its first piece of work nobody started.
    if (!struck && i.newProject && (i.newProject.made || i.newProject.into) && notStarted(i, o.works)) {
      const g = npGroup(o.all, i);
      const first = g.find((x) => x.work && notStarted(x, o.works));
      if (!first || first.id === i.id) parts.push(npStripHtml(g.length ? g : [i], o, 'note'));
    }
    if (struck) parts.push(words('co-t sm'));
    else {
      const tag = w && !w.total ? `<span class="dk-tag dash">${esc(t('talk.noDoneWhenYet'))}</span>` : '';
      let run;
      if (w && w.working && w.model && w.model.name) {
        const fam = /opus/i.test(w.model.name) ? 'opus' : /fable/i.test(w.model.name) ? 'fable' : /sonnet/i.test(w.model.name) ? 'sonnet' : 'other';
        run = `${dot(fam, 7)}<b>${esc(w.model.name)}</b>${esc(' ' + t('talk.building', { time: span(w.startedAt || w.started, o.now) || '1 min' }))}`;
      } else if (!w) run = '';
      else if (notStarted(i, o.works)) run = `<span>${esc(t('talk.notStarted'))}</span>`;
      else run = `<span>${esc(w.line || '')}</span>`;
      if (run || tag) parts.push(`<div class="co-run">${run}${tag}</div>`);
    }
  } else parts.push(words('co-t'));
  if (!struck) {
    if (i.kind === 'decided') parts.push(i.saved ? `<div class="co-saved">&#10003; ${esc(t('talk.savedAsDecision'))}</div>` : `<button class="co-btn" data-tk="save" data-tk-id="${id}"${busy ? ' disabled' : ''}>${esc(t('talk.saveAsDecision'))}</button>`);
    if (i.kind === 'open') parts.push(`<button class="co-btn" data-tk="keep-talking" data-tk-id="${id}">${esc(t('talk.keepTalking'))}</button>`);
    if (i.kind === 'work' && notStarted(i, o.works)) parts.push(`<button class="co-btn pri" data-tk="start" data-tk-id="${id}"${busy ? ' disabled' : ''}>${esc(t('talk.startIt'))}</button>`);
  }
  const f = i.from || {};
  const model = f.model || '';
  const at = clock(f.at || i.at);
  const jump = !o.past && f.reply && (!o.replies || o.replies.has(f.reply));
  const from = jump
    ? `<button class="co-from lk" data-tk="jump" data-tk-reply="${esc(f.reply)}">${dot(f.family, 7)}<span>${esc(t('ptalk.replyAt', { model, time: at }))}</span>${TKI.chev}</button>`
    : `<span class="co-from">${dot(f.family, 7)}<span>${esc(t('talk.fromModelAt', { model, time: at }))}</span></span>`;
  const open = o.more === i.id;
  parts.push(`<div class="co-foot">${from}<button class="co-more${open ? ' on' : ''}" data-tk="more" data-tk-id="${id}" aria-label="${esc(t('ptalk.more'))}" aria-expanded="${open}">${TKI.more}</button></div>`);
  if (open) parts.push(`<div class="tk-acts">${struck || grp.length > 1 ? '' : `<button class="co-btn" data-tk="edit" data-tk-id="${id}">${esc(t('talk.edit'))}</button>`}<button class="co-btn" data-tk="${struck ? 'bring-back' : 'strike'}" data-tk-id="${id}"${busy ? ' disabled' : ''}>${esc(t(struck ? 'talk.bringBack' : 'talk.strike'))}</button></div>`);
  return `<div class="co-it${struck ? ' struck' : ''}" data-tk-item="${id}">${parts.join('')}</div>`;
}

/** Who is on what: the lead, each piece of work moving with its model, the checker while it runs. */
export function whoHtml(tk, t) {
  const rows = ((tk && tk.who) || []).map((w) => {
    const what = w.what === 'lead' ? t('talk.talkingWithYou') : w.what === 'checker' ? t('talk.checker') : `${w.project || ''} · ${w.title || ''}`;
    return `<div class="co-who">${w.what === 'work' && w.working ? '<span class="live"></span>' : dot(w.family)}<span>${esc(what)}</span>${w.model ? `<b>${esc(w.model)}</b>` : ''}</div>`;
  });
  return `<div class="co who" data-tk-who><div class="co-k who">${esc(t('talk.whoIsOnWhat'))}</div>${rows.join('')}<div class="co-note">${esc(t('talk.whoNote'))}</div></div>`;
}

const dayOf = (iso, t) => {
  const d = new Date(iso || 0);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const hm = clock(iso);
  if (d.toDateString() === now.toDateString()) return t('talk.todayAt', { time: hm });
  return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}, ${hm}`;
};

/** The Came out of this tab: the line under it, a card per kind with its items, past talks when none is open, Who is on what. */
export function talkOutHtml(tk, o) {
  const { t } = o;
  const out = [`<div class="co-sub">${esc(t('ptalk.cameOutSub'))}</div>`];
  const items = (tk && tk.items) || [];
  const replies = new Set((((tk && tk.talk) || {}).messages || []).filter((m) => m.kind === 'reply').map((m) => m.id));
  const io = { ...o, replies, all: items };
  if (tk && tk.open && !items.length) out.push(`<p class="tk-empty">${esc(t('talk.nothingYet'))}</p>`);
  // Work waiting for a new project: its own card first, "Became work · needs a new project", ringed in the work's blue.
  const waiting = items.filter(waitsForProject);
  // One line per new project, however many pieces of work wait for it.
  if (waiting.length) out.push(`<div class="co np" data-tk-kind="new-project"><div class="co-k wk">${esc(t('talk.becameWork'))} · ${esc(t('talk.npNeeds'))}</div>${npEntries(waiting).map(([i, group]) => itemHtml(i, { ...io, group })).join('<div class="co-sep"></div>')}</div>`);
  for (const k of KINDS) {
    const its = items.filter((i) => i.kind === k && !waitsForProject(i));
    if (!its.length) continue;
    const n = its.filter((i) => !i.struck).length;
    // A project just made for one of its pieces of work, nobody started yet: the card ringed in green.
    const fresh = k === 'work' && its.some((i) => !i.struck && i.newProject && i.newProject.made && notStarted(i, o.works));
    out.push(`<div class="co${k === 'open' ? ' open' : ''}${fresh ? ' made' : ''}" data-tk-kind="${k}"><div class="co-k ${KIND_CLS[k]}">${esc(t(KIND_WORD[k]))} · ${n}</div>${its.map((i) => itemHtml(i, io)).join('<div class="co-sep"></div>')}</div>`);
  }
  if (tk && !tk.open && (tk.past || []).length) {
    out.push(`<div class="co-h">${esc(t('talk.pastTitle'))}</div>`);
    for (const p of tk.past.slice(0, 12)) out.push(`<div class="co" data-tk-past="${esc(p.talk)}"><div class="co-day">${esc(dayOf(p.startedAt, t))}</div>${npEntries(p.items).map(([i, group]) => itemHtml(i, { ...io, all: p.items, group, past: true })).join('<div class="co-sep"></div>')}</div>`);
  }
  if (tk && !tk.open && !(tk.past || []).length) out.push(`<p class="tk-empty">${esc(t('talk.emptyIntro'))}</p>`);
  out.push(whoHtml(tk, t));
  return out.join('');
}

// ------------------------------------------------------------ the talk

/** The thread: the person's bubbles, each reply in its model's tint with its model and the marks of what came out of it
 * (a piece of work for a new project: its strip). `o`: { t, hit, names, root, works, busy, np }. */
export function talkThreadHtml(tk, o) {
  const { t } = o;
  if (!tk || !tk.open || !tk.talk) return `<p class="tk-empty tk-intro">${esc(t('talk.emptyIntro'))}</p>`;
  const items = tk.items || [];
  const out = [];
  for (const m of tk.talk.messages || []) {
    if (m.kind === 'you') {
      const pics = (m.pictures || []).map((p) => `<div class="ch-note">${esc(t('talk.pictureN', { name: p }))}</div>`).join('');
      out.push(`<div class="ch-me" data-tk-msg="${esc(m.id)}"><div class="ch-meta"><b>${esc(t('desk.chatYou'))}</b>${esc(clock(m.at))}</div><div class="bb">${esc(m.text || '')}${pics}</div></div>`);
    } else if (m.kind === 'switch') {
      out.push(`<div class="tk-sw" data-tk-msg="${esc(m.id)}"><span>${dot(m.to && m.to.family, 7)}${esc(t('talk.youSwitchedTo'))} <b>${esc((m.to && m.to.name) || '')}</b>&nbsp;·&nbsp;${esc(clock(m.at))}</span></div>`);
    } else {
      const fam = famOf(m.model && m.model.family);
      // A piece of work for a new project has its strip under the reply in place of a mark (the person's pick C): one
      // strip per new project, under the reply its first piece of work came from.
      const strips = items.filter((i) => i.from && i.from.reply === m.id && !i.struck && i.newProject && i.kind === 'work').map((i) => npGroup(items, i)).filter((g) => g.length && g[0].from && g[0].from.reply === m.id).filter((g, n, all) => all.findIndex((x) => x[0].id === g[0].id) === n).map((g) => npStripHtml(g, o, 'reply')).join('');
      const marks = items.filter((i) => i.from && i.from.reply === m.id && !i.struck && !i.newProject).map((i) => `<span class="tk-mk ${KIND_CLS[i.kind]}">${esc(i.kind === 'work' && i.work ? t('ptalk.workMark', { project: i.work.projectName || '' }) : t(KIND_WORD[i.kind]))}</span>`).join('');
      const body = m.text ? `<div class="bb md">${md(m.text)}</div>` : m.partial ? `<div class="bb tk-thinking"><span class="live"></span>${esc(t('talk.thinking'))}</div>` : '';
      out.push(`<div class="ch-it tk f-${fam}${o.hit === m.id ? ' hit' : ''}" data-tk-reply="${esc(m.id)}"><div class="ch-meta">${dot(fam)}<b>${esc((m.model && m.model.name) || '')}</b>${m.note ? `<span>${esc(m.note)}</span>` : ''}${m.partial ? '' : `<span>${esc(clock(m.at))}</span>`}</div>${body}${m.error ? `<div class="tk-err">${esc(m.error)}</div>` : ''}${marks ? `<div class="tk-mks">${marks}</div>` : ''}${strips}</div>`);
    }
  }
  return out.join('');
}

/** The model row over the box: "Fable 5.2 answers next" (a sheet to switch), "switch any time". */
export function talkModelRowHtml(tk, t) {
  const lead = (tk && tk.lead) || { name: '', family: 'other' };
  const replying = !!(tk && tk.talk && tk.talk.replying);
  return `<button class="tk-model" data-tk="model" aria-haspopup="dialog">${replying ? '<span class="live"></span>' : dot(lead.family)}${boldModel(t(replying ? 'talk.answering' : 'talk.answersNext', { model: '\u0000' }), lead.name)}${TKI.down}</button><span class="tk-hint">${esc(t('ptalk.switchAnyTime'))}</span>`;
}

/** The box's button: Send, or Stop while a reply is coming. */
export function talkSendHtml(tk, t, busy = false) {
  const replying = !!(tk && tk.talk && tk.talk.replying);
  return replying
    ? `<button type="button" class="tk-stop" data-tk="stop" aria-label="${esc(t('talk.stop'))}">${TKI.stop}</button>`
    : `<button type="submit" aria-label="${esc(t('talk.send'))}"${busy ? ' disabled' : ''}>${TKI.send}</button>`;
}

/** The foot: the model row, then the mic and the box (its words kept in `draft`). */
export function talkFootHtml(tk, o) {
  const { t } = o;
  return `<button class="tk-new" id="tk-new" data-tk="newest" hidden>${TKI.newest}${esc(t('ptalk.newest'))}</button><div class="tk-foot"><div class="tk-mrow" id="dk-tk-mrow">${talkModelRowHtml(tk, t)}</div><div class="tk-box"><button type="button" class="tk-mic" data-tk="mic" aria-label="${esc(t('ptalk.mic'))}">${TKI.mic}</button><form class="dk-say" data-tk-form="say"><textarea id="tk-in" name="say" rows="1" autocomplete="off" enterkeyhint="send" placeholder="${esc(t('ptalk.placeholder'))}" aria-label="${esc(t('ptalk.placeholder'))}">${esc(o.draft || '')}</textarea><span class="tk-send" id="dk-tk-send">${talkSendHtml(tk, t, o.busy)}</span></form></div></div>`;
}

// ------------------------------------------------------------ the sheets

/** Who answers next: each assistant (one not on this Mac said so), its models, the one answering next ticked. */
export function modelSheetHtml(tk, t) {
  const cur = (tk && tk.lead) || {};
  const rows = [];
  for (const a of (tk && tk.assistants) || []) {
    rows.push(`<div class="tk-sh-h">${esc(a.name)}${a.installed ? '' : ` <span>(${esc(t('talk.notInstalled'))})</span>`}</div>`);
    if (!a.installed) continue;
    for (const m of a.models || []) {
      const on = a.id === cur.assistant && (m.id || null) === (cur.model || null);
      rows.push(`<button class="ck-opt${on ? ' on' : ''}" data-tk="pick" data-tk-a="${esc(a.id)}" data-tk-m="${m.id == null ? '' : esc(m.id)}" aria-pressed="${on}"><span class="ck-tick" aria-hidden="true">${on ? '&#10003;' : ''}</span>${esc(m.name)}</button>`);
    }
  }
  return `<div class="scrim" data-tk="sheet-close"></div><div class="bsheet tk-sheet" role="dialog" aria-modal="true" aria-label="${esc(t('ptalk.modelSheet'))}"><div class="grab"></div><div class="bs-head"><span class="bs-title">${esc(t('ptalk.modelSheet'))}</span><span style="flex: 1"></span><button class="bs-done" data-tk="sheet-close">${esc(t('ptalk.done'))}</button></div><div class="bs-list ck-list">${rows.join('')}</div></div>`;
}

/** End talk, asked once: the thread goes for good. */
export function endSheetHtml(t, busy = false) {
  return `<div class="scrim" data-tk="sheet-close"></div><div class="bsheet tk-sheet tk-end" role="dialog" aria-modal="true" aria-label="${esc(t('ptalk.endAsk'))}"><div class="grab"></div><div class="tk-end-h">${esc(t('ptalk.endAsk'))}</div><div class="tk-end-n">${esc(t('talk.endTip'))}</div><button class="tk-end-yes" data-tk="end-yes"${busy ? ' disabled' : ''}>${esc(t('talk.endTalk'))}</button><button class="tk-end-no" data-tk="sheet-close" data-close>${esc(t('ptalk.endKeep'))}</button></div>`;
}
