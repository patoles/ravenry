// A line Ravenry types into a session's prompt counts as sent only once the
// prompt lets it go (server/index.mjs typeInto).
//
// 2026-12-02: a long message sent from the Mac chat was pasted into a Claude
// Code session's prompt and its Enter pressed 120 ms later (the daemon's
// input log: the paste at 15:57:49.532, Enter at .654), but the session
// never took it: no prompt, no queued message in its transcript. The hub
// had said "typed" all the same, so the chat showed it as sent; the words
// sat in the prompt, and every later send was refused as half-typed text.
// An Enter can be lost like that (a busy session's input loop, a paste
// still being read); the terminal's own way, typing then Enter, is only
// done when the prompt is empty again (taken now, or queued while the
// session works: Claude Code empties its prompt either way).
//
// So after the Enter, the prompt is read again until it no longer holds the
// line; while it still does, Enter is pressed once more; after a few
// seconds it is not sent, and the caller takes its own words back out of
// the prompt and says so. And the words Ravenry itself left in a prompt are
// told apart from the person's own half-typed reply: only the person's
// stops a send.

// Text compared without its whitespace: the prompt wraps at the terminal's
// width.
const bare = (s) => String(s || '').replace(/[\s ]+/g, '');
// What Claude Code shows in its prompt for what was pasted: a long or
// multi-line paste as "[Pasted text #1 +7 lines]", a picture's path as
// "[Image #3]".
const PLACEHOLDER = /^\[(Pasted text|Image) #\d+/;

/** Whether the prompt's `draft` is (the start of) the line `msg` Ravenry typed. */
export function holdsLine(draft, msg) {
  const d = bare(draft);
  if (!d) return false;
  if (PLACEHOLDER.test(String(draft).trim())) return true;
  const m = bare(msg);
  if (!m) return false;
  const n = Math.min(60, d.length, m.length);
  if (n < Math.min(8, m.length)) return false;
  return m.slice(0, n) === d.slice(0, n);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * After the line's Enter: read the prompt until it no longer holds `msg`.
 * `read()` gives the parsed screen (or null when it cannot be read), `enter()`
 * presses Enter again. Enter is pressed again at `againMs` and at twice that;
 * after `totalMs` the line was not taken.
 * { taken: true, enters } | { taken: false, enters, draft }
 */
export async function confirmTaken({ read, enter, msg, againMs = 1200, totalMs = 5000, stepMs = 150, wait = sleep, now = Date.now }) {
  const start = now();
  let enters = 0;
  let draft = '';
  for (;;) {
    await wait(stepMs);
    const s = await read().catch(() => null);
    // An unreadable screen is not a held line: the next read decides.
    if (s && s.readable !== false) {
      draft = s.draft || '';
      if (!holdsLine(draft, msg)) return { taken: true, enters };
    }
    const t = now() - start;
    if (t >= totalMs) return { taken: false, enters, draft };
    if ((enters === 0 && t >= againMs) || (enters === 1 && t >= againMs * 2)) {
      enters++;
      const k = await enter().catch(() => ({ ok: false }));
      if (k && k.ok === false) return { taken: false, enters, draft };
    }
  }
}

// ------------------------------------------------------------ Ravenry's own words left in a prompt

// The words Ravenry typed that a prompt kept, by session tab (this hub's
// run): the next send takes them out before it types, never refusing.
const left = new Map();
export function remember(tabId, msg) { left.set(String(tabId), { msg: String(msg), at: Date.now() }); }
export function forget(tabId) { left.delete(String(tabId)); }
/** The line Ravenry left in this tab's prompt that `draft` shows, or null. */
export function leftIn(tabId, draft) {
  const r = left.get(String(tabId));
  return r && holdsLine(draft, r.msg) ? r.msg : null;
}

/**
 * The same from a Ravenry pane's input log (the daemon's pane.inputs, newest
 * last), so it holds across a restart of the hub: the prompt's `draft` is
 * Ravenry's own when the last thing written into the pane was this hub's
 * paste of that line, with nothing after it but this hub's own Enters (no
 * key the person pressed in the pane since). `hub` is the hub's connection
 * name. The line, or null.
 */
export function leftInLog(inputs, draft, hub = 'ravenry-hub') {
  const list = Array.isArray(inputs) ? inputs : [];
  const mine = (x) => x && x.source && x.source.client === hub && x.source.kind !== 'agent';
  for (let i = list.length - 1; i >= 0; i--) {
    const x = list[i];
    if (!mine(x)) return null;
    const t = String(x.text || '');
    if (t === '<Enter>') continue;
    // The paste itself (a typed "!" before a command is its own entry: never ours to clear here).
    return holdsLine(draft, t) && !/^<[A-Za-z+]+>$/.test(t) ? t : null;
  }
  return null;
}

// ------------------------------------------------------------ where the person's text in a prompt came from

/**
 * The newest entry of a pane's input log (pane.inputs, oldest first) that
 * was not this hub's: who put the text the prompt holds, and when, so a
 * refusal over it can say so ("typed in its terminal at 14:09, ..."). A
 * key or paste from the Ravenry app's own terminal view counts (a person's,
 * client `ravenry-desktop`). { at, words } with its first words (a paste's
 * own, the key names taken out), or null.
 *
 * 2026-12-04: a send to a session was refused over `"[Pasted text #1 +25
 * lines]"`, and the person could not tell what it was or where it came from: it
 * was his own paste for Talk, three minutes before, which had gone to that
 * session's terminal under the Desk (TerminalView.covered on the Mac).
 */
export function typedOrigin(inputs, hub = 'ravenry-hub') {
  const list = Array.isArray(inputs) ? inputs : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const x = list[i];
    if (!x || !x.source || x.source.client === hub) continue;
    const raw = String(x.text || '');
    const pasted = /<Paste>([\s\S]*?)(<\/Paste>|$)/.exec(raw);
    // Its first line, without the quotes around it (`""`, Left, a paste: the quotes are his, the words the paste's).
    const words = (pasted ? pasted[1] : raw.replace(/<[A-Za-z+]+>/g, ''))
      .split('\n').map((l) => l.replace(/^["'“”‘’\s]+|["'“”‘’\s]+$/g, '')).find(Boolean) || '';
    if (!words) continue;
    return { at: x.until || x.at || null, words: words.length > 48 ? words.slice(0, 47).trimEnd() + '…' : words, client: x.source.client || '' };
  }
  return null;
}
