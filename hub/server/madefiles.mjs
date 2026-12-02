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

/**
 * A picture's size in pixels from its first bytes (PNG, JPEG, GIF, WebP): { width, height }, or null when the bytes
 * do not say (another format, or a JPEG whose frame header comes later than the bytes read).
 */
export function pixelSize(b) {
  if (!b || b.length < 24) return null;
  const ok = (w, h) => (w > 0 && h > 0 && w < 1e6 && h < 1e6 ? { width: w, height: h } : null);
  // PNG: the IHDR chunk first.
  if (b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR') return ok(b.readUInt32BE(16), b.readUInt32BE(20));
  // GIF: the logical screen.
  if (b.toString('latin1', 0, 4) === 'GIF8') return ok(b.readUInt16LE(6), b.readUInt16LE(8));
  // WebP: VP8 (lossy), VP8L (lossless), VP8X (extended).
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' && b.length >= 30) {
    const kind = b.toString('latin1', 12, 16);
    if (kind === 'VP8 ') return ok(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
    if (kind === 'VP8L') { const x = b.readUInt32LE(21); return ok((x & 0x3fff) + 1, ((x >> 14) & 0x3fff) + 1); }
    if (kind === 'VP8X') return ok(1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16)));
    return null;
  }
  // JPEG: the first start-of-frame marker.
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
      const len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return ok(b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
      i += 2 + len;
    }
  }
  return null;
}
