// The song's scale in Music Controls: a root and a mode, `G phrygian`, read from and written to the song's
// `const SCALE = "g:phrygian"` (src/shared/songScale.ts). The button after them says how many parts follow it, and
// its menu makes the parts with a literal scale of their own follow it, `.scale(SCALE)`, all or one scale at a time.
import type { FromControls } from '../shared/controls.ts';
import { noteNumber, SCALE_MODES } from '../shared/pianoroll.ts';
import { type OwnScale, SCALE_ROOTS, scaleLabel, scaleParts, type SongScaleView, scaleValue } from '../shared/songScale.ts';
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
		const own = view?.own ?? [];
		const follow = (label: string, only?: string) => ({ label, run: () => post({ type: 'songScale', action: 'follow', ...(only ? { only } : {}) }) });
		const each = own.map((o) => follow(`Make ${parts(o.count)} in ${scaleLabel(o.name)} follow`, o.name));
		showMenuUnder(more.getBoundingClientRect(), own.length > 1 ? [follow(`Make all ${parts(ownCount(own))} follow the song scale`), ...each] : each, 'end');
	});
	return (next, known) => {
		view = next;
		const song = next?.value ? scaleParts(next.value) : undefined;
		// The root as the menu spells it: `a#` shows as Bb.
		const pitch = song && noteNumber(song.root);
		root.value = pitch === undefined ? NONE : (SCALE_ROOTS[pitch % 12] ?? NONE);
		if (song && SCALE_MODES.includes(song.mode)) mode.value = song.mode;
		root.disabled = mode.disabled = !known;
		mode.disabled ||= !song;
		showFollowers(more, next);
		row.title = next?.value ? `const SCALE = "${next.value}" (${scaleLabel(next.value)})` : 'No song scale yet: pick a root to write const SCALE = "..." at the top of the song';
	};
}

const parts = (count: number) => (count === 1 ? '1 part' : `${count} parts`);
const ownCount = (own: readonly OwnScale[]) => own.reduce((sum, o) => sum + o.count, 0);

/** `2 of 5`: the parts that follow the song scale, of the ones with a scale that could. Lit while some do not. */
function showFollowers(more: HTMLButtonElement, view: SongScaleView | undefined): void {
	const following = view?.following ?? 0;
	const own = ownCount(view?.own ?? []);
	more.hidden = !view?.value || !(following + own);
	more.textContent = `${following} of ${following + own}`;
	more.disabled = !own;
	more.classList.toggle('waiting', own > 0);
	more.title = own
		? `${parts(following)} of ${following + own} follow the song scale. Click to make the others follow: it writes .scale(SCALE) in place of their own .scale("...")`
		: `${parts(following)} follow the song scale, .scale(SCALE)`;
}

function option(value: string, text: string): HTMLOptionElement {
	const node = el('option', undefined, text);
	node.value = value;
	return node;
}
