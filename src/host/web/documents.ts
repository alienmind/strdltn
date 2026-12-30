// The open text files. A song saves itself a moment after an edit: there is no unsaved state for the user to think of.
import { lf } from '../../shared/sync';
import type { Place } from '../model/place';
import { Signal } from '../model/signal';
import type { Song, SongChange, SongEdit, Songs } from '../model/song';
import { applyEdits } from './edits';
import { files, ROOT } from './files';
import { here } from './project';
import { post } from './shell';

const SAVE_MS = 300;

class FileSong implements Song {
	readonly key: string;
	readonly name: string;
	readonly strudel: boolean;
	version = 1;
	closed = false;
	private dirty = false;
	private writing: Promise<boolean> = Promise.resolve(true);
	private timer: ReturnType<typeof setTimeout> | undefined;
	private now: string;
	/** The file goes back with the line endings it came with. */
	private readonly crlf: boolean;

	constructor(
		readonly place: Place,
		text: string,
		private readonly changed: Signal<SongChange>,
	) {
		this.key = place.key;
		this.name = place.name;
		this.strudel = place.name.endsWith('.strudel');
		this.crlf = text.includes('\r\n');
		this.now = lf(text);
	}

	get text(): string {
		return this.now;
	}

	/** All edits are made on the text as it is now. False when they overlap. */
	async edit(edits: readonly SongEdit[]): Promise<boolean> {
		return this.change(edits);
	}

	/** At once, before anything is awaited. */
	change(asked: readonly SongEdit[]): boolean {
		const edits = asked.map(({ from, to, insert }) => ({ from, to, insert: lf(insert) }));
		const text = applyEdits(this.now, edits);
		if (text === undefined) return false;
		if (text === this.now) return true;
		this.now = text;
		this.version++;
		this.dirty = true;
		clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.save(), SAVE_MS);
		// From the end of the text to its start, as every host lists them.
		this.changed.fire({ song: this, edits: edits.sort((a, b) => b.from - a.from) });
		return true;
	}

	/** The file was written by somebody else. */
	replace(text: string): void {
		if (lf(text) !== this.now) this.change([{ from: 0, to: this.now.length, insert: text }]);
	}

	/** Ends when the text is in the storage, also when an earlier call writes it. */
	save(): Promise<boolean> {
		clearTimeout(this.timer);
		if (this.dirty) this.writing = this.writing.then(() => this.write());
		return this.writing;
	}

	private async write(): Promise<boolean> {
		if (!this.dirty) return true;
		this.dirty = false;
		try {
			await files.writeOnly(this.place.path, new TextEncoder().encode(this.crlf ? this.now.replace(/\n/g, '\r\n') : this.now));
			return true;
		} catch (error) {
			this.dirty = true;
			post({ type: 'say', text: `Not saved: ${(error as Error).message}. Download your songs from the Files view.`, ms: 15_000 });
			return false;
		}
	}
}

export class Documents {
	private readonly all = new Map<string, FileSong>();
	private readonly opening = new Map<string, Promise<FileSong>>();
	private readonly changed = new Signal<SongChange>();
	private readonly closed = new Signal<Song>();
	private readonly moved = new Signal<{ from: Place; to: Place }>();
	readonly onChange = this.changed.on;
	readonly onClose = this.closed.on;
	/** A file or a folder moved. The window closes what it had open of it and opens it at its new place. */
	readonly onMove = this.moved.on;

	constructor() {
		files.onWritten = (path, bytes) => this.all.get(path)?.replace(new TextDecoder().decode(bytes));
	}

	get open(): FileSong[] {
		return [...this.all.values()];
	}

	at(place: Place): FileSong | undefined {
		return this.all.get(place.path);
	}

	async read(place: Place): Promise<FileSong> {
		const known = this.at(place);
		if (known) return known;
		let opening = this.opening.get(place.path);
		if (!opening) {
			opening = this.load(place).finally(() => this.opening.delete(place.path));
			this.opening.set(place.path, opening);
		}
		return opening;
	}

	private async load(place: Place): Promise<FileSong> {
		const song = new FileSong(place, new TextDecoder().decode(await files.read(place.path)), this.changed);
		this.all.set(place.path, song);
		return song;
	}

	/** A song without a file gets one: everything the user sees is in the Files view. */
	async create(text: string): Promise<FileSong> {
		const taken = new Set((files.list(ROOT) ?? []).map(({ name }) => name));
		let name = 'Untitled.strudel';
		for (let i = 2; taken.has(name); i++) name = `Untitled ${i}.strudel`;
		const place = here(ROOT).at(name);
		await files.write(place.path, new TextEncoder().encode(text));
		return this.read(place);
	}

	async move(from: Place, to: Place): Promise<void> {
		await this.saveAll();
		await files.move(from.path, to.path);
		this.moved.fire({ from, to });
	}

	close(place: Place): void {
		const song = this.at(place);
		if (!song) return;
		this.all.delete(place.path);
		void song.save();
		song.closed = true;
		this.closed.fire(song);
	}

	/** False when one of them could not be saved. */
	async saveAll(): Promise<boolean> {
		return (await Promise.all(this.open.map((song) => song.save()))).every(Boolean);
	}
}

export const documents = new Documents();

export const songs: Songs = {
	get open() {
		return documents.open;
	},
	find: (place) => documents.open.find(({ key }) => key === (typeof place === 'string' ? place : place.key)),
	read: (place) => documents.read(place),
	create: (content) => documents.create(content),
	rename: async (from, to) => {
		try {
			await documents.move(from, to);
			return true;
		} catch (error) {
			console.error(error);
			return false;
		}
	},
	onChange: documents.onChange,
	onClose: documents.onClose,
};
