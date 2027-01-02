// A made-up history of Claude Code's and Codex's for the past conversations
// tests (past-conversations-test, past-conversations-load-test): the same
// records, in the same folders, as the assistants write them.
import fs from 'node:fs';
import path from 'node:path';

export const iso = (minAgo, now = Date.now()) => new Date(now - minAgo * 60000).toISOString();
export const uuid = (n) => `1a5e${String(n).padStart(4, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** One Claude Code conversation. `says`: [['you' | 'it', words], ...], a minute apart, the last one `minAgo`. */
export function claude(home, { id, cwd, says = [], minAgo = 0, branch = 'main', title = null, entrypoint = 'cli', went = null, sidechain = false, pad = 0 }) {
  const dir = path.join(home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.jsonl`);
  const lines = [{ type: 'mode', mode: 'normal', sessionId: id }];
  says.forEach(([who, text], i) => {
    const last = says.length - 1 - i;
    const base = { isSidechain: sidechain, userType: 'external', entrypoint, cwd: went && !last ? went : cwd, sessionId: id, version: '2.1.400', gitBranch: branch, timestamp: iso(minAgo + last) };
    lines.push(who === 'you' ? { ...base, type: 'user', message: { role: 'user', content: text } }
      : { ...base, type: 'assistant', message: { model: 'claude-opus-5-6', role: 'assistant', content: [{ type: 'text', text }], usage: { input_tokens: 5, output_tokens: 50 } } });
    // What a tool gave back, between two things said: most of a real file.
    if (pad && last) lines.push({ ...base, type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `t${i}`, content: 'x'.repeat(pad) }] } });
  });
  if (title) lines.push({ type: 'ai-title', aiTitle: title, sessionId: id });
  lines.push({ type: 'last-prompt', leafUuid: id, sessionId: id });
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  return file;
}

/** One Codex conversation (a rollout), its first line past 20 KB as Codex writes it. */
export function codex(home, { id, cwd, says = [], minAgo = 0, branch = 'main', originator = 'codex-tui', source = 'cli', pad = 0 }) {
  const day = iso(minAgo + says.length).slice(0, 10).split('-');
  const dir = path.join(home, '.codex', 'sessions', ...day);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `rollout-${iso(minAgo).slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`);
  const rec = (type, payload, m) => ({ timestamp: iso(m), type, payload });
  const lines = [
    rec('session_meta', { id, timestamp: iso(minAgo + says.length), cwd, originator, cli_version: '0.166.0', source, base_instructions: { text: 'x'.repeat(25000) }, git: { commit_hash: 'a'.repeat(40), branch } }, minAgo + says.length),
    rec('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: '<environment_context>\n</environment_context>' }] }, minAgo + says.length),
  ];
  says.forEach(([who, text], i) => {
    const m = minAgo + says.length - 1 - i;
    lines.push(rec('response_item', { type: 'message', role: who === 'you' ? 'user' : 'assistant', content: [{ type: who === 'you' ? 'input_text' : 'output_text', text }] }, m));
    if (who === 'you') {
      lines.push(rec('response_item', { type: 'custom_tool_call', name: 'exec', call_id: `c${i}`, input: 'const r = await run({ cmd: "npm test" });' }, m));
      lines.push(rec('response_item', { type: 'custom_tool_call_output', call_id: `c${i}`, output: 'x'.repeat(pad || 20) }, m));
    } else lines.push(rec('event_msg', { type: 'task_complete' }, m));
  });
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  return file;
}

/** Every file under these folders with its size and time: the same before and after, nothing was written. */
export function stamp(...dirs) {
  const out = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else { const s = fs.statSync(p); out.push(`${p} ${s.size} ${s.mtimeMs}`); } } };
  for (const d of dirs) if (fs.existsSync(d)) walk(d);
  return out.join('\n');
}
