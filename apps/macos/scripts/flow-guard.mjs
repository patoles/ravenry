// What keeps a flow run from ever holding the machine (flowcheck.mjs and
// apps/phone/tools/flow-web-check.mjs): the check lock taken only while the app
// and its board run, a time limit on the whole run and on each flow, and one
// cleanup on every way out (the end, a limit, a crash, Ctrl+C, SIGTERM,
// SIGHUP): every process the run started (its whole tree, and anything whose
// command line names its temporary folder) killed, its temporary folders
// removed (out of LaunchServices' list first), the lock released.
//
//   const g = guard({ name, lockPath, limitMs, say });
//   g.folder(dir)          removed at the end
//   g.lock()               waits for the lock (RAVENRY_CHECK_LOCK, when set), released at the end
//   g.onEnd(fn)            run at the end (synchronous)
//   await g.limit(p, ms, what)   p, or a rejection after ms
//   g.end(code)            the cleanup now, then exit
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { removeTree } from '../../../tools/launchservices.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Every process under `root` (its children, theirs...), from ps. */
export function descendants(root) {
  let rows = [];
  try { rows = execFileSync('/bin/ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8' }).split('\n').map((l) => l.trim().split(/\s+/).map(Number)).filter((r) => r.length === 2 && r[0]); } catch { return []; }
  const kids = new Map();
  for (const [p, pp] of rows) { if (!kids.has(pp)) kids.set(pp, []); kids.get(pp).push(p); }
  const out = [];
  const go = (p) => { for (const k of kids.get(p) || []) { out.push(k); go(k); } };
  go(root);
  return out;
}

/** Every process whose command line names `dir`. */
export function namingFolder(dir) {
  try {
    return execFileSync('/bin/ps', ['-A', '-o', 'pid=,command='], { encoding: 'utf8' }).split('\n')
      .map((l) => l.trim().match(/^(\d+) (.*)$/)).filter((m) => m && m[2].includes(dir)).map((m) => Number(m[1])).filter((p) => p !== process.pid);
  } catch { return []; }
}

export function guard({ name, lockPath = process.env.RAVENRY_CHECK_LOCK || null, limitMs = 45 * 60000, say = () => {} }) {
  const folders = [], ends = [];
  let locked = false, done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    for (const fn of ends.splice(0)) { try { fn(); } catch { /* go on */ } }
    // The whole tree this run started, then anything left naming its folders.
    for (const sig of ['SIGTERM', 'SIGKILL']) {
      const pids = [...descendants(process.pid), ...folders.flatMap(namingFolder)];
      for (const p of new Set(pids)) { try { process.kill(p, sig); } catch { /* gone */ } }
      if (sig === 'SIGTERM' && pids.length) { const t = Date.now() + 1500; while (Date.now() < t && [...descendants(process.pid)].length) { /* a moment for them to go */ } }
    }
    for (const f of folders) { try { removeTree(f); } catch { try { fs.rmSync(f, { recursive: true, force: true }); } catch { /* left */ } } }
    if (locked) { try { fs.rmdirSync(lockPath); } catch { /* gone */ } locked = false; }
  };
  const fatal = (why) => { process.stdout.write(`FAIL check ${name}: ${why}\n`); cleanup(); process.exit(1); };
  process.on('exit', cleanup);
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => fatal(`stopped by ${s}`));
  process.on('uncaughtException', (e) => fatal(`crashed: ${String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')}`));
  process.on('unhandledRejection', (e) => fatal(`crashed: ${String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')}`));
  const whole = setTimeout(() => fatal(`the run went past its time limit (${Math.round(limitMs / 60000)} min)`), limitMs);
  whole.unref();
  return {
    folder(dir) { folders.push(dir); return dir; },
    onEnd(fn) { ends.push(fn); },
    async lock() {
      if (!lockPath) return;
      let said = false;
      for (;;) {
        try { fs.mkdirSync(lockPath); locked = true; return; } catch { /* held */ }
        if (!said) { say(`waiting for the check lock ${lockPath}`); said = true; }
        await sleep(3000);
      }
    },
    async limit(p, ms, what) {
      let t;
      const timeout = new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`${what} went past its time limit (${Math.round(ms / 1000)} s)`)), ms); });
      try { return await Promise.race([p, timeout]); } finally { clearTimeout(t); }
    },
    end(code) { cleanup(); process.exit(code); },
  };
}
