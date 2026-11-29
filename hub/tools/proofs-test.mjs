#!/usr/bin/env node
// Proof records (server/proofs.mjs, docs/CHECKER.md phase 2 steps 1 and 2).
//
// On crafted records and a crafted plan under .tmp/ (no board):
// - the rules a record follows: never ran is failed (no test after, a
//   passed log with a non-zero exit, a picture proof with no picture, a
//   proven by hand from a checker), skipped is unproven, a failed flow step
//   fails a proven flow; the output kept and capped, a picture kept only
//   when it is one;
// - the latest record per check; the person's Proven by me and Not right on
//   top of it, its history kept, a new by-hand record when there was none;
//   Not right needs a note or a photo;
// - the tile's state: proven, failed, unproven, hand (waits on the person),
//   stale (proven on an older commit);
// - a checker pane bound to a piece of work, never one of its own panes;
// - a piece of work (works.mjs finish) carries each check's latest proof
//   beside the worker's lines, the by-hand asks, the latest checker record;
//   and nothing gates on them: ready stays ready, a moving one moving.
//
// With RAVENRYD_BIN, against a real board and daemon: `ravenry proof` from
// the pane the person named its checker lands as a record on the board's
// state; from a pane checking nothing, from the worker's own pane and from
// outside every pane it is refused; naming the worker's pane its checker is
// refused; Proven by me and Not right from outside a pane (the person)
// change the record and the state, from inside a pane they get 403 and
// change nothing; the proofs and their pictures are the person's to read.
import { withStubMachine } from './test-guard.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'proofs-test-'));
process.env.RAVENRY_HOME = path.join(T, 'unit-home');
fs.mkdirSync(process.env.RAVENRY_HOME, { recursive: true });

const proofs = await import('../server/proofs.mjs');
const works = await import('../server/works.mjs');
const gates = await import('../server/gates.mjs');
const brief = await import('../server/brief.mjs');

let fails = 0;
let passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (ok) passes++; else fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const b64 = (b) => Buffer.from(b).toString('base64');
const W = 'w0123456789abcde';

// ------------------------------------------------------------ the rules
const sh = (b) => proofs.shape({ kind: 'test', verdict: 'proven', reason: 'x', ...b }, { work: W, check: '0|c' });
check('a test proof with no test after the change is failed, said why', (() => { const r = sh({ tests: { before: { passed: 45, failed: 3 }, after: { passed: 0, failed: 0 } } }); return r.verdict === 'failed' && /no test ran after the change/.test(r.reason) && r.never; })());
check('a test proof with failures after is failed', sh({ tests: { after: { passed: 47, failed: 1 } } }).verdict === 'failed');
check('a test proof 3 -> 0 with 48 run is proven', (() => { const r = sh({ tests: { before: { passed: 45, failed: 3 }, after: { passed: 48, failed: 0 } }, exit: 0 }); return r.verdict === 'proven' && r.tests.before.failed === 3 && r.tests.after.failed === 0; })());
check('a log that says passed with exit 1 is failed', (() => { const r = sh({ kind: 'number', number: { value: 2 }, exit: 1 }); return r.verdict === 'failed' && /exit 1/.test(r.reason); })());
check('skipped is unproven, never proven', sh({ verdict: 'skipped', kind: 'flow' }).verdict === 'unproven');
check('a flow with a failed step cannot be proven', sh({ kind: 'flow', flow: { steps: [{ text: 'Open', ok: true }, { text: 'Tap', ok: false, saw: 'no row' }] } }).verdict === 'failed');
check('a checker cannot prove a by-hand check itself', sh({ kind: 'hand' }).verdict === 'failed');
check('no kind, no verdict or no reason is refused', [{ kind: 'x' }, { verdict: 'maybe' }, { reason: '' }].every((b) => { try { sh(b); return false; } catch (e) { return e.status === 400; } }));

// ------------------------------------------------------------ records, the person's word
const r1 = proofs.add(W, { kind: 'picture', verdict: 'proven', reason: 'Both show F', pictures: [{ name: 'a.png', data: b64(PNG) }], output: 'x'.repeat(proofs.OUT_MAX + 10), commit: 'aaaaaaa1111' }, { check: '0|Shows the units', by: { pane: 'pchecker1' } });
check('a picture proof keeps its picture and its output, cut at 2 MB', r1.pictures.length === 1 && fs.existsSync(proofs.fileOf(W, r1.pictures[0])) && r1.run.cut && fs.statSync(proofs.fileOf(W, r1.run.output)).size < proofs.OUT_MAX + 200 && r1.run.outputBytes === proofs.OUT_MAX + 10);
check('the records are mode 0600', (fs.statSync(path.join(proofs.DIR, W, 'proofs.json')).mode & 0o777) === 0o600);
let bad = null;
try { proofs.add(W, { kind: 'picture', verdict: 'proven', reason: 'x', pictures: [{ data: b64('not a picture') }] }, { check: '0|Shows the units', by: {} }); } catch (e) { bad = e; }
check('a file that is not a picture is refused', bad && bad.status === 400);
const noPic = proofs.add(W, { kind: 'picture', verdict: 'proven', reason: 'looks right' }, { check: '1|Other', by: {} });
check('a picture proof with no picture is failed', noPic.verdict === 'failed' && noPic.never);
check('the latest record per check', proofs.latestFor(W, '0|Shows the units').id === r1.id && proofs.latestFor(W, '9|none') === null);
check('a proven record viewed at its own commit is proven, at a later one stale', proofs.viewOf(r1, { head: 'aaaaaaa1111ffff' }).state === 'proven' && proofs.viewOf(r1, { head: 'bbbbbbb' }).state === 'stale');
const ask = proofs.add(W, { kind: 'hand', verdict: 'unproven', reason: 'needs the phone in hand', ask: 'Flip Dark sync on the phone' }, { check: '2|Feels instant', by: {} });
check('a by-hand record the checker could not prove waits on the person', proofs.viewOf(ask).state === 'hand' && proofs.viewOf(ask).ask === 'Flip Dark sync on the phone');
let noNote = null;
try { proofs.prove(W, '0|Shows the units', { verdict: 'failed', note: ' ' }); } catch (e) { noNote = e; }
check('Not right needs a note or a photo', noNote && noNote.status === 400);
const p1 = proofs.prove(W, '2|Feels instant', { verdict: 'proven', note: 'instant on my phone', by: 'phone' });
check('Proven by me sits on the by-hand record, history kept', p1.id === ask.id && p1.person.verdict === 'proven' && p1.verdict === 'unproven' && p1.history.length === 1 && proofs.viewOf(p1).state === 'proven' && proofs.viewOf(p1).by === 'person');
const p2 = proofs.prove(W, '0|Shows the units', { verdict: 'failed', note: 'The hull clips the wave', by: 'board' });
check('Not right on a proven picture keeps the checker\'s verdict and says failed', p2.id === r1.id && p2.verdict === 'proven' && proofs.viewOf(p2).state === 'failed' && proofs.viewOf(p2).checker.verdict === 'proven' && proofs.viewOf(p2).person.note === 'The hull clips the wave');
const p3 = proofs.prove(W, '0|Shows the units', { verdict: 'proven', note: '', by: 'board' });
check('and Proven by me after it: both words in its history', p3.history.length === 2 && p3.history[1].verdict === 'failed' && proofs.viewOf(p3).state === 'proven');
const photo = path.join(T, 'photo.jpg');
fs.writeFileSync(photo, Buffer.from('ffd8ffe000104a464946', 'hex'));
const p4 = proofs.prove(W, '3|Nothing yet', { verdict: 'failed', note: '', photo, by: 'phone' });
check('Not right with only a photo, on a check with no record: a by-hand record of the person', p4.kind === 'hand' && p4.by.role === 'person' && /\.jpg$/.test(p4.person.photo) && fs.existsSync(proofs.fileOf(W, p4.person.photo)) && proofs.viewOf(p4).person.photo === true);
check('a record found by its id', proofs.byId(p4.id)?.work === W && proofs.byId('pfnone12345') === null);
let workerBind = null;
try { proofs.bind(W, 'pworker1', { worker: ['pworker1'] }); } catch (e) { workerBind = e; }
check('a pane of the work\'s own sessions cannot be its checker', workerBind && workerBind.status === 409 && proofs.checkerOf('pworker1') === null);
proofs.bind(W, 'pchecker1', { worker: ['pworker1'] });
check('a pane named its checker checks it', proofs.checkerOf('pchecker1') === W && proofs.checkersFor(W).includes('pchecker1'));
proofs.bind(W, null);
check('and no longer once unbound', proofs.checkerOf('pchecker1') === null);
check('a file name that leaves the folder is never served', proofs.fileOf(W, '../checkers.json') === null && proofs.fileOf(W, '/etc/passwd') === null);

// ------------------------------------------------------------ on a piece of work, nothing gated
const dir = path.join(T, 'proj');
fs.mkdirSync(dir, { recursive: true });
const bf = path.join(dir, 'BRIEF.md');
fs.writeFileSync(bf, ['# Proj', '', '## Plan',
  '### Show the units', 'Runs on its own. Started: 2026-11-29 09:00. Not in the plan: stop and ask.', 'Goal: "The widget shows the units"', '',
  '- [x] Done when: The widget shows the units picked in the app', '  - Proof: shots/units.png looked at (09:30)',
  '- [x] Done when: The widget tests pass, before and after', '  - Proof: 48 passed (09:40)', '- [ ] Do: Tell the testers once you accept it', ''].join('\n'));
const b = brief.parseBrief(fs.readFileSync(bf, 'utf8'));
const plan = b.plan.find((o) => o.plan);
gates.recordStart(bf, plan);
const proj = { id: 'proj', name: 'Proj', folder: dir, brief: { file: bf, plan: b.plan }, sessions: [] };
const id = works.idOf(bf, plan);
const before = works.finish(works.build([proj]), []).find((w) => w.id === id);
check('a ready piece of work with no records: each check with proof null, no asks', before.state === 'ready' && before.checks.every((c) => c.proof === null) && before.asks.length === 0 && before.lastProof === null);
const keyA = before.checks[0].key, keyB = before.checks[1].key;
proofs.add(id, { kind: 'test', verdict: 'fail', reason: 'still 1 failing', tests: { before: { passed: 45, failed: 3 }, after: { passed: 47, failed: 1 } }, commit: 'cccccccdddd' }, { check: keyB, by: { pane: 'pc' } });
proofs.add(id, { kind: 'hand', verdict: 'unproven', reason: 'needs a phone', ask: 'Look at it on the phone' }, { check: keyA, by: { pane: 'pc' } });
const after = works.finish(works.build([proj]), []).find((w) => w.id === id);
check('the records ride on their checks beside the worker\'s lines', after.checks[1].proof.state === 'failed' && after.checks[1].proof.tests.after.failed === 1 && after.checks[1].proofs.length === 1 && after.checks[0].proof.state === 'hand');
check('a by-hand ask is listed for Your calls', after.asks.length === 1 && after.asks[0].check === keyA && after.asks[0].ask === 'Look at it on the phone');
check('the latest checker record: its commit and time', after.lastProof && after.lastProof.commit === 'ccccccc');
check('nothing gates on them yet: still ready to accept, as the worker\'s lines say', after.state === 'ready' && after.allProven && after.proven === 2);

// ------------------------------------------------------------ live, through a real board and daemon
const BIN = process.env.RAVENRYD_BIN && path.resolve(process.env.RAVENRYD_BIN);
if (!BIN) {
  console.log('SKIP  the live part: set RAVENRYD_BIN to a ravenryd binary');
  console.log(fails ? `\n${fails} failed` : `\nall ${passes} passed`);
  process.exit(fails ? 1 : 0);
}
const MC = path.join(T, 'mc');
const HOME = path.join(T, 'home');
const PROJ = path.join(T, 'live-proj');
for (const d of [MC, HOME, PROJ, path.join(HOME, '.claude')]) fs.mkdirSync(d, { recursive: true });
execFileSync('git', ['init', '-q', PROJ]);
execFileSync('git', ['-C', PROJ, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'one']);
const HEAD1 = execFileSync('git', ['-C', PROJ, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
fs.writeFileSync(path.join(PROJ, 'BRIEF.md'), ['# Live', '', 'Goal: Prove things.', '', '## Plan',
  '### Units on the widget', 'Runs on its own. Started: 2026-11-29 10:00. Not in the plan: stop and ask.', 'Goal: "The widget shows the units"', '',
  '- [x] Done when: The widget shows the units picked', '  - Proof: shots/u.png looked at (10:10)',
  '- [ ] Done when: Dark sync feels instant on the phone', '', '## Next step', 'Go.', ''].join('\n'));
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false }, projects: [{ id: 'live', name: 'Live', folder: PROJ, workspaces: [], brief: 'BRIEF.md' }] }, null, 2));
const SETTINGS = path.join(T, 'claude-settings.json');
fs.writeFileSync(SETTINGS, '{}');
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvq-'));
const RUN = path.join(D, 'run');
const PORT = 4794;
const DENV = { HOME, PATH: '/usr/bin:/bin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: path.join(D, 'state') };
const FALSE = JSON.stringify(['/usr/bin/false']);
const daemon = spawn(BIN, ['serve'], { env: DENV, stdio: 'ignore' });
let boardLog = '';
const env = {
  ...DENV, PATH: process.env.PATH, RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry', RAVENRY_DAEMON_BIN: BIN,
  MC_CLAUDE_SETTINGS: SETTINGS, MC_CLAUDE_PROJECTS: path.join(HOME, '.claude', 'projects'), MC_GLOBAL_CLAUDE_MD: path.join(HOME, '.claude', 'CLAUDE.md'),
  MC_CODEX: '0', TEST_RAVENRY: '1', MC_TEST: '1', MC_CLAUDE_BIN: '/usr/bin/false', MC_PRINT_COMMAND: FALSE, MC_MOCKUP_COMMAND: FALSE, MC_PLAN_COMMAND: FALSE, MC_REPEATS_COMMAND: FALSE,
  RAVENRY_SSH: '/usr/bin/false', MC_OPEN_COMMAND: JSON.stringify(['/usr/bin/true']), MC_NO_EVENTS: '0',
};
const board = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], { env: withStubMachine(env), stdio: ['ignore', 'pipe', 'pipe'] });
board.stdout.on('data', (d) => { boardLog += d; });
board.stderr.on('data', (d) => { boardLog += d; });
process.on('exit', () => { board.kill('SIGTERM'); daemon.kill('SIGTERM'); try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ } });
const base = `http://localhost:${PORT}`;
async function call(method, p, body) {
  const r = await fetch(base + p, method === 'GET' ? {} : { method, headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body || {}) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, body: json, text, type: r.headers.get('content-type') };
}
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(150);
  }
}
const work = async () => { const s = (await call('GET', '/api/state')).body; return s && (s.works || []).find((w) => w.project === 'live') || null; };
const w0 = await until(work, 25000);
check('live: the board makes the plan a piece of work', !!w0 && w0.checks.length === 2 && w0.checks.every((c) => c.proof === null), boardLog.slice(-800));
if (!w0) process.exit(1);
const SOCK = await until(async () => { const n = fs.readdirSync(RUN).find((x) => x.endsWith('.sock')); return n ? path.join(RUN, n) : null; });

// The worker: a session in a pane of the daemon, which the board follows and the work takes as its primary.
const SID = 'a1a1a1a1-0000-4000-8000-000000000001';
const hook = (ev) => `printf '%s' '${JSON.stringify({ hook_event_name: ev, session_id: SID, cwd: PROJ, ...(ev === 'SessionStart' ? { source: 'startup', model: 'claude-opus-5-5' } : { prompt: '' }) })}' | '${BIN}' hook --assistant claude >/dev/null 2>&1`;
const OUT = path.join(T, 'out');
fs.mkdirSync(OUT);
const pic = path.join(T, 'shot.png');
fs.writeFileSync(pic, PNG);
const workerScript = path.join(T, 'worker.sh');
// Every pane names this test's board: never the person's own.
const HUBVAR = `export RAVENRY_HUB_URL='${base}'`;
fs.writeFileSync(workerScript, [HUBVAR, hook('SessionStart'), hook('UserPromptSubmit'), `printf '\\033]0;✳ Units\\007'`,
  `while [ ! -f '${OUT}/worker-go' ]; do sleep 0.1; done`,
  `'${BIN}' proof pass --check 1 --kind picture --reason 'I say it works' --shot '${pic}' > '${OUT}/worker.out' 2>&1; echo "EXIT $?" >> '${OUT}/worker.out'`,
  `c=$(curl -s -o '${OUT}/worker-prove.json' -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H 'X-Ravenry: 1' --data '{"id":"${w0.id}","check":"${w0.checks[0].key}","verdict":"proven","note":"mine"}' '${base}/api/works/prove'); echo "$c" > '${OUT}/worker-prove.code'`,
  `c=$(curl -s -o /dev/null -w '%{http_code}' '${base}/api/works/proofs?id=${w0.id}'); echo "$c" > '${OUT}/worker-read.code'`,
  'exec sleep 600'].join('\n') + '\n', { mode: 0o755 });
const worker = JSON.parse(execFileSync(BIN, ['new', '--socket', SOCK, '--cwd', PROJ, '--name', 'Units', '--label', 'ravenry.session=claude', '--json', '--', '/bin/sh', workerScript], { env: DENV, encoding: 'utf8' }));
const workerPane = worker.id || worker.pane?.id;
const withWorker = await until(async () => { const w = await work(); return w && w.sessions.some((s) => s.surfaceId === `ravenry:${workerPane}`) ? w : null; }, 20000);
check('live: the worker\'s session is the piece of work\'s', !!withWorker, JSON.stringify((await work())?.sessions));

// Naming the worker's own pane its checker is refused; another pane is taken.
const asWorker = await call('POST', '/api/works/checker', { id: w0.id, pane: workerPane });
check('live: the worker\'s own pane cannot be named its checker', asWorker.status === 409 && /cannot check it/.test(asWorker.text), asWorker.text);
const checkerScript = path.join(T, 'checker.sh');
fs.writeFileSync(checkerScript, [
  HUBVAR, `cd '${PROJ}'`,
  `while [ ! -f '${OUT}/checker-go' ]; do sleep 0.1; done`,
  `'${BIN}' proof pass --check 1 --kind picture --reason 'Both show F with mph' --reading 'Both show F' --shot '${pic}' > '${OUT}/c1.out' 2>&1; echo "EXIT $?" >> '${OUT}/c1.out'`,
  `'${BIN}' proof unproven --check 'Dark sync' --kind hand --reason 'needs the phone in hand' --ask 'Flip Dark sync on the phone' > '${OUT}/c2.out' 2>&1; echo "EXIT $?" >> '${OUT}/c2.out'`,
  `'${BIN}' proof pass --check 2 --kind test --reason 'all pass' --before 45/3 --after 0/0 > '${OUT}/c3.out' 2>&1; echo "EXIT $?" >> '${OUT}/c3.out'`,
  `c=$(curl -s -o '${OUT}/checker-prove.json' -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H 'X-Ravenry: 1' --data '{"id":"${w0.id}","check":"${w0.checks[1].key}","verdict":"proven"}' '${base}/api/works/prove'); echo "$c" > '${OUT}/checker-prove.code'`,
  `echo done > '${OUT}/checker-done'`, 'exec sleep 600'].join('\n') + '\n', { mode: 0o755 });
const checker = JSON.parse(execFileSync(BIN, ['new', '--socket', SOCK, '--cwd', PROJ, '--name', 'checker', '--json', '--', '/bin/sh', checkerScript], { env: DENV, encoding: 'utf8' }));
const checkerPane = checker.id || checker.pane?.id;
const named = await call('POST', '/api/works/checker', { id: w0.id, pane: checkerPane });
check('live: the person names another pane its checker', named.status === 200 && named.body.checkers.includes(checkerPane), named.text);
// A pane that checks nothing.
const strayScript = path.join(T, 'stray.sh');
fs.writeFileSync(strayScript, [HUBVAR, `'${BIN}' proof pass --check 1 --kind number --reason x --value 3 > '${OUT}/stray.out' 2>&1; echo "EXIT $?" >> '${OUT}/stray.out'`, 'exec sleep 600'].join('\n') + '\n');
execFileSync(BIN, ['new', '--socket', SOCK, '--cwd', PROJ, '--name', 'stray', '--json', '--', '/bin/sh', strayScript], { env: DENV });
fs.writeFileSync(path.join(OUT, 'worker-go'), '1');
fs.writeFileSync(path.join(OUT, 'checker-go'), '1');
await until(async () => fs.existsSync(path.join(OUT, 'checker-done')) && fs.existsSync(path.join(OUT, 'worker-read.code')) && fs.existsSync(path.join(OUT, 'stray.out')), 30000);
const read = (f) => { try { return fs.readFileSync(path.join(OUT, f), 'utf8'); } catch { return ''; } };
check('live: ravenry proof from the checker\'s pane is taken', /EXIT 0/.test(read('c1.out')) && /check 1 "The widget shows the units picked"/.test(read('c1.out')) && /is proven/.test(read('c1.out')), read('c1.out'));
check('live: a check named by its words, by hand: unproven with its ask', /EXIT 0/.test(read('c2.out')) && /is unproven/.test(read('c2.out')), read('c2.out'));
check('live: tests that never ran after the change are taken as failed', /EXIT 0/.test(read('c3.out')) && /is failed/.test(read('c3.out')) && /Taken as failed/.test(read('c3.out')), read('c3.out'));
check('live: from the worker\'s own pane, ravenry proof is refused', /EXIT 1/.test(read('worker.out')) && /Only the checker of a piece of work/.test(read('worker.out')), read('worker.out'));
check('live: from a pane that checks nothing, refused', /EXIT 1/.test(read('stray.out')) && /This pane checks no piece of work/.test(read('stray.out')), read('stray.out'));
check('live: Proven by me from the worker\'s pane gets 403', read('worker-prove.code').trim() === '403' && /Only a person can prove a check by hand/.test(read('worker-prove.json')), read('worker-prove.json'));
check('live: Proven by me from the checker\'s pane gets 403 too', read('checker-prove.code').trim() === '403', read('checker-prove.json'));
check('live: reading the proofs from a pane gets 403', read('worker-read.code').trim() === '403');
const outside = spawnSync(BIN, ['proof', 'pass', '--check', '1', '--kind', 'number', '--reason', 'x', '--value', '1'], { env: { ...DENV, RAVENRY_HUB_URL: base }, encoding: 'utf8' });
check('live: outside every pane, ravenry proof refuses itself', outside.status !== 0 && /checker's own Ravenry pane/.test(outside.stderr), outside.stderr);
const w1 = await until(async () => { const w = await work(); return w && w.checks[0].proof && w.checks[1].proof && w.checks[1].proof.kind === 'test' ? w : null; });
check('live: the records are on the board\'s state, each on its check', !!w1 && w1.checks[0].proof.state === 'proven' && w1.checks[0].proof.pictures === 1 && w1.checks[0].proof.commit === HEAD1.slice(0, 7) && w1.checks[1].proof.state === 'failed', JSON.stringify(w1 && w1.checks.map((c) => c.proof)));
check('live: the worker\'s lines are still there beside them', !!w1 && w1.checks[0].proofs.length === 1 && /looked at/.test(w1.checks[0].proofs[0].text));
// The by-hand ask is the latest for check 2? No: the test record came after it. Ask on its own: a fresh unproven by hand.
const pid = w1.checks[0].proof.id;
const pic0 = await fetch(`${base}/api/works/proof/picture?id=${pid}&n=0`);
const picBytes = Buffer.from(await pic0.arrayBuffer());
check('live: the person sees its picture', pic0.status === 200 && pic0.headers.get('content-type') === 'image/png' && picBytes.equals(PNG));
const recs = await call('GET', `/api/works/proofs?id=${w0.id}`);
check('live: and its records whole', recs.status === 200 && recs.body.records.length === 3 && recs.body.records[0].by.pane === checkerPane);

// The person, by hand: Not right with a note on the proven picture, then Proven by me on check 2.
const nr = await call('POST', '/api/works/prove', { id: w0.id, check: w0.checks[0].key, verdict: 'failed', note: 'The degree sign is missing' });
const w2 = await until(async () => { const w = await work(); return w && w.checks[0].proof.state === 'failed' ? w : null; });
check('live: Not right from outside a pane changes the record and the state', nr.status === 200 && !!w2 && w2.checks[0].proof.person.note === 'The degree sign is missing' && w2.checks[0].proof.checker.verdict === 'proven', nr.text);
const noWords = await call('POST', '/api/works/prove', { id: w0.id, check: w0.checks[0].key, verdict: 'failed' });
check('live: Not right with no note is refused', noWords.status === 400);
const pm = await call('POST', '/api/works/prove', { id: w0.id, check: w0.checks[1].key, verdict: 'proven', note: 'Instant on my phone' });
const w3 = await until(async () => { const w = await work(); return w && w.checks[1].proof.state === 'proven' && w.checks[1].proof.by === 'person' ? w : null; });
check('live: Proven by me changes the record and the state', pm.status === 200 && !!w3, pm.text);
check('live: and nothing gates on proofs yet: its state as the worker\'s lines say', !!w3 && w3.state === w0.state && w3.proven === w0.proven, `${w0.state} -> ${w3 && w3.state}`);
// A photo from the phone: saved through the composer's route, then sent with Not right; one from elsewhere refused.
const up = await fetch(`${base}/api/inbox/live`, { method: 'POST', headers: { 'X-Filename': 'photo.jpg', 'X-Ravenry': '1' }, body: Buffer.from('ffd8ffe000104a464946', 'hex') });
const upj = await up.json();
const ph = await call('POST', '/api/works/prove', { id: w0.id, check: w0.checks[1].key, verdict: 'failed', photo: upj.path });
const elsewhere = await call('POST', '/api/works/prove', { id: w0.id, check: w0.checks[1].key, verdict: 'failed', photo: pic });
const w4 = await until(async () => { const w = await work(); return w && w.checks[1].proof.person && w.checks[1].proof.person.photo ? w : null; });
const phRes = await fetch(`${base}/api/works/proof/picture?id=${w4 && w4.checks[1].proof.id}&n=you`);
check('live: a photo saved through the composer\'s route goes with Not right, and is shown', ph.status === 200 && !!w4 && phRes.status === 200 && phRes.headers.get('content-type') === 'image/jpeg', ph.text);
check('live: a photo from anywhere else is refused', elsewhere.status === 400 && /not one the phone saved/.test(elsewhere.text), elsewhere.text);
// A commit after: the proven by-hand record (no commit of its own but the person's) goes stale.
execFileSync('git', ['-C', PROJ, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'two']);
await call('POST', '/api/works/prove', { id: w0.id, check: w0.checks[1].key, verdict: 'proven' });
const w5 = await until(async () => { const w = await work(); return w && w.checks[1].proof.state === 'proven' ? w : null; });
execFileSync('git', ['-C', PROJ, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'three']);
const w6 = await until(async () => { const w = await work(); return w && w.checks[1].proof.state === 'stale' ? w : null; }, 20000);
check('live: a proof of an older commit is shown stale', !!w5 && !!w6 && w6.checks[1].proof.stale, JSON.stringify(w6 ? w6.checks[1].proof : (await work())?.checks[1].proof));
check('live: the board logged the checker\'s records and the person\'s word', /the checker \(p\w+\) says "The widget shows the units picked" is proven \(picture\)/.test(boardLog) && /not right, says the person/.test(boardLog) && /proven by the person/.test(boardLog));

console.log(fails ? `\n${fails} failed  (scratch: ${T})` : `\nall ${passes} passed  (scratch: ${T})`);
process.exit(fails ? 1 : 0);
