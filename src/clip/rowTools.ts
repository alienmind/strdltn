// The selected row's own playing in the step sequencer, under its Euclid ring, as Live's per-lane Steps, Rate, Dir
// and Swing: its length (also a drag across its cells), its rate, its direction, reverse, and swing. Each change sends
// the whole new grid, as a click on a cell does; how each is written is in src/shared/stepRows.ts.
import type { Drums } from '../shared/steps.ts';
import { MAX_LENGTH, RATES, reverseRow, type RowDir, rowRate, setDir, setLength, setRate, setSwing, SWINGS } from '../shared/stepRows.ts';
import { el } from '../ui/dom.ts';
import { createKnob } from '../ui/knob.ts';
import { toolButton } from './state.ts';

const DIRS: { dir: RowDir | undefined; label: string; tip: string }[] = [
	{ dir: undefined, label: '\u2192', tip: 'Forward' },
	{ dir: 'pingpong', label: '\u21c4', tip: 'Ping-pong: every second cycle backwards (.palindrome())' },
	{ dir: 'random', label: '?', tip: 'Random: the steps of each cycle shuffled (.shuffle(n))' },
];

/** The tools for row `r` of `drums`; `commit` sends the new grid. */
export function rowTools(drums: Drums, r: number, editable: boolean, commit: (next: Drums) => void): HTMLElement {
	const box = el('div', 'row-tools');
	const row = drums.rows[r];
	if (!row) return box;
	const rate = rowRate(row, drums.steps);
	box.dataset.row = row.sound;
	const knobs = box.appendChild(el('div', 'knobs'));
	knobs.append(
		stepKnob('length', row.hits.length, Array.from({ length: MAX_LENGTH }, (_, i) => i + 1), (v) => commit(setLength(drums, r, v)), editable, String),
		stepKnob('swing', nearest(SWINGS, row.swing?.by ?? 0), SWINGS, (v) => commit(setSwing(drums, r, v)), editable, (v) => (v ? `${Math.round(v * 100)}%` : 'off')),
	);
	const rates = [...new Set([...RATES, drums.steps])].sort((a, b) => a - b);
	box.appendChild(line('Rate', rates.map((n) => toolButton(`%${n}`, `${n} steps a cycle`, n === rate, () => commit(setRate(drums, r, n)), !editable))));
	const dirs = DIRS.map((d) => toolButton(d.label, d.tip, d.dir === row.dir, () => commit(setDir(drums, r, d.dir)), !editable));
	const reverse = toolButton('Reverse', 'The steps of the row the other way round, in place', false, () => commit(reverseRow(drums, r)), !editable);
	box.appendChild(line('Dir', [...dirs, reverse]));
	return box;
}

function line(label: string, buttons: HTMLElement[]): HTMLElement {
	const out = el('div', 'row-tools-line');
	out.append(el('span', 'label', label), ...buttons);
	return out;
}

function nearest(values: readonly number[], value: number): number {
	return values.reduce((best, v) => (Math.abs(v - value) < Math.abs(best - value) ? v : best), values[0] ?? value);
}

/** A knob of the ring or the row: the value is written when the hand lets go, as one edit. */
export function stepKnob(name: string, value: number, values: number[], set: (value: number) => void, enabled: boolean, format: (value: number) => string = String): HTMLElement {
	return createKnob({
		label: name,
		title: `${name}: drag up or down, wheel or arrows`,
		min: values[0] ?? 0,
		max: values[values.length - 1] ?? 0,
		values,
		value,
		size: 36,
		enabled,
		wheelPause: 350,
		format,
		onChange: (next) => next !== value && set(next),
	}).root;
}
