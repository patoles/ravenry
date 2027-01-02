// Claude Code's transport for a worker (docs/WORKERS.md section 1): the
// pure part, shared by the runner (server/workerrun.mjs) and the hub
// (server/workers.mjs). Its own stream-json in print mode, the person's own
// installed `claude`: never --bare, never an API key, never the Agent SDK.

import path from 'node:path';

const one = (s, n = 200) => { const x = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };

/**
 * The words of `claude` in print mode for a worker: stream-json in and out,
 * its permission prompts to the runner over stdio, the session given here
 * (`--session-id` the first time, `--resume` after a takeover or a hand
 * back), and the rules the person allowed for this session (`allowed`, as
 * `Bash(npm test *)`), which a new process would have forgotten. `rules`:
 * what the person's Start allows, and what asks all the same (server/startedrules.mjs).
 */
export function printArgs({ session, resume = false, allowed = [], model = null, rules = null }) {
  const a = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-prompt-tool', 'stdio'];
  a.push(resume ? '--resume' : '--session-id', session);
  // The model the person chose for its conversation (server/talks.mjs); none, their own default.
  if (model) a.push('--model', model);
  const may = [...new Set([...((rules && rules.allow) || []), ...allowed])];
  if (may.length) a.push('--allowedTools', ...may);
  if (rules && rules.ask && rules.ask.length) a.push('--settings', JSON.stringify({ permissions: { ask: rules.ask } }));
  return a;
}

/** The words of its own terminal on the same session (Open in terminal). */
export const tuiArgs = (session, { model = null } = {}) => ['--resume', session, ...(model ? ['--model', model] : [])];

/**
 * What a call does, as the pane's log, the Desk's Now line and the card
 * name it: { kind (the log's word), verb, code (the command, the file) }.
 * A file inside `cwd` is said relative to it.
 */
export function callOf(name, input = {}, cwd = null) {
  const i = input || {};
  const file = i.file_path || i.path || i.notebook_path || null;
  const rel = (f) => { if (!cwd) return String(f); const r = path.relative(cwd, String(f)); return r && !r.startsWith('..') ? r : String(f); };
  if (name === 'Bash') return { kind: 'Run', verb: 'Running', code: one(i.command, 400) };
  if (name === 'Read') return { kind: 'Read', verb: 'Reading', code: file ? rel(file) : '' };
  if (name === 'Edit' || name === 'MultiEdit' || name === 'Write' || name === 'NotebookEdit') return { kind: 'Edit', verb: name === 'Write' ? 'Writing' : 'Editing', code: file ? rel(file) : '' };
  if (name === 'Grep' || name === 'Glob') return { kind: 'Find', verb: 'Searching for', code: one(i.pattern, 200) };
  if (name === 'WebFetch') return { kind: 'Web', verb: 'Reading', code: one(i.url, 200) };
  if (name === 'WebSearch') return { kind: 'Web', verb: 'Searching the web for', code: one(i.query, 200) };
  if (name === 'Task' || name === 'Agent') return { kind: 'Agent', verb: 'Running an agent:', code: one(i.description || i.prompt, 120) };
  return { kind: one(name, 12) || 'Call', verb: `Using ${name}`, code: '' };
}

/**
 * The rules "Allow for this session" adds: the request's own suggested
 * rules (permission_suggestions, addRules, allow), at the session's level,
 * never the person's settings files; else the whole tool.
 */
export function sessionRulesOf(r) {
  for (const s of (r && r.suggestions) || []) if (s && s.type === 'addRules' && s.behavior === 'allow' && Array.isArray(s.rules) && s.rules.length) return s.rules.map((x) => ({ toolName: x.toolName, ...(x.ruleContent ? { ruleContent: x.ruleContent } : {}) }));
  return r && r.tool ? [{ toolName: r.tool }] : [];
}
