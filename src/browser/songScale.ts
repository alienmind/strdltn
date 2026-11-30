// The song's scale in Music Controls: a root and a mode, `G phrygian`, read from and written to the song's
// `const SCALE = "g:phrygian"` (src/shared/songScale.ts). The menu button makes every literal scale equal to it follow
// it, `.scale(SCALE)`, so a change of the control moves those parts too.
import type { FromControls } from '../shared/controls.ts';
import { noteNumber, SCALE_MODES } from '../shared/pianoroll.ts';
import { SCALE_ROOTS, scaleLabel, scaleParts, type SongScaleView, scaleValue } from '../shared/songScale.ts';
import { el } from '../ui/dom.ts';
import { showMenuUnder } from '../ui/menu.ts';
import './songScale.css';

const NONE = '';

/** Builds the row once and returns how to show a new state. */
export function createScaleControl(into: HTMLElement, post: (message: FromControls) => void): (view: SongScaleView | undefined, known: boolean) => void {
	const row = into.appendChild(el('div', 'controls-scale'));
	const label = row.appendChild(el('span', 'scale-label', 'Scale'));
	label.title = 'The song scale: const SCALE = "..." at the top of the song. Parts written .scale(SCALE) follow it; parts with note names or their own scale do not';
	const root = row.appendChild(el('select', 'scale-root'));
	const mode = row.appendChild(el('select', 'scale-mode'));
	const more = row.appendChild(el('button', 'scale-more', '...'));
	root.append(option(NONE, '-'), ...SCALE_ROOTS.map((r) => option(r, `${r.charAt(0).toUpperCase()}${r.slice(1)}`)));
	mode.append(...SCALE_MODES.map((m) => option(m, m)));
	let view: SongScaleView | undefined;
	const write = () => {
		if (root.value !== NONE) post({ type: 'songScale', action: 'set', value: scaleValue(root.value, mode.value) });
	};
	root.addEventListener('change', write);
	mode.addEventListener('change', write);
	more.addEventListener('click', () => {
		const count = view?.followable ?? 0;
		const run = () => post({ type: 'songScale', action: 'follow' });
		showMenuUnder(more.getBoundingClientRect(), [{ label: `Make every scale follow the song scale (${count})`, run, disabled: !count }], 'end');
	});
	return (next, known) => {
		view = next;
		const parts = next?.value ? scaleParts(next.value) : undefined;
		// The root as the menu spells it: `a#` shows as Bb.
		const pitch = parts && noteNumber(parts.root);
		root.value = pitch === undefined ? NONE : (SCALE_ROOTS[pitch % 12] ?? NONE);
		if (parts && SCALE_MODES.includes(parts.mode)) mode.value = parts.mode;
		root.disabled = mode.disabled = !known;
		mode.disabled ||= !parts;
		more.disabled = !next?.followable;
		row.title = next?.value ? `const SCALE = "${next.value}" (${scaleLabel(next.value)})` : 'No song scale yet: pick a root to write const SCALE = "..." at the top of the song';
		more.title = `Write .scale(SCALE) in place of each .scale("...") equal to the song scale (${next?.followable ?? 0} now)`;
	};
}

function option(value: string, text: string): HTMLOptionElement {
	const node = el('option', undefined, text);
	node.value = value;
	return node;
}
