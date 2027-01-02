#!/usr/bin/env node
// The board's New project form on a folder that is a project already (server/create.mjs sameProject), headless on the
// demo board: another name says it gets its own brief, the project's own name (case and spaces ignored) says that
// project is used. Usage: node tools/new-project-form-test.mjs [--shot <file.png>]
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startDemoHub, freePort } from '../../apps/desktop/tools/demo-hub.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const at = process.argv.indexOf('--shot');
let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + detail}`); if (!ok) fails++; };
const hub = await startDemoHub({ dir: path.join(ROOT, '.tmp', 'new-project-form-test'), port: await freePort() });
let browser = null;
try {
  browser = await chromium.launch();
  const pg = await browser.newPage({ viewport: { width: 1273, height: 900 } });
  await pg.goto(`${hub.url}/?modal=new`);
  await pg.waitForSelector('#modal-form [name="name"]');
  await pg.click('[data-fmode="existing"]');
  await pg.click('[data-folder$="/paper-boat"]');
  const said = async (name) => { await pg.fill('#modal-form [name="name"]', name); return { note: await pg.textContent('#m-folder .fnote'), foot: await pg.textContent('#m-foot') }; };
  const other = await said('Harbour');
  check('another name: its own brief, as before', /uses this folder too/.test(other.note) && /^Writes BRIEF-harbour\.md in paper-boat/.test(other.foot), JSON.stringify(other));
  const same = await said('Paper-Boat ');
  check('its own name: that project is used, no brief written', same.note === 'paper-boat is a project in this folder already. Start uses it, and no second one is made.' && /^Opens .* in paper-boat, with Claude reading its brief$/.test(same.foot), JSON.stringify(same));
  // No kind is picked for the person, and a folder that is there needs no goal (a newcomer's recording, 2027-01-02).
  check('no kind is picked', await pg.$$eval('#modal-form [data-kind]', (els) => els.length > 0 && els.every((e) => e.getAttribute('aria-pressed') !== 'true' && !e.classList.contains('on'))), await pg.$$eval('#modal-form [data-kind]', (els) => els.map((e) => e.outerHTML.slice(0, 90)).join(' | ')));
  const posts = [];
  await pg.route('**/api/project/new', async (route) => { posts.push(route.request().postDataJSON()); await route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"not made in this test"}' }); });
  await pg.fill('#modal-form [name="name"]', 'Harbour');
  await pg.click('#modal-form [type="submit"]');
  await pg.waitForTimeout(500);
  check('an existing folder posts without a goal, and no kind', posts.length === 1 && !posts[0].goal && !posts[0].kind && !posts[0].kindText && /paper-boat$/.test(posts[0].existingFolder || ''), JSON.stringify(posts));
  await pg.click('[data-fmode="new"]');
  await pg.click('#modal-form [type="submit"]');
  await pg.waitForTimeout(500);
  check('a new folder still needs the goal', posts.length === 1, JSON.stringify(posts.slice(1)));
  if (at >= 0) await pg.screenshot({ path: path.resolve(process.argv[at + 1]) });
} catch (e) { check('the test ran', false, String(e.stack || e)); } finally {
  if (browser) await browser.close();
  hub.stop();
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
