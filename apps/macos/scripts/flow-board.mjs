// The board the flow check (flowcheck.mjs) and its phone twin
// (apps/phone/tools/flow-web-check.mjs) run on: the person's scale, as
// sidetest.mjs --screen perf builds it (desk-fixture.mjs PERF_SESSIONS: 47
// projects, 21 sessions, ledger-sync's 140 MB transcript, the two working
// sessions writing a step a second, 7 real calls waiting), with everything
// --screen desk adds (garden-planner's Claude in a pane of this check's own
// ravenryd, the sessions that answer what is typed to them, the checker, Talk's
// lead, the recommended ask and pick, the usage meter), never on the person's
// hub or daemon. Nothing here ever sends the hub a state to help the app draw:
// the hub's states are the ones a real board makes (the steps the working
// sessions write, the calls, what the app itself does).
//
//   const b = await startFlowBoard({ APP, tmp });   b.hub, b.sock, b.env, b.appEnv, b.stop()
//
// `real` (flowcheck.mjs --real): the same board with the person's own content where the timing flows read it, from
// read-only copies (his files are only read, never written; his hub is never asked): the transcripts of his longest
// live sessions take the place of the three sessions the timing flows open (garden-planner's chat open beside the
// Desk at launch, jump-game's call card, reel-maker's chat box), each one's lines as his session wrote them (only its
// session id and folder named as the fixture's, so the board takes it for that session), the fixture's own last
// turn after them; and his Ravenry state files the board reads beside them (decisions, the checkpoints' record,
// ideas, next steps).
import fs from 'node:fs';
import readline from 'node:readline';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { startDemoHub, freePort } from '../../desktop/tools/demo-hub.mjs';
import { deskPrepare, deskStandIn, deskWorker, deskRecommended, deskUsage, deskPrompts, deskReact, DESK_QUIET, DESK_SESSIONS, PERF_SESSIONS, perfPrepare, perfCalls, perfTick, REC_ASK, REC_PICK } from './desk-fixture.mjs';
import { checkerStandIn, checkerRepo } from './checker-fixture.mjs';
import { talkStandIn } from './talk-fixture.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sq = (x) => `'${String(x).replace(/'/g, `'\\''`)}'`;
const hookLine = (bin, S, ev, sid = S.sid) => `printf '%s' ${sq(JSON.stringify({ hook_event_name: ev, session_id: sid, cwd: S.folder, transcript_path: S.transcript, ...(ev === 'SessionStart' ? { source: 'startup', model: 'claude-opus-5-5' } : { prompt: '' }) }))} | ${sq(bin)} hook --assistant claude >/dev/null 2>&1`;

/** The person's longest live transcripts: written to in the last `minutes`, the biggest first (subagents' aside). */
export function liveTranscripts(home, n = 3, minutes = 180) {
  const root = path.join(home, '.claude', 'projects');
  const out = [];
  for (const d of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    const dir = path.join(root, d);
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const f of names) {
      if (!f.endsWith('.jsonl')) continue;
      try { const st = fs.statSync(path.join(dir, f)); if (st.isFile() && Date.now() - st.mtimeMs < minutes * 60000) out.push({ file: path.join(dir, f), size: st.size }); } catch { /* gone */ }
    }
  }
  return out.sort((a, b) => b.size - a.size).slice(0, n);
}

/** `src` copied over `dst` line by line, its session id and folder named as `dst`'s session's, then `dst`'s own lines. */
async function takeTranscript(src, dst) {
  const own = fs.readFileSync(dst, 'utf8');
  const head = JSON.parse(own.split('\n').find((l) => l.includes('"cwd"')) || own.split('\n')[0]);
  const sid = path.basename(src, '.jsonl');
  let cwd = null;
  const out = fs.createWriteStream(dst + '.real');
  const rl = readline.createInterface({ input: fs.createReadStream(src), crlfDelay: Infinity });
  for await (let line of rl) {
    if (!cwd) { const m = line.match(/"cwd":("(?:[^"\\]|\\.)*")/); if (m) cwd = m[1]; }
    line = line.split(`"sessionId":"${sid}"`).join(`"sessionId":"${head.sessionId}"`);
    if (cwd) line = line.split(`"cwd":${cwd}`).join(`"cwd":${JSON.stringify(head.cwd)}`);
    if (!out.write(line + '\n')) await new Promise((r) => out.once('drain', r));
  }
  out.write(own);
  await new Promise((r) => out.end(r));
  fs.renameSync(dst + '.real', dst);
  return { from: src, bytes: fs.statSync(dst).size };
}

/** `hubDir`: the hub the board runs (the package's own, Contents/Resources/hub, by default); `hubEnv`: more of its environment (the phone check's stand-in port). */
export async function startFlowBoard({ APP, tmp, hubDir = null, hubEnv = {}, real = null, log = () => {} }) {
  const RD = path.join(APP, 'Contents', 'MacOS', 'ravenryd');
  const user = path.join(tmp, 'user'), run = path.join(tmp, 'run'), state = path.join(tmp, 'state');
  for (const d of [user, run, state]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(user, '.zshrc'), "PROMPT='~ > '\n");
  fs.writeFileSync(path.join(user, '.zshenv'), 'skip_global_compinit=1\n');
  // Every Desk card as the person gets it: Seen, still waiting on (no RAVENRY_MAC_SEEN_OFF).
  const env = { HOME: user, PATH: '/usr/bin:/bin', SHELL: '/bin/zsh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: run, RAVENRY_STATE_DIR: state, RAVENRY_DESKTOP_DATA: path.join(tmp, 'desktop') };
  // Open on: Desk, the default on his Mac (off every screen the app keeps the old board unless the file says so,
  // DeskBoard.swift openOnWhere).
  fs.mkdirSync(env.RAVENRY_DESKTOP_DATA, { recursive: true });
  fs.writeFileSync(path.join(env.RAVENRY_DESKTOP_DATA, 'settings.json'), JSON.stringify({ version: 1, openOn: 'desk' }));
  const kids = [];
  const daemon = spawn(RD, ['serve'], { env, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'daemon.log'), 'w')] });
  kids.push(daemon);
  let sock = null;
  const found = () => { const f = fs.readdirSync(run).find((n) => /^ravenryd-.+\.sock$/.test(n)); return f ? path.join(run, f) : null; };
  for (let i = 0; !(sock = found()); i++) { if (i > 200) throw new Error('flow board: the daemon did not start'); await sleep(50); }
  log(`daemon ${sock}`);

  const CK = checkerStandIn(tmp, RD);
  const TALK = talkStandIn(tmp);
  const W = deskWorker(tmp, RD);
  const REC = deskRecommended({ tmp, rd: RD, sock, env });
  const USE = deskUsage(tmp);
  const port = await freePort();
  const pkgHub = path.join(APP, 'Contents', 'Resources', 'hub');
  const hub = await startDemoHub({
    dir: path.join(tmp, 'hub'), port, ...(hubDir || fs.existsSync(path.join(pkgHub, 'server', 'index.mjs')) ? { hubDir: hubDir || pkgHub } : {}),
    plan: false, ideas: true, runtime: run, panes: ['garden-planner'], more: [...DESK_SESSIONS, ...PERF_SESSIONS],
    extra: [{ id: 'old-notes', name: 'old-notes' }, ...DESK_QUIET],
    settings: { launchCommand: W.sh },
    env: { RAVENRY_SSH: '/usr/bin/false', MC_NO_EVENTS: '0', RAVENRY_DAEMON_BIN: RD, ...CK.env, ...TALK.env, ...USE.env, ...hubEnv },
    prepare: async (a) => {
      deskPrepare(a); USE.prepare(a); perfPrepare(a);
      if (!real) return;
      // His content, copied: his longest live transcripts in the sessions the timing flows open, his state files.
      const into = ['garden-planner', 'jump-game', 'reel-maker'];
      for (let i = 0; i < Math.min(into.length, real.transcripts.length); i++) {
        const dir = path.join(a.HOME, '.claude', 'projects', path.join(a.ROOT, into[i]).replace(/[^A-Za-z0-9-]/g, '-'));
        const f = fs.readdirSync(dir).find((n) => n.endsWith('.jsonl'));
        const r = await takeTranscript(real.transcripts[i].file, path.join(dir, f));
        log(`real: ${into[i]} has a live transcript of ${Math.round(r.bytes / 1e6)} MB`);
      }
      for (const f of ['decisions.json', 'checkpoints.json', 'ideas.json', 'next-steps.json']) {
        const from = path.join(real.state, f);
        if (fs.existsSync(from)) { fs.copyFileSync(from, path.join(a.MC, f)); fs.chmodSync(path.join(a.MC, f), 0o600); }
      }
    },
  });
  log(`hub ${hub.url}`);
  // The sessions typed to play Claude's prompt and answer with a turn of their own (as --screen desk and bang).
  const prompts = deskPrompts(hub);
  const reactStop = deskReact(hub);
  // garden-planner's Claude in a pane of this check's daemon, at its prompt.
  const R = await deskStandIn({ hub, sock, rd: RD, env, tmp, hookLine, sleep });
  { const st = await hub.state(); const f = ((st.projects || []).find((x) => x.id === 'notes-app') || {}).folder; if (f) checkerRepo(f, user); }
  // Seven calls waiting, and the recommended ask and pick (the recommended mark, picture B).
  const calls = perfCalls({ tmp, rd: RD, sock, env, root: hub.root });
  REC.start('ask');
  REC.start('pick');
  // The working sessions write a step every second, as Claude Code does while it works.
  let n = 0;
  const tick = setInterval(() => { try { perfTick(hub, n++); } catch { /* a transcript being moved */ } }, 1000);
  // The person typed to garden-planner's session in its terminal tab just before the launch (the hub's openOn): the
  // relaunch of 2026-12-02 opened on that tab, and 0.1.125 opened the console at launch.
  const g = hub.sessions?.['garden-planner'];
  if (g?.transcript) fs.appendFileSync(g.transcript, JSON.stringify({ type: 'user', cwd: g.folder, sessionId: g.sid, timestamp: new Date().toISOString(), message: { role: 'user', content: 'Go on.' } }) + '\n');
  // At scale before the app starts: 47 projects, 21 and more sessions, the calls.
  let st = null;
  for (let i = 0; i < 240; i++) {
    st = await hub.state().catch(() => null);
    const cps = (st?.checkpoints || []).filter((c) => c.state === 'open').length;
    if (st && (st.projects || []).length >= 45 && cps >= 9) break;
    await sleep(500);
  }
  const sessions = (st?.projects || []).reduce((k, p) => k + (p.sessions || []).length, 0);
  log(`board: ${(st?.projects || []).length} projects, ${sessions} sessions, ${(st?.checkpoints || []).filter((c) => c.state === 'open').length} calls`);
  // RAVENRY_MAC_PERF_LOG=FILE: where each press's time goes, by phase (EventLog.swift PerfTrace), kept past the run.
  const appEnv = { ...env, RAVENRY_HUB_URL: hub.url, RAVENRY_MAC_HUB_HOME: hub.home, RAVENRY_MAC_EVENTS_LOG: path.join(tmp, 'events.log'),
    ...(process.env.RAVENRY_MAC_PERF_LOG ? { RAVENRY_MAC_PERF_LOG: process.env.RAVENRY_MAC_PERF_LOG } : {}) };
  return {
    hub, sock, env, appEnv, RD, standIn: R, prompts, REC, REC_ASK, REC_PICK, worker: W,
    scale: { projects: (st?.projects || []).length, sessions, calls: (st?.checkpoints || []).filter((c) => c.state === 'open').length },
    stop() {
      clearInterval(tick);
      try { reactStop?.(); } catch { /* none */ }
      try { calls.stop(); } catch { /* gone */ }
      try { REC.stop?.(); } catch { /* gone */ }
      try { hub.stop(); } catch { /* gone */ }
      for (const k of kids) { try { k.kill(); } catch { /* gone */ } }
      // Whatever was started for this board (the stand-ins in its panes, the asks) goes too: every process whose
      // command line names its folder.
      try {
        for (const line of execFileSync('/bin/ps', ['-A', '-o', 'pid=,command='], { encoding: 'utf8' }).split('\n')) {
          const m = line.trim().match(/^(\d+) (.*)$/);
          if (m && m[2].includes(tmp) && Number(m[1]) !== process.pid) { try { process.kill(Number(m[1]), 'SIGTERM'); } catch { /* gone */ } }
        }
      } catch { /* none */ }
    },
  };
}
