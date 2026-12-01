// The calls of the seen checks (the seen-cards picture B): on
// worker-fixture.mjs's board, a worker on cards whose stand-in claude asks a
// permission (chord-lab, asked first), then a real `ravenry pick` (song-book,
// three pictures, Diagram recommended) and a real `ravenry ask` (map-sketch,
// its question longer than a phone's line), each from a pane of the board's
// own ravenryd in its project's folder, each waiting for its answer and
// writing it to a file. NEW_CALLS.make adds two more later: an ask
// (tide-tables) and an approve (bike-shop). For the phone's
// apps/phone/tools/seen-web-check.mjs and the Mac's
// apps/macos/scripts/seencheck.mjs. Never a model run.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { until } from './worker-fixture.mjs';

const q = (x) => `'${String(x).replace(/'/g, "'\\''")}'`;

/** A 320 x 200 dark PNG of a readout: `kind` 0 a framed name, 1 six strings, 2 a staff. */
function readoutPng(kind) {
  const W = 320, H = 200;
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (W * 3 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      let c = [16, 16, 18];
      if (kind === 0 && ((Math.abs(y - 60) < 2 || Math.abs(y - 140) < 2) && x > 40 && x < 280 || (Math.abs(x - 40) < 2 || Math.abs(x - 280) < 2) && y > 60 && y < 140)) c = [220, 220, 224];
      if (kind === 0 && y > 88 && y < 112 && x > 120 && x < 200 && (x % 16) < 10) c = [255, 159, 10];
      if (kind === 1 && [40, 64, 88, 112, 136, 160].some((s) => Math.abs(y - s) < 2) && x > 40 && x < 280) c = [220, 220, 224];
      if (kind === 1 && [[40, 160], [64, 130], [88, 160], [112, 190], [136, 220]].some(([s, f]) => (y - s) ** 2 + (x - f) ** 2 < 70)) c = [10, 132, 255];
      if (kind === 2 && [60, 80, 100, 120, 140].some((s) => Math.abs(y - s) < 1.5) && x > 30 && x < 290) c = [200, 200, 204];
      if (kind === 2 && [[130, 90], [110, 160], [90, 230]].some(([s, f]) => ((y - s) / 9) ** 2 + ((x - f) / 12) ** 2 < 1)) c = [255, 159, 10];
      raw.set(c, y * (W * 3 + 1) + 1 + x * 3);
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export const PICK = { question: 'Which chord readout?', labels: ['Letters', 'Diagram', 'Staff'], says: ['The chord name in big letters', 'Six strings, the frets lit', 'The notes on a staff'], rec: 'Diagram', because: 'Six strings read at a glance with a guitar in your hands' };
export const ASK = { question: 'A chord it cannot name: what should the readout show?', options: ['The notes it hears', 'A question mark', 'The nearest chord'], rec: 'A', because: 'It never names a chord wrong, and you still see what it heard' };

/** A pane of the board's ravenryd in a project's folder, running `lines`, then a shell that idles. Returns its id. */
function pane(B, T, project, name, lines) {
  const folder = path.join(B.home, 'Projects', project);
  const script = path.join(T, `seen-${project}.sh`);
  // A Claude Code session of its project, as the board reads one: it reports through the hook, its title its topic.
  const sid = `seen-${project}-${Date.now().toString(36)}`;
  const transcript = path.join(B.home, '.claude', 'projects', `-seen-${project}`, `${sid}.jsonl`);
  fs.mkdirSync(path.dirname(transcript), { recursive: true });
  fs.writeFileSync(transcript, '');
  const hook = (ev) => `printf '%s' ${q(JSON.stringify({ hook_event_name: ev, session_id: sid, cwd: folder, transcript_path: transcript, ...(ev === 'SessionStart' ? { source: 'startup', model: 'claude-opus-5-5' } : { prompt: '' }) }))} | ${q(B.bin)} hook --assistant claude >/dev/null 2>&1`;
  fs.writeFileSync(script, [hook('SessionStart'), hook('UserPromptSubmit'), `printf '\\033]0;✳ ${name}\\007'`, ...lines, 'exec sleep 100000'].join('\n') + '\n', { mode: 0o755 });
  const j = JSON.parse(execFileSync(B.bin, ['new', '--cwd', folder, '--name', name, '--size', '90x30', '--label', 'ravenry.session=claude', '--json', '--', '/bin/sh', script], { env: B.denv }).toString());
  return j.id || (j.pane && j.pane.id);
}
const open = async (B, kind, title) => until(async () => (await B.cards()).find((c) => c.kind === kind && c.state === 'open' && c.title === title), 25000);

/**
 * The three calls, the oldest first: the worker's permission, the pick, the
 * ask. Returns { permission, pick, ask, pickOut, askOut, panes, stop() }.
 */
export async function seenBoardCalls(B, T) {
  const started = B.cli(['work', 'start', '--stream', 'Chord']);
  if (started.code !== 0) throw new Error(`work start: ${started.out}`);
  const permission = await until(async () => (await B.cards()).find((c) => c.kind === 'permission' && c.state === 'open'), 25000);
  // A second apart, so each was asked after the one before.
  await new Promise((r) => setTimeout(r, 1100));
  const pics = PICK.labels.map((l, i) => { const f = path.join(T, `readout-${i}.png`); fs.writeFileSync(f, readoutPng(i)); return f; });
  const pickOut = path.join(T, 'pick.out');
  const variants = PICK.labels.map((l, i) => `--variant ${q(`${l}=${pics[i]}`)} --describe ${q(`${l}=${PICK.says[i]}`)}`).join(' ') + ` --recommended ${q(PICK.rec)} --because ${q(PICK.because)}`;
  const panes = [pane(B, T, 'song-book', 'Chord readout', [`${q(B.bin)} pick ${q(PICK.question)} ${variants} > ${q(pickOut)} 2>&1`])];
  const pick = await open(B, 'pick', PICK.question);
  await new Promise((r) => setTimeout(r, 1100));
  const askOut = path.join(T, 'ask.out');
  panes.push(pane(B, T, 'map-sketch', 'Readout words', [`${q(B.bin)} ask ${q(ASK.question)} ${ASK.options.map((o) => `--option ${q(o)}`).join(' ')} --recommended ${q(ASK.rec)} --because ${q(ASK.because)} > ${q(askOut)} 2>&1`]));
  const ask = await open(B, 'ask', ASK.question);
  return { permission, pick, ask, pickOut, askOut, panes, stop() {} };
}

/** The two calls that come after the person saw the first three: an ask and an approve. */
export const NEW_CALLS = {
  longAsk: ASK.question,
  ask: { question: 'Sync on mobile data too, or only on Wi-Fi?', options: ['Only on Wi-Fi', 'Settings anywhere, files on Wi-Fi', 'Everything, everywhere'], rec: 'B', because: 'Your settings stay in step and your data plan is spared' },
  approve: { command: 'true', why: 'Check the tide tables build' },
  async make(B, T) {
    const a = NEW_CALLS.ask;
    pane(B, T, 'tide-tables', 'Sync settings', [`${q(B.bin)} ask ${q(a.question)} ${a.options.map((o) => `--option ${q(o)}`).join(' ')} --recommended ${q(a.rec)} --because ${q(a.because)} > ${q(path.join(T, 'ask2.out'))} 2>&1`]);
    const ask = await open(B, 'ask', a.question);
    await new Promise((r) => setTimeout(r, 1100));
    pane(B, T, 'bike-shop', 'Tide build', [`${q(B.bin)} approve ${q(NEW_CALLS.approve.command)} --why ${q(NEW_CALLS.approve.why)} > ${q(path.join(T, 'approve.out'))} 2>&1`]);
    const approve = await until(async () => (await B.cards()).find((c) => c.kind === 'approve' && c.state === 'open'), 25000);
    return [ask, approve].filter(Boolean);
  },
};
