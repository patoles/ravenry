#!/usr/bin/env node
// The hub's words from the shared file (server/strings.mjs, shared/README.md):
// the sidebar's section titles under group.you, group.work, group.wait and
// group.idle, placeholders, an unknown key, and the file's format (one
// string per key, keys as dotted lowerCamel words). Pure; reads only the
// repository's shared/strings/en.json.
import './test-guard.mjs'; // first: keeps this test off the real ~/.ravenry
import fs from 'node:fs';
import { t, format, strings } from '../server/strings.mjs';

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

check('section titles', t('group.you') === 'Needs you' && t('group.work') === 'Working' && t('group.wait') === 'Waiting on others' && t('group.idle') === 'Idle');
check('placeholders filled', format('Waiting on {name} since {time}', { name: 'Ada', time: '9:41' }) === 'Waiting on Ada since 9:41');
check('a placeholder without a value stays', format('Hello {name}', {}) === 'Hello {name}');
check('no vars: the text as it is', format('{x} as is') === '{x} as is');
check('an unknown key comes back as the key', t('no.such.key') === 'no.such.key');
check('$comment is not a string', t('$comment') === '$comment');

const raw = JSON.parse(fs.readFileSync(new URL('../../shared/strings/en.json', import.meta.url), 'utf8'));
check('the hub reads the repository file', JSON.stringify(strings()) === JSON.stringify(raw));
const bad = Object.entries(raw).filter(([k, v]) => k !== '$comment' && (!/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/.test(k) || typeof v !== 'string' || !v));
check('every key is dotted lowerCamel with a string', bad.length === 0, bad.map(([k]) => k).join(', '));
const dashes = Object.entries(raw).filter(([, v]) => /\u2014/.test(v));
check('no em dash in the words', dashes.length === 0, dashes.map(([k]) => k).join(', '));
// The phone's connection words never say "home": the phone may be on any Wi-Fi the Mac is on (2026-11-13).
const homes = Object.entries(raw).filter(([k, v]) => k.startsWith('phone.') && /\bhome\b/i.test(v));
check('no "home" in the phone card\'s connection words', homes.length === 0, homes.map(([k]) => k).join(', '));

// Every call that names a key with placeholders gives each of them a value: a word, a label VoiceOver reads, a tip
// never shows a raw "{title}" (the Mac chat's VoiceOver label once read "{title}: its chat", DeskChat.swift calling
// t("desk.chatA11y") with no title). Read from the sources: the Mac app's t("key", ["name": ...]) and the web
// clients' t('key', { name }) / S('key', { name }), each key a literal in the call's first argument (a ternary's
// keys each checked). A call whose values are not written out (a spread, a variable) is left out.
{
  const path = await import('node:path');
  const repo = new URL('../../', import.meta.url).pathname;
  const holes = (s) => [...new Set([...String(s).matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]))];
  const walk = (d, exts, out = []) => {
    if (!fs.existsSync(d)) return out;
    for (const n of fs.readdirSync(d, { withFileTypes: true })) {
      if (n.name === 'node_modules' || n.name.startsWith('.')) continue;
      const f = path.join(d, n.name);
      if (n.isDirectory()) walk(f, exts, out); else if (exts.some((e) => n.name.endsWith(e))) out.push(f);
    }
    return out;
  };
  /** Each call matched by `re` in `src`: its line, its first argument and the rest, split at the top level. */
  const callsIn = (src, re) => {
    const out = [];
    let m;
    while ((m = re.exec(src))) {
      let j = m.index + m[0].length, depth = 1, q = null;
      const args = [''];
      while (j < src.length && depth) {
        const ch = src[j];
        if (q) { args[args.length - 1] += ch; if (ch === '\\') { args[args.length - 1] += src[j + 1] || ''; j += 2; continue; } if (ch === q) q = null; j++; continue; }
        if (ch === '"' || ch === "'" || ch === '`') { q = ch; args[args.length - 1] += ch; j++; continue; }
        if ('([{'.includes(ch)) depth++;
        if (')]}'.includes(ch)) { depth--; if (!depth) break; }
        if (ch === ',' && depth === 1) { args.push(''); j++; continue; }
        args[args.length - 1] += ch; j++;
      }
      out.push({ at: src.slice(0, m.index).split('\n').length, first: args[0], rest: args.slice(1).join(',') });
    }
    return out;
  };
  const unfilled = [];
  let calls = 0;
  const sources = [
    ...walk(path.join(repo, 'apps', 'macos', 'Sources'), ['.swift']).map((f) => ({ f, swift: true })),
    ...[path.join(repo, 'hub', 'public'), path.join(repo, 'hub', 'server'), path.join(repo, 'apps', 'phone', 'src'), path.join(repo, 'apps', 'desktop', 'src')]
      .flatMap((d) => walk(d, ['.js', '.mjs', '.ts', '.tsx'])).map((f) => ({ f, swift: false })),
  ];
  for (const { f, swift } of sources) {
    const src = fs.readFileSync(f, 'utf8');
    for (const c of callsIn(src, swift ? /(?<![A-Za-z0-9_.])t\(/g : /(?<![A-Za-z0-9_$])(?:t|S)\(/g)) {
      const keys = [...c.first.matchAll(/["']([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)+)["']/g)].map((x) => x[1]).filter((k) => typeof raw[k] === 'string');
      if (!keys.length) continue;
      calls++;
      const rest = c.rest.trim();
      // Values that are not written out (a variable, a spread): not read here.
      if (rest && (swift ? !rest.startsWith('[') : (!rest.startsWith('{') || rest.includes('...')))) continue;
      const given = swift ? [...rest.matchAll(/"([A-Za-z0-9_]+)"\s*:/g)].map((x) => x[1])
        : [...rest.matchAll(/(?:^|[{,\s])['"]?([A-Za-z0-9_]+)['"]?\s*(?::|(?=\s*[,}]))/g)].map((x) => x[1]);
      for (const k of keys) {
        const miss = holes(raw[k]).filter((h) => !given.includes(h));
        if (miss.length) unfilled.push(`${path.relative(repo, f)}:${c.at} ${k} without ${miss.join(', ')}`);
      }
    }
  }
  check('every placeholder a call names is given a value', calls > 1000 && unfilled.length === 0, unfilled.length ? unfilled.join('; ') : `${calls} calls`);
}

// A board that keeps running while its words grow serves the new ones (strings() reads the file again once it
// changed, looked at every 2 s at most): a copy of strings.mjs over a throwaway words file.
{
  const os = await import('node:os'), path = await import('node:path');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'strings-test-'));
  fs.mkdirSync(path.join(root, 'hub', 'server'), { recursive: true });
  fs.mkdirSync(path.join(root, 'shared', 'strings'), { recursive: true });
  fs.copyFileSync(new URL('../server/strings.mjs', import.meta.url), path.join(root, 'hub', 'server', 'strings.mjs'));
  const f = path.join(root, 'shared', 'strings', 'en.json');
  fs.writeFileSync(f, JSON.stringify({ 'a.one': 'one' }));
  const m = await import(path.join(root, 'hub', 'server', 'strings.mjs'));
  const before = m.t('a.two');
  await new Promise((r) => setTimeout(r, 50));
  fs.writeFileSync(f, JSON.stringify({ 'a.one': 'one', 'a.two': 'two' }));
  await new Promise((r) => setTimeout(r, 2100));
  check('a word added while the board runs is served', before === 'a.two' && m.t('a.two') === 'two', `${before} then ${m.t('a.two')}`);
  fs.rmSync(root, { recursive: true, force: true });
}

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nall passed');
