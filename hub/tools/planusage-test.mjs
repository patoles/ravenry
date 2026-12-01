#!/usr/bin/env node
// The plan usage meter (server/planusage.mjs, the plan usage picture A):
// each assistant's own numbers, real ones only. No hub, no model:
// - Claude Code's get_usage answer as 2.1.333 gave it live (fixture), read
//   from a stand-in claude (tools/fake-usage-claude.mjs) the way the hub
//   asks it: initialize then get_usage with skip_behaviors, stream-json,
//   only local settings, no session kept, never --bare, no key passed on;
// - a worker's rate_limit_event (every window kept), Codex's rate limits
//   from its worker and from its newest rollout (token_count.rate_limits);
// - the view: the tightest window across assistants for the chip, each
//   assistant's windows with their resets, when read and where; OpenCode
//   and Antigravity CLI's rows say they give no number; nothing known with
//   Claude Code in use is the empty chip, and with only OpenCode or
//   Antigravity CLI in use nothing is drawn; a window past its reset is
//   left out.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'planusage-test-'));
process.env.RAVENRY_HOME = path.join(T, 'home');
const pu = await import('../server/planusage.mjs');

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const is = (name, got, want) => check(name, eq(got, want), eq(got, want) ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const live = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'usage', 'claude-get-usage-2.1.333.json'), 'utf8'));
const u = pu.fromClaudeUsage(live);
is('get_usage, as 2.1.333 said it live: its plan, its weekly window and the model\'s own (five_hour null: no window open)', u, { plan: 'Max plan', windows: [
  { key: 'seven_day', label: 'Weekly', short: 'week', percent: 78, resetsAt: '2026-12-02T03:59:59.716Z' },
  { key: 'seven_day:Fable', label: 'Weekly, Fable', short: 'week, Fable', percent: 8, resetsAt: '2026-12-02T03:59:59.716Z' },
] });
is('get_usage with a five-hour window: 5-hour first', pu.fromClaudeUsage({ subscription_type: 'pro', rate_limits: { five_hour: { utilization: 34, resets_at: '2026-12-01T14:40:00Z' }, seven_day: { utilization: 62, resets_at: '2026-12-02T05:00:00Z' } } }).windows.map((w) => [w.label, w.percent]), [['5-hour', 34], ['Weekly', 62]]);
is('get_usage of an account with no plan numbers: none', pu.fromClaudeUsage({ rate_limits_available: false, rate_limits: null }), null);

// A worker's rate_limit_event: every window it named.
is('a worker\'s rate_limit_event: each window, utilization 0 to 1 as percent', pu.fromClaudeLimit({ status: 'allowed', unifiedWindows: { seven_day: { utilization: 0.62, resetsAt: 1796184000 }, five_hour: { utilization: 0.34, resetsAt: 1796150000 } } }).map((w) => [w.label, w.percent, w.resetsAt]),
  [['5-hour', 34, new Date(1796150000 * 1000).toISOString()], ['Weekly', 62, new Date(1796184000 * 1000).toISOString()]]);
is('Codex from its worker: 30-day, its plan', pu.fromCodexLimit({ kind: 'codex', primary: { usedPercent: 2, windowDurationMins: 43200, resetsAt: 1796382179 }, secondary: null, planType: 'free' }), { plan: 'Free plan', windows: [{ key: 'w43200', label: '30-day', short: '30 d', percent: 2, resetsAt: new Date(1796382179 * 1000).toISOString() }] });

// The newest rollout's rate limits (a scratch CODEX_HOME), with its folder.
const home = path.join(T, 'codex');
const day = path.join(home, 'sessions', '2026', '11', '30');
fs.mkdirSync(day, { recursive: true });
const ro = (id, cwd, ts, used) => [
  { timestamp: ts, type: 'session_meta', payload: { id, cwd } },
  { timestamp: ts, type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { total_tokens: 10 } }, rate_limits: { limit_id: 'codex', primary: { used_percent: used, window_minutes: 43200, resets_at: 1796382179 }, secondary: null, plan_type: 'free' } } },
].map((x) => JSON.stringify(x)).join('\n') + '\n';
fs.writeFileSync(path.join(day, 'rollout-a.jsonl'), ro('a', '/work/old', '2026-11-30T09:00:00.000Z', 1));
fs.utimesSync(path.join(day, 'rollout-a.jsonl'), new Date(Date.now() - 60000), new Date(Date.now() - 60000));
fs.writeFileSync(path.join(day, 'rollout-b.jsonl'), ro('b', '/work/notes-app', '2026-11-30T10:31:00.000Z', 2));
const nr = pu.newestRollout(home);
is('the newest rollout: its rate limits, when, its folder', nr && [nr.at, nr.cwd, nr.rateLimits.primary.used_percent], ['2026-11-30T10:31:00.000Z', '/work/notes-app', 2]);

// collect: a Claude Code worker's stream and the rollout; the project by its folder.
pu._reset();
const changed = pu.collect({ workers: [{ assistant: 'claude', project: 'chord-lab', st: { limitAt: '2026-12-01T10:52:00.000Z', account: { subscriptionType: 'max' }, limit: { unifiedWindows: { five_hour: { utilization: 0.34, resetsAt: Date.parse('2026-12-01T14:40:00Z') / 1000 }, seven_day: { utilization: 0.62, resetsAt: Date.parse('2026-12-03T05:00:00Z') / 1000 } } } } }],
  projectOf: (cwd) => (cwd === '/work/notes-app' ? 'notes-app' : null), home });
const now = Date.parse('2026-12-01T11:00:00Z');
const v = pu.view({ inUse: ['claude', 'codex', 'opencode', 'antigravity'], now });
check('collected from both', changed && v && v.assistants.length === 4, JSON.stringify(v));
is('the chip: the tightest window across assistants', v.tightest, { assistant: 'claude', name: 'Claude Code', short: 'week', label: 'Weekly', percent: 62 });
is('Claude Code\'s row: its plan, when read and where, 5-hour then Weekly', [v.assistants[0].name, v.assistants[0].plan, v.assistants[0].at, v.assistants[0].project, v.assistants[0].windows.map((w) => `${w.label} ${w.percent}`)], ['Claude Code', 'Max plan', '2026-12-01T10:52:00.000Z', 'chord-lab', ['5-hour 34', 'Weekly 62']]);
is('Codex\'s row: from its rollout, its project by its folder', [v.assistants[1].plan, v.assistants[1].project, v.assistants[1].from, v.assistants[1].windows.map((w) => `${w.label} ${w.percent}`)], ['Free plan', 'notes-app', 'rollout', ['30-day 2']]);
is('OpenCode and Antigravity CLI say they give no number', v.assistants.slice(2).map((a) => [a.name, !!a.none, !a.windows]), [['OpenCode', true, true], ['Antigravity CLI', true, true]]);
// A newer reading wins; an older one is not kept.
check('an older reading does not replace a newer one', !pu.note('claude', { windows: [{ key: 'seven_day', label: 'Weekly', short: 'week', percent: 1, resetsAt: '2026-12-03T05:00:00Z' }], at: '2026-12-01T10:00:00.000Z', from: 'usage' }));
// A window past its reset says nothing true: left out.
const later = pu.view({ inUse: ['claude'], now: Date.parse('2026-12-01T15:00:00Z') });
is('a window past its reset is left out', later.assistants[0].windows.map((w) => w.label), ['Weekly']);
// Nothing known: the empty chip with Claude Code or Codex in use; nothing at all with only OpenCode or Antigravity CLI.
pu._reset();
fs.rmSync(pu.FILE, { force: true });
const e1 = pu.view({ inUse: ['claude', 'opencode'], now });
check('nothing known, Claude Code in use: "Plan usage", no tightest, the phone\'s line', !!e1 && e1.tightest === null && e1.empty && e1.empty.chip === 'Plan usage' && /no number yet/.test(e1.empty.line), JSON.stringify(e1));
is('nothing known, only OpenCode and Antigravity CLI: not drawn', pu.view({ inUse: ['opencode', 'antigravity'], now }), null);
// Kept across a hub restart.
pu.note('codex', { windows: [{ key: 'w43200', label: '30-day', short: '30 d', percent: 2, resetsAt: '2026-12-29T00:00:00Z' }], at: '2026-12-01T10:31:00.000Z', project: 'notes-app', from: 'rollout' });
pu._reset();
check('kept across a restart', (pu.view({ inUse: [], now }) || { assistants: [] }).assistants.some((a) => a.id === 'codex' && a.project === 'notes-app'));

// Claude Code asked as the hub asks it: a stand-in, its flags and environment.
pu._reset();
fs.rmSync(pu.FILE, { force: true });
const LOG = path.join(T, 'fake.log');
const env = { ...process.env, RAVENRY_USAGE_CLAUDE: path.join(HERE, 'fake-usage-claude.mjs'), FAKE_USAGE_LOG: LOG, ANTHROPIC_API_KEY: 'sk-test-not-a-key', RAVENRY_SESSION: 'x' };
const t0 = Date.now();
const got = await pu.readClaude({ env });
const lines = fs.readFileSync(LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const start = lines[0];
check('asked: a reading came, quickly', got === true && Date.now() - t0 < 10000, `${Date.now() - t0} ms`);
check('its flags: stream-json in and out, only local settings, no MCP, no session kept, never --bare', eq(start.argv, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources', 'local', '--strict-mcp-config', '--no-session-persistence']) && !start.argv.includes('--bare'), JSON.stringify(start.argv));
check('no key passed on, no RAVENRY_ variable, in its own empty folder', start.key === false && start.ravenry.length === 0 && start.cwd.endsWith(path.join('home', 'usage-read')) && fs.readdirSync(start.cwd).length === 0, JSON.stringify(start));
is('what it sent: initialize, then get_usage with skip_behaviors, nothing else (no user turn)', lines.slice(1).map((l) => l.request || l.notControl), ['initialize', 'get_usage']);
check('get_usage asked with skip_behaviors', lines.some((l) => l.request === 'get_usage' && l.skip === true));
const v2 = pu.view({ inUse: ['claude'], now });
check('its reading in the view: Max plan, Weekly 78%, no project, from usage', v2 && v2.assistants[0].plan === 'Max plan' && v2.assistants[0].windows[0].percent === 78 && v2.assistants[0].project === null && v2.assistants[0].from === 'usage' && v2.tightest.percent === 78, JSON.stringify(v2 && v2.assistants[0]));
// Off in a test hub: no stand-in, a test's environment, nothing asked.
check('never asked from a test without its stand-in', pu.mayAsk({ TEST_RAVENRY: '1' }) === false && pu.mayAsk({ RAVENRY_USAGE: 'off', HOME: os.homedir() }) === false);

console.log(failed ? `\n${failed} failed (${T})` : `\nall passed (${T})`);
process.exit(failed ? 1 : 0);
