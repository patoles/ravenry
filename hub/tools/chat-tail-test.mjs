#!/usr/bin/env node
// A chat open while its session writes (server/chat.mjs `tail`,
// server/chatwatch.mjs), on small synthetic Claude Code transcripts under
// .tmp/ (made-up words, no model, no board):
// - a tail read gives the newest exchanges back to the one holding the
//   offset sent, each item's `x` its exchange's start, and `next`; the
//   client's items before `before` and the tail's items after it are the
//   newest page item for item, after one write, after several exchanges,
//   and while a turn runs (its steps marked running) and once it ended;
// - a tail too far back reads the newest page, `reset`; a tail past the
//   end, or one with a cursor, is refused;
// - the watcher tells a write within 100 ms (its key and the file's size),
//   once for writes close together; a file replaced is watched again; a
//   chat let go after WATCH_MAX others were read.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'chat-tail-test-'));
process.env.RAVENRY_HOME = path.join(T, 'mc');
process.env.MC_CLAUDE_PROJECTS = path.join(T, 'claude-projects');
const DIR = path.join(process.env.MC_CLAUDE_PROJECTS, '-work-seed-bank');
fs.mkdirSync(DIR, { recursive: true });

const chat = await import('../server/chat.mjs');
const watch = await import('../server/chatwatch.mjs');

let failed = 0;
let passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + String(extra).slice(0, 600) : ''}`); if (ok) passed++; else failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let clock = Date.parse('2026-12-01T09:00:00.000Z');
const at = () => new Date((clock += 5000)).toISOString();
const SID = 'bbbbbbbb-0000-4000-8000-000000000001';
const base = { cwd: '/work/seed-bank', sessionId: SID, isSidechain: false };
let n = 0;
const you = (text) => ({ ...base, type: 'user', uuid: `u${++n}`, timestamp: at(), message: { role: 'user', content: text } });
const said = (text) => ({ ...base, type: 'assistant', uuid: `a${++n}`, timestamp: at(), message: { model: 'claude-opus-5-5', content: [{ type: 'text', text }] } });
const tool = (id, description) => ({ ...base, type: 'assistant', uuid: `a${++n}`, timestamp: at(), message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'ls', description } }] } });
const result = (id) => ({ ...base, type: 'user', uuid: `r${++n}`, timestamp: at(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
const end = () => ({ ...base, type: 'system', subtype: 'turn_duration', durationMs: 3000, timestamp: at() });
const F = path.join(DIR, SID + '.jsonl');
const add = (...recs) => fs.appendFileSync(F, recs.map((r) => JSON.stringify(r)).join('\n') + '\n');

// What a client holds after a tail read (as the phone and the Mac merge it): its items from before `before`, the tail's after.
function merge(items, page) {
  if (page.reset) return page.items.slice();
  const lo = Number(page.before || 0);
  let keep = items.filter((x) => !(x.x != null && x.x >= lo));
  // What has no exchange of its own (the live item, a card answered on the board) after the last kept item goes too.
  let k = keep.length;
  while (k > 0 && keep[k - 1].x == null) k--;
  keep = keep.slice(0, k);
  const seen = new Set(keep.filter((x) => x.checkpoint).map((x) => x.checkpoint));
  return keep.concat(page.items.filter((x) => !(x.checkpoint && x.from === 'board' && seen.has(x.checkpoint))));
}
const plain = (items) => JSON.stringify(items.map(({ x, ...it }) => it));
const all = (opts) => { let out = []; let p = chat.chatPage(F, { limit: 200, ...opts }); out = p.items; while (p.before) { p = chat.chatPage(F, { before: p.before, limit: 200, ...opts }); out = p.items.concat(out); } return out; };

// ------------------------------------------------------------ tails
{
  for (let i = 1; i <= 30; i++) add(you(`Sort packet ${i}`), tool(`t${i}`, `Count the seeds of packet ${i}`), result(`t${i}`), said(`Packet ${i} has ${i * 7} seeds.`), end());
  const p0 = chat.chatPage(F, { running: false });
  check('a page: each item\'s x its exchange\'s start, next the newest one\'s', p0.items.every((x) => typeof x.x === 'number') && p0.next === String(p0.items[p0.items.length - 1].x) && Number(p0.before) === p0.items[0].x, JSON.stringify({ next: p0.next, before: p0.before, x: p0.items.slice(-3).map((x) => x.x) }));
  let held = all({ running: false });
  let next = p0.next;
  // One reply more.
  add(you('Sort packet 31'), said('Packet 31 has 217 seeds.'), end());
  let t1 = chat.chatPage(F, { tail: next, running: false });
  check('a tail: only the exchanges from the one it held', !!t1 && t1.tail === true && !t1.reset && t1.items.length === 5 && t1.items[0].text === 'Sort packet 30' && t1.items[t1.items.length - 1].text === 'Packet 31 has 217 seeds.', JSON.stringify(t1 && t1.items.map((x) => x.kind)));
  held = merge(held, t1);
  check('merged: the same as reading it all again', plain(held) === plain(all({ running: false })), `${held.length} items`);
  next = t1.next;
  // Several exchanges at once.
  for (let i = 32; i <= 36; i++) add(you(`Sort packet ${i}`), said(`Packet ${i} done.`), end());
  const t2 = chat.chatPage(F, { tail: next, running: false });
  held = merge(held, t2);
  check('several exchanges since: merged the same as reading it all again', plain(held) === plain(all({ running: false })) && t2.items.length === 12, `${t2.items.length} in the tail`);
  next = t2.next;
  // A turn that runs: its steps marked running, then it ends.
  add(you('Label every packet'), tool('l1', 'Print the labels'), result('l1'));
  const t3 = chat.chatPage(F, { tail: next, running: true, live: { text: 'Printing the labels', at: at() } });
  held = merge(held, t3);
  const live = held[held.length - 1];
  check('a running turn: its steps running, the live item last', live.kind === 'live' && live.x === undefined && held[held.length - 2].kind === 'steps' && held[held.length - 2].running === true, JSON.stringify(held.slice(-3).map((x) => [x.kind, x.running || false])));
  next = t3.next;
  add(tool('l2', 'Cut the labels'), result('l2'));
  const t4 = chat.chatPage(F, { tail: next, running: true, live: { text: 'Cutting the labels', at: at() } });
  held = merge(held, t4);
  check('the same turn on: its steps grew in place, one live item', held.filter((x) => x.kind === 'live').length === 1 && held[held.length - 2].count === 2 && plain(held.filter((x) => x.kind !== 'live')) === plain(all({ running: true }).filter((x) => x.kind !== 'live')), JSON.stringify(held.slice(-3)));
  add(said('Every packet is labelled.'), end());
  const t5 = chat.chatPage(F, { tail: t4.next, running: false });
  held = merge(held, t5);
  check('the turn ended: no live item, its steps not running, its reply', !held.some((x) => x.kind === 'live') && !held.some((x) => x.running) && held[held.length - 1].text === 'Every packet is labelled.' && plain(held) === plain(all({ running: false })), JSON.stringify(held.slice(-3).map((x) => x.kind)));
  // A command he ran while the turn runs (an exchange of its own, no turn of its own): the next tail goes back to
  // where the turn began, so its steps stop running there once it ends.
  add(you('Print the summary'), tool('s1', 'Sum the seeds'), result('s1'), { ...base, type: 'user', uuid: `u${++n}`, timestamp: at(), message: { role: 'user', content: '<bash-input>ls</bash-input>' } });
  const t6 = chat.chatPage(F, { tail: t5.next, running: true, live: { text: 'Summing', at: at() } });
  const turnAt = t6.items.find((x) => x.kind === 'you' && x.text === 'Print the summary').x;
  check('a turn running across two exchanges: next goes back to where it began', t6.next === String(turnAt) && t6.items[t6.items.length - 2].x > turnAt, JSON.stringify({ next: t6.next, turnAt, last: t6.items[t6.items.length - 2].x }));
  held = merge(held, t6);
  add(said('The summary is printed.'), end());
  const t7 = chat.chatPage(F, { tail: t6.next, running: false });
  held = merge(held, t7);
  check('that turn ended: merged the same as reading it all again, nothing running', plain(held) === plain(all({ running: false })) && !held.some((x) => x.running), JSON.stringify(held.slice(-4).map((x) => [x.kind, x.running || false])));
  check('a tail past the end, or with a cursor, refused', chat.chatPage(F, { tail: String(fs.statSync(F).size + 10) }) === null && chat.chatPage(F, { tail: '0', before: '100' }) === null && chat.chatPage(F, { tail: 'abc' }) === null);
}
// Too far back: the newest page, reset.
{
  const G = path.join(DIR, 'bbbbbbbb-0000-4000-8000-000000000002.jsonl');
  fs.writeFileSync(G, Array.from({ length: 150 }, (_, i) => [you(`Shelf ${i}`), tool(`g${i}`, `Count shelf ${i}`), result(`g${i}`), said(`Shelf ${i} counted.`), end()].map((r) => JSON.stringify(r)).join('\n')).join('\n') + '\n');
  const far = chat.chatPage(G, { tail: '0', running: false, limit: 40 });
  check('a tail too far back: the newest page, reset', !!far && far.reset === true && far.items.length >= 200 && far.items.length <= 210 && far.before != null, `${far && far.items.length} items`);
}

// ------------------------------------------------------------ the watcher
{
  const told = [];
  watch.onChange((key, size) => told.push({ key, size, at: Date.now() }));
  watch.watch('seed-bank/sf1', F);
  await sleep(50);
  const t0 = Date.now();
  add(said('One more line.'));
  for (let i = 0; i < 40 && !told.length; i++) await sleep(5);
  check('a write told within 100 ms, its key and size', told.length === 1 && told[0].key === 'seed-bank/sf1' && told[0].size === fs.statSync(F).size && told[0].at - t0 < 100, JSON.stringify(told.map((x) => ({ ...x, ms: x.at - t0 }))));
  told.length = 0;
  add(said('a')); add(said('b')); add(said('c'));
  await sleep(150);
  check('writes close together told once', told.length === 1, `${told.length} times`);
  // Replaced (a rename over it): watched again, told.
  told.length = 0;
  const tmp = F + '.new';
  fs.writeFileSync(tmp, fs.readFileSync(F, 'utf8') + JSON.stringify(said('Replaced.')) + '\n');
  fs.renameSync(tmp, F);
  for (let i = 0; i < 300 && !told.length; i++) await sleep(10);
  told.length = 0;
  await sleep(200);
  add(said('After the replace.'));
  for (let i = 0; i < 150 && !told.length; i++) await sleep(10);
  check('a file replaced is watched again', told.length >= 1, `${told.length} told`);
  // At most WATCH_MAX: the oldest read let go.
  for (let i = 0; i < watch.WATCH_MAX + 2; i++) watch.watch(`other/${i}`, F);
  check('at most WATCH_MAX chats watched, the oldest let go', watch.list().length === watch.WATCH_MAX && !watch.list().some((x) => x.key === 'seed-bank/sf1'), `${watch.list().length}`);
  watch._reset();
}

console.log(`\n${passed} passed, ${failed} failed`);
fs.rmSync(T, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
