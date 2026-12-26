import { Composition, staticFile } from 'remotion';
import config from '../video.config.json';
import script from '../script.json';
import fm1 from '../fm1.json';
import daw from '../strdltn-v0.8.0.json';
import walkthrough from '../walkthrough.json';
import { Promo, type PromoProps, type SceneData } from './Promo';
import { Showcase, type ShowcaseProps } from './Showcase';
import type { LessonStep } from './Lesson';
import type { Capture } from './Take';
import { Walkthrough, type Stretch, type WalkScene, type WalkthroughProps } from './Walkthrough';

const CLOSE_AIR = 2.4; // seconds the end card stays after its line

async function json<T>(path: string): Promise<T> {
  const res = await fetch(staticFile(path));
  if (!res.ok) throw new Error(`Missing asset ${path}: run the voice and capture steps first`);
  return (await res.json()) as T;
}

type OneTakeManifest = Record<string, { start: number; end?: number; speech?: Stretch[] }> & { take?: Capture };
/** What a second render of the same take says in another language: `--props={"language":"de"}`. */
type Translation = { heading?: string; subtitle?: string; titles?: Record<string, string> };
type Script = { numbered?: boolean; translations?: Record<string, Translation>; recording: string; heading?: string; subtitle?: string; language?: WalkthroughProps['language']; endSeconds?: number; sound?: WalkthroughProps['sound']; scenes: { id: string; voice: string; title?: string; steps?: unknown[] }[] };
/** The steps of a tutorial's script; another script's are notes in words. */
const lessons = (script: Script) => script.scenes.flatMap((s) => (s.steps ?? []).filter((step): step is LessonStep => typeof step === 'object' && step !== null && 'part' in step));
/** words.json, written by the voice script: the sentences of each scene with their seconds in its wav. */
type Words = Record<string, { sentences: { text: string; start: number; end: number }[] }>;

/** The second of the scene where second `t` of its voice is heard. */
function heard(t: number, speech: Stretch[]) {
  const stretch = speech.findLast((s) => s.from <= t) ?? speech[0];
  return stretch.at + t - stretch.from;
}

/** A one-take recording (capture.mjs, ONE_TAKE): the take, and each scene from its mark to the next one. */
async function oneTake(list: { id: string; voice: string; title?: string }[], extra: Partial<WalkthroughProps>) {
  const manifest = await json<OneTakeManifest>('captures/manifest.json');
  const silent = list.every((s) => !s.voice);
  const voice = silent ? {} : await json<Record<string, number>>(`voice/${config.voice}/durations.json`);
  // A voice made before words.json has none: its captions go by the length of the sentences.
  const words: Words = silent ? {} : await json<Words>(`voice/${config.voice}/words.json`).catch(() => ({}));
  const recorded = manifest.take ?? null;
  // The picture runs on while the sound is saved, minutes for a long take: the video ends with its sound.
  const heardTo = Math.max(...(recorded?.audio ?? []).map((a) => (a.seconds ? a.offset + a.seconds : Infinity)));
  const total = recorded ? Math.min(recorded.frames.length, Math.ceil(heardTo * config.fps)) : 1;
  const take = recorded && { ...recorded, frames: recorded.frames.slice(0, total) };
  const marked = list.filter((s) => manifest[s.id] && typeof manifest[s.id].start === 'number');
  const scenes: WalkScene[] = marked.map((s, i) => {
    const from = Math.round(manifest[s.id].start * config.fps);
    const next = i + 1 < marked.length ? Math.round(manifest[marked[i + 1].id].start * config.fps) : total;
    const voiceSeconds = voice[s.id] ?? 0;
    const speech = manifest[s.id].speech ?? (silent ? [] : [{ from: 0, to: voiceSeconds, at: config.voiceDelay }]);
    const sentences = (words[s.id]?.sentences ?? []).map(({ text, start, end }) => ({ text, start: heard(start, speech), end: heard(end, speech) }));
    return { id: s.id, title: s.title ?? '', text: s.voice, from, frames: next - from, voiceSeconds, speech, sentences };
  });
  return { durationInFrames: Math.max(1, total), props: { take, scenes, endSeconds: 6, ...extra } };
}

export const Root = () => (
  <>
  {/* The showcase: one take of the demo, from video/scripts/showcase.mjs, rendered with --public-dir=../tmp/showcase. */}
  <Composition
    id="Showcase"
    component={Showcase}
    fps={30}
    width={1920}
    height={1080}
    durationInFrames={30 * 60}
    defaultProps={{ frames: [], fps: 30, audioOffset: 0, window: { w: 1920, h: 1080 }, cursor: [], zoom: [] } satisfies ShowcaseProps}
    calculateMetadata={async () => {
      const take = await json<ShowcaseProps>('manifest.json');
      // The video is as big as the page the take was laid out at (2560x1440 by default).
      return { durationInFrames: take.durationInFrames ?? take.frames.length, width: take.window.w, height: take.window.h, props: take };
    }}
  />
  <Composition
    id="Promo"
    component={Promo}
    fps={config.fps}
    width={config.width}
    height={config.height}
    durationInFrames={config.fps * 45}
    defaultProps={{ scenes: [] } satisfies PromoProps}
    calculateMetadata={async () => {
      const captures = await json<Record<string, Capture>>('captures/manifest.json');
      const voice = await json<Record<string, number>>(`voice/${config.voice}/durations.json`);
      let from = 0;
      const scenes: SceneData[] = script.scenes.map((s) => {
        const capture = captures[s.id];
        const voiceSeconds = voice[s.id] ?? 0;
        const frames = capture ? capture.frames.length : Math.round((voiceSeconds + CLOSE_AIR) * config.fps);
        const scene: SceneData = { id: s.id, text: s.voice, from, frames, voiceSeconds, take: capture ?? null };
        from += frames;
        return scene;
      });
      return { durationInFrames: from, props: { scenes } };
    }}
  />
  {/* The walkthrough: one take, rendered with --public-dir=../tmp/walkthrough. */}
  <Composition
    id="Walkthrough"
    component={Walkthrough}
    fps={config.fps}
    width={config.width}
    height={config.height}
    durationInFrames={config.fps * 60}
    defaultProps={{ take: null, scenes: [], endSeconds: 6 } satisfies WalkthroughProps}
    calculateMetadata={() => oneTake(walkthrough.scenes, { endSeconds: 6 })}
  />
  {/* The FM-1 video: one take of the FM-1 example, rendered with --public-dir=../tmp/fm1. */}
  <Composition
    id="Fm1"
    component={Walkthrough}
    fps={config.fps}
    width={config.width}
    height={config.height}
    durationInFrames={config.fps * 60}
    defaultProps={{ take: null, scenes: [], endSeconds: 5 } satisfies WalkthroughProps}
    calculateMetadata={() => oneTake(fm1.scenes, { endSeconds: 5, subtitle: 'FM-1 features', chapters: false })}
  />
  {/* Any one-take recording, by the script that capture.mjs left in its folder: --public-dir=../tmp/<recording>. */}
  <Composition
    id="OneTake"
    component={Walkthrough}
    fps={config.fps}
    width={config.width}
    height={config.height}
    durationInFrames={config.fps * 60}
    defaultProps={{ take: null, scenes: [], endSeconds: 5 } satisfies WalkthroughProps}
    calculateMetadata={async ({ props }) => {
      const script = await json<Script>('script.json');
      const { titles, ...other } = (props.language && script.translations?.[props.language]) || {};
      const { heading, subtitle } = { ...script, ...other };
      const language = props.language ?? script.language;
      const scenes = script.scenes.map((s) => ({ ...s, title: titles?.[s.id] ?? s.title }));
      return oneTake(scenes, { endSeconds: script.endSeconds ?? 5, ...(heading ? { heading } : {}), ...(subtitle ? { subtitle } : {}), ...(language ? { language } : {}), numbered: script.numbered ?? true, chapters: script.scenes.some((s) => s.title), steps: lessons(script), ...(script.sound ? { sound: script.sound } : {}) });
    }}
  />
  {/* The 0.8 video, from editor to DAW: one take of the video song, rendered with --public-dir=../tmp/daw. */}
  <Composition
    id="Daw"
    component={Walkthrough}
    fps={config.fps}
    width={config.width}
    height={config.height}
    durationInFrames={config.fps * 60}
    defaultProps={{ take: null, scenes: [], endSeconds: 5 } satisfies WalkthroughProps}
    calculateMetadata={() => oneTake(daw.scenes, { endSeconds: 5, subtitle: 'From editor to DAW', chapters: false })}
  />
  </>
);
