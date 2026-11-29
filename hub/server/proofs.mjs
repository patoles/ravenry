// Proof records (docs/CHECKER.md, phase 2 steps 1 and 2): the evidence for
// a piece of work's done-when checks comes from a checker, never from the
// worker, and only the person accepts. Each proof is one typed record bound
// to one frozen check of one piece of work, and to the commit it proved.
//
// Who writes one:
// - the checker of that piece of work (`ravenry proof pass|fail|unproven`,
//   POST /api/works/proof): only from the pane the person or the hub named
//   its checker (bind(), POST /api/works/checker, a person-only route; in
//   step 3 the hub starts the checker and binds its pane itself). A pane of
//   the piece of work's own sessions can never be its checker, and a
//   request from any other pane, or from outside one, is refused;
// - the person, by hand (POST /api/works/prove, person-only): "Proven by
//   me" or "Not right", with a note and, from the phone, a photo; or, on a
//   failure sent back to its worker (step 5, POST /api/works/back), "Not a
//   real failure" (`person.override`). The
//   person's word sits on top of the latest record (`person`) and never
//   erases what the checker said: each one adds to `history`.
//
// The worker's Proof lines in BRIEF.md stay what they were (works.mjs
// judge, `proofs` on each check): shown as what the worker says. With the
// Checker setting off, nothing gates on the records; on (CHECKER.md step 4,
// works.mjs finish), ready needs them and the worker's lines no longer count.
// A checker run the hub started (server/checker.mjs) writes from its own
// pane; when it ends, the hub adds an unproven record for each check it
// said nothing on (addUnproven).
//
// What is kept where (mode 0600, the folders 0700):
// - <RAVENRY_HOME>/proofs/<work>/proofs.json: the records, oldest first;
// - <RAVENRY_HOME>/proofs/<work>/out/<id>.log: a run's output, capped at
//   OUT_MAX bytes (the rest cut, and the record says so);
// - <RAVENRY_HOME>/proofs/<work>/pics/<id>-<n>.<ext>: its pictures, and the
//   person's photo;
// - <RAVENRY_HOME>/proofs/checkers.json: which pane checks which piece of work.
//
// Rules the records follow (docs/CHECKER.md section 3):
// - "Never ran" is failed, not proven: a test proof whose after run found
//   no test, an output that says passed with a non-zero exit, a proven
//   record with an empty run, all become failed with the reason said.
// - Skipped is never proven (it is kept as unproven).
// - A proof is stale once the branch moved past its commit (staleness is
//   worked out where the head is known: works.mjs, with headOf()).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';

export const DIR = path.join(RAVENRY_HOME, 'proofs');
const CHECKERS = path.join(DIR, 'checkers.json');

/** The kinds a proof is (CHECKER.md section 3's table). */
export const KINDS = ['picture', 'flow', 'test', 'number', 'hand'];
/** What a record says about its check. */
export const VERDICTS = ['proven', 'failed', 'unproven'];
/** A run's output kept, in bytes. */
export const OUT_MAX = 2 * 1024 * 1024;
/** One picture, in bytes, and how many a record keeps. */
export const PIC_MAX = 12 * 1024 * 1024;
export const PICS_MAX = 6;
const TEXT_MAX = 2000;

const PIC_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.heic': 'image/heic' };
export const typeOf = (file) => PIC_TYPES[path.extname(String(file)).toLowerCase()] || null;

function fail(status, message) { const e = new Error(message); e.status = status; return e; }
const words = (x, max = TEXT_MAX) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, max);
const nowIso = () => new Date().toISOString();
const validWork = (w) => /^w[0-9a-f]{6,40}$/.test(String(w || ''));

function writeJson(file, obj) {
  assertDataWrite(file);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', { mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
}
function writeFile(file, buf) {
  assertDataWrite(file);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, buf, { mode: 0o600 });
}

// ------------------------------------------------------------ the store

const cache = new Map(); // work -> { records }

function folderOf(work) {
  if (!validWork(work)) throw fail(400, 'No such piece of work.');
  return path.join(DIR, work);
}

function load(work) {
  if (cache.has(work)) return cache.get(work);
  let d = { records: [] };
  try {
    const j = JSON.parse(fs.readFileSync(path.join(folderOf(work), 'proofs.json'), 'utf8'));
    if (Array.isArray(j.records)) d = { records: j.records };
  } catch { /* none yet */ }
  cache.set(work, d);
  return d;
}

function save(work) {
  writeJson(path.join(folderOf(work), 'proofs.json'), { version: 1, work, records: load(work).records });
}

/** Every record of a piece of work, oldest first. */
export function list(work) {
  if (!validWork(work)) return [];
  return load(work).records.slice();
}

/** A record by its id, with its piece of work, or null. */
export function byId(id) {
  if (!/^pf[0-9a-z]{6,16}$/.test(String(id || ''))) return null;
  let dirs = [];
  try { dirs = fs.readdirSync(DIR, { withFileTypes: true }).filter((e) => e.isDirectory() && validWork(e.name)).map((e) => e.name); } catch { /* none */ }
  for (const w of new Set([...cache.keys(), ...dirs])) {
    const r = load(w).records.find((x) => x.id === id);
    if (r) return { work: w, rec: r };
  }
  return null;
}

/** The latest record for one check of a piece of work (its key, "<occ>|<words>"), or null. */
export function latestFor(work, check) {
  const rs = list(work).filter((r) => r.check === check);
  return rs.length ? rs[rs.length - 1] : null;
}

const newId = () => 'pf' + crypto.randomBytes(6).readUIntBE(0, 6).toString(36).padStart(9, '0').slice(0, 9);

// ------------------------------------------------------------ checkers

let checkers = null;
function loadCheckers() {
  if (checkers) return checkers;
  try { const j = JSON.parse(fs.readFileSync(CHECKERS, 'utf8')); checkers = j && j.panes && typeof j.panes === 'object' ? j.panes : {}; } catch { checkers = {}; }
  return checkers;
}

/**
 * Name a pane the checker of a piece of work (the person's route, or the
 * hub when it starts one). `worker`: the panes of the piece of work's own
 * sessions, which can never check it. Null `pane` unbinds every checker of
 * that work.
 */
export function bind(work, pane, { by = 'board', worker = [] } = {}) {
  if (!validWork(work)) throw fail(400, 'No such piece of work.');
  const c = loadCheckers();
  if (pane == null) {
    let had = false;
    for (const [k, v] of Object.entries(c)) if (v.work === work) { delete c[k]; had = true; }
    writeJson(CHECKERS, { version: 1, panes: c });
    return had;
  }
  if (!/^p[0-9a-z]{4,40}$/i.test(String(pane))) throw fail(400, 'Name the pane by its id (p...).');
  if (worker.includes(pane)) throw fail(409, 'That pane runs this piece of work, so it cannot check it: the checker is another session.');
  c[pane] = { work, by, at: nowIso() };
  writeJson(CHECKERS, { version: 1, panes: c });
  return true;
}

/** The piece of work a pane checks, or null. */
export function checkerOf(pane) {
  const c = loadCheckers()[pane];
  return c ? c.work : null;
}

/** The panes that check a piece of work. */
export function checkersFor(work) {
  return Object.entries(loadCheckers()).filter(([, v]) => v.work === work).map(([k]) => k);
}

// ------------------------------------------------------------ a record from the checker

const num = (x) => (x === '' || x == null ? null : Number.isFinite(Number(x)) ? Number(x) : null);

function testRun(x) {
  if (!x || typeof x !== 'object') return null;
  const passed = num(x.passed), failed = num(x.failed);
  if (passed == null && failed == null) return null;
  const names = Array.isArray(x.names) ? x.names.slice(0, 50).map((n) => words(n, 200)).filter(Boolean) : [];
  return { passed: passed || 0, failed: failed || 0, ...(names.length ? { names } : {}), ...(num(x.exit) != null ? { exit: num(x.exit) } : {}) };
}

/**
 * Check and shape what a checker sent into a record (not saved). `b`: the
 * body of POST /api/works/proof as `ravenry proof` sends it. Applies the
 * rules above: a proof that never ran is failed, skipped is unproven.
 */
export function shape(b, { work, check, now = nowIso() } = {}) {
  const kind = String(b.kind || '').toLowerCase();
  if (!KINDS.includes(kind)) throw fail(400, `Say the kind of proof: ${KINDS.join(', ')}.`);
  let verdict = String(b.verdict || '').toLowerCase();
  if (verdict === 'pass' || verdict === 'passed') verdict = 'proven';
  if (verdict === 'fail') verdict = 'failed';
  if (verdict === 'skipped' || verdict === 'skip') verdict = 'unproven';
  if (!VERDICTS.includes(verdict)) throw fail(400, 'Say pass, fail or unproven.');
  const reason = words(b.reason);
  if (!reason) throw fail(400, 'Say why, in one line (--reason): what you saw, the number, the step that failed.');
  const rec = { id: newId(), work, check, kind, verdict, reason, startedAt: b.startedAt || null, endedAt: now, at: now };
  if (b.ask) rec.ask = words(b.ask, 400);
  if (b.reading) rec.reading = words(b.reading);
  for (const k of ['commit', 'base']) if (/^[0-9a-f]{7,40}$/.test(String(b[k] || ''))) rec[k] = String(b[k]);
  if (b.branch) rec.branch = words(b.branch, 200);
  if (b.method && typeof b.method === 'object') rec.method = { cmd: words(b.method.cmd, 1000) || null, cwd: words(b.method.cwd, 400) || null };
  else if (b.cmd) rec.method = { cmd: words(b.cmd, 1000), cwd: b.cwd ? words(b.cwd, 400) : null };
  const exit = num(b.exit);
  const seconds = num(b.seconds);
  if (exit != null || seconds != null) rec.run = { exit, seconds };
  // Typed evidence per kind.
  if (b.tests && typeof b.tests === 'object') {
    const before = testRun(b.tests.before), after = testRun(b.tests.after);
    if (before || after) rec.tests = { before, after };
  }
  if (b.number && typeof b.number === 'object') {
    const value = num(b.number.value);
    if (value != null) {
      const runs = Array.isArray(b.number.runs) ? b.number.runs.map(num).filter((x) => x != null).slice(0, 100) : [];
      rec.number = { value, unit: words(b.number.unit, 20) || null, limit: num(b.number.limit), op: ['<', '<=', '>', '>='].includes(b.number.op) ? b.number.op : null, runs, conditions: words(b.number.conditions, 400) || null };
    }
  }
  if (b.flow && Array.isArray(b.flow.steps)) {
    rec.flow = { steps: b.flow.steps.slice(0, 40).map((s) => ({ text: words(s && s.text, 300), ok: !!(s && s.ok), ...(s && s.saw ? { saw: words(s.saw, 300) } : {}) })).filter((s) => s.text) };
  }
  if (b.compare) rec.compare = words(b.compare, 400);
  // Never ran is failed, not proven.
  const why = [];
  if (rec.verdict === 'proven') {
    if (rec.run && rec.run.exit != null && rec.run.exit !== 0) why.push(`its run ended with exit ${rec.run.exit}`);
    if (kind === 'test') {
      const a = rec.tests && rec.tests.after;
      if (!a) why.push('it says no test count after the change');
      else if (a.passed + a.failed === 0) why.push('no test ran after the change');
      else if (a.failed > 0) why.push(`${a.failed} test${a.failed === 1 ? '' : 's'} still fail after the change`);
      const bf = rec.tests && rec.tests.before;
      if (bf && bf.passed + bf.failed === 0) why.push('no test ran before the change');
    }
    if (kind === 'number' && !rec.number) why.push('it says no number');
    if (kind === 'flow' && rec.flow && rec.flow.steps.some((s) => !s.ok)) why.push('a step of its flow failed');
    if (kind === 'hand') why.push('a check by hand is proven by the person only');
  }
  if (why.length) { rec.verdict = 'failed'; rec.reason = `${rec.reason} (taken as failed: ${why.join('; ')})`; rec.never = true; }
  return rec;
}

/** Keep a run's output with a record: capped at OUT_MAX bytes. */
function keepOutput(work, rec, text) {
  const buf = Buffer.from(String(text), 'utf8');
  const cut = buf.length > OUT_MAX;
  const keep = cut ? Buffer.concat([buf.subarray(0, OUT_MAX), Buffer.from(`\n[cut: ${buf.length - OUT_MAX} more bytes]\n`)]) : buf;
  const rel = `out/${rec.id}.log`;
  writeFile(path.join(folderOf(work), rel), keep);
  rec.run = { ...(rec.run || { exit: null, seconds: null }), output: rel, outputBytes: buf.length, ...(cut ? { cut: true } : {}) };
}

// A picture's bytes, only when they are one: PNG, JPEG, GIF, WebP or HEIC by their first bytes.
function picExt(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.length > 6 && buf.subarray(0, 4).toString('latin1') === 'GIF8') return '.gif';
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return '.webp';
  if (buf.length > 12 && buf.subarray(4, 8).toString('latin1') === 'ftyp' && /^(heic|heix|mif1|msf1)$/.test(buf.subarray(8, 12).toString('latin1'))) return '.heic';
  return null;
}

function keepPicture(work, rec, buf, n) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw fail(400, 'A picture is empty.');
  if (buf.length > PIC_MAX) throw fail(413, `A picture is ${Math.round(buf.length / 1e6)} MB: ${PIC_MAX / 1e6} MB at most.`);
  const ext = picExt(buf);
  if (!ext) throw fail(400, 'A picture is not a PNG, JPEG, GIF, WebP or HEIC image.');
  const rel = `pics/${rec.id}-${n}${ext}`;
  writeFile(path.join(folderOf(work), rel), buf);
  return rel;
}

/**
 * Add a checker's record (shape() first): its output text and pictures
 * ({ name, data: base64 }) kept beside it. Returns the record.
 */
export function add(work, b, { check, by }) {
  const rec = shape(b, { work, check });
  rec.by = { role: 'checker', pane: by.pane || null, surface: by.surface || null, model: by.model || null, run: by.run || null };
  rec.history = [];
  const pics = Array.isArray(b.pictures) ? b.pictures : [];
  if (pics.length > PICS_MAX) throw fail(400, `${PICS_MAX} pictures at most.`);
  rec.pictures = pics.map((p, i) => keepPicture(work, rec, Buffer.from(String((p && p.data) || ''), 'base64'), i));
  if (b.output != null && String(b.output).length) keepOutput(work, rec, b.output);
  if (rec.kind === 'picture' && rec.verdict === 'proven' && !rec.pictures.length) { rec.verdict = 'failed'; rec.reason += ' (taken as failed: a picture proof with no picture)'; rec.never = true; }
  load(work).records.push(rec);
  save(work);
  return rec;
}

/**
 * A record the hub writes for the checker's run when it ended without one
 * for a check (step 3): unproven, with why (its budget ran out, the person
 * stopped it, it ended with no word on it), bound to the run's commit. Kind
 * 'none': the checker never said how it would prove it.
 */
export function addUnproven(work, check, { reason, commit = null, run = null, model = null, pane = null } = {}) {
  const at = nowIso();
  const rec = { id: newId(), work, check, kind: 'none', verdict: 'unproven', reason: words(reason) || 'The checker ended without a proof for it', startedAt: null, endedAt: at, at, by: { role: 'checker', pane, surface: null, model, run, hub: true }, history: [], pictures: [] };
  if (/^[0-9a-f]{7,40}$/.test(String(commit || ''))) rec.commit = String(commit);
  load(work).records.push(rec);
  save(work);
  return rec;
}

// ------------------------------------------------------------ the person's word

/**
 * The person proves a check by hand, or says it is not right (step 2):
 * `verdict` 'proven' (Proven by me) or 'failed' (Not right), with a note and
 * a photo (a file the phone saved through the composer's route, copied in).
 * On top of the latest record when there is one (its history keeps what was
 * said before), else a new record of kind 'hand'. `commit`: the head the
 * person judged, when known. Returns the record.
 */
export function prove(work, check, { verdict, note = '', photo = null, by = 'board', commit = null, override = false } = {}) {
  if (verdict !== 'proven' && verdict !== 'failed') throw fail(400, 'Proven by me, or Not right.');
  const n = words(note, 1000);
  if (verdict === 'failed' && !n && !photo) throw fail(400, 'Say what is not right, in a few words (or add a photo from the phone).');
  const at = nowIso();
  let rec = latestFor(work, check);
  if (!rec) {
    rec = { id: newId(), work, check, kind: 'hand', verdict: 'unproven', reason: 'Proven by hand', at, endedAt: at, by: { role: 'person' }, history: [], pictures: [] };
    if (/^[0-9a-f]{7,40}$/.test(String(commit || ''))) rec.commit = commit;
    load(work).records.push(rec);
  }
  let photoRel = null;
  if (photo) {
    let buf;
    try { buf = fs.readFileSync(photo); } catch { throw fail(400, 'That photo is no longer there.'); }
    photoRel = keepPicture(work, rec, buf, `you-${(rec.history || []).length}`);
  }
  if (rec.person) rec.history = [...(rec.history || []), { ...rec.person, was: 'person' }];
  else rec.history = [...(rec.history || []), { verdict: rec.verdict, by: (rec.by && rec.by.role) || 'checker', at: rec.at, was: 'record' }];
  // `override`: Not a real failure (docs/CHECKER.md step 5), the person's word over a failed verdict, which stays.
  rec.person = { verdict, note: n || null, photo: photoRel, by, at, ...(/^[0-9a-f]{7,40}$/.test(String(commit || '')) ? { commit } : {}), ...(override ? { override: true } : {}) };
  save(work);
  return rec;
}

/** What a record says now: the person's word when given, else the record's. */
export const verdictOf = (rec) => (rec && rec.person ? rec.person.verdict : rec ? rec.verdict : null);

/** A record's file (its output, a picture), only inside its own folder. Null when it has none. */
export function fileOf(work, rel) {
  if (!rel || typeof rel !== 'string' || rel.includes('..') || path.isAbsolute(rel)) return null;
  const f = path.join(folderOf(work), rel);
  try { return fs.statSync(f).isFile() ? f : null; } catch { return null; }
}

// ------------------------------------------------------------ the head a proof is stale against

const heads = new Map(); // folder -> { at, sha }

/** The commit a folder's checkout is at (cached for 5 s), or null outside git. */
export function headOf(folder, { now = Date.now(), fresh = false } = {}) {
  if (!folder) return null;
  const h = heads.get(folder);
  if (h && !fresh && now - h.at < 5000) return h.sha;
  let sha = null;
  try { sha = execFileSync('git', ['-C', folder, 'rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null; } catch { sha = null; }
  heads.set(folder, { at: now, sha });
  return sha;
}

// ------------------------------------------------------------ as the Desk shows one

/**
 * One check's latest record as the clients draw it (a tile, and the proof
 * opened large), or null with none. `head`: the commit the piece of work is
 * at now (a record of another commit is stale). `n`/`of`: its place.
 */
export function viewOf(rec, { head = null } = {}) {
  if (!rec) return null;
  const said = verdictOf(rec);
  const commit = (rec.person && rec.person.commit) || rec.commit || null;
  const stale = !!(head && commit && !head.startsWith(commit) && !commit.startsWith(head));
  // The tile's state: stale (proven on an older commit), else the verdict; a
  // by-hand check the checker could not prove waits on the person.
  let state = said;
  if (said === 'unproven' && rec.kind === 'hand' && !rec.person) state = 'hand';
  if (stale && said === 'proven') state = 'stale';
  const p = rec.person;
  return {
    id: rec.id, kind: rec.kind, verdict: said, state, stale, runId: (rec.by && rec.by.run) || null,
    checker: { verdict: rec.verdict, reason: rec.reason || null, at: rec.at || null },
    by: p ? 'person' : (rec.by && rec.by.role) || 'checker',
    reason: rec.reason || null, ask: rec.ask || null, reading: rec.reading || null,
    at: (p && p.at) || rec.at || null, checkedAt: rec.at || null,
    commit: commit ? commit.slice(0, 7) : null, branch: rec.branch || null,
    cmd: (rec.method && rec.method.cmd) || null,
    run: rec.run ? { exit: rec.run.exit, seconds: rec.run.seconds, output: !!rec.run.output, outputBytes: rec.run.outputBytes || 0, cut: !!rec.run.cut } : null,
    pictures: (rec.pictures || []).length,
    compare: rec.compare || null,
    tests: rec.tests || null,
    number: rec.number ? { value: rec.number.value, unit: rec.number.unit, limit: rec.number.limit, op: rec.number.op, runs: rec.number.runs.length } : null,
    flow: rec.flow ? { steps: rec.flow.steps, failedAt: (() => { const i = rec.flow.steps.findIndex((s) => !s.ok); return i < 0 ? null : i + 1; })() } : null,
    never: !!rec.never,
    person: p ? { verdict: p.verdict, note: p.note || null, at: p.at, by: p.by || null, photo: !!p.photo, ...(p.override ? { override: true } : {}) } : null,
    history: (rec.history || []).length,
  };
}

// For tests.
export function _reset() { cache.clear(); checkers = null; heads.clear(); }
