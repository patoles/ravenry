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
// - The thread lives while the talk is open (talk.json, so a restart keeps
//   it); End talk drops it, and Claude Code's own transcript of it. The
//   items stay, listed as past talks' outcomes.
//
// - A model is named the same everywhere in a talk (each reply, the switch
//   line, the chip): its full name ("Fable 5.2") as soon as Ravenry knows it.
//   A reply starts with the best name known for the model asked (`fullName`);
//   once a stream names it, every reply and switch line still on that model's
//   first name takes the full one (`named`), a reply stopped before its first
//   word too, and `names` keeps it for the next talks.
//
// talk.json (mode 0600): { version, lead: { assistant, model }, open: null |
// { id, startedAt, messages, session: { assistant, id, transcript, caps }, switched }, items,
// talks: [{ id, startedAt, endedAt }], names: { "<assistant>:<model asked>":
// the name its stream gave } }.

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
export const TURN_MS = 5 * 60 * 1000;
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
let turn = null;
let deps = {
  binOf: (k) => runners.binOf(k),
  installed: () => runners.installed(),
  ravenryd: () => null,
  hubUrl: () => null,
  onChange: () => {},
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

function blank() { return { version: 1, lead: { ...runners.DEFAULT }, open: null, items: [], talks: [], names: {} }; }

function load() {
  if (data) return data;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    data = { ...blank(), ...j, lead: { ...runners.DEFAULT, ...(j.lead || {}) }, items: Array.isArray(j.items) ? j.items : [], talks: Array.isArray(j.talks) ? j.talks : [], names: j.names && typeof j.names === 'object' && !Array.isArray(j.names) ? j.names : {} };
  } catch { data = blank(); }
  // A reply that was coming when the hub stopped never comes now.
  for (const m of (data.open && data.open.messages) || []) if (m.partial) { m.partial = false; if (!m.text) m.error = 'Ravenry restarted before the reply came.'; }
  grouped(data);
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

function save() {
  const d = load();
  try {
    assertDataWrite(FILE);
    fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(d, null, 2) + '\n', { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('talk:', e.message); }
}

let changeAt = 0;
let changeTimer = null;
// The state again, at most every 400 ms while a reply streams.
function changed(now = false) {
  if (now || Date.now() - changeAt > 400) { changeAt = Date.now(); clearTimeout(changeTimer); changeTimer = null; deps.onChange(); return; }
  if (!changeTimer) changeTimer = setTimeout(() => { changeTimer = null; changeAt = Date.now(); deps.onChange(); }, 400);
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
export function fullName(assistant, model, d = load()) {
  const said = ((d.open && d.open.messages) || []).filter((m) => m.kind === 'reply' && m.model && m.model.named && sameModel(m.assistant, askedOf(m), assistant, model)).pop();
  const learned = (said && said.model.name) || (d.names || {})[nameKey(assistant, model)] || null;
  if (assistant !== 'claude') return learned || runners.modelSaid(assistant, model);
  const fam = runners.familyOf(model);
  const names = learned ? [learned] : [];
  for (const m of (d.open && d.open.messages) || []) if (m.kind === 'reply' && m.model && m.model.name) names.push(m.model.name);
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
    const before = t.messages.filter((m) => m !== msg && m.id !== msg.id && !m.partial).map(said).filter(Boolean);
    if (before.length) out.push('The talk so far:', ...before, '');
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

function startTurn(t, msg) {
  const d = load();
  const { assistant, model } = d.lead;
  const replyId = newId('m');
  const reply = { id: replyId, kind: 'reply', text: '', at: iso(), partial: true, assistant, model: { id: model, asked: model, name: fullName(assistant, model, d), family: runners.familyOf(model) }, ...(t.switched ? { note: 'read the whole talk first' } : {}) };
  t.messages.push(reply);
  const bin = deps.binOf(assistant);
  if (!bin) {
    reply.partial = false;
    reply.error = `${runners.views({}).find((x) => x.id === assistant)?.name || assistant} is not on this Mac, so nobody answered. Pick another in Talking with.`;
    save(); changed(true);
    return;
  }
  const resume = t.session && t.session.assistant === assistant ? t.session.id : null;
  const first = !resume;
  const newSession = assistant === 'claude' && !resume ? crypto.randomUUID() : null;
  fs.mkdirSync(LEAD, { recursive: true, mode: 0o700 });
  const c = runners.commandOf(assistant, { bin, dir: LEAD, model, session: resume, newSession, system: systemPrompt(), minutes: TURN_MS / 60000, projects: deps.denyDirs() });
  // What this turn lets the lead do, kept with the session; a resumed one is told once when it changed since its last turn.
  const caps = runners.capsOf(assistant, c, { sandboxed: c.sandbox === 'ravenry' && sandboxed() });
  const notice = resume ? runners.capsNotice(t.session.caps, caps) : null;
  const prompt = promptOf(t, msg, { first, withSystem: first && assistant !== 'claude', desk: first ? safe(() => deps.deskText(), '') : '', notice });
  try { runners.writeFiles(c); } catch (e) { console.error('talk: files:', e.message); }
  const id = newId('tt');
  const token = crypto.randomBytes(24).toString('base64url');
  const bd = binDir();
  // Its PATH: the lead's `ravenry`, then the folder of the assistant's own
  // program (an npm install under nvm runs on the node beside it), then
  // every folder the person's terminal finds programs in (server/binpath.mjs).
  const env = { ...process.env, ...c.env, PATH: `${bd ? bd + ':' : ''}${runPath(bin) || '/usr/bin:/bin'}`, RAVENRY_PANE: `talk-${id}`, RAVENRY_TALK_TOKEN: token, RAVENRY_TALK: '1' };
  delete env.RAVENRY_SOCKET;
  const hub = deps.hubUrl();
  if (hub) env.RAVENRY_HUB_URL = hub;
  let argv = c.promptArg ? [...c.argv, prompt] : c.argv.slice();
  if (c.sandbox === 'ravenry' && sandboxed()) {
    const profile = deps.sandboxProfile({ deny: [...deps.denyDirs(), RAVENRY_HOME, ...(c.sandboxDirs || [])], files: c.sandboxFiles || [], allow: [LEAD], projects: [...deps.denyDirs(), LEAD] });
    argv = [SANDBOX, '-p', profile, ...argv];
  }
  const acc = { text: '', parts: [], model: null, session: null, error: null };
  let child;
  try { child = spawn(argv[0], argv.slice(1), { cwd: LEAD, env, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { acc.error = `It did not start: ${e.message}`; }
  turn = { id, token, child, replyId, talk: t.id, assistant, model, startedAt: Date.now(), acc, newSession, stopped: null, transcript: c.transcript || null, caps };
  deps.log(`${t.id}: a reply from ${assistant}, ${model || 'its default'}${resume ? ', resumed' : ', a new session'}${notice ? ', told what it can do now' : ''}`);
  if (!child) return endTurn(turn, null, null);
  const me = turn;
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
      if (turn !== me) continue;
      // The model as soon as the stream names it (Claude Code's init line), so a note made before the words says it.
      if (acc.model !== had && setModel(reply, acc.model)) { named(d, t, reply); changed(); }
      if (said) { reply.text = runners.replyOf(acc); changed(); }
    }
  });
  child.stderr.on('data', (b) => { errText = (errText + b).slice(-2000); });
  child.on('error', (e) => { acc.error = `It did not start: ${e.message}`; });
  me.timer = setTimeout(() => { if (turn === me) { me.stopped = 'It took over 5 minutes, so it was stopped.'; kill(me); } }, TURN_MS);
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
  if (turn !== me) return;
  turn = null;
  const d = load();
  const t = d.open && d.open.id === me.talk ? d.open : null;
  if (!t) return;
  const reply = t.messages.find((m) => m.id === me.replyId);
  if (!reply) return;
  reply.partial = false;
  reply.text = runners.replyOf(me.acc);
  reply.at = iso();
  if (setModel(reply, me.acc.model)) named(d, t, reply);
  if (me.stopped) reply.error = me.stopped;
  else if (!reply.text) reply.error = me.acc.error || 'It said nothing.';
  else if (me.acc.error && code !== 0) reply.error = me.acc.error;
  // The session to resume: the one its stream named, else the one Claude Code was given.
  const sid = me.acc.session || (me.newSession && reply.text ? me.newSession : null);
  if (sid) t.session = { assistant: me.assistant, id: sid, transcript: me.transcript ? me.transcript(sid) : null, caps: me.caps };
  if (reply.text) t.switched = false;
  // Its items say the model that answered.
  for (const it of d.items) if (it.from && it.from.reply === reply.id) { it.from.model = reply.model.name; it.from.modelId = reply.model.id; it.from.family = reply.model.family; }
  deps.log(`${t.id}: ${reply.error ? `no reply (${reply.error})` : `${reply.model.name} answered, ${reply.text.length} characters`}`);
  save();
  changed(true);
}

// ------------------------------------------------------------ the person's

/** The person says something: a talk opens when none is, and the lead's reply starts. */
export function say(text, { pictures = [] } = {}) {
  const words = String(text == null ? '' : text).trim();
  if (!words && !(pictures || []).length) throw fail(400, 'Say something first.');
  if (Buffer.byteLength(words) > MAX_SAY) throw fail(413, `That is longer than Talk takes: ${MAX_SAY / 1024} KB at most, and this is ${Math.ceil(Buffer.byteLength(words) / 1024)} KB.`);
  if (turn) throw fail(409, 'Wait for its reply, or stop it.');
  if (!Array.isArray(pictures) || pictures.length > MAX_PICS) throw fail(400, `${MAX_PICS} pictures at most.`);
  const d = load();
  if (!d.open) d.open = { id: newId('t'), startedAt: iso(), messages: [], session: null, switched: false };
  const t = d.open;
  const msg = { id: newId('m'), kind: 'you', text: words, at: iso() };
  const pics = [];
  for (const p of pictures) pics.push(keepPicture(t, p));
  if (pics.length) msg.pictures = pics;
  t.messages.push(msg);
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

/** The next reply's assistant and model; a divider in the thread when a talk is open. */
export function setModel_(assistant, model) {
  const d = load();
  const k = assistant || d.lead.assistant;
  if (!runners.IDS.includes(k)) throw fail(400, 'No such assistant.');
  const inst = deps.installed();
  if (!inst[k]) throw fail(409, `${runners.views({}).find((x) => x.id === k)?.name || k} is not on this Mac.`);
  const m = model === undefined ? (k === d.lead.assistant ? d.lead.model : k === 'claude' ? runners.DEFAULT.model : null) : model;
  if (!runners.modelOk(k, m)) throw fail(400, 'That model is not one it offers.');
  if (k === d.lead.assistant && m === d.lead.model) return view();
  d.lead = { assistant: k, model: m };
  const t = d.open;
  if (t && t.messages.length) {
    t.messages.push({ id: newId('m'), kind: 'switch', at: iso(), assistant: k, to: { id: m, name: fullName(k, m, d), family: runners.familyOf(m) } });
    t.switched = true;
  }
  save();
  changed(true);
  return view();
}
export { setModel_ as setLead };

/** Stops the reply coming. */
export function stop() {
  if (!turn) return view();
  turn.stopped = 'You stopped it.';
  kill(turn);
  return view();
}

/** End talk: the thread goes (and Claude Code's transcript of it); the items stay. */
export function end() {
  const d = load();
  const t = d.open;
  if (!t) return view();
  if (turn) { const me = turn; me.stopped = 'The talk ended.'; turn = null; clearTimeout(me.timer); kill(me); }
  if (t.session && t.session.transcript) { try { fs.rmSync(t.session.transcript, { force: true }); } catch { /* gone */ } }
  try { fs.rmSync(path.join(PICS, t.id), { recursive: true, force: true }); } catch { /* none */ }
  d.talks.push({ id: t.id, startedAt: t.startedAt, endedAt: iso() });
  d.talks = d.talks.slice(-MAX_TALKS);
  const keep = new Set(d.talks.map((x) => x.id));
  d.items = d.items.filter((i) => keep.has(i.talk));
  d.open = null;
  deps.log(`${t.id}: ended, ${d.items.filter((i) => i.talk === t.id).length} item(s) kept, the thread dropped`);
  save();
  changed(true);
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
  if (!turn || !token || typeof token !== 'string') return null;
  const a = Buffer.from(token), b = Buffer.from(turn.token);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? { mark: `talk-${turn.id}`, id: turn.id } : null;
}

/** `ravenry talk note`, from the lead's turn (the route checked its token and mark). `newProject`: a piece of work for a
 * project that does not exist yet: written whole, waiting for the person's Make the project (`makeProject`). */
export async function note({ kind, text, project = null, title = null, newProject = null } = {}) {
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
  if (!turn) throw fail(403, 'Only the lead, while it answers, can move what came out of a talk.');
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

function itemView(i) {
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
    talk: t ? { id: t.id, startedAt: t.startedAt, messages: t.messages.map(msgView), replying: !!(turn && turn.talk === t.id), switched: !!t.switched } : null,
    items,
    past,
    // Where Make the project puts a new project's folder, as people say it ("~/Projects").
    projectsRoot: safe(() => deps.projectsRoot(), null),
    who: [{ what: 'lead', model: lead.name, family: lead.family }, ...who],
  };
}

/** The lead's own folder and the turn running (tests). */
export const running = () => (turn ? { id: turn.id, talk: turn.talk, assistant: turn.assistant, model: turn.model } : null);
export function _reset() { data = null; turn = null; }
