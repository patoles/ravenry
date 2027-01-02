// The proofs on the phone Desk (docs/CHECKER.md, phase 2 steps 1 and 2; the
// checker picture C, picked 2026-11-29): each done-when check of a piece of
// work as a tile where its check list was on the Ready card (its kind and
// what it showed: the picture the checker took, tests before and after
// "3 -> 0", the number "9.4 s", by hand "needs you"); a tap opens the proof
// full screen (#/desk/proof/<work>/<n>), with its evidence, the checker's
// words, the worker's own lines (quieter), the person's word, a note or a
// photo, Not right and Proven by me (POST /api/works/prove, the person's
// only: a paired phone is the person), and Accept the work when it can be.
// A check its checker says only the person can prove is a call in Your
// calls, answered in place. Pure: what the hub sent (state.works[].checks[]
// .proof, hub/server/proofs.mjs viewOf) turned into HTML; app.js draws it and
// sends the answers. Being checked (step 3) and back to the worker (step 5:
// Sent back, a failure's call after the rounds, the round's box on a proof)
// are drawn here too.

import { ownTitle, shown } from './sessions-view.js';

const esc = (s) => String(shown(s) ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// The title line under a project's name: none when it would print the name again.
const under = (x, cls, tag) => { const own = ownTitle(x.projectName, x.title); return own ? `<${tag} class="${cls}">${esc(own)}</${tag}>` : ''; };
const pad = (n) => String(n).padStart(2, '0');
const clock = (iso) => { const t = Date.parse(iso || ''); if (!Number.isFinite(t)) return ''; const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const sv = (d) => `<svg width="11" height="11" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const MARK = { proven: sv('<path d="M5 10.5l3.2 3.2L15 6.8"/>'), failed: sv('<path d="M6 6l8 8M14 6l-8 8"/>'), hand: '<b>?</b>', stale: sv('<path d="M15 9a5 5 0 1 0-1.5 4"/><path d="M15 4v5h-5"/>'), checking: '<i class="pf-spin" aria-hidden="true"></i>' };
const CAMERA = '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5h3l1.5-2h5l1.5 2h3v9.5H3z"/><circle cx="10" cy="11" r="3"/></svg>';

/** Where a proof opens: the Desk's page for it (app.js openDeskProof). */
export const proofHref = (work, i) => `#/desk/proof/${encodeURIComponent(work)}/${i}`;
const picUrl = (id, n) => `/api/works/proof/picture?id=${encodeURIComponent(id)}&n=${n}`;

const KIND = { picture: 'desk.proofKindPicture', flow: 'desk.proofKindFlow', test: 'desk.proofKindTest', number: 'desk.proofKindNumber', hand: 'desk.proofKindHand', none: 'desk.proofKindNone' };
const STATE = { proven: 'desk.proofStateProven', failed: 'desk.proofStateFailed', unproven: 'desk.proofStateUnproven', hand: 'desk.proofStateHand', stale: 'desk.proofStateStale', none: 'desk.proofStateNone', claimed: 'desk.proofStateClaimed', checking: 'desk.proofStateChecking', dropped: 'desk.proofStateDropped' };
const num = (x) => (x == null || x === '' ? '' : Number.isInteger(Number(x)) ? String(Number(x)) : String(Number(x)));
const withUnit = (v, u) => `${num(v)}${u ? ` ${u}` : ''}`;

/** A piece of work's frozen checks (the ones its tiles stand for). */
export const frozenChecks = (w) => (w.checks || []).filter((c) => c.frozen !== false);

/**
 * What a check's tile says: { kind, state, big, caption, tests, pics }.
 * `state`: proven, failed, unproven, hand, stale, none (no record yet).
 */
export function proofLook(c, t) {
  const p = c.proof;
  // Its checker takes it now (docs/CHECKER.md step 3): "taking it", in blue, the kind it had before if any.
  if (c.checking) return { kind: t(KIND[p && p.kind] || KIND.none), state: 'checking', big: t('desk.proofBigChecking'), caption: c.text, tests: null, pics: null };
  // The person dropped it (docs/CHECKER.md step 5): grey, it no longer counts.
  if (c.state === 'dropped') return { kind: t(KIND[p && p.kind] || KIND.none), state: 'dropped', big: t(STATE.dropped), caption: c.text, tests: null, pics: null };
  // Ticked by its worker with a Proof line and nothing checked it (the checker off): the worker's word, never a
  // proof. The count says the same (countOf).
  if (!p) return { kind: t('desk.proofKindNone'), state: c.state === 'proven' ? 'claimed' : 'none', big: t(c.state === 'proven' ? STATE.claimed : STATE.none), caption: c.text, tests: null, pics: null };
  const state = p.state || 'unproven';
  const person = p.person;
  let big = t(STATE[state] || STATE.unproven);
  let caption = c.text;
  let tests = null;
  const pics = p.kind === 'picture' && p.pictures > 0 ? { id: p.id, n: p.pictures } : null;
  if (p.tests && p.tests.after) { tests = { before: (p.tests.before && p.tests.before.failed) || 0, after: p.tests.after.failed || 0 }; caption = t('desk.proofTestsCaption'); }
  if (p.number) {
    big = withUnit(p.number.value, p.number.unit);
    if (p.number.limit != null) caption = t(/^>/.test(p.number.op || '') ? 'desk.proofAtLeast' : 'desk.proofWithin', { limit: withUnit(p.number.limit, p.number.unit) });
  }
  if (p.flow) big = p.flow.failedAt ? t('desk.proofBigStep', { n: p.flow.failedAt }) : t('desk.proofBigSteps', { n: (p.flow.steps || []).length });
  const notRight = !!(person && person.verdict === 'failed');
  if (notRight) { big = t('desk.proofBigNotRight'); if (person.note) caption = person.note; }
  else if (person && person.override) { big = t('desk.proofBigNotReal'); if (person.note) caption = person.note; return { kind: t(KIND[p.kind] || KIND.none), state, big, caption, tests: null, pics: null }; }
  else if (person && p.kind === 'hand') big = t('desk.proofBigByYou');
  else if (p.kind === 'hand' && state === 'hand') big = t(STATE.hand);
  return { kind: t(KIND[p.kind] || KIND.none), state, big, caption, tests: notRight ? null : tests, pics: notRight ? null : pics };
}

/**
 * A piece of work's count, from what its tiles say (proofLook), so the two never disagree: proven (a record, the
 * checker's or the person's), ticked by the worker (its Proof line with nothing that checked it), of the checks that
 * count. "2 of 3 proven", "1 of 1 ticked by the worker", "1 of 3 proven, 2 ticked by the worker"; `all` once every
 * one is proven. The Mac's DeskProof.count says the same.
 */
export function countOf(w, t) {
  let proven = 0;
  let ticked = 0;
  for (const c of frozenChecks(w)) {
    if (c.state === 'dropped') continue;
    const s = proofLook(c, t).state;
    if (s === 'proven') proven += 1;
    else if (s === 'claimed') ticked += 1;
  }
  const of = w.total || 0;
  const words = !ticked ? t('desk.proven', { n: proven, of }) : !proven ? t('desk.ticked', { n: ticked, of }) : t('desk.provenTicked', { n: proven, of, k: ticked });
  return { words, all: of > 0 && proven >= of };
}

/** One tile, a button that opens its proof full screen. */
export function tileHtml(w, c, i, o) {
  const { t } = o;
  const lk = proofLook(c, t);
  const mark = MARK[lk.state] ? `<span class="pf-mk">${MARK[lk.state]}</span>` : '';
  let big;
  if (lk.tests) big = `<span class="pf-big"><span class="${lk.tests.before ? 'bad' : 'ok'}">${lk.tests.before}</span><span class="ar">→</span><span class="${lk.tests.after ? 'bad' : 'ok'}">${lk.tests.after}</span></span>`;
  else if (lk.pics) big = `<span class="pf-pics">${Array.from({ length: Math.min(lk.pics.n, 2) }, (_, n) => `<img src="${esc(picUrl(lk.pics.id, n))}" alt="" loading="lazy">`).join('')}</span>`;
  else big = `<span class="pf-big">${esc(lk.big)}</span>`;
  const label = t('desk.proofTileA11y', { kind: lk.kind, state: t(STATE[lk.state] || STATE.unproven), text: c.text });
  return `<button class="pf-tile st-${lk.state}" data-dk="proof" data-dk-work="${esc(w.id)}" data-dk-i="${i}" aria-label="${esc(label)}"><span class="pf-k">${esc(lk.kind)}</span>${mark}${big}<span class="pf-cap">${esc(lk.caption)}</span></button>`;
}

/**
 * The tiles of a piece of work, in a strip that scrolls sideways when they do not fit; its box (pf-tw) is the
 * width the strip measures itself by (proofs.css: two a row when three would cut their words).
 */
export function tilesHtml(w, o) {
  const cs = frozenChecks(w);
  if (!cs.length) return '';
  return `<div class="pf-tw"><div class="pf-tiles" role="list">${cs.map((c, i) => tileHtml(w, c, i, o)).join('')}</div></div>`;
}

/** "By the checker on 8be21d0 at 13:40", once a checker wrote a record (else ''). */
export function byLine(w, t) {
  const lp = w.lastProof;
  if (!lp || !lp.at) return '';
  return `<div class="pf-by">${esc(lp.commit ? t('desk.proofByChecker', { commit: lp.commit, time: clock(lp.at) }) : t('desk.proofByCheckerAt', { time: clock(lp.at) }))}</div>`;
}

/** The calls the checkers' by-hand asks make, for Your calls (desk-view.js deskModel). */
export function handCalls(works) {
  const out = [];
  for (const w of works || []) {
    const cs = frozenChecks(w);
    for (const a of w.asks || []) {
      const i = cs.findIndex((c) => c.key === a.check);
      if (i < 0) continue;
      out.push({ key: `hand:${w.id}:${i}`, mark: a.proof, type: 'hand', work: w, project: w.project, projectName: w.projectName, title: w.title, at: a.at || null, ask: a.ask || null, why: a.why || null, text: a.text, i });
    }
  }
  return out;
}

// The note field: Enter keeps it (its words go with Proven by me or Not right).
function noteField(key, o, ph) {
  const busy = o.busy && o.busy.has(key);
  return `<form class="dk-say pf-note" data-dk-form="proof-note" data-dk-key="${esc(key)}"><input type="text" name="say" autocomplete="off" enterkeyhint="done" placeholder="${esc(ph)}" value="${esc((o.drafts && o.drafts[key]) || '')}" aria-label="${esc(ph)}"${busy ? ' disabled' : ''}></form>`;
}
// Add a photo: the phone's camera or its pictures, saved through the composer's route (app.js).
function photoButton(key, o) {
  const ph = o.photos && o.photos[key];
  const words = ph ? (ph.saving ? o.t('desk.proofPhotoSaving') : o.t('desk.proofPhotoAdded', { name: ph.name })) : o.t('desk.proofAddPhoto');
  return `<label class="pf-photo${ph && !ph.saving ? ' on' : ''}">${CAMERA}<span>${esc(words)}</span><input type="file" accept="image/*" capture="environment" data-dk-photo="${esc(key)}" aria-label="${esc(o.t('desk.proofAddPhoto'))}"></label>`;
}
// The note and the photo side by side; the photo's name under them once saved.
export function sayRow(key, o) {
  const ph = o.photos && o.photos[key];
  return `<div class="pf-say">${noteField(key, o, o.t('desk.proofNotePhone'))}${photoButton(key, o)}</div>${ph && !ph.saving ? `<div class="pf-photo-name">${esc(o.t('desk.proofPhotoAdded', { name: ph.name }))}</div>` : ''}`;
}

/** A check only the person can prove, in Your calls: the checker's ask, a note or a photo, Proven by me and Not right. */
export function handCard(x, o) {
  const { t } = o;
  const key = x.key;
  const busy = !!(o.busy && o.busy.has(key));
  const words = x.ask ? t('desk.proofAsk', { ask: x.ask }) : t('desk.proofAskNone', { text: x.text });
  // A check the checker could not prove (its budget ran out, it said unproven): why, under the check.
  const why = x.why ? `<div class="dk-note">${esc(t('desk.checkerCouldNot', { why: x.why }))}</div>` : '';
  const when = x.at && o.ago ? o.ago(x.at) : '';
  return `<article class="dk-card pf-call" data-dk-card="${esc(key)}" aria-label="${esc(`${x.projectName}: ${x.title}`)}"><div class="dk-hd"><div class="who"><div class="dk-proj">${esc(x.projectName)}</div>${under(x, 'dk-ttl', 'div')}</div>${when ? `<span class="dk-when">${esc(when)}</span>` : ''}</div>
<div class="dk-q">${esc(words)}</div>${why}${sayRow(key, o)}
<div class="dk-row2"><button class="dk-opt cen" data-dk="prove" data-dk-key="${esc(key)}" data-dk-v="failed"${busy ? ' disabled' : ''}>${esc(t('desk.proofNotRight'))}</button><button class="dk-opt ok" data-dk="prove" data-dk-key="${esc(key)}" data-dk-v="proven"${busy ? ' disabled' : ''}>${esc(t('desk.proofProvenByMe'))}</button></div>
<div class="dk-foot"><span></span><button class="dk-lk" data-dk="proof" data-dk-work="${esc(x.work.id)}" data-dk-i="${x.i}">${esc(t('desk.proofOfN', { n: x.i + 1, of: frozenChecks(x.work).length }))}</button></div>${busy ? `<div class="dk-busy">${esc(t('desk.sending'))}</div>` : ''}</article>`;
}

/**
 * A proof full screen (the checker picture C, the phone's right frame): its
 * state, kind and time, the check, the evidence, the checker's words, what
 * the worker says, the person's word; dots to the other proofs; at the foot
 * a note or a photo, Not right, Proven by me, and Accept the work when it
 * can be. `o`: { t, busy, drafts, photos, output ({ [id]: { text, cut, loading } }), canAccept }.
 */
export function proofPageHtml(w, i, o) {
  const { t } = o;
  const cs = frozenChecks(w);
  const c = cs[i];
  if (!c) return `<p class="dk-empty">${esc(t('desk.proofNoRecord'))}</p>`;
  const p = c.proof;
  const lk = proofLook(c, t);
  const key = `pf:${w.id}:${i}`;
  const busy = !!(o.busy && o.busy.has(key));
  const out = [];
  out.push(`<div class="pf-st st-${lk.state}">${MARK[lk.state] ? `<span class="pf-mk">${MARK[lk.state]}</span>` : ''}<span class="pf-chip">${esc(t(STATE[lk.state] || STATE.unproven))}</span><span class="pf-k">${esc(lk.kind)}</span><span class="pf-at">${esc(p && p.at ? clock(p.at) : '')}</span></div>`);
  out.push(`<h2 class="pf-h">${esc(c.text)}</h2>`);
  if (p) {
    if (p.pictures > 0) {
      out.push(`<div class="pf-cap2">${esc(t('desk.proofTakenCaps'))}</div><div class="pf-big-pics n${Math.min(p.pictures, 2)}">${Array.from({ length: Math.min(p.pictures, 4) }, (_, n) => `<a href="${esc(picUrl(p.id, n))}" target="_blank" rel="noopener"><img src="${esc(picUrl(p.id, n))}" alt="${esc(t('desk.proofTakenCaps'))}"></a>`).join('')}</div>`);
      if (p.compare) out.push(`<div class="pf-q">${esc(t('desk.proofCompare', { what: p.compare }))}</div>`);
    }
    const said = [];
    if (p.reading) said.push(`<div>${esc(t('desk.proofReading', { reading: p.reading }))}</div>`);
    if (p.tests) {
      if (p.tests.before) said.push(`<div>${esc(t('desk.proofTestsBefore', { passed: p.tests.before.passed, failed: p.tests.before.failed }))}</div>`);
      if (p.tests.after) said.push(`<div>${esc(t('desk.proofTestsAfter', { passed: p.tests.after.passed, failed: p.tests.after.failed }))}</div>`);
    }
    if (p.number) said.push(`<div class="pf-num">${esc(p.number.limit != null ? t('desk.proofNumberLimit', { value: withUnit(p.number.value, p.number.unit), limit: withUnit(p.number.limit, p.number.unit) }) : withUnit(p.number.value, p.number.unit))}${p.number.runs > 1 ? ` · ${esc(t('desk.proofRuns', { n: p.number.runs }))}` : ''}</div>`);
    if (p.ask) said.push(`<div class="pf-ask">${esc(t('desk.proofAsk', { ask: p.ask }))}</div>`);
    if (p.checker && p.checker.reason && p.checker.reason !== p.reading && !(p.by === 'person' && p.kind === 'hand' && !p.ask)) said.push(`<div class="pf-q">${esc(t('desk.proofChecker', { reason: p.checker.reason }))}</div>`);
    const run = [p.cmd, p.run && p.run.exit != null ? t('desk.proofExit', { exit: p.run.exit }) : '', p.run && p.run.seconds != null ? t('desk.proofSeconds', { n: num(p.run.seconds) }) : '', p.commit ? (p.branch ? t('desk.proofOn', { commit: p.commit, branch: p.branch }) : p.commit) : ''].filter(Boolean);
    if (run.length) said.push(`<div class="pf-run">${run.map((x, k) => (k === 0 && p.cmd ? `<code>${esc(x)}</code>` : esc(x))).join(' · ')}</div>`);
    if (said.length) out.push(`<div class="pf-box">${said.join('')}</div>`);
    if (p.flow && p.flow.steps) out.push(`<div class="pf-cap2">${esc(t('desk.proofStepsCaps'))}</div><ol class="pf-steps">${p.flow.steps.map((s) => `<li class="${s.ok ? 'ok' : 'bad'}">${esc(s.text)}${s.saw ? `: <span>${esc(s.saw)}</span>` : ''}</li>`).join('')}</ol>`);
    if (p.run && p.run.output) {
      const oo = o.output && o.output[p.id];
      out.push(`<button class="dk-lk pf-out-b" data-dk="proof-output" data-dk-id="${esc(p.id)}"${oo && oo.loading ? ' disabled' : ''}>${esc(t(oo && oo.text != null ? 'desk.proofHideOutput' : 'desk.proofWholeOutput'))}</button>`);
      if (oo && oo.text != null) out.push(`<pre class="pf-out">${esc(oo.text.length > 40000 ? oo.text.slice(-40000) : oo.text)}</pre>${oo.cut ? `<div class="pf-q">${esc(t('desk.proofOutputCut'))}</div>` : ''}`);
    }
    if (p.state === 'stale') out.push(`<div class="pf-q">${esc(t('desk.proofStaleWords', { commit: p.commit || '' }))}</div>`);
    if (p.never) out.push(`<div class="pf-q bad">${esc(t('desk.proofNever'))}</div>`);
    if (p.person) {
      const v = p.person.verdict;
      out.push(`<div class="pf-you ${v === 'proven' ? 'ok' : 'bad'}">${esc(t(p.person.override ? 'desk.proofYouNotReal' : v === 'proven' ? 'desk.proofYouProven' : 'desk.proofYouNotRight', { time: clock(p.person.at) }))}${p.person.note ? `: ${esc(p.person.note)}` : ''}</div>`);
      if (p.person.photo) out.push(`<div class="pf-big-pics n1"><a href="${esc(picUrl(p.id, 'you'))}" target="_blank" rel="noopener"><img src="${esc(picUrl(p.id, 'you'))}" alt="${esc(t('desk.proofYourPhoto'))}"></a></div>`);
    }
  } else out.push(`<div class="pf-box"><div>${esc(t('desk.proofNoRecord'))}</div></div>`);
  // Back to the worker (docs/CHECKER.md step 5, the checker picture C): sent back, or the person's call after its rounds.
  const bk = backBoxHtml(w, c, i, o);
  if (bk) out.push(bk);
  // What the worker says: its own lines, quieter; never a proof.
  const lines = (c.proofs || []).map((x) => x.text).filter(Boolean);
  out.push(`<div class="pf-cap2 q">${esc(t('desk.proofWorkerCaps'))}</div>${lines.length ? lines.map((l) => `<div class="pf-worker">${esc(l)}</div>`).join('') : `<div class="pf-worker">${esc(t('desk.proofWorkerNone'))}</div>`}`);
  const dots = cs.length > 1 ? `<div class="pf-dots" role="tablist">${cs.map((_, k) => `<button class="${k === i ? 'on' : ''}" data-dk="proof" data-dk-work="${esc(w.id)}" data-dk-i="${k}" aria-label="${esc(t('desk.proofOfN', { n: k + 1, of: cs.length }))}"${k === i ? ' aria-current="true"' : ''}></button>`).join('')}</div>` : '';
  // Its buttons (the checker picture C): Not right beside Accept the work while the check is proven and the work
  // can be accepted; else Not right beside Proven by me, and Accept the work under them when it can be.
  const acc = o.canAccept ? `<button class="dk-opt pri pf-acc" data-dk="accept" data-dk-work="${esc(w.id)}"${o.busy && o.busy.has(`accept:${w.id}`) ? ' disabled' : ''}>${esc(t('desk.proofAcceptWork'))}</button>` : '';
  const no = `<button class="dk-opt cen" data-dk="prove" data-dk-key="${esc(key)}" data-dk-v="failed"${busy ? ' disabled' : ''}>${esc(t('desk.proofNotRight'))}</button>`;
  const yes = `<button class="dk-opt ok" data-dk="prove" data-dk-key="${esc(key)}" data-dk-v="proven"${busy ? ' disabled' : ''}>${esc(t('desk.proofProvenByMe'))}</button>`;
  const buttons = lk.state === 'proven' && acc ? `<div class="dk-row2">${no}${acc}</div>` : `<div class="dk-row2">${no}${yes}</div>${acc}`;
  // With the checker on: Check again, this check alone (POST /api/works/check), when its checker is not running.
  const again = o.checkerOn && !c.checking && w.state !== 'accepted' ? `<button class="dk-lk pf-again" data-dk="check" data-dk-work="${esc(w.id)}" data-dk-check="${esc(c.key)}"${o.busy && o.busy.has(`check:${w.id}`) ? ' disabled' : ''}>${esc(t('desk.checkAgain'))}</button>` : '';
  const foot = `<div class="pf-foot">${dots}${sayRow(key, o)}${buttons}${again}${busy ? `<div class="dk-busy">${esc(t('desk.sending'))}</div>` : ''}</div>`;
  return `<div class="pf-page" data-pf-work="${esc(w.id)}" data-pf-i="${i}">${out.join('')}</div>${foot}`;
}

/** "38k", "1.2M": tokens as the checker's line says them. */
export function tok(n) { const x = Number(n) || 0; return x >= 1e6 ? `${+(x / 1e6).toFixed(1)}M` : `${Math.round(x / 1000)}k`; }

/**
 * The checker's line on a piece of work being checked (the checker picture
 * C): "Sonnet, 7 min, 38k tokens" with its budget bar (the larger of the
 * time and the tokens spent), or "Waits for the checker, 1 ahead"; Stop.
 */
export function checkerLineHtml(w, o) {
  const { t } = o;
  const ck = w.checker;
  if (!ck) return '';
  if (ck.state === 'queued') return `<div class="ck-line"><span>${esc(ck.ahead ? t('desk.checkerWaitsAhead', { n: ck.ahead }) : t('desk.checkerWaits'))}</span><button class="dk-lk" data-dk="check-stop" data-dk-work="${esc(w.id)}">${esc(t('desk.checkerStop'))}</button></div>`;
  const b = ck.budget || { minutes: 30, tokens: 200000 };
  const used = Math.min(1, Math.max((ck.seconds || 0) / 60 / (b.minutes || 30), (ck.tokens || 0) / (b.tokens || 200000)));
  const busy = o.busy && o.busy.has(`check:${w.id}`);
  return `<div class="ck-line"><span class="ck-what">${esc(t('desk.checkerLine', { model: ck.modelName || ck.model, min: ck.minutes || 0, tokens: tok(ck.tokens) }))}</span><span class="ck-cap">${esc(t('desk.checkerCap', { min: b.minutes, tokens: tok(b.tokens) }))}</span><button class="dk-lk" data-dk="check-stop" data-dk-work="${esc(w.id)}"${busy ? ' disabled' : ''}>${esc(t('desk.checkerStop'))}</button></div><div class="ck-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(used * 100)}"><i style="width:${Math.max(2, Math.round(used * 100))}%"></i></div>`;
}

/** Being checked: a piece of work whose checker runs or waits, its tiles (taking it, or what it said), its line. */
export function checkingCard(w, o) {
  const { t } = o;
  const of = w.total ? countOf(w, t).words : '';
  return `<article class="dk-acc ck-card" data-dk-work="${esc(w.id)}" data-dk-checking="${esc(w.id)}"><div class="dk-hd"><div class="who"><div class="dk-proj">${esc(w.projectName)}</div>${under(w, 'dk-ttl', 'div')}</div><span class="dk-prov ck">${esc(of)}</span></div>
${tilesHtml(w, o)}${checkerLineHtml(w, o)}</article>`;
}

// ------------------------------------------------------------ back to the worker (docs/CHECKER.md step 5)

/** "1 failed · back to its worker at 13:52, round 1 of 2" (or sent by you, or not typed yet and why). */
export function backWords(w, t) {
  const b = w.back;
  if (!b) return '';
  if (!b.typed) return t('desk.backLineNotTyped', { n: b.failed, why: b.error || '' });
  const time = clock(b.typedAt || b.at);
  return b.round > b.of ? t('desk.backLineYou', { n: b.failed, time, round: b.round }) : t('desk.backLine', { n: b.failed, time, round: b.round, of: b.of });
}

/** Sent back: one line per piece of work, its project and title and its round; a tap opens its first failed proof. */
export function backLineHtml(w, o) {
  const { t } = o;
  const cs = frozenChecks(w);
  const i = Math.max(0, cs.findIndex((c) => c.back && c.proof && c.proof.verdict === 'failed'));
  const words = backWords(w, t);
  return `<button class="dk-mv bk-line" data-dk="proof" data-dk-work="${esc(w.id)}" data-dk-i="${i}" data-dk-back="${esc(w.id)}" aria-label="${esc(t('desk.backA11y', { project: w.projectName, title: w.title, line: words }))}"><span class="d back"></span><span class="b"><span class="l1"><span class="p">${esc(w.projectName)}</span></span>${under(w, 'l2', 'span')}<span class="l3"><span class="bk">${esc(words)}</span></span></span></button>`;
}

/** The failures that wait for the person after the worker's rounds, for Your calls (desk-view.js deskModel). */
export function backCalls(works) {
  const out = [];
  for (const w of works || []) {
    const cs = frozenChecks(w);
    for (const x of (w.back && w.back.calls) || []) {
      const i = cs.findIndex((c) => c.key === x.check);
      if (i < 0) continue;
      out.push({ key: `back:${w.id}:${i}`, mark: x.proof, type: 'sentback', work: w, project: w.project, projectName: w.projectName, title: w.title, at: x.at || null, text: x.text, reason: x.reason, rounds: x.rounds, i });
    }
  }
  return out;
}

// The three answers on a failure: during a round (Add a note for it), or after the rounds (Send back again);
// Drop this check; Not a real failure. Each takes the note field's words (the key's draft).
function backButtons(key, { call, busy, t }) {
  const b = (act, words, cls = '') => `<button class="dk-opt bk-b${cls}" data-dk="back" data-dk-key="${esc(key)}" data-dk-act="${act}"${busy ? ' disabled' : ''}>${esc(t(words))}</button>`;
  const first = call ? b('send', 'desk.backSendAgain', ' pri') : b('note', 'desk.backAddNote');
  return `<div class="bk-row">${first}${b('drop', 'desk.backDrop')}${b('override', 'desk.backNotReal')}</div>`;
}

/**
 * On a proof full screen: the box of its round back to the worker ("Sent
 * back to its worker at 14:06, round 1 of 2", "It got this proof. The
 * checker runs every check again when it says done.", the person's notes,
 * then Add a note for it, Drop this check, Not a real failure); after the
 * rounds, the person's call (Send back again first); with the checker off,
 * a failure the person said not right, Send it back. A dropped check: Bring
 * it back. '' when none applies.
 */
export function backBoxHtml(w, c, i, o) {
  const { t } = o;
  const key = `pf:${w.id}:${i}`;
  const busy = !!(o.busy && o.busy.has(key));
  if (c.state === 'dropped') {
    const d = c.dropped || {};
    return `<div class="pf-box bk-box dropped"><div class="bk-h">${esc(t('desk.proofDroppedWords', { time: clock(d.at) }))}</div><div class="bk-row"><button class="dk-opt bk-b" data-dk="back" data-dk-key="${esc(key)}" data-dk-act="keep"${busy ? ' disabled' : ''}>${esc(t('desk.backKeep'))}</button></div></div>`;
  }
  const failed = !!(c.proof && c.proof.verdict === 'failed');
  if (!failed || w.state === 'accepted') return '';
  const b = c.back;
  if (c.call) {
    const n = (w.back && w.back.calls.find((x) => x.check === c.key) || {}).rounds || (w.back && w.back.round) || 2;
    return `<div class="pf-box bk-box call"><div class="bk-h">${esc(t('desk.backCallBox', { n }))}</div>${backButtons(key, { call: true, busy, t })}</div>`;
  }
  if (b) {
    const head = !b.typed ? t('desk.backBoxNotTyped', { why: b.error || '' }) : b.round > (w.back ? w.back.of : 2) ? t('desk.backBoxYou', { time: clock(b.typedAt || b.at), round: b.round }) : t('desk.backBox', { time: clock(b.typedAt || b.at), round: b.round, of: w.back ? w.back.of : 2 });
    const notes = (b.notes || []).map((x) => `<div class="bk-n">${esc(t(x.typed ? 'desk.backYourNote' : 'desk.backNoteWaits', { time: clock(x.at), note: x.note }))}</div>`).join('');
    return `<div class="pf-box bk-box"><div class="bk-h">${esc(head)}</div><div class="bk-s">${esc(t(o.checkerOn ? 'desk.backBoxNote' : 'desk.backBoxNoteOff'))}</div>${notes}${backButtons(key, { call: false, busy, t })}</div>`;
  }
  // The checker off: the person's Not right stays here until the person sends it back.
  if (!o.checkerOn && c.proof.person && c.proof.person.verdict === 'failed') return `<div class="pf-box bk-box off"><div class="bk-row"><button class="dk-opt bk-b pri" data-dk="back" data-dk-key="${esc(key)}" data-dk-act="send"${busy ? ' disabled' : ''}>${esc(t('desk.backSendIt'))}</button></div></div>`;
  return '';
}
