// One budget of main-thread time for all of the hub's long jobs that give
// the event loop back as they go (a tick's builds, a transcript's reading,
// the pictures' and the repeats' scans, a daemon's backlog...).
//
// Each used to keep its own 15 to 50 ms slice and give back with
// setImmediate: when several ran at once, one turn of the event loop ran a
// slice of each, back to back, and held the main thread for their sum, up
// to 260 ms on the start-up load test (2026-11-08). Now they share it: a
// job asks due() after each piece of work and, when the hub has run for
// SLICE_MS in this turn, waits on pause().
//
// The jobs that wait take their turns first come, first served: a turn
// (after the timers and the I/O, so the HTTP server answers between them)
// gives the whole budget to the job that waited longest, and the next one
// waiting goes on in the same turn only while some of it is left. When
// every paused job woke in the same turn, the first took the budget and
// every other one ran one piece before it was due again: a daemon's
// backlog, a report per piece, took one report per turn behind the
// tick's slices, 2,048 reports in 14 to 18 s on a busy Mac (2026-11-28).
//
// Two kinds of job: the tick, which builds what the person sees, and the
// jobs behind it (a daemon's backlog, the work folders' and the
// transcripts' first reads, the pictures', the repeats' and the running
// tasks' scans), which wait on breatheLow(). When both wait, they take the
// turns in alternation, so the tick has at least every other one however
// many jobs wait behind it: taking turns one by one with every daemon's
// backlog, the first state of a hub beside 15 daemons with full report
// rings would come after all of them, and given only the turns the tick
// leaves, a backlog beside a tick that runs all the time (busy panes)
// took over 25 s.
//
// A person's request that gives the event loop back as it goes (GET
// /api/project/last reads the project's transcripts) goes first: it waits
// on breatheForeground(), and while a piece of it waits no background job
// takes a turn. In a shared turn each of its pieces waited behind a slice
// of the tick and of every other job: the phone's last conversation took
// 0.6 s at the median and 1.9 s at worst while the tick ran on a busy Mac
// (2026-11-28, hub/tools/busy-mac-test.mjs).
const SLICE_MS = 12;
let since = null;

/** True when the hub has run its slice: the job should await pause(). */
export function due() {
  const now = Date.now();
  if (since === null) since = now;
  return now - since >= SLICE_MS;
}

const waiting = []; // the paused tick pieces, first come first
const waitingLow = []; // the paused jobs behind the tick
let lastLow = false;
function nextWaiting() {
  const low = waitingLow.length > 0 && (!waiting.length || !lastLow);
  lastLow = low;
  return low ? waitingLow.shift() : waiting.shift();
}
let turnSet = false;
let fgQueued = 0; // a person's request's pieces waiting to run
let fgSince = null;

function turnSoon() {
  if (turnSet) return;
  turnSet = true;
  setTimeout(turn, 0);
}
function turn() {
  turnSet = false;
  since = null;
  if (fgQueued) { turnSoon(); return; }
  const w = nextWaiting();
  if (w) w();
  if (waiting.length || waitingLow.length) setImmediate(more);
}
// After the job that took the turn ran its piece and the I/O went through:
// the next one, while the turn's budget lasts.
function more() {
  if (!waiting.length && !waitingLow.length) return;
  if (fgQueued || due()) { turnSoon(); return; }
  nextWaiting()();
  setImmediate(more);
}

/** Lets timers (the stall watch, the HTTP server's) and I/O through, then goes on at its turn. */
export function pause(low = false) {
  return new Promise((r) => { (low ? waitingLow : waiting).push(r); turnSoon(); });
}

/** due() then pause(), as one call. */
export async function breathe() { if (due()) await pause(); }

/** For a job behind the tick: due() then its turn, every other one while tick pieces wait. */
export async function breatheLow() { if (due()) await pause(true); }

/**
 * For a person's request: after SLICE_MS of its own work, lets I/O (the
 * HTTP server) through and goes on before any background job. Null when
 * no pause is due, else a promise.
 */
export function breatheForeground() {
  const now = Date.now();
  if (fgSince === null) fgSince = now;
  if (now - fgSince < SLICE_MS) return null;
  fgQueued++;
  return new Promise((r) => setImmediate(() => {
    fgQueued--;
    fgSince = fgQueued ? Date.now() : null;
    r();
  }));
}
