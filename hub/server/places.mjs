// Where a session's files are (docs/REMOTE.md): the one seam between the
// readers and a machine's disk. A session on this Mac reads its files where
// they are. A session on another machine has them on that machine, read and
// written through its ravenryd over the link the hub keeps
// (server/machines.mjs); the hub keeps a mirror of what it read:
//
//   <RAVENRY_HOME>/mirror/<machine>/<the path there, from its root>
//
// - The transcript: appended through `file.read` with an offset, about once
//   a second while its session works or its chat is open (server/chatwatch.mjs
//   watches the mirror), every 5 s otherwise, while the board lists the
//   session. Only whole lines are appended. A transcript that shrank or was
//   replaced there is read again from its start. Every reader (chat, Now line,
//   reply, model and context, background agents, Trace, compaction) reads the
//   mirror with the code it uses for a local one.
// - A file the person sent (the .inbox): the copy the hub wrote there.
// - A file the session made: fetched once when it is shown, again when it
//   changed there (its size or time).
//
// Mirrors not read for 14 days are removed when the hub starts.

import fs from 'node:fs';
import path from 'node:path';
import { RAVENRY_HOME } from './home.mjs';
import * as chatwatch from './chatwatch.mjs';

export const MIRROR_DIR = path.join(RAVENRY_HOME, 'mirror');
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;
/** The largest read of one request (the daemon's limit is 8 MiB). */
export const CHUNK = 8 << 20;
/** A file the session made is served up to this size. */
export const FILE_MAX = 32 << 20;
const HOT_MS = 1000;
const COLD_MS = 5000;
// A transcript no reader asked for this long is no longer followed.
const WANT_MS = 10 * 60 * 1000;

let request = null; // (machine, method, params, opts) => result, from server/ravenryd.mjs
let grew = () => {};

/** Where a file of `machine` is mirrored on this Mac, or null for a bad name or path. */
export function localPath(machine, remote) {
  if (!machine || !NAME_RE.test(machine) || typeof remote !== 'string' || !path.isAbsolute(remote) || remote.includes('\0')) return null;
  const p = path.join(MIRROR_DIR, machine, path.normalize(remote));
  return p.startsWith(path.join(MIRROR_DIR, machine) + path.sep) ? p : null;
}

/** The machine and its path of a mirrored file, or null for a file of this Mac. */
export function placeOf(local) {
  if (typeof local !== 'string') return null;
  const rel = path.relative(MIRROR_DIR, path.resolve(local));
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const [machine, ...rest] = rel.split(path.sep);
  return rest.length ? { machine, path: '/' + rest.join('/') } : null;
}

/** Whether a mirror holds a Claude Code transcript (`.claude/projects/<dir>/<id>.jsonl` there). */
export function isMirroredTranscript(local) {
  const pl = placeOf(local);
  return !!pl && pl.path.endsWith('.jsonl') && /\/\.claude\/projects\/[^/]+\/[^/]+\.jsonl$/.test(pl.path);
}

export function setRequest(fn) { request = fn; }
/** Called when a mirror grew: the board reads it again. */
export function onGrow(fn) { grew = fn || (() => {}); }

// ------------------------------------------------------------ the transcripts
const follows = new Map(); // local path -> { machine, remote, local, have, wantedAt, hot, nextAt, busy, error, size }
let timer = null;

/**
 * The mirror of a session's transcript on another machine, followed from
 * now on: its path once it holds something, else null (its first read is on
 * its way). `hot`: its session works (read about once a second).
 */
export function transcript(machine, remote, { hot = false } = {}) {
  const local = localPath(machine, remote);
  if (!local) return null;
  let f = follows.get(local);
  if (!f) {
    let have = 0;
    try { have = fs.statSync(local).size; } catch { /* not yet */ }
    f = { machine, remote, local, have, wantedAt: 0, hot: false, nextAt: 0, busy: false, error: null, size: null };
    follows.set(local, f);
    if (!timer) { timer = setInterval(pump, 250); timer.unref(); }
  }
  f.wantedAt = Date.now();
  f.hot = !!hot;
  return f.have > 0 ? local : null;
}

/** What the follower knows of a mirror: { have, size, error } or null. */
export function followed(local) {
  const f = follows.get(local);
  return f ? { have: f.have, size: f.size, error: f.error, machine: f.machine } : null;
}

function pump() {
  const now = Date.now();
  const watched = new Set(chatwatch.list().map((x) => x.file));
  for (const [k, f] of follows) {
    if (now - f.wantedAt > WANT_MS) { follows.delete(k); continue; }
    if (f.busy || now < f.nextAt || !request) continue;
    f.busy = true;
    readMore(f).then((more) => {
      f.busy = false;
      // Behind: read on at once; else at its pace.
      f.nextAt = more ? 0 : Date.now() + (f.hot || watched.has(f.local) ? HOT_MS : COLD_MS);
    }, (e) => { f.busy = false; f.error = e.message; f.nextAt = Date.now() + COLD_MS; });
  }
  if (!follows.size && timer) { clearInterval(timer); timer = null; }
}

// One read from where the mirror stops; true when there is more to read.
async function readMore(f) {
  const r = await request(f.machine, 'file.read', { path: f.remote, offset: f.have, limit: CHUNK, format: 'raw' }, { timeoutMs: 30000 });
  f.error = null;
  f.size = r.size;
  // Shrank or replaced there: read again from its start.
  if (r.size < f.have) {
    fs.mkdirSync(path.dirname(f.local), { recursive: true });
    fs.writeFileSync(f.local, '');
    f.have = 0;
    return true;
  }
  const b = Buffer.from(r.data || '', 'base64');
  if (!b.length) return false;
  // Whole lines only; a line longer than a whole read goes as it is.
  const nl = b.lastIndexOf(0x0a);
  const take = nl >= 0 ? b.subarray(0, nl + 1) : b.length >= CHUNK ? b : null;
  if (!take) return false;
  fs.mkdirSync(path.dirname(f.local), { recursive: true, mode: 0o700 });
  if (f.have === 0) fs.writeFileSync(f.local, take, { mode: 0o600 });
  else fs.appendFileSync(f.local, take);
  f.have += take.length;
  grew(f.local);
  return f.have < r.size && take.length === b.length && b.length >= CHUNK;
}

// ------------------------------------------------------------ files there

/**
 * A file on `machine`, fetched into the mirror when it is not there yet or
 * changed there: { ok, local, size, modifiedAt } or { ok: false, status, error }.
 */
export async function fetchFile(machine, remote, { max = FILE_MAX } = {}) {
  const local = localPath(machine, remote);
  if (!local) return { ok: false, status: 400, error: 'Not a file Ravenry can fetch.' };
  if (!request) return { ok: false, status: 502, error: `${machine} is not connected.` };
  let st;
  try { st = (await request(machine, 'file.stat', { paths: [remote] }, { timeoutMs: 10000 })).files[0]; } catch (e) { return { ok: false, status: 502, error: e.message }; }
  if (!st || st.type !== 'file') return { ok: false, status: 404, error: 'The file is gone.' };
  if (st.size > max) return { ok: false, status: 413, error: `The file is ${Math.round(st.size / 1048576)} MiB; at most ${max >> 20} MiB is fetched.` };
  const stamp = `${st.size}|${st.modified_at || ''}`;
  try { if (fs.readFileSync(local + '.stamp', 'utf8') === stamp && fs.statSync(local).size === st.size) return { ok: true, local, size: st.size, modifiedAt: st.modified_at || null }; } catch { /* fetch it */ }
  const parts = [];
  let off = 0;
  try {
    while (off < st.size) {
      const r = await request(machine, 'file.read', { path: remote, offset: off, limit: Math.min(CHUNK, st.size - off), format: 'raw' }, { timeoutMs: 30000 });
      const b = Buffer.from(r.data || '', 'base64');
      if (!b.length) break;
      parts.push(b);
      off += b.length;
    }
  } catch (e) { return { ok: false, status: e.code === 'not_found' ? 404 : 502, error: e.code === 'not_found' ? 'The file is gone.' : e.message }; }
  fs.mkdirSync(path.dirname(local), { recursive: true, mode: 0o700 });
  fs.writeFileSync(local, Buffer.concat(parts, off), { mode: 0o600 });
  fs.writeFileSync(local + '.stamp', stamp);
  return { ok: true, local, size: off, modifiedAt: st.modified_at || null };
}

/** The first `limit` bytes of a file on `machine` (a picture's header, for its size in pixels), or null. */
export async function headOf(machine, remote, limit = 65536) {
  if (!request) return null;
  try {
    const r = await request(machine, 'file.read', { path: remote, offset: 0, limit, format: 'raw' }, { timeoutMs: 10000 });
    return Buffer.from(r.data || '', 'base64');
  } catch { return null; }
}

/** What is known of files on `machine` without fetching them: [{ path, type, size, modifiedAt }]. */
export async function statFiles(machine, paths) {
  if (!request || !paths.length) return [];
  const out = [];
  for (let i = 0; i < paths.length; i += 64) {
    try {
      const { files } = await request(machine, 'file.stat', { paths: paths.slice(i, i + 64) }, { timeoutMs: 10000 });
      for (const x of files || []) out.push({ path: x.path, type: x.type, size: x.size ?? null, modifiedAt: x.modified_at || null });
    } catch { /* that machine went away */ }
  }
  return out;
}

/**
 * Puts a file the person sent into the .inbox of `dir` on `machine` (the
 * daemon's file.put, create only), and keeps its copy in the mirror:
 * { ok, path } (its path there) or { ok: false, status, error }.
 */
export async function putInbox(machine, dir, name, bytes, { supports = true } = {}) {
  if (!supports) return { ok: false, status: 409, error: `${machine} runs an older Ravenry; update it on the Machines page to send files there.` };
  const remote = path.posix.join(dir, '.inbox', name);
  const local = localPath(machine, remote);
  if (!local) return { ok: false, status: 400, error: 'Not a folder Ravenry can send to.' };
  try {
    await request(machine, 'file.put', { path: remote, data: Buffer.from(bytes).toString('base64') }, { timeoutMs: 60000 });
  } catch (e) { return { ok: false, status: e.code === 'bad_request' ? 400 : e.code === 'forbidden' ? 403 : 502, error: e.message }; }
  fs.mkdirSync(path.dirname(local), { recursive: true, mode: 0o700 });
  fs.writeFileSync(local, bytes, { mode: 0o600 });
  return { ok: true, path: remote };
}

/**
 * One part of a file sent into the .inbox of a folder on `machine` (the
 * daemon's file.part, docs/REMOTE.md): `bytes` at `offset` of the upload;
 * the last part puts the file at its name there (a name taken there gets
 * -2, -3). { ok, path, size } (`path` its own on the last part) or
 * { ok: false, status, error }. The hub keeps its copy itself.
 */
export async function putPart(machine, remote, upload, offset, bytes, last) {
  try {
    const r = await request(machine, 'file.part', { path: remote, upload, offset, data: Buffer.from(bytes).toString('base64'), ...(last ? { last: true } : {}) }, { timeoutMs: 120000 });
    return { ok: true, path: r.path, size: r.size };
  } catch (e) { return { ok: false, status: e.code === 'bad_request' ? 400 : e.code === 'forbidden' ? 403 : 502, error: e.message }; }
}

/** Removes mirrors nobody read for 14 days (at the hub's start). */
export function prune(maxAgeMs = 14 * 86400e3) {
  const walk = (d) => {
    let names = [];
    try { names = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const n of names) {
      const p = path.join(d, n.name);
      if (n.isDirectory()) { walk(p); try { fs.rmdirSync(p); } catch { /* not empty */ } } else {
        try { if (Date.now() - fs.statSync(p).atimeMs > maxAgeMs && Date.now() - fs.statSync(p).mtimeMs > maxAgeMs) fs.unlinkSync(p); } catch { /* gone */ }
      }
    }
  };
  walk(MIRROR_DIR);
}

export function _reset() { follows.clear(); if (timer) { clearInterval(timer); timer = null; } }
