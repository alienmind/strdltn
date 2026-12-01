// The MIDI mappings of the song Music Controls name (the song of its MIDI MAP and Stop), from MAPPINGS: a popup over the
// song's main view in the Strudel editor (the code, the Arrangement or the Session), or a quick pick over VS Code's text
// editor, which has no page of ours. A row's Remove takes the knob off as a second click on the knob button does, then
// the popup gets the rows again. MAPPINGS' right-click removes every mapping. The song is the one Music Controls show,
// not the active tab's, so a floated Faders or Devices tab in front does not make the commands miss it.
import * as vscode from 'vscode';
import { mappingFrom, mappingRows } from '../shared/mappings';
import { lf } from '../shared/sync';
import type { KnobLearn } from './knobs';
import type { Session } from './session';

export interface MappingsHost {
	/** The song Music Controls name. */
	front(): vscode.TextDocument | undefined;
	/** A visible page of the Strudel editor that shows this song, for the popup. */
	pageOf(document: vscode.TextDocument): Session | undefined;
	knobs: KnobLearn;
}

/** Remove in the popup: the row's slider is found in the text as it is now, by CC and line, and the rows go back. */
export async function removeMapping(session: Session, knobs: KnobLearn, cc: number, line: number): Promise<void> {
	const from = mappingFrom(lf(session.document.getText()), cc, line);
	if (from !== undefined) await knobs.unmap(session.document, from);
	session.post({ type: 'mappings', rows: mappingRows(lf(session.document.getText())) });
}

export function registerMappings(host: MappingsHost): vscode.Disposable[] {
	return [
		vscode.commands.registerCommand('strdltn.mappings.show', () => showMappings(host)),
		vscode.commands.registerCommand('strdltn.mappings.clear', () => {
			const document = host.front();
			if (!document) return void vscode.window.showInformationMessage('strdltn: open a song to remove its MIDI mappings.');
			return host.knobs.unmapAll(document);
		}),
	];
}

async function showMappings(host: MappingsHost): Promise<void> {
	const document = host.front();
	if (!document) return void vscode.window.showInformationMessage('strdltn: open a song to see its MIDI mappings.');
	const rows = mappingRows(lf(document.getText()));
	const session = host.pageOf(document);
	if (session) return session.post({ type: 'mappings', rows });
	if (!rows.length) return void vscode.window.showInformationMessage('strdltn: this song has no MIDI mappings: MIDI MAP in Music Controls makes them.');
	const picked = await vscode.window.showQuickPick(
		rows.map((row) => ({ label: `CC ${row.cc}`, description: `line ${row.line}`, detail: row.code, row })),
		{ placeHolder: 'MIDI mappings of the song: pick one to show its line' },
	);
	if (!picked) return;
	const editor = await vscode.window.showTextDocument(document);
	const at = new vscode.Position(Math.max(0, picked.row.line - 1), 0);
	editor.selection = new vscode.Selection(at, at);
	editor.revealRange(new vscode.Range(at, at), vscode.TextEditorRevealType.InCenter);
}
