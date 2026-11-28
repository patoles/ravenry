#!/usr/bin/env node
// What a session did (server/trace.mjs, the phone's Trace page), on
// synthetic Claude Code transcripts written under .tmp/ (made-up projects,
// no model, no board):
// - each kind of call as its line: a read's lines, a search's files, an
//   edit's lines added and taken out (and its note, the one before it), a
//   new file's length, a run's tests passed, a failed run's own last line,
//   a commit's hash and message, a picture looked at, an agent; a call
//   still running;
// - a preview of an output (whole up to 10 lines, else head and tail), the
//   whole output by its ref, a picture by its ref; nothing for a ref that
//   is not a line's, or a call of another line;
// - the person's first words and the last reply;
// - paging backwards: every call once, in order, a record's calls never
//   split between two pages; a transcript that grew read from where it
//   stopped;
// - the steps' rule (public/desk-view.js traceGroups): a call under the
//   step open at its time (a Proof's minute included), before the plan,
//   a step ticked with no time, no plan;
// - an 80 MB transcript's newest page timed, cold and cached, and paged
//   back whole.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'trace-test-'));
process.env.RAVENRY_HOME = path.join(T, 'mc');
process.env.MC_CLAUDE_PROJECTS = path.join(T, 'claude-projects');
const DIR = path.join(process.env.MC_CLAUDE_PROJECTS, '-work-tide-tables');
fs.mkdirSync(DIR, { recursive: true });

const trace = await import('../server/trace.mjs');
const { traceGroups } = await import('../public/desk-view.js');

let failed = 0;
let passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (ok) passed++; else failed++; };

const CWD = '/work/tide-tables';
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
let clock = Date.parse('2026-11-20T09:00:00.000Z');
const at = (s = 30) => new Date((clock += s * 1000)).toISOString();
let n = 0;
const base = () => ({ cwd: CWD, sessionId: 'tide', isSidechain: false, uuid: `x${++n}` });
const you = (text) => ({ ...base(), type: 'user', timestamp: at(), message: { role: 'user', content: text } });
const said = (text) => ({ ...base(), type: 'assistant', timestamp: at(), message: { model: 'claude-opus-5-5', content: [{ type: 'text', text }] } });
const use = (id, name, input) => ({ ...base(), type: 'assistant', timestamp: at(), message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id, name, input }] } });
const uses = (list) => ({ ...base(), type: 'assistant', timestamp: at(), message: { model: 'claude-opus-5-5', content: list.map(([id, name, input]) => ({ type: 'tool_use', id, name, input })) } });
const got = (id, content, tur, err = false) => ({ ...base(), type: 'user', timestamp: at(5), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: err }] }, ...(tur ? { toolUseResult: tur } : {}) });
const end = () => ({ ...base(), type: 'system', subtype: 'turn_duration', durationMs: 1000, timestamp: at() });
const write = (f, recs) => fs.writeFileSync(f, recs.map((r) => JSON.stringify(r)).join('\n') + '\n');
const lines = (k, w = 'line') => Array.from({ length: k }, (_, i) => `${w} ${i + 1}`).join('\n');

// ------------------------------------------------------------ each kind of call
const F = path.join(DIR, 'kinds.jsonl');
write(F, [
  you('Add the spring tides to the table.'),
  use('t1', 'Read', { file_path: `${CWD}/src/table.js` }), got('t1', lines(48), { type: 'text', file: { filePath: `${CWD}/src/table.js`, content: lines(48), numLines: 48, startLine: 1, totalLines: 48 } }),
  use('t2', 'Grep', { pattern: 'spring', path: `${CWD}/src/` }), got('t2', 'Found 3 files', { mode: 'files_with_matches', numFiles: 3, filenames: ['a', 'b', 'c'] }),
  said('The table skips spring tides. Add them after the neap rows.'),
  use('t3', 'Edit', { file_path: `${CWD}/src/table.js`, old_string: 'a', new_string: 'b' }), got('t3', 'updated', { filePath: `${CWD}/src/table.js`, structuredPatch: [{ oldStart: 1, oldLines: 2, newStart: 1, newLines: 3, lines: [' x', '-y', '+z', '+w'] }] }),
  use('t4', 'Write', { file_path: `${CWD}/src/spring.js`, content: 'x' }), got('t4', 'created', { type: 'create', filePath: `${CWD}/src/spring.js`, content: lines(12), structuredPatch: [] }),
  use('t5', 'Bash', { command: 'npm test', description: 'Run the tests' }), got('t5', '9 tests completed, 9 passed', { stdout: '9 tests completed, 9 passed', stderr: '' }),
  use('t6', 'Bash', { command: './tools/check.sh' }), got('t6', lines(14, 'row') + '\n2 of 6 wrong: the moon is off by a day', { stdout: lines(14, 'row') + '\n2 of 6 wrong: the moon is off by a day', stderr: '' }, true),
  use('t7', 'Bash', { command: 'git commit -am "Spring tides"' }), got('t7', '[main 3f2e1d0] Spring tides\n 1 file changed', { stdout: '[main 3f2e1d0] Spring tides\n 1 file changed', stderr: '' }),
  use('t8', 'Read', { file_path: `${CWD}/shots/table.png` }), got('t8', [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG.toString('base64') } }], { type: 'image', file: { base64: '', type: 'image/png' } }),
  use('t9', 'Agent', { description: 'Check the moon phases', prompt: 'Check' }), got('t9', [{ type: 'text', text: 'done' }]),
  said('The spring tides are in.'),
  end(),
]);
let p = trace.tracePage(F);
const by = (id) => p.calls.find((c) => c.id === id) || {};
check('a page of every call, oldest first', !!p && p.calls.map((c) => c.id).join(',') === 't1,t2,t3,t4,t5,t6,t7,t8,t9' && p.before === null, p && p.calls.map((c) => c.id).join(','));
check('a read: its path from the folder, its lines', by('t1').kind === 'read' && by('t1').arg === 'src/table.js' && by('t1').res.lines === 48 && by('t1').out.more && by('t1').out.lines.length === 10, JSON.stringify(by('t1').res));
check('a search: its pattern and where, its files', by('t2').kind === 'search' && by('t2').arg === '"spring" in src/' && by('t2').res.files === 3, by('t2').arg);
check('an edit: lines added and taken out, the note before it', by('t3').kind === 'edit' && by('t3').res.add === 2 && by('t3').res.del === 1 && by('t3').why === 'The table skips spring tides' && by('t3').out.lines[0].startsWith('@@'), JSON.stringify([by('t3').res, by('t3').why]));
check('a new file: its length', by('t4').kind === 'edit' && by('t4').res.created && by('t4').res.lines === 12);
check('a run: its tests passed, green', by('t5').kind === 'run' && by('t5').res.passed === 9 && by('t5').cls === 'ok' && by('t5').arg === 'npm test');
check('a failed run: its last line\'s first clause, red', by('t6').res.text === '2 of 6 wrong' && by('t6').cls === 'bad' && by('t6').out.lines.length === 10 && by('t6').out.lines[4] === '...', JSON.stringify(by('t6').res));
check('a commit: its hash and message', by('t7').kind === 'commit' && by('t7').arg === '3f2e1d0' && by('t7').res.msg === 'Spring tides');
check('a picture looked at: its ref, no text', by('t8').kind === 'shot' && by('t8').res.looked && !!by('t8').pic && !by('t8').out);
check('an agent: its description', by('t9').kind === 'agent' && by('t9').arg === 'Check the moon phases');
check('the person\'s first words, the last reply', p.first && p.first.text === 'Add the spring tides to the table.' && p.reply && p.reply.text === 'The spring tides are in.');

// Whole output and picture, by ref; nothing for a ref of another line or not a line's start.
const whole = trace.traceOutput(F, by('t6').ref);
check('the whole output by its ref', !!whole && whole.text.split('\n').length === 15 && whole.text.endsWith('the moon is off by a day') && !whole.cut);
const pic = trace.traceImage(F, by('t8').pic);
check('the picture by its ref', !!pic && pic.type === 'image/png' && pic.bytes.equals(PNG));
const [off] = by('t6').ref.split('.');
check('nothing for a ref not at a line\'s start, or another call\'s id', trace.traceOutput(F, `${Number(off) + 1}.t6`) === null && trace.traceOutput(F, `${off}.t5`) === null && trace.traceOutput(F, 'x.t6') === null && trace.traceImage(F, by('t6').ref) === null);

// A call still running.
const R = path.join(DIR, 'running.jsonl');
write(R, [you('Run the long check.'), use('r1', 'Bash', { command: './tools/long-check.sh' })]);
p = trace.tracePage(R);
check('a call still running: said so, no reply yet', p.calls.length === 1 && p.calls[0].res.running && p.reply === null);
// It grows: read from where it stopped.
fs.appendFileSync(R, [got('r1', 'all 40 fine', { stdout: 'all 40 fine', stderr: '' }), said('All 40 are fine.'), end()].map((r) => JSON.stringify(r)).join('\n') + '\n');
p = trace.tracePage(R);
check('a transcript that grew: the call done, the reply read', p.calls[0].res.text === 'all 40 fine' && p.reply && p.reply.text === 'All 40 are fine.', JSON.stringify(p.calls[0].res));

// ------------------------------------------------------------ paging
const P = path.join(DIR, 'paged.jsonl');
const recs = [you('Tune every tile.')];
let k = 0;
for (let i = 0; i < 40; i++) {
  // Three calls in one record now and then (the model's parallel calls).
  if (i % 7 === 3) { const ids = [k++, k++, k++].map((x) => `p${x}`); recs.push(uses(ids.map((id) => [id, 'Read', { file_path: `${CWD}/t${id}.js` }]))); for (const id of ids) recs.push(got(id, 'x', null)); }
  else { const id = `p${k++}`; recs.push(use(id, 'Bash', { command: `echo ${id}` }), got(id, id, { stdout: id, stderr: '' })); }
}
write(P, recs);
const seen = [];
let cur = null, pages = 0;
do {
  const pg = trace.tracePage(P, { before: cur, limit: 7 });
  pages++;
  seen.unshift(...pg.calls.map((c) => c.id));
  cur = pg.before;
} while (cur && pages < 50);
check('paged back: every call once, in order', seen.length === k && new Set(seen).size === k && seen.every((id, i) => id === `p${i}`), `${seen.length} of ${k} in ${pages} pages`);
{
  // Page boundaries never fall inside one record: three calls of one record share a page.
  let ok = true;
  let c2 = null;
  do {
    const pg = trace.tracePage(P, { before: c2, limit: 7 });
    const ids = pg.calls.map((c) => Number(c.id.slice(1)));
    for (const r of recs) {
      const blocks = r.type === 'assistant' ? r.message.content.filter((b) => b.type === 'tool_use') : [];
      if (blocks.length < 2) continue;
      const here = blocks.filter((b) => ids.includes(Number(b.id.slice(1)))).length;
      if (here && here !== blocks.length) ok = false;
    }
    c2 = pg.before;
  } while (c2);
  check('a record\'s calls never split between pages', ok);
}
check('a cursor that is not one: refused', trace.tracePage(P, { before: 'abc' }) === null && trace.tracePage(P, { before: String(10 ** 12) }) === null);

// ------------------------------------------------------------ the steps' rule
const iso = (hm) => `2026-11-20T${hm}:00.000Z`;
const callAt = (id, t) => ({ id, at: t });
const plan = {
  startedAt: iso('10:00'),
  steps: [
    { n: 1, kind: 'do', state: 'done', at: iso('10:20') },
    { n: 2, kind: 'do', state: 'skip', at: null },
    { n: 3, kind: 'done', state: 'done', at: iso('10:40') },
    { n: 4, kind: 'do', state: 'now', at: null },
    { n: 5, kind: 'do', state: 'todo', at: null },
  ],
};
const calls = [
  callAt('a', '2026-11-20T09:58:00.000Z'), // before the plan
  callAt('b', '2026-11-20T10:00:30.000Z'), // in its first minute: step 1
  callAt('c', '2026-11-20T10:20:45.000Z'), // in the Proof's minute: still step 1
  callAt('d', '2026-11-20T10:21:01.000Z'), // after it: step 3 (step 2 skipped, ticked when step 1 was)
  { id: 'e', at: null }, // no time: with the one before it
  callAt('f', '2026-11-20T10:41:00.000Z'), // after step 3: the open step 4
];
const g = traceGroups(plan, calls);
const where = Object.fromEntries(g.flatMap((x) => x.calls.map((c) => [c.id, x.key])));
check('the rule: each call under the step open at its time', g[0].key === 'before' && where.a === 'before' && where.b === 'step:1' && where.c === 'step:1' && where.d === 'step:3' && where.e === 'step:3' && where.f === 'step:4' && g.find((x) => x.key === 'step:2').calls.length === 0 && g.find((x) => x.key === 'step:5').calls.length === 0, JSON.stringify(where));
const g2 = traceGroups(null, calls);
check('no plan: one group, every call in time order', g2.length === 1 && g2[0].key === 'all' && g2[0].calls.map((c) => c.id).join('') === 'abcdef');
const g3 = traceGroups({ startedAt: iso('10:00'), steps: [{ n: 1, kind: 'do', state: 'done', at: null }, { n: 2, kind: 'do', state: 'todo', at: null }] }, calls.slice(1));
check('a step ticked with no time: ticked when the one before it was (here, from the start)', g3[0].calls.length === 0 && g3[1].calls.length === 5);

// ------------------------------------------------------------ an 80 MB transcript, timed
{
  const L = path.join(DIR, 'long.jsonl');
  const fd = fs.openSync(L, 'w');
  const body = lines(40, 'case');
  const big = body.repeat(30);
  let i = 0;
  const put = (r) => fs.writeSync(fd, JSON.stringify(r) + '\n');
  put(you('Make every tile draw in under 50 ms.'));
  while (fs.fstatSync(fd).size < 80 * 1024 * 1024) {
    const id = `l${i}`;
    const kind = i % 4;
    if (kind === 0) { put(use(id, 'Read', { file_path: `${CWD}/src/p${i % 90}.js` })); put(got(id, big, { type: 'text', file: { filePath: `${CWD}/src/p.js`, content: big, numLines: 1200, startLine: 1, totalLines: 1200 } })); }
    else if (kind === 1) { put(use(id, 'Edit', { file_path: `${CWD}/src/p${i % 90}.js`, old_string: 'a', new_string: 'b' })); put(got(id, 'ok', { filePath: 'x', structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 2, lines: ['-a', '+b', '+c'] }], originalFile: big })); }
    else { put(use(id, 'Bash', { command: 'npm test' })); put(got(id, `${body}\n40 passed`, { stdout: `${body}\n40 passed`, stderr: '' })); }
    if (i % 30 === 0) put(said(`Round ${i}.`));
    i++;
  }
  put(said('Every tile is under 50 ms.'));
  put(end());
  fs.closeSync(fd);
  const size = fs.statSync(L).size;
  trace._reset();
  const t0 = performance.now();
  const pg = trace.tracePage(L);
  const ms = performance.now() - t0;
  console.log(`MEASURE  ${(size / 1048576).toFixed(1)} MB transcript, ${i} calls: newest page of ${pg.calls.length} calls in ${ms.toFixed(1)} ms (cold), ${(JSON.stringify(pg).length / 1024).toFixed(0)} KB as JSON`);
  check('an 80 MB transcript: its newest page in under 300 ms', pg.calls.length === trace.LIMIT && ms < 300 && pg.reply && pg.reply.text === 'Every tile is under 50 ms.', `${ms.toFixed(1)} ms`);
  const t1 = performance.now();
  trace.tracePage(L);
  const ms2 = performance.now() - t1;
  console.log(`MEASURE  the same page again (cached): ${ms2.toFixed(2)} ms`);
  check('read again unchanged: from the cache', ms2 < 40, `${ms2.toFixed(2)} ms`);
  const t2 = performance.now();
  let c = pg.before, pages = 1, all = pg.calls.length;
  while (c) { const q = trace.tracePage(L, { before: c }); all += q.calls.length; c = q.before; pages++; }
  console.log(`MEASURE  the whole ${(size / 1048576).toFixed(0)} MB paged back in ${pages} pages: ${(performance.now() - t2).toFixed(0)} ms`);
  check('paged back whole: every call', all === i, `${all} of ${i}`);
}

console.log(failed ? `\n${failed} failed, ${passed} passed  (scratch: ${T})` : `\nall ${passed} passed  (scratch: ${T})`);
fs.rmSync(T, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
