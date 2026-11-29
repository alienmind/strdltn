import { Composition, staticFile } from 'remotion';
import config from '../video.config.json';
import script from '../script.json';
import walkthrough from '../walkthrough.json';
import { Promo, type PromoProps, type SceneData } from './Promo';
import { Showcase, type ShowcaseProps } from './Showcase';
import type { Capture } from './Take';
import { Walkthrough, type WalkScene, type WalkthroughProps } from './Walkthrough';

const CLOSE_AIR = 2.4; // seconds the end card stays after its line

async function json<T>(path: string): Promise<T> {
  const res = await fetch(staticFile(path));
  if (!res.ok) throw new Error(`Missing asset ${path}: run the voice and capture steps first`);
  return (await res.json()) as T;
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
  {/* The walkthrough: rendered with --public-dir=../tmp/walkthrough. */}
  <Composition
    id="Walkthrough"
    component={Walkthrough}
    fps={config.fps}
    width={config.width}
    height={config.height}
    durationInFrames={config.fps * 60}
    defaultProps={{ scenes: [], endSeconds: 6 } satisfies WalkthroughProps}
    calculateMetadata={async () => {
      const captures = await json<Record<string, Capture>>('captures/manifest.json');
      const voice = await json<Record<string, number>>(`voice/${config.voice}/durations.json`);
      let from = 0;
      const scenes: WalkScene[] = walkthrough.scenes
        .filter((s) => captures[s.id])
        .map((s) => {
          const take = captures[s.id];
          const scene: WalkScene = { id: s.id, title: s.title, text: s.voice, from, frames: take.frames.length, voiceSeconds: voice[s.id] ?? 0, take };
          from += take.frames.length;
          return scene;
        });
      return { durationInFrames: Math.max(1, from), props: { scenes, endSeconds: 6 } };
    }}
  />
  </>
);
