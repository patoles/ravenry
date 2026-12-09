#!/usr/bin/env node
// Every way a background agent ends ends its row on the Desk's background
// agents list (2026-12-09: "I don't always understand the listed agents,
// some seem unrelated to the current tasks?": agents that had finished long
// before stayed "running for 1 day" or "waiting on its own work, 16 hours").
// On a made-up transcript of the shapes Claude Code 2.1.335 writes
// (tools/fixtures/bg-endings.mjs):
// - a report handed back with no notification, its queued copy opening with
//   the harness's artifact note: done, its result there;
// - waiting on its own work, then "finished" under its task id alone: done;
// - finished, resumed with SendMessage ("Resuming agent"), finished again
//   under the SendMessage call's id: done at its second end, and running in
//   between;
// - a finish delivered after a resume but sent before it: still running;
// - stopped, "killed" under its task id alone: stopped;
// - started days ago and never heard end: "silent for 3 days" (state quiet),
//   never "running for 3 days", nor counted at work; one whose own
//   transcript (<session>/subagents/agent-<id>.jsonl) was written a minute
//   ago still runs;
// - the same read from a big transcript whose tail holds none of the
//   launches (bgBackfill, mergeBg);
// - the Desk's words for a quiet one (public/desk-view.js bgStatus).
// No board, no model, no terminal.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { endingsLines, ENDINGS as E } from './fixtures/bg-endings.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const TMP = fs.mkdtempSync(path.join(ROOT, '.tmp', 'nowline-bg-endings-test-'));

const { readTranscript } = await import('../server/transcript.mjs');
const nl = await import('../server/nowline.mjs');

let failed = 0, passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (ok) passed++; else failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NOW = Date.now();
const at = (m) => new Date(NOW - m * 60000).toISOString();
const write = (name, lines) => { const f = path.join(TMP, name); fs.writeFileSync(f, lines.join('\n') + '\n'); return f; };
// The live one's own transcript, written a minute ago, where Claude Code keeps it.
const ownFile = (f) => {
  const dir = path.join(f.replace(/\.jsonl$/, ''), 'subagents');
  fs.mkdirSync(dir, { recursive: true });
  const own = path.join(dir, `agent-${E.live.agent}.jsonl`);
  fs.writeFileSync(own, '{}\n');
  fs.utimesSync(own, new Date(NOW - 60000), new Date(NOW - 60000));
};

function endings(label, t) {
  const by = Object.fromEntries((t.bg || []).filter((x) => x.kind === 'agent').map((x) => [x.what, x]));
  const row = (k) => by[E[k].what] || {};
  check(`${label}: all seven read`, Object.keys(E).every((k) => by[E[k].what]), Object.keys(by).join(' | '));
  check(`${label}: a report handed back alone ends it, its result there (the artifact note above the frame)`, row('handback').state === 'done' && row('handback').endAt === at(35) && row('handback').resultAt === at(35), JSON.stringify(row('handback')));
  check(`${label}: waiting on its own work, then finished under its task id alone: done`, row('waitfinish').state === 'done' && row('waitfinish').endAt === at(25) && row('waitfinish').resultAt === at(25), JSON.stringify(row('waitfinish')));
  check(`${label}: resumed and finished again under the SendMessage's id: done at its second end`, row('resumed').state === 'done' && row('resumed').at === at(31) && row('resumed').endAt === at(20) && row('resumed').resultAt === at(20), JSON.stringify(row('resumed')));
  check(`${label}: a finish sent before its resume, read after: still running`, row('stalefinish').state === 'running' && row('stalefinish').at === at(28), JSON.stringify(row('stalefinish')));
  check(`${label}: stopped, "killed" under its task id alone: stopped`, row('stopped').state === 'stopped' && row('stopped').endAt === at(22), JSON.stringify(row('stopped')));
  check(`${label}: never heard end: still at work in the transcript (the line decides)`, row('old').state === 'waiting' && row('live').state === 'running');
  const bg = nl.bgOf(t, { now: NOW });
  const items = Object.fromEntries((bg ? bg.items : []).map((x) => [x.what, x]));
  check(`${label}: the line counts only the ones at work`, bg && bg.running === 2 && bg.names.join('|') === `${E.stalefinish.what}|${E.live.what}`, bg && nl.bgLine(bg, 200));
  check(`${label}: days old with no sign: quiet, never "running for 3 days", its last sign said`, items[E.old.what] && items[E.old.what].state === 'quiet' && items[E.old.what].lastAt === at(180), JSON.stringify(items[E.old.what]));
  check(`${label}: its own transcript written a minute ago: still running`, items[E.live.what] && items[E.live.what].state === 'running', JSON.stringify(items[E.live.what]));
  check(`${label}: the head counts a quiet one neither done nor at work`, bg && bg.done === bg.total - bg.running - 1, bg && bg.head);
  return bg;
}

// 1. Read whole.
const f1 = write('endings.jsonl', endingsLines({ cwd: '/tmp/endings', sessionId: 'endings', now: NOW }));
ownFile(f1);
const bg1 = endings('whole', readTranscript(f1));

// Between the resume and its second end: running again, from the resume.
const lines = endingsLines({ cwd: '/tmp/endings', sessionId: 'mid', now: NOW });
const cut = lines.findIndex((l) => l.includes('toolu_end_send_rs') && l.includes('"tool_result"'));
const tMid = readTranscript(write('mid.jsonl', lines.slice(0, cut + 1)));
const mid = (tMid.bg || []).find((x) => x.what === E.resumed.what);
check('resumed: at work again from the resume, its old end and result cleared', mid && mid.state === 'running' && mid.at === at(31) && !mid.endAt && !mid.resultAt, JSON.stringify(mid));
// A SendMessage queued to an agent still at work ("Message queued for delivery") resumes nothing.
const queued = [...lines.slice(0, cut - 1), JSON.stringify({ type: 'user', timestamp: at(31), message: { role: 'user', content: [{ tool_use_id: 'toolu_q', type: 'tool_result', content: 'queued' }] }, toolUseResult: { success: true, message: `Message queued for delivery to ${E.resumed.agent} at its next tool round.` } })];
const q = (readTranscript(write('queued.jsonl', queued)).bg || []).find((x) => x.what === E.resumed.what);
check('a message queued to it changes nothing: still done', q && q.state === 'done' && q.endAt === at(33), JSON.stringify(q));

// 2. A big transcript: the launches before the tail, every ending in it.
const f2 = write('big.jsonl', endingsLines({ cwd: '/tmp/endings', sessionId: 'big', now: NOW, pad: 1.5 * 1024 * 1024 }));
ownFile(f2);
let t2 = readTranscript(f2);
check('big: the tail holds none of the launches', !(t2.bg || []).some((x) => x.kind === 'agent'), String((t2.bg || []).length));
for (let i = 0; i < 40 && !(t2.bg || []).some((x) => x.kind === 'agent'); i++) { await sleep(100); fs.utimesSync(f2, new Date(), new Date(NOW + i * 1000)); t2 = readTranscript(f2) || t2; }
endings('big', t2);

// A quiet one whose last sign came before the oldest at work started is no part of this wave: left out.
const older = nl.bgOf({ bg: [{ id: 'q1', kind: 'agent', what: 'Days-old, silent', at: at(3000), lastAt: at(2900), state: 'running', agentId: null }, { id: 'r1', kind: 'agent', what: 'Started now', at: at(2), state: 'running' }] }, { now: NOW });
check('a quiet one older than the wave is left out of the list and the count', older && older.items.length === 1 && older.items[0].what === 'Started now' && nl.bgLine(older) === 'Agent working: Started now', older && JSON.stringify(older.items));
const only = nl.bgOf({ bg: [{ id: 'q1', kind: 'agent', what: 'Days-old, silent', at: at(3000), state: 'waiting' }] }, { now: NOW });
check('only quiet ones left: no line (nothing is at work)', only === null, JSON.stringify(only));

// 3. The Desk's words for each (desk-view.js bgStatus, en.json).
const strings = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'shared', 'strings', 'en.json'), 'utf8'));
const tr = (k, v = {}) => String(strings[k] || k).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
const { bgStatus } = await import('../public/desk-view.js');
const said = Object.fromEntries(bg1.items.map((x) => [x.what, bgStatus(x, tr, NOW)]));
check('desk: a quiet one says how long it has been silent', /^silent for 3 h(ours?)?$/.test(said[E.old.what] || ''), said[E.old.what]);
check('desk: the others as before', said[E.handback.what] === 'done 35 min ago' && said[E.stopped.what] === 'stopped' && /^running for /.test(said[E.stalefinish.what] || ''), JSON.stringify(said));

fs.rmSync(TMP, { recursive: true, force: true });
console.log(failed ? `${failed} failed, ${passed} passed` : `all ${passed} passed`);
process.exit(failed ? 1 : 0);
