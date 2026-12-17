// A stand-in Claude Code for the Desk's checks (tools/hub-api-test.mjs): in
// a real Ravenry pane it draws Claude Code's screen (its last message, then
// its prompt box with what is typed in it, or a dialog with its options),
// takes keys as the real one does, and logs what it gets, one JSON line
// each. Never run it in a real pane.
//
//   node tools/fake-desk-claude.mjs <state.json> <log.jsonl>
//
// state.json, read once at the start:
//   { "said": "<its last message>", "draft": "<text already typed in its prompt>",
//     "dialog": { "question": "<ends on ?>", "options": ["Yes", "No"] },
//     "run": { "when": "<a regex>", "argv": ["<program>", "<arg>", ...], "env": { ... } },
//     "drain": true }
// `run`: a line submitted that matches `when` makes it run that command from
// its pane, as a Claude would run `ravenry checks` (logged: { "ran": <exit code>, "out": "<its output>" }).
// A list of them: the first whose `when` matches runs.
// The log: { "submitted": "<the prompt's text>" } on Enter at the prompt,
// { "picked": "<label>", "n": <number> } on Enter in the dialog, and
// { "key": "up" | "down" | "backspace" } for those keys, and with `drain` { "ready": true } once its prompt is drawn.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const [STATE, LOG] = process.argv.slice(2);
const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
let typed = st.draft || '';
let dialog = st.dialog ? { question: st.dialog.question, options: st.dialog.options, at: 0 } : null;
const log = (o) => fs.appendFileSync(LOG, JSON.stringify(o) + '\n');
const RULE = '─'.repeat(90);

function draw() {
  let out = '\x1b[2J\x1b[H ▐▛███▜▌   Claude Code\r\n\r\n⏺ ' + st.said + '\r\n\r\n';
  if (dialog) {
    out += ` ${dialog.question}\r\n\r\n`;
    dialog.options.forEach((o, i) => { out += `${i === dialog.at ? ' ❯ ' : '   '}${i + 1}. ${o}\r\n`; });
    out += '\r\n Esc to cancel · Enter to confirm\r\n';
  } else {
    out += `${RULE}\r\n❯ ${typed}\r\n${RULE}\r\n  ? for shortcuts\r\n`;
  }
  process.stdout.write(out);
}

process.stdin.setRawMode(true);
process.stdin.resume();
// `drain`: what was typed into its pane before it started (keys pressed while another program ran there) is not
// taken as typed: input in its first half second is dropped. Its prompt is drawn only once it takes keys, as the real
// one's is (it was drawn at once, and a line the hub typed at that prompt in the half second was dropped unseen), and
// then logged ({ "ready": true }) so a check can wait for it.
const DRAIN_MS = 500;
const since = Date.now();
process.stdin.on('data', (b) => {
  if (st.drain && Date.now() - since < DRAIN_MS) return;
  // A bracketed paste's markers carry nothing here.
  let s = b.toString('utf8').replace(/\x1b\[20[01]~/g, '');
  while (s.length) {
    const m = /^\x1b(?:\[|O)([ABCD])/.exec(s);
    if (m) {
      if (dialog && (m[1] === 'A' || m[1] === 'B')) dialog.at = Math.max(0, Math.min(dialog.options.length - 1, dialog.at + (m[1] === 'B' ? 1 : -1)));
      // Left and Right: its cursor stays at the end of what was typed (Right there does nothing), logged.
      log({ key: { A: 'up', B: 'down', C: 'right', D: 'left' }[m[1]] });
      s = s.slice(m[0].length);
      continue;
    }
    const c = s[0];
    s = s.slice(1);
    if (c === '\r' || c === '\n') {
      if (dialog) { log({ picked: dialog.options[dialog.at], n: dialog.at + 1 }); dialog = null; } else {
        log({ submitted: typed });
        const run = (Array.isArray(st.run) ? st.run : st.run ? [st.run] : []).find((x) => new RegExp(x.when).test(typed));
        // As Claude Code does: the prompt lets the line go at once (drawn empty), then the command runs. Run first,
        // the line stayed in the prompt for the whole command, and the hub's send check pressed Enter again on it.
        typed = '';
        if (run) {
          draw();
          const r = spawnSync(run.argv[0], run.argv.slice(1), { env: { ...process.env, ...(run.env || {}) }, encoding: 'utf8', timeout: 20000 });
          log({ ran: r.status, out: String(r.stdout || '') + String(r.stderr || ''), when: run.when });
        }
      }
    } else if (c === '\x7f' || c === '\b') {
      typed = typed.slice(0, -1);
      log({ key: 'backspace' });
    } else if (c >= ' ' && !dialog) typed += c;
  }
  draw();
});
for (const sig of ['SIGTERM', 'SIGHUP']) process.on(sig, () => process.exit(0));
// Until then its screen is blank, never the screen of what ran there before.
if (st.drain) { process.stdout.write('\x1b[2J\x1b[H'); setTimeout(() => { draw(); log({ ready: true }); }, DRAIN_MS); }
else draw();
