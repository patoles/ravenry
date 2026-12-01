#!/usr/bin/env node
// Every ask takes the person's own words, free_text or not (2026-12-01: an
// options-only ask answered "Show me" in its card's box was refused, "The
// daemon did not take the answer (bad_request)"). End to end through a real
// ravenryd and the hub: an ask with options only, answered in words through
// POST /api/checkpoints/answer as every card sends them; the agent waiting
// on it gets the words; the hub's answer says them; the phone's alert for
// such an ask offers its Answer line.
//
// Usage: RAVENRYD_BIN=../daemon/ravenryd node tools/ask-words-test.mjs
import { withStubMachine } from './test-guard.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.realpathSync(fs.mkdtempSync(path.join(ROOT, '.tmp', 'ask-words-')));
const MC = path.join(T, 'mc');
const HOME = path.join(T, 'home');
for (const d of [MC, HOME]) fs.mkdirSync(d, { recursive: true });
process.env.RAVENRY_HOME = MC;
const { checkpointMessage } = await import('../server/push.mjs');

let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const alert = checkpointMessage({ id: 'c1', kind: 'ask', title: 'Keep the smooth bar or the bands?', options: ['Keep the smooth bar', 'Keep the bands'] });
check('the alert of an options-only ask offers its Answer line', !!alert.reply && alert.reply.label === 'Answer', JSON.stringify(alert));

const BIN = process.env.RAVENRYD_BIN && path.resolve(process.env.RAVENRYD_BIN);
if (!BIN) { console.log('SKIP  end to end: set RAVENRYD_BIN to a ravenryd binary'); process.exit(fails ? 1 : 0); }
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false }, projects: [] }, null, 2));
const DD = fs.mkdtempSync(path.join(os.tmpdir(), 'rvw-'));
const RUN = path.join(DD, 'run');
const DENV = { HOME, PATH: '/usr/bin:/bin', SHELL: '/bin/sh', LANG: 'en_US.UTF-8', RAVENRY_RUNTIME_DIR: RUN, RAVENRY_STATE_DIR: path.join(DD, 'state') };
const daemon = spawn(BIN, ['serve'], { env: DENV, stdio: 'ignore' });
const PORT = 4797;
let boardLog = '';
const board = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], { env: withStubMachine({ ...DENV, PATH: process.env.PATH, RAVENRY_HOME: MC, PORT: String(PORT), RAVENRY_TERMINAL: 'ravenry', RAVENRY_DAEMON_BIN: BIN, MC_CLAUDE_SETTINGS: path.join(T, 's.json'), MC_CODEX: '0', TEST_RAVENRY: '1', MC_TEST: '1' }), stdio: ['ignore', 'pipe', 'pipe'] });
board.stdout.on('data', (x) => { boardLog += x; });
board.stderr.on('data', (x) => { boardLog += x; });
process.on('exit', () => { board.kill('SIGTERM'); daemon.kill('SIGTERM'); try { fs.rmSync(DD, { recursive: true, force: true }); } catch { /* gone */ } });
const base = `http://localhost:${PORT}`;
const getj = async (p) => { const r = await fetch(base + p); try { return { status: r.status, body: await r.json() }; } catch { return { status: r.status, body: null }; } };
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify(body) }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* not JSON */ } return { status: r.status, body: j, text: t }; };
async function until(fn, ms = 10000) { const end = Date.now() + ms; for (;;) { const x = await fn().catch(() => null); if (x || Date.now() > end) return x; await sleep(100); } }
check('the board answers', !!(await until(async () => { const r = await getj('/api/state'); return r.body && r.body.generatedAt; }, 20000)), boardLog.slice(-600));
const { connectSocket } = await import('../../packages/node-client/index.mjs');
const SOCK = await until(async () => { const n = fs.existsSync(RUN) && fs.readdirSync(RUN).find((x) => x.endsWith('.sock')); return n ? path.join(RUN, n) : null; });
const dc = await connectSocket(SOCK, { name: 'ask-words-test' });
const made = (await dc.request('checkpoint.new', { kind: 'ask', title: 'Rising bars: keep the smooth bar or the bands?', options: ['Keep the smooth bar (fix)', 'Keep the bands (today)'] })).checkpoint;
check('an options-only ask: no free_text', !!made && !made.free_text, JSON.stringify(made));
const shown = await until(async () => (await getj('/api/state')).body.checkpoints.find((x) => x.id === made.id) || null);
check('the hub shows it', !!shown);
const waiter = dc.request('checkpoint.wait', { checkpoint: made.id, timeout_ms: 15000 });
const ans = await post('/api/checkpoints/answer', { id: made.id, text: 'Show me', by: 'phone' });
const w = await waiter;
check('answered in words through the hub, as its card sends them: taken', ans.status === 200 && ans.body && ans.body.ok && ans.body.checkpoint.state === 'answered', ans.text);
check('the agent gets the words', w.checkpoint.state === 'answered' && w.checkpoint.answer.text === 'Show me' && w.checkpoint.answer.choice == null, JSON.stringify(w.checkpoint.answer));
check('the hub\'s words say them', ans.body && ans.body.checkpoint.words && ans.body.checkpoint.words.after && ans.body.checkpoint.words.after.big === 'Show me', JSON.stringify(ans.body && ans.body.checkpoint.words && ans.body.checkpoint.words.after));
dc.close && dc.close();
console.log(fails ? `\n${fails} failed (${T})` : `\nall passed (${T})`);
process.exit(fails ? 1 : 0);
