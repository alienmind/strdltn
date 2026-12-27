// The commands of the code editors: MIDI learn of a knob, mute and solo of a part from a line, and VS Code's editing
// keys in the Strudel editor.
import * as vscode from 'vscode';
import type { Parts } from './parts';
import { isStrudel } from './songSessions';

type LineArg = { lineNumber: number; uri: vscode.Uri };

/** Mute or solo of the part at a line, from the line number menu of the native editor. */
async function toggleAtLine(p: Parts, arg: LineArg | undefined, button: 'mute' | 'solo'): Promise<void> {
	if (!arg) return;
	const document = await vscode.workspace.openTextDocument(arg.uri);
	return p.knobs.toggleChainAtLine(document, arg.lineNumber - 1, button);
}

export function registerKnobCommands(p: Parts): vscode.Disposable[] {
	const knobs = p.knobs;
	return [
		knobs.onLearning(({ document, from }) => {
			for (const session of p.sessions.all) if (session.document === document) session.knobLearning(from);
			p.mixer.knobLearning(document, from);
		}),
		// Ctrl+Alt+K: the Strudel editor knows its own cursor; the native editor's is here.
		vscode.commands.registerCommand('strdltn.knobLearn', () => {
			const editor = p.sessions.frontEditor();
			if (editor) return editor.knobLearn();
			const native = vscode.window.activeTextEditor;
			if (isStrudel(native)) return knobs.learnAtOffset(native.document, native.document.offsetAt(native.selection.active));
		}),
		// The line number menu and M / S / C hover links of the native editor.
		vscode.commands.registerCommand('strdltn.knobLearnLine', async (arg?: LineArg) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(arg.uri);
			return knobs.learnLine(document, arg.lineNumber - 1, true);
		}),
		vscode.commands.registerCommand('strdltn.knobLearnAtLine', async (arg?: { uri: string; from: number; toggle?: boolean }) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(arg.uri));
			return knobs.learn(document, arg.from, arg.toggle ?? true);
		}),
		vscode.commands.registerCommand('strdltn.toggleChainLine', async (arg?: { uri: string; chain: number; button: 'mute' | 'solo' }) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(arg.uri));
			return p.edits.toggleChain(document, arg.chain, arg.button);
		}),
		vscode.commands.registerCommand('strdltn.muteChainLine', (arg?: LineArg) => toggleAtLine(p, arg, 'mute')),
		vscode.commands.registerCommand('strdltn.soloChainLine', (arg?: LineArg) => toggleAtLine(p, arg, 'solo')),
		// VS Code's editing keys in the Strudel editor. Upstream's CodeMirror binds none of
		// these keys (Ctrl+F, Ctrl+H, Ctrl+G, Ctrl+D, Ctrl+Shift+L), so the key leaves the webview and VS Code runs these, bound under
		// `activeCustomEditorId == strdltn.editor`. A user rebinds them like any command.
		...(['find', 'replace', 'gotoLine', 'selectNextMatch', 'selectAllMatches'] as const).map((action) =>
			vscode.commands.registerCommand(`strdltn.editor.${action}`, () => p.sessions.frontEditor()?.editorAction(action)),
		),
	];
}
