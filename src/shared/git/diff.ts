// The lines that differ between two texts, with the lines around them, as `git diff` shows them. Pure.

export interface DiffLine {
	kind: 'same' | 'added' | 'removed';
	text: string;
}

export interface Hunk {
	/** The first line of it, from 1, before and after. */
	before: number;
	after: number;
	lines: DiffLine[];
}

const AROUND = 3;
/** Above it every line in the middle counts as changed: the search takes the square of the changes. */
const MAX_EDITS = 1000;

const linesOf = (text: string): string[] => (text === '' ? [] : text.replace(/\n$/, '').split('\n'));

type Reach = ReadonlyMap<number, number>;
const at = (reach: Reach, k: number): number => reach.get(k) ?? -1;
/** Whether the best way to the diagonal `k` in `d` changes ends with an added line. */
const isDown = (reach: Reach, k: number, d: number): boolean => k === -d || (k !== d && at(reach, k - 1) < at(reach, k + 1));

/** The way through the two lists with the fewest changes (Myers), as the lines in order. Undefined when there are too many. */
function shortest(a: readonly string[], b: readonly string[]): DiffLine[] | undefined {
	const most = Math.min(a.length + b.length, MAX_EDITS);
	const reach = new Map<number, number>([[1, 0]]);
	/** How far each diagonal came before the change `d`. */
	const trail: Reach[] = [];
	for (let d = 0; d <= most; d++) {
		trail.push(new Map(reach));
		for (let k = -d; k <= d; k += 2) {
			let x = isDown(reach, k, d) ? at(reach, k + 1) : at(reach, k - 1) + 1;
			while (x < a.length && x - k < b.length && a[x] === b[x - k]) x++;
			reach.set(k, x);
			if (x >= a.length && x - k >= b.length) return walkBack(a, b, trail);
		}
	}
	return undefined;
}

function walkBack(a: readonly string[], b: readonly string[], trail: readonly Reach[]): DiffLine[] {
	const lines: DiffLine[] = [];
	let [x, y] = [a.length, b.length];
	for (let d = trail.length - 1; d >= 0; d--) {
		const k = x - y;
		const added = isDown(trail[d]!, k, d);
		const before = added ? k + 1 : k - 1;
		const startX = d ? at(trail[d]!, before) : 0;
		const startY = d ? startX - before : 0;
		while (x > startX && y > startY) {
			lines.push({ kind: 'same', text: a[--x]! });
			y--;
		}
		if (!d) break;
		lines.push(added ? { kind: 'added', text: b[--y]! } : { kind: 'removed', text: a[--x]! });
	}
	return lines.reverse();
}

/** All lines of both texts. */
export function diffLines(before: string, after: string): DiffLine[] {
	const [a, b] = [linesOf(before), linesOf(after)];
	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	let end = 0;
	while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
	const [oldPart, newPart] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
	const middle = shortest(oldPart, newPart) ?? [...oldPart.map((text) => ({ kind: 'removed' as const, text })), ...newPart.map((text) => ({ kind: 'added' as const, text }))];
	const same = (text: string): DiffLine => ({ kind: 'same', text });
	return [...a.slice(0, start).map(same), ...middle, ...a.slice(a.length - end).map(same)];
}

/** The changed places alone, each with a few lines around it. */
export function diffHunks(before: string, after: string): Hunk[] {
	const lines = diffLines(before, after);
	const hunks: Hunk[] = [];
	let [oldLine, newLine, last] = [1, 1, -1];
	const starts = lines.map(({ kind }) => {
		const start = { before: oldLine, after: newLine };
		if (kind !== 'added') oldLine++;
		if (kind !== 'removed') newLine++;
		return start;
	});
	lines.forEach(({ kind }, i) => {
		if (kind === 'same') return;
		const from = Math.max(last, i - AROUND, 0);
		const to = Math.min(lines.length, i + AROUND + 1);
		const open = hunks.at(-1);
		if (open && from <= last) open.lines.push(...lines.slice(last, to));
		else hunks.push({ ...starts[from]!, lines: lines.slice(from, to) });
		last = Math.max(last, to);
	});
	return hunks;
}
