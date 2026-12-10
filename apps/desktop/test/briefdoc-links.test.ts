// Bare URLs in the brief's Markdown (src/renderer/briefdoc.ts inline), drawn
// into a small stand-in of the page's DOM: a link to the exact URL in
// **bold**, in *italics* and with underscores, never its closing mark or full
// stop, inside the bold or italics of its words; a mark of emphasis inside a
// URL is the URL's (2026-12-10, "Why this is not considered a link?").
import { test } from 'node:test';
import assert from 'node:assert/strict';

class FakeNode {
  parent: FakeEl | null = null;
  get textContent(): string { return ''; }
}
class FakeText extends FakeNode {
  data: string;
  constructor(data: string) { super(); this.data = data; }
  override get textContent(): string { return this.data; }
}
class FakeEl extends FakeNode {
  className = '';
  children: FakeNode[] = [];
  attrs: Record<string, string> = {};
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  tagName: string;
  constructor(tagName: string) { super(); this.tagName = tagName; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  addEventListener() { /* clicks are not driven here */ }
  appendChild(c: FakeNode) { c.parent = this; this.children.push(c); return c; }
  append(...cs: (FakeNode | string)[]) { for (const c of cs) this.appendChild(typeof c === 'string' ? new FakeText(c) : c); }
  override get textContent(): string { return this.children.map((c) => c.textContent).join(''); }
  all(tag: string): FakeEl[] {
    const out: FakeEl[] = [];
    for (const c of this.children) if (c instanceof FakeEl) { if (c.tagName === tag) out.push(c); out.push(...c.all(tag)); }
    return out;
  }
}
const g = globalThis as Record<string, unknown>;
g.Node = FakeNode;
g.window = { addEventListener: () => {} };
g.document = { addEventListener: () => {}, createElement: (t: string) => new FakeEl(t), createTextNode: (s: string) => new FakeText(s) };

const { briefPage } = await import('../src/renderer/briefdoc.ts');
const draw = (line: string) => briefPage(`## Notes\n${line}\n`, { onLink: () => {}, dir: '/tmp' }) as unknown as FakeEl;
const links = (page: FakeEl) => page.all('a').map((a) => ({ url: a.getAttribute('title'), text: a.textContent, in: a.parent?.tagName }));

const cases: [string, string, string, string][] = [
  ['bold', 'The prototype is ready for you to play: **http://localhost:4499/p/dodgeball-prototype-aa4b36**', 'http://localhost:4499/p/dodgeball-prototype-aa4b36', 'b'],
  ['italic with underscores', '*https://example.com/a_b_c*', 'https://example.com/a_b_c', 'em'],
  ['plain, before a full stop', 'see http://x.dev/a_b_c.', 'http://x.dev/a_b_c', 'p'],
  ['a mark of emphasis inside it', 'see http://x.dev/_a_/b now', 'http://x.dev/_a_/b', 'p'],
];
for (const [name, line, url, inTag] of cases) {
  test(`a bare URL is a link: ${name}`, () => {
    const page = draw(line);
    const got = links(page);
    console.log(`briefdoc_links ${name}: ${line} -> ${JSON.stringify(got)}`);
    assert.deepEqual(got, [{ url, text: url, in: inTag }]);
    assert.ok(!page.textContent.includes('*'), page.textContent);
    assert.equal(page.all('em').filter((e) => !e.all('a').length).length, 0, 'no em cut out of the URL');
  });
}

test('a code span keeps its URL as code', () => {
  const page = draw('run `curl http://x.dev/a_b` here');
  assert.deepEqual(links(page), []);
  assert.equal(page.all('code')[0].textContent, 'curl http://x.dev/a_b');
});
