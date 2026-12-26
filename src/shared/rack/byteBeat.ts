// The Byte Beat card: the formula's first bytes as a picture, `t` running along the rows. The formula is read by a
// small reader of its own that knows the operators of C and a few functions of Math, and nothing else: the picture
// never runs a song's code. A formula with anything more shows no picture; it still plays.
//
// To change the behavior, add a case to byteBeat.test.ts first.

type Formula = (t: number) => number;

/** JavaScript's binary operators by how tightly they bind. */
const LEVELS: readonly Readonly<Record<string, (a: number, b: number) => number>>[] = [
	{ '|': (a, b) => a | b },
	{ '^': (a, b) => a ^ b },
	{ '&': (a, b) => a & b },
	{ '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b) },
	{ '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b) },
	{ '<<': (a, b) => a << b, '>>': (a, b) => a >> b, '>>>': (a, b) => a >>> b },
	{ '+': (a, b) => a + b, '-': (a, b) => a - b },
	{ '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b },
];
const FUNCTIONS: Readonly<Record<string, (x: number) => number>> = { sin: Math.sin, cos: Math.cos, tan: Math.tan, abs: Math.abs, floor: Math.floor, int: Math.floor, sqrt: Math.sqrt, random: () => 0.5 };
const TOKEN = /\s*(?:(\d+\.?\d*|\.\d+)|(?:Math\.)?([a-z]+)|(>>>|<<|>>|<=|>=|==|!=|[-+*/%&|^~!?:()<>]))/y;

class Reader {
	private readonly tokens: string[] = [];
	private at = 0;

	constructor(source: string) {
		TOKEN.lastIndex = 0;
		const text = source.trim();
		while (TOKEN.lastIndex < text.length) {
			const match = TOKEN.exec(text);
			if (!match) throw new Error('not a formula this picture reads');
			this.tokens.push(match[1] ?? match[2] ?? match[3] ?? '');
		}
	}

	read(): Formula {
		const formula = this.choice();
		if (this.at < this.tokens.length) throw new Error('not a formula this picture reads');
		return formula;
	}

	private take(token: string): boolean {
		if (this.tokens[this.at] !== token) return false;
		this.at++;
		return true;
	}

	private expect(token: string): void {
		if (!this.take(token)) throw new Error(`no ${token}`);
	}

	private choice(): Formula {
		const test = this.binary(0);
		if (!this.take('?')) return test;
		const yes = this.choice();
		this.expect(':');
		const no = this.choice();
		return (t) => (test(t) ? yes(t) : no(t));
	}

	private binary(level: number): Formula {
		const operators = LEVELS[level];
		if (!operators) return this.unary();
		let left = this.binary(level + 1);
		for (let run = operators[this.tokens[this.at] ?? '']; run; run = operators[this.tokens[this.at] ?? '']) {
			this.at++;
			const [a, b, apply] = [left, this.binary(level + 1), run];
			left = (t) => apply(a(t), b(t));
		}
		return left;
	}

	private unary(): Formula {
		for (const [sign, apply] of [['-', (x: number) => -x], ['~', (x: number) => ~x], ['!', (x: number) => +!x], ['+', (x: number) => x]] as const) {
			if (!this.take(sign)) continue;
			const of = this.unary();
			return (t) => apply(of(t));
		}
		return this.atom();
	}

	private atom(): Formula {
		const token = this.tokens[this.at++] ?? '';
		if (/^[\d.]/.test(token)) {
			const value = Number(token);
			return () => value;
		}
		if (token === 't') return (t) => t;
		if (token === '(') {
			const inner = this.choice();
			this.expect(')');
			return inner;
		}
		const call = Object.hasOwn(FUNCTIONS, token) ? FUNCTIONS[token] : undefined;
		if (!call) throw new Error(`${token || 'nothing'} is not known to this picture`);
		this.expect('(');
		const of = this.take(')') ? () => 0 : this.choice();
		if (this.tokens[this.at - 1] !== ')') this.expect(')');
		return (t) => call(of(t));
	}
}

/** The bytes of a formula for `count` values of t from `start` in steps of `stride`, or undefined when it is not one we read. */
export function byteBeatBytes(text: string | undefined, count: number, stride = 1, start = 0): number[] | undefined {
	const source = /^\s*(["'`])([\s\S]*)\1\s*$/.exec(text ?? '')?.[2];
	if (!source) return undefined;
	try {
		const formula = new Reader(source).read();
		return Array.from({ length: count }, (_, i) => formula(start + i * stride) & 255);
	} catch {
		// Not a formula this picture reads: the card shows the text alone.
		return undefined;
	}
}
