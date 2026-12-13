// --screen desk, a session's chat (SelfTestDeskChat.swift, DESK-010): chord-lab's
// conversation before its current turn, written into its Claude Code transcript
// ahead of the demo's own last turn (which stays its last: the Desk's You asked,
// Now and context read the same). Made-up words, made-up pictures.
//
// Two days of exchanges, enough for several pages of the hub's chat
// (hub/server/chat.mjs, 40 items a page): the person's messages, the work
// between (tool calls with one-line descriptions, two commits, an agent), the
// replies in Markdown; yesterday a pasted screenshot with words and one with
// none, a pick sent and answered on its card with a note (the line Ravenry
// types, server/cardanswer.mjs); today a few short exchanges. Between day one
// and yesterday, Claude Code compacted it at rest (hub/server/compaction.mjs).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** A PNG of `w` x `h` painted by `paint(x, y)` -> [r, g, b]. */
export function png(w, h, paint) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    for (let x = 0; x < w; x++) { const [r, g, b] = paint(x, y); raw[row + 1 + x * 3] = r; raw[row + 2 + x * 3] = g; raw[row + 3 + x * 3] = b; }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const inRect = (x, y, x0, y0, w, h) => x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;
/**
 * A made-up screenshot of the detector's window: a dark window, a title bar, six string meters, one jumping.
 * `w` x `h`: drawn that big (640 x 400 stretched), as a very large screenshot is (the one after the change,
 * 3520 x 4600: SelfTestDeskChat.swift reads it as a thumbnail's copy and whole when shown larger).
 */
function meterShot(jumping, w = 640, h = 400) {
  return png(w, h, (X, Y) => {
    const x = Math.floor((X * 640) / w), y = Math.floor((Y * 400) / h);
    if (y < 28) return inRect(x, y, 14, 9, 10, 10) ? [236, 95, 88] : inRect(x, y, 30, 9, 10, 10) ? [245, 190, 80] : inRect(x, y, 46, 9, 10, 10) ? [98, 197, 84] : [44, 46, 52];
    if (inRect(x, y, 24, 48, 200, 18)) return [205, 208, 214];
    for (let i = 0; i < 6; i++) {
      const top = 92 + i * 46;
      if (inRect(x, y, 24, top, 592, 26)) {
        const level = [0.42, 0.55, 0.61, 0.48, 0.66, 0.52][i] + (jumping && i === 0 ? 0.36 * Math.sin(x / 9) : 0);
        const on = x < 24 + 592 * Math.max(0.05, Math.min(1, level));
        return on ? (jumping && i === 0 ? [255, 149, 0] : [10, 132, 255]) : [52, 55, 62];
      }
    }
    return [30, 31, 36];
  });
}

/** A made-up picture of a readout: the chord name large, its notes small. */
export function readoutShot(variant) {
  return png(360, 240, (x, y) => {
    if (variant === 'A' && inRect(x, y, 60, 50, 240, 100)) return [240, 240, 244];
    if (variant === 'B' && inRect(x, y, 40, 70, 120, 60)) return [240, 240, 244];
    if (variant === 'B' && inRect(x, y, 190, 70, 120, 60)) return [10, 132, 255];
    if (inRect(x, y, 60, 175, 240, 14)) return [140, 144, 152];
    return [28, 29, 34];
  });
}

/**
 * chord-lab's transcript, its history put ahead of what the demo wrote: `file` is the transcript,
 * `sid` its session, `cwd` its folder. Returns what the self-test names.
 */
export function deskChatHistory({ file, sid, cwd }) {
  const last = fs.readFileSync(file, 'utf8');
  const MIN = 60000;
  const start = Date.now() - (2 * 24 * 60 + 3 * 60) * MIN;
  let clock = start;
  const at = (min = 0.4) => new Date((clock += min * MIN)).toISOString();
  const end = Date.now() - 25 * MIN;
  let n = 0;
  const base = () => ({ cwd, sessionId: sid, isSidechain: false, uuid: `chat-${++n}` });
  const recs = [];
  const you = (text, pics = []) => recs.push({ ...base(), type: 'user', timestamp: at(), message: { role: 'user', content: pics.length ? [{ type: 'text', text }, ...pics.map((p) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: p.toString('base64') } }))] : text }, ...(pics.length ? { imagePasteIds: pics.map((_, i) => i + 1) } : {}) });
  const tool = (name, input, result = 'ok', failed = false) => {
    const id = `toolu_chat_${++n}`;
    recs.push({ ...base(), type: 'assistant', timestamp: at(), message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id, name, input }], usage: { input_tokens: 4, output_tokens: 20 } } });
    recs.push({ ...base(), type: 'user', timestamp: at(0.2), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: result, is_error: failed }] }, toolUseResult: { stdout: result, stderr: '' } });
  };
  const said = (text) => recs.push({ ...base(), type: 'assistant', timestamp: at(), message: { model: 'claude-opus-5-5', content: [{ type: 'text', text }], usage: { input_tokens: 4, cache_read_input_tokens: 200000, output_tokens: 300 } } });
  const done = () => recs.push({ ...base(), type: 'system', subtype: 'turn_duration', durationMs: 60000, timestamp: at(0.1) });
  const bash = (description, command, result = 'ok') => tool('Bash', { command, description }, result);

  // Day one: the detector from nothing.
  you('Start a chord detector: name the chord a guitar plays, from the microphone.');
  tool('Read', { file_path: path.join(cwd, 'BRIEF.md') });
  bash('Look at the project folder', 'ls -la');
  tool('Write', { file_path: path.join(cwd, 'src', 'input.js'), content: '// input' });
  bash('Run the first test', 'npm test');
  bash('Commit the microphone input', 'git add -A && git commit -m "Microphone input"', '[main 1a2b3c4] Microphone input');
  said('**The microphone input works.** It reads 2048 samples at a time and hands them to the detector, which is still empty.\n\nNext I will find the six strings\' pitches in each block:\n\n1. A pitch per string from the spectrum.\n2. The notes they make, as a set.\n3. The chord those notes name.\n\nSay if you want it to listen to a file first, rather than the microphone.');
  done();
  clock += 18 * MIN;

  const rounds = [
    ['Listen to the microphone, not a file.', ['Read the input code', 'Find the spectrum code'], 'It listens to the microphone now. The levels come in about 40 times a second.'],
    ['How do you tell two strings with the same note apart?', ['Search for pitch helpers'], 'I don\'t need to: the chord is named from the set of notes, so a doubled note counts once. An E major chord has three E\'s and still reads as **E, G#, B**.'],
    ['Try the open E chord recording.', ['Play the recording through the detector', 'Read the notes it found'], 'It reads **E major** from the open E recording, all six strings.'],
    ['And A minor?', ['Play the A minor recording'], 'A minor comes out as **A minor** too. The low E string is muted in that recording, as it should be.'],
    ['What about a barre chord, F major on the first fret?', ['Play the F major recording', 'Compare its notes with the open shape'], 'F major reads as **F major**. The barre makes the high strings quieter, but they are still found.'],
    ['Is it fast enough to follow a strum?', ['Time one block through the detector'], 'One block takes 3 ms on this Mac, so it keeps up with 40 blocks a second with plenty of room.'],
    ['Put the chord name on the screen.', ['Write the window code', 'Run the app'], 'The window shows the chord name now, updated with each block. It flickers between two names on a fading chord; I will steady that next.'],
    ['Yes, steady it.', ['Add a short hold to the readout', 'Run the app again'], 'The name now holds for a quarter second before it changes, so a fading chord no longer flickers.'],
    ['Does it know seventh chords?', ['Add the seventh chord shapes', 'Play the G7 recording'], 'It knows dominant, major and minor sevenths now. **G7** reads right from the recording.'],
    ['And suspended ones?', ['Add sus2 and sus4', 'Play the Dsus4 recording'], 'Dsus2 and Dsus4 read right. A chord with only two notes still says "not sure", on purpose.'],
    ['Write down which recordings pass.', ['List the recordings', 'Run all of them'], 'Nine of the twelve recordings pass. The three that fail are all on the low strings, where the notes sit close together.'],
    ['Leave the low strings for tomorrow.', [], 'Left for tomorrow. Everything so far is committed.'],
  ];
  rounds.forEach(([q, steps, a], i) => {
    you(q);
    for (const s of steps) bash(s, i % 3 === 0 ? 'npm run detect' : 'node tools/check.js');
    said(a);
    done();
    clock += (i === 5 ? 60 : 12) * MIN;
  });
  // Overnight Claude Code compacted it at rest, before its prompt cache expired (hub/server/compaction.mjs): the
  // boundary, the summary as a user record, the note. Its chat says so in one quiet line, never as his words.
  recs.push({ ...base(), type: 'system', subtype: 'compact_boundary', timestamp: at(40), content: 'Conversation compacted', isMeta: false, level: 'info', compactMetadata: { trigger: 'auto', preTokens: 180000 } });
  recs.push({ ...base(), type: 'user', timestamp: at(0), isVisibleInTranscriptOnly: true, isCompactSummary: true, message: { role: 'user', content: 'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.\n\nSummary:\n1. Primary Request and Intent: a chord detector from the microphone.' } });
  recs.push({ ...base(), type: 'system', subtype: 'informational', timestamp: at(0.01), isMeta: false, level: 'notice', content: 'Compacted while idle, before the prompt cache expired' });

  // Yesterday.
  clock = Math.max(clock, Date.now() - (24 * 60 + 5 * 60) * MIN);
  you('The meter jumps around on the low E, see', [meterShot(true)]);
  bash('Read the low string code', 'cat src/pitch.js');
  bash('Record the low E for ten seconds', 'npm run record -- low-e');
  bash('Check the low E\'s pitch over time', 'node tools/check.js low-e');
  said('The low E jumps because its block is too short: at 2048 samples a low E fits only a few waves, so its pitch wobbles. A longer block for the low strings fixes that.');
  done();
  clock += 9 * MIN;
  you('', [meterShot(false, 3520, 4600)]);
  bash('Use a longer block for the two low strings', 'node tools/check.js low-e --block 8192');
  bash('Commit the longer block', 'git commit -am "A longer block for the low strings"', '[main 5d6e7f8] A longer block for the low strings');
  said('That screenshot is after the change: the low E holds still now. The longer block is committed.');
  done();
  clock += 30 * MIN;
  you('How should the chord show on the screen? Give me a few ways to look at.');
  bash('Draw three readouts', 'node tools/draw.js');
  bash('Send the readout pick card', 'ravenry pick "Which chord readout?" --variant A=a.png --variant B=b.png');
  said('There is a pick card on your board with two readouts:\n\n- **A**: the chord name large, the notes small under it.\n- **B**: the name and the notes side by side, the same size.\n\nI would go with **A**: you read it from across the room.');
  done();
  clock += 6 * MIN;
  recs.push({ ...base(), type: 'user', timestamp: at(), message: { role: 'user', content: 'Answer to your card "Which chord readout?": A. Their note: Bigger chord name, and the notes in grey' } });
  bash('Read the answer on the pick card', 'ravenry checkpoint cpicka01 --wait');
  tool('Agent', { description: 'Build readout A', prompt: 'Build readout A' });
  bash('Commit readout A', 'git commit -am "Readout A: the chord name large"', '[main 9a8b7c6] Readout A');
  said('You picked **A**, with the notes in grey. It is built: the chord name is 96 points, its notes under it in grey at 18.\n\n- The name changes only after the quarter-second hold.\n- "Not sure" shows in grey too, never as a chord name.');
  done();

  // Today, before the current turn.
  clock = Math.max(clock + 60 * MIN, Date.now() - 4 * 60 * MIN);
  you('Morning. Is anything left from yesterday?');
  bash('Check the commits since yesterday', 'git log --oneline -5');
  said('Only the three low-string recordings that still fail. The readout and the longer block are in.');
  done();
  // A plan started from the Desk, and its stop-and-ask answered on its card: the words Ravenry typed for him, as it
  // typed them before 2026-12-13 (each with the plan's rules; hub/server/sentby.mjs reads them as his).
  you(`Run the plan "${DESK_CHAT.planTitle}" in BRIEF.md, under ## Plan. ${OLD_RULES}`);
  tool('Read', { file_path: path.join(cwd, 'BRIEF.md') });
  bash('Play the three failing recordings', 'npm run detect -- low');
  said('Step 1 needs you: the low strings read right with a longer block, but the detector then answers half a second late. Which matters more?');
  done();
  you(`You stopped to ask at step 1 of "${DESK_CHAT.planTitle}". My answer: "${DESK_CHAT.planAnswer}". It is written under the step in BRIEF.md. Carry on with the plan from that step. ${OLD_RULES}`);
  bash('Keep the longer block for the two low strings only', 'node tools/check.js low --block 8192');
  said('The two low strings keep the longer block; the others answer as fast as before. All twelve recordings pass now.');
  done();
  clock = Math.min(clock + 20 * MIN, end);
  you('Record new strums for the tests, twelve of them.');
  bash('Record twelve strums', 'npm run record -- strums 12');
  said('Twelve strums are recorded in tests/strums, one per chord we know.');
  done();

  const lines = recs.map((r) => JSON.stringify(r)).join('\n') + '\n';
  fs.writeFileSync(file, lines + last);
  return { records: recs.length };
}

/** The demo hub's folder for a transcript: chord-lab's, by its session id. */
export function deskChatPrepare({ HOME, ROOT }, sid) {
  const dir = path.join(HOME, '.claude', 'projects');
  for (const d of fs.readdirSync(dir)) {
    const f = path.join(dir, d, sid + '.jsonl');
    if (fs.existsSync(f)) return deskChatHistory({ file: f, sid, cwd: path.join(ROOT, 'chord-lab') });
  }
  throw new Error(`no transcript for ${sid}`);
}

export const DESK_CHAT = { pickTitle: 'Which chord readout?', pickNote: 'Bigger chord name, and the notes in grey', shotWords: 'The meter jumps around on the low E, see',
  planTitle: 'Low strings', planAnswer: 'Right notes first, then speed' };

// The plan's rules as Ravenry put them in every answer before 2026-12-13 (hub/server/planrun.mjs runRules).
const OLD_RULES = 'Rules for running a plan: (1) Work the steps in order, starting at the first step not marked [x] or [-]. (2) Tick a step [x] only after adding under it a line "- Proof: <evidence> (HH:MM)" that holds real evidence: a command and its result, a number, or the path of a screenshot you looked at. (3) At a Branch, when the work answers its question, mark the arm taken [x] with its evidence and every other arm [-]. (4) At a Gate, or at any outcome the plan did not foresee, mark that step [?], add under it "- Question: <your question>" and "- Choices: <a> | <b>", add a Log line, then stop and end your turn with that question. (5) Never skip a gate, and never answer one yourself. (6) When a step is done, add a Log line "- HH:MM <what happened>" under Log: at the end of the plan. (7) After a hand-off, read the plan first and carry on from the first step not ticked. When every step is done, add a last Log line and tell me in one line.';
