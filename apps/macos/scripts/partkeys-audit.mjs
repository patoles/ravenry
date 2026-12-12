#!/usr/bin/env node
// The Desk's parts' keys against what they read (DeskView.part, Desk.swift):
// a part is drawn again only when its key changes, so every piece of state a
// part draws must be in DeskView.viewState() (its ids' share goes in each
// part's key, all of it in the Desk's signature). This lists every collection
// the Desk keeps (DeskView's stored sets and dictionaries), every static one
// of the Desk's files (BgWorkView.open, DeskAttach.picks...) and every stored
// one of Notices, and fails on any that is neither named in viewState() nor
// below with why it is not drawn by a part. A new one must be decided here.
//
//   node scripts/partkeys-audit.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'Sources', 'RavenryMac');
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');

// Not drawn by a part, or drawn from its own key: why.
const NOT_DRAWN = {
  buttons: 'a register filled while drawing, put back with a part used again',
  rows: 'a register filled while drawing, put back with a part used again',
  fields: 'a register filled while drawing, put back with a part used again',
  sendButtons: 'a register filled while drawing, put back with a part used again',
  tiles: 'a register filled while drawing, put back with a part used again',
  provenLabels: 'a register filled while drawing, put back with a part used again',
  folds: 'a register filled while drawing, put back with a part used again',
  seenStripTags: 'a register filled while drawing, put back with a part used again',
  nowLabels: 'a register filled while drawing, kept across draws',
  steerLines: 'a register filled while drawing, kept across draws',
  steerButtons: 'a register filled while drawing, kept across draws',
  stopButtons: 'a register filled while drawing, kept across draws',
  'DeskAttach.photoButtons': 'a register filled while drawing, kept across draws',
  'DeskAttach.boxes': 'a register filled while drawing, kept across draws (what was added is drawn again over its box in place)',
  seenHeld: 'chooses which part shows a call (its card or its folded row), each under its own key',
  seenSent: 'what was told to the hub: with its record, chooses which part shows a call (its card or its folded row), each under its own key',
  seenPressed: 'the calls just opened, taken into seenSel at the next update, never drawn',
  seenSel: 'the selection each opened call was opened with: a change folds it (seenHeld), never drawn itself',
  seenDwell: 'how long a card was looked at, never drawn',
  seenCalls: 'filled while drawing Your calls',
  draftLoaded: 'which drafted done-when was loaded into its fields, never drawn',
  traceAData: 'the Trace panel draws it itself, not a part',
  log: 'the self-tests\' record, never drawn',
  cardUI: 'a secret\'s or a drive\'s card keeps its own state (what was typed in a secret\'s field among it, in memory only); those cards are never kept as parts',
  checkpointCards: 'a register filled while drawing (this build\'s checkpoint cards, for the keyboard given back to the one that had it), never drawn',
  parts: 'the parts themselves',
  partsUsed: 'the parts themselves',
  'DeskMarks.cache': 'the marks\' pictures, the same for every draw',
  'DeskView.sayQueue': 'messages waiting to be sent; the chat draws them itself',
  'DeskView.saying': 'messages being sent; the chat draws them itself',
  staleParts: 'the self-test\'s record of stale parts, never drawn',
  sigKeys: 'the Desk signature\'s keys at the last build, for the perf trace\'s list of what changed, never drawn',
  buildWhy: 'the keys that changed at the last build, written to the perf trace only, never drawn',
  drafts: 'the words typed in a box: the box owns them (typing never draws its part again); the Desk\'s own changes to them are keyed as draftGen',
  outcomeDrafts: 'the words typed in a box: the box owns them; the Desk\'s own changes are keyed as draftGen',
  addDrafts: 'the words typed in a box: the box owns them; the Desk\'s own changes are keyed as draftGen',
  'DeskAttach.waiting': 'a send waiting for a picture to be saved, never drawn',
  'DeskCallsScroll.kept': 'where a panel\'s calls were scrolled to, put back by the scroll itself once laid out, never a reason to build',
  'Notices.lines': 'Activity\'s page and the Updates count (Your calls\' head is keyed by the count), not a part',
  'Notices.nudges': 'placed under their element after the parts are drawn, taken out at the next draw',
  'Notices.flashes': 'placed under their element after the parts are drawn, taken out at the next draw',
  'Notices.answered': 'the answered lines are drawn anew at every draw, never kept as parts',
  newAbove: 'the calls that came above, said on the pinned head (DeskPin.swift), its own bar outside the parts, drawn again by pinUpdate after every build and every scroll',
};

const desk = read('Desk.swift');
const start = desk.indexOf('final class DeskView');
const end = desk.indexOf('\n}\n', start);
const body = desk.slice(start, end);
const vsAt = desk.indexOf('func viewState()');
const vs = desk.slice(vsAt, desk.indexOf('\n    }\n', vsAt));
const named = new Set([...vs.matchAll(/\("([A-Za-z.]+)"/g)].map((m) => m[1]));

const found = [];
// A stored one (given a value), never a computed one.
const STORED = /^    (?:private\(set\) |private |fileprivate )?var (\w+): (?:Set<|\[String)[^{\n]*=/gm;
// DeskView's stored sets and dictionaries.
for (const m of body.matchAll(STORED)) found.push(m[1]);
// The statics of the Desk's files.
for (const f of fs.readdirSync(SRC).filter((x) => /^(Desk\w*|Attach)\.swift$/.test(x))) {
  // Each top-level declaration (a type or an extension of one) and its statics.
  let owner = '';
  for (const line of read(f).split('\n')) {
    const d = line.match(/^(?:final class|class|enum|struct|extension) (\w+)/);
    if (d) { owner = d[1]; continue; }
    const st = line.match(/^    (?:private |fileprivate )?static var (\w+)(?:: (?:Set<|\[String)[^{]*=|\s*=\s*(?:Set<|\[String))/);
    if (st && owner) found.push(`${owner}.${st[1]}`);
  }
}
// Notices' stored collections (its class alone).
const nsrc = read('Notices.swift');
const nAt = nsrc.indexOf('final class Notices');
for (const m of nsrc.slice(nAt, nsrc.indexOf('\n}\n', nAt)).matchAll(STORED)) found.push(`Notices.${m[1]}`);

// The Desk's own single values a press changes (a selection, a page, a tab, a list shown): each must be read where
// the keys are made (the epoch every part reads, partCtx, the panel's key) or said why no part draws it.
const SCALAR_NOT_DRAWN = {
  seenColumnOnly: 'how the next build goes (the column alone, DeskSeen.swift seenRefold), never drawn',
  seenWhere: 'where the seen watch looked last, never drawn',
  seenRuleLabel: 'a register filled while drawing (the self-test reads it)',
  pendingWork: 'a work asked for and not listed yet; selected (keyed) once it is',
  detailW: 'the panel\'s width, put back with the panel used again',
  projectAgain: 'a timer\'s guard, never drawn',
  scrolledTo: 'where the sidebar was scrolled, never drawn',
  ppNarrow: 'the project page, built each time, never kept as a part',
  signature: 'the Desk\'s signature itself',
  focusedCall: 'the keyboard\'s place, given back after a draw',
  wantFocus: 'the keyboard\'s place, given back after a draw',
  stepAt: 'the build\'s timing (the perf self-test)',
  updateBuilt: 'the build\'s timing (the perf self-test)',
  partsEpoch: 'the keys themselves',
  typingWrite: 'marks a write as typed words, never drawn',
  typingHeld: 'a hub state held while the person types, drawn when the typing pauses',
  page: 'the page shown: no part draws it (the sidebar\'s lit row and the top bar are built outside the parts); the column\'s parts are kept, not built, while a page is in its place',
  talkShown: 'Talk shown: no part draws it (Talk is its own view, the sidebar\'s lit row outside the parts); the column\'s parts are kept, not built, while Talk is in its place',
  scope: 'the project picked: in the sidebar\'s parts\' own keys (DeskSide.swift: its lit row in its group\'s, Idle\'s line), the project page built each time; the column\'s parts are kept, not built, while a project page is in its place',
  sideOnlyNext: 'how the next build goes (the sidebar\'s list alone, for Idle folded or opened), never drawn',
  lastSigNoIdle: 'the Desk\'s signature less Idle\'s state, never drawn',
  holding: 'builds asked during one press, drawn as one build at its end (holdBuilds), never drawn',
  lastHoldWhat: 'the page the last build held the column\'s place for (holdTake), never drawn',
  pinOn: 'the pinned head shown (DeskPin.swift): its own bar outside the parts, set by pinUpdate after every build and every scroll',
  pinH: 'the pinned head\'s height (DeskPin.swift): its own bar outside the parts, set by pinUpdate after every build and every scroll',
  pinSig: 'what the pinned head was last drawn from (DeskPin.swift), its own bar outside the parts, never a part\'s',
  pinBusy: 'the pinned head\'s guard while the column is built and held, never drawn',
};
const keysAt = (needle) => { const i = desk.indexOf(needle); return i < 0 ? '' : desk.slice(i, desk.indexOf('\n    }\n', i)); };
const keyText = [desk.slice(desk.indexOf('let epochObj'), desk.indexOf('let epoch = ')), keysAt('func partCtx('), keysAt('private func detailPart(')].join('\n');
const scalars = [...body.matchAll(/^    (?:private\(set\) |private |fileprivate )?var (\w+)(?:: (?:Bool|String\??|Int|PanelTab|Date\??|CGFloat)\b[^{\n]*|\s*=\s*(?:false|true|0|""|nil)[^{\n]*)$/gm)].map((m) => m[1]);

let bad = 0;
for (const name of [...new Set(scalars)].sort()) {
  if (new RegExp(`\\b${name}\\b`).test(keyText)) { console.log(`KEYED    ${name}`); continue; }
  if (SCALAR_NOT_DRAWN[name]) { console.log(`NOT DRAWN ${name}: ${SCALAR_NOT_DRAWN[name]}`); continue; }
  console.log(`MISSING  ${name}: a value the Desk keeps, not read where the parts' keys are made and not said why it is not drawn`);
  bad++;
}
for (const name of [...new Set(found)].sort()) {
  if (named.has(name)) { console.log(`KEYED    ${name}`); continue; }
  if (NOT_DRAWN[name]) { console.log(`NOT DRAWN ${name}: ${NOT_DRAWN[name]}`); continue; }
  console.log(`MISSING  ${name}: not in DeskView.viewState() and not said why it is not drawn`);
  bad++;
}
for (const name of named) if (!found.includes(name)) { console.log(`UNKNOWN  ${name}: in viewState() but no such collection found`); bad++; }
console.log(bad ? `partkeys-audit: ${bad} to decide` : `partkeys-audit: CLEAN (${new Set(found).size} collections, ${new Set(scalars).size} values)`);
process.exit(bad ? 1 : 0);
