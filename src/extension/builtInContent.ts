// The demos, examples and snippets that come with strdltn. A song of them opens as a copy without a file: it plays and is
// edited from memory, and becomes the user's when they save it.
import { disk, home, type Log, type Song, songs, tabs } from '#host';
import { type BuiltIn, builtInText, NO_CONTENT, type PackedContent, unpackContent } from '../shared/builtIn';

export class BuiltInContent {
	content: BuiltIn = NO_CONTENT;
	/** The copy that is open, by the id of its row. */
	private readonly copies = new Map<string, string>();

	private loading: Promise<void> | undefined;

	constructor(private readonly output: Log) {}

	/** Read once, however often it is asked. */
	load(): Promise<void> {
		return (this.loading ??= this.read());
	}

	private async read(): Promise<void> {
		try {
			const packed = JSON.parse(await disk.text(home.tool.at('dist', 'content.json'))) as PackedContent;
			this.content = unpackContent(packed, (name, error) => this.output.line(`browser: the song ${name} that comes with strdltn is damaged (${error.message})`));
		} catch (error) {
			this.output.line(`browser: the demos and snippets are missing (${(error as Error).message})`);
		}
	}

	/** Shows the open copy of a row, or a new one. */
	async open(id: string): Promise<Song | undefined> {
		await this.load();
		const text = builtInText(this.content, id);
		if (text === undefined) return undefined;
		const song = this.copyOf(id, text) ?? (await songs.create(text));
		this.copies.set(id, song.key);
		await tabs.show(song.place, 'song');
		return song;
	}

	private copyOf(id: string, text: string): Song | undefined {
		const known = this.copies.get(id);
		// By its text after a restart, which keeps the open songs but not which row each came from.
		return songs.open.find((song) => song.unsaved && !song.closed && (song.key === known || song.text === text));
	}
}
