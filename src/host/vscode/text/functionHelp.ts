import { type Disposable, together } from '../../model/signal';
import * as vscode from 'vscode';
import type { FunctionDoc } from '../../../shared/catalog';
import { findFunction, helpMarkdown, signature } from '../../../shared/functionHelp';
import { activeParam, callAt, completeFunctions, completionAt, signatureParts } from '../../../shared/signatureHelp';
import { songNames, type SongName } from '../../../shared/songNames';
import { registerFunctionHover } from './functionHover';
import { typingErrors } from './typingErrors';

const STRUDEL: vscode.DocumentSelector = { language: 'strudel' };

/**
 * Help on Strudel's functions in VS Code's text editor, from upstream's reference: the hover on a name, the signature of
 * the call being typed, and the function names to complete, each with the names the song gives itself. The Strudel editor has the same three
 * (src/webview/functionHover.ts, src/webview/signatureHelp.ts, and upstream's own completion).
 */
export function registerFunctionHelp(functions: () => readonly FunctionDoc[]): Disposable {
	const docs = (text: string): readonly FunctionDoc[] => [...songNames(text), ...functions()];
	return together(
		typingErrors(),
		registerFunctionHover(docs),
		vscode.languages.registerSignatureHelpProvider(STRUDEL, { provideSignatureHelp: (document, position) => signatureHelp(docs(document.getText()), document, position) }, { triggerCharacters: ['(', ','], retriggerCharacters: [','] }),
		vscode.languages.registerCompletionItemProvider(STRUDEL, { provideCompletionItems: (document, position) => completions(functions(), document, position) }, '.'),
	);
}

/** `lpf(frequency)` with the argument being typed highlighted, its type and description, and what the function does. */
function signatureHelp(docs: readonly FunctionDoc[], document: vscode.TextDocument, position: vscode.Position): vscode.SignatureHelp | undefined {
	const call = callAt(document.getText(), document.offsetAt(position));
	const doc = call && findFunction(docs, call.name);
	if (!call || !doc) return undefined;
	const parts = signatureParts(doc);
	const info = new vscode.SignatureInformation(parts.label, doc.description ? new vscode.MarkdownString(doc.description) : undefined);
	info.parameters = parts.params.map((p) => new vscode.ParameterInformation([p.from, p.to], new vscode.MarkdownString([p.type && `*${p.type}*`, p.description].filter(Boolean).join(': '))));
	const help = new vscode.SignatureHelp();
	help.signatures = [info];
	help.activeSignature = 0;
	// Past the last parameter nothing is highlighted: an index out of range does that.
	help.activeParameter = activeParam(doc, call.argument) ?? parts.params.length;
	return help;
}

/** The function names that start with what is typed, after a `.` or where an expression starts. */
function completions(docs: readonly FunctionDoc[], document: vscode.TextDocument, position: vscode.Position): vscode.CompletionItem[] | undefined {
	const text = document.getText();
	const offset = document.offsetAt(position);
	const at = completionAt(text, offset);
	if (!at) return undefined;
	const range = new vscode.Range(document.positionAt(at.from), position);
	// A call that already has its parenthesis gets the name alone.
	const hasParen = text[offset] === '(';
	const own = at.method ? [] : songNames(text).filter(({ from }) => from !== at.from);
	const needsNoParen = new Set<FunctionDoc>(own.filter((name: SongName) => !name.callable));
	return completeFunctions([...own, ...docs], at.prefix).map((found, i) => {
		const item = new vscode.CompletionItem({ label: found.label, description: found.synonym ? found.doc.name : undefined }, at.method ? vscode.CompletionItemKind.Method : vscode.CompletionItemKind.Function);
		const bare = hasParen || needsNoParen.has(found.doc);
		item.detail = needsNoParen.has(found.doc) ? found.label : signature(found.doc);
		item.documentation = new vscode.MarkdownString(helpMarkdown(found.doc, found.label));
		item.insertText = bare ? found.label : new vscode.SnippetString(`${found.label}($1)`);
		item.range = range;
		item.sortText = String(i).padStart(5, '0');
		item.filterText = found.label;
		if (!bare) item.command = { title: 'Signature', command: 'editor.action.triggerParameterHints' };
		return item;
	});
}
