// Talk (docs/TALK.md) on the desk fixture's board, for --screen desk
// (SelfTestDeskTalk.swift). No model ever runs: the lead's Claude Code is the
// stand-in hub/tools/fake-talk-lead.mjs, behind a sh wrapper, with a script:
// the person's three messages of the picture A, each answered with its words
// and marked as the picture has it (Decided, Became work in reel-maker, whose
// session sits at its prompt so Start it can reach it, Still open), with `ravenry talk note` from the lead's turn, as a real lead does.
//
//   talkStandIn(tmp)  the stand-in; its env for the board (RAVENRY_TALK_CLAUDE)
//                     and its folder
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const sq = (x) => `'${String(x).replace(/'/g, `'\\''`)}'`;

export const TALK_SAYS = [
  'Next is checker step 6, Accept merges the proven commit. What should it do when main has changes in the way?',
  'Good. And new work in its own worktree, on by default?',
  'What breaks when two pieces of work touch the same files?',
];

export const TALK_SCRIPT = [
  { when: 'when main has changes in the way', reply: 'Refuse it, and name the files git lists. Accept merges exactly the proven commit, fast-forward when it can, else a merge commit, so nothing is ever half merged.',
    marks: [{ kind: 'decided', text: 'Accept is refused while the main tree has changes in its way, and it names the files.' }] },
  { when: 'new work in its own worktree', reply: 'Yes, as you decided. sessionstart.mjs already has the worktree path: it needs the default turned on and the Desk saying where the work runs. I made it a piece of work, with no done-when yet.',
    marks: [{ kind: 'work', project: 'reel-maker', title: 'New work starts in its own worktree', text: 'New work starts in its own worktree: turn the default on, and the Desk says where the work runs.' }] },
  { when: 'touch the same files', reply: 'The second Accept. Its proof was made on a base that has moved since. Either check it again on the new base, or refuse it until it is. That one is your call.',
    marks: [{ kind: 'open', text: 'Two pieces of work on the same files: check the second again on the new base, or refuse its Accept?' }] },
];

/** The stand-in for the lead's Claude Code: { env, dir }. */
export function talkStandIn(tmp) {
  const dir = path.join(tmp, 'talk-lead');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'script.json'), JSON.stringify(TALK_SCRIPT, null, 2));
  const sh = path.join(dir, 'claude');
  fs.writeFileSync(sh, `#!/bin/sh\nexport FAKE_DIR=${sq(dir)} FAKE_PROJ=${sq(dir)}\nexec ${sq(process.execPath)} ${sq(path.join(REPO, 'hub', 'tools', 'fake-talk-lead.mjs'))} "$@"\n`, { mode: 0o755 });
  return { env: { RAVENRY_TALK_CLAUDE: sh }, dir };
}
