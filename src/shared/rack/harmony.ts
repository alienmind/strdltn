// The Source's harmony as pictures: the chords a `chord(...)` plays, one per bar, and the notes of a `scale(...)`, as the
// pitch classes to light on a small keyboard. Upstream reads chord symbols with tonal's dictionary; this knows the
// common symbols of Strudel's examples, and anything else shows its symbol without keys.
//
// To change the behavior, add a case to harmony.test.ts first.
import { noteNumber, readScale } from '../pianoroll.ts';

/** A keyboard to draw: its label, the pitch classes (0 is C) to light and the one marked as the root. */
export interface Keys {
	label: string;
	lit: number[];
	root?: number;
}

/** Chord qualities by the symbols upstream's voicing dictionary accepts, in semitones from the root. */
const QUALITIES: Record<string, number[]> = {
	'': [0, 4, 7],
	M: [0, 4, 7],
	maj: [0, 4, 7],
	m: [0, 3, 7],
	'-': [0, 3, 7],
	min: [0, 3, 7],
	'7': [0, 4, 7, 10],
	'^7': [0, 4, 7, 11],
	maj7: [0, 4, 7, 11],
	M7: [0, 4, 7, 11],
	m7: [0, 3, 7, 10],
	'-7': [0, 3, 7, 10],
	'm^7': [0, 3, 7, 11],
	mM7: [0, 3, 7, 11],
	o: [0, 3, 6],
	dim: [0, 3, 6],
	o7: [0, 3, 6, 9],
	dim7: [0, 3, 6, 9],
	h7: [0, 3, 6, 10],
	m7b5: [0, 3, 6, 10],
	'+': [0, 4, 8],
	aug: [0, 4, 8],
	sus: [0, 5, 7],
	sus4: [0, 5, 7],
	sus2: [0, 2, 7],
	'6': [0, 4, 7, 9],
	m6: [0, 3, 7, 9],
	'9': [0, 4, 7, 10, 14],
	m9: [0, 3, 7, 10, 14],
	'^9': [0, 4, 7, 11, 14],
	maj9: [0, 4, 7, 11, 14],
	add9: [0, 4, 7, 14],
	'7sus4': [0, 5, 7, 10],
};

const unquote = (text: string) => text.trim().replace(/^(?:chord|scale)\(([\s\S]*)\)$/, '$1').trim().replace(/^["'`]|["'`]$/g, '');

/** The words of a mini-notation string in order: rests, brackets, weights and repeats left out. */
function words(text: string): string[] {
	return unquote(text)
		.replace(/[<>[\]{}(),|]/g, ' ')
		.split(/\s+/)
		.map((w) => w.replace(/[@!*/].*$/, ''))
		.filter((w) => w && w !== '~' && w !== '-');
}

/** The keys of one chord symbol (`Am7`, `C^7`, `F#m7b5`); unknown quality: the symbol with no keys. */
export function chordKeys(symbol: string): Keys {
	const [, letter, rest = ''] = /^([A-Ga-g][#b]?)(.*)$/.exec(symbol) ?? [];
	const root = letter ? noteNumber(letter.toLowerCase()) : undefined;
	const quality = letter !== undefined && QUALITIES[rest];
	if (root === undefined || !quality) return { label: symbol, lit: [] };
	return { label: symbol, lit: quality.map((s) => (root + s) % 12), root: root % 12 };
}

/** The chords of a `chord(...)` argument, one per word: one per bar for `"<Am C F G>"`. */
export function chordBars(text: string): Keys[] {
	return words(text).map(chordKeys);
}

/** The keys of a `scale(...)` argument: its first scale (`"<C:major A:minor>"` plays C major first). */
export function scaleKeys(text: string): Keys | undefined {
	const first = words(text)[0];
	const scale = readScale(first);
	if (!first || !scale) return undefined;
	return { label: first.replaceAll(':', ' '), lit: scale.steps.map((s) => (scale.root + s) % 12), root: scale.root % 12 };
}
