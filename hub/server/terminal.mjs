// The one terminal interface (docs/TERMINALS.md). The rest of the board
// reaches a terminal only through this module: every cmux call, every
// iTerm2 call and every Rex call goes through here, and nothing else
// imports an adapter.
//
// A tab is { kind, surfaceId, workspaceId? }:
//   cmux   { kind: 'cmux', workspaceId, surfaceId } (cmux's UUIDs)
//   iterm  { kind: 'iterm', surfaceId: 'iterm:<UUID>' } (server/iterm.mjs)
//   rex    { kind: 'rex', surfaceId: 'rex:<block uuid>' } (server/rex.mjs)
//   ravenry { kind: 'ravenry', surfaceId: 'ravenry:<pane id>' } (server/ravenryd.mjs)
// The board's ids keep their old shape for cmux (a bare UUID), so a
// surface id with no prefix is a cmux tab.
//
// Which terminal a session runs in comes from its hook events
// (hooks/events.mjs records `terminal` and `terminal_id`). A terminal with
// no adapter here is watch only: the board shows what the events say and
// its controls say why they are off (cannotDrive).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as cmuxAdapter from './cmux.mjs';
import * as iterm from './iterm.mjs';
import * as rex from './rex.mjs';
import * as ravenry from './ravenryd.mjs';
import * as launch from './launch.mjs';
import * as startedfor from './startedfor.mjs';

// The board's own terminal (docs/TERMINALS.md, The board's terminal): the
// one it opens new work in (New project, Revive, Reopen, a hand-off's
// fresh session) and the only one besides iTerm2 and Rex it ever asks.
//   RAVENRY_TERMINAL=cmux|iterm|rex|ravenry   wins
//   CMUX_SURFACE_ID or CMUX_WORKSPACE_ID   started inside cmux: cmux
//   RAVENRY_PANE with TERM_PROGRAM=ravenry   started in a ravenryd pane:
//     ravenry
//   REX_SESSION or REX_BLOCK, unless an ITERM_SESSION_ID with a
//     TERM_PROGRAM other than rex says the iTerm2 tab is the board's own
//     (a Rex server started from iTerm2 hands its variables on)   rex
//   ITERM_SESSION_ID or TERM_PROGRAM=iTerm.app   started in iTerm2: iterm
//   otherwise (launchd, another terminal)   cmux when cmux is installed,
//                                          else iterm when iTerm2 is, else
//                                          rex when Rex's command is found,
//                                          else iterm (with none, every
//                                          session is watch only, and iTerm2
//                                          mode is the one that never needs
//                                          its app)
// In iTerm2 mode and Rex mode the board never runs the cmux CLI: `cmux`
// below is a stand in that answers "nothing there" without starting a process.
export function boardKind(env = process.env, has = fs.existsSync) {
  const want = String(env.RAVENRY_TERMINAL || '').toLowerCase().replace(/^iterm2$/, 'iterm');
  if (want === 'cmux' || want === 'iterm' || want === 'rex' || want === 'ravenry') return want;
  if (env.CMUX_SURFACE_ID || env.CMUX_WORKSPACE_ID) return 'cmux';
  if (env.RAVENRY_PANE && env.TERM_PROGRAM === 'ravenry') return 'ravenry';
  if ((env.REX_SESSION || env.REX_BLOCK) && (env.TERM_PROGRAM === 'rex' || !env.ITERM_SESSION_ID)) return 'rex';
  if (env.ITERM_SESSION_ID || env.TERM_PROGRAM === 'iTerm.app') return 'iterm';
  if (has(env.CMUX_BIN || cmuxAdapter.DEFAULT_CMUX_BIN)) return 'cmux';
  if (appInstalled('iterm', env, has)) return 'iterm';
  if (appInstalled('rex', env, has)) return 'rex';
  return 'iterm';
}

export const BOARD = boardKind();

// Is the board's own terminal app on this Mac? Without it every session is
// watch only, and the page says so in one line with where to get iTerm2.
// MC_APPS=<kinds> (comma separated, "none" for neither) stands in for the
// Mac's apps in tests.
export function appInstalled(kind, env = process.env, has = fs.existsSync) {
  if (env.MC_APPS != null) return env.MC_APPS.split(',').map((x) => x.trim()).includes(kind);
  if (kind === 'cmux') return has(env.CMUX_BIN || cmuxAdapter.DEFAULT_CMUX_BIN);
  if (kind === 'iterm') return [path.join('/Applications', 'iTerm.app'), path.join(os.homedir(), 'Applications', 'iTerm.app')].some((p) => has(p));
  if (kind === 'rex') return !!rex.findBin(env, has);
  if (kind === 'ravenry') return !!ravenry.findBin(env, has);
  return false;
}
export const BOARD_INSTALLED = appInstalled(BOARD);


// What the board calls each terminal the hook can name.
const NAMES = {
  cmux: 'cmux', iterm: 'iTerm2', rex: 'Rex', ravenry: 'Ravenry', 'apple-terminal': 'Terminal', tmux: 'tmux', vscode: 'VS Code',
  ghostty: 'Ghostty', wezterm: 'WezTerm', kitty: 'kitty', warp: 'Warp', alacritty: 'Alacritty', hyper: 'Hyper', zed: 'Zed',
};

export function nameOf(kind) {
  if (!kind) return 'an unknown terminal';
  return NAMES[kind] || kind;
}

const NO_CMUX = {
  CMUX_BIN: cmuxAdapter.CMUX_BIN, DEFAULT_CMUX_BIN: cmuxAdapter.DEFAULT_CMUX_BIN,
  listWorkspaces: async () => [],
  listHookSessions: async () => [],
  sidebarState: async () => null,
  resumeBinding: async () => null,
  currentWorkspace: async () => null,
  watchEvents: () => () => {},
  newWorkspace: async () => ({ ok: false, out: '', err: `this board runs in ${nameOf(BOARD)} mode, so it does not open cmux workspaces` }),
  notify: async () => ({ ok: false, out: '', err: `this board runs in ${nameOf(BOARD)} mode` }),
  pool: cmuxAdapter.pool,
};

// cmux's own listing and extras (workspaces, its hook store, sidebar,
// resume bindings, events, new workspace, notifications), used where the
// board is built around cmux workspaces. In iTerm2 mode and Rex mode, the stand in.
export const cmux = BOARD === 'cmux' ? cmuxAdapter : NO_CMUX;

// In Ravenry mode (the desktop app's hub) cmux is an outside terminal, as
// iTerm2 and Rex are: its tabs are listed only while a session runs there,
// a session there is tied to its tab and its screen is read, and "Open in
// cmux" focuses that tab. It is a read-only mirror: the board never types
// into cmux, closes or opens a cmux tab in this mode (canDrive('cmux') stays
// false and the adapter's writes refuse), so the person answers there or
// continues the session in Ravenry. iTerm2 mode and Rex mode keep never
// running the cmux command.
export const CMUX_OUTSIDE = BOARD === 'ravenry' && appInstalled('cmux');
// cmux's refusal of a program it did not start (server/cmux.mjs).
export const CMUX_DENIED = cmuxAdapter.DENIED;

// The terminals besides cmux that list their own tabs, which the board asks
// only while some session runs there (server/index.mjs refreshOtherTabs).
export const OTHER_KINDS = CMUX_OUTSIDE ? ['iterm', 'rex', 'ravenry', 'cmux'] : ['iterm', 'rex', 'ravenry'];

// The kind of terminal a board surface id belongs to.
export function kindOf(surfaceId) {
  const s = String(surfaceId || '');
  if (s.startsWith(iterm.PREFIX)) return 'iterm';
  if (s.startsWith(rex.PREFIX)) return 'rex';
  if (s.startsWith(ravenry.PREFIX)) return 'ravenry';
  return 'cmux';
}

// The board's tab id for a session the events place in a terminal with an
// adapter other than cmux (cmux sessions carry their surface id already).
export function tabIdFor(kind, terminalId) {
  if (kind === 'iterm') return iterm.tabIdOf(terminalId);
  if (kind === 'rex') return rex.tabIdOf(terminalId);
  if (kind === 'ravenry') return ravenry.tabIdOf(terminalId);
  // A cmux tab's id is cmux's surface UUID (the events' surface_id).
  if (kind === 'cmux') return /^[0-9A-Fa-f-]{36}$/.test(String(terminalId || '')) ? String(terminalId) : null;
  return null;
}

// A write to cmux outside cmux mode: refused here, whatever the caller checked.
const READ_ONLY = async () => ({ ok: false, out: '', err: `this board runs in ${nameOf(BOARD)} mode and only reads cmux; answer the session in cmux` });
const cmuxWrite = (fn) => (BOARD === 'cmux' ? fn : READ_ONLY);

// cmux's tabs as an outside terminal lists them: every terminal surface
// with its workspace (`tree --all`). A refusal of cmux's socket throws with
// `denied` set (server/cmux.mjs).
async function cmuxTabs() {
  const out = [];
  for (const w of await cmuxAdapter.listWorkspaces()) {
    for (const s of w.surfaces) if (!s.type || s.type === 'terminal') out.push({ id: s.id, title: s.title || '', workspaceId: w.id, workspaceRef: w.ref, workspaceTitle: w.title, paneId: s.paneId || null });
  }
  return out;
}

const ADAPTERS = {
  cmux: {
    listTabs: () => cmuxTabs(),
    readScreen: (t, n) => cmuxAdapter.readScreen(t.workspaceId, t.surfaceId, n),
    readStyled: (t) => cmuxAdapter.readStyled(t.workspaceId, t.surfaceId),
    pasteText: cmuxWrite((t, text) => cmuxAdapter.pasteText(t.workspaceId, t.surfaceId, text)),
    typeText: cmuxWrite((t, text) => cmuxAdapter.typeText(t.workspaceId, t.surfaceId, text)),
    pressKey: cmuxWrite((t, k) => cmuxAdapter.pressKey(t.workspaceId, t.surfaceId, k)),
    focus: (t) => cmuxAdapter.focusSurface(t.workspaceId, t.surfaceId),
    close: cmuxWrite((t) => cmuxAdapter.closeSurface(t.workspaceId, t.surfaceId)),
    openTab: cmuxWrite((o) => cmuxAdapter.newTerminalSurface({ workspaceId: o.workspaceId, paneId: o.paneId || null, cwd: o.cwd || null })),
  },
  iterm: {
    listTabs: () => iterm.listTabs(),
    readScreen: (t, n) => iterm.readScreen(t.surfaceId, n),
    // iTerm2's AppleScript gives no styles.
    readStyled: async () => null,
    pasteText: (t, text) => iterm.pasteText(t.surfaceId, text),
    // AppleScript `write text` with no newline arrives as typed input.
    typeText: (t, text) => iterm.pasteText(t.surfaceId, text),
    pressKey: (t, k) => iterm.pressKey(t.surfaceId, k),
    focus: (t) => iterm.focus(t.surfaceId),
    close: (t) => iterm.close(t.surfaceId),
    openTab: (o) => iterm.openTab({ near: o.near || null, command: Array.isArray(o.command) ? launch.asLine(o.command) : null }),
  },
  rex: {
    listTabs: () => rex.listTabs(),
    readScreen: (t, n) => rex.readScreen(t.surfaceId, n),
    // `rex capture --format=html` has styles, but nothing reads them yet.
    readStyled: async () => null,
    pasteText: (t, text) => rex.pasteText(t.surfaceId, text),
    // `rex send` delivers exact bytes, which arrive as typed input.
    typeText: (t, text) => rex.pasteText(t.surfaceId, text),
    pressKey: (t, k) => rex.pressKey(t.surfaceId, k),
    focus: (t) => rex.focus(t.surfaceId),
    close: (t) => rex.close(t.surfaceId),
    openTab: (o) => rex.openTab({ near: o.near || null, session: o.session || null, cwd: o.cwd || null, label: o.label || null, command: o.command || null }),
  },
  // Ravenry's own panes, in ravenryd over protocol v1.
  ravenry: {
    listTabs: () => ravenry.listTabs(),
    readScreen: (t, n) => ravenry.readScreen(t.surfaceId, n),
    // pane.capture with styles: Claude Code's suggestion is dim there.
    readStyled: (t) => ravenry.readStyled(t.surfaceId),
    // `t.by`: a person typed it (server/index.mjs sendMessage), so the
    // daemon tags the input as theirs.
    pasteText: (t, text) => ravenry.pasteText(t.surfaceId, text, t.by || null),
    // The daemon's typed mode: one key at a time, never one read.
    typeText: (t, text) => ravenry.typeText(t.surfaceId, text, t.by || null),
    pressKey: (t, k) => ravenry.pressKey(t.surfaceId, k, t.by || null),
    focus: (t) => ravenry.focus(t.surfaceId),
    close: (t) => ravenry.close(t.surfaceId),
    openTab: (o) => ravenry.openTab({ near: o.near || null, cwd: o.cwd || null, label: o.label || null, machine: o.machine || null, labels: o.labels || null, env: o.env || null, command: o.command || null }),
  },
};

// Terminals whose new tab can run a program of the board's instead of the
// login shell (server/launch.mjs): a Ravenry pane (pane.new's command), a
// Rex window (`-- COMMAND`), an iTerm2 tab (AppleScript's `command`). cmux's
// CLI only types a command into a new tab's shell, so it is not one.
const STARTS_COMMAND = new Set(['ravenry', 'rex', 'iterm']);
export const startsCommand = (kind) => STARTS_COMMAND.has(kind);

// Opens a NEW tab and starts an assistant in it (server/launch.mjs).
export const startInTab = (o) => launch.startInTab({ openTab, readScreen, pasteText, pressKey, startsCommand }, o);
// Types a command into a tab's shell once it shows a quiet prompt (a new cmux workspace's first tab).
export const typeWhenReady = (tab, line, o) => launch.typeWhenReady({ readScreen, pasteText, pressKey }, tab, line, o);

// Terminals the board can type into, read and open tabs in. A board in
// iTerm2 mode or Rex mode leaves cmux alone, so its sessions there are watch only.
export function canDrive(kind) {
  if (kind === 'cmux' && BOARD !== 'cmux') return false;
  return !!ADAPTERS[kind];
}

// Why the board cannot act on a session in this terminal, in plain words
// (null when it can). `open` is false when the terminal has an adapter but
// the session's tab was not found in it.
export function cannotDrive(kind, { open = true } = {}) {
  if (!kind) return "The board does not know which terminal this session runs in, so it only shows what the session's hook events say. Answer it in its own window.";
  if (kind === 'cmux' && CMUX_OUTSIDE) return open ? 'This session runs in cmux. Ravenry shows it from there and does not type into cmux: answer it in cmux, or continue it in Ravenry.' : "Ravenry cannot find this session's cmux tab, so it shows what the session's hook events say.";
  if (kind === 'cmux' && BOARD !== 'cmux') return `This session runs in cmux, and this board runs in ${nameOf(BOARD)}, so it only shows what the session's hook events say. Answer it in cmux.`;
  if (!canDrive(kind)) return `This session runs in ${nameOf(kind)}. The board cannot read or type into ${nameOf(kind)} yet, so it only shows what the session's hook events say. Answer it in ${nameOf(kind)}.`;
  if (!open) return `The board cannot find this session's ${nameOf(kind)} tab, so it only shows what the session's hook events say.`;
  return null;
}

// The same, short, for the composer: why nothing can be typed from here.
export function cannotType(kind, { open = true } = {}) {
  if (!kind) return 'The board does not know which terminal this session runs in, so it cannot type into it.';
  if (kind === 'cmux' && CMUX_OUTSIDE) return 'This session runs in cmux, so Ravenry does not type into it. Answer it in cmux, or continue it in Ravenry.';
  if (kind === 'cmux' && BOARD !== 'cmux') return `This session runs in cmux and this board runs in ${nameOf(BOARD)}, so it cannot type into it. Answer it in cmux.`;
  if (!canDrive(kind)) return `This session runs in ${nameOf(kind)}, so the board cannot type into it. Answer it in ${nameOf(kind)}.`;
  if (!open) return `The board cannot find this session's ${nameOf(kind)} tab, so it cannot type into it.`;
  return null;
}

// Where a session's fresh session (a hand-off's) opens: the terminal it ran
// in when the board can open tabs there. In Ravenry mode (the app's hub), a
// session in a terminal the board cannot open tabs in (cmux, which it only
// reads; Ghostty, Terminal...) hands off into a Ravenry pane instead; the
// other modes keep it where it ran (and say so when it cannot open there).
export function freshTerminal(where, board = BOARD) {
  const can = where.kind === 'cmux' ? board === 'cmux' : !!ADAPTERS[where.kind];
  return can || board !== 'ravenry' ? where : { kind: 'ravenry', near: null };
}

function adapter(tab) {
  const a = tab && ADAPTERS[tab.kind || 'cmux'];
  if (!a) throw new Error(`no adapter for ${nameOf(tab && tab.kind)}`);
  return a;
}

// The tabs of a terminal that lists its own (iTerm2, Rex): [{ id, title, ... }].
export async function listTabs(kind) {
  const a = ADAPTERS[kind];
  if (!a || !a.listTabs) return [];
  return a.listTabs();
}

// The last `lines` lines of a tab as plain text, or null.
export const readScreen = (tab, lines = 40) => adapter(tab).readScreen(tab, lines);
// The last read with its soft-wrapped lines joined (a Ravenry pane's), or null.
export const joinedRead = (tab) => (kindOf(tab.surfaceId) === 'ravenry' ? ravenry.lastJoined(tab.surfaceId) : null);
// The hyperlinks (OSC 8) of the last read, where the terminal gives them (a
// Ravenry pane's): [{ t, u, line }], else none.
export const readLinks = (tab) => (kindOf(tab.surfaceId) === 'ravenry' ? ravenry.lastLinks(tab.surfaceId) : []);
// The screen with its styles (cmux's render grid, a Ravenry pane's styled
// capture), or null where the terminal has none (server/suggestion.mjs). MC_NO_STYLED_READ=1 (tests)
// makes every terminal answer none, so the probe path runs on real cmux.
export const readStyled = (tab) => {
  const a = adapter(tab);
  return a.readStyled && process.env.MC_NO_STYLED_READ !== '1' ? a.readStyled(tab) : Promise.resolve(null);
};
// The newest entries of a Ravenry pane's input log, and the name the hub's
// own writes carry there (server/sendconfirm.mjs leftInLog); null elsewhere.
export const recentInputs = async (tab, limit = 6) => (kindOf(tab.surfaceId) === 'ravenry' ? ravenry.recentInputs(tab.surfaceId, limit) : null);
export const HUB_CLIENT = ravenry.HUB_CLIENT;
// Text as written (newlines kept, no Enter). { ok, err }.
export const pasteText = (tab, text) => adapter(tab).pasteText(tab, text);
// Text as keystrokes (no paste), for the "!" that turns on bash mode.
export const typeText = (tab, text) => adapter(tab).typeText(tab, text);
// One named key: enter, up, down, backspace. { ok, err }.
export const pressKey = (tab, key) => adapter(tab).pressKey(tab, key);
// Brings the terminal forward on that tab. { ok, err }.
export const focus = (tab) => adapter(tab).focus(tab);
// Closes one tab (ends the Claude in it). { ok, err }.
export const close = (tab) => adapter(tab).close(tab);
// A NEW tab: cmux { workspaceId, paneId, cwd }, iTerm2 { near } (a session
// id whose window gets the tab), Rex { near, session, cwd, label } (a pane
// whose Rex session gets the tab, else that Rex session, else a new Rex
// session named label). { ok, surfaceId, surfaceRef } or { ok: false, err }.
// `project`: the project its session is started for, kept (server/startedfor.mjs).
export async function openTab(kind, opts) {
  const made = await adapter({ kind }).openTab(opts || {});
  if (made && made.ok && opts && opts.project) startedfor.record(made.surfaceId, opts.project);
  return made;
}

// A small pool so one tick does not spawn 50 processes at once.
export const pool = cmuxAdapter.pool;

// Rex's extras: whether it can be driven now (`rex whoami`: its command, its
// server, its API revision), and its events as a hint to refresh sooner.
export const rexCheck = (o) => rex.check(o);
export const rexWatch = (ids, onEvent) => rex.watch(ids, onEvent);

// Ravenry's extras: the agent status channel of every ravenryd (what its
// panes' hooks report, as hook records, and the hub's answer to a hook that
// waits), and the hand-off decider that answers it.
export const ravenryStatus = (o) => ravenry.startStatus(o);
export const ravenryDecider = (report, where) => ravenry.handoffDecider(report, where);
// Remote machines, sessions started through the hub, checkpoint answers.
export const ravenryMachineOf = (surfaceId) => ravenry.machineOfTab(surfaceId);
export const ravenryMachineUnlisted = (name) => ravenry.machineUnlisted(name);
export const ravenryStart = (o) => ravenry.startSession(o);
export const ravenryClose = (id) => ravenry.close(id);
export const ravenryAnswer = (daemon, params) => ravenry.answerCheckpoint(daemon, params);
export const ravenryCancel = (daemon, params) => ravenry.cancelCheckpoint(daemon, params);
export const ravenryApprove = (o) => ravenry.newApprove(o);
export const ravenryBin = () => ravenry.findBin();
export const ravenryReadFile = (daemon, file, o) => ravenry.readDaemonFile(daemon, file, o);
export const ravenryPaneAgent = (pane) => ravenry.paneAgent(pane);
export const ravenryDaemonsHere = () => ravenry.localSockets();
