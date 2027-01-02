// Running a plan: what the board writes into the brief when the user starts,
// answers, pauses, stops or changes a plan, and the words it sends the
// project's session. Every write goes through writeBriefSafe (a backup, then
// a rename) and touches only the plan's own objective. Who receives the
// words (the live session, or a new one through Revive) is decided in
// server/index.mjs.

import path from 'node:path';

import { writeBriefSafe, readBrief } from './brief.mjs';
import { parsePlanBlock, planMarkdown, insertPlan, editPlan, findPlanBlock, stepFromDraft, RULES_LINE, TALK_LINE, fromTalk, derive, gatesOf, oneLine, hm, stamp } from './planfmt.mjs';
import * as gates from './gates.mjs';

// The rules for running a plan, as the session reads them. No single quote,
// so the text also travels as one quoted shell word (Revive's command line).
// A session gets them once: in the plan's start words (startPrompt), and in
// the first words of a new session that takes the plan up (withRules: a
// Revive, a worker started for it); the plan's own Rules line in the brief
// says them again to a session after a hand-off. An answer, a pause, a resume
// or a change to a session that runs the plan never repeats them (2026-12-13:
// an answer showed in the chat as the whole rules, "that looks like a init
// message").
export function runRules() {
  return [
    'Rules for running a plan:',
    '(1) Work the steps in order, starting at the first step not marked [x] or [-].',
    '(2) Tick a step [x] only after adding under it a line "- Proof: <evidence> (HH:MM)" that holds real evidence: a command and its result, a number, or the path of a screenshot you looked at.',
    '(3) At a Branch, when the work answers its question, mark the arm taken [x] with its evidence and every other arm [-].',
    '(4) At a Gate, or at any outcome the plan did not foresee, mark that step [?], add under it "- Question: <your question>" and "- Choices: <a> | <b>", add a Log line, then stop and end your turn with that question. Ask it short, in plain words someone who has not followed the work can answer, each choice a few plain words; technical details (a branch, a command, a file) go in the Log line, never in the question.',
    '(5) Never skip a gate, and never answer one yourself.',
    '(6) When a step is done, add a Log line "- HH:MM <what happened>" under Log: at the end of the plan.',
    '(7) After a hand-off, read the plan first and carry on from the first step not ticked.',
    'When every step is done, add a last Log line and tell me in one line.',
  ].join(' ');
}

export function relBrief(project, file) {
  if (!file) return 'BRIEF.md';
  const rel = project.folder ? path.relative(project.folder, file) : file;
  return rel && !rel.startsWith('..') ? rel : file;
}

// The files the user attached while planning, as the session is told to read
// them: the plan's References, with what each one is for in their words.
// Double quotes only, so the text still travels as one quoted shell word.
export function refsSentence(refs) {
  const list = (refs || []).filter((r) => r && r.path);
  if (!list.length) return '';
  const one = (r) => `${r.path}${r.note ? ` ("${oneLine(r.note).replace(/'/g, '\u2019')}")` : ''}`;
  return `Before the first step, read the References listed under the Goal of the plan, the files I attached while we planned it, with what each is for: ${list.map(one).join('; ')}. `;
}

export function startPrompt(project, file, title, refs = []) {
  return `Run the plan "${title}" in ${relBrief(project, file)}, under ## Plan. ${refsSentence(refs)}${runRules()}`;
}

// The words for a plan that reach a new session (a Revive, a worker started
// for it, server/index.mjs deliverPlan): it has never read the plan, so they
// say where the plan is and the rules after them. Words that carry the rules
// already (a start) stay as they are.
export function withRules(project, file, title, text) {
  if (String(text).includes('Rules for running a plan:')) return text;
  return `${text} The plan "${title}" is in ${relBrief(project, file)}, under ## Plan. ${runRules()}`;
}

// The plan a draft becomes. A change keeps the running plan's header, its
// log and its finished steps exactly as they were.
export function planFromDraft(d, { started = stamp(), old = null } = {}) {
  const steps = d.steps.map((s) => (s.locked && s.orig ? s.orig : stepFromDraft(s)));
  return {
    title: old ? old.title : oneLine(d.title || 'Plan'),
    plan: true,
    started: old ? old.started : started,
    head: old ? old.head : null,
    goal: old ? old.goal : oneLine(d.goal),
    refs: draftRefs(d, old),
    state: null,
    stateAt: null,
    rules: RULES_LINE,
    meta: old ? old.meta : d.mode === 'talk' ? [TALK_LINE] : [],
    steps,
    log: old ? [...old.log, { at: hm(), text: 'Changed the plan, after you checked the steps' }] : [{ at: hm(), text: d.mode === 'talk' ? `Made in a talk${d.talkModel ? ` with ${oneLine(d.talkModel)}` : ''}, with no done-when yet` : d.mode === 'box' ? 'Started from a conversation, after you checked the steps' : d.mode === 'session' ? 'Made a piece of work from a running session, with the done-when checks you wrote on the Desk' : d.mode === 'own' ? 'Started from the plan you wrote, after you checked the steps' : 'Started from your words, after you checked the steps' }],
  };
}

// The draft's references as the plan keeps them: the path relative to the
// project folder and the user's words. A change keeps the running plan's ones.
export function draftRefs(d, old = null) {
  const out = [];
  const seen = new Set();
  for (const r of [...((old && old.refs) || []), ...(d.refs || [])]) {
    const p = oneLine(r.rel || r.path);
    if (!p || seen.has(p)) continue;
    seen.add(p);
    out.push({ path: p, note: oneLine(r.note).slice(0, 160) });
  }
  return out;
}

function activeIn(file) {
  const b = readBrief(file);
  if (!b) return null;
  for (const o of b.plan) {
    if (!o.plan) continue;
    const st = derive(o, { gates: gates.forPlan(file, o) }).state;
    if (st !== 'done' && st !== 'stopped') return o;
  }
  return null;
}

function fail(status, message) { const e = new Error(message); e.status = status; return e; }

// Start: write the drafted plan first under ## Plan (or, for a change,
// in place of the plan it changes). `alongside`: a new piece of work beside
// a plan that still runs (New work, server/works.mjs), each in its own
// session; else a running plan refuses a second one.
export function writeStart(file, d, { alongside = false } = {}) {
  // The routes start a missing brief first (create.ensureBrief); this guards a caller that did not.
  if (!file) throw fail(409, 'There is no brief file to keep the plan in.');
  const running = activeIn(file);
  if (d.mode === 'change') {
    if (!running || running.title !== d.planTitle) throw fail(409, 'The plan it changes is no longer running.');
    const plan = planFromDraft(d, { old: running });
    const r = writeBriefSafe(file, (md) => editPlan(md, running.title, (p) => Object.assign(p, plan)));
    // The changed plan's gates are the ones it must pass now.
    gates.recordStart(file, plan);
    return { title: plan.title, backup: r.backup, changed: true };
  }
  if (running && !alongside) throw fail(409, `"${running.title}" is still running. Stop it or change it first.`);
  let plan = planFromDraft(d);
  // Two plans never share a title, so the board can always find each one.
  const b = readBrief(file);
  const titles = new Set((b ? b.plan : []).map((o) => o.title));
  for (let k = 2; titles.has(plan.title); k++) plan = { ...plan, title: `${oneLine(d.title)} (${k})` };
  const r = writeBriefSafe(file, (md) => insertPlan(md, planMarkdown(plan)));
  gates.recordStart(file, plan);
  return { title: plan.title, backup: r.backup, changed: false };
}

const log = (p, text) => { p.log = [...(p.log || []), { at: hm(), text }]; };

// A piece of work made in a talk starts (Start it, docs/TALK.md): its "not
// started yet" line goes and its Log says so; nothing else of it changes, so
// it stays the same piece of work.
export function writeTalkStart(file, title) {
  const r = writeBriefSafe(file, (md) => editPlan(md, title, (p) => {
    p.meta = (p.meta || []).filter((m) => String(m).trim() !== TALK_LINE);
    log(p, 'Started from Talk');
  }));
  return { backup: r.backup };
}

// A piece of work a talk made and nobody started leaves its brief (Strike in
// Talk, or `ravenry talk note move`): its plan's lines are taken out whole and
// given back ({ block }, null when the brief no longer has it), so Bring it
// back, or the project it moves to, puts them in again. A plan started (its
// "not started yet" line gone) is never taken out: refused (409, `started`).
export function writeTakeTalk(file, title) {
  let block = null;
  const r = writeBriefSafe(file, (md) => {
    const f = findPlanBlock(md, title);
    if (!f) return null;
    if (!fromTalk(parsePlanBlock(title, f.lines.slice(f.start + 1, f.end)))) { const e = fail(409, `"${title}" is started, so it stays where it is.`); e.started = true; throw e; }
    block = f.lines.slice(f.start, f.end).join('\n');
    let end = f.end;
    while (end < f.lines.length && !f.lines[end].trim()) end++;
    return [...f.lines.slice(0, f.start), ...f.lines.slice(end)].join('\n');
  });
  return { block, backup: r.backup };
}

// A plan just written whose session never started leaves the brief again (a conversation's Start that failed): the
// person presses Start again on the same plan, and the brief holds it once.
export function writeTakeBack(file, title) {
  return writeBriefSafe(file, (md) => {
    const f = findPlanBlock(md, title);
    if (!f) return null;
    let end = f.end;
    while (end < f.lines.length && !f.lines[end].trim()) end++;
    return [...f.lines.slice(0, f.start), ...f.lines.slice(end)].join('\n');
  });
}

// A plan taken out by writeTakeTalk goes into a brief again, first under
// ## Plan, with a Log line (`log`): another project's (a move) or its own
// (Bring it back). A title that brief has already gets " (2)", as writeStart
// does. Its gates are recorded as a start records them.
export function writePutTalk(file, block, { log: line = null } = {}) {
  if (!file) throw fail(409, 'There is no brief file to keep the plan in.');
  const lines = String(block || '').split('\n');
  const title0 = String(lines[0] || '').replace(/^###\s+/, '').trim();
  if (!title0 || !/^###\s+/.test(lines[0])) throw fail(500, 'The plan taken out is not one Ravenry can put back.');
  const plan = parsePlanBlock(title0, lines.slice(1));
  const b = readBrief(file);
  const titles = new Set((b ? b.plan : []).map((o) => o.title));
  for (let k = 2; titles.has(plan.title); k++) plan.title = `${title0} (${k})`;
  if (line) log(plan, line);
  const r = writeBriefSafe(file, (md) => insertPlan(md, planMarkdown(plan)));
  gates.recordStart(file, plan);
  return { title: plan.title, backup: r.backup };
}

// An answer at a gate (or to a stop-and-ask): written under the step, the
// gate passed (in the file, and in the hub's ledger: server/gates.mjs), one
// Log line. Returns what to tell the session. `by`: where the person
// answered (board, phone).
export function writeAnswer(project, file, title, { choice, text, by = 'board' }) {
  const answer = oneLine(choice || text);
  if (!answer) throw fail(400, 'Pick a choice or write an answer first.');
  let msg = null;
  let passed = null;
  writeBriefSafe(file, (md) => editPlan(md, title, (p) => {
    const k = p.steps.findIndex((s) => s.mark === '?');
    if (k < 0) throw fail(409, 'The plan is not waiting on you any more.');
    const s = p.steps[k];
    s.subs.push({ k: 'answer', text: choice ? answer : `"${answer}"`, at: hm() });
    // A gate is passed by the answer; a step it stopped at runs again with it.
    s.mark = s.kind === 'gate' ? 'x' : ' ';
    if (s.kind === 'gate') passed = { plan: p, key: gatesOf(p).find((g) => g.i === k).key };
    log(p, s.kind === 'gate' ? `Step ${k + 1}: you chose "${answer}"` : `Step ${k + 1}: you answered "${answer}"`);
    // Short, as the person would say it: the session runs the plan and has its rules (runRules).
    msg = s.kind === 'gate'
      ? `At the gate at step ${k + 1} of "${title}", my answer: "${answer}". Carry on with the plan.`
      : `At step ${k + 1} of "${title}" you asked; my answer: "${answer}". Carry on from that step.`;
  }));
  if (passed) gates.recordPass(file, passed.plan, passed.key, { answer, by });
  return msg;
}

// The gate the plan waits at because the file alone passed it (ticked) or
// took it out (removed), from the ledger.
function tamperedIn(p, file) {
  const d = derive(p, { gates: gates.forPlan(file, p) });
  if (!d.gate || !d.gate.fileOnly) throw fail(409, 'No gate of this plan is passed in the file without you.');
  return d.gate;
}

// The person confirms a gate the file passed without them: ticked, it now
// counts as passed; taken out, it is no longer one the plan must pass. The
// brief gets one Log line; the session is not interrupted.
export function writeConfirm(project, file, title, { by = 'board' } = {}) {
  let g = null;
  let plan = null;
  writeBriefSafe(file, (md) => editPlan(md, title, (p) => {
    g = tamperedIn(p, file);
    plan = p;
    log(p, g.fileOnly === 'ticked' ? `Step ${g.n}: you confirmed the gate "${g.text}", marked passed in the file` : `You confirmed taking the gate "${g.text}" out of the plan`);
  }));
  if (g.fileOnly === 'ticked') gates.recordPass(file, plan, g.key, { answer: g.fileAnswer, by, how: 'confirmed' });
  else gates.dropExpected(file, plan, g.key);
  return g;
}

// The person reopens a gate the file passed without them: ticked, it is
// marked [?] again and the Answer the file gave it goes; taken out, it is
// put back before the first step not done. Returns what to tell the
// session: stop, and wait at the gate. `text`: what the person says is
// missing (the Desk's card), written in the Log and passed on with it.
export function writeReopen(project, file, title, { text = null } = {}) {
  const words = text ? String(text).replace(/\s+/g, ' ').trim().slice(0, 2000) : '';
  let g = null;
  writeBriefSafe(file, (md) => editPlan(md, title, (p) => {
    g = tamperedIn(p, file);
    if (g.fileOnly === 'ticked') {
      const s = p.steps[g.n - 1];
      s.mark = '?';
      s.subs = s.subs.filter((x) => x.k !== 'answer');
      if (!s.subs.some((x) => x.k === 'choices')) s.subs.push({ k: 'choices', list: ['Go ahead', 'Not yet'] });
      log(p, `Step ${g.n}: you reopened the gate; it was marked passed in the file, not by you${words ? `. What is missing: ${words}` : ''}`);
    } else {
      const at = p.steps.findIndex((s) => s.mark !== 'x' && s.mark !== '-');
      const step = { kind: 'gate', mark: '?', text: g.text, subs: [{ k: 'choices', list: ['Go ahead', 'Not yet'] }] };
      const i = at < 0 ? p.steps.length : at;
      p.steps.splice(i, 0, step);
      g = { ...g, n: i + 1 };
      log(p, `Step ${g.n}: you put back the gate "${g.text}"; it was taken out of the file, not by you${words ? `. Why: ${words}` : ''}`);
    }
  }));
  return `The gate "${g.text}" at step ${g.n} of the plan "${title}" in ${relBrief(project, file)} was ${g.fileOnly === 'ticked' ? 'marked passed in the brief' : 'taken out of the brief'}, but not by me. It is open again, marked [?]: stop any work past it now, and wait for my answer at the gate. Never tick a gate yourself.${words ? ` ${g.fileOnly === 'ticked' ? 'What is missing' : 'Why it goes back'}, in my words: ${words}` : ''}`;
}

export function writeState(project, file, title, state) {
  let msg = null;
  writeBriefSafe(file, (md) => editPlan(md, title, (p) => {
    const d = derive(p);
    const n = d.current;
    if (state === 'running') {
      if (p.state !== 'paused') throw fail(409, 'The plan is not paused.');
      p.state = null; p.stateAt = null;
      log(p, `Resumed at step ${n}`);
      msg = `Resume the plan "${title}" in ${relBrief(project, file)}.`;
      return;
    }
    if (d.state === 'done' || d.state === 'stopped') throw fail(409, 'The plan is not running.');
    p.state = state;
    p.stateAt = stamp();
    if (state === 'paused') {
      log(p, `Paused at step ${n}`);
      msg = `Pause the plan "${title}" after the step in hand: finish it or stop it safely, commit, add a Log line, and start nothing else of the plan until I resume it. It reads State: paused in ${relBrief(project, file)}.`;
    } else {
      log(p, `Stopped at step ${n}`);
      msg = `Stop the plan "${title}": start no other step of it. Finish or safely stop the step in hand, commit, and add a last Log line. It reads State: stopped in ${relBrief(project, file)}.`;
    }
  }));
  return msg;
}

// A fresh session after a hand-off: the pick-up goes in the plan's log, at
// the step it starts from.
export function writePickup(file, title) {
  let n = null;
  writeBriefSafe(file, (md) => {
    if (!findPlanBlock(md, title)) return null;
    return editPlan(md, title, (p) => { n = derive(p).current; log(p, `Picked up after a hand-off at step ${n}`); });
  });
  return n;
}

export function changedPrompt(project, file, title, refs = []) {
  return `The plan "${title}" in ${relBrief(project, file)} changed. Read it again${refs.length ? ', its References included,' : ''} and carry on from the first step not ticked.`;
}

export { parsePlanBlock };
