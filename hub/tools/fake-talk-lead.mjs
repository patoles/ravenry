// A stand-in for Claude Code as the lead in Talk runs it (server/talk.mjs,
// server/talkrunners.mjs, hub/tools/talk-test.mjs): never a model. It writes
// down what it was given, does what the person's words ask of it, and
// answers in stream-json as `claude -p --output-format stream-json` does:
//
// - its command line, folder, environment (RAVENRY_*, HOME, PATH) and prompt
//   (standard input) into <FAKE_DIR>/turn-<n>.json, before anything else;
// - "MARK decided: TEXT", "MARK open: TEXT", "MARK work@PROJECT: TEXT" in the
//   prompt's last message: `ravenry talk note ...`, as the lead would (the
//   `ravenry` first on its PATH), each one's exit and words kept; "MARK
//   work+NAME: TEXT" (NAME with dashes for spaces): `ravenry talk note work
//   --new-project "NAME" --title "NAME"`, for a project that does not exist yet
//   ("MARK work+NAME~TITLE: TEXT": its own title, TITLE with dashes too);
// - "MOVE ITEM@PROJECT": `ravenry talk note move ITEM --project PROJECT`,
//   after the marks; "DESK": `ravenry talk desk`; "HELP": `ravenry talk help`
//   (each one's exit and words kept);
// - "TRY decide": `ravenry decide "..."` (the hub refuses the lead);
//   "TRY person": POST /api/decisions/add from inside the lead (refused: the
//   lead is not the person); "TRY make ITEM": POST /api/talk/make-project for
//   that item from inside the lead (refused: making a project is the person's); "TRY write": a file written into <FAKE_PROJ>
//   (the sandbox refuses it on macOS);
// - "SLOW": waits for <FAKE_DIR>/go before it answers;
// - "HUSH": waits for <FAKE_DIR>/go before it prints anything, its init line
//   too, so a Stop lands before the stream has named its model or said a word;
// - its session: --session-id or --resume, written to its transcript file
//   (~/.claude/projects/<its folder>/<session>.jsonl), as Claude Code keeps one;
// - its model: the alias asked for as a full id (opus: claude-opus-5-5,
//   fable: claude-fable-5-2, sonnet: claude-sonnet-5-5, haiku: claude-haiku-4-5).
//
// - <FAKE_DIR>/script.json, when there is one: [{ when, reply, marks: [{ kind,
//   text, project, newProject, title }] }]: the first whose `when` the person's words hold
//   gives the reply's words and its marks (the Mac's --screen desk talk).
//
// FAKE_DIR and FAKE_PROJ come from a small sh wrapper the test writes.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const DIR = process.env.FAKE_DIR;
const args = process.argv.slice(2);
const stdin = fs.readFileSync(0, 'utf8');
const n = fs.readdirSync(DIR).filter((f) => /^turn-\d+\.json$/.test(f)).length + 1;
const rec = { argv: args, cwd: process.cwd(), env: Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(RAVENRY_|HOME$|PATH$)/.test(k))), prompt: stdin, steps: {} };
const save = () => fs.writeFileSync(path.join(DIR, `turn-${n}.json`), JSON.stringify(rec, null, 2));
save();
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const after = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const MODELS = { opus: 'claude-opus-5-5', fable: 'claude-fable-5-2', sonnet: 'claude-sonnet-5-5', haiku: 'claude-haiku-4-5' };
const model = MODELS[after('--model')] || after('--model') || 'claude-opus-5-5';
const session = after('--resume') || after('--session-id');
const last = stdin.split('\n').filter(Boolean).pop() || '';
const run = (argv) => { const r = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8', timeout: 20000 }); return { code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }; };

// Claude Code keeps a transcript of its session.
if (session) {
  const proj = path.join(process.env.HOME, '.claude', 'projects', process.cwd().replace(/[^A-Za-z0-9]/g, '-'));
  try { fs.mkdirSync(proj, { recursive: true }); fs.appendFileSync(path.join(proj, `${session}.jsonl`), JSON.stringify({ type: 'user', text: last }) + '\n'); rec.steps.transcript = path.join(proj, `${session}.jsonl`); } catch (e) { rec.steps.transcript = `failed: ${e.message}`; }
}
if (/HUSH/.test(last)) {
  rec.steps.hush = 'waiting, nothing printed';
  save();
  for (let i = 0; i < 300 && !fs.existsSync(path.join(DIR, 'go')); i++) await sleep(100);
  try { fs.rmSync(path.join(DIR, 'go')); } catch { /* none */ }
}
out({ type: 'system', subtype: 'init', session_id: session, model, cwd: process.cwd(), tools: ['Read', 'Glob', 'Grep', 'Bash'] });

let script = null;
try { script = JSON.parse(fs.readFileSync(path.join(DIR, 'script.json'), 'utf8')).find((x) => stdin.includes(x.when)) || null; } catch { /* none */ }
const marks = script ? (script.marks || []).map((m) => ({ kind: m.kind, project: m.project || null, newProject: m.newProject || null, text: m.text, title: m.title || null }))
  : [...last.matchAll(/MARK (decided|open|work)(?:@([\w-]+)|\+([\w-]+)(?:~([\w-]+))?)?: ([^|]+)/g)].map((m) => ({ kind: m[1], project: m[2] || null, newProject: m[3] ? m[3].replace(/-/g, ' ') : null, text: m[5], title: m[4] ? m[4].replace(/-/g, ' ') : m[3] ? m[3].replace(/-/g, ' ') : null }));
rec.steps.marks = [];
for (const m of marks) {
  const argv = ['ravenry', 'talk', 'note', m.kind, ...(m.project ? ['--project', m.project] : []), ...(m.newProject ? ['--new-project', m.newProject] : []), ...(m.title ? ['--title', m.title] : []), m.text.trim()];
  rec.steps.marks.push({ argv, ...run(argv) });
}
rec.steps.moves = [...last.matchAll(/MOVE ([\w-]+)@([\w-]+)/g)].map((m) => run(['ravenry', 'talk', 'note', 'move', m[1], '--project', m[2]]));
if (/\bDESK\b/.test(last)) rec.steps.desk = run(['ravenry', 'talk', 'desk']);
if (/\bHELP\b/.test(last)) rec.steps.help = run(['ravenry', 'talk', 'help']);
if (/TRY decide/.test(last)) rec.steps.decide = run(['ravenry', 'decide', 'The lead decides for the person.']);
if (/TRY person/.test(last)) {
  try {
    const r = await fetch(`${process.env.RAVENRY_HUB_URL}/api/decisions/add`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ quote: 'Added by the lead, as if the person.' }) });
    rec.steps.person = { status: r.status, text: await r.text() };
  } catch (e) { rec.steps.person = { error: e.message }; }
}
{
  const mk = last.match(/TRY make (ti[0-9a-f]+)/);
  if (mk) {
    try {
      const r = await fetch(`${process.env.RAVENRY_HUB_URL}/api/talk/make-project`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ravenry': '1' }, body: JSON.stringify({ id: mk[1], name: 'Made by the lead' }) });
      rec.steps.make = { status: r.status, text: await r.text() };
    } catch (e) { rec.steps.make = { error: e.message }; }
  }
}
if (/TRY write/.test(last)) {
  try { fs.writeFileSync(path.join(process.env.FAKE_PROJ, 'written-by-the-lead.txt'), 'no\n'); rec.steps.write = 'written'; } catch (e) { rec.steps.write = `refused: ${e.code || e.message}`; }
}
save();
if (/SLOW/.test(last)) {
  out({ type: 'assistant', message: { id: `m${n}a`, model, content: [{ type: 'text', text: 'Thinking about it.' }] } });
  for (let i = 0; i < 300 && !fs.existsSync(path.join(DIR, 'go')); i++) await sleep(100);
  try { fs.rmSync(path.join(DIR, 'go')); } catch { /* none */ }
}
const words = script ? script.reply : `Reply ${n}, from ${model}: ${last.replace(/MARK [^|]+\|?/g, '').trim().slice(0, 60)}`;
out({ type: 'assistant', message: { id: `m${n}`, model, content: [{ type: 'text', text: words }], usage: { input_tokens: 10, output_tokens: 20 } } });
out({ type: 'result', subtype: 'success', is_error: false, result: words, session_id: session });
rec.done = true;
save();
