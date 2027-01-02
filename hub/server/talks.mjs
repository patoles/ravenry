// Conversations (hub/docs/TALKS.md): one box, from a first thought to a plan
// to the work. Send makes a conversation at once, in a project, in a new one,
// or in none; the agent reads and answers and changes nothing; when there is
// something to do its plan shows in the conversation, and the person's Start
// turns that same conversation into the work.
//
// - The turns, the store and what was decided are Talk's (server/talk.mjs),
//   and each agent's command is Talk's runners' (server/talkrunners.mjs, its
//   reading kind): this module says what a conversation is told, reads what it
//   marked, keeps its plan, and follows its work once started.
// - An agent runs no command here, so what it marks comes in its answer: one
//   block at the end (```ravenry, JSON), taken out before the person reads it:
//   what was decided, what is still open, a plan in the planner's own form
//   (server/planner.mjs validateDraft, markChanges), other tasks. A plan that
//   does not check out goes back to the agent once, by itself.
// - Start (the person's alone): the plan goes into the project's brief as New
//   work's does, and a worker starts on it (server/index.mjs talksStartWork),
//   on the conversation's own session where the agent can open it again in the
//   work's folder, else on a new one that reads the conversation first.
// - After Start the conversation follows its worker's trace: what it says, the
//   person's words sent from elsewhere, the questions answered. The state of
//   the work is the work's (server/works.mjs), said in plain words (rowOf).

import path from 'node:path';
import * as talk from './talk.mjs';
import * as runners from './talkrunners.mjs';
import * as workers from './workers.mjs';
import * as planner from './planner.mjs';
import { hm } from './planfmt.mjs';

/** The agents whose session opens again in the work's folder (measured, hub/docs/TALKS.md). OpenCode's stays in the folder it began in. */
export const SAME_SESSION = ['claude', 'codex', 'antigravity'];
const MAX_TITLE = 120;
const MAX_TASKS = 5;
const MAX_MARK = 600;
const LINES = 6;
// What a new session reads of a long conversation: its end.
const MAX_CARRY = 200 * 1024;

let deps = {
  // { id, name, folder, machine } of a project on the board, or null.
  project: () => null,
  rules: () => [],
  decisions: () => '',
  // { name, folder } of a project that could be made, or a refusal thrown in words (nothing made).
  checkProject: () => { throw new Error('not wired'); },
  makeProject: async () => { throw new Error('not wired'); },
  startWork: async () => ({ ok: false, error: 'not wired' }),
  swapWork: async () => ({ ok: false, error: 'not wired' }),
  tellWork: async () => ({ ok: false, error: 'not wired' }),
  stopWork: async () => ({ ok: false, error: 'not wired' }),
  works: () => [],
  cards: () => [],
  projectsRoot: () => null,
  log: (s) => console.log(`talks: ${s}`),
};
export function init(d) { deps = { ...deps, ...d }; }

const iso = () => new Date().toISOString();
const oneLine = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const cut = (s, n) => { const t = oneLine(s); return t.length > n ? t.slice(0, n - 3).replace(/\s+\S*$/, '') + '...' : t; };
const fail = (status, message, extra = {}) => Object.assign(new Error(message), { status }, extra);
const same = (a, b) => oneLine(a).toLowerCase().replace(/[.!?]+$/, '') === oneLine(b).toLowerCase().replace(/[.!?]+$/, '');

// ------------------------------------------------------------ what the agent is told

const FENCE = '```ravenry';

function placeWords(t) {
  const p = t.project && deps.project(t.project.id);
  if (p) return `It is about the project ${p.name}, in ${p.folder}. Read there what you need before you answer (its CLAUDE.md, AGENTS.md or README first, then the files the question is about), and look for files in that folder only.`;
  if (t.newProject) return `It is about a new project, ${t.newProject.name}. Its folder does not exist yet, so there is nothing to read: it is made when they press Start.${t.newProject.rules ? ` What they want there, always: ${t.newProject.rules.join(' / ')}` : ''}`;
  return 'It is about no project. There are no files to read.';
}

function instructions(t) {
  const p = t.project && deps.project(t.project.id);
  const rules = p ? deps.rules(p) : [];
  const decided = p ? deps.decisions(p.id) : '';
  return [
    'You are talking with someone in Ravenry, an app where a person thinks something through with you and then has it done. For now you read and answer only: you have no way to change a file or run a command, and nothing in their project changes before they press Start. That is how it should be, so never apologise for it, never ask them to allow something, and never paste whole files for them to copy.',
    placeWords(t),
    '',
    'How to answer:',
    '- Like a colleague: short, plain sentences, no headings, no jargon. Words the person used, not names of functions, unless they use them.',
    '- They may have only a question or half an idea. Think along: say what you found, give two or three ideas as a numbered list when there are several ways, and which one you would take. Never ask them for a goal.',
    '- You can read web pages and search the web.',
    '- When you offered a choice, a bare "ok" picks nothing: ask which one.',
    '',
    `When there is something to do, give a plan. A clear request gets its plan straight away, in your first answer. Read the files it touches first, so the plan comes from the code and not from the sentence. If one thing is missing that would change the plan, ask that one short question instead. When they say what to change, give the whole plan again. Never say you will start: a Start button shows under your plan.`,
    '',
    'What you mark goes in one block at the very end of your answer, only when there is something to mark. The person never sees the block itself: Ravenry draws it, so do not repeat the steps in your sentences ("Here is the plan. Tell me if something should change." is enough).',
    FENCE,
    '{"decided": ["what the person just settled, one plain sentence each"], "open": ["a question or idea left for later"], "settled": ["an open one that is answered now, in the same words"], "plan": {"title": "3 to 7 plain words", "goal": "one sentence: what is there once it is done", "steps": [{"id": "new", "kind": "do", "text": "Show the plants that need water today first", "detail": "src/watering-page.ts", "arms": [], "choices": [], "rule": ""}]}, "tasks": [{"title": "a few words", "text": "what to do, whole"}]}',
    '```',
    'Every part can be left out. Mark as decided only what the person said, never your own idea. "tasks" is for something else to do that is not part of this plan: each one gets a conversation of its own.',
    '',
    'The plan:',
    ...planner.HOW.filter((l) => !/^Questions:/.test(l)),
    'The first words of a step are what the person reads: plain, 3 to 9 words. Files and commands go in "detail".',
    'A step you keep keeps its id; a new one gets id "new".',
    p ? planner.rulesBlock(rules) : '',
    ...(decided ? ['', decided] : []),
  ].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n');
}

const planNow = (t) => `The plan as it stands (JSON): ${planner.stepsJson(t.plan.steps)}`;

/** A turn's prompt (server/talk.mjs startTurn): all of it on a new session, the words and what changed since on a resumed one. */
function prompt(t, msg, { first, before = [], notice = null }) {
  const pics = (msg.pictures || []).map((p) => `They attached a picture: ${p.path} (look at it).`);
  const out = [];
  const waiting = t.plan && !t.plan.startedAt;
  if (first) {
    out.push(instructions(t), '');
    if (t.past && t.past.length) out.push('Work already came out of this conversation and is done. What they ask now is read and answered again first, and a new plan waits for Start again.', '');
    if (before.length) out.push('The conversation so far:', ...before, '');
    if (waiting) out.push(planNow(t), '');
    out.push('The person says:');
  } else {
    if (notice) out.push(notice, '');
    if (t.movedAt) out.push(`Ravenry: the person moved this conversation. ${placeWords(t)}`, ...(t.project && deps.project(t.project.id) ? [planner.rulesBlock(deps.rules(deps.project(t.project.id)))] : []), '');
    if (waiting && t.plan.edited) out.push(`Ravenry: the person changed the plan themselves. ${planNow(t)}`, '');
    out.push(`(Ravenry: still reading only. What is decided, left open, or to do goes in the ${FENCE.slice(3)} block at the end.)`, '');
  }
  t.movedAt = null;
  if (t.plan) t.plan.edited = false;
  return [...out, msg.text, ...pics].join('\n').trim();
}

// ------------------------------------------------------------ what it marked

/** The words of an answer without its block, also while it is still being written. */
export function shown(raw) {
  let s = String(raw || '');
  const at = s.indexOf(FENCE);
  if (at >= 0) s = s.slice(0, at);
  else {
    // The fence half written at the very end.
    const m = /(?:^|\n)(`{1,3}[a-z]*)$/.exec(s);
    // (never the end of a piece of code it shows: that one closes a fence.)
    if (m && FENCE.startsWith(m[1]) && (s.slice(0, s.length - m[1].length).match(/^```/gm) || []).length % 2 === 0) s = s.slice(0, s.length - m[1].length);
  }
  return s.trim();
}

/** An answer's block: { data } (null with none) or { error }. */
export function blockOf(raw) {
  const s = String(raw || '');
  const at = s.lastIndexOf(FENCE);
  if (at < 0) return { data: null };
  const body = s.slice(at + FENCE.length).replace(/^[^\n{]*/, '');
  const end = body.lastIndexOf('```');
  const json = (end >= 0 ? body.slice(0, end) : body).trim();
  try {
    const data = JSON.parse(json);
    return data && typeof data === 'object' && !Array.isArray(data) ? { data } : { error: 'The block is not a JSON object.' };
  } catch (e) { return { error: `The block is not JSON (${cut(e.message, 120)}).` }; }
}

const ruleMap = (t) => { const p = t.project && deps.project(t.project.id); return new Map((p ? deps.rules(p) : []).map((r) => [r.id, r.text])); };
const AGAIN = (why) => `Ravenry could not read what you marked: ${why} Send the whole block again, and only the block, with your answer's plan in the form you were given.`;

/** A turn over (server/talk.mjs endTurn): what it marked, kept. Returns the words to send back at once, or null. */
function ended(t, reply, raw, { stopped, again }) {
  if (stopped) return null;
  t.unread = true;
  const { data, error } = blockOf(raw);
  const plan = data && data.plan && typeof data.plan === 'object' ? planner.validateDraft(data.plan, ruleMap(t)) : null;
  const why = error || (plan && !plan.ok ? plan.error : null);
  if (why) {
    deps.log(`${t.id}: what ${reply.assistant} marked could not be read${again ? ' again' : ''}: ${why}`);
    if (!again) return AGAIN(why);
    reply.error = 'Its plan could not be read. Ask for the plan again.';
  }
  if (!data) return null;
  for (const kind of ['decided', 'open']) {
    for (const w of (Array.isArray(data[kind]) ? data[kind] : []).slice(0, 12)) {
      const text = cut(w, MAX_MARK);
      if (text && !talk.itemsOf(t.id).some((i) => i.kind === kind && same(i.text, text))) talk.addItem(t, kind, text, reply);
    }
  }
  for (const w of Array.isArray(data.settled) ? data.settled : []) for (const i of talk.itemsOf(t.id)) if (i.kind === 'open' && !i.struck && same(i.text, w)) i.struck = { at: iso(), settled: true };
  if (plan && plan.ok) {
    const v = plan.value;
    const old = t.plan && !t.plan.startedAt ? t.plan : null;
    const m = planner.markChanges(old ? old.steps : [], v.steps);
    t.plan = { rev: ((t.plan && t.plan.rev) || 0) + 1, title: v.title, goal: cut(data.plan.goal, 300) || (old && old.goal) || v.title, steps: m.steps, marks: old ? m.marks : {}, removed: old ? m.removed.length : 0, at: iso(), startedAt: null };
    reply.plan = t.plan.rev;
  }
  for (const x of (Array.isArray(data.tasks) ? data.tasks : []).slice(0, MAX_TASKS)) {
    const text = oneLine(x && (x.text || x.title));
    if (!text) continue;
    if (talk.list().some((o) => o.from && o.from.id === t.id && (same(o.opening, text) || same(o.title, x.title)))) continue;
    const n = make({ project: t.project, newProject: null, lead: t.lead, title: cut(x.title || text, MAX_TITLE) });
    n.opening = text.slice(0, 4000);
    n.from = { id: t.id };
    talk.kept(n);
  }
  if (!reply.text && !reply.error) reply.text = plan && plan.ok ? 'Here is the plan. Tell me if something should change.' : 'Noted.';
  return null;
}

/** One thing the agent did while it answers: its live line, and a file it read counted. */
function did(t, reply, d) {
  reply.did = [...(reply.did || []), line(t, d)].slice(-LINES);
  if (d.file) { const f = new Set(reply.files || []); f.add(d.file); reply.files = [...f].slice(0, 500); reply.read = reply.files.length; }
  return true;
}
function line(t, d, at = iso()) {
  const p = t.project && deps.project(t.project.id);
  let code = d.code || '';
  for (const root of [t.work && t.work.folder, p && p.folder].filter(Boolean)) if (code.startsWith(root + path.sep)) { code = code.slice(root.length + 1); break; }
  return { at, text: d.text, code };
}

talk.useBox({ prompt, shown, ended, did });

// ------------------------------------------------------------ one conversation

const DRAFT = () => ({ messages: [], session: null, switched: false, style: 'box', rev: 0, plan: null, work: null, past: [] });
function make({ project = null, newProject = null, lead, title = null }) {
  const at = iso();
  return talk.addThread({ id: 't' + Math.random().toString(16).slice(2, 12).padEnd(10, '0'), startedAt: at, at, ...DRAFT(), lead: { ...lead }, project, newProject, title });
}

function get(id) {
  const t = talk.thread(id);
  if (!t) throw fail(404, 'That conversation is no longer there.');
  return t;
}
// Talk's own, opened in the one box: from here on it is a conversation as the others.
function boxed(t) {
  if (t.style === 'box') return t;
  Object.assign(t, { ...DRAFT(), ...t, style: 'box', lead: { ...(t.lead || talk.leadNow()) } });
  return t;
}

function placeOf({ project, newProject, text = '' }) {
  if (newProject && typeof newProject === 'object') {
    const name = oneLine(newProject.name) || nameFrom(text);
    const c = deps.checkProject({ name, parentFolder: newProject.parentFolder || null });
    // Its label (sorting only) and what its agents should always or never do: written in it when Start makes it.
    const rules = String(newProject.rules || '').split('\n').map(oneLine).filter(Boolean).slice(0, 20).map((l) => cut(l, 300));
    return { project: null, newProject: { name: c.name, folder: c.folder, parentFolder: newProject.parentFolder || null, ...oneLine(newProject.label) && { label: cut(newProject.label, 40) }, ...rules.length && { rules } } };
  }
  if (project == null || project === '') return { project: null, newProject: null };
  const p = deps.project(String(project));
  if (!p) throw fail(404, 'That project is no longer there.');
  if (p.machine) throw fail(409, `${p.name} is on ${p.machine}. A conversation reads projects on this Mac only, for now.`);
  if (!p.folder) throw fail(409, `${p.name} has no folder to read.`);
  return { project: { id: p.id, name: p.name }, newProject: null };
}
/** A project's name from a sentence, where the person gave none: "Make a packing list I can share" is "Packing list". */
export function nameFrom(text) {
  const first = oneLine(String(text).split(/[.!?\n]/)[0]).replace(/^(?:please|can you|could you|i want to|i want|i would like to|i'd like to|let's|help me|make me|make|build me|build|create|write|an idea for)\s+/i, '').replace(/^(?:please|make|build|create|write)\s+/i, '').replace(/^(?:an?|the|my|some)\s+/i, '');
  const w = first.split(' ');
  const stop = w.findIndex((x, i) => i > 0 && /^(?:that|which|where|who|i|we|to|for|with|so|and|from|in|on)$/i.test(x));
  const n = w.slice(0, Math.min(stop > 0 ? stop : 4, 4)).join(' ').replace(/[^\p{L}\p{N} '&-]/gu, '').trim();
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : 'New project';
}

const firstWords = (t) => { const m = t.messages.find((x) => x.kind === 'you' && x.text); return m ? cut(m.text.split('\n').find((l) => l.trim()) || m.text, 80) : t.opening ? cut(t.opening, 80) : 'A picture'; };
const titleOf = (t) => t.title || firstWords(t);
const agentOf = (t) => { const l = t.lead || talk.leadNow(); return { id: l.assistant, name: talk.nameOfAgent(l.assistant), model: l.model || null, modelName: talk.nameSaid(t, l.assistant, l.model) }; };
const pathsOf = (t) => ({ ...t.newProject && { name: t.newProject.name, folder: t.newProject.folder } });

// ------------------------------------------------------------ a question said once

const FILLER = new Set('a an the is are am of or and to for me you your i my it this that which one please pick choose say tell answer waiting wait here now question step gate a b c d e f'.split(' '));
const wordsOf = (x) => oneLine(x).toLowerCase().replace(/[’]/g, "'").match(/[\p{L}\p{N}']+/gu) || [];

/**
 * An agent's message without the end of it that only says again the question its card asks: every word of those last
 * paragraphs is in the question or its choices, and most of the question is there, and without a
 * sentence of its last one that asks the same in other words. '' when nothing else was said.
 */
export function withoutAsk(text, question, choices = []) {
  const q = new Set(wordsOf(question).filter((w) => !FILLER.has(w)));
  const known = new Set([...q, ...choices.flatMap(wordsOf)]);
  if (!q.size) return text;
  const pars = String(text || '').split(/\n[ \t]*\n/);
  const met = new Set();
  let end = pars.length;
  for (; end > 0; end--) {
    const ws = wordsOf(pars[end - 1].replace(/^\s*(?:[-*]|\(?[A-Za-z0-9]{1,2}[.):])\s+/gm, ''));
    if (!ws.every((w) => known.has(w) || FILLER.has(w) || /^\d+$/.test(w))) break;
    for (const w of ws) if (q.has(w)) met.add(w);
  }
  if (end < pars.length && met.size >= q.size * 0.6) return pars.slice(0, end).join('\n\n').trim();
  // The same question in other words, in its last paragraph: a sentence that ends with "?", names every choice and shares
  // a word with the card's ("which day should it start on: today (2 January) or Monday?"). What is beside it stays.
  const named = choices.map((c) => wordsOf(c).filter((w) => !FILLER.has(w))).filter((c) => c.length);
  if (named.length < 2) return text;
  const own = [...q].filter((w) => !named.some((c) => c.includes(w)));
  const again = (x) => { const said = new Set(wordsOf(x)); return /\?[*_]*\s*$/.test(x) && named.every((c) => c.every((w) => said.has(w))) && (!own.length || own.some((w) => said.has(w))); };
  const parts = (pars[pars.length - 1] || '').split(/(?<=[.!?][*_]*\s+|\n)/);
  if (!parts.some(again)) return text;
  return [...pars.slice(0, -1), parts.filter((x) => !again(x)).join('').trim()].join('\n\n').trim();
}

/** The messages as they are shown: what the work said just before a question, without that question. */
function saidOnce(t, row) {
  const out = t.messages.map((m) => msgOf(t, m));
  const clean = (k, question, choices) => { if (k >= 0 && out[k].kind === 'reply' && out[k].work) out[k] = { ...out[k], text: withoutAsk(out[k].text, question, choices) }; };
  out.forEach((m, k) => { if (m.kind === 'asked') clean(k - 1, m.text, [...(m.choices || []), m.answer || '']); });
  if (row.state === 'waiting' && ['question', 'pick', 'command', 'secret'].includes(row.waiting.kind)) clean(out.length - 1, row.waiting.text, row.waiting.choices || []);
  return out.filter((m) => m.kind !== 'reply' || !m.work || m.text);
}

/** The person answered a question of a conversation's work on its card: the question and the answer, said there. */
export function answered(work, { question, answer = null, choices = [] }) {
  const t = talk.list().find((x) => x.work && x.work.id === work);
  if (!t || !oneLine(question)) return false;
  // What the work said until then comes first.
  follow(t);
  const at = iso();
  t.messages.push({ id: `asked-${Date.parse(at)}-${t.messages.length}`, kind: 'asked', text: oneLine(question), answer, choices: choices.map(oneLine), at });
  // Left open until then: it is settled now.
  for (const i of talk.itemsOf(t.id)) if (i.kind === 'open' && !i.struck && !withoutAsk(i.text, question, choices)) i.struck = { at, settled: true };
  talk.kept(t);
  return true;
}

/** The person has the conversation open: its answer is no longer a new one. */
export function read(id) {
  const t = talk.thread(id);
  if (!t) return false;
  if (t.unread) { t.unread = false; t.rev = (t.rev || 0) + 1; talk.saveThread(t); }
  return true;
}

// ------------------------------------------------------------ its work, followed

/**
 * A call of the work's that only keeps Ravenry's own plan: its file read or written, the ravenry command, the time
 * read for it. The person did not ask for those: never a line of what it did.
 */
export function ownCall(d, name, input, { plan, folder }) {
  const isPlan = (f) => { if (!f || !plan) return false; const p = path.resolve(folder || path.dirname(plan), String(f).replace(/^['"]|['"]$/g, '')); return p === plan || (!!folder && p === path.join(folder, path.basename(plan))); };
  if (!d) return false;
  if (d.text !== 'Ran') return isPlan(d.file || (['Edited', 'Wrote'].includes(d.text) ? d.code : null)) || (d.text === 'Looked for' && isPlan(input && input.path));
  const cmd = String((input && (input.command || input.CommandLine)) || d.code);
  // Each command of the line: all of them must be for the plan alone.
  // (words in quotes stand as one word: a | in them starts no command)
  const quoted = [];
  const bare = cmd.replace(/^(?:\S*\/)?(?:ba|z|da)?sh\s+-l?c\s+(['"])([\s\S]*)\1\s*$/, '$2').replace(/'([^']*)'|"((?:\\.|[^"\\])*)"/g, (_, a, b) => `\u0001${quoted.push(a ?? b) - 1}\u0002`);
  const whole = (w) => w.replace(/\u0001(\d+)\u0002/g, (_, n) => quoted[n]);
  const parts = bare.split(/&&|\|\||[;|\n]/).map((x) => x.trim()).filter(Boolean);
  const aside = (x) => /^(?:cd|pwd|date|echo|true)\b(?!.*[<>])/.test(x);
  const own = (x) => /^(?:[\w/.~-]*\/)?ravenry\s/.test(x) && !/[<>]/.test(x)
    || (/^(?:cat|head|tail|sed -n|grep|wc|nl|awk)\b/.test(x) && !/>/.test(x) && ((fs) => fs.length > 0 && fs.every(isPlan))(x.split(/\s+/).slice(1).map(whole).filter((w) => /[./]/.test(w) && !/^-/.test(w))));
  const filter = (x) => /^(?:head|tail|wc|grep|sort)\b/.test(x) && !/>/.test(x);
  return parts.length > 0 && !/\$\(|`/.test(cmd) && parts.every((x) => aside(x) || own(x) || filter(x)) && (parts.some(own) || parts.every(aside));
}

const cursors = new Map(); // worker id -> { pos, lines, asked }
const PERSON_ELSEWHERE = new Set(['desk', 'phone', 'composer', 'board']);

const planOf = (t) => { const f = t.project && deps.planFile ? deps.planFile(t.project.id) : null; return f ? path.resolve(f) : null; };

/** What the work's sessions said since last time, into the conversation. Returns whether it has new messages. */
function follow(t) {
  const w = t.work;
  if (!w) return false;
  let news = false;
  for (const rec of workers.list().filter((x) => x.work === w.id)) {
    w.read = w.read || {};
    let c = cursors.get(rec.id);
    if (!c) { c = { pos: w.read[rec.id] || 0, lines: [], at: 0 }; cursors.set(rec.id, c); }
    const { entries, pos } = workers.traceSince(rec, c.pos);
    if (pos === c.pos) continue;
    let add = false;
    for (const e of entries) {
      const id = `${rec.id}-${Date.parse(e.at)}-${t.messages.length}`;
      if (e.k === 'you' && PERSON_ELSEWHERE.has(e.by)) { t.messages.push({ id, kind: 'you', text: String(e.text || ''), at: e.at }); add = true; }
      else if (e.k === 'said' && oneLine(e.text)) { const st = workers.statusOf(rec) || {}; t.messages.push({ id, kind: 'reply', text: String(e.text).trim(), at: e.at, partial: false, assistant: rec.assistant || 'claude', model: { name: modelOf(t, rec, st) }, work: true }); add = true; }
      else if (e.k === 'answer' && e.question) { t.messages.push({ id, kind: 'asked', text: oneLine(e.question), answer: e.secret ? null : String(e.text || ''), at: e.at }); add = true; }
      else if (e.k === 'call') { let d = runners.didWords(e.name, e.input); if (ownCall(d, e.name, e.input, { plan: planOf(t), folder: w.folder })) d = null; if (d) w.did = line(t, d, e.at); if (d) c.lines = [...c.lines, w.did].slice(-LINES); }
      else if (e.k === 'you' && !e.steer) c.lines = [];
    }
    c.pos = pos;
    w.at = iso();
    if (add) { w.read[rec.id] = pos; news = true; }
  }
  return news;
}
const modelOf = (t, rec, st) => st.modelLabel || (st.model && talk.nameSaid(t, rec.assistant || 'claude', st.model)) || agentOf(t).modelName;

const CARD_KIND = { ask: 'question', pick: 'pick', permission: 'command', approve: 'command', secret: 'secret' };

/** The work's state in a conversation's words: { state, says, step, waiting }. */
function workState(t) {
  const w = deps.works().find((x) => x.id === t.work.id) || null;
  const steps = t.plan ? t.plan.steps : [];
  if (!w) {
    // Just started: the board has not read it yet. Gone for longer than that: taken out of the project by hand.
    const young = Date.now() - Date.parse(t.work.at) < 60000;
    return young ? { state: 'working', says: 'Starting', step: steps[0] ? { n: 1, of: steps.length, text: steps[0].text } : null, waiting: null } : { state: 'idle', says: 'Its plan is no longer in the project', step: null, waiting: null };
  }
  const live = stepsLive(w);
  const cur = live.find((s) => s.n === w.plan.current) || null;
  const step = cur ? { n: cur.n, of: w.plan.total, text: cur.text } : null;
  const at = (s) => `${s} step ${step ? step.n : w.plan.current || 1} of ${w.plan.total}`;
  const wait = (kind, text, card = null, choices = null) => ({ state: 'waiting', says: text, step, waiting: { kind, text, card, ...(choices && choices.length ? { choices } : {}) } });
  if (w.state === 'accepted') return { state: 'done', says: `Done at ${hm(new Date(w.accepted.at))}`, step: null, waiting: null };
  // The note that an agent's version is a new one asks nothing of the person: a card on the Desk, never a wait here.
  const calls = (w.calls || []).map((id) => deps.cards().find((x) => x.id === id) || { id }).filter((c) => !(c.call && c.call.type === 'untested'));
  if (calls.length) {
    const c = calls[0];
    const text = oneLine((c.words && (c.words.head || c.words.title)) || c.title || c.question || 'It has a question');
    return wait(CARD_KIND[c.kind] || 'question', cut(text, 300), c.id, (c.options || (c.variants || []).map((v) => v && v.label)).map(oneLine));
  }
  if (w.gate) return wait('question', w.gate.fileOnly ? `Confirm step ${w.gate.n}` : cut(w.gate.question || w.gate.short, 300), null, (w.gate.choices || []).map((x) => oneLine(x && x.text ? x.text : x)));
  if (w.state === 'ready') return wait('check', 'Look at the result');
  if (w.state === 'you' && ((w.asks && w.asks.length) || (w.back && w.back.calls && w.back.calls.length))) return wait('check', w.asks && w.asks.length ? cut(w.asks[0].ask || w.asks[0].text, 300) : 'Look at what did not pass');
  if (w.state === 'checking') return { state: 'working', says: 'Checking the result', step: null, waiting: null };
  if (w.plan.state === 'paused') return { state: 'idle', says: at('Paused at'), step, waiting: null };
  if (w.plan.state === 'stopped') return { state: 'idle', says: at('Stopped at'), step, waiting: null };
  const rec = workers.byWork(t.work.id);
  const st = rec && workers.statusOf(rec);
  const alive = rec && workers.alive(rec, st);
  if (w.working || (alive && (st.working || st.state === 'starting'))) return { state: 'working', says: step ? `Step ${step.n} of ${step.of}: ${step.text}` : 'Working', step, waiting: null };
  // No session of it on the board, and none just started: it runs nowhere.
  if (!alive && !(w.sessions || []).some((x) => x.live)) {
    if (Date.now() - Date.parse(t.work.movedAt || t.work.at) < 30000) return { state: 'working', says: 'Starting', step, waiting: null };
    return { state: 'idle', says: at('Stopped at'), step, waiting: null };
  }
  return wait('reply', st && st.error ? cut(st.error, 300) : 'Answered');
}
const stepsLive = (w) => w.planSteps || [];

/** A conversation as its row (hub/docs/TALKS.md): what a client draws, computed here and nowhere else. */
export function rowOf(t) {
  const turn = talk.replying(t.id);
  const last = [...t.messages].reverse().find((m) => m.kind !== 'switch' && m.kind !== 'moved') || null;
  const live = last && last.partial ? last : null;
  let v;
  let doing = null;
  if (turn) {
    doing = (live && live.did && live.did[live.did.length - 1]) || null;
    v = { state: 'answering', says: doing ? oneLine(`${doing.text} ${doing.code}`) : t.project ? 'Reading your project' : 'Thinking', step: null, waiting: null };
  } else if (t.work) { v = workState(t); if (v.state !== 'done' && v.state !== 'idle') doing = t.work.did || null; }
  else if (t.plan && !t.plan.startedAt) v = { state: 'plan', says: `Plan ready: ${t.plan.steps.length} step${t.plan.steps.length === 1 ? '' : 's'}`, step: null, waiting: null };
  else v = { state: 'idle', says: !last ? 'Not sent yet' : last.error ? last.error : last.kind === 'reply' ? 'Answered' : 'Stopped', step: null, waiting: null };
  // Since when: kept as it changes, so a restart says the same.
  const key = `${v.state}${v.waiting ? `:${v.waiting.kind}:${v.waiting.card || v.waiting.text}` : ''}`;
  if (!t.was || t.was.key !== key) {
    t.was = { key, since: turn ? turn.startedAt : t.was ? iso() : (last && last.at) || t.at };
    if (!turn) talk.saveThread(t);
  }
  const p = t.project && deps.project(t.project.id);
  const from = t.from && talk.thread(t.from.id);
  const rec = t.work && workers.byWork(t.work.id);
  return {
    id: t.id, rev: t.rev || 0, title: titleOf(t),
    project: t.project ? { id: t.project.id, name: (p && p.name) || t.project.name } : null,
    newProject: t.newProject ? pathsOf(t) : null,
    agent: agentOf(t), branch: (t.work && t.work.branch) || null,
    state: v.state, since: t.was.since, says: v.says, step: v.step,
    did: doing ? { text: oneLine(`${doing.text} ${doing.code}`), at: doing.at } : null,
    waiting: v.waiting, work: t.work ? t.work.id : null, surfaceId: (rec && rec.surfaceId) || (t.work && t.work.surfaceId) || null,
    from: from ? { id: from.id, title: titleOf(from) } : null,
    // An answer come since the person last had it open (POST /api/desk/seen with its key, talk:<id>).
    unread: !!t.unread && v.state === 'idle',
    at: t.work && t.work.at > t.at ? t.work.at : t.at, createdAt: t.startedAt,
  };
}

/** Every conversation's row, the one that moved last first. An empty Talk nobody wrote in is none. */
export function rows() {
  const out = [];
  for (const t of talk.list()) {
    try {
      if (follow(t)) talk.kept(t);
      if (t.messages.length || t.opening) out.push(rowOf(t));
    } catch (e) { console.error(`talks: ${t.id}:`, e.message); }
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
/** The conversation each piece of work belongs to: work id -> conversation id. */
export const byWork = () => new Map(talk.list().flatMap((t) => [...(t.past || []), t.work].filter(Boolean).map((w) => [w.id, t.id])));

const itemOf = (i) => ({ id: i.id, text: i.text, edited: !!i.edited, saved: i.saved ? { decision: i.saved.decision, at: i.saved.at } : null, at: i.at });

function msgOf(t, m) {
  const agent = () => ({ id: m.assistant, name: talk.nameOfAgent(m.assistant), modelName: (m.model && m.model.name) || null });
  if (m.kind === 'you') return { id: m.id, kind: 'you', text: m.text, at: m.at, pictures: (m.pictures || []).map((p) => p.name) };
  if (m.kind === 'switch') return { id: m.id, kind: 'switch', at: m.at, agent: { id: m.assistant, name: talk.nameOfAgent(m.assistant), modelName: m.to.name } };
  if (m.kind === 'reply') return { id: m.id, kind: 'reply', text: m.text, at: m.at, partial: !!m.partial, error: m.error || null, agent: agent(), read: m.read || 0, plan: m.plan || null, ...(m.work ? { work: true } : {}) };
  return { ...m };
}

/** One conversation whole. */
export function view(id) {
  const t = get(id);
  if (follow(t)) talk.kept(t);
  const row = rowOf(t);
  const live = t.messages.find((m) => m.partial);
  const items = talk.itemsOf(t.id).filter((i) => !i.struck);
  const w = t.work && deps.works().find((x) => x.id === t.work.id);
  const now = new Map((w ? stepsLive(w) : []).map((s) => [s.n, s]));
  const started = !!(t.plan && t.plan.startedAt);
  const working = row.state === 'working' || (row.state === 'waiting' && row.waiting.kind !== 'reply' && row.waiting.kind !== 'check');
  let doing = null;
  if (live) doing = { since: row.since, lines: live.did || [] };
  else if (t.work && row.state === 'working') { const rec = workers.byWork(t.work.id); doing = { since: row.since, lines: (rec && cursors.get(rec.id) && cursors.get(rec.id).lines) || [] }; }
  // A plan the work changed on its way (the person asked for it) shows as it runs.
  const steps = !t.plan ? [] : started && now.size ? [...now.values()].map((s) => ({ id: `s${s.n}`, n: s.n, kind: s.kind, text: s.text, detail: s.detail || '', arms: s.arms || [], choices: s.choices || [], rule: s.rule || null, mark: null, state: s.state }))
    : t.plan.steps.map((s, k) => ({ id: s.id, n: k + 1, kind: s.kind, text: s.text, detail: s.detail || '', arms: s.arms || [], choices: s.choices || [], rule: s.rule || null, mark: { add: 'new', upd: 'changed' }[(t.plan.marks || {})[s.id]] || null, state: 'open' }));
  const done = row.state === 'done';
  return {
    ...row,
    messages: saidOnce(t, row),
    doing,
    plan: t.plan ? { rev: t.plan.rev, title: t.plan.title, steps, startedAt: t.plan.startedAt || null, removed: t.plan.removed || 0 } : null,
    decided: items.filter((i) => i.kind === 'decided').map(itemOf),
    open: items.filter((i) => i.kind === 'open').map(itemOf),
    // What an older Talk noted as work for a project (docs/TALK.md): still started from Ideas.
    noted: items.filter((i) => i.kind === 'work').map((i) => ({ ...itemOf(i), project: i.project || null, work: i.work ? i.work.id : null })),
    others: talk.list().filter((o) => o.from && o.from.id === t.id).map((o) => ({ id: o.id, title: titleOf(o) })),
    opening: !t.messages.length ? t.opening || null : null,
    can: {
      say: !talk.replying(t.id), stop: !!talk.replying(t.id) || row.state === 'working',
      start: row.state === 'plan', needsProject: !t.project && !t.newProject,
      agent: !talk.replying(t.id) && !working, move: !t.work && !talk.replying(t.id), delete: !t.work || done || row.state === 'idle',
    },
  };
}

/** What the box needs beside the rows. */
export function home() {
  const l = talk.leadNow();
  return { agents: talk.agents(), agent: { id: l.assistant, name: talk.nameOfAgent(l.assistant), model: l.model || null, modelName: talk.nameSaid(null, l.assistant, l.model) }, projectsRoot: deps.projectsRoot() };
}

/** A picture sent in a conversation: its file. */
export function picture(id, mid, n) {
  const m = get(id).messages.find((x) => x.id === mid);
  const p = m && (m.pictures || [])[Number(n) || 0];
  if (!p) throw fail(404, 'That picture is no longer there.');
  return p.path;
}

// ------------------------------------------------------------ the person's

export function create({ text, project = null, newProject = null, agent = null, model, pictures = [] } = {}) {
  const words = talk.checkWords(text, pictures || []);
  const lead = talk.checkLead(agent, model, talk.leadNow());
  const place = placeOf({ project, newProject, text: words });
  const t = make({ ...place, lead });
  try { talk.sayIn(t, words, pictures || []); } catch (e) { talk.dropThread(t.id); throw e; }
  if (agent || model !== undefined) talk.setDefault(lead);
  talk.kept(t);
  deps.log(`${t.id}: a conversation${t.project ? ` in ${t.project.name}` : t.newProject ? `, a new project ${t.newProject.name}` : ', no project'}`);
  return view(t.id);
}

export async function say({ id, text, pictures = [] } = {}) {
  const t = boxed(get(id));
  const words = talk.checkWords(text == null && t.opening && !t.messages.length ? t.opening : text, pictures || []);
  if (talk.replying(t.id)) throw fail(409, 'Wait for its answer, or stop it.');
  if (t.work && rowOf(t).state === 'done') {
    // Done: what is asked now is read and answered again first, in the same conversation.
    t.past = [...(t.past || []), t.work];
    t.work = null;
    t.session = null;
  }
  if (!t.work) {
    talk.sayIn(t, words, pictures || []);
    talk.kept(t);
    return view(t.id);
  }
  if (starting.has(t.id)) throw fail(409, 'It is starting. One moment.');
  const msg = talk.addSaid(t, words, pictures || []);
  const sent = [words, ...(msg.pictures || []).map((p) => `They attached a picture: ${p.path} (look at it).`)].join('\n').trim();
  starting.add(t.id);
  let r;
  try {
    r = t.work.swap ? await deps.swapWork(t, { text: sent, carry: carryOf(t, msg) }) : await deps.tellWork(t, sent);
  } catch (e) { r = { ok: false, error: e.message }; } finally { starting.delete(t.id); }
  if (!r.ok) {
    t.messages = t.messages.filter((m) => m !== msg);
    talk.kept(t);
    throw fail(r.status || 409, r.error);
  }
  if (t.work.swap) { t.work.swap = false; t.work.surfaceId = r.surfaceId || t.work.surfaceId; }
  t.work.movedAt = iso();
  talk.kept(t);
  return view(t.id);
}

export async function stop({ id } = {}) {
  const t = get(id);
  if (!talk.stopIn(t.id) && t.work) {
    const r = await deps.stopWork(t);
    if (!r.ok) throw fail(r.status || 409, r.error);
  }
  return view(t.id);
}

export function setAgent({ id, agent = null, model } = {}) {
  const t = boxed(get(id));
  if (talk.replying(t.id)) throw fail(409, 'Wait for its answer, or stop it.');
  const lead = talk.checkLead(agent, model, t.lead);
  if (lead.assistant === t.lead.assistant && lead.model === t.lead.model) return view(t.id);
  if (t.work) {
    const r = rowOf(t);
    if (r.state === 'working' || (r.state === 'waiting' && !['reply', 'check'].includes(r.waiting.kind))) throw fail(409, 'It is at work. Stop it first, then choose who goes on.');
    if (r.state !== 'done') t.work.swap = true;
  }
  t.lead = lead;
  if (t.messages.length) talk.addSwitch(t, lead);
  talk.setDefault(lead);
  talk.kept(t);
  return view(t.id);
}

export function rename({ id, title } = {}) {
  const t = boxed(get(id));
  t.title = cut(title, MAX_TITLE) || null;
  talk.saveThread(t);
  talk.kept(t);
  return view(t.id);
}

export function move({ id, project = null, newProject = null } = {}) {
  const t = boxed(get(id));
  if (talk.replying(t.id)) throw fail(409, 'Wait for its answer, or stop it.');
  if (t.work) throw fail(409, 'Its work has started, so it stays in its project.');
  const was = t.project && t.project.id;
  Object.assign(t, placeOf({ project, newProject, text: firstWords(t) }));
  if (t.messages.length && (was !== (t.project && t.project.id) || t.newProject)) {
    t.movedAt = iso();
    t.messages.push({ id: `mv${Date.now().toString(36)}`, kind: 'moved', at: t.movedAt, project: t.project ? { ...t.project } : t.newProject ? { id: null, name: t.newProject.name } : null });
  }
  for (const i of talk.itemsOf(t.id)) if (i.kind !== 'work' && !i.saved) i.project = t.project ? t.project.id : null;
  talk.kept(t);
  return view(t.id);
}

export function editPlan({ id, remove = null, order = null } = {}) {
  const t = get(id);
  if (talk.replying(t.id)) throw fail(409, 'Wait for its answer, or stop it.');
  if (!t.plan || t.plan.startedAt) throw fail(409, 'There is no plan to change.');
  let steps = t.plan.steps;
  if (remove != null) {
    if (!steps.some((s) => s.id === remove)) throw fail(409, 'That step is already gone.');
    if (steps.length === 1) throw fail(409, 'It is the only step. Say what should change instead.');
    steps = steps.filter((s) => s.id !== remove);
  }
  if (Array.isArray(order)) {
    const by = new Map(steps.map((s) => [s.id, s]));
    if (order.length !== steps.length || new Set(order).size !== order.length || order.some((x) => !by.has(x))) throw fail(409, 'The steps changed meanwhile. Try the move again.');
    steps = order.map((x) => by.get(x));
  }
  t.plan = { ...t.plan, steps, rev: t.plan.rev + 1, edited: true };
  talk.kept(t);
  return view(t.id);
}

export async function item({ id, item: iid, action, text } = {}) {
  const t = get(id);
  if (!talk.itemsOf(t.id).some((i) => i.id === iid)) throw fail(404, 'That line is no longer there.');
  if (!['edit', 'strike', 'save'].includes(action)) throw fail(400, 'Edit it, take it out, or keep it as a decision.');
  await talk.item({ id: iid, action, text });
  talk.kept(t);
  return view(t.id);
}

/** The conversation in words, for a session that does not hold it. */
function carryOf(t, except = null) {
  let lines = t.messages.filter((m) => m !== except).map((m) => (m.kind === 'asked' ? `You asked: ${m.text} They answered: ${m.answer == null ? '(a secret)' : m.answer}` : null) || talk.soFar({ messages: [m] })[0]).filter(Boolean).join('\n');
  if (Buffer.byteLength(lines) > MAX_CARRY) lines = `(its beginning is left out)\n${lines.slice(-MAX_CARRY)}`;
  return lines ? `You are going on with a conversation in Ravenry. It so far, so you know what was said and why:\n\n${lines}` : null;
}

const starting = new Set();
export async function start({ id, rev, project = null, newProject = null } = {}) {
  const t = boxed(get(id));
  if (starting.has(t.id)) throw fail(409, 'It is starting already.');
  if (t.work) throw fail(409, 'It has started already.');
  if (talk.replying(t.id)) throw fail(409, 'Wait for its answer, or stop it.');
  if (!t.plan || t.plan.startedAt) throw fail(409, 'There is no plan to start yet.');
  if (Number(rev) !== t.plan.rev) throw fail(409, 'The plan changed since. Read it again, then press Start.', { code: 'changed' });
  const place = project != null || newProject ? placeOf({ project, newProject, text: t.plan.title }) : { project: t.project, newProject: t.newProject };
  if (!place.project && !place.newProject) throw fail(409, 'Choose a project for it first.', { code: 'project' });
  starting.add(t.id);
  try {
    if (place.newProject) {
      const made = await deps.makeProject({ name: place.newProject.name, parentFolder: place.newProject.parentFolder, goal: t.plan.goal, label: place.newProject.label || null, rules: place.newProject.rules || [] });
      place.project = { id: made.id, name: made.name };
      place.newProject = null;
    }
    // Made stays made, and the conversation is in it: Start again goes on from here.
    t.project = place.project;
    t.newProject = null;
    for (const i of talk.itemsOf(t.id)) if (i.kind !== 'work' && !i.saved) i.project = t.project.id;
    talk.kept(t);
    const own = t.session && t.session.assistant === t.lead.assistant && t.session.style === 'box' && SAME_SESSION.includes(t.lead.assistant) ? t.session.id : null;
    const r = await deps.startWork(t, { title: t.plan.title, goal: t.plan.goal, steps: t.plan.steps, refs: [], mode: 'box' }, { session: own, carry: carryOf(t) });
    if (!r.ok) throw fail(r.status || 500, r.error, r.code ? { code: r.code } : {});
    const at = iso();
    t.plan.startedAt = at;
    t.work = { id: r.work, at, movedAt: at, branch: r.branch || null, folder: r.folder || null, surfaceId: r.surfaceId || null, session: own ? 'same' : 'carried', read: {} };
    t.messages.push({ id: `st${Date.now().toString(36)}`, kind: 'started', at, plan: t.plan.rev, branch: r.branch || null, project: { ...t.project } });
    talk.kept(t);
    deps.log(`${t.id}: started "${r.title}" in ${t.project.name}, ${own ? 'in its own session' : 'a new session that read the conversation'}`);
  } finally { starting.delete(t.id); }
  return view(t.id);
}

export function remove({ id } = {}) {
  const t = get(id);
  if (t.work && !['done', 'idle'].includes(rowOf(t).state)) throw fail(409, 'Its work is not finished. Finish or stop it first.');
  for (const o of talk.list()) if (o.from && o.from.id === t.id) { o.from = null; talk.saveThread(o); }
  talk.dropThread(t.id, { keepSession: !!t.work });
  deps.log(`${t.id}: deleted`);
  return { ok: true };
}

/** For the tests: what is followed, forgotten. */
export function _reset() { cursors.clear(); starting.clear(); }
