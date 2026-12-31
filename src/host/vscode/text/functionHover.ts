import type { Disposable } from '../../model/signal';
import * as vscode from 'vscode';
import type { FunctionDoc } from '../../../shared/catalog';
import { findFunction, helpMarkdown, inStringOrComment, wordAt } from '../../../shared/functionHelp';

/**
 * Help on the Strudel function under the pointer in VS Code's text editor: its call, what it does, its parameters and an
 * example, from upstream's reference. The Strudel editor asks for the same doc through its session
 * (src/webview/functionHover.ts).
 */
export function registerFunctionHover(docs: (text: string) => readonly FunctionDoc[]): Disposable {
	return vscode.languages.registerHoverProvider(
		{ language: 'strudel' },
		{
			provideHover(document, position) {
				const text = document.getText();
				const offset = document.offsetAt(position);
				const word = wordAt(text, offset);
				if (!word || inStringOrComment(text, word.from)) return undefined;
				const doc = findFunction(docs(text), word.name);
				if (!doc) return undefined;
				const range = new vscode.Range(document.positionAt(word.from), document.positionAt(word.to));
				return new vscode.Hover(new vscode.MarkdownString(helpMarkdown(doc, word.name)), range);
			},
		},
	);
}
