#!/usr/bin/env node
// The calls the person saw and left unanswered (server/seen.mjs, the
// seen-cards picture B): a record by the Desk's key and mark, a changed
// mark replacing it, a bad key refused, the state's view of the calls still
// listed, a record of a call no longer listed dropped once it is old, and
// the records kept across a restart. Never touches the real ~/.ravenry.
//
// Usage: node tools/seen-test.mjs
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import * as seen from '../server/seen.mjs';

let fails = 0, passes = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : ''}`); if (ok) passes++; else fails++; };

fs.rmSync(seen.FILE, { force: true });
seen._reset();
const t0 = Date.parse('2026-12-01T10:00:00Z');
const a = seen.noteSeen({ key: 'cp:c1', mark: 'c1|Which tilt?|1', device: 'phone' }, t0);
check('records_a_call', a.ok && a.changed, a);
check('same_mark_no_change', seen.noteSeen({ key: 'cp:c1', mark: 'c1|Which tilt?|1' }, t0 + 1000).changed === false);
check('changed_mark_replaces', seen.noteSeen({ key: 'cp:c1', mark: 'c1|Which tilt?|2', device: 'mac' }, t0 + 2000).changed === true);
check('bad_key_refused', seen.noteSeen({ key: 'nope', mark: 'x' }).status === 400 && seen.noteSeen({ key: 'cp:c2' }).status === 400);
seen.noteSeen({ key: 's:paper-boat/ravenry:p1', mark: '2026-12-01T09:00:00Z|' }, t0);
seen.noteSeen({ key: 'hand:w1:0', mark: 'proof1|1' }, t0);
const live = seen.liveKeys({ checkpoints: [{ id: 'c1', state: 'open' }], works: [{ id: 'w1' }], desk: { sessions: [{ key: 'paper-boat/ravenry:p1', group: 'calls' }] } });
check('live_keys', live('cp:c1') && live('s:paper-boat/ravenry:p1') && live('hand:w1:0') && !live('cp:gone') && !live('gate:w1'));
const v = seen.view(live, t0 + 3000);
check('view_marks_of_listed_calls', v['cp:c1'] === 'c1|Which tilt?|2' && v['hand:w1:0'] === 'proof1|1' && Object.keys(v).length === 3, v);
// A call answered: no longer listed; kept a while, then dropped.
const none = () => false;
check('gone_kept_a_while', Object.keys(seen.view(none, t0 + 3000)).length === 0 && JSON.parse(fs.readFileSync(seen.FILE, 'utf8')).seen['cp:c1']);
seen.view(none, t0 + seen.GONE_MS + 60000);
check('gone_dropped_once_old', !JSON.parse(fs.readFileSync(seen.FILE, 'utf8')).seen['cp:c1']);
// Kept across a restart.
seen.noteSeen({ key: 'gate:w2', mark: '2|Ship it?|2', device: 'browser' }, t0 + seen.GONE_MS + 70000);
seen._reset();
check('kept_across_restart', seen.view(() => true)['gate:w2'] === '2|Ship it?|2' && JSON.parse(fs.readFileSync(seen.FILE, 'utf8')).seen['gate:w2'].device === 'browser');
fs.rmSync(seen.FILE, { force: true });
console.log(`seen-test: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
