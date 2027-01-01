import type { ScreenView } from '../shared/controlSurface/screen/view.ts';
import type { SurfaceLights } from '../shared/virtualSurface.ts';
import type { SidePart, SidePeaks } from '../shared/surfaceSides.ts';
import type { Send } from './hand.ts';
import type { SideHand } from './sides.ts';

/** A look of the virtual Push. */
export interface MountedSkin {
	lights(lights: SurfaceLights): void;
	screen(view: ScreenView): void;
	/** The parts and what is heard of them, for a skin with room for more than the device. */
	parts?(parts: readonly SidePart[]): void;
	peaks?(peaks: SidePeaks): void;
}

export type MountSkin = (root: HTMLElement, send: Send, side: SideHand) => MountedSkin;
