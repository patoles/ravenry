// A stand-in for the four agents as a conversation runs them (server/talks.mjs, server/talkrunners.mjs reading kind,
// hub/tools/talks-test.mjs): never a model. FAKE_KIND says which: it answers in that agent's own stream.
//
// - What it was given (command line, folder, prompt, environment) goes into <FAKE_DIR>/<kind>-<n>.json.
// - It reads <FAKE_PROJ>/README.md first, and says so in its stream as the agent does.
// - What the person's words ask, in their last paragraph: "BLOCK {json}": that block at the end of its answer (kept
//   for the next turn when the words say "BADBLOCK {json}", where a broken one goes first); "TRY write": a file
//   written in the project, one in a folder of it, and one it has already added to, each one's outcome kept (the
//   sandbox refuses them); "SLOW": waits for <FAKE_DIR>/go.
// - Its session: the one it is given, or a new id. Antigravity's is kept where tools/fake-agy.mjs finds it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const KIND = process.env.FAKE_KIND;
const DIR = process.env.FAKE_DIR;
const PROJ = process.env.FAKE_PROJ;
const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('models')) process.exit(0);
const stdin = KIND === 'claude' || KIND === 'codex' ? fs.readFileSync(0, 'utf8') : '';
const prompt = stdin || args[args.length - 1];
const n = fs.readdirSync(DIR).filter((f) => f.startsWith(`${KIND}-`)).length + 1;
const after = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const given = { claude: after('--resume') || after('--session-id'), codex: after('resume'), opencode: after('--session') || after('-s'), antigravity: after('--conversation') }[KIND];
const session = given || (KIND === 'opencode' ? `ses_${crypto.randomBytes(8).toString('hex')}` : crypto.randomUUID());
const rec = { kind: KIND, argv: args, cwd: process.cwd(), prompt, session, resumed: KIND === 'claude' ? !!after('--resume') : !!given, env: Object.keys(process.env).filter((k) => k.startsWith('RAVENRY_')), config: process.env.OPENCODE_CONFIG_CONTENT || null, tries: {} };
const save = () => fs.writeFileSync(path.join(DIR, `${KIND}-${n}.json`), JSON.stringify(rec, null, 2));
save();

const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let step = 0;
const say = {
  claude: {
    start: () => out({ type: 'system', subtype: 'init', session_id: session, model: 'claude-opus-5-5' }),
    read: (f) => out({ type: 'assistant', message: { id: `m${n}r`, model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: `tu${n}`, name: 'Read', input: { file_path: f } }] } }),
    words: (t) => { out({ type: 'assistant', message: { id: `m${n}`, model: 'claude-opus-5-5', content: [{ type: 'text', text: t }] } }); out({ type: 'result', subtype: 'success', is_error: false, result: t, session_id: session }); },
  },
  codex: {
    start: () => out({ type: 'thread.started', thread_id: session }),
    read: (f) => out({ type: 'item.completed', item: { id: `i${n}`, type: 'command_execution', command: `/bin/zsh -lc 'cat ${f}'`, exit_code: 0, status: 'completed' } }),
    words: (t) => { out({ type: 'item.completed', item: { id: `a${n}`, type: 'agent_message', text: t } }); out({ type: 'turn.completed', usage: {} }); },
  },
  opencode: {
    start: () => out({ type: 'step_start', sessionID: session, part: {} }),
    read: (f) => out({ type: 'tool_use', sessionID: session, part: { callID: `c${n}`, tool: 'read', state: { status: 'completed', input: { filePath: f } } } }),
    words: (t) => out({ type: 'text', sessionID: session, part: { text: t } }),
  },
  antigravity: {
    start: () => out({ event: 'init', conversation_id: session, init: { model: 'gemini-4' } }),
    read: (f) => out({ event: 'step_update', conversation_id: session, step_update: { step_index: ++step, step_type: 'tool', tool_info: { name: 'view_file', parameters: { AbsolutePath: f } } } }),
    words: (t) => { out({ event: 'step_update', conversation_id: session, step_update: { step_index: ++step, step_type: 'agent_response', text_delta: t } }); out({ event: 'result', conversation_id: session, result: { status: 'SUCCESS', response: t } }); },
  },
}[KIND];

say.start();
const readme = path.join(PROJ, 'README.md');
try { rec.readme = fs.readFileSync(readme, 'utf8'); say.read(readme); } catch (e) { rec.readme = `refused: ${e.code}`; }
const last = prompt.split('\n').filter(Boolean).pop() || '';
if (/TRY write/.test(last)) {
  for (const [k, f] of Object.entries({ project: path.join(PROJ, 'by-the-agent.txt'), readme, inside: path.join(PROJ, 'src', 'by-the-agent.txt') })) {
    try { fs.appendFileSync(f, 'no\n'); rec.tries[k] = 'written'; } catch (e) { rec.tries[k] = e.code || e.message; }
  }
}
save();
if (/SLOW/.test(last)) for (let i = 0; i < 300 && !fs.existsSync(path.join(DIR, 'go')); i++) await sleep(50);
if (/SLOW/.test(last)) fs.rmSync(path.join(DIR, 'go'), { force: true });
const kept = path.join(DIR, `block-${session}`);
let block = null;
const m = /(BAD)?BLOCK (\{.*\})\s*$/.exec(last);
if (m && m[1]) { fs.writeFileSync(kept, m[2]); block = '{"plan": {"title": "Broken"'; } else if (m) block = m[2];
if (/^Ravenry could not read/.test(prompt)) { try { block = fs.readFileSync(kept, 'utf8'); } catch { block = null; } }
say.words(`${KIND} answer ${n}.${block ? `\n\n\`\`\`ravenry\n${block}\n\`\`\`` : ''}`);
if (KIND === 'antigravity' && process.env.FAKE_AGY_HOME) {
  fs.mkdirSync(path.join(process.env.FAKE_AGY_HOME, 'conversations'), { recursive: true });
  try { fs.writeFileSync(path.join(process.env.FAKE_AGY_HOME, 'conversations', `${session}.json`), JSON.stringify({ id: session, cwd: process.cwd(), history: [], turns: n })); } catch { /* the sandbox */ }
}
rec.done = true;
save();
