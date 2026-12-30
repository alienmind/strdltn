// An item of the Browser dropped onto a song in VS Code's text editor.
import * as vscode from 'vscode';
import { DROP_MIME } from '../../../shared/drop';
import { offsetAt } from '../../../shared/sync';
import type { TextNeeds } from '../../model/tabs';
import { rangeIn, songOf } from '../songs';

/** The item a drop names in its data, when the Browser's page sent one. */
async function named(data: vscode.DataTransfer): Promise<{ id?: string; index?: number }> {
	const item = data.get(DROP_MIME);
	if (!item) return {};
	try {
		const { id, index } = JSON.parse(await item.asString()) as { id?: string; index?: number };
		return { id, index };
	} catch {
		// Not ours or not JSON: the tool takes the last drag the Browser reported.
		return {};
	}
}

export const registerSongDrops = ({ dropped }: Pick<TextNeeds, 'dropped'>): vscode.Disposable =>
	vscode.languages.registerDocumentDropEditProvider('strudel', {
		provideDocumentDropEdits: async (document, position, data) => {
			const song = songOf(document);
			const { text } = song;
			const edits = await dropped(song, offsetAt(text, position.line, position.character), await named(data));
			if (!edits) return undefined;
			const drop = new vscode.DocumentDropEdit('');
			drop.additionalEdit = new vscode.WorkspaceEdit();
			for (const { from, to, insert } of edits) drop.additionalEdit.replace(document.uri, rangeIn(text, from, to), insert);
			return drop;
		},
	});
