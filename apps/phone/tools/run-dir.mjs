// A folder of a check's own run, made fresh (mkdtemp): two runs at once never
// share one (a fixed os.tmpdir()/ravenry-desk-chat was emptied by the run that
// started second, under the first one's board).
//
// Short enough for ravenryd's socket in it: a unix socket's path is at most
// 104 bytes with its NUL on macOS, and ravenryd refuses a longer one ("socket
// path ... is 158 bytes, over the limit of 103; set RAVENRY_RUNTIME_DIR to a
// shorter private directory"), so a long TMPDIR (a sandbox's, under
// /private/tmp/claude-501/...) made `ravenryd serve --detach` fail. The folder
// is made under RAVENRY_SHORT_TMP, else the system's temporary folder, else
// /tmp: the first where ravenryd's socket fits (a board's data in any of them
// is a test's, hub/server/home.mjs testData).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** The longest socket path ravenryd takes on macOS (sizeof(sun_path) less its NUL). */
export const SOCKET_MAX = 103;
// What follows the base: "/<prefix>XXXXXX/ravenryd-<version>.sock", for a version of up to 24 characters.
const after = (prefix) => 1 + prefix.length + 6 + '/ravenryd-'.length + 24 + '.sock'.length;

/** The folder a run's folders go under: the first of RAVENRY_SHORT_TMP, the system's, /tmp short enough. */
export function shortBase(prefix = 'rvx-') {
  const bases = [process.env.RAVENRY_SHORT_TMP, os.tmpdir(), '/tmp'].filter(Boolean);
  return bases.find((b) => b.length + after(prefix) <= SOCKET_MAX) || '/tmp';
}

/** A new private folder (0700) of this run's own: `<base>/<prefix>XXXXXX`. */
export function runDir(prefix) {
  const d = fs.mkdtempSync(path.join(shortBase(prefix), prefix));
  fs.chmodSync(d, 0o700);
  return d;
}
