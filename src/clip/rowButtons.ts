// The four small buttons beside the name of each row in the step sequencer, as Live's lanes have them: how many steps the
// row has before it starts again, which way it plays, M and S. The Rack's Sequence card shows the same four as plain text.
import { ROW_DIRS, isRowSoloed, lengthLabel, rowDir, setDir, setLength, setMuted, toggleRowSolo } from '../shared/stepRows.ts';
import type { DrumRow, Drums } from '../shared/steps.ts';
import { el } from '../ui/dom.ts';
import { type MenuEntry, showMenuUnder } from '../ui/menu.ts';

const LENGTHS = Array.from({ length: 16 }, (_, i) => i + 1);

function lengthButton(drums: Drums, r: number, row: DrumRow, commit: (next: Drums) => void): HTMLButtonElement {
	const label = lengthLabel(row, drums.steps);
	const button = el('button', `row-button length${row.rate ? ' on' : ''}`, label);
	button.title = `${row.hits.length} steps, then the row starts again. Click for another length: rows of different lengths make a polyrhythm`;
	const lengths = [...new Set([...LENGTHS, 24, 32, drums.steps, row.hits.length])].sort((a, b) => a - b);
	const entries: MenuEntry[] = lengths.map((n) => ({ label: `${n} ${n === 1 ? 'step' : 'steps'}`, checked: n === row.hits.length, run: () => commit(setLength(drums, r, n)) }));
	button.addEventListener('click', () => showMenuUnder(button.getBoundingClientRect(), entries));
	return button;
}

function dirButton(drums: Drums, r: number, row: DrumRow, commit: (next: Drums) => void): HTMLButtonElement {
	const now = rowDir(row);
	const button = el('button', `row-button dir${row.dir ? ' on' : ''}`, now.glyph);
	button.title = `${now.name}. Click for another direction`;
	const entries: MenuEntry[] = ROW_DIRS.map((d) => ({ label: `${d.glyph}  ${d.name}`, checked: d.dir === row.dir, run: () => commit(setDir(drums, r, d.dir)) }));
	button.addEventListener('click', () => showMenuUnder(button.getBoundingClientRect(), entries));
	return button;
}

/** The buttons of row `r`; `commit` sends the new grid. */
export function rowButtons(drums: Drums, r: number, row: DrumRow, editable: boolean, commit: (next: Drums) => void): HTMLElement {
	const box = el('div', 'row-buttons');
	const mute = el('button', `row-button mute${row.muted ? ' on' : ''}`, 'M');
	mute.title = row.muted ? `Hear ${row.sound} again` : `Mute ${row.sound}`;
	mute.addEventListener('click', () => commit(setMuted(drums, r, !row.muted)));
	const soloed = isRowSoloed(drums, r);
	const solo = el('button', `row-button solo${soloed ? ' on' : ''}`, 'S');
	solo.title = soloed ? 'Hear all rows of this part again' : `Solo: only ${row.sound} of this part`;
	solo.addEventListener('click', () => commit(toggleRowSolo(drums, r)));
	const buttons = [lengthButton(drums, r, row, commit), dirButton(drums, r, row, commit), mute, solo];
	for (const button of buttons) button.disabled = !editable;
	box.append(...buttons);
	return box;
}
