// "Did you mean": the name of a list that is closest to one that is not in it.

/** The edits from `a` to `b`: a letter more, less or another, or two swapped. */
function distance(a: string, b: string): number {
	let before: number[] = [];
	let row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const next = [i];
		for (let j = 1; j <= b.length; j++) {
			let best = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, before[j - 2]! + 1);
			next.push(best);
		}
		before = row;
		row = next;
	}
	return row[b.length]!;
}

/** The same letters in another order are a slip of the fingers: before a name with a letter more or less. */
const letters = (name: string): string => [...name].sort().join('');

/** Undefined when nothing is near enough to be what was meant: one edit in a short name, a third of a longer one. */
export function nearest(name: string, names: Iterable<string>): string | undefined {
	const asked = name.toLowerCase();
	const most = Math.max(1, Math.floor(asked.length / 3));
	const mixed = letters(asked);
	let found: { name: string; edits: number } | undefined;
	for (const one of names) {
		if (Math.abs(one.length - asked.length) > most) continue;
		const other = one.toLowerCase();
		const edits = distance(asked, other) - (letters(other) === mixed ? 0.5 : 0);
		if (edits <= most && (!found || edits < found.edits)) found = { name: one, edits };
	}
	return found?.name;
}

export const didYouMean = (name: string, names: Iterable<string>): string => {
	const near = nearest(name, names);
	return near === undefined ? '' : `. Did you mean ${near}?`;
};
