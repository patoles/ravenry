// Talk (docs/TALK.md): a lead the person converses with, which does no work
// itself and shows which model answers. What comes out of it (decided, new
// work, still open) is kept; the thread is not.
//
// - Each message is one print-mode turn of the lead's assistant, resumed on
//   the same assistant session (server/talkrunners.mjs), started by the hub
//   in the lead's own folder (<RAVENRY_HOME>/talk/lead), never a project's.
//   What the turn lets the lead do is kept with the session (`caps`); a
//   resumed turn after it changed starts with one line from Ravenry saying so.
//   Its process carries RAVENRY_PANE=talk-<turn>: `ravenryd peer` then
//   judges it, and everything it starts, as not the person (server/person.mjs).
// - Every reply carries the model that answered, read from the assistant's
//   own stream. A model switch is a divider in the thread; the next reply
//   says it read the whole talk first.
// - What comes out: `ravenry talk note decided|work|open` from the lead's
//   turn only (its token, and its mark when ravenryd can judge the caller),
//   each item tied to the reply that produced it. The person edits, strikes
//   or saves them (POST /api/talk/item); a struck piece of work nobody started
//   leaves its project, and Bring it back puts it back. The lead moves one
//   noted in the wrong project while nobody started it (`ravenry talk note move`).
//   Work for a project that does not exist yet (`--new-project`) is only written;
//   the person's Make the project (`makeProject`) makes the project and records it.
// - The store keeps every conversation (threads/<id>.json, one file each), the
//   ones of the one box too (server/talks.mjs, hub/docs/TALKS.md): this module
//   is the engine both run on, their turns (one at a time per conversation,
//   several conversations at once), their pictures and what was decided in
//   them. Talk's own routes act on one of them, the open one (`current`): End
//   talk closes it here and keeps it in the list, where deleting is its own
//   action. The items stay, listed as past talks' outcomes.
//
// - A model is named the same everywhere in a talk (each reply, the switch
//   line, the chip): its full name ("Fable 5.2") as soon as Ravenry knows it.
//   A reply starts with the best name known for the model asked (`fullName`);
//   once a stream names it, every reply and switch line still on that model's
//   first name takes the full one (`named`), a reply stopped before its first
//   word too, and `names` keeps it for the next talks.
//
// talk.json (mode 0600): { version: 2, lead: { assistant, model }, current: the
// open talk's id or null, items, talks: [{ id, startedAt, endedAt }], names: {
// "<assistant>:<model asked>": the name its stream gave } }. Before version 2 it
// held the open talk itself (`open`): moved to its own file at the first read,
// its file written before talk.json lets go of it (talk.v1.json keeps the old one).
// threads/<id>.json (0600): { id, startedAt, at, rev, messages, session: {
// assistant, id, transcript, caps }, switched, style: 'talk' | 'box', ... and
// what server/talks.mjs keeps of it }.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';
import * as runners from './talkrunners.mjs';
import { runPath } from './binpath.mjs';
import { modelName } from './models.mjs';
export { fromTalk } from './planfmt.mjs';

export const DIR = path.join(RAVENRY_HOME, 'talk');
export const FILE = path.join(DIR, 'talk.json');
export const LEAD = path.join(DIR, 'lead');
export const PICS = path.join(DIR, 'pics');
export const THREADS = path.join(DIR, 'threads');
// Each conversation's own folder, where its agent runs (server/talks.mjs): never a project's.
export const ROOMS = path.join(DIR, 'rooms');
export const TURN_MS = 5 * 60 * 1000;
// A conversation that reads a project before it answers, or plans from its code, takes longer than a talk's reply.
export const READ_MS = 15 * 60 * 1000;
// What one message to the lead may be: a long text pasted whole (2026-12-04, a hackathon brief of some 7,000
// characters was refused at 8000 bytes, and the Mac said nothing). 256 KB stays well inside what a command line
// takes (macOS: 1 MB, OpenCode and Antigravity are given the prompt as an argument).
export const MAX_SAY = 256 * 1024;
export const MAX_ITEM = 600;
export const KINDS = ['decided', 'work', 'open'];
const MAX_PICS = 6;
const PIC_BYTES = 15 * 1024 * 1024;
const PIC_EXT = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.heic'];
const MAX_TALKS = 40;
const SANDBOX = '/usr/bin/sandbox-exec';

let data = null;
// Every conversation, by id (threads/<id>.json), and the turn each one has running.
const threads = new Map();
const turns = new Map();
// What a conversation of the one box adds to a turn (server/talks.mjs).
let box = null;
export const useBox = (b) => { box = b; };
// The open talk's turn: the lead's, for its notes and Talk's routes.
const leadTurn = () => { const t = load().open; return t ? turns.get(t.id) || null : null; };
let deps = {
  binOf: (k) => runners.binOf(k),
  installed: () => runners.installed(),
  ravenryd: () => null,
  hubUrl: () => null,
  onChange: () => {},
  // A conversation moved: its id and its revision (the stream's `talks` event, hub/docs/TALKS.md).
  onThread: () => {},
  deskText: () => '',
  denyDirs: () => [],
  sandboxProfile: null,
  createWork: null,
  startWork: null,
  // A piece of work nobody started out of its project, back in, or to another (server/index.mjs talkTakeWork, talkRestoreWork, talkMoveWork).
  takeWork: null,
  restoreWork: null,
  moveWork: null,
  saveDecision: null,
  // Make the project (the person's tap, docs/TALK.md): the folder under the projects root, its brief, and the piece of
  // work recorded in it, not started (server/index.mjs talkMakeProject). The projects root as people say it ("~/Projects").
  makeProject: null,
  projectsRoot: () => null,
  // The models the board has seen named ("Opus 5.5", "claude-fable-5-2"): the versions an alias stands for.
  seenModels: () => [],
  log: (s) => console.log(`talk: ${s}`),
};
export function init(d) { deps = { ...deps, ...d }; }

const newId = (p) => p + crypto.randomBytes(5).toString('hex');
const iso = () => new Date().toISOString();
const oneLine = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };

function blank() { return { version: 2, lead: { ...runners.DEFAULT }, current: null, items: [], talks: [], names: {} }; }

function load() {
  if (data) return data;
  let old = null;
  let text = null;
  try {
    text = fs.readFileSync(FILE, 'utf8');
    const { open = null, ...j } = JSON.parse(text);
    old = open && typeof open === 'object' && open.id ? open : null;
    data = { ...blank(), ...j, lead: { ...runners.DEFAULT, ...(j.lead || {}) }, items: Array.isArray(j.items) ? j.items : [], talks: Array.isArray(j.talks) ? j.talks : [], names: j.names && typeof j.names === 'object' && !Array.isArray(j.names) ? j.names : {} };
  } catch { data = blank(); }
  data.version = 2;
  // The open talk, as Talk's routes read and set it: one of the conversations.
  Object.defineProperty(data, 'open', { enumerable: false, get() { return (data.current && threads.get(data.current)) || null; }, set(t) { if (t) threads.set(t.id, t); data.current = t ? t.id : null; } });
  threads.clear();
  let files = [];
  try { files = fs.readdirSync(THREADS).filter((f) => f.endsWith('.json')); } catch { /* none yet */ }
  for (const f of files) {
    try { const t = JSON.parse(fs.readFileSync(path.join(THREADS, f), 'utf8')); if (t && t.id && Array.isArray(t.messages)) threads.set(t.id, t); } catch (e) { console.error(`talk: ${f} could not be read:`, e.message); }
  }
  // The open talk of before (version 1): its own file first, then talk.json without it, the old one kept beside.
  if (old) {
    old.messages = Array.isArray(old.messages) ? old.messages : [];
    data.open = { ...old, style: 'talk', lead: { ...data.lead }, rev: 1, at: (old.messages[old.messages.length - 1] || {}).at || old.startedAt };
  }
  // A reply that was coming when the hub stopped never comes now.
  for (const t of threads.values()) for (const m of t.messages) if (m.partial) { m.partial = false; delete m.did; if (!m.text) m.error = 'Ravenry restarted before the reply came.'; }
  grouped(data);
  if (old && saveThread(data.open)) {
    try { fs.writeFileSync(path.join(DIR, 'talk.v1.json'), text, { mode: 0o600 }); } catch { /* the move stands without it */ }
    save(null);
    deps.log(`${old.id}: the open talk is one of the conversations now (${old.messages.length} messages)`);
  }
  return data;
}

// One new project, one group (2026-12-13: two pieces of work written for one new project drew two strips, two notes,
// and Make the project on one left the other waiting for a folder that was then taken). Every piece of work the lead
// wrote for a new project carries its group: the first one's id, shared by each later one in the same talk with the
// same name while that one waits. Make the project, Record it in <project>, Strike and Bring it back act on the group.
const npKey = (s) => oneLine(s).toLowerCase();
/** Items written before groups (talk.json of 0.1.147 and earlier): each joins the first earlier one of its talk with
 * the same name, made or waiting, else is its own. Idempotent, and only the talk record changes (saved with the next
 * change): a piece of work left waiting beside its made sibling then shows as part of the made group. */
function grouped(d) {
  for (const it of d.items) {
    if (!it.newProject || it.newProject.group) continue;
    const k = npKey(it.newProject.name);
    const prev = d.items.find((x) => x !== it && x.talk === it.talk && x.newProject && x.newProject.group && npKey(x.newProject.name) === k);
    it.newProject.group = prev ? prev.newProject.group : it.id;
  }
}
/** The pieces of work of an item's group, in the order the lead wrote them (struck ones too). */
const groupOf = (d, it) => (it && it.newProject ? d.items.filter((x) => x.talk === it.talk && x.kind === 'work' && x.newProject && x.newProject.group === it.newProject.group) : []);
/** The group's piece of work whose project is made (or recorded in the project there is), if one is. */
const madeOf = (d, it) => groupOf(d, it).find((x) => x.work && (x.newProject.made || x.newProject.into)) || null;

function write(file, what) {
  try {
    assertDataWrite(file);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(what, null, 2) + '\n', { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, file);
    return true;
  } catch (e) { console.error('talk:', e.message); return false; }
}
export function saveThread(t) { return !t || !threads.has(t.id) ? false : write(path.join(THREADS, `${t.id}.json`), t); }
/** Talk's record, and a conversation with it (the open talk when none is named). */
function save(t = load().open) {
  saveThread(t);
  write(FILE, load());
}

let changeAt = 0;
let changeTimer = null;
const moved = new Set();
// The state again, at most every 400 ms while a reply streams; each conversation that moved says so (its `rev`).
function changed(now = false, t = load().open) {
  if (t) moved.add(t.id);
  const go = () => {
    changeAt = Date.now();
    clearTimeout(changeTimer);
    changeTimer = null;
    for (const id of moved) { const x = threads.get(id); if (x) { x.rev = (x.rev || 0) + 1; deps.onThread(id, x.rev); } }
    moved.clear();
    deps.onChange();
  };
  if (now || Date.now() - changeAt > 400) { go(); return; }
  if (!changeTimer) changeTimer = setTimeout(go, 400);
}

// ------------------------------------------------------------ the lead

// A name's version, to pick the newest of a family ("Fable 5.2" over "Fable 4.9").
const versionOf = (n) => { const m = String(n || '').match(/(\d+)(?:[.-](\d+))?/); return m ? Number(m[1]) * 1000 + Number(m[2] || 0) : -1; };

// The key a model's learned name is kept under: the assistant and the model asked ('' for its own default).
const nameKey = (assistant, model) => `${assistant}:${model || ''}`;
// The model a reply was asked for (an older reply kept only its id, which its stream may have replaced).
const askedOf = (m) => (m.model && 'asked' in m.model ? m.model.asked : m.model && m.model.id) ?? null;
// Whether a reply or switch on `assistant` was asked for `model`: the same alias's family on Claude Code, else the same id.
const sameModel = (a1, m1, a2, m2) => a1 === a2 && (a1 === 'claude' ? runners.familyOf(m1) === runners.familyOf(m2) : (m1 || null) === (m2 || null));
// A reply still under its model's first name: not named by its stream (an older reply: none with a version).
const unnamed = (m) => !!m.model && !m.model.named && ('asked' in m.model || versionOf(m.model.name) < 0);

/** A model as people say it, version and all ("Fable 5.2"): the name a stream gave it in this talk or an earlier one, Claude Code's alias as the newest of its family named anywhere (a reply, an item, a session on the board), else its alias's name. */
export function fullName(assistant, model, d = load(), t = d.open) {
  const said = ((t && t.messages) || []).filter((m) => m.kind === 'reply' && m.model && m.model.named && sameModel(m.assistant, askedOf(m), assistant, model)).pop();
  const learned = (said && said.model.name) || (d.names || {})[nameKey(assistant, model)] || null;
  if (assistant !== 'claude') return learned || runners.modelSaid(assistant, model);
  const fam = runners.familyOf(model);
  const names = learned ? [learned] : [];
  for (const m of (t && t.messages) || []) if (m.kind === 'reply' && m.model && m.model.name) names.push(m.model.name);
  for (const i of d.items) if (i.from && i.from.model) names.push(i.from.model);
  for (const [k, n] of Object.entries(d.names || {})) if (k.startsWith('claude:')) names.push(n);
  for (const x of safe(() => deps.seenModels(), []) || []) names.push(modelName(x) || x);
  const best = names.filter((n) => n && runners.familyOf(n) === fam && versionOf(n) >= 0).sort((a, b) => versionOf(b) - versionOf(a))[0];
  return best || runners.modelSaid(assistant, model);
}

/**
 * A stream named the model a reply was asked for: every reply and switch line
 * of this talk on that model still under its first name ("Fable", "Codex's
 * default") takes the full one, with the items of those replies, and the
 * name is kept for the next talks.
 */
function named(d, t, reply) {
  const { assistant } = reply;
  const asked = askedOf(reply);
  const { id, name, family } = reply.model;
  d.names = { ...(d.names || {}), [nameKey(assistant, asked)]: name };
  const renamed = new Set();
  for (const m of t.messages) {
    if (m.kind === 'reply' && m !== reply && unnamed(m) && m.model.name !== name && sameModel(m.assistant, askedOf(m), assistant, asked)) {
      m.model = { ...m.model, id, name, family };
      renamed.add(m.id);
    } else if (m.kind === 'switch' && m.to && !m.to.named && sameModel(m.assistant, m.to.id, assistant, asked)) {
      m.to = { ...m.to, name, named: true };
    }
  }
  for (const it of d.items) if (it.from && renamed.has(it.from.reply)) { it.from.model = name; it.from.modelId = id; it.from.family = family; }
}

/** The model as the chip says it: the last reply's name when it is of the model asked for, else the newest of its family seen. */
function leadName(d = load()) {
  const { assistant, model } = d.lead;
  const replies = ((d.open && d.open.messages) || []).filter((m) => m.kind === 'reply' && m.model && m.model.name && sameModel(m.assistant, askedOf(m), assistant, model));
  const last = replies[replies.length - 1];
  if (last) return last.model.name;
  return fullName(assistant, model, d);
}

/** Its short words for the lead (docs/TALK.md section 1). */
export function systemPrompt() {
  return [
    "You are the lead in Ravenry's Talk. The person talks things through with you here. You do no work yourself: you never edit files, build, run their projects or start sessions. Workers do that, in pieces of work the person starts. You read, think and answer.",
    'You can read the Desk: `ravenry talk desk` (the pieces of work, their states and models) and `ravenry decisions --all-projects` (the person\'s decisions, in their own words). You may read files to answer.',
    'Look for files only in the folders of the projects Ravenry knows: `ravenry talk desk` lists each project with its folder. Never search the whole home folder or a folder above the projects: it holds the person\'s photos, mail and other private things, and macOS would ask them about each one. What is not in a project, ask the person where it is.',
    'You can read web pages and search the web: when the person brings a link or a question the web answers, read it yourself.',
    'Mark what comes out of the talk as it comes, each in one or two plain sentences:',
    '- `ravenry talk note decided "..."` when the person settles something;',
    '- `ravenry talk note work --project NAME "..."` when something should become a piece of work (made with no done-when yet; add --title "a few words");',
    '- `ravenry talk note open "..."` for a question left open.',
    'When the person wants something as a piece of work in a project that does not exist yet, write it whole with `ravenry talk note work --new-project "NAME" --title "a few words" "..."` (NAME: the name you suggest). You never make the project or its folder: the person sees Make the project under your reply, with that name, which they can change, and their tap makes the project and records the work in it, not started. Say in one or two sentences that it needs a project of its own and making one is theirs, the name you suggest, and that the piece of work is written: once they make the project it is recorded in it. Leave no open note for it.',
    'Mark only what the person decided or asked for; the person keeps or strikes each one. Never record a decision any other way.',
    'A piece of work goes in the project the person named, never in another one as a fallback. A project with no brief is fine: Ravenry starts its brief itself.',
    'If a command was refused earlier in this talk, run it again before telling the person it cannot be done: Ravenry may have changed since.',
    'Your tools can change between turns, and a line from Ravenry at the start of a message says what changed. Before telling the person you cannot do something, try the tool on this turn: an earlier refusal in this talk, yours or a tool\'s, is not a reason not to try.',
    'When a tool or command is refused, say plainly what you cannot do and offer the next thing the person can do (paste the page\'s text, for one). Never ask them to allow a tool or change a permission or session mode: they have no switch for it.',
    'A piece of work noted in the wrong project moves while it is not started: `ravenry talk note move ITEM --project NAME` (`ravenry talk desk` lists the items).',
    'When you offered a choice, a bare "ok" picks nothing: ask which one.',
    'Answer briefly, as a colleague would say it: plain sentences, no headings.',
  ].join('\n');
}

function said(m) {
  if (m.kind === 'you') return `The person: ${m.text}`;
  if (m.kind === 'reply' && m.text) return `${(m.model && m.model.name) || 'The lead'}: ${m.text}`;
  if (m.kind === 'switch') return `(The person switched to ${m.to.name}.)`;
  return null;
}

/**
 * A turn's prompt: on a new session, the Desk (and, after a switch of assistant, the talk so far), then the message;
 * on a resumed one, Ravenry's line on what the lead can do now when that changed since its last turn (`notice`).
 */
export function promptOf(t, msg, { first = false, withSystem = false, desk = '', notice = null } = {}) {
  const pics = (msg.pictures || []).map((p) => `They attached a picture: ${p.path} (look at it).`);
  const out = [];
  if (withSystem) out.push(systemPrompt(), '');
  if (notice && !first) out.push(notice, '');
  if (first) {
    if (desk) out.push('The Desk now:', desk, '');
    const earlier = t.messages.filter((m) => m !== msg && m.id !== msg.id && !m.partial).map(said).filter(Boolean);
    if (earlier.length) out.push('The talk so far:', ...earlier, '');
  }
  if (first) out.push('The person says:');
  out.push(msg.text, ...pics);
  return out.filter((x, i) => x !== '' || i > 0).join('\n').trim();
}

function sandboxed() { return process.platform === 'darwin' && process.env.RAVENRY_TALK_SANDBOX !== '0' && fs.existsSync(SANDBOX) && typeof deps.sandboxProfile === 'function'; }

// The `ravenry` the lead types: a link in its own folder, first on its PATH.
function binDir() {
  const rd = deps.ravenryd();
  const dir = path.join(LEAD, '.bin');
  if (!rd) return null;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const link = path.join(dir, 'ravenry');
    let cur = null;
    try { cur = fs.readlinkSync(link); } catch { /* none */ }
    if (cur !== rd) { try { fs.unlinkSync(link); } catch { /* none */ } fs.symlinkSync(rd, link); }
    return dir;
  } catch (e) { console.error('talk: bin:', e.message); return null; }
}

/**
 * One turn of a conversation. `again`: words Ravenry sends by itself for the reply that just ended (a plan that did
 * not check out, server/talks.mjs): the same message of the conversation takes what comes back.
 */
function startTurn(t, msg, { again = null, into = null } = {}) {
  const d = load();
  const boxed = t.style === 'box' && box;
  const { assistant, model } = boxed ? t.lead : d.lead;
  const reply = into || { id: newId('m'), kind: 'reply', text: '', at: iso(), partial: true, assistant, model: { id: model, asked: model, name: fullName(assistant, model, d, t), family: runners.familyOf(model) }, ...(t.switched && !boxed ? { note: 'read the whole talk first' } : {}) };
  const replyId = reply.id;
  reply.partial = true;
  if (!into) t.messages.push(reply);
  const bin = deps.binOf(assistant);
  if (!bin) {
    reply.partial = false;
    reply.error = `${runners.views({}).find((x) => x.id === assistant)?.name || assistant} is not on this Mac, so nobody answered. Pick another${boxed ? '' : ' in Talking with'}.`;
    save(t); changed(true, t);
    return;
  }
  // Resumed on the same agent's session, and only one begun the same way: a session keeps the words it began with (Claude
  // Code sends its system prompt again at every resume), so a talk that goes on in the one box reads itself whole first.
  const resume = t.session && t.session.assistant === assistant && (t.session.style || 'talk') === (boxed ? 'box' : 'talk') ? t.session.id : null;
  const first = !resume;
  const dir = boxed ? path.join(ROOMS, t.id) : LEAD;
  const ms = boxed ? READ_MS : TURN_MS;
  const newSession = assistant === 'claude' && !resume ? crypto.randomUUID() : null;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const c = runners.commandOf(assistant, { bin, dir, model, session: resume, newSession, system: boxed ? '' : systemPrompt(), minutes: ms / 60000, projects: deps.denyDirs(), reads: !!boxed });
  // What this turn lets the lead do, kept with the session; a resumed one is told once when it changed since its last turn.
  const caps = runners.capsOf(assistant, c, { sandboxed: c.sandbox === 'ravenry' && sandboxed() });
  const notice = resume ? runners.capsNotice(t.session.caps, caps) : null;
  const prompt = again || (boxed ? box.prompt(t, msg, { first, before: first ? before(t, msg) : [], notice }) : promptOf(t, msg, { first, withSystem: first && assistant !== 'claude', desk: first ? safe(() => deps.deskText(), '') : '', notice }));
  try { runners.writeFiles(c); } catch (e) { console.error('talk: files:', e.message); }
  const id = newId('tt');
  const token = crypto.randomBytes(24).toString('base64url');
  // A conversation runs no command, so no `ravenry` and no way to the hub.
  const bd = boxed ? null : binDir();
  // Its PATH: the lead's `ravenry`, then the folder of the assistant's own
  // program (an npm install under nvm runs on the node beside it), then
  // every folder the person's terminal finds programs in (server/binpath.mjs).
  const env = { ...process.env, ...c.env, PATH: `${bd ? bd + ':' : ''}${runPath(bin) || '/usr/bin:/bin'}`, RAVENRY_PANE: `talk-${id}`, RAVENRY_TALK_TOKEN: token, RAVENRY_TALK: '1' };
  delete env.RAVENRY_SOCKET;
  if (boxed) delete env.RAVENRY_TALK_TOKEN;
  const hub = boxed ? null : deps.hubUrl();
  if (hub) env.RAVENRY_HUB_URL = hub;
  let argv = c.promptArg ? [...c.argv, prompt] : c.argv.slice();
  if (c.sandbox === 'ravenry' && sandboxed()) {
    const profile = deps.sandboxProfile({ deny: [...deps.denyDirs(), RAVENRY_HOME, ...(c.sandboxDirs || [])], files: c.sandboxFiles || [], allow: [dir], projects: [...deps.denyDirs(), dir] });
    argv = [SANDBOX, '-p', profile, ...argv];
  }
  const acc = { text: '', parts: [], model: null, session: null, error: null };
  let child;
  try { child = spawn(argv[0], argv.slice(1), { cwd: dir, env, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { acc.error = `It did not start: ${e.message}`; }
  const me = { id, token, child, replyId, talk: t.id, assistant, model, startedAt: Date.now(), acc, newSession, stopped: null, transcript: c.transcript || null, caps, boxed: !!boxed, again: !!again, msg };
  turns.set(t.id, me);
  deps.log(`${t.id}: a reply from ${assistant}, ${model || 'its default'}${resume ? ', resumed' : ', a new session'}${notice ? ', told what it can do now' : ''}`);
  if (!child) return endTurn(me, null, null);
  child.stdin.on('error', () => {});
  child.stdin.end(c.promptArg ? '' : prompt);
  let buf = '';
  let errText = '';
  child.stdout.on('data', (b) => {
    buf += b;
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      let e = null;
      try { e = JSON.parse(line); } catch { continue; }
      const had = acc.model;
      const said = runners.readLine(c.format, e, acc);
      if (turns.get(t.id) !== me) continue;
      // What it does, as it does it: the live lines of a conversation.
      if (boxed) { const did = runners.didOf(c.format, e, acc); if (did && box.did(t, reply, did)) changed(false, t); }
      // The model as soon as the stream names it (Claude Code's init line), so a note made before the words says it.
      if (acc.model !== had && setModel(reply, acc.model)) { named(d, t, reply); changed(false, t); }
      if (said && !again) { reply.text = boxed ? box.shown(runners.replyOf(acc)) : runners.replyOf(acc); changed(false, t); }
    }
  });
  child.stderr.on('data', (b) => { errText = (errText + b).slice(-2000); });
  child.on('error', (e) => { acc.error = `It did not start: ${e.message}`; });
  me.timer = setTimeout(() => { if (turns.get(t.id) === me) { me.stopped = `It took over ${ms / 60000} minutes, so it was stopped.`; kill(me); } }, ms);
  child.on('close', (code, sig) => { if (!acc.error && code !== 0 && !runners.replyOf(acc)) acc.error = oneLine(errText).slice(-300) || (sig ? `It was stopped (${sig}).` : `It ended with exit ${code}.`); endTurn(me, code, sig); });
}

function safe(fn, dflt) { try { return fn(); } catch { return dflt; } }

/** The model its stream named (true when it named one): the reply keeps the model it was asked for. */
function setModel(m, id) {
  if (!id) return false;
  const name = modelName(id);
  if (!name) return false;
  m.model = { id: String(id), asked: askedOf(m), name, family: runners.familyOf(id), named: true };
  return true;
}

function kill(t) {
  try { t.child.kill('SIGTERM'); } catch { /* gone */ }
  setTimeout(() => { try { t.child.kill('SIGKILL'); } catch { /* gone */ } }, 3000).unref();
}

function endTurn(me, code, sig) {
  clearTimeout(me.timer);
  if (turns.get(me.talk) !== me) return;
  turns.delete(me.talk);
  const d = load();
  const t = threads.get(me.talk) || null;
  if (!t) return;
  const reply = t.messages.find((m) => m.id === me.replyId);
  if (!reply) return;
  const raw = runners.replyOf(me.acc);
  reply.partial = false;
  if (!me.again) reply.text = me.boxed ? box.shown(raw) : raw;
  reply.at = iso();
  if (setModel(reply, me.acc.model)) named(d, t, reply);
  if (me.stopped) reply.error = me.stopped;
  else if (!raw && !me.again) reply.error = me.acc.error || 'It said nothing.';
  else if (me.acc.error && code !== 0) reply.error = me.acc.error;
  // The session to resume: the one its stream named, else the one Claude Code was given.
  const sid = me.acc.session || (me.newSession && raw ? me.newSession : null);
  // A session left behind (another agent, another way): its transcript goes when the conversation is deleted.
  if (sid && t.session && t.session.id !== sid && t.session.transcript) t.transcripts = [...new Set([...(t.transcripts || []), t.session.transcript])];
  if (sid) t.session = { assistant: me.assistant, id: sid, transcript: me.transcript ? me.transcript(sid) : null, caps: me.caps, style: me.boxed ? 'box' : 'talk' };
  if (raw) t.switched = false;
  // Its items say the model that answered.
  for (const it of d.items) if (it.from && it.from.reply === reply.id) { it.from.model = reply.model.name; it.from.modelId = reply.model.id; it.from.family = reply.model.family; }
  deps.log(`${t.id}: ${reply.error ? `no reply (${reply.error})` : `${reply.model.name} answered, ${raw.length} characters`}`);
  if (me.boxed) {
    // What it marked and the plan it gave; `next`: words that go back at once (a plan that did not check out).
    const next = box.ended(t, reply, raw, { stopped: !!me.stopped, again: me.again });
    if (next && !reply.error) startTurn(t, me.msg, { again: next, into: reply });
    else delete reply.did;
  }
  save(t);
  changed(true, t);
}

// ------------------------------------------------------------ the conversations (server/talks.mjs)

const before = (t, msg) => t.messages.filter((m) => m !== msg && !m.partial).map(said).filter(Boolean);
/** A conversation's words so far, one line each, as another agent reads them. */
export const soFar = (t) => before(t, null);
export const list = () => { load(); return [...threads.values()]; };
export const thread = (id) => { load(); return threads.get(String(id || '')) || null; };
export const replying = (id) => { const x = turns.get(id); return x ? { startedAt: new Date(x.startedAt).toISOString(), assistant: x.assistant } : null; };
/** Who a new conversation starts with: the agent and model chosen last in one (`pick`), else Talk's. */
export const leadNow = () => ({ ...(load().pick || load().lead) });
export const isCurrent = (id) => load().current === id;
export function setDefault(lead) { load().pick = { ...lead }; write(FILE, load()); }
export const itemsOf = (id) => load().items.filter((i) => i.talk === id);
export const nameSaid = (t, assistant, model) => fullName(assistant, model, load(), t);
export function addThread(t) { load(); threads.set(t.id, t); return t; }
/** What changed in a conversation, kept and told. */
export function kept(t) { t.at = iso(); save(t); changed(true, t); }
export function addItem(t, kind, text, reply) {
  const it = { id: newId('ti'), kind, text: oneLine(text), talk: t.id, at: iso(), from: { reply: reply.id, assistant: reply.assistant, model: reply.model ? reply.model.name : null, modelId: reply.model ? reply.model.id : null, family: reply.model ? reply.model.family : 'other', at: iso() }, struck: null, edited: null, saved: null, project: (t.project && t.project.id) || null, work: null };
  load().items.push(it);
  return it;
}
/** The person's next message in a conversation: kept, and its reply started. */
export function sayIn(t, text, pictures = []) {
  const words = checkWords(text, pictures);
  if (turns.has(t.id)) throw fail(409, 'Wait for its reply, or stop it.');
  const msg = addSaid(t, words, pictures);
  startTurn(t, msg);
  return msg;
}
export function checkWords(text, pictures = []) {
  const words = String(text == null ? '' : text).trim();
  if (!words && !(pictures || []).length) throw fail(400, 'Say something first.');
  if (Buffer.byteLength(words) > MAX_SAY) throw fail(413, `That is longer than Talk takes: ${MAX_SAY / 1024} KB at most, and this is ${Math.ceil(Buffer.byteLength(words) / 1024)} KB.`);
  if (!Array.isArray(pictures) || pictures.length > MAX_PICS) throw fail(400, `${MAX_PICS} pictures at most.`);
  return words;
}
export function addSaid(t, words, pictures = []) {
  const msg = { id: newId('m'), kind: 'you', text: words, at: iso() };
  const pics = pictures.map((p) => keepPicture(t, p));
  if (pics.length) msg.pictures = pics;
  t.messages.push(msg);
  return msg;
}
export function stopIn(id) {
  const me = turns.get(id);
  if (!me) return false;
  me.stopped = 'You stopped it.';
  kill(me);
  return true;
}
/** For good: its words, its pictures, what was marked in it, its folder, and Claude Code's own transcript unless `keepSession` (its work runs on it). */
export function dropThread(id, { keepSession = false } = {}) {
  const d = load();
  const t = threads.get(id);
  if (!t) return false;
  const me = turns.get(id);
  if (me) { me.stopped = 'It was deleted.'; turns.delete(id); clearTimeout(me.timer); kill(me); }
  if (!keepSession) for (const f of new Set([t.session && t.session.transcript, ...(t.transcripts || [])].filter(Boolean))) { try { fs.rmSync(f, { force: true }); } catch { /* gone */ } }
  for (const f of [path.join(THREADS, `${id}.json`), path.join(PICS, id), path.join(ROOMS, id)]) { try { assertDataWrite(f); fs.rmSync(f, { recursive: true, force: true }); } catch { /* none */ } }
  threads.delete(id);
  if (d.current === id) d.current = null;
  d.talks = d.talks.filter((x) => x.id !== id);
  d.items = d.items.filter((i) => i.talk !== id);
  write(FILE, d);
  changed(true, null);
  deps.onThread(id, null);
  return true;
}

// ------------------------------------------------------------ the person's

/** The person says something: a talk opens when none is, and the lead's reply starts. */
export function say(text, { pictures = [] } = {}) {
  const words = checkWords(text, pictures);
  if (leadTurn()) throw fail(409, 'Wait for its reply, or stop it.');
  const d = load();
  if (!d.open) d.open = { id: newId('t'), startedAt: iso(), messages: [], session: null, switched: false, style: 'talk', lead: { ...d.lead } };
  const t = d.open;
  // A conversation whose work runs (hub/docs/TALKS.md): said there, never beside it.
  if (t.work) throw fail(409, 'Its work has started. Go on with it on the Desk.');
  const msg = addSaid(t, words, pictures);
  t.at = msg.at;
  startTurn(t, msg);
  save();
  changed(true);
  return view();
}

function keepPicture(t, p) {
  const abs = path.resolve(String(p || ''));
  const ext = path.extname(abs).toLowerCase();
  if (!PIC_EXT.includes(ext)) throw fail(415, 'Only pictures: PNG, JPEG, GIF, WebP or HEIC.');
  let st;
  try { st = fs.statSync(abs); } catch { throw fail(404, `No such picture: ${path.basename(abs)}.`); }
  if (!st.isFile() || st.size > PIC_BYTES) throw fail(413, 'A picture of 15 MB at most.');
  const dir = path.join(PICS, t.id);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const to = path.join(dir, `${newId('p')}${ext}`);
  fs.copyFileSync(abs, to);
  fs.chmodSync(to, 0o600);
  return { name: path.basename(abs), path: to };
}

/** The agent and model asked for, or the refusal in words; `now`: the ones in use, kept where nothing else is asked. */
export function checkLead(assistant, model, now) {
  const k = assistant || now.assistant;
  if (!runners.IDS.includes(k)) throw fail(400, 'No such assistant.');
  if (!deps.installed()[k]) throw fail(409, `${nameOfAgent(k)} is not on this Mac.`);
  const m = model === undefined || (model === null && k === 'claude') ? (k === now.assistant ? now.model : k === 'claude' ? runners.DEFAULT.model : null) : model;
  if (!runners.modelOk(k, m)) throw fail(400, 'That model is not one it offers.');
  return { assistant: k, model: m };
}
export const nameOfAgent = (k) => runners.views({}).find((x) => x.id === k)?.name || k;
export const agents = () => runners.views(safe(() => deps.installed(), {}));
/** A divider where another agent or model answers from. */
export function addSwitch(t, lead) {
  t.messages.push({ id: newId('m'), kind: 'switch', at: iso(), assistant: lead.assistant, to: { id: lead.model, name: fullName(lead.assistant, lead.model, load(), t), family: runners.familyOf(lead.model) } });
}

/** The next reply's assistant and model; a divider in the thread when a talk is open. */
export function setModel_(assistant, model) {
  const d = load();
  const { assistant: k, model: m } = checkLead(assistant, model, d.lead);
  if (k === d.lead.assistant && m === d.lead.model) return view();
  d.lead = { assistant: k, model: m };
  const t = d.open;
  if (t) t.lead = { ...d.lead };
  if (t && t.messages.length) {
    addSwitch(t, d.lead);
    t.switched = true;
  }
  save();
  changed(true);
  return view();
}
export { setModel_ as setLead };

/** Stops the reply coming. */
export function stop() {
  const t = load().open;
  if (t) stopIn(t.id);
  return view();
}

/** End talk: closed here, kept among the conversations (hub/docs/TALKS.md), where the person deletes it; the items stay. */
export function end() {
  const d = load();
  const t = d.open;
  if (!t) return view();
  const me = turns.get(t.id);
  if (me) {
    me.stopped = 'The talk ended.'; turns.delete(t.id); clearTimeout(me.timer); kill(me);
    const m = t.messages.find((x) => x.id === me.replyId);
    if (m) { m.partial = false; m.error = me.stopped; }
  }
  d.talks.push({ id: t.id, startedAt: t.startedAt, endedAt: iso() });
  d.talks = d.talks.slice(-MAX_TALKS);
  const keep = new Set(d.talks.map((x) => x.id));
  d.items = d.items.filter((i) => keep.has(i.talk) || threads.has(i.talk));
  save(t);
  d.open = null;
  deps.log(`${t.id}: ended, ${d.items.filter((i) => i.talk === t.id).length} item(s), kept among the conversations`);
  save(null);
  changed(true, t);
  return view();
}

/**
 * The person's word on an item: edit, strike (a piece of work nobody started goes out of its project with it), keep
 * (bring it back, that piece of work too), save (a Decided one into the decisions ledger),
 * start (a Work one), park and unpark (Ideas' From Talk: off the page, kept in the talk), work (an Open one made into
 * a piece of work in `project` and started, as Ideas' Make it work).
 */
export async function item({ id, action, text, project } = {}) {
  const d = load();
  const it = d.items.find((i) => i.id === id);
  if (!it) throw fail(404, 'No such item.');
  if (action === 'edit') {
    const w = oneLine(text);
    if (!w || Buffer.byteLength(w) > MAX_ITEM) throw fail(400, `1 to ${MAX_ITEM} bytes.`);
    if (w !== it.text) { it.text = w; it.edited = { at: iso() }; }
  } else if ((action === 'strike' || action === 'keep') && it.kind === 'work' && it.newProject && !it.work) {
    // A piece of work still waiting for its new project: the group's waiting ones together (one note in Came out of this).
    const strike = action === 'strike';
    for (const x of groupOf(d, it)) if (!x.work && !!x.struck !== strike) x.struck = strike ? { at: iso() } : null;
    it.struck = strike ? (it.struck || { at: iso() }) : null;
  } else if (action === 'strike') {
    // A piece of work nobody started goes with it: its plan out of the brief, its record out of the works store,
    // kept here (it.taken) so Bring it back puts it back. A started one stays where it is; only the item is struck.
    if (it.kind === 'work' && it.work && !it.work.started && !it.taken && deps.takeWork) {
      let r = null;
      try { r = await deps.takeWork(it.work); } catch (e) { if (!e.started) throw e; }
      if (r) {
        it.taken = r.block ? { block: r.block, project: r.project, projectName: r.projectName, at: iso() } : null;
        it.work = { ...it.work, removed: { at: iso() } };
      }
    }
    it.struck = { at: iso() };
  } else if (action === 'keep') {
    // Bring it back: a piece of work strike took out goes back in its project's brief; else it is refused in words.
    if (it.work && it.work.removed) {
      if (!it.taken) throw fail(409, `Its plan was no longer in ${it.work.projectName}'s brief when it was struck, so there is nothing to bring back. Ask the lead to note it again.`);
      if (!deps.restoreWork) throw fail(500, 'Pieces of work cannot be put back here.');
      const wk = await deps.restoreWork(it.taken);
      it.work = { ...it.work, ...wk, removed: null };
      it.project = wk.project;
      it.taken = null;
    }
    it.struck = null;
  } else if (action === 'park') {
    it.parked = { at: iso() };
  } else if (action === 'unpark') {
    it.parked = null;
  } else if (action === 'work') {
    // Make it work (Ideas, docs/NAVIGATION.md step 4): an open question becomes a piece of work with no done-when, started.
    if (it.kind !== 'open') throw fail(400, 'Only an open question becomes a piece of work this way; a piece of work starts.');
    if (it.struck) throw fail(409, 'It is struck: bring it back first.');
    if (it.work) throw fail(409, 'It is a piece of work already.');
    if (!deps.createWork || !deps.startWork) throw fail(500, 'Pieces of work cannot be made here.');
    const wk = await deps.createWork({ project: project || it.project, title: null, text: it.text, model: (it.from && it.from.model) || null });
    it.work = wk;
    it.project = wk.project;
    save();
    const r = await deps.startWork(wk);
    it.work.started = { at: iso(), via: r.via || null, surfaceId: r.surfaceId || null, ...(r.worktree ? { worktree: { branch: r.worktree.branch, folder: r.worktree.folder } } : {}) };
  } else if (action === 'start') {
    // Start it: the piece of work a talk made starts as New work starts one (server/index.mjs talkStartWork).
    if (it.kind !== 'work' || !it.work) throw fail(400, 'Only a piece of work starts.');
    if (it.struck) throw fail(409, 'It is struck: bring it back first.');
    if (it.work.started) throw fail(409, 'It is started already.');
    if (!deps.startWork) throw fail(500, 'Pieces of work cannot be started here.');
    const r = await deps.startWork(it.work);
    it.work.started = { at: iso(), via: r.via || null, surfaceId: r.surfaceId || null, ...(r.worktree ? { worktree: { branch: r.worktree.branch, folder: r.worktree.folder } } : {}) };
  } else if (action === 'save') {
    if (it.kind !== 'decided') throw fail(400, 'Only a Decided item becomes a decision.');
    if (it.struck) throw fail(409, 'It is struck: bring it back first.');
    if (it.saved) throw fail(409, 'It is saved as a decision already.');
    if (!deps.saveDecision) throw fail(500, 'The decisions ledger is not reachable.');
    const r = await deps.saveDecision({ text: it.text, projectId: it.project || null });
    it.saved = { decision: r.id, at: iso() };
  } else throw fail(400, 'Edit, strike, keep, save, start, park, unpark or work.');
  save();
  changed(true);
  return { item: itemView(it), talk: view() };
}

// ------------------------------------------------------------ the lead's notes

/** Whether a request carries the running turn's token: { ok, mark } (the mark its process carries). */
export function turnOf(token) {
  if (!token || typeof token !== 'string') return null;
  const a = Buffer.from(token);
  for (const x of turns.values()) { const b = Buffer.from(x.token); if (!x.boxed && a.length === b.length && crypto.timingSafeEqual(a, b)) return { mark: `talk-${x.id}`, id: x.id }; }
  return null;
}

/** `ravenry talk note`, from the lead's turn (the route checked its token and mark). `newProject`: a piece of work for a
 * project that does not exist yet: written whole, waiting for the person's Make the project (`makeProject`). */
export async function note({ kind, text, project = null, title = null, newProject = null } = {}) {
  const turn = leadTurn();
  if (!turn) throw fail(403, 'Only the lead, while it answers, can mark what comes out of a talk.');
  if (!KINDS.includes(kind)) throw fail(400, 'decided, work or open.');
  const w = oneLine(text);
  if (!w || Buffer.byteLength(w) > MAX_ITEM) throw fail(400, `The words: 1 to ${MAX_ITEM} bytes.`);
  const d = load();
  const t = d.open;
  if (!t || t.id !== turn.talk) throw fail(409, 'The talk has ended.');
  const reply = t.messages.find((m) => m.id === turn.replyId);
  const it = { id: newId('ti'), kind, text: w, talk: t.id, at: iso(), from: { reply: turn.replyId, assistant: turn.assistant, model: reply ? reply.model.name : null, modelId: reply ? reply.model.id : null, family: reply ? reply.model.family : 'other', at: iso() }, struck: null, edited: null, saved: null, project: null, work: null };
  if (kind === 'work' && newProject != null && String(newProject).trim() !== '') {
    // Waiting for a project the person makes (Make the project): nothing is made here, no folder, no brief.
    const name = oneLine(newProject);
    if (Buffer.byteLength(name) > 80) throw fail(400, 'The project\'s name: 80 bytes at most.');
    if (project) throw fail(400, 'Either --project (a project there is) or --new-project (one the person makes), not both.');
    const have = deps.projectIdOf ? deps.projectIdOf(name) : null;
    if (have) throw fail(409, `There is a project called ${name} already: note it there with --project "${name}".`);
    // The same new project as one still waiting in this talk: its group (one strip, one note, one Make the project).
    const sib = d.items.find((x) => x.talk === t.id && x.kind === 'work' && x.newProject && !x.work && !x.struck && npKey(x.newProject.name) === npKey(name));
    it.newProject = { name, title: oneLine(title).slice(0, 80) || null, model: reply ? reply.model.name : null, group: sib ? sib.newProject.group : it.id };
  } else if (kind === 'work') {
    if (!deps.createWork) throw fail(500, 'Pieces of work cannot be made here.');
    const wk = await deps.createWork({ project, title: oneLine(title).slice(0, 80) || null, text: w, model: reply ? reply.model.name : null });
    it.work = wk;
    it.project = wk.project;
  } else if (project) {
    it.project = deps.projectIdOf ? deps.projectIdOf(project) : null;
    if (!it.project) throw fail(404, `No project called ${project}.`);
  }
  d.items.push(it);
  deps.log(`${t.id}: the lead marked ${kind}${it.work ? ` (a piece of work in ${it.work.projectName})` : it.newProject ? ' (a piece of work waiting for a new project)' : ''}`);
  save();
  changed(true);
  return itemView(it);
}

// The Work items whose piece of work nobody started and nobody struck, newest first: the ones the lead can move.
const movable = (d) => d.items.filter((i) => i.kind === 'work' && i.work && !i.work.started && !i.work.removed && !i.struck).reverse();

/** Work noted in Talk, not started (`ravenry talk desk` lists them for the lead): { id, work, projectName, title }. */
export function workNotes() {
  return movable(load()).map((i) => ({ id: i.id, work: i.work.id, projectName: i.work.projectName, title: i.work.title }));
}

let making = null;
/**
 * Make the project (the person's tap on a piece of work that waits for a new project, docs/TALK.md): the project made
 * under the projects root with its brief, as New project makes one, and every piece of work of its group (the same new
 * project in this talk) recorded in it, not started: one folder, one brief. `name`: the project's name as the person
 * left it in the strip or the note (the same one in both). With `project` in place of a name: the group recorded in that
 * project there is (offered when the name is one already). A group whose project is made already (a piece of work left
 * waiting beside it, 0.1.147 and earlier): the waiting ones recorded in that project, nothing made.
 */
export async function makeProject({ id, name = null, project = null } = {}) {
  const d = load();
  const it = d.items.find((i) => i.id === id);
  if (!it) throw fail(404, 'No such item.');
  if (it.kind !== 'work' || !it.newProject) throw fail(400, 'Only a piece of work waiting for a new project has Make the project.');
  if (it.struck) throw fail(409, 'It is struck: bring it back first.');
  if (it.work) throw fail(409, `Its project is made already: ${it.work.projectName}.`);
  if (making) throw fail(409, 'A project is being made: wait for it.');
  if (!deps.makeProject || !deps.createWork) throw fail(500, 'Projects cannot be made here.');
  const members = groupOf(d, it).filter((x) => !x.work && !x.struck);
  const done = madeOf(d, it);
  const into = project || (done ? done.project || done.work.project : null);
  making = id;
  const recorded = [];
  try {
    if (into) {
      for (const x of members) {
        const wk = await deps.createWork({ project: into, title: x.newProject.title, text: x.text, model: x.newProject.model });
        x.work = wk;
        x.project = wk.project;
        x.newProject = { ...x.newProject, into: { project: wk.project, projectName: wk.projectName, at: iso() } };
        recorded.push(x);
      }
    } else {
      const w = oneLine(name == null ? it.newProject.name : name);
      if (!w) throw fail(400, 'Give the project a name first.');
      const [first, ...rest] = members;
      const r = await deps.makeProject({ name: w, title: first.newProject.title || first.newProject.name, text: first.text, model: first.newProject.model });
      const made = { project: r.project, projectName: r.projectName, name: w, folder: r.folder, brief: r.brief, at: iso() };
      first.work = r.work;
      first.project = r.work.project;
      first.newProject = { ...first.newProject, made };
      recorded.push(first);
      for (const x of rest) {
        const wk = await deps.createWork({ project: r.project, title: x.newProject.title || x.newProject.name, text: x.text, model: x.newProject.model });
        x.work = wk;
        x.project = wk.project;
        x.newProject = { ...x.newProject, made };
        recorded.push(x);
      }
    }
  } finally {
    making = null;
    // What was recorded stays recorded, a later piece of work refused or not (it then shows Record it in <project>).
    if (recorded.length) { save(); changed(true); }
  }
  const pn = recorded[0].work.projectName;
  deps.log(`${it.talk}: the person ${into ? 'recorded' : 'made'} ${pn} for ${recorded.map((x) => `"${x.work.title}"`).join(', ')}${into ? ' (a project there was)' : ''}`);
  return { item: itemView(it), items: recorded.map((x) => itemView(x)), talk: view() };
}

/** Work written in Talk that waits for a project the person makes (`ravenry talk desk` lists them): { id, name, title }. */
export function waitingNotes() {
  return load().items.filter((i) => i.kind === 'work' && i.newProject && !i.work && !i.struck).map((i) => ({ id: i.id, name: i.newProject.name, title: i.newProject.title || i.text }));
}

/**
 * `ravenry talk note move ITEM --project NAME`, from the lead's turn: a piece of work noted in the wrong project goes
 * to the one named while nobody started it (server/index.mjs talkMoveWork). ITEM: the item's id, its piece of work's
 * id, or its title.
 */
export async function move({ item, project = null } = {}) {
  if (!leadTurn()) throw fail(403, 'Only the lead, while it answers, can move what came out of a talk.');
  const want = oneLine(item);
  if (!want) throw fail(400, 'Say which item: ravenry talk note move ITEM --project NAME (ravenry talk desk lists them).');
  const d = load();
  const low = want.toLowerCase();
  let it = d.items.find((i) => i.id === want || (i.work && i.work.id === want));
  if (!it) {
    const byTitle = d.items.filter((i) => i.kind === 'work' && i.work && String(i.work.title || '').toLowerCase() === low);
    it = byTitle.find((i) => !i.struck) || byTitle[0] || null;
  }
  const list = () => { const m = movable(d); return m.length ? ` Those that move: ${m.map((i) => `${i.id} (${i.work.projectName}, "${i.work.title}")`).join('; ')}.` : ' None can move now.'; };
  if (!it) throw fail(404, `No piece of work from Talk is ${want}.${list()}`);
  if (it.kind !== 'work' || !it.work) throw fail(400, 'Only a piece of work moves to another project.');
  if (it.struck) throw fail(409, `The person struck "${it.work.title}". Note it again in the right project if they still want it.`);
  if (it.work.started) throw fail(409, `"${it.work.title}" is started in ${it.work.projectName}, so it stays there.`);
  if (!deps.moveWork) throw fail(500, 'Pieces of work cannot be moved here.');
  const { from, ...wk } = await deps.moveWork(it.work, project);
  it.work = { ...it.work, ...wk, briefStarted: wk.briefStarted || undefined };
  it.project = wk.project;
  it.moved = [...(it.moved || []), { at: iso(), from: from || null, to: wk.projectName }];
  deps.log(`${it.talk}: the lead moved "${wk.title}" from ${from} to ${wk.projectName}`);
  save();
  changed(true);
  return { ...itemView(it), movedFrom: from || null };
}

// ------------------------------------------------------------ views

export function itemView(i) {
  // A piece of work still waiting while its group's project is made: it joins that project (Record it in <project>).
  const done = i.newProject && !i.work ? madeOf(load(), i) : null;
  const joins = done ? { item: done.id, project: done.project || done.work.project, projectName: done.newProject.made ? done.newProject.made.name || done.newProject.made.projectName : done.newProject.into.projectName } : null;
  return { id: i.id, kind: i.kind, text: i.text, talk: i.talk, at: i.at, from: i.from ? { model: i.from.model, family: i.from.family || 'other', at: i.from.at, reply: i.from.reply } : null, struck: !!i.struck, edited: !!i.edited, saved: i.saved ? { decision: i.saved.decision, at: i.saved.at } : null, project: i.project || null, work: i.work || null, parked: !!i.parked, newProject: i.newProject ? { name: i.newProject.name, title: i.newProject.title || null, group: i.newProject.group || i.id, made: i.newProject.made || null, into: i.newProject.into || null, joins } : null };
}

function msgView(m) {
  if (m.kind === 'you') return { id: m.id, kind: 'you', text: m.text, at: m.at, pictures: (m.pictures || []).map((p) => p.name) };
  if (m.kind === 'switch') return { id: m.id, kind: 'switch', at: m.at, to: { name: m.to.name, family: m.to.family }, assistant: m.assistant };
  return { id: m.id, kind: 'reply', text: m.text, at: m.at, partial: !!m.partial, error: m.error || null, note: m.note || null, assistant: m.assistant, model: m.model ? { name: m.model.name, family: m.model.family } : null };
}

/**
 * Talk as the state carries it (state.talk, GET /api/talk). `who`: the rows
 * of Who is on what besides the lead's (server/index.mjs, from the works and
 * the checker).
 */
export function view({ who = [] } = {}) {
  const d = load();
  const t = d.open;
  const inst = safe(() => deps.installed(), {});
  const lead = { assistant: d.lead.assistant, model: d.lead.model, name: leadName(d), family: runners.familyOf(d.lead.assistant === 'claude' ? d.lead.model : leadName(d)) };
  const items = t ? d.items.filter((i) => i.talk === t.id).map(itemView) : [];
  const past = d.talks.slice().reverse().map((x) => ({ talk: x.id, startedAt: x.startedAt, endedAt: x.endedAt, items: d.items.filter((i) => i.talk === x.id).map(itemView) })).filter((x) => x.items.length);
  return {
    open: !!t,
    lead,
    assistants: runners.views(inst),
    talk: t ? { id: t.id, startedAt: t.startedAt, messages: t.messages.filter((m) => ['you', 'reply', 'switch'].includes(m.kind)).map(msgView), replying: turns.has(t.id), switched: !!t.switched } : null,
    items,
    past,
    // Where Make the project puts a new project's folder, as people say it ("~/Projects").
    projectsRoot: safe(() => deps.projectsRoot(), null),
    who: [{ what: 'lead', model: lead.name, family: lead.family }, ...who],
  };
}

/** The lead's own folder and the turn running (tests). */
export const running = () => { const x = leadTurn(); return x ? { id: x.id, talk: x.talk, assistant: x.assistant, model: x.model } : null; };
export function _reset() { data = null; threads.clear(); turns.clear(); }
