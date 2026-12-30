// Offsets and lines of a text with either kind of line ending.
export interface Place {
	line: number;
	character: number;
}

export class Lines {
	readonly text: string;
	private readonly starts: number[] = [0];

	constructor(text: string) {
		this.text = text;
		for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) this.starts.push(at + 1);
	}

	get count(): number {
		return this.starts.length;
	}

	/** The text of a line without its ending. */
	line(line: number): string {
		return this.text.slice(this.start(line), this.end(line));
	}

	offsetAt({ line, character }: Place): number {
		if (line < 0) return 0;
		if (line >= this.count) return this.text.length;
		return Math.min(this.start(line) + Math.max(0, character), this.end(line));
	}

	placeAt(offset: number): Place {
		const at = Math.max(0, Math.min(offset, this.text.length));
		let [low, high] = [0, this.count - 1];
		while (low < high) {
			const middle = Math.ceil((low + high) / 2);
			if (this.start(middle) <= at) low = middle;
			else high = middle - 1;
		}
		return { line: low, character: Math.min(at, this.end(low)) - this.start(low) };
	}

	private start(line: number): number {
		return this.starts[line] ?? this.text.length;
	}

	private end(line: number): number {
		const next = this.starts[line + 1];
		if (next === undefined) return this.text.length;
		return this.text[next - 2] === '\r' ? next - 2 : next - 1;
	}
}

export interface TextEdit {
	from: number;
	to: number;
	text: string;
}

/** Applies edits that are all made on `text` as it is. Undefined when two of them overlap. */
export function applyEdits(text: string, edits: readonly TextEdit[]): string | undefined {
	const sorted = edits.map((edit, i) => ({ ...edit, i })).sort((a, b) => a.from - b.from || a.to - b.to || a.i - b.i);
	let out = '';
	let at = 0;
	for (const edit of sorted) {
		if (edit.from < at) return undefined;
		out += text.slice(at, edit.from) + edit.text;
		at = edit.to;
	}
	return out + text.slice(at);
}
