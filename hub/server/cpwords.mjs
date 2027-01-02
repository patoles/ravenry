// What a checkpoint says (PROTOCOL.md section 4), in words every client
// shows as they come: the one place that words a checkpoint. The hub
// attaches them to every checkpoint it hands out, as `words`: in its state
// (`checkpoints`), GET /api/checkpoints (with and without ?all), the answer
// responses, and POST /api/checkpoints/words, which words the copies a
// client holds from its own daemons. Pure functions, so they are tested
// without a hub (hub/tools/cpwords-test.mjs, hub/tools/sidebar-test.mjs).
//
// The shape (hub/docs/STATE-RULES.md, "What a checkpoint says"):
//
//   words: {
//     v: 1,
//     state,              // the checkpoint state these words describe; a
//                         // client holding a copy in another state asks again
//     kind,               // ask | approve | secret | drive | pick | permission | call | other
//     who, whoMid,        // "Claude", "Codex", else "The agent" / "the agent"
//     head, body,         // the title's first line, and the rest or null
//     checks: { text, checks },   // body as prose and its numbered checks (2+)
//     heading,            // a card's top line: "Claude asks", "Map tiles: Rebuild"
//     top,                // the phone screen's top label: "Claude is waiting for you"
//     mark: { kind, text, code, label },   // a sidebar row's mark (as state.sidebar's)
//     machine: { remote, here, away, line },
//     runLabel,           // "Run on {machine}"
//     warnings: [{ from: 'agent' | 'ravenry', label, text }],  // for the proposed command
//     guess: { label, rules: [{ pattern, flags, text }] } | null,  // approve: for an edited one
//     secret: { noun, to } | null,
//     drive: { action, wants, once, session, sessionSub, row, title, pane,
//              phone: { title, what, yes: [{ allow, label, sub, said }] } } | null,
//     permission: { lead, where, command, code, once, session, edit, allowEdited,
//                   refuse, reason, own } | null,   // a worker's own request
//     call: { type, lead, mark, title, where, command, code, resetsAt,
//             options: [{ act, label, sub, mark, look, said }], own } | null,
//                         // a worker's failure call (docs/WORKERS.md section 8):
//                         // stuck, limit, signin, fallback, untested, mcp; {reset}
//                         // in its words is resetsAt as the client says a time
//     question: { lead, step, options: [{ label, sub }], multi, say, own } | null,
//                         // a worker's own question (an ask card it raised)
//     variants: [{ letter, name, says }],   // pick
//     recommended: { index, letter, name, line, because } | null,
//                         // ask and pick: the option the agent recommends
//                         // (its letter in blue, the line under the question)
//     answered: { index, letter, lead, you, took, chosen } | null,
//                         // closed: "Recommended B", "you took it" | "you chose C" | null
//     after: { ok, head, at, small, big, command, edited, text, runPane,
//              where: { by, mine, other } } | null,  // running or closed
//   }
//
// Times stay ISO (`after.at`, the checkpoint's own created_at and
// expires_at): each client says them against its own clock. Words that
// depend on which client shows them carry a token, filled by a fixed rule:
//
//   {machine}  a client on the hub's own computer (the desktop app, the Mac
//              app) puts words.machine.here ("this Mac"); any other (the
//              phone) puts words.machine.away (the computer's name).
//   {ranOn}    (after.head) the same, but words.machine.awayAfter ("this
//              computer") for a client elsewhere.
//   {where}    (after.text) the client whose answers carry `by` equal to
//              after.where.by puts after.where.mine ("here"), any other
//              after.where.other ("on your phone", "from desktop").
//   {time}     (after.text) after.at as the client says a time of day.
//   {pane}     (drive) the name this client shows for that pane (its tab's),
//              else words.drive.pane.

import { chipOf, nameOf } from './assistants.mjs';
import { readMark, recommendedWords, recommendedAfter, cutLabel } from './recommend.mjs';

/** The registry's chip word ("Claude", "Codex", server/assistants.mjs), else the kind with a capital, else null. */
export function assistantName(kind) {
  if (!kind) return null;
  return chipOf(kind) || kind[0].toUpperCase() + kind.slice(1);
}

const KINDS = new Set(['ask', 'approve', 'secret', 'drive', 'pick', 'permission', 'call']);

/** ask, approve, secret, drive, pick, permission (a worker's own request, docs/WORKERS.md), call (a worker's failure), else other. */
export const kindOf = (cp) => (KINDS.has(cp && cp.kind) ? cp.kind : 'other');

/** Who waits: "Claude", "Codex", else "The agent". */
export const who = (cp) => assistantName(cp && cp.assistant) || 'The agent';
/** Who waits, mid-sentence: "Claude", "Codex", else "the agent". */
export const whoMid = (cp) => assistantName(cp && cp.assistant) || 'the agent';

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A title's first line is what the person reads first; the rest explains it. */
export function splitTitle(title) {
  const t = String(title || '').replace(/\r/g, '').trim();
  const i = t.indexOf('\n');
  if (i < 0) return { head: t, body: null };
  const body = t.slice(i + 1).trim();
  return { head: t.slice(0, i).trim(), body: body || null };
}

/**
 * A question's explanation split into its prose and its list: lines that
 * start with "1." or "-" become the numbered checks under "Check that".
 */
export function checksOf(body) {
  if (!body) return { text: null, checks: [] };
  const checks = [];
  const rest = [];
  for (const l of String(body).split('\n')) {
    const m = /^\s*(?:\d+[.)]|[-*])\s+(.+)$/.exec(l);
    if (m) checks.push(m[1].trim());
    else rest.push(l);
  }
  const text = rest.join('\n').replace(/\n{2,}/g, '\n').trim() || null;
  return { text, checks: checks.length >= 2 ? checks : [] };
}

/** What a drive asks to do, in the words its card and its row use. */
export function driveVerb(cp) {
  switch (cp && cp.drive && cp.drive.action) {
    case 'close': return { action: 'close', wants: 'wants to close', once: 'Let it close', session: null, row: 'Wants to close' };
    case 'restart': return { action: 'restart', wants: 'wants to restart', once: 'Let it restart', session: 'Let it restart it when it needs to', row: 'Wants to restart' };
    case 'override': return { action: 'change', wants: 'wants to change', once: 'Let it change this', session: 'Let it change it when it needs to', row: 'Wants to change' };
    default: return { action: 'type', wants: 'wants to type', once: 'Let it type this', session: 'Let it use this pane', row: 'Wants to type in' };
  }
}

/** A card's top line. */
export function heading(cp) {
  const pg = cp && cp.page;
  if (pg && kindOf(cp) === 'approve') return `${pg.title}: ${pg.label}`;
  const w = who(cp);
  switch (kindOf(cp)) {
    case 'ask': return cp.question ? `${fullName(cp)} asks` : `${w} asks`;
    case 'approve': return `${w} wants to run`;
    case 'secret': return `${w} needs a secret`;
    case 'pick': return cp.question ? `${fullName(cp)} asks` : `${w} asks you to pick`;
    case 'drive': return `${w} ${driveVerb(cp).wants}`;
    case 'permission': return `${fullName(cp)} asks`;
    case 'call': return callWords(cp).lead;
    default: return `${w} is waiting`;
  }
}

/** The assistant's full name ("Claude Code"), for a worker's own request. */
const fullName = (cp) => (cp && cp.assistant && nameOf(cp.assistant)) || who(cp);

/** The label at the top of the phone's checkpoint screen. */
export function topLabel(cp) {
  const w = who(cp);
  if (cp.kind === 'pick') return cp.question ? `${fullName(cp)} asks` : `${w} wants you to pick`;
  if (cp.kind === 'drive') return `${w} is asking first`;
  if (cp.kind === 'permission' || (cp.kind === 'ask' && cp.question)) return `${fullName(cp)} asks`;
  if (cp.kind === 'call') return callWords(cp).lead;
  if (cp.page && kindOf(cp) === 'approve') return `${cp.page.title} wants to run a command`;
  switch (kindOf(cp)) {
    case 'ask': return `${w} is waiting for you`;
    case 'approve': return `${w} wants to run a command`;
    case 'secret': return `${w} needs a secret`;
    default: return `${w} is waiting`;
  }
}

/** The word before a mark's text on a session's row (the phone shows it). */
export function markLabel(kind) {
  switch (kind) {
    case 'approve': return 'Wants to run:';
    case 'secret': return 'Needs a secret:';
    case 'pick': return 'Pick one:';
    case 'drive': return 'Asks first:';
    case 'permission': return 'Asks:';
    case 'call': return 'Needs you:';
    default: return 'Checkpoint:';
  }
}

/** "Wants the mail service API key": the secret's name as the sidebar row says it. */
export function wantsLine(title) {
  const head = splitTitle(title).head;
  // A plain first word reads lower case mid-sentence; a name (GitHub,
  // OpenAI) or an acronym (AWS) keeps its case.
  const m = /^([A-Z][a-z]+)(\b.*)$/.exec(head);
  const name = m ? m[1].toLowerCase() + m[2] : head;
  return `Wants the ${name}`;
}

/**
 * The mark on a sidebar row: { kind, text, code, label }. A drive names the
 * pane it would act on (`paneName`, as the sidebar and the tabs name it).
 */
export function markOf(cp, paneName = null) {
  const k = kindOf(cp);
  const m = (text, code = false) => ({ kind: k, text, code, label: markLabel(k) });
  if (k === 'approve') return m(String(cp.command || '').split('\n')[0], true);
  if (k === 'secret') return m(wantsLine(cp.title));
  if (k === 'pick') return m(`Pick one of ${(cp.variants && cp.variants.length) || 'the'}: ${splitTitle(cp.title).head}`);
  if (k === 'drive' && cp.drive) return m(`${driveVerb(cp).row} ${paneName || 'a pane'}`);
  if (k === 'permission') return m(String((cp.permission && cp.permission.command) || cp.command || '').split('\n')[0], true);
  return m(splitTitle(cp.title).head);
}

/**
 * A worker's own permission request (docs/WORKERS.md section 3, the
 * permission picture A): what it asks to run and where, and its answers.
 *   lead      "Claude Code asks"
 *   where     "Bash · in …/Projects/chord-lab"
 *   command   the command, or the file, it asks for
 *   once      "Allow once"
 *   session   { before, rule, after, sub } | null: "Allow `npm test *` for
 *             this session" and what it means
 *   edit      "Edit, then allow" | null (only a command is edited)
 *   allowEdited  the edited command's button
 *   refuse    "Refuse"
 *   reason    the box's words: "Or refuse with a reason"
 *   own       { lead, text }: the note under the card
 */
export function permissionWords(cp) {
  const p = cp.permission || {};
  const name = fullName(cp);
  const folder = cp.cwd ? String(cp.cwd).replace(/\/+$/, '').split('/').filter(Boolean) : [];
  const inF = folder.length ? `in ${folder.length > 2 ? '…/' + folder.slice(-2).join('/') : '/' + folder.join('/')}` : null;
  const tool = p.display || p.tool || 'Tool';
  const s = p.session;
  // "npm test *" stops asking for "npm test"; a rule for a whole tool, for that tool.
  // OpenCode's "always" can name several ("sleep *, echo *"): each one's stem ("sleep and echo").
  const parts = s && s.rule ? s.rule.split(/,\s+/) : [];
  const stem = !parts.length ? null : parts.length > 1 && parts.every((x) => /\*$/.test(x.trim())) ? parts.map((x) => x.replace(/\s*(?::\*|\*)$/, '').trim()).join(' and ') : s.rule.replace(/\s*(?::\*|\*)$/, '').trim();
  return {
    lead: `${name} asks`,
    // A file change's lines added and taken after where it is (Codex's diff).
    where: [tool, inF, Number.isInteger(p.plus) ? `+${p.plus} \u2212${p.minus || 0}` : null].filter(Boolean).join(' · '),
    // The file as its folder names it (its code), else its whole path.
    command: p.command || p.code || p.file || cp.command || '',
    code: !!p.command,
    once: 'Allow once',
    session: s ? (s.rule
      ? { before: 'Allow ', rule: s.rule, after: ' for this session', sub: `It stops asking for ${stem || s.rule} until this work ends` }
      : s.what ? { before: `Allow its ${s.what}`, rule: null, after: ' for this session', sub: `It stops asking for ${s.what} until this work ends` }
        : { before: `Allow every ${s.tool || tool}`, rule: null, after: ' for this session', sub: `It stops asking for ${s.tool || tool} until this work ends` }) : null,
    edit: p.edit ? 'Edit, then allow' : null,
    allowEdited: 'Allow it as edited',
    refuse: 'Refuse',
    reason: 'Or refuse with a reason',
    own: { lead: 'Its own request.', text: `${name} runs it itself, as in its terminal; Ravenry runs nothing.` },
  };
}

// The marks a failure call leads with and its rows carry (hub/public/desk-view.js KI, the Mac's DeskMarks).
const WINDOW = { five_hour: '5-hour', seven_day: 'weekly', seven_day_opus: 'weekly', seven_day_sonnet: 'weekly', seven_day_overage_included: 'weekly', overage: 'extra usage' };
const windowWords = (w) => (!w ? null : WINDOW[w] || String(w).replace(/^(\d+) days?$/, '$1-day').replace(/^(\d+) h$/, '$1-hour').replace(/^(\d+) min$/, '$1-minute'));

/**
 * A worker's failure call (docs/WORKERS.md section 8, phase 3 step 6), in the
 * permission card A's shape with its own lead: what happened, large; its own
 * words (or what it last did) on the dark well; its answers as rows, the
 * first blue; a note under it. cp.call: { type, version, tested, mins,
 * waitMins, last, resetsAt, window, words, retrying, command, what, server,
 * message, url }. `{reset}` stands for resetsAt as the client says a time
 * ("18:30", "tomorrow 09:00").
 *   stuck     a turn with no word for a long time: Stop, Wait, Open in terminal
 *   limit     its plan's limit reached: Go on at its reset, Open in terminal, Leave it stopped
 *   signin    signed out: Open its terminal to sign in (its own sign-in), Try again
 *   fallback  its stream changed: it moved to its terminal; Open its terminal, Try cards again, OK
 *   untested  its version was not tried (said once): OK, Run it in its terminal instead
 *   mcp       Codex's MCP form Ravenry cannot show: Answer in its terminal, Decline
 */
export function callWords(cp) {
  const c = (cp && cp.call) || {};
  const name = fullName(cp);
  const term = { act: 'terminal', label: 'Open in terminal', sub: 'Its own screen, in the same conversation', mark: 'term', look: '', said: 'Opened in its terminal' };
  const base = { type: c.type || 'other', resetsAt: c.resetsAt || null, code: false };
  switch (c.type) {
    case 'stuck': return { ...base, lead: `${name} seems stuck`, mark: 'clock', title: `No word from it for ${c.mins || 1} min`, where: 'The last thing it did', command: c.last || 'It had just started its turn.',
      options: [
        { act: 'stop', label: 'Stop the turn', sub: 'Nothing is lost; write to it to go on', mark: 'stop', look: 'pri', said: 'Stopped' },
        { act: 'wait', label: `Wait ${c.waitMins || 5} more minute${(c.waitMins || 5) === 1 ? '' : 's'}`, sub: 'Ravenry asks again if it stays quiet', mark: 'clock', look: '', said: 'Waiting' },
        term,
      ],
      own: { lead: 'Ravenry noticed.', text: 'A command that is still running never counts as stuck; nothing was stopped.' } };
    case 'limit': {
      const w = windowWords(c.window);
      const at = !!c.resetsAt;
      const options = c.retrying
        ? [
          { act: 'dismiss', label: 'Let it wait', sub: at ? 'It tries again by itself at {reset}' : 'It tries again by itself', mark: 'clock', look: 'pri', said: 'Waiting' },
          { act: 'stop', label: 'Stop the turn', sub: 'Write to it later to go on', mark: 'stop', look: '', said: 'Stopped' },
          term,
        ]
        : [
          at ? { act: 'goon', label: 'Go on at {reset}', sub: 'It picks up where it stopped, in the same conversation', mark: 'clock', look: 'pri', said: 'Goes on at its reset' }
            : { act: 'retry', label: 'Try again now', sub: 'If its limit has come back, it goes on', mark: 'loop', look: 'pri', said: 'Trying again' },
          term,
          { act: 'dismiss', label: 'Leave it stopped', sub: 'Write to it when you want it to go on', mark: 'cross', look: 'no', said: 'Left stopped' },
        ];
      return { ...base, lead: `${name} is out of usage`, mark: 'hourglass', title: at ? `Out of ${name} usage until {reset}` : `Out of ${name} usage`, where: w ? `Its own words · its ${w} limit` : 'Its own words', command: c.words || `${name} says its usage limit is reached.`, options,
        own: { lead: 'Its own limit.', text: 'Ravenry never switches it to an API key or another plan.' } };
    }
    case 'signin': return { ...base, lead: `${name} is signed out`, mark: 'key', title: `Sign ${name} in again`, where: 'Its own words', command: c.words || `${name} is not signed in.`,
      options: [
        { act: 'signin', label: 'Open its terminal to sign in', sub: `Runs ${c.command || 'its own sign-in'} in its pane; it goes on once you are signed in`, mark: 'term', look: 'pri', said: 'Signing in, in its terminal' },
        { act: 'retry', label: 'Try again', sub: 'If you signed in somewhere else', mark: 'loop', look: '', said: 'Trying again' },
      ],
      own: { lead: 'Your login stays yours.', text: `You sign in in ${name}'s own terminal, as always; Ravenry never sees it.` } };
    case 'fallback': return { ...base, lead: `${name} moved to its terminal`, mark: 'moved', title: `${name}${c.version ? ` ${c.version}` : ''} changed how it talks to Ravenry`, where: 'What Ravenry did not understand', command: c.what || 'its messages',
      options: [
        { act: 'show', label: 'Open its terminal', sub: 'This work goes on there, in the same conversation', mark: 'term', look: 'pri', said: 'Opened its terminal' },
        { act: 'cards', label: 'Try cards again', sub: 'Once Ravenry is updated', mark: 'cards', look: '', said: 'Back on cards' },
        { act: 'dismiss', label: 'OK', sub: null, mark: 'check', look: 'no', said: 'Seen' },
      ],
      own: { lead: 'Nothing was lost.', text: 'It goes on in its own terminal until Ravenry understands it again.' } };
    case 'untested': return { ...base, lead: `${name} is ${c.older ? 'an older' : 'a newer'} version`, mark: 'info', title: `${name} ${c.version || ''} is new to Ravenry`.replace(/\s+/g, ' '), where: 'Ravenry was tried on', command: `${name} ${c.tested || ''}`.trim(),
      options: [
        { act: 'dismiss', label: 'OK', sub: c.version ? `Not said again for ${c.version}` : null, mark: 'check', look: 'pri', said: 'Seen' },
        { act: 'terminal', label: 'Run it in its terminal instead', sub: 'This work goes on there, in the same conversation', mark: 'term', look: '', said: 'Opened in its terminal' },
      ],
      own: { lead: 'Said once.', text: 'If a card ever looks wrong, Open in terminal goes on there; nothing is lost.' } };
    case 'mcp': return { ...base, lead: `${name} asks`, mark: 'ask', title: c.message || `${c.server || 'Its MCP server'} asks for something`, where: `${c.server || 'Its MCP server'} · ${c.url ? 'a link to open' : 'a form Ravenry cannot show'}`, command: c.url || 'A form of its own kind', code: !!c.url,
      options: [
        { act: 'terminal', label: 'Answer in its terminal', sub: `${name} asks again there when you tell it to go on`, mark: 'term', look: 'pri', said: 'Opened in its terminal' },
        { act: 'decline', label: 'Decline', sub: `${name} goes on without it`, mark: 'cross', look: 'no', said: 'Declined' },
      ],
      own: { lead: 'Its own request.', text: 'Ravenry cannot show this one as a card.' } };
    default: return { ...base, lead: `${name} needs you`, mark: 'ask', title: (cp && cp.title) || '', where: '', command: '', options: [{ act: 'dismiss', label: 'OK', sub: null, mark: 'check', look: 'pri', said: 'Seen' }], own: null };
  }
}

/** The answers a call takes: its options' acts. */
export const callActs = (cp) => callWords(cp).options.map((o) => o.act);

/**
 * A worker's own question (docs/WORKERS.md section 3: its AskUserQuestion as
 * an ask card, today's card with its own lead, as the permission picture A):
 *   lead      "Claude Code asks"
 *   step      "Question 1 of 2" | null (one question)
 *   options   [{ label, sub }]: each option and what it means
 *   multi     it takes more than one: "Pick one, or name several in your own words"
 *   say       the box's words
 *   own       { lead, text }: the note under the card
 */
export function questionWords(cp) {
  const q = cp.question || {};
  const name = fullName(cp);
  return {
    lead: `${name} asks`,
    step: q.count > 1 ? `Question ${q.index + 1} of ${q.count}` : null,
    options: (q.options || []).map((o) => ({ label: o.label, sub: o.description || null })),
    multi: q.multi ? 'Pick one, or name several in your own words' : null,
    say: (q.options || []).length ? 'Something else? Type it here' : 'Type your answer',
    own: cp.kind === 'secret'
      ? { lead: 'Its own question.', text: `Your secret goes to ${name} and nowhere else; Ravenry keeps no copy.` }
      : q.from ? { lead: 'Its MCP server asks.', text: `${q.from} asks through ${name}; your answer goes back to it as its form takes it.` }
        : { lead: 'Its own question.', text: `${name} reads your answer as if you typed it in its terminal.` },
  };
}

// What can't be taken back once it ran. Only the clear cases: a warning on
// everything would be read as noise. Sent as data too (words.guess.rules),
// so a client says the guess for a command the person is editing at once.
export const RISKS = [
  [/\b(?:npm|pnpm|yarn)\s+(?:\S+\s+)*?publish\b/, 'Publishing to npm can\'t be undone'],
  [/\bcargo\s+publish\b/, 'Publishing to crates.io can\'t be undone'],
  [/\b(?:twine\s+upload|poetry\s+publish|uv\s+publish|flit\s+publish)\b/, 'Publishing to PyPI can\'t be undone'],
  [/\bgem\s+push\b/, 'Publishing a gem can\'t be undone'],
  [/\bgit\s+push\b[^;&|]*(?:\s--force\b|\s--force-with-lease\b|\s-f\b|\s\+\S)/, 'A force push can\'t be undone'],
  [/\bgit\s+push\b[^;&|]*\s--delete\b/, 'Deleting a remote branch can\'t be undone'],
  [/\bgit\s+(?:reset\s+--hard|clean\s+-[a-z]*f)/, 'Throwing away changes can\'t be undone'],
  [/\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/, 'Deleting with rm -rf can\'t be undone'],
  [/\b(?:drop\s+(?:table|database|schema)|truncate\s+table)\b/i, 'Dropping data can\'t be undone'],
  [/\b(?:terraform|tofu)\s+destroy\b/, 'Destroying the infrastructure can\'t be undone'],
  [/\bkubectl\s+delete\b/, 'Deleting from the cluster can\'t be undone'],
  [/\bgh\s+release\s+create\b/, 'Publishing a release can\'t be undone'],
];

export const GUESS_LABEL = 'Ravenry\'s guess:';

/** The rules as data: the first whose pattern matches the command gives the guess. */
export const guessRules = () => RISKS.map(([re, text]) => ({ pattern: re.source, flags: re.flags, text }));

/** A warning when the command does something that can't be taken back, else null. */
export function riskOf(command) {
  const c = String(command || '');
  for (const [re, text] of RISKS) if (re.test(c)) return text;
  return null;
}

/**
 * The warnings an approve card shows: the agent's own (`warning`, its
 * words, labelled as its), then Ravenry's guess from the command (labelled
 * as Ravenry's). Both show when both exist, so an agent's reassuring
 * "warning" never hides Ravenry's guess.
 */
export function warningsOf(cp, command = cp.command) {
  const out = [];
  const mine = String(cp.warning || '').trim();
  if (mine) out.push({ from: 'agent', label: `${who(cp)} warns:`, text: mine });
  const guess = riskOf(command);
  if (guess) out.push({ from: 'ravenry', label: GUESS_LABEL, text: guess });
  return out;
}

/** The program a command runs and its plain words, for "Sent to wrangler secret put". */
export function shortCommand(command) {
  const words = String(command || '').trim().split(/\s+/).filter(Boolean);
  while (words.length > 1 && /^(?:npx|bunx|sudo|env|exec|command)$/.test(words[0])) words.shift();
  if (words.length > 1 && words[0] === 'pnpm' && words[1] === 'dlx') words.splice(0, 2);
  const out = [];
  for (const w of words) {
    if (out.length && !/^[a-z][a-z0-9:._-]*$/.test(w)) break;
    out.push(w);
    if (out.length === 3) break;
  }
  return out.join(' ');
}

/** What a secret is called in its field: token, password, key, else secret. */
export function secretNoun(title) {
  const t = String(title || '');
  if (/\btoken\b/i.test(t)) return 'token';
  if (/\bpassword\b|\bpassphrase\b/i.test(t)) return 'password';
  if (/\bkey\b/i.test(t)) return 'key';
  return 'secret';
}

/** "6 s", "1 min 20 s", "12 min". */
export function duration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m < 10 && r) return `${m} min ${r} s`;
  return `${m} min`;
}

const isRemote = (machine) => !!machine && machine !== 'local';

/**
 * The machine a checkpoint runs on, for people (`{machine}`): `here` for a
 * client on the hub's computer ("this Mac", "this computer"), `away` for any
 * other (the computer's name); a remote machine is its name for both.
 * `line` is `here` at the start of a line. `{ranOn}` (a card's after head)
 * is `here` on the hub's computer, else `awayAfter`.
 */
export function machineWords(machine, { platform = process.platform, hubName = null } = {}) {
  const remote = isRemote(machine);
  const here = remote ? machine : platform === 'darwin' ? 'this Mac' : 'this computer';
  const away = remote ? machine : hubName || 'this computer';
  // What a closed card says it ran on: `here` on the hub's computer, else
  // "this computer" (the phone's done screen said so before the hub worded it).
  const awayAfter = remote ? machine : 'this computer';
  return { remote, here, away, awayAfter, line: cap(here) };
}

/** The pane a daemon's drive title names ('Let Claude close "dev server" (pane pabc)?'), without its id. */
export function paneInTitle(title) {
  const m = /"([^"]+)" \(pane [a-z0-9]+\)/.exec(String(title || ''));
  return m ? m[1] : null;
}

/**
 * A drive's words: the verb's, the card's question, and the phone's screen
 * (its title, what it means, the yes buttons and what each says once sent).
 * `{pane}` stands for the pane's name; `pane` is the hub's name for it.
 */
export function driveWords(cp, paneName = null) {
  if (kindOf(cp) !== 'drive') return null;
  const v = driveVerb(cp);
  const w = who(cp);
  const pane = (cp.drive && cp.drive.name) || paneName || paneInTitle(cp.title) || 'another tab';
  const title = v.action === 'type' ? 'Let it type in {pane}?' : v.action === 'change' ? 'Let it change how {pane} runs?' : `Let it ${v.action} {pane}?`;
  const sessionSub = v.session ? (v.action === 'type' ? 'Until its session ends or you take it back' : 'Until its session ends') : null;
  let phone;
  switch (cp.drive && cp.drive.action) {
    case 'close': phone = { title: `${w} wants to close {pane}`, what: 'Whatever runs there stops.', yes: [{ allow: 'once', label: 'Let it close', sub: null, said: `${w} closes {pane} now.` }] }; break;
    case 'restart': phone = { title: `${w} wants to restart {pane}`, what: 'What runs there stops and starts again.', yes: [{ allow: 'once', label: 'Let it restart', sub: null, said: `${w} restarts {pane} now.` }] }; break;
    case 'override': phone = { title: `${w} wants to change how {pane} runs`, what: null, yes: [{ allow: 'once', label: 'Let it change it', sub: null, said: `${w} changes how {pane} runs.` }] }; break;
    default: phone = { title: `${w} wants to type in {pane}`, what: null, yes: [
      { allow: 'once', label: 'Allow once', sub: null, said: `${w} types it now.` },
      { allow: 'session', label: 'This session', sub: 'Until its session ends', said: `${w} may type in {pane} until its session ends.` },
    ] };
  }
  return { ...v, sessionSub, title, pane, phone };
}

/** A pick's variants as people read them: a letter (A, B...), the label whole as the name, the agent's words about it as its. */
export function variantsOf(cp) {
  const w = who(cp);
  return (Array.isArray(cp.variants) ? cp.variants : []).map((v, i) => {
    const name = cutLabel(String((v && v.label) || '').trim());
    const d = String((v && v.description) || '').trim();
    return { letter: String.fromCharCode(65 + i), name, says: d ? `${w}: ${d}` : null };
  });
}

/** Where an answer came from, for `{where}`: the client that sent `by` says mine, any other says other. */
function whereOf(by) {
  return { by: by || null, mine: 'here', other: by === 'phone' ? 'on your phone' : by ? `from ${by}` : 'here' };
}

/**
 * The sentence for an answer that did not reach the agent: nobody waited
 * on the card and the hub could not type it into the asking session
 * (cp.delivered, server/cardanswer.mjs), or null.
 */
function untoldOf(cp) {
  if (cp.delivered === 'ended') return `Its session had ended, so nothing was delivered: ${whoMid(cp)} was not told.`;
  if (cp.delivered === 'failed') return `Ravenry could not type it into its session, so nothing was delivered: ${whoMid(cp)} was not told.`;
  return null;
}

/**
 * What a running or closed checkpoint says afterwards, or null while it is
 * open. `at` is the time its header shows (ISO, or null); `text` may hold
 * {where}, {time} and {machine}, `head` {machine}.
 */
export function afterOf(cp) {
  if (cp.state === 'open') return null;
  const k = kindOf(cp);
  // A page's run: the person pressed its button and no agent asked, so the page speaks and nobody "has the output".
  const pg = cp.page && k === 'approve' ? cp.page : null;
  const w = pg ? pg.title : who(cp);
  const a = cp.answer || null;
  const head0 = splitTitle(cp.title).head;
  const base = { ok: false, head: '', at: cp.closed_at || (a && a.at) || null, small: null, big: null, command: null, edited: false, text: '', runPane: null, where: whereOf(a && a.by) };
  const ran = () => (a && a.command) || cp.command || null;
  if (cp.state === 'lost') return { ...base, head: 'Not reachable', small: head0, text: `${cp.machine ? `ravenryd on ${cp.machine}` : 'The daemon that asked'} is not reachable any more, so this cannot be answered. If it comes back, so does the question.` };
  // The person wrote to the session instead (server/terminalanswer.mjs): their words stay there.
  if (cp.state === 'cancelled' && cp.answered_in === 'terminal') return { ...base, head: 'Answered in the terminal', small: k === 'ask' || k === 'pick' ? head0 : null, command: k === 'approve' ? cp.command || null : null, text: `You answered ${whoMid(cp)} in the terminal, so this card was withdrawn.` };
  if (cp.state === 'cancelled' && k === 'call') return { ...base, head: 'Withdrawn', text: cp.reason ? `${cap(cp.reason)}.` : 'It is over.' };
  if (cp.state === 'cancelled') return { ...base, head: 'Withdrawn', text: `${w} withdrew it${cp.reason ? `: ${cp.reason}` : '.'}` };
  if (cp.state === 'expired') return { ...base, at: base.at || cp.expires_at || null, head: 'Nobody answered', text: `${w} gave up waiting at {time}.` };
  // A card nobody waited on whose session was gone (server/cardanswer.mjs): the agent was not told.
  const untold = untoldOf(cp);
  if (cp.state === 'declined' || (a && a.declined)) {
    const why = a && a.reason ? `: "${a.reason}"` : '';
    return { ...base, head: 'Refused', small: k === 'ask' ? head0 : null, command: k === 'approve' || k === 'permission' ? cp.command || null : null, text: pg ? `You said no {where}${why}. Nothing ran.` : `You said no {where}${why}. ${untold || `${w} was told.`}` };
  }
  if (k === 'ask') {
    const answer = a ? a.option ?? a.text ?? (a.choice != null && cp.options ? cp.options[a.choice] : null) : null;
    return { ...base, ok: true, head: 'Answered', small: head0, big: answer ?? null, text: `You answered {where}.${untold ? ` ${untold}` : ''}` };
  }
  if (k === 'approve') {
    const edited = !!(a && a.command);
    const approved = edited ? 'You edited it and approved it {where}' : 'You approved it {where}';
    const runPane = (cp.run && cp.run.pane) || null;
    if (cp.state === 'running') {
      return { ...base, ok: true, head: 'Running on {ranOn}', at: (a && a.at) || null, command: ran(), edited, text: pg ? `${approved}. Its output is in its pane.` : `${approved}. ${w} gets the output when it ends${edited ? ', and is told you changed it' : ''}.`, runPane };
    }
    const exit = cp.run && cp.run.exit;
    const took = a && a.at && cp.closed_at ? duration(Date.parse(cp.closed_at) - Date.parse(a.at)) : null;
    const how = !exit ? (cp.reason ? `It did not run: ${cp.reason}.` : 'It ended.')
      : exit.code === 0 ? `Finished${took ? ` in ${took}` : ''} with no errors.`
        : exit.signal ? `Stopped by ${exit.signal}${took ? ` after ${took}` : ''}.`
          : `Ended with exit code ${exit.code}${took ? ` after ${took}` : ''}.`;
    return { ...base, ok: !!exit && exit.code === 0, head: 'Ran on {ranOn}', command: ran(), edited, text: pg ? `${how} ${approved}.` : untold ? `${how} ${approved}. ${untold}` : `${how} ${approved}; ${whoMid(cp)} has the output${edited ? ' and knows you changed it' : ''}.`, runPane };
  }
  if (k === 'secret') {
    const to = cp.secret && cp.secret.to === 'input' ? 'the program in its pane' : cp.secret && cp.secret.to === 'worker' ? fullName(cp) : shortCommand(cp.command) || 'its command';
    return { ...base, ok: true, head: 'Secret sent', big: head0, text: `Sent to ${to}. Ravenry didn't keep a copy, so it can't be shown again. To change it, ${whoMid(cp)} has to ask again.${untold ? ` ${untold}` : ''}` };
  }
  if (k === 'permission') {
    const edited = !!(a && a.command);
    const session = a && a.allow === 'session';
    const ps = cp.permission && cp.permission.session;
    const rule = ps ? ps.rule || (ps.what ? `its ${ps.what}` : ps.tool) : null;
    return { ...base, ok: true, head: edited ? 'Allowed as edited' : session ? 'Allowed for this session' : 'Allowed once', command: edited ? a.command : (cp.permission && cp.permission.command) || cp.command || null, edited,
      text: edited ? `You edited it and allowed it {where}; ${fullName(cp)} ran your version.` : session ? `You allowed ${rule || 'it'} {where} until this work ends.` : `You allowed it once {where}.` };
  }
  if (k === 'call') {
    const o = callWords(cp).options.find((x) => a && x.act === a.act);
    return { ...base, ok: true, head: (o && o.said) || 'Answered', text: 'You chose it {where}.' };
  }
  if (k === 'drive') {
    const v = driveVerb(cp);
    const session = a && a.allow === 'session';
    const did = v.action === 'type' ? (session ? 'You let it use the pane until its session ends' : 'You let it type this, once') : `You let it ${v.action} it${session ? ' when it needs to, until its session ends' : ', once'}`;
    return { ...base, ok: true, head: 'Allowed', text: `${did} {where}.` };
  }
  if (k === 'pick') {
    const pk = a && a.pick;
    // Answered in words instead of a variant (a pick's text): said as an ask's own words are.
    if (!pk && a && a.text != null) return { ...base, ok: true, head: 'Answered', small: head0, big: a.text, text: `You answered {where}.${untold ? ` ${untold}` : ''}` };
    return { ...base, ok: true, head: 'Picked', small: head0, big: pk && pk.label ? `${cutLabel(pk.label)}${pk.note ? `, with a note: "${pk.note}"` : ''}` : null, text: `You picked {where}.${untold ? ` ${untold}` : ''}` };
  }
  return { ...base, ok: true, head: 'Answered', small: head0, text: 'You answered {where}.' };
}

/** What each of an ask's choices means, in their order, one short line each (null: nothing said of that one), or null
 *  when nothing is said of any: the ask command's --about, or the descriptions of an agent's own question. */
export function aboutOf(cp) {
  const q = cp.question && Array.isArray(cp.question.options) ? cp.question.options.map((o) => o && o.description) : null;
  const src = Array.isArray(cp.about) ? cp.about : q;
  const labels = Array.isArray(cp.options) ? cp.options : [];
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  // A line that only repeats the choice says nothing.
  const out = labels.map((l, n) => { const t = flat(src && src[n]); return t && t.toLowerCase() !== flat(l).toLowerCase() ? t : null; });
  return out.some(Boolean) ? out : null;
}

/**
 * Every word of a checkpoint (the shape at the top). ctx: the hub's
 * `platform` and `hubName` (for {machine}), and `paneName(pane)`, the
 * name the sidebar gives a pane (a drive's).
 */
export function wordsOf(cp0, { platform = process.platform, hubName = null, paneName = () => null } = {}) {
  // Its mark read on a copy (a client's own copy from its daemon may still say "(recommended)" in a label).
  const cp = readMark({ ...cp0 });
  const k = kindOf(cp);
  const { head, body } = splitTitle(cp.title);
  // A drive's pane by the sidebar's name for it (the row's mark says it as the sidebar does).
  const named = k === 'drive' && cp.drive ? cp.drive.name || paneName(cp.drive.pane) || null : null;
  const drive = k === 'drive' ? driveWords(cp, named) : null;
  return {
    v: 1,
    state: cp.state,
    kind: k,
    who: who(cp),
    whoMid: whoMid(cp),
    head,
    body,
    checks: checksOf(body),
    heading: heading(cp),
    top: topLabel(cp),
    mark: markOf(cp, named),
    machine: machineWords(cp.machine, { platform, hubName }),
    runLabel: 'Run on {machine}',
    warnings: k === 'approve' ? warningsOf(cp) : [],
    guess: k === 'approve' ? { label: GUESS_LABEL, rules: guessRules() } : null,
    secret: k === 'secret' ? { noun: secretNoun(cp.title), to: (cp.secret && cp.secret.to) || null } : null,
    drive,
    permission: k === 'permission' ? permissionWords(cp) : null,
    call: k === 'call' ? callWords(cp) : null,
    // A worker's own question, as an ask card, or as a pick card when its options have previews.
    question: (k === 'ask' || k === 'pick' || k === 'secret') && cp.question ? questionWords(cp) : null,
    about: k === 'ask' ? aboutOf(cp) : null,
    variants: k === 'pick' ? variantsOf(cp) : [],
    recommended: k === 'ask' || k === 'pick' ? recommendedWords(cp) : null,
    answered: (k === 'ask' || k === 'pick') && cp.state !== 'open' ? recommendedAfter(cp) : null,
    after: afterOf(cp),
  };
}

/** The checkpoint with its words (any it carried are made again), for every place the hub hands one out. */
export function withWords(cp, ctx) {
  if (!cp || typeof cp !== 'object') return cp;
  const { words: _w, ...rest } = cp;
  return { ...rest, words: wordsOf(rest, ctx) };
}
