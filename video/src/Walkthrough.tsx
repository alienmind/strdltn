// The walkthrough (video/walkthrough.json): the captured scenes one after the other, each with its own sound (the
// song as the scene played it, recorded with the picture), the voice over it with the sound ducked under the
// voice, captions, the chapter's title, the camera and the cursor. A title over the start; the end card over the
// last seconds of the last scene, whose sound plays on under it (doc/VIDEO.md, "Recordings").
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import config from '../video.config.json';
import { ACCENT, Caption, EndCard, FONT, Take, type Capture } from './Take';

export interface WalkScene {
  id: string;
  title: string;
  text: string;
  from: number;
  frames: number;
  voiceSeconds: number;
  take: Capture;
}

export type WalkthroughProps = {
  scenes: WalkScene[];
  /** Seconds of the end card, over the end of the last scene. */
  endSeconds: number;
};

const VOICE_DELAY = 0.3;
// The scene's own sound: up where nobody speaks, down under the voice, with 0.3 s ramps.
// Under the voice a little lower since the voice was brought up (2026-11-29).
const SOUND = { open: 0.85, underVoice: 0.18 };

const Title = ({ frames }: { frames: number }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [8, 24, frames - 20, frames], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', fontFamily: FONT, opacity: o }}>
      <div style={{ background: 'rgba(8, 10, 14, 0.82)', padding: '34px 64px', borderRadius: 22, textAlign: 'center', boxShadow: '0 10px 50px rgba(0,0,0,.5)' }}>
        <div style={{ fontSize: 92, fontWeight: 800, color: '#fff', letterSpacing: -1 }}>
          <span style={{ color: ACCENT }}>[str]</span>dltn Live<span style={{ color: ACCENT }}>[code]</span>
        </div>
        <div style={{ fontSize: 38, fontWeight: 500, color: '#ddd', marginTop: 10 }}>A tour of the VS Code extension</div>
      </div>
    </AbsoluteFill>
  );
};

const Chapter = ({ index, title }: { index: number; title: string }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [4, 14, 100, 115], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <div style={{ position: 'absolute', left: 48, top: 40, opacity: o, background: 'rgba(8, 10, 14, 0.82)', color: '#fff', padding: '12px 26px', borderRadius: 14, fontSize: 34, fontWeight: 700, transform: `translateX(${(1 - o) * -16}px)` }}>
        <span style={{ color: ACCENT, marginRight: 14 }}>{index}</span>
        {title}
      </div>
    </AbsoluteFill>
  );
};

export const Walkthrough = ({ scenes, endSeconds }: WalkthroughProps) => {
  const { fps } = useVideoConfig();
  const last = scenes[scenes.length - 1];
  const endFrames = Math.round(endSeconds * fps);
  return (
    <AbsoluteFill style={{ backgroundColor: '#0a0a0a' }}>
      {scenes.map((scene, i) => {
        const a = VOICE_DELAY;
        const b = VOICE_DELAY + scene.voiceSeconds;
        const ramp = 0.3;
        const end = scene.frames / fps;
        const volume = (frame: number, offset: number) => {
          const t = frame / fps + offset;
          const under = Math.min(1, Math.max(0, Math.min((t - (a - ramp)) / ramp, (b + ramp - t) / ramp)));
          const v = SOUND.open + (SOUND.underVoice - SOUND.open) * under;
          // Short fades at the cuts between scenes, so a cut in the sound does not click.
          const fade = Math.min(1, t / 0.25, (end - t) / 0.4);
          return Math.max(0, v * fade);
        };
        return (
          <Sequence key={scene.id} from={scene.from} durationInFrames={scene.frames}>
            <Take take={scene.take} dir={`captures/${scene.id}`} />
            <Caption text={scene.text} voiceSeconds={scene.voiceSeconds} delay={VOICE_DELAY} take={scene.take} />
            {i > 0 ? <Chapter index={i} title={scene.title} /> : null}
            {i === 0 ? (
              <Sequence durationInFrames={Math.round(4.5 * fps)}>
                <Title frames={Math.round(4.5 * fps)} />
              </Sequence>
            ) : null}
            <Sequence from={Math.round(VOICE_DELAY * fps)}>
              <Audio src={staticFile(`voice/${config.voice}/${scene.id}.wav`)} />
            </Sequence>
            {scene.take.audio.map((part) => (
              <Sequence key={part.file} from={Math.max(0, Math.round(part.offset * fps))}>
                <Audio src={staticFile(`audio/${part.file}`)} volume={(f) => volume(f, part.offset)} />
              </Sequence>
            ))}
          </Sequence>
        );
      })}
      <Sequence from={last.from + last.frames - endFrames} durationInFrames={endFrames}>
        <EndCard frames={endFrames} />
      </Sequence>
    </AbsoluteFill>
  );
};
