// The open text files. A document saves itself a moment after an edit: there is no unsaved state for the user to think of.
import { lf, lineColumn, type TextEdit as SongEdit } from '../../shared/sync';
import type { Song, SongChange, Songs } from '../model/song';
import { Signal } from '../model/signal';
import { EventEmitter, Position, Range } from './basics';
import { files, ROOT } from './files';
import { applyEdits, Lines, type TextEdit } from './lines';
import { placeOf, uriOf } from './project';
import { post } from './shell';
import { Uri } from './uri';

const SAVE_MS = 300;

export enum EndOfLine {
	LF = 1,
	CRLF = 2,
}

export enum TextDocumentChangeReason {
	Undo = 1,
	Redo = 2,
}

export interface ChangeEvent {
	document: TextDocument;
	contentChanges: { range: Range; rangeOffset: number; rangeLength: number; text: string; from: number; to: number }[];
	reason?: TextDocumentChangeReason;
}

const languageOf = (path: string) => (path.endsWith('.strudel') ? 'strudel' : path.endsWith('.md') ? 'markdown' : path.endsWith('.json') ? 'json' : 'plaintext');
const at = ({ line, character }: { line: number; character: number }) => new Position(line, character);

export class TextDocument implements Song {
	private lines: Lines;
	private timer: ReturnType<typeof setTimeout> | undefined;
	version = 1;
	isDirty = false;
	isClosed = false;
	readonly isUntitled = false;
	readonly place;
	readonly key: string;

	constructor(
		readonly uri: Uri,
		text: string,
		private readonly owner: Documents,
	) {
		this.lines = new Lines(text);
		this.place = placeOf(uri);
		this.key = this.place.key;
	}

	get name(): string {
		return this.place.name;
	}
	/** The kept text has the line endings of the file. */
	get text(): string {
		return lf(this.lines.text);
	}
	get strudel(): boolean {
		return this.languageId === 'strudel';
	}
	get closed(): boolean {
		return this.isClosed;
	}

	async edit(edits: readonly SongEdit[]): Promise<boolean> {
		const { text } = this;
		const ending = this.eol === EndOfLine.CRLF ? '\r\n' : '\n';
		const kept = (offset: number) => (ending === '\n' ? offset : this.lines.offsetAt(lineColumn(text, offset)));
		return this.change(edits.map(({ from, to, insert }) => ({ from: kept(from), to: kept(to), text: lf(insert).replace(/\n/g, ending) })));
	}

	get languageId(): string {
		return languageOf(this.uri.path);
	}
	get fileName(): string {
		return this.uri.fsPath;
	}
	get eol(): EndOfLine {
		return this.lines.text.includes('\r\n') ? EndOfLine.CRLF : EndOfLine.LF;
	}
	get lineCount(): number {
		return this.lines.count;
	}

	getText(range?: Range): string {
		return range ? this.lines.text.slice(this.offsetAt(range.start), this.offsetAt(range.end)) : this.lines.text;
	}

	offsetAt(position: Position): number {
		return this.lines.offsetAt(position);
	}

	positionAt(offset: number): Position {
		return at(this.lines.placeAt(offset));
	}

	lineAt(where: number | Position) {
		const lineNumber = typeof where === 'number' ? where : where.line;
		const text = this.lines.line(lineNumber);
		const range = new Range(lineNumber, 0, lineNumber, text.length);
		return { lineNumber, text, range, rangeIncludingLineBreak: new Range(lineNumber, 0, lineNumber + 1, 0), firstNonWhitespaceCharacterIndex: text.search(/\S|$/), isEmptyOrWhitespace: !text.trim() };
	}

	validateRange(range: Range): Range {
		return new Range(this.positionAt(this.offsetAt(range.start)), this.positionAt(this.offsetAt(range.end)));
	}

	/** All edits are made on the text as it is now. False when they overlap. */
	change(edits: TextEdit[], reason?: TextDocumentChangeReason): boolean {
		const text = applyEdits(this.lines.text, edits);
		if (text === undefined) return false;
		if (text === this.lines.text) return true;
		// VS Code lists the changes from the end of the text to its start.
		const { lines } = this;
		const plain = (offset: number) => (lines.text.includes('\r') ? lf(lines.text.slice(0, offset)).length : offset);
		const contentChanges = [...edits]
			.sort((a, b) => b.from - a.from)
			.map((edit) => ({ range: new Range(this.positionAt(edit.from), this.positionAt(edit.to)), rangeOffset: edit.from, rangeLength: edit.to - edit.from, text: edit.text, from: plain(edit.from), to: plain(edit.to) }));
		this.lines = new Lines(text);
		this.version++;
		this.isDirty = true;
		clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.save(), SAVE_MS);
		this.owner.changed.fire({ document: this, contentChanges, ...(reason ? { reason } : {}) });
		return true;
	}

	async save(): Promise<boolean> {
		clearTimeout(this.timer);
		if (!this.isDirty) return true;
		this.isDirty = false;
		try {
			await files.writeOnly(this.uri, new TextEncoder().encode(this.lines.text));
			this.owner.saved.fire(this);
			return true;
		} catch (error) {
			this.isDirty = true;
			post({ type: 'say', text: `Not saved: ${(error as Error).message}. Download your songs from the Files view.`, ms: 15_000 });
			return false;
		}
	}
}

export class Documents {
	readonly all = new Map<string, TextDocument>();
	readonly changed = new EventEmitter<ChangeEvent>();
	readonly saved = new EventEmitter<TextDocument>();
	readonly opened = new EventEmitter<TextDocument>();
	readonly closed = new EventEmitter<TextDocument>();
	/** A file or a folder moved. The window closes what it had open of it and opens it at its new place. */
	readonly renamed = new EventEmitter<{ from: Uri; to: Uri }>();
	private readonly opening = new Map<string, Promise<TextDocument>>();

	constructor() {
		files.onWritten = (path, bytes) => this.written(path, new TextDecoder().decode(bytes));
	}

	async open(what?: Uri | string | { language?: string; content?: string }): Promise<TextDocument> {
		if (what === undefined || (typeof what === 'object' && !(what instanceof Uri))) return this.create(what?.language, what?.content ?? '');
		const uri = typeof what === 'string' ? Uri.file(what) : what;
		const known = this.all.get(uri.path);
		if (known) return known;
		let opening = this.opening.get(uri.path);
		if (!opening) {
			opening = this.load(uri).finally(() => this.opening.delete(uri.path));
			this.opening.set(uri.path, opening);
		}
		return opening;
	}

	private async load(uri: Uri): Promise<TextDocument> {
		const document = new TextDocument(uri, new TextDecoder().decode(await files.readFile(uri)), this);
		this.all.set(uri.path, document);
		this.opened.fire(document);
		return document;
	}

	/** A text without a file gets one: everything the user sees is in the Files view. */
	private async create(language = 'plaintext', content: string): Promise<TextDocument> {
		const ending = language === 'strudel' ? 'strudel' : language === 'json' ? 'json' : language === 'markdown' ? 'md' : 'txt';
		const taken = new Set(((await files.readDirectory(Uri.file(ROOT))) ?? []).map(([name]) => name));
		let name = `Untitled.${ending}`;
		for (let i = 2; taken.has(name); i++) name = `Untitled ${i}.${ending}`;
		const uri = Uri.file(`${ROOT}/${name}`);
		await files.writeFile(uri, new TextEncoder().encode(content));
		return this.open(uri);
	}

	close(document: TextDocument): void {
		if (!this.all.delete(document.uri.path)) return;
		void document.save();
		document.isClosed = true;
		this.closed.fire(document);
	}

	async saveAll(): Promise<void> {
		await Promise.all([...this.all.values()].map((document) => document.save()));
	}

	private written(path: string, text: string): void {
		const document = this.all.get(path);
		if (document && document.getText() !== text) document.change([{ from: 0, to: document.getText().length, text }]);
	}
}

export const documents = new Documents();

type Step = { uri: Uri; range: Range; text: string } | { file: 'rename'; from: Uri; to: Uri } | { file: 'create' | 'delete'; uri: Uri };

export class WorkspaceEdit {
	readonly steps: Step[] = [];

	get size(): number {
		return this.entries().length;
	}
	replace(uri: Uri, range: Range, text: string): void {
		this.steps.push({ uri, range, text });
	}
	insert(uri: Uri, position: Position, text: string): void {
		this.replace(uri, new Range(position, position), text);
	}
	delete(uri: Uri, range: Range): void {
		this.replace(uri, range, '');
	}
	renameFile(from: Uri, to: Uri): void {
		this.steps.push({ file: 'rename', from, to });
	}
	createFile(uri: Uri): void {
		this.steps.push({ file: 'create', uri });
	}
	deleteFile(uri: Uri): void {
		this.steps.push({ file: 'delete', uri });
	}
	entries(): [Uri, { range: Range; newText: string }[]][] {
		const all = new Map<string, [Uri, { range: Range; newText: string }[]]>();
		for (const step of this.steps) {
			if ('file' in step) continue;
			const entry = all.get(step.uri.path) ?? [step.uri, []];
			entry[1].push({ range: step.range, newText: step.text });
			all.set(step.uri.path, entry);
		}
		return [...all.values()];
	}
}

/** False when an edit could not be made. The songs that are open change at once, before anything is awaited. */
export async function applyEdit(edit: WorkspaceEdit): Promise<boolean> {
	try {
		for (const [uri, changes] of edit.entries()) {
			const document = documents.all.get(uri.path) ?? (await documents.open(uri));
			const edits = changes.map(({ range, newText }) => ({ from: document.offsetAt(range.start), to: document.offsetAt(range.end), text: newText }));
			if (!document.change(edits)) return false;
		}
		for (const step of edit.steps) if ('file' in step) await fileStep(step);
		return true;
	} catch (error) {
		console.error(error);
		return false;
	}
}

async function fileStep(step: Extract<Step, { file: string }>): Promise<void> {
	if (step.file === 'rename') {
		await documents.saveAll();
		await files.rename(step.from, step.to);
		documents.renamed.fire(step);
	} else if (step.file === 'create') await files.writeFile(step.uri, new Uint8Array());
	else await files.delete(step.uri);
}

const changed = new Signal<SongChange>();
documents.changed.event(({ document, contentChanges, reason }) => {
	// The page reports each change once, with offsets in the text before it.
	const edits = contentChanges.map(({ from, to, text }) => ({ from, to, insert: lf(text) }));
	changed.fire({ song: document, edits, ...(reason ? { by: reason === TextDocumentChangeReason.Undo ? 'undo' : 'redo' } : {}) });
});
const closed = new Signal<Song>();
documents.closed.event((document) => closed.fire(document));

/** Every document of the page is a song. */
export const songOf = (document: unknown): Song => document as TextDocument;
export const documentOf = (song: Song): TextDocument => song as TextDocument;

export const songs: Songs = {
	get open() {
		return [...documents.all.values()];
	},
	find: (place) => [...documents.all.values()].find(({ key }) => key === (typeof place === 'string' ? place : place.key)),
	read: (place) => documents.open(uriOf(place)),
	create: (content) => documents.open({ language: 'strudel', content }),
	rename: async (from, to) => {
		const edit = new WorkspaceEdit();
		edit.renameFile(uriOf(from), uriOf(to));
		return applyEdit(edit);
	},
	onChange: changed.on,
	onClose: closed.on,
};
