// The files a session made that the person wants to see (docs/REMOTE.md,
// the files inline picture A): pictures, documents, videos and design files,
// never source code or text (those stay in Trace's calls). Which files a
// reply carries: the ones its turn wrote (Write, NotebookEdit) and the paths
// its words name ("design/hero-v3.png", "`/tmp/proof.pdf`").

import path from 'node:path';

export const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.heic': 'image/heic' };
const OTHER_TYPES = {
  '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.m4v': 'video/mp4',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
  '.zip': 'application/zip', '.psd': 'image/vnd.adobe.photoshop', '.sketch': 'application/octet-stream', '.fig': 'application/octet-stream', '.ai': 'application/postscript', '.eps': 'application/postscript',
  '.key': 'application/octet-stream', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.glb': 'model/gltf-binary', '.usdz': 'model/vnd.usdz+zip', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2',
};
// What a browser may show inline from the hub (never HTML or SVG as a page: an SVG is sent as a download).
const INLINE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'application/pdf', 'video/mp4', 'video/quicktime', 'video/webm', 'audio/mpeg', 'audio/wav', 'audio/mp4']);

/** The media type of a file the person may want to see, by its name; null for code and text. */
export function typeOf(name) {
  const ext = path.extname(String(name || '')).toLowerCase();
  return IMAGE_TYPES[ext] || OTHER_TYPES[ext] || null;
}
/** Whether it is drawn as a picture in the chat. */
export const isPicture = (type) => !!type && type.startsWith('image/') && type !== 'image/vnd.adobe.photoshop' && type !== 'image/heic' && type !== 'image/svg+xml';
/** Whether the hub may serve it inline (else as a download only). */
export const servesInline = (type) => INLINE.has(type);

/** Any file's media type for serving it (a download of a source file too). */
export function serveType(name) {
  return typeOf(name) || 'application/octet-stream';
}

// A path in words: absolute, ~/..., ./... or a relative one with a folder or
// not, ending in one of the extensions above; in backticks or bare.
const EXTS = [...new Set([...Object.keys(IMAGE_TYPES), ...Object.keys(OTHER_TYPES)].map((e) => e.slice(1)))].sort((a, b) => b.length - a.length).join('|');
const NAMED = new RegExp(`(?:^|[\\s\`'"(\\[])((?:~|\\.{1,2})?/?(?:[\\w@.+-]+/)*[\\w@.+-]+\\.(?:${EXTS}))(?=$|[\\s\`'")\\],;:!?]|\\.(?:\\s|$))`, 'gi');

/** The file paths a text names, as written, in order, once each. */
export function namedIn(text) {
  const out = [];
  for (const m of String(text || '').matchAll(NAMED)) {
    const p = m[1];
    if (/^https?:/i.test(p) || out.includes(p)) continue;
    out.push(p);
  }
  return out.slice(0, 20);
}

/** A named path made whole against the session's folder (and its home for ~), or null. */
export function resolveNamed(p, cwd, home = null) {
  if (!p) return null;
  if (p.startsWith('~/')) return home ? path.posix.join(home, p.slice(2)) : null;
  if (path.posix.isAbsolute(p)) return path.posix.normalize(p);
  return cwd ? path.posix.join(cwd, p) : null;
}
