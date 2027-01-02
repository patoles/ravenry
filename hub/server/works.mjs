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
// - <RAVENRY_HOME>/proofs/ (server/proofs.mjs): the proof records of its
//   checks, from its checker or the person by hand (docs/CHECKER.md). Each
//   check carries its latest one (`proof`) beside the worker's Proof lines
//   (`proofs`, what the worker says). With the Checker setting off nothing
//   gates on them; on (CHECKER.md step 4), ready means proven by those
//   records at the work's commit (or the person's word by hand), the
//   worker's lines stay as `claimed`, and a run of its checker
//   (server/checker.mjs) makes it `checking`.
//
// A piece of work is known by its plan's key (gates.planKey: the brief, the
// title, the Started stamp). A plan becomes one when the person starts it
// (promote, from /api/plan/start), or, for a plan that was already running
// when the hub first saw it, at the first tick that sees it running.
//
// Its state, from the plan as derive() reads it and the ledger:
// - accepted: the person accepted it (gates.recordAccept), or it was done by
//   itself (`accepted.by` 'auto', `autoDone`): work done in place (no
//   worktree of its own whose branch an Accept would merge) is recorded done
//   at the time its plan finished, under exactly the conditions Accept would
//   pass and with its plan complete, so it waits on nothing (docs/CHECKER.md
//   section 7: "No Accept: show it under Done today, with Reopen"). Once the
//   person reopens it, it stays ready to accept until its plan changes;
// - you: a call of its sessions is open (a checkpoint keyed to it), or its
//   plan waits at a gate;
// - ready: every frozen done-when check is ticked with a Proof line (a plan
//   with no done-when check: every step done), and no session of it works;
//   with the checker on, proven by the checker's records instead;
// - checking (the checker on): its checker's run waits or runs;
// - unstarted: made in a talk (or an idea's Make it work) and not started, no
//   session of it live (docs/TALK.md): never Working; it waits on Ideas' From
//   Talk, and POST /api/works/start starts it;
// - moving: anything else (stopped and paused plans too, said in the Now line).
//
// A live session of no piece of work becomes one when the person gives it
// a done-when on the Desk (POST /api/works/make, person-only): its checks
// are written as a plan in the brief and frozen at that moment, and the
// session is attached as it is (how 'session'). It is then told so in one
// short line typed at its prompt (makeLine), through the composer's way in.
// The checks can be drafted by the session itself when the person asks it
// (server/checkdrafts.mjs): the draft rides on its Desk row until set.
//
// Sessions: the one the plan was delivered to at its start; the fresh
// session of each hand-off of one of them (its freshSurface); and, for the
// project's active plan (the first running one, the one today's board
// follows), the project's primary session when the work has no live session
// of its own and no other running work holds it. A session that belongs to
// no piece of work stays what it is today: the sidebar, the panel, alerts
// and push treat it as before.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';
import * as gates from './gates.mjs';
import * as proofs from './proofs.mjs';
import * as worktrees from './worktrees.mjs';
import { derive, checksOf, oneLine, hm, fromTalk, talkLine, planNow } from './planfmt.mjs';
import { deskSteps } from './plansteps.mjs';
import * as side from './sidebar.mjs';
import { busyWords } from './nowline.mjs';
import { noWords } from './conversations.mjs';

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
 * person started it), 'adopted' (it ran before) or 'session' (a running
 * session given a done-when on the Desk). `surfaceId`: the session its words
 * were delivered to, or the session it was made from. Returns its id.
 */
export function promote(projectId, file, plan, { how = 'start', surfaceId = null, sessionId = null } = {}) {
  const d = load();
  const id = idOf(file, plan);
  let rec = d.works[id];
  if (!rec) {
    rec = d.works[id] = { id, project: projectId, file, title: plan.title, started: plan.started || null, createdAt: nowIso(), how, sessions: [] };
  }
  if (surfaceId) addSession(rec, { surfaceId, sessionId, how: how === 'session' ? 'session' : 'start' });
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

/** A piece of work nobody started leaves the store (Strike in Talk, or a move to another project: docs/TALK.md). */
export function remove(id) {
  const d = load();
  if (!d.works[id]) return false;
  delete d.works[id];
  save();
  return true;
}

/**
 * Its own worktree (docs/CHECKER.md section 7: new work starts in one): the
 * key of its record in worktrees.json (the surface of the session it started
 * in). A piece of work with one has its Accept merge it; one without (a
 * running session given a done-when) keeps today's Accept.
 */
export function setWorktree(id, key) {
  const rec = load().works[id];
  if (!rec) return false;
  rec.worktree = key;
  save();
  return true;
}
/** Its own worktree's record (server/worktrees.mjs), or null. */
export function ownWorktree(id) {
  const rec = load().works[id];
  return rec && rec.worktree ? worktrees.bySurface(rec.worktree) : null;
}
/**
 * What the person's last Accept, Reopen or Roll back was refused for, kept on
 * the card in plain words while the piece of work stays as it was: { act,
 * error, files, state, at }, or null to forget it.
 */
export function setRefused(id, r) {
  const rec = load().works[id];
  if (!rec) return;
  if (r) rec.refused = { act: r.act, error: String(r.error || '').slice(0, 1000), files: (r.files || []).slice(0, 20), reason: r.reason || null, state: r.state || null, at: nowIso() };
  else if (rec.refused) delete rec.refused;
  else return;
  save();
}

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
  // A check the person dropped (gates.dropCheck, a failure's call) stays listed, as dropped, and no longer counts.
  const dropped = (g && g.dropped) || {};
  const checks = frozen.map((key) => {
    const c = now.find((x) => x.key === key);
    const drop = dropped[key] ? { dropped: { at: dropped[key].at, by: dropped[key].by || null, note: dropped[key].note || null } } : null;
    if (!c) return { key, text: key.slice(key.indexOf('|') + 1), state: drop ? 'dropped' : 'removed', proofs: [], frozen: true, ...drop };
    const st = d.steps[c.i];
    const proofs = (st.proofs || []).map((p) => ({ type: p.type, text: p.text, ...(p.path ? { path: p.path } : {}), at: p.at || null }));
    if (drop) return { key, text: c.text, state: 'dropped', proofs, frozen: true, n: c.n, ...drop };
    return { key, text: c.text, state: st.mark === 'x' ? (proofs.length ? 'proven' : 'unproven') : 'open', proofs, frozen: true, n: c.n };
  });
  const added = now.filter((c) => !frozen.includes(c.key)).map((c) => ({ key: c.key, text: c.text, state: 'added', proofs: [], frozen: false, n: c.n }));
  const counted = checks.filter((c) => c.state !== 'dropped');
  const proven = counted.filter((c) => c.state === 'proven').length;
  const allProven = counted.length ? proven === counted.length : d.state === 'done';
  return { d, checks: [...checks, ...added], proven, total: counted.length, allProven };
}

/**
 * What a piece of work's count says, as its tiles do on the Mac and the phone (DeskProof.count, proof-view.js
 * countOf): proven by a record (the checker's, or the person's by hand) at the commit the work is at; ticked by the
 * worker (its Proof line, with no record: the checker off), never called proven. `words`: "2 of 3 proven",
 * "1 of 1 ticked by the worker", "1 of 3 proven, 2 ticked by the worker".
 */
export function tallyOf(checks, total) {
  let proven = 0;
  let ticked = 0;
  for (const c of checks || []) {
    if (c.frozen === false || c.state === 'dropped' || c.checking) continue;
    if (c.proof) { if (c.proof.state === 'proven') proven += 1; } else if (c.state === 'proven') ticked += 1;
  }
  const words = !ticked ? `${proven} of ${total} proven` : !proven ? `${ticked} of ${total} ticked by the worker` : `${proven} of ${total} proven, ${ticked} ticked by the worker`;
  return { proven, ticked, words };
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

let last = { bySession: new Map(), ranBy: new Map(), meta: new Map() };

/**
 * The piece of work a session belongs to (its project and tab), from the last tick, or null. Only while that work is
 * not done (2026-12-15: a session at work on a new request was held inside its piece of work done by itself, a line
 * under Done today, so the Desk showed its project working with nothing under Working): once accepted or done by
 * itself, its session is a session of its own again, on the Desk, its project's page, its cards and its Trace; a
 * Reopen makes it the work's again.
 */
export function workOf(projectId, surfaceId) {
  return (projectId && surfaceId && last.bySession.get(`${projectId}/${surfaceId}`)) || null;
}

/** The piece of work a session ran last, done or not (its name, its hand-off's plan), from the last tick, or null. */
export function lastWorkOf(projectId, surfaceId) {
  return (projectId && surfaceId && last.ranBy.get(`${projectId}/${surfaceId}`)) || null;
}

/** Where a piece of work's plan lives, from the last tick: { projectId, file, title, started, live }. */
export function where(id) { return last.meta.get(id) || null; }
/** A piece of work's plan steps as this tick derived them (planfmt.mjs derive): a conversation draws them as they run (server/talks.mjs). */
export function stepsOf(id) { return (last.steps && last.steps.get(id)) || []; }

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
  const ranBy = new Map();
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
      // Made in a talk with no done-when yet: frozen only once its plan has some (docs/TALK.md), started or not
      // (Start it took its "not started" line away before its worker wrote its done-when: frozen with none, the
      // done-when written then never counted).
      if ((!g || !Array.isArray(g.checks)) && !((talkLine(o) || rec.how === 'talk') && !checksOf(o).length)) { try { if (freeze(file, o)) dirty = true; } catch (e) { console.error('works: freeze:', e.message); } }
      const item = { rec, o, g: gatesFor(file, o), pre };
      here.push(item);
      // One made in a talk never takes the project's session while its "not started" line stands, its steps ticked or
      // not: no Start it says which session runs it, and the project's may run another plan (its gate's answer would
      // be typed there).
      if (!active && !isDone(pre.state) && !talkLine(o)) active = item;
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
    // A checker's session (docs/CHECKER.md step 3) is listed with its piece of work (Trace), but never its worker:
    // it neither makes the work working nor takes the words sent to it.
    const liveOf = (rec) => rec.sessions.filter((e) => e.how !== 'checker').map(findS).filter((s) => s && !s.handed && s.live !== false);
    // The sessions running works hold: the active plan's work claims the
    // primary only when no other running work holds it.
    const held = new Set();
    for (const { rec, pre } of here) if (!isDone(pre.state)) for (const s of liveOf(rec)) held.add(s.surfaceId);
    // Never a piece of work in its own worktree (docs/CHECKER.md section 7): its worker runs there, and the project's
    // session runs in the project's folder (taking it sent Trace and the lines typed to its worker to the wrong session).
    if (active && p.primary && !liveOf(active.rec).length && !active.rec.worktree) {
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
    // A done piece of work (accepted, or done by itself) holds none of them (workOf): its sessions stay listed as its
    // own (its chat on its card), but what they do now is theirs, never its working.
    const done = new Set(here.filter((x) => x.g && x.g.accepted).map((x) => x.rec.id));
    for (const [sf, t] of taken) {
      ranBy.set(`${p.id}/${sf}`, t.id);
      if (!done.has(t.id)) bySession.set(`${p.id}/${sf}`, t.id);
    }
    for (const item of here) {
      const live = liveOf(item.rec).filter((s) => taken.get(s.surfaceId)?.id === item.rec.id);
      live.sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')));
      const working = !done.has(item.rec.id) && live.some((s) => s.working || s.state === 'working');
      meta.set(item.rec.id, { projectId: p.id, file, title: item.o.title, started: item.o.started || null, live: live[0] ? live[0].surfaceId : null });
      pass.push({ ...item, p, findS, live, working, taken });
    }
  }
  if (dirty) save();
  last = { bySession, ranBy, meta, steps: new Map() };
  return pass;
}

/**
 * The pieces of work as the board shows them (state.works), with their
 * calls: the open checkpoints keyed to each (checkpoints as checkpointsView
 * gives them, after build()).
 */
// The latest of some times (ISO strings, or anything Date.parse reads), as ISO; null with none.
function lastTime(list) {
  let best = NaN;
  for (const x of list) { const t = x ? Date.parse(x) : NaN; if (!Number.isNaN(t) && !(t <= best)) best = t; }
  return Number.isNaN(best) ? null : new Date(best).toISOString();
}

/**
 * A plan as it stands, for a Reopen (gates.forgetAccept): its steps with their marks, words and Proof lines, and the
 * proof records of its piece of work. Work done in place that the person reopened is not done by itself again until
 * this changes (new steps, new proofs).
 */
export function doneSig(id, plan) {
  const recs = id ? proofs.list(id).map((r) => r.id || r.at || '') : [];
  return crypto.createHash('sha256').update(JSON.stringify([(plan && plan.steps) || [], recs])).digest('hex').slice(0, 16);
}

// How many pieces of work done by themselves carry what their card shows (their steps and result), the newest: the
// Desk lists today's under Done today, and every work goes to every phone on each change, so never all of them.
const DONE_CARDS = 12;

/**
 * The pieces of work as the board shows them. `autoDone` false: nothing is done by itself (the Ready to accept path,
 * for a check of what a ready card carries).
 */
/**
 * The live session that drives a plan of no session of its own (2026-12-17: a session on its project's first plan
 * wrote a second one into the brief by hand and drove it through a background agent; the hub made that plan a piece of
 * work with no session, and the Desk listed the project twice in Working, the second "Idle at step 1 of 4"). One
 * session, one row: such a plan goes inside the row of its project's live session, the project's primary first, else
 * one at work on another running plan of the project, else the newest. A checker's session never drives one. Null
 * when the project has no live session: the plan keeps its own row, as before. `x`: an item of the pass.
 */
function driverOf(x, pass) {
  const { p } = x;
  const checkers = new Set(pass.filter((y) => y.p.id === p.id).flatMap((y) => y.rec.sessions.filter((e) => e.how === 'checker').map((e) => e.surfaceId)));
  const cands = (p.sessions || []).filter((s) => s.surfaceId && liveForDesk(s) && !checkers.has(s.surfaceId));
  if (!cands.length) return null;
  const hostOf = (s) => last.bySession.get(`${p.id}/${s.surfaceId}`) || null;
  const s = cands.find((c) => c.surfaceId === p.primary)
    || cands.find((c) => hostOf(c))
    || [...cands].sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')))[0];
  const host = hostOf(s);
  return { key: `${p.id}/${s.surfaceId}`, surfaceId: s.surfaceId, work: host && host !== x.rec.id ? host : null };
}

export function finish(pass, checkpoints = [], { checker = null, back = null, autoDone = true } = {}) {
  const on = !!(checker && checker.on);
  const now = planNow();
  const cardsOf = new Set(pass.filter((x) => x.g && x.g.accepted && x.g.accepted.by === 'auto').sort((a, b) => String(b.g.accepted.at || '').localeCompare(String(a.g.accepted.at || ''))).slice(0, DONE_CARDS).map((x) => x.rec.id));
  const out = [];
  let wts = null;
  const titles = new Map();
  for (const x of pass) titles.set(`${x.p.id}\0${x.o.title}`, x.rec.id);
  for (const x of pass) {
    const { rec, o, g, p, live, working, findS, taken } = x;
    const j = judge(o, { gates: g, working });
    const d = j.d;
    // A card of its session is its own once it is done (workOf): never the done work's.
    const calls = g && g.accepted ? [] : (checkpoints || []).filter((c) => c && c.state === 'open' && c.projectId === p.id && c.surfaceId && taken.get(c.surfaceId)?.id === rec.id);
    // The note that an assistant's version is a new one (workers.mjs, the untested call) asks nothing about the work: it
    // stays a card of it, and never keeps it from being ready or done.
    const waits = calls.filter((c) => !(c.call && c.call.type === 'untested'));
    // A gate: the person's, unless its session works on past it (as the
    // project's planGate), and always when the file alone passed it.
    const gate = d.gate && (d.gate.fileOnly || !working) ? d.gate : null;
    const top = live[0] || null;
    if (last.steps) last.steps.set(rec.id, d.steps);
    const own = rec.worktree ? (wts || (wts = worktrees.load())).find((x) => x.surfaceId === rec.worktree) || null : null;
    const wt = own || (top && top.worktree) || (rec.sessions.map(findS).find((s) => s && s.worktree) || {}).worktree || null;
    const pv = proofsView(rec.id, j.checks, (wt && wt.folder) || p.folder || null);
    // The checker (docs/CHECKER.md steps 3 and 4): its run, and with the setting on, ready means proven by
    // its records (or the person's word by hand), never by the worker's own lines, which stay as claims.
    const cv = checker && checker.viewOf ? checker.viewOf(rec.id) : null;
    const runLive = !!(cv && (cv.state === 'queued' || cv.state === 'running'));
    const claimed = { proven: j.proven, total: j.total, allProven: j.allProven };
    let gated = null;
    if (on) {
      const cs = pv.checks.map((c) => {
        if (!c.frozen || c.state === 'dropped') return c;
        const byRecord = !!(c.proof && c.proof.state === 'proven');
        const out = { ...c, claim: c.state, state: c.state === 'removed' ? 'removed' : byRecord ? 'proven' : c.proof ? (c.proof.state === 'failed' ? 'failed' : 'unproven') : 'open' };
        if (runLive && cv.checks.includes(c.key) && !(c.proof && c.proof.runId === cv.run)) out.checking = true;
        return out;
      });
      const frozen = cs.filter((c) => c.frozen && c.state !== 'dropped');
      // A check its checker takes again counts once it says so.
      const proven = frozen.filter((c) => c.state === 'proven' && !c.checking).length;
      const asks = runLive ? pv.asks : [...pv.asks, ...frozen.filter((c) => c.proof && c.proof.state === 'unproven' && c.proof.kind !== 'hand').map((c) => ({ check: c.key, text: c.text, ask: null, why: c.proof.reason || null, proof: c.proof.id, at: c.proof.checkedAt }))];
      gated = { checks: cs, proven, total: frozen.length, allProven: frozen.length ? proven === frozen.length : d.state === 'done', failed: frozen.filter((c) => c.state === 'failed').length, asks };
    }
    // Back to the worker (docs/CHECKER.md step 5, server/sendback.mjs): its rounds, and the failures that wait for the
    // person after the last one. With the checker off a round is the person's Send it back, and the work is sent back
    // until its worker moves past the commit it was sent at.
    const bv = back && !(g && g.accepted) ? back(rec.id, gated ? gated.checks : pv.checks) : null;
    const bvCalls = bv ? bv.calls : [];
    const backNow = !!(bv && bv.open && (gated || working || (() => { const h = proofs.headOf((wt && wt.folder) || p.folder || null); return !h || !bv.commit || h.startsWith(bv.commit); })()));
    // Made in a talk (or by an idea's Make it work) and not started (docs/TALK.md): nothing runs it, so it is never
    // Working anywhere (the Desk, its counts, a project's page, Who is on what); it waits on Ideas' From Talk, Start it.
    const unstarted = fromTalk(o) && !live.length;
    // When it really finished (its "finished N min ago", the time it is done by itself): the plan's last time (its
    // Log, each step's proofs) or its checks' last proof, never when a screen first saw it ready (a hub restart, or its
    // session moving on to the next plan, made a plan finished hours before say "finished just now", 2026-12-13), and
    // never after now (planfmt.mjs timeline).
    const finishedAt = () => {
      const t = lastTime([d.lastAt, ...d.steps.flatMap((s) => (s.proofs || []).map((x) => x && x.at)), ...(gated ? gated.checks : pv.checks).flatMap((c) => [c.proof && c.proof.checkedAt, ...(c.proofs || []).map((x) => x && x.at)])]);
      return t && Date.parse(t) > now ? new Date(now).toISOString() : t;
    };
    let accepted = g && g.accepted ? g.accepted : null;
    // Done by itself at a time after now (a plan's "23:56" written under a "01:15" was read as that evening, its line
    // "Done at 23:56" at 01:19, 2026-12-14): kept at its real finish instead.
    if (accepted && accepted.by === 'auto' && Date.parse(accepted.at) > now && p.brief && p.brief.file) {
      accepted = gates.fixAccept(p.brief.file, o, { at: finishedAt() || new Date(now).toISOString() }) || accepted;
    }
    let state;
    if (accepted) state = 'accepted';
    else if (waits.length || gate) state = 'you';
    else if (unstarted) state = 'unstarted';
    else if (gated) state = gated.allProven && !working ? 'ready' : runLive ? 'checking' : bvCalls.length || gated.asks.length ? 'you' : backNow ? 'back' : 'moving';
    else if (backNow) state = 'back';
    else if (j.allProven && !working) state = 'ready';
    else state = 'moving';
    let readyAt = state === 'ready' ? finishedAt() : null;
    // Done in place (docs/CHECKER.md section 7, 2026-12-13: "No Accept: show it under Done today, with Reopen"): no
    // worktree of its own, so an Accept would merge nothing; its plan complete and Accept's own conditions met
    // (accept() below, checker proofs at its commit when the checker is on, no session of it working): recorded done
    // at the time it finished, by itself. Never once the person reopened it, until its plan changed since.
    if (state === 'ready' && autoDone && !own && d.state === 'done' && p.brief && p.brief.file) {
      const rs = g && g.reopened;
      if (!rs || (rs.sig && rs.sig !== doneSig(rec.id, o))) {
        try {
          accepted = accept(p.brief.file, o, { by: 'auto', working, checker: gated ? { id: rec.id, folder: (wt && wt.folder) || p.folder || null } : null, at: readyAt });
          state = 'accepted';
          cardsOf.add(rec.id);
          // Done now: its sessions are their own from this tick on (workOf), not one tick later.
          for (const [k, v] of last.bySession) if (v === rec.id) last.bySession.delete(k);
          console.log(`works: "${o.title}" in ${p.name || p.id} done by itself: nothing to merge, finished at ${readyAt || 'now'}`);
        } catch { /* not yet: it stays ready */ }
      }
    }
    const autoDone_ = state === 'accepted' && !!accepted && accepted.by === 'auto';
    if (autoDone_) readyAt = accepted.at;
    const cur = d.steps.find((s) => s.n === d.current) || null;
    // The count as the tiles say it (the worker's word is never called proven).
    const tally = tallyOf(gated ? gated.checks : pv.checks, gated ? gated.total : j.total);
    let line;
    if (state === 'accepted') line = `${autoDone_ ? 'Done' : 'Accepted'} at ${hm(new Date(accepted.at))}`;
    else if (waits.length) line = `Waiting on you: ${String(waits[0].title || (waits[0].words && waits[0].words.head) || 'a call').replace(/\s+/g, ' ')}`;
    // A gate its worker ticked (or took out) in the file: what is asked of the person is a yes or no on that, never the
    // step's own words, which read as a task still theirs (2026-12-09).
    else if (gate && gate.fileOnly) line = gate.fileOnly === 'removed' ? 'Waiting on you: its worker took a step out of the plan' : `Waiting on you: confirm step ${gate.n}, its worker marked it done`;
    else if (gate) line = `Waiting on you: ${gate.short}`;
    else if (state === 'ready') line = gated ? (gated.total ? `${gated.proven} of ${gated.total} proven by the checker` : 'Every step is done') : j.total ? tally.words : 'Every step is done';
    else if (state === 'checking') line = cv.state === 'queued' ? (cv.ahead ? `Waits for the checker, ${cv.ahead} ahead` : 'Waits for the checker') : `Being checked: ${gated.proven} of ${gated.total} proven, ${cv.modelName}, ${cv.minutes} min`;
    else if (state === 'you' && bvCalls.length) line = `Waiting on you: failed after ${bvCalls[0].rounds} round${bvCalls[0].rounds === 1 ? '' : 's'}: ${bvCalls[0].text}`;
    else if (state === 'back') line = bv.typed ? `${bv.failed} failed: back to its worker at ${hm(new Date(bv.typedAt || bv.at))}, round ${bv.round}${bv.round > bv.of ? '' : ` of ${bv.of}`}` : `${bv.failed} failed: sent back, not typed into its worker yet${bv.error ? ` (${bv.error})` : ''}`;
    else if (state === 'you' && gated && gated.asks.length) line = `Waiting on you: ${gated.asks.length === 1 ? 'a check only you can prove' : `${gated.asks.length} checks only you can prove`}`;
    else if (gated && gated.failed && !working) line = `The checker failed ${gated.failed} of ${gated.total}: ${gated.checks.find((c) => c.frozen && c.state === 'failed').text}`;
    else if (d.state === 'stopped') line = `Stopped at step ${d.current} of ${d.total}`;
    else if (d.state === 'paused') line = `Paused at step ${d.current} of ${d.total}`;
    else if (unstarted) line = 'Not started: made in a talk, with no done-when yet';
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
    // Driven by its project's live session (driverOf): the row of that session on the Desk carries it as a line of its
    // own, its step said as a step at work, never "Idle at" (its session works on it, or rests between its plans).
    const drv = state === 'moving' && !live.length && !rec.worktree && !unstarted ? driverOf(x, pass) : null;
    const drivenBy = drv ? { ...drv, line: cur && d.state !== 'stopped' && d.state !== 'paused' ? `Step ${cur.n} of ${d.total}: ${cur.text}` : line } : null;
    // When it last moved, which orders Working (2026-12-28: "Oldest sessions appear first"): its live session's last
    // turn, else its plan's last tick, else its start. A plan with no Started line sank below ones idle for days.
    const lately = rec.sessions.map(findS).filter((s) => s && !s.handed && s.live !== false && Date.parse(s.since)).map((s) => s.since).sort((a, b) => Date.parse(b) - Date.parse(a));
    const activeAt = lately[0] || d.lastAt || d.startedAt || rec.createdAt || null;
    const w = waitsOnOf(o);
    // Ready to accept, or done by itself today: what it came to, step by step (plansteps.mjs, the accept-what picture
    // A), so its card says what the person accepts, or what was done. Only then: the Desk sends every work to every
    // phone on each change.
    const sv = state === 'ready' || (autoDone_ && cardsOf.has(rec.id)) ? deskSteps(o, d) : null;
    const waitsId = w ? titles.get(`${p.id}\0${w}`) || [...titles.entries()].find(([k]) => k.endsWith(`\0${w}`))?.[1] || null : null;
    out.push({
      id: rec.id, project: p.id, projectName: p.name, title: o.title, outcome: o.goal || null,
      started: o.started || null, startedAt: d.startedAt || null, how: rec.how, createdAt: rec.createdAt, fromTalk: fromTalk(o),
      state, line, working, activeAt,
      plan: { title: o.title, state: d.state, current: d.current, total: d.total, lastAt: d.lastAt },
      readyAt,
      // Done by itself (work done in place, docs/CHECKER.md section 7): under Done today with its result card and Reopen.
      autoDone: autoDone_,
      steps: sv ? sv.steps : null,
      // The result on top: the arm its branch took; with no branch, its last step's result, only when no done-when check
      // says it (its tiles do).
      result: sv && sv.result && (sv.result.from === 'branch' || !(gated ? gated.total : j.total)) ? sv.result : null, stepCount: sv ? sv.count : null, doneWhen: sv ? sv.doneWhen : null,
      checks: withBack(gated ? gated.checks : pv.checks, bv), proven: gated ? gated.proven : j.proven, total: gated ? gated.total : j.total, allProven: gated ? gated.allProven : j.allProven,
      // What the worker's own lines say (with the checker on, they no longer count), and its checker's run.
      claimed, checker: cv, gatedBy: gated ? 'checker' : 'worker',
      // The count as the tiles say it: proven by records, ticked by the worker's word alone (tallyOf).
      tally: { proven: tally.proven, ticked: tally.ticked },
      // The proof records (server/proofs.mjs): the checks the person is asked to prove by hand, and the latest record's commit and time.
      asks: gated ? gated.asks : pv.asks, lastProof: pv.last,
      // Its rounds back to the worker (server/sendback.mjs viewOf), or null.
      back: bv,
      limits: limitsOf(o),
      gate: gate ? { n: gate.n, question: gate.question, short: gate.short, choices: gate.choices, fileOnly: gate.fileOnly || null, proof: gate.fileOnly ? gate.fileProof || null : null, unforeseen: !!gate.unforeseen } : null,
      calls: calls.map((c) => c.id),
      sessions,
      worktree: own ? ownView(own, { stopped: d.state === 'stopped', accepted: !!accepted }) : wt ? { branch: wt.branch || null, folder: wt.folder || null } : null,
      // The person's last Accept, Reopen or Roll back refused, in plain words, while the work is as it was then.
      refused: rec.refused && rec.refused.state === state ? rec.refused : null,
      // The model as people say it ("Opus 5.5": server/models.mjs modelName), its short form, its title with the assistant.
      model: top && (top.modelName || top.modelShort || top.modelTitle) ? { model: top.model || null, name: top.modelName || null, short: top.modelShort || null, title: top.modelTitle || null } : null,
      context: top && top.ctx ? { pct: Math.round(top.ctx.pct), tokens: top.ctx.tokens, window: top.ctx.window } : null,
      waitsOn: w ? { id: waitsId, title: w } : null,
      accepted: accepted || null,
      // Its worker on a structured transport (server/workers.mjs): who drives (cards or its terminal), since when,
      // and its Now line from the stream; null for a session in a terminal, as every session before phase 3.
      stream: top && top.stream ? top.stream : null,
      // The live session that drives it with another plan of its project (driverOf): { key, surfaceId, work (the
      // piece of work that session is in, or null), line (its step) }; null when it has a session of its own or none.
      drivenBy,
    });
  }
  // Needs you, ready, moving, then accepted, each newest first (Working's rows: by activeAt, on the clients).
  const rank = { you: 0, ready: 1, checking: 2, back: 3, moving: 4, unstarted: 5, accepted: 6 };
  out.sort((a, b) => (rank[a.state] - rank[b.state]) || String(b.accepted?.at || b.startedAt || '').localeCompare(String(a.accepted?.at || a.startedAt || '')));
  return out;
}

// Each check with its round back to the worker (`back`: the round that
// carried it, when, by whom, typed or why not, the person's notes) and
// `call` when its failure waits for the person after the last round.
function withBack(checks, bv) {
  if (!bv) return checks;
  const calls = new Set(bv.calls.map((c) => c.check));
  return checks.map((c) => (c.frozen && (bv.byCheck[c.key] || calls.has(c.key)) ? { ...c, ...(bv.byCheck[c.key] ? { back: bv.byCheck[c.key] } : {}), ...(calls.has(c.key) ? { call: true } : {}) } : c));
}

// Its own worktree as the Desk shows it (docs/CHECKER.md section 7): where it
// runs (its folder and branch), and once accepted what was merged and what
// undoes it now: `undo` 'reopen' while the base branch still points at the
// merge, 'rollback' once it moved on (a revert commit, said before it runs);
// what tidy removed or kept and why; after a Roll back, its revert commit;
// `removable` once its plan is stopped (the person may throw it away).
function ownView(w, { stopped = false, accepted = false } = {}) {
  const m = w.merged || null;
  const now = m && m.mode !== 'none' ? worktrees.refNow(w.repo, `refs/heads/${w.baseBranch}`) : null;
  const last = (w.history || [])[(w.history || []).length - 1] || null;
  return {
    own: true, branch: w.branch, folder: w.folder, name: path.basename(w.folder || ''), baseBranch: w.baseBranch || null, state: w.state,
    merged: m ? { mode: m.mode, commit: String(m.commit || '').slice(0, 7), proven: String(m.proven || m.tip || '').slice(0, 7), before: String(m.before || '').slice(0, 7), at: m.at || null } : null,
    undo: w.state === 'merged' && accepted ? (!m || m.mode === 'none' || !now || now === m.commit ? 'reopen' : 'rollback') : null,
    removed: w.state === 'merged' && Array.isArray(w.removed) && w.removed.length ? w.removed : null,
    kept: w.state === 'merged' && w.kept ? w.kept : null,
    rolledBack: w.state === 'open' && last && last.undone === 'rollback' ? { revert: String(last.revert || '').slice(0, 7), at: last.at } : null,
    removable: w.state === 'open' && stopped,
  };
}

// Each check with its latest proof record (`proof`, proofs.viewOf: null
// with none), the checks a by-hand record asks the person to prove (`asks`,
// for Your calls), and the latest record's commit and time (`last`). The
// head of `folder` (the work's worktree, else its project's) makes a record
// of an older commit stale; it is read only when a record names a commit.
function proofsView(id, checks, folder) {
  const recs = proofs.list(id);
  if (!recs.length) return { checks: checks.map((c) => ({ ...c, proof: null })), asks: [], last: null };
  const head = recs.some((r) => r.commit || (r.person && r.person.commit)) ? proofs.headOf(folder) : null;
  const out = checks.map((c) => ({ ...c, proof: c.frozen ? proofs.viewOf(proofs.latestFor(id, c.key), { head }) : null }));
  const asks = out.filter((c) => c.proof && c.proof.state === 'hand' && c.state !== 'dropped').map((c) => ({ check: c.key, text: c.text, ask: c.proof.ask || null, proof: c.proof.id, at: c.proof.checkedAt }));
  const mine = recs.filter((r) => r.by && r.by.role === 'checker');
  const lastRec = mine[mine.length - 1] || null;
  const withCommit = mine.filter((r) => r.commit).pop() || null;
  return { checks: out, asks, last: lastRec ? { commit: withCommit ? withCommit.commit.slice(0, 7) : null, at: lastRec.at, by: 'checker' } : null };
}

// ------------------------------------------------------------ the Desk's live sessions
// The person's ordinary sessions, as the Desk shows them beside the pieces
// of work (state.desk, the desk3 picture A). A session is never promoted
// here.
//
// One classification (2026-11-27: the Desk said idle where the board said
// Needs you): where a session and a project sit is the board's sidebar's
// (server/sidebar.mjs build, with its marks), never rules of the Desk's
// own. Needs you, Working, Waiting on others and Idle hold the same
// sessions and projects on both, and the counts are the sidebar's. Each
// row carries `board`, the sidebar section it sits in, and `group`, how
// the Desk draws it there:
//
// - Needs you: card (an open checkpoint, already under Your calls); gate
//   (a piece of work at its plan gate stands for it); calls (a question in
//   its chat, a dialog open in its tab: answered in place); draft (the
//   person's own reply half typed in its prompt, with Send and Clear: the
//   board's sidebar puts a draft in Needs you, so the Desk does); back (it
//   finished its turn and handed back: its recap, its whole last reply as
//   Markdown from its transcript, and a reply field);
// - Working: moving;
// - Waiting on others: wait (and `waits`, the section's rows, with what
//   the project waits on);
// - Idle: idle, or stale once idle for longer than handbackHours (folded
//   into one line).
//
// A session that belongs to a piece of work (workOf, after build(): only
// while that work is not done) stays inside that work, except where the board says it needs the person (and
// no card or gate stands for it) or waits on others: there it is listed
// too, with `work`, so nothing the board counts is missing from the Desk.
// A plain program is listed only when it waits for the person (blocked).
//
// A call carries what the Desk needs to answer it in place: `options`, the
// answers the hub can tell apart (a question's suggested answers as `text`
// to type, server/answers.mjs; a dialog's options as `choice` numbers to
// pick, server/choose.mjs), and its words (`waitsWith`): the question, or
// the dialog's own question. Never the agent's recap or headline: that is
// the Now line, or a handed-back session's `recap`, not something asked.
//
// Its Now line is the best words the hub already has (nowLine): for a
// working session what it does now, never its title (server/nowline.mjs);
// for one at rest its headline (its last message), else its topic. A
// working session's row also carries what the person asked it, what it made
// since and what it said they do next (soFarOf).
//
// Each project's status is the sidebar's too: `group`, the first section it
// sits in (you, work, wait, idle), with `n` its rows there and `counts` its
// rows in each; `kind` is that group, or quiet for an idle project with no
// live session (the board's Idle all the same); `ready` when a piece of
// work of it is ready to accept.

const H = 3600000;
const CHAT = { asked: 'question', dialog: 'dialog' };
const RANK = { you: 0, work: 1, wait: 2, idle: 5, quiet: 6 };

/**
 * The one line a session made a piece of work is told, typed at its prompt
 * (POST /api/works/make): its done-when checks are in that plan in its
 * brief, and it proves each one there.
 */
export function makeLine(title, briefName) {
  return `Your done-when checks are now in the plan "${title}" in ${briefName}. Prove each one there, with a Proof line under it.`;
}

/** The most of a reply the Desk carries, in bytes. */
export const REPLY_MAX = 16 * 1024;

/**
 * A session's last reply as the Desk carries it: whole up to REPLY_MAX
 * bytes, else cut at the last line break before that (`cut`). Null when
 * there is no text.
 */
export function capReply(text, max = REPLY_MAX) {
  const t = typeof text === 'string' ? text.trim() : '';
  if (!t) return null;
  const buf = Buffer.from(t, 'utf8');
  if (buf.length <= max) return { text: t, cut: false };
  let s = buf.subarray(0, max).toString('utf8').replace(/\uFFFD+$/, '');
  const nl = s.lastIndexOf('\n');
  if (nl > max / 2) s = s.slice(0, nl);
  return { text: s.trimEnd(), cut: true };
}

/** A live session of a project, as the Desk lists one: not a plain program, not handed off, not ended. */
export function liveForDesk(s) {
  return !!s && !s.program && !s.handed && s.state !== 'handed' && s.state !== 'none' && s.live !== false;
}

// Whether a busy line names a step: its words, the line cut short at a word ("...") or whole.
const stepWords = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function namesStep(line, step) {
  const a = stepWords(line), b = stepWords(step);
  return a.length >= 12 && b.length >= 12 && (b.startsWith(a) || a.startsWith(b));
}

// A busy line that names the gate its plan waits at is not what the session does: the worker's own to-do list still
// on that step (2026-12-09: the chat's head said "<the person> names the real candidate... for 6 min" while the worker wrote
// up the next step's method, the person's step it had ticked in the file). What it wrote or runs this turn instead
// (`next`, server/nowline.mjs nowOf), else that it waits on the person at that step.
export function pastGate(nl, gate, next) {
  if (!gate || nl.from !== 'live' || !namesStep(nl.text, gate.question)) return nl;
  if (next && next.text) return { ...nl, text: next.text, from: next.from, at: next.at || nl.at, tool: next.tool || null, bg: next.bg || null };
  return { ...nl, text: gate.fileOnly ? `Waiting for you to confirm step ${gate.n}` : `Waiting for your answer at step ${gate.n}`, from: 'gate', tool: null };
}

// Its Now line. A working session's is what it does (server/nowline.mjs
// nowOf, carried on its words by server/state.mjs describe): its terminal's
// busy line when that names a step, else what it last wrote this turn, else
// the tool it runs; never its title (2026-11-27: the Desk said the title
// again while the session packaged a release). Nothing known: empty, and the
// client says it works. A session at rest: its last message, else its topic.
// `gate`: the gate its piece of work waits at (its view's), when it has one (pastGate).
export function nowLine(s, gate = null) {
  const w = s.words || {};
  const head = String(w.headline || '').replace(/\s+/g, ' ').trim();
  if (s.state === 'working') {
    const n = w.now;
    const since = (n && n.since) || s.since || null;
    if (n && n.text) return pastGate({ text: n.text, from: n.from, at: n.at || null, tool: n.tool || null, since, bg: n.bg || null }, gate, n.next);
    // Words from before the Now line was carried: the terminal's line without its timer; "Working" is no line.
    const live = busyWords(head);
    return pastGate({ text: live, from: live ? 'live' : '', at: (n && n.at) || null, tool: (n && n.tool) || null, since }, gate, null);
  }
  const last = head.replace(/^Last:\s*/, '');
  if (last) return { text: last, from: 'headline' };
  return { text: s.topic || '', from: 'topic' };
}

// The answers a call's card offers as buttons: a question's suggested
// answers (typed as the person's reply), a dialog's options (picked by
// number, the keys read back from its screen). None when the hub cannot
// tell them apart.
function callOptions(ask, quick) {
  const q = Array.isArray(quick) ? quick : [];
  const label = (o) => String(o.label || '').replace(/\s+/g, ' ').trim();
  if (ask === 'question') return q.filter((o) => o && label(o) && String(o.text || '').trim()).slice(0, 6).map((o) => ({ label: label(o), text: String(o.text).trim() }));
  if (ask === 'dialog') return q.filter((o) => o && label(o) && Number.isInteger(o.choice)).slice(0, 9).map((o) => ({ label: label(o), choice: o.choice, ...(o.sub && String(o.sub).trim().toLowerCase() !== label(o).toLowerCase() ? { sub: String(o.sub).trim().slice(0, 200) } : {}) }));
  return [];
}

// What a dialog says above its options (its tool, the command, the file),
// without its options, its keys line, its question or the session's own
// lines above it: up to six lines, or null.
function dialogLines(lines, question) {
  const out = (Array.isArray(lines) ? lines : []).map((l) => String(l).trim())
    .filter((l) => l && l !== question && !/^❯?\s*\d+\.\s/.test(l) && !/^[─━-]{3,}$/.test(l) && !/^[⏺❯⎿▐▝▘✻✳]/.test(l) && !/(Esc to cancel|Enter to (confirm|select))/i.test(l));
  return out.length ? out.slice(-6) : null;
}

// How long a plan just made counts as at work while its session starts.
const STARTING_MS = 3 * 60000;

/**
 * The Desk's sessions and project statuses, after build() and finish():
 * `projects` as the tick built them, `list` the pieces of work, `checkpoints`
 * as checkpointsView gives them. `sidebar` and `marks`: the board's sidebar
 * as the tick built it (server/sidebar.mjs build and marksOf), else built
 * here the same way. `settings`: the registry's (handbackHours) and the
 * hand-off line (handoffThreshold, handoffEnabled). `replyOf(projectId,
 * surfaceId)`: a session's whole last reply from its transcript (the
 * tick's own read), for a Back to you row. `draftOf(surfaceId)`: the
 * done-when a session drafted when asked (server/checkdrafts.mjs view).
 * `soFarOf(projectId, surfaceId)`: for a working session (Moving), what the
 * person last asked it and the card they answered after, what it made since
 * (its commits, picks and decisions), and what it said the person does next
 * (server/sessionsofar.mjs): { asked, made, commits }. `nextOf(surfaceId)`:
 * what a session said the person does next (server/sessionnext.mjs view),
 * on any session's row; the Desk shows it for a working one.
 */
export function deskView(projects, list = [], checkpoints = [], { now = Date.now(), settings = {}, sidebar = null, marks = null, replyOf = null, draftOf = null, soFarOf = null, nextOf = null } = {}) {
  const idleMs = (Number(settings.handbackHours) || 36) * H;
  const open = (checkpoints || []).filter((c) => c && c.state === 'open');
  const mk = marks || side.marksOf(projects, checkpoints, { now });
  const sb = sidebar || side.build(projects, { threshold: settings.handoffThreshold != null ? Number(settings.handoffThreshold) : 50, marks: mk, now });
  // Where the board put each session (by its key) and each project: the
  // first section it sits in, and its rows in each.
  const boardOf = new Map();
  const projOf = new Map();
  // The sessions by the board's key: a row of Needs you the Desk does not list (a session gone from every terminal,
  // known only from its events) is not counted either, so every count says what the Desk shows.
  const byKey = new Map();
  for (const p of projects || []) for (const s of p.sessions || []) byKey.set(side.sessionKey(p.id, s), s);
  const listed = (sec, r) => { if (sec.group !== 'you' || (r.mark && r.mark.kind)) return true; const s = byKey.get(r.key); return !s || (s.program ? !s.handed : liveForDesk(s)); };
  let unlisted = 0;
  // Each Idle project's time as the sidebar says it: the Desk's idleSince is that one (2026-12-12: a project with a
  // time on the board was listed with none, by name, on the Mac).
  const idleAt = new Map();
  for (const sec of (sb.sections || []).filter((x) => x.group === 'idle')) for (const pr of sec.projects || []) if (pr.time && pr.time.at && !idleAt.has(pr.id)) idleAt.set(pr.id, pr.time.at);
  for (const sec of sb.sections || []) for (const pr of sec.projects || []) {
    const rows = pr.rows.filter((r) => listed(sec, r));
    unlisted += pr.rows.length - rows.length;
    // A project whose only rows there the Desk does not list is not in that section for the Desk.
    if (pr.rows.length && !rows.length) continue;
    const e = projOf.get(pr.id) || { group: sec.group, counts: { you: 0, work: 0, wait: 0, idle: 0 } };
    e.counts[sec.group] += Math.max(rows.length, 1);
    projOf.set(pr.id, e);
    for (const r of rows) if (!boardOf.has(r.key)) boardOf.set(r.key, sec.group);
  }
  const sessions = [];
  const status = [];
  for (const p of projects || []) {
    const all = p.sessions || [];
    const live = all.filter(liveForDesk);
    const works = (list || []).filter((w) => w.project === p.id);
    for (const s of all) {
      const key = side.sessionKey(p.id, s);
      // Not on the board's sidebar (a handed-off one), or in a project the
      // board shows as one Idle line: Idle.
      const board = boardOf.get(key) || 'idle';
      if (s.program ? board !== 'you' || s.handed : !liveForDesk(s)) continue;
      const work = s.program ? null : workOf(p.id, s.surfaceId);
      const mark = mk.get(key) || null;
      const cards = open.filter((c) => c.projectId === p.id && c.surfaceId === s.surfaceId).map((c) => c.id);
      const sinceMs = s.since ? Date.parse(s.since) : NaN;
      let group;
      let ask = null;
      if (board === 'you') {
        if (cards.length || (mark && mark.kind !== 'review')) group = 'card';
        // In Needs you for its project's reason, not its own: its plan's gate.
        else if (!mark && side.sessionGroup(s) !== 'you' && works.some((w) => w.gate)) group = 'gate';
        // A session of a piece of work at its gate: the gate's card stands for it.
        else if (work && works.some((w) => w.id === work && w.gate)) group = 'gate';
        else if (!s.program && CHAT[s.state]) { group = 'calls'; ask = CHAT[s.state]; }
        else if (!s.program && s.state === 'draft') group = 'draft';
        else group = 'back';
      } else if (board === 'work') group = 'moving';
      else if (board === 'wait') group = 'wait';
      else group = Number.isFinite(sinceMs) && now - sinceMs < idleMs ? 'idle' : 'stale';
      // A session of a piece of work stays inside it, but where the board
      // says it needs the person (no card or gate standing for it) or waits on others.
      // Any other live session of a piece of work (its worker at work in its terminal or on cards, at rest, behind
      // a card or a gate) is listed too, marked `inWork`: the Desk draws its piece of work, never this row, and its
      // chat opens from the work's row and panel on the Desk, as from its project's page (2026-12-09: a piece of
      // work started from Talk had no way to its chat on the Desk). Before, only a worker on cards at work was. Never
      // inside a piece of work that is done (workOf): its session is a row of its own again, Working while it works.
      const inWork = !!(work && !['calls', 'draft', 'back', 'wait'].includes(group));
      const w = s.words || {};
      // The hand-off it came from: the handed session whose fresh one it is.
      const prev = all.find((x) => x !== s && (x.handed || x.state === 'handed') && ((x.freshSurface && x.freshSurface === s.surfaceId) || (x.freshSession && s.sessionId && x.freshSession === s.sessionId)));
      const h = s.handoff || {};
      const threshold = h.threshold != null ? h.threshold : settings.handoffThreshold != null ? Number(settings.handoffThreshold) : null;
      const question = ask === 'question' ? String(w.question || '').replace(/\s+/g, ' ').trim() || null : null;
      const dialogQ = ask === 'dialog' ? String(w.headline || '').replace(/\s+/g, ' ').trim() || null : null;
      const draft = s.state === 'draft' ? String(w.draft || '').trim() || null : null;
      const nl = s.program ? { text: String(w.line || w.headline || s.topic || '').replace(/\s+/g, ' ').trim(), from: 'program' } : nowLine(s, work ? (works.find((x) => x.id === work) || {}).gate || null : null);
      const row = {
        key, project: p.id, projectName: p.name, surfaceId: s.surfaceId, sessionId: s.sessionId || null,
        // The machine it runs on, null on this Mac (docs/REMOTE.md: the quiet machine tag, only when not here).
        machine: s.machine || null,
        // Its machine asleep or not answering (docs/REMOTE.md, F4): how and since when; the hub adds what it last
        // said, Wait and the words waiting (server/awaywork.mjs note).
        away: s.machine && s.away && s.away.how ? { machine: s.away.machine || s.machine, how: s.away.how, since: s.away.since || null } : null,
        // A worker on cards has no screen title (its pane's is its log's): its piece of work's.
        title: (s.stream && work ? ((works.find((w) => w.id === work) || {}).title || null) : null) || (s.topic && !noWords(s.topic) ? s.topic : null) || p.name, state: s.state, board, group, ask, question,
        // What it asks in words: the question, else the dialog's own question.
        waitsWith: ask === 'question' ? question : dialogQ,
        options: callOptions(ask, w.quick),
        // A dialog's own lines above its options (what it would run or change), for the card.
        dialog: ask === 'dialog' ? dialogLines(w.dialog, dialogQ) : null,
        draft,
        // A session that handed back: what it said last, shown as a recap, never as a question.
        recap: group === 'back' ? nl.text || null : null,
        // And its whole last reply, as Markdown, from its transcript (capped: replyCut).
        ...(() => { const r = group === 'back' && !s.program && replyOf ? capReply(replyOf(p.id, s.surfaceId)) : null; return { reply: r ? r.text : null, replyCut: !!(r && r.cut) }; })(),
        now: nl.text, nowFrom: nl.from,
        // A working session (the desk6 picture A): when its Now line's words
        // were written, and the tool it runs now, said under the line.
        nowAt: group === 'moving' ? nl.at || null : null,
        nowTool: group === 'moving' ? nl.tool || null : null,
        // The background work it waits on (server/nowline.mjs bgOf): each agent or command, what it does and how
        // far along, for the list its Now line opens.
        nowBg: group === 'moving' ? nl.bg || null : null,
        // And when its turn began (its prompt): the phone chat's "working 40 s".
        nowSince: group === 'moving' ? nl.since || null : null,
        // What the person last asked it (their own words, quoted short) and the
        // card they answered after, and what it made since: only for a working
        // session. What it said the person does next (`ravenry next`): any row.
        ...(() => {
          const f = group === 'moving' && !s.program && soFarOf ? soFarOf(p.id, s.surfaceId) || {} : {};
          return { asked: f.asked || null, made: f.made || [], commits: f.commits || 0 };
        })(),
        next: !s.program && nextOf ? nextOf(s.surfaceId) || null : null,
        // A working session in a Ravenry pane can be stopped from the Desk (Esc in its pane, POST /api/keys).
        canStop: group === 'moving' && !s.program && String(s.surfaceId || '').startsWith('ravenry:'),
        since: s.since || null, startedAt: s.startedAt || null,
        model: s.modelName || s.modelShort ? { name: s.modelName || null, short: s.modelShort || null } : null,
        context: s.ctx ? { pct: Math.round(s.ctx.pct), threshold: settings.handoffEnabled === false ? null : threshold } : null,
        origin: prev ? { topic: prev.topic || null, at: (prev.handoff && prev.handoff.resumedAt) || prev.since || null } : null,
        cards,
        // The piece of work it belongs to, when it is listed all the same.
        work: work || null,
        ...(inWork ? { inWork: true } : {}),
        // A worker on a structured transport (server/workers.mjs overlay): cards or its terminal, mid-turn, its steer.
        ...(s.stream ? { stream: s.stream } : {}),
        program: !!s.program,
        waitingOn: board === 'wait' ? p.waitingOn || null : null,
        // The done-when the session drafted when the person asked it to
        // (server/checkdrafts.mjs): when it was asked, the line typed, and
        // once it answered, its outcome and checks. Null when not asked.
        drafted: work ? null : draftOf ? draftOf(s.surfaceId) : null,
        checks: [],
      };
      if (row.drafted && row.drafted.answeredAt) row.checks = row.drafted.checks.slice();
      sessions.push(row);
    }
    const e = projOf.get(p.id) || { group: 'idle', counts: { you: 0, work: 0, wait: 0, idle: 1 } };
    const kind = e.group === 'idle' && !live.length ? 'quiet' : e.group;
    const rest = live.filter((s) => s.state !== 'working').map((s) => s.since).filter(Boolean).sort();
    const idleSince = kind === 'idle' || kind === 'quiet' ? idleAt.get(p.id) || (kind === 'idle' ? rest[rest.length - 1] || null : null) : null;
    status.push({
      id: p.id, group: e.group, kind, n: e.group === 'idle' ? 0 : e.counts[e.group],
      // Its Working count leaves out its sessions on a machine that is away (docs/REMOTE.md, F4).
      counts: (() => { const a = sessions.filter((r) => r.project === p.id && r.board === 'work' && r.away).length; return a ? { ...e.counts, work: Math.max(0, e.counts.work - a), away: a } : e.counts; })(), rank: RANK[kind],
      // At work only on a machine that is away (docs/REMOTE.md, F4): "asleep" or "no answer" where it would say working.
      away: kind === 'work' && p.away ? p.away : null,
      ready: works.some((w) => w.state === 'ready'), back: works.some((w) => w.state === 'back'), idleSince, days: kind === 'idle' && (!idleSince || now - Date.parse(idleSince) >= idleMs),
    });
  }
  // Where the Desk shows each unfinished plan (2026-12-28: "Working" counted plans whose sessions sat idle for days):
  // 'work' while its session works; at rest 'idle', or 'stale' once idle for days, under Idle; 'you' or 'wait' when
  // its session is already on the Desk there (a call, a card, back to the person, waiting on others): never twice.
  const plans = {};
  const rowOf = new Map(sessions.map((r) => [r.key, r]));
  for (const w of list || []) {
    if (!(w.state === 'moving' || (w.state === 'you' && !w.gate && !(w.calls || []).length))) continue;
    const at = w.drivenBy ? [rowOf.get(w.drivenBy.key)] : (w.sessions || []).filter((x) => x.live && x.mine).map((x) => rowOf.get(`${w.project}/${x.surfaceId}`));
    const rowsOf = at.filter(Boolean), groups = rowsOf.map((r) => r.group);
    // Since when: its session's rest, a driven plan's its driver's, so it stays in its driver's row.
    const since = Math.max(0, ...rowsOf.map((r) => Date.parse(r.since) || 0)) || Date.parse(w.activeAt) || 0;
    // Just made: its session is still starting.
    const fresh = now - (Date.parse(w.createdAt) || 0) < STARTING_MS;
    // Its worker's terminal is open (Open in terminal): in the person's hands until Back to cards, which is on its row
    // in Working alone, so it stays there while that terminal rests.
    const inTerminal = !!w.stream && w.stream.drive === 'terminal' && !w.stream.died;
    if (w.working || inTerminal || groups.includes('moving')) plans[w.id] = 'work';
    else if (w.state === 'you' || groups.some((g) => ['calls', 'card', 'gate', 'draft', 'back'].includes(g))) plans[w.id] = 'you';
    else if (groups.includes('wait')) plans[w.id] = 'wait';
    else if (fresh) plans[w.id] = 'work';
    else plans[w.id] = now - since < idleMs ? 'idle' : 'stale';
  }
  // Every group the newest first: the latest call, the work started last, the session at rest most recently.
  const t = (x) => (x ? Date.parse(x) || 0 : 0);
  sessions.sort((a, b) => t(b.since) - t(a.since));
  // Waiting on others: the sidebar's section as it is, each row with what its project waits on.
  const waits = [];
  for (const sec of (sb.sections || []).filter((x) => x.group === 'wait')) for (const pr of sec.projects) {
    const p = (projects || []).find((x) => x.id === pr.id) || {};
    const base = { project: pr.id, projectName: pr.name, waitingOn: p.waitingOn || null, since: pr.time ? pr.time.at : null };
    if (!pr.rows.length) waits.push({ ...base, key: null, surfaceId: null, title: pr.name, work: null });
    for (const r of pr.rows) waits.push({ ...base, key: r.key, surfaceId: r.surfaceId, title: r.name, work: workOf(pr.id, r.surfaceId) });
  }
  const counts = { you: 0, work: 0, wait: 0, idle: 0, ...(sb.counts || {}) };
  counts.you = Math.max(0, counts.you - unlisted);
  // Working counts what works: a session on a machine that is away is counted as away (docs/REMOTE.md, F4), its row
  // still in its group.
  const away = sessions.filter((r) => r.board === 'work' && r.away).length;
  if (away) { counts.away = away; counts.work = Math.max(0, counts.work - away); }
  return { sessions, projects: status, waits, counts, plans };
}

// ------------------------------------------------------------ the person's Accept

function fail(status, message) { const e = new Error(message); e.status = status; return e; }

/**
 * Accept a piece of work: only when every frozen done-when check is proven.
 * `plan` is its plan read fresh from the brief; `working` whether a session
 * of it works now. The route that calls this is a person-only one
 * (server/person.mjs): an agent can never accept. The hub itself calls it
 * (finish, `by` 'auto', `at` when its plan finished) for work done in place,
 * which has nothing to merge (docs/CHECKER.md section 7).
 */
export function accept(file, plan, { by = 'board', working = false, checker = null, dry = false, extra = null, at = null } = {}) {
  const g = gates.forPlan(file, plan);
  if (g.accepted) throw fail(409, 'This piece of work is accepted already.');
  const j = judge(plan, { gates: g, working });
  // With the checker on (docs/CHECKER.md step 4): proven by its records at the commit the work is at now, or by
  // the person by hand; the worker's own lines never count. `checker`: { id, folder } of the piece of work.
  if (checker) {
    const head = proofs.headOf(checker.folder, { fresh: true });
    const left = j.checks.filter((c) => c.frozen && c.state !== 'removed' && c.state !== 'dropped').filter((c) => {
      const v = proofs.viewOf(proofs.latestFor(checker.id, c.key), { head });
      return !(v && v.state === 'proven');
    });
    if (left.length) {
      const words = left.map((c) => { const v = proofs.viewOf(proofs.latestFor(checker.id, c.key), { head }); return `"${c.text}" (${!v ? 'not checked yet' : v.state === 'stale' ? 'changed since it was checked: check again' : v.state === 'failed' ? 'failed' : 'not proven'})`; }).join(', ');
      throw fail(409, `Not proven by the checker yet, so it cannot be accepted: ${words}.`);
    }
    if (working) throw fail(409, 'A session of it is still working. Accept it once it stops.');
    return dry ? null : gates.recordAccept(file, plan, { by, extra, at });
  }
  if (!j.allProven) {
    const left = j.checks.filter((c) => c.frozen && c.state !== 'proven' && c.state !== 'dropped');
    const words = left.length ? left.map((c) => `"${c.text}" (${c.state === 'removed' ? 'taken out of the file, not by you' : c.state === 'unproven' ? 'ticked with no proof' : 'not done'})`).join(', ') : 'its plan is not done';
    throw fail(409, `Not proven yet, so it cannot be accepted: ${words}.`);
  }
  if (working) throw fail(409, 'A session of it is still working. Accept it once it stops.');
  return dry ? null : gates.recordAccept(file, plan, { by, extra, at });
}

/**
 * Reopen an accepted piece of work, or one done by itself: no longer accepted. `id`: its piece of work, so the plan
 * as it stands is kept with the Reopen (doneSig) and work done in place is not done by itself again until it changes.
 */
export function reopen(file, plan, { id = null } = {}) {
  if (!gates.forgetAccept(file, plan, { sig: id ? doneSig(id, plan) : null })) throw fail(409, 'This piece of work is not accepted.');
  return true;
}

// For tests.
export function _reset() { data = null; last = { bySession: new Map(), ranBy: new Map(), meta: new Map() }; }
