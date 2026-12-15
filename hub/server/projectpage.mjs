// A project's page (docs/NAVIGATION.md, the navigation picture A's
// A-project-mac.png and A-project-phone.png): what the Mac and the phone
// draw when a project is opened from the Desk's sidebar or its strip.
// Composed here from the state the clients already have (the projects, their
// sessions and the pieces of work) and the brief's first lines, read from its
// file; the clients draw it and decide nothing.
//
//   GET /api/project/page?id=<project id>
//
//   { id, name, folder,
//     counts:   { moving, ready, done },
//     moving:   [{ id, title, state, model, since, step, steps, stepText, now: { verb, text }, proven, total, session }],
//     ready:    [ the ready ones, the same shape ],
//     sessions: [{ key, name, assistant, model, state, idle, at, verb, text, work }],
//     brief:    { file, path, lead, text } | null,
//     objectives: [{ title, source, done, total, updated }],
//     done:     { total, rows: [{ id, title, at, proven, total, auto }] } }  (auto: done by itself, nothing to merge)
//
// Waiting on you is not here: the calls are the Desk's (state.checkpoints,
// state.works' gates and asks, state.desk), drawn by each client as its Desk
// draws them, so the page and the Desk never count differently.

import fs from 'node:fs';
import path from 'node:path';
import { nowLine } from './works.mjs';
import { nameOf } from './assistants.mjs';

const assistantName = (k) => nameOf(k) || (k ? String(k)[0].toUpperCase() + String(k).slice(1) : null);

const MOVING = new Set(['moving', 'checking', 'back', 'you']);
const TEXT_MAX = 420;

const one = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const clock = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

/** "2 h", "3 d": how long since, as the sidebar says it; null when unknown. */
export function ago(iso, now = Date.now()) {
  const t = Date.parse(iso || '');
  if (Number.isNaN(t)) return null;
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / 86400)} d`;
}

/**
 * The line a session's row says (Sessions as Trace): what it runs now, what it
 * asks, what it said last. The verb is the tool's first word ("Run", "Read",
 * "Edit") when the tool says one, "Asks" for a question, "Said" at rest.
 */
export function lineOf(s, gate = null) {
  const w = s.words || {};
  // `gate`: its piece of work's (server/works.mjs pastGate: a busy line naming it is not what it does).
  const nl = nowLine(s, gate);
  if (s.state === 'working') {
    const tool = one(nl.tool);
    const m = /^([A-Z][a-z]+):?\s+(.+)$/.exec(tool);
    // Waiting on its background work: what that does (server/nowline.mjs bgOf), the list it opens with it.
    if (nl.bg && nl.text) return { verb: '', text: one(nl.text), at: nl.at || s.since || null, bg: nl.bg };
    if (m) return { verb: m[1], text: m[2], at: nl.at || s.since || null };
    return { verb: '', text: one(nl.text) || tool, at: nl.at || s.since || null };
  }
  const q = one(w.question);
  if (q) return { verb: 'Asks', text: q, at: s.since || null };
  const said = one(nl.text);
  return { verb: said ? 'Said' : '', text: said, at: s.since || null };
}

/** The brief's first lines: its goal, else the first paragraph of its file; else CLAUDE.md's (or AGENTS.md's) first. */
export function briefLines(p, read = (f) => fs.readFileSync(f, 'utf8')) {
  const b = p.brief || null;
  const para = (md) => {
    const body = String(md || '').replace(/^---\n[\s\S]*?\n---\n/, '');
    for (const block of body.split(/\n\s*\n/)) {
      const t = block.split('\n').filter((l) => !/^\s*(#|<!--|>|[-*]\s|\d+\.\s|```|\|)/.test(l)).join(' ');
      if (one(t)) return one(t);
    }
    return '';
  };
  let file = null, shown = null, text = '';
  if (b) {
    file = b.file || null;
    shown = b.path || null;
    text = one(b.goal);
    if (!text && file) { try { text = para(read(file)); } catch { text = ''; } }
  }
  if (!text && p.folder) {
    for (const name of ['CLAUDE.md', 'AGENTS.md']) {
      const f = path.join(p.folder, name);
      try { text = para(read(f)); } catch { continue; }
      if (text) { if (!file) { file = f; shown = `${p.folderShort || p.folder}/${name}`; } break; }
    }
  }
  if (!text && !file) return null;
  if (text.length > TEXT_MAX) text = `${text.slice(0, TEXT_MAX - 1).replace(/\s+\S*$/, '')}…`;
  // Its first sentence in bold when it is a short one ("Firefret."), as the picture writes it.
  const m = /^([^.!?]{1,48}[.!?])\s+(.+)$/.exec(text);
  const lead = m && m[1].split(/\s+/).length <= 6 ? m[1] : null;
  return { file: file ? path.basename(file) : null, path: shown, lead, text: lead ? m[2] : text };
}

function workRow(w, sessionsByKey) {
  const live = (w.sessions || []).filter((x) => x.live && x.mine);
  const top = live[live.length - 1] || (w.sessions || []).filter((x) => x.shown).pop() || null;
  const key = top ? `${w.project}/${top.surfaceId}` : null;
  const s = key ? sessionsByKey.get(key) : null;
  const plan = w.plan || {};
  const m = /^(?:Idle at step|Step) (\d+) of (\d+): (.+)$/.exec(w.line || '');
  const line = s ? lineOf(s, w.gate || null) : null;
  return {
    id: w.id, title: w.title, state: w.state,
    model: [assistantName(top && top.assistant), (w.model && (w.model.name || w.model.short)) || (top && (top.modelName || top.modelShort))].filter(Boolean).join(', ') || null,
    since: w.startedAt || null,
    step: plan.current || (m ? Number(m[1]) : null), steps: plan.total || (m ? Number(m[2]) : null),
    stepText: m ? m[3] : null, line: w.line || null,
    now: line && line.text ? { verb: line.verb, text: line.text, ...(line.bg ? { bg: line.bg } : {}) } : null,
    proven: w.proven || 0, total: w.total || 0,
    session: key,
  };
}

/** The page of project `id` in `state` (the snapshot the clients get), or null when there is no such project. */
export function view(state, id, { now = Date.now(), read } = {}) {
  const p = (state.projects || []).find((x) => x.id === id);
  if (!p) return null;
  const sessions = (p.sessions || []).filter((s) => !s.handed && s.state !== 'handed' && s.live !== false);
  const byKey = new Map(sessions.map((s) => [`${p.id}/${s.surfaceId}`, s]));
  const works = (state.works || []).filter((w) => w.project === p.id);
  const moving = works.filter((w) => MOVING.has(w.state)).map((w) => workRow(w, byKey));
  const ready = works.filter((w) => w.state === 'ready').map((w) => workRow(w, byKey));
  const accepted = works.filter((w) => w.state === 'accepted' && w.accepted)
    .sort((a, b) => String(b.accepted.at || '').localeCompare(String(a.accepted.at || '')))
    .map((w) => ({ id: w.id, title: w.title, at: w.accepted.at || null, proven: w.proven || 0, total: w.total || 0, ...(w.autoDone ? { auto: true } : {}) }));
  const workOf = new Map();
  // Only a piece of work not done holds its session (server/works.mjs workOf): once done, its session is its own.
  for (const w of works) if (w.state !== 'accepted') for (const x of w.sessions || []) if (x.mine) workOf.set(`${p.id}/${x.surfaceId}`, w.id);
  // Working first, then the ones asking, then at rest, the most recent first.
  const rank = (s) => (s.state === 'working' || s.state === 'away' ? 0 : s.state === 'you' || s.state === 'dialog' || s.state === 'question' ? 1 : 2);
  const deskRows = new Map((((state.desk || {}).sessions) || []).map((r) => [r.key, r]));
  const rows = sessions.filter((s) => !s.program).map((s) => {
    const gate = (works.find((w) => w.id === workOf.get(`${p.id}/${s.surfaceId}`)) || {}).gate || null;
    const l = lineOf(s, gate);
    // Its machine asleep or not answering (docs/REMOTE.md, F4): said so, with what it was doing last (the Desk's row).
    const dr = deskRows.get(`${p.id}/${s.surfaceId}`) || null;
    const away = dr && dr.away ? dr.away : s.away && s.away.how ? { machine: s.away.machine, how: s.away.how, since: s.away.since || null } : null;
    const idle = rank(s) === 2 ? ago(s.since, now) : null;
    const nl = nowLine(s, gate);
    return {
      key: `${p.id}/${s.surfaceId}`, name: s.topic || p.name, assistant: assistantName(s.assistant), model: s.modelName || s.modelShort || null,
      state: away ? 'away' : s.state === 'working' ? 'working' : rank(s) === 1 ? 'you' : 'idle', idle: idle && idle !== 'now' && !away ? idle : null,
      ...(away ? { away } : {}),
      at: clock(away ? away.since : l.at), verb: away ? '' : l.verb, text: away ? away.lastNow || l.text : l.text, ...(l.bg ? { bg: l.bg } : {}), work: workOf.get(`${p.id}/${s.surfaceId}`) || null, since: s.since || null,
      // The session as the Desk lists one (server/works.mjs deskView), for its chat beside the page: any session of the
      // project, a piece of work's too, opens there.
      desk: {
        key: `${p.id}/${s.surfaceId}`, project: p.id, projectName: p.name, surfaceId: s.surfaceId, sessionId: s.sessionId || null,
        title: s.topic || p.name, state: s.state, group: s.state === 'working' ? 'moving' : rank(s) === 1 ? 'calls' : 'idle',
        question: one((s.words || {}).question) || null, now: nl.text || '', nowAt: s.state === 'working' ? nl.at || null : null, nowBg: s.state === 'working' ? nl.bg || null : null, since: s.since || null,
        model: s.modelName || s.modelShort ? { name: s.modelName || null, short: s.modelShort || null } : null,
        work: workOf.get(`${p.id}/${s.surfaceId}`) || null, canStop: s.state === 'working' && !away && String(s.surfaceId || '').startsWith('ravenry:'), cards: [],
        machine: s.machine || null, ...(dr && dr.machineKind ? { machineKind: dr.machineKind } : {}), away,
      },
    };
  }).sort((a, b) => (rank({ state: a.state === 'you' ? 'you' : a.state }) - rank({ state: b.state === 'you' ? 'you' : b.state })) || String(b.since || '').localeCompare(String(a.since || '')));
  const objectives = (p.plans || []).map((f) => ({ title: f.title || null, source: f.source || null, done: f.done || 0, total: f.total || 0, updated: f.updatedAt || null, ago: ago(f.updatedAt, now) }));
  return {
    id: p.id, name: p.name, folder: p.folderShort || p.folder || null,
    counts: { moving: moving.length, ready: ready.length, done: accepted.length },
    moving, ready, sessions: rows,
    brief: briefLines(p, read),
    objectives,
    done: { total: accepted.length, rows: accepted },
  };
}
