import type { ScreenView } from '../shared/controlSurface/screen/view.ts';
import type { SurfaceLights } from '../shared/virtualSurface.ts';
import type { Send } from './hand.ts';

/** A look of the virtual Push. */
export interface MountedSkin {
	lights(lights: SurfaceLights): void;
	screen(view: ScreenView): void;
}

export type MountSkin = (root: HTMLElement, send: Send) => MountedSkin;
