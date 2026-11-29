// The old session of a hand-off ends once its fresh session has started
// (2026-11-29, the person: "End it now, and from now on end the old session once
// the new one has started"), end to end on a test board (:4668) whose cmux
// is tools/fake-cmux.mjs and whose ps is tools/stub-ps.mjs, with a scratch
// RAVENRY_HOME, fake transcripts and a fake brief. Each old session's
// "process" is a throwaway `sleep` this test starts, listed to the board as
// that session's assistant, so the end is a real SIGTERM to a process of
// this test's own; nothing real is read, signalled or closed.
//
//   A (Claude Code): written; its fresh session opens in another tab of
//     the workspace with the hand-off's prompt, not answered yet -> resumed,
//     the old one stays (the card says it closes once the fresh one has
//     read the hand-off); the fresh one's turn ends while text is typed in
//     the old one's prompt -> still open (the card says why); the prompt
//     holds only Claude's dim suggestion -> the old one is ended (SIGTERM)
//     and its tab closed, the marker says so, a Reopen record is kept, and
//     the card says "Handed off, ended".
//   B: written, the fresh session did not start (resumeError): never ended,
//     the card says it stays open.
//   C: resumed, but its fresh session never takes a turn within
//     MC_FIRST_TURN_MS: kept (oldKeptAt), the card says why.
//   D (Codex): resumed, its fresh session took its turn -> ended too.
//   Restart: a new board on the same home acts on none of them again.
//
// Usage: node tools/handoff-end-e2e.mjs [<shotsDir>]
import { withTestHome } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOTS = process.argv[2] ? path.resolve(process.argv[2]) : null;
const PORT = 4668;
const BASE = `http://127.0.0.1:${PORT}`;
const T = path.join(ROOT, '.tmp', 'handoff-end-e2e');
fs.rmSync(T, { recursive: true, force: true });
const MC = path.join(T, 'mc');
const PROJ = path.join(T, 'proj');
const CLAUDE = path.join(T, 'claude-projects');
for (const d of [MC, PROJ, CLAUDE, path.join(MC, 'events'), path.join(MC, 'handoffs')]) fs.mkdirSync(d, { recursive: true });
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let fails = 0, passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : ''}`); if (ok) passes++; else fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (ms = 0) => new Date(Math.floor((Date.now() + ms) / 1000) * 1000).toISOString();
const line = (r) => JSON.stringify(r) + '\n';

const BRIEF = path.join(PROJ, 'BRIEF.md');
fs.writeFileSync(BRIEF, '# End test\n\nGoal: Prove the old session ends.\n\n## Hand-off\n- 2026-11-29 10:00 The gallery is built; the mockup round is next.\n  - Next step: the mockup.\n');
const RESUME = 'Read the Hand-off section of BRIEF.md and continue from it.';
const PID = 'end-test';

const u = (n) => `0e0d0000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const C = {
  A: { ws: u(1), old: u(11), fresh: u(12), sid: u(101), fsid: u(102), kind: 'claude' },
  B: { ws: u(2), old: u(21), fresh: null, sid: u(201), fsid: null, kind: 'claude' },
  C: { ws: u(3), old: u(31), fresh: u(32), sid: u(301), fsid: u(302), kind: 'claude' },
  D: { ws: u(4), old: u(41), fresh: u(42), sid: u(401), fsid: u(402), kind: 'codex' },
};
const tdir = path.join(CLAUDE, PROJ.replace(/[^A-Za-z0-9-]/g, '-'));
fs.mkdirSync(tdir, { recursive: true });
const tp = (sid) => path.join(tdir, sid + '.jsonl');
const evFile = (sid) => path.join(MC, 'events', sid + '.jsonl');
const ev = (c, sid, sf, event, at, extra = {}) => line({ at, event, session_id: sid, cwd: PROJ, transcript_path: tp(sid), workspace_id: c.ws, surface_id: sf, ...(c.kind === 'codex' ? { assistant: 'codex' } : {}), ...extra });
const turn = (sid, text, reply, at) => [
  { type: 'user', cwd: PROJ, sessionId: sid, message: { role: 'user', content: text }, timestamp: at },
  { type: 'assistant', cwd: PROJ, sessionId: sid, message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: reply }], usage: { input_tokens: 6, cache_creation_input_tokens: 3000, cache_read_input_tokens: 40000, output_tokens: 300 } }, timestamp: at },
].map(line).join('');

// Old sessions: a finished turn that wrote the hand-off, at rest.
const t0 = iso(-10 * 60000), tw = iso(-5 * 60000);
for (const c of Object.values(C)) {
  fs.writeFileSync(tp(c.sid), turn(c.sid, 'Build the gallery.', 'Hand-off written to BRIEF.md.', t0));
  fs.writeFileSync(evFile(c.sid), ev(c, c.sid, c.old, 'SessionStart', t0, { source: 'startup' }) + ev(c, c.sid, c.old, 'UserPromptSubmit', t0) + ev(c, c.sid, c.old, 'Stop', tw, { ends_on_question: false, background_tasks: 0 }));
}
const base = (c) => ({ sessionId: c.sid, cwd: PROJ, folder: PROJ, transcriptPath: tp(c.sid), workspaceId: c.ws, surfaceId: c.old, handoffFile: BRIEF, projectId: PID, pct: 61, threshold: 50, ceiling: 70, queuedAt: t0, writtenAt: tw });
const writeMarker = (c, m) => fs.writeFileSync(path.join(MC, 'handoffs', c.sid + '.json'), JSON.stringify({ ...base(c), ...m }, null, 2));
// A: written; its fresh session opens later in the test.
writeMarker(C.A, { state: 'written', history: [{ state: 'written', at: tw }] });
// B: written, its start failed.
const ERROR = "The fresh session didn't start: the terminal was asking something. Retry, or copy the command.";
writeMarker(C.B, { state: 'written', resumeStartedAt: tw, resumeError: ERROR, resumeCommand: `cd '${PROJ}' && claude '${RESUME}'`, history: [{ state: 'written', at: tw }] });
// C: resumed now on a fresh session that never takes a turn.
const tr = iso(-1000);
writeMarker(C.C, { state: 'written', resumeStartedAt: tr, resumeLaunchedAt: tr, resumeSurfaceId: C.C.fresh, history: [{ state: 'written', at: tw }] });
fs.writeFileSync(tp(C.C.fsid), '');
fs.writeFileSync(evFile(C.C.fsid), ev(C.C, C.C.fsid, C.C.fresh, 'SessionStart', tr, { source: 'startup' }));
// D (Codex): resumed now on a fresh session that took its turn.
writeMarker(C.D, { state: 'resumed', resumedAt: tr, resumeSessionId: C.D.fsid, resumeSurfaceId: C.D.fresh, resumedBy: 'seen', history: [{ state: 'written', at: tw }, { state: 'resumed', at: tr }] });
fs.writeFileSync(tp(C.D.fsid), '');
fs.writeFileSync(evFile(C.D.fsid), ev(C.D, C.D.fsid, C.D.fresh, 'SessionStart', tr, { source: 'startup' }) + ev(C.D, C.D.fsid, C.D.fresh, 'UserPromptSubmit', tr) + ev(C.D, C.D.fsid, C.D.fresh, 'Stop', iso(), { background_tasks: 0 }));

// The old sessions' processes: this test's own `sleep`s, shown to the board
// by the stub ps as each one's assistant in its cmux tab.
const kids = {};
const PS = path.join(T, 'stub-ps.json');
const psList = [];
for (const [k, c] of Object.entries(C)) {
  const child = spawn('sleep', ['600'], { stdio: 'ignore' });
  kids[k] = { child, exit: null };
  child.on('exit', (code, signal) => { kids[k].exit = { code, signal }; });
  psList.push({ pid: child.pid, ppid: process.pid, rssKb: 300000, startedAt: iso(-60000), cwd: PROJ,
    command: c.kind === 'codex' ? `codex resume ${c.sid}` : `claude --resume ${c.sid}`, env: `CMUX_WORKSPACE_ID=${c.ws} CMUX_SURFACE_ID=${c.old}` });
}
fs.writeFileSync(PS, JSON.stringify(psList));
const alive = (k) => kids[k].exit === null;

const RULE = '─'.repeat(99);
const claudeScreen = (body, typed = '') => `⏺ ${body}\n${RULE}\n❯ ${typed}\n${RULE}\n  ⏵⏵ auto mode on (shift+tab to cycle)\n`;
const FAKE = path.join(T, 'fake-cmux.json');
const fixture = {
  closeSurfaces: true,
  workspaces: Object.entries(C).map(([k, c]) => ({ id: c.ws, ref: `workspace:${k}`, title: `End ${k}`, cwd: PROJ, surfaces: [
    { id: c.old, ref: `surface:${k}1`, title: `✳ Old ${k}` }, ...(c.fresh && k !== 'A' ? [{ id: c.fresh, ref: `surface:${k}2`, title: `✳ Fresh ${k}` }] : []),
  ] })),
  screens: Object.fromEntries(Object.entries(C).map(([k, c]) => [c.old, c.kind === 'codex' ? `• Hand-off written to BRIEF.md.\n\n› \n\n  ? for shortcuts\n` : claudeScreen('Hand-off written to BRIEF.md.')])),
  prompts: { [C.A.old]: { body: '⏺ Hand-off written to BRIEF.md.' } },
};
fixture.screens[C.C.fresh] = claudeScreen('Starting...');
fixture.screens[C.D.fresh] = `• Read the hand-off.\n\n› \n`;
const saveFixture = () => fs.writeFileSync(FAKE, JSON.stringify(fixture, null, 2));
saveFixture();
const readFixture = () => JSON.parse(fs.readFileSync(FAKE, 'utf8'));
const closeLog = () => { try { return fs.readFileSync(FAKE + '.close-surface.log', 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)); } catch { return []; } };
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({
  version: 1,
  settings: { autoImport: false, handoffAutoStart: false },
  projects: [{ id: PID, name: 'End test', folder: PROJ, workspaces: Object.values(C).map((c) => c.ws), brief: 'BRIEF.md', waitingOn: null }],
}, null, 2));

const env = {
  ...process.env, RAVENRY_HOME: MC, PORT: String(PORT), MC_NO_EVENTS: '1', MC_REPEATS_AUTO: '0', MC_NO_AUTOSTART: '1',
  MC_CLAUDE_PROJECTS: CLAUDE, MC_PROJECTS_ROOT: path.join(T, 'root'), MC_GLOBAL_CLAUDE_MD: path.join(T, 'CLAUDE.md'), MC_BACKUP_DIR: path.join(T, 'backups'),
  CMUX_BIN: path.join(ROOT, 'tools', 'fake-cmux.mjs'), FAKE_CMUX_STATE: FAKE,
  MC_PS_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), MC_LSOF_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), STUB_PS_STATE: PS,
  MC_CLOSE_ALLOW: Object.values(C).map((c) => c.sid).join(','), MC_FIRST_TURN_MS: '6000',
};
let log = '';
const startBoard = () => {
  const s = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], { env: withTestHome(env), stdio: ['ignore', 'pipe', 'pipe'] });
  s.stdout.on('data', (d) => { log += d; });
  s.stderr.on('data', (d) => { log += d; });
  return s;
};
const stopBoard = (s) => new Promise((r) => { if (s.exitCode !== null) return r(); s.once('exit', r); s.kill(); });
const marker = (c) => { try { return JSON.parse(fs.readFileSync(path.join(MC, 'handoffs', c.sid + '.json'), 'utf8')); } catch { return null; } };
const project = async () => (await (await fetch(BASE + '/api/state')).json()).projects.find((p) => p.id === PID);
const waitFor = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await fn(); if (v) return v; } catch { /* not up yet */ } await sleep(300); } return null; };
const hoOf = async (c) => { const p = await project(); return p ? (p.sessions.find((s) => s.sessionId === c.sid) || {}).handoff || null : null; };

let server = startBoard();
let browser;
const cardText = async (c) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' })).newPage();
  page.on('pageerror', (e) => { console.error('pageerror', e.message); fails++; });
  await page.goto(`${BASE}/?theme=light#${PID}`);
  await page.waitForSelector('#d-sessions .sess');
  if (c) await page.click(`#d-sessions .sess[data-surface="${c.old}"]`).catch(() => null);
  await page.waitForTimeout(600);
  const t = await page.textContent('#d-handoff').catch(() => '');
  return { page, t };
};
try {
  const p0 = await waitFor(async () => { const p = await project(); return p && p.sessions.some((s) => s.sessionId === C.A.sid) ? p : null; });
  check('board up with the old sessions', !!p0, log.slice(-600));
  browser = await chromium.launch({ headless: true });

  // A: its fresh session opens with the hand-off's prompt, no answer yet;
  // after C's start, so A's is the project's newest hand-off.
  await waitFor(() => marker(C.C).state === 'resumed');
  await sleep(1500);
  const tf = iso();
  fs.writeFileSync(tp(C.A.fsid), turn(C.A.fsid, RESUME, 'Reading the hand-off.', tf).split('\n')[0] + '\n');
  fs.writeFileSync(evFile(C.A.fsid), ev(C.A, C.A.fsid, C.A.fresh, 'SessionStart', tf, { source: 'startup' }) + ev(C.A, C.A.fsid, C.A.fresh, 'UserPromptSubmit', tf));
  fixture.workspaces[0].surfaces.push({ id: C.A.fresh, ref: 'surface:A2', title: '✳ Fresh A' });
  fixture.screens[C.A.fresh] = claudeScreen('Reading the hand-off.');
  saveFixture();
  const mA1 = await waitFor(() => (marker(C.A).state === 'resumed' ? marker(C.A) : null));
  check('A: the fresh session is found, the hand-off resumed on it', !!mA1 && mA1.resumeSessionId === C.A.fsid, marker(C.A));
  const hA1 = await waitFor(async () => { const h = await hoOf(C.A); return h && h.oldWaits ? h : null; }, 8000);
  check('A: before its first turn the old one stays, and says it waits for the fresh one', !!hA1 && /once the fresh one has read the hand-off/.test(hA1.oldWaits) && alive('A') && !marker(C.A).oldEndedAt, hA1);

  // Text typed in the old one's prompt, then the fresh one's turn ends.
  fixture.screens[C.A.old] = claudeScreen('Hand-off written to BRIEF.md.', 'wait, one more thing');
  fixture.prompts[C.A.old] = { body: '⏺ Hand-off written to BRIEF.md.', typed: 'wait, one more thing' };
  saveFixture();
  await sleep(2500);
  fs.appendFileSync(tp(C.A.fsid), turn(C.A.fsid, RESUME, 'Read the hand-off. Starting on the mockup.', iso()).split('\n')[1] + '\n');
  fs.appendFileSync(evFile(C.A.fsid), ev(C.A, C.A.fsid, C.A.fresh, 'Stop', iso(), { ends_on_question: false, background_tasks: 0 }));
  const hA2 = await waitFor(async () => { const h = await hoOf(C.A); return h && /text typed/.test(h.oldWaits || '') ? h : null; }, 10000);
  check('A: first turn taken, text typed in the old prompt: it waits and says why', !!hA2 && alive('A') && !marker(C.A).oldEndedAt && !closeLog().some((x) => x.workspace === C.A.ws), hA2 || marker(C.A));
  if (SHOTS) { const { page } = await cardText(C.A); await page.locator('#d-handoff').screenshot({ path: path.join(SHOTS, 'handoff-end-waits-typed.png') }); await page.context().close(); }

  // Only Claude's dim suggestion in the prompt: ended.
  fixture.screens[C.A.old] = claudeScreen('Hand-off written to BRIEF.md.', 'commit the mockup');
  fixture.prompts[C.A.old] = { body: '⏺ Hand-off written to BRIEF.md.', ghost: 'commit the mockup' };
  saveFixture();
  const mA3 = await waitFor(() => (marker(C.A).oldEndedAt ? marker(C.A) : null), 15000);
  await waitFor(() => !alive('A'), 3000);
  check('A: then ended: SIGTERM to its process', !!mA3 && kids.A.exit && kids.A.exit.signal === 'SIGTERM' && mA3.oldEnded && mA3.oldEnded.signals[0] === 'SIGTERM', { m: mA3 && mA3.oldEnded, exit: kids.A.exit });
  check('A: ...its tab closed, and only its tab', JSON.stringify(closeLog().filter((x) => x.workspace === C.A.ws)) === JSON.stringify([{ workspace: C.A.ws, surface: C.A.old }]) && readFixture().workspaces[0].surfaces.some((s) => s.id === C.A.fresh), closeLog());
  check('A: the marker records it once (oldEndingAt then oldEndedAt), the fresh session and its first turn', !!mA3 && mA3.oldEndingAt && mA3.oldEndedAt >= mA3.oldEndingAt && mA3.oldEnded.fresh === C.A.fsid && mA3.oldEnded.turn === 'stop' && mA3.oldEnded.tab === 'closed', mA3);
  check('A: a Reopen record is kept (Sessions, Recently closed)', fs.existsSync(path.join(MC, 'closed', C.A.sid + '.json')));
  const pA = await waitFor(async () => { const p = await project(); return p && !p.sessions.some((s) => s.sessionId === C.A.sid) && p.handoffRecent && p.handoffRecent.oldEndedAt ? p : null; }, 10000);
  check('A: the old session is off the board; the project keeps "handed off, ended"', !!pA && pA.handoffRecent.sessionId === C.A.sid, pA ? pA.handoffRecent : null);
  {
    const { page, t } = await cardText(null);
    await page.click(`#d-sessions .sess[data-surface="${C.A.fresh}"]`).catch(() => null);
    await page.waitForTimeout(600);
    const t2 = await page.textContent('#d-handoff').catch(() => '');
    const tl = await page.textContent('#d-timeline').catch(() => '');
    check('A: the card on the fresh session says "Handed off, ended" and the old one was closed', /Handed off, ended\. A fresh session picked it up from BRIEF\.md at .*and the old one was closed\./.test(t2 || t), (t2 || t).slice(0, 300));
    check('A: the Hand-backs line says the old session was closed', /The old session was closed\./.test(tl), tl.slice(0, 300));
    if (SHOTS) await page.locator('#d-handoff').screenshot({ path: path.join(SHOTS, 'handoff-end-ended.png') });
    await page.context().close();
  }

  // B: its start failed: never ended.
  const hB = await hoOf(C.B);
  check('B: a failed start keeps the old session: alive, tab open, no oldEndedAt', alive('B') && !marker(C.B).oldEndedAt && !marker(C.B).oldEndingAt && !closeLog().some((x) => x.surface === C.B.old) && hB && hB.state === 'written', marker(C.B));
  {
    const { page, t } = await cardText(C.B);
    check('B: the card says this session stays open', t.includes(ERROR) && t.includes('This session stays open.'), t.slice(0, 300));
    if (SHOTS) await page.locator('#d-handoff').screenshot({ path: path.join(SHOTS, 'handoff-end-not-started.png') });
    await page.context().close();
  }

  // C: no first turn within MC_FIRST_TURN_MS (6 s): kept, and said.
  const mC = await waitFor(() => (marker(C.C).oldKeptAt ? marker(C.C) : null), 15000);
  check('C: no first turn in time: kept with why, never signalled', !!mC && /hadn't answered/.test(mC.oldKeptWhy) && !mC.oldEndedAt && !mC.oldEndingAt && alive('C') && !closeLog().some((x) => x.surface === C.C.old), mC);
  {
    const { page, t } = await cardText(C.C);
    check('C: the card says the old session stays open and why', /The old session stays open: the fresh session hadn't answered after 1 minute\./.test(t), t.slice(0, 300));
    if (SHOTS) await page.locator('#d-handoff').screenshot({ path: path.join(SHOTS, 'handoff-end-kept.png') });
    await page.context().close();
  }

  // D (Codex): ended too.
  const mD = await waitFor(() => (marker(C.D).oldEndedAt ? marker(C.D) : null), 10000);
  await waitFor(() => !alive('D'), 3000);
  check('D (Codex): ended once its fresh session took its turn, its tab closed', !!mD && kids.D.exit && kids.D.exit.signal === 'SIGTERM' && closeLog().some((x) => x.surface === C.D.old) && mD.oldEnded.tab === 'closed', { m: mD && mD.oldEnded, exit: kids.D.exit });

  // Restart: a new board on the same home acts on none of them again.
  const before = Object.fromEntries(Object.entries(C).map(([k, c]) => [k, JSON.stringify(marker(c))]));
  const closesBefore = closeLog().length;
  await stopBoard(server);
  server = startBoard();
  await waitFor(async () => { const p = await project(); return p ? p : null; });
  await sleep(8000);
  const after = Object.fromEntries(Object.entries(C).map(([k, c]) => [k, JSON.stringify(marker(c))]));
  check('restart: no marker changed, no tab closed again, B and C still running', Object.keys(C).every((k) => before[k] === after[k]) && closeLog().length === closesBefore && alive('B') && alive('C'),
    { changed: Object.keys(C).filter((k) => before[k] !== after[k]), closes: closeLog().length });
  check('restart: the board still says it for A', !!(await waitFor(async () => { const p = await project(); return p && p.handoffRecent && p.handoffRecent.oldEndedAt; }, 8000)));
} catch (e) {
  console.error('ERROR', e);
  fails++;
} finally {
  if (browser) await browser.close();
  await stopBoard(server);
  for (const k of Object.keys(kids)) if (alive(k)) kids[k].child.kill('SIGKILL');
}
if (fails) console.log(log.split('\n').filter((l) => /hand-off|sessions:|error/i.test(l)).slice(-40).join('\n'));
console.log(`\n${passes} passed, ${fails} failed`);
if (!fails) fs.rmSync(T, { recursive: true, force: true });
process.exit(fails ? 1 : 0);
