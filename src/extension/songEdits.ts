// What the Browser, the Mixer and the gutter write into a song: an insert at the cursor, a drop at a place, a mute or a
// solo, and the cursor put at an offset. Each goes into the Strudel editor's page when the song has one in front, else
// into VS Code's text editor of it.
import * as vscode from 'vscode';
import type { CatalogItem } from '../shared/catalog';
import { labelEdit } from '../shared/chains';
import { chooseInsertEdits, type InsertArgument } from '../shared/context';
import { DROP_MIME, dropEdits } from '../shared/drop';
import { firmwareLoadEdit, HARDWARE_FM1_PROFILES, hardwareFirmwareCode, midimapLoadEdit } from '../shared/firmware';
import { lf, offsetAt } from '../shared/sync';
import type { Parts } from './parts';
import { isStrudel } from './songSessions';
import { positionIn, rangeIn } from './textEdits';

/** What a drop names: a Browser item by id, or plain text. */
export interface DropInfo {
	id?: string;
	index?: number;
	text?: string;
}

/** The line that loads a firmware or a MIDI map, when the song has none yet for the dropped item. */
function loadEdit(item: CatalogItem, text: string): { offset: number; text: string } | undefined {
	if (item.kind !== 'firmware') return undefined;
	if (item.runtime === 'hardware') {
		const profile = HARDWARE_FM1_PROFILES.find((p) => p.id === item.id.slice('firmware:'.length));
		return profile ? midimapLoadEdit(text, profile) : undefined;
	}
	if (!item.available && item.runtime !== 'fwsc' && item.url) return firmwareLoadEdit(text, item.url);
	return undefined;
}

export class SongEdits {
	constructor(private readonly p: Parts) {}

	/** Mute or solo of a part, written into the song and heard at once. */
	async toggleChain(document: vscode.TextDocument, chain: number, button: 'mute' | 'solo'): Promise<void> {
		const text = lf(document.getText());
		const change = labelEdit(text, chain, button);
		if (!change) return;
		const edit = new vscode.WorkspaceEdit();
		edit.replace(document.uri, rangeIn(text, change.from, change.to), change.insert);
		if (await vscode.workspace.applyEdit(edit)) this.p.sessions.evaluateIfPlaying(document);
	}

	previewSound(name: string, index: number): void {
		const session = this.p.sessions.activeEditor() ?? this.p.sessions.last();
		// Samples and plain waves play in the Browser without this. What is left needs the
		// engine: soundfonts, supersaw, firmwares.
		if (!session) return void vscode.window.showInformationMessage(`"${name}" is played by the Strudel engine: open a .strudel file first.`);
		session.preview(name, index);
	}

	/**
	 * Inserts at the cursor of whichever editor the user is working in. The Strudel
	 * editor is a webview, so `activeTextEditor` is undefined while it is the active tab.
	 */
	async insertText(text: string, bare?: string, argument?: InsertArgument, bank?: string): Promise<void> {
		const strudel = this.p.sessions.activeEditor();
		const native = vscode.window.activeTextEditor;
		if (strudel) return strudel.insert(text, bare, argument, bank);
		const applyNative = async (editor: vscode.TextEditor, selections: readonly vscode.Selection[]) => {
			const code = lf(editor.document.getText());
			const at = (position: vscode.Position) => offsetAt(code, position.line, position.character);
			const seen = new Set<string>();
			const edits = selections
				.flatMap((selection) => chooseInsertEdits(code, at(selection.start), at(selection.end), text, bare, argument, bank))
				.filter((e) => {
					const key = `${e.from}:${e.to}:${e.insert}`;
					if (seen.has(key)) return false;
					seen.add(key);
					return true;
				});
			await editor.edit((builder) => {
				for (const e of edits) builder.replace(rangeIn(code, e.from, e.to), e.insert);
			});
		};
		// Only into a Strudel file. A click in the Sounds view (before the Browser) while a
		// markdown file had the focus typed sound names into it, and nobody saw it happen.
		if (isStrudel(native)) return applyNative(native, native.selections);
		const last = this.p.sessions.last('editor');
		if (last) return last.insert(text, bare, argument, bank);
		// A tab of ours is in front (the firmware screen), and the song is in the native editor beside it.
		const visible = vscode.window.visibleTextEditors.find(isStrudel);
		if (visible) return applyNative(visible, [visible.selection]);
		void vscode.window.showInformationMessage('Open a .strudel file to insert into.');
	}

	/** The song an insert goes into, picked as insertText picks it. */
	insertTarget(): vscode.TextDocument | undefined {
		const native = vscode.window.activeTextEditor;
		const session = this.p.sessions.activeEditor() ?? (isStrudel(native) ? undefined : this.p.sessions.last('editor'));
		return session?.document ?? (isStrudel(native) ? native.document : vscode.window.visibleTextEditors.find(isStrudel)?.document);
	}

	/**
	 * A firmware's line at the cursor. A cached firmware plays only in a song that loads it, so when the song has no
	 * `firmware('<url>')` for it, that line goes in first, at the top (firmwareLoadEdit). Both editors follow a
	 * WorkspaceEdit, and the cursor moves with the text above it, so the line at the cursor still lands where it was.
	 */
	async insertFirmware(text: string, bare: string, url?: string): Promise<void> {
		const document = this.insertTarget();
		if (url && document) {
			const code = lf(document.getText());
			const load = firmwareLoadEdit(code, url);
			if (load) {
				const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
				const edit = new vscode.WorkspaceEdit();
				edit.insert(document.uri, positionIn(code, load.offset), load.text.replace(/\n/g, eol));
				await vscode.workspace.applyEdit(edit);
			}
		}
		return this.insertText(text, bare);
	}

	/** Inserts a real FM-1 hardware MIDI profile line plus its `midimaps(...)` header when missing. */
	async insertHardware(id: string): Promise<void> {
		const profile = HARDWARE_FM1_PROFILES.find((p) => p.id === id);
		if (!profile) return;
		const port = this.p.midi.findOutput('fm-1') ?? profile.defaultPort;
		const snippet = hardwareFirmwareCode(profile, port);
		const native = vscode.window.activeTextEditor;
		const target = this.p.sessions.activeEditor()?.document ?? (isStrudel(native) ? native.document : this.p.sessions.last()?.document);
		if (target) {
			const text = lf(target.getText());
			const mapLoad = midimapLoadEdit(text, profile);
			if (mapLoad) {
				const edit = new vscode.WorkspaceEdit();
				edit.insert(target.uri, positionIn(text, mapLoad.offset), mapLoad.text);
				await vscode.workspace.applyEdit(edit);
			}
		}
		await this.insertText(snippet.code, snippet.name);
	}

	/** Expands a dragged Browser item into a full playable line at `offset` in the Strudel editor, installing Available firmwares automatically. */
	async dropOntoDocument(document: vscode.TextDocument, offset: number, info: DropInfo): Promise<void> {
		const resolved = this.p.browser.resolveDrop(info.id, info.index);
		if (!resolved) {
			if (!info.text) return;
			const text = lf(document.getText());
			const edit = new vscode.WorkspaceEdit();
			edit.insert(document.uri, positionIn(text, Math.max(0, Math.min(text.length, offset))), info.text);
			await vscode.workspace.applyEdit(edit);
			return;
		}
		const { item } = resolved;
		if (item.kind === 'firmware' && item.available) {
			await this.p.market.install(item.id.slice('firmware:'.length));
			await Promise.all([...this.p.sessions.all].map((s) => s.refreshFirmware()));
		}
		const edit = this.dropEdit(document, lf(document.getText()), item, offset, resolved.index, resolved.trim);
		if (await vscode.workspace.applyEdit(edit)) this.p.sessions.evaluateIfPlaying(document);
	}

	/** The item's line at `offset` of `text`, and before it the line that loads its firmware or MIDI map. */
	private dropEdit(document: vscode.TextDocument, text: string, item: CatalogItem, offset: number, index?: number, trim?: string): vscode.WorkspaceEdit {
		const midiPort = item.kind === 'firmware' && item.runtime === 'hardware' ? this.p.midi.findOutput('fm-1') : undefined;
		const changes = dropEdits(item, text, offset, index, { midiPort, trim });
		const edit = new vscode.WorkspaceEdit();
		const load = loadEdit(item, text);
		if (load) edit.insert(document.uri, positionIn(text, load.offset), load.text);
		for (const change of changes) edit.replace(document.uri, rangeIn(text, change.from, change.to), change.insert);
		return edit;
	}

	/** Dropping a synth, firmware, drum or snippet from the Browser onto the native VS Code editor. */
	dropProvider(): vscode.Disposable {
		return vscode.languages.registerDocumentDropEditProvider('strudel', {
			provideDocumentDropEdits: async (document, position, dataTransfer) => {
				const named = await this.droppedId(dataTransfer);
				const resolved = this.p.browser.resolveDrop(named.id, named.index);
				if (!resolved) return undefined;
				const { item } = resolved;
				if (item.kind === 'firmware' && item.available) await this.p.market.install(item.id.slice('firmware:'.length));
				const text = lf(document.getText());
				const drop = new vscode.DocumentDropEdit('');
				drop.additionalEdit = this.dropEdit(document, text, item, offsetAt(text, position.line, position.character), resolved.index);
				return drop;
			},
		});
	}

	/** The item a drop names in its data, when the Browser's page sent one. */
	private async droppedId(dataTransfer: vscode.DataTransfer): Promise<{ id?: string; index?: number }> {
		const mime = dataTransfer.get(DROP_MIME);
		if (!mime) return {};
		try {
			const parsed = JSON.parse(await mime.asString()) as { id?: string; index?: number };
			return { id: parsed.id, index: parsed.index };
		} catch {
			// Not ours or not JSON: resolveDrop falls back to the last drag the Browser reported.
			return {};
		}
	}

	/**
	 * Puts the cursor at an offset of a song: in its Strudel editor when it has one,
	 * else in the native editor, opened where the song already shows.
	 */
	async revealOffset(document: vscode.TextDocument, offset: number): Promise<void> {
		const strudel = this.p.sessions.find(document.uri, 'editor');
		if (strudel) {
			strudel.panel.reveal(undefined, false);
			return strudel.select(offset);
		}
		const shown = vscode.window.visibleTextEditors.find((e) => e.document === document);
		const position = positionIn(lf(document.getText()), offset);
		await vscode.window.showTextDocument(document, { viewColumn: shown?.viewColumn, selection: new vscode.Range(position, position) });
	}

	/** The Browser calls these itself. They stay commands for keybindings and for the test, with a sound or a snippet given by name. */
	commands(): vscode.Disposable[] {
		return [
			vscode.commands.registerCommand('strdltn.previewSound', (arg: { sound: { name: string }; index?: number }) => this.previewSound(arg.sound.name, arg.index ?? 0)),
			vscode.commands.registerCommand('strdltn.insertSound', (arg: { sound: { name: string } }) => this.insertText(arg.sound.name)),
			// The header of a snippet describes it. Only the code goes into the song.
			vscode.commands.registerCommand('strdltn.insertSnippet', (snippet: { name: string }) => {
				const found = this.p.snippets.find(snippet.name);
				if (found) return this.insertText(found.code);
			}),
			this.dropProvider(),
		];
	}
}
