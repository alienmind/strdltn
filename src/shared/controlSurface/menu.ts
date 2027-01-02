// The menu a surface with a screen opens to add or to swap something: lists in lists, eight entries in sight at a time. A wheel moves
// through a list and its press goes in, or chooses; the buttons under the display are the entries in sight. Pure: what the
// entries are is addTree.ts, what a choice does is the host's.

export const IN_SIGHT = 8;

export interface MenuEntry<Choice> {
	label: string;
	/** More words on it, shown while it is marked. */
	detail?: string;
	/** In place of the color of the menu. */
	color?: string;
	/** A list behind it; without one it is a choice. */
	entries?: () => MenuEntry<Choice>[];
	choice?: Choice;
}

interface Level<Choice> {
	title: string;
	entries: MenuEntry<Choice>[];
	at: number;
}

export class SurfaceMenu<Choice> {
	private readonly levels: [Level<Choice>, ...Level<Choice>[]];

	constructor(title: string, entries: MenuEntry<Choice>[]) {
		this.levels = [{ title, entries, at: 0 }];
	}

	private get level(): Level<Choice> {
		return this.levels.at(-1) ?? this.levels[0];
	}

	get path(): string[] {
		return this.levels.map(({ title }) => title);
	}

	get entries(): readonly MenuEntry<Choice>[] {
		return this.level.entries;
	}

	get at(): number {
		return this.level.at;
	}

	get marked(): MenuEntry<Choice> | undefined {
		return this.level.entries[this.level.at];
	}

	/** The first entry in sight: the list turns over by pages, so a button keeps its entry while the mark moves. */
	get first(): number {
		return Math.floor(this.level.at / IN_SIGHT) * IN_SIGHT;
	}

	/** True when the mark moved. */
	turn(by: number): boolean {
		const { level } = this;
		const at = Math.max(0, Math.min(level.entries.length - 1, level.at + by));
		if (at === level.at) return false;
		level.at = at;
		return true;
	}

	/** Goes into the marked list, or gives back the choice. */
	press(): Choice | undefined {
		const { marked } = this;
		if (!marked?.entries) return marked?.choice;
		const entries = marked.entries();
		this.levels.push({ title: marked.label, entries: entries.length ? entries : [{ label: 'Nothing here yet' }], at: 0 });
		return undefined;
	}

	/** Entry `index` of those in sight: a list opens, a choice is marked first and chosen by the second press. */
	pick(index: number): Choice | undefined {
		const { level } = this;
		const at = this.first + index;
		const entry = level.entries[at];
		if (!entry) return undefined;
		const again = level.at === at;
		level.at = at;
		return entry.entries || again ? this.press() : undefined;
	}

	/** One list back. False: this is the first one. */
	back(): boolean {
		if (this.levels.length === 1) return false;
		this.levels.pop();
		return true;
	}
}
