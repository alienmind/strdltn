// The page of the virtual Push: what its hand sends, as the bytes of the device, and what it is told to show.
import { type Checks, isFlag, isIndex, listOf, messageProblem, within } from './messageCheck.ts';
import type { WavePart, WavePeaks } from './surfaceWaves.ts';
import type { ScreenView } from './controlSurface/screen/view.ts';

/** `push`: drawn as the device. `plain`: squares and sliders. */
export const SKINS = ['push', 'plain'] as const;
export type Skin = (typeof SKINS)[number];

export const isSkin = (value: unknown): value is Skin => (SKINS as readonly unknown[]).includes(value);

/** The lights, as the values the device was sent: a row of pads from the top, and each button by its controller. */
export interface SurfaceLights {
	pads: number[][];
	buttons: [controller: number, value: number][];
}

export type FromVirtualSurface = { type: 'ready' } | { type: 'hand'; messages: number[][] } | /** The waves of the parts are in sight, or not any more. */ { type: 'waves'; on: boolean } | { type: 'pick'; column: number };
export type ToVirtualSurface = { type: 'skin'; skin: Skin } | { type: 'lights'; lights: SurfaceLights } | { type: 'screen'; view: ScreenView } | { type: 'parts'; parts: WavePart[] } | { type: 'peaks'; peaks: WavePeaks };

const isByte = within(0, 255);
const CHECKS: Checks = { hand: { messages: listOf(listOf(isByte)) }, waves: { on: isFlag }, pick: { column: isIndex } };

export const virtualSurfaceProblem = (message: unknown): string | undefined => messageProblem(message, CHECKS);
