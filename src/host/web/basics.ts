// The small pieces of VS Code's API that hold no state of the editor.
export class Disposable {
	constructor(private readonly end: () => unknown) {}

	static from(...all: { dispose(): unknown }[]): Disposable {
		return new Disposable(() => all.forEach((one) => one.dispose()));
	}

	dispose(): void {
		this.end();
	}
}

export type Listener<T> = (event: T) => unknown;
export type Event<T> = (listener: Listener<T>, self?: unknown, disposables?: Disposable[]) => Disposable;

export class EventEmitter<T> {
	private readonly listeners = new Set<{ run: Listener<T> }>();

	readonly event: Event<T> = (listener, self, disposables) => {
		const entry = { run: self ? listener.bind(self) : listener };
		this.listeners.add(entry);
		const disposable = new Disposable(() => this.listeners.delete(entry));
		disposables?.push(disposable);
		return disposable;
	};

	/** One listener that throws does not keep the event from the others. */
	fire(event: T): void {
		for (const { run } of [...this.listeners]) {
			try {
				run(event);
			} catch (error) {
				console.error(error);
			}
		}
	}

	dispose(): void {
		this.listeners.clear();
	}
}

export class Position {
	constructor(
		readonly line: number,
		readonly character: number,
	) {}

	compareTo(other: Position): number {
		return this.line - other.line || this.character - other.character;
	}
	isBefore(other: Position): boolean {
		return this.compareTo(other) < 0;
	}
	isBeforeOrEqual(other: Position): boolean {
		return this.compareTo(other) <= 0;
	}
	isAfter(other: Position): boolean {
		return this.compareTo(other) > 0;
	}
	isAfterOrEqual(other: Position): boolean {
		return this.compareTo(other) >= 0;
	}
	isEqual(other: Position): boolean {
		return this.compareTo(other) === 0;
	}
	translate(lines = 0, characters = 0): Position {
		return new Position(this.line + lines, this.character + characters);
	}
	with(line = this.line, character = this.character): Position {
		return new Position(line, character);
	}
}

export class Range {
	readonly start: Position;
	readonly end: Position;

	constructor(start: Position | number, end: Position | number, endLine?: number, endCharacter?: number) {
		const [a, b] = typeof start === 'number' ? [new Position(start, end as number), new Position(endLine ?? 0, endCharacter ?? 0)] : [start, end as Position];
		[this.start, this.end] = a.isAfter(b) ? [b, a] : [a, b];
	}

	get isEmpty(): boolean {
		return this.start.isEqual(this.end);
	}
	get isSingleLine(): boolean {
		return this.start.line === this.end.line;
	}
	contains(at: Position | Range): boolean {
		return at instanceof Range ? this.contains(at.start) && this.contains(at.end) : !at.isBefore(this.start) && !at.isAfter(this.end);
	}
}

export class Selection extends Range {
	constructor(
		readonly anchor: Position,
		readonly active: Position,
	) {
		super(anchor, active);
	}
}

export class ThemeColor {
	constructor(readonly id: string) {}
}

export class MarkdownString {
	isTrusted = false;
	supportHtml = false;

	constructor(public value = '') {}

	appendMarkdown(text: string): this {
		this.value += text;
		return this;
	}
	appendText(text: string): this {
		return this.appendMarkdown(text);
	}
	appendCodeblock(code: string, language = ''): this {
		return this.appendMarkdown(`\n\`\`\`${language}\n${code}\n\`\`\`\n`);
	}
}

/** Of the pieces of a text editor (hovers, lenses, completions): the web editor has none, so they only carry their data. */
export class Holder {
	readonly parts: unknown[];

	constructor(...parts: unknown[]) {
		this.parts = parts;
	}
}
