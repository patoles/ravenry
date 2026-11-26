// --screen desk (SelfTestDesk.swift): the Desk on the demo board, with
// pieces of work of every state from real plans in the demo briefs (the hub
// makes each running plan a piece of work, hub/server/works.mjs), and
// garden-planner's session in a real pane of the app's own daemon: a
// Claude stand-in that reports through `ravenryd hook`, sits at its prompt,
// and, when the board types a plan into it, asks a real `ravenry ask` from
// its pane. The self-test starts that plan with New work, answers the call
// from the Desk, and opens Trace on that pane.
//
//   weather-widget  "Show the units you picked"       ready to accept (every check proven)
//   paper-boat      "Tilt the hull on slopes"         moving, 1 of 2 proven
//   notes-app       "Sync settings across devices"   moving, its session working
//                   "Settings screen on the phone"   moving, no session yet, waits on the one above
//   recipe-box      "Import the old recipes"          needs you: waits at its plan gate
//   garden-planner  New work, started by the self-test, then a call from its pane
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const pad = (x) => String(x).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** A time earlier today, never before midnight (a run just after it). */
const at = (minAgo) => { const d = new Date(Math.max(Date.now() - minAgo * 60000, new Date().setHours(0, 1, 0, 0))); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const head = (title, minAgo, goal, more = []) => [`### ${title}`, `Runs on its own. Started: ${today()} ${at(minAgo)}. Not in the plan: stop and ask.`, `Goal: "${goal}"`, ...more, ''];

export const DESK_PLANS = {
  // Its session works; a second piece of work in the same project waits on the first.
  'notes-app': [...head('Sync settings across devices', 150, 'Settings changed on one device show on the others within a minute', ['Limits: Keep the settings file format; No new dependency']),
    `- [x] Do: Add a sync queue for the settings`, `  - Proof: committed 5c1e2a9 (${at(120)})`,
    `- [x] Done when: A setting changed on the phone shows on the laptop within a minute`, `  - Proof: 20 changes, slowest 38 s, shots/sync-two-devices.png looked at (${at(90)})`,
    `- [ ] Done when: The settings tests pass, before and after`,
    '',
    ...head('Settings screen on the phone', 100, 'The phone has a settings screen that edits the synced settings', ['Waits on: Sync settings across devices']),
    `- [ ] Do: Draw the settings screen`,
    `- [ ] Done when: A setting changed on the phone screen reaches the laptop`].join('\n'),
  'paper-boat': [...head('Tilt the hull on slopes', 70, 'The hull tilts with the slope it sails on, and flat water plays as today', ['Limits: Leave the flat-water physics alone']),
    `- [x] Do: Read the slope under the hull each frame`, `  - Proof: committed 9a7f310 (${at(50)})`,
    `- [x] Done when: The hull tilts with the slope in the test scene`, `  - Proof: shots/tilt-slope.png looked at, 12 degrees on a 12 degree slope (${at(40)})`,
    `- [ ] Done when: The physics tests pass, before and after`,
    `- [ ] Do: Smooth the tilt over a quarter second`].join('\n'),
  'recipe-box': [...head('Import the old recipes', 200, 'Every recipe from the old export is in the box, with its units'),
    `- [x] Do: Read the old export format`, `  - Proof: 220 recipes found in export-2019.json (${at(180)})`,
    `- [x] Done when: 214 of 220 recipes import with their units`, `  - Proof: 214 imported, 6 flagged (${at(150)})`,
    `- [?] Gate: Keep the old import format working?`, `  - Choices: Keep it working | Drop it`, `  - Question: Six recipes use the old format with no units. Keep the old import format working?`,
    `- [ ] Done when: The six old-format recipes import with a note`].join('\n'),
  // Its session is quiet and every check is proven: ready to accept.
  'weather-widget': [...head('Show the units you picked', 60, 'The widget shows Celsius or Fahrenheit as set in the app', ['Limits: No new permission']),
    `- [x] Do: Read the units setting`, `  - Proof: committed 0b2c4d1 (${at(50)})`,
    `- [x] Done when: Switching units in the app changes the widget within a minute`, `  - Proof: switched 10 times, slowest 41 s, shots/widget-units.png looked at (${at(35)})`,
    `- [ ] Do: Tell the testers once you accept it`,
    '', 'Log:', `- ${at(60)} Started from your words, after you checked the steps`, `- ${at(35)} Every done-when check proven`].join('\n'),
};

// Projects with no piece of work and no call: the Desk lists them as quiet,
// so work can start in any. With the demo's seven, 32 projects, as a real
// hub holds: the projects column scrolls. tide-tables is the one the self-test names.
export const DESK_QUIET = ['tide-tables', 'kite-designer', 'bird-log', 'pantry-list', 'bike-routes', 'star-chart', 'tea-timer', 'chess-clock',
  'moss-garden', 'rain-gauge', 'pixel-quilt', 'trail-maps', 'bread-starter', 'fern-catalog', 'moon-phases', 'loom-patterns', 'cello-tuner',
  'fox-tracks', 'ink-swatches', 'harbor-tides', 'ember-stove', 'glass-shelf', 'quiet-hours', 'river-gauge', 'zine-press']
  .map((id) => ({ id, name: id }));

/** The demo briefs with their plans (startDemoHub's prepare). */
export function deskPrepare({ ROOT }) {
  for (const [id, plan] of Object.entries(DESK_PLANS)) {
    const f = path.join(ROOT, id, 'BRIEF.md');
    if (!fs.existsSync(f)) continue;
    fs.appendFileSync(f, `\n## Plan\n${plan}\n`);
  }
}

const sq = (x) => `'${String(x).replace(/'/g, `'\\''`)}'`;

/**
 * garden-planner's session in a pane of the app's daemon: a Claude stand-in
 * at its prompt that reports through the hook, and asks a real call once a
 * plan is typed into it. Returns where the call's answer lands.
 */
export async function deskStandIn({ hub, sock, rd, env, tmp, hookLine, sleep }) {
  const S = hub.sessions['garden-planner'];
  const dir = path.join(tmp, 'desk');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  try { fs.symlinkSync(rd, path.join(dir, 'bin', 'ravenry')); } catch { /* there */ }
  const pidFile = path.join(dir, 'claude.pid'), idFile = path.join(dir, 'call.id'), out = path.join(dir, 'call.out'), typed = path.join(dir, 'typed.log');
  const RULE = '─'.repeat(100);
  const screen = ` ▐▛███▜▌   Claude Code\\n▝▜█████▛▘  Opus with high effort\\n  ▘▘ ▝▝    ~/Projects/garden-planner\\n\\n❯ Add reminders to the planting calendar\\n\\n⏺ The calendar knows each bed\\047s sowing window. Ready for the next step.\\n\\n${RULE}\\n❯ \\n${RULE}\\n  ? for shortcuts\\n`;
  const script = path.join(dir, 'claude');
  fs.writeFileSync(script, [
    `echo $$ > ${sq(pidFile)}`,
    `export PATH=${sq(path.join(dir, 'bin'))}:/usr/bin:/bin`,
    hookLine(rd, S, 'SessionStart'), hookLine(rd, S, 'UserPromptSubmit'), hookLine(rd, S, 'Stop'),
    `printf '\\033]0;✳ Planting reminders\\007'`,
    `printf '${screen}'`,
    // A plan typed into it: the stand-in asks its call from this pane, and waits for the answer.
    `while IFS= read -r line; do`,
    `  printf '%s\\n' "$line" >> ${sq(typed)}`,
    `  case "$line" in *"Run the plan"*)`,
    `    ${hookLine(rd, S, 'UserPromptSubmit')}`,
    `    ravenry ask 'Which reminder text reads better?' --option 'Short: Sow the carrots today' --option 'Friendly: Your carrots would love to go in today' --no-wait > ${sq(idFile)} 2>&1`,
    `    ravenry checkpoint "$(cat ${sq(idFile)})" --wait > ${sq(out)} 2>&1; echo "EXIT $?" >> ${sq(out)}`,
    `    ${hookLine(rd, S, 'Stop')}`,
    `    ;; esac`,
    `done`,
    'exec sleep 100000',
  ].join('\n') + '\n');
  const res = execFileSync(rd, ['new', '--socket', sock, '--cwd', S.folder, '--name', 'Planting reminders', '--label', 'ravenry.session=claude', '--json', '--',
    '/bin/sh', '-c', `/bin/sh ${sq(script)}; exec /bin/zsh -f -i`], { env, encoding: 'utf8' });
  const j = JSON.parse(res);
  const pane = j.id || j.pane?.id;
  let pid = 0;
  for (let i = 0; i < 100 && !pid; i++) { try { pid = Number(fs.readFileSync(pidFile, 'utf8').trim()); } catch { await sleep(50); } }
  if (!pane || !pid) throw new Error(`the desk's Claude stand-in did not start: ${res}`);
  // Its process, as ps lists one in a Ravenry pane.
  const ps = JSON.parse(fs.readFileSync(hub.ps, 'utf8'));
  ps.push({ pid, ppid: 1, rssKb: 310000, startedAt: new Date(Date.now() - 120000).toISOString(), command: `claude --resume ${S.sid}`, cwd: S.folder, env: `TERM_PROGRAM=ravenry RAVENRY_PANE=${pane}` });
  fs.writeFileSync(hub.ps, JSON.stringify(ps));
  // The board sees it before the app starts: garden-planner's session, live at its prompt.
  let seen = false;
  for (let i = 0; i < 150 && !seen; i++) {
    const st = await hub.state();
    const p = (st.projects || []).find((x) => x.id === 'garden-planner');
    seen = !!(p && p.sessions.some((s) => s.surfaceId === `ravenry:${pane}` && s.live));
    if (!seen) await sleep(200);
  }
  return { pane, out, typed, idFile, seen };
}

/** What the agent got back, after the run. */
export function deskAgentResult(r) {
  const read = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return ''; } };
  return { out: read(r.out), typed: read(r.typed), id: read(r.idFile) };
}
