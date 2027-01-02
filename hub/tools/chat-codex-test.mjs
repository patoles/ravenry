// A Codex conversation as a chat (server/chat.mjs codexEventsOf), on a small
// made-up rollout: the person's words without what Codex or an editor put
// around them, pictures, steps with their commits, a note before a step, a
// command the person ran, a turn they stopped, a compaction, paging back,
// and a file that grew.
//
// Usage: node tools/chat-codex-test.mjs
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const T = fs.mkdtempSync(path.join(ROOT, '.tmp', 'chatcodex-'));
process.env.MC_CODEX_HOME = path.join(T, '.codex');
const chat = await import('../server/chat.mjs');
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + String(detail).slice(0, 900)}`); if (!ok) fails++; };
const dir = path.join(T, '.codex', 'sessions', '2026', '12', '30');
fs.mkdirSync(dir, { recursive: true });
const F = path.join(dir, 'rollout-2026-12-30T10-00-00-1a5e0001-0000-4000-8000-000000000001.jsonl');
let n = 0;
const rec = (type, payload) => JSON.stringify({ timestamp: new Date(Date.UTC(2026, 11, 30, 10, 0, n++)).toISOString(), type, payload }) + '\n';
const user = (text, ...more) => rec('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }, ...more] });
const it = (text, phase) => rec('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }], ...(phase ? { phase } : {}) });
const call = (id, name, args) => rec('response_item', { type: 'function_call', name, call_id: id, arguments: JSON.stringify(args) });
const back = (id, code) => rec('response_item', { type: 'function_call_output', call_id: id, output: `Process exited with code ${code}\nOutput:\nok` });
const PNG = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(40)]);
fs.writeFileSync(F, [
  rec('session_meta', { id: 'x', cwd: '/x', base_instructions: { text: 'y'.repeat(30000) } }),
  user('# AGENTS.md instructions for /x\n\n<INSTRUCTIONS>\nbe kind\n</INSTRUCTIONS>'),
  user('<environment_context>\n</environment_context>'),
  user('# Context from my IDE setup:\n\n## Open tabs:\n- a.txt\n\n## My request for Codex:\nPrint the calendar\n', { type: 'input_image', image_url: `data:image/png;base64,${PNG.toString('base64')}` }),
  rec('event_msg', { type: 'user_message', message: 'Print the calendar' }),
  it('I will look at the page first.', 'commentary'),
  call('a', 'exec_command', { cmd: 'git commit -am "x"', workdir: '/x' }), back('a', 0),
  call('b', 'exec_command', { cmd: 'git commit -am "y"' }), back('b', 1),
  rec('response_item', { type: 'custom_tool_call', name: 'apply_patch', call_id: 'c', input: '*** Begin Patch\n*** Update File: web/page.css\n@@\n*** End Patch' }),
  call('d', 'write_stdin', { session_id: 1, chars: '' }),
  rec('event_msg', { type: 'agent_message', message: 'It prints on one page.' }),
  it('It prints on **one** page.', 'final_answer'),
  rec('event_msg', { type: 'task_complete' }),
  rec('compacted', { message: '', replacement_history: [] }),
  user('<user_shell_command>\n<command>\nls\n</command>\n<result>\nExit code: 0\nDuration: 0.1 seconds\nOutput:\na.txt\n</result>\n</user_shell_command>'),
  user('And on A5?'),
  call('e', 'shell', { command: ['bash', '-lc', 'npm test'] }),
  user('<turn_aborted>\n</turn_aborted>'),
  rec('event_msg', { type: 'turn_aborted' }),
].join(''));
const p = chat.chatPage(F);
const say = (items) => items.map((i) => [i.kind, i.text ?? i.what ?? null]);
check('what was said, in order, and nothing Codex wrote itself', JSON.stringify(say(p.items)) === JSON.stringify([['you', 'Print the calendar'], ['steps', 'Edit page.css'], ['reply', 'It prints on **one** page.'], ['compacted', null], ['you', '! ls'], ['you', 'And on A5?'], ['steps', 'Run npm'], ['stopped', null]]), JSON.stringify(say(p.items)));
const st = p.items[1];
check('its steps: three calls and the note before them, one commit (the other failed)', st.count === 3 && st.commits === 1 && st.lines.length === 4 && st.lines[0].note === true, JSON.stringify(st));
check('a command the person ran, and what it gave back', p.items[4].shell === true && p.items[4].run.state === 'ok' && p.items[4].run.out === 'a.txt', JSON.stringify(p.items[4]));
const pic = chat.chatImage(F, p.items[0].images[0]?.ref);
check('a pasted picture, and nothing for another ref', p.items[0].images.length === 1 && !!pic && pic.type === 'image/png' && pic.bytes.equals(PNG) && chat.chatImage(F, '5.0') === null);
const one = chat.chatPage(F, { limit: 2 });
const two = chat.chatPage(F, { limit: 40, before: one.before });
check('page by page: every item once, in order', JSON.stringify(say([...two.items, ...one.items])) === JSON.stringify(say(p.items)) && two.before === null, JSON.stringify([say(two.items), say(one.items)]));
fs.appendFileSync(F, user('Both sizes') + it('On it.', 'commentary'));
const g = chat.chatPage(F, { tail: p.next });
check('a file that grew: the new message, and its turn runs', g.items.some((i) => i.text === 'Both sizes') && g.items.at(-1).kind === 'live', JSON.stringify(say(g.items)));
check('only Codex\'s own folder is read as its chats', chat.isChatFile(F) && !chat.isChatFile(path.join(T, path.basename(F))));
fs.rmSync(T, { recursive: true, force: true });
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
