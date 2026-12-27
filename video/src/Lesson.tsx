// What a tutorial's step speaks of, over the take: a frame around its line of code and its devices, the devices again
// large in the middle, live from the same picture, and the names of the functions the step stands for.
import { AbsoluteFill, Easing, Img, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ACCENT, FONT, type Capture, type Rect } from './Take';

/** A step as it came on screen (video/scripts/capture.mjs, `mark`): seconds of the take, boxes in pixels of the page; `again`: another view of the step before it; `swap`: the same view with other devices, which takes over at once; `code`: its line, where something hides it; `on`: the functions its line has now. */
export type Mark = { t: number; step: string; line: Rect | null; cards: Rect[]; again?: boolean; swap?: boolean; code?: string; on?: string[] };
/** A step of the script: what it shows in words. */
export type LessonStep = { part: string; functions: string[] };

/** Where the large copy goes, in pixels of the video: under the line of code, over the panel it grows out of. */
const STAGE = { x: 60, y: 400, w: 1800, h: 600 };
/** Its width beside a long list of names, and how many names make one. */
const [BESIDE, LONG] = [1330, 12];
/** Under this the copy is not larger enough to be worth hiding code. */
const WORTH = 1.12;
const LARGEST = 2.1;
const PAD = 9;

const MONO = 'Consolas, "Cascadia Code", monospace';

function around(boxes: Rect[]): Rect | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x)) - PAD;
  const y = Math.min(...boxes.map((b) => b.y)) - PAD;
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) + PAD - x, h: Math.max(...boxes.map((b) => b.y + b.h)) + PAD - y };
}

const Frame = ({ box, opacity }: { box: Rect; opacity: number }) => (
  <div style={{ position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, border: `3px solid ${ACCENT}`, borderRadius: 10, boxShadow: `0 0 22px ${ACCENT}66`, opacity }} />
);

/** The part of the take in `box` (pixels of the page; `home` in the video), grown from its place by `grown` to as large as the stage takes it. */
const Large = ({ take, dir, box, home, k, grown, wide, from }: { take: Capture; dir: string; box: Rect; home: Rect; k: number; grown: number; wide: number; from: number }) => {
  const frame = useCurrentFrame();
  const most = Math.min(wide / home.w, STAGE.h / home.h, LARGEST);
  if (most < WORTH || grown <= 0) return null;
  const s = 1 + (most - 1) * grown;
  const [w, h] = [home.w * s, home.h * s];
  const left = Math.min(STAGE.x + wide - home.w * most, Math.max(STAGE.x, home.x + home.w / 2 - (home.w * most) / 2));
  const top = STAGE.y + (STAGE.h - home.h * most) / 2;
  return (
    <div style={{ position: 'absolute', left: home.x + (left - home.x) * grown, top: home.y + (top - home.y) * grown, width: w, height: h, overflow: 'hidden', borderRadius: 14, border: `3px solid ${ACCENT}`, boxShadow: `0 ${18 * grown}px ${70 * grown}px rgba(0,0,0,.8)`, background: '#0b0d10' }}>
      {take.video ? (
        <OffthreadVideo muted src={staticFile(`${dir}/${take.video}`)} trimBefore={from} style={{ position: 'absolute', left: -box.x * k * s, top: -box.y * k * s, width: take.window.w * k * s, height: take.window.h * k * s, maxWidth: 'none' }} />
      ) : (
        <Img src={staticFile(`${dir}/${take.frames[Math.min(from + frame, take.frames.length - 1)]}`)} style={{ position: 'absolute', left: -box.x * k * s, top: -box.y * k * s, width: take.window.w * k * s, height: take.window.h * k * s, maxWidth: 'none' }} />
      )}
    </div>
  );
};

/** The functions of the step; those its line has now stand out from the ones it only names. */
const Names = ({ names, on, opacity }: { names: string[]; on: string[]; opacity: number }) => {
  const size = names.length > 24 ? 21 : names.length > 12 ? 25 : 32;
  return (
    <div style={{ position: 'absolute', right: 44, top: 200, width: 440, display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: size / 3, opacity }}>
      {names.map((name) => (
        <span key={name} style={{ fontFamily: MONO, fontSize: size, fontWeight: 700, color: '#fff', background: 'rgba(8, 10, 14, .9)', border: `1.5px solid ${ACCENT}88`, borderRadius: 9, opacity: !on.length || on.includes(name) ? 1 : 0.45, padding: `${size / 6}px ${size / 2.4}px` }}>
          {name}
        </span>
      ))}
    </div>
  );
};

/** The line of code, where the piano roll or the step sequencer is over it. */
const Code = ({ code, opacity }: { code: string; opacity: number }) => (
  <div style={{ position: 'absolute', left: 60, right: 60, top: 634, display: 'flex', justifyContent: 'center', opacity }}>
    <span style={{ fontFamily: MONO, fontSize: code.length > 70 ? 30 : 42, fontWeight: 700, color: '#fff', background: 'rgba(8, 10, 14, .96)', border: `2px solid ${ACCENT}`, borderRadius: 12, padding: '10px 26px', whiteSpace: 'pre' }}>{code}</span>
  </div>
);

/** One step, for as long as it is on screen; its frame 0 is the mark. */
export const Lesson = ({ take, dir, mark, handsOver, step, frames }: { take: Capture; dir: string; mark: Mark; handsOver: boolean; step?: LessonStep; frames: number }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const between = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  /** In from `at` and out before the end; a view that takes over from another, or hands over to one, stays up there. */
  const inAndOut = (at: number, until: number, over: number, out: number, easing?: (t: number) => number) =>
    (mark.swap ? 1 : interpolate(frame, [at, until], [0, 1], { ...between, easing })) * (handsOver ? 1 : interpolate(frame, [Math.max(until + 1, frames - over), Math.max(until + 2, frames - out)], [1, 0], { ...between, easing }));
  const show = (at: number) => inAndOut(at, at + 9, 6, 0);
  // Out of its place after a look at it there, and back before the next step.
  const grown = inAndOut(16, 32, 14, 2, Easing.inOut(Easing.cubic));
  const k = Math.max(width / take.window.w, height / take.window.h);
  const top = (height - take.window.h * k) / 2;
  const screen = (b: Rect): Rect => ({ x: b.x * k, y: b.y * k + top, w: b.w * k, h: b.h * k });
  const box = around(mark.cards);
  const line = mark.line && { ...mark.line, x: mark.line.x - 10, y: mark.line.y - 5, w: Math.min(mark.line.w + 20, take.window.w - mark.line.x - 12), h: mark.line.h + 10 };
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      {line ? <Frame box={screen(line)} opacity={show(0)} /> : null}
      {mark.cards.map((card) => (
        <Frame key={`${card.x}`} box={screen(card)} opacity={show(4)} />
      ))}
      {box ? <Large take={take} dir={dir} box={box} home={screen(box)} k={k} grown={grown} wide={(step?.functions.length ?? 0) > LONG ? BESIDE : STAGE.w} from={Math.round(mark.t * fps)} /> : null}
      {mark.code ? <Code code={mark.code} opacity={show(0)} /> : null}
      <Names names={mark.again && !mark.swap ? [] : (step?.functions ?? [])} on={mark.on ?? []} opacity={show(4)} />
    </AbsoluteFill>
  );
};
