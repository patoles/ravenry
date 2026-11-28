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
// approve` of a harmless command. Everything lives in a throwaway HOME in
// the system's temp folder; nothing real is read or touched, and nothing
// opens a window.
import { guardSpawns } from '../../../tools/test-env.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { freePort, phoneEnv } from '../../../hub/tools/as-phone.mjs';
import { startDemoHub } from '../../desktop/tools/demo-hub.mjs';
import { deskPrepare, deskPrompts, deskTyped, DESK_SESSIONS } from '../../macos/scripts/desk-fixture.mjs';

guardSpawns();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
export const BIN = path.resolve(process.env.RAVENRYD || path.join(REPO, 'daemon', 'ravenryd'));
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

export const PICK = { question: 'Which tilt reads best on the big wave?', labels: ['Level', 'Gentle', 'Steep'], tilts: [0, 8, 18], says: ['The hull stays level on the slope.', 'The hull follows half the slope.', 'The hull follows the whole slope.'] };
export const ASK = { question: 'Should the first reminder go out a week before sowing, or on the first frost-free day?', options: ['A week before sowing', 'On the first frost-free day'] };
export const APPROVE = { command: 'true', why: 'Check the calendar builds' };

/**
 * The board, its daemon and the three calls. Returns { hub, url, standin,
 * sf (the fake cmux surfaces by project), stop(), typed() }.
 */
export async function startDeskBoard(WORK) {
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });
  const RT = fs.mkdtempSync(path.join(process.env.RAVENRY_SHORT_TMP || os.tmpdir(), 'rvd-'));
  fs.chmodSync(RT, 0o700);
  const DHOME = path.join(WORK, 'daemon-home');
  fs.mkdirSync(DHOME, { recursive: true });
  const DENV = { HOME: DHOME, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', TERM: 'xterm-256color', RAVENRY_RUNTIME_DIR: RT, RAVENRY_STATE_DIR: path.join(WORK, 'daemon-state') };
  execFileSync(BIN, ['serve', '--detach'], { env: DENV });
  const standin = await freePort();
  const hub = await startDemoHub({
    dir: path.join(WORK, 'board'), port: await freePort(), runtime: RT,
    panes: ['paper-boat', 'garden-planner'], more: DESK_SESSIONS, prepare: (a) => deskPrepare(a),
    env: { MC_NO_EVENTS: '0', RAVENRY_DAEMON_BIN: BIN, RAVENRY_STATE_DIR: path.join(WORK, 'hub-state'), RAVENRY_HUB_NAME: 'MacBook Pro', LANG: 'en_US.UTF-8', ...phoneEnv(standin) },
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
    execFileSync(BIN, ['new', '--cwd', s.folder, '--name', name, '--size', '90x30', '--label', 'ravenry.session=claude', '--', '/bin/sh', script], { env: DENV });
  };
  const variants = PICK.labels.map((l, i) => `--variant ${q(`${l}=${pics[i]}`)} --describe ${q(`${l}=${PICK.says[i]}`)}`).join(' ');
  pane('paper-boat', 'Tilting the hull', [`${q(BIN)} pick ${q(PICK.question)} ${variants} --no-wait > ${q(path.join(WORK, 'pick.id'))} 2>&1`]);
  pane('garden-planner', 'Planting reminders', [
    `${q(BIN)} ask ${q(ASK.question)} ${ASK.options.map((o) => `--option ${q(o)}`).join(' ')} --no-wait > ${q(path.join(WORK, 'ask.id'))} 2>&1`,
    `${q(BIN)} approve ${q(APPROVE.command)} --why ${q(APPROVE.why)} --no-wait > ${q(path.join(WORK, 'approve.id'))} 2>&1`,
  ]);
  const want = (st) => {
    const open = (st.checkpoints || []).filter((c) => c.state === 'open');
    return ['pick', 'ask', 'approve'].every((k) => open.some((c) => c.kind === k)) && st.desk && (st.works || []).length >= 4;
  };
  let st = null;
  for (let i = 0; i < 150; i++) { st = await hub.state(); if (want(st)) break; await sleep(200); }
  if (!want(st)) throw new Error(`the Desk's calls did not all arrive: ${JSON.stringify((st.checkpoints || []).map((c) => [c.kind, c.state]))}\n${hub.log().slice(-1500)}`);
  return {
    hub, url: hub.url, standin, sf,
    typed: () => deskTyped(hub, sf),
    stop() { hub.stop(); },
  };
}

// node tools/desk-board.mjs --hold [seconds]: the board up, its address and a summary of its Desk.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const WORK = path.join(os.tmpdir(), 'ravenry-desk-board');
  const b = await startDeskBoard(WORK);
  const st = await b.hub.state();
  const out = path.join(WORK, 'state.json');
  fs.writeFileSync(out, JSON.stringify(st, null, 2));
  console.log(`board ${b.url} (phone stand-in ${b.standin}); its state in ${out}`);
  if (process.argv.includes('--hold')) await sleep(Number(process.argv[process.argv.indexOf('--hold') + 1]) * 1000 || 600000);
  b.stop();
  process.exit(0);
}
