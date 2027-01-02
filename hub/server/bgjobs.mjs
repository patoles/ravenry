// What a session whose turn has ended still waits on: the background work
// it started that ends by itself and brings the session back (Claude Code
// starts a new turn with its notification), told apart from what only runs
// (a dev server, a log tail, a file watcher). The rule and why it is so:
// docs/STATE-RULES.md, "Waiting on its own background job".

import os from 'node:os';
import { agentSign, QUIET_MS } from './nowline.mjs';
import { LEFT_RUNNING } from './tasks.mjs';

const ms = (iso) => { const v = Date.parse(iso || ''); return Number.isFinite(v) ? v : NaN; };

// ------------------------------------------------------------ what only runs

// A command that never ends by itself, read from its words. Only what the
// shell waits for counts: `npm run dev & sleep 5; node check.mjs` ends with
// the check. What cannot be told is taken for a job (JOB_MS bounds it).

const RUNS = /^(?:dev|develop|serve|server|watch|watcher|start|preview|storybook)$/i;
const ENDS = /^(?:test|tests|check|checks|build|lint|stop|e2e|spec|once)$/i;
const SCRIPT = /^(?:serve|server|srv|watch|watcher|watchdog|daemon|dev|sink|proxy|relay|listener)$/i;
const words = (name) => String(name || '').replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean);
// `npm run dev`, `start:web`; never `test:watcher-build` or `start:check`.
const scriptRuns = (name) => { const w = words(name); return w.some((x) => RUNS.test(x)) && !w.some((x) => ENDS.test(x)); };
// `local/trial-server.mts`, `watch.py`; never `server-test.mjs`: its last word says what it is.
const fileRuns = (file) => { const w = words(String(file || '').split('/').pop().replace(/\.[A-Za-z]+$/, '')); return w.length > 0 && SCRIPT.test(w[w.length - 1]); };
// A shell script: a "watch" one most often waits for something, then ends.
const shellRuns = (file) => /\.\w+$/.test(file || '') && fileRuns(file) && !/watch(?:er)?\.\w+$/i.test(file);
const ONCE = /^(?:--?(?:check|once|help|h|version|V|build|stop|status)|build|stop|status|check|test)$/;

// Commands that run until stopped, by name: always, or by their arguments.
const ALWAYS = new Set(['nodemon', 'http-server', 'live-server', 'json-server', 'webpack-dev-server', 'uvicorn', 'gunicorn', 'hypercorn', 'ngrok', 'redis-server', 'mongod', 'postgres', 'entr', 'watch', 'yes', 'mitmproxy', 'mitmdump', 'mitmweb']);
const BY_ARGS = {
  tail: (a) => a.some((x) => /^-[a-zA-Z0-9]*[fF]/.test(x) || /^--follow/.test(x)) && !a.some((x) => /^--pid/.test(x)),
  vite: (a) => !a.some((x) => /^(?:build|optimize|--version|--help)$/.test(x)),
  next: (a) => /^(?:dev|start)$/.test(a[0] || ''),
  astro: (a) => /^(?:dev|preview)$/.test(a[0] || ''),
  nuxt: (a) => /^(?:dev|preview)$/.test(a[0] || ''),
  remix: (a) => a[0] === 'dev',
  wrangler: (a) => a[0] === 'dev' || a[0] === 'tail' || (a[0] === 'pages' && a[1] === 'dev'),
  expo: (a) => a[0] === 'start',
  ng: (a) => a[0] === 'serve',
  gatsby: (a) => a[0] === 'develop',
  hugo: (a) => a[0] === 'server',
  jekyll: (a) => a[0] === 'serve',
  rails: (a) => a[0] === 's' || a[0] === 'server',
  flask: (a) => a.includes('run'),
  webpack: (a) => a[0] === 'serve',
  serve: () => true,
  caddy: (a) => a[0] === 'run',
  ollama: (a) => a[0] === 'serve',
  cloudflared: (a) => a[0] === 'tunnel',
  php: (a) => a.includes('-S'),
  ssh: (a) => a.some((x) => /^-[a-zA-Z]*N/.test(x)),
  sleep: (a) => a[0] === 'infinity',
  fswatch: (a) => !a.some((x) => x === '-1' || x === '--one-event'),
  log: (a) => a[0] === 'stream' && !a.includes('--timeout'),
  adb: (a) => a.includes('logcat') && !a.some((x) => /^-(?:[dtmcgGSp])$/.test(x)),
  docker: (a) => (a.includes('compose') && a.includes('up') && !a.some((x) => /^(?:-d|--detach|--wait|--abort-on-container-exit|--exit-code-from.*)$/.test(x))) || (a.includes('logs') && a.some((x) => x === '-f' || x === '--follow')),
  kubectl: (a) => a[0] === 'port-forward' || (a[0] === 'logs' && a.some((x) => x === '-f' || x === '--follow')),
};
const INTERPRETER = /^(?:node|tsx|ts-node|bun|deno|python[\d.]*|ruby|perl|php|bash|sh|zsh)$/;
// Options of an interpreter that take a value (`node --import tsx server.mts`).
const TAKES = new Set(['--import', '--loader', '--require', '-r', '--experimental-loader', '--env-file', '-W', '-X']);
// Words before the command itself.
const BEFORE = new Set(['exec', 'nohup', 'sudo', 'time', 'command', 'caffeinate', 'then', 'do', 'else', 'if', 'while', 'until', '!', '{', '(']);

// One simple command's words: its name and arguments, or null.
function commandOf(text) {
  const w = text.replace(/[(){}]/g, ' ').split(/\s+/).filter(Boolean);
  for (;;) {
    if (!w.length) return null;
    if (/^[A-Za-z_]\w*=/.test(w[0])) { w.shift(); continue; }
    if (BEFORE.has(w[0])) { w.shift(); while (w.length && /^-/.test(w[0])) w.shift(); continue; }
    if (w[0] === 'env') { w.shift(); while (w.length && /^-/.test(w[0])) { if (w.shift() === '-u') w.shift(); } continue; }
    break;
  }
  return { name: w[0].replace(/^["']|["']$/g, '').split('/').pop(), path: w[0], args: w.slice(1) };
}

function simpleRuns(text) {
  let c = commandOf(text);
  // npx vite, pnpm exec next dev: the tool they run.
  while (c && (/^(?:npx|bunx|pnpx)$/.test(c.name) || (/^(?:pnpm|yarn|npm|bun)$/.test(c.name) && /^(?:exec|dlx|x)$/.test(c.args[0] || '')))) {
    const a = /^(?:npx|bunx|pnpx)$/.test(c.name) ? c.args.slice() : c.args.slice(1);
    while (a.length && /^-/.test(a[0])) { if (/^(?:-p|--package)$/.test(a.shift())) a.shift(); }
    if (!a.length) return false;
    c = { name: a[0].split('/').pop().replace(/(.)@.*$/, '$1'), path: a[0], args: a.slice(1) };
  }
  if (!c) return false;
  const { name, args } = c;
  if (/^g?timeout$/.test(name)) return false;
  if (args.some((a) => ONCE.test(a)) && !/^(?:tail|docker|ssh)$/.test(name)) return false;
  if (/^(?:npm|pnpm|yarn|bun)$/.test(name)) {
    const a = args.filter((x) => !/^-/.test(x));
    const script = a[0] === 'run' || a[0] === 'run-script' ? a[1] : a[0];
    if (script && !/[./]/.test(script)) return scriptRuns(script);
  }
  if (ALWAYS.has(name)) return true;
  if (BY_ARGS[name] && BY_ARGS[name](args)) return true;
  // A tool told to watch; `gh run watch` and `gh pr checks --watch` end with the run.
  if (name !== 'gh' && args.some((a) => /^--watch(?:All|=true)?$/.test(a))) return true;
  if (/^(?:tsc|rollup|sass|tailwindcss|postcss)$/.test(name) && args.includes('-w')) return true;
  if (/^(?:tsx|cargo|deno)$/.test(name) && args[0] === 'watch') return true;
  if (INTERPRETER.test(name)) {
    if (/^python/.test(name) && args[0] === '-m') return args[1] === 'http.server' || args[1] === 'uvicorn';
    let i = 0;
    while (i < args.length && /^-/.test(args[i])) i += TAKES.has(args[i]) ? 2 : 1;
    if (args[i] === 'run') i++;
    if (/^python/.test(name) && /manage\.py$/.test(args[i] || '') && args[i + 1] === 'runserver') return true;
    return /^(?:ba|z)?sh$/.test(name) ? shellRuns(args[i]) : fileRuns(args[i]);
  }
  // A script run by its path (./serve.sh).
  return shellRuns(c.path);
}

// A command after a pipe that ends it at its first match (`tail -f log | grep -m1 done`).
const endsPipe = (text) => { const c = commandOf(text); return !!c && (c.name === 'head' || (c.name === 'grep' && c.args.some((a) => /^-[a-zA-Z]*[qm]\d*$/.test(a) || /^--(?:quiet|max-count)/.test(a))) || (/^(?:sed|awk|perl|python[\d.]*|node)$/.test(c.name) && /(?:\bexit\b|\/q\b|\bq[;'"}\s])/.test(text))); };

const DESC_RUNS = /\b(?:start|restart|launch|run|serve|host|keep|open|bring up)\b.*\b(?:server|localhost|watcher|watchdog|daemon|proxy|tunnel)\b/i;
const DESC_ENDS = /\b(?:then|until|tests?|checks?|build|verify|measure|wait|stop|and (?!keep|watch|serve)\w+)\b/i;
const SETUP = /^(?:cd|export|source|\.|set|mkdir|echo|chmod|sleep|rm|cp|touch|unset|ulimit|lsof|pkill|kill)$/;

/** Whether a background shell command only runs: it ends when someone stops it, never by itself. */
export function onlyRuns(command, description = '') {
  let c = String(command || '');
  if (!c.trim()) return false;
  // `zsh -lc "npm run dev"`: what it runs.
  const inner = /^\s*(?:\S*\/)?(?:ba|z)?sh\s+-l?i?c\s+(["'])([\s\S]*)\1\s*$/.exec(c);
  if (inner) return onlyRuns(inner[2], description);
  // A here-document's lines and a quoted string are not commands.
  c = c.replace(/<<-?\s*(["']?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, '$3')
    .replace(/\\\n/g, ' ')
    .replace(/'[^']*'|"(?:\\[\s\S]|[^"\\])*"/g, (q) => q.replace(/[;&|\n(){}#]/g, ' '))
    .replace(/(^|\s)#[^\n]*/g, '$1');
  // A loop with no way out.
  if (/\bwhile\s+(?:true|:|sleep\s+[\d.]+m?)\s*(?:;|\n)/.test(c) && !/\b(?:break|exit|return)\b/.test(c)) return true;
  const parts = c.replace(/\d?>&\d?|&>>?/g, ' ').split(/(&&|\|\||;|\n|\||&)/);
  const lines = []; // [{ pipe: [commands], bg }]
  let pipe = [];
  for (let i = 0; i < parts.length; i += 2) {
    if (parts[i].trim()) pipe.push(parts[i]);
    const sep = parts[i + 1];
    if (sep === '|') continue;
    if (pipe.length) lines.push({ pipe, bg: sep === '&' });
    pipe = [];
  }
  const waits = lines.some((l) => { const x = commandOf(l.pipe[0]); return !l.bg && x && x.name === 'wait'; });
  for (const l of lines) {
    if (l.bg && !waits) continue;
    const at = l.pipe.findIndex(simpleRuns);
    if (at >= 0 && !l.pipe.slice(at + 1).some(endsPipe)) return true;
  }
  // One program whose name says nothing: what the session said it does.
  const own = lines.filter((l) => { const x = commandOf(l.pipe[0]); return x && !SETUP.test(x.name); });
  return own.length === 1 && !own[0].bg && DESC_RUNS.test(description) && !DESC_ENDS.test(description);
}

// ------------------------------------------------------------ what it waits on

// How long a shell may hold its session at work, from when it started, when
// nothing says it ended: 97 of 100 of the background commands measured
// ended within it (the median 5 minutes, 95 of 100 within 70). Past it, the
// session's result shows, whatever still runs.
export const JOB_MS = 3 * 60 * 60 * 1000;

// A job that ended starts a turn of its session with its notification, and
// the turn's first words can take a while to reach the transcript: still at
// work that long after the job's end, so the session is not said to be back
// (and no alert goes out) a moment before it reads the result.
const READ_MS = 3 * 60 * 1000;

/** The Stop a session's state rests on: its last event, or the one Claude Code's idle notice came after. Null when a prompt came since. */
export function endedStop(ev) {
  const L = ev && ev.last;
  if (!L) return null;
  if (L.event === 'Stop') return L;
  const stop = ev.lastStop;
  if (L.event !== 'Notification' || L.notification_type !== 'idle_prompt' || !stop) return null;
  return ms(ev.lastPromptAt) > ms(stop.at) ? null : stop;
}

// Its process gone: the Mac restarted since, or the process its events named
// ran when the hub looked before and does not now. One never seen running
// proves nothing (a hook can be started through a shell that is gone).
const seen = new Set();
function gone(stop, ev, now) {
  if (ev.machine || stop.machine) return false;
  if (now - os.uptime() * 1000 > ms(stop.at) + 5000) return true;
  const pid = Number(stop.claude_pid);
  if (!(pid > 1)) return false;
  let alive = true;
  try { process.kill(pid, 0); } catch (e) { alive = e.code === 'EPERM'; }
  if (alive) { if (seen.size > 2000) seen.clear(); seen.add(pid); return false; }
  return seen.has(pid);
}

/**
 * The background work a session whose turn ended waits on, or null:
 * { ids, n, shells, reading } (`shells`: nothing but shells and monitors;
 * `reading`: none runs, and it is about to read how this one ended). The Stop
 * names what ran then (`background`, server/hookrecord.mjs); the transcript
 * says what each is, when it started and whether it ended since.
 */
export function waitsOn(ev, t, now = Date.now()) {
  const stop = endedStop(ev);
  if (!stop || !Array.isArray(stop.background) || !stop.background.length) return null;
  if (t && ms(t.lastInterruptAt) >= ms(stop.at)) return null;
  if (gone(stop, ev, now)) return null;
  const rows = (t && Array.isArray(t.bg)) ? t.bg : [];
  let reading = null;
  const on = stop.background.filter((b) => {
    const x = rows.find((r) => b.id && (r.task === b.id || r.agentId === b.id)) || null;
    if (x && x.state !== 'running' && x.state !== 'waiting') {
      // One stopped by hand starts no turn.
      if (x.state !== 'stopped' && now - ms(x.endAt) < READ_MS) reading = { kind: x.kind, what: x.what, at: x.endAt };
      return false;
    }
    if (LEFT_RUNNING.has(b.type)) {
      if (x && x.only) return false;
      // A monitor ends at its own time limit.
      if (x && x.until) return now < ms(x.until) + 60000;
      return now - (x && Number.isFinite(ms(x.at)) ? ms(x.at) : ms(stop.at)) < JOB_MS;
    }
    // An agent reports back; one silent for QUIET_MS never will (nowline.mjs).
    if (x) return now - Math.max(ms(stop.at), ms(x.lastAt) || 0, agentSign(t, x) || 0) < QUIET_MS;
    return now - ms(stop.at) < JOB_MS;
  });
  if (!on.length) return reading && !(t && ms(t.lastTurnEndAt) >= ms(reading.at)) ? { ids: [], n: 0, shells: false, reading } : null;
  return { ids: on.map((b) => b.id).filter(Boolean), n: on.length, shells: on.every((b) => LEFT_RUNNING.has(b.type)), reading: null };
}
