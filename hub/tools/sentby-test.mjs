#!/usr/bin/env node
// What Ravenry sent for the person, and how a chat shows it (server/
// sentby.mjs): every text the hub types into a session, made by its own
// functions where it has one (a plan's start, an answer at a gate or to a
// stop-and-ask, a gate reopened with and without words, a pause, a resume,
// a stop, a change, an answer that reaches a new session with the rules, a
// new session's first words with and without the worktree note, a review
// comment, a failed check sent back by the checker and by the person, the
// person's note, a check dropped, a failure said not real, the checker's
// commit line, a pane's last seconds), and the words Ravenry typed before
// (the answer that carried the rules, as a chat showed it on 2026-12-13);
// the person's own words never one; the record: a text written down shows
// the words given with it, a text with a note after it, an unknown text its
// start, kept across a restart (the file), the newest RECORD_MAX.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'sentby-test-'));
process.env.RAVENRY_HOME = path.join(T, 'mc');

const sentby = await import('../server/sentby.mjs');
const planrun = await import('../server/planrun.mjs');
const sessionstart = await import('../server/sessionstart.mjs');
const worktrees = await import('../server/worktrees.mjs');
const reviews = await import('../server/reviews.mjs');
const sendback = await import('../server/sendback.mjs');

let failed = 0;
let passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (ok) passed++; else failed++; };
const J = (x) => JSON.stringify(x);
const REC = path.join(T, 'sent.json');
const of = (t) => sentby.sentOf(t, REC);

// ------------------------------------------------------------ a plan's words, made by planrun
const DIR = path.join(T, 'proj');
fs.mkdirSync(DIR, { recursive: true });
const BF = path.join(DIR, 'BRIEF.md');
const proj = { folder: DIR, name: 'Scratch' };
const plan = (steps) => ['# Scratch', '', '## Plan', '### Competitors and feasibility', 'Runs on its own. Started: 2026-12-13 01:00. Not in the plan: stop and ask.', 'Goal: "Check the competitors"', '', ...steps, '', 'Log:', '- 01:00 Started from your words, after you checked the steps', ''].join('\n');

const start = planrun.startPrompt(proj, BF, 'Competitors and feasibility');
check('a plan\'s start: "Started the plan" with its title', J(of(start)) === J({ said: 'Started the plan “Competitors and feasibility”', what: 'planStart' }), J(of(start)));

fs.writeFileSync(BF, plan(['- [?] Do: Find how to reach the competitors\' sites', '  - Question: How do I browse the sites?', '  - Choices: Your Chrome | A headless browser']));
const ANS = 'I drive your logged-in Chrome with claude-in-chrome (your screen, your accounts, sound muted)';
const ask = planrun.writeAnswer(proj, BF, 'Competitors and feasibility', { text: ANS });
check('an answer to a stop-and-ask: short, as the person says it', ask === `At step 1 of "Competitors and feasibility" you asked; my answer: "${ANS}". Carry on from that step.`, ask);
check('an answer to a stop-and-ask shows the answer alone', J(of(ask)) === J({ said: ANS, what: 'planAnswer' }), J(of(ask)));

fs.writeFileSync(BF, plan(['- [x] Do: Count', '  - Proof: 4 (01:10)', '- [?] Gate: Ask me before shipping', '  - Choices: Ship it | Not yet']));
const gate = planrun.writeAnswer(proj, BF, 'Competitors and feasibility', { choice: 'Ship it' });
check('an answer at a gate: short', gate === 'At the gate at step 2 of "Competitors and feasibility", my answer: "Ship it". Carry on with the plan.', gate);
check('an answer at a gate shows the choice alone', of(gate).said === 'Ship it');
const fresh = planrun.withRules(proj, BF, 'Competitors and feasibility', gate);
check('the same answer reaching a new session, with the rules after it: still the choice alone', of(fresh).said === 'Ship it' && /Rules for running a plan:/.test(fresh), J(of(fresh)));

// A gate the file passed, reopened: with the person's words, and without.
fs.writeFileSync(BF, plan(['- [x] Do: Count', '  - Proof: 4 (01:10)', '- [ ] Gate: Ask me before telling the testers', '  - Choices: Tell them | Not yet', '- [ ] Do: Tell the testers']));
const gates = await import('../server/gates.mjs');
const brief = await import('../server/brief.mjs');
gates.recordStart(BF, brief.readBrief(BF).plan.find((o) => o.plan));
// The session ticks the gate itself.
fs.writeFileSync(BF, fs.readFileSync(BF, 'utf8').replace('- [ ] Gate: Ask me before telling the testers', '- [x] Gate: Ask me before telling the testers'));
const reo = planrun.writeReopen(proj, BF, 'Competitors and feasibility', { text: 'The release notes miss the iPad.' });
check('a gate reopened with words: those words', of(reo).said === 'The release notes miss the iPad.' && of(reo).what === 'gateReopened', J(of(reo)));
const OLD_REOPEN = 'The gate "Ask me before shipping" at step 2 of the plan "Competitors and feasibility" in BRIEF.md was marked passed in the brief, but not by me. It is open again, marked [?]: stop any work past it now, and wait for my answer at the gate. Never tick a gate yourself. Rules for running a plan: (1) Work the steps in order.';
check('a gate reopened without words (the old words with the rules): "Reopened the gate"', of(OLD_REOPEN).said === 'Reopened the gate “Ask me before shipping”', J(of(OLD_REOPEN)));
const OLD_REOPEN_W = 'The gate "G" at step 2 of the plan "P" in BRIEF.md was taken out of the brief, but not by me. It is open again. Never tick a gate yourself. Why it goes back, in my words: Keep it. Rules for running a plan: (1) Work.';
check('a gate put back with words, the rules after them: the words alone', of(OLD_REOPEN_W).said === 'Keep it.', J(of(OLD_REOPEN_W)));

fs.writeFileSync(BF, plan(['- [ ] Do: Count']));
const pause = planrun.writeState(proj, BF, 'Competitors and feasibility', 'paused');
const resume = planrun.writeState(proj, BF, 'Competitors and feasibility', 'running');
const stop = planrun.writeState(proj, BF, 'Competitors and feasibility', 'stopped');
check('pause, resume, stop: what the person did', of(pause).said === 'Paused the plan “Competitors and feasibility”' && of(resume).said === 'Resumed the plan “Competitors and feasibility”' && of(stop).said === 'Stopped the plan “Competitors and feasibility”', [of(pause), of(resume), of(stop)].map((x) => x && x.said).join(' | '));
const change = planrun.changedPrompt(proj, BF, 'Competitors and feasibility', [{ path: 'a.png' }]);
check('a change: "Changed the plan"', of(change).said === 'Changed the plan “Competitors and feasibility”');

// The words Ravenry typed before today (the chat of 2026-12-13, word for word): recognized in his chats as they are.
const SHOT = `You stopped to ask at step 1 of "Competitors and feasibility". My answer: "${ANS}". It is written under the step in BRIEF.md. Carry on with the plan from that step. ${planrun.runRules()}`;
check('the old answer that carried the rules (as the chat showed it): the answer alone', J(of(SHOT)) === J({ said: ANS, what: 'planAnswer' }), J(of(SHOT)));
const OLD_GATE = `Plan gate at step 3 of "Hello file" answered: "Add it". It is written under the step in BRIEF.md. Carry on with the plan. ${planrun.runRules()}`;
check('the old gate answer: the choice alone', of(OLD_GATE).said === 'Add it');
check('the old resume and change words with the rules', of(`Resume the plan "P" in BRIEF.md. ${planrun.runRules()}`).said === 'Resumed the plan “P”' && of(`The plan "P" in BRIEF.md changed. Read it again and carry on from the first step not ticked. ${planrun.runRules()}`).said === 'Changed the plan “P”');

// ------------------------------------------------------------ a new session's first words
const launch = () => ({ command: 'claude', kind: 'claude' });
fs.writeFileSync(path.join(DIR, 'BRIEF.md'), '# B\n');
const sBrief = sessionstart.plan({ folder: DIR }, { project: { id: 'p', folder: DIR, name: 'P' }, launch, briefPath: () => BF, briefExists: () => true });
const words0 = sBrief.args[sBrief.args.length - 1];
check('a new session from the brief: "Continued from the brief"', of(words0).said === 'Continued from the brief', words0);
const wt = { branch: 'ravenry/x', folder: '/w/x', brief: BF };
const sWt = sessionstart.plan({ folder: DIR }, { project: { id: 'p', folder: DIR, name: 'P' }, launch, briefPath: () => BF, briefExists: () => true, worktree: wt });
check('the brief\'s words and the worktree note: still "Continued from the brief"', of(sWt.args[sWt.args.length - 1]).said === 'Continued from the brief');
const sMine = sessionstart.plan({ folder: DIR, text: 'Fix the footer spacing' }, { project: { id: 'p', folder: DIR, name: 'P' }, launch, briefPath: () => BF, briefExists: () => true, worktree: wt });
const mine = sMine.args[sMine.args.length - 1];
check('the person\'s own first words and the worktree note: their words, the note folded', J(of(mine)) === J({ said: 'Fix the footer spacing', what: 'worktree' }), mine);
check('the worktree note alone: "Started in its own worktree"', of(sessionstart.worktreeNote(wt)).said === 'Started in its own worktree');
check('a plan started in a worktree: "Started the plan"', of(`${start} ${sessionstart.worktreeNote(wt)}`).said === 'Started the plan “Competitors and feasibility”');
check('a new project\'s first words: "Started the project", with milestones, without, and in a folder that was there', ['Read BRIEF.md and start on the first milestone.', 'Read BRIEF.md, write its first milestone from the goal and start on it.', 'Read BRIEF-lamp.md and look through this project. Tell me in a few lines what you found, then ask me what I want to do. Change nothing before I answer.'].every((x) => of(x).said === 'Started the project'));

// ------------------------------------------------------------ reviews, checks, a pane's seconds
check('a review comment: the comment', of(worktrees.commentText({ file: 'src/a.js', line: 4, text: 'Name this\nbetter' })).said === 'Name this better');
check('a review comment sent from the list: the comment, without the reply hint', of(reviews.sendText({ id: 'rcabcdefgh', file: 'a.js', line: 2, text: 'Too long' })).said === 'Too long', J(of(reviews.sendText({ id: 'rcabcdefgh', file: 'a.js', line: 2, text: 'Too long' }))));
const fails = [{ text: 'The menu opens', reason: 'it did not', proof: 'pr1' }];
const byChecker = of(sendback.lineOf(fails, { by: 'checker' }));
check('a failed check the checker sent back: the hub\'s own line, said as the checker\'s', byChecker.said === 'The checker sent a failed check back' && byChecker.auto === true, J(byChecker));
check('two failed checks the person sent back, with a note: the note', of(sendback.lineOf([...fails, { ...fails[0], text: 'Two' }], { by: 'person', note: 'Look at the iPad first' })).said === 'Look at the iPad first');
check('a failed check the person sent back, no note: what they did', of(sendback.lineOf([{ ...fails[0], by: 'person' }], { by: 'person' })).said === 'Said a check is not right');
check('the person\'s note on a failed check, a check dropped, a failure not real', of(sendback.noteLine(fails[0], 'Use the dark theme')).said === 'Use the dark theme' && of(sendback.dropLine('The menu opens')).said === 'Dropped the check “The menu opens”' && of(sendback.realLine('The menu opens')).said === 'Said the failure of “The menu opens” is not a real one');
check('the checker asking for a commit: the hub\'s own line', of('Commit your work; the checker checks commits.').auto === true);
check('a pane\'s last seconds: what was sent', of('The Build pane\'s last 20 seconds, as an animation: /p/.inbox/Build-filmstrip-010203.gif').said === 'Sent the last 20 seconds of Build');

// ------------------------------------------------------------ his own words
for (const w of ['Carry on with the plan', 'Run the tests again please', 'You stopped to ask at step 1, why?', 'Read BRIEF.md and tell me what you think', 'At step 2 you asked me something']) check(`his own words stay his: "${w}"`, of(w) === null);

// ------------------------------------------------------------ the record
const odd = 'Please look at the page "Tracker" and fix the row it names, then tell me in one line what changed.';
check('an unknown text is not one before it is written down', of(odd) === null);
sentby.record(odd, { what: 'page' }, REC);
check('written down: shown by its start, folded', !!of(odd) && of(odd).said === sentby.sentOf(odd, REC).said && of(odd).what === 'page' && of(odd).said.length <= sentby.SAID_MAX, J(of(odd)));
sentby.record('Tidy the tracker for me.', { said: 'Tidy it', what: 'page' }, REC);
check('written down with the person\'s words: those words', of('Tidy  the tracker\nfor me.').said === 'Tidy it', J(of('Tidy  the tracker\nfor me.')));
check('the same words with a note after them: still those words', of('Tidy the tracker for me. /p/.inbox/a.png').said === 'Tidy it');
check('words that only start the same are not it', of('Tidy the tracker for me.x') === null);
sentby.record(gate, { said: 'Ship it, the notes can wait', what: 'plan' }, REC);
check('the record\'s words win over the form\'s', of(gate).said === 'Ship it, the notes can wait');
sentby._reset();
check('kept across a restart (read again from its file)', of('Tidy the tracker for me.').said === 'Tidy it' && fs.existsSync(REC));
for (let i = 0; i < sentby.RECORD_MAX + 5; i++) sentby.record(`Line number ${i} of the many.`, { what: 'x' }, REC);
sentby._reset();
check('the newest RECORD_MAX kept, the oldest gone', of('Line number 0 of the many.') === null && !!of(`Line number ${sentby.RECORD_MAX + 4} of the many.`) && JSON.parse(fs.readFileSync(REC, 'utf8')).sent.length === sentby.RECORD_MAX);
check('shownWords: what a prompt stands for, his own words as they are', sentby.shownWords(SHOT, REC) === ANS && sentby.shownWords('Hello there', REC) === 'Hello there');

console.log(`\n${passed} passed, ${failed} failed`);
fs.rmSync(T, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
