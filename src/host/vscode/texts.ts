import * as vscode from 'vscode';
import { offsetAt } from '../../shared/sync';
import { together } from '../model/signal';
import type { Song } from '../model/song';
import type { TextView, TextViews } from '../model/tabs';
import { registerFunctionHelp } from './text/functionHelp';
import { LineBadges } from './text/lineBadges';
import { PartLenses } from './text/partLenses';
import { partFolds, PartShading } from './text/partShading';
import { registerSongDrops } from './text/songDrops';
import { documentOf, positionIn, rangeIn, songOf } from './songs';

function viewOf(editor: vscode.TextEditor): TextView {
	const song = songOf(editor.document);
	const offset = ({ line, character }: vscode.Position) => offsetAt(song.text, line, character);
	return {
		song,
		get selections() {
			return editor.selections.map(({ anchor, active }) => ({ anchor: offset(anchor), head: offset(active) }));
		},
		edit: async (edits) => {
			const { text } = song;
			return editor.edit((builder) => {
				for (const { from, to, insert } of edits) builder.replace(rangeIn(text, from, to), insert);
			});
		},
		focus: async () => void (await vscode.window.showTextDocument(editor.document, { viewColumn: editor.viewColumn, preserveFocus: false })),
	};
}

export const isSong = (editor: vscode.TextEditor | undefined): editor is vscode.TextEditor => editor?.document.languageId === 'strudel';

export const editorsOf = (song: Song) => vscode.window.visibleTextEditors.filter(({ document }) => document === documentOf(song));

export const texts: TextViews = {
	get front() {
		const editor = vscode.window.activeTextEditor;
		return isSong(editor) ? viewOf(editor) : undefined;
	},
	get shown() {
		return vscode.window.visibleTextEditors.filter(isSong).map(viewOf);
	},
	open: async (song, at) => {
		const position = at === undefined ? undefined : positionIn(song.text, at);
		const shown = editorsOf(song)[0];
		await vscode.window.showTextDocument(documentOf(song), { viewColumn: shown?.viewColumn, ...(position ? { selection: new vscode.Range(position, position) } : {}) });
	},
	onFront: (listener) => vscode.window.onDidChangeActiveTextEditor(() => listener()),
	onSelect: (listener) => vscode.window.onDidChangeTextEditorSelection(({ textEditor }) => isSong(textEditor) && listener(viewOf(textEditor))),
	fold: async (on) => {
		const editor = vscode.window.activeTextEditor;
		if (isSong(editor)) await vscode.commands.executeCommand(on ? 'editor.fold' : 'editor.unfold', { levels: 1, selectionLines: partFolds(songOf(editor.document).text).map(({ start }) => start) });
	},
	extend: (needs) => together(registerFunctionHelp(needs.docs), new PartLenses(), new PartShading(), new LineBadges(needs), registerSongDrops(needs)),
};
