// What the pieces of a clip editor share: the part's model from the host, the clock, the recording, the theme's colors,
// and the way back to the host. The editor (editor.ts) owns one of these and hands it to the piano roll, the step
// sequencer and the record bar.
import type { ClipModel, FromClip, RecordView } from '../shared/clipView.ts';
import { el } from '../ui/dom.ts';

/** The colors the canvas reads from CSS (`.probe-<name>` in clip.css). */
export const PROBES = ['bg', 'fg', 'dim', 'bar', 'beat', 'sub', 'shade', 'play', 'solo', 'midi', 'rec', 'keyWhite', 'keyBlack', 'border', 'ghost', 'onAccent', 'edge'] as const;
export type ClipColors = Record<(typeof PROBES)[number], string>;

export interface ClipState {
	model?: ClipModel;
	/** Why the host did not write the last change. */
	refused?: string;
	playing: boolean;
	clock?: { cycle: number; cps: number; at: number };
	/** The recording as the host last sent it; `off` while not armed. */
	record: RecordView;
}

export function newClipState(): ClipState {
	return { playing: false, record: { phase: 'off', overdub: false, notes: [], hits: [], octave: 0 } };
}

export const isArmed = (state: ClipState) => state.record.phase !== 'off';

/** Where the playhead is in the clip, in cycles from its first shown cycle; undefined while the song does not play. */
export function clipPosition(state: ClipState): number | undefined {
	const { model, clock } = state;
	if (!state.playing || !clock || !model) return undefined;
	const now = clock.cycle + ((Date.now() - clock.at) / 1000) * clock.cps;
	const length = model.kind === 'drums' ? 1 : model.cycles;
	return (((now - model.from) % length) + length) % length;
}

/** Cycles since the clip's first shown cycle, not wrapped: a drum row with its own length finds its step in its loop. */
export function clipCycles(state: ClipState): number | undefined {
	const { model, clock } = state;
	if (!state.playing || !clock || !model) return undefined;
	return clock.cycle + ((Date.now() - clock.at) / 1000) * clock.cps - model.from;
}

/** What a piece of the editor gets from the editor. */
export interface ClipHost {
	readonly state: ClipState;
	colors(): ClipColors;
	post(message: FromClip): void;
	/** The toolbar or the message line changed. */
	refreshBar(): void;
	/** A short text in the toolbar's readout (the velocity being dragged, the bar.beat). */
	readout(text: string): void;
}

/** A button of the toolbar, lit when `on`. */
export function toolButton(label: string, tip: string, on: boolean, click: () => void, disabled = false): HTMLButtonElement {
	const button = el('button', `tool${on ? ' on' : ''}`, label);
	button.title = tip;
	button.disabled = disabled;
	button.addEventListener('click', click);
	return button;
}
