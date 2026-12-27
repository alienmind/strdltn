// One captured scene on screen (video/scripts/capture.mjs): its frames, the camera easing between the boxes the
// driver asked to frame, and the cursor drawn from the pointer's logged path (doc/VIDEO.md, "Cursor"). The promo
// and the walkthrough both use it.
import { AbsoluteFill, Img, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

export type Rect = { x: number; y: number; w: number; h: number };
export type CursorPoint = { t: number; x: number; y: number; kind: 'move' | 'arrow' | 'ibeam' | 'down' | 'up' };
export type Capture = {
  seconds: number;
  window: { w: number; h: number };
  /** The scene as a video (screen grab, since 2026-11-29); `frames` then only counts the frames. */
  video?: string;
  frames: string[];
  cursor: CursorPoint[];
  zoom: { t: number; rect: Rect | null }[];
  audio: { file: string; offset: number; peak?: number; seconds?: number }[];
  /** The steps of a tutorial as they came on screen (Lesson.tsx). */
  marks?: { t: number; step: string; line: Rect | null; cards: Rect[]; again?: boolean; swap?: boolean; code?: string; on?: string[] }[];
};

/** Seconds a camera move takes, eased in and out. */
const MOVE = 1.1;
/** The most the camera zooms in: past it the frames get soft. */
const MAX_ZOOM = 1.75;

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Where the camera looks for a wish: the centre and the scale that fit the box, the view kept inside the window. `view` is what the video shows of the window at scale 1, in window pixels. */
function framing(rect: Rect | null, win: Capture['window'], view: { w: number; h: number }) {
  if (!rect) return { cx: win.w / 2, cy: win.h / 2, s: 1 };
  const s = Math.max(1, Math.min(MAX_ZOOM, 0.92 * Math.min(view.w / rect.w, view.h / rect.h)));
  const halfW = view.w / s / 2;
  const halfH = view.h / s / 2;
  const cx = Math.min(win.w - halfW, Math.max(halfW, rect.x + rect.w / 2));
  const cy = Math.min(win.h - halfH, Math.max(halfH, rect.y + rect.h / 2));
  return { cx, cy, s };
}

function cameraAt(t: number, take: Capture, view: { w: number; h: number }) {
  const zoom = take.zoom;
  let i = -1;
  for (let k = 0; k < zoom.length; k++) if (zoom[k].t <= t) i = k;
  const to = framing(i >= 0 ? zoom[i].rect : null, take.window, view);
  if (i < 0) return to;
  const from = framing(i > 0 ? zoom[i - 1].rect : null, take.window, view);
  const p = ease(Math.min(1, (t - zoom[i].t) / MOVE));
  return { cx: from.cx + (to.cx - from.cx) * p, cy: from.cy + (to.cy - from.cy) * p, s: from.s + (to.s - from.s) * p };
}

/** The pointer at time t: where, its shape, whether held, how long since the last press. */
function cursorAt(t: number, log: CursorPoint[]) {
  if (!log.length) return null;
  let lo = 0;
  let hi = log.length - 1;
  if (t < log[0].t) hi = -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (log[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  const i = Math.max(0, hi);
  let { x, y } = log[i];
  const next = log[i + 1];
  // Between two logged points of a move (about 16 ms apart): in a straight line.
  if (next && next.kind === 'move' && next.t - log[i].t < 0.1 && next.t > log[i].t) {
    const p = (t - log[i].t) / (next.t - log[i].t);
    x += (next.x - x) * p;
    y += (next.y - y) * p;
  }
  let shape: 'arrow' | 'ibeam' = 'arrow';
  let held = false;
  let press = -Infinity;
  for (let k = 0; k <= i; k++) {
    const e = log[k];
    if (e.kind === 'arrow' || e.kind === 'ibeam') shape = e.kind;
    if (e.kind === 'down') (held = true), (press = e.t);
    if (e.kind === 'up') held = false;
  }
  // At rest the hand drifts 1 to 3 px over a few seconds; the drift fades in, so it never jumps.
  const idle = t - log[i].t;
  const drift = Math.min(1, Math.max(0, (idle - 0.3) / 0.8));
  x += drift * (1.6 * Math.sin(t * 0.9 + 1.3) + 0.8 * Math.sin(t * 0.37));
  y += drift * (1.2 * Math.sin(t * 0.7 + 0.4) + 0.7 * Math.cos(t * 0.29));
  return { x, y, shape, held, sincePress: t - press };
}

const Arrow = ({ held }: { held: boolean }) => (
  <svg width="24" height="31" viewBox="0 0 13 17" style={{ position: 'absolute', left: -1.5, top: -1.5, filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.55))', transform: held ? 'scale(.92)' : undefined, transformOrigin: '0 0' }}>
    <path d="M1 1v14l3.6-3.4 2.4 5.4 2.2-1-2.4-5.3H12z" fill="#fff" stroke="#000" strokeWidth=".9" strokeLinejoin="round" />
  </svg>
);
const IBeam = () => (
  <svg width="12" height="26" viewBox="0 0 12 26" style={{ position: 'absolute', left: -6, top: -13, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.6))' }}>
    <path d="M2 1.5h3l1 1 1-1h3M6 2.5v21M2 24.5h3l1-1 1 1h3" fill="none" stroke="#000" strokeWidth="3" strokeLinecap="round" />
    <path d="M2 1.5h3l1 1 1-1h3M6 2.5v21M2 24.5h3l1-1 1 1h3" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const Take = ({ take, dir }: { take: Capture; dir: string }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const t = frame / fps;
  const file = take.frames[Math.min(frame, take.frames.length - 1)];
  // Cover: the window (16:10) as wide as the video, cut a little top and bottom.
  const k = Math.max(width / take.window.w, height / take.window.h);
  const view = { w: width / k, h: height / k };
  const cam = cameraAt(t, take, view);
  const s = cam.s;
  const transform = `translate(${width / 2 - cam.cx * s * k}px, ${height / 2 - cam.cy * s * k}px) scale(${s})`;
  const c = cursorAt(t, take.cursor);
  const fadeIn = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
  // The cursor is drawn outside the zoom, so it keeps its size: about 24 px at 1080p.
  const at = c && { x: width / 2 + (c.x - cam.cx) * s * k, y: height / 2 + (c.y - cam.cy) * s * k };
  const ring = c && c.sincePress >= 0 && c.sincePress < 0.25 ? c.sincePress / 0.25 : null;
  return (
    <AbsoluteFill style={{ backgroundColor: '#0a0a0a', overflow: 'hidden', opacity: fadeIn }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: take.window.w * k, height: take.window.h * k, transformOrigin: '0 0', transform }}>
        {take.video ? (
          <OffthreadVideo src={staticFile(`${dir}/${take.video}`)} muted style={{ width: '100%', height: '100%' }} />
        ) : file ? (
          <Img src={staticFile(`${dir}/${file}`)} style={{ width: '100%', height: '100%' }} />
        ) : null}
      </div>
      {c && at ? (
        <div style={{ position: 'absolute', left: at.x, top: at.y }}>
          {ring !== null ? (
            <div
              style={{
                position: 'absolute',
                left: -20,
                top: -20,
                width: 40,
                height: 40,
                borderRadius: '50%',
                border: '3px solid rgba(72, 196, 244, 0.95)',
                transform: `scale(${0.35 + ring * 0.9})`,
                opacity: 1 - ring,
              }}
            />
          ) : null}
          {c.shape === 'ibeam' ? <IBeam /> : <Arrow held={c.held} />}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

/** A sentence of the voice and when it is said, in seconds of the scene. */
export type Sentence = { text: string; start: number; end: number };

/** How long before its first word a sentence shows, and how long after its last one it stays, in seconds. */
const CAPTION = { lead: 0.1, stay: 0.7 };

/** The sentence on screen at second `t`, and how long it has been there. */
function sentenceAt(t: number, sentences: Sentence[]) {
  const i = sentences.findLastIndex((s) => s.start - CAPTION.lead <= t);
  if (i < 0 || t > sentences[i].end + CAPTION.stay) return null;
  return { text: sentences[i].text, since: t - sentences[i].start + CAPTION.lead };
}

/** The sentence at second `t` of a voice whose times nobody measured: each gets a share of it by its length. */
function sentenceByLength(t: number, text: string, voiceSeconds: number, delay: number) {
  const clean = text.replace(/\(pause[^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  // A dot inside a word, as in 0.8, ends no sentence.
  const parts = clean.match(/(?:[^.?!]|[.?!](?=\S))+[.?!]+/g)?.map((p) => p.trim()) ?? [clean];
  const total = parts.reduce((n, p) => n + p.length, 0);
  // A leading (pause) is silence before the words: the captions wait for it.
  const lead = /^\s*\(pause\)/.test(text) ? 0.8 : 0;
  const tail = /\(pause\)\s*$/.test(text) ? 0.8 : 0;
  const speaking = Math.max(0.5, voiceSeconds - lead - tail);
  const share = (t - delay - lead) / speaking;
  if (share < 0 || share > 1.08 || !clean) return null;
  let start = 0;
  for (const part of parts) {
    if (share < start + part.length / total || part === parts[parts.length - 1]) return { text: part, since: (share - start) * speaking };
    start += part.length / total;
  }
  return null;
}

/** One sentence of a scene's voice on screen at a time, while it is said (`sentences`, else by its length). */
export const Caption = ({ text, voiceSeconds, delay, sentences, take, small = false }: { text: string; voiceSeconds: number; delay: number; sentences?: Sentence[]; take?: Capture | null; small?: boolean }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // Out of the way of what the camera shows: at the top while it frames the lower half of the window (the Faders
  // view, the Devices view) or the whole window, whose bottom is the Faders view; at the bottom otherwise.
  let wish: Rect | null = null;
  for (const z of take?.zoom ?? []) if (z.t <= frame / fps) wish = z.rect;
  const top = !!take && (!wish || wish.y + wish.h / 2 > take.window.h * 0.5);
  const current = sentences?.length ? sentenceAt(frame / fps, sentences) : sentenceByLength(frame / fps, text, voiceSeconds, delay);
  if (!current) return null;
  const appear = interpolate(current.since * fps, [0, 5], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ justifyContent: top ? 'flex-start' : 'flex-end', alignItems: 'center', paddingBottom: 64, paddingTop: small ? 26 : 70 }}>
      <div
        style={{
          fontFamily: FONT,
          fontSize: small ? 36 : 42,
          fontWeight: 600,
          color: '#fff',
          background: 'rgba(8, 10, 14, 0.82)',
          padding: '14px 30px',
          borderRadius: 16,
          maxWidth: 1500,
          textAlign: 'center',
          lineHeight: 1.25,
          opacity: appear,
          transform: `translateY(${(1 - appear) * 12}px)`,
          boxShadow: '0 10px 40px rgba(0,0,0,.45)',
        }}
      >
        {current.text}
      </div>
    </AbsoluteFill>
  );
};

export const FONT = 'Inter, "Segoe UI", system-ui, sans-serif';
export const ACCENT = '#48C4F4';

/** The end card's words in each language a video is made in. */
const END_WORDS = {
  en: {
    line: 'A live coding DAW for Strudel, in VS Code',
    free: 'Free and open source, AGPL-3.0. Not an official Strudel project, not endorsed by its authors.',
    music: 'Music',
  },
  de: {
    line: 'Eine Live-Coding-DAW für Strudel, in VS Code',
    free: 'Frei und quelloffen, AGPL-3.0. Kein offizielles Strudel-Projekt und nicht von dessen Autoren unterstützt.',
    music: 'Musik',
  },
};
export type Language = keyof typeof END_WORDS;

/** The end card: the logo, the line, the two addresses, the credits. */
export const EndCard = ({ frames, language = 'en' }: { frames: number; language?: Language }) => {
  const words = END_WORDS[language];
  const frame = useCurrentFrame();
  const rise = interpolate(frame, [0, 14], [0, 1], { extrapolateRight: 'clamp' });
  const url = interpolate(frame, [16, 30], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const fadeOut = interpolate(frame, [frames - 15, frames], [1, 0], { extrapolateLeft: 'clamp' });
  return (
    <AbsoluteFill
      style={{
        background: 'radial-gradient(circle at 50% 40%, #16233a 0%, #0a0a0a 70%)',
        justifyContent: 'center',
        alignItems: 'center',
        fontFamily: FONT,
        color: '#fff',
        opacity: fadeOut * rise,
      }}
    >
      <Img src={staticFile('logo.jpg')} style={{ width: 820, borderRadius: 18, transform: `scale(${0.94 + 0.06 * rise})` }} />
      <div style={{ fontSize: 42, fontWeight: 500, marginTop: 26 }}>{words.line}</div>
      <div style={{ marginTop: 34, opacity: url, transform: `translateY(${(1 - url) * 12}px)`, textAlign: 'center', fontFamily: 'Consolas, "Cascadia Code", monospace' }}>
        <div style={{ fontSize: 58, fontWeight: 700, color: ACCENT }}>www.strdltn.com</div>
        <div style={{ fontSize: 40, fontWeight: 600, marginTop: 12, opacity: 0.85 }}>github.com/alienmind/strdltn</div>
      </div>
      <div style={{ position: 'absolute', bottom: 28, fontSize: 19, opacity: 0.5, textAlign: 'center', lineHeight: 1.5 }}>
        {words.free}
        <br />
        {words.music}: Sea of Souls (club mix) by AlienMind, CC BY-NC-SA 4.0. Firmware: OBERVAVE by zvenson, GPL-3.0.
      </div>
    </AbsoluteFill>
  );
};
