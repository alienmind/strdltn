// A reader for the part of Strudel's mini-notation that the clip editors can write back: sequences, `~` and `-`
// rests, `[ ]` groups, `,` stacks, `< >` alternation, `@` weights, `_` elongation, `!` replication, `*` with a whole
// number, `?` chance, `(k,n,r)` Euclid on a single word, and `.` groups. `{a b c}%16` polymeters only when the caller
// asks (the step sequencer writes them back; the piano roll does not). Anything else (`/`, `|`, `..`, a pattern as an
// Euclid argument) is refused with a reason, and the clip opens read-only.
//
// It answers what plays in a cycle: `events(node, cycle)` gives each event's place in that cycle (0 to 1), its word and
// its chance. The rules follow upstream @strudel/mini 1.2.6 and are checked against it in mini.test.ts (an alternation
// gives its child the cycle divided by its length; `*k` gives the child k cycles; `(k,n,r)` rotates to the right).
import { bjorklund } from './euclid.ts';
import { must } from './must.ts';

export type MiniNode =
	| { t: 'atom'; value: string }
	| { t: 'rest' }
	| { t: 'seq'; steps: { node: MiniNode; weight: number }[] }
	| { t: 'stack'; items: MiniNode[] }
	| { t: 'alt'; items: MiniNode[] }
	| { t: 'fast'; node: MiniNode; by: number }
	| { t: 'euclid'; node: MiniNode; k: number; n: number; r: number }
	/** `?`: the event is dropped with probability `drop` (0.5 by default, as upstream's `degradeBy`). */
	| { t: 'chance'; node: MiniNode; drop: number }
	/** `{a b c, d e}%per`: each lane steps through its items, `per` steps a cycle (the first lane's length without `%`). */
	| { t: 'poly'; lanes: MiniNode[][]; per: number };

export interface MiniEvent {
	/** Start and end in the cycle, 0 to 1. */
	begin: number;
	end: number;
	value: string;
	/** Probability that it plays, 1 without `?`. */
	chance: number;
}

/** A sound or a note: letters, digits, `#`, `:` and a dot inside a number (`0.5`, `bd:3`, `eb3`, `-1`). */
const WORD = /^[A-Za-z0-9#:'^][A-Za-z0-9#:'^.]*|^-\d[\d.]*|^-?\.\d+/;

export function parseMini(source: string, options: { polymeter?: boolean } = {}): MiniNode | { error: string } {
	const parser = new Parser(source, !!options.polymeter);
	try {
		const node = parser.stack('');
		parser.space();
		if (parser.at < source.length) parser.fail(`unexpected "${source[parser.at]}"`);
		return node;
	} catch (error) {
		return { error: (error as Error).message };
	}
}

class Parser {
	at = 0;
	private readonly text: string;
	private readonly polymeter: boolean;
	constructor(text: string, polymeter: boolean) {
		this.text = text;
		this.polymeter = polymeter;
	}

	fail(message: string): never {
		throw new Error(`${message} at ${this.at}`);
	}

	space(): void {
		while (this.at < this.text.length && /\s/.test(this.text.charAt(this.at))) this.at++;
	}

	peek(): string {
		this.space();
		return this.text[this.at] ?? '';
	}

	/** Sequences separated by `,` up to `close`, as a stack (or one sequence). */
	stack(close: string): MiniNode {
		const items = [this.dotted(close)];
		while (this.peek() === ',') {
			this.at++;
			items.push(this.dotted(close));
		}
		const [first] = items;
		return items.length === 1 && first ? first : { t: 'stack', items };
	}

	/** `a b . c d`: groups of steps, each group one step of the whole. */
	dotted(close: string): MiniNode {
		const groups = [this.sequence(close)];
		while (this.peek() === '.' && !/[\d]/.test(this.text[this.at + 1] ?? '')) {
			this.at++;
			groups.push(this.sequence(close));
		}
		const [first] = groups;
		if (groups.length === 1 && first) return first;
		return { t: 'seq', steps: groups.map((node) => ({ node, weight: 1 })) };
	}

	sequence(close: string): MiniNode {
		const steps: { node: MiniNode; weight: number }[] = [];
		for (;;) {
			const c = this.peek();
			if (c === '' || c === ',' || c === close || (c === '.' && !/[\d]/.test(this.text[this.at + 1] ?? ''))) break;
			if (c === '|') this.fail('random choice "|" is not read');
			if (c === '_') {
				this.at++;
				const last = steps[steps.length - 1];
				if (!last) this.fail('"_" with nothing before it');
				last.weight++;
				continue;
			}
			if (c === '!' && /[\s\]>,]|$/.test(this.text[this.at + 1] ?? '')) {
				this.at++;
				const last = steps[steps.length - 1];
				if (!last) this.fail('"!" with nothing before it');
				steps.push({ ...last });
				continue;
			}
			const step = this.step();
			for (let i = 0; i < step.copies; i++) steps.push({ node: step.node, weight: step.weight });
		}
		if (!steps.length) this.fail('an empty sequence');
		const [only] = steps;
		if (steps.length === 1 && only?.weight === 1) return only.node;
		return { t: 'seq', steps };
	}

	step(): { node: MiniNode; weight: number; copies: number } {
		let node = this.term();
		let weight = 1;
		let copies = 1;
		for (;;) {
			const c = this.text[this.at] ?? '';
			if (c === '*') {
				this.at++;
				const by = this.number();
				if (!Number.isInteger(by) || by < 1) this.fail('"*" with a number that is not whole');
				node = { t: 'fast', node, by };
			} else if (c === '/') this.fail('"/" (slow) is not read');
			else if (c === '@') {
				this.at++;
				weight = this.number();
				if (!(weight > 0)) this.fail('"@" needs a positive number');
			} else if (c === '!') {
				this.at++;
				const count = /\d/.test(this.text[this.at] ?? '') ? this.number() : 2;
				if (!Number.isInteger(count) || count < 1) this.fail('"!" needs a whole number');
				copies = copies * count;
			} else if (c === '?') {
				this.at++;
				const drop = /[\d.]/.test(this.text[this.at] ?? '') ? this.number() : 0.5;
				node = { t: 'chance', node, drop };
			} else if (c === '(') {
				this.at++;
				if (node.t !== 'atom' && node.t !== 'rest') this.fail('Euclid on a group is not read');
				const k = this.argument();
				this.expect(',');
				const n = this.argument();
				let r = 0;
				if (this.peek() === ',') {
					this.at++;
					r = this.argument();
				}
				this.expect(')');
				node = { t: 'euclid', node, k, n, r };
			} else if (c === '.' && this.text[this.at + 1] === '.') this.fail('ranges ".." are not read');
			else break;
		}
		return { node, weight, copies };
	}

	term(): MiniNode {
		const c = this.peek();
		if (c === '[') {
			this.at++;
			const node = this.stack(']');
			this.expect(']');
			return node;
		}
		if (c === '<') {
			this.at++;
			const node = this.alternation();
			this.expect('>');
			return node;
		}
		if (c === '{') {
			if (!this.polymeter) this.fail('polymeter "{ }" is not read');
			this.at++;
			return this.poly();
		}
		if (c === '~' || (c === '-' && !/\d/.test(this.text[this.at + 1] ?? ''))) {
			this.at++;
			return { t: 'rest' };
		}
		const match = WORD.exec(this.text.slice(this.at));
		if (!match) this.fail(`unexpected "${c}"`);
		let word = match[0];
		// A dot at the end belongs to the grouping, not to the word.
		while (word.endsWith('.')) word = word.slice(0, -1);
		this.at += word.length;
		return { t: 'atom', value: word };
	}

	/** `<a b c>` and `<a b, c d>` (a stack of alternations). Weights are refused: their meaning there is not ours to guess. */
	alternation(): MiniNode {
		const lanes: MiniNode[] = [];
		for (;;) {
			const items: MiniNode[] = [];
			for (;;) {
				const c = this.peek();
				if (c === '>' || c === ',' || c === '') break;
				if (c === '_' || c === '.') this.fail(`"${c}" inside < > is not read`);
				if (c === '!' && /[\s>,]|$/.test(this.text[this.at + 1] ?? '')) {
					this.at++;
					const last = items[items.length - 1];
					if (!last) this.fail('"!" with nothing before it');
					items.push(last);
					continue;
				}
				const step = this.step();
				if (step.weight !== 1) this.fail('"@" inside < > is not read');
				for (let i = 0; i < step.copies; i++) items.push(step.node);
			}
			if (!items.length) this.fail('an empty < >');
			const [first] = items;
			lanes.push(items.length === 1 && first ? first : { t: 'alt', items });
			if (this.peek() !== ',') break;
			this.at++;
		}
		const [first] = lanes;
		return lanes.length === 1 && first ? first : { t: 'stack', items: lanes };
	}

	/** After `{`: lanes of plain steps up to `}`, then `%per`. Weights are refused, as in `< >`. */
	poly(): MiniNode {
		const lanes: MiniNode[][] = [];
		for (;;) {
			const items: MiniNode[] = [];
			for (;;) {
				const c = this.peek();
				if (c === '}' || c === ',' || c === '') break;
				if (c === '_' || c === '.') this.fail(`"${c}" inside { } is not read`);
				const step = this.step();
				if (step.weight !== 1) this.fail('"@" inside { } is not read');
				for (let i = 0; i < step.copies; i++) items.push(step.node);
			}
			if (!items.length) this.fail('an empty { }');
			lanes.push(items);
			if (this.peek() !== ',') break;
			this.at++;
		}
		this.expect('}');
		let per = must(lanes[0], 'the first lane').length;
		if (this.text[this.at] === '%') {
			this.at++;
			per = this.number();
			if (!Number.isInteger(per) || per < 1) this.fail('"%" needs a whole number');
		}
		return { t: 'poly', lanes, per };
	}

	argument(): number {
		this.space();
		const value = this.number();
		if (!Number.isInteger(value)) this.fail('an Euclid argument that is not a whole number');
		this.space();
		return value;
	}

	number(): number {
		const match = /^-?\d+(\.\d+)?|^-?\.\d+/.exec(this.text.slice(this.at));
		if (!match) this.fail('a number was expected');
		this.at += match[0].length;
		return Number(match[0]);
	}

	expect(char: string): void {
		if (this.peek() !== char) this.fail(`"${char}" was expected`);
		this.at++;
	}
}

/** The events of a cycle, by start. */
export function events(node: MiniNode, cycle: number): MiniEvent[] {
	const out: MiniEvent[] = [];
	collect(node, cycle, 0, 1, 1, out);
	return out.sort((a, b) => a.begin - b.begin || a.end - b.end);
}

function collect(node: MiniNode, cycle: number, begin: number, end: number, chance: number, out: MiniEvent[]): void {
	const span = end - begin;
	switch (node.t) {
		case 'atom':
			out.push({ begin, end, value: node.value, chance });
			return;
		case 'rest':
			return;
		case 'seq': {
			const total = node.steps.reduce((sum, step) => sum + step.weight, 0);
			let at = 0;
			for (const step of node.steps) {
				collect(step.node, cycle, begin + (at / total) * span, begin + ((at + step.weight) / total) * span, chance, out);
				at += step.weight;
			}
			return;
		}
		case 'stack':
			for (const item of node.items) collect(item, cycle, begin, end, chance, out);
			return;
		case 'alt': {
			const n = node.items.length;
			collect(must(node.items[mod(cycle, n)], 'an item of < >'), Math.floor(cycle / n), begin, end, chance, out);
			return;
		}
		case 'fast':
			for (let i = 0; i < node.by; i++) collect(node.node, cycle * node.by + i, begin + (i / node.by) * span, begin + ((i + 1) / node.by) * span, chance, out);
			return;
		case 'euclid': {
			const hits = euclidHits(node.k, node.n, node.r);
			hits.forEach((hit, i) => {
				if (hit) collect(node.node, cycle, begin + (i / node.n) * span, begin + ((i + 1) / node.n) * span, chance, out);
			});
			return;
		}
		case 'chance':
			collect(node.node, cycle, begin, end, chance * (1 - node.drop), out);
			return;
		case 'poly':
			for (const lane of node.lanes) collectLane(lane, node.per, cycle, begin, span, chance, out);
	}
}

/**
 * One lane of a polymeter, as upstream's `fastcat(lane).fast(per / length)`: step `i` of cycle `c` is the lane's item
 * `(c * per + i) % length`, which plays its own cycle `floor((c * per + i) / length)`.
 */
function collectLane(lane: MiniNode[], per: number, cycle: number, begin: number, span: number, chance: number, out: MiniEvent[]): void {
	for (let i = 0; i < per; i++) {
		const at = cycle * per + i;
		collect(must(lane[mod(at, lane.length)], 'an item of the lane'), Math.floor(at / lane.length), begin + (i / per) * span, begin + ((i + 1) / per) * span, chance, out);
	}
}

/** Upstream's `_euclidRot`: Bjorklund's pattern turned `r` steps to the right. A negative `k` inverts it, as upstream does. */
export function euclidHits(k: number, n: number, r: number): boolean[] {
	if (n <= 0) return [];
	const base = bjorklund(Math.abs(k), n).map((hit) => (k < 0 ? !hit : hit));
	return base.map((_, i) => base[mod(i - r, n)] ?? false);
}

/** After how many cycles the node plays the same again. Capped at `cap`; more is reported as `cap + 1`. */
export function period(node: MiniNode, cap = 64): number {
	const p = periodOf(node);
	return p > cap ? cap + 1 : p;
}

function periodOf(node: MiniNode): number {
	switch (node.t) {
		case 'atom':
		case 'rest':
			return 1;
		case 'seq':
			return node.steps.reduce((p, step) => lcm(p, periodOf(step.node)), 1);
		case 'stack':
			return node.items.reduce((p, item) => lcm(p, periodOf(item)), 1);
		case 'alt':
			return node.items.length * node.items.reduce((p, item) => lcm(p, periodOf(item)), 1);
		case 'fast': {
			const p = periodOf(node.node);
			return p / gcd(p, node.by);
		}
		case 'euclid':
		case 'chance':
			return periodOf(node.node);
		case 'poly':
			// A lane comes round again after length / gcd(length, per) cycles; its items keep their own periods on top.
			return node.lanes.reduce((p, lane) => lcm(p, (lane.length / gcd(lane.length, node.per)) * lane.reduce((q, item) => lcm(q, periodOf(item)), 1)), 1);
	}
}

export function mod(a: number, n: number): number {
	return ((a % n) + n) % n;
}

export function gcd(a: number, b: number): number {
	a = Math.abs(a);
	b = Math.abs(b);
	while (b) [a, b] = [b, a % b];
	return a;
}

export function lcm(a: number, b: number): number {
	return a && b ? Math.min(1e6, (a / gcd(a, b)) * b) : 0;
}
