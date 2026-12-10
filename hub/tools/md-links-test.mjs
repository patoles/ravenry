#!/usr/bin/env node
// Bare web addresses in a reply's Markdown on the phone and the web board
// (public/desk-view.js md, the chat, Talk and the Desk's replies): a link to
// the exact address in **bold**, in *italics* and with underscores, never its
// closing mark or full stop, in the bold or italics of its words; a mark of
// emphasis inside an address is the address's; an address in a code span
// stays code (2026-12-10, "Why this is not considered a link?").
// No board, no model, no terminal.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import assert from 'node:assert/strict';

const { md } = await import('../public/desk-view.js');

const links = (html) => [...html.matchAll(/<a class="lnk" href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => [m[1], m[2]]);
let failed = 0;
function check(name, fn) {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); }
}

const cases = [
  ['bold', 'The prototype is ready for you to play: **http://localhost:4499/p/dodgeball-prototype-aa4b36**', 'http://localhost:4499/p/dodgeball-prototype-aa4b36', 'strong'],
  ['italic_underscores', '*https://example.com/a_b_c*', 'https://example.com/a_b_c', 'em'],
  ['plain_full_stop', 'see http://x.dev/a_b_c.', 'http://x.dev/a_b_c', null],
  ['emphasis_inside_url', 'see http://x.dev/_a_/b now', 'http://x.dev/_a_/b', null],
];
for (const [name, text, url, tag] of cases) {
  check(`md_links_${name}`, () => {
    const html = md(text);
    assert.deepEqual(links(html), [[url, url]], html);
    if (tag) assert.ok(html.includes(`<${tag}><a class="lnk" href="${url}"`), `inside <${tag}>: ${html}`);
    assert.ok(!html.includes('*') && !/<em>[^<]*<\/em>/.test(html.replace(/<em><a[^]*?<\/a><\/em>/g, '')), `no mark left, no em cut out of the address: ${html}`);
    console.log(`   ${text} -> ${html}`);
  });
}
check('md_links_code_span_stays_code', () => {
  const html = md('run `curl http://x.dev/a_b` here');
  assert.deepEqual(links(html), [], html);
  assert.ok(html.includes('<code>curl http://x.dev/a_b</code>'), html);
});
check('md_links_list_and_table', () => {
  const html = md('- open **https://example.com/a_b_c**\n\n| a | b |\n|---|---|\n| *http://x.dev/q* | x |');
  assert.deepEqual(links(html), [['https://example.com/a_b_c', 'https://example.com/a_b_c'], ['http://x.dev/q', 'http://x.dev/q']], html);
});
check('md_links_escaped', () => {
  const html = md('**http://x.dev/?a=1&b=2** "<i>"');
  assert.deepEqual(links(html), [['http://x.dev/?a=1&amp;b=2', 'http://x.dev/?a=1&amp;b=2']], html);
  assert.ok(html.includes('&quot;&lt;i&gt;&quot;'), html);
});
if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('md links: all passed');
