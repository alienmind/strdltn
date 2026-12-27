import type { Capture } from '../src/Take';

type Speech = { from: number; to: number; at: number }[];
type Manifest = { take?: Capture; [scene: string]: unknown };
type Words = Record<string, { sentences: { end: number }[] }>;

export function heard(t: number, speech: Speech): number;
export function voiceEnd(manifest: Manifest, words: Words): number;
export const AIR: number;
export function takeFrames(manifest: Manifest, words: Words, options: { fps: number; endSeconds: number }): number;
