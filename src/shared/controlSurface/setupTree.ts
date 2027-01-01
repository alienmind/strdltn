// The menus of Scale and Fixed Length: the key and the scale of the song, how the pads lay its notes out, and how long a new
// clip is.
import { SCALE_MODES } from '../pianoroll.ts';
import { SCALE_ROOTS, scaleLabel, scaleParts, scaleValue } from '../songScale.ts';
import { CLIP_BARS } from './clipButtons.ts';
import type { AddEntry } from './addTree.ts';

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function scaleTree(now: string, chromatic: boolean): AddEntry[] {
	const { root, mode } = scaleParts(now);
	const entry = (label: string, value: string): AddEntry => ({ label, detail: `${scaleLabel(value)}${value === scaleValue(root, mode) ? ', now' : ''}`, choice: { type: 'scale', value } });
	return [
		{ label: 'Key', detail: `${capital(root)} now`, entries: () => SCALE_ROOTS.map((one) => entry(capital(one), scaleValue(one, mode))) },
		{ label: 'Scale', detail: `${capital(mode)} now`, entries: () => SCALE_MODES.map((one) => entry(capital(one), scaleValue(root, one))) },
		chromatic
			? { label: 'In key', detail: 'Only the notes of the scale on the pads', choice: { type: 'chromatic', on: false } }
			: { label: 'Chromatic', detail: 'Every note on the pads, those of the scale lit', choice: { type: 'chromatic', on: true } },
	];
}

const named = (bars: number) => `${bars} bar${bars === 1 ? '' : 's'}`;

export const lengthTree = (now: number): AddEntry[] => CLIP_BARS.map((bars) => ({ label: named(bars), detail: `New makes a clip of ${named(bars)}${bars === now ? ', as now' : ''}`, choice: { type: 'bars', bars } }));
