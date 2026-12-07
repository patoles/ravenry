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
//
// And the person's ordinary sessions, of no piece of work (DESK_SESSIONS, the
// Desk's live sessions, the desk3 picture A), one in each state, each where
// the board's sidebar puts it:
//
//   chord-lab     working 41 min, its terminal's busy line live   Working: Moving; the self-test makes it a piece
//                 of work, and it is told in one line where its checks are
//   jump-game     its last message ends on a question, 22 min ago  Needs you: answered from its card
//   site-builder  a permission dialog open in its tab               Needs you: answered with its Yes button
//   letter-press  the person's reply half typed in its prompt       Needs you: its draft's card, sent from it
//   reel-maker    finished a turn 3 h ago, handed back, its last   Needs you: Back to you, its reply's first lines on
//                 reply 40 lines of Markdown (REEL_REPLY)          its card, Read it all, answered from its card,
//                                                                  then a reply typed from its detail
//   print-shop    finished a turn 5 h ago, its brief waiting on    Waiting on others, with what it waits on
//                 the printer's proofs
//   map-sketch, song-book, bike-shop   idle for 2, 4 and 6 days     Idle, folded into one line
//
// Each of those it types into is a prompt of the fake cmux (deskPrompts):
// what the board types lands in its "sent", a pick in its "keys". The ones
// that answer (deskReact) start a turn on what they get and end it a moment
// later, as a Claude would: a call answered leaves Your calls.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { deskChatPrepare, png } from './deskchat-fixture.mjs';
import { oneAgentLines, ONE_AGENT } from '../../../hub/tools/fixtures/bg-agents.mjs';

const pad = (x) => String(x).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/**
 * A plan's times on the true clock, at any hour of the run: Started on its own day and minute, and each later time
 * `minAgo` minutes back, "HH:MM" on the Started day, else with its date (server/planfmt.mjs reads "14:40" and
 * "2026-11-03 14:40"). Never clamped to the day's first minute: just after midnight two Proofs of a plan would share
 * it, and a plan started yesterday would read as started today.
 */
const clockOf = (startMin) => {
  const s = new Date(Date.now() - startMin * 60000);
  return { started: `${ymd(s)} ${hm(s)}`, at: (minAgo) => { const d = new Date(Date.now() - minAgo * 60000); return ymd(d) === ymd(s) ? hm(d) : `${ymd(d)} ${hm(d)}`; } };
};
const CLOCK = { notes: clockOf(150), screen: clockOf(100), boat: clockOf(70), recipe: clockOf(200), weather: clockOf(60), talk: clockOf(840) };
/** The piece of work made in a talk and not started, in weather-widget's brief. */
export const TALK_TITLE = 'Lock screen widget';
const head = (title, c, goal, more = []) => [`### ${title}`, `Runs on its own. Started: ${c.started}. Not in the plan: stop and ask.`, `Goal: "${goal}"`, ...more, ''];

export const DESK_PLANS = {
  // Its session works; a second piece of work in the same project waits on the first.
  'notes-app': [...head('Sync settings across devices', CLOCK.notes, 'Settings changed on one device show on the others within a minute', ['Limits: Keep the settings file format; No new dependency']),
    `- [x] Do: Add a sync queue for the settings`, `  - Proof: committed 5c1e2a9 (${CLOCK.notes.at(120)})`,
    `- [x] Done when: A setting changed on the phone shows on the laptop within a minute`, `  - Proof: 20 changes, slowest 38 s, shots/sync-two-devices.png looked at (${CLOCK.notes.at(90)})`,
    `- [ ] Done when: The settings tests pass, before and after`,
    '',
    ...head('Settings screen on the phone', CLOCK.screen, 'The phone has a settings screen that edits the synced settings', ['Waits on: Sync settings across devices']),
    `- [ ] Do: Draw the settings screen`,
    `- [ ] Done when: A setting changed on the phone screen reaches the laptop`].join('\n'),
  'paper-boat': [...head('Tilt the hull on slopes', CLOCK.boat, 'The hull tilts with the slope it sails on, and flat water plays as today', ['Limits: Leave the flat-water physics alone']),
    `- [x] Do: Read the slope under the hull each frame`, `  - Proof: committed 9a7f310 (${CLOCK.boat.at(50)})`,
    `- [x] Done when: The hull tilts with the slope in the test scene`, `  - Proof: shots/tilt-slope.png looked at, 12 degrees on a 12 degree slope (${CLOCK.boat.at(40)})`,
    `- [ ] Done when: The physics tests pass, before and after`,
    `- [ ] Do: Smooth the tilt over a quarter second`].join('\n'),
  'recipe-box': [...head('Import the old recipes', CLOCK.recipe, 'Every recipe from the old export is in the box, with its units'),
    `- [x] Do: Read the old export format`, `  - Proof: 220 recipes found in export-2019.json (${CLOCK.recipe.at(180)})`,
    `- [x] Done when: 214 of 220 recipes import with their units`, `  - Proof: 214 imported, 6 flagged (${CLOCK.recipe.at(150)})`,
    `- [?] Gate: Keep the old import format working?`, `  - Choices: Keep it working | Drop it`, `  - Question: Six recipes use the old format with no units. Keep the old import format working?`,
    `- [ ] Done when: The six old-format recipes import with a note`].join('\n'),
  // Its session is quiet and every check is proven: ready to accept.
  'weather-widget': [...head('Show the units you picked', CLOCK.weather, 'The widget shows Celsius or Fahrenheit as set in the app', ['Limits: No new permission']),
    `- [x] Do: Read the units setting`, `  - Proof: committed 0b2c4d1 (${CLOCK.weather.at(50)})`,
    `- [x] Done when: Switching units in the app changes the widget within a minute`, `  - Proof: switched 10 times, slowest 41 s, shots/widget-units.png looked at (${CLOCK.weather.at(35)})`,
    `- [ ] Do: Tell the testers once you accept it`,
    '', 'Log:', `- ${CLOCK.weather.at(60)} Started from your words, after you checked the steps`, `- ${CLOCK.weather.at(35)} Every done-when check proven`,
    // A piece of work made in a talk that nobody started (docs/TALK.md): never under Working, never counted as working.
    '', ...head(TALK_TITLE, CLOCK.talk, 'A lock screen widget with today and tomorrow', ['From a talk: not started yet.']),
    `- [ ] Do: A lock screen widget with today and tomorrow`,
    '', 'Log:', `- ${CLOCK.talk.at(840)} Made in a talk, with no done-when yet`].join('\n'),
};

const W = 100;
const RULE = '─'.repeat(W);
const banner = (dir) => ` ▐▛███▜▌   Claude Code\n▝▜█████▛▘  Opus with high effort\n  ▘▘ ▝▝    ~/Projects/${dir}\n\n`;
const prompt = (footer = '  ? for shortcuts') => `${RULE}\n❯ \n${RULE}\n${footer}\n`;
const sid = (n) => `f0f0f0f0-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const idle = (id, title, n, minAgo, ask, said) => ({
  id, name: id, title: `✳ ${title}`, sid: sid(n), ctx: 90000 + n * 31000,
  brief: `# ${id}\n\nGoal: ${title}.\n`,
  screen: banner(id) + `❯ ${ask}\n\n⏺ ${said}\n\n` + prompt(),
  events: [['SessionStart', minAgo + 30], ['UserPromptSubmit', minAgo + 20], ['Stop', minAgo]],
  turn: [ask, said, minAgo],
});

/**
 * reel-maker's last reply, whole: 40 lines of Markdown, as a real agent ends
 * a turn (what it did, steps to try in bold, what is not done). The Desk's
 * Back to you card shows its first lines, its panel all of it.
 */
export const REEL_REPLY = [
  '**The reel is cut**, 2 min 10 s, in docs/reel/reel-v3.mp4. The music is the one thing left, and it is yours to pick.',
  '',
  'What changed since the last cut:',
  '',
  '1. **Opening shot.** The drone pass over the harbour opens the reel now, 6 s, then the title.',
  '2. **Pace.** Every shot after the first minute is 3 s or shorter, so the middle no longer drags.',
  '3. **Titles.** Each project name comes in on the beat, white on black, 1.5 s.',
  '4. **Ending.** The last shot holds 4 s on the logo, with the contact line under it.',
  '5. **Sound.** The room noise under the two interviews is down by half.',
  '',
  'To judge it, watch it once at full screen, then once on a phone:',
  '',
  '- [ ] the opening reads in the first 6 s',
  '- [ ] no shot in the middle feels long',
  '- [ ] every title is readable on the phone',
  '- [ ] the ending holds long enough to read the contact line',
  '',
  '## The music',
  '',
  'Three tracks fit the cut, each 2 min 10 s or longer:',
  '',
  '| Track | Feel | Tempo |',
  '| --- | --- | --- |',
  '| docs/reel/music/tide.mp3 | calm, piano | 84 bpm |',
  '| docs/reel/music/lift.mp3 | bright, guitar | 112 bpm |',
  '| docs/reel/music/drive.mp3 | fast, drums | 128 bpm |',
  '',
  'The cuts land on the beat with **lift** as they are. With **tide** I would slow the middle by a second a shot; with **drive** the titles come in too fast to read.',
  '',
  '## How it was checked',
  '',
  '```',
  'ffprobe docs/reel/reel-v3.mp4   # 130.2 s, 1920x1080, 30 fps',
  '```',
  '',
  'Watched start to end twice. Nothing is pushed, the cut is committed on this Mac only.',
  '',
  '## Not done',
  '',
  'The captions for the sound-off version, and the 9:16 crop for the phone. Say which track and I will lay it in.',
].join('\n');

/** The person's ordinary sessions, one in each state (startDemoHub's more). */
export const DESK_SESSIONS = [
  { id: 'chord-lab', name: 'chord-lab', title: '⠂ Chord detection', sid: sid(1), ctx: 584000,
    brief: '# Chord Lab\n\nGoal: Name the chord a guitar plays, from the microphone.\n\n## Next step\nTest the detector on the recorded strums.\n',
    screen: banner('chord-lab') + '❯ Test the detector on the recorded strums\n\n⏺ Bash(npm run strums)\n  ⎿  9 of 12 chords right\n\n✻ Testing the detector on the strums… (41m 12s · esc to interrupt)\n\n' + prompt('  esc to interrupt'),
    events: [['SessionStart', 90], ['UserPromptSubmit', 41]],
    turn: ['Test the detector on the recorded strums', 'Nine of twelve chords come out right so far.', 1], working: true },
  { id: 'jump-game', name: 'jump-game', title: '✳ Jump feel', sid: sid(2), ctx: 210000,
    brief: '# Jump Game\n\nGoal: A platformer whose jump feels fair.\n',
    screen: banner('jump-game') + '❯ Tune the jump\n\n⏺ Coyote time is in at 120 ms and the test level plays.\n\n  Keep coyote time at 120 ms, or try 90 ms in the next build?\n\n' + prompt(),
    events: [['SessionStart', 80], ['UserPromptSubmit', 60], ['Stop', 22, { ends_on_question: true, question: 'Keep coyote time at 120 ms, or try 90 ms in the next build?' }]],
    turn: ['Tune the jump', 'Coyote time is in at 120 ms and the test level plays.\n\nKeep coyote time at 120 ms, or try 90 ms in the next build?', 22] },
  idle('reel-maker', 'Demo reel', 3, 180, 'Cut the demo reel', REEL_REPLY),
  { id: 'site-builder', name: 'site-builder', title: '✳ Site build', sid: sid(7), ctx: 160000,
    brief: '# Site Builder\n\nGoal: A static site for the shop.\n',
    screen: banner('site-builder') + `❯ Build the site\n\n⏺ The site needs its packages first.\n\n${RULE}\n Bash command\n\n   npm install\n   Install the site's packages\n\n Do you want to proceed?\n ❯ 1. Yes\n   2. Yes, and don't ask again for npm install commands in this project\n   3. No, and tell Claude what to do differently (esc)\n\n Esc to cancel\n`,
    events: [['SessionStart', 30], ['UserPromptSubmit', 6], ['Notification', 4, { notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash' }]],
    turn: ['Build the site', 'The site needs its packages first.', 4], working: true,
    // Its Enter: the dialog closes, the install runs.
    after: banner('site-builder') + '❯ Build the site\n\n⏺ Bash(npm install)\n  ⎿  Running…\n\n✻ Installing the packages… (4s · esc to interrupt)\n\n' + prompt('  esc to interrupt') },
  { ...idle('letter-press', 'Letter footer', 8, 50, 'Add a footer to the letters', 'The footer is on the first page. You are reviewing the layout; next, the other pages.'),
    draft: 'add the footer to every page, not just the first' },
  // Waiting on others: its brief says on whom.
  { ...idle('print-shop', 'Poster run', 9, 60 * 5, 'Send the posters to print', 'The posters are sent; the printer sends proofs by Friday.'),
    brief: '# Print Shop\n\nGoal: Posters for the spring fair.\nWaiting on: the printer\'s proofs\n' },
  idle('map-sketch', 'Trail sketch', 4, 60 * 49, 'Sketch the trail map', 'The trail map is sketched in docs/map.png.'),
  idle('song-book', 'Chord charts', 5, 60 * 24 * 4, 'Lay out the chord charts', 'The charts are laid out, two to a page.'),
  idle('bike-shop', 'Price list', 6, 60 * 24 * 6, 'Update the price list', 'The price list is updated for the spring.'),
];

// --screen perf (SelfTestPerf.swift): the board at the person's scale (2026-12-02: about 45 projects, 31 idle, 20 and
// more sessions, one 140 MB transcript, 7 calls): six more sessions beside the Desk's, two of them working; ledger-sync's
// transcript is the big one (perfPrepare), its last turn 2 hours ago so the Desk lists it.
const working = (id, title, n, minAgo, ask, doing) => ({
  id, name: id, title: `⠂ ${title}`, sid: sid(n), ctx: 120000 + n * 9000,
  brief: `# ${id}\n\nGoal: ${title}.\n`,
  screen: banner(id) + `❯ ${ask}\n\n⏺ ${doing}\n\n✻ Working… (${minAgo}m · esc to interrupt)\n\n` + prompt('  esc to interrupt'),
  events: [['SessionStart', minAgo + 20], ['UserPromptSubmit', minAgo]],
  turn: [ask, doing, 0.5], working: true,
});
export const PERF_SESSIONS = [
  idle('ledger-sync', 'Ledger import', 20, 120, 'Import last year\'s ledger', 'The ledger is imported: 4,812 lines, 3 flagged for a look.'),
  working('photo-sorter', 'Sorting by date', 21, 12, 'Sort the photos by the day they were taken', 'Reading the dates from 2,300 photos.'),
  idle('hike-planner', 'Elevation chart', 22, 35, 'Draw the elevation chart', 'The chart is drawn under the map.'),
  idle('budget-sheet', 'Monthly totals', 23, 200, 'Add the monthly totals', 'Each month has its total, and the year its sum.'),
  idle('synth-patch', 'Filter sweep', 24, 60 * 50, 'Save the filter sweep patch', 'The patch is saved as sweep-2.'),
  working('quiz-night', 'Round three', 25, 6, 'Write round three', 'Writing ten questions on rivers.'),
];

/**
 * --screen perf: ledger-sync's transcript grown to about 140 MB before the board starts (earlier turns, each a
 * question, an answer with a tool call, and a long tool result), its last turn kept at its end.
 */
export function perfPrepare({ HOME, ROOT }) {
  const p = PERF_SESSIONS[0];
  const folder = path.join(ROOT, p.id);
  const f = path.join(HOME, '.claude', 'projects', folder.replace(/[^A-Za-z0-9-]/g, '-'), `${p.sid}.jsonl`);
  const last = fs.readFileSync(f, 'utf8');
  const fd = fs.openSync(f, 'w');
  const out = 'ledger line '.repeat(600);
  const start = Date.now() - 30 * 24 * 3600000;
  let size = 0, n = 0;
  while (size < 140 * 1024 * 1024) {
    const at = new Date(start + n * 60000).toISOString();
    const base = { cwd: folder, sessionId: p.sid, isSidechain: false };
    const lines = [
      { ...base, type: 'user', uuid: `pu${n}`, timestamp: at, message: { role: 'user', content: `Check the ledger's month ${n % 12 + 1} against the bank export, batch ${n}` } },
      { ...base, type: 'assistant', uuid: `pa${n}`, timestamp: at, message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: `Batch ${n}: reading the export.` }, { type: 'tool_use', id: `tu${n}`, name: 'Bash', input: { command: `node tools/check-month.mjs ${n}` } }] } },
      { ...base, type: 'user', uuid: `pr${n}`, timestamp: at, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `tu${n}`, content: out }] } },
      { ...base, type: 'assistant', uuid: `pb${n}`, timestamp: at, message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: `Batch ${n} matches the bank export.` }] } },
    ].map((l) => JSON.stringify(l)).join('\n') + '\n';
    fs.writeSync(fd, lines);
    size += Buffer.byteLength(lines);
    n++;
  }
  fs.writeSync(fd, last);
  fs.closeSync(fd);
}

/**
 * --screen perf: the two working sessions write as Claude Code does while it works (a step every second), so the
 * board's state changes under the Desk as a real board's does while sessions work.
 */
export function perfTick(hub, n) {
  for (const id of ['photo-sorter', 'quiz-night']) {
    const f = hub.transcript(id);
    if (!f) continue;
    const head = JSON.parse(fs.readFileSync(f, 'utf8').split('\n')[0]);
    const at = new Date().toISOString();
    const base = { cwd: head.cwd, sessionId: head.sessionId, isSidechain: false, timestamp: at };
    fs.appendFileSync(f, [
      { ...base, type: 'assistant', uuid: `tk${id}${n}`, message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: `tt${id}${n}`, name: 'Bash', input: { command: `node step.mjs ${n}` } }] } },
      { ...base, type: 'user', uuid: `tr${id}${n}`, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `tt${id}${n}`, content: `step ${n} done` }] } },
    ].map((l) => JSON.stringify(l)).join('\n') + '\n');
  }
}

/** --screen perf: seven calls waiting (real `ravenry ask`s in this test's daemon, each from a project's folder). */
export function perfCalls({ tmp, rd, sock, env, root }) {
  const dir = path.join(tmp, 'perf-calls');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  try { fs.symlinkSync(rd, path.join(dir, 'bin', 'ravenry')); } catch { /* there */ }
  const asks = [
    ['tide-tables', 'Show the tides as a curve or as a table?', ['A curve', 'A table']],
    ['kite-designer', 'Keep the tail ribbons or drop them?', ['Keep them', 'Drop them']],
    ['bird-log', 'Sort the sightings by date or by bird?', ['By date', 'By bird']],
    ['pantry-list', 'Group the shelf by aisle or by meal?', ['By aisle', 'By meal']],
    ['star-chart', 'Label every star or only the bright ones?', ['Every star', 'Only the bright ones']],
    ['tea-timer', 'Ring once or ring until stopped?', ['Once', 'Until stopped']],
    ['chess-clock', 'Add a delay mode or keep increment only?', ['Add a delay mode', 'Increment only']],
  ];
  const kids = asks.map(([id, q, opts]) => spawn(path.join(dir, 'bin', 'ravenry'), ['ask', q, ...opts.flatMap((o) => ['--option', o]), '--socket', sock],
    { cwd: fs.existsSync(path.join(root, id)) ? path.join(root, id) : root, env, stdio: 'ignore' }));
  return { stop() { for (const k of kids) { try { k.kill(); } catch { /* gone */ } } } };
}

// Projects with no piece of work and no call: the Desk lists them as quiet,
// so work can start in any. With the demo's eight, 33 projects, as a real
// hub holds: the projects column scrolls. tide-tables is the one the self-test names.
export const DESK_QUIET = ['tide-tables', 'kite-designer', 'bird-log', 'pantry-list', 'bike-routes', 'star-chart', 'tea-timer', 'chess-clock',
  'moss-garden', 'rain-gauge', 'pixel-quilt', 'trail-maps', 'bread-starter', 'fern-catalog', 'moon-phases', 'loom-patterns', 'cello-tuner',
  'fox-tracks', 'ink-swatches', 'harbor-tides', 'ember-stove', 'glass-shelf', 'quiet-hours', 'river-gauge', 'zine-press']
  .map((id) => ({ id, name: id }));

/** The sessions the board types into: chord-lab (told on Make it a piece of work), the call, the draft, Back to you and the detail's reply. */
export const DESK_TYPED = ['chord-lab', 'jump-game', 'letter-press', 'reel-maker'];
/** The ones that answer what they get: a turn starts and ends with a short reply. */
const DESK_REACT = { 'jump-game': 'Trying 90 ms in the next build.', 'letter-press': 'The footer is on every page now.', 'reel-maker': 'The music is on the second track now.' };
// A build's log as his launch script printed it (2026-12-03: "is it normal the width is compressed?"): box drawing
// lines, a line longer than the chat is wide.
const BANG_FP = ['\u25C7  Build', '\u251C  Build', '\u2502  Delegating to vite build', 'vite v8.3.6 building ssr environment for production...', 'transforming...',
  '\u2713 61 modules transformed.', 'rendering chunks...', 'dist/server/entry-server.js  184.21 kB \u2502 gzip: 52.10 kB \u2502 map: 612.40 kB',
  'dist/server/index.js  2.04 kB \u2502 gzip: 0.91 kB', '\u2713 built in 1.42s', '\u2502', '\u2514  Done in 3.1s'];
// What a session answers to these words instead (--screen bang): a reply with a build's log in a code block, box
// drawing lines and a line longer than the chat is wide.
const DESK_REACT_TO = {
  'Show me the build log': ['The build went through:', '', '```', ...BANG_FP, '(!) Some chunks are larger than 500 kB after minification. Consider using dynamic import() to code-split the application.', '```', '', 'Nothing failed.'].join('\n'),
  // A reply with a Markdown table (2026-12-03: reel-maker's chat drew a table as raw pipes): its head, its rule with
  // the columns' alignments, an escaped pipe in a cell, code in a cell.
  'Show me the clips table': ['The clips so far:', '', '| Clip | Length | Music |', '|:---|:---:|---:|', '| Opening shot | 0:12 | `fade-in` |',
    '| Harbour at dawn | 0:31 | Strings \\| piano |', '| Closing titles | 0:09 | none |', '', 'Three clips, 52 s in all.'].join('\n'),
  // A reply with code to copy (2026-12-03: "Copy also doesnt work on Desktop like it worked on the old version"): a
  // command alone in a block, code in a sentence at its line's start (the flow finds it there).
  'Show me the deploy command': ['The fixes are committed and built. Run this to deploy:', '', '```', '! sh launch-sq.sh', '```', '',
    '`git checkout 423426c6` rolls it back to the current live version.', '', 'Once it is live I will check the site.'].join('\n'),
  // A code block whose first line is longer than the block is wide and starts with a word that has no break in it (a
  // title in letters and underscores): its first line runs to the block's right edge, where the block's Copy is (2026-12-03: the Copy icon drawn
  // over "30" of reel-maker's ffprobe line). A second line, short, after it.
  'Show me the upload command': ['Upload it under its full title:', '', '```',
    'REEL_TITLE=harbour_at_dawn_with_strings_and_piano_then_the_opening_shot_over_the_quay_and_the_closing_titles_at_night sh upload-reel.sh docs/reel/reel-v3.mp4',
    'open https://reels.example.com/reel-v3', '```', '', 'It is up once the link opens.'].join('\n'),
};

const surfaceOf = (fake, p) => (fake.workspaces || []).find((w) => w.title === p.name)?.surfaces?.[0]?.id || null;

/**
 * After the demo board starts: the fake cmux plays a prompt for each session
 * the board types into (its screen above, a draft typed in it), and the
 * dialog's menu (its arrows, then Enter shows `after`). Returns the surfaces by project.
 */
export function deskPrompts(hub) {
  const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8'));
  const sf = {};
  f.prompts = f.prompts || {};
  f.menus = f.menus || {};
  for (const p of DESK_SESSIONS) {
    const id = surfaceOf(f, p);
    if (!id) continue;
    sf[p.id] = id;
    if (DESK_TYPED.includes(p.id)) {
      // The screen without its prompt box: the fake draws the box under it.
      const body = p.screen.slice(0, p.screen.lastIndexOf(RULE + '\n❯')).replace(/\n+$/, '\n');
      f.prompts[id] = { body, typed: p.draft || '' };
    }
    if (p.after) f.menus[id] = { after: p.after };
  }
  fs.writeFileSync(hub.fake, JSON.stringify(f));
  return sf;
}

/**
 * A session whose turn ended with one agent still at work in the background (2026-12-02: the Desk said it worked,
 * its chat showed nothing at work): its transcript gets the turn that started it and ended (bg-agents.mjs
 * oneAgentLines), its hook a Stop with one background task, its screen Claude Code at its prompt with the agent's row
 * under the box, no "Waiting for" line. Returns { what }.
 */
export function deskOneAgent(hub, id) {
  const p = DESK_SESSIONS.find((x) => x.id === id);
  const f = JSON.parse(fs.readFileSync(hub.fake, 'utf8'));
  const sf = surfaceOf(f, p);
  const cwd = path.join(hub.root, id);
  fs.appendFileSync(hub.transcript(id), oneAgentLines({ cwd, sessionId: p.sid, now: Date.now() }).join('\n') + '\n');
  const evf = path.join(hub.home, '.ravenry', 'events', `${p.sid}.jsonl`);
  const { ends_on_question: _q, background_tasks: _b, question: _w, message: _m, ...last } = JSON.parse(fs.readFileSync(evf, 'utf8').trim().split('\n').pop());
  fs.appendFileSync(evf, JSON.stringify({ ...last, at: new Date(Date.now() - (ONE_AGENT.startMin - 1) * 60000).toISOString(), event: 'Stop', ends_on_question: false, background_tasks: 1 }) + '\n');
  const row = `  ◯ general-purpose  ${ONE_AGENT.what}   ${ONE_AGENT.startMin}m 4s · ↓ 180.2k tokens`;
  if (f.prompts && f.prompts[sf]) { f.prompts[sf].footer = row; f.prompts[sf].typed = ''; }
  if (f.screens && f.screens[sf]) f.screens[sf] = f.screens[sf].replace(/\n*$/, '\n') + row + '\n';
  fs.writeFileSync(hub.fake + '.chk', JSON.stringify(f));
  fs.renameSync(hub.fake + '.chk', hub.fake);
  return { what: ONE_AGENT.what };
}

/**
 * The sessions that answer (DESK_REACT): what the board sends to one starts
 * a turn (its prompt in the transcript, UserPromptSubmit), and a moment
 * later the turn ends with a short reply (Stop), as a Claude would. Returns
 * a stop function.
 */
export function deskReact(hub) {
  const seen = {};
  const at = (ms = 0) => new Date(Date.now() - ms).toISOString();
  const t = setInterval(() => {
    let f;
    try { f = JSON.parse(fs.readFileSync(hub.fake, 'utf8')); } catch { return; }
    for (const p of DESK_SESSIONS) {
      const id = surfaceOf(f, p);
      const sent = (id && f.prompts && f.prompts[id] && f.prompts[id].sent) || [];
      if (!DESK_REACT[p.id] || sent.length <= (seen[p.id] || 0)) continue;
      const text = sent[sent.length - 1];
      const said = DESK_REACT_TO[text] || DESK_REACT[p.id];
      seen[p.id] = sent.length;
      const ws = (f.workspaces || []).find((w) => w.title === p.name).id;
      const cwd = path.join(hub.root, p.id), tr = hub.transcript(p.id);
      const ev = path.join(hub.home, '.ravenry', 'events', p.sid + '.jsonl');
      const line = (event, extra = {}) => JSON.stringify({ at: at(), event, session_id: p.sid, cwd, transcript_path: tr, workspace_id: ws, surface_id: id, ...extra }) + '\n';
      const rec = (type, extra) => JSON.stringify({ type, cwd, sessionId: p.sid, timestamp: at(), ...extra }) + '\n';
      // A "! command" (Claude Code's bash mode) or a slash command: written as Claude Code writes them, no turn.
      if (deskCommand(tr, rec, text)) continue;
      // A paste Claude Code shows as "[Pasted text #1 +N lines]" (more than two lines, or over 800 characters): kept in
      // its transcript in its pasted_content tags, its tabs as four spaces, as 2.1.336 keeps it (server/pasted.mjs).
      const kept = text.split('\n').length > 2 || text.length > 800 ? `\n\n<pasted_content id="5e1f">\n${text.replace(/\t/g, '    ')}\n</pasted_content id="5e1f">\n` : text;
      fs.appendFileSync(tr, rec('user', { message: { role: 'user', content: kept } }));
      fs.appendFileSync(ev, line('UserPromptSubmit'));
      setTimeout(() => {
        fs.appendFileSync(tr, rec('assistant', { message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: said }], usage: { input_tokens: 8, cache_creation_input_tokens: 3000, cache_read_input_tokens: p.ctx, output_tokens: 60 } } }) + rec('system', { subtype: 'turn_duration' }));
        fs.appendFileSync(ev, line('Stop', { ends_on_question: false, background_tasks: 0 }));
      }, 1500);
    }
  }, 250);
  return () => clearInterval(t);
}

// What a command sent to a session that answers prints (--screen bang, SelfTestBang.swift): [stdout, stderr].
const BANG_OUT = {
  'echo hi': ['hi', ''],
  'ls /nowhere': ['', 'ls: /nowhere: No such file or directory\n'],
  'seq 1 30': [Array.from({ length: 30 }, (_, i) => i + 1).join('\n'), ''],
  'sh launch-fp.sh': [BANG_FP.join('\n'), ''],
};

// A "! command" typed into a session (the prompt's "!" then the command): its words in the transcript at once, as
// Claude Code writes them when it starts, what it printed 1.5 s later. "/compact": the command and what it printed,
// written once it is done, as Claude Code does. True when the text was one.
function deskCommand(tr, rec, text) {
  const user = (content, extra = {}) => rec('user', { message: { role: 'user', content }, ...extra });
  if (/^!\s*\S/.test(text)) {
    const cmd = text.replace(/^!\s*/, '');
    fs.appendFileSync(tr, user(`<bash-input>${cmd}</bash-input>`));
    const [out, err] = BANG_OUT[cmd] || ['', ''];
    setTimeout(() => fs.appendFileSync(tr, user(`<bash-stdout>${out.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</bash-stdout><bash-stderr>${err}</bash-stderr>`)), 1500);
    return true;
  }
  if (text === '/compact') {
    setTimeout(() => fs.appendFileSync(tr, rec('system', { subtype: 'compact_boundary', content: 'Conversation compacted', compactMetadata: { trigger: 'manual' } })
      + user('<local-command-caveat>The command below was run directly in Claude Code.</local-command-caveat>', { isMeta: true })
      + user('<command-name>/compact</command-name>\n            <command-message>compact</command-message>\n            <command-args></command-args>')
      + user('<local-command-stdout>\u001b[2mCompacted (ctrl+o to see full summary)\u001b[22m</local-command-stdout>')), 1500);
    return true;
  }
  return false;
}

/** What the board typed into each session and pressed in the dialog, after the run. */
export function deskTyped(hub, sf) {
  let f = {};
  try { f = JSON.parse(fs.readFileSync(hub.fake, 'utf8')); } catch { /* none */ }
  const out = {};
  for (const [id, s] of Object.entries(sf)) out[id] = { sent: (f.prompts && f.prompts[s] && f.prompts[s].sent) || [], typed: (f.prompts && f.prompts[s] && f.prompts[s].typed) || '', keys: (f.keys && f.keys[s]) || [] };
  return out;
}

/** The demo briefs with their plans, and chord-lab's chat before its current turn (startDemoHub's prepare). */
export function deskPrepare({ ROOT, HOME }) {
  for (const [id, plan] of Object.entries(DESK_PLANS)) {
    const f = path.join(ROOT, id, 'BRIEF.md');
    if (!fs.existsSync(f)) continue;
    fs.appendFileSync(f, `\n## Plan\n${plan}\n`);
  }
  if (HOME) deskChatPrepare({ HOME, ROOT }, sid(1));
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
    // Asked from its chat to ask in a card (SelfTestDeskChatCalls.swift): its call, waiting for the person.
    `    ;; *"Ask me in a card"*)`,
    `    ravenry ask 'Which seed tray goes in first?' --option 'The carrots' --option 'The beans' --no-wait > /dev/null 2>&1`,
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

/**
 * A new session the board starts (New work and Start it now start one in the
 * piece of work's own worktree, docs/CHECKER.md section 7): a Claude stand-in
 * that never calls a model, the board's launchCommand on --screen desk. It
 * writes down where it started and its words (one JSON line each in
 * `log`), reports through the hook from its folder, draws Claude Code's
 * screen at its prompt; started with a plan's words in garden-planner's
 * worktree, it asks a real call from its pane and waits for the answer (in
 * `out`), as garden-planner's own session did when the words were typed into it.
 */
export function deskWorker(tmp, rd) {
  const dir = path.join(tmp, 'desk-worker');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  try { fs.symlinkSync(rd, path.join(dir, 'bin', 'ravenry')); } catch { /* there */ }
  const log = path.join(dir, 'starts.jsonl'), out = path.join(dir, 'call.out');
  const js = path.join(dir, 'worker.mjs');
  const RULE_ = '─'.repeat(W);
  fs.writeFileSync(js, `import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
const words = process.argv.slice(2).join(' ');
const cwd = process.cwd();
const sid = crypto.randomUUID();
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ cwd, words, pane: process.env.RAVENRY_PANE || null, sid, at: new Date().toISOString() }) + '\\n');
const R = ${JSON.stringify(path.join(dir, 'bin', 'ravenry'))};
const hook = (e) => spawnSync(R, ['hook', '--assistant', 'claude'], { input: JSON.stringify({ hook_event_name: e, session_id: sid, cwd, ...(e === 'SessionStart' ? { source: 'startup', model: 'claude-opus-5-5' } : { prompt: '' }) }) });
hook('SessionStart');
process.stdout.write(' ▐▛███▜▌   Claude Code\\n▝▜█████▛▘  Opus with high effort\\n  ▘▘ ▝▝    ' + path.basename(cwd) + '\\n\\n❯ ' + words.slice(0, 60) + '\\n\\n⏺ Reading the plan.\\n\\n${RULE_}\\n❯ \\n${RULE_}\\n  ? for shortcuts\\n');
if (/Run the plan/.test(words) && /^garden-planner-/.test(path.basename(cwd))) {
  hook('UserPromptSubmit');
  const a = spawnSync(R, ['ask', 'Which reminder text reads better?', '--option', 'Short: Sow the carrots today', '--option', 'Friendly: Your carrots would love to go in today', '--no-wait'], { encoding: 'utf8' });
  const id = String(a.stdout || '').trim();
  const c = spawnSync(R, ['checkpoint', id, '--wait'], { encoding: 'utf8', timeout: 900000 });
  fs.writeFileSync(${JSON.stringify(out)}, String(c.stdout || '') + String(c.stderr || '') + '\\nEXIT ' + c.status + '\\n');
}
hook('Stop');
setInterval(() => {}, 1e6);
`);
  const sh = path.join(dir, 'claude');
  fs.writeFileSync(sh, `#!/bin/sh\nexec ${sq(process.execPath)} ${sq(js)} "$@"\n`, { mode: 0o755 });
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
  return { sh, log, out, starts: () => read(log).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)), answer: () => read(out).trim() };
}

/**
 * A real `ravenry pick` against this test's daemon (SelfTestDeskPickWords.swift), waiting for the person: two
 * pictures, its question PICK_WORDS_Q. start() runs it (again once the last ended: on the Desk's card, then on the
 * Picker); result() is what it printed and its exit code once it ended (null while it waits); stop() ends it if it
 * still waits.
 */
/**
 * The recommended mark (picture B), end to end (SelfTestDeskRecommended.swift): a real `ravenry ask` and a real
 * `ravenry pick` against this test's daemon, each with --recommended and --because, waiting for the person.
 * start(kind) runs one; result(kind) is what it printed and its exit code once it ended (null while it waits).
 */
export const REC_ASK = { q: 'A chord it cannot name: what should the readout show?', options: ['The closest chord, greyed', 'The notes it hears', 'Nothing until it is sure'], rec: 'B', because: 'It never names a chord wrong, and you still see what it heard' };
export const REC_PICK = { q: 'Which chord readout?', labels: ['Letters', 'Diagram', 'Staff'], says: ['The chord name in big letters', 'Six strings, the frets lit', 'The notes on a staff'], rec: 'Diagram', because: 'Six strings read at a glance with a guitar in your hands' };
export function deskRecommended({ tmp, rd, sock, env }) {
  const dir = path.join(tmp, 'recommended');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  try { fs.symlinkSync(rd, path.join(dir, 'bin', 'ravenry')); } catch { /* there */ }
  const runs = {};
  const run = (kind, args) => {
    const r = { out: '', code: null };
    const cli = spawn(path.join(dir, 'bin', 'ravenry'), [...args, '--socket', sock], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    cli.stdout.on('data', (b) => { r.out += b; });
    cli.stderr.on('data', (b) => { r.out += b; });
    cli.on('exit', (c) => { r.code = c; });
    runs[kind] = { cli, r };
    return cli.pid;
  };
  return {
    start(kind) {
      if (kind === 'ask') return run('ask', ['ask', REC_ASK.q, ...REC_ASK.options.flatMap((o) => ['--option', o]), '--recommended', REC_ASK.rec, '--because', REC_ASK.because]);
      const pics = REC_PICK.labels.map((l, i) => {
        const f = path.join(dir, `readout-${l}.png`);
        fs.writeFileSync(f, png(400, 240, (x, y) => (y < 40 ? [60, 60, 66] : [[34, 36, 44], [26, 30, 40], [40, 34, 30]][i])));
        return [l, f];
      });
      return run('pick', ['pick', REC_PICK.q, ...pics.flatMap(([l, f], i) => ['--variant', `${l}=${f}`, '--describe', `${l}=${REC_PICK.says[i]}`]), '--recommended', REC_PICK.rec, '--because', REC_PICK.because]);
    },
    result: (kind) => (runs[kind] && runs[kind].r.code != null ? runs[kind].r : null),
    stop() { for (const k of Object.keys(runs)) { const x = runs[k]; if (x.r.code == null) { try { x.cli.kill(); } catch { /* gone */ } } } },
  };
}

/**
 * The plan usage meter (SelfTestDeskUsage.swift, the plan usage picture A): the hub asks a stand-in for Claude Code's
 * get_usage (hub/tools/fake-usage-claude.mjs, never a model: Max plan, 5-hour 34% resetting in 3 h 40, Weekly 62%
 * in 2 days) and reads a Codex rollout's rate limits (Free plan, 30-day 2%, notes-app, 21 min ago) from the demo
 * HOME. Returns { env, prepare(a) } for the demo hub.
 */
export function deskUsage(tmp) {
  const dir = path.join(tmp, 'usage');
  fs.mkdirSync(dir, { recursive: true });
  const now = Date.now();
  const answer = path.join(dir, 'get-usage.json');
  fs.writeFileSync(answer, JSON.stringify({ subscription_type: 'max', rate_limits_available: true, rate_limits: {
    five_hour: { utilization: 34, resets_at: new Date(now + (3 * 60 + 40) * 60000).toISOString() },
    seven_day: { utilization: 62, resets_at: new Date(now + 2 * 86400000).toISOString() },
  } }));
  // The hub spawns it by path with its own PATH: a wrapper that names node.
  const bin = path.join(dir, 'claude-usage.sh');
  fs.writeFileSync(bin, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(path.join(decodeURIComponent(new URL('../../../', import.meta.url).pathname), 'hub', 'tools', 'fake-usage-claude.mjs'))} "$@"\n`, { mode: 0o755 });
  return {
    env: { RAVENRY_USAGE_CLAUDE: bin, FAKE_USAGE_ANSWER: answer, FAKE_USAGE_LOG: path.join(dir, 'asked.jsonl') },
    log: path.join(dir, 'asked.jsonl'),
    prepare({ HOME }) {
      const d = new Date(now);
      const day = path.join(HOME, '.codex', 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
      fs.mkdirSync(day, { recursive: true });
      const at = new Date(now - 21 * 60000).toISOString();
      const id = ['0193a1b2', 'c3d4', '7e5f', '8a9b', String(now).slice(-12).padStart(12, '0')].join('-');
      fs.writeFileSync(path.join(day, `rollout-${at.slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`), [
        { timestamp: at, type: 'session_meta', payload: { id, cwd: path.join(HOME, 'Projects', 'notes-app') } },
        { timestamp: at, type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { total_tokens: 14327 }, model_context_window: 258400 },
          rate_limits: { limit_id: 'codex', primary: { used_percent: 2.0, window_minutes: 43200, resets_at: Math.round(now / 1000) + 3 * 86400 }, secondary: null, plan_type: 'free' } } },
      ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    },
  };
}

export const PICK_WORDS_Q = 'Which header reads best on the Desk?';
export function deskPickWords({ tmp, rd, sock, env }) {
  const dir = path.join(tmp, 'pick-words');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  try { fs.symlinkSync(rd, path.join(dir, 'bin', 'ravenry')); } catch { /* there */ }
  let cli = null, out = '', code = null;
  return {
    start() {
      out = ''; code = null;
      const pics = [['Dark', [30, 34, 48]], ['Light', [236, 232, 220]]].map(([l, c]) => {
        const f = path.join(dir, `header-${l}.png`);
        fs.writeFileSync(f, png(400, 240, (x, y) => (y < 60 ? [240, 140, 70] : c)));
        return [l, f];
      });
      cli = spawn(path.join(dir, 'bin', 'ravenry'), ['pick', PICK_WORDS_Q, '--socket', sock, ...pics.flatMap(([l, f]) => ['--variant', `${l}=${f}`]),
        '--describe', 'Dark=The orange band over a dark page', '--describe', 'Light=The orange band over a light page'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
      cli.stdout.on('data', (b) => { out += b; });
      cli.stderr.on('data', (b) => { out += b; });
      cli.on('exit', (c) => { code = c; });
      return cli.pid;
    },
    result: () => (code == null ? null : { out, code }),
    stop() { if (cli && code == null) { try { cli.kill(); } catch { /* gone */ } } },
  };
}

/**
 * A session's two cards in its chat, as a Claude Code session asks them from its pane (2026-12-07, his screenshots:
 * a pick of three pictures cut at a fixed height, its words box drawn over its second picture, and an ask whose long
 * question left its two options as empty pills under the box): `ravenry pick` and `ravenry ask` run with the pane's
 * RAVENRY_PANE, so the hub keys both to its session. Each waits for the person until answered or stopped.
 */
export const CHAT_CARDS_PICK = 'Which checker layout reads best?';
export const CHAT_CARDS_ASK = "Phone Live screen: OK to drop the old card's extras? Following the read-only Live screen of your trace picture B, the phone's Live screen no longer has: its own message box in full screen (words go in the session's chat), the Slow / Not updating chip, the adjustable default height, copying a code block from it, and tapping a Claude menu's rows (a menu is a call on the Desk). The browser board keeps them all.";
export const CHAT_CARDS_OPTIONS = ['OK, drop them', 'Keep them on the phone'];
export function chatCards({ tmp, rd, sock, env, pane, cwd }) {
  const dir = path.join(tmp, 'chat-cards');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  try { fs.symlinkSync(rd, path.join(dir, 'bin', 'ravenry')); } catch { /* there */ }
  const kids = [];
  const run = (argv) => { const k = spawn(path.join(dir, 'bin', 'ravenry'), [...argv, '--socket', sock], { cwd, env: { ...env, RAVENRY_PANE: pane }, stdio: 'ignore' }); kids.push(k); return k.pid; };
  return {
    start() {
      const pics = [['A', [34, 36, 44]], ['B', [26, 30, 40]], ['C', [40, 34, 30]]].map(([l, c]) => {
        const f = path.join(dir, `layout-${l}.png`);
        fs.writeFileSync(f, png(400, 240, (x, y) => (y < 40 ? [60, 60, 66] : x < 90 ? [20, 20, 24] : c)));
        return ['--variant', `${l}=${f}`];
      }).flat();
      return [run(['pick', CHAT_CARDS_PICK, ...pics]), run(['ask', CHAT_CARDS_ASK, ...CHAT_CARDS_OPTIONS.flatMap((o) => ['--option', o])])];
    },
    stop() { for (const k of kids) if (k.exitCode == null) { try { k.kill(); } catch { /* gone */ } } },
  };
}
