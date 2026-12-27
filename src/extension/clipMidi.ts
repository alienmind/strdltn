// The MIDI menu of a clip in the Arrangement: the clip as a .mid file on the system clipboard, in a file or in a drag
// out of the page, and a .mid file from the clipboard or a dialog put into the song. The notes come from the engine, so
// a clip made by code gives what it plays. See "MIDI clips" in doc/ARCHITECTURE.md.
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import * as vscode from 'vscode';
import { songBars, songSections } from '../shared/arrangement';
import { singleEdit } from '../shared/clipEdit';
import { parseArrangement } from '../shared/controls';
import { clipFile, clipFileName, clipNotes, type MidiInstrument, midiInstruments } from '../shared/midiClip';
import { pasteInstrument } from '../shared/midiPaste';
import { partName } from '../shared/midiRender';
import { lf } from '../shared/sync';
import type { ClipFileMessage, ClipMidiMessage } from './arrangement';
import { copiedFiles, copyFile, noFileClipboard } from './fileClipboard';
import type { MidiExport } from './midiExport';
import { applyEdits } from './textEdits';

type Part = { label: string; chain: number } | undefined;
type OutMessage = Extract<ClipMidiMessage, { bars: number }>;

const FILTERS = { 'MIDI files': ['mid', 'midi'] };
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export class ClipMidi {
	constructor(
		private readonly output: vscode.OutputChannel,
		private readonly engine: Pick<MidiExport, 'notes'>,
		private readonly evaluate: (document: vscode.TextDocument) => void,
	) {}

	/** Does what the menu asked; the answer to a `drag` goes back to the page. */
	async handle(document: vscode.TextDocument, part: Part, message: ClipMidiMessage): Promise<ClipFileMessage | undefined> {
		try {
			switch (message.op) {
				case 'copy':
					return void (await this.copy(document, part, message));
				case 'export':
					return void (await this.export(document, part, message));
				case 'drag': {
					const { name, bytes } = await this.file(document, part, message);
					return { type: 'clipFile', chain: message.chain, start: message.start, bars: message.bars, name, data: Buffer.from(bytes).toString('base64') };
				}
				case 'paste':
					return void (await this.paste(document, part?.chain, message.start));
				case 'import':
					return void (await this.import(document, part?.chain, message.start));
			}
		} catch (error) {
			this.output.appendLine(`clip midi: ${message.op}: ${messageOf(error)}`);
			void vscode.window.showErrorMessage(`strdltn: ${messageOf(error)}`);
		}
		return undefined;
	}

	/** The clip as the bytes of a .mid file. Throws with the reason when there is none. */
	private async file(document: vscode.TextDocument, part: Part, { start, bars }: OutMessage): Promise<{ name: string; bytes: Uint8Array; notes: number }> {
		if (!part) throw new Error('a member of a stack has no notes of its own to copy: split the song into tracks first');
		const answer = await this.engine.notes(document, [part.label], start + bars);
		if ('error' in answer && answer.error) throw new Error(answer.error);
		const haps = answer.parts?.[0]?.haps;
		if (!haps || !('cps' in answer)) throw new Error(`the engine has no part ${part.label}: play the song once`);
		const notes = clipNotes(haps, start, bars);
		if (!notes.length) throw new Error('the clip has no notes and no drum sounds a MIDI file can hold');
		return { name: clipFileName(basename(document.uri.path), part.label, start), bytes: clipFile(partName(part.label), answer.cps, bars, notes), notes: notes.length };
	}

	private async copy(document: vscode.TextDocument, part: Part, message: OutMessage): Promise<void> {
		const none = noFileClipboard();
		if (none) throw new Error(`the clip cannot be copied as a file: ${none}. Use Export as .mid`);
		const { name, bytes, notes } = await this.file(document, part, message);
		// The clipboard holds the file's path, not its bytes: the file stays for the system to clean up.
		const folder = join(tmpdir(), 'strdltn-midi');
		await mkdir(folder, { recursive: true });
		const path = join(folder, name);
		await writeFile(path, bytes);
		await copyFile(path);
		this.say(`copied ${name} (${plural(notes, 'note')}): paste it in a file browser`);
	}

	private async export(document: vscode.TextDocument, part: Part, message: OutMessage): Promise<void> {
		const { name, bytes, notes } = await this.file(document, part, message);
		const target = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.joinPath(document.uri, '..', name), filters: FILTERS });
		if (!target) return;
		await vscode.workspace.fs.writeFile(target, bytes);
		this.say(`wrote ${basename(target.path)} (${plural(notes, 'note')})`);
	}

	private async paste(document: vscode.TextDocument, chain: number | undefined, start: number): Promise<void> {
		const none = noFileClipboard();
		if (none) throw new Error(`a file cannot be pasted: ${none}. Use Import .mid`);
		const path = (await copiedFiles()).find((file) => /\.midi?$/i.test(file));
		if (!path) throw new Error('there is no .mid file on the clipboard: copy one in a file browser first');
		await this.put(document, chain, start, vscode.Uri.file(path));
	}

	private async import(document: vscode.TextDocument, chain: number | undefined, start: number): Promise<void> {
		const picked = await vscode.window.showOpenDialog({ canSelectMany: false, filters: FILTERS, openLabel: 'Import', defaultUri: vscode.Uri.joinPath(document.uri, '..') });
		if (picked?.[0]) await this.put(document, chain, start, picked[0]);
	}

	/** The instruments of a file into the song as one edit: one goes into the part clicked, several get a part each. */
	private async put(document: vscode.TextDocument, chain: number | undefined, start: number, uri: vscode.Uri): Promise<void> {
		const instruments = await pickInstruments(basename(uri.path), readInstruments(basename(uri.path), await vscode.workspace.fs.readFile(uri)));
		if (!instruments?.length) return;
		const text = lf(document.getText());
		const total = songBars(songSections(parseArrangement(text).sections));
		let code = text;
		let cut = 0;
		const parts: string[] = [];
		for (const instrument of instruments) {
			const pasted = pasteInstrument(code, instruments.length === 1 ? chain : undefined, start, instrument, total);
			if ('refused' in pasted) throw new Error(pasted.refused);
			code = pasted.code;
			cut = Math.max(cut, pasted.cut);
			if (pasted.part) parts.push(`$${pasted.part}`);
		}
		if (!(await applyEdits(document, text, { edits: [singleEdit(text, code)] }))) return;
		this.evaluate(document);
		const where = parts.length ? `new ${parts.length === 1 ? 'track' : 'tracks'} ${parts.join(', ')}` : 'a new clip';
		this.say(`${basename(uri.path)}: ${where} at bar ${start + 1}${cut ? `, ${plural(cut, 'bar')} cut at the end of the song` : ''}`);
	}

	private say(text: string): void {
		this.output.appendLine(`clip midi: ${text}`);
		void vscode.window.setStatusBarMessage(`strdltn: ${text}`, 8000);
	}
}

function readInstruments(name: string, bytes: Uint8Array): MidiInstrument[] {
	try {
		return midiInstruments(bytes);
	} catch (error) {
		throw new Error(`${name} cannot be read: ${messageOf(error)}`);
	}
}

async function pickInstruments(name: string, instruments: MidiInstrument[]): Promise<MidiInstrument[] | undefined> {
	if (!instruments.length) throw new Error(`${name} has no notes`);
	if (instruments.length === 1) return instruments;
	const items = instruments.map((instrument) => ({ label: instrument.name, description: `${instrument.kind}, ${plural(instrument.notes.length, 'note')}, ${plural(instrument.bars, 'bar')}`, instrument }));
	const picked = await vscode.window.showQuickPick(items, { title: `Tracks of ${name}`, placeHolder: 'One goes into the track you clicked, several get a track each', canPickMany: true });
	return picked?.map((item) => item.instrument);
}
