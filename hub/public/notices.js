// Notices said by the thing they are about (docs/NOTIFICATIONS.md, the
// notifications picture A). Nothing floats over the page: what the person did
// is said by the button or the box he used (and a line of the day's
// Activity), a nudge sits under its box, an error is a red band on the card,
// row or sheet where it failed (with Try again: the same tap again), and what
// happened elsewhere waits in "Updates N" at the Desk's top, which opens the
// day's Activity in the Desk's place.
//
// The bands and lines under boxes are kept here, not in the page: a page
// drawn again (each board state) gets them back on the element they belong
// to, found again by its data attributes (a MutationObserver puts them back).
//
// window.__notices: every notice said, oldest first ({ kind, text, at,
// where }), for the checks (apps/phone/tools/notices-web-check.mjs).

const DAY_KEY = () => { const d = new Date(); return `nt.day.${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const NOW_MS = 15 * 60000;
const ICON = (d, w = 15, sw = 1.8) => `<svg width="${w}" height="${w}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const NI = {
  check: ICON('<path d="M4.5 10.5l3.5 3.5 7.5-8"/>', 14, 2.2),
  warn: ICON('<path d="M10 3.5l7 12.5H3z"/><path d="M10 8.5v3.5"/><path d="M10 14.6v.1"/>', 16),
  undo: ICON('<path d="M7.5 5.5L4 9l3.5 3.5"/><path d="M4.5 9H12a4 4 0 0 1 0 8h-2"/>', 15),
  chev: ICON('<path d="M5 7.5l5 5 5-5"/>', 14, 2),
  chevUp: ICON('<path d="M5 12.5l5-5 5 5"/>', 14, 2),
  chevR: ICON('<path d="M8 5l5 5-5 5"/>', 14, 2),
  chevL: ICON('<path d="M12 5l-5 5 5 5"/>', 16, 2),
  close: ICON('<path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/>', 13, 2),
  flag: ICON('<path d="M5 17V4"/><path d="M5 4h9l-2 3.5 2 3.5H5"/>', 14),
  down: ICON('<path d="M10 4v9"/><path d="M6 9.5l4 4 4-4"/><path d="M4.5 16h11"/>', 14),
};

// The elements a notice is about: a card, a row, a sheet, a box.
const CARD = '[data-dk-card], [data-dk-sent], .dk-acc, .dk-mv, .dk-card, .dk1, .pcard, .card, .sheet, article, .modal, .mc-sheet';
const BOX = 'form, .dk-say, .ch-foot, .tk-foot, .ls-foot, .pl-in, .say, .box, .field';
const PRESSED = 'button, [role="button"], a, .dk-opt, .i-row, .seg, label';
// Past words a button can say for itself: "Sent", "Copied", "Saved"...
const SHORT = new Set(['Sent', 'Copied', 'Saved', 'Steered', 'Stopped', 'Started', 'Typed', 'Greenlit', 'Parked', 'Moved', 'Added', 'Accepted', 'Reopened', 'Removed', 'Hidden', 'Written', 'Remembered', 'Switched', 'Brought', 'Paused', 'Resumed', 'Closed', 'Undone', 'Picked', 'Approved', 'Denied', 'Refused', 'Allowed', 'Proven', 'Rolled', 'Trusted', 'Discarded', 'Attached', 'Confirmed', 'Changed', 'Killed', 'Signed', 'Queued']);

/** A selector that finds this element again after the page is drawn again: its id, else its data attributes. */
export function locate(el) {
  for (let e = el; e && e.nodeType === 1 && e !== document.body; e = e.parentElement) {
    if (e.id && !/^nt-/.test(e.id)) return `#${CSS.escape(e.id)}`;
    const attrs = [...e.attributes].filter((a) => a.name.startsWith('data-') && !a.name.startsWith('data-nt') && a.value.length < 300 && a.value !== '');
    if (attrs.length) {
      const own = e.tagName.toLowerCase() + attrs.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
      if (e === el) return own;
      // The pressed element has no attributes of its own: its place in the one that has them.
      const path = [];
      for (let x = el; x && x !== e; x = x.parentElement) {
        const sib = x.parentElement ? [...x.parentElement.children].filter((c) => c.tagName === x.tagName) : [];
        path.unshift(`${x.tagName.toLowerCase()}:nth-of-type(${sib.indexOf(x) + 1})`);
      }
      return `${own} ${path.join(' > ')}`;
    }
  }
  return null;
}
// The views' own places: a band there is at the view's head.
const HEADS = ['#dk', '#sheet', '#lv-fs', '#dk-chat', '#dk-tr', '#dk-ls', '#dk-tk', '#dk-pf'];
const find = (sel) => { if (!sel) return null; try { return document.querySelector(sel); } catch { return null; } };

/** The word a button says for what was done ("Sent: B" -> "Sent"), else "Done". */
export function shortWord(text, done = 'Done') {
  const w = String(text || '').trim().split(/[\s:.,!]+/)[0] || '';
  return SHORT.has(w) ? w : /^Copied/.test(text) ? 'Copied' : done;
}

export function createNotices(env) {
  const { esc, t } = env;
  const log = (window.__notices = window.__notices || []);
  let tap = null; // { el, sel, box, at }: the element the person last pressed, typed or sent from
  const bands = new Map(); // id -> { sel, text, head, retry (selector to press again), open, at, id }
  const unders = new Map(); // id -> { sel (the box), text, kind ('bad'|'ok'), until }
  let day = [];
  try { day = JSON.parse(localStorage.getItem(DAY_KEY()) || '[]'); } catch { day = []; }
  if (!Array.isArray(day)) day = [];
  const keep = () => { try { localStorage.setItem(DAY_KEY(), JSON.stringify(day.slice(0, 300))); } catch { /* private window */ } };
  let filter = 'all';

  // ---- what the person pressed
  const note = (el) => {
    if (!el || el.nodeType !== 1 || el.closest('.nt-band, .nt-under, .nt-act')) return;
    const p = el.closest(PRESSED) || el;
    tap = { el: p, sel: locate(p), box: p.closest(BOX), boxSel: p.closest(BOX) ? locate(p.closest(BOX)) : null, card: p.closest(CARD), cardSel: p.closest(CARD) ? locate(p.closest(CARD)) : null, at: Date.now() };
  };
  document.addEventListener('pointerdown', (e) => note(e.target), true);
  document.addEventListener('click', (e) => note(e.target), true);
  document.addEventListener('submit', (e) => { note(e.target.querySelector('button[type="submit"], button') || e.target); if (tap) { tap.box = e.target; tap.boxSel = locate(e.target); } }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target && /^(TEXTAREA|INPUT)$/.test(e.target.tagName)) note(e.target); }, true);
  // A box typed in again: its nudge goes.
  document.addEventListener('input', (e) => {
    for (const [id, u] of unders) { const b = find(u.sel); if (u.kind === 'bad' && b && b.contains(e.target)) { unders.delete(id); const el = document.getElementById(`nt-u-${id}`); if (el) el.remove(); } }
  }, true);

  /** What the person pressed when the action began: a toaster() takes it at once. */
  const taken = () => (tap && Date.now() - tap.at < 15000 ? { ...tap } : null);

  const said = (kind, text, where) => { log.push({ kind, text: String(text || ''), at: Date.now(), where: where || '' }); if (log.length > 400) log.splice(0, log.length - 400); };
  const add = (e) => {
    // The same thing again within ten minutes (an error after Try again, the same reply twice): one line, "x2", at the
    // newest time.
    const now = Date.now();
    const same = day.find((d) => d.kind === e.kind && d.text === e.text && (d.sub || '') === (e.sub || '') && now - d.at < 600000 && !d.undone);
    if (same) {
      Object.assign(same, e, { id: same.id, at: now, times: (same.times || 1) + 1, resolved: 0 });
      day = [same, ...day.filter((d) => d !== same && !(same.key && d.key === same.key))];
      keep();
      env.changed();
      return same;
    }
    const x = { id: e.id || `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: e.at || Date.now(), ...e };
    if (x.key) day = day.filter((d) => d.key !== x.key);
    day.unshift(x);
    keep();
    env.changed();
    return x;
  };

  // ---- the elements that say it
  function flash(el, word) {
    if (!el || !el.isConnected || el.tagName === 'FORM' || el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return false;
    if (el.dataset.ntFlash) return true;
    const was = el.innerHTML;
    const w = el.getBoundingClientRect().width;
    el.dataset.ntFlash = '1';
    el.classList.add('nt-flash');
    if (w) el.style.minWidth = `${Math.round(w)}px`;
    el.innerHTML = `<span class="nt-ok">${NI.check}</span><span>${esc(word)}</span>`;
    setTimeout(() => { if (el.isConnected && el.dataset.ntFlash) { el.innerHTML = was; el.classList.remove('nt-flash'); el.style.minWidth = ''; delete el.dataset.ntFlash; } }, 1500);
    return true;
  }
  function under(sel, text, kind, ms) {
    if (!sel) return false;
    const id = `${kind}${Math.abs(hash(sel))}`;
    unders.set(id, { sel, text, kind, until: ms ? Date.now() + ms : 0 });
    if (ms) setTimeout(() => { const u = unders.get(id); if (u && u.until && u.until <= Date.now()) { unders.delete(id); const el = document.getElementById(`nt-u-${id}`); if (el) el.remove(); } }, ms + 30);
    put();
    return !!find(sel);
  }

  /** Mine: what the person just did, said by what he used; a line of the day's Activity. */
  function mine(text, at, { short, quiet = false } = {}) {
    const words = String(text || '').trim();
    if (!words) return;
    said('mine', words, at && at.sel);
    if (!quiet) add({ kind: 'mine', mark: 'ok', text: words, by: true });
    if (!at) return;
    const word = short || shortWord(words, t('notice.done'));
    // Sent from a box: "Sent" under it; else the button he pressed says its word.
    if (at.box && at.boxSel && (at.el === at.box || at.box.contains(at.el))) { under(at.boxSel, word, 'ok', 2500); return; }
    const el = at.el && at.el.isConnected ? at.el : find(at.sel);
    flash(el, word);
  }

  /** A nudge: under the box it is about, in red, until he types; else at the view's head. */
  function nudge(text, at, { box = null } = {}) {
    const words = String(text || '').trim();
    said('nudge', words, at && at.sel);
    let b = box || (at && at.box);
    // A button of a card with a field of its own (a note to write first): under that field.
    if (!b && at && at.card && at.card.isConnected) { const f = at.card.querySelector('textarea, input[type="text"], input:not([type])'); if (f) b = f.closest(BOX) || f; }
    if (!b && document.activeElement && document.activeElement.closest) b = document.activeElement.closest(BOX);
    const sel = b ? locate(b) : null;
    if (sel && under(sel, words, 'bad', 0)) return;
    band(words, { ...(at || {}), cardSel: null }, { retry: false, nudge: true });
  }

  /** An error: a red band on the card or row where it failed, Try again pressing the same thing again. */
  function band(text, at, { retry = true, open = null, head = '', sel = null, key = null, quiet = false, nudge: isNudge = false } = {}) {
    const words = String(text || '').trim();
    if (!words) return;
    if (!isNudge) said('error', words, sel || (at && (at.cardSel || at.sel)));
    // Where: the card or row it is about, else the view in front's head.
    const where = sel || (at && at.cardSel) || env.viewHead();
    const id = key || `b${Math.abs(hash(where))}`;
    const again = retry === true ? (at && at.sel) : typeof retry === 'string' ? retry : null;
    bands.set(id, { id, sel: where, view: env.viewKey ? env.viewKey() : '', text: words, head, retry: again, retryFn: typeof retry === 'function' ? retry : null, open, at: Date.now(), nudge: isNudge });
    if (!quiet && !isNudge) add({ kind: 'error', mark: 'bad', text: words, key: `err:${id}`, band: id, needs: true });
    put();
    setTimeout(put, 1700);
  }
  function dropBand(id, { resolved = true } = {}) {
    bands.delete(id);
    const el = document.getElementById(`nt-b-${id}`);
    if (el) el.remove();
    const e = day.find((d) => d.band === id && d.needs);
    if (e && resolved) { e.needs = false; e.resolved = Date.now(); keep(); env.changed(); }
  }

  // ---- put the bands and lines back on their elements, after every draw
  let putting = false;
  function put() {
    if (putting) return;
    putting = true;
    try {
      for (const [id, b] of bands) {
        if (document.getElementById(`nt-b-${id}`)) continue;
        // A view's head band belongs to that view: another view in the same place does not get it.
        if (HEADS.includes(b.sel) && env.viewKey && b.view !== env.viewKey()) continue;
        let host = find(b.sel);
        // Its card went (answered elsewhere, its gate closed): the band moves to the view's head, never lost.
        if (!host && !HEADS.includes(b.sel) && Date.now() - b.at > 1500) { b.sel = env.viewHead(); b.view = env.viewKey ? env.viewKey() : ''; b.retry = null; b.retryFn = null; host = find(b.sel); }
        if (!host) continue;
        const again = b.retryFn || (b.retry && find(b.retry));
        const html = `<div class="nt-band${b.nudge ? ' nudge' : ''}" id="nt-b-${id}" role="alert"><span class="nt-w">${NI.warn}</span><div class="nt-x">${b.head ? `<b>${esc(b.head)}</b> ` : ''}${esc(b.text)}</div><div class="nt-acts">${again ? `<button class="nt-act bad" data-nt-retry="${id}">${esc(t('notice.tryAgain'))}</button>` : ''}${b.open ? `<button class="nt-act" data-nt-open="${id}">${esc(t('notice.openIt'))}</button>` : ''}<button class="nt-act x" data-nt-drop="${id}" aria-label="${esc(t('toast.dismiss'))}">${NI.close}</button></div></div>`;
        // A view's head: first in it; a card or a row: inside it, at its foot.
        if (HEADS.includes(b.sel)) { const hw = host.querySelector(':scope > .ch-hw'); if (hw) hw.insertAdjacentHTML('afterend', html); else host.insertAdjacentHTML('afterbegin', html); } else host.insertAdjacentHTML('beforeend', html);
      }
      for (const [id, u] of unders) {
        if (document.getElementById(`nt-u-${id}`)) continue;
        const box = find(u.sel);
        if (!box) continue;
        box.insertAdjacentHTML('afterend', `<div class="nt-under ${u.kind}" id="nt-u-${id}" role="${u.kind === 'bad' ? 'alert' : 'status'}">${u.kind === 'ok' ? `<span class="nt-ok">${NI.check}</span>` : ''}${esc(u.text)}</div>`);
      }
    } finally { putting = false; }
  }
  const mo = new MutationObserver(() => { if (!putting && (bands.size || unders.size)) queueMicrotask(put); });
  mo.observe(document.body, { childList: true, subtree: true });

  document.addEventListener('click', (e) => {
    const r = e.target.closest('[data-nt-retry], [data-nt-open], [data-nt-drop], [data-nt-act]');
    if (!r) return;
    e.preventDefault();
    e.stopPropagation();
    if (r.dataset.ntDrop) { dropBand(r.dataset.ntDrop, { resolved: false }); return; }
    if (r.dataset.ntRetry) {
      const b = bands.get(r.dataset.ntRetry);
      if (!b) return;
      dropBand(b.id);
      if (b.retryFn) { b.retryFn(); return; }
      const el = find(b.retry);
      if (!el) return;
      // The same tap again: a box sends again, a button is pressed again.
      if (el.tagName === 'FORM') { if (el.requestSubmit) el.requestSubmit(); else el.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); } else el.click();
      return;
    }
    if (r.dataset.ntOpen) { const b = bands.get(r.dataset.ntOpen); if (b && b.open) env.run(b.open.act, b.open.arg); return; }
    if (r.dataset.ntAct) {
      const x = day.find((d) => d.id === r.dataset.ntId);
      const a = x && (x.actions || [])[Number(r.dataset.ntAct)];
      if (a) env.run(a.act, a.arg, x);
    }
  }, true);

  // ---- the Undo minutes count down where they show
  setInterval(() => {
    const now = Date.now();
    for (const el of document.querySelectorAll('[data-nt-until]')) {
      const until = Number(el.dataset.ntUntil), from = Number(el.dataset.ntFrom || 0);
      const left = Math.max(0, until - now);
      if (el.classList.contains('nt-drain')) { el.style.width = `${from && until > from ? (100 * left) / (until - from) : 0}%`; continue; }
      const s = Math.ceil(left / 1000);
      el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if (!left) { const b = el.closest('button'); if (b) b.disabled = true; }
    }
  }, 1000);

  // ---- from elsewhere: Updates and Activity
  function elsewhere(e) { said('elsewhere', e.text, e.key); return add({ kind: 'elsewhere', mark: e.mark || 'work', isNew: true, ...e }); }
  const fresh = () => day.filter((d) => d.kind === 'elsewhere' && d.isNew && !d.resolved);
  function seenAll() { let n = 0; for (const d of day) if (d.isNew) { d.isNew = false; n++; } if (n) keep(); }
  function resolve(key) { const d = day.find((x) => x.key === key); if (d && !d.resolved) { d.resolved = Date.now(); d.isNew = false; keep(); env.changed(); } }
  function patch(key, p) { const d = day.find((x) => x.key === key); if (d) { Object.assign(d, p); keep(); env.changed(); } return d; }

  /** "Updates N" for the Desk's chip row: N what waits there (the new ones from elsewhere and what still needs an
   *  action, an error), its blue dot while something in it is new. */
  function chipHtml(open) {
    if (!day.length) return '';
    const fr = fresh().length;
    const n = fr + day.filter((d) => d.kind === 'error' && d.needs && !d.resolved).length;
    const label = fr ? t('notice.updatesA11y', { n }) : n ? `${t('notice.updates')} · ${n}` : t('notice.updates');
    return `<button class="dk-chip nt-up${fr ? ' on' : ''}" data-nt-updates="1"${fr ? ' data-nt-new="1"' : ''} aria-label="${esc(label)}">${fr ? '<i style="background:var(--work)"></i>' : ''}${esc(t('notice.updates'))}${n ? ` <b>${n}</b>` : ''}${open ? NI.chevUp : NI.chev}</button>`;
  }

  const hm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const undoable = (d) => d.undo && d.undo.until && Date.parse(d.undo.until) > Date.now() && !d.undone;
  function rowHtml(d) {
    const acts = (d.actions || []).map((a, i) => {
      if (a.undo && !undoable(d)) return '';
      const until = a.undo ? Date.parse(d.undo.until) : 0;
      return `<button class="nt-act${a.undo ? ' undo' : a.bad ? ' bad' : ''}" data-nt-act="${i}" data-nt-id="${esc(d.id)}">${a.undo ? NI.undo : ''}${esc(a.label)}${a.undo ? ` <span class="t3" data-nt-until="${until}">${mss(until - Date.now())}</span>` : ''}</button>`;
    }).join('');
    // An error resolved, or its band gone: no Try again left.
    const errActs = d.kind === 'error' && d.needs && bands.has(d.band) ? `<button class="nt-act bad" data-nt-retry="${esc(d.band)}">${esc(t('notice.tryAgain'))}</button>` : '';
    const dot = d.kind === 'error' ? (d.needs ? 'bad' : 'tx3') : d.mark || 'tx3';
    const sub = d.undone ? t('activity.undoneAt', { time: hm(d.undone) }) : d.by ? t('activity.byYou') : d.sub || '';
    return `<li class="nt-row${d.undone ? ' undone' : ''}" data-nt-row="${esc(d.key || d.id)}"><i class="nt-dot ${dot}"></i><span class="nt-tm">${hm(d.at)}</span><div class="nt-tx"><div class="nt-tt">${esc(d.text)}${d.times > 1 ? ` <span class="t3">x${d.times}</span>` : ''}</div>${sub ? `<div class="nt-sb">${esc(sub)}</div>` : ''}${acts || errActs ? `<div class="nt-as">${errActs}${acts}</div>` : ''}</div></li>`;
  }

  /** The day's Activity, in the Desk's place (picture C's timeline). */
  function activityHtml() {
    const all = day;
    const needs = all.filter((d) => d.kind === 'error' && d.needs);
    const undo = all.filter(undoable);
    const list = filter === 'needs' ? needs : filter === 'undo' ? undo : all;
    const now = Date.now();
    const recent = list.filter((d) => now - d.at < NOW_MS), earlier = list.filter((d) => now - d.at >= NOW_MS);
    const seg = (k, words, n) => `<button class="nt-seg${filter === k ? ' on' : ''}" data-nt-filter="${k}">${esc(words)} <span>${n}</span></button>`;
    const group = (words, l) => (l.length ? `<div class="nt-grp">${esc(words)}</div><ol class="nt-list">${l.map(rowHtml).join('')}</ol>` : '');
    return `<div class="nt-page" data-nt-head="activity"><div class="nt-hw"><button class="nt-back" data-nt-back="1" aria-label="${esc(t('activity.back'))}">${NI.chevL}</button><div><h2 class="nt-h">${esc(t('activity.title'))}</h2><div class="nt-hs">${esc(t('activity.back'))}</div></div></div>
<p class="nt-sub">${esc(t('activity.sub'))}</p><div class="nt-segs">${seg('all', t('activity.all'), all.length)}${seg('needs', t('activity.needsAction'), needs.length)}${seg('undo', t('activity.undoable'), undo.length)}</div>
<div class="nt-tl">${list.length ? group(t('activity.now'), recent) + group(t('activity.earlier'), earlier) : `<p class="nt-empty">${esc(t('activity.empty'))}</p>`}</div></div>`;
  }
  document.addEventListener('click', (e) => {
    const f = e.target.closest('[data-nt-filter]');
    if (f) { filter = f.dataset.ntFilter; env.changed(); return; }
    if (e.target.closest('[data-nt-back]')) { env.closeActivity(); return; }
    if (e.target.closest('[data-nt-updates]')) { e.preventDefault(); env.openActivity(); }
  });

  return {
    taken, mine, nudge, band, dropBand, elsewhere, resolve, patch, seenAll, fresh, chipHtml, activityHtml, put,
    get day() { return day; },
    bandOn: (sel) => [...bands.values()].find((b) => b.sel === sel) || null,
    hasBands: () => bands.size,
  };
}

function mss(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }
