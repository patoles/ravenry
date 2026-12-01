#!/usr/bin/env node
// Workers on cards when something goes wrong (docs/WORKERS.md section 8,
// phase 3 step 6), end to end on the stand-ins, never a model run: each
// stand-in says it as its real CLI does (read in their own code and schema,
// measured where it could be without touching the person's login).
//
//   - the tested versions (server/workercompat.mjs): tested, untested (runs,
//     said once), Codex's schema and OpenCode's /doc read for what the runner
//     needs, ACP's protocolVersion;
//   - the words of every failure call (server/cpwords.mjs callWords);
//   - the runner alone: a Codex version whose schema lacks turn/steer, an
//     OpenCode server whose /doc lacks prompt_async, an agy that speaks ACP 2:
//     each moves the work to its terminal before anything is sent;
//   - then a real ravenryd and a board on scratch data, for each of Claude
//     Code, Codex, OpenCode and Antigravity CLI in turn, on a version newer
//     than the one tried:
//       its untested version is a call on the Desk, once, never an alert;
//       OK keeps it from coming again for that version;
//       a turn gone quiet is a call (stuck: what it last did, Stop, Wait, Open
//       in terminal), Wait asks again later, Stop ends the turn; a command
//       running long is never stuck;
//       its plan's limit is a call with its own reset time; Go on at that
//       time sends the words that pick it up once it has passed (OpenCode,
//       which tries again by itself: Let it wait, and it goes on);
//       signed out, a call: Open its terminal to sign in runs its own sign-in in
//       its pane (claude auth login, codex login, opencode providers login,
//       agy acp --login), the person signs in there, and it goes back to
//       cards with their last words sent again;
//       a request it does not know (its stream changed): the work moves to
//       its terminal on the same session and the call says why; Try cards
//       again hands it back; Claude Code's lines that are not JSON do the
//       same;
//     and Codex's MCP forms: one that maps is its question cards, its
//     content back as the form takes it; one that does not (a link to open)
//     is a call: Decline, and it goes on without it.
//
// Usage: [RAVENRYD_BIN=../daemon/ravenryd] node tools/worker-failure-test.mjs [claude|codex|opencode|antigravity ...]
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startWorkerBoard, until } from './worker-fixture.mjs';
import { compatOf, compareVersions, codexGaps, opencodeGaps, schemaMethods, TESTED } from '../server/workercompat.mjs';
import { callWords, wordsOf } from '../server/cpwords.mjs';
import { resetFrom } from '../server/workeracp.mjs';
import { mcpQuestions, limitReset } from '../server/workercodex.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FIX = path.join(ROOT, 'tools', 'fixtures', 'workers');
const BIN = path.resolve(process.env.RAVENRYD_BIN || path.join(ROOT, '..', 'daemon', 'ravenryd'));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'worker-failure-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1500)}`); if (!ok) fails++; };
process.on('SIGINT', () => process.exit(130));
const ONLY = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode', antigravity: 'Antigravity CLI' };
const NEWER = { claude: '2.1.400', codex: '0.170.0', opencode: '1.20.0', antigravity: '1.6.0' };

// ------------------------------------------------------------ the tested versions

{
  check('tested versions: the table names each CLI as measured', TESTED.claude.cli.includes('2.1.332') && TESTED.codex.cli.includes('0.166.0') && TESTED.opencode.cli.includes('1.19.6') && TESTED.antigravity.cli.includes('1.5.20') && TESTED.antigravity.acp === 1 && TESTED.opencode.doc === '1.0.0');
  const a = compatOf('claude', '2.1.334 (Claude Code)');
  const b = compatOf('codex', 'codex-cli 0.166.0');
  check('a version not in the table runs, untested, newer than the one tried; one in it is tested; none said is unknown', a.status === 'untested' && a.version === '2.1.334' && a.tested === '2.1.333' && compatOf('claude', '2.1.333').status === 'tested' && a.newer && b.status === 'tested' && compatOf('opencode', null).status === 'unknown', JSON.stringify({ a, b }));
  check('versions compare part by part', compareVersions('0.166.0', '0.170.0') < 0 && compareVersions('2.1.333', '2.1.332') > 0 && compareVersions('1.5.20', '1.5.20') === 0 && compareVersions('1.10.0', '1.9.9') > 0);
  const cm = JSON.parse(fs.readFileSync(path.join(FIX, 'codex-schema-methods.json'), 'utf8'));
  check('Codex 0.166.0\'s schema (as recorded) offers all the runner needs', codexGaps(cm).length === 0 && cm.ClientRequest.length === 106 && cm.ServerRequest.length === 10 && cm.ServerNotification.length === 85, codexGaps(cm));
  const files = { ClientRequest: { oneOf: cm.ClientRequest.filter((m) => m !== 'turn/steer').map((m) => ({ properties: { method: { enum: [m] } } })) }, ServerRequest: { oneOf: cm.ServerRequest.map((m) => ({ properties: { method: { enum: [m] } } })) }, ServerNotification: { oneOf: cm.ServerNotification.map((m) => ({ properties: { method: { enum: [m] } } })) } };
  check('a schema without turn/steer is a gap', JSON.stringify(codexGaps(schemaMethods(files))) === '["turn/steer"]', codexGaps(schemaMethods(files)));
  const doc = JSON.parse(fs.readFileSync(path.join(FIX, 'opencode-doc.json'), 'utf8'));
  const { ['/session/{sessionID}/abort']: _gone, ...less } = doc.paths;
  check('OpenCode 1.19.6\'s /doc (as recorded) offers every route the runner calls; one without abort is a gap', opencodeGaps(doc).length === 0 && JSON.stringify(opencodeGaps({ ...doc, paths: less })) === '["POST /session/{sessionID}/abort"]', opencodeGaps(doc));
  const now = Date.parse('2026-12-01T10:00:00Z');
  check('its quota\'s reset from its own words ("reset after 1h2m3s", "retry in 23.4s"), none when it does not say', resetFrom('Your quota will reset after 1h2m3s.', now) === new Date(now + 3723000).toISOString() && resetFrom('Please retry in 23.4s', now) === new Date(now + 23400).toISOString() && resetFrom('RESOURCE_EXHAUSTED', now) === null);
  check('Codex\'s reset: the window at its limit', limitReset({ kind: 'codex', primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: 1796184000 }, secondary: { usedPercent: 30, windowDurationMins: 10080, resetsAt: 1796600000 } }).resetsAt === new Date(1796184000 * 1000).toISOString());
  const form = mcpQuestions({ mode: 'form', message: 'Which team?', requestedSchema: { type: 'object', properties: { team: { type: 'string', title: 'Team', oneOf: [{ const: 'eng', title: 'Engineering' }] }, urgent: { type: 'boolean', title: 'Urgent?' } } } });
  check('an MCP form of choices and a yes or no maps to questions; a link (url mode) and a nested form do not', !!form && form.length === 2 && form[0].options[0].label === 'Engineering' && form[1].options.map((o) => o.label).join() === 'Yes,No' && mcpQuestions({ mode: 'url', url: 'https://x' }) === null && mcpQuestions({ mode: 'form', requestedSchema: { type: 'object', properties: { a: { type: 'object' } } } }) === null);
  // The words of each call, as the Desk shows them.
  const cw = (call, assistant = 'claude') => callWords({ assistant, call });
  const s1 = cw({ type: 'stuck', mins: 10, waitMins: 10, last: 'Running npm test' });
  check('stuck: "Claude Code seems stuck", for how long, what it last did, Stop the turn (blue), Wait 10 more minutes, Open in terminal', s1.lead === 'Claude Code seems stuck' && s1.title === 'No word from it for 10 min' && s1.command === 'Running npm test' && s1.options.map((o) => `${o.act}:${o.label}`).join('|') === 'stop:Stop the turn|wait:Wait 10 more minutes|terminal:Open in terminal' && s1.options[0].look === 'pri', JSON.stringify(s1));
  const l1 = cw({ type: 'limit', resetsAt: '2026-12-01T17:30:00Z', window: 'five_hour', words: 'You\'ve hit your session limit · resets 6:30pm' });
  check('limit: "Claude Code is out of usage", until its reset, its own words, Go on at its reset (blue), Open in terminal, Leave it stopped', l1.lead === 'Claude Code is out of usage' && l1.title === 'Out of Claude Code usage until {reset}' && l1.where === 'Its own words · its 5-hour limit' && l1.options.map((o) => o.act).join() === 'goon,terminal,dismiss' && l1.options[0].label === 'Go on at {reset}' && l1.resetsAt === '2026-12-01T17:30:00Z', JSON.stringify(l1));
  check('limit with no reset said: Try again now; OpenCode trying again by itself: Let it wait', cw({ type: 'limit' }).options[0].act === 'retry' && cw({ type: 'limit', retrying: true, resetsAt: 'x' }, 'opencode').options.map((o) => o.act).join() === 'dismiss,stop,terminal');
  const g1 = cw({ type: 'signin', words: 'Not logged in · Please run /login', command: 'claude auth login' });
  check('sign-in: "Claude Code is signed out", Sign Claude Code in again, Open its terminal to sign in (its own command named), Try again; Ravenry never sees it', g1.lead === 'Claude Code is signed out' && g1.title === 'Sign Claude Code in again' && /Runs claude auth login in its pane/.test(g1.options[0].sub) && g1.options.map((o) => o.act).join() === 'signin,retry' && /never sees it/.test(g1.own.text), JSON.stringify(g1));
  const f1 = cw({ type: 'fallback', version: '0.170.0', what: 'a request it calls item/tool/requestHumanReview' }, 'codex');
  check('fallback: "Codex moved to its terminal", Codex 0.170.0 changed how it talks to Ravenry, what it did not understand, Open its terminal, Try cards again, OK', f1.lead === 'Codex moved to its terminal' && f1.title === 'Codex 0.170.0 changed how it talks to Ravenry' && f1.options.map((o) => o.act).join() === 'show,cards,dismiss', JSON.stringify(f1));
  const u1 = cw({ type: 'untested', version: '1.6.0', tested: '1.5.20' }, 'antigravity');
  check('untested: "Antigravity CLI is a newer version", runs on cards untested, the version tried, OK (not said again for it)', u1.lead === 'Antigravity CLI is a newer version' && u1.title === 'Antigravity CLI 1.6.0 runs on cards untested' && u1.command === 'Antigravity CLI 1.5.20' && u1.options[0].sub === 'Not said again for 1.6.0', JSON.stringify(u1));
  const after = wordsOf({ kind: 'call', state: 'answered', assistant: 'claude', title: 'x', call: { type: 'stuck' }, answer: { act: 'wait', at: '2026-12-01T10:00:00Z', by: 'phone' } }).after;
  check('a call answered says what was chosen', after.head === 'Waiting' && after.text === 'You chose it {where}.', JSON.stringify(after));
}

// ------------------------------------------------------------ the runner alone: its stream changed before anything was sent

async function solo(assistant, env, prompt = 'Say hello') {
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvfl-'));
  const W = path.join(T, `solo-${assistant}-${crypto.randomBytes(3).toString('hex')}`);
  fs.mkdirSync(W, { recursive: true });
  const FAKE = { codex: 'fake-codex-app-server.mjs', opencode: 'fake-opencode.mjs', antigravity: 'fake-agy.mjs' }[assistant];
  const PFX = { codex: 'FAKE_CODEX', opencode: 'FAKE_OPENCODE', antigravity: 'FAKE_AGY' }[assistant];
  const LOG = path.join(W, 'fake.jsonl');
  const bin = path.join(W, assistant);
  const own = Object.entries(env).map(([k, v]) => ` ${k}='${v}'`).join('');
  fs.writeFileSync(bin, `#!/bin/sh\nexport ${PFX}_LOG='${LOG}' ${PFX}_HOME='${path.join(W, 'home')}'${own}\nexec '${process.execPath}' '${path.join(ROOT, 'tools', FAKE)}' "$@"\n`, { mode: 0o755 });
  const pf = path.join(W, 'prompt.txt');
  fs.writeFileSync(pf, prompt);
  const r = spawn(process.execPath, [path.join(ROOT, 'server', 'workerrun.mjs'), '--dir', D, '--assistant', assistant, '--prompt', pf, '--', bin], { cwd: W, stdio: ['ignore', 'ignore', 'ignore'] });
  const trace = () => { try { return fs.readFileSync(path.join(D, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  const lines = () => { try { return fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  const moved = await until(() => trace().find((x) => x.k === 'fallback') || null, 20000);
  const tui = await until(() => lines().find((x) => x.mode === 'tui' || x.mode === 'attach') || null, 8000);
  r.kill('SIGTERM');
  await sleep(300);
  try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ }
  return { moved, tui, sent: lines().filter((x) => x.got && /prompt|turn\/start/.test(JSON.stringify(x.got).slice(0, 200))) };
}
if (!ONLY.length || ONLY.includes('codex')) {
  const s = await solo('codex', { FAKE_CODEX_VERSION: '0.170.0', FAKE_CODEX_SCHEMA_DROP: 'turn/steer' });
  check('Codex 0.170.0 whose schema has no turn/steer: its work moves to its terminal, and why is said', !!s.moved && /no longer offers turn\/steer/.test(s.moved.text) && !!s.tui, JSON.stringify(s));
}
if (!ONLY.length || ONLY.includes('opencode')) {
  const s = await solo('opencode', { FAKE_OPENCODE_DOC_DROP: '/session/{sessionID}/prompt_async' });
  check('OpenCode whose /doc has no prompt_async: its terminal (attached to its server) before anything is sent', !!s.moved && /POST \/session\/\{sessionID\}\/prompt_async/.test(s.moved.text) && !!s.tui && !s.sent.some((x) => /prompt_async/.test(JSON.stringify(x))), JSON.stringify(s));
}
if (!ONLY.length || ONLY.includes('antigravity')) {
  const s = await solo('antigravity', { FAKE_AGY_PROTOCOL: '2' });
  check('an agy that answers ACP protocolVersion 2: its terminal, before a session is made', !!s.moved && /ACP version 2, Ravenry speaks 1/.test(s.moved.text) && !!s.tui, JSON.stringify(s));
}

if (!fs.existsSync(BIN)) { console.log(`SKIP  the board part: no ravenryd at ${BIN} (set RAVENRYD_BIN)`); process.exit(fails ? 1 : 0); }

// ------------------------------------------------------------ the board

const AUTH = Object.fromEntries(Object.keys(NAMES).map((k) => [k, path.join(T, `auth-${k}`)]));
for (const f of Object.values(AUTH)) fs.writeFileSync(f, 'in');
const B = await startWorkerBoard({ T, bin: BIN, env: {
  RAVENRY_WORKER_STUCK_MS: '2500', RAVENRY_WORKER_GOON_GRACE_MS: '1200',
  FAKE_STREAM_RESET_S: '6', FAKE_CODEX_RESET_S: '6', FAKE_OPENCODE_RESET_S: '6', FAKE_AGY_RESET_S: '6',
  FAKE_STREAM_SLOW_MS: '7000', FAKE_CODEX_SLOW_MS: '7000', FAKE_OPENCODE_SLOW_MS: '7000', FAKE_AGY_SLOW_MS: '7000',
  FAKE_STREAM_AUTH: AUTH.claude, FAKE_CODEX_AUTH: AUTH.codex, FAKE_OPENCODE_AUTH: AUTH.opencode, FAKE_AGY_AUTH: AUTH.antigravity,
  FAKE_STREAM_VERSION: NEWER.claude, FAKE_CODEX_VERSION: NEWER.codex, FAKE_OPENCODE_VERSION: NEWER.opencode, FAKE_AGY_VERSION: NEWER.antigravity,
  FAKE_OPENCODE_HEARTBEAT_MS: '400',
} });
const { base, post, work, cards } = B;
const get = async (p) => (await fetch(base + p)).json();
const w0 = await work();
check('the piece of work is on the board', !!w0, B.log().slice(-1500));
if (!w0) process.exit(1);
const log = (kind) => (kind === 'claude' ? B.flog() : kind === 'codex' ? B.clog() : kind === 'opencode' ? B.olog() : B.alog());
const openCard = (pred, ms = 20000) => until(async () => (await cards()).find((c) => c.state === 'open' && pred(c)) || null, ms);
const openCall = (type, not = [], ms = 20000) => openCard((c) => c.kind === 'call' && c.call && c.call.type === type && !not.includes(c.id), ms);
const answer = (id, body) => post('/api/checkpoints/answer', { id, ...body });
const idle = (ms = 20000) => until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'cards' && !w.stream.working ? w : null; }, ms);
// Nothing of a worker that ended (its pane closed) is still on the board: every row the board's sidebar puts in Needs
// you for chord-lab is one the Desk lists (a session it shows, or one a card stands for), so no count can say more
// than the Desk shows (the Mac and the phone count the calls Your calls shows; their checks compare them).
async function countsAgree() {
  const st = await B.state();
  const d = st.desk || {};
  const listed = new Set((d.sessions || []).map((r) => r.key));
  const carded = new Set((st.checkpoints || []).filter((c) => c.state === 'open').map((c) => `${c.projectId}/${c.surfaceId}`));
  const rows = ((((st.sidebar || {}).sections || []).find((x) => x.group === 'you') || { projects: [] }).projects.find((x) => x.id === 'chord-lab') || { rows: [] }).rows;
  const stale = rows.filter((r) => !listed.has(r.key) && !carded.has(r.key)).map((r) => r.key);
  const pr = (d.projects || []).find((x) => x.id === 'chord-lab') || {};
  return { ok: !stale.length && ((pr.counts || {}).you || 0) === rows.length, stale, rows: rows.length, you: (pr.counts || {}).you || 0 };
}
const nowIs = (re, ms = 20000) => until(async () => { const w = await work(); return w && w.stream && re.test((w.stream.now || {}).text || '') ? w : null; }, ms);

for (const kind of ['claude', 'codex', 'opencode', 'antigravity']) {
  if (ONLY.length && !ONLY.includes(kind)) continue;
  await failures(kind);
}
B.stop();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);

async function failures(kind) {
  const NAME = NAMES[kind];
  const started = await post('/api/workers/start', { work: w0.id, assistant: kind });
  check(`${kind}: it runs on cards`, started.status === 200 && !!started.body.pane, JSON.stringify(started) + B.log().slice(-800));
  const paneId = started.body && started.body.pane;
  const sf = `ravenry:${paneId}`;
  const reply = (text) => post('/api/desk/reply', { projectId: 'chord-lab', surfaceId: sf, text });

  // ---- its version, not tried: said once, quietly
  const un = await openCall('untested');
  const uw = un && un.words && un.words.call;
  check(`${kind}: ${NAME} ${NEWER[kind]} is a call on the Desk, once: a newer version, the version tried, OK, Run it in its terminal instead`, !!uw && uw.lead === `${NAME} is a newer version` && uw.title === `${NAME} ${NEWER[kind]} runs on cards untested` && uw.command === `${NAME} ${TESTED[kind].cli[TESTED[kind].cli.length - 1]}` && uw.options.map((o) => o.act).join() === 'dismiss,terminal' && un.workId === w0.id, JSON.stringify(un));
  check(`${kind}: the untested note is never an alert`, !/alerts?: .*untested/i.test(B.log()) && new RegExp(`a call, untested \\(${NAME} ${NEWER[kind].replace(/\./g, '\\.')}\\)`).test(B.log()), B.log().slice(-600));
  // The worker before this one ended with its pane closed: nothing of it is still counted.
  const agree = await until(async () => { const c = await countsAgree(); return c.ok ? c : null; }, 8000);
  check(`${kind}: no row of a worker that ended stays in Needs you (the board's sidebar lists only what the Desk shows; its counts with it)`, !!agree, JSON.stringify(await countsAgree()));
  const ua = await answer(un && un.id, { act: 'dismiss' });
  check(`${kind}: OK closes it, and the board keeps that it said it`, ua.status === 200 && ua.body.checkpoint.state === 'answered' && ua.body.checkpoint.words.after.head === 'Seen' && JSON.parse(fs.readFileSync(path.join(B.mc, 'workers', 'workers.json'), 'utf8')).told.includes(`${kind}@${NEWER[kind]}`), JSON.stringify(ua));
  const wrong = await answer((await openCall('untested', [], 300)) ? 'x' : 'nothing', { act: 'stop' });
  void wrong;

  // Its first turn (the probe): allowed once.
  const p0 = await openCard((c) => c.kind === 'permission');
  if (p0) await answer(p0.id, { approve: true, allow: 'once' });
  await idle();
  await sleep(800);
  check(`${kind}: the note is not said again for the same version`, !(await cards()).some((c) => c.kind === 'call' && c.call.type === 'untested' && c.state === 'open'));

  // ---- a turn gone quiet
  const n0 = (await cards()).length;
  await reply('go quiet now');
  const st1 = await openCall('stuck', [], 25000);
  const sw = st1 && st1.words && st1.words.call;
  check(`${kind}: a turn with no word is a call: ${NAME} seems stuck, what it last did, Stop the turn, Wait, Open in terminal`, !!sw && sw.lead === `${NAME} seems stuck` && /Looking at the chords first/.test(sw.command) && sw.options.map((o) => o.act).join() === 'stop,wait,terminal' && st1.workId === w0.id, JSON.stringify(st1) + B.screen(paneId).slice(-500));
  const wa = await answer(st1 && st1.id, { act: 'wait', by: 'phone' });
  check(`${kind}: Wait closes it (Waiting, from the phone)`, wa.status === 200 && wa.body.checkpoint.words.after.head === 'Waiting', JSON.stringify(wa));
  const st2 = await openCall('stuck', [st1 && st1.id], 25000);
  check(`${kind}: still quiet after the wait: asked again, a card of its own`, !!st2 && st2.id !== (st1 && st1.id));
  const so = await answer(st2 && st2.id, { act: 'stop' });
  const stopped = await idle(15000);
  check(`${kind}: Stop the turn ends it`, so.status === 200 && !!stopped && log(kind).some((x) => x.quiet && x.stopped), JSON.stringify(so) + JSON.stringify((await work()).stream));
  void n0;
  // A long command is not stuck: the tests run 7 s, the watch is 2.5 s.
  await reply('run the tests slowly');
  const tp = await openCard((c) => c.kind === 'permission', 6000);
  if (tp) await answer(tp.id, { approve: true, allow: 'once' });
  await nowIs(/npm test/, 15000);
  await sleep(5500);
  const quietWhileRunning = (await cards()).some((c) => c.kind === 'call' && c.call.type === 'stuck' && c.state === 'open');
  check(`${kind}: a command running long is not stuck: no call while it runs`, !quietWhileRunning);
  await idle(30000);

  // ---- its plan's limit
  await reply('hit the limit');
  const lc = await openCall('limit');
  const lw = lc && lc.words && lc.words.call;
  if (kind === 'opencode') {
    check('opencode: its limit is a call with when it tries again (its own next): Let it wait, Stop the turn, Open in terminal', !!lw && lw.lead === 'OpenCode is out of usage' && !!lw.resetsAt && lw.title === 'Out of OpenCode usage until {reset}' && /Usage limit reached/.test(lw.command) && lw.options.map((o) => o.act).join() === 'dismiss,stop,terminal', JSON.stringify(lc));
    const la = await answer(lc && lc.id, { act: 'dismiss' });
    const went = await nowIs(/Heard: hit the limit/, 20000);
    check('opencode: Let it wait: it tries again by itself at that time, and goes on', la.status === 200 && !!went, JSON.stringify(la) + JSON.stringify((await work()).stream));
  } else {
    const re = kind === 'claude' ? /You've hit your session limit · resets/ : kind === 'codex' ? /You've hit your usage limit/ : /RESOURCE_EXHAUSTED/;
    check(`${kind}: its limit is a call: ${NAME} is out of usage, until its own reset, its own words, Go on at that time, Open in terminal, Leave it stopped`, !!lw && lw.lead === `${NAME} is out of usage` && !!lw.resetsAt && Math.abs(Date.parse(lw.resetsAt) - Date.now()) < 15000 && lw.title === `Out of ${NAME} usage until {reset}` && re.test(lw.command) && lw.options.map((o) => o.act).join() === 'goon,terminal,dismiss', JSON.stringify(lc));
    const la = await answer(lc && lc.id, { act: 'goon' });
    const went = await nowIs(/Heard: Your usage limit has reset/, 25000);
    check(`${kind}: Go on at its reset: once it passed, the words that pick it up, and it went on`, la.status === 200 && la.body.checkpoint.words.after.head === 'Goes on at its reset' && !!went, JSON.stringify(la) + JSON.stringify((await work()).stream));
  }
  await idle();
  await sleep(600);
  check(`${kind}: its limit's call is over`, !(await cards()).some((c) => c.kind === 'call' && c.call.type === 'limit' && c.state === 'open'));

  // ---- signed out
  fs.writeFileSync(AUTH[kind], 'out');
  await reply('Say hi');
  const gc = await openCall('signin');
  const gw = gc && gc.words && gc.words.call;
  const cmd = { claude: 'claude auth login', codex: 'codex login', opencode: 'opencode providers login', antigravity: 'agy acp --login' }[kind];
  check(`${kind}: signed out is a call: ${NAME} is signed out, its own words, Open its terminal to sign in (${cmd}), Try again`, !!gw && gw.lead === `${NAME} is signed out` && gw.title === `Sign ${NAME} in again` && gw.options.map((o) => o.act).join() === 'signin,retry' && gw.options[0].sub.includes(`Runs ${cmd} in its pane`), JSON.stringify(gc));
  const ga = await answer(gc && gc.id, { act: 'signin' });
  const signing = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'terminal' && w.stream.signingIn ? w : null; }, 15000);
  const loginRan = await until(() => log(kind).find((x) => x.mode === 'login') || null, 10000);
  check(`${kind}: Open its terminal to sign in: its own sign-in runs in its pane (${cmd}), the piece of work says so`, ga.status === 200 && !!signing && !!loginRan && loginRan.argv.join(' ') === cmd.split(' ').slice(1).join(' '), JSON.stringify({ stream: (await work()).stream, login: loginRan, sessions: ((await B.state()).projects.find((x) => x.id === 'chord-lab') || {}).sessions, status: JSON.parse(fs.readFileSync(path.join(B.mc, 'workers', JSON.parse(fs.readFileSync(path.join(B.mc, 'workers', 'workers.json'), 'utf8')).workers.find((x) => x.pane === paneId).id, 'status.json'), 'utf8')) }));
  // The person signs in there, in its pane (here: what they type at its prompt, through the pane's daemon).
  await until(() => /Enter|Paste the code|Select provider|Waiting for authentication/.test(B.screen(paneId)) || null, 10000);
  const typed = await B.dc.request('pane.send', { pane: paneId, input: [{ text: 'signed in', mode: 'typed' }, { key: 'Enter' }] }).then(() => true, (e) => e.message);
  const back = await nowIs(/Heard: Say hi/, 25000);
  check(`${kind}: signed in there (the person typed in its terminal), it is back on cards and its last words went again`, typed === true && fs.readFileSync(AUTH[kind], 'utf8') === 'in' && !!back && back.stream.drive === 'cards', JSON.stringify({ typed, stream: (await work()).stream, screen: B.screen(paneId).slice(-400) }));
  check(`${kind}: Ravenry read no credential: its sign-in ran with the pane's own terminal`, !fs.readdirSync(path.join(B.mc, 'workers'), { recursive: true }).some((f) => /token|credential|auth\.json/i.test(String(f))));
  await idle();

  // ---- its stream changed
  await reply('new protocol, please');
  const fc = await openCall('fallback');
  const fw = fc && fc.words && fc.words.call;
  const wt = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'terminal' && w.stream.moved ? w : null; });
  const tui = await until(() => log(kind).filter((x) => x.mode === 'tui' || x.mode === 'attach').pop() || null, 10000);
  check(`${kind}: a request it does not know: the work moves to its terminal on the same session, and a call says why`, !!fw && fw.lead === `${NAME} moved to its terminal` && fw.title === `${NAME} ${NEWER[kind]} changed how it talks to Ravenry` && /a request it calls|an event|review/.test(fw.command) && fw.options.map((o) => o.act).join() === 'show,cards,dismiss' && !!wt && /request|review/.test(wt.stream.moved.what) && !!tui, JSON.stringify({ fc, stream: (await work()).stream, tui }));
  const fa = await answer(fc && fc.id, { act: 'cards' });
  const onCards = await until(async () => { const w = await work(); return w && w.stream && w.stream.drive === 'cards' && !w.stream.moved ? w : null; }, 20000);
  check(`${kind}: Try cards again hands it back`, fa.status === 200 && !!onCards, JSON.stringify(fa));
  await idle();
  if (kind === 'claude') {
    await reply('garble');
    const gb = await openCall('fallback', [fc && fc.id]);
    check('claude: lines that are not its protocol (six in a row) move it too', !!gb && /lines in a row that are not its protocol/.test(gb.words.call.command), JSON.stringify(gb));
    const sh = await answer(gb && gb.id, { act: 'show' });
    check('claude: Open its terminal closes the call (the client opens its pane)', sh.status === 200 && sh.body.checkpoint.words.after.head === 'Opened its terminal', JSON.stringify(sh));
    await post('/api/workers/handback', { work: w0.id });
    await idle();
  }

  // ---- Codex's MCP forms
  if (kind === 'codex') {
    await reply('mcp form');
    const q1 = await openCard((c) => c.kind === 'ask' && c.question);
    check('codex: an MCP form that maps is its question card: Codex asks, its MCP server named, its options', !!q1 && q1.title === 'Which team should the issue go to?' && JSON.stringify(q1.options) === '["Engineering","Design"]' && q1.free_text === false && q1.question.from === 'linear' && q1.words.question.own.lead === 'Its MCP server asks.' && q1.words.question.step === 'Question 1 of 2', JSON.stringify(q1));
    await answer(q1 && q1.id, { choice: 1 });
    const q2 = await openCard((c) => c.kind === 'ask' && c.question && c.id !== (q1 && q1.id));
    check('codex: its yes or no as a question with Yes and No', !!q2 && q2.title === 'Mark it urgent?' && JSON.stringify(q2.options) === '["Yes","No"]', JSON.stringify(q2));
    await answer(q2 && q2.id, { choice: 0 });
    const got = await until(() => log('codex').find((x) => x.mcp === 'form') || null);
    const said = await nowIs(/Filed it for Design, urgent: yes/);
    check('codex: its content back as the form takes it (the option\'s value, a boolean)', !!got && got.action === 'accept' && JSON.stringify(got.content) === '{"team":"design","urgent":true}' && !!said, JSON.stringify(got));
    await idle();
    await reply('mcp link');
    const mc = await openCall('mcp');
    const mw = mc && mc.words && mc.words.call;
    check('codex: an MCP form Ravenry cannot show (a link to open) is a call: Codex asks, the link, Answer in its terminal, Decline', !!mw && mw.lead === 'Codex asks' && mw.command === 'https://github.com/login/device' && /github · a link to open/.test(mw.where) && mw.options.map((o) => o.act).join() === 'terminal,decline', JSON.stringify(mc));
    const md = await answer(mc && mc.id, { act: 'decline' });
    const gone = await nowIs(/Went on without github/);
    check('codex: Decline: it goes on without it', md.status === 200 && !!gone && log('codex').some((x) => x.mcp === 'link' && x.action === 'decline'), JSON.stringify(md));
    await idle();
  }

  // ---- the pane closed: the worker ends, its calls with it
  await B.dc.request('pane.close', { pane: paneId }).catch(() => null);
  const ended = await until(async () => { const j = JSON.parse(fs.readFileSync(path.join(B.mc, 'workers', 'workers.json'), 'utf8')); const w = j.workers.find((x) => x.pane === paneId); return w && w.endedAt ? w : null; }, 15000);
  check(`${kind}: closing its pane ends it, and no call of its stays open`, !!ended && !(await cards()).some((c) => c.state === 'open' && ((c.call && c.call.worker === ended.id) || (c.permission && c.permission.worker === ended.id))), JSON.stringify(ended));
  void get;
}
