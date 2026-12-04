#!/usr/bin/env node
// A message sent from the chat reaches the session whether it rests or works
// (server/sendconfirm.mjs, server/index.mjs typeInto). 2026-12-02: a long
// message sent from the Mac chat while a session waited on a card was pasted
// into its prompt and its Enter pressed, but the session never took it; the
// hub said "typed", the chat showed it sent, the words sat in the prompt and
// the next message was refused as half-typed text.
//
// A real ravenryd (RAVENRYD_BIN, else ../daemon/ravenryd) and a board in
// Ravenry mode on scratch data; one pane running tools/fake-queue-claude.mjs
// (Claude Code's prompt and queue, never a real assistant). Through
// POST /api/desk/reply, as the Mac and the phone chats post:
//   - at rest, a long message of several lines, its first Enter lost (the
//     loss measured that day): sent, a prompt in its transcript;
//   - while it works on a long command: queued, read when the work ends;
//   - two while it works: both queued and read in the order sent (the
//     second over Claude Code's "Press up to edit queued messages", which
//     its styled read took for half-typed text);
//   - a prompt that takes no Enter at all: "not sent" at once with why,
//     its words taken back out of the prompt; the next one goes;
//   - Ravenry's own line left in the prompt (an earlier send, the input log
//     says so): taken out, the new one sent, never "half-typed";
//   - the person's own half-typed words: refused, the words named, left as
//     they are; cleared through the Desk's draft route, the send goes;
//   - 2026-12-04's screen: `"[Pasted text #1 +25 lines]"` pasted from the
//     Ravenry app's terminal view while it waits on background agents:
//     refused, saying when it came and its first words; Clear it and send goes;
//   - a long text pasted in the chat (2026-12-04, "Pasting a long text in Talk
//     breaks the UI, also it couldnt send": the hub cut a message to a session
//     at 8,000 characters and refused a request over 20 KB): 8,000, 30,000 and
//     100,000 characters with paragraphs, blank lines and quotes reach the
//     stand-in's prompt byte for byte, submitted once, kept in its transcript as
//     Claude Code keeps a paste (pasted_content tags) and his message in its
//     chat; past 200 KB refused in words, nothing typed.
//
// Usage: [RAVENRYD_BIN=../daemon/ravenryd] node tools/send-busy-test.mjs
import { withStubMachine } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BIN = path.resolve(process.env.RAVENRYD_BIN || path.join(ROOT, '..', 'daemon', 'ravenryd'));
if (!fs.existsSync(BIN)) { console.log(`SKIP  send-busy-test: no ravenryd at ${BIN} (set RAVENRYD_BIN)`); process.exit(0); }

fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'send-busy-'));
const HOME = path.join(T, 'home');
const MC = path.join(HOME, '.ravenry');
const PROJ = path.join(HOME, 'Projects', 'kite');
const CLAUDE = path.join(HOME, '.claude', 'projects');
for (const d of [path.join(MC, 'events'), PROJ, CLAUDE]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false }, projects: [{ id: 'kite', name: 'kite', folder: PROJ, workspaces: [], brief: null }] }, null, 2));
const SETTINGS = path.join(T, 'claude-settings.json');
fs.writeFileSync(SETTINGS, '{}');
const PS = path.join(T, 'stub-ps.json');
fs.writeFileSync(PS, '[]');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1500)}`); if (!ok) fails++; };
const freePort = () => new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function until(fn, ms = 10000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(100);
  }
}

// ------------------------------------------------------------ the daemon, the pane

const D = fs.mkdtempSync(path.join(os.tmpdir(), 'rvsb-'));
const RUN = path.join(D, 'run');
const STATE = path.join(D, 'state');
const DENV = { HOME, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: STATE };
const daemon = spawn(BIN, ['serve'], { env: DENV, stdio: 'ignore' });
let board = null;
let boardLog = '';
process.on('exit', () => {
  if (board) board.kill('SIGKILL');
  daemon.kill('SIGTERM');
  try { fs.rmSync(D, { recursive: true, force: true }); } catch { /* gone */ }
});
process.on('SIGINT', () => process.exit(130));

const { connectSocket, daemonSockets } = await import('../../packages/node-client/index.mjs');
let sock = null;
for (let i = 0; i < 100 && !sock; i++) { try { sock = daemonSockets(RUN)[0]?.socket || null; } catch { /* not yet */ } if (!sock) await sleep(50); }
check('the daemon is up', !!sock);
if (!sock) process.exit(1);
const dc = await connectSocket(sock, { name: 'send-busy-test' });

const iso = (ms) => new Date(ms).toISOString();
const T0 = Date.now();
const SA = '7e57ca00-0000-4000-8000-00000000b051';
const slug = PROJ.replace(/[^A-Za-z0-9-]/g, '-');
fs.mkdirSync(path.join(CLAUDE, slug), { recursive: true });
const tA = path.join(CLAUDE, slug, `${SA}.jsonl`);
const line = (o) => JSON.stringify({ sessionId: SA, cwd: PROJ, uuid: crypto.randomUUID(), ...o }) + '\n';
fs.writeFileSync(tA, line({ type: 'user', timestamp: iso(T0 - 120000), message: { role: 'user', content: 'Get the release ready' } })
  + line({ type: 'assistant', timestamp: iso(T0 - 100000), message: { role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Ready. I asked on your board.' }], usage: { input_tokens: 10, output_tokens: 5 } } })
  + line({ type: 'system', subtype: 'turn_duration', timestamp: iso(T0 - 99000) }));

const CTL = path.join(T, 'ctl.json');
const LOG = path.join(T, 'fake.jsonl');
const ctl = (o) => fs.writeFileSync(CTL, JSON.stringify(o));
ctl({ busy: false, loseEnterMs: 0, loseAll: false });
const pane = (await dc.request('pane.new', {
  cwd: PROJ, cols: 120, rows: 40,
  command: [process.execPath, path.join(ROOT, 'tools', 'fake-queue-claude.mjs')],
  env: { FAKE_QUEUE_CTL: CTL, FAKE_QUEUE_LOG: LOG, FAKE_QUEUE_TRANSCRIPT: tA, FAKE_QUEUE_SESSION: SA, FAKE_QUEUE_CWD: PROJ },
})).pane.id;
const SF = `ravenry:${pane}`;
const events = () => { try { return fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const transcript = () => fs.readFileSync(tA, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
// A paste kept as Claude Code keeps it (the stand-in, as 2.1.336): its words back, its tabs as four spaces.
const unwrap = (t) => String(t).replace(/\n{0,2}<pasted_content id="(\w+)">\n([\s\S]*?)\n<\/pasted_content id="\1">\n{0,2}/g, (m, id, w) => w).trim();
const prompts = () => transcript().filter((r) => r.type === 'user' && typeof r.message?.content === 'string').map((r) => unwrap(r.message.content));
const queued = () => transcript().filter((r) => r.type === 'queue-operation' && r.operation === 'enqueue').map((r) => unwrap(r.content));
const screen = async () => ((await dc.request('pane.capture', { pane })).lines || []).map((l) => (typeof l === 'string' ? l : l.text || '')).join('\n');
// The prompt box's line: the one after the last rule but one (the history above it shows "❯" lines too).
const promptLine = async () => { const ls = (await screen()).split('\n'); const r = ls.map((l, i) => (/^─{8,}/.test(l) ? i : -1)).filter((i) => i >= 0); if (r.length < 2) return null; const t = ls[r[r.length - 2] + 1].replace(/^❯\s?/, '').trim(); return t === 'Press up to edit queued messages' ? '' : t; };

const event = (ev, at) => fs.appendFileSync(path.join(MC, 'events', `${SA}.jsonl`), JSON.stringify({ at: iso(at), event: ev, session_id: SA, assistant: 'claude', cwd: PROJ, terminal: 'ravenry', terminal_id: pane, pane, transcript_path: tA }) + '\n');
event('SessionStart', T0 - 130000);
event('UserPromptSubmit', T0 - 120000);
event('Stop', T0 - 99000);

// ------------------------------------------------------------ the board

const PORT = await freePort();
const env = withStubMachine({
  PATH: process.env.PATH, HOME, LANG: 'en_US.UTF-8', RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry', RAVENRY_HUB_BIND: '127.0.0.1',
  CMUX_BIN: path.join(ROOT, 'tools', 'fake-cmux.mjs'), FAKE_CMUX_STATE: path.join(T, 'fake-cmux.json'),
  MC_PS_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), MC_LSOF_BIN: path.join(ROOT, 'tools', 'stub-ps.mjs'), STUB_PS_STATE: PS,
  MC_CLAUDE_PROJECTS: CLAUDE, MC_CLAUDE_SETTINGS: SETTINGS, MC_CODEX: '0', MC_NO_AUTOSTART: '1', MC_REPEATS_AUTO: '0', MC_ALERT_PRIME_MS: '0', TEST_RAVENRY: '1', MC_TEST: '1',
  MC_OPEN_COMMAND: JSON.stringify([process.execPath, path.join(ROOT, 'tools', 'stub-open.mjs')]), STUB_OPEN_LOG: path.join(T, 'open.jsonl'),
  MC_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), ITERM_OSASCRIPT_BIN: path.join(ROOT, 'tools', 'stub-osascript.mjs'), STUB_OSASCRIPT_LOG: path.join(T, 'osascript.jsonl'),
  MC_APPS: 'ravenry', CMUX_SURFACE_ID: '', CMUX_WORKSPACE_ID: '',
  RAVENRY_DAEMON_BIN: BIN, RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: STATE,
});
fs.writeFileSync(env.FAKE_CMUX_STATE, JSON.stringify({ workspaces: [] }));
board = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
board.stdout.on('data', (d) => { boardLog += d; });
board.stderr.on('data', (d) => { boardLog += d; });
const base = `http://127.0.0.1:${PORT}`;
const get = async (p) => (await fetch(base + p)).json();
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const row = async () => ((await get('/api/state')).projects || []).find((p) => p.id === 'kite')?.sessions?.find((s) => s.surfaceId === SF) || null;
check('the session is a row of kite, in its pane', !!(await until(row, 20000)), boardLog.slice(-1500));
const say = (text) => post('/api/desk/reply', { projectId: 'kite', surfaceId: SF, text });

const LONG = 'Here is an example of a discussion with someone meeting the same problems, maybe it can help:\n"I was working on a design, I would like it done remotely,\nbut the file is on the remote host\nand I have to copy it to my own machine to see it\n6:39\n\nThe nomad\nI do everything with one tool, it shows the files right in the app"';

// ------------------------------------------------------------ at rest, its first Enter lost

ctl({ busy: false, loseEnterMs: 400 });
await sleep(300);
let n = events().length;
let r = await say(LONG);
check('at rest, a long message whose first Enter is lost: sent', r.status === 200 && r.body?.ok === true, r);
let ev = events().slice(n);
check('the stand-in lost the first Enter and took the message on the next', ev.some((e) => e.event === 'enter-lost') && ev.some((e) => e.event === 'submit' && e.text === LONG.trim()), ev);
check('its transcript has the message as a prompt', (await until(async () => prompts().includes(LONG.trim()), 5000)) === true, prompts().slice(-2));
check('its prompt is empty after', (await promptLine()) === '', await promptLine());

// ------------------------------------------------------------ while it works on a long command

ctl({ busy: true, loseEnterMs: 400 });
await until(async () => (await row())?.state === 'working' || /esc to interrupt/.test(await screen()), 5000);
await sleep(600);
n = events().length;
const BUSY1 = 'While you run that: also check the Android build\nand the phone check after it';
r = await say(BUSY1);
check('while it works: sent, after its current step', r.status === 200 && r.body?.delivered === 'after its current step', r);
check('queued in the session, as the terminal queues a line typed while it works', queued().includes(BUSY1), queued());
check('not read yet while the command runs', !prompts().includes(BUSY1));

// Two while it works, the second sent before the first was typed: both queued, in order.
const A2 = 'First of two: the tide table', B2 = 'Second of two: the ribbons';
const [ra, rb] = await Promise.all([say(A2), sleep(30).then(() => say(B2))]);
check('two sends while it works: both sent', ra.status === 200 && rb.status === 200, { ra, rb });
const q = queued();
check('both queued, in the order sent', q.indexOf(A2) >= 0 && q.indexOf(B2) > q.indexOf(A2), q);
ctl({ busy: false, loseEnterMs: 0 });
const read = await until(async () => { const p = prompts(); return [BUSY1, A2, B2].every((x) => p.includes(x)) ? p : null; }, 8000);
check('the work done: the three read in order, each once', !!read && read.indexOf(BUSY1) < read.indexOf(A2) && read.indexOf(A2) < read.indexOf(B2)
  && [BUSY1, A2, B2].every((x) => read.filter((y) => y === x).length === 1), prompts().slice(-4));
await sleep(800);

// ------------------------------------------------------------ a prompt that takes no Enter

ctl({ busy: true, loseAll: true });
await sleep(400);
const LOST = 'This one cannot go: no Enter is taken';
const t0 = Date.now();
r = await say(LOST);
check('no Enter taken: not sent, at once, with why', r.status === 409 && r.body?.notSent === true && /did not take it/.test(r.body?.error || '') && Date.now() - t0 < 9000, r);
check('its words taken back out of the prompt', (await promptLine()) === '', await promptLine());
check('never queued nor read', !queued().includes(LOST) && !prompts().includes(LOST));
ctl({ busy: true, loseAll: false });
await sleep(300);
const NEXT = 'And the next one goes';
r = await say(NEXT);
check('the next send goes (no half-typed refusal)', r.status === 200 && queued().includes(NEXT), r);

// ------------------------------------------------------------ Ravenry's own line left in the prompt

// An earlier Ravenry (or a hub since restarted) typed a line the prompt kept: the input log has the hub's paste
// and Enter, nothing after. Typed here on a connection named as the hub's.
ctl({ busy: true, loseAll: true });
await sleep(300);
const hubConn = await connectSocket(sock, { name: 'ravenry-hub' });
const OLD = 'An older message the session never took';
await hubConn.request('pane.send', { pane, input: [{ text: OLD, mode: 'paste' }] });
await sleep(150);
await hubConn.request('pane.send', { pane, input: [{ key: 'Enter' }] });
hubConn.close?.();
await sleep(400);
check('the old line sits in the prompt', (await promptLine()) === OLD, await promptLine());
ctl({ busy: true, loseAll: false });
await sleep(300);
const FRESH = 'A fresh message after it';
r = await say(FRESH);
check('Ravenry\'s own leftover never blocks a send: sent', r.status === 200, r);
check('the leftover was taken out, the fresh message queued alone', queued().includes(FRESH) && !queued().some((x) => x.includes(OLD)), queued().slice(-3));
check('the hub says it took its own line out', /Ravenry's own earlier line was still in the prompt in kite \(its input log\): taken out before typing/.test(boardLog), boardLog.split('\n').filter((l) => /send:/.test(l)).slice(-4).join('\n'));

// ------------------------------------------------------------ the person's own half-typed words

const keys = await connectSocket(sock, { name: 'ravenry-desktop' });
await keys.request('pane.send', { pane, input: [{ text: 'my own half reply', mode: 'typed' }] });
await sleep(400);
const MINE = 'Should not be mixed in';
r = await say(MINE);
check('the person\'s own half-typed words: refused, the words named', r.status === 409 && /half-typed text in its prompt, typed in its terminal/.test(r.body?.error || '') && r.body?.draft === 'my own half reply', r);
check('their words left as they were', (await promptLine()) === 'my own half reply', await promptLine());
const cl = await post('/api/desk/draft', { projectId: 'kite', surfaceId: SF, act: 'clear', draft: 'my own half reply' });
check('cleared through the Desk\'s draft route', cl.status === 200 && (await promptLine()) === '', { cl, now: await promptLine() });
r = await say(MINE);
check('then the send goes', r.status === 200 && queued().includes(MINE), r);
keys.close?.();
ctl({ busy: false });
await until(async () => prompts().includes(MINE), 8000);

// ------------------------------------------------------------ 2026-12-04: a paste from the Ravenry app's terminal view

// The screen the refusal read that day (firefret, 14:12, the pane's own recording replayed): Claude Code waiting on
// its background agents, its prompt `"[Pasted text #1 +25 lines]"`, put there at 14:09 by the Mac app's terminal view
// (the input log: ravenry-desktop, the person, keys `""<Left><Paste>Track 1: Collect...`), his paste meant for Talk.
// It is text in the prompt, so the send is refused, his words kept; but the refusal says when it came and its first
// words, so he can tell what it is, and Clear it and send goes.
await until(async () => prompts().includes(MINE), 8000);
ctl({ busy: false, loseAll: false, loseEnterMs: 0, status: '✻ Waiting for 2 background agents to finish', footer: '⏵⏵ auto mode on · 4 background tasks' });
await sleep(400);
const TRACKS = ['Track 1: Collect', 'Find real-world agent activity, ideally before it causes harm, and assess which actor type is behind it.', '']
  .concat(Array.from({ length: 22 }, (_, i) => `Line ${i + 4} of the tracks, as pasted from the event's page.`)).join('\n');
const app = await connectSocket(sock, { name: 'ravenry-desktop' });
await app.request('pane.send', { pane, input: [{ text: '""', mode: 'typed' }, { key: 'Left' }, { text: TRACKS, mode: 'paste' }] });
app.close?.();
await sleep(500);
check('the screen of that day: its prompt holds the quoted paste, its status and footer as they were', (await promptLine()) === '"[Pasted text #1 +25 lines]"'
  && /✻ Waiting for 2 background agents to finish/.test(await screen()) && /⏵⏵ auto mode on · 4 background tasks/.test(await screen()), await screen());
const WHAT = 'But on the tab at that moment there\'s only one note?';
r = await say(WHAT);
check('refused over it, the prompt\'s text given back to clear', r.status === 409 && r.body?.draft === '"[Pasted text #1 +25 lines]"', r);
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const nowAt = new Date();
check('the refusal says when it came and its first words', new RegExp(`typed in its terminal at (${hhmm(nowAt)}|${hhmm(new Date(nowAt - 60000))}) \\("Track 1: Collect"\\)\\. Finish it in`).test(r.body?.error || ''), r.body?.error);
check('nothing typed into it', (await promptLine()) === '"[Pasted text #1 +25 lines]"' && !queued().includes(WHAT) && !prompts().includes(WHAT), await promptLine());
const cl2 = await post('/api/desk/draft', { projectId: 'kite', surfaceId: SF, act: 'clear', draft: r.body?.draft });
r = await say(WHAT);
check('Clear it and send: the paste taken out, the message read alone', cl2.status === 200 && r.status === 200 && !!(await until(async () => prompts().includes(WHAT), 8000)) && !prompts().some((x) => x.includes('Track 1: Collect')), { cl2, r, last: prompts().slice(-2) });
ctl({ busy: false, status: '', footer: '' });

// ------------------------------------------------------------ 2026-12-04: a long text pasted in the chat

await sleep(800);
// Paragraphs, blank lines, straight and curly quotes, a tab, accents and a four-byte character, as an email or a brief.
const para = (i) => `Paragraph ${i}: "Quoted words," she said, 'and more', “curly” and ‘single’ … with\ta tab, café, ✓ and 🙂.\nA second line of ${i}, then a blank one.\n\n`;
const longText = (n) => { let t = ''; for (let i = 0; t.length < n; i++) t += para(i); return t.slice(0, n - 9).trimEnd() + '\nEND-MARK'; };
const chatYou = async () => { const r = await fetch(`${base}/api/desk/chat?key=${encodeURIComponent(`kite/${SF}`)}`, { headers: { 'X-Ravenry': '1' } }); const j = await r.json().catch(() => null); return ((j && j.items) || []).filter((x) => x.kind === 'you').map((x) => x.text); };
for (const n of [8000, 30000, 100000]) {
  const text = longText(n);
  await until(async () => !/esc to interrupt/.test(await screen()), 5000);
  const was = events().length;
  r = await say(text);
  check(`${n.toLocaleString('en')} characters (${Buffer.byteLength(text)} bytes): sent`, r.status === 200 && r.body?.delivered === 'now' && r.body?.sent === text, { status: r.status, error: r.body?.error, sent: r.body?.sent?.length });
  const ev2 = events().slice(was);
  const subs = ev2.filter((e) => e.event === 'submit');
  check(`${n.toLocaleString('en')}: in the stand-in's prompt byte for byte, submitted once`, subs.length === 1 && subs[0].text === text && !ev2.some((e) => e.event === 'enter-lost' || e.event === 'queued'),
    { submits: subs.length, len: subs[0]?.text.length, want: text.length, firstDiff: subs[0] ? [...subs[0].text].findIndex((c, i) => c !== [...text][i]) : null });
  check(`${n.toLocaleString('en')}: its transcript has it once, as Claude Code keeps a paste`, (await until(async () => prompts().filter((x) => x === text.replace(/\t/g, '    ')).length === 1, 5000)) === true
    && transcript().some((x) => x.type === 'user' && typeof x.message?.content === 'string' && x.message.content.startsWith('\n\n<pasted_content id=')), prompts().slice(-1).map((x) => x.length));
  // As the chats match his bubble to it (DeskChat.sameWords, app.js chatSameWords): spaces as one, a long one by its start.
  const same = (x) => String(x).replace(/\s+/g, ' ').trim();
  const mine = await until(async () => (await chatYou()).find((x) => same(x).length >= 4000 && same(text).startsWith(same(x))), 5000);
  check(`${n.toLocaleString('en')}: his message in its chat, his words (no tags)`, !!mine && !/pasted_content/.test(mine), (await chatYou()).slice(-2).map((x) => x.slice(0, 80)));
  check(`${n.toLocaleString('en')}: its prompt empty after`, (await promptLine()) === '', await promptLine());
  await sleep(600);
}
// Past what a session takes: refused in words, nothing typed.
const huge = longText(300000);
const before = events().length;
r = await say(huge);
check('past 200 KB: refused in words before anything is typed', r.status === 413 && /^That is longer than a session takes: 200 KB at most, and this is \d+ KB\.$/.test(r.body?.error || ''), { status: r.status, error: r.body?.error });
await sleep(400);
check('nothing typed, nothing submitted', events().length === before && (await promptLine()) === '', { ev: events().slice(before).map((e) => e.event), now: await promptLine() });

if (fails) console.log(boardLog.split('\n').filter((l) => /send:|desk:/.test(l)).slice(-30).join('\n'));
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
