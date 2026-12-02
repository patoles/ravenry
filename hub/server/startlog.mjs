// The hub's own record of its start, in hub.log and beside it (2026-11-07:
// three updates rolled back because the new hub, run by launchd on a real
// board, listened and then answered nothing for about 34 s, and nothing on
// the Mac said where the time went).
//
//   - phase(name): what the hub is doing now. A watchdog checks the main
//     thread every 100 ms; any stretch it was held over 500 ms is logged
//     with the phase it began in ("stall: ... in tick 1: events").
//   - step(name, fn): a start-up step, timed and logged ("start: name N ms").
//   - tickPhases(n): for the first 3 ticks, each phase's ms on one line.
//   - sayPriority(): the scheduling priority macOS gives the hub, once.
//   - watchAnswer(req, res, route): an answer over 1 s, with the phase it came in.
//   - profileStart(): for a service hub (RAVENRY_HUB_SERVICE=1) of a version
//     not profiled before, a CPU profile of its first 90 s (the inspector,
//     no flags), written in 15 s parts as it goes and when the hub exits:
//     <logs>/start-<version>.<from>-<to>s.cpuprofile, and the parts joined
//     into <logs>/start-<version>.cpuprofile at the end. A part written as
//     it goes survives a rollback that ends the hub early.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

export const T0 = Date.now();
// Since the process started (not this module), as the hub's other lines say.
const since = () => Math.round(process.uptime() * 1000);
const ring = []; // [at, phase]
let now = 'start';
export function phase(name) {
  now = name;
  ring.push([Date.now(), name]);
  if (ring.length > 1000) ring.splice(0, 200);
}
function phaseAt(t) {
  let n = 'start';
  for (const [at, name] of ring) { if (at <= t) n = name; else break; }
  return n;
}

// RAVENRY_STALL_MS: the line drawn lower (hub/tools/startup-load-test.mjs: 200).
const STALL_MS = Number(process.env.RAVENRY_STALL_MS) > 0 ? Number(process.env.RAVENRY_STALL_MS) : 500;
export function watchStalls() {
  let last = Date.now();
  let cpu = process.cpuUsage();
  const iv = setInterval(() => {
    const t = Date.now();
    const held = t - last - 100;
    const c = process.cpuUsage(cpu);
    // How much of it the hub itself ran (all its threads): far less means the
    // system did not give it the processor (a busy Mac), not code that held it.
    if (held > STALL_MS) console.log(`stall: the main thread was held ${held} ms in "${phaseAt(last + 100)}", ${since()} ms after start (it ran ${Math.round((c.user + c.system) / 1000)} ms of ${t - last})`);
    last = t;
    cpu = process.cpuUsage();
  }, 100);
  iv.unref();
}

// An answer that took over SLOW_MS (RAVENRY_SLOW_MS, 1 s) from its request
// to its last byte, with the phase the hub was in when it came and how much
// of that time the hub itself ran: "slow: GET /api/live answered 200 in
// 2373 ms, it came in "tick 5: work folders" (the hub ran 40 ms of it)".
// One line per route a minute at most. Not the streams, which stay open.
const SLOW_MS = Number(process.env.RAVENRY_SLOW_MS) > 0 ? Number(process.env.RAVENRY_SLOW_MS) : 1000;
const STREAMS = new Set(['/api/events', '/api/feed', '/api/term']);
const slowSaid = new Map();
export function watchAnswer(req, res, route) {
  if (STREAMS.has(route)) return;
  const t = Date.now();
  const cpu = process.cpuUsage();
  const came = now;
  res.on('finish', () => {
    const ms = Date.now() - t;
    if (ms < SLOW_MS) return;
    const key = `${req.method} ${route}`;
    if (Date.now() - (slowSaid.get(key) || 0) < 60000) return;
    slowSaid.set(key, Date.now());
    if (slowSaid.size > 500) slowSaid.clear();
    const c = process.cpuUsage(cpu);
    console.log(`slow: ${key} answered ${res.statusCode} in ${ms} ms, it came in "${came}" (the hub ran ${Math.round((c.user + c.system) / 1000)} ms of it)`);
  });
}

// The priority macOS runs the hub at, said once at start (2026-11-28: as a
// launchd job of ProcessType Standard it ran under the utility QoS ceiling,
// priority 20, below every app and session at 31, and on a heavily loaded
// Mac its main thread waited for the processor a third of the time; the
// stall lines' "it ran X ms of Y" showed it). Only the hub's own process.
export function sayPriority() {
  if (process.platform !== 'darwin') return;
  // A spawn refused at once (EPERM in a sandbox, EAGAIN with no processes left) throws: only a log line is lost.
  try { askPriority(); } catch (e) { console.log(`start: scheduling priority not read (${e.code || e.message})`); }
}
function askPriority() {
  execFile('/bin/ps', ['-o', 'pri=', '-p', String(process.pid)], { timeout: 5000 }, (err, out) => {
    const n = Number(String(out || '').trim());
    if (err || !Number.isFinite(n) || n <= 0) return;
    console.log(n < 31
      ? `start: scheduling priority ${n}, under the default 31: macOS holds the hub below the person's apps and sessions (a launchd job of ProcessType Standard or Background), and on a busy Mac it waits for the processor`
      : `start: scheduling priority ${n}`);
  });
}

export async function step(name, fn) {
  phase(`start: ${name}`);
  const t = Date.now();
  try { return await fn(); } finally { console.log(`start: ${name} ${Date.now() - t} ms, ${since()} ms after start`); }
}

// One tick's phases: mark(name) at each; done() logs them (first 3 ticks).
export function tickPhases(n) {
  const on = n <= 3;
  let t = Date.now();
  let cur = null;
  const out = [];
  return {
    mark(name) {
      const x = Date.now();
      if (cur && on) out.push(`${cur} ${x - t}`);
      cur = name;
      t = x;
      phase(`tick ${n}: ${name}`);
    },
    done() {
      if (cur && on) out.push(`${cur} ${Date.now() - t}`);
      if (on) console.log(`tick ${n} phases (ms): ${out.join(', ')}`);
      phase('idle');
    },
  };
}

function logsDir() {
  return process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Logs', 'Ravenry') : path.join(os.homedir(), '.local', 'state', 'ravenry');
}

// Parts of one profile joined: one root, each part's nodes under it, ids
// offset, samples and time deltas in order.
function join(parts) {
  const nodes = [{ id: 1, callFrame: { functionName: '(root)', scriptId: '0', url: '', lineNumber: -1, columnNumber: -1 }, hitCount: 0, children: [] }];
  const samples = [];
  const timeDeltas = [];
  let offset = 1;
  let prevEnd = null;
  for (const p of parts) {
    let max = 0;
    for (const n of p.nodes) {
      max = Math.max(max, n.id);
      nodes.push({ ...n, id: n.id + offset, children: (n.children || []).map((c) => c + offset) });
    }
    nodes[0].children.push(p.nodes[0].id + offset);
    for (const x of p.samples) samples.push(x + offset);
    // The first sample of a later part also carries the gap since the last part ended.
    p.timeDeltas.forEach((d, i) => timeDeltas.push(i === 0 && prevEnd != null ? Math.max(0, p.startTime - prevEnd) + d : d));
    prevEnd = p.endTime;
    offset += max;
  }
  return { nodes, startTime: parts[0].startTime, endTime: parts[parts.length - 1].endTime, samples, timeDeltas };
}

export async function profileStart() {
  if (process.env.RAVENRY_HUB_SERVICE !== '1') return;
  const version = String(process.env.RAVENRY_APP_VERSION || 'unknown').replace(/[^0-9A-Za-z.+-]/g, '_');
  const dir = logsDir();
  const whole = path.join(dir, `start-${version}.cpuprofile`);
  if (fs.existsSync(whole)) return; // once per version
  let inspector;
  try { inspector = await import('node:inspector'); } catch { return; }
  const s = new inspector.Session();
  try { s.connect(); } catch { return; }
  const post = (m, p = {}) => new Promise((r) => s.post(m, p, (e, res) => r(e ? null : res)));
  await post('Profiler.enable');
  // Every 2 ms, cut every 5 s: stopping the profiler builds the part on the
  // main thread, and a 15 s part at 1 ms held it 250 to 300 ms at 15 s and
  // 30 s (2026-11-08, the start-up load test).
  await post('Profiler.setSamplingInterval', { interval: 2000 });
  await post('Profiler.start');
  // Where the profile's time 0 is, to find a stall line's moment in it.
  console.log(`start: CPU profile from ${since()} ms after start`);
  fs.mkdirSync(dir, { recursive: true });
  const parts = [];
  let from = 0;
  let done = false;
  // Stops, writes the part, and starts again (unless it is the last).
  // Synchronous: the inspector answers in the same turn, so it also runs
  // in an exit handler.
  const cut = (last, exiting = false) => {
    if (done) return;
    const to = Math.round(since() / 1000);
    const t0 = Date.now();
    s.post('Profiler.stop', (e, res) => {
      if (!e && res && res.profile) {
        parts.push(res.profile);
        const f = path.join(dir, `start-${version}.${from}-${to}s.cpuprofile`);
        // Written as it goes, off the main thread's way (but at exit).
        if (exiting) { try { fs.writeFileSync(f, JSON.stringify(res.profile)); } catch { /* the hub goes on */ } }
        else fs.promises.writeFile(f, JSON.stringify(res.profile)).catch(() => {});
      }
    });
    if (to <= 30) console.log(`start: CPU profile part to ${to} s cut in ${Date.now() - t0} ms`);
    from = to;
    if (last) {
      done = true;
      try { s.disconnect(); } catch { /* gone */ }
      if (exiting) { try { if (parts.length) fs.writeFileSync(whole, JSON.stringify(join(parts))); } catch { /* the hub goes on */ } return; }
      // The whole one: its parts joined, written piece by piece.
      void (async () => {
        try {
          const j = join(parts);
          const fh = await fs.promises.open(whole + '.tmp', 'w');
          try {
            await fh.write(`{"startTime":${j.startTime},"endTime":${j.endTime},"nodes":[`);
            for (let i = 0; i < j.nodes.length; i += 2000) { await fh.write((i ? ',' : '') + j.nodes.slice(i, i + 2000).map((n) => JSON.stringify(n)).join(',')); await new Promise((r) => setTimeout(r, 0)); }
            await fh.write(`],"samples":${JSON.stringify(j.samples)},"timeDeltas":${JSON.stringify(j.timeDeltas)}}`);
          } finally { await fh.close(); }
          await fs.promises.rename(whole + '.tmp', whole);
          console.log(`start: CPU profile of the first ${to} s written to ${whole}`);
        } catch { /* the hub goes on */ }
      })();
    } else s.post('Profiler.start');
  };
  const timers = Array.from({ length: 17 }, (_, i) => (i + 1) * 5).map((sec) => setTimeout(() => cut(false), sec * 1000 - since()));
  const end = setTimeout(() => cut(true), 90000 - since());
  for (const t of [...timers, end]) t.unref();
  process.on('exit', () => cut(true, true));
  console.log(`start: a CPU profile of the first 90 s goes to ${whole}`);
}
