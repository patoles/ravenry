// The Desk's proofs (docs/CHECKER.md, phase 2 steps 1 and 2), on the desk
// fixture's board (desk-fixture.mjs), for --screen desk (SelfTestDeskProofs.swift)
// and the phone's desk-web-check.mjs. Real records through the real path:
// a checker pane in the test's own ravenryd for each piece of work, named
// its checker by the person (POST /api/works/checker from this process,
// outside every pane), runs `ravenry proof` with its evidence:
//
//   weather-widget  "Switching units ... within a minute"   picture, proven (the widget, both units)
//   paper-boat      "The hull tilts with the slope ..."     picture, proven (the boat on the slope)
//                   "The physics tests pass, before and after"  test, failed: 3 -> 1, exit 1, its output
//   notes-app       "A setting changed on the phone ..."    by hand, unproven: the person's call
//                   "The settings tests pass, before and after"  test, proven: 2 -> 0
//
// paper-boat's checker pane then waits to fail its test check again
// (deskProofAgain), each a new failure, for the rounds back to its worker
// (docs/CHECKER.md step 5).
//
// And the refusals: a pane that checks nothing runs `ravenry proof` (refused),
// a pane runs curl at POST /api/works/prove (403: only a person). Nothing gates
// on the records: weather-widget stays ready to accept.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { png } from './deskchat-fixture.mjs';

const sq = (x) => `'${String(x).replace(/'/g, `'\\''`)}'`;
const inRect = (x, y, x0, y0, w, h) => x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;

/** A made-up shot of the weather widget: a dark card, a title bar, five setting rows with their switches. */
export function widgetShot(on = [1, 0, 1, 1, 0]) {
  return png(320, 400, (x, y) => {
    if (!inRect(x, y, 16, 16, 288, 368)) return [22, 22, 24];
    if (inRect(x, y, 36, 40, 90, 16)) return [232, 232, 236];
    for (let i = 0; i < 5; i++) {
      const top = 84 + i * 52;
      if (inRect(x, y, 36, top + 6, 150, 8)) return [78, 78, 84];
      if (inRect(x, y, 220, top, 46, 22)) return on[i] ? [48, 209, 88] : [72, 72, 78];
    }
    return [30, 30, 33];
  });
}

/** A made-up shot of the boat on its slope: a sky, a tilted sea, a hull on it. */
export function slopeShot() {
  return png(400, 260, (x, y) => {
    const sea = 150 - (x - 200) * 0.21;
    if (y < sea) return [92 + Math.round(y / 5), 146, 204];
    const dx = x - 200, dy = y - (sea - 8);
    const u = dx * Math.cos(0.21) - dy * Math.sin(0.21), v = dx * Math.sin(0.21) + dy * Math.cos(0.21);
    if (Math.abs(u) < 44 - Math.max(0, v) * 1.1 && v > -8 && v < 12) return [244, 244, 238];
    return [24, 72, 112];
  });
}

const PROOFS = {
  'weather-widget': [
    ['pass', 1, 'picture', 'The widget shows F and mph after the switch, C and km/h after the switch back', ['--reading', 'Both show the units picked; no other difference', '--shot', 'widget-f.png', '--shot', 'widget-c.png', '--cmd', 'node tools/shoot-widget.mjs --units both', '--exit', '0', '--seconds', '38']],
  ],
  'paper-boat': [
    ['pass', 1, 'picture', '12 degrees on the 12 degree slope of the test scene', ['--reading', 'The hull follows the slope, the bow up the wave', '--shot', 'slope.png']],
    ['fail', 2, 'test', 'test_flat_water_drift still fails after the change', ['--before', '45/3', '--after', '47/1', '--cmd', 'npm test -- physics', '--exit', '1', '--seconds', '9.4', '--out', 'physics.log']],
  ],
  'notes-app': [
    ['unproven', 1, 'hand', 'Needs the phone in hand: the checker drives no phone', ['--ask', 'Flip Dark sync on the phone, then look at the laptop: it changes within a minute']],
    ['pass', 2, 'test', 'The settings tests pass, 2 fixed and none broken', ['--before', '40/2', '--after', '42/0', '--cmd', 'npm test -- settings', '--exit', '0', '--seconds', '6.1']],
  ],
};

const AGAIN_MAX = 6;

/**
 * paper-boat's checker fails its test check again ("test_flat_water_drift
 * still fails after fix k"), the k-th time (1 to 6): a new failure record.
 * Returns what `ravenry proof` printed in its pane.
 */
export async function deskProofAgain({ tmp, k, sleep }) {
  const dir = path.join(tmp, 'proofs');
  const out = path.join(dir, `again-${k}.out`);
  fs.writeFileSync(path.join(dir, `again-${k}`), '1');
  for (let i = 0; i < 200; i++) { try { const t = fs.readFileSync(out, 'utf8'); if (/EXIT \d+/.test(t)) return t.trim(); } catch { /* not yet */ } await sleep(100); }
  return '';
}

/**
 * The checker panes, named and run. `hub`: the demo hub (url, state()); `sock`
 * and `rd`: the test's ravenryd; `env`: its environment. Returns what each
 * pane got back: { works: { project: id }, out: { 'weather-widget:1': text },
 * stray, prove (the curl's code and body) }.
 */
export async function deskProofs({ hub, sock, rd, env, tmp, sleep }) {
  const dir = path.join(tmp, 'proofs');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  try { fs.symlinkSync(rd, path.join(dir, 'bin', 'ravenry')); } catch { /* there */ }
  fs.writeFileSync(path.join(dir, 'widget-f.png'), widgetShot([1, 0, 1, 1, 0]));
  fs.writeFileSync(path.join(dir, 'widget-c.png'), widgetShot([0, 1, 1, 0, 1]));
  fs.writeFileSync(path.join(dir, 'slope.png'), slopeShot());
  fs.writeFileSync(path.join(dir, 'physics.log'), ['> npm test -- physics', '', ...Array.from({ length: 47 }, (_, i) => `  ok ${i + 1} physics case ${i + 1}`), '  not ok 48 test_flat_water_drift', '    expected drift 0.00, got 0.03', '', '47 passed, 1 failed'].join('\n') + '\n');
  // The works, from the board.
  let st = null;
  const want = ['weather-widget', 'paper-boat', 'notes-app'];
  const pick = (s, p) => (s.works || []).find((w) => w.project === p && (p !== 'notes-app' || w.title === 'Sync settings across devices'));
  for (let i = 0; i < 150; i++) { st = await hub.state(); if (want.every((p) => pick(st, p))) break; await sleep(200); }
  const works = Object.fromEntries(want.map((p) => [p, pick(st, p)?.id || null]));
  if (want.some((p) => !works[p])) throw new Error(`proofs fixture: the pieces of work did not all arrive: ${JSON.stringify(works)}`);
  const post = async (p, body) => { const r = await fetch(hub.url + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
  const head = [`export PATH=${sq(path.join(dir, 'bin'))}:/usr/bin:/bin`, `export RAVENRY_HUB_URL=${sq(hub.url)}`, `cd ${sq(dir)}`];
  const go = path.join(dir, 'go');
  const newPane = (name, lines, after = []) => {
    const script = path.join(dir, `${name}.sh`);
    fs.writeFileSync(script, [...head, `while [ ! -f ${sq(go)} ]; do sleep 0.1; done`, ...lines, `echo done > ${sq(path.join(dir, `${name}.done`))}`, ...after, 'exec sleep 100000'].join('\n') + '\n');
    const j = JSON.parse(execFileSync(rd, ['new', ...(sock ? ['--socket', sock] : []), '--cwd', dir, '--name', name, '--json', '--', '/bin/sh', script], { env, encoding: 'utf8' }));
    return j.id || j.pane?.id;
  };
  const named = {};
  for (const p of want) {
    // The commit the work's folder is at, as a checker checks the work's commit (none outside git); the pane
    // itself stays in its own folder, so the board never takes it for a session of the project.
    const folder = ((st.projects || []).find((x) => x.id === p) || {}).folder || null;
    let commit = null;
    try { commit = folder ? execFileSync('git', ['-C', folder, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() : null; } catch { commit = null; }
    const at = commit ? ['--commit', commit] : [];
    const lines = PROOFS[p].map(([v, n, kind, reason, extra], k) => `ravenry proof ${v} --check ${n} --kind ${kind} --reason ${sq(reason)} ${[...extra, ...at].map(sq).join(' ')} > ${sq(path.join(dir, `${p}-${k}.out`))} 2>&1; echo "EXIT $?" >> ${sq(path.join(dir, `${p}-${k}.out`))}`);
    // paper-boat's checker fails its test check again each time it is asked (deskProofAgain): a new failure, which
    // goes back to the worker with the checker on (docs/CHECKER.md step 5).
    const after = p === 'paper-boat' ? [`k=1; while [ $k -le ${AGAIN_MAX} ]; do while [ ! -f ${sq(path.join(dir, 'again-'))}$k ]; do sleep 0.2; done; ravenry proof fail --check 2 --kind test --reason "test_flat_water_drift still fails after fix $k: drift 0.03, 0 expected" --before 45/3 --after 47/1 --cmd 'npm test -- physics' --exit 1 --seconds 9.4 --out ${sq(path.join(dir, 'physics.log'))} > ${sq(path.join(dir, 'again-'))}$k.out 2>&1; echo "EXIT $?" >> ${sq(path.join(dir, 'again-'))}$k.out; k=$((k+1)); done`] : [];
    const pane = newPane(`checker-${p}`, lines, after);
    named[p] = await post('/api/works/checker', { id: works[p], pane });
    if (named[p].status !== 200) throw new Error(`proofs fixture: naming ${pane} the checker of ${p}: ${JSON.stringify(named[p])}`);
  }
  // A pane that checks nothing, and a pane that tries to prove as the person.
  newPane('stray', [`ravenry proof pass --check 1 --kind number --reason x --value 1 > ${sq(path.join(dir, 'stray.out'))} 2>&1; echo "EXIT $?" >> ${sq(path.join(dir, 'stray.out'))}`,
    `c=$(curl -s -o ${sq(path.join(dir, 'prove.json'))} -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H 'X-Ravenry: 1' --data ${sq(JSON.stringify({ id: works['notes-app'], check: '0|x', verdict: 'proven' }))} ${sq(hub.url + '/api/works/prove')}); echo "$c" > ${sq(path.join(dir, 'prove.code'))}`]);
  fs.writeFileSync(go, '1');
  const names = [...want.map((p) => `checker-${p}`), 'stray'];
  for (let i = 0; i < 300 && !names.every((n) => fs.existsSync(path.join(dir, `${n}.done`))); i++) await sleep(100);
  const read = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8').trim(); } catch { return ''; } };
  const out = {};
  for (const p of want) PROOFS[p].forEach((x, k) => { out[`${p}:${x[1]}`] = read(`${p}-${k}.out`); });
  // The board has them all.
  for (let i = 0; i < 100; i++) {
    st = await hub.state();
    const n = (st.works || []).filter((w) => Object.values(works).includes(w.id)).flatMap((w) => w.checks || []).filter((c) => c.proof).length;
    if (n >= 5) break;
    await sleep(150);
  }
  return { works, out, named, stray: read('stray.out'), prove: { code: read('prove.code'), body: read('prove.json') } };
}
