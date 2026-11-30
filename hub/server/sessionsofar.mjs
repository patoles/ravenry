// What a working session made since the person last wrote to it, and the
// card they answered after (the Desk's working-session panel, the desk6
// picture A: You asked, Made so far). Rules only, no model call, read from
// what the hub already keeps:
//
// - the commits in the session's folder since the person's message
//   (`git log --since`, read in the background and kept for a while, so a
//   tick never waits on git);
// - the pictures it sent the person as a pick (its pick cards, from its pane);
// - the decisions it recorded (`ravenry decide`, marked with its pane).
//
// No "tests pass" line: nothing machine-readable says so, and the hub does
// not read it from the session's words.

import { execFile } from 'node:child_process';
import { cut } from './nowline.mjs';

const after = (x, since) => !!x && (!since || Date.parse(x) > Date.parse(since));
const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/**
 * The card the person answered after their message: the last of the
 * session's cards answered or declined after `askAt` (an ask, a pick or an
 * approve; a secret never). { kind, at, label, note, answer, declined } or null.
 */
export function thenCard(cards, askAt) {
  let best = null;
  for (const cp of cards || []) {
    if (!cp || !['ask', 'pick', 'approve'].includes(cp.kind)) continue;
    if (cp.state !== 'answered' && cp.state !== 'declined') continue;
    const a = cp.answer || {};
    const at = a.at || cp.closed_at || null;
    if (!at || !after(at, askAt)) continue;
    if (best && Date.parse(best.at) >= Date.parse(at)) continue;
    const declined = cp.state === 'declined' || !!a.declined;
    best = {
      kind: cp.kind, at, declined,
      label: cp.kind === 'pick' && a.pick ? one(a.pick.label) || null : null,
      note: cp.kind === 'pick' && a.pick && a.pick.note ? cut(a.pick.note, 200) : null,
      // An ask's answer, or a pick's words when the person answered it in words instead of a variant.
      answer: cp.kind === 'ask' || (cp.kind === 'pick' && !a.pick) ? cut(a.option != null ? a.option : a.text != null ? a.text : '', 200) || null : null,
    };
  }
  return best;
}

/**
 * Made so far, since the person's message: { items, commits } where items
 * are, in this order, its commits (oldest first, at most `maxCommits`), its
 * picks and its decisions, each with its time; `commits` the whole count.
 */
export function madeSoFar({ askAt = null, commits = [], cards = [], decisions = [], pane = null, maxCommits = 8 } = {}) {
  const cs = (commits || []).filter((c) => c && after(c.at, askAt));
  const items = cs.slice(-maxCommits).map((c) => ({ kind: 'commit', hash: c.hash, text: cut(c.subject, 90), at: c.at }));
  for (const cp of cards || []) {
    if (cp && cp.kind === 'pick' && after(cp.created_at, askAt)) items.push({ kind: 'pick', n: Array.isArray(cp.variants) ? cp.variants.length : 0, at: cp.created_at, id: cp.id });
  }
  for (const d of decisions || []) {
    if (!d || d.by !== 'agent' || !d.recorded_by || !pane || d.recorded_by.pane !== pane || !after(d.at, askAt)) continue;
    items.push({ kind: 'decision', text: cut(d.quote, 120), at: d.at, id: d.id });
  }
  return { items, commits: cs.length };
}

// ------------------------------------------------------------ commits, read in the background

const FRESH_MS = 20000;
const cache = new Map(); // folder and since -> { at, list, loading }

/** The commits in a folder since a time, oldest first: [{ hash, at, subject }]; [] when not a repository. */
export function readCommits(folder, since) {
  return new Promise((resolve) => {
    execFile('git', ['-C', folder, 'log', `--since=${since}`, '--format=%h%x1f%cI%x1f%s', '-n', '50', 'HEAD'],
      { timeout: 4000, maxBuffer: 1 << 20, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' } },
      (err, out) => {
        if (err) return resolve([]);
        const list = String(out).split('\n').filter(Boolean).map((l) => { const [hash, at, subject] = l.split('\x1f'); return { hash, at, subject: subject || '' }; })
          .filter((c) => c.hash && c.at);
        resolve(list.reverse());
      });
  });
}

/**
 * The commits in a folder since `since`, as last read: the list, or null
 * until the first read lands. A read older than 20 s, or for another time,
 * starts again in the background; `onChange()` runs when its list changed.
 */
export function commitsSince(folder, since, { onChange = null, now = Date.now() } = {}) {
  if (!folder || !since) return null;
  const key = folder + '\0' + since;
  const c = cache.get(key);
  if ((!c || now - c.at > FRESH_MS) && !(c && c.loading)) {
    const prev = c ? c.list : null;
    cache.set(key, { at: c ? c.at : 0, list: prev, loading: true });
    // Kept small: a session's ask moves on, its old reads go.
    if (cache.size > 64) cache.delete(cache.keys().next().value);
    readCommits(folder, since).then((list) => {
      cache.set(key, { at: Date.now(), list, loading: false });
      if (onChange && JSON.stringify(list) !== JSON.stringify(prev)) onChange();
    });
  }
  return cache.get(key)?.list ?? null;
}

// For tests.
export function _reset() { cache.clear(); }
