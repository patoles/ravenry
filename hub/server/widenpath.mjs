// Imported early by server/index.mjs: the hub's own PATH holds every folder
// a program of the person's is found in (server/binpath.mjs searchDirs), so
// each lookup and each child the hub starts (an assistant's print mode, its
// models list, `codex --version`, ravenryd) finds and runs what the
// person's terminal would. The installers' and version managers' folders
// go on at once; the login shell's PATH is read without waiting and goes
// first when it comes (well under a second, LOGIN_TIMEOUT_MS at most).
// Nothing changes in a test (binpath.mjs: no login shell, and no version
// manager folder under the account's HOME).

import os from 'node:os';
import path from 'node:path';
import { primeLoginPath, searchDirs, isTest } from './binpath.mjs';

if (!isTest(process.env)) {
  const home = os.homedir();
  const before = String(process.env.PATH || '');
  const widen = (login) => { process.env.PATH = searchDirs(process.env, home, { login: login || false }).join(path.delimiter); };
  widen(null);
  primeLoginPath({ env: process.env, home }).then((r) => {
    if (r.skipped) return;
    if (r.value) widen(r.value);
    const added = String(process.env.PATH).split(path.delimiter).filter((d) => !before.split(path.delimiter).includes(d)).length;
    console.log(r.value ? `path: the login shell's PATH read in ${r.ms} ms; the hub's PATH has ${added} more folders than it started with` : `path: the login shell gave no PATH (${r.ms} ms), the installers' and version managers' folders only`);
  }).catch(() => {});
}
