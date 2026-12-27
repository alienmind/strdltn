// The walkthrough (video/walkthrough.json): one take of the window from the first scene to the last, with its own
// sound (the songs as the scenes played them, never restarted between scenes), the voice of each scene at the
// moment the scene started, the sound ducked under every voice, captions, the chapter's title, the camera and the
// cursor. A title over the start; the end card over the last seconds, the song playing on under it (doc/VIDEO.md,
// "Recordings"). The FM-1 video is made the same way.
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import config from '../video.config.json';
import { Lesson, type LessonStep } from './Lesson';
import { ACCENT, Caption, EndCard, FONT, Take, type Capture, type Language, type Sentence } from './Take';

/** A stretch of a scene's voice: `from` to `to` in its wav, heard from second `at` of the scene (video/scripts/cues.cjs). */
export type Stretch = { from: number; to: number; at: number };

export interface WalkScene {
  id: string;
  title: string;
  text: string;
  /** The frame of the take where the scene starts, and how many frames it has until the next one. */
  from: number;
  frames: number;
  voiceSeconds: number;
  /** The voice cut where it waits for a gesture; one stretch when it never does. */
  speech: Stretch[];
  /** Each sentence with its seconds in the scene, from words.json; empty for a voice without it. */
  sentences: Sentence[];
}

export type WalkthroughProps = {
  take: Capture | null;
  scenes: WalkScene[];
  /** Seconds of the end card, over the end of the take. */
  endSeconds: number;
  /** The second the last word is over: the end card waits for it. */
  endAfter?: number;
  /** The big title over the start. */
  /** In place of the product's name in it: a tutorial is about its subject. */
  heading?: string;
  subtitle?: string;
  /** The language of the end card; English when not given. */
  language?: Language;
  /** Chapter numbers and titles: off for the FM-1 video. */
  chapters?: boolean;
  /** Whether a chapter's title has its number before it. */
  numbered?: boolean;
  /** The steps of a tutorial, drawn over the take where it has marks for them. */
  steps?: LessonStep[];
  /** How loud the take is where nobody speaks, and under the voice. */
  sound?: { open: number; underVoice: number };
};

// The take's own sound: up where nobody speaks, down under the voice, with 0.3 s ramps.
const LEVELS = { open: 0.85, underVoice: 0.18 };
const SHORT_WAIT = 2;

const Title = ({ frames, heading, subtitle }: { frames: number; heading: string; subtitle: string }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [8, 24, frames - 20, frames], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', fontFamily: FONT, opacity: o }}>
      <div style={{ background: 'rgba(8, 10, 14, 0.82)', padding: '34px 64px', borderRadius: 22, textAlign: 'center', boxShadow: '0 10px 50px rgba(0,0,0,.5)' }}>
        <div style={{ fontSize: 92, fontWeight: 800, color: '#fff', letterSpacing: -1 }}>
          {heading.split(/(\[\w+\])/).map((piece) => (
            <span key={piece} style={piece.startsWith('[') ? { color: ACCENT } : undefined}>
              {piece}
            </span>
          ))}
        </div>
        <div style={{ fontSize: 38, fontWeight: 500, color: '#ddd', marginTop: 10 }}>{subtitle}</div>
      </div>
    </AbsoluteFill>
  );
};

const Chapter = ({ index, title }: { index?: number; title: string }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [4, 14, 100, 115], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <div style={{ position: 'absolute', left: 48, top: 40, opacity: o, background: 'rgba(8, 10, 14, 0.82)', color: '#fff', padding: '12px 26px', borderRadius: 14, fontSize: 34, fontWeight: 700, transform: `translateX(${(1 - o) * -16}px)` }}>
        {index === undefined ? null : <span style={{ color: ACCENT, marginRight: 14 }}>{index}</span>}
        {title}
      </div>
    </AbsoluteFill>
  );
};

/** The take as a scene sees it: its camera wishes in the scene's own time, for the caption to stay out of the way. */
const shifted = (take: Capture, seconds: number): Capture => ({ ...take, zoom: take.zoom.map((z) => ({ ...z, t: z.t - seconds })) });

export const Walkthrough = ({ take, scenes, endSeconds, endAfter = 0, heading = '[str]dltn Live[code]', subtitle = 'A tour of the VS Code extension', language = 'en', chapters = true, numbered = true, steps = [], sound: SOUND = LEVELS }: WalkthroughProps) => {
  const fps = config.fps;
  if (!take) return <AbsoluteFill style={{ backgroundColor: '#0a0a0a' }} />;
  const total = take.frames.length;
  const endFrames = Math.max(1, Math.min(Math.round(endSeconds * fps), total - Math.round(endAfter * fps)));
  // Where a voice speaks, in seconds of the take: its sentences, or the whole file of a voice without their times.
  const voices = scenes.flatMap((s) =>
    s.sentences.length
      ? s.sentences.map(({ start, end }) => ({ a: s.from / fps + start, b: s.from / fps + end }))
      : s.speech.map(({ from, to, at }) => ({ a: s.from / fps + at, b: s.from / fps + at + to - from })),
  );
  // A tutorial stops speaking for its listener to hear one change.
  const shortWait = steps.length ? 1.2 : SHORT_WAIT;
  // A short wait of the voice keeps the music down: up and down again within a sentence would pump.
  for (let i = 1; i < voices.length; i++) if (voices[i].a - voices[i - 1].b < shortWait) voices[i - 1].b = voices[i].a;
  const ramp = 0.3;
  // Where two parts overlap, a song switch (driver.cjs, switchSong): the old one fades out and the new one in across
  // the overlap, equal power, so the music never halts (the maintainer, 2026-11-29).
  const parts = take.audio.map((p) => ({ ...p, end: p.offset + (p.seconds ?? total / fps) }));
  // Where a part ends before the next one starts, the engine went away (Ctrl+Alt+M opens the song in another editor,
  // and the sound does not cross yet): a second out and a second in, so the music fades there instead of halting.
  const GAP_FADE = 1;
  const fades = parts.map((p) => {
    const overlapIn = Math.max(0, ...parts.filter((q) => q.offset < p.offset && q.end > p.offset).map((q) => q.end - p.offset));
    const overlapOut = Math.max(0, ...parts.filter((q) => q.offset > p.offset && q.offset < p.end).map((q) => p.end - q.offset));
    const gapBefore = p.offset > 0.5 && !overlapIn;
    const gapAfter = p.end < total / fps - 2 && !overlapOut;
    return { in: overlapIn || (gapBefore ? Math.min(GAP_FADE, (p.end - p.offset) / 3) : 0), out: overlapOut || (gapAfter ? Math.min(GAP_FADE, (p.end - p.offset) / 3) : 0) };
  });
  const volume = (frame: number, index: number) => {
    const { offset, end } = parts[index];
    const t = frame / fps + offset;
    let under = 0;
    for (const { a, b } of voices) under = Math.max(under, Math.min(1, Math.max(0, Math.min((t - (a - ramp)) / ramp, (b + ramp - t) / ramp))));
    const v = SOUND.open + (SOUND.underVoice - SOUND.open) * under;
    // In: over the overlap with the song before, else 50 ms so a part does not click. Out: over the overlap with the
    // song after, and 1.5 s at the end of the take.
    const fin = Math.min(1, Math.max(0, (t - offset) / Math.max(0.05, fades[index].in)));
    const fout = fades[index].out > 0 ? Math.min(1, Math.max(0, (end - t) / fades[index].out)) : 1;
    const fade = Math.sqrt(fin) * Math.sqrt(fout) * Math.min(1, Math.max(0, (total / fps - t) / 1.5));
    return Math.max(0, v * fade);
  };
  return (
    <AbsoluteFill style={{ backgroundColor: '#0a0a0a' }}>
      <Take take={take} dir="captures/take" />
      {(take.marks ?? []).map((mark, i, marks) => {
        const from = Math.round(mark.t * fps);
        // To the next step's edit, which comes about half a second before its mark; a view that takes over does so at its mark.
        const next = marks[i + 1];
        const until = !next ? total / fps - endFrames / fps : next.swap ? next.t : next.t - 0.5;
        const frames = Math.max(next?.swap ? 1 : 12, Math.round(until * fps) - from);
        return (
          <Sequence key={mark.t} from={from} durationInFrames={frames}>
            <Lesson take={take} dir="captures/take" mark={mark} handsOver={!!next?.swap} step={steps.find((s) => s.part === mark.step)} frames={frames} />
          </Sequence>
        );
      })}
      {scenes.map((scene, i) => (
        <Sequence key={scene.id} from={scene.from} durationInFrames={Math.max(1, scene.frames)}>
          <Caption text={scene.text} voiceSeconds={scene.voiceSeconds} delay={config.voiceDelay} sentences={scene.sentences} small={steps.length > 0} take={shifted(take, scene.from / fps)} />
          {chapters && i > 0 && scene.title ? <Chapter {...(numbered ? { index: i } : {})} title={scene.title} /> : null}
          {scene.speech.map(({ from, to, at }) => (
            <Sequence key={from} from={Math.round(at * fps)} durationInFrames={Math.max(1, Math.round((to - from) * fps))}>
              <Audio src={staticFile(`voice/${config.voice}/${scene.id}.wav`)} trimBefore={Math.round(from * fps)} />
            </Sequence>
          ))}
        </Sequence>
      ))}
      <Sequence durationInFrames={Math.round(4.5 * fps)}>
        <Title frames={Math.round(4.5 * fps)} heading={heading} subtitle={subtitle} />
      </Sequence>
      {take.audio.map((part, i) => (
        <Sequence key={part.file} from={Math.max(0, Math.round(part.offset * fps))}>
          <Audio src={staticFile(`audio/${part.file}`)} volume={(f) => volume(f, i)} />
        </Sequence>
      ))}
      <Sequence from={Math.max(0, total - endFrames)} durationInFrames={endFrames}>
        <EndCard frames={endFrames} language={language} />
      </Sequence>
    </AbsoluteFill>
  );
};
