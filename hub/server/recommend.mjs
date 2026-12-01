// The recommended mark (docs/TALK.md section 6, the recommended mark
// picture B): the option of an ask, or the variant of a pick, the agent
// recommends, and why in its words. ravenryd carries it as `recommended`
// (an index) and `because` (daemon/internal/server/recommend.go). An older
// way of saying it, a label ending in "(recommended)" or "(my pick)" in any
// case, is read as the mark and cut from the label; a worker's own question
// marks an option the same way ("Two (Recommended)"), and gets the same.
// Pure functions: hub/tools/recommend-test.mjs.

const MARK = /\s*[([](recommended|my pick)[)\]]\s*$/i;

/** A label without its "(recommended)" or "(my pick)" ending, and whether it had one. A label that is only the mark stays. */
export function cutMark(label) {
  const s = String(label ?? '');
  const m = s.match(MARK);
  if (!m) return { label: s, marked: false };
  const cut = s.slice(0, m.index).trim();
  return cut ? { label: cut, marked: true } : { label: s, marked: false };
}

export const cutLabel = (label) => cutMark(label).label;

/** The index of the first label that carries the mark, or -1. */
export function markedIndex(labels) {
  return (Array.isArray(labels) ? labels : []).findIndex((l) => cutMark(l).marked);
}

/** What a card's answers are, as labels: an ask's options, a pick's variants. */
function labelsOf(cp) {
  if (cp.kind === 'pick') return (Array.isArray(cp.variants) ? cp.variants : []).map((v) => (v && v.label) || '');
  if (Array.isArray(cp.options)) return cp.options;
  if (cp.question && Array.isArray(cp.question.options)) return cp.question.options.map((o) => (o && o.label) || '');
  return [];
}

/**
 * A checkpoint with its mark read (in place): an ask's option labels and a
 * worker question's option labels cut, `recommended` an index in range (the
 * one given, else the first label that said it), `because` kept with it.
 * A pick's variant labels stay as its daemon holds them (an answer names
 * one by its label); its words cut them (variantsOf).
 */
export function readMark(cp) {
  if (!cp || typeof cp !== 'object') return cp;
  if (cp.kind !== 'ask' && cp.kind !== 'pick') { delete cp.recommended; delete cp.because; return cp; }
  const marked = markedIndex(labelsOf(cp));
  if (Array.isArray(cp.options)) cp.options = cp.options.map((o) => (typeof o === 'string' ? cutLabel(o) : o));
  if (cp.question && Array.isArray(cp.question.options)) cp.question.options = cp.question.options.map((o) => (o && typeof o.label === 'string' ? { ...o, label: cutLabel(o.label) } : o));
  if (cp.answer && typeof cp.answer.option === 'string') cp.answer = { ...cp.answer, option: cutLabel(cp.answer.option) };
  const n = labelsOf(cp).length;
  let rec = Number.isInteger(cp.recommended) && cp.recommended >= 0 && cp.recommended < n ? cp.recommended : null;
  if (rec == null && marked >= 0) rec = marked;
  if (rec == null) { delete cp.recommended; delete cp.because; return cp; }
  cp.recommended = rec;
  const why = typeof cp.because === 'string' ? cp.because.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
  if (why) cp.because = why; else delete cp.because;
  return cp;
}

const letterOf = (i) => String.fromCharCode(65 + i);
// In the line, an option that reads as a phrase goes on in lower case ("Recommended: the notes it hears."): its first
// word capitalised and no other; a name (one word, or a second capital, as in a product's name) stays as written.
const inLine = (s) => {
  const w = s.split(/\s+/);
  if (w.length < 2 || !/^[A-Z][a-z']*,?$/.test(w[0]) || w.slice(1).some((x) => /^[A-Z]/.test(x))) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
};
const endStop = (s) => (/[.!?…]$/.test(s) ? s : `${s}.`);

/**
 * What the card says of its mark, or null: its letter, the option's name,
 * the line under the question ("Recommended: The notes it hears.") and why.
 */
export function recommendedWords(cp) {
  if (!cp || !Number.isInteger(cp.recommended)) return null;
  const labels = labelsOf(cp);
  const i = cp.recommended;
  if (i < 0 || i >= labels.length) return null;
  const name = cutLabel(labels[i]).trim();
  if (!name) return null;
  const because = typeof cp.because === 'string' && cp.because.trim() ? endStop(cp.because.trim()) : null;
  // Once answered (recommendedAfter, and a client that answered it before the hub says so): "Recommended B", then
  // "you took it", or "you chose {letter}" with the letter chosen.
  return { index: i, letter: letterOf(i), name, line: `Recommended: ${endStop(inLine(name))}`, because, lead: `Recommended ${letterOf(i)}`, took: 'you took it', chose: 'you chose {letter}' };
}

/** The index the person chose on an answered card, or null (declined, or answered in words). */
export function chosenIndex(cp) {
  const a = cp && cp.answer;
  if (!a || a.declined || cp.state === 'declined') return null;
  if (cp.kind === 'pick') {
    if (!a.pick || typeof a.pick.label !== 'string') return null;
    const k = (cp.variants || []).findIndex((v) => v && v.label === a.pick.label);
    return k >= 0 ? k : null;
  }
  if (Number.isInteger(a.choice)) return a.choice;
  return null;
}

/**
 * An answered card's mark, as the chat says it (the picture B's answered
 * card): "Recommended B" then "you took it" or "you chose C"; just
 * "Recommended B" when the answer was no option (words, a refusal).
 */
export function recommendedAfter(cp) {
  const r = recommendedWords(cp);
  if (!r) return null;
  const k = chosenIndex(cp);
  const you = k == null ? null : k === r.index ? r.took : r.chose.replace('{letter}', letterOf(k));
  return { index: r.index, letter: r.letter, lead: r.lead, you, took: k === r.index, chosen: k };
}
