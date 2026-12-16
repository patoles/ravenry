// A session asks for its own fresh session (`ravenry handoff`, hub/docs/
// HANDOFF.md, A session asks for its own fresh session), end to end: a
// throwaway demo board (apps/desktop/tools/demo-hub.mjs) following a
// throwaway ravenryd (its own HOME, runtime and state folders), with the
// sessions in real panes of that daemon. Each pane reports through
// `ravenryd hook` (started, a prompt: its turn), runs `ravenryd handoff` in
// that turn as the session would, then stops (the Stop hook, which asks the
// hub) and draws Claude Code's prompt box (tools/fake-claude.mjs). The fresh
// session the board starts is a stand-in `claude` of this test's own: it
// reports its start and its first turn through `ravenryd hook`, then draws
// the prompt box. No real pane, board, session or data is touched.
//
// The real case (2026-12-16): an MCP server connected mid-session, whose
// tools load only when a session starts; the session wrote its hand-off and
// asked the person to start a new session by hand.
//
//   paper-boat: its hand-off written in this turn, it runs `ravenry handoff
//               --why ...`: the answer says it is written; nothing starts
//               while its turn runs (queued, the card says why it asked);
//               at its stop the marker is written, the fresh session starts
//               once (its prompt the hand-off's), and the old session ends
//               and its pane closes, as for any hand-off.
//   notes-app:  not written: the answer says to write it, with the hook's
//               own words; nothing starts; at its stop (still not written)
//               the hook asks for it in the same words.
//   Outside a pane: the command refuses before asking the hub, and the hub
//   refuses a request from outside every pane and from a pane with no
//   session on the board (403).
//
// Needs ravenryd: RAVENRYD_BIN, else ../daemon/ravenryd.
// Usage: node tools/handoff-self-e2e.mjs [<shotsDir>]
import { withTestHome } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startDemoHub, freePort } from '../../apps/desktop/tools/demo-hub.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BIN = path.resolve(process.env.RAVENRYD_BIN || path.join(ROOT, '..', 'daemon', 'ravenryd'));
if (!fs.existsSync(BIN)) { console.log(`SKIP  handoff-self-e2e: no ravenryd at ${BIN}`); process.exit(0); }
const WORK = path.join(ROOT, '.tmp', 'handoff-self-e2e');
const SHOTS = process.argv[2] ? path.resolve(process.argv[2]) : WORK;
fs.rmSync(WORK, { recursive: true, force: true });
fs.mkdirSync(WORK, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });
// The daemon's runtime folder: short, outside the repo (a unix socket path is limited to about 100 bytes).
const RT = fs.mkdtempSync(path.join(os.tmpdir(), 'rvn-'));
fs.chmodSync(RT, 0o700);
const DHOME = path.join(WORK, 'daemon-home');
fs.mkdirSync(DHOME, { recursive: true });
const DENV = withTestHome({ HOME: DHOME, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', TERM: 'xterm-256color', RAVENRY_RUNTIME_DIR: RT, RAVENRY_STATE_DIR: path.join(WORK, 'daemon-state') });

let fails = 0, passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : ''}`); if (ok) passes++; else fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await sleep(150);
  }
}
const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
const stamp = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const cli = (...args) => execFileSync(BIN, args, { env: DENV, encoding: 'utf8' });
const sq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const WHY = 'new MCP tools load only at start';
const RULE = '─'.repeat(90);
const WORKING = `⏺ Bash(ravenry handoff)\n\n✻ Handing off… (3s · esc to interrupt)\n\n${RULE}\n❯ \n${RULE}\n  esc to interrupt`;

// The fresh session's stand-in `claude`: the board finds it through the
// registry's claudeBin and runs it in a new pane with the hand-off's
// prompt. It logs each start, reports a new session's start and first turn
// (its prompt, then its stop) through `ravenryd hook`, then draws a prompt.
const FRESH_BIN = path.join(WORK, 'fresh-bin');
fs.mkdirSync(FRESH_BIN, { recursive: true });
const FRESH_LOG = path.join(WORK, 'fresh-starts.log');
const FRESH_SID = 'f5e1f000-0000-4000-8000-000000000001';
const FRESH_TR = path.join(WORK, `${FRESH_SID}.jsonl`);
fs.writeFileSync(path.join(FRESH_BIN, 'claude'), `#!/bin/sh
# The fresh session's stand-in (tools/handoff-self-e2e.mjs): never a real assistant.
case "$1" in --version|-v|version) echo "0.0.0 (a stand-in)"; exit 0 ;; esac
printf '%s\\t%s\\t%s\\n' "$(/bin/date +%s)" "$PWD" "$*" >> ${sq(FRESH_LOG)}
hook() { printf '%s' "$1" | ${sq(BIN)} hook --assistant claude >/dev/null 2>&1; }
now=$(/bin/date -u +%Y-%m-%dT%H:%M:%S.000Z)
printf '{"type":"user","cwd":"%s","sessionId":"${FRESH_SID}","message":{"role":"user","content":"Read the hand-off."},"timestamp":"%s"}\\n' "$PWD" "$now" > ${sq(FRESH_TR)}
hook '{"hook_event_name":"SessionStart","session_id":"${FRESH_SID}","cwd":"'"$PWD"'","transcript_path":"${FRESH_TR}","source":"startup","model":"claude-opus-5-5"}'
hook '{"hook_event_name":"UserPromptSubmit","session_id":"${FRESH_SID}","cwd":"'"$PWD"'","transcript_path":"${FRESH_TR}","prompt":"Read the hand-off."}'
/bin/sleep 1
printf '{"type":"assistant","cwd":"%s","sessionId":"${FRESH_SID}","message":{"model":"claude-opus-5-5","content":[{"type":"text","text":"Read the hand-off; carrying on."}],"usage":{"input_tokens":8,"output_tokens":20}},"timestamp":"%s"}\\n' "$PWD" "$(/bin/date -u +%Y-%m-%dT%H:%M:%S.000Z)" >> ${sq(FRESH_TR)}
hook '{"hook_event_name":"Stop","session_id":"${FRESH_SID}","cwd":"'"$PWD"'","transcript_path":"${FRESH_TR}","stop_hook_active":false}'
exec ${sq(process.execPath)} ${sq(path.join(ROOT, 'tools', 'fake-claude.mjs'))}
`, { mode: 0o755 });

let hub = null;
const panes = {};
try {
  execFileSync(BIN, ['serve', '--detach'], { env: DENV });
  // paper-boat's session is the one the test board may end (MC_CLOSE_ALLOW), as any test board.
  const PB_SID = 'b2b2b2b2-0000-4000-8000-000000000002';
  hub = await startDemoHub({
    dir: path.join(WORK, 'demo'), port: await freePort(), runtime: RT,
    panes: ['paper-boat', 'notes-app'],
    settings: { claudeBin: path.join(FRESH_BIN, 'claude'), handoffAutoStart: true },
    env: { MC_NO_EVENTS: '0', MC_NO_AUTOSTART: '0', RAVENRY_DAEMON_BIN: BIN, RAVENRY_STATE_DIR: path.join(WORK, 'hub-state'), MC_CLOSE_ALLOW: PB_SID },
  });
  const S = hub.sessions;
  check('paper-boat\'s session is the one the board may end', S['paper-boat'].sid === PB_SID, S['paper-boat'].sid);
  const HANDOFFS = path.join(hub.home, '.ravenry', 'handoffs');
  const marker = (sid) => { try { return JSON.parse(fs.readFileSync(path.join(HANDOFFS, sid + '.json'), 'utf8')); } catch { return null; } };
  const rec = (s, type, extra, at) => JSON.stringify({ type, cwd: s.folder, sessionId: s.sid, timestamp: at, ...extra }) + '\n';
  const usage = { input_tokens: 8, cache_creation_input_tokens: 3000, cache_read_input_tokens: 200000, output_tokens: 300 };

  // paper-boat: the person's prompt, then this turn wrote the hand-off into its brief and committed.
  const PB = S['paper-boat'];
  const PB_BRIEF = path.join(PB.folder, 'BRIEF.md');
  fs.appendFileSync(PB.transcript, [
    rec(PB, 'user', { message: { role: 'user', content: 'The Studio MCP server is connected; use its tools on the hull' } }, ago(2)),
    rec(PB, 'assistant', { message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 'tu1', name: 'Edit', input: { file_path: PB_BRIEF, old_string: '## Next step', new_string: '## Hand-off' } }], usage } }, ago(1)),
  ].join(''));
  fs.appendFileSync(PB_BRIEF, `\n## Hand-off\n- ${stamp(new Date())} The Studio tools are connected; the hull work goes on in a fresh session.\n  - State: committed.\n`);
  // notes-app: the person's prompt, nothing written yet.
  const NA = S['notes-app'];
  fs.appendFileSync(NA.transcript, rec(NA, 'user', { message: { role: 'user', content: 'The new MCP server is connected; use it for the notes' } }, ago(1)));

  // A pane per session: started and given a prompt (its turn), then, on the test's word, `ravenryd handoff` in that
  // turn, then, on the next word, its stop (whose answer the hub decides), then a prompt box.
  const files = {};
  for (const id of Object.keys(S)) {
    const s = S[id];
    const f = (n) => path.join(WORK, `${id}.${n}`);
    files[id] = { go: f('go'), out: f('out'), stop: f('stop'), stopOut: f('stop-out') };
    const hook = (ev) => `printf '%s' '${JSON.stringify({ hook_event_name: ev, session_id: s.sid, cwd: s.folder, transcript_path: s.transcript, ...(ev === 'SessionStart' ? { source: 'startup', model: 'claude-opus-5-5' } : ev === 'Stop' ? { stop_hook_active: false } : { prompt: '' }) })}' | '${BIN}' hook --assistant claude`;
    const args = id === 'paper-boat' ? ` --why ${sq(WHY)}` : '';
    const script = [
      `${hook('SessionStart')} >/dev/null 2>&1`, `${hook('UserPromptSubmit')} >/dev/null 2>&1`,
      // Its turn on screen, as Claude Code draws it while a tool runs (the board reads the session from it).
      `printf '%s\\n' ${sq(WORKING)}`,
      `while [ ! -f ${sq(files[id].go)} ]; do sleep 0.1; done`,
      `'${BIN}' handoff${args} > ${sq(files[id].out)} 2>&1; echo "exit=$?" >> ${sq(files[id].out)}`,
      `while [ ! -f ${sq(files[id].stop)} ]; do sleep 0.1; done`,
      `${hook('Stop')} > ${sq(files[id].stopOut)} 2>&1`,
      `exec '${process.execPath}' '${path.join(ROOT, 'tools', 'fake-claude.mjs')}'`,
    ].join('\n') + '\n';
    const sf = path.join(WORK, `session-${id}.sh`);
    fs.writeFileSync(sf, script, { mode: 0o755 });
    panes[id] = cli('new', '--cwd', s.folder, '--name', id, '--size', '100x30', '--label', 'ravenry.session=claude', '--env', `RAVENRY_HUB_URL=${hub.url}`, '--', '/bin/sh', sf).trim();
  }
  const capture = (pane) => { try { return cli('capture', pane); } catch (e) { return String(e.message); } };
  const sessionOf = (st, id, sid = S[id].sid) => (st.projects.find((p) => p.id === id)?.sessions || []).find((x) => x.sessionId === sid);
  const ready = await until(async () => {
    const st = await hub.state();
    return Object.keys(S).every((id) => { const x = sessionOf(st, id); return x && x.live && x.working && /^ravenry:/.test(x.surfaceId); });
  }, 30000);
  const st0 = await hub.state();
  check('the board follows both sessions in their panes, working in their turn', !!ready, Object.keys(S).map((id) => { const x = sessionOf(st0, id); return x ? { id, state: x.state, live: x.live, working: x.working, sf: x.surfaceId } : { id, missing: true }; }));

  // Outside every pane: the command refuses before asking the hub.
  const outside = spawnSync(BIN, ['handoff'], { env: { ...DENV, RAVENRY_HUB_URL: hub.url }, encoding: 'utf8' });
  check('outside a pane: refused by the command, nothing asked', outside.status === 1 && /runs inside your session, in its own Ravenry pane/.test(outside.stderr), { status: outside.status, err: outside.stderr });
  // ...and the hub refuses such a request itself.
  const direct = await fetch(`${hub.url}/api/desk/handoff`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ravenry': '1' }, body: JSON.stringify({ why: 'from outside' }) });
  const dj = await direct.json().catch(() => null);
  check('outside every pane: the hub refuses it (403)', direct.status === 403 && /from its own pane: run ravenry handoff there/.test((dj && dj.error) || ''), { status: direct.status, dj });
  // A pane with no session on the board (a shell): refused, in the hub's words.
  const OTHER_OUT = path.join(WORK, 'other.out');
  const other = cli('new', '--cwd', WORK, '--name', 'a-shell', '--size', '100x10', '--env', `RAVENRY_HUB_URL=${hub.url}`, '--', '/bin/sh', '-c', `'${BIN}' handoff > ${sq(OTHER_OUT)} 2>&1; echo "exit=$?" >> ${sq(OTHER_OUT)}; exec sleep 60`).trim();
  panes['a-shell'] = other;
  const otherOut = await until(() => (/exit=/.test(read(OTHER_OUT)) ? read(OTHER_OUT) : null), 20000);
  check('from a pane with no session on the board: refused (403), in the hub\'s words', /exit=1/.test(otherOut || '') && /Only a session on the board can ask for its own fresh session/.test(otherOut || ''), otherOut);
  check('...and no marker for either session yet', !marker(PB.sid) && !marker(NA.sid));

  // 1. paper-boat: its hand-off written in this turn; it runs `ravenry handoff --why ...`.
  fs.writeFileSync(files['paper-boat'].go, '');
  const pbOut = await until(() => (/exit=/.test(read(files['paper-boat'].out)) ? read(files['paper-boat'].out) : null), 20000);
  check('1. written: the answer says so and to end the turn, exit 0', /exit=0/.test(pbOut || '') && /^Your hand-off is written\. When this turn ends, Ravenry opens a fresh session that reads it and carries on, and this one is closed\./.test(pbOut || '') && !/Write the hand-off/.test(pbOut || ''), pbOut);
  const m1 = marker(PB.sid);
  check('1. its marker: queued from the person\'s prompt, asked by the session, with its why, its brief', m1 && m1.state === 'queued' && !!m1.selfAt && !!m1.manualAt && m1.selfWhy === WHY && m1.handoffFile === PB_BRIEF && m1.writtenSince && Date.parse(m1.queuedAt) <= Date.parse(m1.writtenSince) && !m1.resumeStartedAt, m1);
  // Nothing starts while its turn runs.
  await sleep(3000);
  check('1. nothing starts while its turn runs', !read(FRESH_LOG) && !(marker(PB.sid) || {}).resumeStartedAt && (marker(PB.sid) || {}).state === 'queued', { log: read(FRESH_LOG), m: marker(PB.sid) });
  const card = await until(async () => { const x = sessionOf(await hub.state(), 'paper-boat'); return x && x.handoff && x.handoff.selfWhy ? x.handoff : null; }, 8000);
  check('1. the board\'s hand-off view: asked by the session, why, and what it waits for', !!card && card.self === true && card.selfWhy === WHY && card.checks[0].label === 'Asked for by the session' && /^Waits until Claude finishes its turn/.test(card.waits || ''), card && { self: card.self, why: card.selfWhy, check: card.checks[0], waits: card.waits });
  // The card as the person sees it on the board (headless).
  {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch();
    try {
      const ctx = await browser.newContext({ viewport: { width: 1273, height: 900 }, deviceScaleFactor: 2 });
      const pg = await ctx.newPage();
      await pg.goto(`${hub.url}/#paper-boat`);
      await pg.waitForSelector('#d-handoff .card', { timeout: 15000 });
      const text = await pg.textContent('#d-handoff .card');
      check('1. the board\'s card says why it asked, and that it waits for its turn to end', text.includes(`It asked for a fresh session: ${WHY}.`) && text.includes('Waits until Claude finishes its turn, then it hands off.') && text.includes('Asked for by the session'), text.slice(0, 400));
      const box = pg.locator('#d-handoff');
      await box.scrollIntoViewIfNeeded();
      await box.screenshot({ path: path.join(SHOTS, 'self-handoff-card.png') });
      await ctx.close();
    } finally { await browser.close(); }
  }

  // Its turn ends: the stop finds the hand-off written; the fresh session starts once; the old one ends.
  fs.writeFileSync(files['paper-boat'].stop, '');
  const stopOut = await until(async () => { const m = marker(PB.sid); return m && m.state !== 'queued' ? m : null; }, 15000);
  check('1. at its stop: written, seen by the hook, no block', !!stopOut && ['written', 'resumed'].includes(stopOut.state) && !/"decision"\s*:\s*"block"/.test(read(files['paper-boat'].stopOut)), { m: stopOut && { state: stopOut.state, by: stopOut.writtenSeenBy }, stop: read(files['paper-boat'].stopOut) });
  const started = await until(() => (read(FRESH_LOG).trim() ? read(FRESH_LOG) : null), 30000);
  const startLine = (started || '').trimEnd().split('\n');
  check('1. the fresh session started, in its folder, with the hand-off\'s prompt', startLine.length === 1 && startLine[0].split('\t')[1] === fs.realpathSync(PB.folder) && /Read the Hand-off section of BRIEF\.md and continue from it\./.test(startLine[0]), started);
  const resumed = await until(async () => { const m = marker(PB.sid); return m && m.state === 'resumed' ? m : null; }, 30000);
  check('1. the marker says resumed, on the fresh session', !!resumed && resumed.resumeSessionId === FRESH_SID, resumed && { state: resumed.state, fresh: resumed.resumeSessionId, by: resumed.resumedBy });
  const ended = await until(async () => { const m = marker(PB.sid); return m && m.oldEndedAt ? m : null; }, 40000);
  check('1. the old session ended once the fresh one took its first turn, as for any hand-off', !!ended && ended.oldEnded && ended.oldEnded.fresh === FRESH_SID, ended && ended.oldEnded);
  const lsOut = () => JSON.parse(cli('ls', '--json'));
  const oldGone = await until(() => !lsOut().some((p) => p.id === panes['paper-boat']), 15000);
  check('1. its pane closed; the fresh session\'s pane stays', !!oldGone && lsOut().filter((p) => JSON.stringify(p.command || []).includes(path.join(FRESH_BIN, 'claude'))).length === 1, lsOut().map((p) => ({ id: p.id, name: p.name, cmd: p.command })));
  await sleep(6000);
  check('1. started once: more ticks start no second one', read(FRESH_LOG).trim().split('\n').length === 1 && !!resumed && (marker(PB.sid) || {}).resumeStartedAt === resumed.resumeStartedAt, read(FRESH_LOG));

  // 2. notes-app: not written; it runs `ravenry handoff`.
  fs.writeFileSync(files['notes-app'].go, '');
  const naOut = await until(() => (/exit=/.test(read(files['notes-app'].out)) ? read(files['notes-app'].out) : null), 20000);
  check('2. not written: the answer says to write it now, with the hook\'s words, exit 0', /exit=0/.test(naOut || '') && /^Your hand-off is not written yet, so nothing starts\. Write it now as below and commit, then end your turn/.test(naOut || '')
    && /You asked for a fresh session with ravenry handoff/.test(naOut || '') && /1\. Write the hand-off for a fresh session/.test(naOut || '') && /In .*BRIEF\.md, add a new bullet at the top of the "## Hand-off" section/.test(naOut || '') && !naOut.includes('[ravenry hand-off]') && !naOut.includes('Hand-off deferred'), naOut);
  const m2 = marker(NA.sid);
  check('2. its marker: queued from now, asked by the session, no why', m2 && m2.state === 'queued' && !!m2.selfAt && !m2.selfWhy && m2.handoffFile === path.join(NA.folder, 'BRIEF.md') && !m2.resumeStartedAt, m2);
  // Its turn ends with nothing written: the stop asks for it, in the same words; nothing starts.
  fs.writeFileSync(files['notes-app'].stop, '');
  const naStop = await until(() => (read(files['notes-app'].stopOut).includes('block') ? read(files['notes-app'].stopOut) : null), 15000);
  let naDecision = null;
  try { naDecision = JSON.parse(naStop); } catch { /* below */ }
  check('2. at its stop, still not written: the hook asks for it in the session\'s words', !!naDecision && naDecision.decision === 'block' && /You asked for a fresh session with ravenry handoff/.test(naDecision.reason) && naDecision.reason.startsWith('[ravenry hand-off]'), naStop);
  await sleep(4000);
  const m2b = marker(NA.sid);
  check('2. nothing started for it: the marker asked, no start; the only fresh session is paper-boat\'s', m2b && m2b.state === 'requested' && m2b.asks === 1 && !m2b.resumeStartedAt && read(FRESH_LOG).trim().split('\n').length === 1, m2b && { state: m2b.state, asks: m2b.asks, start: m2b.resumeStartedAt });
} catch (e) {
  check('the test ran', false, String(e.stack || e).slice(0, 1500));
} finally {
  if (hub) {
    if (fails) console.log(hub.log().slice(-4000));
    const leaks = hub.leaks();
    if (leaks.length) check('the run left nothing outside its folder', false, leaks);
    hub.stop();
  }
  try {
    const out = execFileSync(BIN, ['daemons', '--json', '--no-start'], { env: DENV, encoding: 'utf8' });
    for (const d of JSON.parse(out)) { try { process.kill(d.pid, 'SIGTERM'); } catch { /* gone */ } }
  } catch { /* none */ }
  fs.rmSync(RT, { recursive: true, force: true });
}
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
