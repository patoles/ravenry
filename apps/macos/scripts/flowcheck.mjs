#!/usr/bin/env node
// The flow check: every behavior the person settled on the Mac Desk, and every bug he
// reported there, as a flow driven on the packaged app the way he uses it,
// asserting what is drawn and how fast (docs/FLOWS.md, one line a flow; 2026-12-03:
// "I can't manually verify each item, you should make sure it works before
// saying a feature is done").
//
// Why it exists: 0.1.125 and 0.1.126 passed about 1500 Mac checks, seencheck's
// 32 among them, and he still found by hand a selected ring stuck on another
// row, typing that lost keys, opened cards that never folded under "Seen,
// still waiting", a fold that took 3 s, Updates opening the old app's page...
// Those checks ran inside the app, read its own state (d.rows, seenRuleLabel)
// rather than what the window drew, pressed views with .press() or moved the
// app by hand (hideDesk, showDesk) where he presses a card and moves on, waited
// up to 5 s for what must take 100 ms, and ran on small boards. docs/FLOWS.md
// says it in full.
//
// So here:
// - the app is the packaged test twin (SIDETEST_APP, or the release beside its
//   twin), copied to a temporary folder and signed again ad hoc so it loads
//   this check's library (flow/FlowDriver.m); build/package is never touched;
// - the library knows none of the app's types: it reads what AppKit draws (the
//   views in sight, their words, fills and rings, the window's pixels) and sends
//   mouse and key events through NSApplication, the app's loop running between;
// - the board is the person's scale (flow-board.mjs: 46 projects, 20 and more
//   sessions, a 140 MB transcript, two sessions writing a step a second, 9
//   calls), and nothing sends the hub a state to help the app draw;
// - each flow asserts the effect as drawn and its time: a press drawn within
//   100 ms, a panel opened within 150 ms, keys drawn within 16 ms (median).
//
//   node scripts/flowcheck.mjs [OUT]                    every flow
//   node scripts/flowcheck.mjs --only id,id [OUT]       those flows (a quick look while working; never the gate)
//   node scripts/flowcheck.mjs --list                   the flows as docs/FLOWS.md lists them
//   SIDETEST_APP=build/package/release-test/Ravenry.app node scripts/flowcheck.mjs
//
// Prints "pass <flow>" or "FAIL <flow>: <why>" a line, writes OUT/flowcheck.json
// and a picture of each failure. Exit 1 when a flow fails.
import { guardSpawns, REAL_HOME } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testApp } from './testapp.mjs';
import { startFlowBoard, liveTranscripts } from './flow-board.mjs';
import { prepareApp, launchApp, connect, sleep, Drawn, mid, CheckError, AppError } from './flow-lib.mjs';
import { FLOWS } from './flows-mac.mjs';
import { track, removeTree, checkLeft } from '../../../tools/launchservices.mjs';
import { guard } from './flow-guard.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAC = path.resolve(HERE, '..');
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const ONLY = opt('--only')?.split(',');
// --shuffle SEED: the flows in an order of that seed (the launch flows first), to prove none leans on another.
const SHUFFLE = opt('--shuffle');
// --real: the timing flows on the person's own content (flow-board.mjs `real`: read-only copies of his longest live
// transcripts and his state files), their numbers printed; a look at what he would feel, beside the gate.
const REALRUN = argv.includes('--real') ? (argv.splice(argv.indexOf('--real'), 1), true) : false;
if (argv.includes('--list')) {
  for (const f of FLOWS) console.log(`- \`${f.id}\`: ${f.what} (${f.src})`);
  process.exit(0);
}
guardSpawns();
// FLOWCHECK_ATTACH=FILE: the flows on an app and board already running (a JSON file: { call, T, RD, sock, env, hub, root }),
// while writing a flow; never the gate.
const ATTACH = process.env.FLOWCHECK_ATTACH ? JSON.parse(fs.readFileSync(process.env.FLOWCHECK_ATTACH, 'utf8')) : null;
const SRC = ATTACH ? 'attached' : testApp(process.env.SIDETEST_APP || path.join(MAC, 'build', 'RavenryMac.app')).app;
// The app's copy runs as an app: it leaves LaunchServices' list when the run ends (tools/launchservices.mjs).
const t0 = Date.now();
const say = (s) => process.stderr.write(`flowcheck ${((Date.now() - t0) / 1000).toFixed(0)}s: ${s}\n`);
// Every way out kills what the run started, removes its folder and releases the check lock (RAVENRY_CHECK_LOCK,
// taken only while the board and the app run); the whole run has 45 minutes, each flow its own limit.
const G = guard({ name: 'flowcheck', say });
const T = ATTACH ? ATTACH.T : G.folder(track(fs.mkdtempSync(path.join(process.env.FLOWCHECK_TMP || os.tmpdir(), 'fc-'))));
const OUT = path.resolve(argv.find((a) => !a.startsWith('--')) || path.join(MAC, '..', '..', '.tmp', 'flowcheck'));
fs.mkdirSync(OUT, { recursive: true });

const A = ATTACH ? null : prepareApp(SRC, T);
if (A) say(`app copied from ${SRC}`);
if (!ATTACH) await G.lock();
const B = ATTACH ? {
  hub: { url: ATTACH.hub, root: ATTACH.root, state: async () => (await fetch(ATTACH.hub + '/api/state')).json() },
  RD: ATTACH.RD, sock: ATTACH.sock, env: ATTACH.env, scale: null, stop() {},
} : await startFlowBoard({ APP: A.app, tmp: T, log: say, real: REALRUN ? { transcripts: liveTranscripts(REAL_HOME), state: path.join(REAL_HOME, '.ravenry') } : null });
const sockPath = path.join(T, 'd.sock');
const results = [];
let child = null, d = null;
// `on`: a board of a flow's own ({ env, sock }: restart-call-on-desk's, after a restart), else the check's.
const launch = async (more = [], on = null) => {
  if (ATTACH) { d = { call: async (r) => (await fetch(ATTACH.call, { method: 'POST', body: JSON.stringify(r) })).json(), close() {} }; child = { exitCode: null, signalCode: null, kill() {} }; return d; }
  child = launchApp({ exe: A.exe, dylib: A.dylib, sockPath, env: on ? on.env : B.appEnv, log: path.join(T, `app-${results.length}.log`), args: ['--socket', on ? on.sock : B.sock, ...more] });
  child.launchedAt = Date.now();
  d = await connect(sockPath);
  // His window: 1440 x 900 (the size the Desk's pictures were drawn at).
  for (let i = 0; i < 150; i++) { const w = await d.call({ op: 'windows' }); if ((w.windows || []).some((x) => x.visible && x.w >= 600)) break; await sleep(200); }
  await d.call({ op: 'size', w: 1440, h: 900 });
  return d;
};
const quit = async () => {
  if (ATTACH) return;
  try { d?.close(); } catch { /* gone */ }
  if (child && child.exitCode == null && child.signalCode == null) { child.kill('SIGTERM'); for (let i = 0; i < 50 && child.exitCode == null && child.signalCode == null; i++) await sleep(100); if (child.exitCode == null && child.signalCode == null) child.kill('SIGKILL'); }
  child = null; d = null;
};
G.onEnd(() => { try { child?.kill('SIGKILL'); } catch { /* gone */ } });

// ------------------------------------------------------------ what a flow is given
const ctx = {
  B, OUT, T, sleep, attached: !!ATTACH,
  call: (r) => d.call(r),
  async tree(all = false) { return new Drawn(await d.call({ op: 'tree', all })); },
  /** The places on the Desk, as drawn: the sidebar, the main column, the panel beside it. */
  async places(t) {
    t = t || await ctx.tree();
    const side = t.byClass(/^(NSScrollView)$/).filter((n) => n.vx < 40 && n.vw < 420 && n.vh > 200).sort((a, b) => b.vh - a.vh)[0];
    const sideW = side ? side.vx + side.vw : 260;
    return { t, side: { x: 0, y: 0, w: sideW, h: t.H }, main: { x: sideW, y: 0, w: t.W - sideW, h: t.H } };
  },
  async press(target, until = null, o = {}) {
    let n = target;
    if (typeof target === 'string' || target instanceof RegExp) {
      const t = o.t || await ctx.tree();
      n = t.one(target, { in: o.in });
      if (!n) throw new Error(`nothing drawn says ${target}${o.in ? ' there' : ''}`);
    }
    const p = o.at || mid(n);
    return d.call({ op: 'click', x: p.x + (o.dx || 0), y: p.y + (o.dy || 0), clicks: o.clicks || 1, mods: o.mods || [], right: !!o.right, until, timeout: o.timeout || 5000 });
  },
  // A Command or Control key nothing took (no view, no menu item run as for the key window) while his window was not
  // the key one, and the app showed nothing: the check never got the key to the app as he does.
  key: async (key, mods = [], until = null, timeout = 5000) => {
    const r = await d.call({ op: 'key', key, mods, until, timeout });
    if (until && !r.ok && r.keyWindow === false && !r.equivalent && mods.some((m) => m === 'cmd' || m === 'ctrl')) throw new CheckError(`${[...mods, key].join('+')} reached no menu item or view, the app's window not the key one`);
    return r;
  },
  type: (text, settleMs = 0) => d.call({ op: 'type', text, settleMs }),
  wait: (until, timeout = 5000) => d.call({ op: 'wait', until, timeout }),
  pump: (ms) => d.call({ op: 'pump', ms }),
  focus: () => d.call({ op: 'focus' }),
  scroll: (x, y, dy, until = null) => d.call({ op: 'scroll', x, y, dy, until }),
  sample: (n) => d.call({ op: 'sample', x: n.vx, y: n.vy, w: n.vw, h: n.vh }),
  async shot(name) { const f = path.join(OUT, `${name}.png`); await d.call({ op: 'shot', path: f }); return f; },
  /** How many views say what `re` matches, as a press's {re, count} counts them. */
  count: async (re, anywhere = true) => (await d.call({ op: 'count', re, anywhere })).n,
  /** Back to the Desk's home as he would get there: Esc until nothing closes, then the Desk row. */
  async home() {
    for (let i = 0; i < 4; i++) await ctx.key('Escape', [], null);
    const t = await ctx.tree();
    const { side } = await ctx.places(t);
    const desk = t.find('Desk', { in: side })[0];
    if (desk) await ctx.press(desk, { text: 'Your calls' }, { timeout: 3000 });
    // Still over the Desk (a project's terminal or a page an earlier flow left open, the Desk row lit under it): its
    // "‹ Desk" link, then the row again. A flow starts on the Desk or not at all.
    for (let i = 0; i < 3; i++) {
      // On the Desk: its column's head drawn (in sight or scrolled away; the wheel brings it back below).
      const onDesk = (x) => x.nodes.some((n) => n.h > 0 && n.c === 'LinkField' && n.t === 'Your calls');
      const tt = await ctx.tree(true);
      if (onDesk(tt)) break;
      const back = tt.nodes.find((n) => n.s && n.vx > 260 && n.vx < 700 && n.vy < 130 && /^(‹ ?)?(Desk|Back to the Desk)$/.test((n.t || n.l || '').replace(/\s+/g, ' ').trim()));
      if (back) await ctx.press(back, { text: 'Your calls' }, { timeout: 3000 });
      else { const d2 = tt.find('Desk', { in: (await ctx.places(tt)).side })[0]; if (d2) await ctx.press(d2, { text: 'Your calls' }, { timeout: 3000 }); }
      if (i === 2 && !onDesk(await ctx.tree(true))) throw new CheckError('could not get back to the Desk to start');
    }
    // The column at its top, as he finds it coming back (the wheel, up).
    for (let i = 0; i < 30; i++) {
      const t2 = await ctx.tree(true);
      const head = t2.nodes.find((n) => n.c === 'LinkField' && n.t === 'Your calls' && n.h > 0);
      if (!head || (head.s && head.y >= 80)) break;
      await ctx.scroll(560, 500, -25);
    }
    await ctx.pump(200);
  },
  launch, quit,
};

// ------------------------------------------------------------ the run
const live = { checks: [] };
async function runFlow(f) {
  const checks = [];
  const times = [];
  const time = (name, v) => { times.push([name, v == null ? null : Math.round(v)]); };
  const ok = (name, cond, detail = '') => { checks.push({ name, ok: !!cond, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }); return !!cond; };
  const t1 = Date.now();
  let error = null, errorKind = null;
  const kids = [], calls = [];
  try {
    await G.limit((async () => {
      if (!f.noHome) await ctx.home();
      await f.run({ ...ctx, ok, time, kids, calls });
    })(), f.limit || 120000, `flow ${f.id}`);
  } catch (e) {
    error = String(e && e.stack || e).split('\n').slice(0, 3).join(' | ');
    // Who failed: the app (it did the wrong thing, or stopped answering the library inside it) or the check (it could
    // not find or reach what it needed, went past its own time, or its code failed).
    errorKind = e instanceof AppError || /did not answer|closed its flow library/.test(String(e && e.message)) ? 'app' : 'check';
  }
  const pass = !error && checks.length > 0 && checks.every((c) => c.ok);
  const failedChecks = checks.filter((c) => !c.ok).map((c) => `${c.name}${c.detail ? ` (${c.detail})` : ''}`).join('; ');
  const why = [failedChecks, error].filter(Boolean).join('; then ') || (checks.length ? '' : 'asserted nothing');
  // A failed assertion is the app's; an error before any is the check's unless it is an AppError.
  const kind = pass ? null : failedChecks ? 'app' : error ? errorKind : 'check';
  // A failure keeps its picture and, for a check failure, the whole tree it searched (to see why it found nothing),
  // both as the flow left them (before its calls are withdrawn), and the hub's open calls then.
  if (!pass && d && !d.broken) {
    try { await G.limit(ctx.shot(`FAIL-${f.id}`), 15000, 'the picture'); } catch { /* the app is gone */ }
    if (kind === 'check') {
      try { fs.writeFileSync(path.join(OUT, `FAIL-${f.id}.tree.json`), JSON.stringify((await G.limit(ctx.tree(true), 15000, 'the tree')).nodes)); } catch { /* none */ }
      try { const st = await B.hub.state(); fs.writeFileSync(path.join(OUT, `FAIL-${f.id}.calls.json`), JSON.stringify({ open: (st.checkpoints || []).filter((x) => x.state === 'open').map((x) => [x.id, x.title]), seen: st.deskSeen || {} })); } catch { /* none */ }
    }
  }
  // What the flow started ends with it: the calls it asked withdrawn (`ravenry checkpoint ID --cancel`), so none is
  // left for another flow to meet, and their asking processes.
  for (const id of calls) { try { execFileSync(B.RD, ['checkpoint', id, '--cancel', '--reason', 'flow over', '--socket', B.sock], { env: B.env, stdio: 'ignore', timeout: 10000 }); } catch { /* answered or gone */ } }
  for (const k of kids) { try { k.kill('SIGKILL'); } catch { /* gone */ } }
  // A flow past its limit or an app that stopped answering: the app is started again for the next one.
  if (error && (/time limit|did not answer|closed its flow library/.test(error)) && !ATTACH) { say(`${f.id}: ${error.split(' | ')[0]}; the app is started again`); await quit(); }
  const r = { id: f.id, src: f.src, what: f.what, ok: pass, kind, why: pass ? '' : why, checks, times, ms: Date.now() - t1 };
  if (times.length) console.log(`time ${f.id}: ${times.map(([k, v]) => `${k} ${v == null ? 'never' : v + ' ms'}`).join(', ')}`);
  results.push(r);
  console.log(pass ? `pass ${f.id}` : `FAIL ${kind} ${f.id}: ${why.replace(/\n/g, ' ').slice(0, 900)}`);
  return r;
}

try {
  await G.limit(launch(), 120000, 'the app\'s launch');
  let order = FLOWS;
  if (SHUFFLE) {
    let seed = Number(SHUFFLE) || 1;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const first = FLOWS.filter((f) => f.noHome), rest = FLOWS.filter((f) => !f.noHome);
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    order = [...first, ...rest];
    say(`order (seed ${SHUFFLE}): ${order.filter((f) => !ONLY || ONLY.includes(f.id)).map((f) => f.id).join(', ')}`);
  }
  for (const f of order) {
    if (ONLY && !ONLY.includes(f.id)) continue;
    if (REALRUN && !f.timing && f.id !== 'launch-opens-desk') continue;
    if (!child || child.exitCode != null || child.signalCode != null || (d && d.broken)) { say('the app is gone: started again'); await quit(); await G.limit(launch(), 120000, 'the app\'s launch'); }
    say(`flow ${f.id}`);
    await runFlow(f);
  }
} finally {
  await quit();
  B.stop();
  await sleep(500);
  for (const f of fs.readdirSync(T).filter((n) => /^app-\d+\.log$/.test(n))) { try { fs.copyFileSync(path.join(T, f), path.join(OUT, f)); } catch { /* none */ } }
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, 'flowcheck.json'), JSON.stringify({ app: SRC, real: REALRUN, scale: B.scale, at: new Date().toISOString(), flows: results }, null, 2) + '\n');
  console.log(`flowcheck: ${results.length} flows, ${failed.length} failed: ${failed.filter((r) => r.kind === 'app').length} by the app, ${failed.filter((r) => r.kind === 'check').length} by the check (${OUT})`);
  let left = [];
  if (!ATTACH) { removeTree(T); left = checkLeft('flowcheck'); if (left.length) console.log(`FAIL check flowcheck-left-no-app-copy: ${left.join(', ')}`); }
  G.end(failed.length || left.length ? 1 : 0);
}
