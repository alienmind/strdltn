// The MIDI mappings of the song in front, from MAPPINGS in Music Controls: a popup over the song's main view in the
// Strudel editor (the code, the Arrangement or the Session), or a quick pick over VS Code's text editor, which has no
// page of ours. A row's Remove is the knob button of its slider (`knobLearnAt` with `toggle`), so the edit is the same.
import * as vscode from 'vscode';
import { readChains } from '../shared/chains';
import type { MappingRow } from '../shared/protocol';
import { lf } from '../shared/sync';
import type { Session } from './session';

/** The sliders of a song that a knob moves, with the CC, the line and the code. */
export function mappingRows(text: string): MappingRow[] {
	const model = readChains(lf(text));
	if ('error' in model) return [];
	return model.sliders.flatMap((s) => (s.knob === undefined ? [] : [{ from: s.from, cc: s.knob, line: s.line ?? 0, code: s.code ?? '' }]));
}

export function registerMappings(page: () => Session | undefined): vscode.Disposable {
	return vscode.commands.registerCommand('strdltn.mappings.show', async () => {
		const session = page();
		if (session) return session.post({ type: 'mappings', rows: mappingRows(session.document.getText()) });
		const editor = vscode.window.activeTextEditor;
		if (editor?.document.languageId !== 'strudel') return void vscode.window.showInformationMessage('strdltn: open a song to see its MIDI mappings.');
		const rows = mappingRows(editor.document.getText());
		if (!rows.length) return void vscode.window.showInformationMessage('strdltn: this song has no MIDI mappings: MIDI MAP in Music Controls makes them.');
		const picked = await vscode.window.showQuickPick(
			rows.map((row) => ({ label: `CC ${row.cc}`, description: `line ${row.line}`, detail: row.code, row })),
			{ placeHolder: 'MIDI mappings of the song: pick one to show its line' },
		);
		if (!picked) return;
		const at = new vscode.Position(Math.max(0, picked.row.line - 1), 0);
		editor.selection = new vscode.Selection(at, at);
		editor.revealRange(new vscode.Range(at, at), vscode.TextEditorRevealType.InCenter);
	});
}
