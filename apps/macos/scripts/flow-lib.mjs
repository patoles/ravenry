// The flow check's plumbing (flowcheck.mjs): the app copied and signed again so
// it takes the check's library (scripts/flow/FlowDriver.m), the library built,
// the app started on the flow board, and the client that talks to the library.
// Nothing here calls into the app: the library reads what is drawn and sends
// mouse and key events, as the person does.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The test twin copied to `dir` and signed again ad hoc with its own entitlements and without the hardened
 * runtime, so macOS lets it load the check's library (the twin in build/package is never touched); and the library
 * built beside it. Returns { app, exe, dylib }.
 */
export function prepareApp(src, dir) {
  const app = path.join(dir, 'Ravenry.app');
  execFileSync('/usr/bin/ditto', [src, app]);
  const exe = ['Ravenry', 'RavenryMac'].map((n) => path.join(app, 'Contents', 'MacOS', n)).find((f) => fs.existsSync(f));
  if (!exe) throw new Error(`no app executable in ${app}`);
  const ents = path.join(dir, 'entitlements.plist');
  try {
    const x = execFileSync('/usr/bin/codesign', ['-d', '--entitlements', ':-', app], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    fs.writeFileSync(ents, x.trim() ? x : '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict/></plist>');
  } catch { fs.writeFileSync(ents, '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict/></plist>'); }
  // The bundle only (its executable and seal): what is inside keeps its own signature.
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', '--entitlements', ents, app], { stdio: ['ignore', 'ignore', 'pipe'] });
  const dylib = path.join(dir, 'FlowDriver.dylib');
  execFileSync('/usr/bin/clang', ['-dynamiclib', '-fobjc-arc', '-O2', '-Wno-deprecated-declarations', '-framework', 'AppKit', '-framework', 'QuartzCore', '-o', dylib, path.join(HERE, 'flow', 'FlowDriver.m')], { stdio: ['ignore', 'ignore', 'pipe'] });
  return { app, exe, dylib };
}

/** The app started off every screen on the board's daemon and hub, with the library in it. */
export function launchApp({ exe, dylib, sockPath, env, log, args = [] }) {
  fs.rmSync(sockPath, { force: true });
  const child = spawn(exe, ['--offscreen', ...args], {
    env: { ...env, DYLD_INSERT_LIBRARIES: dylib, FLOW_DRIVER_SOCK: sockPath },
    stdio: ['ignore', 'ignore', fs.openSync(log, 'w')],
  });
  return child;
}

/** The client: one request at a time, each answered on its own line. */
export async function connect(sockPath, timeoutMs = 60000) {
  const t0 = Date.now();
  let s = null;
  while (!s) {
    if (fs.existsSync(sockPath)) {
      s = await new Promise((res) => { const c = net.createConnection(sockPath); c.once('connect', () => res(c)); c.once('error', () => res(null)); });
    }
    if (!s) { if (Date.now() - t0 > timeoutMs) throw new Error('the app\'s flow library never listened (did the app load it?)'); await sleep(200); }
  }
  let buf = '';
  const waiting = [];
  // Read as UTF-8 across reads: a character split between two reads stays whole (a long answer's curly quote read
  // back as two broken characters when its bytes fell either side of a read, 2026-12-06, flow ask-long-answer).
  s.setEncoding('utf8');
  s.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      const w = waiting.shift();
      if (w) w(JSON.parse(line));
    }
  });
  let chain = Promise.resolve();
  let broken = null;
  // Each request has a time limit (its own wait, plus what typing takes, plus 20 s): past it the app is taken for
  // stuck, and every later request fails at once (the run starts the app again).
  const call = (req) => {
    if (broken) return Promise.reject(new Error(broken));
    const limit = (req.timeout || 5000) + (req.ms || 0) + (req.text ? req.text.length * 1100 : 0) + 20000;
    const p = chain.then(() => new Promise((res, rej) => {
      const t = setTimeout(() => { broken = `the app did not answer ${req.op} within ${Math.round(limit / 1000)} s`; rej(new Error(broken)); }, limit);
      waiting.push((v) => { clearTimeout(t); res(v); });
      s.write(JSON.stringify(req) + '\n');
    }));
    chain = p.catch(() => {});
    return p;
  };
  s.on('close', () => { broken = broken || 'the app closed its flow library'; for (const w of waiting.splice(0)) w({ ok: false, error: broken }); });
  return { call, close: () => s.destroy(), get broken() { return broken; } };
}

// ------------------------------------------------------------ what is drawn

/** The window's views in sight, as a tree with helpers. */
export class Drawn {
  constructor(r) {
    this.raw = r;
    this.nodes = r.nodes || [];
    this.W = r.w; this.H = r.h;
    for (const n of this.nodes) n.kids = [];
    for (const n of this.nodes) if (n.p >= 0 && this.nodes[n.p]) this.nodes[n.p].kids.push(n);
  }
  /** Nodes in sight whose words (or label) match: a string is exact, a RegExp tests. */
  find(m, { in: box = null, label = true, all = false } = {}) {
    const test = (s) => s != null && (m instanceof RegExp ? m.test(s) : s === m);
    return this.nodes.filter((n) => (all || n.s) && (test(n.t) || (label && test(n.l)) || (label && test(n.tip) && n.c !== 'NSTextView')) && (!box || inBox(n, box)));
  }
  one(m, o) { return this.find(m, o)[0] || null; }
  texts(box = null) { return this.nodes.filter((n) => n.s && n.t && (!box || inBox(n, box))).map((n) => n.t); }
  ancestors(n) { const out = []; for (let p = this.nodes[n.p]; p; p = this.nodes[p.p]) out.push(p); return out; }
  descendants(n) { const out = []; const go = (x) => { for (const k of x.kids) { out.push(k); go(k); } }; go(n); return out; }
  /** The nearest ancestor (or itself) with a fill: the row or card it sits in. */
  filled(n) { if (n.bg) return n; return this.ancestors(n).find((a) => a.bg) || null; }
  ringed(n) { if (n.ring) return n; return this.ancestors(n).find((a) => a.ring) || null; }
  byClass(c, box = null) { return this.nodes.filter((n) => n.s && (c instanceof RegExp ? c.test(n.c) : n.c === c) && (!box || inBox(n, box))); }
}
export const inBox = (n, b) => n.vx + n.vw / 2 >= b.x && n.vx + n.vw / 2 <= b.x + b.w && n.vy + n.vh / 2 >= b.y && n.vy + n.vh / 2 <= b.y + b.h;
export const mid = (n) => ({ x: n.vx + n.vw / 2, y: n.vy + n.vh / 2 });

// ------------------------------------------------------------ why a flow failed
/**
 * The check could not do its step: a target it needs is not there to press, a setup it makes did not come, its own
 * code failed. Reported "FAIL check": the flow proved nothing about the app, and the check is what to fix.
 */
export class CheckError extends Error {}
/**
 * The app did the wrong thing on the way to what the flow asserts (a press drawn but answered by the wrong view, a
 * box clicked that kept no keyboard, the app stopped answering). Reported "FAIL app", as a failed assertion is.
 */
export class AppError extends Error {}
/** A step the check needs: its value, or a CheckError saying what was missing. */
export function need(x, what) { if (!x) throw new CheckError(what); return x; }
