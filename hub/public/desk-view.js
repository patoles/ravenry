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

export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const svg = (d, w = 16, extra = '') => `<svg class="ic" width="${w}" height="${w}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
export const DI = {
  desk: '<svg class="ic" width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3" width="15" height="14" rx="2.5"/><path d="M2.5 8h15M6 11.5h4M6 14h6"/></svg>',
  send: svg('<path d="M10 16V4M5 9l5-5 5 5"/>', 18),
  chat: svg('<path d="M3.5 4.5h13v9h-7l-4 3v-3h-2z"/>', 16),
  trace: svg('<path d="M4 6l4 4-4 4M10 14h6"/>', 16),
  check: svg('<path d="M5 10.5l3.2 3.2L15 6.8"/>', 13, ' stroke-width="2.4"'),
};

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
 * { calls, sent, ready, accepted, moving, waits, counts }.
 *
 * Your calls, as the Mac Desk lists them: the open checkpoints (oldest
 * first), the pieces of work at their plan gate, then the sessions the
 * board says need the person with no card of their own (a question in its
 * chat or a dialog in its tab, the person's draft in its prompt, back to
 * them after its turn), oldest first.
 */
export function deskModel(snap, { sent = {}, now = Date.now() } = {}) {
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
    calls.push({ key: `gate:${w.id}`, mark: `${w.gate.n}|${w.gate.question}`, type: 'gate', work: w, project: w.project, projectName: w.projectName || nameOf(w.project), title: w.title, at: (w.plan && w.plan.lastAt) || w.startedAt || null });
  }
  for (const r of rows) {
    if (!['calls', 'draft', 'back'].includes(r.group)) continue;
    calls.push({ key: `s:${r.key}`, mark: r.since || '', type: r.group, row: r, project: r.project, projectName: r.projectName || nameOf(r.project), title: r.title, work: workOf(r.work), at: r.since || null, session: !r.work });
  }
  // An answer sent from here: the call goes to one line while the hub still lists it as it was.
  const done = [];
  const live = calls.filter((c) => { const s = sent[c.key]; return !(s && s.mark === c.mark); });
  for (const [key, s] of Object.entries(sent)) if (s && now - (s.at || 0) < 30 * 60000) done.push({ key, ...s });
  done.sort((a, b) => (a.at || 0) - (b.at || 0));
  const ready = works.filter((w) => w.state === 'ready');
  const accepted = works.filter((w) => w.state === 'accepted' && w.accepted && sameDay(w.accepted.at, now));
  const moving = [
    ...works.filter((w) => w.state === 'moving').map((w) => ({ type: 'work', key: `w:${w.id}`, work: w })),
    ...rows.filter((r) => r.group === 'moving').map((r) => ({ type: 'session', key: `s:${r.key}`, row: r })),
  ];
  const waits = Array.isArray(desk.waits) ? desk.waits : [];
  return { calls: live, sent: done, ready, accepted, moving, waits, counts: { calls: live.length, accept: ready.length, moving: moving.length, waits: waits.length } };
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

// ------------------------------------------------------------ Markdown

const inline = (s) => esc(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?=[^*\w]|$)/g, '$1<em>$2</em>')
  .replace(/(^|[^_\w])_([^_\s][^_]*)_(?=[^_\w]|$)/g, '$1<em>$2</em>');

/**
 * A reply's Markdown as HTML, escaped first: paragraphs, headings, lists
 * (task boxes as boxes), code blocks, tables, bold, italics and code. No
 * links are made and no HTML of the text is kept.
 */
export function md(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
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
    if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      flushPara(); flushList();
      const cells = (x) => x.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
      const head = cells(l);
      const body = [];
      for (i += 2; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) body.push(cells(lines[i]));
      i--;
      out.push(`<div class="dk-tbl"><table><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr>${body.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`);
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
 * drafts ({ [field key]: words }), focus (a call's key, ringed) }.
 */
export function deskHtml(m, o) {
  const { t } = o;
  const c = m.counts;
  const chip = (to, cls, dot, words) => `<button class="dk-chip ${cls}" data-dk-jump="${to}"><i style="background:var(${dot})"></i>${esc(words)}</button>`;
  const chips = `<div class="dk-sum" role="navigation" aria-label="${esc(t('desk.title'))}">${chip('calls', 'you', '--you', n1(t, c.calls, 'desk.oneCall', 'desk.nCalls'))}${chip('accept', 'ok', '--ok', t('pdesk.toAccept', { n: c.accept }))}${chip('moving', 'work', '--work', t('pdesk.moving', { n: c.moving }))}${chip('waits', 'wait', '--wait', t('pdesk.waits', { n: c.waits }))}</div>`;
  const head = (id, words, n, cls) => `<h2 class="dk-h" id="dk-${id}">${esc(words)}<span class="n ${cls}">· ${n}</span></h2>`;
  const left = [head('calls', t('desk.yourCalls'), c.calls, 'you')];
  for (const s of m.sent) left.push(sentLine(s, o));
  for (const x of m.calls) left.push(callCard(x, o));
  if (!m.calls.length && !m.sent.length) left.push(`<p class="dk-empty">${esc(t('desk.noCalls'))}</p>`);
  const right = [head('accept', t('desk.readyToAccept'), c.accept, 'ok')];
  for (const w of m.ready) right.push(readyCard(w, o));
  for (const w of m.accepted) right.push(acceptedLine(w, o));
  if (!m.ready.length && !m.accepted.length) right.push(`<p class="dk-empty">${esc(t('pdesk.noReady'))}</p>`);
  right.push(head('moving', t('desk.moving'), c.moving, 'work'));
  right.push(m.moving.length ? `<div class="dk-list">${m.moving.map((x) => movingLine(x, o)).join('')}</div>` : `<p class="dk-empty">${esc(t('pdesk.noMoving'))}</p>`);
  right.push(`<h3 class="dk-sub" id="dk-waits">${esc(t('desk.waitingOnOthers'))}<span>· ${c.waits}</span></h3>`);
  right.push(m.waits.length ? `<div class="dk-list">${m.waits.map((w) => waitLine(w, o)).join('')}</div>` : `<p class="dk-empty">${esc(t('pdesk.noWaits'))}</p>`);
  return `${chips}<div class="dk-cols"><div class="dk-col" data-dk-col="calls">${left.join('')}</div><div class="dk-col" data-dk-col="rest">${right.join('')}</div></div>`;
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
  if (x.row) return x.row.program ? null : x.key;
  return null;
}
export function workChatKey(w) { const s = workSession(w); return s ? `s:${w.project}/${s.surfaceId}` : null; }

/** A card's text, the parts a tap on opens its chat (app.js): never a control inside it (CHAT_NOT). */
export const CHAT_TEXT = '.dk-hd, .dk-q, .dk-note, .dk-warn, .dk-cmd, .dk-draft, .dk-back, .dk-reply, .dk-chk, .dk-wo, .dk-foot > span';
export const CHAT_NOT = 'button, a, input, textarea, select, label, form, [data-dk], [data-goto], [data-view], [data-pick-view]';

// The head of a card with a chat is its link for the keyboard (Enter), named for what it opens.
const headLink = (key, words, o) => (key ? ` role="link" tabindex="0" data-dk-open="${esc(key)}" aria-label="${esc(o.t('pdesk.openChatOf', { what: words }))}"` : '');

function cardHead(x, o, tag = '', key = null) {
  const when = x.at ? ago(x.at, o.t, o.now) : '';
  return `<div class="dk-hd"${headLink(key, [x.projectName, x.title].filter(Boolean).join(', '), o)}><div class="who"><div class="dk-proj">${esc(x.projectName)}${tag}</div>${x.title ? `<div class="dk-ttl">${esc(x.title)}</div>` : ''}</div>${when ? `<span class="dk-when">${esc(when)}</span>` : ''}</div>`;
}
const tagOf = (words, cls = '') => `<span class="dk-tag${cls ? ' ' + cls : ''}">${esc(words)}</span>`;
function field(key, ph, o, act, extra = '') {
  const busy = o.busy && o.busy.has(key);
  return `<form class="dk-say" data-dk-form="${esc(act)}" data-dk-key="${esc(key)}"${extra}><input type="text" name="say" autocomplete="off" enterkeyhint="send" placeholder="${esc(ph)}" value="${esc((o.drafts && o.drafts[key]) || '')}" aria-label="${esc(ph)}"${busy ? ' disabled' : ''}><button type="submit" aria-label="${esc(o.t('desk.draftSend'))}"${busy ? ' disabled' : ''}>${DI.send}</button></form>`;
}
const btn = (label, attrs, cls = '', busy = false) => `<button class="dk-opt${cls ? ' ' + cls : ''}" ${attrs}${busy ? ' disabled' : ''}>${esc(label)}</button>`;
const forWork = (w, o) => (w ? `<span class="dk-for">${esc(o.t('desk.forWork'))} <button class="dk-lk" data-goto="${esc(w.project)}">${esc(w.title)}</button></span>` : '<span></span>');
const openChat = (key, o) => `<button class="dk-lk" data-dk="chat" data-dk-key="${esc(key)}">${DI.chat}${esc(o.t('desk.openItsChat'))}</button>`;

/** One call, answered in place. */
export function callCard(x, o) {
  const { t } = o;
  const busy = !!(o.busy && o.busy.has(x.key));
  let body = '';
  let tag = '';
  if (x.type === 'cp') {
    const cp = x.cp;
    const w = cp.words || {};
    const q = w.head || cp.title || '';
    const id = esc(cp.id);
    if (cp.kind === 'pick') {
      tag = tagOf(t('pdesk.pickTag'), 'gate');
      const vs = cp.variants || [];
      const names = w.variants || [];
      const letter = (k) => (names[k] && names[k].letter) || String.fromCharCode(65 + k);
      // The pictures: a tap opens the phone's own compare (the app's swipe screen) or the board's viewer (gallery.js openPick).
      const look = (k) => (o.inApp ? `data-dk="compare" data-dk-cp="${id}"` : `data-pick-view="${id}" data-n="${k}"`);
      const tiles = vs.map((v, k) => `<button class="dk-pic" ${look(k)} aria-label="${esc(`${letter(k)}. ${(names[k] && names[k].name) || v.label || ''}`)}"><img src="/api/checkpoints/${encodeURIComponent(cp.id)}/variants/${k}${v.type === 'html' ? '?as=png' : ''}" alt="" loading="lazy"><b>${esc(letter(k))}</b></button>`).join('');
      const picks = vs.map((v, k) => btn(t('desk.pickIt', { letter: letter(k) }), `data-dk="pick" data-dk-key="${esc(x.key)}" data-dk-cp="${id}" data-k="${k}"`, 'cen', busy)).join('');
      const cols = `style="grid-template-columns:repeat(${Math.min(4, Math.max(1, vs.length))},minmax(0,1fr))"`;
      body = `<div class="dk-q">${esc(q)}</div>${w.body ? `<div class="dk-note">${esc(w.body)}</div>` : ''}<div class="dk-pics" ${cols}>${tiles}</div><div class="dk-grid" ${cols}>${picks}</div>
<div class="dk-foot">${forWork(x.work, o)}<button class="dk-lk" ${o.inApp ? `data-dk="compare" data-dk-cp="${id}"` : `data-pick-view="${id}" data-n="0"`}>${esc(t('pdesk.seeWhole'))}</button></div>`;
    } else if (cp.kind === 'ask') {
      const opts = cp.options || [];
      body = `<div class="dk-q">${esc(q)}</div>${w.body ? `<div class="dk-note">${esc(w.body)}</div>` : ''}${opts.length ? `<div class="dk-opts">${opts.map((op, k) => btn(op, `data-dk="choice" data-dk-key="${esc(x.key)}" data-dk-cp="${id}" data-k="${k}"`, '', busy)).join('')}</div>` : ''}${cp.free_text !== false || !opts.length ? field(x.key, t(opts.length ? 'pdesk.sayInWords' : 'pdesk.sayItInWords'), o, 'cp-text', ` data-dk-cp="${id}"`) : ''}
<div class="dk-foot">${forWork(x.work, o)}</div>`;
    } else if (cp.kind === 'approve') {
      const runs = cp.cwd ? t('pdesk.runsIn', { folder: cp.cwd.replace(/^.*\/([^/]+\/[^/]+)$/, '…/$1') }) : '';
      body = `<div class="dk-q">${esc(cp.why || q)}</div><pre class="dk-cmd">${esc(cp.command || '')}</pre>${(w.warnings || []).map((x2) => `<div class="dk-warn">${esc(`${x2.label || ''} ${x2.text || ''}`.trim())}</div>`).join('')}${runs ? `<div class="dk-note">${esc(runs)}</div>` : ''}
<div class="dk-row2">${btn(t('desk.deny'), `data-dk="deny" data-dk-key="${esc(x.key)}" data-dk-cp="${id}"`, 'cen', busy)}${btn(t('desk.approve'), `data-dk="approve" data-dk-key="${esc(x.key)}" data-dk-cp="${id}"`, 'pri', busy)}</div>
<div class="dk-foot">${forWork(x.work, o)}</div>`;
    } else {
      // A secret is typed on the phone's private keyboard, a drive allowed with a fingerprint: the app's own screen for each.
      const bw = w.board || {};
      body = `<div class="dk-q">${esc(q)}</div>${w.body ? `<div class="dk-note">${esc(w.body)}</div>` : ''}${o.inApp ? `<div class="dk-row1">${btn(cp.kind === 'secret' ? t('pdesk.typeIt') : t('pdesk.open'), `data-dk="compare" data-dk-cp="${id}"`, 'pri')}</div>` : `<div class="dk-note">${esc(bw.elsewhere || '')}</div>`}
<div class="dk-foot">${forWork(x.work, o)}</div>`;
    }
    if (!x.work && x.session) tag += tagOf(t('desk.sessionTag'), 'dash');
  } else if (x.type === 'gate') {
    const g = x.work.gate;
    tag = tagOf(t('desk.planGate'), 'gate');
    if (g.fileOnly) {
      body = `<div class="dk-q">${esc(g.question)}</div><div class="dk-note">${esc(t('desk.gateFileOnly'))}</div><div class="dk-row1"><button class="dk-opt cen" data-view="plan/${esc(x.work.project)}">${esc(t('desk.openPlan'))}</button></div>`;
    } else {
      const ch = g.choices || [];
      body = `<div class="dk-q">${esc(g.question)}</div>${ch.length ? `<div class="${ch.length === 2 && ch.every((s) => s.length <= 22) ? 'dk-row2' : 'dk-opts'}">${ch.map((op, k) => btn(op, `data-dk="gate" data-dk-key="${esc(x.key)}" data-dk-work="${esc(x.work.id)}" data-k="${k}"`, k === 0 ? 'pri' : 'cen', busy)).join('')}</div>` : ''}${field(x.key, t(ch.length ? 'pdesk.sayInWords' : 'pdesk.sayItInWords'), o, 'gate-text', ` data-dk-work="${esc(x.work.id)}"`)}`;
    }
    body += `<div class="dk-foot">${forWork(x.work, o)}</div>`;
  } else {
    const r = x.row;
    tag = r.work ? '' : tagOf(t(r.program ? 'desk.programTag' : 'desk.sessionTag'), 'dash');
    if (x.type === 'calls') {
      const words = r.question || r.waitsWith || t('desk.choiceOpen');
      const opts = r.options || [];
      body = `<div class="dk-q">${esc(words)}</div>${r.dialog && r.dialog.length ? `<pre class="dk-cmd">${esc(r.dialog.join('\n'))}</pre>` : ''}${opts.length ? `<div class="dk-opts">${opts.map((op, k) => {
        // A short answer whole, rather than its label cut short.
        const label = /(…|\.\.\.)$/.test(op.label) && op.text && op.text.length <= 48 ? op.text : op.label;
        return btn(label, `data-dk="reply" data-dk-key="${esc(x.key)}" data-k="${k}"`, '', busy);
      }).join('')}</div>` : ''}${r.ask !== 'dialog' || !opts.length ? field(x.key, t(opts.length ? 'pdesk.sayInWords' : 'pdesk.sayItInWords'), o, 'reply') : ''}
<div class="dk-foot"><span>${esc(t(r.ask === 'dialog' ? 'pdesk.choiceInTab' : 'pdesk.askedInChat'))}</span>${r.program ? '' : openChat(x.key, o)}</div>`;
    } else if (x.type === 'draft') {
      body = `<div class="dk-note">${esc(t('pdesk.draftInPrompt'))}</div><div class="dk-draft"><b>${esc(t('desk.yourDraft'))}</b> ${esc(r.draft || '')}</div>
<div class="dk-row2">${btn(t('desk.draftClear'), `data-dk="draft-clear" data-dk-key="${esc(x.key)}"`, 'cen', busy)}${btn(t('desk.draftSend'), `data-dk="draft-send" data-dk-key="${esc(x.key)}"`, 'pri', busy)}</div>
<div class="dk-foot"><span></span>${openChat(x.key, o)}</div>`;
    } else {
      const reply = r.reply ? `<div class="dk-reply md">${md(r.reply)}</div>` : r.recap ? `<div class="dk-reply plain">${esc(r.recap)}</div>` : '';
      body = `<div class="dk-back">${esc(t('desk.backToYou'))} · ${esc(t('pdesk.finishedTurn'))}</div>${reply}
<div class="dk-foot"><span></span>${r.program ? '' : `<button class="dk-lk" data-dk="chat" data-dk-key="${esc(x.key)}" data-dk-last="1">${esc(t('pdesk.readInChat'))}</button>`}</div>${r.program ? '' : field(x.key, t('pdesk.sayWhatsNext'), o, 'reply')}`;
    }
  }
  const ring = o.focus === x.key ? ' dk-focus' : '';
  const chat = chatKeyOf(x);
  return `<article class="dk-card${ring}" data-dk-card="${esc(x.key)}"${chat ? ` data-dk-chat="${esc(chat)}"${x.type === 'back' ? ' data-dk-last="1"' : ''}` : ''} aria-label="${esc(`${x.projectName}: ${x.title || ''}`)}">${cardHead(x, o, tag, chat)}${body}${busy ? `<div class="dk-busy">${esc(t('desk.sending'))}</div>` : ''}</article>`;
}

/** A call answered from here: one quiet line, what was sent. */
export function sentLine(s, o) {
  return `<div class="dk-sent" data-dk-sent="${esc(s.key)}"><span class="m">${DI.check}</span><div class="x"><b>${esc(s.project)}</b> <span class="t2">${esc(s.title || '')}</span><div>${esc(s.what)}</div></div></div>`;
}

/** Ready to accept: each frozen check with its proof, Accept the person's only. */
export function readyCard(w, o) {
  const { t } = o;
  const ok = canAccept(w);
  const busy = !!(o.busy && o.busy.has(`accept:${w.id}`));
  const proofType = (p) => (p.type === 'shot' ? t('pdesk.proofPicture') : p.type === 'test' ? t('pdesk.proofTest') : p.type === 'text' ? t('pdesk.proofText') : p.type || '');
  const checks = (w.checks || []).filter((c) => c.frozen !== false).map((c) => {
    const good = c.state === 'proven';
    return `<div class="dk-chk${good ? '' : ' no'}"><span class="m">${good ? DI.check : ''}</span><div><div class="t">${esc(c.text)}</div>${(c.proofs || []).map((p) => `<div class="p"><span class="pt">${esc(proofType(p))}</span>${esc(p.text)}</div>`).join('')}</div></div>`;
  }).join('');
  const last = (w.checks || []).flatMap((c) => (c.proofs || []).map((p) => p.at)).filter(Boolean).sort().pop();
  const live = (w.sessions || []).find((s) => s.mine && s.shown) || (w.sessions || [])[0];
  const trace = live ? `<a class="dk-lk" href="#${encodeURIComponent(w.project)}/${encodeURIComponent(live.surfaceId)}">${DI.trace}${esc(t('desk.trace'))}</a>` : '';
  const proven = w.total ? t('desk.proven', { n: w.proven, of: w.total }) : t('desk.stepsDone');
  const chat = workChatKey(w);
  return `<article class="dk-acc" data-dk-work="${esc(w.id)}"${chat ? ` data-dk-chat="${esc(chat)}"` : ''}><div class="dk-hd"${headLink(chat, [w.projectName, w.title].filter(Boolean).join(', '), o)}><div class="who"><div class="dk-proj">${esc(w.projectName)}</div><div class="dk-ttl">${esc(w.title)}</div></div><span class="dk-prov">${esc(proven)}</span></div>
${checks}${w.waitsOn ? `<div class="dk-wo">${esc(t('desk.waitsOn', { title: w.waitsOn.title }))}</div>` : ''}
<button class="dk-opt pri" data-dk="accept" data-dk-work="${esc(w.id)}"${ok && !busy ? '' : ' disabled'}>${esc(t('desk.accept'))}</button>${ok ? '' : `<div class="dk-note">${esc(notYet(w, t))}</div>`}
<div class="dk-foot"><span>${last ? esc(t('pdesk.lastProof', { ago: ago(last, t, o.now) })) : ''}</span>${trace}</div></article>`;
}

/** An accepted piece of work, today: "Accepted at 18:40 · Reopen". */
export function acceptedLine(w, o) {
  const { t } = o;
  return `<div class="dk-sent ok" data-dk-accepted="${esc(w.id)}"><span class="m">${DI.check}</span><div class="x"><b>${esc(w.projectName)}</b> <span class="t2">${esc(w.title)}</span><div>${esc(t('desk.acceptedAt', { time: clock(w.accepted.at) }))} · <button class="dk-lk" data-dk="reopen" data-dk-work="${esc(w.id)}">${esc(t('desk.reopen'))}</button></div></div></div>`;
}

/** Moving: a piece of work (its proof so far, its Now line or what it waits on) or a session at work. */
export function movingLine(x, o) {
  const { t } = o;
  if (x.type === 'work') {
    const w = x.work;
    const right = [w.startedAt ? span(w.startedAt, o.now) : null, w.model && w.model.short].filter(Boolean).join(' · ');
    const pr = w.total ? `<span class="pr${w.proven >= w.total ? ' ok' : ''}">${esc(t('desk.proven', { n: w.proven, of: w.total }))}</span>` : '';
    const now = w.waitsOn ? `<span class="wo">${esc(t('desk.waitsOn', { title: w.waitsOn.title }))}</span>` : `<span class="now">${esc(w.line || '')}</span>`;
    return `<button class="dk-mv" data-goto="${esc(w.project)}"><span class="d"></span><span class="b"><span class="l1"><span class="p">${esc(w.projectName)}</span><span class="r">${esc(right)}</span></span><span class="l2">${esc(w.title)}</span><span class="l3">${pr}${now}</span></span></button>`;
  }
  const r = x.row;
  const right = [t('desk.forTime', { time: span(r.nowAt || r.since, o.now) || '' }), r.model && r.model.short].filter(Boolean).join(' · ');
  return `<button class="dk-mv" data-dk="chat" data-dk-key="${esc(x.key)}"><span class="d"></span><span class="b"><span class="l1"><span class="p">${esc(r.projectName)}</span><span class="r">${esc(right)}</span></span><span class="l2">${esc(r.title)}</span><span class="l3">${tagOf(t('desk.sessionTag'), 'dash')}<span class="now work">${esc(r.now || t('desk.nowWorking'))}</span></span>${r.next ? `<span class="l3 you">${esc(t('desk.thenYou', { next: r.next }))}</span>` : ''}</span></button>`;
}

/** Waiting on others: the session (or project), since when, what it waits on. */
export function waitLine(w, o) {
  const { t } = o;
  const when = w.since ? ago(w.since, t, o.now) : '';
  const what = w.waitingOn ? t('desk.waitingOnWhat', { what: w.waitingOn }) : t('desk.waitingOnOthers');
  return `<button class="dk-mv" data-goto="${esc(w.project)}"><span class="d wait"></span><span class="b"><span class="l1"><span class="p">${esc(w.projectName)}</span><span class="r">${esc(when)}</span></span><span class="l2">${esc(w.title)}</span><span class="l3"><span class="wt">${esc(what)}</span></span></span></button>`;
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
      out.push(`<div class="ch-me"><div class="ch-meta"><b>${esc(t('desk.chatYou'))}</b>${esc(clock(it.at))}</div><div class="bb">${pics}${esc(it.text || '')}</div></div>`);
    } else if (it.kind === 'card') {
      const what = it.declined ? t('desk.chatDeclined') : it.card === 'pick' && it.answer ? t('desk.chatPicked', { label: it.answer }) : it.card === 'doneWhen' ? t('desk.chatDoneWhenAsked') : it.card === 'plan' ? t('desk.chatPlanSet', { title: it.title || '' }) : it.card === 'secret' ? t('desk.chatSecretGiven') : it.answer || it.title || '';
      out.push(`<div class="ch-me"><div class="ch-meta"><b>${esc(t('desk.chatYou'))}</b>${esc(clock(it.at))} · ${esc(t(it.card === 'pick' ? 'desk.chatOnPick' : 'desk.chatOnCard'))}</div><div class="bb">${esc(what)}${it.note ? `<div class="ch-note">${esc(it.note)}</div>` : ''}</div></div>`);
    } else if (it.kind === 'steps') {
      const bits = [t(it.count === 1 ? 'desk.chatStepOne' : 'desk.chatSteps', { n: it.count }), it.what, it.commits ? t(it.commits === 1 ? 'desk.chatOneCommit' : 'desk.chatCommits', { n: it.commits }) : null].filter(Boolean);
      out.push(`<div class="ch-st">› ${esc(bits.join(' · '))}</div>`);
    } else if (it.kind === 'reply') {
      out.push(`<div class="ch-it" data-ch-reply="1"><div class="ch-meta">${esc(t('desk.chatThem'))} ${esc(clock(it.at))}</div><div class="bb md">${md(it.text)}${it.cut ? `<p class="ch-cut">${esc(t('desk.chatReplyCut'))}</p>` : ''}</div></div>`);
    } else if (it.kind === 'live') {
      out.push(`<div class="ch-live"><span class="d"></span>${esc(it.text || t('desk.nowWorking'))}</div>`);
    } else if (it.kind === 'earlier') {
      out.push(`<div class="ch-st ch-earlier">${esc(t('desk.chatEarlier'))}</div>`);
    }
  }
  if (!(items || []).length && !o.loading) out.push(`<p class="dk-empty">${esc(t(o.error ? 'desk.chatCantRead' : 'desk.chatNothing'))}</p>`);
  return out.join('');
}
