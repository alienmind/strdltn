// A clip under the hand of a control surface with no editor open: what its keys play into, and what a take writes. It is a tab
// of the clip editors (clips.ts) that draws nothing.
import type { Song } from '#host';
import { ArmSurface } from './armSurface';
import type { ClipTab } from './clipTab';

/** A clip a hand chose or launched: the song's cycle it started from, and the cycle of its string that plays there. */
export interface ClipSpot {
	clip: string;
	from: number;
	at: number;
}

export const newHandTab = (document: Song, label: string, clip: string | undefined): ClipTab => ({ surface: new ArmSurface(), document, label, ...(clip === undefined ? {} : { clip }), follow: false, from: 0, rows: [], writes: 0, octave: 0 });

/** The tab on the clip of the hand. A take under way keeps the one it started in, an editor in sight the bars it shows of the same clip. */
export function toSpot(tab: ClipTab, spot: ClipSpot | undefined): void {
	if (!spot || tab.recording || (tab.surface.visible && tab.clip === spot.clip)) return;
	if (tab.clip !== spot.clip) Object.assign(tab, { rows: [], steps: undefined, cycles: undefined, played: undefined });
	Object.assign(tab, { clip: spot.clip, from: spot.from, follow: false, spot });
}

/** Where the string of the tab's clip is at its first bar, when a hand launched it. */
export const spotCycle = ({ spot, clip, from }: ClipTab): number | undefined => (spot && spot.clip === clip && spot.from === from ? spot.at : undefined);
