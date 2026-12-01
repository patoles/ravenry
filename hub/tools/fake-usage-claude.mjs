#!/usr/bin/env node
// A stand-in for Claude Code's stream-json control requests, for the plan
// usage meter's test (hub/tools/planusage-test.mjs): answers initialize,
// then get_usage with the answer Claude Code 2.1.333 gave live on
// 2026-12-01 (fixtures/usage/claude-get-usage-2.1.333.json), and ends when
// its input ends. It logs its arguments, its folder and whether a key was in
// its environment to FAKE_USAGE_LOG; it never calls a model.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const answer = JSON.parse(fs.readFileSync(process.env.FAKE_USAGE_ANSWER || path.join(HERE, 'fixtures', 'usage', 'claude-get-usage-2.1.333.json'), 'utf8'));
const log = (o) => { if (process.env.FAKE_USAGE_LOG) fs.appendFileSync(process.env.FAKE_USAGE_LOG, JSON.stringify(o) + '\n'); };
log({ argv: process.argv.slice(2), cwd: process.cwd(), key: !!process.env.ANTHROPIC_API_KEY, ravenry: Object.keys(process.env).filter((k) => k.startsWith('RAVENRY_')) });
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  let m; try { m = JSON.parse(line); } catch { return; }
  if (m.type !== 'control_request') { log({ notControl: m.type }); return; }
  log({ request: m.request.subtype, skip: m.request.skip_behaviors });
  if (m.request.subtype === 'initialize') out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { commands: [], models: [] } } });
  else if (m.request.subtype === 'get_usage') out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: process.env.FAKE_USAGE_FAIL ? null : answer } });
});
rl.on('close', () => process.exit(0));
