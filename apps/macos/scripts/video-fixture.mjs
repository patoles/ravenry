// Short test videos for a pick of videos (the flows `pick-video-tiles` on the
// Mac and `phone-pick-video-tiles` on the phone; 2026-12-04: "a card with
// videos shows empty previews"): H.264 in an MP4, as his clips are (firefret's
// design/round40, 640x480), each 2.5 s at 30 fps, 320x240: its first 0.6 s
// black, then ffmpeg's moving test picture turned to a hue of its own, so its
// first frame (and the next two a still is looked for at) is black and the
// still a tile shows must be a later one, and a video that plays changes on
// screen. Made with ffmpeg (Homebrew's), into the run's own folder.
//
//   import { pickVideos } from './video-fixture.mjs';  const files = pickVideos(dir, ['Now', 'A', 'B', 'C']);
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CheckError } from './flow-lib.mjs';

export const FFMPEG = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((f) => fs.existsSync(f)) || 'ffmpeg';
/** Seconds of black at each video's start, and its whole length. */
export const BLACK_S = 0.6, LENGTH_S = 2.5;

/** One video a label, `<label>-<n>.mp4` in `dir`: their paths. A CheckError when ffmpeg cannot make them. */
export function pickVideos(dir, labels) {
  fs.mkdirSync(dir, { recursive: true });
  return labels.map((l, i) => {
    const f = path.join(dir, `${l.replace(/[^A-Za-z0-9]+/g, '_')}-${i}.mp4`);
    if (fs.existsSync(f) && fs.statSync(f).size > 0) return f;
    const hue = (i * 360) / Math.max(1, labels.length);
    try {
      execFileSync(FFMPEG, ['-v', 'error', '-y',
        '-f', 'lavfi', '-i', `color=c=black:s=320x240:r=30:d=${BLACK_S}`,
        '-f', 'lavfi', '-i', `testsrc2=s=320x240:r=30:d=${LENGTH_S - BLACK_S}`,
        '-filter_complex', `[1:v]hue=h=${hue}[c];[0:v][c]concat=n=2:v=1:a=0,format=yuv420p[v]`,
        '-map', '[v]', '-c:v', 'libx264', '-profile:v', 'baseline', '-crf', '30', '-movflags', '+faststart', f], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 30000 });
    } catch (e) {
      throw new CheckError(`ffmpeg could not make the test video ${path.basename(f)}: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
    }
    return f;
  });
}
