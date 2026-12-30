// The module `vscode` for the web editor: the build puts it in the place of VS Code's own, so the host code of the
// extension runs as it is in a worker of the page. It has what the extension uses and nothing more. Where VS Code has a
// text editor, there is none here: a song always opens in the Strudel editor.
import { EventEmitter, Holder } from './basics';
import { commandNames, executeCommand, registerCommand } from './commands';
import { applyEdit, documents } from './documents';
import { files, nothing, ROOT } from './files';
import { createOutputChannel, message, setStatusBarMessage, showInputBox, showOpenDialog, showQuickPick, showSaveDialog, StatusBarItem, withProgress } from './prompts';
import { settings } from './settings';
import { post } from './shell';
import { Uri } from './uri';
import { window as shown } from './window';

export { Disposable, EventEmitter, MarkdownString, Position, Range, Selection, ThemeColor } from './basics';
export { EndOfLine, TextDocumentChangeReason, WorkspaceEdit } from './documents';
export { FileSystemError, FileType, RelativePattern } from './files';
export { ProgressLocation, QuickPickItemKind } from './prompts';
export { Uri } from './uri';
export { TabInputCustom, TabInputText, TabInputWebview } from './window';

export const version = '1.130.0';

export enum ViewColumn {
	Active = -1,
	Beside = -2,
	One = 1,
}
export enum ConfigurationTarget {
	Global = 1,
	Workspace = 2,
	WorkspaceFolder = 3,
}
export enum UIKind {
	Desktop = 1,
	Web = 2,
}
export enum ExtensionMode {
	Production = 1,
	Development = 2,
	Test = 3,
}
export enum StatusBarAlignment {
	Left = 1,
	Right = 2,
}
export enum DiagnosticSeverity {
	Error = 0,
	Warning = 1,
	Information = 2,
	Hint = 3,
}
export enum CompletionItemKind {
	Method = 1,
	Function = 2,
}
export enum FoldingRangeKind {
	Comment = 1,
	Imports = 2,
	Region = 3,
}
export enum TextEditorRevealType {
	Default = 0,
	InCenter = 1,
}
export enum TextEditorSelectionChangeKind {
	Keyboard = 1,
	Mouse = 2,
	Command = 3,
}

export class Diagnostic {
	source: string | undefined;

	constructor(
		readonly range: unknown,
		readonly message: string,
		readonly severity = DiagnosticSeverity.Error,
	) {}
}

// What only a text editor shows.
export { Holder as CodeLens, Holder as CompletionItem, Holder as DocumentDropEdit, Holder as FoldingRange, Holder as Hover, Holder as ParameterInformation, Holder as SignatureHelp, Holder as SignatureInformation, Holder as SnippetString };

const never = new EventEmitter<never>().event;
const folder = { uri: Uri.file(ROOT), name: 'strdltn', index: 0 };

export const commands = { registerCommand, executeCommand, getCommands: async () => commandNames() };

export const env = {
	appName: 'strdltn web',
	appHost: 'web',
	uiKind: UIKind.Web,
	remoteName: undefined,
	clipboard: { writeText: async (text: string) => post({ type: 'clipboard', text }), readText: async () => '' },
	openExternal: async (uri: Uri) => {
		await executeCommand('strdltn.web.openExternal', uri.toString());
		return true;
	},
};

export const workspace = {
	workspaceFolders: [folder],
	name: folder.name,
	isTrusted: true,
	fs: files,
	get textDocuments() {
		return [...documents.all.values()];
	},
	onDidChangeWorkspaceFolders: never,
	onDidChangeConfiguration: settings.onDidChange,
	onDidChangeTextDocument: documents.changed.event,
	onDidOpenTextDocument: documents.opened.event,
	onDidCloseTextDocument: documents.closed.event,
	onDidSaveTextDocument: documents.saved.event,
	getConfiguration: (section?: string) => settings.section(section),
	getWorkspaceFolder: (uri: Uri) => (uri.path.startsWith(`${ROOT}/`) ? folder : undefined),
	asRelativePath: (what: Uri | string) => (typeof what === 'string' ? what : what.path).replace(new RegExp(`^${ROOT}/`), ''),
	openTextDocument: (what?: Uri | string | { language?: string; content?: string }) => documents.open(what),
	applyEdit,
	findFiles: files.find.bind(files),
	createFileSystemWatcher: files.watch.bind(files),
};

export const window = {
	activeTextEditor: undefined,
	visibleTextEditors: [],
	tabGroups: shown.tabGroups,
	state: { focused: true, active: true },
	onDidChangeActiveTextEditor: never,
	onDidChangeVisibleTextEditors: never,
	onDidChangeTextEditorSelection: never,
	onDidChangeWindowState: never,
	showInformationMessage: message('info'),
	showWarningMessage: message('warning'),
	showErrorMessage: message('error'),
	showQuickPick,
	showInputBox,
	showOpenDialog,
	showSaveDialog,
	withProgress,
	setStatusBarMessage,
	createOutputChannel,
	createStatusBarItem: (id: string) => new StatusBarItem(id),
	createTextEditorDecorationType: () => nothing,
	createWebviewPanel: (viewType: string, title: string) => shown.createPanel(viewType, title),
	registerWebviewViewProvider: shown.registerView.bind(shown),
	registerCustomEditorProvider: shown.registerEditor.bind(shown),
	showTextDocument: shown.showDocument.bind(shown),
};

const provides = () => nothing;

export const languages = {
	createDiagnosticCollection: () => {
		const all = new Map<string, Diagnostic[]>();
		return { set: (uri: Uri, list: Diagnostic[]) => all.set(uri.path, list), delete: (uri: Uri) => all.delete(uri.path), get: (uri: Uri) => all.get(uri.path), clear: () => all.clear(), dispose: () => all.clear() };
	},
	registerCodeLensProvider: provides,
	registerCompletionItemProvider: provides,
	registerDocumentDropEditProvider: provides,
	registerFoldingRangeProvider: provides,
	registerHoverProvider: provides,
	registerSignatureHelpProvider: provides,
};

export const extensions = { getExtension: () => undefined, all: [] };
