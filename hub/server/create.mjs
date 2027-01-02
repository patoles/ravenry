// New project, Write the brief, and Revive: the three ways the board starts
// work. Each writes a BRIEF.md in the format of docs/BRIEF-FORMAT.md and, for
// New project and Revive, opens a NEW cmux workspace or tab running Claude
// Code or Codex (server/assistant.mjs startChoice, continueChoice), a NEW
// iTerm2 tab when the board runs in iTerm2 mode, or a NEW Rex tab or session
// when it runs in Rex mode (term.BOARD).
// Nothing here ever types into, selects or closes an existing tab.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';

import * as term from './terminal.mjs';
import { typedLine } from './launch.mjs';
import { promptArgs, idsSaid } from './assistants.mjs';

const { cmux } = term;
import * as registry from './registry.mjs';
import * as decisions from './decisions.mjs';
import { RAVENRY_HOME } from './home.mjs';
import { sayPath } from '../public/homepath.mjs';
import { sayFolder } from './homes.mjs';

const HOME = os.homedir();
const short = (p) => sayPath(p, HOME);
const clean = (s) => String(s ?? '').replace(/—/g, ', ').replace(/\r/g, '').trim();
const oneLine = (s) => clean(s).replace(/\s*\n\s*/g, ' ');
const lines = (s) => clean(s).split('\n').map((l) => l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').trim()).filter(Boolean);

export const KINDS = ['Web game', 'VR', 'Unity', 'Unreal', 'App', 'Website', 'Tool or CLI', 'Research', 'Something else'];

// The kind is free text: the words typed win, else the chip.
export function kindOf(form) {
  const own = oneLine(form.kindText);
  if (own) return own;
  return oneLine(form.kind) || null;
}

export function briefMarkdown(form, { stage, there = false } = {}) {
  const name = oneLine(form.name);
  const out = [`# ${name}`, ''];
  const goal = oneLine(form.goal);
  const done = oneLine(form.doneMeans);
  if (goal) out.push(`Goal: ${goal}`);
  if (done) out.push(`Done means: ${done}`);
  // The kind is a label of the project in Ravenry (the registry's), never a line its agents read.
  if (stage) out.push(`Stage: ${stage}`);
  out.push('');
  const rules = lines(form.rules);
  out.push('## Rules');
  for (const r of rules) out.push(`- ${r}`);
  out.push('');
  const ms = lines(form.milestones);
  out.push('## Plan');
  // Each milestone is an objective; the agent breaks it into tasks.
  for (const m of ms) out.push(`### ${m}`);
  out.push('');
  // At most 3 one-line bullets, each a next action (docs/BRIEF-FORMAT.md).
  out.push('## Next step');
  // `there`: New project on a folder that has its work already, with no milestone given. What to do is the person's to say.
  out.push(ms.length ? `- Break "${ms[0]}" into tasks and start on it` : there ? '- Ask what to do first' : '- Write the first milestone');
  out.push('');
  out.push('## Hand-off');
  out.push('');
  out.push('## Notes');
  out.push('');
  return out.join('\n');
}

// A new project's first message. With no milestone given it never says there is one (2027-01-02: a session started on an
// existing app took the empty brief for its work): in a folder that was there already the agent looks, says what it
// found and asks; in a new one it writes the first milestone from the goal. server/sentby.mjs and
// server/sessiontopic.mjs know these words.
export function firstPrompt(brief, { milestones, there }) {
  if (milestones) return `Read ${brief} and start on the first milestone.`;
  if (there) return `Read ${brief} and look through this project. Tell me in a few lines what you found, then ask me what I want to do. Change nothing before I answer.`;
  return `Read ${brief}, write its first milestone from the goal and start on it.`;
}

// `there`: the folder is one the person has already. What it is for can be read in it, so no goal is asked.
function validate(form, { there = false } = {}) {
  const name = oneLine(form.name);
  if (!name) return 'Give it a name first.';
  if (name.length > 80) return 'Keep the name under 80 characters.';
  if (!there && !oneLine(form.goal)) return 'Write the goal: one or two sentences.';
  return null;
}

// A prompt goes to cmux as one quoted shell word. cmux reads backslash
// escapes in --command, so the quoting never uses a backslash.
export function quoteWord(s) {
  const t = String(s);
  if (!t.includes("'")) return `'${t}'`;
  if (!/["$`\\!]/.test(t)) return `"${t}"`;
  return `'${t.replace(/'/g, '')}'`;
}

// `command` is the chosen assistant's (server/assistant.mjs startCommand):
// `claude` (the launchCommand setting), `codex` or `opencode`. Its words
// are server/assistants.mjs promptArgs: Claude Code and Codex take a prompt
// that starts with a dash only after `--` (measured for Codex 0.166.0:
// `codex '-x hi'` is "unexpected argument '-x'", `codex -- '-x hi'` is the
// prompt); OpenCode takes it after --prompt (a bare word is a folder).

// What a launch runs: the assistant the board chose (`launch`: { kind,
// command, note }, from server/index.mjs), else cfg.launchCommand as before.
const launchOf = (cfg, launch) => ({ kind: (launch && launch.kind) || 'claude', command: (launch && launch.command) || cfg.launchCommand, note: (launch && launch.note) || null, short: (launch && launch.short) || 'Claude' });
const chosen = (l) => ({ assistant: l.kind, ...(l.note ? { assistantNote: l.note } : {}) });

// Opens a NEW workspace and returns its UUID (cmux prints only the ref, and
// refs can move, so it is resolved at once).
//
// `command` is never cmux's --command, which only types it into the new
// tab's shell at once, before the shell's startup files may have asked
// something (2026-11-15): the workspace opens with its shell, and the line
// is typed into its first tab once that shows a quiet prompt
// (server/launch.mjs). A screen that asks something gets nothing typed, and
// the workspace is still returned with `error` saying so.
async function openWorkspace({ name, cwd, command, focus }) {
  const r = await cmux.newWorkspace({ name, cwd, focus });
  if (!r.ok) return { ok: false, error: 'cmux did not open a workspace: ' + (r.err || r.out || 'no answer') };
  const ref = (r.out.match(/workspace:\d+/) || [])[0];
  for (let i = 0; i < 10; i++) {
    const all = await cmux.listWorkspaces();
    const ws = all.find((w) => w.ref === ref && (w.title === name || !name)) || all.find((w) => w.ref === ref);
    if (ws) {
      const first = (ws.surfaces || []).find((x) => !x.type || x.type === 'terminal');
      if (!command) return { ok: true, workspaceId: ws.id, workspaceRef: ws.ref };
      if (!first) return { ok: true, workspaceId: ws.id, workspaceRef: ws.ref, typed: false, error: `cmux opened ${ws.ref} with no terminal tab, so nothing was typed. Run this there: ${command}` };
      const t = await term.typeWhenReady({ kind: 'cmux', workspaceId: ws.id, surfaceId: first.id }, command);
      return { ok: true, workspaceId: ws.id, workspaceRef: ws.ref, typed: t.ok, ...(t.ok ? {} : { error: `cmux opened ${ws.ref}, but ${t.err}. Run this there: ${command}` }) };
    }
    await new Promise((res) => setTimeout(res, 250));
  }
  return { ok: false, error: `cmux opened ${ref || 'a workspace'} but it did not show in its tree.` };
}

// A shell word for a typed command: single quotes, a quote inside closed,
// escaped and reopened. (The iTerm2 tab runs a login shell; nothing here
// passes through cmux's --command, so a backslash is fine.)
export function shellWord(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}

// iTerm2 mode: a NEW tab (in the window of `near`, a session of the
// project, when it is open, else iTerm2's current window, else a new
// window). Rex mode: a NEW tab in the Rex session of `near` when it is
// open, else a NEW Rex session named after the project (`label`). Ravenry
// mode: a new pane. The assistant (`command` with `args`) is the tab's own
// program in the folder, or typed there once its shell shows a quiet prompt
// (server/launch.mjs startInTab; `paths` says where to find it). `project` is the
// id of the project it is started for, kept (server/startedfor.mjs). Returns
// { ok, surfaceId, surfaceRef, where, place } or { ok: false, error,
// command }.
async function openBoardTab({ project, cwd, command, args = [], near = null, label = null, paths = [] }) {
  const kind = term.BOARD;
  const name = term.nameOf(kind);
  const made = await term.startInTab({ kind, open: { near, label, project }, cwd, command, args, paths });
  if (!made.ok) return { ok: false, command: made.command, error: made.opened ? `the new ${name} tab opened, but ${made.err}. Run this there: ${made.command}` : `${name} did not open a tab: ` + (made.err || 'no answer') };
  return { ok: true, surfaceId: made.surfaceId, surfaceRef: made.surfaceRef, where: name, place: made.surfaceRef === 'Rex session' ? 'Rex session' : `${name} tab` };
}

function gitInit(dir) {
  execFileSync('git', ['init', '-q', dir], { timeout: 8000 });
}

// ------------------------------------------------------------ Existing folder
// New project can start in a folder that is already there: one the board
// knows (another project's), or one Finder's own dialog returned. Only a
// real directory inside the home folder is accepted, symlinks resolved, and
// never the home folder itself, ~/Library, the board's own data folder or a
// system path.

const realOr = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const inside = (child, parent) => child === parent || child.startsWith(parent.endsWith(path.sep) ? parent : parent + path.sep);
const SYSTEM = ['/System', '/Library', '/Applications', '/usr', '/bin', '/sbin', '/etc', '/var', '/private', '/tmp', '/opt', '/cores', '/dev', '/Volumes', '/Network'];

export function checkExistingFolder(input, { home = HOME, dataHome = RAVENRY_HOME } = {}) {
  let raw = String(input ?? '').trim();
  if (!raw) return { ok: false, error: 'Pick a folder first.' };
  if (raw === '~' || raw.startsWith('~/')) raw = path.join(home, raw.slice(1));
  if (!path.isAbsolute(raw)) return { ok: false, error: `${raw} is not a full path to a folder.` };
  let real;
  try { real = fs.realpathSync(raw); } catch { return { ok: false, error: `${short(raw)} is not there.` }; }
  let st;
  try { st = fs.statSync(real); } catch { return { ok: false, error: `${short(raw)} is not there.` }; }
  if (!st.isDirectory()) return { ok: false, error: `${short(raw)} is a file, not a folder.` };
  const h = realOr(home);
  if (real === h) return { ok: false, error: 'The home folder itself cannot be a project folder. Pick a folder inside it.' };
  if (!inside(real, h)) return { ok: false, error: `${short(raw)} is outside your home folder, so the board will not start a project there.` };
  if (inside(real, path.join(h, 'Library'))) return { ok: false, error: '~/Library holds the Mac\'s own app data, so the board will not start a project there.' };
  for (const d of [dataHome, path.join(home, '.ravenry'), path.join(home, '.mission-control')]) {
    if (d && inside(real, realOr(d))) return { ok: false, error: `${short(realOr(d))} is the board's own data folder, so it cannot hold a project.` };
  }
  // The home folder is never under a system path on a normal Mac; this only
  // matters when it is (a test home in /tmp is checked against the test home).
  if (SYSTEM.some((s) => inside(real, s) && !inside(h, s))) return { ok: false, error: `${short(raw)} is a system folder, so the board will not start a project there.` };
  return { ok: true, folder: real };
}

// The registered folder that is the same directory as `real`, written the
// way the registry already writes it, so sharing is seen by every module
// that compares folders as strings.
function registeredSpelling(projects, real) {
  const hit = projects.find((p) => p.folder && realOr(p.folder) === real);
  return hit ? hit.folder : real;
}

// One row of the Existing list: the folder, the projects using it, and
// whether a BRIEF.md is there already (then a new project writes its own
// BRIEF-<id>.md, like a shared folder).
export function folderEntry(folder, projects, extra = {}) {
  const real = realOr(folder);
  const users = projects.filter((p) => !p.hidden && p.folder && realOr(p.folder) === real);
  return { folder: registeredSpelling(projects, real), short: short(folder), name: path.basename(folder) || folder, parent: short(path.dirname(folder)), projects: users.map((p) => p.name), hasBrief: fs.existsSync(path.join(real, 'BRIEF.md')), ...extra };
}

// The folders the board knows: registered projects' folders that are still
// on disk, deduplicated, most recently active first (`lastActive(project)`
// gives an ISO time or ''). `ids` lets the page name the brief it will write.
export function knownFolders(reg, lastActive = () => '') {
  const projects = (reg && reg.projects) || [];
  const by = new Map();
  for (const p of projects) {
    if (p.hidden || !p.folder) continue;
    const real = realOr(p.folder);
    const t = lastActive(p) || '';
    const e = by.get(real);
    if (e) { if (t > e.t) e.t = t; continue; }
    by.set(real, { folder: p.folder, t });
  }
  const out = [];
  for (const [real, e] of by) {
    try { if (!fs.statSync(real).isDirectory()) continue; } catch { continue; }
    out.push({ ...folderEntry(e.folder, projects), t: e.t });
  }
  out.sort((a, b) => (b.t > a.t ? 1 : b.t < a.t ? -1 : a.name.localeCompare(b.name)));
  return { folders: out.map(({ t, ...rest }) => rest), ids: projects.map((p) => p.id) };
}

// Finder's own folder dialog, through osascript, on the Mac's screen. It
// blocks until the user answers, so it runs as a child process (the server
// keeps answering) with a timeout, and only one can be open at a time.
// Its answer goes to a file, not a pipe: with the server busy in a sync git
// call when the dialog closed, a pipe's last bytes were seen to go missing,
// which read as a cancel. MC_CHOOSE_FOLDER_COMMAND (JSON argv) replaces
// osascript in tests.
// `purpose` picks the dialog's prompt from a fixed list (never page text):
// the project's folder (Existing), the folder new projects go in (Settings,
// first run), or the parent of this one project's new folder (Change for
// this one).
const CHOOSE_PROMPTS = {
  project: 'Pick the project folder',
  root: 'Pick the folder new projects go in',
  parent: 'Pick the folder to make this project\'s folder in',
};
let choosing = null;
export function chooseFolder({ purpose = 'project', timeoutMs = Number(process.env.MC_CHOOSE_FOLDER_TIMEOUT_MS) || 5 * 60 * 1000 } = {}) {
  if (choosing) return Promise.resolve({ ok: false, status: 409, error: 'The Finder dialog is already open on the Mac.' });
  const prompt = CHOOSE_PROMPTS[purpose] || CHOOSE_PROMPTS.project;
  const argv = process.env.MC_CHOOSE_FOLDER_COMMAND ? JSON.parse(process.env.MC_CHOOSE_FOLDER_COMMAND) : ['osascript', '-e', `POSIX path of (choose folder with prompt "${prompt}")`];
  choosing = new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ravenry-choose-'));
    const outFile = path.join(dir, 'out');
    const errFile = path.join(dir, 'err');
    const outFd = fs.openSync(outFile, 'w');
    const errFd = fs.openSync(errFile, 'w');
    let killed = false;
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fs.rmSync(dir, { recursive: true, force: true });
      resolve(r);
    };
    const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
    const [cmd, ...args] = argv;
    let child;
    try {
      child = spawn(cmd, args, { stdio: ['ignore', outFd, errFd] });
    } finally {
      fs.closeSync(outFd);
      fs.closeSync(errFd);
    }
    const timer = setTimeout(() => { killed = true; try { child.kill('SIGKILL'); } catch { /* gone */ } }, timeoutMs);
    child.on('error', (e) => finish({ ok: false, status: 500, error: `Finder's folder dialog did not open: ${e.message}` }));
    child.on('exit', (code, signal) => {
      const out = read(outFile);
      const err = read(errFile);
      // A busy server can run the timer after the dialog already answered:
      // only a dialog the board really killed counts as timed out.
      if (killed && signal) return finish({ ok: false, status: 504, error: 'The Finder dialog was open too long, so the board closed it.' });
      if (code !== 0) {
        if (/-128|User canceled/i.test(err)) return finish({ ok: true, cancelled: true });
        return finish({ ok: false, status: 500, error: `Finder's folder dialog did not open: ${(err.trim().split('\n').pop() || 'exit ' + code).slice(0, 200)}` });
      }
      const p = out.trim().replace(/\/+$/, '');
      finish(p ? { ok: true, path: p } : { ok: true, cancelled: true });
    });
  }).finally(() => { choosing = null; });
  return choosing;
}

// The names in `dir` already taken by a folder with files in it, for New
// folder's hint (the server still refuses them).
export function takenIn(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name)
      .filter((n) => { try { return fs.readdirSync(path.join(dir, n)).some((f) => f !== '.DS_Store'); } catch { return false; } })
      .map((n) => ({ name: n, hasBrief: fs.existsSync(path.join(dir, n, 'BRIEF.md')) }));
  } catch { return []; }
}

// ------------------------------------------------------------ New project

// The project a New project would only repeat: in that folder of this Mac
// already, under that name (case and spaces ignored). One on the board first,
// then a hidden one. Another name in a shared folder is a project of its own.
const sameName = (s) => oneLine(s).toLowerCase().replace(/\s+/g, '');
export function sameProject(projects, real, name) {
  const all = projects.filter((p) => !p.machine && p.folder && realOr(p.folder) === real && sameName(p.name) === sameName(name));
  return all.find((p) => !p.hidden) || all[0] || null;
}

// New project on a project that is there already: no second entry and no
// second brief (2026-12-22: the twin took the name, the session went to the
// first). The session starts in it, on its brief, with what the form says; a
// hidden one comes back on the board first. The message says so.
async function startInSame(twin, form, { cfg, settings, reserve, L, adopt, paths, open, made }) {
  const id = twin.id;
  let reg = null;
  if (twin.hidden) reg = registry.update((r) => { const p = r.projects.find((x) => x.id === id); if (p) delete p.hidden; });
  const project = { ...twin, hidden: undefined };
  const where = sayFolder(project.folder, project.machine);
  const used = twin.hidden ? `${project.name} was a project in ${where} already, hidden: it is back on the board and used here, no second one was made.` : `${project.name} is a project in ${where} already, so it is used and no second one was made.`;
  const out = { id, already: true, folder: where, gitInit: made, ...chosen(L) };
  if (adopt) {
    const a = registry.addWorkspace(id, String(adopt));
    if (!a.ok) return { ok: false, status: a.status || 500, reg, error: a.error };
    const bp = registry.briefPath(project);
    return { ...out, ok: true, reg: a.reg, brief: bp ? short(bp) : null, adopted: true, message: `${used} The session already running there joined it.` };
  }
  const b = ensureBrief(project);
  if (!b.ok) return { ok: false, status: b.status, reg, error: b.error };
  reg = b.reg || reg;
  const brief = short(b.file);
  if (!open) return { ...out, ok: true, folderAbs: project.folder, reg, brief, message: used };
  const rel = path.relative(project.folder, b.file);
  const asked = [oneLine(form.goal), ...[['Done means', [oneLine(form.doneMeans)]], ['First milestones', lines(form.milestones)], ['Rules', lines(form.rules)]]
    .map(([k, v]) => (v.filter(Boolean).length ? `${k}: ${v.join('; ')}` : ''))].filter(Boolean).join(' ');
  const dl = decisions.promptLine(id);
  const file = rel.startsWith('..') ? b.file : rel;
  // Nothing asked in the form: it goes on from its hand-off; a brief only just started has none, so it looks and asks.
  const first = asked ? `Read ${file} (Hand-off section first), then start on this: ${asked}` : b.started ? firstPrompt(file, { there: true }) : `Read ${file} (Hand-off section first) and continue.`;
  const prompt = `${first}${dl ? ' ' + dl : ''}`;
  const r = await revive(project, { cfg, settings, reserve, prompt, launch: L, paths });
  reg = r.reg || reg;
  const started = b.started ? ` ${b.started}` : '';
  if (!r.ok) return { ...out, ok: true, partial: true, reg, brief, error: `${used}${started} Its session did not start: ${r.error}` };
  return { ...out, ok: true, reg, brief, workspaceRef: r.workspaceRef, surfaceId: r.surfaceId, message: `${used}${started} ${L.short} is reading its brief in a new ${r.where === 'workspace' ? 'workspace' : 'tab'}.` };
}

// `launch` is the assistant the board starts ({ kind, command, note,
// short }); `form.assistant` ('claude' or 'codex'), when given, is kept on
// the project, so its later new sessions start that assistant.
// `adopt`: New project from this folder (docs/design/CodexStage2.dc.html,
// section 1): the id of a cmux workspace no project lists, whose folder is
// the Existing folder. The project lists that workspace and nothing is
// opened: the session already running there joins the project.
// `paths(kind)`: where the assistant's program is looked for
// (server/index.mjs launchPaths, server/launch.mjs program).
// `open: false` (Talk's Make the project, docs/TALK.md): the folder, its brief and the registry entry, as here, and
// nothing opened: no session starts; the piece of work the talk wrote is then recorded in it, not started.
// `form.listAs`: the name the project is listed under when it is not the brief's title (Talk listed its projects by
// their folder's name until 2026-12-13; now every caller lists the name typed).
export async function createProject(form, { cfg, settings, reserve, launch = null, adopt = null, paths = () => [], open = true }) {
  const existing = form.existingFolder != null && String(form.existingFolder).trim() !== '';
  const err = validate(form, { there: existing });
  if (err) return { ok: false, status: 400, error: err };
  if (form.assistant != null && form.assistant !== '' && !registry.ASSISTANT_KINDS.includes(form.assistant)) return { ok: false, status: 400, error: `The assistant must be ${idsSaid()}.` };
  const L = launchOf(cfg, launch);
  const name = oneLine(form.listAs) || oneLine(form.name);
  const slug = registry.slug(name);
  let cur = registry.load() || { projects: [] };
  let folder;
  let made = false;
  // "Change for this one": a new folder made under another parent, for this
  // project only; the projects root in Settings stays as it is.
  let parent = cfg.projectsRoot;
  if (!existing && form.parentFolder != null && String(form.parentFolder).trim() !== '') {
    const chk = checkExistingFolder(form.parentFolder);
    if (!chk.ok) return { ok: false, status: 400, error: chk.error };
    parent = chk.folder;
  }
  if (existing) {
    // An existing folder, picked under Existing: it may hold anything and
    // may be another project's.
    const chk = checkExistingFolder(form.existingFolder);
    if (!chk.ok) return { ok: false, status: 400, error: chk.error };
    folder = registeredSpelling(cur.projects, chk.folder);
  } else {
    folder = path.join(parent, slug);
    if (fs.existsSync(folder)) {
      if (!fs.statSync(folder).isDirectory()) return { ok: false, status: 409, error: `${short(folder)} exists and is a file.` };
      const entries = fs.readdirSync(folder).filter((f) => f !== '.DS_Store');
      if (entries.length && !form.useExisting) return { ok: false, status: 409, code: 'exists', folder: short(folder), error: `${short(folder)} already exists and is not empty. Pick it under Existing to start there.` };
    } else {
      fs.mkdirSync(folder, { recursive: true });
      made = true;
    }
  }
  const real = realOr(folder);
  const twin = sameProject(cur.projects, real, name);
  if (twin) {
    if (made) gitInit(folder);
    return startInSame(twin, form, { cfg, settings, reserve, L, adopt, paths, open, made });
  }
  const sharing = cur.projects.filter((p) => !p.hidden && p.folder && (p.folder === folder || realOr(p.folder) === real));
  const id = registry.uniqueId(cur, name);
  // A folder another project uses, or one that already has a BRIEF.md,
  // gets this project's own BRIEF-<id>.md (its hand-off goes there too).
  const briefRel = sharing.length || (existing && fs.existsSync(path.join(folder, 'BRIEF.md'))) ? `BRIEF-${id}.md` : 'BRIEF.md';
  const briefAbs = path.join(folder, briefRel);
  if (fs.existsSync(briefAbs)) return { ok: false, status: 409, error: `${short(briefAbs)} already exists, so nothing was written.` };
  if (made) gitInit(folder);
  fs.writeFileSync(briefAbs, briefMarkdown(form, { stage: form.stage || 'Start', there: existing }), { flag: 'wx' });
  const entry = { id, name, folder, workspaces: [], brief: briefRel, waitingOn: null, created: new Date().toISOString(), kind: kindOf(form) };
  if (form.ideaId) entry.fromIdea = String(form.ideaId);
  if (registry.ASSISTANT_KINDS.includes(form.assistant)) entry.assistant = form.assistant;
  if (adopt) entry.workspaces = [String(adopt)];
  let reg = registry.update((r) => { r.projects.push(entry); });
  if (adopt) return { ok: true, id, reg, folder: short(folder), brief: short(briefAbs), adopted: true, ...chosen(L), message: `${name} is in ${short(folder)}, with the session already running there. The brief is ${briefRel}.` };
  if (!open) return { ok: true, id, reg, folder: short(folder), folderAbs: folder, brief: short(briefAbs), gitInit: made };
  const prompt = firstPrompt(briefRel, { milestones: lines(form.milestones).length > 0, there: existing });
  if (term.BOARD !== 'cmux') {
    const t = await openBoardTab({ project: id, cwd: folder, command: L.command, args: promptArgs(L.kind, prompt), label: name, paths: paths(L.kind) });
    if (!t.ok) return { ok: true, partial: true, id, reg, folder: short(folder), brief: short(briefAbs), ...chosen(L), error: `Folder and brief are ready, but ${t.error}` };
    return { ok: true, id, reg, folder: short(folder), brief: short(briefAbs), workspaceRef: t.where, surfaceId: t.surfaceId, gitInit: made, ...chosen(L), message: `${name} is in ${short(folder)}. ${L.short} is reading the brief in a new ${t.place}.` };
  }
  const release = reserve(name);
  let ws;
  try {
    ws = await openWorkspace({ name, cwd: folder, command: typedLine({ command: L.command, args: promptArgs(L.kind, prompt) }), focus: settings.focusNewWorkspace === true });
    if (ws.ok) reg = registry.update((r) => { const p = r.projects.find((x) => x.id === id); if (p) p.workspaces = [ws.workspaceId]; });
  } finally {
    release();
  }
  if (!ws.ok) return { ok: true, partial: true, id, reg, folder: short(folder), brief: short(briefAbs), ...chosen(L), error: `Folder and brief are ready, but ${ws.error}` };
  if (ws.error) return { ok: true, partial: true, id, reg, folder: short(folder), brief: short(briefAbs), workspaceRef: ws.workspaceRef, gitInit: made, ...chosen(L), error: `Folder and brief are ready, but ${ws.error}` };
  return { ok: true, id, reg, folder: short(folder), brief: short(briefAbs), workspaceRef: ws.workspaceRef, gitInit: made, ...chosen(L) };
}

// ------------------------------------------------------------ Write the brief

export function writeBrief(project, form) {
  if (!project.folder || !fs.existsSync(project.folder)) return { ok: false, status: 409, error: `${project.name} has no folder on disk to hold a brief.` };
  const err = validate({ ...form, name: form.name || project.name });
  if (err) return { ok: false, status: 400, error: err };
  const cur = registry.load() || { projects: [] };
  const shared = cur.projects.some((p) => p.id !== project.id && p.folder === project.folder && !p.hidden);
  const briefRel = project.brief || (shared ? `BRIEF-${project.id}.md` : 'BRIEF.md');
  const abs = path.isAbsolute(briefRel) ? briefRel : path.join(project.folder, briefRel);
  if (fs.existsSync(abs)) return { ok: false, status: 409, error: `${short(abs)} already exists, so nothing was written.` };
  fs.writeFileSync(abs, briefMarkdown({ ...form, name: form.name || project.name }), { flag: 'wx' });
  const reg = project.brief === briefRel ? null : registry.update((r) => { const p = r.projects.find((x) => x.id === project.id); if (p) p.brief = briefRel; });
  return { ok: true, brief: short(abs), briefRel, reg };
}

// ------------------------------------------------------------ A brief started where one is needed

// A piece of work, a plan, a note or a new session needs the project's brief, and the registry names a file that
// is not there (or names none): Ravenry starts it, then the action goes on. It goes at the registry's path, else
// BRIEF.md in the project's folder (its own BRIEF-<id>.md when another project shares the folder or a BRIEF.md
// is there already, as Write the brief does), else, for a project with no folder, in <RAVENRY_HOME>/briefs/.
// Its shape is the one the reader and the plan writer take (docs/BRIEF-FORMAT.md): the name and the sections a
// plan, a hand-off and a note go in. A file that is there is never written over; nothing else in the folder is
// touched. A folder that is not there, or not writable, is a refusal naming it.
// { ok, file, started: null | "Started X's brief at BRIEF.md.", reg } or { ok: false, status, error }.
export function starterBrief(name) {
  return [`# ${oneLine(name) || 'Project'}`, '', '## Plan', '', '## Hand-off', '', '## Notes', ''].join('\n');
}

export function ensureBrief(project) {
  const have = registry.briefPath(project);
  if (have && fs.existsSync(have)) return { ok: true, file: have, started: null, reg: null };
  if (project.machine) return { ok: false, status: 409, error: `${project.name} is on ${project.machine}: Ravenry writes plans and notes into a brief on this Mac only, for now.` };
  let rel = project.brief || null;
  let abs = have;
  let dir;
  if (rel && path.isAbsolute(rel)) {
    dir = path.dirname(rel);
    // Ravenry's own briefs folder is made when it is not there yet; any other folder must be.
    if (dir === path.join(RAVENRY_HOME, 'briefs')) { try { fs.mkdirSync(dir, { recursive: true }); } catch { /* said below */ } }
  } else if (project.folder) {
    dir = project.folder;
    if (!rel) {
      const cur = registry.load() || { projects: [] };
      const shared = cur.projects.some((p) => p.id !== project.id && p.folder === project.folder && !p.hidden);
      rel = shared || fs.existsSync(path.join(project.folder, 'BRIEF.md')) ? `BRIEF-${project.id}.md` : 'BRIEF.md';
    }
    abs = path.join(project.folder, rel);
  } else {
    // No folder (an idea with no repo): its brief in Ravenry's own folder, as a drafted brief is kept.
    dir = path.join(RAVENRY_HOME, 'briefs');
    abs = path.join(dir, `${project.id}.md`);
    rel = abs;
    try { fs.mkdirSync(dir, { recursive: true }); } catch { /* said below */ }
  }
  const where = path.dirname(abs);
  let isDir = false;
  try { isDir = fs.statSync(where).isDirectory(); } catch { /* not there */ }
  if (!isDir) return { ok: false, status: 409, error: where === dir ? `${project.name}'s folder, ${short(where)}, is not on this Mac, so there is nowhere to start its brief.` : `The folder for ${project.name}'s brief, ${short(where)}, is not there, so its brief was not started.` };
  if (fs.existsSync(abs)) return { ok: true, file: abs, started: null, reg: null };
  try { fs.writeFileSync(abs, starterBrief(project.name), { flag: 'wx' }); } catch (e) {
    if (e.code === 'EEXIST') return { ok: true, file: abs, started: null, reg: null };
    return { ok: false, status: 409, error: `Ravenry cannot write in ${short(where)} (${e.code || e.message}), so ${project.name}'s brief was not started.` };
  }
  const reg = project.brief === rel ? null : registry.update((r) => { const p = r.projects.find((x) => x.id === project.id); if (p) p.brief = rel; });
  const said = project.folder && !path.isAbsolute(rel) ? rel : short(abs);
  return { ok: true, file: abs, started: `Started ${project.name}'s brief at ${said}.`, reg };
}

// ------------------------------------------------------------ Revive

// `prompt` replaces the default one (a plan's start or answer, server/planrun.mjs).
// `firstMessage`: the message box's New session switch
// (docs/design/NewSession.dc.html, D): the user's own words, with file paths
// appended as Send appends them, as the new session's first prompt. They
// reach Claude exactly: shellWord when the line is typed into a new tab's
// shell, and `--` before words that start with a dash. It needs no brief,
// and the project may have a live session already.
// `near`: in iTerm2 mode, a tab of the project's whose window gets the new
// one; in Rex mode, one whose Rex session gets it.
// `launch`: the assistant the new session starts ({ kind, command, note,
// short }, server/assistant.mjs continueChoice: the project's own, else
// startWith, else Claude Code), else cfg.launchCommand.
export async function revive(project, { cfg, settings, reserve, prompt: custom = null, firstMessage = null, near = null, launch = null, paths = () => [] }) {
  const L = launchOf(cfg, launch);
  const fm = firstMessage ? String(firstMessage) : null;
  let bp = registry.briefPath(project);
  // No folder (an idea with no repo): cmux opens the session in the
  // project's workspace, which keeps it on the card; a new iTerm2 or Rex tab would
  // have nothing tying it to the project, so it is not opened.
  if (!project.folder && term.BOARD !== 'cmux') return { ok: false, status: 409, error: `${project.name} has no folder, so there is nowhere to start its session.` };
  // No brief to read: Ravenry starts it (ensureBrief), and the result says so in one line.
  if (!custom && !fm && (!bp || !fs.existsSync(bp))) {
    const b = ensureBrief(project);
    if (!b.ok) return { ok: false, status: b.status, error: b.error };
    bp = b.file;
    if (b.started) {
      const r = await reviveOn(project, bp, { cfg, settings, reserve, custom, fm, near, L, paths });
      return { ...r, reg: r.reg || b.reg, briefStarted: b.started, ...(r.message ? { message: `${b.started} ${r.message}` } : {}), ...(r.ok ? {} : { error: `${r.error} ${b.started}` }) };
    }
  }
  return reviveOn(project, bp, { cfg, settings, reserve, custom, fm, near, L, paths });
}

async function reviveOn(project, bp, { cfg, settings, reserve, custom, fm, near, L, paths }) {
  const rel = project.folder && bp ? path.relative(project.folder, bp) : '..';
  const briefRel = rel.startsWith('..') ? bp : rel;
  // The brief's prompt also points at the user's decisions on record
  // (server/decisions.mjs); a prompt of the person's own stays as written.
  const dl = custom ? '' : decisions.promptLine(project.id);
  const prompt = custom || `Read ${briefRel} (Hand-off section first) and continue.${dl ? ' ' + dl : ''}`;
  // The assistant's words after its command: the person's first message
  // (after `--` when it starts with a dash), else the brief's prompt. Typed
  // into a shell they are one shell word each (shellWord); as a tab's
  // program they are its argv as they are.
  const args = promptArgs(L.kind, fm || prompt);
  const cmd = typedLine({ command: L.command, args });
  if (term.BOARD !== 'cmux') {
    const t = await openBoardTab({ project: project.id, cwd: project.folder, command: L.command, args, near, label: project.name, paths: paths(L.kind) });
    if (!t.ok) return { ok: false, status: 500, command: t.command, error: t.error.charAt(0).toUpperCase() + t.error.slice(1) };
    return { ok: true, where: 'tab', workspaceRef: t.where, surfaceRef: t.surfaceRef, surfaceId: t.surfaceId, command: cmd, ...chosen(L), message: `New ${t.place} for ${project.name}. ${fm ? 'It starts with your first message.' : 'It reads the brief first.'}` };
  }
  const all = await cmux.listWorkspaces();
  const ws = all.find((w) => (project.workspaces || []).includes(w.id));
  if (ws) {
    // A new tab next to the first terminal tab; the old tabs are never touched.
    const first = ws.surfaces.find((s) => s.type === 'terminal');
    // cmux only types a command: once the new tab shows a quiet prompt (server/launch.mjs).
    const made = await term.startInTab({ kind: 'cmux', open: { workspaceId: ws.id, paneId: first ? first.paneId : null, project: project.id }, cwd: project.folder, command: L.command, args, typeCd: false });
    if (!made.ok) return { ok: false, status: 500, command: made.command, error: made.opened ? `The new cmux tab opened, but ${made.err}. Run this there: ${made.command}` : 'cmux did not open a tab: ' + (made.err || 'no answer') };
    return { ok: true, where: 'tab', workspaceRef: ws.ref, workspaceId: ws.id, surfaceRef: made.surfaceRef, surfaceId: made.surfaceId, command: cmd, ...chosen(L) };
  }
  const release = reserve(project.name);
  try {
    const wcmd = cmd;
    const nw = await openWorkspace({ name: project.name, cwd: project.folder, command: wcmd, focus: settings.focusNewWorkspace === true });
    if (!nw.ok) return { ok: false, status: 500, error: nw.error };
    if (nw.error) {
      const reg = registry.update((r) => { const p = r.projects.find((x) => x.id === project.id); if (p) p.workspaces = [...(p.workspaces || []), nw.workspaceId]; });
      return { ok: false, status: 500, reg, command: wcmd, error: nw.error.charAt(0).toUpperCase() + nw.error.slice(1) };
    }
    const reg = registry.update((r) => { const p = r.projects.find((x) => x.id === project.id); if (p) p.workspaces = [...(p.workspaces || []), nw.workspaceId]; });
    return { ok: true, where: 'workspace', workspaceRef: nw.workspaceRef, workspaceId: nw.workspaceId, command: wcmd, reg, ...chosen(L) };
  } finally {
    release();
  }
}
