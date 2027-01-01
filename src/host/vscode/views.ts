// The pages of the tool in VS Code: a webview view, a webview panel, or our custom editor.
import * as vscode from 'vscode';
import { BROWSER_OPEN_COMMAND } from '../../shared/enginePage';
import type { Place } from '../model/place';
import type { Page, PageContent, PageTab, TabOptions, View, Views } from '../model/views';
import { uriOf } from './places';
import { policyText } from './policy';
import { home } from './project';
import { songInEditor } from './songs';
import { SONG_EDITOR } from './tabs';

const run = (name: string, ...args: unknown[]) => vscode.commands.executeCommand(name, ...args);

class WebviewPage implements Page {
	gone = false;

	constructor(private readonly webview: vscode.Webview) {}

	load({ name, body = '<div id="app"></div>', module = false, reads = [], policy = {} }: PageContent): void {
		const { webview } = this;
		const dist = home.tool.at('dist');
		webview.options = { enableScripts: true, localResourceRoots: [dist, ...reads].map(uriOf) };
		const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
		webview.html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policyText(policy, webview.cspSource, nonce)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${this.address(dist.at(`${name}.css`))}"></head>
<body>${body}<script${module ? ' type="module"' : ''} nonce="${nonce}" src="${this.address(dist.at(`${name}.js`))}"></script></body></html>`;
	}

	empty(note: string): void {
		this.webview.html = `<!doctype html><html><body><p>${note}</p></body></html>`;
	}

	address(file: Place): string {
		return this.webview.asWebviewUri(uriOf(file)).toString();
	}

	async post(message: unknown): Promise<void> {
		try {
			await this.webview.postMessage(message);
		} catch {
			// VS Code throws on a webview that was closed: there is nobody to tell.
			this.gone = true;
		}
	}

	hear<T>(listener: (message: T) => void): vscode.Disposable {
		return this.webview.onDidReceiveMessage(listener);
	}
}

const viewOf = (view: vscode.WebviewView): View => ({
	page: new WebviewPage(view.webview),
	get visible() {
		return view.visible;
	},
	onSight: (listener) => view.onDidChangeVisibility(() => listener()),
	onClose: (listener) => view.onDidDispose(() => listener()),
	reveal: () => view.show(true),
});

const tabOf = (panel: vscode.WebviewPanel): PageTab => ({
	page: new WebviewPage(panel.webview),
	get title() {
		return panel.title;
	},
	set title(title) {
		panel.title = title;
	},
	get active() {
		return panel.active;
	},
	get visible() {
		return panel.visible;
	},
	onSight: (listener) => panel.onDidChangeViewState(() => listener()),
	onClose: (listener) => panel.onDidDispose(() => listener()),
	reveal: ({ quietly, here } = {}) => panel.reveal(here ? vscode.ViewColumn.Active : undefined, quietly),
	close: () => panel.dispose(),
});

function openTab({ kind, title, beside, quietly, keep }: TabOptions): PageTab {
	const viewColumn = beside ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active;
	const panel = vscode.window.createWebviewPanel(kind, title, { viewColumn, preserveFocus: quietly }, { retainContextWhenHidden: keep });
	panel.iconPath = uriOf(home.tool.at('media', 'strdltn.svg'));
	return tabOf(panel);
}

/** The views that were opened, and what each says beside its name. */
const opened = new Map<string, vscode.WebviewView>();
const described = new Map<string, string>();

function open(view: string, one: vscode.WebviewView, made: (view: View) => void): void {
	opened.set(view, one);
	one.description = described.get(view);
	one.onDidDispose(() => opened.get(view) === one && opened.delete(view));
	made(viewOf(one));
}

export const views: Views = {
	reveal: async (view, { quietly } = {}) => {
		// A view that was never opened has no other way to open than its focus command.
		await run(`${view}.focus`);
		if (quietly) await run('workbench.action.focusActiveEditorGroup');
	},
	fill: (view, made, { keep } = {}) => vscode.window.registerWebviewViewProvider(view, { resolveWebviewView: (one) => open(view, one, made) }, { webviewOptions: { retainContextWhenHidden: keep } }),
	tab: openTab,
	editor: (open) =>
		// Without retainContextWhenHidden the webview is destroyed when its tab is hidden, and the sound stops with it.
		vscode.window.registerCustomEditorProvider(SONG_EDITOR, { resolveCustomTextEditor: (document, panel) => open(songInEditor(document), tabOf(panel)) }, { webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: false }),
	popOut: async () => void (await run('workbench.action.moveEditorToNewWindow')),
	flag: (name, value) => void run('setContext', name, value),
	describe: (view, text) => {
		if (described.get(view) === text) return;
		described.set(view, text);
		const one = opened.get(view);
		if (one) one.description = text;
	},
	inside: {
		there: async () => (await vscode.commands.getCommands()).includes(BROWSER_OPEN_COMMAND),
		open: async (address) => {
			await run(BROWSER_OPEN_COMMAND, address);
			// A preview tab would be replaced by the next file opened with a single click, and the page would close.
			await run('workbench.action.keepEditor');
		},
	},
};
