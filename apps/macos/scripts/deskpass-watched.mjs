#!/usr/bin/env node
// deskpass.mjs, watched: an installed Ravenry must see nothing of it. Start the pass with this one:
//   node apps/macos/scripts/deskpass-watched.mjs [out folder]
// The pass is a test, and tools/test-env.mjs lets no test reach the person's own board, rightly. So this is no test and
// loads none of it: it only reads /api/state on port 4600 (GET) before, every five seconds while the pass runs and ten
// seconds after it, and stops the pass and fails the moment a project or a conversation of its folders is there.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const URL_ = process.env.DESKPASS_WATCH_URL || 'http://127.0.0.1:4600/api/state';
// deskpass.mjs makes its folders with these names.
const ours = (f) => /\/(rvpass|deskpass)-[A-Za-z0-9]{6}(\/|$)/.test(String(f || ''));
const look = async () => {
  let st;
  try { const r = await fetch(URL_, { signal: AbortSignal.timeout(20000) }); if (!r.ok) return { no: `it answers ${r.status}` }; st = await r.json(); } catch (e) { return { no: String((e.cause && e.cause.code) || e.message) }; }
  if (!Array.isArray(st.projects)) return { no: 'its answer has no projects' };
  return { n: st.projects.length, seen: st.projects.filter((p) => ours(p.folder) || ours(p.path) || (p.sessions || []).some((s) => ours(s.cwd) || ours(s.folder))).map((p) => p.folder || p.path || p.name) };
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = false, read = 0, missed = 0, child = null;
const say = (when, l) => {
  if (l.no) { missed++; console.log(`SKIP  watched_${when}: no reading of the installed Ravenry (${l.no})`); return; }
  read++;
  if (l.seen.length) bad = true;
  console.log(`${l.seen.length ? 'FAIL' : 'PASS'}  watched_${when}: the installed Ravenry sees ${l.seen.length ? l.seen.join(', ') : 'nothing of this run'} (${l.n} projects)`);
};
say('before', await look());
if (bad) process.exit(1);
child = spawn(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'deskpass.mjs'), ...process.argv.slice(2)], { stdio: 'inherit' });
let code = null;
const ended = new Promise((r) => child.on('exit', (c, s) => { code = c ?? s ?? 1; r(); }));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill('SIGTERM'));
while (code === null) {
  await Promise.race([ended, wait(5000)]);
  if (code !== null) break;
  const l = await look();
  if (l.no) missed++; else read++;
  if (l.seen && l.seen.length) { say('during', l); child.kill('SIGTERM'); await ended; break; }
}
if (!bad) await wait(10000);
say('after', await look());
console.log(`watched: ${read} readings, ${missed} without an answer; the pass ended with ${code}`);
process.exit(bad || code !== 0 ? 1 : 0);
