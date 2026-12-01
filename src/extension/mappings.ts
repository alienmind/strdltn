// The MIDI mappings of the song in front, from MAPPINGS in Music Controls: a popup over the song's main view in the
// Strudel editor (the code, the Arrangement or the Session), or a quick pick over VS Code's text editor, which has no
// page of ours. A row's Remove takes the knob off as a second click on the knob button does, then the popup gets the rows
// again.
import * as vscode from 'vscode';
import { mappingFrom, mappingRows } from '../shared/mappings';
import { lf } from '../shared/sync';
import type { KnobLearn } from './knobs';
import type { Session } from './session';

/** Remove in the popup: the row's slider is found in the text as it is now, by CC and line, and the rows go back. */
export async function removeMapping(session: Session, knobs: KnobLearn, cc: number, line: number): Promise<void> {
	const from = mappingFrom(lf(session.document.getText()), cc, line);
	if (from !== undefined) await knobs.unmap(session.document, from);
	session.post({ type: 'mappings', rows: mappingRows(lf(session.document.getText())) });
}

export function registerMappings(page: () => Session | undefined): vscode.Disposable {
	return vscode.commands.registerCommand('strdltn.mappings.show', async () => {
		const session = page();
		if (session) return session.post({ type: 'mappings', rows: mappingRows(lf(session.document.getText())) });
		const editor = vscode.window.activeTextEditor;
		if (editor?.document.languageId !== 'strudel') return void vscode.window.showInformationMessage('strdltn: open a song to see its MIDI mappings.');
		const rows = mappingRows(lf(editor.document.getText()));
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
