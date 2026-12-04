// What the person pasted into Claude Code's prompt, as its transcript keeps it.
//
// Claude Code shows a long or multi-line paste in its prompt as "[Pasted text #1 +N lines]" and, once sent, records it
// inside tags of its own, with a blank line on each side (measured on 2.1.336, a paste typed by ravenryd as a
// bracketed paste, and in his own transcripts):
//
//   Intro:\n\n<pasted_content id="63c5">\n<the paste>\n</pasted_content id="63c5">\n\nend
//
// Its tabs are four spaces there; nothing else of the paste is changed. A reader that skips Claude Code's own tagged
// records ("<command-name>", "<task-notification>") skipped such a message too, when it starts with the paste: a long
// text sent from the chat was never his message in its chat (2026-12-04). unwrapPastes gives the words back as he
// typed and pasted them.

const PASTE = /\n{0,2}<pasted_content id="([^"\n]*)">\n([\s\S]*?)\n<\/pasted_content id="\1">\n{0,2}/g;

/** The text with each of Claude Code's pasted_content blocks back to the words pasted, else the text as it is. */
export function unwrapPastes(text) {
  const s = String(text ?? '');
  return s.includes('<pasted_content id="') ? s.replace(PASTE, (m, id, words) => words) : s;
}
