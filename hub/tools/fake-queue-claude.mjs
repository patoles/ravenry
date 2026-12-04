// A stand-in for Claude Code's prompt in a Ravenry pane, for tools/send-busy-test.mjs:
// what it does with a line typed into it while it works. Never a real
// assistant: nothing here calls a model.
//
// Like Claude Code (measured on 2.1.332 in a Ravenry pane):
//   - its prompt box "────\n❯ <words>\n────"; a bracketed paste of several
//     lines or over 800 characters shows as "[Pasted text #1 +N lines]",
//     Backspace takes such a paste out whole;
//   - Enter at rest: the words are a prompt (a `user` record in its
//     transcript), a short turn runs, its reply is recorded;
//   - Enter while it works (a long command running, FAKE_QUEUE_CTL's
//     `busy`, or its own turn): the words are queued (a `queue-operation`
//     enqueue record), the prompt empties, and they are read when the work
//     ends (a `user` record), in the order they came;
//   - the footer says "esc to interrupt" while it works; while messages wait in
//     its queue, its empty prompt shows "Press up to edit queued messages",
//     dim but for the cursor on its first letter.
// Left and Right move its cursor; what is typed or pasted goes in there
// (`""`, Left, a paste: `"[Pasted text #1 +25 lines]"`, 2026-12-04).
// A paste shown as "[Pasted text #N ...]" is kept in its transcript as 2.1.336 keeps it: "\n\n<pasted_content
// id=\"…\">\n<the paste, its tabs as four spaces>\n</pasted_content id=\"…\">\n\n" between the words typed around it
// (server/pasted.mjs); its log's `submit` has the words as they came into its prompt. Its input is read as UTF-8
// across reads (a character split between two reads of a long paste stays whole), as Claude Code reads it.
// And the loss measured on 2026-12-02 (a busy session that kept a pasted
// message in its prompt, its Enter gone): with `loseEnterMs` in the control
// file, an Enter that comes that soon after a paste does nothing; with
// `loseAll`, no Enter does anything.
//
// Env: FAKE_QUEUE_CTL (a JSON file it reads every 100 ms: { busy, loseEnterMs,
// loseAll, status, footer }), FAKE_QUEUE_LOG (JSON lines: submit, queued, read, enter-lost),
// FAKE_QUEUE_TRANSCRIPT, FAKE_QUEUE_SESSION, FAKE_QUEUE_CWD.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { StringDecoder } from 'node:string_decoder';

const CTL = process.env.FAKE_QUEUE_CTL || '';
const LOG = process.env.FAKE_QUEUE_LOG || '';
const TRANSCRIPT = process.env.FAKE_QUEUE_TRANSCRIPT || '';
const SID = process.env.FAKE_QUEUE_SESSION || '';
const CWD = process.env.FAKE_QUEUE_CWD || process.cwd();
const W = Math.max(40, Math.min(process.stdout.columns || 100, 140));
const RULE = '─'.repeat(W);

let ctl = { busy: false, loseEnterMs: 0, loseAll: false };
let parts = []; // the prompt: strings typed, or { ref, text } for a paste shown as a reference
let cur = 0; // the cursor, in parts: Left and Right move it, what is typed or pasted goes in there
const put = (p) => { parts.splice(cur, 0, p); cur++; };
let pastes = 0;
let pasteEndAt = 0;
let turnUntil = 0;
const queue = [];
const said = [];

const log = (o) => { if (LOG) fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n'); };
const rec = (o) => { if (TRANSCRIPT) fs.appendFileSync(TRANSCRIPT, JSON.stringify({ sessionId: SID, cwd: CWD, timestamp: new Date().toISOString(), uuid: crypto.randomUUID(), ...o }) + '\n'); };
const working = () => !!ctl.busy || Date.now() < turnUntil;
const words = () => parts.map((p) => (typeof p === 'string' ? p : p.text)).join('');
// What its transcript keeps: a paste shown as a reference in Claude Code's pasted_content tags.
const PASTE_ID = crypto.randomBytes(2).toString('hex');
const recorded = () => parts.map((p) => (typeof p === 'string' ? p : `\n\n<pasted_content id="${PASTE_ID}">\n${p.text.replace(/\t/g, '    ')}\n</pasted_content id="${PASTE_ID}">\n\n`)).join('');
const shown = () => parts.map((p) => (typeof p === 'string' ? p : p.ref)).join('');

function draw() {
  let out = '\x1b[2J\x1b[H';
  out += 'stand-in claude (queue) for ravenry tests\r\n\r\n';
  for (const l of said.slice(-10)) out += l + '\r\n';
  if (queue.length) out += `\r\n  ${queue.length} queued\r\n`;
  if (working()) out += `\r\n✽ ${ctl.busy ? 'Running a long command' : 'Thinking'}… (esc to interrupt)\r\n`;
  // A status line of its own and its footer as a real screen had them (FAKE_QUEUE_CTL's `status`, `footer`).
  if (ctl.status) out += `\r\n${ctl.status}\r\n`;
  const lines = shown().split('\n');
  // Claude Code's placeholder while messages wait in its queue: dim, the cursor on its first letter.
  if (!parts.length && queue.length) lines[0] = '\x1b[7mP\x1b[27m\x1b[2mress up to edit queued messages\x1b[22m';
  out += `\r\n${RULE}\r\n❯ ${lines[0]}\r\n${lines.slice(1).map((l) => '  ' + l + '\r\n').join('')}${RULE}\r\n`;
  out += ctl.footer ? `  ${ctl.footer}` : `  ⏵⏵ stand-in prompt (ravenry test)${working() ? ' · esc to interrupt' : ''}`;
  process.stdout.write(out);
}

function prompt(kept, text) {
  rec({ type: 'user', message: { role: 'user', content: kept } });
  said.push(`❯ ${text.split('\n')[0].slice(0, 80)}`);
  turnUntil = Date.now() + 400;
  setTimeout(() => {
    rec({ type: 'assistant', message: { role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: `Read: ${text.split('\n')[0].slice(0, 40)}` }], usage: { input_tokens: 1, output_tokens: 1 } } });
    rec({ type: 'system', subtype: 'turn_duration' });
    said.push(`⏺ Read: ${text.split('\n')[0].slice(0, 40)}`);
    draw();
  }, 420);
}

function enter() {
  const text = words().trim();
  if (ctl.loseAll || (ctl.loseEnterMs && Date.now() - pasteEndAt < ctl.loseEnterMs)) { log({ event: 'enter-lost', text }); return; }
  if (!text) return;
  // As Claude Code keeps it: its words trimmed, but a paste's blank line before its tags kept, one line break after.
  const r = recorded();
  const kept = (r.startsWith('\n\n<pasted_content') ? r : r.trimStart()).trimEnd() + (/<\/pasted_content id="\w+">$/.test(r.trimEnd()) ? '\n' : '');
  parts = [];
  cur = 0;
  pastes = 0;
  if (working()) {
    queue.push({ kept, text });
    rec({ type: 'queue-operation', operation: 'enqueue', content: kept });
    log({ event: 'queued', text });
  } else {
    log({ event: 'submit', text });
    prompt(kept, text);
  }
}

// Read the queue when the work ends, one prompt per message, in order.
setInterval(() => {
  let next = ctl;
  try { next = { ...ctl, ...JSON.parse(fs.readFileSync(CTL, 'utf8')) }; } catch { /* none yet */ }
  const was = working();
  ctl = next;
  if (!working() && queue.length) {
    const { kept, text } = queue.shift();
    rec({ type: 'queue-operation', operation: 'dequeue' });
    log({ event: 'read', text });
    prompt(kept, text);
  }
  if (was !== working() || queue.length) draw();
}, 100);

let pasting = null;
process.stdin.setRawMode?.(true);
// Bracketed paste on, as Claude Code asks for it: a paste arrives between \x1b[200~ and \x1b[201~.
process.stdout.write('\x1b[?2004h');
const utf8 = new StringDecoder('utf8');
process.stdin.on('data', (buf) => {
  let s = utf8.write(buf);
  while (s.length) {
    if (pasting != null) {
      // Its end mark may come split between two reads of a long paste: looked for in what came so far.
      pasting += s;
      const end = pasting.indexOf('\x1b[201~');
      if (end < 0) { s = ''; break; }
      s = pasting.slice(end + 6);
      const text = pasting.slice(0, end).replace(/\r\n?/g, '\n');
      pasting = null;
      const n = text.split('\n').length;
      if (n > 2 || text.length > 800) put({ ref: `[Pasted text #${++pastes}${n > 1 ? ` +${n} lines` : ''}]`, text });
      else put(text);
      pasteEndAt = Date.now();
      continue;
    }
    if (s.startsWith('\x1b[200~')) { pasting = ''; s = s.slice(6); continue; }
    const c = s[0];
    s = s.slice(1);
    if (c === '\r' || c === '\n') enter();
    else if (c === '\x7f' || c === '\b') {
      if (cur > 0) {
        const last = parts[cur - 1];
        if (typeof last === 'string' && last.length > 1) parts[cur - 1] = last.slice(0, -1);
        else { parts.splice(cur - 1, 1); cur--; }
      }
      if (!parts.length) pastes = 0;
    } else if (c === '\x15') { parts = []; cur = 0; pastes = 0; } // Ctrl+U
    else if (c === '\x1b') {
      // Left and Right move the cursor (CSI or SS3, as the terminal's cursor key mode sends them); other sequences are dropped.
      const m = /^(\[[0-9;]*|O)([A-Za-z~])/.exec(s);
      if (m) { s = s.slice(m[0].length); if (m[2] === 'D') cur = Math.max(0, cur - 1); else if (m[2] === 'C') cur = Math.min(parts.length, cur + 1); }
    } else if (c >= ' ') put(c);
  }
  draw();
});
for (const sig of ['SIGTERM', 'SIGHUP', 'SIGINT']) process.on(sig, () => process.exit(0));
draw();
