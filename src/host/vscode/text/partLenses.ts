// The buttons of a part in VS Code's text editor, as a CodeLens above the part's first line: Mute, Solo and its clip
// editor, the same as the Strudel editor's margin. The text editor cannot put a clickable button in its margin; its M,
// S and C badges (lineBadges.ts) act only from their hover.
import type { Disposable } from '../../model/signal';
import * as vscode from 'vscode';
import { lineActionMap, partButtons } from '../../../shared/lineActions';
import { lf } from '../../../shared/sync';

export class PartLenses implements vscode.CodeLensProvider, Disposable {
	private readonly registration: Disposable;

	constructor() {
		this.registration = vscode.languages.registerCodeLensProvider({ language: 'strudel' }, this);
	}

	provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
		const lenses: vscode.CodeLens[] = [];
		const uri = document.uri.toString();
		for (const [line, action] of lineActionMap(lf(document.getText()))) {
			if (action.chain === undefined) continue;
			const range = new vscode.Range(line, 0, line, 0);
			for (const { title, tooltip, button } of partButtons(action)) {
				const command =
					button === 'clip'
						? { title, tooltip, command: 'strdltn.clip.openLine', arguments: [{ lineNumber: line + 1, uri: document.uri }] }
						: { title, tooltip, command: 'strdltn.toggleChainLine', arguments: [{ uri, chain: action.chain, button }] };
				lenses.push(new vscode.CodeLens(range, command));
			}
		}
		return lenses;
	}

	dispose(): void {
		this.registration.dispose();
	}
}
