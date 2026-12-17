// The phone Desk's made-up board, for desk-web-check.mjs (and for looking
// at the Desk by hand: node tools/desk-board.mjs --hold prints its address).
// The demo board (apps/desktop/tools/demo-hub.mjs) with the Mac Desk's own
// fixture (apps/macos/scripts/desk-fixture.mjs, read as it is): pieces of
// work of every state from plans in the demo briefs, and the person's
// ordinary sessions, one in each state, in a fake cmux that plays each
// one's prompt and records what the board types. And three real calls from
// panes of this check's own ravenryd: paper-boat's session (the piece of
// work "Tilt the hull on slopes") runs `ravenry pick` with three pictures,
// garden-planner's runs `ravenry ask` with two options and `ravenry
// approve` of a harmless command. paper-boat's checker pane fails its test
// check again when asked (again(k)), and paper-boat's pane plays Claude Code
// at its prompt once asked (claudeOn()), for the rounds back to its worker.
// Talk's lead is the Mac's scripted stand-in (macos/scripts/talk-fixture.mjs):
// each of the person's three messages gets its reply and its marks.
// Everything lives in a throwaway HOME in
// the system's temp folder; nothing real is read or touched, and nothing
// opens a window.
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runDir } from './run-dir.mjs';
import { freePort, phoneEnv } from '../../../hub/tools/as-phone.mjs';
import { startDemoHub } from '../../desktop/tools/demo-hub.mjs';
import { deskPrepare, deskPrompts, deskTyped, deskUsage, DESK_SESSIONS } from '../../macos/scripts/desk-fixture.mjs';
import { png } from '../../macos/scripts/deskchat-fixture.mjs';
import { deskProofs, deskProofAgain } from '../../macos/scripts/proofs-fixture.mjs';
import { checkerStandIn, checkerRepo } from '../../macos/scripts/checker-fixture.mjs';
import { talkStandIn } from '../../macos/scripts/talk-fixture.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
export const BIN = path.resolve(process.env.RAVENRYD || path.join(REPO, 'daemon', 'ravenryd'));
/** The board's time zone: this process's (its TZ when set, else the Mac's), for the hub, its daemon and the phone's pages. */
export const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (x) => `'${String(x).replace(/'/g, "'\\''")}'`;

/** A w x h PNG: a sky, a sea and a boat's hull tilted `tilt` degrees, so the three variants differ. */
function boatPng(w, h, tilt) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  const t = (tilt * Math.PI) / 180;
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const wave = h * 0.62 + Math.sin(x / 40) * 14;
      let c = y < wave ? [96 + Math.round(y / 6), 150 + Math.round(y / 8), 205] : [24, 70 + Math.round((y - wave) / 4), 110];
      const dx = x - w / 2, dy = y - (wave - 10);
      const u = dx * Math.cos(t) + dy * Math.sin(t), v = -dx * Math.sin(t) + dy * Math.cos(t);
      if (Math.abs(u) < 46 - Math.max(0, v) * 1.2 && v > -6 && v < 14) c = [245, 245, 240];
      const sx = x - w * 0.8, sy = y - h * 0.2;
      if (sx * sx + sy * sy < 18 * 18) c = [255, 210, 90];
      raw.set(c, y * (w * 3 + 1) + 1 + x * 3);
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// Each with the option the agent recommends and why (the recommended mark picture B): its letter blue, a line under the question.
export const PICK = { question: 'Which tilt reads best on the big wave?', labels: ['Level', 'Gentle', 'Steep'], tilts: [0, 8, 18], says: ['The hull stays level on the slope.', 'The hull follows half the slope.', 'The hull follows the whole slope.'], rec: 'Gentle', because: 'It reads as a boat riding the wave, and the deck stays in sight' };
export const ASK = { question: 'Should the first reminder go out a week before sowing, or on the first frost-free day?', options: ['A week before sowing', 'On the first frost-free day'], rec: 'B', because: 'Frost dates move every year; a fixed week often lands too early' };
export const APPROVE = { command: 'true', why: 'Check the calendar builds' };

/**
 * The board, its daemon and the three calls. Returns { hub, url, standin,
 * sf (the fake cmux surfaces by project), stop(), typed() }. `env`: more of
 * the hub's environment (an emulator's phone hosts and port, tapcopy-android.mjs).
 */
export async function startDeskBoard(WORK, { env: moreEnv = {} } = {}) {
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });
  // ravenryd's socket folder: short enough for its socket (run-dir.mjs).
  const RT = runDir('rvd-');
  const DHOME = path.join(WORK, 'daemon-home');
  fs.mkdirSync(DHOME, { recursive: true });
  // One time zone for every part of the board: this process's (its TZ when set, else the Mac's). The fixtures write
  // local times in it (weatherTimes, writeTraceFixture), so the hub reads them in it too; a hub left on the Mac's zone
  // under another TZ put the Trace's steps hours away from their calls.
  const DENV = { HOME: DHOME, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', TERM: 'xterm-256color', TZ: ZONE, RAVENRY_RUNTIME_DIR: RT, RAVENRY_STATE_DIR: path.join(WORK, 'daemon-state') };
  execFileSync(BIN, ['serve', '--detach'], { env: DENV });
  const standin = await freePort();
  // The checker's Claude Code (checker-fixture.mjs): a stand-in that never calls a model.
  const ck = checkerStandIn(WORK, BIN);
  // Talk's lead (docs/TALK.md): the Mac's scripted stand-in for Claude Code (talk-fixture.mjs), never a model.
  const tl = talkStandIn(WORK);
  // The plan usage meter (the plan usage picture A): a stand-in for Claude Code's get_usage, a Codex rollout's limits.
  const use = deskUsage(WORK);
  const hub = await startDemoHub({
    dir: path.join(WORK, 'board'), port: await freePort(), runtime: RT,
    panes: ['paper-boat', 'garden-planner'], more: DESK_SESSIONS, prepare: (a) => { deskPrepare(a); weatherTimes(a); traceLocal(a); nextStep(a); use.prepare(a); },
    env: { MC_NO_EVENTS: '0', RAVENRY_DAEMON_BIN: BIN, RAVENRY_STATE_DIR: path.join(WORK, 'hub-state'), RAVENRY_HUB_NAME: 'MacBook Pro', LANG: 'en_US.UTF-8', TZ: ZONE, ...phoneEnv(standin), ...ck.env, ...tl.env, ...use.env, ...moreEnv },
  });
  // What the board types lands in the fake cmux (deskTyped); the sessions do not answer back, so each call stays as answered.
  const sf = deskPrompts(hub);

  // The two sessions in panes: each reports through the hook, then asks.
  const pics = PICK.labels.map((l, i) => { const f = path.join(WORK, `tilt-${i}.png`); fs.writeFileSync(f, boatPng(640, 400, PICK.tilts[i])); return f; });
  const pane = (id, name, lines) => {
    const s = hub.sessions[id];
    const hook = (ev) => `printf '%s' ${q(JSON.stringify({ hook_event_name: ev, session_id: s.sid, cwd: s.folder, transcript_path: s.transcript, ...(ev === 'SessionStart' ? { source: 'startup', model: 'claude-opus-5-5' } : { prompt: '' }) }))} | ${q(BIN)} hook --assistant claude >/dev/null 2>&1`;
    const script = path.join(WORK, `${id}.sh`);
    fs.writeFileSync(script, [hook('SessionStart'), hook('UserPromptSubmit'), `printf '\\033]0;✳ ${name}\\007'`, ...lines, 'exec sleep 100000'].join('\n') + '\n', { mode: 0o755 });
    const j = JSON.parse(execFileSync(BIN, ['new', '--cwd', s.folder, '--name', name, '--size', '90x30', '--label', 'ravenry.session=claude', '--json', '--', '/bin/sh', script], { env: DENV }).toString());
    return j.id || (j.pane && j.pane.id);
  };
  const variants = PICK.labels.map((l, i) => `--variant ${q(`${l}=${pics[i]}`)} --describe ${q(`${l}=${PICK.says[i]}`)}`).join(' ') + ` --recommended ${q(PICK.rec)} --because ${q(PICK.because)}`;
  // Its screen: a long session's scrollback (the Live screen page's fixture, LIVE_SCREEN), then the pick.
  const scr = path.join(WORK, 'paper-boat-screen.txt');
  fs.writeFileSync(scr, liveScreenText());
  // Once the Desk's other checks are done (claudeOn()), the pane plays Claude Code at its prompt
  // (hub/tools/fake-desk-claude.mjs), logging each line typed into it: a failed check sent back to its worker
  // (docs/CHECKER.md step 5) lands there (boatTyped()).
  const ON = path.join(WORK, 'paper-boat-claude-on'), BSTATE = path.join(WORK, 'paper-boat-claude.json'), BLOG = path.join(WORK, 'paper-boat-typed.log');
  fs.writeFileSync(BSTATE, JSON.stringify({ said: 'The hull follows the slope; the drift test still runs.', drain: true }));
  fs.writeFileSync(BLOG, '');
  pane('paper-boat', 'Tilting the hull', [`cat ${q(scr)}`, `${q(BIN)} pick ${q(PICK.question)} ${variants} --no-wait > ${q(path.join(WORK, 'pick.id'))} 2>&1`,
    `while [ ! -f ${q(ON)} ]; do sleep 0.2; done`, `exec ${q(process.execPath)} ${q(path.join(REPO, 'hub', 'tools', 'fake-desk-claude.mjs'))} ${q(BSTATE)} ${q(BLOG)}`]);
  pane('garden-planner', 'Planting reminders', [
    `${q(BIN)} ask ${q(ASK.question)} ${ASK.options.map((o) => `--option ${q(o)}`).join(' ')} --recommended ${q(ASK.rec)} --because ${q(ASK.because)} --no-wait > ${q(path.join(WORK, 'ask.id'))} 2>&1`,
    `${q(BIN)} approve ${q(APPROVE.command)} --why ${q(APPROVE.why)} --no-wait > ${q(path.join(WORK, 'approve.id'))} 2>&1`,
  ]);
  const want = (st) => {
    const open = (st.checkpoints || []).filter((c) => c.state === 'open');
    return ['pick', 'ask', 'approve'].every((k) => open.some((c) => c.kind === k)) && st.desk && (st.works || []).length >= 4;
  };
  let st = null;
  for (let i = 0; i < 150; i++) { st = await hub.state(); if (want(st)) break; await sleep(200); }
  if (!want(st)) throw new Error(`the Desk's calls did not all arrive: ${JSON.stringify((st.checkpoints || []).map((c) => [c.kind, c.state]))}\n${hub.log().slice(-1500)}`);
  // The proofs (docs/CHECKER.md): checker panes of this check's ravenryd, named by the person, write their records.
  // notes-app in git, for its checker (desk-web-check.mjs); before its proofs, which name its commit.
  const nf = (((await hub.state()).projects || []).find((x) => x.id === 'notes-app') || {}).folder;
  if (nf) checkerRepo(nf, DHOME);
  const proofs = await deskProofs({ hub, sock: null, rd: BIN, env: DENV, tmp: WORK, sleep });
  return {
    hub, url: hub.url, standin, sf, proofs,
    /** This check's ravenryd's environment, for a `ravenry` command run against it (pick-words-check.mjs). */
    env: DENV,
    typed: () => deskTyped(hub, sf),
    /** paper-boat's checker fails its test check again, the k-th time (proofs-fixture.mjs deskProofAgain). */
    again: (k) => deskProofAgain({ tmp: WORK, k, sleep }),
    /** paper-boat's pane plays Claude Code at its prompt from now on; boatReady(): its prompt is drawn and takes keys; boatTyped(): the lines typed into it. */
    claudeOn: () => fs.writeFileSync(ON, '1'),
    boatReady: () => fs.readFileSync(BLOG, 'utf8').split('\n').some((l) => l.trim() === '{"ready":true}'),
    boatTyped: () => fs.readFileSync(BLOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => 'submitted' in x).map((x) => x.submitted),
    /** What this check's own ravenryd recorded as typed into a pane (`ravenry inputs`): [{ text, source }]. */
    inputs: (pane) => JSON.parse(execFileSync(BIN, ['inputs', String(pane).replace(/^ravenry:/, ''), '--json', '--no-start'], { env: DENV }).toString()).inputs || [],
    stop() { hub.stop(); },
  };
}

// ---------------------------------------------------------------- the Live screen's fixture
// paper-boat's pane prints a long session's scrollback before its pick, as
// Claude Code draws it: what the person said, the calls with their output
// (a diff's added and removed lines among them), the session's notes, a web
// address, lines longer than the pane is wide. Made-up words only. The
// board reads its last 200 lines for the Live screen page.
export const LIVE_SCREEN = { rounds: 160, first: 'Tilt the hull so it follows the slope of each wave.', last: 'Round 159: the hull tilts with the wave and the wake follows it.', url: 'https://example.com/boat/notes' };
export function liveScreenText(rounds = LIVE_SCREEN.rounds) {
  const out = [`> ${LIVE_SCREEN.first} Keep the sail upright while the hull leans, and do not let the boat leave the water on the steepest waves of the storm level.`, ''];
  for (let i = 0; i < rounds; i++) {
    out.push(`⏺ Read(src/boat/hull-${i % 12}.js)`, '  ⎿  Read 84 lines', '');
    out.push(`⏺ Update(src/boat/hull-${i % 12}.js)`, `  ⎿  Updated src/boat/hull-${i % 12}.js with 2 additions and 1 removal`,
      `      ${40 + i} -    hull.angle = 0;`, `      ${40 + i} +    hull.angle = wave.slopeAt(boat.x) * TILT;`, `      ${41 + i} +    sail.angle = -hull.angle;`, '');
    out.push(`⏺ Bash(npm test -- boat)`, `  ⎿  ${20 + (i % 5)} tests completed, ${20 + (i % 5)} passed`, '');
    out.push(i === rounds - 1 ? `⏺ ${LIVE_SCREEN.last} Notes at ${LIVE_SCREEN.url}.` : `⏺ Round ${i}: the hull tilts ${(i % 9) + 1} degrees more on the big wave, and the sail stays upright while it leans into the slope of the water.`, '');
  }
  return out.join('\n') + '\n';
}

// ---------------------------------------------------------------- a next step
// chord-lab, working, said what the person does next with `ravenry next`
// (hub/server/sessionnext.mjs, kept in next-steps.json by its surface): the
// phone Desk's Working card says "Then you: " and these words (reported
// 2026-11-30: "Then you: [object Object]", no check had set one). Said now,
// after the last thing the person wrote to it, so the hub keeps it.
export const NEXT_STEP = 'Play the four test chords into the mic';
function nextStep({ HOME }) {
  const s = DESK_SESSIONS.find((x) => x.id === 'chord-lab');
  const MC = path.join(HOME, '.ravenry');
  const sf = JSON.parse(fs.readFileSync(path.join(MC, 'events', s.sid + '.jsonl'), 'utf8').split('\n')[0]).surface_id;
  fs.writeFileSync(path.join(MC, 'next-steps.json'), JSON.stringify({ version: 1, steps: { [sf]: { projectId: s.id, surfaceId: sf, text: NEXT_STEP, at: new Date().toISOString() } } }, null, 2) + '\n', { mode: 0o600 });
}

// ---------------------------------------------------------------- Trace's fixture
// The piece of work ready to accept (weather-widget, "Show the units you
// picked", the Mac Desk's fixture) is what the phone's Trace shows on this
// board (the trace picture A). Its session runs on this Mac here, so the hub
// reads its transcript: its records lose the demo's other machine before
// the board starts.
const WEATHER = 'weather-widget';

/**
 * The weather widget plan's times on the true clock, at any hour and in any
 * time zone. The Mac Desk's fixture writes them as "minutes ago, earlier
 * today, never before 00:01", so in a day's first hour its two Proofs share
 * 00:01 and the Trace's steps lose their edges. Here they are written again
 * as they happened: Started 60 minutes before the board, the Proofs 50 and 35
 * minutes before it, the log's lines with them; the Started line carries the
 * day of its own minute (yesterday, just after midnight), and a later time
 * on another day carries its date too, as the brief's format allows
 * (server/planfmt.mjs timeline reads "14:40" or "2026-11-03 14:40"). `now`
 * is the board's start; the clock is the process's own (its TZ).
 */
export function weatherTimes({ ROOT }, now = Date.now()) {
  const f = path.join(ROOT, WEATHER, 'BRIEF.md');
  const md = fs.readFileSync(f, 'utf8');
  const at = md.indexOf('### Show the units you picked');
  if (at < 0) throw new Error('the weather widget brief has no "Show the units you picked" plan');
  const pad = (x) => String(x).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const started = new Date(now - 60 * 60000);
  // A time on its own minute, said "HH:MM" on the Started day, else with its date.
  const when = (m) => { const d = new Date(now - m * 60000); return ymd(d) === ymd(started) ? hm(d) : `${ymd(d)} ${hm(d)}`; };
  let proof = 0;
  const block = md.slice(at)
    .replace(/Started: \d{4}-\d{2}-\d{2} \d{1,2}:\d{2}\./, `Started: ${ymd(started)} ${hm(started)}.`)
    .replace(/^(\s+- Proof: .*\()[^()]*(\)\s*)$/gm, (_m, a, b) => `${a}${when([50, 35][proof++] ?? 35)}${b}`)
    .replace(/^- [\d: -]+ Started from your words/m, `- ${when(60)} Started from your words`)
    .replace(/^- [\d: -]+ Every done-when check proven/m, `- ${when(35)} Every done-when check proven`);
  if (proof !== 2) throw new Error(`the weather widget brief has ${proof} Proof lines, not 2`);
  fs.writeFileSync(f, md.slice(0, at) + block);
}

function traceLocal({ HOME }) {
  const dir = path.join(HOME, '.ravenry', 'events');
  for (const f of fs.readdirSync(dir)) {
    const file = path.join(dir, f);
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    if (!lines.some((l) => l.includes(`/${WEATHER}"`))) continue;
    fs.writeFileSync(file, lines.map((l) => { if (!l.trim()) return l; const j = JSON.parse(l); delete j.machine; return JSON.stringify(j); }).join('\n'));
  }
}

/** The widget the session looked at: two white tiles on a blue ground, a dark mark for each reading. */
function widgetPng() {
  const W = 320, H = 190;
  const tile = (x, y, x0) => x >= x0 && x < x0 + 130 && y >= 30 && y < 160 && !((x < x0 + 10 || x >= x0 + 120) && (y < 40 || y >= 150));
  return png(W, H, (x, y) => {
    for (const x0 of [18, 172]) {
      if (tile(x, y, x0)) {
        if (x >= x0 + 28 && x < x0 + 102 && y >= 72 && y < 108) return [29, 38, 51];
        if (x >= x0 + 45 && x < x0 + 85 && y >= 126 && y < 136) return [91, 101, 117];
        return [244, 246, 250];
      }
    }
    return [43, 74, 115];
  });
}

/**
 * The weather widget session's work, as its Claude Code transcript holds it:
 * the person's words, then the calls of each step of its plan, each call
 * with what came back (a read's lines, an edit's diff, a run's output, a
 * commit, the picture it looked at), and its last reply. Written once the
 * Desk's other checks are done (its turn ends now, so the board lists it as
 * back to the person). Made-up words only.
 *
 * Its times hang on the minutes of the brief's two Proof lines (weatherTimes
 * writes them, 50 and 35 minutes before the board started, dated when they
 * fall on another day than its start),
 * so the steps' rule (docs/PHONE.md) meets the same edges whatever the
 * clock: the first step's commit 63 s after the start of its Proof's
 * minute, in the next minute; the picture the second step's Proof names
 * looked at exactly on the minute after its Proof's (hh:mm:00.000). Both
 * stay with their step.
 */
export function writeTraceFixture(hub) {
  const file = hub.transcript(WEATHER);
  const cwd = path.join(hub.root, WEATHER);
  const sid = path.basename(file, '.jsonl');
  const shot = widgetPng();
  fs.mkdirSync(path.join(cwd, 'shots'), { recursive: true });
  fs.writeFileSync(path.join(cwd, 'shots', 'widget-units.png'), shot);
  const MIN = 60000;
  // The minutes of the brief's Proof lines, as the board reads them (server/planfmt.mjs timeline: local time, from the Started day).
  const brief = fs.readFileSync(path.join(cwd, 'BRIEF.md'), 'utf8');
  const block = brief.slice(brief.indexOf('### Show the units you picked'));
  const day = /Started: (\d{4}-\d{2}-\d{2}) (\d{1,2}:\d{2})/.exec(block);
  let cur = new Date(`${day[1]}T${day[2].padStart(5, '0')}`);
  // A Proof's time is "HH:MM" on the day of the time before it (the next day when the clock went back), or dated.
  const proofMin = [...block.matchAll(/^\s+- Proof: .*\((?:(\d{4}-\d{2}-\d{2}) )?(\d{1,2}):(\d{2})\)\s*$/gm)].slice(0, 2).map((m) => {
    if (m[1]) { cur = new Date(`${m[1]}T${m[2].padStart(2, '0')}:${m[3]}`); return cur.getTime(); }
    const d = new Date(cur);
    d.setHours(Number(m[2]), Number(m[3]), 0, 0);
    if (d < cur && cur - d > 60000) d.setDate(d.getDate() + 1);
    cur = d;
    return d.getTime();
  });
  // weatherTimes wrote them 15 minutes apart on the true clock, whatever the hour and the zone.
  if (proofMin.length !== 2 || proofMin[1] - proofMin[0] !== 15 * MIN) throw new Error(`the weather widget brief's Proof lines are not 15 minutes apart: ${proofMin.map((t) => new Date(t).toISOString())}`);
  // "now" for the times below: the first Proof's minute was 50 minutes before it.
  const now = proofMin[0] + 50 * MIN;
  const ago = (m) => new Date(Math.round(now - m * MIN)).toISOString();
  const agoOf = (t) => (now - t) / MIN;
  const recs = [];
  let n = 0;
  const base = () => ({ cwd, sessionId: sid, isSidechain: false, uuid: `trace-${++n}` });
  const usage = { input_tokens: 6, cache_creation_input_tokens: 2000, cache_read_input_tokens: 59000, output_tokens: 120 };
  const said = (m, text) => recs.push({ ...base(), type: 'assistant', timestamp: ago(m), message: { model: 'claude-opus-5-5', content: [{ type: 'text', text }], usage } });
  const call = (m, name, input, { content = '', tur = null, err = false, took = 0.1 } = {}) => {
    const id = `toolu_trace_${++n}`;
    recs.push({ ...base(), type: 'assistant', timestamp: ago(m), message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id, name, input }], usage } });
    recs.push({ ...base(), type: 'user', timestamp: ago(m - took), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: err }] }, ...(tur ? { toolUseResult: tur } : {}) });
  };
  const f = (rel) => path.join(cwd, rel);
  const lines = (k, word) => Array.from({ length: k }, (_, i) => `${word} line ${i + 1}`).join('\n');
  const read = (m, rel, k) => { const text = lines(k, path.basename(rel)); call(m, 'Read', { file_path: f(rel) }, { content: text, tur: { type: 'text', file: { filePath: f(rel), content: text, numLines: k, startLine: 1, totalLines: k } } }); };
  const bash = (m, command, out, { err = false, took = 0.3, description = '' } = {}) => call(m, 'Bash', { command, description }, { content: out, err, took, tur: { stdout: out, stderr: '', interrupted: false, isImage: false } });
  const edit = (m, rel, hunk) => call(m, 'Edit', { file_path: f(rel), old_string: 'a', new_string: 'b' }, { content: `The file ${f(rel)} has been updated.`, tur: { filePath: f(rel), oldString: 'a', newString: 'b', structuredPatch: [hunk], userModified: false } });
  const late = ['switch  1  C to F   widget 12 s', 'switch  2  F to C   widget 9 s', 'switch  3  C to F   widget 58 min  LATE', 'switch  4  F to C   widget 14 s', 'switch  5  C to F   widget 61 min  LATE', 'switch  6  F to C   widget 11 s', 'switch  7  C to F   widget 8 s', 'switch  8  F to C   widget 16 s', 'switch  9  C to F   widget 13 s', 'switch 10  F to C   widget 47 min  LATE', '3 of 10 late: the widget waits for its hourly refresh'];
  const onTime = ['switch  1  C to F   widget 6 s', 'switch  2  F to C   widget 4 s', 'switch  3  C to F   widget 41 s', 'switch  4  F to C   widget 7 s', 'switch  5  C to F   widget 5 s', 'switch  6  F to C   widget 9 s', 'switch  7  C to F   widget 3 s', 'switch  8  F to C   widget 6 s', 'switch  9  C to F   widget 8 s', 'switch 10  F to C   widget 5 s', '10 of 10, slowest 41 s'];

  recs.push({ ...base(), type: 'user', timestamp: ago(61), message: { role: 'user', content: 'The widget should show Celsius or Fahrenheit, whatever is set in the app. Done when switching in the app changes the widget within a minute.' } });
  // Do: Read the units setting (its proof 50 minutes ago).
  read(59, 'app/settings/Units.kt', 48);
  call(58.5, 'Grep', { pattern: 'unit', path: f('widget') + '/' }, { content: 'Found 6 files', tur: { mode: 'files_with_matches', numFiles: 6, filenames: ['widget/WeatherWidget.kt', 'widget/Forecast.kt', 'widget/Hourly.kt', 'widget/Format.kt', 'widget/Tile.kt', 'widget/Strings.kt'] } });
  said(58.2, 'The widget formats every temperature in Celsius. I will read the setting once and pass it to the formatter.');
  read(58, 'widget/WeatherWidget.kt', 212);
  edit(56, 'widget/WeatherWidget.kt', { oldStart: 40, oldLines: 8, newStart: 40, newLines: 22, lines: [' fun render(c: Context) {', '-    val t = forecast.now.celsius', '-    label.text = "$t°C"', '-    // Celsius only', '-    tile.update(t)', '+    val units = Units.read(c)', '+    val t = forecast.now.in(units)', '+    label.text = units.format(t)', ...Array.from({ length: 15 }, (_, i) => `+    // the units, line ${i + 1}`), ' }'] });
  call(55, 'Write', { file_path: f('widget/UnitsReceiver.kt'), content: 'x' }, { content: 'File created', tur: { type: 'create', filePath: f('widget/UnitsReceiver.kt'), content: lines(42, 'UnitsReceiver.kt'), structuredPatch: [] } });
  bash(53, './gradlew :widget:test', 'BUILD SUCCESSFUL in 36s\n23 tests completed, 23 passed', { took: 0.6 });
  // The commit 63 s after the start of its Proof's minute: in the next minute.
  bash(agoOf(proofMin[0] + 63000), 'git commit -am "Widget reads the units setting"', '[main 0b2c4d1] Widget reads the units setting\n 2 files changed, 60 insertions(+), 4 deletions(-)');
  // Done when: switching units in the app changes the widget within a minute (proven 35 minutes ago).
  bash(48, './tools/switch-units.sh --times 10', late.join('\n'), { err: true, took: 41 / 60 });
  read(46, 'widget/UnitsReceiver.kt', 42);
  said(45, 'Refresh the widget when the setting changes, not on the hourly tick. The receiver hears the change at once.');
  edit(44, 'widget/UnitsReceiver.kt', { oldStart: 28, oldLines: 6, newStart: 28, newLines: 11, lines: [' class UnitsReceiver : BroadcastReceiver() {', '+    override fun onReceive(c: Context, i: Intent) {', '+        val units = Units.read(c)', '+        WeatherWidget.refreshAll(c, units)', '+    }', '-    // Picked up at the next hourly tick.', '+    // No wait for the hourly tick.', '+    // Each widget on the home screen, at once.', ' }'] });
  bash(42, './gradlew :widget:test', 'BUILD SUCCESSFUL in 38s\n24 tests completed, 24 passed', { took: 0.65 });
  bash(41, 'git commit -am "Refresh the widget when the units change"', '[main 7e91a03] Refresh the widget when the units change\n 1 file changed, 6 insertions(+), 1 deletion(-)');
  bash(38, './tools/switch-units.sh --times 10', onTime.join('\n'), { took: 2 });
  // The picture its Proof names, looked at exactly on the minute after the Proof's.
  call(agoOf(proofMin[1] + MIN), 'Read', { file_path: f('shots/widget-units.png') }, { content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: shot.toString('base64') } }], tur: { type: 'image', file: { base64: '', type: 'image/png', originalSize: shot.length, dimensions: { originalWidth: 320, originalHeight: 190 } } } });
  said(agoOf(proofMin[1] + MIN + 20000), 'Done: the widget follows the units setting, slowest switch 41 s over 10 tries. Two commits on this Mac, nothing pushed.');
  const endM = agoOf(proofMin[1] + MIN + 30000);
  recs.push({ ...base(), type: 'system', subtype: 'turn_duration', durationMs: 27 * MIN, timestamp: ago(endM) });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, recs.map((r) => JSON.stringify(r)).join('\n') + '\n');
  fs.renameSync(tmp, file);
  // Its hook's records say the same: the prompt, then the turn's end.
  const ev = path.join(hub.home, '.ravenry', 'events', `${sid}.jsonl`);
  const { ends_on_question: _q, background_tasks: _b, question: _w, ...last } = JSON.parse(fs.readFileSync(ev, 'utf8').trim().split('\n').pop());
  const hook = (event, m) => JSON.stringify({ ...last, at: ago(m), event, ...(event === 'Stop' ? { ends_on_question: false, background_tasks: 0 } : {}) }) + '\n';
  fs.appendFileSync(ev, hook('UserPromptSubmit', 61) + hook('Stop', endM));
  return { file, calls: recs.filter((r) => r.type === 'assistant' && r.message.content[0].type === 'tool_use').length };
}

/**
 * A long session for timing Trace: `n` calls (reads, searches, edits, runs
 * with 40 lines of output, a commit now and then), with notes and replies
 * between, written over `file` (a session with no plan). Returns its size.
 */
export function writeLongTranscript(file, cwd, n = 4000) {
  const sid = path.basename(file, '.jsonl');
  const MIN = 60000;
  const t0 = Date.now() - (n * 0.2 + 30) * MIN;
  let k = 0, m = 0;
  const at = () => new Date(t0 + (m += 0.2) * MIN).toISOString();
  const out = fs.openSync(file + '.tmp', 'w');
  const put = (r) => fs.writeSync(out, JSON.stringify({ cwd, sessionId: sid, isSidechain: false, uuid: `long-${++k}`, ...r }) + '\n');
  const body = Array.from({ length: 40 }, (_, i) => `case ${i + 1}: the tile draws in ${(i * 7) % 90} ms`).join('\n');
  const file1 = (i) => path.join(cwd, 'src', `part-${i % 120}.js`);
  put({ type: 'user', timestamp: at(), message: { role: 'user', content: 'Make every tile of the map draw in under 50 ms.' } });
  for (let i = 0; i < n; i++) {
    const id = `toolu_long_${i}`;
    const kind = i % 5;
    let input, content, tur;
    if (kind === 0) { input = { file_path: file1(i) }; content = body; tur = { type: 'text', file: { filePath: file1(i), content: body + '\n' + body, numLines: 80, startLine: 1, totalLines: 80 } }; }
    else if (kind === 1) { input = { pattern: `tile${i % 9}`, path: path.join(cwd, 'src') }; content = 'Found 4 files'; tur = { mode: 'files_with_matches', numFiles: 4, filenames: ['src/a.js', 'src/b.js', 'src/c.js', 'src/d.js'] }; }
    else if (kind === 2) { input = { file_path: file1(i), old_string: 'a', new_string: 'b' }; content = 'updated'; tur = { filePath: file1(i), structuredPatch: [{ oldStart: 10, oldLines: 3, newStart: 10, newLines: 4, lines: [' a', '-b', '+c', '+d', ' e'] }], originalFile: body.repeat(20) }; }
    else if (i % 50 === 3) { input = { command: `git commit -am "Faster tiles, round ${i}"` }; content = `[main ${(0x1000000 + i).toString(16).slice(-7)}] Faster tiles, round ${i}`; tur = { stdout: content, stderr: '' }; }
    else { input = { command: 'npm test -- tiles', description: 'Run the tile tests' }; content = `${body}\n${40 + (i % 7)} tests completed, ${40 + (i % 7)} passed`; tur = { stdout: content, stderr: '' }; }
    const name = kind === 0 ? 'Read' : kind === 1 ? 'Grep' : kind === 2 ? 'Edit' : 'Bash';
    if (i % 25 === 0) put({ type: 'assistant', timestamp: at(), message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: `Round ${i}: the slowest tile is next.` }] } });
    put({ type: 'assistant', timestamp: at(), message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id, name, input }], usage: { input_tokens: 5, cache_read_input_tokens: 300000, output_tokens: 40 } } });
    put({ type: 'user', timestamp: at(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: false }] }, toolUseResult: tur });
  }
  put({ type: 'assistant', timestamp: at(), message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Every tile draws in under 50 ms now.' }] } });
  put({ type: 'system', subtype: 'turn_duration', durationMs: 1000, timestamp: at() });
  fs.closeSync(out);
  fs.renameSync(file + '.tmp', file);
  return fs.statSync(file).size;
}

// node tools/desk-board.mjs --hold [seconds]: the board up, its address and a summary of its Desk.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const WORK = runDir('rvdb-');
  const b = await startDeskBoard(WORK);
  const st = await b.hub.state();
  const out = path.join(WORK, 'state.json');
  fs.writeFileSync(out, JSON.stringify(st, null, 2));
  console.log(`board ${b.url} (phone stand-in ${b.standin}); its state in ${out}`);
  if (process.argv.includes('--hold')) await sleep(Number(process.argv[process.argv.indexOf('--hold') + 1]) * 1000 || 600000);
  b.stop();
  process.exit(0);
}
