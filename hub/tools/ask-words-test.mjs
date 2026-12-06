#!/usr/bin/env node
// Every ask takes the person's own words, free_text or not (2026-12-01: an
// options-only ask answered "Show me" in its card's box was refused, "The
// daemon did not take the answer (bad_request)"). End to end through a real
// ravenryd and the hub: an ask with options only, answered in words through
// POST /api/checkpoints/answer as every card sends them; the agent waiting
// on it gets the words; the hub's answer says them; the phone's alert for
// such an ask offers its Answer line. And a long text pasted whole as the
// answer (2026-12-06): 20,000 characters of words, and as a pick's note,
// reach the waiting `ravenry ask` / `ravenry pick` whole; past 200 KB the
// hub refuses in words (413), as it says an older ravenryd's 4 KiB refusal.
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

// An older ravenryd (it took 4 KiB of words) refuses long words: said plainly, as 413, the card left open.
{
  const cps = await import('../server/checkpoints.mjs');
  cps.take({ id: 'coldrv01', kind: 'ask', state: 'open', title: 'Old daemon?', options: ['Yes', 'No'], created_at: new Date().toISOString() }, { machine: 'studio', daemon: 'old' });
  const r = await cps.answer({ id: 'coldrv01', text: 'w'.repeat(5000) }, async () => { throw Object.assign(new Error('text is at most 4096 bytes'), { code: 'bad_request' }); });
  check('an older ravenryd\'s 4 KiB refusal of long words is said plainly (413)', !r.ok && r.status === 413 && r.error === 'ravenryd on studio takes at most 4 KB of words on a card, and this is 5 KB. Update it there, or say it shorter.' && cps.get('coldrv01').state === 'open', JSON.stringify(r));
  const short = await cps.answer({ id: 'coldrv01', text: '' }, async () => { throw Object.assign(new Error('text is at most 4096 bytes'), { code: 'bad_request' }); });
  check('a refusal of words under its cap is not said as too long', !short.ok && !/takes at most/.test(short.error), JSON.stringify(short));
  cps._reset();
  fs.rmSync(path.join(MC, 'checkpoints.json'), { force: true });
}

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

// A long text pasted whole as the answer (2026-12-06: cards cut or refused the person's words at 4,000 characters):
// 20,000 characters of words in lines (blank lines among them) on an ask, and as a pick's note, through the hub as
// every card sends them, reach the asking `ravenry ask` / `ravenry pick` whole, printed byte for byte, every line
// break kept; past what a card takes (200 KB) the hub refuses in words (413) before anything reaches ravenryd, and the
// card stays open.
{
  const para = ['Keep the bands, but soften them: \u201Cless contrast\u201D, warmer greys.', 'The bar under them stays; caf\u00E9 rules apply, it\'s "sealed".', '', 'Mail notes to sprints@example.org first.'];
  const long = (n) => { let x = ''; for (let i = 0; x.length < n; i++) x += para[i % para.length] + '\n'; x = x.slice(0, n); while (/\s$/.test(x)) x = x.slice(0, -1) + 'x'; return x; };
  const words = long(20000);
  const bin = path.join(T, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  try { fs.symlinkSync(BIN, path.join(bin, 'ravenry')); } catch { /* there */ }
  // The asker as an agent runs it: `ravenry ask` waiting in the foreground, its output read whole.
  const asker = (argv) => {
    const k = spawn(path.join(bin, 'ravenry'), [...argv, '--socket', SOCK, '--timeout', '60s'], { env: DENV, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    k.stdout.on('data', (x) => { out += x; });
    k.stderr.on('data', (x) => { err += x; });
    const done = new Promise((ok) => k.on('exit', (code) => ok({ code, out, err })));
    process.on('exit', () => { try { k.kill('SIGKILL'); } catch { /* gone */ } });
    return done;
  };
  const openOf = (title) => until(async () => ((await getj('/api/state')).body.checkpoints || []).find((x) => x.title === title && x.state === 'open') || null);
  const q1 = 'Long words: keep the smooth bar or the bands?';
  const got1 = asker(['ask', q1, '--option', 'Keep the smooth bar', '--option', 'Keep the bands']);
  const c1 = await openOf(q1);
  const a1 = await post('/api/checkpoints/answer', { id: c1 && c1.id, text: words, by: 'desktop' });
  const r1 = await got1;
  check('20,000 characters of words on an ask: taken whole', a1.status === 200 && a1.body.checkpoint.answer.text === words, `${a1.status} ${a1.text.slice(0, 200)}`);
  check(`the asking ravenry ask prints them whole, byte for byte, every one of their ${words.split('\n').length} lines, and exits 0`, words.split('\n').length > 100 && r1.code === 0 && r1.out === words + '\n', `exit ${r1.code}, ${r1.out.length} of ${words.length + 1} characters; ${r1.err.slice(0, 200)}`);

  const pics = ['Bands', 'Bar'].map((l) => { const f = path.join(T, `${l}.png`); fs.writeFileSync(f, Buffer.from('89504e470d0a1a0a', 'hex')); return `${l}=${f}`; });
  const q2 = 'Long words: which header reads best?';
  const got2 = asker(['pick', q2, ...pics.flatMap((v) => ['--variant', v])]);
  const c2 = await openOf(q2);
  const a2 = await post('/api/checkpoints/answer', { id: c2 && c2.id, pick: { label: 'Bar', note: words }, by: 'desktop' });
  const r2 = await got2;
  check('a pick with 20,000 characters of note: taken whole', a2.status === 200 && a2.body.checkpoint.answer.pick.note === words, `${a2.status} ${a2.text.slice(0, 200)}`);
  check('the asking ravenry pick prints the note whole, byte for byte, its lines too, and exits 0', r2.code === 0 && r2.out === `Bar\nnote ${words}\n`, `exit ${r2.code}, ${r2.out.length} of ${words.length + 10} characters; ${r2.err.slice(0, 200)}`);

  const q3 = 'Long words: too long to send?';
  const got3 = asker(['ask', q3, '--option', 'Yes', '--option', 'No']);
  const c3 = await openOf(q3);
  const big = long(200 * 1024 + 4096);
  const a3 = await post('/api/checkpoints/answer', { id: c3 && c3.id, text: big, by: 'desktop' });
  const a3n = await post('/api/checkpoints/answer', { id: c3 && c3.id, pick: { label: 'x', note: big }, by: 'desktop' });
  const still = await openOf(q3);
  check('words past what a card takes are refused in words (413), the card still open', a3.status === 413 && a3.body && /^That is longer than a card takes: 200 KB at most, and this is \d+ KB\.$/.test(a3.body.error) && !!still, `${a3.status} ${a3.text.slice(0, 300)}`);
  check('a note past it too', a3n.status === 413 && /longer than a card takes/.test(a3n.body && a3n.body.error), `${a3n.status} ${a3n.text.slice(0, 300)}`);
  // A request far past it (its body over what the route reads) is refused in words too, never cut.
  const huge = await post('/api/checkpoints/answer', { id: c3 && c3.id, text: long(600 * 1024), by: 'desktop' });
  check('a body past what the route reads is refused in words (413)', huge.status === 413 && /longer than a card takes/.test(huge.body && huge.body.error) && !!(await openOf(q3)), `${huge.status} ${huge.text.slice(0, 300)}`);
  await post('/api/checkpoints/answer', { id: c3 && c3.id, choice: 1, by: 'desktop' });
  await got3;
}
dc.close && dc.close();
console.log(fails ? `\n${fails} failed (${T})` : `\nall passed (${T})`);
process.exit(fails ? 1 : 0);
