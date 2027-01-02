// What a hand can do to a scene, a part or a clip by its name on a control surface without letters: pick another name from a
// list, a color for a part, and another place. The names are the usual ones of a track; one that is taken gets a number.
import { TRACK_PALETTE } from '../colors.ts';
import { SCENE_NAMES } from '../scenes.ts';
import type { AddEntry } from './addTree.ts';

/** `label`: the name it has now. `taken`: the names of the others, which it cannot have. `at` of `count`: its place. */
export interface Named {
	kind: 'scene' | 'part' | 'clip';
	label: string;
	taken: readonly string[];
	at: number;
	count: number;
}

/** `by`: one place on, or back. */
export type NameChoice = { type: 'name'; name: string } | { type: 'color'; color: string } | { type: 'place'; by: 1 | -1 };

const CLIPS = ['Main', 'Intro', 'Build', 'Drop', 'Break', 'Fill', 'Variation', 'Half', 'Busy', 'Sparse', 'Low', 'High', 'Outro'];
const PARTS: Record<string, readonly string[]> = {
	Drums: ['kick', 'snare', 'clap', 'hats', 'ride', 'toms', 'perc', 'drums', 'break', 'rumble'],
	Low: ['bass', 'sub', 'acid', 'reese'],
	Melody: ['lead', 'arp', 'pluck', 'keys', 'piano', 'strings', 'bells', 'melody'],
	Chords: ['chords', 'pad', 'stab', 'organ'],
	Voice: ['vocals', 'choir', 'chops'],
	More: ['texture', 'noise', 'riser', 'impact', 'fx', 'audio'],
};

/** `Drop`, or `Drop2` and so on when another one has that name. */
export function freeName(name: string, taken: readonly string[]): string {
	if (!taken.includes(name)) return name;
	for (let n = 2; ; n++) if (!taken.includes(`${name}${n}`)) return `${name}${n}`;
}

export function nameTree({ kind, label, taken, at, count }: Named): AddEntry[] {
	const names = (all: readonly string[]) => (): AddEntry[] => all.map((one) => freeName(one, taken)).filter((name) => name !== label).map((name) => ({ label: name, choice: { type: 'name', name } }));
	const grouped = (): AddEntry[] => Object.entries(PARTS).map(([group, all]) => ({ label: group, entries: names(all) }));
	const place = (words: string, by: 1 | -1): AddEntry[] => (at + by < 0 || at + by >= count ? [] : [{ label: words, choice: { type: 'place', by } }]);
	const [back, on] = kind === 'scene' ? ['Move up', 'Move down'] : ['Move left', 'Move right'];
	return [
		{ label: 'Name', detail: `now ${label}`, entries: kind === 'part' ? grouped : names(kind === 'scene' ? SCENE_NAMES : CLIPS) },
		...(kind === 'part' ? [{ label: 'Color', entries: (): AddEntry[] => TRACK_PALETTE.map(({ name, hex }) => ({ label: name, color: hex, choice: { type: 'color', color: name } })) }] : []),
		...(kind === 'clip' ? [] : [...place(back, -1), ...place(on, 1)]),
	];
}
