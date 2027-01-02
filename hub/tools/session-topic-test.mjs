#!/usr/bin/env node
// A session Ravenry started with its own first message is named after the
// work it continues, never after that message (server/sessiontopic.mjs;
// 2026-11-29, the maintainer: "every handed off session has a similar name that
// has no relation to the actual topic").
//
// 1. Pure: Ravenry's first messages, a Hand-off headline as a name, which
//    entry names a session (a handed-off one stops at its own).
// 2. Each assistant's made-up conversation, read through its own adapter
//    (Claude Code, Codex, OpenCode, Antigravity CLI), along a chain of two
//    hand-offs in one HANDOFF.md; a rename, a piece of work, a remote session.
// 3. A test board (fake cmux, events and a hand-off marker written as the
//    hooks write them, no daemon): the state's `topic` of each session.
// Everything in a scratch home under .tmp; no real session, board or file.
import { withTestHome } from './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'session-topic-'));
const MC = path.join(T, 'mc');
process.env.RAVENRY_HOME = MC;
fs.mkdirSync(path.join(MC, 'events'), { recursive: true });
const st = await import('../server/sessiontopic.mjs');
const asst = await import('../server/assistant.mjs');

let failed = 0, passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (ok) passed++; else failed++; };
const is = (name, got, want) => check(name, got === want, got === want ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- 1. pure
const DL = 'Before you ask the user anything, check their 47 decisions on record: ravenry decisions --project shop.';
is('a hand-off\'s first message: Ravenry\'s, with its file', JSON.stringify(st.ravenryPrompt(`Read the Hand-off section of HANDOFF.md and continue from it. ${DL}`)), '{"kind":"handoff","file":"HANDOFF.md"}');
is('with a running plan after it, an absolute file', st.ravenryPrompt('Read the Hand-off section of /x/.ravenry/briefs/garden.md and continue from it. The brief has a running plan, "P", under ## Plan: read it first.').file, '/x/.ravenry/briefs/garden.md');
is('a brief\'s (New session, Revive)', JSON.stringify(st.ravenryPrompt(`Read BRIEF.md (Hand-off section first) and continue. ${DL}`)), '{"kind":"brief","file":"BRIEF.md"}');
is('a new project\'s', JSON.stringify(st.ravenryPrompt('Read BRIEF.md and start on the first milestone.')), '{"kind":"milestone","file":"BRIEF.md"}');
is('a new project\'s with no milestone', JSON.stringify(st.ravenryPrompt('Read BRIEF.md, write its first milestone from the goal and start on it.')), '{"kind":"milestone","file":"BRIEF.md"}');
is('a project in a folder that was there', JSON.stringify(st.ravenryPrompt('Read BRIEF-lamp.md and look through this project. Tell me in a few lines what you found, then ask me what I want to do. Change nothing before I answer.')), '{"kind":"milestone","file":"BRIEF-lamp.md"}');
is('a worktree\'s alone', st.ravenryPrompt('You work in your own git worktree, /p/x, on the branch ravenry/x: commit your work there.').kind, 'worktree');
check('the person\'s own words: not Ravenry\'s', st.ravenryPrompt('Read the hand-off notes and tell me what you think') === null && st.ravenryPrompt('Fix the header') === null && st.ravenryPrompt('') === null);
is('not Ravenry\'s: undefined, the caller keeps its name', st.topicFor('Fix the header', {}), undefined);

// A short name of a few words: what the work is, not its status (the maintainer
// picked "Short headline"). Made-up headlines shaped like real ones.
is('a label before ":" and the verb tail off', st.shortName('Billing (sandbox): Lemon Billing replaces the old card form (local only; not deployed)'), 'Lemon Billing');
is('"Your" and "is split" off, "by batch" kept', st.shortName('Your lead board is split by batch; 11 leads are ready to send'), 'Lead board by batch');
is('"is reworked" off, "for new players" kept', st.shortName('Chapter 1 is reworked for new players; two steps before playtest'), 'Chapter 1 for new players');
is('ended at "are", articles off', st.shortName('The phone demo and the sync fix are on your Mac and phone; publish next'), 'Phone demo and sync fix');
is('"ready" off; still too long: up to " and "', st.shortName('Booth email drafts and trade page ready; 19 contacts left to find'), 'Booth email drafts');
is('"This session" and its first verb off, a possessive off', st.shortName("This session moved the board's Mac app to native (Swift), built every screen natively"), 'Mac app to native');
is('a goal: "A project to" and its verb off', st.shortName('A project to discuss new ideas'), 'New ideas');
is('a goal: "Making", ended at "taking"', st.shortName('Making a pinball game taking roguelike ideas'), 'Pinball game');
is('a goal: "I\'d like to make", ended at "inspired"', st.shortName("I'd like to make a card game inspired by two older games"), 'Card game');
is('"Round 17:" off, ended at "follow"', st.shortName('Round 17: legal pages follow the payment facts; the withdrawal form next'), 'Legal pages');
is('"is built" off, "with ..." kept', st.shortName('The app is built with the new sparks and smoke; six notes'), 'App with new sparks and smoke');
is('a first sentence that only names a session: the next one', st.shortName('Session 25204b9f (ravenry-1d) is main. The harbour level is finished.'), 'Harbour level');
is('Markdown off', st.shortName('**Booth** email drafts and `trade` page ready; 19 contacts left'), 'Booth email drafts');
is('a piece of work\'s title as it is when short', st.shortName('Checkout and refunds'), 'Checkout and refunds');
check('long with no break: whole words up to SHORT, never cut inside one', (() => { const n = st.shortName('Supercalifragilistic expialidocious dashboards everywhere today'); return n === 'Supercalifragilistic' && n.length <= st.SHORT; })(), st.shortName('Supercalifragilistic expialidocious dashboards everywhere today'));
check('every name at most SHORT characters', ['word '.repeat(40), 'Booth email drafts and trade page and more and more', 'A very long project name with many words in it'].every((x) => st.shortName(x).length <= st.SHORT));
is('no "+" or "and" left at the end', st.shortName('0.1.42 installed: phone app on the approved board + pane buttons'), 'Phone app on approved board');
is('nothing to say: empty', st.shortName('Session 25204b9f is main.'), '');
is('only the project\'s name: its status instead, the "is now" off', st.shortName('Harbour is now signed by the store; a crash is the next fix', { project: 'harbour' }), 'Signed by the store');
is('one vague word: the status kept, cut at whole words', st.shortName('Round 16: the landing shows the account when signed in'), 'Landing shows the account');
is('a goal that is the project\'s name: its words after it kept', st.shortName("I'd like to make a card game inspired by two older games", { project: 'Card Game' }), 'Card game inspired');

const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const E = [{ when: '2026-11-20 15:00', text: 'Three' }, { when: '2026-11-20 12:00', text: 'Two' }, { when: null, text: 'Undated log' }, { when: '2026-11-20', text: 'One' }];
is('entryTime: local time; a date alone is that day\'s start', st.entryTime('2026-11-20 12:05') === at(2026, 11, 20, 12, 5) && st.entryTime('2026-11-20') === at(2026, 11, 20) && Number.isNaN(st.entryTime(null)), true);
is('the newest entry for a session still going', st.entryFor(E).text, 'Three');
is('a handed-off session: the newest up to its last activity (its own hand-off)', st.entryFor(E, at(2026, 11, 20, 12, 1)).text, 'Two');
is('the order in the file does not matter', st.entryFor([...E].reverse()).text, 'Three');
is('none dated: the first listed', st.entryFor([{ when: null, text: 'A' }, { when: null, text: 'B' }]).text, 'A');

// ---------------------------------------------------------------- 2. each assistant, a chain of two hand-offs
// Session A (the person's own words) wrote E1; B (Claude Code) continued it
// from the hand-off, wrote E2 and handed off; C (Codex) continued E2 and
// wrote E3. D (OpenCode) and F (Antigravity CLI) start from a brief.
const NOW = Date.now();
const H = 3600000;
const pad = (n) => String(n).padStart(2, '0');
const local = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const iso = (ms) => new Date(ms).toISOString();
const PROJ = path.join(T, 'shop');
const PROJ2 = path.join(T, 'garden');
const PROJ3 = path.join(T, 'kite');
const PROJ4 = path.join(T, 'attic');
for (const d of [PROJ, PROJ2, PROJ3, PROJ4]) fs.mkdirSync(d, { recursive: true });
const HF = path.join(PROJ, 'HANDOFF.md');
const E1 = `- ${local(NOW - 5 * H)} The pricing page is live; checkout next\n  - State: deployed.\n`;
const E2 = `- ${local(NOW - 3 * H)} Card checkout runs in the sandbox (not deployed); refunds next\n  - Next step: refunds.\n`;
const E3 = `- ${local(NOW - 1 * H)} Refunds work end to end; the receipts page is next\n`;
const handoffFile = (...entries) => fs.writeFileSync(HF, `# Shop hand-off\n\n## Hand-off\n${entries.join('')}`);
fs.writeFileSync(path.join(PROJ2, 'BRIEF.md'), `# Garden\n\nGoal: A planner for a small vegetable garden.\n\n## Hand-off\n- ${local(NOW - 2 * H)} The bed layout saves and loads; watering next\n`);
fs.writeFileSync(path.join(PROJ4, 'HANDOFF.md'), `## Hand-off\n- ${local(NOW - 30 * H)} The attic shelves are measured; the order goes out next\n`);
fs.writeFileSync(path.join(PROJ3, 'BRIEF.md'), '# Kite\n\nGoal: A kite that flies in light wind, made from what is at home.\n\n## Plan\n### Tell me what you think of the goal\n\n## Hand-off\n\n');

const CLAUDE = path.join(T, 'claude-projects');
const CODEX = path.join(T, 'codex-home');
const OC = path.join(T, 'xdg-state', 'ravenry', 'opencode');
const AG = path.join(T, 'agy');
for (const d of [CLAUDE, CODEX, OC, AG]) fs.mkdirSync(d, { recursive: true });
const SA = 'a0a0a0a0-0000-4000-8000-00000000000a';
const SB = 'b0b0b0b0-0000-4000-8000-00000000000b';
const SC = 'c0c0c0c0-0000-4000-8000-00000000000c';
const SD = 'ses_garden0000000000d';
const SE = 'e0e0e0e0-0000-4000-8000-00000000000e';
const SF = 'f0f0f0f0-0000-4000-8000-00000000000f';
const SR = 'f1f1f1f1-0000-4000-8000-0000000000f1';
const SG = 'a9a9a9a9-0000-4000-8000-0000000000a9';
const resumeLine = (file) => `Read the Hand-off section of ${file} and continue from it. Before you ask the user anything, check their 3 decisions on record: ravenry decisions --project shop.`;

// Claude Code: its transcript, with the title it makes from the first message.
function claudeTranscript(sid, cwd, prompt, aiTitle, { startedAt, lastAt, custom = null } = {}) {
  const f = path.join(CLAUDE, cwd.replace(/[^A-Za-z0-9-]/g, '-'), `${sid}.jsonl`);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const rec = (type, extra, ms) => JSON.stringify({ type, cwd, sessionId: sid, timestamp: iso(ms), ...extra });
  fs.writeFileSync(f, [
    rec('user', { message: { role: 'user', content: prompt } }, startedAt),
    rec('ai-title', { aiTitle }, startedAt + 2000),
    ...(custom ? [rec('custom-title', { customTitle: custom }, startedAt + 3000)] : []),
    rec('assistant', { message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Done.' }], usage: { input_tokens: 5, cache_read_input_tokens: 30000, output_tokens: 80 } } }, lastAt),
    rec('system', { subtype: 'turn_duration' }, lastAt),
    rec('ai-title', { aiTitle }, lastAt),
  ].join('\n') + '\n');
  return f;
}
// A later turn, appended as Claude Code appends.
function claudeTurn(f, sid, cwd, ms) {
  const rec = (type, extra) => JSON.stringify({ type, cwd, sessionId: sid, timestamp: iso(ms), ...extra });
  fs.appendFileSync(f, [rec('assistant', { message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Hand-off written.' }], usage: { input_tokens: 5, cache_read_input_tokens: 90000, output_tokens: 80 } } }), rec('system', { subtype: 'turn_duration' })].join('\n') + '\n');
}
// Codex: its rollout (session_meta, the user's message, its answer).
function codexRollout(sid, cwd, prompt, { startedAt, lastAt }) {
  const dir = path.join(CODEX, 'sessions', '2026', '11', '20');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `rollout-2026-11-20T10-00-00-${sid}.jsonl`);
  const cx = (type, payload, ms) => JSON.stringify({ timestamp: iso(ms), type, payload });
  fs.writeFileSync(f, [
    cx('session_meta', { id: sid, timestamp: iso(startedAt), cwd, originator: 'codex_cli_rs' }, startedAt),
    cx('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: prompt }] }, startedAt + 1000),
    cx('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'On it.' }] }, lastAt),
    cx('event_msg', { type: 'task_complete' }, lastAt),
  ].join('\n') + '\n');
  return f;
}
// OpenCode: the session file Ravenry's plugin writes, with the title OpenCode made.
function opencodeFile(sid, cwd, prompt, title, lastAt) {
  const f = path.join(OC, `${sid}.json`);
  fs.writeFileSync(f, JSON.stringify({ cwd, title, firstPrompt: prompt, lastPrompt: prompt, lastPromptAt: iso(lastAt - 60000), lastText: 'Done.', lastTextAt: iso(lastAt), lastTurnEndAt: iso(lastAt), lastActivityAt: iso(lastAt), updatedAt: iso(lastAt), turns: [] }));
  return f;
}
// Antigravity CLI: its steps, the first message in <USER_REQUEST>.
function agyFile(sid, prompt, lastAt) {
  const f = path.join(AG, `${sid}.jsonl`);
  fs.writeFileSync(f, [
    { step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE', created_at: iso(lastAt - 60000), content: `<USER_REQUEST>\n${prompt}\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nThe current local time is: x.\n</ADDITIONAL_METADATA>` },
    { step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: iso(lastAt), model: 'gemini-3.8-flash-high', input_tokens: 900, output_tokens: 20, content: 'Done.' },
  ].map((l) => JSON.stringify(l)).join('\n') + '\n');
  return f;
}

// What the hub does for a row (server/index.mjs sessionTopic): the first
// message and the reading through the session's own adapter.
function nameOf(kind, sid, file, { tabTopic = null, cwd, handed = false, work = null, remote = false } = {}) {
  const t = asst.readTranscript(kind, file);
  const prompt = (t && t.firstPrompt) || asst.firstPrompt(kind, file);
  return st.topicFor(prompt, {
    sessionId: sid, own: { custom: t && t.customTitle, title: tabTopic || (t && t.title), aiTitle: t && t.aiTitle },
    work, folders: [cwd], until: handed ? Date.parse((t && t.lastActivityAt) || '') || null : null, remote,
  });
}

handoffFile(E1);
const fA = claudeTranscript(SA, PROJ, 'Build the pricing page with three plans', 'Pricing page plans', { startedAt: NOW - 6 * H, lastAt: NOW - 5 * H });
const fB = claudeTranscript(SB, PROJ, resumeLine('HANDOFF.md'), 'HANDOFF.md hand-off section', { startedAt: NOW - 5 * H + 300000, lastAt: NOW - 4 * H });
is('Claude Code, started by the person: its own title (unchanged)', nameOf('claude', SA, fA, { cwd: PROJ }), undefined);
is('Claude Code, hand-off 1 (B, at work): the hand-off it continues, not "HANDOFF.md hand-off section"', nameOf('claude', SB, fB, { cwd: PROJ, tabTopic: 'HANDOFF.md hand-off section' }), 'Pricing page');
// B writes its own hand-off (E2) at the top and stops: handed off.
handoffFile(E2, E1);
claudeTurn(fB, SB, PROJ, NOW - 3 * H + 60000);
is('B handed off: named by its own hand-off', nameOf('claude', SB, fB, { cwd: PROJ, handed: true }), 'Card checkout');
const fC = codexRollout(SC, PROJ, resumeLine('HANDOFF.md'), { startedAt: NOW - 3 * H + 300000, lastAt: NOW - 2 * H });
const codexThread = 'Read the Hand-off section of HANDOFF.md and continue from it. Before you ask…';
is('Codex, hand-off 2 (C): what B handed it, not its thread (its first message)', nameOf('codex', SC, fC, { cwd: PROJ, tabTopic: codexThread }), 'Card checkout');
// C writes E3: C is named by where the work stands; B keeps its own.
handoffFile(E3, E2, E1);
is('C after its own entry: the newest one', nameOf('codex', SC, fC, { cwd: PROJ, tabTopic: codexThread }), 'Refunds work end to end');
is('B still by its own hand-off, not its successor\'s', nameOf('claude', SB, fB, { cwd: PROJ, handed: true }), 'Card checkout');
const fD = opencodeFile(SD, PROJ2, 'Read BRIEF.md (Hand-off section first) and continue.', 'Read brief hand-off and continue', NOW - 30 * 60000);
is('OpenCode, from its brief: the brief\'s hand-off, not the title OpenCode made', nameOf('opencode', SD, fD, { cwd: PROJ2, tabTopic: 'Read brief hand-off and continue' }), 'Bed layout');
const fF = agyFile(SF, `Read the Hand-off section of ${HF} and continue from it.`, NOW - 20 * 60000);
is('Antigravity CLI, an absolute file: the newest entry', nameOf('antigravity', SF, fF, { cwd: PROJ3 }), 'Refunds work end to end');
const fE = claudeTranscript(SE, PROJ3, 'Read BRIEF.md and start on the first milestone.', 'BRIEF.md first milestone', { startedAt: NOW - 50 * 60000, lastAt: NOW - 40 * 60000 });
is('a new project\'s first session (no hand-off yet): the brief\'s goal, not "BRIEF.md first milestone"', nameOf('claude', SE, fE, { cwd: PROJ3 }), 'Kite that flies in light wind');
const fR = claudeTranscript(SR, PROJ, resumeLine('HANDOFF.md'), 'HANDOFF.md hand-off section', { startedAt: NOW - 30 * 60000, lastAt: NOW - 20 * 60000, custom: 'Receipts page' });
is('renamed by the person (custom-title): its own name wins', nameOf('claude', SR, fR, { cwd: PROJ }), 'Receipts page');
is('a piece of work: its title before the hand-off\'s', nameOf('codex', SC, fC, { cwd: PROJ, work: 'Checkout and refunds' }), 'Checkout and refunds');
is('a long piece of work\'s title: made short the same way', nameOf('codex', SC, fC, { cwd: PROJ, work: 'Rework the receipts page for the new payment provider' }), 'Receipts page');
is('on another machine: nothing read here, null (the board says its project)', nameOf('codex', SC, fC, { cwd: PROJ, remote: true }), null);
is('its file gone: null', st.topicFor('Read the Hand-off section of NOPE.md and continue from it.', { sessionId: 'x1x1x1x1', folders: [PROJ] }), null);
is('"BRIEF.md (or HANDOFF.md)" when the hand-off named no file: either one', st.topicFor('Read the Hand-off section of BRIEF.md (or HANDOFF.md) and continue from it.', { sessionId: 'x2x2x2x2', folders: [PROJ] }), 'Refunds work end to end');
// A title of its own later: the first seen is the prompt's; one that changes is a rename.
const S9 = 'c9c9c9c9-0000-4000-8000-0000000000c9';
is('Codex: the first thread seen, not its message\'s words, is taken as given', st.topicFor(resumeLine('HANDOFF.md'), { sessionId: S9, own: { title: 'Shop work' }, folders: [PROJ] }), 'Refunds work end to end');
is('and once it changes (a rename): the new one', st.topicFor(resumeLine('HANDOFF.md'), { sessionId: S9, own: { title: 'Receipts and refunds' }, folders: [PROJ] }), 'Receipts and refunds');
is('Claude Code: its tab showing the ai-title is never a rename', st.topicFor(resumeLine('HANDOFF.md'), { sessionId: SB, own: { title: 'HANDOFF.md hand-off section', aiTitle: 'HANDOFF.md hand-off section' }, folders: [PROJ] }), 'Refunds work end to end');

// attic: a conversation that ended long ago (no events), from a hand-off.
claudeTranscript(SG, PROJ4, resumeLine('HANDOFF.md'), 'HANDOFF.md hand-off section', { startedAt: NOW - 30 * H + 600000, lastAt: NOW - 29 * H });

// ---------------------------------------------------------------- 3. a test board
// Project shop in a fake cmux workspace: B in its tab (handed off by its
// marker to C), C a Codex session known by its events only. garden: D
// (OpenCode). kite: E (a new project's first session). shop: A, the
// person's own, keeps its name.
const freePort = () => new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const PORT = await freePort();
const events = (sid, kind, cwd, tp, lines, extra = {}) => fs.writeFileSync(path.join(MC, 'events', `${sid}.jsonl`), lines.map(([event, ms]) => JSON.stringify({ at: iso(ms), event, session_id: sid, assistant: kind, cwd, transcript_path: tp, ...extra })).join('\n') + '\n');
const turn = (start, end) => [['SessionStart', start], ['UserPromptSubmit', start + 1000], ['Stop', end]];
events(SA, 'claude', PROJ, fA, turn(NOW - 6 * H, NOW - 25 * 60000));
events(SB, 'claude', PROJ, fB, turn(NOW - 5 * H + 300000, NOW - 3 * H + 60000), { workspace_id: 'ws-shop', surface_id: 'sf-b' });
events(SC, 'codex', PROJ, fC, turn(NOW - 3 * H + 300000, NOW - 10 * 60000));
events(SD, 'opencode', PROJ2, fD, turn(NOW - 40 * 60000, NOW - 9 * 60000));
events(SE, 'claude', PROJ3, fE, turn(NOW - 50 * 60000, NOW - 8 * 60000));
// B's hand-off, resumed by C (server/handoff.mjs markers).
fs.mkdirSync(path.join(MC, 'handoffs'), { recursive: true });
fs.writeFileSync(path.join(MC, 'handoffs', `${SB}.json`), JSON.stringify({
  sessionId: SB, state: 'resumed', cwd: PROJ, folder: PROJ, projectId: 'shop', handoffFile: HF, transcriptPath: fB, workspaceId: 'ws-shop', surfaceId: 'sf-b',
  queuedAt: iso(NOW - 3 * H - 600000), requestedAt: iso(NOW - 3 * H - 500000), writtenAt: iso(NOW - 3 * H), resumedAt: iso(NOW - 3 * H + 300000), resumeSessionId: SC, resumedBy: 'found',
  history: [{ state: 'resumed', at: iso(NOW - 3 * H + 300000) }], updatedAt: iso(NOW - 3 * H + 300000),
}, null, 2));
fs.writeFileSync(path.join(MC, 'projects.json'), JSON.stringify({ version: 1, settings: { autoImport: false, repeatsAuto: false, handoffAutoStart: false }, projects: [
  { id: 'shop', name: 'Shop', folder: PROJ, workspaces: ['ws-shop'], brief: null },
  { id: 'garden', name: 'Garden', folder: PROJ2, workspaces: [], brief: 'BRIEF.md' },
  { id: 'kite', name: 'Kite', folder: PROJ3, workspaces: [], brief: 'BRIEF.md' },
  { id: 'attic', name: 'Attic', folder: PROJ4, workspaces: [], brief: null },
] }, null, 2));
const W = 100;
const RULE = '─'.repeat(W);
const atRest = `\n⏺ Done.\n\n${RULE}\n❯ \n${RULE}\n  ⏵⏵ auto mode on (shift+tab to cycle)\n`;
const FAKE = path.join(T, 'fake-cmux.json');
fs.writeFileSync(FAKE, JSON.stringify({ workspaces: [{ id: 'ws-shop', ref: 'workspace:1', title: 'Shop', cwd: PROJ, surfaces: [{ id: 'sf-b', ref: 'surface:1', title: '✳ HANDOFF.md hand-off section' }] }], screens: { 'sf-b': atRest } }));
fs.writeFileSync(path.join(T, 'claude-settings.json'), '{}');
const env = withTestHome({
  PATH: process.env.PATH, LANG: 'en_US.UTF-8', RAVENRY_HOME: MC, PORT: String(PORT), MC_NO_EVENTS: '1',
  CMUX_BIN: path.join(ROOT, 'tools', 'fake-cmux.mjs'), FAKE_CMUX_STATE: FAKE, MC_CLAUDE_PROJECTS: CLAUDE, MC_CLAUDE_SETTINGS: path.join(T, 'claude-settings.json'),
  MC_CODEX_HOME: CODEX, XDG_STATE_HOME: path.join(T, 'xdg-state'), MC_NO_AUTOSTART: '1', MC_REPEATS_AUTO: '0', TEST_RAVENRY: '1', MC_TEST: '1',
  MC_PROJECTS_ROOT: path.join(T, 'root'), MC_GLOBAL_CLAUDE_MD: path.join(T, 'CLAUDE.md'), MC_BACKUP_DIR: path.join(T, 'backups'),
  CMUX_SURFACE_ID: '', CMUX_WORKSPACE_ID: '',
});
fs.mkdirSync(path.join(T, 'root'), { recursive: true });
const board = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let boardLog = '';
board.stdout.on('data', (d) => { boardLog += d; });
board.stderr.on('data', (d) => { boardLog += d; });
process.on('exit', () => { board.kill('SIGTERM'); });
const state = async () => { try { return await (await fetch(`http://127.0.0.1:${PORT}/api/state`)).json(); } catch { return null; } };
const row = (s, pid, sid) => { const p = s && (s.projects || []).find((x) => x.id === pid); return p ? p.sessions.find((x) => x.sessionId === sid) || null : null; };
let s = null;
for (let i = 0; i < 200; i++) {
  s = await state();
  if (s && row(s, 'shop', SB) && row(s, 'shop', SC) && row(s, 'garden', SD) && row(s, 'kite', SE)) break;
  await sleep(100);
}
const said = (pid, sid) => { const r = row(s, pid, sid); return r ? `${r.topic} (${r.state}, ${r.method})` : 'not on the board'; };
check('the test board shows the sessions', !!(row(s, 'shop', SB) && row(s, 'shop', SC) && row(s, 'garden', SD) && row(s, 'kite', SE)), s ? (s.projects || []).map((p) => `${p.id}: ${p.sessions.map((x) => `${x.sessionId} ${x.topic}`).join(', ')}`).join(' | ') : boardLog.slice(-800));
check('board: B in its cmux tab, handed off by its marker, by its own hand-off (not its tab\'s "HANDOFF.md hand-off section")', (row(s, 'shop', SB) || {}).topic === 'Card checkout' && (row(s, 'shop', SB) || {}).handed === true, said('shop', SB));
check('board: C (Codex, events only) by where the work stands', (row(s, 'shop', SC) || {}).topic === 'Refunds work end to end', said('shop', SC));
check('board: D (OpenCode) by its brief\'s hand-off', (row(s, 'garden', SD) || {}).topic === 'Bed layout', said('garden', SD));
check('board: E (a new project\'s first session) by its brief\'s goal', (row(s, 'kite', SE) || {}).topic === 'Kite that flies in light wind', said('kite', SE));
check('board: A, started by the person, keeps its own title', (row(s, 'shop', SA) || {}).topic === 'Pricing page plans', said('shop', SA));
const last = await (async () => { try { return await (await fetch(`http://127.0.0.1:${PORT}/api/project/last?projectId=attic`)).json(); } catch { return null; } })();
const lc = last && last.last;
check('board: a project\'s last conversation (Continue) is named the same way, not "HANDOFF.md hand-off section"', !!lc && lc.sessionId === SG && lc.title === 'Attic shelves', JSON.stringify(last));

console.log(`\n${passed} passed, ${failed} failed`);
board.kill('SIGTERM');
process.exit(failed ? 1 : 0);
