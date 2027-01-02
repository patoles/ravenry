// Ravenry server: polls cmux (and iTerm2 or Rex while a session runs there)
// every ~2 s through the terminal interface (server/terminal.mjs), or no
// cmux at all when the board runs in iTerm2 mode or Rex mode (term.BOARD), builds one
// snapshot of every project, serves it to the board (SSE), and carries the
// board's answers back into the right Claude surface.

// First: the start-up record (hub.log: phases, stalls; a CPU profile of a
// new version's first 90 s), so it covers every module's own loading too.
import { t as word, strings as sharedStrings } from './strings.mjs';
import * as startlog from './startlog.mjs';
// Before any other module of the hub loads: nothing reads a protected
// folder macOS has not let the board read (server/access.mjs guard).
import './accessguard.mjs';
// Then the hub's PATH: every folder the person's terminal finds programs in
// (server/widenpath.mjs), before any module looks for one.
import './widenpath.mjs';
import * as binpath from './binpath.mjs';
import * as slice from './slice.mjs';
import http from 'node:http';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFile, execFileSync } from 'node:child_process';

import * as term from './terminal.mjs';
import * as access from './access.mjs';
import * as asst from './assistant.mjs';
import * as codexexec from './codexexec.mjs';
import { findTranscript as agyTranscript } from './antigravity.mjs';
import * as assistantsReg from './assistants.mjs';
import { words as regWords } from './assistants.mjs';
import { markEntries, keepPersonTurns, spansGen } from './codespans.mjs';
import { linkEntries, usableLinks } from './screenlinks.mjs';
import * as registry from './registry.mjs';
import { readBrief, appendNote, parseBrief, tickTask, writeBriefSafe } from './brief.mjs';
import { nextParts } from './briefnext.mjs';
import { handoffLine } from './handoffline.mjs';
import { sessionState, eventState, projectState, describe, plain } from './state.mjs';
import * as handoff from './handoff.mjs';
import * as handoffnow from './handoffnow.mjs';
import { decideStop } from './handoffstop.mjs';
import * as startedfor from './startedfor.mjs';
import { startedRules } from './startedrules.mjs';
import { PROJECTS_DIR as CLAUDE_PROJECTS } from './transcript.mjs';
import * as handoffend from './handoffend.mjs';
import * as suggest from './suggestion.mjs';
import { config } from './config.mjs';
import * as create from './create.mjs';
import * as ideas from './ideas.mjs';
import * as rules from './rules.mjs';
import * as repeats from './repeats.mjs';
import * as rulefiles from './rulefiles.mjs';
import { shipView } from './ship.mjs';
import { plansFor, onGitAnswer } from './plans.mjs';
import { ownerOf, repoRoot, isBroadFolder, onFolderScan, forgetRoots } from './folders.mjs';
import * as events from './events.mjs';
import * as sess from './sessions.mjs';
import * as phone from './phone.mjs';
import * as phonetls from './phonetls.mjs';
import * as nearby from './nearby.mjs';
import * as staticFiles from './static.mjs';
import { boardListeners } from './boardlisten.mjs';
import * as push from './push.mjs';
import * as termproxy from './termproxy.mjs';
import * as pictures from './pictures.mjs';
import * as alerts from './alerts.mjs';
import * as desktop from './desktop.mjs';
import * as projectsRoot from './projectsroot.mjs';
import { activePlan, planPages, proofKind, oneLine, derive, talkLine } from './planfmt.mjs';
import * as planner from './planner.mjs';
import * as planrun from './planrun.mjs';
import * as works from './works.mjs';
import * as projectpage from './projectpage.mjs';
import * as deskpages from './deskpages.mjs';
import { codexHome } from './codexrollout.mjs';
import * as sessTopic from './sessiontopic.mjs';
import * as proofs from './proofs.mjs';
import * as checker from './checker.mjs';
import * as workers from './workers.mjs';
import * as planUsage from './planusage.mjs';
import * as checkerRunners from './checkerrunners.mjs';
import * as talk from './talk.mjs';
import * as talks from './talks.mjs';
import * as talkRunners from './talkrunners.mjs';
import * as sendback from './sendback.mjs';
import * as checkdrafts from './checkdrafts.mjs';
import * as sessionnext from './sessionnext.mjs';
import * as awaywork from './awaywork.mjs';
import * as sofar from './sessionsofar.mjs';
import { askOf, isHubLine } from './nowline.mjs';
import { HOME_OVERRIDE, SCRATCH_DATA, repoTmpPaths, inRepoTmp, hubBind, testData } from './home.mjs';
import * as testphone from './testphone.mjs';
import * as tailnet from './tailnet.mjs';
import * as hookinstall from './hookinstall.mjs';
import * as machines from './machines.mjs';
import * as remoteinstall from './remoteinstall.mjs';
import * as checkpoints from './checkpoints.mjs';
import * as terminalanswer from './terminalanswer.mjs';
import * as cardanswer from './cardanswer.mjs';
import * as sendconfirm from './sendconfirm.mjs';
import * as gates from './gates.mjs';
import * as person from './person.mjs';
import * as sessionstart from './sessionstart.mjs';
import * as decisions from './decisions.mjs';
import * as worktrees from './worktrees.mjs';
import { projectFiles } from './filesview.mjs';
import * as reviewview from './reviewview.mjs';
import * as reviews from './reviews.mjs';
import { endedStop } from './bgjobs.mjs';
import { paneRequest, paneInfo, barKeys, typeLine, hasPrograms, recordOf as daemonRecordOf, openTab as rdOpenTab, close as rdClose, localDaemonSince, skipHandoffFor, machineRequest, machineHas, machineAway } from './ravenryd.mjs';
import * as picks from './picks.mjs';
import { drawPage } from './pagepicture.mjs';
import * as pages from './pages.mjs';
import { sayPath } from '../public/homepath.mjs';
import * as homes from './homes.mjs';
import * as places from './places.mjs';
import * as madefiles from './madefiles.mjs';
import * as sidebar from './sidebar.mjs';
import { runsOf, withRun } from './approvedrun.mjs';
import * as chat from './chat.mjs';
import * as sentby from './sentby.mjs';
import * as chatwatch from './chatwatch.mjs';
import * as conversations from './conversations.mjs';
import * as trace from './trace.mjs';
import * as feed from './feed.mjs';
import * as openon from './openon.mjs';
import * as seenCards from './seen.mjs';
import * as cpwords from './cpwords.mjs';
import * as models from './models.mjs';
import * as modellists from './modellists.mjs';
import * as firstlaunch from './firstlaunch.mjs';
import * as phonesess from './phonesessions.mjs';
import * as skills from './skills.mjs';
import * as themeImport from './themeimport.mjs';
import * as onboarding from './onboarding.mjs';
import * as sessionNames from './sessionnames.mjs';
import { openApp } from './openapp.mjs';
import * as launch from './launch.mjs';
import * as sessionenv from './sessionenv.mjs';
import * as restart from './restart.mjs';
import * as programs from './programs.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PUBLIC = path.join(ROOT, 'public');

// The board's own code as it is on disk now (hub/public: each file's name,
// size and time), in every state: an open board that loaded another (the
// Mac updated its hub while a phone, an iPad or a browser kept the page
// open) loads again, so it never runs the older board's code against the
// newer hub (the pickvideo round, 2026-11-16: an iPad opened before 0.1.59
// never showed a card in no project). Read again at most every 3 s.
let boardBuildAt = 0, boardBuildNow = null;
function boardBuild() {
  if (boardBuildNow && Date.now() - boardBuildAt < 3000) return boardBuildNow;
  try {
    const h = crypto.createHash('sha256');
    for (const f of fs.readdirSync(PUBLIC).sort()) { const st = fs.statSync(path.join(PUBLIC, f)); if (st.isFile()) h.update(`${f}\0${st.size}\0${st.mtimeMs}\n`); }
    boardBuildNow = h.digest('base64url').slice(0, 16);
  } catch { /* none: no reload */ }
  boardBuildAt = Date.now();
  return boardBuildNow;
}
const PORT = Number(process.env.PORT || 4600);
// Run by the Mac app's executable as Node (the service), the hub gets the
// relay's RAVENRY_RELAY (NodeRunner.swift); none of what it starts (a
// daemon, a pane's shell) is that relay's child: it is not handed on.
delete process.env.RAVENRY_RELAY;
const TICK_MS = 2000;
const HOME = os.homedir();

// ------------------------------------------------------------ polling state

let reg = registry.load();
// The registry as the board last read it from disk: a hand edit or a restore
// made while the board runs is picked up on the next tick, instead of the
// board carrying the copy it loaded at start (on 2026-11-03 it kept showing
// a test's registry after the real file was restored).
const regMtime = () => { try { return fs.statSync(registry.REGISTRY_PATH).mtimeMs; } catch { return 0; } };
let regSeen = regMtime();
function reloadRegistry() {
  const m = regMtime();
  if (!m || m === regSeen) return;
  const r = registry.load();
  if (r) { reg = r; regSeen = m; }
}
// A real board whose registry names a test's scratch folders says so loudly;
// registry.save() refuses to write such a file into the real data folder.
if (reg && !SCRATCH_DATA) {
  const bad = repoTmpPaths(reg);
  if (bad.length) console.error(`registry: ${registry.REGISTRY_PATH} holds ${bad.length} path(s) inside the repo's .tmp (a test's data), first ${bad[0]}. Restore it from a projects.json.bak-* file; the board will not write it until then.`);
}
let snapshot = { generatedAt: null, cmuxOk: false, error: 'starting', projects: [] };
let snapshotJson = JSON.stringify(snapshot);
let tickNo = 0;
let ticking = false;
let wantTick = false;
const screens = new Map();   // surfaceId -> { text, at, live, okAt, full, prompt, assistant }
// What each tab's prompt holds (Claude Code's suggested reply or typed
// text) is judged by the tab's assistant (server/assistant.mjs, judgeRead),
// which keeps the history of reads per tab.
// The Live screen (docs/design/LiveScreen.dc.html, B): the surfaces a board
// page is showing get 200 lines of scrollback per read; every other surface
// keeps the 40-line read. `text` is always the last 40 lines, so the state
// rules read exactly what they read before.
const LIVE_LINES = 200;
const SCREEN_LINES = 40;
const LIVE_WANT_MS = 10000;
const liveWant = new Map();  // surfaceId -> when a page last asked for it
// Tabs the board just opened for a new session (Revive, New session, a
// plan's words): read every tick until Claude shows in them, so the page
// can move to the new session at once. A plain shell is otherwise read
// every ~10 s, and a tab whose title does not look like Claude yet (Claude
// before it names its tab, Codex, which never does) stayed a shell that
// long.
const OPENING_MS = 60000;
const opening = new Map();   // surfaceId -> until when
function watchOpened(r) {
  if (r && r.ok && r.surfaceId) opening.set(r.surfaceId, Date.now() + OPENING_MS);
}
let liveTrim = { text: null, value: null }; // the last trim, reused for an unchanged screen
// The Live screen's code spans (server/codespans.mjs) come from the session's
// transcript, so the version a page holds covers both: it moves when the
// screen changes or when a Claude text block lands in the transcript.
const liveVers = new Map();   // surfaceId -> { key, ver }
let liveMarked = { key: null, entries: null }; // the last marked trim, reused while neither changed
const bindings = new Map();  // surfaceId -> { value, at, title }
const sidebars = new Map();  // workspaceId -> { value, at }
const clients = new Set();
let markers = new Map();     // sessionId -> hand-off marker
const gitDirty = new Map();  // folder -> { dirty, at, running }
// Ravenry's own hook events (hooks/events.mjs), rescanned every tick.
let ev = { all: new Map(), paneOnly: new Map(), bySurface: new Map(), claimed: new Set(), live: new Set(), cmuxOk: true, tabs: {} };
// Tabs of terminals that list their own (iTerm2, Rex), asked only while some
// session's events or some claude process place a session there:
// kind -> { ok, tabs: Map(id -> tab), error, asked }.
const otherTabs = {};
const targets = new Map();   // cwd|workspace -> { value, at }
const starting = new Set();  // sessionIds whose fresh session is being opened
const reserved = new Map();  // workspace name -> count: being opened by the board, never auto-imported
let shipWaiting = null;      // Ship badge: items waiting on the user in the briefs' Ship sections
let lastShip = null;         // the last Ship view (server/ship.mjs), for the pages' git provider
// Sessions page (docs/SESSIONS.md): every claude process, read once a minute.
let procState = { at: null, procs: [], helpers: 0, error: 'starting' };
const outlivedSaid = new Set();
// Session names (server/sessionnames.mjs): kept after a session ends; the name files' last reads.
const nameStore = sessionNames.load();
// The names a hand-off's card line skips as it skips ids (server/handoffline.mjs).
const knownNames = { has: (w) => nameStore.records.some((r) => r.name === w) };
const nameFiles = new Map();
let procBusy = null;
const extraScreens = new Map(); // surfaceId -> { text, at }: Claude tabs outside the board's projects
let lastWorkspaces = [];
let boardTabs = [];          // this tick's project sessions: { project, s, waitingOn }
// The build in progress: boardTabs becomes it only once the projects are
// built, so a request answered between two of the build's slices (the
// Desk's chat, a live screen) reads the last whole set, never a half-built
// one (2026-11-28: the Desk's chat answered 404 while a tick ran).
let tabsNext = [];
// The approved commands running now (server/approvedrun.mjs runsOf), by the tab of the session that asked: read once a tick.
let approvedRuns = new Map();
let sessRows = [];           // the Sessions page rows, with what a close needs
let closing = false;
const reopening = new Set();
// Continue in Ravenry (POST /api/sessions/resume): sessionIds being resumed,
// and the pane each was resumed in (sessionId -> { at, surfaceId, pane }).
const resumeBusy = new Set();
const resumed = new Map();
// Resume after a restart (server/restart.mjs, SESS-053): the running
// sessions' file and the card's offer; the card's sessions waiting their
// turn (in order), the one resuming now, and the grid to start them at.
const restartKeep = restart.keeper();
const restartQueue = [];
let restartBusy = null;
let restartGrid = {};
// Move here / Keep it in <terminal> (POST /api/sessions/move): a move asked
// while the assistant was mid-turn, done by the tick once the turn ends
// (sessionId -> { body, since, name }), and the last move done for each
// session, shown for a minute (sessionId -> { at, keep, ended, surfaceId }).
const moves = new Map();
const movedLast = new Map();
// The hook pids of sessions in a terminal outside Ravenry that still run,
// asked each tick (server/sessions.mjs alivePids); null before the first.
let outsideAlive = null;
// sessionId -> { pane, pid }: the claude or codex processes that run in a
// ravenryd pane here, by the session each holds (the last process list).
let paneHolders = new Map();
const seenPanes = new Set(); // ravenryd panes listed so far
let procsSoon = null;
let lastResult = null;       // the last close, shown on the page for a while
let picBudget = 0;           // project pictures worked out this tick (server/pictures.mjs)
let loose = [];              // this tick's cards for sessions no project holds, in a too-broad folder
let progRecs = [];           // this tick's programs shown (server/programs.mjs), each with its `owner` project id or null
let unowned = [];            // this tick's cmux workspaces no project lists ("Not in a project")

// Whether this copy's hooks are in ~/.claude/settings.json ('ok', 'missing',
// 'partial', 'stale', or null when the file cannot be read), read at most
// once a minute. Without them the board sees sessions only through cmux, so
// the empty board says to run `ravenry setup`.
let hooksSeen = { at: 0, state: null };
function hooksState() {
  if (Date.now() - hooksSeen.at < 60000) return hooksSeen.state;
  let state = null;
  try { state = hookinstall.status(hookinstall.readSettings().json).state; } catch { /* unreadable: say nothing */ }
  hooksSeen = { at: Date.now(), state };
  return state;
}

function cfg() {
  const c = config(reg ? reg.settings : {}, reg ? reg.projects : []);
  // Where new projects go: MC_PROJECTS_ROOT, the setting, the folder most
  // projects share, else the first-run suggestion (server/projectsroot.mjs).
  c.projectsRoot = projectsRoot.resolve(reg).path;
  // Plans and Ideas run on the assistant new sessions start with
  // (server/assistant.mjs printWith): `claude -p` as before, or `codex exec`.
  c.printAssistant = asst.printWith(reg ? reg.settings : {});
  c.printSettings = reg ? reg.settings : {};
  return c;
}

// ------------------------------------------------------------ which assistant starts
// docs/ASSISTANTS.md, "Starting sessions".

// What a launch runs for a choice (asst.startChoice, continueChoice).
// With a project, its remembered model for that assistant (New session's
// Model, server/models.mjs) goes on the command: `--model` or `-m`.
function launchFor(choice, project = null, model = undefined) {
  const settings = reg ? reg.settings : {};
  // A session of an assistant whose models its own program lists: the
  // list for its chip's label and the menus, read now if it is old.
  if (asst.listsModels(choice.kind)) asst.askModels(choice.kind).catch(() => {});
  const m = model !== undefined ? model : models.projectModel(project, choice.kind);
  return { kind: choice.kind, command: models.withModel(asst.startCommand(choice.kind, settings), choice.kind, m), note: choice.note, short: asst.of(choice.kind).SHORT, model: m || null };
}

// The PATH a session pane starts an assistant with (server/sessionstart.mjs
// binPath): the folder its binary is in, first, then every folder the
// person's terminal finds programs in (server/binpath.mjs runPath: the
// login shell's PATH, the board's, the installers' and version managers'
// folders), cmux's shims left out; or null when it is not here.
function assistantPath(name) {
  const bin = binpath.findIn(name, { skip: (p) => /\/cmux-cli-shims(\/|$)/.test(p) });
  return bin ? launch.cleanPath(binpath.runPath(bin)) : null;
}

// A new session for a project (Revive, New session, a plan's start): its
// own assistant, else startWith, else Claude Code, never its newest
// session's. A hand-off's fresh session keeps the assistant of the session
// it hands off from instead (the hand-off, below).
const continueLaunch = (project) => launchFor(asst.continueChoice(reg ? reg.settings : {}, project), project);

// The Settings view of it: what is set, what runs, what is installed.
function assistantsView() {
  const settings = reg ? reg.settings : {};
  const set = registry.assistantSettings(settings);
  const ch = asst.startChoice(settings);
  // list: every registered assistant (server/assistants.mjs), in order, for
  // the clients to draw (the switches, New session, the tags).
  return { ...set, starts: ch.kind, installed: ch.installed, fallback: ch.fallback, note: ch.note, print: asst.printWith(settings), codex: ch.installed.codex ? asst.codexModel(settings) : null, list: asst.views() };
}

// New session's Model menus (server/models.mjs startMenus): the models the
// sessions the board reads have named, the ones projects remember, and
// Codex's config.toml model as its default. OpenCode's and Antigravity
// CLI's lists are the ones their programs gave last: the tick never runs
// them (askModels does, when the person needs a list).
function startModels() {
  const seen = [];
  // Each with its assistant, so a model goes only to the menu of the
  // assistant that ran it (Antigravity CLI also runs claude-sonnet-4-6).
  for (const p of snapshot.projects || []) for (const x of p.sessions || []) if (x.model) seen.push({ id: x.model, kind: x.assistant || 'claude' });
  const picked = [];
  for (const p of (reg && reg.projects) || []) for (const k of registry.ASSISTANT_KINDS) { const m = models.projectModel(p, k); if (m) picked.push({ id: m, kind: k }); }
  let codexDefault = null;
  try { codexDefault = asst.codexModel(reg ? reg.settings : {}).configured || null; } catch { /* no Codex */ }
  let opencodeModels = [];
  try { opencodeModels = asst.opencodeModels(); } catch { /* no OpenCode */ }
  let antigravityModels = [];
  try { antigravityModels = asst.antigravityModels(); } catch { /* no Antigravity CLI */ }
  return models.startMenus({ seen, codexDefault, picked, opencodeModels, antigravityModels });
}

// The person needs the Model menus of these assistants (New session, the
// board's Model menu): each whose models its own program lists reads them
// again when its list is old (server/modellists.mjs). The answer waits for
// a run on its way at most `ms`, and only for an assistant with no list yet
// (`always`: for any), so a first open shows the list as soon as it comes.
async function askModels(kinds, { ms = 4000, always = false } = {}) {
  const want = kinds.filter((k) => asst.listsModels(k));
  const runs = want.map((k) => asst.askModels(k).catch(() => []));
  const empty = want.some((k) => !asst.cachedModels(k).length);
  if (runs.length && (always || empty)) await modellists.within(Promise.all(runs), ms, null);
}

// While the board opens a workspace for a project, the tick must not import
// that workspace as a project of its own.
function reserve(name) {
  reserved.set(name, (reserved.get(name) || 0) + 1);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    // Keep it a moment longer: the registry entry lands right after.
    setTimeout(() => { const n = (reserved.get(name) || 1) - 1; if (n > 0) reserved.set(name, n); else reserved.delete(name); }, 4000);
  };
}

// The home folder of each machine, "" for this one, from what each remote
// ravenryd says in hello: clients say a machine's folders against its own
// home (public/homepath.mjs), and so do the phone's alerts.
function homesNow() {
  const out = { '': HOME };
  for (const m of machines.connected()) {
    const h = m.c && m.c.hello && m.c.hello.daemon && m.c.hello.daemon.home;
    if (h && !out[m.name]) out[m.name] = h;
  }
  homes.setHomes(out);
  return out;
}

function short(p) {
  return sayPath(p, HOME);
}

async function refreshSidebars(workspaces, force) {
  const due = workspaces.filter((w) => force || !sidebars.has(w.id) || Date.now() - sidebars.get(w.id).at > 6000);
  await term.pool(due, 6, async (w) => { sidebars.set(w.id, { value: await term.cmux.sidebarState(w.id), at: Date.now() }); });
}

function looksLikeClaude(surface, hook) {
  return asst.parseTitle(surface.title, 'claude').claude || !!hook || (bindings.get(surface.id)?.value?.kind === 'claude') || !!screens.get(surface.id)?.live;
}

async function refreshSurfaces(workspaces, hooks) {
  const jobs = [];
  for (const w of workspaces) {
    for (const s of w.surfaces) {
      if (s.type !== 'terminal') continue;
      const hook = hooks.find((h) => h.surfaceId === s.id);
      const b = bindings.get(s.id);
      if (!b || Date.now() - b.at > 30000 || b.title !== s.title) jobs.push(['bind', w, s]);
      const prev = screens.get(s.id);
      // Claude-looking surfaces every tick; plain shells every ~10 s, except
      // a tab just opened for a new session.
      const opened = opening.get(s.id);
      if (opened && (Date.now() > opened || (prev && prev.live))) opening.delete(s.id);
      if (!prev || looksLikeClaude(s, hook) || opening.has(s.id) || Date.now() - prev.at > 10000 || Date.now() - (liveWant.get(s.id) || 0) < LIVE_WANT_MS) jobs.push(['screen', w, s]);
    }
  }
  await term.pool(jobs, 8, async ([kind, w, s]) => {
    if (kind === 'bind') bindings.set(s.id, { value: await term.cmux.resumeBinding(w.id, s.id), at: Date.now(), title: s.title });
    else await readSurface({ kind: 'cmux', workspaceId: w.id, surfaceId: s.id });
  });
}

// One read of a tab's screen (server/terminal.mjs): 200 lines when a page
// shows it, else 40.
async function readSurface(tab) {
  const { surfaceId } = tab;
  const want = Date.now() - (liveWant.get(surfaceId) || 0) < LIVE_WANT_MS;
  const t0 = performance.now();
  const raw = await term.readScreen(tab, want ? LIVE_LINES : SCREEN_LINES);
  const readMs = performance.now() - t0;
  const text = want ? asst.tailLines(raw, SCREEN_LINES) : raw;
  const prev = screens.get(surfaceId);
  const now = Date.now();
  // okAt and full keep the last good read, for the Live screen's freshness;
  // ver changes only when what the Live screen would show changes.
  // The Live screen's read: a Ravenry pane's lines joined where the pane's
  // width cut them, so the reader's width lays them out (a phone's).
  const full = raw != null ? (want ? term.joinedRead(tab) ?? raw : null) : prev ? prev.full : null;
  const src = full ?? (raw != null ? text : prev ? prev.text : null);
  const prevSrc = prev ? prev.full ?? prev.text : undefined;
  // Its hyperlinks (OSC 8), for the Live screen (server/screenlinks.mjs).
  const links = raw != null ? usableLinks(term.readLinks(tab)) : prev ? prev.links : [];
  const linkSig = JSON.stringify(links);
  // Which assistant draws this tab: its session's, when a live session
  // reported from it, else the screen's own (server/assistant.mjs, parseAny;
  // Claude Code's reading first, as before).
  const known = tabAssistant(surfaceId);
  const { kind, screen: parsed } = known ? { kind: known, screen: asst.parseScreen(text, known) } : asst.parseAny(text);
  const prompt = raw != null ? await asst.judgeRead(kind, tab, parsed, now) : prev ? prev.prompt : null;
  screens.set(surfaceId, {
    text, at: now, live: parsed.claudeLive, prompt, assistant: kind,
    okAt: raw != null ? now : prev ? prev.okAt : null,
    full, links, linkSig,
    ver: prev ? (src === prevSrc && linkSig === prev.linkSig ? prev.ver : prev.ver + 1) : 1,
  });
  if (want && process.env.MC_LIVE_LOG === '1') console.log('live read', JSON.stringify({ surfaceId, lines: LIVE_LINES, ms: +readMs.toFixed(1), bytes: raw ? Buffer.byteLength(raw) : 0 }));
}

// A tab's last read, parsed by its assistant, with `draft` holding only
// typed text (Claude Code's suggestion in `suggestion`). Every state rule
// reads its screen through this. `kind`: the assistant its session names,
// when the read was taken as another's (the read's own verdict is then not used).
function judgedScreen(x, kind = null) {
  if (x && kind && asst.kindOf(kind) !== asst.kindOf(x.assistant)) return asst.judgedScreen(kind, { text: x.text, prompt: null });
  return asst.judgedScreen(x ? x.assistant : null, x);
}

// The assistant of the live session that last reported from a tab, or null.
function tabAssistant(surfaceId) {
  if (term.kindOf(surfaceId) === 'cmux') {
    const e = ev.bySurface.get(surfaceId);
    return e && !e.endedAt ? asst.kindOf(e) : null;
  }
  let best = null;
  for (const e of ev.all.values()) {
    if (e.endedAt || !e.terminal || term.tabIdFor(e.terminal, e.terminalId) !== surfaceId) continue;
    if (!best || e.lastEventAt > best.lastEventAt) best = e;
  }
  return best ? asst.kindOf(best) : null;
}

// GET /api/live?surface=<id>[&v=<ver>][&as=text]: the Live screen of one surface,
// trimmed (server/assistant.mjs, trimScreen), with the time of its last good
// read. When the page already has that version, only the time comes back. Asking marks the surface wanted, so the next ticks read 200 lines;
// the first ask reads at once.
// { machine, words } when a surface is a pane on a machine this hub does
// not reach now (down, or its last listing did not answer, or reached
// again a moment ago, its panes not listed yet) and the board has read it
// before; else null.
const LIVE_AWAY_SETTLE_MS = 10000;
function liveAway(surfaceId, listed) {
  if (term.kindOf(surfaceId) !== 'ravenry' || !screens.get(surfaceId)) return null;
  const machine = term.ravenryMachineOf(surfaceId);
  if (!machine) return null;
  const m = machines.status().find((x) => x.name === machine);
  if (!m) return null;
  const up = m.state === 'connected';
  if (up && (listed || (Date.now() - Date.parse(m.since || 0) > LIVE_AWAY_SETTLE_MS && !term.ravenryMachineUnlisted(machine)))) return null;
  return { machine, words: word('mach.liveAway', { machine }) };
}

// A pane on a machine the hub has lost (a sleep, a network change; MACH-011)
// is not closed: its last read stays, with `away` saying so, until the
// machine is reached again (server/machines.mjs dials it by itself) and
// its panes are listed again.
// asText: the phone's Live screen page (docs/PHONE.md, "Live screen on the
// phone") draws the read's own lines, wrapped to the phone, so it gets them
// as `text` (the same read the entries come from), without the entries.
async function liveScreen(surfaceId, ver, asText = false) {
  const tab = tabOf(surfaceId);
  const away = liveAway(surfaceId, !!tab && !tab.away);
  if (!tab && !away) return { status: 404, body: { error: `That tab is not open in ${term.nameOf(term.kindOf(surfaceId))}.` } };
  const first = Date.now() - (liveWant.get(surfaceId) || 0) >= LIVE_WANT_MS || !screens.get(surfaceId)?.full;
  liveWant.set(surfaceId, Date.now());
  if (first && tab && !away) await readSurface(tab);
  const x = screens.get(surfaceId);
  const now = Date.now();
  if (!x || x.okAt == null) return { status: 200, body: { ok: true, surfaceId, at: null, now, live: false, entries: [], status: null, ...(away ? { away } : {}) } };
  const bt = boardTabs.find((b) => b.s.surfaceId === surfaceId);
  // Code spans come from a Claude Code transcript's text (server/codespans.mjs).
  const tp = (bt && asst.supports(bt.s.assistant, 'codeSpans') && bt.s.transcript && bt.s.transcript.path) || null;
  const vkey = `${x.ver}\u0000${tp}\u0000${spansGen(tp)}`;
  let lvv = liveVers.get(surfaceId);
  if (!lvv || lvv.key !== vkey) { lvv = { key: vkey, ver: lvv ? lvv.ver + 1 : 1 }; liveVers.set(surfaceId, lvv); }
  if (ver && Number(ver) === lvv.ver) return { status: 200, body: { ok: true, surfaceId, at: x.okAt, now, ver: lvv.ver, same: true, ...(away ? { away } : {}) } };
  const src = x.full ?? x.text;
  // With the pane's hyperlinks (OSC 8, server/screenlinks.mjs): the phone opens a web one and copies a file's path (TERM-021).
  if (asText) return { status: 200, body: { ok: true, surfaceId, at: x.okAt, now, ver: lvv.ver, text: src || '', links: usableLinks(x.links).map((k) => ({ t: k.t, u: k.u, line: k.line || '' })), ...(away ? { away } : {}) } };
  const t0 = performance.now();
  if (liveTrim.text !== src || liveTrim.kind !== x.assistant) liveTrim = { text: src, kind: x.assistant, value: asst.trimScreen(src, x.assistant) };
  const mkey = vkey + '\u0000' + surfaceId;
  // The person's messages the terminal lost come back from the transcript
  // (server/codespans.mjs, keepPersonTurns).
  // The pane's hyperlinks (OSC 8) on the lines that show them (server/screenlinks.mjs).
  if (liveMarked.key !== mkey || liveMarked.src !== src || liveMarked.linkSig !== x.linkSig) liveMarked = { key: mkey, src, linkSig: x.linkSig, entries: linkEntries(keepPersonTurns(markEntries(liveTrim.value.entries, tp), tp), x.links) };
  const trimMs = performance.now() - t0;
  const body = { ok: true, surfaceId, at: x.okAt, now, ver: lvv.ver, lines: src ? src.split('\n').length - 1 : 0, ...liveTrim.value, entries: liveMarked.entries, ...(away ? { away } : {}) };
  if (process.env.MC_LIVE_LOG === '1') console.log('live trim', JSON.stringify({ surfaceId, ms: +trimMs.toFixed(2), entries: body.entries.length }));
  return { status: 200, body };
}

// Which session of assistant `kind` lives in a surface, and how we know.
function mapSession(surface, hook, binding, folder, taken, kind = 'claude') {
  if (hook && hook.agent === asst.cmuxAgent(kind) && hook.sessionId) {
    const p = hook.transcriptPath && fs.existsSync(hook.transcriptPath) ? hook.transcriptPath : asst.findTranscript(kind, hook.sessionId, hook.cwd);
    return { sessionId: hook.sessionId, path: p, method: 'cmux hook record', cwd: hook.cwd };
  }
  if (binding && binding.kind === asst.cmuxAgent(kind) && binding.sessionId) {
    return { sessionId: binding.sessionId, path: asst.findTranscript(kind, binding.sessionId, binding.cwd), method: 'cmux resume binding', cwd: binding.cwd };
  }
  const g = eventsInFolder(folder, taken, kind);
  if (g) return { sessionId: g.sessionId, path: transcriptOf(g), method: 'hook events in the same folder (guess)', cwd: g.cwd };
  const n = asst.newestTranscriptFor(kind, folder, taken);
  if (n) return { sessionId: n.sessionId, path: n.path, method: 'newest transcript in the folder (guess)', cwd: folder };
  return null;
}

// A session that wrote its hand-off and stopped is done: its "hand-off
// written" line is not a hand-back to the user, and the fresh session
// carries on. One that writes its hand-off and goes on working (or asks,
// or has a draft) keeps its state, and its row (2026-11-08: a session that
// had written a hand-off and was working showed nowhere in the sidebar).
function handedState(st, marker) {
  // One whose turn is over but for a command left running wrote it all the same: the fresh session carries on.
  const left = st.state === 'working' && st.waits && st.waits.shells;
  if (!marker || !(marker.state === 'written' || marker.state === 'resumed') || (['working', 'dialog', 'draft', 'none'].includes(st.state) && !left)) return st;
  return { state: 'handed', since: marker.writtenAt || st.since, reasons: [...(st.reasons || []), 'wrote its hand-off; a fresh session carries on'] };
}

// A session resumed after the restart that had stopped mid-turn waits for
// the person in Needs you, "Stopped mid-turn by the restart. Tell it to go
// on.", until they write to it (its next prompt, by its events or its
// transcript), SESS-053.
function restartWaits(st, sid, e, t) {
  const at = sid ? restartKeep.midTurnSince(sid) : null;
  if (!at) return st;
  const wrote = [e && e.lastPromptAt, t && t.lastPersonPromptAt, t && t.lastQueuedAt].some((x) => x && Date.parse(x) > Date.parse(at));
  if (wrote) { restartKeep.midTurnDone(sid); return st; }
  if (['dialog', 'asked', 'draft'].includes(st.state)) return st;
  return { state: 'handback', since: at, reasons: [...(st.reasons || []), 'stopped mid-turn by the restart'], source: st.source || 'events', say: word('restart.needsYou'), sayLong: word('restart.needsYouLong') };
}

// The transcript a hook event names, else the one found by session id.
function transcriptOf(e) {
  if (e.anon) return null; // a pane session with no session id yet (paneSessions)
  // On another machine: its mirror, followed through that machine's daemon
  // (server/places.mjs), never a file of the same path on this disk.
  if (e.machine) return e.transcriptPath ? places.transcript(e.machine, e.transcriptPath, { hot: !e.endedAt && ((e.last && e.last.event !== 'Stop') || Date.now() - Date.parse(e.lastEventAt || 0) < 120000) }) : null;
  if (e.transcriptPath && fs.existsSync(e.transcriptPath)) return e.transcriptPath;
  return asst.findTranscript(asst.kindOf(e), e.sessionId, e.cwd);
}

// The terminal a session's events place it in: what the hook recorded,
// else cmux when they name a cmux surface (hooks older than `terminal`).
const termOf = (e) => (e ? e.terminal || (e.surfaceId ? 'cmux' : null) : null);

// The board's id of the tab a session's events name, in a terminal the board
// lists itself (iTerm2, Rex, Ravenry, and cmux in Ravenry mode), or null.
function otherTabId(e) {
  const kind = termOf(e);
  if (!kind || !term.OTHER_KINDS.includes(kind)) return null;
  return term.tabIdFor(kind, kind === 'cmux' ? e.surfaceId : e.terminalId);
}

// The open tab of a session its events place in a terminal other than the
// board's cmux (iTerm2, Rex; cmux in Ravenry mode): { id: 'iterm:<UUID>',
// 'rex:<uuid>' or cmux's surface UUID, title, ... }, or null.
function otherTab(e) {
  const id = otherTabId(e);
  const o = id ? otherTabs[termOf(e)] : null;
  return id && o && o.tabs.has(id) ? o.tabs.get(id) : null;
}

// cmux in its default mode lets only programs it started use its socket,
// and launchd, not cmux, starts the app's hub (server/cmux.mjs, DENIED).
const CMUX_DENIED = 'cmux shows its tabs only to programs it started, so Ravenry cannot read this screen (cmux Settings > Automation can allow it).';

// Why the board cannot act on a session it shows from its events only:
// the full reason (the Live screen) and a short one (the composer).
function cannotFor(kind) {
  if (kind === 'cmux' && term.CMUX_OUTSIDE) {
    const o = otherTabs.cmux;
    if (o && !o.ok) return o.denied ? { why: CMUX_DENIED, short: term.cannotType('cmux') } : { why: `Ravenry could not reach cmux: ${String(o.error).replace(/\.?$/, '.')} Until it can, it shows what this session's hook events say.`, short: term.cannotType('cmux') };
    return { why: term.cannotDrive('cmux', { open: false }), short: term.cannotType('cmux') };
  }
  if (kind === 'cmux' && !term.canDrive('cmux')) return { why: term.cannotDrive(kind), short: term.cannotType(kind) };
  if (kind === 'cmux') return { why: "cmux is not answering, so the board only shows what this session's hook events say.", short: 'cmux is not answering, so the board cannot type into this session.' };
  const o = otherTabs[kind];
  if (o && !o.ok) return { why: `The board could not reach ${term.nameOf(kind)}: ${String(o.error).replace(/\.?$/, '.')} Until it can, it only shows what this session's hook events say.`, short: `The board cannot reach ${term.nameOf(kind)} now, so it cannot type into this session.` };
  return { why: term.cannotDrive(kind, { open: false }), short: term.cannotType(kind, { open: false }) };
}

// The tab a board surface id names now, as the terminal interface takes it,
// or null: a cmux surface in the last listing, or an open iTerm2 session or Rex pane.
function tabOf(surfaceId, workspaces = lastWorkspaces) {
  const kind = term.kindOf(surfaceId);
  if (kind === 'cmux') {
    const ws = workspaces.find((w) => w.surfaces.some((x) => x.id === surfaceId));
    if (ws) return { kind, workspaceId: ws.id, surfaceId };
    const t = term.CMUX_OUTSIDE && otherTabs.cmux ? otherTabs.cmux.tabs.get(surfaceId) : null;
    return t ? { kind, workspaceId: t.workspaceId, surfaceId, title: t.title } : null;
  }
  const o = otherTabs[kind];
  return o && o.tabs.has(surfaceId) ? { kind, surfaceId, title: o.tabs.get(surfaceId).title, ...(o.tabs.get(surfaceId).away ? { away: true } : {}) } : null;
}

// A fresh look at one non-cmux tab, right before a write: the terminal is
// asked again, never the tick's cached list.
async function freshTab(surfaceId) {
  const kind = term.kindOf(surfaceId);
  if (kind === 'cmux' && !term.CMUX_OUTSIDE) return tabOf(surfaceId, await term.cmux.listWorkspaces());
  const list = await term.listTabs(kind);
  const t = list.find((x) => x.id === surfaceId);
  return t ? { kind, surfaceId, title: t.title, sessionId: t.sessionId || null, ...(t.workspaceId ? { workspaceId: t.workspaceId } : {}) } : null;
}

// Lists iTerm2's and Rex's tabs, each only while a session needs it: a
// session in the events that has not ended (seen in the last week) placed
// there, or a claude process whose environment names a tab there
// (ITERM_SESSION_ID, REX_BLOCK). So a Mac without iTerm2 or Rex never runs
// osascript or rex for them. Then reads the screen of every open tab such
// a session reports from.
const PROC_TAB = { iterm: 'itermId', rex: 'rexId', ravenry: 'ravenryId', cmux: 'surfaceId' };
async function refreshOtherTabs(evAll) {
  for (const kind of term.OTHER_KINDS) await refreshKind(kind, evAll);
}
async function refreshKind(kind, evAll) {
  const week = Date.now() - 7 * 86400000;
  const wanted = [...evAll.values()].filter((e) => termOf(e) === kind && !e.endedAt && Date.parse(e.lastEventAt) > week);
  const procs = procState.procs.filter((p) => p[PROC_TAB[kind]]);
  // A program that reported its state (OSC 7501) keeps Ravenry's panes
  // listed: its row comes from the pane (server/programs.mjs).
  if (!wanted.length && !procs.length && !(kind === 'ravenry' && hasPrograms())) {
    otherTabs[kind] = { ok: true, tabs: new Map(), asked: false };
    if (kind === 'rex') term.rexWatch([], rexSoon);
    return;
  }
  // cmux refused this board: asked again every 30 s, not every tick.
  const was = otherTabs[kind];
  if (was && was.denied && Date.now() - was.at < 30000) return;
  try {
    const list = await term.listTabs(kind);
    otherTabs[kind] = { ok: true, tabs: new Map(list.map((t) => [t.id, t])), asked: true };
  } catch (e) {
    otherTabs[kind] = { ok: false, tabs: new Map(), error: String(e.message || e).replace(/^(iTerm2|Rex): /, ''), asked: true, denied: !!e.denied, at: Date.now() };
    if (kind === 'rex') term.rexWatch([], rexSoon);
    return;
  }
  const tabs = otherTabs[kind].tabs;
  // A pane not seen before (a session started or resumed, a daemon that
  // appeared): the processes are read again soon, to tie it to its session.
  if (kind === 'ravenry') {
    const fresh = [...tabs.keys()].some((id) => !seenPanes.has(id));
    for (const id of tabs.keys()) seenPanes.add(id);
    if (fresh && !procsSoon) procsSoon = setTimeout(() => { procsSoon = null; refreshProcs(); }, 300);
  }
  // The tabs sessions report from, and the tabs claude processes run in
  // (a session resumed in a Ravenry pane, whose events another terminal's
  // process keeps writing).
  // And the panes of the programs the board shows, for their Live screen.
  const progIds = kind === 'ravenry' ? [...tabs.values()].filter((t) => { const r = programs.fromTab(t); return r && programs.shown(r); }).map((t) => t.id) : [];
  const ids = [...new Set([...wanted.map(otherTabId), ...procs.map((p) => term.tabIdFor(kind, p[PROC_TAB[kind]])), ...progIds].filter((id) => id && tabs.has(id)))];
  // Rex's events, per Rex session holding a tab the board reads, only make
  // the next refresh come sooner (as cmux's do).
  if (kind === 'rex') term.rexWatch([...new Set(ids.map((id) => tabs.get(id).sessionId).filter(Boolean))], rexSoon);
  await term.pool(ids, 4, (id) => readSurface({ kind, surfaceId: id, ...(tabs.get(id).workspaceId ? { workspaceId: tabs.get(id).workspaceId } : {}) }));
}
let rexTimer = null;
function rexSoon() {
  if (rexTimer) return;
  rexTimer = setTimeout(() => { rexTimer = null; tick(); }, 400);
}

// A session that reported from this folder but from no tab the board can
// see: the "else cwd" step of mapping a tab to its events.
function eventsInFolder(folder, taken, kind = 'claude') {
  if (!folder) return null;
  let best = null;
  for (const e of ev.all.values()) {
    if (e.endedAt || taken.has(e.sessionId) || ev.claimed.has(e.sessionId) || !e.cwd) continue;
    if (asst.kindOf(e) !== kind) continue; // another assistant's session
    if (e.surfaceId && ev.live.has(e.surfaceId)) continue;
    if (e.terminal && e.terminal !== 'cmux') continue; // it says it runs in another terminal
    if (path.resolve(e.cwd) !== path.resolve(folder)) continue;
    if (!best || e.lastEventAt > best.lastEventAt) best = e;
  }
  return best;
}

// The repo a session works in: its tool calls first, then the hook's cwd.
function realFolder(tp, e, kind = asst.kindOf(e)) {
  const real = tp ? asst.workFolder(kind, tp) : null;
  if (real && real.folder) return real;
  // On another machine its folder is not on this disk: the hook's cwd as it is.
  if (e && e.machine) return e.cwd ? { folder: e.cwd, share: null, hits: real ? real.hits : 0, repos: real ? real.repos : [], from: 'hook cwd' } : real;
  const r = e && e.cwd ? repoRoot(e.cwd) : null;
  return r ? { folder: r, share: null, hits: real ? real.hits : 0, repos: real ? real.repos : [], from: 'hook cwd' } : real;
}

// The name a session started in a worktree was given ("Harbour level"
// for ravenry/harbour-level), for a session that names itself nowhere else.
function worktreeName(cwd) {
  if (!cwd) return null;
  const w = worktrees.load().find((x) => x.name && inside(realOr(cwd), realOr(x.folder)));
  if (!w || /^session-[0-9a-f]+$/.test(w.name)) return null;
  const words = w.name.replace(/-\d+$/, '').replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// The name a session shows (server/sessiontopic.mjs). A session whose first
// message Ravenry typed (a hand-off's, a brief's, a new project's) is named
// after the work it continues: its own rename, its piece of work, the
// hand-off it continues, its brief's goal; with none of those, its worktree
// or project, never the words Ravenry typed. Any other session: `usual()`,
// as before. Every client shows this one field.
const firstPrompts = new Map(); // transcript path -> { prompt, at }
function firstPromptOf(kind, tp, t) {
  if (t && t.firstPrompt) return t.firstPrompt; // OpenCode and Antigravity CLI read it with the rest
  if (!tp) return null;
  const hit = firstPrompts.get(tp);
  // Found once, it never changes; not there yet (a session just started), read again in a while.
  if (hit && (hit.prompt || Date.now() - hit.at < 15000)) return hit.prompt;
  let prompt = null;
  try { prompt = asst.firstPrompt(kind, tp); } catch { prompt = null; }
  firstPrompts.set(tp, { prompt, at: Date.now() });
  if (firstPrompts.size > 1000) firstPrompts.delete(firstPrompts.keys().next().value);
  return prompt;
}
function sessionTopic({ kind, sessionId, tp, t, tabTopic, cwd, project, surfaceId, handed, machine, fallback = null, usual }) {
  const prompt = firstPromptOf(kind, tp, t);
  let work = null;
  // Named after the piece of work it ran last, done or not: its name stays when the work is done.
  if (prompt && project && surfaceId) { const id = works.lastWorkOf(project.id, surfaceId); const w = id ? works.get(id) : null; work = w ? w.title : null; }
  const name = sessTopic.topicFor(prompt, {
    sessionId, own: { custom: t && t.customTitle, title: tabTopic || (t && t.title), aiTitle: t && t.aiTitle },
    work, folders: [cwd, project && project.folder], until: handed ? Date.parse((t && t.lastActivityAt) || '') || null : null,
    names: knownNames, remote: !!machine, project: project && !project.loose ? project.name : null,
  });
  if (name === undefined) return usual();
  return name || worktreeName(cwd) || (project && project.name) || fallback || usual();
}

// A folder's real path when it exists (/var and /private/var are one on macOS), else as it is.
function realOr(p) { try { return fs.realpathSync(p); } catch { return path.resolve(p); } }

function inside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// The projects root as the board resolves it (MC_PROJECTS_ROOT, the
// setting, the folder most projects share), null while it only suggests one.
// Worked out once per registry load (the registry object is new after every change).
let broadCache = { reg: null, root: null, folders: new Map() };
function broadFor() {
  if (broadCache.reg !== reg) {
    const r = reg ? projectsRoot.resolve(reg) : null;
    broadCache = { reg, root: r && r.source !== 'ask' ? r.path : null, folders: new Map() };
  }
  return broadCache;
}
function rootFolder() {
  return broadFor().root;
}

// A project whose folder is too broad to hold a session by folder (the
// projects root, home, ~/Documents, a folder holding other projects): it
// gets sessions only through its workspace ids.
function broadProject(p) {
  if (!p || !p.folder) return false;
  const c = broadFor();
  if (!c.folders.has(p.folder)) c.folders.set(p.folder, isBroadFolder(p.folder, reg ? reg.projects : [], c.root));
  return c.folders.get(p.folder);
}

// The project of a session seen only through its events (no terminal tab),
// in order (docs/STATE-RULES.md, "Which project a session seen only through
// its events is in"):
// 1. its cmux workspace, when a project lists it, exactly as in cmux mode
//    (several projects listing it: ownerOf, by the repo it works in);
// 2. by folder, never through a too-broad folder (so a project whose
//    folder is a mere parent of the cwd never wins): the project closest
//    around its cwd, where Claude was started (a session started in a game's repo
//    that works mostly in another repo stays with that game), unless the project of the
//    repo its tool calls work in sits deeper inside that one; with no
//    project around the cwd (started in the projects root), the project of
//    the repo it works in.
// The same answer for the same session all tick long: each project's build
// asked again for every session, each time with real paths (a syscall each)
// for the session's folders and every worktree's (2026-11-08: 100 to 250 ms
// held per project on the start-up load test). Forgotten at each tick.
const ownerMemo = { tick: -1, reg: null, map: new Map() };
function eventOwner(e, real) {
  if (!reg || !e) return null;
  if (ownerMemo.tick !== tickNo || ownerMemo.reg !== reg) { ownerMemo.tick = tickNo; ownerMemo.reg = reg; ownerMemo.map = new Map(); }
  const started = startedProject(e);
  const key = `${e.machine || ''}\0${e.cwd || ''}\0${(real && real.folder) || ''}\0${e.workspaceId || ''}\0${e.surfaceId || ''}\0${started || ''}`;
  if (ownerMemo.map.has(key)) return ownerMemo.map.get(key);
  const own = eventOwnerOf(e, real, started);
  ownerMemo.map.set(key, own);
  return own;
}
// The tab a session runs in: the Ravenry pane its process is in, else the one its events name.
function tabIdOf(e) {
  const ph = paneHolders.get(e.sessionId) || (e.fromPane ? { pane: e.pane } : null);
  return ph ? term.tabIdFor('ravenry', ph.pane) : otherTabId(e) || e.surfaceId || null;
}
// The project a session was started for (server/startedfor.mjs), else the one its pane's label names (a pane opened
// before the starts were kept); null when nobody started it for a project.
function startedProject(e) {
  const tab = tabIdOf(e);
  const kept = startedfor.projectOf(e.sessionId, tab);
  if (kept) return kept;
  const pane = tab && otherTabs.ravenry && otherTabs.ravenry.tabs ? otherTabs.ravenry.tabs.get(tab) : null;
  return (pane && pane.labels && pane.labels['ravenry.project']) || null;
}
function eventOwnerOf(e, real, started = null) {
  const root = rootFolder();
  // A project lives in one place, a machine and a folder (docs/REMOTE.md):
  // a session joins only a project of its own machine, never this Mac's
  // project of the same path (the same folder layout on two Macs).
  const machine = e.machine || null;
  const live = reg.projects.filter((p) => !p.hidden && (p.machine || null) === machine);
  if (machine) return remoteOwnerOf(e, real, live, started);
  // A session in one of a project's worktrees (server/worktrees.mjs) is
  // that project's, though its folder is a sibling of the project's.
  const where = [e.cwd, real && real.folder].filter(Boolean).map(realOr);
  // Merged or thrown away, its folder is gone but the session stays the project's.
  if (ownerMemo.wtTick !== tickNo) { ownerMemo.wtTick = tickNo; ownerMemo.wts = worktrees.load().filter((w) => w.projectId).map((w) => ({ ...w, real: realOr(w.folder) })); }
  const wt = ownerMemo.wts.find((w) => where.some((x) => inside(x, w.real)));
  if (wt) { const p = live.find((x) => x.id === wt.projectId); if (p) return p; }
  // A checker's copy (server/checker.mjs): the project of the piece of work it checks.
  for (const x of [e.cwd, real && real.folder]) {
    const pid = x ? checker.ownerOf(x) : null;
    if (pid) { const p = live.find((y) => y.id === pid); if (p) return p; }
  }
  if (e.workspaceId) {
    const owners = live.filter((p) => (p.workspaces || []).includes(e.workspaceId));
    if (owners.length) return ownerOf(owners, e.surfaceId || null, real && real.folder, null, { projects: reg.projects, root, started });
  }
  const byFolder = live.filter((p) => p.folder && !broadProject(p));
  // A folder as written and as it really is: a session reports its real
  // folder (/private/var/... for /var/..., a symlinked projects folder
  // resolved), a project keeps the one it was added with. Once per tick.
  if (ownerMemo.pfTick !== tickNo || ownerMemo.pfReg !== reg) { ownerMemo.pfTick = tickNo; ownerMemo.pfReg = reg; ownerMemo.pf = new Map(); }
  const realOf = (f) => { if (!ownerMemo.pf.has(f)) ownerMemo.pf.set(f, realOr(f)); return ownerMemo.pf.get(f); };
  const closest = (where) => {
    if (!where) return null;
    const rw = realOf(where);
    const near = byFolder.filter((p) => inside(where, p.folder) || inside(rw, realOf(p.folder))).sort((a, b) => b.folder.length - a.folder.length);
    if (!near.length) return null;
    // Projects of one folder: the one it was started for, whichever is listed first.
    const own = started ? near.find((p) => p.id === started && realOf(p.folder) === realOf(near[0].folder)) : null;
    if (own) return own;
    const same = near.filter((p) => p.folder === near[0].folder);
    return same.find((p) => p.main) || same[0];
  };
  const a = closest(real && real.folder);
  const b = closest(e.cwd);
  if (a && b && a.folder !== b.folder && inside(a.folder, b.folder)) return a;
  // In no project's folder (a copy of one kept elsewhere, its conversation continued from Ravenry): the project it was
  // started for, never "not in a project".
  return b || a || (started && live.find((p) => p.id === started)) || null;
}

// The project of a session on another machine: the closest project of that
// machine around its folder (as written: its folders are not on this Mac's
// disk, so no real path and no worktree or checker copy here).
// A folder there as macOS names it either way (/var and /private/var, /tmp and /private/tmp are one folder on a Mac).
const thereAs = (p) => path.resolve(String(p)).replace(/^\/private(?=\/(?:var|tmp|etc)(?:\/|$))/, '');
function remoteOwnerOf(e, real, live, started = null) {
  const near = (where) => {
    if (!where) return null;
    const hits = live.filter((p) => p.folder && !remoteBroad(p.folder, e.machine) && inside(thereAs(where), thereAs(p.folder))).sort((a, b) => b.folder.length - a.folder.length);
    return hits.find((p) => p.id === started && thereAs(p.folder) === thereAs(hits[0].folder)) || hits[0] || null;
  };
  return near(real && real.folder) || near(e.cwd);
}

// A folder on another machine too broad to be one project's: its root, its
// home or any folder above it, and its home's usual folders.
function remoteBroad(folder, machine) {
  const f = thereAs(folder);
  const home = homes.allHomes()[machine] ? thereAs(homes.allHomes()[machine]) : null;
  if (f === '/' || ['/Users', '/home', '/Volumes', '/private', '/tmp', '/var', '/root'].includes(f)) return true;
  if (!home) return false;
  return inside(home, f) || ['Documents', 'Desktop', 'Downloads', 'Library', 'Developer'].some((d) => f === path.join(home, d));
}

// iTerm2 mode has no workspaces to import: a Claude session open in an
// iTerm2 tab whose folder no project holds becomes a project of its repo
// folder, as a new cmux workspace does in cmux mode. A folder some project
// (hidden too) already names is never added again, and a too-broad folder
// (the projects root, home) never: a session started there and working in
// no repo shows on a card of its own instead (looseSessions).
// A session the board can only watch (Terminal, VS Code, tmux...) counts
// while its events are this recent: it has no tab to prove it is open.
const WATCH_ONLY_MS = 7 * 86400e3;
function watchedLive(e) {
  if (e.endedAt || e.terminal === 'cmux') return false;
  if (term.OTHER_KINDS.includes(e.terminal)) return !!otherTab(e);
  return Date.now() - Date.parse(e.lastEventAt || 0) < WATCH_ONLY_MS;
}

// Outside cmux mode, a session whose folder no project holds becomes a
// project of its repo folder: an iTerm2 or Rex session with an open tab, or a
// session in a terminal the board can only watch (docs/TERMINALS.md: a new
// user sees their sessions from the first minute, whatever the terminal).
function importFolders(evAll) {
  const add = [];
  const root = rootFolder();
  const remote = [];
  for (const e of evAll.values()) {
    if (!watchedLive(e)) continue;
    const real = realFolder(transcriptOf(e), e);
    const folder = (real && real.folder) || e.cwd;
    // On another machine: a project of that folder there (docs/REMOTE.md), never
    // this Mac's of the same path, and its folder is never looked for on this disk.
    if (e.machine) {
      if (!folder || !path.isAbsolute(folder) || remoteBroad(folder, e.machine) || remote.some((x) => x.machine === e.machine && x.folder === folder)) continue;
      if (eventOwner(e, real) || reg.projects.some((p) => p.machine === e.machine && p.folder && thereAs(p.folder) === thereAs(folder))) continue;
      remote.push({ machine: e.machine, folder });
      continue;
    }
    if (!folder || path.resolve(folder) === HOME || !fs.existsSync(folder) || add.includes(folder)) continue;
    // A test's scratch folder is never a real board's project.
    if (!SCRATCH_DATA && inRepoTmp(folder)) continue;
    // A checker's copy of a commit (server/checker.mjs) is its piece of work's project's, never a project of its own.
    if (checker.isCopy(folder) || checker.isCopy(e.cwd)) continue;
    if (isBroadFolder(folder, reg.projects, root)) continue;
    if (eventOwner(e, real) || reg.projects.some((p) => p.folder && !p.machine && path.resolve(p.folder) === path.resolve(folder))) continue;
    add.push(folder);
  }
  if (!add.length && !remote.length) return;
  reg = registry.update((r) => {
    for (const folder of add) {
      if (r.projects.some((p) => p.folder && !p.machine && path.resolve(p.folder) === path.resolve(folder))) continue;
      const name = path.basename(folder);
      r.projects.push({ id: registry.uniqueId(r, name), name, folder, workspaces: [], brief: 'BRIEF.md', waitingOn: null, imported: new Date().toISOString() });
    }
    for (const x of remote) {
      if (r.projects.some((p) => p.machine === x.machine && p.folder && thereAs(p.folder) === thereAs(x.folder))) continue;
      const name = path.basename(x.folder);
      r.projects.push({ id: registry.uniqueId(r, name), name, folder: x.folder, machine: x.machine, workspaces: [], brief: 'BRIEF.md', waitingOn: null, imported: new Date().toISOString() });
    }
  });
  console.log('registry: added', [...add.map((f) => path.basename(f)), ...remote.map((x) => `${path.basename(x.folder)} on ${x.machine}`)].join(', '));
}

// The sessions importFolders would make a project of, but whose folder is
// too broad (Claude started in the projects root, working in no repo): each
// gets a card of its own for this tick, named from its topic, with no
// folder and nothing written to the registry. It goes when the session does.
function looseSessions(evAll) {
  const out = [];
  if (term.BOARD === 'cmux' || !reg || reg.settings.autoImport === false) return out;
  const root = rootFolder();
  const ids = new Set(reg.projects.map((p) => p.id));
  for (const e of evAll.values()) {
    if (ev.claimed.has(e.sessionId) || !watchedLive(e)) continue;
    const tab = otherTab(e) || {};
    const tp = transcriptOf(e);
    const real = realFolder(tp, e);
    const folder = (real && real.folder) || e.cwd;
    if (!folder || !(e.machine ? remoteBroad(folder, e.machine) : isBroadFolder(folder, reg.projects, root)) || eventOwner(e, real)) continue;
    const kind = asst.kindOf(e);
    const t = tp ? asst.readTranscript(kind, tp) : null;
    const tabTopic = asst.parseTitle(tab.title || '', kind).topic;
    const name = sessionTopic({ kind, sessionId: e.sessionId, tp, t, tabTopic, cwd: e.cwd, project: null, surfaceId: null, handed: false, machine: e.machine || null, fallback: `${asst.of(kind).SHORT} session`, usual: () => tabTopic || (t && t.title) || `${asst.of(kind).SHORT} session` });
    let id = 'session-' + e.sessionId.slice(0, 8);
    while (ids.has(id)) id += '-s';
    ids.add(id);
    out.push({ id, name, folder: null, workspaces: [], brief: null, waitingOn: null, loose: true, sessionIds: [e.sessionId], cwd: e.cwd || null });
  }
  return out;
}

// The folder a cmux workspace works in: its sidebar's, else a hook's or an
// event's cwd (the same guess that names an imported workspace).
function workspaceCwd(w, hooks, evAll) {
  const sb = sidebars.get(w.id)?.value;
  const hook = hooks.find((h) => h.workspaceId === w.id && h.cwd);
  const e = [...evAll.values()].find((x) => x.workspaceId === w.id && x.cwd);
  return (sb && sb.cwd) || (hook && hook.cwd) || (e && e.cwd) || null;
}

// The programs the board shows this tick (server/programs.mjs): from the
// Ravenry panes as listed, each one working, blocked, or done or failed and
// not seen yet, in a pane no assistant's session runs in, with the project
// whose folder it runs in (`owner`, or null).
function programRecs(evAll) {
  const o = otherTabs.ravenry;
  if (!o || !o.ok) return [];
  const all = [...o.tabs.values()].map(programs.fromTab).filter(Boolean);
  if (o.asked) programs.prune(all);
  const busy = new Set([...paneHolders.values()].map((h) => term.tabIdFor('ravenry', h.pane)));
  for (const e of evAll.values()) if (!e.endedAt && e.terminal === 'ravenry' && e.terminalId) busy.add(term.tabIdFor('ravenry', e.terminalId));
  return all.filter((r) => programs.shown(r) && !busy.has(r.surfaceId)).map((r) => {
    const own = programs.ownerOf(r, reg.projects);
    return { ...r, owner: own ? own.id : null };
  });
}

// A program as one more session of its project: its pane, its words, its
// state (working, blocked, or idle while a done or failed one is held).
function programSession(rec, project, now) {
  const x = screens.get(rec.surfaceId);
  const r = programs.reason(rec, now);
  return {
    marker: null, paneId: null, cwd: rec.cwd || project.folder, terminal: true, term: 'ravenry', cannot: null, assistant: 'shell',
    surfaceId: rec.surfaceId, surfaceRef: term.nameOf('ravenry') + ' tab', workspaceId: null, workspaceRef: null,
    topic: programs.nameOf(rec), live: false, sessionId: null, method: 'its program status (OSC 7501)',
    transcript: null, screen: judgedScreen(x || null, null), st: { state: programs.sessionState(rec), since: rec.since, reasons: [r.text], source: r.source },
    hook: null, real: null, sidebarStatus: null, program: rec,
  };
}

// The cmux workspaces no project lists (docs/STATE-RULES.md, "Not in a
// project"; docs/design/CodexStage2.dc.html, section 1, variant C): each is
// a card of its own for this tick, keyed "ws:<workspace id>", named after its
// folder, with no brief and nothing written to the registry. A workspace a
// hidden project lists stays hidden, one in ignoreWorkspaces is never shown,
// one the board is opening right now is left to its project, and a folder
// too broad to hold a project (the projects root, home) is never its
// folder, so no session is guessed into it by folder. A real board leaves
// out the board tests' own mc-test* workspaces, as importing does.
function unownedWorkspaces(workspaces, hooks, evAll) {
  if (!reg) return [];
  const listed = new Set(reg.projects.flatMap((p) => p.workspaces || []));
  const ignored = new Set(Array.isArray(reg.ignoreWorkspaces) ? reg.ignoreWorkspaces : []);
  const root = rootFolder();
  const out = [];
  for (const w of workspaces) {
    if (listed.has(w.id) || ignored.has(w.id) || reserved.has(w.title)) continue;
    if (!SCRATCH_DATA && /^mc-test/.test(w.title || '')) continue;
    const at = workspaceCwd(w, hooks, evAll);
    const folder = at && path.isAbsolute(at) && path.resolve(at) !== HOME && fs.existsSync(at) && !isBroadFolder(at, reg.projects, root) ? at : null;
    const name = folder ? path.basename(folder) : registry.nameFromWorkspace(w, null);
    out.push({ id: 'ws:' + w.id, name, folder, workspaces: [w.id], brief: null, waitingOn: null, unowned: true, workspaceTitle: w.title || w.ref || name });
  }
  return out;
}

function briefFor(project) {
  const p = registry.briefPath(project);
  const b = readBrief(p);
  if (!b) return null;
  const dir = path.dirname(p);
  // The file's time in the URL (v, as the latest picture's): a picture
  // changed on disk is a new URL, so an app that keeps the pictures it read
  // by URL (the Mac app's HubClient.picture) reads it again.
  b.pictures = b.pictures
    .map((pic) => { let st = null; try { st = fs.statSync(path.resolve(dir, pic.path)); } catch {} return { ...pic, st }; })
    .filter((pic) => pic.st && pic.st.isFile())
    .map((pic) => ({ path: pic.path, alt: pic.alt || path.basename(pic.path), url: `/api/pic/${encodeURIComponent(project.id)}?p=${encodeURIComponent(pic.path)}&v=${Math.round(pic.st.mtimeMs)}` }));
  return b;
}

// The project's picture comes from its current session only (its primary,
// the session the detail view shows first), from its main transcript alone:
// what that session showed the user, never its subagents' shots. A hand-off's
// fresh session also carries the sessions it continues (`prev`, from the
// hand-off markers: server/pictures.mjs handedFrom) until it shows its own.
function pictureSession(primary, projectId = null) {
  if (primary && !asst.supports(primary.assistant, 'pictures')) return null;
  if (!primary || !primary.sessionId) return null;
  const e = ev.all.get(primary.sessionId);
  const found = (sid, m) => { try { return asst.findTranscript(asst.kindOf(ev.all.get(sid) || m), sid, m.cwd || m.folder || null); } catch { return null; } };
  const prev = pictures.handedFrom(markers, { sessionId: primary.sessionId, surfaceId: primary.surfaceId || null, startedAt: (e && e.startedAt) || null }, projectId, found);
  return { sessionId: primary.sessionId, path: (primary.transcript && primary.transcript.path) || null, prev };
}

function refreshPicture(project, session, now) {
  const r = pictures.refresh(project, session, now);
  // MC_PICTURES_LOG=1: one line per pick, for measuring its cost.
  if (process.env.MC_PICTURES_LOG === '1') console.log('pictures', JSON.stringify({ id: project.id, session: r.sessionId, pickMs: +r.ms.toFixed(1), transcripts: r.transcripts, pick: r.pick ? short(r.pick.abs) : null, size: r.pick ? r.pick.size : null, mtime: r.pick ? new Date(r.pick.mtimeMs).toISOString() : null }));
  return r;
}

function buildProject(project, wsById, hooks, settings, now) {
  const sessions = [];
  const workspaces = [];
  const taken = new Set(hooks.map((h) => h.sessionId));
  for (const wid of project.workspaces || []) {
    const w = wsById.get(wid);
    const sb = sidebars.get(wid)?.value || null;
    workspaces.push({ id: wid, ref: w ? w.ref : null, title: w ? w.title : null, open: !!w, sidebarStatus: sb ? sb.claudeStatus : null, branch: sb ? sb.branch : null, cwd: sb ? sb.cwd : null });
    if (!w) continue;
    for (const s of w.surfaces) {
      if (s.type !== 'terminal') continue;
      const hook = hooks.find((h) => h.surfaceId === s.id) || null;
      const binding = bindings.get(s.id)?.value || null;
      // The assistant this tab shows: its session's (events), else its screen's.
      const evTab0 = ev.bySurface.get(s.id) || null;
      const liveEv = evTab0 && !evTab0.endedAt ? evTab0 : null;
      const kind = liveEv ? asst.kindOf(liveEv) : asst.kindOf(screens.get(s.id) ? screens.get(s.id).assistant : null);
      const title = asst.parseTitle(s.title, kind);
      const screen = judgedScreen(screens.get(s.id), liveEv ? kind : null);
      const claudeHere = screen.claudeLive || (title.claude && !screen.readable);
      // Events first: the session that last reported from this very tab.
      const evTab = ev.bySurface.get(s.id) || null;
      // Claude still on screen 20 s after its SessionEnd: a session the hook
      // never saw (started before it was installed). Before that the screen
      // may simply not have caught up.
      const seenAfterEnd = (e) => !!(e && e.endedAt && claudeHere && (screens.get(s.id)?.at || 0) > Date.parse(e.endedAt) + 20000);
      let map = null;
      if (evTab && !seenAfterEnd(evTab)) map = { sessionId: evTab.sessionId, path: transcriptOf(evTab), method: 'hook events (surface id)', cwd: evTab.cwd };
      else if (claudeHere) map = mapSession(s, hook, binding, project.folder, taken, kind);
      else if (screen.resumeId) map = { sessionId: screen.resumeId, path: asst.findTranscript(kind, screen.resumeId), method: 'resume line on screen' };
      else if (binding && binding.kind === asst.cmuxAgent(kind)) map = { sessionId: binding.sessionId, path: asst.findTranscript(kind, binding.sessionId, binding.cwd), method: 'cmux resume binding' };
      else if (hook) map = { sessionId: hook.sessionId, path: hook.transcriptPath, method: 'cmux hook record' };
      if (!map && !claudeHere) continue; // a plain shell that never ran Claude (that we can see)
      if (map) taken.add(map.sessionId);
      // Its events by session id, unless they came from another open tab.
      let evs = map ? ev.all.get(map.sessionId) || null : null;
      if (evs && evs.surfaceId && evs.surfaceId !== s.id && ev.live.has(evs.surfaceId)) evs = null;
      // Ended, yet Claude is on screen: a session the hook never saw (installed later).
      if (seenAfterEnd(evs)) evs = null;
      const t = map && map.path ? asst.readTranscript(kind, map.path) : null;
      if (!claudeHere && !t && !(evs && !evs.endedAt)) continue;
      // The repo this session really works in, from its tool calls. When a
      // workspace's tabs work in different repos, each tab belongs to the
      // project of its own repo (docs/STATE-RULES.md, Which project a tab is in).
      const real = map ? realFolder(map.path, evs, kind) : null;
      const owners = reg.projects.filter((p) => !p.hidden && (p.workspaces || []).includes(w.id));
      if (owners.length > 1) {
        const own = ownerOf(owners, s.id, real && real.folder, w.surfaces.map((x) => x.id), { projects: reg.projects, root: rootFolder(), started: startedfor.projectOf(map ? map.sessionId : null, s.id) });
        if (own && own.id !== project.id) continue;
      }
      let st = eventState({ ev: evs, screen, screenAt: screens.get(s.id)?.at || null, title, transcript: t }, settings, now);
      if (!st) st = { ...sessionState({ screen, title, transcript: t, hook, who: asst.of(kind).SHORT }, settings, now), source: 'screen' };
      const marker = map ? markers.get(map.sessionId) || null : null;
      st = handedState(st, marker);
      st = restartWaits(st, map ? map.sessionId : null, evs, t);
      sessions.push({
        marker, paneId: s.paneId, cwd: (evs && evs.cwd) || (hook && hook.cwd) || (t && t.cwd) || (map && map.cwd) || project.folder, terminal: true, term: 'cmux', cannot: null, assistant: kind,
        surfaceId: s.id, surfaceRef: s.ref, workspaceId: w.id, workspaceRef: w.ref,
        topic: sessionTopic({ kind, sessionId: map ? map.sessionId : null, tp: map ? map.path : null, t, tabTopic: title.topic, cwd: (evs && evs.cwd) || (hook && hook.cwd) || (t && t.cwd) || (map && map.cwd) || project.folder, project, surfaceId: s.id, handed: st.state === 'handed', machine: null, usual: () => title.topic || (t && t.title) || s.title }),
        live: screen.claudeLive,
        sessionId: map ? map.sessionId : null, method: map ? map.method : null,
        transcript: t, screen, st, hook, real,
        sidebarStatus: sb ? sb.claudeStatus : null,
      });
    }
  }
  // Sessions known from their events: in iTerm2 or Rex (read and typed into
  // through its adapter when its tab is open), in a terminal the board has
  // no adapter for (watch only), or every cmux session while cmux does not
  // answer.
  // Then the sessions running in a Ravenry pane that no event tells of
  // (paneSessions), each in its pane.
  for (const e of [...ev.all.values(), ...ev.paneOnly.values()]) {
    // One session, one row: a Ravenry pane that runs it comes first, even
    // when another terminal's process on the same session wrote its last
    // events (or ended), and that process is said as alsoOpen.
    const ph = paneHolders.get(e.sessionId) || (e.fromPane ? { pane: e.pane } : null);
    const phTab = ph && otherTabs.ravenry ? otherTabs.ravenry.tabs.get(term.tabIdFor('ravenry', ph.pane)) || null : null;
    if ((e.endedAt && !phTab) || ev.claimed.has(e.sessionId) || taken.has(e.sessionId)) continue;
    // A pane another row of this project already shows (its events name it).
    if (e.fromPane && (!phTab || sessions.some((s) => s.surfaceId === phTab.id))) continue;
    if (e.surfaceId && ev.cmuxOk && !phTab) continue; // a cmux tab: shown through it, or closed
    const tkind = phTab ? 'ravenry' : termOf(e);
    const tab = phTab || otherTab(e);
    const x = tab ? screens.get(tab.id) : null;
    const kind = asst.kindOf(e);
    const screen = judgedScreen(x, kind);
    const title = asst.parseTitle(tab ? tab.title : '', kind);
    const q = e.last && e.last.event === 'Stop' && e.last.question;
    // A process running it in a Ravenry pane keeps it listed, however long
    // ago it last reported.
    if (!phTab && !(tab && screen.claudeLive) && age(now, e.lastEventAt) > (q ? settings.questionHours : settings.handbackHours) * 3600000) continue;
    const tp = transcriptOf(e);
    const real = realFolder(tp, e);
    if (project.loose ? !project.sessionIds.includes(e.sessionId) : (() => { const own = eventOwner(e, real); return !own || own.id !== project.id; })()) continue;
    const t = tp ? asst.readTranscript(kind, tp) : null;
    let st = eventState({ ev: e, screen, screenAt: x ? x.at : null, title, transcript: t }, settings, now);
    if (!st && tab) st = { ...sessionState({ screen, title, transcript: t, hook: null, who: asst.of(kind).SHORT }, settings, now), source: 'screen' };
    if (!st) continue;
    taken.add(e.sessionId);
    const marker = markers.get(e.sessionId) || null;
    st = handedState(st, marker);
    st = restartWaits(st, e.anon ? null : e.sessionId, e, t);
    sessions.push({
      marker, paneId: null, cwd: e.cwd || (t && t.cwd) || project.folder, terminal: !!tab, term: tkind, assistant: kind,
      // Its pane is on a machine the hub does not reach now (MACH-011): kept, with the words.
      // Asleep or not answering, since when (docs/REMOTE.md, F4: a state of the work there, on its Desk row).
      away: tab && tab.away && tab.machine ? { machine: tab.machine, words: word('mach.liveAway', { machine: tab.machine }), ...(machineAway(tab.machine) || { since: new Date(now).toISOString(), how: 'silent' }) } : null,
      // A cmux tab followed from Ravenry mode is shown, never typed into.
      cannot: tab ? (tkind === 'cmux' && !term.canDrive('cmux') ? { why: null, short: term.cannotType('cmux') } : null) : cannotFor(tkind),
      surfaceId: tab ? tab.id : 'ev:' + e.sessionId, surfaceRef: tab ? term.nameOf(tkind) + ' tab' : null, workspaceId: (tab && tab.workspaceId) || e.workspaceId, workspaceRef: (tab && tab.workspaceRef) || null,
      // Never named after a too-broad folder ("projects" for the projects root).
      topic: sessionTopic({ kind, sessionId: e.anon ? null : e.sessionId, tp, t, tabTopic: title.topic, cwd: e.cwd || (t && t.cwd) || project.folder, project, surfaceId: tab ? tab.id : 'ev:' + e.sessionId, handed: st.state === 'handed', machine: (tab && tab.machine) || e.machine || null,
        usual: () => title.topic || (t && t.title) || worktreeName(e.cwd) || [e.cwd, project.folder].filter((f) => f && !isBroadFolder(f, reg.projects, rootFolder())).map((f) => path.basename(f))[0] || 'Session' }),
      // Its pane on a machine that is away is kept there (MACH-011): the session goes on there as far as anyone
      // knows, so it stays on the Desk, said asleep or not answering (docs/REMOTE.md, F4), never ended.
      live: screen.claudeLive || !!(tab && tab.away && tab.machine),
      sessionId: e.anon ? null : e.sessionId, method: e.fromPane ? `its process in a Ravenry pane (${e.anon ? 'no session id yet' : e.named})` : tab ? `hook events (${term.nameOf(tkind)} session id)` : 'hook events, no terminal tab', transcript: t, screen, st, hook: null, real, sidebarStatus: null,
    });
  }
  // Its programs (server/programs.mjs): one more session each.
  for (const rec of progRecs) {
    const mine = project.programPane ? rec.pane === project.programPane && (rec.machine || null) === project.programMachine : rec.owner === project.id;
    if (mine && !sessions.some((s) => s.surfaceId === rec.surfaceId)) sessions.push(programSession(rec, project, now));
  }
  const brief = briefFor(project);
  const waitingOn = project.waitingOn || (brief && brief.waitingOn) || null;
  // A worker on cards (server/workers.mjs, docs/WORKERS.md): its stream says its state and its Now line, never its pane's screen.
  for (const s of sessions) workers.overlay(s);
  // A command it asked to run, approved and still running in the pane Ravenry opened for it: it is at work on that
  // (server/approvedrun.mjs), until the command ends; then its own state again.
  for (const s of sessions) if (!s.program && approvedRuns.has(s.surfaceId)) s.st = withRun(s.st, approvedRuns.get(s.surfaceId));
  for (const s of sessions) tabsNext.push({ project, s, waitingOn });
  const ps = projectState(sessions, waitingOn);
  const primary = ps.primary;
  // At most a few pictures are worked out per tick, each once a minute or
  // when the current session changes. Only for a project with a brief: the
  // board shows pictures from the brief, the latest one after its own list.
  if (brief) {
    const ps0 = pictureSession(primary, project.id);
    if (picBudget > 0 && pictures.due(project.id, ps0, now)) {
      picBudget--;
      try { refreshPicture(project, ps0, now); } catch (e) { console.error('pictures:', project.id, e.message); }
    }
    const auto = pictures.current(project.id, ps0);
    // The card's picture carries the session's last 6 (oldest first, itself
    // last) for the gallery (docs/design/Gallery.dc.html, B).
    if (auto) brief.pictures.push({ path: short(auto.abs), alt: auto.alt, url: auto.url, auto: true, gallery: pictures.galleryJson(pictures.gallery(project.id, ps0), short) });
  }
  // The brief's running plan (docs/design/Plans.dc.html). One waiting at a
  // gate, with its session not working, makes the project Needs you, with
  // the gate's question as its line (a dialog on screen still comes first).
  // A gate counts as passed only when the person passed it (server/gates.mjs):
  // one the file alone passed waits for the person even while its session
  // works on past it.
  // At rest, a later plan at its gate comes before a first one that waits on
  // nothing: a project is never Idle while a plan of it waits on the person.
  const planOf = (o) => (brief ? activePlan(brief.plan, { working: ps.state === 'work', gatesFor: (x) => gates.forPlan(brief.path, x), ...o }) : null);
  const first = planOf();
  const plan = (ps.state === 'idle' && !(first && first.gate) && planOf({ atGate: true })) || first;
  const planGate = plan && plan.gate && (plan.gate.fileOnly || (ps.state !== 'work' && !(primary && primary.st.state === 'dialog'))) ? plan.gate : null;
  const pstate = planGate ? 'you' : ps.state;
  // A program's words are its own (server/programs.mjs words).
  const words = primary && primary.program && !planGate ? programs.words(primary.program) : describe({ ...project, waitingOn }, primary, pstate, now);
  if (planGate) {
    words.line = `Plan gate: ${planGate.short}`;
    words.headline = planGate.question;
    words.quick = [];
    words.question = planGate.question;
  } else if (brief && brief.quickAnswers.length && pstate === 'you' && !(primary && primary.st.state === 'dialog') && !words.quick.length) {
    // The brief's Quick answers, unless the message offers its own options (server/answers.mjs): those win.
    words.quick = brief.quickAnswers.map((label) => ({ label }));
  }
  let since = null;
  if (pstate === 'work') since = null;
  else if (planGate) since = (primary && primary.st.since) || planGate.since || null;
  else if (primary) since = primary.st.since || null;
  if (pstate === 'idle') {
    const times = sessions.map((s) => (s.program ? s.program.since : s.transcript && (s.transcript.lastTurnEndAt || s.transcript.lastTextAt))).filter(Boolean).sort();
    since = times.length ? times[times.length - 1] : null;
  }
  const cw = settings.contextWindow;
  // The window from the settings, unless the transcript records its own (Codex).
  const winOf = (t) => t.contextWindow || cw;
  const ctx = (s) => (s && s.transcript && s.transcript.contextTokens != null ? { tokens: s.transcript.contextTokens, window: winOf(s.transcript), pct: Math.min(100, (s.transcript.contextTokens / winOf(s.transcript)) * 100), model: s.transcript.model } : null);
  const timeline = [];
  // A Hand-off entry's card line (server/handoffline.mjs): its first useful sentence, cut; the whole entry in `full`.
  if (brief) for (const h of brief.handoff) { const full = plain(h.text); timeline.push({ when: h.when, text: handoffLine(full, { names: knownNames }), full, from: 'brief' }); }
  if (primary && primary.transcript) {
    for (const turn of primary.transcript.turns.slice(0, 4)) {
      const first = plain(turn.text).split(/\n\s*\n/)[0].replace(/\s+/g, ' ');
      timeline.push({ at: turn.at, text: first.length > 220 ? first.slice(0, 217).replace(/\s+\S*$/, '') + '...' : first, from: 'transcript' });
    }
  }
  const shared = project.unowned ? [] : registry.sharedWith(reg, project);
  const openNotes = brief ? brief.notes.filter((n) => !n.fixed).length : 0;
  for (const s of sessions) s.handoff = handoffView(project, s, ctx(s), settings, now);
  const flags = [];
  if (openNotes) flags.push({ kind: 'note', title: `${openNotes} open note${openNotes > 1 ? 's' : ''}` });
  const pending = sessions.map((s) => s.handoff).filter((x) => ['queued', 'requested'].includes(x.state));
  const written = sessions.map((s) => s.handoff).filter((x) => x.state === 'written');
  if (written.length) flags.push({ kind: 'hand', title: 'Hand-off written' });
  else if (pending.length) flags.push({ kind: 'hand', title: 'Hand-off after this task' });
  // The last finished hand-off, shown on the sheet for a few hours.
  // An old session ended after its hand-off (endOldSessions) is off the
  // board: its marker says it.
  const listed = new Set(sessions.map((s) => s.sessionId).filter(Boolean));
  const endedOld = [...markers.values()].filter((m) => m.oldEndedAt && m.state === 'resumed' && m.projectId === project.id && !listed.has(m.sessionId)).map((m) => endedHandoffView(m, settings));
  const recent = [...sessions.map((s) => s.handoff), ...endedOld].filter((x) => x.state === 'resumed' && age(now, x.resumedAt) < 6 * 3600 * 1000)
    .sort((a, b) => Date.parse(b.resumedAt) - Date.parse(a.resumedAt))[0] || null;
  if (shared.length) flags.push({ kind: 'shared', title: 'Shares a folder' });
  // A program done or failed and not seen yet: a green or red dot by its name.
  for (const s of sessions) if (s.program && (s.program.state === 'done' || s.program.state === 'failed')) flags.push({ kind: s.program.state, title: `${programs.nameOf(s.program)} ${s.program.state === 'done' ? 'is done' : 'failed'}`, surfaceId: s.surfaceId });
  // The machine its folder is on (its own; the registry's folders are this
  // computer's otherwise): it is said against that machine's home. A
  // session's folder goes with the session's machine.
  const where = project.machine || null;
  const shownPlan = plan ? planView(project, plan) : null;
  // At work, and every session of it that works runs on a machine that is away (docs/REMOTE.md, F4): its project says
  // so where it says working (the Desk's projects, the phone's strip and list, the board's sidebar), its line too.
  const projAway = (() => {
    const busy = sessions.filter((s) => !s.program && s.st.state === 'working');
    return pstate === 'work' && busy.length && busy.every((s) => s.away && s.away.how) ? { machine: busy[0].away.machine, how: busy.some((s) => s.away.how === 'asleep') ? 'asleep' : 'silent', since: busy[0].away.since || null } : null;
  })();
  const hm = (iso) => { const d = new Date(iso || ''); return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const awayLine = projAway ? word(projAway.how === 'asleep' ? 'desk.awayAsleep' : 'desk.awaySilent', { machine: projAway.machine, time: hm(projAway.since) }) : null;

  return {
    id: project.id, name: project.name, state: pstate, since, loose: !!project.loose,
    // When New project or Talk's Make the project made it (the Mac's sidebar says "new" for a day while nothing ran).
    created: project.created || null,
    away: projAway,
    unowned: !!project.unowned, workspaceTitle: project.unowned ? project.workspaceTitle : undefined,
    plan: shownPlan, planGate,
    planPages: planPages(shownPlan, brief ? brief.plan : []),
    planDraft: (() => { try { const d = planner.get(project.id); return d ? { busy: !!d.busy, steps: d.steps.length } : null; } catch { return null; } })(),
    folder: project.folder, folderShort: homes.sayFolder(project.folder, where), shared,
    // Its folder is in one macOS has not let the board read (yet): its brief,
    // plan and pictures wait for that (server/access.mjs); { state, folder, name }.
    access: where || !project.folder ? null : access.folderView(project.folder, homes.sayLocal),
    waitingOn, flags,
    line: awayLine || words.line, headline: awayLine || words.headline, quick: words.quick, question: words.question, dialog: words.dialog || null, draft: words.draft || null,
    brief: brief ? { path: homes.sayFolder(brief.path, where), file: brief.path, draft: brief.draft, status: brief.status, goal: brief.goal, doneMeans: brief.doneMeans, kind: brief.kind || project.kind || null, stage: brief.stage, plan: brief.plan, next: brief.next, nextParts: nextParts(brief.next), notes: brief.notes, pictures: brief.pictures, gallery: pictures.galleryList(brief.pictures), parked: brief.parked, rules: brief.rules, ship: brief.ship, waitingOn: brief.waitingOn } : null,
    briefExpected: registry.briefPath(project) ? homes.sayFolder(registry.briefPath(project), where) : null,
    plans: project.unowned ? [] : plansFor(project, reg.projects, now),
    timeline: timeline.slice(0, 5),
    handoffRecent: recent,
    primary: primary ? primary.surfaceId : null,
    // The machine it lives on: its own (a project on a remote machine),
    // else the one all its sessions run on, null for this one.
    machine: projectMachine(project, sessions),
    workspaces,
    sessions: sessions.map((s) => (personAtByTab.set(s.surfaceId, { at: terminalanswer.personAt(s.transcript), sessionId: s.sessionId, read: !!s.transcript }), {
      surfaceId: s.surfaceId, surfaceRef: s.surfaceRef, workspaceId: s.workspaceId, workspaceRef: s.workspaceRef,
      topic: s.topic, live: s.live, sessionId: s.sessionId, method: s.method,
      workFolder: s.real && s.real.folder ? homes.sayFolder(s.real.folder, sessionMachine(s)) : null,
      state: s.st.state, since: s.st.since || null, reasons: s.st.reasons, source: s.st.source || 'screen', terminal: s.terminal !== false,
      // The approved command it runs now (server/approvedrun.mjs): { id, command, pane, since }, else null.
      run: s.st.run || null,
      term: s.term || null, termName: s.term ? term.nameOf(s.term) : null,
      // The machine it runs on (a remote ravenryd), null on this one.
      machine: sessionMachine(s),
      assistant: s.program ? 'shell' : asst.kindOf(s.assistant),
      // The model its transcript last named, as people say it (server/models.mjs).
      ...models.modelView(s.transcript && s.transcript.model, asst.kindOf(s.assistant), s.transcript && s.transcript.modelLabel),
      // A plain program in its pane (server/programs.mjs view): its state, progress and line.
      ...(s.program ? { program: programs.view(s.program, homes.sayFolder(s.program.cwd, s.program.machine)) } : {}),
      cannot: s.cannot ? s.cannot.why : null, cannotType: s.cannot ? s.cannot.short : null,
      sidebarStatus: s.sidebarStatus, hookLifecycle: s.hook ? s.hook.lifecycle : null,
      ctx: ctx(s), draft: !!s.screen.draft, dialog: !!s.screen.dialog || s.st.state === 'dialog', working: s.st.state === 'working',
      notificationType: s.st.ntype || null,
      words: streamWords(s, s === primary ? words : sessionWords(project, waitingOn, s, now)),
      // A worker on a structured transport (server/workers.mjs): who drives it (cards or its terminal), since when, its Now line.
      ...(s.stream ? { stream: s.stream } : {}),
      screen: s.screen.body.slice(-10),
      screenAt: s.terminal !== false ? screens.get(s.surfaceId)?.okAt ?? null : null,
      handoff: s.handoff,
      // The Sessions card's order: newest first, handed-off ones last.
      startedAt: (s.sessionId && ev.all.get(s.sessionId) && ev.all.get(s.sessionId).startedAt) || null,
      // Done after its hand-off (handedState): a session that wrote one and
      // works on is listed like any other.
      handed: s.st.state === 'handed',
      away: s.away || null,
      // Its fresh session after a hand-off: the tab it started in, and its
      // session id once seen. Every client moves what it shows from this
      // session to that one (hub/docs/HANDOFF.md, Where the hand-off lands).
      freshSurface: (s.marker && s.marker.resumeSurfaceId) || null,
      freshSession: (s.marker && s.marker.resumeSessionId) || null,
      doneWhen: s.screen.done ? s.screen.done.when : null,
      // In a terminal outside Ravenry: whether its process still runs
      // there (Move here ends it first).
      outside: outsideOf(s),
      // In a Ravenry pane, and a process in another terminal holds the same
      // session (cmux's restore relaunched it there): both write one
      // transcript. Move here or Keep it there puts it in one place.
      alsoOpen: alsoOpenIn(s),
      // A move waiting for the turn to end, the last one done, and whether
      // this pane's conversation went on in another process (moveOf).
      ...moveOf(s),
      // Its conversation from its transcript, for a session the app shows
      // outside Ravenry: in place of a screen it cannot read, or one that
      // has nothing on it.
      ...(s.transcript && (s.terminal === false || (s.term && s.term !== 'ravenry')) ? { conversation: conversationOf(s.transcript) } : {}),
      ...worktreeOf(s.surfaceId),
    })).map((x) => {
      // What the phone shows about where it runs: Move to Ravenry, a move
      // waiting for its turn, or open in two places (server/phonesessions.mjs).
      const pm = phonesess.moveView(x);
      return pm ? { ...x, phoneMove: pm } : x;
    }),
  };
}

// How many files a worktree session done with its turn has to review, for
// its sidebar row ("Done. 3 files to review"): its diff read again when
// older than 20 s, in the background; null until known or when none.
const reviewCache = new Map();
function reviewFiles(s) {
  if (!s.worktree || s.worktree.state !== 'open' || s.state === 'working') return null;
  const c = reviewCache.get(s.surfaceId);
  if (!c || (!c.loading && Date.now() - c.at > 20000)) {
    const w = worktrees.bySurface(s.surfaceId);
    if (w) {
      reviewCache.set(s.surfaceId, { at: c ? c.at : 0, n: c ? c.n : null, loading: true });
      worktrees.diff(w).then((d) => {
        const n = d && d.ok && d.files.length ? d.files.length : null;
        reviewCache.set(s.surfaceId, { at: Date.now(), n, loading: false });
        if (n !== (c ? c.n : null)) { wantTick = true; setTimeout(tick, 30); }
      }, () => reviewCache.set(s.surfaceId, { at: Date.now(), n: c ? c.n : null, loading: false }));
    }
  }
  return c ? c.n : null;
}

// A session's worktree for the board's state (server/worktrees.mjs), as
// { worktree: { branch, folder, base, baseBranch, state, merged? } }, or {}.
function worktreeOf(surfaceId) {
  const w = surfaceId ? worktrees.bySurface(surfaceId) : null;
  if (!w) return {};
  return { worktree: { branch: w.branch, folder: w.folder, base: w.base, baseBranch: w.baseBranch, state: w.state, ...(w.merged ? { merged: w.merged } : {}), ...(w.unmerged_at ? { unmerged_at: w.unmerged_at } : {}), ...(w.branch_deleted_at ? { branch_deleted_at: w.branch_deleted_at } : {}) } };
}

// A session in a terminal outside Ravenry (cmux, iTerm2, Rex, any other),
// on this machine: { name, open, resumable }. `open` is whether its process
// still runs there (its hook's pid, checked each tick; else the last process
// list), so Continue in Ravenry resumes only a session nothing else runs:
// two processes on one session id would write one transcript.
function outsideOf(s) {
  if (!s.sessionId || !s.term || s.term === 'ravenry' || sessionMachine(s)) return null;
  const e = ev.all.get(s.sessionId);
  let open = null;
  if (e && e.pid && outsideAlive) open = outsideAlive.has(e.pid);
  if (open == null) open = !procState.at || sessRows.some((r) => r.sessionId === s.sessionId);
  const kind = asst.kindOf(s.assistant);
  return { name: term.nameOf(s.term), open, resumable: !open && asst.can(kind, 'resume') };
}

// Another process on this session, outside Ravenry, while it runs in a
// Ravenry pane: { name, surfaceId } (the processes as last listed).
function alsoOpenIn(s) {
  if (!s.sessionId || term.kindOf(s.surfaceId) !== 'ravenry') return null;
  const r = sessRows.find((x) => x.sessionId === s.sessionId && x.termKind && x.termKind !== 'ravenry');
  return r ? { name: term.nameOf(r.termKind), term: r.termKind, surfaceId: r.surfaceId || null, pid: r.pid } : null;
}

// The last few turns of a transcript, oldest first: what was asked (Claude
// Code's transcripts say) and the answer, each cut to a readable length, and
// a turn still running with what it said so far.
function conversationOf(t) {
  const cut = (x) => { const v = plain(String(x || '')).trim(); return v.length > 1500 ? v.slice(0, 1497).replace(/\s+\S*$/, '') + '...' : v; };
  const out = (t.turns || []).slice(0, 12).reverse().map((x) => ({ at: x.at || null, ask: x.ask ? cut(x.ask) : null, text: cut(x.text) }));
  if (t.inTurn && t.lastPrompt && t.lastPromptAt && !(out.length && out[out.length - 1].at && out[out.length - 1].at >= t.lastPromptAt)) {
    out.push({ at: t.lastPromptAt, ask: cut(t.lastPrompt), text: t.lastText && t.lastTextAt > t.lastPromptAt ? cut(t.lastText) : null, working: true });
  }
  return out;
}

function sessionMachine(s) {
  if (s.surfaceId && term.kindOf(s.surfaceId) === 'ravenry') {
    const m = term.ravenryMachineOf(s.surfaceId);
    if (m) return m;
  }
  const e = s.sessionId ? ev.all.get(s.sessionId) : null;
  return (e && e.machine) || null;
}

function projectMachine(project, sessions) {
  if (project.machine) return project.machine;
  const ms = [...new Set(sessions.map(sessionMachine))];
  return ms.length === 1 ? ms[0] : null;
}

// The active plan as the page draws it: proof pictures get a URL that only
// serves them while they pass the picture rules (GET /api/pic/<id>?plan=).
function planView(project, plan) {
  const url = (rel) => `/api/pic/${encodeURIComponent(project.id)}?plan=${encodeURIComponent(rel)}`;
  const pic = (x) => (x.type === 'shot' ? { ...x, url: url(x.path) } : x);
  return { ...plan, refs: (plan.refs || []).map((r) => (r.image ? { ...r, url: url(r.path) } : r)), steps: plan.steps.map((s) => ({ ...s, proofs: s.proofs.map(pic) })) };
}

const SESSION_TO_PROJECT = { dialog: 'you', asked: 'you', draft: 'you', handback: 'you', blocked: 'you', working: 'work' };
function sessionWords(project, waitingOn, s, now) {
  const st = SESSION_TO_PROJECT[s.st.state] || 'idle';
  if (s.program) { const w = programs.words(s.program); return { state: st, line: w.line, headline: w.headline, quick: [], question: null, dialog: null, draft: null }; }
  const w = describe({ ...project, waitingOn }, s, st, now);
  return { state: st, line: w.line, headline: w.headline, quick: w.quick, question: w.question, dialog: w.dialog || null, draft: w.draft || null, ...(w.now ? { now: w.now } : {}) };
}

// A worker on cards says what it does from its stream: its Now line on its words (server/works.mjs nowLine reads it).
function streamWords(s, w) {
  const n = workers.nowWords(s);
  return n && w ? { ...w, now: n } : w;
}

function age(now, iso) {
  return iso ? now - Date.parse(iso) : Infinity;
}

// The folders the board reads: each project's on this computer, and the
// projects root.
function accessFolders() {
  if (!reg) return [];
  return [...reg.projects.filter((p) => !p.hidden && !p.machine).map((p) => p.folder), reg.settings && reg.settings.projectsRoot].filter(Boolean);
}
// An answer came (or changed): what was read without the folder is read
// again (the work folders' cache said "no repo" for paths it could not
// look at), the gates are adopted once every folder may be read, and the
// board ticks again.
access.onChange(() => { forgetRoots(); wantTick = true; setTimeout(tick, 10); if (seedLater && !access.anyWaiting()) { seedLater = false; seedRepeats(); } });

// The hub's record of plan gates starts from what the briefs say once, the
// first time there is none (server/gates.mjs adopt): at the first tick that
// may read the briefs.
let gatesAdopted = false;
function adoptGates() {
  try {
    const briefs = (reg ? reg.projects : []).map((p) => registry.briefPath(p)).filter((f) => f && fs.existsSync(f)).map((file) => ({ file, plans: (readBrief(file) || { plan: [] }).plan }));
    if (gates.adopt(briefs)) console.log(`plan gates: started the hub's record from ${briefs.length} brief${briefs.length === 1 ? '' : 's'}`);
  } catch (e) { console.error('plan gates:', e.message); }
}

// Before the first state, while macOS has not said within the grace
// (access.GRACE_MS, 3 s) whether the board may read a protected folder,
// every request is answered at once with 503 and the folder, never held.
// After it the board serves without that folder (server/access.mjs guard):
// nothing ever waits on it.
function accessWait(req, res, url) {
  const w = !snapshot.generatedAt && access.asking();
  if (!w) return false;
  const words = access.waitingWords(w, homes.sayLocal);
  const body = { starting: true, waitingFor: homes.sayLocal(w), folder: access.label(w), path: w, settings: access.SETTINGS_FILES, error: words };
  const page = req.method === 'GET' && !url.pathname.startsWith('/api/') && (url.pathname === '/' || url.pathname.endsWith('.html'));
  if (page) {
    res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '2' });
    res.end(`<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>Ravenry is starting</title><body style="font:15px -apple-system,system-ui,sans-serif;margin:15vh auto;max-width:34em;padding:0 16px;line-height:1.5"><h1 style="font-size:20px">Ravenry is starting</h1><p>${words.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</p></body>\n`);
    return true;
  }
  res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '2' });
  res.end(JSON.stringify(body));
  return true;
}

async function tick() {
  if (ticking) { wantTick = true; return; }
  ticking = true;
  const tp = startlog.tickPhases(tickNo + 1);
  try {
    tickNo++;
    tp.mark('registry');
    reloadRegistry();
    // The protected folders the projects are in are asked for, off the main
    // thread (server/access.mjs). The first state waits for their answer up
    // to the grace (3 s), never longer: past it the board is built without
    // a folder not answered (the guard fails its reads at once) and the
    // answer, when it comes, ticks again.
    access.ask(accessFolders());
    if (!snapshot.generatedAt && access.asking()) { setTimeout(() => { wantTick = true; void tick(); }, access.GRACE_MS + 50).unref(); return; }
    // The plan gates start from the briefs once: only when every folder has its answer.
    if (!gatesAdopted && !access.anyWaiting()) { gatesAdopted = true; adoptGates(); }
    const now = Date.now();
    // Without cmux the board still shows what the hook events say.
    let workspaces = [];
    let cmuxError = null;
    tp.mark('cmux workspaces');
    try { workspaces = await term.cmux.listWorkspaces(); } catch (e) { if (!reg) throw e; cmuxError = String(e.message || e); }
    const cmuxOk = !cmuxError;
    // In iTerm2 mode and Rex mode cmux is never asked (term.cmux answers
    // "nothing"), and a read is whole unless the board's terminal could not be asked.
    const driven = term.BOARD === 'cmux';
    tp.mark('cmux hooks');
    const hooks = cmuxOk ? (await term.cmux.listHookSessions()).filter((h) => h.active || h.surfaceId) : [];
    tp.mark('cmux sidebars');
    if (cmuxOk) await refreshSidebars(workspaces, !reg);
    tp.mark('events');
    const evAll = events.scan();
    // A session that ended in one place but runs on in another is not ended (events.outlivedEnds).
    for (const m of events.outlivedEnds(evAll, procState.procs)) if (!outlivedSaid.has(m.sessionId)) { outlivedSaid.add(m.sessionId); console.log(`sessions: ${m.sessionId.slice(0, 8)} ended in one place but runs on in ${m.terminal} (process ${m.pid})`); }
    tp.mark('other terminals');
    await refreshOtherTabs(evAll);
    // Pane sessions no event tells of (paneSessions): rows, folders and
    // loose cards as if they had reported, nothing else.
    // After the panes are listed: each pane's own state names its session.
    const paneOnly = paneSessions(evAll);
    const evPanes = paneOnly.size ? new Map([...evAll, ...paneOnly]) : evAll;
    tp.mark('surfaces');
    const fullRead = driven ? cmuxOk : !(otherTabs[term.BOARD] && otherTabs[term.BOARD].ok === false);
    if (cmuxOk && (!reg || reg.settings.autoImport !== false)) {
      try {
        const res = registry.importWorkspaces(reg, workspaces, (w) => workspaceCwd(w, hooks, evAll), (w) => reserved.has(w.title));
        reg = res.reg;
        regSeen = regMtime();
        if (res.added.length) console.log('registry: added', res.added.map((p) => p.name).join(', '));
      } catch (e) {
        // A refused save (registry.save) leaves the file as it is; the board
        // keeps going on what it has.
        if (e.code !== 'EREFUSED' || !reg) throw e;
      }
    }
    if (!driven && reg.settings.autoImport !== false) importFolders(evPanes);
    // The first look at registered projects with no projects root set: the
    // folder most of them share becomes the setting.
    const adopted = projectsRoot.adopt(reg);
    if (adopted) reg = adopted;
    const mine = workspaces.filter((w) => reg.projects.some((p) => !p.hidden && (p.workspaces || []).includes(w.id)));
    // Workspaces no project lists are read the same way, so a session waiting
    // there (Codex's "Trust this folder?") shows as a folder.
    unowned = unownedWorkspaces(workspaces, hooks, evAll);
    for (const [sid, at] of liveWant) if (Date.now() - at > LIVE_WANT_MS * 6) liveWant.delete(sid);
    await refreshSurfaces([...mine, ...workspaces.filter((w) => unowned.some((u) => u.workspaces[0] === w.id))], hooks);
    const live = new Set(workspaces.flatMap((w) => w.surfaces.map((x) => x.id)));
    const bySurface = new Map([...events.bySurface(evAll)].filter(([sid]) => live.has(sid)));
    // Sessions some open tab already names, so none shows twice.
    const claimed = new Set([...bySurface.values()].map((e) => e.sessionId));
    for (const h of hooks) if (h.surfaceId && live.has(h.surfaceId) && h.sessionId) claimed.add(h.sessionId);
    for (const [sid, b] of bindings) if (live.has(sid) && b.value && b.value.sessionId) claimed.add(b.value.sessionId);
    // One session per open iTerm2 or Rex tab: the newest that reported from it (a
    // /clear starts a new session id in the same tab).
    const newestInTab = new Map();
    for (const e of evAll.values()) {
      const t = otherTab(e);
      if (!t) continue;
      const prev = newestInTab.get(t.id);
      if (!prev || e.lastEventAt > prev.lastEventAt) newestInTab.set(t.id, e);
    }
    for (const e of evAll.values()) { const t = otherTab(e); if (t && newestInTab.get(t.id) !== e) claimed.add(e.sessionId); }
    ev = { all: evAll, paneOnly, bySurface, claimed, live, cmuxOk: driven && cmuxOk, tabs: otherTabs };
    // A Move here that waited for a turn to end (moveSession).
    if (moves.size) runMoves();
    // Workers on cards (server/workers.mjs): their status, their permission requests as cards, before the projects read them.
    try { await workers.poll(); } catch (e) { console.error('workers:', e.message); }
    // The plan usage meter (server/planusage.mjs): what each worker's stream said of its plan, and the newest Codex rollout's.
    try { planUsageCollect(); } catch (e) { console.error('usage:', e.message); }
    tp.mark('outside alive');
    await refreshOutsideAlive(evAll);
    tp.mark('markers');
    const held = holdersInPanes(evAll);
    // Said once per change: when sessions get tied to their Ravenry panes
    // (how long after the hub started shows how soon a pane shows).
    if ([...held.keys()].some((k) => !paneHolders.has(k))) console.log(`sessions: ${[...held.keys()].filter((k) => !paneHolders.has(k)).map((k) => `${k.slice(0, 8)} in pane ${held.get(k).pane}`).join(', ')}, ${Math.round(process.uptime() * 1000)} ms after start`);
    paneHolders = held;
    startedfor.bind([...evAll.values()].map((e) => [e.sessionId, tabIdOf(e)]));
    const wsById = new Map(workspaces.map((w) => [w.id, w]));
    const settings = reg.settings;
    markers = handoff.listMarkers();
    tabsNext = [];
    picBudget = 3;
    tp.mark('programs');
    progRecs = programRecs(evAll);
    tp.mark('loose sessions');
    loose = looseSessions(evPanes);
    // A program in no project's folder: a card of its own, as a session in
    // no project gets.
    {
      const taken = new Set([...reg.projects.map((p) => p.id), ...loose.map((p) => p.id)]);
      for (const r of progRecs) if (!r.owner) loose.push(programs.looseCard(r, taken));
    }
    tp.mark('work folders');
    // An unowned workspace is on the board only while a session runs in it.
    // Each session's work folder (from its transcript's tool calls; read in
    // full once, then only what was added): read here, one session at a
    // time, giving the event loop back as it goes (slice.mjs); every project's build
    // below asks for all of them, and the first one used to read them all
    // at once (seconds on big transcripts).
    {
      for (const e of evAll.values()) {
        const tp = transcriptOf(e);
        if (tp) { try { realFolder(tp, e); } catch { /* read again in the build */ } }
        await slice.breathe();
      }
    }
    // Project by project, giving the event loop back as it goes (slice.mjs): the
    // board answers HTTP while a big set of projects is read (2026-11-07,
    // a first tick held the main thread for tens of seconds).
    try { approvedRuns = runsOf(checkpoints.list(), (pane) => term.tabIdFor('ravenry', pane)); } catch (e) { approvedRuns = new Map(); console.error('approved runs:', e.message); }
    const build = async () => {
      const out = [];
      for (const p of [...reg.projects.filter((x) => !x.hidden), ...loose, ...unowned]) {
        // Its name in a stall line (startlog: the phase a held main thread was in).
        startlog.phase(`tick ${tickNo}: projects: ${p.id}`);
        out.push(buildProject(p, wsById, hooks, settings, now));
        await slice.breathe();
      }
      return out.filter((p) => !p.unowned || p.sessions.length);
    };
    tp.mark('projects');
    personAtByTab.clear();
    let projects = await build();
    if (noticeWritten(projects)) { tabsNext = []; projects = await build(); }
    // A fresh session the board started: resumed once seen, else its error.
    if ([...markers.values()].some((m) => m.state === 'written' && m.resumeLaunchedAt && !m.resumeError) && await confirmStarts()) { tabsNext = []; projects = await build(); }
    boardTabs = tabsNext;
    tp.mark('sessions view');
    if (cmuxOk) lastWorkspaces = workspaces;
    if (tickNo <= 3) console.log(`tick ${tickNo}: ${Date.now() - now} ms, ${Math.round(process.uptime() * 1000)} ms after start`);
    let sessionsView;
    try { sessionsView = await buildSessions(cmuxOk ? workspaces : [], hooks, settings, now, projects); } catch (e) {
      console.error('sessions view:', e.message);
      sessionsView = { at: procState.at, error: String(e.message || e), idleHours: Number(settings.idleHours) || 24, totalKb: 0, count: 0, idleCount: 0, idleKb: 0, rows: [], closed: [], result: null, closing };
    }
    const c = cfg();
    // The Rules tab counts the repeats waiting in Suggested.
    const views = { ideas: ideas.count(), rules: repeats.visibleCount(c), ship: shipWaiting };
    // Phone alerts and Mac notifications (server/alerts.mjs): a project that
    // moved into Needs you starts a send that never holds up the tick. Only on a full read: a
    // tick without cmux sees fewer sessions and would make false moves.
    tp.mark('alerts');
    if (fullRead) { try { alerts.observe(projects, { now, boardUrl: boardUrl(), carded: cardedTabs() }); } catch (e) { console.error('alerts:', e.message); } }
    // A card whose session the person wrote to after it went out is
    // withdrawn: answered in the terminal (server/terminalanswer.mjs).
    try { withdrawAnswered(projects); } catch (e) { console.error('checkpoints:', e.message); }
    // An app's alert for a checkpoint that closed comes off the phone (server/push.mjs).
    try { push.syncCheckpoints(checkpoints.list().filter((c) => c.state === 'open').map((c) => c.id)); } catch (e) { console.error('push:', e.message); }
    // The sidebar's pages (server/pages.mjs): read again when a file
    // changed, with each one's number from its items.
    pagesProjects = projects;
    pagesSessions = sessionsView;
    let pageRows = [];
    tp.mark('pages');
    try { pages.refresh(); pageRows = pages.navRows(); } catch (e) { console.error('pages:', e.message); }
    // Pieces of work (server/works.mjs): the plans promoted, each session
    // mapped to its piece of work, then each one's calls (the checkpoints
    // keyed to it through its sessions).
    tp.mark('works');
    let workPass = [];
    try { workPass = works.build(projects); } catch (e) { console.error('works:', e.message); }
    const cpView = checkpointsView(projects);
    let workList = [];
    const ckOn = checker.settingsOf(settings).on;
    try { workList = works.finish(workPass, cpView, { checker: { on: ckOn, viewOf: (id) => checker.viewOf(id, { now }) }, back: (id, checks) => sendback.viewOf(id, checks) }); } catch (e) { console.error('works:', e.message); }
    // A worker whose runner died and was not started again (server/workers.mjs): its piece of work still says cards, and why.
    for (const w of workList) if (!w.stream) { const ws = workers.streamOfWork(w.id); if (ws) w.stream = ws; }
    // The checker (server/checker.mjs, docs/CHECKER.md step 3): only while its setting is on does a run start;
    // off, a run left is stopped. It works beside the tick (a clone, a pane), never holding it up.
    if (ckOn || checker.summary(settings).running || checker.summary(settings).queued) checkerTick(workList, settings, projects);
    // Back to the worker (server/sendback.mjs, step 5): a failure goes back to the work's own worker session, up to
    // its rounds, then waits for the person; with the checker off nothing goes back by itself. Beside the tick too.
    sendback.tick(workList, { on: ckOn, onSince: settings.checkerOnAt || null, now }).catch((e) => console.error('sendback:', e.message));
    // A piece of work's own worktree (docs/CHECKER.md section 7): an Accept a restart left, a worktree kept after its Accept.
    try { worktreeTick(workList); } catch (e) { console.error('works: worktrees:', e.message); }
    // The sidebar, ready to draw (server/sidebar.mjs): its sections, rows and
    // order. Built before the Desk, which takes every group and count from it.
    sidebar.withGroups(projects);
    const marks = sidebar.marksOf(projects, cpView, { reviewFiles, now });
    const sidebarView = sidebar.build(projects, { threshold: registry.handoffSettings(settings).handoffThreshold ?? 50, marks, now });
    // The Desk's live sessions (server/works.mjs deskView): each session and
    // project where the sidebar puts it, drawn the Desk's way.
    let deskList = { sessions: [], projects: [], waits: [], counts: { ...sidebarView.counts } };
    // A Back to you row carries the session's whole last reply, from the
    // transcript this tick already read (no read of its own).
    const replyOf = (pid, sf) => { const b = boardTabs.find((x) => x.project.id === pid && x.s.surfaceId === sf); const t = b && b.s.transcript; return t ? t.reply || t.lastText || null : null; };
    // A done-when the session drafted when asked (server/checkdrafts.mjs),
    // forgotten once its session leaves the Desk or joins a piece of work
    // (only on a tick that read every tab).
    if (fullRead) {
      try {
        const keep = new Set(projects.flatMap((pr) => pr.sessions.filter((x) => works.liveForDesk(x) && !works.workOf(pr.id, x.surfaceId)).map((x) => x.surfaceId)));
        if (checkdrafts.prune((sf) => keep.has(sf))) console.log('desk: a done-when draft forgotten, its session gone or made a piece of work');
      } catch (e) { console.error('desk: drafts:', e.message); }
    }
    // What a session said the person does next (`ravenry next`, server/
    // sessionnext.mjs): done with once the person wrote to it after, or a
    // turn that ended after it left a card open; forgotten once its session
    // leaves the Desk (only on a tick that read every tab).
    const tabOf = (pid, sf) => boardTabs.find((x) => x.project.id === pid && x.s.surfaceId === sf);
    try {
      const openPanes = new Set(cpView.filter((c) => c.state === 'open').map((c) => c.surfaceId).filter(Boolean));
      for (const sf of sessionnext.surfaces()) {
        const b = boardTabs.find((x) => x.s.surfaceId === sf);
        const t = b && b.s.transcript;
        if (t && sessionnext.settle(sf, { askAt: t.lastAsk && t.lastAsk.at, turnEndAt: t.lastTurnEndAt, cardOpen: openPanes.has(sf) })) console.log(`desk: ${sf}'s next step done with, the person wrote to it or a card stands for it`);
      }
      if (fullRead) {
        const keep = new Set(projects.flatMap((pr) => pr.sessions.filter((x) => works.liveForDesk(x)).map((x) => x.surfaceId)));
        if (sessionnext.prune((sf) => keep.has(sf))) console.log('desk: a next step forgotten, its session gone');
      }
    } catch (e) { console.error('desk: next steps:', e.message); }
    // A working session's You asked and Made so far (server/sessionsofar.mjs):
    // from its transcript as this tick read it, its cards, the decisions it
    // recorded and the commits in its folder (git read in the background).
    let cardsAll = null, ledger = null;
    const soFarOf = (pid, sf) => {
      const b = tabOf(pid, sf);
      const t = b && b.s.transcript;
      const ask = askOf(t);
      if (!ask) return { asked: null, made: [], commits: 0 };
      const machine = b ? sessionMachine(b.s) : null;
      const pane = paneOfSurface(sf);
      if (!cardsAll) cardsAll = checkpoints.list({ all: true });
      // A pane is named on its own machine: a card is this session's by both (docs/REMOTE.md, F3).
      const cards = pane ? cardsAll.filter((c) => c.pane === pane && (c.machine || null) === machine) : [];
      if (!ledger) ledger = decisions.load();
      const wt = worktrees.bySurface(sf);
      const folder = machine ? null : (t && t.cwd) || (wt && wt.folder) || (b && b.project.folder) || null;
      const commits = folder ? sofar.commitsSince(folder, ask.at, { onChange: () => { wantTick = true; setTimeout(tick, 30); } }) || [] : [];
      const m = sofar.madeSoFar({ askAt: ask.at, commits, cards, decisions: ledger, pane });
      return { asked: { text: ask.text, at: ask.at, then: sofar.thenCard(cards, ask.at) }, made: m.items, commits: m.commits };
    };
    try { deskList = works.deskView(projects, workList, cpView, { now, sidebar: sidebarView, marks, replyOf, draftOf: checkdrafts.view, soFarOf, nextOf: sessionnext.view, settings: { handbackHours: settings.handbackHours, ...registry.handoffSettings(settings) } }); } catch (e) { console.error('desk:', e.message); }
    try { keepCardRows(deskList, cpView); } catch (e) { console.error('desk: cards:', e.message); }
    try { awayRows(deskList, cpView, fullRead); } catch (e) { console.error('desk: away:', e.message); }
    tp.mark('snapshot');
    if (!snapshot.generatedAt) console.log(`start: first state built, ${Date.now() - startlog.T0} ms after start`);
    snapshot = { generatedAt: new Date(now).toISOString(), boardBuild: boardBuild(), pages: pageRows, cmuxOk, board: { kind: term.BOARD, name: term.nameOf(term.BOARD), installed: term.BOARD_INSTALLED }, hooks: hooksState(), error: cmuxError ? 'cmux did not answer: ' + cmuxError : !fullRead ? `${term.nameOf(term.BOARD)} could not be asked: ${otherTabs[term.BOARD].error}` : null, events: evAll.size, registryPath: short(registry.REGISTRY_PATH), settings: registry.handoffSettings(settings), assistants: assistantsView(), projectsRoot: projectsRoot.view(reg), alerts: alerts.status(), views, sessions: sessionsView, projects, works: workList, checker: checker.summary(settings, { installed: checkerInstalled() }), talk: talk.view({ who: talkWho(workList, settings) }), desk: deskList, machines: remoteinstall.view(), homes: homesNow(), checkpoints: cpView, access: access.view(homes.sayLocal), usage: planUsageView(projects) };
    // Conversations (server/talks.mjs, hub/docs/TALKS.md): each one's row, and its piece of work named with it.
    try {
      const of = talks.byWork();
      for (const w of snapshot.works || []) w.talk = of.get(w.id) || null;
      snapshot.talks = { rows: talks.rows() };
    } catch (e) { console.error('talks:', e.message); snapshot.talks = { rows: [] }; }
    // Session names (server/sessionnames.mjs): the Mac app reads the table
    // again (GET /api/session-names) when the rev changes.
    try {
      const livePids = procState.at ? new Set(procState.procs.map((x) => x.pid)) : null;
      const named = sessionNames.note(nameStore, sessionNames.readNameFiles(sessionNames.sessionsDir(), nameFiles), evAll, livePids, now);
      if (nameStore.dirty && (named || now - nameStore.savedAt > 60000)) sessionNames.save(nameStore);
    } catch (e) { console.error('session names:', e.message); }
    snapshot.sessionNames = { rev: nameStore.rev || 0 };
    snapshot.sidebar = sidebarView;
    // The feed for programs (server/feed.mjs, GET /api/feed: ravenry events),
    // only from a full read, so a session a partial one missed is not ended.
    if (fullRead) { try { feed.observe(projects, marks, now); } catch (e) { console.error('feed:', e.message); } }
    // The assistant each project's next new session starts (Revive, New
    // session, a plan's start), for the New session switch's line; and the
    // one it is set to (its own, else startWith), for the meta line's "New
    // sessions:" switch, which shows the choice even when the board starts
    // the other because it is not installed (`assistantNote`). Both come
    // from continueChoice, as continueLaunch's do, so the switch shows what
    // the next start runs.
    for (const pv of snapshot.projects) {
      const rp = reg.projects.find((x) => x.id === pv.id);
      if (!rp) continue;
      const ch = asst.continueChoice(settings, rp);
      pv.assistant = ch.kind;
      pv.assistantWants = ch.wanted;
      pv.assistantNote = ch.fallback ? ch.note : null;
      // The model each assistant's next new session starts with here (New session's Model), null for its default.
      pv.models = Object.fromEntries(asst.KINDS.map((k) => [k, models.projectModel(rp, k)]));
      // The assistant and model its checker runs on (server/checker.mjs): its own, else the setting's; `checkerOwn` when it has one.
      const ck = checker.checkerFor(rp, settings);
      pv.checkerAssistant = ck.assistant;
      pv.checkerModel = ck.model;
      pv.checkerModelName = checkerRunners.modelSaid(ck.assistant, ck.model);
      pv.checkerOwn = ck.own;
    }
    snapshot.startModels = startModels();
    // Resume after a restart (SESS-053): what runs now, written down, and the card.
    try { restartObserve(now); } catch (e) { console.error('restart:', e.message); }
    // Where every client opens (server/openon.mjs): the project of the
    // session the person used last (typed to, answered a card of, opened on
    // any device), else the one active last.
    try {
      const evOf = (x) => (x.sessionId && evPanes.get(x.sessionId)) || null;
      snapshot.openOn = openon.pick(snapshot.projects, {
        typedAt: (_p, x) => { const w = personAtByTab.get(x.surfaceId); return w && w.read ? w.at : (evOf(x) || {}).lastPromptAt || null; },
        activeAt: (_p, x) => (evOf(x) || {}).lastEventAt || x.since || null,
        checkpoints: checkpoints.list({ all: true }),
        tabOf: (cp) => (cp.pane ? term.tabIdFor('ravenry', cp.pane) : null),
        opened: openon.lastOpened(),
      });
    } catch (e) { console.error('open on:', e.message); snapshot.openOn = null; }
    // The calls the person saw and left unanswered (server/seen.mjs, the seen-cards picture B): each client folds them.
    try { snapshot.deskSeen = seenCards.view(seenCards.liveKeys(snapshot)); } catch (e) { console.error('seen:', e.message); snapshot.deskSeen = {}; }
    if (process.env.MC_NO_AUTOSTART !== '1') autoStarts(workspaces, cmuxOk);
    retryHandoffs(projects);
    endOldSessions(projects).catch((e) => console.error('hand-off end:', e.message));
  } catch (e) {
    snapshot = { ...snapshot, cmuxOk: false, error: 'The board could not read its terminals: ' + String(e.message || e), generatedAt: new Date().toISOString() };
    console.error('tick:', e.message);
  } finally {
    tp.done();
    ticking = false;
  }
  const j = JSON.stringify(snapshot);
  if (j !== snapshotJson) {
    snapshotJson = j;
    sendState(j);
  }
  if (wantTick) { wantTick = false; setTimeout(tick, 50); }
}

// ------------------------------------------------------------ resume after a restart
// server/restart.mjs, SESS-053. Each tick: the sessions a process holds on
// this computer now, with what the card needs to resume each in its folder
// with its assistant and model, written to running.json; the card itself
// from restart.json while it has rows.

const restartMachine = () => word(process.platform === 'darwin' ? 'restart.machineMac' : 'restart.machineOther');
const restartView = () => (procState.at ? restart.cardView(restartKeep.offer, { queue: restartQueue, busy: restartBusy, machine: restartMachine() }) : null);

function restartObserve(now) {
  if (procState.at) {
    const iso = new Date(now).toISOString();
    const prev = new Map(restartKeep.sessions.map((e) => [e.sessionId, e]));
    const live = [];
    for (const [sid, h] of heldConversations()) {
      let row = null, pr = null;
      for (const q of snapshot.projects || []) { const x = (q.sessions || []).find((y) => y.sessionId === sid); if (x) { row = x; pr = q; break; } }
      if ((row && row.machine) || (pr && pr.machine)) continue;
      const e = ev.all.get(sid) || null;
      const was = prev.get(sid) || {};
      const own = pr && !pr.unowned ? { id: pr.id, name: pr.name, folder: pr.folder } : h.project ? { id: h.project.id, name: h.project.name, folder: h.project.folder } : null;
      const folder = h.cwd || (e && e.cwd) || (own && own.folder) || was.folder || null;
      const working = row ? row.state === 'working' : !!was.working;
      live.push({
        sessionId: sid, assistant: h.kind, model: (row && row.model) || was.model || null, folder,
        projectId: own ? own.id : was.projectId || null, project: own ? own.name : was.project || (folder ? path.basename(folder) : null),
        topic: (row && row.topic) || was.topic || null,
        startedAt: was.startedAt || h.proc.startedAt || (e && e.startedAt) || iso, lastSeenAt: iso,
        working, doing: working ? (row && row.words && row.words.headline) || was.doing || null : null,
      });
    }
    restartKeep.observe(live, { now, ended: (sid) => { const e = ev.all.get(sid); return e && e.endedAt ? e.endReason || 'other' : null; }, resuming: restartBusy });
  }
  snapshot.restart = restartView();
}

// The card's state to every client at once (a resume moved on), between ticks.
function pushRestart() {
  snapshot.restart = restartView();
  const j = JSON.stringify(snapshot);
  if (j !== snapshotJson) {
    snapshotJson = j;
    sendState(j);
  }
}

// Resume, and Resume all (POST /api/restart/resume { sessionId?, cols, rows }):
// each through the resume path every Continue takes (resumeSession: never a
// second copy of a conversation open somewhere), one at a time, in the
// card's order, each in its folder with its assistant and model.
function restartResume(body) {
  const b = body && typeof body === 'object' ? body : {};
  const rows = restartKeep.rows;
  if (!rows.length) return { ok: false, status: 404, error: 'There is nothing to resume.' };
  const size = (n) => (Number.isInteger(n) && n >= 1 && n <= 4096 ? n : null);
  if (size(b.cols) && size(b.rows)) restartGrid = { cols: b.cols, rows: b.rows };
  let want;
  if (b.sessionId != null) {
    const sid = String(b.sessionId).toLowerCase();
    const r = rows.find((x) => x.sessionId === sid);
    if (!r) return { ok: false, status: 404, error: 'That session is not on the card.' };
    want = [r];
  } else want = rows;
  const added = [];
  for (const r of want) {
    if (r.state === 'back' || restartBusy === r.sessionId || restartQueue.includes(r.sessionId)) continue;
    restartQueue.push(r.sessionId);
    added.push(r.sessionId);
  }
  console.log(`restart: resume ${b.sessionId ? 'one' : 'all'}: ${added.length} queued (${restartQueue.length} waiting)`);
  void restartRun();
  pushRestart();
  return { ok: true, queued: added, restart: snapshot.restart };
}

async function restartRun() {
  if (restartBusy) return;
  while (restartQueue.length) {
    const sid = restartQueue.shift();
    const row = restartKeep.row(sid);
    if (!row || row.state === 'back') continue;
    restartBusy = sid;
    pushRestart();
    let r;
    const t0 = Date.now();
    try {
      r = await resumeSession({ projectId: row.projectId, sessionId: sid, ...restartGrid, model: row.model }, { known: { kind: row.assistant || 'claude', cwd: row.folder || null } });
    } catch (e) { r = { ok: false, error: String(e.message || e) }; }
    // Back once the assistant reports from it (its SessionStart), so the
    // next one starts after it, never beside it; a pane that says nothing
    // in 20 s is taken as back all the same.
    if (r.ok && !r.already) {
      const end = Date.now() + 20000;
      const heard = () => { const e = ev.all.get(sid); return !!(e && Date.parse(e.lastEventAt || 0) >= t0 - 1000); };
      while (!heard() && Date.now() < end) { await new Promise((res) => setTimeout(res, 150)); if (!ticking) void tick(); }
    }
    restartKeep.settle(sid, r.ok ? { ok: true, pane: r.pane && r.pane.id ? r.pane.id : null, surfaceId: r.surfaceId || null, projectId: r.projectId || null } : { ok: false, error: r.error });
    console.log(`restart: ${sid} (${row.project || '?'}): ${r.ok ? `back in ${r.surfaceId}${r.already ? ' (it was open already)' : ''}` : `not resumed (${r.status || 500}): ${r.error}`}`);
    restartBusy = null;
    pushRestart();
  }
  wantTick = true; setTimeout(tick, 30);
}

// Dismiss (POST /api/restart/dismiss): the card goes; each session not back
// is in Recently closed (SESS-021) with Reopen, in its folder with its
// assistant and model.
function restartDismiss() {
  restartQueue.length = 0;
  const left = restartKeep.dismiss();
  const at = new Date().toISOString();
  for (const r of left) {
    try {
      sess.writeClosed({ id: r.sessionId, cwd: r.folder || null, workspaceId: null, workspaceRef: null, workspace: null, surfaceId: null, term: 'ravenry', termSession: null,
        project: r.project || null, projectId: r.projectId || null, label: r.project || (r.folder ? path.basename(r.folder) : 'Session'), lastLine: r.topic || null,
        memKb: 0, pid: null, closedAt: at, assistant: r.assistant || 'claude', model: r.model || null, restart: true });
    } catch (e) { console.error('restart: dismiss', r.sessionId, e.message); }
  }
  console.log(`restart: dismissed, ${left.length} session(s) in Recently closed`);
  wantTick = true; setTimeout(tick, 30);
  pushRestart();
  return { ok: true, closed: left.map((r) => r.sessionId) };
}

// ------------------------------------------------------------ sessions and memory
// The Sessions page and the top-bar readout (docs/SESSIONS.md): every claude
// process, the session it holds, its memory, and whether it is idle.

function refreshProcs() {
  if (procBusy) return procBusy;
  procBusy = (async () => {
    try {
      const r = await sess.readProcesses();
      // Screens of Claude tabs the board does not poll (workspaces that are
      // not projects), so a half-typed reply or a dialog shows there too.
      const wsOf = new Map(lastWorkspaces.flatMap((w) => w.surfaces.map((x) => [x.id, w])));
      const want = r.procs.filter((p) => p.surfaceId && wsOf.has(p.surfaceId) && !screens.has(p.surfaceId));
      await term.pool(want, 6, async (p) => {
        const tab = { kind: 'cmux', workspaceId: wsOf.get(p.surfaceId).id, surfaceId: p.surfaceId };
        const text = await term.readScreen(tab, 40);
        const now = Date.now();
        const k = asst.kindOf(p.assistant);
        extraScreens.set(p.surfaceId, { text, at: now, assistant: k, prompt: text != null ? await asst.judgeRead(k, tab, asst.parseScreen(text, k), now) : null });
      });
      for (const id of [...extraScreens.keys()]) if (!r.procs.some((p) => p.surfaceId === id)) { extraScreens.delete(id); if (!screens.has(id)) asst.forget(id); }
      if (!procState.at) console.log(`sessions: first process list, ${r.procs.length} session process(es), ${Math.round(process.uptime() * 1000)} ms after start`);
      procState = { ...r, error: null };
    } catch (e) {
      procState = { ...procState, error: String(e.message || e) };
      console.error('sessions:', procState.error);
    } finally {
      procBusy = null;
    }
    // The next tick now, not at the next interval: a fresh process list
    // ties sessions to their panes (2 s sooner after an update).
    wantTick = true;
    if (!ticking) setTimeout(tick, 20);
  })();
  return procBusy;
}

// The session of a process (sess.mapProcess), with what the daemon says of
// the pane it runs in. Of two processes in one pane, the pane's state is the
// first one's: an assistant a session starts (`claude -p`) has its pane too.
function mapProc(p, { evAll = ev.all, hooks = [], boardTab = null } = {}) {
  const tabs = p.ravenryId && otherTabs.ravenry ? otherTabs.ravenry.tabs : null;
  const tab = tabs ? tabs.get(term.tabIdFor('ravenry', p.ravenryId)) || null : null;
  const inside = tab && procState.procs.some((x) => x !== p && x.pid !== p.pid && x.ravenryId === p.ravenryId && x.startedAt < p.startedAt && !endedProcs.has(`${x.pid}@${x.startedAt}`));
  return sess.mapProcess(p, { evAll, hooks, boardTab, agent: tab && !inside ? tab.agent : null, own: sessionNames.processSession });
}

// The sessions running in a Ravenry pane here that no event tells of: a
// process the last process list found in a pane (RAVENRY_PANE), whose
// session has no events (no hook has fired since the hub started and the
// daemon's reports no longer hold it, or no hooks at all). Each is a
// summary as events.summarize makes, from the process: its pane, folder,
// assistant and start, and the session id its pane's state, Claude Code's
// own file of the process or its launch argument gives, else "pane-<pane>" with `anon` (its row has no session
// id). So the board lists every pane session from the start, never waiting
// for a hook event (2026-11-08: after an update restarted the hub, a session in a pane
// showed nowhere until it was typed into).
function paneSessions(evAll) {
  const out = new Map();
  for (const p of procState.procs) {
    if (!p.ravenryId || endedProcs.has(`${p.pid}@${p.startedAt}`)) continue;
    const m = mapProc(p, { evAll });
    const sid = (m && m.sessionId) || p.argvSession || null;
    if (sid && evAll.has(sid)) continue; // its events place it (buildProject's events loop)
    const id = sid || `pane-${p.ravenryId}`;
    if (out.has(id)) continue;
    out.set(id, {
      ...events.summarize(id, []), assistant: p.assistant || null, cwd: p.cwd || null, pane: p.ravenryId, terminal: 'ravenry', terminalId: p.ravenryId,
      startedAt: p.startedAt || null, pid: p.pid, pidAt: p.startedAt || null, lastEventAt: p.startedAt || null, fromPane: true, named: m ? m.method : 'launch argument', anon: !sid,
    });
  }
  return out;
}

function holdersInPanes(evAll) {
  const out = new Map();
  for (const p of procState.procs) {
    if (!p.ravenryId || endedProcs.has(`${p.pid}@${p.startedAt}`)) continue;
    const m = mapProc(p, { evAll });
    if (m && m.sessionId && !out.has(m.sessionId)) out.set(m.sessionId, { pane: p.ravenryId, pid: p.pid });
  }
  return out;
}

// Which sessions in a terminal outside Ravenry still have their process:
// one `ps -p` over their hooks' pids. A process that ended there makes the
// Sessions page read the processes again.
async function refreshOutsideAlive(evAll) {
  const pids = [...evAll.values()].filter((e) => !e.endedAt && e.pid && termOf(e) !== 'ravenry' && !e.machine).map((e) => e.pid);
  const now = await sess.alivePids(pids);
  if (!now) return;
  if (outsideAlive && [...outsideAlive].some((p) => !now.has(p))) refreshProcs();
  outsideAlive = now;
}

// A tick that has finished by the time this resolves (after a close).
async function freshTick() {
  while (ticking) await new Promise((r) => setTimeout(r, 40));
  await tick();
}

function idleMsFor(id, settings) {
  const o = sess.idleOverrides().get(id);
  return o != null ? o : (Number(settings.idleHours) || 24) * 3600000;
}

// What a session's state rests on, for one process: the board's own reading
// when the session is in a project tab, else read here the same way.
function sessionInfo(sid, p, tab, b, settings, now) {
  const e = ev.all.get(sid) || null;
  if (b) {
    return {
      st: b.s.st, t: b.s.transcript, ev: e, marker: b.s.marker || markers.get(sid) || null, screen: b.s.screen, startedAt: p.startedAt,
      project: b.project, waitingOn: b.waitingOn, words: sessionWords(b.project, b.waitingOn, b.s, now), topic: b.s.topic, cwd: b.s.cwd || p.cwd,
    };
  }
  const kind = asst.kindOf(e || p.assistant);
  const tp = e ? transcriptOf(e) : asst.findTranscript(kind, sid, p.cwd);
  const t = tp ? asst.readTranscript(kind, tp) : null;
  const x = tab ? screens.get(p.surfaceId) || extraScreens.get(p.surfaceId) || null : null;
  const screen = judgedScreen(x);
  const title = asst.parseTitle(tab ? tab.s.title : '', kind);
  const st = eventState({ ev: e, screen, screenAt: x ? x.at : null, title, transcript: t }, settings, now)
    || { ...sessionState({ screen, title, transcript: t, hook: null, who: asst.of(kind).SHORT }, settings, now), source: 'screen' };
  const where = e || { sessionId: sid, cwd: p.cwd };
  const own = eventOwner(where, realFolder(tp, where)) || loose.find((l) => l.sessionIds.includes(sid)) || null;
  const topic = sessionTopic({ kind, sessionId: sid, tp, t, tabTopic: title.topic, cwd: (e && e.cwd) || p.cwd, project: own && !own.loose ? own : null, surfaceId: p.surfaceId || null, handed: st.state === 'handed', machine: (e && e.machine) || null, usual: () => (t && t.title) || null });
  return { st, t, ev: e, marker: markers.get(sid) || null, screen, startedAt: p.startedAt, project: own || null, waitingOn: own ? own.waitingOn || null : null, words: null, topic, cwd: (e && e.cwd) || p.cwd };
}

function mixOf(st, waitingOn) {
  const k = SESSION_TO_PROJECT[st ? st.state : ''];
  return k || (waitingOn ? 'wait' : 'idle');
}

// One row per claude process, grouped the way the Sessions page shows them.
// Async only to give the event loop back every 50 ms: the first read of a
// session's transcripts (its work folder) takes a while on big ones.
async function buildSessions(workspaces, hooks, settings, now, projects) {
  const where = new Map();
  for (const w of workspaces) for (const s of w.surfaces) where.set(s.id, { w, s, kind: 'cmux' });
  // A process in an iTerm2 session or a Rex pane (ITERM_SESSION_ID or
  // REX_BLOCK in its environment).
  for (const kind of term.OTHER_KINDS) {
    const it = otherTabs[kind];
    const name = term.nameOf(kind);
    if (it && it.ok) for (const t of it.tabs.values()) where.set(t.id, { w: kind === 'cmux' ? { id: t.workspaceId, ref: t.workspaceRef, title: t.workspaceTitle } : { id: null, ref: name, title: name }, s: { id: t.id, title: t.title, type: 'terminal' }, kind });
  }
  // The tab this board itself runs in, outside cmux.
  const boardOther = [process.env.ITERM_SESSION_ID ? term.tabIdFor('iterm', process.env.ITERM_SESSION_ID) : null, process.env.REX_BLOCK ? term.tabIdFor('rex', process.env.REX_BLOCK) : null, process.env.RAVENRY_PANE ? term.tabIdFor('ravenry', process.env.RAVENRY_PANE) : null].filter(Boolean);
  const boardTab = new Map(boardTabs.filter((b) => b.s.terminal !== false).map((b) => [b.s.surfaceId, { sessionId: b.s.sessionId, method: b.s.method }]));
  const bySid = new Map(boardTabs.filter((b) => b.s.sessionId).map((b) => [b.s.sessionId, b]));
  const rows = [];
  for (let p of procState.procs) {
    await slice.breathe();
    // A process a move ended is gone, even before the process list says so.
    if (endedProcs.has(`${p.pid}@${p.startedAt}`)) continue;
    const otherKind = p.surfaceId ? null : p.ravenryId ? 'ravenry' : p.rexId ? 'rex' : p.itermId ? 'iterm' : null;
    const otherId = otherKind ? term.tabIdFor(otherKind, p[PROC_TAB[otherKind]]) : null;
    const tab = p.surfaceId ? where.get(p.surfaceId) || null : otherId ? where.get(otherId) || null : null;
    if (otherId) p = { ...p, surfaceId: otherId };
    const m = mapProc(p, { hooks, boardTab });
    const base = {
      pid: p.pid, startedAt: p.startedAt, memKb: p.rssKb, cwd: p.cwd, folder: homes.sayLocal(p.cwd), assistant: asst.kindOf(p.assistant),
      surfaceId: tab ? p.surfaceId : null, workspaceId: tab ? tab.w.id : null, workspaceRef: tab ? tab.w.ref : null, inCmux: !!tab && tab.kind === 'cmux',
      // The terminal the process runs in, from its environment (its tab or not).
      termKind: p.ravenryId ? 'ravenry' : p.rexId ? 'rex' : p.itermId ? 'iterm' : (otherId ? null : p.surfaceId) ? 'cmux' : null,
      sessionId: m ? m.sessionId : null, method: m ? m.method : null,
    };
    if (!m) {
      rows.push({ ...base, group: 'unmapped', mix: 'unmapped', label: sess.folderLabel(p.cwd), isFolder: true, unowned: true, projectId: null, state: 'unknown',
        line: `No session found for pid ${p.pid}`, tag: null, since: p.startedAt, closable: false, blocked: 'Not mapped to a session' });
      continue;
    }
    const info = sessionInfo(m.sessionId, p, tab, bySid.get(m.sessionId) || null, settings, now);
    const cls = sess.classify(info, idleMsFor(m.sessionId, settings), now);
    const sc = info.screen && info.screen.readable ? info.screen : null;
    let blocked = null;
    if (!tab) blocked = otherId ? `Its ${term.nameOf(otherKind)} tab is gone` : p.surfaceId ? (term.canDrive('cmux') ? 'Its cmux tab is gone' : 'In cmux') : `Outside ${term.nameOf(term.BOARD)}`;
    else if (p.surfaceId === process.env.CMUX_SURFACE_ID || boardOther.includes(p.surfaceId)) blocked = 'The tab this board runs in';
    else if (tab.kind === 'cmux' && !term.canDrive('cmux')) blocked = 'In cmux';
    else if (sc && !sc.claudeLive) blocked = 'Claude is not on screen in its tab';
    // Close idle ends Claude Code sessions only (docs/SESSIONS.md).
    if (!blocked && base.assistant !== 'claude') blocked = `Close idle ends Claude Code sessions only; end ${asst.nameOf(base.assistant)} in its tab`;
    rows.push({
      ...base, group: cls.group, tag: cls.tag || null, useWhy: cls.why || null, since: cls.since || cls.lastAt,
      // A session in a workspace no project lists is "Not in a project", as
      // on the project list (docs/design/CodexStage2.dc.html, section 2).
      label: info.project ? info.project.name : sess.folderLabel(info.cwd), isFolder: !info.project || !!info.project.unowned, unowned: !info.project || !!info.project.unowned, projectId: info.project ? info.project.id : null,
      line: cls.group === 'use' && info.words && info.words.line ? info.words.line : sess.lastLine({ t: info.t, marker: info.marker, cls, topic: info.topic }),
      state: info.st ? info.st.state : 'unknown', mix: mixOf(info.st, info.waitingOn), closable: !blocked, blocked,
    });
  }
  // Closing a tab ends every Claude in it; two in one tab are left alone.
  for (const r of rows) {
    if (r.surfaceId && r.closable && rows.some((x) => x !== r && x.surfaceId === r.surfaceId)) { r.closable = false; r.blocked = 'Two Claude processes share this tab'; }
  }
  sessRows = rows;
  // Memory per session on the project sheets: by session id, else by tab
  // when that tab's process names no other session.
  const bySession = new Map(rows.filter((r) => r.sessionId).map((r) => [r.sessionId, r]));
  const byTab = new Map(rows.filter((r) => r.surfaceId).map((r) => [r.surfaceId, r]));
  for (const pr of projects) {
    for (const x of pr.sessions) {
      const t = byTab.get(x.surfaceId);
      const r = (x.sessionId && bySession.get(x.sessionId)) || (t && (!t.sessionId || !x.sessionId) ? t : null);
      x.memKb = r ? r.memKb : null;
    }
  }
  const sum = (a) => a.reduce((n, r) => n + r.memKb, 0);
  const idle = rows.filter((r) => r.group === 'handed' || r.group === 'idle');
  return {
    at: procState.at, error: procState.error, idleHours: Number(settings.idleHours) || 24,
    totalKb: sum(rows), count: rows.length, idleCount: idle.length, idleKb: sum(idle),
    rows: rows.map(({ cwd, startedAt, ...r }) => r),
    closed: sess.listClosed(now),
    result: lastResult && now - Date.parse(lastResult.at) < 30 * 60000 ? lastResult : null,
    closing,
  };
}

// Right before closing one session: still that process, in that tab, and
// still idle by a fresh look at its screen, events, transcript and marker.
async function closeOne(id, workspaces, allow, settings) {
  const row = sessRows.find((r) => r.sessionId === id);
  const label = row ? row.label : id.slice(0, 8);
  const fail = (error) => ({ ok: false, id, label, error });
  if (allow && !allow.has(id)) return fail('This test board closes only its own test session.');
  if (!row) return fail('No running Claude process holds that session now.');
  if (!['handed', 'idle', 'left'].includes(row.group)) return fail('It is in use.');
  if (!row.closable) return fail(row.blocked || 'It cannot be closed from here.');
  const kind = term.kindOf(row.surfaceId);
  const name = term.nameOf(kind);
  let ws = null;
  let surface = null;
  if (kind === 'cmux') {
    ws = workspaces.find((w) => w.surfaces.some((x) => x.id === row.surfaceId));
    surface = ws && ws.surfaces.find((x) => x.id === row.surfaceId);
  } else {
    // Another terminal's tab (iTerm2, Rex), asked again right now.
    const t = await freshTab(row.surfaceId).catch(() => null);
    surface = t ? { id: t.surfaceId, title: t.title, type: 'terminal', sessionId: t.sessionId || null } : null;
    ws = { id: null, ref: name, title: name };
  }
  if (!surface || surface.type !== 'terminal') return fail(`Its ${name} tab is gone.`);
  const still = await sess.stillThere(row.pid, row.startedAt);
  if (!still) return fail('Its Claude process already ended.');
  const stillTab = still.surfaceId || (still.ravenryId ? term.tabIdFor('ravenry', still.ravenryId) : still.rexId ? term.tabIdFor('rex', still.rexId) : still.itermId ? term.tabIdFor('iterm', still.itermId) : null);
  if (stillTab !== row.surfaceId) return fail('Its process is not in that tab.');
  const tab = kind === 'cmux' ? { kind, workspaceId: ws.id, surfaceId: row.surfaceId } : { kind, surfaceId: row.surfaceId };
  // Close idle sessions closes Claude Code processes only (docs/SESSIONS.md).
  let screen = asst.parseScreen(await term.readScreen(tab, 40), 'claude');
  if (!screen.readable) return fail(`${name} could not read its tab, so it was left open.`);
  if (!screen.claudeLive) return fail('Claude is not at its prompt in that tab.');
  // Text in the prompt that the Sessions page did not show as half typed:
  // closing is fine over Claude's suggested reply, never over typed text.
  if (screen.draft && row.tag !== 'draft') {
    const v = await asst.surePrompt('claude', tab, screen);
    if (v.kind === 'draft') return fail('A reply is half typed in its prompt.');
    if (v.kind !== 'suggestion') return fail(`Its prompt holds text the board could not tell from a half-typed reply (${v.error || 'no answer'}), so it was left open.`);
    screen = asst.withPrompt('claude', screen, v);
  }
  const e = events.scan().get(id) || null;
  const tp = e ? transcriptOf(e) : asst.findTranscript('claude', id, row.cwd);
  const t = tp ? asst.readTranscript('claude', tp) : null;
  const now = Date.now();
  const title = asst.parseTitle(surface.title, 'claude');
  const st = eventState({ ev: e, screen, screenAt: now, title, transcript: t }, settings, now) || sessionState({ screen, title, transcript: t, hook: null }, settings, now);
  const cls = sess.classify({ st, t, ev: e, marker: handoff.readMarker(id), screen, startedAt: row.startedAt }, idleMsFor(id, settings), now);
  if (cls.group === 'use') return fail(`It is in use now (${cls.why}).`);
  // The record first, so a tab that closes always has its Reopen.
  sess.writeClosed({
    id, cwd: row.cwd, workspaceId: ws.id, workspaceRef: ws.ref, workspace: ws.title, surfaceId: row.surfaceId, term: kind, termSession: (surface && surface.sessionId) || null,
    project: row.isFolder ? null : row.label, projectId: row.projectId, label: row.label, lastLine: row.line,
    memKb: still.rssKb, pid: row.pid, closedAt: new Date().toISOString(),
  });
  const c = await term.close(tab);
  if (!c.ok) { sess.dropClosed(id); return fail(`${name} did not close the tab: ` + (c.err || 'no answer')); }
  const gone = await sess.waitGone(row.pid, row.startedAt, 6000);
  // The board's own Close: never offered after a restart.
  restartKeep.forget(id);
  console.log(`sessions: closed ${id} (${row.label}, pid ${row.pid}, ${Math.round(still.rssKb / 1024)} MB) in ${ws.ref}${gone ? '' : ', process still exiting'}`);
  return { ok: true, id, label: row.label, memKb: still.rssKb, gone };
}

async function closeSessions(body) {
  const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map((x) => String(x).toLowerCase()).filter((x) => sess.UUID.test(x)))];
  if (!ids.length) return { ok: false, status: 400, error: 'Tick a session first.' };
  if (closing) return { ok: false, status: 409, error: 'Already closing.' };
  closing = true;
  try {
    const allow = sess.closeAllow();
    await refreshProcs();
    await freshTick();
    const workspaces = await term.cmux.listWorkspaces();
    const done = [];
    const failed = [];
    for (const id of ids) {
      const r = await closeOne(id, workspaces, allow, reg.settings);
      (r.ok ? done : failed).push(r);
    }
    await refreshProcs();
    await freshTick();
    lastResult = {
      at: new Date().toISOString(), closed: done.length, freedKb: done.reduce((n, r) => n + r.memKb, 0),
      nowKb: snapshot.sessions ? snapshot.sessions.totalKb : null,
      failed: failed.map(({ id, label, error }) => ({ id, label, error })),
    };
    return { ok: true, ...lastResult };
  } finally {
    closing = false;
    wantTick = true;
  }
}

// Reopen: a NEW tab in the closed session's workspace (or the one cmux shows
// now, when that workspace is gone), or in iTerm2 or Rex when it was closed
// there (Rex: in the closed tab's Rex session while it is open, else a new
// Rex session), running `cd <cwd> && claude --resume <id>`.
async function reopenSession(body) {
  const id = assistantsReg.sessionIdOf(body.id);
  if (!id) return { ok: false, status: 400, error: 'No such session.' };
  const allow = sess.closeAllow();
  if (allow && !allow.has(id)) return { ok: false, status: 403, error: 'This test board reopens only its own test session.' };
  const rec = sess.readClosed(id);
  if (!rec) return { ok: false, status: 404, error: 'That session is not in Recently closed.' };
  if (reopening.has(id)) return { ok: false, status: 409, error: 'Already reopening.' };
  if (sessRows.some((r) => r.sessionId === id)) { sess.dropClosed(id); return { ok: false, status: 409, error: 'It is running again already.' }; }
  reopening.add(id);
  try {
    const cwd0 = rec.cwd && fs.existsSync(rec.cwd) ? rec.cwd : HOME;
    // Its assistant and model, when the record says them (a session put
    // here by the restart card's Dismiss, SESS-053); else Claude Code as before.
    const rk = asst.kindOf(rec.assistant);
    const rm = typeof rec.model === 'string' && models.MODEL_ID.test(rec.model) && asst.can(rk, 'model') ? rec.model : null;
    const rcmd = rk === 'claude' ? cfg().launchCommand || 'claude' : asst.startCommand(rk, reg ? reg.settings : {});
    // The registry's words (server/assistants.mjs): `--model m --resume id`, `-m m resume id`.
    const rargs = [...(rm ? regWords(rk, 'model', rm) : []), ...regWords(rk, 'resume', id)];
    // Closed in iTerm2 or Rex, or on a board in iTerm2 mode or Rex mode: a
    // new tab there (iTerm2's current window; Rex: the old tab's session).
    const k = rec.term && rec.term !== 'cmux' && term.canDrive(rec.term) ? rec.term : term.BOARD;
    if (k !== 'cmux') {
      const name = term.nameOf(k);
      // The assistant as the tab's program, else typed at a quiet prompt (server/launch.mjs).
      const made = await term.startInTab({ kind: k, open: k === 'rex' || k === 'ravenry' ? { near: term.kindOf(rec.surfaceId) === k ? rec.surfaceId : null, session: rec.termSession || null, label: rec.label || null, project: rec.projectId || null } : { project: rec.projectId || null },
        cwd: cwd0, command: rcmd, args: rargs, paths: launchPaths(rk, id) });
      if (!made.ok) return { ok: false, status: 500, command: made.command, error: made.opened ? `The new ${name} tab opened, but ${made.err}. Copy the command and run it there.` : `${name} did not open a tab: ` + (made.err || 'no answer') };
      sess.dropClosed(id);
      if (k === 'ravenry' && made.surfaceId) noteResumed(rk, id, cwd0, { ok: true, pane: { id: String(made.surfaceId).replace(/^ravenry:/, '') } });
      console.log(`sessions: reopened ${id} in ${name}`);
      setTimeout(refreshProcs, 4000);
      wantTick = true;
      return { ok: true, id, label: rec.label, workspaceRef: name, workspace: name, surfaceRef: made.surfaceRef, same: true };
    }
    const workspaces = await term.cmux.listWorkspaces();
    let ws = workspaces.find((w) => w.id === rec.workspaceId);
    let same = true;
    if (!ws) {
      same = false;
      const cur = await term.cmux.currentWorkspace();
      ws = cur ? workspaces.find((w) => w.id === cur.id) : null;
    }
    if (!ws) return { ok: false, status: 409, error: 'cmux shows no workspace to open it in.' };
    const cwd = cwd0;
    // cmux only types a command: once the new tab shows a quiet prompt (server/launch.mjs).
    const made = await term.startInTab({ kind: 'cmux', open: { workspaceId: ws.id, paneId: null, project: rec.projectId || null }, cwd, command: rcmd, args: rargs });
    if (!made.ok) return { ok: false, status: 500, command: made.command, error: made.opened ? `The new cmux tab opened, but ${made.err}. Copy the command and run it there.` : 'cmux did not open a tab: ' + (made.err || 'no answer') };
    sess.dropClosed(id);
    console.log(`sessions: reopened ${id} in ${ws.ref} (${made.surfaceRef})`);
    setTimeout(refreshProcs, 4000);
    wantTick = true;
    return { ok: true, id, label: rec.label, workspaceRef: ws.ref, workspace: ws.title, surfaceRef: made.surfaceRef, same };
  } finally {
    reopening.delete(id);
  }
}

// Continue in Ravenry (POST /api/sessions/resume { projectId, sessionId,
// cols, rows }): a session in a terminal outside Ravenry is resumed in a
// Ravenry pane, in its folder, with `claude --resume <id>` (`codex resume
// <id>`), through ravenryd as any session the app starts. Never while a
// process still holds that session id, wherever it runs: two processes on
// one session would both write its transcript. While another process
// holds it, the answer says so; Move here (moveSession) ends it first.
// Asked again for a session it resumed, the answer is the same pane.
// What a process itself says it is in (sess.readProcesses `ownSession`)
// counts too: one started by hand in another terminal, before Ravenry's hooks
// were there, has no events and no id in its arguments.
const holdsConversation = (p, sid) => { const m = mapProc(p); return (m && m.sessionId === sid) || p.argvSession === sid || p.ownSession === sid; };
function procHolding(sid) {
  for (const p of procState.procs) {
    if (holdsConversation(p, sid) && !endedProcs.has(`${p.pid}@${p.startedAt}`)) return p;
  }
  return null;
}

// ------------------------------------------------------------ the last conversation
//
// A project no session runs in (an idle or waiting row) opens its page,
// which continues its last conversation (2026-11-08: "for waiting and idle
// sessions they start from an empty session?"). The last one, by its last
// turn (never a file's time: Claude Code writes into old transcripts, and
// on 2026-11-08 every one of a folder's 17 had today's time):
//   1. the sessions the board gives the project (its hook events, ended ones
//      too, through eventOwner: a workspace's project before its folder);
//   2. else the conversations of its folder (Claude Code's transcripts,
//      Codex's rollouts), without the ones the board gives another
//      project (two projects can share a folder).
// With where it is still open (a process on it), and the command that
// continues it.
// The project of a named session (GET /api/session-names): the board's row
// for it, else the project its events give it (eventOwner), for Continue.
function nameProject(sid) {
  const sp = (snapshot.projects || []).find((x) => (x.sessions || []).some((s) => s.sessionId === sid));
  if (sp) return sp.id;
  const e = ev.all.get(sid);
  if (!e || e.machine) return null;
  const own = eventOwner(e);
  return own ? own.id : null;
}

// Which project a running assistant process belongs to, by where it runs:
// the cmux workspace in its environment (CMUX_WORKSPACE_ID) is the project
// that lists that workspace; else the board's row for its tab (a cmux
// surface, an iTerm2 session, a Rex block, a Ravenry pane). Never its folder:
// two projects can share one (2026-11-08: one project's conversation, open
// in its own cmux workspace, was offered as the other's last).
function holderProject(p) {
  if (!reg || !p) return null;
  const live = reg.projects.filter((x) => !x.hidden);
  if (p.workspaceId) {
    const o = live.find((x) => (x.workspaces || []).includes(p.workspaceId));
    if (o) return o;
  }
  const tab = p.ravenryId ? term.tabIdFor('ravenry', p.ravenryId) : p.surfaceId ? term.tabIdFor('cmux', p.surfaceId) : p.itermId ? term.tabIdFor('iterm', p.itermId) : p.rexId ? term.tabIdFor('rex', p.rexId) : null;
  if (!tab) return null;
  const sp = snapshot.projects.find((x) => x.sessions.some((s) => s.surfaceId === tab));
  return sp ? live.find((x) => x.id === sp.id) || null : null;
}

// The conversations open now in some terminal, by session id: the process
// on it, its project by where it runs (holderProject), and its folder.
function heldConversations() {
  const out = new Map();
  for (const p of procState.procs) {
    if (endedProcs.has(`${p.pid}@${p.startedAt}`)) continue;
    const m = mapProc(p);
    const sid = (m && m.method !== 'launch argument' && m.sessionId) || p.ownSession || p.argvSession || null;
    if (!sid) continue;
    const own = holderProject(p);
    const was = out.get(sid);
    // Open in two places: the one whose project is known wins.
    if (!was || (!was.project && own)) out.set(sid, { proc: p, project: own, kind: asst.kindOf({ assistant: p.assistant || 'claude' }), cwd: p.cwd || null });
  }
  return out;
}

// A conversation open in another project's workspace or tab is never
// continued or moved into this one: the reason, or null.
function otherProjectHolds(project, sid) {
  const h = heldConversations().get(sid);
  if (!h || !h.project || h.project.id === project.id) return null;
  return `This conversation is ${h.project.name}'s: it is open in ${h.project.name}'s ${h.proc.workspaceId ? 'cmux workspace' : 'tab'}, not ${project.name}'s.`;
}

async function lastConversation(project) {
  // A person's request (GET /api/project/last): its pieces go before the
  // tick's (server/slice.mjs breatheForeground).
  if (!project || project.machine) return null;
  const mine = [];
  const others = new Set();
  // A conversation open in a terminal belongs to the project where it runs,
  // whatever its events or its folder say.
  const held = heldConversations();
  for (const [sid, h] of held) if (h.project && h.project.id !== project.id) others.add(sid);
  for (const e of ev.all.values()) {
    if (others.has(e.sessionId)) continue;
    const tp = transcriptOf(e);
    const h = held.get(e.sessionId);
    const own = h && h.project ? h.project : project.loose ? (project.sessionIds.includes(e.sessionId) ? project : null) : eventOwner(e, realFolder(tp, e));
    if (own && own.id === project.id) mine.push({ sessionId: e.sessionId, kind: asst.kindOf(e), tp, cwd: e.cwd || project.folder, at: e.lastEventAt || null });
    else if (own) others.add(e.sessionId);
    { const b = slice.breatheForeground(); if (b) await b; }
  }
  // Open in this project's own workspace or tab, with no events (started
  // before the hooks, or on another machine's data): found by its id.
  for (const [sid, h] of held) {
    if (!h.project || h.project.id !== project.id || mine.some((c) => c.sessionId === sid)) continue;
    const where = h.cwd || project.folder;
    const tp = asst.findTranscript(h.kind, sid, where);
    if (tp) mine.push({ sessionId: sid, kind: h.kind, tp, cwd: where, at: null });
  }
  let pool = mine.filter((c) => c.tp);
  if (!pool.length && project.folder) {
    for (const kind of asst.KINDS) for (const t of asst.transcriptsFor(kind, project.folder)) {
      if (!others.has(t.sessionId)) pool.push({ sessionId: t.sessionId, kind, tp: t.path, cwd: project.folder, at: null });
    }
  }
  let best = null;
  for (const c of pool) {
    const t = asst.readTranscript(c.kind, c.tp);
    { const b = slice.breatheForeground(); if (b) await b; }
    if (!t) continue;
    const at = t.lastTurnEndAt || t.lastTextAt || t.lastActivityAt || c.at;
    if (!at || (best && Date.parse(at) <= Date.parse(best.at))) continue;
    best = { ...c, at, t };
  }
  if (!best) return null;
  const holder = procHolding(best.sessionId);
  const kind = best.kind;
  const short = (x, n) => { const v = String(x || '').replace(/\s+/g, ' ').trim(); return v.length > n ? v.slice(0, n - 1).replace(/\s+\S*$/, '') + '...' : v; };
  return {
    // Named as its row was (sessionTopic): ended, so by the hand-off it last saw.
    sessionId: best.sessionId, assistant: kind,
    title: sessionTopic({ kind, sessionId: best.sessionId, tp: best.tp, t: best.t, tabTopic: null, cwd: best.cwd, project, surfaceId: null, handed: true, machine: null, usual: () => best.t.title || best.t.lastPrompt && short(best.t.lastPrompt, 60) || 'Conversation' }),
    stoppedAt: best.at, lastPrompt: short(best.t.lastPrompt ? sentby.shownWords(best.t.lastPrompt) : '', 300) || null, lastText: short(best.t.lastText, 600) || null,
    folder: best.cwd, folderShort: homes.sayLocal(best.cwd),
    command: [asst.entryOf(kind).command.start, ...regWords(kind, 'resume', best.sessionId)].join(' '),
    // Where it still runs: a Ravenry pane (shown), or another terminal (Move here).
    openIn: holder ? (holder.ravenryId ? { ravenry: true, pane: holder.ravenryId } : { ravenry: false, name: term.nameOf(holder.surfaceId ? 'cmux' : holder.itermId ? 'iterm' : holder.rexId ? 'rex' : 'cmux') }) : null,
  };
}

// A session found by its conversation only (no hook events, not on the
// board), checked to be this project's: its folder's, and not another's.
function projectConversation(project, sid) {
  if (!project) return null;
  const h = heldConversations().get(sid);
  if (h && h.project && h.project.id !== project.id) return null;
  // Open in this project's workspace: its own, wherever its folder is.
  if (h && h.project && h.project.id === project.id) {
    const where = h.cwd || project.folder;
    const tp = where ? asst.findTranscript(h.kind, sid, where) : null;
    if (tp) return { kind: h.kind, tp, cwd: where };
  }
  // By its file: its folder, or the repository that folder is a copy of (a
  // git worktree is its project's wherever it is), is this project's.
  const listed = pastConversations.find(sid);
  for (const kind of listed ? [listed.kind] : asst.KINDS) {
    const tp = listed ? listed.file : asst.findTranscript(kind, sid, project.folder);
    if (!tp) continue;
    const x = conversations.KINDS.includes(kind) ? pastConversations.now(kind, tp) : null;
    if (x) {
      const own = conversationPlacer({ placeOf: () => x.place })({ ...x.row, id: sid }).project;
      if ((own && own.id === project.id) || startedfor.projectOf(sid) === project.id || (project.folder && inside(x.place.real, realOr(project.folder)))) return { kind, tp, cwd: x.row.cwd };
      continue;
    }
    if (!project.folder) continue;
    const t = asst.readTranscript(kind, tp);
    const cwd = (t && t.cwd) || project.folder;
    if (!inside(realOr(cwd), realOr(project.folder))) continue;
    return { kind, tp, cwd };
  }
  return null;
}

// ------------------------------------------------------------ past conversations
//
// "Pick up where you left off" (server/conversations.mjs): every past
// conversation of Claude Code's and Codex's on this Mac, and the projects
// found in them. What the board knows beside the history is added here:
// the project, where one is open now, its name when Ravenry typed its first
// message.
const pastConversations = conversations.store({
  claude: CLAUDE_PROJECTS, codex: codexHome(), ravenryHome: registry.RAVENRY_HOME, home: HOME, standing: access.standing, log: (x) => console.log(x),
});
process.on('exit', () => pastConversations.stop());

function conversationPlacer(st = pastConversations) {
  const projects = (reg ? reg.projects : []).filter((p) => !p.hidden && !p.machine && p.folder && !broadProject(p)).map((p) => ({ ...p, real: realOr(p.folder) }));
  return conversations.placer(st, {
    projects, started: (sid) => startedfor.projectOf(sid), known: nameProject,
    kept: worktrees.load().filter((w) => w.projectId && !w.machine).map((w) => ({ folder: w.folder, projectId: w.projectId })),
    broad: (f) => isBroadFolder(f, reg ? reg.projects : [], rootFolder()),
  });
}

// Where each conversation is open now: in Ravenry ({ ravenry: true, pane,
// surfaceId }) or in another terminal ({ ravenry: false, name }).
function conversationsOpen() {
  const out = new Map();
  const inPane = (pane, surfaceId) => ({ ravenry: true, pane, surfaceId });
  for (const [sid, r] of resumed) if (Date.now() - r.at < 60000 && r.pane) out.set(sid, inPane(r.pane.id, r.surfaceId));
  for (const q of snapshot.projects || []) for (const x of q.sessions || []) {
    if (x.sessionId && !x.machine && term.kindOf(x.surfaceId) === 'ravenry') out.set(x.sessionId, inPane(x.surfaceId.slice('ravenry:'.length), x.surfaceId));
  }
  for (const [sid, h] of heldConversations()) {
    const p = h.proc;
    if (p.ravenryId) out.set(sid, inPane(p.ravenryId, term.tabIdFor('ravenry', p.ravenryId)));
    else if (!out.has(sid)) out.set(sid, { ravenry: false, name: p.surfaceId ? term.nameOf('cmux') : p.itermId ? term.nameOf('iterm') : p.rexId ? term.nameOf('rex') : 'another terminal' });
  }
  return out;
}

// A folder macOS guards and the person has not allowed is never read for a name (`there` null).
const conversationTitle = (r, project, there) => conversations.titleOf(pastConversations, r, {
  shown: (x) => sentby.shownWords(x),
  named: (x) => sessTopic.topicFor(x.prompt, { sessionId: x.id, own: { custom: x.custom, title: x.ai, aiTitle: x.ai }, remote: !there, folders: [x.cwd, project && project.folder], until: Date.parse(x.at) || null, names: knownNames, project: project ? project.name : null }) || undefined,
});

// GET /api/conversations: see docs/SESSIONS.md, Past conversations.
async function conversationsView(q) {
  await pastConversations.ready();
  const place = conversationPlacer();
  const want = q.get('projectId') || null;
  const added = q.get('added') === '1';
  const since = Date.now() - conversations.RECENT_DAYS * 24 * 3600 * 1000;
  const list = [];
  for (const r of pastConversations.all()) {
    const w = place(r);
    { const b = slice.breatheForeground(); if (b) await b; }
    if (want ? !(w.project && w.project.id === want) : added && !w.project) continue;
    list.push({ r, w });
  }
  const recent = list.filter((x) => Date.parse(x.r.at) >= since).length;
  const pool = q.get('recent') === '1' ? list.slice(0, recent) : list;
  const from = Math.max(0, Math.floor(Number(q.get('offset'))) || 0);
  const n = Math.min(conversations.LIMIT_MAX, Math.max(1, Math.floor(Number(q.get('limit'))) || conversations.LIMIT));
  const open = conversationsOpen();
  const out = pool.slice(from, from + n).map(({ r, w }) => {
    const o = open.get(r.id) || null;
    const state = o ? (o.ravenry ? 'open' : 'running') : w.place.there === false ? 'gone' : 'continue';
    return {
      sessionId: r.id, assistant: r.kind, assistantName: asst.nameOf(r.kind), title: conversationTitle(r, w.project, w.place.there),
      project: w.project ? { id: w.project.id, name: w.project.name, folder: w.project.folder } : w.folder ? { id: null, name: conversations.sayName(w.folder), folder: w.folder } : null,
      folder: r.cwd, folderShort: homes.sayLocal(r.cwd), branch: r.branch, copy: w.place.copy, lastAt: new Date(Date.parse(r.at)).toISOString(),
      lastMessage: r.last, lastFrom: r.lastBy, state, stateWords: conversations.SAYS[state].replace('{where}', (o && o.name) || ''), openIn: o,
    };
  });
  const s = pastConversations.status();
  return { ok: true, ready: s.ready, reading: s.reading, total: pool.length, recent, recentDays: conversations.RECENT_DAYS, ...(s.over ? { notRead: s.over } : {}), ...(s.error && !s.ready ? { error: 'Your past conversations could not be read.' } : {}), conversations: out };
}

// GET /api/conversations/chat?sessionId=&before=&limit= and
// /api/conversations/chat/image?sessionId=&ref=: what was said in a past
// conversation, before it is continued, as GET /api/desk/chat gives an open
// one's (server/chat.mjs).
async function conversationChat(res, p, q) {
  const sid = assistantsReg.sessionIdOf(q.get('sessionId'));
  if (sid && !pastConversations.find(sid)) await pastConversations.ready();
  const r = sid ? pastConversations.find(sid) : null;
  if (!r) return sendJson(res, 404, { error: 'No such conversation.' });
  if (p.endsWith('/image')) {
    const pic = chat.chatImage(r.file, q.get('ref') || '');
    if (!pic) return sendJson(res, 404, { error: 'Not a picture of this conversation.' });
    res.writeHead(200, { 'Content-Type': pic.type, 'Content-Length': pic.bytes.length, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    return res.end(pic.bytes);
  }
  const before = q.get('before');
  const page = chat.chatPage(r.file, { before, limit: q.get('limit'), running: false });
  if (!page) return sendJson(res, before ? 400 : 404, { error: before ? 'That cursor is not one of this conversation\'s.' : 'That conversation cannot be read.' });
  return sendJson(res, 200, { ok: true, sessionId: sid, assistant: r.kind, ...page });
}

// GET /api/setup/projects: the project folders of that history, for the first launch.
async function conversationProjects() {
  await pastConversations.ready();
  const place = conversationPlacer();
  const since = Date.now() - conversations.RECENT_DAYS * 24 * 3600 * 1000;
  const by = new Map();
  for (const r of pastConversations.all()) {
    const { place: f, project, folder } = place(r);
    { const b = slice.breatheForeground(); if (b) await b; }
    if (!folder || (!project && !conversations.offered(folder, { home: HOME }))) continue;
    const main = project ? project.folder : folder;
    let g = by.get(main);
    if (!g) by.set(main, g = { name: project ? project.name : conversations.sayName(main), path: main, short: homes.sayLocal(main), projectId: project ? project.id : null, recent: 0, total: 0, lastAt: new Date(Date.parse(r.at)).toISOString(), assistants: [], copies: new Set(), main: null });
    g.total++;
    if (Date.parse(r.at) >= since) g.recent++;
    if (!g.assistants.includes(r.kind)) g.assistants.push(r.kind);
    if (f.copy && f.there !== false && f.root) g.copies.add(f.root);
    if (f.main) g.main = f.main;
  }
  const s = pastConversations.status();
  const now = pastConversations.look([...by.keys()]);
  const projects = [];
  for (const g of by.values()) {
    for (const c of pastConversations.copiesOf(g.main)) g.copies.add(c);
    g.copies.delete(now.get(g.path).real);
    // Gone: nothing to add.
    if (!g.projectId && now.get(g.path).there === false) continue;
    projects.push({ name: g.name, path: g.path, short: g.short, projectId: g.projectId, conversations: g.recent, allConversations: g.total, lastAt: g.lastAt, recent: g.recent > 0, assistants: asst.KINDS.filter((k) => g.assistants.includes(k)), copies: g.copies.size });
  }
  return { ok: true, ready: s.ready, reading: s.reading, recentDays: conversations.RECENT_DAYS, conversations: projects.reduce((n, p) => n + p.conversations, 0), projects };
}

// `fresh` (Move here, never over HTTP): a new pane even when the board's row
// still names an old one, which the move is about to close; the check that
// no process holds the session still applies.
// `known` (the restart card, never over HTTP): the assistant and folder its
// running file recorded for a session that ran here, for one whose events
// went with the daemon and whose transcript is not under the project's folder.
async function resumeSession(body, { fresh = false, known = null } = {}) {
  const b = body && typeof body === 'object' ? body : {};
  const sid = assistantsReg.sessionIdOf(b.sessionId);
  if (!sid) return { ok: false, status: 400, error: 'sessionId is a session id.' };
  const project = findProject(b.projectId);
  if (!project) return { ok: false, status: 404, error: 'No such project.' };
  const e = ev.all.get(sid) || null;
  const snap = snapshot.projects.find((x) => x.id === project.id);
  const s = snap ? snap.sessions.find((x) => x.sessionId === sid) || null : null;
  // Or a conversation of the project's folder that the board has no events for (its page's Continue).
  const other = otherProjectHolds(project, sid);
  if (other) return { ok: false, status: 409, error: other };
  const conv = !e && !s ? projectConversation(project, sid) : null;
  if (!e && !s && !conv && !known) return { ok: false, status: 404, error: 'No such session in that project.' };
  if ((e && e.machine) || (s && s.machine) || project.machine) return { ok: false, status: 409, error: 'It runs on another machine; continue it there.' };
  const paneOfTab = (id) => (term.kindOf(id) === 'ravenry' ? id.slice('ravenry:'.length) : null);
  // Already in a Ravenry pane: that pane.
  if (!fresh && s && term.kindOf(s.surfaceId) === 'ravenry') return { ok: true, already: true, surfaceId: s.surfaceId, pane: { id: paneOfTab(s.surfaceId) }, projectId: project.id };
  const done = fresh ? null : resumed.get(sid);
  if (done && (await freshTab(done.surfaceId).catch(() => null))) return { ok: true, already: true, surfaceId: done.surfaceId, pane: done.pane, projectId: project.id };
  if (resumeBusy.has(sid)) return { ok: false, status: 409, error: 'Already starting it.' };
  resumeBusy.add(sid);
  try {
    // A fresh process list, never the minute-old one.
    await refreshProcs();
    if (procState.error) return { ok: false, status: 503, error: `Ravenry could not list the running sessions (${procState.error}), so it started nothing.` };
    const elsewhere = otherProjectHolds(project, sid);
    if (elsewhere) return { ok: false, status: 409, error: elsewhere };
    const holder = procHolding(sid);
    if (holder && holder.ravenryId) return { ok: true, already: true, surfaceId: term.tabIdFor('ravenry', holder.ravenryId), pane: { id: holder.ravenryId }, projectId: project.id };
    if (holder) {
      const k = (s && s.term) || termOf(e) || (holder.surfaceId ? 'cmux' : holder.itermId ? 'iterm' : holder.rexId ? 'rex' : null);
      const where = k ? term.nameOf(k) : 'another terminal';
      return { ok: false, status: 409, open: true, error: `It is still open in ${where}. Close it there first, then continue it here.` };
    }
    const kind = conv ? conv.kind : asst.kindOf((e && e.assistant) || (s && s.assistant) || (known && known.kind) || 'claude');
    // The folder it was in, as its own file says it: a session's events name the folder its last command went to,
    // where Claude Code would not find it. One that is gone is said, never another folder in its place.
    const tp = conv || !conversations.KINDS.includes(kind) ? null : (e && transcriptOf(e)) || asst.findTranscript(kind, sid, e && e.cwd);
    const was = tp ? pastConversations.now(kind, tp) : null;
    const cwd = [conv && conv.cwd, was && was.row.cwd, e && e.cwd, known && known.cwd, project.folder].find((d) => d && path.isAbsolute(d)) || null;
    const shut = cwd && access.blockedRoot(cwd);
    if (shut) return { ok: false, status: 409, error: access.folderView(cwd)?.state === 'waiting' ? access.waitingWords(shut, short) : access.refusedWords(shut, short) };
    if (!cwd || !fs.existsSync(cwd)) return { ok: false, status: 409, error: 'Its folder is gone, so there is nowhere to continue it.' };
    // The model it ran on (resumed after a restart, SESS-053), else the assistant's default.
    const model = typeof b.model === 'string' && models.MODEL_ID.test(b.model) ? b.model : null;
    const pl = sessionstart.plan({ projectId: project.id, folder: cwd, assistant: kind, resume: sid, cols: b.cols, rows: b.rows }, {
      project,
      launch: (_p, k) => launchFor({ kind: k, note: null }, null, model),
      machines: machines.status().map((m) => m.name),
      binPath: assistantPath,
    });
    if (!pl.ok) return { ok: false, status: pl.status, error: pl.error };
    const r = await startPlanned(pl, sid);
    if (!r.ok) return { ok: false, status: 502, error: `Could not start it: ${r.err}` };
    watchOpened(r);
    noteResumed(pl.kind, sid, cwd, r);
    resumed.set(sid, { at: Date.now(), surfaceId: r.surfaceId, pane: r.pane });
    console.log(`sessions: ${sid} continues in Ravenry (${r.surfaceId})`);
    wantTick = true; setTimeout(tick, 30);
    setTimeout(refreshProcs, 4000);
    return { ok: true, surfaceId: r.surfaceId, pane: r.pane, machine: r.machine || null, projectId: project.id, command: pl.line, assistant: pl.kind };
  } finally {
    resumeBusy.delete(sid);
  }
}

// ------------------------------------------------------------ Move here
//
// One click puts a conversation in one place (2026-11-07: "So the user
// needs to understand all this by himself?"). POST /api/sessions/move
// { projectId, sessionId, keep: 'ravenry' | 'outside', cols, rows, now }:
//   keep 'ravenry' (Move here): every process on that session id ends, in
//     the other terminal and in Ravenry, then it resumes in a Ravenry pane:
//     the one it was in when its shell is still there, else a new one. The
//     other terminal's tab is left with its shell.
//   keep 'outside' (Keep it in cmux): the Ravenry copy ends; the other
//     terminal's goes on.
// A process ends only when the session is not mid-turn (its hook state:
// the last event a prompt with no Stop after it); mid-turn, the move waits
// and the tick does it once the turn ends. With `now` (keep 'ravenry'
// only: the app's Move here for a session on an older ravenryd, whose
// line said it stops what the assistant is doing) it goes at once. Each process is checked again
// just before it is signalled: still alive, same start time, and still on
// this session id. SIGTERM, then SIGKILL after 5 s only if it is still
// there. Two processes never run on one session id after it.

const MOVE_KILL_MS = 5000;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// The processes a move ended ("<pid>@<startedAt>"): left out of any process
// list read before it caught up.
const endedProcs = new Set();

// Mid-turn, by the hook state.
function busyOn(sid) {
  const e = ev.all.get(sid);
  return !!(e && !e.endedAt && e.last && e.last.event === 'UserPromptSubmit');
}

// The processes on this session id now (a fresh list first): { pid, startedAt, ravenryId, where }.
async function holdersOf(sid) {
  await refreshProcs();
  const out = [];
  for (const p of procState.procs) {
    if (!holdsConversation(p, sid) || endedProcs.has(`${p.pid}@${p.startedAt}`)) continue;
    const kind = p.ravenryId ? 'ravenry' : p.surfaceId ? 'cmux' : p.itermId ? 'iterm' : p.rexId ? 'rex' : termOf(ev.all.get(sid)) || null;
    out.push({ pid: p.pid, startedAt: p.startedAt, ravenryId: p.ravenryId || null, where: kind === 'ravenry' ? 'Ravenry' : term.nameOf(kind) || 'another terminal' });
  }
  return out;
}

// Ends one process of this session: { pid, where, signal, ms } or { pid, skipped }.
async function endHolder(h, sid, what = 'move') {
  const now = (await holdersOf(sid)).find((x) => x.pid === h.pid && x.startedAt === h.startedAt);
  if (!now) { console.log(`sessions: ${what} ${sid}: left ${h.pid} alone (no longer on this session)`); return { pid: h.pid, where: h.where, skipped: true }; }
  const t0 = Date.now();
  try { process.kill(h.pid, 'SIGTERM'); } catch { endedProcs.add(`${h.pid}@${h.startedAt}`); return { pid: h.pid, where: h.where, signal: 'gone', ms: 0 }; }
  while (alive(h.pid) && Date.now() - t0 < MOVE_KILL_MS) await new Promise((r) => setTimeout(r, 100));
  let signal = 'SIGTERM';
  if (alive(h.pid)) { try { process.kill(h.pid, 'SIGKILL'); } catch { /* gone */ } signal = 'SIGKILL'; for (let i = 0; i < 20 && alive(h.pid); i++) await new Promise((r) => setTimeout(r, 100)); }
  const ms = Date.now() - t0;
  if (!alive(h.pid)) endedProcs.add(`${h.pid}@${h.startedAt}`);
  console.log(`sessions: ${what} ${sid}: ended ${h.pid} in ${h.where} with ${signal} in ${ms} ms`);
  return { pid: h.pid, where: h.where, signal, ms };
}

async function moveSession(body) {
  const b = body && typeof body === 'object' ? body : {};
  const sid = assistantsReg.sessionIdOf(b.sessionId);
  const keep = b.keep === 'outside' ? 'outside' : 'ravenry';
  if (!sid) return { ok: false, status: 400, error: 'sessionId is a session id.' };
  const project = findProject(b.projectId);
  if (!project) return { ok: false, status: 404, error: 'No such project.' };
  const e = ev.all.get(sid) || null;
  if ((e && e.machine) || project.machine) return { ok: false, status: 409, error: 'It runs on another machine; move it there.' };
  const snap = snapshot.projects.find((x) => x.id === project.id);
  const s = snap ? snap.sessions.find((x) => x.sessionId === sid) || null : null;
  const other = otherProjectHolds(project, sid);
  if (other) return { ok: false, status: 409, error: other };
  if (!e && !s && !projectConversation(project, sid)) return { ok: false, status: 404, error: 'No such session in that project.' };
  if (resumeBusy.has(sid)) return { ok: false, status: 409, error: 'Already moving it.' };
  const holders0 = await holdersOf(sid);
  const elsewhere = otherProjectHolds(project, sid);
  if (elsewhere) return { ok: false, status: 409, error: elsewhere };
  const outside = holders0.find((h) => !h.ravenryId);
  const name = outside ? outside.where : termOf(e) ? term.nameOf(termOf(e)) : 'the other terminal';
  if (busyOn(sid) && !(b.now === true && keep === 'ravenry')) {
    moves.set(sid, { body: { ...b, keep }, since: Date.now(), name: (holders0.find((h) => (keep === 'ravenry' ? !h.ravenryId : h.ravenryId)) || holders0[0] || { where: name }).where });
    console.log(`sessions: move ${sid} (keep ${keep}): waiting for the turn to end`);
    wantTick = true;
    return { ok: true, waiting: true, name: moves.get(sid).name };
  }
  moves.delete(sid);
  resumeBusy.add(sid);
  try {
    const ended = [];
    const inRavenry = holders0.filter((h) => h.ravenryId);
    if (keep === 'outside') {
      for (const h of inRavenry) ended.push(await endHolder(h, sid));
      const olds = new Set(inRavenry.map((h) => h.ravenryId));
      setTimeout(() => { for (const id of olds) void closeOldPane(sid, id); }, 2000);
      resumed.delete(sid);
      movedLast.set(sid, { at: Date.now(), keep, ended, surfaceId: null, replaced: [...olds] });
      // The rows follow: the process list without the copy that ended.
      await refreshProcs();
      wantTick = true; setTimeout(tick, 30);
      return { ok: true, keep, ended, replaced: [...olds] };
    }
    // The Ravenry pane it was in (its process, else the board's row): never
    // used again. Its shell may carry what the daemon that made it inherited
    // (an older daemon started from a Claude Code shell handed its panes
    // CLAUDECODE and CMUX_*, and a Claude resumed there saved no
    // transcript), so the session resumes in a new pane of the current
    // daemon, clean by construction, and the old pane closes once its
    // assistant has ended. The app puts the new one where the old one was.
    const oldPanes = new Set(inRavenry.map((h) => h.ravenryId));
    if (s && term.kindOf(s.surfaceId) === 'ravenry') oldPanes.add(s.surfaceId.slice('ravenry:'.length));
    for (const h of holders0) ended.push(await endHolder(h, sid));
    resumed.delete(sid);
    const left = await holdersOf(sid);
    if (left.length) return { ok: false, status: 409, error: `It is still running (pid ${left.map((h) => h.pid).join(', ')}), so it was not started again.`, ended };
    resumeBusy.delete(sid);
    const r = await resumeSession({ projectId: project.id, sessionId: sid, cols: b.cols, rows: b.rows }, { fresh: true });
    // Once the app has put the new pane in its place (it answers within a
    // moment); kept when the resume failed, so nothing is lost from view.
    const newPane = r.ok && r.pane ? r.pane.id : null;
    if (newPane) oldPanes.delete(newPane);
    if (r.ok) setTimeout(() => { for (const id of oldPanes) void closeOldPane(sid, id); }, 2000);
    if (r.ok) console.log(`sessions: move ${sid}: resumed in a new pane, ${r.surfaceId}${oldPanes.size ? ` (was ${[...oldPanes].join(', ')})` : ''}`);
    movedLast.set(sid, { at: Date.now(), keep, ended, surfaceId: r.ok ? r.surfaceId : null, replaced: [...oldPanes] });
    wantTick = true; setTimeout(tick, 30);
    setTimeout(refreshProcs, 2000);
    return { ...r, keep, ended, replaced: [...oldPanes] };
  } finally {
    resumeBusy.delete(sid);
  }
}

// An old pane of a move, closed now that its assistant has ended (its
// shell, and whatever else runs in it, with it). Said in the hub's log.
async function closeOldPane(sid, id) {
  if (!id) return;
  const r = await term.ravenryClose(`ravenry:${id}`).catch((e) => ({ ok: false, err: e.message }));
  console.log(`sessions: move ${sid}: closed its old pane ${id}${r.ok ? '' : ` (${r.err || 'not closed'})`}`);
}

// The tick's part: a waiting move goes once its turn has ended.
function runMoves() {
  for (const [sid, m] of moves) {
    if (busyOn(sid)) continue;
    moves.delete(sid);
    moveSession(m.body).then((r) => console.log(`sessions: move ${sid} after its turn: ${r.ok ? 'done' : r.error}`), (err) => console.log(`sessions: move ${sid} after its turn failed: ${err.message}`));
  }
}

// What the session's card and tab show about a move: { waiting, name } while
// one waits for the turn to end; the last move's result for a minute; and,
// for a session in a Ravenry pane whose conversation went on in another
// process, { movedOn: name }.
function moveOf(s) {
  if (!s.sessionId) return {};
  const out = {};
  const w = moves.get(s.sessionId);
  if (w) out.moving = { waiting: true, keep: w.body.keep, name: w.name };
  const last = movedLast.get(s.sessionId);
  if (last && Date.now() - last.at < 60000) out.moved = last;
  if (term.kindOf(s.surfaceId) === 'ravenry') {
    const e = ev.all.get(s.sessionId);
    const mine = paneHolders.get(s.sessionId);
    const p = mine ? procState.procs.find((x) => x.pid === mine.pid) : null;
    // The latest hook came from another process, after this pane's started.
    if (e && e.pid && mine && e.pid !== mine.pid && p && p.startedAt && e.pidAt && e.pidAt > p.startedAt && !busyOn(s.sessionId)) {
      out.movedOn = { name: term.nameOf(termOf(e)) || 'another terminal', pid: e.pid };
    }
  }
  return out;
}

// ------------------------------------------------------------ hand-off

// Tracked changes in a folder, refreshed in the background (never blocks a
// tick). Untracked files are left out: shared trees always hold some.
function dirtyOf(folder) {
  if (!folder) return null;
  const c = gitDirty.get(folder);
  if (!c || (Date.now() - c.at > 10000 && !c.running)) {
    const e = c || { dirty: null, at: 0, running: false };
    e.running = true;
    gitDirty.set(folder, e);
    execFile('git', ['-C', folder, 'status', '--porcelain', '--untracked-files=no'], { timeout: 4000 }, (err, out) => {
      e.running = false; e.at = Date.now();
      e.dirty = err ? null : out.trim().length > 0;
    });
  }
  return gitDirty.get(folder).dirty;
}

function targetFor(cwd, workspaceId, projectId) {
  const key = cwd + '|' + workspaceId + '|' + projectId;
  const c = targets.get(key);
  if (c && Date.now() - c.at < 60000) return c.value;
  const value = handoff.resolveHandoffFile({ cwd, workspaceId, projectId, projects: reg ? reg.projects : [], root: rootFolder() });
  targets.set(key, { value, at: Date.now() });
  return value;
}

// What the sheet shows about one session's hand-off: its state and the four
// clean-point checks of the design.
function handoffView(project, s, c, settings, now) {
  const m = s.marker;
  const threshold = settings.handoffThreshold;
  const pct = c ? c.pct : null;
  const enabled = settings.handoffEnabled !== false;
  const past = enabled && pct != null && pct >= threshold;
  let state = m ? m.state : null;
  // Hand-off off: a line crossed earlier asks nothing now (the hook ignores
  // it too), so only a manual request or a written hand-off shows.
  if (!enabled && m && !m.manualAt && (state === 'queued' || state === 'requested')) state = null;
  if (!state && enabled && past && s.live) state = 'queued'; // the hook has not seen a stop past the line yet
  const autoStart = settings.handoffAutoStart !== false;
  if (!state) return { state: 'none', pct, threshold, ceiling: settings.handoffCeiling, autoStart, sessionId: s.sessionId };
  const finished = state === 'written' || state === 'resumed';
  // Until it is written, where the hand-off would go now (the registry may
  // have gained a brief since the hook last stopped); after, where it went.
  const file = (finished && m && m.handoffFile) || targetFor(s.cwd, s.workspaceId, project.id).file;
  const busy = s.st.state === 'working' || s.st.state === 'dialog';
  const jobs = s.screen.agentsRunning > 0 || /background agent/i.test(s.screen.busyLine || '');
  const dirty = dirtyOf((m && m.cwd) || s.cwd);
  const manual = !!(m && m.manualAt);
  // A request by hand that waits: what for, in words (handoffnow.WAITS).
  // The board's state now first (working, a dialog, agents), else what the
  // last try found (text in its prompt, nowhere to type...).
  let waits = null;
  if (manual && (state === 'queued' || handoffnow.waiting(m))) {
    const rest = handoffnow.restOf({ live: s.live, working: s.st.state === 'working', dialog: s.st.state === 'dialog' || !!s.screen.dialog, last: lastForRest(s.sessionId) });
    waits = waitWords(rest.atRest ? (m.wait && m.wait.code) : rest.busy, s.assistant);
  }
  const checks = [
    { label: finished ? `Was past ${threshold}%` : (!past && manual ? (m.selfAt ? 'Asked for by the session' : 'Asked for by you') : `Past ${threshold}%`), ok: finished || past || manual },
    { label: 'Task finished', ok: finished || !busy },
    { label: 'Work committed', ok: finished || dirty === false },
    { label: 'No jobs running', ok: finished || !jobs },
  ];
  return {
    state, pct, threshold, ceiling: settings.handoffCeiling, autoStart, manual, waits,
    // The session asked for its own fresh session (`ravenry handoff`), and why in its words (--why).
    self: !!(m && m.selfAt), selfWhy: (m && m.selfWhy) || null,
    sessionId: s.sessionId, surfaceId: s.surfaceId,
    file: short(file), fileName: file ? path.basename(file) : 'BRIEF.md',
    checks, live: s.live, atRest: !busy && s.live,
    lastCheck: m && m.lastCheck ? m.lastCheck : null, asks: (m && m.asks) || 0,
    queuedAt: (m && m.queuedAt) || null, requestedAt: (m && m.requestedAt) || null,
    writtenAt: (m && m.writtenAt) || null, resumedAt: (m && m.resumedAt) || null,
    resumeError: (m && m.resumeError) || null, resumeSurfaceRef: (m && m.resumeSurfaceRef) || null,
    // A start under way (not seen yet), and the command a person can copy
    // when it did not start.
    starting: state === 'written' && !!(m && m.resumeLaunchedAt) && !(m && m.resumeError),
    resumeCommand: (m && m.resumeCommand) || null, resumeQuestion: (m && m.resumeQuestion) || null,
    over: enabled && pct != null && pct >= settings.handoffCeiling,
    // This session once its fresh one has started (endOldSessions): ended,
    // kept open and why, or what it waits for.
    ...oldView(m, s.sessionId),
  };
}

// What a hand-off's old session came to (endOldSessions), for the card:
// oldEndedAt, oldKept (why it stays open), oldWaits (the words while it waits).
function oldView(m, sid) {
  const w = sid && oldWaits.get(sid);
  return {
    oldEndedAt: (m && m.oldEndedAt) || null,
    oldKept: (m && m.oldKeptAt && m.oldKeptWhy) || null,
    oldWaits: m && m.state === 'resumed' && !m.oldEndedAt && !m.oldKeptAt && w ? handoffend.WAIT_WORDS[w] || null : null,
  };
}

// The project's last finished hand-off from its marker, once its old
// session ended and left the board: the card and the Hand-backs line keep
// saying it (handoffRecent), as they did while the old session was listed.
function endedHandoffView(m, settings) {
  const threshold = settings.handoffThreshold;
  return {
    state: 'resumed', pct: m.pct != null ? m.pct : null, threshold, ceiling: settings.handoffCeiling, autoStart: settings.handoffAutoStart !== false, manual: !!m.manualAt, waits: null,
    sessionId: m.sessionId, surfaceId: m.surfaceId || null,
    file: short(m.handoffFile), fileName: m.handoffFile ? path.basename(m.handoffFile) : 'BRIEF.md',
    checks: [`Was past ${threshold}%`, 'Task finished', 'Work committed', 'No jobs running'].map((label) => ({ label, ok: true })),
    live: false, atRest: true, lastCheck: m.lastCheck || null, asks: m.asks || 0,
    queuedAt: m.queuedAt || null, requestedAt: m.requestedAt || null, writtenAt: m.writtenAt || null, resumedAt: m.resumedAt || null,
    resumeError: null, resumeSurfaceRef: m.resumeSurfaceRef || null, starting: false, resumeCommand: null, resumeQuestion: null, over: false,
    ...oldView(m, m.sessionId),
  };
}

// The board's half of "written": a requested marker whose Hand-off section
// changed, once its session is no longer working (the hook records it at
// the next stop too; whichever sees it first).
//
// A queued marker counts too when its session wrote a hand-off before any
// stop was a clean point (on its own, or asked by hand): the hook takes a
// fresh base at every queued stop, so the hash alone never shows it
// (handoff.writtenWhileQueued). A written hand-off whose fresh session is
// already open (the old session opened it itself) becomes resumed on that
// session, so the board never opens a second one.
const queuedSeen = new Map(); // sessionId -> what writtenWhileQueued last said no to
function noticeWritten(projects) {
  const working = new Set();
  for (const p of projects) for (const x of p.sessions) if (x.working && x.sessionId) working.add(x.sessionId);
  let changed = false;
  for (const [sid, m] of markers) {
    if (working.has(sid)) continue;
    let written = false;
    if (m.state === 'requested') written = handoff.handoffWritten(m);
    else if (m.state === 'queued') {
      const tp = m.transcriptPath || (ev.all.get(sid) || {}).transcriptPath || null;
      const key = `${fileStamp(tp)}|${fileStamp(m.handoffFile)}|${m.updatedAt}`;
      if (queuedSeen.get(sid) !== key) {
        written = handoff.writtenWhileQueued(m, tp);
        if (written) queuedSeen.delete(sid); else queuedSeen.set(sid, key);
      }
    }
    if (written) {
      markers.set(sid, handoff.writeMarker(sid, { state: 'written', writtenAt: new Date().toISOString(), writtenSeenBy: 'board' }));
      changed = true;
    }
  }
  for (const [sid, m] of markers) {
    if (m.state !== 'written' || m.resumeStartedAt) continue;
    const fresh = freshSessionFor(sid, m);
    if (!fresh) continue;
    markers.set(sid, handoff.writeMarker(sid, {
      state: 'resumed', resumedAt: fresh.startedAt, resumeSurfaceId: fresh.surfaceId || null,
      resumeSessionId: fresh.sessionId, resumedBy: 'found',
    }));
    console.log(`hand-off: ${sid} was already picked up by ${fresh.sessionId}`);
    changed = true;
  }
  return changed;
}

function fileStamp(f) {
  try { const st = fs.statSync(f); return `${st.size}:${st.mtimeMs}`; } catch { return '-'; }
}

// A live session in the old one's cmux workspace, started after the old one
// was queued, whose first prompt is the hand-off's "Read the Hand-off
// section of ...".
//
// Once the board started it (resumeLaunchedAt), also: a live session that
// started in the tab it opened, after it opened it; or one in the hand-off's
// folder whose first prompt is the hand-off's.
function freshSessionFor(sid, m) {
  const since = Date.parse(m.queuedAt || m.requestedAt || m.writtenAt || '') || 0;
  const live = [...ev.all.values()]
    .filter((e) => e.sessionId !== sid && !e.endedAt && e.startedAt && Date.parse(e.startedAt) >= since)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  const resumes = (e) => !!e.transcriptPath && handoff.isResumePrompt(asst.firstPrompt(asst.kindOf(e), e.transcriptPath));
  if (m.resumeLaunchedAt) {
    const after = Date.parse(m.resumeLaunchedAt) - 2000;
    const inTab = m.resumeSurfaceId && live.find((e) => Date.parse(e.startedAt) >= after && (e.surfaceId === m.resumeSurfaceId || (e.terminal && term.tabIdFor(e.terminal, e.terminalId) === m.resumeSurfaceId)));
    if (inTab) return inTab;
    const here = m.resumeCwd && live.find((e) => Date.parse(e.startedAt) >= after && e.cwd === m.resumeCwd && resumes(e));
    if (here) return here;
  }
  if (!m.workspaceId) return null;
  return live.find((e) => e.workspaceId === m.workspaceId && resumes(e)) || null;
}

function resumePrompt(m, cwd) {
  const f = m.handoffFile;
  const rel = f && cwd && !path.relative(cwd, f).startsWith('..') ? path.relative(cwd, f) : f;
  const line = decisions.promptLine(m.projectId || null);
  return `Read the Hand-off section of ${rel || 'BRIEF.md (or HANDOFF.md)'} and continue from it.${line ? ' ' + line : ''}`;
}

// Opens the fresh session for a written hand-off, ONCE per marker: the
// marker records resumeStartedAt before any terminal is asked for anything,
// so a crash or a second board can never open a second one. The assistant
// starts as the new tab's own program where the terminal can do that, else
// its command is typed once the tab shows a quiet prompt (server/launch.mjs).
// The hand-off is `resumed` only once the fresh session is seen
// (confirmStarts); a start that fails, at once or after START_CONFIRM_MS,
// records a resumeError, and Retry (`force` by hand) may start it again.
async function startFresh(sid, workspaces, { force = false } = {}) {
  const settings = reg.settings;
  if (!force && settings.handoffAutoStart === false) return { ok: false, error: 'Auto-start is off.' };
  if (starting.has(sid)) return { ok: false, error: 'Already starting.' };
  const m = handoff.readMarker(sid);
  if (!m || m.state !== 'written') return { ok: false, error: 'No written hand-off for that session.' };
  const retry = force && !!m.resumeError;
  if (m.resumeStartedAt && !retry) return { ok: false, error: m.resumeLaunchedAt ? 'The fresh session is starting.' : 'A fresh session was already started for this hand-off.' };
  starting.add(sid);
  try {
    const at = new Date().toISOString();
    handoff.writeMarker(sid, { resumeStartedAt: at, resumeError: null, resumeQuestion: null, resumeLaunchedAt: null, ...(retry ? { retriedAt: at } : {}) });
    // What the person sees: "The fresh session didn't start: <why>", with
    // Retry and the command to copy (the board's hand-off card, the Mac
    // app's panel).
    const fail = (why, extra = {}) => {
      const error = `The fresh session didn't start: ${why}`;
      markers.set(sid, handoff.writeMarker(sid, { resumeError: error, ...extra }));
      return { ok: false, error };
    };
    // A session on a remote machine hands off there: its folder is checked
    // by that machine's daemon, not here.
    const cwd = m.machine ? m.cwd || m.folder || null : [m.cwd, m.folder].find((d) => d && fs.existsSync(d)) || null;
    // A hand-off continues the same work, so the fresh session runs the
    // assistant of the session it hands off from, not continueChoice.
    // A plan running in the project's brief: the fresh session reads it
    // first, and the board logs the pick-up at the step it starts from.
    const owner = snapshot.projects.find((x) => x.sessions.some((y) => y.sessionId === sid));
    // The plan of the piece of work this session belongs to (server/works.mjs),
    // else the project's running plan: with several pieces of work in a
    // project, a fresh session carries on its own plan, not the newest one.
    const ownerSurface = owner ? (owner.sessions.find((y) => y.sessionId === sid) || {}).surfaceId : null;
    // Its own plan, done or not (lastWorkOf): a session out of its done work is never sent on another worker's plan.
    const workId = owner ? works.lastWorkOf(owner.id, ownerSurface) : null;
    const wv = workId ? (snapshot.works || []).find((w) => w.id === workId) : null;
    // The project's plan is not this session's when only its talk's line says who runs it (server/planfmt.mjs talkLine).
    const notIts = !!(owner && owner.plan && ((owner.brief && owner.brief.plan) || []).some((o) => o.plan && o.title === owner.plan.title && talkLine(o)));
    const runningPlan = wv
      ? (wv.plan.state !== 'done' && wv.plan.state !== 'stopped' ? { title: wv.title, refs: ((owner.brief && owner.brief.plan) || []).find((o) => o.plan && o.title === wv.title)?.refs || [] } : null)
      : owner && owner.plan && !notIts && owner.plan.state !== 'done' && owner.plan.state !== 'stopped' ? owner.plan : null;
    const prompt = resumePrompt(m, cwd) + (runningPlan ? ` The brief has a running plan, "${runningPlan.title.replace(/'/g, '')}", under ## Plan: read it first${(runningPlan.refs || []).length ? ', and the References listed under its Goal' : ''}, and carry on from the first step not ticked, by the rules written in it.` : '');
    // A worker on cards hands off to a fresh worker on cards on the same piece of work (docs/WORKERS.md section 7),
    // whatever the setting says now: the work was started on cards.
    const wrec = workers.bySession(sid);
    if (wrec && !wrec.endedAt && !wrec.handedOff) return await startFreshWorker(sid, m, wrec, { prompt, cwd, runningPlan, owner, fail });
    const kind = asst.kindOf(ev.all.get(sid) || m);
    const command = asst.launchCommand(kind, settings);
    const pargs = assistantsReg.promptArgs(kind, prompt);
    const copy = launch.typedLine({ cwd, command, args: pargs });
    // The fresh session opens in the terminal the old one ran in: a new
    // cmux tab next to it, a new iTerm2 tab in its window, or a new Rex tab
    // in its Rex session.
    const where = term.freshTerminal(sessionTerminal(sid, m));
    let open, whereRef;
    if (where.kind === 'cmux' && term.canDrive('cmux')) {
      const ws = workspaces.find((w) => w.id === m.workspaceId);
      if (!m.workspaceId) return fail('the hand-off did not record its cmux workspace.', { resumeCommand: copy });
      if (!ws) return fail('its cmux workspace is closed.', { resumeCommand: copy });
      const old = ws.surfaces.find((x) => x.id === m.surfaceId);
      open = { workspaceId: ws.id, paneId: old ? old.paneId : null };
      whereRef = ws.ref;
    } else if (term.canDrive(where.kind)) {
      open = { near: where.near, session: where.session || null, label: cwd ? path.basename(cwd) : null, ...(m.machine ? { machine: m.machine } : {}) };
      whereRef = term.nameOf(where.kind);
    } else {
      return fail(`it ran in ${term.nameOf(where.kind)}, where the board cannot open a tab. Copy the command and start it there.`, { resumeCommand: copy });
    }
    // The same project's, whoever shares its folder (server/startedfor.mjs).
    if (owner && reg.projects.some((p) => p.id === owner.id)) open.project = owner.id;
    // (cmux opens the tab in the folder itself, so its typed line has no cd.)
    const made = await term.startInTab({ kind: where.kind, open, cwd, command, args: pargs, paths: launchPaths(kind, sid), typeCd: where.kind !== 'cmux' });
    const tabFields = made.surfaceId ? { resumeSurfaceId: made.surfaceId, resumeSurfaceRef: made.surfaceRef || null, ...(open.workspaceId ? { resumeWorkspaceId: open.workspaceId } : {}) } : {};
    if (!made.ok) {
      if (made.question) return fail('the terminal was asking something. Retry, or copy the command.', { resumeQuestion: made.question, resumeCommand: copy, ...tabFields });
      if (made.opened) return fail(`${made.err}. Retry, or copy the command.`, { resumeCommand: copy, ...tabFields });
      return fail(`${term.nameOf(where.kind)} did not open a tab (${made.err}). Retry, or copy the command.`, { resumeCommand: copy });
    }
    // Started: confirmStarts makes it `resumed` once the session is seen.
    markers.set(sid, handoff.writeMarker(sid, { resumeLaunchedAt: new Date().toISOString(), resumeHow: made.how, resumeCommand: copy, resumeCwd: cwd, resumeKind: where.kind, ...tabFields }));
    if (workId && made.surfaceId) works.attach(workId, { surfaceId: made.surfaceId, how: 'handoff', from: ownerSurface });
    if (runningPlan) {
      try {
        const proj = findProject(owner.id);
        const bp = proj && registry.briefPath(proj);
        const n = bp ? planrun.writePickup(bp, runningPlan.title) : null;
        if (n) console.log(`plans: "${runningPlan.title}" picked up after a hand-off at step ${n}`);
      } catch (e) { console.error('plans: pick-up log:', e.message); }
    }
    console.log(`hand-off: fresh session for ${sid} in ${whereRef} (${made.surfaceRef}), ${made.how === 'program' ? 'as the tab\'s program' : 'typed at its prompt'}`);
    wantTick = true;
    setTimeout(() => { confirmStarts(); }, 1500);
    return { ok: true, surfaceRef: made.surfaceRef, how: made.how };
  } finally {
    starting.delete(sid);
  }
}

// A hand-off's fresh worker on cards: the same piece of work, its folder, the person's own claude on its stream
// with the hand-off's first words (server/workers.mjs start, `replaces` the one handing off). The old one is over
// for the board at once and ends once the fresh one has taken its first turn (endOld).
async function startFreshWorker(sid, m, wrec, { prompt, cwd, runningPlan, owner, fail }) {
  const kind = wrec.assistant || 'claude';
  const bin = wrec.bin || workerBin(kind);
  const PATH = wrec.path || assistantPath(path.basename(bin || kind)) || assistantPath(kind);
  const r = await workers.start({ work: wrec.work, project: wrec.project, projectName: wrec.projectName, title: wrec.title, cwd: cwd || wrec.cwd, prompt, bin, env: PATH ? { PATH } : null, replaces: wrec.id, assistant: kind, rules: wrec.rules || null });
  if (!r.ok) return fail(`${r.error} Retry, or open its terminal.`);
  markers.set(sid, handoff.writeMarker(sid, { resumeLaunchedAt: new Date().toISOString(), resumeHow: 'cards', resumeWorker: r.id, resumeSurfaceId: r.surfaceId, resumeCwd: cwd || wrec.cwd, resumeKind: 'ravenry' }));
  works.attach(wrec.work, { surfaceId: r.surfaceId, sessionId: r.session, how: 'handoff', from: wrec.surfaceId });
  // Its worktree follows it, as a worker started again in a new pane (workers.init moved).
  const wt = wrec.surfaceId ? worktrees.bySurface(wrec.surfaceId) : null;
  if (wt) worktrees.tag(wrec.surfaceId, { pane: r.pane });
  if (runningPlan) {
    try {
      const proj = findProject(owner.id);
      const bp = proj && registry.briefPath(proj);
      const n = bp ? planrun.writePickup(bp, runningPlan.title) : null;
      if (n) console.log(`plans: "${runningPlan.title}" picked up after a hand-off at step ${n}`);
    } catch (e) { console.error('plans: pick-up log:', e.message); }
  }
  console.log(`hand-off: fresh worker on cards for ${sid} ("${wrec.title}") in pane ${r.pane}, session ${r.session}`);
  wantTick = true;
  setTimeout(() => { confirmStarts(); }, 1500);
  return { ok: true, how: 'cards', surfaceRef: r.surfaceId };
}

// How long a started fresh session has to show before its hand-off says it
// did not start.
const START_CONFIRM_MS = Number(process.env.MC_START_CONFIRM_MS) || 20000;

// A started fresh session becomes `resumed` once it is seen: a session that
// started in its tab after the start (its hook events), or one with the
// hand-off's first prompt (freshSessionFor), or the assistant drawn on its
// tab's screen. Not seen within START_CONFIRM_MS: a resumeError, with the
// question the screen ends on when it asks one. Runs every tick.
let confirming = false;
async function confirmStarts() {
  if (confirming) return false;
  confirming = true;
  let changed = false;
  try {
    for (const [sid, m] of markers) {
      if (m.state !== 'written' || !m.resumeLaunchedAt || m.resumeError) continue;
      // A fresh worker on cards: running once its runner says so (its stream's own session).
      if (m.resumeWorker) {
        const fw = workers.get(m.resumeWorker);
        const fst = fw ? workers.statusOf(fw) : null;
        if (fw && fst && workers.alive(fw, fst) && fst.state !== 'starting') {
          markers.set(sid, handoff.writeMarker(sid, { state: 'resumed', resumedAt: new Date().toISOString(), resumeSessionId: fw.session, resumedBy: 'stream' }));
          console.log(`hand-off: the fresh worker for ${sid} is running on cards (its session ${fw.session})`);
          changed = true;
          continue;
        }
      }
      const since = Date.parse(m.resumeLaunchedAt) || 0;
      const fresh = freshSessionFor(sid, m);
      const tab = m.resumeSurfaceId ? { kind: term.kindOf(m.resumeSurfaceId), surfaceId: m.resumeSurfaceId } : null;
      let screen = null;
      if (!fresh && tab && term.canDrive(tab.kind)) screen = await term.readScreen(m.resumeWorkspaceId ? { ...tab, workspaceId: m.resumeWorkspaceId } : tab, 40).catch(() => null);
      const drawn = screen ? asst.detect(screen) : null;
      if (fresh || drawn) {
        markers.set(sid, handoff.writeMarker(sid, {
          state: 'resumed', resumedAt: new Date().toISOString(), resumeSessionId: fresh ? fresh.sessionId : null, resumedBy: fresh ? 'seen' : 'screen',
        }));
        console.log(`hand-off: the fresh session for ${sid} is running (${fresh ? 'its session ' + fresh.sessionId : 'its screen'})`);
        changed = true;
        continue;
      }
      if (Date.now() - since < START_CONFIRM_MS) continue;
      const q = screen ? launch.questionOf(screen) : null;
      markers.set(sid, handoff.writeMarker(sid, {
        resumeError: q ? "The fresh session didn't start: the terminal was asking something. Retry, or copy the command."
          : `The fresh session didn't start: nothing ran in its tab within ${Math.round(START_CONFIRM_MS / 1000)} s. Retry, or copy the command.`,
        ...(q ? { resumeQuestion: q } : {}),
      }));
      console.log(`hand-off: the fresh session for ${sid} was not seen within ${START_CONFIRM_MS} ms${q ? ` (its tab asks "${q}")` : ''}`);
      changed = true;
    }
  } finally {
    confirming = false;
  }
  if (changed) wantTick = true;
  return changed;
}

// A session started in a Ravenry pane (server/sessionstart.mjs plan): its
// assistant as the pane's program when the board finds it on this Mac
// (`sid`: the session it continues, whose PATH comes first), else typed at
// the pane's prompt (server/ravenryd.mjs startSession).
// An assistant whose hooks say nothing when a conversation is opened again
// (registry quietResume; Antigravity CLI sends its first event with the
// next message, measured on 1.5.14): the board notes the opening itself,
// as its SessionStart would, so the new pane shows the session at once.
function noteResumed(kind, sid, cwd, r) {
  if (!sid || !r || !r.ok || !r.pane || r.machine || !assistantsReg.of(kind).quietResume) return;
  let tp = null;
  try { tp = asst.findTranscript(kind, sid, cwd); } catch { tp = null; }
  const rec = daemonRecordOf({ source: 'hook', assistant: kind, pane: r.pane.id, at: new Date().toISOString(), state: 'idle', event: 'SessionStart', data: { hook_event_name: 'SessionStart', session_id: sid, source: 'resume', ...(cwd ? { cwd } : {}), ...(tp ? { transcript_path: tp } : {}) } });
  if (rec) events.ingestDaemon(rec);
}

function startPlanned(pl, sid = null) {
  const prog = pl.machine ? null : launch.program({ command: pl.command, args: pl.args || [], paths: launchPaths(pl.kind, sid) });
  return term.ravenryStart(prog ? { ...pl, program: launch.wrapped({ argv: prog.argv, path: prog.path, cwd: pl.cwd }) } : pl);
}

// Where the board looks for an assistant's program (server/launch.mjs
// program): the PATH the session it follows ran with, the newest session's
// of that assistant (server/sessionenv.mjs), the folder of the claudeBin or
// codexBin setting, then the board's own PATH with the folders the
// installers and the version managers use (server/binpath.mjs).
function launchPaths(kind, sid = null) {
  const out = [];
  const own = sid ? sessionenv.read(registry.RAVENRY_HOME, sid) : null;
  if (own) out.push({ path: own.path, from: 'session' });
  const last = sessionenv.newest(registry.RAVENRY_HOME, kind);
  if (last && (!own || last.path !== own.path)) out.push({ path: last.path, from: 'newest' });
  const set = reg && reg.settings ? (kind === 'codex' ? reg.settings.codexBin : reg.settings.claudeBin) : null;
  if (set && path.isAbsolute(set)) out.push({ path: path.dirname(set), from: 'setting' });
  const h = os.homedir();
  out.push({ path: binpath.searchDirs(process.env, h).join(':'), from: 'board' });
  return out;
}

// The terminal a session ran in, for its fresh session: its events say
// (iTerm2 or Rex with its tab as `near`, and Rex's session), else the tab
// its marker names, else cmux as before.
function sessionTerminal(sid, m) {
  const e = ev.all.get(sid);
  if (e && e.terminal && e.terminal !== 'cmux') return { kind: e.terminal, near: term.tabIdFor(e.terminal, e.terminalId), session: e.terminalSession || null };
  if (!(e && e.terminal) && m && m.surfaceId && term.kindOf(m.surfaceId) !== 'cmux') return { kind: term.kindOf(m.surfaceId), near: m.surfaceId };
  if (e && e.terminal === 'cmux') return { kind: 'cmux', near: null };
  // Nothing says where: the board's own terminal.
  return { kind: term.BOARD, near: null };
}

// Each written hand-off gets its fresh session once, when the terminal it
// goes to answers this tick (a cmux hand-off waits while cmux is down, an
// iTerm2 or Rex one while that terminal cannot be asked).
function autoStarts(workspaces, cmuxOk) {
  if (reg.settings.handoffAutoStart === false) return;
  for (const [sid, m] of markers) {
    if (m.state === 'written' && !m.resumeStartedAt && !starting.has(sid)) {
      const k = term.freshTerminal(sessionTerminal(sid, m)).kind;
      if (k === 'cmux' && term.canDrive('cmux') ? !cmuxOk : term.canDrive(k) && otherTabs[k] && !otherTabs[k].ok) continue;
      startFresh(sid, workspaces).catch((e) => console.error('hand-off start:', e.message));
    }
  }
}

// The old session ends once its fresh session has started (2026-11-29,
// the person: "End it now, and from now on end the old session once the new one
// has started"). server/handoffend.mjs decides from the marker and both
// sessions' hook events; here, every tick, a resumed hand-off whose fresh
// session has taken its first turn ends its old session the way Move here
// does (endHolder: SIGTERM so the assistant saves its transcript and takes
// its child processes with it, SIGKILL after 5 s only if it is still
// there), then closes its tab (a Ravenry pane: every process left in it).
// Right before, a fresh read of its tab: never over a dialog or text typed
// in its prompt (Claude Code's own suggestion does not count). Never the
// fresh session's tab or process. A Reopen record is kept (Sessions,
// Recently closed). A test board ends only the sessions MC_CLOSE_ALLOW
// names, as Close idle sessions does.
const oldWaits = new Map(); // sessionId -> handoffend.WAIT_WORDS code while it waits
let endingOld = false;
async function endOldSessions(projects) {
  if (endingOld) return;
  const todo = [...markers.values()].filter((m) => m.state === 'resumed' && !m.oldEndedAt && !m.oldKeptAt);
  for (const sid of [...oldWaits.keys()]) if (!todo.some((m) => m.sessionId === sid)) oldWaits.delete(sid);
  if (!todo.length) return;
  endingOld = true;
  let changed = false;
  try {
    for (const m of todo) {
      try { if (await endOld(m.sessionId, projects)) changed = true; } catch (e) { console.error(`hand-off: ending ${m.sessionId}:`, e.message); }
    }
  } finally {
    endingOld = false;
  }
  if (changed) wantTick = true;
}

async function endOld(sid, projects) {
  // From disk: what a restart or another board already did counts.
  let m = handoff.readMarker(sid);
  if (!m || m.state !== 'resumed' || m.oldEndedAt || m.oldKeptAt) return false;
  const iso = () => new Date().toISOString();
  const waitFor = (code) => {
    if (oldWaits.get(sid) === code) return false;
    oldWaits.set(sid, code);
    console.log(`hand-off: ${sid} stays open for now (${code})`);
    return true;
  };
  const local = !m.machine && !(ev.all.get(sid) || {}).machine;
  // A board that stopped while ending it never starts again: what is left says how it went.
  if (m.oldEndingAt) {
    const left = local ? await holdersOf(sid) : [];
    markers.set(sid, handoff.writeMarker(sid, left.length ? { oldKeptAt: iso(), oldKeptWhy: 'Ravenry restarted while closing it' } : { oldEndedAt: iso(), oldEnded: { how: 'restart' } }));
    console.log(`hand-off: ${sid} was being closed when the board stopped; ${left.length ? 'it still runs, left open' : 'it is gone'}`);
    return true;
  }
  let fresh = m.resumeSessionId ? ev.all.get(m.resumeSessionId) || null : null;
  if (!fresh) {
    const f = freshSessionFor(sid, m);
    if (f) { fresh = f; m = handoff.writeMarker(sid, { resumeSessionId: f.sessionId }); markers.set(sid, m); }
  }
  const e = ev.all.get(sid) || null;
  let row = null, owner = null;
  for (const p of projects) { const x = p.sessions.find((y) => y.sessionId === sid); if (x) { row = x; owner = p; break; } }
  const busy = busyOn(sid) || !!(row && (row.working || row.dialog));
  const d = handoffend.decide({ m, fresh, old: e, busy });
  if (d.act === 'none') return false;
  if (d.act === 'wait') return waitFor(d.why);
  if (d.act === 'keep') {
    oldWaits.delete(sid);
    markers.set(sid, handoff.writeMarker(sid, { oldKeptAt: iso(), oldKeptWhy: d.why }));
    console.log(`hand-off: ${sid} stays open: ${d.why}`);
    return true;
  }
  // A worker on cards that handed off: its pane closed (its runner ends as when the person closes it), never the
  // fresh worker's. Its pane is the board's own, so a test board ends it too.
  const oldWorker = workers.bySession(sid);
  if (oldWorker && oldWorker.handedOff && !oldWorker.endedAt) {
    m = handoff.writeMarker(sid, { oldEndingAt: iso() });
    markers.set(sid, m);
    oldWaits.delete(sid);
    const c = await workers.end(oldWorker, 'it handed off');
    markers.set(sid, handoff.writeMarker(sid, { oldEndedAt: iso(), oldEnded: { how: 'ended', pids: [], signals: [], tab: c && c.ok ? 'closed' : `not closed (${(c && (c.err || c.error)) || 'no answer'})`, turn: d.turn.by, turnAt: d.turn.at, fresh: fresh ? fresh.sessionId : m.resumeSessionId || null } }));
    console.log(`hand-off: ended the worker on cards ${sid} once its fresh worker took its first turn; its pane ${c && c.ok ? 'closed' : 'not closed'}`);
    return true;
  }
  const allow = sess.closeAllow();
  if ((allow || process.env.TEST_RAVENRY === '1') && !(allow && allow.has(sid))) return waitFor('test');
  // The fresh session's tab and process are never touched.
  const freshTabs = new Set([m.resumeSurfaceId, fresh && fresh.surfaceId, fresh && fresh.pane ? term.tabIdFor('ravenry', fresh.pane) : null].filter(Boolean));
  const notFresh = (h) => !(fresh && fresh.pid && h.pid === fresh.pid) && !(h.ravenryId && freshTabs.has(term.tabIdFor('ravenry', h.ravenryId)));
  const surf = row && row.surfaceId && !String(row.surfaceId).startsWith('ev:') && !freshTabs.has(row.surfaceId) ? row.surfaceId : null;
  const kind = asst.kindOf((row && row.assistant !== 'shell' && row.assistant) || e || m);
  let tab = null, screen = null;
  if (surf && !d.gone) {
    tab = await freshTab(surf).catch(() => null);
    if (tab) {
      const raw = await term.readScreen(tab, 40).catch(() => null);
      screen = raw == null ? null : asst.parseScreen(raw, kind);
      if (!screen || !screen.readable) return waitFor('unread');
      if (screen.dialog) return waitFor('busy');
      if (screen.draft) {
        let suggestion = false;
        if (kind === 'claude') {
          const g = await term.readStyled(tab).catch(() => null);
          const v = suggest.judgePrompt({ text: screen.draft, styled: suggest.styledPrompt(g) });
          suggestion = !!(v.sure && v.kind === 'suggestion');
        }
        if (!suggestion) return waitFor('typed');
      }
    }
  }
  // Recorded before anything is signalled: never twice.
  m = handoff.writeMarker(sid, { oldEndingAt: iso() });
  markers.set(sid, m);
  oldWaits.delete(sid);
  const holders = local ? (await holdersOf(sid)).filter(notFresh) : [];
  const live = !!(screen && screen.claudeLive);
  const closing = !!tab && (holders.length > 0 || live);
  if (closing || holders.length) {
    try {
      const p0 = holders.length ? procState.procs.find((x) => x.pid === holders[0].pid) : null;
      sess.writeClosed({
        id: sid, cwd: (e && e.cwd) || m.cwd || null, workspaceId: (tab && tab.workspaceId) || (row && row.workspaceId) || null, workspaceRef: (row && row.workspaceRef) || null, workspace: null,
        surfaceId: surf, term: tab ? tab.kind : term.kindOf(surf || ''), termSession: (tab && tab.sessionId) || null,
        project: owner && !owner.loose ? owner.name : null, projectId: owner ? owner.id : null, label: (row && row.topic) || (owner && owner.name) || sid.slice(0, 8),
        lastLine: 'Handed off, ended', memKb: p0 ? p0.rssKb : 0, pid: holders.length ? holders[0].pid : null, closedAt: iso(), assistant: kind, why: 'handoff',
      });
    } catch (err) { console.error(`hand-off: ${sid}: no Reopen record:`, err.message); }
  }
  const ended = [];
  for (const h of holders) ended.push(await endHolder(h, sid, 'hand-off'));
  const left = local ? (await holdersOf(sid)).filter(notFresh) : [];
  if (left.length) {
    markers.set(sid, handoff.writeMarker(sid, { oldKeptAt: iso(), oldKeptWhy: `it was still running (pid ${left.map((h) => h.pid).join(', ')})` }));
    console.log(`hand-off: ${sid} still runs after SIGKILL (pid ${left.map((h) => h.pid).join(', ')}), left open`);
    return true;
  }
  let tabWas = tab ? 'left' : 'none';
  if (closing) {
    const c = await (tab.kind === 'ravenry' ? term.ravenryClose(tab.surfaceId) : term.close(tab)).catch((err) => ({ ok: false, err: err.message }));
    // A tab whose program was the assistant can close by itself as it ends.
    tabWas = c.ok || !(await freshTab(surf).catch(() => null)) ? 'closed' : `not closed (${c.err || 'no answer'})`;
  }
  restartKeep.forget(sid);
  markers.set(sid, handoff.writeMarker(sid, {
    oldEndedAt: iso(),
    oldEnded: { how: d.gone && !ended.length ? 'already ended' : 'ended', pids: ended.map((x) => x.pid), signals: ended.map((x) => x.signal || 'skipped'), tab: tabWas, turn: d.turn.by, turnAt: d.turn.at, fresh: fresh ? fresh.sessionId : null },
  }));
  console.log(`hand-off: ended ${sid} once ${fresh ? fresh.sessionId : 'its fresh session'} took its first turn (${d.turn.by} at ${d.turn.at}): ${ended.length ? ended.map((x) => `${x.pid} ${x.signal || 'skipped'}`).join(', ') : 'no process left'}; its tab ${tabWas}`);
  return true;
}

// "Hand off now": a request marker the hook acts on at the next stop. On a
// session at rest, which has no next stop until it gets a message, it acts
// at once (server/handoffnow.mjs): a hand-off already written since the
// person's last prompt counts as written; otherwise the hook's own request
// is typed at its prompt, in a tab on this Mac the board types into, whose
// fresh read shows it idle with nothing typed. Anything else waits, says
// why on the board, and is delivered by the tick once the session is at
// rest (retryHandoffs).
async function requestHandoff({ projectId, surfaceId }) {
  const p = snapshot.projects.find((x) => x.id === projectId);
  if (!p) return { ok: false, status: 404, error: 'No such project.' };
  const s = p.sessions.find((x) => x.surfaceId === surfaceId) || p.sessions.find((x) => x.surfaceId === p.primary);
  if (!s || !s.sessionId) return { ok: false, status: 409, error: `No ${asst.of(s ? s.assistant : p.assistant).SHORT} session to hand off here.` };
  const prev = handoff.readMarker(s.sessionId);
  if (prev && (prev.state === 'written' || prev.state === 'resumed')) return { ok: false, status: 409, error: 'This session has already handed off.' };
  const r = await deliverHandoff(p, s, prev, 'press');
  if (r.delivered === 'next stop') console.log(`hand-off: ${s.sessionId} asked for by hand; it waits (${r.why})`);
  const settings = reg.settings || {};
  // The words every client shows for the answer (shared/strings/en.json).
  const say = r.delivered === 'written' ? word(settings.handoffAutoStart !== false ? 'session.handOffWritten' : 'session.handOffWrittenStart')
    : r.delivered === 'now' ? word('session.handOffAsked') : waitWords(r.wait, s.assistant) || word('session.handOffQueued');
  return { ok: true, state: r.state, atRest: r.atRest, delivered: r.delivered, say, ...(r.why ? { why: r.why } : {}), ...(r.wait ? { wait: r.wait } : {}) };
}

// Why a request by hand waits, worded for the card, the phone and the
// toast (shared/strings session.handOffWaits.<code>), or null.
function waitWords(code, assistant) {
  if (!code || !handoffnow.WAITS[code]) return null;
  return word(`session.handOffWaits.${code}`, { name: asst.of(asst.kindOf(assistant)).SHORT });
}

// The board's state of a snapshot session, for handoffnow.restOf.
function restOfSession(s) {
  return handoffnow.restOf({ live: !!s.live, working: !!s.working, dialog: !!s.dialog, last: lastForRest(s.sessionId) });
}

// Its newest event, or the Stop that Claude Code's idle notice came after: what its turn left running is on the Stop,
// and a request by hand must not wait for a shell only because the notice came.
function lastForRest(sid) {
  const e = ev.all.get(sid) || null;
  return e ? endedStop(e) || e.last || null : null;
}

// One Hand off now, from a press or from the tick (`by`), on a snapshot
// session: its fresh tab, its target and the same path either way.
const handingOff = new Set(); // sessionIds with a request under way
async function deliverHandoff(p, s, prev, by) {
  const sid = s.sessionId;
  const rest = restOfSession(s);
  if (handingOff.has(sid)) return { state: (prev && prev.state) || 'queued', delivered: 'next stop', why: 'a request is already under way', atRest: rest.atRest };
  handingOff.add(sid);
  try {
    const e = ev.all.get(sid) || {};
    const kind = asst.kindOf(s.assistant);
    const local = !s.machine && !p.machine;
    const cwd = e.cwd || (prev && prev.cwd) || null;
    const target = local && cwd ? targetFor(cwd, s.workspaceId, p.id) : null;
    // Any tab on this Mac the board types into (a Ravenry pane, cmux,
    // iTerm2, Rex), as a message from the board would be.
    let tab = null;
    if (rest.atRest && local && !s.cannotType && !String(s.surfaceId || '').startsWith('ev:')) {
      try { tab = await freshTab(s.surfaceId); } catch { tab = null; }
    }
    const settings = reg.settings || {};
    const where = term.nameOf(term.kindOf(s.surfaceId));
    // A worker on cards: no prompt on a screen to read or type at; its request goes as a turn of its own through
    // its stream (server/workers.mjs deliver, kind handoff), and at rest it is at its prompt by its stream's word.
    const cards = !!(s.stream && s.stream.drive === 'cards' && workers.byPane(s.surfaceId));
    const streamPane = cards ? {
      read: async () => ({ readable: true, claudeLive: true, working: !!s.working, dialog: false, agentsRunning: 0, draft: '' }),
      suggestion: async () => false,
      type: (text) => workers.deliver(s.surfaceId, text, { kind: 'handoff', fresh: true }),
    } : null;
    const r = await handoffnow.request({
      session: { sessionId: sid, workspaceId: s.workspaceId, surfaceId: s.surfaceId, atRest: rest.atRest, busy: rest.busy, local, pane: !!tab || cards, kind },
      prev, target, cwd, transcriptPath: e.transcriptPath || (prev && prev.transcriptPath) || null,
      ctx: s.ctx || {}, settings, by,
      decisions: (() => { try { return decisions.promptBlock((target && target.projectId) || p.id); } catch { return ''; } })(),
      pane: streamPane || (tab ? {
        read: async () => asst.parseScreen(await term.readScreen(tab, 40), kind),
        // Text in the prompt: the assistant's suggestion (Claude Code's dim
        // one) is typed over, never a half-typed reply. A styled read
        // decides where the terminal has one; a press in a terminal without
        // (iTerm2, Rex) makes sure as a message from the board does (the
        // probe). The tick never probes.
        suggestion: async (screen, { probe = false } = {}) => {
          if (kind !== 'claude') return false;
          const g = await term.readStyled(tab).catch(() => null);
          const v = suggest.judgePrompt({ text: screen.draft, styled: suggest.styledPrompt(g) });
          if (v.sure) return v.kind === 'suggestion';
          if (!probe) return 'unsure';
          const sure = await asst.surePrompt(kind, tab, screen).catch(() => null);
          return !!(sure && sure.sure && sure.kind === 'suggestion');
        },
        // The hand-off request through deliver() too: typed into its terminal, as today.
        type: (text) => workers.deliver(s.surfaceId, text, { kind: 'handoff', type: () => asst.typeMessage(kind, { ...tab, by: 'hand-off' }, text, { where }) }),
      } : null),
      log: (line) => console.log(line),
    });
    markers.set(sid, handoff.readMarker(sid));
    wantTick = true;
    return { ...r, atRest: rest.atRest };
  } finally {
    handingOff.delete(sid);
  }
}

// A worker on cards at the end of a turn (server/workers.mjs poll): the Stop hook's own decision (server/
// handoffstop.mjs decideStop, on what a Stop would give it: its session, transcript, folder and last words), and
// its request sent as a turn of its own through its stream (docs/WORKERS.md section 7). Its pane's Stop hook stands
// down (RAVENRY_TRANSPORT, ravenryd skipHandoffFor), so it is asked once. A hand-off it wrote is seen here too.
async function workerTurnEnded(rec, st) {
  const sid = st.session || rec.session;
  if (!sid || rec.handedOff) return;
  const e = ev.all.get(sid) || {};
  const cwd = st.cwd || rec.cwd;
  // Its transcript: Claude Code's session file, Codex's rollout (its thread's path, from its app-server), Antigravity
  // CLI's conversation log, OpenCode's session file from Ravenry's plugin (none without it: no hand-off is asked).
  const kind = rec.assistant || 'claude';
  const codex = kind === 'codex';
  const transcript = codex ? st.rollout || e.transcriptPath || null
    : kind === 'claude' ? e.transcriptPath || path.join(CLAUDE_PROJECTS, String(cwd || '').replace(/[^A-Za-z0-9-]/g, '-'), `${sid}.jsonl`)
      : kind === 'antigravity' ? e.transcriptPath || agyTranscript(sid) : e.transcriptPath || null;
  const input = { session_id: sid, cwd, transcript_path: transcript, last_assistant_message: (st.said && st.said.text) || '', stop_hook_active: false };
  let out = null;
  try { out = await decideStop(input, { assistant: kind, tab: { surfaceId: rec.surfaceId } }); } catch (err) { console.error(`hand-off: ${sid} on cards:`, err.message); return; }
  const m = handoff.readMarker(sid);
  if (m) markers.set(sid, m);
  wantTick = true;
  if (!out || out.decision !== 'block' || !out.reason) {
    if (m && m.state === 'written' && m.writtenSeenBy === 'hook') console.log(`hand-off: "${rec.title}" on cards wrote its hand-off`);
    return;
  }
  const r = await workers.deliver(rec.surfaceId, out.reason, { kind: 'handoff', fresh: true });
  console.log(`hand-off: "${rec.title}" on cards asked to hand off at the end of its turn${r && r.ok ? ` (${r.delivered})` : `, not delivered: ${(r && r.error) || 'no worker'}`}`);
}

// A request by hand that waits (handoffnow.waiting) on a session now at
// rest: the press's path again, at most every RETRY_MS per session, so a
// turn that ends, a dialog answered or agents done deliver it with no
// message from the person. A wait that changes is logged once.
const HANDOFF_RETRY_MS = 5000;
const handoffTried = new Map(); // sessionId -> { at, wait }
function retryHandoffs(projects) {
  const nowMs = Date.now();
  for (const p of projects) {
    for (const s of p.sessions) {
      if (!s.sessionId || !s.live || handingOff.has(s.sessionId)) continue;
      // A worker on cards is asked at the end of its turn (workerTurnEnded), never by the tick's retry.
      if (s.stream && s.stream.drive === 'cards') continue;
      // Nowhere the board can type: it waits for its next stop, and says so.
      if (s.machine || p.machine || s.cannotType || String(s.surfaceId || '').startsWith('ev:')) continue;
      const m = markers.get(s.sessionId);
      if (!handoffnow.waiting(m, nowMs)) { handoffTried.delete(s.sessionId); continue; }
      if (!restOfSession(s).atRest) continue;
      const t = handoffTried.get(s.sessionId);
      if (t && nowMs - t.at < HANDOFF_RETRY_MS) continue;
      handoffTried.set(s.sessionId, { at: nowMs, wait: t ? t.wait : null });
      deliverHandoff(p, s, handoff.readMarker(s.sessionId) || m, 'tick').then((r) => {
        const seen = handoffTried.get(s.sessionId);
        if (r.delivered !== 'next stop') { handoffTried.delete(s.sessionId); return; }
        if (seen && seen.wait !== r.wait) { seen.wait = r.wait; console.log(`hand-off: ${s.sessionId} at rest, asked for by hand, still waits (${r.why})`); }
      }).catch((e) => console.error('hand-off retry:', e.message));
    }
  }
}

// ------------------------------------------------------------ actions

// A tab of the project's in the board's own terminal (iTerm2 mode, Rex
// mode), so a new one opens in the same window (Rex: the same Rex
// session): its primary session's, else any.
function nearTab(projectId) {
  if (term.BOARD === 'cmux') return null;
  const p = snapshot.projects.find((x) => x.id === projectId);
  const mine = p ? p.sessions.filter((x) => x.terminal && x.term === term.BOARD) : [];
  const s = mine.find((x) => x.surfaceId === p.primary) || mine[0];
  return s ? s.surfaceId : null;
}

// A registered project, else this tick's card for a loose session.
// The open checkpoints for the board and the app, each with the project and
// session whose pane asked, when the board knows it.
// Approvals a page's run button opened (the person pressed it, no agent
// asked): checkpoint id -> { page, label, project }.
const pageRuns = new Map();

// What a checkpoint says (server/cpwords.mjs), worded on this computer
// with the sidebar's names for panes: attached to every checkpoint the hub
// hands out, as `words`.
function cpWords(cp, projects = snapshot.projects || []) {
  const out = cpwords.withWords(cp, { platform: process.platform, hubName: phone.hubName(), paneName: (pane) => sidebar.paneNameIn(projects, pane) });
  // A command's Run in a phone app asks for the phone's own check first, in each platform's word (shared/strings phone.runFirst.*).
  if (out.words && out.words.kind === 'approve') out.words.runFirst = { android: word('phone.runFirst.android'), ios: word('phone.runFirst.ios') };
  // The board in a browser shows a secret, a pick or a drive but answers none (server/person.mjs): where to answer it, and a pick's
  // pictures to look at up close (public/gallery.js openPick), in the shared words (shared/strings pick.*).
  if (out.words && ['secret', 'pick', 'drive'].includes(out.words.kind)) {
    const n = (cp.variants || []).length;
    out.words.board = {
      elsewhere: word(out.words.kind === 'secret' ? 'pick.typeElsewhere' : 'pick.answerElsewhere'),
      ...(out.words.kind === 'pick' ? { look: word('pick.look'), sub: word('pick.viewerSub', { top: out.words.top || '', n }), keys: word('pick.keysHint'), close: word('pick.close'), fit: word('pick.fit'), cantPlay: word('pick.cantPlay') } : {}),
    };
  }
  return out;
}

/** A checkpoint a page's run button opened carries its page's name and button (its heading says them, never "The agent"). */
function withPageRun(cp) {
  const run = cp && pageRuns.get(cp.id);
  return run ? { ...cp, page: { title: run.page, label: run.label } } : cp;
}

/** The tabs whose session asked a card that is still open (its pane's tab): alerted by the card. */
function cardedTabs() {
  const out = new Set();
  for (const cp of checkpoints.list()) if (cp.state === 'open' && cp.pane) { const tab = term.tabIdFor('ravenry', cp.pane); if (tab) out.add(tab); }
  return out;
}

// An open card never depends on one tick's row: the Desk draws a card in
// its session's row, and a tick that missed the session (its daemon slow to
// list its panes) had no row for it and no project for the card, so an
// open pick vanished from the Desk until a later tick (2026-11-28). Each
// open card keeps the row it was last shown in; a tick with no row for it
// shows that row again, and the card keeps that row's project. Forgotten
// once the card closes.
const cardRows = new Map(); // checkpoint id -> the Desk row it was last shown in
function keepCardRows(desk, cpView) {
  const open = cpView.filter((c) => c.state === 'open');
  const ids = new Set(open.map((c) => c.id));
  for (const id of cardRows.keys()) if (!ids.has(id)) cardRows.delete(id);
  const shown = new Set();
  for (const r of desk.sessions) for (const id of r.cards || []) { shown.add(id); cardRows.set(id, r); }
  let kept = 0;
  for (const cp of open) {
    const r = cardRows.get(cp.id);
    if (!r) continue;
    if (!cp.projectId) { cp.projectId = r.project; cp.project = cp.project || r.projectName || null; cp.surfaceId = cp.surfaceId || r.surfaceId; }
    if (shown.has(cp.id)) continue;
    const here = desk.sessions.find((x) => x.key === r.key);
    if (here) { here.cards = [...(here.cards || []), cp.id]; if (here.group !== 'card') here.group = 'card'; }
    else { desk.sessions.push({ ...r, cards: (r.cards || []).filter((id) => ids.has(id)) }); kept++; }
    shown.add(cp.id);
  }
  if (kept && !keptSaid) { keptSaid = true; console.log(`desk: ${kept} row${kept === 1 ? '' : 's'} with an open card kept from the last tick, this tick had no row for ${kept === 1 ? 'its session' : 'their sessions'}`); }
  else if (!kept) keptSaid = false;
}
let keptSaid = false;

// Work on a machine that is away (docs/REMOTE.md, F4, the asleep picture A; server/awaywork.mjs): each row and card
// of another machine says what kind of machine it is (its mark); a row whose machine is asleep or not answering gets
// what it said last, Wait and the words waiting. A machine the person waited for that is back: one alert. Words that
// waited for a machine now back: sent in order (awayFlush). Forgotten once their session left the Desk while its
// machine answers (only on a tick that read every tab).
function awayRows(desk, cpView, fullRead) {
  if (!desk) return;
  for (const r of desk.sessions) if (r.machine) r.machineKind = machines.kindOf(r.machine);
  for (const c of cpView || []) if (c.machine) c.machineKind = machines.kindOf(c.machine);
  for (const b of awaywork.note(desk.sessions)) {
    const sent = awaywork.queued(b.key).length;
    // Updates' line on every client (things from elsewhere): kept 10 minutes, each once by its id.
    awayBacks.push({ id: `${b.key}@${b.since || ''}`, key: b.key, machine: b.machine, project: b.project, projectName: b.projectName, since: b.since, at: new Date().toISOString(), sent });
    if (!b.waited) { console.log(`desk: ${b.machine} is back for ${b.key}`); continue; }
    console.log(`desk: ${b.machine} is back for ${b.key}, the person waited for it`);
    try { alerts.machineBackAlert({ machine: b.machine, projectId: b.project, projectName: b.projectName, sent, boardUrl: boardUrl() }); } catch (e) { console.error('alerts:', e.message); }
  }
  while (awayBacks.length && Date.now() - Date.parse(awayBacks[0].at) > 600000) awayBacks.shift();
  // Machines back in the last 10 minutes, for Updates (docs/REMOTE.md, F4): { id, key, machine, projectName, at, sent }.
  desk.backs = awayBacks.slice(-20);
  const rows = new Map(desk.sessions.map((r) => [r.key, r]));
  if (fullRead) {
    // A machine away, or back less than two minutes ago (its panes listed again a moment after it connects): kept.
    const dropped = awaywork.prune((k, machine) => rows.has(k) || (!!machine && (!!machineAway(machine) || (machines.upFor(machine) ?? Infinity) < 120000)));
    for (const x of dropped) console.log(`desk: a message that waited for ${x.machine || 'a machine'} dropped, its session ${x.key} left the Desk`);
  }
  if (awaywork.queuedKeys().some((k) => rows.has(k) && !rows.get(k).away)) void awayFlush();
}

const awayBacks = [];

// The words that waited for a machine, sent once it is back: one at a time per session, oldest first, as the
// person's own (typed through sendMessage as a reply is). Not sent (its prompt holds the person's own words, a
// dialog is open): it stays first, tried again in 15 s, the reason on it for the chat.
let awayFlushing = false;
const awayHeld = new Map(); // key -> { until, why }
async function awayFlush() {
  if (awayFlushing) return;
  awayFlushing = true;
  try {
    for (const key of awaywork.queuedKeys()) {
      const r = (snapshot.desk && snapshot.desk.sessions || []).find((x) => x.key === key);
      if (!r || r.away) continue;
      const held = awayHeld.get(key);
      if (held && Date.now() < held.until) continue;
      for (let x = awaywork.first(key); x; x = awaywork.first(key)) {
        // Its files held here go there first, under the names they get there.
        let sendPaths = x.paths || [];
        if (sendPaths.length) {
          const ph = await putHeld(findProject(r.project), sendPaths);
          if (!ph.ok) { awayHeld.set(key, { until: Date.now() + 15000, why: ph.error }); console.log(`desk: a file that waited for ${r.machine} not sent yet: ${ph.error}`); break; }
          sendPaths = ph.paths;
        }
        const res = await sendMessage({ projectId: r.project, surfaceId: r.surfaceId, text: x.text, paths: sendPaths, choice: null, by: x.by || 'desk' });
        if (!res.ok) {
          awayHeld.set(key, { until: Date.now() + 15000, why: res.error || 'Not sent.' });
          console.log(`desk: a message that waited for ${r.machine} not sent to ${r.surfaceId} yet: ${res.error}`);
          break;
        }
        awaywork.shift(key);
        awayHeld.delete(key);
        console.log(`desk: a message that waited for ${r.machine} typed into ${r.surfaceId} (${res.delivered})`);
      }
    }
  } finally {
    awayFlushing = false;
  }
  wantTick = true; setTimeout(tick, 200);
}

// A chat of a session on another machine: its machine's kind, and while it is away (docs/REMOTE.md, F4) the state its
// chat ends with (the row's away) and the person's words waiting for it, each with why it was not sent yet.
function awayChat(key, machine) {
  const r = (snapshot.desk && snapshot.desk.sessions || []).find((x) => x.key === key);
  const held = awayHeld.get(key);
  const fileOf = (p) => {
    const local = places.localPath(machine, p);
    let size = null;
    try { size = fs.statSync(local).size; } catch { /* gone */ }
    const type = madefiles.serveType(p);
    return { name: path.posix.basename(p), path: p, size, type, picture: madefiles.isPicture(madefiles.typeOf(p)), url: `/api/desk/file?key=${encodeURIComponent(key)}&path=${encodeURIComponent(p)}` };
  };
  return { machineKind: machines.kindOf(machine), away: (r && r.away) || null, waiting: awaywork.queued(key).map((x, i) => ({ text: x.text, at: x.at, files: (x.paths || []).map(fileOf), ...(i === 0 && held ? { why: held.why } : {}) })) };
}

// Wait (an alert when its machine is back) and Try again now (the hub dials that machine at once, or pings a
// connection whose listing stopped answering) on work whose machine is away (docs/REMOTE.md, F4).
//   POST /api/desk/away  { key, act: 'wait' | 'unwait' | 'retry' }
async function deskAway(req, res) {
  let body;
  try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const key = String(body.key || '');
  const r = (snapshot.desk && snapshot.desk.sessions || []).find((x) => x.key === key);
  if (!r || !r.machine) return sendJson(res, 404, { error: 'That session is not on the Desk, or it runs on this Mac.' });
  const act = String(body.act || '');
  if (act === 'wait' || act === 'unwait') {
    if (act === 'wait' && !r.away) return sendJson(res, 409, { error: `${r.machine} answers now.` });
    const on = awaywork.wait(key, act === 'wait', { machine: r.machine, since: r.away ? r.away.since : null });
    console.log(`desk: ${on ? 'waiting' : 'no longer waiting'} for ${r.machine} for ${key}`);
    wantTick = true; setTimeout(tick, 30);
    return sendJson(res, 200, { ok: true, waiting: on });
  }
  if (act === 'retry') {
    const lost = machines.lostOf(r.machine);
    const did = lost ? machines.retry(r.machine) : machines.pingNow(r.machine);
    console.log(`desk: try again now on ${r.machine} for ${key} (${lost ? (did ? 'dialing' : 'already dialing') : did ? 'pinged' : 'not connected'})`);
    wantTick = true; setTimeout(tick, 1500);
    return sendJson(res, 200, { ok: true, trying: true });
  }
  return sendJson(res, 400, { error: 'Wait, stop waiting, or try again.' });
}

function checkpointsView(projects) {
  const open = checkpoints.list();
  // An ask's "Checked your decisions first" (decisions.checkedBefore): the ledger read once.
  let ledger = null;
  const checked = (cp, projectId) => {
    if (cp.kind !== 'ask') return null;
    try { ledger = ledger || decisions.load(); } catch { ledger = []; }
    const list = decisions.checkedBefore(projectId, cp.created_at, { list: ledger });
    return list.length ? list : null;
  };
  return open.map((cp) => {
    const tab = cp.pane ? term.tabIdFor('ravenry', cp.pane) : null;
    const p = tab ? projects.find((x) => x.sessions.some((y) => y.surfaceId === tab)) : null;
    const { daemon: _d, ...rest } = cp;
    const run = pageRuns.get(cp.id);
    const kept = cp.kind === 'pick' ? picks.record(cp.id) : null;
    const dn = cp.kind === 'drive' && rest.drive ? driveNames.get(cp.id) : null;
    if (dn) rest.drive = { ...rest.drive, name: dn.name || null, session: dn.session || null };
    const ck = checked(cp, p ? p.id : null);
    // The video each variant plays (a video, a page that holds one): its URL.
    // Its type (videoType: a client that cannot decode it shows a still that says so).
    if (cp.kind === 'pick' && Array.isArray(rest.variants)) rest.variants = rest.variants.map((v, n) => { const u = picks.videoUrl(cp.id, v, n, kept); const t = u && picks.videoTypeOf(kept, n); return u ? { ...v, video: u, ...(t ? { videoType: t } : {}) } : v; });
    // Keyed to the piece of work its session belongs to (server/works.mjs), null for a session of none. A worker's
    // own request is its piece of work's from the start, before its session's row is read (server/workers.mjs).
    const wk = !p && ((cp.kind === 'permission' && cp.permission) || ((cp.kind === 'ask' || cp.kind === 'pick' || cp.kind === 'secret') && cp.question) || (cp.kind === 'call' && cp.call)) ? workers.get((cp.permission || cp.question || cp.call).worker) : null;
    const wp = wk ? projects.find((x) => x.id === wk.project) || null : null;
    if (wp) return cpWords({ ...rest, projectId: wp.id, project: wp.name, surfaceId: tab, workId: wk.work }, projects);
    return cpWords({ ...rest, projectId: p ? p.id : null, project: p ? p.name : run && run.project ? run.project : null, surfaceId: tab, workId: p ? works.workOf(p.id, tab) : null, ...(!p && askerPanes.has(cp.id) ? { paneName: askerPanes.get(cp.id) } : {}), ...(ck ? { checked: ck } : {}), ...(run ? { page: { title: run.page, label: run.label } } : {}), ...(kept ? { pick_record: { file: path.join(kept.dir, 'pick.json'), variants: kept.variants.map((v, n) => ({ label: v.label, type: v.type, ...(v.description ? { description: v.description } : {}), url: `/api/checkpoints/${encodeURIComponent(cp.id)}/variants/${n}`, kept: !!v.file, ...(v.video ? { video: `/api/checkpoints/${encodeURIComponent(cp.id)}/variants/${n}?as=video` } : {}) })) } } : {}) }, projects);
  });
}

function onCheckpoint(cp, where) {
  // A pick's pictures are kept with its project in Ravenry's data
  // (server/picks.mjs) as soon as it is seen, and its answer once it closes.
  if (cp && cp.kind === 'pick') keepPick(cp, where);
  if (!checkpoints.take(cp, where)) return;
  const tab = cp.pane ? term.tabIdFor('ravenry', cp.pane) : null;
  const p = tab && snapshot && snapshot.projects ? snapshot.projects.find((x) => x.sessions.some((y) => y.surfaceId === tab)) : null;
  // A card asked from a pane in no project (a plain shell): its pane's name, for the board's row of it.
  if (!p && cp.pane && !where.machine) paneName(cp.pane).then((n) => { if (n) { askerPanes.set(cp.id, n); if (askerPanes.size > 200) askerPanes.delete(askerPanes.keys().next().value); wantTick = true; setTimeout(tick, 30); } }, () => {});
  const alert = (names = {}) => { try { alerts.checkpointAlert(cp, { project: p || null, machine: where.machine, boardUrl: boardUrl(), paneName: names.name || null, askerName: names.session || null }); } catch (e) { console.error('alerts:', e.message); } };
  // A drive names the pane it would act on, and the pane that asks, as the
  // sidebar and the tabs do, whether or not a session runs in them.
  if (cp.kind === 'drive' && cp.drive && cp.drive.pane) {
    const asker = cp.pane && !(p && p.sessions.some((y) => y.surfaceId === tab)) ? paneName(cp.pane) : Promise.resolve(null);
    Promise.all([paneName(cp.drive.pane), asker]).then(([name, session]) => {
      const names = { name, session: session || (p && p.sessions.find((y) => y.surfaceId === tab) || {}).topic || null };
      driveNames.set(cp.id, names);
      if (driveNames.size > 200) driveNames.delete(driveNames.keys().next().value);
      alert(names);
    }, () => alert());
  } else alert();
}

// The open cards the person answered in their session's terminal, each
// withdrawn once at its daemon (not holding up the tick); one that could
// not be is tried again after a minute. The session is the card's pane's,
// as checkpointsView finds it.
const withdrawing = new Map(); // id -> when it was tried
// Each session's tab -> { at: when the person last wrote to it (ms, its
// transcript's; terminalanswer.personAt), sessionId }, as the tick's last
// build of the projects read them (the state's sessions carry no transcript).
const personAtByTab = new Map();
function withdrawAnswered(projects) {
  const sessionOf = (cp) => {
    const tab = term.tabIdFor('ravenry', cp.pane);
    if (!tab || !(projects || []).some((p) => p.sessions.some((y) => y.surfaceId === tab))) return null;
    return personAtByTab.get(tab) || null;
  };
  const now = Date.now();
  for (const [id, at] of withdrawing) if (now - at > 10 * 60000) withdrawing.delete(id);
  // A worker's own request (server/workers.mjs) is the worker's to withdraw: never by the person's words in its chat.
  for (const { cp, session } of terminalanswer.answeredInTerminal(checkpoints.list().filter((c) => c.daemon !== checkpoints.HUB_HELD), sessionOf)) {
    const tried = withdrawing.get(cp.id);
    if (tried && now - tried < 60000) continue;
    withdrawing.set(cp.id, now);
    checkpoints.withdrawAnswered(cp.id, term.ravenryCancel).then((r) => {
      if (r.ok) {
        console.log(`checkpoints: withdrew ${cp.id} (${cp.kind}): the person answered ${session.sessionId ? `session ${session.sessionId}` : 'its session'} in the terminal`);
        wantTick = true; setTimeout(tick, 30);
      } else if (r.code !== 'not_found' && r.code !== 'not_open') console.error(`checkpoints: could not withdraw ${cp.id}: ${r.error}`);
    }, (e) => console.error(`checkpoints: could not withdraw ${cp.id}: ${e.message}`));
  }
}

// An answer on a card reaches the agent that asked (server/cardanswer.mjs):
// a card that closed with nobody waiting on it is typed into the session
// its pane runs, through the composer's send path (as Reply does), so a
// session mid-turn gets it the way a typed message would (Claude Code
// queues it). A session that is gone gets nothing and the card's record
// says so; one that cannot take it yet (half-typed text, a choice open on
// screen) is tried again for a while. A page's run has no agent to tell.
const delivering = new Set();
checkpoints.onClosed((cp) => { if (cardanswer.wants(cp) && !pageRuns.has(cp.id)) void deliverAnswer(cp); });
async function deliverAnswer(cp) {
  if (delivering.has(cp.id)) return;
  delivering.add(cp.id);
  const text = cardanswer.lineFor(cp);
  const end = Date.now() + cardanswer.RETRY_MS;
  const done = (how, why = '') => {
    checkpoints.markDelivered(cp.id, how);
    console.log(`checkpoints: ${cp.id} (${cp.kind}) closed with nobody waiting: ${how === 'session' ? 'its answer was typed into its session' : `not delivered (${how}${why ? `: ${why}` : ''})`}`);
    wantTick = true; setTimeout(tick, 30);
  };
  try {
    for (;;) {
      const tab = term.tabIdFor('ravenry', cp.pane);
      const p = tab ? (snapshot.projects || []).find((x) => x.sessions.some((y) => y.surfaceId === tab)) : null;
      if (!p) return done('ended', 'no session in its pane');
      const r = await sendMessage({ projectId: p.id, surfaceId: tab, text, by: 'card' });
      if (r.ok) return done('session');
      if (r.gone) return done('ended', r.error);
      if (Date.now() > end) return done('failed', r.error);
      await new Promise((ok) => setTimeout(ok, cardanswer.RETRY_EVERY_MS));
    }
  } catch (e) {
    done('failed', e.message);
  } finally { delivering.delete(cp.id); }
}

// A drive's pane and asker as people know them, by checkpoint id, for the
// board's checkpoints and the phone's alert: { name, session }.
const driveNames = new Map();
// A card asked from a pane in no project: its pane's name, by checkpoint id (onCheckpoint).
const askerPanes = new Map();

// A pane as the sidebar and the tabs name it: the topic of the session that
// runs in it, else its name, its title or its command's program; null when
// no daemon here knows it.
async function paneName(pane) {
  const tab = term.tabIdFor('ravenry', pane);
  for (const p of (snapshot && snapshot.projects) || []) {
    const s = p.sessions.find((x) => x.surfaceId === tab);
    if (s) return s.topic || p.name;
  }
  const x = await paneInfo(pane);
  if (!x) return null;
  return x.name || x.title || (x.command && x.command[0] ? path.basename(x.command[0]) : null);
}

function safe(fn) { try { return fn(); } catch (e) { return { state: 'unreadable', error: e.message }; } }

// The project a reader or an agent names: its id, its name, or a folder in
// it or in one of its sessions' worktrees (server/decisions.mjs).
function projectIdOf(name) {
  const all = [...((reg && reg.projects) || []), ...loose, ...unowned];
  const p = decisions.resolveProject(name, all, worktrees.folders());
  return p ? p.id : null;
}

// A pick checkpoint's variant n, served from the copy kept in Ravenry's
// data (server/picks.mjs), made from the machine that holds the
// checkpoint if it is not kept yet. Only the files the checkpoint names;
// HTML and SVG come sandboxed, so they never run a script on the hub's
// origin.
// ?as=png: an HTML variant drawn to a picture (once, kept beside it), for
// a client that draws pictures and never a web page (the native Mac app,
// the board's tiles and Compare), by the Mac's Quick Look with no script,
// no network and only the page's own data: pictures (server/pagepicture.mjs;
// never Playwright, which the installed app does not ship); a picture
// variant is served as it is.
// ?as=video: the video a variant plays (a video's own file, a page's video
// kept beside it, server/picks.mjs). A video is served in parts as a player
// asks (Range, 206), so it starts at once and scrubs.
const variantShots = new Map();
async function variantPng(k) {
  const png = k.file.replace(/\.html?$/, '.png');
  if (fs.existsSync(png)) return png;
  if (!variantShots.has(png)) variantShots.set(png, drawPage(k.file, png).finally(() => variantShots.delete(png)));
  return variantShots.get(png);
}
async function serveVariant(req, res, id, n, as = null) {
  const asPng = as === 'png';
  const cp = checkpoints.get(id);
  let k = picks.keptFile(id, n);
  if (!k && cp && cp.kind === 'pick' && Array.isArray(cp.variants) && cp.variants[n]) {
    await picks.keep(cp, { projectId: cp.pane ? projectOfPane(cp.pane) : null, machine: cp.machine || null, read: pickReader(cp, cp.daemon) }).catch(() => null);
    k = picks.keptFile(id, n);
  }
  if (!k) {
    const r = picks.record(id);
    const v = (r && r.variants && r.variants[n]) || null;
    return sendJson(res, v ? 502 : 404, { error: v ? `That picture could not be kept: ${v.error || 'unknown'}.` : 'No such pick, or no such variant.' });
  }
  if (asPng && k.type === 'html') {
    let png;
    try { png = await variantPng(k); } catch (e) { return sendJson(res, 501, { error: `That page could not be drawn as a picture: ${e.message}` }); }
    const d = fs.readFileSync(png);
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': d.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" });
    return res.end(d);
  }
  if (asPng && k.type === 'video') return sendJson(res, 415, { error: 'That variant is a video: play it (?as=video).' });
  if (as === 'video' && !k.video) return sendJson(res, 404, { error: 'That variant plays no video.' });
  const file = as === 'video' ? k.video : k.file;
  const ext = as === 'video' ? k.videoExt : k.ext;
  const type = picks.TYPES[ext];
  const sandboxed = as !== 'video' && (k.type === 'html' || ext === 'svg');
  const head = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': sandboxed ? 'sandbox' : "default-src 'none'" };
  if (picks.VIDEO.has(ext)) {
    const size = fs.statSync(file).size;
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim());
    head['Accept-Ranges'] = 'bytes';
    if (m && (m[1] || m[2])) {
      let from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      let to = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
      if (!(from <= to) || from >= size) { res.writeHead(416, { ...head, 'Content-Range': `bytes */${size}` }); return res.end(); }
      from = Math.max(0, from); to = Math.max(from, to);
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${from}-${to}/${size}`, 'Content-Length': to - from + 1 });
      return fs.createReadStream(file, { start: from, end: to }).pipe(res);
    }
    res.writeHead(200, { ...head, 'Content-Length': size });
    return fs.createReadStream(file).pipe(res);
  }
  const data = fs.readFileSync(file);
  res.writeHead(200, { ...head, 'Content-Length': data.length });
  res.end(data);
}

// The ledger's writes (server/decisions.mjs). /record is open: an agent
// records the person's words with `ravenry decide`, marked with the pane
// its process runs in (judged by ravenryd peer, never taken from the body)
// and that pane's assistant session; the person is told at once, with
// Undo for a minute. add, edit, undo and remove are person rows.
async function decisionsWrite(req, res, p) {
  let body;
  try { body = await jsonBody(req, 1e5); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const b = body && typeof body === 'object' ? body : {};
  const projectOf = (v) => (v == null || v === '' ? { id: null } : { id: projectIdOf(v), bad: !projectIdOf(v) });
  const done = (r, extra = {}) => sendJson(res, r.ok ? 200 : r.status, r.ok ? { ok: true, ...extra } : { error: r.error });
  const fields = { '/api/decisions/record': ['quote', 'project', 'replaces', 'scope'], '/api/decisions/add': ['quote', 'project', 'replaces', 'overrides', 'scope'], '/api/decisions/edit': ['id', 'quote', 'project', 'scope'], '/api/decisions/undo': ['id', 'ids'], '/api/decisions/remove': ['id'] }[p];
  // A field the ledger does not know is refused, not dropped: who
  // recorded an entry is never taken from the body.
  const unknown = fields ? Object.keys(b).filter((k) => !fields.includes(k)) : [];
  if (unknown.length) return sendJson(res, 400, { error: `The ledger does not take ${unknown.join(', ')}.` });
  if (p === '/api/decisions/record' || p === '/api/decisions/add') {
    if (b.replaces != null && b.overrides != null) return sendJson(res, 400, { error: 'Give replaces or overrides, not both.' });
    const pr = projectOf(b.project);
    if (pr.bad) return sendJson(res, 404, { error: 'No such project.' });
    const replaces = b.replaces != null ? [b.replaces] : b.overrides;
    if (p === '/api/decisions/add') {
      const r = decisions.add({ quote: b.quote, projectId: pr.id, scope: b.scope, overrides: replaces, by: 'person' });
      if (r.ok) broadcast('decision', { type: 'saved', decision: decisions.view(r.entry) });
      return done(r, r.ok ? { decision: decisions.view(r.entry) } : {});
    }
    const { pane } = await person.callerPane(req, term.ravenryBin());
    // The lead in Talk never records into the person's ledger (docs/TALK.md): the person saves a Decided item.
    if (pane && pane.startsWith('talk-')) return sendJson(res, 403, { error: 'The lead in Talk marks what was decided with ravenry talk note decided; the person saves it as a decision.' });
    let recordedBy = null;
    if (pane) {
      const ag = pane !== '?' ? await term.ravenryPaneAgent(pane).catch(() => null) : null;
      recordedBy = { pane, ...(ag && ag.session ? { session: ag.session } : {}), ...(ag && ag.assistant ? { assistant: ag.assistant } : {}) };
    }
    // An agent that names no project records for its own session's.
    const projectId = pr.id || (pane && pane !== '?' ? projectOfPane(pane) : null);
    const r = decisions.add({ quote: b.quote, projectId, scope: b.scope, overrides: replaces, by: pane ? 'agent' : 'client', recordedBy });
    if (!r.ok) return done(r);
    const v = decisions.view(r.entry);
    console.log(`decisions: ${r.entry.id} recorded by ${pane ? `pane ${pane}` : 'a program outside every pane'} for ${projectId || 'every project'}`);
    // Saved close together, one notice (decisions.groupDecision): the
    // board's toast says the group and undoes it whole. Never a push to a
    // phone (2026-11-26: "No push, keep it in the apps"): its only use was
    // Undo for a minute; the apps' board shows the toast while open.
    const group = decisions.groupDecision(r.entry);
    broadcast('decision', { type: 'saved', decision: v, undo_until: group.undo_until, group });
    return done(r, { decision: v });
  }
  // Undo of one notice: every decision it covers (`ids`), within the minute after the latest.
  if (p === '/api/decisions/undo' && b.ids !== undefined) {
    const r = decisions.undoMany(b.ids);
    if (r.ok) {
      for (const d of r.removed) broadcast('decision', { type: 'removed', id: d.id });
      decisions.forgetDecisions(r.removed.map((d) => d.id));
    }
    return done(r, r.ok ? { removed: r.removed } : {});
  }
  const id = String(b.id || '');
  if (p === '/api/decisions/undo' || p === '/api/decisions/remove') {
    const r = p === '/api/decisions/undo' ? decisions.undo(id) : decisions.remove(id);
    if (r.ok) { broadcast('decision', { type: 'removed', id }); decisions.forgetDecisions(id); }
    return done(r, r.ok ? { removed: r.removed } : {});
  }
  if (p === '/api/decisions/edit') {
    const patch = {};
    if (b.quote !== undefined) patch.quote = b.quote;
    if (b.scope !== undefined) patch.scope = b.scope;
    if (b.project !== undefined) {
      const pr = projectOf(b.project);
      if (pr.bad) return sendJson(res, 404, { error: 'No such project.' });
      patch.projectId = pr.id;
    }
    if (!Object.keys(patch).length) return sendJson(res, 400, { error: 'Give the quote, the project or the scope to change.' });
    const r = decisions.edit(id, patch);
    if (r.ok) broadcast('decision', { type: 'edited', decision: decisions.view(r.entry) });
    return done(r, r.ok ? { decision: decisions.view(r.entry) } : {});
  }
  return sendJson(res, 404, { error: 'unknown' });
}

// The review pane's writes on a worktree session (server/worktrees.mjs):
// a comment typed to its agent, the merge (a fast-forward or a merge
// commit, never a squash: the agent's commits stay in the history), or
// throwing it away. Person rows.
async function worktreeWrite(req, res, surfaceId, act) {
  let body;
  try { body = await jsonBody(req, 1e5); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const w = worktrees.bySurface(surfaceId);
  if (!w) return sendJson(res, 404, { error: 'That session has no worktree.' });
  if (act === 'comment') {
    const b = body || {};
    if (typeof b.file !== 'string' || !b.file.trim() || b.file.length > 1000) return sendJson(res, 400, { error: 'file is the path the comment is on.' });
    if (b.line != null && !(Number.isInteger(b.line) && b.line >= 1)) return sendJson(res, 400, { error: 'line is a line number, from 1.' });
    if (b.side != null && b.side !== 'old' && b.side !== 'new') return sendJson(res, 400, { error: 'side is old or new.' });
    if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > 4000) return sendJson(res, 400, { error: 'Type the comment (at most 4000 characters).' });
    if (w.state !== 'open') return sendJson(res, 409, { error: `This session's work was ${w.state} already.` });
    const text = worktrees.commentText({ file: b.file.trim(), line: b.line || null, text: b.text, side: b.side || null });
    // The person's comment, through the composer's send path, tagged as a
    // review comment in the pane's input log.
    const r = await sendMessage({ projectId: w.projectId, surfaceId, text, by: 'review' });
    // Kept with the session's review, as sent (server/reviews.mjs).
    if (r.ok) { try { reviews.add(surfaceId, { file: b.file, line: b.line || null, side: b.side || null, text: b.text, state: 'sent' }); broadcast('review', { surfaceId }); } catch (e) { console.error('reviews:', e.message); } }
    return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? { ok: true, sent: text, delivered: r.delivered } : { error: r.error });
  }
  if (act === 'merge') {
    const mode = (body && body.mode) || 'ff';
    const msg = body && typeof body.message === 'string' ? body.message : null;
    const r = await worktrees.merge(w, { mode, message: msg });
    if (r.ok) { console.log(`worktrees: ${w.branch} merged into ${w.baseBranch} (${mode}, ${r.commit.slice(0, 12)})`); wantTick = true; setTimeout(tick, 30); }
    const { status: _s, ...out } = r;
    return sendJson(res, r.ok ? 200 : r.status, r.ok ? r : { ...out, error: r.error });
  }
  if (act === 'unmerge' || act === 'delete-branch') {
    const r = act === 'unmerge' ? await worktrees.unmerge(w) : await worktrees.deleteBranch(w);
    if (r.ok) { console.log(`worktrees: ${w.branch} ${act === 'unmerge' ? 'unmerged' : 'deleted'}`); wantTick = true; setTimeout(tick, 30); }
    const { status: _s, ...out } = r;
    return sendJson(res, r.ok ? 200 : r.status, r.ok ? r : { ...out, error: r.error });
  }
  const r = await worktrees.discard(w);
  if (r.ok) console.log(`worktrees: ${w.branch} discarded`);
  return sendJson(res, r.ok ? 200 : r.status, r.ok ? r : { error: r.error });
}

// The person's review comments on a worktree session's work, kept by the
// hub (server/reviews.mjs): added pending, taken back, then sent, each
// typed into the session with its id through the composer's send path.
// Person rows.
async function reviewWrite(req, res, surfaceId, act) {
  let body;
  try { body = await jsonBody(req, 1e5); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const b = body || {};
  const w = worktrees.bySurface(surfaceId);
  if (!w) return sendJson(res, 404, { error: 'That session has no worktree.' });
  if (act === 'comment') {
    const bad = reviews.problem(b);
    if (bad) return sendJson(res, 400, { error: bad });
    if (w.state !== 'open') return sendJson(res, 409, { error: `This session's work was ${w.state} already.` });
    const r = reviews.add(surfaceId, { file: b.file, line: b.line, side: b.side || null, text: b.text });
    if (r.ok) broadcast('review', { surfaceId });
    return sendJson(res, r.ok ? 200 : r.status, r.ok ? r : { error: r.error });
  }
  if (act === 'remove') {
    if (typeof b.id !== 'string' || !reviews.COMMENT_ID.test(b.id)) return sendJson(res, 400, { error: 'id is the comment\'s id.' });
    const r = reviews.remove(surfaceId, b.id);
    if (r.ok) broadcast('review', { surfaceId });
    return sendJson(res, r.ok ? 200 : r.status, r.ok ? r : { error: r.error });
  }
  // send: the pending ones named (all without ids), in order.
  if (b.ids != null && !(Array.isArray(b.ids) && b.ids.every((x) => typeof x === 'string' && reviews.COMMENT_ID.test(x)))) return sendJson(res, 400, { error: 'ids is a list of comment ids.' });
  if (w.state !== 'open') return sendJson(res, 409, { error: `This session's work was ${w.state} already.` });
  const todo = reviews.pending(surfaceId, b.ids || null);
  if (!todo.length) return sendJson(res, 409, { error: 'There is no comment waiting to be sent.' });
  const sent = [];
  for (const c of todo) {
    const r = await sendMessage({ projectId: w.projectId, surfaceId, text: reviews.sendText(c), by: 'review' });
    if (!r.ok) {
      if (sent.length) broadcast('review', { surfaceId });
      return sendJson(res, r.status || 500, { error: r.error, sent });
    }
    reviews.markSent(surfaceId, c.id);
    sent.push(c.id);
  }
  broadcast('review', { surfaceId });
  return sendJson(res, 200, { ok: true, sent });
}

// An agent answers a review comment (`ravenry review reply <id> "..."`):
// the reply joins the comment's thread. Open to programs, but only from the
// pane of the session the comment is on: the person reads the reply, and
// nothing runs.
async function reviewReply(req, res) {
  let body;
  try { body = await jsonBody(req, 1e5); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const b = body || {};
  if (typeof b.id !== 'string' || !reviews.COMMENT_ID.test(b.id)) return sendJson(res, 400, { error: 'id is the review comment\'s id (rc and 7 letters).' });
  if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > reviews.MAX_TEXT) return sendJson(res, 400, { error: `Type the reply (at most ${reviews.MAX_TEXT} characters).` });
  const at = reviews.find(b.id);
  if (!at) return sendJson(res, 404, { error: 'No such review comment.' });
  const w = worktrees.bySurface(at.surfaceId);
  const pane = term.kindOf(at.surfaceId) === 'ravenry' ? at.surfaceId.slice('ravenry:'.length) : (w && w.pane) || null;
  const caller = (await person.callerPane(req, term.ravenryBin())).pane;
  if (!caller || caller !== pane) return sendJson(res, 403, { error: 'Only the session the comment is on can reply to it, from its own pane.' });
  const r = reviews.reply(b.id, b.text, caller);
  if (r.ok) broadcast('review', { surfaceId: at.surfaceId });
  return sendJson(res, r.ok ? 200 : r.status, r.ok ? { ok: true, reply: r.reply } : { error: r.error });
}

// A pane's last seconds, sent to a session (the filmstrip's Send to
// <agent>): the daemon draws them as an animated GIF, which goes into the
// session's project inbox, and the session is told where it is through
// the composer's send path. A person row: it types into the session.
async function sendFilmstrip(req, res, surfaceId) {
  let body;
  try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const b = body || {};
  if (typeof b.pane !== 'string' || !/^p[a-z2-7]{7}$/.test(b.pane)) return sendJson(res, 400, { error: 'pane is the pane whose last seconds to send.' });
  if (b.last_ms != null && !(Number.isInteger(b.last_ms) && b.last_ms >= 1000 && b.last_ms <= 60000)) return sendJson(res, 400, { error: 'last_ms is 1000 to 60000.' });
  const sp = (snapshot.projects || []).find((x) => x.sessions.some((y) => y.surfaceId === surfaceId));
  const wt = worktrees.bySurface(surfaceId);
  const project = findProject(sp ? sp.id : wt && wt.projectId);
  if (!project) return sendJson(res, 404, { error: 'No such session.' });
  const last = b.last_ms || 20000;
  const fr = await paneRequest(b.pane, 'pane.frames', { last_ms: last, format: 'gif', max_frames: 120 }, 30000);
  if (!fr.ok) return sendJson(res, 502, { error: fr.err });
  if (!fr.result || !fr.result.data) return sendJson(res, 409, { error: 'The pane drew nothing in that time.' });
  const name = (await paneName(b.pane)) || b.pane;
  const d = new Date();
  const hms = [d.getHours(), d.getMinutes(), d.getSeconds()].map((x) => String(x).padStart(2, '0')).join('');
  let file;
  try { file = saveToInbox(project, `${name}-filmstrip-${hms}.gif`, Buffer.from(fr.result.data, 'base64')); } catch (e) { return sendJson(res, 409, { error: e.message }); }
  const secs = fr.result.from && fr.result.to ? Math.max(1, Math.round((Date.parse(fr.result.to) - Date.parse(fr.result.from)) / 1000)) : Math.round(last / 1000);
  const text = `The ${name} pane's last ${secs} seconds, as an animation: ${escapePath(file)}`;
  const r = await sendMessage({ projectId: project.id, surfaceId, text, by: 'filmstrip' });
  return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? { ok: true, path: file, sent: text } : { error: r.error, path: file });
}

// Where a pick's variants are read from: the daemon that raised it, or for a worker's own question with previews
// (held by the hub, server/workers.mjs previewVariants) this Mac's files.
function pickReader(cp, daemon) {
  if (cp && cp.daemon === checkpoints.HUB_HELD) {
    return async (f) => { try { const st = fs.statSync(f); if (!st.isFile() || st.size > picks.MAX_FILE) return { ok: false, error: 'too large or not a file' }; return { ok: true, data: fs.readFileSync(f) }; } catch (e) { return { ok: false, error: e.code || e.message }; } };
  }
  return (f) => term.ravenryReadFile(daemon, f, { max: picks.MAX_FILE });
}

function keepPick(cp, where) {
  const kept = picks.record(cp.id);
  const finalState = ['answered', 'declined', 'cancelled', 'expired'].includes(cp.state);
  const go = kept && kept.variants.every((v) => v.file) ? Promise.resolve(kept)
    : picks.keep(cp, { projectId: cp.pane ? projectOfPane(cp.pane) : null, machine: where.machine || null, read: pickReader(cp, where.daemon) });
  // Kept now: the board learns which variants play a video (a page's video is found once it is kept).
  go.then((r) => { if (finalState) picks.closed(cp); if (r && r !== kept && !finalState) { wantTick = true; setTimeout(tick, 30); } }).catch((e) => console.error('picks:', e.message));
}

// The project whose session runs in a pane of this hub's daemons.
function projectOfPane(pane) {
  const tab = term.tabIdFor('ravenry', pane);
  const wt = tab ? worktrees.bySurface(tab) : null;
  if (wt && wt.projectId) return wt.projectId;
  const p = tab && snapshot && snapshot.projects ? snapshot.projects.find((x) => x.sessions.some((y) => y.surfaceId === tab)) : null;
  return p ? p.id : null;
}

function findProject(id) {
  return (reg && reg.projects.find((p) => p.id === id && !p.hidden)) || loose.find((p) => p.id === id) || unowned.find((p) => p.id === id) || null;
}

function escapePath(p) {
  return /[\s'"\\()&;|<>$`]/.test(p) ? p.replace(/([\s'"\\()&;|<>$`])/g, '\\$1') : p;
}

// The words Send types: the text, then each attached file's path, escaped.
// The New session switch gives a new session the same words.
function withPaths(text, paths) {
  let msg = String(text || '').trim();
  const ps = (Array.isArray(paths) ? paths : []).map(String).filter(Boolean);
  if (ps.length) msg = (msg ? msg + ' ' : '') + ps.map(escapePath).join(' ');
  return msg;
}

// The files a reply carries (POST /api/desk/reply `paths`): each one a file
// the inbox route saved in the project's own .inbox, at most 10, else the
// reason. { ok, paths } with each path whole and real.
const INBOX_MAX = 10;
function inboxPaths(projectId, list) {
  if (list == null) return { ok: true, paths: [] };
  if (!Array.isArray(list) || list.length > INBOX_MAX) return { ok: false, error: `Send at most ${INBOX_MAX} files at once.` };
  const project = findProject(projectId);
  // On another machine: a file the hub sent to its folder's .inbox there (its copy is kept here).
  if (project && project.machine) {
    const dirThere = path.posix.join(project.folder || '', '.inbox');
    const out = [];
    for (const x of list) {
      const f = path.posix.normalize(String(x || ''));
      const kept = places.localPath(project.machine, f);
      if (path.posix.dirname(f) !== dirThere || !kept || !fs.existsSync(kept)) return { ok: false, error: 'A file is not one this chat saved. Add it again.' };
      out.push(f);
    }
    return { ok: true, paths: [...new Set(out)] };
  }
  let dir = null;
  try { dir = fs.realpathSync(path.join(project.folder, '.inbox')); } catch { /* none yet */ }
  const out = [];
  for (const x of list) {
    let f = null;
    try { f = fs.realpathSync(String(x || '')); } catch { /* gone */ }
    if (!dir || !f || path.dirname(f) !== dir || !fs.statSync(f).isFile()) return { ok: false, error: 'A file is not one this chat saved. Add it again.' };
    out.push(f);
  }
  return { ok: true, paths: [...new Set(out)] };
}

// Every write into a terminal goes through here.
// The assistant of the session the board shows in that tab, else the one
// its screen shows (Claude Code when neither says).
function assistantOf(projectId, surfaceId, raw) {
  const snap = snapshot.projects.find((x) => x.id === projectId);
  const s = snap && snap.sessions.find((x) => x.surfaceId === surfaceId);
  if (s && s.assistant) return asst.kindOf(s.assistant);
  return asst.parseAny(raw).kind;
}

// `prefill`: types the text into the prompt and leaves it there for the
// person to send (a page's ask button), never pressing Enter.
// `by` says who typed it, for the pane's input log (server/ravenryd.mjs):
// the composer, the phone, a page's button, a plan's answer, a review
// comment. Every caller relays a person's own words or answer.
// Who types the person's own words into a session (sendMessage's `by`).
const PERSON_WORDS = new Set(['composer', 'phone', 'desk']);
// `kind`: the line's kind for deliver() (server/workers.mjs KINDS), when `by` does not say it.
async function sendMessage({ projectId, surfaceId, text, paths, choice, prefill = false, by = null, kind = null, said = null }) {
  const worker = workers.byPane(surfaceId);
  // Words the hub sends for the person, not typed by them: written down, so the chat shows what they did and folds
  // the whole text (server/sentby.mjs). A card's answer stays a card (server/nowline.mjs isHubLine).
  if (by && !PERSON_WORDS.has(by) && by !== 'card' && choice == null && !prefill && text && !isHubLine(text)) sentby.record(text, { said, what: kind || by });
  // A menu pick or a prefill is never a line: a worker on cards has no menu in its pane.
  if (choice != null || prefill) {
    if (worker) { const st = workers.statusOf(worker); if (st && st.drive === 'cards') return { ok: false, status: 409, error: 'It runs on cards: there is no menu in its pane to pick from. Write to it instead.' }; }
    return typeInto({ projectId, surfaceId, text, paths, choice, prefill, by });
  }
  // Every line goes through deliver() (server/workers.mjs): a worker on cards gets it through its stream, never
  // typed into its pane; any other session has it typed as today (typeInto, unchanged).
  const msg = worker ? withPaths(text, paths) : null;
  if (worker && !msg) return { ok: false, status: 400, error: 'Type something or add a file first.' };
  const r = await workers.deliver(surfaceId, worker ? msg : text, { by, kind, type: () => typeInto({ projectId, surfaceId, text, paths, choice, prefill, by }) });
  if (r && r.ok && r.via === 'stream') {
    if (PERSON_WORDS.has(by) && !isHubLine(msg) && sessionnext.drop(surfaceId)) console.log(`desk: ${surfaceId}'s next step done with, the person wrote to it`);
    wantTick = true;
  }
  return r;
}

// The typed path: a line typed into a session's terminal, after the checks of its screen.
// One at a time into a tab: a second line waits until the first was taken
// (or not), so it is never pasted into a prompt that still holds the first.
const typingIn = new Map();
async function typeInto(o) {
  const key = String(o.surfaceId || '');
  const before = typingIn.get(key) || Promise.resolve();
  let free;
  const chain = before.then(() => new Promise((r) => { free = r; }));
  typingIn.set(key, chain);
  try {
    await before;
    return await typeIntoNow(o);
  } finally {
    // `free` is set once `before` settled, which the await above waited for.
    if (free) free();
    if (typingIn.get(key) === chain) typingIn.delete(key);
  }
}

// The assistants whose prompt the board reads well enough to see a line it
// typed still sitting there (server/sendconfirm.mjs).
const CONFIRMS_SEND = new Set(['claude', 'codex']);

// Ravenry's own earlier line still in a prompt (one it typed that was not
// taken, server/sendconfirm.mjs): from this run's record, else from a
// Ravenry pane's input log. { by } or null; the person's own typing is never one.
async function ownLeftover(tab, draft) {
  if (sendconfirm.leftIn(tab.surfaceId, draft)) return { by: 'this run' };
  const inputs = await term.recentInputs(tab, 8).catch(() => null);
  return inputs && sendconfirm.leftInLog(inputs, draft, term.HUB_CLIENT) ? { by: 'its input log' } : null;
}

// Backspace over what a prompt holds (the cursor sits at its end), read
// again, twice at most. { ok } or { ok: false, error }.
async function clearPrompt(tab, kind, draft) {
  let left = draft;
  for (let round = 0; round < 2 && left; round++) {
    // A paste Claude Code shows as "[Pasted text #1 +7 lines]" goes with one Backspace; the count is what shows.
    for (let i = 0; i < Math.min(left.length, 4000); i++) {
      const k = await term.pressKey(tab, 'backspace');
      if (!k.ok) return { ok: false, error: `it refused Backspace: ${k.err || 'no answer'}` };
    }
    await new Promise((r) => setTimeout(r, 150));
    left = asst.parseScreen(await term.readScreen(tab, 40), kind).draft;
  }
  return left ? { ok: false, error: `"${String(left).replace(/\s+/g, ' ').slice(0, 60)}" is still there` } : { ok: true };
}

async function typeIntoNow({ projectId, surfaceId, text, paths, choice, prefill = false, by = null }) {
  const at = await sessionTab(projectId, surfaceId, by);
  if (!at.ok) return at;
  const { project, tab, where } = at;
  // Fresh look at the screen, never the cached one, read as its session's
  // assistant (else as the screen shows).
  const raw = await term.readScreen(tab, 40);
  const kind = assistantOf(projectId, surfaceId, raw);
  let screen = asst.parseScreen(raw, kind);
  const anySurface = project.sendToAnySurface === true; // test registry only
  if (!screen.claudeLive && !anySurface) return { ok: false, status: 409, gone: true, error: `No ${asst.of(kind).SHORT} session is running in that tab, so nothing was typed.` };
  // Ravenry's own earlier line left in the prompt (typed, never taken) is
  // not the person's half-typed reply: it is taken out, then this one typed.
  // The person was told that one was not sent, and has its words.
  if (screen.draft && !anySurface && !screen.dialog && choice == null && !prefill) {
    const own = await ownLeftover(tab, screen.draft);
    if (own) {
      const c = await clearPrompt(tab, kind, screen.draft);
      console.log(`send: Ravenry's own earlier line was still in the prompt in ${project.id} (${own.by}): ${c.ok ? 'taken out before typing' : `not taken out (${c.error})`}`);
      if (!c.ok) return { ok: false, status: 409, notSent: true, error: `A message Ravenry typed earlier is still in its prompt and could not be taken out (${c.error}). Clear it in ${where}.` };
      sendconfirm.forget(tab.surfaceId);
      screen = asst.parseScreen(await term.readScreen(tab, 40), kind);
    }
  }
  // Text in the prompt: a half-typed reply is never mixed in; what else it
  // can be is the assistant's to say (Claude Code's suggested reply,
  // server/suggestion.mjs).
  let bashOn = false;
  if (screen.draft && !anySurface) {
    const v = await asst.checkPrompt(kind, tab, screen, { text, choice, where, project: project.id });
    // The person's own half-typed words: the chat offers to clear them (POST /api/desk/draft) and send. The
    // refusal says when they came and their first words, from the pane's input log, so he knows what they are
    // (2026-12-04: a paste of his meant for Talk had gone to that session's terminal, shown only as
    // "[Pasted text #1 +25 lines]", and he was told he had typed it there).
    if (!v.ok && v.half) {
      const o = sendconfirm.typedOrigin(await term.recentInputs(tab, 8).catch(() => null), term.HUB_CLIENT);
      const at = o && o.at ? new Date(o.at) : null;
      const when = at && !Number.isNaN(at.getTime()) ? ` at ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` : '';
      const error = o ? v.error.replace('typed in its terminal.', `typed in its terminal${when} ("${o.words}").`) : v.error;
      if (o) console.log(`send: ${project.id}'s prompt held text from ${o.client || 'its terminal'}${when}: ${o.words}`);
      return { ...v, error, draft: screen.draft };
    }
    if (!v.ok) return v;
    bashOn = !!v.bashOn;
  }
  if (screen.dialog && !anySurface) {
    if (prefill) return { ok: false, status: 409, error: `A choice is open on screen in ${where}, so nothing was typed. Answer it, then press the button again.` };
    if (choice == null) return { ok: false, status: 409, error: `A choice is open on screen. Pick one of its options, or answer in ${where}.` };
    // Arrow keys to the option, then Enter, each step read back from the
    // screen (server/choose.mjs): some menus ignore the option's digit.
    const snapS = (snapshot.projects.find((x) => x.id === projectId) || { sessions: [] }).sessions.find((x) => x.surfaceId === surfaceId);
    const r = await asst.chooseOption(kind, {
      read: () => term.readScreen(tab, 40),
      key: (k) => term.pressKey(tab, k),
      want: choice,
      where,
      sessionId: snapS ? snapS.sessionId || null : null,
    });
    wantTick = true;
    if (!r.ok) {
      console.log(`choose: option ${choice} in ${project.id} not taken (${r.keys.join(' ') || 'no keys'}): ${r.error}`);
      return { ok: false, status: r.status, error: r.error };
    }
    console.log(`choose: "${r.sent}" taken in ${project.id} (${r.keys.join(' ')}; menu ${r.after})`);
    if (PERSON_WORDS.has(by)) sessionnext.drop(surfaceId);
    return { ok: true, delivered: 'now', sent: r.sent, after: r.after };
  }
  const msg = withPaths(text, paths);
  if (!msg) return { ok: false, status: 400, error: 'Type something or add a file first.' };
  if (prefill) {
    const a = await term.pasteText(tab, msg.replace(/[\r\n]+/g, ' '));
    if (!a.ok) return { ok: false, status: 502, error: `Could not type it into ${where}: ${a.err || 'no answer'}` };
    wantTick = true;
    return { ok: true, delivered: 'typed', sent: msg };
  }
  const asked = msg;
  const typed = await asst.typeMessage(kind, tab, msg, { bashOn, where });
  if (!typed.ok) return typed;
  // Sent only once its prompt let it go: taken now, or queued while it works
  // (server/sendconfirm.mjs). Still there: Enter again; still there after
  // that, it was not sent: its words are taken back out and the person told.
  if (!anySurface && CONFIRMS_SEND.has(kind)) {
    const c = await sendconfirm.confirmTaken({
      read: async () => asst.parseScreen(await term.readScreen(tab, 40), kind),
      enter: () => term.pressKey(tab, 'enter'),
      msg: asked,
    });
    if (c.enters) console.log(`send: the prompt in ${project.id} still held the line after Enter, Enter pressed again (${c.enters}): ${c.taken ? 'taken' : 'still there'}`);
    if (!c.taken) {
      sendconfirm.remember(tab.surfaceId, asked);
      const cl = await clearPrompt(tab, kind, c.draft);
      if (cl.ok) sendconfirm.forget(tab.surfaceId);
      console.log(`send: ${project.id} did not take the line, its prompt kept it: ${cl.ok ? 'taken back out' : `left there (${cl.error}), the next send takes it out`}`);
      return { ok: false, status: 409, notSent: true, error: `${asst.of(kind).SHORT} did not take it: it stayed in its prompt${cl.ok ? ', so Ravenry took it back out' : ''}. Try again.` };
    }
  }
  // The person wrote to it: what it said they do next is done with
  // (server/sessionnext.mjs). Not for a line Ravenry types for them.
  if (PERSON_WORDS.has(by) && !isHubLine(msg) && sessionnext.drop(surfaceId)) console.log(`desk: ${surfaceId}'s next step done with, the person wrote to it`);
  wantTick = true;
  return { ok: true, delivered: screen.working ? 'after its current step' : 'now', sent: asked };
}

// The tab a session of a project runs in, checked as every write into a
// session checks it (sendMessage, the Desk's draft): its project's, listed
// by its terminal now. { ok, project, tab, where } or the refusal. `by`
// says who types (the pane's input log, server/ravenryd.mjs).
async function sessionTab(projectId, surfaceId, by = null) {
  const project = findProject(projectId);
  if (!project) return { ok: false, status: 404, error: 'No such project.' };
  let tab;
  if (String(surfaceId || '').startsWith('ev:')) return { ok: false, status: 409, error: 'That session has no tab Ravenry can type into.' };
  if (term.kindOf(surfaceId) === 'cmux' && term.CMUX_OUTSIDE) return { ok: false, status: 409, error: term.cannotType('cmux') };
  if (term.kindOf(surfaceId) === 'cmux') {
    const workspaces = await term.cmux.listWorkspaces();
    const ws = workspaces.find((w) => (project.workspaces || []).includes(w.id) && w.surfaces.some((s) => s.id === surfaceId));
    if (!ws) return { ok: false, status: 400, error: "That session is not in this project's workspaces." };
    tab = { kind: 'cmux', workspaceId: ws.id, surfaceId };
  } else {
    // Another terminal's tab (iTerm2, Rex): the board must show it in this
    // project, and the terminal must list it now.
    const snap = snapshot.projects.find((x) => x.id === projectId);
    // A session the hub started in a worktree of this project is the
    // project's whether or not its hooks reported yet (server/worktrees.mjs).
    const wt = worktrees.bySurface(surfaceId);
    const ours = wt && wt.projectId === projectId && wt.state === 'open';
    if (!ours && (!snap || !snap.sessions.some((x) => x.surfaceId === surfaceId && x.terminal))) return { ok: false, status: 400, gone: true, error: 'That session is not in this project.' };
    let t = null;
    try { t = await freshTab(surfaceId); } catch (e) { return { ok: false, status: 502, error: String(e.message || e) }; }
    if (!t) return { ok: false, status: 409, gone: true, error: `That ${term.nameOf(term.kindOf(surfaceId))} tab is closed, so nothing was typed.` };
    tab = t;
  }
  if (by) tab = { ...tab, by: String(by).slice(0, 64) };
  return { ok: true, project, tab, where: term.nameOf(tab.kind) };
}

// POST /api/program/reply and /seen: the program session on the board
// (by its project and tab), checked against this tick's own records.
async function programWrite(what, body, by) {
  const proj = snapshot.projects.find((x) => x.id === body.projectId);
  const s = proj && proj.sessions.find((x) => x.surfaceId === body.surfaceId);
  if (!s) return { ok: false, status: 404, error: 'That program is not on the board.' };
  const rec = progRecs.find((r) => r.surfaceId === s.surfaceId);
  if (!s.program || !rec) return { ok: false, status: 409, error: 'That row is not a program in a Ravenry pane.' };
  if (what === 'seen') {
    const was = programs.markSeen(rec);
    if (was) { wantTick = true; setTimeout(tick, 20); }
    return { ok: true, held: was };
  }
  const text = String(body.text == null ? '' : body.text).replace(/[\r\n]+/g, ' ').trim();
  if (!text) return { ok: false, status: 400, error: 'Type something first.' };
  if (text.length > 1000) return { ok: false, status: 400, error: 'At most 1000 characters.' };
  // Through deliver() as every line is (server/workers.mjs): a program's pane is never a worker on cards, so typed.
  const r = await workers.deliver(s.surfaceId, text, { kind: 'program', type: () => typeLine(s.surfaceId.slice('ravenry:'.length), text, by) });
  if (!r.ok) return { ok: false, status: 502, error: `It did not reach the pane: ${r.err || 'no answer'}` };
  console.log(`programs: typed a reply into ${s.surfaceId} (${programs.nameOf(rec)}), by ${by}`);
  wantTick = true; setTimeout(tick, 200);
  return { ok: true };
}

function safeName(name) {
  let n = path.basename(String(name || 'file')).replace(/[^\w.@+-]+/g, '-').replace(/^[-.]+/, '').slice(0, 120) || 'file';
  if (/^image\.(png|jpe?g|gif|webp)$/i.test(n)) {
    const d = new Date();
    const pad = (x) => String(x).padStart(2, '0');
    n = `screenshot-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${path.extname(n)}`;
  }
  return n;
}

// ------------------------------------------------------------ files the person adds
//
// POST /api/inbox/<project> (a picture or a file pasted, dropped or chosen in a chat's box, on the Mac and the phone; its
// name in X-Filename): taken as it comes and written to disk a piece at a time, never held whole, so a video of any size
// goes. It is written under a hidden name beside where it goes (.upload-<id>.part) and put at its own name only once
// whole, so an upload cut off never leaves part of a file under a name a session could open. On this Mac there is no cap
// but the disk: a file that would leave less than KEEP_FREE free is refused before a byte is written. A project on
// another machine gets it in its folder's .inbox there, passed on in parts as it comes (the daemon's file.part,
// docs/REMOTE.md), the hub keeping its copy; a daemon from before file.part takes one file.put of at most
// PUT_ONCE_MAX. Every refusal is an answer with words (refuseBody), never a connection cut: on 2026-12-03 a video
// pasted on the Mac said only "The network connection was lost" (the old route read 64 MB at most, then cut it).

/** What a file may leave free on the disk it is written to. */
const KEEP_FREE = 1e9;
/** A piece passed on to another machine (file.part): 4 MiB, 5.3 MiB in base64, under the daemon's 16 MiB a message. */
const PART = 4 << 20;
/** One file.put (a daemon from before file.part): its base64 and envelope under the daemon's 16 MiB a message. */
const PUT_ONCE_MAX = 11 * 1024 * 1024;

function sizeWords(n) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(/\.0$/, '')} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} KB`;
  return `${n} bytes`;
}

function freeBytes(dir) {
  try { const s = fs.statfsSync(dir); return s.bavail * s.bsize; } catch { return Infinity; }
}

// A machine whose daemon is from before file.part: what it takes, said.
const tooOld = (machine, base, n) => `${machine} runs an older Ravenry, which takes a file of at most ${sizeWords(PUT_ONCE_MAX)}${base && n ? ` (${base} is ${sizeWords(n)})` : ''}. Update it on the Machines page to send larger files there.`;

const uploadId = () => `u${Date.now().toString(36)}${crypto.randomBytes(5).toString('hex')}`;

// The project's .inbox on this Mac, made when missing and kept out of git; null when its folder is not here.
function inboxDir(project) {
  if (!project.folder || !fs.existsSync(project.folder)) return null;
  const dir = path.join(project.folder, '.inbox');
  fs.mkdirSync(dir, { recursive: true });
  const gi = path.join(dir, '.gitignore');
  if (!fs.existsSync(gi)) fs.writeFileSync(gi, '# Files dropped on Ravenry. Kept out of git.\n*\n');
  return dir;
}

// A whole file (`from`, a hidden name in `dir`) put at its name `base` there: linked, so a file at that name is never
// replaced (a name taken gets -2, -3), then the hidden name removed. Its path.
function placeAt(from, dir, base) {
  const ext = path.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  for (let k = 1; k <= 1000; k++) {
    const file = path.join(dir, k === 1 ? base : `${stem}-${k}${ext}`);
    try {
      fs.linkSync(from, file);
    } catch (e) {
      if (e.code === 'EEXIST') continue;
      // A disk without hard links: renamed, once nothing is at that name.
      if (fs.existsSync(file)) continue;
      fs.renameSync(from, file);
      return file;
    }
    fs.rmSync(from, { force: true });
    return file;
  }
  throw new Error('Too many files of that name there already.');
}

// Bytes the hub has whole (a filmstrip) into the project's .inbox, as an upload is put there.
function saveToInbox(project, name, buf) {
  const dir = inboxDir(project);
  if (!dir) throw new Error('The project folder does not exist.');
  const tmp = path.join(dir, `.upload-${uploadId()}.part`);
  fs.writeFileSync(tmp, buf, { flag: 'wx', mode: 0o644 });
  try { return placeAt(tmp, dir, safeName(name)); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

// A request's body taken as it comes into `tmp` (a new hidden file), a piece of `piece` bytes at a time, never held
// whole. `each(piece, last)`, when given, is awaited for each piece (another machine's file.part), the body paused
// meanwhile, so the upload goes at the pace it is passed on. More than `room` bytes, or the disk full, is refused at once
// in words (status `roomStatus`; refuseBody answers and reads the rest to drop it). Its result: { ok: true, size, last }
// (`last`: what `each` gave for the last piece), or { ok: false, status, error } with the hidden file removed, `answered`
// when the refusal was answered, `cut` when the sender went away mid-way (nobody to answer).
function receive(req, tmp, { each = null, piece = 1 << 20, room = Infinity, roomStatus = 507, roomWords = 'The disk is full.' } = {}) {
  return new Promise((resolve) => {
    let fd;
    try { fd = fs.openSync(tmp, 'wx', 0o644); } catch (e) { refuseBody(req, 500, `It could not be written: ${e.code || e.message}.`); resolve({ ok: false, answered: true }); return; }
    let size = 0;
    let held = [];
    let heldN = 0;
    let done = false;
    let chain = Promise.resolve();
    const finish = (r) => {
      if (done) return;
      done = true;
      req.removeListener('data', onData);
      try { fs.closeSync(fd); } catch { /* closed */ }
      if (!r.ok) fs.rmSync(tmp, { force: true });
      resolve(r);
    };
    const refuse = (status, error) => {
      if (done) return;
      refuseBody(req, status, error);
      finish({ ok: false, status, error, answered: true });
    };
    const take = () => { const b = held.length === 1 ? held[0] : Buffer.concat(held); held = []; heldN = 0; return b; };
    // A piece written here, then passed on (each); the body waits for it.
    const pass = (b, last) => {
      try {
        for (let at = 0; at < b.length;) at += fs.writeSync(fd, b, at, b.length - at);
      } catch (e) {
        return refuse(e.code === 'ENOSPC' ? 507 : 500, e.code === 'ENOSPC' ? roomWords : `It could not be written: ${e.code || e.message}.`);
      }
      if (!each) { if (last) finish({ ok: true, size }); return; }
      req.pause();
      chain = chain.then(() => (done ? null : each(b, last))).then((r) => {
        if (done) return;
        if (r && r.ok === false) return refuse(r.status || 502, r.error);
        if (last) return finish({ ok: true, size, last: r });
        req.resume();
      }, (e) => refuse(502, String((e && e.message) || e)));
    };
    const onData = (c) => {
      if (done) return;
      size += c.length;
      if (size > room) return refuse(roomStatus, roomWords);
      held.push(c);
      heldN += c.length;
      if (heldN >= piece) pass(take(), false);
    };
    req.on('data', onData);
    req.on('error', () => { /* cut off: said by 'close' */ });
    req.on('end', () => { if (!done) pass(take(), true); });
    req.on('close', () => { if (!req.complete) finish({ ok: false, cut: true, error: 'The upload was cut off.' }); });
  });
}

async function inboxUpload(req, res, p) {
  let name = String(req.headers['x-filename'] || 'file');
  try { name = decodeURIComponent(name); } catch { /* as sent */ }
  const len = String(req.headers['content-length'] ?? '');
  const declared = /^\d+$/.test(len) ? Number(len) : null;
  let id = p.slice('/api/inbox/'.length);
  try { id = decodeURIComponent(id); } catch { /* as sent */ }
  const project = findProject(id);
  if (!project) return refuseBody(req, 404, 'No such project.');
  const t0 = Date.now();
  if (project.machine) return inboxRemote(req, res, project, name, declared, t0);
  const dir = inboxDir(project);
  if (!dir) return refuseBody(req, 409, `${project.name}'s folder is not on this Mac.`);
  const free = freeBytes(dir);
  const room = Math.max(0, free - KEEP_FREE);
  const roomWords = `There is not room for ${safeName(name)} on this Mac's disk: ${declared ? `it is ${sizeWords(declared)}, and ` : ''}${sizeWords(Math.max(0, free))} is free (Ravenry leaves ${sizeWords(KEEP_FREE)}). Free some space, then add it again.`;
  if (declared != null && declared > room) return refuseBody(req, 507, roomWords);
  const tmp = path.join(dir, `.upload-${uploadId()}.part`);
  const got = await receive(req, tmp, { room, roomStatus: 507, roomWords });
  if (!got.ok) {
    if (got.cut) console.log(`inbox: an upload to ${project.id} was cut off`);
    return;
  }
  let file;
  try { file = placeAt(tmp, dir, safeName(name)); } catch (e) { fs.rmSync(tmp, { force: true }); return sendJson(res, 500, { error: e.message }); }
  console.log(`inbox: a file for ${project.id}, ${sizeWords(got.size)} in ${Date.now() - t0} ms`);
  return sendJson(res, 200, { ok: true, path: file, short: short(file), size: got.size });
}

// The route's part for a project on another machine (inboxUpload). Its machine away (docs/REMOTE.md, F4): held here
// (holdForInbox) and sent there with the words that wait for it.
async function inboxRemote(req, res, project, name, declared, t0) {
  const machine = project.machine;
  const no = (status, error) => refuseBody(req, status, error, { machine });
  if (!project.folder || !path.posix.isAbsolute(project.folder)) return no(409, `${project.name} has no folder on ${machine}.`);
  if (declared === 0) return no(400, 'The file is empty.');
  const base = safeName(name);
  const remote = path.posix.join(project.folder, '.inbox', base);
  const keptAt = places.localPath(machine, remote);
  if (!keptAt) return no(400, 'Not a folder Ravenry can send to.');
  const away = machineAway(machine);
  const parts = !away && machineHas(machine, 'file.part');
  if (!away && !parts && !machineHas(machine, 'file.put')) {
    return machines.connected().some((m) => m.name === machine)
      ? no(409, `${machine} runs an older Ravenry; update it on the Machines page to send files there.`)
      : no(503, `${machine} is not answering; add it again when it is back.`);
  }
  const keptDir = path.dirname(keptAt);
  fs.mkdirSync(keptDir, { recursive: true, mode: 0o700 });
  // A daemon from before file.part takes one file.put (PUT_ONCE_MAX); else no cap but this Mac's disk (its copy).
  const once = !away && !parts;
  const free = freeBytes(keptDir);
  const room = once ? Math.min(PUT_ONCE_MAX, Math.max(0, free - KEEP_FREE)) : Math.max(0, free - KEEP_FREE);
  const noRoom = `There is not room for ${base} on this Mac's disk, where Ravenry keeps a copy of what it sends to ${machine}: ${sizeWords(Math.max(0, free))} is free (Ravenry leaves ${sizeWords(KEEP_FREE)}). Free some space, then add it again.`;
  const roomStatus = once && free - KEEP_FREE > PUT_ONCE_MAX ? 413 : 507;
  const roomWords = roomStatus === 413 ? tooOld(machine, base, declared) : noRoom;
  if (declared != null && declared > room) return no(roomStatus, roomWords);
  let each = null;
  if (parts) {
    const upload = uploadId();
    let offset = 0;
    each = async (b, last) => {
      if (last && offset === 0 && !b.length) return { ok: false, status: 400, error: 'The file is empty.' };
      const r = await places.putPart(machine, remote, upload, offset, b, last);
      if (r.ok) offset += b.length;
      return r;
    };
  }
  const tmp = path.join(keptDir, `.upload-${uploadId()}.part`);
  const got = await receive(req, tmp, { each, piece: PART, room, roomStatus, roomWords });
  if (!got.ok) {
    if (got.cut) console.log(`inbox: an upload for ${machine} was cut off`);
    return;
  }
  let r;
  if (!got.size) { fs.rmSync(tmp, { force: true }); r = { ok: false, status: 400, error: 'The file is empty.' }; }
  else if (away) r = holdForInbox(project, base, tmp);
  else if (parts) {
    r = { ok: true, path: got.last.path };
    // Its copy here, at its path there (a name taken there got -2).
    const kept = places.localPath(machine, r.path) || keptAt;
    fs.mkdirSync(path.dirname(kept), { recursive: true, mode: 0o700 });
    fs.renameSync(tmp, kept);
    fs.chmodSync(kept, 0o600);
    console.log(`inbox: a file sent to ${machine}, ${sizeWords(got.size)} in ${Date.now() - t0} ms`);
  } else {
    r = await sendToInbox(project, base, fs.readFileSync(tmp));
    fs.rmSync(tmp, { force: true });
  }
  return r.ok ? sendJson(res, 200, { ok: true, path: r.path, short: homes.sayFolder(r.path, machine), machine, size: got.size, ...(r.held ? { held: true } : {}) }) : sendJson(res, r.status || 502, { error: r.error, machine });
}

// A file the person sends to a project on another machine, whole here (bytes): into its folder's .inbox there in one
// file.put (create only), a name taken there getting -2, -3; the hub keeps its copy (server/places.mjs). For a daemon
// from before file.part; a newer one gets parts (inboxRemote, sendFileToInbox).
async function sendToInbox(project, name, buf) {
  if (!project.folder || !path.posix.isAbsolute(project.folder)) return { ok: false, status: 409, error: `${project.name} has no folder on ${project.machine}.` };
  if (!buf.length) return { ok: false, status: 400, error: 'The file is empty.' };
  if (buf.length > PUT_ONCE_MAX) return { ok: false, status: 413, error: tooOld(project.machine) };
  const supports = machineHas(project.machine, 'file.put');
  if (!supports && !machines.connected().some((m) => m.name === project.machine)) return { ok: false, status: 503, error: `${project.machine} is not answering; add it again when it is back.` };
  const base = safeName(name);
  const ext = path.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  for (let k = 1; k <= 20; k++) {
    const r = await places.putInbox(project.machine, project.folder, k === 1 ? base : `${stem}-${k}${ext}`, buf, { supports });
    if (r.ok || !/is there already/.test(r.error || '')) return r;
  }
  return { ok: false, status: 409, error: 'Too many files of that name there already.' };
}

// A file kept here (`local`, held while its machine was away) sent into its folder's .inbox there: in parts
// (file.part), read a piece at a time, or in one file.put to an older daemon. { ok, path } (its path there) or
// { ok: false, status, error }.
async function sendFileToInbox(project, name, local) {
  const machine = project.machine;
  const size = fs.statSync(local).size;
  if (!machineHas(machine, 'file.part')) return size > PUT_ONCE_MAX ? { ok: false, status: 413, error: tooOld(machine) } : sendToInbox(project, name, fs.readFileSync(local));
  if (!project.folder || !path.posix.isAbsolute(project.folder)) return { ok: false, status: 409, error: `${project.name} has no folder on ${machine}.` };
  if (!size) return { ok: false, status: 400, error: 'The file is empty.' };
  const remote = path.posix.join(project.folder, '.inbox', safeName(name));
  const upload = uploadId();
  const fd = fs.openSync(local, 'r');
  try {
    let offset = 0;
    for (;;) {
      const b = Buffer.alloc(Math.min(PART, size - offset));
      fs.readSync(fd, b, 0, b.length, offset);
      const last = offset + b.length >= size;
      const r = await places.putPart(machine, remote, upload, offset, b, last);
      if (!r.ok || last) return r;
      offset += b.length;
    }
  } finally { fs.closeSync(fd); }
}

// A file the person adds for a session whose machine is away (docs/REMOTE.md, F4): its upload (`from`, a hidden file
// in the hub's copy of that folder's .inbox, the mirror) put there, marked held, at the path it will have there; sent
// once the machine is back, before the words it goes with (putHeld). A name taken by a file sent or held before gets -2, -3.
function holdForInbox(project, name, from) {
  if (!project.folder || !path.posix.isAbsolute(project.folder)) { fs.rmSync(from, { force: true }); return { ok: false, status: 409, error: `${project.name} has no folder on ${project.machine}.` }; }
  const base = safeName(name);
  const ext = path.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  for (let k = 1; k <= 20; k++) {
    const remote = path.posix.join(project.folder, '.inbox', k === 1 ? base : `${stem}-${k}${ext}`);
    const local = places.localPath(project.machine, remote);
    if (!local) break;
    if (fs.existsSync(local)) continue;
    fs.mkdirSync(path.dirname(local), { recursive: true, mode: 0o700 });
    fs.renameSync(from, local);
    fs.chmodSync(local, 0o600);
    fs.writeFileSync(local + '.held', new Date().toISOString(), { mode: 0o600 });
    console.log(`inbox: a file held for ${project.machine}, away (${sizeWords(fs.statSync(local).size)})`);
    return { ok: true, path: remote, held: true };
  }
  fs.rmSync(from, { force: true });
  return { ok: false, status: 409, error: 'Too many files of that name there already.' };
}
// The hub's copy of a file held for a machine (its local path), or null when it is not held.
function heldOf(machine, remote) {
  const local = places.localPath(machine, remote);
  return local && fs.existsSync(local + '.held') && fs.existsSync(local) ? local : null;
}
// The files held for a project's machine, sent there now (file.part, or file.put to an older daemon): the paths as
// they are there, in order; { ok: false, error } when one did not go (it stays held).
async function putHeld(project, paths) {
  const out = [];
  for (const p of paths || []) {
    const local = project.machine ? heldOf(project.machine, p) : null;
    if (!local) { out.push(p); continue; }
    const r = await sendFileToInbox(project, path.posix.basename(p), local);
    if (!r.ok) return { ok: false, error: r.error };
    fs.rmSync(local + '.held', { force: true });
    if (r.path !== p) {
      // Its copy here goes to its path there (one file.put wrote its own).
      const kept = places.localPath(project.machine, r.path);
      if (kept && !fs.existsSync(kept)) { fs.mkdirSync(path.dirname(kept), { recursive: true, mode: 0o700 }); fs.renameSync(local, kept); } else fs.rmSync(local, { force: true });
    }
    console.log(`inbox: a held file sent to ${project.machine}`);
    out.push(r.path);
  }
  return { ok: true, paths: out };
}

// ------------------------------------------------------------ http

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif' };

function sendJson(res, status, obj) {
  // Answered already (a body refused as it came, refuseBody): the route's own answer after it is not sent.
  if (res.headersSent || res.writableEnded) return;
  const body = JSON.stringify(obj);
  // A big answer (the state is 100 KB and more) goes gzipped to a client
  // that takes it, as the board's files do (server/static.mjs): a phone
  // through Tailscale feels every KB. Level 4: 123 KB in about 1.3 ms, to 25%.
  if (body.length >= 8192 && /\bgzip\b/.test(String((res.req && res.req.headers['accept-encoding']) || ''))) {
    const z = zlib.gzipSync(body, { level: 4 });
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Content-Length': z.length });
    return res.end(z);
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

// A request refused before or while its body comes (too large, no room, no such project): answered now with its
// status and words, and the rest of its body read and dropped, so the sender always reads the answer. Cutting the
// connection instead (req.destroy) is what the sender saw as "The network connection was lost" (the Mac, 2026-12-03,
// a video pasted in a chat). Returns the error, `httpStatus` and `answered` set (handleRequest answers nothing more).
function refuseBody(req, status, error, extra = {}) {
  const res = req.mcRes;
  if (res) sendJson(res, status, { error, ...extra });
  if (!req.complete) { req.on('data', () => {}); req.resume(); }
  return Object.assign(new Error(error), { httpStatus: status, answered: !!res });
}

// A request's body, whole, of at most `limit` bytes (JSON, a picture). Past it, nothing more is kept and the request is
// answered 413 in words (refuseBody: `words`, else what the limit is); the promise then fails.
function readBody(req, limit, words) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    let over = false;
    const refuse = () => { over = true; chunks.length = 0; reject(refuseBody(req, 413, words || `That is too large to send here: at most ${sizeWords(limit)}.`)); };
    const len = String(req.headers['content-length'] ?? '');
    if (/^\d+$/.test(len) && Number(len) > limit) return refuse();
    req.on('data', (c) => { if (over) return; n += c.length; if (n > limit) refuse(); else chunks.push(c); });
    req.on('end', () => { if (!over) resolve(Buffer.concat(chunks)); });
    req.on('error', (e) => { if (!over) reject(e); });
  });
}

// Only this board may write: a page on another site (or a rebinding DNS
// name) must never be able to type into the user's sessions. The Mac writes
// through a loopback name; a signed-in phone writes through the LAN address
// it opened (the Host check in the request handler already vetted it).
function allowedWrite(req) {
  const host = (req.headers.host || '').toLowerCase();
  if (!req.mcPhone && !req.mcTls && !new RegExp(`^(localhost|127\\.0\\.0\\.1|\\[::1\\]):${PORT}$`).test(host)) return false;
  // An app on the phone port (docs/PHONE.md) sends no Origin; a page there
  // would be https.
  const origin = req.headers.origin;
  if (origin && origin.toLowerCase() !== `${req.mcTls ? 'https' : 'http'}://${host}`) return false;
  // X-Mission-Control is the header's name from before the rename (the board
  // was Mission Control): a page opened before it still sends that one.
  return req.headers['x-ravenry'] === '1' || req.headers['x-mission-control'] === '1';
}

async function jsonBody(req, limit = 1e6) {
  return JSON.parse((await readBody(req, limit)).toString('utf8') || '{}');
}

// Mac notifications: posted by the Ravenry app while it runs (the last of
// its streams), and its answer awaited (server/desktop.mjs).
// Mac notifications go to one app only (desktop.mjs pickApp): the one
// focused last (POST /api/alerts/desktop/focus), else the one connected last.
const appFocus = new Map();
desktop.useApp({
  connected: () => [...clients].some((r) => r.mcApp),
  send: (payload) => {
    const r = desktop.pickApp([...clients].filter((x) => x.mcApp).map((x) => ({ client: x.mcClient, res: x })), appFocus);
    if (r) r.res.write(`event: notify\ndata: ${JSON.stringify(payload)}\n\n`);
  },
});

// A state to every stream: the whole board each time, so only the newest matters. A stream that does not keep up (a
// phone whose app Android froze in the background) is never sent one while those before it still wait to be read:
// they were handed over one by one when it woke, each drawn in turn (2026-11-30, the Android app: "seems to catch up
// every status changes because it keeps changing what's displayed"). Past STREAM_BEHIND bytes waiting, it gets the
// newest once they have gone.
const STREAM_BEHIND = 256 * 1024;
function sendState(j) {
  for (const res of clients) {
    if (res.writableLength > STREAM_BEHIND) {
      if (!res.mcBehind) {
        res.mcBehind = true;
        res.once('drain', () => { res.mcBehind = false; if (clients.has(res)) res.write(`event: state\ndata: ${snapshotJson}\n\n`); });
      }
      continue;
    }
    res.write(`event: state\ndata: ${j}\n\n`);
  }
}

function broadcast(event, obj) {
  const j = JSON.stringify(obj);
  for (const res of clients) res.write(`event: ${event}\ndata: ${j}\n\n`);
}

ideas.onChange(() => { broadcast('ideas', ideas.view()); wantTick = true; });
// A chat open on a client whose session wrote to its transcript (server/chatwatch.mjs): its key and the file's size,
// never its words (the chat route is the person's only); the client reads what is new from it.
chatwatch.onChange((key, size) => broadcast('chat', { key, size }));
// A session on another machine: its files through that machine's daemon (docs/REMOTE.md).
places.setRequest(machineRequest);
// Its transcript's mirror grew: the board reads it again soon (one tick for a burst).
let mirrorGrew = null;
places.onGrow(() => { if (mirrorGrew) return; mirrorGrew = setTimeout(() => { mirrorGrew = null; wantTick = true; void tick(); }, 150); });
try { places.prune(); } catch (e) { console.error('places:', e.message); }
alerts.onChange(() => { wantTick = true; setTimeout(tick, 30); });

// Where an alert's tap opens the board: the Mac's Wi-Fi address, where the
// phone's sign-in cookie lives. MC_ALERT_BOARD_URL replaces it in tests.
function boardUrl() {
  if (process.env.MC_ALERT_BOARD_URL) return process.env.MC_ALERT_BOARD_URL;
  const lan = phone.lanAddresses()[0];
  return lan ? `http://${lan.address}:${PORT}/` : null;
}

// Phone alerts' writes. The switch and Send a test are for any signed-in
// page; reading or changing a token, webhook or topic is for the Mac only.
async function alertsWrite(req, res, p) {
  const local = !!req.mcLocal;
  let body = {};
  try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const answer = (r) => sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? { ...r, ...alerts.status() } : { error: r.error });
  if (p === '/api/alerts/switch') return answer(alerts.setEnabled(!!body.enabled));
  // The bell: Mac notifications on or off (server/desktop.mjs), from any page.
  if (p === '/api/alerts/desktop') return answer(alerts.setDesktop(!!body.enabled));
  if (p === '/api/alerts/test') return answer(await alerts.sendTest(local ? body.channel || null : null, boardUrl()));
  // Add an iPhone (docs/PHONE.md section 4): from its own Safari page (a
  // signed-in phone browser, its device id) or from this Mac ('mac').
  const by = local ? 'mac' : req.mcDevice || null;
  if (p === '/api/alerts/iphone/start') { const r = alerts.iphoneStart(by); return sendJson(res, r.ok ? 200 : r.status, r.ok ? r : { error: r.error }); }
  if (p === '/api/alerts/iphone/test') return answer(await alerts.iphoneTest(body.id, by, boardUrl()));
  if (p === '/api/alerts/iphone/confirm') return answer(alerts.iphoneConfirm(body.id, by));
  if (!local) return sendJson(res, 403, { error: alerts.PHONE_REFUSED });
  if (p === '/api/alerts/iphone/copy') return answer(await alerts.iphoneCopy());
  if (p === '/api/alerts/iphone/remove') return answer(alerts.iphoneRemove(body.id));
  if (p === '/api/alerts/phone/test') return answer(await alerts.phoneTest(body.id, boardUrl()));
  // Use ntfy again: an iPhone whose app Apple said is gone, back on its old ntfy topic.
  if (p === '/api/alerts/phone/ntfy-again') return answer(push.ntfyAgain(String(body.id || '')) ? { ok: true } : { ok: false, status: 404, error: 'That phone has no ntfy topic to go back to.' });
  if (p === '/api/alerts/desktop/test') return answer(await alerts.testDesktop());
  // The app's answer for a notification it was sent: shown by macOS or not, and why.
  // An app's window came to the front: Mac notifications go to it (desktop.mjs pickApp).
  if (p === '/api/alerts/desktop/focus') { const c = String(body.client || '').slice(0, 80); if (!c) return sendJson(res, 400, { error: 'Which app?' }); appFocus.set(c, Date.now()); return sendJson(res, 200, { ok: true }); }
  if (p === '/api/alerts/desktop/result') { const r = desktop.appResult(body); return sendJson(res, r.ok ? 200 : r.status || 400, r); }
  if (p === '/api/alerts/telegram') return answer(await alerts.saveTelegramToken(body.token));
  if (p === '/api/alerts/telegram/find-chat') return answer(await alerts.findTelegramChat());
  if (p === '/api/alerts/webhook') return answer(alerts.saveWebhook(body.url));
  if (p === '/api/alerts/ntfy') return answer(alerts.setNtfyServer(body.server));
  if (p === '/api/alerts/ntfy/new-topic') return answer(alerts.newTopic());
  if (p === '/api/alerts/ntfy/copy') return answer(await alerts.copyTopic());
  if (p === '/api/alerts/done') return answer(alerts.choose(String(body.channel || ''), !!body.enable));
  return sendJson(res, 404, { error: 'unknown' });
}

const alertsQr = (link) => phone.qrSvg(link, 156, 'QR code that subscribes the ntfy app to your topic');
const iphoneQr = (link) => phone.qrSvg(link, 156, 'QR code that opens Alerts on this iPhone in Safari');

function shipProjects() {
  // A project in a folder macOS has not let the board read is left out until it may (server/access.mjs).
  return reg.projects.filter((p) => !p.hidden && !(p.folder && access.blockedRoot(p.folder))).map((p) => ({ ...p, state: (snapshot.projects.find((x) => x.id === p.id) || {}).state || null }));
}

async function refreshShip() {
  if (!reg || access.pending()) return null;
  try {
    const v = await shipView(shipProjects(), briefFor);
    shipWaiting = v.totals.waitingYou || null;
    lastShip = v;
    return v;
  } catch (e) {
    console.error('ship:', e.message);
    return null;
  }
}

// ------------------------------------------------------------ pages
// The sidebar's pages (server/pages.mjs, docs/PAGES.md). The providers read
// this tick's projects and sessions, the last Ship view, and the rules
// files and suggested rules (each kept a few seconds).

let pagesProjects = [];
let pagesSessions = null;
let scopesKept = { at: 0, value: [] };
function pageScopes() {
  if (Date.now() - scopesKept.at > 10000) {
    try { scopesKept = { at: Date.now(), value: rulefiles.scopes(cfg(), reg ? reg.projects : [], { root: rootFolder() }) }; } catch (e) { console.error('pages: rules files:', e.message); }
  }
  return scopesKept.value;
}
const expand = (p) => (p && p.startsWith('~/') ? path.join(HOME, p.slice(2)) : p);
pages.setContext(() => {
  const c = cfg();
  return {
    projects: pagesProjects, regProjects: reg ? reg.projects : [], ship: lastShip, sessions: pagesSessions,
    get scopes() { return pageScopes(); },
    get repeats() { try { return repeats.view(c); } catch { return null; } },
    gatesFor: (file, o) => gates.forPlan(file, o),
    read: (p) => { try { return fs.readFileSync(expand(p), 'utf8'); } catch { return null; } },
  };
});
let pagePoke = null;
pages.onChange(() => { wantTick = true; setTimeout(tick, 30); });
// The shipped Ideas page's items carry what ravenry:mockup-rounds and
// ravenry:idea-thread draw, from the board's Ideas code.
pages.setDecorate((e, src, items) => {
  if (e.id !== 'ideas' || e.origin === 'project' || src.folder.replace(/\/$/, '') !== 'ideas') return items;
  const byId = new Map(ideas.view().ideas.map((x) => [x.id, x]));
  return items.map((it) => {
    const x = byId.get(it.id || String(it.file || '').replace(/\.md$/, ''));
    if (!x) return it;
    const rounds = (x.mockups && x.mockups.rounds) || [];
    const last = rounds[rounds.length - 1] || null;
    return { ...it, $ravenry: { id: x.id, messages: (x.thread || []).length, pending: !!x.pending, mockups: last ? { round: last.n, picked: last.picked, rounds: rounds.length, variants: last.variants.map((v) => ({ key: v.key, title: v.title, img: v.img })) } : null, job: x.mockups && x.mockups.job ? x.mockups.job.round : null } };
  });
});
pages.watch(() => { if (pagePoke) return; pagePoke = setTimeout(() => { pagePoke = null; wantTick = true; tick(); }, 60); });

// The session an ask button types into: the project named (its id or its
// name), its main session, live in its tab.
function askTarget(name) {
  const n = String(name || '').trim().toLowerCase();
  const snap = (snapshot.projects || []).find((p) => !p.unowned && (p.id.toLowerCase() === n || String(p.name).toLowerCase() === n));
  if (!snap) return { error: `No project called ${name || '(none)'} is on the board.`, status: 404 };
  const live = snap.sessions.filter((s) => s.terminal !== false && !s.cannot && !s.cannotType);
  const s = live.find((x) => x.surfaceId === snap.primary) || live[0];
  if (!s) return { error: `No ${snap.name} session is open to type into. Start one, then press the button again.`, status: 409 };
  return { project: snap, session: s };
}

async function pagesWrite(req, res, p) {
  let body;
  try { body = await jsonBody(req, 1e6); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const key = String((body && body.key) || '');
  const ok = (v) => { wantTick = true; setTimeout(tick, 30); return sendJson(res, 200, { ok: true, ...v }); };
  try {
    switch (p) {
      case '/api/pages/check': return sendJson(res, 200, { ok: true, ...pages.check(body.text, body.path ? expand(String(body.path)) : null) });
      case '/api/pages/item/set': return ok(pages.setFields(key, body));
      case '/api/pages/item/toggle': return ok(pages.toggleBox(key, body));
      case '/api/pages/item/create': return ok(pages.createItem(key, body));
      case '/api/pages/item/archive': return ok(pages.archive(key, body));
      case '/api/pages/item/restore': return ok(pages.restore(key, body));
      case '/api/pages/trust': return ok(pages.trust(key, body));
      case '/api/pages/approve': return ok(pages.approve(key, body));
      case '/api/pages/dismiss': return ok(pages.dismiss(key));
      case '/api/pages/customize': return ok(pages.customize(key));
      case '/api/pages/ask': {
        // A page's ask button, or the app's own (Ask Claude to fix, Ask
        // Claude to bring these in: { key, kind, text, session }).
        let plan;
        if (body.kind === 'fix' || body.kind === 'merge') {
          const e = pages.get(key);
          if (!e) return sendJson(res, 404, { error: 'No such page.' });
          plan = { text: String(body.text || '').slice(0, 4000), session: e.project ? e.project.id : String(body.session || ''), background: false };
        } else {
          plan = pages.askPlan(key, body.at, body.item);
          if (plan.background && !plan.approved) {
            return sendJson(res, 409, { error: 'This page asks an agent to work on its own. Allow it first.', needsApproval: true, does: plan.does, hash: plan.page.hash });
          }
        }
        const t = askTarget(plan.session);
        if (t.error) return sendJson(res, t.status, { error: t.error });
        const r = await sendMessage({ projectId: t.project.id, surfaceId: t.session.surfaceId, text: plan.text, prefill: !plan.background, by: 'page' });
        if (!r.ok) return sendJson(res, r.status || 500, { error: r.error });
        return ok({ projectId: t.project.id, surfaceId: t.session.surfaceId, typed: plan.text, sent: !!plan.background });
      }
      case '/api/pages/run': {
        const plan = pages.runPlan(key, body.at, body.item);
        const r = await term.ravenryApprove({ title: plan.title, command: plan.command, cwd: plan.cwd, env: plan.env });
        if (!r.ok) return sendJson(res, r.status || 502, { error: r.error });
        pageRuns.set(r.checkpoint.id, { page: plan.page.page.title, label: plan.action.label, project: plan.page.project ? plan.page.project.name : null });
        if (pageRuns.size > 200) pageRuns.delete(pageRuns.keys().next().value);
        // Known now, before (or without) the daemon's event: the phone and
        // the app see it as the page's.
        onCheckpoint(r.checkpoint, { machine: null, daemon: r.daemon });
        return ok({ checkpoint: (({ daemon: _d, ...c }) => ({ ...c, page: { title: plan.page.page.title, label: plan.action.label } }))(r.checkpoint) });
      }
      default: return sendJson(res, 404, { error: 'unknown' });
    }
  } catch (e) {
    if (!e.status) console.error('pages:', p, e);
    const { status: _s, message: _m, stack: _t, ...extra } = e;
    return sendJson(res, e.status || 500, { error: e.message || String(e), ...extra });
  }
}

const repeatsLocked = () => process.env.MC_REPEATS_AUTO != null && process.env.MC_REPEATS_AUTO !== '';
function repeatsSetting() {
  let lastRun = null;
  try { lastRun = repeats.load().state.lastRun || null; } catch { /* none yet */ }
  return { ok: true, on: !!cfg().repeatsAuto, locked: repeatsLocked(), lastRun };
}

function afterRegistry(r) {
  if (r) reg = r;
  wantTick = true;
  setTimeout(tick, 30);
}
remoteinstall.onRegistryChange(afterRegistry);

// New project's Folder row: the folders the board knows, most recently
// active first, and which names under the projects root are already taken
// by a folder with files in it (the New folder hint says so).
function projectFolders() {
  const c = cfg();
  const r = registry.load() || reg || { projects: [] };
  const nowIso = new Date().toISOString();
  const lastActive = (p) => {
    const s = snapshot.projects.find((x) => x.id === p.id);
    if (!s) return '';
    return s.state === 'work' ? nowIso : s.since || '';
  };
  return { ...create.knownFolders(r, lastActive), projectsRoot: short(c.projectsRoot), taken: create.takenIn(c.projectsRoot) };
}

// The folder path in a project's header opens the folder in Finder, on the
// Mac only. Only the registered folder of the project named, never a path
// from the page. MC_OPEN_COMMAND (JSON argv, the folder appended) replaces
// `open` in tests; a test board (RAVENRY_HOME or MC_HOME set) never runs the
// real `open` without MC_OPEN_REAL=1, so no test opens a Finder window.
// `pre` goes before the path (["-R"] reveals a file in its folder).
function openFolder(folder, pre = []) {
  const stub = process.env.MC_OPEN_COMMAND ? JSON.parse(process.env.MC_OPEN_COMMAND) : null;
  if (!stub && HOME_OVERRIDE && process.env.MC_OPEN_REAL !== '1') return Promise.resolve({ ok: false, status: 503, error: 'A test board does not open Finder. Set MC_OPEN_COMMAND or MC_OPEN_REAL=1.' });
  const [cmd, ...args] = stub || ['/usr/bin/open'];
  return new Promise((resolve) => {
    execFile(cmd, [...args, ...pre, folder], { timeout: 10000 }, (err, _out, stderr) => {
      resolve(err ? { ok: false, status: 500, error: `Finder did not open it: ${(String(stderr || '').trim().split('\n').pop() || err.message).slice(0, 160)}` } : { ok: true });
    });
  });
}

// The Ideas, project and rules writes. Returns true when it answered.
async function phaseD(req, res, p) {
  const c = cfg();
  const fail = (e) => sendJson(res, e.status || 500, { error: e.message || String(e) });
  if (p === '/api/project/new') {
    const body = await jsonBody(req);
    // New project from this folder: the workspace must still be one no
    // project lists, and the folder its own, so nothing else is taken over.
    let adopt = null;
    if (body.workspaceId != null && body.workspaceId !== '') {
      const u = unowned.find((x) => x.workspaces[0] === String(body.workspaceId));
      if (!u) return sendJson(res, 409, { error: 'That workspace is in a project now, or closed. Nothing was made.' });
      const real = (x) => { try { return fs.realpathSync(x); } catch { return path.resolve(x); } };
      if (!u.folder || !body.existingFolder || real(String(body.existingFolder)) !== real(u.folder)) return sendJson(res, 400, { error: `A project made from ${u.name} starts in its folder. Pick Existing.` });
      adopt = u.workspaces[0];
    }
    const r = await create.createProject(body, { cfg: c, settings: reg.settings, reserve, adopt, launch: launchFor(asst.startChoice(reg.settings, asst.isKind(body.assistant) ? body.assistant : null)), paths: (k) => launchPaths(k), open: body.open !== false });
    if (r.reg) afterRegistry(r.reg);
    if (r.ok && body.ideaId) { try { ideas.promoted(String(body.ideaId), r.id); } catch { /* idea gone */ } }
    const { reg: _r, ...out } = r;
    return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? out : { error: r.error, code: r.code, folder: r.folder, assistant: r.assistant, assistantNote: r.assistantNote });
  }
  if (p === '/api/project/add-workspace') {
    // Add to a project: the cmux workspace of a session that is not in a
    // project joins the project picked (docs/design/CodexStage2.dc.html,
    // section 1). Only a workspace the board shows as Not in a project now.
    let body = {};
    try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
    const u = unowned.find((x) => x.id === body.from || x.workspaces[0] === body.workspaceId);
    if (!u) return sendJson(res, 409, { error: 'That session is in a project now, or its workspace is closed.' });
    const r = registry.addWorkspace(String(body.projectId || ''), u.workspaces[0]);
    if (!r.ok) return sendJson(res, r.status || 500, { error: r.error });
    afterRegistry(r.reg);
    console.log(`registry: workspace ${u.workspaceTitle} (${u.name}) added to ${r.project.id}`);
    return sendJson(res, 200, { ok: true, projectId: r.project.id, project: r.project.name, workspace: u.workspaceTitle, backup: r.backup ? short(r.backup) : null });
  }
  if (p === '/api/project/open-folder') {
    // Finder opens on the Mac's screen: never for a phone.
    if (!req.mcLocal) return sendJson(res, 403, { error: 'Only the Mac can open a folder in Finder.' });
    let body = {};
    try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
    const project = findProject(body.projectId);
    if (!project) return sendJson(res, 404, { error: 'No such project.' });
    let isDir = false;
    try { isDir = !!project.folder && path.isAbsolute(project.folder) && fs.statSync(project.folder).isDirectory(); } catch { /* gone */ }
    if (!isDir) return sendJson(res, 409, { error: project.folder ? `${project.name}'s folder is not on disk: ${homes.sayFolder(project.folder, project.machine)}.` : `${project.name} has no folder.` });
    const r = await openFolder(project.folder);
    if (!r.ok) return sendJson(res, r.status || 500, { error: r.error });
    return sendJson(res, 200, { ok: true, folder: homes.sayFolder(project.folder, project.machine) });
  }
  if (p === '/api/project/reveal-picture') {
    // The gallery's Show in Finder (docs/design/Gallery.dc.html, B): `open
    // -R` on one of the project's current pictures, named by its key and
    // re-checked against the picture rules now, never a path from the page.
    if (!req.mcLocal) return sendJson(res, 403, { error: 'Only the Mac can show a picture in Finder.' });
    let body = {};
    try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
    const project = findProject(body.projectId);
    if (!project) return sendJson(res, 404, { error: 'No such project.' });
    const abs = pictures.revealable(project.id, body.key);
    if (!abs) return sendJson(res, 404, { error: 'That is not one of this session\'s pictures now.' });
    const r = await openFolder(abs, ['-R']);
    if (!r.ok) return sendJson(res, r.status || 500, { error: r.error });
    return sendJson(res, 200, { ok: true, path: short(abs) });
  }
  if (p === '/api/project/choose-folder') {
    // Finder's dialog opens on the Mac's screen: never for a phone.
    if (!req.mcLocal) return sendJson(res, 403, { error: 'Only the Mac can open Finder\'s folder dialog.' });
    let body = {};
    try { body = await jsonBody(req, 1e4); } catch { /* no body: a project folder */ }
    const r = await create.chooseFolder({ purpose: body.purpose });
    if (!r.ok) return sendJson(res, r.status || 500, { error: r.error });
    if (r.cancelled) return sendJson(res, 200, { ok: true, cancelled: true });
    const chk = create.checkExistingFolder(r.path);
    if (!chk.ok) return sendJson(res, 400, { error: chk.error });
    const entry = create.folderEntry(chk.folder, (registry.load() || reg).projects, { fromFinder: true });
    // "Change for this one": the names already taken in that parent too.
    return sendJson(res, 200, { ok: true, entry, ...(body.purpose === 'parent' ? { taken: create.takenIn(chk.folder) } : {}) });
  }
  if (p === '/api/project/brief') {
    const body = await jsonBody(req);
    const project = findProject(body.projectId);
    if (!project) return sendJson(res, 404, { error: 'No such project.' });
    const r = create.writeBrief(project, body);
    if (r.ok) afterRegistry(r.reg);
    const { reg: _r, ...out } = r;
    return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? out : { error: r.error });
  }
  if (p === '/api/project/assistant') {
    // A project's own assistant after it was created (docs/ASSISTANTS.md,
    // "Starting sessions"): { projectId, assistant: 'claude' | 'codex' | null }.
    // The next New session, Revive and plan start use it; running sessions
    // are not touched. The page's switch is the sheet's "New sessions:"
    // (docs/design/ProjectAssistant.dc.html, round 2, A1).
    let body;
    try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
    if (!body || typeof body.projectId !== 'string' || !('assistant' in body)) return sendJson(res, 400, { error: 'Send { projectId, assistant }.' });
    const r = registry.saveProjectAssistant(body.projectId, body.assistant);
    if (!r.ok) return sendJson(res, r.status, { error: r.error });
    afterRegistry(r.reg);
    // What its next session starts (no launch: nothing runs for it here).
    const launch = asst.continueChoice(reg.settings, r.project);
    return sendJson(res, 200, { ok: true, projectId: body.projectId, assistant: r.assistant, starts: launch.kind, note: launch.note || null, backup: r.backup ? short(r.backup) : null });
  }
  if (p === '/api/assistant/models') {
    // The board's Model menu for an assistant was opened: { assistant }.
    // Its program lists its models again when the last list is old
    // (server/modellists.mjs); the answer is the menu, once the run is
    // done or after 8 s (the state carries it when it comes later).
    let body;
    try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
    const kind = body && typeof body.assistant === 'string' && asst.isKind(body.assistant) ? body.assistant : null;
    if (!kind) return sendJson(res, 400, { error: 'Send { assistant }.' });
    if (asst.listsModels(kind)) { await askModels([kind], { ms: 8000, always: true }); wantTick = true; setTimeout(tick, 30); }
    return sendJson(res, 200, { ok: true, assistant: kind, menu: startModels()[kind] || null });
  }
  if (p === '/api/project/model') {
    // The model a project's next session of an assistant starts with (New
    // session's Model, server/models.mjs): { projectId, assistant, model }
    // ('' or null: the assistant's default). Remembered per project; running
    // sessions keep theirs (switching is the CLI's own /model).
    let body;
    try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
    if (!body || typeof body.projectId !== 'string' || !('model' in body)) return sendJson(res, 400, { error: 'Send { projectId, assistant, model }.' });
    const rp = findProject(body.projectId);
    const kind = body.assistant == null ? (rp ? asst.continueChoice(reg.settings, rp).kind : null) : body.assistant;
    const r = registry.saveProjectModel(body.projectId, kind, body.model);
    if (!r.ok) return sendJson(res, r.status, { error: r.error });
    if (r.reg) afterRegistry(r.reg);
    wantTick = true; setTimeout(tick, 30);
    return sendJson(res, 200, { ok: true, projectId: body.projectId, assistant: kind, model: models.projectModel(r.project, kind) });
  }
  if (p === '/api/project/revive') {
    const body = await jsonBody(req);
    const project = findProject(body.projectId);
    if (!project) return sendJson(res, 404, { error: 'No such project.' });
    // The message box's New session switch sends its text and files here:
    // they become the new session's first prompt. With neither, Revive.
    const firstMessage = withPaths(body.text, body.paths) || null;
    const r = await create.revive(project, { cfg: c, settings: reg.settings, reserve, firstMessage, near: nearTab(project.id), launch: continueLaunch(project), paths: (k) => launchPaths(k) });
    watchOpened(r);
    if (r.ok || r.reg) afterRegistry(r.reg);
    const { reg: _r, ...out } = r;
    return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? out : { error: r.error });
  }
  if (p === '/api/ideas/add') {
    try { const it = ideas.add(await jsonBody(req)); return sendJson(res, 200, { ok: true, id: it.id }); } catch (e) { return fail(e); }
  }
  if (p === '/api/ideas/brainstorm') {
    try { const b = ideas.brainstorm((await jsonBody(req)).seed, c); return sendJson(res, 200, { ok: true, brainstorm: b }); } catch (e) { return fail(e); }
  }
  if (p === '/api/ideas/brainstorm/clear') {
    ideas.clearBrainstormError();
    return sendJson(res, 200, { ok: true });
  }
  let m;
  if ((m = p.match(/^\/api\/ideas\/([\w-]+)\/(update|kill|restore|say|image|ref|talk|work)$/))) {
    const [, id, act] = m;
    if (act === 'talk' || act === 'work') return ideaToTalkOrWork(req, res, id, act, fail);
    try {
      if (act === 'update') { ideas.update(id, await jsonBody(req)); return sendJson(res, 200, { ok: true }); }
      if (act === 'kill') { ideas.kill(id); return sendJson(res, 200, { ok: true }); }
      if (act === 'restore') { ideas.restore(id); return sendJson(res, 200, { ok: true }); }
      if (act === 'say') { const b = await jsonBody(req); ideas.say(id, b.text, b.images, c); return sendJson(res, 200, { ok: true }); }
      const buf = await readBody(req, 32 * 1024 * 1024, 'A picture for an idea is at most 32 MB.');
      const file = ideas.savePicture(id, decodeURIComponent(req.headers['x-filename'] || 'picture'), buf, { asReference: act === 'ref' });
      return sendJson(res, 200, { ok: true, file, url: `/api/ideas/img/${encodeURIComponent(file)}` });
    } catch (e) { return fail(e); }
  }
  if ((m = p.match(/^\/api\/ideas\/([\w-]+)\/mockups(?:\/(stop|pick))?$/))) {
    const [, id, act] = m;
    try {
      const b = await jsonBody(req, 1e5);
      if (act === 'stop') return sendJson(res, 200, { ok: true, stopped: ideas.stopMockups(id) });
      if (act === 'pick') { ideas.pickMockup(id, b); return sendJson(res, 200, { ok: true }); }
      const job = ideas.startMockups(id, { note: b.note, from: b.from }, c);
      return sendJson(res, 200, { ok: true, round: job.round });
    } catch (e) { return fail(e); }
  }
  if ((m = p.match(/^\/api\/repeats\/([\w.-]+)$/))) {
    try {
      const body = await jsonBody(req);
      if (!['reword', 'add', 'every', 'notnow'].includes(body.action)) return sendJson(res, 400, { error: 'Unknown action.' });
      const r = repeats.decide(m[1], body.action, c);
      wantTick = true;
      return sendJson(res, 200, { ok: true, action: r.action, target: (r.target || []).map(short), backup: (r.backup || []).filter(Boolean).map(short), already: !!r.already });
    } catch (e) { return fail(e); }
  }
  // The person's own rules (the Rules page, docs/NAVIGATION.md step 5): Add a rule appends one line to the global or a
  // project's CLAUDE.md, Edit replaces exactly the line shown; each after a timestamped backup (server/deskpages.mjs).
  if (p === '/api/rules/add' || p === '/api/rules/edit') {
    try {
      const body = await jsonBody(req);
      let r;
      if (p === '/api/rules/add') {
        const pid = body.project ? projectIdOf(body.project) : null;
        if (body.project && !pid) return sendJson(res, 404, { error: 'No such project.' });
        const pr = pid ? findProject(pid) : null;
        if (pr && !pr.folder) return sendJson(res, 409, { error: word('rules.noFolder', { name: pr.name }) });
        r = deskpages.addRule({ text: body.text, file: pr ? path.join(pr.folder, 'CLAUDE.md') : c.globalClaudeMd, tag: pr ? pr.name : 'global', cfg: c });
      } else {
        r = deskpages.editRule({ id: String(body.id || ''), text: body.text, lines: ruleLinesNow(c), cfg: c });
      }
      rules.invalidate();
      wantTick = true;
      return sendJson(res, 200, { ok: true, target: short(r.target), backup: r.backup ? short(r.backup) : null, already: !!r.already, same: !!r.same });
    } catch (e) { return fail(e); }
  }
  if ((m = p.match(/^\/api\/rules\/([\w.-]+)$/))) {
    try {
      const body = await jsonBody(req);
      const r = rules.decide(m[1], body.action, c);
      wantTick = true;
      return sendJson(res, 200, { ok: true, target: (r.target || []).map(short), backup: [].concat(r.backup || []).filter(Boolean).map(short), already: !!r.already });
    } catch (e) { return fail(e); }
  }
  return false;
}


// Ideas tied to Talk (docs/NAVIGATION.md step 4): Talk it through counts the idea as taken into Talk and gives the
// words for Talk's box; Make it work makes it a piece of work with no done-when in its project and starts it.
async function ideaToTalkOrWork(req, res, id, act, fail) {
  try {
    const b = await jsonBody(req);
    if (act === 'talk') {
      const r = ideas.talked(id);
      return sendJson(res, 200, { ok: true, talks: r.talks, words: word('ideas.talkSeed', { name: r.name, pitch: r.pitch ? ` ${r.pitch}` : '' }) });
    }
    const it = ideas.view().ideas.find((x) => x.id === id);
    if (!it) return sendJson(res, 404, { error: 'No such idea.' });
    if (it.became && it.became.work) return sendJson(res, 409, { error: word('ideas.alreadyWork') });
    const pid = b.project ? projectIdOf(b.project) : it.project;
    if (!pid) return sendJson(res, 400, { error: word('ideas.whichProject') });
    if (pid !== it.project) ideas.update(id, { project: pid });
    const wk = await talkCreateWork({ project: pid, title: it.name.slice(0, 80), text: it.pitch ? `${it.name}: ${it.pitch}` : it.name, model: null });
    ideas.became(id, { work: wk.id, project: wk.project });
    let started = null, error = null;
    try { started = await talkStartWork(wk); ideas.became(id, { work: wk.id, project: wk.project, started: true }); } catch (e) { error = e.message || String(e); }
    wantTick = true; setTimeout(tick, 30);
    return sendJson(res, error ? 202 : 200, { ok: true, work: wk, started, ...(error ? { error } : {}) });
  } catch (e) { return fail(e); }
}

// ------------------------------------------------------------ Ideas and Rules on the Desk
// server/deskpages.mjs composes them; these gather what it reads.

function projectNames() {
  const names = {};
  for (const pr of snapshot.projects || []) names[pr.id] = pr.name;
  for (const pr of (reg && reg.projects) || []) if (!names[pr.id]) names[pr.id] = pr.name;
  return names;
}

function ideasPageView() {
  return deskpages.ideasPage({ ideas: ideas.view(), talk: talkView(), works: snapshot.works || [], names: projectNames() });
}

// The session a decision was said in (as GET /api/decisions?page=1 says it).
function decisionWhere(rb) {
  if (!rb) return null;
  for (const pr of snapshot.projects || []) for (const s of pr.sessions || []) {
    const pane = typeof s.pane === 'string' ? s.pane : s.pane && s.pane.id;
    if ((rb.session && s.sessionId === rb.session) || (rb.pane && (s.surfaceId === `ravenry:${rb.pane}` || pane === rb.pane))) return s.topic || pr.name;
  }
  return null;
}

function ruleLinesNow(c) {
  const projects = ((reg && reg.projects) || []).filter((p) => p && !p.hidden && p.folder && (SCRATCH_DATA || !inRepoTmp(p.folder)) && !isBroadFolder(p.folder, reg.projects, rootFolder()));
  return deskpages.ruleLines({ globalClaude: c.globalClaudeMd, codexHome: codexHome(), projects });
}

function rulesPageView() {
  const c = cfg();
  const ledger = decisions.query({ all: true }).map((d) => decisions.view(d));
  let rep = null, mem = null;
  try { rep = repeats.view(c); } catch { rep = null; }
  try { mem = rules.list(c); } catch { mem = null; }
  return deskpages.rulesPage({
    rules: ruleLinesNow(c), ledger, where: decisionWhere, repeats: rep, memory: mem, names: projectNames(),
    assistantName: (k) => assistantsReg.nameOf(k) || k, suggestionsOff: !!(rep && rep.seeded && rep.auto === false && !rep.lastRun),
  });
}

// ------------------------------------------------------------ plans
// docs/design/Plans.dc.html: drafting a plan together (server/planner.mjs),
// writing it into the brief and running it (server/planrun.mjs).

planner.onChange((id) => { broadcast('plan', { projectId: id, draft: planner.view(id) }); });

function planBrief(project) {
  const file = registry.briefPath(project);
  return file && fs.existsSync(file) ? { file, brief: readBrief(file) } : { file: null, brief: null };
}

// The brief a piece of work, a plan or a note is written into: started first when the project has none
// (create.ensureBrief), so the action goes on. { file, started: null | the one line saying so }; a folder that is
// not there or not writable throws its refusal (status 409) in words.
function briefToWrite(project) {
  const r = create.ensureBrief(project);
  if (!r.ok) { const e = new Error(r.error); e.status = r.status || 409; throw e; }
  if (r.reg) afterRegistry(r.reg);
  if (r.started) console.log(`brief: ${r.started}`);
  return { file: r.file, started: r.started };
}

// Hands words to the project's session: typed into it when it is live at its
// prompt (the composer's send path), else a new session through Revive with
// the words as its prompt. `mode`: 'start' refuses a working session (a plan
// must not land in the middle of other work); 'note' (pause, stop) needs no
// session; 'answer' may queue behind a working step.
//
// With pieces of work (server/works.mjs) a project can run several plans,
// each in its own sessions: `work` sends the words to that piece of work's
// live session; with none, a start goes to the project's primary unless
// another running piece of work holds it, else to a new session. Words about a
// plan that has run (an answer, a reopened gate, pause, stop, resume, a change)
// never go to a session that is not its own: with none, a new session takes
// them and is its own from then on (a 'note' stays in the brief). `fresh`
// always starts a new session (a new piece of work beside one that runs).
// `kind`: the line's kind for deliver() ('plan', or 'talk' for Talk's Start it). `cardsFor`: { title } of the piece
// of work a start is for, so a new session for it starts on cards when the person's setting says so.
// `plan`: { file, title } of the plan the words are about: a new session that takes them (a Revive) gets where the
// plan is and its rules after them (planrun.withRules), as a session running it already has them. `said`: the
// person's own words in them (their answer), for the chat (server/sentby.mjs).
async function deliverPlan(project, text, mode, { work = null, fresh = false, kind = 'plan', cardsFor = null, plan = null, said = null } = {}) {
  sentby.record(text, { said, what: kind });
  // A piece of work whose worker runs on cards (or ran, and died or stopped with the Mac): its words through its
  // stream, started again when it must be (server/workers.mjs deliverToWork).
  if (work) {
    const viaStream = await workers.deliverToWork(work, text, { by: 'plan', kind });
    if (viaStream) return viaStream.ok ? { ...viaStream, via: 'session', surfaceId: (workers.byWork(work) || {}).surfaceId || null } : viaStream;
  }
  const p = snapshot.projects.find((x) => x.id === project.id);
  let s = null;
  if (p && !fresh) {
    const mine = work ? works.liveSession(work) : null;
    s = (mine && p.sessions.find((x) => x.surfaceId === mine)) || null;
    const ownOnly = !!work && kind === 'plan';
    if (!s && !ownOnly && !(work && heldByOtherWork(p, work))) s = p.sessions.find((x) => x.surfaceId === p.primary) || p.sessions.find((x) => x.live) || null;
  }
  if (s && s.live && s.terminal !== false) {
    // A worker on cards has no screen to read: its pane is its log (server/workers.mjs overlay).
    const cards = !!(s.stream && s.stream.drive === 'cards');
    if (!cards && s.dialog) return { ok: false, status: 409, error: 'A choice is open in its tab. Answer it first, then try again.' };
    if (!cards && s.draft) return { ok: false, status: 409, error: `There is half-typed text in its prompt. Finish or clear it in ${s.termName || term.nameOf(term.BOARD)} first.` };
    if (s.working && mode === 'start') return { ok: false, status: 409, error: 'Its session is working on something else. Start the plan when it is back at its prompt.' };
    const r = await sendMessage({ projectId: project.id, surfaceId: s.surfaceId, text, by: 'plan', kind });
    return r.ok ? { ...r, via: 'session', surfaceId: s.surfaceId } : r;
  }
  if (mode === 'note') return { ok: true, via: 'brief' };
  // A new session from here on: it has never read the plan.
  if (plan && plan.file && plan.title) { text = planrun.withRules(project, plan.file, plan.title, text); sentby.record(text, { said, what: kind }); }
  // New work on cards (the person's setting, docs/WORKERS.md section 10): a worker on its stream, not a terminal.
  if (cardsFor && cardsOn(project)) return startOnCards({ project, title: cardsFor.title, cwd: project.folder, prompt: text, assistant: cardsOn(project) });
  const r = await create.revive(project, { cfg: cfg(), settings: reg.settings, reserve, prompt: text, near: nearTab(project.id), launch: continueLaunch(project), paths: (k) => launchPaths(k) });
  watchOpened(r);
  if (r.ok) afterRegistry(r.reg);
  if (r.ok && work && plan && r.surfaceId) works.attach(work, { surfaceId: r.surfaceId, sessionId: null, how: 'start' });
  const { reg: _r, ...out } = r;
  return r.ok ? { ...out, via: 'revive' } : out;
}

// The tab a plan's words opened a new session in (deliverPlan through
// Revive): the page selects the session whose tab it is once it shows on
// the board, as it does after New session and Revive.
function opened(r) {
  return r.via === 'revive' || r.via === 'worktree' ? { surfaceId: r.surfaceId || null, workspaceId: r.workspaceId || null } : {};
}

// New work in its own worktree (docs/CHECKER.md section 7, the person's
// decision: on by default): whether a project's new piece of work gets one.
// A project on another machine, a folder with no git (or no commit, or on
// no branch) keeps today's way: its words go to the project's session.
async function workTree(project, body = {}) {
  if (body.worktree === false || !project || project.machine || !project.folder) return null;
  const pr = await worktrees.probe(project.folder);
  if (!pr.ok) { console.log(`works: ${project.name}'s new work runs in its folder, not a worktree (${pr.error})`); return null; }
  return pr;
}

// The start words of a plan for a session in a worktree: the brief and the
// References by their full paths (the brief stays in the project's folder,
// and .inbox is not in git).
function workTreePrompt(project, file, title, refs = []) {
  const abs = (refs || []).map((r) => ({ ...r, path: r.path && !path.isAbsolute(r.path) && project.folder ? path.join(project.folder, r.path) : r.path }));
  return planrun.startPrompt({ ...project, folder: null }, file, title, abs);
}

// A new piece of work's session, in a worktree of its own made for it: a
// branch named after its title, its folder beside the repository's
// (server/worktrees.mjs create), the session started there as New session
// starts one (POST /api/sessions/start with worktree: true). { ok, via:
// 'worktree', surfaceId, pane, worktree } or { ok: false, status, error }.
async function startWorkInWorktree(project, title, text) {
  const t0 = Date.now();
  const made = await worktrees.create(project.folder, { name: title });
  if (!made.ok) return { ok: false, status: made.status, error: made.error };
  // New work on cards (the person's setting): its worker on its stream, in the worktree made for it.
  if (cardsOn(project)) {
    const r = await startOnCards({ project, title, cwd: made.cwd, prompt: `${text} ${sessionstart.worktreeNote({ branch: made.branch, folder: made.folder, brief: registry.briefPath(project) })}`, made, assistant: cardsOn(project) });
    if (!r.ok) await worktrees.removeTree(made, { force: true });
    else console.log(`works: "${title}" in ${project.name} starts on cards in its own worktree ${made.folder} on ${made.branch} (${Date.now() - t0} ms)`);
    return r;
  }
  const pl = sessionstart.plan({ projectId: project.id, folder: made.cwd, text }, {
    project,
    launch: (proj, kind) => { const ch = kind ? { kind, note: null } : asst.continueChoice(reg ? reg.settings : {}, proj); return launchFor(ch, proj); },
    briefPath: (proj) => registry.briefPath(proj),
    briefExists: (f) => fs.existsSync(f),
    machines: machines.status().map((m) => m.name),
    binPath: assistantPath,
    worktree: { branch: made.branch, folder: made.folder, brief: registry.briefPath(project) },
    decisions: '',
  });
  if (!pl.ok) { await worktrees.removeTree(made, { force: true }); return pl; }
  pl.labels = { ...pl.labels, 'ravenry.worktree': made.branch.slice(0, 256) };
  const r = await startPlanned(pl);
  if (!r.ok) { await worktrees.removeTree(made, { force: true }); return { ok: false, status: 502, error: `Could not start it: ${r.err}` }; }
  worktrees.remember(made, { surfaceId: r.surfaceId, pane: r.pane && r.pane.id, projectId: project.id });
  watchOpened(r);
  console.log(`works: "${title}" in ${project.name} starts in its own worktree ${made.folder} on ${made.branch}, session ${r.surfaceId} (${Date.now() - t0} ms)`);
  return { ok: true, via: 'worktree', surfaceId: r.surfaceId, pane: r.pane || null, worktree: { branch: made.branch, folder: made.folder, base: made.base, baseBranch: made.baseBranch } };
}

// Whether new work in a project starts on cards (docs/WORKERS.md section 10): the person's setting for the
// assistant it would start with (Claude Code or Codex), on this Mac: that assistant's id, else false. Off, every
// start is today's.
function cardsOn(project) {
  const settings = (reg && reg.settings) || {};
  if (!project || project.machine) return false;
  const kind = asst.continueChoice(settings, project).kind;
  return workers.CARD_ASSISTANTS.includes(kind) && workers.onCards(settings, kind) ? kind : false;
}

// A new piece of work's worker on cards: the person's own claude on its stream (server/workers.mjs start), the
// piece of work made from its plan first so the worker is its from the first second. `made`: the worktree made for
// it (kept with its session, as a terminal session's is). { ok, via: 'worktree' | 'cards', surfaceId, pane,
// session, worker, worktree? } or { ok: false, status, error }.
async function startOnCards({ project, title, cwd, prompt, made = null, assistant = 'claude' }) {
  const bin = workerBin(assistant);
  if (!bin) return { ok: false, status: 409, error: `${workers.NAMES[assistant] || assistant} is not installed on this Mac, so a worker on cards has nothing to run.` };
  const { file } = planBrief(project);
  const b = file ? readBrief(file) : null;
  const o = b && b.plan.find((x) => x.plan && x.title === title);
  if (!o) return { ok: false, status: 409, error: 'Its plan is not in the brief.' };
  const workId = works.promote(project.id, file, o, { how: 'start' });
  const PATH = assistantPath(path.basename(bin)) || assistantPath(assistant);
  const r = await workers.start({ work: workId, project: project.id, projectName: project.name, title, cwd, prompt, bin, env: PATH ? { PATH } : null, assistant });
  if (!r.ok) return { ok: false, status: r.status || 500, error: r.error };
  works.attach(workId, { surfaceId: r.surfaceId, sessionId: r.session, how: 'start' });
  if (made) worktrees.remember(made, { surfaceId: r.surfaceId, pane: r.pane, projectId: project.id });
  console.log(`workers: "${title}" in ${project.name} starts on cards in pane ${r.pane}, ${workers.NAMES[assistant]} (the setting is on)`);
  wantTick = true; setTimeout(tick, 30);
  return { ok: true, via: made ? 'worktree' : 'cards', cards: true, surfaceId: r.surfaceId, pane: r.pane, session: r.session, worker: r.id, workId, ...(made ? { worktree: { branch: made.branch, folder: made.folder, base: made.base, baseBranch: made.baseBranch } } : {}) };
}

// The project's primary session belongs to a running piece of work other
// than `work` (server/works.mjs): a new plan's words must not land in it.
function heldByOtherWork(p, work = null) {
  if (!p || !p.primary) return false;
  const id = works.workOf(p.id, p.primary);
  if (!id || id === work) return false;
  const w = (snapshot.works || []).find((x) => x.id === id);
  return !!(w && w.state !== 'accepted' && w.plan.state !== 'done' && w.plan.state !== 'stopped');
}

function preflight(project, mode) {
  const p = snapshot.projects.find((x) => x.id === project.id);
  const s = p ? p.sessions.find((x) => x.surfaceId === p.primary) || null : null;
  // A worker on cards has no screen to read (its pane is its log): only whether it works counts.
  const cards = !!(s && s.stream && s.stream.drive === 'cards');
  if (s && s.live && s.terminal !== false) {
    if (cards) return s.working && mode === 'start' ? 'Its session is working on something else. Start the plan when it is back at its prompt.' : null;
    if (s.dialog) return 'A choice is open in its tab. Answer it first, then start the plan.';
    if (s.draft) return `There is half-typed text in its prompt. Finish or clear it in ${s.termName || term.nameOf(term.BOARD)} first.`;
    if (s.working && mode === 'start') return 'Its session is working on something else. Start the plan when it is back at its prompt.';
  }
  return null;
}

// A gate the file alone passed (ticked, or taken out), decided by the person: Confirm passes it; Reopen opens it again
// (or puts it back) and tells its session to stop at it, with what the person says is missing (`body.text`).
async function gateDecide(req, res, project, file, title, act, work, body) {
  const by = req.mcPhone ? 'phone' : 'board';
  if (act === 'confirm') {
    const g = planrun.writeConfirm(project, file, title, { by });
    console.log(`plans: "${title}" in ${project.name}: step ${g.n} confirmed (${by})`);
    wantTick = true;
    setTimeout(tick, 30);
    return sendJson(res, 200, { ok: true, confirmed: g.fileOnly, step: g.n });
  }
  const text = typeof body.text === 'string' && body.text.trim() ? body.text.trim() : null;
  const msg = planrun.writeReopen(project, file, title, { text });
  console.log(`plans: "${title}" in ${project.name}: gate reopened${text ? ', with words' : ''} (${by})`);
  wantTick = true;
  const r = await deliverPlan(project, msg, 'answer', { work, plan: { file, title }, said: text });
  setTimeout(tick, 30);
  if (!r.ok) return sendJson(res, r.status || 500, { error: `The gate is open again in the brief, but the session did not get the message: ${r.error}` });
  return sendJson(res, 200, { ok: true, via: r.via, delivered: r.delivered || null, ...opened(r) });
}

async function planWrite(req, res, p) {
  let body;
  try { body = await jsonBody(req, 2e5); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  // New work's New project... (the person's picture A, 2026-12-12): Draft the plan with `newProject` { name,
  // parentFolder? } in place of a project makes the project first (makeQuietProject: the folder with its brief, nothing
  // opened), then drafts the plan in it. A refusal makes nothing; a draft that fails after it leaves the project made,
  // and the answer says so (`made`).
  let made = null;
  if (p === '/api/plan/draft' && body.newProject && typeof body.newProject === 'object' && !body.projectId) {
    if (!String(body.goal || '').trim()) return sendJson(res, 400, { error: 'Write the sentence first.' });
    try {
      made = await makeQuietProject({ name: body.newProject.name, goal: String(body.goal).replace(/\s+/g, ' ').trim(), parentFolder: body.newProject.parentFolder || null });
    } catch (e) { return sendJson(res, e.status || 500, { error: e.message || String(e), ...(e.code ? { code: e.code } : {}), ...(e.project ? { project: e.project } : {}), ...(e.folder ? { folder: e.folder, slug: e.slug } : {}) }); }
    console.log(`plans: New work made ${made.id} in ${made.folder} with its brief ${made.brief}`);
    body.projectId = made.id;
  }
  const project = findProject(body.projectId);
  if (!project) return sendJson(res, 404, { error: 'No such project.', ...(made ? { made } : {}) });
  const c = cfg();
  const fail = (e) => sendJson(res, e.status || 500, { error: e.message || String(e), ...(e.code === 'unfinished' ? { code: e.code, draft: planner.view(project.id) } : {}), ...(made ? { made } : {}) });
  const ok = (extra = {}) => sendJson(res, 200, { ok: true, draft: planner.view(project.id), ...(made ? { made } : {}), ...extra });
  let { file, brief } = planBrief(project);
  let started = null;
  const act = p.slice('/api/plan/'.length);
  try {
    if (act === 'draft') { planner.start(project, brief, { goal: body.goal, files: body.files, over: body.over || null }, c); return ok(); }
    if (act === 'own') { planner.start(project, brief, { own: body.text, files: body.files, over: body.over || null }, c); return ok(); }
    if (act === 'revise') { planner.revise(project, brief, { comment: body.comment || null, message: body.message || null, files: body.files }, c); return ok(); }
    if (act === 'edit') { planner.edit(project, brief, { answer: body.answer || null, order: body.order || null, remove: body.remove || null }, c); return ok(); }
    if (act === 'halt') { planner.stop(project.id); return ok(); }
    if (act === 'discard') { planner.discard(project.id); return ok(); }
    if (act === 'change') {
      const live = brief && brief.plan.find((o) => o.plan && o.title === (snapshot.projects.find((x) => x.id === project.id)?.plan?.title));
      if (!live) return sendJson(res, 409, { error: 'No plan is running in this project.' });
      planner.fromPlan(project, live);
      return ok();
    }
    if (act === 'start') {
      const d = planner.get(project.id);
      if (!d || !d.steps.length) return sendJson(res, 409, { error: 'There is no plan to start.' });
      if (d.busy) return sendJson(res, 409, { error: `${planner.busyWho(d.busy)} is still on the last change.` });
      if (d.questions.some((q) => q.answer == null)) return sendJson(res, 409, { error: 'Answer the open questions first.' });
      // New work from the Desk (body.alongside): a plan beside the one that
      // runs, in a session of its own when a running piece of work holds the
      // project's session.
      const alongside = body.alongside === true && d.mode !== 'change';
      // New work starts in its own worktree (docs/CHECKER.md section 7), in a session of its own there.
      const tree = alongside ? await workTree(project, body) : null;
      const snapP = snapshot.projects.find((x) => x.id === project.id);
      const fresh = alongside && !tree && heldByOtherWork(snapP);
      let title = d.written;
      if (!title) {
        const why = d.mode === 'change' || fresh || tree ? null : preflight(project, 'start');
        if (why) return sendJson(res, 409, { error: why });
        // No brief to keep the plan in: Ravenry starts it, and the answer says so.
        if (!file && d.mode !== 'change') ({ file, started } = briefToWrite(project));
        const w = planrun.writeStart(file, d, { alongside });
        title = w.title;
        d.written = title;
        console.log(`plans: ${d.mode === 'change' ? 'changed' : 'started'} "${title}" for ${project.name} in ${short(file)} (backup ${short(w.backup)})`);
      }
      wantTick = true;
      // The References go with the words, so the session reads them first.
      const refs = planrun.draftRefs(d);
      const text = d.mode === 'change' ? planrun.changedPrompt(project, file, title, refs) : planrun.startPrompt(project, file, title, refs);
      const r = tree ? await startWorkInWorktree(project, title, workTreePrompt(project, file, title, refs))
        : await deliverPlan(project, text, d.mode === 'change' ? 'note' : 'start', { fresh, work: d.mode === 'change' ? works.byPlan(project.id, title) : null, cardsFor: d.mode === 'change' ? null : { title } });
      // The plan is a piece of work now, with the session its words went to (and its worktree).
      let workId = null;
      try {
        const b = readBrief(file);
        const o = b && b.plan.find((x) => x.plan && x.title === title);
        if (o) workId = works.promote(project.id, file, o, { how: 'start', surfaceId: r.ok ? r.surfaceId || null : null });
        if (workId && r.ok && r.via === 'worktree') { works.setWorktree(workId, r.surfaceId); worktrees.tag(r.surfaceId, { work: workId }); }
      } catch (e) { console.error('works: promote:', e.message); }
      if (!r.ok) {
        // The plan is in the brief; Start again only delivers it.
        planner.markWritten(project.id, title);
        return sendJson(res, r.status || 500, { error: `The plan is in the brief, but it did not reach the session: ${r.error}${started ? ` ${started}` : ''}`, written: title, workId, ...(started ? { briefStarted: started } : {}) });
      }
      planner.discard(project.id);
      setTimeout(tick, 30);
      return sendJson(res, 200, { ok: true, title, workId, via: r.via, delivered: r.delivered || null, ...(r.worktree ? { worktree: { branch: r.worktree.branch, folder: r.worktree.folder } } : {}), ...opened(r), ...(started ? { briefStarted: started } : {}) });
    }
    // Confirm or reopen on a piece of work's own card (the Desk's gate card, its panel, its chat: body.work): its plan,
    // as /api/works/ finds it, which may run beside the project's own.
    if ((act === 'confirm' || act === 'reopen') && body.work != null) {
      const wid = String(body.work);
      const at = works.where(wid);
      const b = at && at.projectId === project.id ? readBrief(at.file) : null;
      const o = b && b.plan.find((x) => x.plan && works.idOf(at.file, x) === wid);
      if (!o) return sendJson(res, 404, { error: 'That piece of work is not in this project\'s brief.' });
      const view = (snapshot.works || []).find((w) => w.id === wid);
      if (!view || !view.gate || !view.gate.fileOnly) return sendJson(res, 409, { error: 'It is not waiting on a gate marked passed in the file.' });
      return await gateDecide(req, res, project, at.file, o.title, act, wid, body);
    }
    const snapPlan = snapshot.projects.find((x) => x.id === project.id)?.plan;
    if (!file || !snapPlan) return sendJson(res, 409, { error: 'No plan is running in this project.' });
    const by = req.mcPhone ? 'phone' : 'board';
    if (act === 'answer') {
      if (snapPlan.gate && snapPlan.gate.fileOnly) return sendJson(res, 409, { error: 'This gate was passed in the file, not by you: confirm it or reopen it first.' });
      const msg = planrun.writeAnswer(project, file, snapPlan.title, { choice: body.choice || null, text: body.text || null, by });
      talksAnswered(works.byPlan(project.id, snapPlan.title), snapPlan.gate, body);
      wantTick = true;
      const r = await deliverPlan(project, msg, 'answer', { work: works.byPlan(project.id, snapPlan.title), plan: { file, title: snapPlan.title }, said: body.choice || body.text || null });
      setTimeout(tick, 30);
      if (!r.ok) return sendJson(res, r.status || 500, { error: `Your answer is written in the brief, but it did not reach the session: ${r.error}` });
      return sendJson(res, 200, { ok: true, via: r.via, delivered: r.delivered || null, sent: body.choice || body.text, ...opened(r) });
    }
    // A gate the file alone passed (ticked, or taken out): the person
    // confirms it, or reopens it and the session is told to stop at it.
    if (act === 'confirm' || act === 'reopen') return await gateDecide(req, res, project, file, snapPlan.title, act, works.byPlan(project.id, snapPlan.title), body);
    if (act === 'pause' || act === 'stop' || act === 'resume') {
      const msg = planrun.writeState(project, file, snapPlan.title, act === 'pause' ? 'paused' : act === 'stop' ? 'stopped' : 'running');
      wantTick = true;
      const r = await deliverPlan(project, msg, act === 'resume' ? 'start' : 'note', { work: works.byPlan(project.id, snapPlan.title), plan: { file, title: snapPlan.title } });
      setTimeout(tick, 30);
      if (!r.ok) return sendJson(res, r.status || 500, { error: `The plan reads ${act === 'pause' ? 'paused' : act === 'stop' ? 'stopped' : 'running'} in the brief, but the session did not get the message: ${r.error}` });
      return sendJson(res, 200, { ok: true, via: r.via, ...opened(r) });
    }
    return sendJson(res, 404, { error: 'unknown' });
  } catch (e) { return fail(e); }
}

// ------------------------------------------------------------ workers on cards
// server/workers.mjs (docs/WORKERS.md, phase 3 step 1): a piece of work's
// worker on Claude Code's stream-json, started only by the person's
// `ravenry work start --stream <work>`; Open in terminal and Back to cards.
//   POST /api/workers/start     { work }: its id, or words of its title
//   POST /api/workers/takeover  { work } or { surfaceId }
//   POST /api/workers/handback  { work } or { surfaceId }
//   POST /api/workers/stop      { work } or { surfaceId }, and { text, paths } for Stop and say this (`paths`: files
//     the inbox route saved, typed after the words as Send types them)
async function workersWrite(req, res, p) {
  let body;
  // Stop and say this carries a message as the chat's Return does (SAY_MAX).
  try { body = JSON.parse((await readBody(req, p === '/api/workers/stop' ? SAY_BODY : 1e5, p === '/api/workers/stop' ? sayTooLong(Number(req.headers['content-length']) || 0) : undefined)).toString('utf8') || '{}'); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const b = body && typeof body === 'object' ? body : {};
  const act = p === '/api/workers/takeover' ? 'takeover' : p === '/api/workers/handback' ? 'handback' : p === '/api/workers/stop' ? 'stop' : null;
  try {
    if (p === '/api/workers/start') return await workerStart(res, b);
    if (!act) return sendJson(res, 404, { error: 'unknown' });
    const rec = b.work ? workers.byWork(String(b.work)) : b.surfaceId ? workers.byPane(String(b.surfaceId)) : null;
    if (!rec || rec.endedAt) return sendJson(res, 404, { error: 'That piece of work has no worker on cards.' });
    if (act === 'stop') {
      // What was added to the box goes with the words, as Return sends it (inboxPaths, withPaths).
      const files = b.paths == null ? { ok: true, paths: [] } : rec.project && findProject(rec.project) ? inboxPaths(rec.project, b.paths) : { ok: false, error: 'A file is not one this chat saved. Add it again.' };
      if (!files.ok) return sendJson(res, 400, { error: files.error });
      const words = typeof b.text === 'string' ? b.text.trim() : '';
      // Whole, or refused in words before the turn is stopped: never cut.
      if (Buffer.byteLength(words) > SAY_MAX) return sendJson(res, 413, { error: sayTooLong(Buffer.byteLength(words)) });
      const text = withPaths(words, files.paths) || null;
      const by = req.mcPhone ? 'phone' : 'desk';
      const r = await workers.stop(rec, { text, by });
      console.log(`workers: "${rec.title}": ${text ? 'Stop and say this' : 'Stop'} (${by})${r.ok ? '' : `, refused: ${r.error}`}`);
      if (r.ok && text && sessionnext.drop(rec.surfaceId)) console.log(`desk: ${rec.surfaceId}'s next step done with, the person wrote to it`);
      wantTick = true; setTimeout(tick, 30);
      return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? { ok: true, worker: rec.id, ...(r.idle ? { idle: true } : {}), ...(text ? { via: 'stream', sent: text } : {}) } : { error: r.error });
    }
    const r = act === 'takeover' ? await workers.takeover(rec) : await workers.handback(rec);
    console.log(`workers: "${rec.title}": ${act === 'takeover' ? 'Open in terminal' : 'Back to cards'} (${req.mcPhone ? 'phone' : 'board'})${r.ok ? '' : `, refused: ${r.error}`}`);
    wantTick = true; setTimeout(tick, 30);
    return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? { ok: true, worker: rec.id, ...(r.already ? { already: true } : {}) } : { error: r.error });
  } catch (e) { return sendJson(res, e.status || 500, { error: e.message || String(e) }); }
}

// The plan usage meter (server/planusage.mjs, the plan usage picture A): readings from the live workers' streams
// and the newest Codex rollout, each tick; Claude Code's own get_usage on its slow schedule while a client is open.
let usageProjects = [];
function planUsageCollect() {
  const recs = workers.list().filter((r) => workers.alive(r));
  const nameOf = (id) => { const p = usageProjects.find((x) => x.id === id); return (p && p.name) || null; };
  const projectOf = (cwd) => {
    if (!cwd) return null;
    const p = usageProjects.filter((x) => x.folder && (cwd === x.folder || cwd.startsWith(x.folder + '/'))).sort((a, b) => b.folder.length - a.folder.length)[0];
    return p ? p.name : null;
  };
  if (planUsage.collect({ workers: recs.map((r) => ({ assistant: r.assistant || 'claude', st: workers.statusOf(r), project: r.projectName || nameOf(r.project) || projectOf(r.cwd) })), projectOf })) wantTick = true;
}
function planUsageView(projects) {
  usageProjects = (projects || []).map((p) => ({ id: p.id, name: p.name, folder: p.folder || null }));
  const inUse = new Set((projects || []).flatMap((p) => (p.sessions || []).map((s) => s.assistant)).filter(Boolean));
  for (const r of workers.list()) if (workers.alive(r)) inUse.add(r.assistant || 'claude');
  try { return planUsage.view({ inUse: [...inUse] }); } catch (e) { console.error('usage:', e.message); return null; }
}
planUsage.start({ bin: () => workerClaude(), active: () => clients.size > 0, changed: () => { wantTick = true; setTimeout(tick, 30); } });

// The person's own claude for a worker: a test's stand-in, else the one their terminal finds (never a bundled one).
function workerClaude() {
  if (process.env.RAVENRY_WORKER_CLAUDE) return process.env.RAVENRY_WORKER_CLAUDE;
  return binpath.findIn('claude', { skip: (x) => /\/cmux-cli-shims(\/|$)/.test(x) }) || null;
}
// The person's own codex for a worker (phase 3 step 4): a test's stand-in, else the real one their terminal finds
// (the codexBin setting first; never cmux's shim, never a bundled one).
function workerCodex() {
  if (process.env.RAVENRY_WORKER_CODEX) return process.env.RAVENRY_WORKER_CODEX;
  if (process.env.TEST_RAVENRY === '1') return null;
  return codexexec.realBin((reg && reg.settings) || {}) || null;
}
// The person's own opencode and agy for a worker (phase 3 step 5): a test's stand-in, else the real one their terminal
// finds (never cmux's shim, never a bundled one).
function workerOther(assistant) {
  const env = { opencode: 'RAVENRY_WORKER_OPENCODE', antigravity: 'RAVENRY_WORKER_AGY' }[assistant];
  if (env && process.env[env]) return process.env[env];
  if (process.env.TEST_RAVENRY === '1') return null;
  const a = assistantsReg.get(assistant);
  return a && a.bin ? binpath.findIn(a.bin, { skip: (x) => /\/cmux-cli-shims(\/|$)/.test(x) }) || null : null;
}
const workerBin = (assistant) => (assistant === 'codex' ? workerCodex() : assistant === 'claude' ? workerClaude() : workerOther(assistant));
// Codex's models for a worker, as a board call picks them (server/codexexec.mjs): the configured one unless it is
// known refused, and the one to go on with when it is refused (the codexModel setting, else Codex's own default).
function workerCodexModels() {
  const settings = (reg && reg.settings) || {};
  const model = codexexec.startModel(settings);
  let fallback = settings.codexModel && codexexec.MODEL_RE.test(settings.codexModel) ? settings.codexModel : null;
  if (!fallback && !process.env.RAVENRY_WORKER_CODEX) { const bin = workerCodex(); fallback = bin ? codexexec.defaultModel(bin) : null; }
  return { model, fallback: fallback && fallback !== model ? fallback : null };
}

async function workerStart(res, b) {
  const want = String(b.work || '').trim();
  if (!want) return sendJson(res, 400, { error: 'Name the piece of work: its id, or words of its title.' });
  const open = (snapshot.works || []).filter((x) => x.state !== 'accepted');
  const said = (xs) => xs.map((x) => `"${x.title}" (${x.id})`).join(', ');
  let w = open.find((x) => x.id === want) || null;
  if (!w) {
    const low = want.toLowerCase();
    const m = open.filter((x) => String(x.title || '').toLowerCase().includes(low));
    if (m.length > 1) return sendJson(res, 409, { error: `${m.length} pieces of work match "${want}": ${said(m)}. Give its id.` });
    w = m[0] || null;
  }
  if (!w) return sendJson(res, 404, { error: `No open piece of work matches "${want}".${open.length ? ` Open: ${said(open)}.` : ' None is open.'}` });
  if ((w.sessions || []).some((x) => x.live && x.mine)) return sendJson(res, 409, { error: `"${w.title}" has a session running already. A worker on cards starts only for a piece of work with none.` });
  const at = works.where(w.id);
  const project = findProject((at && at.projectId) || w.project);
  if (!project) return sendJson(res, 404, { error: 'Its project is no longer on the board.' });
  if (project.machine) return sendJson(res, 409, { error: `It is on ${project.machine}: a worker on cards runs on this Mac only for now.` });
  const { file } = planBrief(project);
  const brief = file ? readBrief(file) : null;
  const o = brief && brief.plan.find((x) => x.plan && works.idOf(file, x) === w.id);
  if (!o) return sendJson(res, 409, { error: 'Its plan is no longer in the brief.' });
  // Its assistant: the one asked for, else the one the project would start (Claude Code or Codex), else Claude Code.
  const settingsNow = (reg && reg.settings) || {};
  const asked = typeof b.assistant === 'string' ? b.assistant : null;
  if (asked && !workers.CARD_ASSISTANTS.includes(asked)) return sendJson(res, 400, { error: `${asked} does not run on cards. It is ${workers.CARD_ASSISTANTS.join(' or ')}.` });
  const would = asst.continueChoice(settingsNow, project).kind;
  const assistant = asked || (workers.CARD_ASSISTANTS.includes(would) ? would : 'claude');
  const bin = workerBin(assistant);
  if (!bin) return sendJson(res, 409, { error: `${workers.NAMES[assistant]} is not installed on this Mac, so a worker on cards has nothing to run.` });
  // Where it works: its own worktree when it has one, else a new one as New work makes (docs/CHECKER.md section 7),
  // else the project's folder.
  let cwd = project.folder;
  let made = null;
  const own = works.ownWorktree(w.id);
  const ownFolder = own && (own.folder || (w.worktree && w.worktree.folder));
  if (ownFolder && fs.existsSync(ownFolder)) cwd = ownFolder;
  else {
    const tree = await workTree(project);
    if (tree) {
      made = await worktrees.create(project.folder, { name: o.title });
      if (!made.ok) return sendJson(res, made.status || 409, { error: made.error });
      cwd = made.cwd;
    }
  }
  if (talk.fromTalk(o)) planrun.writeTalkStart(file, o.title);
  const refs = o.refs || [];
  const prompt = made ? `${workTreePrompt(project, file, o.title, refs)} ${sessionstart.worktreeNote({ branch: made.branch, folder: made.folder, brief: registry.briefPath(project) })}`
    : ownFolder && cwd === ownFolder ? workTreePrompt(project, file, o.title, refs) : planrun.startPrompt(project, file, o.title, refs);
  const PATH = assistantPath(path.basename(bin)) || assistantPath(assistant);
  const r = await workers.start({ work: w.id, project: project.id, projectName: project.name, title: o.title, cwd, prompt, bin, env: PATH ? { PATH } : null, assistant });
  if (!r.ok) { if (made) await worktrees.removeTree(made, { force: true }); return sendJson(res, r.status || 500, { error: r.error }); }
  works.attach(w.id, { surfaceId: r.surfaceId, sessionId: r.session, how: 'start' });
  if (made) {
    worktrees.remember(made, { surfaceId: r.surfaceId, pane: r.pane, projectId: project.id });
    works.setWorktree(w.id, r.surfaceId);
    worktrees.tag(r.surfaceId, { work: w.id });
  }
  console.log(`workers: "${o.title}" in ${project.name} starts on cards in pane ${r.pane}, ${workers.NAMES[assistant]}${made ? `, in its own worktree ${made.folder}` : ''}`);
  wantTick = true; setTimeout(tick, 30);
  return sendJson(res, 200, { ok: true, worker: r.id, work: w.id, title: o.title, project: project.name, pane: r.pane, surfaceId: r.surfaceId, session: r.session, assistant, cwd });
}

// ------------------------------------------------------------ the checker
// server/checker.mjs (docs/CHECKER.md step 3): its ways into the board, and
// its turn beside each tick.
checker.init({
  openPane: (o) => rdOpenTab(o),
  closePane: (sf) => rdClose(sf),
  ravenrydBin: () => term.ravenryBin(),
  claudeBin: () => process.env.RAVENRY_CHECKER_CLAUDE || cfg().claudeBin || 'claude',
  binOf: (k) => checkerRunners.binOf(k, { claudeBin: process.env.RAVENRY_CHECKER_CLAUDE || cfg().claudeBin || 'claude' }),
  hubUrl: () => `http://127.0.0.1:${PORT}`,
  onChange: () => { wantTick = true; setTimeout(tick, 30); },
  attach: (id, x) => works.attach(id, x),
  // One line typed into the worker's live session (the composer's way in).
  tell: (id, text) => tellWorker(id, text),
});
// Workers on cards (server/workers.mjs, docs/WORKERS.md step 1): their panes, labels, alerts.
workers.init({
  openPane: (o) => rdOpenTab(o),
  closePane: (sf) => rdClose(sf),
  claudeBin: () => workerClaude(),
  binOf: (assistant) => workerBin(assistant),
  codexModels: () => workerCodexModels(),
  // A worker started again in a new pane (its runner had died): its piece of work and its worktree follow it.
  moved: (rec, old) => {
    works.attach(rec.work, { surfaceId: rec.surfaceId, sessionId: rec.session, how: 'resume' });
    const wt = old ? worktrees.bySurface(old) : null;
    if (wt) worktrees.tag(old, { pane: rec.pane });
  },
  labelPane: async (sf, labels) => paneRequest(sf, 'pane.update', { labels }),
  // A worker the Mac ended (a reboot, a logout) goes on once a ravenryd started after it answers.
  daemonSince: () => localDaemonSince(),
  // Each turn it ends on cards: the hand-off at the context line, as a Stop hook would ask it in a terminal.
  turnEnded: (rec, st) => {
    workerTurnEnded(rec, st).catch((e) => console.error('hand-off: on cards:', e.message));
    // Its plan's numbers read again soon after (Claude Code's get_usage, server/planusage.mjs).
    if ((rec.assistant || 'claude') === 'claude') planUsage.afterTurn();
  },
  onChange: () => { wantTick = true; setTimeout(tick, 30); },
  // A worker's request alerts as a card that opened does: the phone, the Mac's notification, the app's alert with its answers.
  alert: (cp, rec) => {
    if (!cp) return;
    // Its question with previews: the pick's pictures kept as a ravenry pick's are (from this Mac's files).
    if (cp.kind === 'pick') keepPick(cp, { machine: null, daemon: checkpoints.HUB_HELD });
    const tab = cp.pane ? term.tabIdFor('ravenry', cp.pane) : null;
    const p = (tab && snapshot && snapshot.projects ? snapshot.projects.find((x) => x.sessions.some((y) => y.surfaceId === tab)) : null) || (rec && rec.project ? (snapshot.projects || []).find((x) => x.id === rec.project) || findProject(rec.project) : null);
    alerts.checkpointAlert(cp, { project: p || null, machine: null, boardUrl: boardUrl() });
  },
});
// A pane whose worker runs on cards: its Stop hook never asks for the hand-off (workerTurnEnded sends it).
skipHandoffFor((pane) => { const w = workers.byPane(pane); const st = w ? workers.statusOf(w) : null; return !!(st && st.drive === 'cards' && workers.alive(w, st)); });
sendback.init({
  tell: (id, text) => tellWorker(id, text),
  headOf: (w) => proofs.headOf(workFolder(w)),
  onChange: () => { wantTick = true; setTimeout(tick, 30); },
});

// ------------------------------------------------------------ Talk
// server/talk.mjs (docs/TALK.md): the lead's turns, its notes, the person's
// word on what came out. The lead runs as the hub's child, marked so that
// ravenryd peer never takes it for the person.
const talkClaude = () => process.env.RAVENRY_TALK_CLAUDE || cfg().claudeBin || 'claude';
let talkSeen = { at: 0, value: null };
function talkInstalled() {
  if (talkSeen.value && Date.now() - talkSeen.at < 30000) return talkSeen.value;
  talkSeen = { at: Date.now(), value: talkRunners.installed({ claudeBin: talkClaude() }) };
  return talkSeen.value;
}
talk.init({
  binOf: (k) => talkRunners.binOf(k, { claudeBin: talkClaude() }),
  installed: talkInstalled,
  ravenryd: () => term.ravenryBin(),
  hubUrl: () => `http://127.0.0.1:${PORT}`,
  onChange: () => { wantTick = true; setTimeout(tick, 30); },
  // A conversation changed (its rev), or was deleted: an open one is read again (hub/docs/TALKS.md).
  onThread: (id, rev) => broadcast('talks', rev == null ? { id, rev: 0, deleted: true } : { id, rev }),
  deskText: talkDeskText,
  // The lead never writes into a project, its worktrees or Ravenry's data (its own folder aside).
  // (worktrees.folders() gives { folder, projectId }: each one's folder. Its objects here made every say fail with a 500
  // once a worktree was open, which new work in its own worktree made the usual case.)
  denyDirs: () => [...((reg && reg.projects) || []).map((p) => p.folder), ...worktrees.folders().map((x) => x.folder)].filter((f) => typeof f === 'string' && path.isAbsolute(f)),
  sandboxProfile: (o) => checker.sandboxProfile(o),
  projectIdOf: (v) => projectIdOf(v),
  createWork: talkCreateWork,
  startWork: talkStartWork,
  takeWork: talkTakeWork,
  restoreWork: talkRestoreWork,
  moveWork: talkMoveWork,
  makeProject: talkMakeProject,
  projectsRoot: () => short(cfg().projectsRoot),
  // Every model the board's sessions name: Claude Code's aliases said with their version ("Fable 5.2").
  seenModels: () => (snapshot.projects || []).flatMap((p) => (p.sessions || []).map((x) => x.model || x.modelName)).filter(Boolean),
  saveDecision: async ({ text, projectId }) => {
    const r = decisions.add({ quote: text, projectId, by: 'person' });
    if (!r.ok) { const e = new Error(r.error); e.status = r.status; throw e; }
    broadcast('decision', { type: 'saved', decision: decisions.view(r.entry) });
    return { id: r.entry.id };
  },
});

// ------------------------------------------------------------ conversations
// server/talks.mjs (hub/docs/TALKS.md): one box, from a first thought to a plan to the work, on Talk's engine.
talks.init({
  project: (id) => findProject(id),
  rules: (project) => planner.collectRules(cfg(), project),
  decisions: (id) => { try { return decisions.promptBlock(id) || ''; } catch { return ''; } },
  checkProject: (o) => { const c = checkQuietProject(o); return { name: c.typed, folder: short(c.folder) }; },
  makeProject: async (o) => { const r = await makeQuietProject(o); console.log(`talks: made ${r.id} in ${r.folder} with its brief ${r.brief}`); return r; },
  startWork: talksStartWork,
  swapWork: talksSwapWork,
  tellWork: talksTellWork,
  stopWork: async (t) => {
    const rec = workers.byWork(t.work.id);
    return rec ? workers.stop(rec, { by: 'talks' }) : { ok: false, status: 409, error: 'Nothing runs there now.' };
  },
  works: () => (snapshot.works || []).map((w) => ({ ...w, planSteps: talksSteps(w) })),
  cards: () => snapshot.checkpoints || [],
  projectsRoot: () => short(cfg().projectsRoot),
  planFile: (id) => { const p = findProject(id); return p && p.folder ? registry.briefPath(p) : null; },
});

// A question of a conversation's work answered on its card, its plan's or one its agent asked with ravenry: said in the
// conversation as one line. A worker's own requests are in its trace already, and a secret's value is never kept.
function talksAnswered(work, gate, { choice, text }) {
  const plain = (x) => String(x && x.text ? x.text : x);
  try { if (work && gate) talks.answered(work, { question: gate.question || gate.short, answer: String(choice || text || ''), choices: (gate.choices || []).map(plain) }); } catch (e) { console.error('talks:', e.message); }
}
function talksCardAnswered(cp) {
  try {
    const w = cp && cp.daemon !== checkpoints.HUB_HELD && (snapshot.works || []).find((x) => (x.calls || []).includes(cp.id));
    if (!w || !['ask', 'pick', 'approve', 'secret'].includes(cp.kind)) return;
    const a = cp.answer || {};
    const words = cpWords(cp).words || {};
    const answer = cp.kind === 'secret' ? null : cp.state === 'declined' || a.declined ? `No${a.reason || cp.reason ? `: ${a.reason || cp.reason}` : ''}` : cp.kind === 'approve' ? 'Yes' : a.option != null ? String(a.option) : a.pick ? String(a.pick.label || '') + (a.pick.note ? `: ${a.pick.note}` : '') : String(a.text || '');
    talks.answered(w.id, { question: words.head || words.title || cp.title, answer, choices: cp.options || (cp.variants || []).map((v) => v && v.label) });
  } catch (e) { console.error('talks:', e.message); }
}

// A running plan's steps in a conversation's words (hub/docs/TALKS.md: open, now, done, skipped, waiting).
function talksSteps(w) {
  const say = { done: 'done', skip: 'skipped', you: 'waiting', now: 'now' };
  return works.stepsOf(w.id).map((s) => ({ n: s.n, kind: s.kind, text: s.text, detail: s.note || '', arms: (s.arms || []).map((a) => ({ if: a.cond, then: a.then })), choices: s.choices || [], rule: s.rule || null, state: say[s.state] || 'open' }));
}

// Start of a conversation (the person's alone): its plan into the project's brief as New work writes one (planrun
// writeStart, beside what runs), then a worker on it with the conversation's own agent and model, in a worktree of its
// own when the project can have one. `session`: the conversation's own, opened again there (workers.mjs start
// `resume`); `carry`: the conversation in words, for an agent whose session cannot. Nothing is left behind by a start
// that failed: the plan leaves the brief again, so Start can be pressed again.
async function talksStartWork(t, d, { session = null, carry = null } = {}) {
  const project = findProject(t.project.id);
  if (!project) return { ok: false, status: 404, error: 'Its project is no longer there.' };
  if (project.machine) return { ok: false, status: 409, error: `${project.name} is on ${project.machine}. Work started here runs on this Mac only, for now.` };
  const assistant = t.lead.assistant;
  const bin = workerBin(assistant);
  if (!bin) return { ok: false, status: 409, error: `${workers.NAMES[assistant] || assistant} is not on this Mac.` };
  let { file } = planBrief(project);
  if (!file) ({ file } = briefToWrite(project));
  const tree = await workTree(project);
  const w = planrun.writeStart(file, d, { alongside: true });
  let made = null;
  const undo = async (r) => {
    if (made) await worktrees.removeTree(made, { force: true }).catch(() => null);
    try { planrun.writeTakeBack(file, w.title); } catch (e) { console.error('talks: taking the plan back:', e.message); }
    wantTick = true; setTimeout(tick, 30);
    return { ok: false, status: r.status || 500, error: r.error };
  };
  try {
    if (tree) {
      made = await worktrees.create(project.folder, { name: w.title });
      if (!made.ok) { const r = made; made = null; return await undo(r); }
    }
    const cwd = made ? made.cwd : project.folder;
    const words = [
      `I pressed Start on your plan. From now on you may change files and run commands in ${cwd}: what you were told about only reading, and about the ravenry block, no longer holds.`,
      'First read CLAUDE.md or AGENTS.md there if there is one, and follow it.',
      // Each of these otherwise asks the person for a command (the pass with a real agent, 2027-01-02).
      `Your plan is in one place, ${file}, and nowhere else: open it there, never look for it.`,
      'You are in that folder already: run commands there as they are, with no cd. Open and change files, the plan too, with your own reading and editing tools rather than a shell command, and commit with a plain git add and git commit -m, its message on one line.',
      'I read what you write here as a conversation: a few plain sentences, in the words of our talk. The names of the machinery (the brief or BRIEF.md, gates, worktrees, commits) stay out of it, and a question to me is written once, not also in your message.',
      made ? workTreePrompt(project, file, w.title, []) : planrun.startPrompt(project, file, w.title, []),
      ...(made ? [sessionstart.worktreeNote({ branch: made.branch, folder: made.folder, brief: registry.briefPath(project) })] : []),
    ].join(' ');
    const b = readBrief(file);
    const o = b && b.plan.find((x) => x.plan && x.title === w.title);
    if (!o) return await undo({ error: 'Its plan could not be kept in the project.' });
    const workId = works.promote(project.id, file, o, { how: 'start' });
    const PATH = assistantPath(path.basename(bin)) || assistantPath(assistant);
    const r = await workers.start({ work: workId, project: project.id, projectName: project.name, title: w.title, cwd, prompt: words, bin, env: PATH ? { PATH } : null, assistant, model: t.lead.model || null, resume: session, carry, rules: startedRules({ assistant, plan: file, copy: made ? made.folder : null }) });
    if (!r.ok) { works.remove(workId); return await undo(r); }
    works.attach(workId, { surfaceId: r.surfaceId, sessionId: r.session, how: 'start' });
    if (made) {
      worktrees.remember(made, { surfaceId: r.surfaceId, pane: r.pane, projectId: project.id });
      works.setWorktree(workId, r.surfaceId);
      worktrees.tag(r.surfaceId, { work: workId });
    }
    wantTick = true; setTimeout(tick, 30);
    return { ok: true, work: workId, title: w.title, surfaceId: r.surfaceId, folder: cwd, branch: made ? made.branch : null };
  } catch (e) { return undo({ status: e.status, error: e.message }); }
}

/** The copy made for a worker's task, or null when it works in the project's own folder. */
function ownCopy(rec) {
  const w = rec && worktrees.load().find((x) => x.folder && inside(realOr(rec.cwd), realOr(x.folder)));
  return (w && w.folder) || null;
}

// The work goes on with another agent or model (or its worker is over): a new worker in the same folder, the one
// before it ended first. The same agent opens its own session again; another reads the conversation first.
async function talksSwapWork(t, { text, carry }) {
  const project = findProject(t.project.id);
  const at = works.where(t.work.id);
  if (!project || !at) return { ok: false, status: 409, error: 'Its plan is no longer in the project.' };
  const assistant = t.lead.assistant;
  const bin = workerBin(assistant);
  if (!bin) return { ok: false, status: 409, error: `${workers.NAMES[assistant] || assistant} is not on this Mac.` };
  const old = workers.list().filter((x) => x.work === t.work.id).pop() || null;
  const cwd = (old && old.cwd) || t.work.folder || project.folder;
  if (!fs.existsSync(cwd)) return { ok: false, status: 409, error: 'The folder it worked in is no longer there.' };
  const same = old && (old.assistant || 'claude') === assistant;
  const session = same ? old.session || (workers.statusOf(old) || {}).session || null : null;
  if (old && workers.alive(old)) {
    await workers.end(old, 'the person chose who goes on');
    for (let i = 0; i < 50 && workers.alive(old); i++) await new Promise((r) => setTimeout(r, 100));
  }
  const PATH = assistantPath(path.basename(bin)) || assistantPath(assistant);
  const prompt = session ? text : planrun.withRules({ ...project, folder: null }, at.file, at.title, text);
  const r = await workers.start({ work: t.work.id, project: project.id, projectName: project.name, title: at.title, cwd, prompt, bin, env: PATH ? { PATH } : null, assistant, model: t.lead.model || null, resume: session, carry, rules: startedRules({ assistant, plan: at.file, copy: ownCopy(old) }), replaces: old ? old.id : null });
  if (!r.ok) return r;
  works.attach(t.work.id, { surfaceId: r.surfaceId, sessionId: r.session, how: 'resume' });
  const wt = old && worktrees.bySurface(old.surfaceId);
  if (wt) worktrees.tag(old.surfaceId, { pane: r.pane });
  wantTick = true; setTimeout(tick, 30);
  return { ok: true, surfaceId: r.surfaceId };
}

// The person's words to the work of a conversation: through its worker, started again first when it is over.
async function talksTellWork(t, text) {
  const r = await workers.deliverToWork(t.work.id, text, { by: 'talks', kind: 'person' });
  if (r) return r;
  const rec = workers.byWork(t.work.id);
  if (rec && workers.alive(rec)) return { ok: false, status: 409, error: 'Its terminal is open: type there, or give it back first.' };
  return talksSwapWork(t, { text, carry: null });
}

// A conversation's routes (hub/docs/TALKS.md "Writing"): each the person's alone (server/person.mjs).
const TALKS_ACTS = {
  '/api/talks/new': talks.create, '/api/talks/say': talks.say, '/api/talks/stop': talks.stop, '/api/talks/agent': talks.setAgent,
  '/api/talks/name': talks.rename, '/api/talks/move': talks.move, '/api/talks/plan': talks.editPlan, '/api/talks/start': talks.start, '/api/talks/item': talks.item,
};
async function talksWrite(req, res, p) {
  const act = p.slice('/api/talks/'.length);
  let b;
  try { b = await jsonBody(req, act === 'new' || act === 'say' ? 2 * talk.MAX_SAY + 64 * 1024 : 1e5); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  if (!b || typeof b !== 'object') b = {};
  try {
    if (p === '/api/talks/delete') return sendJson(res, 200, talks.remove(b));
    if (!Object.hasOwn(TALKS_ACTS, p)) return sendJson(res, 404, { error: 'unknown' });
    const r = await TALKS_ACTS[p](b);
    wantTick = true; setTimeout(tick, 30);
    return sendJson(res, 200, { ok: true, talk: r });
  } catch (e) {
    if (!e.status) console.error(`talks: ${act}:`, e.stack || e.message);
    return sendJson(res, e.status || 500, { error: e.message || String(e), ...(e.code ? { code: e.code } : {}), ...(e.project ? { project: e.project } : {}), ...(e.folder ? { folder: e.folder } : {}) });
  }
}
function talksRead(res, p, url) {
  try {
    const q = (k) => url.searchParams.get(k);
    if (p === '/api/talks') return sendJson(res, 200, { ok: true, rows: talks.rows(), ...talks.home() });
    if (p === '/api/talks/one') return sendJson(res, 200, { ok: true, talk: talks.view(q('id')) });
    const f = talks.picture(q('id'), q('message'), q('n'));
    const d = fs.readFileSync(f);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Content-Length': d.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" });
    return res.end(d);
  } catch (e) { return sendJson(res, e.code === 'ENOENT' ? 404 : e.status || 500, { error: e.code === 'ENOENT' ? 'That picture is no longer there.' : e.message }); }
}

// The Desk as the lead reads it (`ravenry talk desk`, and its first turn): each
// piece of work not accepted, its state, its line and its model; the projects.
function talkDeskText() {
  const ws = (snapshot.works || []).filter((w) => w.state !== 'accepted');
  const lines = ws.map((w) => `- ${w.projectName}: "${w.title}", ${w.state}${w.line ? `: ${w.line}` : ''}${w.model && w.model.name ? ` (${w.model.name})` : ''}${w.total ? `, ${(w.tally || w).proven} of ${w.total} done-when checks proven${w.tally && w.tally.ticked ? `, ${w.tally.ticked} ticked by the worker` : ''}` : w.fromTalk ? ', no done-when yet' : ''}`);
  // Each with its folder: where the lead looks for files (never the whole home folder).
  const names = ((reg && reg.projects) || []).filter((p) => !p.hidden).map((p) => `${p.name}${p.machine ? ` (on ${p.machine})` : p.folder ? ` (${homes.sayFolder(p.folder, null)})` : ''}`);
  // Work noted in Talk that nobody started, with its item, so the lead can move one noted in the wrong project.
  const notes = talk.workNotes().map((n) => `- ${n.id}: ${n.projectName}, "${n.title}"`);
  // Work written for a project that does not exist yet: the person's Make the project records it.
  const waiting = talk.waitingNotes().map((n) => `- ${n.id}: "${n.title}", for a new project named ${n.name}`);
  return [lines.length ? 'Pieces of work:' : 'No piece of work is open.', ...lines, ...(notes.length ? ['Work noted in Talk, not started (ravenry talk note move ITEM --project NAME moves one):', ...notes] : []), ...(waiting.length ? ['Work written in Talk, waiting for the person to make its project:', ...waiting] : []), names.length ? `Projects: ${names.join(', ')}.` : 'No projects yet.'].join('\n');
}

// A piece of work from a talk: a plan in the project's brief with one Do step and no done-when, not started
// (planfmt.mjs TALK_LINE), promoted as `talk`.
async function talkCreateWork({ project, title, text, model }) {
  const err = (status, m) => { const e = new Error(m); e.status = status; return e; };
  const names = () => ((reg && reg.projects) || []).filter((p) => !p.hidden).map((p) => p.name).join(', ');
  if (!project) throw err(400, `Say which project it is for: ravenry talk note work --project NAME "...". The projects: ${names()}.`);
  const id = projectIdOf(project);
  const pr = id ? findProject(id) : null;
  if (!pr) throw err(404, `No project called ${project}. The projects: ${names()}. If it needs a project of its own, note it with --new-project NAME in place of --project: the person makes the project with one tap.`);
  const { file, started } = briefToWrite(pr);
  const short = title || (text.length > 60 ? text.slice(0, 60).replace(/\s+\S*$/, '') : text).replace(/[.:;,]+$/, '');
  const w = planrun.writeStart(file, { mode: 'talk', title: short, goal: text, refs: [], steps: [{ kind: 'do', text }], talkModel: model }, { alongside: true });
  const b = readBrief(file);
  const o = b && b.plan.find((x) => x.plan && x.title === w.title);
  if (!o) throw err(500, 'The plan was written, but the brief does not read it back.');
  gates.thawChecks(file, o);
  const workId = works.promote(pr.id, file, o, { how: 'talk' });
  console.log(`talk: a piece of work in ${pr.name}, "${w.title}", no done-when yet (backup ${short_(w.backup)})`);
  wantTick = true; setTimeout(tick, 30);
  return { id: workId, project: pr.id, projectName: pr.name, title: w.title, ...(started ? { briefStarted: started } : {}) };
}
const short_ = (f) => (f ? short(f) : 'none');

// A piece of work a talk made, nobody started, out of its project (Strike in Talk, or a move): its plan taken out of
// the brief whole (planrun writeTakeTalk, a backup first) and its record out of works.json. A started one is refused
// (409, e.started). { project, projectName, block }: block null when the brief no longer had its plan.
function talkTakeWork(wk) {
  const err = (status, m, started = false) => { const e = new Error(m); e.status = status; if (started) e.started = true; return e; };
  const rec = works.get(wk.id);
  const at = works.where(wk.id);
  const title = (rec && rec.title) || (at && at.title) || wk.title;
  if (rec && (rec.sessions || []).length) throw err(409, `"${title}" is started, so it stays where it is.`, true);
  const project = findProject((at && at.projectId) || (rec && rec.project) || wk.project);
  const file = (rec && rec.file) || (project ? planBrief(project).file : null);
  let block = null;
  if (file && fs.existsSync(file)) {
    const r = planrun.writeTakeTalk(file, title);
    block = r.block;
    if (block) console.log(`talk: "${title}" taken out of ${project ? project.name : file}'s brief (backup ${short_(r.backup)})`);
  }
  works.remove(wk.id);
  wantTick = true; setTimeout(tick, 30);
  return { project: project ? project.id : wk.project, projectName: project ? project.name : wk.projectName, block };
}

// A plan talkTakeWork took out goes into a project's brief again (Bring it back: its own; a move: the one named),
// the brief started first when the project has none. The same piece of work as New work's, promoted as `talk`.
function talkPutWork(projectWanted, block, log) {
  const err = (status, m) => { const e = new Error(m); e.status = status; return e; };
  const names = () => ((reg && reg.projects) || []).filter((p) => !p.hidden).map((p) => p.name).join(', ');
  const id = projectIdOf(projectWanted);
  const pr = id ? findProject(id) : null;
  if (!pr) throw err(404, `No project called ${projectWanted}. The projects: ${names()}.`);
  const { file, started } = briefToWrite(pr);
  const w = planrun.writePutTalk(file, block, { log });
  const b = readBrief(file);
  const o = b && b.plan.find((x) => x.plan && x.title === w.title);
  if (!o) throw err(500, 'The plan was written, but the brief does not read it back.');
  gates.thawChecks(file, o);
  const workId = works.promote(pr.id, file, o, { how: 'talk' });
  console.log(`talk: "${w.title}" put in ${pr.name}'s brief, not started (backup ${short_(w.backup)})`);
  wantTick = true; setTimeout(tick, 30);
  return { id: workId, project: pr.id, projectName: pr.name, title: w.title, ...(started ? { briefStarted: started } : {}) };
}

// `ravenry talk note move`: a piece of work nobody started goes to the project named, the same plan, its Log saying
// where from. When the other project cannot take it, it goes back where it was.
function talkMoveWork(wk, projectWanted) {
  const err = (status, m) => { const e = new Error(m); e.status = status; return e; };
  const names = () => ((reg && reg.projects) || []).filter((p) => !p.hidden).map((p) => p.name).join(', ');
  if (!projectWanted) throw err(400, `Say which project it goes to: ravenry talk note move ITEM --project NAME. The projects: ${names()}.`);
  const id = projectIdOf(projectWanted);
  const to = id ? findProject(id) : null;
  if (!to) throw err(404, `No project called ${projectWanted}. The projects: ${names()}.`);
  const now = works.where(wk.id) || works.get(wk.id);
  if (((now && (now.projectId || now.project)) || wk.project) === to.id) throw err(409, `It is in ${to.name} already.`);
  const from = talkTakeWork(wk);
  if (!from.block) throw err(409, `Its plan is no longer in ${from.projectName}'s brief, so there is nothing to move. Note it again in ${to.name}.`);
  try {
    return { ...talkPutWork(to.id, from.block, `Moved here from ${from.projectName} in Talk`), from: from.projectName };
  } catch (e) {
    try { talkPutWork(from.project, from.block, null); } catch (e2) { console.error('talk: putting it back:', e2.message); }
    throw e;
  }
}

// A project made with nothing opened (create.createProject, open: false: the folder, its brief, the registry entry; no
// session starts): Talk's Make the project and New work's New project... both make theirs here. The folder is a new one
// named after the project right under the projects root, or under `parentFolder` (New work's Change, as New project's
// Change for this one, checked as an existing folder is). Refused in words, nothing made: no name; a name that is a
// project already (`code: 'project'`, with that project); a folder there with files in it (`code: 'exists'`, its slug;
// an empty one is used, as New project uses it). `listAs`: the name it is listed under, when not the name typed (none
// of its callers now: Talk lists the name typed too, since 2026-12-13).
async function makeQuietProject({ name, goal, parentFolder = null, listAs = null, label = null, rules: wanted = [] }) {
  const { typed, root, elsewhere, err } = checkQuietProject({ name, parentFolder });
  const r = await create.createProject({ name: typed, listAs: listAs || undefined, goal, kindText: label || undefined, stage: 'Start', parentFolder: elsewhere ? root : undefined }, { cfg: cfg(), settings: (reg && reg.settings) || {}, reserve: () => () => {}, open: false });
  if (r.reg) afterRegistry(r.reg);
  if (!r.ok) throw err(r.status || 500, r.error || 'The project was not made.', r.code ? { code: r.code } : {});
  const p = (r.reg && r.reg.projects || []).find((x) => x.id === r.id);
  // What its agents should always or never do, as the Rules page writes one: a line each in its CLAUDE.md.
  for (const text of wanted) {
    try { deskpages.addRule({ text, file: path.join(r.folderAbs, 'CLAUDE.md'), tag: typed, cfg: cfg() }); } catch (e) { console.error(`project: a rule of ${r.id} was not written:`, e.message); }
  }
  return { id: r.id, name: (p && p.name) || listAs || typed, folder: r.folder, folderAbs: r.folderAbs, brief: r.brief };
}
// Those refusals, nothing made: a conversation says them when a new project is chosen, long before its Start makes it.
function checkQuietProject({ name, parentFolder = null }) {
  const err = (status, m, extra = {}) => { const e = new Error(m); e.status = status; Object.assign(e, extra); return e; };
  const typed = String(name || '').replace(/\s+/g, ' ').trim();
  if (!typed) throw err(400, 'Give the project a name first.');
  if (typed.length > 80) throw err(400, 'Keep the name under 80 characters.');
  let root = cfg().projectsRoot;
  const elsewhere = parentFolder != null && String(parentFolder).trim() !== '';
  if (elsewhere) {
    const chk = create.checkExistingFolder(parentFolder);
    if (!chk.ok) throw err(400, chk.error);
    root = chk.folder;
  } else if (!root || !path.isAbsolute(root)) throw err(409, 'Ravenry does not know where new projects go: set the projects folder in Settings.');
  const slug = registry.slug(typed);
  const folder = path.join(root, slug);
  if (path.dirname(path.resolve(folder)) !== path.resolve(root) || slug.startsWith('.')) throw err(400, `${typed} would not be a folder in ${short(root)}. Give it another name.`);
  const real = (x) => { try { return fs.realpathSync(x); } catch { return path.resolve(x); } };
  const all = ((registry.load() || reg || {}).projects || []).filter((p) => !p.hidden);
  const same = all.find((p) => (p.folder && real(p.folder) === real(folder)) || p.id === slug || String(p.name || '').toLowerCase() === typed.toLowerCase() || String(p.name || '').toLowerCase() === slug);
  if (same) throw err(409, `${same.name} is a project already${same.folder ? `, in ${short(same.folder)}` : ''}. Record the work in it, or give the new one another name.`, { code: 'project', project: { id: same.id, name: same.name } });
  let full = false;
  try { full = !fs.statSync(folder).isDirectory() || fs.readdirSync(folder).some((f) => f !== '.DS_Store'); } catch { /* not there: made */ }
  if (full) throw err(409, `${short(folder)} is there already. Give the project another name.`, { code: 'exists', folder: short(folder), slug });
  return { typed, root, elsewhere, slug, folder, err };
}

// Make the project (Talk, the person's tap, docs/TALK.md): made as makeQuietProject makes one, right under the projects
// root, listed under the name typed as New work and New project list theirs (2026-12-13: "episode-tutor made in" read
// as the folder, not the project), then the piece of work the talk wrote recorded in it as any Work note is
// (talkCreateWork: its brief through ensureBrief), not started. The group's other pieces of work follow through
// talkCreateWork (talk.mjs makeProject).
async function talkMakeProject({ name, title, text, model }) {
  const r = await makeQuietProject({ name, goal: text });
  console.log(`talk: made ${r.id} in ${r.folder} with its brief ${r.brief}`);
  const work = await talkCreateWork({ project: r.id, title, text, model });
  return { project: r.id, projectName: work.projectName, folder: r.folder, brief: r.brief, work };
}

// Bring it back on a struck piece of work that strike took out: its plan into its project's brief again.
function talkRestoreWork(taken) {
  return talkPutWork(taken.project, taken.block, 'Brought back in Talk');
}

// Start it (docs/TALK.md): a piece of work a talk made starts as New work starts a plan (planWrite 'start'): in a
// worktree of its own, a new session there (docs/CHECKER.md section 7); a project that cannot have one keeps
// today's way, its words to the project's session at rest, or to a new session when another running piece of work
// holds that one (deliverPlan). The session joins the work.
async function talkStartWork(wk) {
  const err = (status, m) => { const e = new Error(m); e.status = status; return e; };
  const at = works.where(wk.id);
  const project = findProject((at && at.projectId) || wk.project);
  if (!project) throw err(404, 'Its project is no longer on the board.');
  const { file } = planBrief(project);
  const b = file ? readBrief(file) : null;
  const o = b && b.plan.find((x) => x.plan && works.idOf(file, x) === wk.id);
  if (!o) throw err(409, 'Its plan is no longer in the brief.');
  if (!talk.fromTalk(o)) throw err(409, 'It is started already.');
  const tree = await workTree(project);
  const snapP = snapshot.projects.find((x) => x.id === project.id);
  const fresh = !tree && heldByOtherWork(snapP, wk.id);
  if (!fresh && !tree) { const why = preflight(project, 'start'); if (why) throw err(409, why); }
  const w = planrun.writeTalkStart(file, o.title);
  wantTick = true;
  const r = tree ? await startWorkInWorktree(project, o.title, workTreePrompt(project, file, o.title, o.refs || []))
    : await deliverPlan(project, planrun.startPrompt(project, file, o.title, o.refs || []), 'start', { fresh, work: wk.id, kind: 'talk', cardsFor: { title: o.title } });
  if (!r.ok) throw err(r.status || 500, `It is marked started in the brief, but it did not reach a session: ${r.error}`);
  if (r.surfaceId) works.attach(wk.id, { surfaceId: r.surfaceId, sessionId: null, how: 'start' });
  if (r.via === 'worktree') { works.setWorktree(wk.id, r.surfaceId); worktrees.tag(r.surfaceId, { work: wk.id }); }
  console.log(`talk: started "${o.title}" in ${project.name} through ${r.via} (backup ${short_(w.backup)})`);
  setTimeout(tick, 30);
  return { via: r.via, surfaceId: r.surfaceId || null, ...(r.worktree ? { worktree: { branch: r.worktree.branch, folder: r.worktree.folder } } : {}) };
}

// Who is on what (docs/TALK.md section 5): besides the lead, each piece of work moving now with its model, and
// the checker while it runs.
function talkWho(list, settings) {
  const out = [];
  for (const w of list || []) {
    if (!['moving', 'checking', 'back'].includes(w.state)) continue;
    const live = (w.sessions || []).some((x) => x.live && x.mine);
    if (!live) continue;
    const m = w.model && (w.model.name || w.model.short);
    out.push({ what: 'work', work: w.id, project: w.projectName, title: w.title, model: m || null, family: talkRunners.familyOf((w.model && (w.model.model || w.model.name)) || ''), working: !!w.working });
  }
  const ck = checker.summary(settings || {}, { installed: checkerInstalled() });
  if (ck && ck.on && (ck.running || 0) > 0) out.push({ what: 'checker', model: ck.modelName || null, family: talkRunners.familyOf(ck.model || ck.modelName || ''), working: true });
  return out;
}
const talkView = () => talk.view({ who: talkWho(snapshot.works, ((registry.load() || reg || {}).settings) || {}) });

// The person's: say, the model, stop, end, an item's edit, strike, keep or save.
//   POST /api/talk/say    { text, pictures? }
//   POST /api/talk/model  { assistant?, model }
//   POST /api/talk/stop   {}
//   POST /api/talk/end    {}
//   POST /api/talk/item   { id, action: edit|strike|keep|save|start|park|unpark|work, text?, project? }
//   POST /api/talk/make-project { id, name } or { id, project }: the item's whole group (one new project)
async function talkWrite(req, res, p) {
  let body;
  // A message said may be long (talk.MAX_SAY, with room for its JSON escapes); the other routes are small.
  try { body = await jsonBody(req, p === '/api/talk/say' ? 2 * talk.MAX_SAY + 64 * 1024 : 1e5); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const b = body && typeof body === 'object' ? body : {};
  try {
    if (p === '/api/talk/say') return sendJson(res, 200, { ok: true, talk: decorate(talk.say(b.text, { pictures: b.pictures || [] })) });
    if (p === '/api/talk/model') return sendJson(res, 200, { ok: true, talk: decorate(talk.setLead(b.assistant, b.model)) });
    if (p === '/api/talk/stop') return sendJson(res, 200, { ok: true, talk: decorate(talk.stop()) });
    if (p === '/api/talk/end') return sendJson(res, 200, { ok: true, talk: decorate(talk.end()) });
    if (p === '/api/talk/item') { const r = await talk.item(b); return sendJson(res, 200, { ok: true, item: r.item, talk: talkView() }); }
    if (p === '/api/talk/make-project') { const r = await talk.makeProject({ id: b.id, name: b.name == null ? null : String(b.name), project: b.project ? String(b.project) : null }); return sendJson(res, 200, { ok: true, item: r.item, items: r.items, talk: talkView() }); }
  } catch (e) { return sendJson(res, e.status || 500, { error: e.message || String(e), ...(e.code ? { code: e.code } : {}), ...(e.project ? { project: e.project } : {}), ...(e.folder ? { folder: e.folder } : {}) }); }
  return sendJson(res, 404, { error: 'unknown' });
}
const decorate = () => talkView();

// The lead's `ravenry talk note`: only with its turn's token, and, when ravenryd can judge the caller, only from
// the process tree that carries its turn's mark.
async function talkNote(req, res) {
  let body;
  try { body = await jsonBody(req, 2e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const b = body && typeof body === 'object' ? body : {};
  const t = talk.turnOf(String(req.headers['x-ravenry-talk'] || ''));
  const no = (why) => { console.log(`talk: refused a note (${why})`); return sendJson(res, 403, { error: 'Only the lead, while it answers in Talk, can mark what comes out of a talk.' }); };
  if (!t) return no('no turn, or not its token');
  const bin = term.ravenryBin();
  if (bin) {
    const { pane } = await person.callerPane(req, bin);
    if (pane !== t.mark) return no(`its caller is ${pane ? `pane ${pane}` : 'outside every pane'}`);
  }
  try {
    // `ravenry talk note move ITEM --project NAME`: a Work item nobody started, to another project.
    if (b.kind === 'move') return sendJson(res, 200, { ok: true, item: await talk.move({ item: b.item, project: b.project || null }) });
    return sendJson(res, 200, { ok: true, item: await talk.note({ kind: b.kind, text: b.text, project: b.project || null, title: b.title || null, newProject: b.newProject || null }) });
  } catch (e) { return sendJson(res, e.status || 500, { error: e.message || String(e) }); }
}

// One line the hub types into a piece of work's worker (the checker's "commit
// your work", a failure sent back, the person's note on it): only into the
// session the work runs in now (its newest live session of its own, never one
// handed off), never its checker's session nor any pane that ever checked,
// through the composer's way in (sendMessage: typed while it works, as the
// person's words would be, and never mixed with the person's own draft).
// { ok, surfaceId, delivered } or { ok: false, error }.
async function tellWorker(id, text) {
  // A worker on cards (server/workers.mjs deliverToWork): through its stream, started again first if its runner died
  // or the Mac ended it; never a checker (a checker is never a worker on cards).
  sentby.record(text, { what: 'checker' });
  const viaStream = await workers.deliverToWork(id, text, { kind: 'checker' });
  if (viaStream) return viaStream.ok ? { ok: true, surfaceId: (workers.byWork(id) || {}).surfaceId || null, delivered: viaStream.delivered } : { ok: false, error: viaStream.error || 'its worker did not take it' };
  const at = works.where(id);
  const sf = works.liveSession(id);
  if (!at || !sf) return { ok: false, error: 'its worker has no live session' };
  const view = (snapshot.works || []).find((w) => w.id === id);
  const e = view && (view.sessions || []).find((x) => x.surfaceId === sf);
  if (!e || e.how === 'checker' || !e.mine || !e.live) return { ok: false, error: 'its live session is not its worker' };
  const pane = paneOfSurface(sf);
  if (pane && (proofs.checkerOf(pane) || checker.byPane(pane))) return { ok: false, error: 'that session is a checker, never typed into' };
  const r = await sendMessage({ projectId: at.projectId, surfaceId: sf, text, by: 'checker' });
  return r.ok ? { ok: true, surfaceId: sf, delivered: r.delivered } : { ok: false, error: r.error || 'nothing was typed' };
}

// A piece of work's worker folder: its worktree, else its project's.
function workFolder(w) {
  const p = w ? findProject(w.project) : null;
  return (w && w.worktree && w.worktree.folder) || (p && p.folder) || null;
}
const workerPanesOf = (w) => (w.sessions || []).filter((x) => x.how !== 'checker').map((x) => paneOfSurface(x.surfaceId)).filter(Boolean);

function checkerTick(list, settings) {
  checker.tick(list, {
    settings,
    project: (pid) => (reg && reg.projects.find((x) => x.id === pid)) || null,
    folderOf: workFolder,
    briefOf: (w) => (works.where(w.id) || {}).file || null,
    workerPanes: workerPanesOf,
    startedAtOf: (w) => w.startedAt || null,
  }).catch((e) => console.error('checker:', e.message));
}

// Which assistants the checker can run on this Mac (server/checkerrunners.mjs), read at most every 30 s.
let checkerSeen = { at: 0, value: null };
function checkerInstalled() {
  if (checkerSeen.value && Date.now() - checkerSeen.at < 30000) return checkerSeen.value;
  checkerSeen = { at: Date.now(), value: checkerRunners.installed({ claudeBin: process.env.RAVENRY_CHECKER_CLAUDE || cfg().claudeBin || 'claude' }) };
  return checkerSeen.value;
}

// The checker's setting (person-only to change; docs/CHECKER.md): on or
// off, its assistant and model, a project's own assistant and model, the
// budget. An assistant not installed on this Mac is listed as such and
// cannot be chosen (409).
//   GET  /api/settings/checker   { on, assistant, model, models, assistants: [{ id, name, installed, models, default }], budget, projects: { id: { assistant, model, own } } }
//   POST /api/settings/checker   { on?, assistant?, model?, minutes?, tokens? } or { project, projectAssistant?, projectModel? (null: the setting's) }
function checkerSetting() {
  const s = (registry.load() || reg).settings || {};
  const projects = Object.fromEntries(((registry.load() || reg).projects || []).filter((p) => !p.hidden).map((p) => { const c = checker.checkerFor(p, s); return [p.id, { assistant: c.assistant, model: c.model, modelName: checkerRunners.modelSaid(c.assistant, c.model), own: c.own }]; }));
  return { ok: true, ...checker.summary(s, { installed: checkerInstalled() }), projects };
}
// The person opens the setting: each installed assistant's own model list, read again when old (never a model run).
async function checkerModels() {
  const inst = checkerInstalled();
  const runs = checkerRunners.IDS.filter((k) => k !== 'claude' && inst[k]).map((k) => checkerRunners.askModels(k).catch(() => []));
  if (runs.length) await modellists.within(Promise.all(runs), 4000, null);
}
async function checkerSettingWrite(req, res) {
  let body;
  try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const cur0 = registry.load() || reg;
  const inst = checkerInstalled();
  const bad = checker.checkPatch(body, { settings: cur0.settings || {}, project: body && body.project ? (cur0.projects || []).find((p) => p.id === body.project) : null, installed: inst });
  if (bad) return sendJson(res, /not installed/.test(bad) ? 409 : 400, { error: bad });
  const by = req.mcPhone ? 'phone' : 'board';
  if (body.project) {
    const cur = registry.load();
    if (!cur || !cur.projects.some((p) => p.id === body.project)) return sendJson(res, 404, { error: 'No such project.' });
    let r;
    try {
      r = registry.update((x) => {
        const p = x.projects.find((y) => y.id === body.project);
        // A project's assistant, or null to follow the setting's (its model then too, unless one comes with it).
        if ('projectAssistant' in body) { if (body.projectAssistant == null) { delete p.checkerAssistant; if (!('projectModel' in body)) delete p.checkerModel; } else { p.checkerAssistant = body.projectAssistant; if (!('projectModel' in body)) delete p.checkerModel; } }
        if ('projectModel' in body) { if (body.projectModel == null && !p.checkerAssistant) delete p.checkerModel; else if (body.projectModel == null) p.checkerModel = null; else p.checkerModel = body.projectModel; }
      });
    } catch (e) { return sendJson(res, 500, { error: e.message }); }
    afterRegistry(r);
    console.log(`checker: ${body.project}'s checker runs on ${body.projectAssistant || 'the setting\'s assistant'}, ${body.projectModel || 'its model'} (${by})`);
    return sendJson(res, 200, checkerSetting());
  }
  const patch = {};
  if ('on' in body) patch.checkerOn = body.on;
  // When it was turned on: a failure said before it is not sent back by itself (server/sendback.mjs).
  if (body.on === true && !checker.settingsOf((registry.load() || reg).settings || {}).on) patch.checkerOnAt = new Date().toISOString();
  // A new assistant takes its own default model, unless one comes with it.
  if ('assistant' in body) { patch.checkerAssistant = body.assistant; if (!('model' in body)) patch.checkerModel = checkerRunners.defaultModel(body.assistant); }
  if ('model' in body) patch.checkerModel = body.model;
  if ('minutes' in body) patch.checkerMinutes = body.minutes;
  if ('tokens' in body) patch.checkerTokens = body.tokens;
  const r = registry.writeSettings(patch);
  if (!r.ok) return sendJson(res, r.status || 500, { error: r.error });
  afterRegistry(r.reg);
  console.log(`checker: setting ${JSON.stringify(body)} (${by})`);
  return sendJson(res, 200, { ...checkerSetting(), backup: r.backup ? short(r.backup) : null });
}

// ------------------------------------------------------------ a piece of work's own worktree
// docs/CHECKER.md section 7. Accept: every check proven first (works.accept,
// not recorded yet), then its branch merged into the base branch at exactly
// the proven commit (the checker's: the commit its records were made on,
// which is its worktree's head; with the checker off, its head when the
// person accepts), then the Accept recorded with that commit, then its
// worktree and branch tidied away when it is safe. Reopen: unmerged while
// the base branch still points at the merge; once it moved, Roll back
// (`rollBack: true`, which the card says in words before) makes a revert
// commit. A refusal is kept on the card in plain words (works.setRefused).
const workGit = new Set();
const liveIn = (view) => (view.sessions || []).some((x) => x.how !== 'checker' && x.live && x.mine);
async function ownWorktreeAct(res, { act, id, view, plan, at, project, own: own0, by, body }) {
  await acceptsRecovered;
  const own = worktrees.bySurface(own0.surfaceId) || own0;
  const refuse = (what, r) => {
    works.setRefused(id, { act: what, error: r.error, files: r.files || [], reason: r.reason || null, state: view.state });
    console.log(`works: "${plan.title}" in ${project.name}: ${what} refused (${r.reason || r.status}): ${r.error}`);
    wantTick = true; setTimeout(tick, 30);
    return sendJson(res, r.status || 409, { error: r.error, reason: r.reason || null, files: r.files || [], ...(r.moved != null ? { moved: r.moved } : {}) });
  };
  if (act === 'accept') {
    // A restart left it merged before its Accept was recorded: recorded now, nothing merged again.
    if (own.state === 'merged') {
      const g0 = gates.forPlan(at.file, plan);
      if (g0 && g0.accepted) return sendJson(res, 409, { error: 'This piece of work is accepted already.' });
    } else if (own.state !== 'open') return refuse('accept', { status: 409, error: `Its worktree was ${own.state}, so there is nothing to merge.` });
    const checkerOf = view.gatedBy === 'checker' ? { id, folder: own.folder } : null;
    try { works.accept(at.file, plan, { by, working: view.working, checker: checkerOf, dry: true }); } catch (e) { return refuse('accept', { status: e.status || 409, error: e.message, reason: 'unproven' }); }
    let r;
    if (own.state === 'merged') r = { ok: true, ...own.merged };
    else {
      const head = checkerOf ? proofs.headOf(own.folder, { fresh: true }) : (await worktrees.git(own.folder, ['rev-parse', 'HEAD'])).out.trim();
      if (!head) return refuse('accept', { status: 409, error: 'Its worktree has no commit to merge.' });
      r = await worktrees.acceptAt(own, head, { message: `Accept "${plan.title}" (Ravenry)`, work: id, by });
      if (!r.ok) return refuse('accept', r);
    }
    const a = gates.recordAccept(at.file, plan, { by, extra: { commit: r.proven, merge: { mode: r.mode, commit: r.commit, before: r.before, branch: own.branch, into: own.baseBranch } } });
    worktrees.accepted(own);
    works.setRefused(id, null);
    const t = await worktrees.tidy(worktrees.bySurface(own.surfaceId), { busy: liveIn(view) ? 'its session is still open there' : null });
    console.log(`works: "${plan.title}" in ${project.name} accepted (${by}): ${own.branch} at ${String(r.proven).slice(0, 7)} merged into ${own.baseBranch} (${r.mode === 'ff' ? 'a fast-forward' : r.mode === 'merge' ? `merge commit ${String(r.commit).slice(0, 7)}` : 'nothing to bring'})${t.removed.length ? `, removed its ${t.removed.join(' and ')}` : t.kept ? `, kept its worktree (${t.kept.why})` : ''}`);
    wantTick = true; setTimeout(tick, 30);
    return sendJson(res, 200, { ok: true, accepted: a, merge: { mode: r.mode, commit: r.commit, before: r.before, proven: r.proven }, removed: t.removed, kept: t.kept });
  }
  if (act === 'reopen') {
    const g0 = gates.forPlan(at.file, plan);
    if (!(g0 && g0.accepted)) return sendJson(res, 409, { error: 'This piece of work is not accepted.' });
    if (own.state !== 'merged') { works.reopen(at.file, plan, { id }); wantTick = true; setTimeout(tick, 30); return sendJson(res, 200, { ok: true }); }
    const back = body.rollBack === true;
    const r = back ? await worktrees.rollBack(own, { message: `Roll back "${plan.title}" (Ravenry)` }) : await worktrees.reopenAt(own);
    if (!r.ok) return refuse(back ? 'rollback' : 'reopen', r);
    works.reopen(at.file, plan, { id });
    works.setRefused(id, null);
    console.log(`works: "${plan.title}" in ${project.name} ${back ? `rolled back (${by}): revert ${String(r.revert).slice(0, 7)} on ${own.baseBranch}, its worktree ${r.bring ? 'back with the work' : 'not back'}` : `reopened (${by}): ${own.baseBranch} back at ${String(r.before).slice(0, 7)}, its worktree open again`}`);
    wantTick = true; setTimeout(tick, 30);
    return sendJson(res, 200, { ok: true, ...(back ? { revert: r.revert, bring: r.bring || null, ...(r.warning ? { warning: r.warning } : {}) } : { before: r.before }) });
  }
  // Remove its worktree (a stopped piece of work): its folder and branch thrown away, what they held said first on the card.
  if (body.act !== 'remove') return sendJson(res, 400, { error: 'act is remove.' });
  if (own.state !== 'open') return sendJson(res, 409, { error: `Its worktree was ${own.state} already.` });
  if (view.working) return sendJson(res, 409, { error: 'A session of it is still working there. Stop it first.' });
  const lose = await worktrees.wouldLose(own);
  const r = await worktrees.discard(own);
  if (!r.ok) return refuse('remove', r);
  console.log(`works: "${plan.title}" in ${project.name}: its worktree ${own.folder} and branch ${own.branch} removed (${by}), with ${lose.commits} commit${lose.commits === 1 ? '' : 's'} not merged and ${lose.files.length} file${lose.files.length === 1 ? '' : 's'} not committed`);
  wantTick = true; setTimeout(tick, 30);
  return sendJson(res, 200, { ok: true, removed: r.removed, lost: lose });
}

// After a restart: an Accept under way is finished (merged: its Accept recorded) or forgotten (server/worktrees.mjs
// recoverAccepts), once, before any Accept; the records it finished wait here for the tick that knows their plans.
let acceptsLeft = [];
const acceptsRecovered = worktrees.recoverAccepts().then((list) => {
  acceptsLeft = list.filter((x) => x.merged && x.work);
  for (const x of list) console.log(`works: an Accept under way when the hub stopped, ${x.merged ? 'merged by git: finished' : 'not merged: forgotten, nothing merged'} (${x.w && x.w.branch})`);
}).catch((e) => console.error('works: recover:', e.message));
// Each tick: those Accepts recorded; and a worktree kept after its Accept (its session was open there) tidied once
// it is safe, every 15 s at most.
let tidyAt = 0;
function worktreeTick(list) {
  for (const x of acceptsLeft.splice(0)) {
    const at = works.where(x.work);
    const b = at ? readBrief(at.file) : null;
    const plan = b && b.plan.find((o) => o.plan && works.idOf(at.file, o) === x.work);
    if (!plan) { acceptsLeft.push(x); continue; }
    const g = gates.forPlan(at.file, plan);
    if (!(g && g.accepted)) gates.recordAccept(at.file, plan, { by: x.by, extra: { commit: x.w.merged.proven, merge: { mode: x.w.merged.mode, commit: x.w.merged.commit, before: x.w.merged.before, branch: x.w.branch, into: x.w.baseBranch } } });
    worktrees.accepted(x.w);
    console.log(`works: "${plan.title}": its Accept recorded after the restart (merged at ${String(x.w.merged.proven).slice(0, 7)})`);
    wantTick = true;
  }
  if (Date.now() - tidyAt < 15000) return;
  tidyAt = Date.now();
  for (const w of list || []) {
    if (w.state !== 'accepted' || !w.worktree || !w.worktree.own || !w.worktree.kept || w.worktree.kept.why !== 'session' || liveIn(w)) continue;
    const rec = works.ownWorktree(w.id);
    if (rec) worktrees.tidy(rec).then((t) => { if (t.removed.length) { console.log(`works: "${w.title}": its session closed, removed its ${t.removed.join(' and ')}`); wantTick = true; } }).catch((e) => console.error('works: tidy:', e.message));
  }
}

// ------------------------------------------------------------ pieces of work
// server/works.mjs: Accept (only when every done-when check frozen at the
// start is proven), Reopen, and the answer at a piece of work's plan gate,
// delivered to that piece of work's own session. Person-only routes
// (server/person.mjs): an agent can never accept.
async function worksWrite(req, res, p) {
  let body;
  try { body = await jsonBody(req, 2e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  // A live session of no piece of work becomes one (the Desk's Make it a piece of work).
  if (p === '/api/works/make') return worksMake(req, res, body);
  const id = String(body.id || '');
  const at = works.where(id);
  const view = (snapshot.works || []).find((w) => w.id === id);
  if (!at || !view) return sendJson(res, 404, { error: 'No such piece of work.' });
  const project = findProject(at.projectId);
  if (!project) return sendJson(res, 404, { error: 'Its project is no longer on the board.' });
  // The plan as the brief has it now, never this tick's copy.
  const b = readBrief(at.file);
  const plan = b && b.plan.find((o) => o.plan && works.idOf(at.file, o) === id);
  if (!plan) return sendJson(res, 409, { error: 'Its plan is no longer in the brief.' });
  const by = req.mcPhone ? 'phone' : 'board';
  const act = p.slice('/api/works/'.length);
  try {
    // A piece of work in its own worktree (docs/CHECKER.md section 7): Accept merges the proven commit, Reopen
    // unmerges it, Roll back reverts it; one at a time per piece of work.
    const own = works.ownWorktree(id);
    if (own && (act === 'accept' || act === 'reopen' || act === 'worktree')) {
      if (workGit.has(id)) return sendJson(res, 409, { error: 'Ravenry is still on the last one for this piece of work. Try again in a moment.' });
      workGit.add(id);
      try { return await ownWorktreeAct(res, { act, id, view, plan, at, project, own, by, body }); } finally { workGit.delete(id); }
    }
    if (act === 'accept') {
      const a = works.accept(at.file, plan, { by, working: view.working, checker: view.gatedBy === 'checker' ? { id, folder: workFolder(view) } : null });
      console.log(`works: "${plan.title}" in ${project.name} accepted (${by})`);
      wantTick = true; setTimeout(tick, 30);
      return sendJson(res, 200, { ok: true, accepted: a });
    }
    // Start it on a piece of work nobody started (made in a talk, or an idea's Make it work that did not start): as
    // Talk's Start it, through its Talk item when it has one (the item records it started), else at once.
    if (act === 'start') {
      if (view.state !== 'unstarted') return sendJson(res, 409, { error: 'It is started already.' });
      const note = talk.workNotes().find((n) => n.work === id);
      if (note) await talk.item({ id: note.id, action: 'start' });
      else {
        await talkStartWork(view);
        const idea = ideas.view().ideas.find((x) => x.became && x.became.work === id);
        if (idea) ideas.became(idea.id, { work: id, project: view.project, started: true });
      }
      console.log(`works: "${plan.title}" in ${project.name} started (${by})`);
      wantTick = true; setTimeout(tick, 30);
      return sendJson(res, 200, { ok: true });
    }
    if (act === 'reopen') {
      // Done by itself (work done in place) or accepted: no longer done, and kept so until its plan changes.
      const was = view.accepted && view.accepted.by === 'auto' ? 'done by itself' : 'accepted';
      works.reopen(at.file, plan, { id });
      console.log(`works: "${plan.title}" in ${project.name} reopened (${by}), it was ${was}`);
      wantTick = true; setTimeout(tick, 30);
      return sendJson(res, 200, { ok: true });
    }
    // By hand (docs/CHECKER.md step 2): Proven by me, or Not right with a
    // note (and from the phone a photo, saved first through the composer's
    // route into the project's .inbox). The person's word on the check's
    // latest proof record; nothing gates on it yet.
    if (act === 'prove') {
      const c = (view.checks || []).find((x) => x.frozen && x.key === String(body.check || ''));
      if (!c) return sendJson(res, 404, { error: 'That check is not one of its done-when checks.' });
      const verdict = body.verdict === 'proven' ? 'proven' : body.verdict === 'failed' ? 'failed' : null;
      if (!verdict) return sendJson(res, 400, { error: 'Proven by me, or Not right.' });
      let photo = null;
      if (body.photo) {
        const inbox = project.folder ? path.join(fs.realpathSync(project.folder), '.inbox') : null;
        let real = null;
        try { real = fs.realpathSync(String(body.photo)); } catch { /* below */ }
        if (!inbox || !real || !real.startsWith(inbox + path.sep) || !proofs.typeOf(real)) return sendJson(res, 400, { error: 'That photo is not one the phone saved for this project.' });
        photo = real;
      }
      const head = proofs.headOf((view.worktree && view.worktree.folder) || project.folder);
      const rec = proofs.prove(id, c.key, { verdict, note: body.note || '', photo, by, commit: head });
      console.log(`works: "${plan.title}" in ${project.name}: "${c.text}" ${verdict === 'proven' ? 'proven by the person' : 'not right, says the person'} (${by})`);
      wantTick = true; setTimeout(tick, 30);
      return sendJson(res, 200, { ok: true, proof: proofs.viewOf(rec, { head }) });
    }
    // Check now (all its checks), Check again (one, `check`), or stop its checker
    // (`stop`): the checker's runs (server/checker.mjs), person-only. Only while
    // the setting is on does a run start.
    if (act === 'check') {
      if (body.stop) {
        const r = await checker.stop(id);
        console.log(`works: "${plan.title}" in ${project.name}: its checker stopped (${by})`);
        wantTick = true; setTimeout(tick, 30);
        return sendJson(res, 200, { ok: true, run: r.id, state: r.state });
      }
      const check = body.check ? String(body.check) : null;
      const rp = reg.projects.find((x) => x.id === project.id) || null;
      const r = checker.enqueue(view, { folder: workFolder(view), project: rp, settings: reg.settings, why: check ? 'again' : 'now', check, brief: at.file, by });
      console.log(`works: "${plan.title}" in ${project.name}: ${check ? 'check again' : 'check now'} (${by})`);
      checkerTick(snapshot.works || [], reg.settings);
      return sendJson(res, 200, { ok: true, run: r.id, state: r.state, model: r.model });
    }
    // Back to the worker (docs/CHECKER.md step 5, server/sendback.mjs): the person's answers on a failed check,
    // in place on the Mac and the phone. `act`: send (Send back again after the rounds, or Send it back with the
    // checker off: a round of the person's, typed into its worker with the note), note (Add a note for it: typed
    // into the worker that has it), drop (Drop this check: the person changes what was frozen, recorded), keep
    // (bring a dropped check back), override (Not a real failure: the person's word on the record, which keeps
    // the checker's verdict and its history). Never an Accept: only proven work is accepted.
    if (act === 'back') {
      const c = (view.checks || []).find((x) => x.frozen && x.key === String(body.check || ''));
      if (!c) return sendJson(res, 404, { error: 'That check is not one of its done-when checks.' });
      const what = String(body.act || '');
      const note = body.note == null ? '' : String(body.note).replace(/\s+/g, ' ').trim().slice(0, 1000);
      const failed = !!(c.proof && c.proof.verdict === 'failed');
      if (what === 'send') {
        if (!failed) return sendJson(res, 409, { error: 'That check has not failed, so there is nothing to send back.' });
        const r = await sendback.sendAgain(view, c.key, { note: note || null });
        console.log(`works: "${plan.title}" in ${project.name}: "${c.text}" sent back to its worker by the person, round ${r.n} (${by})`);
        wantTick = true; setTimeout(tick, 30);
        return sendJson(res, 200, { ok: true, round: r.n, typed: !!r.typed, error: r.typed ? null : r.error });
      }
      if (what === 'note') {
        if (!note) return sendJson(res, 400, { error: 'Type the note first.' });
        const e = await sendback.addNote(view, c.key, note);
        console.log(`works: "${plan.title}" in ${project.name}: the person's note on "${c.text}" ${e.typed ? 'typed into its worker' : `kept, typed once its worker's prompt is free (${e.error})`} (${by})`);
        wantTick = true; setTimeout(tick, 30);
        return sendJson(res, 200, { ok: true, typed: e.typed, error: e.error });
      }
      if (what === 'drop') {
        if (c.state === 'dropped') return sendJson(res, 409, { error: 'That check is dropped already.' });
        if (!gates.dropCheck(at.file, plan, c.key, { by, note: note || null })) return sendJson(res, 409, { error: 'That check was not frozen with the work, so it cannot be dropped.' });
        const told = await sendback.tellResolved(view, c.key, sendback.dropLine(c.text));
        console.log(`works: "${plan.title}" in ${project.name}: "${c.text}" dropped by the person${told ? ', its worker told' : ''} (${by})`);
        wantTick = true; setTimeout(tick, 30);
        return sendJson(res, 200, { ok: true, dropped: true, told });
      }
      if (what === 'keep') {
        if (!gates.keepCheck(at.file, plan, c.key)) return sendJson(res, 409, { error: 'That check is not dropped.' });
        console.log(`works: "${plan.title}" in ${project.name}: "${c.text}" brought back by the person (${by})`);
        wantTick = true; setTimeout(tick, 30);
        return sendJson(res, 200, { ok: true, dropped: false });
      }
      if (what === 'override') {
        if (!failed) return sendJson(res, 409, { error: 'That check has not failed.' });
        const head = proofs.headOf(workFolder(view), { fresh: true });
        const rec = proofs.prove(id, c.key, { verdict: 'proven', note, by, commit: head, override: true });
        const told = await sendback.tellResolved(view, c.key, sendback.realLine(c.text));
        console.log(`works: "${plan.title}" in ${project.name}: "${c.text}" is not a real failure, says the person${told ? ', its worker told' : ''} (${by})`);
        wantTick = true; setTimeout(tick, 30);
        return sendJson(res, 200, { ok: true, proof: proofs.viewOf(rec, { head }), told });
      }
      return sendJson(res, 400, { error: 'Send it back, add a note, drop the check, or say it is not a real failure.' });
    }
    // The person names a pane the checker of this piece of work (or, with no
    // pane, no pane): only from it does `ravenry proof` write its records.
    // A pane of its own sessions never checks it.
    if (act === 'checker') {
      const worker = workerPanesOf(view);
      const pane = body.pane == null || body.pane === '' ? null : String(body.pane).replace(/^ravenry:/, '');
      proofs.bind(id, pane, { by, worker });
      console.log(`works: "${plan.title}" in ${project.name}: ${pane ? `pane ${pane} is its checker` : 'no checker'} (${by})`);
      return sendJson(res, 200, { ok: true, checkers: proofs.checkersFor(id) });
    }
    if (act === 'answer') {
      if (!view.gate) return sendJson(res, 409, { error: 'It is not waiting at a gate.' });
      if (view.gate.fileOnly) return sendJson(res, 409, { error: 'This gate was passed in the file, not by you: confirm it or reopen it first.' });
      const msg = planrun.writeAnswer(project, at.file, plan.title, { choice: body.choice || null, text: body.text || null, by });
      talksAnswered(id, view.gate, body);
      wantTick = true;
      const r = await deliverPlan(project, msg, 'answer', { work: id, plan: { file: at.file, title: plan.title }, said: body.choice || body.text || null });
      setTimeout(tick, 30);
      if (!r.ok) return sendJson(res, r.status || 500, { error: `Your answer is written in the brief, but it did not reach the session: ${r.error}` });
      return sendJson(res, 200, { ok: true, via: r.via, delivered: r.delivered || null, sent: body.choice || body.text, ...opened(r) });
    }
    return sendJson(res, 404, { error: 'unknown' });
  } catch (e) { return sendJson(res, e.status || 500, { error: e.message || String(e) }); }
}

// A checker's proof record (`ravenry proof pass|fail|unproven`,
// server/proofs.mjs, docs/CHECKER.md). Open to programs, but only from the
// pane named the checker of a piece of work (proofs.bind): the caller's pane
// as `ravenryd peer` judges it, never a pane or a work the body names. The
// check is named by its number among the done-when checks (as the Desk
// lists them), its key, or its words.
//   POST /api/works/proof  { check, verdict, kind, reason, ask?, cmd?, exit?, seconds?, commit?, branch?,
//                            tests?, number?, flow?, output?, pictures?: [{ name, data (base64) }] }
async function worksProof(req, res) {
  const caller = (await person.callerPane(req, term.ravenryBin())).pane;
  const NOT = 'Only the checker of a piece of work can write its proofs, from its own pane (ravenry proof there). The person names a checker; a worker never checks its own work.';
  if (!caller || caller === '?') return sendJson(res, 403, { error: NOT });
  const id = proofs.checkerOf(caller);
  const view = id ? (snapshot.works || []).find((w) => w.id === id) : null;
  if (!id) return sendJson(res, 403, { error: `${NOT} This pane checks no piece of work.` });
  if (!view) return sendJson(res, 404, { error: 'The piece of work this pane checks is no longer on the board.' });
  if ((view.sessions || []).some((x) => x.how !== 'checker' && paneOfSurface(x.surfaceId) === caller)) return sendJson(res, 403, { error: `${NOT} This pane runs it.` });
  let body;
  try { body = await jsonBody(req, 120 * 1024 * 1024); } catch { return sendJson(res, 400, { error: 'Send JSON (a picture as base64).' }); }
  const frozen = (view.checks || []).filter((c) => c.frozen);
  const want = String(body.check == null ? '' : body.check).trim();
  const norm = (x) => String(x).replace(/\s+/g, ' ').trim().toLowerCase();
  let c = /^\d+$/.test(want) ? frozen[Number(want) - 1] : frozen.find((x) => x.key === want) || frozen.find((x) => norm(x.text) === norm(want));
  if (!c && want) { const m = frozen.filter((x) => norm(x.text).includes(norm(want))); if (m.length === 1) c = m[0]; }
  if (!c) return sendJson(res, 400, { error: `Name one of its ${frozen.length} done-when checks by its number (1 to ${frozen.length}) or its words: ${frozen.map((x, i) => `${i + 1}. ${x.text}`).join(' ')}` });
  let rec;
  // A pane the hub started for a checker run says its run and model on the record (server/checker.mjs).
  const run = checker.byPane(caller);
  const mine = run && run.work === id && run.state === 'running' ? run : null;
  // A run's records prove the commit it checks, whatever folder the command ran in (Codex starts beside its copy).
  if (mine && mine.commit) body = { ...body, commit: mine.commit, ...(mine.branch ? { branch: mine.branch } : {}) };
  try { rec = proofs.add(id, body, { check: c.key, by: { pane: caller, run: mine ? mine.id : null, model: mine ? mine.model : null } }); } catch (e) { return sendJson(res, e.status || 400, { error: e.message }); }
  console.log(`works: "${view.title}" in ${view.projectName}: the checker (${caller}) says "${c.text}" is ${rec.verdict} (${rec.kind})`);
  wantTick = true; setTimeout(tick, 30);
  return sendJson(res, 200, { ok: true, id: rec.id, check: c.text, n: frozen.indexOf(c) + 1, verdict: rec.verdict, reason: rec.reason, work: view.title });
}

// One proof record whole, for `ravenry proof show <id>` (docs/CHECKER.md
// step 5): the worker a failure was sent back to reads what the checker ran
// and saw. Open to programs, but only from a pane of that piece of work's
// own sessions or its checker's (the caller's pane as `ravenryd peer` judges
// it); from outside every pane, only the person.
//   GET /api/works/proof/show?id=<proof>  { record, check, n, work, project, output (its file), pictures (their files) }
async function worksProofShow(req, res, url) {
  const f = proofs.byId(String(url.searchParams.get('id') || ''));
  if (!f) return sendJson(res, 404, { error: 'No such proof.' });
  const view = (snapshot.works || []).find((w) => w.id === f.work);
  if (!view) return sendJson(res, 404, { error: 'The piece of work of this proof is no longer on the board.' });
  const caller = (await person.callerPane(req, term.ravenryBin())).pane;
  if (caller) {
    const mine = (view.sessions || []).some((x) => paneOfSurface(x.surfaceId) === caller) || proofs.checkerOf(caller) === f.work || (checker.byPane(caller) || {}).work === f.work;
    if (!mine) return sendJson(res, 403, { error: 'Only the sessions of its piece of work (its worker, its checker) and the person read a proof.' });
  } else {
    const who = await person.fromPerson(req, term.ravenryBin(), { daemons: term.ravenryDaemonsHere });
    if (!who.ok) return sendJson(res, 403, { error: `Only the sessions of its piece of work and the person read a proof. This request was refused: ${who.why}.` });
  }
  const frozen = (view.checks || []).filter((c) => c.frozen);
  const i = frozen.findIndex((c) => c.key === f.rec.check);
  const output = f.rec.run && f.rec.run.output ? proofs.fileOf(f.work, f.rec.run.output) : null;
  const pictures = (f.rec.pictures || []).map((rel) => proofs.fileOf(f.work, rel)).filter(Boolean);
  return sendJson(res, 200, { ok: true, id: f.rec.id, record: f.rec, check: i >= 0 ? frozen[i].text : f.rec.check.slice(f.rec.check.indexOf('|') + 1), n: i + 1, work: view.title, project: view.projectName, output, pictures });
}

// A piece of work's proof records, whole, and their files: the person's
// only (server/person.mjs), as a chat's are.
//   GET /api/works/proofs?id=<work>                    { records }
//   GET /api/works/proof/output?id=<proof>             { text, bytes, cut }
//   GET /api/works/proof/picture?id=<proof>&n=<n|you>  the picture
function worksProofRead(req, res, p, url) {
  if (p === '/api/works/proofs') {
    const id = String(url.searchParams.get('id') || '');
    const view = (snapshot.works || []).find((w) => w.id === id);
    if (!view) return sendJson(res, 404, { error: 'No such piece of work.' });
    return sendJson(res, 200, { ok: true, id, records: proofs.list(id) });
  }
  const f = proofs.byId(String(url.searchParams.get('id') || ''));
  if (!f) return sendJson(res, 404, { error: 'No such proof.' });
  if (p === '/api/works/proof/output') {
    const file = f.rec.run && f.rec.run.output ? proofs.fileOf(f.work, f.rec.run.output) : null;
    if (!file) return sendJson(res, 404, { error: 'This proof kept no output.' });
    const text = fs.readFileSync(file, 'utf8');
    return sendJson(res, 200, { ok: true, id: f.rec.id, text, bytes: f.rec.run.outputBytes || text.length, cut: !!f.rec.run.cut });
  }
  const n = String(url.searchParams.get('n') || '0');
  const rel = n === 'you' ? f.rec.person && f.rec.person.photo : /^\d+$/.test(n) ? (f.rec.pictures || [])[Number(n)] : null;
  const file = rel ? proofs.fileOf(f.work, rel) : null;
  if (!file) return sendJson(res, 404, { error: 'No such picture of this proof.' });
  const bytes = fs.readFileSync(file);
  res.writeHead(200, { 'Content-Type': proofs.typeOf(file) || 'application/octet-stream', 'Content-Length': bytes.length, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
  return res.end(bytes);
}

// The Desk talks to a live session without its terminal (person-only,
// server/person.mjs): the person's words or pick typed into the session's
// tab through sendMessage, the composer's way in (a half-typed draft is
// never mixed in, a dialog takes only one of its options, picked with the
// arrow keys and Enter read back from its screen), and the person's own
// half-typed draft sent (Enter) or cleared (Backspace) where it is.
//   POST /api/desk/reply  { projectId, surfaceId, text, paths } or { ..., choice: <option number> }; `paths`: files
//     the inbox route saved (POST /api/inbox/<project>) in that project's .inbox, typed after the words as Send types
//     them (withPaths), so the session reads each one (Claude Code opens a picture by its path)
//   POST /api/desk/draft  { projectId, surfaceId, act: 'send' | 'clear', draft: <the words the Desk showed> }
//   POST /api/desk/draft-checks  { projectId, surfaceId } or { ..., act: 'stop' }: Give it a done-when
//     asks the session for its own checks (server/checkdrafts.mjs ASK_LINE typed into it, as a reply
//     is); 'stop' stops asking (nothing is typed).
//
// What one message to a session may be (SAY_MAX): a long text pasted goes whole (2026-12-04: the hub cut what it typed
// at 8,000 characters and refused a request over 20 KB, so a pasted brief went cut or not at all). Claude Code 2.1.336
// takes a bracketed paste typed by ravenryd as "[Pasted text #1 +N lines]" and sends it on one Enter, measured from
// 8,000 to 1,000,000 characters (its tabs become four spaces). Whole every time up to 209 KB (13 runs); from 261 KB on,
// a run now and then had one character broken in two (1 of 3 at 261 KB, 1 of 5 at 313 KB, 1 of 1 at 1 MB): Claude
// Code's reading of a long paste, not the hub's typing. So 200 KB (about 50,000 tokens). Past it the send is refused
// in words before anything is typed; the Mac and the phone say so under the box first.
const SAY_MAX = 200 * 1024;
const sayTooLong = (n) => `That is longer than a session takes: ${SAY_MAX / 1024} KB at most${n ? `, and this is ${Math.ceil(n / 1024)} KB` : ''}.`;
// A request with such a message, its JSON escapes and its files' paths.
const SAY_BODY = 2 * SAY_MAX + 64 * 1024;
async function deskWrite(req, res, p) {
  let body;
  try { body = JSON.parse((await readBody(req, p === '/api/desk/reply' ? SAY_BODY : 2e4, p === '/api/desk/reply' ? sayTooLong(Number(req.headers['content-length']) || 0) : undefined)).toString('utf8') || '{}'); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const by = req.mcPhone ? 'phone' : 'desk';
  const snapP = snapshot.projects.find((x) => x.id === body.projectId);
  const s = snapP && snapP.sessions.find((x) => x.surfaceId === body.surfaceId);
  if (!s) return sendJson(res, 404, { error: 'That session is no longer on the board.' });
  // A worker whose runner died (server/workers.mjs): the person's words start it again on its session.
  const deadWorker = p === '/api/desk/reply' && workers.byPane(s.surfaceId);
  if (!works.liveForDesk(s) && !(deadWorker && workers.died(deadWorker))) return sendJson(res, 409, { error: 'That session has ended or handed off, so nothing was typed.' });
  if (p === '/api/desk/reply') {
    const choice = body.choice == null ? null : Number(body.choice);
    if (choice != null && !(Number.isInteger(choice) && choice > 0 && choice < 100)) return sendJson(res, 400, { error: 'Pick one of its options.' });
    const text = choice == null ? String(body.text == null ? '' : body.text).trim() : null;
    // Whole, or refused in words before anything is typed: never cut.
    if (text && Buffer.byteLength(text) > SAY_MAX) return sendJson(res, 413, { error: sayTooLong(Buffer.byteLength(text)) });
    // Files the person added in the chat: only ones the inbox route saved in this project's .inbox, typed after the words.
    const paths = choice == null ? inboxPaths(snapP.id, body.paths) : { ok: true, paths: [] };
    if (!paths.ok) return sendJson(res, 400, { error: paths.error });
    if (choice == null && !text && !paths.paths.length) return sendJson(res, 400, { error: 'Type something first.' });
    // Its machine asleep or not answering (docs/REMOTE.md, F4): his words wait here and go, in order, once it is back.
    // A pick or a file goes only to a machine that answers.
    const awayRow = s.machine && s.away && s.away.how ? (snapshot.desk && snapshot.desk.sessions || []).find((x) => x.project === snapP.id && x.surfaceId === s.surfaceId) : null;
    if (awayRow && awayRow.away) {
      if (choice != null) return sendJson(res, 409, { error: `${s.machine} is ${awayRow.away.how === 'asleep' ? 'asleep' : 'not answering'}; answer once it is back.` });
      let q;
      try { q = awaywork.queue(awayRow.key, { text, paths: paths.paths, by, machine: s.machine }); } catch (e) { return sendJson(res, e.status || 409, { error: e.message }); }
      console.log(`desk: a reply for ${s.surfaceId} of ${snapP.name} waits for ${s.machine} (${by})`);
      wantTick = true; setTimeout(tick, 30);
      return sendJson(res, 200, { ok: true, queued: true, delivered: 'waits', at: q.at, machine: s.machine });
    }
    // Files held while its machine was away go there first (putHeld).
    if (paths.paths.length && s.machine) {
      const ph = await putHeld(findProject(snapP.id), paths.paths);
      if (!ph.ok) return sendJson(res, 502, { error: ph.error });
      paths.paths = ph.paths;
    }
    const r = await sendMessage({ projectId: snapP.id, surfaceId: s.surfaceId, text, paths: paths.paths, choice, by });
    // Not sent: why, and when the person's own half-typed words were the cause, those words (the chat offers to clear them).
    if (!r.ok) {
      console.log(`desk: ${choice != null ? `option ${choice}` : 'a reply'} not sent to ${s.surfaceId} of ${snapP.name} (${by}): ${r.error}`);
      return sendJson(res, r.status || 500, { error: r.error, ...(r.half && r.draft ? { draft: r.draft } : {}), ...(r.notSent ? { notSent: true } : {}) });
    }
    console.log(`desk: ${choice != null ? `option ${choice}` : 'a reply'} ${r.via === 'stream' ? 'sent through the stream of' : 'typed into'} ${s.surfaceId} of ${snapP.name} (${by}, ${r.delivered})`);
    setTimeout(tick, 200);
    return sendJson(res, 200, { ok: true, delivered: r.delivered, sent: r.sent, ...(r.via ? { via: r.via } : {}), ...(r.steered ? { steered: true } : {}), ...(r.restarted ? { restarted: true } : {}) });
  }
  if (p === '/api/desk/draft-checks') {
    if (body.act === 'stop') {
      const had = checkdrafts.drop(s.surfaceId);
      if (had) console.log(`desk: stopped asking ${s.surfaceId} of ${snapP.name} for its done-when (${by})`);
      wantTick = true; setTimeout(tick, 30);
      return sendJson(res, 200, { ok: true, stopped: had });
    }
    if (body.act != null && body.act !== 'ask') return sendJson(res, 400, { error: 'Ask, or stop asking.' });
    if (works.workOf(snapP.id, s.surfaceId)) return sendJson(res, 409, { error: 'That session is part of a piece of work already, so its checks are set.' });
    const line = checkdrafts.ASK_LINE;
    // Asked before it is typed: the session may send its checks back the moment it reads the line, before the
    // send has seen its prompt let the line go (server/sendconfirm.mjs). Not sent: the ask is forgotten again.
    const d = checkdrafts.asked(snapP.id, s.surfaceId, { line });
    const r = await sendMessage({ projectId: snapP.id, surfaceId: s.surfaceId, text: line, by });
    if (!r.ok) { checkdrafts.drop(s.surfaceId); return sendJson(res, r.status || 500, { error: r.error }); }
    console.log(`desk: asked ${s.surfaceId} of ${snapP.name} to draft its done-when (${by}, ${r.delivered})`);
    wantTick = true; setTimeout(tick, 30);
    return sendJson(res, 200, { ok: true, delivered: r.delivered, drafted: d, working: s.state === 'working' });
  }
  if (p === '/api/desk/draft') {
    const act = String(body.act || '');
    if (act !== 'send' && act !== 'clear') return sendJson(res, 400, { error: 'Send or clear the draft.' });
    const r = await draftWrite(snapP.id, s.surfaceId, act, body.draft == null ? null : String(body.draft), by);
    if (!r.ok) return sendJson(res, r.status || 500, { error: r.error });
    console.log(`desk: the person's draft ${act === 'send' ? 'sent' : 'cleared'} in ${s.surfaceId} of ${snapP.name} (${by})`);
    wantTick = true; setTimeout(tick, 200);
    return sendJson(res, 200, { ok: true, ...r });
  }
  return sendJson(res, 404, { error: 'unknown' });
}

// A client says the person saw a call and left it unanswered (server/seen.mjs, the
// seen-cards picture B): every client folds it until it is answered or changes.
//   POST /api/desk/seen  { key, mark, device? }
async function deskSeen(req, res) {
  let body;
  try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  // A conversation's answer, read (server/talks.mjs).
  const talkId = body && typeof body.key === 'string' && /^talk:\S{1,80}$/.test(body.key) ? body.key.slice(5) : null;
  if (talkId) { const ok = talks.read(talkId); if (ok) { wantTick = true; setTimeout(tick, 30); } return ok ? sendJson(res, 200, { ok: true }) : sendJson(res, 404, { error: 'That conversation is no longer there.' }); }
  const r = seenCards.noteSeen(body);
  if (r.ok && r.changed) { wantTick = true; setTimeout(tick, 30); }
  return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? { ok: true, changed: r.changed } : { error: r.error });
}

// A session's own done-when, drafted when the person asked it
// (`ravenry checks --outcome "..." "check" ...`, server/checkdrafts.mjs). Open
// to programs, but only from the pane of the session that was asked: the
// caller's pane as `ravenryd peer` judges it, never a pane the body names.
// The person reads the draft, edits it and sets it; nothing is frozen here.
//   POST /api/desk/checks  { outcome, checks: [..] }
async function deskChecks(req, res) {
  let body;
  try { body = await jsonBody(req, 1e5); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const caller = (await person.callerPane(req, term.ravenryBin())).pane;
  if (!caller || caller === '?') return sendJson(res, 403, { error: 'Only the session that was asked can send its checks, from its own pane: run ravenry checks there.' });
  const sf = checkdrafts.surfaces().find((x) => paneOfSurface(x) === caller);
  if (!sf) return sendJson(res, 403, { error: 'Nobody asked this session for its done-when (or the person stopped asking), so the checks were not taken. Only the session that was asked can send them.' });
  let d;
  try { d = checkdrafts.answered(sf, body || {}); } catch (e) { return sendJson(res, e.status || 400, { error: e.message }); }
  if (!d) return sendJson(res, 403, { error: 'Nobody is asking this session for its done-when now.' });
  console.log(`desk: ${sf} sent its done-when, ${d.checks.length} check${d.checks.length === 1 ? '' : 's'}`);
  wantTick = true; setTimeout(tick, 30);
  return sendJson(res, 200, { ok: true, checks: d.checks.length, outcome: d.outcome });
}

// Why a session has no chat to give now. `soon`: it comes by itself (a Claude Code session that has not written its
// transcript yet, or one whose transcript is being brought from its machine), so the client reads again until it does.
function noChatYet(b, file) {
  if (!b) return { error: word('desk.chatCantRead') };
  if (sessionMachine(b.s)) return { error: `Its chat is on its way from ${sessionMachine(b.s)}.`, soon: true };
  if (b.s.program || !['claude', 'codex'].includes(asst.kindOf(b.s.assistant))) return { error: 'No chat for that session: Ravenry reads the chats of Claude Code and Codex sessions.' };
  return file ? { error: word('desk.chatCantRead') } : { error: word('desk.chatSoon'), soon: true };
}

// A session's chat, for GET /api/desk/chat and /api/desk/chat/image (see
// handleRequest): its session by the Desk's key, its transcript the one this
// tick read (a Claude Code transcript on this Mac only), its pane's cards
// from the checkpoints store, the session a hand-off came from in the
// hand-off markers, and while it works the Desk's own Now line as the live step.
async function deskChat(req, res, p, url) {
  const key = String(url.searchParams.get('key') || '');
  const b = key ? boardTabs.find((x) => sidebar.sessionKey(x.project.id, x.s) === key) : null;
  const file = b && b.s.transcript && b.s.transcript.path;
  if (!file || !(chat.isChatFile(file) || places.isMirroredTranscript(file))) return sendJson(res, 404, noChatYet(b, file));
  if (p === '/api/desk/chat/image') {
    const pic = chat.chatImage(file, url.searchParams.get('ref') || '');
    if (!pic) return sendJson(res, 404, { error: 'Not a picture of this session\'s chat.' });
    res.writeHead(200, { 'Content-Type': pic.type, 'Content-Length': pic.bytes.length, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    return res.end(pic.bytes);
  }
  const pane = paneOfSurface(b.s.surfaceId);
  // Its cards by pane and machine (a pane is named on its own machine, docs/REMOTE.md F3).
  const machine = sessionMachine(b.s) || null;
  if (machine && !places.isMirroredTranscript(file)) return sendJson(res, 404, noChatYet(b, file));
  const cards = pane ? checkpoints.list({ all: true }).filter((c) => c.pane === pane && (c.machine || null) === machine) : [];
  const row = snapshot.desk && Array.isArray(snapshot.desk.sessions) ? snapshot.desk.sessions.find((x) => x.key === key) : null;
  const running = row ? row.group === 'moving' : b.s.state === 'working';
  // Its machine away: the chat ends with that state (awayChat), never a live step that is not moving.
  const live = row && row.group === 'moving' && row.now && !row.away ? { text: row.now, at: row.nowAt, tool: row.nowTool, since: row.nowSince || null, from: row.nowFrom || null, bg: row.nowBg || null } : null;
  const since = row && row.group === 'moving' ? row.nowSince || null : null;
  let markers = null;
  const earlierOf = (sid) => { if (!markers) markers = handoff.listMarkers(); for (const m of markers.values()) if (m.resumeSessionId === sid) return m.sessionId; return null; };
  const before = url.searchParams.get('before');
  // What is new since the client's last read (`tail`, the `next` it gave): a chat open while its session writes.
  const tail = url.searchParams.get('tail');
  const page = chat.chatPage(file, { before, limit: url.searchParams.get('limit'), cards, earlierOf, running, live, since, tail });
  // Its file named but not written yet: it comes (noChatYet).
  if (!page) return before || tail ? sendJson(res, 400, { error: 'That cursor is not one of this chat\'s.' }) : sendJson(res, 404, noChatYet(b, fs.existsSync(file) ? file : null));
  // Read: its transcript's writes told on every stream for a while (event chat), so it reads them as they come.
  chatwatch.watch(key, file);
  // On another machine: each reply's files, looked up there (docs/REMOTE.md, the files inline picture A).
  if (machine) await madeFilesOf(page.items, machine, b);
  return sendJson(res, 200, { ok: true, key, sessionId: b.s.sessionId || null, ...(machine ? { machine, ...awayChat(key, machine) } : {}), ...page });
}

// A remote session's folder there, its home there and its project's folder:
// where its named files are resolved and what GET /api/desk/file serves.
function placeOfSession(b) {
  const machine = sessionMachine(b.s) || null;
  const t = b.s.transcript;
  const cwd = (t && t.cwd) || b.s.cwd || b.project.folder || null;
  return { machine, cwd, home: machine ? homes.allHomes()[machine] || null : null, roots: [cwd, b.project.folder].filter((x) => typeof x === 'string' && path.posix.isAbsolute(x)) };
}
// "cd there in a new tab" in Trace's files column (docs/REMOTE.md, the files picture A): a shell in a new pane on the
// machine a session runs on, in the folder of one of its files (its own folder, its project's, or one inside them).
//   POST /api/desk/shell  { key, folder }  ->  { ok, surfaceId, pane, machine, folder }
//   POST /api/desk/shell  { surfaceId, text }: a line typed into a shell opened so (the phone's Live screen box)
const deskShells = new Map(); // surfaceId -> { key, machine, folder }
async function deskShell(req, res) {
  let body;
  try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  if (body && body.surfaceId != null) {
    const sh = deskShells.get(String(body.surfaceId));
    if (!sh) return sendJson(res, 404, { error: 'That is not a shell opened from a session\'s files.' });
    const text = String(body.text == null ? '' : body.text).replace(/[\r\n]+/g, ' ').slice(0, 4000);
    const r = await typeLine(String(body.surfaceId).slice('ravenry:'.length), text, req.mcPhone ? 'phone' : 'desk');
    if (!r.ok) return sendJson(res, 502, { error: r.err || `${sh.machine} did not take it.` });
    return sendJson(res, 200, { ok: true });
  }
  const key = String((body && body.key) || '');
  const b = key ? boardTabs.find((x) => sidebar.sessionKey(x.project.id, x.s) === key) : null;
  if (!b) return sendJson(res, 404, { error: 'No such session on the board.' });
  const pl = placeOfSession(b);
  if (!pl.machine) return sendJson(res, 409, { error: 'It runs on this Mac: open its folder in a tab here.' });
  const folder = typeof body.folder === 'string' ? path.posix.normalize(body.folder) : '';
  const bare = (x) => String(x || '').replace(/\/+$/, '').replace(/^\/private(?=\/var\/|\/tmp\/)/, '');
  if (!path.posix.isAbsolute(folder) || !pl.roots.some((r) => bare(folder) === bare(r) || bare(folder).startsWith(bare(r) + '/'))) return sendJson(res, 403, { error: 'Only a folder of its work there.' });
  const r = await rdOpenTab({ machine: pl.machine, cwd: folder, label: path.posix.basename(folder) || pl.machine });
  if (!r.ok) return sendJson(res, 502, { error: r.err || `${pl.machine} did not open a tab.` });
  console.log(`desk: a shell opened on ${pl.machine} in a folder of ${key}'s work`);
  deskShells.set(r.surfaceId, { key, machine: pl.machine, folder });
  return sendJson(res, 200, { ok: true, surfaceId: r.surfaceId, pane: r.pane && r.pane.id, machine: pl.machine, folder });
}

// What is known of files there, kept 5 s (a chat read again as its session writes asks again).
const madeStats = new Map(); // machine + path -> { at, v }
async function statThere(machine, paths) {
  const now = Date.now();
  const want = paths.filter((p) => { const c = madeStats.get(machine + '\0' + p); return !c || now - c.at > 5000; });
  if (want.length) for (const x of await places.statFiles(machine, want)) madeStats.set(machine + '\0' + x.path, { at: now, v: x });
  if (madeStats.size > 2000) for (const k of [...madeStats.keys()].slice(0, 500)) madeStats.delete(k);
  return new Map(paths.map((p) => [p, (madeStats.get(machine + '\0' + p) || {}).v || null]));
}
// The file a reply or Trace names, as a client draws it: its name, its path
// there and said against that machine's home, its size and type, whether it
// is a picture, and the URL that fetches it.
// A file's path in its project (or its session's folder), as written there; its name when it is elsewhere.
const relIn = (p, roots) => {
  const bare = (x) => String(x || '').replace(/\/+$/, '').replace(/^\/private(?=\/var\/|\/tmp\/)/, '');
  for (const r of [].concat(roots || []).filter(Boolean)) if (bare(p).startsWith(bare(r) + '/')) return bare(p).slice(bare(r).length + 1);
  return path.posix.basename(p);
};
function fileView(key, machine, p, st, { root = null, ...extra } = {}) {
  const type = madefiles.typeOf(p);
  return {
    name: path.posix.basename(p), path: p, short: homes.sayFolder(p, machine), machine, rel: relIn(p, root), size: st && st.size != null ? st.size : null, modifiedAt: (st && st.modifiedAt) || null,
    type, picture: madefiles.isPicture(type), url: `/api/desk/file?key=${encodeURIComponent(key)}&path=${encodeURIComponent(p)}`, ...extra,
  };
}
// Replaces each reply's `made` (the paths it names) with the files that are there, in order.
async function madeFilesOf(items, machine, b) {
  const pl = placeOfSession(b);
  const key = sidebar.sessionKey(b.project.id, b.s);
  const all = [];
  for (const it of items || []) if (it.kind === 'reply' && it.made) { it.made = [...new Set(it.made.map((x) => madefiles.resolveNamed(x, pl.cwd, pl.home)).filter(Boolean))]; all.push(...it.made); }
  if (!all.length) return;
  const st = await statThere(machine, [...new Set(all)]);
  // A picture's size in pixels, under it (the files inline picture A: "2880 x 1800 · 2.1 MB"), from its header there.
  const px = await pixelsThere(machine, [...new Set(all)].filter((p) => st.get(p) && st.get(p).type === 'file' && madefiles.isPicture(madefiles.typeOf(p))), st);
  for (const it of items) if (it.kind === 'reply' && it.made) {
    it.files = it.made.filter((p) => st.get(p) && st.get(p).type === 'file').map((p) => fileView(key, machine, p, st.get(p), { root: [b.project.folder, pl.cwd], ...(px.get(p) || {}) }));
    delete it.made;
  }
}
// Each picture's { width, height }, read from its first 64 KiB through that machine's daemon once per version of it.
const madePixels = new Map(); // machine + path -> { stamp, v }
async function pixelsThere(machine, paths, st) {
  const out = new Map();
  for (const p of paths.slice(0, 24)) {
    const s = st.get(p);
    const stamp = `${s.size}|${s.modifiedAt || ''}`;
    const k = machine + '\0' + p;
    let c = madePixels.get(k);
    if (!c || c.stamp !== stamp) { c = { stamp, v: madefiles.pixelSize(await places.headOf(machine, p)) }; madePixels.set(k, c); }
    if (c.v) out.set(p, c.v);
  }
  if (madePixels.size > 1000) for (const k of [...madePixels.keys()].slice(0, 250)) madePixels.delete(k);
  return out;
}

// Trace's files for a session on another machine, newest first: each file
// its calls wrote (new) or edited (changed, with the lines added and taken
// out), the files its last reply names, and the ones the person sent to its
// project's .inbox there (yours); each as it is there now (a gone one left
// out), at most 60.
async function traceFiles(b, page) {
  const pl = placeOfSession(b);
  const key = sidebar.sessionKey(b.project.id, b.s);
  const seen = new Map();
  const add = (p, x) => { if (p && !seen.has(p)) seen.set(p, x); };
  for (const c of [...(page.calls || [])].reverse()) {
    if (c.kind !== 'edit' || !c.arg || c.cls === 'bad') continue;
    const p = madefiles.resolveNamed(c.arg, pl.cwd, pl.home);
    add(p, c.res && c.res.created ? { state: 'new', at: c.at || null } : { state: 'changed', at: c.at || null, ...(c.res && c.res.add != null ? { add: c.res.add, del: c.res.del || 0 } : {}) });
  }
  if (page.reply) for (const n of madefiles.namedIn(page.reply.text)) add(madefiles.resolveNamed(n, pl.cwd, pl.home), { state: 'new', at: page.reply.at || null });
  // What the person sent: the hub's copies of its project's .inbox there.
  const inboxThere = b.project.folder ? path.posix.join(b.project.folder, '.inbox') : null;
  const kept = inboxThere ? places.localPath(pl.machine, inboxThere) : null;
  if (kept) {
    let names = [];
    try { names = fs.readdirSync(kept).filter((n) => !n.startsWith('.') && !n.endsWith('.stamp') && !n.endsWith('.held')); } catch { /* none sent */ }
    for (const n of names) { let at = null; try { at = fs.statSync(path.join(kept, n)).mtime.toISOString(); } catch { /* gone */ } add(path.posix.join(inboxThere, n), { state: 'yours', at }); }
  }
  const list = [...seen.entries()].sort((a, b2) => (Date.parse(b2[1].at || '') || 0) - (Date.parse(a[1].at || '') || 0)).slice(0, 60);
  const st = await statThere(pl.machine, list.map(([p]) => p));
  const there = list.filter(([p]) => st.get(p) && st.get(p).type === 'file');
  const px = await pixelsThere(pl.machine, there.map(([p]) => p).filter((p) => madefiles.isPicture(madefiles.typeOf(p))), st);
  return there.map(([p, x]) => fileView(key, pl.machine, p, st.get(p), { ...x, root: [b.project.folder, pl.cwd], ...(px.get(p) || {}) }));
}

// A file a session on another machine made, named or was sent, served
// through that machine's daemon (server/places.mjs fetches it once into the
// mirror): GET /api/desk/file?key=<session>&path=<its path there>[&download=1].
// Only a file in its folder or its project's (or their .inbox).
async function deskFile(req, res, url) {
  const key = String(url.searchParams.get('key') || '');
  const b = key ? boardTabs.find((x) => sidebar.sessionKey(x.project.id, x.s) === key) : null;
  if (!b) return sendJson(res, 404, { error: 'No such session on the board.' });
  const pl = placeOfSession(b);
  const p = path.posix.normalize(String(url.searchParams.get('path') || ''));
  if (!pl.machine) return sendJson(res, 404, { error: 'Its files are on this Mac: open them in Finder.' });
  if (!path.posix.isAbsolute(p) || !pl.roots.some((r) => p.startsWith(r.replace(/\/+$/, '') + '/'))) return sendJson(res, 403, { error: 'Only a file in its folder is served.' });
  // A file the person added while its machine was away: held here until it goes (heldOf), served from here.
  const held = heldOf(pl.machine, p);
  const got = held ? { ok: true, local: held, size: fs.statSync(held).size } : await places.fetchFile(pl.machine, p);
  if (!got.ok) return sendJson(res, got.status || 502, { error: got.error });
  const type = madefiles.serveType(p);
  const download = url.searchParams.get('download') === '1' || !madefiles.servesInline(type);
  const name = path.posix.basename(p);
  res.writeHead(200, {
    'Content-Type': download && !madefiles.servesInline(type) ? 'application/octet-stream' : type, 'Content-Length': got.size, 'Cache-Control': 'private, max-age=60', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${name.replace(/[^\w.@+-]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
  });
  fs.createReadStream(got.local).pipe(res);
}

// What a session did, for the phone's Trace page: GET /api/desk/trace,
// /api/desk/trace/output and /api/desk/trace/image (see handleRequest). Its
// session by the Desk's key; the calls from its transcript (server/trace.mjs,
// a Claude Code transcript on this Mac only); the steps of the plan of its
// piece of work as the brief has them now (planfmt derive, with the gates the
// person passed), each with its done time (its last Proof line's), so the
// page puts each call under the step that was open then (public/desk-view.js
// traceGroups); its last reply, and while it works the Desk's own Now line.
async function deskTrace(req, res, p, url) {
  const key = String(url.searchParams.get('key') || '');
  const b = key ? boardTabs.find((x) => sidebar.sessionKey(x.project.id, x.s) === key) : null;
  if (!b) return sendJson(res, 404, { error: 'No such session on the board.' });
  const file = b.s.transcript && b.s.transcript.path;
  // A session on another machine reads its transcript's mirror (server/places.mjs) as a local one reads its own.
  const local = !!file && (chat.isClaudeTranscript(file) || places.isMirroredTranscript(file));
  if (p !== '/api/desk/trace') {
    const ref = url.searchParams.get('ref') || '';
    if (!local) return sendJson(res, 404, { error: 'Ravenry reads what a session did from its Claude Code transcript on this Mac.' });
    if (p === '/api/desk/trace/image') {
      const pic = trace.traceImage(file, ref);
      if (!pic) return sendJson(res, 404, { error: 'Not a picture this session looked at.' });
      res.writeHead(200, { 'Content-Type': pic.type, 'Content-Length': pic.bytes.length, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
      return res.end(pic.bytes);
    }
    const out = trace.traceOutput(file, ref);
    if (!out) return sendJson(res, 404, { error: 'Not a call of this session.' });
    return sendJson(res, 200, { ok: true, ...out });
  }
  const pid = b.project.id;
  const pr = (snapshot.projects || []).find((x) => x.id === pid) || null;
  const wid = works.workOf(pid, b.s.surfaceId);
  const w = wid ? (snapshot.works || []).find((x) => x.id === wid) || null : null;
  let plan = null;
  const o = w && pr && pr.brief ? (pr.brief.plan || []).find((x) => x && x.plan && x.title === w.title) : null;
  if (o) {
    const d = derive(o, { working: !!w.working, gates: gates.forPlan(pr.brief.file, o) });
    plan = {
      title: d.title, goal: d.goal || null, state: d.state, startedAt: d.startedAt, current: d.current, total: d.total,
      steps: d.steps.map((s) => ({
        n: s.n, kind: s.kind, state: s.state, text: s.text, at: s.at,
        proof: s.proofs.length ? { type: s.proofs[s.proofs.length - 1].type, text: s.proofs[s.proofs.length - 1].text, path: s.proofs[s.proofs.length - 1].path || null } : null,
        answer: s.answer ? s.answer.text : null,
        taken: (s.arms.find((a) => a.state === 'done') || {}).cond || null,
      })),
    };
  }
  const before = url.searchParams.get('before');
  // A worker on cards (server/workers.mjs callsOf): its calls from its stream, the person's answers and steers among them.
  const wrec = workers.byPane(b.s.surfaceId);
  const fromStream = wrec && !wrec.endedAt ? workers.callsOf(wrec) : null;
  const page = fromStream ? { calls: fromStream.calls, before: null, first: fromStream.first, reply: fromStream.reply } : local ? trace.tracePage(file, { before, limit: url.searchParams.get('limit') }) : null;
  if (local && !page) return sendJson(res, before ? 400 : 404, { error: before ? 'That cursor is not one of this session\'s.' : 'That session\'s transcript cannot be read.' });
  const row = snapshot.desk && Array.isArray(snapshot.desk.sessions) ? snapshot.desk.sessions.find((x) => x.key === key) : null;
  const running = row ? row.group === 'moving' : b.s.state === 'working';
  if (fromStream) {
    return sendJson(res, 200, {
      ok: true, key, project: pid, projectName: (pr && pr.name) || b.project.name || pid, surfaceId: b.s.surfaceId,
      title: w ? w.title : (b.s.topic || ''), work: w ? { id: w.id, state: w.state } : null, plan,
      local: true, machine: null, stream: b.s.stream || null,
      calls: page.calls, before: null, first: page.first, reply: page.reply, running, live: running && row && row.now ? row.now : null, liveBg: running && row ? row.nowBg || null : null,
      // The Mac's Trace (the trace picture A): what it did this turn beside its live log, both from its trace.jsonl.
      turn: fromStream.turn, turnCalls: fromStream.turnCalls, log: fromStream.log,
    });
  }
  // On another machine: Trace's files column (the files picture A), what it made, changed and was sent there.
  const files = sessionMachine(b.s) && page ? await traceFiles(b, page) : null;
  return sendJson(res, 200, {
    ok: true, key, project: pid, projectName: (pr && pr.name) || b.project.name || pid, surfaceId: b.s.surfaceId,
    title: w ? w.title : (b.s.topic || ''), work: w ? { id: w.id, state: w.state } : null, plan,
    local, machine: sessionMachine(b.s) || null, ...(sessionMachine(b.s) ? { machineKind: machines.kindOf(sessionMachine(b.s)) } : {}), ...(files ? { files } : {}),
    calls: page ? page.calls : [], before: page ? page.before : null, first: page ? page.first : null,
    reply: page ? page.reply : null, running, live: running && row && row.now ? row.now : null, liveBg: running && row ? row.nowBg || null : null,
  });
}

// What a session says the person does next (`ravenry next "..."`, or
// `--clear`, server/sessionnext.mjs). Open to programs, but only from the
// pane of a session on the board: the caller's pane as `ravenryd peer`
// judges it, never a pane the body names. It shows on the Desk under Needs
// you next; nothing runs.
//   POST /api/desk/next  { text } or { clear: true }
async function deskNext(req, res) {
  let body;
  try { body = await jsonBody(req, 2e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const caller = (await person.callerPane(req, term.ravenryBin())).pane;
  const NOT = 'Only a session on the board can say what the person does next, from its own pane: run ravenry next there.';
  if (!caller || caller === '?') return sendJson(res, 403, { error: NOT });
  let found = null;
  for (const pr of snapshot.projects || []) for (const x of pr.sessions || []) if (!found && works.liveForDesk(x) && paneOfSurface(x.surfaceId) === caller) found = { pr, x };
  if (!found) return sendJson(res, 403, { error: NOT });
  const sf = found.x.surfaceId;
  if (body && body.clear === true) {
    const had = sessionnext.drop(sf);
    if (had) console.log(`desk: ${sf} took back its next step`);
    wantTick = true; setTimeout(tick, 30);
    return sendJson(res, 200, { ok: true, cleared: true, had });
  }
  let v;
  try { v = sessionnext.set(found.pr.id, sf, body && body.text); } catch (e) { return sendJson(res, e.status || 400, { error: e.message }); }
  console.log(`desk: ${sf} said what the person does next`);
  wantTick = true; setTimeout(tick, 30);
  return sendJson(res, 200, { ok: true, cleared: false, next: v });
}

// A session asks for its own fresh session (`ravenry handoff`, server/
// handoffnow.mjs selfRequest): tools or MCP servers that load only when a
// session starts, a setting that applies at start, a clean context. Open to
// programs, but only from the pane of a session on the board, for that
// session (the caller's pane as `ravenryd peer` judges it, never one the
// body names). Its hand-off written since the person's last prompt, the
// fresh session starts once this turn ends; not written, the answer says to
// write it, and the stop at the end of the turn asks for it if it is still
// missing. `why` (its --why) is shown on the hand-off card.
//   POST /api/desk/handoff  { why? }
async function deskHandoff(req, res) {
  let body;
  try { body = await jsonBody(req, 2e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
  const why = String((body && body.why) || '').replace(/\s+/g, ' ').trim();
  if (Buffer.byteLength(why) > handoffnow.SELF_WHY_MAX) return sendJson(res, 400, { error: `--why takes ${handoffnow.SELF_WHY_MAX} bytes at most: say in one line why a fresh session is needed.` });
  const caller = (await person.callerPane(req, term.ravenryBin())).pane;
  const NOT = 'Only a session on the board can ask for its own fresh session, from its own pane: run ravenry handoff there.';
  if (!caller || caller === '?') return sendJson(res, 403, { error: NOT });
  let found = null;
  for (const pr of snapshot.projects || []) for (const x of pr.sessions || []) if (!found && x.live && x.sessionId && paneOfSurface(x.surfaceId) === caller) found = { p: pr, s: x };
  if (!found) return sendJson(res, 403, { error: NOT });
  const { p, s } = found;
  const sid = s.sessionId;
  const e = ev.all.get(sid) || {};
  const prev = handoff.readMarker(sid);
  const cwd = e.cwd || (prev && prev.cwd) || null;
  const target = cwd ? targetFor(cwd, s.workspaceId, p.id) : null;
  const settings = reg.settings || {};
  const r = handoffnow.selfRequest({
    session: { sessionId: sid, workspaceId: s.workspaceId, surfaceId: s.surfaceId, kind: asst.kindOf(s.assistant) },
    prev, target, cwd, transcriptPath: e.transcriptPath || (prev && prev.transcriptPath) || null,
    ctx: s.ctx || {}, settings, why,
    decisions: (() => { try { return decisions.promptBlock((target && target.projectId) || p.id); } catch { return ''; } })(),
    log: (line) => console.log(line),
  });
  if (r.refused) return sendJson(res, 409, { error: r.refused });
  markers.set(sid, handoff.readMarker(sid));
  wantTick = true; setTimeout(tick, 30);
  const say = r.written ? (settings.handoffAutoStart !== false ? handoffnow.SELF_SAY.written : handoffnow.SELF_SAY.writtenStart) : handoffnow.SELF_SAY.notWritten;
  return sendJson(res, 200, { ok: true, state: r.state, written: r.written, say, ...(r.ask ? { ask: r.ask } : {}), ...(target && target.file ? { file: target.file } : {}) });
}

// The pane a session runs in: its own (a Ravenry tab), else its worktree's.
function paneOfSurface(surfaceId) {
  if (term.kindOf(surfaceId) === 'ravenry') return surfaceId.slice('ravenry:'.length);
  const w = worktrees.bySurface(surfaceId);
  return (w && w.pane) || null;
}

const draftWords = (x) => String(x || '').replace(/\s+/g, ' ').trim();

// The person's half-typed draft in a session's prompt, sent or cleared from
// the Desk. Only the person's own text: a fresh read must show the same
// words the Desk showed (`expect`), and a styled read (else the probe) must
// call it typed text, not the assistant's dim suggestion. Send presses
// Enter; Clear presses Backspace once for each character, then reads the
// prompt back.
async function draftWrite(projectId, surfaceId, act, expect, by) {
  const at = await sessionTab(projectId, surfaceId, by);
  if (!at.ok) return at;
  const { project, tab, where } = at;
  const raw0 = await term.readScreen(tab, 40);
  const kind = assistantOf(projectId, surfaceId, raw0);
  const read = async () => asst.parseScreen(await term.readScreen(tab, 40), kind);
  const screen = asst.parseScreen(raw0, kind);
  if (!screen.claudeLive) return { ok: false, status: 409, error: `No ${asst.of(kind).SHORT} session is running in that tab, so its prompt was left alone.` };
  if (screen.dialog) return { ok: false, status: 409, error: `A choice is open on screen in ${where}, so its prompt was left alone. Answer the choice first.` };
  if (!screen.draft) return act === 'clear' ? { ok: true, cleared: 0 } : { ok: false, status: 409, error: 'Its prompt is empty now, so nothing was sent.' };
  if (expect != null && draftWords(expect) !== draftWords(screen.draft)) return { ok: false, status: 409, error: `The text in its prompt changed since the Desk showed it, so it was left alone. Look at it again.` };
  const v = await asst.surePrompt(kind, tab, screen);
  if (v.kind === 'suggestion') return { ok: false, status: 409, error: `The text in its prompt is ${asst.of(kind).SHORT}'s own suggestion, not your draft, so it was left alone.` };
  if (v.kind !== 'draft') return { ok: false, status: 409, error: `The board could not tell whether the text in its prompt is your draft (${v.error || 'no answer'}), so it was left alone. Look at it in ${where}.` };
  if (act === 'send') {
    const k = await term.pressKey(tab, 'enter');
    if (!k.ok) return { ok: false, status: 502, error: `${where} refused Enter: ${k.err || 'no answer'}` };
    return { ok: true, sent: screen.draft };
  }
  // Clear: in a Ravenry pane the cursor goes to its end first, one Right a character (2026-12-04: `""`, Left and a
  // paste left it before the closing quote, and Backspace from there left that quote), then one Backspace a
  // character, twice at most.
  if (term.kindOf(tab.surfaceId) === 'ravenry') {
    for (let i = 0; i < Math.min(screen.draft.length, 4000); i++) {
      const k = await term.pressKey(tab, 'right');
      if (!k.ok) break;
    }
  }
  for (let round = 0; round < 2; round++) {
    const left = round === 0 ? screen.draft : (await read()).draft;
    if (!left) return { ok: true, cleared: screen.draft.length };
    for (let i = 0; i < Math.min(left.length, 4000); i++) {
      const k = await term.pressKey(tab, 'backspace');
      if (!k.ok) return { ok: false, status: 502, error: `${where} refused Backspace: ${k.err || 'no answer'}` };
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  const after = await read();
  if (after.draft) return { ok: false, status: 502, error: `Part of the draft is still in its prompt ("${draftWords(after.draft).slice(0, 60)}"). Clear the rest in ${where}.` };
  return { ok: true, cleared: screen.draft.length, project: project.id };
}

// Make it a piece of work (the Desk, a session selected): the done-when
// checks the person wrote become a plan in the project's brief, started and
// frozen now (planrun.writeStart, as New work starts one, alongside a plan
// that runs), and the session joins it as it is (works.promote, how
// 'session'). No model is asked; the session gets one line saying where its
// checks are (works.makeLine).
async function worksMake(req, res, body) {
  const project = findProject(body.projectId);
  if (!project) return sendJson(res, 404, { error: 'No such project.' });
  const snapP = snapshot.projects.find((x) => x.id === project.id);
  const s = snapP && snapP.sessions.find((x) => x.surfaceId === body.surfaceId);
  if (!s) return sendJson(res, 404, { error: 'That session is no longer on the board.' });
  if (!works.liveForDesk(s)) return sendJson(res, 409, { error: 'That session has ended or handed off, so it cannot become a piece of work.' });
  if (works.workOf(project.id, s.surfaceId)) return sendJson(res, 409, { error: 'That session is part of a piece of work already.' });
  const checks = (Array.isArray(body.checks) ? body.checks : []).map((c) => oneLine(String(c ?? '')).slice(0, 300)).filter(Boolean);
  if (!checks.length) return sendJson(res, 400, { error: 'Give it at least one done-when check.' });
  if (checks.length > 12) return sendJson(res, 400, { error: 'Twelve done-when checks at most.' });
  let file, started;
  try { ({ file, started } = briefToWrite(project)); } catch (e) { return sendJson(res, e.status || 500, { error: e.message }); }
  const title = oneLine(String(body.title || s.topic || 'Session work')).slice(0, 120) || 'Session work';
  const d = { mode: 'session', title, goal: oneLine(String(body.goal || title)).slice(0, 300), refs: [], steps: checks.map((text) => ({ kind: 'done', text })) };
  try {
    const w = planrun.writeStart(file, d, { alongside: true });
    const b = readBrief(file);
    const o = b && b.plan.find((x) => x.plan && x.title === w.title);
    if (!o) return sendJson(res, 500, { error: 'The plan was written, but the brief does not read it back.' });
    const workId = works.promote(project.id, file, o, { how: 'session', surfaceId: s.surfaceId, sessionId: s.sessionId || null });
    // A done-when it drafted is the person's now: set, so no longer kept.
    checkdrafts.drop(s.surfaceId);
    console.log(`works: a session of ${project.name} made a piece of work, "${w.title}", ${checks.length} done-when check${checks.length > 1 ? 's' : ''} frozen (${req.mcPhone ? 'phone' : 'board'})`);
    wantTick = true; setTimeout(tick, 30);
    // The session is told in one line where its checks are, and to prove
    // each one there (typed as the person's, the composer's way in). The
    // piece of work stands whether or not the line got through.
    const told = await sendMessage({ projectId: project.id, surfaceId: s.surfaceId, text: works.makeLine(w.title, path.basename(file)), by: 'desk', kind: 'checks' }).catch((e) => ({ ok: false, error: e.message }));
    console.log(`works: ${told.ok ? `told the session where its checks are (${told.delivered})` : `could not tell the session where its checks are: ${told.error}`}`);
    return sendJson(res, 200, { ok: true, workId, title: w.title, checks: checks.length, told: !!told.ok, ...(told.ok ? {} : { toldError: told.error || null }), ...(started ? { briefStarted: started } : {}) });
  } catch (e) { return sendJson(res, e.status || 500, { error: e.message || String(e) }); }
}

// A proof's picture: only a path a Proof line of this project's plan names,
// or one of its References (or of the draft being planned), and only while
// it passes the picture rules (the project's folder or its current
// session's scratchpad, 15 MB, 30 days; server/pictures.mjs).
function planPicture(project, rel) {
  const snap = snapshot.projects.find((x) => x.id === project.id);
  if (!snap || !rel) return null;
  const proof = !!snap.plan && snap.plan.steps.some((s) => s.proofs.some((x) => x.type === 'shot' && x.path === rel));
  const ref = (!!snap.plan && (snap.plan.refs || []).some((r) => r.path === rel)) || ((planner.get(project.id) || {}).refs || []).some((r) => r.rel === rel);
  if (!proof && !ref) return null;
  const prim = snap.sessions.find((x) => x.surfaceId === snap.primary);
  const roots = pictures.rootsFor(project.folder, prim && prim.sessionId ? [prim.sessionId] : []);
  const bp = registry.briefPath(project);
  const cands = rel.startsWith('~/') ? [path.join(HOME, rel.slice(2))] : path.isAbsolute(rel) ? [rel] : [project.folder && path.resolve(project.folder, rel), bp && path.resolve(path.dirname(bp), rel)].filter(Boolean);
  for (const abs of cands) { const f = pictures.checkFile(abs, roots); if (f) return f.abs; }
  return null;
}

// Who acts as the person (server/person.mjs): a request that stands for a
// person's decision, from a program inside a ravenryd pane or in an ssh
// session on this machine, gets 403 and changes nothing. Returns true when
// it answered.
async function refusedAsPerson(req, res, p) {
  const r = person.personRoute(req.method, p);
  if (!r) return false;
  const who = await person.fromPerson(req, term.ravenryBin(), { strict: !!r.strict, daemons: term.ravenryDaemonsHere });
  if (who.ok) return false;
  console.log(`refused ${r.strict ? 'a checkpoint answer' : `${req.method} ${p}`}: ${who.why}`);
  sendJson(res, 403, { error: `${person.refusal(r)} This request was refused: ${who.why}.`, notPerson: true });
  return true;
}

// Phone access gate (server/phone.mjs). Returns true when it answered.
// On the phone port (server/phonetls.mjs, docs/PHONE.md section 2) every
// request is a phone's: it carries a device token, except the pairing and
// hello, and nothing there is ever the Mac, loopback included.
const PHONE_OFF = 'Phone access is off on the computer. Turn it on there, then scan the code again.';
function gate(req, res, url) {
  if (req.mcTls) {
    const open = (req.method === 'POST' && url.pathname === '/api/phone/pair') || (req.method === 'GET' && url.pathname === '/api/phone/hello');
    const c = phone.check(req);
    if (c.ok) { req.mcPhone = c.hash; req.mcDevice = c.id; return false; }
    if (open) { req.mcPairing = req.method === 'POST'; return false; }
    sendJson(res, 401, { error: c.had ? phone.SIGNED_OUT : phone.NOT_SIGNED_IN, signedOut: true });
    return true;
  }
  if (!phone.hostOk(req.headers.host, PORT)) {
    res.writeHead(421, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('Misdirected request: this board answers only to localhost or its own Wi-Fi address.\n');
    return true;
  }
  if (phone.isLoopback(req)) { req.mcLocal = true; return false; }
  // From the Wi-Fi, the browser path (the QR's `/?k=` sign-in, then its
  // cookie or a Bearer token) opens only while phone access is on, the
  // switch the phone port follows (docs/PHONE.md section 2).
  if (!phone.access()) {
    const page = req.method === 'GET' && (url.pathname === '/' || url.pathname.endsWith('.html'));
    if (page) phone.signedOutPage(res, 403, PHONE_OFF);
    else sendJson(res, 403, { error: PHONE_OFF });
    return true;
  }
  if (req.method === 'GET' && url.pathname === '/' && url.searchParams.has('k')) {
    phone.signIn(req, res, url.searchParams.get('k') || '');
    return true;
  }
  const c = phone.check(req);
  if (c.ok) { req.mcPhone = c.hash; req.mcDevice = c.id; return false; }
  const page = req.method === 'GET' && (url.pathname === '/' || url.pathname.endsWith('.html'));
  if (page) phone.signedOutPage(res, 401, c.had ? phone.SIGNED_OUT : phone.NOT_SIGNED_IN);
  else sendJson(res, 401, { error: phone.SIGNED_OUT, signedOut: true });
  return true;
}

// The QR card and New key: the Mac only, never a phone. While phone
// access is on it also pairs the app (docs/PHONE.md section 3).
const PHONE_PORT = phonetls.phonePort(PORT);
// The hosts: the Wi-Fi's, then Ravenry's own device on the person's
// Tailscale (its MagicDNS name, its 100.x address: server/tailnet.mjs), then
// this Mac's own Tailscale addresses (the Tailscale app's, only while it is
// connected: phonetls.systemTailscale), then RAVENRY_PHONE_HOSTS.
function phoneApp() { return { port: PHONE_PORT, pin: phonetls.identity().pin, hosts: phone.phoneHosts([...tailnet.hosts(), ...phonetls.systemTailscale()]) }; }
function phoneCard(opts = {}) { return { ok: true, ...phone.card(PORT, phone.access() ? phoneApp() : null, opts), port: PHONE_PORT, wifi: (phone.lanAddresses()[0] || {}).address || null, systemTailscale: phonetls.systemTailscale().length > 0, away: tailnet.card() }; }

// After New key, live streams held by phones end, so their pages find out;
// with a device id, only that device's (revoked, or signed out).
function dropPhoneStreams(device = null) {
  for (const res of clients) if (res.mcPhone && (!device || res.mcDevice === device)) { clients.delete(res); try { res.end(); } catch { /* gone */ } }
}

// The phone port follows the phone access switch.
// Phone access on: the phone port, and the board's port on the network's
// addresses too; off: neither (server/boardlisten.mjs).
function syncPhonePort() {
  if (phone.access()) phonetls.start(PHONE_PORT, handleRequest, handleUpgrade);
  else phonetls.stop();
  // The Mac on the Wi-Fi by Bonjour while phone access is on, so a phone
  // finds it after its address changes (server/nearby.mjs).
  if (phone.access()) nearby.start({ pin: phonetls.identity().pin, port: PHONE_PORT, bind: hubBind() });
  else nearby.stop();
  if (boardPort) boardPort.sync(phone.access());
  // Away from home: Ravenry's device on the person's Tailscale runs only while phone access is on too.
  tailnet.sync();
}

// An app's alerts reach its live streams too (server/push.mjs).
push.onLive((device, msg) => {
  const j = JSON.stringify(msg);
  for (const res of clients) if (res.mcDevice === device) res.write(`event: phone\ndata: ${j}\n\n`);
});

// The phone's own routes (docs/PHONE.md section 3): hello and pairing on
// the phone port, then what a signed-in device asks about itself. Returns
// true when it answered.
async function phoneDeviceRoute(req, res, p) {
  if (req.method === 'GET' && p === '/api/phone/hello') return sendJson(res, 200, { ok: true, name: phone.hubName(), api: 1, port: PHONE_PORT }), true;
  if (req.method === 'POST' && p === '/api/phone/pair') {
    if (await refusedAsPerson(req, res, p)) return true;
    if (!req.mcTls) return sendJson(res, 404, { error: `Pair on the phone port (${PHONE_PORT}).` }), true;
    let body;
    try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }), true; }
    const r = phone.pair({ ...body, ua: req.headers['user-agent'] });
    if (!r.ok) return sendJson(res, r.status, { error: r.error }), true;
    console.log(`phone: paired ${r.device.name} (${r.device.id})`);
    // An iPhone app is asked "Which iPhone is this?" when iPhones get alerts through ntfy (docs/PHONE.md section 4).
    const iphones = body && body.platform === 'ios' ? phone.ntfyIphones() : undefined;
    return sendJson(res, 200, { ok: true, device: r.device, token: r.token, hub: { name: phone.hubName(), pin: phonetls.identity().pin, port: PHONE_PORT, api: 1 }, ...(iphones ? { iphones } : {}) }), true;
  }
  // The answer to "Which iPhone is this?": this iPhone app takes over that iPhone's record (phone.takeover).
  if (req.method === 'POST' && p === '/api/phone/takeover') {
    if (!allowedWrite(req)) return sendJson(res, 403, { error: 'Writes are only accepted from the board itself.' }), true;
    if (await refusedAsPerson(req, res, p)) return true;
    if (!req.mcDevice) return sendJson(res, 401, { error: phone.NOT_SIGNED_IN, signedOut: true }), true;
    let body;
    try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }), true; }
    const r = phone.takeover(req.mcDevice, String((body && body.id) || ''));
    if (!r.ok) return sendJson(res, r.status, { error: r.error }), true;
    console.log(`phone: ${req.mcDevice} is ${r.device.name} (${r.device.id}), through ntfy until now`);
    return sendJson(res, 200, { ok: true, device: r.device }), true;
  }
  if (req.method === 'GET' && p === '/api/phone/me') {
    if (!req.mcDevice) return sendJson(res, 401, { error: phone.NOT_SIGNED_IN, signedOut: true }), true;
    return sendJson(res, 200, { ok: true, device: phone.device(req.mcDevice), hub: { name: phone.hubName(), port: PHONE_PORT, api: 1 }, access: phone.access() }), true;
  }
  if (req.method === 'POST' && (p === '/api/phone/unpair' || p === '/api/phone/push')) {
    if (!allowedWrite(req)) return sendJson(res, 403, { error: 'Writes are only accepted from the board itself.' }), true;
    if (await refusedAsPerson(req, res, p)) return true;
    if (!req.mcDevice) return sendJson(res, 401, { error: phone.NOT_SIGNED_IN, signedOut: true }), true;
    let body;
    try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }), true; }
    if (p === '/api/phone/unpair') {
      phone.revoke(req.mcDevice);
      console.log(`phone: ${req.mcDevice} signed itself out`);
      setTimeout(() => dropPhoneStreams(req.mcDevice), 0);
      return sendJson(res, 200, { ok: true }), true;
    }
    const t = push.checkTarget(body);
    if (!t.ok) return sendJson(res, t.status, { error: t.error }), true;
    // An iPhone app's own target over its ntfy one: the takeover (push.setTarget).
    await push.setTarget(req.mcDevice, t.target);
    return sendJson(res, 200, { ok: true, push: t.target ? t.target.kind : 'none' }), true;
  }
  return false;
}

// A WebSocket upgrade: the terminal on the phone (server/termproxy.mjs,
// docs/PHONE.md section 6), a person row. On the board's own port only
// from this machine, judged like any other caller.
async function handleUpgrade(req, sock, head) {
  sock.on('error', () => {});
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const no = (status, text) => { try { sock.end(`HTTP/1.1 ${status}\r\nContent-Type: text/plain; charset=utf-8\r\nConnection: close\r\nContent-Length: ${Buffer.byteLength(text)}\r\n\r\n${text}`); } catch { /* gone */ } };
  if (p !== '/api/term') return no('404 Not Found', 'No such stream.');
  if (req.mcTls) {
    const c = phone.check(req);
    if (!c.ok) return no('401 Unauthorized', phone.SIGNED_OUT);
    req.mcPhone = c.hash; req.mcDevice = c.id;
  } else if (!phone.isLoopback(req)) return no('403 Forbidden', 'The terminal stream is on the phone port.');
  const r = person.personRoute('GET', p);
  const who = await person.fromPerson(req, term.ravenryBin(), { daemons: term.ravenryDaemonsHere });
  if (!who.ok) {
    console.log(`refused GET ${p}: ${who.why}`);
    return no('403 Forbidden', `${person.refusal(r)} This request was refused: ${who.why}.`);
  }
  return termproxy.handle(req, sock, head, url);
}

async function handleRequest(req, res) {
  // Where a refusal of its body is answered (refuseBody).
  req.mcRes = res;
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  startlog.watchAnswer(req, res, p);
  try {
    if (gate(req, res, url)) return;
    if (accessWait(req, res, url)) return;
    if (req.method === 'GET' && p === '/api/whoami') return sendJson(res, 200, { local: !!req.mcLocal });
    if (p === '/api/phone' || p.startsWith('/api/phone/')) {
      if (await phoneDeviceRoute(req, res, p)) return;
      if (!req.mcLocal) return sendJson(res, 403, { error: 'Only the Mac shows the phone code.' });
      if (req.method === 'POST' && !allowedWrite(req)) return sendJson(res, 403, { error: 'Writes are only accepted from the board itself.' });
      if (await refusedAsPerson(req, res, p)) return;
      if (req.method === 'GET' && p === '/api/phone') return sendJson(res, 200, phoneCard({ fresh: url.searchParams.get('code') === 'new' }));
      if (req.method === 'GET' && p === '/api/phone/devices') return sendJson(res, 200, { ok: true, devices: phone.devices() });
      if (req.method === 'POST' && p === '/api/phone/new-key') {
        phone.rotate();
        dropPhoneStreams();
        return sendJson(res, 200, phoneCard());
      }
      let body;
      try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
      if (p === '/api/phone/devices/revoke') {
        const id = String((body && body.id) || '');
        if (!phone.revoke(id)) return sendJson(res, 404, { error: 'No such device.' });
        console.log(`phone: revoked ${id}`);
        dropPhoneStreams(id);
        return sendJson(res, 200, { ok: true, devices: phone.devices() });
      }
      if (p === '/api/phone/devices/rename') {
        if (!phone.rename(String((body && body.id) || ''), body && body.name)) return sendJson(res, 404, { error: 'No such device, or no name.' });
        return sendJson(res, 200, { ok: true, devices: phone.devices() });
      }
      if (p === '/api/phone/access') {
        phone.setAccess(!!(body && body.on === true));
        syncPhonePort();
        if (!phone.access()) dropPhoneStreams();
        return sendJson(res, 200, phoneCard());
      }
      // Away from home (server/tailnet.mjs): the switch, Sign in with
      // Tailscale (the card opens the sign-in page it answers with), Cancel
      // and Sign out. A sign-in that did not finish is the card's own state.
      if (p === '/api/phone/away') {
        tailnet.setOn(!!(body && body.on === true));
        return sendJson(res, 200, phoneCard());
      }
      if (p === '/api/phone/away/signin') {
        const r = await tailnet.signIn();
        if (!r.ok && r.status === 409) return sendJson(res, 409, { error: r.error });
        return sendJson(res, 200, phoneCard());
      }
      if (p === '/api/phone/away/cancel') {
        await tailnet.cancel();
        return sendJson(res, 200, phoneCard());
      }
      if (p === '/api/phone/away/signout') {
        const r = await tailnet.signOut();
        return sendJson(res, 200, { ...phoneCard(), removed: r.removed });
      }
      return sendJson(res, 404, { error: 'unknown' });
    }
    if (p === '/api/term') {
      // The terminal stream is a WebSocket (handleUpgrade); a plain request
      // is still judged first, as every person row is.
      if (await refusedAsPerson(req, res, p)) return;
      return sendJson(res, 426, { error: 'Open /api/term as a WebSocket with the subprotocol ravenry.v1.' });
    }
    // A session's chat (server/chat.mjs, the Desk's Chat tab): what the
    // person and the session said, read from its Claude Code transcript in
    // pages, newest first; and a picture the person pasted in it. The
    // person's only (server/person.mjs): it reads their conversation.
    //   GET /api/desk/chat?key=<project id>/<surface id>&before=<cursor>&limit=<n>
    //   GET /api/desk/chat?key=...&tail=<next>: what is new since a read, told by the events stream's `chat`
    //   GET /api/desk/chat/image?key=...&ref=<a picture's ref from a page>
    if (req.method === 'GET' && (p === '/api/desk/chat' || p === '/api/desk/chat/image')) {
      if (await refusedAsPerson(req, res, p)) return;
      return deskChat(req, res, p, url);
    }
    // What a session did (server/trace.mjs, the phone's Trace page): its
    // calls from its Claude Code transcript under the steps of its plan, in
    // pages, newest first; a call's output whole; a picture it looked at.
    // The person's only (server/person.mjs): it reads their sessions' work.
    //   GET /api/desk/trace?key=<project id>/<surface id>&before=<cursor>&limit=<n>
    //   GET /api/desk/trace/output?key=...&ref=<a call's ref from a page>
    //   GET /api/desk/trace/image?key=...&ref=<a call's picture ref>
    // A file a session on another machine made or was sent (docs/REMOTE.md): the person's only.
    //   GET /api/desk/file?key=<project id>/<surface id>&path=<its path there>[&download=1]
    if (req.method === 'GET' && p === '/api/desk/file') {
      if (await refusedAsPerson(req, res, p)) return;
      return deskFile(req, res, url);
    }
    if (req.method === 'GET' && (p === '/api/desk/trace' || p === '/api/desk/trace/output' || p === '/api/desk/trace/image')) {
      if (await refusedAsPerson(req, res, p)) return;
      return deskTrace(req, res, p, url);
    }
    // A piece of work's proof records and their output and pictures
    // (server/proofs.mjs, docs/CHECKER.md): the person's only.
    if (req.method === 'GET' && p === '/api/works/proof/show') return worksProofShow(req, res, url);
    if (req.method === 'GET' && (p === '/api/works/proofs' || p === '/api/works/proof/output' || p === '/api/works/proof/picture')) {
      if (await refusedAsPerson(req, res, p)) return;
      return worksProofRead(req, res, p, url);
    }
    // Before its first state is built (a second or two, whatever the data):
    // 503 "starting", at once, never a held request (the app counts any
    // answer as the hub being up; docs in server/access.mjs's 503 too).
    // Conversations (server/talks.mjs, hub/docs/TALKS.md): the person's words, so the person's alone to read.
    if (req.method === 'GET' && (p === '/api/talks' || p === '/api/talks/one' || p === '/api/talks/picture')) { if (await refusedAsPerson(req, res, p)) return; return talksRead(res, p, url); }
    // Talk (server/talk.mjs): as the state carries it, and the Desk as the lead reads it.
    if (req.method === 'GET' && p === '/api/talk') return sendJson(res, 200, { ok: true, talk: talkView() });
    if (req.method === 'GET' && p === '/api/talk/desk') return sendJson(res, 200, { ok: true, text: talkDeskText() });
    if (req.method === 'GET' && p === '/api/state') return snapshot.generatedAt ? sendJson(res, 200, snapshot) : sendJson(res, 503, { ...snapshot, starting: true, waitingFor: null, folder: null, error: 'Ravenry is starting: reading your projects.' });
    if (req.method === 'GET' && p === '/api/sidebar') return snapshot.generatedAt ? sendJson(res, 200, { ok: true, ...snapshot.sidebar }) : sendJson(res, 503, { error: 'Ravenry is starting: reading your projects.' });
    // A project's page (server/projectpage.mjs, docs/NAVIGATION.md): its moving and ready work, its sessions with
    // their newest line, its brief's first lines, its objectives and the work accepted. id: a project's id.
    if (req.method === 'GET' && p === '/api/project/page') {
      if (!snapshot.generatedAt) return sendJson(res, 503, { error: 'Ravenry is starting: reading your projects.' });
      const page = projectpage.view(snapshot, url.searchParams.get('id') || '');
      return page ? sendJson(res, 200, { ok: true, page }) : sendJson(res, 404, { error: 'No such project.' });
    }
    if (req.method === 'GET' && p === '/api/brief') {
      // A project's brief as written, for the app's Brief tab: its text,
      // when it last changed, and the assistant of the project's session
      // then (a brief is written by its sessions). project: an id, a name
      // or a folder.
      const id = projectIdOf(url.searchParams.get('project') || '');
      const project = id && findProject(id);
      const file = project && registry.briefPath(project);
      if (!file || !fs.existsSync(file)) return sendJson(res, 404, { error: 'No brief for that project.' });
      let st;
      try { st = fs.statSync(file); } catch { return sendJson(res, 404, { error: 'No brief for that project.' }); }
      if (st.size > 1024 * 1024) return sendJson(res, 413, { error: 'The brief is over 1 MB.' });
      const view = (snapshot.projects || []).find((x) => x.id === id);
      const writer = (view && view.sessions || []).find((x) => x.assistant && Date.parse(x.startedAt || x.since || 0) <= st.mtimeMs) || (view && view.sessions || [])[0] || null;
      const by = writer ? assistantsReg.chipOf(writer.assistant) : null;
      const text = fs.readFileSync(file, 'utf8');
      // nextParts: its Next step split into the card's items and the page's dated entries (server/briefnext.mjs).
      return sendJson(res, 200, { project: id, file, path: homes.sayLocal(file), text, nextParts: nextParts(parseBrief(text).next), updatedAt: new Date(st.mtimeMs).toISOString(), by });
    }
    if (req.method === 'GET' && p === '/api/decisions') {
      // The ledger, newest first (server/decisions.mjs): an open read, so an
      // agent checks it before asking. project: an id, a name or a folder.
      // page=1: what the Decisions page shows (decisions.page()), with
      // show, only (a project's id) and search; never counted as a read.
      if (url.searchParams.get('page') === '1') {
        const names = {};
        for (const pr of snapshot.projects || []) names[pr.id] = pr.name;
        for (const pr of (reg && reg.projects) || []) if (!names[pr.id]) names[pr.id] = pr.name;
        const where = (rb) => {
          if (!rb) return null;
          for (const pr of snapshot.projects || []) for (const s of pr.sessions || []) {
            const pane = typeof s.pane === 'string' ? s.pane : s.pane && s.pane.id;
            if ((rb.session && s.sessionId === rb.session) || (rb.pane && (s.surfaceId === `ravenry:${rb.pane}` || pane === rb.pane))) return s.topic || pr.name;
          }
          return null;
        };
        const sp = url.searchParams;
        return sendJson(res, 200, { ok: true, ...decisions.page({ show: sp.get('show') || 'now', only: sp.get('only') || '', search: sp.get('search') || '', names, where }) });
      }
      const pq = url.searchParams.get('project');
      let projectId;
      if (pq != null && pq !== '') {
        projectId = projectIdOf(pq);
        if (!projectId) return sendJson(res, 404, { error: 'No such project.' });
      }
      const list = decisions.query({ projectId, search: url.searchParams.get('search') || '', all: url.searchParams.has('all') && url.searchParams.get('all') !== '0' });
      // An agent's read counts ("Read 5 times today"): agent=1 (what
      // `ravenry decisions` sends), or a caller inside a pane. The board's
      // and the app's own looks do not.
      const agent = url.searchParams.get('agent') === '1' || (!req.mcPhone && list.length && (await person.callerPane(req, term.ravenryBin())).pane);
      if (agent && list.length) { try { decisions.countReads(list.map((d) => d.id)); } catch (e) { console.error('decisions:', e.message); } }
      const fresh = agent ? decisions.query({ projectId, search: url.searchParams.get('search') || '', all: true }) : list;
      return sendJson(res, 200, { ok: true, project: projectId || null, decisions: list.map((d) => decisions.view(fresh.find((x) => x.id === d.id) || d)) });
    }
    {
      const m = req.method === 'GET' && /^\/api\/checkpoints\/([a-z0-9]{1,16})\/variants\/(\d)$/.exec(p);
      if (m) return serveVariant(req, res, m[1], Number(m[2]), url.searchParams.get('as'));
    }
    {
      // A worktree session's review comments (server/reviews.mjs), oldest
      // first: an open read.
      const m = req.method === 'GET' && /^\/api\/sessions\/([^/]+)\/review$/.exec(p);
      if (m) return sendJson(res, 200, { ok: true, comments: reviews.list(decodeURIComponent(m[1])) });
    }
    {
      // What each session of a project changed (server/filesview.mjs): an
      // open read, for a session's panel and the project's grid.
      const m = req.method === 'GET' && /^\/api\/projects\/([^/]+)\/files$/.exec(p);
      if (m) {
        const id = decodeURIComponent(m[1]);
        const project = findProject(id);
        const sp = (snapshot.projects || []).find((x) => x.id === id);
        if (!project || !sp) return sendJson(res, 404, { error: 'No such project.' });
        const sessions = sp.sessions.filter((x) => !x.handed).map((x) => {
          const w = worktrees.bySurface(x.surfaceId);
          return { surfaceId: x.surfaceId, topic: x.topic, assistant: x.assistant, machine: x.machine || null, pane: term.kindOf(x.surfaceId) === 'ravenry' ? x.surfaceId.slice('ravenry:'.length) : null, worktree: w && w.projectId === id ? w : null };
        });
        // A session the hub started in a worktree of this project is the
        // project's whether or not its hooks reported yet.
        for (const w of worktrees.load()) {
          if (w.projectId === id && w.state === 'open' && w.pane && !w.machine && !sessions.some((x) => x.surfaceId === w.surfaceId)) sessions.push({ surfaceId: w.surfaceId, topic: w.name, assistant: null, machine: null, pane: w.pane, worktree: w });
        }
        const filesOf = async (pane) => { const r = await paneRequest(pane, 'pane.files', { no_git: true }, 5000); return r.ok ? r.result.files : null; };
        try {
          return sendJson(res, 200, await projectFiles({ projectId: id, folder: project.folder, sessions, filesOf }));
        } catch (e) { return sendJson(res, 500, { error: `Could not read the files: ${e.message}` }); }
      }
    }
    {
      const m = req.method === 'GET' && /^\/api\/sessions\/([^/]+)\/(diff|worktree)$/.exec(p);
      if (m) {
        const w = worktrees.bySurface(decodeURIComponent(m[1]));
        if (!w) return sendJson(res, 404, { error: 'That session has no worktree.' });
        if (m[2] === 'worktree') return sendJson(res, 200, { ok: true, worktree: w });
        const d = await worktrees.diff(w);
        // Each file's lines and how Merge goes, worked out here for every client (server/reviewview.mjs).
        return sendJson(res, d.ok ? 200 : d.status, d.ok ? { ...d, worktree: w, lines: reviewview.parseDiff(d.diff), mergeMode: reviewview.mergeMode(d.check) } : { error: d.error });
      }
    }
    if (req.method === 'GET' && p === '/api/machines') {
      // Each machine with its version beside this hub's build, and the last
      // install or uninstall (server/remoteinstall.mjs); on the Mac, the
      // hosts of ~/.ssh/config and the builds it can install.
      const b = req.mcLocal ? remoteinstall.builds() : null;
      return sendJson(res, 200, { ok: true, machines: remoteinstall.view(), ...(req.mcLocal ? { hosts: machines.sshHosts(), builds: b ? { version: b.version, systems: Object.keys(b.systems), source: b.source } : null } : {}) });
    }
    if (req.method === 'GET' && p === '/api/checkpoints') return sendJson(res, 200, { ok: true, checkpoints: checkpointsView(snapshot.projects || []).concat(url.searchParams.has('all') ? checkpoints.list({ all: true }).filter((c) => !['open', 'running'].includes(c.state)).map(({ daemon: _d, ...c }) => cpWords(c)) : []) });
    // `on`: the same answer the skills rows give (hookinstall.hooksOn).
    if (req.method === 'GET' && p === '/api/setup/hooks') {
      const claude = safe(() => ({ ...hookinstall.status(hookinstall.readSettings().json), on: hookinstall.hooksOn('claude').on }));
      const codex = hookinstall.codexInstalled() ? safe(() => ({ ...hookinstall.codexStatus(), on: hookinstall.hooksOn('codex').on })) : null;
      // rows: one per registered assistant whose hooks Ravenry installs (the
      // registry's `hooks`, server/assistants.mjs), in order, for `ravenry
      // doctor` and any client to list: { kind, name, state, on, file, daemon }.
      const opencode = hookinstall.opencodePresent() ? safe(() => hookinstall.opencodeStatus()) : null;
      const antigravity = hookinstall.antigravityPresent() ? safe(() => hookinstall.antigravityStatus()) : null;
      const rows = asst.KINDS.filter((k) => hookinstall.installerOf(k) && (k !== 'codex' || codex) && (k !== 'opencode' || opencode) && (k !== 'antigravity' || antigravity)).map((k) => {
        const st = k === 'claude' ? claude : k === 'codex' ? codex : null;
        const on = safe(() => hookinstall.hooksOn(k));
        return { kind: k, name: asst.nameOf(k), state: (st && st.state) || (on && on.state) || null, on: !!(on && on.on), file: (on && on.file) || null, daemon: (st && st.ravenryd && st.ravenryd.state) || (on && on.daemon) || null };
      });
      return sendJson(res, 200, { ok: true, claude, codex, opencode, antigravity, rows });
    }
    if (req.method === 'GET' && p === '/api/live') {
      const r = await liveScreen(url.searchParams.get('surface') || '', url.searchParams.get('v'), url.searchParams.get('as') === 'text');
      return sendJson(res, r.status, r.body);
    }
    if (req.method === 'GET' && p === '/api/settings/projects-root') return sendJson(res, 200, { ok: true, local: !!req.mcLocal, ...projectsRoot.view(registry.load() || reg) });
    // Rule suggestions: on or off, whether MC_REPEATS_AUTO decides it, the last daily run (PAGE-018).
    if (req.method === 'GET' && p === '/api/settings/repeats') return sendJson(res, 200, repeatsSetting());
    if (req.method === 'GET' && p === '/api/settings/checker') { await checkerModels().catch(() => {}); return sendJson(res, 200, checkerSetting()); }
    if (req.method === 'GET' && p === '/api/settings/handoff') return sendJson(res, 200, { ok: true, settings: registry.handoffSettings(registry.load()?.settings) });
    if (req.method === 'GET' && p === '/api/settings/assistant') return sendJson(res, 200, { ok: true, ...assistantsView() });
    if (req.method === 'GET' && p === '/api/alerts') return sendJson(res, 200, { ok: true, local: !!req.mcLocal, ...alerts.status() });
    if (req.method === 'GET' && p === '/api/alerts/setup') {
      if (!req.mcLocal) return sendJson(res, 403, { error: alerts.PHONE_REFUSED });
      if (await refusedAsPerson(req, res, p)) return;
      return sendJson(res, 200, { ok: true, local: true, ...alerts.setupView(alertsQr, { iphoneLink: phone.signInLink(PORT), iphoneQr: iphoneQr }) });
    }
    if (req.method === 'GET' && p === '/api/meta') {
      const c = cfg();
      return sendJson(res, 200, { kinds: create.KINDS, globalRules: rules.globalHeadings(c), globalPath: short(c.globalClaudeMd), projectsRoot: short(c.projectsRoot), launchCommand: c.launchCommand, assistants: assistantsView() });
    }
    if (req.method === 'GET' && p === '/api/project/folders') return sendJson(res, 200, projectFolders());
    // The first launch's Start screen (server/firstlaunch.mjs) and the Ravenry skill (server/skills.mjs).
    if (req.method === 'GET' && p === '/api/setup/start') {
      // Each folder says whether a session already works in its project
      // (`busy`: a new one there gets its own copy unless told otherwise).
      const known = projectFolders().folders.map((x) => x.folder);
      const v = firstlaunch.startView({ home: HOME, known, want: url.searchParams.get('folder') });
      // A folder as New session lists it: whether a session already works
      // there, the models remembered for it, and its project (the phone's
      // New session sends it, for a worktree session). Busy only where a
      // copy can be made (worktrees.probe: git, a commit, a branch), as new
      // work does: a folder with no git keeps today's way, the session in the
      // folder, never "its own copy" then "is not in a git repository".
      const withProject = async (f) => {
        const b = sidebar.busyIn(snapshot.projects, f.path); if (b && (await worktrees.probe(f.path)).ok) f.busy = b;
        // The model each assistant last started with here (New session's Model, remembered per project).
        const rp = (reg && reg.projects || []).find((x) => x.folder === f.path && !x.hidden && !x.machine);
        if (rp) { f.models = Object.fromEntries(asst.KINDS.map((k) => [k, models.projectModel(rp, k)])); f.projectId = rp.id; }
        return f;
      };
      await Promise.all(v.folders.map(withProject));
      // The phone's New session (SESS-009, MACH-007): every project of the
      // board on this computer (All projects), each machine with its own
      // projects there (Runs on), and the page's words.
      const all = await Promise.all(known.filter((k) => (reg && reg.projects || []).some((x) => x.folder === k && !x.hidden && !x.machine)).map((k) => withProject({ name: path.basename(k) || k, path: k, short: homes.sayLocal(k) })));
      const onMachines = machines.status().map((m) => ({
        name: m.name, up: m.state === 'connected',
        projects: (reg && reg.projects || []).filter((x) => x.machine === m.name && !x.hidden && typeof x.folder === 'string' && x.folder.startsWith('/')).map((x) => ({ name: x.name, path: x.folder, short: homes.sayFolder(x.folder, m.name), projectId: x.id })),
      }));
      // New session opened: the models of the assistants it offers.
      await askModels(asst.KINDS);
      return sendJson(res, 200, { ok: true, ...v, all, machines: onMachines, words: phonesess.startWords(), models: startModels() });
    }
    if (req.method === 'GET' && p === '/api/setup/skills') {
      // ravenryd=<path> (on the Mac only): each row adds its hooks, on, off
      // or unavailable (skills.withHooks, a dry run of setting them up).
      // On the Mac each row says whether its hooks work (hookinstall.hooksOn,
      // what GET /api/setup/hooks says too), with or without ravenryd=: a
      // working hook of another spelling (the Electron app's) is on.
      const rows = skills.skillsView(process.env, HOME);
      if (!req.mcLocal) return sendJson(res, 200, { ok: true, skills: rows });
      return sendJson(res, 200, { ok: true, skills: skills.withHooks(rows, (k) => { const r = hookinstall.hooksOn(k); return r ? { file: short(r.file), on: r.on, hooksOff: !!r.hooksOff } : null; }) });
    }
    // What the person has seen of the onboarding, for every client (server/onboarding.mjs).
    if (req.method === 'GET' && p === '/api/onboarding') return sendJson(res, 200, { ok: true, ...onboarding.view() });
    // The shared words (shared/strings/en.json) for the board's page, the
    // keys under the prefixes asked for (?prefix=psess.,pstart.).
    if (req.method === 'GET' && p === '/api/strings') {
      const pre = String(url.searchParams.get('prefix') || '').split(',').map((x) => x.trim()).filter(Boolean);
      if (!pre.length) return sendJson(res, 400, { error: 'Give prefix=, the keys\' first parts (psess.,pstart.).' });
      const out = {};
      for (const [k, v] of Object.entries(sharedStrings())) if (k !== '$comment' && pre.some((x) => k.startsWith(x))) out[k] = v;
      return sendJson(res, 200, { ok: true, strings: out });
    }
    if (req.method === 'GET' && p === '/api/project/last') {
      const project = findProject(url.searchParams.get('projectId'));
      if (!project) return sendJson(res, 404, { error: 'No such project.' });
      // view: what the phone shows of it (Continue, or Move to Ravenry while it is open elsewhere).
      try { const last = await lastConversation(project); return sendJson(res, 200, { ok: true, projectId: project.id, last, view: phonesess.lastView(last) }); } catch (err) { return sendJson(res, 500, { error: String(err.message || err) }); }
    }
    // Past conversations across projects, and the projects found in them (server/conversations.mjs).
    if (req.method === 'GET' && (p === '/api/conversations' || p === '/api/setup/projects' || p === '/api/conversations/chat' || p === '/api/conversations/chat/image')) {
      if (await refusedAsPerson(req, res, p)) return;
      if (p.startsWith('/api/conversations/')) return await conversationChat(res, p, url.searchParams);
      return sendJson(res, 200, p === '/api/conversations' ? await conversationsView(url.searchParams) : await conversationProjects());
    }
    if (req.method === 'GET' && p === '/api/works') return sendJson(res, 200, { ok: true, works: snapshot.works || [] });
    if (req.method === 'GET' && p === '/api/plan/draft') {
      const project = findProject(url.searchParams.get('projectId') || '');
      if (!project) return sendJson(res, 404, { error: 'No such project.' });
      return sendJson(res, 200, { ok: true, draft: planner.view(project.id) });
    }
    if (req.method === 'GET' && p === '/api/pages') return sendJson(res, 200, { ok: true, pages: snapshot.pages || [] });
    if (req.method === 'GET' && p === '/api/session-names') return sendJson(res, 200, { ok: true, rev: nameStore.rev || 0, names: sessionNames.table(nameStore, nameProject) });
    if (req.method === 'GET' && p === '/api/pages/page') {
      const v = pages.view(url.searchParams.get('key') || '', { tab: url.searchParams.get('tab') });
      return v ? sendJson(res, 200, { ok: true, page: v }) : sendJson(res, 404, { error: 'No such page.' });
    }
    if (req.method === 'GET' && p === '/api/pages/img') {
      const pic = pages.picture(url.searchParams.get('key') || '', url.searchParams.get('path') || '');
      if (!pic) return sendJson(res, 404, { error: 'not a picture of this page' });
      return staticFiles.sendPicture(req, res, pic.file, pic.type);
    }
    if (req.method === 'GET' && p === '/api/pages/docs') {
      const t = pages.docs(url.searchParams.get('topic') || '');
      return t ? sendJson(res, 200, { ok: true, text: t }) : sendJson(res, 404, { error: `No topic called ${url.searchParams.get('topic')} in the page docs. Run ravenry page docs for all of them.` });
    }
    if (req.method === 'GET' && p === '/api/ideas') return sendJson(res, 200, ideas.view());
    // Ideas and Rules as the Desk draws them (server/deskpages.mjs, docs/NAVIGATION.md steps 4 and 5).
    if (req.method === 'GET' && p === '/api/ideas/page') return sendJson(res, 200, { ok: true, page: ideasPageView() });
    if (req.method === 'GET' && p === '/api/rules/page') return sendJson(res, 200, { ok: true, page: rulesPageView() });
    if (req.method === 'GET' && p.startsWith('/api/ideas/img/')) {
      const abs = ideas.picturePath(decodeURIComponent(p.slice(15)));
      if (!abs) return sendJson(res, 404, { error: 'no such picture' });
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(abs).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'max-age=3600' });
      return fs.createReadStream(abs).on('error', () => res.end()).pipe(res);
    }
    // Your rules: the global CLAUDE.md as before (its count is the tab's),
    // and every scope's CLAUDE.md beside its AGENTS.md (server/rulefiles.mjs).
    if (req.method === 'GET' && p === '/api/rules/mine') { const c = cfg(); return sendJson(res, 200, { ...repeats.mine(c), scopes: rulefiles.scopes(c, reg ? reg.projects : [], { root: rootFolder() }) }); }
    if (req.method === 'GET' && p === '/api/rules/repeats') {
      const c = cfg();
      // A board that never ran the detector loads the seed on first look
      // (plain reads, no model call).
      if (!repeats.load().state.seeded && !repeats.isSeeding()) repeats.ensureSeed(c).then(() => { wantTick = true; }).catch((e) => console.error('repeats seed:', e.message));
      const v = repeats.view(c);
      return sendJson(res, 200, { ...v, memoryMore: rules.pendingCount(c) });
    }
    if (req.method === 'GET' && p === '/api/rules') return sendJson(res, 200, rules.list(cfg(), { fresh: url.searchParams.has('fresh') }));
    if (req.method === 'GET' && p === '/api/ship') {
      const v = await refreshShip();
      return v ? sendJson(res, 200, v) : sendJson(res, 503, { error: 'Not ready yet.' });
    }
    // The feed for programs on this computer (server/feed.mjs): `ravenry
    // events` reads it. Never on the phone port or from the Wi-Fi.
    if (req.method === 'GET' && p === '/api/feed') {
      if (!req.mcLocal || req.mcTls) return sendJson(res, 403, { error: 'The event feed is for programs on this computer (ravenry events).' });
      return feed.add(req, res);
    }
    if (req.method === 'GET' && p === '/api/events') {
      // A phone's stream (the phone port) goes gzipped as it goes: each state is the whole snapshot.
      const gz = !!req.mcTls && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', ...(gz ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}) });
      if (gz) staticFiles.gzipStream(res);
      res.write(`event: state\ndata: ${snapshotJson}\n\n`);
      res.mcPhone = req.mcPhone || null;
      // The Ravenry app's own stream (?app=1, from this Mac): Mac notifications go to it (server/desktop.mjs).
      res.mcApp = !!req.mcLocal && url.searchParams.get('app') === '1';
      // Its app's id (?client=), for the focus that picks one app per notification.
      res.mcClient = res.mcApp ? String(url.searchParams.get('client') || '').slice(0, 80) || null : null;
      res.mcDevice = req.mcDevice || null;
      clients.add(res);
      const hb = setInterval(() => res.write(': hb\n\n'), 15000);
      req.on('close', () => { clients.delete(res); clearInterval(hb); });
      return;
    }
    if (req.method === 'GET' && p.startsWith('/api/pic/')) {
      const project = findProject(decodeURIComponent(p.slice(9)));
      if (url.searchParams.has('plan')) {
        const abs = project ? planPicture(project, url.searchParams.get('plan')) : null;
        if (!abs) return sendJson(res, 404, { error: 'not a picture of this plan' });
        return staticFiles.sendPicture(req, res, abs, TYPES[path.extname(abs).toLowerCase()]);
      }
      // The project's latest picture and the gallery's others: only one of
      // the current 6 (the pick without a key), re-checked now.
      if (url.searchParams.has('auto')) {
        const abs = project ? pictures.serveable(project.id, url.searchParams.get('auto'), url.searchParams.get('k')) : null;
        if (!abs) return sendJson(res, 404, { error: 'not the current picture' });
        return staticFiles.sendPicture(req, res, abs, TYPES[path.extname(abs).toLowerCase()]);
      }
      const bp = project && registry.briefPath(project);
      if (!bp) return sendJson(res, 404, { error: 'no brief' });
      const brief = readBrief(bp);
      const rel = url.searchParams.get('p');
      // Only pictures the brief lists, nothing else on disk.
      if (!brief || !brief.pictures.some((x) => x.path === rel)) return sendJson(res, 404, { error: 'not listed' });
      const abs = path.resolve(path.dirname(bp), rel);
      const type = TYPES[path.extname(abs).toLowerCase()];
      if (!type || !type.startsWith('image/')) return sendJson(res, 415, { error: 'not an image' });
      return staticFiles.sendPicture(req, res, abs, type);
    }
    if (req.method === 'POST' && p.startsWith('/api/')) {
      if (!allowedWrite(req)) return sendJson(res, 403, { error: 'Writes are only accepted from the board itself.' });
      // The app asked macOS for a folder itself, or the person changed
      // System Settings: every folder not allowed is asked again now
      // (server/access.mjs). Asks nothing of the person.
      if (p === '/api/access/retry') return sendJson(res, 200, { ok: true, asked: access.retry().map(homes.sayLocal) });
      // A person's decision (server/person.mjs ROUTES, docs/PERSON.md):
      // never from a program inside a pane or in an ssh session.
      if (await refusedAsPerson(req, res, p)) return;
      if (p.startsWith('/api/alerts/')) return alertsWrite(req, res, p);
      if (p.startsWith('/api/plan/')) return planWrite(req, res, p);
      if (p.startsWith('/api/talks/')) return talksWrite(req, res, p);
      if (p === '/api/talk/note') return talkNote(req, res);
      if (p.startsWith('/api/talk/')) return talkWrite(req, res, p);
      if (p === '/api/works/proof') return worksProof(req, res);
      if (p.startsWith('/api/works/')) return worksWrite(req, res, p);
      if (p.startsWith('/api/workers/')) return workersWrite(req, res, p);
      if (p === '/api/desk/checks') return deskChecks(req, res);
      if (p === '/api/desk/next') return deskNext(req, res);
      if (p === '/api/desk/handoff') return deskHandoff(req, res);
      if (p === '/api/desk/seen') return deskSeen(req, res);
      if (p === '/api/desk/away') return deskAway(req, res);
      if (p === '/api/desk/shell') return deskShell(req, res);
      if (p.startsWith('/api/desk/')) return deskWrite(req, res, p);
      if (p.startsWith('/api/pages/')) return pagesWrite(req, res, p);
      if (await phaseD(req, res, p) !== false) return;
      if (p === '/api/hook-event') {
        // hooks/events.mjs: the event is on disk already; this makes the
        // board look now instead of at the next tick.
        let e = null;
        try { e = JSON.parse((await readBody(req, 64 * 1024)).toString('utf8')); } catch { /* ignore */ }
        if (!events.ingest(e)) return sendJson(res, 400, { error: 'not a hook event' });
        wantTick = true; setTimeout(tick, 20);
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/send') {
        const body = JSON.parse((await readBody(req, 1e6)).toString('utf8') || '{}');
        // As much as a session takes from a chat (SAY_MAX), refused in words before anything is typed.
        const said = typeof body.text === 'string' ? Buffer.byteLength(body.text.trim()) : 0;
        if (said > SAY_MAX) return sendJson(res, 413, { error: sayTooLong(said) });
        // The person's own words: from the composer, or the phone.
        const r = await sendMessage({ ...body, by: req.mcPhone ? 'phone' : 'composer' });
        return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? r : { error: r.error });
      }
      if (p === '/api/keys') {
        // The phone's key bar: keys into a session's Ravenry pane, the
        // person's own (docs/PHONE.md, the live screen).
        let body = null;
        try { body = JSON.parse((await readBody(req, 1e4)).toString('utf8') || '{}'); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const proj = snapshot.projects.find((x) => x.id === body.projectId);
        // A shell opened from a session's files (POST /api/desk/shell): keys go there too.
        const s = (proj && proj.sessions.find((x) => x.surfaceId === body.surfaceId)) || (deskShells.has(String(body.surfaceId)) ? { surfaceId: String(body.surfaceId) } : null);
        if (!s) return sendJson(res, 404, { error: 'That session is not on the board.' });
        if (term.kindOf(s.surfaceId) !== 'ravenry') return sendJson(res, 409, { error: 'Keys go only to a session in a Ravenry pane.' });
        const r = await barKeys(s.surfaceId, body.keys, req.mcPhone ? 'phone' : 'composer');
        if (r.ok) { wantTick = true; return sendJson(res, 200, { ok: true }); }
        return sendJson(res, 400, { error: r.err || 'The keys did not go through.' });
      }
      if (p === '/api/program/reply' || p === '/api/program/seen') {
        // A plain program in its pane (SESS-056): the person's answer typed
        // into the pane, then Enter; or its Done or Failed seen.
        let body = null;
        try { body = JSON.parse((await readBody(req, 1e5)).toString('utf8') || '{}'); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const r = await programWrite(p.slice('/api/program/'.length), body || {}, req.mcPhone ? 'phone' : 'composer');
        return sendJson(res, r.status || 200, r.ok ? { ok: true, ...(r.held != null ? { held: r.held } : {}) } : { error: r.error });
      }
      // A file the person adds: streamed to disk, no cap but the disk; on another machine into its folder's .inbox
      // there (inboxUpload).
      if (p.startsWith('/api/inbox/')) return inboxUpload(req, res, p);
      if (p === '/api/note') {
        const body = JSON.parse((await readBody(req, 1e6)).toString('utf8') || '{}');
        const project = findProject(body.projectId);
        if (!project) return sendJson(res, 404, { error: 'No such project.' });
        const text = String(body.text || '').trim();
        if (!text) return sendJson(res, 400, { error: 'Type the note first.' });
        let bp, started;
        try { ({ file: bp, started } = briefToWrite(project)); } catch (e) { return sendJson(res, e.status || 500, { error: e.message }); }
        const line = appendNote(bp, text);
        wantTick = true; setTimeout(tick, 30);
        return sendJson(res, 200, { ok: true, line, ...(started ? { briefStarted: started } : {}) });
      }
      if (p === '/api/brief/tick') {
        // A task of a brief's Plan ticked or unticked from the app (its
        // Objectives' dots, the brief page's boxes): { project, objective,
        // text, done }. The task is found by its objective and words, never
        // guessed (brief.mjs tickTask); written with a backup (writeBriefSafe).
        let body;
        try { body = await jsonBody(req, 1e5); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const project = findProject(projectIdOf(String(body.project || '')) || String(body.project || ''));
        if (!project) return sendJson(res, 404, { error: 'No such project.' });
        const bp = registry.briefPath(project);
        if (!bp || !fs.existsSync(bp)) return sendJson(res, 409, { error: `${project.name} has no BRIEF.md.` });
        if (typeof body.done !== 'boolean' || !String(body.text || '').trim()) return sendJson(res, 400, { error: 'Say which task and whether it is done.' });
        if (tickTask(fs.readFileSync(bp, 'utf8'), body.objective, body.text, body.done) == null) return sendJson(res, 409, { error: 'That task changed since you saw it, or is in the plan more than once. Nothing was written.' });
        let r;
        try { r = writeBriefSafe(bp, (md) => tickTask(md, body.objective, body.text, body.done)); } catch (e) { return sendJson(res, 409, { error: e.message }); }
        wantTick = true; setTimeout(tick, 30);
        return sendJson(res, 200, { ok: true, changed: r.changed });
      }
      if (p === '/api/sessions/close') {
        const r = await closeSessions(await jsonBody(req, 1e5));
        return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? r : { error: r.error });
      }
      if (p === '/api/checkpoints/words') {
        // The words of checkpoints a client holds from its own daemons
        // (server/cpwords.mjs): { checkpoints: [cp, ...] } -> { ok, words:
        // { <id>: words } }. Worded as sent; an answer's secret is never
        // read (a daemon's copy carries none).
        let body;
        try { body = await jsonBody(req, 1e6); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const list = body && Array.isArray(body.checkpoints) ? body.checkpoints.filter((c) => c && typeof c.id === 'string').slice(0, 200) : null;
        if (!list) return sendJson(res, 400, { error: 'Send { checkpoints: [checkpoint, ...] }.' });
        const words = {};
        // How a card nobody waited on reached its session is the hub's to say (deliverAnswer).
        const deliveredOf = (id) => { const h = checkpoints.get(id); return h && h.delivered ? { delivered: h.delivered } : { delivered: undefined }; };
        for (const c of list) words[c.id] = cpWords(withPageRun({ ...c, answer: c.answer ? (({ secret: _s, ...a }) => a)(c.answer) : c.answer, ...deliveredOf(c.id) })).words;
        return sendJson(res, 200, { ok: true, words });
      }
      if (p === '/api/opened') {
        // A client says the person opened a project or session there
        // (server/openon.mjs): every client opens on it next time.
        let body;
        try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const r = openon.noteOpened(body, (id) => !!(snapshot.projects || []).some((x) => x.id === id));
        if (r.ok) { wantTick = true; setTimeout(tick, 30); }
        return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? { ok: true, opened: r.opened } : { error: r.error });
      }
      if (p === '/api/checkpoints/answer') {
        // A person's answer (the app, the phone), never a program inside a
        // pane: refusedAsPerson above. The body may hold a secret: it is
        // parsed here, never echoed in an error or a log, and goes only to
        // the daemon that holds the checkpoint.
        let body = null;
        // It may carry the person's long words (checkpoints.ANSWER_MAX), with room for their JSON escapes; past that, 413
        // in words before anything is read further.
        try { body = JSON.parse((await readBody(req, 2 * checkpoints.ANSWER_MAX + 64 * 1024, checkpoints.tooLong(Number(req.headers['content-length']) || 0))).toString('utf8') || '{}'); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const by = typeof body.by === 'string' && body.by ? body.by : req.mcPhone ? 'phone' : 'desktop';
        // A worker's own request (server/workers.mjs) is held by the hub and answered to its worker; any other, at its daemon.
        const r = await checkpoints.answer({ ...body, by }, (daemon, params) => (daemon === checkpoints.HUB_HELD ? workers.answer(params) : term.ravenryAnswer(daemon, params)));
        body = null;
        if (r.ok) { talksCardAnswered(r.checkpoint); wantTick = true; setTimeout(tick, 30); }
        return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? { ok: true, checkpoint: (({ daemon: _d, ...c }) => cpWords(withPageRun(c)))(r.checkpoint) } : { error: r.error });
      }
      if (p === '/api/sessions/move') {
        let body;
        try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        // The other terminal's name, before the move changes the session (the phone's words for Keep it there).
        const other = (() => { const sid = body && typeof body.sessionId === 'string' ? body.sessionId.toLowerCase() : ''; for (const q of snapshot.projects || []) for (const x of q.sessions || []) if (x.sessionId === sid) return (x.alsoOpen && x.alsoOpen.name) || (x.outside && x.outside.name) || null; return null; })();
        const r = await moveSession(body);
        // HUB-008: the hub's side of every move, as the app's app.log says its own.
        const sid = body && typeof body.sessionId === 'string' ? body.sessionId : '?';
        console.log(`sessions: move ${sid} (keep ${body && body.keep}${body && body.now ? ', now' : ''}), asked by ${req.mcLocal ? 'this Mac' : 'a phone'}: ${!r.ok ? `refused (${r.status || 500}): ${r.error}` : r.waiting ? 'after its turn' : r.keep === 'ravenry' || r.surfaceId ? `resumed in ${r.surfaceId || 'a new pane'}` : 'kept where it was, the Ravenry copy ended'}`);
        // The words a phone shows for it (server/phonesessions.mjs); a move that waits says so on the session (phoneMove).
        const said = r.ok && !r.waiting ? { say: phonesess.resumedSay({ moved: true, keep: r.keep, where: other }) } : {};
        return sendJson(res, r.ok ? 200 : r.status || 500, { ...r, ...said });
      }
      if (p === '/api/sessions/resume') {
        let body;
        try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const r = await resumeSession(body);
        return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? { ...r, say: phonesess.resumedSay() } : { error: r.error, ...(r.open ? { open: true } : {}) });
      }
      if (p === '/api/sessions/start') {
        const t0 = Date.now();
        // A session in a ravenryd pane, here or on a machine
        // (server/sessionstart.mjs): the app's first-launch "Start" and its
        // New session call this instead of pane.new.
        let body;
        try { body = await jsonBody(req, 1e5); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const project = body && body.projectId != null ? findProject(body.projectId) : null;
        // model: the one to start with (New session's Model, server/models.mjs),
        // '' for the assistant's default; remembered for the folder's project.
        // Left out: the project's remembered one.
        if (body && 'model' in body && body.model != null && body.model !== '' && !(typeof body.model === 'string' && models.MODEL_ID.test(body.model))) return sendJson(res, 400, { error: 'model must be a model name like opus or gpt-5.4, or empty for the default.' });
        const own = project || (body && typeof body.folder === 'string' && !body.machine ? (reg.projects || []).find((x) => x.folder === body.folder.trim() && !x.hidden && !x.machine) || null : null);
        const modelFor = (kind) => (body && 'model' in body ? (body.model || null) : models.projectModel(own, kind));
        // worktree: true, a parallel session on its own branch in a sibling
        // folder (server/worktrees.mjs). This computer only for now.
        let made = null;
        if (body && body.worktree === true) {
          if (!project) return sendJson(res, 400, { error: 'A worktree session belongs to a project: give projectId.' });
          if ((body.machine != null && body.machine !== '') || project.machine) return sendJson(res, 409, { error: 'Worktree sessions run on this computer only for now; this project is on another machine.' });
          if (body.name != null && (typeof body.name !== 'string' || body.name.length > 100)) return sendJson(res, 400, { error: 'name is the session\'s name, at most 100 characters.' });
          const tw = Date.now();
          made = await worktrees.create(typeof body.folder === 'string' && body.folder.trim() ? body.folder.trim() : project.folder, { name: body.name || null });
          if (made) made.ms = Date.now() - tw;
          if (!made.ok) return sendJson(res, made.status, { error: made.error });
        } else if (body && body.worktree != null && body.worktree !== false) return sendJson(res, 400, { error: 'worktree is true or false.' });
        const pl = sessionstart.plan(made ? { ...body, folder: made.cwd } : body, {
          project,
          launch: (proj, kind) => { const ch = kind ? { kind, note: null } : proj ? asst.continueChoice(reg ? reg.settings : {}, proj) : asst.startChoice(reg ? reg.settings : {}); return launchFor(ch, null, modelFor(ch.kind)); },
          briefPath: (proj) => registry.briefPath(proj),
          briefExists: (f) => fs.existsSync(f),
          machines: machines.status().map((m) => m.name),
          binPath: assistantPath,
          worktree: made ? { branch: made.branch, folder: made.folder } : null,
          decisions: project ? decisions.promptLine(project.id) : '',
        });
        if (!pl.ok) {
          if (made) await worktrees.removeTree(made, { force: true });
          return sendJson(res, pl.status, { error: pl.error });
        }
        if (made) pl.labels = { ...pl.labels, 'ravenry.worktree': made.branch.slice(0, 256) };
        const r = await startPlanned(pl);
        if (!r.ok) {
          if (made) await worktrees.removeTree(made, { force: true });
          return sendJson(res, 502, { error: `Could not start it: ${r.err}` });
        }
        if (made) worktrees.remember(made, { surfaceId: r.surfaceId, pane: r.pane && r.pane.id, projectId: project.id });
        watchOpened(r);
        if (body && body.resume) noteResumed(pl.kind, assistantsReg.sessionIdOf(body.resume), pl.cwd, r);
        // How long each part took (a slow start shows where in the log).
        console.log(`sessions: started ${r.surfaceId} in ${Date.now() - t0} ms${made ? ` (worktree in ${made.ms} ms)` : ''}: ${Object.entries(r.timing || {}).map(([k, v]) => `${k} ${v}`).join(', ')}`);
        // A project lives in one place (docs/REMOTE.md): started on another
        // machine, its session belongs to that machine's project of the folder
        // (made here when missing), never this Mac's. A project with no folder
        // on this disk yet (made for that machine) takes the machine.
        if (project && pl.machine && (project.machine || null) !== pl.machine) {
          const folder = pl.cwd || project.folder;
          if (!project.machine && !(project.folder && fs.existsSync(project.folder))) afterRegistry(registry.update((rg) => { const x = rg.projects.find((y) => y.id === project.id); if (x) x.machine = pl.machine; }));
          else if (folder && !reg.projects.some((y) => y.machine === pl.machine && y.folder && thereAs(y.folder) === thereAs(folder))) afterRegistry(registry.update((rg) => { rg.projects.push({ id: registry.uniqueId(rg, project.name), name: project.name, folder, machine: pl.machine, workspaces: [], brief: project.brief || 'BRIEF.md', waitingOn: null, imported: new Date().toISOString() }); }));
        }
        // The Model picked, remembered for this project and assistant (only when it changed).
        if (own && body && 'model' in body && !body.resume) {
          const mr = registry.saveProjectModel(own.id, pl.kind, body.model || null);
          if (mr.ok && mr.reg) afterRegistry(mr.reg);
        }
        wantTick = true; setTimeout(tick, 30);
        const say = phonesess.startedSay({ assistant: pl.kind, folder: project ? project.name : path.basename(pl.cwd), machine: pl.machine, worktree: !!made });
        return sendJson(res, 200, { ok: true, surfaceId: r.surfaceId, pane: r.pane, machine: r.machine || null, projectId: project ? project.id : null, command: pl.line, assistant: pl.kind, say, ...(made ? { worktree: { branch: made.branch, folder: made.folder, base: made.base, baseBranch: made.baseBranch } } : {}) });
      }
      if (p.startsWith('/api/decisions/')) return decisionsWrite(req, res, p);
      {
        const m = /^\/api\/sessions\/([^/]+)\/(comment|merge|discard|unmerge|delete-branch)$/.exec(p);
        if (m) return worktreeWrite(req, res, decodeURIComponent(m[1]), m[2]);
        const rv = /^\/api\/sessions\/([^/]+)\/review\/(comment|remove|send)$/.exec(p);
        if (rv) return reviewWrite(req, res, decodeURIComponent(rv[1]), rv[2]);
        if (p === '/api/review/reply') return reviewReply(req, res);
        const f = /^\/api\/sessions\/([^/]+)\/filmstrip$/.exec(p);
        if (f) return sendFilmstrip(req, res, decodeURIComponent(f[1]));
      }
      if (p === '/api/machines/add' || p === '/api/machines/remove' || p === '/api/machines/retry') {
        // The machines the hub reaches over ssh (server/machines.mjs).
        // Added and removed on the Mac only: it runs ssh with the Mac's keys.
        if (!req.mcLocal && p !== '/api/machines/retry') return sendJson(res, 403, { error: 'Add and remove machines on the Mac.' });
        let body;
        try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        if (p === '/api/machines/retry') return sendJson(res, 200, { ok: machines.retry(String(body.name || '')), machines: remoteinstall.view() });
        const r = p === '/api/machines/add' ? machines.add(body || {}) : machines.remove(String((body && body.name) || ''));
        if (!r.ok) return sendJson(res, r.status || 500, { error: r.error });
        afterRegistry(r.reg);
        wantTick = true; setTimeout(tick, 30);
        return sendJson(res, 200, { ok: true, machines: remoteinstall.view() });
      }
      if (p === '/api/machines/install' || p === '/api/machines/uninstall') {
        // ravenryd and the hooks put on a machine over ssh, or taken off it
        // (server/remoteinstall.mjs). On the Mac only: it runs ssh with the
        // Mac's keys. Answers at once; GET /api/machines shows the steps.
        if (!req.mcLocal) return sendJson(res, 403, { error: 'Install and uninstall on the Mac.' });
        let body;
        try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const name = String((body && body.name) || '');
        const r = p === '/api/machines/install'
          ? remoteinstall.install(name, { replaceHooks: !!body.replaceHooks })
          : remoteinstall.uninstall(name, { endSessions: !!body.endSessions });
        if (!r.ok) return sendJson(res, r.status || 500, { error: r.error });
        wantTick = true; setTimeout(tick, 30);
        return sendJson(res, 200, { ok: true, job: r.job, machines: remoteinstall.view() });
      }
      if (p === '/api/setup/hooks') {
        // The app's first-launch setup: Ravenry's hooks in Claude Code's and
        // Codex's settings, with `ravenryd hook` (the app gives its path).
        if (!req.mcLocal) return sendJson(res, 403, { error: 'Set up the hooks on the Mac.' });
        let body;
        try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        // `only`: one assistant's (the first-launch step names the one picked).
        // Removing puts the files back exactly when nothing else changed them.
        const only = asst.isKind(body.only) ? body.only : null;
        const r = hookinstall.setupWithRavenryd({ ravenryd: body.ravenryd, dry: !!body.dry, remove: !!body.remove, only, undoFile: path.join(registry.RAVENRY_HOME, 'setup-undo.json') });
        return sendJson(res, r.ok ? 200 : 400, r.ok ? { ...r, claude: r.claude && { ...r.claude, backup: r.claude.backup ? short(r.claude.backup) : null } } : { error: r.error });
      }
      if (p === '/api/onboarding') {
        // Hints dismissed, Learn ticks, step 2 answered: marked, never taken back.
        let body;
        try { body = await jsonBody(req, 1e5); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        return sendJson(res, 200, { ok: true, ...onboarding.mark(body) });
      }
      if (p === '/api/setup/skills') {
        // Install or remove the Ravenry skill (server/skills.mjs): the first-launch step 2 and Settings, Skills.
        if (!req.mcLocal) return sendJson(res, 403, { error: 'Install the skill on the Mac.' });
        let body;
        try { body = await jsonBody(req, 1e6); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        let r;
        try { r = skills.setSkill(body, path.join(registry.RAVENRY_HOME, 'skills-undo.json'), process.env, HOME); } catch (e) { r = { ok: false, error: e.message }; }
        return sendJson(res, r.ok ? 200 : 400, r.ok ? r : { error: r.error });
      }
      if (p === '/api/restart/resume' || p === '/api/restart/dismiss') {
        let body;
        try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const r = p === '/api/restart/resume' ? restartResume(body) : restartDismiss();
        return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? r : { error: r.error });
      }
      if (p === '/api/sessions/reopen') {
        const r = await reopenSession(await jsonBody(req, 1e5));
        return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? r : { error: r.error });
      }
      if (p === '/api/settings/projects-root') {
        // Where new projects go (server/projectsroot.mjs): Change and the
        // first-run answer, both on the Mac, where Finder's dialog opens.
        if (!req.mcLocal) return sendJson(res, 403, { error: 'Change it on the Mac. The folder dialog opens there.' });
        let body;
        try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const r = projectsRoot.save(body.path, body.from);
        if (!r.ok) return sendJson(res, r.status || 500, { error: r.error });
        afterRegistry(r.reg);
        return sendJson(res, 200, { ok: true, ...projectsRoot.view(r.reg), backup: r.backup ? short(r.backup) : null });
      }
      if (p === '/api/settings/handoff') {
        // The Settings card. A signed-in phone may change these like any
        // other write; only the phone key stays Mac-only.
        let body;
        try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const r = registry.saveHandoffSettings(body);
        if (!r.ok) return sendJson(res, r.status, { error: r.error });
        afterRegistry(r.reg);
        return sendJson(res, 200, { ok: true, settings: r.settings, backup: r.backup ? short(r.backup) : null });
      }
      if (p === '/api/settings/checker') return checkerSettingWrite(req, res);
      if (p === '/api/settings/repeats') {
        // Turned on or off on the Mac only: it spends the person's quota.
        // On, the first run starts now rather than within the hour.
        if (!req.mcLocal) return sendJson(res, 403, { error: 'Turn rule suggestions on or off on the Mac.' });
        let body;
        try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        if (typeof body.on !== 'boolean') return sendJson(res, 400, { error: 'Send on: true or false.' });
        if (repeatsLocked()) return sendJson(res, 409, { error: 'MC_REPEATS_AUTO sets this, so it cannot be changed here.' });
        const r = registry.saveRepeatsAuto(body.on);
        if (!r.ok) return sendJson(res, r.status, { error: r.error });
        afterRegistry(r.reg);
        if (r.on && !repeats.load().state.lastRun) {
          repeats.ensureSeed(cfg()).then(() => (repeats.load().state.lastRun ? null : repeats.run(cfg(), { reason: 'first' })))
            .then(() => { wantTick = true; }).catch((e) => console.error('repeats: first run:', e.message));
        }
        return sendJson(res, 200, { ...repeatsSetting(), backup: r.backup ? short(r.backup) : null });
      }
      if (p === '/api/settings/assistant') {
        // Start new sessions with: Claude Code or Codex, and the model Codex
        // runs when its configured one is refused. Any signed-in page.
        let body;
        try { body = await jsonBody(req, 1e4); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        const r = registry.saveAssistantSettings(body);
        if (!r.ok) return sendJson(res, r.status, { error: r.error });
        afterRegistry(r.reg);
        if (body && body.workerCards) for (const k of Object.keys(body.workerCards)) console.log(`workers: new work runs ${r.settings.workerCards[k] ? 'on cards' : 'in its terminal'} for ${workers.NAMES[k] || k} (${req.mcPhone ? 'phone' : 'board'})`);
        return sendJson(res, 200, { ok: true, ...assistantsView(), backup: r.backup ? short(r.backup) : null });
      }
      if (p === '/api/settings/theme-import') {
        // A theme file's text (.itermcolors or Ghostty) made into a Ravenry
        // theme (server/themeimport.mjs); the client saves it in its own
        // data folder's themes/ under \`slug\`. Nothing is written here.
        let body;
        try { body = await jsonBody(req, 3 * 1024 * 1024); } catch { return sendJson(res, 400, { error: 'Send JSON.' }); }
        if (typeof body.text !== 'string' || typeof body.fileName !== 'string') return sendJson(res, 400, { error: 'Send the file\'s text and its name.' });
        const r = themeImport.importTheme(body.text, body.fileName);
        return sendJson(res, r.ok ? 200 : 400, r.ok ? { ok: true, theme: r.theme, slug: themeImport.slug(r.theme.name) } : { error: r.error });
      }
      if (p === '/api/handoff') {
        const body = JSON.parse((await readBody(req, 1e5)).toString('utf8') || '{}');
        // Where each press came from, with its time (this log's lines carry none).
        console.log(`hand-off: Hand off now for ${String(body.projectId || '?').slice(0, 80)} from ${req.mcPhone ? 'a phone' : 'this Mac'} at ${new Date().toISOString()}`);
        const r = await requestHandoff(body);
        if (r.ok) setTimeout(tick, 30);
        return sendJson(res, r.ok ? 200 : r.status || 500, r.ok ? r : { error: r.error });
      }
      if (p === '/api/handoff/start') {
        const body = JSON.parse((await readBody(req, 1e5)).toString('utf8') || '{}');
        const project = findProject(body.projectId);
        const snap = snapshot.projects.find((x) => x.id === body.projectId);
        const own = snap && snap.sessions.some((x) => x.sessionId === body.sessionId);
        if (!project || !own) return sendJson(res, 404, { error: 'No such session in that project.' });
        const r = await startFresh(body.sessionId, await term.cmux.listWorkspaces(), { force: true });
        return sendJson(res, r.ok ? 200 : 409, r.ok ? r : { error: r.error });
      }
      if (p === '/api/open') {
        const body = JSON.parse((await readBody(req, 1e5)).toString('utf8') || '{}');
        const project = findProject(body.projectId);
        if (!project) return sendJson(res, 404, { error: 'No such project.' });
        // The cmux app itself (a session's other process runs there, in a tab the board does not know).
        if (body.app === 'cmux' && !body.surfaceId) { const a = await openApp('com.cmuxterm.app'); return sendJson(res, a.ok ? 200 : 500, a.ok ? { ok: true, where: 'cmux', app: true } : { error: a.error }); }
        if (body.surfaceId && (term.kindOf(body.surfaceId) !== 'cmux' || term.CMUX_OUTSIDE)) {
          // A session in iTerm2 or Rex (or cmux, followed from Ravenry
          // mode): bring that tab forward.
          const snap = snapshot.projects.find((x) => x.id === project.id);
          const isCmux = term.kindOf(body.surfaceId) === 'cmux';
          // A session's tab, or a cmux tab where one of its sessions also runs.
          const twin = isCmux && snap && snap.sessions.some((x) => x.alsoOpen && x.alsoOpen.surfaceId === body.surfaceId);
          if (!snap || (!snap.sessions.some((x) => x.surfaceId === body.surfaceId) && !twin)) return sendJson(res, 404, { error: 'No such session in that project.' });
          // cmux refused this board its socket: the cmux app comes forward
          // (`open -b`), which needs no socket, and the person picks the tab.
          const cmuxApp = async () => { const a = await openApp('com.cmuxterm.app'); return sendJson(res, a.ok ? 200 : 500, a.ok ? { ok: true, where: 'cmux', app: true } : { error: a.error }); };
          let denied = false;
          const t = String(body.surfaceId).startsWith('ev:') ? null : await freshTab(body.surfaceId).catch((e) => { denied = !!e.denied; return null; });
          if (!t && isCmux && (denied || (otherTabs.cmux && otherTabs.cmux.denied))) return cmuxApp();
          if (!t) return sendJson(res, 409, { error: `That ${term.nameOf(term.kindOf(body.surfaceId))} tab is closed.` });
          const r = await term.focus(t);
          if (!r.ok && isCmux && term.CMUX_DENIED.test(r.err || '')) return cmuxApp();
          return sendJson(res, r.ok ? 200 : 500, r.ok ? { ok: true, where: term.nameOf(t.kind) } : { error: r.err });
        }
        if (!term.canDrive('cmux')) return sendJson(res, 409, { error: `${project.name} has no open ${term.nameOf(term.BOARD)} tab. Revive it to start one.` });
        const workspaces = await term.cmux.listWorkspaces();
        const ws = workspaces.find((w) => (project.workspaces || []).includes(w.id) && (!body.surfaceId || w.surfaces.some((s) => s.id === body.surfaceId)))
          || workspaces.find((w) => (project.workspaces || []).includes(w.id));
        if (!ws) return sendJson(res, 409, { error: `${project.name} has no open cmux workspace.` });
        const surface = body.surfaceId && ws.surfaces.some((s) => s.id === body.surfaceId) ? body.surfaceId : null;
        const r = await term.focus({ kind: 'cmux', workspaceId: ws.id, surfaceId: surface });
        return sendJson(res, r.ok ? 200 : 500, r.ok ? { ok: true } : { error: r.err });
      }
      return sendJson(res, 404, { error: 'unknown' });
    }
    if (req.method === 'GET') {
      let rel = p === '/' ? 'index.html' : p.slice(1);
      const abs = path.resolve(PUBLIC, rel);
      if (!abs.startsWith(PUBLIC + path.sep) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return sendJson(res, 404, { error: 'not found' });
      // Compressed, with an ETag: a reload sends little and never runs stale code (server/static.mjs).
      return staticFiles.send(req, res, abs, TYPES[path.extname(abs)] || 'application/octet-stream');
    }
    sendJson(res, 405, { error: 'method' });
  } catch (e) {
    // A body refused as it came (refuseBody, readBody): answered with its status and words already.
    if (e && e.httpStatus) {
      console.log(`${req.method} ${p}: ${e.httpStatus} ${e.message}`);
      if (!res.headersSent) sendJson(res, e.httpStatus, { error: e.message });
      return;
    }
    console.error(req.method, p, e);
    if (!res.headersSent) sendJson(res, 500, { error: String(e.message || e) });
  }
}

function makeServer() {
  // No limit on a whole request's time (Node's is 5 min): a file the person adds is any size (a video from the phone on
  // a slow link); headersTimeout still bounds a request that never says what it is.
  const s = http.createServer({ requestTimeout: 0 }, handleRequest);
  // A connection kept two minutes when idle (Node's own is 5 s): the person's routes judge who sent a request once per
  // connection (server/person.mjs, a ravenryd peer of 0.15 to 1 s), so an app's read after a pause (a chat's new
  // reply, 2026-12-01: "it should feel like a real chat app") reuses its judged connection instead of paying again.
  s.keepAliveTimeout = 120000;
  s.headersTimeout = 125000;
  s.on('upgrade', handleUpgrade);
  return s;
}

// cmux reruns `npm start` when it restores this board's terminal, and a
// board may already hold the port (a second tab, a manual start). A board of
// this repo already serving is fine: say so in one line and exit cleanly
// instead of dying on an unhandled EADDRINUSE.
function portHolders() {
  const run = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8' }); } catch { return ''; } };
  return run('/usr/sbin/lsof', ['-tiTCP:' + PORT, '-sTCP:LISTEN']).split('\n').filter(Boolean).map((pid) => ({
    pid,
    command: run('/bin/ps', ['-o', 'command=', '-p', pid]).trim(),
    cwd: (run('/usr/sbin/lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn']).split('\n').find((l) => l.startsWith('n')) || '').slice(1),
  }));
}

function portTaken(e) {
  if (e.code !== 'EADDRINUSE') throw e;
  const holders = portHolders();
  const ours = holders.find((h) => h.command.includes(ROOT) || (h.cwd === ROOT && h.command.includes('server/index.mjs')));
  if (ours) {
    console.log(`Ravenry is already running on http://localhost:${PORT} (pid ${ours.pid}); this one exits.`);
    process.exit(0);
  }
  const h = holders[0];
  console.error(`:${PORT} is taken by ${h ? `pid ${h.pid} (${h.command})` : 'another process'}, not this board. Stop it or set PORT.`);
  process.exit(1);
}

// This Mac's addresses, and every address (IPv6 and IPv4, so a new DHCP
// address still works) only while phone access is on (server/boardlisten.mjs);
// server/phone.mjs decides who gets in.
// A board on a test's data never takes the real board's port: the real one
// would find it there, call it "already running" and exit.
if (SCRATCH_DATA && PORT === 4600) {
  console.error(`Refused: this board's data (${registry.RAVENRY_HOME}) is a test's, and :4600 is the real board's port. Set PORT.`);
  process.exit(1);
}
// The port goes in <RAVENRY_HOME>/board.json so the events hook nudges this
// board wherever it listens (PORT=4700 ravenry); removed when it stops.
const BOARD_FILE = path.join(registry.RAVENRY_HOME, 'board.json');
function forgetPort() { try { if (JSON.parse(fs.readFileSync(BOARD_FILE, 'utf8')).pid === process.pid) fs.rmSync(BOARD_FILE, { force: true }); } catch { /* gone */ } }
startlog.watchStalls();
startlog.sayPriority();
void startlog.profileStart();
console.log(`start: modules loaded, ${Math.round(process.uptime() * 1000)} ms after start`);
// A test's stand-in for the Wi-Fi, refused on a person's board (server/testphone.mjs).
const TEST_PHONE_PORT = testphone.portFrom(process.env, testData());
// Away from home's device (server/tailnet.mjs); a test's control server is refused on a person's board.
tailnet.configure({ bin: () => term.ravenryBin(), forward: PHONE_PORT, control: tailnet.controlFrom(process.env, testData()), access: phone.access, away: phone.away, setAway: phone.setAway });
process.once('exit', () => tailnet.shutdown());
startlog.phase('listen');
// A test's board on this Mac only; the person's on this Mac, and on every
// address while phone access is on (home.mjs hubBind, server/boardlisten.mjs).
const boardPort = boardListeners({ port: PORT, bind: hubBind(), make: makeServer, onTaken: portTaken });
void boardPort.start(() => {
  try { fs.mkdirSync(registry.RAVENRY_HOME, { recursive: true }); fs.writeFileSync(BOARD_FILE, JSON.stringify({ port: PORT, pid: process.pid, at: new Date().toISOString() }) + '\n'); } catch (e) { console.error('board.json:', e.message); }
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, () => { forgetPort(); process.exit(0); });
  process.once('exit', forgetPort);
  const lan = phone.lanAddresses()[0];
  console.log(`Ravenry on http://localhost:${PORT}${lan && !boardPort.fixed ? `, phones on http://${lan.address}:${PORT} while phone access is on` : ''}  (registry ${registry.REGISTRY_PATH})`);
  // Phone access on: the phone port opens with the board (docs/PHONE.md).
  void startlog.step('phone port', () => syncPhonePort());
  if (TEST_PHONE_PORT) testphone.listen(TEST_PHONE_PORT, handleRequest, handleUpgrade);
  // The desktop app's hub after an update: its hooks follow it to this
  // version's folder (server/hookinstall.mjs refreshAppHooks).
  if (process.env.RAVENRY_HUB_SERVICE === '1') {
    void startlog.step('hooks refresh', () => {
      const r = hookinstall.refreshAppHooks();
      for (const [who, ch] of Object.entries(r)) if (ch.length) console.log(`hooks: ${who}'s moved to this version: ${ch.join('; ')}`);
    });
    // The Ravenry skill too: a SKILL.md of ours whose command is gone, or
    // inside the app (an update swaps it), runs <data>/bin/ravenry again.
    void startlog.step('skills refresh', () => {
      const cur = hookinstall.appStableRoot();
      if (!cur) return;
      const data = path.dirname(path.dirname(cur));
      const r = skills.refreshSkills({ stable: path.join(data, 'bin', 'ravenry'), version: path.basename(path.dirname(hookinstall.ROOT)), undoFile: path.join(registry.RAVENRY_HOME, 'skills-undo.json'), backups: path.join(registry.RAVENRY_HOME, 'skills-backup'), env: process.env, home: HOME });
      for (const x of r) console.log(`skills: ${x.kind}'s Ravenry skill runs ${x.to} now (it ran ${x.from || 'nothing'}); the old one is kept in ${x.backup}`);
    });
  }
});
tick();
setInterval(tick, TICK_MS);
// A plan file's git facts came in (server/plans.mjs reads them in the background).
let gitSoon = null;
onGitAnswer(() => { if (!gitSoon) gitSoon = setTimeout(() => { gitSoon = null; wantTick = true; void tick(); }, 600); });
// A session's work folder came in (server/folders.mjs scans transcripts in the background).
onFolderScan(() => { if (!gitSoon) gitSoon = setTimeout(() => { gitSoon = null; wantTick = true; void tick(); }, 600); });
// A transcript's pictures read in the background (server/pictures.mjs): the tick again.
pictures.scanInBackground(() => { if (!gitSoon) gitSoon = setTimeout(() => { gitSoon = null; wantTick = true; void tick(); }, 600); });
// The processes at once, so a session in a pane (one made before an update
// too) is tied to it in the first seconds, not at the minute's refresh.
void startlog.step('first process list', () => refreshProcs());
setInterval(refreshProcs, 60000);
void startlog.step('ideas', () => ideas.load());
setTimeout(() => void startlog.step('ship', () => refreshShip()), 3000);
setInterval(refreshShip, 30000);
// The repeats detector (server/repeats.mjs): daily, and at start when the
// last run is older than a day. The real board seeds itself at start.
// Only once every protected folder has its answer: a seed made while one
// is still asked would miss its projects' rules for a day.
let seedLater = false;
function seedRepeats() {
  if (access.anyWaiting()) { seedLater = true; return; }
  repeats.ensureSeed(cfg()).then(() => { wantTick = true; }).catch((e) => console.error('repeats seed:', e.message));
}
if (cfg().repeatsAuto) setTimeout(seedRepeats, 5000);
repeats.schedule(cfg);

// cmux events only make the next refresh come sooner.
let soon = null;
if (process.env.MC_NO_EVENTS !== '1') {
  term.cmux.watchEvents(() => {
    if (soon) return;
    soon = setTimeout(() => { soon = null; tick(); }, 400);
  });
}

// ravenryd's agent status channel: what its panes' hooks report reaches the
// sessions as hook records, a pane change makes the next refresh come
// sooner, and a hook that waits (a Stop) gets the hand-off's answer.
if (process.env.MC_NO_EVENTS !== '1') {
  term.ravenryStatus({
    onRecord: (rec) => { events.ingestDaemon(rec); },
    onChange: () => {
      if (soon) return;
      soon = setTimeout(() => { soon = null; tick(); }, 400);
    },
    onCheckpoint,
    onLost: (daemon) => checkpoints.dropDaemon(daemon),
    // OpenCode's plugin waiting for the board's answer to a permission
    // (server/opencode.mjs), else the hand-off at a Stop.
    decide: (rep, where) => { const d = asst.decide(rep); return d !== undefined ? d : term.ravenryDecider(rep, where); },
    // Another machine's daemon events and its connection, for the feed (server/feed.mjs).
    onEvent: (e, where) => feed.relayDaemon(e, where),
    onMachine: (name, up, version) => feed.machine(name, up, version),
  });
}

