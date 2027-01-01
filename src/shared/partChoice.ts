// Which parts the Devices and the Faders show: the one chosen (at the cursor, or by a click on its name), every part, or
// the parts that play in the section where the song is.
import { type Clip, type Lane, sectionAt, songPosition } from './arrangement.ts';
import type { ClipLaunchView } from './clipLaunch.ts';
import type { ArrangementSection } from './controls.ts';

export type PartsMode = 'chosen' | 'playing' | 'all' | 'shared';
export type PartsView = 'devices' | 'mixer';

/** The choices that are not a part by its name, as the list has them over the parts. `only`: for that view alone. */
export const PARTS_MODES: { mode: Exclude<PartsMode, 'chosen'>; label: string; detail: string; only?: PartsView }[] = [
	{ mode: 'all', label: 'All parts', detail: 'Every part of the song' },
	{ mode: 'playing', label: 'Playing now', detail: 'The parts of the section where the song is, and the clips launched by hand' },
	{ mode: 'shared', label: 'Shared', detail: 'The functions of the song, for any part to call', only: 'devices' },
];
export const isPartsMode = (value: unknown): value is PartsMode => value === 'chosen' || PARTS_MODES.some(({ mode }) => mode === value);

/** What the Devices or the Faders show of a song. */
export interface PartChoice {
	mode: PartsMode;
	/** The parts in the song's order; `shown`: the view shows it. */
	parts: { name: string; shown: boolean }[];
}

/** That in a few words, for the place line and the head of the view. Empty without a part. */
export function shownParts({ mode, parts }: PartChoice): string {
	const shown = parts.filter((part) => part.shown);
	const [first] = shown;
	if (!parts.length && mode !== 'shared') return '';
	if (mode !== 'chosen') return PARTS_MODES.find((one) => one.mode === mode)?.label ?? '';
	if (!first) return 'No part';
	if (shown.length === 1) return first.name;
	return shown.length === parts.length ? 'All parts' : `${first.name} +${shown.length - 1}`;
}

export interface PlayingSong {
	/** The parts of the grid, each with the chain it belongs to: the members of a stack share one. */
	parts: readonly { chain: number }[];
	lanes: readonly Lane[];
	sections: ArrangementSection[];
}

const meets = (clip: Clip, section: ArrangementSection) => clip.start < section.start + section.cycles && clip.start + clip.bars > section.start;

/**
 * The chains that play in the section at `cycle` (the first section while the song is stopped). A part launched by hand
 * plays its clip, or nothing when it was stopped by hand. Undefined when no lane has a clip: the parts were not sampled.
 */
export function playingChains({ parts, lanes, sections }: PlayingSong, cycle: number | undefined, launches: readonly ClipLaunchView[]): number[] | undefined {
	if (!lanes.some((lane) => lane.clips.length)) return undefined;
	const section = sections[cycle === undefined ? 0 : sectionAt(sections, cycle)];
	const at = songPosition(cycle ?? 0, sections);
	const plays = (lane: Lane) => {
		const own = launches.find((launch) => launch.chain === lane.chain && cycle !== undefined && launch.at <= cycle);
		if (own) return own.clip !== undefined || own.section !== undefined;
		return lane.clips.some((clip) => (section ? meets(clip, section) : clip.start <= at && at < clip.start + clip.bars));
	};
	return [...new Set(parts.flatMap(({ chain }, i) => (lanes[i] && plays(lanes[i]) ? [chain] : [])))].sort((a, b) => a - b);
}
