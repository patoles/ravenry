// The versions each worker transport was tried on (docs/WORKERS.md section 8,
// phase 3 step 6), and what each one's stream must still offer for the
// runner (server/workerrun.mjs) to understand it. Pure: the runner reads it
// as a worker starts, the hub as it words the board's note, the tests as
// they replay.
//
// A version the table does not list still runs on cards: the board says so
// once, plainly (server/workers.mjs, the untested call). A version listed
// as broken never starts on cards: it starts in its terminal and the Desk
// says why. Where the assistant says what it can, that is read instead of
// trusting a number: Codex's app-server schema for its version (`codex
// app-server generate-json-schema`), OpenCode's OpenAPI document (GET /doc),
// ACP's protocolVersion. A gap there moves the work to its terminal.
//
// Measured on this Mac (the person's own CLIs; a model ran only for 2.1.333's live check, on haiku):
//   Claude Code 2.1.332   (and 2.1.333, live on 2026-12-01: a permission, Steer, Stop, --resume, its hooks)
//                         stream-json; system/init names its session, its
//                         version and its capabilities (interrupt_send_now_v1)
//   Codex 0.166.0         app-server; its schema: 106 client requests, 10 server
//                         requests, 85 notifications (hub/tools/fixtures/
//                         workers/codex-schema-methods.json, method names only)
//   OpenCode 1.19.6       serve; GET /doc is OpenAPI 3.1.0, info.version 1.0.0,
//                         162 paths (hub/tools/fixtures/workers/opencode-doc.json)
//   Antigravity CLI 1.5.20  agy acp; initialize answers protocolVersion 1

/** Each assistant's tested CLI versions and its protocol, as people read the table. */
export const TESTED = {
  claude: { name: 'Claude Code', cli: ['2.1.332', '2.1.333'], protocol: 'stream-json, system/init with its session, version and capabilities' },
  codex: { name: 'Codex', cli: ['0.166.0'], protocol: 'app-server, the schema of 0.166.0 (106 client requests, 10 server requests, 85 notifications)' },
  opencode: { name: 'OpenCode', cli: ['1.19.6'], protocol: 'serve, its OpenAPI document (GET /doc) 3.1.0, version 1.0.0', doc: '1.0.0' },
  antigravity: { name: 'Antigravity CLI', cli: ['1.5.20'], protocol: 'ACP, protocolVersion 1', acp: 1 },
};

/** Versions known to break a transport: [{ from, to, why }] (both ends included). None found yet. */
export const BROKEN = { claude: [], codex: [], opencode: [], antigravity: [] };

/** The ACP protocol version the runner speaks (agy acp answered 1). */
export const ACP_PROTOCOL = 1;

/** "2.1.332" vs "2.1.400": -1, 0, 1 (numbers compared part by part; a missing part is 0). */
export function compareVersions(a, b) {
  const pa = String(a || '').split(/[.+-]/).map((x) => parseInt(x, 10));
  const pb = String(b || '').split(/[.+-]/).map((x) => parseInt(x, 10));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = Number.isFinite(pa[i]) ? pa[i] : 0;
    const y = Number.isFinite(pb[i]) ? pb[i] : 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

/** A CLI's version from what it says of itself ("2.1.333 (Claude Code)", "codex-cli 0.166.0", "ravenry/0.166.0 (...)"). */
export function versionIn(s) {
  const m = /(\d+\.\d+\.\d+)/.exec(String(s || ''));
  return m ? m[1] : null;
}

/**
 * Where a version stands for an assistant: { status, version, tested,
 * newer, why }. status: tested (in the table), untested (runs, the board
 * says so once), broken (starts in its terminal), unknown (no version said).
 */
export function compatOf(assistant, version) {
  const t = TESTED[assistant] || null;
  const v = versionIn(version);
  const tested = t ? t.cli[t.cli.length - 1] : null;
  if (!v) return { status: 'unknown', version: null, tested, newer: false, why: null };
  const bad = (BROKEN[assistant] || []).find((r) => compareVersions(v, r.from) >= 0 && compareVersions(v, r.to) <= 0);
  if (bad) return { status: 'broken', version: v, tested, newer: tested ? compareVersions(v, tested) > 0 : false, why: bad.why };
  if (t && t.cli.includes(v)) return { status: 'tested', version: v, tested, newer: false, why: null };
  return { status: 'untested', version: v, tested, newer: tested ? compareVersions(v, tested) > 0 : true, why: null };
}

// ------------------------------------------------------------ Codex: its schema

/** What the runner asks of Codex's app-server and answers or reads from it (server/workercodex.mjs). */
export const CODEX_NEEDS = {
  ClientRequest: ['initialize', 'account/read', 'account/rateLimits/read', 'thread/start', 'thread/resume', 'thread/unsubscribe', 'turn/start', 'turn/steer', 'turn/interrupt'],
  ServerRequest: ['item/commandExecution/requestApproval', 'item/fileChange/requestApproval', 'item/tool/requestUserInput'],
  ServerNotification: ['turn/started', 'turn/completed', 'item/started', 'item/completed', 'serverRequest/resolved', 'error'],
};

/** Codex's server requests the runner knows: those it maps, and those it answers with an error on purpose. */
export const CODEX_KNOWN_REQUESTS = new Set([
  'item/commandExecution/requestApproval', 'item/fileChange/requestApproval', 'item/permissions/requestApproval', 'item/tool/requestUserInput', 'mcpServer/elicitation/request',
  // Never asked of a client like this one (no tools of its own, no external login, no attestation), answered with an error.
  'item/tool/call', 'account/chatgptAuthTokens/refresh', 'attestation/generate',
  // Version 1 of the protocol's approvals, never sent on version 2 threads.
  'applyPatchApproval', 'execCommandApproval',
]);

/** The method names a schema folder lists ({ ClientRequest, ServerRequest, ServerNotification }), from its files' oneOf. */
export function schemaMethods(files) {
  const out = {};
  for (const [k, j] of Object.entries(files || {})) {
    const names = [];
    for (const o of (j && Array.isArray(j.oneOf) ? j.oneOf : [])) {
      const e = o && o.properties && o.properties.method && o.properties.method.enum;
      if (Array.isArray(e)) names.push(...e.map(String));
    }
    out[k] = names;
  }
  return out;
}

/** What Codex's schema lacks of what the runner needs: ['turn/steer', ...] (empty: all there). */
export function codexGaps(methods) {
  const gaps = [];
  for (const [k, need] of Object.entries(CODEX_NEEDS)) {
    const has = new Set((methods && methods[k]) || []);
    for (const m of need) if (!has.has(m)) gaps.push(m);
  }
  return gaps;
}

// ------------------------------------------------------------ OpenCode: its OpenAPI document

/** The routes the runner calls on OpenCode's server (server/workeropencode.mjs). */
export const OPENCODE_NEEDS = [
  ['post', '/session'], ['get', '/session/{sessionID}'], ['get', '/session/status'], ['post', '/session/{sessionID}/prompt_async'],
  ['post', '/session/{sessionID}/abort'], ['get', '/event'], ['get', '/permission'], ['post', '/permission/{requestID}/reply'],
  ['get', '/question'], ['post', '/question/{requestID}/reply'], ['post', '/question/{requestID}/reject'], ['get', '/config/providers'],
];

/** What OpenCode's /doc lacks of the routes the runner calls: ['POST /session/{sessionID}/prompt_async', ...]. */
export function opencodeGaps(doc) {
  const paths = (doc && doc.paths && typeof doc.paths === 'object') ? doc.paths : null;
  if (!paths) return ['its OpenAPI document'];
  const gaps = [];
  for (const [m, p] of OPENCODE_NEEDS) {
    const v = paths[p];
    const ok = v && (Array.isArray(v) ? v.includes(m) : typeof v === 'object' && v[m]);
    if (!ok) gaps.push(`${m.toUpperCase()} ${p}`);
  }
  return gaps;
}

// ------------------------------------------------------------ words

/** "Claude Code 2.1.333 is newer than the 2.1.332 Ravenry was tried on." */
export function untestedWords(name, version, tested) {
  if (!version) return null;
  return tested ? `${name} ${version} is ${compareVersions(version, tested) > 0 ? 'newer than' : 'older than'} the ${tested} Ravenry was tried on.` : `Ravenry was not tried on ${name} ${version}.`;
}
