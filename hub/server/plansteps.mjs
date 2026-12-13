// What a finished plan came to, for its Ready to accept card (the accept-what
// picture A, 2026-12-13: "It asks me to accept but I don't know what"): the
// result on top (the branch arm it took, in the plan's own words), then one
// row per step (Do, Gate, Branch) with its result in a line, and what opens
// in place under each: its proof lines and file, the gate's question with the
// person's answer, the branch arms with the one taken. "Done when" steps are
// the frozen checks, shown as their proof tiles; they are no rows here.
//
// A step's result in a line comes from the plan's Log when it says it
// ("Step 4 done: ...", "Step 2: you chose ..."), else from the step itself:
// the answer at a gate, "Skipped: ..." for a step skipped, the arm a branch
// took, else the first sentence of its first proof. Everything is cut to a
// bounded size: the Desk sends it to every phone on each change.

import { splitAt } from './planfmt.mjs';

const MAX_STEPS = 30;
const MAX_LINES = 8;
// A step's proofs as lines to read: each Proof line split at its sentences, at most MAX_LINES, each cut at 320.
function proofLines(texts) {
  const out = [];
  for (const t of texts) for (const x of String(t).replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z0-9"“(`])/)) if (x.trim() && out.length < MAX_LINES) out.push(cut(x.replace(/\.$/, ''), 320));
  return out;
}
const cut = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 3).replace(/\s+\S*$/, '') + '...' : t;
};
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
// A line said short: a file named in brackets left to the proof lines under it.
const short = (s) => cap(String(s || '').replace(/\s*\((?:[^()]*\/)?[\w.-]+\.[A-Za-z0-9]{1,6}(?:[^()]*)\)/g, '').trim());
const unquote = (s) => String(s || '').trim().replace(/^["“]+|["”]+$/g, '').trim();

// The first sentence of a line (a file name or a number never ends one).
function firstSentence(s) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  const m = t.match(/^(.+?[.!?])\s+(?=[A-Z0-9"“(])/);
  return (m ? m[1] : t).replace(/[.]$/, '');
}

// A file a proof names (bench/scores/table.md), shown under its lines.
const FILE_RE = /(?:^|[\s(`])((?:\.{0,2}\/)?[\w.-]+(?:\/[\w.@+-]+)+\.[A-Za-z0-9]{1,6})\b/;
const fileOf = (texts) => { for (const t of texts) { const m = String(t).match(FILE_RE); if (m) return m[1]; } return null; };

// A step's short name, and the rest of its words: a Gate by its question,
// else the words before its first ":" (or its first sentence).
function nameOf(kind, text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  // Its name without what it says in brackets ("Cloud models on the 3 episodes (the services chosen at the gate)").
  const plain = (x) => x.replace(/\s*\([^()]*\)/g, '').replace(/\s+([,.;:])/g, '$1').trim();
  if (kind === 'gate') {
    const parts = t.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/);
    const q = [...parts].reverse().find((x) => /\?["”)]?$/.test(x));
    if (q && q !== t) return { name: cut(cap(plain(q)), 90), more: cut(parts.filter((x) => x !== q).join(' '), 240) };
  }
  const colon = t.indexOf(': ');
  if (colon > 0 && plain(t.slice(0, colon)).length <= 90) return { name: cap(plain(t.slice(0, colon))), more: cut(t.slice(colon + 2), 240) };
  const s = firstSentence(t);
  if (plain(s).length <= 90 && s !== t) return { name: cap(plain(s)), more: cut(t.slice(s.length).replace(/^[.!?]\s*/, ''), 240) };
  return { name: cut(cap(plain(t)), 90), more: plain(t).length > 90 ? cut(t, 240) : '' };
}

// The Log's line for step n, by what it says: done, chosen at a gate, skipped, or any.
function logFor(log, n) {
  const out = { done: null, chose: null, skipped: null, any: null };
  for (const e of log || []) {
    const t = String(e.text || '');
    let m;
    if ((m = t.match(new RegExp(`^Step ${n} done\\s*[:,]\\s*(.+)$`, 'i')))) out.done = { text: m[1], at: e.at };
    else if ((m = t.match(new RegExp(`^Step ${n}\\s*:\\s*you chose\\s+(.+)$`, 'i')))) out.chose = { text: m[1], at: e.at };
    else if ((m = t.match(new RegExp(`^Step ${n} skipped\\b\\s*(.*)$`, 'i')))) out.skipped = { text: m[1], at: e.at };
    else if ((m = t.match(new RegExp(`^Step ${n}\\s*[:,]\\s*(.+)$`, 'i')))) out.any = { text: m[1], at: e.at };
  }
  return out;
}

// A branch's arms: "[x] If yes: ..." as planfmt reads them, and "[x] Yes: ..." as a worker may write them. A Proof
// line after an arm (indented under it) is that arm's.
function armsOf(subs) {
  const arms = [];
  let last = null;
  const proofsOfStep = [];
  for (const x of subs || []) {
    if (x.k === 'arm') { last = { cond: x.cond, then: x.then, mark: x.mark, note: x.note, proof: null, at: x.at }; arms.push(last); continue; }
    if (x.k === 'other') {
      const m = String(x.text).match(/^\[( |x|X|-|\?)\]\s*(?:If\s+)?([^:]{1,60}):\s*(.*)$/);
      if (m) { const { text, at } = splitAt(m[3]); last = { cond: m[2].trim(), then: text, mark: m[1] === 'X' ? 'x' : m[1], note: null, proof: null, at }; arms.push(last); continue; }
    }
    if (x.k === 'proof') { if (last) { if (!last.proof) last.proof = x.text; } else proofsOfStep.push(x); }
  }
  return { arms, proofsOfStep };
}

/**
 * A plan's steps as its Ready to accept card shows them, or null when it has
 * none but its done-when checks. `o`: the plan as planfmt parses it; `d`: as
 * derive() reads it (each step's state and time).
 */
export function deskSteps(o, d) {
  if (!o || !Array.isArray(o.steps)) return null;
  const log = (d && d.log) || [];
  const rows = [];
  o.steps.forEach((s, i) => {
    if (s.kind === 'done' || rows.length >= MAX_STEPS) return;
    const n = i + 1;
    const ds = (d && d.steps && d.steps[i]) || {};
    const { name, more } = nameOf(s.kind, s.text);
    const subs = s.subs || [];
    const isBranch = s.kind === 'branch';
    const { arms, proofsOfStep } = isBranch ? armsOf(subs) : { arms: [], proofsOfStep: subs.filter((x) => x.k === 'proof') };
    const proofTexts = proofsOfStep.map((x) => x.text);
    const question = (subs.find((x) => x.k === 'question') || {}).text || null;
    const answer = subs.find((x) => x.k === 'answer') || null;
    const skippedSub = subs.find((x) => x.k === 'other' && /^Skipped\s*:/i.test(x.text));
    const skippedWords = skippedSub ? splitAt(skippedSub.text.replace(/^Skipped\s*:\s*/i, '')) : null;
    const lg = logFor(log, n);
    const state = s.mark === '-' ? 'skip' : s.mark === 'x' ? 'done' : ds.state || 'todo';
    const taken = arms.find((a) => a.mark === 'x') || null;
    let res = '';
    let at = ds.at || null;
    if (state === 'skip') {
      const why = skippedWords ? skippedWords.text : lg.skipped ? lg.skipped.text.replace(/^\((.*)\)\s*[;,.]?.*$/, '$1') : '';
      res = why ? `Skipped: ${why.charAt(0).toLowerCase() + why.slice(1)}` : 'Skipped';
      if (!at && lg.skipped) at = lg.skipped.at;
    } else if (s.kind === 'gate' && answer) res = `You chose: ${unquote(answer.text)}`;
    else if (s.kind === 'gate' && lg.chose) res = `You chose: ${unquote(lg.chose.text)}`;
    else if (isBranch && taken) res = `${cap(taken.cond)}: ${taken.then}`;
    else if (lg.done) res = cap(lg.done.text);
    else if (proofTexts.length) res = short(firstSentence(proofTexts[0]));
    else if (state === 'done' && lg.any) res = cap(lg.any.text);
    if (!at) { const l = lg.done || lg.chose || lg.skipped || lg.any; if (l && l.at) at = l.at; }
    const row = {
      n, kind: s.kind, mark: s.mark, state, name, ...(more ? { more: cap(more) } : {}), res: cut(res, 160), at,
      proofs: proofLines(proofTexts), file: fileOf(proofTexts),
    };
    if (s.kind === 'gate') { row.question = question ? cut(question, 400) : null; row.answer = answer ? cut(unquote(answer.text), 200) : null; }
    if (skippedWords) row.skipped = cut(skippedWords.text, 200);
    if (isBranch) row.arms = arms.slice(0, 6).map((a) => ({ cond: cut(cap(a.cond), 60), then: cut(a.then, 160), state: a.mark === 'x' ? 'taken' : a.mark === '-' ? 'skip' : 'todo', ...(a.mark === 'x' ? { why: cut(short(a.note || firstSentence(a.proof || '')), 140) || null } : {}) }));
    rows.push(row);
  });
  if (!rows.length) return null;
  // The result: the arm its last branch took, in the plan's words; else what its last step done came to.
  const br = [...rows].reverse().find((r) => r.kind === 'branch' && r.arms && r.arms.some((a) => a.state === 'taken'));
  let result = null;
  if (br) { const a = br.arms.find((x) => x.state === 'taken'); result = { title: cut(cap(a.then), 120), line: a.why || null, from: 'branch' }; }
  else { const last = [...rows].reverse().find((r) => r.state === 'done' && r.res); if (last) result = { title: cut(last.res, 120), line: null, from: 'step' }; }
  const count = { total: rows.length, done: rows.filter((r) => r.state === 'done').length, skipped: rows.filter((r) => r.state === 'skip').length };
  count.left = count.total - count.done - count.skipped;
  // A step skipped after the person's answer at a gate is the person's call.
  count.byYou = rows.some((r) => r.state === 'skip' && rows.some((g) => g.kind === 'gate' && g.n < r.n && g.answer));
  const dw = (o.meta || []).map((m) => String(m).match(/^Done when\s*:\s*(.+)$/i)).find(Boolean);
  return { steps: rows, result, count, doneWhen: dw ? cut(dw[1], 400) : null };
}
