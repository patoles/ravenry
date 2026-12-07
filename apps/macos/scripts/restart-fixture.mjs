// The sessions a restart stopped, as sidetest.mjs --screen restart and the
// flow check's restart-call-on-desk (flows-mac.mjs) make them (SESS-053, the
// restart picture C): a running-sessions file from an older boot
// (MC_BOOT_TIME stands in for this Mac's start) with four sessions that ran
// before it in paper-boat (mid-turn), notes-app, harbour-light (Codex) and
// garden-planner, session ids of their own, nothing running them now; and
// stand-ins of claude and codex, first on the board's PATH, that write what
// they were started with and say their SessionStart through `ravenryd hook`
// a moment after they start, so a resume is seen going.
//
//   const R = restartBoard({ dir, rd });   startDemoHub({ ..., env: { ...R.env }, extra: R.extra, prepare: R.prepare })
import fs from 'node:fs';
import path from 'node:path';

const was = (sid, id, assistant, model, topic, ran, more = {}) => ({ sid, id, assistant, model, topic, ran, more });
export const RESTART_SESSIONS = [
  was('b2b2b2b2-0000-4000-8000-0000000000b9', 'paper-boat', 'claude', 'claude-opus-5-5', 'Tilting the hull', 130, { working: true, doing: 'rendering the tilt frames' }),
  was('c3c3c3c3-0000-4000-8000-0000000000c9', 'notes-app', 'claude', 'claude-opus-5-5', 'Sync settings', 45),
  was('d4d4d4d4-0000-4000-8000-0000000000d9', 'harbour-light', 'codex', 'gpt-5.4', 'Run the tests before the commit', 80),
  was('a1a1a1a1-0000-4000-8000-0000000000a9', 'garden-planner', 'claude', 'claude-opus-5-5', 'Planting reminders', 25),
];

/**
 * `dir`: a folder of this run's (the stand-ins and their log go there); `rd`: the ravenryd the stand-ins report
 * through; `delay`: seconds before each says its SessionStart. Returns the board's env (PATH first the stand-ins,
 * MC_BOOT_TIME), the project the demo board lacks (harbour-light), its prepare (the running file), and the log.
 */
export function restartBoard({ dir, rd, delay = 1.5, node = process.execPath }) {
  const SD = path.join(dir, 'restart-standin');
  const ran = path.join(dir, 'restart-ran.log');
  fs.mkdirSync(SD, { recursive: true });
  for (const name of ['claude', 'codex']) {
    fs.writeFileSync(path.join(SD, name), `#!/bin/sh
printf '%s|%s|%s\\n' '${name}' "$PWD" "$*" >> '${ran}'
printf '${name} (a stand-in), resumed: %s\\n\\n> ' "$*"
sid=''; prev=''
for a in "$@"; do if [ "$prev" = --resume ] || [ "$prev" = resume ]; then sid="$a"; fi; prev="$a"; done
(sleep ${delay}; printf '{"hook_event_name":"SessionStart","session_id":"%s","cwd":"%s","source":"resume"}' "$sid" "$PWD" | '${rd}' hook --assistant ${name} >/dev/null 2>&1) &
exec cat
`, { mode: 0o755 });
  }
  const boot = Math.floor(Date.now() / 1000) - 600;
  const at = (m) => new Date(Date.now() - m * 60000).toISOString();
  return {
    boot, ran, standIns: SD,
    env: { MC_NO_EVENTS: '0', MC_CODEX: '1', MC_BOOT_TIME: String(boot), RAVENRY_DAEMON_BIN: rd, PATH: `${SD}:${path.dirname(node)}:/usr/bin:/bin:/usr/sbin:/sbin` },
    extra: [{ id: 'harbour-light', name: 'harbour-light' }],
    prepare: (a) => {
      const sessions = RESTART_SESSIONS.map((e) => ({ sessionId: e.sid, assistant: e.assistant, model: e.model, projectId: e.id, project: e.id, topic: e.topic, startedAt: at(e.ran + 12), lastSeenAt: at(12), working: false, doing: null, ...e.more, folder: path.join(a.ROOT, e.id) }));
      fs.writeFileSync(path.join(a.MC, 'running.json'), JSON.stringify({ boot: boot - 86400, writtenAt: at(12), sessions }, null, 2));
    },
  };
}
