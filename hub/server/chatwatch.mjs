// The chats open on a client, watched for what their sessions write
// (2026-12-01: "The chat feels a bit sluggish ... it should feel like a real
// chat app"). A chat read (GET /api/desk/chat) is watched for WATCH_MS after
// its last read: its transcript's every write is told at once to every
// stream (/api/events `chat`: { key, size }), never its words; a client with
// that chat open reads what is new through the person-only route (the
// chat's newest exchanges from where it last read, `tail`). fs.watch tells
// a write as it happens; a look at each file's size every POLL_MS catches
// one it missed (a file replaced, a watcher macOS dropped).
import fs from 'node:fs';

/** How long a chat stays watched after its last read. */
export const WATCH_MS = 30 * 60 * 1000;
/** The most chats watched at once (the oldest read let go). */
export const WATCH_MAX = 16;
/** How often each watched file's size is looked at (a write fs.watch missed). */
export const POLL_MS = 1000;
/** Writes this close together are told once. */
const SETTLE_MS = 12;

const watched = new Map(); // key -> { file, until, size, w, timer }
let tell = null;
let poller = null;

/** Where a change is told: fn(key, size). */
export function onChange(fn) { tell = fn; }

function sizeOf(file) { try { return fs.statSync(file).size; } catch { return -1; } }

function fire(key) {
  const x = watched.get(key);
  if (!x) return;
  if (x.timer) return;
  x.timer = setTimeout(() => {
    x.timer = null;
    const s = sizeOf(x.file);
    if (s === x.size) return;
    x.size = s;
    if (tell) { try { tell(key, s); } catch (e) { console.error('chat watch:', e.message); } }
  }, SETTLE_MS);
}

function watchFile(key, x) {
  try { if (x.w) x.w.close(); } catch { /* gone */ }
  x.w = null;
  try {
    x.w = fs.watch(x.file, { persistent: false }, (ev) => {
      fire(key);
      // Replaced (renamed over): watched again on the new file.
      if (ev === 'rename') setTimeout(() => { const y = watched.get(key); if (y === x) watchFile(key, x); }, 50);
    });
    x.w.on('error', () => { try { x.w.close(); } catch { /* gone */ } x.w = null; });
  } catch { x.w = null; }
}

function drop(key) {
  const x = watched.get(key);
  if (!x) return;
  try { if (x.w) x.w.close(); } catch { /* gone */ }
  if (x.timer) clearTimeout(x.timer);
  watched.delete(key);
}

function poll() {
  const now = Date.now();
  for (const [key, x] of [...watched]) {
    if (now > x.until) { drop(key); continue; }
    if (sizeOf(x.file) !== x.size) fire(key);
    if (!x.w) watchFile(key, x);
  }
  if (!watched.size && poller) { clearInterval(poller); poller = null; }
}

/** A chat read: its transcript watched for WATCH_MS more. `size`: the file's size as that read saw it. */
export function watch(key, file, size = null) {
  if (!key || !file) return;
  let x = watched.get(key);
  if (x && x.file !== file) { drop(key); x = null; }
  if (!x) {
    x = { file, until: Date.now() + WATCH_MS, size: size == null ? sizeOf(file) : size, w: null, timer: null };
    watched.set(key, x);
    watchFile(key, x);
    // The chat read longest ago let go (the map keeps them in the order of their last read).
    while (watched.size > WATCH_MAX) drop(watched.keys().next().value);
  } else {
    // Its newest read moves it last (the oldest is let go first).
    watched.delete(key);
    watched.set(key, x);
  }
  x.until = Date.now() + WATCH_MS;
  if (!poller) { poller = setInterval(poll, POLL_MS); poller.unref(); }
}

/** The chats watched now, for tests: [{ key, file, size }]. */
export function list() { return [...watched].map(([key, x]) => ({ key, file: x.file, size: x.size, live: !!x.w })); }

/** For tests. */
export function _reset() { for (const k of [...watched.keys()]) drop(k); if (poller) { clearInterval(poller); poller = null; } tell = null; }
