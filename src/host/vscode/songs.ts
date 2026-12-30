// A song of the model as a document of VS Code. The user, git and other programs change the document too, so the model
// reads it each time and never keeps a text of its own for longer than a version.
import { homedir } from 'node:os';
import * as vscode from 'vscode';
import { changesFromDiff, changesFromEdits, editsOf, lf, lineColumn } from '../../shared/sync';
import type { Place } from '../model/place';
import { Signal } from '../model/signal';
import type { Song, SongChange, SongEdit, Songs } from '../model/song';
import type { Problems } from '../model/tabs';
import { songFileName } from '../../shared/songTitle';
import { placeOf, uriOf } from './places';
import { moveTab } from './tabs';

/** Shown in the Strudel editor. An unsaved song may come back from a restart as plain text. */
const inOurEditor = new WeakSet<vscode.TextDocument>();

export function songInEditor(document: vscode.TextDocument): Song {
	inOurEditor.add(document);
	return songOf(document);
}

class DocumentSong implements Song {
	readonly place: Place;
	readonly key: string;
	private read: { version: number; text: string };

	constructor(readonly document: vscode.TextDocument) {
		this.place = placeOf(document.uri);
		this.key = this.place.key;
		this.read = { version: document.version, text: lf(document.getText()) };
	}

	get name(): string {
		return this.unsaved ? songFileName(this.text) : this.place.name;
	}
	get unsaved(): boolean {
		return this.document.isUntitled;
	}
	get text(): string {
		if (this.read.version !== this.document.version) this.read = { version: this.document.version, text: lf(this.document.getText()) };
		return this.read.text;
	}
	get version(): number {
		return this.document.version;
	}
	get strudel(): boolean {
		return this.document.languageId === 'strudel' || inOurEditor.has(this.document);
	}
	get closed(): boolean {
		return this.document.isClosed;
	}

	async edit(edits: readonly SongEdit[]): Promise<boolean> {
		// VS Code calls an edit with nothing in it a failure.
		if (!edits.length) return true;
		const edit = new vscode.WorkspaceEdit();
		for (const { from, to, insert } of edits) edit.replace(this.document.uri, rangeIn(this.text, from, to), insert);
		return vscode.workspace.applyEdit(edit);
	}

	async save(): Promise<boolean> {
		return this.document.save();
	}

	/** The text as it was read last. In a change event it is the one before the change. */
	get before(): string {
		return this.read.text;
	}
}

const known = new WeakMap<vscode.TextDocument, DocumentSong>();

/** One song per document, so two of them can be compared with `===`. */
export function songOf(document: vscode.TextDocument): Song {
	let song = known.get(document);
	if (!song) known.set(document, (song = new DocumentSong(document)));
	return song;
}

export function documentOf(song: Song): vscode.TextDocument {
	if (!(song instanceof DocumentSong)) throw new Error(`${song.key} is not a document of VS Code`);
	return song.document;
}

/** The position of an offset of `text`, read with `\n` line endings, in its document. */
export function positionIn(text: string, offset: number): vscode.Position {
	const { line, character } = lineColumn(text, offset);
	return new vscode.Position(line, character);
}

export const rangeIn = (text: string, from: number, to: number) => new vscode.Range(positionIn(text, from), positionIn(text, to));

const changed = new Signal<SongChange>();
const closed = new Signal<Song>();

function changeOf({ document, contentChanges, reason }: vscode.TextDocumentChangeEvent): SongChange {
	const song = songOf(document) as DocumentSong;
	const { before } = song;
	const { text } = song;
	const byLine = contentChanges.map(({ range, text: insert }) => ({ start: range.start, end: range.end, text: insert }));
	let edits: SongEdit[] | undefined;
	return {
		song,
		get edits() {
			return (edits ??= editsOf(changesFromEdits(before, byLine, text) ?? changesFromDiff(before, text)));
		},
		...(reason === undefined ? {} : { by: reason === vscode.TextDocumentChangeReason.Undo ? 'undo' : 'redo' }),
	};
}

/** Follows the documents of the window. A song is read when it opens, so that its first change can be told from what it was. */
export function openSongs(): vscode.Disposable {
	const read = (document: vscode.TextDocument) => document.languageId === 'strudel' && songOf(document);
	vscode.workspace.textDocuments.forEach(read);
	return vscode.Disposable.from(
		vscode.workspace.onDidOpenTextDocument(read),
		// VS Code also reports a document that was only saved or marked as changed.
		vscode.workspace.onDidChangeTextDocument((event) => event.contentChanges.length && changed.fire(changeOf(event))),
		vscode.workspace.onDidCloseTextDocument((document) => closed.fire(songOf(document))),
		{ dispose: () => listed?.dispose() },
	);
}

/** The problems of all songs, in the Problems view and as squiggles. */
let listed: vscode.DiagnosticCollection | undefined;

export const problems: Problems = {
	show: (song, problem) => {
		listed ??= vscode.languages.createDiagnosticCollection('strdltn');
		const { uri } = documentOf(song);
		if (!problem) return listed.delete(uri);
		const { message, from, to } = problem;
		const { text } = song;
		// The Problems view needs a line: a problem without a place goes on the first one.
		const placed = from !== undefined && to !== undefined && to <= text.length;
		const range = placed ? rangeIn(text, from, to) : rangeIn(text, 0, text.split('\n', 1)[0]?.length ?? 0);
		const diagnostic = new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Error);
		diagnostic.source = 'strdltn';
		listed.set(uri, [diagnostic]);
	},
};

export const songs: Songs = {
	get open() {
		return vscode.workspace.textDocuments.map(songOf);
	},
	find: (place) => {
		const key = typeof place === 'string' ? place : place.key;
		const document = vscode.workspace.textDocuments.find(({ uri }) => uri.toString() === key);
		return document && songOf(document);
	},
	read: async (place) => songOf(await vscode.workspace.openTextDocument(uriOf(place))),
	create: async (content) => songOf(await vscode.workspace.openTextDocument({ language: 'strudel', content })),
	saveAs: async (song, name) => {
		const folder = vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file(homedir());
		const uri = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.joinPath(folder, name), filters: { 'Strudel songs': ['strudel'] } });
		if (!uri) return undefined;
		await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(song.text));
		await moveTab(song.place, placeOf(uri));
		return placeOf(uri);
	},
	rename: async (from, to) => {
		const edit = new vscode.WorkspaceEdit();
		edit.renameFile(uriOf(from), uriOf(to), { overwrite: false });
		return vscode.workspace.applyEdit(edit);
	},
	onChange: changed.on,
	onClose: closed.on,
};
