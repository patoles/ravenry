// Pieces of work (docs/DIRECTION.md, phase 1): the layer above project and
// session. A piece of work is a plan in a project's brief (server/planfmt.mjs)
// promoted to something the person manages: an outcome in one sentence, the
// done-when checks frozen when it started (each with the Proof line the plan
// has for it), its limits, its Now line, its state, its calls, its sessions
// (the Trace list, hand-offs included), its worktree, its model and its
// context. Sessions, tabs and hand-offs are allocated behind it.
//
// What is kept where:
// - <RAVENRY_HOME>/works.json (mode 0600): each piece of work's id, project,
//   brief, title and the sessions it ran in. Nothing here decides anything.
// - <RAVENRY_HOME>/plan-gates.json (server/gates.mjs): the frozen done-when
//   checks and the person's Accept, which only person-checked routes write.
//
// A piece of work is known by its plan's key (gates.planKey: the brief, the
// title, the Started stamp). A plan becomes one when the person starts it
// (promote, from /api/plan/start), or, for a plan that was already running
// when the hub first saw it, at the first tick that sees it running.
//
// Its state, from the plan as derive() reads it and the ledger:
// - accepted: the person accepted it (gates.recordAccept);
// - you: a call of its sessions is open (a checkpoint keyed to it), or its
//   plan waits at a gate;
// - ready: every frozen done-when check is ticked with a Proof line (a plan
//   with no done-when check: every step done), and no session of it works;
// - moving: anything else (stopped and paused plans too, said in the Now line).
//
// Sessions: the one the plan was delivered to at its start; the fresh
// session of each hand-off of one of them (its freshSurface); and, for the
// project's active plan (the first running one, the one today's board
// follows), the project's primary session when the work has no live session
// of its own and no other running work holds it. A session that belongs to
// no piece of work stays what it is today: the sidebar, the panel, alerts
// and push treat it as before.

import fs from 'node:fs';
import path from 'node:path';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';
import * as gates from './gates.mjs';
import { derive, checksOf, oneLine, hm } from './planfmt.mjs';

export const FILE = path.join(RAVENRY_HOME, 'works.json');

let data = null;

function load() {
  if (data) return data;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    data = { version: 1, works: j.works && typeof j.works === 'object' ? j.works : {} };
  } catch { data = { version: 1, works: {} }; }
  return data;
}

function save() {
  const d = load();
  try {
    assertDataWrite(FILE);
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, works: d.works }, null, 2) + '\n', { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('works:', e.message); }
}

/** A piece of work's id: from its plan's key in the gates ledger. */
export function idOf(file, plan) {
  return 'w' + gates.planKey(file, plan).slice(0, 15);
}

const nowIso = () => new Date().toISOString();

/**
 * A plan becomes a piece of work (or already is one): `how` 'start' (the
 * person started it) or 'adopted' (it ran before). `surfaceId`: the session
 * its words were delivered to. Returns its id.
 */
export function promote(projectId, file, plan, { how = 'start', surfaceId = null, sessionId = null } = {}) {
  const d = load();
  const id = idOf(file, plan);
  let rec = d.works[id];
  if (!rec) {
    rec = d.works[id] = { id, project: projectId, file, title: plan.title, started: plan.started || null, createdAt: nowIso(), how, sessions: [] };
  }
  if (surfaceId) addSession(rec, { surfaceId, sessionId, how: 'start' });
  save();
  return id;
}

function addSession(rec, { surfaceId, sessionId = null, how, from = null }) {
  if (!surfaceId || rec.sessions.some((e) => e.surfaceId === surfaceId)) return false;
  rec.sessions.push({ surfaceId, sessionId: sessionId || null, how, at: nowIso(), ...(from ? { from } : {}) });
  return true;
}

/** A session joins a piece of work (a hand-off's fresh session the hub started, a new session for it). */
export function attach(id, s) {
  const d = load();
  const rec = d.works[id];
  if (!rec || !addSession(rec, s)) return false;
  save();
  return true;
}

export function get(id) { return load().works[id] || null; }

// ------------------------------------------------------------ judging a plan

const isDone = (st) => st === 'done' || st === 'stopped';

/**
 * A plan's done-when checks against what was frozen: each one proven (ticked
 * with a Proof line), unproven (ticked with none), open, or removed (taken
 * out of the file, not by the person); checks added in the file after the
 * start are listed but never count.
 */
export function judge(plan, { gates: g = null, working = false } = {}) {
  const d = derive(plan, { working, gates: g });
  const now = checksOf(plan);
  const frozen = g && Array.isArray(g.checks) ? g.checks : now.map((c) => c.key);
  const checks = frozen.map((key) => {
    const c = now.find((x) => x.key === key);
    if (!c) return { key, text: key.slice(key.indexOf('|') + 1), state: 'removed', proofs: [], frozen: true };
    const st = d.steps[c.i];
    const proofs = (st.proofs || []).map((p) => ({ type: p.type, text: p.text, ...(p.path ? { path: p.path } : {}), at: p.at || null }));
    return { key, text: c.text, state: st.mark === 'x' ? (proofs.length ? 'proven' : 'unproven') : 'open', proofs, frozen: true, n: c.n };
  });
  const added = now.filter((c) => !frozen.includes(c.key)).map((c) => ({ key: c.key, text: c.text, state: 'added', proofs: [], frozen: false, n: c.n }));
  const proven = checks.filter((c) => c.state === 'proven').length;
  const allProven = checks.length ? proven === checks.length : d.state === 'done';
  return { d, checks: [...checks, ...added], proven, total: checks.length, allProven };
}

/** The lines of a plan's header after a label ("Limits: a; b", "Waits on: <title>"). */
function metaOf(plan, re) {
  const out = [];
  for (const m of plan.meta || []) { const x = String(m).match(re); if (x) out.push(x[1].trim()); }
  return out;
}
const limitsOf = (plan) => metaOf(plan, /^Limits?\s*:\s*(.*)$/i).flatMap((s) => s.split(/\s*;\s*/)).map(oneLine).filter(Boolean);
const waitsOnOf = (plan) => metaOf(plan, /^Waits on\s*:\s*(.*)$/i).map((s) => s.replace(/^["“](.*)["”]$/, '$1')).filter(Boolean)[0] || null;

// ------------------------------------------------------------ each tick

let last = { bySession: new Map(), meta: new Map() };

/** The piece of work a session belongs to (its project and tab), from the last tick, or null. */
export function workOf(projectId, surfaceId) {
  return (projectId && surfaceId && last.bySession.get(`${projectId}/${surfaceId}`)) || null;
}

/** Where a piece of work's plan lives, from the last tick: { projectId, file, title, started, live }. */
export function where(id) { return last.meta.get(id) || null; }

/** The live session a piece of work's words go to now (its newest one that runs and was not handed off), or null. */
export function liveSession(id) {
  const m = last.meta.get(id);
  return m ? m.live : null;
}

/** The piece of work of a project's plan, by its title, from the last tick. */
export function byPlan(projectId, title) {
  for (const [id, m] of last.meta) if (m.projectId === projectId && m.title === title) return id;
  return null;
}

/**
 * Every piece of work, from this tick's projects (server/index.mjs
 * buildProject: each with its brief's plans and its sessions). Promotes the
 * running plans that are not pieces of work yet, follows hand-offs, and maps
 * each session to its piece of work (workOf). Returns the pass for finish().
 */
export function build(projects, { gatesFor = gates.forPlan, freeze = gates.freezeChecks } = {}) {
  const d = load();
  let dirty = false;
  const bySession = new Map();
  const meta = new Map();
  const pass = [];
  for (const p of projects || []) {
    const file = p.brief && p.brief.file;
    if (!file || p.unowned) continue;
    const plans = (p.brief.plan || []).filter((o) => o && o.plan);
    if (!plans.length) continue;
    const sessions = p.sessions || [];
    const findS = (e) => sessions.find((x) => x.surfaceId === e.surfaceId) || (e.sessionId ? sessions.find((x) => x.sessionId === e.sessionId) : null) || null;
    const here = [];
    let active = null;
    for (const o of plans) {
      const g = gatesFor(file, o);
      const pre = derive(o, { gates: g });
      const id = idOf(file, o);
      let rec = d.works[id];
      if (!rec) {
        if (isDone(pre.state)) continue;
        rec = d.works[id] = { id, project: p.id, file, title: o.title, started: o.started || null, createdAt: nowIso(), how: 'adopted', sessions: [] };
        dirty = true;
      }
      // Its checks frozen once (a plan started before the ledger kept them).
      if (!g || !Array.isArray(g.checks)) { try { if (freeze(file, o)) dirty = true; } catch (e) { console.error('works: freeze:', e.message); } }
      const item = { rec, o, g: gatesFor(file, o), pre };
      here.push(item);
      if (!active && !isDone(pre.state)) active = item;
    }
    // Follow each session: its session id once seen, its tab after a move,
    // the fresh session of its hand-off.
    for (const { rec } of here) {
      for (let k = 0; k < rec.sessions.length; k++) {
        const e = rec.sessions[k];
        const s = findS(e);
        if (!s) continue;
        if (s.sessionId && e.sessionId !== s.sessionId) { e.sessionId = s.sessionId; dirty = true; }
        if (s.surfaceId !== e.surfaceId && !rec.sessions.some((x) => x.surfaceId === s.surfaceId)) { e.surfaceId = s.surfaceId; dirty = true; }
        if (s.freshSurface && addSession(rec, { surfaceId: s.freshSurface, sessionId: s.freshSession || null, how: 'handoff', from: e.surfaceId })) dirty = true;
      }
    }
    const liveOf = (rec) => rec.sessions.map(findS).filter((s) => s && !s.handed && s.live !== false);
    // The sessions running works hold: the active plan's work claims the
    // primary only when no other running work holds it.
    const held = new Set();
    for (const { rec, pre } of here) if (!isDone(pre.state)) for (const s of liveOf(rec)) held.add(s.surfaceId);
    if (active && p.primary && !liveOf(active.rec).length) {
      const prim = sessions.find((x) => x.surfaceId === p.primary);
      if (prim && !prim.handed && !held.has(prim.surfaceId) && !prim.program && addSession(active.rec, { surfaceId: prim.surfaceId, sessionId: prim.sessionId || null, how: 'primary' })) dirty = true;
    }
    // Each session to its piece of work: the one that took it last.
    const taken = new Map();
    for (const { rec } of here) for (const e of rec.sessions) {
      const s = findS(e);
      if (!s) continue;
      const had = taken.get(s.surfaceId);
      if (!had || had.at < e.at) taken.set(s.surfaceId, { id: rec.id, at: e.at });
    }
    for (const [sf, t] of taken) bySession.set(`${p.id}/${sf}`, t.id);
    for (const item of here) {
      const live = liveOf(item.rec).filter((s) => taken.get(s.surfaceId)?.id === item.rec.id);
      live.sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')));
      const working = live.some((s) => s.working || s.state === 'working');
      meta.set(item.rec.id, { projectId: p.id, file, title: item.o.title, started: item.o.started || null, live: live[0] ? live[0].surfaceId : null });
      pass.push({ ...item, p, findS, live, working, taken });
    }
  }
  if (dirty) save();
  last = { bySession, meta };
  return pass;
}

/**
 * The pieces of work as the board shows them (state.works), with their
 * calls: the open checkpoints keyed to each (checkpoints as checkpointsView
 * gives them, after build()).
 */
export function finish(pass, checkpoints = []) {
  const out = [];
  const titles = new Map();
  for (const x of pass) titles.set(`${x.p.id}\0${x.o.title}`, x.rec.id);
  for (const x of pass) {
    const { rec, o, g, p, live, working, findS, taken } = x;
    const j = judge(o, { gates: g, working });
    const d = j.d;
    const calls = (checkpoints || []).filter((c) => c && c.state === 'open' && c.projectId === p.id && c.surfaceId && taken.get(c.surfaceId)?.id === rec.id);
    // A gate: the person's, unless its session works on past it (as the
    // project's planGate), and always when the file alone passed it.
    const gate = d.gate && (d.gate.fileOnly || !working) ? d.gate : null;
    let state;
    if (g && g.accepted) state = 'accepted';
    else if (calls.length || gate) state = 'you';
    else if (j.allProven && !working) state = 'ready';
    else state = 'moving';
    const cur = d.steps.find((s) => s.n === d.current) || null;
    let line;
    if (state === 'accepted') line = `Accepted at ${hm(new Date(g.accepted.at))}`;
    else if (calls.length) line = `Waiting on you: ${String(calls[0].title || (calls[0].words && calls[0].words.head) || 'a call').replace(/\s+/g, ' ')}`;
    else if (gate) line = `Waiting on you: ${gate.short}`;
    else if (state === 'ready') line = j.total ? `${j.proven} of ${j.total} proven` : 'Every step is done';
    else if (d.state === 'stopped') line = `Stopped at step ${d.current} of ${d.total}`;
    else if (d.state === 'paused') line = `Paused at step ${d.current} of ${d.total}`;
    else if (cur) line = `${working ? 'Step' : 'Idle at step'} ${cur.n} of ${d.total}: ${cur.text}`;
    else line = 'Every step is done';
    const sessions = rec.sessions.map((e) => {
      const s = findS(e);
      return {
        surfaceId: s ? s.surfaceId : e.surfaceId, sessionId: (s && s.sessionId) || e.sessionId || null, how: e.how, at: e.at, ...(e.from ? { from: e.from } : {}),
        shown: !!s, live: !!(s && !s.handed && s.live !== false), handed: !!(s && s.handed), mine: !!(s && taken.get(s.surfaceId)?.id === rec.id),
        topic: s ? s.topic || null : null, state: s ? s.state : 'ended', working: !!(s && (s.working || s.state === 'working')),
        assistant: s ? s.assistant || null : null, modelShort: s ? s.modelShort || null : null, modelName: s ? s.modelName || null : null,
      };
    });
    const top = live[0] || null;
    const wt = (top && top.worktree) || (rec.sessions.map(findS).find((s) => s && s.worktree) || {}).worktree || null;
    const w = waitsOnOf(o);
    const waitsId = w ? titles.get(`${p.id}\0${w}`) || [...titles.entries()].find(([k]) => k.endsWith(`\0${w}`))?.[1] || null : null;
    out.push({
      id: rec.id, project: p.id, projectName: p.name, title: o.title, outcome: o.goal || null,
      started: o.started || null, startedAt: d.startedAt || null, how: rec.how, createdAt: rec.createdAt,
      state, line, working,
      plan: { title: o.title, state: d.state, current: d.current, total: d.total, lastAt: d.lastAt },
      checks: j.checks, proven: j.proven, total: j.total, allProven: j.allProven,
      limits: limitsOf(o),
      gate: gate ? { n: gate.n, question: gate.question, short: gate.short, choices: gate.choices, fileOnly: gate.fileOnly || null, unforeseen: !!gate.unforeseen } : null,
      calls: calls.map((c) => c.id),
      sessions,
      worktree: wt ? { branch: wt.branch || null, folder: wt.folder || null } : null,
      // The model as people say it ("Opus 5.5": server/models.mjs modelName), its short form, its title with the assistant.
      model: top && (top.modelName || top.modelShort || top.modelTitle) ? { model: top.model || null, name: top.modelName || null, short: top.modelShort || null, title: top.modelTitle || null } : null,
      context: top && top.ctx ? { pct: Math.round(top.ctx.pct), tokens: top.ctx.tokens, window: top.ctx.window } : null,
      waitsOn: w ? { id: waitsId, title: w } : null,
      accepted: g && g.accepted ? g.accepted : null,
    });
  }
  // Needs you, ready, moving, then accepted, each newest first.
  const rank = { you: 0, ready: 1, moving: 2, accepted: 3 };
  out.sort((a, b) => (rank[a.state] - rank[b.state]) || String(b.accepted?.at || b.startedAt || '').localeCompare(String(a.accepted?.at || a.startedAt || '')));
  return out;
}

// ------------------------------------------------------------ the person's Accept

function fail(status, message) { const e = new Error(message); e.status = status; return e; }

/**
 * Accept a piece of work: only when every frozen done-when check is proven.
 * `plan` is its plan read fresh from the brief; `working` whether a session
 * of it works now. The route that calls this is a person-only one
 * (server/person.mjs): an agent can never accept.
 */
export function accept(file, plan, { by = 'board', working = false } = {}) {
  const g = gates.forPlan(file, plan);
  if (g.accepted) throw fail(409, 'This piece of work is accepted already.');
  const j = judge(plan, { gates: g, working });
  if (!j.allProven) {
    const left = j.checks.filter((c) => c.frozen && c.state !== 'proven');
    const words = left.length ? left.map((c) => `"${c.text}" (${c.state === 'removed' ? 'taken out of the file, not by you' : c.state === 'unproven' ? 'ticked with no proof' : 'not done'})`).join(', ') : 'its plan is not done';
    throw fail(409, `Not proven yet, so it cannot be accepted: ${words}.`);
  }
  if (working) throw fail(409, 'A session of it is still working. Accept it once it stops.');
  return gates.recordAccept(file, plan, { by });
}

/** Reopen an accepted piece of work: no longer accepted. */
export function reopen(file, plan) {
  if (!gates.forgetAccept(file, plan)) throw fail(409, 'This piece of work is not accepted.');
  return true;
}

// For tests.
export function _reset() { data = null; last = { bySession: new Map(), meta: new Map() }; }
