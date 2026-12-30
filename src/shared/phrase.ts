// A text as the Browser's search compares it: letters and digits only, in lower case and without accents, with the
// places where a word starts. So `TR-909`, `tr909` and `909` all find "Roland TR-909", and `hat` is not found in
// "yamahatg33".
export interface Phrase {
	readonly bare: string;
	/** Where a word starts: after a sign, where letters turn into digits or back, and at a capital after a small letter. */
	readonly starts: ReadonlySet<number>;
}

export function phraseOf(text: string): Phrase {
	const starts = new Set<number>();
	let bare = '';
	let last = '';
	for (const char of text.normalize('NFD').replace(/\p{M}/gu, '')) {
		const kind = /\p{Ll}/u.test(char) ? 'a' : /\p{L}/u.test(char) ? 'A' : /\p{N}/u.test(char) ? '1' : '';
		if (kind) {
			const same = kind === last || (last === 'A' && kind === 'a');
			if (!same) starts.add(bare.length);
			bare += char.toLowerCase();
		}
		last = kind;
	}
	return { bare, starts };
}

/** `term` (bare) stands at the start of a word of the phrase. */
export function atWord({ bare, starts }: Phrase, term: string): boolean {
	for (let at = bare.indexOf(term); at >= 0; at = bare.indexOf(term, at + 1)) if (starts.has(at)) return true;
	return false;
}

/** The words of a phrase, of letters only. */
export function wordsOf({ bare, starts }: Phrase): string[] {
	const cuts = [...starts, bare.length];
	return cuts.slice(0, -1).map((from, i) => bare.slice(from, cuts[i + 1])).filter((word) => /^\p{L}{3,}$/u.test(word));
}

/** At most one letter wrong, missing, too much, or two that changed places. */
export function isClose(a: string, b: string): boolean {
	if (a === b) return true;
	if (Math.abs(a.length - b.length) > 1) return false;
	let i = 0;
	while (i < a.length && a[i] === b[i]) i++;
	const [restA, restB] = [a.slice(i), b.slice(i)];
	return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1) || (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2));
}
