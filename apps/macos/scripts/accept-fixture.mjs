// A finished plan on the Desk's Ready to accept (the accept-what picture A, 2026-12-13: "It asks me to accept but I
// don't know what, tapping the card opens the chat"), for --screen deskaccept (SelfTestDeskAccept.swift) and the
// phone's accept-web-check.mjs. On the demo board: episode-tutor's session, idle and on to its next plan ("Models in
// the browser"), and its brief with a real plan's copy (hub/tools/fixtures/plans/accept-transcripts.md: 5 steps, a
// gate answered, a step skipped, a branch taken), finished, and the plan after it (accept-browser.md: "Models in the
// browser", 4 steps whose proofs start with the file they were read from, its Log naming "Steps 1 to 3 done" in
// one line), finished too; weather-widget's brief with a plan of one done-when check, proven (its card keeps its
// proof tile). All were started on the board, so each is a piece of work (works.json, as works.mjs promote writes
// it); the board adopts the passed gate on its first start (gates.mjs).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
export const ACCEPT_PLAN = fs.readFileSync(path.join(REPO, 'hub', 'tools', 'fixtures', 'plans', 'accept-transcripts.md'), 'utf8').trim();
export const ACCEPT_TITLE = 'Better Japanese transcripts';
export const BROWSER_PLAN = fs.readFileSync(path.join(REPO, 'hub', 'tools', 'fixtures', 'plans', 'accept-browser.md'), 'utf8').trim();
export const BROWSER_TITLE = 'Models in the browser';
export const ACCEPT_PROJECT = 'episode-tutor';
export const CHECKED_TITLE = 'Show the units you picked';
const CHECKED_PLAN = [
  `### ${CHECKED_TITLE}`,
  'Runs on its own. Started: 2026-12-13 09:00. Not in the plan: stop and ask.',
  'Goal: "The widget shows Celsius or Fahrenheit as set in the app"',
  '',
  '- [x] Done when: Switching units in the app changes the widget within a minute',
  '  - Proof: switched 10 times, slowest 41 s (09:40)',
].join('\n');

const RULE = '─'.repeat(100);
/** episode-tutor's session: idle at its prompt, on to the next plan. A `more` entry of startDemoHub. */
export const ACCEPT_SESSION = {
  id: ACCEPT_PROJECT, name: ACCEPT_PROJECT, title: '✳ Models in the browser', sid: 'e7e7e7e7-0000-4000-8000-000000000007', ctx: 214000,
  brief: `# Episode Tutor\n\nGoal: Japanese lessons from the episodes you watch.\n\n## Plan\n${ACCEPT_PLAN}\n\n${BROWSER_PLAN}\n`,
  screen: ` ▐▛███▜▌   Claude Code\n▝▜█████▛▘  Opus with high effort\n  ▘▘ ▝▝    ~/Projects/${ACCEPT_PROJECT}\n\n❯ Models in the browser\n\n⏺ The plan is written. Ready for the first step.\n\n${RULE}\n❯ \n${RULE}\n  ? for shortcuts\n`,
  events: [['SessionStart', 600], ['UserPromptSubmit', 12], ['Stop', 2]],
  turn: ['Models in the browser', 'The plan is written. Ready for the first step.', 2],
};

const planKey = (file, title, started) => crypto.createHash('sha256').update([fs.realpathSync(file), title, started].join('\0')).digest('hex').slice(0, 32);

/** The demo board's prepare: weather-widget's checked plan, and both plans as pieces of work started on the board. */
export function acceptPrepare({ ROOT, MC }) {
  const ww = path.join(ROOT, 'weather-widget', 'BRIEF.md');
  fs.appendFileSync(ww, `\n## Plan\n${CHECKED_PLAN}\n`);
  const at0 = new Date(Date.now() - 3 * 3600000).toISOString();
  const works = {};
  // The session is the last one's that took it (works.mjs): Better Japanese transcripts', so its chat stays its own.
  const add = (project, file, title, started, sid, at = at0) => {
    const id = 'w' + planKey(file, title, started).slice(0, 15);
    works[id] = { id, project, file: fs.realpathSync(file), title, started, createdAt: at, how: 'start', sessions: [{ surfaceId: 'ravenry:gone', sessionId: sid, how: 'start', at }] };
    return id;
  };
  const ids = {
    accept: add(ACCEPT_PROJECT, path.join(ROOT, ACCEPT_PROJECT, 'BRIEF.md'), ACCEPT_TITLE, '2026-12-13 02:35', ACCEPT_SESSION.sid),
    browser: add(ACCEPT_PROJECT, path.join(ROOT, ACCEPT_PROJECT, 'BRIEF.md'), BROWSER_TITLE, '2026-12-13 12:49', ACCEPT_SESSION.sid, new Date(Date.now() - 4 * 3600000).toISOString()),
    checked: add('weather-widget', ww, CHECKED_TITLE, '2026-12-13 09:00', 'e5e5e5e5-0000-4000-8000-000000000005'),
  };
  fs.writeFileSync(path.join(MC, 'works.json'), JSON.stringify({ version: 1, works }, null, 2) + '\n', { mode: 0o600 });
  return ids;
}
