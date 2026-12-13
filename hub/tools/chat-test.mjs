#!/usr/bin/env node
// A session's chat (server/chat.mjs, DESK-010), on small synthetic Claude
// Code transcripts written under .tmp/ (made-up projects, no model, no
// board):
// - a plain exchange; a message that is only a screenshot; words with two
//   screenshots (their marks taken out, the pictures listed);
// - a pick answered by a card line with a note, matched to its checkpoint;
//   the same line with no checkpoint known; the done-when ask; a secret's
//   line (never a value); a pick answered on the board while the session
//   waited, placed at its answer's time;
// - the steps between messages: one item, the tool descriptions, a step
//   note folded in, the commits that succeeded counted (a failed one not),
//   an agent started; the reply only the text after the last tool call;
// - a running turn's live item, with when its turn began (its prompt, a
//   notification's, else the Desk's); a hand-off's earlier item;
// - a reply written while the session still works (its turn ended with a
//   background agent running; or not ended yet): shown before the live
//   item, only the running turn's steps marked running, words leading into
//   a tool call never a reply (tools/fixtures/chat-reply-while-working.jsonl,
//   from a real session);
// - paging backwards across a page boundary, every item once, in order;
//   a transcript that grew read from where the last read stopped; one that
//   was replaced read again;
// - a 20 MB transcript's newest page read in under 200 ms;
// - a pasted picture's bytes, and nothing for a tool's picture or a ref
//   that is not a line's;
// - files sent from the chat (paths into a project's .inbox typed after the
//   words): out of the words, listed with name and size, a picture's bytes
//   by its ref (and only a real picture's); a path elsewhere stays words.
// - the person's own commands and what they gave back: a "! command" with
//   its output, one that failed (its output all under its errors), one with
//   no output, a long one, one still running, the shell's escaped < > &
//   and Claude Code's cwd note; a slash command (/compact, its printed words
//   without the terminal's colours or keys; /model as a system record); a
//   turn the person stopped (Esc, Stop): one stopped item after its steps.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'chat-test-'));
process.env.RAVENRY_HOME = path.join(T, 'mc');
process.env.MC_CLAUDE_PROJECTS = path.join(T, 'claude-projects');
const DIR = path.join(process.env.MC_CLAUDE_PROJECTS, '-work-letter-press');
fs.mkdirSync(DIR, { recursive: true });

const chat = await import('../server/chat.mjs');
const { lineFor } = await import('../server/cardanswer.mjs');
const { ASK_LINE } = await import('../server/checkdrafts.mjs');

let failed = 0;
let passed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (ok) passed++; else failed++; };

// ------------------------------------------------------------ records
let clock = Date.parse('2026-11-20T09:00:00.000Z');
const tick = (s = 5) => new Date((clock += s * 1000)).toISOString();
let n = 0;
const SID = (k) => `aaaaaaaa-0000-4000-8000-${String(k).padStart(12, '0')}`;
const base = (sid) => ({ cwd: '/work/letter-press', sessionId: sid, isSidechain: false });
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const JPG = Buffer.concat([Buffer.from('ffd8ffe000104a464946', 'hex'), Buffer.alloc(64, 7)]);
function mk(sid) {
  const at = () => tick();
  return {
    you: (text, pics = [], ids = []) => ({ ...base(sid), type: 'user', uuid: `u${++n}`, timestamp: at(), message: { role: 'user', content: pics.length ? [{ type: 'text', text }, ...pics.map((p) => ({ type: 'image', source: { type: 'base64', media_type: p.type, data: p.bytes.toString('base64') } }))] : text }, ...(ids.length ? { imagePasteIds: ids } : {}) }),
    said: (text) => ({ ...base(sid), type: 'assistant', uuid: `a${++n}`, timestamp: at(), message: { model: 'claude-opus-5-5', content: [{ type: 'text', text }], usage: { input_tokens: 3, output_tokens: 9 } } }),
    tool: (id, name, input) => ({ ...base(sid), type: 'assistant', uuid: `a${++n}`, timestamp: at(), message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id, name, input }], usage: { input_tokens: 3, output_tokens: 9 } } }),
    result: (id, content = 'ok', isError = false) => ({ ...base(sid), type: 'user', uuid: `r${++n}`, timestamp: at(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] }, toolUseResult: { stdout: typeof content === 'string' ? content : '', stderr: '' } }),
    toolPic: (id) => ({ ...base(sid), type: 'user', uuid: `r${++n}`, timestamp: at(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG.toString('base64') } }] }] } }),
    end: () => ({ ...base(sid), type: 'system', subtype: 'turn_duration', durationMs: 4000, timestamp: at() }),
    note: (text) => ({ ...base(sid), type: 'user', uuid: `t${++n}`, timestamp: at(), message: { role: 'user', content: `<task-notification>\n<task-id>x1</task-id>\n${text}\n</task-notification>` } }),
  };
}
const write = (k, recs) => { const f = path.join(DIR, SID(k) + '.jsonl'); fs.writeFileSync(f, recs.map((r) => JSON.stringify(r)).join('\n') + '\n'); return f; };
const kinds = (items) => items.map((x) => x.kind).join(',');

// ------------------------------------------------------------ a plain exchange
{
  const r = mk(SID(1));
  const f = write(1, [r.you('Make the footer repeat on every page'), r.said('The footer is on every page now.'), r.end()]);
  const p = chat.chatPage(f, { running: false });
  check('a plain exchange: you, then its reply', !!p && kinds(p.items) === 'you,reply' && p.items[0].text === 'Make the footer repeat on every page' && p.items[0].images.length === 0 && p.items[1].text === 'The footer is on every page now.', JSON.stringify(p && p.items));
  check('the start of the transcript: no cursor for older, when it began', !!p && p.before === null && p.began === '2026-11-20T09:00:05.000Z' && p.newest === true, JSON.stringify(p && { before: p.before, began: p.began }));
  check('every item has its time', !!p && p.items.every((x) => !Number.isNaN(Date.parse(x.at))));
}

// ------------------------------------------------------------ a long text pasted (2026-12-04)
// Claude Code (2.1.336) keeps a paste it showed as "[Pasted text #1 +N lines]" in pasted_content tags, a blank line on
// each side: a message that starts with one was taken for one of its own tagged records and never shown.
{
  const r = mk(SID(40));
  const brief = 'Hackathon brief\n\n"Track 1: Collect", the first track.\n    Indented line.\n\nThe end.';
  const tag = (t) => `\n\n<pasted_content id="63c5">\n${t}\n</pasted_content id="63c5">\n`;
  const f = write(40, [
    r.you(tag(brief)), r.said('Read it.'), r.end(),
    r.you(`Intro:${tag('first paste\nline two').replace(/\n$/, '\n\n')}end${tag('second paste\nline two')}`), r.said('Both.'), r.end(),
    r.you(`"${tag('quoted paste\nline two').replace(/\n$/, '\n\n')}"`), r.said('Quoted.'), r.end(),
  ]);
  const p = chat.chatPage(f, { running: false });
  const you = p ? p.items.filter((x) => x.kind === 'you').map((x) => x.text) : [];
  check('a message that is a paste: his message, its words without the tags', you[0] === 'Hackathon brief\n\n"Track 1: Collect", the first track.\nIndented line.\n\nThe end.' && kinds(p.items) === 'you,reply,you,reply,you,reply', JSON.stringify(you));
  check('words typed around two pastes: as typed and pasted, in order', you[1] === 'Intro:first paste\nline twoendsecond paste\nline two', JSON.stringify(you[1]));
  check('a paste between quotes: the quotes kept around its words', you[2] === '"quoted paste\nline two"', JSON.stringify(you[2]));
}

// ------------------------------------------------------------ screenshots
let picFile, picRefs;
{
  const r = mk(SID(2));
  picFile = write(2, [
    r.you('[Image #1]', [{ type: 'image/png', bytes: PNG }], [1]),
    r.said('That is the old footer.'), r.end(),
    r.you('[Image #2] [Image #3] the margins are off here\n\nand here', [{ type: 'image/png', bytes: PNG }, { type: 'image/jpeg', bytes: JPG }], [2, 3]),
    r.tool('t1', 'Read', { file_path: '/work/letter-press/shot.png' }), r.toolPic('t1'),
    r.said('Both margins are fixed.'), r.end(),
  ]);
  const p = chat.chatPage(picFile, { running: false });
  const [a, , b] = p ? p.items : [];
  check('a screenshot-only message: no words, its picture listed', !!a && a.kind === 'you' && a.text === '' && a.images.length === 1 && a.images[0].type === 'image/png' && a.images[0].n === 1 && /^\d+\.1$/.test(a.images[0].ref), JSON.stringify(a));
  check('words and 2 screenshots: the words without their marks, both pictures in order', !!b && b.kind === 'you' && b.text === 'the margins are off here\n\nand here' && b.images.map((x) => `${x.n}:${x.type}`).join('|') === '2:image/png|3:image/jpeg', JSON.stringify(b));
  check('a tool\'s picture is never the person\'s', !!p && p.items.filter((x) => x.kind === 'you').length === 2 && kinds(p.items) === 'you,reply,you,steps,reply', kinds(p ? p.items : []));
  picRefs = { only: a.images[0].ref, second: b.images[1].ref };
  const img = chat.chatImage(picFile, picRefs.only);
  const jpg = chat.chatImage(picFile, picRefs.second);
  check('a pasted picture: its bytes and its type', !!img && img.type === 'image/png' && img.bytes.equals(PNG) && !!jpg && jpg.type === 'image/jpeg' && jpg.bytes.equals(JPG));
  const lines = fs.readFileSync(picFile, 'utf8').split('\n');
  const toolPicOff = Buffer.byteLength(lines.slice(0, 5).join('\n') + '\n');
  const bad = [chat.chatImage(picFile, `${toolPicOff}.0`), chat.chatImage(picFile, `${Number(picRefs.only.split('.')[0]) + 3}.1`), chat.chatImage(picFile, `${picRefs.only.split('.')[0]}.0`), chat.chatImage(picFile, '../../etc/passwd'), chat.chatImage(picFile, '999999999.1')];
  check('no picture for a tool\'s picture, a ref inside a line, a text block, a bad ref or one past the end', bad.every((x) => x === null), JSON.stringify(bad.map((x) => !!x)));
}

// ------------------------------------------------------------ cards
{
  const r = mk(SID(3));
  const pick = { id: 'cpicka2b', kind: 'pick', state: 'answered', title: 'Which footer reads best?', pane: 'pdeskone', variants: [{ label: 'A', path: '/x/a.png', description: 'Small' }, { label: 'B', path: '/x/b.png' }], recommended: 1, nobody_waiting: true, created_at: '2026-11-20T09:01:00.000Z', closed_at: '2026-11-20T09:01:40.000Z', answer: { at: '2026-11-20T09:01:40.000Z', pick: { label: 'B', note: 'but with a bigger page number' } } };
  const secret = { id: 'csecrt23', kind: 'secret', state: 'answered', title: 'The print shop login', pane: 'pdeskone', nobody_waiting: true, answer: { at: '2026-11-20T09:01:50.000Z', delivered: true } };
  const waited = { id: 'cwaitd45', kind: 'ask', state: 'answered', title: 'Ship the letters today?', pane: 'pdeskone', options: ['Yes (recommended)', 'Tomorrow'], created_at: '2026-11-20T09:00:00.000Z', answer: { at: null, choice: 1, option: 'Tomorrow' } };
  const recs = [
    r.you('Show me footers to pick from'),
    r.tool('t1', 'Bash', { command: 'ravenry pick "Which footer reads best?" --variant A=a.png --variant B=b.png --no-wait', description: 'Send the footer pick card' }), r.result('t1', 'cpicka2b'),
    r.said('A pick card is on your board.'), r.end(),
  ];
  // The person answers on the board: Ravenry types the answer's line, later the done-when ask, then a secret's line.
  clock = Date.parse('2026-11-20T09:01:45.000Z');
  recs.push({ ...r.you(lineFor(pick)) }, r.said('Using B with a bigger page number.'), r.end());
  recs.push(r.you(lineFor(secret)), r.said('Logged in.'), r.end());
  recs.push(r.you(ASK_LINE), r.tool('t2', 'Bash', { command: 'ravenry checks --outcome "x" "y"', description: 'Send my done-when' }), r.result('t2', 'sent'), r.said('Drafted.'), r.end());
  // A card the session waited on: answered on the board, no line typed.
  recs.push(r.you('Ask me about shipping'), r.tool('t3', 'Bash', { command: 'ravenry ask "Ship the letters today?" --option Yes --option Tomorrow', description: 'Ask about shipping' }));
  waited.answer.at = tick(20);
  recs.push(r.result('t3', 'Tomorrow'), r.said('Tomorrow then.'), r.end());
  const f = write(3, recs);
  const p = chat.chatPage(f, { running: false, cards: [pick, secret, waited] });
  const cards = p ? p.items.filter((x) => x.kind === 'card') : [];
  const c = cards[0];
  check('a pick answered by a card line: the card, its answer, the note, its checkpoint and pictures\' labels', !!c && c.card === 'pick' && c.answer === 'B' && c.note === 'but with a bigger page number' && c.checkpoint === 'cpicka2b' && c.title === 'Which footer reads best?' && c.from === 'line' && JSON.stringify(c.variants) === JSON.stringify([{ label: 'A', description: 'Small' }, { label: 'B' }]), JSON.stringify(c));
  check('a card line is never a "you" message', !!p && !p.items.some((x) => x.kind === 'you' && /Answer to your card|Draft a done-when|Your secret/.test(x.text)));
  const s = cards[1];
  check('a secret\'s line: ready, its checkpoint, never a value', !!s && s.card === 'secret' && s.answer === 'ready' && s.checkpoint === 'csecrt23' && !JSON.stringify(s).includes('password'), JSON.stringify(s));
  const d = cards[2];
  check('the done-when ask: a card of its own, no answer', !!d && d.card === 'doneWhen' && d.answer === null && d.title === null, JSON.stringify(d));
  const w = cards[3];
  const wi = p ? p.items.indexOf(w) : -1;
  check('a card answered on the board while the session waited: placed at its answer, before the reply', !!w && w.from === 'board' && w.card === 'ask' && w.answer === 'Tomorrow' && w.checkpoint === 'cwaitd45' && p.items[wi - 1].kind === 'steps' && p.items[wi + 1].kind === 'reply' && p.items[wi + 1].text === 'Tomorrow then.', kinds(p ? p.items : []));
  // The recommended mark (picture B): "Recommended B, you took it" on the pick; "Recommended A, you chose B" on the ask
  // whose option said "(recommended)", its words cut.
  check('the mark on an answered pick: Recommended B, you took it', !!c && !!c.recommended && c.recommended.lead === 'Recommended B' && c.recommended.you === 'you took it', JSON.stringify(c && c.recommended));
  check('the mark from an option\'s "(recommended)": Recommended A, you chose B, the option cut', !!w && !!w.recommended && w.recommended.lead === 'Recommended A' && w.recommended.you === 'you chose B' && w.options[0] === 'Yes', JSON.stringify(w && [w.recommended, w.options]));
  check('a card delivered as a line is not shown twice from the store', cards.filter((x) => x.checkpoint === 'cpicka2b').length === 1 && cards.length === 4, JSON.stringify(cards.map((x) => x.checkpoint)));
  const bare = chat.chatPage(f, { running: false });
  const bc = bare && bare.items.find((x) => x.kind === 'card');
  check('the same pick line with no checkpoint known: read from the line alone', !!bc && bc.card === 'pick' && bc.answer === 'B' && bc.note === 'but with a bigger page number' && bc.title === 'Which footer reads best?' && bc.checkpoint === null, JSON.stringify(bc));
  const parse = chat._internal.parseCardLine;
  const dec = parse('Answer to your card "Ship it?": declined. Their reason: not this week');
  const appr = parse('Answer to your card "Run the build": approved; the command exited 0 (its output: ravenry checkpoint cabcdefg --wait)');
  check('a declined card and an approve line read from their words', dec.declined && dec.answer === 'declined' && dec.note === 'not this week' && appr.card === 'approve' && appr.answer === 'approved; the command exited 0' && appr.id === 'cabcdefg', JSON.stringify({ dec, appr }));
}

// ------------------------------------------------------------ a pick answered in words
{
  // On the phone's pick card, words instead of a picture: the card says them, said and not picked (desk-view.js).
  const r = mk(SID(13));
  const said = { id: 'cpickwd1', kind: 'pick', state: 'answered', title: 'Which header reads best?', pane: 'pdeskone', variants: [{ label: 'A', path: '/x/a.png' }, { label: 'B', path: '/x/b.png' }], created_at: '2026-11-20T09:00:00.000Z', answer: { at: null, text: 'Neither: keep the old header, only darker', by: 'phone' } };
  const recs = [r.you('Show me headers'), r.tool('t1', 'Bash', { command: 'ravenry pick "Which header reads best?" --variant A=a.png --variant B=b.png', description: 'Ask which header' })];
  said.answer.at = tick(20);
  recs.push(r.result('t1', 'Neither: keep the old header, only darker'), r.said('Keeping the old one, darker.'), r.end());
  const p = chat.chatPage(write(13, recs), { running: false, cards: [said] });
  const c = p && p.items.find((x) => x.kind === 'card');
  check('a pick answered in words: the words, said, not a label picked', !!c && c.card === 'pick' && c.answer === 'Neither: keep the old header, only darker' && c.said === true && c.note === null && !c.declined, JSON.stringify(c));
}

// ------------------------------------------------------------ steps, notes, commits, agents
{
  const r = mk(SID(4));
  const f = write(4, [
    r.you('Commit the footer and package it'),
    r.said('Let me check the tests first.'),
    r.tool('t1', 'Bash', { command: 'npm test', description: 'Run the tests' }), r.result('t1', 'all passed'),
    r.said('They pass. Committing now.'),
    r.tool('t2', 'Bash', { command: 'git add -A && git commit -q -m "Footer" && git -C ../other commit -m x', description: 'Commit the footer' }), r.result('t2', ''),
    r.tool('t3', 'Bash', { command: 'git commit -m "nothing"', description: 'Commit again' }), r.result('t3', 'nothing to commit', true),
    r.tool('t4', 'Edit', { file_path: '/work/letter-press/src/footer.css', old_string: 'a', new_string: 'b' }), r.result('t4'),
    r.tool('t5', 'Agent', { description: 'Package the letters', prompt: 'Package...' }), r.result('t5', 'started'),
    r.tool('t6', 'mcp__print_shop__send_proof', { id: 3 }), r.result('t6'),
    r.said('The footer is committed.'),
    r.said('**Packaging** runs in the background.'),
    r.end(),
    // A task's notification starts a turn of its own: its steps and reply after.
    r.note('Package the letters finished'),
    r.tool('t7', 'Read', { file_path: '/work/letter-press/out/letters.pdf' }), r.result('t7'),
    r.said('The package is ready.'), r.end(),
  ]);
  const p = chat.chatPage(f, { running: false });
  const st = p && p.items[1];
  check('steps: one item between the message and the reply', !!p && kinds(p.items) === 'you,steps,reply,steps,reply', kinds(p ? p.items : []));
  check('steps: the count, each one\'s line, the last as what', !!st && st.count === 6 && st.what === 'print shop: send proof' && st.lines.filter((x) => !x.note).map((x) => x.text).join('|') === 'Run the tests|Commit the footer|Commit again|Edit footer.css|Agent: Package the letters|print shop: send proof', JSON.stringify(st));
  check('steps: the commits that succeeded (2 in one call), never a failed one', !!st && st.commits === 2, JSON.stringify(st && st.commits));
  check('steps: the agent it started', !!st && st.agents === 1);
  check('a step note: the words between tool calls fold into the steps, as their first sentence', !!st && st.lines.filter((x) => x.note).map((x) => x.text).join('|') === 'Let me check the tests first.|They pass.', JSON.stringify(st && st.lines));
  const rp = p && p.items[2];
  check('the reply: only the text after the last tool call, every block of it, Markdown kept', !!rp && rp.text === 'The footer is committed.\n\n**Packaging** runs in the background.' && rp.cut === false, JSON.stringify(rp));
  check('a task\'s notification is not the person: its turn\'s steps and reply follow', !!p && p.items[3].count === 1 && p.items[3].lines[0].text === 'Read letters.pdf' && p.items[4].text === 'The package is ready.');
  check('no raw command or output in a page', !!p && !JSON.stringify(p).includes('git add -A') && !JSON.stringify(p).includes('all passed') && !JSON.stringify(p).includes('nothing to commit'));
}

// ------------------------------------------------------------ a running turn, a hand-off
{
  const r = mk(SID(5));
  const prev = SID(99);
  const f = write(5, [
    r.you('Read the Hand-off section of BRIEF.md and continue from there.'),
    r.said('Picking up the footer work.'), r.end(),
    r.you('Now the header'),
    r.said('Looking at the header.'),
    r.tool('t1', 'Bash', { command: 'npm run build', description: 'Build the letters with the new header' }),
  ]);
  const p = chat.chatPage(f, { earlierOf: (sid) => (sid === SID(5) ? prev : null) });
  const last = p && p.items[p.items.length - 1];
  check('a hand-off: an earlier item naming the session it came from, never a "you"', !!p && p.items[0].kind === 'earlier' && p.items[0].sessionId === prev && !p.items.some((x) => x.kind === 'you' && /Hand-off/.test(x.text)), JSON.stringify(p && p.items[0]));
  // Its Now line (server/nowline.mjs nowOf): what it wrote this turn first, the tool it runs under it.
  check('a running turn: a live item last, its Now line and the tool it runs', !!last && last.kind === 'live' && last.text === 'Looking at the header.' && last.tool === 'Build the letters with the new header' && !!last.at, JSON.stringify(last));
  check('its steps so far are listed before it', !!p && p.items[p.items.length - 2].kind === 'steps' && p.items[p.items.length - 2].lines.some((x) => x.note && x.text === 'Looking at the header.'));
  const given = chat.chatPage(f, { running: true, live: { text: 'Testing the header', at: '2026-11-20T10:00:00.000Z', tool: 'npm run build' } });
  const gl = given && given.items[given.items.length - 1];
  check('the Desk\'s own Now line, when given, is the live item', !!gl && gl.kind === 'live' && gl.text === 'Testing the header' && gl.tool === 'npm run build');
  const idle = chat.chatPage(f, { running: false });
  check('not running: no live item', !!idle && !idle.items.some((x) => x.kind === 'live'));
  // When its turn began (the phone chat's "working 40 s"): the prompt that started it, from the transcript.
  const asked = p && p.items.filter((x) => x.kind === 'you').pop();
  check('the live item says when its turn began: the person\'s prompt that started it', !!last && !!asked && last.since === asked.at && asked.text === 'Now the header', JSON.stringify({ since: last && last.since, asked: asked && asked.at }));
  check('the live item\'s start is the transcript\'s, not the Desk\'s Now line time', !!gl && gl.since === asked.at, JSON.stringify(gl));
  check('a page says the hub\'s clock, for counting on it', !!p && Number.isFinite(p.now) && Math.abs(p.now - Date.now()) < 5000, String(p && p.now));
  // A turn a task's notification started: since its notification.
  const r2 = mk(SID(55));
  const f2 = write(55, [r2.you('Package it'), r2.said('Packaged.'), r2.end(), r2.note('The upload finished'), r2.tool('t1', 'Bash', { command: 'ls', description: 'List the upload' })]);
  const pn = chat.chatPage(f2, { running: true });
  const ln = pn && pn.items[pn.items.length - 1];
  const noteAt = JSON.parse(fs.readFileSync(f2, 'utf8').trim().split('\n')[3]).timestamp;
  check('a turn a notification started: since the notification', !!ln && ln.kind === 'live' && ln.since === noteAt && ln.tool === 'List the upload', JSON.stringify(ln));
  // Its last turn ended in the transcript but the Desk says it runs (its prompt not written yet): the Desk's start.
  const f3 = write(56, [r2.you('Package it'), r2.said('Packaged.'), r2.end()]);
  const pd = chat.chatPage(f3, { running: true, since: '2026-11-20T11:00:00.000Z', live: { text: 'Reading the brief', at: '2026-11-20T11:00:02.000Z', tool: null } });
  const ld = pd && pd.items[pd.items.length - 1];
  check('a turn not in the transcript yet: the Desk\'s start', !!ld && ld.kind === 'live' && ld.since === '2026-11-20T11:00:00.000Z' && ld.text === 'Reading the brief', JSON.stringify(ld));
}

// ------------------------------------------------------------ a reply written while it still works
// The real case (2026-11-30, "This is the same moment on trace and on chat"): its turn ended with a reply while a
// background agent it started still ran, so the Desk said it works ("Waiting for 1 background agent to finish");
// the chat drew its bubble in place of the reply. tools/fixtures/chat-reply-while-working.jsonl is that turn's
// records from the session's transcript (thinking, long results and the agent's brief cut short).
{
  const FIX = fs.readFileSync(path.join(ROOT, 'tools', 'fixtures', 'chat-reply-while-working.jsonl'), 'utf8').trim().split('\n');
  const fw = path.join(DIR, SID(110) + '.jsonl');
  fs.writeFileSync(fw, FIX.join('\n') + '\n');
  const asked = JSON.parse(FIX[3]).timestamp;
  const WAIT = 'Waiting for 1 background agent to finish';
  const p = chat.chatPage(fw, { running: true, since: asked, live: { text: WAIT, at: null, tool: null, since: asked } });
  const its = p ? p.items : [];
  const reply = its[its.length - 2];
  check('reply while it works: the reply after his words, then the live item', kinds(its) === 'reply,you,steps,reply,live' && /^I'm building A, and an agent is now working/.test(reply.text) && its[its.length - 1].text === WAIT, kinds(its));
  check('reply while it works: its turn ended in the transcript, so nothing is the running turn\'s', !its.some((x) => x.running), JSON.stringify(its.map((x) => [x.kind, !!x.running])));
  // Its bubble's "working N" counts from when it began waiting for the agent it started (the turn's end, 4 s after
  // the agent's start), not from his words before it, even when the Desk still says so (the chat said "working 12
  // min" under a reply written a minute before).
  const ended = JSON.parse(FIX[15]).timestamp;
  check('reply while it works: the bubble counts from the turn\'s end, not his words', JSON.parse(FIX[15]).subtype === 'turn_duration' && its[its.length - 1].since === ended, JSON.stringify({ since: its[its.length - 1].since, ended, asked }));
  const later = new Date(Date.parse(ended) + 60000).toISOString();
  const pl = chat.chatPage(fw, { running: true, since: later, live: { text: WAIT, at: null, tool: null, since: later } });
  check('reply while it works: the Desk\'s start when it is later than the turn\'s end', !!pl && pl.items[pl.items.length - 1].since === later, JSON.stringify(pl && pl.items[pl.items.length - 1]));
  // The Desk's Now line, whatever it says (the reply's first words here): the bubble says the same, never a vaguer line.
  const echo = chat.chatPage(fw, { running: true, since: asked, live: { text: 'I\'m building A, and an agent is now working on both of these.', at: null, tool: null, since: asked } });
  const el = echo && echo.items[echo.items.length - 1];
  check('reply while it works: the bubble says the Desk\'s own Now line', !!el && el.kind === 'live' && el.text === 'I\'m building A, and an agent is now working on both of these.', JSON.stringify(el));
  // The same reply with its turn not ended yet (its stop hooks still at work, a stalled spinner): shown all the
  // same; its steps are the running turn's.
  const fs2 = path.join(DIR, SID(111) + '.jsonl');
  fs.writeFileSync(fs2, FIX.filter((l) => !/"subtype":"(?:turn_duration|stop_hook_summary)"/.test(l) || JSON.parse(l).timestamp < asked).join('\n') + '\n');
  const q = chat.chatPage(fs2, { running: true, since: asked, live: { text: WAIT, at: null, tool: null, since: asked } });
  const qi = q ? q.items : [];
  check('reply in a turn not ended: shown, its steps marked as the running turn\'s', kinds(qi) === 'reply,you,steps,reply,live' && qi[2].running === true && !qi[3].running && /^I'm building A/.test(qi[3].text), JSON.stringify(qi.map((x) => [x.kind, !!x.running])));
  check('reply in a turn not ended: an earlier turn\'s items are never the running turn\'s', !qi[0].running && !qi[1].running);
  check('reply in a turn not ended: the bubble counts from his words that began it', qi[qi.length - 1].since === asked, JSON.stringify(qi[qi.length - 1]));
  // Words that lead into a tool call still to be written (their message's stop_reason is tool_use) are no reply.
  const r = mk(SID(112));
  const lead = (text) => { const x = r.said(text); x.message.stop_reason = 'tool_use'; return x; };
  const recs = [r.you('Fix the bar'), r.tool('t1', 'Bash', { command: 'ls', description: 'List the bar files' }), r.result('t1'), lead('Now the centring.')];
  const fl = write(112, recs);
  const l1 = chat.chatPage(fl, { running: true });
  check('words leading into a step to come: no reply yet, the running steps', !!l1 && kinds(l1.items) === 'you,steps,live' && l1.items[1].running === true, JSON.stringify(l1 && l1.items));
  fs.appendFileSync(fl, JSON.stringify(r.tool('t2', 'Bash', { command: 'node bar.mjs', description: 'Measure the bar' })) + '\n');
  const l2 = chat.chatPage(fl, { running: true });
  check('then its tool call: those words are a note in its steps', !!l2 && kinds(l2.items) === 'you,steps,live' && l2.items[1].lines.some((x) => x.note && x.text === 'Now the centring.'), JSON.stringify(l2 && l2.items[1]));
  const l3 = chat.chatPage(fl, { running: false });
  check('not running: no step is marked running', !!l3 && !l3.items.some((x) => x.running));
}

// ------------------------------------------------------------ paging
{
  const r = mk(SID(6));
  const recs = [];
  for (let i = 1; i <= 30; i++) {
    recs.push(r.you(`Letter ${i}`), r.tool(`t${i}`, 'Write', { file_path: `/work/letter-press/letter-${i}.md`, content: 'x'.repeat(40000) }), r.result(`t${i}`), r.said(`Letter ${i} is written.`), r.end());
  }
  const f = write(6, recs);
  chat._reset();
  const pages = [];
  let cur = null;
  for (let i = 0; i < 20; i++) {
    const p = chat.chatPage(f, { before: cur, limit: 10, running: false });
    if (!p) break;
    pages.push(p);
    cur = p.before;
    if (!cur) break;
  }
  const all = pages.slice().reverse().flatMap((p) => p.items);
  const whole = (() => { chat._reset(); return chat.chatPage(f, { limit: 200, running: false }); })();
  check('paging: newest first, each page whole exchanges of at least the limit', pages.length === 8 && pages.slice(0, -1).every((p) => p.items.length >= 10 && p.items[0].kind === 'you') && pages[pages.length - 1].before === null, pages.map((p) => `${p.items.length}:${p.before}`).join(' '));
  check('paging: every item once and in order across the page boundaries', all.length === 90 && JSON.stringify(all) === JSON.stringify(whole.items) && all.filter((x) => x.kind === 'you').map((x) => x.text).join(',') === Array.from({ length: 30 }, (_, i) => `Letter ${i + 1}`).join(','), `${all.length} vs ${whole && whole.items.length}`);
  check('paging: the newest page read only its end of the file', (() => { chat._reset(); chat.chatPage(f, { limit: 10, running: false }); const s = chat._internal.files.get(f); return s.from > fs.statSync(f).size / 2; })());
  check('paging: a cursor that is not one is refused', chat.chatPage(f, { before: 'abc' }) === null && chat.chatPage(f, { before: String(fs.statSync(f).size + 10) }) === null);
  // Grown: only the new lines are read.
  const s0 = chat._internal.files.get(f);
  const from0 = s0.from;
  fs.appendFileSync(f, [r.you('Letter 31'), r.said('Letter 31 is written.'), r.end()].map((x) => JSON.stringify(x)).join('\n') + '\n');
  const g = chat.chatPage(f, { limit: 2, running: false });
  const s1 = chat._internal.files.get(f);
  check('grown: the new exchange on the newest page, read from where the last read stopped', !!g && g.items[0].text === 'Letter 31' && kinds(g.items).startsWith('you,reply') && s1 === s0 && s1.from === from0 && s1.end === fs.statSync(f).size, JSON.stringify(g && g.items.map((x) => x.text)));
  check('grown: an older cursor still reads the same page', JSON.stringify(chat.chatPage(f, { before: pages[0].before, limit: 10, running: false }).items) === JSON.stringify(pages[1].items));
  // Replaced by a shorter file: read again.
  write(6, [r.you('A fresh start'), r.said('Fresh.'), r.end()]);
  const rw = chat.chatPage(f, { running: false });
  check('replaced: read again from scratch', !!rw && kinds(rw.items) === 'you,reply' && rw.items[0].text === 'A fresh start');
}

// ------------------------------------------------------------ 20 MB
{
  const r = mk(SID(7));
  const f = path.join(DIR, SID(7) + '.jsonl');
  const fd = fs.openSync(f, 'w');
  const big = 'A'.repeat(60 * 1024);
  let size = 0, i = 0;
  while (size < 20 * 1024 * 1024) {
    i++;
    const lines = [r.you(`Page ${i}`), r.tool(`t${i}a`, 'Read', { file_path: `/work/letter-press/p${i}.txt` }), r.result(`t${i}a`, big), r.tool(`t${i}b`, 'Bash', { command: 'git commit -qm x', description: `Commit page ${i}` }), r.result(`t${i}b`, ''), r.said(`Page ${i} is set.`), r.end()].map((x) => JSON.stringify(x)).join('\n') + '\n';
    fs.writeSync(fd, lines);
    size += Buffer.byteLength(lines);
  }
  fs.closeSync(fd);
  chat._reset();
  // Cold: nothing cached, and whether its turn runs read from the transcript too.
  const t0 = performance.now();
  const p = chat.chatPage(f);
  const ms = performance.now() - t0;
  console.log(`MEASURE  20 MB transcript (${(size / 1048576).toFixed(1)} MB, ${i} exchanges): newest page of ${p && p.items.length} items in ${ms.toFixed(1)} ms`);
  check('a 20 MB transcript: its newest page in under 200 ms', !!p && ms < 200 && p.items[p.items.length - 1].text === `Page ${i} is set.` && p.items.filter((x) => x.kind === 'steps').every((x) => x.commits === 1), `${ms.toFixed(1)} ms`);
  const t1 = performance.now();
  chat.chatPage(f, { running: false });
  const ms2 = performance.now() - t1;
  console.log(`MEASURE  the same page again (cached): ${ms2.toFixed(2)} ms`);
  check('read again unchanged: from the cache', ms2 < 20, `${ms2.toFixed(2)} ms`);
  const t2 = performance.now();
  let cur = p.before, pages = 1;
  while (cur) { const q = chat.chatPage(f, { before: cur, limit: 200, running: false }); cur = q.before; pages++; }
  console.log(`MEASURE  the whole 20 MB paged back in ${pages} pages: ${(performance.now() - t2).toFixed(0)} ms`);
}

// ------------------------------------------------------------ files sent from the chat (the phone's photo button)
{
  // The hub types the words, then each saved path, a backslash before a space (server/index.mjs withPaths).
  const inbox = path.join(T, 'My Projects', 'letter-press', '.inbox');
  fs.mkdirSync(inbox, { recursive: true });
  const shot = path.join(inbox, 'IMG-0412.png'), doc = path.join(inbox, 'notes.pdf'), fake = path.join(inbox, 'not-a-picture.png');
  fs.writeFileSync(shot, PNG); fs.writeFileSync(doc, Buffer.alloc(2048, 1)); fs.writeFileSync(fake, 'just words');
  const esc = (p) => p.replace(/([\s'"\\()&;|<>$`])/g, '\\$1');
  const r = mk(SID(8));
  const f = write(8, [r.you(`The title runs off the edge, see the screenshot ${esc(shot)} ${esc(doc)}`), r.said('I see it.'), r.end(), r.you(esc(fake)), r.said('That is text.'), r.end(), r.you('Keep /work/letter-press/notes/x.png as it is'), r.said('Kept.'), r.end()]);
  const p = chat.chatPage(f, { running: false });
  const [a, , b, , c] = p ? p.items : [];
  check('sent files: the words without the paths, each file listed with its name and size', !!a && a.text === 'The title runs off the edge, see the screenshot' && a.files.length === 2 && a.files[0].name === 'IMG-0412.png' && a.files[0].size === PNG.length && a.files[0].type === 'image/png' && !!a.files[0].ref && a.files[1].name === 'notes.pdf' && a.files[1].size === 2048 && a.files[1].type === null && a.files[1].ref === null, JSON.stringify(a));
  const pic = a && chat.chatImage(f, a.files[0].ref);
  check('sent files: a picture\'s bytes by its ref, as the file is', !!pic && pic.type === 'image/png' && pic.bytes.equals(PNG));
  check('sent files: a file that is not a picture by its first bytes is never served as one', !!b && b.text === '' && b.files.length === 1 && !!b.files[0].ref && chat.chatImage(f, b.files[0].ref) === null, JSON.stringify(b));
  check('sent files: a path outside an .inbox stays in the words', !!c && c.text === 'Keep /work/letter-press/notes/x.png as it is' && c.files.length === 0, JSON.stringify(c));
  check('sent files: a ref past the message\'s files, or of no message, is nothing', !!a && chat.chatImage(f, a.files[0].ref.replace(/f0$/, 'f5')) === null && chat.chatImage(f, '0.f0') !== null && chat.chatImage(f, `${Number(a.files[0].ref.split('.')[0]) + 1}.f0`) === null);
}

// ------------------------------------------------------------ a command he ran, an update cut short, a card asked
{
  // His "! command" (typed at its prompt, or sent from the Desk or the phone): his words in their place, never the output.
  const r = mk(SID(21));
  const bash = (text) => ({ ...base(SID(21)), type: 'user', uuid: `b${++n}`, timestamp: tick(), message: { role: 'user', content: text } });
  // Claude Code's update while it works (a thinking block it shows as words), with or without words after it.
  const upd = (text, stop = 'tool_use') => ({ ...base(SID(21)), type: 'assistant', uuid: `a${++n}`, timestamp: tick(), thinkingDisplay: 'updates', message: { model: 'claude-opus-5-5', stop_reason: stop, content: [{ type: 'thinking', thinking: text, signature: 'x' }] } });
  const hidden = () => ({ ...base(SID(21)), type: 'assistant', uuid: `a${++n}`, timestamp: tick(), thinkingDisplay: 'updates', message: { model: 'claude-opus-5-5', stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 'x' }] } });
  const ask = { id: 'caskopt1', kind: 'ask', state: 'answered', title: 'Turn the integrity check off?', pane: 'pdeskone', options: ['Yes, do it (recommended)', 'Only the integrity check', 'Leave it'], created_at: '2026-11-20T09:00:00.000Z', answer: { at: null, choice: 0, option: 'Yes, do it (recommended)', by: 'phone' } };
  const pick = { id: 'cpickopt', kind: 'pick', state: 'answered', title: 'Which landing reads best?', pane: 'pdeskone', variants: [{ label: 'A', path: '/x/a.png', description: 'Direct' }, { label: 'B', path: '/x/b.png', description: 'Warm' }], created_at: '2026-11-20T09:00:00.000Z', answer: { at: null, pick: { label: 'B' } } };
  const recs = [
    r.you('Check why the review failed'),
    upd('The review failed again, so I am looking at the firewall log next.'),
    r.tool('t1', 'Bash', { command: 'ravenry ask "Turn the integrity check off?"', description: 'Ask about the integrity check' }),
  ];
  ask.answer.at = tick(10);
  recs.push(r.result('t1', 'Yes, do it (recommended)'), r.said('Run this line yourself: ! cf zones settings edit browser_check off'), r.end());
  recs.push(bash("<bash-input>cf zones settings edit browser_check -z example.com --body '{\"value\":\"off\"}'</bash-input>"), bash('<bash-stdout>{"value":"off"}</bash-stdout><bash-stderr></bash-stderr>'));
  recs.push(r.tool('t2', 'Bash', { command: 'curl -s example.com', description: 'Check the page' }), r.result('t2', '200'), r.said('The change worked.'), r.end());
  // His next message came in while it wrote its reply: the reply was cut, only its update stayed.
  recs.push(r.you('The chat order is wrong'), hidden(), r.tool('t3', 'Bash', { command: 'ls', description: 'Look' }), r.result('t3', ''), hidden(), upd('The Mac reads the chat in the right order; I am handing both bugs to an agent.', null));
  recs.push(r.you('I mean on the phone'), r.tool('t4', 'Agent', { description: 'Fix the phone chat', prompt: 'x' }), r.result('t4', 'launched'), r.said('Got it, the phone.'), r.end());
  recs.push(r.you('Pick a landing'), r.tool('t5', 'Bash', { command: 'ravenry pick "Which landing reads best?"', description: 'Send the landing pick' }));
  pick.answer.at = tick(10);
  recs.push(r.result('t5', 'B'), upd('B it is; I am writing it now.'), r.said('Using B.'), r.end());
  const p = chat.chatPage(write(21, recs), { running: false, cards: [ask, pick] });
  const items = p ? p.items : [];
  const shell = items.find((x) => x.kind === 'you' && x.shell);
  check('his "! command": his words, as typed, in their place (after the reply that gave it, before its steps)', !!shell && shell.text === "! cf zones settings edit browser_check -z example.com --body '{\"value\":\"off\"}'" && items[items.indexOf(shell) - 1].kind === 'reply' && items[items.indexOf(shell) + 1].kind === 'steps' && !items.some((x) => /bash-stdout|"value":"off"\}$/.test(x.text || '')), kinds(items));
  const cutReply = items.find((x) => x.kind === 'reply' && /^The Mac reads/.test(x.text));
  const ci = items.indexOf(cutReply);
  check('a reply cut short by his next message: its update shows as the reply, between his two messages', !!cutReply && items[ci - 1].kind === 'steps' && items[ci + 1].kind === 'you' && items[ci + 1].text === 'I mean on the phone', kinds(items));
  check('an update before a step is a step note, never a reply', !items.some((x) => x.kind === 'reply' && /^The review failed again/.test(x.text)) && items.some((x) => x.kind === 'steps' && x.lines.some((l) => l.note && /^The review failed again/.test(l.text))), kinds(items));
  const used = items.find((x) => x.kind === 'reply' && /Using B/.test(x.text));
  check('an update after its last step with words after it: the words alone are the reply', !!used && used.text === 'Using B.', JSON.stringify(used));
  const a = items.find((x) => x.kind === 'card' && x.checkpoint === 'caskopt1');
  // An option that said "(recommended)" is the mark (picture B): the words cut, "Recommended A, you took it".
  check('an ask card in the chat: its question, its options and the one chosen', !!a && a.title === 'Turn the integrity check off?' && JSON.stringify(a.options) === JSON.stringify(['Yes, do it', 'Only the integrity check', 'Leave it']) && a.chosen === 0 && a.answer === 'Yes, do it' && a.recommended && a.recommended.you === 'you took it', JSON.stringify(a));
  const k = items.find((x) => x.kind === 'card' && x.checkpoint === 'cpickopt');
  check('a pick card in the chat: its variants and the one picked', !!k && k.chosen === 1 && k.variants.length === 2 && k.variants[1].description === 'Warm' && k.answer === 'B', JSON.stringify(k));
  check('the turn order holds: his messages, cards and replies in time order', items.every((x, i) => i === 0 || !x.at || !items[i - 1].at || Date.parse(items[i - 1].at) <= Date.parse(x.at)), items.map((x) => `${x.kind}@${x.at}`).join(' '));
}

// ------------------------------------------------------------ an approve answered while it waited
{
  const r = mk(SID(22));
  const ap = { id: 'capprov1', kind: 'approve', state: 'answered', title: 'Run kill 29441', command: 'kill 29441', why: 'The old dev server uses four cores', pane: 'pdeskone', created_at: '2026-11-20T09:00:00.000Z', answer: { at: null, approved: true, by: 'phone' } };
  const recs = [r.you('Stop the old server'), r.tool('t1', 'Bash', { command: 'ravenry approve "kill 29441"', description: 'Ask to stop it' })];
  ap.answer.at = tick(10);
  recs.push(r.result('t1', 'approved'), r.said('Stopped.'), r.end());
  const p = chat.chatPage(write(22, recs), { running: false, cards: [ap] });
  const c = p && p.items.find((x) => x.kind === 'card');
  check('an approve card in the chat: why it asked, its command, approved', !!c && c.card === 'approve' && c.why === ap.why && c.command === 'kill 29441' && c.answer === 'approved' && !c.options, JSON.stringify(c));
}

// ------------------------------------------------------------ his commands and what they gave back
{
  const sid = SID(23);
  const r = mk(sid);
  const u = (content, extra = {}) => ({ ...base(sid), type: 'user', uuid: `b${++n}`, timestamp: tick(), message: { role: 'user', content }, ...extra });
  const sys = (content) => ({ ...base(sid), type: 'system', subtype: 'local_command', content, level: 'info', isMeta: false, timestamp: tick() });
  const cmd = (name, args = '') => `<command-name>${name}</command-name>\n            <command-message>${name.slice(1)}</command-message>\n            <command-args>${args}</command-args>`;
  const long = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n');
  const recs = [
    r.you('Set the shop up'), r.said('Done.'), r.end(),
    u('<bash-input>echo hi</bash-input>'), u('<bash-stdout>hi</bash-stdout><bash-stderr></bash-stderr>'),
    u('<bash-input>ls /nowhere</bash-input>'), u('<bash-stdout></bash-stdout><bash-stderr>ls: /nowhere: No such file or directory\n</bash-stderr>'),
    u('<bash-input>true</bash-input>'), u('<bash-stdout>(Bash completed with no output)</bash-stdout><bash-stderr></bash-stderr>'),
    u('<bash-input>seq 1 30</bash-input>'), u(`<bash-stdout>${long}</bash-stdout><bash-stderr></bash-stderr>`),
    u('<bash-input>cd site && git push</bash-input>'), u('<bash-stdout>   e166373..b6b81a2  main -&gt; main</bash-stdout><bash-stderr>\nShell cwd was reset to /work/letter-press</bash-stderr>'),
    u('<bash-input>make</bash-input>'), u('<bash-stdout></bash-stdout><bash-stderr>make: *** No targets.  Stop.\nExit code 2</bash-stderr>'),
    u('<local-command-caveat>The command below was run directly in Claude Code.</local-command-caveat>', { isMeta: true }),
    u(cmd('/compact')), u('<local-command-stdout>\u001b[2mCompacted (ctrl+o to see full summary)\u001b[22m</local-command-stdout>'),
    sys(cmd('/model', 'haiku')), sys('<local-command-stdout>Set model to Haiku 5.5</local-command-stdout>'),
    r.you('Rebuild the whole site'), r.tool('t1', 'Bash', { command: 'npm run build', description: 'Build the site' }), u('[Request interrupted by user for tool use]'),
    r.you('Run the tests instead'), r.said('All 12 pass.'), r.end(),
    u('<bash-input>sleep 30; echo late</bash-input>'),
  ];
  const f = write(23, recs);
  const p = chat.chatPage(f, { running: false });
  const items = p ? p.items : [];
  const mine = (text) => items.find((x) => x.kind === 'you' && x.text === text);
  const hi = mine('! echo hi'), no = mine('! ls /nowhere'), quiet = mine('! true'), lng = mine('! seq 1 30'), push = mine('! cd site && git push'), mk2 = mine('! make');
  check('a "! command" with output: his words, then what it printed, ok', !!hi && hi.shell && hi.run && hi.run.state === 'ok' && hi.run.out === 'hi' && hi.run.err === '' && hi.run.lines === 1 && hi.run.code === null, JSON.stringify(hi));
  check('one that failed: its errors, failed (no code kept)', !!no && no.run.state === 'failed' && no.run.out === '' && no.run.err === 'ls: /nowhere: No such file or directory' && no.run.lines === 1, JSON.stringify(no));
  check('one with no output: ok and nothing printed', !!quiet && quiet.run.state === 'ok' && quiet.run.out === '' && quiet.run.err === '' && quiet.run.lines === 0, JSON.stringify(quiet));
  check('a long output: all of it, its line count', !!lng && lng.run.state === 'ok' && lng.run.lines === 30 && lng.run.out === long && !lng.run.cut, JSON.stringify(lng && lng.run.lines));
  check('the shell\'s escaped < > & read back, Claude Code\'s cwd note left out', !!push && push.run.out === '   e166373..b6b81a2  main -> main' && push.run.err === '' && push.run.state === 'ok', JSON.stringify(push));
  check('an "Exit code N" at the end of its errors: failed with that code', !!mk2 && mk2.run.state === 'failed' && mk2.run.code === 2 && mk2.run.err === 'make: *** No targets.  Stop.', JSON.stringify(mk2));
  const cp = mine('/compact'), md = mine('/model haiku');
  check('a slash command: his words, then what Claude Code printed, its colours and keys out', !!cp && cp.slash && !cp.shell && cp.run && cp.run.state === 'ok' && cp.run.out === 'Compacted', JSON.stringify(cp));
  check('a slash command kept as a system record: the same', !!md && md.slash && md.run && md.run.out === 'Set model to Haiku 5.5', JSON.stringify(md));
  check('the caveat Claude Code writes before a slash command is not his', !items.some((x) => /caveat|run directly/.test(x.text || '')), kinds(items));
  const st = items.findIndex((x) => x.kind === 'stopped');
  check('a turn he stopped: one stopped item, after its steps, before his next words', st > 0 && items[st - 1].kind === 'steps' && items[st + 1].kind === 'you' && items[st + 1].text === 'Run the tests instead' && items.filter((x) => x.kind === 'stopped').length === 1, kinds(items));
  const late = items[items.length - 1];
  check('a command with nothing after it yet: running', late.kind === 'you' && late.text === '! sleep 30; echo late' && late.run && late.run.state === 'running', JSON.stringify(late));
  check('every command once, in time order, no output as words', items.filter((x) => x.shell).length === 7 && items.filter((x) => x.slash).length === 2 && !items.some((x) => /bash-|local-command|command-name/.test(x.text || '')), kinds(items));
  // Its output comes: the same page read again has it, done.
  fs.appendFileSync(f, JSON.stringify(u('<bash-stdout>late</bash-stdout><bash-stderr></bash-stderr>')) + '\n');
  const p2 = chat.chatPage(f, { running: false });
  const late2 = p2 && p2.items[p2.items.length - 1];
  check('its output written: the running command done, under it', !!late2 && late2.text === '! sleep 30; echo late' && late2.run.state === 'ok' && late2.run.out === 'late', JSON.stringify(late2));
  // A huge output: cut at OUT_MAX, its lines all counted.
  const huge = Array.from({ length: 20000 }, (_, i) => `row ${i}`).join('\n');
  const g = chat.runOf(huge, '');
  check('an output past OUT_MAX: cut, its whole line count kept', g.cut === true && g.out.length === chat.OUT_MAX && g.lines === 20000, JSON.stringify({ cut: g.cut, len: g.out.length, lines: g.lines }));
}

// ------------------------------------------------------------ what Ravenry sent for him (2026-12-13)
// A plan's start and his answer at a stop-and-ask, as the hub typed them: his words (or what he did) as the bubble, the
// whole text folded under "Sent by Ravenry"; the answer as it was typed before today (with the plan's rules, as his
// chat showed it) read the same; a line the hub typed on its own (the checker's) said as Ravenry's; his own words his.
{
  const planrun = await import('../server/planrun.mjs');
  const sentby = await import('../server/sentby.mjs');
  const ANS = 'I drive your logged-in Chrome with claude-in-chrome (your screen, your accounts, sound muted)';
  const start = planrun.startPrompt({ folder: '/work/letter-press' }, '/work/letter-press/BRIEF.md', 'Competitors and feasibility');
  const old = `You stopped to ask at step 1 of "Competitors and feasibility". My answer: "${ANS}". It is written under the step in BRIEF.md. Carry on with the plan from that step. ${planrun.runRules()}`;
  const now = `At step 2 of "Competitors and feasibility" you asked; my answer: "Use the headless one". Carry on from that step.`;
  const page = 'Look at the page "Tracker" and tick the rows that are done, then tell me in one line.';
  sentby.record(page, { what: 'page' });
  const r = mk(SID(60));
  const f = write(60, [
    r.you(start), r.said('Step 1 needs you.'), r.end(),
    r.you(old), r.said('Carrying on.'), r.end(),
    r.you(now), r.said('Done.'), r.end(),
    r.you('Commit your work; the checker checks commits.'), r.said('Committed.'), r.end(),
    r.you(page), r.said('Ticked 3.'), r.end(),
    r.you('Thanks, that reads well'), r.said('Good.'), r.end(),
  ]);
  const p = chat.chatPage(f, { running: false });
  const you = p ? p.items.filter((x) => x.kind === 'you') : [];
  const [a, b, c, d, e, g] = you;
  check('a plan\'s start: "Started the plan" as the bubble, the whole start folded', !!a && a.text === 'Started the plan “Competitors and feasibility”' && a.sent && a.sent.full === start && a.sent.what === 'planStart' && !a.sent.auto, JSON.stringify(a));
  check('his answer as typed before today (with the rules): his answer alone, the whole text folded', !!b && b.text === ANS && b.sent && b.sent.full === old && b.sent.what === 'planAnswer', JSON.stringify(b && { text: b.text, sent: b.sent && b.sent.what }));
  check('his answer as typed now: his answer alone', !!c && c.text === 'Use the headless one' && c.sent && c.sent.full === now);
  check('the checker\'s own line: said as Ravenry\'s (auto)', !!d && d.sent && d.sent.auto === true && d.text === 'Asked it to commit its work for the checker', JSON.stringify(d));
  check('a text the hub wrote down with no form: its start, folded', !!e && e.sent && e.sent.what === 'page' && e.sent.full === page, JSON.stringify(e));
  check('his own words: no sent mark', !!g && g.text === 'Thanks, that reads well' && !g.sent);
  check('each one is still a turn of its own, with its reply', !!p && kinds(p.items) === 'you,reply,you,reply,you,reply,you,reply,you,reply,you,reply', kinds(p ? p.items : []));
}

check('only Claude Code transcripts under the projects folder are chats', chat.isClaudeTranscript(picFile) && !chat.isClaudeTranscript('/tmp/rollout.jsonl') && !chat.isClaudeTranscript(path.join(DIR, '..', '..', 'x.jsonl')));

console.log(failed ? `\n${failed} failed, ${passed} passed  (scratch: ${T})` : `\nall ${passed} passed  (scratch: ${T})`);
process.exit(failed ? 1 : 0);
