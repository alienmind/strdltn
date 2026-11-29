// The promo (video/script.json): the captured scenes with their camera, cursor and captions, the voice per scene,
// and the demo song from its DROP under all of it, stepping back while the voice speaks (doc/VIDEO.md, "Sound").
import { AbsoluteFill, Audio, Sequence, staticFile, useVideoConfig } from 'remotion';
import config from '../video.config.json';
import { Caption, EndCard, Take, type Capture } from './Take';

export interface SceneData {
  id: string;
  text: string;
  /** First frame of the scene on the timeline. */
  from: number;
  frames: number;
  voiceSeconds: number;
  /** The scene's capture, or null for a scene with none (the end card). */
  take: Capture | null;
}

// A type alias, not an interface: Remotion wants props assignable to Record<string, unknown>.
export type PromoProps = {
  scenes: SceneData[];
};

export const VOICE_DELAY = 0.3; // seconds of picture before the line starts
// The song's level: up in the open and on the end card, down under the voice. A sidechain without analysis: the
// composition knows when each line starts and ends, so the volume is a function of time with 0.25 s ramps.
// Under the voice a little lower since the voice was brought up (2026-11-29): the words on top, the song still there.
const MUSIC = { open: 0.8, underVoice: 0.15 };

export const Promo = ({ scenes }: PromoProps) => {
  const { fps, durationInFrames } = useVideoConfig();

  const voiceWindows = scenes.map((s) => [s.from / fps + VOICE_DELAY, s.from / fps + VOICE_DELAY + s.voiceSeconds] as const);
  const ramp = 0.25;
  const duck = (t: number, [a, b]: readonly [number, number]) =>
    Math.min(1, Math.max(0, Math.min((t - (a - ramp)) / ramp, (b + ramp - t) / ramp)));
  const musicVolume = (frame: number) => {
    const t = frame / fps;
    const underVoice = Math.max(0, ...voiceWindows.map((w) => duck(t, w)));
    const v = MUSIC.open + (MUSIC.underVoice - MUSIC.open) * underVoice;
    const fade = Math.min(1, t / 0.8, (durationInFrames / fps - t) / 1.5);
    return Math.max(0, v * fade);
  };

  return (
    <AbsoluteFill style={{ backgroundColor: '#0a0a0a' }}>
      {scenes.map((scene) => (
        <Sequence key={scene.id} from={scene.from} durationInFrames={scene.frames}>
          {scene.take ? <Take take={scene.take} dir={`captures/${scene.id}`} /> : <EndCard frames={scene.frames} />}
          {scene.take ? <Caption text={scene.text} voiceSeconds={scene.voiceSeconds} delay={VOICE_DELAY} take={scene.take} /> : null}
          <Sequence from={Math.round(VOICE_DELAY * fps)}>
            <Audio src={staticFile(`voice/${config.voice}/${scene.id}.wav`)} />
          </Sequence>
        </Sequence>
      ))}
      <Audio src={staticFile(`song/${config.song.replace(/\.strudel$/, '.wav')}`)} startFrom={Math.round(config.songStart * fps)} volume={musicVolume} />
    </AbsoluteFill>
  );
};
