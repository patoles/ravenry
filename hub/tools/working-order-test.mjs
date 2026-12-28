#!/usr/bin/env node
// Working's order on the phone (2026-12-28: "Oldest sessions appear first"): at work now first, then the last to
// move, plans and sessions together. The Mac's is the self-test's desk_working_order.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import { deskModel } from '../public/desk-view.js';

let failed = 0;
const check = (n, ok, got = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : `: ${got}`}`); if (!ok) failed++; };
const work = (id, working, startedAt, activeAt, over = {}) => ({ id, project: id, title: id, state: 'moving', working, startedAt, activeAt, calls: [], sessions: [], ...over });
const works = [
  work('idle-new-plan', false, '2026-12-25T14:00:00Z', '2026-12-25T14:32:00Z'),
  work('idle-old-plan', false, '2026-12-23T00:39:00Z', '2026-12-23T12:44:00Z'),
  work('idle-no-start', false, null, '2026-12-25T20:13:00Z'),
  work('busy-no-start', true, null, '2026-12-28T15:21:00Z'),
  work('driven', false, null, null, { drivenBy: { key: 'x/1', work: 'busy-no-start', line: 'Step 1' } }),
];
const row = { key: 'talk/1', project: 'talk', group: 'moving', since: '2026-12-28T15:25:00Z', cards: [] };
const m = deskModel({ works, checkpoints: [], desk: { sessions: [row], waits: [] } }, Date.parse('2026-12-28T15:30:00Z'));
const got = m.moving.map((x) => (x.work ? x.work.id : x.row.key)).join(' ');
check('at work first, then the last to move', got === 'talk/1 busy-no-start idle-no-start idle-new-plan idle-old-plan', got);
check('a driven plan stays inside its row', (m.moving[1].also || []).map((w) => w.id).join() === 'driven');
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
