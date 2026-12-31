// "Draw a curve..." of a right click in the code: the curve window on the list of values under the pointer, or on the number of
// a call there. Each stroke is one edit of the code, and the song plays it when it plays.
import type { EditorView } from '@codemirror/view';
import { songBars, songSections } from '../shared/arrangement';
import { parseArrangement } from '../shared/controls';
import { KNOWN } from '../shared/rack/ranges';
import { curveAt } from '../shared/valueCurve';
import { openCurve } from '../ui/curveWindow';
import type { MenuEntry } from '../ui/menu';

/** What the hand in the code asks of the page. */
export interface CodeHandHost {
	say(problem: string): void;
	/** Plays the changed code, when the song plays. */
	replay(): void;
}

export function curveEntry(view: EditorView, offset: number, host: CodeHandHost): MenuEntry | undefined {
	const code = view.state.doc.toString();
	const sections = songSections(parseArrangement(code).sections);
	const place = curveAt(code, offset, songBars(sections), (name) => {
		const spec = KNOWN[name]?.[0];
		return !!spec && !spec.text;
	});
	if (!place) return undefined;
	const spec = KNOWN[place.name]?.[0];
	let { from, to, quoted } = place;
	let text = code.slice(from, to);
	const change = (curve: string): boolean => {
		// Typed over since: the place is not the list any more.
		if (view.state.sliceDoc(from, to) !== text) {
			host.say('The code changed there: open the curve again');
			return false;
		}
		view.dispatch({ changes: { from, to, insert: quoted ? curve : `"${curve}"` }, userEvent: 'input.curve' });
		if (!quoted) from += 1;
		quoted = true;
		text = curve;
		to = from + curve.length;
		host.replay();
		return true;
	};
	const highest = Math.max(...place.curve.cells);
	const lowest = Math.min(...place.curve.cells);
	const run = () => {
		// The menu took the focus. The window gives it back to the code when it closes.
		view.focus();
		openCurve({
			title: spec ? `${spec.label} (.${place.name})` : place.name,
			curve: place.curve,
			min: Math.min(spec?.min ?? 0, lowest),
			// A const says nothing of its range: room over what it holds.
			max: spec ? Math.max(spec.max, highest) : Number.POSITIVE_INFINITY,
			...(spec?.step ? { step: spec.step } : {}),
			sections,
			change,
		});
	};
	return { label: 'Draw a curve...', run };
}
