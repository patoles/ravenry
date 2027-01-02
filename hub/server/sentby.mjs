// What Ravenry typed into a session for the person, and how a chat shows it
// (2026-12-13: an answer to a plan's gate showed in the chat as a "You"
// bubble holding the whole prompt and the plan's rules, "that looks like a
// init message").
//
// A turn Ravenry typed is drawn as what the person did: their own words as
// the bubble (their answer at a gate, their review comment, their note on a
// failed check), or a short line saying what they did when none of their
// words are in it ("Started the plan "Long notes""), with a small quiet
// "Sent by Ravenry" and the whole text folded under it. A line the hub types
// on its own (the checker asking for a commit) says so: `auto`, drawn as
// Ravenry's, not the person's.
//
// Two ways to know one:
// - the record: each text the hub types or sends for the person (server/
//   index.mjs sendMessage, deliverPlan, tellWorker) is written down with the
//   words to show (`said`, when the caller knows them) in RAVENRY_HOME/
//   sent.json, the newest RECORD_MAX for RECORD_DAYS. A turn that comes back
//   as those words (spaces aside), or as those words with a note after them
//   (the worktree note), is one;
// - the forms: the openings of every text Ravenry types, today's and the
//   ones it typed before (a plan's answer used to carry the rules), so a
//   chat written before the record existed, or a record lost, reads right.
//
// Card answers, the done-when ask and the make line stay cards (server/
// nowline.mjs isHubLine, server/chat.mjs card items); a hand-off's first
// words stay the chat's "earlier" line (server/handoff.mjs isResumePrompt).
// Node built-ins plus the shared words; tested in hub/tools/sentby-test.mjs
// and hub/tools/chat-test.mjs.

import fs from 'node:fs';
import path from 'node:path';
import { RAVENRY_HOME, assertDataWrite } from './home.mjs';
import { t as words } from './strings.mjs';

export const FILE = path.join(RAVENRY_HOME, 'sent.json');
export const RECORD_MAX = 400;
const RECORD_DAYS = 30;
/** The most of a text the record keeps, in characters (a longer one is matched by its start). */
const TEXT_MAX = 8000;
/** The most of the person's words a bubble shows when no form names them, in characters. */
export const SAID_MAX = 160;

const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cut = (s, max) => { const x = one(s); return x.length <= max ? x : x.slice(0, max - 3).replace(/\s+\S*$/, '') + '...'; };

// The shared words, with English beside them: a reader with no shared file (a test's module alone) still says it.
const EN = {
  'sent.planStart': 'Started the plan “{title}”',
  'sent.planResumed': 'Resumed the plan “{title}”',
  'sent.planPaused': 'Paused the plan “{title}”',
  'sent.planStopped': 'Stopped the plan “{title}”',
  'sent.planChanged': 'Changed the plan “{title}”',
  'sent.gateReopened': 'Reopened the gate “{gate}”',
  'sent.continued': 'Continued from the brief',
  'sent.projectStarted': 'Started the project',
  'sent.worktree': 'Started in its own worktree',
  'sent.filmstrip': 'Sent the last {secs} seconds of {name}',
  'sent.sentBack': 'Sent a failed check back',
  'sent.sentBackN': 'Sent {n} failed checks back',
  'sent.notRight': 'Said a check is not right',
  'sent.notRightN': 'Said {n} checks are not right',
  'sent.checkerFailed': 'The checker sent a failed check back',
  'sent.checkerFailedN': 'The checker sent {n} failed checks back',
  'sent.checkDropped': 'Dropped the check “{check}”',
  'sent.notReal': 'Said the failure of “{check}” is not a real one',
  'sent.commitAsked': 'Asked it to commit its work for the checker',
};
function say(key, vars) {
  let s = null;
  try { s = words(key, vars); } catch { s = null; }
  if (!s || s === key) s = (EN[key] || key).replace(/\{(\w+)\}/g, (m, k) => (vars && Object.hasOwn(vars, k) ? String(vars[k]) : m));
  return s;
}

// ------------------------------------------------------------ the forms

const WORKTREE = 'You work in your own git worktree, ';
const count = (n) => (n == null ? 1 : Number(n) || 1);

// Each form: its pattern, and what it shows ({ said, what, auto? }) from the match.
const FORMS = [
  // A plan (server/planrun.mjs): its start, the person's answer (today's words and the ones that carried the rules),
  // a gate put back, a resume, a pause, a stop, a change.
  [/^Run the plan "([\s\S]*?)" in \S[\s\S]*?, under ## Plan\./, (m) => ({ said: say('sent.planStart', { title: m[1] }), what: 'planStart' })],
  [/^At (?:the gate at )?step \d+ of "[\s\S]*?",? (?:you asked; )?my answer: "([\s\S]*)"\. Carry on (?:from that step|with the plan)\./, (m) => ({ said: m[1], what: 'planAnswer' })],
  [/^You stopped to ask at step \d+ of "[\s\S]*?"\. My answer: "([\s\S]*?)"\. It is written under the step in /, (m) => ({ said: m[1], what: 'planAnswer' })],
  [/^Plan gate at step \d+ of "[\s\S]*?" answered: "([\s\S]*?)"\. It is written under the step in /, (m) => ({ said: m[1], what: 'planAnswer' })],
  [/^The gate "([\s\S]*?)" at step \d+ of the plan "[\s\S]*?" in \S[\s\S]*? was (?:marked passed in|taken out of) the brief, but not by me\./, (m, t) => {
    const w = /(?:What is missing|Why it goes back), in my words: ([\s\S]*?)(?:\s+Rules for running a plan:[\s\S]*)?$/.exec(t);
    return { said: w ? w[1].trim() : say('sent.gateReopened', { gate: m[1] }), what: 'gateReopened' };
  }],
  [/^Resume the plan "([\s\S]*?)" in \S/, (m) => ({ said: say('sent.planResumed', { title: m[1] }), what: 'planResumed' })],
  [/^Pause the plan "([\s\S]*?)" after the step in hand/, (m) => ({ said: say('sent.planPaused', { title: m[1] }), what: 'planPaused' })],
  [/^Stop the plan "([\s\S]*?)": start no other step of it\./, (m) => ({ said: say('sent.planStopped', { title: m[1] }), what: 'planStopped' })],
  [/^The plan "([\s\S]*?)" in \S[\s\S]*? changed\. Read it again/, (m) => ({ said: say('sent.planChanged', { title: m[1] }), what: 'planChanged' })],
  // A new session's first words (server/create.mjs revive and the new project's, server/sessionstart.mjs plan).
  [/^Read \S[\s\S]*? \(Hand-off section first\) and continue\./, () => ({ said: say('sent.continued'), what: 'continued' })],
  [/^Read \S[\s\S]*?(?: and start on the first milestone\.| and look through this project\.|, write its first milestone from the goal )/, () => ({ said: say('sent.projectStarted'), what: 'projectStarted' })],
  // A review comment (server/worktrees.mjs commentText, server/reviews.mjs sendText): the person's comment.
  [/^Review comment (?:rc[a-z2-7]+ )?on \S[\s\S]*?: ([\s\S]*?)(?: \(reply with: ravenry review reply \S+ "\.\.\."\))?$/, (m) => ({ said: m[1], what: 'review' })],
  // A pane's last seconds sent as a picture (POST /api/desk/filmstrip).
  [/^The ([\s\S]+?) pane's last (\d+) seconds, as an animation: /, (m) => ({ said: say('sent.filmstrip', { name: m[1], secs: m[2] }), what: 'filmstrip' })],
  // A piece of work's checks (server/sendback.mjs, server/checker.mjs): failures sent back, the person's notes on them.
  [/^The person says (?:this check is|(\d+) checks are) not right: /, (m, t) => ({ said: noteIn(t) || say(m[1] ? 'sent.notRightN' : 'sent.notRight', { n: count(m[1]) }), what: 'sentBack' })],
  [/^The person sends (?:this failed check|(\d+) failed checks) back to you: /, (m, t) => ({ said: noteIn(t) || say(m[1] ? 'sent.sentBackN' : 'sent.sentBack', { n: count(m[1]) }), what: 'sentBack' })],
  [/^The checker failed (?:a done-when check|(\d+) done-when checks): /, (m) => ({ said: say(m[1] ? 'sent.checkerFailedN' : 'sent.checkerFailed', { n: count(m[1]) }), what: 'checkerFailed', auto: true })],
  [/^A note from the person on the failed check "[\s\S]*?": ([\s\S]+)$/, (m) => ({ said: m[1].trim(), what: 'checkNote' })],
  [/^The person dropped the done-when check "([\s\S]*?)": it no longer counts/, (m) => ({ said: say('sent.checkDropped', { check: m[1] }), what: 'checkDropped' })],
  [/^The person says the failure of "([\s\S]*?)" is not a real failure/, (m) => ({ said: say('sent.notReal', { check: m[1] }), what: 'notReal' })],
  [/^Commit your work; the checker checks commits\.$/, () => ({ said: say('sent.commitAsked'), what: 'commitAsked', auto: true })],
];

// The person's own note in a round sent back ("The person adds: ...").
function noteIn(t) {
  const m = / The person adds: ([\s\S]*?)\. Fix (?:it|them), commit, and say done/.exec(t);
  return m ? m[1].trim() : null;
}

function byForm(t) {
  for (const [re, fn] of FORMS) {
    const m = re.exec(t);
    if (m) return fn(m, t);
  }
  return null;
}

/**
 * Whether a prompt is one of Ravenry's by its words alone: { said, what,
 * auto? } or null. A new session's first words with the worktree note after
 * them show what is before it: the person's own words, or the form's line.
 */
export function formOf(text) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  const at = t.startsWith(WORKTREE) ? 0 : t.indexOf(` ${WORKTREE}`);
  if (at < 0) return byForm(t);
  const head = t.slice(0, at).trim();
  if (!head) return { said: say('sent.worktree'), what: 'worktree' };
  return byForm(head) || { said: head, what: 'worktree' };
}

// ------------------------------------------------------------ the record

let mem = null; // { file, list: [{ text, said, what, auto, at }] }

function load(file) {
  if (mem && mem.file === file) return mem.list;
  let list = [];
  try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (j && Array.isArray(j.sent)) list = j.sent.filter((x) => x && typeof x.text === 'string' && x.text); } catch { list = []; }
  mem = { file, list };
  return list;
}

function save(file, list) {
  try {
    assertDataWrite(file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, sent: list }) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (e) { console.error(`sent: could not keep the record (${e.message})`); }
}

/**
 * Writes down a text the hub typed or sent for the person. `said`: the
 * person's own words to show for it, when the caller has them (else the
 * forms, else its start); `what`: why it was sent (a route's `by`); `auto`:
 * the hub's own line, not the person's doing.
 */
export function record(text, { said = null, what = null, auto = false } = {}, file = FILE) {
  const key = one(text).slice(0, TEXT_MAX);
  if (!key) return;
  const now = Date.now();
  const list = load(file).filter((x) => x.text !== key && now - (Date.parse(x.at) || 0) < RECORD_DAYS * 86400000);
  list.push({ text: key, ...(said != null && one(said) ? { said: one(said).slice(0, 2000) } : {}), ...(what ? { what: String(what).slice(0, 40) } : {}), ...(auto ? { auto: true } : {}), at: new Date(now).toISOString() });
  while (list.length > RECORD_MAX) list.shift();
  mem = { file, list };
  save(file, list);
}

function recorded(t, file) {
  const key = one(t);
  if (!key) return null;
  const list = load(file);
  for (let i = list.length - 1; i >= 0; i--) {
    const x = list[i];
    // Its words, or its words with a note after them (a worktree's, the hub's own), or a long one by its start.
    if (key === x.text || (key.length > x.text.length && key.startsWith(x.text) && (x.text.length >= TEXT_MAX || key[x.text.length] === ' '))) return x;
  }
  return null;
}

/**
 * How a chat shows a prompt Ravenry sent for the person: { said, what,
 * auto? }, or null when it is the person's own (typed by them, or sent by
 * them from the Desk or the phone).
 */
export function sentOf(text, file = FILE) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  const rec = recorded(t, file);
  const form = formOf(t);
  if (!rec) return form;
  if (rec.said) return { said: rec.said, what: rec.what || (form && form.what) || 'sent', ...(rec.auto || (form && form.auto) ? { auto: true } : {}) };
  if (form) return { ...form, ...(rec.auto ? { auto: true } : {}) };
  return { said: cut(t, SAID_MAX), what: rec.what || 'sent', ...(rec.auto ? { auto: true } : {}) };
}

/** The words a prompt stands for (the Desk's "you asked", a session's last prompt): what it shows, else itself. */
export function shownWords(text, file = FILE) {
  const s = sentOf(text, file);
  return s ? s.said : text;
}

export function _reset() { mem = null; }
