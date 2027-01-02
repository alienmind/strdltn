// A new scene with the clips that play: the scene right after one of the song, and the clips put into it. The keys of the
// Session have it, and Duplicate and New of a Push when they work on scenes.
import type { Lane } from './arrangement.ts';
import type { ArrangementSection } from './controls.ts';
import type { BlockGesture } from './sessionBlock.ts';

export interface SceneCapture {
	/** Of the scene it comes after. */
	bars: number;
	gestures: BlockGesture[];
}

/** `playing`: the row of each part, -1 for none, which is silent in the new scene. The gestures count from the song that has the new scene already. */
export function sceneCapture(playing: readonly number[], below: number, { lanes, sections }: { lanes: readonly Lane[]; sections: readonly ArrangementSection[] }): SceneCapture | undefined {
	const scene = sections[below];
	if (!scene) return undefined;
	const to = scene.start + scene.cycles;
	const gestures = playing.flatMap((row, chain): BlockGesture[] => {
		const from = sections[row];
		const lane = lanes[chain];
		if (!lane?.form || lane.generated) return [];
		// A part of one plain string plays in every scene until it is told not to.
		if (!from) return lane.form === 'plain' ? [{ chain, part: lane.chain, gesture: { op: 'delete', start: to, bars: scene.cycles } }] : [];
		// Bars behind the new scene have moved by its length.
		const start = from.start < to ? from.start : from.start + scene.cycles;
		return [{ chain, part: lane.chain, gesture: { op: 'place', start, bars: from.cycles, to, newBars: scene.cycles } }];
	});
	return { bars: scene.cycles, gestures };
}
