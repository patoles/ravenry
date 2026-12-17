#!/usr/bin/env node
// A turn that ended must not show as working because of shells nothing
// waits on. On 2026-12-17 a session's every Stop listed nine background
// shells Claude Code still held as running: endless `until ! pgrep -f ...`
// loops two of its subagents had started the day before and left behind
// when they finished. Their launch lines were in subagent transcripts the
// check never read (the newest 96 MB of 1.7 GB, 16 MB of each), and a shell
// named nowhere counted as running, so the board said "working" after
// every turn's end (the Desk row, the phone's row and the chat's live
// bubble) until Claude Code's idle notice a minute later, and its hand-off
// stayed queued on "9 background tasks running".
//
// This builds the same shape: a session whose finished subagent started
// nine shells near the start of a transcript longer than the 16 MB the
// check reads of it, then checks:
//   - the hooks' answer (runningTasks) and the board's (runningTasksAsync)
//     count none of them;
//   - the events hook records the Stop with background_tasks 0, and the
//     board's state for it is at rest, not working;
//   - what does still count: a shell the session itself started and that
//     has not finished, a shell a still running subagent started, a
//     Monitor the session started; and what does not: a finished one, one
//     named nowhere, one whose subagent finished.
// Usage: node tools/stop-left-shells-test.mjs
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const T = path.join(ROOT, '.tmp', `stop-left-shells-${process.pid}`);
fs.rmSync(T, { recursive: true, force: true });
fs.mkdirSync(T, { recursive: true });
const HOME = path.join(T, 'home');
process.env.RAVENRY_HOME = HOME;
const tasks = await import('../server/tasks.mjs');
const { summarize } = await import('../server/events.mjs');
const { eventState } = await import('../server/state.mjs');

let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) fails++; };

const at = (k) => new Date(Date.now() - 60000 + k * 1000).toISOString();
const rec = (o) => JSON.stringify(o) + '\n';
const note = (id, status) => rec({ type: 'user', timestamp: at(1), message: { role: 'user', content: `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n<summary>done</summary>\n</task-notification>` } });
const agent = (id) => rec({ type: 'user', timestamp: at(1), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-' + id, content: `Async agent launched. agentId: ${id}` }] }, toolUseResult: { isAsync: true, status: 'async_launched', agentId: id } });
// How Claude Code words a shell sent to the background, by the call or after 180 s.
const shell = (id, moved = false) => rec({ type: 'user', timestamp: at(1), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-' + id, content: moved ? `Command was moved to the background (ID: ${id}) after running for 180s. You will be notified when it completes.` : `Command running in background with ID: ${id}.` }] }, toolUseResult: { backgroundTaskId: id, stdout: '', stderr: '' } });
const monitor = (id) => rec({ type: 'user', timestamp: at(1), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_m', content: `Monitor started (task ${id}, timeout 600000ms)` }] } });
const filler = (n) => { let s = ''; const line = rec({ type: 'assistant', timestamp: at(0), message: { role: 'assistant', content: [{ type: 'text', text: 'x'.repeat(900) }] } }); for (let k = 0; k < n; k++) s += line; return s; };
const reply = rec({ type: 'assistant', timestamp: at(2), message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'None of my agents is running.' }] } });

const SID = '0605a0f0-1111-4222-8333-444444444444';
const dir = path.join(T, 'projects', '-x-wikimile-android-plan-ios2-captures');
const main = path.join(dir, SID + '.jsonl');
const subDir = path.join(dir, SID, 'subagents');
fs.mkdirSync(subDir, { recursive: true });

// The session: two agents done (aOldOne, aOldTwo), one still running
// (aLiveOne), its own shells (one still running, one finished), its own
// Monitor still open, then its last reply.
fs.writeFileSync(main, filler(200) + agent('aOldOne') + agent('aOldTwo') + agent('aLiveOne') + shell('bMine0001') + shell('bMine0002') + note('bMine0002', 'completed') + monitor('mMine0001')
  + filler(200) + note('aOldOne', 'completed') + note('aOldTwo', 'completed') + reply);
// The finished subagents' transcripts: their shells launched near the start,
// then more than the 16 MB the check reads of one (about 17.5 MB).
const orphans = ['bahmx0t0z', 'bh4t1dvhu', 'bhx3f3k54', 'budcm8c41', 'bhitr8tjj', 'bjw5aawe0', 'bzto40q16', 'b37deaqr6', 'b46sev1lb'];
fs.writeFileSync(path.join(subDir, 'agent-aOldOne.jsonl'), filler(10) + orphans.slice(0, 6).map((id) => shell(id, true)).join('') + filler(19000));
fs.writeFileSync(path.join(subDir, 'agent-aOldTwo.jsonl'), filler(10) + orphans.slice(6).map((id) => shell(id, true)).join('') + filler(200));
// The running subagent's transcript: one shell of its own.
fs.writeFileSync(path.join(subDir, 'agent-aLiveOne.jsonl'), filler(10) + shell('bLiveSub1') + filler(10));

const listed = (ids, type = 'shell') => ids.map((id) => ({ id, type, status: 'running', description: 'x' }));
const input = (bg) => ({ session_id: SID, transcript_path: main, cwd: dir, hook_event_name: 'Stop', stop_hook_active: false, last_assistant_message: 'None of my agents is running.', background_tasks: bg });
const ids = (list) => list.map((t) => t.id).sort().join(',');

// 1. The real Stop: only the nine left-behind shells listed.
const real = input(listed(orphans));
const s1 = tasks.runningTasks(real);
const a1 = await tasks.runningTasksAsync(real);
check('nine shells finished subagents left behind: none running (hooks)', s1.length === 0, ids(s1));
check('the same on the board (runningTasksAsync)', a1.length === 0, ids(a1));

// 2. The events hook records that Stop, and the board's state is at rest.
const env = { ...process.env, RAVENRY_HOME: HOME, MC_BOARD_URL: 'http://127.0.0.1:4619' };
for (const k of Object.keys(env)) if (/^(CMUX_|RAVENRY_PANE|RAVENRY_SOCKET)/.test(k)) delete env[k];
const run = (ev, extra = {}) => spawnSync(process.execPath, [path.join(ROOT, 'hooks', 'events.mjs')], { env, input: JSON.stringify({ ...input([]), hook_event_name: ev, ...extra }), encoding: 'utf8' });
run('UserPromptSubmit', { prompt: 'I see an agent still working' });
run('Stop', { background_tasks: real.background_tasks });
const evs = (() => { try { return fs.readFileSync(path.join(HOME, 'events', SID + '.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } })();
const stop = evs.filter((e) => e.event === 'Stop').pop();
check('the events hook records the Stop with background_tasks 0', !!stop && stop.background_tasks === 0, stop ? `background_tasks ${stop.background_tasks}` : `no Stop recorded (${evs.length} events)`);
const settings = { questionHours: 12, handbackHours: 24, eventWorkingHours: 3 };
const st = stop ? eventState({ ev: summarize(SID, evs), screen: null, screenAt: null, title: null, transcript: null }, settings, Date.now()) : null;
check('its turn ended, so the board says at rest, not working', !!st && st.state !== 'working' && st.state === 'handback', st ? `${st.state}: ${st.reasons.join('; ')}` : 'no state');

// 3. What still counts, and what does not.
const mix = input([
  ...listed(orphans.slice(0, 2)),
  ...listed(['bMine0001', 'bMine0002', 'bNowhere1', 'bLiveSub1']),
  ...listed(['mMine0001', 'mArtifact'], 'monitor'),
  ...listed(['aLiveOne'], 'subagent'),
]);
const want = 'aLiveOne,bLiveSub1,bMine0001,mMine0001';
const s3 = ids(tasks.runningTasks(mix));
const a3 = ids(await tasks.runningTasksAsync(mix));
check('running: its own open shell and Monitor, a running subagent and that subagent\'s shell; not: finished, named nowhere, left behind, a watch no Monitor call started', s3 === want, s3);
check('the same on the board', a3 === want, a3);
const noOwner = input(listed(['bLiveSub1']));
check('a subagent\'s shell with its subagent no longer listed: not running', tasks.runningTasks(noOwner).length === 0 && (await tasks.runningTasksAsync(noOwner)).length === 0);
const mine = input(listed(['bMine0001', ...orphans]));
run('UserPromptSubmit', { prompt: 'go on' });
run('Stop', { background_tasks: mine.background_tasks });
const evs2 = fs.readFileSync(path.join(HOME, 'events', SID + '.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const st2 = eventState({ ev: summarize(SID, evs2), screen: null, screenAt: null, title: null, transcript: null }, settings, Date.now());
check('its own shell still running: working, waiting on 1 background task', st2 && st2.state === 'working' && st2.reasons.some((r) => r === 'waiting on 1 background task'), st2 ? `${st2.state}: ${st2.reasons.join('; ')}` : 'no state');

fs.rmSync(T, { recursive: true, force: true });
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
