// A line of steps as mini-notation in its shortest plain form: `bd ~ ~ ~ bd ~ ~ ~` is `bd*2`. For the sounds of a row and for
// their velocities.
import { gcd } from './mini.ts';

/** How many tokens the shortest repeating part of the line has: all of them when nothing repeats. */
export function repeatOf(tokens: string[]): number {
	const n = tokens.length;
	for (let candidate = 1; candidate < n; candidate++) if (n % candidate === 0 && tokens.every((t, i) => t === tokens[i % candidate])) return candidate;
	return n;
}

/** The shortest plain form of one line of tokens (`~` for a rest) over a cycle. */
export function compact(tokens: string[]): string | undefined {
	const n = tokens.length;
	const used = tokens.map((t, i) => (t === '~' ? -1 : i)).filter((i) => i >= 0);
	if (!used.length) return undefined;
	const reduce = (list: string[]) => {
		const g = list.reduce((acc, t, i) => (t === '~' ? acc : gcd(acc, i)), list.length);
		return list.filter((_, i) => i % g === 0);
	};
	const plain = reduce(tokens);
	const p = repeatOf(tokens);
	const reps = n / p;
	if (reps > 1) {
		const unit = reduce(tokens.slice(0, p));
		if (unit.length === 1) return `${unit[0]}*${reps}`;
		if (plain.length > 4) return `[${unit.join(' ')}]*${reps}`;
	}
	return plain.join(' ');
}
