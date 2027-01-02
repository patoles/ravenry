// Ideas and Rules as the Desk draws them (docs/NAVIGATION.md steps 4 and 5,
// the navigation picture A's A-ideas-* and A-rules-*): composed here from
// what the hub already keeps (the ideas, what came out of Talk, the pieces
// of work; the rules files, the decisions ledger, the suggestions), so the
// Mac and the phone draw the same page and decide nothing.
//
//   GET /api/ideas/page
//
//   { fromTalk: [{ id, kind: work|open, text, title, project, projectName,
//                  from: { model, family, at, reply, open }, work }],
//     ideas:    [{ id, name, pitch, status, stage, project, projectName,
//                  age, img, talks, step: idea|talk|work, pending,
//                  round: { n, picked, variants: [{ key, title, img }] } }],
//     parked:   [ the parked ideas, the same shape ],
//     became:   [{ work, project, projectName, title, state, words, tone,
//                  idea, item }],
//     counts:   { fromTalk, ideas, parked, became },
//     brainstorm, brainstormError }
//
//   GET /api/rules/page
//
//   { rows: [ a rule, a decision, a replaced decision, a suggestion ],
//     counts: { all, rules, decisions, suggested, replaced },
//     projects: [{ id, name }], suggestions: { seeded, off, sessions } }
//
// Each row carries `tab` (rules, decisions, suggested, replaced) and
// `projects` (the project ids it is for; [] for every project), so a
// client filters by its tabs, its project menu and its search alone.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import { parseBlocks, splitCite, replaceLine, wrapRule, mergeCite } from './repeats.mjs';
import { plainRule, backup, appendRule, SECTION } from './rules.mjs';
import { ago } from './projectpage.mjs';
import { t } from './strings.mjs';

const one = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const MOVING = new Set(['moving', 'checking', 'back']);

// ------------------------------------------------------------------ Ideas

/** How a piece of work stands, in the words of the Became work rows: "moving · step 1 of 3", "needs you". */
export function workWords(w, { started = false } = {}) {
  if (!w) return { words: t('ideas.workGone'), tone: 'tx3' };
  // Started a moment ago: its plan may still say "not started" until the hub reads the brief again.
  if (w.fromTalk && !started && !(w.sessions || []).some((x) => x.live && x.mine)) return { words: t('ideas.notStarted'), tone: 'tx3' };
  if (w.state === 'you') return { words: t('ideas.needsYou'), tone: 'you' };
  if (w.state === 'ready') return { words: t('ideas.readyToAccept'), tone: 'ok' };
  // Done by itself (work done in place, docs/CHECKER.md section 7): done, never "accepted".
  if (w.state === 'accepted') return { words: t(w.autoDone ? 'ideas.done' : 'ideas.accepted'), tone: 'ok' };
  const plan = w.plan || {};
  const m = /^(?:Idle at step|Step) (\d+) of (\d+)/.exec(w.line || '');
  const step = plan.current || (m ? Number(m[1]) : null), steps = plan.total || (m ? Number(m[2]) : null);
  if (MOVING.has(w.state) && step && steps) return { words: t('ideas.movingStep', { n: step, of: steps }), tone: 'work' };
  return { words: t('ideas.moving'), tone: 'work' };
}

function roundOf(it) {
  const rounds = (it.mockups && it.mockups.rounds) || [];
  const r = rounds[rounds.length - 1];
  if (!r) return null;
  return { n: r.n, picked: r.picked || null, variants: (r.variants || []).map((v) => ({ key: v.key, title: v.title || '', img: v.img || null })) };
}

/**
 * The Ideas page. `ideas`: ideas.view() (each with project, talks, became);
 * `talk`: talk.view(); `works`: the state's pieces of work; `names`: project
 * id to name.
 */
export function ideasPage({ ideas = {}, talk = {}, works = [], names = {}, now = Date.now() } = {}) {
  const byId = new Map((works || []).map((w) => [w.id, w]));
  const name = (id) => (id ? names[id] || id : null);
  const openReplies = new Set((((talk.talk || {}).messages) || []).filter((m) => m.kind === 'reply').map((m) => m.id));
  const items = [...(talk.items || []), ...((talk.past || []).flatMap((p) => p.items || []))];
  const seen = new Set();
  const fromTalk = [];
  const became = [];
  for (const i of items) {
    if (seen.has(i.id)) continue;
    seen.add(i.id);
    if (i.struck || (i.kind !== 'work' && i.kind !== 'open')) continue;
    // Written for a project the person has not made yet: it waits in Talk, on its Make the project, not here.
    if (i.kind === 'work' && !i.work) continue;
    const w = i.work && i.work.id ? byId.get(i.work.id) : null;
    const started = !!(i.work && i.work.started) || (w && !w.fromTalk);
    if (i.work && i.work.id && (started || i.kind === 'open')) {
      // Made into a piece of work: it is the work's now.
      if (w) became.push({ work: w.id, project: w.project, projectName: w.projectName || name(w.project), title: w.title, ...workWords(w, { started: !!(i.work && i.work.started) }), item: i.id, idea: null, at: (i.work.started && i.work.started.at) || i.at });
      continue;
    }
    if (i.parked) continue;
    if (i.kind === 'work' && i.work && i.work.id && !w) continue;
    fromTalk.push({
      id: i.id, kind: i.kind, text: i.text,
      title: i.kind === 'work' ? (i.work && i.work.title) || i.text : i.text,
      project: (i.work && i.work.project) || i.project || null,
      projectName: (i.work && i.work.projectName) || name(i.project) || null,
      from: { model: (i.from && i.from.model) || null, family: (i.from && i.from.family) || 'other', at: (i.from && i.from.at) || i.at, reply: (i.from && i.from.reply) || null, talk: i.talk || null, open: !!(i.from && openReplies.has(i.from.reply)) },
      work: i.work && i.work.id ? { id: i.work.id, title: i.work.title || null } : null,
      at: i.at,
    });
  }
  fromTalk.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  const card = (x) => ({
    id: x.id, name: x.name, pitch: x.pitch || '', status: x.status || '', stage: x.stage,
    project: x.project || null, projectName: name(x.project),
    age: ago(x.created || x.updated, now), img: x.img || null, talks: x.talks || 0,
    step: x.became ? 'work' : (x.talks || 0) > 0 ? 'talk' : 'idea',
    pending: !!x.pending, round: roundOf(x),
  });
  const live = (ideas.ideas || []);
  for (const x of live) {
    if (!x.became || !x.became.work) continue;
    const w = byId.get(x.became.work);
    if (!w) continue;
    became.push({ work: w.id, project: w.project, projectName: w.projectName || name(w.project), title: w.title, ...workWords(w, { started: !!x.became.started }), idea: x.id, item: null, at: x.became.at || null });
  }
  became.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  const mine = live.filter((x) => !(x.became && x.became.work && byId.has(x.became.work)));
  const yours = mine.filter((x) => x.stage !== 'park').map(card);
  const parked = mine.filter((x) => x.stage === 'park').map(card);
  return {
    fromTalk, ideas: yours, parked, became,
    counts: { fromTalk: fromTalk.length, ideas: yours.length, parked: parked.length, became: became.length },
    brainstorm: ideas.brainstorm || null, brainstormError: ideas.brainstormError || null,
  };
}

// ------------------------------------------------------------------ Rules

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const readOr = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

/** A rule's id: its file and its text as written, so an edit finds that line again or refuses. */
export function ruleId(file, raw) {
  return 'r' + crypto.createHash('sha1').update(`${real(file)}\n${raw}`).digest('hex').slice(0, 12);
}

/**
 * Every rule line of every rules file the agents read (server/rulefiles.mjs):
 * the global CLAUDE.md and AGENTS.md, then each project folder's. Each:
 * { id, file (absolute, the hub's only), raw, text, heading, path,
 * assistant, projects, scopeName }.
 */
export function ruleLines({ globalClaude, codexHome, projects = [] } = {}) {
  const out = [];
  const add = (file, label, assistant, projectIds, scopeName) => {
    const md = readOr(file);
    if (md == null) return false;
    for (const b of parseBlocks(md)) {
      const text = plainRule(splitCite(b.text).body);
      if (!text) continue;
      out.push({ id: ruleId(file, b.raw), file, raw: b.raw, text, heading: b.heading || null, path: label, assistant, projects: projectIds, scopeName });
    }
    return true;
  };
  if (globalClaude) add(globalClaude, '~/.claude/CLAUDE.md', 'claude', [], t('rules.everyProject'));
  if (codexHome) {
    const ov = path.join(codexHome, 'AGENTS.override.md');
    const o = readOr(ov);
    if (!(o && o.trim() && add(ov, '~/.codex/AGENTS.override.md', 'codex', [], t('rules.everyProject')))) add(path.join(codexHome, 'AGENTS.md'), '~/.codex/AGENTS.md', 'codex', [], t('rules.everyProject'));
  }
  const byFolder = new Map();
  for (const p of projects || []) {
    if (!p || p.hidden || !p.folder || !path.isAbsolute(p.folder)) continue;
    const k = real(p.folder);
    if (!byFolder.has(k)) byFolder.set(k, { folder: p.folder, ids: [], names: [] });
    byFolder.get(k).ids.push(p.id);
    byFolder.get(k).names.push(p.name || path.basename(p.folder));
  }
  for (const [, e] of [...byFolder].sort((a, b) => a[1].names[0].localeCompare(b[1].names[0]))) {
    const scope = e.names.sort((a, b) => a.localeCompare(b)).join(', ');
    add(path.join(e.folder, 'CLAUDE.md'), 'CLAUDE.md', 'claude', e.ids, scope);
    const ov = path.join(e.folder, 'AGENTS.override.md');
    const o = readOr(ov);
    if (!(o && o.trim() && add(ov, 'AGENTS.override.md', 'codex', e.ids, scope))) add(path.join(e.folder, 'AGENTS.md'), 'AGENTS.md', 'codex', e.ids, scope);
  }
  return out;
}

function whenWords(iso, now) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (x) => String(x).padStart(2, '0');
  const hm = `${p(d.getHours())}:${p(d.getMinutes())}`;
  const today = new Date(now);
  if (d.toDateString() === today.toDateString()) return t('rules.todayAt', { time: hm });
  const y = new Date(now - 86400000);
  if (d.toDateString() === y.toDateString()) return t('rules.yesterdayAt', { time: hm });
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${hm}`;
}
const dayWords = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
const timesWords = (n) => (n === 1 ? t('dec.once') : n === 2 ? t('dec.twice') : t('dec.times', { n }));

/**
 * The Rules page. `rules`: ruleLines(); `ledger`: decisions.query({ all:
 * true }) as viewed (decisions.view), newest first; `where(recorded_by)`:
 * the session it was said in; `repeats`: repeats.view(); `memory`:
 * rules.list(); `names`: project id to name; `assistantName(kind)`.
 */
export function rulesPage({ rules = [], ledger = [], where = () => null, repeats = null, memory = null, names = {}, assistantName = (k) => k, suggestionsOff = false, now = Date.now() } = {}) {
  const rows = [];
  const byId = new Map(ledger.map((d) => [d.id, d]));
  for (const r of rules) {
    rows.push({
      kind: 'rule', tab: 'rules', id: r.id, text: r.text, heading: r.heading, path: r.path, assistant: r.assistant, assistantName: assistantName(r.assistant),
      projects: r.projects, scopeName: r.scopeName, meta: [r.path, r.heading].filter(Boolean),
    });
  }
  for (const d of ledger) {
    const gone = !!d.overridden_by;
    const by = d.by === 'person' ? t('rules.addedByYou')
      : d.by === 'agent' ? t('rules.savedBy', { who: assistantName((d.recorded_by && d.recorded_by.assistant) || 'claude') || t('rules.anAgent') })
        : t('rules.savedByProgram');
    const said = where(d.recorded_by || null);
    const reads = d.reads_total || 0;
    const rep = gone ? byId.get(d.overridden_by) : null;
    const meta = gone
      ? [dayWords(d.at), rep ? t('rules.replacedBy', { quote: rep.quote.length > 60 ? `${rep.quote.slice(0, 58).replace(/\s+\S*$/, '')}...` : rep.quote, day: dayWords(rep.at) }) : null]
      : [whenWords(d.at, now), by, said ? t('dec.saidIn', { where: said }) : null, reads ? t('dec.readTotal', { times: timesWords(reads) }) : null];
    rows.push({
      kind: gone ? 'replaced' : 'decision', tab: gone ? 'replaced' : 'decisions', id: d.id, text: d.quote, scope: d.scope || null,
      projects: d.project ? [d.project] : [], scopeName: d.project ? names[d.project] || d.project : t('rules.everyProject'),
      at: d.at, undoUntil: d.undo_until || null, meta: meta.filter(Boolean),
      replaces: gone ? [] : (d.overrides || []).map((id) => byId.get(id)).filter(Boolean).map((o) => ({ id: o.id, quote: o.quote, at: o.at })),
    });
  }
  const sugg = [];
  for (const r of (repeats && repeats.seeded !== false ? repeats.rows || [] : [])) {
    const pid = r.quote && r.quote.projectId ? [r.quote.projectId] : [];
    sugg.push({
      kind: 'suggested', tab: 'suggested', from: 'repeat', id: r.id, text: t('rules.youSaid', { n: r.messages, rule: r.rule }), rule: r.rule,
      projects: pid, scopeName: (r.quote && r.quote.project) || null,
      meta: [t('rules.inSessions', { sessions: r.sessionsText || `${r.sessions} sessions`, last: r.last }), r.tail || null].filter(Boolean),
      button: r.button, action: r.kind, preview: r.preview || null, quote: r.quote ? { text: r.quote.text, project: r.quote.project, date: r.quote.date } : null,
    });
  }
  for (const m of ((memory && memory.rules) || []).filter((x) => x.pending)) {
    sugg.push({
      kind: 'suggested', tab: 'suggested', from: 'memory', id: m.id, text: m.text, rule: m.text,
      projects: [], scopeName: (m.projects || []).join(', ') || null, meta: [m.why], localLabel: m.localLabel || t('pg.thisProject'),
    });
  }
  // What waits for an answer first (the sidebar's "N new"), then the decisions and rules, the replaced ones last.
  const ordered = [...sugg, ...rows.filter((r) => r.kind === 'decision'), ...rows.filter((r) => r.kind === 'rule'), ...rows.filter((r) => r.kind === 'replaced')];
  const projects = [];
  const seenP = new Set();
  for (const r of ordered) for (const id of r.projects) if (!seenP.has(id) && names[id]) { seenP.add(id); projects.push({ id, name: names[id] }); }
  projects.sort((a, b) => a.name.localeCompare(b.name));
  const n = (tab) => ordered.filter((r) => r.tab === tab).length;
  return {
    rows: ordered,
    counts: { all: ordered.filter((r) => r.tab !== 'replaced').length, rules: n('rules'), decisions: n('decisions'), suggested: n('suggested'), replaced: n('replaced') },
    projects,
    suggestions: { seeded: !!(repeats && repeats.seeded !== false), off: !!suggestionsOff, sessions: (repeats && repeats.sessions) || 0, scope: (repeats && repeats.scope) || null },
  };
}

// ------------------------------------------------------------------ the person's own rules

const fail = (status, msg) => { const e = new Error(msg); e.status = status; return e; };
const tagOf = (s) => String(s || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-');
const MAX_RULE = 2000;

function cleanRule(text) {
  const w = plainRule(String(text || '').replace(/^\s*-\s+/, ''));
  if (!w) throw fail(400, 'Write the rule first.');
  if (Buffer.byteLength(w) > MAX_RULE) throw fail(400, `A rule is at most ${MAX_RULE} bytes.`);
  return w;
}

/**
 * Add a rule (the Rules page's Add a rule): one line appended under "## Added from the board" (rules.mjs appendRule)
 * of the global CLAUDE.md (`file` null) or a project's CLAUDE.md, after a timestamped backup. Never another line.
 */
export function addRule({ text, file, tag, cfg }) {
  const w = cleanRule(text);
  const line = file === cfg.globalClaudeMd ? wrapRule(w) : `- ${w}`;
  const bk = backup(file, cfg, tagOf(tag), 'CLAUDE');
  const r = appendRule(file, line);
  return { target: file, backup: bk, already: !!r.already, section: SECTION };
}

/**
 * Edit a rule (the Rules page's Edit): exactly the line `id` names (ruleLines), only while it still reads as it did
 * when the page was drawn (repeats.mjs replaceLine refuses otherwise), after a timestamped backup; its memory
 * citation kept.
 */
export function editRule({ id, text, lines, cfg }) {
  const r = lines.find((x) => x.id === id);
  if (!r) throw fail(409, 'That rule changed in its file since the page was drawn. Look again.');
  const w = cleanRule(text);
  const cite = splitCite(r.raw.replace(/^-\s+/, '').replace(/\n\s+/g, ' ')).cite;
  const merged = mergeCite(w, cite);
  const next = r.raw.includes('\n') ? wrapRule(merged) : `- ${merged}`;
  if (next === r.raw) return { target: r.file, backup: null, same: true };
  const bk = backup(r.file, cfg, tagOf(r.scopeName), r.assistant === 'codex' ? 'AGENTS' : 'CLAUDE');
  const out = replaceLine(r.file, r.raw, next);
  if (!out.ok) throw fail(409, 'That rule changed in its file since the page was drawn. Look again.');
  return { target: r.file, backup: bk };
}
